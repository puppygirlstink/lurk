export const CHARSETS = {
  classic: '.:-=+*#%@', binary: '01', digits: '0123456789', letters: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  blocks: '░▒▓█', lines: '-/|\\+X', braille: '⠁⠃⠇⠏⠟⠿⡿⣿', symbols: '·•○◇□△◆■●', kana: 'ノハミヒソイニチトフクラケムサ',
};
export const LOOKS = ['original', 'mono', 'invert', 'vivid', 'heat', 'mosaic', 'ascii', 'dots', 'dither', 'edges', 'duotone', 'zoom', 'depth'];
const VS = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`;
const FS = `#version 300 es
precision highp float;
uniform sampler2D src,glyphs,mask;uniform vec2 res;uniform int look;uniform float cell,count,level;
uniform bool inkSrc,only,round_;uniform vec3 ink,paper;uniform vec4 box;uniform sampler2D dep;uniform int zone,tones;uniform float cut,soft;out vec4 o;
vec3 heat(float t){vec3 a=vec3(.04,.01,.16),b=vec3(.45,.03,.55),d=vec3(.95,.25,.18),e=vec3(1.,.78,.1);return t<.3?mix(a,b,t/.3):t<.6?mix(b,d,(t-.3)/.3):t<.85?mix(d,e,(t-.6)/.25):mix(e,vec3(1),(t-.85)/.15);}
float L(vec3 c){return dot(c,vec3(.299,.587,.114));}
vec3 S(vec2 p){return texture(src,p/res).rgb;}
vec3 A(vec2 p,float s){return textureLod(src,p/res,max(0.,log2(s)-.5)).rgb;}
float con(float l){return smoothstep(.04,.92,l);}
vec3 boost(vec3 c){return c/max(max(c.r,max(c.g,c.b)),.25);}
void main(){
 vec2 p=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y);
 if(round_&&length((p-box.xy)/box.zw)>1.)discard;
 vec3 raw=S(p),c=raw;vec2 g=vec2(cell);if(look==6)g.x=cell*.6;
 vec2 mid=(floor(p/g)+.5)*g;
 if(look==1)c=vec3(con(L(raw)));
 else if(look==2)c=1.-raw;
 else if(look==3){c=mix(vec3(L(raw)),raw,2.6);c=(c-.5)*1.15+.52;}
 else if(look==4)c=heat(con(L(A(p,3.))));
 else if(look==5)c=A(mid,cell);
 else if(look==6){vec3 a=A(mid,cell);float l=pow(con(L(a)),.65);float i=min(floor(l*count),count-1.);
  vec2 f=fract(p/g);float m=texture(glyphs,vec2((i+f.x)/count,f.y)).r*smoothstep(.02,.12,l);
  float v=mix(1.,.25+l,step(count,4.5));c=mix(inkSrc?a*.28:paper,inkSrc?boost(a)*(.5+.5*l)*min(v,1.):mix(paper,ink,min(v,1.)),m);}
 else if(look==7){mat2 r=mat2(.866,.5,-.5,.866);vec2 q=r*p/cell,ce=(floor(q)+.5)*cell;vec2 w=transpose(r)*ce;vec3 a=A(w,cell);float l=con(L(a));
  float d=length(fract(q)-.5)*cell,ra=sqrt(inkSrc?l:1.-l)*cell*.68;float m=1.-smoothstep(ra-.8,ra+.8,d);
  c=inkSrc?mix(vec3(.02),boost(a),m):mix(paper,ink,m);}
 else if(look==8){float s=max(1.,floor(cell/5.));ivec2 q=ivec2(p/s)&7;int v=0;int x=q.x^q.y,y=q.y;
  for(int b=0;b<3;b++){v=(v<<2)|(((x>>b)&1)<<1)|((y>>b)&1);}
  float t=(float(v)+.5)/64.;vec3 a=A((floor(p/s)+.5)*s,s);
  c=inkSrc?step(vec3(t),a):mix(paper,ink,step(t,con(L(a))));}
 else if(look==9){float e=max(1.,cell/9.);
  #define T(X,Y) L(A(p+vec2(X,Y)*e,e*1.5))
  float a=T(-1,-1),b=T(0,-1),d=T(1,-1),f=T(-1,0),h=T(1,0),i=T(-1,1),j=T(0,1),k=T(1,1);
  float m=smoothstep(.12,.5,length(vec2(d+2.*h+k-a-2.*f-i,i+2.*j+k-a-2.*b-d)));c=mix(inkSrc?vec3(.02):paper,inkSrc?boost(raw):ink,m);}
 else if(look==10)c=mix(paper,ink,con(L(raw)));
 else if(look==11)c=S(box.xy+(p-box.xy)/2.2);
 else if(look==12){float d=texture(dep,p/res).r;c=tones==1?heat(d):tones==2?mix(paper,ink,d):vec3(d);}
 if(only)c=mix(raw,c,smoothstep(.25,.45,texture(mask,(look>=5&&look<=7?mid:p)/res).r));
 if(zone>0){float m=smoothstep(cut-soft,cut+soft,texture(dep,(look>=5&&look<=7?mid:p)/res).r);if(zone==2)m=1.-m;c=mix(raw,c,m);o=vec4(clamp(c,0.,1.)*mix(1.,level,m),1);return;}
 o=vec4(clamp(c,0.,1.)*level,1);
}`;
const POST = `#version 300 es
precision highp float;
uniform sampler2D scene,over;uniform vec2 res;uniform float shift,glow,scan,grain,unit,seed,sweep,phase,fog;uniform vec3 beam,fogc;uniform sampler2D dep;out vec4 o;
vec3 P(vec2 p){vec4 v=texture(over,p/res);vec3 c=texture(scene,vec2(p.x,res.y-p.y)/res).rgb;
 if(sweep>0.||fog>0.){float d=texture(dep,p/res).r;c=mix(c,fogc,fog*smoothstep(.8,.02,d));
  float at=1.12-phase*1.3,w=d-at,line=exp(-w*w*6500.),tail=step(0.,w)*exp(-w*9.),bands=.45+.55*smoothstep(.35,.5,abs(fract(d*34.)-.5));
  c+=beam*sweep*(line*1.5+tail*.6*bands);}
 return c*(1.-v.a)+v.rgb;}
float H(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031+seed*.137);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void main(){vec2 p=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y);vec3 c=P(p);
 if(shift>0.){float b=step(.93,H(vec2(floor(p.y/(14.*unit)),floor(seed/4.))));float d=shift*unit*(14.+b*50.);c=vec3(P(p+vec2(d,0)).r,c.g,P(p-vec2(d,0)).b);}
 if(glow>0.){vec3 g=vec3(0);for(int i=0;i<20;i++){float a=float(i)*2.39996,r=sqrt(float(i)+.5)*5.5*unit;vec3 s=P(p+vec2(cos(a),sin(a))*r);g+=s*smoothstep(.35,1.,max(s.r,max(s.g,s.b)));}c+=g/20.*glow*1.6;}
 if(scan>0.)c*=1.-scan*.6*(.5+.5*cos(p.y/max(unit*4.,2.)*6.2832));
 if(grain>0.)c+=(H(floor(p/max(1.,unit*1.5)))-.5)*grain*.5;
 o=vec4(c,1);}`;
const GHOST = `#version 300 es
precision highp float;uniform sampler2D scene,prev;uniform vec2 res;uniform float keep;out vec4 o;
void main(){vec2 u=gl_FragCoord.xy/res;vec3 a=texture(scene,u).rgb,b=texture(prev,u).rgb;o=vec4(max(a,b*keep-.006),1);}`;
// Sharpens the small depth map against the full-size picture, so edges follow people rather than blocks.
const REFINE = `#version 300 es
precision highp float;uniform sampler2D src,raw;uniform vec2 res,small;out vec4 o;
void main(){vec2 u=gl_FragCoord.xy/res;vec3 c=textureLod(src,u,1.).rgb;float s=0.,w=0.,lod=max(0.,log2(1./small.x*float(textureSize(src,0).x))-1.);
 for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){vec2 q=u+vec2(x,y)/small*.8;vec3 e=textureLod(src,q,lod).rgb-c;float k=exp(-dot(e,e)*55.-float(x*x+y*y)*.22)+1e-5;s+=texture(raw,q).r*k;w+=k;}
 o=vec4(s/w,0,0,1);}`;
const rgb = h => { const v = parseInt(h.slice(1), 16); return [(v >> 16) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; };
const MONO = '"Overpass Mono",Consolas,monospace';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('This browser has WebGL2 turned off, which Lurk needs.');
    this.main = this.prog(FS); this.post = this.prog(POST); this.ghost = this.prog(GHOST); this.refine = this.prog(REFINE);
    this.float = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    gl.bindVertexArray(gl.createVertexArray());
    this.t = {}; this.sets = new Map(); for (const k of ['src', 'mask', 'over', 'raw', 'dep']) this.t[k] = this.tex(k === 'src');
    this.over = document.createElement('canvas'); this.ox = this.over.getContext('2d');
    this.fb = []; this.cur = 0;
  }
  prog(fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      gl.attachShader(p, sh);
    }
    gl.linkProgram(p);
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  }
  tex(mip) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    for (const k of ['WRAP_S', 'WRAP_T']) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl.CLAMP_TO_EDGE);
    return t;
  }
  forget() { for (const s of this.sets.values()) this.gl.deleteTexture(s.t); this.sets.clear(); }
  resize(w, h) {
    const gl = this.gl;
    if (this.canvas.width === w && this.canvas.height === h && this.fb.length) return;
    this.canvas.width = this.over.width = w; this.canvas.height = this.over.height = h;
    for (const f of this.fb) { gl.deleteTexture(f.t); gl.deleteFramebuffer(f.f); }
    this.fb = [0, 1, 2].map(() => {
      const t = this.tex(), f = gl.createFramebuffer();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      return { t, f };
    });
  }
  bind(unit, t, loc) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); }
  atlas(S) {
    const key = S.chars === 'custom' ? 'custom:' + S.custom : S.chars, got = this.sets.get(key);
    if (got) { this.t.glyphs = got.t; this.count = got.n; return; }
    if (this.sets.size > 24) this.forget();
    let chars = [...new Set((S.chars === 'custom' ? S.custom : CHARSETS[S.chars]) || '.')].filter(c => c.trim()).slice(0, 64);
    if (!chars.length) chars = ['.'];
    const W = 36, H = 60, c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
    const paint = list => {
      c.width = W * list.length; c.height = H; x.fillStyle = '#000'; x.fillRect(0, 0, c.width, H);
      x.fillStyle = '#fff'; x.font = `700 48px ${MONO}`; x.textAlign = 'center'; x.textBaseline = 'middle';
      list.forEach((ch, i) => { x.save(); x.beginPath(); x.rect(i * W, 0, W, H); x.clip(); x.fillText(ch, i * W + W / 2, H / 2 + 2, W); x.restore(); });
    };
    paint(chars);
    const inkOf = chars.map((ch, i) => { const d = x.getImageData(i * W, 0, W, H).data; let s = 0; for (let k = 0; k < d.length; k += 4) s += d[k]; return [s, ch]; });
    paint(inkOf.sort((a, b) => a[0] - b[0]).map(a => a[1])); // light to dense, so any set shades correctly
    const gl = this.gl; gl.activeTexture(gl.TEXTURE0); this.t.glyphs = this.tex();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); this.count = chars.length;
    this.sets.set(key, { t: this.t.glyphs, n: this.count });
  }
  // src: canvas of the same shape as the output. info: {time, frame, stamp, boost}
  render(src, tracker, blobs, S, info) {
    const gl = this.gl, w = this.canvas.width, h = this.canvas.height, unit = Math.min(w, h) / 720, boost = info.boost || 1;
    this.atlas(S);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.t.src); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.generateMipmap(gl.TEXTURE_2D);
    if (tracker.heat) {
      gl.bindTexture(gl.TEXTURE_2D, this.t.mask); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, tracker.w, tracker.h, 0, gl.RED, gl.UNSIGNED_BYTE, tracker.heat); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    }
    const deep = this.depth(info.depth, w, h);
    gl.viewport(0, 0, w, h);
    const { p, u } = this.main; gl.useProgram(p);
    this.bind(0, this.t.src, u.src); this.bind(1, this.t.glyphs, u.glyphs); this.bind(2, this.t.mask, u.mask); this.bind(3, this.t.dep, u.dep);
    const zone = deep ? ['off', 'near', 'far'].indexOf(S.zone) : 0; gl.uniform1i(u.zone, zone); gl.uniform1i(u.tones, ['grey', 'heat', 'ink'].indexOf(S.tones)); gl.uniform1f(u.cut, S.cut); gl.uniform1f(u.soft, Math.max(0.004, S.soft * 0.4));
    gl.uniform2f(u.res, w, h); gl.uniform1f(u.cell, Math.max(3, S.cell * unit * boost)); gl.uniform1f(u.count, this.count);
    gl.uniform1i(u.inkSrc, S.inkSrc ? 1 : 0); gl.uniform3fv(u.ink, rgb(S.ink)); gl.uniform3fv(u.paper, rgb(S.paper));
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb[2].f);
    gl.uniform1i(u.look, S.look === 'depth' && !deep ? 0 : LOOKS.indexOf(S.look)); gl.uniform1i(u.only, S.only ? 1 : 0); gl.uniform1i(u.round_, 0);
    gl.uniform1f(u.level, S.level); gl.drawArrays(gl.TRIANGLES, 0, 3);
    const rects = blobs.map(b => {
      let bw = Math.max(b.w * w * S.grow, 10 * unit), bh = Math.max(b.h * h * S.grow, 10 * unit);
      if (S.square || S.shape === 'circle') bw = bh = Math.sqrt(bw * bh);
      return { b, cx: b.x * w, cy: b.y * h, bw, bh };
    });
    if (S.fill !== 'same') {
      gl.enable(gl.SCISSOR_TEST); gl.uniform1i(u.look, S.fill === 'depth' && !deep ? 0 : LOOKS.indexOf(S.fill)); gl.uniform1i(u.only, 0); gl.uniform1i(u.zone, 0); gl.uniform1f(u.level, 1);
      gl.uniform1i(u.round_, S.shape === 'circle' ? 1 : 0);
      for (const r of rects) {
        const x = Math.round(r.cx - r.bw / 2), y = Math.round(r.cy - r.bh / 2), W = Math.round(r.bw), H = Math.round(r.bh);
        gl.scissor(x, h - y - H, W, H); gl.uniform4f(u.box, r.cx, r.cy, r.bw / 2, r.bh / 2); gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.disable(gl.SCISSOR_TEST);
    }
    let scene = this.fb[2].t;
    if (S.ghost > 0) {
      const G = this.ghost, to = this.fb[this.cur ^ 1]; gl.useProgram(G.p); gl.bindFramebuffer(gl.FRAMEBUFFER, to.f);
      this.bind(0, scene, G.u.scene); this.bind(1, this.fb[this.cur].t, G.u.prev);
      gl.uniform2f(G.u.res, w, h); gl.uniform1f(G.u.keep, 0.75 + S.ghost * 0.24); gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.cur ^= 1; scene = to.t;
    }
    this.lines(rects, tracker, S, info, unit * boost);
    const P = this.post; gl.useProgram(P.p); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.t.over); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.over); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    this.bind(0, scene, P.u.scene); this.bind(1, this.t.over, P.u.over); gl.uniform2f(P.u.res, w, h);
    for (const k of ['shift', 'glow', 'scan', 'grain']) gl.uniform1f(P.u[k], S[k]);
    this.bind(2, this.t.dep, P.u.dep); gl.uniform1f(P.u.sweep, deep ? S.sweep : 0); gl.uniform1f(P.u.fog, deep ? S.fog : 0); gl.uniform1f(P.u.phase, (info.time || 0) * S.pace / 4 % 1); gl.uniform3fv(P.u.beam, rgb(S.beam)); gl.uniform3fv(P.u.fogc, rgb(S.fogc));
    gl.uniform1f(P.u.unit, unit); gl.uniform1f(P.u.seed, info.frame % 997); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  depth(d, w, h) {
    if (!d?.data) { this.seen = -1; return false; }
    const gl = this.gl, W = this.float ? Math.max(d.w, w >> 1) : d.w, H = this.float ? Math.max(d.h, h >> 1) : d.h;
    gl.activeTexture(gl.TEXTURE0);
    if (this.seen !== d.version) {
      gl.bindTexture(gl.TEXTURE_2D, this.float ? this.t.raw : this.t.dep); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, d.w, d.h, 0, gl.RED, gl.FLOAT, d.data); this.seen = d.version;
    }
    if (!this.float) return true;
    if (this.dw !== W || this.dh !== H) {
      gl.bindTexture(gl.TEXTURE_2D, this.t.dep); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, W, H, 0, gl.RED, gl.HALF_FLOAT, null); this.dw = W; this.dh = H;
      this.df ||= gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.df); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.t.dep, 0);
    }
    const R = this.refine; gl.useProgram(R.p); gl.bindFramebuffer(gl.FRAMEBUFFER, this.df); gl.viewport(0, 0, W, H);
    this.bind(0, this.t.src, R.u.src); this.bind(1, this.t.raw, R.u.raw); gl.uniform2f(R.u.res, W, H); gl.uniform2f(R.u.small, d.w, d.h); gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }
  lines(rects, tracker, S, info, u) {
    const x = this.ox, w = this.over.width, h = this.over.height; x.clearRect(0, 0, w, h);
    const lw = Math.max(1, S.line * u); x.strokeStyle = x.fillStyle = S.color; x.lineWidth = lw; x.lineJoin = x.lineCap = 'round';
    if (S.trail > 0) for (const { b } of rects) {
      const life = S.trail * 3, pts = b.path.filter(q => tracker.time - q[2] < life);
      for (let i = 1; i < pts.length; i++) {
        const a = 1 - (tracker.time - pts[i][2]) / life; x.globalAlpha = a; x.lineWidth = lw * (0.4 + a * 1.6);
        x.beginPath(); x.moveTo(pts[i - 1][0] * w, pts[i - 1][1] * h); x.lineTo(pts[i][0] * w, pts[i][1] * h); x.stroke();
      }
    }
    x.globalAlpha = 1; x.lineWidth = lw * 0.7;
    const link = (a, b) => { x.beginPath(); x.moveTo(a.cx, a.cy); x.lineTo(b.cx, b.cy); x.stroke(); };
    if (S.links === 'chain') for (let i = 1; i < rects.length; i++) link(rects[i - 1], rects[i]);
    if (S.links === 'all') rects.forEach((a, i) => rects.slice(i + 1).forEach(b => link(a, b)));
    if (S.links === 'near') {
      const done = new Set();
      rects.forEach((a, i) => rects.map((b, j) => [Math.hypot(a.cx - b.cx, a.cy - b.cy), j]).filter(q => q[1] !== i).sort((p, q) => p[0] - q[0]).slice(0, 2)
        .forEach(([, j]) => { const k = Math.min(i, j) + '-' + Math.max(i, j); if (!done.has(k)) { done.add(k); link(a, rects[j]); } }));
    }
    x.lineWidth = lw; x.lineJoin = 'miter'; x.lineCap = 'butt';
    const fs = S.text * u; x.font = `700 ${fs}px ${MONO}`; x.textBaseline = 'bottom';
    for (const { b, cx, cy, bw, bh } of rects) {
      const l = cx - bw / 2, t = cy - bh / 2; x.strokeStyle = S.color; x.beginPath();
      if (S.shape === 'box') x.rect(l, t, bw, bh);
      if (S.shape === 'circle') x.arc(cx, cy, bw / 2, 0, 7);
      if (S.shape === 'corners') { const q = Math.min(bw, bh) * 0.28; for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const X = cx + sx * bw / 2, Y = cy + sy * bh / 2; x.moveTo(X - sx * q, Y); x.lineTo(X, Y); x.lineTo(X, Y - sy * q); } }
      if (S.shape === 'cross') { const q = 9 * u; x.moveTo(cx - q, cy); x.lineTo(cx + q, cy); x.moveTo(cx, cy - q); x.lineTo(cx, cy + q); }
      x.stroke();
      const s = label(b, S); if (!s) continue;
      const tw = x.measureText(s).width, pad = fs * 0.25, cross = S.shape === 'cross' || S.shape === 'none';
      const lx = Math.max(0, Math.min(cross ? cx + 12 * u : l - lw / 2, w - tw - pad * 2));
      let ly = cross ? cy + fs / 2 : t - lw / 2; if (ly < fs * 1.2) ly = Math.min(h, t + bh + fs * 1.25);
      if (S.tag) { x.fillStyle = S.color; x.fillRect(lx, ly - fs * 1.2, tw + pad * 2, fs * 1.2); const c = rgb(S.color); x.fillStyle = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11 > 0.5 ? '#000' : '#fff'; } else x.fillStyle = S.color;
      x.fillText(s, lx + (S.tag ? pad : 0), ly - fs * 0.02);
    }
    if (S.stamp && info.stamp) { const z = 20 * u; x.font = `700 ${z}px ${MONO}`; x.textBaseline = 'top'; x.lineWidth = 4 * u; x.strokeStyle = '#000'; x.fillStyle = '#fff'; x.lineJoin = 'round'; x.strokeText(info.stamp, z, z); x.fillText(info.stamp, z, z); }
  }
}
function label(b, S) {
  const n = v => String(Math.round(v * 1000)).padStart(3, '0');
  if (S.label === 'id') return '#' + b.id;
  if (S.label === 'xy') return n(b.x) + ',' + n(b.y);
  if (S.label === 'size') return (b.area * 100).toFixed(1) + '%';
  if (S.label === 'custom') return S.words.replace(/\{(id|x|y|size|speed)\}/g, (_, k) => k === 'id' ? b.id : k === 'size' ? (b.area * 100).toFixed(1) : k === 'speed' ? Math.round(Math.hypot(b.vx, b.vy) * 100) : n(b[k]));
  return '';
}
