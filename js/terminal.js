// 💳 מסוף הגבאי — מסך מלא בלי גלילה (טאבלט לרוחב / מחשב), לקמפיין אחד.
//   שורה עליונה: שם הקמפיין · סכומים בקטן · מצב החיבור.  שורה תחתונה: 5 לשוניות.
//   ➕ תרומה חדשה · 🧾 קבלות ותיקונים · 🤝 הבטחות · ⏳ מי עוד לא תרם · 👤 איש קשר חדש
//   בלי אינטרנט: התרומה נשמרת בטאבלט (localStorage) ועולה לבד כשהחיבור חוזר.
//   פתיחה: מתוך מסוף הקמפיין, או ישר בקישור ungvar.org/login/?go=terminal&c=<שם הקמפיין> (מצב טאבלט — בלי יציאה לאתר).
//   הצגה על המסך — תגיות ב-event_note: [anon] אנונימי · [hide] לא להציג · [show:שם] שם אחר (המסך עצמו ייבנה בהמשך).
import { state, saveDonation, deleteDonation, saveContact, loadAll } from './data.js';
import { dirtyTabs } from './google.js';
import { escapeHtml as h, isTrue } from './util.js';
import { todayIso, toHebrew, formatHebrew, yearFromLabel } from './hebdate.js';
import { money } from './donations.js';
import { campaignOrg } from './scope.js';
import { settingsOf, loadSettings, invitesOf } from './campx.js';
import { allCampaigns } from './campaigns.js';

const $ = (s, r = document) => r.querySelector(s);
const nameOf = (c) => (c ? ([c.title_he, c.first_name_he, c.last_name_he].filter(Boolean).join(' ').trim() || [c.title_en, c.first_name_en, c.last_name_en].filter(Boolean).join(' ').trim() || `#${c.contact_id}`) : '');
const contactById = (id) => state.contacts.find((x) => String(x.contact_id) === String(id));
const emailOf = (id) => { const p = state.phones.get(String(id)) || {}; return String(p.email_1 || p.email_2 || '').trim(); };
const phoneOf = (id) => { const p = state.phones.get(String(id)) || {}; return String(p.mobile || p.home_phone || p.wife_mobile || '').trim(); };
const amt = (d) => Number(d.amount_usd) || 0;
const sum = (l) => l.reduce((s, d) => s + amt(d), 0);
const isCard = (m) => /אשראי|card|visa|stripe|sola/i.test(String(m || ''));
const PLEDGE = 'הבטחה';
const DISP = [['normal', 'רגיל'], ['anon', 'אנונימי'], ['name', 'שם אחר'], ['hide', 'לא להציג']];
const dispOf = (d) => {
  const n = String(d.event_note || '');
  if (/\[hide\]/.test(n)) return { mode: 'hide', name: '' };
  if (/\[anon\]/.test(n)) return { mode: 'anon', name: '' };
  const m = /\[show:([^\]]*)\]/.exec(n);
  return m ? { mode: 'name', name: m[1] } : { mode: 'normal', name: '' };
};
const withDisp = (note, mode, name) => {
  const base = String(note || '').replace(/\s*\[(anon|hide)\]/g, '').replace(/\s*\[show:[^\]]*\]/g, '').trim();
  const tag = mode === 'anon' ? '[anon]' : mode === 'hide' ? '[hide]' : mode === 'name' && name.trim() ? `[show:${name.trim().replace(/[[\]]/g, '')}]` : '';
  return [base, tag].filter(Boolean).join(' ');
};
const dispLabel = (d) => { const x = dispOf(d); return x.mode === 'normal' ? '' : x.mode === 'name' ? `📺 ${x.name}` : `📺 ${DISP.find((y) => y[0] === x.mode)[1]}`; };

export async function openTerminal(c, { ui, kiosk = false } = {}) {
  const toast = (m, k) => ui?.toast?.(m, k);
  const errMsg = (e) => (ui?.friendlyError ? ui.friendlyError(e) : String(e?.message || e));
  await loadSettings().catch(() => {});
  const S = settingsOf(c);
  const org = campaignOrg(c.name) || c.org || '';
  const methods = (S.methods && S.methods.length ? S.methods : ['מזומן', 'צ\'ק', 'כרטיס אשראי']).filter((m) => m !== PLEDGE);
  const tiers = (S.tiers || []).filter((x) => x.name);
  const quick = [18, 36, 54, 100, 180, 360, 500, 1000];
  // הקמפיין של שנה שעברה (שנתי): אותה סדרה, השנה הקודמת שיש לה תרומות
  const prev = c.kind === 'yearly' ? allCampaigns().filter((x) => x.kind === 'yearly' && x.series === c.series && yearFromLabel(x.year) < yearFromLabel(c.year))
    .sort((a, b) => yearFromLabel(b.year) - yearFromLabel(a.year))[0] || null : null;
  let inv = [];
  invitesOf(c.name).then((r) => { inv = r || []; if (st.tab === 'notyet') drawBody(); }).catch(() => {});

  // ---------- תור לשמירה בלי אינטרנט ----------
  const QK = `tm-q:${c.name}`;
  const qGet = () => { try { return JSON.parse(localStorage.getItem(QK) || '[]'); } catch { return []; } };
  const qSet = (l) => { try { localStorage.setItem(QK, JSON.stringify(l)); } catch { /* */ } };
  let online = navigator.onLine;
  let flushing = false;
  const mine = () => state.donations.filter((d) => d.campaign === c.name && amt(d) > 0);
  const hasTok = (tok) => state.donations.some((d) => String(d.event_note || '').includes(`[q:${tok}]`));
  const refresh = async () => {
    dirtyTabs.add('Donations'); dirtyTabs.add('Receipts');
    await loadAll();
    online = true;
  };
  const flush = async () => {
    if (flushing || !qGet().length || !navigator.onLine) return;
    flushing = true;
    try {
      await refresh();
      let l = qGet();
      while (l.length) {
        const d = l[0];
        if (!hasTok(d._tok)) { const { _tok, _name, ...rest } = d; await saveDonation(rest); }
        l = qGet().filter((x) => x._tok !== d._tok);
        qSet(l);
      }
      await refresh();
      toast('✅ כל התרומות שנשמרו בטאבלט עלו');
    } catch { online = false; } finally { flushing = false; drawHead(); }
  };

  // ---------- מצב ----------
  const st = { tab: 'new', q: '', who: null, ext: '', amt: '', tier: '', method: methods[0], check: '', note: '', disp: 'normal', dispName: '', lq: '', busy: false };
  const resetForm = () => Object.assign(st, { q: '', who: null, ext: '', amt: '', tier: '', method: methods[0], check: '', note: '', disp: 'normal', dispName: '' });
  const donorKey = (d) => (d.contact_id ? `c:${d.contact_id}` : `n:${String(d.donor_name || '').trim()}`);
  const labelOf = (d) => (d.contact_id ? nameOf(contactById(d.contact_id)) : String(d.donor_name || '').trim()) || '—';
  const prevOf = (cid) => (prev ? sum(state.donations.filter((d) => d.campaign === prev.name && String(d.contact_id) === String(cid))) : 0);
  const nowOf = (cid) => mine().filter((d) => String(d.contact_id) === String(cid));

  const el = document.createElement('div');
  el.className = `tm-root${kiosk ? ' tm-kiosk' : ''}`;
  el.dir = 'rtl';
  el.innerHTML = '<div class="tm-frame"><header class="tm-head"></header><main class="tm-body"></main><nav class="tm-nav"></nav></div>';
  document.body.append(el);
  document.body.classList.add('tm-open');
  const headEl = $('.tm-head', el); const bodyEl = $('.tm-body', el); const navEl = $('.tm-nav', el);

  // ---------- שורה עליונה ----------
  function drawHead() {
    const l = mine(); const q = qGet();
    const paid = l.filter((d) => isTrue(d.is_paid));
    const cash = sum(paid.filter((d) => d.payment_method === 'מזומן')) + sum(q.filter((d) => d.payment_method === 'מזומן'));
    const chk = sum(paid.filter((d) => d.payment_method === 'צ\'ק')) + sum(q.filter((d) => d.payment_method === 'צ\'ק'));
    const card = sum(paid.filter((d) => isCard(d.payment_method))) + sum(q.filter((d) => isCard(d.payment_method)));
    const pl = sum(l.filter((d) => !isTrue(d.is_paid))) + sum(q.filter((d) => !isTrue(d.is_paid)));
    const net = navigator.onLine && online;
    headEl.innerHTML = `<b class="tm-title">${h(S.name_he || c.name)}</b>
      <span class="tm-tot">${money(sum(l) + sum(q))}</span>
      <span class="tm-sm">מזומן ${money(cash)} · צ'קים ${money(chk)} · אשראי ${money(card)} · הבטחות פתוחות ${money(pl)}</span>
      <span class="spacer"></span>
      <span class="tm-net ${net ? 'ok' : 'off'}">${net ? '🟢 מחובר' : '🔴 אין חיבור'}${q.length ? ` · ⏳ ${q.length} ממתינות` : ''}</span>
      ${kiosk ? '' : '<button type="button" class="tm-x" data-exit>✕ סגירה</button>'}`;
  }
  // ---------- שורה תחתונה ----------
  const TABS = [['new', '➕', 'תרומה חדשה'], ['list', '🧾', 'קבלות ותיקונים'], ['pledges', '🤝', 'הבטחות'], ['notyet', '⏳', 'מי עוד לא תרם'], ['contact', '👤', 'איש קשר חדש']];
  function drawNav() {
    navEl.innerHTML = TABS.map(([k, i, n]) => `<button type="button" data-tab="${k}" class="${st.tab === k ? 'on' : ''}"><span>${i}</span>${h(n)}</button>`).join('');
  }

  // ---------- ➕ תרומה חדשה ----------
  const results = (q) => {
    q = q.trim();
    if (q.length < 2) return [];
    const dg = q.replace(/\D/g, '');
    const invIds = new Set(inv.filter((r) => r.contact_id).map((r) => String(r.contact_id)));
    const hit = state.contacts.filter((x) => {
      if (dg.length >= 4) { const p = state.phones.get(String(x.contact_id)) || {}; return ['mobile', 'home_phone', 'wife_mobile', 'other_phone'].some((k) => String(p[k] || '').replace(/\D/g, '').includes(dg)); }
      const n = `${nameOf(x)} ${x.first_name_en || ''} ${x.last_name_en || ''}`.toLowerCase();
      return q.toLowerCase().split(/\s+/).every((w) => n.includes(w));
    });
    const score = (x) => (invIds.has(String(x.contact_id)) ? 2 : 0) + (prevOf(x.contact_id) ? 1 : 0);
    return hit.sort((a, b) => score(b) - score(a)).slice(0, 30);
  };
  function newHtml() {
    const a = Number(st.amt) || 0;
    const who = st.who ? nameOf(st.who) : st.ext;
    const pv = st.who ? prevOf(st.who.contact_id) : 0;
    const nw = st.who ? nowOf(st.who.contact_id) : [];
    const col1 = st.who ? `<div class="tm-who">
        <b class="tm-wn">${h(nameOf(st.who))}</b>
        <small><bdi>${h([st.who.address, st.who.city].filter(Boolean).join(', '))}</bdi>${phoneOf(st.who.contact_id) ? ` · <span dir="ltr">${h(phoneOf(st.who.contact_id))}</span>` : ''}</small>
        ${prev ? `<div class="tm-fact">שנה שעברה (${h(prev.name)}): <b>${pv ? money(pv) : 'לא תרם'}</b></div>` : ''}
        <div class="tm-fact">השנה: <b>${nw.length ? `${money(sum(nw))} (${nw.length})` : 'עוד לא תרם'}</b></div>
        <div class="tm-row">${pv ? `<button type="button" class="tm-b" data-same="${pv}">כמו שנה שעברה · ${money(pv)}</button>` : ''}
          <button type="button" class="tm-b ghost" data-clear>✕ תורם אחר</button></div></div>`
      : st.ext ? `<div class="tm-who"><b class="tm-wn">${h(st.ext)}</b><small>שם בלבד — לא באנשי הקשר</small>
          <div class="tm-row"><button type="button" class="tm-b ghost" data-clear>✕ תורם אחר</button></div></div>`
      : `<div class="tm-res">${results(st.q).map((x) => {
          const p = prevOf(x.contact_id);
          return `<button type="button" class="tm-r" data-id="${h(x.contact_id)}"><b>${h(nameOf(x))}</b> <small><bdi>${h([x.address, x.city].filter(Boolean).join(', '))}</bdi>${p ? ` · שנה שעברה ${money(p)}` : ''}</small></button>`;
        }).join('') || `<p class="muted">${st.q.trim().length < 2 ? 'מקלידים שם או טלפון…' : 'לא נמצא'}</p>`}</div>
        <div class="tm-row"><button type="button" class="tm-b ghost" data-tab="contact">👤 איש קשר חדש</button>
          ${st.q.trim() ? `<button type="button" class="tm-b ghost" data-ext>שם בלבד: "${h(st.q.trim())}"</button>` : ''}</div>`;
    return `<div class="tm-new">
      <section class="tm-col"><p class="tm-lbl">1 · מי התורם?</p>
        ${st.who || st.ext ? '' : `<input class="tm-in" data-q placeholder="🔍 שם או טלפון" value="${h(st.q)}" autocomplete="off">`}
        ${col1}</section>
      <section class="tm-col"><p class="tm-lbl">2 · סכום${tiers.length ? ' / זכות' : ''}</p>
        <div class="tm-amt">${a ? money(a) : '$0'}</div>
        ${tiers.length ? `<div class="tm-tiers">${tiers.map((x) => `<button type="button" data-tier="${h(x.id)}" class="${st.tier === x.id ? 'on' : ''}"><b>${h(x.name)}</b>${x.suggested ? `<small>${money(x.suggested)}</small>` : ''}</button>`).join('')}</div>`
          : `<div class="tm-quick">${quick.map((v) => `<button type="button" data-qa="${v}">${v.toLocaleString()}</button>`).join('')}</div>`}
        <div class="tm-pad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '00'].map((k) => `<button type="button" data-k="${k}">${k}</button>`).join('')}</div></section>
      <section class="tm-col"><p class="tm-lbl">3 · תשלום</p>
        <div class="tm-meth">${[...methods, PLEDGE].map((m) => `<button type="button" data-m="${h(m)}" class="${st.method === m ? 'on' : ''}">${m === PLEDGE ? '🤝 ' : ''}${h(m)}</button>`).join('')}</div>
        ${st.method === 'צ\'ק' ? `<input class="tm-in" data-chk placeholder="מספר צ'ק" value="${h(st.check)}" inputmode="numeric">` : ''}
        <input class="tm-in" data-note placeholder="📝 הערה (לא חובה)" value="${h(st.note)}">
        <p class="tm-lbl small">📺 על המסך</p>
        <div class="tm-seg">${DISP.map(([k, n]) => `<button type="button" data-disp="${k}" class="${st.disp === k ? 'on' : ''}">${h(n)}</button>`).join('')}</div>
        ${st.disp === 'name' ? `<input class="tm-in" data-dname placeholder="השם שיוצג על המסך" value="${h(st.dispName)}">` : ''}
        <span class="spacer"></span>
        <button type="button" class="tm-go" data-go${a && who && !st.busy ? '' : ' disabled'}>${st.busy ? 'רושם…' : `✓ לרשום ${a ? money(a) : ''}`}</button></section>
    </div>`;
  }

  // ---------- 🧾 קבלות ותיקונים ----------
  const rcOf = (d) => state.receipts.find((r) => !isTrue(r.void) && String(r.donation_ids || '').split(',').includes(String(d.donation_id)));
  const listFilter = (l) => {
    const q = st.lq.trim().toLowerCase();
    if (!q) return l;
    return l.filter((d) => `${labelOf(d)} ${amt(d)} ${d.payment_method || ''} ${d.payment_note || ''}`.toLowerCase().includes(q));
  };
  const rowHtml = (d, acts) => `<div class="tm-li"><div class="tm-lm"><b>${h(labelOf(d))}</b>
      <small>${[h(String(d.date || '').slice(0, 10)), (isTrue(d.is_paid) ? h(d.payment_method || '') : '<span class="tm-pl">הבטחה</span>') + (d.check_number ? ` #${h(d.check_number)}` : ''), h(d.payment_note || ''), h(dispLabel(d))].filter(Boolean).join(' · ')}</small></div>
      <span class="tm-la">${money(amt(d))}</span><div class="tm-acts">${acts}</div></div>`;
  function listHtml() {
    const q = qGet();
    const l = listFilter(mine().slice().sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))));
    return `<div class="tm-listwrap"><div class="tm-row"><input class="tm-in" data-lq placeholder="🔍 חיפוש בתרומות" value="${h(st.lq)}"><span class="muted">${l.length} תרומות</span></div>
      <div class="tm-list">${q.map((d) => `<div class="tm-li pend"><div class="tm-lm"><b>${h(d._name || labelOf(d))}</b><small>⏳ ממתין לחיבור</small></div><span class="tm-la">${money(amt(d))}</span><div class="tm-acts"></div></div>`).join('')}
        ${l.map((d) => { const r = rcOf(d); return rowHtml(d, `${r ? `<span class="tm-rc">🧾 ${h(r.receipt_no)}</span>` : ''}
          <button type="button" class="tm-b sm" data-rc="${h(d.donation_id)}">📧 קבלה</button><button type="button" class="tm-b sm ghost" data-edit="${h(d.donation_id)}">✏ תיקון</button>`); }).join('') || '<p class="muted">אין עדיין תרומות</p>'}</div></div>`;
  }
  // ---------- 🤝 הבטחות ----------
  function pledgesHtml() {
    const l = listFilter(mine().filter((d) => !isTrue(d.is_paid)).sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))));
    return `<div class="tm-listwrap"><div class="tm-row"><input class="tm-in" data-lq placeholder="🔍 חיפוש בהבטחות" value="${h(st.lq)}"><span class="muted">${l.length} הבטחות פתוחות · ${money(sum(l))}</span></div>
      <div class="tm-list">${l.map((d) => rowHtml(d, `<button type="button" class="tm-b sm" data-pay="${h(d.donation_id)}">✓ שולם</button><button type="button" class="tm-b sm ghost" data-edit="${h(d.donation_id)}">✏ תיקון</button>`)).join('') || '<p class="muted">אין הבטחות פתוחות 🎉</p>'}</div></div>`;
  }
  // ---------- ⏳ מי עוד לא תרם ----------
  function notyetHtml() {
    const gave = new Set(mine().map(donorKey));
    const rows = new Map();
    inv.forEach((r) => { const k = r.contact_id ? `c:${r.contact_id}` : `n:${String(r.name || '').trim()}`; if (!gave.has(k)) rows.set(k, { k, cid: r.contact_id || '', name: r.contact_id ? nameOf(contactById(r.contact_id)) : r.name, inv: true, pv: r.contact_id ? prevOf(r.contact_id) : 0 }); });
    if (prev) {
      state.donations.filter((d) => d.campaign === prev.name && amt(d) > 0 && d.contact_id).forEach((d) => {
        const k = `c:${d.contact_id}`;
        if (gave.has(k) || rows.has(k)) return;
        rows.set(k, { k, cid: d.contact_id, name: nameOf(contactById(d.contact_id)), inv: false, pv: prevOf(d.contact_id) });
      });
    }
    const q = st.lq.trim().toLowerCase();
    const l = [...rows.values()].filter((r) => r.name && (!q || r.name.toLowerCase().includes(q))).sort((a, b) => b.pv - a.pv || String(a.name).localeCompare(String(b.name), 'he'));
    return `<div class="tm-listwrap"><div class="tm-row"><input class="tm-in" data-lq placeholder="🔍 חיפוש" value="${h(st.lq)}"><span class="muted">${l.length} עוד לא תרמו${prev ? ` · קודם מי שתרם ב${h(prev.name)}` : ''}</span></div>
      <div class="tm-list">${l.map((r) => `<div class="tm-li"><div class="tm-lm"><b>${h(r.name)}</b><small>${r.inv ? '✉ ברשימת התפוצה' : ''}${r.inv && r.pv ? ' · ' : ''}${r.pv ? `שנה שעברה ${money(r.pv)}` : ''}${r.cid && phoneOf(r.cid) ? ` · <span dir="ltr">${h(phoneOf(r.cid))}</span>` : ''}</small></div>
        <span class="tm-la">${r.pv ? money(r.pv) : ''}</span><div class="tm-acts">${r.cid ? `<button type="button" class="tm-b sm" data-give="${h(r.cid)}">➕ לרשום תרומה</button>` : ''}</div></div>`).join('') || '<p class="muted">כולם כבר תרמו 🎉 (או שרשימת התפוצה ריקה)</p>'}</div></div>`;
  }
  // ---------- 👤 איש קשר חדש ----------
  function contactHtml() {
    const f = (n, lab, ex = '') => `<label>${h(lab)}<input class="tm-in" name="${n}" ${ex}></label>`;
    return `<form class="tm-cform" data-cform>
      <div class="tm-cgrid">${f('title_he', 'תואר (עברית)', 'placeholder="הרב / ר\'"')}${f('first_name_he', 'שם פרטי (עברית)')}${f('last_name_he', 'שם משפחה (עברית)')}
        ${f('title_en', 'Title', 'dir="ltr" placeholder="Rabbi / Mr."')}${f('first_name_en', 'First name', 'dir="ltr"')}${f('last_name_en', 'Last name', 'dir="ltr"')}
        ${f('mobile', 'טלפון', 'dir="ltr" inputmode="tel"')}${f('email_1', 'אימייל', 'dir="ltr" type="email"')}${f('address', 'כתובת', 'dir="ltr"')}
        ${f('city', 'עיר', 'dir="ltr"')}${f('state', 'מדינה', 'dir="ltr" placeholder="NY"')}${f('zip', 'מיקוד', 'dir="ltr" inputmode="numeric"')}</div>
      <div class="tm-row"><span class="spacer"></span><button type="submit" class="tm-go sm">✓ לשמור ולעבור לתרומה</button></div></form>`;
  }

  function drawBody() {
    const ae = document.activeElement;
    const keep = ae && el.contains(ae) && ae.matches('input') ? { sel: ae.dataset.q !== undefined ? '[data-q]' : ae.dataset.lq !== undefined ? '[data-lq]' : null, pos: ae.selectionStart } : null;
    bodyEl.innerHTML = { new: newHtml, list: listHtml, pledges: pledgesHtml, notyet: notyetHtml, contact: contactHtml }[st.tab]();
    if (keep?.sel) { const i = $(keep.sel, bodyEl); if (i) { i.focus(); try { i.setSelectionRange(keep.pos, keep.pos); } catch { /* */ } } }
  }
  const drawAll = () => { drawHead(); drawNav(); drawBody(); };

  // ---------- פעולות ----------
  async function record() {
    const a = Number(st.amt) || 0;
    if (!a || !(st.who || st.ext) || st.busy) return;
    const pledge = st.method === PLEDGE; const today = todayIso();
    const tok = Math.random().toString(36).slice(2, 9);
    const tierTag = st.tier ? ` [tier:${st.tier}]` : '';
    const d = {
      contact_id: st.who ? Number(st.who.contact_id) : '', donor_name: st.who ? '' : st.ext, date: today, hebrew_date: formatHebrew(toHebrew(today)),
      event_tags: c.event_tags || '', event_year: c.year || '', event_note: withDisp(`טאבלט${tierTag} [q:${tok}]`, st.disp, st.dispName), campaign: c.name, org,
      amount_usd: a, is_paid: !pledge, paid_date: pledge ? '' : today, payment_method: pledge ? '' : st.method,
      check_number: st.method === 'צ\'ק' ? st.check.trim() : '', payment_note: st.note.trim(),
    };
    const name = st.who ? nameOf(st.who) : st.ext;
    st.busy = true; drawBody();
    try {
      if (!navigator.onLine) throw new Error('offline');
      await saveDonation(d);
      online = true;
      resetForm(); st.busy = false;
      toast(`✅ נרשם ${money(a)} — ${name}`);
      refresh().catch(() => {}).finally(() => { drawHead(); if (st.tab !== 'new') drawBody(); });
    } catch {
      online = false;
      qSet([...qGet(), { ...d, _tok: tok, _name: name }]);
      resetForm(); st.busy = false;
      toast(`💾 נשמר בטאבלט (אין חיבור) — יעלה לבד: ${money(a)} — ${name}`);
    }
    drawAll();
    const q = $('[data-q]', bodyEl); if (q) q.focus();
  }

  function dialog(title, inner) {
    const dlg = document.createElement('dialog');
    dlg.className = 'tm-dlg'; dlg.dir = 'rtl';
    dlg.innerHTML = `<h3>${title}</h3>${inner}`;
    el.append(dlg);
    dlg.addEventListener('close', () => dlg.remove());
    dlg.showModal();
    return dlg;
  }
  const byId = (id) => state.donations.find((x) => String(x.donation_id) === String(id));

  function openEdit(d) {
    const ds = dispOf(d);
    const dlg = dialog(`✏ תיקון תרומה — ${h(labelOf(d))}`, `<form class="tm-eform">
      <label>סכום ($)<input class="tm-in" name="amount" type="number" min="0" step="0.01" value="${h(amt(d))}"></label>
      <label>אופן תשלום<select class="tm-in" name="method">${[...methods, PLEDGE].map((m) => `<option${(isTrue(d.is_paid) ? d.payment_method : PLEDGE) === m ? ' selected' : ''}>${h(m)}</option>`).join('')}</select></label>
      <label>מספר צ'ק<input class="tm-in" name="check" value="${h(d.check_number || '')}" inputmode="numeric"></label>
      <label>הערה<input class="tm-in" name="note" value="${h(d.payment_note || '')}"></label>
      <label>📺 על המסך<select class="tm-in" name="disp">${DISP.map(([k, n]) => `<option value="${k}"${ds.mode === k ? ' selected' : ''}>${h(n)}</option>`).join('')}</select></label>
      <label>שם שיוצג (אם "שם אחר")<input class="tm-in" name="dname" value="${h(ds.name)}"></label>
      <p class="muted small">כל שינוי נשמר בהיסטוריה. אם כבר יצאה קבלה ושינית סכום — שלחו קבלה מחדש (📧).</p>
      <div class="tm-row"><button type="button" class="tm-b danger" data-del>🗑 ביטול התרומה</button><span class="spacer"></span>
        <button type="button" class="tm-b ghost" data-close>סגירה</button><button type="submit" class="tm-b">✓ שמירה</button></div></form>`);
    $('[data-close]', dlg).onclick = () => dlg.close();
    $('[data-del]', dlg).onclick = async () => {
      if (!confirm(`לבטל את התרומה של ${labelOf(d)} — ${money(amt(d))}?`)) return;
      try {
        if (state.isAdmin) await deleteDonation(d);
        else { const { _row, ...rest } = d; await saveDonation({ ...rest, amount_usd: 0, event_note: `${d.event_note || ''} · בוטל במסוף (${amt(d)})`.trim() }); }
        dlg.close(); await refresh(); drawAll(); toast('🗑 בוטל');
      } catch (e) { toast(`❌ ${errMsg(e)}`, 'error'); }
    };
    $('form', dlg).onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target.elements;
      const pledge = f.method.value === PLEDGE;
      const { _row, ...rest } = d;
      const nd = { ...rest, amount_usd: Number(f.amount.value) || 0, is_paid: !pledge, payment_method: pledge ? '' : f.method.value,
        paid_date: pledge ? '' : (d.paid_date || todayIso()), check_number: f.check.value.trim(), payment_note: f.note.value.trim(),
        event_note: withDisp(d.event_note, f.disp.value, f.dname.value) };
      try { await saveDonation(nd); dlg.close(); await refresh(); drawAll(); toast('✓ נשמר'); } catch (x) { toast(`❌ ${errMsg(x)}`, 'error'); }
    };
  }
  function openPay(d) {
    const dlg = dialog(`✓ תשלום על הבטחה — ${h(labelOf(d))} · ${money(amt(d))}`, `<div class="tm-meth">${methods.map((m) => `<button type="button" data-pm="${h(m)}">${h(m)}</button>`).join('')}</div>
      <input class="tm-in" data-pchk placeholder="מספר צ'ק (אם צ'ק)" inputmode="numeric">
      <div class="tm-row"><span class="spacer"></span><button type="button" class="tm-b ghost" data-close>סגירה</button></div>`);
    $('[data-close]', dlg).onclick = () => dlg.close();
    dlg.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-pm]'); if (!b) return;
      const { _row, ...rest } = d;
      try {
        await saveDonation({ ...rest, is_paid: true, paid_date: todayIso(), payment_method: b.dataset.pm, check_number: $('[data-pchk]', dlg).value.trim() || d.check_number || '' });
        dlg.close(); await refresh(); drawAll(); toast(`✓ שולם — ${labelOf(d)}`);
        if (confirm('לשלוח עכשיו קבלה במייל?')) openReceipt(byId(d.donation_id) || d);
      } catch (x) { toast(`❌ ${errMsg(x)}`, 'error'); }
    });
  }
  function openReceipt(d) {
    if (!isTrue(d.is_paid)) { toast('על הבטחה שעוד לא שולמה אין קבלה — קודם "✓ שולם"', 'error'); return; }
    const r = rcOf(d);
    const dlg = dialog(`📧 קבלה במייל — ${h(labelOf(d))} · ${money(amt(d))}`, `<form>
      ${r ? `<p class="small">כבר יש קבלה מס' <b>${h(r.receipt_no)}</b>${Number(r.amount) !== amt(d) ? ' — <b>בסכום אחר</b>: היא תבוטל ותצא קבלה חדשה' : ' — היא תישלח שוב'}.</p>` : ''}
      <label>לאיזה אימייל?<input class="tm-in" name="to" type="email" dir="ltr" required value="${h(d.contact_id ? emailOf(d.contact_id) : '')}"></label>
      <div class="tm-row"><span class="spacer"></span><button type="button" class="tm-b ghost" data-close>סגירה</button><button type="submit" class="tm-b">📧 לשלוח</button></div></form>`);
    $('[data-close]', dlg).onclick = () => dlg.close();
    $('form', dlg).onsubmit = async (e) => {
      e.preventDefault();
      const to = e.target.to.value.trim();
      const btn = $('[type=submit]', dlg); btn.disabled = true; btn.textContent = 'שולח…';
      try {
        const m = await import('./receipts.js');
        const x = await m.emailDonationReceipt(d, to);
        dlg.close(); await refresh(); drawAll(); toast(`📧 קבלה ${x.no} נשלחה ל-${to}`);
      } catch (x) { btn.disabled = false; btn.textContent = '📧 לשלוח'; toast(`❌ ${errMsg(x)}`, 'error'); }
    };
  }

  // ---------- אירועים ----------
  el.addEventListener('input', (e) => {
    const t = e.target;
    if (t.matches('[data-q]')) { st.q = t.value; drawBody(); }
    else if (t.matches('[data-lq]')) { st.lq = t.value; drawBody(); }
    else if (t.matches('[data-chk]')) st.check = t.value;
    else if (t.matches('[data-note]')) st.note = t.value;
    else if (t.matches('[data-dname]')) st.dispName = t.value;
  });
  el.addEventListener('submit', async (e) => {
    if (!e.target.matches('[data-cform]')) return;
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target).entries());
    if (!String(f.first_name_he || f.first_name_en || '').trim() || !String(f.last_name_he || f.last_name_en || '').trim()) { toast('צריך שם פרטי ושם משפחה', 'error'); return; }
    const { mobile, email_1, ...ct } = f;
    const btn = $('[type=submit]', e.target); btn.disabled = true; btn.textContent = 'שומר…';
    try {
      const id = await saveContact({ ...ct, is_alive: true }, { mobile: mobile || '', email_1: email_1 || '' });
      dirtyTabs.add('Contacts'); dirtyTabs.add('Phones');
      await loadAll();
      resetForm(); st.who = contactById(id) || null; st.tab = 'new';
      drawAll(); toast('👤 איש הקשר נשמר');
    } catch (x) { btn.disabled = false; btn.textContent = '✓ לשמור ולעבור לתרומה'; toast(`❌ ${errMsg(x)}`, 'error'); }
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.closest('dialog')) return;
    const D = b.dataset;
    if (D.exit !== undefined) { close(); return; }
    if (D.tab) { st.tab = D.tab; st.lq = ''; drawNav(); drawBody(); if (D.tab === 'new') $('[data-q]', bodyEl)?.focus(); return; }
    if (D.id) { st.who = contactById(D.id); st.ext = ''; drawBody(); return; }
    if (D.clear !== undefined) { st.who = null; st.ext = ''; st.q = ''; drawBody(); $('[data-q]', bodyEl)?.focus(); return; }
    if (D.ext !== undefined) { st.ext = st.q.trim(); st.who = null; drawBody(); return; }
    if (D.same) { st.amt = String(Number(D.same)); st.tier = ''; drawBody(); return; }
    if (D.qa) { st.amt = D.qa; st.tier = ''; drawBody(); return; }
    if (D.tier) { const x = tiers.find((y) => y.id === D.tier); st.tier = st.tier === D.tier ? '' : D.tier; if (st.tier && x?.suggested) st.amt = String(x.suggested); drawBody(); return; }
    if (D.k) { const k = D.k; st.amt = k === '⌫' ? st.amt.slice(0, -1) : (st.amt + k).replace(/^0+/, '').slice(0, 7); drawBody(); return; }
    if (D.m) { st.method = D.m; drawBody(); return; }
    if (D.disp) { st.disp = D.disp; drawBody(); if (D.disp === 'name') $('[data-dname]', bodyEl)?.focus(); return; }
    if (D.go !== undefined) { record(); return; }
    if (D.edit) { const d = byId(D.edit); if (d) openEdit(d); return; }
    if (D.rc) { const d = byId(D.rc); if (d) openReceipt(d); return; }
    if (D.pay) { const d = byId(D.pay); if (d) openPay(d); return; }
    if (D.give) { resetForm(); st.who = contactById(D.give); st.tab = 'new'; drawNav(); drawBody(); }
  });
  const onNet = () => { online = navigator.onLine; drawHead(); if (online) flush(); };
  window.addEventListener('online', onNet); window.addEventListener('offline', onNet);
  // כל חצי דקה: להעלות מה שממתין + לרענן (כדי ששני גבאים יראו אותו דבר)
  const timer = setInterval(async () => {
    if (!navigator.onLine) { online = false; drawHead(); return; }
    try { if (qGet().length) await flush(); else await refresh(); } catch { online = false; }
    drawHead();
    const typing = el.contains(document.activeElement) && document.activeElement.matches('input,select,textarea');
    if (st.tab !== 'new' && st.tab !== 'contact' && !typing && !el.querySelector('dialog[open]')) drawBody();
  }, 30000);
  function close() {
    clearInterval(timer);
    window.removeEventListener('online', onNet); window.removeEventListener('offline', onNet);
    document.body.classList.remove('tm-open');
    el.remove();
    ui?.refreshAll?.();
  }
  drawAll();
  $('[data-q]', bodyEl)?.focus();
  flush();
}

/** הקישור הקבוע למסוף של קמפיין (לטאבלט) */
export const terminalUrl = (name) => `https://ungvar.org/login/?go=terminal&c=${encodeURIComponent(name)}`;
