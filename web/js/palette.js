// Global search (Ctrl+K): pages and every record the user may see, by ID, title, user story, version or text.
import { t } from './i18n.js';
import { loadLinkable, PAGE_OF_SECTION, recordText, statusOfRec } from './links.js';
import { chip, clear, debounce, h, normalize, snippet } from './util.js';

const LIMIT = 40;
const cache = new WeakMap(); // prepared search text per record object (a saved record is a new object)

function prepare(r) {
  let p = cache.get(r);
  if (!p) {
    const d = r.data || {};
    const text = recordText(r);
    const fields = [r.key, d.release, d.sprint, d.env, d.story, d.module, d.app, statusOfRec(r), d.meta?.release, ...(d.idents || []), ...(r.tags || [])];
    p = { key: normalize(r.key), title: normalize(r.title), all: normalize(`${fields.filter(Boolean).join(' ')} ${text}`), text };
    cache.set(r, p);
  }
  return p;
}

/** Records that contain every word of the query, best first. */
export function rank(records, query) {
  const q = normalize(query.trim());
  const words = q.split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const out = [];
  for (const r of records) {
    const p = prepare(r);
    if (!words.every(w => p.all.includes(w))) continue;
    let score = p.key === q ? 100 : p.key.startsWith(q) ? 60 : 0;
    score += p.title.startsWith(q) ? 40 : p.title.includes(q) ? 30 : words.filter(w => p.title.includes(w)).length * 8;
    out.push({ r, score });
  }
  return out.sort((a, b) => b.score - a.score || (b.r.updated_at || 0) - (a.r.updated_at || 0));
}

export function openPalette(ctx) {
  if (document.querySelector('.palette')) return;
  const input = h('input', { type: 'search', id: 'pal-q', placeholder: t('pal_placeholder'), 'aria-label': t('pal_button'), autocomplete: 'off' });
  const list = h('div', { class: 'pal-list', role: 'listbox' });
  const foot = h('div', { class: 'pal-foot' }, t('loading'));
  const back = document.activeElement;
  let records = null, items = [], sel = 0;
  const close = () => { ov.remove(); back?.focus?.(); };
  const select = i => {
    if (!items.length) return;
    sel = (i + items.length) % items.length;
    [...list.children].forEach((el, n) => el.setAttribute('aria-selected', String(n === sel)));
    list.children[sel].scrollIntoView({ block: 'nearest' });
  };
  const item = (kind, title, sub, go) => ({ go, el: h('button', { type: 'button', class: 'pal-item', role: 'option', 'aria-selected': 'false', onclick: () => { ov.remove(); go(); } },
    chip(kind, 'info'), h('span', { class: 't' }, title), sub ? h('span', { class: 's' }, sub) : null) });

  function paint() {
    const q = input.value.trim(), nq = normalize(q);
    const pages = [...document.querySelectorAll('.nav a[data-page]')].map(a => a.dataset.page)
      .filter(p => !q || normalize(ctx.pageLabel(p)).includes(nq)).slice(0, q ? 3 : 20);
    const found = q && records ? rank(records, q) : [];
    items = [
      ...found.slice(0, LIMIT).map(({ r }) => {
        const d = r.data || {};
        const sub = [d.release, d.sprint, statusOfRec(r)].filter(Boolean).join(' · ');
        const body = snippet(prepare(r).text.slice(r.title.length).trim(), q.split(/\s+/), 100);
        return item(t('sec_' + r.section), [r.key && !r.key.startsWith('TREE:') ? r.key : '', r.title].filter(Boolean).join(' · '),
          [sub, body].filter(Boolean).join(' — '), () => ctx.openRecord(r));
      }),
      ...pages.map(p => item(t('pal_page'), ctx.pageLabel(p), '', () => ctx.navigate(p))),
    ];
    clear(list).append(...items.map(x => x.el));
    foot.textContent = !records ? t('loading') : !q ? t('pal_hint') : found.length ? t('pal_count', { n: found.length }) : t('no_match');
    sel = 0;
    select(0);
  }

  input.addEventListener('input', debounce(paint, 80));
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) close(); } },
    h('div', { class: 'palette', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('pal_button') }, input, list, foot));
  ov.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); select(sel + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); select(sel - 1); }
    else if (e.key === 'Enter' && items[sel]) { e.preventDefault(); ov.remove(); items[sel].go(); }
  });
  document.body.appendChild(ov);
  input.focus();
  paint();
  loadLinkable(ctx).then(all => { records = all.filter(r => ctx.canPage(PAGE_OF_SECTION[r.section])); paint(); })
    .catch(e => { foot.textContent = e.message; });
}
