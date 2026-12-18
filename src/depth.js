// Per-frame depth from Depth Anything V2 Small (Apache-2.0), run on the graphics card with ONNX Runtime Web.
// Nothing here loads until depth is turned on.
export const needsDepth = S => S.look === 'depth' || S.fill === 'depth' || S.zone !== 'off' || S.sweep > 0 || S.fog > 0;
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];

export class Depth {
  constructor() {
    this.state = 'off'; this.ms = 0; this.version = 0; this.w = this.h = 0; this.data = null; this.busy = null;
    this.c = document.createElement('canvas'); this.x = this.c.getContext('2d', { willReadFrequently: true });
  }
  reset() { this.data = null; this.lo = undefined; this.epoch = (this.epoch || 0) + 1; }
  // Finds out whether depth can run before anything is downloaded. Leaves the answer in this.reason.
  probe() {
    return this.probing ||= (async () => {
      if (!location.protocol.startsWith('http')) this.reason = 'Lurk has to be opened from a web address, not straight from a file';
      else {
        const adapter = await navigator.gpu?.requestAdapter().catch(() => null);
        if (!adapter) this.reason = 'this browser has no WebGPU';
        else if (!adapter.features.has('shader-f16') || !globalThis.Float16Array) this.reason = 'this browser or graphics card lacks the 16-bit maths it needs';
      }
    })();
  }
  load(progress) { return this.loading ||= this.start(progress).catch(e => { this.loading = null; this.state = 'off'; throw e; }); }
  async start(progress) {
    this.state = 'loading';
    await this.probe(); if (this.reason) throw new Error(this.reason);
    const base = new URL('depth/', location.href).href;
    const model = await fetchCached(base + 'depth-anything-v2-small-q4f16.onnx', progress);
    progress?.(1);
    const ort = await import(base + 'ort.webgpu.bundle.min.mjs');
    ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = base; ort.env.logLevel = 'error';
    this.session = await ort.InferenceSession.create(model, { executionProviders: ['webgpu'], graphOptimizationLevel: 'all', logSeverityLevel: 3 });
    this.ort = ort; this.half = this.session.inputMetadata?.[0]?.type === 'float16'; this.state = 'on';
  }
  // Calls take turns: a second call while one is running waits for it.
  async run(src, { size = 392, steady = 0.5, fresh = false } = {}) {
    while (this.busy) await this.busy;
    return (this.busy = this.infer(src, size, fresh ? 0 : steady).finally(() => { this.busy = null; }));
  }
  async infer(src, size, steady) {
    const t0 = performance.now(), epoch = this.epoch, k = size / Math.max(src.width, src.height), m = v => Math.max(14, Math.round(v * k / 14) * 14), w = m(src.width), h = m(src.height), n = w * h;
    if (this.c.width !== w || this.c.height !== h) { this.c.width = w; this.c.height = h; }
    this.x.imageSmoothingQuality = 'medium'; this.x.drawImage(src, 0, 0, w, h);
    const px = this.x.getImageData(0, 0, w, h).data, input = this.half ? new Float16Array(n * 3) : new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) input[c * n + i] = (px[i * 4 + c] / 255 - MEAN[c]) / STD[c];
    const tensor = new this.ort.Tensor(this.half ? 'float16' : 'float32', input, [1, 3, h, w]);
    const out = (await this.session.run({ [this.session.inputNames[0]]: tensor }))[this.session.outputNames[0]];
    const raw = await out.getData(); out.dispose?.(); tensor.dispose();
    if (epoch !== this.epoch) return; // the source changed while this frame was being worked out
    const H = out.dims.at(-2), W = out.dims.at(-1), N = W * H;
    // The model's scale drifts between frames, so track the near and far ends slowly and ignore outliers.
    const some = []; for (let i = 0; i < N; i += 23) some.push(+raw[i]); some.sort((a, b) => a - b);
    const lo = some[some.length * 0.02 | 0], hi = some[some.length * 0.985 | 0], same = this.data && this.w === W && this.h === H && steady > 0;
    const cut = !same || Math.abs(hi - this.hi) > (this.hi - this.lo) * 0.6, ease = cut ? 1 : 1 - steady * 0.93;
    this.lo = cut ? lo : this.lo + (lo - this.lo) * ease; this.hi = cut ? hi : this.hi + (hi - this.hi) * ease;
    const span = Math.max(1e-4, this.hi - this.lo); if (!this.data || this.data.length !== N) this.data = new Float32Array(N);
    const d = this.data, keep = cut ? 0 : steady * 0.85;
    for (let i = 0; i < N; i++) {
      const v = Math.min(1, Math.max(0, (raw[i] - this.lo) / span)), e = Math.abs(v - d[i]);
      d[i] += (v - d[i]) * (1 - keep * Math.max(0, 1 - e * 9)); // small changes are flicker, big ones are real movement
    }
    this.w = W; this.h = H; this.version++; const ms = performance.now() - t0; this.ms = this.ms ? this.ms + (ms - this.ms) * 0.1 : ms;
  }
}
async function fetchCached(url, progress) {
  const cache = await globalThis.caches?.open('lurk-depth-1').catch(() => null), hit = await cache?.match(url);
  if (hit) return new Uint8Array(await hit.arrayBuffer());
  const r = await fetch(url); if (!r.ok) throw new Error('the model could not be downloaded (' + r.status + ')');
  const total = +r.headers.get('content-length') || 19100000, parts = []; let got = 0;
  for (const reader = r.body.getReader(); ;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; progress?.(Math.min(0.99, got / total)); }
  const blob = new Blob(parts); await cache?.put(url, new Response(blob)).catch(() => {});
  return new Uint8Array(await blob.arrayBuffer());
}
