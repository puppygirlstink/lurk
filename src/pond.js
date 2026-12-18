// Built-in demo footage: a koi pond seen from above.
const W = 1280, H = 720;
export class Pond {
  constructor() {
    this.canvas = document.createElement('canvas'); this.canvas.width = W; this.canvas.height = H; this.x = this.canvas.getContext('2d'); this.t = 0;
    let s = 7; const r = this.r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const skins = [['#f4efe4', '#e8471c'], ['#ef6a1f', '#fff3df'], ['#f7f2ea', '#22201f'], ['#f0a81e', '#f8dc8a'], ['#e9431f', '#f6ece0'], ['#f5efe6', '#e8471c'], ['#2b2a2c', '#e9772b']];
    this.fish = skins.map((c, i) => {
      const x = 150 + r() * (W - 300), y = 120 + r() * (H - 240), a = r() * 6.28, len = 120 + r() * 90;
      return { c, a, len, sp: 60 + r() * 75, ph: i * 2, pts: Array.from({ length: 12 }, (_, k) => [x - Math.cos(a) * k * len / 11, y - Math.sin(a) * k * len / 11]), spots: Array.from({ length: 4 }, (_, k) => [1 + k * 2.4 + r(), r() - 0.5, 0.5 + r() * 0.5]) };
    });
    this.pads = [[110, 95, 92], [235, 40, 60], [1180, 640, 110], [1040, 700, 66], [1225, 480, 52], [60, 650, 70]].map(p => [...p, r() * 6.28]);
  }
  step(dt) {
    this.t += dt; const { x, t } = this;
    const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#1b7f86'); g.addColorStop(1, '#0a4658'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.lineWidth = 3; x.strokeStyle = 'rgba(190,240,230,.07)';
    for (let i = 0; i < 9; i++) { x.beginPath(); for (let k = 0; k <= W; k += 40) x.lineTo(k, i * 90 + 24 * Math.sin(k * 0.008 + i * 1.7 + t * 0.25) + 14 * Math.sin(k * 0.021 - i + t * 0.2)); x.stroke(); }
    for (const f of this.fish) this.swim(f, dt);
    for (const f of this.fish) { x.save(); x.translate(16, 26); this.body(f, 'rgba(3,32,44,.35)'); x.restore(); }
    for (const f of this.fish) this.body(f);
    for (const [px, py, r, a] of this.pads) {
      x.fillStyle = 'rgba(3,32,44,.4)'; x.beginPath(); x.arc(px + 12, py + 18, r, 0, 7); x.fill();
      x.fillStyle = '#4c9a3f'; x.beginPath(); x.moveTo(px, py); x.arc(px, py, r, a, a + 5.9); x.fill();
      x.strokeStyle = '#78bb55'; x.lineWidth = 2; for (let k = 0; k < 8; k++) { const b = a + 0.3 + k * 0.75; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(b) * r * 0.85, py + Math.sin(b) * r * 0.85); x.stroke(); }
    }
  }
  swim(f, dt) {
    const [hx, hy] = f.pts[0], want = Math.atan2(H / 2 - hy, W / 2 - hx), edge = Math.max(0, 1 - Math.min(hx, W - hx, hy, H - hy) / 170);
    let da = want - f.a; da = Math.atan2(Math.sin(da), Math.cos(da));
    f.a += (da * edge * 2.2 + Math.sin(this.t * 0.6 + f.ph) * 0.45) * dt;
    const wag = f.a + Math.sin(this.t * 6 + f.ph) * 0.28, sp = f.sp * (1 + 0.4 * Math.sin(this.t * 0.9 + f.ph));
    f.pts[0] = [hx + Math.cos(wag) * sp * dt, hy + Math.sin(wag) * sp * dt];
    const seg = f.len / 11;
    for (let i = 1; i < 12; i++) { const p = f.pts[i - 1], q = f.pts[i], d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; f.pts[i] = [p[0] + (q[0] - p[0]) / d * seg, p[1] + (q[1] - p[1]) / d * seg]; }
  }
  body(f, flat) {
    const x = this.x, P = f.pts, L = [], R = [], wd = [0.05, 0.1, 0.125, 0.13, 0.125, 0.11, 0.09, 0.07, 0.05, 0.035, 0.025, 0.02];
    const nrm = i => { const a = P[Math.max(0, i - 1)], b = P[Math.min(11, i + 1)], d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; return [-(a[1] - b[1]) / d, (a[0] - b[0]) / d]; };
    P.forEach((p, i) => { const n = nrm(i), w = wd[i] * f.len; L.push([p[0] + n[0] * w, p[1] + n[1] * w]); R.unshift([p[0] - n[0] * w, p[1] - n[1] * w]); });
    const n = nrm(3), d = [n[1], -n[0]], k = f.len, fl = 0.75 + 0.2 * Math.sin(this.t * 5 + f.ph);
    x.fillStyle = flat || 'rgba(255,240,222,.65)';
    for (const s of [1, -1]) { const b = P[3]; x.beginPath(); x.moveTo(b[0], b[1]); x.quadraticCurveTo(b[0] + s * n[0] * k * 0.32, b[1] + s * n[1] * k * 0.32, b[0] + s * n[0] * k * 0.26 * fl - d[0] * k * 0.17, b[1] + s * n[1] * k * 0.26 * fl - d[1] * k * 0.17); x.fill(); }
    const e = P[11], m = nrm(11), td = [m[1], -m[0]], sw = Math.sin(this.t * 6 + f.ph - 2) * 0.1;
    for (const s of [1, -1]) { x.beginPath(); x.moveTo(P[10][0], P[10][1]); x.quadraticCurveTo(e[0] + s * m[0] * k * 0.1, e[1] + s * m[1] * k * 0.1, e[0] - td[0] * k * 0.2 + m[0] * k * (s * 0.1 + sw), e[1] - td[1] * k * 0.2 + m[1] * k * (s * 0.1 + sw)); x.lineTo(e[0] - td[0] * k * 0.06, e[1] - td[1] * k * 0.06); x.fill(); }
    const path = new Path2D(), pts = [...L, ...R], mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    path.moveTo(...mid(pts.at(-1), pts[0])); pts.forEach((p, i) => path.quadraticCurveTo(...p, ...mid(p, pts[(i + 1) % pts.length])));
    x.fillStyle = flat || f.c[0]; x.fill(path); if (flat) return;
    x.save(); x.clip(path); x.fillStyle = f.c[1];
    for (const [i, o, s] of f.spots) { const p = P[Math.min(11, i | 0)], q = nrm(Math.min(11, i | 0)); x.beginPath(); x.ellipse(p[0] + q[0] * o * k * 0.15, p[1] + q[1] * o * k * 0.15, k * 0.1 * s, k * 0.075 * s, f.a, 0, 7); x.fill(); }
    x.restore();
    x.fillStyle = '#141414'; for (const s of [1, -1]) { const q = nrm(1); x.beginPath(); x.arc(P[0][0] * 0.5 + P[1][0] * 0.5 + s * q[0] * k * 0.07, P[0][1] * 0.5 + P[1][1] * 0.5 + s * q[1] * k * 0.07, k * 0.014, 0, 7); x.fill(); }
  }
}
