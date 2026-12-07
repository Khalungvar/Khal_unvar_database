// שכבת הנתונים: מתרגמת בין שורות בגליון לבין אובייקטים, לפי שמות העמודות בשורה 1.
// ככה הוספה או הזזה של עמודה בגליון לא שוברת את התוכנה.
import {
  readTabs, readColumn, readCell, appendRow, appendRows, updateRow, updateCell, updateRange, batchUpdate, dirtyTabs,
  ensureDriveScope, hasDriveScope, driveFolder, driveUpload,
  pickSheet, sheetPermissions, shareSheet, unshareSheet, setSheetRole,
} from './google.js';
import { CONFIG } from './config.js';
import { nowStamp, detectArea } from './util.js';
import { t } from './i18n.js';
import { resolveState, persistImages, storeImage, fetchImages, imageOf, isDrv as isDrvRef } from './images.js';

export const state = {
  email: '',
  isAdmin: false,
  headers: {},       // { Contacts: [...], Phones: [...] }
  contacts: [],      // אובייקטים, עם _row (מספר השורה בגליון)
  phones: new Map(), // contact_id → אובייקט טלפונים
  areas: [],         // [{ name, zips, keywords }] — זיהוי געגנט לפי כתובת
  donations: [],     // תרומות, כולל _row
  enrollments: [],   // ישיבה: תלמידים (פון-ביז)
  tuition: [],       // ישיבה: תשלומים פון שכר לימוד
  relations: [],     // { relation_id, contact_id_a, relation_type, contact_id_b, _row }
  occasions: [],
  orgNotes: [],
  campaigns: [],
  yearly: [],
  orgDetails: [],     // פרטים פאר קבלות: { org, legal_name, address, city_state_zip, phone, email, website, ein, is_501c3, signer_name, signer_title, receipt_prefix, receipt_note, thanks_yi }
  receipts: [],       // אלע קבלות / Invoices וואס זענען ארויסגעגעבן (לשונית Receipts)        // יערליכע קאמפיינען (YearlyCampaigns): { series, org, event_tags, note, active, order }
  savedLists: [],
  mailTemplates: [],
  messages: [],
  tasks: [],
  orgLogos: {},      // { 'ביהמ"ד מאנסי': dataURL }         // To Do: משימות (אויך צו אנדערע)      // מעסעדזשעס צווישן די באנוצער (און בקשות גישה) // Mail Merge: אפגעהיטענע עיצובים פון קאנווערטן / לעיבלס    // רשימות שמורות (תנאים + עמודות)     // { campaign, org } — לאיזה ארגון שייך כל קאמפיין      // לשונית "ארגון": תיבות טקסט לכל איש קשר     // מאורעות: יארצייט, געבורטסטאג, חתונה...
  lists: {},         // { title_he: [...], ... }
  titleHeToEn: {},
  titleEnToHe: {},
  relationReverse: {},
};

function rowsToObjects(rows) {
  const [header = [], ...body] = rows;
  const objects = body
    .map((r, i) => {
      const o = { _row: i + 2 };
      header.forEach((h, j) => { if (h) o[h] = r[j] ?? ''; });
      return o;
    })
    .filter((o) => header.some((h) => h && o[h] !== ''));
  return { header, objects };
}

function objectToRow(header, o) {
  return header.map((h) => (o[h] === undefined || o[h] === null ? '' : o[h]));
}

function parseLists(rows) {
  const [header = [], ...body] = rows;
  const cols = {};
  header.forEach((h, j) => {
    if (h) cols[h] = body.map((r) => (r[j] ?? '')).map((v) => String(v).trim());
  });
  const lists = {};
  for (const [h, values] of Object.entries(cols)) lists[h] = values.filter(Boolean);
  state.rawLists = cols;

  // טבלאות התאמה: השורה ה-i בעמודה אחת מתאימה לשורה ה-i בעמודה השנייה
  const pair = (a, b) => {
    const map = {};
    (cols[a] || []).forEach((v, i) => { if (v && cols[b]?.[i]) map[v] = cols[b][i]; });
    return map;
  };
  const split = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);
  const areas = (cols.area || []).map((name, i) => ({
    name, zips: split(cols.area_zips?.[i]), keywords: split(cols.area_keywords?.[i]),
  })).filter((x) => x.name);
  return {
    lists,
    areas,
    titleHeToEn: pair('title_he', 'title_he_default_en'),
    titleEnToHe: pair('title_en', 'title_en_default_he'),
    relationReverse: pair('relation_type', 'relation_reverse'),
  };
}

const ALL_TABS = ['Contacts', 'Phones', 'Lists', 'Settings', 'Relations', 'Donations', 'Occasions', 'OrgNotes', 'Campaigns', 'SavedLists', 'MailTemplates', 'Messages', 'Tasks', 'OrgLogos', 'YearlyCampaigns', 'OrgDetails', 'Receipts', 'Requests', 'Enrollments', 'Tuition', 'Simchos', 'SimchaIssues', 'TagTree', 'Books', 'BookMoves', 'FaceEvents'];
const FULL_EVERY = 5 * 60 * 1000; // אלע לשוניות (אויך וואס אנדערע גבאים האבן געטוישט) — לכל הפחות יעדע 5 מינוט
let lastFull = 0;
/**
 * לאדט די לשוניות. נאך א שפייכלערן: נאר די לשוניות וואס מ'האט געשריבן (dirtyTabs) — אסאך גיכער.
 * full = אלעס (ביים אריינקומען, "ריענון", אדער ווען עס איז שוין 5 מינוט נישט געווען).
 */
export async function loadAll({ full = false } = {}) {
  const all = full || !lastFull || Date.now() - lastFull > FULL_EVERY;
  const want = all ? ALL_TABS : ALL_TABS.filter((x) => dirtyTabs.has(x));
  want.forEach((x) => dirtyTabs.delete(x));
  if (!want.length) return;
  let tabs;
  try { tabs = await readTabs(want); } catch (err) { want.forEach((x) => dirtyTabs.add(x)); throw err; }
  if (all) lastFull = Date.now();
  const has = (x) => Object.prototype.hasOwnProperty.call(tabs, x);
  // א דאטום וואס גוגל שיטס האט פארוואנדלט אין א נומער (טעג זינט 30.12.1899) → 'YYYY-MM-DD'
  const isoDay = (v) => (typeof v === 'number' || /^\d{5}$/.test(String(v || ''))
    ? new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(v)) * 86400000).toISOString().slice(0, 10) : String(v || '').slice(0, 10));

  if (has('Contacts')) {
    const contacts = rowsToObjects(tabs.Contacts);
    state.headers.Contacts = contacts.header;
    // אויסגעמעקטע (אין "מיסט") — נישט געוויזן אין ערגעץ, נאר אין אדמין צו צוריקברענגען אדער אויסמעקן אויף אייביג
    state.trash = contacts.objects.filter((c) => String(c.deleted_at || '').trim());
    state.contacts = contacts.objects.filter((c) => !String(c.deleted_at || '').trim());
    // א פרוי (אלמנה): ווען עס פעלט דער אידישער תואר — פון דעם ענגלישן (Mrs. → מרת, Rebbetzin → הרבנית). ווערט געשפייכלערט ביים קומענדיגן שפייכלערן.
    state.contacts.forEach((c) => {
      if (String(c.title_he || '').trim()) return;
      const en = String(c.title_en || '').trim().toLowerCase();
      if (/^(mrs|ms)\.?$/.test(en)) c.title_he = 'מרת';
      else if (en === 'rebbetzin') c.title_he = 'הרבנית';
    });

    applyLivesWith();
  }

  if (has('Phones')) {
    const phones = rowsToObjects(tabs.Phones);
    state.headers.Phones = phones.header;
    state.phones = new Map(phones.objects.map((p) => [String(p.contact_id), p]));
  }

  if (has('Donations')) {
    const donations = rowsToObjects(tabs.Donations);
    state.headers.Donations = donations.header;
    // 2026-11: א טאג וואס איז אריין אלס נומער (Sheets serial, למשל 46320) → 'YYYY-MM-DD'
    donations.objects.forEach((d) => {
      const v = d.date;
      if (v !== '' && v != null && /^\d{5}(\.\d+)?$/.test(String(v).trim())) {
        d.date = new Date(Date.UTC(1899, 11, 30) + Math.round(Number(v)) * 86400000).toISOString().slice(0, 10);
      }
    });
    state.donations = donations.objects;
  }

  if (has('Messages')) {
    const msgs = rowsToObjects(tabs.Messages || []);
    state.headers.Messages = msgs.header;
    state.messages = msgs.objects;
  }

  if (has('Tasks')) {
    const tasks = rowsToObjects(tabs.Tasks || []);
    state.headers.Tasks = tasks.header;
    state.tasks = tasks.objects;
  }

  if (has('OrgLogos')) {
    const logos = rowsToObjects(tabs.OrgLogos || []);
    state.headers.OrgLogos = logos.header;
    state.orgLogos = Object.fromEntries(logos.objects.filter((x) => x.org && x.logo_data).map((x) => [x.org, x.logo_data]));
  }

  if (has('MailTemplates')) {
    const mt = rowsToObjects(tabs.MailTemplates || []);
    state.headers.MailTemplates = mt.header;
    state.mailTemplates = mt.objects;
  }

  if (has('SavedLists')) {
    const saved = rowsToObjects(tabs.SavedLists);
    state.headers.SavedLists = saved.header;
    state.savedLists = saved.objects;
  }

  if (has('Campaigns')) {
    const campaigns = rowsToObjects(tabs.Campaigns);
    state.headers.Campaigns = campaigns.header;
    state.campaigns = campaigns.objects;
  }

  if (has('OrgDetails')) {
    const od = rowsToObjects(tabs.OrgDetails || [['org']]);
    state.headers.OrgDetails = od.header;
    state.orgDetails = od.objects.filter((o) => String(o.org || '').trim());
  }
  if (has('Receipts')) {
    const rc = rowsToObjects(tabs.Receipts || [['receipt_no']]);
    state.headers.Receipts = rc.header;
    state.receipts = rc.objects.filter((r) => String(r.receipt_no || '').trim());
  }

  if (has('Requests')) {
    const rq = rowsToObjects(tabs.Requests || [['request_id']]);
    state.headers.Requests = rq.header;
    state.requests = rq.objects.filter((r) => String(r.request_id || '').trim());
  }

  // ישיבות: תלמידים (פון-ביז) און שכר לימוד
  if (has('Enrollments')) {
    const en = rowsToObjects(tabs.Enrollments || [['enroll_id']]);
    state.headers.Enrollments = en.header;
    state.enrollments = en.objects.filter((e) => String(e.enroll_id || '').trim());
  }
  if (has('Tuition')) {
    const tu = rowsToObjects(tabs.Tuition || [['payment_id']]);
    state.headers.Tuition = tu.header;
    state.tuition = tu.objects.filter((x) => String(x.payment_id || '').trim());
  }

  if (has('Simchos')) {
    const sim = rowsToObjects(tabs.Simchos || [['simcha_id']]);
    state.headers.Simchos = sim.header;
    state.simchos = sim.objects.filter((x) => String(x.simcha_id || '').trim()).map((x) => ({ ...x, week: isoDay(x.week) }));
  }
  if (has('TagTree')) {
    const tt = rowsToObjects(tabs.TagTree || [['node_id']]);
    state.headers.TagTree = tt.header;
    state.tagTree = tt.objects.filter((x) => String(x.node_id || '').trim());
  }
  if (has('SimchaIssues')) {
    const si = rowsToObjects(tabs.SimchaIssues || [['issue_id']]);
    state.headers.SimchaIssues = si.header;
    state.simchaIssues = si.objects.filter((x) => String(x.issue_id || '').trim()).map((x) => ({ ...x, yt_date: isoDay(x.yt_date) }));
  }
  // מכון משנה הלכות: די ספרים (מחיר, מבצע, מלאי)
  if (has('Books')) {
    const bk = rowsToObjects(tabs.Books || [['book_id']]);
    state.headers.Books = bk.header;
    state.books = bk.objects.filter((x) => String(x.book_id || '').trim()).map((x) => ({ ...x, sale_from: x.sale_from ? isoDay(x.sale_from) : '', sale_to: x.sale_to ? isoDay(x.sale_to) : '' }));
  }
  if (has('BookMoves')) {
    const bm = rowsToObjects(tabs.BookMoves || [['move_id']]);
    state.headers.BookMoves = bm.header;
    state.bookMoves = bm.objects.filter((x) => String(x.move_id || '').trim()).map((x) => ({ ...x, date: x.date ? isoDay(x.date) : '' }));
  }
  if (has('FaceEvents')) {
    const fe = rowsToObjects(tabs.FaceEvents || [['event_id']]);
    state.headers.FaceEvents = fe.header;
    state.faceEvents = fe.objects.filter((x) => String(x.event_id || '').trim()).map((x) => ({ ...x, date: x.date ? isoDay(x.date) : '' }));
  }

  if (has('YearlyCampaigns')) {
    const yearly = rowsToObjects(tabs.YearlyCampaigns || [['series']]);
    state.headers.YearlyCampaigns = yearly.header;
    state.yearly = yearly.objects.filter((y) => String(y.series || '').trim());
  }

  if (has('OrgNotes')) {
    const orgNotes = rowsToObjects(tabs.OrgNotes);
    state.headers.OrgNotes = orgNotes.header;
    state.orgNotes = orgNotes.objects;
  }

  if (has('Occasions')) {
    const occasions = rowsToObjects(tabs.Occasions);
    state.headers.Occasions = occasions.header;
    state.occasions = occasions.objects;
  }

  if (has('Relations')) {
    const relations = rowsToObjects(tabs.Relations);
    state.headers.Relations = relations.header;
    state.relations = relations.objects;
  }

  if (has('Lists')) {
    Object.assign(state, parseLists(tabs.Lists));
  }
  // 📍 האזור חי: תמיד לפי הכתובת (לא נשמר כבחירה ידנית) — כך כל שינוי כתובת, מכל מקום, משנה גם את האזור
  if (has('Contacts') || has('Lists')) liveAreas();

  if (has('Settings')) {
    const settings = rowsToObjects(tabs.Settings).objects;
    const [sHead = [], ...sBody] = tabs.Settings || [];
    state.rawSettings = Object.fromEntries(sHead.filter(Boolean).map((hd) => [hd, sBody.map((r) => String(r[sHead.indexOf(hd)] ?? '').trim())]));
    markLegacy();
    const admins = settings.map((s) => String(s.admin_email || '').trim().toLowerCase()).filter(Boolean);
    state.admins = admins;
    state.isAdmin = admins.includes(state.email);
    // נאר ווער עס איז רעגיסטרירט אין אדמין (מנהל אדער גבאי) קען אריין
    const gabbaim = settings.map((s) => String(s.gabbai_email || '').trim().toLowerCase()).filter(Boolean);
    state.isAllowed = state.isAdmin || gabbaim.includes(state.email);
    // בעל הבית (Settings → owner_email): נאר ער זעט "מנהלים, גבאים און צוטריט". די לשונית Settings איז
    // אויך פארשלאסן אין גוגל שיטס (Protected range) — נאר ער קען זי טוישן, אפילו גלייך אין שיט.
    const owners = settings.map((s) => String(s.owner_email || '').trim().toLowerCase()).filter(Boolean);
    state.isOwner = owners.length ? owners.includes(state.email) : state.isAdmin;
    // רשויות: עריכת המסך / צוריק צו א פריערדיגע גירסא (מנהלים — שטענדיג)
    const emailsOf = (k) => settings.map((s) => String(s[k] || '').trim().toLowerCase()).filter(Boolean);
    state.canScreen = state.isAdmin || (state.isAllowed && emailsOf('screen_email').includes(state.email));
    state.canRestore = state.isAdmin || (state.isAllowed && emailsOf('restore_email').includes(state.email));
  }
  // בילדער וואס ליגן אין דרייב (drv:<id>) → אין זכרון. ווען דער הילף ענטפערט נישט — די בילדער זענען בלויז ליידיג.
  const imgTabs = ['MailTemplates', 'OrgDetails', 'YearlyCampaigns', 'Books', 'OrgLogos'];
  if (state.isAllowed && imgTabs.some(has)) { try { await resolveState(state); } catch { /* */ } }
  afterLoadHooks.forEach((f) => { try { f(); } catch { /* */ } });
}
/** 🪝 פונקציות שרצות אחרי כל טעינה (למשל: סימון שמחת בית אונגוואר לפי עצי המשפחה) */
const afterLoadHooks = [];
export function onLoaded(f) { afterLoadHooks.push(f); }

/** המספר הבא, לפי מה שכתוב בגליון ממש עכשיו (למקרה שגבאי אחר הוסיף בינתיים). */
async function nextContactId() {
  const ids = (await readColumn('Contacts', 'A')).slice(1).map(Number).filter(Number.isFinite);
  return Math.max(CONFIG.FIRST_CONTACT_ID - 1, ...ids, refMaxContact()) + 1;
}
/* א נומער וואס איז אויסגעמעקט געווארן (די שורה איז ליידיג) זאל נישט צוריקקומען צו א נייעם —
   נדבות / קבלות / קשרים / תלמידים וואס ווייזן נאך אויף אים וואלטן געווארן "זיינע" */
const numMax = (vals) => vals.reduce((m, v) => { const n = Number(v); return Number.isFinite(n) && n > m ? n : m; }, 0);
function refMaxContact() {
  return numMax([
    ...(state.donations || []).map((d) => d.contact_id), ...(state.receipts || []).map((r) => r.contact_id),
    ...(state.relations || []).flatMap((r) => [r.contact_id_a, r.contact_id_b]), ...(state.occasions || []).map((o) => o.contact_id),
    ...(state.enrollments || []).flatMap((e) => [e.contact_id, e.parent_id]), ...(state.tuition || []).flatMap((x) => [x.contact_id, x.payer_id]),
    ...(state.trash || []).map((c) => c.contact_id),
  ]);
}
function refMaxDonation() {
  return numMax((state.receipts || []).flatMap((r) => String(r.donation_ids || '').split(',')));
}

/** מוצא את מספר השורה של איש קשר לפי ה-ID שלו, לפי הגליון העדכני. */
async function findRow(tab, contactId) {
  const ids = await readColumn(tab, 'A');
  const idx = ids.findIndex((v, i) => i > 0 && String(v) === String(contactId));
  return idx > 0 ? idx + 1 : null;
}

// ---------- היסטאריע פון ענדערונגען (לשונית History) ----------
const SKIP_FIELDS = new Set(['tags', 'contact_id', 'donation_id', 'occasion_id', 'note_id', 'relation_id', '_row', 'updated_at', 'updated_by', 'created_at', 'created_by', 'unverified_fields', 'photo_data', 'logo_data', 'header_img', 'header_img_2', 'header_img_3', 'signature_img', 'blank_img', 'blank_img_2', 'blank_img_3']);
let historyCache = null;

/** ליידיג = פאלש (אדער "לעבט"/"אקטיוו"/USA ביי די פעלדער וואס דאס איז זייער סטאנדארט) — נישט קיין ענדערונג. */
function sameValue(k, o, n) {
  const norm = (v) => {
    let x = String(v ?? '').trim();
    if (!x && (/(^|_)is_(alive|active)$/.test(k))) x = 'true';
    if (!x && k === 'country') x = 'USA';
    if (/^(false|FALSE)$/.test(x)) x = '';
    if (/^(true|TRUE)$/.test(x)) x = 'true';
    return x;
  };
  return norm(o) === norm(n);
}

/** רעכנט אויס וואס האט זיך געטוישט און שרייבט עס אין History (א פעלער דא שטערט נישט דאס אפהיטן). */
async function logChanges(entity, entityId, contactId, before, after, kind = '') {
  try {
    const at = nowStamp();
    const rows = [];
    const base = [at, state.email, entity, String(entityId ?? ''), String(contactId ?? '')];
    if (kind) rows.push([...base, '*', '', kind]);
    else {
      const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
      keys.forEach((k) => {
        if (SKIP_FIELDS.has(k)) return;
        const o = before?.[k] ?? '';
        const n = after?.[k] ?? '';
        if (sameValue(k, o, n)) return;
        if (after && !(k in after)) return; // א פעלד וואס מען האט נישט געשיקט — נישט געטוישט
        rows.push([...base, k, String(o).slice(0, 500), String(n).slice(0, 500)]);
      });
    }
    if (rows.length) {
      await appendRows('History', rows);
      historyCache = null;
    }
  } catch (err) { console.warn('history log failed', err); }
}

/** די ענדערונגען פון א קאנטאקט (אויך זיינע טעלעפאנען, נדבות, מאורעות...) — די נייסטע פריער. */
/** ענדערונגען פון די אתרים פון די מוסדות (ישיבה וכו'): History שורות וואס "by" ענדיגט זיך מיט " @<מוסד>" */
export async function mosadHistory() {
  const tabs = await readTabs(['History']);
  const [hd = [], ...body] = tabs.History || [];
  return body.map((r) => Object.fromEntries(hd.map((k, i) => [k, r[i] ?? ''])))
    .filter((x) => / @[\w-]+$/.test(String(x.by || ''))).reverse();
}
export async function getHistory(contactId) {
  if (!historyCache) {
    const tabs = await readTabs(['History']);
    const [hd = [], ...body] = tabs.History || [];
    historyCache = body.map((r) => Object.fromEntries(hd.map((k, i) => [k, r[i] ?? ''])));
  }
  return historyCache.filter((x) => String(x.contact_id) === String(contactId)).reverse();
}

/* ---- "גר אצל" — א מענטש וואס וואוינט ביי אן אנדערן (למשל א בחור ביי די עלטערן). ----
   lives_with = דער ID פונעם בעל-הבית. די אדרעס ווערט קאפירט פון אים (אויך ווען ער טוישט זיך). */
export const ADDR_FIELDS = ['address', 'city', 'state', 'zip', 'country', 'area'];
const cById = (id) => state.contacts.find((x) => String(x.contact_id) === String(id));
/** דער בעל-הבית ביי וועמען ער וואוינט (אויך ווען דער בעל-הבית אליין וואוינט ביי אן אנדערן) */
export function hostOf(c) {
  const id = String(c?.lives_with || '').trim();
  if (!id || id === String(c.contact_id)) return null;
  let host = cById(id); let n = 0;
  while (host && String(host.lives_with || '').trim() && n++ < 3) {
    const nx = cById(host.lives_with);
    if (!nx || String(nx.contact_id) === String(c.contact_id)) break;
    host = nx;
  }
  return host || null;
}
/** ווער וואוינט ביי אים */
export const guestsOf = (c) => state.contacts.filter((x) => c?.contact_id && String(x.lives_with || '').trim() === String(c.contact_id));
const relatedTo = (a, b) => (state.relations || []).some((r) => (String(r.contact_id_a) === String(a.contact_id) && String(r.contact_id_b) === String(b.contact_id))
  || (String(r.contact_id_b) === String(a.contact_id) && String(r.contact_id_a) === String(b.contact_id)));
/** "c/o ..." אויף א קאנווערט — ווען זיי זענען נישט קרובים, אדער מיט אן אנדער פאמיליע-נאמען */
export function careOf(c) {
  const host = hostOf(c);
  if (!host) return '';
  const ln = (x) => String(x.last_name_en || '').trim().toLowerCase();
  if (relatedTo(c, host) && ln(c) && ln(c) === ln(host)) return '';
  const nm = [host.first_name_en, host.last_name_en].map((x) => String(x || '').trim()).filter(Boolean).join(' ');
  return nm ? `c/o ${nm}` : '';
}
function applyLivesWith() {
  state.contacts.forEach((c) => { const host = hostOf(c); if (host) ADDR_FIELDS.forEach((k) => { c[k] = host[k] ?? ''; }); });
}

/** שומר איש קשר (חדש או קיים) ואת הטלפונים שלו. מחזיר את ה-ID. */
export async function saveContact(contact, phones) {
  const stamp = nowStamp();
  const c = { ...contact, updated_at: stamp, updated_by: state.email };
  const isNew = !c.contact_id;
  const host = hostOf(c);
  if (host) ADDR_FIELDS.forEach((k) => { c[k] = host[k] ?? ''; });

  if (isNew) {
    c.contact_id = await nextContactId();
    c.created_at = stamp;
    c.created_by = state.email;
    if (c.is_active === '' || c.is_active === undefined) c.is_active = true;
    await appendRow('Contacts', objectToRow(state.headers.Contacts, c));
  } else {
    const row = await findRow('Contacts', c.contact_id);
    if (!row) throw new Error(t('notFound'));
    await updateRow('Contacts', row, objectToRow(state.headers.Contacts, c));
  }

  const p = { ...phones, contact_id: c.contact_id };
  const hasPhones = Object.entries(p).some(([k, v]) => k !== 'contact_id' && String(v).trim());
  const phoneRow = await findRow('Phones', c.contact_id);
  if (phoneRow) await updateRow('Phones', phoneRow, objectToRow(state.headers.Phones, p));
  else if (hasPhones) await appendRow('Phones', objectToRow(state.headers.Phones, p));

  if (isNew) await logChanges('contact', c.contact_id, c.contact_id, null, null, 'created');
  else {
    const before = state.contacts.find((x) => String(x.contact_id) === String(c.contact_id)) || {};
    await logChanges('contact', c.contact_id, c.contact_id, before, c);
  }
  await logChanges('phones', c.contact_id, c.contact_id, state.phones.get(String(c.contact_id)) || {}, p);
  // די וואס וואוינען ביי אים — באקומען די נייע אדרעס
  if (!isNew) {
    const moved = guestsOf(c).filter((g) => ADDR_FIELDS.some((k) => String(g[k] ?? '') !== String(c[k] ?? '')));
    if (moved.length) {
      try {
        await bulkSetContactFields(moved.map((g) => ({ c: g, set: Object.fromEntries(ADDR_FIELDS.map((k) => [k, c[k] ?? ''])) })), `address from #${c.contact_id}`);
        moved.forEach((g) => ADDR_FIELDS.forEach((k) => { g[k] = c[k] ?? ''; }));
      } catch { /* ביים לאדן ווייזט מען סיי ווי די ריכטיגע אדרעס */ }
    }
  }
  return c.contact_id;
}

/**
 * בעל הבית: לייגט אריין א סך נייע קאנטאקטן אויף איינמאל (פון אן Excel).
 * list = [{ contact: {...}, phones: {...} }]. גיט צוריק { first, last } — די נייע נומערן.
 */
export async function importContacts(list, onProgress = () => {}) {
  if (!state.isOwner) throw new Error(t('adminOnly'));
  const stamp = nowStamp();
  const first = await nextContactId();
  let id = first;
  const cRows = []; const pRows = [];
  list.forEach(({ contact, phones }) => {
    const c = { ...contact, contact_id: id, is_active: true, created_at: stamp, created_by: state.email, updated_at: stamp, updated_by: state.email };
    cRows.push(objectToRow(state.headers.Contacts, c));
    if (Object.values(phones || {}).some((v) => String(v ?? '').trim())) pRows.push(objectToRow(state.headers.Phones, { ...phones, contact_id: id }));
    id += 1;
  });
  const total = cRows.length + pRows.length;
  let done = 0;
  for (let i = 0; i < cRows.length; i += 250) {
    await appendRows('Contacts', cRows.slice(i, i + 250));
    done += Math.min(250, cRows.length - i); onProgress(done, total);
  }
  for (let i = 0; i < pRows.length; i += 250) {
    await appendRows('Phones', pRows.slice(i, i + 250));
    done += Math.min(250, pRows.length - i); onProgress(done, total);
  }
  await logChanges('contact', 'import', '', null, null, `imported ${cRows.length} contacts (#${first}–#${id - 1})`);
  return { first, last: id - 1 };
}

/**
 * בעל הבית: מערדזשט נייע פרטים אין קאנטאקטן וואס זענען שוין דא (פון אן Excel).
 * list = [{ id, contact: {פעלדער צו טוישן}, phones: {…} }] — נאר וואס איז געווען ליידיג / נייע טעג'ס.
 * אלעס אין א פאר קריאות (batchUpdate), און יעדע ענדערונג ווערט פארשריבן אין History.
 */
export async function mergeContacts(list, onProgress = () => {}) {
  if (!state.isOwner) throw new Error(t('adminOnly'));
  const stamp = nowStamp();
  const cIds = (await readColumn('Contacts', 'A')).map(String);
  const pIds = (await readColumn('Phones', 'A')).map(String);
  const data = []; const newPhones = []; const hist = [];
  list.forEach(({ id, contact, phones }) => {
    const key = String(id);
    const before = state.contacts.find((c) => String(c.contact_id) === key);
    const row = cIds.indexOf(key);
    if (!before || row < 1) return;
    if (Object.keys(contact).length) {
      const after = { ...before, ...contact, updated_at: stamp, updated_by: state.email };
      delete after._row;
      data.push({ range: `Contacts!A${row + 1}`, values: [objectToRow(state.headers.Contacts, after)] });
      Object.keys(contact).forEach((k) => { if (k !== 'unverified_fields') hist.push([stamp, state.email, 'contact', key, key, k, String(before[k] ?? ''), String(contact[k])]); });
    }
    if (Object.keys(phones).length) {
      const pb = state.phones.get(key) || {};
      const after = { ...pb, ...phones, contact_id: id };
      const prow = pIds.indexOf(key);
      if (prow > 0) data.push({ range: `Phones!A${prow + 1}`, values: [objectToRow(state.headers.Phones, after)] });
      else newPhones.push(objectToRow(state.headers.Phones, after));
      Object.keys(phones).forEach((k) => hist.push([stamp, state.email, 'phones', key, key, k, String(pb[k] ?? ''), String(phones[k])]));
    }
  });
  const total = data.length + newPhones.length; let done = 0;
  for (let i = 0; i < data.length; i += 150) {
    await batchUpdate(data.slice(i, i + 150));
    done += Math.min(150, data.length - i); onProgress(done, total);
  }
  if (newPhones.length) { await appendRows('Phones', newPhones); onProgress(total, total); }
  if (hist.length) { try { await appendRows('History', hist); historyCache = null; } catch { /* נישט קריטיש */ } }
  return list.length;
}

/** בעל הבית: א סך נדבות אויף איינמאל (פון אן Excel). list = [{ contact_id, date, amount_usd, … }] */
export async function importDonations(list, onProgress = () => {}) {
  if (!state.isOwner) throw new Error(t('adminOnly'));
  const stamp = nowStamp();
  const ids = (await readColumn('Donations', 'A')).slice(1).map(Number).filter(Number.isFinite);
  let id = Math.max(0, ...ids, refMaxDonation()) + 1;
  const rowsOut = list.map((d) => objectToRow(state.headers.Donations, { ...d, donation_id: id++, created_at: stamp, created_by: state.email, updated_at: stamp, updated_by: state.email }));
  for (let i = 0; i < rowsOut.length; i += 250) {
    await appendRows('Donations', rowsOut.slice(i, i + 250));
    onProgress(Math.min(i + 250, rowsOut.length), rowsOut.length);
  }
  await logChanges('donation', 'import', '', null, null, `imported ${rowsOut.length} donations`);
  return rowsOut.length;
}

/**
 * בעל הבית: קשרים פון אן Excel (למשל א תלמיד ← "זון פון" ← דער טאטע). pairs = [[a, type, b]].
 * דער פארקערטער קשר ווערט אויך צוגעלייגט; וואס איז שוין דא — נישט טאפלט.
 */
export async function importRelations(pairs) {
  if (!state.isOwner) throw new Error(t('adminOnly'));
  const ids = (await readColumn('Relations', 'A')).slice(1).map(Number).filter(Number.isFinite);
  let id = Math.max(0, ...ids) + 1;
  const stamp = nowStamp();
  const have = new Set(state.relations.map((r) => `${r.contact_id_a}|${r.relation_type}|${r.contact_id_b}`));
  const out = [];
  const add = (a, ty, b) => {
    const k = `${a}|${ty}|${b}`;
    if (!ty || have.has(k) || String(a) === String(b)) return;
    have.add(k);
    out.push(objectToRow(state.headers.Relations, { relation_id: id++, contact_id_a: a, relation_type: ty, contact_id_b: b, created_at: stamp, created_by: state.email }));
  };
  pairs.forEach(([a, ty, b]) => { add(a, ty, b); add(b, state.relationReverse[ty], a); });
  for (let i = 0; i < out.length; i += 250) await appendRows('Relations', out.slice(i, i + 250));
  if (out.length) await logChanges('relation', 'import', '', null, null, `imported ${out.length} relations`);
  return out.length;
}

/** בעל הבית: א סך רעקארדס אין א לשונית (למשל Enrollments), מיט נייע נומערן. */
export async function importRecords(tab, idField, list) {
  if (!state.isOwner) throw new Error(t('adminOnly'));
  const ids = (await readColumn(tab, 'A')).slice(1).map(Number).filter(Number.isFinite);
  let id = Math.max(0, ...ids) + 1;
  const stamp = nowStamp();
  const out = list.map((o) => objectToRow(state.headers[tab], { ...o, [idField]: id++, created_at: stamp, created_by: state.email, updated_at: stamp, updated_by: state.email }));
  for (let i = 0; i < out.length; i += 250) await appendRows(tab, out.slice(i, i + 250));
  return out.length;
}

/** בעל הבית: מאורעות פון אן Excel (למשל געבורטסטאג). list = [{ contact_id, occasion_type, … }] */
export async function importOccasions(list) {
  if (!state.isOwner) throw new Error(t('adminOnly'));
  const ids = (await readColumn('Occasions', 'A')).slice(1).map(Number).filter(Number.isFinite);
  let id = Math.max(0, ...ids) + 1;
  const stamp = nowStamp();
  const out = list.map((o) => objectToRow(state.headers.Occasions, { ...o, occasion_id: id++, created_at: stamp, created_by: state.email, updated_at: stamp, updated_by: state.email }));
  for (let i = 0; i < out.length; i += 250) await appendRows('Occasions', out.slice(i, i + 250));
  if (out.length) await logChanges('occasion', 'import', '', null, null, `imported ${out.length} occasions`);
  return out.length;
}

/**
 * בעל הבית: מעקט אויס א גאנצע גרופע פון "תגיות נוספות" (למשל "אלטע רשימה") — ביי אלע קאנטאקטן און פון דער רשימה.
 * אלע אנדערע טעג'ס בלייבן. גיט צוריק וויפיל קאנטאקטן זענען געטוישט געווארן.
 */
export async function removeTagSeries(group, onProgress = () => {}) {
  if (!state.isOwner) throw new Error(t('adminOnly'));
  const inGroup = (e) => String(e).split(':')[0].trim() === group;
  const cIds = (await readColumn('Contacts', 'A')).map(String);
  const stamp = nowStamp();
  const data = [];
  [...state.contacts, ...(state.trash || [])].forEach((c) => {
    const entries = String(c.org_tags || '').split(';').map((x) => x.trim()).filter(Boolean);
    if (!entries.some(inGroup)) return;
    const row = cIds.indexOf(String(c.contact_id));
    if (row < 1) return;
    const after = { ...c, org_tags: entries.filter((e) => !inGroup(e)).join('; '), updated_at: stamp, updated_by: state.email };
    delete after._row;
    data.push({ range: `Contacts!A${row + 1}`, values: [objectToRow(state.headers.Contacts, after)] });
  });
  for (let i = 0; i < data.length; i += 150) {
    await batchUpdate(data.slice(i, i + 150));
    onProgress(Math.min(i + 150, data.length), data.length);
  }
  const list = rawListColumn('org_tag').filter((x) => String(x || '').trim() && !inGroup(x));
  await saveListColumns({ org_tag: list });
  await logChanges('contact', 'tags', '', null, null, `removed tag group "${group}" from ${data.length} contacts`);
  return data.length;
}

/** שומר רק את הקוויטל של איש קשר (טקסט עם שורות). */
export async function saveKvitel(contact, text) {
  const row = await findRow('Contacts', contact.contact_id);
  if (!row) throw new Error(t('notFound'));
  const c = { ...contact, kvitel: text, updated_at: nowStamp(), updated_by: state.email };
  await updateRow('Contacts', row, objectToRow(state.headers.Contacts, c));
  await logChanges('contact', contact.contact_id, contact.contact_id, { kvitel: contact.kvitel || '' }, { kvitel: text });
}

// ---------- תרומות ----------
/** שומר תרומה (חדשה או קיימת). מחזיר את ה-donation_id. */
export async function saveDonation(donation) {
  const stamp = nowStamp();
  const d = { ...donation, updated_at: stamp, updated_by: state.email };
  delete d._row;
  if (!d.donation_id) {
    const ids = (await readColumn('Donations', 'A')).slice(1).map(Number).filter(Number.isFinite);
    d.donation_id = Math.max(0, ...ids, refMaxDonation()) + 1;
    d.created_at = stamp;
    d.created_by = state.email;
    await appendRow('Donations', objectToRow(state.headers.Donations, d));
    await logChanges('donation', d.donation_id, d.contact_id, null, null, `created: $${d.amount_usd}`);
  } else {
    const row = await findRow('Donations', d.donation_id);
    if (!row) throw new Error(t('notFound'));
    const before = state.donations.find((x) => String(x.donation_id) === String(d.donation_id)) || {};
    // 🛡 מישהו אחר (טאבלט / גבאי אחר) שינה את התרומה מאז שהמסך נטען? — לא דורסים. מראים מי ומתי.
    const H = state.headers.Donations || [];
    const iAt = H.indexOf('updated_at'); const iBy = H.indexOf('updated_by');
    if (iAt >= 0 && String(before.updated_at || '').trim()) {
      const col = (i) => { let n = i + 1; let c = ''; while (n > 0) { const m = (n - 1) % 26; c = String.fromCharCode(65 + m) + c; n = Math.floor((n - 1) / 26); } return c; };
      const nowAt = String(await readCell(`Donations!${col(iAt)}${row}`) ?? '').trim();
      if (nowAt && nowAt !== String(before.updated_at).trim()) {
        const nowBy = iBy >= 0 ? String(await readCell(`Donations!${col(iBy)}${row}`) ?? '').trim() : '';
        dirtyTabs.add('Donations');
        const e = new Error(`מישהו אחר שינה את התרומה הזו (${nowAt}${nowBy ? ` · ${displayName(nowBy)}` : ''}) אחרי שהמסך שלך נטען. כדי לא למחוק את השינוי שלו — לא נשמר. לחצו 🔄 רענון, פתחו את התרומה שוב ותקנו.`);
        e.conflict = true;
        throw e;
      }
    }
    await updateRow('Donations', row, objectToRow(state.headers.Donations, d));
    await logChanges('donation', d.donation_id, d.contact_id, before, d);
    if (before.donation_id) Object.assign(before, d); // שמירה נוספת מאותו מסך לא תיחשב "מישהו אחר"
  }
  return d.donation_id;
}

/** שומר הרבה נדבות חדשות בבת אחת (קאמפיין). מחזיר כמה נשמרו. */
export async function saveDonations(list) {
  if (!list.length) return 0;
  const stamp = nowStamp();
  const ids = (await readColumn('Donations', 'A')).slice(1).map(Number).filter(Number.isFinite);
  let next = Math.max(0, ...ids, refMaxDonation()) + 1;
  const rows = list.map((d) => objectToRow(state.headers.Donations, {
    ...d, donation_id: next++, created_at: stamp, created_by: state.email, updated_at: stamp, updated_by: state.email,
  }));
  await appendRows('Donations', rows);
  const first = next - rows.length;
  try {
    const at = nowStamp();
    await appendRows('History', list.map((d, i) => [at, state.email, 'donation', String(first + i), String(d.contact_id || ''), '*', '', `created: $${d.amount_usd}${d.campaign ? ` · ${d.campaign}` : ''}`]));
    historyCache = null;
  } catch { /* היסטאריע — נישט קריטיש */ }
  return rows.length;
}

/** נשי אונגוואר — א באזונדער ארגון (פון ווייבער), מיט א לאגא וואס איז שוין דא אויפן אתר. */
export const NESHEI_ORG = 'נשי אונגוואר';
const DEFAULT_LOGOS = { [NESHEI_ORG]: 'img/neshei-logo.png' };

/** דער לאגא פון א ארגון: וואס מען האט ארויפגעלייגט, אדער דער פון פריער (נשי), אדער ''. */
export function orgLogo(name) {
  return state.orgLogos?.[name] || DEFAULT_LOGOS[name] || '';
}

export function hasUploadedLogo(name) {
  return Boolean(state.orgLogos?.[name]);
}

/** מנהל בלבד: שומר (אדער מעקט אויס מיט '') דעם לאגא פון א ארגון. */
export async function saveOrgLogo(org, data, driveId = '') {
  if (!state.isAdmin) throw new Error(t('adminOnly'));
  const row = await findRow('OrgLogos', org);
  const stored = data ? (await persistImages('OrgLogos', { logo_data: data })).logo_data : data;
  const values = objectToRow(state.headers.OrgLogos, { org, logo_data: stored, updated_at: nowStamp(), updated_by: state.email, drive_id: driveId });
  if (row) await updateRow('OrgLogos', row, data ? values : state.headers.OrgLogos.map(() => ''));
  else if (data) await appendRow('OrgLogos', values);
}

// ---------- דרייב פון "דאטאבייס" ----------
/** איז דער באנוצער יעצט דער "דאטאבייס" חשבון? (נאר דעמאלט ווערט דער אריגינאל געשפייכלט אין דרייב) */
export function isDatabaseAccount() {
  // 2026-11: admin@ungvar.org איז דער נייער חשבון פון דער מערכת (דער דאטאבייס ווערט אויסגעמעקט)
  return [String(CONFIG.DATABASE_ACCOUNT || '').toLowerCase(), 'admin@ungvar.org'].includes(state.email);
}

/**
 * היט אפ דעם אריגינאל אין דרייב פון "דאטאבייס" (Khal Ungvar – Database / sub).
 * גיט צוריק דעם ID פון דער טעקע, אדער '' ווען מען איז נישט אריין מיטן "דאטאבייס" חשבון.
 */
export async function saveOriginalToDrive(file, sub, name) {
  if (!isDatabaseAccount() || !file) return '';
  if (!hasDriveScope()) throw new Error(t('driveNotConnected'));
  const root = await driveFolder(CONFIG.DRIVE_FOLDER);
  const folder = await driveFolder(sub, root);
  const ext = (file.name || '').split('.').pop() || 'jpg';
  return driveUpload(file, `${name}.${ext}`, folder);
}

/** פארבינדן דרייב (גערופן פון א קנעפל). */
export function connectDrive() {
  return ensureDriveScope();
}

export { hasDriveScope };

// ---------- בילדער פון מענטשן (לשונית Photos) ----------
// די בילדער ווערן נישט אראפגעלאדן מיט אלעס — נאר ווען מען עפנט א כרטיס (כדי עס זאל זיין שנעל).
const photoCache = new Map();

// די בילדער ליגן אין דרייב ("drv:<id>" אין דער לשונית; פריער — דאס בילד אליין אינעם תא, ארבעט נאך אלץ)
async function photoData(v) {
  const s = String(v || '');
  if (!isDrvRef(s)) return s;
  await fetchImages([s.slice(4)]);
  return imageOf(s);
}
export async function getPhoto(contactId) {
  const k = String(contactId);
  if (photoCache.has(k)) return photoCache.get(k);
  const ids = await readColumn('Photos', 'A');
  const idx = ids.findIndex((v, i) => i > 0 && String(v) === k);
  const data = idx > 0 ? await photoData(await readCell(`Photos!B${idx + 1}`)) : '';
  photoCache.set(k, data);
  return data;
}

export async function savePhoto(contactId, data, driveId = '') {
  const k = String(contactId);
  const row = await findRow('Photos', k);
  const ref = data ? await storeImage(data, 'photo') : ''; // אין דרייב (ווען דער הילף ארבעט נישט — ווי פריער אינעם תא)
  const values = [Number(k), ref, nowStamp(), state.email, driveId];
  if (row) await updateRow('Photos', row, data ? values : ['', '', '', '', '']);
  else if (data) await appendRow('Photos', values);
  photoCache.set(k, data);
  await logChanges('photo', k, k, null, null, data ? 'photo' : 'photo removed');
}

/** לייענט נאר די מעסעדזשעס (פאר א שנעלע בדיקה יעדע פאר מינוט). */
export async function reloadMessages() {
  const tabs = await readTabs(['Messages', 'Tasks', 'Requests']);
  const msgs = rowsToObjects(tabs.Messages || []);
  state.headers.Messages = msgs.header;
  state.messages = msgs.objects;
  const tasks = rowsToObjects(tabs.Tasks || []);
  state.headers.Tasks = tasks.header;
  state.tasks = tasks.objects;
  // בקשות פון די גבאים — אז דער מנהל זאל זען א נייע בקשה אן "דערפרישן"
  if (tabs.Requests) {
    const rq = rowsToObjects(tabs.Requests);
    state.headers.Requests = rq.header;
    state.requests = rq.objects.filter((r) => String(r.request_id || '').trim());
  }
}

/** אלע באנוצער (מנהלים + גבאים): [{ email, name, role }] */
export function allUsers() {
  const S = state.rawSettings || {};
  const out = [];
  const add = (emails, names, role) => (S[emails] || []).forEach((e, i) => {
    const email = String(e || '').trim().toLowerCase();
    if (email && !out.some((u) => u.email === email)) out.push({ email, name: String((S[names] || [])[i] || '').trim() || email, role });
  });
  add('admin_email', 'admin_name', 'admin');
  add('gabbai_email', 'gabbai_name', 'gabbai');
  return out;
}

// ---------- צוטריט צום שיט: לויט דער רשימה אין אדמין ----------
export { pickSheet };

/** צי האט דער אתר שוין רשות צו פירן דעם צוטריט (מיר פרובירן צו לייענען ווער עס האט צוטריט). */
export async function canManageSharing() {
  if (!hasDriveScope()) return false;
  try { await sheetPermissions(); return true; } catch (err) {
    if (err.status === 403 || err.status === 404) return false;
    throw err;
  }
}

/**
 * פארגלייכט ווער עס האט צוטריט צום שיט מיט די מנהלים + גבאים אין אדמין.
 * { add: [{email,name}], remove: [{id,email}], ok: [{email,name}], owner }
 */
// חשבונות המערכת (הסקריפטים רצים בשמם) — אף פעם לא להוריד להם את הגישה
const SYSTEM_ACCOUNTS = new Set(['admin@ungvar.org', 'khalungvardatabase@gmail.com']);
export async function sharingPlan() {
  const users = allUsers();
  const perms = await sheetPermissions();
  const has = new Map(perms.filter((p) => p.type === 'user').map((p) => [p.email, p]));
  // אין "אחסון שיתופי" (Shared Drive) איז נישטא קיין owner — די מנהלים פונעם ארון זענען organizer; זיי רירט מען נישט
  const BOSS = new Set(['owner', 'organizer', 'fileOrganizer']);
  const owner = perms.find((p) => p.role === 'owner')?.email || perms.find((p) => p.role === 'organizer')?.email || '';
  const want = new Set(users.map((u) => u.email));
  // 👁 משותף רק לצפייה (או הערות) — לא יכול לשמור כלום מהאתר → צריך עריכה
  const VIEW = new Set(['reader', 'commenter']);
  const viewOnly = (u) => has.has(u.email) && VIEW.has(has.get(u.email).role);
  return {
    owner,
    ok: users.filter((u) => has.has(u.email) && !viewOnly(u)),
    upgrade: users.filter(viewOnly).map((u) => ({ ...u, id: has.get(u.email).id })),
    add: users.filter((u) => !has.has(u.email)),
    remove: perms.filter((p) => p.type === 'user' && !BOSS.has(p.role) && p.email && !want.has(p.email) && p.email !== state.email && !SYSTEM_ACCOUNTS.has(p.email)),
  };
}

/** טוט דעם פלאן: שערט מיט די נייע, נעמט צוריק פון די וואס זענען מער נישט אין דער רשימה. */
export async function applySharing(plan, { remove = true } = {}) {
  const msg = t('shareEmailMsg');
  for (const u of plan.add) await shareSheet(u.email, msg);
  for (const u of plan.upgrade || []) await setSheetRole(u.id, 'writer');
  if (remove) for (const p of plan.remove) await unshareSheet(p.id);
  await logChanges('sharing', 'sheet', '', null, null,
    `shared: ${plan.add.map((u) => u.email).join(', ') || '—'}${(plan.upgrade || []).length ? ` · view→edit: ${plan.upgrade.map((u) => u.email).join(', ')}` : ''}${remove && plan.remove.length ? ` · removed: ${plan.remove.map((p) => p.email).join(', ')}` : ''}`);
}

/** שומר רשומה כללית (חדשה או קיימת) לפי שדה ה-ID. מחזיר את ה-ID. */
export async function saveRecord(tab, idField, record) {
  const stamp = nowStamp();
  const r = { ...(await persistImages(tab, record)), updated_at: stamp, updated_by: state.email };
  delete r._row;
  if (!r[idField]) {
    const ids = (await readColumn(tab, 'A')).slice(1).map(Number).filter(Number.isFinite);
    r[idField] = Math.max(0, ...ids) + 1;
    r.created_at = stamp;
    r.created_by = state.email;
    await appendRow(tab, objectToRow(state.headers[tab], r));
  } else {
    const row = await findRow(tab, r[idField]);
    if (!row) throw new Error(t('notFound'));
    await updateRow(tab, row, objectToRow(state.headers[tab], r));
  }
  return r[idField];
}

export async function deleteRecord(tab, idField, record) {
  const row = await findRow(tab, record[idField]);
  if (row) await updateRow(tab, row, state.headers[tab].map(() => ''));
}

// ---------- מעקן קאנטאקטן: קודם אין "מיסט" (מ'קען צוריקברענגען), דערנאך — אויף אייביג ----------
async function setDeleted(c, at, by) {
  const row = await findRow('Contacts', c.contact_id);
  if (!row) throw new Error('not found');
  const o = { ...c, deleted_at: at, deleted_by: by };
  delete o._row;
  await updateRow('Contacts', row, objectToRow(state.headers.Contacts, o));
}

/** מנהל: לייגט א קאנטאקט אין מיסט. */
export async function trashContact(c) {
  if (!state.isAdmin) throw new Error(t('adminOnly'));
  await setDeleted(c, nowStamp(), state.email);
  await logChanges('contact', c.contact_id, c.contact_id, null, null, 'deleted (trash)');
}

const colLetter = (i) => { let s = ''; let n = i + 1; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

/**
 * מנהל: צוויי רעקארדס פון דעם זעלבן מענטש → איינס. keep באקומט די אויסגעקליבענע פרטים (contact, phones),
 * אלעס וואס איז געווען ביים צווייטן (נדבות, מאורעות, קשרים, ישיבה, שכר לימוד, קבלות, ארגון-הערות, בילד)
 * ווערט אריבערגעפירט צו keep, און דער צווייטער גייט אין "מיסט" (מ'קען אים צוריקברענגען).
 */
export async function mergeContactPair(keepId, dropId, contact, phones) {
  if (!state.isAdmin) throw new Error(t('adminOnly'));
  const keep = String(keepId); const drop = String(dropId);
  if (keep === drop) return;
  await saveContact({ ...contact, contact_id: keepId }, phones);
  const COLS = {
    Donations: ['contact_id'], Occasions: ['contact_id'], OrgNotes: ['contact_id'], Receipts: ['contact_id'],
    Enrollments: ['contact_id', 'parent_id'], Tuition: ['contact_id', 'payer_id'], Relations: ['contact_id_a', 'contact_id_b'], Photos: ['contact_id'],
  };
  const tabs = await readTabs(Object.keys(COLS));
  const data = [];
  Object.entries(COLS).forEach(([tab, cols]) => {
    const [head = [], ...body] = tabs[tab] || [];
    const idx = cols.map((c) => head.indexOf(c)).filter((i) => i >= 0);
    if (!idx.length) return;
    if (tab === 'Photos' && body.some((r) => String(r[idx[0]]) === keep)) return; // ער האט שוין א בילד
    const seenRel = new Set(tab === 'Relations' ? body.map((r) => `${r[head.indexOf('contact_id_a')]}|${r[head.indexOf('relation_type')]}|${r[head.indexOf('contact_id_b')]}`) : []);
    body.forEach((r, j) => {
      if (!idx.some((i) => String(r[i]) === drop)) return;
      const rowNo = j + 2;
      if (tab === 'Relations') {
        const a = String(r[head.indexOf('contact_id_a')]) === drop ? keep : String(r[head.indexOf('contact_id_a')]);
        const b = String(r[head.indexOf('contact_id_b')]) === drop ? keep : String(r[head.indexOf('contact_id_b')]);
        const k = `${a}|${r[head.indexOf('relation_type')]}|${b}`;
        // א קשר צו זיך אליין, אדער וואס איז שוין דא — אויסמעקן
        if (a === b || seenRel.has(k)) { data.push({ range: `${tab}!A${rowNo}:${colLetter(head.length - 1)}${rowNo}`, values: [head.map(() => '')] }); return; }
        seenRel.add(k);
      }
      idx.forEach((i) => { if (String(r[i]) === drop) data.push({ range: `${tab}!${colLetter(i)}${rowNo}`, values: [[Number(keep) || keep]] }); });
    });
  });
  for (let i = 0; i < data.length; i += 400) await batchUpdate(data.slice(i, i + 400));
  // רשימות: וואו ער איז צוגעלייגט / ארויסגענומען מיט דער האנט — יעצט דער וואס בלייבט
  for (const l of state.savedLists || []) {
    let cr; try { cr = JSON.parse(l.criteria || '{}'); } catch { continue; }
    if (!cr || typeof cr !== 'object') continue;
    let changed = false;
    ['add', 'remove'].forEach((k) => {
      if (!Array.isArray(cr[k])) return;
      const seen = new Set();
      const idOf = (e) => String(e && typeof e === 'object' ? e.id : e);
      cr[k] = cr[k].map((e) => { if (idOf(e) !== drop) return e; changed = true; return e && typeof e === 'object' ? { ...e, id: keep } : keep; })
        .filter((e) => { const id = idOf(e); if (seen.has(id)) { changed = true; return false; } seen.add(id); return true; });
    });
    if (Array.isArray(cr.manual) && cr.manual.some((x) => String(x) === drop)) {
      cr.manual = [...new Set(cr.manual.map((x) => (String(x) === drop ? (Number(keep) || keep) : x)))]; changed = true;
    }
    if (changed) { try { await saveSavedList({ ...l, criteria: JSON.stringify(cr) }); } catch { /* נישט קריטיש */ } }
  }
  const dropC = state.contacts.find((c) => String(c.contact_id) === drop);
  if (dropC) await setDeleted(dropC, nowStamp(), state.email);
  await logChanges('contact', keep, keep, null, null, `merged #${drop} into #${keep}`);
  await logChanges('contact', drop, drop, null, null, `merged into #${keep} (trash)`);
}

/** מנהל: ברענגט צוריק פון מיסט. */
export async function restoreContact(c) {
  if (!state.isAdmin) throw new Error(t('adminOnly'));
  await setDeleted(c, '', '');
  await logChanges('contact', c.contact_id, c.contact_id, null, null, 'restored');
}

/**
 * מנהל: מעקט אויף אייביג. די נדבות בלייבן (מיטן נאמען, אן דעם קאנטאקט) — די געלט-היסטאריע פארלירט זיך נישט;
 * טעלעפאנען, בילד, קשרים און מאורעות ווערן אויסגעמעקט.
 */
export async function purgeContact(c, nameHe) {
  if (!state.isAdmin) throw new Error(t('adminOnly'));
  const id = String(c.contact_id);
  for (const d of state.donations.filter((x) => String(x.contact_id) === id)) {
    const row = await findRow('Donations', d.donation_id);
    const o = { ...d, contact_id: '', donor_name: d.donor_name || nameHe };
    delete o._row;
    if (row) await updateRow('Donations', row, objectToRow(state.headers.Donations, o));
  }
  for (const o of state.occasions.filter((x) => String(x.contact_id) === id)) {
    const row = await findRow('Occasions', o.occasion_id);
    if (row) await updateRow('Occasions', row, state.headers.Occasions.map(() => ''));
  }
  const relIds = await readColumn('Relations', 'A');
  for (const r of state.relations.filter((x) => String(x.contact_id_a) === id || String(x.contact_id_b) === id)) {
    const idx = relIds.findIndex((v, i) => i > 0 && String(v) === String(r.relation_id));
    if (idx > 0) await updateRow('Relations', idx + 1, state.headers.Relations.map(() => ''));
  }
  const pRow = await findRow('Phones', id).catch(() => null);
  if (pRow) await updateRow('Phones', pRow, state.headers.Phones.map(() => ''));
  const phRow = await findRow('Photos', id).catch(() => null);
  if (phRow) await updateRow('Photos', phRow, ['', '', '', '', '']);
  photoCache.delete(id);
  const row = await findRow('Contacts', id);
  if (row) await updateRow('Contacts', row, state.headers.Contacts.map(() => ''));
  await logChanges('contact', id, id, null, null, `deleted forever: ${nameHe}`);
}

/** שומר רשימה (חדשה או קיימת). מחזיר את ה-list_id. */
export async function saveSavedList(list) {
  const stamp = nowStamp();
  const l = { ...list, updated_at: stamp, updated_by: state.email };
  delete l._row;
  if (!l.list_id) {
    const ids = (await readColumn('SavedLists', 'A')).slice(1).map(Number).filter(Number.isFinite);
    l.list_id = Math.max(0, ...ids) + 1;
    l.created_at = stamp;
    l.created_by = state.email;
    await appendRow('SavedLists', objectToRow(state.headers.SavedLists, l));
  } else {
    const row = await findRow('SavedLists', l.list_id);
    if (!row) throw new Error(t('notFound'));
    await updateRow('SavedLists', row, objectToRow(state.headers.SavedLists, l));
  }
  return l.list_id;
}

export async function deleteSavedList(list) {
  const row = await findRow('SavedLists', list.list_id);
  if (row) await updateRow('SavedLists', row, state.headers.SavedLists.map(() => ''));
}

/** שומר קאמפיין (חדש או קיים, לפי השם המלא). */
export async function saveCampaign(campaign) {
  const stamp = nowStamp();
  const existing = state.campaigns.find((c) => c.campaign === campaign.campaign);
  const c = { ...(existing || { created_at: stamp, created_by: state.email }), ...campaign, updated_at: stamp, updated_by: state.email };
  delete c._row;
  const row = existing ? await findRow('Campaigns', c.campaign) : null;
  if (row) await updateRow('Campaigns', row, objectToRow(state.headers.Campaigns, c));
  else await appendRow('Campaigns', objectToRow(state.headers.Campaigns, c));
}

/** א יערליכער קאמפיין (די "סעריע"): לייגט צו אדער פארריכט לויט נאמען. */
export async function saveYearly(y) {
  const stamp = nowStamp();
  const existing = state.yearly.find((x) => x.series === y.series);
  const o = { ...(existing || { created_at: stamp, created_by: state.email, active: true }), ...y, updated_at: stamp, updated_by: state.email };
  delete o._row;
  const row = existing ? await findRow('YearlyCampaigns', o.series) : null;
  const so = await persistImages('YearlyCampaigns', o);
  if (row) await updateRow('YearlyCampaigns', row, objectToRow(state.headers.YearlyCampaigns, so));
  else await appendRow('YearlyCampaigns', objectToRow(state.headers.YearlyCampaigns, so));
  await logChanges('yearly', o.series, '', existing || {}, o);
}

// ---------- קבלות און Invoices ----------
export function orgDetailsOf(org) {
  return state.orgDetails.find((o) => o.org === org) || null;
}

/** היט אפ די פרטים פון א ארגון (פאר די קבלות). */
export async function saveOrgDetails(d) {
  const stamp = nowStamp();
  const existing = orgDetailsOf(d.org);
  const o = { ...(existing || {}), ...d, updated_at: stamp, updated_by: state.email };
  delete o._row;
  const row = existing ? await findRow('OrgDetails', o.org) : null;
  const so = await persistImages('OrgDetails', o);
  if (row) await updateRow('OrgDetails', row, objectToRow(state.headers.OrgDetails, so));
  else await appendRow('OrgDetails', objectToRow(state.headers.OrgDetails, so));
  await logChanges('orgDetails', o.org, '', existing || {}, o);
}

/** א שליסל וואס באשרייבט א דאקומענט — כדי ביים נאכאמאל דרוקן זאל עס האבן דעם זעלבן נומער. */
const docKey = (kind, org, ids, period, who) => [kind, org, [...ids].map(String).sort().join(','), period || '', who || ''].join('|');

/** געפינט א קבלה וואס איז שוין ארויסגעגעבן פאר די זעלבע נדבות. */
/** די פרטים פון א קבלה (סארט, טעקס, חתימה, תמורה) */
export function metaOfReceipt(r) { try { return JSON.parse(r?.meta || '{}'); } catch { return {}; } }
export function findIssued(kind, org, ids, period, who) {
  const k = docKey(kind, org, ids, period, who);
  return state.receipts.find((r) => !isTrueVal(r.void)
    && docKey(r.kind, r.org, String(r.donation_ids || '').split(',').filter(Boolean), r.period, r.contact_id || r.donor_name) === k) || null;
}
const isTrueVal = (v) => v === true || String(v).toUpperCase() === 'TRUE';

/**
 * גיט ארויס דאקומענטן (אדער גיט צוריק דעם אלטן נומער ווען ס'איז שוין דא).
 * docs = [{ kind, org, contact_id, donor_name, ids, amount, period }] → די זעלבע מיט receipt_no
 * נומערן: איין רצף פאר אלע קבלות פון 1001; Invoices: INV-1001 — באזונדער.
 */
export async function issueDocs(docs) {
  const fresh = (await readColumn('Receipts', 'A')).slice(1).map(String);
  const used = new Set([...fresh, ...state.receipts.map((r) => String(r.receipt_no))]);
  // איין רצף פאר אלע קבלות (אלע מוסדות, אלע סארטן) פון 1001; Invoices: INV-1001...
  const next = (inv) => {
    let n = 1000;
    used.forEach((no) => {
      const m = inv ? String(no).match(/^INV-(\d+)$/) : String(no).match(/^(\d+)$/);
      if (m && Number(m[1]) > n) n = Number(m[1]);
    });
    const no = inv ? `INV-${n + 1}` : String(n + 1);
    used.add(no);
    return no;
  };
  const stamp = nowStamp();
  const rows = [];
  const added = []; // ווען דאס שרייבן פאלט — ארויס פון זכרון (נישט קיין "קבלה" וואס איז נישטא אין גיליון)
  const undo = () => { state.receipts = state.receipts.filter((r) => !added.includes(r)); };
  let out;
  try {
  out = docs.map((d) => {
    const who = d.contact_id || d.donor_name;
    const old = findIssued(d.kind, d.org, d.ids, d.period, who);
    if (old) { const sm = metaOfReceipt(old); return { ...d, receipt_no: old.receipt_no, issued_at: old.issued_at, reprint: true, meta: Object.keys(sm).length ? sm : d.meta }; }
    // א נדבה וואס איז שוין אויף אן אנדער קבלה — נישט קיין צווייטע קבלה (מ'דארף ערשט בטל'ן די אלטע)
    if (d.kind === 'receipt' || d.kind === 'tuition') {
      const clash = state.receipts.find((r) => !isTrueVal(r.void) && (r.kind === 'receipt' || r.kind === 'tuition')
        && String(r.donation_ids || '').split(',').some((x) => d.ids.map(String).includes(x)));
      if (clash) throw new Error(t('rcOverlap', { no: clash.receipt_no }));
    }
    const no = next(d.kind === 'invoice');
    const rec = {
      receipt_no: no, kind: d.kind, org: d.org, contact_id: d.contact_id || '', donor_name: d.contact_id ? '' : (d.donor_name || ''),
      donation_ids: d.ids.join(','), amount: d.amount, period: d.period || '', issued_at: stamp, issued_by: state.email, void: '', note: d.note || '',
      meta: d.meta ? JSON.stringify(d.meta) : '',
    };
    rows.push(objectToRow(state.headers.Receipts, rec));
    state.receipts.push(rec); added.push(rec);
    return { ...d, receipt_no: no, issued_at: stamp, reprint: false };
  });
  if (rows.length) await appendRows('Receipts', rows);
  } catch (err) { undo(); throw err; }
  return out;
}

/** בטל א קבלה (מ'מעקט נישט — מ'צייכנט "void"). */
export async function voidReceipt(no) {
  if (!state.isAdmin) throw new Error(t('adminOnly'));
  const row = await findRow('Receipts', no);
  const r = state.receipts.find((x) => x.receipt_no === no);
  if (row && r) await updateRow('Receipts', row, objectToRow(state.headers.Receipts, { ...r, void: true }));
}

/** מנהל בלבד: מעקט א יערליכן קאמפיין (נאר ווען ס'איז נישטא קיין נדבות). */
export async function deleteYearly(series) {
  if (!state.isAdmin) throw new Error(t('adminOnly'));
  const row = await findRow('YearlyCampaigns', series);
  if (row) await updateRow('YearlyCampaigns', row, state.headers.YearlyCampaigns.map(() => ''));
  await logChanges('yearly', series, '', null, null, 'deleted');
}

/** מנהל בלבד: מעקט א קאמפיין-שורה (איינמאליג, אדער סעטינגס פון איין יאר). */
export async function deleteCampaign(name) {
  if (!state.isAdmin) throw new Error(t('adminOnly'));
  const row = await findRow('Campaigns', name);
  if (row) await updateRow('Campaigns', row, state.headers.Campaigns.map(() => ''));
  await logChanges('campaign', name, '', null, null, 'deleted');
}

/** מנהל בלבד: מוחק תרומה (מנקה את השורה בגליון). */
export async function deleteDonation(donation) {
  if (!state.isAdmin) throw new Error(t('adminOnly'));
  const row = await findRow('Donations', donation.donation_id);
  if (row) await updateRow('Donations', row, state.headers.Donations.map(() => ''));
  await logChanges('donation', donation.donation_id, donation.contact_id, null, null, `deleted: $${donation.amount_usd}`);
}

// ---------- לשונית "ארגון": תיבות טקסט ----------
export const MAX_ORG_NOTES = 100;

/** שומר תיבה (חדשה או קיימת). */
export async function saveOrgNote(note) {
  const stamp = nowStamp();
  const n = { ...note, updated_at: stamp, updated_by: state.email };
  delete n._row;
  if (!n.note_id) {
    const mine = state.orgNotes.filter((x) => String(x.contact_id) === String(n.contact_id));
    if (mine.length >= MAX_ORG_NOTES) throw new Error(t('orgNotesMax', { n: MAX_ORG_NOTES }));
    const ids = (await readColumn('OrgNotes', 'A')).slice(1).map(Number).filter(Number.isFinite);
    n.note_id = Math.max(0, ...ids) + 1;
    n.created_at = stamp;
    n.created_by = state.email;
    await appendRow('OrgNotes', objectToRow(state.headers.OrgNotes, n));
    await logChanges('orgnote', n.note_id, n.contact_id, {}, { text: n.text });
  } else {
    const row = await findRow('OrgNotes', n.note_id);
    if (!row) throw new Error(t('notFound'));
    await updateRow('OrgNotes', row, objectToRow(state.headers.OrgNotes, n));
    const before = state.orgNotes.find((x) => String(x.note_id) === String(n.note_id)) || {};
    await logChanges('orgnote', n.note_id, n.contact_id, { text: before.text }, { text: n.text });
  }
  return n.note_id;
}

export async function deleteOrgNote(note) {
  const row = await findRow('OrgNotes', note.note_id);
  if (row) await updateRow('OrgNotes', row, state.headers.OrgNotes.map(() => ''));
  await logChanges('orgnote', note.note_id, note.contact_id, { text: note.text }, { text: '' });
}

// ---------- מאורעות (יארצייט, געבורטסטאג...) ----------
/** שומר מאורע (חדש או קיים). מחזיר את ה-occasion_id. */
export async function saveOccasion(occasion) {
  const stamp = nowStamp();
  const o = { ...occasion, updated_at: stamp, updated_by: state.email };
  delete o._row;
  if (!o.occasion_id) {
    const ids = (await readColumn('Occasions', 'A')).slice(1).map(Number).filter(Number.isFinite);
    o.occasion_id = Math.max(0, ...ids) + 1;
    o.created_at = stamp;
    o.created_by = state.email;
    await appendRow('Occasions', objectToRow(state.headers.Occasions, o));
    await logChanges('occasion', o.occasion_id, o.contact_id, null, null, `created: ${o.occasion_type} ${o.person_name}`);
  } else {
    const row = await findRow('Occasions', o.occasion_id);
    if (!row) throw new Error(t('notFound'));
    await updateRow('Occasions', row, objectToRow(state.headers.Occasions, o));
    const before = state.occasions.find((x) => String(x.occasion_id) === String(o.occasion_id)) || {};
    await logChanges('occasion', o.occasion_id, o.contact_id, before, o);
  }
  return o.occasion_id;
}

/** מוחק מאורע (מנקה את השורה בגליון). */
export async function deleteOccasion(occasion) {
  const row = await findRow('Occasions', occasion.occasion_id);
  if (row) await updateRow('Occasions', row, state.headers.Occasions.map(() => ''));
  await logChanges('occasion', occasion.occasion_id, occasion.contact_id, null, null, `deleted: ${occasion.occasion_type} ${occasion.person_name}`);
}

// ---------- קשרים משפחתיים ----------
// שורה (A, "טאטע פון", B) פירושה: A הוא הטאטע של B. הקשר ההפוך (B, "זון פון", A) נוצר אוטומטית.

function sameRel(r, a, type, b) {
  return String(r.contact_id_a) === String(a) && r.relation_type === type && String(r.contact_id_b) === String(b);
}

export async function addRelation(a, type, b) {
  const ids = (await readColumn('Relations', 'A')).slice(1).map(Number).filter(Number.isFinite);
  let next = Math.max(0, ...ids) + 1;
  const reverse = state.relationReverse[type];
  const rows = [[a, type, b]];
  if (reverse && !state.relations.some((r) => sameRel(r, b, reverse, a))) rows.push([b, reverse, a]);
  for (const [x, ty, y] of rows) {
    if (state.relations.some((r) => sameRel(r, x, ty, y))) continue;
    await appendRow('Relations', objectToRow(state.headers.Relations,
      { relation_id: next, contact_id_a: x, relation_type: ty, contact_id_b: y }));
    await logChanges('relation', next, x, null, null, `+ ${ty} #${y}`);
    next += 1;
  }
}

/** מוחק קשר ואת הקשר ההפוך שלו (מנקה את השורות בגליון). */
export async function removeRelation(rel) {
  const reverse = state.relationReverse[rel.relation_type];
  const targets = state.relations.filter((r) => r === rel
    || (reverse && sameRel(r, rel.contact_id_b, reverse, rel.contact_id_a)));
  const ids = await readColumn('Relations', 'A');
  for (const r of targets) {
    const idx = ids.findIndex((v, i) => i > 0 && String(v) === String(r.relation_id));
    if (idx > 0) await updateRow('Relations', idx + 1, state.headers.Relations.map(() => ''));
    await logChanges('relation', r.relation_id, r.contact_id_a, null, null, `− ${r.relation_type} #${r.contact_id_b}`);
  }
}

/** מנהל בלבד: מוסיף ערך חדש לרשימה בלשונית Lists. */
export async function addListValue(listName, value) {
  if (!state.isAdmin) throw new Error(t('adminOnly'));
  const tabs = await readTabs(['Lists']);
  const rows = tabs.Lists;
  const col = rows[0].indexOf(listName);
  if (col < 0) throw new Error(t('listMissing', { name: listName }));
  let r = 1;
  while (r < rows.length && String(rows[r][col] ?? '').trim()) r += 1;
  await updateCell(`Lists!${columnLetter(col)}${r + 1}`, value);
  state.lists[listName] = [...(state.lists[listName] || []), value];
}

/**
 * מנהל בלבד: כותב מחדש עמודות שלמות בלשונית Lists. columns = { header: [ערכים...] }.
 * עמודות שקשורות זו לזו (title_he + title_he_default_en וכו') נשלחות יחד, באותו סדר שורות.
 */
export async function saveListColumns(columns) {
  if (!state.isAdmin) throw new Error(t('adminOnly'));
  const rows = (await readTabs(['Lists'])).Lists;
  const header = rows[0] || [];
  for (const [name, values] of Object.entries(columns)) {
    let col = header.indexOf(name);
    if (col < 0) { // עמודה חדשה — בסוף
      col = header.length;
      header.push(name);
      await updateCell(`Lists!${columnLetter(col)}1`, name);
    }
    const oldLen = rows.slice(1).reduce((n, r, i) => (String(r[col] ?? '').trim() ? i + 1 : n), 0);
    const len = Math.max(oldLen, values.length, 1);
    const out = Array.from({ length: len }, (_, i) => [values[i] ?? '']);
    const L = columnLetter(col);
    await updateRange(`Lists!${L}2:${L}${len + 1}`, out);
  }
}

/** מנהל בלבד: כותב מחדש עמודות שלמות בלשונית Settings (מנהלים, גבאים). */
export async function saveSettingsColumns(columns) {
  if (!state.isAdmin) throw new Error(t('adminOnly'));
  const rows = (await readTabs(['Settings'])).Settings;
  const header = rows[0] || [];
  for (const [name, values] of Object.entries(columns)) {
    let col = header.indexOf(name);
    if (col < 0) {
      col = header.length;
      header.push(name);
      await updateCell(`Settings!${columnLetter(col)}1`, name);
    }
    const oldLen = rows.slice(1).reduce((n, r, i) => (String(r[col] ?? '').trim() ? i + 1 : n), 0);
    const len = Math.max(oldLen, values.length, 1);
    const L = columnLetter(col);
    await updateRange(`Settings!${L}2:${L}${len + 1}`, Array.from({ length: len }, (_, i) => [values[i] ?? '']));
  }
}

/** דער נאמען פון א מנהל / גבאי לויט זיין אימעיל (פון Settings); אויב נישטא — דער אימעיל. */
export function displayName(email) {
  const e = String(email || '').trim().toLowerCase();
  if (!e) return '';
  if (e === 'database') return t('byDatabase'); // די אלטע רשימות וואס זענען אריינגעלייגט געווארן אין אנהייב
  const S = state.rawSettings || {};
  const find = (emails, names) => {
    const i = (S[emails] || []).findIndex((x) => String(x).trim().toLowerCase() === e);
    return i >= 0 ? String((S[names] || [])[i] || '').trim() : '';
  };
  return find('admin_email', 'admin_name') || find('gabbai_email', 'gabbai_name') || email;
}

export function rawSettingsColumn(name) {
  return state.rawSettings?.[name] || [];
}

/** הערכים הגולמיים של עמודה (כולל שורות ריקות באמצע, כדי לשמור על ההתאמה בין עמודות). */
export function rawListColumn(name) {
  return state.rawLists?.[name] || [];
}

function columnLetter(index) {
  let s = '';
  let n = index + 1;
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

// די ערשטע רשימות (ביז 19 אקט' 2026, 03:00) זענען אריינגעלייגט געווארן דורכן בעל הבית אלס "דאטאבייס" — נישט ווי זיינע אייגענע.
// ווען מ'היט אפ א רעקארד ווערט "database" געשריבן אין גיליון.
const LEGACY_UNTIL = '2026-10-19 03:00';
function markLegacy() {
  const owner = String((state.rawSettings?.admin_email || [])[0] || '').toLowerCase();
  if (!owner) return;
  const fix = (r) => {
    if (String(r.created_by || '').toLowerCase() === owner && String(r.created_at || '') < LEGACY_UNTIL) r.created_by = 'database';
    if (String(r.updated_by || '').toLowerCase() === owner && String(r.updated_at || '') < LEGACY_UNTIL) r.updated_by = 'database';
  };
  [state.contacts, state.trash, state.donations, state.occasions].forEach((list) => (list || []).forEach(fix));
}

// ---------- בילדער: איבערפירן פונעם גיליון צו דרייב (איינמאל, דער בעל הבית) ----------
const colA1 = (i) => { let s = ''; let n = i + 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

/** פירט איבער יעדעס בילד וואס שטייט נאך אינעם גיליון (data:) צו דרייב ("drv:<id>"). גיט צוריק וויפל. */
export async function migrateImagesToDrive(onProgress = () => {}) {
  const { IMG_FIELDS, isDrv } = await import('./images.js');
  const tabs = await readTabs(Object.keys(IMG_FIELDS));
  let moved = 0;
  for (const [tab, fields] of Object.entries(IMG_FIELDS)) {
    const { header, objects } = rowsToObjects(tabs[tab] || []);
    for (const o of objects) {
      const p = await persistImages(tab, o);
      const data = [];
      fields.forEach((f) => {
        if (p[f] === o[f] || !isDrv(p[f])) return;
        moved++;
        [f, `${f}_2`, `${f}_3`].forEach((k) => {
          const j = header.indexOf(k);
          if (j >= 0 && (k === f || o[k])) data.push({ range: `${tab}!${colA1(j)}${o._row}`, values: [[k === f ? p[f] : '']] });
        });
      });
      if (data.length) { await batchUpdate(data); onProgress(moved); }
    }
  }
  moved += await migratePhotosToDrive(Infinity, (k) => onProgress(moved + k));
  if (moved) await logChanges('images', 'drive', '', null, null, `moved ${moved} images to Drive`);
  return moved;
}

// ---------- 📸 רשימות משתתפים: די פנים (לשונית FaceShots) — ווערט געלאדן נאר ווען מ'דארף ----------
export async function loadFaceShots() {
  const tabs = await readTabs(['FaceShots']);
  const fs = rowsToObjects(tabs.FaceShots || [['face_id']]);
  state.headers.FaceShots = fs.header;
  state.faceShots = fs.objects.filter((x) => String(x.face_id || '').trim());
  return state.faceShots;
}
export async function appendFaceShots(list) {
  if (!list.length) return;
  if (!state.headers.FaceShots?.length) await loadFaceShots();
  const stamp = nowStamp();
  await appendRows('FaceShots', list.map((o) => objectToRow(state.headers.FaceShots, { ...o, created_at: stamp, created_by: state.email })));
}
/** טוישט א פנים (באשטעטיגט / איבערגעשפרונגען...). די שורה ווערט געפונען לויט face_id */
export async function updateFaceShot(o) {
  const row = await findRow('FaceShots', o.face_id);
  if (!row) throw new Error(t('notFound'));
  const rec = { ...o };
  delete rec._row;
  await updateRow('FaceShots', row, objectToRow(state.headers.FaceShots, rec));
}
export async function clearFaceShots(list) {
  const ids = await readColumn('FaceShots', 'A');
  const data = [];
  list.forEach((o) => {
    const idx = ids.findIndex((v, i) => i > 0 && String(v) === String(o.face_id));
    if (idx > 0) data.push({ range: `FaceShots!A${idx + 1}`, values: [state.headers.FaceShots.map(() => '')] });
  });
  if (data.length) await batchUpdate(data);
}
/** אלע בילדער פון די כרטיסן (פאר פארשלאגן א נאמען) → Map(contact_id → data) */
export async function loadAllPhotos() {
  const tabs = await readTabs(['Photos']);
  const rows = (tabs.Photos || []).slice(1).filter((r) => r[0] && r[1]);
  const drv = rows.map((r) => String(r[1])).filter(isDrvRef).map((x) => x.slice(4));
  if (drv.length) await fetchImages(drv); // פון דעם קעש אויפן קאמפיוטער; נאר נייע פון דרייב
  const m = new Map();
  rows.forEach((r) => {
    const v = String(r[1]);
    const d = isDrvRef(v) ? imageOf(v) : v;
    if (d.startsWith('data:')) m.set(String(r[0]), d);
  });
  return m;
}
/** די בילדער פון די כרטיסן (לשונית Photos) → דרייב; אינעם תא בלייבט נאר "drv:<id>". max = וויפל אויף איינמאל */
export async function migratePhotosToDrive(max = Infinity, onProgress = () => {}) {
  const tabs = await readTabs(['Photos']);
  const rows = tabs.Photos || [];
  let moved = 0;
  for (let i = 1; i < rows.length && moved < max; i += 1) {
    const [id, v] = rows[i];
    if (!id || !String(v || '').startsWith('data:')) continue;
    // eslint-disable-next-line no-await-in-loop
    const ref = await storeImage(String(v), 'photo');
    if (!isDrvRef(ref)) break; // דער הילף ארבעט נישט — שפעטער
    // eslint-disable-next-line no-await-in-loop
    const row = await findRow('Photos', id); // די שורה יעצט (נישט פון פריער)
    if (!row) continue;
    // eslint-disable-next-line no-await-in-loop
    await updateCell(`Photos!B${row}`, ref);
    moved += 1; onProgress(moved);
  }
  return moved;
}
/** 📸 דער "לערנען": פאר יעדן מענטש ביז 10 פארשידענע טביעות פנים (לשונית FaceLearn) */
export async function loadFaceLearn() {
  const tabs = await readTabs(['FaceLearn']);
  const fl = rowsToObjects(tabs.FaceLearn || [['contact_id']]);
  state.headers.FaceLearn = fl.header;
  state.faceLearn = fl.objects.filter((x) => String(x.contact_id || '').trim());
  return state.faceLearn;
}
export async function saveFaceLearn(rec) {
  if (!state.headers.FaceLearn?.length) await loadFaceLearn();
  const r = { ...rec, updated_at: nowStamp(), updated_by: state.email };
  delete r._row;
  const row = await findRow('FaceLearn', r.contact_id);
  if (row) await updateRow('FaceLearn', row, objectToRow(state.headers.FaceLearn, r));
  else await appendRow('FaceLearn', objectToRow(state.headers.FaceLearn, r));
}
/** א סך קאנטאקטן מיט אמאל: changes = [{ c, set: { field: value } }] — נאר די פעלדער, אין איין שיקונג (מיט היסטאריע) */
/** ID → שורה אין Contacts, לויט דעם גיליון יעצט (נישט פון דעם לעצטן לאדן) */
export async function contactRows() {
  const ids = await readColumn('Contacts', 'A');
  const m = new Map();
  ids.forEach((v, i) => { if (i > 0 && String(v).trim() && !m.has(String(v))) m.set(String(v), i + 1); });
  return m;
}
/**
 * ✏️ עריכה כמו אקסל ברשימה: כותב רק את התאים שהשתנו (לא שורה שלמה — שלא ידרוס שינוי של מישהו אחר בשדה אחר).
 * list = [{ id, contact: {field: value}, phones: {field: value} }]. מעדכן גם את הנתונים המקומיים + יומן השינויים.
 */
export async function saveCellEdits(list) {
  if (!state.isAllowed) throw new Error(t('adminOnly'));
  const at = nowStamp();
  const hc = state.headers.Contacts || []; const hp = state.headers.Phones || [];
  const cIds = (await readColumn('Contacts', 'A')).map(String);
  const needP = list.some((x) => Object.keys(x.phones || {}).length);
  const pIds = needP ? (await readColumn('Phones', 'A')).map(String) : [];
  const data = []; const newPhones = []; const hist = []; const done = [];
  list.forEach(({ id, contact = {}, phones = {} }) => {
    const key = String(id);
    const c = state.contacts.find((x) => String(x.contact_id) === key);
    const row = cIds.indexOf(key);
    if (!c || row < 1) return;
    const cell = (tab, hdr, r, k, v) => { const i = hdr.indexOf(k); if (i >= 0) data.push({ range: `${tab}!${colLetter(i)}${r}`, values: [[v]] }); };
    const ck = Object.keys(contact).filter((k) => hc.includes(k));
    if (ck.length) {
      ck.forEach((k) => { cell('Contacts', hc, row + 1, k, contact[k]); hist.push([at, state.email, 'contact', key, key, k, String(c[k] ?? ''), String(contact[k])]); });
      cell('Contacts', hc, row + 1, 'updated_at', at); cell('Contacts', hc, row + 1, 'updated_by', state.email);
    }
    const pk = Object.keys(phones).filter((k) => hp.includes(k));
    const pb = state.phones.get(key) || {};
    if (pk.length) {
      const prow = pIds.indexOf(key);
      if (prow > 0) pk.forEach((k) => cell('Phones', hp, prow + 1, k, phones[k]));
      else newPhones.push(objectToRow(hp, { ...pb, ...phones, contact_id: Number(key) || key }));
      pk.forEach((k) => hist.push([at, state.email, 'phones', key, key, k, String(pb[k] ?? ''), String(phones[k])]));
    }
    done.push({ c, contact: Object.fromEntries(ck.map((k) => [k, contact[k]])), phones: Object.fromEntries(pk.map((k) => [k, phones[k]])), key, pb });
  });
  for (let i = 0; i < data.length; i += 400) await batchUpdate(data.slice(i, i + 400));
  if (newPhones.length) await appendRows('Phones', newPhones);
  if (hist.length) { try { await appendRows('History', hist); historyCache = null; } catch { /* נישט קריטיש */ } }
  done.forEach(({ c, contact, phones, key, pb }) => {
    if (Object.keys(contact).length) Object.assign(c, contact, { updated_at: at, updated_by: state.email });
    if (Object.keys(phones).length) state.phones.set(key, { ...pb, ...phones, contact_id: pb.contact_id ?? key });
  });
  return done.length;
}

/** 📝 מוסיף שורה לשדה "הערות" (Phones.comments) — קורא את התא מהגיליון, לא מוחק מה שכבר כתוב, ולא מוסיף פעמיים */
export async function appendComment(cid, text) {
  const id = String(cid); const add = String(text || '').trim(); if (!add) return false;
  const ci = (state.headers.Phones || []).indexOf('comments'); if (ci < 0) return false;
  const row = await findRow('Phones', id);
  let nv = add;
  if (!row) await appendRow('Phones', objectToRow(state.headers.Phones, { contact_id: id, comments: add }));
  else {
    const a1 = `Phones!${columnLetter(ci)}${row}`;
    const cur = String((await readCell(a1)) ?? '');
    if (cur.includes(add.replace(/^אלטע רשימה: /, ''))) return false;
    nv = cur.trim() ? `${cur.trim()} | ${add}` : add;
    await updateCell(a1, nv);
  }
  const p = state.phones.get(id); if (p) p.comments = nv; else state.phones.set(id, { contact_id: id, comments: nv });
  return true;
}

export function areaFor(c) {
  return detectArea(state.areas || [], { zip: c.zip, city: c.city, country: c.country, state: c.state, address: c.address });
}
function liveAreas() { if (!(state.areas || []).length) return; (state.contacts || []).forEach((c) => { c.area = areaFor(c); }); }

export async function bulkSetContactFields(changes, note = '') {
  const hdr = state.headers.Contacts || [];
  const data = []; const hist = []; const at = nowStamp();
  // די שורה לויט דעם ID אין גיליון יעצט (נישט פון דעם לעצטן לאדן — שורות קענען זיך אריבערגערוקט האבן)
  const cIds = (await readColumn('Contacts', 'A')).map(String);
  changes.forEach(({ c, set }) => {
    const idx = c ? cIds.indexOf(String(c.contact_id)) : -1;
    if (idx < 1) return;
    const row = idx + 1;
    Object.entries(set).forEach(([k, v]) => {
      const i = hdr.indexOf(k);
      if (i < 0) return;
      data.push({ range: `Contacts!${colLetter(i)}${row}`, values: [[v]] });
      if (k !== 'tags') hist.push([at, state.email, 'contact', String(c.contact_id), String(c.contact_id), k, String(c[k] ?? ''), String(v)]);
    });
    if (note) hist.push([at, state.email, 'contact', String(c.contact_id), String(c.contact_id), '*', '', note]);
  });
  for (let i = 0; i < data.length; i += 400) await batchUpdate(data.slice(i, i + 400));
  if (hist.length) { try { await appendRows('History', hist); historyCache = null; } catch { /* היסטאריע — נישט קריטיש */ } }
}
