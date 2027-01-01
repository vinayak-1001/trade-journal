/* Position size calculator (the button in the bottom right corner).
   Account money is USDT, counted as 1 USDT = 1 USD. Nothing typed here is saved or sent.
   Pairs that do not end in USD need an exchange rate: daily rates from frankfurter.dev, no key. */
export const PAIRS = ['XAUUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'USDCAD', 'AUDUSD', 'NZDUSD'];
const GOLD = 'XAUUSD';   // one lot is 100 ounces and one pip is 0.10 in the price
const unitsIn = pair => pair === GOLD ? 100 : 100000;
// what one pip of one standard lot is worth in USDT; rates = how much of each currency one USD buys
export function pipValue(pair, rates) {
  const quote = pair.slice(3), rate = quote === 'USD' ? 1 : rates[quote];
  return rate ? unitsIn(pair) * (pair === GOLD ? .1 : quote === 'JPY' ? .01 : .0001) / rate : NaN;
}
// rounded down to 0.01 lot, so the loss never goes over the amount at risk
export const lotFor = (risk, pips, value) => Math.floor(risk / (pips * value) * 100 + 1e-6) / 100;
const STOPS = [10, 15, 20, 30, 50, 100, 150, 200];   // pips, shown with the lot for each

// round logos, drawn here so nothing has to be downloaded: each currency's flag, and gold bars for XAU
const star = (x, y, r, more = '') => `<path d="${Array.from({ length: 10 }, (_, i) => { const a = Math.PI * i / 5, q = i % 2 ? r * .42 : r; return (i ? 'L' : 'M') + (x + q * Math.sin(a)).toFixed(2) + ' ' + (y - q * Math.cos(a)).toFixed(2); }).join('')}Z" ${more}/>`;
const jack = '<path d="M0 0 24 24M24 0 0 24" stroke="#fff" stroke-width="5"/><path d="M0 0 24 24M24 0 0 24" stroke="#cf142b" stroke-width="2"/><path d="M12 0v24M0 12h24" stroke="#fff" stroke-width="8"/><path d="M12 0v24M0 12h24" stroke="#cf142b" stroke-width="4.600"/>';
const south = (sea, stars) => `<path fill="${sea}" d="M0 0h24v24H0z"/><svg width="13" height="12" viewBox="0 0 24 24" preserveAspectRatio="none">${jack}</svg>${stars}`;
const FLAGS = {
  XAU: '<path fill="#f3c63f" d="M0 0h24v24H0z"/><g fill="#fff3c4" stroke="#8a5f00" stroke-width="1.100" stroke-linejoin="round"><path d="M9.300 6.500h5.400l1.600 5H7.700z"/><path d="M5.300 12.500h5.400l1.300 5H3.700z"/><path d="M13.300 12.500h5.400l1.600 5H12z"/></g>',
  USD: '<path fill="#fff" d="M0 0h24v24H0z"/><path d="M0 1.700h24M0 8.600h24M0 15.400h24M0 22.300h24" stroke="#c8283c" stroke-width="3.400"/><path fill="#2b3f7e" d="M0 0h13v13.700H0z"/><g fill="#fff"><circle cx="5" cy="5" r="1"/><circle cx="9.500" cy="5" r="1"/><circle cx="5" cy="9.500" r="1"/><circle cx="9.500" cy="9.500" r="1"/></g>',
  EUR: '<path fill="#1f419b" d="M0 0h24v24H0z"/><g fill="#ffd617">' + Array.from({ length: 12 }, (_, i) => `<circle cx="${(12 + 7 * Math.sin(i * Math.PI / 6)).toFixed(2)}" cy="${(12 - 7 * Math.cos(i * Math.PI / 6)).toFixed(2)}" r="1.150"/>`).join('') + '</g>',
  GBP: '<path fill="#1b2f73" d="M0 0h24v24H0z"/>' + jack,
  JPY: '<path fill="#fff" d="M0 0h24v24H0z"/><circle cx="12" cy="12" r="6" fill="#c8102e"/>',
  CHF: '<path fill="#d8232a" d="M0 0h24v24H0z"/><path d="M12 5.500v13M5.500 12h13" stroke="#fff" stroke-width="4"/>',
  CAD: '<path fill="#fff" d="M0 0h24v24H0z"/><path fill="#d52b1e" d="M0 0h5.500v24H0zM18.500 0H24v24h-5.500zM12 5l1.300 2.400 1.400-.7-.5 3.400 1.700-1.500.4 1 1.900-.3-.8 2.100.9.600-3.300 2.600.3 1.200-2.900-.4v3h-.8v-3l-2.900.4.3-1.200L5.700 12l.9-.6-.8-2.100 1.900.3.4-1 1.700 1.500-.5-3.400 1.400.7z"/>',
  AUD: south('#1c2f80', '<g fill="#fff">' + star(6.5, 17.5, 3) + star(17, 5, 1.9) + star(20.5, 10, 1.7) + star(14.5, 11.5, 1.7) + star(17.5, 18, 1.9) + '</g>'),
  NZD: south('#14235c', '<g fill="#e3263a" stroke="#fff" stroke-width=".7">' + star(17, 5, 2.2) + star(20.3, 10.5, 2) + star(13.8, 12, 2) + star(17, 18, 2.4) + '</g>'),
};
const logo = c => `<svg viewBox="0 0 24 24" aria-hidden="true">${FLAGS[c]}</svg>`;
const face = pair => `<span class="pairlogo">${logo(pair.slice(0, 3))}${logo(pair.slice(3))}</span>${pair}`;

const form = globalThis.document?.querySelector('#calcForm');
if (form) start();

function start() {
  const $ = s => document.querySelector(s), f = form.elements, modal = $('#calcModal'), out = $('#calcOut');
  const num = el => { const s = el.value.replace(/,/g, '').trim(); return /^(\d+\.?\d*|\.\d+)$/.test(s) ? +s : NaN; };
  const show = (n, d = 2, min = d) => n.toLocaleString('en-US', { minimumFractionDigits: min, maximumFractionDigits: d });
  const plain = n => String(+n.toFixed(2));
  let typed = 'percent', rates = {}, day = '', waiting = false;
  // the pair list: radio buttons in a drop-down, so the arrow keys work and the logos can be shown
  const picker = $('#calcPick'), pickBtn = $('#calcPair');
  $('#calcPairs').innerHTML = PAIRS.map((p, i) => `<label><input type="radio" name="pair" value="${p}"${i ? '' : ' checked'}><span>${face(p)}</span></label>`).join('');
  const openPairs = (open, back) => {
    picker.classList.toggle('open', open); pickBtn.setAttribute('aria-expanded', open);
    if (open) picker.querySelector('input:checked').focus(); else if (back) pickBtn.focus();
  };
  pickBtn.addEventListener('click', () => openPairs(!picker.classList.contains('open')));
  $('#calcPairs').addEventListener('click', e => { if (e.target.tagName !== 'INPUT') setTimeout(() => openPairs(false, true)); });   // a click on a row; the arrow keys leave the list open
  picker.addEventListener('keydown', e => {
    if (!picker.classList.contains('open') || !['Escape', 'Enter', 'Tab'].includes(e.key)) return;
    if (e.key !== 'Tab') { e.preventDefault(); e.stopPropagation(); }   // Esc closes the list, not the calculator
    openPairs(false, e.key !== 'Tab');
  });
  document.addEventListener('click', e => { if (!picker.contains(e.target)) openPairs(false); });

  // the last rates that arrived stay in this browser, so the calculator also works without internet
  const use = r => { rates = r.rates; day = r.day; };
  try { const r = JSON.parse(localStorage.getItem('tj-rates')); if (r?.rates) use(r); } catch { /* none yet */ }
  async function getRates() {
    if (waiting) return;
    waiting = true;
    try {
      const need = PAIRS.map(p => p.slice(3)).filter(c => c !== 'USD');
      const res = await fetch('https://api.frankfurter.dev/v2/rates?base=USD&quotes=' + need, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error('rates ' + res.status);
      const list = (await res.json()).filter(x => x.rate > 0);
      use({ rates: Object.fromEntries(list.map(x => [x.quote, x.rate])), day: list.map(x => x.date).sort()[0] });
      try { localStorage.setItem('tj-rates', JSON.stringify({ rates, day })); } catch { /* storage is blocked */ }
    } catch (e) { console.warn(e); }
    waiting = false;
    work();
  }

  const stops = $('#calcStops');
  stops.innerHTML = STOPS.map(n => `<button type="button" data-pips="${n}"><span>${n} pips</span><b></b></button>`).join('');
  const say = text => { out.innerHTML = `<p class="calc__wait">${text}</p>`; };
  function work() {
    const size = num(f.size), other = typed === 'percent' ? f.money : f.percent;
    const given = num(f[typed]);
    other.value = size > 0 && given >= 0 ? plain(typed === 'percent' ? size * given / 100 : given / size * 100) : '';
    const risk = typed === 'money' ? given : size * given / 100, pips = num(f.pips);
    const over = risk > size + 1e-9;
    $('#calcOver').hidden = !over;
    [f.percent, f.money].forEach(el => el.setAttribute('aria-invalid', over));
    const pair = f.pair.value; $('#calcPairNow').innerHTML = face(pair);
    const value = pipValue(pair, rates), ready = size > 0 && risk > 0 && !over && value > 0;
    stops.querySelectorAll('button').forEach(b => {
      const n = +b.dataset.pips, lot = ready ? lotFor(risk, n, value) : 0;
      b.lastChild.textContent = lot ? show(lot) + ' lot' : ready ? 'Too small' : '—';
      b.classList.toggle('on', n === pips); b.setAttribute('aria-pressed', n === pips);
    });
    if (over) return say('Lower the risk to see the lot size.');
    if (!(size > 0 && risk > 0)) return say('Enter your account size and risk to see the lot size.');
    if (!value) return say(waiting ? 'Getting today\'s rate…' : `The rate for ${pair} did not load. Check your internet and open the calculator again.`);
    if (!(pips > 0)) return say('Choose a stop loss above, or type your own.');
    const lot = lotFor(risk, pips, value);
    if (!lot) return say('This comes to less than 0.01 lot, the smallest size most brokers take.');
    out.innerHTML = `<p class="calc__k">Lot size for a ${show(pips, 1, 0)} pip stop loss</p>
      <p class="calc__v">${show(lot)}<small>lot</small></p>
      <dl><div><dt>Loss if SL hits</dt><dd class="sl">${show(lot * pips * value)} USDT</dd></div><div><dt>One pip</dt><dd>${show(lot * value)} USDT</dd></div><div><dt>${pair === GOLD ? 'Ounces' : 'Units'}</dt><dd>${show(lot * unitsIn(pair), 0)}</dd></div></dl>`;
    $('#calcRate').textContent = pair === GOLD ? 'For gold, 1 pip is 0.10 in the price, so 2650.00 to 2651.00 is 10 pips.' : pair.endsWith('USD') ? '' : `Uses the daily rate of ${new Date(day + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}, so your broker can differ a little.`;
  }

  form.addEventListener('input', e => { if (e.target === f.percent || e.target === f.money) typed = e.target.name; $('#calcRate').textContent = ''; work(); });
  form.addEventListener('submit', e => e.preventDefault());
  stops.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { f.pips.value = b.dataset.pips; $('#calcRate').textContent = ''; work(); } });
  $('#calcBtn').addEventListener('click', () => {
    modal.classList.add('open'); modal.scrollTop = 0;
    getRates(); work();
    if (matchMedia('(hover: hover)').matches) f.size.focus();   // not on phones: the keyboard would cover the calculator
  });
  $('#logoutBtn').addEventListener('click', () => { form.reset(); typed = 'percent'; work(); });   // the next person starts with empty boxes
}
