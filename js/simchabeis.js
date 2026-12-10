// 💍 שמחת בית אונגוואר — א בלאט פאר די גבאים (ארגאניזאציע): ליסטעס, אירועים, מודעות און בילדער, אויפגאבעס, עסקנים, ספקים.
// אלעס אויף אידיש. אן אייגענער עיצוב לויטן לאגא און דעם בלאנק (בלוי-גאלד-קרעם), נישט דער כללי'דיגער פונעם אתר.
// די נתונים: לשוניות Sb* אינעם גיליון פונעם מאגר (SbEvents, SbGuests, SbAskanim, SbVendors, SbSchedule, SbFiles, SbPress, SbSigns, SbTasks).
// SbGuests: נאר שורות מיט עפעס אינפארמאציע (צוגעלייגט / ארויסגענומען / פרטים) — די ליסטע אליין קומט פון דער מקור-ליסטע פונעם אירוע.
// טעקעס (מודעות, בילדער): אין דרייב דורכן "עוזר התמונות" (drv:<id>), מ'זעט און מ'לאדט זיי ארונטער נאר פונעם אתר.
import { state, saveRecord, deleteRecord, bulkSetContactFields } from './data.js';
import { readTabs } from './google.js';
import { downloadXlsx } from './excel.js';
import { evaluate, parseSaved, canSee, openBuilder } from './lists.js';
import { storeImage, fetchImages, imageOf, isDrv } from './images.js';
import { htmlToJpeg, jpegsToPdf } from './pdf.js';
import { escapeHtml as h, formatPhone, digits, splitTags } from './util.js';
import { tagsOf } from './tags.js';

const LOGO = 'img/simcha-logo.png';
const BLANK = 'img/simcha-blank.jpg';
const TABS = {
  SbEvents: 'event_id', SbGuests: 'guest_id', SbAskanim: 'askan_id', SbVendors: 'vendor_id', SbSchedule: 'row_id',
  SbFiles: 'file_id', SbPress: 'press_id', SbSigns: 'sign_id', SbTasks: 'task_id', SbLists: 'list_id', SbTaskItems: 'item_id',
};
const D = {}; // { SbEvents: [...], ... }
let loaded = false;
let loading = null;
let ui = null;
const V = { main: 'home', sbl: '', pool: '', tid: '', list: 'wedding', ev: '', evTab: 'guests', ad: 'files', task: 'all', askan: '', q: '', shown: 150, f: { caller: '', status: '', call: '', inv: '' } };
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const T = (x) => (x === true || /^(true|1|yes|כן)$/i.test(String(x ?? '').trim()));

export function initSimchaBeis(helpers) { ui = helpers; }
export function openSimchaBeis() { ui.showView('simchabeis'); }

// ---------- לאדן / שפייכלערן ----------
function toObjects(rows) {
  const [head = [], ...body] = rows;
  return { head, list: body.map((r, i) => { const o = { _row: i + 2 }; head.forEach((k, j) => { if (k) o[k] = r[j] ?? ''; }); return o; }) };
}
const isoDay = (v) => (typeof v === 'number' || /^\d{5}$/.test(String(v || ''))
  ? new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(v)) * 86400000).toISOString().slice(0, 10) : String(v || '').replace(/^'/, '').slice(0, 10));
async function loadTabs(names) {
  const got = await readTabs(names);
  names.forEach((n) => {
    const { head, list } = toObjects(got[n] || [[TABS[n]]]);
    state.headers[n] = head;
    D[n] = list.filter((o) => String(o[TABS[n]] || '').trim()).map((o) => {
      ['date', 'due'].forEach((k) => { if (k in o && o[k] !== '') o[k] = isoDay(o[k]); });
      return o;
    });
  });
}
async function ensure() {
  if (loaded) return;
  if (!loading) loading = loadTabs(Object.keys(TABS)).then(() => { loaded = true; }).finally(() => { loading = null; });
  await loading;
}
async function save(tab, rec) {
  const id = await saveRecord(tab, TABS[tab], rec);
  await loadTabs([tab]);
  return id;
}
async function remove(tab, rec) {
  await deleteRecord(tab, TABS[tab], rec);
  await loadTabs([tab]);
}
const splitIds = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);
const byId = (tab, id) => (D[tab] || []).find((x) => String(x[TABS[tab]]) === String(id));
const run = async (fn) => { try { await fn(); } catch (e) { ui.toast(ui.friendlyError(e), 'error'); } };

// ---------- קאנטאקטן ----------
const contactOf = (id) => state.contacts.find((c) => String(c.contact_id) === String(id));
const nameOf = (c) => (c ? (ui.fullNameHe(c) || [c.first_name_en, c.last_name_en].filter(Boolean).join(' ') || `#${c.contact_id}`) : '');
const phoneOfC = (c) => { const p = ui.phonesOf(c) || {}; return p.mobile || p.home_phone || p.wife_mobile || p.other_phone || ''; };
const addrOf = (c) => [c?.address, c?.city].filter(Boolean).join(', ');
function searchContacts(q, n = 12) {
  const s = String(q || '').trim().toLowerCase();
  if (s.length < 2) return [];
  const d = digits(s);
  return state.contacts.filter((c) => {
    if (d.length >= 4) { const p = ui.phonesOf(c) || {}; return Object.values(p).some((v) => digits(v).includes(d)); }
    const hay = `${nameOf(c)} ${c.first_name_en || ''} ${c.last_name_en || ''} ${c.contact_id}`.toLowerCase();
    return s.split(/\s+/).every((w) => hay.includes(w));
  }).slice(0, n);
}
/** א זוך-פעלד פאר א קאנטאקט; onPick(c) */
function pickerHtml(id, ph = 'זוכן א נאמען אדער טעלעפאן…') {
  return `<span class="sb-pick"><input type="search" id="${id}" placeholder="${h(ph)}" autocomplete="off"><span class="sb-pick-res" hidden></span></span>`;
}
function wirePicker(id, onPick) {
  const inp = document.getElementById(id);
  if (!inp) return;
  const res = inp.nextElementSibling;
  inp.oninput = () => {
    const list = searchContacts(inp.value);
    res.hidden = !list.length;
    res.innerHTML = list.map((c) => `<button type="button" data-cid="${h(c.contact_id)}">${h(nameOf(c))} <small>${h(addrOf(c))}</small></button>`).join('');
  };
  res.onclick = (e) => {
    const b = e.target.closest('[data-cid]');
    if (!b) return;
    res.hidden = true; inp.value = '';
    onPick(contactOf(b.dataset.cid));
  };
}

// ---------- ליסטעס ----------
const WEDDING = 'wedding';
const sbLists = () => [...(D.SbLists || [])].sort((a, b) => String(a.name).localeCompare(String(b.name), 'he'));
const listName = (key) => {
  if (key === WEDDING) return 'שמחת בית אונגוואר';
  if (String(key).startsWith('sb:')) return byId('SbLists', String(key).slice(3))?.name || '';
  return state.savedLists.find((l) => `l:${l.list_id}` === key)?.name || '';
};
const siteLists = () => state.savedLists.filter((l) => String(l.list_id || '').trim() && canSee(l)).sort((a, b) => String(a.name).localeCompare(String(b.name), 'he'));
/** די ליסטעס פון דער שמחה (פאר אירועים / אויפגאבעס): די גרויסע + די וואס מ'האט געבויט */
function listOptions() { return [[WEDDING, 'שמחת בית אונגוואר'], ...sbLists().map((l) => [`sb:${l.list_id}`, l.name])]; }
const centralList = () => state.contacts.filter((c) => T(c.wedding_list));
const tagLabels = (c) => { try { return tagsOf(c).filter((x) => !String(x.p?.[0] || '').startsWith('_')).map((x) => x.p.join(' › ')); } catch { return []; } };
const FKEYS = [['all', 'די גאנצע גרויסע ליסטע'], ['area', 'געגנט'], ['kollel', 'כולל'], ['beis_medrash', 'בית מדרש'], ['tag', 'תגיות']];
const valsOf = (c, k) => (k === 'area' ? [c.area || ''] : k === 'tag' ? tagLabels(c) : splitTags(c[k])).filter(Boolean);
const parseF = (l) => { try { return JSON.parse(l.filters || '{}') || {}; } catch { return {}; } };
/** ווער איז אין א געבויטע ליסטע: (די גרויסע ליסטע לויט די סינונים) + צוגעלייגט − ארויסגענומען */
function sbMembers(l) {
  const f = parseF(l);
  const keys = FKEYS.slice(1).map(([k]) => k).filter((k) => (f[k] || []).length);
  const base = f.all ? centralList() : keys.length ? centralList().filter((c) => keys.every((k) => { const vs = valsOf(c, k); return f[k].some((x) => (k === 'tag' ? vs.some((v) => v === x || v.startsWith(`${x} › `)) : vs.includes(x))); })) : [];
  const rem = new Set(splitIds(l.removes));
  const ids = new Set(base.map((c) => String(c.contact_id)));
  splitIds(l.adds).forEach((id) => ids.add(id));
  rem.forEach((id) => ids.delete(id));
  return [...ids].map(contactOf).filter(Boolean);
}
const viaFilter = (l, c) => !splitIds(l.adds).includes(String(c.contact_id));
function membersOf(key) {
  if (key === WEDDING) return centralList();
  if (String(key).startsWith('sb:')) { const l = byId('SbLists', String(key).slice(3)); return l ? sbMembers(l) : []; }
  const l = state.savedLists.find((x) => `l:${x.list_id}` === key);
  if (!l) return [];
  try { return evaluate(parseSaved(l).cr).map((r) => r.c).filter((c) => !c._ext); } catch { return []; }
}
const sortC = (list) => [...list].sort((a, b) => String(a.last_name_he || a.last_name_en).localeCompare(String(b.last_name_he || b.last_name_en), 'he') || nameOf(a).localeCompare(nameOf(b), 'he'));
const matchQ = (c, q) => {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return true;
  const d = digits(s);
  if (d.length >= 4) return Object.values(ui.phonesOf(c) || {}).some((v) => digits(v).includes(d));
  return `${nameOf(c)} ${addrOf(c)} ${c.area || ''} ${c.first_name_en || ''} ${c.last_name_en || ''}`.toLowerCase().includes(s);
};
function listsHtml() {
  if (V.sbl === WEDDING) return centralHtml();
  const l = byId('SbLists', V.sbl);
  if (l) return listEditHtml(l);
  V.sbl = '';
  const card = (key, name, n, main) => `<button type="button" class="sb-lcard${main ? ' main' : ''}" data-sbl="${h(key)}"><b>${h(name)}</b><small>${n} מענטשן</small></button>`;
  return `<div class="sb-bar"><span class="sb-muted">"שמחת בית אונגוואר" איז די הויפט ליסטע. די אנדערע ליסטעס ווערן געבויט פון איר, און מ'קען זיי צוקניפן צו אירועים און אויפגאבעס.</span><span class="sb-sp"></span>
      <button type="button" class="sb-btn gold" id="sb-l-new">＋ נייע ליסטע</button></div>
    <div class="sb-lcards">${card(WEDDING, 'שמחת בית אונגוואר', centralList().length, true)}${sbLists().map((x) => card(x.list_id, x.name, sbMembers(x).length)).join('')}</div>`;
}
const listTable = (rows, extra) => tableHtml(['#', 'נאמען', 'אדרעס', 'געגנט', 'טעלעפאן', ''],
  rows.slice(0, V.shown).map((c, i) => [i + 1, `<a href="#" data-card="${h(c.contact_id)}">${h(nameOf(c))}</a>`, h(addrOf(c)), h(c.area || ''), `<span dir="ltr">${h(formatPhone(phoneOfC(c)))}</span>`, extra(c)]));
function centralHtml() {
  const all = sortC(centralList());
  const rows = all.filter((c) => matchQ(c, V.q));
  return `<div class="sb-bar"><button type="button" class="sb-btn" id="sb-l-back">→ אלע ליסטעס</button><h3 class="sb-lt">שמחת בית אונגוואר <small>(די הויפט ליסטע)</small></h3>
      <input type="search" id="sb-q" placeholder="זוכן…" value="${h(V.q)}"><span class="sb-count">${rows.length} / ${all.length}</span><span class="sb-sp"></span>
      <button type="button" class="sb-btn" id="sb-list-xl">⬇ עקסעל</button><button type="button" class="sb-btn" id="sb-list-pr">🖨 דרוקן</button></div>
    <div class="sb-bar">➕ צולייגן: ${pickerHtml('sb-list-add')}</div>
    ${listTable(rows, (c) => `<button type="button" class="sb-x" data-unwed="${h(c.contact_id)}" title="ארויסנעמען פון דער ליסטע">✕</button>`)}
    ${rows.length > V.shown ? '<button type="button" class="sb-btn sb-more" id="sb-more">ווייזן מער…</button>' : ''}`;
}
function listEditHtml(l) {
  const f = parseF(l);
  const mem = sortC(sbMembers(l));
  const ids = new Set(mem.map((c) => String(c.contact_id)));
  const rows = mem.filter((c) => matchQ(c, V.q));
  const central = centralList();
  const opts = (k) => [...new Set(central.flatMap((c) => valsOf(c, k)))].sort((a, b) => a.localeCompare(b, 'he'));
  const group = (k, label) => { const o = opts(k); const sel = f[k] || []; return `<details class="sb-fgroup"${sel.length ? ' open' : ''}><summary>${h(label)}${sel.length ? ` <span class="sb-count">${sel.length}</span>` : ''}</summary>
    <div class="sb-fopts">${o.map((v) => `<label><input type="checkbox" data-fk="${k}" value="${h(v)}"${sel.includes(v) ? ' checked' : ''}> ${h(v)}</label>`).join('') || '<span class="sb-muted">—</span>'}</div></details>`; };
  const pool = V.pool ? sortC(central.filter((c) => !ids.has(String(c.contact_id)) && matchQ(c, V.pool))) : [];
  return `<div class="sb-bar"><button type="button" class="sb-btn" id="sb-l-back">→ אלע ליסטעס</button>
      <input id="sb-l-name" class="sb-lname" value="${h(l.name || '')}" placeholder="נאמען פון דער ליסטע"><span class="sb-count">${mem.length} מענטשן</span><span class="sb-sp"></span>
      <button type="button" class="sb-btn" id="sb-list-xl">⬇ עקסעל</button><button type="button" class="sb-btn" id="sb-list-pr">🖨 דרוקן</button>
      <button type="button" class="sb-btn danger" id="sb-l-del">🗑 אויסמעקן די ליסטע</button></div>
    <div class="sb-cols">
      <section class="sb-card"><h3>① סינון פון דער גרויסער ליסטע</h3>
        <p class="sb-muted">ווער עס פאסט צו — קומט אריין, אויך שפעטער. אין יעדער גרופע: איינס פון די אויסגעקליבענע; צווישן גרופעס: אלע צוזאמען.</p>
        <label class="sb-fall"><input type="checkbox" data-fk="all"${f.all ? ' checked' : ''}> ${h(FKEYS[0][1])}</label>
        ${FKEYS.slice(1).map(([k, lb]) => group(k, lb)).join('')}
      </section>
      <section class="sb-card"><h3>② צולייגן מיט V פון דער גרויסער ליסטע</h3>
        <input type="search" id="sb-pool" placeholder="זוכן אין שמחת בית אונגוואר… (נאמען, אדרעס, געגנט)" value="${h(V.pool || '')}">
        <div class="sb-pool">${V.pool ? (pool.slice(0, 60).map((c) => `<label><input type="checkbox" data-padd="${h(c.contact_id)}"> ${h(nameOf(c))} <small>${h(addrOf(c))}</small></label>`).join('') || '<span class="sb-muted">קיינער</span>') : '<span class="sb-muted">שרייבט צו זוכן</span>'}</div>
        <h3>③ צולייגן פון די כרטיסן (אויך פון דרויסן)</h3>${pickerHtml('sb-l-add')}
        <h3>④ אנהייבן פון א ליסטע פונעם אתר</h3>
        <select id="sb-l-copy"><option value="">— קאפירן אלע פון… —</option>${siteLists().map((x) => `<option value="${h(x.list_id)}">${h(x.name)}</option>`).join('')}</select>
        <label class="sb-lnote">הערה<textarea id="sb-l-note" rows="2">${h(l.note || '')}</textarea></label>
      </section>
    </div>
    <div class="sb-bar"><input type="search" id="sb-q" placeholder="זוכן אין דער ליסטע…" value="${h(V.q)}"><span class="sb-count">${rows.length} / ${mem.length}</span></div>
    ${listTable(rows, (c) => `<span class="sb-src">${viaFilter(l, c) ? 'סינון' : 'צוגעלייגט'}</span> <button type="button" class="sb-x" data-lrem="${h(c.contact_id)}" title="ארויסנעמען">✕</button>`)}
    ${rows.length > V.shown ? '<button type="button" class="sb-btn sb-more" id="sb-more">ווייזן מער…</button>' : ''}`;
}
function wireLists(main) {
  $$('[data-sbl]', main).forEach((b) => { b.onclick = () => { V.sbl = b.dataset.sbl; V.q = ''; V.pool = ''; V.shown = 150; draw(); }; });
  $('#sb-l-new', main)?.addEventListener('click', () => run(async () => { const id = await save('SbLists', { name: 'נייע ליסטע', filters: '{}', adds: '', removes: '', note: '' }); V.sbl = String(id); draw(); }));
  if (!V.sbl) return;
  $('#sb-l-back', main).onclick = () => { V.sbl = ''; V.q = ''; V.pool = ''; draw(); };
  $('#sb-q', main).oninput = debounce((e) => { V.q = e.target.value; V.shown = 150; draw(); keepFocus('sb-q'); }, 300);
  $('#sb-more', main)?.addEventListener('click', () => { V.shown += 300; draw(); });
  const name = listName(V.sbl === WEDDING ? WEDDING : `sb:${V.sbl}`);
  const rows = () => sortC(membersOf(V.sbl === WEDDING ? WEDDING : `sb:${V.sbl}`)).filter((c) => matchQ(c, V.q));
  $('#sb-list-xl', main).onclick = () => xlContacts(name, rows());
  $('#sb-list-pr', main).onclick = () => printTable(name, ['#', 'נאמען', 'אדרעס', 'געגנט', 'טעלעפאן'], rows().map((c, i) => [i + 1, nameOf(c), addrOf(c), c.area || '', formatPhone(phoneOfC(c))]));
  if (V.sbl === WEDDING) {
    wirePicker('sb-list-add', (c) => run(async () => {
      if (T(c.wedding_list)) { ui.toast('ער איז שוין אין דער ליסטע'); return; }
      await bulkSetContactFields([{ c, set: { wedding_list: 'TRUE', wedding_set: 'on' } }], 'שמחת בית: צוגעלייגט');
      c.wedding_list = 'TRUE'; c.wedding_set = 'on'; ui.toast(`✓ ${nameOf(c)}`); draw();
    }));
    $$('[data-unwed]', main).forEach((b) => { b.onclick = () => run(async () => {
      const c = contactOf(b.dataset.unwed);
      if (!c || !confirm(`ארויסנעמען ${nameOf(c)} פון "שמחת בית אונגוואר"?`)) return;
      await bulkSetContactFields([{ c, set: { wedding_list: '', wedding_set: 'off' } }], 'שמחת בית: ארויסגענומען');
      c.wedding_list = ''; c.wedding_set = 'off'; draw();
    }); });
    return;
  }
  const l = byId('SbLists', V.sbl);
  const upd = (set) => run(async () => { await save('SbLists', { ...byId('SbLists', V.sbl), ...set }); draw(); });
  const addIds = (ids) => { const cur = byId('SbLists', V.sbl); const a = new Set(splitIds(cur.adds)); const r = new Set(splitIds(cur.removes)); ids.forEach((id) => { a.add(String(id)); r.delete(String(id)); }); return { adds: [...a].join(','), removes: [...r].join(',') }; };
  $('#sb-l-name', main).onchange = (e) => upd({ name: e.target.value.trim() || 'ליסטע' });
  $('#sb-l-note', main).onchange = (e) => upd({ note: e.target.value });
  $$('[data-fk]', main).forEach((cb) => { cb.onchange = () => {
    const f = {};
    $$('[data-fk]', main).forEach((x) => { if (!x.checked) return; if (x.dataset.fk === 'all') f.all = true; else (f[x.dataset.fk] = f[x.dataset.fk] || []).push(x.value); });
    upd({ filters: JSON.stringify(f) });
  }; });
  $('#sb-pool', main).oninput = debounce((e) => { V.pool = e.target.value; draw(); keepFocus('sb-pool'); }, 300);
  $$('[data-padd]', main).forEach((cb) => { cb.onchange = () => { if (cb.checked) upd(addIds([cb.dataset.padd])); }; });
  wirePicker('sb-l-add', (c) => upd(addIds([c.contact_id])));
  $('#sb-l-copy', main).onchange = (e) => {
    const sl = state.savedLists.find((x) => String(x.list_id) === e.target.value);
    if (!sl) return;
    const ids = membersOf(`l:${sl.list_id}`).map((c) => c.contact_id);
    if (!confirm(`צולייגן ${ids.length} מענטשן פון "${sl.name}"?`)) { e.target.value = ''; return; }
    upd(addIds(ids));
  };
  $$('[data-lrem]', main).forEach((b) => { b.onclick = () => {
    const id = b.dataset.lrem; const cur = byId('SbLists', V.sbl);
    const a = splitIds(cur.adds).filter((x) => x !== id); const r = new Set(splitIds(cur.removes));
    if (viaFilter(cur, contactOf(id))) r.add(id);
    upd({ adds: a.join(','), removes: [...r].join(',') });
  }; });
  $('#sb-l-del', main).onclick = () => run(async () => {
    if (!confirm(`אויסמעקן די ליסטע "${l.name}"? (די מענטשן בלייבן אין די כרטיסן)`)) return;
    await remove('SbLists', l); V.sbl = ''; draw();
  });
}
function xlContacts(name, list) {
  downloadXlsx(name, ['קוד', 'נאמען', 'אדרעס', 'שטאט', 'זיפ', 'געגנט', 'טעלעפאן', 'אימעיל'],
    list.map((c) => { const p = ui.phonesOf(c) || {}; return [c.contact_id, nameOf(c), c.address || '', c.city || '', c.zip || '', c.area || '', formatPhone(phoneOfC(c)), p.email_1 || '']; }), { sheet: 'ליסטע' });
}

// ---------- אירועים ----------
const events = () => [...(D.SbEvents || [])].sort((a, b) => (Number(a.ord) || 99) - (Number(b.ord) || 99) || String(a.date).localeCompare(String(b.date)));
const evName = (e) => (e ? `${e.day_label || ''}${e.heb_date ? ` ${e.heb_date}` : ''} · ${e.title || ''}` : '');
const evOptions = (sel, empty = '— אלע / קיין —') => `<option value="">${h(empty)}</option>${events().map((e) => `<option value="${h(e.event_id)}"${String(sel) === String(e.event_id) ? ' selected' : ''}>${h(evName(e))}</option>`).join('')}`;
function eventsHtml() {
  const ev = byId('SbEvents', V.ev);
  if (ev) return eventHtml(ev);
  return `<div class="sb-bar"><span class="sb-sp"></span><button type="button" class="sb-btn gold" id="sb-ev-new">＋ נייער אירוע</button></div>
    <div class="sb-evs">${events().map((e) => `<button type="button" class="sb-ev" data-ev="${h(e.event_id)}">
      <span class="sb-ev-day">${h(e.day_label || '')}<small>${h(e.heb_date || '')}${e.date ? ` · ${h(gDate(e.date))}` : ''}</small></span>
      <span class="sb-ev-body"><b>${h(e.title || '')}</b>${e.host ? `<span>${h(e.host)}</span>` : ''}${e.places ? `<span>${h(String(e.places).split('\n')[0])}</span>` : ''}</span>
      <span class="sb-ev-tag ${T(e.managed) ? 'on' : ''}">${T(e.managed) ? 'ביי אונז' : `ע"י ${h(e.managed_by || '—')}`}</span>
    </button>`).join('') || '<p class="sb-empty">נאך קיין אירועים</p>'}</div>`;
}
const gDate = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? `${Number(m[2])}/${Number(m[3])}` : ''; };
function eventHtml(e) {
  const managed = T(e.managed);
  const tabs = managed ? [['guests', '👥 איינגעלאדענע'], ['team', '🤝 עסקנים און ספקים'], ['sched', '🕰 סדר הזמנים'], ['info', '✎ פרטים']] : [['info', '✎ פרטים']];
  if (!tabs.some(([k]) => k === V.evTab)) V.evTab = tabs[0][0];
  return `<div class="sb-bar"><button type="button" class="sb-btn" id="sb-ev-back">→ אלע אירועים</button>
      <h2 class="sb-ev-title">${h(evName(e))}</h2></div>
    ${managed ? '' : `<div class="sb-note">דער אירוע ווערט נישט אנגעפירט דורך אונז — ${h(e.managed_by ? `ע"י ${e.managed_by}` : '')}${e.managed_phone ? ` · <span dir="ltr">${h(formatPhone(e.managed_phone))}</span>` : ''}</div>`}
    <nav class="sb-sub">${tabs.map(([k, l]) => `<button type="button" data-evtab="${k}" class="${V.evTab === k ? 'on' : ''}">${l}</button>`).join('')}</nav>
    <div id="sb-ev-body">${V.evTab === 'guests' ? guestsHtml(e) : V.evTab === 'team' ? teamHtml(e) : V.evTab === 'sched' ? schedHtml(e) : evFormHtml(e)}</div>`;
}
function evFormHtml(e) {
  const f = (k, l, type = 'text', ph = '') => `<label>${l}<input type="${type}" name="${k}" value="${h(e[k] || '')}" placeholder="${h(ph)}"></label>`;
  return `<form class="sb-form" id="sb-ev-form">
    ${f('day_label', 'טאג', 'text', 'מיטוואך ויחי')}${f('heb_date', 'דאטום (אידיש)', 'text', 'י"ג טבת')}${f('date', 'דאטום (ענגליש)', 'date')}
    ${f('title', 'נאמען פונעם אירוע', 'text', 'שבע ברכות')}${f('host', 'ע"י', 'text', 'ע"י כ"ק אדמו"ר …')}
    <label class="wide">פלעצער / אדרעסן<textarea name="places" rows="2">${h(e.places || '')}</textarea></label>
    ${f('times', 'צייטן', 'text', 'קבלת פנים 6:30 | חופה 7:30')}${f('ord', 'סדר (נומער)', 'number')}
    <label class="wide chk"><input type="checkbox" name="managed"${T(e.managed) ? ' checked' : ''}> ווערט אנגעפירט דורך אונז</label>
    <div class="wide sb-man" ${T(e.managed) ? 'hidden' : ''}>${f('managed_by', 'ווערט אנגעפירט דורך')}${f('managed_phone', 'טעלעפאן פון דעם וואס פירט אן', 'tel')}</div>
    <fieldset class="wide sb-src" ${T(e.managed) ? '' : 'hidden'}><legend>די איינגעלאדענע — פון וועלכע ליסטעס (מ'קען צייכענען עטליכע, אן כפילויות)</legend>
      ${[...listOptions(), ...splitIds(e.source).filter((k) => k.startsWith('l:')).map((k) => [k, listName(k)])].map(([k, n]) => `<label class="chk"><input type="checkbox" name="source" value="${h(k)}"${splitIds(e.source).includes(k) ? ' checked' : ''}> ${h(n)}</label>`).join('')}</fieldset>
    <label class="wide">הערה<textarea name="note" rows="2">${h(e.note || '')}</textarea></label>
    <div class="wide sb-acts"><button type="submit" class="sb-btn gold">✓ SAVE</button>
      ${e.event_id ? '<button type="button" class="sb-btn danger" id="sb-ev-del">🗑 אויסמעקן דעם אירוע</button>' : ''}</div>
  </form>`;
}
function wireEvForm(main, e) {
  const form = $('#sb-ev-form', main);
  if (!form) return;
  form.elements.managed.onchange = () => { $('.sb-man', form).hidden = form.elements.managed.checked; $('.sb-src', form).hidden = !form.elements.managed.checked; };
  form.onsubmit = (x) => { x.preventDefault(); run(async () => {
    const r = { ...e };
    ['day_label', 'heb_date', 'date', 'title', 'host', 'places', 'times', 'ord', 'managed_by', 'managed_phone', 'note'].forEach((k) => { r[k] = form.elements[k].value; });
    r.source = $$('input[name="source"]:checked', form).map((x) => x.value).join(',');
    r.managed = form.elements.managed.checked ? 'TRUE' : '';
    if (!r.title) { ui.toast('שרייבט א נאמען פונעם אירוע', 'error'); return; }
    if (!r.ord) r.ord = String(events().length + 1);
    const id = await save('SbEvents', r);
    V.ev = String(id); ui.toast('✓ SAVED'); draw();
  }); };
  $('#sb-ev-del', main)?.addEventListener('click', () => run(async () => {
    if (!confirm(`אויסמעקן "${evName(e)}"?`)) return;
    await remove('SbEvents', e); V.ev = ''; draw();
  }));
}

// ----- איינגעלאדענע (פאר אן אירוע וואס ווערט אנגעפירט דורך אונז) -----
const STATUS = [['', '—'], ['call', 'דארף מען אנרופן'], ['yes', 'קומט'], ['no', 'קומט נישט'], ['again', 'נישט געענטפערט – נאכאמאל רופן']];
const stLabel = (k) => (STATUS.find(([x]) => x === k) || ['', ''])[1];
const askanim = () => (D.SbAskanim || []).map((a) => ({ ...a, c: contactOf(a.contact_id) })).filter((a) => a.c).sort((a, b) => nameOf(a.c).localeCompare(nameOf(b.c), 'he'));
const askanName = (id) => nameOf(contactOf(id));
const askanOptions = (sel, empty = '—') => `<option value="">${h(empty)}</option>${askanim().map((a) => `<option value="${h(a.contact_id)}"${String(sel) === String(a.contact_id) ? ' selected' : ''}>${h(nameOf(a.c))}</option>`).join('')}`;
function guestRows(e) {
  const det = new Map((D.SbGuests || []).filter((g) => String(g.event_id) === String(e.event_id)).map((g) => [String(g.contact_id), g]));
  const ids = new Set(splitIds(e.source).flatMap((k) => membersOf(k).map((c) => String(c.contact_id))));
  det.forEach((g, id) => { if (T(g.added)) ids.add(id); if (T(g.removed)) ids.delete(id); });
  return [...ids].map((id) => ({ c: contactOf(id), g: det.get(id) || { event_id: e.event_id, contact_id: id } })).filter((r) => r.c)
    .sort((a, b) => String(a.c.last_name_he || a.c.last_name_en).localeCompare(String(b.c.last_name_he || b.c.last_name_en), 'he') || nameOf(a.c).localeCompare(nameOf(b.c), 'he'));
}
const N = (v) => Number(v) || 0;
function guestFilter(r) {
  const { f } = V; const g = r.g;
  return (!f.caller || String(g.caller) === f.caller || (f.caller === '-' && !g.caller))
    && (!f.status || (f.status === '-' ? !g.status : g.status === f.status))
    && (!f.call || (f.call === 'y' ? T(g.to_call) : !T(g.to_call)))
    && (!f.inv || (f.inv === 'y' ? T(g.invited) : !T(g.invited)))
    && matchQ(r.c, V.q);
}
function guestsHtml(e) {
  const all = guestRows(e);
  const rows = all.filter(guestFilter);
  const yes = all.filter((r) => r.g.status === 'yes');
  const sum = (k) => yes.reduce((s, r) => s + N(r.g[k]), 0);
  const cnt = (fn) => all.filter(fn).length;
  const sel = (id, opts, cur) => `<select id="${id}">${opts.map(([k, l]) => `<option value="${h(k)}"${k === cur ? ' selected' : ''}>${h(l)}</option>`).join('')}</select>`;
  const { f } = V;
  return `<div class="sb-sum">
      <div><b>${yes.length}</b><span>קומען</span></div>
      <div><b>${sum('men')}</b><span>מענער</span></div><div><b>${sum('women')}</b><span>פרויען</span></div>
      <div><b>${sum('boys')}</b><span>אינגלעך</span></div><div><b>${sum('girls')}</b><span>מיידלעך</span></div>
      <div><b>${sum('men') + sum('women') + sum('boys') + sum('girls')}</b><span>נפשות בסך הכל</span></div>
      <div class="dim"><b>${cnt((r) => r.g.status === 'no')}</b><span>קומען נישט</span></div>
      <div class="dim"><b>${cnt((r) => r.g.status === 'again')}</b><span>נישט געענטפערט</span></div>
      <div class="dim"><b>${cnt((r) => T(r.g.to_call) && !['yes', 'no'].includes(r.g.status))}</b><span>דארף מען נאך אנרופן</span></div>
      <div class="dim"><b>${all.length}</b><span>אויף דער ליסטע</span></div>
    </div>
    <div class="sb-bar sb-filters">
      <input type="search" id="sb-q" placeholder="זוכן…" value="${h(V.q)}">
      <label>ווער רופט ${sel('sb-f-caller', [['', 'אלע'], ['-', '— קיינער —'], ...askanim().map((a) => [String(a.contact_id), nameOf(a.c)])], f.caller)}</label>
      <label>סטאטוס ${sel('sb-f-status', [['', 'אלע'], ['-', '— נאך נישט —'], ...STATUS.slice(1)], f.status)}</label>
      <label>אנרופן ${sel('sb-f-call', [['', 'אלע'], ['y', 'יא'], ['n', 'ניין']], f.call)}</label>
      <label>איינגעלאדנט ${sel('sb-f-inv', [['', 'אלע'], ['y', 'יא'], ['n', 'ניין']], f.inv)}</label>
      <span class="sb-count">${rows.length} / ${all.length}</span>
      <span class="sb-sp"></span>
      <button type="button" class="sb-btn" id="sb-g-xl">⬇ עקסעל</button><button type="button" class="sb-btn" id="sb-g-pr">🖨 דרוקן</button>
    </div>
    <div class="sb-bar sb-evlists"><b>📋 ליסטעס פאר דעם אירוע:</b>${[...listOptions(), ...splitIds(e.source).filter((k) => k.startsWith('l:')).map((k) => [k, listName(k)])].map(([k, n]) => `<label class="sb-chip${splitIds(e.source).includes(k) ? ' on' : ''}"><input type="checkbox" data-evsrc="${h(k)}"${splitIds(e.source).includes(k) ? ' checked' : ''}> ${h(n)}</label>`).join('')}</div>
    <div class="sb-bar">➕ צולייגן א מענטש: ${pickerHtml('sb-g-add')}</div>
    <div class="sb-scroll"><table class="sb-t sb-guests"><thead><tr><th>נאמען</th><th>טעלעפאן</th><th title="באקומען אן איינלאדונג">איינגעלאדנט</th><th>אנרופן</th><th>ווער רופט</th><th>סטאטוס</th>
      <th>מענער</th><th>פרויען</th><th>אינגלעך</th><th>מיידלעך</th><th>הערה</th><th></th></tr></thead><tbody>
      ${rows.slice(0, V.shown).map((r) => { const g = r.g; const id = h(r.c.contact_id); return `<tr data-gid="${id}" class="st-${h(g.status || 'none')}">
        <td><a href="#" data-card="${id}">${h(nameOf(r.c))}</a><small>${h(addrOf(r.c))}</small></td>
        <td><input class="ph" data-f="phone" dir="ltr" value="${h(g.phone || formatPhone(phoneOfC(r.c)))}"></td>
        <td class="c"><input type="checkbox" data-f="invited"${T(g.invited) ? ' checked' : ''}></td>
        <td class="c"><input type="checkbox" data-f="to_call"${T(g.to_call) ? ' checked' : ''}></td>
        <td><select data-f="caller">${askanOptions(g.caller)}</select></td>
        <td><select data-f="status">${STATUS.map(([k, l]) => `<option value="${k}"${(g.status || '') === k ? ' selected' : ''}>${h(l)}</option>`).join('')}</select></td>
        ${['men', 'women', 'boys', 'girls'].map((k) => `<td><input type="number" min="0" class="n" data-f="${k}" value="${h(g[k] || '')}"></td>`).join('')}
        <td><textarea data-f="note" rows="1">${h(g.note || '')}</textarea></td>
        <td><button type="button" class="sb-x" data-grem="${id}" title="ארויסנעמען פון דעם אירוע">✕</button></td></tr>`; }).join('')}
    </tbody></table></div>
    ${rows.length > V.shown ? '<button type="button" class="sb-btn sb-more" id="sb-more">ווייזן מער…</button>' : ''}`;
}
async function saveGuest(e, contactId, set) {
  const cur = (D.SbGuests || []).find((g) => String(g.event_id) === String(e.event_id) && String(g.contact_id) === String(contactId));
  const r = { ...(cur || { event_id: e.event_id, contact_id: contactId }), ...set };
  await save('SbGuests', r);
}
function wireGuests(main, e) {
  const re = () => { draw(); };
  $('#sb-q', main).oninput = debounce((x) => { V.q = x.target.value; V.shown = 150; re(); keepFocus('sb-q'); }, 300);
  [['caller', 'sb-f-caller'], ['status', 'sb-f-status'], ['call', 'sb-f-call'], ['inv', 'sb-f-inv']].forEach(([k, id]) => { $(`#${id}`, main).onchange = (x) => { V.f[k] = x.target.value; V.shown = 150; re(); }; });
  $('#sb-more', main)?.addEventListener('click', () => { V.shown += 300; re(); });
  const filtered = () => guestRows(e).filter(guestFilter);
  const cols = ['נאמען', 'אדרעס', 'טעלעפאן', 'איינגעלאדנט', 'אנרופן', 'ווער רופט', 'סטאטוס', 'מענער', 'פרויען', 'אינגלעך', 'מיידלעך', 'הערה'];
  const vals = (r) => [nameOf(r.c), addrOf(r.c), r.g.phone || formatPhone(phoneOfC(r.c)), T(r.g.invited) ? '✓' : '', T(r.g.to_call) ? '✓' : '', askanName(r.g.caller), stLabel(r.g.status || ''), r.g.men || '', r.g.women || '', r.g.boys || '', r.g.girls || '', r.g.note || ''];
  $('#sb-g-xl', main).onclick = () => downloadXlsx(`${e.title} – איינגעלאדענע`, cols, filtered().map(vals), { sheet: 'איינגעלאדענע' });
  $('#sb-g-pr', main).onclick = () => printTable(`${evName(e)} – איינגעלאדענע${V.f.caller && V.f.caller !== '-' ? ` – ${askanName(V.f.caller)}` : ''}`, cols.filter((x) => x !== 'אדרעס'), filtered().map((r) => vals(r).filter((_, i) => i !== 1)));
  wirePicker('sb-g-add', (c) => run(async () => { await saveGuest(e, c.contact_id, { added: 'TRUE', removed: '' }); ui.toast(`✓ ${nameOf(c)}`); re(); }));
  $$('[data-evsrc]', main).forEach((cb) => { cb.onchange = () => run(async () => {
    const src = $$('[data-evsrc]:checked', main).map((x) => x.dataset.evsrc).join(',');
    await save('SbEvents', { ...byId('SbEvents', e.event_id), source: src }); V.shown = 150; re();
  }); });
  $$('tr[data-gid]', main).forEach((tr) => {
    const cid = tr.dataset.gid;
    const pending = {};
    const flush = debounce(() => run(async () => { const set = { ...pending }; Object.keys(pending).forEach((k) => delete pending[k]); await saveGuest(e, cid, set); tr.className = `st-${(D.SbGuests.find((g) => String(g.event_id) === String(e.event_id) && String(g.contact_id) === cid) || {}).status || 'none'}`; refreshSum(main, e); }), 700);
    $$('[data-f]', tr).forEach((el) => {
      el.addEventListener(el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input', () => {
        pending[el.dataset.f] = el.type === 'checkbox' ? (el.checked ? 'TRUE' : '') : el.value;
        if (el.dataset.f === 'status' && el.value === 'call' && !$('[data-f="to_call"]', tr).checked) { $('[data-f="to_call"]', tr).checked = true; pending.to_call = 'TRUE'; }
        flush();
      });
    });
  });
  $$('[data-grem]', main).forEach((b) => { b.onclick = () => run(async () => {
    const c = contactOf(b.dataset.grem);
    if (!confirm(`ארויסנעמען ${nameOf(c)} פון דעם אירוע?`)) return;
    await saveGuest(e, b.dataset.grem, { removed: 'TRUE', added: '' }); re();
  }); });
}
function refreshSum(main, e) {
  const box = $('.sb-sum', main);
  if (!box) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = guestsHtml(e);
  box.replaceWith($('.sb-sum', tmp));
}

// ----- עסקנים און ספקים אין אן אירוע -----
function teamHtml(e) {
  const eid = String(e.event_id);
  const vs = (D.SbVendors || []).filter((v) => splitIds(v.events).includes(eid));
  const others = (D.SbVendors || []).filter((v) => !splitIds(v.events).includes(eid));
  const callers = new Map();
  (D.SbGuests || []).filter((g) => String(g.event_id) === eid && g.caller).forEach((g) => callers.set(String(g.caller), (callers.get(String(g.caller)) || 0) + 1));
  const sched = (D.SbSchedule || []).filter((s) => String(s.event_id) === eid && s.askan);
  const ids = new Set([...callers.keys(), ...sched.map((s) => String(s.askan))]);
  return `<div class="sb-cols">
    <section class="sb-card"><h3>🤝 עסקנים ביי דעם אירוע</h3>
      ${[...ids].map((id) => `<div class="sb-li"><b>${h(askanName(id))}</b>${callers.get(id) ? `<span>📞 ${callers.get(id)} אנצורופן</span>` : ''}${sched.filter((s) => String(s.askan) === id).map((s) => `<span>🕰 ${h(s.time)} ${h(s.what)}</span>`).join('')}
        <button type="button" class="sb-link" data-askanview="${h(id)}">זיין בלאט ←</button></div>`).join('') || '<p class="sb-empty">נאך קיינער — מ\'שטעלט אריין "ווער רופט" ביי די איינגעלאדענע, אדער אן "אחראי" אין סדר הזמנים.</p>'}
    </section>
    <section class="sb-card"><h3>🏪 ספקים ביי דעם אירוע</h3>
      ${vs.map((v) => `<div class="sb-li"><b>${h(v.name)}</b>${v.service ? `<span>${h(v.service)}</span>` : ''}${v.phone ? `<span dir="ltr">${h(formatPhone(v.phone))}</span>` : ''}${v.email ? `<span dir="ltr">${h(v.email)}</span>` : ''}
        <button type="button" class="sb-x" data-unlink="${h(v.vendor_id)}" title="ארויסנעמען פון דעם אירוע">✕</button></div>`).join('') || '<p class="sb-empty">נאך קיין ספקים</p>'}
      ${others.length ? `<div class="sb-bar">➕ <select id="sb-link-v"><option value="">צולייגן א ספק…</option>${others.map((v) => `<option value="${h(v.vendor_id)}">${h(v.name)}${v.service ? ` – ${h(v.service)}` : ''}</option>`).join('')}</select></div>` : ''}
      <button type="button" class="sb-link" id="sb-go-vendors">כל די ספקים ←</button>
    </section></div>`;
}
function wireTeam(main, e) {
  const eid = String(e.event_id);
  $('#sb-link-v', main)?.addEventListener('change', (x) => run(async () => {
    const v = byId('SbVendors', x.target.value);
    if (!v) return;
    await save('SbVendors', { ...v, events: [...splitIds(v.events), eid].join(',') }); draw();
  }));
  $$('[data-unlink]', main).forEach((b) => { b.onclick = () => run(async () => {
    const v = byId('SbVendors', b.dataset.unlink);
    await save('SbVendors', { ...v, events: splitIds(v.events).filter((x) => x !== eid).join(',') }); draw();
  }); });
  $('#sb-go-vendors', main).onclick = () => { V.main = 'vendors'; draw(); };
}

// ----- סדר הזמנים -----
const timeKey = (t) => { const m = /(\d{1,2})[:.](\d{2})/.exec(String(t || '')); if (!m) return 9999; let hh = Number(m[1]); if (hh < 6) hh += 12; return hh * 60 + Number(m[2]); };
const schedOf = (e) => (D.SbSchedule || []).filter((s) => String(s.event_id) === String(e.event_id)).sort((a, b) => timeKey(a.time) - timeKey(b.time));
function schedHtml(e) {
  return `<div class="sb-bar"><span class="sb-sp"></span><button type="button" class="sb-btn" id="sb-s-pr">🖨 דרוקן</button>
      <button type="button" class="sb-btn gold" id="sb-s-add">＋ נייע שורה</button></div>
    ${editTable('SbSchedule', schedOf(e), [['time', 'שעה', 'text', 'sm'], ['what', 'וואס'], ['askan', 'אחראי', 'askan'], ['note', 'הערה', 'area']])}`;
}
function wireSched(main, e) {
  $('#sb-s-add', main).onclick = () => run(async () => { await save('SbSchedule', { event_id: e.event_id, time: '', what: '' }); draw(); });
  $('#sb-s-pr', main).onclick = () => printSchedule(e);
  wireEditTable(main, 'SbSchedule');
}

// ---------- לוח ימי השמחה ----------
function boardHtml() {
  return `<div class="sb-bar"><span class="sb-muted">דער לוח ווערט געבויט פון די אירועים (סדר, טאג, נאמען, ע"י, פלאץ און צייטן).</span><span class="sb-sp"></span>
      <button type="button" class="sb-btn gold" id="sb-b-pdf">⬇ PDF צום דרוקן</button></div>
    <div class="sb-board-wrap">${boardSheet(560)}</div>`;
}
/** דער לוח אויפן בלאנק. W = ברייט אין פיקסלען (דער בלאנק איז 1100×1699) */
function boardSheet(W) {
  const k = W / 1100;
  const evs = events();
  const rowsH = 820 * k; const each = Math.max(60 * k, Math.min(115 * k, rowsH / Math.max(1, evs.length)));
  const big = (e) => /חתונה|שבת/.test(e.title || '');
  return `<div class="sb-sheet" style="width:${W}px;height:${Math.round(1699 * k)}px">
    <img src="${BLANK}" alt="" class="sb-sheet-bg">
    <div class="sb-sheet-in" style="top:${Math.round(285 * k)}px;left:${Math.round(262 * k)}px;width:${Math.round(576 * k)}px">
      <div class="sb-sheet-bs" style="font-size:${Math.round(13 * k)}px">בעזהשי"ת</div>
      <div class="sb-sheet-h" style="font-size:${Math.round(54 * k)}px">לוח ימי השמחה</div>
      <table class="sb-sheet-t" style="font-size:${Math.round(20 * k)}px">${evs.map((e) => `<tr style="height:${Math.round(each)}px">
        <td class="d">${h(e.day_label || '')}<small>${h(e.heb_date || '')}</small></td>
        <td class="m"><b style="font-size:${big(e) ? 1.55 : 1.15}em">${h(e.title || '')}</b>${e.host ? `<span>${h(e.host)}</span>` : ''}${String(e.places || '').split('\n').filter(Boolean).map((p) => `<span class="pl">${h(p)}</span>`).join('')}${e.times ? `<span class="pl">${h(e.times)}</span>` : ''}</td></tr>`).join('')}</table>
    </div></div>`;
}
async function boardPdf() {
  const W = 1100; const Hh = 1699; const scale = 1.6;
  const jpg = await htmlToJpeg(`<style>${CSS}</style>${boardSheet(W).replace(/src="img\//g, `src="${location.origin}/img/`)}`, { widthIn: W / 96, heightIn: Hh / 96, scale, quality: 0.92 });
  const pdf = jpegsToPdf([{ ...jpg, pageW: 792, pageH: 1224 }], { margin: 0 });
  saveBlob(new Blob([pdf], { type: 'application/pdf' }), 'לוח ימי השמחה.pdf');
}
const saveBlob = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };

// ---------- מודעות און בילדער ----------
const KINDS = ['מודעה', 'בילד', 'איינלאדונג', 'שילד', 'אנדערע'];
const PRESS_ST = ['נאך נישט געשיקט', 'געשיקט', 'באשטעטיגט', 'ארויס'];
const SIGN_ST = ['אין צוגרייטונג', 'ביים דרוקער', 'גרייט', 'אויפגעהאנגען'];
const fileOptions = (sel) => `<option value="">—</option>${(D.SbFiles || []).map((f) => `<option value="${h(f.file_id)}"${String(sel) === String(f.file_id) ? ' selected' : ''}>${h(f.name)}</option>`).join('')}`;
const vendorOptions = (sel) => `<option value="">—</option>${(D.SbVendors || []).map((v) => `<option value="${h(v.vendor_id)}"${String(sel) === String(v.vendor_id) ? ' selected' : ''}>${h(v.name)}${v.service ? ` – ${h(v.service)}` : ''}</option>`).join('')}`;
function adsHtml() {
  const sub = [['files', '🗂 מאגר המודעות'], ['press', '📰 צייטונגען'], ['signs', '🪧 שילדן']];
  return `<nav class="sb-sub">${sub.map(([k, l]) => `<button type="button" data-ad="${k}" class="${V.ad === k ? 'on' : ''}">${l}</button>`).join('')}</nav>
    ${V.ad === 'files' ? filesHtml() : V.ad === 'press' ? pressHtml() : signsHtml()}`;
}
function filesHtml() {
  const list = [...(D.SbFiles || [])].reverse();
  const ids = list.filter((f) => isDrv(f.drive) && /^image\//.test(f.mime)).map((f) => String(f.drive).slice(4)).filter((id) => !imageOf(`drv:${id}`));
  if (ids.length) fetchImages(ids).then(() => { if (V.main === 'ads' && V.ad === 'files') draw(); });
  return `<div class="sb-bar"><label class="sb-btn gold sb-up">⬆ ארויפלייגן טעקעס<input type="file" id="sb-up" multiple accept="image/*,application/pdf" hidden></label>
      <span class="sb-muted">בילדער אדער PDF. זיי ווערן אפגעהיטן אין דרייב, און מ'זעט זיי נאר דא.</span></div>
    <div class="sb-files">${list.map((f) => { const img = /^image\//.test(f.mime) ? imageOf(f.drive) : ''; return `<div class="sb-file">
      <div class="sb-thumb">${img ? `<img src="${img}" alt="">` : `<span>${/pdf/.test(f.mime) ? 'PDF' : '…'}</span>`}</div>
      <input data-ff="name" data-id="${h(f.file_id)}" value="${h(f.name)}">
      <div class="sb-file-row"><select data-ff="kind" data-id="${h(f.file_id)}">${KINDS.map((k) => `<option${k === f.kind ? ' selected' : ''}>${k}</option>`).join('')}</select>
        <select data-ff="event_id" data-id="${h(f.file_id)}">${evOptions(f.event_id, '— אירוע —')}</select></div>
      <input data-ff="note" data-id="${h(f.file_id)}" value="${h(f.note || '')}" placeholder="הערה">
      <div class="sb-file-row"><button type="button" class="sb-btn" data-fdl="${h(f.file_id)}">⬇ ארונטערלאדן</button><button type="button" class="sb-x" data-fdel="${h(f.file_id)}" title="אויסמעקן">🗑</button></div>
    </div>`; }).join('') || '<p class="sb-empty">נאך קיין טעקעס</p>'}</div>`;
}
const readData = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
function wireFiles(main) {
  $('#sb-up', main).onchange = (x) => run(async () => {
    const files = [...x.target.files];
    for (const file of files) {
      if (file.size > 30 * 1024 * 1024) { ui.toast(`${file.name}: צו גרויס (ביז 30MB)`, 'error'); continue; }
      ui.toast(`⬆ ${file.name}…`);
      const data = await readData(file);
      const ref = await storeImage(data, file.name);
      if (!isDrv(ref)) throw new Error('ארויפלייגן אין דרייב איז נישט געלונגען — פרובירט נאכאמאל');
      await save('SbFiles', { name: file.name.replace(/\.[^.]+$/, ''), kind: /pdf/.test(file.type) ? 'מודעה' : 'בילד', drive: ref, mime: file.type, event_id: '', note: '' });
    }
    ui.toast('✓ ארויפגעלייגט'); draw();
  });
  const upd = debounce((id, k, v) => run(async () => { const f = byId('SbFiles', id); if (f) await save('SbFiles', { ...f, [k]: v }); }), 600);
  $$('[data-ff]', main).forEach((el) => el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => upd(el.dataset.id, el.dataset.ff, el.value)));
  $$('[data-fdl]', main).forEach((b) => { b.onclick = () => run(async () => downloadFile(byId('SbFiles', b.dataset.fdl))); });
  $$('[data-fdel]', main).forEach((b) => { b.onclick = () => run(async () => {
    const f = byId('SbFiles', b.dataset.fdel);
    if (!confirm(`אויסמעקן "${f.name}"?`)) return;
    await remove('SbFiles', f); draw();
  }); });
}
async function downloadFile(f) {
  if (!f || !isDrv(f.drive)) return;
  ui.toast('⬇ …');
  await fetchImages([String(f.drive).slice(4)]);
  const data = imageOf(f.drive);
  if (!data) throw new Error('די טעקע איז נישט געפונען');
  const ext = (/^data:([^;]+)/.exec(data)?.[1] || '').split('/')[1] || 'bin';
  const a = document.createElement('a'); a.href = data; a.download = `${f.name}.${ext === 'jpeg' ? 'jpg' : ext}`; a.click();
}
function pressHtml() {
  return `<div class="sb-bar"><span class="sb-sp"></span><button type="button" class="sb-btn" id="sb-t-xl">⬇ עקסעל</button><button type="button" class="sb-btn gold" id="sb-t-add">＋ נייע שורה</button></div>
    ${editTable('SbPress', D.SbPress || [], [['paper', 'צייטונג'], ['date', 'דאטום', 'date'], ['size', 'גרייס', 'text', 'sm'], ['file_id', 'מודעה', 'file'], ['price', 'פרייז', 'text', 'sm'],
      ['status', 'סטאטוס', PRESS_ST], ['contact', 'קאנטאקט אין דער צייטונג'], ['event_id', 'אירוע', 'event'], ['note', 'הערה', 'area']])}`;
}
function signsHtml() {
  return `<div class="sb-bar"><span class="sb-sp"></span><button type="button" class="sb-btn" id="sb-t-xl">⬇ עקסעל</button><button type="button" class="sb-btn gold" id="sb-t-add">＋ נייע שורה</button></div>
    ${editTable('SbSigns', D.SbSigns || [], [['what', 'וועלכער שילד'], ['file_id', 'טעקע', 'file'], ['size', 'גרייס', 'text', 'sm'], ['qty', 'וויפיל', 'text', 'sm'], ['place', 'וואו אויפהענגען'],
      ['printer', 'ווער דרוקט', 'vendor'], ['hanger', 'ווער הענגט אויף', 'askan'], ['status', 'סטאטוס', SIGN_ST], ['event_id', 'אירוע', 'event'], ['note', 'הערה', 'area']])}`;
}

// ---------- א טאבעלע וואס מ'רעדאגירט גלייך (ווי עקסעל) ----------
// cols: [key, label, type ('text'|'date'|'area'|'askan'|'event'|'file'|'vendor'|[options]), cls]
const TBL = {};
function editTable(tab, list, cols, { del = true, extra = null } = {}) {
  TBL[tab] = cols;
  const cell = (r, [k, , type, cls]) => {
    const v = r[k] ?? '';
    const a = `data-tf="${k}" data-id="${h(r[TABS[tab]])}"`;
    if (Array.isArray(type)) return `<select ${a}><option value=""></option>${type.map((o) => `<option${o === v ? ' selected' : ''}>${h(o)}</option>`).join('')}</select>`;
    if (type === 'askan') return `<select ${a}>${askanOptions(v)}</select>`;
    if (type === 'event') return `<select ${a}>${evOptions(v, '—')}</select>`;
    if (type === 'file') return `<select ${a}>${fileOptions(v)}</select>`;
    if (type === 'vendor') return `<select ${a}>${vendorOptions(v)}</select>`;
    if (type === 'sblist') return `<select ${a}><option value="">—</option>${listOptions().map(([k2, n]) => `<option value="${h(k2)}"${k2 === v ? ' selected' : ''}>${h(n)}</option>`).join('')}</select>`;
    if (type === 'area') return `<textarea ${a} rows="1">${h(v)}</textarea>`;
    return `<input ${a} type="${type === 'date' ? 'date' : 'text'}" class="${cls || ''}" value="${h(v)}"${/phone|email/.test(k) ? ' dir="ltr"' : ''}>`;
  };
  return `<div class="sb-scroll"><table class="sb-t sb-edit"><thead><tr>${cols.map(([, l]) => `<th>${h(l)}</th>`).join('')}${extra ? '<th></th>' : ''}${del ? '<th></th>' : ''}</tr></thead><tbody>
    ${list.map((r) => `<tr>${cols.map((c) => `<td>${cell(r, c)}</td>`).join('')}${extra ? `<td>${extra(r)}</td>` : ''}${del ? `<td><button type="button" class="sb-x" data-tdel="${h(r[TABS[tab]])}" data-tab="${tab}" title="אויסמעקן">✕</button></td>` : ''}</tr>`).join('')
    || `<tr><td colspan="${cols.length + 1}" class="sb-empty">נאך גארנישט</td></tr>`}</tbody></table></div>`;
}
function wireEditTable(main, tab) {
  const pend = new Map();
  const flush = debounce(() => run(async () => {
    const todo = [...pend.entries()]; pend.clear();
    for (const [id, set] of todo) { const r = byId(tab, id); if (r) await save(tab, { ...r, ...set }); }
  }), 700);
  $$(`[data-tf]`, main).forEach((el) => {
    el.addEventListener(el.tagName === 'SELECT' || el.type === 'date' ? 'change' : 'input', () => {
      const set = pend.get(el.dataset.id) || {}; set[el.dataset.tf] = el.value; pend.set(el.dataset.id, set); flush();
    });
  });
  $$(`[data-tdel][data-tab="${tab}"]`, main).forEach((b) => { b.onclick = () => run(async () => {
    if (!confirm('אויסמעקן די שורה?')) return;
    const r = byId(tab, b.dataset.tdel); if (r) await remove(tab, r); draw();
  }); });
  const add = $('#sb-t-add', main);
  if (add) add.onclick = () => run(async () => { await save(tab, {}); draw(); });
  const xl = $('#sb-t-xl', main);
  if (xl) xl.onclick = () => { const cols = TBL[tab]; downloadXlsx(tab.replace(/^Sb/, ''), cols.map(([, l]) => l), (D[tab] || []).map((r) => cols.map(([k, , type]) => plain(r[k], type)))); };
}
const plain = (v, type) => (type === 'askan' ? askanName(v) : type === 'event' ? evName(byId('SbEvents', v)) : type === 'file' ? (byId('SbFiles', v)?.name || '') : type === 'vendor' ? (byId('SbVendors', v)?.name || '') : type === 'sblist' ? listName(v) : v ?? '');

// ---------- עסקנים ----------
function askanimHtml() {
  return `<div class="sb-bar">➕ צולייגן אן עסקן (פון די כרטיסן): ${pickerHtml('sb-a-add')}</div>
    <div class="sb-scroll"><table class="sb-t sb-edit"><thead><tr><th>עסקן</th><th>טעלעפאן</th><th>תפקיד</th><th>הערה</th><th></th><th></th></tr></thead><tbody>
    ${askanim().map((a) => `<tr><td><a href="#" data-card="${h(a.contact_id)}">${h(nameOf(a.c))}</a></td><td dir="ltr">${h(formatPhone(phoneOfC(a.c)))}</td>
      <td><input data-tf="role" data-id="${h(a.askan_id)}" value="${h(a.role || '')}"></td><td><textarea data-tf="note" data-id="${h(a.askan_id)}" rows="1">${h(a.note || '')}</textarea></td>
      <td><button type="button" class="sb-link" data-askanview="${h(a.contact_id)}">זיין בלאט ←</button></td>
      <td><button type="button" class="sb-x" data-tdel="${h(a.askan_id)}" data-tab="SbAskanim" title="ארויסנעמען">✕</button></td></tr>`).join('') || '<tr><td colspan="6" class="sb-empty">נאך קיין עסקנים</td></tr>'}
    </tbody></table></div>`;
}
function wireAskanim(main) {
  wirePicker('sb-a-add', (c) => run(async () => {
    if ((D.SbAskanim || []).some((a) => String(a.contact_id) === String(c.contact_id))) { ui.toast('ער איז שוין אן עסקן'); return; }
    await save('SbAskanim', { contact_id: c.contact_id, role: '', note: '' }); draw();
  }));
  wireEditTable(main, 'SbAskanim');
}

// ---------- ספקים ----------
function vendorsHtml() {
  const q = String(V.q || '').toLowerCase();
  const list = (D.SbVendors || []).filter((v) => !q || `${v.name} ${v.service} ${v.phone} ${v.email}`.toLowerCase().includes(q));
  return `<div class="sb-bar"><input type="search" id="sb-q" placeholder="זוכן (נאמען, סוג שירות…)" value="${h(V.q)}"><span class="sb-sp"></span>
      <button type="button" class="sb-btn" id="sb-t-xl">⬇ עקסעל</button><button type="button" class="sb-btn gold" id="sb-t-add">＋ נייער ספק</button></div>
    ${editTable('SbVendors', list, [['name', 'נאמען'], ['service', 'סוג שירות'], ['phone', 'טעלעפאן'], ['phone2', 'נאך א טעלעפאן'], ['office_phone', 'אפיס'], ['email', 'אימעיל'], ['email2', 'נאך אן אימעיל'], ['note', 'הערה', 'area']])}
    <h3 class="sb-h3">אויף וועלכע אירועים</h3>
    <div class="sb-scroll"><table class="sb-t"><thead><tr><th>ספק</th>${events().map((e) => `<th title="${h(evName(e))}">${h(e.day_label || '')}<br><small>${h(e.title || '')}</small></th>`).join('')}</tr></thead><tbody>
      ${list.map((v) => `<tr><td>${h(v.name || '')}</td>${events().map((e) => `<td class="c"><input type="checkbox" data-vev="${h(v.vendor_id)}" data-e="${h(e.event_id)}"${splitIds(v.events).includes(String(e.event_id)) ? ' checked' : ''}></td>`).join('')}</tr>`).join('')}
    </tbody></table></div>`;
}
function wireVendors(main) {
  $('#sb-q', main).oninput = debounce((x) => { V.q = x.target.value; draw(); keepFocus('sb-q'); }, 300);
  wireEditTable(main, 'SbVendors');
  $$('[data-vev]', main).forEach((cb) => { cb.onchange = () => run(async () => {
    const v = byId('SbVendors', cb.dataset.vev); const s = new Set(splitIds(v.events));
    if (cb.checked) s.add(cb.dataset.e); else s.delete(cb.dataset.e);
    await save('SbVendors', { ...v, events: [...s].join(',') });
  }); });
}

// ---------- אויפגאבעס ----------
const TASK_ST = ['אפן', 'מען ארבעט דערויף', 'פארטיג'];
const taskCols = [['what', 'וואס מ\'דארף טון', 'area'], ['askan', 'אחראי', 'askan'], ['event_id', 'אירוע', 'event'], ['due', 'ביז ווען', 'date'], ['status', 'סטאטוס', TASK_ST], ['list_id', 'ליסטע', 'sblist'], ['note', 'הערה', 'area']];
// ----- אן אויפגאבע מיט א ליסטע: יעדער מענטש מיט V (געטון) און הערה -----
const itemsOf = (t) => new Map((D.SbTaskItems || []).filter((x) => String(x.task_id) === String(t.task_id)).map((x) => [String(x.contact_id), x]));
function taskProgress(t) {
  if (!t.list_id) return null;
  const mem = membersOf(t.list_id); const it = itemsOf(t);
  return { total: mem.length, done: mem.filter((c) => T(it.get(String(c.contact_id))?.done)).length };
}
const progHtml = (t) => { const p = taskProgress(t); return p ? `<button type="button" class="sb-btn sb-prog" data-topen="${h(t.task_id)}">📋 ${p.done}/${p.total}</button>` : ''; };
function taskOneHtml() {
  const t = byId('SbTasks', V.tid);
  if (!t) { V.task = 'all'; return allTasksHtml(); }
  const it = itemsOf(t);
  const mem = sortC(membersOf(t.list_id || ''));
  const rows = mem.filter((c) => matchQ(c, V.q) && (!V.f.status || (V.f.status === 'left' ? !T(it.get(String(c.contact_id))?.done) : T(it.get(String(c.contact_id))?.done))));
  const done = mem.filter((c) => T(it.get(String(c.contact_id))?.done)).length;
  return `<div class="sb-bar"><button type="button" class="sb-btn" id="sb-t-back">→ צוריק</button><h3 class="sb-lt">${h(t.what || '')}</h3>
      <span class="sb-muted">${h(askanName(t.askan))}${t.event_id ? ` · ${h(evName(byId('SbEvents', t.event_id)))}` : ''} · ${h(listName(t.list_id))}</span></div>
    <div class="sb-sum"><div><b>${done}</b><span>געטון</span></div><div class="dim"><b>${mem.length - done}</b><span>בלייבט</span></div><div class="dim"><b>${mem.length}</b><span>אויף דער ליסטע</span></div></div>
    <div class="sb-bar"><input type="search" id="sb-q" placeholder="זוכן…" value="${h(V.q)}">
      <label>ווייזן <select id="sb-ti-f"><option value="">אלע</option><option value="left"${V.f.status === 'left' ? ' selected' : ''}>נאר וואס בלייבט</option><option value="done"${V.f.status === 'done' ? ' selected' : ''}>נאר געטון</option></select></label>
      <span class="sb-sp"></span><button type="button" class="sb-btn" id="sb-ti-pr">🖨 דרוקן</button></div>
    <div class="sb-scroll"><table class="sb-t sb-guests"><thead><tr><th>✓</th><th>נאמען</th><th>טעלעפאן</th><th>הערה</th></tr></thead><tbody>
      ${rows.slice(0, V.shown).map((c) => { const x = it.get(String(c.contact_id)) || {}; return `<tr data-ti="${h(c.contact_id)}" class="${T(x.done) ? 'st-yes' : ''}"><td class="c"><input type="checkbox" data-tif="done"${T(x.done) ? ' checked' : ''}></td>
        <td><a href="#" data-card="${h(c.contact_id)}">${h(nameOf(c))}</a><small>${h(addrOf(c))}</small></td><td dir="ltr">${h(formatPhone(phoneOfC(c)))}</td>
        <td><textarea data-tif="note" rows="1">${h(x.note || '')}</textarea></td></tr>`; }).join('') || '<tr><td colspan="4" class="sb-empty">קיינער</td></tr>'}
    </tbody></table></div>
    ${rows.length > V.shown ? '<button type="button" class="sb-btn sb-more" id="sb-more">ווייזן מער…</button>' : ''}`;
}
function wireTaskOne(main) {
  const t = byId('SbTasks', V.tid);
  $('#sb-t-back', main).onclick = () => { V.task = V.taskBack || 'all'; V.q = ''; V.f.status = ''; draw(); };
  if (!t) return;
  $('#sb-q', main).oninput = debounce((e) => { V.q = e.target.value; draw(); keepFocus('sb-q'); }, 300);
  $('#sb-ti-f', main).onchange = (e) => { V.f.status = e.target.value; draw(); };
  $('#sb-more', main)?.addEventListener('click', () => { V.shown += 300; draw(); });
  $('#sb-ti-pr', main).onclick = () => { const it = itemsOf(t); printTable(`${t.what} – ${listName(t.list_id)}`, ['✓', 'נאמען', 'אדרעס', 'טעלעפאן', 'הערה'], sortC(membersOf(t.list_id)).map((c) => { const x = it.get(String(c.contact_id)) || {}; return [T(x.done) ? '✓' : '', nameOf(c), addrOf(c), formatPhone(phoneOfC(c)), x.note || '']; })); };
  $$('tr[data-ti]', main).forEach((tr) => {
    const cid = tr.dataset.ti; const pend = {};
    const flush = debounce(() => run(async () => {
      const set = { ...pend }; Object.keys(pend).forEach((k) => delete pend[k]);
      const cur = (D.SbTaskItems || []).find((x) => String(x.task_id) === String(t.task_id) && String(x.contact_id) === cid);
      await save('SbTaskItems', { ...(cur || { task_id: t.task_id, contact_id: cid }), ...set });
      tr.className = T(byId('SbTaskItems', (D.SbTaskItems || []).find((x) => String(x.task_id) === String(t.task_id) && String(x.contact_id) === cid)?.item_id)?.done) ? 'st-yes' : '';
    }), 600);
    $$('[data-tif]', tr).forEach((el) => el.addEventListener(el.type === 'checkbox' ? 'change' : 'input', () => { pend[el.dataset.tif] = el.type === 'checkbox' ? (el.checked ? 'TRUE' : '') : el.value; flush(); }));
  });
}
const tasksSorted = (list) => [...list].sort((a, b) => (a.status === 'פארטיג') - (b.status === 'פארטיג') || String(a.due || '9').localeCompare(String(b.due || '9')));
function tasksHtml() {
  const sub = [['all', '📋 אלע אויפגאבעס'], ['askan', '👤 לויט עסקן']];
  return `<nav class="sb-sub">${sub.map(([k, l]) => `<button type="button" data-task="${k}" class="${V.task === k ? 'on' : ''}">${l}</button>`).join('')}</nav>
    ${V.task === 'one' ? taskOneHtml() : V.task === 'askan' ? askanPageHtml() : allTasksHtml()}`;
}
function allTasksHtml() {
  const { f } = V;
  const list = tasksSorted((D.SbTasks || []).filter((t) => (!f.caller || String(t.askan) === f.caller) && (!f.status || t.status === f.status || (f.status === '-' && !t.status))
    && (!f.inv || String(t.event_id) === f.inv)));
  return `<div class="sb-bar sb-filters">
      <label>אחראי <select id="sb-tf-a"><option value="">אלע</option>${askanim().map((a) => `<option value="${h(a.contact_id)}"${f.caller === String(a.contact_id) ? ' selected' : ''}>${h(nameOf(a.c))}</option>`).join('')}</select></label>
      <label>אירוע <select id="sb-tf-e">${evOptions(f.inv, 'אלע')}</select></label>
      <label>סטאטוס <select id="sb-tf-s"><option value="">אלע</option>${TASK_ST.map((s) => `<option${f.status === s ? ' selected' : ''}>${s}</option>`).join('')}</select></label>
      <span class="sb-count">${list.length}</span><span class="sb-sp"></span>
      <button type="button" class="sb-btn" id="sb-t-xl">⬇ עקסעל</button><button type="button" class="sb-btn gold" id="sb-t-add">＋ נייע אויפגאבע</button></div>
    ${editTable('SbTasks', list, taskCols, { extra: progHtml })}`;
}
function askanPageHtml() {
  const id = V.askan || String(askanim()[0]?.contact_id || '');
  V.askan = id;
  if (!id) return '<p class="sb-empty">נאך קיין עסקנים — לייגט צו אין "עסקנים".</p>';
  const mine = tasksSorted((D.SbTasks || []).filter((t) => String(t.askan) === id || splitIds(t.helpers).includes(id)));
  const others = tasksSorted((D.SbTasks || []).filter((t) => String(t.askan) !== id && !splitIds(t.helpers).includes(id) && t.status !== 'פארטיג'));
  const calls = (D.SbGuests || []).filter((g) => String(g.caller) === id);
  const byEv = new Map();
  calls.forEach((g) => { const k = String(g.event_id); if (!byEv.has(k)) byEv.set(k, []); byEv.get(k).push(g); });
  const sched = (D.SbSchedule || []).filter((s) => String(s.askan) === id);
  const evOf = (eid) => byId('SbEvents', eid);
  return `<div class="sb-bar"><label>עסקן: <select id="sb-askan">${askanim().map((a) => `<option value="${h(a.contact_id)}"${String(a.contact_id) === id ? ' selected' : ''}>${h(nameOf(a.c))}</option>`).join('')}</select></label>
      <span class="sb-sp"></span><button type="button" class="sb-btn" id="sb-askan-pr">🖨 דרוקן זיין בלאט</button></div>
    <div class="sb-cols">
      <section class="sb-card"><h3>📋 זיינע אויפגאבעס</h3>
        ${mine.map((t) => `<div class="sb-li ${t.status === 'פארטיג' ? 'done' : ''}"><b>${h(t.what || '')}</b>
          <span>${t.event_id ? h(evName(evOf(t.event_id))) : ''}${t.due ? ` · ביז ${h(gDate(t.due))}` : ''}</span>
          ${String(t.askan) !== id ? `<span class="sb-muted">העלפט פאר ${h(askanName(t.askan))}</span>` : ''}
          ${progHtml(t)}<select data-tst="${h(t.task_id)}">${TASK_ST.map((s) => `<option${(t.status || 'אפן') === s ? ' selected' : ''}>${s}</option>`).join('')}</select></div>`).join('') || '<p class="sb-empty">קיין אויפגאבעס</p>'}
      </section>
      <section class="sb-card"><h3>📞 🕰 וואס ער האט נאך</h3>
        ${[...byEv.entries()].map(([eid, gs]) => `<div class="sb-li"><b>📞 ${h(evName(evOf(eid)))}</b>
          <span>${gs.length} אנצורופן · ${gs.filter((g) => ['yes', 'no'].includes(g.status)).length} פארטיג · ${gs.filter((g) => !['yes', 'no'].includes(g.status)).length} נאך</span>
          <button type="button" class="sb-link" data-callsof="${h(eid)}">די ליסטע ←</button></div>`).join('')}
        ${sched.map((s) => `<div class="sb-li"><b>🕰 ${h(s.time || '')} · ${h(s.what || '')}</b><span>${h(evName(evOf(s.event_id)))}</span></div>`).join('')}
        ${!byEv.size && !sched.length ? '<p class="sb-empty">גארנישט</p>' : ''}
      </section>
    </div>
    <h3 class="sb-h3">🤝 די אויפגאבעס פון אלע — מ'קען העלפן</h3>
    <div class="sb-scroll"><table class="sb-t"><thead><tr><th>וואס</th><th>אחראי</th><th>אירוע</th><th>ביז ווען</th><th>סטאטוס</th><th></th></tr></thead><tbody>
      ${others.map((t) => `<tr><td>${h(t.what || '')}</td><td>${h(askanName(t.askan))}</td><td>${h(evName(evOf(t.event_id)))}</td><td>${h(gDate(t.due))}</td><td>${h(t.status || 'אפן')}</td>
        <td><button type="button" class="sb-btn" data-help="${h(t.task_id)}">🙋 איך וועל העלפן</button></td></tr>`).join('') || '<tr><td colspan="6" class="sb-empty">קיין אפענע אויפגאבעס</td></tr>'}
    </tbody></table></div>`;
}
function wireTasks(main) {
  $$('[data-topen]', main).forEach((b) => { b.onclick = () => { V.taskBack = V.task; V.task = 'one'; V.tid = b.dataset.topen; V.q = ''; V.f.status = ''; V.shown = 150; draw(); }; });
  if (V.task === 'one') { wireTaskOne(main); return; }
  if (V.task === 'all') {
    $('#sb-tf-a', main).onchange = (x) => { V.f.caller = x.target.value; draw(); };
    $('#sb-tf-e', main).onchange = (x) => { V.f.inv = x.target.value; draw(); };
    $('#sb-tf-s', main).onchange = (x) => { V.f.status = x.target.value; draw(); };
    wireEditTable(main, 'SbTasks');
    const add = $('#sb-t-add', main);
    add.onclick = () => run(async () => { await save('SbTasks', { status: 'אפן', askan: V.f.caller || '', event_id: V.f.inv || '' }); draw(); });
    return;
  }
  $('#sb-askan', main)?.addEventListener('change', (x) => { V.askan = x.target.value; draw(); });
  $('#sb-askan-pr', main)?.addEventListener('click', () => printAskan(V.askan));
  $$('[data-tst]', main).forEach((s) => { s.onchange = () => run(async () => { const t = byId('SbTasks', s.dataset.tst); await save('SbTasks', { ...t, status: s.value }); draw(); }); });
  $$('[data-help]', main).forEach((b) => { b.onclick = () => run(async () => {
    const t = byId('SbTasks', b.dataset.help);
    await save('SbTasks', { ...t, helpers: [...new Set([...splitIds(t.helpers), V.askan])].join(',') });
    ui.toast(`✓ ${askanName(V.askan)} העלפט`); draw();
  }); });
  $$('[data-callsof]', main).forEach((b) => { b.onclick = () => { V.main = 'events'; V.ev = b.dataset.callsof; V.evTab = 'guests'; V.f = { caller: V.askan, status: '', call: '', inv: '' }; V.q = ''; draw(); }; });
}

// ---------- דרוקן ----------
function printWin(title, body, extraCss = '') {
  const w = window.open('', '_blank');
  if (!w) { ui.toast('דער בלעטער האט נישט געלאזט עפענען א פענצטער — ערלויבט פאפ-אפס', 'error'); return; }
  w.document.write(`<!doctype html><html lang="yi" dir="rtl"><head><meta charset="utf-8"><title>${h(title)}</title>
    <style>body{font-family:'Frank Ruhl Libre','David',serif;color:#0b1733;margin:18px}
    .ph{display:flex;align-items:center;gap:14px;border-bottom:3px double #b8902f;padding-bottom:8px;margin-bottom:12px}.ph img{height:90px}.ph h1{margin:0;font-size:24px}
    table{border-collapse:collapse;width:100%;font-size:13px}th,td{border:1px solid #b8902f;padding:4px 6px;text-align:right;vertical-align:top}th{background:#f3e7cc}
    @media print{@page{margin:12mm}}${extraCss}</style></head><body>
    <div class="ph"><img src="${location.origin}/img/simcha-logo.png" alt=""><h1>${h(title)}</h1></div>${body}
    <script>window.onload=function(){setTimeout(function(){window.print()},300)}<\/script></body></html>`);
  w.document.close();
}
function printTable(title, head, rows) {
  printWin(title, `<table><thead><tr>${head.map((x) => `<th>${h(x)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((x) => `<td>${h(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
}
function printSchedule(e) {
  printTable(`${evName(e)} – סדר הזמנים`, ['שעה', 'וואס', 'אחראי', 'הערה'], schedOf(e).map((s) => [s.time, s.what, askanName(s.askan), s.note]));
}
function printAskan(id) {
  if (!id) return;
  const tasks = tasksSorted((D.SbTasks || []).filter((t) => String(t.askan) === String(id) || splitIds(t.helpers).includes(String(id))));
  const calls = (D.SbGuests || []).filter((g) => String(g.caller) === String(id));
  const sched = (D.SbSchedule || []).filter((s) => String(s.askan) === String(id));
  const T1 = (head, rows) => (rows.length ? `<table><thead><tr>${head.map((x) => `<th>${h(x)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((x) => `<td>${h(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p>—</p>');
  printWin(`${askanName(id)} – שמחת בית אונגוואר`, `<h2>אויפגאבעס</h2>${T1(['וואס', 'אירוע', 'ביז ווען', 'סטאטוס'], tasks.map((t) => [t.what, evName(byId('SbEvents', t.event_id)), gDate(t.due), t.status || 'אפן']))}
    <h2>סדר הזמנים</h2>${T1(['שעה', 'וואס', 'אירוע'], sched.map((s) => [s.time, s.what, evName(byId('SbEvents', s.event_id))]))}
    <h2>אנצורופן</h2>${T1(['אירוע', 'נאמען', 'טעלעפאן', 'סטאטוס', 'מענער', 'פרויען', 'אינגלעך', 'מיידלעך', 'הערה'], calls.map((g) => { const c = contactOf(g.contact_id); return [evName(byId('SbEvents', g.event_id)), nameOf(c), g.phone || formatPhone(phoneOfC(c)), stLabel(g.status || ''), g.men || '', g.women || '', g.boys || '', g.girls || '', g.note || '']; }))}`);
}

// ---------- דער בלאט ----------
const MAIN = [['lists', '📋', 'ליסטעס'], ['events', '🎉', 'אירועים'], ['board', '📜', 'לוח ימי השמחה'], ['ads', '🖼', 'מודעות און בילדער'], ['tasks', '✅', 'אויפגאבעס'], ['askanim', '🤝', 'עסקנים'], ['vendors', '🏪', 'ספקים']];
function folderCount(k) {
  if (k === 'lists') return `${sbLists().length + 1} ליסטעס`;
  if (k === 'events') return `${events().length} אירועים`;
  if (k === 'board') return `${events().length} טעג`;
  if (k === 'ads') return `${(D.SbFiles || []).length} טעקעס`;
  if (k === 'tasks') { const n = (D.SbTasks || []).filter((t) => t.status !== 'פארטיג').length; return n ? `${n} אפענע` : 'קיין אפענע'; }
  if (k === 'askanim') return `${askanim().length} עסקנים`;
  return `${(D.SbVendors || []).length} ספקים`;
}
const foldersHtml = () => `<div class="sb-folders">${MAIN.map(([k, ic, l]) => `<button type="button" class="sb-folder" data-main="${k}"><span class="sb-folder-ic">${ic}</span><b>${h(l)}</b><small>${h(folderCount(k))}</small></button>`).join('')}</div>`;
const tableHtml = (head, rows) => `<div class="sb-scroll"><table class="sb-t"><thead><tr>${head.map((x) => `<th>${h(x)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${head.length}" class="sb-empty">ליידיג</td></tr>`}</tbody></table></div>`;
export async function renderSimchaBeis() {
  const main = document.getElementById('simchabeis-main');
  if (!main) return;
  injectCss();
  document.body.classList.add('sb-mode');
  // ⟲ רעפרעש / "צוריק" אין בראוזער: צוריק צום זעלבן ארט אין SBU (נישט צום לאבי)
  const hs = history.state;
  if (hs && hs.v === 'simchabeis' && hs.sb) Object.assign(V, hs.sb);
  if (!loaded) {
    main.innerHTML = `<div class="sb-page">${headHtml()}<p class="sb-empty">לאדט…</p></div>`;
    $('#sb-home', main).onclick = () => ui.showView('lobby');
    try { await ensure(); } catch (e) { main.innerHTML = `<div class="sb-page">${headHtml()}<p class="sb-empty">${h(ui.friendlyError(e))}</p></div>`; $('#sb-home', main).onclick = () => ui.showView('lobby'); return; }
  }
  draw();
}
const headHtml = () => `<header class="sb-head"><img src="${LOGO}" alt="" class="sb-logo"><div class="sb-title"><h1>שמחת בית אונגוואר</h1><span>ארגאניזאציע פאר די גבאים</span></div>
  <span class="sb-sp"></span><button type="button" class="sb-btn" id="sb-reload" title="לאדן פון ניי">⟳</button><button type="button" class="sb-btn" id="sb-home" title="צוריק צום אתר">🏠 צום אתר</button></header>`;
// 🧭 יעדער שריט אין SBU ווערט א שריט אין בראוזער — "צוריק" גייט צום פריערדיגן ארט אין SBU
const navOf = () => ({ main: V.main, sbl: V.sbl, ev: V.ev, evTab: V.evTab, ad: V.ad, task: V.task, tid: V.tid, askan: V.askan, taskBack: V.taskBack || '' });
function syncHist() {
  const hs = history.state;
  if (!hs || hs.v !== 'simchabeis') return;
  const nav = navOf();
  const url = location.pathname + '?go=sb';
  if (!hs.sb) { history.replaceState({ ...hs, sb: nav }, '', url); return; }
  if (JSON.stringify(hs.sb) !== JSON.stringify(nav)) history.pushState({ ...hs, sb: nav }, '', url);
}
function draw() {
  const main = document.getElementById('simchabeis-main');
  if (!main) return;
  setTimeout(syncHist, 0);
  if (V.main === 'home') {
    main.innerHTML = `<div class="sb-page sb-home">${headHtml()}${foldersHtml()}</div>`;
    $('#sb-home', main).onclick = () => ui.showView('lobby');
    $('#sb-reload', main).onclick = () => run(async () => { loaded = false; await ensure(); draw(); ui.toast('✓'); });
    $$('[data-main]', main).forEach((b) => { b.onclick = () => { V.main = b.dataset.main; V.q = ''; V.shown = 150; V.ev = ''; V.sbl = ''; V.pool = ''; V.task = V.task === 'one' ? 'all' : V.task; V.f = { caller: '', status: '', call: '', inv: '' }; draw(); }; });
    return;
  }
  const cur = MAIN.find(([k]) => k === V.main) || MAIN[0];
  const body = V.main === 'lists' ? listsHtml() : V.main === 'events' ? eventsHtml() : V.main === 'board' ? boardHtml() : V.main === 'ads' ? adsHtml()
    : V.main === 'tasks' ? tasksHtml() : V.main === 'askanim' ? askanimHtml() : vendorsHtml();
  main.innerHTML = `<div class="sb-page">${headHtml()}
    <div class="sb-crumb"><button type="button" class="sb-btn gold" id="sb-folders">→ צוריק צו די טעקעס</button><h2><span>${cur[1]}</span> ${h(cur[2])}</h2></div>
    <div class="sb-body">${body}</div></div>`;
  $('#sb-home', main).onclick = () => ui.showView('lobby');
  $('#sb-reload', main).onclick = () => run(async () => { loaded = false; await ensure(); draw(); ui.toast('✓'); });
  $('#sb-folders', main).onclick = () => { V.main = 'home'; V.ev = ''; V.q = ''; draw(); };
  $$('[data-card]', main).forEach((a) => { a.onclick = (x) => { x.preventDefault(); ui.openCard?.(a.dataset.card); }; });
  $$('[data-askanview]', main).forEach((b) => { b.onclick = () => { V.main = 'tasks'; V.task = 'askan'; V.askan = b.dataset.askanview; draw(); }; });
  if (V.main === 'lists') wireLists(main);
  if (V.main === 'events') {
    const e = byId('SbEvents', V.ev);
    if (!e) {
      $$('[data-ev]', main).forEach((b) => { b.onclick = () => { V.ev = b.dataset.ev; V.evTab = 'guests'; V.q = ''; V.shown = 150; V.f = { caller: '', status: '', call: '', inv: '' }; draw(); }; });
      $('#sb-ev-new', main).onclick = () => run(async () => { const id = await save('SbEvents', { title: 'נייער אירוע', ord: String(events().length + 1), managed: 'TRUE', source: WEDDING }); V.ev = String(id); V.evTab = 'info'; draw(); });
    } else {
      $('#sb-ev-back', main).onclick = () => { V.ev = ''; draw(); };
      $$('[data-evtab]', main).forEach((b) => { b.onclick = () => { V.evTab = b.dataset.evtab; V.q = ''; V.shown = 150; draw(); }; });
      if (V.evTab === 'guests') wireGuests(main, e);
      if (V.evTab === 'team') wireTeam(main, e);
      if (V.evTab === 'sched') wireSched(main, e);
      if (V.evTab === 'info') wireEvForm(main, e);
    }
  }
  if (V.main === 'board') $('#sb-b-pdf', main).onclick = () => run(async () => { ui.toast('⏳ …'); await boardPdf(); });
  if (V.main === 'ads') {
    $$('[data-ad]', main).forEach((b) => { b.onclick = () => { V.ad = b.dataset.ad; draw(); }; });
    if (V.ad === 'files') wireFiles(main); else wireEditTable(main, V.ad === 'press' ? 'SbPress' : 'SbSigns');
  }
  if (V.main === 'tasks') { $$('[data-task]', main).forEach((b) => { b.onclick = () => { V.task = b.dataset.task; draw(); }; }); wireTasks(main); }
  if (V.main === 'askanim') wireAskanim(main);
  if (V.main === 'vendors') wireVendors(main);
}
function debounce(fn, ms) { let tm = 0; return (...a) => { clearTimeout(tm); tm = setTimeout(() => fn(...a), ms); }; }
function keepFocus(id) { const el = document.getElementById(id); if (el) { el.focus(); const n = el.value.length; try { el.setSelectionRange(n, n); } catch { /* */ } } }

// ---------- עיצוב: בלוי-גאלד-קרעם, לויטן לאגא און בלאנק ----------
const CSS = `
body.sb-mode{background:#0b1733 radial-gradient(ellipse at top,#17295a 0%,#0b1733 60%) fixed}
.page[data-view="simchabeis"]{max-width:none}
#simchabeis-main{max-width:none}
.sb-guests td:first-child{min-width:170px}
.sb-page{--navy:#0b1733;--navy2:#13244d;--gold:#c9a24a;--gold2:#f2d98c;--gold3:#8a6a1f;--cream:#f7eedb;--cream2:#efe2c4;color:var(--navy);font-family:'Frank Ruhl Libre','David Libre','David',serif;max-width:1400px;margin:0 auto;padding:10px 14px 40px}
.sb-head{display:flex;align-items:center;gap:14px;padding:10px 16px;border-radius:16px;background:linear-gradient(180deg,#14275a,#0b1733);border:2px solid var(--gold);box-shadow:0 0 0 4px #0b1733,0 0 0 5px var(--gold3),0 8px 24px #0008}
.sb-logo{height:96px;filter:drop-shadow(0 3px 6px #0009)}
.sb-title h1{margin:0;font-size:32px;background:linear-gradient(180deg,#fff3c4,#d9ae4c 55%,#9a7322);-webkit-background-clip:text;background-clip:text;color:transparent;letter-spacing:.5px}
.sb-title span{color:var(--gold2);opacity:.8;font-size:14px}
.sb-sp{flex:1}
.sb-folders{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:34px 26px;max-width:1050px;margin:46px auto 20px;padding:0 10px}
.sb-folder{position:relative;font:inherit;cursor:pointer;border:0;padding:30px 14px 18px;min-height:150px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;color:var(--navy);
  background:linear-gradient(180deg,#f8e2a0 0%,#e2bd62 45%,#c49a3c 100%);border-radius:4px 14px 14px 14px;box-shadow:0 0 0 1.5px #8a6a1f,0 10px 22px #0008,inset 0 1px 0 #fff6d0;transition:.18s}
.sb-folder::before{content:'';position:absolute;top:-16px;right:0;width:44%;height:18px;border-radius:10px 10px 0 0;background:linear-gradient(180deg,#f6dc8f,#e9c876);box-shadow:0 0 0 1.5px #8a6a1f;clip-path:inset(-3px -3px 0 -3px)}
.sb-folder::after{content:'';position:absolute;inset:8px 8px auto 8px;height:2px;background:#fff3c4aa;border-radius:2px}
.sb-folder:hover{transform:translateY(-4px) rotate(-.4deg);box-shadow:0 0 0 2px #f2d98c,0 16px 30px #000a,inset 0 1px 0 #fff6d0}
.sb-folder-ic{font-size:40px;filter:drop-shadow(0 2px 2px #0005)}
.sb-folder b{font-size:22px;letter-spacing:.3px}
.sb-folder small{font-size:13px;background:#0b1733;color:#f2d98c;border-radius:999px;padding:2px 11px}
.sb-lcards{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
.sb-lcard{font:inherit;text-align:right;cursor:pointer;border:1.5px solid var(--gold);border-radius:4px 12px 12px 12px;background:#fffdf7;padding:14px;display:flex;flex-direction:column;gap:4px;box-shadow:0 3px 10px #0002}
.sb-lcard:hover{background:#fff4d6}.sb-lcard b{font-size:18px}.sb-lcard small{color:#6b6250}
.sb-lcard.main{background:linear-gradient(180deg,#1a3068,#0e1d42);color:var(--gold2);grid-column:1/-1}.sb-lcard.main small{color:var(--gold2)}
.sb-lt{margin:0 6px;font-size:20px}.sb-lt small{font-size:13px;color:#6b6250}
.sb-lname{font-size:18px !important;font-weight:700;min-width:260px}
.sb-fgroup{border:1px solid #d8bf86;border-radius:8px;padding:4px 8px;margin:6px 0;background:#fffdf7}
.sb-fgroup summary{cursor:pointer;font-weight:700}
.sb-fopts{display:flex;flex-wrap:wrap;gap:4px 14px;max-height:180px;overflow:auto;padding:6px 0}
.sb-fopts label,.sb-fall{display:inline-flex;align-items:center;gap:4px;font-size:14px}
.sb-pool{max-height:220px;overflow:auto;border:1px solid #e2cf9f;border-radius:8px;padding:6px;margin:6px 0 10px;background:#fffdf7;display:flex;flex-direction:column;gap:3px}
.sb-pool label{display:flex;gap:6px;align-items:center}.sb-pool small{color:#7a6f58}
.sb-src{font-size:11px;background:#eee3c6;border-radius:999px;padding:1px 7px;color:#6b5a2e}
.sb-lnote{display:flex;flex-direction:column;gap:3px;margin-top:10px;font-weight:600}
.sb-form fieldset{border:1px solid #d8bf86;border-radius:8px;display:flex;flex-wrap:wrap;gap:6px 16px}.sb-form fieldset legend{font-weight:700}
.sb-form fieldset label.chk{flex-direction:row;font-size:15px}
.sb-evlists{background:#fffdf7;border:1px solid #d8bf86;border-radius:10px;padding:8px 10px}
.sb-chip{display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:999px;border:1.5px solid var(--gold);cursor:pointer;font-size:14px;background:#fff}
.sb-chip.on{background:linear-gradient(180deg,#f6dc8f,#c9a24a);font-weight:700}
.sb-chip input{margin:0}
.sb-prog{padding:3px 9px !important;font-size:13px !important}
.sb-crumb{display:flex;align-items:center;gap:14px;margin:14px 0 12px}
.sb-crumb h2{margin:0;color:#f2d98c;font-size:26px;text-shadow:0 2px 4px #000a}
.sb-sub{gap:14px 10px;padding-top:12px}
.sb-sub button{position:relative;border-radius:3px 10px 10px 10px !important;padding:9px 16px 7px !important}
.sb-sub button::before{content:'';position:absolute;top:-9px;right:-1.5px;width:42%;height:9px;border-radius:7px 7px 0 0;background:inherit;border:1.5px solid var(--gold);border-bottom:0}
.sb-sub button{font:inherit;font-size:17px;padding:8px 18px;border-radius:999px;border:1.5px solid var(--gold);background:linear-gradient(180deg,#1a3068,#0e1d42);color:var(--gold2);cursor:pointer;transition:.15s}
.sb-sub button:hover{filter:brightness(1.25)}
.sb-sub button.on{background:linear-gradient(180deg,#f6dc8f,#c9a24a 60%,#a07a26);color:var(--navy);font-weight:700;box-shadow:0 0 12px #f2d98c66}
.sb-sub{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px}
.sb-sub button{font-size:15px;padding:6px 14px}
.sb-body{background:linear-gradient(180deg,var(--cream),var(--cream2));border-radius:14px;border:2px solid var(--gold);box-shadow:inset 0 0 0 3px var(--cream),inset 0 0 0 4px #d8bf86,0 10px 30px #0009;padding:16px;min-height:300px}
.sb-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 10px}
.sb-bar label{display:inline-flex;align-items:center;gap:5px;font-weight:600}
.sb-page input,.sb-page select,.sb-page textarea{font:inherit;font-size:14px;padding:5px 7px;border:1px solid #c7ac6c;border-radius:7px;background:#fffdf7;color:var(--navy)}
.sb-page input:focus,.sb-page select:focus,.sb-page textarea:focus{outline:2px solid var(--gold);border-color:var(--gold3)}
.sb-btn{font:inherit;font-size:14px;padding:6px 13px;border-radius:8px;border:1.5px solid var(--gold3);background:#fffaf0;color:var(--navy);cursor:pointer;display:inline-flex;align-items:center;gap:5px}
.sb-head .sb-btn{background:transparent;color:var(--gold2);border-color:var(--gold)}
.sb-btn:hover{background:#fff1cf}
.sb-btn.gold{background:linear-gradient(180deg,#f6dc8f,#c9a24a);border-color:#9a7322;font-weight:700}
.sb-btn.danger{border-color:#a33;color:#a33}
.sb-x{border:0;background:transparent;color:#a33;cursor:pointer;font-size:15px;padding:2px 6px}
.sb-link{border:0;background:transparent;color:#1d3f8f;cursor:pointer;text-decoration:underline;font:inherit;font-size:13px}
.sb-count{background:var(--navy);color:var(--gold2);border-radius:999px;padding:2px 10px;font-size:13px}
.sb-muted{color:#6b6250;font-size:13px}
.sb-empty{color:#7a6f58;text-align:center;padding:20px}
.sb-note{background:#fff6dd;border:1px dashed var(--gold3);border-radius:8px;padding:8px 12px;margin-bottom:10px}
.sb-scroll{overflow:auto;max-height:68vh;border-radius:10px;border:1px solid #d8bf86;background:#fffdf7}
.sb-t{border-collapse:collapse;width:100%;font-size:14px}
.sb-t th{position:sticky;top:0;z-index:1;background:linear-gradient(180deg,#1a3068,#0e1d42);color:var(--gold2);font-weight:600;padding:7px 6px;text-align:right;white-space:nowrap;border-bottom:2px solid var(--gold)}
.sb-t td{padding:4px 6px;border-bottom:1px solid #eadcb9;vertical-align:top}
.sb-t tr:nth-child(even) td{background:#fbf5e7}
.sb-t td.c{text-align:center}
.sb-t td small{display:block;color:#7a6f58;font-size:11px}
.sb-t a{color:var(--navy);font-weight:600;text-decoration:none}.sb-t a:hover{text-decoration:underline}
.sb-edit input,.sb-edit select,.sb-edit textarea,.sb-guests input,.sb-guests select,.sb-guests textarea{width:100%;min-width:90px;box-sizing:border-box}
.sb-edit input.sm{min-width:60px;width:80px}
.sb-guests input.n{width:52px;min-width:52px}
.sb-guests input.ph{min-width:115px}
.sb-guests textarea,.sb-edit textarea{min-width:180px;resize:vertical}
.sb-guests textarea:focus,.sb-edit textarea:focus{min-height:80px}
.sb-guests tr.st-yes td:first-child{border-right:5px solid #2e8b57}
.sb-guests tr.st-no td:first-child{border-right:5px solid #b33}
.sb-guests tr.st-again td:first-child{border-right:5px solid #e0a020}
.sb-guests tr.st-call td:first-child{border-right:5px solid #3a66c4}
.sb-sum{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}
.sb-sum div{flex:1 1 95px;text-align:center;border-radius:10px;padding:8px 4px;background:linear-gradient(180deg,#1a3068,#0e1d42);color:var(--gold2);border:1.5px solid var(--gold)}
.sb-sum div b{display:block;font-size:24px;color:#fff3c4}
.sb-sum div span{font-size:12px}
.sb-sum div.dim{background:#fffaf0;color:var(--navy)}.sb-sum div.dim b{color:var(--navy)}
.sb-pick{position:relative;display:inline-block}
.sb-pick input{min-width:240px}
.sb-pick-res{position:absolute;top:100%;right:0;z-index:20;background:#fffdf7;border:1.5px solid var(--gold);border-radius:8px;box-shadow:0 8px 20px #0004;min-width:320px;max-height:320px;overflow:auto}
.sb-pick-res button{display:block;width:100%;text-align:right;border:0;background:transparent;padding:6px 10px;font:inherit;cursor:pointer}
.sb-pick-res button:hover{background:#fff1cf}
.sb-pick-res small{color:#7a6f58}
.sb-evs{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:12px}
.sb-ev{display:flex;gap:12px;align-items:stretch;text-align:right;font:inherit;border:2px solid var(--gold);border-radius:14px;background:#fffdf7;cursor:pointer;padding:0;overflow:hidden;box-shadow:0 3px 10px #0002;transition:.15s}
.sb-ev:hover{transform:translateY(-2px);box-shadow:0 8px 18px #0003}
.sb-ev-day{background:linear-gradient(180deg,#1a3068,#0e1d42);color:var(--gold2);padding:12px;min-width:110px;display:flex;flex-direction:column;justify-content:center;font-weight:700;font-size:16px}
.sb-ev-day small{font-weight:400;font-size:13px;opacity:.85}
.sb-ev-body{flex:1;padding:10px 4px;display:flex;flex-direction:column;gap:2px}
.sb-ev-body b{font-size:19px}.sb-ev-body span{font-size:13px;color:#5a5140}
.sb-ev-tag{align-self:flex-start;margin:8px;font-size:11px;padding:2px 8px;border-radius:999px;background:#eee3c6;color:#6b5a2e;white-space:nowrap}
.sb-ev-tag.on{background:linear-gradient(180deg,#f6dc8f,#c9a24a);color:var(--navy);font-weight:700}
.sb-ev-title{margin:0 10px;font-size:22px}
.sb-form{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px 14px}
.sb-form label{display:flex;flex-direction:column;gap:3px;font-weight:600;font-size:14px}
.sb-form .wide{grid-column:1/-1}
.sb-form label.chk{flex-direction:row;align-items:center;gap:8px;font-size:16px}
.sb-man{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px 14px}
.sb-acts{display:flex;gap:10px}
.sb-cols{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:14px}
@media(max-width:800px){.sb-cols{grid-template-columns:1fr}}
.sb-card{background:#fffdf7;border:1.5px solid var(--gold);border-radius:12px;padding:10px 12px}
.sb-card h3,.sb-h3{margin:4px 0 10px;font-size:19px;color:var(--navy);border-bottom:2px solid var(--gold);padding-bottom:4px}
.sb-li{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;padding:7px 4px;border-bottom:1px dashed #e2cf9f}
.sb-li b{flex:1 1 100%}.sb-li span{font-size:13px;color:#5a5140}
.sb-li.done b{text-decoration:line-through;opacity:.6}
.sb-files{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px}
.sb-file{background:#fffdf7;border:1.5px solid var(--gold);border-radius:12px;padding:8px;display:flex;flex-direction:column;gap:5px}
.sb-thumb{height:150px;display:flex;align-items:center;justify-content:center;background:#0b1733;border-radius:8px;overflow:hidden}
.sb-thumb img{max-width:100%;max-height:100%}
.sb-thumb span{color:var(--gold2);font-size:28px;font-weight:700}
.sb-file-row{display:flex;gap:5px;align-items:center}.sb-file-row select{flex:1;min-width:0}
.sb-up{cursor:pointer}
.sb-more{display:block;margin:10px auto}
.sb-board-wrap{display:flex;justify-content:center}
.sb-sheet{position:relative;box-shadow:0 10px 30px #0006}
.sb-sheet-bg{position:absolute;inset:0;width:100%;height:100%}
.sb-sheet-in{position:absolute;text-align:center;color:#0b1733;font-family:'Frank Ruhl Libre','David',serif}
.sb-sheet-bs{text-align:center;margin-bottom:.2em}
.sb-sheet-h{font-weight:900;margin-bottom:.35em;border-bottom:2px solid #0b1733;display:inline-block;padding:0 .3em}
.sb-sheet-t{width:100%;border-collapse:collapse;background:#fffdf7e6}
.sb-sheet-t td{border:1.5px solid #2a2a2a;padding:.25em .4em;vertical-align:middle}
.sb-sheet-t td.d{width:28%;background:#e6e6e6;font-weight:700}
.sb-sheet-t td.d small{display:block;font-weight:400;font-size:.75em}
.sb-sheet-t td.m b{display:block}
.sb-sheet-t td.m span{display:block;font-size:.8em}
.sb-sheet-t td.m span.pl{font-size:.68em}
`;
function injectCss() {
  if (document.getElementById('sb-style')) return;
  const s = document.createElement('style'); s.id = 'sb-style'; s.textContent = CSS; document.head.appendChild(s);
}
