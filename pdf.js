/* Backup as PDF files, downloaded together: one for Backtest ("Backtest Journal") and one for Journal
   ("Live Journal"). Each has the same pages as the Word backup for its part (summary first, then every month and
   trade with its screenshots), plus that part's backup data attached inside as "trade-journal-backup.json", so
   readBackupPdf() can bring its trades and screenshots back. pdf-lib is loaded only when it is needed. */
import { summarize, winRate, bestOf, SESSIONS, FIBS, resultsOf, entryLabel } from './stats.js?v=8';
import { fieldsOf } from './strategy.js?v=2';
const PDFLIB = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/+esm';
const ATTACH = 'trade-journal-backup.json';
const PART = { Backtest: { title: 'Backtest Journal', file: 'backtest' }, Journal: { title: 'Live Journal', file: 'live' } };

const W = 595.28, H = 841.89, M = 48, TW = W - 2 * M;   // A4 in points
const hex = (lib, h) => lib.rgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255);
// the built-in PDF fonts only know Western letters: anything else becomes "?" in the page text (the attached data keeps it exactly)
const SAFE = /[^\x20-\x7E\xA0-\xFF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026\u20AC]/g;
const clean = s => String(s ?? '').replace(/\t/g, ' ').replace(/÷/g, '/').replace(SAFE, '?');

// returns the titles of the files it downloaded, e.g. ['Backtest Journal', 'Live Journal']
export async function downloadPdf({ folders, trades, getShots, who, h, onProgress, name }) {
  const lib = await import(PDFLIB);
  const modeOf = x => x.mode === 'Journal' ? 'Journal' : 'Backtest';
  const parts = ['Backtest', 'Journal'].map(m => ({ m, folders: folders.filter(f => modeOf(f) === m), trades: trades.filter(t => modeOf(t) === m) }))
    .filter(p => p.folders.length || p.trades.length);
  const total = parts.reduce((n, p) => n + p.trades.filter(t => p.folders.some(f => f.id === t.folder)).length, 0);
  const step = { done: 0, tick: () => onProgress?.(++step.done, total) };
  const made = [];
  for (const p of parts) {
    const blob = await makePdf(lib, { ...p, getShots, who, h, step });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name ? `${name}.pdf` : `trade-journal-${PART[p.m].file}-${new Date().toISOString().slice(0, 10)}.pdf`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    made.push(PART[p.m].title);
    await new Promise(r => setTimeout(r, 700));   // a short gap so the browser takes each download
  }
  return made;
}

async function makePdf(lib, { m, folders, trades, getShots, who, h, step }) {
  const { PDFDocument, StandardFonts } = lib;
  const pdf = await PDFDocument.create();
  const F = { r: await pdf.embedFont(StandardFonts.Helvetica), b: await pdf.embedFont(StandardFonts.HelveticaBold), i: await pdf.embedFont(StandardFonts.HelveticaOblique) };
  const C = { text: hex(lib, '1A1A1A'), muted: hex(lib, '777777'), gold: hex(lib, 'B8913A'), tp: hex(lib, '1F9D55'), sl: hex(lib, 'D64545'), line: hex(lib, 'D5DCE2'), label: hex(lib, 'F2F5F7'), best: hex(lib, 'FDF6DD'), dim: hex(lib, 'AAAAAA') };
  let page, y;
  const newPage = () => { page = pdf.addPage([W, H]); y = H - M; };
  const room = need => { if (y - need < M) newPage(); };
  const wrap = (text, font, size, max) => clean(text).split(/\r?\n/).flatMap(par => {
    const out = []; let cur = '';
    for (const word of par.split(' ')) {
      let w = word;
      while (font.widthOfTextAtSize(w, size) > max) {   // a very long word is cut to fit
        let k = w.length; while (k > 1 && font.widthOfTextAtSize(w.slice(0, k), size) > max) k--;
        if (cur) { out.push(cur); cur = ''; } out.push(w.slice(0, k)); w = w.slice(k);
      }
      const t = cur ? cur + ' ' + w : w;
      if (font.widthOfTextAtSize(t, size) <= max) cur = t; else { out.push(cur); cur = w; }
    }
    out.push(cur); return out;
  });
  const para = (text, { font = F.r, size = 11, color = C.text, gap = 4 } = {}) => {
    for (const l of wrap(text, font, size, TW)) { room(size * 1.3); y -= size * 1.05; page.drawText(l, { x: M, y, size, font, color }); y -= size * .25; }
    y -= gap;
  };
  // a table row starting at x0: cells = [{ lines: [{ t, font, size, color }], w, fill, center }]; rows never split across pages
  const row = (cells, x0 = M) => {
    const pad = c => c.pad ?? 3.5, lh = s => s * 1.25;
    const laid = cells.map(c => c.lines.flatMap(l => wrap(l.t, l.font || F.r, l.size || 10, c.w - 2 * pad(c)).map(t => ({ ...l, t }))));
    const ht = Math.max(...laid.map((ls, i) => ls.reduce((s, l) => s + lh(l.size || 10), 0) + 2 * pad(cells[i])));
    room(ht);
    let x = x0;
    cells.forEach((c, i) => {
      page.drawRectangle({ x, y: y - ht, width: c.w, height: ht, color: c.fill, borderColor: C.line, borderWidth: .6 });
      let ty = y - pad(c);
      for (const l of laid[i]) {
        const font = l.font || F.r, size = l.size || 10; ty -= size * 1.02;
        const tx = c.center ? x + (c.w - font.widthOfTextAtSize(l.t, size)) / 2 : x + pad(c);
        page.drawText(l.t, { x: tx, y: ty, size, font, color: l.color || C.text }); ty -= size * .23;
      }
      x += c.w;
    });
    y -= ht;
  };
  const L = (t, o = {}) => ({ t: String(t ?? ''), ...o });
  const boxLines = (b, bold) => !b || !b.n ? [L('—', { color: C.dim })]
    : [L(`${b.n} · ${b.tp}-${b.sl}   ${winRate(b) === null ? '—' : winRate(b) + '%'}`, bold ? { font: F.b, size: 9.5 } : { size: 9.5 })];   // one line: trades · TP-SL, win rate
  const head = (names, widths, x0) => row(names.map((k, i) => ({ lines: [L(k, { font: F.b, size: 9.5, color: C.muted })], w: widths[i], fill: C.label, center: i > 0 })), x0);
  const title3 = (text, x) => page.drawText(clean(text), { x, y: y - 12, size: 12.5, font: F.b, color: C.gold });
  const h3 = (text, note) => { room(40); y -= 6; title3(text, M);
    if (note) page.drawText(clean(note), { x: M + F.b.widthOfTextAtSize(clean(text), 12.5) + 10, y: y - 12, size: 8, font: F.r, color: C.muted }); y -= 18; };
  const plain = (names, boxes, widths, x0) => { const best = bestOf(names.map(k => boxes[k]));
    names.forEach(k => { const b = boxes[k], fill = b === best ? C.best : undefined;
      row([{ lines: [L(k, { font: F.b })], w: widths[0], fill }, { lines: [L(b.n)], w: widths[1], fill, center: true }, { lines: [L(b.tp, { font: F.b, color: C.tp })], w: widths[2], fill, center: true },
        { lines: [L(b.sl, { font: F.b, color: C.sl })], w: widths[3], fill, center: true }, { lines: [L(winRate(b) === null ? '—' : winRate(b) + '%', { font: F.b })], w: widths[4], fill, center: true }], x0); }); };

  // ---------- first page: title and summary ----------
  newPage();
  para(PART[m].title, { font: F.b, size: 28, color: C.gold, gap: 2 });
  para(`${who ? who + ' · ' : ''}Downloaded on ${h.fmtDate(new Date().toISOString().slice(0, 10))}`, { color: C.muted, gap: 1 });
  para('Backup file: keep it safe. The Restore button reads every trade and screenshot back from this file.', { font: F.i, size: 10, color: C.muted, gap: 1 });
  const months = folders.slice().sort((a, b) => a.month.localeCompare(b.month));
  if (months.length) para('Months in this file: ' + months.map(f => h.monthName(f.month)).join(', '), { size: 9.5, color: C.muted });
  const shown = t => folders.some(f => f.id === t.folder);
  const inPages = trades.filter(shown);
  if (inPages.length) {
    const sum = summarize(inPages, h.strategy), a = sum.all, sh = sum.show;
    const wide = (first, n) => [first, ...Array(n).fill((TW - first) / n)];   // first column, then the rest share the width
    y -= 6; para('Summary', { font: F.b, size: 17, color: C.gold });
    head(['Total Trades', 'TP', 'SL', 'Win Rate', 'No result yet'], Array(5).fill(TW / 5));
    row([[a.n, C.text], [a.tp, C.tp], [a.sl, C.sl], [winRate(a) === null ? '—' : winRate(a) + '%', C.text], [a.n - a.tp - a.sl, C.muted]]
      .map(([v, color]) => ({ lines: [L(v, { font: F.b, size: 14, color })], w: TW / 5, center: true })));
    // Session and Day side by side
    const GAP = 14, HW = (TW - GAP) / 2, WS = [.28, .17, .15, .15, .25].map(k => k * HW), xR = M + HW + GAP, days = Object.keys(sum.day);
    room(30 + (Math.max(SESSIONS.length, days.length) + 1) * 21);   // both tables on the same page
    y -= 6; title3('Session', M); title3('Day', xR); y -= 18;
    const top = y;
    head(['Session', 'Trades', 'TP', 'SL', 'Win Rate'], WS, M); plain(SESSIONS, sum.session, WS, M);
    const leftEnd = y; y = top;
    head(['Day', 'Trades', 'TP', 'SL', 'Win Rate'], WS, xR); plain(days, sum.day, WS, xR);
    y = Math.min(y, leftEnd);
    // Fib Level win rate, one row per Fib button
    const WF = [TW * .32, TW * .17, TW * .17, TW * .17, TW * .17];
    if (sh.fib) { h3('Fib Level'); head(['Fib Level', 'Trades', 'TP', 'SL', 'Win Rate'], WF); plain(FIBS, sum.fib, WF, M); }
    // setups: every timeframe, then Overall (each trade counted once per setup)
    if (sh.setup && sh.setups.length) {
      const W6 = sh.setupTfs.length === 4 ? [TW * .24, TW * .15, TW * .15, TW * .15, TW * .15, TW * .16] : wide(TW * .3, sh.setupTfs.length + 1);
      h3('Setup', 'read from Reason · each box: trades · TP-SL, then win rate · Overall counts each trade once');
      head(['Setup', ...sh.setupTfs, 'Overall'], W6);
      const bestSetup = bestOf(sh.setups.map(n => sum.setup[n].all));
      sh.setups.forEach(n => { const fill = sum.setup[n].all === bestSetup ? C.best : undefined;
        row([{ lines: [L(n, { font: F.b })], w: W6[0], fill }, ...sh.setupTfs.map((tf, i) => ({ lines: boxLines(sum.setup[n][tf]), w: W6[i + 1], center: true, fill })),
          { lines: boxLines(sum.setup[n].all, true), w: W6.at(-1), center: true, fill }]); });
    }
    if (sh.setup && sum.unmatched.length) { y -= 4; para(`Not matched: ${sum.unmatched.length} trade${sum.unmatched.length > 1 ? 's' : ''} whose Reason has no setup with a timeframe (Trade No ${sum.unmatched.map(t => t.no).join(', ')})`, { size: 8.5, color: C.muted }); }
    if (sh.entry) {
      const W7 = sh.entryTfs.length === 4 ? [TW * .2, TW * .16, TW * .16, TW * .16, TW * .16, TW * .16] : wide(TW * .3, sh.entryTfs.length + 1);
      h3(sh.entryTitle, 'read from Entry'); head(['Type', 'All', ...sh.entryTfs], W7);
      const bestType = bestOf(sh.entries.map(n => sum.engulf[n].all));
      sh.entries.forEach(n => { const fill = sum.engulf[n].all === bestType ? C.best : undefined;
        row([{ lines: [L(entryLabel(n, sh), { font: F.b })], w: W7[0], fill }, { lines: boxLines(sum.engulf[n].all, true), w: W7[1], fill, center: true }, ...sh.entryTfs.map((tf, i) => ({ lines: boxLines(sum.engulf[n][tf]), w: W7[i + 2], fill, center: true }))]); });
    }
    y -= 6; para('Gold = the best win rate in that table. Win rate = TP / (TP + SL); trades with no result are not counted in it.', { font: F.i, size: 8.5, color: C.muted });
  }

  // ---------- every month, then every trade with its screenshots ----------
  const LW = TW * .26, VW = TW - LW, NW = TW * .1, DLW = TW * .11, DW = TW * .17, DYW = TW * .1, DYV = VW - NW - DLW - DW - DYW;
  const kept = new Map();   // trade id -> its screenshots (data URLs) for the attached backup data
  for (const [mi, f] of months.entries()) {
    if (mi > 0 || inPages.length) newPage();
    const ts = trades.filter(t => t.folder === f.id).sort((a, b) => (+a.no || Infinity) - (+b.no || Infinity) || (a.date + a.time).localeCompare(b.date + b.time));
    const tp = ts.filter(t => t.result === 'TP').length, sl = ts.filter(t => t.result === 'SL').length;
    para(`${m === 'Journal' ? 'Journal (Live)' : 'Backtest'} · ${h.monthName(f.month)}`, { font: F.b, size: 17, color: C.gold });
    para(`Total Trades ${ts.length}   ·   TP ${tp}   ·   SL ${sl}   ·   Win Rate ${tp + sl ? Math.round(tp / (tp + sl) * 100) : 0}%`, { size: 10.5, gap: 8 });
    if (!ts.length) para('No trades in this month.', { font: F.i, color: C.muted });
    for (const [i, t] of ts.entries()) {
      step.tick();
      if (i > 0) newPage();
      para(`Trade no- ${t.no}`, { font: F.b, size: 14, gap: 6 });
      const lab = (k, w) => ({ lines: [L(k, { font: F.b, color: C.muted })], w, fill: C.label, pad: 5 });
      row([lab('Trade No', LW), { lines: [L(t.no ?? '—', { font: F.b })], w: NW, pad: 5 }, lab('Date', DLW), { lines: [L(h.fmtDate(t.date) || '—')], w: DW, pad: 5 }, lab('Day', DYW), { lines: [L(t.day || '—')], w: DYV, pad: 5 }]);
      // one coloured line per result: "TP", or "M30 TP" and "M15 SL" when the trade has several entries
      const res = resultsOf(t).map(x => L([x.name, x.result || '—', x.pips && `  ${x.pips}`].filter(Boolean).join(' '), { font: F.b, color: x.result === 'TP' ? C.tp : x.result === 'SL' ? C.sl : C.text }));
      const has = fieldsOf(t, h.strategy);   // what the user's strategy asks for, and anything this trade has
      [['Time', t.time || '—'], ['Session', t.session || '—'], has.reason && ['Reason', t.reason || '—'], has.entry && ['Entry', t.entry || '—'], ['Result', res],
        has.rr && ['Risk Reward', `Minimum - ${t.rrMin || '—'}   &   Maximum - ${t.rrMax || '—'}`], has.fib && ['Fib Level', t.fib || '—'],
        has.bias.length && ['Bias', has.bias.map(k => `${k} ${['Bullish', 'Bearish'].includes(t.bias?.[k]) ? t.bias[k] : '—'}`).join('   ·   ')],
        ...(t.note ? [['Note', t.note]] : [])].filter(Boolean)
        .forEach(([k, v, o]) => row([lab(k, LW), { lines: Array.isArray(v) ? v : [L(v, o)], w: VW, pad: 5 }]));
      const srcs = await getShots(t);
      kept.set(t.id, srcs);
      // two screenshots share the room left under the details, so they stay on one page
      // at most two per page: the 3rd (and 5th...) starts a new page
      const maxH = srcs.length > 1 ? Math.max(140, (y - M - 28) / 2) : H - 2 * M - 10;
      for (const [k, src] of srcs.entries()) {
        const img = await embed(pdf, src);
        if (!img) continue;
        const s = Math.min(TW / img.width, maxH / img.height), w = img.width * s, ht = img.height * s;
        if (k > 0 && k % 2 === 0) newPage(); else room(ht + 12);
        y -= 12;
        page.drawImage(img, { x: M + (TW - w) / 2, y: y - ht, width: w, height: ht }); y -= ht;
      }
    }
  }

  // ---------- this part's backup data, attached inside the PDF ----------
  for (const t of trades) if (!kept.has(t.id)) kept.set(t.id, await getShots(t));   // trades whose month page is missing still go in
  const data = { app: 'trade-journal', kind: 'pdf-backup', v: 3, part: m, made: new Date().toISOString(), folders,
    trades: trades.map(t => { const { shotIds, thumb, shots, shot, ...rest } = t; return { ...rest, shots: kept.get(t.id) || [] }; }) };
  await pdf.attach(new TextEncoder().encode(JSON.stringify(data)), ATTACH, { mimeType: 'application/json', description: 'Trade Journal backup data (used by Restore)', creationDate: new Date(), modificationDate: new Date() });
  pdf.setTitle(PART[m].title); pdf.setAuthor(clean(who)); pdf.setCreator('Trade Journal'); pdf.setSubject('Trade Journal backup');
  return new Blob([await pdf.save()], { type: 'application/pdf' });
}

// a screenshot as a PDF picture: JPEG and PNG go in as they are, anything else is redrawn as JPEG first
async function embed(pdf, src) {
  const b = Uint8Array.from(atob(src.split(',')[1] || ''), c => c.charCodeAt(0));
  try {
    if (src.startsWith('data:image/jpeg') || src.startsWith('data:image/jpg')) return await pdf.embedJpg(b);
    if (src.startsWith('data:image/png')) return await pdf.embedPng(b);
  } catch { /* falls through to the redraw */ }
  const img = await new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  if (!img) return null;
  const c = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight });
  c.getContext('2d').drawImage(img, 0, 0);
  return pdf.embedJpg(Uint8Array.from(atob(c.toDataURL('image/jpeg', .9).split(',')[1]), ch => ch.charCodeAt(0)));
}

// Read a backup PDF made above: returns { folders, trades } with each trade's screenshots as data URLs.
export async function readBackupPdf(file) {
  const { PDFDocument, PDFName, PDFDict, PDFArray, PDFRawStream, decodePDFRawStream } = await import(PDFLIB);
  const pdf = await PDFDocument.load(new Uint8Array(await file.arrayBuffer()), { updateMetadata: false });
  const found = [];
  const walk = node => {   // the PDF's list of attached files (a "name tree": a Names list, or Kids that hold more)
    if (!node) return;
    const names = node.lookupMaybe(PDFName.of('Names'), PDFArray);
    if (names) for (let i = 0; i + 1 < names.size(); i += 2) found.push([names.lookup(i), names.lookup(i + 1, PDFDict)]);
    const kids = node.lookupMaybe(PDFName.of('Kids'), PDFArray);
    if (kids) for (let i = 0; i < kids.size(); i++) walk(kids.lookup(i, PDFDict));
  };
  walk(pdf.catalog.lookupMaybe(PDFName.of('Names'), PDFDict)?.lookupMaybe(PDFName.of('EmbeddedFiles'), PDFDict));
  for (const [name, spec] of found) {
    if (name?.decodeText?.() !== ATTACH) continue;
    const stream = spec?.lookupMaybe(PDFName.of('EF'), PDFDict)?.lookup(PDFName.of('F'));
    if (!(stream instanceof PDFRawStream)) continue;
    const data = JSON.parse(new TextDecoder().decode(decodePDFRawStream(stream).decode()));
    if (data && Array.isArray(data.trades)) return data;
  }
  throw new Error('No Trade Journal backup inside this PDF file');
}
