/* Win-rate summary for the first page of the Word and PDF files.
   Setups are read from Reason and engulfing types from Entry. Capital or small letters do not matter, and a
   timeframe may be written either way round: H1 = 1H, H4 = 4H, M15 = 15M, M5 = 5M.
   Win rate = TP / (TP + SL); a trade with no result yet is counted as a trade but not in the win rate. */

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
  ['Double Bottom (DB)', /double\s*-?\s*bottom|\bdb\b/],
  ['RBS (SBR)', /\brbs\b|\bsbr\b/],
];
export const TYPES = ['Type 1', 'Type 2', 'Type 3', 'Type 4'];
export const FIBS = ['Between 0.5 - 0.618', 'Between 0.71 - 0.79', 'Deep Discount', 'Major Liquidity'];   // the Fib Level buttons

const TF_RE = /(?<![a-z0-9])(h1|1h|h4|4h|m15|15m|m5|5m)(?![a-z0-9])/g;
const TF_OF = { h1: 'H1', '1h': 'H1', h4: 'H4', '4h': 'H4', m15: 'M15', '15m': 'M15', m5: 'M5', '5m': 'M5' };

// "1H TJL1 , 15m tjl1" -> [['H1', 'TJL1'], ['M15', 'TJL1']]: each setup belongs to the timeframe written before it
export function setupsOf(reason) {
  const s = String(reason || '').toLowerCase(), marks = [...s.matchAll(TF_RE)], found = new Map();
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

const box = () => ({ n: 0, tp: 0, sl: 0 });
const add = (b, t) => { b.n++; if (t.result === 'TP') b.tp++; else if (t.result === 'SL') b.sl++; };
export const winRate = b => b && b.tp + b.sl ? Math.round(b.tp / (b.tp + b.sl) * 100) : null;
// the single best box of a table (highest win rate, then more trades); null when nothing has a result yet
export const bestOf = boxes => boxes.reduce((best, b) => winRate(b) === null ? best
  : !best || winRate(b) > winRate(best) || (winRate(b) === winRate(best) && b.tp + b.sl > best.tp + best.sl) ? b : best, null);

export function summarize(trades) {
  const all = box(), session = Object.fromEntries(SESSIONS.map(k => [k, box()]));
  const day = Object.fromEntries(WEEK.map(k => [k, box()]));
  const setup = Object.fromEntries(SETUPS.map(([k]) => [k, { all: box(), ...Object.fromEntries(TFS.map(tf => [tf, box()])) }]));
  const engulf = Object.fromEntries(TYPES.map(k => [k, { all: box(), ...Object.fromEntries(TFS.map(tf => [tf, box()])) }]));
  const fib = Object.fromEntries(FIBS.map(k => [k, box()]));   // older values (None, a typed level) are not counted here
  const unmatched = [];
  for (const t of trades) {
    add(all, t);
    if (session[t.session]) add(session[t.session], t);
    if (fib[t.fib]) add(fib[t.fib], t);
    if (t.day) add(day[t.day] ||= box(), t);   // a weekend day only shows if a trade has one
    const su = setupsOf(t.reason);
    su.forEach(([tf, name]) => add(setup[name][tf], t));
    new Set(su.map(([, name]) => name)).forEach(name => add(setup[name].all, t));   // Overall: each trade once per setup
    if (!su.length) unmatched.push(t);
    const es = String(t.entry || '').split(',').map(engulfOf).filter(Boolean);   // one or more entries
    new Set(es.map(e => e.type)).forEach(type => add(engulf[type].all, t));
    new Set(es.filter(e => e.tf).map(e => e.type + '|' + e.tf)).forEach(k => { const [type, tf] = k.split('|'); if (engulf[type][tf]) add(engulf[type][tf], t); });
  }
  return { all, session, day, fib, setup, engulf, unmatched };
}
