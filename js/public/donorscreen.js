// 📺 מסך התורמים המעוצב — ungvar.org/donor-screen.html?c=<slug>
//   הנתונים וההגדרות מהשומר (campScreen). מתעדכן לבד כל 10 שניות. העיצוב נקבע בעורך שבאתר (מסוף הקמפיין › תצוגת התורמים).
//   ?preview=1 — בתוך העורך: מקבל הגדרות חיות ב-postMessage (לא נשמר כלום).
import { CONFIG } from '../config.js';
import { mergeDisplay, FONTS, TILE_IDS } from './screendef.js';

const Q = new URLSearchParams(location.search);
const SLUG = String(Q.get('c') || '').toLowerCase();
const PREVIEW = Q.get('preview') === '1';
const root = document.getElementById('ds-root');
// ✨ ברק שרץ לאט על המסגרת של המשבצת (פס אור שמסתובב סביב הקו)
(() => {
  const st = document.createElement('style');
  st.textContent = `@property --ds-a { syntax: '<angle>'; inherits: false; initial-value: 0deg; }
  .ds-tile.shine { overflow: visible; }
  .ds-tile.shine::after, .ds-tile.shine::before { content: ''; position: absolute; inset: calc(-1 * var(--bw, 0px)); border-radius: inherit; pointer-events: none;
    background: conic-gradient(from var(--ds-a), transparent 0deg 290deg, var(--sc) 335deg, transparent 360deg);
    animation: ds-shine var(--ss, 8s) linear infinite; animation-delay: var(--sd, 0s); }
  .ds-tile.shine::after { padding: var(--sw, 2px); -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude; }
  .ds-tile.shine::before { inset: calc(-1 * var(--bw, 0px) - var(--sw, 2px)); filter: blur(calc(var(--sw, 2px) * 2.5)); opacity: .75; z-index: -1; }
  @keyframes ds-shine { to { --ds-a: 360deg; } }`;
  document.head.append(st);
})();
const bgEl = document.getElementById('ds-bg');
const dimEl = document.getElementById('ds-dim');
const h = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = (n) => `$${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
const rgba = (hex, a = 100) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return hex || 'transparent';
  const n = parseInt(m[1], 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(100, Number(a))) / 100})`;
};

let DATA = null; let DISP = null; let OVER = null; let TOKEN = ''; let lastKey = '';
const prevAt = new Map(); const flashUntil = new Map(); let firstLoad = true;
const k = () => window.innerHeight / 1080; // קנה מידה לפי גובה המסך
const px = (n) => `${Math.round(Number(n || 0) * k() * 10) / 10}px`;

// ---------- קבצים (רקע / לוגו / מסגרת / גופן) מהשומר ----------
const ASSETS = new Map();
function asset(id) {
  if (!id) return Promise.resolve('');
  if (!ASSETS.has(id)) {
    ASSETS.set(id, fetch(CONFIG.MOSAD_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'screenAsset', id }) })
      .then((r) => r.json()).then((r) => r.data || '').catch(() => ''));
  }
  return ASSETS.get(id);
}
const assetNow = new Map(); // id → data (כשכבר נטען)
const need = (id) => { if (!id || assetNow.has(id)) return assetNow.get(id) || ''; asset(id).then((d) => { assetNow.set(id, d); if (d) draw(true); }); assetNow.set(id, ''); return ''; };

// ---------- גופנים ----------
const loadedFonts = new Set();
function fonts(D) {
  const want = new Set([D.fonts.title, D.fonts.names, D.title.font, D.total.font,
    ...[...TILE_IDS, 'simple'].flatMap((id) => [D.blocks[id].font, D.blocks[id].titleFont, D.blocks[id].headFont])].filter(Boolean));
  const g = [...want].filter((f) => FONTS.includes(f) && !loadedFonts.has(f));
  if (g.length) {
    g.forEach((f) => loadedFonts.add(f));
    const l = document.createElement('link'); l.rel = 'stylesheet';
    l.href = `https://fonts.googleapis.com/css2?${g.map((f) => `family=${encodeURIComponent(f).replace(/%20/g, '+')}:wght@400;700`).join('&')}&display=swap`;
    l.onload = () => setTimeout(() => draw(true), 300);
    document.head.append(l);
  }
  (D.fonts.custom || []).forEach((cf) => {
    if (!cf || !cf.name || !cf.id || loadedFonts.has(`c:${cf.id}`)) return;
    loadedFonts.add(`c:${cf.id}`);
    asset(cf.id).then((data) => { if (!data) return; const ff = new FontFace(cf.name, `url(${data})`); ff.load().then((x) => { document.fonts.add(x); draw(true); }).catch(() => {}); });
  });
}
const fam = (...f) => f.filter(Boolean).map((x) => `'${x}'`).concat(['serif']).join(', ');

// ---------- שם במשבצת ----------
function nameParts(D, x) {
  if (x.x === 'hide') return null;
  if (x.x === 'anon') return { full: D.anonText || 'הרוצה בעילום שמו', anon: true };
  if (x.full) return { full: x.full };
  // תרומה בלי איש קשר: השרת לפעמים שולח בלי שם — לוקחים את השם שהוקלד מהמפתח (n + שם). "Phone donor" = אנונימי
  if (!x.f && !x.l && /^n/.test(x.k || '')) {
    const nm = String(x.k).slice(1).trim();
    if (!nm || nm === 'Phone donor' || /^row0\./.test(nm)) return { full: D.anonText || 'הרוצה בעילום שמו', anon: true };
    return { full: nm };
  }
  const t = D.titles === 'none' ? '' : D.titles === 'fixed' ? D.fixedTitle : x.t;
  return { t: t || '', f: x.f || '', l: x.l || '', s: x.s || '' };
}
function tileHtml(D, b, x, withAmt) {
  const p = nameParts(D, x);
  const lnS = `font-weight:${b.lastBold ? 700 : 400}`;
  const fn = `<span class="fn" style="font-weight:${b.firstBold ? 700 : 400}">${h(p && p.f)}</span>`;
  const tS = `font-weight:${b.titleBold ? 700 : 400};font-size:${b.titleRel}%;${b.titleColor ? `color:${b.titleColor};` : ''}${b.titleFont ? `font-family:${fam(b.titleFont)};` : ''}`;
  let name = '';
  if (p && p.full !== undefined) name = `<div class="nm">${h(p.full)}</div>`;
  else if (p) {
    const ln = `<span class="ln" style="${lnS}">${h(p.l)}</span>${p.s ? ` <span class="tt" style="${tS}">${h(p.s)}</span>` : ''}`;
    if (b.layout === 'stack3') name = `${p.t ? `<div class="tt" style="${tS}">${h(p.t)}</div>` : ''}<div class="nm">${fn}</div><div class="nm">${ln}</div>`;
    else if (b.layout === 'stack2') name = `${p.t ? `<div class="tt" style="${tS}">${h(p.t)}</div>` : ''}<div class="nm">${fn} ${ln}</div>`;
    else name = `<div class="nm">${p.t ? `<span class="tt" style="${tS}">${h(p.t)}</span> ` : ''}${fn} ${ln}</div>`;
  }
  const ded = b.dedShow && x.d && x.d.length ? x.d.map((s) => `<div class="dd" style="font-size:${p ? b.dedRel : 100}%;color:${b.dedColor}">${h(s)}</div>`).join('') : '';
  const am = withAmt && x.a != null ? `<div class="am" style="color:${b.amtColor}">${money(x.a)}</div>` : '';
  const fl = (flashUntil.get(x.k) || 0) > Date.now() ? ' flash' : '';
  const orn = b.frame === 'corners' ? ['top:.25em;right:.25em;border-width:var(--ow) var(--ow) 0 0', 'top:.25em;left:.25em;border-width:var(--ow) 0 0 var(--ow)', 'bottom:.25em;right:.25em;border-width:0 var(--ow) var(--ow) 0', 'bottom:.25em;left:.25em;border-width:0 0 var(--ow) var(--ow)']
    .map((s) => `<span class="ds-orn" style="${s};border-color:${b.frameColor}"></span>`).join('') : '';
  return `<div class="ds-tile${p && p.anon ? ' anon' : ''}${fl}" data-k="${h(x.k)}">${orn}${name}${ded}${am}</div>`;
}
function tileCss(b) {
  const W = px(b.frameW); const c = b.frameColor;
  const fr = {
    simple: `border:${W} solid ${c};`,
    double: `border:${px(Math.max(4, b.frameW * 2))} double ${c};`,
    dashed: `border:${W} dashed ${c};`,
    corners: `border:${px(1)} solid ${rgba(c, 55)};--ow:${px(Math.max(2, b.frameW))};`,
    gold: `border:${W} solid ${c};outline:${px(1)} solid ${c};outline-offset:-${px(b.frameW + 5)};`,
    none: 'border:none;',
    image: b.frameImg && assetNow.get(b.frameImg) ? `border:${px(Math.max(8, b.frameW * 6))} solid transparent;border-image:url("${assetNow.get(b.frameImg)}") ${Number(b.frameSlice) || 30}% round;` : `border:${W} solid ${c};`,
  }[b.frame] || '';
  if (b.frame === 'image') need(b.frameImg);
  // הצללה (ומסגרת זהב — זוהר)
  const sh = [b.frame === 'gold' ? `0 0 ${px(14)} ${rgba(c, 55)}` : '', b.shadow ? `0 ${px(6)} ${px(16)} rgba(0,0,0,${((Number(b.shadowStr) || 0) / 100).toFixed(2)})` : ''].filter(Boolean).join(',');
  // הברק רץ על הקו של המסגרת עצמו: --bw = עובי המסגרת (המקום שלה), --sw = עובי הברק
  const fw = Number(b.frameW) || 0;
  const bw = { simple: fw, dashed: fw, gold: fw, double: Math.max(4, fw * 2), corners: 1, none: 0, image: b.frameImg && assetNow.get(b.frameImg) ? Math.max(8, fw * 6) : fw }[b.frame] ?? fw;
  const shine = b.shine ? `--sc:${b.shineColor || '#ffffff'};--bw:${px(bw)};--sw:${px(Math.max(2, bw))};--ss:${Math.max(1, Number(b.shineSpeed) || 8)}s;` : '';
  // גובה קבוע: שתי שורות (לפי גודל האותיות של הקובייה) — כל המשבצות שוות, שורה אחת מתמרכזת, והכל קטן יחד
  const lh = Number(b.lineH) || 1.15; const pyEm = (Number(b.padY) || 0) / 100;
  const fixH = `height:calc(${(2 * lh + 2 * pyEm).toFixed(3)}em + ${px(2 * bw)});flex:none;`;
  return `${fr}${sh ? `box-shadow:${sh};` : ''}${shine}${fixH}border-radius:${px(b.radius)};background:${rgba(b.tileBg, b.tileAlpha)};color:${b.nameColor};line-height:${Number(b.lineH) || 1.15};padding:${(Number(b.padY) || 0) / 100}em ${(Number(b.padX) || 0) / 100}em;--hl:${DISP.hl.color};`;
}

// ---------- ציור ----------
function blockStyle(o) { return `grid-row:${o.row} / span ${o.rowSpan || 1};grid-column:${o.col} / span ${o.span};`; }
// תמונות נוספות (מאחורי השמות / מעל השמות)
function layer(id, after) {
  let el = document.getElementById(id);
  if (!el) { el = document.createElement('div'); el.id = id; el.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden'; after.after(el); }
  return el;
}
function drawImages(D) {
  const back = layer('ds-back', dimEl); const front = layer('ds-front', root);
  const html = (fr) => D.images.map((im, i) => ({ im, i })).filter(({ im }) => !!im.front === fr).map(({ im, i }) => {
    const u = need(im.id);
    return `<div class="ds-img" data-img="${i}" style="position:absolute;left:${Number(im.x) || 0}%;top:${Number(im.y) || 0}%;width:${Number(im.w) || 20}%;opacity:${(im.op ?? 100) / 100}">${u ? `<img src="${u}" alt="" style="display:block;width:100%;height:auto" draggable="false">` : ''}${PREVIEW ? '<i class="ds-rz"></i>' : ''}</div>`;
  }).join('');
  const b = html(false); const f = html(true);
  if (back._h !== b) { back.innerHTML = b; back._h = b; }
  if (front._h !== f) { front.innerHTML = f; front._h = f; }
}
let dragging = false;
function draw(force = false) {
  if (!DATA || dragging) return;
  const D = DISP;
  fonts(D);
  // רקע
  const bg = D.bg;
  if (bg.kind === 'image' && bg.image) {
    const u = need(bg.image);
    const sz = bg.fit === 'contain' ? 'contain' : bg.fit === 'stretch' ? '100% 100%' : 'cover';
    bgEl.style.background = u ? `${bg.color} url("${u}") ${bg.pos || 'center'} / ${sz} no-repeat` : bg.color;
  }
  else if (bg.kind === 'grad') bgEl.style.background = `linear-gradient(160deg, ${bg.color}, ${bg.color2})`;
  else bgEl.style.background = bg.color;
  dimEl.style.opacity = bg.kind === 'image' ? String((Number(bg.dim) || 0) / 100) : '0';
  drawImages(D);
  document.body.style.fontFamily = fam(D.fonts.names, 'Frank Ruhl Libre');
  const simple = D.mode === 'simple';
  const types = D.types.slice(0, 4);
  // סידור התורמים לסוגים
  const catOf = (x) => {
    if (x.a == null) return x.c;
    for (let i = 0; i < types.length; i++) { const t = types[i]; const lo = Number(t.min) || 0; const hi = Number(t.max) || 0; if (x.a >= lo && (!hi || x.a <= hi)) return i; }
    return -1;
  };
  const key = (x) => `${x.l || ''} ${x.f || ''} ${x.full || ''}`.trim();
  const byName = (a, b) => (a.x ? 1 : 0) - (b.x ? 1 : 0) || key(a).localeCompare(key(b), 'he');
  const ids = simple ? ['simple'] : TILE_IDS.slice(0, types.length);
  const blocks = ids.map((id, i) => ({ id, b: D.blocks[id], list: simple ? DATA.donors.slice().sort((a, b) => (b.a || 0) - (a.a || 0)) : DATA.donors.filter((x) => catOf(x) === i).sort(byName), head: simple ? '' : (D.blocks[id].headText || types[i].name || '') }));
  // קוביות המשך: השמות של סוג מתחלקים בין הקובייה הראשית וההמשכים (לפי הסדר)
  blocks.forEach((x) => {
    x.parts = [x.b, ...(x.b.cont || [])];
    const n = x.parts.length; const per = Math.ceil(x.list.length / n) || 0;
    x.chunks = x.parts.map((_, i) => x.list.slice(i * per, (i + 1) * per));
  });
  const vis = [...(D.title.show ? [D.title] : []), ...(D.total.show ? [D.total] : []), ...blocks.flatMap((x) => x.parts)];
  const nRows = Math.max(1, ...vis.map((o) => (Number(o.row) || 1) + (Number(o.rowSpan) || 1) - 1));
  root.style.gridTemplateColumns = `repeat(${D.grid || 24}, minmax(0, 1fr))`;
  root.style.gridTemplateRows = Array.from({ length: nRows }, (_, i) => { const v = D.rows[i] ?? '1'; return v === 'auto' ? 'auto' : `minmax(0, ${Number(v) || 1}fr)`; }).join(' ');
  const sp = D.space; root.style.gap = px(sp.gap); root.style.padding = `${px(sp.y)} ${px(sp.x)}`;
  const c = DATA.campaign;
  const goal = Number(c.goal) || 0; const pct = goal ? Math.min(100, Math.round((DATA.raised / goal) * 100)) : 0;
  const t = D.title;
  const logo = t.logo ? need(t.logo) : '';
  const html = [
    t.show ? `<section class="ds-blk ds-head" data-blk="title" style="${blockStyle(t)};justify-content:center;line-height:${Number(t.lineH) || 1.15};font-family:${fam(t.font || D.fonts.title)}">
      ${(() => {
        const txt = `<div><div style="font-size:${px(t.size)};color:${t.color};font-weight:700">${h(t.text || c.title_he || c.name)}</div>
      ${t.sub || c.sub_he ? `<div style="font-size:${px(t.subSize)};color:${t.subColor}">${h(t.sub || c.sub_he)}</div>` : ''}</div>`;
        if (!logo) return txt;
        const img = `<img class="ds-logo" src="${logo}" alt="" style="height:${px(t.logoH)};max-height:none;max-width:60%">`;
        if (t.logoPos === 'right' || t.logoPos === 'left') return `<div style="display:flex;align-items:center;justify-content:center;gap:${px(28)}">${t.logoPos === 'right' ? img + txt : txt + img}</div>`;
        return `<div>${img}</div>${txt}`;
      })()}</section>` : '',
    D.total.show ? `<section class="ds-blk ds-total" data-blk="total" style="${blockStyle(D.total)};font-family:${fam(D.total.font || D.fonts.title)};color:${D.total.color}">
      <div style="font-size:${px(D.total.size)};font-weight:700"><span dir="ltr">${money(DATA.raised)}</span>${goal && D.total.goal ? ` <span style="font-size:55%;opacity:.85">מתוך <span dir="ltr">${money(goal)}</span></span>` : ''}${D.total.count ? ` <span style="font-size:45%;opacity:.8">· ${DATA.count} תורמים</span>` : ''}</div>
      ${goal && D.total.goal ? `<div class="ds-bar" style="height:${px(22)}"><i style="width:${pct}%;background:${D.total.bar}"></i></div>` : ''}</section>` : '',
    ...blocks.flatMap(({ id, b, parts, chunks, head }) => parts.map((pp, pi) => `<section class="ds-blk" data-blk="${id}" data-part="${pi}" style="${blockStyle(pp)};background:${rgba(b.boxBg, b.boxAlpha)};${b.boxBorder ? `border:${px(b.boxBorder)} solid ${b.boxBorderColor};` : ''}border-radius:${px(b.boxRadius)};padding:${px(b.boxPad)}">
      ${b.head && head && (pi === 0 || b.contHead) ? `<div class="ds-head" style="line-height:${Number(b.headLineH) || 1.15};font-size:${px(b.headSize)};color:${b.headColor};font-weight:700;margin-bottom:${px(8)};font-family:${fam(b.headFont || D.fonts.title)}">${h(head)}</div>` : ''}
      <div class="ds-tiles"><div class="ds-track" style="gap:${px(b.gap)};font-family:${fam(b.font || D.fonts.names)}">${chunks[pi].map((x) => tileHtml(D, b, x, simple)).join('')}</div></div></section>`)),
  ].join('');
  const sig = `${html}|${innerWidth}x${innerHeight}`;
  if (!force && sig === lastKey) return;
  lastKey = sig;
  root.innerHTML = html;
  // עיצוב המשבצות + התאמת גודל
  if (PREVIEW) root.querySelectorAll('.ds-blk').forEach((x) => x.insertAdjacentHTML('beforeend', '<i class="ds-rz"></i>'));
  blocks.forEach(({ id, b }) => {
    const secs = [...root.querySelectorAll(`[data-blk="${id}"]`)]; if (!secs.length) return;
    const css = tileCss(b);
    let ti = 0;
    secs.forEach((sec) => sec.querySelectorAll('.ds-tile').forEach((el) => { el.style.cssText += css; if (b.shine) { el.classList.add('shine'); el.style.setProperty('--sd', `${-((ti++ * 1.37) % (Number(b.shineSpeed) || 8))}s`); } }));
    if (secs.length > 1 && b.split === 'fill') { fillParts(secs, b); secs.forEach((sec) => fitAll([sec], b)); }
    else fitAll(secs, b); // חלוקה שווה — כל הקוביות של הסוג יחד
    secs.forEach((sec) => sec.querySelectorAll('.ds-tile:not(.ds-empty)').forEach(shrinkInside));
    fillEmpty(secs, b);
  });
}
/** שם שלא נכנס בגובה הקבוע (שתי שורות): מקטינים רק את השם (ואם צריך גם את ההקדשה) — המשבצת לא גדלה */
function shrinkInside(el) {
  // מודדים את התוכן עצמו (לא scrollHeight — הברק מסביב למשבצת מגדיל אותו)
  const cs = getComputedStyle(el); const avail = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) + 1;
  const kids = [...el.children].filter((c) => !c.classList.contains('ds-orn'));
  const over = () => kids.reduce((t, c) => t + c.offsetHeight + parseFloat(getComputedStyle(c).marginTop || 0), 0) > avail;
  if (!over()) return;
  const nm = el.querySelector(':scope > .nm'); const dds = [...el.querySelectorAll(':scope > .dd')];
  for (let f = 95; f >= 55 && over(); f -= 5) { if (nm) nm.style.fontSize = `${f}%`; }
  const d0 = dds.map((d) => parseFloat(d.style.fontSize) || 100);
  for (let f = 95; f >= 55 && over(); f -= 5) dds.forEach((d, i) => { d.style.fontSize = `${(d0[i] * f) / 100}%`; });
}
/** משבצות ריקות: ממלא את המקום הפנוי בקובייה במשבצות ריקות באותו גודל (בלי ברק). תורם חדש נכנס במקום הריקה הראשונה. */
function fillEmpty(secs, b) {
  if (b.empty === false) return;
  const sample = secs.map((sec) => sec.querySelector('.ds-tile:not(.ds-empty)')).find(Boolean);
  const inner = sample ? [...sample.children].filter((c) => !c.classList.contains('ds-orn')).map((c) => c.outerHTML).join('') : `<div class="nm">&nbsp;</div>${b.dedShow ? `<div class="dd" style="font-size:${b.dedRel}%">&nbsp;</div>` : ''}`;
  const css = tileCss(b); const base = Math.max(1, Number(b.perRow) || 1);
  // גובה משבצת ריקה = המשבצת המלאה הנמוכה ביותר (שורה אחת), שלא יימעכו לפסים דקים
  const hs = secs.flatMap((sec) => [...sec.querySelectorAll('.ds-tile:not(.ds-empty)')]).map((t) => t.getBoundingClientRect().height).filter((h) => h > 4);
  const tileH = hs.length ? Math.round(Math.min(...hs)) : 0;
  secs.forEach((sec) => {
    const box = sec.querySelector('.ds-tiles'); const tr = box && box.querySelector('.ds-track');
    if (!tr || tr.classList.contains('roll')) return;
    if (!tr.children.length) { tr.style.gridTemplateColumns = `repeat(${base}, minmax(0, 1fr))`; tr.style.fontSize = px(Number(b.maxSize) || 30); }
    for (let i = 0; i < 400; i += 1) {
      const el = document.createElement('div'); el.className = 'ds-tile ds-empty'; el.setAttribute('aria-hidden', 'true');
      el.innerHTML = `<div style="visibility:hidden">${inner}</div>`; el.style.cssText = `${css}opacity:${(Number(b.emptyOp) || 85) / 100};${tileH ? `height:${tileH}px;min-height:${tileH}px;flex:none;` : ''}`; // ריקה = 15% שקופה יותר, באותו גובה כמו משבצת מלאה
      tr.append(el);
      if (tr.scrollHeight > box.clientHeight + 1 || el.getBoundingClientRect().bottom > box.getBoundingClientRect().bottom + 1) { el.remove(); break; }
    }
  });
}
/** "למלא קודם את הראשונה": כל קובייה מקבלת כמה שנכנס בגודל המקסימלי, והשאר עובר לבאה */
function fillParts(secs, b) {
  const tiles = secs.flatMap((sec) => [...sec.querySelectorAll('.ds-tile')]);
  const base = Math.max(1, Number(b.perRow) || 1); const mx = Number(b.maxSize) || 30;
  let rest = tiles;
  secs.forEach((sec, i) => {
    const box = sec.querySelector('.ds-tiles'); const tr = box.querySelector('.ds-track');
    tr.style.gridTemplateColumns = `repeat(${base}, minmax(0, 1fr))`; tr.style.fontSize = px(mx);
    rest.forEach((el) => tr.append(el));
    if (i === secs.length - 1) return;
    const H = box.clientHeight; const top = tr.getBoundingClientRect().top;
    let cnt = rest.findIndex((el) => el.getBoundingClientRect().bottom - top > H + 1);
    if (cnt < 0) cnt = rest.length;
    if (cnt === 0 && rest.length) cnt = 1;
    rest = rest.slice(cnt);
  });
}
/** מקטין (ומוסיף משבצות בשורה) עד שהכל נכנס; אם לא — גלילה איטית */
/** מקטין (ומוסיף משבצות בשורה) עד שהכל נכנס — בלי לשבור שם באמצע מילה; אם לא — גלילה איטית.
 *  כמה קוביות של אותו סוג (המשך) מקבלות יחד אותו מספר משבצות בשורה ואותו גודל אותיות. */
function fitAll(secs, b) {
  const items = secs.map((sec) => { const box = sec.querySelector('.ds-tiles'); const tr = box.querySelector('.ds-track'); return { box, tr, n: tr.children.length }; }).filter((x) => x.n);
  if (!items.length) return;
  const set = (pr, s) => items.forEach((x) => { x.tr.style.gridTemplateColumns = `repeat(${pr}, minmax(0, 1fr))`; x.tr.style.fontSize = px(s); });
  const wide = (x) => { // שם (או מילה) שלא נכנס ברוחב המשבצת
    const t0 = x.tr.querySelector('.ds-tile'); if (!t0) return false;
    const cs = getComputedStyle(t0); const inner = t0.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) + 1;
    return [...x.tr.querySelectorAll('.ds-tile > .nm, .ds-tile > .tt, .ds-tile > .dd, .ds-tile > .am')].some((el) => el.offsetWidth > inner);
  };
  const fits = () => items.every((x) => x.tr.scrollHeight <= x.box.clientHeight + 1 && !wide(x));
  const base = Math.max(1, Number(b.perRow) || 1); const mx = Number(b.maxSize) || 30; const mn = Math.min(mx, Number(b.minSize) || 12);
  items.forEach((x) => { x.tr.style.overflowWrap = ''; });
  let best = null;
  if (b.overflow !== 'scroll') {
    for (let pr = base; pr <= base * 2; pr += 1) {
      let lo = mn; let hi = mx; let ok = 0;
      while (lo <= hi) { const mid = Math.floor((lo + hi) / 2); set(pr, mid); if (fits()) { ok = mid; lo = mid + 1; } else hi = mid - 1; }
      if (ok && (!best || ok > best.s)) best = { pr, s: ok };
      if (best && best.s >= mx) break;
    }
  }
  if (best) { set(best.pr, best.s); return; }
  // לא נכנס: הגודל הקטן, ובמספר המשבצות שבחרת; שם ארוך מדי לרוחב — רק אז נשבר
  set(base, b.overflow === 'scroll' ? mx : mn);
  items.forEach((x) => { if (wide(x)) x.tr.style.overflowWrap = 'anywhere'; });
  if (b.overflow === 'shrink') return;
  // גלילה: רק בקובייה שלא נכנסה — עותק שני מתחת, וזזים לאט בלולאה
  items.forEach((x) => {
    if (x.tr.scrollHeight <= x.box.clientHeight + 1) return;
    x.tr.insertAdjacentHTML('beforeend', x.tr.innerHTML);
    const half = x.tr.scrollHeight / 2;
    x.tr.style.animationDuration = `${Math.max(12, half / (45 * k()))}s`;
    x.tr.classList.add('roll');
  });
}

// ---------- טעינה ----------
async function load() {
  try {
    const r = await fetch(CONFIG.MOSAD_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'campScreen', c: SLUG, token: TOKEN || undefined }) });
    const d = await r.json();
    if (!d || d.error) throw new Error(d?.error || 'no');
    // תרומה חדשה / שהשתנתה → מהבהבת
    const now = Date.now();
    d.donors.forEach((x) => { const was = prevAt.get(x.k); if (!firstLoad && DISP?.hl?.on !== false && was !== x.at) flashUntil.set(x.k, now + 14000); prevAt.set(x.k, x.at); });
    firstLoad = false;
    DATA = d;
    DISP = mergeDisplay(OVER || d.display);
    draw();
  } catch {
    if (!DATA) root.innerHTML = '<p class="ds-err">לא ניתן לטעון את מסך התורמים</p>';
  }
}

if (!SLUG) root.innerHTML = '<p class="ds-err">חסר קישור לקמפיין</p>';
else { load(); setInterval(load, 10000); setInterval(() => { if (DATA && [...flashUntil.values()].some((t) => t > Date.now() - 2000)) draw(true); }, 4000); }
// 🔄 גרסה חדשה של המסך: כל 3 דקות בודק את מספר הגרסה בדף; אם השתנה — טוען מחדש לבד (בלי לגעת במחשב)
const myVer = () => (/donorscreen\.js\?v=(\d+)/.exec([...document.scripts].map((x) => x.src).join(' ')) || [])[1] || '';
if (!PREVIEW) setInterval(async () => {
  try {
    const t = await (await fetch(`donor-screen.html?_r=${Date.now()}`, { cache: 'no-store' })).text();
    const nv = (/donorscreen\.js\?v=(\d+)/.exec(t) || [])[1];
    if (nv && myVer() && nv !== myVer()) { const u = new URL(location.href); u.searchParams.set('_r', String(Date.now())); location.replace(u.toString()); }
  } catch (e) { /* אין רשת — ננסה שוב */ }
}, 180000);
let rz = 0; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => draw(true), 200); });
if (!PREVIEW) document.addEventListener('dblclick', () => { document.documentElement.requestFullscreen?.().catch(() => {}); });

// ---------- תצוגה מקדימה בתוך העורך ----------
if (PREVIEW) {
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data || e.data.type !== 'ds-preview') return;
    OVER = e.data.display || null;
    if (e.data.token && e.data.token !== TOKEN) { TOKEN = e.data.token; load(); }
    if (DATA) { DISP = mergeDisplay(OVER || DATA.display); draw(true); }
  });
  window.parent?.postMessage({ type: 'ds-ready' }, location.origin);
  editMode();
}

// ---------- גרירה בתוך העורך: קוביות (נצמדות לטבלה של 24 עמודות) ותמונות (חופשי) ----------
function editMode() {
  const st = document.createElement('style');
  st.textContent = `#ds-root { pointer-events: none; } .ds-blk { pointer-events: auto; cursor: move; outline: 2px dashed transparent; outline-offset: -2px; }
  .ds-blk:hover, .ds-blk.drag { outline-color: rgba(255,213,74,.9); }
  #ds-back, #ds-front { pointer-events: none; } .ds-img { pointer-events: auto; cursor: move; outline: 2px dashed transparent; }
  .ds-img:hover, .ds-img.drag { outline-color: rgba(120,200,255,.95); }
  .ds-rz { position: absolute; bottom: 0; left: 0; width: 26px; height: 26px; cursor: nesw-resize; background: rgba(255,213,74,.95); border-radius: 0 8px 0 0; display: none; z-index: 5; }
  .ds-img .ds-rz { left: auto; right: 0; cursor: nwse-resize; background: rgba(120,200,255,.95); border-radius: 8px 0 0 0; }
  .ds-blk:hover > .ds-rz, .ds-img:hover > .ds-rz, .drag > .ds-rz { display: block; }`;
  document.head.append(st);
  // גבולות השורות והעמודות של הטבלה (בפיקסלים)
  const tracks = () => {
    const cs = getComputedStyle(root); const r = root.getBoundingClientRect();
    const gapC = parseFloat(cs.columnGap) || 0; const gapR = parseFloat(cs.rowGap) || 0;
    const cols = cs.gridTemplateColumns.split(' ').map(parseFloat); const rows = cs.gridTemplateRows.split(' ').map(parseFloat);
    const xR = r.right - parseFloat(cs.paddingRight); const yT = r.top + parseFloat(cs.paddingTop);
    return { cell: (x, y) => {
      let c = 1; let edge = xR; for (let i = 0; i < cols.length; i++) { edge -= cols[i] + gapC; if (x > edge) { c = i + 1; break; } c = i + 1; }
      let rr = 1; let top = yT; for (let i = 0; i < rows.length; i++) { top += rows[i] + gapR; rr = i + 1; if (y < top) break; if (i === rows.length - 1) rr = rows.length + Math.max(0, Math.floor((y - top) / 120)) + 1; }
      return { c: Math.max(1, Math.min(DISP.grid || 24, c)), r: Math.max(1, rr) };
    } };
  };
  const bObj = (id, part) => (id === 'title' ? DISP.title : id === 'total' ? DISP.total : part > 0 ? DISP.blocks[id].cont[part - 1] : DISP.blocks[id]);
  document.addEventListener('pointerdown', (e) => {
    if (!DISP || e.button !== 0) return;
    const im = e.target.closest('.ds-img');
    const blk = im ? null : e.target.closest('.ds-blk[data-blk]');
    if (!im && !blk) return;
    e.preventDefault();
    const rz = !!e.target.closest('.ds-rz');
    const el = im || blk; el.classList.add('drag'); dragging = true;
    el.setPointerCapture?.(e.pointerId);
    let out = null;
    if (im) {
      const i = Number(im.dataset.img); const o = DISP.images[i]; const W = innerWidth; const H = innerHeight;
      const x0 = Number(o.x) || 0; const y0 = Number(o.y) || 0; const w0 = Number(o.w) || 20; const sx = e.clientX; const sy = e.clientY;
      const left = im.getBoundingClientRect().left;
      out = { kind: 'img', i, x: x0, y: y0, w: w0 };
      el.onpointermove = (ev) => {
        if (rz) { out.w = Math.max(2, Math.round(((ev.clientX - left) / W) * 1000) / 10); im.style.width = `${out.w}%`; }
        else { out.x = Math.round((x0 + ((ev.clientX - sx) / W) * 100) * 10) / 10; out.y = Math.round((y0 + ((ev.clientY - sy) / H) * 100) * 10) / 10; im.style.left = `${out.x}%`; im.style.top = `${out.y}%`; }
      };
    } else {
      const id = blk.dataset.blk; const part = Number(blk.dataset.part) || 0; const o = bObj(id, part); const T = tracks();
      const row = Number(o.row) || 1; const col = Number(o.col) || 1; const G = DISP.grid || 24; const span = Number(o.span) || G; const rs = Number(o.rowSpan) || 1;
      const s0 = T.cell(e.clientX, e.clientY); const dR = s0.r - row; const dC = s0.c - col;
      out = { kind: 'blk', id, part, row, col, span, rowSpan: rs };
      el.onpointermove = (ev) => {
        const p = T.cell(ev.clientX, ev.clientY);
        if (rz) { out.span = Math.max(1, Math.min(G + 1 - col, p.c - col + 1)); out.rowSpan = Math.max(1, p.r - row + 1); }
        else { out.col = Math.max(1, Math.min(G + 1 - span, p.c - dC)); out.row = Math.max(1, p.r - dR); }
        el.style.gridRow = `${out.row} / span ${out.rowSpan}`; el.style.gridColumn = `${out.col} / span ${out.span}`;
      };
    }
    el.onpointerup = el.onpointercancel = () => {
      el.onpointermove = el.onpointerup = el.onpointercancel = null; el.classList.remove('drag'); dragging = false;
      window.parent?.postMessage({ type: 'ds-move', ...out }, location.origin);
    };
  });
}
