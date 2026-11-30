// 📺 תצוגת התורמים של קמפיין — ungvar.org/campaign-screen.html?c=<slug>&m=screen|web|phone
//   הנתונים: השומר (webCampaign) — כמו דף הקמפיין. מתעדכן לבד כל 30 שניות.
//   הגדרות בקישור (נקבעות במסוף הקמפיין › ⚙ › תצוגת התורמים):
//   n=שמות 1/0 · a=סכומים 1/0 · an=label|hide (אנונימיים) · g=מד יעד 1/0 · k=מספר תורמים 1/0 · t=dark|light · l=he|yi|en · h=כותרת
import { CONFIG } from '../config.js';

const Q = new URLSearchParams(location.search);
const SLUG = String(Q.get('c') || '').toLowerCase();
const MODE = ['screen', 'web', 'phone'].includes(Q.get('m')) ? Q.get('m') : 'web';
const on = (k, d = '1') => (Q.get(k) ?? d) === '1';
const OPT = { names: on('n'), amounts: on('a'), anon: Q.get('an') === 'hide' ? 'hide' : 'label', goal: on('g'), count: on('k'), theme: Q.get('t') === 'light' ? 'light' : 'dark', lang: ['he', 'yi', 'en'].includes(Q.get('l')) ? Q.get('l') : 'he', head: Q.get('h') || '' };
const T = {
  he: { raised: 'נאספו', of: 'מתוך', donors: 'תורמים', anon: 'תורם אנונימי', recent: 'תורמים אחרונים', none: 'עדיין אין תורמים — היו הראשונים!', upd: 'עודכן', month: 'לחודש', err: 'לא ניתן לטעון את הקמפיין', donate: 'לתרומה' },
  yi: { raised: 'געזאמלט', of: 'פון', donors: 'נדבנים', anon: 'אן אנאנימער נדבן', recent: 'לעצטע נדבנים', none: 'נאך קיין נדבנים — זייט די ערשטע!', upd: 'דערהיינטיגט', month: 'א חודש', err: 'מ\'קען נישט לאדן דעם קאמפיין', donate: 'צו נדבה געבן' },
  en: { raised: 'raised', of: 'of', donors: 'donors', anon: 'Anonymous', recent: 'Recent donors', none: 'No donors yet — be the first!', upd: 'Updated', month: '/mo', err: 'Could not load the campaign', donate: 'Donate' },
}[OPT.lang];
const h = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = (n) => `$${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
const title = (c) => OPT.head || c[`title_${OPT.lang}`] || c.title_he || c.title_yi || c.title_en || '';
const sub = (c) => c[`sub_${OPT.lang}`] || c.sub_he || '';
const root = document.getElementById('cs-root');
let last = '';

async function load() {
  try {
    const r = await fetch(CONFIG.MOSAD_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'webCampaign', c: SLUG, preview: '1' }) });
    const d = await r.json();
    if (!d || d.error || !d.campaign) throw new Error(d?.error || 'no');
    render(d);
  } catch {
    if (!last) root.innerHTML = `<p class="cs-err">${h(T.err)}</p>`;
  }
}

function render(d) {
  const c = d.campaign;
  const goal = Number(c.goal) || 0;
  const m = c.match;
  const extra = m ? d.raised * (m.mult - 1) : 0;
  const total = d.raised + (m && m.cap ? Math.min(extra, m.cap) : extra);
  const pct = goal ? Math.min(100, Math.round((total / goal) * 100)) : 0;
  const list = OPT.names && c.donors_mode !== 'none'
    ? (d.recent || []).filter((x) => !(x.anon && OPT.anon === 'hide')).slice(0, MODE === 'screen' ? 15 : 30) : [];
  const nm = (x) => (x.anon ? T.anon : (OPT.lang === 'en' ? x.en || x.he : x.he || x.en));
  const amt = (x) => (OPT.amounts && x.amount != null ? `<span class="cs-amt">${money(x.amount)}${x.monthly ? ` ${h(T.month)}` : ''}</span>` : '');
  const html = `<header class="cs-head"><img src="img/logo.png" alt="" class="cs-logo"><div><h1>${h(title(c))}</h1>${sub(c) ? `<p class="cs-subt">${h(sub(c))}</p>` : ''}</div></header>
    <section class="cs-total"><div class="cs-big">${money(total)}</div>
      <div class="cs-line">${h(T.raised)}${goal && OPT.goal ? ` ${h(T.of)} <b>${money(goal)}</b>` : ''}${OPT.count ? ` · <b>${d.donors}</b> ${h(T.donors)}` : ''}</div>
      ${goal && OPT.goal ? `<div class="cs-bar"><i style="width:${pct}%"></i><span>${pct}%</span></div>` : ''}</section>
    ${OPT.names && c.donors_mode !== 'none' ? `<section class="cs-list"><h2>${h(T.recent)}</h2>${list.length
      ? `<div class="cs-grid">${list.map((x) => `<div class="cs-dn${x.anon ? ' anon' : ''}"><b><bdi>${h(nm(x))}</bdi></b>${amt(x)}</div>`).join('')}</div>`
      : `<p class="cs-none">${h(T.none)}</p>`}</section>` : ''}
    <footer class="cs-foot">${MODE !== 'phone' ? `${h(T.donate)}: <b dir="ltr">ungvar.org/campaign.html?c=${h(SLUG)}</b> · ` : ''}<span class="cs-upd">${h(T.upd)} ${new Date().toLocaleTimeString(OPT.lang === 'en' ? 'en-US' : 'he-IL', { hour: '2-digit', minute: '2-digit' })}</span></footer>`;
  if (html !== last) { root.innerHTML = html; last = html; }
}

document.documentElement.lang = OPT.lang === 'en' ? 'en' : OPT.lang;
document.documentElement.dir = OPT.lang === 'en' ? 'ltr' : 'rtl';
document.body.className = `cs-${MODE} cs-${OPT.theme}`;
if (!SLUG) root.innerHTML = `<p class="cs-err">${h(T.err)}</p>`;
else { load(); setInterval(load, 30000); }
if (MODE === 'screen') document.addEventListener('dblclick', () => { document.documentElement.requestFullscreen?.().catch(() => {}); });
