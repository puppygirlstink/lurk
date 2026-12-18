// Finds moving / bright / dark / coloured regions and follows them with stable ids.
const LONG = 208;
export class Tracker {
  constructor() {
    this.c = document.createElement('canvas');
    this.x = this.c.getContext('2d', { willReadFrequently: true });
    this.reset();
  }
  reset() { this.bg = null; this.tracks = []; this.next = 1; this.time = 0; }
  size(w, h) {
    const k = LONG / Math.max(w, h), W = Math.max(8, Math.round(w * k)), H = Math.max(8, Math.round(h * k));
    if (W === this.w && H === this.h) return;
    this.w = this.c.width = W; this.h = this.c.height = H;
    const n = W * H;
    this.bg = null; this.mask = new Uint8Array(n); this.grow = new Uint8Array(n); this.tmp = new Uint8Array(n);
    this.heat = new Uint8Array(n); this.stack = new Int32Array(n);
  }
  step(src, S, dt) {
    this.size(src.width, src.height);
    dt = Math.min(Math.max(dt, 0.001), 0.25);
    this.time += dt;
    const { w, h, mask, heat } = this, n = w * h;
    this.x.drawImage(src, 0, 0, w, h);
    const d = this.x.getImageData(0, 0, w, h).data;
    this.classify(d, S, dt, n);
    const fade = Math.exp(-dt / (0.08 + S.hold * 0.6));
    for (let i = 0; i < n; i++) heat[i] = mask[i] ? 255 : heat[i] * fade;
    this.follow(this.find(S), S, dt);
  }
  classify(d, S, dt, n) {
    const m = this.mask, s = S.sens;
    if (S.detect === 'motion') {
      if (!this.bg) {
        this.bg = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) this.bg[i * 3 + k] = d[i * 4 + k];
        m.fill(0); return;
      }
      const bg = this.bg, rate = 1 - Math.exp(-dt / 0.3), thr = 78 * Math.pow(1 - s, 1.6) + 6;
      // Subtract the overall brightness shift so auto-exposure doesn't count as movement.
      const hist = new Uint32Array(512); let cnt = 0;
      for (let i = 0; i < n; i += 3) { hist[Math.round(d[i * 4 + 1] - bg[i * 3 + 1]) + 255]++; cnt++; }
      let shift = 0; for (let a = 0, i = 0; i < 511; i++) { a += hist[i]; if (a >= cnt / 2) { shift = i - 255; break; } }
      let on = 0;
      for (let i = 0; i < n; i++) {
        const a = i * 4, b = i * 3;
        const e = Math.max(Math.abs(d[a] - bg[b] - shift), Math.abs(d[a + 1] - bg[b + 1] - shift), Math.abs(d[a + 2] - bg[b + 2] - shift));
        on += m[i] = e > thr ? 1 : 0;
        for (let k = 0; k < 3; k++) bg[b + k] += (d[a + k] - bg[b + k]) * rate;
      }
      if (on > n * 0.75) { // a cut, not movement
        for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) bg[i * 3 + k] = d[i * 4 + k];
        m.fill(0);
      }
      return;
    }
    this.bg = null;
    if (S.detect === 'colour') {
      const v = parseInt(S.pick.slice(1), 16), r = v >> 16, g = v >> 8 & 255, b = v & 255, y = (r + g + b) / 3, t = 12 + s * 75;
      for (let i = 0; i < n; i++) {
        const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2], Y = (R + G + B) / 3;
        const e = Math.hypot(R - Y - r + y, G - Y - g + y, B - Y - b + y) + Math.abs(Y - y) * 0.35;
        m[i] = e < t ? 1 : 0;
      }
      return;
    }
    const bright = S.detect === 'bright', t = bright ? 250 - s * 170 : 10 + s * 150;
    for (let i = 0; i < n; i++) {
      const l = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11;
      m[i] = (bright ? l > t : l < t) ? 1 : 0;
    }
  }
  dilate(r) {
    const { w, h, mask, tmp, grow } = this;
    if (!r) { grow.set(mask); return; }
    for (let y = 0; y < h; y++) for (let x = 0, last = -999, o = y * w; x < w + r; x++) {
      if (x < w && mask[o + x]) last = x;
      if (x >= r) tmp[o + x - r] = last >= x - 2 * r ? 1 : 0;
    }
    for (let x = 0; x < w; x++) for (let y = 0, last = -999; y < h + r; y++) {
      if (y < h && tmp[y * w + x]) last = y;
      if (y >= r) grow[(y - r) * w + x] = last >= y - 2 * r ? 1 : 0;
    }
  }
  find(S) {
    const { w, h, mask, grow, stack } = this, out = [];
    this.dilate(Math.round(S.merge * 8));
    const min = Math.max(3, S.min / 100 * w * h), lim = Math.max(w, h) * (S.split >= 1 ? 9 : 0.05 + S.split * 0.7);
    for (let i = 0; i < w * h; i++) {
      if (!grow[i]) continue;
      let sp = 0; const px = [];
      stack[sp++] = i; grow[i] = 0;
      while (sp) {
        const p = stack[--sp], x = p % w;
        if (mask[p]) px.push(p);
        if (x && grow[p - 1]) { grow[p - 1] = 0; stack[sp++] = p - 1; }
        if (x < w - 1 && grow[p + 1]) { grow[p + 1] = 0; stack[sp++] = p + 1; }
        if (p >= w && grow[p - w]) { grow[p - w] = 0; stack[sp++] = p - w; }
        if (p < w * (h - 1) && grow[p + w]) { grow[p + w] = 0; stack[sp++] = p + w; }
      }
      this.cut(px, lim, min, out, 0);
    }
    return out.sort((a, b) => b.area - a.area);
  }
  cut(px, lim, min, out, depth) {
    if (px.length < min) return;
    const { w, h } = this;
    let x0 = w, x1 = 0, y0 = h, y1 = 0;
    for (const p of px) { const x = p % w, y = p / w | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (depth < 8 && Math.max(bw, bh) > lim) {
      const hor = bw >= bh, mid = hor ? (x0 + x1) / 2 : (y0 + y1) / 2, a = [], b = [];
      for (const p of px) ((hor ? p % w : p / w | 0) <= mid ? a : b).push(p);
      this.cut(a, lim, min, out, depth + 1); this.cut(b, lim, min, out, depth + 1);
      return;
    }
    out.push({ x: (x0 + bw / 2) / w, y: (y0 + bh / 2) / h, w: bw / w, h: bh / h, area: px.length / (w * h) });
  }
  follow(found, S, dt) {
    const ar = this.w / this.h, pairs = [];
    this.tracks.forEach((t, ti) => {
      const px = t.rx + t.vx * dt, py = t.ry + t.vy * dt;
      found.forEach((b, bi) => {
        const dist = Math.hypot((b.x - px) * ar, b.y - py), gate = 0.06 + Math.max(t.w * ar, t.h, b.w * ar, b.h) * 0.6;
        if (dist < gate) pairs.push([dist + Math.abs(Math.sqrt(b.area) - Math.sqrt(t.area)) * 0.3, ti, bi]);
      });
    });
    pairs.sort((a, b) => a[0] - b[0]);
    const usedT = new Set(), usedB = new Set(), k = 1 - Math.exp(-dt / (0.012 + S.steady * S.steady * 0.35));
    for (const [, ti, bi] of pairs) {
      if (usedT.has(ti) || usedB.has(bi)) continue;
      usedT.add(ti); usedB.add(bi);
      const t = this.tracks[ti], b = found[bi], vk = Math.min(1, dt * 8);
      const lim = v => Math.max(-2, Math.min(2, v));
      t.vx += (lim((b.x - t.rx) / dt) - t.vx) * vk; t.vy += (lim((b.y - t.ry) / dt) - t.vy) * vk;
      t.rx = b.x; t.ry = b.y; t.area = b.area; t.lost = 0; t.hits++;
      for (const f of ['x', 'y', 'w', 'h']) t[f] += (b[f] - t[f]) * k;
    }
    this.tracks.forEach((t, i) => { if (!usedT.has(i)) { t.lost += dt; t.vx *= 0.8; t.vy *= 0.8; } });
    this.tracks = this.tracks.filter(t => t.lost <= (t.hits < 3 ? 0.04 : 0.05 + S.hold));
    for (let i = 0; i < found.length && this.tracks.length < S.max; i++) if (!usedB.has(i)) {
      const b = found[i];
      this.tracks.push({ ...b, rx: b.x, ry: b.y, vx: 0, vy: 0, lost: 0, hits: 1, id: 0, path: [] });
    }
    if (this.tracks.length > S.max) this.tracks.length = S.max;
    for (const t of this.tracks) {
      if (t.hits >= 3 && !t.id) t.id = this.next++;
      t.path.push([t.x, t.y, this.time]);
      while (t.path.length && this.time - t.path[0][2] > 3) t.path.shift();
    }
  }
  get blobs() { return this.tracks.filter(t => t.id); }
}
