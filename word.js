/* Download all months as one Word (.docx) file, months oldest first and trades by Trade No. For each trade: a full-width
   details table (Trade No, Date and Day side by side on top, then Time, Session, Reason, Result, Entry, Risk Reward,
   Fib Level and Bias one per row), then every screenshot at full width.
   The docx library is loaded only when the button is pressed.

   Backup (backup: true): the same Word file, plus every trade's data kept inside it as a Word "custom XML" part
   (Word keeps these parts when the file is opened and saved). Screenshots are stored only once, as the
   document's own pictures; the data says which picture belongs to which trade (by picture order), so
   readBackupWord() can bring every trade and its exact screenshots back. */
import { summarize, winRate, bestOf, SESSIONS, FIBS, resultsOf, entryLabel } from './stats.js?v=8';
import { fieldsOf } from './strategy.js?v=2';
const DOCX = 'https://cdn.jsdelivr.net/npm/docx@9.5.1/+esm';
const JSZIP = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm';
const NS = 'urn:trade-journal:backup';
const IMG_TYPE = { 'image/png': 'png', 'image/gif': 'gif', 'image/bmp': 'bmp' };   // anything else is stored as jpg
const GOLD = 'B8913A', MUTED = '777777', TP = '1F9D55', SL = 'D64545', BEST = 'FDF6DD';

const imgSize = src => new Promise(res => { const i = new Image(); i.onload = () => res([i.naturalWidth, i.naturalHeight]); i.onerror = () => res([0, 0]); i.src = src; });
const bytes = src => Uint8Array.from(atob(src.split(',')[1]), c => c.charCodeAt(0));
const mimeOf = src => src.slice(5, src.indexOf(';'));   // 'data:image/jpeg;base64,…' -> 'image/jpeg'
const toB64 = s => { const b = new TextEncoder().encode(s); let o = ''; for (let i = 0; i < b.length; i += 0x8000) o += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(o); };
const fromB64 = s => new TextDecoder().decode(Uint8Array.from(atob(s), c => c.charCodeAt(0)));
const attr = (tag, name) => (tag.match(new RegExp(`\\b${name}="([^"]*)"`)) || [])[1];
const blipIds = xml => [...xml.matchAll(/<a:blip\b[^>]*?r:embed="([^"]+)"/g)].map(m => m[1]);   // pictures, in document order

export async function downloadWord({ folders, trades, getShots, who, h, onProgress, backup = false }) {
  const { Document, Packer, Paragraph, TextRun, ImageRun, HeadingLevel, Table, TableRow, TableCell, WidthType, BorderStyle, TableLayoutType, ShadingType, AlignmentType } = await import(DOCX);
  const line = { style: BorderStyle.SINGLE, size: 4, color: 'D5DCE2' };
  const txt = (text, o = {}) => new TextRun({ text: String(text ?? ''), ...o });
  const lines = (s, o = {}) => String(s || '—').split(/\r?\n/).map((l, i) => new TextRun({ text: l, break: i ? 1 : 0, ...o }));   // keeps the user's line breaks
  const resultRun = r => txt(r || '—', { bold: true, color: r === 'TP' ? TP : r === 'SL' ? SL : undefined });

  // A4 page with 1000-twip margins = 9906 twips of text width. Every width is written out in twips (and the
  // table is "fixed"), so Word, Pages and Preview all draw the same full-width 2-column table.
  const PAGE_W = 11906, PAGE_H = 16838, MARGIN = 1000, TEXT_W = PAGE_W - 2 * MARGIN, LABEL_W = 2600, VALUE_W = TEXT_W - LABEL_W;
  // top row: Trade No | 1 | Date | 10-12-2026 | Day | Wednesday (all widths add up to VALUE_W after the first label)
  const NO_W = 1000, DATE_LABEL_W = 1100, DATE_W = 1700, DAY_LABEL_W = 1000, DAY_W = VALUE_W - NO_W - DATE_LABEL_W - DATE_W - DAY_LABEL_W;
  const PIC_W = Math.floor(TEXT_W / 1440 * 96), PIC_MAX_H = 880;   // pictures in pixels (96 per inch): full text width
  const cell = (children, w, fill, span) => new TableCell({ children, width: { size: w, type: WidthType.DXA }, margins: { top: 80, bottom: 80, left: 140, right: 140 },
    ...(span ? { columnSpan: span } : {}), ...(fill ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill } } : {}) });
  const labelCell = (k, w) => cell([new Paragraph({ children: [txt(k, { bold: true, color: MUTED })] })], w, 'F2F5F7');
  // top row holds three label/value pairs side by side; every other row is label | value (the value spans the last 5 columns)
  const details = (top, rows) => new Table({
    width: { size: TEXT_W, type: WidthType.DXA }, columnWidths: [LABEL_W, NO_W, DATE_LABEL_W, DATE_W, DAY_LABEL_W, DAY_W], layout: TableLayoutType.FIXED,
    borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line },
    rows: [
      new TableRow({ children: top.flatMap(([k, runs, lw, vw]) => [labelCell(k, lw), cell([new Paragraph({ children: runs })], vw)]) }),
      ...rows.map(([k, runs]) => new TableRow({ children: [labelCell(k, LABEL_W), cell([new Paragraph({ children: runs })], VALUE_W, null, 5)] })),
    ],
  });

  const body = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [txt('Trade Journal')] }),
    new Paragraph({ children: [txt(`${who ? who + ' · ' : ''}Downloaded on ${h.fmtDate(new Date().toISOString().slice(0, 10))}`, { color: MUTED })] }),
  ];
  if (backup) body.push(new Paragraph({ spacing: { after: 200 }, children: [txt('Backup file: keep it safe. The Restore button reads every trade and screenshot back from this file.', { italics: true, color: MUTED })] }));
  // first page(s): win-rate summary, Backtest and Journal each on their own
  const inFile = folders.slice().sort((a, b) => a.month.localeCompare(b.month));
  if (inFile.length) body.push(new Paragraph({ spacing: { after: 120 }, children: [txt('Months in this file: ' + ['Backtest', 'Journal'].flatMap(m => inFile.filter(f => f.mode === m).map(f => `${m} ${h.monthName(f.month)}`)).join(', '), { color: MUTED, size: 20 })] }));
  const cellRuns = (b, o = {}) => !b || !b.n ? [txt('—', { color: 'AAAAAA' })]
    : [txt(`${b.n} · ${b.tp}-${b.sl}   `, { size: 20, ...o }), txt(winRate(b) === null ? '—' : `${winRate(b)}%`, { size: 20, bold: true })];   // one line: trades · TP-SL, win rate
  const sCell = (runs, w, fill, left) => new TableCell({ children: [new Paragraph({ alignment: left ? undefined : 'center', children: runs })], width: { size: w, type: WidthType.DXA },
    margins: { top: 30, bottom: 30, left: 100, right: 100 }, ...(fill ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill } } : {}) });
  const sTable = (head, rows, widths) => new Table({
    width: { size: TEXT_W, type: WidthType.DXA }, columnWidths: widths, layout: TableLayoutType.FIXED,
    borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line },
    rows: [new TableRow({ tableHeader: true, children: head.map((k, i) => sCell([txt(k, { bold: true, color: MUTED, size: 20 })], widths[i], 'F2F5F7', !i)) }),
      ...rows.map(r => new TableRow({ cantSplit: true, children: r.map((c, i) => sCell(c.runs, widths[i], c.fill, !i)) }))],
  });
  const sHead = (text, note) => new Paragraph({ heading: HeadingLevel.HEADING_3, children: [txt(text), ...(note ? [txt('   ' + note, { size: 18, color: MUTED, bold: false })] : [])] });
  const plainRows = (names, boxes) => { const best = bestOf(names.map(k => boxes[k])); return names.map(k => { const b = boxes[k], fill = b === best ? BEST : null;
    return [{ runs: [txt(k, { bold: true })], fill }, { runs: [txt(b.n)], fill }, { runs: [txt(b.tp, { color: TP, bold: true })], fill }, { runs: [txt(b.sl, { color: SL, bold: true })], fill },
      { runs: [txt(winRate(b) === null ? '—' : winRate(b) + '%', { bold: true })], fill }]; }); };
  const W5 = [Math.round(TEXT_W * .32), ...Array(4).fill(Math.round(TEXT_W * .17))];
  const modes = ['Backtest', 'Journal'].filter(m => trades.some(t => t.mode === m && folders.some(f => f.id === t.folder)));
  for (const [k, m] of modes.entries()) {
    const sum = summarize(trades.filter(t => t.mode === m && folders.some(f => f.id === t.folder)), h.strategy), sh = sum.show;
    const wide = n => [Math.round(TEXT_W * .3), ...Array(n).fill(Math.round(TEXT_W * .7 / n))];
    const a = sum.all, open = a.n - a.tp - a.sl;
    body.push(new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: k > 0, children: [txt(`${m === 'Journal' ? 'Journal (Live)' : 'Backtest'} · Summary`)] }));
    body.push(sTable(['Total Trades', 'TP', 'SL', 'Win Rate', 'No result yet'], [[
      { runs: [txt(a.n, { bold: true, size: 28 })] }, { runs: [txt(a.tp, { bold: true, size: 28, color: TP })] }, { runs: [txt(a.sl, { bold: true, size: 28, color: SL })] },
      { runs: [txt(winRate(a) === null ? '—' : winRate(a) + '%', { bold: true, size: 28 })] }, { runs: [txt(open, { size: 28, color: MUTED })] }]], Array(5).fill(Math.floor(TEXT_W / 5))));
    body.push(sHead('Session'), sTable(['Session', 'Trades', 'TP', 'SL', 'Win Rate'], plainRows(SESSIONS, sum.session), W5));
    body.push(sHead('Day'), sTable(['Day', 'Trades', 'TP', 'SL', 'Win Rate'], plainRows(Object.keys(sum.day), sum.day), W5));
    if (sh.fib) body.push(sHead('Fib Level'), sTable(['Fib Level', 'Trades', 'TP', 'SL', 'Win Rate'], plainRows(FIBS, sum.fib), W5));   // one row per Fib button
    const W6 = sh.setupTfs.length === 4 ? [Math.round(TEXT_W * .24), ...Array(4).fill(Math.round(TEXT_W * .15)), Math.round(TEXT_W * .16)] : wide(sh.setupTfs.length + 1);
    const bestSetup = bestOf(sh.setups.map(n => sum.setup[n].all));
    const setupRows = sh.setups.map(n => { const fill = sum.setup[n].all === bestSetup ? BEST : null;
      return [{ runs: [txt(n, { bold: true })], fill }, ...sh.setupTfs.map(tf => ({ runs: cellRuns(sum.setup[n][tf]), fill })), { runs: cellRuns(sum.setup[n].all, { bold: true }), fill }]; });
    if (sh.setup && sh.setups.length) body.push(sHead('Setup', 'read from Reason · each box: trades · TP-SL, then win rate · Overall counts each trade once'), sTable(['Setup', ...sh.setupTfs, 'Overall'], setupRows, W6));
    if (sh.setup && sum.unmatched.length) body.push(new Paragraph({ spacing: { before: 60 }, children: [txt(`Not matched: ${sum.unmatched.length} trade${sum.unmatched.length > 1 ? 's' : ''} whose Reason has no setup with a timeframe (Trade No ${sum.unmatched.map(t => t.no).join(', ')})`, { size: 18, color: MUTED })] }));
    const W7 = sh.entryTfs.length === 4 ? [Math.round(TEXT_W * .2), ...Array(5).fill(Math.round(TEXT_W * .16))] : wide(sh.entryTfs.length + 1);
    const bestType = bestOf(sh.entries.map(n => sum.engulf[n].all));
    const typeRows = sh.entries.map(n => { const fill = sum.engulf[n].all === bestType ? BEST : null;
      return [{ runs: [txt(entryLabel(n, sh), { bold: true })], fill }, { runs: cellRuns(sum.engulf[n].all, { bold: true }), fill }, ...sh.entryTfs.map(tf => ({ runs: cellRuns(sum.engulf[n][tf]), fill }))]; });
    if (sh.entry) body.push(sHead(sh.entryTitle, 'read from Entry'), sTable(['Type', 'All', ...sh.entryTfs], typeRows, W7));
    body.push(new Paragraph({ spacing: { before: 80 }, children: [txt('Gold = the best win rate in that table. Win rate = TP ÷ (TP + SL); trades with no result are not counted in it.', { size: 18, color: MUTED, italics: true })] }));
  }
  const refs = new Map();   // trade id -> its screenshots: { i: picture number, type } or { src } (backup only)
  const imgs = [];          // picture number -> screenshot data URL

  const order = ['Backtest', 'Journal'];
  const months = folders.slice().sort((a, b) => order.indexOf(a.mode) - order.indexOf(b.mode) || a.month.localeCompare(b.month));
  const total = trades.filter(t => months.some(f => f.id === t.folder)).length;
  let done = 0;

  for (const [mi, f] of months.entries()) {
    const ts = trades.filter(t => t.folder === f.id)   // Trade No 1, 2, 3 … (date and time only break a tie)
      .sort((a, b) => (+a.no || Infinity) - (+b.no || Infinity) || (a.date + a.time).localeCompare(b.date + b.time));
    const tp = ts.filter(t => t.result === 'TP').length, sl = ts.filter(t => t.result === 'SL').length;
    body.push(
      new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: mi > 0 || modes.length > 0, children: [txt(`${f.mode === 'Journal' ? 'Journal (Live)' : 'Backtest'} · ${h.monthName(f.month)}`)] }),
      new Paragraph({ spacing: { after: 200 }, children: [
        txt(`Total Trades ${ts.length}   ·   `), txt(`TP ${tp}`, { color: TP, bold: true }), txt('   ·   '), txt(`SL ${sl}`, { color: SL, bold: true }),
        txt(`   ·   Win Rate ${tp + sl ? Math.round(tp / (tp + sl) * 100) : 0}%`),
      ] }),
    );
    if (!ts.length) body.push(new Paragraph({ children: [txt('No trades in this month.', { italics: true, color: MUTED })] }));

    for (const [i, t] of ts.entries()) {
      onProgress?.(++done, total);
      const has = fieldsOf(t, h.strategy);   // what the user's strategy asks for, and anything this trade has
      body.push(new Paragraph({ heading: HeadingLevel.HEADING_2, pageBreakBefore: i > 0, children: [txt(`Trade no- ${t.no}`)] }));
      // details first: Trade No, Date and Day side by side, then one field per row, label on the left, value on the right
      body.push(details([
        ['Trade No', [txt(t.no ?? '—', { bold: true })], LABEL_W, NO_W],
        ['Date', [txt(h.fmtDate(t.date) || '—')], DATE_LABEL_W, DATE_W],
        ['Day', [txt(t.day || '—')], DAY_LABEL_W, DAY_W],
      ], [
        ['Time', [txt(h.fmtTime(t.time) || '—')]],
        ['Session', [txt(t.session || '—')]],
        has.reason && ['Reason', lines(t.reason)],
        has.entry && ['Entry', lines(t.entry)],
        ['Result', resultsOf(t).flatMap((x, j) => [...(j ? [txt('   ·   ')] : []), ...(x.name ? [txt(x.name + '\u00A0', { bold: true })] : []), resultRun(x.result), ...(x.pips ? [txt(`\u00A0\u00A0${x.pips.replace(' ', '\u00A0')}`, { bold: true, color: x.result === 'TP' ? TP : SL })] : [])])],   // "TP", or "M30 TP · M15 SL"
        has.rr && ['Risk Reward', [txt(`Minimum - ${t.rrMin || '—'}   &   Maximum - ${t.rrMax || '—'}`)]],
        has.fib && ['Fib Level', [txt(t.fib || '—')]],
        // all timeframes on one line; a no-break space keeps each timeframe next to its value
        has.bias.length && ['Bias', has.bias.flatMap((k, j) => [txt(`${j ? '   ·   ' : ''}${k}\u00A0`, { bold: true }), txt(['Bullish', 'Bearish'].includes(t.bias?.[k]) ? t.bias[k] : '—')])],
        ...(t.note ? [['Note', lines(t.note)]] : []),   // only when the trade has a note
      ].filter(Boolean)));

      // then the screenshots, each at full page width
      const own = [], srcs = await getShots(t);
      // two or more screenshots share the room left under the details (about 540px), so the trade stays on one page
      // at most two per page: the 3rd (and 5th...) starts a new page
      const maxH = srcs.length > 1 ? Math.floor((t.note ? 480 : 540) / 2) - 16 : PIC_MAX_H;
      for (const [k, src] of srcs.entries()) {
        let [w, ht] = await imgSize(src);
        if (!w) { own.push({ src }); continue; }   // not shown as a picture, but still kept in a backup
        const s = Math.min(PIC_W / w, maxH / ht);   // full width; smaller when it has to share the page or is very tall
        body.push(new Paragraph({ alignment: AlignmentType.CENTER, pageBreakBefore: k > 0 && k % 2 === 0, spacing: { before: 200 }, children: [new ImageRun({ type: IMG_TYPE[mimeOf(src)] || 'jpg', data: bytes(src), transformation: { width: Math.round(w * s), height: Math.round(ht * s) } })] }));
        own.push({ i: imgs.length, type: mimeOf(src) }); imgs.push(src);
      }
      refs.set(t.id, own);
    }
  }

  const doc = new Document({
    creator: 'Trade Journal', title: 'Trade Journal',
    styles: {
      default: { document: { run: { font: 'Calibri', size: 22 } } },
      paragraphStyles: [
        { id: 'Title', name: 'Title', run: { size: 56, bold: true, color: GOLD } },
        { id: 'Heading1', name: 'Heading 1', run: { size: 36, bold: true, color: GOLD }, paragraph: { spacing: { after: 120 } } },
        { id: 'Heading2', name: 'Heading 2', run: { size: 28, bold: true }, paragraph: { spacing: { before: 120, after: 160 } } },
        { id: 'Heading3', name: 'Heading 3', run: { size: 24, bold: true, color: GOLD }, paragraph: { spacing: { before: 200, after: 80 } } },
      ],
    },
    sections: [{ properties: { page: { size: { width: PAGE_W, height: PAGE_H }, margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN } } }, children: body }],
  });
  let blob = await Packer.toBlob(doc);
  if (backup) {
    // trades whose month page is missing are not in the document, but they still go into the backup
    for (const t of trades) if (!refs.has(t.id)) refs.set(t.id, (await getShots(t)).map(src => ({ src })));
    blob = await addBackupData(blob, {
      app: 'trade-journal', kind: 'word-backup', v: 3, made: new Date().toISOString(), folders,
      trades: trades.map(t => { const { shotIds, thumb, shots, shot, ...rest } = t; return { ...rest, shots: refs.get(t.id) || [] }; }),
    }, imgs);
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `trade-journal-${backup ? 'backup-' : ''}${new Date().toISOString().slice(0, 10)}.docx`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}


// Put the backup data inside the .docx as a custom XML part (linked from the document, so Word keeps it).
async function addBackupData(blob, data, imgs) {
  const { default: JSZip } = await import(JSZIP);
  const zip = await JSZip.loadAsync(blob);
  // safety: if the pictures cannot be matched one-to-one, carry the screenshots inside the data instead
  if (blipIds(await zip.file('word/document.xml').async('string')).length !== imgs.length)
    for (const t of data.trades) t.shots = t.shots.map(s => s.i === undefined ? s : { src: imgs[s.i] });
  let n = 1; while (zip.file(`customXml/item${n}.xml`)) n++;
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  zip.file(`customXml/item${n}.xml`, `${head}<tradeJournalBackup xmlns="${NS}" v="3">${toB64(JSON.stringify(data))}</tradeJournalBackup>`);
  zip.file(`customXml/itemProps${n}.xml`, `${head}<ds:datastoreItem ds:itemID="{${crypto.randomUUID().toUpperCase()}}" xmlns:ds="http://schemas.openxmlformats.org/officeDocument/2006/customXml"><ds:schemaRefs><ds:schemaRef ds:uri="${NS}"/></ds:schemaRefs></ds:datastoreItem>`);
  zip.file(`customXml/_rels/item${n}.xml.rels`, `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXmlProps" Target="itemProps${n}.xml"/></Relationships>`);
  const relsPath = 'word/_rels/document.xml.rels';
  zip.file(relsPath, (await zip.file(relsPath).async('string')).replace('</Relationships>',
    `<Relationship Id="rIdTJBackup${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXml" Target="../customXml/item${n}.xml"/></Relationships>`));
  let types = await zip.file('[Content_Types].xml').async('string');
  if (!/Extension="xml"/i.test(types)) types = types.replace('</Types>', '<Default Extension="xml" ContentType="application/xml"/></Types>');
  types = types.replace('</Types>', `<Override PartName="/customXml/itemProps${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.customXmlProperties+xml"/></Types>`);
  zip.file('[Content_Types].xml', types);
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

// Read a backup .docx made above: returns { folders, trades } with each trade's screenshots as data URLs.
export async function readBackupWord(file) {
  const { default: JSZip } = await import(JSZIP);
  const zip = await JSZip.loadAsync(file);
  let data = null;
  for (const name of Object.keys(zip.files).filter(n => /^customXml\/item\d+\.xml$/i.test(n))) {
    const m = (await zip.file(name).async('string')).match(/<tradeJournalBackup\b[^>]*>([\s\S]*?)<\/tradeJournalBackup>/);
    if (m) { data = JSON.parse(fromB64(m[1].replace(/\s+/g, ''))); break; }
  }
  if (!data || !Array.isArray(data.trades)) throw new Error('No Trade Journal backup inside this Word file');
  const target = {};
  for (const [tag] of (await zip.file('word/_rels/document.xml.rels').async('string')).matchAll(/<Relationship\b[^>]*>/g)) target[attr(tag, 'Id')] = attr(tag, 'Target');
  const ids = blipIds(await zip.file('word/document.xml').async('string'));
  const picture = async (i, type) => {
    const t = target[ids[i]] || '';
    const parts = [];
    for (const p of (t.startsWith('/') ? t.slice(1) : 'word/' + t).split('/')) p === '..' ? parts.pop() : parts.push(p);
    const f = zip.file(parts.join('/'));
    if (!f) throw new Error(`Picture ${i + 1} is missing from the Word file`);
    return `data:${type || 'image/jpeg'};base64,${await f.async('base64')}`;
  };
  for (const t of data.trades) t.shots = await Promise.all((t.shots || []).map(s => s.src || picture(s.i, s.type)));
  return data;
}
