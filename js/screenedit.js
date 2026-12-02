// 🎛 עורך מסך התורמים — חלון מלא: הגדרות בצד, ותצוגה חיה של המסך האמיתי (donor-screen.html?preview=1) בצד השני.
//   כל שינוי נראה מיד בתצוגה (לא נשמר עד "שמירה"). נשמר ב-CampaignSettings → screen של הקמפיין.
//   קבצים (רקע / לוגו / מסגרת / גופן) עולים דרך השומר לתיקייה "מוסדות אונגוואר / מסך תורמים".
import { CONFIG } from './config.js';
import { currentToken } from './google.js';
import { escapeHtml as h } from './util.js';
import { mergeDisplay, FONTS, FRAMES, LAYOUTS, OVERFLOW, TILE_IDS, presetsFor, DEF, BG_FIT, BG_POS, to24 } from './public/screendef.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const cx = () => import('./campx.js');
const clone = (o) => JSON.parse(JSON.stringify(o));
const getP = (o, p) => p.split('.').reduce((x, k) => (x == null ? x : x[k]), o);
const setP = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); const t = ks.reduce((x, k) => (x[k] = x[k] && typeof x[k] === 'object' ? x[k] : {}), o); t[last] = v; };
const BLK_NAME = { t1: 'סוג 1', t2: 'סוג 2', t3: 'סוג 3', t4: 'סוג 4', simple: 'רשימת התורמים' };

let cssDone = false;
function css() {
  if (cssDone) return; cssDone = true;
  const s = document.createElement('style');
  s.textContent = `
  .se-dlg { width: 100vw; height: 100vh; max-width: 100vw; max-height: 100vh; margin: 0; padding: 0; border: 0; border-radius: 0; }
  .se-wrap { display: grid; grid-template-columns: 400px 1fr; height: 100vh; }
  .se-side { overflow: auto; border-inline-end: 1px solid #ddd; padding: 10px 12px 80px; background: #faf8f3; }
  .se-top { display: flex; gap: 6px; align-items: center; position: sticky; top: -10px; background: #faf8f3; padding: 8px 0; z-index: 2; border-bottom: 1px solid #e8dcc4; margin-bottom: 6px; }
  .se-top h3 { margin: 0; font-size: 17px; flex: 1; }
  .se-sec { border: 1px solid #e8dcc4; border-radius: 10px; margin: 8px 0; background: #fff; }
  .se-sec > summary { cursor: pointer; padding: 9px 12px; font-weight: 700; list-style: none; }
  .se-sec > summary::before { content: '◂ '; color: #b08a2e; }
  .se-sec[open] > summary::before { content: '▾ '; }
  .se-body { padding: 4px 12px 12px; display: grid; grid-template-columns: 1fr 1fr; gap: 8px 10px; }
  .se-body .full { grid-column: 1 / -1; }
  .se-body label { display: flex; flex-direction: column; gap: 3px; font-size: 13px; color: #555; }
  .se-body label.chk { flex-direction: row; align-items: center; gap: 6px; }
  .se-body input[type=color] { width: 100%; height: 32px; padding: 1px; }
  .se-body input, .se-body select { font-size: 14px; }
  .se-tabs { display: flex; gap: 4px; flex-wrap: wrap; grid-column: 1 / -1; }
  .se-tabs button { padding: 5px 10px; border-radius: 8px; border: 1px solid #d8c9a6; background: #fff; cursor: pointer; }
  .se-tabs button.on { background: #b08a2e; color: #fff; border-color: #b08a2e; }
  .se-presets { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; grid-column: 1 / -1; }
  .se-presets button { padding: 7px; border: 1px solid #d8c9a6; border-radius: 8px; background: #fff; cursor: pointer; font-size: 13px; }
  .se-type { grid-column: 1 / -1; display: grid; grid-template-columns: 2fr 1fr 1fr; gap: 6px; align-items: end; }
  .se-file { grid-column: 1 / -1; display: flex; gap: 6px; align-items: center; font-size: 13px; }
  .se-file .nm { flex: 1; color: #777; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .se-view { position: relative; background: #2b2b2b; overflow: hidden; }
  .se-view iframe { position: absolute; top: 0; left: 0; width: 1920px; height: 1080px; border: 0; transform-origin: 0 0; background: #000; }
  .se-hint { color: #888; font-size: 12px; grid-column: 1 / -1; margin: 0; }
  @media (max-width: 900px) { .se-wrap { grid-template-columns: 1fr; grid-template-rows: 45vh 1fr; } .se-view { order: -1; } }
  `;
  document.head.append(s);
}

// ---------- שדות ----------
const num = (p, lab, mn = 0, mx = 400, st = 1) => ({ p, lab, t: 'num', mn, mx, st });
const col = (p, lab) => ({ p, lab, t: 'color' });
const txt = (p, lab, full = true) => ({ p, lab, t: 'text', full });
const chk = (p, lab) => ({ p, lab, t: 'chk' });
const sel = (p, lab, opts) => ({ p, lab, t: 'sel', opts });
const rng = (p, lab, mn = 0, mx = 100) => ({ p, lab, t: 'range', mn, mx });
const fnt = (p, lab) => ({ p, lab, t: 'font' });
const file = (p, lab, accept = 'image/*') => ({ p, lab, t: 'file', accept });
const pos = (b) => [num(`${b}.row`, 'שורה', 1, 12), num(`${b}.rowSpan`, 'כמה שורות גובה', 1, 12), num(`${b}.col`, 'עמודה (1 = ימין)', 1, 24), num(`${b}.span`, 'רוחב (מתוך 24)', 1, 24)];

function blockFields(b) {
  return [
    { t: 'sub', lab: 'מקום במסך' }, ...pos(b),
    { t: 'cont', b },
    { t: 'sub', lab: 'כותרת הקובייה' }, chk(`${b}.head`, 'להציג כותרת'), num(`${b}.headLineH`, 'מרווח בין שורות', 0.6, 3, 0.05), txt(`${b}.headText`, 'טקסט (ריק = שם הסוג)', false), num(`${b}.headSize`, 'גודל', 10, 120), col(`${b}.headColor`, 'צבע'), fnt(`${b}.headFont`, 'גופן'),
    { t: 'sub', lab: 'המשבצות' }, num(`${b}.perRow`, 'משבצות בשורה', 1, 12), sel(`${b}.overflow`, 'כשאין מקום', OVERFLOW),
    sel(`${b}.frame`, 'מסגרת', FRAMES), col(`${b}.frameColor`, 'צבע המסגרת'), num(`${b}.frameW`, 'עובי המסגרת', 0, 20), num(`${b}.radius`, 'עיגול פינות', 0, 60),
    file(`${b}.frameImg`, 'תמונת מסגרת (למסגרת "תמונה שלי")'), num(`${b}.frameSlice`, 'חיתוך התמונה %', 1, 50),
    col(`${b}.tileBg`, 'רקע המשבצת'), rng(`${b}.tileAlpha`, 'אטימות הרקע'), chk(`${b}.shadow`, 'הצללה'), rng(`${b}.shadowStr`, 'עוצמת הצל'), chk(`${b}.shine`, '✨ ברק רץ על המסגרת'), col(`${b}.shineColor`, 'צבע הברק'), num(`${b}.shineSpeed`, 'זמן סיבוב (שניות)', 1, 60), num(`${b}.padY`, 'ריווח למעלה ולמטה (% מגובה האות)', 0, 200, 5), num(`${b}.padX`, 'ריווח בצדדים (% מגובה האות)', 0, 200, 5), num(`${b}.gap`, 'רווח בין משבצות', 0, 60),
    { t: 'sub', lab: 'השם' }, fnt(`${b}.font`, 'גופן השם'), col(`${b}.nameColor`, 'צבע השם'), num(`${b}.maxSize`, 'גודל מקסימלי', 8, 160), num(`${b}.minSize`, 'גודל מינימלי', 6, 120),
    sel(`${b}.layout`, 'סידור', LAYOUTS), num(`${b}.lineH`, 'מרווח בין שורות בשם', 0.6, 3, 0.05), chk(`${b}.titleBold`, 'תואר מודגש'), chk(`${b}.firstBold`, 'שם פרטי מודגש'), chk(`${b}.lastBold`, 'שם משפחה מודגש'),
    num(`${b}.titleRel`, 'גודל התואר %', 30, 150), col(`${b}.titleColor`, 'צבע התואר'), fnt(`${b}.titleFont`, 'גופן התואר'),
    { t: 'sub', lab: 'הקדשה (לזכות / לע"נ)' }, chk(`${b}.dedShow`, 'להציג הקדשות'), col(`${b}.dedColor`, 'צבע'), num(`${b}.dedRel`, 'גודל %', 30, 150), col(`${b}.amtColor`, 'צבע הסכום (מצב פשוט)'),
    { t: 'sub', lab: 'רקע הקובייה כולה' }, col(`${b}.boxBg`, 'צבע'), rng(`${b}.boxAlpha`, 'אטימות'), num(`${b}.boxBorder`, 'עובי מסגרת', 0, 20), col(`${b}.boxBorderColor`, 'צבע מסגרת'), num(`${b}.boxRadius`, 'עיגול', 0, 60), num(`${b}.boxPad`, 'ריווח', 0, 80),
  ];
}

function fontOpts(M) {
  const custom = (M.fonts.custom || []).map((f) => f.name).filter(Boolean);
  return [['', '— ברירת מחדל —'], ...custom.map((f) => [f, `${f} (שלי)`]), ...FONTS.map((f) => [f, f])];
}
function fieldHtml(M, f) {
  if (f.t === 'cont') {
    const B = getP(M, f.b); const cont = B.cont || [];
    return `<div class="full" style="border:1px dashed #d8c9a6;border-radius:8px;padding:6px 8px;display:grid;grid-template-columns:1fr 1fr;gap:6px">
      <b style="grid-column:1/-1;color:#8a6a12">↪ המשך — קוביות נוספות לאותו סוג</b>
      <p class="se-hint">השמות מתחלקים בין הקובייה הראשית לקוביות ההמשך לפי הסדר (א-ב). אפשר לגרור כל קובייה בתצוגה.</p>
      ${cont.map((o, i) => `<div class="full" style="font-weight:700">קובייה ${i + 2} <button type="button" class="btn small-btn" data-delcont="${i}" style="float:left">✕</button></div>${pos(`${f.b}.cont.${i}`).map((x) => fieldHtml(M, x)).join('')}`).join('')}
      ${cont.length ? `${fieldHtml(M, sel(`${f.b}.split`, 'איך לחלק', [['even', 'חלוקה שווה'], ['fill', 'למלא קודם את הראשונה']]))}${fieldHtml(M, chk(`${f.b}.contHead`, 'כותרת גם מעל ההמשך'))}` : ''}
      <div class="full"><button type="button" class="btn small-btn" data-addcont>➕ קובייה נוספת (המשך)</button></div></div>`;
  }
  if (f.t === 'sub') return `<div class="full" style="font-weight:700;color:#8a6a12;margin-top:6px">${h(f.lab)}</div>`;
  const v = getP(M, f.p);
  const full = f.full || f.t === 'file' ? ' full' : '';
  if (f.t === 'chk') return `<label class="chk"><input type="checkbox" data-p="${f.p}"${v ? ' checked' : ''}> ${h(f.lab)}</label>`;
  if (f.t === 'file') return `<div class="se-file"><span>${h(f.lab)}:</span><span class="nm">${v ? '✓ יש קובץ' : 'אין'}</span>
    <label class="btn small-btn" style="cursor:pointer">⬆ העלאה<input type="file" hidden accept="${f.accept}" data-up="${f.p}"></label>${v ? `<button type="button" class="btn small-btn" data-clear="${f.p}">✕</button>` : ''}</div>`;
  let inp;
  if (f.t === 'num') inp = `<input type="number" data-p="${f.p}" data-num min="${f.mn}" max="${f.mx}" step="${f.st || 1}" value="${h(v ?? '')}">`;
  else if (f.t === 'range') inp = `<input type="range" data-p="${f.p}" data-num min="${f.mn}" max="${f.mx}" value="${h(v ?? 0)}">`;
  else if (f.t === 'color') inp = `<input type="color" data-p="${f.p}" value="${/^#[0-9a-f]{6}$/i.test(v || '') ? v : '#000000'}">`;
  else if (f.t === 'sel' || f.t === 'font') inp = `<select data-p="${f.p}">${(f.t === 'font' ? fontOpts(M) : f.opts).map(([k, n]) => `<option value="${h(k)}"${String(v ?? '') === k ? ' selected' : ''}>${h(n)}</option>`).join('')}</select>`;
  else inp = `<input data-p="${f.p}" dir="auto" value="${h(v ?? '')}">`;
  return `<label class="${full.trim()}">${h(f.lab)}${inp}</label>`;
}
const sec = (id, title, body, open = false) => `<details class="se-sec" data-sec="${id}"${open ? ' open' : ''}><summary>${h(title)}</summary><div class="se-body">${body}</div></details>`;

// ---------- העלאה ----------
async function upload(fileObj) {
  if (fileObj.size > 6 * 1024 * 1024) throw new Error('הקובץ גדול מדי (עד 6MB)');
  const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = no; r.readAsDataURL(fileObj); });
  let mime = fileObj.type;
  if (!mime) { const ext = (fileObj.name.split('.').pop() || '').toLowerCase(); mime = { ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2' }[ext] || 'application/octet-stream'; }
  const r = await fetch(CONFIG.MOSAD_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'screenUpload', token: currentToken(), data, name: fileObj.name, mime }) }).then((x) => x.json());
  if (!r || !r.ok) throw new Error(r?.error === 'not-allowed' ? 'אין הרשאה — צריך להתחבר מחדש' : r?.error === 'bad-type' ? 'סוג קובץ לא נתמך' : (r?.error || 'ההעלאה נכשלה'));
  return r.id;
}

/** פתיחת העורך. slug = כתובת הדף של הקמפיין. */
export async function openScreenEditor(c, ctx, slug) {
  css();
  const m = await cx();
  await m.loadSettings(true);
  const saved = (m.settingsCached().get(c.name) || {}).screen || {};
  let M = mergeDisplay(clone(saved));
  let blk = M.mode === 'simple' ? 'simple' : 't1';
  let dirty = false;

  const dlg = document.createElement('dialog');
  dlg.className = 'se-dlg'; dlg.dir = 'rtl';
  const src = new URL(`donor-screen.html?c=${encodeURIComponent(slug)}&preview=1&t=${Date.now()}`, document.baseURI).href; // t = תמיד הגרסה העדכנית של המסך
  dlg.innerHTML = `<div class="se-wrap"><aside class="se-side"><div class="se-top"><h3>🎛 עיצוב מסך התורמים</h3>
      <button type="button" class="btn primary" data-save>💾 שמירה</button><button type="button" class="btn" data-x>✕</button></div><div data-form></div></aside>
    <div class="se-view"><iframe title="תצוגה חיה" src="${h(src)}"></iframe></div></div>`;
  document.body.append(dlg);
  dlg.addEventListener('close', () => { window.removeEventListener('message', onMsg); window.removeEventListener('resize', fitView); dlg.remove(); });
  dlg.addEventListener('cancel', (e) => { if (dirty && !confirm('לצאת בלי לשמור את השינויים?')) e.preventDefault(); });
  const ifr = $('iframe', dlg); const view = $('.se-view', dlg); const form = $('[data-form]', dlg);
  function fitView() { const k = Math.min(view.clientWidth / 1920, view.clientHeight / 1080); ifr.style.transform = `scale(${k})`; ifr.style.left = `${(view.clientWidth - 1920 * k) / 2}px`; ifr.style.top = `${(view.clientHeight - 1080 * k) / 2}px`; }
  window.addEventListener('resize', fitView);
  let t = 0;
  const push = (now = false) => { clearTimeout(t); const go = () => ifr.contentWindow?.postMessage({ type: 'ds-preview', display: M, token: currentToken() }, location.origin); if (now) go(); else t = setTimeout(go, 150); };
  function onMsg(e) {
    if (e.origin !== location.origin || !e.data) return;
    if (e.data.type === 'ds-ready') push(true);
    if (e.data.type === 'ds-move') {
      const d = e.data;
      if (d.kind === 'img' && M.images[d.i]) Object.assign(M.images[d.i], { x: d.x, y: d.y, w: d.w });
      if (d.kind === 'blk') { const o = d.id === 'title' ? M.title : d.id === 'total' ? M.total : d.part > 0 ? M.blocks[d.id]?.cont?.[d.part - 1] : M.blocks[d.id]; if (o) Object.assign(o, { row: d.row, col: d.col, span: d.span, rowSpan: d.rowSpan }); if (TILE_IDS.includes(d.id) || d.id === 'simple') blk = d.id; }
      change(true);
    }
  }
  window.addEventListener('message', onMsg);

  // קמפיינים אחרים עם עיצוב — להעתקה
  const others = [...m.settingsCached().entries()].filter(([k, s]) => k !== c.name && s && s.screen && Object.keys(s.screen).length).map(([k]) => k);

  function render() {
    const open = new Set($$('details[open]', form).map((d) => d.dataset.sec));
    const isOpen = (id, def) => (open.size ? open.has(id) : def);
    const simple = M.mode === 'simple';
    const ids = simple ? ['simple'] : TILE_IDS.slice(0, M.types.length);
    if (!ids.includes(blk)) blk = ids[0];
    form.innerHTML = [
      sec('mode', '1 · סוג המסך וסידור', `${fieldHtml(M, sel('mode', 'מה מוצג', [['types', 'סוגים (שמות בלבד, לפי א-ב)'], ['simple', 'פשוט — שם וסכום, מהגדול לקטן']]))}
        ${simple ? '' : `<label>כמה סוגים<select data-ntypes>${[1, 2, 3, 4].map((n) => `<option${M.types.length === n ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        <p class="se-hint">סידור מוכן (אפשר אחר כך לשנות כל קובייה בנפרד):</p>
        <div class="se-presets">${Object.entries(presetsFor(M.types.length)).map(([k, p]) => `<button type="button" data-preset="${k}">${h(p.label)}</button>`).join('')}</div>`}
        ${[num('space.y', 'שוליים למעלה ולמטה', 0, 300), num('space.x', 'שוליים בצדדים', 0, 400), num('space.gap', 'רווח בין הקוביות', 0, 200)].map((f) => fieldHtml(M, f)).join('')}
        <p class="se-hint">השוליים והרווח — בפיקסלים של מסך רגיל (1080 שורות). 0 = בלי.</p>
        <label class="full">גובה השורות (מופרד בפסיק · auto = לפי התוכן · מספר = יחסי)<input data-rows dir="ltr" value="${h(M.rows.join(', '))}"></label>
        <p class="se-hint">המסך מחולק ל-24 עמודות ברוחב (12 = חצי מסך, 8 = שליש, 6 = רבע). כל קובייה (כותרת, סכום, כל סוג) מקבלת שורה, עמודה ורוחב.</p>
        <p class="se-hint">💡 אפשר גם לגרור קובייה בתצוגה עם העכבר, ולמשוך את הפינה הצהובה (למטה משמאל) כדי להרחיב או להגביה.</p>`, isOpen('mode', true)),
      simple ? '' : sec('types', '2 · הסוגים והסכומים', `${M.types.map((ty, i) => `<div class="se-type"><label>סוג ${i + 1} — שם<input data-p="types.${i}.name" dir="auto" value="${h(ty.name)}"></label>
          <label>מ-$<input type="number" data-num data-p="types.${i}.min" value="${h(ty.min)}"></label><label>עד $ (0 = בלי גבול)<input type="number" data-num data-p="types.${i}.max" value="${h(ty.max)}"></label></div>`).join('')}
        <p class="se-hint">תורם שתרם כמה פעמים — הסכום שלו מצטבר. הבטחות נכללות.</p>`, isOpen('types', false)),
      sec('blk', '3 · עיצוב המשבצות', `<div class="se-tabs">${ids.map((id) => `<button type="button" data-blk="${id}" class="${id === blk ? 'on' : ''}">${h(simple ? BLK_NAME.simple : `${BLK_NAME[id]} · ${M.types[TILE_IDS.indexOf(id)]?.name || ''}`)}</button>`).join('')}</div>
        ${!simple && ids.length > 1 ? `<div class="full" style="display:flex;flex-wrap:wrap;gap:4px;align-items:center"><span class="se-hint" style="grid-column:auto">📋 להעתיק את העיצוב מ:</span>${ids.filter((id) => id !== blk).map((id) => `<button type="button" class="btn small-btn" data-copyblk="${id}">${h(`${BLK_NAME[id]} · ${M.types[TILE_IDS.indexOf(id)]?.name || ''}`)}</button>`).join('')}<span class="se-hint" style="grid-column:auto">(בלי המקום והכותרת)</span></div>` : ''}
        ${blockFields(`blocks.${blk}`).map((f) => fieldHtml(M, f)).join('')}`, isOpen('blk', false)),
      sec('title', '4 · כותרת המסך', [chk('title.show', 'להציג כותרת'), txt('title.text', 'כותרת (ריק = מדף הקמפיין)'), txt('title.sub', 'שורה שנייה (ריק = מדף הקמפיין)'),
        file('title.logo'), num('title.logoH', 'גובה הלוגו', 10, 600, 5), sel('title.logoPos', 'מיקום הלוגו', [['top', 'מעל הכותרת'], ['right', 'מימין לכותרת'], ['left', 'משמאל לכותרת']]), num('title.size', 'גודל', 10, 200), num('title.lineH', 'מרווח בין שורות', 0.6, 3, 0.05), num('title.subSize', 'גודל שורה שנייה', 8, 150), col('title.color', 'צבע'), col('title.subColor', 'צבע שורה שנייה'), fnt('title.font', 'גופן'), ...pos('title').filter((f) => f.p !== 'title.rowSpan')]
        .map((f) => fieldHtml(M, f.lab ? f : { ...f, lab: 'לוגו' })).join(''), isOpen('title', false)),
      sec('total', '5 · סכום ויעד', [chk('total.show', 'להציג סכום'), chk('total.goal', 'יעד + מד התקדמות'), chk('total.count', 'מספר התורמים'), num('total.size', 'גודל', 10, 200),
        col('total.color', 'צבע'), col('total.bar', 'צבע המד'), fnt('total.font', 'גופן'), ...pos('total').filter((f) => f.p !== 'total.rowSpan')].map((f) => fieldHtml(M, f)).join(''), isOpen('total', false)),
      sec('bg', '6 · רקע ותמונות', `${[sel('bg.kind', 'סוג רקע', [['color', 'צבע אחד'], ['grad', 'מעבר בין 2 צבעים'], ['image', 'תמונה']]), col('bg.color', M.bg.kind === 'image' ? 'צבע מסביב לתמונה' : 'צבע'),
        ...(M.bg.kind === 'grad' ? [col('bg.color2', 'צבע שני')] : []),
        ...(M.bg.kind === 'image' ? [file('bg.image', 'תמונת רקע'), sel('bg.fit', 'איך התמונה נכנסת', BG_FIT), sel('bg.pos', 'מיקום התמונה', BG_POS), rng('bg.dim', 'החשכת התמונה')] : [])].map((f) => fieldHtml(M, f)).join('')}
        <div class="full" style="font-weight:700;color:#8a6a12;margin-top:6px">תמונות נוספות</div>
        <p class="se-hint">מעלים תמונה (גם PNG שקוף), ואז גוררים אותה בתצוגה. הפינה הכחולה = הגדלה / הקטנה.</p>
        ${M.images.map((im, i) => `<div class="full" style="border:1px solid #e8dcc4;border-radius:8px;padding:6px 8px;display:grid;grid-template-columns:1fr 1fr;gap:6px">
          <b style="grid-column:1/-1">🖼 תמונה ${i + 1} <button type="button" class="btn small-btn" data-delimg="${i}" style="float:left">✕ מחיקה</button></b>
          ${[chk(`images.${i}.front`, 'מעל השמות'), num(`images.${i}.w`, 'רוחב (% מהמסך)', 1, 100, 0.5), rng(`images.${i}.op`, 'אטימות')].map((f) => fieldHtml(M, f)).join('')}</div>`).join('')}
        <div class="full"><label class="btn small-btn" style="cursor:pointer">➕ הוספת תמונה<input type="file" hidden accept="image/*" data-up="#img"></label></div>`, isOpen('bg', false)),
      sec('fonts', '7 · גופנים', `${fieldHtml(M, fnt('fonts.title', 'גופן לכותרות'))}${fieldHtml(M, fnt('fonts.names', 'גופן לשמות'))}
        <p class="se-hint">גופן משלך (ttf / otf / woff): כותבים שם, ומעלים את הקובץ. אחרי זה הוא מופיע בכל רשימות הגופנים.</p>
        <label>שם הגופן<input data-fname dir="auto" placeholder="למשל: סת״ם"></label><label class="btn small-btn" style="cursor:pointer;align-self:end">⬆ העלאת גופן<input type="file" hidden accept=".ttf,.otf,.woff,.woff2" data-ufont></label>
        ${(M.fonts.custom || []).map((f, i) => `<div class="full">✓ ${h(f.name)} <button type="button" class="btn small-btn" data-delfont="${i}">✕</button></div>`).join('')}`, isOpen('fonts', false)),
      sec('names', '8 · שמות, עילום שם והבהוב', [sel('titles', 'תואר לפני השם', [['asis', 'כמו בכרטיס'], ['none', 'בלי תואר'], ['fixed', 'תואר אחיד לכולם']]), txt('fixedTitle', 'התואר האחיד', false),
        txt('anonText', 'מה כתוב במקום שם (עילום שם)'), chk('hl.on', 'תרומה חדשה מהבהבת'), col('hl.color', 'צבע ההבהוב')].map((f) => fieldHtml(M, f)).join(''), isOpen('names', false)),
      sec('copy', '9 · העתקה ואיפוס', `${others.length ? `<label class="full">להעתיק עיצוב מקמפיין אחר<select data-from><option value="">— בחירה —</option>${others.map((k) => `<option>${h(k)}</option>`).join('')}</select></label>` : '<p class="se-hint">אין עדיין קמפיין אחר עם עיצוב שמור.</p>'}
        <div class="full"><button type="button" class="btn small-btn" data-reset>↺ חזרה לעיצוב הבסיסי</button></div>`, isOpen('copy', false)),
    ].join('');
  }
  const change = (redraw = false) => { dirty = true; if (redraw) render(); push(); };

  form.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.p) { setP(M, el.dataset.p, el.type === 'checkbox' ? el.checked : el.dataset.num !== undefined ? (el.value === '' ? 0 : Number(el.value)) : el.value); change(); return; }
    if (el.matches('[data-rows]')) { M.rows = el.value.split(',').map((x) => x.trim()).filter(Boolean); change(); }
  });
  form.addEventListener('change', async (e) => {
    const el = e.target;
    if (el.dataset.p === 'mode' || el.dataset.p === 'bg.kind' || el.dataset.p === 'blocks.' + blk + '.frame') { render(); return; }
    if (el.matches('[data-ntypes]')) {
      const n = Number(el.value);
      while (M.types.length < n) M.types.push({ ...DEF.types[M.types.length] });
      M.types = M.types.slice(0, n); change(true); return;
    }
    if (el.matches('[data-from]') && el.value) {
      if (!confirm(`להחליף את כל העיצוב בעיצוב של "${el.value}"?`)) { el.value = ''; return; }
      M = mergeDisplay(clone(m.settingsCached().get(el.value).screen)); change(true); return;
    }
    const up = el.dataset.up || (el.matches('[data-ufont]') ? '#font' : '');
    if (up && el.files?.[0]) {
      const fo = el.files[0];
      let fname = '';
      if (up === '#font') { fname = ($('[data-fname]', form).value || fo.name.replace(/\.[^.]+$/, '')).trim(); if (!fname) return; }
      ctx.ui.toast('⏳ מעלה…');
      try {
        const id = await upload(fo);
        if (up === '#font') M.fonts.custom = [...(M.fonts.custom || []).filter((f) => f.name !== fname), { name: fname, id }];
        else if (up === '#img') M.images = [...M.images, { id, x: 40, y: 35, w: 20, op: 100, front: true }];
        else setP(M, up, id);
        ctx.ui.toast('✓ הועלה'); change(true);
      } catch (x) { ctx.ui.toast(x.message || String(x), 'error'); }
    }
  });
  form.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.blk) { blk = b.dataset.blk; render(); return; }
    if (b.dataset.preset) {
      const p = presetsFor(M.types.length)[b.dataset.preset]; if (!p) return;
      M.rows = [...p.rows];
      Object.entries(p.pos).forEach(([id, [r, cc, sp, rs, ct]]) => Object.assign(M.blocks[id], to24({ row: r, col: cc, span: sp, rowSpan: rs || 1, perRow: Math.max(1, Math.round(sp / (id === 't1' ? 3 : 4))) }), { cont: (ct || []).map(([r2, c2, s2, rs2]) => to24({ row: r2, col: c2, span: s2, rowSpan: rs2 || 1 })) }));
      Object.assign(M.title, { row: 1, col: 1, span: 24 }); Object.assign(M.total, { row: 2, col: 1, span: 24 });
      change(true); return;
    }
    if (b.dataset.clear) { setP(M, b.dataset.clear, ''); change(true); return; }
    if (b.matches('[data-addcont]')) {
      const B = M.blocks[blk]; const G = M.grid || 24; const sp = Number(B.span) || 8; const end = (Number(B.col) || 1) + sp;
      B.cont = [...(B.cont || []), { row: Number(B.row) || 3, col: end + sp - 1 <= G ? end : 1, span: Math.min(sp, G), rowSpan: Number(B.rowSpan) || 1 }];
      change(true); return;
    }
    if (b.dataset.delcont) { const B = M.blocks[blk]; B.cont = (B.cont || []).filter((_, i) => i !== Number(b.dataset.delcont)); change(true); return; }
    if (b.dataset.delimg && confirm('למחוק את התמונה?')) { M.images.splice(Number(b.dataset.delimg), 1); change(true); return; }
    if (b.dataset.delfont) { M.fonts.custom.splice(Number(b.dataset.delfont), 1); change(true); return; }
    if (b.matches('[data-copyblk]')) {
      const keep = (({ row, col: cc, span, rowSpan, head, headText, headColor, headSize, headFont, cont, split, contHead }) => ({ row, col: cc, span, rowSpan, head, headText, headColor, headSize, headFont, cont, split, contHead }))(M.blocks[blk]);
      const from = M.blocks[b.dataset.copyblk || 't1']; if (!from) return;
      M.blocks[blk] = { ...clone(from), ...keep }; change(true); return;
    }
    if (b.matches('[data-reset]') && confirm('לחזור לעיצוב הבסיסי? (נשמר רק אחרי "שמירה")')) { M = mergeDisplay({}); change(true); }
  });
  $('[data-save]', dlg).onclick = async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    try { await m.patchSettings(c, { screen: clone(M) }); dirty = false; ctx.ui.toast('✓ נשמר — המסך בבית המדרש יתעדכן תוך חצי דקה'); ctx.after?.(); }
    catch (x) { ctx.ui.toast(ctx.ui.friendlyError ? ctx.ui.friendlyError(x) : String(x), 'error'); }
    btn.disabled = false;
  };
  $$('[data-x]', dlg).forEach((b) => { b.onclick = () => { if (!dirty || confirm('לצאת בלי לשמור את השינויים?')) dlg.close(); }; });
  render();
  dlg.showModal();
  requestAnimationFrame(fitView);
  ifr.addEventListener('load', () => { fitView(); push(true); });
}
