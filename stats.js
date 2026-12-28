/* Win-rate summary for the first page of the Word and PDF files.
   Setups are read from Reason and engulfing types from Entry. Capital or small letters do not matter, and a
   timeframe may be written either way round: H1 = 1H, H4 = 4H, M15 = 15M, M5 = 5M.
   Win rate = TP / (TP + SL); a trade with no result yet is counted as a trade but not in the win rate. */

import { ALL_TF, ENGULF, clean, isDefault } from './strategy.js?v=2';

export const TFS = ['H4', 'H1', 'M15', 'M5'];
export const SESSIONS = ['Asian', 'London', 'New York'];
const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

// setups, in the order they are listed; each pattern is tried on lower-case text
export const SETUPS = [
  ['TJL1', /tjl\s*-?\s*1(?!\d)/],
  ['TJL2', /tjl\s*-?\s*2(?!\d)/],
  ['Level 3', /(?:level|lvl)\s*-?\s*3(?!\d)/],
  ['Level 4', /(?:level|lvl)\s*-?\s*4(?!\d)/],
  ['QML (A+)', /\bqml\b|(?<![a-z0-9])a\s*\+|\ba\s*plus\b/],
  ['Double Bottom / Top', /double\s*-?\s*(?:bottom|top)|\bdb\b|\bdt\b/],   // bottom and top are one level
  ['RBS / SBR', /\brbs\b|\bsbr\b/],   // RBS and SBR are one level
];
export const FIBS = ['Between 0.5 - 0.618', 'Between 0.71 - 0.79', 'Deep Discount', 'Major Liquidity'];   // the Fib Level buttons

const TF_RE = /(?<![a-z0-9])(h1|1h|h4|4h|m15|15m|m5|5m|m1|1m|m3|3m|w1|1w)(?![a-z0-9])/g;
const TF_ANY = /(?<![a-z0-9])(h1|1h|h4|4h|m15|15m|m5|5m|m1|1m|m3|3m|w1|1w|m30|30m|1d|d1)(?![a-z0-9])/g;   // for a changed strategy
const TF_OF = { h1: 'H1', '1h': 'H1', h4: 'H4', '4h': 'H4', m15: 'M15', '15m': 'M15', m5: 'M5', '5m': 'M5', m1: 'M1', '1m': 'M1', m3: 'M3', '3m': 'M3', w1: '1W', '1w': '1W', m30: 'M30', '30m': 'M30', '1d': '1D', d1: '1D' };

// "1H TJL1 , 15m tjl1" -> [['H1', 'TJL1'], ['M15', 'TJL1']]: each setup belongs to the timeframe written before it
export function setupsOf(reason, re = TF_RE) {
  const s = String(reason || '').toLowerCase(), marks = [...s.matchAll(re)], found = new Map();
  marks.forEach((m, i) => {
    const part = s.slice(m.index + m[0].length, i + 1 < marks.length ? marks[i + 1].index : s.length);
    for (const [name, re] of SETUPS) if (re.test(part)) found.set(TF_OF[m[1]] + '|' + name, [TF_OF[m[1]], name]);
  });
  return [...found.values()];
}

// "15M ENGULFING TYPE 2" -> { tf: 'M15', type: 'Type 2' }; tf is '' when no timeframe is written
export function engulfOf(entry) {
  const s = String(entry || '').toLowerCase(), m = s.match(/type\s*-?\s*([1-4])(?!\d)/);
  if (!m) return null;
  const tf = [...s.matchAll(TF_RE)][0];
  return { tf: tf ? TF_OF[tf[1]] : '', type: 'Type ' + m[1] };
}

// Results of a trade: one per entry when it has several (t.results, in the order of Entry), else the single t.result.
// Each is named after its entry's timeframe: "M30", "M15"; two entries on one timeframe become "M15 E1", "M15 E2".
export const entryNames = tfs => tfs.map((tf, i) => !tf ? 'E' + (i + 1) : tfs.filter(x => x === tf).length > 1 ? `${tf} E${i + 1}` : tf);
// saved as 45 or -20, one per result -> "+45 pips", "-20 pips"
const pipsText = p => typeof p === 'number' ? `${p < 0 ? '-' : '+'}${Math.abs(p)} pips` : '';
export function resultsOf(t) {
  if (!(t.results?.length > 1)) return [{ name: '', result: t.result || '', pips: pipsText(t.pips?.[0]) }];
  const parts = String(t.entry || '').split(','), names = entryNames(t.results.map((_, i) => (String(parts[i] || '').match(/\b(M1|M3|M5|M15|M30|H1|H4|1D|1W)\b/) || [])[1] || ''));
  return t.results.map((result, i) => ({ name: names[i], result, pips: pipsText(t.pips?.[i]) }));
}
// the whole trade counts as TP when at least one entry hit TP, and as SL when every entry hit SL
export const overall = results => results.includes('TP') ? 'TP' : results.length && results.every(r => r === 'SL') ? 'SL' : '';

const box = () => ({ n: 0, tp: 0, sl: 0 });
const add = (b, t) => { b.n++; if (t.result === 'TP') b.tp++; else if (t.result === 'SL') b.sl++; };
export const winRate = b => b && b.tp + b.sl ? Math.round(b.tp / (b.tp + b.sl) * 100) : null;
// the single best box of a table (highest win rate, then more trades); null when nothing has a result yet
export const bestOf = boxes => boxes.reduce((best, b) => winRate(b) === null ? best
  : !best || winRate(b) > winRate(best) || (winRate(b) === winRate(best) && b.tp + b.sl > best.tp + best.sl) ? b : best, null);

// one of the user's own names, saved as "M15 Order Block" or "Order Block" -> ['M15', 'Order Block']
function ownOf(part, names) {
  const p = part.trim(), m = p.match(new RegExp(`^(${ALL_TF.join('|')})\\s+(.+)$`)), find = x => names.find(n => n.toLowerCase() === x.trim().toLowerCase());
  return m && find(m[2]) ? [m[1], find(m[2])] : find(p) ? ['', find(p)] : null;
}
// the four most used timeframes of a changed strategy, highest first
function topTfs(tfs, found) {
  const n = k => found.filter(x => x === k).length;
  return [...ALL_TF].reverse().filter(k => [...tfs].reverse().sort((a, b) => n(b) - n(a)).slice(0, 4).includes(k));
}

// `strategy` = the user's own (strategy.js). `show` says which tables the summary has, and their rows and columns.
export function summarize(trades, strategy = clean()) {
  const r = strategy.reason, e = strategy.entry, plainR = isDefault(strategy, 'reason'), plainE = isDefault(strategy, 'entry');
  const known = new Set(SETUPS.map(([k]) => k)), ownR = r.list.filter(k => !known.has(k)), ownE = e.list.filter(k => !ENGULF.includes(k));
  const reasons = t => { const got = [...setupsOf(t.reason, plainR ? TF_RE : TF_ANY).filter(([, k]) => r.list.includes(k)), ...String(t.reason || '').split(',').map(p => ownOf(p, ownR)).filter(Boolean)];
    return [...new Map(got.map(x => [x.join('|'), x])).values()]; };
  const entry = p => { const own = ownOf(p, ownE); if (own) return { tf: own[0], type: own[1] };
    const g = engulfOf(p); if (!g || !e.list.includes('Engulfing ' + g.type) || !/engulf/i.test(p) && !plainE) return null;
    const any = plainE ? null : [...p.toLowerCase().matchAll(TF_ANY)][0]; return { tf: any ? TF_OF[any[1]] : g.tf, type: 'Engulfing ' + g.type }; };
  const show = {
    fib: strategy.fib.on || trades.some(t => t.fib),
    setup: r.on || trades.some(t => t.reason), setups: r.list, setupTfs: plainR ? TFS : topTfs(r.tfs, trades.flatMap(t => reasons(t).map(x => x[0]))),
    entry: e.on || trades.some(t => t.entry), entries: e.list, entryTfs: plainE ? TFS : topTfs(e.tfs, trades.flatMap(t => String(t.entry || '').split(',').map(p => entry(p)?.tf))),
    entryTitle: ownE.length ? 'Entry' : 'Engulfing',
  };
  const all = box(), session = Object.fromEntries(SESSIONS.map(k => [k, box()]));
  const day = Object.fromEntries(WEEK.map(k => [k, box()]));
  const table = (names, tfs) => Object.fromEntries(names.map(k => [k, { all: box(), ...Object.fromEntries(tfs.map(tf => [tf, box()])) }]));
  const setup = table(show.setups, show.setupTfs), engulf = table(show.entries, show.entryTfs);
  const fib = Object.fromEntries(FIBS.map(k => [k, box()]));   // older values (None, a typed level) are not counted here
  const unmatched = [];
  for (const t of trades) {
    add(all, t);
    if (session[t.session]) add(session[t.session], t);
    for (const k of new Set(String(t.fib || '').split(', '))) if (fib[k]) add(fib[k], t);   // a trade with two levels counts in both
    if (t.day) add(day[t.day] ||= box(), t);   // a weekend day only shows if a trade has one
    const su = reasons(t);
    su.forEach(([tf, name]) => { if (setup[name][tf]) add(setup[name][tf], t); });
    new Set(su.map(([, name]) => name)).forEach(name => add(setup[name].all, t));   // Overall: each trade once per setup
    if (!su.length && (r.on || t.reason)) unmatched.push(t);
    if (t.results?.length > 1) {   // every entry has its own result, so each one is counted with it
      String(t.entry || '').split(',').forEach((p, i) => { const g = entry(p), one = { result: t.results[i] };
        if (g) { add(engulf[g.type].all, one); if (engulf[g.type][g.tf]) add(engulf[g.type][g.tf], one); } });
      continue;
    }
    const es = String(t.entry || '').split(',').map(entry).filter(Boolean);   // one or more entries
    new Set(es.map(g => g.type)).forEach(type => add(engulf[type].all, t));
    new Set(es.filter(g => g.tf).map(g => g.type + '|' + g.tf)).forEach(k => { const [type, tf] = k.split('|'); if (engulf[type][tf]) add(engulf[type][tf], t); });
  }
  return { all, session, day, fib, setup, engulf, unmatched, show };
}
// "Engulfing Type 1" is written "Type 1" under the heading Engulfing
export const entryLabel = (name, show) => show.entryTitle === 'Engulfing' ? name.replace('Engulfing ', '') : name;
