// OBS links: lurk.ryona.online/?obs&look=typed opens straight into the camera with no controls.
// Options: look, set (JSON of changed settings), camera (part of its name), source=pond, mirror=1, shape, quality.
import { DEFAULTS, PRESETS, SECTIONS } from './presets.js';

const CONTROLS = Object.fromEntries(SECTIONS.flatMap(s => s[1]).map(c => [c.key, c]));
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');

// Links can come from anyone, so only known settings with sensible values get through.
export function clean(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw)) {
    const c = Object.hasOwn(CONTROLS, k) ? CONTROLS[k] : null; if (!c) continue;
    if (c.type === 'range' && Number.isFinite(v)) out[k] = Math.min(c.max, Math.max(c.min, v));
    if (c.type === 'pick' && c.opts.some(o => o[0] === v)) out[k] = v;
    if (c.type === 'check' && typeof v === 'boolean') out[k] = v;
    if (c.type === 'color' && /^#[0-9a-f]{6}$/i.test(v)) out[k] = v;
    if (c.type === 'text' && typeof v === 'string') out[k] = v.slice(0, 60);
  }
  return out;
}
export function readLink(search) {
  const q = new URLSearchParams(search); if (!q.has('obs')) return null;
  let extra = {}; try { extra = clean(JSON.parse(q.get('set') || '{}')); } catch { /* ignore a damaged link */ }
  const preset = PRESETS.find(p => slug(p[0]) === slug(q.get('look') || 'typed'));
  const num = (k, list, d) => list.includes(+q.get(k)) && q.has(k) ? +q.get(k) : d;
  return {
    settings: { ...DEFAULTS, ...(q.get('look') === 'custom' ? {} : preset?.[1]), ...extra }, camera: q.get('camera') || '', source: q.get('source') === 'pond' ? 'pond' : 'cam',
    mirror: q.get('mirror') === '1', aspect: num('shape', [0, 1.7778, 1.3333, 1, 0.8, 0.5625], 0), limit: num('quality', [720, 1080, 99999], 1080),
  };
}
export function makeLink(S, { camera, mirror, aspect, limit, pond }) {
  const diff = base => Object.fromEntries(Object.keys(DEFAULTS).filter(k => S[k] !== base[k]).map(k => [k, S[k]]));
  // Start from whichever preset needs the fewest changes, to keep the link short.
  const best = [['custom', {}], ...PRESETS].map(([n, o]) => [slug(n), diff({ ...DEFAULTS, ...o })]).sort((a, b) => JSON.stringify(a[1]).length - JSON.stringify(b[1]).length)[0];
  const q = new URLSearchParams({ look: best[0] });
  if (Object.keys(best[1]).length) q.set('set', JSON.stringify(best[1]));
  if (pond) q.set('source', 'pond'); else if (camera) q.set('camera', camera);
  if (mirror) q.set('mirror', '1'); if (+aspect) q.set('shape', aspect); if (+limit !== 1080) q.set('quality', limit);
  return (location.protocol.startsWith('http') ? location.origin + location.pathname : 'https://lurk.ryona.online/') + '?obs&' + q;
}
