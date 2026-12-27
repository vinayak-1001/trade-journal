/* A user's own trade strategy: what New Trade asks for. Changed under "My strategy" in the name menu and saved in the
   user's account. The defaults are the form as it always was. Date, day, time, session, screenshots and TP / SL are
   always in the form, so they are not part of this. Saved trades never change when the strategy does. */
export const ALL_TF = ['M1', 'M3', 'M5', 'M15', 'M30', 'H1', 'H4', '1D', '1W'];
export const LEVELS = ['TJL1', 'TJL2', 'Level 3', 'Level 4', 'QML (A+)', 'Double Bottom / Top', 'RBS / SBR'];
export const ENGULF = ['Engulfing Type 1', 'Engulfing Type 2', 'Engulfing Type 3', 'Engulfing Type 4'];
const FORM_TF = ['M5', 'M15', 'M30', 'H1', 'H4', '1D'];
export const DEFAULT = {
  reason: { on: true, list: LEVELS, tfs: FORM_TF },
  entry: { on: true, list: ENGULF, tfs: FORM_TF },
  rr: { on: true },
  pips: { on: false },
  fib: { on: true },
  bias: { on: true, tfs: ['M15', 'H1', 'H4', '1D'] },
};

// whatever was saved, made safe to use; anything missing takes its default
export function clean(s) {
  const out = {};
  for (const [k, d] of Object.entries(DEFAULT)) {
    const v = s?.[k] || {};
    out[k] = { on: typeof v.on === 'boolean' ? v.on : d.on };
    if (d.list) out[k].list = Array.isArray(v.list) ? v.list.filter(x => typeof x === 'string' && x) : [...d.list];
    if (d.tfs) out[k].tfs = ALL_TF.filter(x => (Array.isArray(v.tfs) ? v.tfs : d.tfs).includes(x));
  }
  return out;
}
const same = (a, b) => a.length === b.length && b.every(x => a.includes(x));
export const isDefault = (s, k) => same(s[k].list, DEFAULT[k].list) && same(s[k].tfs, DEFAULT[k].tfs);

const biased = (t, k) => ['Bullish', 'Bearish'].includes(t?.bias?.[k]);
// what to show for a trade: everything the strategy asks for, and anything the trade already has saved
export const fieldsOf = (t, s) => ({
  reason: s.reason.on || !!t?.reason,
  entry: s.entry.on || !!t?.entry,
  rr: s.rr.on || !!(t?.rrMin || t?.rrMax),
  pips: s.pips.on || !!t?.pips?.some(p => p !== ''),
  fib: s.fib.on || !!t?.fib,
  bias: [...ALL_TF].reverse().filter(k => (s.bias.on && s.bias.tfs.includes(k)) || biased(t, k)),   // 1D first, as before
});
