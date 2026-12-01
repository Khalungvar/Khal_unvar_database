// 🎛 מסוף הקמפיין — אותו מבנה בכל קמפיין (שנתי או חד-פעמי):
//   8 כפתורי שימוש: אתר ציבורי · קו טלפון · מסוף תרומות · תצוגת התורמים · קבלות · מייל לרשימה · רשימת התפוצה · סיכום עדכני
//   + ⚙ עריכת הקמפיין: כפתור לכל חלק, וכל חלק מוגדר ידנית לקמפיין הזה.
// ההגדרות נשמרות בלשונית CampaignSettings (campx.js). דף האתר — WebCampaigns (webcamp.js). רשימת התפוצה — CampaignInvites.
import { state } from './data.js';
import { escapeHtml as h, isTrue } from './util.js';
import { money, donationRow, openDonationForm, openBulk, exportDonations, donorName } from './donations.js';
import { openReceipts } from './receipts.js';
import { campaignOrg } from './scope.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const cx = () => import('./campx.js');
const wc = () => import('./webcamp.js');
const SITE = 'https://ungvar.org/';

// ---------- עזרים ----------
export const viaPhone = (d) => d.created_by === 'phone line';
export const viaWeb = (d) => d.created_by === 'ungvar.org';
const sumOf = (l) => l.reduce((x, d) => x + Number(d.amount_usd || 0), 0);
const dKey = (d) => (d.contact_id ? `c:${d.contact_id}` : `n:${String(d.donor_name || '').trim()}`);
const contactById = (id) => state.contacts.find((x) => String(x.contact_id) === String(id));
const emailOfId = (id) => { const p = state.phones.get(String(id)) || {}; const e = String(p.email_1 || p.email_2 || '').trim(); return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) ? e : ''; };
const AUTO_MODES = [['', 'לפי ההגדרה הכללית'], ['off', '⏸ כבוי — לא לשלוח'], ['test', '🧪 בדיקה — הכל ל-office@'], ['live', '✅ לתורמים עצמם']];
const autoLabel = (m) => (AUTO_MODES.find((x) => x[0] === (m || '')) || AUTO_MODES[0])[1];
export const DISPLAY_DEF = { names: true, amounts: true, anon: 'label', goal: true, count: true, theme: 'dark', lang: 'he', headline: '' };
const displayOf = (S) => ({ ...DISPLAY_DEF, ...(S?.display || {}) });
const copy = async (txt, ui) => { try { await navigator.clipboard.writeText(txt); ui.toast('✓ הועתק'); } catch { prompt('העתק:', txt); } };

/** 🔗 הקישור הקבוע למסוף הגבאי (לטאבלט) — עם שפה */
async function termLink(c, ctx) {
  const m = await import('./terminal.js');
  const L = [['', 'רגיל (כמו שנבחר בטאבלט)'], ['he', 'עברית'], ['yi', 'אידיש'], ['en', 'English']];
  const dlg = panel(`🔗 קישור למסוף הגבאי — ${h(c.name)}`, `<p class="muted small">הקישור פותח רק את המסוף של הקמפיין הזה (בלי שאר האתר). בפעם הראשונה בטאבלט — כניסה עם Google, ואחר כך ישר למסוף.</p>
    ${L.map(([k, n]) => `<div class="dk-link-row"><b>${h(n)}</b><input class="dk-link" dir="ltr" readonly value="${h(m.terminalUrl(c.name, k))}">
      <button type="button" class="btn" data-copy="${h(k)}">📋 העתקה</button><a class="btn" target="_blank" rel="noopener" href="${h(m.terminalUrl(c.name, k))}">↗ פתיחה</a></div>`).join('')}`);
  dlg.addEventListener('click', (e) => { const b = e.target.closest('[data-copy]'); if (b) copy(m.terminalUrl(c.name, b.dataset.copy), ctx.ui); });
  dlg.addEventListener('focusin', (e) => { if (e.target.matches('.dk-link')) e.target.select(); });
}

/** חלון אחיד לכל חלק */
function panel(title, body, { wide = false } = {}) {
  const dlg = document.createElement('dialog');
  dlg.className = `sheet lx-dlg dk-dlg${wide ? ' wide' : ''}`;
  dlg.dir = 'rtl';
  dlg.innerHTML = `<button type="button" class="x-close" data-x aria-label="סגירה">✕</button><h3>${title}</h3><div class="dk-body">${body}</div>
    <div class="dialog-actions"><button type="button" class="btn" data-x>סגירה</button></div>`;
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  $$('[data-x]', dlg).forEach((b) => { b.onclick = () => dlg.close(); });
  dlg.showModal();
  return dlg;
}
const listHtml = (l) => (l.length ? `<div class="list dk-list">${l.map((d) => donationRow(d)).join('')}</div>` : '<p class="muted">אין עדיין תרומות.</p>');
function wireRows(dlg) {
  dlg.addEventListener('click', (e) => {
    const r = e.target.closest('.don-row');
    if (!r) return;
    dlg.close();
    openDonationForm(state.donations.find((d) => String(d.donation_id) === r.dataset.id));
  });
}

// ---------- המסוף בדף הקמפיין ----------
const PARTS = [
  ['site', '🌐', 'אתר ציבורי'], ['phone', '📞', 'קו טלפון'], ['terminal', '💳', 'מסוף תרומות'], ['display', '📺', 'תצוגת התורמים'],
  ['receipts', '🧾', 'קבלות'], ['mail', '📧', 'מייל לרשימה'], ['list', '👥', 'רשימת התפוצה'], ['summary', '📊', 'סיכום עדכני'],
];

/** ctx = { ui, prevYear, lapsed(), editGeneral() } */
export function deskHtml() {
  return `<div class="dk-head"><h3>🎛 מסוף הקמפיין</h3><span class="spacer"></span>
      <button type="button" class="btn" data-dk-term>💳 מסוף גבאי</button>
      <button type="button" class="btn" data-dk-tlink>🔗 קישור למסוף</button>
      <button type="button" class="btn primary" data-dk-edit>⚙ עריכת הקמפיין</button></div>
    <div class="dk-grid">${PARTS.map(([k, ico, name]) => `<button type="button" class="dk-btn" data-dk="${k}">
      <span class="dk-ico">${ico}</span><b>${h(name)}</b><span class="dk-sub muted small" data-dk-sub="${k}">…</span></button>`).join('')}</div>`;
}

export function wireDesk(box, c, ctx) {
  const { ui } = ctx;
  const err = (e) => ui.toast(ui.friendlyError(e), 'error');
  const D = { S: null, W: null, inv: null };
  const subs = () => {
    const set = (k, v) => { const el = $(`[data-dk-sub="${k}"]`, box); if (el) el.innerHTML = v; };
    const ph = c.list.filter(viaPhone); const wb = c.list.filter(viaWeb);
    const manual = c.list.filter((d) => !viaPhone(d) && !viaWeb(d));
    set('site', !D.W ? '…' : D.W.slug ? `${D.W.active ? '🟢 פעיל' : '⏸ כבוי'} · ${wb.length ? money(sumOf(wb)) : 'אין תרומות'}` : 'אין דף עדיין');
    set('phone', !D.S ? '…' : D.S.phone_line ? `<span dir="ltr">${h(D.S.phone_line)}</span> · ${money(sumOf(ph))}` : 'אין קו');
    set('terminal', `${manual.length} נרשמו ידנית · ${money(sumOf(manual))}`);
    set('display', !D.W ? '…' : D.W.slug ? '3 מסכים: ביהמ"ד · אתר · טלפון' : 'צריך קודם דף באתר');
    set('receipts', !D.S ? '…' : `${h(autoLabel(D.S.auto_mode))}`);
    set('mail', D.inv ? `${D.inv.filter((r) => r.contact_id && emailOfId(r.contact_id)).length} עם אימייל ברשימה` : '…');
    set('list', D.inv ? `${D.inv.length} ברשימה` : '…');
    set('summary', `${money(c.total)} · ${c.donors} תורמים`);
  };
  const load = () => Promise.all([
    cx().then(async (m) => { await m.loadSettings(true); D.S = m.settingsOf(c); D.inv = await m.invitesOf(c.name).catch(() => []); }),
    wc().then(async (m) => { D.W = (await m.webInfo(c.name)) || {}; }),
  ]).then(subs).catch(err);
  subs();
  load();
  const after = () => { load(); ui.refreshAll?.(); };
  box.onclick = (e) => {
    if (e.target.closest('[data-dk-edit]')) { openEdit(c, { ...ctx, D, after }); return; }
    if (e.target.closest('[data-dk-term]')) { openTerm(c, ctx); return; }
    if (e.target.closest('[data-dk-tlink]')) { termLink(c, ctx); return; }
    const b = e.target.closest('[data-dk]');
    if (!b) return;
    const k = b.dataset.dk;
    const go = { site: useSite, phone: usePhone, terminal: useTerminal, display: useDisplay, receipts: useReceipts, mail: useMail, list: useList, summary: useSummary }[k];
    if (go) Promise.resolve(go(c, { ...ctx, D, after })).catch(err);
  };
}

// ---------- 1. אתר ציבורי ----------
async function useSite(c, ctx) {
  const W = ctx.D.W || {};
  const wb = c.list.filter(viaWeb);
  const url = W.slug ? `${SITE}campaign.html?c=${encodeURIComponent(W.slug)}` : '';
  const dlg = panel('🌐 אתר ציבורי', W.slug ? `
      <p><a href="${h(url)}" target="_blank" rel="noopener" dir="ltr" class="dk-link">${h(url.replace('https://', ''))}</a></p>
      <p>${W.active ? '<span class="badge ok">🟢 הדף פעיל — כל אחד יכול לתרום</span>' : '<span class="badge muted">⏸ הדף כבוי — רק תצוגה מקדימה</span>'}</p>
      <p class="dk-acts"><a class="btn" href="${h(W.active ? url : `${url}&preview=1`)}" target="_blank" rel="noopener">${W.active ? '↗ פתיחת הדף' : '↗ תצוגה מקדימה'}</a>
        <button type="button" class="btn" data-copy>📋 העתקת הקישור</button>
        <button type="button" class="btn" data-edit>⚙ עריכת הדף</button></p>
      <h4>תרומות מהאתר: ${wb.length} · ${money(sumOf(wb))}</h4>${listHtml(wb)}`
    : `<p class="muted">לקמפיין הזה עוד אין דף באתר.</p><p><button type="button" class="btn primary" data-edit>+ יצירת דף לקמפיין</button></p>`, { wide: true });
  wireRows(dlg);
  $('[data-copy]', dlg)?.addEventListener('click', () => copy(url, ctx.ui));
  $('[data-edit]', dlg).onclick = () => { dlg.close(); editSite(c, ctx); };
}
const editSite = (c, ctx) => wc().then((m) => m.openWebCampaign(c, (x) => { ctx.ui.toast(x); ctx.after(); }));

// ---------- 2. קו טלפון ----------
function usePhone(c, ctx) {
  const S = ctx.D.S || {};
  const ph = c.list.filter(viaPhone);
  const dlg = panel('📞 קו טלפון', `${S.phone_line ? `<p class="dk-big" dir="ltr">${h(S.phone_line)}</p>
      <p class="muted small">מי שמתקשר תורם בכרטיס אשראי; התרומה נרשמת כאן לבד, והקבלה יוצאת לפי הגדרות "קבלות".</p>`
      : '<p class="muted">לקמפיין הזה עוד לא הוגדר קו טלפון.</p>'}
    <p class="dk-acts"><button type="button" class="btn" data-edit>⚙ הגדרת הקו</button></p>
    <h4>תרומות מהקו: ${ph.length} · ${money(sumOf(ph))}</h4>${listHtml(ph)}`, { wide: true });
  wireRows(dlg);
  $('[data-edit]', dlg).onclick = () => { dlg.close(); editPhone(c, ctx); };
}
function editPhone(c, ctx) {
  const S = ctx.D.S || {};
  const dlg = panel('⚙ קו טלפון — הגדרות', `<form class="dk-form">
      <label>מספר הקו של הקמפיין<input name="phone_line" dir="ltr" placeholder="(845) 609-0400" value="${h(S.phone_line || '')}"></label>
      <p class="muted small">המספר מוצג במסוף, בתצוגת התורמים ובסיכום. כל קמפיין — מספר משלו (קונים מספר חדש ב-Twilio, ומכניסים אותו כאן).</p>
      <p class="muted small">⏳ בשלב הבא: הקו יזהה לבד לאיזה קמפיין התקשרו לפי המספר, והמספר יופיע גם בדף האתר.</p>
      <p class="dk-acts"><button type="submit" class="btn primary">שמירה</button></p></form>`);
  $('form', dlg).onsubmit = async (e) => {
    e.preventDefault();
    try { const m = await cx(); await m.patchSettings(c, { phone_line: e.target.phone_line.value.trim() }); ctx.ui.toast('✓ נשמר'); dlg.close(); ctx.after(); } catch (x) { ctx.ui.toast(ctx.ui.friendlyError(x), 'error'); }
  };
}

// ---------- 3. מסוף תרומות ----------
function useTerminal(c, ctx) {
  const S = ctx.D.S || {};
  const manual = c.list.filter((d) => !viaPhone(d) && !viaWeb(d));
  const dlg = panel('💳 מסוף תרומות', `<div class="dk-grid small">
      <button type="button" class="dk-btn" data-t="term"><span class="dk-ico">🖥</span><b>מסוף הגבאי</b><span class="muted small">תרומות · קבלות · הבטחות · מי עוד לא תרם — מסך מלא</span></button>
      <button type="button" class="dk-btn" data-t="link"><span class="dk-ico">📋</span><b>קישור לטאבלט</b><span class="muted small">נפתח ישר במסוף, בלי שאר האתר</span></button>
      <button type="button" class="dk-btn" data-t="one"><span class="dk-ico">➕</span><b>תרומה אחת</b><span class="muted small">מזומן · צ'ק · התחייבות</span></button>
      <button type="button" class="dk-btn" data-t="bulk"><span class="dk-ico">📝</span><b>הרבה בבת אחת</b><span class="muted small">טבלה מהירה</span></button>
      <button type="button" class="dk-btn" disabled><span class="dk-ico">💳</span><b>סליקת אשראי</b><span class="muted small">⏳ ייבנה בהמשך</span></button></div>
    ${S.methods?.length ? `<p class="muted small">אמצעי תשלום בקמפיין: ${S.methods.map(h).join(' · ')}</p>` : ''}
    <h4>נרשמו ידנית: ${manual.length} · ${money(sumOf(manual))}</h4>${listHtml(manual)}`, { wide: true });
  wireRows(dlg);
  dlg.addEventListener('click', (e) => {
    const b = e.target.closest('[data-t]');
    if (!b) return;
    if (b.dataset.t === 'link') { import('./terminal.js').then((m) => copy(m.terminalUrl(c.name), ctx.ui)); return; }
    dlg.close();
    if (b.dataset.t === 'term') openTerm(c, ctx);
    else if (b.dataset.t === 'one') openDonationForm({ campaign: c.name });
    else if (b.dataset.t === 'bulk') openBulk({ campaign: c.name });
  });
}
const openTerm = (c, ctx) => import('./terminal.js').then((m) => m.openTerminal(c, { ui: ctx.ui })).catch((x) => ctx.ui.toast(ctx.ui.friendlyError(x), 'error'));

// ---------- 4. תצוגת התורמים ----------
export function displayUrl(slug, D, mode) {
  const p = new URLSearchParams({ c: slug, m: mode, n: D.names ? '1' : '0', a: D.amounts ? '1' : '0', an: D.anon, g: D.goal ? '1' : '0', k: D.count ? '1' : '0', t: D.theme, l: D.lang });
  if (D.headline) p.set('h', D.headline);
  return `${SITE}campaign-screen.html?${p}`;
}
function useDisplay(c, ctx) {
  const W = ctx.D.W || {};
  const D = displayOf(ctx.D.S);
  if (!W.slug) {
    const dlg = panel('📺 תצוגת התורמים', '<p class="muted">התצוגה עובדת דרך דף הקמפיין באתר — צריך קודם ליצור דף (כפתור "אתר ציבורי").</p><p><button type="button" class="btn primary" data-site>🌐 יצירת דף</button></p>');
    $('[data-site]', dlg).onclick = () => { dlg.close(); editSite(c, ctx); };
    return;
  }
  const MODES = [['screen', '🖥', 'מסך בבית המדרש', 'מסך מלא, אותיות גדולות, מתעדכן לבד כל חצי דקה'], ['web', '🌐', 'דף ציבורי', 'כל אחד יכול לפתוח — לשלוח בקישור'], ['phone', '📱', 'טלפון הגבאי', 'רשימה קומפקטית למסך קטן']];
  const big = `${SITE}donor-screen.html?c=${encodeURIComponent(W.slug)}`;
  const dlg = panel('📺 תצוגת התורמים', `<div class="dk-row"><span class="dk-ico">🎛</span><div><b>מסך התורמים המעוצב (בית המדרש)</b><div class="muted small">משבצות לפי סוגים, הקדשות, מתעדכן לבד כל 10 שניות · לחיצה כפולה = מסך מלא</div></div><span class="spacer"></span>
      <button type="button" class="btn small-btn primary" data-design>✏ עיצוב</button><a class="btn small-btn" href="${h(big)}" target="_blank" rel="noopener">↗ פתיחה</a><button type="button" class="btn small-btn" data-copy="${h(big)}">📋 קישור</button></div>
    ${MODES.map(([m, ico, name, sub]) => {
    const u = displayUrl(W.slug, D, m);
    return `<div class="dk-row"><span class="dk-ico">${ico}</span><div><b>${h(name)}</b><div class="muted small">${h(sub)}</div></div><span class="spacer"></span>
      <a class="btn small-btn" href="${h(u)}" target="_blank" rel="noopener">↗ פתיחה</a><button type="button" class="btn small-btn" data-copy="${h(u)}">📋 קישור</button></div>`;
  }).join('')}
    <p class="muted small">מה מוצג: ${[D.names ? 'שמות' : '', D.amounts ? 'סכומים' : '', D.goal ? 'מד יעד' : '', D.count ? 'מספר תורמים' : ''].filter(Boolean).join(' · ') || 'רק הסכום הכולל'} · אנונימיים: ${D.anon === 'hide' ? 'לא מוצגים' : 'מוצגים כ"תורם אנונימי"'}</p>
    <p class="dk-acts"><button type="button" class="btn" data-edit>⚙ מה מוצג בתצוגה</button></p>`);
  $$('[data-copy]', dlg).forEach((b) => { b.onclick = () => copy(b.dataset.copy, ctx.ui); });
  $('[data-edit]', dlg).onclick = () => { dlg.close(); editDisplay(c, ctx); };
  $('[data-design]', dlg).onclick = async () => { dlg.close(); try { (await import('./screenedit.js')).openScreenEditor(c, ctx, W.slug); } catch (x) { ctx.ui.toast(String(x.message || x), 'error'); } };
}
function editDisplay(c, ctx) {
  const D = displayOf(ctx.D.S);
  const chk = (n, lab) => `<label class="wc-chk"><input type="checkbox" name="${n}"${D[n] ? ' checked' : ''}> ${h(lab)}</label>`;
  const dlg = panel('⚙ תצוגת התורמים — הגדרות', `<form class="dk-form">
      ${chk('names', 'להציג שמות תורמים')}${chk('amounts', 'להציג סכום ליד כל תורם')}${chk('goal', 'מד התקדמות ליעד')}${chk('count', 'מספר התורמים')}
      <label>תורם שביקש להיות אנונימי<select name="anon"><option value="label"${D.anon === 'label' ? ' selected' : ''}>מופיע כ"תורם אנונימי"</option><option value="hide"${D.anon === 'hide' ? ' selected' : ''}>לא מופיע בכלל</option></select></label>
      <label>צבעים<select name="theme"><option value="dark"${D.theme === 'dark' ? ' selected' : ''}>כהה (מתאים למסך)</option><option value="light"${D.theme === 'light' ? ' selected' : ''}>בהיר</option></select></label>
      <label>שפה<select name="lang"><option value="he"${D.lang === 'he' ? ' selected' : ''}>עברית</option><option value="yi"${D.lang === 'yi' ? ' selected' : ''}>אידיש</option><option value="en"${D.lang === 'en' ? ' selected' : ''}>English</option></select></label>
      <label>כותרת (ריק = שם הקמפיין מהדף)<input name="headline" dir="auto" value="${h(D.headline)}"></label>
      <p class="muted small">שימו לב: אם בדף האתר נבחר "תורמים אחרונים: לא להציג" — גם בתצוגה לא יופיעו שמות; "רק שמות" — לא יופיעו סכומים.</p>
      <p class="dk-acts"><button type="submit" class="btn primary">שמירה</button></p></form>`);
  $('form', dlg).onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const display = { names: f.names.checked, amounts: f.amounts.checked, goal: f.goal.checked, count: f.count.checked, anon: f.anon.value, theme: f.theme.value, lang: f.lang.value, headline: f.headline.value.trim() };
    try { const m = await cx(); await m.patchSettings(c, { display }); ctx.ui.toast('✓ נשמר'); dlg.close(); ctx.after(); } catch (x) { ctx.ui.toast(ctx.ui.friendlyError(x), 'error'); }
  };
}

// ---------- 5. קבלות ----------
function useReceipts(c, ctx) {
  const S = ctx.D.S || {};
  const ltr = S.receipt_letter ? (state.mailTemplates.find((x) => String(x.template_id) === String(S.receipt_letter))?.name || `#${S.receipt_letter}`) : '';
  const dlg = panel('🧾 קבלות', `<p class="dk-acts"><button type="button" class="btn primary" data-issue>🧾 הפקת קבלות לקמפיין</button></p>
    <h4>📧 קבלות אוטומטיות במייל (תרומות מהקו ומהאתר)</h4>
    <label>מצב השליחה בקמפיין הזה<select data-mode>${AUTO_MODES.map(([v, l]) => `<option value="${v}"${String(S.auto_mode || '') === v ? ' selected' : ''}>${h(l)}</option>`).join('')}</select></label>
    <ul class="dk-facts"><li>📄 מכתב מצורף: <b>${h(ltr || '— קבלה בלבד —')}</b></li>
      <li>שורת "For" בקבלה: <b>${h(S.receipt_for || c.name)}</b></li>
      <li>נוסח במייל: <b>${h(S.mail_text || '— הנוסח הרגיל —')}</b></li></ul>
    <p class="dk-acts"><button type="button" class="btn" data-edit>⚙ מכתב, "For" ונוסח</button></p>`);
  $('[data-issue]', dlg).onclick = () => { dlg.close(); openReceipts({ kind: 'campaign', campaign: c.name }); };
  $('[data-edit]', dlg).onclick = () => { dlg.close(); editPart(c, ctx, 'receipt'); };
  $('[data-mode]', dlg).onchange = async (e) => {
    const v = e.target.value;
    if (v === 'live' && !confirm(`מעכשיו הקבלות של "${c.name}" יישלחו לתורמים עצמם. להמשיך?`)) { e.target.value = S.auto_mode || ''; return; }
    try { const m = await cx(); await m.patchSettings(c, { auto_mode: v }); ctx.ui.toast('✓ נשמר'); ctx.after(); } catch (x) { ctx.ui.toast(ctx.ui.friendlyError(x), 'error'); }
  };
}

// ---------- 6. מייל לרשימת התפוצה ----------
async function useMail(c, ctx) {
  const S = ctx.D.S || {};
  const inv = ctx.D.inv || [];
  const gave = new Set(c.list.map(dKey));
  const lapsedIds = new Set((ctx.lapsed?.() || []).map((x) => String(x.contact_id || '')).filter(Boolean));
  const fromInv = (pred) => inv.filter((r) => r.contact_id && pred(r)).map((r) => contactById(r.contact_id)).filter(Boolean);
  const donors = [...new Set(c.list.filter((d) => d.contact_id).map((d) => String(d.contact_id)))].map(contactById).filter(Boolean);
  const AUD = [
    ['all', 'כל רשימת התפוצה', fromInv(() => true)],
    ['notyet', 'רק מי שעוד לא תרם', fromInv((r) => !gave.has(`c:${r.contact_id}`))],
    ['donors', 'רק מי שתרם (למשל: תודה)', donors],
    ['lapsed', 'תרם בשנה שעברה ועוד לא השנה', [...lapsedIds].map(contactById).filter(Boolean)],
  ];
  const cnt = (l) => l.filter((x) => emailOfId(x.contact_id)).length;
  const dlg = panel('📧 מייל לרשימת התפוצה', `<p class="muted small">בוחרים למי לשלוח, ואז נפתח חלון המייל הרגיל עם הנוסח של הקמפיין — אפשר לשנות לפני השליחה.</p>
    <div class="dk-aud">${AUD.map(([k, lab, l], i) => `<label class="dk-row"><input type="radio" name="aud" value="${k}"${i === 0 ? ' checked' : ''}${cnt(l) ? '' : ' disabled'}>
      <b>${h(lab)}</b><span class="spacer"></span><span class="muted small">${cnt(l)} עם אימייל · ${l.length} סה"כ</span></label>`).join('')}</div>
    ${!inv.length ? '<p class="warn-text small">⚠ רשימת התפוצה של הקמפיין ריקה — אפשר למלא אותה בכפתור "רשימת התפוצה".</p>' : ''}
    <p class="dk-acts"><button type="button" class="btn primary" data-go>המשך לכתיבת המייל ←</button> <button type="button" class="btn" data-edit>⚙ נוסח ברירת המחדל</button></p>`);
  $('[data-edit]', dlg).onclick = () => { dlg.close(); editMail(c, ctx); };
  $('[data-go]', dlg).onclick = async () => {
    const k = $('[name="aud"]:checked', dlg)?.value;
    const a = AUD.find((x) => x[0] === k);
    if (!a || !cnt(a[2])) { ctx.ui.toast('אין למי לשלוח', 'error'); return; }
    dlg.close();
    const { openCompose } = await import('./mail.js');
    openCompose({ contacts: a[2], title: `${c.name} — ${a[1]}`, subject: S.blast_subject || c.name, body: S.blast_body || '', org: campaignOrg(c.name) || c.org || undefined });
  };
}
function editMail(c, ctx) {
  const S = ctx.D.S || {};
  const dlg = panel('⚙ מייל לרשימה — נוסח ברירת המחדל', `<form class="dk-form">
      <label>נושא<input name="blast_subject" dir="auto" value="${h(S.blast_subject || c.name)}"></label>
      <label>תוכן המייל<textarea name="blast_body" rows="9" dir="auto">${h(S.blast_body || '')}</textarea></label>
      <p class="muted small">אפשר להכניס את הקישור לדף הקמפיין ואת מספר הקו. בכל שליחה אפשר עדיין לשנות.</p>
      <p class="dk-acts"><button type="submit" class="btn primary">שמירה</button></p></form>`);
  $('form', dlg).onsubmit = async (e) => {
    e.preventDefault();
    try { const m = await cx(); await m.patchSettings(c, { blast_subject: e.target.blast_subject.value.trim(), blast_body: e.target.blast_body.value }); ctx.ui.toast('✓ נשמר'); dlg.close(); ctx.after(); } catch (x) { ctx.ui.toast(ctx.ui.friendlyError(x), 'error'); }
  };
}

// ---------- 7. רשימת התפוצה ----------
const useList = (c, ctx) => cx().then((m) => m.openInvites(c, { toast: (x) => ctx.ui.toast(x), openCard: ctx.ui.openCard })).then(() => ctx.after());

// ---------- 8. סיכום עדכני ----------
function summaryData(c, ctx) {
  const l = c.list;
  const paid = l.filter((d) => isTrue(d.is_paid));
  const src = [['📞 קו טלפון', l.filter(viaPhone)], ['🌐 אתר', l.filter(viaWeb)], ['✍ נרשם ידנית', l.filter((d) => !viaPhone(d) && !viaWeb(d))]];
  const byM = new Map();
  l.forEach((d) => { const k = d.payment_method || '—'; byM.set(k, (byM.get(k) || 0) + Number(d.amount_usd || 0)); });
  const byDay = new Map();
  l.forEach((d) => { const k = String(d.date || d.created_at || '').slice(0, 10) || '—'; const o = byDay.get(k) || { n: 0, s: 0 }; o.n += 1; o.s += Number(d.amount_usd || 0); byDay.set(k, o); });
  const byDonor = new Map();
  l.forEach((d) => { const k = dKey(d); const o = byDonor.get(k) || { name: donorName(d), s: 0 }; o.s += Number(d.amount_usd || 0); byDonor.set(k, o); });
  const top = [...byDonor.values()].sort((a, b) => b.s - a.s).slice(0, Number(ctx.D.S?.summary_top) || 10);
  const inv = ctx.D.inv || [];
  const gave = new Set(l.map(dKey));
  const invGave = inv.filter((r) => gave.has(r.contact_id ? `c:${r.contact_id}` : `n:${String(r.name || '').trim()}`)).length;
  return { l, paid, src, byM, byDay, top, inv, invGave, prev: ctx.prevYear };
}
function summaryHtml(c, ctx, s) {
  const pct = c.goal ? Math.round((c.total / c.goal) * 100) : 0;
  const row = (a, b) => `<tr><td>${a}</td><td class="num">${b}</td></tr>`;
  const avg = s.l.length ? c.total / s.l.length : 0;
  return `<div class="dk-sum">
    <p class="muted small">נכון ל-${h(new Date().toLocaleString('he-IL'))} · ${h(campaignOrg(c.name) || c.org || '')}</p>
    <table class="dk-t"><tbody>
      ${row('סה"כ נתרם', `<b>${money(c.total)}</b>`)}
      ${c.goal ? row('יעד', `${money(c.goal)} · ${pct}%`) : ''}
      ${row('תורמים', c.donors)}${row('מספר תרומות', s.l.length)}${row('ממוצע לתרומה', money(avg))}
      ${row('שולם', money(sumOf(s.paid)))}${row('עוד לא שולם', money(c.total - sumOf(s.paid)))}
      ${s.prev ? row(`שנה שעברה (${h(s.prev.year)}) — סה"כ`, money(s.prev.total)) : ''}
      ${s.inv.length ? row('רשימת התפוצה', `${s.inv.length} · תרמו ${s.invGave} · עוד לא ${s.inv.length - s.invGave}`) : ''}
    </tbody></table>
    <h4>לפי מקור</h4><table class="dk-t"><tbody>${s.src.map(([n, l]) => row(n, `${l.length} · ${money(sumOf(l))}`)).join('')}</tbody></table>
    <h4>לפי אופן תשלום</h4><table class="dk-t"><tbody>${[...s.byM.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => row(h(k), money(v))).join('')}</tbody></table>
    <h4>${s.top.length} התורמים הגדולים</h4><table class="dk-t"><tbody>${s.top.map((x, i) => row(`${i + 1}. ${h(x.name)}`, money(x.s))).join('')}</tbody></table>
    <h4>לפי יום</h4><table class="dk-t"><tbody>${[...s.byDay.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([k, o]) => row(`<span dir="ltr">${h(k)}</span>`, `${o.n} · ${money(o.s)}`)).join('')}</tbody></table>
  </div>`;
}
function useSummary(c, ctx) {
  const s = summaryData(c, ctx);
  const html = summaryHtml(c, ctx, s);
  const dlg = panel(`📊 סיכום עדכני — ${h(c.name)}`, `${html}
    <p class="dk-acts"><button type="button" class="btn primary" data-print>🖨 הדפסה / שמירה כ-PDF</button>
      <button type="button" class="btn" data-xl>Excel של כל התרומות</button></p>`, { wide: true });
  $('[data-xl]', dlg).onclick = () => exportDonations(c.name, s.l);
  $('[data-print]', dlg).onclick = () => {
    const w = window.open('', '_blank');
    if (!w) { ctx.ui.toast('הדפדפן חסם חלון חדש — אפשר חלונות קופצים לאתר', 'error'); return; }
    w.document.write(`<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><title>סיכום — ${h(c.name)}</title>
      <style>body{font:14px/1.5 Arial,sans-serif;margin:24px;color:#222}h1{font-size:22px;margin:0 0 4px}h4{margin:18px 0 6px;font-size:15px;border-bottom:1px solid #c9a23f}
      table{border-collapse:collapse;width:100%;max-width:640px}td{padding:4px 8px;border-bottom:1px solid #eee}td.num{text-align:left;white-space:nowrap}.muted{color:#777}</style></head>
      <body><h1>📊 ${h(c.name)}</h1>${html}<script>window.onload=()=>{window.print();}<\/script></body></html>`);
    w.document.close();
  };
}

// ---------- ⚙ עריכת הקמפיין: כפתור לכל חלק ----------
const EDIT = [
  ['general', '📋', 'כללי', 'שם, מוסד, יעד, תאריכים, ישות וסליקה'],
  ['site', '🌐', 'אתר ציבורי', 'טקסטים, תמונה, סכומים, חבילות, פעיל/כבוי'],
  ['phone', '📞', 'קו טלפון', 'מספר הקו של הקמפיין'],
  ['terminal', '💳', 'מסוף תרומות', 'אמצעי תשלום, גבאים אחראים, התראות'],
  ['display', '📺', 'תצוגת התורמים', 'מה מוצג, אנונימיים, מד יעד, צבעים, שפה'],
  ['receipts', '🧾', 'קבלות', 'מצב שליחה, מכתב מצורף, "For", נוסח המייל'],
  ['mail', '📧', 'מייל לרשימה', 'נושא ותוכן ברירת מחדל'],
  ['list', '👥', 'רשימת התפוצה', 'דרגות, סכומים מוצעים, כמה שנים אחורה'],
  ['summary', '📊', 'סיכום', 'כמה תורמים גדולים להציג'],
];
export function openEdit(c, ctx) {
  const dlg = panel(`⚙ עריכת הקמפיין — ${h(c.name)}`, `<div class="dk-grid">${EDIT.map(([k, ico, name, sub]) => `<button type="button" class="dk-btn" data-e="${k}">
      <span class="dk-ico">${ico}</span><b>${h(name)}</b><span class="muted small">${h(sub)}</span></button>`).join('')}</div>
    ${c.kind === 'yearly' ? `<p class="muted small">🔁 קמפיין שנתי: חלק מההגדרות אפשר לקבוע "לכל השנים" או "רק לשנה הזאת" (בתוך החלון).</p>` : ''}
    <p class="dk-acts"><button type="button" class="btn" data-org>✎ שם, ארגון ותגיות</button></p>`, { wide: true });
  $('[data-org]', dlg).onclick = () => { dlg.close(); ctx.editGeneral?.(); };
  dlg.addEventListener('click', (e) => {
    const b = e.target.closest('[data-e]');
    if (!b) return;
    dlg.close();
    const k = b.dataset.e;
    if (k === 'site') editSite(c, ctx).catch((x) => ctx.ui.toast(ctx.ui.friendlyError(x), 'error'));
    else if (k === 'phone') editPhone(c, ctx);
    else if (k === 'display') editDisplay(c, ctx);
    else if (k === 'mail') editMail(c, ctx);
    else if (k === 'summary') editSummary(c, ctx);
    else editPart(c, ctx, { general: 'general', terminal: 'terminal', receipts: 'receipt', list: 'list' }[k]);
  });
}
/** חלקים שמוגדרים בחלון ההגדרות הכללי — רק הקטע של החלק הזה פתוח */
function editPart(c, ctx, part) {
  cx().then((m) => m.openCampSettings(c, { toast: (x) => ctx.ui.toast(x), after: ctx.after, only: part })).catch((x) => ctx.ui.toast(ctx.ui.friendlyError(x), 'error'));
}
function editSummary(c, ctx) {
  const S = ctx.D.S || {};
  const dlg = panel('⚙ סיכום — הגדרות', `<form class="dk-form">
      <label>כמה תורמים גדולים להציג<input name="summary_top" type="number" min="0" max="100" value="${h(S.summary_top || 10)}"></label>
      <p class="dk-acts"><button type="submit" class="btn primary">שמירה</button></p></form>`);
  $('form', dlg).onsubmit = async (e) => {
    e.preventDefault();
    try { const m = await cx(); await m.patchSettings(c, { summary_top: Number(e.target.summary_top.value) || 10 }); ctx.ui.toast('✓ נשמר'); dlg.close(); ctx.after(); } catch (x) { ctx.ui.toast(ctx.ui.friendlyError(x), 'error'); }
  };
}
