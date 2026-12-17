/* Download all months as one Word (.docx) file. Each trade is laid out like the trade detail view:
   Date / Day / Session / Time, then every screenshot, then Reason, Result, Entry, Risk Reward, Fib Level and Bias.
   The docx library is loaded only when the button is pressed. */
const DOCX = 'https://cdn.jsdelivr.net/npm/docx@9.5.1/+esm';
const GOLD = 'B8913A', MUTED = '777777', TP = '1F9D55', SL = 'D64545';

const imgSize = src => new Promise(res => { const i = new Image(); i.onload = () => res([i.naturalWidth, i.naturalHeight]); i.onerror = () => res([0, 0]); i.src = src; });
const bytes = src => Uint8Array.from(atob(src.split(',')[1]), c => c.charCodeAt(0));

export async function downloadWord({ folders, trades, getShots, who, h, onProgress }) {
  const { Document, Packer, Paragraph, TextRun, ImageRun, HeadingLevel, Table, TableRow, TableCell, WidthType, BorderStyle } = await import(DOCX);
  const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const noBorders = { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none };
  const line = { style: BorderStyle.SINGLE, size: 4, color: 'DDDDDD' };
  const txt = (text, o = {}) => new TextRun({ text: String(text ?? ''), ...o });
  const label = s => txt(s, { bold: true, color: MUTED, size: 18 });
  const cell = (children, w) => new TableCell({ children, width: { size: w, type: WidthType.PERCENTAGE }, margins: { top: 60, bottom: 60, left: 80, right: 80 } });
  const resultRun = r => txt(r || '—', { bold: true, color: r === 'TP' ? TP : r === 'SL' ? SL : undefined });

  const body = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [txt('Trade Journal')] }),
    new Paragraph({ children: [txt(`${who ? who + ' · ' : ''}Downloaded on ${h.fmtDate(new Date().toISOString().slice(0, 10))}`, { color: MUTED })] }),
  ];

  const order = ['Backtest', 'Journal'];
  const months = folders.slice().sort((a, b) => order.indexOf(a.mode) - order.indexOf(b.mode) || a.month.localeCompare(b.month));
  const total = trades.filter(t => months.some(f => f.id === t.folder)).length;
  let done = 0;

  for (const [mi, f] of months.entries()) {
    const ts = trades.filter(t => t.folder === f.id)
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time) || a.no - b.no);
    const tp = ts.filter(t => t.result === 'TP').length, sl = ts.filter(t => t.result === 'SL').length;
    const rrs = ts.filter(t => t.result === 'TP').map(t => h.rrNum(t.rrMax)).filter(n => !isNaN(n));
    body.push(
      new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: mi > 0, children: [txt(`${f.mode === 'Journal' ? 'Journal (Live)' : 'Backtest'} · ${h.monthName(f.month)}`)] }),
      new Paragraph({ spacing: { after: 200 }, children: [
        txt(`Total Trades ${ts.length}   ·   `), txt(`TP ${tp}`, { color: TP, bold: true }), txt('   ·   '), txt(`SL ${sl}`, { color: SL, bold: true }),
        txt(`   ·   Win Rate ${tp + sl ? Math.round(tp / (tp + sl) * 100) : 0}%   ·   Avg Max RR ${rrs.length ? '1:' + (rrs.reduce((a, b) => a + b, 0) / rrs.length).toFixed(1) : '—'}`),
      ] }),
    );
    if (!ts.length) body.push(new Paragraph({ children: [txt('No trades in this month.', { italics: true, color: MUTED })] }));

    for (const [i, t] of ts.entries()) {
      onProgress?.(++done, total);
      body.push(new Paragraph({ heading: HeadingLevel.HEADING_2, pageBreakBefore: i > 0, children: [txt(`Trade no- ${t.no}`)] }));
      body.push(new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: none, insideVertical: line },
        rows: [new TableRow({ children: [
          ['Date', h.fmtDate(t.date)], ['Day', t.day], ['Session', t.session || '—'], ['Time', h.fmtTime(t.time) || '—'],
        ].map(([k, v]) => cell([new Paragraph({ children: [label(k)] }), new Paragraph({ children: [txt(v || '—', { bold: true })] })], 25)) })],
      }));

      for (const src of await getShots(t)) {
        let [w, ht] = await imgSize(src);
        if (!w) continue;
        const s = Math.min(600 / w, 760 / ht);
        body.push(new Paragraph({ spacing: { before: 160 }, children: [new ImageRun({ type: 'jpg', data: bytes(src), transformation: { width: Math.round(w * s), height: Math.round(ht * s) } })] }));
      }

      const rows = [
        ['Reason', [txt(t.reason || '—')]],
        ['Result', [resultRun(t.result)]],
        ['Entry', [txt(t.entry || '—')]],
        ['Risk Reward', [txt(`Minimum - ${t.rrMin || '—'}   &   Maximum - ${t.rrMax || '—'}`)]],
        ['Fib Level', [txt(t.fib || '—')]],
        ['Bias', h.TF.flatMap((k, j) => [txt(`${j ? '   ·   ' : ''}${k} `, { bold: true }), txt(['Bullish', 'Bearish'].includes(t.bias?.[k]) ? t.bias[k] : '—')])],
      ];
      body.push(new Table({
        width: { size: 100, type: WidthType.PERCENTAGE }, borders: noBorders,
        rows: rows.map(([k, runs]) => new TableRow({ children: [
          cell([new Paragraph({ children: [txt(k, { bold: true, color: MUTED })] })], 22),
          cell([new Paragraph({ children: runs })], 78),
        ] })),
      }));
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
      ],
    },
    sections: [{ properties: { page: { margin: { top: 1000, bottom: 1000, left: 1000, right: 1000 } } }, children: body }],
  });
  const blob = await Packer.toBlob(doc);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `trade-journal-${new Date().toISOString().slice(0, 10)}.docx`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
