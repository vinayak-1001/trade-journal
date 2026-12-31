/* Trade Journal — month-wise pages. Data is saved online in the signed-in user's account (see cloud.js), screenshots included. */
import { onUser, login, logout, store, getShots, putTrade, delTrade } from './cloud.js';
import { downloadWord, readBackupWord } from './word.js?v=19';
import { resultsOf, entryNames, overall, SETUPS } from './stats.js?v=9';
import { ALL_TF, LEVELS, ENGULF, DEFAULT, clean, fieldsOf } from './strategy.js?v=2';
const BIAS = ['Bullish', 'Bearish'];
// line icons (lucide, 16px, 1.5 stroke) used in buttons the script writes
const SVG = '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
const CARET = '<span class="usermenu__caret">' + SVG + '<path d="m6 9 6 6 6-6"/></svg></span>';
const ICON = {
  download: SVG + '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/></svg>',
  plus: SVG + '<path d="M5 12h14"/><path d="M12 5v14"/></svg>',
  x: SVG + '<path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
  images: SVG + '<rect width="16" height="16" x="6" y="2" rx="2"/><path d="M18 22H4a2 2 0 0 1-2-2V6"/><circle cx="12" cy="8" r="2"/><path d="m22 13-1.3-1.3a2.4 2.4 0 0 0-3.4 0L11 18"/></svg>',
};
const biasOf = (t, k) => BIAS.includes(t.bias?.[k]) ? t.bias[k] : '';   // old 'Neutral' values are not shown
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

// ---------- storage: folders (month pages) + trades, online per user ----------
const T = store('trades'), F = store('folders'), S = store('settings');
const uid = () => crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random());

// ---------- state ----------
let trades = [], folders = [];
let mode = localStorage.getItem('tj-mode') || 'Backtest';
// Backtest = dark, Journal = light. Set before first paint; transitions switch on two frames later.
document.documentElement.classList.toggle('light', mode === 'Journal');
requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.remove('no-anim')));
let current = localStorage.getItem('tj-folder');   // selected month page id
let filter = 'All';
let editing = null, shots = [];   // screenshots (data URLs) in the open form
const shotCount = t => (t?.shotIds || []).length;
let me = null;   // signed-in user
let strategy = clean(), strategyReady = Promise.resolve();   // what New Trade asks this user for (see strategy.js)

const toast = (msg, ms = 2200) => { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = d => d ? d.split('-').reverse().join('-') : '';
const fmtTime = t => t || '';   // saved as 24-hour HH:MM and shown the same way
const monthName = ym => { const [y, m] = ym.split('-'); return `${MONTHS[+m - 1]} ${y}`; };
const rrNum = s => { const m = String(s || '').match(/([\d.]+)\s*$/); return m ? parseFloat(m[1]) : NaN; };
// "TP", or one per entry: "M30 TP" "M15 SL"
const pills = t => resultsOf(t).map(x => { const pill = `<span class="pill ${esc(x.result)}">${esc([x.name, x.result || '—'].filter(Boolean).join(' '))}</span>`;
  return x.pips ? `<span class="pilled">${pill}<span class="pips ${esc(x.result)}">${esc(x.pips)}</span></span>` : pill; }).join('');
const folder = () => folders.find(f => f.id === current);
const setCurrent = id => { current = id; id ? localStorage.setItem('tj-folder', id) : localStorage.removeItem('tj-folder'); };

async function load() {
  [trades, folders] = await Promise.all([T.all(), F.all()]);
  // older trades saved before month pages existed -> put them in a page for their month
  for (const t of trades.filter(t => !t.folder && t.date)) {
    const ym = t.date.slice(0, 7);
    let f = folders.find(x => x.month === ym && x.mode === t.mode);
    if (!f) { f = { id: uid(), month: ym, mode: t.mode || 'Backtest', created: Date.now() }; folders.push(f); await F.put(f); }
    t.folder = f.id; await T.put(t);
  }
  render();
}

// ---------- render ----------
function render() {
  $$('.tab').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
  document.documentElement.classList.toggle('light', mode === 'Journal');
  $('#cntBacktest').textContent = folders.filter(f => f.mode === 'Backtest').length;
  $('#cntJournal').textContent = folders.filter(f => f.mode === 'Journal').length;

  const list = folders.filter(f => f.mode === mode).sort((a, b) => b.month.localeCompare(a.month));
  if (!folder() || folder().mode !== mode) setCurrent(list[0]?.id || null);

  $('#pages').innerHTML = list.length ? list.map(f => {
    const ts = trades.filter(t => t.folder === f.id);
    const tp = ts.filter(t => t.result === 'TP').length;
    const [y, m] = f.month.split('-');
    return `<button class="page ${f.id === current ? 'on' : ''}" data-id="${f.id}">
      <span class="folder" style="--img:url(months/${m}.jpg)"><span class="folder__pic"></span><span class="folder__front">${MONTHS[+m - 1].slice(0, 3)}</span></span>
      <span><div class="page__name">${monthName(f.month)}</div>
      <div class="page__sub">${ts.length} trade${ts.length === 1 ? '' : 's'} ·<span class="w">${tp} TP</span></div></span>
    </button>`;
  }).join('') : `<div class="none">No ${mode} months yet</div>`;

  const f = folder();
  $('#main').classList.toggle('hidden', !f);
  $('#noFolder').classList.toggle('hidden', !!f);
  if (!f) return;

  $('#pageKicker').textContent = f.mode === 'Journal' ? 'Journal (Live)' : 'Backtest';
  $('#pageTitle').textContent = monthName(f.month);
  const u = f.undo, merged = u && u.folder.id !== f.id;   // the last change of this month can be undone
  $('#undoBar').classList.toggle('hidden', !u || (!merged && u.folder.month === f.month));
  if (u) $('#undoText').textContent = merged ? `${u.folder.month === f.month ? 'Another page of this month' : monthName(u.folder.month)} was merged into this month.` : `This month was changed from ${monthName(u.folder.month)}.`;

  const inF = trades.filter(t => t.folder === f.id);
  const tp = inF.filter(t => t.result === 'TP').length, sl = inF.filter(t => t.result === 'SL').length;
  $('#sTotal').textContent = inF.length;
  $('#sTP').textContent = tp;
  $('#sSL').textContent = sl;
  $('#sWin').textContent = tp + sl ? Math.round(tp / (tp + sl) * 100) + '%' : '0%';

  const shown = inF.filter(t => filter === 'All' || t.result === filter)
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time) || b.no - a.no);

  $('#grid').innerHTML = shown.length ? shown.map(t => `
    <article class="card" data-id="${t.id}">
      <div class="card__img" style="${t.thumb ? `background-image:url(${t.thumb})` : ''}">${shotCount(t) ? '' : 'No screenshot'}<span class="card__no">#${esc(t.no)}</span>${shotCount(t) > 1 ? `<span class="card__count">${ICON.images}${shotCount(t)}</span>` : ''}</div>
      <div class="card__body">
        <div class="card__row"><span class="card__date">${fmtDate(t.date)} · ${esc(t.day?.slice(0, 3))} · ${fmtTime(t.time)}</span><span class="pills">${pills(t)}</span></div>
        <div class="card__reason">${esc(t.reason || t.entry) || (strategy.reason.on ? '<i style="opacity:.5">No reason added</i>' : '')}</div>
        <div class="card__row">
          <div class="tags">${t.session ? `<span class="tag">${esc(t.session)}</span>` : ''}${t.rrMax ? `<span class="tag">RR ${esc(t.rrMax)}</span>` : ''}</div>
          <div class="bias-mini">${[...ALL_TF].reverse().map(k => biasOf(t, k) ? `<span class="${biasOf(t, k)}" title="${k} ${biasOf(t, k)}">${k}</span>` : '').join('')}</div>
        </div>
      </div>
    </article>`).join('') : `
    <div class="empty" style="grid-column:1/-1">
      <h3>${filter === 'All' ? 'No trades in this month yet' : `No ${filter} trades`}</h3>
      <p>Press "New Trade" to add a trade for ${monthName(f.month)}.</p>
    </div>`;
}

// ---------- segmented buttons ----------
function setSeg(k, v) { $$(`.seg[data-k="${k}"] button`).forEach(b => b.classList.toggle('on', b.dataset.v === v)); }
function getSeg(k) { return $(`.seg[data-k="${k}"] button.on`)?.dataset.v || ''; }
const biasRows = tfs => { $('#biasGrid').innerHTML = tfs.map(k => `
  <div class="bias-row"><b>${k}</b>
    <div class="seg" data-k="bias-${k}">${BIAS.map(v => `<button type="button" data-v="${v}">${v}</button>`).join('')}</div>
  </div>`).join(''); };
document.addEventListener('click', e => {
  const b = e.target.closest('.seg button');
  if (!b) return;
  const on = b.classList.contains('on'), k = b.parentElement.dataset.k;
  if (k === 'fib') { pickFib(b, on); return; }
  b.parentElement.querySelectorAll('button').forEach(x => x.classList.remove('on'));
  if (!on || k === 'fmode') b.classList.add('on');   // click again to clear (except type)
  if (k.startsWith('res-')) { resultRows()[+k.slice(4)].dataset.res = getSeg(k); showPips(); }   // each entry row remembers its own result
});

// Fib Level: one or two of the four levels, saved as "Deep Discount, Major Liquidity", or None on its own.
// An older saved value (a typed level) is kept in the hidden field and saved again as it is, unless a button is picked.
const FIB_PRESETS = ['Between 0.5 - 0.618', 'Between 0.71 - 0.79', 'Deep Discount', 'Major Liquidity', 'None'];
const fibButtons = () => $$('.seg[data-k="fib"] button');
function pickFib(b, on) {
  const none = b.dataset.v === 'None';
  if (!on) fibButtons().forEach(x => { if (none || x.dataset.v === 'None') x.classList.remove('on'); });
  if (!on && fibButtons().filter(x => x.classList.contains('on')).length >= 2) { toast('Pick up to two fib levels'); return; }
  b.classList.toggle('on', !on);
}
function setFib(v) {
  const list = v.split(', '), preset = list.every(x => FIB_PRESETS.includes(x));
  fibButtons().forEach(b => b.classList.toggle('on', preset && list.includes(b.dataset.v)));
  $('#form').fibOther.value = v && !preset ? v : '';
  $('#form').fibOther.classList.add('hidden');
}
function getFib() {
  return fibButtons().filter(b => b.classList.contains('on')).map(b => b.dataset.v).join(', ') || $('#form').fibOther.value.trim();
}

// ---------- create month page, or change the month of one ----------
let monthEdit = null;   // the month page being changed; null while creating
function openFolderForm(fo) {
  monthEdit = fo?.id ? fo : null;
  const f = $('#folderForm');
  f.reset();
  f.month.value = monthEdit?.month || new Date().toISOString().slice(0, 7);
  setSeg('fmode', mode);
  $('#folderTitle').textContent = monthEdit ? 'Edit Month' : 'Create Month';
  f.querySelector('[type=submit]').textContent = monthEdit ? 'Save' : 'Create';
  $('#folderType').classList.toggle('hidden', !!monthEdit);
  $('#folderHint').classList.toggle('hidden', !trades.some(t => t.folder === monthEdit?.id));
  $('#folderModal').classList.add('open');
  setTimeout(() => f.month.focus(), 50);
}
$('#createBtn').onclick = () => openFolderForm();
$('#editFolderBtn').onclick = () => openFolderForm(folder());
document.addEventListener('click', e => { if (e.target.closest('[data-create]')) openFolderForm(); });
$('#folderForm').addEventListener('submit', async e => {
  e.preventDefault();
  const ym = e.target.month.value, m = getSeg('fmode') || mode;
  if (!ym) return;
  if (monthEdit) { changeMonth(monthEdit, ym); return; }
  let f = folders.find(x => x.month === ym && x.mode === m);
  if (f) toast(`${monthName(ym)} already exists, opened it`);
  else { f = { id: uid(), month: ym, mode: m, created: Date.now() }; await F.put(f); toast(`${monthName(ym)} created`); }
  mode = m; localStorage.setItem('tj-mode', mode);
  setCurrent(f.id); filter = 'All'; $$('.chip').forEach(c => c.classList.toggle('on', c.dataset.r === 'All'));
  closeAll(); await load();
});
$('#pages').addEventListener('click', e => {
  const p = e.target.closest('.page'); if (!p) return;
  setCurrent(p.dataset.id); render();
});
// The new month is free: the page gets it. It already has a page: ask twice, then put both together.
function changeMonth(from, ym) {
  const into = folders.find(x => x.id !== from.id && x.month === ym && x.mode === from.mode);
  if (into) askMerge(from, into);
  else if (ym === from.month) closeAll();
  else moveMonth(from, ym);
}
const mergeBox = $('#mergeAsk');
function askMerge(from, into) {
  const count = f => trades.filter(t => t.folder === f.id).length, some = n => `${n} trade${n === 1 ? '' : 's'}`;
  const a = count(from), b = count(into), name = monthName(into.month), yes = $('#mergeAskYes');
  const show = (title, text, button, next) => { $('#mergeAskTitle').textContent = title; $('#mergeAskText').textContent = text; yes.textContent = button; yes.onclick = next; $('#mergeAskNo').focus(); };
  mergeBox.showModal();
  show(`${name} already exists. Are you sure you want to merge?`, `It has ${some(b)}. The ${some(a)} from ${from.month === into.month ? 'this page' : monthName(from.month)} will be added to it.`, 'Yes, merge', () =>
    show('Are you really sure?', `${name} will have all ${some(a + b)}, numbered again from 1 by date and time. No trade is deleted, and you can undo it later.`, 'Yes, I am sure', () => moveMonth(from, into.month, into)));
}
$('#mergeAskNo').onclick = () => mergeBox.close();
// Dates of the wrong month move to the new one (05-02 becomes 05-01; the 31st becomes the last day of a shorter month).
// The trades are saved first and the old page goes last, so if the internet stops halfway nothing is lost and it can be done again.
async function moveMonth(from, ym, into) {
  const btns = [$('#mergeAskYes'), $('#mergeAskNo'), $('#folderForm [type=submit]')];
  btns.forEach(b => { b.disabled = true; });
  try {
    const now = await T.all(); if (now.length) trades = now;   // with anything added on another device
    // how it was before, kept on the month page for Undo; a try that stopped halfway keeps what it noted first
    const old = into || from, half = into ? old.undo?.folder.id === from.id : old.undo?.folder.month === from.month;
    const was = Object.fromEntries(trades.filter(t => t.folder === from.id || t.folder === old.id).map(t => [t.id, { folder: t.folder, no: t.no ?? '', date: t.date || '', day: t.day || '' }]));
    const undo = { folder: noUndo(from), trades: { ...was, ...(half ? old.undo.trades : {}) } };
    await F.put({ ...old, undo });
    const last = new Date(+ym.slice(0, 4), +ym.slice(5), 0).getDate(), to = into || from;
    const moved = trades.filter(t => t.folder === from.id).map(t => {
      if (from.month === ym || !t.date?.startsWith(from.month)) return { ...t, folder: to.id };
      const date = `${ym}-${String(Math.min(+t.date.slice(8), last)).padStart(2, '0')}`;
      return { ...t, folder: to.id, date, day: DAYS[new Date(date + 'T12:00:00').getDay()] };
    });
    const all = into ? [...trades.filter(t => t.folder === into.id), ...moved]
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`) || (a.created || 0) - (b.created || 0)).map((t, i) => ({ ...t, no: i + 1 })) : moved;
    await Promise.all(all.map(t => T.put(t)));
    await (into ? F.del(from.id) : F.put({ ...from, month: ym, undo }));
    setCurrent(to.id); mergeBox.close(); closeAll(); await load();
    toast(into ? `Merged: ${monthName(ym)} now has ${all.length} trades` : `Month changed to ${monthName(ym)}`);
  } catch (err) { console.error(err); mergeBox.close(); toast('Could not change the month. Check your internet and try again.', 5000); }
  finally { btns.forEach(b => { b.disabled = false; }); }
}
// Undo: the month page and the number, date and day of each trade go back; anything else edited since then stays
const noUndo = ({ undo, ...f }) => f;
$('#undoBtn').onclick = async () => {
  const f = folder(), u = f?.undo, b = $('#undoBtn'); if (!u) return;
  b.disabled = true;
  try {
    const now = await T.all(); if (now.length) trades = now;
    const merged = u.folder.id !== f.id;
    if (merged) await F.put(u.folder);
    await Promise.all(trades.filter(t => u.trades[t.id]).map(t => T.put({ ...t, ...u.trades[t.id] })));
    await F.put(merged ? noUndo(f) : u.folder);
    setCurrent(u.folder.id); await load(); toast(`Undone: ${monthName(u.folder.month)} is back`);
  } catch (err) { console.error(err); toast('Could not undo. Check your internet and try again.', 5000); }
  finally { b.disabled = false; }
};
$('#undoHide').onclick = async () => { const f = folder(); if (!f) return; await F.put(noUndo(f)); await load(); };
$('#delFolderBtn').onclick = async () => {
  const f = folder(); if (!f) return;
  const n = trades.filter(t => t.folder === f.id).length;
  if (!confirm(`Delete ${monthName(f.month)}?${n ? ` Its ${n} trades will be deleted too.` : ''} This cannot be undone.`)) return;
  for (const t of trades.filter(t => t.folder === f.id)) await delTrade(t);
  await F.del(f.id); setCurrent(null); await load(); toast(`${monthName(f.month)} deleted`);
};

// ---------- trade form ----------
function renderShots() {
  $('#drop').classList.toggle('has', shots.length > 0);
  $('#drop').innerHTML = shots.length
    ? `<div class="thumbs">${shots.map((u, i) => `<div class="thumb" data-i="${i}"><img src="${u}" alt="screenshot ${i + 1}"><span class="thumb__n">${i + 1}</span><button type="button" class="thumb__x" data-rm="${i}" title="Remove" aria-label="Remove">${ICON.x}</button></div>`).join('')}
       <button type="button" class="thumb thumb--add" data-add>${ICON.plus}<small>Add more</small></button></div>`
    : `<div class="hint"><b>Click to choose screenshots</b> (you can pick many at once)<br>or drag &amp; drop them here, or paste with Cmd+V</div>`;
}
async function addFiles(files) {
  const imgs = [...files].filter(f => f && f.type.startsWith('image/'));
  for (const f of imgs) shots.push(await readImg(f));
  renderShots();
  return imgs.length;
}
async function openForm(t) {
  const fo = t ? folders.find(x => x.id === t.folder) : folder();
  if (!fo) { openFolderForm(); return; }
  const [loaded] = await Promise.all([t ? getShots(t) : [], strategyReady]);
  editing = t || null;
  const f = $('#form');
  f.reset();
  // only what the user's strategy asks for, plus anything this trade already has saved
  const show = fieldsOf(t, strategy), part = (el, on) => el.classList.toggle('hidden', !on);
  part(f.reason.closest('.f'), show.reason); part(f.entry.closest('.f'), show.entry);
  part(f.rrMin.closest('.f'), show.rr); part(f.rrMax.closest('.f'), show.rr); part($('.seg[data-k="fib"]').closest('.f'), show.fib);
  part($('#biasGrid').previousElementSibling, show.bias.length); part($('#biasGrid'), show.bias.length); biasRows(show.bias);
  pipsOn = show.pips;
  $('#formTitle').textContent = (t ? `Edit Trade #${t.no}` : 'New Trade') + ` · ${monthName(fo.month)}`;
  const nextNo = Math.max(0, ...trades.filter(x => x.folder === fo.id).map(x => +x.no || 0)) + 1;
  const today = new Date().toISOString().slice(0, 10);
  f.no.value = t ? t.no : nextNo;
  f.date.value = t ? t.date : (today.startsWith(fo.month) ? today : fo.month + '-01');
  f.date.min = fo.month + '-01';
  f.date.max = fo.month + '-' + new Date(+fo.month.slice(0, 4), +fo.month.slice(5), 0).getDate();
  f.time.value = t?.time || '';
  ['reason', 'entry', 'rrMin', 'rrMax', 'note'].forEach(k => f[k].value = t?.[k] || '');
  setLevels(f.reason.value);
  setEntries(f.entry.value, t);
  setFib(t?.fib || '');
  setSeg('session', t?.session || '');
  show.bias.forEach(k => setSeg('bias-' + k, t ? biasOf(t, k) : ''));
  $$('#form .missing').forEach(el => el.classList.remove('missing'));
  if (t?.day) f.day.value = t.day; else updateDay();   // a new trade gets the day of its date; it can still be changed by hand
  $('#daypick').classList.toggle('open', false); openTime(false);
  shots = loaded;
  renderShots();
  $('#formModal').classList.add('open');
  $('#formModal').scrollTop = 0;
}
// ---------- Reason as levels: L1, then "Add level" for a combination (L1, L2, L3...) ----------
// Each level is a timeframe and its text. They are saved in Reason as one line, e.g. "M15 TJL2, H1 TJL2, M5 CHOCH QML",
// which the win-rate summary already reads. An older Reason that is not written that way stays as it is, in L1.
const tfOptions = (tfs, now) => '<option value="">Timeframe</option>' + ALL_TF.filter(k => tfs.includes(k) || k === now).map(k => `<option>${k}</option>`).join('');   // a saved one stays in the list
const LVL_ALIAS = { m1: 'M1', '1m': 'M1', m3: 'M3', '3m': 'M3', w1: '1W', '1w': '1W', m5: 'M5', '5m': 'M5', m15: 'M15', '15m': 'M15', m30: 'M30', '30m': 'M30', h1: 'H1', '1h': 'H1', h4: 'H4', '4h': 'H4', '1d': '1D', d1: '1D', d: '1D', daily: '1D' };
const LVL_RE = /^(?:level\s+)?(m1|1m|m3|3m|w1|1w|m5|5m|m15|15m|m30|30m|h1|1h|h4|4h|1d|d1|d|daily)\s+(\S.*)$/i;
function levelRow(tf = '', text = '') {
  const row = document.createElement('div'); row.className = 'lvl';
  row.innerHTML = `<span class="lvl__no"></span><select aria-label="Timeframe"${strategy.reason.tfs.length || tf ? '' : ' class="hidden"'}>${tfOptions(strategy.reason.tfs, tf)}</select>`
    + `<div class="daypick lvlpick"><input aria-label="Level" placeholder="Choose or type" autocomplete="off"><button type="button" class="daypick__btn" aria-label="Choose level">▼</button>`
    + `<div class="daypick__list">${strategy.reason.list.map(k => `<button type="button" data-lvl="${esc(k)}">${esc(k)}</button>`).join('')}</div></div>`
    + `<button type="button" class="lvl__del" aria-label="Remove level">${SVG}<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg></button>`;
  row.querySelector('select').value = tf; row.querySelector('input').value = text;
  $('#levels').append(row);
}
// they are called levels while the list has any of the original levels, otherwise reasons
const usesLevels = () => strategy.reason.list.some(k => LEVELS.includes(k));
function levelsChanged() {
  const rows = $$('#levels .lvl'), lv = usesLevels();
  rows.forEach((r, i) => { r.querySelector('.lvl__no').textContent = (lv ? 'L' : 'R') + (i + 1); r.querySelector('.lvl__del').hidden = rows.length < 2; });
  $('#lvlTitle').textContent = rows.length > 1 ? (lv ? 'Combination of levels' : 'Reasons') : lv ? 'Level' : 'Reason';
  $('#addLevel').lastChild.textContent = lv ? 'Add level' : 'Add reason';
  $('#form').reason.value = rows.map(r => [r.querySelector('select').value, r.querySelector('input').value.trim()].filter(Boolean).join(' ')).filter(Boolean).join(', ');
}
function setLevels(reason) {
  $('#levels').innerHTML = '';
  const own = strategy.reason.list.filter(k => !LEVELS.includes(k)).map(k => k.toLowerCase());   // the user's own reasons may be saved without a timeframe
  const parts = String(reason || '').split(/\s*,\s*/).filter(Boolean), m = parts.map(p => p.match(LVL_RE) || (own.includes(p.toLowerCase()) ? [p, '', p] : null));
  if (parts.length && m.every(Boolean)) m.forEach(x => levelRow(LVL_ALIAS[x[1].toLowerCase()] || '', x[2].trim()));
  else levelRow('', String(reason || ''));   // empty, or an older Reason kept exactly as it was
  levelsChanged();
  $('#form').reason.value = reason || '';   // nothing changes until a level is edited
}
$('#addLevel').addEventListener('click', () => { levelRow(); levelsChanged(); $$('#levels .lvl').at(-1).querySelector('select').focus(); });
$('#levels').addEventListener('input', levelsChanged);
$('#levels').addEventListener('change', levelsChanged);
$('#levels').addEventListener('click', e => { const d = e.target.closest('.lvl__del'); if (d) { d.closest('.lvl').remove(); levelsChanged(); } });
// the list of levels opens from the box or its arrow; typing another name still works and closes the list
const closeLevelLists = except => $$('#levels .lvlpick.open').forEach(p => { if (p !== except) p.classList.remove('open'); });
$('#levels').addEventListener('click', e => {
  const p = e.target.closest('.lvlpick'); if (!p) return;
  const box = p.querySelector('input'), pick = e.target.closest('[data-lvl]');
  if (pick) { box.value = pick.dataset.lvl; p.classList.remove('open'); levelsChanged(); return; }
  p.classList.toggle('open', e.target === box || !p.classList.contains('open'));
  p.querySelectorAll('[data-lvl]').forEach(b => { const re = SETUPS.find(([k]) => k === b.dataset.lvl)?.[1], v = box.value.toLowerCase();
    b.classList.toggle('on', re ? re.test(v) : v.trim() === b.dataset.lvl.toLowerCase()); });
});
$('#levels').addEventListener('input', () => closeLevelLists());
document.addEventListener('click', e => closeLevelLists(e.target.closest('.lvlpick')));

// ---------- Entry: E1, then "Add entry" for more; each is an engulfing type (1-4) and its timeframe ----------
// Saved in Entry as one line, e.g. "M15 Engulfing Type 2, M5 Engulfing Type 1", which the summary reads.
// An older Entry written another way is kept as it is (shown under the rows) until an entry is picked.
// The types come from the user's strategy; one of their own is saved the same way, e.g. "M15 Order Block".
const ENT_RE = /^(?:(m5|5m|m15|15m|m30|30m|h1|1h|h4|4h|1d|d1|d|daily)\s+)?engulfing\s+type\s*-?\s*([1-4])(?:\s+(m5|5m|m15|15m|m30|30m|h1|1h|h4|4h|1d|d1|d|daily))?$/i;
const ENT_OWN = new RegExp(`^(?:(${ALL_TF.join('|')})\\s+)(\\S.*)$`);
let entryOld = '';
function entryRow(type = '', tf = '') {
  const row = document.createElement('div'); row.className = 'lvl';
  const list = strategy.entry.list, names = !type || list.includes(type) ? list : [...list, type];   // a saved one stays in the list
  const label = list.every(k => ENGULF.includes(k)) ? 'Engulfing type' : 'Entry type';
  row.innerHTML = `<span class="lvl__no"></span><select class="ent__type" aria-label="${label}"><option value="">${label}</option>${names.map(k => `<option>${esc(k)}</option>`).join('')}</select>`
    + `<select class="ent__tf${strategy.entry.tfs.length || tf ? '' : ' hidden'}" aria-label="Timeframe">${tfOptions(strategy.entry.tfs, tf)}</select>`
    + `<button type="button" class="lvl__del" aria-label="Remove entry">${SVG}<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg></button>`;
  row.querySelector('.ent__type').value = type; row.querySelector('.ent__tf').value = tf;
  $('#entries').append(row);
}
function entriesChanged() {
  const rows = $$('#entries .lvl');
  rows.forEach((r, i) => { r.querySelector('.lvl__no').textContent = 'E' + (i + 1); r.querySelector('.lvl__del').hidden = rows.length < 2; });
  $('#entTitle').textContent = rows.length > 1 ? 'Multiple entries' : 'Entry';
  const v = rows.map(r => { const ty = r.querySelector('.ent__type').value, tf = r.querySelector('.ent__tf').value;
    return ty ? [tf, ty].filter(Boolean).join(' ') : ''; }).filter(Boolean).join(', ');
  $('#form').entry.value = v || entryOld;   // nothing picked yet: an older Entry stays as it was
  $('#entryOld').hidden = !entryOld || !!v;
  renderResults();
}
// Result: one TP / SL choice; with several entries, one per entry, named after its timeframe (M30 TP, M15 TP)
const entType = r => r.querySelector('.ent__type').value, entTf = r => r.querySelector('.ent__tf').value;
function resultRows() {   // the entry rows that get a result: the filled ones, or the first when none is filled
  const rows = $$('#entries .lvl'), used = rows.filter(r => entType(r) || entTf(r));
  return used.length ? used : rows.slice(0, 1);
}
function renderResults() {
  const rows = resultRows(), many = rows.length > 1, names = many ? entryNames(rows.map(entTf)) : [''];
  $('#resTitle').textContent = many ? 'Results' : 'Result';
  $('#results').innerHTML = rows.map((r, i) => `<div class="res"><div class="seg" data-k="res-${i}">`
    + ['TP', 'SL'].map(v => `<button type="button" data-v="${v}">${[names[i], v].filter(Boolean).join(' ')}</button>`).join('') + '</div></div>').join('');
  rows.forEach((r, i) => setSeg('res-' + i, r.dataset.res || ''));
  showPips();
}
// Pips, only when the user switched it on in My strategy, and never required: a small box under TP (+) and one
// under SL (-). Typing in a box also picks that result.
let pipsOn = false;
function showPips() {
  resultRows().forEach((r, i) => {
    const el = $$('#results .res')[i];
    if (!pipsOn) return;
    if (!el.querySelector('.pipboxes')) el.insertAdjacentHTML('beforeend', `<div class="pipboxes">${['TP', 'SL'].map(v => `<label class="pipbox ${v}"><b>${v === 'TP' ? '+' : '−'}</b><input inputmode="decimal" autocomplete="off" maxlength="7" placeholder="0" aria-label="${v === 'TP' ? 'Pips won' : 'Pips lost'}" data-pipno="${i}" data-side="${v}"><span>pips</span></label>`).join('')}</div>`);
    el.querySelectorAll('[data-side]').forEach(b => { const mine = b.dataset.side === r.dataset.res, v = mine ? r.dataset.pips || '' : '';
      if (b.value !== v) b.value = v; b.parentElement.classList.toggle('off', !!r.dataset.res && !mine); });
  });
}
$('#results').addEventListener('input', e => {
  if (!e.target.dataset.pipno) return;
  const v = e.target.value.replace(',', '.').replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');   // the sign comes from TP / SL
  if (v !== e.target.value) e.target.value = v;
  const i = +e.target.dataset.pipno, r = resultRows()[i], side = e.target.dataset.side;
  if (!v && r.dataset.res !== side) return;
  r.dataset.pips = v; r.dataset.res = side; setSeg('res-' + i, side); showPips();
});
const pipsOf = r => /\d/.test(r.dataset.pips || '') ? +r.dataset.pips * (r.dataset.res === 'SL' ? -1 : 1) || 0 : '';
function setEntries(entry, t) {
  $('#entries').innerHTML = '';
  const parts = String(entry || '').split(/\s*,\s*/).filter(Boolean), many = parts.length > 1 && t?.results?.length === parts.length;
  const m = parts.map(p => { const e = p.trim().match(ENT_RE); if (e) return ['Engulfing Type ' + e[2], LVL_ALIAS[(e[1] || e[3] || '').toLowerCase()] || ''];
    const own = p.trim().match(ENT_OWN); if (own) return [own[2], own[1]];
    return many || strategy.entry.list.includes(p.trim()) ? [p.trim(), ''] : null; });
  entryOld = '';
  if (parts.length && m.every(Boolean)) m.forEach(x => entryRow(...x));
  else { entryRow(); entryOld = String(entry || ''); }
  $('#entryOld').textContent = 'Saved entry: ' + entryOld;
  // saved results go back to their entries; a trade saved with several entries but one result asks for each one
  const rows = $$('#entries .lvl');
  rows.forEach((r, i) => { r.dataset.res = rows.length > 1 ? t?.results?.[i] || '' : t?.result || '';
    const p = t?.pips?.[i]; r.dataset.pips = typeof p === 'number' ? Math.abs(p) : ''; });
  entriesChanged();
  $('#form').entry.value = entry || '';   // nothing changes until an entry is edited
}
$('#addEntry').addEventListener('click', () => { entryRow(); entriesChanged(); $$('#entries .lvl').at(-1).querySelector('select').focus(); });
$('#entries').addEventListener('change', entriesChanged);
$('#entries').addEventListener('click', e => { const d = e.target.closest('.lvl__del'); if (d) { d.closest('.lvl').remove(); entriesChanged(); } });

function updateDay() { const v = $('#form').date.value; $('#form').day.value = v ? DAYS[new Date(v + 'T12:00:00').getDay()] : ''; }
$('#form').date.addEventListener('input', updateDay);
$('#form').date.addEventListener('change', updateDay);   // some browsers only send change from the date picker
// Time: type it in the box (1430, 14:30, 2:30 pm), or press the clock to choose it from a 24-hour list. Kept as 24-hour HH:MM on 5-minute steps (10:23 -> 10:25).
function cleanTime(s) {
  const m = s.trim().toLowerCase().match(/^(\d{1,2})[:. ]?(\d{2})?\s*(am|pm)?$/);
  if (!m) return '';
  let h = +m[1]; const min = +(m[2] || 0);
  if (m[3] === 'pm' && h < 12) h += 12;
  if (m[3] === 'am' && h === 12) h = 0;
  if (h > 23 || min > 59) return '';
  const t = Math.min(Math.round((h * 60 + min) / 5) * 5, 1435);   // never past 23:55
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}
// While typing, only the digits are needed: the ":" comes by itself after the hour (1430 -> 14:30, 930 -> 09:30).
function maskTime(v) {
  if (/[a-z]/i.test(v)) return v;   // "2:30 pm" is left alone and read when the box is left
  let d = v.replace(/\D/g, '');
  if (/^\s*\d\D/.test(v) || /^[3-9]/.test(d) || +d.slice(0, 2) > 23) d = '0' + d;   // a one-digit hour
  d = d.slice(0, 4);
  return d.length < 2 ? d : d.slice(0, 2) + ':' + d.slice(2);
}
let timeWas = '';
$('#form').time.addEventListener('focus', e => { timeWas = e.target.value; });
$('#form').time.addEventListener('input', e => {
  const el = e.target;
  if (e.inputType?.startsWith('delete')) { if (el.value + ':' === timeWas) el.value = el.value.slice(0, -1); }   // backspace steps over the ":"
  else if (el.selectionStart === el.value.length) el.value = maskTime(el.value);   // not while fixing the middle
  timeWas = el.value;
});
$('#form').time.addEventListener('change', e => {
  const v = e.target.value.trim(); if (!v) return;
  e.target.value = cleanTime(v);
  if (!e.target.value) toast('Type the time like 14:30');
});
// the clock's list: hours 00-23 and minutes in steps of 5 (the browser's own list can show AM / PM, so it is not used)
const timeCol = (k, n, step, label) => `<div role="group" aria-label="${label}">${Array.from({ length: n }, (_, i) => String(i * step).padStart(2, '0')).map(v => `<button type="button" data-${k}="${v}">${v}</button>`).join('')}</div>`;
$('#timeList').innerHTML = timeCol('hour', 24, 1, 'Hour') + timeCol('min', 12, 5, 'Minutes');
const openTime = on => $('#timepick').classList.toggle('open', on);
function markTime() {
  const [h, m] = cleanTime($('#form').time.value).split(':');
  $$('#timeList button').forEach(b => b.classList.toggle('on', (b.dataset.hour ?? b.dataset.min) === (b.dataset.hour ? h : m)));
}
$('#timeBtn').addEventListener('click', () => {
  if (!openTime()) return;
  markTime();
  $$('#timeList > div').forEach(c => { c.scrollTop = (c.querySelector('.on')?.offsetTop ?? 0) - 72; });
});
$('#timeList').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const [h, m] = (cleanTime($('#form').time.value) || '00:00').split(':');
  $('#form').time.value = `${b.dataset.hour ?? h}:${b.dataset.min ?? m}`;
  markTime();
  if (b.dataset.min) { openTime(false); $('#timeBtn').focus(); }   // the minutes come last
});
document.addEventListener('click', e => { if (!e.target.closest('#timepick')) openTime(false); });
$('#timepick').addEventListener('keydown', e => { if (e.key === 'Escape') { openTime(false); $('#timeBtn').focus(); } });

// Day: type a letter and the day fills in — M Monday, Tu Tuesday, W Wednesday, T (or Th) Thursday, F Friday.
// Picking a date fills it too. The Monday–Friday list opens only from the arrow button.
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const dayFor = s => { s = s.trim().toLowerCase(); if (!s) return ''; if (s === 't') return 'Thursday'; return WEEKDAYS.find(d => d.toLowerCase().startsWith(s)) || ''; };
$('#form').day.addEventListener('input', e => {
  if (e.inputType?.startsWith('delete')) return;   // let backspace work normally
  const el = e.target, typed = el.value, d = dayFor(typed);
  if (!d || d === typed) return;
  el.value = d; el.setSelectionRange(typed.length, d.length);   // rest of the word stays selected, so typing on replaces it
});
$('#form').day.addEventListener('blur', e => { const d = dayFor(e.target.value); if (d) e.target.value = d; });
$('#dayBtn').addEventListener('click', () => {
  const open = $('#daypick').classList.toggle('open');
  if (open) $$('#dayList button').forEach(b => b.classList.toggle('on', b.dataset.day === $('#form').day.value));
});
$('#dayList').addEventListener('click', e => {
  const b = e.target.closest('[data-day]'); if (!b) return;
  $('#form').day.value = b.dataset.day; $('#daypick').classList.toggle('open', false);
});
document.addEventListener('click', e => { if (!e.target.closest('#daypick')) $('#daypick').classList.toggle('open', false); });

// ---------- nothing may be left empty ----------
function missingFields() {
  const f = $('#form'), miss = [];
  const need = (ok, label, el) => { if (!ok) miss.push({ label, el }); };
  const box = name => f[name].closest('.f'), seg = k => $(`.seg[data-k="${k}"]`).closest('.f, .bias-row');
  need(+f.no.value >= 1, 'Trade No', box('no'));
  need(f.date.value, 'Date', box('date'));
  need(f.day.value.trim(), 'Day', box('day'));
  need(f.time.value, 'Time', box('time'));
  need(getSeg('session'), 'Session', seg('session'));
  const s = strategy;   // the rest only when the user's strategy asks for it
  if (s.reason.on) need(f.reason.value.trim(), 'Reason', box('reason'));
  if (s.entry.on) need(f.entry.value.trim(), 'Entry', box('entry'));
  const rr = resultRows(), names = rr.length > 1 ? entryNames(rr.map(entTf)) : [''];
  if (rr.length > 1) need(rr.every(entType), $('#entries .ent__type').ariaLabel, box('entry'));
  rr.forEach((r, i) => need(r.dataset.res, [names[i], 'Result'].filter(Boolean).join(' '), $$('#results .res')[i]));
  if (s.rr.on) { need(f.rrMin.value.trim(), 'Risk Reward Minimum', box('rrMin')); need(f.rrMax.value.trim(), 'Risk Reward Maximum', box('rrMax')); }
  if (s.fib.on) need(getFib(), 'Fib Level', seg('fib'));
  if (s.bias.on) fieldsOf(null, s).bias.forEach(k => need(getSeg('bias-' + k), 'Bias ' + k, seg('bias-' + k)));
  return miss;
}
function markMissing(miss = missingFields()) {
  $$('#form .missing').forEach(el => el.classList.remove('missing'));
  miss.forEach(m => m.el.classList.add('missing'));
  return miss;
}
// once a save was tried, red marks clear as soon as each thing is filled
const recheck = () => { if ($('#form .missing')) markMissing(); };
['input', 'change', 'click'].forEach(ev => $('#form').addEventListener(ev, () => setTimeout(recheck)));

$('#form').addEventListener('submit', async e => {
  e.preventDefault();
  const miss = markMissing();
  if (miss.length) {
    miss[0].el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    toast('Fill these first: ' + miss.map(m => m.label).join(', '), 5000);
    return;
  }
  const results = resultRows().map(r => r.dataset.res);
  const f = e.target, fo = editing ? folders.find(x => x.id === editing.folder) : folder();
  const t = {
    id: editing?.id || uid(),
    created: editing?.created || Date.now(),
    folder: fo.id, mode: fo.mode,
    no: +f.no.value, date: f.date.value, day: f.day.value, time: f.time.value,
    session: getSeg('session'), result: overall(results), ...(results.length > 1 ? { results } : {}),   // results: one per entry
    ...(resultRows().some(r => pipsOf(r) !== '') ? { pips: resultRows().map(pipsOf) } : {}),   // 45 or -20, one per result
    reason: f.reason.value.trim(), entry: f.entry.value.trim(),
    rrMin: f.rrMin.value.trim(), rrMax: f.rrMax.value.trim(), fib: getFib(),
    note: f.note.value.trim(),   // optional: an empty note never blocks saving
    bias: { ...editing?.bias, ...Object.fromEntries($$('#biasGrid .seg').map(g => [g.dataset.k.slice(5), getSeg(g.dataset.k)])) },
    thumb: await thumbOf(shots[0]),
  };
  const btn = f.querySelector('[type=submit]');
  btn.disabled = true; btn.textContent = 'Saving…';
  try {
    await putTrade(t, [...shots], editing?.shotIds || []);
    closeAll(); await load();
    toast(editing ? `Trade #${t.no} updated` : `Trade #${t.no} saved`);
  } catch (err) { console.error(err); toast('Could not save. Check your internet and try again.'); }
  finally { btn.disabled = false; btn.textContent = 'Save Trade'; }
});

// screenshot: click, drag-drop, paste (big images are shrunk so each one fits in one online doc, under 1 MB)
const MAX_SHOT = 900000;
const shrink = (img, max, q) => {
  const s = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', q);
};
const readImg = file => new Promise(res => {
  const img = new Image(), url = URL.createObjectURL(file);
  img.onload = () => {
    let max = 1920, q = .85, out = shrink(img, max, q);
    while (out.length > MAX_SHOT && max > 700) { max *= .85; q = Math.max(.6, q - .05); out = shrink(img, max, q); }
    URL.revokeObjectURL(url); res(out);
  };
  img.src = url;
});
// small copy of the first screenshot for the month grid, so the grid loads without the full images
const thumbOf = src => new Promise(res => {
  if (!src) return res('');
  const img = new Image();
  img.onload = () => res(shrink(img, 560, .72));
  img.onerror = () => res('');
  img.src = src;
});
$('#drop').addEventListener('click', e => {
  const x = e.target.closest('[data-rm]');
  if (x) { shots.splice(+x.dataset.rm, 1); renderShots(); return; }
  const th = e.target.closest('.thumb[data-i]');
  if (th) { openLightbox(shots[+th.dataset.i]); return; }
  $('#shotFile').click();   // empty area or "Add more"
});
$('#addShotBtn').addEventListener('click', () => $('#shotFile').click());   // same file picker as the box below
$('#shotFile').addEventListener('change', async e => { await addFiles(e.target.files); e.target.value = ''; });
['dragenter', 'dragover'].forEach(ev => $('#drop').addEventListener(ev, e => { e.preventDefault(); $('#drop').classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => $('#drop').addEventListener(ev, e => { e.preventDefault(); $('#drop').classList.remove('over'); }));
$('#drop').addEventListener('drop', e => addFiles(e.dataTransfer.files));
document.addEventListener('paste', async e => {
  if (!$('#formModal').classList.contains('open')) return;
  const files = [...e.clipboardData.items].filter(i => i.type.startsWith('image/')).map(i => i.getAsFile());
  if (files.length) { e.preventDefault(); await addFiles(files); toast(`Screenshot ${shots.length} pasted`); }
});

// ---------- trade detail (laid out like the user's journal page) ----------
async function openView(t) {
  const [srcs] = await Promise.all([getShots(t), strategyReady]), show = fieldsOf(t, strategy);
  $('#detail').innerHTML = `
    <button class="x" data-close aria-label="Close">${ICON.x}</button>
    <div class="meta">
      <span><b>Date</b>${fmtDate(t.date)}</span>
      <span><b>Day</b>${esc(t.day)}</span>
      <span><b>Session</b>${esc(t.session) || '—'}</span>
      <span><b>Time</b>${fmtTime(t.time) || '—'}</span>
      <span class="no">Trade no- ${esc(t.no)}</span>
    </div>
    ${srcs.map((u, i) => `<div class="shot" data-i="${i}"><img src="${u}" alt="trade screenshot ${i + 1}">${srcs.length > 1 ? `<span class="shot__n">${i + 1} / ${srcs.length}</span>` : ''}</div>`).join('')}
    <dl>
      ${show.reason ? `<dt>Reason</dt><dd>${esc(t.reason) || '—'}</dd>` : ''}
      <dt>Result</dt><dd><span class="pills">${pills(t)}</span></dd>
      ${show.entry ? `<dt>Entry</dt><dd>${esc(t.entry) || '—'}</dd>` : ''}
      ${show.rr ? `<dt>Risk Reward</dt><dd>Minimum - ${esc(t.rrMin) || '—'} &nbsp;&amp;&nbsp; Maximum - ${esc(t.rrMax) || '—'}</dd>` : ''}
      ${show.fib ? `<dt>Fib Level</dt><dd>${esc(t.fib) || '—'}</dd>` : ''}
      ${show.bias.length ? `<dt>Bias</dt><dd><div class="bias-list">${show.bias.map(k => `<span>${k}</span><span class="${biasOf(t, k)}">${biasOf(t, k) || '—'}</span>`).join('')}</div></dd>` : ''}
      ${t.note ? `<dt>Note</dt><dd class="note">${esc(t.note)}</dd>` : ''}
    </dl>
    <div class="foot">
      <button class="btn btn--danger" id="delBtn">Delete</button>
      <button class="btn btn--gold" id="editBtn">Edit</button>
    </div>`;
  $$('#detail .shot').forEach(el => el.addEventListener('click', () => openLightbox(srcs[+el.dataset.i])));
  $('#editBtn').onclick = () => { closeAll(); openForm(t); };
  $('#delBtn').onclick = async () => {
    if (!confirm(`Delete trade #${t.no}? This cannot be undone.`)) return;
    await delTrade(t); closeAll(); await load(); toast(`Trade #${t.no} deleted`);
  };
  $('#viewModal').classList.add('open');
  $('#viewModal').scrollTop = 0;
}
function openLightbox(src) { $('#lightbox img').src = src; $('#lightbox').classList.add('open'); }
$('#lightbox').addEventListener('click', () => $('#lightbox').classList.remove('open'));
function closeAll() { $$('.modal').forEach(m => m.classList.remove('open')); }
document.addEventListener('click', e => {
  const close = e.target.closest('[data-close]');
  if (e.target.closest('#formModal')) { if (close) cancelTrade(); return; }   // the trade form closes only from its own Cancel (or X), never from a click outside it
  if (close || e.target.classList.contains('modal')) closeAll();
});

// Cancel on the trade form asks first. "Don't show this again" holds for the signed-in user until the page is refreshed.
const askBox = $('#cancelAsk');
let skipAskFor = null;   // uid of the user who ticked it; not saved anywhere, so a refresh brings the question back
function cancelTrade() {
  if ($('#form [type=submit]').disabled) return;   // already saving
  if (me && skipAskFor === me.uid) { closeAll(); return; }
  $('#cancelAskText').textContent = editing ? `Your changes to trade #${editing.no} will not be saved.` : 'What you filled in will not be saved.';
  $('#cancelAskSkip').checked = false;
  askBox.showModal();
}
const answerAsk = leave => {
  if ($('#cancelAskSkip').checked) skipAskFor = me?.uid;
  askBox.close();
  if (leave) closeAll();
};
$('#cancelAskNo').onclick = () => answerAsk(false);
$('#cancelAskYes').onclick = () => answerAsk(true);
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if ($('#lightbox').classList.contains('open')) $('#lightbox').classList.remove('open');
  else if (!$('#formModal').classList.contains('open')) closeAll();   // Esc does not close the trade form either
});

// ---------- misc controls ----------
$('#addBtn').onclick = () => openForm();
$('#grid').addEventListener('click', e => { const c = e.target.closest('.card'); if (c) openView(trades.find(t => t.id === c.dataset.id)); });
$('#tabs').addEventListener('click', e => {
  const b = e.target.closest('.tab'); if (!b || b.dataset.mode === mode) return;
  // liquid knob: stretches while it slides, then settles
  $('.tabs__knob').animate([{ scale: '1 1' }, { scale: '1.28 .84', offset: .45 }, { scale: '.96 1.04', offset: .8 }, { scale: '1 1' }], { duration: 750, easing: 'ease-in-out' });
  mode = b.dataset.mode; localStorage.setItem('tj-mode', mode); render();
});
$('#filters').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return;
  filter = b.dataset.r; $$('.chip').forEach(c => c.classList.toggle('on', c === b)); render();
});

// Backup = a Word or PDF file with every trade and screenshot, and the data inside it so Restore can read it back
function backupMenu(open) {
  $('#backupMenu').classList.toggle('open', open); $('#exportBtn').setAttribute('aria-expanded', open);
}
$('#exportBtn').onclick = () => backupMenu(!$('#backupMenu').classList.contains('open'));
document.addEventListener('click', e => { if (!e.target.closest('#backupMenu')) backupMenu(false); });
async function makeBackup(kind) {
  backupMenu(false);
  if (!folders.length && !trades.length) { toast('No trades yet'); return; }
  const b = $('#exportBtn'); b.disabled = true;
  try {
    const opts = {
      folders, trades, getShots, who: me?.displayName || me?.email || '',
      h: { fmtDate, fmtTime, monthName, rrNum, strategy },
      onProgress: (i, n) => { b.textContent = `Backup ${i}/${n}…`; },
    };
    if (kind === 'pdf') {
      const f = folder(); if (!f) { toast('Open a month page first'); return; }   const made = await (await import('./pdf.js?v=13')).downloadPdf({ ...opts, folders: [f], trades: trades.filter(t => t.folder === f.id), name: monthName(f.month) });   // only the month on screen, file named after it, e.g. "December 2025.pdf"
      toast(`${made[0] || monthName(f.month)} PDF downloaded`);
    } else {
      await downloadWord({ ...opts, backup: true });
      toast(`${folders.length} months, ${trades.length} trades backed up (Word)`);
    }
  } catch (err) { console.error(err); toast('Could not make the backup. Please try again.'); }
  finally { b.disabled = false; b.innerHTML = ICON.download + 'Backup' + CARET; }
}
$('#backupWord').onclick = () => makeBackup('word');
$('#backupPdf').onclick = () => makeBackup('pdf');
$('#importBtn').onclick = () => $('#importFile').click();
$('#importFile').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  try {
    const head = new TextDecoder().decode(await file.slice(0, 5).arrayBuffer());
    // a backup Word file (.docx is a zip: starts with "PK"), a backup PDF (starts with "%PDF"), or an older .json backup
    const data = head.startsWith('PK') ? await readBackupWord(file)
      : head.startsWith('%PDF') ? await (await import('./pdf.js?v=13')).readBackupPdf(file)
      : JSON.parse(await file.text());
    const tl = Array.isArray(data) ? data : data.trades;
    if (!Array.isArray(tl)) throw new Error('bad file');
    for (const f of data.folders || []) if (f && f.id) await F.put(noUndo(f));
    for (const [k, t] of tl.entries()) {
      if (!t || !t.id) continue;
      toast(`Restoring ${k + 1}/${tl.length}…`, 60000);
      const srcs = [];
      for (const u of t.shots || (t.shot ? [t.shot] : [])) srcs.push(u.length > MAX_SHOT ? await readImg(await (await fetch(u)).blob()) : u);
      const { shots: _s, shot: _o, ...meta } = t;
      meta.thumb = await thumbOf(srcs[0]);
      await putTrade(meta, srcs, trades.find(x => x.id === t.id)?.shotIds || []);
    }
    await load(); toast(`${tl.length} trades restored`);
  } catch (err) { console.error(err); toast('This backup file is not valid'); }
});

// ---------- account: Profile, Settings, Help ----------
// the Google photo sits on top of the first letter, so the letter shows when there is no photo
const face = u => `<span class="face">${esc((u.displayName || u.email || '?')[0].toUpperCase())}${u.photoURL ? `<img src="${esc(u.photoURL)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</span>`;
const who = u => `${face(u)}<div><b>${esc(u.displayName || 'Your account')}</b><span>${esc(u.email || '')}</span></div>`;

// choices are kept on this device for each user; trades are never touched
const CHOICES = [
  ['first', 'Page that opens first', 'Shown when you open the site.', ['Last used', 'Backtest', 'Journal']],
  ['snow', 'Snow behind the page', 'Falls when you move the mouse or a finger.', ['On', 'Off']],
];
const settingsKey = () => 'tj-settings:' + me.uid;
const readSettings = () => {
  let s = {}; try { s = JSON.parse(localStorage.getItem(settingsKey())) || {}; } catch {}
  return Object.fromEntries(CHOICES.map(([k, , , opts]) => [k, opts.includes(s[k]) ? s[k] : opts[0]]));
};
let settings = Object.fromEntries(CHOICES.map(([k, , , opts]) => [k, opts[0]]));

const SUPPORT = 'pandulevinayak91@gmail.com';
const FAQ = [
  ['Can other users see my trades?', 'No. Each user can open only their own months, trades and screenshots.'],
  ['Can I use it on my phone and laptop?', 'Yes. Log in with the same Google account on both and you will see the same trades.'],
  ['What is the difference between Backtest and Journal?', 'Backtest is for trades you practise on old charts. Journal is for your live trades. Each has its own months and win rate.'],
  ['How do I add a trade?', 'Choose Backtest or Journal, open a month or press Create Month, then press New Trade. Fill in the details and save.'],
  ['My strategy is different. Can I change the New Trade form?', 'Yes. Click your name, then My strategy. Choose what the form asks for and add your own reasons and entry types. Trades you already saved do not change.'],
  ['Why is my trade not saving?', 'A detail is missing. The form marks it in red. Fill it in and save again. If everything is filled, check your internet.'],
  ['Can I change or delete a trade later?', 'Yes. Open the trade and press Edit or Delete. A deleted trade comes back only if you have a backup of it.'],
  ['How is the win rate worked out?', 'TP trades divided by all TP and SL trades. 6 TP and 4 SL is a 60% win rate.'],
  ['How do I keep a copy of my trades?', 'Press Backup. PDF saves the month that is open. Word saves every month with its screenshots.'],
  ['How do I bring trades back from a backup?', 'Press Restore and choose the PDF or Word file you downloaded here. Trades in the file are added back to your account.'],
  ['The page is blank or something looks old. What do I do?', 'Refresh the page once. If it stays the same, check your internet, then email us with a screenshot.'],
];

const PAGES = {
  profile() {
    const tp = trades.filter(t => t.result === 'TP').length, sl = trades.filter(t => t.result === 'SL').length;
    const since = me.metadata?.creationTime && new Date(me.metadata.creationTime);
    const count = m => trades.filter(t => t.mode === m).length;
    const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
    return `<dl class="account__facts">${row('All trades', trades.length)}${row('Backtest', count('Backtest'))}${row('Journal', count('Journal'))}${row('Win rate', tp + sl ? Math.round(tp / (tp + sl) * 100) + '%' : '—')}</dl>
      <p class="account__note">${since ? `Member since ${MONTHS[since.getMonth()]} ${since.getFullYear()}. ` : ''}Your name and photo come from your Google account.</p>`;
  },
  strategy() {
    const s = strategy, chip = (k, what, v, on, own) => `<button type="button" class="pick${on ? ' on' : ''}" data-pick="${k}" data-what="${what}" data-v="${esc(v)}" ${own ? `aria-label="Remove ${esc(v)}"` : `role="checkbox" aria-checked="${on}"`}><span class="tick"></span>${esc(v)}${own ? ICON.x : ''}</button>`;
    const times = k => `<h4>Timeframes</h4><div class="picks">${ALL_TF.map(v => chip(k, 'tfs', v, s[k].tfs.includes(v))).join('')}</div>`;
    const names = (k, title, eg) => `<h4>${title}</h4><div class="picks">${DEFAULT[k].list.map(v => chip(k, 'list', v, s[k].list.includes(v))).join('')}${s[k].list.filter(v => !DEFAULT[k].list.includes(v)).map(v => chip(k, 'list', v, true, true)).join('')}</div>
      <form class="own" data-own="${k}"><input aria-label="Add your own" placeholder="Type your own, e.g. ${eg}" maxlength="40" autocomplete="off"><button class="btn">Add</button></form>`;
    const part = (k, name, hint, body = '') => `<section class="part"><button type="button" class="part__head${s[k].on ? ' on' : ''}" role="checkbox" data-part="${k}" aria-checked="${s[k].on}"><span class="tick"></span><span><b>${name}</b><small>${hint}</small></span></button>${s[k].on ? body : ''}</section>`;
    return `<p class="account__lead">Choose what New Trade asks you for. Trades you already saved do not change.</p>
      ${part('reason', 'Reason', 'Why you took the trade.', names('reason', 'Reasons to choose from', 'Order Block') + times('reason'))}
      ${part('entry', 'Entry', 'What made you enter.', names('entry', 'Entry types to choose from', 'Breakout') + times('entry'))}
      ${part('bias', 'Bias', 'Bullish or Bearish on each timeframe.', times('bias'))}
      ${part('fib', 'Fib level', 'The fib level price came to.')}
      ${part('rr', 'Risk reward', 'Minimum and maximum, like 1:2 and 1:5.')}
      ${part('pips', 'Pips', 'Small boxes under TP and SL. You can leave them empty.')}
      <p class="account__note">Date, day, time, session, screenshots and TP / SL are always in the form.</p>
      <button type="button" class="btn" data-strategy-reset>Back to the original form</button>
      <form class="ask-new"><label for="wish"><b>Need something that is not here?</b></label><p>Write what you want in the New Trade form and send it to us.</p>
        <textarea id="wish" rows="3" maxlength="1000" placeholder="Example: add a box for lot size"></textarea>
        <div><button class="btn btn--gold">Send feedback</button><button type="button" class="btn" data-wish-copy>Copy message</button></div>
        <p>Send opens your email app with the message ready. If nothing opens, copy it and email ${SUPPORT}.</p></form>`;
  },
  settings: () => CHOICES.map(([k, name, hint, opts]) => `<div class="choice"><div><b id="set-${k}">${name}</b><p>${hint}</p></div>
      <div class="seg" role="group" aria-labelledby="set-${k}">${opts.map(o => `<button type="button" data-set="${k}" data-v="${o}" aria-pressed="${settings[k] === o}"${settings[k] === o ? ' class="on"' : ''}>${o}</button>`).join('')}</div></div>`).join('')
    + '<p class="account__note">Saved on this device.</p>',
  help: () => `<div class="support"><div><b>Email us</b><a href="mailto:${SUPPORT}?subject=Trade%20Journal%20help">${SUPPORT}</a></div><button type="button" class="btn" data-copy>Copy email</button></div>
    <h3 class="account__h">Common questions</h3>
    <div class="faq">${FAQ.map(([q, s]) => `<details name="faq"><summary>${q}${SVG}<path d="m6 9 6 6 6-6"/></svg></summary><p>${s}</p></details>`).join('')}</div>`,
};
function openAccount(page) {
  $('#accountBody').innerHTML = PAGES[page]();
  const title = page === 'strategy' ? 'My strategy' : page[0].toUpperCase() + page.slice(1);
  $('#accountHead').innerHTML = page === 'profile' ? `<div class="who who--big">${who(me)}</div>` : `<h2>${title}</h2>`;
  $('#accountModal .sheet').setAttribute('aria-label', title);
  $('#accountBody').animate?.([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200, easing: 'ease-out' });
  $('#accountModal').classList.add('open');
}
document.addEventListener('click', async e => { const b = e.target.closest('[data-account]'); if (b) { userMenu(false); if (b.dataset.account === 'strategy') await strategyReady; openAccount(b.dataset.account); } });
// The choices live in the user's account. This browser keeps a copy too, so a bad connection never brings the original
// form back, and a change made without internet is sent to the account the next time the site opens.
const copyKey = () => 'tj-strategy-' + me.uid;
const readCopy = () => { try { return JSON.parse(localStorage.getItem(copyKey())); } catch { return null; } };
const writeCopy = (s, unsent) => { try { localStorage.setItem(copyKey(), JSON.stringify({ s, unsent })); } catch { /* storage is blocked: the account still has it */ } };
async function putStrategy() {
  const u = me, sent = JSON.stringify(strategy);
  writeCopy(strategy, true);
  await S.put({ id: 'strategy', ...strategy });
  if (me === u && JSON.stringify(strategy) === sent) writeCopy(strategy, false);
}
async function loadStrategy(u) {
  const copy = readCopy();
  strategy = clean(copy?.s);
  if (copy?.unsent) { putStrategy().catch(e => console.error(e)); return; }
  const saved = (await S.all()).find(x => x.id === 'strategy');
  if (me === u && saved) { strategy = clean(saved); writeCopy(strategy, false); }
}
// every change on My strategy is saved at once; `focus` = what to select again after the page is redrawn
function saveStrategy(focus) {
  const wish = $('#wish')?.value || '';
  $('#accountBody').innerHTML = PAGES.strategy(); $('#wish').value = wish; if (focus) $(focus)?.focus({ preventScroll: true });
  putStrategy().catch(err => { console.error(err); toast('Could not save. Check your internet and try again.'); });
}
$('#accountBody').addEventListener('click', e => {
  const part = e.target.closest('[data-part]'), pick = e.target.closest('[data-pick]');
  if (part) { const k = part.dataset.part; strategy[k].on = !strategy[k].on; saveStrategy(`[data-part="${k}"]`); }
  if (pick) {
    const { pick: k, what, v } = pick.dataset, now = strategy[k][what], on = !now.includes(v);
    if (!on && k !== 'reason' && now.length === 1 && !(k === 'entry' && what === 'tfs')) { toast(what === 'tfs' ? 'Keep one timeframe, or switch Bias off' : 'Add another entry type first, or switch Entry off', 3500); return; }
    const next = on ? [...now, v] : now.filter(x => x !== v), order = what === 'tfs' ? ALL_TF : DEFAULT[k].list;
    strategy[k][what] = [...order.filter(x => next.includes(x)), ...next.filter(x => !order.includes(x))];
    saveStrategy(`[data-pick="${k}"][data-what="${what}"][data-v="${CSS.escape(v)}"]`);
  }
  if (e.target.closest('[data-strategy-reset]') && confirm('Go back to the original form? Your own reasons and entry types will be removed from the lists. Saved trades do not change.')) { strategy = clean(); saveStrategy(); toast('Original form is back'); }
});
$('#accountBody').addEventListener('click', e => {
  if (!e.target.closest('[data-wish-copy]')) return;
  const v = $('#wish').value.trim(); if (!v) { $('#wish').focus(); toast('Write your message first'); return; }
  navigator.clipboard.writeText(v).then(() => toast('Message copied'), () => toast('Could not copy. Select the message and copy it.'));
});
$('#accountBody').addEventListener('submit', e => {
  if (e.target.matches('.ask-new')) {
    e.preventDefault();
    const v = $('#wish').value.trim(); if (!v) { $('#wish').focus(); toast('Write your message first'); return; }
    location.href = `mailto:${SUPPORT}?subject=${encodeURIComponent('Trade Journal feedback')}&body=${encodeURIComponent(v)}`;
    return;
  }
  const k = e.target.dataset.own; if (!k) return;
  e.preventDefault();
  const v = e.target.querySelector('input').value.replace(/,/g, ' ').replace(/\s+/g, ' ').trim();   // a comma separates reasons in a saved trade
  if (!v) return;
  const known = [...DEFAULT[k].list, ...strategy[k].list].find(x => x.toLowerCase() === v.toLowerCase());
  if (known && strategy[k].list.includes(known)) { toast(`${known} is already in the list`); return; }
  strategy[k].list = [...strategy[k].list, known || v];
  saveStrategy(`[data-own="${k}"] input`);
});
$('#accountBody').addEventListener('click', e => {
  const set = e.target.closest('[data-set]');
  if (set) {
    e.stopPropagation();   // the trade form has its own handler for these buttons
    settings[set.dataset.set] = set.dataset.v;
    localStorage.setItem(settingsKey(), JSON.stringify(settings));
    document.body.classList.toggle('no-snow', settings.snow === 'Off');
    set.parentElement.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b === set); b.setAttribute('aria-pressed', b === set); });
  }
  if (e.target.closest('[data-copy]')) navigator.clipboard.writeText(SUPPORT).then(() => toast('Email copied'), () => toast('Could not copy. Select the email and copy it.'));
});

// ---------- login ----------
onUser(async u => {
  me = u;
  document.body.classList.remove('booting');
  document.body.classList.toggle('signed-in', !!u);
  closeAll();
  scrollTo(0, 0);   // the home page scrolls; the journal starts at its top
  if (!u) { trades = []; folders = []; return; }
  $('#userFace').innerHTML = face(u);
  $('#menuWho').innerHTML = who(u);
  settings = readSettings();
  document.body.classList.toggle('no-snow', settings.snow === 'Off');
  if (settings.first !== 'Last used') { mode = settings.first; localStorage.setItem('tj-mode', mode); }
  $('#userName').textContent = (u.displayName || u.email || '').split(' ')[0];
  strategyReady = loadStrategy(u).catch(e => console.error(e));
  try { await load(); } catch (e) { console.error(e); toast('Could not load your data. Check your internet and refresh the page.'); }
});
$$('[data-login]').forEach(b => b.onclick = () => login().catch(e => { console.error(e); toast('Login failed (' + (e.code || e.message) + ')'); }));
const userMenu = open => {
  // on phones the name button can sit at the left edge: then the menu opens from its left side so it stays on screen
  if (open) $('#usermenu').classList.toggle('to-left', $('#userBtn').getBoundingClientRect().right < 190);
  $('#usermenu').classList.toggle('open', open); $('#userBtn').setAttribute('aria-expanded', open);
};
$('#userBtn').onclick = () => userMenu(!$('#usermenu').classList.contains('open'));
$('#logoutBtn').onclick = () => { userMenu(false); logout(); };
document.addEventListener('click', e => { if (!e.target.closest('#usermenu')) userMenu(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') userMenu(false); });
