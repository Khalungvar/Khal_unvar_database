// א נייע גרסה פונעם אתר: יעדע 5 מינוט קוקט מען צי index.html האט א נייע ?v=. אויב יא — א פאס "יש עדכון — לחץ לרענון".
// קיין אויטאמאטישער רענון (א גבאי קען זיין אינמיטן שרייבן); ער דריקט ווען ער איז גרייט.
// 🔐 מסוף הגבאי (טאבלט): בלי פס — מתרענן לבד ברגע פנוי (אין חלון פתוח, לא נגעו דקה, אין תרומות שממתינות).
import { getLang } from './i18n.js';

// הגרסה = המספר הכי גבוה מכל ה-?v= בדף (קודם השוו את הראשון — והוא לא תמיד אותו קובץ, ולכן הפס הופיע סתם)
const maxV = (txt) => String(Math.max(0, ...[...String(txt || '').matchAll(/\?v=(\d+)/g)].map((m) => Number(m[1]))) || '');
const MYV = maxV(document.documentElement.outerHTML);
const TXT = {
  yi: ['ס\'איז דא א נייע גרסה פונעם אתר', 'דריקט צו רענון'],
  he: ['יש עדכון לאתר', 'לחץ לרענון'],
  en: ['A new version of the site is available', 'Click to refresh'],
};
let shown = false;
/** טעינה מחדש עם כתובת חדשה — כדי לא לקבל את העותק הישן מהזכרון של הדפדפן */
function go() {
  const u = new URL(location.href);
  u.searchParams.set('_r', Date.now().toString(36));
  location.replace(u.toString());
}
let lastAct = Date.now();
['pointerdown', 'keydown', 'input'].forEach((ev) => addEventListener(ev, () => { lastAct = Date.now(); }, true));
function queueEmpty() {
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith('tm-q:') && JSON.parse(localStorage.getItem(k) || '[]').length) return false;
    }
  } catch { /* */ }
  return true;
}
const idle = () => Date.now() - lastAct > 60000 && !document.querySelector('dialog[open]') && queueEmpty() && navigator.onLine;
let waiting = false;
function autoWhenIdle() {
  if (waiting) return; waiting = true;
  const t = setInterval(() => { if (idle()) { clearInterval(t); go(); } }, 15000);
}
export function show() {
  if (shown) return; shown = true;
  const [a, b] = TXT[getLang()] || TXT.he;
  const bar = document.createElement('div');
  bar.id = 'upd-bar';
  bar.setAttribute('role', 'status');
  bar.style.cssText = 'position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:99999;display:flex;align-items:center;gap:12px;'
    + 'background:#0f2140;color:#fff;border:2px solid #c9a24c;border-radius:12px;padding:10px 16px;box-shadow:0 6px 18px rgba(0,0,0,.35);font:600 15px Heebo,Arial,sans-serif;direction:rtl;max-width:calc(100vw - 32px)';
  bar.innerHTML = `<span>🔄 ${a}</span>`;
  const btn = document.createElement('button');
  btn.type = 'button'; btn.textContent = b;
  btn.style.cssText = 'background:#c9a24c;color:#0f2140;border:0;border-radius:8px;padding:6px 14px;font:700 15px Heebo,Arial,sans-serif;cursor:pointer';
  btn.onclick = go;
  bar.appendChild(btn);
  document.body.appendChild(bar);
}
async function check() {
  if (!MYV || shown || waiting || document.hidden) return;
  try {
    const r = await fetch(`login/index.html?chk=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return;
    const v = maxV(await r.text());
    if (v && v !== MYV && Number(v) > Number(MYV)) { if (document.body.classList.contains('tm-open')) autoWhenIdle(); else show(); }
  } catch { /* בלי אינטרנט */ }
}
export function initUpdateCheck() {
  setInterval(check, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
}
