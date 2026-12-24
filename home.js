/* Home page (shown until login): one real journal page. The candles of its chart stand up from the paper;
   scrolling turns the page to face you, then pulls back until the whole month and its win rate are in view.
   Plain CSS 3D, no library, so it stays light on phones. All trades here are samples. */
const gate = document.getElementById('gate'), track = gate.querySelector('.home__track'), stage = gate.querySelector('.home__stage');
const wall = gate.querySelector('.wall'), stops = [...gate.querySelectorAll('.stop')];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const N = innerWidth < 700 ? 15 : 22;   // fewer candles on phones
const W = 464, H = 270;                 // chart size inside the page

// the first one is the page you see; path = where price goes (0 bottom, 1 top), long = bought
const TRADES = [
  { no: 13, date: '07-12-2026', time: '13:45', session: 'London', reason: 'H1 RBS, M15 TJL2', entry: 'M5 Engulfing Type 1', result: 'TP', rr: '1:3', bias: 'Bullish', long: 1, path: [.62, .5, .36, .24, .3, .5, .66, .84], at: .5 },
  { no: 12, date: '04-12-2026', time: '19:10', session: 'New York', reason: 'M15 QML', entry: 'M5 Engulfing Type 2', result: 'SL', rr: '1:2', bias: 'Bullish', long: 1, path: [.8, .66, .72, .5, .42, .5, .34, .22], at: .55 },
  { no: 14, date: '09-12-2026', time: '14:20', session: 'London', reason: 'H1 SBR, M15 TJL1', entry: 'M5 Engulfing Type 1', result: 'TP', rr: '1:3', bias: 'Bearish', long: 0, path: [.3, .46, .58, .76, .7, .5, .36, .18], at: .5 },
  { no: 15, date: '11-12-2026', time: '13:05', session: 'London', reason: 'H4 RBS, M15 QML', entry: 'M5 Engulfing Type 3', result: 'TP', rr: '1:4', bias: 'Bullish', long: 1, path: [.5, .36, .42, .26, .2, .44, .6, .86], at: .55 },
  { no: 16, date: '15-12-2026', time: '20:30', session: 'New York', reason: 'M15 TJL1', entry: 'M5 Engulfing Type 2', result: 'SL', rr: '1:2', bias: 'Bearish', long: 0, path: [.26, .4, .34, .52, .6, .54, .68, .8], at: .55 },
  { no: 17, date: '18-12-2026', time: '14:55', session: 'London', reason: 'H1 Double Bottom, M15 RBS', entry: 'M5 Engulfing Type 1', result: 'TP', rr: '1:3', bias: 'Bullish', long: 1, path: [.7, .5, .28, .42, .27, .46, .7, .82], at: .52 },
];

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (p, a, b) => { const t = clamp((p - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

function candles(t, n) {
  const at = x => { const f = x * (t.path.length - 1), i = Math.min(t.path.length - 2, Math.floor(f)); return mix(t.path[i], t.path[i + 1], f - i); };
  let open = at(0);
  return Array.from({ length: n }, (_, i) => {
    const close = clamp(at((i + 1) / n) + Math.sin(i * 2.4 + t.no) * .035, .06, .94), hi = Math.max(open, close), lo = Math.min(open, close);
    const c = { up: close >= open, top: (1 - hi) * H, h: Math.max(4, (hi - lo) * H), wt: (1 - hi) * H - 5 - Math.abs(Math.sin(i * 1.3)) * 9, wb: (1 - lo) * H + 5 + Math.abs(Math.cos(i * 1.7)) * 9 };
    open = close; return c;
  });
}
// the long / short tool from the chart: green down to the entry, red to the stop
function plan(t) {
  const entry = t.path[Math.round(t.at * 7)], last = t.path[7], win = t.result === 'TP', step = Math.abs(last - entry);
  const goal = win ? last : entry + (t.long ? 1 : -1) * step * 2, stop = win ? entry - (last - entry) / 3 : last;
  const box = (a, b, c) => { const y = (1 - Math.max(a, b)) * H; return `<rect x="${t.at * W}" y="${y}" width="${W * (1 - t.at)}" height="${Math.abs(a - b) * H}" fill="${c}"/>`; };
  const grid = [1, 2, 3, 4].map(i => `<path d="M0 ${i * H / 5}H${W}M${i * W / 5} 0V${H}" stroke="#dfe6ec"/>`).join('');
  return grid + box(entry, clamp(goal, .03, .97), 'rgba(31,157,85,.16)') + box(entry, clamp(stop, .03, .97), 'rgba(214,69,69,.16)') + `<path d="M${t.at * W} ${(1 - entry) * H}H${W}" stroke="#5d6b78" stroke-width="1.5"/>`;
}
const flat = t => candles(t, N).map((c, i) => { const w = W / N, x = i * w + w * .2, f = c.up ? '#1f9d55' : '#d64545';
  return `<path d="M${x + w * .3} ${c.wt}V${c.wb}" stroke="${f}" stroke-width="2"/><rect x="${x}" y="${c.top}" width="${w * .6}" height="${c.h}" fill="${f}"/>`; }).join('');
const solid = t => candles(t, N).map((c, i) => { const w = W / N;
  return `<i class="c ${c.up ? 'up' : 'dn'}" style="--i:${i};left:${i * w + w * .2}px;top:${c.top}px;width:${w * .6}px;height:${c.h}px;--d:${Math.round(30 + c.h * .8)}px"><u style="top:${c.wt - c.top}px;height:${c.wb - c.wt}px"></u><b class="s1"></b><b class="s2"></b><b class="s0"></b></i>`; }).join('');
const page = (t, first) => `<article class="jp"><header><h3>Trade no- ${t.no}</h3><span class="jp__res ${t.result}">${t.result}</span></header>
  <div class="jp__shot"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${plan(t)}${first ? '' : flat(t)}</svg>${first ? `<div class="jp__c">${solid(t)}</div>` : ''}</div>
  <dl>${[['Date', `${t.date}, ${t.time}`], ['Session', t.session], ['Reason', t.reason], ['Entry', t.entry], ['Risk Reward', t.rr], ['Bias', t.bias]].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></article>`;
// the page you start with sits in the middle of the top row
wall.innerHTML = [1, 0, 2, 3, 4, 5].map(i => page(TRADES[i], i === 0)).join('');
const pages = [...wall.children], hero = pages[1], others = pages.filter(p => p !== hero);
const chart = hero.querySelector('.jp__c');
const stat = k => gate.querySelector(`[data-stat=${k}]`);

let S = [], phone = false;
function measure() {
  const w = stage.clientWidth, h = stage.clientHeight; phone = w < 900;
  // the free space beside (or, on a phone, under) the text of each stop
  const room = i => {
    const c = stops[i].getBoundingClientRect(), s = stage.getBoundingClientRect();
    return phone ? { x: 16, y: c.bottom - s.top + 20, w: w - 32, h: Math.max(180, h - (c.bottom - s.top) - 36) }
      : { x: c.right - s.left + 40, y: 32, w: w - (c.right - s.left) - 72, h: h - 64 };
  };
  const pw = hero.offsetWidth, ph = hero.offsetHeight, ww = wall.offsetWidth, wh = wall.offsetHeight;
  const hx = hero.offsetLeft + pw / 2, hy = hero.offsetTop + ph / 2;
  const at = (r, o) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2, ...o });
  const a = room(0), b = room(1), c = room(2);
  S = [
    at(a, { fx: hx, fy: hy - ph * .12, s: Math.min(1.05, phone ? a.w * 1.16 / 800 : Math.min(a.w * 1.2 / 800, a.h / 560)), rx: 54, rz: -34 }),
    at(b, { fx: hx, fy: hy, s: Math.min(1, b.w / pw, b.h / ph), rx: 0, rz: 0 }),
    at(c, { fx: ww / 2, fy: wh / 2, s: Math.min(c.w / ww, c.h / wh), rx: 0, rz: 0 }),
  ];
}
function draw() {
  if (!gate.offsetHeight) return;   // signed in: the home page is hidden
  const p = still ? 1 : clamp(-track.getBoundingClientRect().top / (track.offsetHeight - stage.offsetHeight));
  const a = seg(p, .04, .4), b = seg(p, .54, .74), v = k => mix(mix(S[0][k], S[1][k], a), S[2][k], b);
  wall.style.transform = `translate(${v('x')}px,${v('y')}px) perspective(1900px) scale(${v('s')}) rotateX(${v('rx')}deg) rotateZ(${v('rz')}deg) translate(${-v('fx')}px,${-v('fy')}px)`;
  chart.style.transform = `scaleZ(${Math.max(.01, 1 - a)})`;
  let shown = 1;
  others.forEach((el, i) => { const t = seg(p, .75 + i * .035, .82 + i * .035); el.style.opacity = t; el.style.transform = `translateY(${(1 - t) * 70}px)`; if (t > .5) shown++; });
  const r = TRADES.slice(0, shown).map(t => t.result), tp = r.filter(x => x === 'TP').length;
  stat('n').textContent = shown; stat('tp').textContent = tp; stat('sl').textContent = shown - tp; stat('win').textContent = Math.round(tp / shown * 100) + '%';
  if (!still) [1 - seg(p, .08, .18), Math.min(seg(p, .2, .28), 1 - seg(p, .5, .56)), seg(p, .72, .78)].forEach((o, i) => { stops[i].style.opacity = o; stops[i].inert = o < .5; stops[i].style.visibility = o ? 'visible' : 'hidden'; });
}
let queued = false;
const later = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; draw(); }); } };
const reset = () => { if (gate.offsetHeight) { measure(); draw(); } };
gate.classList.toggle('home--still', still);
addEventListener('scroll', later, { passive: true });
new ResizeObserver(reset).observe(gate);   // also runs when the page appears after logout
document.fonts?.ready.then(reset);
