// 📺 מסך התורמים — ברירות המחדל והמבנה של ההגדרות (משותף למסך עצמו ולעורך באתר).
// הגדלים במספרים = פיקסלים במסך של 1080 שורות (המסך מגדיל/מקטין לפי הגובה האמיתי).
export const FONTS = ['Frank Ruhl Libre', 'David Libre', 'Noto Serif Hebrew', 'Suez One', 'Secular One', 'Heebo', 'Assistant', 'Rubik',
  'Bellefair', 'Noto Rashi Hebrew', 'Alef', 'Miriam Libre', 'Varela Round', 'Karantina', 'Amatic SC'];
export const FRAMES = [['simple', 'פשוטה'], ['double', 'כפולה (תעודה)'], ['dashed', 'מקווקוות'], ['corners', 'פינות מעוטרות'], ['gold', 'זהב'], ['none', 'בלי מסגרת'], ['image', 'תמונה שלי']];
export const LAYOUTS = [['line', 'הכל בשורה אחת'], ['stack2', 'תואר מעל, השם מתחת'], ['stack3', 'שלוש שורות']];
export const OVERFLOW = [['auto', 'הקטנה, ואם צריך — גלילה'], ['shrink', 'רק הקטנה'], ['scroll', 'רק גלילה']];
export const BG_FIT = [['cover', 'מילוי (קצוות נחתכים)'], ['contain', 'התאמה (כל התמונה נראית)'], ['stretch', 'מתיחה על כל המסך']];
export const BG_POS = [['center', 'מרכז'], ['top', 'למעלה'], ['bottom', 'למטה'], ['right', 'ימין'], ['left', 'שמאל']];
export const TILE_IDS = ['t1', 't2', 't3', 't4'];

/** עיצוב של קובייה עם משבצות שמות */
export const TILE = {
  row: 4, col: 1, span: 4, rowSpan: 1,
  perRow: 2, frame: 'simple', frameColor: '#c9a23f', frameW: 2, radius: 10, frameImg: '', frameSlice: 30,
  tileBg: '#ffffff', tileAlpha: 92, shadow: false, shadowStr: 35, shine: false, shineColor: '#ffffff', shineSpeed: 8, pad: 10, padY: 45, padX: 40, gap: 10, // padY / padX = ריווח פנימי באחוזים מגובה האות (קטן יחד עם השמות)
  font: '', nameColor: '#1d1d1d', maxSize: 32, minSize: 18, layout: 'line', lineH: 1.15, headLineH: 1.15, lastBold: true, firstBold: false, titleBold: false,
  titleRel: 75, titleColor: '', titleFont: '', dedShow: true, dedColor: '#8a6a12', dedRel: 62, amtColor: '#8a6a12',
  head: true, headText: '', headColor: '#ffffff', headSize: 30, headFont: '',
  boxBg: '#ffffff', boxAlpha: 0, boxBorder: 0, boxBorderColor: '#c9a23f', boxRadius: 14, boxPad: 10,
  overflow: 'auto',
  cont: [], split: 'even', contHead: true, // קוביות המשך: [{ row, col, span, rowSpan }] · חלוקה: even = שווה, fill = למלא קודם את הראשונה
};

export const DEF = {
  mode: 'types',
  types: [
    { name: 'עמודי התווך', min: 1800, max: 0 },
    { name: 'בוני הבית', min: 720, max: 1799 },
    { name: 'תומכים', min: 360, max: 719 },
    { name: 'ידידים', min: 1, max: 359 },
  ],
  bg: { kind: 'grad', color: '#0f1d3a', color2: '#2a4a8a', image: '', dim: 35, fit: 'cover', pos: 'center' },
  images: [], // תמונות נוספות: { id, x, y, w (באחוזים מהמסך), op, front }
  fonts: { title: 'Suez One', names: 'Frank Ruhl Libre', custom: [] },
  rows: ['auto', 'auto', '1.15', '1', '1', '1'],
  title: { show: true, row: 1, col: 1, span: 12, text: '', sub: '', logo: '', logoH: 90, logoPos: 'top', lineH: 1.15, size: 64, subSize: 30, color: '#ffffff', subColor: '#f0d58a', font: '' },
  total: { show: true, row: 2, col: 1, span: 12, goal: true, count: true, size: 50, color: '#f4d27a', bar: '#e8b64a', font: '' },
  blocks: {
    t1: { row: 3, col: 1, span: 12, perRow: 4, frame: 'gold', frameColor: '#d4a531', frameW: 3, tileBg: '#fff8e6', tileAlpha: 96, nameColor: '#4a3300', maxSize: 46, minSize: 22, layout: 'stack2', font: 'Suez One', headColor: '#f4d27a', headSize: 36, boxBg: '#d4a531', boxAlpha: 14, boxBorder: 2, boxBorderColor: '#d4a531' },
    t2: { row: 4, col: 1, span: 4, frame: 'double', frameColor: '#2f5aa8' },
    t3: { row: 4, col: 5, span: 4 },
    t4: { row: 4, col: 9, span: 4, perRow: 3, maxSize: 26 },
    simple: { row: 3, col: 1, span: 12, rowSpan: 2, perRow: 5 },
  },
  hl: { on: true, color: '#ffd54a' },
  space: { y: 22, x: 30, gap: 16 }, // שוליים למעלה/למטה, בצדדים, ורווח בין הקוביות
  titles: 'asis', fixedTitle: '', anonText: 'הרוצה בעילום שמו',
};

/** תבניות מוכנות לסידור הקוביות (רק מקום ורוחב) */
export const PRESETS = {
  big1: { label: 'סוג 1 גדול למעלה, 3 מתחת', rows: ['auto', 'auto', '1.15', '1'], pos: { t1: [3, 1, 12], t2: [4, 1, 4], t3: [4, 5, 4], t4: [4, 9, 4] } },
  four: { label: '4 טורים זה לצד זה', rows: ['auto', 'auto', '1'], pos: { t1: [3, 1, 3], t2: [3, 4, 3], t3: [3, 7, 3], t4: [3, 10, 3] } },
  half: { label: 'סוג 1 חצי מסך, 3 בחצי השני', rows: ['auto', 'auto', '1', '1', '1'], pos: { t1: [3, 1, 6, 3], t2: [3, 7, 6], t3: [4, 7, 6], t4: [5, 7, 6] } },
  grid2: { label: '2 על 2', rows: ['auto', 'auto', '1', '1'], pos: { t1: [3, 1, 6], t2: [3, 7, 6], t3: [4, 1, 6], t4: [4, 7, 6] } },
};
/** סידורים מוכנים לפי מספר הסוגים */
const P3 = {
  three: { label: '3 טורים, סוג 1 באמצע', rows: ['auto', 'auto', '1'], pos: { t2: [3, 1, 4], t1: [3, 5, 4], t3: [3, 9, 4] } },
  big1: { label: 'סוג 1 גדול למעלה, 2 מתחת', rows: ['auto', 'auto', '1.15', '1'], pos: { t1: [3, 1, 12], t2: [4, 1, 6], t3: [4, 7, 6] } },
  half: { label: 'סוג 1 חצי מסך, 2 בחצי השני', rows: ['auto', 'auto', '1', '1'], pos: { t1: [3, 1, 6, 2], t2: [3, 7, 6], t3: [4, 7, 6] } },
  rows3: { label: '3 שורות זו מתחת לזו', rows: ['auto', 'auto', '1.2', '1', '1'], pos: { t1: [3, 1, 12], t2: [4, 1, 12], t3: [5, 1, 12] } },
};
const P2 = {
  mid: { label: 'סוג 1 באמצע, סוג 2 משני הצדדים', rows: ['auto', 'auto', '1'], pos: { t2: [3, 1, 4, 1, [[3, 9, 4]]], t1: [3, 5, 4] } },
  side: { label: '2 טורים זה לצד זה', rows: ['auto', 'auto', '1'], pos: { t1: [3, 1, 6], t2: [3, 7, 6] } },
  big1: { label: 'סוג 1 גדול למעלה, סוג 2 מתחת', rows: ['auto', 'auto', '1.3', '1'], pos: { t1: [3, 1, 12], t2: [4, 1, 12] } },
  wide1: { label: 'סוג 1 רחב, סוג 2 צר', rows: ['auto', 'auto', '1'], pos: { t1: [3, 1, 8], t2: [3, 9, 4] } },
};
const P1 = { full: { label: 'כל המסך', rows: ['auto', 'auto', '1'], pos: { t1: [3, 1, 12] } } };
export function presetsFor(n) { return n <= 1 ? P1 : n === 2 ? P2 : n === 3 ? P3 : PRESETS; }

export const GRID = 24;
/** ממיר מקום של קובייה מ-12 עמודות ל-24 */
export function to24(o) { o.col = ((Number(o.col) || 1) - 1) * 2 + 1; o.span = Math.min(24, (Number(o.span) || 12) * 2); return o; }
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
/** ההגדרות השמורות + ברירות המחדל (כל שדה חסר → ברירת מחדל) */
export function mergeDisplay(d) {
  const s = obj(d);
  const types = Array.isArray(s.types) && s.types.length ? s.types.slice(0, 4) : DEF.types;
  const blocks = {};
  [...TILE_IDS, 'simple'].forEach((id) => { const sb = obj(obj(s.blocks)[id]); const b = { ...TILE, ...DEF.blocks[id], ...sb };
    // הגדרה ישנה: ריווח בפיקסלים → באחוזים מהאות (לפי הגודל המקסימלי). ברירת המחדל הישנה (10) → הברירה החדשה
    if (sb.padY == null && sb.pad != null && Number(sb.pad) !== 10) { const mx = Number(b.maxSize) || 32; b.padY = Math.round((Number(sb.pad) / mx) * 100); b.padX = Math.round((Number(sb.pad) * 0.8 / mx) * 100); } b.cont = Array.isArray(b.cont) ? b.cont.filter((o) => o && typeof o === 'object').map((o) => ({ ...o })) : []; blocks[id] = b; });
  const out = {
    ...DEF, ...s, types,
    bg: { ...DEF.bg, ...obj(s.bg) }, fonts: { ...DEF.fonts, ...obj(s.fonts), custom: Array.isArray(obj(s.fonts).custom) ? s.fonts.custom : [] },
    images: Array.isArray(s.images) ? s.images.filter((x) => x && x.id) : [],
    space: { ...DEF.space, ...obj(s.space) },
    rows: Array.isArray(s.rows) && s.rows.length ? s.rows : DEF.rows,
    title: { ...DEF.title, ...obj(s.title) }, total: { ...DEF.total, ...obj(s.total) }, hl: { ...DEF.hl, ...obj(s.hl) }, blocks,
  };
  // המסך מחולק ל-24 עמודות. הגדרות ישנות (12 עמודות) — מכפילים את המקום והרוחב
  if (Number(s.grid) !== GRID) [out.title, out.total, ...Object.values(blocks), ...Object.values(blocks).flatMap((b) => b.cont)].forEach(to24);
  out.grid = GRID;
  return out;
}
