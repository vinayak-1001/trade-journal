/* Position size calculator (the button in the bottom right corner).
   Account money is USDT, counted as 1 USDT = 1 USD. Only the accounts the user saves are kept, in their own login.
   Pairs that do not end in USD need an exchange rate: daily rates from frankfurter.dev, no key. */
import { store } from './cloud.js';
import { logo } from './logos.js?v=1';
export const PAIRS = ['XAUUSD', 'BTCUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'USDCAD', 'AUDUSD', 'NZDUSD'];
// not currencies: how much one lot is, and how big one pip is in the price
const SPECIAL = {
  XAUUSD: { lot: 100, pip: .1, unit: 'Ounces', note: 'For gold, 1 pip is 0.10 in the price, so 2650.00 to 2651.00 is 10 pips.' },
  BTCUSD: { lot: 1, pip: 1, unit: 'BTC', note: 'For Bitcoin, 1 pip is 1.00 in the price and 1 lot is 1 BTC.' },
};
const unitsIn = pair => SPECIAL[pair]?.lot || 100000;
// what one pip of one standard lot is worth in USDT; rates = how much of each currency one USD buys
export function pipValue(pair, rates) {
  const quote = pair.slice(3), rate = quote === 'USD' ? 1 : rates[quote];
  return rate ? unitsIn(pair) * (SPECIAL[pair]?.pip || (quote === 'JPY' ? .01 : .0001)) / rate : NaN;
}
// rounded down to 0.01 lot, so the loss never goes over the amount at risk
export const lotFor = (risk, pips, value) => Math.floor(risk / (pips * value) * 100 + 1e-6) / 100;
const STOPS = [20, 40, 80, 100, 150, 200, 250, 300];   // pips, shown with the lot for each

const face = pair => `<span class="pairlogo">${logo(pair.slice(0, 3))}${logo(pair.slice(3))}</span>${pair}`;

const modal = globalThis.document?.querySelector('#calcModal');
if (modal) start();

function start() {
  const row = modal.querySelector('#calcCards'), box = store('settings');
  const num = el => { const s = el.value.replace(/,/g, '').trim(); return /^(\d+\.?\d*|\.\d+)$/.test(s) ? +s : NaN; };
  const show = (n, d = 2, min = d) => n.toLocaleString('en-US', { minimumFractionDigits: min, maximumFractionDigits: d });
  const amount = n => `${show(n, 2, 0)} USDT`;   // the name an account gets when none is typed
  const plain = n => String(+n.toFixed(2));
  const inTime = job => Promise.race([job, new Promise((_, no) => setTimeout(() => no(new Error('too slow')), 10000))]);
  let rates = {}, day = '', waiting = false, made = 0;
  let cards = [];   // the first one is the empty calculator, then one for each saved account

  // ---------- rates: the last ones that arrived stay in this browser, so the calculator also works without internet ----------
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
    cards.forEach(c => c.work());
  }

  // ---------- one calculator card; `acc` = the saved account it belongs to, or null for the empty one ----------
  const html = (k, acc) => `
    <h2 data-el="title"></h2>
    <form class="calc__form" data-el="form" autocomplete="off" novalidate>
      <div class="f"><label for="size${k}">Account size (USDT)</label><input id="size${k}" name="size" inputmode="decimal" maxlength="14" placeholder="1000"></div>
      <div class="f pairpick" data-el="picker"><label id="pairName${k}">Pair</label>
        <button type="button" class="pairpick__btn" data-el="pairBtn" aria-expanded="false" aria-labelledby="pairName${k} pairNow${k}"><span class="pairnow" id="pairNow${k}" data-el="pairNow"></span><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>
        <div class="pairpick__list" data-el="pairs" role="radiogroup" aria-labelledby="pairName${k}">${PAIRS.map((p, i) => `<label><input type="radio" name="pair" value="${p}"${i ? '' : ' checked'}><span>${face(p)}</span></label>`).join('')}</div></div>
      <div class="f"><label for="percent${k}">Risk (%)</label><input id="percent${k}" name="percent" inputmode="decimal" maxlength="8" value="1" aria-describedby="over${k}"></div>
      <div class="f"><label for="money${k}">Risk (USDT)</label><input id="money${k}" name="money" inputmode="decimal" maxlength="14" placeholder="10" aria-describedby="over${k}"></div>
      <p class="calc__over" id="over${k}" data-el="over" role="alert" hidden>The risk is more than the account size.</p>
      <div class="calc__wide" role="group" aria-labelledby="stops${k}"><p class="calc__k" id="stops${k}">Lot size for each stop loss</p><div class="calc__stops" data-el="stops">${STOPS.map(n => `<button type="button" data-pips="${n}"><span>${n} pips</span><b></b></button>`).join('')}</div></div>
      <div class="f calc__wide calc__own"><label for="pips${k}">Your own stop loss (pips)</label><input id="pips${k}" name="pips" inputmode="decimal" maxlength="8" value="20"></div>
    </form>
    <div class="calc__out" data-el="out" role="status"></div>
    <form class="calc__save" data-el="saveForm" autocomplete="off" novalidate>
      <label for="name${k}">${acc ? 'Account name' : 'Save this account'}</label>
      <input id="name${k}" name="name" maxlength="24" placeholder="Name, e.g. Funded 10K">
      <div><button class="btn btn--gold" data-el="saveBtn">Save</button>${acc ? '<button type="button" class="btn btn--danger" data-el="delBtn">Delete</button>' : ''}</div>
      <p data-el="told" role="status"></p>
    </form>
    <p class="calc__note">1 USDT is counted as 1 USD. Spread, commission and margin are not included. <span data-el="rate"></span></p>`;

  function makeCard(acc) {
    const el = document.createElement('section'), $ = {};
    el.className = 'sheet calc'; el.innerHTML = html(++made, acc);
    el.querySelectorAll('[data-el]').forEach(x => { $[x.dataset.el] = x; });
    const f = $.form.elements, name = $.saveForm.elements.name;
    let typed = 'percent';
    const card = { el, size: f.size, get acc() { return acc; }, work, fill };

    function fill(a) {
      acc = a;
      $.title.textContent = a ? a.name : 'Position size';
      el.setAttribute('aria-label', $.title.textContent);
      $.form.reset(); name.value = a ? a.name : ''; typed = a?.by === 'money' ? 'money' : 'percent';
      if (a) { f.size.value = a.size; f[typed].value = a.risk; if (PAIRS.includes(a.pair)) f.pair.value = a.pair; if (a.pips > 0) f.pips.value = a.pips; }
      work();
    }
    const say = text => { $.out.innerHTML = `<p class="calc__wait">${text}</p>`; };
    const tell = (text, bad) => { $.told.textContent = text; $.told.classList.toggle('sl', !!bad); };
    function work() {
      const size = num(f.size), other = typed === 'percent' ? f.money : f.percent, given = num(f[typed]), pips = num(f.pips);
      other.value = size > 0 && given >= 0 ? plain(typed === 'percent' ? size * given / 100 : given / size * 100) : '';
      const risk = typed === 'money' ? given : size * given / 100, over = risk > size + 1e-9;
      $.over.hidden = !over;
      [f.percent, f.money].forEach(x => x.setAttribute('aria-invalid', over));
      const pair = f.pair.value; $.pairNow.innerHTML = face(pair); $.rate.textContent = SPECIAL[pair]?.note || '';
      const value = pipValue(pair, rates), ready = size > 0 && risk > 0 && !over && value > 0;
      $.stops.querySelectorAll('button').forEach(b => {
        const n = +b.dataset.pips, lot = ready ? lotFor(risk, n, value) : 0;
        b.lastChild.classList.toggle('low', ready && !lot); b.lastChild.textContent = lot ? show(lot) + ' lot' : ready ? '< 0.01' : '—';
        b.classList.toggle('on', n === pips); b.setAttribute('aria-pressed', n === pips);
      });
      if (over) return say('Lower the risk to see the lot size.');
      if (!(size > 0 && risk > 0)) return say('Enter your account size and risk to see the lot size.');
      if (!value) return say(waiting ? 'Getting today\'s rate…' : `The rate for ${pair} did not load. Check your internet and open the calculator again.`);
      if (!(pips > 0)) return say('Choose a stop loss above, or type your own.');
      const lot = lotFor(risk, pips, value);
      if (!lot) return say('This comes to less than 0.01 lot, the smallest size most brokers take.');
      $.out.innerHTML = `<p class="calc__k">Lot size for a ${show(pips, 1, 0)} pip stop loss</p>
        <p class="calc__v">${show(lot)}<small>lot</small></p>
        <dl><div><dt>Loss if SL hits</dt><dd class="sl">${show(lot * pips * value)} USDT</dd></div><div><dt>One pip</dt><dd>${show(lot * value)} USDT</dd></div><div><dt>${SPECIAL[pair]?.unit || 'Units'}</dt><dd>${show(lot * unitsIn(pair), pair === 'BTCUSD' ? 2 : 0)}</dd></div></dl>`;
      if (!pair.endsWith('USD')) $.rate.textContent = `Uses the daily rate of ${new Date(day + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}, so your broker can differ a little.`;
    }
    $.form.addEventListener('input', e => { if (e.target === f.percent || e.target === f.money) typed = e.target.name; tell(''); work(); });
    $.form.addEventListener('submit', e => e.preventDefault());
    $.stops.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { f.pips.value = b.dataset.pips; tell(''); work(); } });

    // the pair list: radio buttons in a drop-down, so the arrow keys work and the logos can be shown
    const openPairs = (open, back) => {
      $.picker.classList.toggle('open', open); $.pairBtn.setAttribute('aria-expanded', open);
      if (open) $.picker.querySelector('input:checked').focus(); else if (back) $.pairBtn.focus();
    };
    card.closePairs = target => { if (!$.picker.contains(target)) openPairs(false); };
    $.pairBtn.addEventListener('click', () => openPairs(!$.picker.classList.contains('open')));
    $.pairs.addEventListener('click', e => { if (e.target.tagName !== 'INPUT') setTimeout(() => openPairs(false, true)); });   // a click on a row; the arrow keys leave the list open
    $.picker.addEventListener('keydown', e => {
      if (!$.picker.classList.contains('open') || !['Escape', 'Enter', 'Tab'].includes(e.key)) return;
      if (e.key !== 'Tab') { e.preventDefault(); e.stopPropagation(); }   // Esc closes the list, not the calculator
      openPairs(false, e.key !== 'Tab');
    });

    // ---------- Save and Delete: each saved account is its own small document in the user's login, next to My strategy ----------
    $.saveForm.addEventListener('input', () => tell(''));
    $.saveForm.addEventListener('submit', async e => {
      e.preventDefault();
      const size = num(f.size), risk = num(f[typed]), pips = num(f.pips);
      if (!(size > 0 && risk > 0)) { tell('Enter the account size and risk first.', true); (size > 0 ? f.percent : f.size).focus(); return; }
      if (!$.over.hidden) { tell('Lower the risk before you save.', true); return; }
      const now = Date.now(), a = { id: acc?.id || 'account-' + now.toString(36) + Math.random().toString(36).slice(2, 6), at: acc?.at || now,
        name: !name.value.trim() || (acc && acc.name === amount(acc.size) && name.value.trim() === acc.name) ? amount(size) : name.value.trim(), size, by: typed, risk, pair: f.pair.value, pips: pips > 0 ? pips : 20 };
      const turn = loads; $.saveBtn.disabled = true;
      try {
        await inTime(box.put(a));
        if (turn !== loads) return;   // someone else has logged in meanwhile
        if (acc) { fill(a); tell('Saved'); }
        else {   // the empty calculator gives the account its own card and is empty again
          const next = makeCard(a); cards.push(next); row.append(next.el); fill(null); next.tell('Saved');
          here(next); next.el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest', inline: 'center' });
        }
      } catch (err) { console.error(err); tell('Could not save. Check your internet and try again.', true); }
      finally { $.saveBtn.disabled = false; }
    });
    $.delBtn?.addEventListener('click', async () => {
      if (!confirm(`Delete the saved account "${acc.name}"? Your trades do not change.`)) return;
      $.delBtn.disabled = true;
      try { await inTime(box.del(acc.id)); cards = cards.filter(c => c !== card); el.remove(); here(cards[0]); }
      catch (err) { console.error(err); $.delBtn.disabled = false; tell('Could not delete it. Check your internet and try again.', true); }
    });
    card.tell = tell;
    fill(acc);
    return card;
  }

  // ---------- the row of cards ----------
  let loads = 0;
  // the card being used stands out; it stays so until another one is pointed at, touched or typed in
  const here = card => cards.forEach(c => c.el.classList.toggle('here', c === card));
  ['pointerover', 'focusin'].forEach(t => row.addEventListener(t, e => { const c = cards.find(x => x.el.contains(e.target)); if (c) here(c); }));
  function reset() { loads++; cards = [makeCard(null)]; row.replaceChildren(cards[0].el); here(cards[0]); }
  async function getSaved() {
    const turn = loads;
    try {
      const all = (await inTime(box.all())).filter(x => String(x.id).startsWith('account-') && x.size > 0 && x.risk > 0 && x.name).sort((a, b) => (a.at || 0) - (b.at || 0));
      if (turn !== loads) return;
      // cards that did not change are left alone, so nothing typed in them is lost
      const old = new Map(cards.slice(1).map(c => [c.acc.id, c]));
      cards = [cards[0], ...all.map(a => { const c = old.get(a.id); if (!c) return makeCard(a); if (JSON.stringify(c.acc) !== JSON.stringify(a)) c.fill(a); return c; })];
      old.forEach((c, id) => { if (!all.some(a => a.id === id)) c.el.remove(); });
      cards.forEach((c, i) => { if (row.children[i] !== c.el) row.insertBefore(c.el, row.children[i] || null); });
    } catch (e) { console.error(e); if (turn === loads) cards[0].tell('Could not load your saved accounts. Check your internet.', true); }
  }
  reset();
  document.addEventListener('click', e => cards.forEach(c => c.closePairs(e.target)));
  row.addEventListener('click', e => { if (e.target === row) modal.classList.remove('open'); });   // the empty space around the cards
  document.querySelector('#calcBtn').addEventListener('click', () => {
    modal.classList.add('open'); modal.scrollTop = 0; row.scrollLeft = 0; here(cards[0]);
    getRates(); cards.forEach(c => c.work()); getSaved();
    if (matchMedia('(hover: hover)').matches) cards[0].size.focus();   // not on phones: the keyboard would cover the calculator
  });
  document.querySelector('#logoutBtn').addEventListener('click', reset);   // the next person starts with an empty calculator
}
