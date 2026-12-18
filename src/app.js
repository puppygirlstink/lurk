import { Input, Output, Conversion, BlobSource, BufferTarget, Mp4OutputFormat, WebMOutputFormat, ALL_FORMATS, getFirstEncodableVideoCodec, getFirstEncodableAudioCodec, CanvasSource, MediaStreamAudioTrackSource } from 'mediabunny';
import { Tracker } from './tracker.js';
import { Renderer } from './renderer.js';
import { Pond } from './pond.js';
import { DEFAULTS, PRESETS, SECTIONS } from './presets.js';
import { readLink, makeLink } from './link.js';
import { Depth, needsDepth } from './depth.js';

const $ = id => document.getElementById(id);
const load = (k, d) => { try { return JSON.parse(localStorage.getItem('lurk.' + k)) ?? d; } catch { return d; } };
const obs = readLink(location.search); // set when opened as an OBS browser source
const save = (k, v) => { if (obs) return; try { localStorage.setItem('lurk.' + k, JSON.stringify(v)); } catch { /* private mode */ } };
const DETECT = ['detect', 'sens', 'min', 'max', 'merge', 'split', 'hold', 'steady', 'pick'];

let S = obs ? obs.settings : { ...DEFAULTS, ...PRESETS[0][1], ...load('settings', {}) };
let mine = load('mine', []), active = load('active', 'Tagged');
const setup = { aspect: 0, limit: 1080, mirror: false, mic: false, ...load('setup', {}), ...(obs && { aspect: obs.aspect, limit: obs.limit, mic: false }) };
const video = document.createElement('video'); video.playsInline = true; video.muted = true;
const src = document.createElement('canvas'), sx = src.getContext('2d');
const depth = globalThis.lurkDepth = new Depth(), tracker = new Tracker(), pond = new Pond();
let view, thumbs, kind = 'pond', file = null, image = null, stream = null, trim = [0, 0];
let frame = 0, lastT = -1, lastNow = 0, paused = false, dirty = true, busy = false, conversion = null;

/* ---------- messages ---------- */
let toastTimer;
function toast(t, ms = 5000) { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, ms); }

/* ---------- picture size ---------- */
function shape(w, h) {
  const a = +setup.aspect || w / h; let W = w, H = h;
  if (a > w / h) H = w / a; else W = h * a;
  const k = Math.min(1, setup.limit / Math.min(W, H)), even = v => Math.max(16, Math.round(v * k / 2) * 2);
  return [even(W), even(H)];
}
function place(sw, sh, draw, flip) {
  const [w, h] = shape(sw, sh);
  if (src.width !== w || src.height !== h) { src.width = w; src.height = h; tracker.reset(); depth.reset(); }
  view.resize(w, h);
  const k = Math.max(w / sw, h / sh), dw = sw * k, dh = sh * k;
  sx.save(); sx.fillStyle = '#000'; sx.fillRect(0, 0, w, h); if (flip) { sx.translate(w, 0); sx.scale(-1, 1); }
  draw(sx, (w - dw) / 2, (h - dh) / 2, dw, dh); sx.restore();
}
const pad = (n, l = 2) => String(Math.floor(n)).padStart(l, '0');
const tc = t => { const d = Math.floor(t * 10 + 1e-6); return `${pad(d / 600)}:${pad(d / 10 % 60)}.${d % 10}`; };
const now = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };

/* ---------- main loop ---------- */
function tick(t) {
  requestAnimationFrame(tick);
  if (busy) return;
  // In step: work on one frame at a time and show it only once its own depth is ready, so edges never trail the picture.
  const step1 = S.dsync && kind !== 'image' && depth.state === 'on' && needsDepth(S);
  if (step1 && depth.busy) return;
  if (held && step1) { held = false; paint(t, true); return; }
  held = false;
  const dt = Math.min(0.1, (t - lastNow) / 1000 || 0.016); lastNow = t;
  let fresh = false, step = dt;
  if (kind === 'pond') {
    if (!paused) { pond.step(dt); fresh = true; }
    if (fresh || dirty) place(1280, 720, (x, ...r) => x.drawImage(pond.canvas, ...r), false);
  } else if (kind === 'image') {
    if (dirty && !(depth.busy && needsDepth(S))) { place(image.width, image.height, (x, ...r) => x.drawImage(image, ...r), setup.mirror); for (let i = 0; i < 4; i++) tracker.step(src, S, 0.25); }
  } else if (video.readyState >= 2 && video.videoWidth) {
    if (kind === 'file' && !video.paused && !scrubbing && (video.currentTime >= trim[1] || video.currentTime < trim[0] - 0.1)) video.currentTime = trim[0];
    const ct = video.currentTime; fresh = ct !== lastT; step = ct > lastT ? ct - lastT : 1 / 30; lastT = ct;
    if (fresh || dirty) place(video.videoWidth, video.videoHeight, (x, ...r) => x.drawImage(video, ...r), setup.mirror);
  } else return;
  if (fresh) { tracker.step(src, S, step); frame++; }
  wantDepth(fresh);
  if (step1 && fresh && depth.busy) { held = true; return; }
  paint(t, fresh);
}
let held = false;
function paint(t, fresh) {
  if (fresh || dirty) view.render(src, tracker, tracker.blobs, S, { frame, time: t / 1000, depth: depth.data && depth, stamp: kind === 'file' ? tc(video.currentTime) : now() });
  if (recorder && (fresh || performance.now() - recStart > (recorder.last + 0.5) * 1000)) recordFrame();
  dirty = depth.state === 'on' && S.sweep > 0; // the scan line moves even when the picture doesn't
  if (!obs && !recorder && (owed > 0 || (fresh && frame % 4 === 0))) { owed--; thumb(); }
  if (kind === 'file') timeline();
  if (recorder) $('rec').textContent = 'Stop ' + tc((performance.now() - recStart) / 1000);
}

/* ---------- depth ---------- */
let depthKey = '';
function wantDepth(fresh) {
  if (!needsDepth(S)) return;
  if (depth.state === 'off' && obs && !depth.failed) return void turnOnDepth();
  if (depth.state !== 'on' || depth.busy) return;
  const key = [kind, src.width, src.height, S.dsize, lastT, setup.mirror].join(); // redo a still picture only when something that matters changed
  if (!fresh && key === depthKey) return; depthKey = key;
  depth.run(src, { size: S.dsize, steady: S.dsteady, fresh: !fresh }).then(() => { dirty = true; }, e => { depth.state = 'off'; depth.loading = null; depth.failed = true; toast('Depth stopped: ' + e.message, 9000); drawControls(); });
}
async function turnOnDepth() {
  const say = t => { if (obs) { $('help').hidden = !t; $('help').textContent = t; } else { $('busy').hidden = !t; $('busyText').textContent = t; } };
  $('cancel').hidden = true; $('bar').value = 0;
  try { await depth.load(p => { $('bar').value = p; say(p < 1 ? `Getting the depth model, ${Math.floor(p * 100)}%` : 'Starting the depth model'); }); depth.failed = false; depthKey = ''; dirty = true; owed = tiles.length; }
  catch (e) { depth.failed = true; toast('Depth is unavailable: ' + e.message + '.', 12000); }
  say(''); $('cancel').hidden = false; if (!obs) drawControls(); else if (depth.failed) say('Depth looks cannot run here. Use Window Capture on the Lurk site instead.');
}
const crop = { c: document.createElement('canvas') };
function thumbDepth(ox, oy, w, h) { // previews are cropped to 16:9, so crop the depth the same way
  if (!depth.data) return null; if (Math.abs(ox) < 1 && Math.abs(oy) < 1) return depth;
  if (crop.version !== depth.version) {
    const W = crop.w = 88, H = crop.h = 50, d = crop.data = new Float32Array(W * H); crop.version = depth.version;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const X = ((x + 0.5) / W * TW - ox) / w, Y = ((y + 0.5) / H * TH - oy) / h; d[y * W + x] = depth.data[Math.min(depth.h - 1, Math.max(0, Y * depth.h | 0)) * depth.w + Math.min(depth.w - 1, Math.max(0, X * depth.w | 0))]; }
  }
  return crop;
}

/* ---------- live previews of every look ---------- */
const TW = 264, TH = 150, small = document.createElement('canvas'); small.width = TW; small.height = TH; const smx = small.getContext('2d');
let turn = 0, owed = 0, tiles = [];
function thumb() {
  const el = tiles[turn++ % tiles.length], k = Math.max(TW / src.width, TH / src.height), w = src.width * k, h = src.height * k, ox = (TW - w) / 2, oy = (TH - h) / 2;
  smx.drawImage(src, ox, oy, w, h);
  const blobs = tracker.blobs.slice(0, 10).map(b => ({ ...b, x: (b.x * w + ox) / TW, y: (b.y * h + oy) / TH, w: b.w * w / TW, h: b.h * h / TH, path: b.path.map(p => [(p[0] * w + ox) / TW, (p[1] * h + oy) / TH, p[2]]) }));
  thumbs.render(small, tracker, blobs, { ...el.look, ghost: 0, stamp: false }, { frame, time: performance.now() / 1000, depth: thumbDepth(ox, oy, w, h), boost: 2.4 });
  el.firstChild.getContext('2d').drawImage(thumbs.canvas, 0, 0);
}
function drawLooks() {
  const box = $('looks'); box.textContent = ''; tiles = [];
  const add = (name, over, own) => {
    const cell = document.createElement('div'), b = document.createElement('button'), c = document.createElement('canvas'), s = document.createElement('span');
    cell.className = 'cell'; b.className = 'look'; c.width = TW; c.height = TH; s.textContent = name; if (needsDepth({ ...DEFAULTS, ...over })) s.className = 'beta'; b.append(c, s);
    b.look = { ...DEFAULTS, ...over }; b.onclick = () => choose(name, over, own); cell.append(b); tiles.push(b);
    if (own) {
      const x = document.createElement('button'); x.className = 'x'; x.textContent = '×'; x.setAttribute('aria-label', 'Delete ' + name);
      x.onclick = () => { if (!confirm(`Delete “${name}”?`)) return; mine = mine.filter(m => m[0] !== name); save('mine', mine); drawLooks(); }; cell.append(x);
    }
    box.append(cell);
  };
  const k = document.createElement('button'); k.id = 'keep'; k.textContent = 'Keep this look';
  k.onclick = () => { let i = 1; while (mine.some(m => m[0] === 'My look ' + i)) i++; active = 'My look ' + i; mine.unshift([active, { ...S }]); save('mine', mine); drawLooks(); box.scrollLeft = 0; };
  box.append(k); mine.forEach(([n, o]) => add(n, o, true)); PRESETS.forEach(([n, o]) => add(n, o)); mark(); owed = tiles.length;
}
const baseDetect = { ...Object.fromEntries(DETECT.map(k => [k, DEFAULTS[k]])), ...load('detect', {}) };
function choose(name, over, own) { active = name; S = own ? { ...DEFAULTS, ...over } : { ...DEFAULTS, ...baseDetect, ...over }; commit(); drawControls(); mark(); if (needsDepth(S) && depth.state === 'off') { if (depth.reason) toast('Depth cannot run here: ' + depth.reason + '.', 9000); else turnOnDepth(); } }
function mark() { for (const b of tiles) { const on = b.lastChild.textContent === active; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } save('active', active); }

/* ---------- settings panel ---------- */
const past = []; let committed = JSON.stringify(S);
function commit() {
  dirty = true; const j = JSON.stringify(S); if (j === committed) return;
  past.push(committed); if (past.length > 100) past.shift(); committed = j; save('settings', S); $('undo').disabled = false;
}
function undo() { if (!past.length) return; committed = past.pop(); S = JSON.parse(committed); save('settings', S); $('undo').disabled = !past.length; active = ''; mark(); drawControls(); dirty = true; }
function set(k, v, done) {
  S[k] = v; dirty = true;
  if (DETECT.includes(k)) { baseDetect[k] = v; save('detect', baseDetect); if (k === 'detect') tracker.reset(); }
  if (active) { active = ''; mark(); }
  if (done) commit();
}
const show = (c, v) => c.step >= 0.5 ? String(v) : c.key === 'min' ? v.toFixed(2) + '%' : c.key === 'hold' ? v.toFixed(2) + ' s' : Math.round(v * 100) + '%';
function drawControls() {
  const root = $('controls'), focus = document.activeElement?.id; root.textContent = '';
  $('stage').classList.toggle('pick', S.detect === 'colour');
  const el = (t, o = {}) => Object.assign(document.createElement(t), o);
  for (const [title, list, when] of SECTIONS) {
    if (when && !when(S)) continue;
    const sec = el('section'); sec.append(el('h2', { textContent: title }));
    if (title === 'Depth' && depth.state !== 'on') {
      if (depth.reason) { sec.append(el('span', { textContent: 'Depth cannot run here: ' + depth.reason + '. Every other look still works.' })); root.append(sec); continue; }
      const b = el('button', { textContent: depth.state === 'loading' ? 'Starting depth…' : 'Turn on depth', disabled: depth.state === 'loading' }); b.onclick = () => { turnOnDepth(); drawControls(); };
      sec.append(el('span', { textContent: 'Beta. Estimates how far away everything is, using your graphics card. Downloads about 26 MB the first time.' + (/Mobi|Android|iPhone/.test(navigator.userAgent) ? ' Phones may be slow.' : '') }), b); root.append(sec); continue;
    }
    for (const c of list) {
      if (c.when && !c.when(S)) continue;
      const d = el('div', { className: 'ctl' }), id = 'c-' + c.key;
      if (c.type === 'pick') {
        const g = el('div', { className: 'chips' }); g.setAttribute('role', 'group'); g.setAttribute('aria-label', title + ': ' + c.name);
        for (const [v, n] of c.opts) {
          const b = el('button', { id: id + v, textContent: n, className: S[c.key] === v ? 'on' : '' });
          b.setAttribute('aria-pressed', S[c.key] === v); b.onclick = () => { set(c.key, v, true); drawControls(); }; g.append(b);
        }
        if (c.name !== 'Style') d.append(el('span', { textContent: c.name })); d.append(g);
      } else {
        const l = el('label', { htmlFor: id }), i = el('input', { id });
        if (c.type === 'range') {
          const o = el('output', { textContent: show(c, S[c.key]) }); l.append(el('span', { textContent: c.name }), o);
          Object.assign(i, { type: 'range', min: c.min, max: c.max, step: c.step }); i.value = S[c.key]; i.title = 'Double-click to reset';
          i.oninput = () => { set(c.key, +i.value); o.textContent = show(c, +i.value); }; i.onchange = commit;
          i.ondblclick = () => { set(c.key, DEFAULTS[c.key], true); i.value = DEFAULTS[c.key]; o.textContent = show(c, DEFAULTS[c.key]); }; d.append(l, i);
        } else if (c.type === 'check') {
          i.type = 'checkbox'; i.checked = S[c.key]; l.className = 'check'; l.append(i, c.name); i.onchange = () => { set(c.key, i.checked, true); drawControls(); }; d.append(l);
        } else if (c.type === 'color') {
          i.type = 'color'; i.value = S[c.key]; l.className = 'color'; l.append(i, c.name); i.oninput = () => set(c.key, i.value); i.onchange = commit; d.append(l);
        } else { i.type = 'text'; i.value = S[c.key]; i.maxLength = 60; l.textContent = c.name; i.oninput = () => set(c.key, i.value); i.onchange = commit; d.append(l, i); }
      }
      sec.append(d);
    }
    root.append(sec);
  }
  if (focus?.startsWith('c-')) $(focus)?.focus({ preventScroll: true });
}
const hue = h => '#' + [0, 8, 4].map(n => { const k = (n + h / 30) % 12; return Math.round(255 * (0.58 - 0.42 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }).join('');
function shuffle() {
  const r = a => a[Math.random() * a.length | 0], chance = p => Math.random() < p, h = Math.random() * 360, a = hue(h), b = hue(h + 180);
  const opts = k => SECTIONS.flatMap(s => s[1]).find(c => c.key === k).opts.map(o => o[0]), look = r(opts('look'));
  S = {
    ...DEFAULTS, ...baseDetect, look, only: look !== 'original' && chance(0.25), level: r([1, 1, 0.6, 0.35]), cell: 7 + Math.random() * 24 | 0, chars: r(opts('chars').slice(0, -1)), inkSrc: chance(0.5), ink: r(['#ffffff', a]), paper: r(['#000000', '#111111', b]),
    fill: r(['same', ...opts('fill')]), shape: r(opts('shape')), links: r(['none', 'none', 'near', 'chain']), label: r(['none', 'id', 'id', 'xy', 'size']), color: r(['#ffffff', a, b]), line: r([1, 2, 3, 5]), text: r([12, 15, 22, 34]), tag: chance(0.4), square: chance(0.4), grow: Math.round(14 + Math.random() * 20) / 20, split: Math.round(10 + Math.random() * 50) / 100,
    trail: chance(0.25) ? 0.5 : 0, ghost: chance(0.2) ? 0.5 : 0, shift: chance(0.25) ? 0.3 : 0, glow: chance(0.3) ? 0.4 : 0, scan: chance(0.2) ? 0.4 : 0, grain: chance(0.3) ? 0.3 : 0,
  };
  active = ''; mark(); commit(); drawControls();
}

/* ---------- sources ---------- */
let audio = null;
function sound() { // the clip goes to the speakers (mutable) and to recordings (never muted)
  if (audio) return audio;
  const ctx = new AudioContext(), node = ctx.createMediaElementSource(video), gain = ctx.createGain(), tap = ctx.createMediaStreamDestination();
  node.connect(gain).connect(ctx.destination); node.connect(tap); audio = { ctx, gain, tap }; return audio;
}
function stopSource() {
  stopRec(); stream?.getTracks().forEach(t => t.stop()); stream = null; video.pause(); video.srcObject = null;
  if (video.src) { video.onerror = null; URL.revokeObjectURL(video.src); video.removeAttribute('src'); video.load(); }
  file = image = null; lastT = -1; paused = false; tracker.reset(); depth.reset(); depthKey = '';
}
function use(k) {
  kind = k; dirty = true; owed = tiles.length; $('time').hidden = $('export').hidden = k !== 'file'; $('camRow').hidden = k !== 'cam';
  for (const id of ['cam', 'screen', 'pond']) $(id).classList.toggle('on', id === k);
  $('open').classList.toggle('on', k === 'file' || k === 'image');
  $('mirror').checked = setup.mirror = k === 'cam'; $('mirror').closest('label').hidden = k === 'pond';
}
async function live(get, k) {
  if (!navigator.mediaDevices) return toast('This browser does not allow camera or screen access here. Try Chrome or Edge.');
  let s;
  try { s = await get(); } catch (e) {
    const why = {
      NotAllowedError: k === 'cam' ? 'Camera access was blocked. Allow it from the icon in the address bar, then press Camera again.' : 'Screen sharing was cancelled.',
      NotFoundError: 'No camera found. Plug one in, or open a file.', NotReadableError: 'Another app is using the camera. Close it, then press Camera again.',
    };
    return toast(why[e.name] || 'Could not start: ' + e.message, 8000);
  }
  stopSource(); stream = s; video.srcObject = s; video.muted = true;
  s.getVideoTracks()[0].onended = () => { if (stream === s) { stopSource(); use('pond'); toast('That source stopped, so the koi are back.'); } };
  await video.play().catch(() => {}); use(k);
  if (k === 'cam') {
    const list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'), id = s.getVideoTracks()[0].getSettings().deviceId;
    $('camPick').replaceChildren(...list.map((d, i) => new Option(d.label || 'Camera ' + (i + 1), d.deviceId, false, d.deviceId === id)));
  }
}
async function obsCamera() {
  // Device names are hidden until the camera has been allowed once, so open any camera first, then swap to the named one.
  const help = t => { $('help').hidden = !t; $('help').textContent = t || ''; const i = (t || '').indexOf('--'); if (i > 0) { const b = document.createElement('b'); b.className = 'flag'; b.textContent = t.slice(i); $('help').replaceChildren(t.slice(0, i), b); } };
  const want = obs.camera.toLowerCase(), media = navigator.mediaDevices, ask = id => media.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 }, ...(id ? { deviceId: { exact: id } } : {}) } });
  try {
    if (!media) throw new DOMException('', 'NotAllowedError');
    const named = async () => want && (await media.enumerateDevices()).find(d => d.kind === 'videoinput' && d.label.toLowerCase().includes(want));
    const known = await named(); let s = await ask(known?.deviceId);
    if (want && !known) { const d = await named(); if (d && d.deviceId !== s.getVideoTracks()[0].getSettings().deviceId) { s.getTracks().forEach(t => t.stop()); s = await ask(d.deviceId); } }
    stopSource(); stream = s; video.srcObject = s; video.muted = true; await video.play(); use('cam'); setup.mirror = obs.mirror; help();
    s.getVideoTracks()[0].onended = () => { help('The camera was disconnected. Lurk is trying to reconnect.'); setTimeout(obsCamera, 3000); };
  } catch (e) {
    const blocked = e.name === 'NotAllowedError';
    help(blocked ? 'Lurk cannot reach your camera. Close OBS, then start it from a shortcut whose Target ends with --enable-media-stream'
      : e.name === 'NotFoundError' ? 'Lurk cannot find a camera. Plug it in and this will start by itself.'
        : e.name === 'NotReadableError' ? 'Another app or OBS source is using this camera. Remove it there and this will start by itself.' : 'Camera problem: ' + (e.message || e.name));
    if (!blocked) setTimeout(obsCamera, 4000);
  }
}
async function copyLink() {
  const track = kind === 'cam' && stream?.getVideoTracks()[0];
  const url = makeLink(S, { camera: track ? track.label.replace(/\s*\([0-9a-f:]+\)$/i, '') : '', mirror: kind === 'cam' && setup.mirror, aspect: setup.aspect, limit: setup.limit, pond: kind === 'pond' });
  $('link').value = url; $('linkBox').hidden = false; $('link').select();
  try { await navigator.clipboard.writeText(url); toast(kind === 'pond' ? 'Copied, showing the koi pond. Start your camera first if you want a link to that.' : 'OBS link copied.', 7000); } catch { toast('Press Ctrl+C to copy the link.'); }
}
function camera(id) {
  stream?.getTracks().forEach(t => { t.onended = null; t.stop(); }); // some webcams refuse to open twice
  return live(() => navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 }, ...(id ? { deviceId: { exact: id } } : {}) } }), 'cam');
}
async function openFile(f) {
  if (!f) return;
  if (f.type.startsWith('image/')) {
    let b; try { b = await createImageBitmap(f); } catch { return toast('That picture could not be read.'); }
    stopSource(); image = b; file = f; use('image');
    if (S.detect === 'motion') toast('A still photo has no movement. Under Follow, choose Bright areas, Dark areas or A colour.', 8000);
    return;
  }
  stopSource(); file = f; video.muted = false;
  const ok = await new Promise(r => { video.onloadeddata = () => r(video.videoWidth > 0); video.onerror = () => r(false); video.src = URL.createObjectURL(f); });
  if (file !== f) return;
  if (!ok) {
    stopSource(); use('pond');
    return toast(/\.mov$/i.test(f.name) ? 'This browser could not decode that .mov. If it is from an iPhone it is probably HEVC, which needs a browser and graphics chip that support it. Try Chrome.' : 'This browser cannot play that file.', 12000);
  }
  trim = [0, video.duration]; $('seek').max = video.duration; use('file');
  const a = sound(); a.ctx.resume(); a.gain.gain.value = $('mute').classList.contains('on') ? 0 : 1; video.play().catch(() => {});
}
let scrubbing = false;
function timeline() {
  const d = video.duration || 1;
  if (!scrubbing) $('seek').value = video.currentTime;
  $('clock').textContent = tc(video.currentTime) + ' / ' + tc(d);
  $('range').style.left = trim[0] / d * 100 + '%'; $('range').style.width = (trim[1] - trim[0]) / d * 100 + '%';
  $('play').textContent = video.paused ? 'Play' : 'Pause';
}
function play() {
  if (kind === 'pond') paused = !paused;
  else if (kind !== 'image') { if (video.paused) { audio?.ctx.resume(); video.play().catch(() => {}); } else video.pause(); }
}

/* ---------- saving ---------- */
function download(blob, ext, from = file) {
  const a = document.createElement('a'), base = from ? from.name.replace(/\.[^.]+$/, '') + '-lurk' : 'lurk', name = `${base}-${now().replace(/[ :]/g, '-')}.${ext}`;
  a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast('Saving ' + name);
}
const snap = () => view.canvas.toBlob(b => download(b, 'png'), 'image/png');
// Some graphics chips advertise an H.264 encoder that runs at about one frame a second, and browsers pick it anyway.
// So time both kinds once per visit and use whichever is faster.
const encoder = { mode: null, fps: 30 }; let timing = null;
const rawConfigure = window.VideoEncoder?.prototype.configure;
if (rawConfigure) VideoEncoder.prototype.configure = function (c) { return rawConfigure.call(this, encoder.mode && c.codec.startsWith('avc') && c.width * c.height <= 8.9e6 ? { ...c, hardwareAcceleration: encoder.mode } : c); };
function timeEncoders() {
  return timing ||= (async () => {
    if (!rawConfigure) return;
    const run = async mode => {
      const cfg = { codec: 'avc1.640028', width: 1920, height: 1080, bitrate: 14e6, hardwareAcceleration: mode };
      let enc; try {
        if (!(await VideoEncoder.isConfigSupported(cfg)).supported) return 0;
        const c = document.createElement('canvas'); c.width = 1920; c.height = 1080; const x = c.getContext('2d'); let n = 0, t = 0;
        enc = new VideoEncoder({ output() { if (!n++) t = performance.now(); }, error() { n = -1e9; } }); rawConfigure.call(enc, cfg);
        for (let i = 0; i < 12; i++) { x.drawImage(src, i * 8, 0, 1920, 1080); const f = new VideoFrame(c, { timestamp: i * 33333 }); enc.encode(f); f.close(); }
        await Promise.race([enc.flush(), new Promise(r => setTimeout(r, 1500))]); return n > 1 ? (n - 1) / Math.max(0.001, (performance.now() - t) / 1000) : 0;
      } catch { return 0; } finally { try { enc?.close(); } catch { /* already closed */ } }
    };
    const hard = await run('prefer-hardware'), soft = await run('prefer-software');
    if (hard || soft) { encoder.mode = hard > soft ? 'prefer-hardware' : 'prefer-software'; encoder.fps = Math.max(hard, soft); }
  })();
}
async function pickCodec(size) {
  const codec = await getFirstEncodableVideoCodec(['avc', 'hevc'], size), other = codec || await getFirstEncodableVideoCodec(['vp9', 'av1', 'vp8'], size);
  if (!other) throw new Error('this browser has no video encoder. Try Chrome or Edge');
  return { codec: other, mp4: !!codec };
}
const container = mp4 => mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat();
const rate = (w, h) => Math.max(8e6, w * h * 7);

let recorder = null, recStart = 0, starting = false;
async function startRec() {
  if (starting) return; starting = true; $('rec').disabled = true; const r = { pending: 0, last: -1, n: 0, stop: [] };
  try {
    await timeEncoders();
    const heard = [], w = view.canvas.width, h = view.canvas.height, { codec, mp4 } = await pickCodec({ width: w, height: h });
    if (kind === 'file' && audio) heard.push(audio.tap.stream);
    if (stream?.getAudioTracks().length) heard.push(new MediaStream(stream.getAudioTracks()));
    if (setup.mic) try { const mic = await navigator.mediaDevices.getUserMedia({ audio: true }); heard.push(mic); r.stop.push(() => mic.getTracks().forEach(t => t.stop())); } catch { toast('The microphone was not available, so this records without it.'); }
    r.mp4 = mp4; r.target = new BufferTarget(); r.output = new Output({ target: r.target, format: container(mp4) });
    r.video = new CanvasSource(view.canvas, { codec, bitrate: rate(w, h), latencyMode: 'realtime' }); r.output.addVideoTrack(r.video);
    if (heard.length) {
      const ctx = new AudioContext(), mix = ctx.createMediaStreamDestination(); r.stop.push(() => ctx.close()); heard.forEach(t => ctx.createMediaStreamSource(t).connect(mix));
      const ac = await getFirstEncodableAudioCodec(mp4 ? ['aac', 'opus'] : ['opus'], { numberOfChannels: 2, sampleRate: ctx.sampleRate });
      if (ac) { const a = new MediaStreamAudioTrackSource(mix.stream.getAudioTracks()[0], { codec: ac, bitrate: 160000 }); a.errorPromise.catch(() => {}); r.output.addAudioTrack(a); }
      else toast('This browser cannot encode sound, so this records the picture only.');
    }
    await r.output.start(); r.gap = encoder.fps > 130 ? 1 / 60 : 1 / 30; recStart = performance.now(); recorder = r;
    $('rec').classList.add('on'); $('aspect').disabled = $('limit').disabled = true;
  } catch (e) { r.stop.forEach(f => f()); toast('Could not record: ' + e.message, 8000); }
  starting = false; $('rec').disabled = false;
}
function recordFrame() {
  const r = recorder, t = (performance.now() - recStart) / 1000;
  if (t - r.last < r.gap - 0.004 || r.pending > 3) return; // keep up with live rather than fall behind
  r.last = t; r.pending++; r.n++;
  r.video.add(t, r.gap).then(() => { r.pending--; }, e => { if (recorder === r) { toast('Recording stopped: ' + e.message, 8000); stopRec(); } });
}
async function stopRec() {
  if (!recorder) return; const r = recorder, name = file; recorder = null;
  $('rec').classList.remove('on'); $('rec').textContent = 'Record'; $('aspect').disabled = $('limit').disabled = false;
  try { if (!r.n) throw new Error('no frames were captured'); await r.output.finalize(); download(new Blob([r.target.buffer], { type: r.mp4 ? 'video/mp4' : 'video/webm' }), r.mp4 ? 'mp4' : 'webm', name); }
  catch (e) { toast('Could not save the recording: ' + e.message, 8000); }
  r.stop.forEach(f => f());
}
const lock = on => { for (const b of document.querySelectorAll('aside button,aside input,aside select,#time button,#time input,#looks button')) b.disabled = on; $('undo').disabled = on || !past.length; };

// Reads, renders and encodes every frame in order, so a slow computer never drops any.
async function exportClip() {
  if (busy || !file) return;
  stopRec(); video.pause(); busy = true; lock(true); $('busy').hidden = false; $('busyText').textContent = 'Reading the clip'; $('bar').value = 0;
  const look = { ...S }, flip = setup.mirror, began = performance.now();
  try {
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS }), [w, h] = shape(video.videoWidth, video.videoHeight), { codec, mp4 } = await pickCodec({ width: w, height: h });
    await timeEncoders();
    const target = new BufferTarget(), output = new Output({ target, format: container(mp4) });
    tracker.reset(); let last = null, n = 0; const deep = needsDepth(look) && depth.state === 'on'; depth.reset();
    conversion = await Conversion.init({
      input, output, tracks: 'primary', trim: { start: trim[0], end: trim[1] },
      video: {
        codec, bitrate: rate(w, h), forceTranscode: true, allowTransformationMetadata: false, processedWidth: w, processedHeight: h,
        process: async s => {
          place(s.displayWidth, s.displayHeight, (x, ...r) => s.draw(x, ...r), flip);
          tracker.step(src, look, last === null ? 1 / 30 : s.timestamp - last); last = s.timestamp;
          if (deep) await depth.run(src, { size: look.dsize, steady: look.dsteady });
          view.render(src, tracker, tracker.blobs, look, { frame: n++, time: s.timestamp, depth: deep ? depth : null, stamp: tc(Math.max(0, s.timestamp + trim[0])) }); return view.canvas;
        },
      },
    });
    if (!conversion.isValid) throw new Error('the clip uses a format this browser cannot decode');
    const lostSound = conversion.discardedTracks.some(t => t.track.type === 'audio');
    conversion.onProgress = p => {
      $('bar').value = p; const left = (performance.now() - began) / 1000 * (1 - p) / Math.max(p, 0.001);
      $('busyText').textContent = `Exporting ${Math.floor(p * 100)}%` + (p > 0.05 ? `, ${left > 90 ? Math.round(left / 60) + ' min' : Math.ceil(left) + ' s'} left` : '');
    };
    await conversion.execute();
    const blob = new Blob([target.buffer], { type: mp4 ? 'video/mp4' : 'video/webm' });
    download(blob, mp4 ? 'mp4' : 'webm');
    if (lostSound) toast('Saved without sound: its audio format could not be converted.', 9000);
  } catch (e) { toast(e.name === 'ConversionCanceledError' ? 'Export cancelled.' : 'Export failed: ' + e.message, 9000); }
  conversion = null; busy = false; dirty = true; lastT = -1; tracker.reset(); $('busy').hidden = true; lock(false); video.play().catch(() => {});
}

/* ---------- wiring ---------- */
function start() {
  if (obs) document.body.className = 'obs';
  view = new Renderer($('view')); view.resize(1280, 720); thumbs = new Renderer(document.createElement('canvas')); thumbs.resize(TW, TH);
  $('cam').onclick = () => camera(); $('camPick').onchange = e => camera(e.target.value); $('open').onclick = () => $('file').click();
  $('file').onchange = e => { const f = e.target.files[0]; openFile(f); e.target.value = ''; };
  $('screen').onclick = () => live(() => navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }), 'screen'); $('pond').onclick = () => { stopSource(); use('pond'); };
  $('snap').onclick = snap; $('rec').onclick = () => recorder ? stopRec() : startRec(); $('export').onclick = exportClip; $('cancel').onclick = () => conversion?.cancel();
  $('undo').onclick = undo; $('undo').disabled = true; $('shuffle').onclick = shuffle; $('play').onclick = play;
  $('seek').onpointerdown = () => { scrubbing = true; }; $('seek').onpointerup = $('seek').onchange = () => { scrubbing = false; }; $('seek').oninput = e => { video.currentTime = +e.target.value; };
  $('in').onclick = () => { trim[0] = Math.max(0, Math.min(video.currentTime, trim[1] - 0.1)); }; $('out').onclick = () => { trim[1] = Math.max(video.currentTime, trim[0] + 0.1); };
  $('mute').onclick = () => { const on = $('mute').classList.toggle('on'); $('mute').textContent = on ? 'Unmute' : 'Mute'; if (audio) audio.gain.gain.value = on ? 0 : 1; };
  video.onended = () => { if (kind === 'file') { video.currentTime = trim[0]; video.play().catch(() => {}); } };
  for (const id of ['aspect', 'limit']) { $(id).value = setup[id]; $(id).onchange = () => { setup[id] = +$(id).value; save('setup', setup); dirty = true; owed = tiles.length; }; }
  for (const id of ['mirror', 'mic']) { $(id).checked = setup[id]; $(id).onchange = () => { setup[id] = $(id).checked; save('setup', setup); dirty = true; if (id === 'mirror') tracker.reset(); }; }
  $('view').onclick = e => {
    if (S.detect !== 'colour') return;
    const r = $('view').getBoundingClientRect(), k = Math.min(r.width / src.width, r.height / src.height), x = (e.clientX - r.left - (r.width - src.width * k) / 2) / k, y = (e.clientY - r.top - (r.height - src.height * k) / 2) / k;
    if (x < 0 || y < 0 || x >= src.width || y >= src.height) return;
    const d = sx.getImageData(Math.min(src.width - 5, Math.max(0, x - 2)), Math.min(src.height - 5, Math.max(0, y - 2)), 5, 5).data, c = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) c[j] += d[i + j] / 25;
    set('pick', '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join(''), true); drawControls();
  };
  $('obs').onclick = copyLink; $('link').onfocus = () => $('link').select();
  addEventListener('dragover', e => { e.preventDefault(); $('stage').classList.add('drop'); }); addEventListener('dragleave', e => { if (!e.relatedTarget) $('stage').classList.remove('drop'); });
  addEventListener('drop', e => { e.preventDefault(); $('stage').classList.remove('drop'); if (!busy) openFile(e.dataTransfer.files[0]); });
  addEventListener('keydown', e => {
    if (obs || busy || e.altKey || /^(text|select-one)$/.test(e.target.type || '')) return; const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); return undo(); } if (e.ctrlKey || e.metaKey) return;
    if (k === ' ' && e.target.tagName !== 'BUTTON' && e.target.type !== 'checkbox') { e.preventDefault(); play(); }
    const keys = { s: snap, r: () => $('rec').click(), x: shuffle, h: () => document.body.classList.toggle('bare'), f: () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen() };
    if (!e.repeat) keys[k]?.();
    if (kind === 'file' && (k === ',' || k === '.')) { video.pause(); video.currentTime += k === '.' ? 1 / 30 : -1 / 30; }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && recorder) toast('The picture froze while this tab was hidden. Keep it visible while recording.'); });
  for (let i = 0; i < 90; i++) pond.step(1 / 30);
  depth.probe().then(() => { if (depth.reason && !obs) drawControls(); });
  drawControls(); if (!obs) drawLooks(); use('pond'); requestAnimationFrame(tick); if (!obs) setTimeout(timeEncoders, 2000); else if (obs.source === 'cam') { kind = 'wait'; obsCamera(); }
  document.fonts.load('700 20px "Overpass Mono"').then(() => { view.forget(); thumbs.forget(); dirty = true; owed = tiles.length; });
}
try { start(); } catch (e) { toast(e.message, 1e9); console.error(e); }
