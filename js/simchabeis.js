// 💍 שמחת בית אונגוואר — א בלאט פאר די גבאים (ארגאניזאציע): ליסטעס, אירועים, מודעות און בילדער, אויפגאבעס, עסקנים, ספקים.
// אלעס אויף אידיש. אן אייגענער עיצוב לויטן לאגא און דעם בלאנק (בלוי-גאלד-קרעם), נישט דער כללי'דיגער פונעם אתר.
// די נתונים: לשוניות Sb* אינעם גיליון פונעם מאגר (SbEvents, SbGuests, SbAskanim, SbVendors, SbSchedule, SbFiles, SbPress, SbSigns, SbTasks).
// SbGuests: נאר שורות מיט עפעס אינפארמאציע (צוגעלייגט / ארויסגענומען / פרטים) — די ליסטע אליין קומט פון דער מקור-ליסטע פונעם אירוע.
// טעקעס (מודעות, בילדער): אין דרייב דורכן "עוזר התמונות" (drv:<id>), מ'זעט און מ'לאדט זיי ארונטער נאר פונעם אתר.
import { state, saveRecord, deleteRecord, bulkSetContactFields, saveCellEdits } from './data.js';
import { readTabs, otherSheet, ensureDriveScope, driveFolder, driveUpload, drivePublic } from './google.js';
import { CONFIG } from './config.js';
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
  SbFolders: 'folder_id', SbRiders: 'rider_id', SbDrivers: 'driver_id', SbAshGuests: 'ash_id', SbHosts: 'host_id', SbRebbes: 'rebbe_id', SbSettings: 'setting_id',
};
const D = {}; // { SbEvents: [...], ... }
let loaded = false;
let loading = null;
let ui = null;
const V = { main: 'home', fold: '', tr: 'riders', ash: 'guests', rb: 'visit', sbl: '', pool: '', tid: '', list: 'wedding', ev: '', evTab: 'guests', ad: 'files', task: 'all', askan: '', q: '', shown: 150, f: { caller: '', status: '', call: '', inv: '' } };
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
      ['date', 'due', 'arrive', 'depart'].forEach((k) => { if (k in o && o[k] !== '') o[k] = isoDay(o[k]); });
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
const mobileOf = (c) => (state.phones.get(String(c.contact_id)) || {}).mobile || '';
const cellInput = (c) => `<input type="tel" dir="ltr" class="sb-cell" data-mob="${h(c.contact_id)}" value="${h(mobileOf(c))}" placeholder="סעלפאן…" style="width:140px">`;
const listTable = (rows, extra, cell) => tableHtml(['#', 'נאמען', 'אדרעס', 'געגנט', 'טעלעפאן', ...(cell ? ['📱 סעלפאן'] : []), ''],
  rows.slice(0, V.shown).map((c, i) => [i + 1, `<a href="#" data-card="${h(c.contact_id)}">${h(nameOf(c))}</a>`, h(addrOf(c)), h(c.area || ''), `<span dir="ltr">${h(formatPhone(phoneOfC(c)))}</span>`, ...(cell ? [cellInput(c)] : []), extra(c)]));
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
    ${listTable(rows, (c) => `<span class="sb-src">${viaFilter(l, c) ? 'סינון' : 'צוגעלייגט'}</span> <button type="button" class="sb-x" data-lrem="${h(c.contact_id)}" title="ארויסנעמען">✕</button>`, true)}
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
  // 📱 סעלפאן — ווערט גלייך אפגעהיט אין דעם כרטיס אויפן אתר (Phones › mobile)
  $$('[data-mob]', main).forEach((inp) => { inp.onchange = () => run(async () => {
    const raw = inp.value.trim(); const v = raw ? formatPhone(raw) : '';
    if (raw && digits(raw).length < 7) { ui.toast('⚠ דער נומער איז צו קורץ'); return; }
    await saveCellEdits([{ id: inp.dataset.mob, phones: { mobile: v } }]);
    inp.value = v; ui.toast(`✓ סעלפאן אפגעהיט אין כרטיס`);
  }); });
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
    ${V.ad === 'files' ? filesHtml() : rowCardsHtml(V.ad === 'press' ? 'SbPress' : 'SbSigns')}`;
}
const readData = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
async function downloadFile(f) {
  if (!f || !isDrv(f.drive)) return;
  ui.toast('⬇ …');
  await fetchImages([String(f.drive).slice(4)]);
  const data = imageOf(f.drive);
  if (!data) throw new Error('דער קובץ איז נישט געפונען');
  const ext = (/^data:([^;]+)/.exec(data)?.[1] || '').split('/')[1] || 'bin';
  const a = document.createElement('a'); a.href = data; a.download = `${f.name}.${ext === 'jpeg' ? 'jpg' : ext}`; a.click();
}
// ---------- א פענצטער (dialog) אין דעם סטיל פון SBU ----------
function sbDialog(html, cls = '') {
  const d = document.createElement('dialog');
  d.className = `sb-dlg ${cls}`;
  d.innerHTML = `<button type="button" class="sb-dlg-x" title="צומאכן">✕</button>${html}`;
  document.body.append(d);
  d.querySelector('.sb-dlg-x').onclick = () => d.close();
  d.addEventListener('close', () => setTimeout(() => d.remove(), 0));
  d.showModal();
  return d;
}

// ---------- PDF (pdf.js) ----------
let PJ = null;
async function pdfLib() {
  if (!PJ) {
    PJ = await import('./vendor/pdfjs.min.mjs');
    PJ.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs.worker.min.mjs', import.meta.url).href;
  }
  return PJ;
}
async function pdfOpen(bytes) { const lib = await pdfLib(); return lib.getDocument({ data: bytes.slice(0) }).promise; }
async function pdfPageJpeg(doc, n, widthPx, quality = 0.9) {
  const page = await doc.getPage(n);
  const vp0 = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: widthPx / vp0.width });
  const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
  const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  return cv.toDataURL('image/jpeg', quality);
}
function dataToBytes(data) {
  const b64 = String(data).split(',')[1] || '';
  const bin = atob(b64); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}
const readBytes = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(new Uint8Array(r.result)); r.onerror = rej; r.readAsArrayBuffer(file); });

// ---------- מאגר המודעות: טעקעס ווי אין ווינדאוס ----------
// א טעקע איז: אין א טעקע פון אן אירוע (event_id), אין א טעקע וואס מ'האט געמאכט (folder), אדער נישט אין קיין טעקע.
const sbFolders = () => [...(D.SbFolders || [])].sort((a, b) => String(a.name).localeCompare(String(b.name), 'he'));
const inPlace = (place, f) => {
  if (!place) return !f.folder && !f.event_id;
  if (place.startsWith('f:')) return String(f.folder) === place.slice(2);
  if (place.startsWith('ev:')) return !f.folder && String(f.event_id) === place.slice(3);
  return false;
};
const placeFields = (place) => ({ folder: place.startsWith('f:') ? place.slice(2) : '', event_id: place.startsWith('ev:') ? place.slice(3) : '' });
const placeName = (place) => {
  if (!place) return 'נישט אין קיין תיקייה';
  if (place.startsWith('f:')) return byId('SbFolders', place.slice(2))?.name || '';
  return evName(byId('SbEvents', place.slice(3)));
};
const placeOf = (f) => (f.folder ? `f:${f.folder}` : f.event_id ? `ev:${f.event_id}` : '');
const isImg = (f) => /^image\//.test(f?.mime || '');
const isPdf = (f) => /pdf/.test(f?.mime || '');
const thumbRef = (f) => (isImg(f) ? f.drive : f?.thumb || '');
const thumbOf = (f) => { const r = thumbRef(f); return r ? imageOf(r) : ''; };
function needThumbs(files, onDone) {
  const ids = files.map(thumbRef).filter((r) => isDrv(r) && !imageOf(r)).map((r) => String(r).slice(4));
  if (ids.length) fetchImages([...new Set(ids)]).then(onDone).catch(() => {});
}
const byName = (list) => [...list].sort((a, b) => String(a.name).localeCompare(String(b.name), 'he', { numeric: true }));
const allPlaces = () => [['', '📂 נישט אין קיין תיקייה'], ...events().map((e) => [`ev:${e.event_id}`, `🎉 ${evName(e)}`]), ...sbFolders().map((x) => [`f:${x.folder_id}`, `📁 ${x.name}`])];
const fileIcon = (f) => {
  const img = thumbOf(f);
  return `<div class="sb-ico-pic">${img ? `<img src="${img}" alt="" loading="lazy">` : `<span>${isPdf(f) ? 'PDF' : '🖼'}</span>`}${isPdf(f) && Number(f.pages) > 1 ? `<em>${h(f.pages)} זייטן</em>` : ''}</div>`;
};

function filesHtml() {
  const place = V.fold || '';
  const files = [...(D.SbFiles || [])];
  needThumbs(files.filter((f) => inPlace(place, f)), () => { if (V.main === 'ads' && V.ad === 'files') draw(); });
  const tile = (f) => `<button type="button" class="sb-ico" draggable="true" data-fopen="${h(f.file_id)}" title="${h(f.name)}">${fileIcon(f)}<b>${h(f.name)}</b>${f.kind ? `<small>${h(f.kind)}</small>` : ''}</button>`;
  const folderTile = (key, ic, name, n) => `<button type="button" class="sb-ico sb-ico-dir" data-fdir="${h(key)}" title="${h(name)}"><div class="sb-dir"><span>${ic}</span></div><b>${h(name)}</b><small>${n} קבצים</small></button>`;
  const up = `<label class="sb-btn gold sb-up sb-bigup">⬆ ארויפלייגן קבצים<input type="file" id="sb-up" multiple accept="image/*,application/pdf" hidden></label>`;
  if (!place) {
    // אלע מודעות, לויט די תיקיות: ערשט די תיקיות וואס מ'האט געמאכט, דערנאך די אירועים, צום סוף וואס איז נישט אין קיין תיקייה
    const groups = [...sbFolders().map((x) => `f:${x.folder_id}`), ...events().map((e) => `ev:${e.event_id}`), '']
      .map((k) => [k, byName(files.filter((f) => inPlace(k, f)))]).filter(([, l]) => l.length);
    needThumbs(files, () => { if (V.main === 'ads' && V.ad === 'files' && !V.fold) draw(); });
    const icOf = (k) => (!k ? '📂' : k.startsWith('ev:') ? '🎉' : '📁');
    return `<div class="sb-bar sb-xbar"><span class="sb-path">🗂 מאגר המודעות</span><span class="sb-sp"></span>
        <button type="button" class="sb-btn" id="sb-dir-new">📁 נייע תיקייה</button>${up}</div>
      <div class="sb-explorer" data-drop="">
        <h4 class="sb-xh">🎉 תיקיות פון די אירועים</h4>
        <div class="sb-icons">${events().map((e) => folderTile(`ev:${e.event_id}`, '🎉', evName(e), files.filter((f) => inPlace(`ev:${e.event_id}`, f)).length)).join('') || '<p class="sb-empty">נאך קיין אירועים</p>'}</div>
        <h4 class="sb-xh">📁 תיקיות וואס מ'האט געמאכט</h4>
        <div class="sb-icons">${sbFolders().map((x) => folderTile(`f:${x.folder_id}`, '📁', x.name, files.filter((f) => inPlace(`f:${x.folder_id}`, f)).length)).join('')}
          <button type="button" class="sb-ico sb-ico-new" id="sb-dir-new2"><div class="sb-dir"><span>＋</span></div><b>נייע תיקייה</b></button>
          <div class="sb-dropmini">⬇<br>שלעפט אהער קבצים פונעם קאמפיוטער<br><small>אדער דרוקט "⬆ ארויפלייגן קבצים"</small></div></div>
        <h3 class="sb-h3 sb-allh">🖼 אלע מודעות (${files.length})</h3>
        ${groups.map(([k, l]) => `<h4 class="sb-xh sb-grp"><a href="#" data-fdir2="${h(k)}">${icOf(k)} ${h(placeName(k))}</a> <small>(${l.length})</small></h4>
          <div class="sb-icons">${l.map(tile).join('')}</div>`).join('') || '<p class="sb-empty">נאך קיין מודעות</p>'}
        <p class="sb-muted sb-xtip">💡 מ'קען שלעפן א קובץ (מיטן מויז) אויף א תיקייה כדי אים אריבערצוטראגן. בילדער אדער PDF — זיי ווערן אפגעהיטן אין דרייב, און מ'זעט זיי נאר דא.</p>
      </div>`;
  }
  const list = byName(files.filter((f) => inPlace(place, f)));
  const own = place.startsWith('f:') ? byId('SbFolders', place.slice(2)) : null;
  return `<div class="sb-bar sb-xbar"><button type="button" class="sb-btn" id="sb-dir-up">⬆ ארויף</button>
      <span class="sb-path"><a href="#" id="sb-dir-root">🗂 מאגר המודעות</a> › ${place.startsWith('ev:') ? '🎉' : '📁'} ${h(placeName(place))}</span><span class="sb-sp"></span>
      ${own ? `<button type="button" class="sb-btn" id="sb-dir-ren">✏ נאמען</button>${list.length ? '' : '<button type="button" class="sb-btn danger" id="sb-dir-del">🗑 אויסמעקן די תיקייה</button>'}` : ''}${up}</div>
    <div class="sb-explorer" data-drop="${h(place)}">
      <div class="sb-icons">${list.map(tile).join('') || '<div class="sb-dropzone">⬇<br>שלעפט אהער קבצים פונעם קאמפיוטער<br><small>אדער דרוקט "⬆ ארויפלייגן קבצים"</small></div>'}</div>
    </div>`;
}
function wireFiles(main) {
  const place = V.fold || '';
  $('#sb-up', main).onchange = (x) => uploadFiles([...x.target.files], place);
  $$('[data-fdir]', main).forEach((b) => { b.onclick = () => { V.fold = b.dataset.fdir; draw(); }; });
  $$('[data-fdir2]', main).forEach((b) => { b.onclick = (e) => { e.preventDefault(); V.fold = b.dataset.fdir2; draw(); }; });
  $$('[data-fopen]', main).forEach((b) => {
    b.onclick = () => openFile(b.dataset.fopen);
    b.ondragstart = (e) => { e.dataTransfer.setData('text/sb-file', b.dataset.fopen); e.dataTransfer.effectAllowed = 'move'; };
  });
  const newDir = () => {
    const d = sbDialog(`<h3>📁 נייע תיקייה</h3><label class="sb-dlg-f">נאמען <input id="sb-nd-name" autofocus></label>
      <div class="sb-bar"><span class="sb-sp"></span><button type="button" class="sb-btn gold" id="sb-nd-ok">SAVE</button></div>`, 'sm');
    const ok = () => run(async () => {
      const name = $('#sb-nd-name', d).value.trim(); if (!name) return;
      const id = await save('SbFolders', { name, note: '' }); d.close(); V.fold = `f:${id}`; draw();
    });
    $('#sb-nd-ok', d).onclick = ok; $('#sb-nd-name', d).onkeydown = (e) => { if (e.key === 'Enter') ok(); };
  };
  $('#sb-dir-new', main)?.addEventListener('click', newDir);
  $('#sb-dir-new2', main)?.addEventListener('click', newDir);
  $('#sb-dir-up', main)?.addEventListener('click', () => { V.fold = ''; draw(); });
  $('#sb-dir-root', main)?.addEventListener('click', (e) => { e.preventDefault(); V.fold = ''; draw(); });
  $('#sb-dir-ren', main)?.addEventListener('click', () => {
    const fo = byId('SbFolders', place.slice(2)); if (!fo) return;
    const d = sbDialog(`<h3>✏ נאמען פון דער תיקייה</h3><label class="sb-dlg-f">נאמען <input id="sb-nd-name" value="${h(fo.name)}"></label>
      <div class="sb-bar"><span class="sb-sp"></span><button type="button" class="sb-btn gold" id="sb-nd-ok">SAVE</button></div>`, 'sm');
    $('#sb-nd-ok', d).onclick = () => run(async () => { await save('SbFolders', { ...fo, name: $('#sb-nd-name', d).value.trim() || fo.name }); d.close(); draw(); });
  });
  $('#sb-dir-del', main)?.addEventListener('click', () => run(async () => {
    const fo = byId('SbFolders', place.slice(2)); if (!fo) return;
    if (!confirm(`אויסמעקן די תיקייה "${fo.name}"?`)) return;
    await remove('SbFolders', fo); V.fold = ''; draw();
  }));
  // שלעפן: טעקעס פונעם קאמפיוטער → ארויפלייגן; א טעקע אויף א פאלדער → אריבערטראגן
  const zone = $('.sb-explorer', main);
  if (!zone) return;
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  const isMove = (e) => [...(e.dataTransfer?.types || [])].includes('text/sb-file');
  zone.addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); zone.classList.add('over'); } });
  zone.addEventListener('dragleave', (e) => { if (!zone.contains(e.relatedTarget)) zone.classList.remove('over'); });
  zone.addEventListener('drop', (e) => {
    zone.classList.remove('over');
    if (!hasFiles(e) || e.target.closest('[data-fdir]')) return;
    e.preventDefault(); uploadFiles([...e.dataTransfer.files], place);
  });
  $$('[data-fdir]', main).forEach((b) => {
    b.addEventListener('dragover', (e) => { if (hasFiles(e) || isMove(e)) { e.preventDefault(); b.classList.add('over'); } });
    b.addEventListener('dragleave', () => b.classList.remove('over'));
    b.addEventListener('drop', (e) => {
      e.preventDefault(); e.stopPropagation(); b.classList.remove('over'); zone.classList.remove('over');
      const to = b.dataset.fdir;
      if (isMove(e)) {
        const f = byId('SbFiles', e.dataTransfer.getData('text/sb-file'));
        if (f) run(async () => { await save('SbFiles', { ...f, ...placeFields(to) }); ui.toast(`✓ אריבערגעטראגן צו "${placeName(to)}"`); draw(); });
      } else if (hasFiles(e)) uploadFiles([...e.dataTransfer.files], to);
    });
  });
}

/** PDF מיט כמה זייטן: פרעגן — איין טעקע (קונטרס), אדער יעדע זייט א באזונדערע מודעה */
function askPdfMode(name, n) {
  return new Promise((resolve) => {
    let ans = null;
    const d = sbDialog(`<h3>📄 ${h(name)}</h3><p class="sb-dlg-p">דער PDF האט <b>${n}</b> זייטן. ווי אזוי ארויפלייגן?</p>
      <div class="sb-choice">
        <button type="button" class="sb-choice-b" data-m="one"><span>📘</span><b>קונטרס / איין קובץ</b><small>די גאנצע PDF ווי זי איז, מיט אלע ${n} זייטן</small></button>
        <button type="button" class="sb-choice-b" data-m="split"><span>🗞</span><b>יעדע זייט א באזונדערע מודעה</b><small>${n} באזונדערע מודעות, יעדע מיט אן אייגן בילדל</small></button>
      </div>`, 'sm');
    $$('[data-m]', d).forEach((b) => { b.onclick = () => { ans = b.dataset.m; d.close(); }; });
    d.addEventListener('close', () => resolve(ans));
  });
}
let uploading = false;
async function uploadFiles(files, place) {
  if (!files.length) return;
  if (uploading) { ui.toast('⏳ מ\'לייגט נאך ארויף — ווארט א מינוט'); return; }
  uploading = true;
  const where = placeFields(place);
  let n = 0;
  try {
    for (const file of files) {
      const pdf = /pdf/.test(file.type) || /\.pdf$/i.test(file.name);
      if (!pdf && !/^image\//.test(file.type)) { ui.toast(`${file.name}: נאר בילדער אדער PDF`, 'error'); continue; }
      if (file.size > 30 * 1024 * 1024) { ui.toast(`${file.name}: צו גרויס (ביז 30MB)`, 'error'); continue; }
      const base = file.name.replace(/\.[^.]+$/, '');
      if (!pdf) {
        ui.toast(`⬆ ${file.name}…`);
        const ref = await storeImage(await readData(file), file.name);
        if (!isDrv(ref)) throw new Error('ארויפלייגן אין דרייב איז נישט געלונגען — פרובירט נאכאמאל');
        await save('SbFiles', { name: base, kind: 'בילד', drive: ref, mime: file.type, note: '', ...where }); n += 1;
        continue;
      }
      const bytes = await readBytes(file);
      let doc = null;
      try { doc = await pdfOpen(bytes); } catch { doc = null; }
      const pages = doc?.numPages || 1;
      const mode = pages > 1 ? await askPdfMode(file.name, pages) : 'one';
      if (!mode) { try { doc?.destroy(); } catch { /* */ } continue; }
      if (mode === 'split') {
        for (let i = 1; i <= pages; i += 1) {
          ui.toast(`⬆ ${base} — זייט ${i} פון ${pages}…`);
          const jpg = await pdfPageJpeg(doc, i, 1700, 0.9);
          const ref = await storeImage(jpg, `${base}-${i}.jpg`);
          if (!isDrv(ref)) throw new Error('ארויפלייגן אין דרייב איז נישט געלונגען — פרובירט נאכאמאל');
          await save('SbFiles', { name: `${base} – ${i}`, kind: 'מודעה', drive: ref, mime: 'image/jpeg', note: '', pages: '1', ...where }); n += 1;
        }
      } else {
        ui.toast(`⬆ ${file.name}…`);
        const ref = await storeImage(await readData(file), file.name);
        if (!isDrv(ref)) throw new Error('ארויפלייגן אין דרייב איז נישט געלונגען — פרובירט נאכאמאל');
        let thumb = '';
        if (doc) { try { const t = await storeImage(await pdfPageJpeg(doc, 1, 420, 0.8), `${base}-thumb.jpg`); if (isDrv(t)) thumb = t; } catch { /* */ } }
        await save('SbFiles', { name: base, kind: pages > 1 ? 'קונטרס' : 'מודעה', drive: ref, mime: 'application/pdf', note: '', thumb, pages: String(pages), ...where }); n += 1;
      }
      try { doc?.destroy(); } catch { /* */ }
    }
    if (n) ui.toast(`✓ ${n} ארויפגעלייגט`);
  } catch (e) { ui.toast(ui.friendlyError(e), 'error'); } finally { uploading = false; draw(); }
}

/** עפענען א טעקע: גרויס בילד / PDF, מיט נאמען, סארט, טעקע, הערה, ארונטערלאדן, אויסמעקן */
function openFile(id) {
  const f = byId('SbFiles', id);
  if (!f) return;
  const d = sbDialog(`<div class="sb-view">
      <div class="sb-view-pic" id="sb-vp"><p class="sb-empty">לאדט…</p></div>
      <aside class="sb-view-side">
        <label class="sb-dlg-f">נאמען <input data-vf="name" value="${h(f.name)}"></label>
        <label class="sb-dlg-f">סארט <select data-vf="kind">${[...new Set([...KINDS, 'קונטרס', f.kind].filter(Boolean))].map((k) => `<option${k === f.kind ? ' selected' : ''}>${h(k)}</option>`).join('')}</select></label>
        <label class="sb-dlg-f">אין וועלכע תיקייה <select id="sb-v-place">${allPlaces().map(([k, n]) => `<option value="${h(k)}"${k === placeOf(f) ? ' selected' : ''}>${h(n)}</option>`).join('')}</select></label>
        <label class="sb-dlg-f">הערה <textarea data-vf="note" rows="3">${h(f.note || '')}</textarea></label>
        ${isPdf(f) ? `<p class="sb-muted">PDF${f.pages ? ` · ${h(f.pages)} זייטן` : ''}</p>` : ''}
        <button type="button" class="sb-btn gold" id="sb-v-dl">⬇ ארונטערלאדן</button>
        <button type="button" class="sb-btn danger" id="sb-v-del">🗑 אויסמעקן</button>
      </aside></div>`, 'wide');
  let viewer = null; let dirty = false;
  (async () => {
    try {
      await fetchImages([String(f.drive).slice(4)]);
      const data = imageOf(f.drive);
      const box = $('#sb-vp', d);
      if (!data) { box.innerHTML = '<p class="sb-empty">דער קובץ איז נישט געפונען</p>'; return; }
      if (isPdf(f)) { const { showPdfIn } = await import('./pdfview.js'); viewer = await showPdfIn(box, dataToBytes(data)); } else box.innerHTML = `<img src="${data}" alt="">`;
    } catch (e) { $('#sb-vp', d).innerHTML = `<p class="sb-empty">${h(ui.friendlyError(e))}</p>`; }
  })();
  const upd = debounce((k, v) => run(async () => { const cur = byId('SbFiles', id); if (cur) { await save('SbFiles', { ...cur, [k]: v }); dirty = true; } }), 600);
  $$('[data-vf]', d).forEach((el) => el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => upd(el.dataset.vf, el.value)));
  $('#sb-v-place', d).onchange = (e) => run(async () => { const cur = byId('SbFiles', id); await save('SbFiles', { ...cur, ...placeFields(e.target.value) }); dirty = true; ui.toast(`✓ אריבערגעטראגן צו "${placeName(e.target.value)}"`); });
  $('#sb-v-dl', d).onclick = () => run(async () => downloadFile(byId('SbFiles', id)));
  $('#sb-v-del', d).onclick = () => run(async () => {
    const cur = byId('SbFiles', id);
    if (!confirm(`אויסמעקן "${cur.name}"?`)) return;
    await remove('SbFiles', cur); dirty = true; d.close();
  });
  d.addEventListener('close', () => { try { viewer?.destroy(); } catch { /* */ } if (dirty) setTimeout(draw, 700); });
}

// ---------- צייטונגען און שילדן: קארטלעך מיט א בילד ----------
const PRESS_COLS = [['paper', 'צייטונג'], ['date', 'דאטום', 'date'], ['size', 'גרייס', 'text', 'sm'], ['file_id', 'מודעה', 'file'], ['price', 'פרייז', 'text', 'sm'],
  ['status', 'סטאטוס', PRESS_ST], ['contact', 'קאנטאקט אין דער צייטונג'], ['event_id', 'אירוע', 'event'], ['note', 'הערה', 'area']];
const SIGN_COLS = [['what', 'וועלכער שילד'], ['file_id', 'קובץ', 'file'], ['size', 'גרייס', 'text', 'sm'], ['qty', 'וויפיל', 'text', 'sm'], ['place', 'וואו אויפהענגען'],
  ['printer', 'ווער דרוקט', 'vendor'], ['hanger', 'ווער הענגט אויף', 'askan'], ['status', 'סטאטוס', SIGN_ST], ['event_id', 'אירוע', 'event'], ['note', 'הערה', 'area']];
const stClass = (st, list) => (!st ? 's0' : st === list[list.length - 1] ? 's3' : list.indexOf(st) >= 1 ? 's2' : 's1');
function rowCardsHtml(tab) {
  const press = tab === 'SbPress';
  const list = [...(D[tab] || [])].reverse();
  const files = list.map((r) => byId('SbFiles', r.file_id)).filter(Boolean);
  needThumbs(files, () => { if (V.main === 'ads' && V.ad === (press ? 'press' : 'signs')) draw(); });
  const card = (r) => {
    const f = byId('SbFiles', r.file_id);
    const st = r.status || '';
    const lines = press
      ? [r.date ? `📅 ${gDate(r.date)}` : '', r.size ? `📐 ${r.size}` : '', r.price ? `💵 ${r.price}` : '', r.event_id ? `🎉 ${evName(byId('SbEvents', r.event_id))}` : '']
      : [r.size || r.qty ? `📐 ${[r.size, r.qty ? `× ${r.qty}` : ''].filter(Boolean).join(' ')}` : '', r.place ? `📍 ${r.place}` : '', r.printer ? `🖨 ${byId('SbVendors', r.printer)?.name || ''}` : '', r.event_id ? `🎉 ${evName(byId('SbEvents', r.event_id))}` : ''];
    return `<button type="button" class="sb-rcard" data-ropen="${h(r[TABS[tab]])}">
      <div class="sb-ico-pic">${f && thumbOf(f) ? `<img src="${thumbOf(f)}" alt="" loading="lazy">` : `<span>${press ? '📰' : '🪧'}</span>`}</div>
      <b>${h((press ? r.paper : r.what) || (press ? 'נייע צייטונג' : 'נייער שילד'))}</b>
      ${lines.filter(Boolean).map((x) => `<small>${h(x)}</small>`).join('')}
      <span class="sb-st ${stClass(st, press ? PRESS_ST : SIGN_ST)}">${h(st || '—')}</span></button>`;
  };
  return `<div class="sb-bar"><span class="sb-muted">${press ? 'יעדע צייטונג א קארטל — דרוקט אויף א קארטל צו זען און טוישן די פרטים.' : 'יעדער שילד א קארטל — דרוקט אויף א קארטל צו זען און טוישן די פרטים.'}</span><span class="sb-sp"></span>
      <button type="button" class="sb-btn" id="sb-rc-xl">⬇ עקסעל</button><button type="button" class="sb-btn gold" id="sb-rc-add">＋ ${press ? 'נייע צייטונג' : 'נייער שילד'}</button></div>
    <div class="sb-rcards">${list.map(card).join('') || '<p class="sb-empty">נאך גארנישט — דרוקט "＋"</p>'}</div>`;
}
function wireRowCards(main, tab) {
  const cols = tab === 'SbPress' ? PRESS_COLS : SIGN_COLS;
  $$('[data-ropen]', main).forEach((b) => { b.onclick = () => openRow(tab, b.dataset.ropen, cols); });
  $('#sb-rc-add', main).onclick = () => run(async () => { const id = await save(tab, {}); draw(); openRow(tab, String(id), cols); });
  $('#sb-rc-xl', main).onclick = () => downloadXlsx(tab.replace(/^Sb/, ''), cols.map(([, l]) => l), (D[tab] || []).map((r) => rowPlain(r, cols)));
}
/** א קארטל אין א פענצטער: אלע פעלדער, מיט א בילד פון דער מודעה */
function openRow(tab, id, cols) {
  const r = byId(tab, id);
  if (!r) return;
  const f = byId('SbFiles', r.file_id);
  const d = sbDialog(`<div class="sb-view">
      <div class="sb-view-pic sm" id="sb-rp">${f && thumbOf(f) ? `<img src="${thumbOf(f)}" alt="">` : `<p class="sb-empty">${tab === 'SbPress' ? '📰' : '🪧'}<br>נאך קיין קובץ</p>`}</div>
      <aside class="sb-view-side sb-edit">
        ${cols.map((c) => `<label class="sb-dlg-f">${h(c[1])} ${cellHtml(tab, r, c)}</label>`).join('')}
        <label class="sb-btn sb-up">⬆ ארויפלייגן א קובץ פאר דעם<input type="file" id="sb-r-up" accept="image/*,application/pdf" hidden></label>
        <button type="button" class="sb-btn danger" id="sb-r-del">🗑 אויסמעקן</button>
      </aside></div>`, 'wide');
  wireEditTable(d, tab);
  $('#sb-r-up', d).onchange = (x) => run(async () => {
    const file = x.target.files[0]; if (!file) return;
    const before = new Set((D.SbFiles || []).map((y) => String(y.file_id)));
    const cur = byId(tab, id);
    await uploadFiles([file], cur.event_id ? `ev:${cur.event_id}` : '');
    const nf = (D.SbFiles || []).find((y) => !before.has(String(y.file_id)));
    if (nf) { await save(tab, { ...byId(tab, id), file_id: nf.file_id }); ui.toast('✓'); d.close(); openRow(tab, id, cols); }
  });
  $('#sb-r-del', d).onclick = () => run(async () => {
    if (!confirm('אויסמעקן?')) return;
    const cur = byId(tab, id); if (cur) await remove(tab, cur); d.close();
  });
  d.addEventListener('close', () => setTimeout(draw, 900));
}

// ---------- "ווער": א כרטיס פון אנשי קשר, אדער א נאמען פריי געשריבן ----------
const whoName = (r) => (r?.contact_id ? nameOf(contactOf(r.contact_id)) || r.name || '' : r?.name || '');
function twoPhones(c) {
  const p = ui.phonesOf(c) || {};
  const all = [p.mobile, p.home_phone, p.wife_mobile, p.other_phone, ...Object.values(p)].map((x) => String(x || '').trim()).filter((x) => digits(x).length >= 7);
  const out = [];
  all.forEach((x) => { if (!out.some((y) => digits(y) === digits(x))) out.push(x); });
  return [formatPhone(out[0] || ''), formatPhone(out[1] || '')];
}
/** פון א כרטיס: די פעלדער וואס ווערן אויסגעפילט אליין (נאר וואס איז נאך ליידיג) */
function fromCard(tab, r, c) {
  const head = state.headers[tab] || [];
  const [p1, p2] = twoPhones(c);
  const set = { contact_id: c.contact_id, name: '' };
  if (head.includes('phone') && !r.phone) set.phone = p1;
  if (head.includes('phone2') && !r.phone2) set.phone2 = p2;
  if (head.includes('address') && !r.address) set.address = addrOf(c);
  return set;
}
function whoCell(tab, r) {
  const id = h(r[TABS[tab]]);
  if (r.contact_id) {
    return `<span class="sb-who"><a href="#" data-card="${h(r.contact_id)}">👤 ${h(whoName(r))}</a><button type="button" class="sb-x" data-whox="${id}" data-tab="${tab}" title="אפבינדן פונעם כרטיס">✕</button></span>`;
  }
  return `<span class="sb-who"><input data-tf="name" data-id="${id}" value="${h(r.name || '')}" placeholder="נאמען"><button type="button" class="sb-link" data-whopick="${id}" data-tab="${tab}" title="פארבינדן מיט א כרטיס פון אנשי קשר">🔗 כרטיס</button></span>`;
}
function wireWho(main, tab) {
  $$(`[data-whox][data-tab="${tab}"]`, main).forEach((b) => { b.onclick = () => run(async () => {
    const r = byId(tab, b.dataset.whox); if (!r) return;
    await save(tab, { ...r, name: whoName(r), contact_id: '' }); draw();
  }); });
  $$(`[data-whopick][data-tab="${tab}"]`, main).forEach((b) => { b.onclick = () => {
    const pid = `sb-wp-${tab}-${b.dataset.whopick}`;
    const span = b.closest('.sb-who');
    span.innerHTML = pickerHtml(pid, 'זוכן א כרטיס…');
    $(`#${pid}`).focus();
    wirePicker(pid, (c) => run(async () => { const r = byId(tab, b.dataset.whopick); if (!r) return; await save(tab, { ...r, ...fromCard(tab, r, c) }); draw(); }));
  }; });
}
/** א שורה אויבן: צולייגן פון די כרטיסן, אדער מיט א נאמען פריי */
const addWhoBar = (tab, label, key = tab) => `<div class="sb-bar sb-addbar">➕ ${h(label)} פון די כרטיסן: ${pickerHtml(`sb-aw-${key}`)}
  <span class="sb-muted">אדער</span><button type="button" class="sb-btn" id="sb-aw-free-${key}">✍ מיט א נאמען (נישט אין די כרטיסן)</button></div>`;
function wireAddWho(main, tab, base = {}, key = tab) {
  // נאכן צולייגן: מ'מעקט אויס דאס זוכן (אז די נייע שורה זאל זיך באווייזן), און מ'ווייזט/צייכנט אן די נייע שורה
  const showNew = (id) => setTimeout(() => {
    const bs = [...document.querySelectorAll(`[data-tdel="${id}"][data-tab="${tab}"]`)];
    const bt = key === 'lodge' ? bs[bs.length - 1] : bs[0];
    const el = bt?.closest('.sb-crow, tr');
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.style.outline = '3px solid #c9a227'; el.style.outlineOffset = '2px'; setTimeout(() => { el.style.outline = ''; }, 4000);
    const nm = el.querySelector('[data-tf="name"]'); if (nm && !nm.value) nm.focus({ preventScroll: true });
  }, 80);
  const clearQ = () => { V.q = ''; };
  wirePicker(`sb-aw-${key}`, (c) => run(async () => { clearQ(); const id = await save(tab, { ...base, ...fromCard(tab, {}, c) }); draw(); showNew(id); }));
  $(`#sb-aw-free-${key}`, main)?.addEventListener('click', () => run(async () => { clearQ(); const id = await save(tab, { ...base, name: '' }); draw(); showNew(id); }));
}
const qMatch = (r, q, keys) => { const s = String(q || '').trim().toLowerCase(); if (!s) return true; return [whoName(r), ...keys.map((k) => r[k])].join(' ').toLowerCase().includes(s) || (digits(s).length >= 4 && keys.some((k) => digits(r[k]).includes(digits(s)))); };
const searchBar = (ph) => `<input type="search" id="sb-q" placeholder="${h(ph)}" value="${h(V.q)}">`;
const wireSearch = (main) => { const q = $('#sb-q', main); if (q) q.oninput = debounce((x) => { V.q = x.target.value; draw(); keepFocus('sb-q'); }, 300); };

// ---------- טראנספארטאציע ----------
const drivers = () => [...(D.SbDrivers || [])].sort((a, b) => whoName(a).localeCompare(whoName(b), 'he'));
const driverLabel = (d) => (d ? [whoName(d) || '—', d.from, d.when].filter(Boolean).join(' · ') : '');
const ridersOf = (d) => (D.SbRiders || []).filter((r) => String(r.driver_id) === String(d.driver_id));
const RIDER_COLS = [['name', 'נאמען', 'who'], ['phone', 'טעלעפאן'], ['phone2', 'נאך א טעלעפאן'], ['from', 'פון וואו'], ['time', 'ווען', 'text', 'sm'], ['event_id', 'אירוע', 'event'], ['driver_id', 'שאפער', 'driver'], ['note', 'הערה', 'area']];
const DRIVER_COLS = [['name', 'שאפער', 'who'], ['phone', 'טעלעפאן'], ['phone2', 'נאך א טעלעפאן'], ['from', 'פון וואו'], ['when', 'ווען פארט ער', 'text', 'sm'], ['event_id', 'אירוע', 'event'], ['seats', 'פלעצער', 'text', 'sm'], ['note', 'הערה', 'area']];
function transportHtml() {
  const sub = [['riders', `🧍 פאסאזשירן (${(D.SbRiders || []).length})`], ['drivers', `🚗 שאפערס (${(D.SbDrivers || []).length})`]];
  const nav = `<nav class="sb-sub">${sub.map(([k, l]) => `<button type="button" data-tr="${k}" class="${V.tr === k ? 'on' : ''}">${l}</button>`).join('')}</nav>`;
  const { f } = V;
  if (V.tr === 'drivers') {
    const list = drivers().filter((d) => (!f.inv || String(d.event_id) === f.inv) && qMatch(d, V.q, ['phone', 'phone2', 'from', 'note']));
    return `${nav}${addWhoBar('SbDrivers', 'א שאפער')}
      <div class="sb-bar sb-filters">${searchBar('זוכן…')}<label>אירוע <select id="sb-fe">${evOptions(f.inv, 'אלע')}</select></label><span class="sb-count">${list.length}</span><span class="sb-sp"></span>
        <button type="button" class="sb-btn" id="sb-t-pr">🖨 דרוקן</button><button type="button" class="sb-btn" id="sb-t-xl">⬇ עקסעל</button></div>
      ${editTable('SbDrivers', list, DRIVER_COLS, { extra: (d) => { const n = ridersOf(d).length; return `<button type="button" class="sb-btn sb-prog" data-dshow="${h(d.driver_id)}" title="די פאסאזשירן פון דעם שאפער">👥 ${n}${d.seats ? `/${h(d.seats)}` : ''}</button>`; } })}`;
  }
  const list = [...(D.SbRiders || [])].filter((r) => (!f.inv || String(r.event_id) === f.inv) && (!f.caller || (f.caller === '-' ? !r.driver_id : String(r.driver_id) === f.caller)) && qMatch(r, V.q, ['phone', 'phone2', 'from', 'note']))
    .sort((a, b) => timeKey(a.time) - timeKey(b.time) || whoName(a).localeCompare(whoName(b), 'he'));
  return `${nav}${addWhoBar('SbRiders', 'א פאסאזשיר')}
    <div class="sb-bar sb-filters">${searchBar('זוכן…')}<label>אירוע <select id="sb-fe">${evOptions(f.inv, 'אלע')}</select></label>
      <label>שאפער <select id="sb-fd"><option value="">אלע</option><option value="-"${f.caller === '-' ? ' selected' : ''}>⚠ נאך אן א שאפער</option>${drivers().map((d) => `<option value="${h(d.driver_id)}"${f.caller === String(d.driver_id) ? ' selected' : ''}>${h(driverLabel(d))}</option>`).join('')}</select></label>
      <span class="sb-count">${list.length}</span><span class="sb-sp"></span>
      <button type="button" class="sb-btn" id="sb-t-pr">🖨 דרוקן</button><button type="button" class="sb-btn" id="sb-t-xl">⬇ עקסעל</button></div>
    ${editTable('SbRiders', list, RIDER_COLS)}`;
}
function wireTransport(main) {
  $$('[data-tr]', main).forEach((b) => { b.onclick = () => { V.tr = b.dataset.tr; V.q = ''; V.f.caller = ''; draw(); }; });
  $('#sb-fe', main)?.addEventListener('change', (x) => { V.f.inv = x.target.value; draw(); });
  $('#sb-fd', main)?.addEventListener('change', (x) => { V.f.caller = x.target.value; draw(); });
  $$('[data-dshow]', main).forEach((b) => { b.onclick = () => { V.tr = 'riders'; V.f.caller = b.dataset.dshow; V.q = ''; draw(); }; });
  wireSearch(main);
  const tab = V.tr === 'drivers' ? 'SbDrivers' : 'SbRiders';
  wireAddWho(main, tab, { event_id: V.f.inv || '', ...(tab === 'SbRiders' && V.f.caller && V.f.caller !== '-' ? { driver_id: V.f.caller } : {}) });
  wireEditTable(main, tab, { title: tab === 'SbDrivers' ? 'שאפערס' : `פאסאזשירן${V.f.caller && V.f.caller !== '-' ? ` – ${driverLabel(byId('SbDrivers', V.f.caller))}` : ''}` });
}

// ---------- אש"ל ----------
const hosts = () => [...(D.SbHosts || [])].sort((a, b) => whoName(a).localeCompare(whoName(b), 'he'));
const guestsOfHost = (x) => (D.SbAshGuests || []).filter((g) => String(g.host_id) === String(x.host_id));
const num = (v) => Number((String(v || '').match(/\d+(\.\d+)?/) || [0])[0]) || 0;
const fourOf = (g) => [num(g.men), num(g.women), num(g.boys), num(g.girls)];
const peopleOf = (g) => { const t = fourOf(g).reduce((a, b) => a + b, 0); return t || num(g.people) || 1; };
const hostLoad = (x) => guestsOfHost(x).reduce((s, g) => s + peopleOf(g), 0);
const hostLabel = (x) => (x ? `${whoName(x) || '—'}${x.address ? ` – ${x.address}` : ''} (${hostLoad(x)}${x.beds ? `/${x.beds}` : ''})` : '');
const MEALS = ['ביידע סעודות', 'נאר ליל שבת קודש', 'נאר שבת קודש ביום'];
const PERIODS = ['שבת שבע ברכות', 'לויט די דאטעס אין דער הערה', 'נישט פאר שבת'];
const noShab = (g) => g.lodge && g.period === PERIODS[2];
const FOUR = [['men', 'מענער', 'text', 'sm'], ['women', 'פרויען', 'text', 'sm'], ['boys', 'אינגלעך', 'text', 'sm'], ['girls', 'מיידלעך', 'text', 'sm']];
const MEAL_COLS = [['name', 'נאמען', 'who'], ['phone', 'טעלעפאן'], ...FOUR, ['meal', 'סעודה', MEALS], ['note', 'הערה', 'area']];
const LODGE_COLS = [['name', 'גאסט', 'who'], ['phone', 'טעלעפאן'], ['period', 'ווען', PERIODS], ['host_id', 'ביי וועמען', 'host'], ...FOUR, ['meal', 'סעודה', MEALS], ['note', 'הערה', 'area']];
const ASH_BASE = { meal: MEALS[0] };
const atMeal = (g, which) => { if (noShab(g)) return false; const m = g.meal || MEALS[0]; return m === MEALS[0] || m === which; };
function mealSum(list, which) {
  const t = [0, 0, 0, 0];
  list.filter((g) => atMeal(g, which)).forEach((g) => fourOf(g).forEach((n, i) => { t[i] += n; }));
  return t;
}
const sumCard = (title, t) => `<div class="sb-msum"><b>${h(title)}</b>
  <div class="sb-msum-row"><span>👨 מענער <em>${t[0]}</em></span><span>👦 אינגלעך <em>${t[2]}</em></span><span class="sb-msum-tot">צד הגברים <em>${t[0] + t[2]}</em></span></div>
  <div class="sb-msum-row"><span>👩 פרויען <em>${t[1]}</em></span><span>👧 מיידלעך <em>${t[3]}</em></span><span class="sb-msum-tot">צד הנשים <em>${t[1] + t[3]}</em></span></div>
  <div class="sb-msum-row sb-msum-all"><span>מבוגרים <em>${t[0] + t[1]}</em></span><span>קינדער <em>${t[2] + t[3]}</em></span><span>אלע <em>${t.reduce((a, b) => a + b, 0)}</em></span></div></div>`;
const HOST_COLS = [['name', 'בעל אכסניא', 'who'], ['address', 'אדרעס'], ['phone', 'טעלעפאן'], ['phone2', 'נאך א טעלעפאן'], ['beds', 'בעטן', 'text', 'sm'], ['nights', 'פריי אויף וועלכע נעכט'], ['note', 'הערה', 'area']];
const setting = (k) => (D.SbSettings || []).find((s) => s.key === k);
async function setSetting(k, value) { const s = setting(k); await save('SbSettings', { ...(s || { key: k }), value }); }
// ---- איבערבליק (נאר צו קוקן, אן עדיטירן) ----
const gPhone = (g) => { if (g.phone) return g.phone; const c = g.contact_id && contactOf(g.contact_id); return c ? formatPhone(phoneOfC(c)) || '' : ''; };
const hostEmpty = (x) => !whoName(x) && !x.address && !x.phone;
const guestEmpty = (g) => !whoName(g) && !g.phone && !g.contact_id;
const fourTxt = (g) => { const [m, w, b, gl] = fourOf(g); const p = [m && `${m} מענער`, w && `${w} פרויען`, b && `${b} אינגלעך`, gl && `${gl} מיידלעך`].filter(Boolean).join(' · '); return p || ''; };
function ashOverview() {
  const hs = hosts().filter((x) => !hostEmpty(x));
  const gs = (D.SbAshGuests || []).filter((g) => g.lodge && !guestEmpty(g));
  const hostIds = new Set(hs.map((x) => String(x.host_id)));
  const busy = hs.filter((x) => guestsOfHost(x).some((g) => g.lodge));
  const free = hs.filter((x) => !guestsOfHost(x).some((g) => g.lodge));
  const loose = gs.filter((g) => !g.host_id || !hostIds.has(String(g.host_id))).sort((a, b) => whoName(a).localeCompare(whoName(b), 'he'));
  const ppl = (l) => l.reduce((t, g) => t + peopleOf(g), 0);
  const gLine = (g) => `<li><b>${h(whoName(g) || '—')}</b>${gPhone(g) ? ` <span dir="ltr">${h(gPhone(g))}</span>` : ''}
      <span class="ov-tag">${peopleOf(g)} נפשות${fourTxt(g) ? ` (${h(fourTxt(g))})` : ''}</span>${g.period ? `<span class="ov-tag">${h(g.period)}</span>` : ''}${g.note ? `<div class="ov-note">${h(g.note)}</div>` : ''}</li>`;
  const hHead = (x) => `<div class="ov-hh"><b>🏠 ${h(whoName(x) || '—')}</b>${x.address ? ` · ${h(x.address)}` : ''}${x.phone ? ` · <span dir="ltr">${h(x.phone)}</span>` : ''}${x.beds ? `<div class="ov-note">בעטן: ${h(x.beds)}</div>` : ''}</div>`;
  const body = `<div class="ov-sum"><span>🏠 דירות <b>${hs.length}</b></span><span>✅ באזעצט <b>${busy.length}</b></span><span>🟢 נאך פריי <b>${free.length}</b></span><span>🛏 געסט <b>${gs.length}</b> (${ppl(gs)} נפשות)</span><span class="${loose.length ? 'ov-warn' : ''}">⚠ נאך נישט איינגעטיילט <b>${loose.length}</b> (${ppl(loose)} נפשות)</span></div>
    <h3>⚠ געסט וואס זענען נאך נישט איינגעטיילט (${loose.length})</h3>
    ${loose.length ? `<ul class="ov-list">${loose.map(gLine).join('')}</ul>` : '<p class="ov-ok">✓ אלע געסט זענען איינגעטיילט</p>'}
    <h3>🟢 דירות וואס זענען נאך פריי (${free.length})</h3>
    ${free.length ? `<div class="ov-grid">${free.map((x) => `<div class="ov-card">${hHead(x)}${x.note ? `<div class="ov-note">${h(x.note)}</div>` : ''}</div>`).join('')}</div>` : '<p class="ov-ok">אלע דירות זענען באזעצט</p>'}
    <h3>✅ ווער שלאפט ביי וועמען (${busy.length} דירות)</h3>
    <div class="ov-grid">${busy.map((x) => { const l = guestsOfHost(x).filter((g) => g.lodge); return `<div class="ov-card">${hHead(x)}<div class="ov-cnt">${l.length} משפחות · ${ppl(l)} נפשות</div><ul class="ov-list">${l.map(gLine).join('')}</ul></div>`; }).join('')}</div>`;
  return body;
}
const OV_CSS = `.ov-sum{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 12px}.ov-sum span{background:#0b1733;color:#f2d98c;border-radius:8px;padding:5px 10px;font-size:14px}.ov-sum .ov-warn{background:#8a1c1c;color:#fff}
.ov-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:10px}.ov-card{border:1px solid #b8902f;border-radius:10px;padding:8px 10px;background:#fffdf6;break-inside:avoid}
.ov-hh{border-bottom:1px dashed #b8902f;padding-bottom:4px;margin-bottom:4px}.ov-cnt{font-size:12px;color:#6b5a2a}.ov-list{margin:4px 0;padding-inline-start:18px}.ov-list li{margin:4px 0}
.ov-tag{display:inline-block;background:#f3e7cc;border-radius:6px;padding:0 6px;margin-inline-start:6px;font-size:12px}.ov-note{font-size:12px;color:#555}.ov-ok{color:#1b6b2a}`;
function ashalHtml() {
  const resp = splitIds(setting('ashal_askanim')?.value);
  const head = `<div class="sb-bar sb-evlists"><b>🤝 אחראים אויף אש"ל:</b>
      ${resp.map((id) => `<span class="sb-chip on">${h(askanName(id))} <button type="button" class="sb-x" data-resx="${h(id)}" title="ארויסנעמען">✕</button></span>`).join('') || '<span class="sb-muted">נאך קיינער</span>'}
      <select id="sb-res-add">${askanOptions('', '➕ צולייגן אן עסקן…')}</select><span class="sb-sp"></span>
      ${V.ash === 'view' ? '' : '<button type="button" class="sb-btn gold" id="sb-ash-view">👁 איבערבליק – ווער שלאפט ביי וועמען</button>'}
      ${V.ash === 'hosts' || V.ash === 'view' ? '<button type="button" class="sb-btn gold" id="sb-ash-back">→ צוריק צו סעודות און לינה</button>' : `<button type="button" class="sb-btn gold" id="sb-ash-hosts">🏠 בעלי אכסניא (${(D.SbHosts || []).length})</button>`}</div>`;
  if (V.ash === 'view') {
    return `${head}<div class="sb-bar"><h3 class="sb-h3">👁 לינה – איבערבליק</h3><span class="sb-sp"></span><button type="button" class="sb-btn" id="sb-ov-pr">🖨 דרוקן</button></div>
      <style>${OV_CSS}</style><div class="sb-ov">${ashOverview()}</div>`;
  }
  if (V.ash === 'hosts') {
    const list = hosts().filter((x) => qMatch(x, V.q, ['address', 'phone', 'phone2', 'nights', 'note']));
    return `${head}<h3 class="sb-h3">🏠 בעלי אכסניא</h3>${addWhoBar('SbHosts', 'א בעל אכסניא')}
      <div class="sb-bar sb-filters">${searchBar('זוכן…')}<span class="sb-count">${list.length}</span><span class="sb-sp"></span>
        <button type="button" class="sb-btn" id="sb-t-pr">🖨 דרוקן</button><button type="button" class="sb-btn" id="sb-t-xl">⬇ עקסעל</button></div>
      ${editTable('SbHosts', list, HOST_COLS, { extra: (x) => { const n = hostLoad(x); const full = x.beds && n >= Number(x.beds); return `<button type="button" class="sb-btn sb-prog ${full ? 'full' : ''}" data-hshow="${h(x.host_id)}" title="די געסט ביי אים">👥 ${n}${x.beds ? `/${h(x.beds)}` : ''}</button>`; } })}`;
  }
  const all = [...(D.SbAshGuests || [])];
  const byNm = (a, b) => whoName(a).localeCompare(whoName(b), 'he');
  const meals = all.filter((g) => !noShab(g) && qMatch(g, V.q, ['phone', 'note'])).sort((a, b) => (a.lodge ? 1 : 0) - (b.lodge ? 1 : 0) || byNm(a, b));
  const hf = V.f.caller;
  const lodge = all.filter((g) => g.lodge && (!hf || (hf === '-' ? !g.host_id : String(g.host_id) === hf)) && qMatch(g, V.q, ['phone', 'note'])).sort(byNm);
  const lodgeAll = all.filter((g) => g.lodge);
  const lodgePpl = lodgeAll.reduce((s2, g) => s2 + peopleOf(g), 0);
  const mealCols = [['lodge', '', 'lodgemark'], ...MEAL_COLS];
  return `${head}
    <div class="sb-bar sb-filters">${searchBar('זוכן א נאמען / טעלעפאן…')}<span class="sb-sp"></span></div>
    <div class="sb-ash2">
      <section class="sb-ashcol">
        <h3 class="sb-h3">🍽 סעודות <small>(${meals.length})</small></h3>
        <div class="sb-msums">${sumCard('סעודת ליל שבת קודש', mealSum(all, MEALS[1]))}${sumCard('סעודת שבת קודש ביום', mealSum(all, MEALS[2]))}</div>
        <p class="sb-muted">🛏 = קומט אויך שלאפן — ווערט אריינגערעכנט אויטאמאטיש פון דער לינה.</p>
        ${addWhoBar('SbAshGuests', 'צו די סעודות', 'meal')}
        <div class="sb-bar"><span class="sb-sp"></span><button type="button" class="sb-btn" id="sb-m-pr">🖨 דרוקן</button><button type="button" class="sb-btn" id="sb-m-xl">⬇ עקסעל</button></div>
        ${cardRows('SbAshGuests', meals, [[['lodge', '', 'lodgemark'], ['name', 'נאמען', 'who'], ['phone', 'טעלעפאן'], ['meal', 'סעודה', MEALS]], FOUR, [['note', 'הערה', 'area']]])}
      </section>
      <section class="sb-ashcol">
        <h3 class="sb-h3">🛏 לינה <small>(${lodgeAll.length} · ${lodgePpl} נפשות)</small></h3>
        ${hf ? `<div class="sb-bar"><span class="sb-chip on">${hf === '-' ? '⚠ נאך נישט איינגעטיילט' : `ביי ${h(hostLabel(byId('SbHosts', hf)))}`} <button type="button" class="sb-x" id="sb-hf-x" title="אלע">✕</button></span></div>` : ''}
        ${addWhoBar('SbAshGuests', 'צו דער לינה', 'lodge')}
        <div class="sb-bar"><label>ביי וועמען <select id="sb-fh"><option value="">אלע</option><option value="-"${hf === '-' ? ' selected' : ''}>⚠ נאך נישט איינגעטיילט</option>${hosts().map((x) => `<option value="${h(x.host_id)}"${hf === String(x.host_id) ? ' selected' : ''}>${h(hostLabel(x))}</option>`).join('')}</select></label>
          <span class="sb-sp"></span><button type="button" class="sb-btn" id="sb-l-pr">🖨 דרוקן</button><button type="button" class="sb-btn" id="sb-l-xl">⬇ עקסעל</button></div>
        ${cardRows('SbAshGuests', lodge, [[['name', 'גאסט', 'who'], ['phone', 'טעלעפאן'], ['period', 'ווען', PERIODS], ['host_id', 'ביי וועמען', 'host']], [...FOUR, ['meal', 'סעודה', MEALS]], [['note', 'הערה', 'area']]])}
      </section>
    </div>`;
}
function wireAshal(main) {
  $('#sb-res-add', main).onchange = (x) => run(async () => { if (!x.target.value) return; await setSetting('ashal_askanim', [...new Set([...splitIds(setting('ashal_askanim')?.value), x.target.value])].join(',')); draw(); });
  $$('[data-resx]', main).forEach((b) => { b.onclick = () => run(async () => { await setSetting('ashal_askanim', splitIds(setting('ashal_askanim')?.value).filter((y) => y !== b.dataset.resx).join(',')); draw(); }); });
  $('#sb-ash-hosts', main)?.addEventListener('click', () => { V.ash = 'hosts'; V.q = ''; draw(); });
  $('#sb-ash-back', main)?.addEventListener('click', () => { V.ash = 'guests'; V.q = ''; draw(); });
  $('#sb-ash-view', main)?.addEventListener('click', () => { V.ash = 'view'; V.q = ''; draw(); });
  if (V.ash === 'view') { $('#sb-ov-pr', main).onclick = () => printWin('אש"ל – ווער שלאפט ביי וועמען', ashOverview(), OV_CSS); return; }
  $('#sb-fh', main)?.addEventListener('change', (x) => { V.f.caller = x.target.value; draw(); });
  $('#sb-hf-x', main)?.addEventListener('click', () => { V.f.caller = ''; draw(); });
  $$('[data-hshow]', main).forEach((b) => { b.onclick = () => { V.ash = 'guests'; V.f.caller = b.dataset.hshow; V.q = ''; draw(); }; });
  $$('[data-lodgeon]', main).forEach((b) => { b.onclick = () => run(async () => {
    const g = byId('SbAshGuests', b.dataset.lodgeon); if (!g) return;
    await save('SbAshGuests', { ...g, lodge: g.lodge ? '' : '1', period: g.period || PERIODS[0] }); draw();
  }); });
  wireSearch(main);
  if (V.ash === 'hosts') { wireAddWho(main, 'SbHosts'); wireEditTable(main, 'SbHosts', { title: 'אש"ל – בעלי אכסניא' }); return; }
  wireAddWho(main, 'SbAshGuests', { ...ASH_BASE }, 'meal');
  wireAddWho(main, 'SbAshGuests', { ...ASH_BASE, lodge: '1', period: PERIODS[0], ...(V.f.caller && V.f.caller !== '-' ? { host_id: V.f.caller } : {}) }, 'lodge');
  wireEditTable(main, 'SbAshGuests');
  const all = D.SbAshGuests || [];
  const dump = (title, cols, list, sums) => {
    const rows = list.map((r) => rowPlain(r, cols));
    return { title, labels: cols.map(([, l]) => l), rows, sums };
  };
  const mealList = () => all.filter((g) => !noShab(g)).sort((a, b) => whoName(a).localeCompare(whoName(b), 'he'));
  const lodgeList = () => all.filter((g) => g.lodge).sort((a, b) => whoName(a).localeCompare(whoName(b), 'he'));
  const MC = [...MEAL_COLS, ['lodge', 'לינה', 'lodgemark']];
  $('#sb-m-xl', main).onclick = () => { const d = dump('', MC, mealList()); downloadXlsx('אשל-סעודות', d.labels, d.rows); };
  $('#sb-l-xl', main).onclick = () => { const d = dump('', LODGE_COLS, lodgeList()); downloadXlsx('אשל-לינה', d.labels, d.rows); };
  $('#sb-m-pr', main).onclick = () => {
    const n = mealSum(all, MEALS[1]); const d = mealSum(all, MEALS[2]);
    const line = (t, a) => `${t}: מענער ${a[0]} · פרויען ${a[1]} · אינגלעך ${a[2]} · מיידלעך ${a[3]}`;
    printTable(`אש"ל – סעודות  |  ${line('ליל שב"ק', n)}  |  ${line('שב"ק ביום', d)}`, MC.map(([, l]) => l), mealList().map((r) => rowPlain(r, MC)));
  };
  $('#sb-l-pr', main).onclick = () => printTable('אש"ל – לינה', LODGE_COLS.map(([, l]) => l), lodgeList().map((r) => rowPlain(r, LODGE_COLS)));
}

// ---------- 🎵 ניגונים: סדר פאר די זינגער און דעם ארקעסטער ----------
// די נתונים ליגן אין גיליון התצוגה (פומבי, CONFIG.DISPLAY_SHEET_ID), לשונית Songs — דער פומבי'דיגער בלאט ungvar.org/songs לייענט פון דארט.
// א קובץ (mp3): אין דרייב, "ווער עס האט דעם לינק" — מ'שפילט אים אינעם בלאט אליין.
const SONG_TAB = 'Songs';
const SONG_HEAD = ['song_id', 'event_id', 'event_title', 'ord', 'kind', 'title', 'yt', 'file_id', 'note', 'updated_at', 'by', 'prio', 'learn', 'rec', 'nowords'];
const PRIOS = [['1', '⭐ Must'], ['2', 'Only if known']];
const SONG_FOLDER = 'ungvar.org – ניגונים';
let SONGS = null; // null = נאך נישט געלאדנט
let songsLoading = false;
const songSheet = () => otherSheet(CONFIG.DISPLAY_SHEET_ID);
async function loadSongs() {
  const sh = songSheet();
  let rows;
  try { rows = await sh.read(`${SONG_TAB}!A1:O2000`); } catch { await sh.addTab(SONG_TAB); await sh.write(`${SONG_TAB}!A1:O1`, [SONG_HEAD]); rows = [SONG_HEAD]; }
  if (!rows.length || rows[0][0] !== 'song_id') { await sh.write(`${SONG_TAB}!A1:O1`, [SONG_HEAD]); rows = [SONG_HEAD, ...rows.filter((r) => r[0] && r[0] !== 'song_id')]; }
  SONGS = rows.slice(1).filter((r) => r[0]).map((r) => Object.fromEntries(SONG_HEAD.map((k, i) => [k, String(r[i] ?? '')])));
}
let songSaveT = null;
let songSaving = Promise.resolve();
function saveSongs(now = false) {
  clearTimeout(songSaveT);
  const go = () => { songSaving = songSaving.then(async () => {
    const sh = songSheet();
    const list = [...SONGS].sort((a, b) => Number(a.event_id) - Number(b.event_id) || Number(a.ord) - Number(b.ord));
    await sh.clear(`${SONG_TAB}!A2:O2000`);
    if (list.length) await sh.write(`${SONG_TAB}!A1:O${list.length + 1}`, [SONG_HEAD, ...list.map((x) => SONG_HEAD.map((k) => x[k] ?? ''))]);
  }).catch((e) => ui.toast(ui.friendlyError(e), 'error')); };
  if (now) go(); else songSaveT = setTimeout(go, 900);
}
const songStamp = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const songsOf = (eid) => (SONGS || []).filter((s) => String(s.event_id) === String(eid)).sort((a, b) => Number(a.ord) - Number(b.ord));
const songEv = () => V.sev || String(events()[0]?.event_id || '');
function ytInfo(url) {
  const u = String(url || '').trim();
  const m = u.match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})/);
  if (!m) return null;
  const t = u.match(/[?&#](?:t|start)=(\d+)(?:s)?/);
  return { id: m[1], start: t ? Number(t[1]) : 0 };
}
const recUrl = (id) => `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`;
const recPlayer = (s) => `<audio class="sb-sp-r" controls autoplay src="${recUrl(s.rec)}" onerror="this.outerHTML='<iframe class=&quot;sb-sp-a&quot; src=&quot;https://drive.google.com/file/d/${encodeURIComponent(s.rec)}/preview&quot;></iframe>'"></audio>`;
const songPlayer = (s) => {
  if (s.file_id) return `<iframe class="sb-sp-a" src="https://drive.google.com/file/d/${encodeURIComponent(s.file_id)}/preview" allow="autoplay" loading="lazy"></iframe>`;
  const y = ytInfo(s.yt);
  if (y) return `<iframe class="sb-sp-y" src="https://www.youtube-nocookie.com/embed/${y.id}?rel=0&autoplay=1${y.start ? `&start=${y.start}` : ''}" allow="autoplay; encrypted-media" allowfullscreen></iframe>`;
  return '';
};
function songsHtml() {
  // 🎵 דער סדר הניגונים איז אריבער צום פומבי'דיגן בלאט ungvar.org/songs (עריכה דארט מיט א קוד)
  return `<div class="sb-songs-moved"><div class="sb-sm-ic">🎵</div>
      <h3>דער סדר הניגונים איז יעצט אויפן בלאט <b dir="ltr">ungvar.org/songs</b></h3>
      <p>דארט זעט מען און מ'הערט די ניגונים. צו טוישן — דרוקט "✏ עריכה" אויפן בלאט און שרייבט אריין דעם קוד.</p>
      <a class="sb-btn gold sb-bigup" href="/songs/" target="_blank" rel="noopener">🌐 עפענען דעם בלאט פון די ניגונים</a></div>`;
}
function songsHtmlOld() {
  if (SONGS === null) {
    if (!songsLoading) { songsLoading = true; loadSongs().then(() => { songsLoading = false; if (V.main === 'songs') draw(); }).catch((e) => { songsLoading = false; SONGS = []; ui.toast(ui.friendlyError(e), 'error'); }); }
    return '<p class="sb-empty">לאדט…</p>';
  }
  const eid = songEv();
  const list = songsOf(eid);
  const pub = `${location.origin}/songs/?e=${encodeURIComponent(eid)}`;
  let n = 0;
  const row = (s, i) => {
    const id = h(s.song_id);
    const moves = `<span class="sb-sg-mv"><button type="button" class="sb-x" data-smv="${id}" data-d="-1" title="ארויף"${i === 0 ? ' disabled' : ''}>▲</button><button type="button" class="sb-x" data-smv="${id}" data-d="1" title="אראפ"${i === list.length - 1 ? ' disabled' : ''}>▼</button><button type="button" class="sb-x" data-sdel="${id}" title="אויסמעקן">✕</button></span>`;
    if (s.kind === 'head') return `<div class="sb-sg sb-sg-head">${moves}<input data-sf="title" data-sid="${id}" value="${h(s.title)}" placeholder="כותרת — למשל: קבלת פנים, באדעקנס, חופה…"></div>`;
    n += 1;
    const y = ytInfo(s.yt);
    const has = s.file_id || y;
    return `<div class="sb-sg">
      <div class="sb-sg-l"><b class="sb-sg-n">${n}</b>
        <label class="sb-cf"><span>ניגון</span><input data-sf="title" data-sid="${id}" value="${h(s.title)}" placeholder="נאמען פונעם ניגון"></label>
        <label class="sb-cf"><span>יוטיוב / לינק</span><input data-sf="yt" data-sid="${id}" value="${h(s.yt)}" dir="ltr" placeholder="https://youtu.be/…"></label>
        <span class="sb-sg-file">${s.file_id ? `<span class="sb-chip on">🎧 קובץ <button type="button" class="sb-x" data-sfx="${id}" title="ארויסנעמען דעם קובץ">✕</button></span>` : `<button type="button" class="sb-btn" data-sup="${id}" title="ארויפלייגן א mp3 פונעם קאמפיוטער">🎧 קובץ</button>`}</span>
        <span class="sb-sg-file">${s.rec ? `<span class="sb-chip on">🎙 הקלטה <button type="button" class="sb-x" data-srx="${id}" title="אויסמעקן די הקלטה">✕</button></span>` : `<button type="button" class="sb-btn" data-srec="${id}" title="אויפנעמען א זמזום פונעם מיקראפאן">🎙 הקלטה</button>`}</span>
        ${moves}</div>
      <div class="sb-sg-l"><label class="sb-cf sm2"><span>חשיבות</span><select data-sf="prio" data-sid="${id}"><option value="">—</option>${PRIOS.map(([v, l]) => `<option value="${v}"${s.prio === v ? ' selected' : ''}>${h(l)}</option>`).join('')}</select></label>
        <label class="sb-sg-learn ${s.learn ? 'on' : ''}"><input type="checkbox" data-slearn="${id}"${s.learn ? ' checked' : ''}> 🆕 נייע זיך אויסצולערנען</label>
        <label class="sb-sg-learn ${s.nowords ? 'on' : ''}"><input type="checkbox" data-snow="${id}"${s.nowords ? ' checked' : ''}> 🎶 אן קיין ווערטער</label></div>
      <div class="sb-sg-l"><label class="sb-cf wide"><span>וואס צו שפילן / ווי אזוי</span><textarea data-sf="note" data-sid="${id}" rows="1">${h(s.note)}</textarea></label></div>
      ${has || s.rec ? `<div class="sb-sg-l">${has ? `<button type="button" class="sb-btn gold" data-splay="${id}">▶ הערן</button>` : ''}${s.rec ? `<button type="button" class="sb-btn gold" data-srplay="${id}">🎙 זמזום</button>` : ''}<div class="sb-sg-pl" id="sb-pl-${id}"></div></div>` : ''}${s.yt && !y ? `<div class="sb-sg-l sb-muted">⚠ דער לינק איז נישט פון יוטיוב — אויפן בלאט ווערט ער געוויזן ווי א לינק</div>` : ''}
    </div>`;
  };
  return `<div class="sb-bar sb-filters"><label>אירוע <select id="sb-sev">${events().map((e) => `<option value="${h(e.event_id)}"${String(e.event_id) === String(eid) ? ' selected' : ''}>${h(evName(e))}</option>`).join('')}</select></label>
      <span class="sb-count">${list.filter((s) => s.kind !== 'head').length} ניגונים</span><span class="sb-sp"></span>
      <button type="button" class="sb-btn" id="sb-s-pr">🖨 דרוקן</button>
      <a class="sb-btn gold" href="${h(pub)}" target="_blank" rel="noopener">🌐 דער פומבי'דיגער בלאט</a>
      <button type="button" class="sb-btn" id="sb-s-copy" title="${h(pub)}">📋 קאפירן דעם לינק</button></div>
    <p class="sb-muted">דער פומבי'דיגער בלאט (פאר די זינגער און דעם ארקעסטער): <b dir="ltr">${h(pub.replace(/^https?:\/\//, ''))}</b> — יעדע ענדערונג דא ווייזט זיך דארט באלד.</p>
    <div class="sb-sgs">${list.map((s, i) => row(s, i) + ((i === list.length - 1 || list[i + 1].kind === 'head') && list.some((x, j) => j <= i && x.kind === 'head')
      ? `<button type="button" class="sb-sg-addin" data-saddafter="${h(s.song_id)}">＋ ניגון אין דער גרופע${(() => { const hd = [...list.slice(0, i + 1)].reverse().find((x) => x.kind === 'head'); return hd?.title ? ` "${h(hd.title)}"` : ''; })()}</button>` : '')).join('') || '<p class="sb-empty">נאך גארנישט — לייגט צו א כותרת אדער א ניגון</p>'}</div>
    <div class="sb-bar"><button type="button" class="sb-btn" id="sb-s-head">＋ כותרת</button><button type="button" class="sb-btn gold" id="sb-s-add">＋ ניגון</button></div>`;
}
function wireSongs() { /* דער בלאט איז אריבער צו ungvar.org/songs */ }
function wireSongsOld(main) {
  if (SONGS === null) return;
  const eid = songEv();
  const by = () => state.email || '';
  $('#sb-sev', main).onchange = (x) => { V.sev = x.target.value; draw(); };
  const ev = byId('SbEvents', eid);
  const add = (kind) => {
    const list = songsOf(eid);
    const id = String(Math.max(0, ...(SONGS || []).map((s) => Number(s.song_id) || 0)) + 1);
    SONGS.push({ song_id: id, event_id: eid, event_title: evName(ev), ord: String((Number(list[list.length - 1]?.ord) || 0) + 1), kind, title: '', yt: '', file_id: '', note: '', updated_at: songStamp(), by: by(), prio: '', learn: '', rec: '', nowords: '' });
    saveSongs(true); draw();
    setTimeout(() => { const ins = $$('[data-sf="title"]'); ins[ins.length - 1]?.focus(); }, 30);
  };
  $('#sb-s-head', main).onclick = () => add('head');
  $$('[data-saddafter]', main).forEach((b) => { b.onclick = () => {
    const list = songsOf(eid); const i = list.findIndex((x) => x.song_id === b.dataset.saddafter);
    const id = String(Math.max(0, ...(SONGS || []).map((x) => Number(x.song_id) || 0)) + 1);
    const obj = { song_id: id, event_id: eid, event_title: evName(ev), ord: '0', kind: 'song', title: '', yt: '', file_id: '', note: '', updated_at: songStamp(), by: by(), prio: '', learn: '', rec: '', nowords: '' };
    list.splice(i + 1, 0, obj); list.forEach((x, k) => { x.ord = String(k + 1); }); SONGS.push(obj);
    saveSongs(true); draw();
    setTimeout(() => { document.querySelector(`[data-sf="title"][data-sid="${id}"]`)?.focus(); }, 30);
  }; });
  $('#sb-s-add', main).onclick = () => add('song');
  $$('[data-sf]', main).forEach((el) => el.addEventListener('input', () => {
    const s = SONGS.find((x) => x.song_id === el.dataset.sid); if (!s) return;
    s[el.dataset.sf] = el.value; s.event_title = evName(ev); s.updated_at = songStamp(); s.by = by();
    saveSongs();
  }));
  $$('[data-sf="yt"]', main).forEach((el) => el.addEventListener('change', () => draw()));
  $$('[data-smv]', main).forEach((b) => { b.onclick = () => {
    const list = songsOf(eid); const i = list.findIndex((s) => s.song_id === b.dataset.smv); const j = i + Number(b.dataset.d);
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    list.forEach((s, k) => { s.ord = String(k + 1); });
    saveSongs(true); draw();
  }; });
  $$('[data-sdel]', main).forEach((b) => { b.onclick = () => {
    const s = SONGS.find((x) => x.song_id === b.dataset.sdel); if (!s) return;
    if (!confirm(`אויסמעקן "${s.title || (s.kind === 'head' ? 'כותרת' : 'ניגון')}"?`)) return;
    SONGS = SONGS.filter((x) => x !== s); saveSongs(true); draw();
  }; });
  $$('[data-sfx]', main).forEach((b) => { b.onclick = () => { const s = SONGS.find((x) => x.song_id === b.dataset.sfx); if (!s) return; s.file_id = ''; saveSongs(true); draw(); }; });
  $$('[data-splay]', main).forEach((b) => { b.onclick = () => {
    const s = SONGS.find((x) => x.song_id === b.dataset.splay); const box = document.getElementById(`sb-pl-${b.dataset.splay}`);
    if (!s || !box) return;
    if (box.dataset.k === 'play') { box.innerHTML = ''; box.dataset.k = ''; b.textContent = '▶ הערן'; return; }
    box.innerHTML = songPlayer(s); box.dataset.k = 'play'; b.textContent = '⏹ צומאכן';
  }; });
  $$('[data-sup]', main).forEach((b) => { b.onclick = async () => {
    try { await ensureDriveScope(); } catch { ui.toast('אן דער הרשאה פאר דרייב קען מען נישט ארויפלייגן', 'error'); return; }
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'audio/*,.mp3,.m4a,.wav';
    inp.onchange = () => run(async () => {
      const f = inp.files[0]; if (!f) return;
      if (f.size > 90 * 1024 * 1024) { ui.toast('צו גרויס (ביז 90MB)', 'error'); return; }
      ui.toast(`⬆ ${f.name}…`);
      const folder = await driveFolder(SONG_FOLDER);
      const id = await driveUpload(f, f.name, folder);
      await drivePublic(id);
      const s = SONGS.find((x) => x.song_id === b.dataset.sup); if (!s) return;
      s.file_id = id; if (!s.title) s.title = f.name.replace(/\.[^.]+$/, ''); s.updated_at = songStamp(); s.by = by();
      saveSongs(true); ui.toast('✓ ארויפגעלייגט'); draw();
    });
    inp.click();
  }; });
  $$('[data-snow]', main).forEach((el) => { el.onchange = () => { const s = SONGS.find((x) => x.song_id === el.dataset.snow); if (!s) return; s.nowords = el.checked ? '1' : ''; s.updated_at = songStamp(); s.by = by(); saveSongs(true); el.closest('label').classList.toggle('on', el.checked); }; });
  $$('[data-slearn]', main).forEach((el) => { el.onchange = () => { const s = SONGS.find((x) => x.song_id === el.dataset.slearn); if (!s) return; s.learn = el.checked ? '1' : ''; s.updated_at = songStamp(); s.by = by(); saveSongs(true); el.closest('label').classList.toggle('on', el.checked); }; });
  $$('[data-srx]', main).forEach((b) => { b.onclick = () => { const s = SONGS.find((x) => x.song_id === b.dataset.srx); if (!s) return; if (!confirm('אויסמעקן די הקלטה?')) return; s.rec = ''; saveSongs(true); draw(); }; });
  $$('[data-srplay]', main).forEach((b) => { b.onclick = () => {
    const s = SONGS.find((x) => x.song_id === b.dataset.srplay); const box = document.getElementById(`sb-pl-${b.dataset.srplay}`);
    if (!s || !box) return;
    if (box.dataset.k === 'rec') { box.innerHTML = ''; box.dataset.k = ''; return; }
    box.innerHTML = recPlayer(s); box.dataset.k = 'rec';
  }; });
  $$('[data-srec]', main).forEach((b) => { b.onclick = async () => {
    try { await ensureDriveScope(); } catch { ui.toast('אן דער הרשאה פאר דרייב קען מען נישט אפהיטן', 'error'); return; }
    recordSong(b.dataset.srec, by);
  }; });
  $('#sb-s-copy', main).onclick = async () => { const pub = `${location.origin}/songs/?e=${encodeURIComponent(eid)}`; try { await navigator.clipboard.writeText(pub); ui.toast('✓ דער לינק איז קאפירט'); } catch { ui.toast(pub); } };
  $('#sb-s-pr', main).onclick = () => {
    let n = 0;
    const body = songsOf(eid).map((s) => (s.kind === 'head' ? `<h2 class="hd">${h(s.title)}</h2>` : `<div class="sg"><b>${(n += 1)}. ${h(s.title)}</b>${s.prio ? ` <span class="pr">${h((PRIOS.find(([v]) => v === s.prio) || ['', ''])[1])}</span>` : ''}${s.learn ? ' <span class="pr">🆕 נייע זיך אויסצולערנען</span>' : ''}${s.nowords ? ' <span class="pr">🎶 אן קיין ווערטער</span>' : ''}${s.note ? `<div class="nt">${h(s.note).replace(/\n/g, '<br>')}</div>` : ''}</div>`)).join('');
    printWin(`ניגונים – ${evName(ev)}`, body, '.hd{background:#0b1733;color:#f2d98c;padding:4px 10px;border-radius:6px;font-size:18px;margin:14px 0 6px}.sg{border-bottom:1px solid #e2cf9f;padding:5px 2px;font-size:15px}.nt{font-size:13px;color:#555;margin-top:2px}.pr{font-size:12px;border:1px solid #b8902f;border-radius:999px;padding:0 6px;margin-inline-start:6px}');
  };
}


/** 🎙 אויפנעמען א זמזום: מיקראפאן → WAV (מאנא, 22kHz) → דרייב (פתוח פאר ווער עס האט דעם לינק) */
function encodeWav(buf) {
  const rate = 22050;
  const src = buf.getChannelData(0);
  const ratio = buf.sampleRate / rate;
  const n = Math.floor(src.length / ratio);
  const out = new DataView(new ArrayBuffer(44 + n * 2));
  const ws = (o, t) => { for (let i = 0; i < t.length; i += 1) out.setUint8(o + i, t.charCodeAt(i)); };
  ws(0, 'RIFF'); out.setUint32(4, 36 + n * 2, true); ws(8, 'WAVE'); ws(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, rate, true); out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); ws(36, 'data'); out.setUint32(40, n * 2, true);
  let peak = 0; for (let i = 0; i < src.length; i += 1) peak = Math.max(peak, Math.abs(src[i]));
  const gain = peak > 0.01 ? Math.min(4, 0.95 / peak) : 1;
  for (let i = 0; i < n; i += 1) { const v = Math.max(-1, Math.min(1, src[Math.floor(i * ratio)] * gain)); out.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true); }
  return new Blob([out], { type: 'audio/wav' });
}
function recordSong(sid, by) {
  const s = SONGS.find((x) => x.song_id === sid); if (!s) return;
  let stream = null; let rec = null; let chunks = []; let t0 = 0; let tick = null; let wav = null; let url = '';
  const d = sbDialog(`<h3>🎙 הקלטה — ${h(s.title || 'ניגון')}</h3>
    <div class="sb-rec"><div class="sb-rec-t" id="sb-rec-t">0:00</div>
      <div class="sb-bar" id="sb-rec-c"><button type="button" class="sb-btn gold sb-bigup" id="sb-rec-go">🔴 אנהייבן</button></div>
      <div id="sb-rec-p"></div><p class="sb-muted" id="sb-rec-m">דרוקט "אנהייבן" און זמזמט דעם ניגון. דער בלעטער וועט פרעגן צו ערלויבן דעם מיקראפאן.</p></div>`, 'sm');
  const fmt = (ms) => { const x = Math.floor(ms / 1000); return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`; };
  const stopAll = () => { clearInterval(tick); try { if (rec?.state === 'recording') rec.stop(); } catch { /* */ } stream?.getTracks().forEach((t) => t.stop()); };
  const ctl = (html) => { $('#sb-rec-c', d).innerHTML = html; };
  const start = async () => {
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } }); } catch { $('#sb-rec-m', d).textContent = '⚠ מ\'האט נישט ערלויבט דעם מיקראפאן (אדער ס\'איז נישטא קיין מיקראפאן)'; return; }
    chunks = []; wav = null; $('#sb-rec-p', d).innerHTML = ''; $('#sb-rec-t', d).textContent = '0:00';
    rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      try {
        const raw = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        const ac = new (window.AudioContext || window.webkitAudioContext)();
        const buf = await ac.decodeAudioData(await raw.arrayBuffer()); ac.close();
        wav = encodeWav(buf);
      } catch {
        wav = null; $('#sb-rec-m', d).textContent = '⚠ די הקלטה איז נישט געלונגען — פרובירט נאכאמאל';
        ctl('<button type="button" class="sb-btn gold" id="sb-rec-go">🔁 נאכאמאל</button>'); $('#sb-rec-go', d).onclick = start; return;
      }
      if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(wav);
      $('#sb-rec-p', d).innerHTML = `<audio controls src="${url}" class="sb-sp-r"></audio>`;
      $('#sb-rec-m', d).textContent = 'הערט זיך צו. גוט? — "אפהיטן". נישט גוט? — "נאכאמאל".';
      ctl('<button type="button" class="sb-btn" id="sb-rec-go">🔁 נאכאמאל</button><button type="button" class="sb-btn gold sb-bigup" id="sb-rec-save">✓ אפהיטן</button>');
      $('#sb-rec-go', d).onclick = start;
      $('#sb-rec-save', d).onclick = () => run(async () => {
        $('#sb-rec-save', d).disabled = true; $('#sb-rec-m', d).textContent = '⬆ מ\'היט אפ…';
        const folder = await driveFolder(SONG_FOLDER);
        const id = await driveUpload(wav, `${(s.title || 'ניגון').slice(0, 40)} - זמזום.wav`, folder);
        await drivePublic(id);
        const cur = SONGS.find((x) => x.song_id === sid); if (cur) { cur.rec = id; cur.updated_at = songStamp(); cur.by = by(); }
        saveSongs(true); ui.toast('✓ די הקלטה איז אפגעהיט'); d.close(); draw();
      });
    };
    rec.start(); t0 = Date.now();
    $('#sb-rec-m', d).textContent = '🔴 מ\'נעמט אויף… זמזמט דעם ניגון';
    ctl('<button type="button" class="sb-btn gold sb-bigup" id="sb-rec-stop">⏹ אפשטעלן</button>');
    $('#sb-rec-stop', d).onclick = () => { clearInterval(tick); rec.stop(); };
    tick = setInterval(() => { $('#sb-rec-t', d).textContent = fmt(Date.now() - t0); if (Date.now() - t0 > 10 * 60 * 1000) { clearInterval(tick); rec.stop(); } }, 250);
  };
  $('#sb-rec-go', d).onclick = start;
  d.addEventListener('close', () => { stopAll(); if (url) URL.revokeObjectURL(url); });
}

// ---------- הזמנת אדמו"רים ----------
const VISIT_ST = ['נאך נישט', 'מ\'האט אפגעמאכט א צייט', 'ארויפגעגאנגען'];
const CALL_ST = ['צו רופן', 'נישט געענטפערט – נאכאמאל', 'גערופן', 'קומט', 'קומט נישט'];
const RB = [
  ['visit', '🚶 ארויפגיין', 'אדמו"רים וואס דער אדמו"ר שליט"א דארף ארויפגיין צו זיי', 'אן אדמו"ר'],
  ['rcall', '📞 דער אדמו"ר רופט', 'אדמו"רים וואס דער אדמו"ר שליט"א דארף אנרופן', 'אן אדמו"ר'],
  ['acall', '🤝 אן עסקן רופט', 'אדמו"רים וואס אן עסקן דארף אנרופן', 'אן אדמו"ר'],
  ['vip', '⭐ חשובע מענטשן', 'חשובע מענטשן וואס דער אדמו"ר שליט"א דארף אנרופן', 'א מענטש'],
];
const rbCols = (k) => [['name', k === 'vip' ? 'נאמען' : 'אדמו"ר', 'who'], ['phone', 'טעלעפאן'], ['phone2', 'נאך א טעלעפאן'],
  ...(k === 'visit' ? [['when', 'ווען', 'text', 'sm']] : []), ...(k === 'acall' ? [['askan', 'וועלכער עסקן', 'askan']] : []),
  ['status', 'סטאטוס', k === 'visit' ? VISIT_ST : CALL_ST], ['note', 'הערה', 'area']];
function rebbesHtml() {
  const all = D.SbRebbes || [];
  const nav = `<nav class="sb-sub">${RB.map(([k, l]) => `<button type="button" data-rb="${k}" class="${V.rb === k ? 'on' : ''}">${l} (${all.filter((r) => r.kind === k).length})</button>`).join('')}</nav>`;
  const cur = RB.find(([k]) => k === V.rb) || RB[0];
  const sts = cur[0] === 'visit' ? VISIT_ST : CALL_ST;
  const mine = all.filter((r) => r.kind === cur[0]);
  const list = mine.filter((r) => (!V.f.status || (V.f.status === '-' ? !r.status : r.status === V.f.status)) && (!V.f.caller || String(r.askan) === V.f.caller) && qMatch(r, V.q, ['phone', 'phone2', 'note']))
    .sort((a, b) => whoName(a).localeCompare(whoName(b), 'he'));
  const done = mine.filter((r) => [sts[sts.length - 1], 'גערופן', 'קומט', 'קומט נישט', 'ארויפגעגאנגען'].includes(r.status)).length;
  return `${nav}<h3 class="sb-h3 sb-rbh">${h(cur[2])}</h3>
    <div class="sb-sum"><div><b>${done}</b><span>געטון</span></div><div class="dim"><b>${mine.length - done}</b><span>בלייבט</span></div><div class="dim"><b>${mine.length}</b><span>אויף דער ליסטע</span></div></div>
    ${addWhoBar('SbRebbes', cur[3])}
    <div class="sb-bar sb-filters">${searchBar('זוכן…')}
      <label>סטאטוס <select id="sb-rs"><option value="">אלע</option><option value="-"${V.f.status === '-' ? ' selected' : ''}>— נאך גארנישט</option>${sts.map((s) => `<option${V.f.status === s ? ' selected' : ''}>${h(s)}</option>`).join('')}</select></label>
      ${cur[0] === 'acall' ? `<label>עסקן <select id="sb-ra">${askanOptions(V.f.caller, 'אלע')}</select></label>` : ''}
      <span class="sb-count">${list.length}</span><span class="sb-sp"></span>
      <button type="button" class="sb-btn" id="sb-t-pr">🖨 דרוקן</button><button type="button" class="sb-btn" id="sb-t-xl">⬇ עקסעל</button></div>
    ${editTable('SbRebbes', list, rbCols(cur[0]))}`;
}
function wireRebbes(main) {
  $$('[data-rb]', main).forEach((b) => { b.onclick = () => { V.rb = b.dataset.rb; V.q = ''; V.f.status = ''; V.f.caller = ''; draw(); }; });
  $('#sb-rs', main)?.addEventListener('change', (x) => { V.f.status = x.target.value; draw(); });
  $('#sb-ra', main)?.addEventListener('change', (x) => { V.f.caller = x.target.value; draw(); });
  wireSearch(main);
  const cur = RB.find(([k]) => k === V.rb) || RB[0];
  wireAddWho(main, 'SbRebbes', { kind: cur[0], ...(cur[0] === 'acall' && V.f.caller ? { askan: V.f.caller } : {}) });
  wireEditTable(main, 'SbRebbes', { title: `הזמנת אדמו"רים – ${cur[2]}` });
}

// ---------- א טאבעלע וואס מ'רעדאגירט גלייך (ווי עקסעל) ----------
// cols: [key, label, type ('text'|'date'|'area'|'askan'|'event'|'file'|'vendor'|[options]), cls]
const TBL = {};
const TBLL = {};
/** איין פעלד פון א שורה (אין א טאבעלע אדער אין א פענצטער) */
function cellHtml(tab, r, [k, , type, cls]) {
  const v = r[k] ?? '';
  const a = `data-tf="${k}" data-id="${h(r[TABS[tab]])}"`;
  if (Array.isArray(type)) return `<select ${a}><option value=""></option>${type.map((o) => `<option${o === v ? ' selected' : ''}>${h(o)}</option>`).join('')}</select>`;
  if (type === 'who') return whoCell(tab, r);
  if (type === 'lodgemark') return `<button type="button" class="sb-lodge ${r.lodge ? 'on' : ''}" data-lodgeon="${h(r[TABS[tab]])}" title="${r.lodge ? 'שלאפט אויך — דרוקט אויסצונעמען פון דער לינה' : 'דרוקט צולייגן אויך צו דער לינה'}">🛏</button>`;
  if (type === 'askan') return `<select ${a}>${askanOptions(v)}</select>`;
  if (type === 'event') return `<select ${a}>${evOptions(v, '—')}</select>`;
  if (type === 'file') return `<select ${a}>${fileOptions(v)}</select>`;
  if (type === 'vendor') return `<select ${a}>${vendorOptions(v)}</select>`;
  if (type === 'driver') return `<select ${a} class="${v ? '' : 'sb-need'}"><option value="">— קיינער —</option>${drivers().map((d) => `<option value="${h(d.driver_id)}"${String(v) === String(d.driver_id) ? ' selected' : ''}>${h(driverLabel(d))}</option>`).join('')}</select>`;
  if (type === 'host') return `<select ${a} class="${v ? '' : 'sb-need'}"><option value="">— נאך נישט —</option>${hosts().map((x) => `<option value="${h(x.host_id)}"${String(v) === String(x.host_id) ? ' selected' : ''}>${h(hostLabel(x))}</option>`).join('')}</select>`;
  if (type === 'sblist') return `<select ${a}><option value="">—</option>${listOptions().map(([k2, n]) => `<option value="${h(k2)}"${k2 === v ? ' selected' : ''}>${h(n)}</option>`).join('')}</select>`;
  if (type === 'area') return `<textarea ${a} rows="1">${h(v)}</textarea>`;
  return `<input ${a} type="${type === 'date' ? 'date' : 'text'}" class="${cls || ''}" value="${h(v)}"${/phone|email/.test(k) ? ' dir="ltr"' : ''}>`;
}
/** שורות ווי קארטלעך (2–3 שורות פאר יעדן), אנשטאט א ברייטע טאבעלע וואס מ'דארף גלגלען */
function cardRows(tab, list, rows, { del = true } = {}) {
  TBL[tab] = rows.flat(); TBLL[tab] = list;
  const f = (r, c) => (c[2] === 'lodgemark' ? cellHtml(tab, r, c) : `<label class="sb-cf ${c[3] === 'sm' ? 'sm' : ''} ${c[2] === 'area' ? 'wide' : ''}"><span>${h(c[1])}</span>${cellHtml(tab, r, c)}</label>`);
  return `<div class="sb-crows">${list.map((r) => `<div class="sb-crow">
      ${rows.map((line, i) => `<div class="sb-crow-l">${line.map((c) => f(r, c)).join('')}${i === 0 && del ? `<span class="sb-sp"></span><button type="button" class="sb-x" data-tdel="${h(r[TABS[tab]])}" data-tab="${tab}" title="אויסמעקן">✕</button>` : ''}</div>`).join('')}
    </div>`).join('') || '<p class="sb-empty">נאך גארנישט</p>'}</div>`;
}
function editTable(tab, list, cols, { del = true, extra = null } = {}) {
  TBL[tab] = cols; TBLL[tab] = list;
  return `<div class="sb-scroll"><table class="sb-t sb-edit"><thead><tr>${cols.map(([, l]) => `<th>${h(l)}</th>`).join('')}${extra ? '<th></th>' : ''}${del ? '<th></th>' : ''}</tr></thead><tbody>
    ${list.map((r) => `<tr>${cols.map((c) => `<td>${cellHtml(tab, r, c)}</td>`).join('')}${extra ? `<td>${extra(r)}</td>` : ''}${del ? `<td><button type="button" class="sb-x" data-tdel="${h(r[TABS[tab]])}" data-tab="${tab}" title="אויסמעקן">✕</button></td>` : ''}</tr>`).join('')
    || `<tr><td colspan="${cols.length + 1}" class="sb-empty">נאך גארנישט</td></tr>`}</tbody></table></div>`;
}
function wireEditTable(main, tab, { base = {}, title = '' } = {}) {
  wireWho(main, tab);
  const pend = new Map();
  const flush = debounce(() => run(async () => {
    const todo = [...pend.entries()]; pend.clear();
    for (const [id, set] of todo) { const r = byId(tab, id); if (r) await save(tab, { ...r, ...set }); }
    if (todo.some(([, set]) => 'driver_id' in set || 'host_id' in set) && main.isConnected && !main.matches?.('dialog')) draw();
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
  if (add) add.onclick = () => run(async () => { await save(tab, { ...base }); draw(); });
  const xl = $('#sb-t-xl', main);
  if (xl) xl.onclick = () => { const cols = TBL[tab]; downloadXlsx(tab.replace(/^Sb/, ''), cols.map(([, l]) => l), (TBLL[tab] || D[tab] || []).map((r) => rowPlain(r, cols))); };
  const pr = $('#sb-t-pr', main);
  if (pr) pr.onclick = () => { const cols = TBL[tab]; printTable(title || tab.replace(/^Sb/, ''), cols.map(([, l]) => l), (TBLL[tab] || D[tab] || []).map((r) => rowPlain(r, cols))); };
}
const rowPlain = (r, cols) => cols.map(([k, , type]) => (type === 'lodgemark' ? (r.lodge ? 'שלאפט' : '') : type === 'who' ? whoName(r) : type === 'driver' ? driverLabel(byId('SbDrivers', r[k])) : type === 'host' ? hostLabel(byId('SbHosts', r[k])) : type === 'date' ? gDate(r[k]) || r[k] || '' : plain(r[k], type)));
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
const MAIN = [['lists', '📋', 'ליסטעס'], ['events', '🎉', 'אירועים'], ['board', '📜', 'לוח ימי השמחה'], ['ads', '🖼', 'מודעות און בילדער'], ['tasks', '✅', 'אויפגאבעס'], ['askanim', '🤝', 'עסקנים'], ['vendors', '🏪', 'ספקים'],
  ['transport', '🚗', 'טראנספארטאציע'], ['ashal', '🏠', 'אש"ל'], ['rebbes', '👑', 'הזמנת אדמו"רים'], ['songs', '🎵', 'ניגונים']];
function folderCount(k) {
  if (k === 'lists') return `${sbLists().length + 1} ליסטעס`;
  if (k === 'events') return `${events().length} אירועים`;
  if (k === 'board') return `${events().length} טעג`;
  if (k === 'ads') return `${(D.SbFiles || []).length} קבצים`;
  if (k === 'tasks') { const n = (D.SbTasks || []).filter((t) => t.status !== 'פארטיג').length; return n ? `${n} אפענע` : 'קיין אפענע'; }
  if (k === 'askanim') return `${askanim().length} עסקנים`;
  if (k === 'transport') return `${(D.SbRiders || []).length} פאסאזשירן · ${(D.SbDrivers || []).length} שאפערס`;
  if (k === 'ashal') { const g = D.SbAshGuests || []; return `${g.length} צו די סעודות · ${g.filter((x) => x.lodge).length} שלאפן`; }
  if (k === 'rebbes') return `${(D.SbRebbes || []).length} אויף דער ליסטע`;
  if (k === 'songs') return '🌐 ungvar.org/songs';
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
const navOf = () => ({ sev: V.sev || '', main: V.main, fold: V.fold, tr: V.tr, ash: V.ash, rb: V.rb, sbl: V.sbl, ev: V.ev, evTab: V.evTab, ad: V.ad, task: V.task, tid: V.tid, askan: V.askan, taskBack: V.taskBack || '' });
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
    $$('[data-main]', main).forEach((b) => { b.onclick = () => { V.main = b.dataset.main; V.fold = ''; V.q = ''; V.shown = 150; V.ev = ''; V.sbl = ''; V.pool = ''; V.task = V.task === 'one' ? 'all' : V.task; V.f = { caller: '', status: '', call: '', inv: '' }; draw(); }; });
    return;
  }
  const cur = MAIN.find(([k]) => k === V.main) || MAIN[0];
  const body = V.main === 'lists' ? listsHtml() : V.main === 'events' ? eventsHtml() : V.main === 'board' ? boardHtml() : V.main === 'ads' ? adsHtml()
    : V.main === 'tasks' ? tasksHtml() : V.main === 'askanim' ? askanimHtml() : V.main === 'transport' ? transportHtml() : V.main === 'ashal' ? ashalHtml() : V.main === 'rebbes' ? rebbesHtml() : V.main === 'songs' ? songsHtml() : vendorsHtml();
  main.innerHTML = `<div class="sb-page">${headHtml()}
    <div class="sb-crumb"><button type="button" class="sb-btn gold" id="sb-folders">→ צוריק צו די תיקיות</button><h2><span>${cur[1]}</span> ${h(cur[2])}</h2></div>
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
    if (V.ad === 'files') wireFiles(main); else wireRowCards(main, V.ad === 'press' ? 'SbPress' : 'SbSigns');
  }
  if (V.main === 'tasks') { $$('[data-task]', main).forEach((b) => { b.onclick = () => { V.task = b.dataset.task; draw(); }; }); wireTasks(main); }
  if (V.main === 'askanim') wireAskanim(main);
  if (V.main === 'vendors') wireVendors(main);
  if (V.main === 'transport') wireTransport(main);
  if (V.main === 'ashal') wireAshal(main);
  if (V.main === 'rebbes') wireRebbes(main);
  if (V.main === 'songs') wireSongs(main);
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

/* ---------- מאגר המודעות: ווי ווינדאוס ---------- */
.sb-xbar{background:#fffdf7;border:1px solid #d8bf86;border-radius:10px;padding:8px 10px}
.sb-path{font-size:18px;font-weight:700}.sb-path a{color:var(--navy);text-decoration:none}.sb-path a:hover{text-decoration:underline}
.sb-bigup{font-size:16px !important;padding:8px 18px !important}
.sb-explorer{border:2px dashed transparent;border-radius:14px;padding:6px;min-height:260px;transition:.15s}
.sb-explorer.over{border-color:var(--gold3);background:#fff4d6}
.sb-xh{margin:14px 4px 6px;font-size:16px;color:#5a4a20;border-bottom:1px solid #e2cf9f;padding-bottom:3px}
.sb-xtip{margin-top:16px}
.sb-icons{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}
.sb-ico{font:inherit;color:var(--navy);background:transparent;border:1.5px solid transparent;border-radius:10px;padding:8px 6px;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center;min-width:0}
.sb-ico:hover,.sb-ico:focus{background:#fff1cf;border-color:#e2cf9f;outline:0}
.sb-ico.over{background:#f6dc8f;border-color:var(--gold3)}
.sb-ico b{font-size:14px;line-height:1.25;max-width:100%;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-word}
.sb-ico small{font-size:11px;color:#7a6f58}
.sb-ico-pic{position:relative;width:128px;height:128px;display:flex;align-items:center;justify-content:center;background:#fff;border:1px solid #d8bf86;border-radius:6px;box-shadow:0 3px 8px #0002;overflow:hidden}
.sb-ico-pic img{max-width:100%;max-height:100%;object-fit:contain}
.sb-ico-pic span{font-size:30px;font-weight:700;color:#a33}
.sb-ico-pic em{position:absolute;bottom:3px;left:3px;font-style:normal;font-size:10px;background:#0b1733;color:#f2d98c;border-radius:999px;padding:1px 6px}
.sb-dir{width:128px;height:100px;position:relative;margin-top:14px;border-radius:3px 10px 10px 10px;background:linear-gradient(180deg,#f8e2a0,#e2bd62 45%,#c49a3c);box-shadow:0 0 0 1.5px #8a6a1f,0 5px 12px #0004;display:flex;align-items:center;justify-content:center}
.sb-dir::before{content:'';position:absolute;top:-11px;right:0;width:46%;height:12px;border-radius:7px 7px 0 0;background:#f0d58a;box-shadow:0 0 0 1.5px #8a6a1f;clip-path:inset(-3px -3px 0 -3px)}
.sb-dir span{font-size:34px}
.sb-ico-new .sb-dir{background:#fffdf7;box-shadow:0 0 0 1.5px #c9b27a;border:0}.sb-ico-new .sb-dir::before{background:#fffdf7}.sb-ico-new .sb-dir span{color:#9a7322}
.sb-dropmini{border:2px dashed #c9b27a;border-radius:12px;padding:14px 8px;text-align:center;color:#7a6f58;font-size:14px;line-height:1.5;display:flex;flex-direction:column;justify-content:center;min-height:120px;grid-column:span 2}
.sb-dropmini small{font-size:12px}
.sb-allh{margin-top:26px}
.sb-grp a{color:var(--navy);text-decoration:none}.sb-grp a:hover{text-decoration:underline}.sb-grp small{font-weight:400;color:#7a6f58}
.sb-ash2{display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start}
@media (max-width:1300px){.sb-ash2{grid-template-columns:1fr}}
.sb-ashcol{background:#fffdf7;border:1.5px solid var(--gold);border-radius:12px;padding:10px;min-width:0}
.sb-ashcol .sb-h3 small{font-weight:400;font-size:14px;color:#7a6f58}
.sb-msums{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:6px}
.sb-msum{background:var(--navy);color:#f2d98c;border-radius:10px;padding:8px 10px;font-size:13px}
.sb-msum>b{display:block;font-size:15px;margin-bottom:4px;color:#fff}
.sb-msum-row{display:flex;gap:10px;flex-wrap:wrap;margin:2px 0}.sb-msum-row em{font-style:normal;font-weight:700;color:#fff;font-size:16px}
.sb-msum-tot{margin-inline-start:auto;opacity:.9}.sb-msum-all{border-top:1px solid #f2d98c55;padding-top:3px}
.sb-lodge{border:1px dashed #c9b27a;background:transparent;border-radius:6px;cursor:pointer;opacity:.35;font-size:15px;padding:1px 4px}
.sb-lodge.on{opacity:1;background:#f6dc8f;border-style:solid}
.sb-crows{display:flex;flex-direction:column;gap:8px}
.sb-crow{border:1px solid #d8bf86;border-radius:10px;background:#fff;padding:6px 8px;display:flex;flex-direction:column;gap:5px}
.sb-crow:nth-child(even){background:#fffaf0}
.sb-crow-l{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:flex-end}
.sb-cf{display:flex;flex-direction:column;gap:1px;font-size:11px;color:#7a6f58;min-width:120px;flex:1 1 140px}
.sb-cf.sm{min-width:60px;flex:0 0 72px}.sb-cf.wide{flex:1 1 100%}
.sb-cf>span{font-weight:600}
.sb-cf input,.sb-cf select,.sb-cf textarea{font:inherit;font-size:14px;color:var(--navy);padding:3px 6px;border:1px solid #c9b27a;border-radius:6px;background:#fff;width:100%;box-sizing:border-box}
.sb-cf textarea{min-height:30px;resize:vertical}
.sb-cf .sb-who{min-width:0;width:100%}.sb-cf .sb-who input{flex:1}
.sb-crow .sb-lodge{align-self:center}
.sb-sgs{display:flex;flex-direction:column;gap:6px;margin:8px 0}
.sb-sg{border:1px solid #d8bf86;border-radius:10px;background:#fff;padding:6px 8px;display:flex;flex-direction:column;gap:5px}
.sb-sg-head{flex-direction:row;align-items:center;background:var(--navy);border-color:var(--navy);margin-top:10px}
.sb-sg-head input{flex:1;font:inherit;font-size:19px;font-weight:700;background:transparent;border:0;border-bottom:1px dashed #f2d98c88;color:#f2d98c;padding:4px 6px}
.sb-sg-head input::placeholder{color:#f2d98c88}.sb-sg-head .sb-x{color:#f2d98c}
.sb-sg-l{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:flex-end}
.sb-sg-n{min-width:28px;height:28px;border-radius:50%;background:#f6dc8f;display:flex;align-items:center;justify-content:center;align-self:center}
.sb-sg-mv{margin-inline-start:auto;display:flex;gap:2px;align-self:center}.sb-sg-mv .sb-x[disabled]{opacity:.25}
.sb-sg-file{align-self:center}
.sb-sg-pl{flex:1 1 100%}.sb-sg-pl:empty{display:none}
.sb-sp-y{width:100%;max-width:560px;aspect-ratio:16/9;border:0;border-radius:8px}
.sb-sp-a{width:100%;max-width:560px;height:90px;border:0;border-radius:8px;background:#fff}
.sb-sp-r{width:100%;max-width:560px;display:block}
.sb-cf.sm2{min-width:140px;flex:0 0 170px}
.sb-sg-learn{display:inline-flex;align-items:center;gap:5px;font-size:14px;border:1px dashed #c9b27a;border-radius:999px;padding:3px 10px;cursor:pointer;align-self:center}
.sb-sg-learn.on{background:#cfe0f7;border-style:solid;border-color:#123d73;color:#123d73;font-weight:700}
.sb-rec{text-align:center}.sb-rec-t{font-size:42px;font-weight:700;margin:6px 0;font-variant-numeric:tabular-nums}
.sb-rec .sb-bar{justify-content:center}
.sb-sg-addin{align-self:flex-start;font:inherit;font-size:13px;cursor:pointer;border:1.5px dashed #c9a24a;background:#fffaf0;color:#5a4a20;border-radius:999px;padding:3px 14px;margin:0 30px 4px 0}
.sb-sg-addin:hover{background:#f6dc8f}
.sb-songs-moved{text-align:center;padding:30px 10px}.sb-sm-ic{font-size:60px}.sb-songs-moved h3{font-size:22px;margin:8px 0}.sb-songs-moved p{font-size:16px;color:#5f5644}
.sb-dropzone{grid-column:1/-1;text-align:center;border:2px dashed #c9b27a;border-radius:14px;padding:50px 10px;font-size:20px;color:#7a6f58;line-height:1.7}
.sb-dropzone small{font-size:14px}
/* קארטלעך (צייטונגען, שילדן) */
.sb-rcards{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:14px}
.sb-rcard{font:inherit;text-align:right;cursor:pointer;background:#fffdf7;border:1.5px solid var(--gold);border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:3px;box-shadow:0 3px 10px #0002;color:var(--navy)}
.sb-rcard:hover{background:#fff4d6;transform:translateY(-2px)}
.sb-rcard .sb-ico-pic{width:100%;height:150px;margin-bottom:5px;background:#0b1733}.sb-rcard .sb-ico-pic span{color:#f2d98c}
.sb-rcard b{font-size:17px}.sb-rcard small{color:#5f5644;font-size:13px}
.sb-st{align-self:flex-start;margin-top:4px;font-size:12px;border-radius:999px;padding:2px 10px;background:#ddd;color:#333}
.sb-st.s1{background:#f3d6a6;color:#6b4300}.sb-st.s2{background:#cfe0f7;color:#123d73}.sb-st.s3{background:#cdebd2;color:#145a24}
/* פענצטער */
.sb-dlg{--navy:#0b1733;--gold:#c9a24a;--gold2:#f2d98c;--gold3:#8a6a1f;--cream:#f7eedb;--cream2:#efe2c4;direction:rtl;font-family:'Frank Ruhl Libre','David Libre','David',serif;color:var(--navy);
  background:linear-gradient(180deg,var(--cream),var(--cream2));border:2px solid var(--gold);border-radius:14px;box-shadow:0 0 0 4px #0b1733,0 20px 60px #000c;padding:18px 18px 14px;max-width:min(560px,94vw);width:100%}
.sb-dlg.wide{max-width:min(1200px,96vw)}
.sb-dlg::backdrop{background:#0b1733cc}
.sb-dlg h3{margin:0 0 10px;font-size:20px}
.sb-dlg-x{position:absolute;top:8px;left:10px;border:0;background:transparent;font-size:20px;cursor:pointer;color:#7a6f58}
.sb-dlg-f{display:flex;flex-direction:column;gap:3px;font-weight:600;font-size:14px;margin-bottom:8px}
.sb-dlg-f input,.sb-dlg-f select,.sb-dlg-f textarea{font:inherit;font-weight:400;padding:5px 7px;border:1px solid #c9b27a;border-radius:6px;background:#fff;width:100%;box-sizing:border-box}
.sb-dlg-p{font-size:16px}
.sb-choice{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.sb-choice-b{font:inherit;cursor:pointer;background:#fffdf7;border:2px solid var(--gold);border-radius:12px;padding:16px 10px;display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center;color:var(--navy)}
.sb-choice-b:hover{background:linear-gradient(180deg,#f6dc8f,#c9a24a)}
.sb-choice-b span{font-size:40px}.sb-choice-b b{font-size:17px}.sb-choice-b small{font-size:13px;color:#5f5644}
.sb-view{display:flex;gap:14px;align-items:stretch}
.sb-view-pic{flex:1;min-width:0;min-height:60vh;max-height:84vh;overflow:auto;background:#525659;border-radius:10px;display:flex;align-items:flex-start;justify-content:center}
.sb-view-pic img{max-width:100%;height:auto;background:#fff;align-self:center}
.sb-view-pic.sm{min-height:50vh;background:#0b1733;align-items:center}.sb-view-pic .sb-empty{color:#f2d98c;font-size:20px}
.sb-view-side{width:300px;flex:none;display:flex;flex-direction:column;gap:6px;max-height:84vh;overflow:auto}
.sb-view-side .sb-btn{justify-content:center}
.sb-view-side .sb-who{display:flex}
@media (max-width:800px){.sb-view{flex-direction:column}.sb-view-side{width:auto}}
/* ווער (כרטיס אדער נאמען) */
.sb-who{display:inline-flex;align-items:center;gap:4px;min-width:200px}
.sb-who a{white-space:nowrap}.sb-who input{min-width:130px !important}
.sb-who .sb-link{white-space:nowrap;font-size:12px}
.sb-addbar{background:#fffdf7;border:1px solid #d8bf86;border-radius:10px;padding:8px 10px}
.sb-need{background:#fff1e6 !important;border-color:#d9822b !important}
.sb-prog.full{background:#cdebd2 !important}
.sb-rbh{margin:4px 0 8px}
`;
function injectCss() {
  if (document.getElementById('sb-style')) return;
  const s = document.createElement('style'); s.id = 'sb-style'; s.textContent = CSS; document.head.appendChild(s);
}
