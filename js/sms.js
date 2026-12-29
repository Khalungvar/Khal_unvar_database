// Calls & SMS: שליחות צום עולם (SMS / א הקלטה), קרעדיטן, הקלטות, און ניהול.
// דער "מוח" איז אן Apps Script (CONFIG.SMS_URL); דא לייענט מען די לשוניות גלייך פונעם גיליון.
import { CONFIG } from './config.js';
import { state, allUsers } from './data.js';
import { readTabs, appendRows, updateRow, currentToken } from './google.js';
import { t } from './i18n.js';
import { escapeHtml as h, nowStamp, digits, isWidow } from './util.js';
import { evaluate, parseSaved, savedInScope, channel, openBuilder } from './lists.js';
import { fromHebrew, toHebrew, todayIso } from './hebdate.js';
import { zmanim } from './luach/zmanim.js';
import { autoVars, fillTemplate, nextOccurrence, schedText, lineParts, modOf, renderAuto } from './luach/autovars.js';

let ui = null;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const last10 = (p) => { const d = digits(p); return d.length >= 10 ? d.slice(-10) : ''; };
const fmtPhone = (p) => { const d = last10(p); return d ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : ''; };

let view = 'home'; // home | sms | auto | calls | track | credits | perms | lists | gabbai | admin
let data = null; // { opt: Map, optRows, jobs, credits, recs, config }
let draft = { kind: 'sms', list: '', text: '', title: '', when: '', rec: '' };
const OPT_HEAD = ['phone', 'status', 'source', 'contact_id', 'name', 'at', 'by'];
export const SOURCES = [['old_list', 'smsSrcOld'], ['verbal', 'smsSrcVerbal'], ['join', 'smsSrcJoin'], ['other', 'smsSrcOther']];

export function initSms(helpers) { ui = helpers; }
export const smsOn = () => Boolean(CONFIG.SMS_URL);

async function call(action, body = {}) {
  if (!CONFIG.SMS_URL) throw new Error(t('smsNotConnected'));
  const res = await fetch(CONFIG.SMS_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, action, token: currentToken() }) });
  const r = await res.json();
  if (r.error) throw new Error(errText(r));
  return r;
}
function errText(r) {
  const map = { 'no-credits': r.short ? t('smsShortMsg', { short: money(r.short), need: money(r.need), have: money(r.have) }) : t('smsNoCredits', { need: money(r.need), have: money(r.have) }), 'not-stopped': t('smsNotStopped'), 'nothing-to-retry': t('smsNothingRetry'), 'not-allowed': t('smsNotAllowed'), 'no-recipients': t('smsNoRecipients'), 'no-stripe': t('smsNoStripe'), 'bad-amount': t('smsBadAmount'), 'admin-only': t('adminOnly'),
    'kw-empty': t('csAuKwEmpty'), 'opted-out': t('csInOptedOut'), 'kw-taken': t('csAuKwTaken', { w: (r.words || []).join(', ') }) };
  return map[r.error] || r.error;
}
const money = (n) => `$${(Number(n) || 0).toFixed(2)}`;
const FEE = 0.35; // דמי טיפול לכל רכישה — אותו מספר כמו STRIPE_FEE ב-sms.gs

/** לייענט די SMS לשוניות (יעדע באזונדער — א לשונית וואס איז נאך נישטא איז נישט קיין פראבלעם) */
export async function loadSms(force = false) {
  if (data && !force) return data;
  const get = async (name) => { try { return (await readTabs([name]))[name] || []; } catch { return []; } };
  const cvP = smsOn() ? call('credit_view').catch(() => null) : Promise.resolve(null); // 💳 יתרה / שמור / פנוי (מהשרת)
  const [opt, jobs, credits, recs, cfg, autos, inbox] = await Promise.all(['SmsOptIn', 'SmsJobs', 'Credits', 'SmsRecordings', 'SmsConfig', 'SmsAuto', 'SmsInbox'].map(get));
  const objs = (rows) => { const [hd = [], ...b] = rows; return b.map((r, i) => ({ _row: i + 2, ...Object.fromEntries(hd.map((k, j) => [k, r[j] ?? ''])) })).filter((o) => Object.values(o).some((v, j) => j && v !== '')); };
  const optRows = objs(opt);
  data = {
    optHead: opt[0] || [], optRows, opt: new Map(optRows.map((o) => [last10(o.phone), o])),
    jobs: objs(jobs), credits: objs(credits), recs: objs(recs), config: Object.fromEntries(objs(cfg).map((o) => [o.key, String(o.value)])), autos: objs(autos), inbox: objs(inbox),
  };
  data.cv = await cvP;
  return data;
}
const myCredits = () => Math.round((data?.credits || []).filter((r) => String(r.email).toLowerCase() === state.email).reduce((s, r) => s + (Number(r.delta) || 0), 0) * 10000) / 10000;
// 💳 פנוי = יתרה פחות מה ששמור לשליחות שממתינות (החישוב בשרת, לפי המשתמש)
const myFree = () => (data?.cv && typeof data.cv.free === 'number' ? data.cv.free : myCredits());
const creditBox = () => (data?.cv ? `<div class="sms-buy credit-sum"><b>💳</b> ${h(t('smsBalance'))}: <b dir="ltr">${money(data.cv.balance)}</b>
  · ${h(t('smsReserved'))}: <b dir="ltr">${money(data.cv.reserved)}</b>
  · ${h(t('smsFree'))}: <b dir="ltr" class="${data.cv.free < 0 ? 'warn' : 'ok'}">${money(data.cv.free)}</b>
  ${data.cv.autos ? `<div class="muted small">🔁 ${h(t('smsAutos7', { a: money(data.cv.autos) }))}</div>` : ''}</div>` : '');
// יעדע מעסעדזש צום עולם הייבט זיך אן מיטן נאמען ("Khal Ungvar: ...") — ווי אין sms.gs
const brandOf = () => String(data?.config?.sms_brand || '').trim() || 'Khal Ungvar';
// א העברעאישע מעסעדזש: דער נאמען אויף א באזונדערער שורה, כדי דער טעלעפאן זאל נישט צעמישן די ריכטונג
const branded = (text) => { const b = brandOf(); const s = String(text || '').trim(); return s.toLowerCase().startsWith(b.toLowerCase()) ? s : `${b}:${/[\u0590-\u05FF]/.test(s) ? '\n' : ' '}${s}`; };
const price = (kind, text) => {
  const c = data?.config || {};
  if (kind === 'call') return Number(c.price_call) || 0.03;
  const s = branded(text);
  const seg = /[^\x00-\x7F]/.test(s) ? (s.length <= 70 ? 1 : Math.ceil(s.length / 67)) : (s.length <= 160 ? 1 : Math.ceil(s.length / 153));
  return (Number(c.price_sms) || 0.01) * Math.max(1, seg);
};
const segCount = (s) => (/[^\x00-\x7F]/.test(s) ? (s.length <= 70 ? 1 : Math.ceil(s.length / 67)) : (s.length <= 160 ? 1 : Math.ceil(s.length / 153)));
/** דער ציילער אונטער א טעקסט: אותיות · חלקים; 2 = א גרויע באמערקונג, 3+ = א ווארענונג (אראנזש) */
const paintSeg = (el, full) => {
  if (!el) return;
  const n = segCount(full);
  el.textContent = t('smsSegments', { c: full.length, s: n }) + (n === 2 ? ` — ${t('smsSeg2')}` : n >= 3 ? ` — ⚠ ${t('smsSegLong', { n })}` : '');
  el.className = n >= 3 ? 'small seg-warn' : 'muted small';
};

// ---------- וועמען מ'שיקט ----------
const phonesOf = (c) => c._phones || state.phones.get(String(c.contact_id)) || {};
const PH_FIELDS = ['mobile', 'home_phone', 'wife_mobile', 'other_phone'];
/** די רשימות פון א שורה אין SmsOptIn: "lists", אדער (JOIN) די רשימה פון JOIN */
const optLists = (o) => { const l = String(o.lists || '').split(',').map((x) => x.trim()).filter(Boolean); return l.length ? l : String(o.source) === 'join' ? [String(data?.config?.join_list || '').trim()].filter(Boolean) : []; };
const onCard = (cid, d) => { const p = state.phones.get(String(cid)) || {}; return PH_FIELDS.some((k) => last10(p[k]) === d); };
/** ווארטן צו פארבינדן מיט א קאנטאקט (JOIN / די אלטע רשימה): אן א קאנטאקט, אדער א קאנטאקט (לויטן נאמען) וואס דער נומער איז נאך נישט ביי אים */
function pendingRows() {
  if (!data) return [];
  return data.optRows.filter((o) => {
    if (String(o.status) !== 'in' || !['join', 'old_list'].includes(String(o.source))) return false;
    const cid = String(o.contact_id || '').trim(); const d = last10(o.phone);
    if (!d || cid === 'nocard') return false;
    return !cid || (/^\d+$/.test(cid) && !onCard(cid, d));
  });
}
const nm = (c) => ui.fullNameHe(c) || [c.first_name_en, c.last_name_en].filter(Boolean).join(' ');
export function recipientsOf(listId, kind) {
  const l = state.savedLists.find((x) => String(x.list_id) === String(listId));
  const st = { total: 0, nophone: [], nosend: [], noconsent: [], out: [], dup: 0 };
  if (!l) return { list: [], st };
  const { cr } = parseSaved(l);
  // רשימת תפוצה: ווען ביי טעלעפאנען שטייט דער נאמען פון דער רשימה — נאר די טעלעפאנען (יעדן פעלד: נייד, בית, אשה, נוסף)
  const lname = String(l.name || '').trim();
  const tagged = [];
  if (lname) state.contacts.forEach((c) => { const p = phonesOf(c); PH_FIELDS.forEach((k) => { if (String(p[`${k}_tags`] || '').split(',').map((x) => x.trim()).includes(lname) && last10(p[k])) tagged.push({ c, d: last10(p[k]) }); }); });
  // "מנוי בלי כרטיס": אין SmsOptIn מיט דער רשימה, אן א קאנטאקט
  const inList = (o) => optLists(o).includes(lname);
  const nocard = lname && data ? data.optRows.filter((o) => String(o.status) === 'in' && inList(o) && String(o.contact_id || '').trim() === 'nocard' && last10(o.phone)) : [];
  // די וואס ווארטן צו פארבינדן — באקומען שוין יעצט די מעסעדזשעס פון זייער רשימה
  const waiting = lname ? pendingRows().filter(inList) : [];
  if (tagged.length || nocard.length || waiting.length) {
    const seen = new Set(); const list = [];
    st.total = tagged.length + nocard.length + waiting.length; st.nocard = 0; st.pending = 0;
    // 📞 שיחות (רובוט קולס): כל מי שברשימה נתן הסכמה לשיחות — בלי בדיקת הסכמה/STOP של SMS (STOP חל רק על הודעות)
    const isCall = kind === 'call';
    tagged.forEach(({ c, d }) => {
      const o = data?.opt.get(d);
      if (!isCall && o && String(o.status) === 'out') { st.out.push(c); return; }
      if (!isCall && (!o || String(o.status) !== 'in')) { st.noconsent.push({ c, d }); return; }
      if (seen.has(d)) { st.dup += 1; return; }
      seen.add(d);
      list.push({ phone: d, contact_id: c.contact_id, name: nm(c) });
    });
    nocard.forEach((o) => { const d = last10(o.phone); if (seen.has(d)) { st.dup += 1; return; } seen.add(d); st.nocard += 1; list.push({ phone: d, contact_id: '', name: String(o.name || '') }); });
    waiting.forEach((o) => { const d = last10(o.phone); if (seen.has(d)) { st.dup += 1; return; } seen.add(d); st.pending += 1; list.push({ phone: d, contact_id: '', name: String(o.name || '') }); });
    return { list, st };
  }
  const all = evaluate(cr);
  st.total = all.length;
  const okKeys = new Set(channel(all, 'phones', cr.includeNoSend).rows.map((r) => r.key));
  const seen = new Set();
  const list = [];
  all.forEach((r) => {
    const p = phonesOf(r.c);
    // 👩 אלמנה — לנייד שלה ("נייד אשה") אם יש
    const mob = isWidow(r.c) && String(p.wife_mobile || '').trim() ? p.wife_mobile : p.mobile;
    const d = last10(kind === 'call' ? (mob || p.home_phone) : mob);
    if (!d) { st.nophone.push(r.c); return; }
    const o = data?.opt.get(d);
    if (kind !== 'call' && o && String(o.status) === 'out') { st.out.push(r.c); return; }
    const self = o && String(o.source) === 'join' && String(o.status) === 'in';
    if (!okKeys.has(r.key) && !self) { st.nosend.push(r.c); return; }
    if (kind !== 'call' && (!o || String(o.status) !== 'in')) { st.noconsent.push({ c: r.c, d }); return; }
    if (seen.has(d)) { st.dup += 1; return; }
    seen.add(d);
    list.push({ phone: d, contact_id: r.c.contact_id, name: nm(r.c) });
  });
  return { list, st };
}

// ---------- שבת / יום טוב ----------
/** די ימים טובים (חוץ לארץ) + ערב יום טוב, פאר צוויי יאר */
export function ytDates() {
  const h = toHebrew(todayIso());
  const yt = []; const erev = [];
  [h.y, h.y + 1].forEach((y) => {
    [[1, 'Tishri'], [2, 'Tishri'], [10, 'Tishri'], [15, 'Tishri'], [16, 'Tishri'], [22, 'Tishri'], [23, 'Tishri'],
      [15, 'Nisan'], [16, 'Nisan'], [21, 'Nisan'], [22, 'Nisan'], [6, 'Sivan'], [7, 'Sivan']].forEach(([d, m]) => yt.push(fromHebrew(d, m, y)));
    [[9, 'Tishri'], [14, 'Tishri'], [21, 'Tishri'], [14, 'Nisan'], [20, 'Nisan'], [5, 'Sivan']].forEach(([d, m]) => erev.push(fromHebrew(d, m, y)));
    erev.push(fromHebrew(29, 'Elul', y - 1));
  });
  return { yt: yt.filter(Boolean).sort(), erev: erev.filter(Boolean).sort() };
}
// ---------- הדלקת נרות: פון דעמאלט ווערט ערב שבת / ערב יו"ט פארמאכט פאר שליחות ----------
/** הדלקת נרות פון דעם טאג (ברוקלין, לויטן לוח) אין שעה'ן (16.2 = 16:12); אויב עס גייט נישט — די שעה פון די הגדרות */
export function candleHr(day) {
  try { const m = zmanim(day).candles; if (Number.isFinite(m)) return m / 60; } catch (e) { /* */ }
  return Number(data?.config?.friday_cutoff) || 13;
}
const hrTxt = (hr) => `${Math.floor(hr)}:${String(Math.round((hr % 1) * 60)).padStart(2, '0')}`;
/** די פריסטע הדלקת נרות פון א פרייטאג אין דעם קומענדיגן יאר — פאר הודעות וואס חזרן זיך יעדע וואך */
function earliestCandleHr() {
  let best = 24; const d = new Date(`${todayIso()}T12:00:00`);
  while (d.getDay() !== 5) d.setDate(d.getDate() + 1);
  for (let i = 0; i < 53; i += 1) { const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; best = Math.min(best, candleHr(iso)); d.setDate(d.getDate() + 7); }
  return best;
}
function blockedReason(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const day = iso.slice(0, 10);
  const hr = d.getHours() + d.getMinutes() / 60;
  const c = data?.config || {};
  const { yt, erev } = ytDates();
  if (d.getDay() === 6 || yt.includes(day)) return t('smsBlockedShabbos');
  if ((d.getDay() === 5 || erev.includes(day)) && hr >= candleHr(day)) return t('smsBlockedErev');
  if (hr < (Number(c.quiet_to) || 8) || hr >= (Number(c.quiet_from) || 21)) return t('smsBlockedHours');
  return '';
}

// ---------- דער בלאט ----------
export async function openCalls() {
  view = 'home';
  document.body.classList.add('solo-mode');
  ui.showView('calls');
}
// די כפתורים פונעם הויפט־בלאט: [view, icon, label, sub]
const BIG = [
  [['sms', '💬', 'csSms', 'csSmsSub'], ['auto', '🔁', 'csAuto', 'csAutoSub']],
  [['calls', '📞', 'csCalls', 'csCallsSub'], ['track', '📋', 'csTrack', 'csTrackSub']],
];
const WIDE = ['lists', '📇', 'csLists']; // מתחת די צוויי טורן, איבער דער גאנצער ברייט
const inboxNew = () => new Set((data?.inbox || []).filter((r) => String(r.status) === 'new').map((r) => last10(r.phone))).size;
const SMALL = () => [['inbox', '📥', 'csInbox'], ['credits', '💳', 'csCredits'], ['perms', '✅', 'csPerms'], ['gabbai', '🤖', 'csGabbai'],
  ...(state.isAdmin ? [['admin', '⚙', 'csAdmin']] : [])];
const viewTitle = (v) => { const all = [...BIG.flat(), WIDE, ...SMALL()]; const x = all.find(([k]) => k === v); return x ? `${x[1]} ${t(x[2])}` : ''; };

export async function renderCalls() {
  const main = $('#calls-main');
  if (!main) return;
  if (!smsOn()) {
    main.innerHTML = `<div class="camp-page-head"><h2>📞 Calls &amp; SMS</h2></div><div class="soon-box"><p>${h(t('smsNotConnected'))}</p><p class="muted small">${h(t('smsSetupHint'))}</p></div>`;
    return;
  }
  if (!data) main.innerHTML = `<p class="muted">${h(t('loading'))}</p>`;
  await loadSms();
  if (new URLSearchParams(location.search).get('credits') === 'ok') { ui.toast(t('smsPaidThanks')); history.replaceState(null, '', location.pathname); view = 'credits'; }
  if (view === 'admin' && !state.isAdmin) view = 'home';
  main.innerHTML = `<div class="camp-page-head">
      ${view !== 'home' ? `<button type="button" class="btn cs-back" id="cs-back">→ ${h(t('csBack'))}</button>` : ''}
      <h2>${view === 'home' ? '📞 Calls &amp; SMS' : h(viewTitle(view))}</h2><span class="spacer"></span>
      <span class="sms-credits">💳 ${h(t('smsMyCredits'))}: <b>${money(myCredits())}</b>${data.cv && data.cv.reserved ? ` · ${h(t('smsFree'))}: <b class="${myFree() < 0 ? 'warn' : ''}">${money(myFree())}</b>` : ''}</span></div>
    <div id="sms-body"></div>`;
  $('#cs-back', main)?.addEventListener('click', () => { view = 'home'; renderCalls(); });
  const body = $('#sms-body', main);
  if (view === 'home') homeView(body);
  else if (view === 'sms') sendTab(body, 'sms');
  else if (view === 'calls') { sendTab(body, 'call'); recsTab(body); }
  else if (view === 'track') jobsTab(body);
  else if (view === 'credits') creditsTab(body);
  else if (view === 'perms') permsView(body);
  else if (view === 'lists') listsView(body);
  else if (view === 'gabbai') gabbaiView(body);
  else if (view === 'auto') autoView(body);
  else if (view === 'inbox') inboxView(body);
  else adminTab(body);
}

function homeView(body) {
  const big = ([k, i, l, sub]) => `<button type="button" class="cs-big" data-go="${k}"><span class="cs-ic">${i}</span><b>${h(t(l))}</b><span class="muted small">${h(t(sub))}</span></button>`;
  body.innerHTML = `<div class="cs-home">
    ${BIG.map((col) => `<div class="cs-col">${col.map(big).join('')}</div>`).join('')}
    <button type="button" class="cs-sm cs-wide" data-go="${WIDE[0]}"><span>${WIDE[1]}</span> ${h(t(WIDE[2]))}</button>
    <div class="cs-small">${SMALL().map(([k, i, l]) => `<button type="button" class="cs-sm" data-go="${k}"><span>${i}</span> ${h(t(l))}${k === 'inbox' && inboxNew() ? ` <b class="cs-badge">${inboxNew()}</b>` : ''}</button>`).join('')}</div>
  </div>`;
  $$('[data-go]', body).forEach((b) => { b.onclick = () => { view = b.dataset.go; renderCalls(); }; });
}
/** תשובות מהציבור: א געמיינזאמע תיבה. יעדער מיט SMS זעט; ענטפערן = פון די אייגענע קרעדיטן */
let inboxAll = false;
async function inboxView(body) {
  body.innerHTML = `<p class="muted">${h(t('loading'))}</p>`;
  let log = [];
  try { const rows = (await readTabs(['SmsLog'])).SmsLog || []; const [hd = [], ...b] = rows; log = b.map((r) => Object.fromEntries(hd.map((k, j) => [k, r[j] ?? '']))).filter((r) => String(r.line) === 'broadcast'); } catch { /* */ }
  const users = Object.fromEntries(allUsers().map((u) => [u.email, u.name]));
  const byPhone = {};
  data.inbox.forEach((r) => { const p = last10(r.phone); if (p) (byPhone[p] = byPhone[p] || []).push(r); });
  const threads = Object.entries(byPhone).map(([p, rows]) => {
    const open = rows.some((r) => String(r.status) === 'new');
    const lastAt = rows.reduce((m, r) => (String(r.at) > m ? String(r.at) : m), '');
    return { p, rows, open, lastAt };
  }).filter((x) => inboxAll || x.open).sort((a, b) => (b.open - a.open) || b.lastAt.localeCompare(a.lastAt));
  const contactOf = (x) => { const id = x.rows.map((r) => r.contact_id).find((v) => String(v || '').trim()); return id ? state.contacts.find((c) => String(c.contact_id) === String(id)) : state.contacts.find((c) => [c.mobile, c.home_phone].some((v) => last10(v) === x.p)); };
  const convo = (p) => log.filter((r) => last10(r.dir === 'in' ? r.from : r.to) === p).slice(-10);
  const thread = (x) => {
    const c = contactOf(x); const done = x.rows.filter((r) => String(r.status) === 'done').slice(-1)[0];
    return `<section class="cs-sec cs-inb${x.open ? '' : ' off'}" data-p="${h(x.p)}">
      <h3>${c ? h(nm(c)) : h(x.rows[0].name || '')} <span dir="ltr" class="muted small">${h(fmtPhone(x.p))}</span>
        ${x.open ? '' : `<span class="muted small">✓ ${h(t('csInDoneBy', { n: users[String(done?.done_by).toLowerCase()] || done?.done_by || '' }))}</span>`}</h3>
      ${x.rows.slice(-1)[0].context ? `<p class="muted small">${h(t('csInCtx'))}: ${h(x.rows.slice(-1)[0].context)}</p>` : ''}
      <div class="cs-conv">${(convo(x.p).length ? convo(x.p) : x.rows.map((r) => ({ dir: 'in', at: r.at, text: r.text }))).map((m) => `<div class="cs-msg ${m.dir === 'in' ? 'in' : 'out'}" dir="auto">${h(m.text)}<div class="muted small" dir="ltr">${h(String(m.at).slice(5, 16))}${m.dir !== 'in' && m.gabbai_email ? ` · ${h(users[String(m.gabbai_email).toLowerCase()] || m.gabbai_email)}` : ''}</div></div>`).join('')}</div>
      <textarea rows="2" dir="auto" placeholder="${h(t('csInReplyPh'))}"></textarea><p class="muted small" data-seg></p>
      <div class="cs-acts"><button type="button" class="btn primary" data-a="send">↩ ${h(t('csInSend'))}</button>
        ${x.open ? `<button type="button" class="btn" data-a="done">✓ ${h(t('csInDone'))}</button>` : ''}
        ${c ? `<button type="button" class="linkish" data-card="${h(c.contact_id)}">${h(t('mxOpenCard'))}</button>` : ''}</div>
    </section>`;
  };
  body.innerHTML = `<p class="muted small">${h(t('csInHint'))}</p>
    <label class="chip-check"><input type="checkbox" id="inb-all"${inboxAll ? ' checked' : ''}> ${h(t('csInShowAll'))}</label>
    ${threads.length ? threads.map(thread).join('') : `<p class="empty">${h(t('csInNone'))}</p>`}`;
  $('#inb-all', body).onchange = (e) => { inboxAll = e.target.checked; inboxView(body); };
  $$('[data-card]', body).forEach((b) => { b.onclick = () => ui.openCard(b.dataset.card); });
  $$('.cs-inb', body).forEach((sec) => {
    const ta = $('textarea', sec); const seg = $('[data-seg]', sec);
    const price = () => (Number(data.config.price_sms) || 0.01) * segCount(branded(ta.value));
    const paint = () => { paintSeg(seg, branded(ta.value)); if (ta.value.trim()) seg.textContent += ` · ${money(price())}`; };
    ta.oninput = paint;
    $$('[data-a]', sec).forEach((b) => {
      b.onclick = async () => {
        const p = sec.dataset.p;
        try {
          if (b.dataset.a === 'send') {
            if (!ta.value.trim()) return;
            if (!confirm(t('csInConfirm', { c: money(price()) }))) return;
            b.disabled = true;
            await call('inbox_reply', { phone: p, text: ta.value });
            ui.toast(t('csInSent'));
          } else await call('inbox_done', { phone: p });
          await loadSms(true); renderCalls();
        } catch (err) { b.disabled = false; ui.toast(ui.friendlyError(err), 'error'); }
      };
    });
  });
}
function soonView(body, key) {
  body.innerHTML = `<div class="soon-box"><p>🚧 ${h(t('csSoon'))}</p><p class="muted small">${h(t(key))}</p></div>`;
}

/** הרשאות שליחה: ווער איז מסכים, ווער האט געזאגט STOP */
function permsView(body) {
  const rows = data.optRows.slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const ins = rows.filter((o) => String(o.status) === 'in');
  const outs = rows.filter((o) => String(o.status) === 'out');
  const srcName = (k) => t((SOURCES.find(([x]) => x === k) || [, k === 'stop' ? 'smsSrcStop' : k === 'start' ? 'smsSrcStart' : 'smsSrcOther'])[1]);
  const who = (o) => { const c = o.contact_id ? state.contacts.find((x) => String(x.contact_id) === String(o.contact_id)) : null; return c ? nm(c) : (o.name || ''); };
  const table = (arr) => (arr.length ? `<table class="lapsed-table"><tbody>${arr.map((o) => `<tr data-q="${h(`${who(o)} ${digits(o.phone)}`.toLowerCase())}">
      <td>${h(who(o)) || '<span class="muted">—</span>'}${o.contact_id ? ` <button type="button" class="linkish small" data-card="${h(o.contact_id)}">${h(t('mxOpenCard'))}</button>` : ''}</td>
      <td dir="ltr" class="small">${h(fmtPhone(o.phone) || o.phone)}</td><td class="small">${h(srcName(String(o.source)))}</td>
      <td dir="ltr" class="muted small">${h(String(o.at).slice(0, 10))}</td></tr>`).join('')}</tbody></table>` : '<p class="muted small">—</p>');
  body.innerHTML = `<p class="muted small">${h(t('csPermsHint'))}</p>
    <input id="pm-q" class="cs-search" placeholder="${h(t('csSearch'))}">
    <section class="cs-sec"><h3>✓ ${h(t('csPermsIn'))} (${ins.length})</h3>${table(ins)}</section>
    <section class="cs-sec"><h3>⛔ ${h(t('smsOptOuts'))} (${outs.length})</h3>${table(outs)}</section>`;
  $$('[data-card]', body).forEach((b) => { b.onclick = () => ui.openCard(b.dataset.card); });
  $('#pm-q', body).oninput = (e) => { const q = e.target.value.trim().toLowerCase(); $$('tr[data-q]', body).forEach((tr) => { tr.hidden = q && !tr.dataset.q.includes(q); }); };
}

/** רשימות פאר הודעות און צלצולים (גרייטע רשימות מיטן ציל "טעלעפאנען") */
/** די נעמען פון די גרייטע רשימות פאר טעלעפאנען */
function phoneListNames() { return [...new Set(savedInScope().filter((l) => parseSaved(l).cr.meta?.firstTab === 'phones').map((l) => String(l.name || '').trim()).filter(Boolean))]; }
function listsView(body) {
  const mine = savedInScope().filter((l) => parseSaved(l).cr.meta?.firstTab === 'phones');
  body.innerHTML = `<p class="muted small">${h(t('csListsHint'))}</p>
    <button type="button" class="btn primary" id="cl-new">➕ ${h(t('csListNew'))}</button>
    ${mine.length ? `<table class="lapsed-table"><tbody>${mine.map((l) => {
    const sms = recipientsOf(l.list_id, 'sms').list.length; const calls = recipientsOf(l.list_id, 'call').list.length;
    const rst = recipientsOf(l.list_id, 'sms').st; const nc = rst.nocard || 0; const pd = rst.pending || 0;
    return `<tr><td>${l.visibility === 'private' ? '🔒 ' : ''}<b>${h(l.name)}</b></td><td class="small">💬 ${sms}${nc ? ` <span class="muted">(${h(t('csNoCardN', { n: nc }))})</span>` : ''}${pd ? ` <span class="warn">(${h(t('csPendingN', { n: pd }))})</span>` : ''} · 📞 ${calls}</td>
      <td><button type="button" class="linkish" data-open="${h(l.list_id)}">${h(t('csOpen'))}</button>
        <button type="button" class="linkish" data-send="${h(l.list_id)}">💬 ${h(t('csSendTo'))}</button></td></tr>`;
  }).join('')}</tbody></table>` : `<p class="empty">${h(t('csNoLists'))}</p>`}`;
  $('#cl-new', body).onclick = () => openBuilder(null, { name: '', criteria: { v: 2, meta: { firstTab: 'phones' } } });
  $$('[data-open]', body).forEach((b) => { b.onclick = () => openBuilder(state.savedLists.find((x) => String(x.list_id) === b.dataset.open)); });
  $$('[data-send]', body).forEach((b) => { b.onclick = () => { draft.list = b.dataset.send; view = 'sms'; renderCalls(); }; });
}

/** די גבאים אין SMS: הצטרפויות, וואס איז געטון געווארן, וואס האט נישט געקלאפט, און די שמועסן */
let glog = null; // { events, log }
async function loadGabbaiLog(force = false) {
  if (glog && !force) return glog;
  const get = async (name) => { try { return (await readTabs([name]))[name] || []; } catch { return []; } };
  const [evs, log] = await Promise.all([get('SmsEvents'), get('SmsLog')]);
  const objs = (rows) => { const [hd = [], ...b] = rows; return b.map((r) => Object.fromEntries(hd.map((k, j) => [k, r[j] ?? '']))); };
  glog = { events: objs(evs).reverse(), log: objs(log).filter((r) => String(r.line) === 'gabbai') };
  return glog;
}
async function gabbaiView(body) {
  // נייע (JOIN) און די פון דער אלטער רשימה (Gloo) וואס זענען נאך נישט פארבינדן מיט א קאנטאקט
  const joins = pendingRows();
  const nocards = data.optRows.filter((o) => String(o.status) === 'in' && String(o.contact_id || '').trim() === 'nocard');
  body.innerHTML = `<p class="muted">${h(t('loading'))}</p>`;
  const L = await loadGabbaiLog(true);
  const users = Object.fromEntries(allUsers().map((u) => [u.email, u.name]));
  const who = (e) => users[String(e).toLowerCase()] || e || '';
  const cName = (id) => { const c = id ? state.contacts.find((x) => String(x.contact_id) === String(id)) : null; return c ? nm(c) : ''; };
  const KL = { fail: '❓', error: '⚠', canceled: '✕', unregistered: '🚫', action: '✓', join_phone: '📱', join_name: '🔎', join_review: '🙋' };
  const evRow = (e) => `<tr><td dir="ltr" class="small muted">${h(String(e.at).slice(0, 16))}</td>
      <td>${KL[e.kind] || ''} ${h(t(`csGbK_${e.kind}`))}</td>
      <td>${h(who(e.gabbai_email)) || `<span dir="ltr">${h(e.phone)}</span>`}</td>
      <td>${e.contact_id ? `<button type="button" class="linkish" data-card="${h(e.contact_id)}">${h(cName(e.contact_id) || e.name)}</button>` : h(e.name)}</td>
      <td class="small">${e.text ? `<div dir="auto">“${h(e.text)}”</div>` : ''}<div class="muted" dir="auto">${h(e.detail)}</div></td></tr>`;
  const table = (arr) => (arr.length ? `<table class="lapsed-table"><tbody>${arr.map(evRow).join('')}</tbody></table>` : `<p class="muted small">—</p>`);
  const pick = (kinds, n = 60) => L.events.filter((e) => kinds.includes(String(e.kind))).slice(0, n);
  const review = (phone) => L.events.find((e) => e.kind === 'join_review' && last10(e.phone) === last10(phone));
  // שמועסן: לויט דעם טעלעפאן פונעם גבאי
  const chats = {};
  L.log.forEach((r) => { const p = last10(r.dir === 'in' ? r.from : r.to); if (p) (chats[p] = chats[p] || []).push(r); });
  const fails = pick(['fail', 'error', 'canceled', 'unregistered']);
  body.innerHTML = `
    <section class="cs-sec"><h3>🙋 ${h(t('smsJoins'))} (${joins.length})</h3>
      ${joins.length ? `<ul class="mx-plist">${joins.map((o) => { const r = review(o.phone); return `<li><b>${h(o.name)}</b> <span dir="ltr" class="muted small">${h(o.phone)}</span>
        ${r ? `<div class="muted small" dir="auto">${h(r.detail)}</div>` : ''}
        <span class="small warn">⏳ ${h(t('csPendingGets'))}</span>
        <input class="join-pick" data-row="${o._row}" list="dl-sms-c" placeholder="${h(t('pickContact'))}" value="${(() => { const sc = /^\d+$/.test(String(o.contact_id || '').trim()) ? state.contacts.find((x) => String(x.contact_id) === String(o.contact_id).trim()) : null; return sc ? h(ui.pickerLabel(sc)) : ''; })()}">
        <button type="button" class="linkish small" data-ok-row="${o._row}">✓</button>
        <button type="button" class="linkish small" data-nocard="${o._row}">${h(t('csNoCard'))}</button>${o.lists ? ` <span class="muted small">· ${h(o.lists)}</span>` : ''}</li>`; }).join('')}</ul>
        <datalist id="dl-sms-c">${state.contacts.map((x) => `<option value="${h(ui.pickerLabel(x))}">`).join('')}</datalist>` : '<p class="muted small">—</p>'}</section>
    <section class="cs-sec"><h3>📵 ${h(t('csNoCardTitle'))} (${nocards.length})</h3>${nocards.length ? `<ul class="mx-plist">${nocards.map((o) => `<li><b>${h(o.name || '—')}</b> <span dir="ltr" class="muted small">${h(o.phone)}</span>${o.lists ? ` <span class="muted small">· ${h(o.lists)}</span>` : ''}
        <input class="join-pick" data-row="${o._row}" list="dl-sms-c" placeholder="${h(t('pickContact'))}"></li>`).join('')}</ul>` : '<p class="muted small">—</p>'}</section>
    <section class="cs-sec"><h3>⚠ ${h(t('csGbFail'))} (${fails.length})</h3>${table(fails)}</section>
    <section class="cs-sec"><h3>✓ ${h(t('csGbActions'))}</h3>${table(pick(['action']))}</section>
    <section class="cs-sec"><h3>📱 ${h(t('csGbAuto'))}</h3>${table(pick(['join_phone', 'join_name'], 40))}</section>
    <section class="cs-sec"><h3>💬 ${h(t('csGbChats'))}</h3>
      ${Object.keys(chats).length ? Object.entries(chats).map(([p, rows]) => `<details class="cs-chat"><summary><span dir="ltr">${h(fmtPhone(p))}</span> · ${rows.length}</summary>
        ${rows.slice(-60).map((r) => `<div class="cs-msg ${r.dir === 'in' ? 'in' : 'out'}"><div dir="auto">${h(r.text)}</div><span class="muted small" dir="ltr">${h(String(r.at).slice(5, 16))}</span></div>`).join('')}</details>`).join('')
    : '<p class="muted small">—</p>'}</section>`;
  $$('[data-card]', body).forEach((b) => { b.onclick = () => ui.openCard(b.dataset.card); });
  $$('[data-ok-row]', body).forEach((b) => { b.onclick = () => { const inp = $(`.join-pick[data-row="${b.dataset.okRow}"]`, body); if (inp) inp.onchange(); }; });
  $$('[data-nocard]', body).forEach((b) => {
    b.onclick = async () => {
      const o = data.optRows.find((x) => String(x._row) === b.dataset.nocard);
      if (!o) return;
      try { await setConsent([{ phone: o.phone, contact_id: 'nocard', name: o.name }], 'in', String(o.source || 'old_list')); renderCalls(); } catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
    };
  });
  $$('.join-pick', body).forEach((inp) => {
    inp.onchange = async () => {
      const c = state.contacts.find((x) => ui.pickerLabel(x) === inp.value.trim());
      if (!c) return;
      const o = data.optRows.find((x) => String(x._row) === inp.dataset.row);
      try {
        await setConsent([{ phone: o.phone, contact_id: c.contact_id, name: o.name }], 'in', String(o.source) === 'old_list' ? 'old_list' : 'join');
        await joinToCard(c, o.phone, String(o.lists || '').split(',').map((x) => x.trim()).filter(Boolean));
        renderCalls();
      } catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
    };
  });
}

/** א נייער (JOIN) וואס מ'האט פארבינדן מיט א קאנטאקט: דער נומער אין זיין כרטיס (אויב נאך נישט) + די JOIN־רשימה */
async function joinToCard(c, phone, lists = null) {
  const want = lists && lists.length ? lists : [String(data.config.join_list || '').trim()].filter(Boolean);
  const p = { ...(state.phones.get(String(c.contact_id)) || {}) };
  const F = ['mobile', 'other_phone', 'home_phone', 'wife_mobile'];
  let k = F.find((f) => digits(p[f]).slice(-10) === digits(phone).slice(-10));
  if (!k) { k = ['mobile', 'other_phone'].find((f) => !String(p[f] || '').trim()); if (!k) return; p[k] = fmtPhone(phone) || phone; }
  if (want.length) { const tags = String(p[`${k}_tags`] || '').split(',').map((x) => x.trim()).filter(Boolean); want.forEach((l) => { if (!tags.includes(l)) tags.push(l); }); p[`${k}_tags`] = tags.join(', '); }
  delete p.contact_id;
  const { saveContact } = await import('./data.js');
  await saveContact(c, p);
}

// ---------- הודעות אוטומטיות ----------
// די "זמני תפילות" (ווי אויף דער תצוגה) — פאר דער תצוגה מקדימה פון די {ערטער}
const DISPLAY_SHEET = '1hhrsXNhDCK7OGXOClTPE8pxOJ3EjmTmndH0r_qrms70';
let MINY = null;
function parseCsv(tx) {
  const rows = []; let row = []; let cur = ''; let q = false;
  for (let i = 0; i < tx.length; i += 1) {
    const c = tx[i];
    if (q) { if (c === '"') { if (tx[i + 1] === '"') { cur += '"'; i += 1; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; } else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; } else if (c !== '\r') cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
async function loadMiny() {
  if (MINY) return MINY;
  try {
    const r = await fetch(`https://docs.google.com/spreadsheets/d/${DISPLAY_SHEET}/gviz/tq?tqx=out:csv&sheet=Minyanim&headers=1&t=${Date.now()}`, { cache: 'no-store' });
    const parts = parseCsv(await r.text()).filter((x) => /^data#\d+$/.test(x[0] || '')).sort((a, b) => Number(a[0].split('#')[1]) - Number(b[0].split('#')[1]));
    MINY = parts.length ? JSON.parse(parts.map((x) => x[1] || '').join('')) : {};
  } catch { MINY = {}; }
  return MINY;
}
const nyNow = () => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`; };
const schedOf = (a) => { try { return JSON.parse(a.sched || '{}'); } catch { return {}; } };
const recipsOf = (a) => { try { return JSON.parse(a.recipients || '[]'); } catch { return []; } };
const canAuto = (a) => state.isAdmin || [a.owner_email, a.created_by].map((x) => String(x).toLowerCase()).includes(state.email);
const userName = (e) => (allUsers().find((u) => u.email === String(e).toLowerCase()) || {}).name || e;
const phoneLists = () => savedInScope().filter((l) => parseSaved(l).cr.meta?.firstTab === 'phones');
const isKw = (sc) => sc?.type === 'keyword';
/** די מילים: "זמנים, zmanim" → ['זמנים','zmanim'] (ווי kwWords אין sms.gs) */
const KW_RESERVED = ['stop', 'stopall', 'unsubscribe', 'cancel', 'end', 'quit', 'סטאפ', 'סטופ', 'start', 'unstop', 'yes', 'join', 'subscribe', 'help', 'info', 'confirm'];
const kwWords = (v) => [...new Set((Array.isArray(v) ? v : String(v || '').split(/[,،\n]+/)).map((w) => String(w).trim().toLowerCase().replace(/[^\w\u0590-\u05FF]/g, '')).filter((w) => w && !KW_RESERVED.includes(w)))];
const ST_BADGE = { '': ['⏳', 'csAuSt_wait'], approved: ['✓', 'csAuSt_ok'], canceled: ['✕', 'csAuSt_cancel'], missed: ['⚠', 'csAuSt_missed'], sent: ['📤', 'csAuSt_sent'], skip: ['🚫', 'csAuSt_skip'] };
// "מתי": די סארטן אויפן אתר → sched
const UI_TYPES = [['weekly', 'csAuTWeekly'], ['eshab', 'csAuTEShab'], ['hmonthly', 'csAuTHMonthly'], ['monthly', 'csAuTMonthly'], ['epesach', 'csAuTEPesach'], ['eyt', 'csAuTEYt'], ['etishrei', 'csAuTETishrei'], ['eminor', 'csAuTEMinor'], ['once', 'csAuTOnce'], ['keyword', 'csAuTKw']];
const uiType = (sc) => (sc.type === 'erev' ? (sc.what === 'yt' ? 'eyt' : 'eshab') : sc.type === 'erevMinor' ? 'eminor' : sc.type === 'segment' ? (sc.part === 'tishrei' ? 'etishrei' : 'epesach') : sc.type || 'eshab');
const BOX_SEG = 'חלק פסח/תשרי';
/** אין א הודעה פון ערב שבת: {שולה"ט ודרשות} = די אין דער שבת */
const varsFor = (vars, sc) => (sc && sc.type === 'erev' && sc.what === 'shabbos' ? { ...vars, 'שולה"ט ודרשות': vars['__שולה"ט בשבת'] || '' } : vars);
const BOX_HOLY = 'משבצת שבת ויו"ט'; const BOX_MINOR = 'משבצת יומא דפגרא';
// די אלגעמיינע ערטער (פאר ערב יו"ט / יומא דפגרא — נאר די + די משבצת)
const GENERAL = ['פרשה', 'פרשה הבאה', 'יום', 'תאריך עברי', 'תאריך לועזי', 'מצוה יומית', 'עלות השחר', 'נץ החמה', 'סוף זמן ק"ש מג"א', 'סוף זמן ק"ש גר"א', 'חצות', 'שקיעה', 'צאת הכוכבים'];
const hebDay = (d) => ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט', 'י', 'יא', 'יב', 'יג', 'יד', 'טו', 'טז', 'יז', 'יח', 'יט', 'כ', 'כא', 'כב', 'כג', 'כד', 'כה', 'כו', 'כז', 'כח', 'כט', 'ל'][d] || String(d);
/** א צייט וואס מ'טאר קיינמאל נישט שיקן → די סיבה (טעקסט), אדער '' */
function alwaysForbidden(sc) {
  const c = data?.config || {};
  const qTo = Number(c.quiet_to) || 8; const qFrom = Number(c.quiet_from) || 21;
  const hm = (v) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(v || '')); return m ? Number(m[1]) + Number(m[2]) / 60 : null; };
  if (sc.type === 'keyword') return '';
  if (sc.type === 'once') {
    const at = String(sc.at || ''); if (!at) return '';
    const d = new Date(`${at.slice(0, 10)}T12:00:00`); const hr = hm(at.slice(11));
    if (d.getDay() === 6) return t('csAuBadShab');
    if (hr != null && (hr < qTo || hr >= qFrom)) return t('csAuBadNight', { a: qTo, b: qFrom });
    if (d.getDay() === 5 && hr != null && hr >= candleHr(at.slice(0, 10))) return t('csAuBadErev', { c: hrTxt(candleHr(at.slice(0, 10))) });
    return '';
  }
  const hr = hm(sc.time); if (hr == null) return '';
  if (hr < qTo || hr >= qFrom) return t('csAuBadNight', { a: qTo, b: qFrom });
  if ((sc.type === 'erev' || sc.type === 'segment' || (sc.type === 'weekly' && Number(sc.dow) === 5)) && hr >= earliestCandleHr()) return t('csAuBadErev', { c: hrTxt(earliestCandleHr()) });
  return '';
}
/** דער טעקסט וואס גייט ארויס (מיט/אן דעם נאמען) */
const fullText = (a, D, occ) => { const m = modOf(a.occ_mod); const b = renderAuto(a.text, varsFor(autoVars(D, occ.slice(0, 10)), schedOf(a)), a.line || '', a.occ_mod); return m.nobrand ? b : branded(b); };
/** שינוי חד־פעמי: הורדת שורות, טקסט אנשטאט, שורות הגבאי */
function modDialog(a, D) {
  const occ = String(a.occ_at || ''); if (!occ) return;
  const vars = varsFor(autoVars(D, occ.slice(0, 10)), schedOf(a));
  const m = modOf(a.occ_mod); const [l1, l2] = lineParts(a.line);
  const dlg = dialog(`<h3>✎ ${h(t('csAuMod'))} · ${h(a.name)}</h3>
    <p class="muted small">${h(t('csAuModHint'))}</p>
    <label class="mm-l">{הודעת הגבאי 1}<textarea name="l1" rows="2" dir="auto">${h(l1)}</textarea></label>
    <label class="mm-l">{הודעת הגבאי 2}<textarea name="l2" rows="2" dir="auto">${h(l2)}</textarea></label>
    <label class="mm-l">${h(t('csAuModText'))}<textarea name="txt" rows="5" dir="auto" placeholder="${h(t('csAuModTextPh'))}">${h(m.text)}</textarea></label>
    <div class="mm-l"><span>${h(t('csAuModDrop'))}</span><div id="md-lines" class="cs-mdl"></div></div>
    <p class="muted small">${h(t('csAuPrevT'))}</p><div class="cs-prev" id="md-prev" dir="auto"></div><p class="muted small" id="md-seg"></p>
    <div class="dialog-actions"><button type="button" class="btn primary" id="md-save">${h(t('saveBtn'))}</button><button type="button" class="btn" data-x>${h(t('cancel'))}</button></div>`);
  const drop = new Set(m.drop);
  const val = (n) => $(`[name=${n}]`, dlg).value;
  const draw = () => {
    const line = [val('l1'), val('l2')];
    const base = renderAuto(a.text, vars, line, { text: val('txt') });
    const ls = base.split('\n').filter((x) => x.trim());
    $('#md-lines', dlg).innerHTML = ls.map((l) => `<label class="chip-check"><input type="checkbox" data-l="${h(l.trim())}"${drop.has(l.trim()) ? ' checked' : ''}> <span dir="auto">${h(l)}</span></label>`).join('');
    $$('[data-l]', dlg).forEach((x) => { x.onchange = () => { if (x.checked) drop.add(x.dataset.l); else drop.delete(x.dataset.l); paint(); }; });
    paint();
  };
  const paint = () => {
    const b = renderAuto(a.text, vars, [val('l1'), val('l2')], { text: val('txt'), drop: [...drop] });
    const full = m.nobrand ? b : branded(b);
    $('#md-prev', dlg).textContent = full; paintSeg($('#md-seg', dlg), full);
  };
  $$('textarea', dlg).forEach((x) => { x.oninput = draw; });
  draw();
  $('#md-save', dlg).onclick = async () => {
    try {
      await call('auto_mod', { id: a.auto_id, line: [val('l1'), val('l2')], text: val('txt'), drop: [...drop], nobrand: m.nobrand });
      dlg.close(); ui.toast(t('csAuModSaved')); await loadSms(true); renderCalls();
    } catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
  };
}

/** שורת הגבאי 1 + 2 — נאר פאר דעם קומענדיגן מאל */
function lineDialog(a) {
  const [l1, l2] = lineParts(a.line);
  const dlg = dialog(`<h3>✎ ${h(t('csAuLine'))} · ${h(a.name)}</h3>
    <p class="muted small">${h(t('csAuLineQ'))}</p>
    <label class="mm-l">{הודעת הגבאי 1}<textarea name="l1" rows="2" dir="auto">${h(l1)}</textarea></label>
    <label class="mm-l">{הודעת הגבאי 2}<textarea name="l2" rows="2" dir="auto">${h(l2)}</textarea></label>
    <div class="dialog-actions"><button type="button" class="btn primary" id="ln-save">${h(t('saveBtn'))}</button><button type="button" class="btn" data-x>${h(t('cancel'))}</button></div>`);
  $('#ln-save', dlg).onclick = async () => {
    try {
      await call('auto_line', { id: a.auto_id, line: [$('[name=l1]', dlg).value, $('[name=l2]', dlg).value] });
      dlg.close(); ui.toast(t('saved')); await loadSms(true); renderCalls();
    } catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
  };
}
async function autoView(body) {
  body.innerHTML = `<p class="muted">${h(t('loading'))}</p>`;
  const D = await loadMiny();
  const now = nyNow();
  const autos = data.autos || [];
  // די רשימה טוישט זיך? — דערהיינטיקן די ליסטע פון טעלעפאנען (דער סערווער קען נישט רעכענען א רשימה)
  autos.forEach((a) => {
    if (!state.savedLists.some((l) => String(l.list_id) === String(a.list_id))) return;
    const fresh = recipientsOf(a.list_id, 'sms').list;
    const key = (arr) => arr.map((r) => last10(r.phone || r.p)).sort().join(',');
    if (key(fresh) !== key(recipsOf(a))) call('auto_recips', { id: a.auto_id, recipients: fresh }).catch(() => {});
  });
  // "מילה": וויפיל מ'האט געענטפערט (פון SmsEvents)
  const kwStat = {};
  if (autos.some((a) => isKw(schedOf(a)))) {
    const L = await loadGabbaiLog(true); const day = now.slice(0, 10); const mon = now.slice(0, 7);
    L.events.filter((e) => e.kind === 'auto_kw').forEach((e) => {
      const [id, res] = String(e.detail).split(' '); const s = (kwStat[id] = kwStat[id] || { day: 0, mon: 0, inv: 0 });
      if (res === 'sent') { if (String(e.at).startsWith(day)) s.day += 1; if (String(e.at).startsWith(mon)) s.mon += 1; }
      if (res === 'invite' && String(e.at).startsWith(mon)) s.inv += 1;
    });
  }
  const kwCard = (a) => {
    const sc = schedOf(a); const on = /^(true|1)$/i.test(String(a.active)); const mine = canAuto(a);
    const s = kwStat[a.auto_id] || { day: 0, mon: 0, inv: 0 };
    const prev = fillTemplate(a.text, autoVars(D, now.slice(0, 10)), '');
    return `<section class="cs-sec cs-auto${on ? '' : ' off'}" data-id="${h(a.auto_id)}">
      <h3>${h(a.name)} ${on ? '' : `<span class="muted small">⏸ ${h(t('csAuPaused'))}</span>`}</h3>
      <p class="small">🔑 ${h(t('csAuKwWhen'))}: <b dir="auto">${h(kwWords(sc.words).join(', '))}</b> · 👤 ${h(userName(a.owner_email))}</p>
      <p class="small muted">${h(t('csAuKwStat', { d: s.day, m: s.mon, i: s.inv }))}</p>
      <div class="cs-prev" dir="auto">${h(branded(prev))}</div>
      ${mine ? `<div class="cs-acts">
        <button type="button" class="btn" data-a="edit">✏ ${h(t('csAuEdit'))}</button>
        <button type="button" class="btn" data-a="toggle">${on ? `⏸ ${h(t('csAuPause'))}` : `▶ ${h(t('csAuResume'))}`}</button>
        <button type="button" class="linkish danger" data-a="del">🗑 ${h(t('csAuDel'))}</button></div>` : ''}
    </section>`;
  };
  const card = (a) => {
    if (isKw(schedOf(a))) return kwCard(a);
    const sc = schedOf(a); const occ = String(a.occ_at || '') || nextOccurrence(sc, D, now);
    const st = String(a.occ_state || ''); const [ic, lk] = ST_BADGE[st] || ['', ''];
    const prev = occ ? fullText(a, D, occ) : '';
    const on = /^(true|1)$/i.test(String(a.active));
    const mine = canAuto(a);
    const late = st === 'missed' && !!occ;
    const md = modOf(a.occ_mod); const [gl1, gl2] = lineParts(a.line);
    const modded = md.drop.length || md.text || md.nobrand || gl1 || gl2;
    return `<section class="cs-sec cs-auto${on ? '' : ' off'}" data-id="${h(a.auto_id)}">
      <h3>${h(a.name)} ${on ? '' : `<span class="muted small">⏸ ${h(t('csAuPaused'))}</span>`}</h3>
      <p class="small">🗓 ${h(schedText(sc))} · 📇 ${h(a.list_name)} (${recipsOf(a).length}) · 👤 ${h(userName(a.owner_email))}</p>
      ${on && occ ? `<p><b>${h(t('csAuNext'))}:</b> <span dir="ltr">${h(occ)}</span> · ${ic} ${h(t(lk))}${st === 'skip' && a.rem2 ? ` <span class="muted small">(${h(a.rem2)})</span>` : ''}</p>
        ${modded && ['', 'approved'].includes(st) ? `<p class="small warn">✎ ${h(t('csAuModOn'))}${md.nobrand ? ` · ${h(t('csAuNoBrand'))}` : ''}</p>` : ''}
        <div class="cs-prev" dir="auto">${h(prev)}</div>` : ''}
      ${mine ? `<div class="cs-acts">
        ${on && st === '' ? `<button type="button" class="btn primary" data-a="approve">✓ ${h(t('csAuApprove'))}</button><button type="button" class="btn" data-a="cancel">✕ ${h(t('csAuCancelOnce'))}</button>` : ''}
        ${late ? `<button type="button" class="btn primary" data-a="now">📤 ${h(t('csAuSendNow'))}</button>` : ''}
        ${on && ['', 'approved'].includes(st) ? `<button type="button" class="btn" data-a="mod">✎ ${h(t('csAuMod'))}</button>` : ''}
        <button type="button" class="btn" data-a="edit">✏ ${h(t('csAuEdit'))}</button>
        <button type="button" class="btn" data-a="toggle">${on ? `⏸ ${h(t('csAuPause'))}` : `▶ ${h(t('csAuResume'))}`}</button>
        <button type="button" class="linkish danger" data-a="del">🗑 ${h(t('csAuDel'))}</button></div>` : ''}
    </section>`;
  };
  body.innerHTML = `<p class="muted small">${h(t('csAuHint'))}</p>
    <button type="button" class="btn primary" id="au-new">➕ ${h(t('csAuNew'))}</button>
    ${autos.length ? autos.map(card).join('') : `<p class="empty">${h(t('csAuNone'))}</p>`}`;
  $('#au-new', body).onclick = () => autoEditor(null, D);
  $$('[data-a]', body).forEach((b) => {
    b.onclick = async () => {
      const a = autos.find((x) => String(x.auto_id) === b.closest('[data-id]').dataset.id);
      const act = b.dataset.a;
      try {
        if (act === 'edit') { autoEditor(a, D); return; }
        if (act === 'approve') await call('auto_approve', { id: a.auto_id });
        else if (act === 'now') { if (!confirm(t('csAuSendNowQ'))) return; await call('auto_approve', { id: a.auto_id, now: true }); }
        else if (act === 'cancel') await call('auto_cancel', { id: a.auto_id });
        else if (act === 'mod') { modDialog(a, D); return; }
        else if (act === 'toggle') await call('auto_save', { auto: { ...a, sched: schedOf(a), active: !/^(true|1)$/i.test(String(a.active)) } });
        else if (act === 'del') { if (!confirm(t('csAuDelQ', { n: a.name }))) return; await call('auto_delete', { id: a.auto_id }); }
        ui.toast(t('saved'));
        await loadSms(true); renderCalls();
      } catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
    };
  });
}

function autoEditor(a, D) {
  const sc = a ? schedOf(a) : { type: 'erev', what: 'shabbos', time: '10:00' };
  const lists = phoneLists().length ? phoneLists() : savedInScope();
  const users = allUsers();
  const sample = autoVars(D, todayIso());
  const names = [...Object.keys(sample).filter((k) => !k.startsWith('__')), 'הודעת הגבאי 1', 'הודעת הגבאי 2'];
  const chipsFor = (ut) => (ut === 'eyt' ? [BOX_HOLY, 'שולה"ט ודרשות', ...GENERAL] : ut === 'eminor' ? [BOX_MINOR, ...GENERAL] : ut === 'epesach' || ut === 'etishrei' ? [BOX_SEG, ...GENERAL]
    : names.filter((n) => n !== BOX_MINOR && n !== BOX_SEG && !/^הודעת הגבאי/.test(n)))
    .concat(ut === 'keyword' ? [] : ['הודעת הגבאי 1', 'הודעת הגבאי 2']);
  const DAYSH = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי'];
  const dlg = dialog(`<h3>🔁 ${h(t(a ? 'csAuEdit' : 'csAuNew'))}</h3>
    <form class="cs-auf" onsubmit="return false">
      <label class="mm-l">${h(t('csAuName'))}<input name="name" value="${h(a?.name || '')}" required></label>
      <label class="mm-l">${h(t('csAuOwner'))}<select name="owner">${users.map((u) => `<option value="${h(u.email)}"${u.email === String(a?.owner_email || state.email).toLowerCase() ? ' selected' : ''}>${h(u.name)}</option>`).join('')}</select></label>
      <label class="mm-l" id="au-list">${h(t('smsList'))}<select name="list">${lists.map((l) => `<option value="${h(l.list_id)}"${String(l.list_id) === String(a?.list_id) ? ' selected' : ''}>${h(l.name)}</option>`).join('')}</select></label>
      <fieldset class="cs-when"><legend>${h(t('csAuWhen'))}</legend>
        <select name="type">${UI_TYPES.map(([k, l]) => `<option value="${k}"${uiType(sc) === k ? ' selected' : ''}>${h(t(l))}</option>`).join('')}</select>
        <span data-t="hmonthly">${h(t('csAuDay'))} <select name="hday">${Array.from({ length: 30 }, (_, i) => i + 1).map((d) => `<option value="${d}"${Number(sc.day) === d && sc.type === 'hmonthly' ? ' selected' : ''}>${hebDay(d)}</option>`).join('')}</select></span>
        <span data-t="weekly"><select name="dow">${DAYSH.map((d, i) => `<option value="${i}"${Number(sc.dow) === i ? ' selected' : ''}>${h(d)}</option>`).join('')}</select></span>
        <span data-t="monthly">${h(t('csAuDay'))} <input name="day" type="number" min="1" max="28" value="${h(sc.day || 1)}" style="width:60px"></span>
        <span data-t="keyword"><input name="words" dir="auto" value="${h(isKw(sc) ? kwWords(sc.words).join(', ') : '')}" placeholder="${h(t('csAuKwPh'))}" style="min-width:220px"></span>
        <span data-t="once"><input name="at" type="datetime-local" value="${h(String(sc.at || '').replace(' ', 'T'))}"></span>
        <span data-t="weekly eshab hmonthly monthly eyt eminor epesach etishrei">${h(t('csAuAt'))} <input name="time" type="time" value="${h(sc.time || '10:00')}"></span>
        <p class="muted small" id="au-next"></p></fieldset>
      <label class="mm-l">${h(t('smsText'))}<textarea name="text" rows="5" dir="auto">${h(a?.text || '')}</textarea></label>
      <div class="cs-chips">${[...new Set([...names, BOX_HOLY, BOX_MINOR, BOX_SEG])].map((n) => `<button type="button" class="chip${n.startsWith('משבצת') ? ' box' : ''}" data-v="${h(n)}"${n === BOX_HOLY ? ` title="${h(t('csAuBoxHolyT'))}"` : ''}>{${h(n)}}</button>`).join('')}</div>
      <p class="muted small">${h(t('csAuPrevT'))}</p><div class="cs-prev" id="au-prev" dir="auto"></div><p class="muted small" id="au-seg"></p>
      <label class="chip-check"><input type="checkbox" name="active"${!a || /^(true|1)$/i.test(String(a.active)) ? ' checked' : ''}> ${h(t('csAuActive'))}</label>
    </form>
    <div class="dialog-actions"><button type="button" class="btn primary" id="au-save">${h(t('saveBtn'))}</button><button type="button" class="btn" data-x>${h(t('cancel'))}</button></div>`);
  dlg.classList.add('cs-audlg');
  const f = $('form', dlg).elements;
  const schedNow = () => {
    const type = f.type.value;
    if (type === 'eshab') return { type: 'erev', what: 'shabbos', time: f.time.value };
    if (type === 'eyt') return { type: 'erev', what: 'yt', time: f.time.value };
    if (type === 'eminor') return { type: 'erevMinor', time: f.time.value };
    if (type === 'epesach') return { type: 'segment', part: 'pesach', time: f.time.value };
    if (type === 'etishrei') return { type: 'segment', part: 'tishrei', time: f.time.value };
    if (type === 'hmonthly') return { type, day: Number(f.hday.value) || 1, time: f.time.value };
    if (type === 'weekly') return { type, dow: Number(f.dow.value), time: f.time.value };
    if (type === 'monthly') return { type, day: Number(f.day.value) || 1, time: f.time.value };
    if (type === 'keyword') return { type, words: kwWords(f.words.value) };
    return { type, at: f.at.value.replace('T', ' ') };
  };
  const draw = () => {
    $$('[data-t]', dlg).forEach((x) => { x.hidden = !x.dataset.t.split(' ').includes(f.type.value); });
    const kw = f.type.value === 'keyword';
    $('#au-list', dlg).hidden = kw;
    const show = new Set(chipsFor(f.type.value));
    $$('[data-v]', dlg).forEach((x) => { x.hidden = !show.has(x.dataset.v); });
    const sn = schedNow();
    const bad = alwaysForbidden(sn);
    const nx = kw || bad ? '' : nextOccurrence(sn, D, nyNow());
    const nxEl = $('#au-next', dlg);
    nxEl.textContent = bad ? `⚠ ${bad}` : kw ? t('csAuKwHint') : nx ? `${t('csAuNext')}: ${nx}` : t('csAuNoNext');
    nxEl.className = bad ? 'small seg-warn' : 'muted small';
    $('#au-save', dlg).disabled = !!bad;
    const vars = varsFor(autoVars(D, (nx || nyNow()).slice(0, 10)), sn);
    const full = branded(fillTemplate(f.text.value, vars, a?.line || ''));
    $('#au-prev', dlg).textContent = full; paintSeg($('#au-seg', dlg), full);
  };
  $('form', dlg).addEventListener('input', draw); $('form', dlg).addEventListener('change', draw);
  $$('[data-v]', dlg).forEach((b) => {
    b.onclick = () => {
      const ta = f.text; const ins = `{${b.dataset.v}}`; const st = ta.selectionStart ?? ta.value.length;
      ta.value = ta.value.slice(0, st) + ins + ta.value.slice(ta.selectionEnd ?? st); ta.focus(); ta.selectionStart = ta.selectionEnd = st + ins.length; draw();
    };
  });
  draw();
  $('#au-save', dlg).onclick = async () => {
    if (!f.name.value.trim() || !f.text.value.trim()) { ui.toast(t('csAuMissing'), 'error'); return; }
    if (alwaysForbidden(schedNow())) return;
    const kw = f.type.value === 'keyword';
    if (kw && !schedNow().words.length) { ui.toast(t('csAuKwEmpty'), 'error'); return; }
    const l = kw ? null : state.savedLists.find((x) => String(x.list_id) === f.list.value);
    try {
      await call('auto_save', { auto: { auto_id: a?.auto_id || '', name: f.name.value.trim(), owner_email: f.owner.value, list_id: kw ? '' : f.list.value, list_name: l?.name || '',
        text: f.text.value, sched: schedNow(), active: f.active.checked, recipients: l ? recipientsOf(l.list_id, 'sms').list : [] } });
      dlg.close(); ui.toast(t('saved')); await loadSms(true); renderCalls();
    } catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
  };
}

// ---------- די נוסחים פון אונזער זייט (ניהול) ----------
const TXT_LABEL = {
  txt_kw_invite: 'csTx_kw_invite', txt_auto_long: 'csTx_auto_long',
  txt_opt_in: 'csTx_opt_in', txt_join_ask: 'csTx_join_ask', txt_join_again: 'csTx_join_again', txt_new_line: 'csTx_new_line',
  txt_auto_rem1: 'csTx_auto_rem1', txt_auto_rem2: 'csTx_auto_rem2', txt_auto_nocredit: 'csTx_auto_nocredit', txt_auto_missed: 'csTx_auto_missed',
  txt_auto_ok_approved: 'csTx_auto_ok_approved', txt_auto_ok_canceled: 'csTx_auto_ok_canceled',
  txt_auto_menu: 'csTx_auto_menu', txt_auto_menu6: 'csTx_auto_menu6', txt_auto_away_fail: 'csTx_auto_away_fail', txt_auto_now: 'csTx_auto_now', txt_auto_ok_approved_short: 'csTx_auto_ok_approved_short', txt_auto_cancel_q: 'csTx_auto_cancel_q', txt_auto_kept: 'csTx_auto_kept',
  txt_auto_drop_q: 'csTx_auto_drop_q', txt_auto_text_q: 'csTx_auto_text_q', txt_auto_line_q: 'csTx_auto_line_q', txt_auto_nobrand_q: 'csTx_auto_nobrand_q', txt_auto_nobrand_ok: 'csTx_auto_nobrand_ok',
  txt_auto_nobrand_keep: 'csTx_auto_nobrand_keep', txt_auto_failed_credit: 'csTx_auto_failed_credit', txt_auto_skip: 'csTx_auto_skip',
};
async function textsDialog() {
  let list;
  try { list = (await call('texts')).texts; } catch (err) { ui.toast(ui.friendlyError(err), 'error'); return; }
  const grp = (g) => list.filter((x) => x.group === g);
  const row = (x) => `<label class="mm-l cs-tx"><span>${h(TXT_LABEL[x.key] ? t(TXT_LABEL[x.key]) : x.key.replace(/^say_/, '').replace(/_(he|yi|en)$/, ''))}${x.lang ? ` <b class="muted small">${x.lang}</b>` : ''}</span>
      <textarea data-k="${h(x.key)}" rows="${Math.min(6, Math.max(2, Math.ceil(x.def.length / 70)))}" dir="auto" placeholder="${h(x.def)}">${h(x.value)}</textarea></label>`;
  const dlg = dialog(`<h3>📝 ${h(t('csTxTitle'))}</h3>
    <p class="muted small">${h(t('csTxHint'))}</p>
    <details open><summary>${h(t('csTxPublic'))}</summary><p class="warn small">⚠ ${h(t('csTxPublicWarn'))}</p>${grp('public').map(row).join('')}</details>
    <details><summary>${h(t('csTxAuto'))}</summary><p class="muted small">${h(t('csTxVars'))}</p>${grp('auto').map(row).join('')}</details>
    <details><summary>${h(t('csTxGabbai'))}</summary>${grp('gabbai').map(row).join('')}</details>
    <div class="dialog-actions"><button type="button" class="btn primary" id="tx-save">${h(t('saveBtn'))}</button><button type="button" class="btn" data-x>${h(t('cancel'))}</button></div>`);
  dlg.classList.add('cs-audlg');
  $('#tx-save', dlg).onclick = async () => {
    const values = Object.fromEntries($$('[data-k]', dlg).map((el) => [el.dataset.k, el.value.trim()]));
    try { await call('config_set', { values }); dlg.close(); ui.toast(t('saved')); await loadSms(true); } catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
  };
}

function sendTab(body, kind) {
  draft.kind = kind;
  const lists = savedInScope().map((l) => [l.list_id, l.name, parseSaved(l).cr.meta?.firstTab]);
  if (!draft.list && lists.length) draft.list = String((lists.find((x) => x[2] === 'phones') || lists[0])[0]);
  const { list, st } = recipientsOf(draft.list, draft.kind);
  const unit = price(draft.kind, draft.text);
  const est = list.length * unit;
  const blocked = blockedReason(draft.when);
  const recs = data.recs;
  body.innerHTML = `<div class="sms-send">
    <label class="mm-l">${h(t('smsList'))}<select id="sms-list">${lists.map(([id, n, ft]) => `<option value="${h(id)}"${String(id) === String(draft.list) ? ' selected' : ''}>${ft === 'phones' ? '📱 ' : ''}${h(n)}</option>`).join('')}</select></label>
    <div class="sms-stats">
      <span class="ok">✓ ${h(t('smsWillGet', { n: list.length }))}</span>
      ${st.noconsent.length ? `<button type="button" class="linkish warn" data-show="noconsent">⚠ ${h(t('smsNoConsent', { n: st.noconsent.length }))}</button>` : ''}
      ${st.out.length ? `<button type="button" class="linkish" data-show="out">⛔ ${h(t('smsOptedOut', { n: st.out.length }))}</button>` : ''}
      ${st.nophone.length ? `<button type="button" class="linkish" data-show="nophone">📵 ${h(t('smsNoPhone', { n: st.nophone.length }))}</button>` : ''}
      ${st.nosend.length ? `<button type="button" class="linkish" data-show="nosend">📭 ${h(t('smsNoSend', { n: st.nosend.length }))}</button>` : ''}
      ${st.dup ? `<span class="muted small">${h(t('smsDupPhones', { n: st.dup }))}</span>` : ''}
    </div>
    <label class="mm-l">${h(t('smsTitle'))}<input id="sms-title" value="${h(draft.title)}" placeholder="${h(t('smsTitlePh'))}"></label>
    ${draft.kind === 'sms' ? `<label class="mm-l">${h(t('smsText'))}<textarea id="sms-text" rows="6" dir="auto">${h(draft.text)}</textarea></label>
      <p class="muted small" id="sms-seg"></p>
      <p class="muted small">${h(t('smsBrandHint', { b: brandOf() }))}</p>`
      : `<label class="mm-l">${h(t('smsRecording'))}<select id="sms-rec"><option value="">—</option>${recs.slice().reverse().map((r) => `<option value="${h(r.rec_id)}"${r.rec_id === draft.rec ? ' selected' : ''}>${h(r.name || r.rec_id)} · ${h(String(r.created_at).slice(0, 10))}</option>`).join('')}</select></label>`}
    <label class="mm-l">${h(t('smsWhen'))}<input type="datetime-local" id="sms-when" value="${h(draft.when)}"> <span class="muted small">${h(t('smsWhenHint'))}</span></label>
    ${blocked ? `<p class="drive-warn">⛔ ${h(blocked)} — ${h(t('smsWillWait'))}</p>` : ''}
    <p>${h(t('smsCost', { n: list.length, unit: money(unit), total: money(est) }))} · ${h(t('smsFree'))}: <b>${money(myFree())}</b></p>
    ${list.length && myFree() < est ? `<p class="drive-warn">⛔ ${h(t('smsShortMsg', { short: money(est - myFree()), need: money(est), have: money(myFree()) }))}
      <button type="button" class="btn small-btn" id="sms-addcr">➕ ${h(t('smsAddCredit'))}</button></p>` : ''}
    <button type="button" class="btn primary" id="sms-go"${list.length && myFree() >= est ? '' : ' disabled'}>${draft.kind === 'sms' ? '💬' : '📞'} ${h(t('smsSendBtn', { n: list.length }))}</button>
  </div>`;
  $('#sms-list', body).onchange = (e) => { draft.list = e.target.value; renderCalls(); };
  $('#sms-title', body).oninput = (e) => { draft.title = e.target.value; };
  const ta = $('#sms-text', body);
  if (ta) ta.oninput = () => { draft.text = ta.value; paintSeg($('#sms-seg', body), branded(ta.value)); };
  paintSeg($('#sms-seg', body), branded(draft.text));
  if (ta) ta.onchange = () => renderCalls();
  $('#sms-rec', body)?.addEventListener('change', (e) => { draft.rec = e.target.value; });
  $('#sms-when', body).onchange = (e) => { draft.when = e.target.value; renderCalls(); };
  $$('[data-show]', body).forEach((b) => { b.onclick = () => showList(b.dataset.show, st); });
  $('#sms-addcr', body)?.addEventListener('click', () => { view = 'credits'; renderCalls(); });
  $('#sms-go', body).onclick = async () => {
    if (draft.kind === 'sms' && !draft.text.trim()) { ui.toast(t('smsNoText'), 'error'); return; }
    if (draft.kind === 'call' && !draft.rec) { ui.toast(t('smsNoRec'), 'error'); return; }
    if (!confirm(t('smsConfirm', { n: list.length, total: money(est) }))) return;
    const btn = $('#sms-go', body);
    btn.disabled = true;
    try {
      const l = state.savedLists.find((x) => String(x.list_id) === String(draft.list));
      const r = await call('job_create', {
        kind: draft.kind, text: draft.text, recording_id: draft.rec, title: draft.title || (l?.name || ''), list_name: l?.name || '',
        send_at: draft.when ? draft.when.replace('T', ' ') : '', recipients: list,
      });
      ui.toast(t('smsQueued', { n: list.length }));
      draft = { ...draft, text: '', title: '', when: '' };
      view = 'track';
      await loadSms(true);
      renderCalls();
      return r;
    } catch (err) { ui.toast(ui.friendlyError(err), 'error'); btn.disabled = false; }
    return null;
  };
}

function dialog(html) {
  const dlg = document.createElement('dialog');
  dlg.className = 'sheet mx-dlg';
  dlg.innerHTML = html;
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  $$('[data-x]', dlg).forEach((b) => { b.onclick = () => dlg.close(); });
  dlg.showModal();
  return dlg;
}
function showList(kind, st) {
  const items = kind === 'noconsent' ? st.noconsent.map((x) => x.c) : st[kind];
  const canMark = kind === 'noconsent';
  const dlg = dialog(`<h3>${h(t({ noconsent: 'smsNoConsentT', out: 'smsOptedOutT', nophone: 'smsNoPhoneT', nosend: 'smsNoSendT' }[kind]))} (${items.length})</h3>
    ${kind === 'noconsent' ? `<p class="muted small">${h(t('smsConsentHint'))}</p>` : ''}
    <ul class="mx-plist">${items.map((c) => `<li>${h(nm(c))} <span class="muted small" dir="ltr">${h(fmtPhone(phonesOf(c).mobile || phonesOf(c).home_phone))}</span>
      <button type="button" class="linkish small" data-card="${h(c.contact_id)}">${h(t('mxOpenCard'))}</button></li>`).join('')}</ul>
    ${canMark ? `<div class="sms-mark"><label>${h(t('smsSource'))} <select id="sms-src">${SOURCES.filter(([k]) => k !== 'join').map(([k, l]) => `<option value="${k}">${h(t(l))}</option>`).join('')}</select></label>
      <button type="button" class="btn primary" id="sms-mark">✓ ${h(t('smsMarkAll', { n: items.length }))}</button></div>` : ''}
    <div class="dialog-actions"><button type="button" class="btn" data-x>${h(t('close'))}</button></div>`);
  $$('[data-card]', dlg).forEach((b) => { b.onclick = () => { dlg.close(); ui.openCard(b.dataset.card); }; });
  $('#sms-mark', dlg)?.addEventListener('click', async () => {
    try {
      await setConsent(st.noconsent.map((x) => ({ phone: x.d, contact_id: x.c.contact_id, name: nm(x.c) })), 'in', $('#sms-src', dlg).value);
      dlg.close();
      renderCalls();
    } catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
  });
}

/** "מאשר SMS" (אדער נישט): גלייך אינעם גיליון (לשונית SmsOptIn) */
export async function setConsent(people, status, source) {
  await loadSms();
  const head = data.optHead.length ? data.optHead : OPT_HEAD;
  const needHead = !data.optHead.length;
  const add = [];
  for (const p of people) {
    const d = last10(p.phone);
    if (!d) continue;
    const row = { phone: fmtPhone(d), status, source, contact_id: p.contact_id || '', name: p.name || '', at: nowStamp(), by: state.email };
    const ex = data.opt.get(d);
    if (ex) {
      if (String(ex.status) === 'out' && status === 'in' && source !== 'join') continue; // מי שהאט געזאגט STOP — נאר ער אליין (START)
      await updateRow('SmsOptIn', ex._row, head.map((k) => (k in row ? row[k] : ex[k] ?? '')));
    } else add.push(head.map((k) => row[k] ?? ''));
  }
  if (add.length) {
    if (needHead) add.unshift(OPT_HEAD);
    await appendRows('SmsOptIn', add);
  }
  await loadSms(true);
  ui.toast(t('smsConsentSaved'));
}

function jobsTab(body) {
  const jobs = data.jobs.filter((j) => state.isAdmin || String(j.created_by).toLowerCase() === state.email).slice().reverse();
  const st = (s) => ({ scheduled: '⏳', running: '▶', done: '✓', canceled: '✕', no_credits: '💳' }[s] || '') + ' ' + t(`smsSt_${s}`);
  const open = (j) => ['scheduled', 'running', 'no_credits'].includes(String(j.status));
  const est = (j) => data.cv?.byJob?.[j.job_id];
  body.innerHTML = creditBox() + (jobs.length ? `<table class="lapsed-table"><thead><tr><th>${h(t('smsWhenCol'))}</th><th>${h(t('smsTitle'))}</th><th></th><th>${h(t('smsStatus'))}</th><th>${h(t('smsSentCol'))}</th><th>$</th><th>${h(t('smsEstCol'))}</th><th></th></tr></thead>
    <tbody>${jobs.map((j) => `<tr><td dir="ltr" class="small">${h(String(j.send_at || j.created_at).slice(0, 16))}</td>
      <td>${h(j.title || j.list_name)}<div class="muted small">${h(String(j.text || '').slice(0, 60))}</div></td>
      <td>${j.kind === 'call' ? '📞' : '💬'}</td><td>${h(st(String(j.status)))}</td>
      <td>${h(`${j.sent || 0} / ${j.total || 0}`)}${Number(j.skipped) ? ` <span class="muted small">(⛔${j.skipped})</span>` : ''}${Number(j.failed) ? ` <span class="warn small">(✕${j.failed})</span>` : ''}</td>
      <td dir="ltr">${money(j.credits)}</td>
      <td dir="ltr">${open(j) && est(j) !== undefined ? money(est(j)) : ''}</td>
      <td>${String(j.status) === 'no_credits' ? `<button type="button" class="btn small-btn primary" data-resume="${h(j.job_id)}">▶ ${h(t('smsResume'))}</button> ` : ''}${String(j.status) === 'done' && Number(j.failed) > 0 ? `<button type="button" class="btn small-btn" data-retry="${h(j.job_id)}">↻ ${h(t('smsRetry'))}</button> ` : ''}${open(j) ? `<button type="button" class="linkish danger" data-cancel="${h(j.job_id)}">${h(t('cancel'))}</button>` : ''}</td></tr>`).join('')}</tbody></table>`
    : `<p class="empty">${h(t('smsNoJobs'))}</p>`);
  body.insertAdjacentHTML('beforeend', `<p class="muted small">💬 ${h(t('smsRepliesHint'))}</p>`);
  // ▶ המשך שליחה שנעצרה בגלל חסר קרדיט — רק למי שעוד לא קיבל (השרת בודק שיש מספיק פנוי)
  $$('[data-resume]', body).forEach((b) => {
    b.onclick = async () => {
      b.disabled = true;
      try { await call('job_resume', { id: b.dataset.resume }); ui.toast(t('smsResumed')); await loadSms(true); renderCalls(); } catch (err) { ui.toast(ui.friendlyError(err), 'error'); b.disabled = false; }
    };
  });
  // ↻ שלח שוב רק למי שלא קיבל — שליחה חדשה עם אותו תוכן/הקלטה (השרת בונה את הרשימה מהיומן)
  $$('[data-retry]', body).forEach((b) => {
    b.onclick = async () => {
      if (!confirm(t('smsRetryConfirm'))) return;
      b.disabled = true;
      try { const r = await call('job_retry', { id: b.dataset.retry }); ui.toast(t('smsRetried', { n: r.count })); await loadSms(true); renderCalls(); } catch (err) { ui.toast(ui.friendlyError(err), 'error'); b.disabled = false; }
    };
  });
  $$('[data-cancel]', body).forEach((b) => {
    b.onclick = async () => {
      if (!confirm(t('smsCancelConfirm'))) return;
      try { await call('job_cancel', { id: b.dataset.cancel }); await loadSms(true); renderCalls(); } catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
    };
  });
}

function creditsTab(body) {
  const mine = data.credits.filter((r) => String(r.email).toLowerCase() === state.email).slice().reverse();
  body.innerHTML = `${creditBox()}<div class="sms-buy"><h3>💳 ${h(t('smsBuy'))}</h3>
      <p class="muted small">${h(t('smsBuyHint', { p: money(data.config.price_sms || 0.01) }))}</p>
      <div class="seg">${[10, 20, 50, 100].map((n) => `<button type="button" data-usd="${n}">$${n} <span class="muted small">→ ${money(n + FEE)}</span></button>`).join('')}</div>
      <div class="sms-other"><label>${h(t('smsOther'))}: $<input type="number" id="sms-amt" min="1" max="500" step="0.01" inputmode="decimal" dir="ltr" style="width:90px"></label>
        <button type="button" id="sms-amt-go" disabled>${h(t('smsPayBtn'))}</button></div>
      <p class="muted small">${h(t('smsFeeNote', { f: money(FEE) }))}</p></div>
    <h3>${h(t('smsLedger'))}</h3>
    ${mine.length ? `<table class="lapsed-table"><tbody>${mine.map((r) => `<tr><td dir="ltr" class="small">${h(String(r.at).slice(0, 16))}</td><td>${h(r.note || r.kind)}</td>
      <td dir="ltr" class="${Number(r.delta) < 0 ? 'warn' : 'ok'}">${Number(r.delta) < 0 ? '−' : '+'}${money(Math.abs(r.delta))}</td></tr>`).join('')}</tbody></table>` : `<p class="empty">—</p>`}`;
  const buy = async (b, usd) => {
    b.disabled = true;
    try { const r = await call('checkout', { usd }); location.href = r.url; } catch (err) { ui.toast(ui.friendlyError(err), 'error'); b.disabled = false; }
  };
  $$('[data-usd]', body).forEach((b) => { b.onclick = () => buy(b, Number(b.dataset.usd)); });
  const amt = $('#sms-amt', body); const go = $('#sms-amt-go', body);
  const val = () => Math.round((Number(amt.value) || 0) * 100) / 100;
  amt.oninput = () => {
    const v = val(); const ok = v >= 1 && v <= 500;
    go.disabled = !ok;
    go.textContent = ok ? `${t('smsPayBtn')} ${money(v + FEE)}` : t('smsPayBtn');
    amt.title = ok ? '' : t('smsBadAmount');
  };
  go.onclick = () => buy(go, val());
}

function recsTab(outer) {
  const W = CONFIG.SMS_WORKER_URL || '';
  const body = document.createElement('section');
  body.className = 'cs-sec cs-recs';
  outer.append(body);
  body.innerHTML = `<h2>🎙 ${h(t('smsTabRecs'))}</h2><div class="sms-buy"><h3>🎙 ${h(t('smsRecUpload'))}</h3>
      <p class="muted small">${h(t('smsRecHint'))}</p>
      <input id="rec-name" placeholder="${h(t('smsRecName'))}"> <input type="file" id="rec-file" accept="audio/*"></div>
    ${data.recs.length ? `<table class="lapsed-table"><tbody>${data.recs.slice().reverse().map((r) => `<tr><td>${h(r.name || r.rec_id)}</td>
      <td class="muted small">${h(String(r.created_at).slice(0, 16))} · ${h(r.source === 'phone' ? '📞' : '⬆')}</td>
      <td>${W ? `<audio controls preload="none" src="${h(W)}/audio/${encodeURIComponent(r.rec_id)}"></audio>` : ''}</td></tr>`).join('')}</tbody></table>` : `<p class="empty">—</p>`}`;
  $('#rec-file', body).onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) { ui.toast(t('smsRecTooBig'), 'error'); return; }
    const dataUrl = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file); });
    try {
      await call('rec_upload', { data: dataUrl, name: $('#rec-name', body).value.trim() || file.name });
      ui.toast(t('smsRecSaved'));
      await loadSms(true);
      renderCalls();
    } catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
  };
}

async function adminTab(body) {
  const c = data.config;
  const fields = [['price_sms', 'smsCfgPriceSms'], ['price_call', 'smsCfgPriceCall'], ['quiet_to', 'smsCfgFrom'], ['quiet_from', 'smsCfgTo'], ['friday_cutoff', 'smsCfgFriday']];
  const users = allUsers();
  body.innerHTML = `<div class="sms-admin">
    <section><h3>💲 ${h(t('smsCfgTitle'))}</h3><div class="mm-grid">${fields.map(([k, l]) => `<label>${h(t(l))}<input data-cfg="${k}" value="${h(c[k] ?? '')}" dir="ltr"></label>`).join('')}</div>
      <label class="mm-l">${h(t('smsCfgBrand'))}<input data-cfg="sms_brand" value="${h(c.sms_brand || 'Khal Ungvar')}" dir="ltr"></label>
      <label class="mm-l">${h(t('smsCfgCallText'))}<textarea data-cfg="call_text" rows="2" dir="ltr">${h(c.call_text || '')}</textarea></label>
      <label class="mm-l">${h(t('smsCfgZmanim'))}<textarea data-cfg="zmanim_text" rows="3" dir="ltr">${h(c.zmanim_text || '')}</textarea></label>
      <button type="button" class="btn primary" id="cfg-save">${h(t('saveBtn'))}</button>
      <button type="button" class="btn" id="cfg-yt">📅 ${h(t('smsCfgYt'))}</button>
      <button type="button" class="btn" id="cfg-tx">📝 ${h(t('csTxTitle'))}</button></section>
    <section><h3>✅ ${h(t('csTfTitle'))}</h3><div id="tf-status" class="muted">…</div></section>
    <section><h3>🔑 ${h(t('csJoinTitle'))}</h3><p class="muted small">${h(t('csJoinHint'))}</p>
      <select id="cfg-join"><option value="">${h(t('csJoinNone'))}</option>${phoneListNames().map((n) => `<option value="${h(n)}"${n === String(c.join_list || '') ? ' selected' : ''}>${h(n)}</option>`).join('')}</select></section>
    <section><h3>📱 ${h(t('csGbTitle'))}</h3><div id="cs-gb-card"></div></section>
    <section><h3>📱 ${h(t('glTitle'))}</h3><div id="gl-card" class="muted">…</div></section>
    <section><h3>📊 ${h(t('smsReport'))}</h3><div id="sms-report" class="muted">…</div></section>
    <section><h3>➕ ${h(t('smsAddCredit'))}</h3>
      <select id="cr-user">${users.map((u) => `<option value="${h(u.email)}">${h(u.name)}</option>`).join('')}</select>
      <input type="number" id="cr-amt" step="0.01" placeholder="$" style="width:90px"> <input id="cr-note" placeholder="${h(t('smsCreditNote'))}">
      <button type="button" class="btn" id="cr-add">${h(t('smsAddCreditBtn'))}</button>
      <table class="lapsed-table small">${users.map((u) => `<tr><td>${h(u.name)}</td><td dir="ltr">${money(data.credits.filter((r) => String(r.email).toLowerCase() === u.email).reduce((s, r) => s + (Number(r.delta) || 0), 0))}</td></tr>`).join('')}</table></section>
  </div>`;
  const vals = () => Object.fromEntries($$('[data-cfg]', body).map((el) => [el.dataset.cfg, el.value.trim()]));
  $('#cfg-save', body).onclick = async () => { try { await call('config_set', { values: vals() }); await loadSms(true); ui.toast(t('saved')); } catch (err) { ui.toast(ui.friendlyError(err), 'error'); } };
  $('#cfg-yt', body).onclick = async () => {
    const { yt, erev } = ytDates();
    try { await call('config_set', { values: { blocked_dates: yt.join(','), erev_dates: erev.join(',') } }); await loadSms(true); ui.toast(t('smsCfgYtDone', { n: yt.length })); } catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
  };
  $('#cfg-tx', body).onclick = () => textsDialog();
  $('#cfg-join', body).onchange = async (e) => { try { await call('config_set', { values: { join_list: e.target.value } }); await loadSms(true); ui.toast(t('saved')); } catch (err) { ui.toast(ui.friendlyError(err), 'error'); } };
  import('./admin.js').then(({ adminCardInto }) => adminCardInto($('#cs-gb-card', body), 'admGabbaim', () => renderCalls())).catch(() => {});
  glCard($('#gl-card', body)).catch((err) => { const el = $('#gl-card', body); if (el) el.textContent = ui.friendlyError(err); });
  // דער אישור פון די Toll-Free נומערן (טעלניקס)
  call('tf_status').then((r) => {
    const TF = { Verified: ['✓', 'ok', 'csTfOk'], Rejected: ['✕', 'warn', 'csTfRej'], 'Waiting For Customer': ['⚠', 'warn', 'csTfFix'] };
    const el = $('#tf-status', body); if (!el) return;
    el.innerHTML = (r.requests || []).length ? (r.requests || []).map((q) => { const [ic, cl, lk] = TF[q.status] || ['⏳', 'muted', 'csTfWait'];
      return `<p class="${cl}">${ic} <b>${h(t(lk))}</b> · <span dir="ltr">${h(q.numbers.join(', '))}</span>${q.reason ? `<br><span class="small">${h(q.reason)}</span>` : ''}</p>`; }).join('')
      + ((r.requests || []).some((q) => q.status === 'Verified') && /^khal ungvar$/i.test(String(data.config.sms_brand || 'Khal Ungvar')) ? `<p class="small">💡 ${h(t('csTfBrand'))}</p>` : '')
      : `<p class="muted">—</p>`;
  }).catch((err) => { const el = $('#tf-status', body); if (el) el.textContent = ui.friendlyError(err); });
  $('#cr-add', body).onclick = async () => {
    const amount = Number($('#cr-amt', body).value);
    if (!amount) return;
    try { await call('credit_add', { email: $('#cr-user', body).value, amount, note: $('#cr-note', body).value }); await loadSms(true); renderCalls(); } catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
  };
  try {
    const [rep, bal] = await Promise.all([call('report'), call('balance').catch((e) => ({ error: e.message }))]);
    const warn = rep.avg_cost && rep.avg_cost >= (Number(c.price_sms) || 0.01) * 0.85;
    $('#sms-report', body).innerHTML = `<p>${h(t('smsRepLine', { m: rep.month, n: rep.messages, sold: money(rep.sold), used: money(rep.used) }))}</p>
      <p>${h(t('smsRepCost'))}: ${Object.entries(rep.cost || {}).map(([k, v]) => `${h(k)} ${money(v)}`).join(' · ')}</p>
      ${rep.avg_cost ? `<p class="${warn ? 'warn' : ''}">${warn ? '⚠ ' : ''}${h(t('smsRepAvg', { a: `${(rep.avg_cost * 100).toFixed(2)}¢`, p: `${((Number(c.price_sms) || 0.01) * 100).toFixed(2)}¢` }))}</p>` : ''}
      <p>Telnyx: ${bal.balance ? `<b>${money(bal.balance.balance)}</b>${Number(bal.balance.balance) < 10 ? ` <span class="warn">⚠ ${h(t('smsLowBalance'))}</span>` : ''}` : h(bal.error || '—')}</p>`;
  } catch (err) { $('#sms-report', body).textContent = ui.friendlyError(err); }
}

// ---------- 📱 קו הגבאים ב-SMS (866-830-0089): מי יכול להשתמש בו, רמה, אישור קבלת הודעות, הודעת פתיחה ----------
const GL_HEAD = ['name', 'phone', 'added_by', 'added_at', 'note', 'level', 'sms', 'consent_by', 'consent_at'];
async function glCard(el) {
  if (!el) return;
  const rows = (await readTabs(['SmsGabbaim'])).SmsGabbaim || [];
  const [hd = [], ...b] = rows;
  const head = hd.length ? hd.map(String) : GL_HEAD;
  const miss = GL_HEAD.filter((k) => !head.includes(k));
  const list = b.map((r, i) => ({ _row: i + 2, ...Object.fromEntries(head.map((k, j) => [k, r[j] ?? ''])) })).filter((o) => String(o.name || o.phone).trim());
  const me = (allUsers().find((u) => u.email === state.email) || {}).name || state.email;
  el.className = '';
  el.innerHTML = `<p class="muted small">${h(t('glHint'))}</p>${miss.length ? `<p class="warn small">⚠ ${h(miss.join(', '))}</p>` : ''}
    <table class="lapsed-table small gl-table"><thead><tr><th>${h(t('glName'))}</th><th>${h(t('glPhone'))}</th><th>${h(t('glLevel'))}</th><th>SMS</th><th>${h(t('glConsent'))}</th><th></th></tr></thead>
    <tbody>${list.map((o) => { const on = String(o.sms) !== 'off'; const ok = on && String(o.consent_at || '').trim();
      return `<tr data-r="${o._row}"><td><input data-f="name" value="${h(o.name)}"></td><td dir="ltr">${h(String(o.phone).split(/[,;/]/).map(fmtPhone).join(', '))}</td>
      <td><select data-f="level"><option value="gabbai">${h(t('glLvGabbai'))}</option><option value="admin"${/admin/.test(String(o.level)) ? ' selected' : ''}>${h(t('glLvAdmin'))}</option></select></td>
      <td><input type="checkbox" data-f="sms"${on ? ' checked' : ''} title="${h(t('glSms'))}"></td>
      <td><label><input type="checkbox" data-f="consent"${String(o.consent_at || '').trim() ? ' checked' : ''}> <span class="muted">${h([o.consent_by, String(o.consent_at || '').slice(0, 10)].filter(Boolean).join(' · '))}</span></label></td>
      <td><button type="button" class="linkish" data-welcome="${h(o.phone)}"${ok ? '' : ' disabled'} title="${h(ok ? '' : t('glNoConsent'))}">📩 ${h(t('glWelcomeBtn'))}</button></td></tr>`; }).join('')}</tbody></table>
    <div class="gl-add"><input id="gl-n" placeholder="${h(t('glName'))}"> <input id="gl-p" placeholder="${h(t('glPhone'))}" dir="ltr" style="width:130px">
      <label><input type="checkbox" id="gl-c"> ${h(t('glConsentAdd'))}</label> <button type="button" class="btn" id="gl-add">➕ ${h(t('glAdd'))}</button></div>
    <p class="muted small">👤 ${h(t('glAdminsNote'))}</p>`;
  const save = async (tr) => {
    const o = list.find((x) => String(x._row) === tr.dataset.r); if (!o) return;
    const v = (f) => $(`[data-f="${f}"]`, tr);
    o.name = v('name').value.trim() || o.name; o.level = v('level').value; o.sms = v('sms').checked ? 'on' : 'off';
    if (v('consent').checked && !String(o.consent_at || '').trim()) { o.consent_by = me; o.consent_at = nowStamp(); }
    if (!v('consent').checked) { o.consent_by = ''; o.consent_at = ''; }
    try { await updateRow('SmsGabbaim', o._row, head.map((k) => o[k] ?? '')); ui.toast(t('saved')); await glCard(el); } catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
  };
  $$('tr[data-r]', el).forEach((tr) => { $$('[data-f]', tr).forEach((f) => { f.onchange = () => save(tr); }); });
  const welcome = async (phone, btn) => {
    if (btn) btn.disabled = true;
    try { const r = await call('gl_welcome', { phone }); ui.toast(r.ok ? t('glWelcomeSent') : String(r.status || 'error'), r.ok ? undefined : 'error'); } catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
    if (btn) btn.disabled = false;
  };
  $$('[data-welcome]', el).forEach((btn) => { btn.onclick = () => { if (confirm(t('glWelcomeQ'))) welcome(btn.dataset.welcome, btn); }; });
  $('#gl-add', el).onclick = async () => {
    const name = $('#gl-n', el).value.trim(); const d = last10($('#gl-p', el).value);
    if (!name || !d) { ui.toast(t('glNeed'), 'error'); return; }
    if (list.some((o) => String(o.phone).split(/[,;/]/).map(last10).includes(d))) { ui.toast(t('glExists'), 'error'); return; }
    const c = $('#gl-c', el).checked;
    const row = { name, phone: fmtPhone(d), added_by: me, added_at: nowStamp(), note: 'נוסף באתר', level: 'gabbai', sms: 'on', consent_by: c ? me : '', consent_at: c ? nowStamp() : '' };
    try {
      await appendRows('SmsGabbaim', [(hd.length ? head : GL_HEAD).map((k) => row[k] ?? '')]);
      ui.toast(t('saved'));
      if (c && confirm(t('glWelcomeQ'))) await welcome(d);
      await glCard(el);
    } catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
  };
}

// ---------- אינעם כרטיס: "מאשר SMS" ----------
/** שורת SMS בכרטיס: לכל טלפון שיש לו מספר — האם מותר לשלוח אליו */
export function smsCardHtml(c) {
  if (!smsOn()) return '';
  const p = phonesOf(c);
  const seen = new Set();
  const rows = PH_FIELDS.map((k) => [k, last10(p[k])]).filter(([, d]) => d && !seen.has(d) && seen.add(d));
  if (!rows.length) return '';
  const line = ([k, d]) => {
    const o = data?.opt.get(d);
    const label = !data ? '…' : !o ? t('smsCardNone') : String(o.status) === 'out' ? t('smsCardOut') : `${t('smsCardIn')} · ${t((SOURCES.find(([x]) => x === o.source) || [, 'smsSrcOther'])[1])}`;
    return `<span class="sms-ph"><span dir="ltr" class="muted">${h(fmtPhone(d))}</span> <span class="${o && String(o.status) === 'in' ? 'ok' : o ? 'warn' : 'muted'}">${h(label)}</span>${data && (!o || String(o.status) !== 'out') ? ` <button type="button" class="linkish small" data-smsk="${k}">${h(t(o && String(o.status) === 'in' ? 'smsCardRemove' : 'smsCardAdd'))}</button>` : ''}</span>`;
  };
  return `<p class="sms-card small" id="sms-card-line">📱 SMS: ${rows.map(line).join(' · ')}</p>`;
}
export function wireSmsCard(c) {
  if (!smsOn()) return;
  const refresh = () => { const el = $('#sms-card-line'); if (el) { el.outerHTML = smsCardHtml(c); wireSmsCard(c); } };
  if (!data) { loadSms().then(refresh).catch(() => {}); return; }
  $$('#sms-card-line [data-smsk]').forEach((btn) => btn.addEventListener('click', async () => {
    const p = phonesOf(c); const ph = p[btn.dataset.smsk];
    const o = data.opt.get(last10(ph));
    try {
      if (o && String(o.status) === 'in') await setConsent([{ phone: ph, contact_id: c.contact_id, name: nm(c) }], 'none', 'removed');
      else {
        const dlg = dialog(`<h3>📱 ${h(t('smsCardAdd'))} <span dir="ltr">${h(fmtPhone(ph))}</span></h3><label>${h(t('smsSource'))} <select id="sc-src">${SOURCES.filter(([k]) => k !== 'join').map(([k, l]) => `<option value="${k}">${h(t(l))}</option>`).join('')}</select></label>
          <div class="dialog-actions"><button type="button" class="btn primary" id="sc-ok">${h(t('saveBtn'))}</button><button type="button" class="btn" data-x>${h(t('cancel'))}</button></div>`);
        await new Promise((res) => { $('#sc-ok', dlg).onclick = async () => { const src = $('#sc-src', dlg).value; dlg.close(); await setConsent([{ phone: ph, contact_id: c.contact_id, name: nm(c) }], 'in', src); res(); }; dlg.addEventListener('close', res); });
      }
      refresh();
    } catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
  }));
}
