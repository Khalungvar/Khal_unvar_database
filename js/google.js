// לוגאין עם גוגל וגישה לגוגל שיטס.
// גוגל נותנת "מפתח כניסה" (טוקן) שתקף שעה אחת. שומרים אותו בדפדפן עד שהוא פג,
// כדי שרענון של הדף לא ידרוש התחברות מחדש. אחרי שעה מבקשים לחיצה אחת לחידוש.
import { CONFIG, SCOPES, DRIVE_SCOPE, GMAIL_SCOPE } from './config.js';

const STORE = 'khal-auth';
let tokenClient = null;
let accessToken = null;
let expiresAt = 0;
let hintEmail = '';
let onExpire = null;
let expireTimer = null;
let grantedScopes = '';
let silentMode = false;
/** ביים ארויפלאדן פונעם בלאט: א פארפאלענער טאקען → צוריק צום לאגאין, אן א פאפ-אפ */
export function setSilent(v) { silentMode = v; }

function save() {
  try { localStorage.setItem(STORE, JSON.stringify({ accessToken, expiresAt, hintEmail, grantedScopes })); } catch { /* ignore */ }
}

function restore() {
  try {
    const d = JSON.parse(localStorage.getItem(STORE) || '{}');
    hintEmail = d.hintEmail || '';
    grantedScopes = d.grantedScopes || '';
    if (d.accessToken && d.expiresAt > Date.now() + 60_000) {
      accessToken = d.accessToken;
      expiresAt = d.expiresAt;
    }
  } catch { /* ignore */ }
}

function scheduleExpire() {
  clearTimeout(expireTimer);
  if (!expiresAt) return;
  // דקה לפני שהטוקן פג — מודיעים לממשק, שיבקש לחיצה לחידוש
  expireTimer = setTimeout(() => onExpire?.(), Math.max(0, expiresAt - Date.now() - 60_000));
}

// ---------- 🔐 מכשיר קבוע (טאבלט המסוף) ----------
// אחרי "חיבור קבוע": אין כניסה לגוגל ואין שעה. כל קריאה לגיליון עוברת דרך השרת שלנו (Apps Script) עם מפתח של המכשיר.
// מנהל יכול לנתק את המכשיר מהמחשב (ניהול › גישה לשיט › טאבלטים).
const DEV_STORE = 'tm-device';
let device = null;
try { device = JSON.parse(localStorage.getItem(DEV_STORE) || 'null'); } catch { device = null; }
export const deviceMode = () => Boolean(device && device.key);
export const deviceInfo = () => device;
export function setDevice(d) {
  device = d && d.key ? d : null;
  try { if (device) localStorage.setItem(DEV_STORE, JSON.stringify(device)); else localStorage.removeItem(DEV_STORE); } catch { /* ignore */ }
}
async function devCall(body) {
  const res = await fetch(CONFIG.MOSAD_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, token: `dev:${device.key}` }) });
  const r = await res.json();
  if (r.error) {
    const e = new Error(r.error); e.status = r.error === 'not-signed-in' ? 401 : 403;
    if (r.error === 'not-signed-in') setDevice(null); // המכשיר נותק מהמחשב — בפעם הבאה: מסך הכניסה הרגיל
    throw e;
  }
  return r;
}
/** במצב מכשיר: Sheets דרך השרת; אימייל = מי שחיבר את המכשיר; שאר גוגל — לא זמין */
async function devFetch(url, options = {}) {
  if (url.startsWith('https://www.googleapis.com/oauth2/v3/userinfo')) return { email: device.as || '' };
  if (!url.startsWith('https://sheets.googleapis.com/')) { const e = new Error('device-mode'); e.status = 403; throw e; }
  const method = options.method || 'GET';
  const r = await devCall({ action: 'devProxy', url, method, body: typeof options.body === 'string' ? options.body : '' });
  if (r.status >= 400) {
    let m = String(r.status);
    try { m = JSON.parse(r.body).error?.message || m; } catch { /* ignore */ }
    const e = new Error(m); e.status = r.status; e.write = method !== 'GET'; throw e;
  }
  return r.status === 204 || !r.body ? null : JSON.parse(r.body);
}

/** יש טוקן תקף מהפעם הקודמת? */
export function hasSavedSession() {
  if (deviceMode()) return true;
  return Boolean(accessToken) && expiresAt > Date.now() + 60_000;
}

/** כמה זמן (ms) נשאר לכניסה (מסוף הגבאי מחדש ברגעים פנויים) */
export function tokenLeft() { if (deviceMode()) return 365 * 864e5; return accessToken ? expiresAt - Date.now() : 0; }

/** הממשק מבקש לדעת כשהכניסה עומדת לפוג. */
export function setOnExpire(fn) { onExpire = fn; scheduleExpire(); }

export function rememberEmail(email) { hintEmail = email; save(); }
let pendingResolve = null;
let pendingReject = null;

function waitForGis() {
  return new Promise((resolve) => {
    const check = () => (window.google?.accounts?.oauth2 ? resolve() : setTimeout(check, 50));
    check();
  });
}

restore();

export async function initAuth() {
  if (deviceMode()) return; // 🔐 מכשיר קבוע: אין גוגל
  await waitForGis();
  tokenClient = window.google.accounts.oauth2.initTokenClient({
    client_id: CONFIG.CLIENT_ID,
    scope: SCOPES,
    include_granted_scopes: true, // דער טאקען נעמט אריין אלע הרשאות וואס מען האט שוין אמאל דערלויבט (Gmail, Drive)
    callback: (resp) => {
      if (resp.error) {
        pendingReject?.(new Error(resp.error_description || resp.error));
      } else {
        accessToken = resp.access_token;
        expiresAt = Date.now() + (Number(resp.expires_in) || 3600) * 1000;
        grantedScopes = resp.scope || grantedScopes;
        save();
        scheduleExpire();
        pendingResolve?.(accessToken);
      }
      pendingResolve = pendingReject = null;
    },
    error_callback: (err) => {
      pendingReject?.(new Error(err?.message || err?.type || 'login failed'));
      pendingResolve = pendingReject = null;
    },
  });
}

/** פותח חלון התחברות של גוגל. prompt='' = בלי לשאול שוב אם כבר אישר. */
/** דער יעצטיגער טאקען (פאר אונזער Apps Script — ער קוקט ווער פרעגט). */
export function currentToken() { return deviceMode() ? `dev:${device.key}` : (accessToken || ''); }

export function requestToken(prompt = '') {
  if (deviceMode()) return Promise.resolve('dev');
  return new Promise((resolve, reject) => {
    pendingResolve = resolve;
    pendingReject = reject;
    tokenClient.requestAccessToken(hintEmail && prompt !== 'select_account'
      ? { prompt, login_hint: hintEmail } : { prompt });
  });
}

/** האט דער באנוצער דערלויבט "Google Sheets"? (אין גוגל'ס פענצטער קען מען אויסמעקן א הרשאה) */
export function hasSheetsScope() {
  return !grantedScopes || grantedScopes.includes('https://www.googleapis.com/auth/spreadsheets');
}

export function hasDriveScope() {
  return grantedScopes.includes(DRIVE_SCOPE);
}

/**
 * בעט (איין מאל) די הרשאה פאר דרייב. מוז גערופן ווערן גלייך פון א קליק
 * (אנדערש בלאקירט דער בראוזער דעם פענצטער פון גוגל).
 */
export function ensureDriveScope() {
  if (hasDriveScope()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    pendingResolve = resolve;
    pendingReject = reject;
    tokenClient.requestAccessToken({
      scope: `${SCOPES} ${DRIVE_SCOPE}`, include_granted_scopes: true, prompt: '', login_hint: hintEmail || undefined,
    });
  });
}

// ---------- Gmail: שיקן אימעילס ----------
export function hasGmailScope() {
  return grantedScopes.split(' ').includes(GMAIL_SCOPE);
}

/** בעט (איין מאל) די הרשאה צו שיקן אימעילס. גלייך פון א קליק! */
export function ensureGmailScope() {
  if (hasGmailScope()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    pendingResolve = resolve;
    pendingReject = reject;
    tokenClient.requestAccessToken({
      scope: `${SCOPES} ${GMAIL_SCOPE}`, include_granted_scopes: true, prompt: '', login_hint: hintEmail || undefined,
    });
  });
}

/** שיקט איין אימעיל (א פולשטענדיגער MIME טעקסט). ביז ~35MB. */
export async function gmailSend(mime) {
  // דער געווענליכער וועג (JSON מיט "raw") — ער ארבעט פונעם בראוזער. דער "upload" וועג ווערט אפט אפגעשטעלט
  // אין בראוזער ("Failed to fetch"), דעריבער נאר פאר גאר גרויסע אימעילס.
  const bytes = new TextEncoder().encode(mime);
  if (bytes.length < 4.5 * 1024 * 1024) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const raw = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return authFetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ raw }),
    });
  }
  return authFetch('https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media', {
    method: 'POST', headers: { 'Content-Type': 'message/rfc822' }, body: mime,
  });
}

// ---------- שערן דעם שיט ----------
// מיר בעטן נישט די "גאנצע דרייב" הרשאה (גוגל בלאקירט עס פאר אפליקאציעס וואס זענען נישט געפרופט).
// אנשטאט: די קליינע הרשאה (drive.file) + דער בעל הבית קלייבט איין מאל דעם שיט אין גוגל'ס "Picker" —
// דערנאך מעג דער אתר פירן ווער עס האט צוטריט צו יענעם שיט (און נאר צו אים).
function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) { resolve(); return; }
    const s = document.createElement('script');
    s.src = src; s.async = true; s.onload = resolve; s.onerror = () => reject(new Error('script'));
    document.head.append(s);
  });
}

/** עפנט גוגל'ס פענצטער מיט נאר אונזער שיט; דער באנוצער דריקט "Select". */
export async function pickSheet() {
  await loadScript('https://apis.google.com/js/api.js');
  await new Promise((resolve) => window.gapi.load('picker', resolve));
  const P = window.google.picker;
  return new Promise((resolve, reject) => {
    const view = new P.DocsView(P.ViewId.SPREADSHEETS).setFileIds(CONFIG.SPREADSHEET_ID).setMode(P.DocsViewMode.LIST);
    const picker = new P.PickerBuilder()
      .addView(view)
      .setOAuthToken(accessToken)
      .setDeveloperKey(CONFIG.MAPS_API_KEY)
      .setAppId(CONFIG.PROJECT_NUMBER)
      .setCallback((data) => {
        if (data.action === P.Action.PICKED) resolve(true);
        else if (data.action === P.Action.CANCEL) resolve(false);
        else if (data.action === 'error') reject(new Error('picker'));
      })
      .setOrigin(window.location.protocol + '//' + window.location.host)
      .build();
    window.scrollTo(0, 0);
    picker.setVisible(true);
  });
}

/** ווער האט צוטריט צום שיט: [{ id, email, role, type }] */
export async function sheetPermissions() {
  const res = await authFetch(`https://www.googleapis.com/drive/v3/files/${CONFIG.SPREADSHEET_ID}/permissions?fields=permissions(id,emailAddress,role,type)&pageSize=100&supportsAllDrives=true`);
  return (res.permissions || []).map((p) => ({ id: p.id, email: String(p.emailAddress || '').toLowerCase(), role: p.role, type: p.type }));
}

/** שערט דעם שיט מיט אן אימעיל (קען רעדאגירן). גוגל שיקט אים אן אימעיל מיט א לינק. */
export async function shareSheet(email, message = '') {
  const q = `supportsAllDrives=true&sendNotificationEmail=true${message ? `&emailMessage=${encodeURIComponent(message)}` : ''}`;
  return authFetch(`https://www.googleapis.com/drive/v3/files/${CONFIG.SPREADSHEET_ID}/permissions?${q}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'user', role: 'writer', emailAddress: email }),
  });
}

/** משנה את סוג הגישה של מי שכבר משותף (למשל "צפייה" → "עריכה"). */
export async function setSheetRole(permissionId, role = 'writer') {
  return authFetch(`https://www.googleapis.com/drive/v3/files/${CONFIG.SPREADSHEET_ID}/permissions/${permissionId}?supportsAllDrives=true`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role }),
  });
}

/** נעמט צוריק דעם צוטריט. */
export async function unshareSheet(permissionId) {
  return authFetch(`https://www.googleapis.com/drive/v3/files/${CONFIG.SPREADSHEET_ID}/permissions/${permissionId}?supportsAllDrives=true`, { method: 'DELETE' });
}

const DRIVE = 'https://www.googleapis.com/drive/v3/files';

/** א נייער גיליון (נאר דער אתר האט אים געשאפן → drive.file איז גענוג פאר שערן). גיט צוריק די ID. */
export async function createSpreadsheet(title, tabs) {
  const res = await authFetch('https://sheets.googleapis.com/v4/spreadsheets', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ properties: { title }, sheets: tabs.map((t) => ({ properties: { title: t } })) }) });
  return res.spreadsheetId;
}
/** ווער האט צוטריט צו א טעקע: [{ id, email, role, type }] */
export async function filePermissions(id) {
  const res = await authFetch(`${DRIVE}/${id}/permissions?fields=permissions(id,emailAddress,role,type)&pageSize=100&supportsAllDrives=true`);
  return (res.permissions || []).map((p) => ({ id: p.id, email: String(p.emailAddress || '').toLowerCase(), role: p.role, type: p.type }));
}
export async function shareFile(id, email, role = 'writer', message = '') {
  const q = `supportsAllDrives=true&sendNotificationEmail=true${message ? `&emailMessage=${encodeURIComponent(message)}` : ''}`;
  return authFetch(`${DRIVE}/${id}/permissions?${q}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'user', role, emailAddress: email }) });
}
export async function unshareFile(id, permissionId) { return authFetch(`${DRIVE}/${id}/permissions/${permissionId}?supportsAllDrives=true`, { method: 'DELETE' }); }

/** געפינט (אדער שאפט) א פאלדער לויטן נאמען. parent = ID פון דעם פאלדער אויבן (אדער 'root'). */
export async function driveFolder(name, parent = 'root') {
  // 2026-11: די טעקעס זענען אריבער צו "אחסון שיתופי" (Shared Drive) — זוכן אומעטום; ביים הויפט-פאלדער נישט נאר אין 'root'
  const inP = parent === 'root' ? '' : ` and '${parent}' in parents`;
  const q = `name='${name.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.folder'${inP} and trashed=false`;
  const found = await authFetch(`${DRIVE}?q=${encodeURIComponent(q)}&fields=files(id)&supportsAllDrives=true&includeItemsFromAllDrives=true&corpora=allDrives`);
  if (found.files?.length) return found.files[0].id;
  const made = await authFetch(`${DRIVE}?fields=id&supportsAllDrives=true`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', parents: [parent] }),
  });
  return made.id;
}

/** לייגט ארויף א טעקע (File/Blob) אין א פאלדער. גיט צוריק דעם ID. */
export async function driveUpload(file, name, folderId) {
  const meta = { name, parents: [folderId] };
  const body = new FormData();
  body.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }));
  body.append('file', file);
  const res = await authFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id&supportsAllDrives=true', { method: 'POST', body });
  return res.id;
}

/** גרויסע טעקע (ביז הונדערטער MB) — "resumable" ארויפלאדן מיט א פראגרעס. גיט צוריק דעם ID. */
export async function driveUploadLarge(file, name, folderId, onProgress = () => {}) {
  if (!accessToken) await requestToken();
  const init = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id&supportsAllDrives=true', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': file.type || 'application/pdf', 'X-Upload-Content-Length': String(file.size),
    },
    body: JSON.stringify({ name, parents: [folderId] }),
  });
  const loc = init.headers.get('Location');
  if (!init.ok || !loc) throw new Error(`upload ${init.status}`);
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('PUT', loc);
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    x.onload = () => { try { if (x.status >= 300) throw new Error(`upload ${x.status}`); resolve(JSON.parse(x.responseText).id); } catch (err) { reject(err); } };
    x.onerror = () => reject(new Error('upload'));
    x.send(file);
  });
}

/** מאכט א טעקע (וואס דער אתר האט ארויפגעלייגט) עפנטלעך: "יעדער מיט דעם לינק — צוקוקן" */
export async function drivePublic(id) {
  await authFetch(`${DRIVE}/${id}/permissions?supportsAllDrives=true`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'reader', type: 'anyone' }) });
}

/** לאדט אראפ א טעקע פון דרייב (נאר וואס דער אתר האט אליין ארויפגעלייגט). Uint8Array. */
export async function driveDownload(id, onProgress = () => {}) {
  if (deviceMode()) { // דרך השרת
    const r = await devCall({ action: 'devDrive', id });
    const bin = atob(r.b64 || ''); const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    onProgress(1); return u;
  }
  if (!accessToken) await requestToken();
  const res = await fetch(`${DRIVE}/${id}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) { const e = new Error(`drive ${res.status}`); e.status = res.status; throw e; }
  const total = Number(res.headers.get('Content-Length')) || 0;
  if (!res.body || !total) return new Uint8Array(await res.arrayBuffer());
  const reader = res.body.getReader(); const parts = []; let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; onProgress(got / total); }
  const out = new Uint8Array(got); let o = 0; parts.forEach((p) => { out.set(p, o); o += p.length; });
  return out;
}

export function signOut() {
  // נישט revoke: דאס מעקט אויס די דערלויבעניש ביי גוגל, און ביים קומענדיגן אריינגיין פרעגט גוגל אלעס פון ס'ניי
  accessToken = null;
  expiresAt = 0;
  clearTimeout(expireTimer);
  try { localStorage.removeItem(STORE); } catch { /* ignore */ }
  setDevice(null);
}

async function authFetch(url, options = {}, retried = false) {
  if (deviceMode()) return devFetch(url, options);
  if (!accessToken) await requestToken();
  const res = await fetch(url, {
    ...options,
    headers: { ...(options.headers || {}), Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401 && !retried) {
    accessToken = null;
    if (silentMode) { save(); const e = new Error('session-expired'); e.status = 401; throw e; } // ביים ארויפלאדן: נישט עפענען קיין פענצטער אן א קליק                   // הטוקן לא תקף — מבקשים חדש ומנסים שוב
    await requestToken();
    return authFetch(url, options, true);
  }
  if (!res.ok) {
    let message = `${res.status}`;
    try { message = (await res.json()).error?.message || message; } catch { /* ignore */ }
    const err = new Error(message);
    err.status = res.status;
    err.write = !!options.method && options.method !== 'GET'; // ניסיון לשמור (403 כאן = כנראה "צפייה בלבד")
    throw err;
  }
  return res.status === 204 ? null : res.json();
}

export async function getUserEmail() {
  const info = await authFetch('https://www.googleapis.com/oauth2/v3/userinfo');
  return (info.email || '').toLowerCase();
}

const SHEETS = `https://sheets.googleapis.com/v4/spreadsheets/${CONFIG.SPREADSHEET_ID}`;
const enc = encodeURIComponent;

/** א צווייטער גיליון (למשל דער פון דער תצוגה): לייענען / שרייבן א טווח */
export function otherSheet(id) {
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${id}`;
  return {
    read: async (range) => (await authFetch(`${base}/values/${enc(range)}?valueRenderOption=UNFORMATTED_VALUE`)).values || [],
    write: (range, values) => authFetch(`${base}/values/${enc(range)}?valueInputOption=RAW`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values }) }),
    clear: (range) => authFetch(`${base}/values/${enc(range)}:clear`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
    /** א נייע לשונית (ווען זי איז נאך נישטא) */
    addTab: (title) => authFetch(`${base}:batchUpdate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requests: [{ addSheet: { properties: { title } } }] }) }),
  };
}

/** קורא כמה לשוניות בבת אחת. מחזיר { שם: [[...שורות]] }. */
export async function readTabs(tabs) {
  const params = tabs.map((t) => `ranges=${enc(`${t}!A:AZ`)}`).join('&');
  const data = await authFetch(`${SHEETS}/values:batchGet?${params}&valueRenderOption=UNFORMATTED_VALUE`);
  const out = {};
  data.valueRanges.forEach((vr, i) => { out[tabs[i]] = vr.values || []; });
  return out;
}

/** קורא עמודה אחת (למשל A) — כדי למצוא שורה או את המספר הגבוה ביותר. */
/** לייענט איין צעל, למשל 'Photos!B12'. */
export async function readCell(a1) {
  const data = await authFetch(`${SHEETS}/values/${enc(a1)}?valueRenderOption=UNFORMATTED_VALUE`);
  return data.values?.[0]?.[0] ?? '';
}

export async function readColumn(tab, col = 'A') {
  const data = await authFetch(`${SHEETS}/values/${enc(`${tab}!${col}:${col}`)}?valueRenderOption=UNFORMATTED_VALUE`);
  return (data.values || []).map((r) => r[0]);
}

/** לשוניות וואס מ'האט געשריבן זינט דעם לעצטן לאדן — נאר זיי ווערן ווידער געלאדן (גיכער ווי אלע 26) */
export const dirtyTabs = new Set();
// א טויש אין קאנטאקטן / נדבות → זאגן דעם "שומר" פון די מוסדות (ישיבה) ער זאל זיך פריש אנגרייטן (נאך 4 סעקונדעס, איינמאל)
const TOUCH_TABS = new Set(['Contacts', 'Phones', 'Relations', 'Donations', 'Receipts', 'Enrollments', 'Mosdos']);
let touchTimer = null;
function touchMosdos() {
  clearTimeout(touchTimer);
  touchTimer = setTimeout(() => {
    if (!CONFIG.MOSAD_URL || !currentToken()) return;
    fetch(CONFIG.MOSAD_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'touch', token: currentToken() }) }).catch(() => {});
  }, 4000);
}
const markTab = (r) => { const tab = String(r || '').split('!')[0].replace(/^'|'$/g, ''); if (tab) { dirtyTabs.add(tab); if (TOUCH_TABS.has(tab)) touchMosdos(); } };

/** מוסיף שורה בסוף הלשונית. הערכים נשמרים כמו שהם (RAW), בלי פענוח. */
export function appendRow(tab, row) {
  markTab(tab);
  return authFetch(
    `${SHEETS}/values/${enc(`${tab}!A1`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values: [row] }) },
  );
}

/** מוסיף כמה שורות בבת אחת (קריאה אחת לגוגל). */
export function appendRows(tab, rows) {
  markTab(tab);
  return authFetch(
    `${SHEETS}/values/${enc(`${tab}!A1`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values: rows }) },
  );
}

/** כותב טווח שלם, למשל 'Lists!R2:R40' עם [[v],[v]...]. */
export function updateRange(range, values) {
  markTab(range);
  return authFetch(
    `${SHEETS}/values/${enc(range)}?valueInputOption=RAW`,
    { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values }) },
  );
}

/** מעדכן תא אחד, למשל 'Lists!H13'. */
export function updateCell(a1, value) {
  markTab(a1);
  return authFetch(
    `${SHEETS}/values/${enc(a1)}?valueInputOption=RAW`,
    { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values: [[value]] }) },
  );
}

/** א סך שורות אויף איינמאל (קריאה אחת). data = [{ range: 'Contacts!A12', values: [[...]] }] */
export function batchUpdate(data) {
  (data || []).forEach((d) => markTab(d.range));
  return authFetch(`${SHEETS}/values:batchUpdate`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ valueInputOption: 'RAW', data }),
  });
}

/** מעדכן שורה שלמה לפי מספר השורה (1 = שורת הכותרות). */
export function updateRow(tab, rowNumber, row) {
  markTab(tab);
  return authFetch(
    `${SHEETS}/values/${enc(`${tab}!A${rowNumber}`)}?valueInputOption=RAW`,
    { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values: [row] }) },
  );
}
