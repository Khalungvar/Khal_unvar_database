// רשימות: א רשימה = מענטשן לויט תנאים (א בסיס, נאך רשימות, "חוץ מ...", ידני), געשפייכלערט ווי תנאים —
// זי ווערט יעדעס מאל אויסגערעכנט פון ס'ניי. פון די מענטשן קומען לשוניות: נעמען / טעלעפאנען / פאסט / אימעיל / פרטים.
// א פאס פון פראבלעמען אונטן. פרטי/ציבורי, עורכים, שייכות צו א מוסד, און א "זכרון" פאר יעדע רשימה.
import { batchUpdate, readColumn, readCell, readTabs, appendRow, updateRow } from './google.js';
import {
  tagsOf, setExtraTags, storedTags, linesOf, serialize, hasUnchecked, nameOf as tagName, roots as tagRoots, childrenOf as tagChildren, pathKey, GROUPS,
} from './tags.js';
import { onLoaded, bulkSetContactFields, state, loadAll, saveSavedList, deleteSavedList, displayName, saveRecord, saveContact, importContacts, careOf, contactRows, saveCellEdits, hostOf, guestsOf, ADDR_FIELDS } from './data.js';
import { t, getLang } from './i18n.js';
import { t2PickHtml, t2KeyLabel, barOf, genOn, bigDonor, noSendCard } from './tags2.js';
const L3 = (a) => a[{ yi: 0, he: 1, en: 2 }[getLang()] ?? 0];
import { isTrue, isAlive, escapeHtml as h, mailingName, digits, nowStamp, cardAlive, isWidow, widowHe } from './util.js';
import { todayIso } from './hebdate.js';
import { effectiveOrg, getScope, NO_AREA, ORG_TYPES, isEntityOrg } from './scope.js';
import { allCampaigns } from './campaigns.js';
import { downloadXlsx } from './excel.js';
import { openCompose } from './mail.js';
import { faceEvents, eventParticipants, eventsOfContact, eventGuests, isGuestId, guestContact } from './faces.js';

let ui = null;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const money = (n) => `$${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const FAM_COLORS = ['#2b6cb0', '#2f855a', '#b7791f', '#9b2c2c', '#6b46c1', '#c05621', '#2c7a7b', '#b83280', '#4a5568', '#718096'];
const FAM_MAX = 10; // רשימת משפחה: עד 10 ראשי משפחה (ברשימה רגילה "לפי משפחה" — עד 4 רשימות)
const FAM_RELS = ['self', 'sons', 'sil', 'gk', 'gkd', 'ggk', 'father', 'fil', 'bro', 'bil', 'mech', 'mechg'];
const TABS = ['names', 'phones', 'mail', 'email', 'details'];

let page = 'overview';
let ovMode = 'lists'; // 'lists' = רשימות רגילות · 'family' = רשימות משפחות
let current = null; // { list_id, name, scope, visibility, created_by, cr, tab }

// ---------- תנאים ----------
const DON = () => ({ target: '', value: '', time: 'all', n: '', unit: 'y', year: '', sum: 'total', min: '', max: '' });
const TAGSEL = (st = 'a') => ({ keys: [], st, per: {} });
const EMPTY = () => ({
  v: 2, base: '', tags: TAGSEL('a'), areas: [], family: [], donation: DON(), lists: [],
  except: { tags: TAGSEL('both'), areas: [], family: [], donation: null, lists: [] },
  marital: [], includeDeceased: false, includeInactive: false, includeNoSend: false,
  close: [], gen: false, big: false, has: [],
  add: [], remove: [], ext: [],
  meta: { note: '', editors: [], viewers: [], firstTab: 'names', mem: {}, sep: [], notDup: [] },
});
const ROW_BASES = ['tags', 'area', 'family', 'donation'];
/** שורה נוספת של הגדרה: { mode: and|or, base, tags, areas, family, donation } */
function normRow(r, st) {
  const x = r || {};
  return { mode: x.mode === 'or' ? 'or' : 'and', base: ROW_BASES.includes(x.base) ? x.base : 'tags',
    tags: { ...TAGSEL(st), ...(x.tags || {}) }, areas: x.areas || [], family: x.family || [], donation: { ...DON(), ...(x.donation || {}) } };
}
const asEntry = (x) => (typeof x === 'object' && x ? x : { id: String(x) });

/** פון א געשפייכלערטן JSON (אויך די אלטע פארמע) → די נייע פארמע */
export function normalize(raw) {
  const e = EMPTY();
  if (!raw || typeof raw !== 'object') return e;
  if (raw.v !== 2) {
    // די אלטע בויער: אריבערנעמען וואס מ'קען
    const keys = raw.tagSel?.keys || [];
    if (keys.length) { e.base = 'tags'; e.tags.keys = keys; }
    else if ((raw.areas || []).length) { e.base = 'area'; e.areas = raw.areas; }
    e.marital = raw.marital || [];
    e.includeDeceased = Boolean(raw.includeDeceased); e.includeInactive = Boolean(raw.includeInactive);
    e.add = (raw.add || []).map(asEntry); e.remove = (raw.remove || []).map(asEntry);
    return e;
  }
  const out = {
    ...e, ...raw,
    tags: { ...TAGSEL('a'), ...(raw.tags || {}) },
    donation: { ...DON(), ...(raw.donation || {}) },
    except: { ...e.except, ...(raw.except || {}), tags: { ...TAGSEL('both'), ...(raw.except?.tags || {}) } },
    add: (raw.add || []).map(asEntry), remove: (raw.remove || []).map(asEntry), ext: raw.ext || [],
    meta: { ...e.meta, ...(raw.meta || {}) },
  };
  // ➕ עוד הגדרות: "רק מי שגם" / "ועוד מי ש" (מי נכלל) · "וגם חוץ מ" (חוץ מ)
  out.more = (raw.more || []).map((r) => normRow(r, 'a'));
  out.except.more = (raw.except?.more || []).map((r) => normRow(r, 'both'));
  // 🎉 "שמחת בית אונגוואר" איז יעצט א תגית (_wl) אין "לויט תגיות"
  if (out.base === 'wedding') { out.base = 'tags'; out.tags = { ...out.tags, keys: [...new Set([...(out.tags.keys || []), '_wl'])] }; }
  return out;
}
const live = (x) => !x.until || x.until >= todayIso();

// ---------- משפחה ----------
let relCache = { src: null };
function rels() {
  if (relCache.src === state.relations) return relCache;
  const m = () => new Map();
  const R = { src: state.relations, sons: m(), fathers: m(), sil: m(), fil: m(), bro: m(), bil: m(), gk: m(), any: new Set() };
  const add = (map, a, b) => { if (!map.has(a)) map.set(a, new Set()); map.get(a).add(b); };
  (state.relations || []).forEach((r) => {
    const a = String(r.contact_id_a); const b = String(r.contact_id_b); const ty = r.relation_type;
    if (!a || !b) return;
    R.any.add(`${a}|${b}`); R.any.add(`${b}|${a}`);
    if (ty === 'טאטע פון') { add(R.sons, a, b); add(R.fathers, b, a); }
    if (ty === 'זון פון' || ty === 'טאכטער פון') { add(R.sons, b, a); add(R.fathers, a, b); }
    if (ty === 'שווער פון') { add(R.sil, a, b); add(R.fil, b, a); }
    if (ty === 'איידעם פון') { add(R.sil, b, a); add(R.fil, a, b); }
    if (ty === 'ברודער פון') { add(R.bro, a, b); add(R.bro, b, a); }
    if (ty === 'שוואגער פון') { add(R.bil, a, b); add(R.bil, b, a); }
    if (ty === 'זיידע פון') add(R.gk, a, b);
    if (ty === 'אייניקל פון') add(R.gk, b, a);
  });
  relCache = R;
  return R;
}
const of = (map, ids) => { const out = new Set(); [...ids].forEach((i) => (map.get(String(i)) || []).forEach((x) => out.add(x))); return out; };
const uni = (...sets) => new Set(sets.flatMap((s) => [...s]));
export const related = (a, b) => rels().any.has(`${a}|${b}`);
/** "נישט קרובים · באזונדער" — פאר שטענדיג (געשפייכלערט ביי ביידע אין tags: { p: ['_sep', id] }) */
export const separated = (a, b) => [[a, b], [b, a]].some(([x, y]) => storedTags(contactOf(x)).some((e) => e.p[0] === '_sep' && String(e.p[1]) === String(y)));
async function markSeparate(a, b) {
  const col = colLetter(state.headers.Contacts.indexOf('tags'));
  const data = [];
  const rowOf = await contactRows();
  [[a, b], [b, a]].forEach(([x, y]) => {
    const c = contactOf(x);
    if (!c || !rowOf.get(String(c.contact_id))) return;
    const list = storedTags(c);
    if (!list.some((e) => e.p[0] === '_sep' && String(e.p[1]) === String(y))) list.push({ p: ['_sep', String(y)], s: 'ok' });
    c.tags = serialize(list);
    data.push({ range: `Contacts!${col}${rowOf.get(String(c.contact_id))}`, values: [[c.tags]] });
  });
  if (data.length) await batchUpdate(data);
}
function colLetter(i) { let s = ''; let n = i + 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
/** די קרובים פון איינעם לויט די אויסגעקליבענע סארטן */
export function familyOf(id, kinds) {
  const R = rels(); const me = new Set([String(id)]);
  const sons = of(R.sons, me); const sil = of(R.sil, me);
  const gk = uni(of(R.sons, sons), of(R.gk, me)); const gkd = of(R.sons, sil);
  const fathers = of(R.fathers, me); const fil = of(R.fil, me);
  const k = new Set(kinds); const out = new Set();
  const put = (s) => s.forEach((x) => out.add(x));
  if (k.has('self')) put(me);
  if (k.has('sons')) put(sons);
  if (k.has('sil')) put(sil);
  if (k.has('gk')) put(gk);
  if (k.has('gkd')) put(gkd);
  if (k.has('ggk')) put(of(R.sons, uni(gk, gkd)));
  if (k.has('father')) put(fathers);
  if (k.has('fil')) put(fil);
  if (k.has('bro')) put(uni(of(R.bro, me), of(R.sons, fathers)));
  if (k.has('bil')) put(uni(of(R.bil, me), of(R.sil, fathers), of(R.sons, fil)));
  if (k.has('mech')) put(uni(of(R.fil, sons), of(R.fathers, sil)));
  if (k.has('mechg')) put(uni(of(R.fil, uni(gk, gkd)), of(R.fathers, of(R.sil, uni(sons, sil)))));
  if (!k.has('self')) out.delete(String(id));
  return out;
}

// ---------- נדבות ----------
function seriesOf(name) { return allCampaigns().find((x) => x.name === name)?.series || ''; }
function donationDate(d) { return String(d.date || d.paid_date || d.created_at || '').slice(0, 10); }
function sinceDate(q) {
  const n = Number(q.n);
  if (!(n > 0)) return '';
  const d = new Date(`${todayIso()}T12:00:00`);
  if (q.unit === 'm') d.setMonth(d.getMonth() - n); else d.setFullYear(d.getFullYear() - n);
  return d.toISOString().slice(0, 10);
}
/** Map(id → { total, n }) פון די וואס פאסן */
function donors(q) {
  const out = new Map();
  if (!q) return out;
  const since = q.time === 'back' ? sinceDate(q) : '';
  const per = new Map();
  (state.donations || []).forEach((d) => {
    if (!d.contact_id) return;
    if (q.target === 'org' && q.value && effectiveOrg(d) !== q.value) return;
    if (q.target === 'series' && q.value && seriesOf(d.campaign) !== q.value) return;
    if (q.target === 'campaign' && q.value && d.campaign !== q.value) return;
    const dt = donationDate(d);
    if (since && dt < since) return;
    if (q.time === 'year' && q.year && dt.slice(0, 4) !== String(q.year)) return;
    const k = String(d.contact_id);
    if (!per.has(k)) per.set(k, []);
    per.get(k).push(Number(d.amount_usd || 0));
  });
  const min = q.min === '' ? null : Number(q.min); const max = q.max === '' ? null : Number(q.max);
  const inR = (v) => (min === null || v >= min) && (max === null || v <= max);
  per.forEach((amts, k) => {
    const total = amts.reduce((s, x) => s + x, 0);
    const ok = q.sum === 'one' ? amts.some(inR) : inR(total);
    if (ok) out.set(k, { total, n: amts.length });
  });
  // תורמים מיט דער האנט (תגית תורמים ← מוסד)
  const noFilter = q.time === 'all' && min === null && max === null;
  if (noFilter && (!q.target || q.target === 'org')) {
    state.contacts.forEach((c) => {
      if (storedTags(c).some((x) => x.p[0] === '9' && x.s !== 'auto' && x.s !== 'f' && (!q.value || x.p[1] === `o:${q.value}`))) {
        if (!out.has(String(c.contact_id))) out.set(String(c.contact_id), { total: 0, n: 0 });
      }
    });
  }
  return out;
}

// ---------- תגיות ----------
function tagMatch(c, sel) {
  if (!sel || !sel.keys.length) return false;
  const list = tagsOf(c);
  const hit = (lst, pre, mode) => lst.some((x) => pre.every((v, i) => String(x.p[i]) === v) && (mode === 'both' || (mode === 'f' ? x.s === 'f' : x.s !== 'f')));
  return sel.keys.some((key) => {
    const mode = sel.st === 'per' ? (sel.per[key] || 'a') : sel.st;
    if (key === '_wl') return /^(true|1|yes|כן)$/i.test(String(c.wedding_list ?? '').trim()); // 🎉 שמחת בית אונגוואר
    // "הורים" (...>par): אבא או שווער נכנס כשאחד הילדים / החתנים שלו הוא תלמיד שם (...>40) במצב שנבחר
    if (key.endsWith('>par')) {
      const pre = [...key.slice(0, -4).split('>'), '40'];
      return [...uni(of(rels().sons, [c.contact_id]), of(rels().sil, [c.contact_id]))].some((k) => { const kc = contactOf(k); return kc && hit(tagsOf(kc), pre, mode); });
    }
    return hit(list, key.split('>'), mode);
  });
}
const areaMatch = (c, areas) => areas.some((a) => (a === NO_AREA ? !String(c.area || '').trim() : c.area === a));

// ---------- דער חשבון ----------
const contactOf = (id) => state.contacts.find((c) => String(c.contact_id) === String(id));
function famIds(fam) {
  const m = new Map(); // id → [color indexes]
  (fam || []).slice(0, FAM_MAX).forEach((f, i) => {
    const put = (x) => { if (!m.has(x)) m.set(x, []); m.get(x).push(i); };
    if (f?.list) { // רשימת משפחה שמורה (מ"רשימות משפחות")
      const l = listById(f.list);
      if (l && isFamilyList(l)) evaluate(parseSaved(l).cr, new Set([String(f.list)])).forEach((r) => { if (!r.ext) put(r.key); });
      return;
    }
    if (!f?.id) return;
    familyOf(f.id, f.rel || []).forEach(put);
  });
  return m;
}
/** האנשים של שורה נוספת; null = השורה עוד ריקה (לא משנה כלום) */
function rowSet(r) {
  if (r.base === 'tags') return r.tags?.keys?.length ? setFrom(r.tags, 'tags') : null;
  if (r.base === 'area') return r.areas?.length ? setFrom(r.areas, 'area') : null;
  if (r.base === 'family') return r.family?.length ? setFrom(r.family, 'family') : null;
  if (r.base === 'donation') return setFrom(r.donation || DON(), 'donation');
  return null;
}
function setFrom(part, kind) {
  const ids = new Set();
  if (kind === 'tags') state.contacts.forEach((c) => { if (tagMatch(c, part)) ids.add(String(c.contact_id)); });
  if (kind === 'area') state.contacts.forEach((c) => { if (part.length && areaMatch(c, part)) ids.add(String(c.contact_id)); });
  if (kind === 'family') famIds(part).forEach((_, k) => ids.add(k));
  if (kind === 'donation') donors(part).forEach((_, k) => ids.add(k));
  return ids;
}
function exceptIds(ex, seen) {
  const out = new Set();
  if (!ex) return out;
  const add = (s) => s.forEach((x) => out.add(x));
  if (ex.tags?.keys?.length) add(setFrom(ex.tags, 'tags'));
  if (ex.areas?.length) add(setFrom(ex.areas, 'area'));
  if (ex.family?.length) add(setFrom(ex.family, 'family'));
  if (ex.donation) add(setFrom(ex.donation, 'donation'));
  (ex.more || []).forEach((r) => { const s = rowSet(r); if (s) add(s); }); // ➕ "וגם חוץ מ"
  (ex.lists || []).forEach((lid) => {
    const l = listById(lid);
    if (l && !seen.has(String(lid))) evaluate(parseSaved(l).cr, new Set([...seen, String(lid)])).forEach((r) => out.add(r.key));
  });
  return out;
}
export const listById = (id) => state.savedLists.find((l) => String(l.list_id) === String(id));
/** 👨‍👩‍👦 רשימת משפחה (נבנית ב"רשימות משפחות"; ברשימות רגילות בוחרים אותה ב"לפי משפחה") */
export function isFamilyList(l) { try { return JSON.parse(l?.criteria || '{}')?.meta?.kind === 'family'; } catch { return false; } }
const PUB_BASE = 'https://ungvar.org/f/';
// 🏷 תיוג אוטומטי: כל מי שברשימת משפחה מקבל את התגית שנבחרה (מחושב — יוצא מהרשימה = התגית יורדת)
let autoTagMemo = { key: null, at: 0, map: new Map() }; let autoTagBusy = false;
function autoTagMap() {
  const now = Date.now();
  if (autoTagMemo.key === state.savedLists && autoTagMemo.c === state.contacts && now - autoTagMemo.at < 5000) return autoTagMemo.map;
  if (autoTagBusy) return autoTagMemo.map;
  autoTagBusy = true;
  const m = new Map();
  try {
    (state.savedLists || []).forEach((l) => {
      if (!isFamilyList(l)) return;
      const cr = parseSaved(l).cr; const k = cr.meta?.autoTag;
      if (!k) return;
      const p = String(k).split('>');
      evaluate(cr, new Set([String(l.list_id)])).forEach((r) => {
        if (r.ext || String(r.key).startsWith('x:')) return;
        if (!m.has(r.key)) m.set(r.key, []);
        if (!m.get(r.key).some((x) => pathKey(x.p) === k)) m.get(r.key).push({ p, s: 'a', fam: l.name });
      });
    });
  } catch { /* */ } finally { autoTagBusy = false; }
  autoTagMemo = { key: state.savedLists, c: state.contacts, at: now, map: m };
  return m;
}
setExtraTags((c) => (autoTagBusy ? [] : (autoTagMap().get(String(c?.contact_id)) || []).map((x) => ({ ...x, p: [...x.p] }))));
/** כל התגיות כרשימה אחת (לבחירה בתיוג אוטומטי) */
function tagOptions(cur) {
  const out = [];
  const walk = (path, depth) => { if (depth > 0) out.push([pathKey(path), `${'  '.repeat(depth - 1)}${depth > 1 ? '└ ' : ''}${tagName(path[path.length - 1])}`, depth]); tagChildren(path).forEach((k) => walk([...path, k.id], depth + 1)); };
  return [...GROUPS, 'old'].map((g) => tagRoots().filter((r) => r.group === g).map((r) => { out.length = 0; walk([r.id], 0); return out.length ? `<optgroup label="${h(tagName(r.id))}">${out.map(([k, l]) => `<option value="${h(k)}"${k === cur ? ' selected' : ''}>${h(l.replace(/ /g, '\u00a0'))}</option>`).join('')}</optgroup>` : ''; }).join('')).join('');
}
// ---------- 🎉 שמחת בית אונגוואר: כל מי שבעץ משפחתי מקבל V אוטומטית ----------
// חוץ ממי שהורידו לו ביד (wedding_set=off) וכל הצאצאים שלו (בנים, חתנים, נכדים...) —
// עד מי שהדליקו לו ביד (wedding_set=on): ממנו והלאה שוב אוטומטי. אף פעם לא מוריד סימון.
let wlBusy = false;
export async function syncWeddingFamily() {
  if (wlBusy || !state.isAdmin || !(state.headers?.Contacts || []).includes('wedding_set')) return 0;
  wlBusy = true;
  try {
    const on = (c) => /^(true|1|yes|כן)$/i.test(String(c.wedding_list ?? '').trim());
    const byId = new Map((state.contacts || []).map((c) => [String(c.contact_id), c]));
    const setOf = (id) => String(byId.get(id)?.wedding_set || '').trim().toLowerCase();
    const mem = new Set();
    (state.savedLists || []).forEach((l) => {
      if (!isFamilyList(l)) return;
      try { evaluate(parseSaved(l).cr, new Set([String(l.list_id)])).forEach((r) => { if (!r.ext && !String(r.key).startsWith('x:')) mem.add(String(r.key)); }); } catch { /* */ }
    });
    const R = rels();
    const kids = (id) => [...(R.sons.get(id) || []), ...(R.sil.get(id) || []), ...(R.gk.get(id) || [])].map(String);
    const blocked = new Set(); const stack = [...byId.keys()].filter((id) => setOf(id) === 'off');
    while (stack.length) {
      kids(stack.pop()).forEach((k) => { if (blocked.has(k) || setOf(k) === 'on' || setOf(k) === 'off') return; blocked.add(k); stack.push(k); });
    }
    const todo = [...mem].map((id) => byId.get(id)).filter((c) => c && !on(c) && !setOf(String(c.contact_id)) && !blocked.has(String(c.contact_id))
      && !String(c.deleted_at || '').trim() && cardAlive(c));
    if (!todo.length) return 0;
    // הרבה בבת אחת (למשל בפעם הראשונה) — לשאול קודם
    if (todo.length > 20 && !confirm(`🎉 שמחת בית אונגוואר: ${todo.length} אנשים מעצי המשפחות יקבלו V אוטומטית. להמשיך?`)) return 0;
    await bulkSetContactFields(todo.map((c) => ({ c, set: { wedding_list: 'TRUE' } })), 'auto: family tree');
    todo.forEach((c) => { c.wedding_list = 'TRUE'; });
    return todo.length;
  } catch (e) { console.warn('wedding family', e); return 0; } finally { wlBusy = false; }
}
onLoaded(() => { setTimeout(() => { syncWeddingFamily(); }, 4000); });
// ---------- 🌐 דף ציבורי למשפחה: "צילום" של הרשימה ללשונית FamilyPages (הדף הציבורי קורא רק אותו) ----------
function famSnapshot(l) {
  const { cr } = parseSaved(l);
  // גם נפטרים (עם ז"ל) — אחרת ראש משפחה ז"ל חסר והבנים/החתנים שלו נראים "קרוב" בלי קשר
  const rows = evaluate({ ...cr, includeDeceased: true }, new Set([String(l.list_id)]));
  const R = rels();
  const keys = new Set(rows.filter((r) => !r.ext).map((r) => String(r.key)));
  // ראשי המשפחה לפי הסדר ברשימה (1, 2, 3…) — כדי שבדף יופיעו בסדר הזה
  const heads = new Map((cr.family || []).map((f) => String(f.id || '')).filter(Boolean).map((id, i) => [id, i + 1]));
  return rows.map((r) => {
    const c = r.c;
    if (r.ext) return { k: String(r.key), f: c.first_name_he || '', l: c.last_name_he || '', fe: c.first_name_en || '', le: c.last_name_en || '', w: r.ext.wife || '', city: c.city || '', a: c.address || '', st: c.state || '', zip: c.zip || '', m: r.ext.phone || '', e: r.ext.email || '', x: 1, ...(r.ext.parent ? { p: r.ext.parent, r: r.ext.rel || 's' } : {}) };
    const id = String(c.contact_id);
    let par = ''; let rel = '';
    const fa = [...(R.fathers.get(id) || [])].find((x) => keys.has(x) && x !== id);
    const fl = fa ? '' : [...(R.fil.get(id) || [])].find((x) => keys.has(x) && x !== id);
    if (fa) { par = fa; rel = (state.relations || []).some((x) => String(x.contact_id_a) === id && String(x.contact_id_b) === fa && x.relation_type === 'טאכטער פון') ? 'd' : 's'; } else if (fl) { par = fl; rel = 'h'; }
    const ph = state.phones.get(id) || {};
    const o = { k: id, t: c.title_he || '', f: c.first_name_he || '', l: c.last_name_he || '', fe: c.first_name_en || '', le: c.last_name_en || '', w: c.wife_name_he || '', we: c.wife_name_en || '', city: c.city || '',
      a: c.address || '', st: c.state || '', zip: c.zip || '', co: c.country || '', m: ph.mobile || '', e: ph.email_1 || '', wm: ph.wife_mobile || '', e2: ph.email_2 || '', hp: ph.home_phone || '', ms: c.marital_status || '' };
    if (!isAlive(c.is_alive)) o.d = 1;
    if (isTrue(c.wife_is_rebbetzin)) o.wr = 1;
    if (o.w && c.wife_is_alive !== '' && c.wife_is_alive !== undefined && !isAlive(c.wife_is_alive)) o.wd = 1;
    if (String(c.lives_with || '').trim()) o.lw = 1;
    if (par) { o.p = par; o.r = rel; }
    if (heads.has(id)) o.hd = heads.get(id);
    return o;
  });
}
const FP_TAB = 'FamilyPages';
/** כותב/מעדכן את השורה של הרשימה ב-FamilyPages (אם יש כתובת). מחזיר מספר אנשים או null */
/** 🔄 אחרי שמירת כרטיס: מעדכן לבד את דפי המשפחה (הציבוריים) שהכרטיס (או קרוב שנוסף/הוסר) נמצא בהם. מחזיר כמה דפים עודכנו */
export async function refreshFamPagesFor(ids) {
  const want = new Set((ids || []).map(String).filter(Boolean));
  if (!want.size) return 0;
  let n = 0;
  for (const l of state.savedLists || []) {
    if (!isFamilyList(l)) continue;
    let cr; try { ({ cr } = parseSaved(l)); } catch { continue; }
    if (!cr.meta?.pub?.slug) continue;
    const rows = evaluate({ ...cr, includeDeceased: true }, new Set([String(l.list_id)]));
    if (!rows.some((r) => !r.ext && want.has(String(r.key)))) continue;
    await publishFamPage(l); n += 1;
  }
  return n;
}
export async function publishFamPage(l) {
  if (!l || !isFamilyList(l)) return null;
  const { cr } = parseSaved(l);
  const pub = cr.meta.pub || {};
  const ids = (await readColumn(FP_TAB, 'B')).map(String);
  const idx = ids.findIndex((x, i) => i > 0 && x === String(l.list_id));
  if (!pub.slug && idx < 0) return null;
  // קומפאקט: בלי שדות ריקים; תא בגוגל מחזיק עד 50,000 תווים — רשימה גדולה מתחלקת לכמה תאים (F + J, K, …)
  const people = (pub.slug ? famSnapshot(l) : []).map((o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== undefined)));
  const json = JSON.stringify(people);
  const parts = []; for (let i = 0; i < json.length; i += 45000) parts.push(json.slice(i, i + 45000));
  if (!parts.length) parts.push('[]');
  const es = editSlugOf(pub);
  const extra = parts.slice(1); while (extra.length < 8) extra.push('');
  // הכותרת: שם הרשימה, ובשורה שנייה כותרת המשנה (הדף מפריד לפי שורה)
  const title = [l.name || '', String(cr.meta.famTitle || '').trim()].filter(Boolean).join('\n');
  const row = [slugOf(pub.slug), String(l.list_id), Boolean(pub.on && pub.slug), '', title, parts[0], nowStamp(), es, Boolean(pub.edit?.on && es), ...extra];
  if (idx > 0) await updateRow(FP_TAB, idx + 1, row); else await appendRow(FP_TAB, row);
  return people.length;
}
// ---------- 📜 שינויים שהמשפחה עשתה דרך קישור העריכה (FamilyReplies — נכתב ע"י השרת) + ביטול ----------
const FR_TAB = 'FamilyReplies';
const FR_KIND = { fix: '✏ תיקון', del: '✕ הורד מהרשימה', add: '➕ נוסף', out: '🕯 נפטר / יצא' };
const FR_FIELD = { t: 'תואר', f: 'שם פרטי', l: 'שם משפחה', fe: 'First', le: 'Last', w: 'שם האשה', we: 'Wife', wr: 'הרבנית', a: 'כתובת', city: 'עיר', st: 'מדינה', zip: 'מיקוד', co: 'ארץ', m: 'נייד', e: 'אימייל', wm: 'נייד האשה', e2: 'אימייל 2', hp: 'טלפון בבית', rel: 'קרבה', parent: 'מתחת ל', note: 'הערה', out: 'מצב', married: 'התחתן', moved: 'עבר דירה', remarry: 'התחתן מחדש', home: 'בבית', purge: 'נמחק' };
const C_FIELD = { t: 'title_he', f: 'first_name_he', l: 'last_name_he', w: 'wife_name_he', a: 'address', city: 'city', st: 'state', zip: 'zip' };
const P_FIELD = { m: 'mobile', e: 'email_1' };
const X_FIELD = { f: 'first_he', l: 'last_he', w: 'wife', a: 'address', city: 'city', st: 'state', zip: 'zip', m: 'phone', e: 'email' };
async function readFamLog() {
  const v = (await readTabs([FR_TAB]))[FR_TAB] || [];
  const head = (v[0] || []).map(String);
  return v.slice(1).map((r, i) => { const o = { _row: i + 2 }; head.forEach((k, j) => { o[k] = r[j] ?? ''; }); try { o.d = JSON.parse(o.data || '{}'); } catch { o.d = {}; } return o; }).filter((o) => o.reply_id !== '');
}
let famLogCount = { lid: null, n: 0 };
async function refreshFamLogCount() {
  if (!current?.list_id || current.cr.meta.kind !== 'family') return;
  try {
    const n = (await readFamLog()).filter((r) => String(r.list_id) === String(current.list_id) && r.status === 'applied' && !r.handled_by).length;
    famLogCount = { lid: current.list_id, n };
    const b = $('#l2-famlog'); if (b) b.querySelector('.count-pill').textContent = n;
  } catch { /* */ }
}
const colA1 = (i) => colLetter(i);
/** ביטול: מחזירים את כל ה-ops של השינוי (מהסוף להתחלה) */
async function undoFamChange(r) {
  const ops = Array.isArray(r.d.ops) ? [...r.d.ops].reverse() : null;
  if (!ops) throw new Error('אין מידע לביטול');
  // קודם מביאים את מה שהמשפחה שינתה ברשימה, כדי שהשמירה אחרי הביטול לא "תחזיר" אותו
  try { await mergeFamRemote(); current.base = JSON.parse(JSON.stringify({ add: current.cr.add, remove: current.cr.remove, ext: current.cr.ext })); } catch { /* */ }
  const rowsOf = {}; const rowOf = async (tab, id) => { if (!rowsOf[tab]) rowsOf[tab] = (await readColumn(tab, 'A')).map(String); const i = rowsOf[tab].indexOf(String(id)); return i > 0 ? i + 1 : 0; };
  const H = async (tab) => { if (state.headers[tab]) return state.headers[tab]; const v = (await readTabs([tab]))[tab] || []; return (v[0] || []).map(String); };
  const data = []; let listTouched = false;
  for (const op of ops) {
    if (op.s === 'set') {
      const row = await rowOf(op.t, op.id); const head = await H(op.t); const j = head.indexOf(op.c);
      if (row && j >= 0) data.push({ range: `${op.t}!${colLetter(j)}${row}`, values: [[op.o === 'TRUE' ? true : op.o === 'FALSE' ? false : op.o]] });
    } else if (op.s === 'new') {
      const row = await rowOf(op.t, op.id); const head = await H(op.t);
      if (!row) continue;
      if (op.t === 'Contacts') { data.push({ range: `Contacts!${colLetter(head.indexOf('deleted_at'))}${row}`, values: [[nowStamp()]] }, { range: `Contacts!${colLetter(head.indexOf('deleted_by'))}${row}`, values: [[state.email]] }); }
      else if (op.t !== 'Phones') data.push({ range: `${op.t}!A${row}:${colLetter(head.length - 1)}${row}`, values: [head.map(() => '')] });
    } else if (op.s === 'clr') {
      const head = await H(op.t); const m = new Map(op.row);
      if (data.length) { await batchUpdate(data.splice(0)); }
      await appendRow(op.t, head.map((x) => m.get(x) ?? ''));
    } else if (op.s === 'list') {
      const idOf = (x) => String(op.k === 'ext' ? x.key : x.id);
      if (op.op === '+') current.cr[op.k] = (current.cr[op.k] || []).filter((x) => idOf(x) !== idOf(op.v));
      else if (!(current.cr[op.k] || []).some((x) => idOf(x) === idOf(op.v))) current.cr[op.k].push(op.v);
      listTouched = true;
    } else if (op.s === 'ext') {
      const i = current.cr.ext.findIndex((x) => x.key === op.key);
      if (i >= 0) current.cr.ext[i] = op.o; else current.cr.ext.push(op.o);
      listTouched = true;
    }
  }
  if (data.length) await batchUpdate(data);
  if (listTouched) await persist(); // persist טוט אויך loadAll + דעם דף
  else { await loadAll({ full: true }); await publishFamPage(listById(current.list_id)); }
}
async function openFamLog() {
  let all = [];
  try { all = await readFamLog(); } catch (err) { ui.toast(ui.friendlyError(err), 'error'); return; }
  const nameOfKey = (k) => { const c = contactOf(k); return c ? ui.fullNameHe(c) : ''; };
  const dlg = dialog('<div id="fr-box"></div>', true);
  const box = $('#fr-box', dlg);
  const val = (v) => (v && typeof v === 'object' && 'n' in v ? ('o' in v ? `<s class="muted">${h(v.o || '—')}</s> ← <b>${h(v.n || '—')}</b>` : `<b>${h(v.n)}</b>`) : h(typeof v === 'object' ? '' : v));
  const draw = () => {
    const mine = all.filter((r) => String(r.list_id) === String(current.list_id)).reverse();
    box.innerHTML = `<h2>📜 שינויים מהמשפחה — ${h(current.name)}</h2>
      <p class="muted small">כל מה שנשמר דרך קישור העריכה כבר נכנס למאגר. כאן רואים מה השתנה, ואפשר לבטל.</p>
      ${mine.some((r) => r.status === 'applied' && !r.handled_by) ? '<p><button type="button" class="btn small-btn" id="fr-seen">✓ סמן הכל כנראה</button></p>' : ''}
      ${mine.length ? `<table class="data-table fr-table"><thead><tr><th>מתי / מי</th><th>מה</th><th>על מי</th><th>פרטים</th><th></th></tr></thead><tbody>${mine.map((r) => `<tr class="${r.status === 'undone' ? 'muted' : ''}">
        <td class="small">${h(r.at)}${r.status === 'applied' && !r.handled_by ? ' <b class="fr-new">חדש</b>' : ''}<br>${h(r.who_name)} <bdi dir="ltr">${h(r.who_phone)}</bdi></td>
        <td>${h(FR_KIND[r.kind] || r.kind)}</td>
        <td>${h(r.target_name || nameOfKey(r.target_key))}</td>
        <td class="small">${Object.entries(r.d.sum || r.d).filter(([f]) => FR_FIELD[f]).map(([f, v]) => `<b>${h(FR_FIELD[f])}:</b> ${f === 'rel' ? h(({ s: 'בן', h: 'חתן', d: 'בת' })[v?.n ?? v] || '') : val(v)}`).join('<br>')}</td>
        <td class="fr-acts">${r.status === 'undone' ? `בוטל (${h(displayName(r.handled_by))})` : `
          ${!String(r.target_key).startsWith('x:') && r.kind !== 'del' && contactOf(r.target_key) ? `<button type="button" class="btn small-btn" data-frcard="${h(r.target_key)}">👤 כרטיס</button>` : ''}
          <button type="button" class="btn small-btn" data-frundo="${r._row}">↩ ביטול</button>`}</td></tr>`).join('')}</tbody></table>`
        : '<p class="muted">עדיין לא נעשו שינויים דרך קישור העריכה.</p>'}
      <div class="actions"><span class="spacer"></span><button type="button" class="btn" data-close>סגירה</button></div>`;
  };
  const byRow = (n) => all.find((r) => String(r._row) === String(n));
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    try {
      if (b.id === 'fr-seen') {
        const rows = all.filter((r) => String(r.list_id) === String(current.list_id) && r.status === 'applied' && !r.handled_by);
        await batchUpdate(rows.map((r) => ({ range: `${FR_TAB}!L${r._row}`, values: [[state.email]] })));
        rows.forEach((r) => { r.handled_by = state.email; });
      } else if (b.dataset.frcard) { ui.openCard(b.dataset.frcard); return; }
      else if (b.dataset.frundo) {
        const r = byRow(b.dataset.frundo);
        if (!confirm('לבטל את השינוי הזה ולהחזיר את מה שהיה?')) return;
        b.disabled = true;
        await undoFamChange(r);
        await batchUpdate([{ range: `${FR_TAB}!K${r._row}:L${r._row}`, values: [['undone', state.email]] }]);
        r.status = 'undone'; r.handled_by = state.email;
        renderBuilder(); ui.toast('השינוי בוטל');
      } else return;
      draw(); refreshFamLogCount();
    } catch (err) { ui.toast(ui.friendlyError(err), 'error'); b.disabled = false; }
  });
  draw();
}
/** קישור העריכה: הכתובת + חלק אקראי */
const editSlugOf = (pub) => (pub?.slug && pub?.edit?.key ? `${slugOf(pub.slug)}-${pub.edit.key}` : '');
/** 🌐 לכל רשימות המשפחה: כתובת + קישור צפייה + קישור עריכה (מה שחסר), שמירה, עדכון הדף, ורשימה של כל הקישורים */
async function openAllFamLinks(e) {
  const fams = state.savedLists.filter(isFamilyList).filter((l) => canEdit(l));
  if (!fams.length) return;
  const need = fams.filter((l) => { const p = parseSaved(l).cr.meta.pub || {}; return !p.slug || !p.on || !p.edit?.key || !p.edit?.on; });
  if (need.length && !confirm(`לפתוח קישור צפייה וקישור עריכה ל-${need.length} משפחות? (משפחות שכבר יש להן קישור נשארות עם אותו קישור)`)) return;
  const btn = e?.target; if (btn) { btn.disabled = true; btn.textContent = '⏳ פותח קישורים…'; }
  const taken = new Set(fams.map((l) => slugOf(parseSaved(l).cr.meta.pub?.slug)).filter(Boolean));
  const mkSlug = (l, cr) => {
    const head = contactOf((cr.family || [])[0]?.id);
    let base = slugOf([head?.last_name_en, head?.first_name_en].filter(Boolean).join(' ')) || slugOf(String(l.name || '').replace(/^משפחת\s*/, '').replace(/ז"ל|מו"ה|הרב/g, '')) || `fam${l.list_id}`;
    let s = base; let n = 2; while (taken.has(s)) { s = `${base}-${n}`; n += 1; }
    taken.add(s); return s;
  };
  const done = [];
  try {
    for (const l of fams) {
      const { cr } = parseSaved(l);
      const p = { ...(cr.meta.pub || {}) };
      let changed = false;
      if (!p.slug) { p.slug = mkSlug(l, cr); changed = true; }
      if (!p.on) { p.on = true; changed = true; }
      if (!p.edit?.key || !p.edit?.on) { p.edit = { key: p.edit?.key || randKey(), on: true }; changed = true; }
      if (changed) {
        cr.meta.pub = p;
        await saveSavedList({ ...l, criteria: JSON.stringify(cr) });
      }
      done.push({ l, p });
    }
    await loadAll();
    for (const { l } of done) await publishFamPage(listById(l.list_id));
  } catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
  if (btn) { btn.disabled = false; btn.textContent = '🌐 קישורים לכל המשפחות'; }
  const rows = done.map(({ l, p }) => ({ name: l.name, view: PUB_BASE + slugOf(p.slug), edit: PUB_BASE + editSlugOf(p) }));
  const text = rows.map((r) => `${r.name}\nצפייה: ${r.view}\nעריכה: ${r.edit}`).join('\n\n');
  const dlg = dialog(`<h2>🌐 הקישורים של כל המשפחות (${rows.length})</h2>
    <p><button type="button" class="btn primary" id="fl-copy">📋 העתקת הכל</button> <span class="muted small">אפשר גם לסמן ולהעתיק מהטבלה.</span></p>
    <table class="data-table"><thead><tr><th>משפחה</th><th>👁 צפייה</th><th>✏ עריכה</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${h(r.name)}</td><td><a href="${h(r.view)}" target="_blank" rel="noopener"><bdi dir="ltr">${h(r.view)}</bdi></a></td><td><a href="${h(r.edit)}" target="_blank" rel="noopener"><bdi dir="ltr">${h(r.edit)}</bdi></a></td></tr>`).join('')}
    </tbody></table>
    <div class="actions"><span class="spacer"></span><button type="button" class="btn" data-close>סגירה</button></div>`, true);
  $('#fl-copy', dlg).addEventListener('click', () => navigator.clipboard?.writeText(text).then(() => ui.toast('כל הקישורים הועתקו'), () => ui.toast('לא הצלחתי להעתיק', 'error')));
  renderBuilder();
}
/** 👁/✏ ליד Excel/PDF: מעתיק את קישור הצפייה / העריכה של רשימת משפחה */
const famLinkBtns = () => {
  const pub = current?.cr?.meta?.kind === 'family' ? current.cr.meta.pub : null;
  if (!pub?.slug) return '';
  const es = editSlugOf(pub);
  return `${pub.on ? `<button type="button" class="btn" data-publink="${h(PUB_BASE + slugOf(pub.slug))}" title="מעתיק את קישור הצפייה">👁 קישור צפייה</button>` : ''}${pub.edit?.on && es ? `<button type="button" class="btn" data-publink="${h(PUB_BASE + es)}" title="מעתיק את קישור העריכה">✏ קישור עריכה</button>` : ''}`;
};
const randKey = () => { const a = 'abcdefghjkmnpqrstuvwxyz23456789'; let k = ''; const b = crypto.getRandomValues(new Uint8Array(6)); b.forEach((x) => { k += a[x % a.length]; }); return k; };
const slugOf = (s) => String(s || '').trim().toLowerCase().replace(/[^a-z0-9֐-׿-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');

/** די מענטשן פון א רשימה: [{ key, c, ext?, manual?, until?, colors, total }] */
const SUB_FIELDS = ['mobile', 'home_phone', 'wife_mobile', 'other_phone', 'email_1', 'email_2'];
/** ווער עס איז אין א רשימת תפוצה: דער נאמען פון דער רשימה שטייט ביי איינעם פון זיינע טעלעפאנען / אימיילס */
export function subscribers(name) {
  const n = String(name || '').trim();
  if (!n) return [];
  const out = [];
  state.contacts.forEach((c) => {
    const p = state.phones.get(String(c.contact_id)) || {};
    if (SUB_FIELDS.some((k) => String(p[`${k}_tags`] || '').split(',').map((x) => x.trim()).includes(n))) out.push(c);
  });
  return out;
}
/** 📱✉🏠 "רק מי שיש לו": לפחות אחד מהדרכים שנבחרו */
function hasWay(c, ways) {
  const p = ui.phonesOf?.(c) || {};
  return ways.some((w) => (w === 'mob' ? [p.mobile, p.wife_mobile, p.other_phone].some((x) => digits(x).length >= 7)
    : w === 'mail' ? [p.email_1, p.email_2].some((x) => emailOk(x))
      : w === 'addr' ? Boolean(String(c.address || '').trim()) : false));
}
export function evaluate(raw, seen = new Set()) {
  const subName = raw && raw.__name;
  const cr = normalize(raw);
  const general = (c) => (cr.includeDeceased || cardAlive(c))
    && (cr.includeInactive || isTrue(c.is_active) || c.is_active === '' || c.is_active === undefined)
    && (!cr.marital.length || cr.marital.includes(c.marital_status))
    && (!(cr.close || []).length || cr.close.map(Number).includes(barOf(c)))
    && (!cr.gen || genOn(c)) && (!cr.big || bigDonor(c))
    && (!(cr.has || []).length || hasWay(c, cr.has));
  let base = cr.base === 'all' ? new Set(state.contacts.map((c) => String(c.contact_id))) : cr.base === 'tags' ? setFrom(cr.tags, 'tags') : cr.base === 'area' ? setFrom(cr.areas, 'area')
    : cr.base === 'family' ? setFrom(cr.family, 'family') : cr.base === 'donation' ? setFrom(cr.donation, 'donation')
    : cr.base === 'wedding' ? new Set(state.contacts.filter((c) => /^(true|1|yes|כן)$/i.test(String(c.wedding_list ?? '').trim())).map((c) => String(c.contact_id))) : new Set();
  // ➕ עוד הגדרות, לפי הסדר: "רק מי שגם" מצמצם, "ועוד מי ש" מוסיף
  (cr.more || []).forEach((r) => {
    const s = rowSet(r);
    if (!s) return;
    if (r.mode === 'or') s.forEach((x) => base.add(x)); else base = new Set([...base].filter((x) => s.has(x)));
  });
  const fam = cr.base === 'family' ? famIds(cr.family) : new Map();
  const don = cr.base === 'donation' ? donors(cr.donation) : null;
  const ex = exceptIds(cr.except, seen);
  const out = new Map();
  const put = (key, row) => { if (!out.has(key)) out.set(key, { key, colors: [], ...row }); };
  if (subName) subscribers(subName).forEach((c) => { const id = String(c.contact_id); if (!ex.has(id)) put(id, { c, sub: true }); });
  base.forEach((id) => {
    const c = contactOf(id);
    if (c && !ex.has(id) && general(c)) put(id, { c, colors: fam.get(id) || [], total: don?.get(id)?.total || 0 });
  });
  (cr.lists || []).forEach((x) => {
    const lid = String(x.id || x);
    if (seen.has(lid)) return;
    const l = listById(lid);
    if (!l) return;
    evaluate(parseSaved(l).cr, new Set([...seen, lid])).forEach((r) => {
      if (x.ex !== false && ex.has(r.key)) return;
      put(r.key, { ...r, from: lid });
    });
  });
  // 📸 די משתתפים פון אירועים (רשימות משתתפים)
  (cr.events || []).forEach((eid) => {
    const ev = (state.faceEvents || []).find((e) => String(e.event_id) === String(eid));
    eventParticipants(ev).forEach((p) => {
      // "נאר פאר דעם אירוע" — א דרויסנדיגע שורה (נישט אין מאגר)
      if (isGuestId(p.id)) {
        const g = eventGuests(ev).find((x) => `g:${x.k}` === p.id);
        const key = `x:@${eid}_${g?.k}`;
        if (g && !ex.has(key)) put(key, { c: { ...guestContact(g), contact_id: key }, ev: String(eid), ext: { first_he: g.fh, last_he: g.lh, first_en: g.fe, last_en: g.le, phone: g.ph }, guest: true });
        return;
      }
      const c = contactOf(p.id);
      if (c && !ex.has(p.id) && general(c)) put(p.id, { c, ev: String(eid) });
    });
  });
  cr.remove.filter(live).forEach((x) => out.delete(String(x.id)));
  cr.add.filter(live).forEach((x) => {
    const c = contactOf(x.id);
    if (c) { out.delete(String(x.id)); put(String(x.id), { c, manual: true, until: x.until || '' }); }
  });
  cr.ext.filter(live).forEach((x) => {
    const key = `x:${x.key}`;
    if (cr.remove.some((r) => live(r) && String(r.id) === key)) return;
    put(key, { c: extContact(x), ext: x, until: x.until || '' });
  });
  return [...out.values()].sort((a, b) => String(a.c.last_name_he || a.c.last_name_en).localeCompare(String(b.c.last_name_he || b.c.last_name_en), 'he')
    || String(a.c.first_name_he).localeCompare(String(b.c.first_name_he), 'he'));
}
/** א "קאנטאקט" פון א דרויסנדיגער שורה (נאר אין דער רשימה) */
function extContact(x) {
  return {
    contact_id: `x:${x.key}`, first_name_he: x.first_he || '', last_name_he: x.last_he || '', first_name_en: x.first_en || '', last_name_en: x.last_en || x.name || '',
    address: x.address || '', city: x.city || '', state: x.state || '', zip: x.zip || '', is_alive: true, is_active: true,
    _ext: true, _phones: { mobile: x.phone || '', email_1: x.email || '' },
  };
}

// ---------- רעכטן ----------
const isOwner = (l) => String(l.created_by || '').toLowerCase() === state.email;
export function canSee(l) {
  if (state.isAdmin || isOwner(l) || l.visibility !== 'private') return true;
  const m = parseSaved(l).cr.meta;
  return [...(m.viewers || []), ...(m.editors || [])].includes(state.email);
}
export function canEdit(l) {
  if (!l) return true;
  if (state.isAdmin || isOwner(l)) return true;
  return (parseSaved(l).cr.meta.editors || []).includes(state.email);
}
const scopeKey = (sc) => (sc ? `${sc.type}|${sc.value}` : '');
/** רשימות פאר דעם פלאץ (לויט שייכות). פריוואטע ווייזן זיך אויך — נאר מען קען זיי נישט עפענען. */
export function savedInScope({ all = false } = {}) {
  const sc = getScope();
  return state.savedLists.filter((l) => String(l.list_id || '').trim()).filter((l) => all || canSee(l))
    .filter((l) => !l.scope || !sc || l.scope === scopeKey(sc));
}
export function parseSaved(l) {
  let raw = {};
  try { raw = JSON.parse(l?.criteria || '{}'); } catch { raw = {}; }
  const cr = normalize(raw);
  // רשימת תפוצה: דער נאמען פון דער רשימה (נישט געשפייכלט) — ווער עס האט אים ביי א טעלעפאן / אימייל, איז אין דער רשימה
  if (l?.name) Object.defineProperty(cr, '__name', { value: String(l.name).trim(), enumerable: false });
  return { cr, cols: [] };
}
/** פאר אנדערע (מייל, מייל מירדזש, קבלות): נאר מענטשן מיט א כרטיס */
export function templates() { return []; }

// ---------- קאנאלן ----------
const phonesOfRow = (r) => (r.c._phones || ui.phonesOf(r.c) || {});
const PHONE_KEYS = [['mobile', 'colMobile'], ['home_phone', 'colHome'], ['wife_mobile', 'L2wifeMobile'], ['other_phone', 'L2otherPhone']];
const hasAddr = (c) => String(c.address || '').trim() && String(c.zip || c.city || '').trim();
const addrKey = (c) => `${String(c.address || '').toLowerCase().replace(/[^a-z0-9\u0590-\u05ff]/g, '')}|${String(c.zip || '').slice(0, 5)}`;
const emailOk = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(e || '').trim());
/** שיקט מען אים? (ווען אלע זיינע שורות האבן "שיקן" אויסגעלאשן — ניין) */
function sendOk(r) {
  if (r.ext || r.manual) return true;
  if (noSendCard(r.c)) return false;
  const ls = linesOf(r.c).filter((l) => GROUPS.includes(l.g));
  return !ls.length || ls.some((l) => l.send);
}
/** דער "עלטערער" אין א גרופע: א טאטע/זיידע פאר א זון/אייניקל */
function headOf(group) {
  const R = rels();
  const isAnc = (a, b) => (R.sons.get(a) || new Set()).has(b) || (R.gk.get(a) || new Set()).has(b);
  return group.find((x) => group.every((y) => y === x || isAnc(x.key, y.key) || !group.some((z) => isAnc(z.key, x.key)))) || group[0];
}
/** רעכטן פאר א קאנאל: { rows (מיט אחד'ן), missing, nosend, groups } */
export function channel(rows, kind, ignore = false) {
  const nosend = ignore ? [] : rows.filter((r) => !sendOk(r));
  const use = ignore ? rows : rows.filter(sendOk);
  if (kind === 'phones') {
    const has = use.filter((r) => PHONE_KEYS.some(([k]) => digits(phonesOfRow(r)[k])));
    return { rows: has, missing: use.filter((r) => !has.includes(r)), nosend };
  }
  if (kind === 'email') {
    const has = use.filter((r) => emailOk(phonesOfRow(r).email_1) || emailOk(phonesOfRow(r).email_2));
    return { rows: has, missing: use.filter((r) => !has.includes(r)), nosend };
  }
  if (kind === 'mail') {
    const has = use.filter((r) => hasAddr(r.c));
    const groups = new Map();
    // בית אחד = רק מי שמסומן "גר אצל" מישהו שגם הוא ברשימה (שכנים / באותה כתובת — כל אחד מעטפה משלו)
    const inList = new Set(has.map((r) => String(r.c.contact_id)));
    has.forEach((r) => {
      const host = hostOf(r.c);
      const k = host && inList.has(String(host.contact_id)) ? String(host.contact_id) : String(r.c.contact_id);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    });
    groups.forEach((g, k) => { g.host = k; });
    return { rows: has, missing: use.filter((r) => !hasAddr(r.c)), nosend, groups: [...groups.values()] };
  }
  return { rows: use, missing: [], nosend };
}
/** די צונעמער פאר פאסט, לויט דעם מאדע: one / all / each */
export function mailRecipients(ch, mode = 'one') {
  if (mode === 'each') return ch.rows.map((r) => r.c);
  return ch.groups.map((g) => {
    if (g.length === 1) return g[0].c;
    const head = g.find((x) => String(x.c.contact_id) === String(g.host)) || headOf(g);
    if (mode === 'all') return { ...head.c, _mailing: g.map((x) => mailingName(x.c)).filter(Boolean).join(' / ') };
    return head.c;
  });
}
/** פאר מייל מירדזש: די צונעמער פון א געשפייכלערטער רשימה (לויט איר זכרון) */
export function savedMailRows(l) {
  const { cr } = parseSaved(l);
  const ch = channel(evaluate(cr), 'mail', cr.includeNoSend);
  return mailRecipients(ch, cr.meta.mem?.mailMode || 'one');
}

// ---------- פראבלעמען ----------
// 👩 אלמנה — בשמה (מרת/הרבנית ...), לא בשם הבעל ז"ל
const nm = (c) => (isWidow(c) && widowHe(c)) || ui.fullNameHe(c) || [c.first_name_en, c.last_name_en].join(' ');
/** "זון פון X" (דער טאטע), אדער "איידעם פון Y" (דער שווער) */
function parentLine(key) {
  if (String(key).startsWith('x:')) return '';
  const R = rels();
  const f = [...(R.fathers.get(String(key)) || [])].map(contactOf).find(Boolean);
  if (f) return `${t('sonOf')} ${nm(f)}`;
  const fil = [...(R.fil.get(String(key)) || [])].map(contactOf).find(Boolean);
  return fil ? `${t('L2silOf')} ${nm(fil)}` : '';
}
/** איינער וואוינט ביים אנדערן ("גר אצל"), אדער ביידע ביי דעם זעלבן */
const lwPair = (x, y) => {
  const a = String(x?.lives_with || '').trim(); const b = String(y?.lives_with || '').trim();
  return Boolean((a && a === String(y?.contact_id)) || (b && b === String(x?.contact_id)) || (a && a === b));
};
export function problems(rows, cr) {
  const P = [];
  const add = (type, sev, items) => { if (items.length) P.push({ type, sev, items }); };
  const real = rows.filter((r) => !r.ext);
  const sep = new Set(cr.meta.sep || []); const nd = new Set(cr.meta.notDup || []);
  const pairKey = (a, b) => [a, b].sort().join('~');
  // 1 — זעלבע אדרעס / טעלעפאן / אימעיל אן א קשר
  const shared = [];
  const byVal = (fn, label) => {
    const m = new Map();
    real.forEach((r) => { const v = fn(r); if (v) { if (!m.has(v)) m.set(v, []); m.get(v).push(r); } });
    m.forEach((g, v) => {
      for (let i = 0; i < g.length; i += 1) for (let j = i + 1; j < g.length; j += 1) {
        const a = g[i].key; const b = g[j].key; const pk = pairKey(a, b);
        if (!related(a, b) && !lwPair(g[i].c, g[j].c) && !sep.has(pk) && !separated(a, b) && !shared.some((s) => s.pk === pk)) shared.push({ pk, a: g[i], b: g[j], what: label, v });
      }
    });
  };
  byVal((r) => (hasAddr(r.c) ? addrKey(r.c) : ''), t('address'));
  byVal((r) => digits(phonesOfRow(r).mobile || phonesOfRow(r).home_phone).slice(-10), t('L2phone'));
  byVal((r) => String(phonesOfRow(r).email_1 || '').toLowerCase().trim(), t('colEmail'));
  add('shared', 2, shared);
  add('unchecked', 1, real.filter((r) => hasUnchecked(r.c)));
  // 3 — אפשר דער זעלבער צוויי מאל
  const dup = [];
  const nameKey = (c) => `${String(c.first_name_he || '').trim()}|${String(c.last_name_he || '').trim()}`;
  const byName = new Map();
  real.forEach((r) => { const k = nameKey(r.c); if (k !== '|') { if (!byName.has(k)) byName.set(k, []); byName.get(k).push(r); } });
  const R = rels();
  const differ = (map, a, b) => { const x = map.get(a); const y = map.get(b); return x?.size && y?.size && ![...x].some((v) => y.has(v)); };
  byName.forEach((g) => { for (let i = 0; i < g.length; i += 1) for (let j = i + 1; j < g.length; j += 1) {
    const a = g[i].key; const b = g[j].key; const pk = pairKey(a, b);
    if (nd.has(pk) || differ(R.fathers, a, b) || differ(R.sons, a, b) || related(a, b)) continue; // אנדערע טאטע / זין → נישט דער זעלבער
    dup.push({ pk, a: g[i], b: g[j] });
  } });
  add('dup', 2, dup);
  add('names', 1, real.filter((r) => !['first_name_he', 'last_name_he', 'first_name_en', 'last_name_en'].every((k) => String(r.c[k] || '').trim())));
  add('title', 1, real.filter((r) => !String(r.c.title_he || '').trim()));
  add('addr', 1, rows.filter((r) => String(r.c.address || '').trim() && !(String(r.c.city || '').trim() && String(r.c.zip || '').trim())));
  add('bademail', 1, rows.filter((r) => { const p = phonesOfRow(r); return [p.email_1, p.email_2].some((e) => String(e || '').trim() && !emailOk(e)); }));
  add('dead', 2, real.filter((r) => !cardAlive(r.c)));
  add('bochur', 2, real.filter((r) => ['נשוי', 'גרוש', 'אלמן'].includes(r.c.marital_status)
    && storedTags(r.c).some((x) => x.p.includes('o:חבורת הבחורים') && x.s !== 'f')));
  const week = new Date(`${todayIso()}T12:00:00`); week.setDate(week.getDate() + 7);
  const wk = week.toISOString().slice(0, 10);
  const soon = [...cr.add, ...cr.remove, ...cr.ext].filter((x) => x.until && live(x) && x.until <= wk);
  add('soon', 1, soon.map((x) => ({ key: String(x.id || `x:${x.key}`), until: x.until, c: x.key ? extContact(x) : contactOf(x.id) })).filter((x) => x.c));
  add('ext', 1, rows.filter((r) => r.ext));
  add('nosend', 0, rows.filter((r) => !sendOk(r)));
  return P;
}

// ---------- UI: אריין ----------
export function initLists(helpers) {
  ui = helpers;
  window.addEventListener('beforeunload', (e) => { if (listsDirty()) { e.preventDefault(); e.returnValue = ''; } });
  $('#btn-side-list').onclick = () => openBuilder();
  $('#btn-lists-home').onclick = () => openOverview();
  $('#lists-side').addEventListener('click', (e) => {
    const b = e.target.closest('[data-list]');
    if (b) openBuilder(listById(b.dataset.list));
  });
}

export function renderListsSide() {
  const side = $('#lists-side');
  if (!side) return;
  const active = page === 'builder' && current?.list_id;
  const mine = savedInScope().filter(canSee);
  side.innerHTML = mine.length ? mine.map((l) => `<button type="button" class="org-link${String(active) === String(l.list_id) ? ' on' : ''}" data-list="${h(l.list_id)}">
      <span>${l.visibility === 'private' ? '🔒 ' : ''}${h(l.name)}</span></button>`).join('')
    : `<p class="muted small side-empty">${h(t('noSavedLists'))}</p>`;
}

export function openOverview(mode) {
  if (!listsCanLeave(() => openOverview(mode))) return;
  if (mode === 'lists' || mode === 'family') ovMode = mode;
  page = 'overview';
  ui.showView('lists');
}

/** saved = א רשימה; preset = { name, criteria } */
export function openBuilder(saved = null, preset = null) {
  if (saved && !canSee(saved)) { askAccess(saved, 'view'); return; }
  if (saved && page === 'builder' && current && String(saved.list_id) === String(current.list_id)) { ui.showView('lists'); return; }
  if (!listsCanLeave(() => openBuilder(saved, preset))) return;
  page = 'builder';
  const cr = saved ? parseSaved(saved).cr : normalize(preset?.criteria || EMPTY());
  current = {
    list_id: saved?.list_id || '', name: saved?.name || preset?.name || '', scope: saved ? (saved.scope || '') : scopeKey(getScope()),
    visibility: saved ? (saved.visibility || 'public') : 'private', created_by: saved?.created_by || state.email, cr,
    tab: cr.meta.firstTab || 'names',
  };
  current.base = JSON.parse(JSON.stringify({ add: cr.add, remove: cr.remove, ext: cr.ext }));
  ovMode = cr.meta.kind === 'family' ? 'family' : 'lists';
  ui.showView('lists');
  if (!saved) setTimeout(() => openSettings(), 0);
}

export function renderBuilder() {
  const main = $('#lists-main');
  if (!main) return;
  if (page === 'overview' || !current) { renderOverview(main); return; }
  const rows = evaluate(current.cr);
  current.rows = rows;
  const mem = current.cr.meta.mem || {};
  const ig = current.cr.includeNoSend;
  const ch = { phones: channel(rows, 'phones', ig), mail: channel(rows, 'mail', ig), email: channel(rows, 'email', ig) };
  const edit = canEdit(current.list_id ? listById(current.list_id) : null);
  if (ED && ED.lid !== (current.list_id || '')) ED = null;
  const editing = Boolean(ED) && leAllowed();
  document.body.classList.toggle('le-wide', editing);
  const tabBtn = (k, label, n) => `<button type="button" data-ltab="${k}" class="${current.tab === k ? 'on' : ''}">${label}${n !== undefined ? ` <span class="count-pill">${n}</span>` : ''}</button>`;
  const P = problems(rows, current.cr);
  const nProb = P.filter((p) => p.sev >= 1).reduce((s, p) => s + p.items.length, 0);
  const missingHere = ch[current.tab]?.missing?.length || 0;
  const barCls = nProb ? 'bad' : missingHere ? 'warn' : 'ok';
  main.innerHTML = `
    <div class="camp-page-head">
      <div><h2>${current.visibility === 'private' ? '🔒 ' : ''}${current.cr.meta.kind === 'family' ? '👨‍👩‍👦 ' : ''}${h(current.name || (current.cr.meta.kind === 'family' ? 'משפחה חדשה' : t('newListTitle')))}</h2>
        ${current.cr.meta.kind === 'family' && current.cr.meta.pub?.slug ? `<p class="muted small">🌐 <a href="${h(PUB_BASE + current.cr.meta.pub.slug)}" target="_blank" rel="noopener"><bdi dir="ltr">${h(PUB_BASE + current.cr.meta.pub.slug)}</bdi></a> ${current.cr.meta.pub.on ? '· צפייה פעיל' : '· צפייה כבוי'}
          ${edit ? ' <button type="button" class="btn small-btn" id="l2-pubsync" title="אם שיניתם פרטים בכרטיסים — לעדכן את מה שהמשפחה רואה">🔄 עדכון הדף</button>' : ''}
          ${current.cr.meta.pub?.edit?.on && editSlugOf(current.cr.meta.pub) ? ` · ✏ <a href="${h(PUB_BASE + editSlugOf(current.cr.meta.pub))}" target="_blank" rel="noopener">קישור עריכה</a>` : ''}
          <button type="button" class="btn small-btn" id="l2-famlog">📜 שינויים מהמשפחה <span class="count-pill">${famLogCount.lid === current.list_id ? famLogCount.n : '…'}</span></button></p>` : ''}
        ${current.cr.meta.note ? `<p class="muted">${h(current.cr.meta.note)}</p>` : ''}
        <p class="hint-line">${h(t('L2by', { name: displayName(current.created_by) }))}${current.scope ? ` · ${h(current.scope.split('|')[1] || '')}` : ''}</p></div>
      <span class="spacer"></span>
      ${leAllowed() ? (editing ? `<button type="button" class="btn on" id="le-toggle">${h(t('leStop'))}</button><button type="button" class="btn primary" id="le-save"${ED.vals.size ? '' : ' disabled'}>${h(t('leSave'))}</button>`
        : `<button type="button" class="btn" id="le-toggle">${h(t('leStart'))}</button>`) : ''}
      ${edit ? `<button type="button" class="btn" id="l2-settings">⚙ ${h(t('L2settings'))}</button>`
        : `<button type="button" class="btn" id="l2-askedit">✋ ${h(t('L2askEdit'))}</button>`}
      ${edit ? `<div class="l2-addwrap"><button type="button" class="btn" id="l2-add">＋ ${h(t('L2addPeople'))} ▾</button>
        <div class="l2-addmenu" hidden><button type="button" data-add="one">👤 ${h(t('L2addOne'))}</button><button type="button" data-add="paste">📋 ${h(t('L2addPaste'))}</button><button type="button" data-add="excel">📄 ${h(t('L2addExcel'))}</button><button type="button" data-add="list">📋 ${h(t('L2addList'))}</button><button type="button" data-add="event">📸 ${h(t('L2addEvent'))}</button></div></div>` : ''}
      <button type="button" class="btn" id="lb-back">← ${current.cr.meta.kind === 'family' ? 'כל רשימות המשפחות' : h(t('allLists'))}</button>
    </div>
    <nav class="adm-tabs l2-tabs">${tabBtn('names', `👥 ${t('L2tabNames')}`, rows.length)}${tabBtn('phones', `📞 ${t('L2tabPhones')}`, ch.phones.rows.length)}${tabBtn('mail', `📬 ${t('L2tabMail')}`, ch.mail.groups.length)}${tabBtn('email', `✉ ${t('L2tabEmail')}`, ch.email.rows.length)}${tabBtn('details', `📊 ${t('L2tabDetails')}`)}</nav>
    <div id="l2-body">${editing ? editHtml(current.tab, rows) : tabHtml(current.tab, rows, ch, edit)}</div>
    <button type="button" class="l2-bar ${barCls}" id="l2-bar">${nProb ? `⚠ ${h(t('L2probs', { n: nProb }))}` : missingHere ? `● ${h(t('L2missingHere', { n: missingHere }))}` : `✓ ${h(t('L2allOk'))}`}
      ${P.find((p) => p.type === 'nosend') ? ` · 📭 ${h(t('L2nosendN', { n: P.find((p) => p.type === 'nosend').items.length }))}` : ''} <span class="muted small">${h(t('L2barOpen'))}</span></button>`;
  wireBuilder(main, rows, ch, P);
  $('#l2-famlog', main)?.addEventListener('click', openFamLog);
  $('#l2-pubsync', main)?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    // טוענים קודם את הנתונים העדכניים — אחרת דף שפתוח הרבה זמן מפרסם פרטים (וכתובת דף) ישנים
    try { const id = current.list_id; await loadAll({ full: true }); const n = await publishFamPage(listById(id)); ui.toast(`הדף עודכן (${n ?? 0} אנשים)`); } catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
    e.target.disabled = false;
  });
  if (current.cr.meta.kind === 'family' && current.cr.meta.pub?.slug && famLogCount.lid !== current.list_id) refreshFamLogCount();
  if (editing) wireEdit(main, rows);
  renderListsSide();
}

// ---------- די לשוניות ----------
const rowName = (r) => `${r.colors?.length ? r.colors.map((i) => `<i class="l2-fam" style="background:${FAM_COLORS[i]}"></i>`).join('') : ''}${h(nm(r.c))}${r.ext ? ` <span class="badge muted">${h(t('L2ext'))}</span>` : ''}${r.manual ? ' <span class="badge muted">✋</span>' : ''}${r.until ? ` <span class="muted small">⏳ ${h(r.until)}</span>` : ''}`;
function rmBtn(r, edit) { return edit ? `<button type="button" class="linkish lb-rm" data-rm="${h(r.key)}" title="${h(t('lbRemoveRow'))}">✕</button>` : ''; }
function tabHtml(tab, rows, ch, edit) {
  const mem = current.cr.meta.mem || {};
  const removed = current.cr.remove.filter(live);
  // 📵 חסרים: שורות בסוף הטבלה, אחרי כותרת מפרידה (רק על המסך — לא בהדפסה / PDF / Excel)
  const missRows = (list, cols, kind) => (list.length ? `<tr class="l2-misshead no-print"><td colspan="${cols}">${h(L3({
    phones: [`📵 עס פעלט א טעלעפאן (${list.length}) — גייען נישט אריין אין Excel און שיקן`, `📵 חסר טלפון (${list.length}) — לא ייכללו ב-Excel ובשליחה`, `📵 Missing phone (${list.length}) — not in Excel or sending`],
    mail: [`📭 עס פעלט אן אדרעס (${list.length}) — גייען נישט אריין אין Excel און שיקן`, `📭 חסרה כתובת (${list.length}) — לא ייכללו ב-Excel ובשליחה`, `📭 Missing address (${list.length}) — not in Excel or sending`],
    email: [`✉ עס פעלט אן אימעיל (${list.length}) — גייען נישט אריין אין Excel און שיקן`, `✉ חסר מייל (${list.length}) — לא ייכללו ב-Excel ובשליחה`, `✉ Missing email (${list.length}) — not in Excel or sending`],
  }[kind]))}</td></tr>${list.map((r) => `<tr class="l2-missrow no-print" data-open="${h(r.key)}"><td>${rowName(r)}</td><td colspan="${cols - 1}"></td></tr>`).join('')}` : '');
  const nosendLine = (list) => (list.length ? `<p class="muted small">📭 ${h(t('L2nosendList', { n: list.length }))}: ${list.map((r) => h(nm(r.c))).join(' · ')}</p>` : '');
  if (tab === 'names') {
    const nExt = rows.filter((r) => r.ext).length;
    return `<div class="l2-actions"><button type="button" class="btn" data-x="names">Excel</button><button type="button" class="btn" data-pdf="names">PDF</button>${famLinkBtns()}
      ${nExt && edit && current.list_id ? `<span class="spacer"></span><button type="button" class="btn" id="l2-extall">＋ ${h(t(state.isAdmin ? 'L2extAll' : 'L2extAllReq', { n: nExt }))}</button>` : ''}</div>
      <table class="lb-table"><thead><tr><th>${h(t('colNameHe'))}</th><th>${h(t('L2parent'))}</th><th>${h(t('enName'))}</th><th>${h(t('area'))}</th><th></th></tr></thead>
      <tbody>${rows.map((r) => `<tr data-open="${h(r.key)}"><td>${rowName(r)}</td><td class="muted small">${h(parentLine(r.key))}</td><td dir="ltr">${h([r.c.first_name_en, r.c.last_name_en].filter(Boolean).join(' '))}</td><td>${h(r.c.area || r.c.city || '')}</td>
        <td class="no-print">${r.ext && edit && !r.guest ? `<button type="button" class="linkish" data-mk="${h(r.key)}">＋ ${h(t('L2makeContact'))}</button> ` : ''}${rmBtn(r, edit)}</td></tr>`).join('')}</tbody></table>
      ${removed.length ? `<p class="lb-removed">${h(t('lbRemovedLabel', { n: removed.length }))} ${removed.map((x) => { const c = String(x.id).startsWith('x:') ? null : contactOf(x.id); return `<span class="chip lb-minus">${h(c ? nm(c) : x.id)}${x.until ? ` ⏳ ${h(x.until)}` : ''}${edit ? ` <button type="button" class="linkish" data-restore="${h(x.id)}">↺</button>` : ''}</span>`; }).join(' ')}</p>` : ''}`;
  }
  if (tab === 'phones') {
    const c = ch.phones;
    return `<div class="l2-actions"><button type="button" class="btn" data-x="phones">Excel</button><button type="button" class="btn" data-pdf="phones">PDF</button>${famLinkBtns()}</div>
      <table class="lb-table"><thead><tr><th>${h(t('colNameHe'))}</th>${PHONE_KEYS.map(([, l]) => `<th>${h(t(l))}</th>`).join('')}<th class="print-only">✓</th></tr></thead>
      <tbody>${c.rows.map((r) => `<tr data-open="${h(r.key)}"><td>${rowName(r)}</td>${PHONE_KEYS.map(([k]) => `<td dir="ltr">${h(phonesOfRow(r)[k] || '')}</td>`).join('')}<td class="print-only"></td></tr>`).join('')}${missRows(c.missing, PHONE_KEYS.length + 2, 'phones')}</tbody></table>
      ${nosendLine(c.nosend)}`;
  }
  if (tab === 'mail') {
    const c = ch.mail; const mode = mem.mailMode || 'one';
    const recips = mailRecipients(c, mode);
    return `<div class="l2-actions">
        <label>${h(t('L2mailMode'))} <select data-mem="mailMode">${[['one', 'L2mmOne'], ['all', 'L2mmAll'], ['each', 'L2mmEach']].map(([k, l]) => `<option value="${k}"${mode === k ? ' selected' : ''}>${h(t(l))}</option>`).join('')}</select></label>
        <span class="spacer"></span>
        ${current.list_id ? `<button type="button" class="btn primary" id="l2-mm">✉ ${h(t('L2mailMerge'))}</button>` : ''}<button type="button" class="btn" data-x="mail">Excel</button><button type="button" class="btn" data-pdf="mail">PDF</button>${famLinkBtns()}</div>
      <p class="muted small">${h(t('L2mailCount', { n: recips.length, p: c.rows.length }))}</p>
      <table class="lb-table"><thead><tr><th>${h(t('mailingName'))}</th><th>${h(t('address'))}</th><th>City</th><th>ZIP</th></tr></thead>
      <tbody>${recips.map((x) => `<tr data-open="${h(x.contact_id)}"><td dir="ltr">${h(mailingName(x) || nm(x))}</td><td dir="ltr">${h(x.address || '')}</td><td dir="ltr">${h([x.city, x.state].filter(Boolean).join(', '))}</td><td dir="ltr">${h(x.zip || '')}</td></tr>`).join('')}${missRows(c.missing, 4, 'mail')}</tbody></table>
      ${nosendLine(c.nosend)}`;
  }
  if (tab === 'email') {
    const c = ch.email; const both = Boolean(mem.email2);
    return `<div class="l2-actions"><label class="check"><input type="checkbox" data-mem="email2"${both ? ' checked' : ''}> ${h(t('L2email2'))}</label>
        <span class="spacer"></span><button type="button" class="btn primary" id="l2-mail">✉ ${h(t('L2sendEmail'))}</button><button type="button" class="btn" data-x="email">Excel</button><button type="button" class="btn" data-pdf="email">PDF</button>${famLinkBtns()}</div>
      <table class="lb-table"><thead><tr><th>${h(t('colNameHe'))}</th><th>Email 1</th><th>Email 2</th></tr></thead>
      <tbody>${c.rows.map((r) => `<tr data-open="${h(r.key)}"><td>${rowName(r)}</td><td dir="ltr">${h(phonesOfRow(r).email_1 || '')}</td><td dir="ltr">${h(phonesOfRow(r).email_2 || '')}</td></tr>`).join('')}${missRows(c.missing, 3, 'email')}</tbody></table>
      ${nosendLine(c.nosend)}`;
  }
  // פרטים
  const cols = detailCols(); const sel = mem.cols || ['name_he', 'mailing', 'address', 'city', 'zip', 'mobile'];
  return `<div class="l2-actions"><div class="tags lb-chips">${cols.map(([k, l]) => `<button type="button" class="chip toggle${sel.includes(k) ? ' on' : ''}" data-col="${k}">${h(l)}</button>`).join('')}</div>
      <span class="spacer"></span><button type="button" class="btn" data-x="details">Excel</button><button type="button" class="btn" data-pdf="details">PDF</button>${famLinkBtns()}</div>
    <table class="lb-table"><thead><tr>${sel.map((k) => `<th>${h(cols.find(([x]) => x === k)?.[1] || k)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr data-open="${h(r.key)}">${sel.map((k) => `<td>${h(cols.find(([x]) => x === k)?.[2](r) ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
function detailCols() {
  const P = (r) => phonesOfRow(r);
  return [
    ['name_he', t('L2fullName'), (r) => nm(r.c)],
    ['first_he', t('missFirstHe'), (r) => r.c.first_name_he || ''], ['last_he', t('missLastHe'), (r) => r.c.last_name_he || ''],
    ['first_en', t('missFirstEn'), (r) => r.c.first_name_en || ''], ['last_en', t('missLastEn'), (r) => r.c.last_name_en || ''],
    ['parent', t('L2parent'), (r) => parentLine(r.key)], ['mailing', t('mailingName'), (r) => mailingName(r.c) || ''],
    ['name_en', t('enName'), (r) => [r.c.first_name_en, r.c.last_name_en].filter(Boolean).join(' ')],
    ['address', t('address'), (r) => r.c.address || ''], ['city', 'City', (r) => r.c.city || ''], ['state', 'State', (r) => r.c.state || ''],
    ['zip', 'ZIP', (r) => r.c.zip || ''], ['area', t('area'), (r) => r.c.area || ''],
    ['mobile', t('colMobile'), (r) => P(r).mobile || ''], ['home_phone', t('colHome'), (r) => P(r).home_phone || ''],
    ['wife_mobile', t('L2wifeMobile'), (r) => P(r).wife_mobile || ''], ['other_phone', t('L2otherPhone'), (r) => P(r).other_phone || ''],
    ['email', t('colEmail'), (r) => P(r).email_1 || ''], ['email2', 'Email 2', (r) => P(r).email_2 || ''], ['marital', t('marital'), (r) => r.c.marital_status || ''],
    ['tags', t('tgTitle'), (r) => (r.ext ? '' : linesOf(r.c).filter((l) => GROUPS.includes(l.g)).map((l) => l.title).join(', '))],
    ['don_total', t('colDonTotal'), (r) => (r.ext ? '' : money((state.donations || []).filter((d) => String(d.contact_id) === r.key && !isEntityOrg(effectiveOrg(d))).reduce((s, d) => s + Number(d.amount_usd || 0), 0)))],
    ['id', '#', (r) => (r.ext ? '' : r.key)],
  ];
}
// ---------- ✏️ מצב עריכה — כמו אקסל ----------
// ED = { lid, vals: Map('key|c:field' / 'key|p:field' → ערך חדש) }. רק מה שהשתנה. נשאר גם כשעוברים לשונית באותה רשימה.
// השינוי נכתב לאיש הקשר עצמו (Contacts / Phones), תא-תא, עם יומן שינויים.
let ED = null;
const leAllowed = () => Boolean(state.isAllowed);
export const listsDirty = () => Boolean(ED && ED.vals.size);
const LC = (k, l, o = {}) => ({ f: `c:${k}`, l, get: (r) => r.c[k] ?? '', ...o });
const LP = (k, l) => ({ f: `p:${k}`, l, ltr: 1, get: (r) => phonesOfRow(r)[k] ?? '' });
const LR = (l, fn) => ({ ro: 1, l, get: fn });
function editCols(tab) {
  const he = [LC('first_name_he', t('leFirstHe')), LC('last_name_he', t('leLastHe'))];
  const en = [LC('first_name_en', 'First', { ltr: 1 }), LC('last_name_en', 'Last', { ltr: 1 })];
  const A = { address: LC('address', t('address'), { ltr: 1, addr: 1 }), city: LC('city', 'City', { ltr: 1, addr: 1 }), state: LC('state', 'State', { ltr: 1, addr: 1 }),
    zip: LC('zip', 'ZIP', { ltr: 1, addr: 1 }), area: LC('area', t('area'), { addr: 1 }) };
  const ph = Object.fromEntries(PHONE_KEYS.map(([k, l]) => [k, LP(k, t(l))]));
  const em = [LP('email_1', 'Email 1'), LP('email_2', 'Email 2')];
  if (tab === 'names') return [...he, ...en, A.area];
  if (tab === 'phones') return Object.values(ph);
  if (tab === 'mail') return [A.address, A.city, A.state, A.zip];
  if (tab === 'email') return em;
  const cols = detailCols(); const sel = current.cr.meta.mem?.cols || ['name_he', 'mailing', 'address', 'city', 'zip', 'mobile'];
  return sel.flatMap((k) => {
    if (k === 'name_he') return he;
    if (k === 'name_en') return en;
    if (A[k]) return [A[k]];
    if (ph[k]) return [ph[k]];
    if (k === 'email') return [em[0]];
    if (k === 'email2') return [em[1]];
    const c = cols.find(([x]) => x === k);
    return c ? [LR(c[1], c[2])] : [];
  });
}
const edKey = (r, f) => `${r.key}|${f}`;
const edVal = (r, col) => (ED.vals.has(edKey(r, col.f)) ? ED.vals.get(edKey(r, col.f)) : String(col.get(r) ?? ''));
function editHtml(tab, rows) {
  const cols = editCols(tab);
  if (!rows.length) return `<p class="muted">${h(t('leNoRows'))}</p>`;
  const cell = (r, col, i, j) => {
    if (col.ro) return `<td class="le-ro" title="${h(t('leRo'))}">${h(col.get(r) ?? '')}</td>`;
    if (r.ext || r.guest || !contactOf(r.key)) return `<td class="le-ro" title="${h(t('leExt'))}"${col.ltr ? ' dir="ltr"' : ''}>${h(col.get(r) ?? '')}</td>`;
    const host = col.addr ? hostOf(r.c) : null;
    if (host) return `<td class="le-ro" title="${h(t('leGuest', { name: nm(host) }))}"${col.ltr ? ' dir="ltr"' : ''}>🏠 ${h(col.get(r) ?? '')}</td>`;
    const chg = ED.vals.has(edKey(r, col.f));
    const o0 = chg ? ED.orig?.get(edKey(r, col.f)) : undefined;
    const now = String(col.get(r) ?? '').trim();
    const conf = o0 !== undefined && String(o0).trim() !== now;
    const ct = conf ? ` title="${h(`השתנה גם בכרטיס ל: ${now || '(ריק)'}\nנשאר מה שכתבת בטבלה`)}"` : '';
    return `<td class="le-td"><input class="le-in${chg ? ' chg' : ''}${conf ? ' conf' : ''}"${ct} data-k="${h(r.key)}" data-f="${col.f}" data-r="${i}" data-c="${j}" value="${h(edVal(r, col))}"${col.ltr ? ' dir="ltr"' : ''} autocomplete="off" spellcheck="false"></td>`;
  };
  return `<div class="le-bar"><b>${h(t('leTitle'))}</b> <span id="le-n" class="le-n">${h(leCountText())}</span><p class="muted small">${h(t('leHint'))}</p></div>
    <div class="lb-table-wrap le-wrap"><table class="lb-table le-table"><thead><tr><th>#</th><th>${h(t('colNameHe'))}</th>${cols.map((c) => `<th${c.ro ? ' class="le-ro"' : ''}>${h(c.l)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r, i) => `<tr><td class="muted small">${i + 1}</td><td class="le-name${String(r.key) === leLastCard ? ' be-flash' : ''}" data-open="${h(r.key)}">${!r.ext && contactOf(r.key) ? `<button type="button" class="be-cardbtn" data-open="${h(r.key)}" title="${h(t('leOpenCard'))}">📇</button>` : ''}${rowName(r)}</td>${cols.map((c, j) => cell(r, c, i, j)).join('')}</tr>`).join('')}</tbody></table></div>`;
}
// כרטיס שנפתח ממצב עריכה: כשכל החלונות נסגרים — חוזרים לאותה שורה (הטבלה עצמה מתרעננת לבד אחרי שמירה בכרטיס, והשינויים שלא נשמרו נשארים ב-ED)
let leLastCard = '';
function leWatchCard(key) {
  leLastCard = String(key);
  const chk = () => setTimeout(() => {
    if (document.querySelector('dialog[open]')) return;
    document.removeEventListener('close', chk, true);
    const td = [...document.querySelectorAll('.le-table td.le-name')].find((x) => x.dataset.open === leLastCard);
    if (td) { td.classList.add('be-flash'); td.scrollIntoView({ block: 'nearest' }); td.closest('tr')?.querySelector('.le-in')?.focus({ preventScroll: true }); }
    if (document.querySelector('.le-in.conf')) ui.toast(t('leConf'));
    setTimeout(() => { leLastCard = ''; document.querySelectorAll('.le-table .be-flash').forEach((x) => x.classList.remove('be-flash')); }, 1600);
  }, 150);
  document.addEventListener('close', chk, true);
}
function leCountText() {
  if (!ED?.vals.size) return t('leNone');
  return t('leCount', { n: ED.vals.size, p: new Set([...ED.vals.keys()].map((k) => k.split('|')[0])).size });
}
function wireEdit(main, rows) {
  const body = $('#l2-body', main);
  const cols = editCols(current.tab);
  const byKey = new Map(rows.map((r) => [String(r.key), r]));
  const orig = (inp) => { const r = byKey.get(inp.dataset.k); const col = cols[Number(inp.dataset.c)]; return r && col ? String(col.get(r) ?? '') : ''; };
  const setVal = (inp, v) => {
    inp.value = v;
    const k = `${inp.dataset.k}|${inp.dataset.f}`;
    if (!ED.orig) ED.orig = new Map();
    if (!ED.vals.has(k)) ED.orig.set(k, orig(inp)); // הערך כפי שהיה כשהתחלת לערוך — לזהות שינוי בכרטיס בינתיים
    if (String(v).trim() === orig(inp).trim()) { ED.vals.delete(k); ED.orig.delete(k); } else ED.vals.set(k, v);
    inp.classList.toggle('chg', ED.vals.has(k));
    // אותו תא יכול להופיע פעמיים (שם בעברית בלשונית אחרת) — לא כאן; רק המונה והכפתור
    $('#le-n', main).textContent = leCountText();
    const sv = $('#le-save', main); if (sv) sv.disabled = !ED.vals.size;
  };
  // לפי הסדר שעל המסך (גם אחרי מיון לפי עמודה)
  const trs = () => $$('.le-table tbody tr', body);
  const at = (ri, c) => trs()[ri]?.querySelector(`.le-in[data-c="${c}"]`) || null;
  const rowIdx = (inp) => trs().indexOf(inp.closest('tr'));
  const move = (inp, dr) => {
    const list = trs(); let r = list.indexOf(inp.closest('tr')) + dr; const c = inp.dataset.c;
    while (r >= 0 && r < list.length) { const n = list[r].querySelector(`.le-in[data-c="${c}"]`); if (n) { n.focus(); n.select(); return; } r += dr; }
  };
  body.addEventListener('input', (e) => { const inp = e.target.closest('.le-in'); if (inp) setVal(inp, inp.value); });
  body.addEventListener('focusin', (e) => { const inp = e.target.closest('.le-in'); if (inp) inp.closest('tr')?.classList.add('le-cur'); });
  body.addEventListener('focusout', (e) => { const inp = e.target.closest('.le-in'); if (inp) inp.closest('tr')?.classList.remove('le-cur'); });
  body.addEventListener('keydown', (e) => {
    const inp = e.target.closest('.le-in'); if (!inp) return;
    if (e.key === 'ArrowDown' || (e.key === 'Enter' && !e.shiftKey)) { e.preventDefault(); move(inp, 1); }
    else if (e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey)) { e.preventDefault(); move(inp, -1); }
    else if (e.key === 'Escape') { e.preventDefault(); setVal(inp, orig(inp)); inp.select(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); leSave(); }
  });
  // הדבקה מאקסל: כמה שורות / עמודות → מתפזר מהתא הזה למטה ולצד
  body.addEventListener('paste', (e) => {
    const inp = e.target.closest('.le-in'); if (!inp) return;
    const txt = e.clipboardData?.getData('text/plain') || '';
    if (!/[\t\n]/.test(txt.replace(/\r?\n$/, ''))) return;
    e.preventDefault();
    const lines = txt.replace(/\r/g, '').replace(/\n$/, '').split('\n');
    const r0 = rowIdx(inp); const c0 = Number(inp.dataset.c);
    lines.forEach((line, i) => line.split('\t').forEach((v, j) => { const n = at(r0 + i, c0 + j); if (n) setVal(n, v.trim()); }));
  });
}
async function leSave() {
  if (!ED?.vals.size) return;
  const sv = $('#le-save'); if (sv) { sv.disabled = true; sv.textContent = t('leSaving'); }
  const by = new Map();
  const get = (id) => { const k = String(id); if (!by.has(k)) by.set(k, { id: k, contact: {}, phones: {} }); return by.get(k); };
  ED.vals.forEach((v, kf) => {
    const i = kf.indexOf('|'); const key = kf.slice(0, i); const [kind, f] = kf.slice(i + 1).split(':');
    get(key)[kind === 'c' ? 'contact' : 'phones'][f] = String(v).trim();
  });
  // מי שגר אצלו — מקבל את הכתובת החדשה (כמו בטופס הרגיל)
  [...by.values()].forEach((o) => {
    const ks = Object.keys(o.contact).filter((k) => ADDR_FIELDS.includes(k));
    const c = contactOf(o.id);
    if (ks.length && c) guestsOf(c).forEach((g) => { const go = get(g.contact_id); ks.forEach((k) => { go.contact[k] = o.contact[k]; }); });
  });
  try {
    const n = await saveCellEdits([...by.values()]);
    ED.vals.clear();
    ui.toast(t('leSaved', { n }));
    renderBuilder();
    return true;
  } catch (err) {
    ui.toast(ui.friendlyError(err), 'error');
    if (sv) { sv.disabled = false; sv.textContent = t('leSave'); }
    return false;
  }
}
/** אפשר לצאת? אם יש שינויים שלא נשמרו — חלון "לא שמרת" (לשמור / לא לשמור / להישאר) ואז next() */
export function listsCanLeave(next = () => {}) {
  if (!listsDirty()) { ED = null; return true; }
  const n = ED.vals.size;
  const d = dialog(`<h3>${h(t('leLeaveTitle'))}</h3><p>${h(t('leLeaveText', { n }))}</p>
    <div class="actions"><button type="button" class="btn primary" data-a="save">${h(t('leLeaveSave'))}</button><button type="button" class="btn danger" data-a="drop">${h(t('leLeaveDrop'))}</button>
    <span class="spacer"></span><button type="button" class="btn" data-a="stay">${h(t('leLeaveStay'))}</button></div>`);
  d.querySelectorAll('[data-a]').forEach((b) => {
    b.onclick = async () => {
      const a = b.dataset.a;
      if (a === 'stay') { d.close(); return; }
      if (a === 'save') { b.disabled = true; b.textContent = t('leSaving'); if (!(await leSave())) { d.close(); return; } }
      ED = null; d.close(); next();
    };
  });
  return false;
}

function exportTab(kind, rows, ch) {
  const name = current.name || 'list';
  const mem = current.cr.meta.mem || {};
  if (kind === 'names') downloadXlsx(name, [t('colNameHe'), t('L2parent'), t('enName'), t('area')], rows.map((r) => [nm(r.c), parentLine(r.key), [isWidow(r.c) ? r.c.wife_name_en : r.c.first_name_en, r.c.last_name_en].filter(Boolean).join(' '), r.c.area || '']), { sheet: name });
  if (kind === 'phones') downloadXlsx(name, [t('colNameHe'), ...PHONE_KEYS.map(([, l]) => t(l))], ch.phones.rows.map((r) => [nm(r.c), ...PHONE_KEYS.map(([k]) => phonesOfRow(r)[k] || '')]), { sheet: name });
  if (kind === 'email') downloadXlsx(name, [t('colNameHe'), 'Email 1', 'Email 2'], ch.email.rows.map((r) => [nm(r.c), phonesOfRow(r).email_1 || '', phonesOfRow(r).email_2 || '']), { sheet: name });
  if (kind === 'mail') downloadXlsx(name, [t('mailingName'), 'c/o', t('address'), 'City', 'State', 'ZIP'], mailRecipients(ch.mail, mem.mailMode || 'one').map((x) => [mailingName(x) || nm(x), careOf(x), x.address || '', x.city || '', x.state || '', x.zip || '']), { sheet: name });
  if (kind === 'details') {
    const cols = detailCols(); const sel = (mem.cols || ['name_he', 'mailing', 'address', 'city', 'zip', 'mobile']).map((k) => cols.find(([x]) => x === k)).filter(Boolean);
    downloadXlsx(name, sel.map(([, l]) => l), rows.map((r) => sel.map(([, , fn]) => fn(r))), { sheet: name });
  }
}

// ---------- PDF: פריער פרעגן וועלכע פרטים ----------
const PDF_DEFAULT = { names: ['name_he', 'parent', 'name_en', 'area'], phones: ['name_he', 'mobile', 'home_phone', 'wife_mobile'], mail: ['mailing', 'address', 'city', 'state', 'zip'], email: ['name_he', 'email', 'email2'] };
function pdfDialog(tab, rows, ch) {
  const mem = current.cr.meta.mem || {};
  const cols = detailCols();
  const sel = mem[`pdf_${tab}`] || PDF_DEFAULT[tab] || mem.cols || ['name_he', 'mailing', 'address', 'city', 'zip', 'mobile'];
  const dlg = dialog(`<h2>PDF · ${h(t(`L2tab${tab[0].toUpperCase()}${tab.slice(1)}`))}</h2><p class="hint-line">${h(t('L2pdfWhich'))}</p>
    <div class="tags lb-chips">${cols.map(([k, l]) => `<button type="button" class="chip toggle${sel.includes(k) ? ' on' : ''}" data-v="${k}">${h(l)}</button>`).join('')}</div>
    ${tab === 'phones' ? `<label class="check"><input type="checkbox" id="l2-pdf-check" checked> ${h(t('L2pdfCheckCol'))}</label>` : ''}
    <div class="actions"><span class="spacer"></span><button type="button" class="btn" data-close>${h(t('cancel'))}</button><button type="button" class="btn primary" id="l2-pdf-go">PDF</button></div>`);
  dlg.querySelector('.lb-chips').onclick = (e) => { const c = e.target.closest('.chip'); if (c) c.classList.toggle('on'); };
  $('#l2-pdf-go', dlg).onclick = () => {
    const keys = $$('.lb-chips .chip.on', dlg).map((b) => b.dataset.v);
    if (!keys.length) return;
    const check = $('#l2-pdf-check', dlg)?.checked;
    const list = tab === 'mail' ? mailRecipients(ch.mail, mem.mailMode || 'one').map((c) => ({ c, key: String(c.contact_id) }))
      : tab === 'phones' ? ch.phones.rows : tab === 'email' ? ch.email.rows : rows;
    const use = keys.map((k) => cols.find(([x]) => x === k)).filter(Boolean);
    current.cr.meta.mem = { ...mem, [`pdf_${tab}`]: keys };
    dlg.close();
    printTable(current.name, use, list, check);
    if (canEdit(listById(current.list_id))) persist().catch(() => {});
  };
}
function printTable(title, cols, list, checkCol) {
  const w = window.open('', '_blank');
  if (!w) { ui.toast(t('L2popup'), 'error'); return; }
  const ltr = ['mailing', 'name_en', 'address', 'city', 'state', 'zip', 'mobile', 'home_phone', 'wife_mobile', 'other_phone', 'email', 'email2'];
  // 8.5×11: ביז 6 שפאלטן — געשטעלט, מער — געלייגט. יעדער מענטש = איין שורה; ווען ס'איז צו ברייט, ווערט די שריפט קלענער.
  const land = cols.length + (checkCol ? 2 : 0) > 6;
  w.document.write(`<!doctype html><html dir="rtl"><head><meta charset="utf-8"><title>${h(title)}</title>
    <style>@page{size:letter ${land ? 'landscape' : 'portrait'};margin:0.4in}
    body{font-family:Heebo,Arial,sans-serif;margin:0;font-size:11px}h1{font-size:16px;margin:0 0 2px}p{color:#666;margin:0 0 8px;font-size:10px}
    table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:2px 5px;text-align:start;white-space:nowrap}
    th{background:#f3efe2}tr{page-break-inside:avoid}thead{display:table-header-group}.ltr{direction:ltr;text-align:left}td.note{width:30%}</style></head>
    <body><h1>${h(title)}</h1><p>${h(todayIso())} · ${list.length}</p><table id="t"><thead><tr><th>#</th>${cols.map(([, l]) => `<th>${h(l)}</th>`).join('')}${checkCol ? `<th>✓</th><th>${h(t('L2notes'))}</th>` : ''}</tr></thead>
    <tbody>${list.map((r, i) => `<tr><td>${i + 1}</td>${cols.map(([k, , fn]) => `<td${ltr.includes(k) ? ' class="ltr"' : ''}>${h(fn(r) ?? '')}</td>`).join('')}${checkCol ? '<td style="width:22px"></td><td class="note"></td>' : ''}</tr>`).join('')}</tbody></table>
    <script>
      // די ברייט פונעם בלאט אין פיקסלען (96 פאר א אינטש), מינוס די ראנדן
      const W = ${land ? 10.2 : 7.7} * 96; const tb = document.getElementById('t'); let fs = 11;
      tb.style.width = 'auto';
      while (tb.offsetWidth > W && fs > 6) { fs -= 0.5; document.body.style.fontSize = fs + 'px'; }
      tb.style.width = '';
      window.onload = () => window.print();
    <\/script></body></html>`);
  w.document.close();
}

// ---------- שפייכלערן ----------
/** רשימת משפחה: המשפחה יכולה לשנות את הרשימה (קישור העריכה) בזמן שהיא פתוחה כאן — ממזגים את מה שהם שינו */
async function mergeFamRemote() {
  if (current.cr.meta.kind !== 'family' || !current.list_id || !current.base) return;
  const ids = (await readColumn('SavedLists', 'A')).map(String);
  const row = ids.indexOf(String(current.list_id)) + 1;
  if (row < 2) return;
  let fresh; try { fresh = JSON.parse(await readCell(`SavedLists!C${row}`) || '{}'); } catch { return; }
  const base = current.base;
  ['add', 'remove', 'ext'].forEach((k) => {
    const idOf = (x) => String(k === 'ext' ? x.key : x.id);
    const b = new Set((base[k] || []).map(idOf)); const f = new Map((fresh[k] || []).map((x) => [idOf(x), x]));
    const cur = current.cr[k] || [];
    f.forEach((x, id) => { if (!b.has(id) && !cur.some((y) => idOf(y) === id)) cur.push(x); }); // נוסף שם
    current.cr[k] = cur.filter((y) => !(b.has(idOf(y)) && !f.has(idOf(y)))); // נמחק שם
    if (k === 'ext') current.cr.ext = current.cr.ext.map((y) => (f.has(idOf(y)) && JSON.stringify((base.ext || []).find((z) => idOf(z) === idOf(y))) === JSON.stringify(y) ? f.get(idOf(y)) : y)); // עודכן שם
  });
}
async function persist(extra = {}) {
  if (!current.list_id && !extra.forceCreate) return; // נאך נישט געשפייכלערט — נאר אין זכרון
  try { await mergeFamRemote(); } catch { /* */ }
  const l = listById(current.list_id) || {};
  const id = await saveSavedList({
    ...l, list_id: current.list_id || '', name: current.name, criteria: JSON.stringify(current.cr), columns: '',
    scope: current.scope || '', visibility: current.visibility || 'private',
  });
  await loadAll();
  current.list_id = id;
  current.base = JSON.parse(JSON.stringify({ add: current.cr.add, remove: current.cr.remove, ext: current.cr.ext }));
  if (current.cr.meta.kind === 'family') publishFamPage(listById(id)).catch((err) => ui.toast(`הדף הציבורי לא עודכן: ${ui.friendlyError(err)}`, 'error'));
}
async function memSet(k, v) {
  current.cr.meta.mem = { ...(current.cr.meta.mem || {}), [k]: v };
  renderBuilder();
  if (canEdit(listById(current.list_id))) { try { await persist(); } catch (err) { ui.toast(ui.friendlyError(err), 'error'); } }
}

function wireBuilder(main, rows, ch, P) {
  const edit = canEdit(current.list_id ? listById(current.list_id) : null);
  // דער קליק-האנדלער פון דער איבערזיכט (main.onclick) בלייבט הענגען אויפן זעלבן main — אויסמעקן,
  // אנדערש עפנט א קליק אויף א נאמען אין דער רשימה אויך "א נייע רשימה" (הגדרות) און מען פליט ארויס פון דער רשימה
  main.onclick = null;
  $('#lb-back', main).onclick = openOverview;
  $('#le-toggle', main)?.addEventListener('click', () => {
    if (!ED) { ED = { lid: current.list_id || '', vals: new Map() }; renderBuilder(); return; }
    if (listsCanLeave(() => renderBuilder())) renderBuilder();
  });
  $('#le-save', main)?.addEventListener('click', () => leSave());
  $$('[data-ltab]', main).forEach((b) => { b.onclick = () => { current.tab = b.dataset.ltab; renderBuilder(); }; });
  $('#l2-settings', main)?.addEventListener('click', () => openSettings());
  $('#l2-askedit', main)?.addEventListener('click', () => askAccess(listById(current.list_id), 'edit'));
  $('#l2-bar', main).onclick = () => openProblems(P);
  const addBtn = $('#l2-add', main);
  if (addBtn) {
    const menu = $('.l2-addmenu', main);
    addBtn.onclick = (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; };
    menu.onclick = (e) => { const b = e.target.closest('[data-add]'); if (!b) return; menu.hidden = true; openAdd(b.dataset.add); };
    document.addEventListener('click', () => { menu.hidden = true; }, { once: true });
  }
  const body = $('#l2-body', main);
  body.addEventListener('click', async (e) => {
    const rm = e.target.closest('[data-rm]');
    if (rm) { e.stopPropagation(); await removeFlow(rm.dataset.rm); return; }
    const rs = e.target.closest('[data-restore]');
    if (rs) { current.cr.remove = current.cr.remove.filter((x) => String(x.id) !== rs.dataset.restore); await saveAndRender(); return; }
    const mk = e.target.closest('[data-mk]');
    if (mk) { e.stopPropagation(); makeContact(mk.dataset.mk); return; }
    const pl = e.target.closest('[data-publink]');
    if (pl) { navigator.clipboard?.writeText(pl.dataset.publink).then(() => ui.toast('הקישור הועתק'), () => ui.toast(pl.dataset.publink)); return; }
    const x = e.target.closest('[data-x]');
    if (x) { exportTab(x.dataset.x, rows, ch); return; }
    const pdf = e.target.closest('[data-pdf]');
    if (pdf) { pdfDialog(pdf.dataset.pdf, rows, ch); return; }
    const col = e.target.closest('[data-col]');
    if (col) {
      const sel = new Set(current.cr.meta.mem?.cols || ['name_he', 'mailing', 'address', 'city', 'zip', 'mobile']);
      if (sel.has(col.dataset.col)) sel.delete(col.dataset.col); else sel.add(col.dataset.col);
      memSet('cols', [...sel]);
      return;
    }
    if (e.target.closest('#l2-mm')) { await openMM(); return; }
    if (e.target.closest('#l2-extall')) { await bulkExt(); return; }
    if (e.target.closest('#l2-mail')) {
      const mem = current.cr.meta.mem || {};
      const list = ch.email.rows.map((r) => r.c);
      const extra = mem.email2 ? ch.email.rows.filter((r) => emailOk(phonesOfRow(r).email_2)).map((r) => ({ ...r.c, _phones: { email_1: phonesOfRow(r).email_2 } })) : [];
      openCompose({ contacts: [...list, ...extra], title: current.name });
      return;
    }
    const open = e.target.closest('[data-open]');
    if (open && !String(open.dataset.open).startsWith('x:')) { if (ED) leWatchCard(open.dataset.open); ui.openCard(open.dataset.open); }
  });
  body.addEventListener('change', (e) => {
    const m = e.target.closest('[data-mem]');
    if (m) memSet(m.dataset.mem, m.type === 'checkbox' ? m.checked : m.value);
  });
  void edit;
}
async function saveAndRender() {
  renderBuilder();
  try { await persist(); renderBuilder(); } catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
}
async function openMM() {
  if (!current.list_id) return;
  const { openMailMergeWith } = await import('./mailmerge.js');
  openMailMergeWith(`saved:${current.list_id}`);
}

// ---------- א פענצטער ----------
function dialog(html, wide = false) {
  let dlg = $('#l2-dialog');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'l2-dialog';
    dlg.className = 'sheet';
    document.body.append(dlg);
    dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-close]')) dlg.close(); });
  }
  dlg.classList.toggle('wide', wide);
  dlg.innerHTML = `<button type="button" class="x-close" data-close aria-label="Close">✕</button>${html}`;
  if (!dlg.open) dlg.showModal();
  return dlg;
}
/** "צו אייביג / פאר [מספר] [טאג/חודש/יאר]" → { until } אדער null */
function durationHtml() {
  return `<div class="l2-dur"><label class="check"><input type="radio" name="dur" value="perm" checked> ${h(t('L2perm'))}</label>
    <label class="check"><input type="radio" name="dur" value="for"> ${h(t('L2for'))}</label>
    <input type="number" name="durn" min="1" value="1" class="l2-durn"> <select name="duru"><option value="d">${h(t('L2day'))}</option><option value="m">${h(t('L2month'))}</option><option value="y" selected>${h(t('L2year'))}</option></select></div>`;
}
function readDuration(root) {
  if ($('[name=dur]:checked', root).value === 'perm') return '';
  const n = Math.max(1, Number($('[name=durn]', root).value) || 1);
  const d = new Date(`${todayIso()}T12:00:00`);
  const u = $('[name=duru]', root).value;
  if (u === 'd') d.setDate(d.getDate() + n); else if (u === 'm') d.setMonth(d.getMonth() + n); else d.setFullYear(d.getFullYear() + n);
  return d.toISOString().slice(0, 10);
}

async function removeFlow(key) {
  const r = (current.rows || []).find((x) => x.key === key);
  const dlg = dialog(`<h2>✕ ${h(t('L2removeQ', { name: r ? nm(r.c) : key }))}</h2>${durationHtml()}
    <div class="actions"><span class="spacer"></span><button type="button" class="btn" data-close>${h(t('cancel'))}</button><button type="button" class="btn primary" id="l2-rm-ok">${h(t('L2removeBtn'))}</button></div>`);
  $('#l2-rm-ok', dlg).onclick = async () => {
    const until = readDuration(dlg);
    const cr = current.cr;
    if (key.startsWith('x:') && !key.startsWith('x:@') && !until) cr.ext = cr.ext.filter((x) => `x:${x.key}` !== key);
    else {
      cr.add = cr.add.filter((x) => String(x.id) !== key);
      cr.remove = [...cr.remove.filter((x) => String(x.id) !== key), { id: key, ...(until ? { until } : {}) }];
    }
    dlg.close();
    await saveAndRender();
  };
}

// ---------- צולייגן מענטשן ----------
const normPhone = (v) => digits(v).slice(-10);
function findMatch(x) {
  const ph = normPhone(x.phone); const em = String(x.email || '').toLowerCase().trim();
  if (ph.length >= 7) {
    const hit = state.contacts.filter((c) => { const p = ui.phonesOf(c); return ['mobile', 'home_phone', 'wife_mobile', 'other_phone'].some((k) => normPhone(p[k]) === ph); });
    if (hit.length === 1) return { sure: hit[0] };
    if (hit.length > 1) return { maybe: hit };
  }
  if (em) {
    const hit = state.contacts.filter((c) => { const p = ui.phonesOf(c); return [p.email_1, p.email_2].some((e) => String(e || '').toLowerCase().trim() === em); });
    if (hit.length === 1) return { sure: hit[0] };
    if (hit.length > 1) return { maybe: hit };
  }
  const last = String(x.last_en || x.last_he || '').toLowerCase().trim();
  const first = String(x.first_en || x.first_he || '').toLowerCase().trim();
  if (last) {
    const hit = state.contacts.filter((c) => [c.last_name_en, c.last_name_he].some((v) => String(v || '').toLowerCase().trim() === last)
      && (!first || [c.first_name_en, c.first_name_he].some((v) => String(v || '').toLowerCase().trim() === first)));
    const addr = String(x.address || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const withAddr = addr ? hit.filter((c) => String(c.address || '').toLowerCase().replace(/[^a-z0-9]/g, '') === addr) : [];
    if (withAddr.length) return { maybe: withAddr };
    if (hit.length && hit.length <= 5) return { maybe: hit };
  }
  return {};
}
function parseLines(text) {
  return String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line) => {
    const parts = line.split(/\t|,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((s) => s.replace(/^"|"$/g, '').trim());
    const x = {};
    parts.forEach((p) => {
      if (!p) return;
      if (/@/.test(p)) x.email = p;
      else if (digits(p).length >= 7 && /^[\d\s()+.-]+$/.test(p)) x.phone = p;
      else if (/\d/.test(p) && !x.address) x.address = p;
      else if (/[֐-׿]/.test(p)) { const w = p.split(/\s+/); x.last_he = w.pop(); x.first_he = w.join(' '); }
      else if (!x.last_en) { const w = p.split(/\s+/); x.last_en = w.pop(); x.first_en = w.join(' '); }
      else if (!x.city) x.city = p;
    });
    return x;
  });
}
function openAdd(kind) {
  if (kind === 'one') {
    const dlg = dialog(`<h2>👤 ${h(t('L2addOne'))}</h2>
      <input id="l2-one" list="dl-l2" placeholder="${h(t('lbAddPh'))}" autocomplete="off"><datalist id="dl-l2">${state.contacts.map((x) => `<option value="${h(ui.pickerLabel(x))}">`).join('')}</datalist>
      ${durationHtml()}
      <div class="actions"><span class="spacer"></span><button type="button" class="btn" data-close>${h(t('cancel'))}</button><button type="button" class="btn primary" id="l2-one-ok">${h(t('lbAddBtn'))}</button></div>`);
    $('#l2-one', dlg).focus();
    $('#l2-one-ok', dlg).onclick = async () => {
      const val = $('#l2-one', dlg).value.trim();
      const m = val.match(/\(#(\d+)\)/);
      if (!m || !contactOf(m[1])) {
        // לא מהמאגר → שורה "רק ברשימה" (אחר כך: "יצירת איש קשר")
        const x = val && parseLines(val)[0];
        if (!x || !(x.last_he || x.last_en)) { ui.toast(t('pickValid'), 'error'); return; }
        const until = readDuration(dlg);
        current.cr.ext.push({ key: Math.random().toString(36).slice(2, 9), ...x, ...(until ? { until } : {}) });
        dlg.close();
        await saveAndRender();
        ui.toast('נוסף לרשימה (לא מהמאגר) — אפשר ללחוץ "יצירת איש קשר" לידו');
        return;
      }
      const until = readDuration(dlg);
      addIds([m[1]], until);
      dlg.close();
      await saveAndRender();
    };
    return;
  }
  if (kind === 'event') {
    const evs = faceEvents();
    const on = new Set((current.cr.events || []).map(String));
    const dlg = dialog(`<h2>📸 ${h(t('L2addEvent'))}</h2><p class="hint-line">${h(t('L2addEventHint'))}</p>
      ${evs.length ? `<div class="l2-lists">${evs.map((e) => `<div><label class="check"><input type="checkbox" data-ie="${h(e.event_id)}"${on.has(String(e.event_id)) ? ' checked' : ''}> 📸 ${h(e.name)} <span class="muted small">(${eventParticipants(e).length})</span></label></div>`).join('')}</div>` : `<p class="muted small">${h(t('fcNoEvents'))}</p>`}
      <div class="actions"><span class="spacer"></span><button type="button" class="btn" data-close>${h(t('cancel'))}</button><button type="button" class="btn primary" id="l2-ae-ok">${h(t('L2addAll'))}</button></div>`);
    $('#l2-ae-ok', dlg).onclick = async () => {
      current.cr.events = $$('[data-ie]:checked', dlg).map((x) => x.dataset.ie);
      dlg.close();
      await saveAndRender();
    };
    return;
  }
  if (kind === 'list') {
    const dlg = dialog(`<h2>📋 ${h(t('L2addList'))}</h2><p class="hint-line">${h(t('L2addListHint'))}</p>${listPick(current.cr.lists, true)}
      <div class="actions"><span class="spacer"></span><button type="button" class="btn" data-close>${h(t('cancel'))}</button><button type="button" class="btn primary" id="l2-al-ok">${h(t('L2addAll'))}</button></div>`);
    $('#l2-al-ok', dlg).onclick = async () => {
      current.cr.lists = $$('[data-il]:checked', dlg).map((x) => ({ id: x.dataset.il, ex: $(`[data-ilex="${x.dataset.il}"]`, dlg)?.checked !== false }));
      dlg.close();
      await saveAndRender();
    };
    return;
  }
  const isX = kind === 'excel';
  const dlg = dialog(`<h2>${isX ? '📄' : '📋'} ${h(t(isX ? 'L2addExcel' : 'L2addPaste'))}</h2>
    ${isX ? `<ol class="l2-steps"><li>${h(t('L2xStep1'))} <button type="button" class="btn small-btn" id="l2-tpl">⬇ ${h(t('L2xTemplate'))}</button></li>
        <li>${h(t('L2xStep2'))}</li><li>${h(t('L2xStep3'))} <input type="file" id="l2-file" accept=".xlsx,.csv,.txt"></li></ol>`
    : `<ol class="l2-steps"><li>${h(t('L2pStep1'))}</li><li>${h(t('L2pStep2'))}</li></ol>
       <pre class="l2-example" dir="ltr">Moshe Klein, 1520 50th St, Brooklyn, (718) 555-0100, moshe@mail.com
מו"ה יעקב כהן, (718) 555-0101</pre>`}
    <textarea id="l2-paste" rows="${isX ? 4 : 8}" dir="auto"${isX ? ' hidden' : ''} placeholder="${h(t('L2pastePh'))}"></textarea>
    <p class="muted small" id="l2-loaded"></p>
    ${durationHtml()}
    <div class="actions"><span class="spacer"></span><button type="button" class="btn" data-close>${h(t('cancel'))}</button><button type="button" class="btn primary" id="l2-match">${h(t('L2matchBtn'))}</button></div>`, true);
  let table = null;
  $('#l2-tpl', dlg)?.addEventListener('click', () => downloadXlsx(t('L2xTemplateName'), XL_HEAD.map(([, l]) => l), [['משה', 'קליין', 'Moshe', 'Klein', '1520 50th St', 'Brooklyn', 'NY', '11219', '(718) 555-0100', 'moshe@mail.com']], { sheet: 'list' }));
  $('#l2-file', dlg)?.addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const { readXlsx } = await import('./import.js');
      const rows = /\.xlsx$/i.test(f.name) ? await readXlsx(f) : (await f.text()).split(/\r?\n/).map((l) => l.split(/\t|,/));
      table = rows.filter((r) => r.some((v) => String(v ?? '').trim()));
      $('#l2-loaded', dlg).textContent = t('L2xLoaded', { n: Math.max(0, table.length - 1) });
    } catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
  });
  $('#l2-match', dlg).onclick = () => {
    const items = isX ? fromTable(table || []) : parseLines($('#l2-paste', dlg).value);
    if (!items.length) { ui.toast(t('L2nothing'), 'error'); return; }
    matchScreen(items, readDuration(dlg));
  };
}
// דער מוסטער פאר Excel: די קעפלעך → פעלדער
const XL_HEAD = [['first_he', 'ערשטער נאמען (אידיש)'], ['last_he', 'פאמיליע (אידיש)'], ['first_en', 'First name'], ['last_en', 'Last name'], ['address', 'Address'], ['city', 'City'], ['state', 'State'], ['zip', 'ZIP'], ['phone', 'Phone'], ['email', 'Email']];
function fromTable(rows) {
  if (!rows.length) return [];
  const head = rows[0].map((v) => String(v ?? '').trim().toLowerCase());
  const map = XL_HEAD.map(([k, l]) => [k, head.findIndex((x) => x === l.toLowerCase() || x === k)]);
  if (map.filter(([, i]) => i >= 0).length >= 2) {
    return rows.slice(1).map((r) => Object.fromEntries(map.filter(([, i]) => i >= 0).map(([k, i]) => [k, String(r[i] ?? '').trim()])))
      .filter((x) => Object.values(x).some(Boolean));
  }
  return parseLines(rows.map((r) => r.join('\t')).join('\n')); // נישט לויטן מוסטער — מ'פרובירט צו פארשטיין
}
function addIds(ids, until) {
  const cr = current.cr;
  ids.forEach((id) => {
    const k = String(id);
    cr.remove = cr.remove.filter((x) => String(x.id) !== k);
    cr.add = [...cr.add.filter((x) => String(x.id) !== k), { id: k, ...(until ? { until } : {}) }];
  });
}
function matchScreen(items, until) {
  const res = items.map((x) => ({ x, ...findMatch(x) }));
  const sure = res.filter((r) => r.sure); const maybe = res.filter((r) => !r.sure && r.maybe); const none = res.filter((r) => !r.sure && !r.maybe);
  const label = (x) => [[x.first_he, x.last_he].filter(Boolean).join(' '), [x.first_en, x.last_en].filter(Boolean).join(' '), x.address, x.phone, x.email].filter(Boolean).join(' · ');
  const dlg = dialog(`<h2>${h(t('L2matchTitle', { n: items.length }))}</h2>
    <h3>✅ ${h(t('L2found', { n: sure.length }))}</h3><p class="muted small">${sure.map((r) => h(nm(r.sure))).join(' · ')}</p>
    ${maybe.length ? `<h3>🟡 ${h(t('L2maybe', { n: maybe.length }))}</h3>${maybe.map((r, i) => `<div class="l2-mrow"><span dir="auto">${h(label(r.x))}</span> →
      <select data-mb="${i}"><option value="">${h(t('L2notHim'))}</option>${r.maybe.map((c) => `<option value="${h(c.contact_id)}">${h(ui.pickerLabel(c))}</option>`).join('')}</select></div>`).join('')}` : ''}
    ${none.length ? `<h3>⚪ ${h(t('L2notFound', { n: none.length }))}</h3><p class="hint-line">${h(t('L2extHint'))}</p><p class="muted small" dir="auto">${none.map((r) => h(label(r.x))).join('<br>')}</p>` : ''}
    <div class="actions"><span class="spacer"></span><button type="button" class="btn" data-close>${h(t('cancel'))}</button><button type="button" class="btn primary" id="l2-m-ok">${h(t('L2addAll'))}</button></div>`, true);
  $('#l2-m-ok', dlg).onclick = async () => {
    const ids = sure.map((r) => r.sure.contact_id);
    const ext = [...none];
    maybe.forEach((r, i) => { const v = $(`[data-mb="${i}"]`, dlg).value; if (v) ids.push(v); else ext.push(r); });
    addIds(ids, until);
    ext.forEach((r) => current.cr.ext.push({ key: Math.random().toString(36).slice(2, 9), ...r.x, ...(until ? { until } : {}) }));
    dlg.close();
    await saveAndRender();
    ui.toast(t('L2addedN', { n: ids.length, e: ext.length }));
  };
}
/** א דרויסנדיגע שורה → א נייער קאנטאקט (דער טופס מיט די פרטים); נאכן שפייכלערן ווערט די שורה א קאנטאקט */
function makeContact(key) {
  const x = current.cr.ext.find((e) => `x:${e.key}` === key);
  if (!x) return;
  current.pendingExt = { key: x.key, since: Date.now() };
  ui.openForm?.({ first_name_he: x.first_he || '', last_name_he: x.last_he || '', first_name_en: x.first_en || '', last_name_en: x.last_en || '', address: x.address || '', city: x.city || '', state: x.state || '', zip: x.zip || '' });
}
/** נאך א שפייכלערן פון א נייעם קאנטאקט: ער איז געמאכט געווארן פון א דרויסנדיגער שורה → די שורה ווערט ער */
export async function linkPendingExt(newId) {
  if (!current?.pendingExt || !newId) return false;
  const x = current.cr.ext.find((e) => e.key === current.pendingExt.key);
  current.pendingExt = null;
  if (!x) return false;
  current.cr.ext = current.cr.ext.filter((e) => e.key !== x.key);
  addIds([newId], x.until || '');
  try { await persist(); } catch { /* */ }
  return true;
}

// ---------- רשות ----------
async function askAccess(l, mode) {
  if (!l) return;
  const { submitRequest } = await import('./requests.js');
  await submitRequest('list_access', { list_id: String(l.list_id), who: state.email, mode }, `${mode === 'edit' ? '✎' : '👁'} ${t(mode === 'edit' ? 'L2reqEdit' : 'L2reqView', { name: l.name })}`);
}
/** ווען מ'באשטעטיגט א בקשה (פון requests.js) */
export async function grantListAccess(p) {
  const l = listById(p.list_id);
  if (!l) throw new Error(t('rqGone'));
  const { cr } = parseSaved(l);
  const k = p.mode === 'edit' ? 'editors' : 'viewers';
  cr.meta[k] = [...new Set([...(cr.meta[k] || []), String(p.who).toLowerCase()])];
  await saveSavedList({ ...l, criteria: JSON.stringify(cr) });
}

/** די דרויסנדיגע שורות פון א רשימה → נייע קאנטאקטן (נאר א מנהל, אדער מיט זיין באשטעטיגונג) */
export async function extToContacts(listId) {
  const l = listById(listId);
  if (!l) throw new Error(t('rqGone'));
  const { cr } = parseSaved(l);
  const ext = cr.ext.filter(live);
  if (!ext.length) return 0;
  const items = ext.map((x) => ({
    contact: { first_name_he: x.first_he || '', last_name_he: x.last_he || '', first_name_en: x.first_en || '', last_name_en: x.last_en || x.name || '', address: x.address || '', city: x.city || '', state: x.state || '', zip: x.zip || '', country: 'USA', is_alive: true },
    phones: { mobile: x.phone || '', email_1: x.email || '' },
  }));
  let ids = [];
  if (state.isOwner) { const { first } = await importContacts(items); ids = items.map((_, i) => first + i); }
  else for (const it of items) ids.push(await saveContact(it.contact, it.phones));
  cr.ext = cr.ext.filter((x) => !ext.includes(x));
  ext.forEach((x, i) => { cr.add.push({ id: String(ids[i]), ...(x.until ? { until: x.until } : {}) }); });
  await saveSavedList({ ...l, criteria: JSON.stringify(cr) });
  return ids.length;
}
export async function deleteListById(listId) {
  const l = listById(listId);
  if (l) await deleteSavedList(l);
}
async function bulkExt() {
  const n = current.cr.ext.filter(live).length;
  if (!n || !current.list_id) return;
  if (!state.isAdmin) {
    const { submitRequest } = await import('./requests.js');
    await submitRequest('list_ext', { list_id: String(current.list_id) }, t('L2reqExt', { n, name: current.name }));
    return;
  }
  if (!confirm(t('L2extAllQ', { n }))) return;
  try { await extToContacts(current.list_id); await loadAll(); current.cr = parseSaved(listById(current.list_id)).cr; renderBuilder(); ui.toast(t('L2extDone', { n })); }
  catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
}

// ---------- ⚙ הגדרות ----------
function tagPick(sel, prefix) {
  const keys = new Set(sel.keys || []);
  // שלב 1 (ביהמ"ד / כולל...) = נאר א קעפל צו עפענען; פון שלב 2 און ווייטער — ☑
  const node = (path, depth) => {
    const key = pathKey(path); const kids = tagChildren(path); const name = tagName(path[path.length - 1]);
    const open = depth === 0 ? [...keys].some((k) => k.startsWith(`${key}>`)) : [...keys].some((k) => k.startsWith(`${key}>`));
    const tog = kids.length ? `<button type="button" class="l2-tog" data-tog title="${h(t('L2openClose'))}">${open ? '▼' : '◀'}</button>` : '<span class="l2-tog-sp"></span>';
    const label = depth === 0
      ? `<button type="button" class="l2-tnroot" data-tog>${h(name)}</button>`
      : `<label class="check"><input type="checkbox" data-${prefix}k="${h(key)}"${keys.has(key) ? ' checked' : ''}> ${h(name)}</label>`;
    const per = depth > 0 && sel.st === 'per' && keys.has(key) ? `<select data-${prefix}per="${h(key)}">${[['a', 'L2stA'], ['f', 'L2stF'], ['both', 'L2stBoth']].map(([v, l]) => `<option value="${v}"${(sel.per[key] || 'a') === v ? ' selected' : ''}>${h(t(l))}</option>`).join('')}</select>` : '';
    return `<li class="l2-tn"><div class="l2-tnrow">${tog}${label}${per}</div>
      ${kids.length ? `<ul class="l2-tkids"${open ? '' : ' hidden'}>${kids.map((k) => node([...path, k.id], depth + 1)).join('')}</ul>` : ''}</li>`;
  };
  const grp = (g, title) => { const rs = tagRoots().filter((r) => r.group === g); return rs.length ? `<div class="tg-sel-g tg-g${g === 'old' ? 'old' : g}"><b>${h(title)}</b><ul class="l2-tree">${rs.map((r) => node([r.id], 0)).join('')}</ul></div>` : ''; };
  // מצב: שני כפתורים (פעיל / לשעבר — אחד או שניהם) + "מצב שונה לכל תגית"
  const per = sel.st === 'per'; const aOn = sel.st === 'a' || sel.st === 'both'; const fOn = sel.st === 'f' || sel.st === 'both';
  return `<div class="l2-st"><b>${h(t('L2status'))}</b>
      ${per ? '' : `<label class="l2-btn"><input type="checkbox" name="${prefix}sta"${aOn ? ' checked' : ''}> ${h(L3(['פעיל', 'פעיל', 'Active']))}</label>
      <label class="l2-btn"><input type="checkbox" name="${prefix}stf"${fOn ? ' checked' : ''}> ${h(L3(['לשעבר', 'לשעבר', 'Former']))}</label>`}
      <label class="check"><input type="checkbox" name="${prefix}stper"${per ? ' checked' : ''}> ${h(L3(['אנדער מצב פאר יעדע תגית', 'מצב שונה לכל תגית', 'Different status per tag']))}</label></div>
    ${sel.st === 'per' && keys.size ? `<div class="l2-per">${[...keys].map((key) => `<div><span>${h(t2KeyLabel(key))}</span> <select data-${prefix}per="${h(key)}">${[['a', 'L2stA'], ['f', 'L2stF'], ['both', 'L2stBoth']].map(([v, l]) => `<option value="${v}"${(sel.per[key] || 'a') === v ? ' selected' : ''}>${h(t(l))}</option>`).join('')}</select></div>`).join('')}</div>` : ''}
    ${t2PickHtml([...keys], `data-${prefix}k`, { parents: true })}`;
}
function readTagPick(root, prefix, prev) {
  const keys = $$(`[data-${prefix}k]:checked`, root).map((x) => x.getAttribute(`data-${prefix}k`));
  const q = (n) => $(`[name=${prefix}${n}]`, root);
  let st = prev.st;
  if (q('stper')) {
    if (q('stper').checked) st = 'per';
    else if (q('sta') && q('stf')) st = q('sta').checked && q('stf').checked ? 'both' : q('stf').checked ? 'f' : 'a';
    else st = prev.st === 'per' ? 'a' : prev.st; // יצא עכשיו מ"לכל תגית"
  }
  const per = {};
  $$(`[data-${prefix}per]`, root).forEach((s) => { per[s.getAttribute(`data-${prefix}per`)] = s.value; });
  keys.forEach((k) => { if (!per[k]) per[k] = prev.per?.[k] || 'a'; });
  return { keys, st, per };
}
const allAreas = () => [...(state.lists.area || []), NO_AREA];
const areaLabel = (a) => (a === NO_AREA ? t('noArea') : a);
function areaPick(sel, prefix) {
  // "ללא אזור" — רק ברשימה ישנה שכבר בחרה בו (לכל כרטיס יש היום אזור)
  return `<div class="tags lb-chips" data-area="${prefix}">${allAreas().filter((a) => a !== NO_AREA || sel.includes(a)).map((a) => `<button type="button" class="chip toggle${sel.includes(a) ? ' on' : ''}" data-v="${h(a)}">${h(areaLabel(a))}</button>`).join('')}</div>
    ${prefix === 'x' ? `<button type="button" class="linkish" data-allbut="${prefix}">${h(t('L2allBut'))}</button>` : ''}`;
}
/** ברשימה רגילה: "לפי משפחה" = בוחרים רשימות משפחות שמורות (עד 4, כל אחת בצבע) */
function famListPick(list, prefix) {
  const fams = state.savedLists.filter((l) => String(l.list_id || '').trim() && isFamilyList(l) && canSee(l));
  const chosen = (list || []).filter((f) => f.list).map((f) => String(f.list));
  const legacy = (list || []).filter((f) => !f.list && f.id);
  const color = (id) => { const i = chosen.indexOf(String(id)); return i >= 0 && i < 4 ? `<i class="l2-fam" style="background:${FAM_COLORS[i]}"></i>` : ''; };
  return `${fams.length ? `<div class="l2-lists">${fams.map((l) => `<div><label class="check"><input type="checkbox" data-${prefix}fl="${h(l.list_id)}"${chosen.includes(String(l.list_id)) ? ' checked' : ''}> ${color(l.list_id)}👨‍👩‍👦 ${h(l.name)} <span class="muted small">(${evaluate(parseSaved(l).cr).length})</span></label></div>`).join('')}</div>
    <p class="muted small">עד 4 משפחות. משפחה חדשה בונים ב"רשימות מוכנות" ← "👨‍👩‍👦 רשימות משפחות".</p>`
    : '<p class="muted small">עוד אין רשימות משפחות. בונים אותן ב"רשימות מוכנות" ← "👨‍👩‍👦 רשימות משפחות".</p>'}
    ${legacy.map((f, j) => { const c = contactOf(f.id); return `<label class="check muted small"><input type="checkbox" data-${prefix}flegacy="${h(JSON.stringify(f))}" checked> (הגדרה ישנה) ${h(c ? nm(c) : `#${f.id}`)} — ${(f.rel || []).map((r) => t(`L2rel_${r}`)).join(', ')}</label>`; }).join('')}`;
}
function readFamList(root, prefix) {
  const lists = $$(`[data-${prefix}fl]:checked`, root).map((x) => ({ list: x.getAttribute(`data-${prefix}fl`) }));
  const legacy = $$(`[data-${prefix}flegacy]:checked`, root).map((x) => { try { return JSON.parse(x.getAttribute(`data-${prefix}flegacy`)); } catch { return null; } }).filter(Boolean);
  return [...lists, ...legacy].slice(0, 4);
}
function famPick(list, prefix) {
  if (current?.cr?.meta?.kind !== 'family') return famListPick(list, prefix);
  // שורות: כמה שיש + אחת ריקה (עד 10), ולפחות 4
  const nRows = Math.min(FAM_MAX, Math.max(4, (list || []).length + 1));
  const rows = [...Array(nRows).keys()].map((i) => {
    const f = list[i] || { id: '', rel: ['self', 'sons', 'sil'] };
    const c = f.id ? contactOf(f.id) : null;
    return `<div class="l2-fam-row" data-fi="${i}"><i class="l2-fam" style="background:${FAM_COLORS[i]}"></i>
      <input data-${prefix}fam="${i}" list="dl-l2f" value="${c ? h(ui.pickerLabel(c)) : ''}" placeholder="${h(t('L2center', { n: i + 1 }))}" autocomplete="off">
      <div class="l2-rels">${FAM_RELS.map((r) => `<label class="check"><input type="checkbox" data-${prefix}rel="${i}|${r}"${(f.rel || []).includes(r) ? ' checked' : ''}> ${h(t(`L2rel_${r}`))}</label>`).join('')}</div></div>`;
  }).join('');
  return `${rows}<datalist id="dl-l2f">${state.contacts.map((x) => `<option value="${h(ui.pickerLabel(x))}">`).join('')}</datalist>`;
}
function readFam(root, prefix) {
  if (current?.cr?.meta?.kind !== 'family') return readFamList(root, prefix);
  return [...Array(FAM_MAX).keys()].map((i) => {
    const m = String($(`[data-${prefix}fam="${i}"]`, root)?.value || '').match(/\(#(\d+)\)/);
    if (!m) return null;
    return { id: m[1], rel: $$(`[data-${prefix}rel^="${i}|"]:checked`, root).map((x) => x.getAttribute(`data-${prefix}rel`).split('|')[1]) };
  }).filter(Boolean);
}
function donPick(q, prefix) {
  const camps = allCampaigns(); const series = [...new Set(camps.map((c) => c.series).filter(Boolean))];
  const orgs = [...new Set(['umbrella_org', ...ORG_TYPES].flatMap((k) => state.lists[k] || []).filter(Boolean))];
  const vals = q.target === 'org' ? orgs : q.target === 'series' ? series : q.target === 'campaign' ? camps.map((c) => c.name) : [];
  return `<div class="l2-don" data-don="${prefix}">
    <label>${h(t('L2donFor'))} <select data-dk="target"><option value="">${h(t('L2any'))}</option>${[['org', 'L2dOrg'], ['series', 'L2dSeries'], ['campaign', 'L2dCampaign']].map(([v, l]) => `<option value="${v}"${q.target === v ? ' selected' : ''}>${h(t(l))}</option>`).join('')}</select></label>
    ${q.target ? `<select data-dk="value"><option value="">${h(t('L2any'))}</option>${vals.map((v) => `<option${v === q.value ? ' selected' : ''}>${h(v)}</option>`).join('')}</select>` : ''}
    <label>${h(t('L2when'))} <select data-dk="time">${[['all', 'L2allYears'], ['back', 'L2back'], ['year', 'L2year1']].map(([v, l]) => `<option value="${v}"${q.time === v ? ' selected' : ''}>${h(t(l))}</option>`).join('')}</select></label>
    ${q.time === 'back' ? `<input type="number" min="1" data-dk="n" value="${h(q.n || 1)}" class="l2-durn"> <select data-dk="unit"><option value="m"${q.unit === 'm' ? ' selected' : ''}>${h(t('L2month'))}</option><option value="y"${q.unit !== 'm' ? ' selected' : ''}>${h(t('L2year'))}</option></select>` : ''}
    ${q.time === 'year' ? `<input type="number" data-dk="year" value="${h(q.year || new Date().getFullYear())}" class="l2-year">` : ''}
    <label>${h(t('L2sum'))} <select data-dk="sum"><option value="total"${q.sum !== 'one' ? ' selected' : ''}>${h(t('L2sumTotal'))}</option><option value="one"${q.sum === 'one' ? ' selected' : ''}>${h(t('L2sumOne'))}</option></select></label>
    <label>${h(t('L2min'))} <input type="number" min="0" data-dk="min" value="${h(q.min)}" class="l2-durn"></label>
    <label>${h(t('L2max'))} <input type="number" min="0" data-dk="max" value="${h(q.max)}" class="l2-durn"></label></div>`;
}
function readDon(root, prefix) {
  const box = $(`[data-don="${prefix}"]`, root);
  if (!box) return null;
  const q = DON();
  $$('[data-dk]', box).forEach((x) => { q[x.dataset.dk] = x.value; });
  return q;
}
function listPick(sel, withEx) {
  const opts = state.savedLists.filter((l) => String(l.list_id || '').trim() && String(l.list_id) !== String(current.list_id) && canSee(l));
  if (!opts.length) return `<p class="muted small">${h(t('noSavedLists'))}</p>`;
  const on = new Map((sel || []).map((x) => [String(x.id ?? x), x]));
  return `<div class="l2-lists">${opts.map((l) => `<div><label class="check"><input type="checkbox" data-${withEx ? 'il' : 'xl'}="${h(l.list_id)}"${on.has(String(l.list_id)) ? ' checked' : ''}> 📋 ${h(l.name)}</label>
    ${withEx ? `<label class="check muted small"><input type="checkbox" data-ilex="${h(l.list_id)}"${on.get(String(l.list_id))?.ex === false ? '' : ' checked'}> ${h(t('L2exApplies'))}</label>` : ''}</div>`).join('')}</div>`;
}
const BASES = [['tags', '🏷', 'L2bTags'], ['area', '📍', 'L2bArea'], ['family', '👪', 'L2bFamily'], ['donation', '💰', 'L2bDonation'], ['all', '🏛', ['כלל מוסדות אונגוואר', 'כלל מוסדות אונגוואר', 'All Ungvar institutions']]];
const baseLabel = (l) => (Array.isArray(l) ? L3(l) : t(l));

// ➕ עוד הגדרות: שורות נוספות ב"מי נכלל" (רק מי שגם / ועוד מי ש) וב"חוץ מ" (וגם חוץ מ)
const MORE_LBL = {
  and: ['נאר ווער עס איז אויך', 'רק מי שגם', 'Only those who are also'],
  or: ['און נאך ווער עס איז', 'ועוד מי ש', 'And also whoever is'],
  x: ['און אויך חוץ פון', 'וגם חוץ מ', 'And also except'],
};
const MORE_TYPES = [['tags', '🏷', 'L2bTags'], ['area', '📍', 'L2bArea'], ['family', '👪', 'L2bFamily'], ['donation', '💰', 'L2bDonation']];
function moreBody(r, pre) {
  if (r.base === 'area') return areaPick(r.areas, pre);
  if (r.base === 'family') return famPick(r.family, pre);
  if (r.base === 'donation') return donPick(r.donation, pre);
  return tagPick(r.tags, pre);
}
function moreRowsHtml(rows, kind) {
  return rows.map((r, i) => {
    const pre = `${kind === 'x' ? 'y' : 'r'}${i}`;
    return `<div class="l2-more" data-mk="${kind}" data-mi="${i}" data-mpre="${pre}">
      <div class="l2-more-head"><b class="l2-more-lbl">${h(L3(MORE_LBL[kind === 'x' ? 'x' : r.mode]))}…</b>
        <span class="l2-row l2-btns">${MORE_TYPES.map(([k, ic, l]) => `<label class="l2-btn"><input type="radio" name="${pre}type" value="${k}" data-mtype${r.base === k ? ' checked' : ''}> ${ic} ${h(t(l))}</label>`).join('')}</span>
        <button type="button" class="btn small-btn" data-mdel title="${h(L3(['אראפנעמען', 'הסר', 'Remove']))}">✕</button></div>
      <div class="l2-basebox l2-more-body">${moreBody(r, pre)}</div></div>`;
  }).join('');
}

function openSettings() {
  const cr = current.cr; const ex = cr.except;
  const moreI = (cr.more || []).map((r) => normRow(r, 'a'));
  const moreX = (ex.more || []).map((r) => normRow(r, 'both'));
  const fam = cr.meta.kind === 'family';
  const pub = cr.meta.pub || {};
  const own = isOwner({ created_by: current.created_by }) || state.isAdmin;
  const scopeOpts = [['', t('L2allOrgs')], ...ORG_TYPES.flatMap((k) => (state.lists[k] || []).map((v) => [`${k}|${v}`, v]))];
  const XPARTS = () => [['tags', '🏷', 'L2bTags', () => tagPick(ex.tags, 'x')], ['area', '📍', 'L2bArea', () => areaPick(ex.areas, 'x')], ['family', '👪', 'L2bFamily', () => famPick(ex.family, 'x')],
    ['donation', '💰', 'L2bDonation', () => donPick(ex.donation || DON(), 'x')], ['lists', '📋', 'L2fromLists', () => listPick(ex.lists.map((id) => ({ id })), false)]];
  const xParts = { tags: ex.tags.keys.length > 0, area: ex.areas.length > 0, family: ex.family.length > 0, donation: Boolean(ex.donation), lists: ex.lists.length > 0 };
  const dlg = dialog(`<h2>⚙ ${h(t('L2settings'))}</h2>
    <form id="l2-set" class="l2-set" novalidate>
    <fieldset><legend>${h(t('L2general'))}</legend>
      <label>${h(t('lbNamePh'))} *<input name="name" value="${h(current.name)}" required></label>
      <label>${h(t('L2note'))}<input name="note" value="${h(cr.meta.note || '')}"></label>
      <div class="l2-row"><label class="check"><input type="radio" name="vis" value="private"${current.visibility === 'private' ? ' checked' : ''}> 🔒 ${h(t('lbPrivate'))}</label>
        <label class="check"><input type="radio" name="vis" value="public"${current.visibility !== 'private' ? ' checked' : ''}> ${h(t('lbPublic'))}</label></div>
      <label>${h(t('L2belongs'))}<select name="scope">${scopeOpts.map(([v, l]) => `<option value="${h(v)}"${current.scope === v ? ' selected' : ''}>${h(l)}</option>`).join('')}</select></label>
      <label>${h(t('L2purpose'))}<select name="firstTab">${TABS.map((k) => `<option value="${k}"${(cr.meta.firstTab || 'names') === k ? ' selected' : ''}>${h(t(`L2tab${k[0].toUpperCase()}${k.slice(1)}`))}</option>`).join('')}</select></label>
      ${own && current.list_id ? `<div class="l2-access">${['editors', 'viewers'].map((k) => `<p><b>${h(t(`L2${k}`))}:</b> ${(cr.meta[k] || []).map((e) => `<span class="chip">${h(displayName(e))} <button type="button" class="linkish" data-revoke="${k}|${h(e)}">✕</button></span>`).join(' ') || '—'}</p>`).join('')}</div>` : ''}
    </fieldset>
    ${fam ? `<fieldset><legend>👪 ראשי המשפחה (עד 10) ואילו קרובים לכלול</legend>
      <input type="radio" name="base" value="family" checked hidden>
      ${famPick(cr.family, 'i')}
      <p class="muted small">אחרי השמירה אפשר להוסיף ידנית אנשים (גם כאלה שלא במאגר) בכפתור "＋ הוספת אנשים", ולהוריד מי שלא שייך ב-✕.</p>
    </fieldset>
    <fieldset><legend>🏷 תיוג אוטומטי</legend>
      <label>כל מי שברשימה מקבל את התגית<select name="autoTag"><option value="">— בלי —</option>${tagOptions(cr.meta.autoTag || '')}</select></label>
      <p class="muted small">התגית מופיעה בכרטיס כל עוד האדם ברשימה, ויורדת ממנו כשהוא יוצא. מי שעדיין לא במאגר יקבל אותה אחרי "יצירת איש קשר".</p>
    </fieldset>
    <fieldset><legend>🌐 דף ציבורי</legend>
      <label>כותרת משנה בראש הדף (לא חובה) <input name="famTitle" value="${h(cr.meta.famTitle || '')}" placeholder='למשל: צאצאי בעל הבאר דוד זצ"ל'></label>
      <label>כתובת הקישור <span class="l2-pubrow"><bdi dir="ltr" class="muted">${h(PUB_BASE)}</bdi><input name="slug" dir="ltr" value="${h(pub.slug || '')}" placeholder="klein"></span></label>
      <div class="l2-publink"><label class="check"><input type="checkbox" name="pubOn"${pub.on ? ' checked' : ''}> 👁 קישור לצפייה בלבד — פעיל</label>
        <button type="button" class="btn small-btn" data-copylink="view">📋 העתקה</button></div>
      <div class="l2-publink"><label class="check"><input type="checkbox" name="editOn"${pub.edit?.on ? ' checked' : ''}> ✏ קישור לעריכה — פעיל</label>
        <button type="button" class="btn small-btn" data-copylink="edit">📋 העתקה</button>
        <button type="button" class="btn small-btn" id="l2-newkey" title="הקישור הישן יפסיק לעבוד">🔁 קישור עריכה חדש</button></div>
      <p class="muted small" id="l2-editurl"><bdi dir="ltr">${h(editSlugOf(pub) ? PUB_BASE + editSlugOf(pub) : '')}</bdi></p>
      <p class="muted small">⚠ מה שמשנים בקישור העריכה נכנס מיד למאגר, בלי אישור (אפשר לבטל ב"📜 שינויים מהמשפחה"). כבוי = מי שנכנס בקישור הזה לא רואה כלום.</p>
    </fieldset>` : `<fieldset><legend>✚ ${h(t('L2whoIn'))}</legend>
      <div class="l2-row l2-btns">${BASES.map(([k, ic, l]) => `<label class="l2-btn l2-base"><input type="radio" name="base" value="${k}"${cr.base === k ? ' checked' : ''}> ${ic} ${h(baseLabel(l))}</label>`).join('')}</div>
      <div class="l2-basebox" data-for="tags"${cr.base === 'tags' ? '' : ' hidden'}>${tagPick(cr.tags, 'i')}</div>
      <div class="l2-basebox" data-for="area"${cr.base === 'area' ? '' : ' hidden'}>${areaPick(cr.areas, 'i')}</div>
      <div class="l2-basebox" data-for="family"${cr.base === 'family' ? '' : ' hidden'}>${famPick(cr.family, 'i')}</div>
      <div class="l2-basebox" data-for="donation"${cr.base === 'donation' ? '' : ' hidden'}>${donPick(cr.donation, 'i')}</div>
      <div class="l2-more-list" data-mlist="i">${moreRowsHtml(moreI, 'i')}</div>
      <div class="l2-row l2-more-add"><button type="button" class="btn small-btn" data-madd="and">➕ ${h(L3(MORE_LBL.and))}…</button>
        <button type="button" class="btn small-btn" data-madd="or">➕ ${h(L3(MORE_LBL.or))}…</button></div>
    </fieldset>
    <details class="l2-listsbox"${(cr.lists || []).length ? ' open' : ''}><summary><b>📋 ${h(L3(['צולייגן נאך פארטיגע רשימות צו די רשימה', 'הוסף עוד רשימות מוכנות לרשימה הזאת', 'Add more ready lists to this list']))}</b>
      <span class="muted small">${h(L3(['(ווערט נישט באאיינפלוסט פון די תגיות)', '(לא יושפע מהתגיות המוגדרות)', '(not affected by the tags above)']))}</span>${(cr.lists || []).length ? ` <span class="count-pill">${cr.lists.length}</span>` : ''}</summary>
      ${listPick(cr.lists, true)}</details>`}
    ${fam ? '' : `<fieldset><legend>⊖ ${h(t('L2except'))}</legend>
      <div class="l2-row l2-btns">${XPARTS()
        .map(([k, ic, l]) => `<label class="l2-btn"><input type="checkbox" data-xon="${k}"${xParts[k] ? ' checked' : ''}> ${ic} ${h(t(l))}</label>`).join('')}</div>
      ${XPARTS().map(([k, , , fn]) => `<div class="l2-basebox l2-xpart" data-xp="${k}"${xParts[k] ? '' : ' hidden'}><div class="l2-xbody">${fn()}</div></div>`).join('')}
      <div class="l2-more-list" data-mlist="x">${moreRowsHtml(moreX, 'x')}</div>
      <div class="l2-row l2-more-add"><button type="button" class="btn small-btn" data-madd="x">➕ ${h(L3(MORE_LBL.x))}…</button></div>
    </fieldset>`}
    <fieldset><legend>${h(t('L2filters'))}</legend>
      <div class="tags lb-chips" data-marital>${(state.lists.marital_status || []).map((m) => `<button type="button" class="chip toggle${cr.marital.includes(m) ? ' on' : ''}" data-v="${h(m)}">${h(m)}</button>`).join('')}</div>
      <div class="l2-row l2-btns l2-has"><b>${h(L3(['נאר ווער עס האט:', 'רק מי שיש לו:', 'Only those with:']))}</b>${[['mob', '📱', ['סעל', 'נייד', 'Cell']], ['mail', '✉', ['אימעיל', 'מייל', 'Email']], ['addr', '🏠', ['אדרעס', 'כתובת', 'Address']]]
        .map(([k, ic, l]) => `<label class="l2-btn"><input type="checkbox" data-has="${k}"${(cr.has || []).includes(k) ? ' checked' : ''}> ${ic} ${h(L3(l))}</label>`).join('')}
        <span class="muted small">${h(L3(['ליידיג = אלע', 'בלי בחירה = כולם', 'none = all']))}</span></div>
      <label class="check"><input type="checkbox" name="dead"${cr.includeDeceased ? ' checked' : ''}> ${h(t('lbInclDeceased'))}</label>
      <label class="check"><input type="checkbox" name="inact"${cr.includeInactive ? ' checked' : ''}> ${h(t('inclInactive'))}</label>
      <label class="check"><input type="checkbox" name="nosend"${cr.includeNoSend ? ' checked' : ''}> 📭 ${h(t('L2inclNoSend'))}</label>
      <div class="l2-close"><b>${h(L3(['קירבה:', 'קירבה:', 'Closeness:']))}</b> ${[1, 2, 3, 4, 5].map((n) => `<label class="check"><input type="checkbox" data-close="${n}"${(cr.close || []).map(Number).includes(n) ? ' checked' : ''}> ${n} · ${h(L3([['אנ"ש', 'נאנט', 'קשר', 'ווייט', 'נישט אקטיוו'], ['אנ"ש', 'קרוב', 'קשר', 'רחוק', 'לא פעיל'], ['Anash', 'Close', 'Connected', 'Distant', 'Inactive']])[n - 1])}</label>`).join('')}
        <span class="muted small">${h(L3(['ליידיג = אלע', 'ריק = כולם', 'none = all']))}</span></div>
      <label class="check"><input type="checkbox" name="gen"${cr.gen ? ' checked' : ''}> ${h(L3(['נאר צווייטער און דריטער דור אין אונגוואר', 'רק דור שני ושלישי באונגוואר', 'Only 2nd/3rd generation in Ungvar']))}</label>
      <label class="check"><input type="checkbox" name="big"${cr.big ? ' checked' : ''}> ${h(L3(['נאר גרויסע נדבנים ($1,800+ אין 3 יאר)', 'רק תורמים גדולים ($1,800+ ב-3 שנים)', 'Only major donors ($1,800+ in 3 years)']))}</label>
    </fieldset>
    <div class="actions">${current.list_id && own ? `<button type="button" class="btn danger" id="l2-del">🗑 ${h(t('deleteBtn'))}</button>` : ''}
      ${current.list_id && !own ? `<button type="button" class="btn" id="l2-delreq">🗑 ${h(t('L2askDelete'))}</button>` : ''}
      <span class="spacer"></span><span class="muted small" id="l2-preview"></span>
      <button type="button" class="btn" data-close>${h(t('cancel'))}</button><button type="submit" class="btn primary">${h(t('saveBtn'))}</button></div>
    </form>`, true);
  const form = $('#l2-set', dlg);
  // השורות הנוספות: קוראים מהמסך (כדי לא לאבד בחירות כשמוסיפים / מוחקים / מחליפים סוג)
  const syncMore = (kind) => {
    const rows = kind === 'x' ? moreX : moreI;
    $$(`.l2-more[data-mk="${kind}"]`, form).forEach((el) => {
      const i = Number(el.dataset.mi); const pre = el.dataset.mpre; const r = rows[i];
      if (!r) return;
      const body = $('.l2-more-body', el);
      if (r.base === 'tags') r.tags = readTagPick(body, pre, r.tags);
      if (r.base === 'area') r.areas = $$(`[data-area="${pre}"] .chip.on`, body).map((b) => b.dataset.v);
      if (r.base === 'family') r.family = readFam(body, pre);
      if (r.base === 'donation') r.donation = readDon(body, pre) || DON();
    });
    return rows.map((r) => ({ ...r }));
  };
  const drawMore = (kind) => { const box = $(`[data-mlist="${kind}"]`, form); if (box) box.innerHTML = moreRowsHtml(kind === 'x' ? moreX : moreI, kind); };
  const read = () => {
    const base = $('[name=base]:checked', form)?.value || '';
    const on = (k) => Boolean($(`[data-xon="${k}"]`, form)?.checked);
    const famX = readFam(form, 'x');
    return normalize({
      ...cr, v: 2, base,
      tags: fam ? cr.tags : readTagPick($('[data-for=tags]', form), 'i', cr.tags),
      areas: $$('[data-area=i] .chip.on', form).map((b) => b.dataset.v),
      family: readFam(form, 'i'),
      donation: readDon(form, 'i') || DON(),
      lists: $$('[data-il]:checked', form).map((x) => ({ id: x.dataset.il, ex: $(`[data-ilex="${x.dataset.il}"]`, form)?.checked !== false })),
      more: fam ? [] : syncMore('i'),
      except: {
        more: fam ? [] : syncMore('x'),
        tags: on('tags') ? readTagPick($('[data-xp=tags]', form), 'x', ex.tags) : TAGSEL('both'),
        areas: on('area') ? $$('[data-area=x] .chip.on', form).map((b) => b.dataset.v) : [],
        family: on('family') ? famX : [],
        donation: on('donation') ? readDon(form, 'x') : null,
        lists: on('lists') ? $$('[data-xl]:checked', form).map((x) => x.dataset.xl) : [],
      },
      marital: $$('[data-marital] .chip.on', form).map((b) => b.dataset.v),
      includeDeceased: form.elements.dead.checked, includeInactive: form.elements.inact.checked, includeNoSend: form.elements.nosend.checked,
      has: $$('[data-has]:checked', form).map((x) => x.dataset.has),
      close: $$('[data-close]:checked', form).map((x) => Number(x.dataset.close)), gen: form.elements.gen.checked, big: form.elements.big.checked,
      meta: { ...cr.meta, note: form.elements.note.value.trim(), firstTab: form.elements.firstTab.value,
        ...(fam ? { pub: { slug: slugOf(form.elements.slug.value), on: form.elements.pubOn.checked, edit: { key: editKey, on: form.elements.editOn.checked } }, autoTag: form.elements.autoTag.value || '', famTitle: form.elements.famTitle.value.trim() } : {}) },
    });
  };
  const preview = () => { try { $('#l2-preview', dlg).textContent = t('lbCount', { n: evaluate(read()).length }); } catch { /* */ } };
  const rerenderPart = (sel, html) => { const box = $(sel, form); if (box) box.outerHTML = html; };
  form.addEventListener('change', (e) => {
    const mrow = e.target.closest('.l2-more');
    if (mrow) {
      const kind = mrow.dataset.mk; const rows = kind === 'x' ? moreX : moreI; const i = Number(mrow.dataset.mi); const pre = mrow.dataset.mpre;
      if (e.target.matches('[data-mtype]')) { syncMore(kind); rows[i].base = e.target.value; drawMore(kind); preview(); return; }
      if (rows[i]?.base === 'tags' && (e.target.name || e.target.matches(`[data-${pre}k]`))) {
        const body = $('.l2-more-body', mrow); const sel = readTagPick(body, pre, rows[i].tags);
        if (sel.st === 'per' || e.target.name) { body.innerHTML = tagPick(sel, pre); rows[i].tags = sel; }
      }
      if (e.target.matches('[data-dk]') && ['target', 'time'].includes(e.target.dataset.dk)) {
        const q = readDon(mrow, pre); if (e.target.dataset.dk === 'target') q.value = ''; rows[i].donation = q;
        const box = $(`[data-don="${pre}"]`, mrow); if (box) box.outerHTML = donPick(q, pre);
      }
      if (e.target.matches('[name$=sta], [name$=stf]') && !e.target.checked) {
        const other = $(`[name="${e.target.name.slice(0, -1)}${e.target.name.endsWith('a') ? 'f' : 'a'}"]`, form);
        if (other && !other.checked) other.checked = true;
      }
      preview();
      return;
    }
    if (e.target.name === 'base') $$('.l2-basebox[data-for]', form).forEach((b) => { b.hidden = b.dataset.for !== e.target.value; });
    if (e.target.matches('[data-xon]')) { const b = $(`[data-xp="${e.target.dataset.xon}"]`, form); if (b) b.hidden = !e.target.checked; }
    if (e.target.matches('[name$=sta], [name$=stf]') && !e.target.checked) { // לפחות אחד: מכבים את האחרון → השני נדלק
      const other = $(`[name="${e.target.name.slice(0, -1)}${e.target.name.endsWith('a') ? 'f' : 'a'}"]`, form);
      if (other && !other.checked) other.checked = true;
    }
    if (e.target.matches('[name^=ist], [name^=xst], [data-ik], [data-xk]')) {
      const which = e.target.matches('[name^=ist], [data-ik]') ? 'i' : 'x';
      const box = which === 'i' ? $('[data-for=tags]', form) : $('[data-xp=tags] .l2-xbody', form);
      const sel = readTagPick(box, which, which === 'i' ? cr.tags : ex.tags);
      if (sel.st === 'per' || e.target.name) { box.innerHTML = tagPick(sel, which); (which === 'i' ? cr : ex).tags = sel; }
    }
    if (e.target.matches('[data-dk]')) {
      const box = e.target.closest('[data-don]'); const pre = box.dataset.don;
      const q = readDon(form, pre);
      if (['target', 'time'].includes(e.target.dataset.dk)) { if (e.target.dataset.dk === 'target') q.value = ''; rerenderPart(`[data-don="${pre}"]`, donPick(q, pre)); }
    }
    if (e.target.matches('[data-xk], [data-xl], [data-xfam], [data-xrel]') || e.target.closest('.l2-xpart')) {
      const part = e.target.closest('.l2-xpart'); const cb = part && $(`[data-xon="${part.dataset.xp}"]`, form);
      if (cb && !e.target.matches('[data-xon]')) cb.checked = true;
    }
    preview();
  });
  form.addEventListener('click', (e) => {
    const madd = e.target.closest('[data-madd]');
    if (madd) {
      const kind = madd.dataset.madd === 'x' ? 'x' : 'i';
      syncMore(kind);
      (kind === 'x' ? moreX : moreI).push(normRow({ mode: madd.dataset.madd === 'or' ? 'or' : 'and', base: 'tags' }, kind === 'x' ? 'both' : 'a'));
      drawMore(kind); preview();
      return;
    }
    const mdel = e.target.closest('[data-mdel]');
    if (mdel) {
      const row = mdel.closest('.l2-more'); const kind = row.dataset.mk;
      syncMore(kind); (kind === 'x' ? moreX : moreI).splice(Number(row.dataset.mi), 1);
      drawMore(kind); preview();
      return;
    }
    const tg = e.target.closest('[data-tog]');
    if (tg) {
      const li = tg.closest('.l2-tn'); const ul = li && li.querySelector(':scope > .l2-tkids');
      if (ul) { ul.hidden = !ul.hidden; const b = li.querySelector(':scope > .l2-tnrow > .l2-tog'); if (b) b.textContent = ul.hidden ? '◀' : '▼'; }
      return;
    }
    const chip = e.target.closest('.lb-chips .chip');
    if (chip) { chip.classList.toggle('on'); const part = chip.closest('.l2-xpart'); if (part) $(`[data-xon="${part.dataset.xp}"]`, form).checked = true; preview(); return; }
    const ab = e.target.closest('[data-allbut]');
    if (ab) { $$(`[data-area="${ab.dataset.allbut}"] .chip`, form).forEach((c) => c.classList.add('on')); $('[data-xon=area]', form).checked = true; preview(); return; }
    const rv = e.target.closest('[data-revoke]');
    if (rv) { const [k, em] = rv.dataset.revoke.split('|'); cr.meta[k] = (cr.meta[k] || []).filter((x) => x !== em); rv.closest('.chip').remove(); }
  });
  let editKey = pub.edit?.key || '';
  const editUrl = () => { const sl = slugOf(form.elements.slug.value); return sl && editKey ? `${PUB_BASE}${sl}-${editKey}` : ''; };
  const showEditUrl = () => { const el = $('#l2-editurl', dlg); if (el) el.innerHTML = `<bdi dir="ltr">${h(editUrl())}</bdi>`; };
  if (fam) {
    form.elements.editOn.addEventListener('change', () => { if (form.elements.editOn.checked && !editKey) editKey = randKey(); showEditUrl(); });
    form.elements.slug.addEventListener('input', showEditUrl);
    $('#l2-newkey', dlg).addEventListener('click', () => { if (editKey && !confirm('לעשות קישור עריכה חדש? הקישור הישן יפסיק לעבוד (אחרי השמירה).')) return; editKey = randKey(); showEditUrl(); });
    $$('[data-copylink]', dlg).forEach((b) => b.addEventListener('click', () => {
      const sl = slugOf(form.elements.slug.value);
      if (!sl) { ui.toast('קודם כתבו כתובת לקישור', 'error'); form.elements.slug.focus(); return; }
      if (b.dataset.copylink === 'edit' && !editKey) editKey = randKey();
      showEditUrl();
      const url = b.dataset.copylink === 'edit' ? editUrl() : PUB_BASE + sl;
      navigator.clipboard?.writeText(url).then(() => ui.toast('הקישור הועתק'), () => ui.toast(url));
    }));
  }
  $('#l2-delreq', dlg)?.addEventListener('click', async () => {
    const { submitRequest } = await import('./requests.js');
    if (await submitRequest('list_delete', { list_id: String(current.list_id) }, t('L2reqDelete', { name: current.name }))) dlg.close();
  });
  $('#l2-del', dlg)?.addEventListener('click', async () => {
    if (!confirm(t('lbConfirmDelete', { name: current.name }))) return;
    try { await deleteSavedList(listById(current.list_id)); await loadAll(); dlg.close(); current = null; openOverview(); } catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = form.elements.name.value.trim();
    if (!name) { ui.toast(t('lbNameRequired'), 'error'); form.elements.name.focus(); return; }
    if (fam) {
      const sl = slugOf(form.elements.slug.value);
      const taken = sl && state.savedLists.some((l) => String(l.list_id) !== String(current.list_id) && isFamilyList(l) && slugOf(parseSaved(l).cr.meta.pub?.slug) === sl);
      if (taken) { ui.toast('הכתובת הזו כבר בשימוש אצל משפחה אחרת', 'error'); form.elements.slug.focus(); return; }
      if ((form.elements.pubOn.checked || form.elements.editOn.checked) && !sl) { ui.toast('כדי להפעיל קישור צריך כתובת', 'error'); form.elements.slug.focus(); return; }
      if (form.elements.editOn.checked && !editKey) editKey = randKey();
    }
    current.cr = read();
    current.name = name; current.visibility = $('[name=vis]:checked', form).value; current.scope = form.elements.scope.value;
    const btn = $('[type=submit]', form); btn.disabled = true;
    try {
      await persist({ forceCreate: true });
      dlg.close();
      ui.toast(t('lbSaved', { name }));
      current.tab = current.cr.meta.firstTab || current.tab;
      renderBuilder();
    } catch (err) { ui.toast(ui.friendlyError(err), 'error'); btn.disabled = false; }
  });
  preview();
}

// ---------- פראבלעמען ----------
function openProblems(P) {
  const edit = canEdit(current.list_id ? listById(current.list_id) : null);
  const card = (r) => (r?.c && !r.ext ? `<button type="button" class="linkish" data-open="${h(r.key)}">${h(nm(r.c))}</button>` : h(r?.c ? nm(r.c) : ''));
  const btn = (act, key, label) => (edit ? `<button type="button" class="btn small-btn" data-act="${act}" data-k="${h(key)}">${h(label)}</button>` : '');
  const body = (p) => {
    if (p.type === 'shared') return p.items.map((x) => `<div class="l2-prow">${card(x.a)} + ${card(x.b)} <span class="muted small">· ${h(x.what)}</span>
      <button type="button" class="btn small-btn" data-open="${h(x.a.key)}" data-tabopen="family">${h(t('L2addRel'))}</button>${btn('sep', x.pk, t('L2notRelated'))}</div>`).join('');
    if (p.type === 'dup') return p.items.map((x) => `<div class="l2-prow">${card(x.a)} ⇄ ${card(x.b)} ${btn('notdup', x.pk, t('L2notSame'))}</div>`).join('');
    if (p.type === 'soon') return p.items.map((x) => `<div class="l2-prow">${h(nm(x.c))} <span class="muted small">⏳ ${h(x.until)}</span> ${btn('extend', x.key, t('L2extend'))}</div>`).join('');
    if (p.type === 'ext') return p.items.map((r) => `<div class="l2-prow">${h(nm(r.c))} ${r.guest ? `<span class="muted small">📸 ${h(t('fcGuestMark'))}</span>` : btn('mk', r.key, `＋ ${t('L2makeContact')}`)}</div>`).join('');
    if (p.type === 'dead') return p.items.map((r) => `<div class="l2-prow">${card(r)} ${btn('rm', r.key, t('L2removeBtn'))}</div>`).join('');
    return `<div class="l2-prow">${p.items.slice(0, 200).map((r) => card(r)).join(' · ')}</div>`;
  };
  const dlg = dialog(`<h2>${h(t('L2probsTitle'))}</h2>
    ${P.length ? P.map((p) => `<details class="l2-pgroup sev${p.sev}"${p.sev >= 2 ? ' open' : ''}><summary>${h(t(`L2p_${p.type}`))} <span class="count-pill">${p.items.length}</span></summary>${body(p)}</details>`).join('') : `<p>✓ ${h(t('L2allOk'))}</p>`}
    <div class="actions"><span class="spacer"></span><button type="button" class="btn primary" data-close>${h(t('close'))}</button></div>`, true);
  dlg.onclick = async (e) => {
    const o = e.target.closest('[data-open]');
    if (o && !String(o.dataset.open).startsWith('x:')) { dlg.close(); ui.openCard(o.dataset.open, o.dataset.tabopen || null); return; }
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const k = a.dataset.k; const meta = current.cr.meta;
    if (a.dataset.act === 'sep') { const [x, y] = k.split('~'); try { await markSeparate(x, y); } catch (err) { ui.toast(ui.friendlyError(err), 'error'); return; } }
    if (a.dataset.act === 'notdup') meta.notDup = [...new Set([...(meta.notDup || []), k])];
    if (a.dataset.act === 'extend') {
      const n = prompt(t('L2extendQ'), '1');
      if (!n) return;
      const until = new Date(`${todayIso()}T12:00:00`); until.setFullYear(until.getFullYear() + Math.max(1, Number(n) || 1));
      const u = until.toISOString().slice(0, 10);
      ['add', 'remove'].forEach((f) => { current.cr[f] = current.cr[f].map((x) => (String(x.id) === k ? { ...x, until: u } : x)); });
      current.cr.ext = current.cr.ext.map((x) => (`x:${x.key}` === k ? { ...x, until: u } : x));
    }
    if (a.dataset.act === 'mk') { dlg.close(); makeContact(k); return; }
    if (a.dataset.act === 'rm') { dlg.close(); removeFlow(k); return; }
    a.closest('.l2-prow')?.remove();
    await saveAndRender();
  };
}

// ---------- איבערבליק ----------
function renderOverview(main) {
  const famMode = ovMode === 'family';
  const all = savedInScope({ all: true });
  const lists = all.filter((l) => isFamilyList(l) === famMode);
  const nFam = all.filter(isFamilyList).length;
  const myReqs = (state.requests || []).filter((r) => ['list_access', 'list_delete'].includes(r.type) && (r.status || 'pending') === 'pending')
    .filter((r) => { try { const l = listById(JSON.parse(r.payload).list_id); return l && isOwner(l) && !state.isAdmin; } catch { return false; } });
  main.innerHTML = `
    <div class="camp-page-head">
      ${famMode ? `<div><h2>👨‍👩‍👦 רשימות משפחות</h2><p class="muted">כל משפחה: ראשי משפחה וקרובים לפי הקשרים בכרטיסים, ועוד אנשים שמוסיפים ידנית. ברשימות רגילות בוחרים אותה ב"לפי משפחה". לכל משפחה אפשר להגדיר קישור לדף ציבורי.</p></div>
      <span class="spacer"></span>
      <button type="button" class="btn primary" id="lo-newfam">+ משפחה חדשה</button>
      <button type="button" class="btn" id="lo-alllinks" title="פותח קישור צפייה וקישור עריכה לכל משפחה שעוד אין לה, ומציג את כל הקישורים">🌐 קישורים לכל המשפחות</button>
      <button type="button" class="btn" id="lo-tolists">← ${h(t('allLists'))}</button>`
    : `<div><h2>${t('savedLists')}</h2><p class="muted">${h(t('L2listsHint'))}</p></div>
      <span class="spacer"></span>
      <button type="button" class="btn primary" id="lo-new">${t('newList')}</button>
      <button type="button" class="btn" id="lo-fam">👨‍👩‍👦 רשימות משפחות${nFam ? ` (${nFam})` : ''}</button>`}
    </div>
    ${myReqs.length ? `<div class="l2-reqs"><h3>✋ ${h(t('L2reqsMine'))}</h3>${myReqs.map((r) => `<div class="l2-prow" data-rq="${h(r.request_id)}"><b>${h(r.summary)}</b> · ${h(displayName(r.requested_by))}
      <button type="button" class="btn small-btn primary" data-rqok="approved">✓</button><button type="button" class="btn small-btn danger" data-rqok="declined">✕</button></div>`).join('')}</div>` : ''}
    ${lists.length ? `<table class="series-table lo-table">
      <thead><tr><th>${t('lbNamePh')}</th><th>${t('lbCountCol')}</th><th>${t('lbUpdated')}</th><th></th></tr></thead>
      <tbody>${lists.map((l) => {
        const see = canSee(l); const { cr } = parseSaved(l);
        return `<tr data-open="${h(l.list_id)}"${see ? '' : ' class="l2-locked"'}><td><b>${l.visibility === 'private' ? '🔒 ' : ''}${famMode ? '👨‍👩‍👦 ' : ''}${h(l.name)}</b>${cr.meta.note ? `<div class="muted small">${h(cr.meta.note)}</div>` : ''}${famMode && cr.meta.pub?.slug ? `<div class="muted small">🌐 <bdi dir="ltr">${h(PUB_BASE + cr.meta.pub.slug)}</bdi>${cr.meta.pub.on ? '' : ' · כבוי'}</div>` : ''}</td>
          <td class="num">${see ? evaluate(cr).length : '—'}</td>
          <td class="muted small"><bdi dir="ltr">${h(l.updated_at || '')}</bdi> · ${h(displayName(l.created_by))}</td>
          <td class="lo-btns">${see ? `<button type="button" class="btn small-btn" data-copy="${h(l.list_id)}">${t('lbDuplicate')}</button>` : `<button type="button" class="btn small-btn" data-ask="${h(l.list_id)}">✋ ${h(t('L2askView'))}</button>`}</td></tr>`;
      }).join('')}</tbody></table>` : `<p class="empty">${famMode ? 'עוד אין רשימות משפחות. לחצו "+ משפחה חדשה".' : t('noSavedLists')}</p>`}`;
  $('#lo-new', main)?.addEventListener('click', () => openBuilder());
  $('#lo-fam', main)?.addEventListener('click', () => openOverview('family'));
  $('#lo-tolists', main)?.addEventListener('click', () => openOverview('lists'));
  $('#lo-alllinks', main)?.addEventListener('click', openAllFamLinks);
  $('#lo-newfam', main)?.addEventListener('click', () => openBuilder(null, { name: '', criteria: { v: 2, base: 'family', family: [], meta: { kind: 'family', firstTab: 'names' } } }));
  main.onclick = async (e) => {
    const ok = e.target.closest('[data-rqok]');
    if (ok) {
      const r = state.requests.find((x) => String(x.request_id) === ok.closest('[data-rq]').dataset.rq);
      const { decideRequest } = await import('./requests.js');
      try { await decideRequest(r, ok.dataset.rqok); await loadAll(); renderOverview(main); } catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
      return;
    }
    const ask = e.target.closest('[data-ask]');
    if (ask) { e.stopPropagation(); askAccess(listById(ask.dataset.ask), 'view'); return; }
    const cp = e.target.closest('[data-copy]');
    if (cp) {
      e.stopPropagation();
      const l = listById(cp.dataset.copy);
      const { cr } = parseSaved(l);
      openBuilder(null, { name: `${l.name} (${t('copyWord')})`, criteria: { ...cr, meta: { ...cr.meta, editors: [], viewers: [], pub: undefined } } });
      return;
    }
    const row = e.target.closest('[data-open]');
    if (row) openBuilder(listById(row.dataset.open));
  };
}

/** קאנטאקטן → Excel (פון דער רשימה אויפן בלאט). */
export function exportContacts(name, contacts) {
  const cols = detailCols().filter(([k]) => !['don_total', 'tags', 'id'].includes(k));
  downloadXlsx(name, cols.map(([, l]) => l), contacts.map((c) => cols.map(([, , fn]) => fn({ c, key: String(c.contact_id) }))), { sheet: name });
}
void nowStamp; void saveRecord;

// ---------- לשונית "רשימות" אין כרטיס: אין וועלכע רשימות איז ער, און צולייגן / ארויסנעמען ----------
// די זעלבע רעכטן ווי אויף דער רשימה אליין (canSee / canEdit)
const BASE_LBL = { tags: 'clBaseTags', area: 'clBaseArea', family: 'clBaseFamily', donation: 'clBaseDonation', wedding: 'weddingList' };
function cardMemberships(c) {
  const id = String(c.contact_id);
  return state.savedLists.filter((l) => String(l.list_id || '').trim() && canSee(l)).map((l) => {
    const { cr } = parseSaved(l);
    let row = null;
    try { row = evaluate(cr).find((r) => r.key === id) || null; } catch { row = null; }
    return row ? { l, cr, row } : null;
  }).filter(Boolean).sort((a, b) => String(a.l.name).localeCompare(String(b.l.name), 'he'));
}
export const cardListsCount = (c) => cardMemberships(c).length + eventsOfContact(c.contact_id).length;
export function cardListsHtml(c) {
  const mem = cardMemberships(c);
  const why = (m) => {
    if (m.row.manual) return `✋ ${t('clManual')}${m.row.until ? ` · ⏳ ${t('clUntil')} ${m.row.until}` : ''}`;
    if (m.row.from) return `↪ ${t('clVia', { name: listById(m.row.from)?.name || '' })}`;
    if (m.row.ev) return `📸 ${t('clViaEvent', { name: (state.faceEvents || []).find((e) => String(e.event_id) === m.row.ev)?.name || '' })}`;
    if (m.cr.base === 'all') return L3(['כלל מוסדות אונגוואר', 'כלל מוסדות אונגוואר', 'All Ungvar institutions']);
    return BASE_LBL[m.cr.base] ? t(BASE_LBL[m.cr.base]) : '';
  };
  return `<section class="card-lists">
    <div class="cl-top"><button type="button" class="btn primary small-btn" id="cl-add">➕ ${h(t('clAdd'))}</button></div>
    <h3>📋 ${h(t('clIn'))} <span class="muted small">(${mem.length})</span></h3>
    ${mem.length ? `<div class="cl-list">${mem.map((m) => `<div class="cl-row" data-lid="${h(m.l.list_id)}">
        <span class="cl-name">${m.l.visibility === 'private' ? '🔒 ' : ''}<b>${h(m.l.name)}</b><span class="muted small"> · ${h(why(m))}</span></span>
        <span class="spacer"></span>
        <button type="button" class="linkish" data-cl-open="${h(m.l.list_id)}">${h(t('clOpen'))}</button>
        ${canEdit(m.l) ? `<button type="button" class="linkish cl-rm" data-cl-rm="${h(m.l.list_id)}">✕ ${h(t('clRemove'))}</button>` : ''}
      </div>`).join('')}</div>` : `<p class="muted">${h(t('clNone'))}</p>`}
    <h3 class="cl-evh">📸 ${h(t('clEvents'))} <span class="muted small">(${eventsOfContact(c.contact_id).length})</span></h3>
    ${eventsOfContact(c.contact_id).length ? `<div class="cl-list">${eventsOfContact(c.contact_id).map(({ e, p }) => `<div class="cl-row">
        <span class="cl-name"><b>${h(e.name)}</b>${p.auto ? ' 🤖' : ''}<span class="muted small" dir="ltr"> · ${h(e.date || '')}</span></span></div>`).join('')}</div>`
    : `<p class="muted">${h(t('clNoEvents'))}</p>`}
  </section>`;
}
async function saveCr(l, cr) {
  await saveSavedList({ ...l, criteria: JSON.stringify(cr) });
  await loadAll();
  ui.refreshAll();
}
export function wireCardLists(c) {
  const box = document.querySelector('#card-body .card-lists');
  if (!box) return;
  const id = String(c.contact_id);
  box.onclick = async (e) => {
    const op = e.target.closest('[data-cl-open]');
    if (op) { const l = listById(op.dataset.clOpen); document.querySelector('#card-dialog')?.close(); if (l) openBuilder(l); return; }
    const rm = e.target.closest('[data-cl-rm]');
    if (rm) {
      const l = listById(rm.dataset.clRm);
      if (!l || !canEdit(l)) return;
      if (!confirm(t('clRemoveAsk', { name: ui.fullNameHe(c), list: l.name }))) return;
      const { cr } = parseSaved(l);
      // צוגעלייגט מיט דער האנט → אראפנעמען; אנדערש (לויט תגית / געגנט...) → "חוץ פון אים" אין דער רשימה
      const wasManual = cr.add.some((x) => String(x.id) === id);
      cr.add = cr.add.filter((x) => String(x.id) !== id);
      if (!wasManual || evaluate(cr).some((r) => r.key === id)) { cr.remove = cr.remove.filter((x) => String(x.id) !== id); cr.remove.push({ id }); }
      try { await saveCr(l, cr); ui.toast(t('clRemoved')); } catch (err) { ui.toast(ui.friendlyError(err), 'error'); }
      return;
    }
    if (e.target.closest('#cl-add')) openCardListAdd(c);
  };
}
export function openCardListAdd(c) {
  const id = String(c.contact_id);
  const inIds = new Set(cardMemberships(c).map((m) => String(m.l.list_id)));
  const cand = state.savedLists.filter((l) => String(l.list_id || '').trim() && canEdit(l) && !inIds.has(String(l.list_id)))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'he'));
  const dlg = document.createElement('dialog');
  dlg.className = 'sheet cl-dlg';
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.innerHTML = `<button type="button" class="x-close" data-x aria-label="${h(t('close'))}">✕</button>
    <h2>➕ ${h(t('clAddTitle', { name: ui.fullNameHe(c) }))}</h2>
    ${cand.length ? `<input type="search" class="cl-q" placeholder="🔍 ${h(t('clSearch'))}">
    <div class="cl-pick">${cand.map((l) => `<label class="check cl-opt" data-n="${h(String(l.name).toLowerCase())}"><input type="radio" name="cl" value="${h(l.list_id)}"> ${l.visibility === 'private' ? '🔒 ' : ''}${h(l.name)}</label>`).join('')}</div>
    <label>⏳ ${h(t('clUntilOpt'))}<input type="date" class="cl-until"></label>` : `<p class="muted">${h(t('clNoCand'))}</p>`}
    <div class="actions"><span class="spacer"></span>
      <button type="button" class="btn" data-x>${h(t('cancelBtn'))}</button>
      ${cand.length ? `<button type="button" class="btn primary" id="cl-go">${h(t('clAddBtn'))}</button>` : ''}</div>`;
  dlg.querySelectorAll('[data-x]').forEach((b) => { b.onclick = () => dlg.close(); });
  const q = dlg.querySelector('.cl-q');
  if (q) q.oninput = () => { const v = q.value.trim().toLowerCase(); dlg.querySelectorAll('.cl-opt').forEach((o) => { o.hidden = Boolean(v) && !o.dataset.n.includes(v); }); };
  const go = dlg.querySelector('#cl-go');
  if (go) {
    go.onclick = async () => {
      const sel = dlg.querySelector('input[name=cl]:checked');
      if (!sel) { ui.toast(t('clPickOne'), 'error'); return; }
      const l = listById(sel.value);
      if (!l || !canEdit(l)) return;
      const { cr } = parseSaved(l);
      const until = dlg.querySelector('.cl-until').value;
      cr.remove = cr.remove.filter((x) => String(x.id) !== id);
      cr.add = cr.add.filter((x) => String(x.id) !== id);
      if (!evaluate(cr).some((r) => r.key === id) || until) cr.add.push({ id, ...(until ? { until } : {}) });
      go.disabled = true;
      try { await saveCr(l, cr); dlg.close(); ui.toast(t('clAdded', { list: l.name })); } catch (err) { go.disabled = false; ui.toast(ui.friendlyError(err), 'error'); }
    };
  }
  dlg.showModal();
  q?.focus();
}
