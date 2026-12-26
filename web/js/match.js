// Links new functions (release notes) to test cases, specifications, procedures and PO sessions.
import { normalize, plainText, tokens } from './util.js';

export const ALL_COVER_COLS = ['regspec', 'test', 'spec', 'procedure', 'session'];
export const COVER_COLS = ALL_COVER_COLS;
/** Columns shown: the PO-session column only while the PO page is visible. */
export const coverCols = ctx => ALL_COVER_COLS.filter(c => c !== 'session' || !ctx?.isHidden?.('transcripts'));

export function codeRegex(settings) {
  try { return new RegExp(settings.feature_code_regex || '\\b[A-Z]{2,5}-\\d{2,6}\\b', 'g'); }
  catch { return /\b[A-Z]{2,5}-\d{2,6}\b/g; }
}

// Matching compares every function with every test case and specification. The text of each item is prepared
// once (lower case, words, title words) and looked up through an index, instead of being parsed for every pair.
const RUN_RE = /[a-z0-9]+/g;
const isWordChar = ch => ch !== undefined && /[a-z0-9]/.test(ch);

/** Is `key` in the text as a whole code (not as a part of a longer one)? Both already in lower case. */
function hasKeyLower(text, key) {
  for (let i = text.indexOf(key); i !== -1; i = text.indexOf(key, i + 1)) {
    if (!isWordChar(text[i - 1]) && !isWordChar(text[i + key.length])) return true;
  }
  return false;
}

const push = (map, k, v) => { const l = map.get(k); if (l) l.push(v); else map.set(k, [v]); };

/** Index over items: finds the ones that contain a code, and the ones with a similar title. */
export function matchIndex(items, textOf) {
  const texts = [], heads = [], byRun = new Map(), byTitle = new Map(), byHead = new Map();
  items.forEach((it, i) => {
    const text = textOf(it);
    const lower = text.toLowerCase();
    texts.push(lower);
    for (const w of new Set(lower.match(RUN_RE) || [])) push(byRun, w, i);
    const title = new Set(tokens(it.title || '')), head = new Set(tokens(text.slice(0, 400)));
    heads.push([title.size, head.size]);
    for (const w of title) push(byTitle, w, i);
    for (const w of head) push(byHead, w, i);
  });

  function withKey(key) {
    const k = String(key || '').toLowerCase();
    if (!k) return [];
    const runs = k.match(RUN_RE);
    // every word of the code must be in the text: check only the items that have its rarest word
    let cand = runs ? null : items.map((_, i) => i);
    for (const w of runs || []) { const l = byRun.get(w) || []; if (!cand || l.length < cand.length) cand = l; }
    return cand.filter(i => hasKeyLower(texts[i], k));
  }

  /** [{item, how:'code'|'title', score}] best first. */
  function find(feature, threshold) {
    const coded = new Set(withKey(feature.key));
    const words = new Set(tokens(feature.title || ''));
    const count = map => { const n = new Map(); for (const w of words) for (const i of map.get(w) || []) n.set(i, (n.get(i) || 0) + 1); return n; };
    const inTitle = count(byTitle), inHead = count(byHead);
    const out = [];
    for (const i of [...new Set([...coded, ...inTitle.keys(), ...inHead.keys()])].sort((a, b) => a - b)) {
      if (coded.has(i)) { out.push({ item: items[i], how: 'code', score: 1 }); continue; }
      const [nt, nh] = heads[i];
      const s = Math.max(nt ? (inTitle.get(i) || 0) / Math.min(words.size, nt) : 0, nh ? (inHead.get(i) || 0) / Math.min(words.size, nh) * 0.9 : 0);
      if (s >= threshold) out.push({ item: items[i], how: 'title', score: s });
    }
    return out.sort((a, b) => b.score - a.score);
  }
  return { find, withKey };
}

/** Release-note functions plus one row per RegTest document whose user story is not in the release notes. */
export function coverageRows(features, specs) {
  const keys = new Set(features.map(f => String(f.key || '').toUpperCase()).filter(Boolean));
  const extra = [];
  for (const d of specs.filter(s => s.kind === 'regspec')) {
    const ids = d.data?.idents || [];
    if (ids.some(i => keys.has(i.toUpperCase()))) continue;
    const key = ids[0] || d.key;
    keys.add(String(key).toUpperCase());
    extra.push({ id: 'doc:' + d.id, key, title: d.title, virtual: true, doc: d, body: ids.join(' '),
      data: { release: d.data?.release || '', sprint: d.data?.sprint || '', module: '', idents: ids } });
  }
  return [...features, ...extra];
}

let lastCoverage = null;
/** The coverage of every function. The result is kept until one of the lists or the settings change. */
export function buildCoverage(input) {
  const { features, tests, specs, transcripts = [], errors = [], settings, cols = ALL_COVER_COLS } = input;
  const lists = [features, tests, specs, transcripts, errors], opts = `${settings.match_threshold}|${cols.join()}`;
  // lists come from the page cache, so the same list object means the same data (an empty one is always the same)
  const same = (a, b) => a === b || (!a.length && !b.length);
  if (lastCoverage && lastCoverage.opts === opts && lastCoverage.lists.every((l, i) => same(l, lists[i]))) return lastCoverage.rows;
  const rows = computeCoverage({ features, tests, specs, transcripts, errors, settings, cols });
  lastCoverage = { lists, opts, rows };
  return rows;
}

function computeCoverage({ features, tests, specs, transcripts, errors, settings, cols }) {
  const thr = Number(settings.match_threshold) || 0.5;
  const ofKind = kind => specs.filter(s => s.kind === kind);
  const openErrors = errors.filter(e => /^(new|assigned|processing|open)$/i.test(String(e.data?.own_status || e.data?.status || '').trim()));
  const sessTexts = transcripts.map(tr => ({ ...tr, _text: `${tr.title}\n${tr.data?.cleaned || tr.data?.raw || ''}\n${tr.data?.summary || ''}` }));
  const specText = x => `${x.key} ${x.title} ${plainText(x.body)}`;
  const ix = {
    regspec: matchIndex(ofKind('regspec'), x => `${x.key} ${x.title} ${(x.data?.idents || []).join(' ')}`),
    test: matchIndex(tests, x => `${x.key} ${x.title} ${plainText(x.body)} ${plainText(x.data?.notes)} ${x.data?.feature || ''} ${x.data?.main || ''} ${x.data?.sub || ''}`),
    spec: matchIndex(ofKind('spec'), specText),
    procedure: matchIndex(ofKind('procedure'), specText),
    session: matchIndex(sessTexts, x => x._text),
    errors: matchIndex(openErrors, e => `${e.title} ${plainText(e.body)} ${plainText(e.data?.notes)}`),
  };
  return coverageRows(features, specs).map(f => {
    const ov = f.data?.overrides || {};
    const idsOf = f.data?.idents?.length ? f.data.idents : [f.key].filter(Boolean);
    const m = {
      regspec: f.virtual ? [{ item: f.doc, how: 'code', score: 1 }] : ix.regspec.find(f, thr),
      test: ix.test.find(f, Math.max(thr, 0.55)),
      spec: ix.spec.find(f, thr),
      procedure: ix.procedure.find(f, thr),
      session: ix.session.find(f, Math.max(thr, 0.6)),
    };
    const status = {};
    for (const c of ALL_COVER_COLS) {
      status[c] = ov[c] === 'na' ? 'na' : ov[c] === 'ok' ? 'ok' : m[c].length ? (m[c][0].how === 'code' || m[c][0].score >= 0.75 ? 'ok' : 'weak') : 'gap';
    }
    if (status.regspec === 'ok' && m.regspec[0] && !/approved|freigegeben|done|aprobat/i.test(m.regspec[0].item.data?.status || '') && !ov.regspec) status.regspec = 'weak';
    const errs = [...new Set(idsOf.flatMap(id => ix.errors.withKey(id)))].sort((a, b) => a - b).map(i => openErrors[i]);
    const gaps = cols.filter(c => status[c] === 'gap').length;
    return { feature: f, m, status, gaps, errors: errs };
  });
}

export function featuresFromDoc(doc, settings) {
  const re = codeRegex(settings);
  const reTest = new RegExp(re.source);
  const out = [];
  let cur = null;
  const push = () => { if (cur && cur.title) out.push(cur); };
  for (const b of doc.blocks || [{ type: 'p', text: doc.text || '' }]) {
    if (b.type === 'table') {
      const [head, ...rows] = b.rows;
      const ti = head.findIndex(x => /title|titel|name|function|funktion|func|feature/i.test(normalize(x)));
      for (const r of rows) {
        const text = r.join(' ');
        const key = (text.match(re) || [''])[0];
        const title = (ti >= 0 ? r[ti] : r.find(c => c && !reTest.test(c)) || r[0] || '').trim();
        if (title) out.push({ key, title, body: text, data: {} });
      }
      continue;
    }
    const lines = b.type === 'h' ? [b.text] : String(b.text).split('\n');
    for (const line of lines) {
      const code = line.match(re)?.[0] || '';
      if (b.type === 'h' || (code && line.trim().length < 160)) {
        push();
        cur = { key: code, title: line.replace(code, '').replace(/^[\s:–\-]+|[\s:–\-]+$/g, '').trim() || line.trim(), body: '', data: {} };
      } else if (cur) cur.body += (cur.body ? '\n' : '') + line;
    }
  }
  push();
  // when the document uses function codes, headings without a code are chapter titles, not functions
  return out.some(f => f.key) ? out.filter(f => f.key) : out;
}
