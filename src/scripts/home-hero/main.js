/* The home page's hero: five line-drawn globes joined at one point, the root. HomeHero.astro loads this file after the first paint; it runs on import
   and exports `ready`. If anything here throws or rejects, HomeHero.astro falls back to the headline and buttons alone. */
import * as THREE from 'three';
import { eout } from './easing.js';

const Q = new URLSearchParams(location.search), FILM = Q.has('film');
const REDUCED = !FILM && matchMedia('(prefers-reduced-motion: reduce)').matches;
let RES = +Q.get('res') || 3; // the most canvas pixels drawn to a CSS pixel. live() lowers it to 2 on a phone whose frames are too heavy (fit); ?res=2 pins it, for tests
const $ = id => document.getElementById(id);
const DATA = JSON.parse($('hero-data').textContent); // slug, name, law, line, pitch, price, film, poster: built from the sphere pages by HomeHero.astro
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const smoother = x => { x = clamp(x); return x * x * x * (x * (6 * x - 15) + 10); };
const DEG = Math.PI / 180, TAU = Math.PI * 2, F = 1 / 24, N = 5;
if (FILM) document.documentElement.classList.add('film');
const phoneMq = matchMedia('(max-width: 899px)'), isPhone = () => phoneMq.matches;

/* ink, paper and vermillion only (Aaron, 2026-12-26). Five spheres of one make, told apart by how they are drawn, never by color */
/* ------------------------------------------------------------------ the model's constants
   Everything is in CSS pixels of the canvas, y down. A globe is a sphere worked out in its own fragment shader, so its lines stay
   crisp from 24 px across to 660. Nothing here is a flat drawing: the lines are the sphere's own meridians, parallels and rings.
   The five spheres of the cluster share one point, the root: a sphere's centre is always its radius away from it, so every surface
   passes through it and every pole sits on it. Depth is worked out too: z toward us, 0 at the root. */
const T_MOVE = 1.6; // one change, in seconds
const LEAN = 23, SPIN = [6, 5.4, -5.6, 6.2, 5.2], SPIN0 = [8, 45, 82, 119, 250]; // the lean of the small globes' axes; degrees a second (58 to 69 s a turn); where each starts
const TIP0 = [30, -20, 34, 30, -24]; // how far each small globe's pole tips toward us
const RATE = 10 / 72, A0 = -.60; // alone, the cluster turns 10 degrees a second (36 s a turn), in places a second; where it starts, in places
const SMOKE = .38, NEAR = .275; // alone: how much of a line is lost behind each globe in front of it; how strongly nearness enlarges (the nearest globe 1.6 times the farthest)
const EDGE = Q.get('edge') === 'plain' ? 1 : 0; // over the light part of the stage's fade: 0 lines turn to ink, 1 they stay paper and fade with the ink
const GAPH = .034, CAP = .745, CELL = .96; // the gap, the letter and an atlas cell's width, all in board heights
/* like real marquee boards, each letter's board is as wide as the letter needs, so no letter is squeezed: letter widths in cap heights (measured) */
const GW = { C: 1, H: 1, U: 1, R: .98, S: .935, T: .98, A: 1.11, E: .89, M: 1.2, K: 1.09, F: .825, I: .335, L: .845, Y: 1.11, N: 1, D: .96, V: 1.07 }, MARK = .72, tileW = c => Math.max(.42, GW[c] * CAP + .10);
/* one name's boards: the mark, then the letters. x: board centres, w: widths, W: the whole, in board heights, centred on 0 */
const SET = DATA.map(d => { const w = [MARK, ...[...d.name.toUpperCase()].map(tileW)], W = w.reduce((a, b) => a + b, 0) + GAPH * (w.length - 1); let s = -W / 2; const x = w.map(v => { const q = s + v / 2; s += v + GAPH; return q; }); return { w, x, W, L: w.length }; });

/* ------------------------------------------------------------------ DOM */
const rail = $('rail'), card = $('card'), player = $('player'), tog = $('tog'), hero = $('hero'), canvas = $('gl');
const ARROW = '<svg class="ic" viewBox="0 0 16 12" aria-hidden="true"><path d="M0 6h14M9 1l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
const TRI = '<svg class="tri" viewBox="0 0 10 12" aria-hidden="true"><path d="M0 0l10 6-10 6z" fill="currentColor"/></svg>';
DATA.forEach((d, i) => {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'rb'; b.innerHTML = `<u></u><i>0${i + 1}</i><b>${d.name}</b>`; b.setAttribute('aria-pressed', 'false'); rail.append(b);
});
const railBtns = [...rail.querySelectorAll('.rb')], railRules = railBtns.map(b => b.firstChild);
const mk = (s, c = '') => `<div class="mask ${c}"><div class="rise">${s}</div></div>`;
const CARDS = [
  mk(`<div class="lead2">God&rsquo;s law orders every aspect of life — the church, the state, the home, the market, the individual.</div>`),
  ...DATA.map((d, i) => mk(`<div class="head"><div class="num">[ 0${i + 1} ]</div><div class="name">${d.name}</div></div>`) + mk(`<p class="law-line">${d.law}</p>`) + mk(`<div class="desc">${d.line}</div>`) +
    mk(`<div class="row"><span class="price">${d.price}</span><a class="btn" href="/${d.slug}">/ Enter ${d.name} ${ARROW}</a><button type="button" class="watch" aria-pressed="false">${TRI}Watch the pitch · ${d.pitch}</button></div>`, d.name.length > 8 ? 'r tight' : 'r'))];
const navLinks = [...document.querySelectorAll('.slash-nav a')].slice(0, 5);
let cardShown = null, cardLines = [];

/* ------------------------------------------------------------------ three */
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: FILM });
const col = h => new THREE.Vector3(...[1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16) / 255));
const C = { paper: col('#efeeea'), ink: col('#0b0b0b'), verm: col('#d64228') };
const scene = new THREE.Scene(), camera = new THREE.Camera();
THREE.ColorManagement.enabled = false; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.autoClear = false; renderer.setClearColor(new THREE.Color(C.paper.x, C.paper.y, C.paper.z), 1);
const V = { W: 0, H: 0, po: { gx: 0, gy: 0 } };

function resize() {
  const W = canvas.clientWidth, H = canvas.clientHeight; if (!W || !H) return;
  const ph = isPhone(), dpr = FILM ? (+Q.get('ss') || devicePixelRatio) : Math.min(devicePixelRatio, ph ? clamp(Math.sqrt(3e6 / (W * H)), 2, 3) : 2, RES) /* a phone's own pixels, up to 3 while the canvas stays under about 3 million of them (a phone on its side stays nearer 2): at 2 on a 3x screen the small names and globes were soft (Aaron, 2026-12-27) */, px = v => Math.round(v * dpr) / dpr;
  Object.assign(V, { W, H, ph, dpr });
  let top, wide, gap; const B = [0, 0];
  if (ph) { const w = Math.min(W, 600), u = w / 390, m = Math.min(1.3, Math.max(1, u)), band = 65 * m; V.x0 = 0; V.x1 = W; V.y0 = 8; V.y1 = Math.round(H - 26); V.cx = W / 2; V.P = px(300 * u); top = 8 + band;
    V.hm = 18.4 * m; V.rs = 12 * m; B[0] = 8 + 19.5 * m; B[1] = 8 + 46.5 * m; V.sx = w / 2 - 9 * m - V.rs; V.sg = 7 * m; wide = w - 30; V.hr = 56 * u; gap = 9 * u; V.R = .846 * Math.max(w, W * .8);
    V.ha = 15 * m; }
  else { const rl = rail.offsetHeight || 60, hud = $('hud').offsetTop + $('hud').offsetHeight; V.x0 = Math.round(.36 * W); V.x1 = W; V.y0 = 0; V.y1 = H - rl; V.cx = (V.x0 + W) / 2; const SW = W - V.x0, band = Math.max(.205 * V.y1, hud + 62), av = band - hud;
    V.P = px(Math.min((V.y1 - band) / .93, .62 * SW)); const P = V.P, slack = V.y1 - band - .93 * P; top = band + Math.max(0, slack) * .25;
    V.hm = Math.min(.235 * av, .034 * SW); V.rs = Math.min(.2 * av, .032 * SW); B[0] = hud + av * .27; B[1] = hud + av * .72; V.sx = Math.min(P / 2 + V.rs * 1.5, SW / 2 - V.rs - 10); V.sg = V.rs * .5; wide = 1.02 * P; V.hr = .135 * P; gap = .036 * P; V.R = Math.max(.76 * SW, 1.1 * P);
    V.ha = .0225 * SW; }
  const ph2 = px(V.P * 9 / 16); V.pt = px(top); V.cy = V.pt + ph2 / 2; V.ph2 = ph2; V.pb = V.pt + ph2; V.wide = ph && ph2 < 200; /* a film under 200 px tall is too small to watch (and under YouTube's minimum for a player): on a phone it takes the stage's width instead of the poster's */ V.px = px(V.cx - V.P / 2) + V.P / 2;
  V.row = SET.map(s => px(Math.min(V.hr, wide / s.W))); V.ty = px(V.pb + gap + V.hr / 2); V.sill = V.ty + V.hr / 2;
  V.top = V.pb - V.R * (ph ? .036 : .018); V.gy = V.top + V.R; V.B = B.map(px); V.LW = ph ? 1.35 : clamp(W / 1200, 1.4, 1.8);
  /* the root: under the title, on the current sphere's cap. SL: the five places round it, 72 degrees apart: which way each sphere stands from the root on screen (0 down, counter-clockwise), its radius, and how far its centre lies behind the root */
  const lawY = ph ? 0 : clamp(V.P * .018, 11, 17) * 2.4; V.lab = ph ? 10 : clamp(V.P * .0165, 10, 15); V.rt = px(V.sill + lawY + (V.y1 - V.sill - lawY) * .5); V.rx = V.px;
  const t0 = Math.acos(clamp((V.gy - V.rt) / V.R, .3, .98)) / DEG, far = (V.rt - (ph ? V.y0 + 8 : $('hud').offsetTop + $('hud').offsetHeight + 8)) / 1.927, R1 = V.R, L = Math.log;
  V.SL = { psi: [0, 50, 158, 202, 310], r: [L(V.R), L(R1), L(far), L(far), L(R1)], tau: [t0, -45, 9, 9, -45] };
  /* the cluster alone */ const y0 = ph ? V.y0 : $('hud').offsetTop + $('hud').offsetHeight; V.ar = Math.min((ph ? .252 : .262) * (V.y1 - y0), .226 * (V.x1 - V.x0)); V.ax = V.cx; V.ay = (y0 + V.y1) / 2 + V.ar * (ph ? .10 : .02); V.atop = y0;
  renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
  /* the stage dissolves into the page inside its own edges: left, top, right, bottom, in px (on a phone the sides run off the screen). On desktop the small text at the top must stand on the light part */
  const side = Math.max(110, .165 * (W - V.x0)); if (ph) G.fd.value.set(.446 * W, 62 * Math.min(1.3, Math.max(1, Math.min(W, 600) / 390)), .446 * W, 36); else G.fd.value.set(side, Math.max(90, ($('hud').offsetTop + $('hud').offsetHeight) / .42), side, 90); G.em.value.set(EDGE, ph ? 18 : 70, ph ? .40 * W : 0);
  G.vp.value.set(W, H, dpr, 0); G.rect.value.set(V.x0, V.y0, V.x1, V.y1);
}

/* ------------------------------------------------------------------ drawing: everything is a set of instanced quads in canvas pixels */
const G = { vp: { value: new THREE.Vector4(1, 1, 1, 0) }, rect: { value: new THREE.Vector4() }, fd: { value: new THREE.Vector4(1, 1, 1, 1) }, em: { value: new THREE.Vector3(0, 14, 0) }, cP: { value: C.paper }, cI: { value: C.ink }, cV: { value: C.verm } };
const HEAD = `uniform vec4 vp,rect,fd; uniform vec3 em; uniform vec3 cP,cI,cV; vec2 here(){ return vec2(gl_FragCoord.x,vp.y*vp.z-gl_FragCoord.y)/vp.z; }
void clip(){ vec2 h=here(); if(h.x<rect.x||h.x>rect.z||h.y<rect.y||h.y>rect.w) discard; }
uvec3 pcg3d(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
vec3 dither(vec3 c){ uvec3 r=pcg3d(uvec3(uvec2(gl_FragCoord.xy),0u)); return c+(float(r.x)/4294967296.0+float(r.y)/4294967296.0-1.0)/255.0; }
/* the stage has no edge: inkAt, how dark it is here (1 in the middle, 0 where it meets the page); lineCol, the color of a line here; edgeFade, how much of a line is left near the canvas edge */
vec4 sides(vec2 p){ return vec4(p.x-rect.x,p.y-rect.y,rect.z-p.x,rect.w-p.y); }
float inkAt(vec2 p){ vec4 x=max(1.-(sides(p)+vec4(em.z,0.,em.z,0.))/(fd*2.4),0.); float t=clamp(2.4*(1.-length(vec2(max(x.x,x.z),max(x.y,x.w)))),0.,1.); return t*t*t*(t*(t*6.-15.)+10.); } /* its corners are round, wider than the fade, so it has no box shape either. em.z: on a phone the sides run off the screen, this far beyond it, and only bow the fade a little */
vec3 lineCol(vec2 p){ return em.x>.5?cP:mix(cI,cP,smoothstep(.40,.56,inkAt(p))); }
float edgeFade(vec2 p){ vec4 x=sides(p)+vec4(em.z,0.,em.z,0.)*1e3; float e=smoothstep(1.5,em.y,min(min(x.x,x.y),min(x.z,x.w))); return em.x>.5?e*inkAt(p):e; }
vec3 bodyCol(vec2 p){ return dither(mix(cP,vec3(.0784,.0745,.0706),inkAt(p))); }
`;
/* R: centre and half size (or, for a ribbon, its two ends); A, B: what the shader needs. q: canvas pixels from the centre */
function quads(n, frag, uni = {}, line = false) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const at = ['R', 'A', 'B'].map(k => { const b = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); return b; });
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...G, ...uni }, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `uniform vec4 vp; attribute vec4 R,A,B; varying vec2 q; varying vec4 r,a,b; void main(){ r=R; a=A; b=B; vec2 p; ` + (line
      ? 'vec2 d=R.zw-R.xy; float l=max(length(d),1e-4); d/=l; vec2 h=vec2(l*.5+1.,A.x*.5+1.); q=position.xy*h; r=vec4(l*.5,A.x*.5,0.,0.); p=(R.xy+R.zw)*.5+d*q.x+vec2(-d.y,d.x)*q.y;'
      : 'q=position.xy*(R.zw+1.); p=R.xy+q;') + ' gl_Position=vec4(p.x/vp.x*2.-1.,1.-p.y/vp.y*2.,0.,1.); }', fragmentShader: HEAD + frag }));
  m.frustumCulled = false; scene.add(m); let k = 0;
  return { m, put(R, A = [0, 0, 0, 0], B = [0, 0, 0, 0]) { if (k >= n) return; at[0].setXYZW(k, ...R); at[1].setXYZW(k, ...A); at[2].setXYZW(k++, ...B); }, done(order) { g.instanceCount = k; m.visible = k > 0; if (order !== undefined) m.renderOrder = order; at.forEach(b => { b.needsUpdate = true; }); k = 0; } };
}
/* the stage: ink, a soft light behind the model; the two rules the four plates are threaded on */
const su = { lc: { value: new THREE.Vector4(0, 0, 1, 1) }, rl: { value: new THREE.Vector4() } };
const stage = quads(1, `uniform vec4 lc,rl; varying vec2 q; void main(){ clip(); vec2 p=here(); float s=length((p-lc.xy)/lc.zw); vec3 c=mix(vec3(.165,.149,.133),cI,smoothstep(0.,1.,s)); float a=0.;
 if(rl.z>0.){ float d=min(abs(p.y-rl.x),abs(p.y-rl.y)); a=clamp(rl.w*.5+.5/vp.z-d,0.,1./vp.z)*vp.z*rl.z; }
 gl_FragColor=vec4(mix(dither(mix(cP,c,inkAt(p))),lineCol(p),a*edgeFade(p)),1.); }`, su);

const bu = { LW: { value: 1.4 } };
/* the small globes that mark the four plates. A: radius, own number + half its opacity, turn (rad), hover   B: axis x, y (up), z, how much is drawn (0..1 limb, 1..2 lines) */
const ball = () => quads(N, `uniform float LW; varying vec2 q; varying vec4 r,a,b;
 float px(vec2 g){ return max(length(g)*vp.z,1e-6); } /* a coordinate's change over one CSS pixel... */
 float line(float c,float w,float half_){ return clamp((half_-abs(fract(c+.5)-.5)/w)*vp.z+.5,0.,1.); } /* lines at every whole c */
 float at(float c,float w,float half_){ return clamp((half_-abs(c)/w)*vp.z+.5,0.,1.); }
 void main(){ clip(); float R=a.x; int o=int(a.y); vec2 p=vec2(q.x,-q.y)/R; float d=length(p); vec3 ax=b.xyz; float dr=clamp(b.w,0.,1.), gr=clamp(b.w-1.,0.,1.), big=smoothstep(60.,200.,R), mid=smoothstep(16.,60.,R), lw=mix(1.,LW,smoothstep(14.,110.,R));
  float ed=(1.-d)*R; vec3 n=vec3(p,sqrt(max(1.-d*d,0.))); if(d>1.) n=vec3(p/d,0.);
  vec3 e1=normalize(cross(ax,vec3(.02,.1,1.))), e2=cross(ax,e1); float cs=cos(a.z), sn=sin(a.z); float u0=dot(n,e1), v0=dot(n,e2), u=u0*cs-v0*sn, v=u0*sn+v0*cs, h=clamp(dot(n,ax),-1.,1.);
  float lat=asin(h), lon=atan(v,u), lon2=atan(-v,-u); vec2 gl=vec2(dFdx(lon),dFdy(lon)), g2=vec2(dFdx(lon2),dFdy(lon2)); if(dot(g2,g2)<dot(gl,gl)) gl=g2; vec2 gt=vec2(dFdx(lat),dFdy(lat));
  float co=1.5707963-lat, a_=0., S15=.2617994; /* the pattern: how each sphere is drawn */
  if(o==0){ float st=mix(45.,15.,step(26.,R))*.01745329, c=lon/st, w=px(gl)/st, odd=step(.5,fract(c*.5+.25)); a_=line(c,w,lw*.5)*(1.-smoothstep(mix(.20,.5,big),mix(.42,.8,big),w)); if(R>26.) a_*=mix(1.,smoothstep(35.,36.,cos(lat)*R),odd*big); a_*=mix(1.,smoothstep(17.,18.,cos(lat)*R),big); }
  else if(o==1){ float st=mix(30.,10.,step(26.,R))*.01745329, c=lat/st, w=px(gt)/st; a_=line(c,w,lw*.5)*(1.-smoothstep(.22,.44,w))*mix(1.,step(.5,abs(c)),big);
   float t=lon/.0872665, wt=px(gl)/.0872665, up=fract(c)/w; a_=max(a_,line(t,wt,lw*.4)*step(up,4.5)*step(.5/w*.0,up)*(1.-smoothstep(.12,.3,wt))*big*.8); }
  else if(o==2){ float m=log(tan(.7853982+clamp(lat,-1.5,1.5)*.5)), st=mix(45.,15.,step(26.,R))*.01745329; vec2 gm=gt/max(cos(lat),1e-3); float c1=(lon+m)/st, c2=(lon-m)/st, w1=px(gl+gm)/st, w2=px(gl-gm)/st;
   a_=max(line(c1,w1,lw*.5)*(1.-smoothstep(mix(.20,.4,big),mix(.42,.7,big),w1)),line(c2,w2,lw*.5)*(1.-smoothstep(mix(.20,.4,big),mix(.42,.7,big),w2))); float cr=cos(lat)*R; float c0=mix(.27*R,max(33.,.082*R),big), on=step(26.,R); a_*=mix(1.,smoothstep(c0,c0+1.,cr),on); a_=max(a_,at(cr-c0,px(vec2(dFdx(cr),dFdy(cr))),lw*.5)*on); }
  else if(o==3){ vec3 hm=normalize(vec3(.259,0.,.966)); float k=clamp(u*hm.x+v*hm.y+h*hm.z,-1.,1.), g=acos(k), st=mix(30.,10.,step(26.,R))*.01745329, c=g/st, w=px(vec2(dFdx(g),dFdy(g)))/st; a_=line(c,w,lw*.5)*(1.-smoothstep(.22,.44,w))*step(.5,c);
   a_=max(a_,at(max(g*R-2.6,0.),1.,.4)*mid); }
  a_*=.86;
  { /* the equator: a double line with ticks every 5 degrees, and every one when the sphere is the horizon */
   float w=px(gt), off=.0088*smoothstep(50.,190.,R), e=max(at(lat-off,w,lw*.5),at(lat+off,w,lw*.5))*(1.-smoothstep(.11,.20,w));
   float t=lon/.0872665, wt=px(gl)/.0872665, up=(lat-off)/w, ln=mix(3.,11.,big)*mix(.62,1.,step(.75,abs(fract(t*.5+.5)*2.-1.))); float tk=line(t,wt,lw*.45)*step(0.,up)*clamp(ln-up,0.,1.)*(1.-smoothstep(.15,.32,wt))*step(26.,R);
   float t1=lon/.01745329, w1=px(gl)/.01745329; tk=max(tk,line(t1,w1,lw*.38)*step(0.,up)*clamp(4.-up,0.,1.)*(1.-smoothstep(.16,.30,w1))*.7); a_=max(a_,max(e,tk)); }
  if(big>0.){ /* a crosshair at the pole */ vec2 c=vec2(u0,v0)*R; float l=length(c), gu=px(vec2(dFdx(u0),dFdy(u0)))*R, gv=px(vec2(dFdx(v0),dFdy(v0)))*R; float cr=max(at(c.x,gu,lw*.5)*step(abs(c.y),8.*LW),at(c.y,gv,lw*.5)*step(abs(c.x),8.*LW)); if(h>0.) a_=max(a_*(1.-big*step(l,8.9*LW)*float(o!=3)),cr*big); }
  float L=dot(n,normalize(vec3(-.50,.62,.60))), st=mix(.30,1.,smoothstep(-.05,.80,L));
  float lim=clamp((lw*1.05-ed)*vp.z+.5,0.,1.); a_=max(a_*st*gr*smoothstep(0.,2.5,ed),lim*mix(.42,1.,smoothstep(-.55,.65,L)));
  float ang=fract(atan(p.x,p.y)/6.2831853+1.); if(dr<1.) lim*=step(ang,dr); if(dr<1.) a_=lim;
  float body=clamp(ed*vp.z+.5,0.,1.), al=body*(dr<1.?max(lim,gr):1.); vec3 c=mix(vec3(.0784,.0745,.0706),cP,a_); c=mix(c,cV,lim*a.w);
  float rod=0.; if(o==4){ /* the axis: a rod through the poles, a small ball at each end */ vec2 dir=normalize(ax.xy); float al_=dot(p,dir)*R, ac=dot(p,vec2(-dir.y,dir.x))*R, reach=1.42*length(ax.xy)*R, s=sign(al_); float front=s*ax.z; float hid=front>0.?step(length(ax.xy)*R,abs(al_)):step(R,length(q)); 
    rod=clamp((lw*.55-abs(ac))*vp.z+.5,0.,1.)*step(abs(al_),reach); rod=max(rod,clamp((mix(1.3,2.8,mid)-length(vec2(abs(al_)-reach,ac)))*vp.z+.5,0.,1.)); rod*=hid*gr*(1.-big); }
  if(rod>0.){ c=mix(c,mix(d>1.?lineCol(here()):cP,cV,a.w),rod); al=max(al,rod); }
  al*=fract(a.y)*2.; if(al<.004) discard; gl_FragColor=vec4(c,al); }`, bu);
/* the five spheres of the cluster. One quad each; at every pixel the shader finds the sphere's near and far surface, draws the lines on both, and
   compares their depth with the solid sphere's. so: the solid sphere (its centre, depth, radius; how solid); ro: the root (x, y, how far the patterns keep off it).
   A sphere is drawn in up to four pieces, round the poster: what the poster hides is never worked out. ce: the sphere's centre
   U: centre z, how solid this one is, the strength of its near and far lines   E: how strong its seam is, the light in its overlap, how much of its pattern shows there, 1 if it is the solid one itself
   A: radius, own number, turn, hover   B: axis (from its centre to the root), how much of the pattern is drawn */
const ou = { so: { value: new THREE.Vector4(0, 0, 0, 1) }, sk: { value: 0 }, ro: { value: new THREE.Vector4() }, gv: { value: .04 }, sp: { value: DATA.map(() => new THREE.Vector4()) }, rf: { value: new THREE.Vector3(.02, .1, 1) }, aw: { value: new THREE.Vector4() } };
const orb = () => { const U = { value: new THREE.Vector4() }, E = { value: new THREE.Vector4() }, ce = { value: new THREE.Vector2() }, q = quads(4, `uniform float LW,sk,gv; uniform vec2 ce; uniform vec3 rf; uniform vec4 so,ro,U,E,aw,sp[5]; varying vec2 q; varying vec4 r,a,b;
 float px(vec2 g){ return max(length(g)*vp.z,1e-6); }
 float line(float c,float w,float half_){ return clamp((half_-abs(fract(c+.5)-.5)/w)*vp.z+.5,0.,1.); }
 float at(float c,float w,float half_){ return clamp((half_-abs(c)/w)*vp.z+.5,0.,1.); }
 vec2 lonG(float y,float x){ return (x*vec2(dFdx(y),dFdy(y))-y*vec2(dFdx(x),dFdy(x)))/max(x*x+y*y,1e-9); } /* the change of atan(y,x), without its seam */
 /* how each sphere is drawn; thin: 1 leaves out every other line */
 float pat(vec3 n,vec3 ax,vec3 e1,vec3 e2,float R,int o,float lw,float thin,float tk){
  float cs=cos(a.z), sn=sin(a.z), u0=dot(n,e1), v0=dot(n,e2), u=u0*cs-v0*sn, v=u0*sn+v0*cs, h=clamp(dot(n,ax),-1.,1.), a_=0., big=smoothstep(60.,200.,R);
  float lat=asin(h), lon=atan(v,u), tl=atan(u,h), lv=asin(clamp(v,-1.,1.)); vec2 gl=lonG(v,u), gt=vec2(dFdx(lat),dFdy(lat)), gu=lonG(u,h), gv=vec2(dFdx(lv),dFdy(lv));
  if(o==0){ float st=.2617994, c=lon/st, w=px(gl)/st, odd=step(.5,fract(c*.5+.25)); a_=line(c,w,lw*.5)*(1.-smoothstep(mix(.20,.5,big),mix(.42,.8,big),w)); a_*=mix(1.,smoothstep(35.,36.,cos(lat)*R),odd*big)*mix(1.,smoothstep(12.,13.,cos(lat)*R),big)*(1.-odd*thin); }
  else if(o==1){ float st=.1745329, c=lat/st, w=px(gt)/st, odd=step(.5,fract(floor(c+.5)*.5+.25)); a_=line(c,w,lw*.5)*(1.-smoothstep(.22,.44,w))*mix(1.,step(.5,abs(c)),big);
   float t=lon/.0872665, wt=px(gl)/.0872665, up=(1.-fract(c))/w; a_=max(a_,line(t,wt,lw*.4)*step(up,4.5)*(1.-smoothstep(.12,.3,wt))*big*.8*tk); a_*=1.-odd*thin; }
  else if(o==2){ float m=log(tan(.7853982+clamp(lat,-1.5,1.5)*.5)), st=.2617994; vec2 gm=gt/max(cos(lat),1e-3); float c1=(lon+m)/st, c2=(lon-m)/st, w1=px(gl+gm)/st, w2=px(gl-gm)/st;
   a_=max(line(c1,w1,lw*.5)*(1.-step(.5,fract(floor(c1+.5)*.5+.25))*thin)*(1.-smoothstep(mix(.20,.4,big),mix(.42,.7,big),w1)),line(c2,w2,lw*.5)*(1.-step(.5,fract(floor(c2+.5)*.5+.25))*thin)*(1.-smoothstep(mix(.20,.4,big),mix(.42,.7,big),w2)));
   float cr=cos(lat)*R, c0=mix(.2*R,max(26.,.06*R),big); a_*=smoothstep(c0,c0+1.,cr); a_=max(a_,at(cr-c0,px(vec2(dFdx(cr),dFdy(cr))),lw*.5)); }
  else if(o==3){ vec3 hm=vec3(.259,0.,.966); float k=clamp(u*hm.x+v*hm.y+h*hm.z,-1.,1.), g=acos(k), st=.1745329, c=g/st, w=px(vec2(dFdx(g),dFdy(g)))/st; a_=line(c,w,lw*.5)*(1.-smoothstep(.22,.44,w))*step(.5,c)*(1.-step(.5,fract(floor(c+.5)*.5+.25))*thin);
   float gd=2.*asin(clamp(length(normalize(vec3(u,v,h))-hm)*.5,0.,1.)); a_=max(a_,at(max(gd*R-2.,0.),1.,.4)); } /* the home point, measured by its chord: acos of a normal that is a hair over unit length made it a blot */
  /* the equator, double and ticked; the Individual has instead one great circle, through the root */
  bool on=o==4; float la=on?lv:lat, ww=px(on?gv:gt), lo=on?tl:lon; vec2 g=on?gu:gl; float off=.0088*smoothstep(50.,190.,R), e=max(at(la-off,ww,lw*.5),at(la+off,ww,lw*.5))*(1.-smoothstep(.11,.20,ww));
  float t=lo/.0872665, wt=px(g)/.0872665, up=(la-off)/ww, ln=mix(3.,11.,big)*mix(.62,1.,step(.75,abs(fract(t*.5+.5)*2.-1.))), k_=line(t,wt,lw*.45)*step(0.,up)*clamp(ln-up,0.,1.)*(1.-smoothstep(.15,.32,wt));
  float t1=lo/.01745329, w1_=px(g)/.01745329; k_=max(k_,line(t1,w1_,lw*.38)*step(0.,up)*clamp(4.-up,0.,1.)*(1.-smoothstep(.16,.30,w1_))*.7); k_*=tk; return max(a_*.86,max(e,k_)); }
 /* alone (aw.x), the globes are glass: what is left of a line at depth z behind the globes that stand in front of it here. True to the pixel, so where two pass through one another each is in front on its own side; and how the far ones recede */
 float thru(float z,vec2 h,int me){ float T=1.; for(int j=0;j<5;j++){ if(j==me) continue; vec4 b_=sp[j]; vec2 s=vec2(h.x-b_.x,b_.y-h.y); float d=length(s)/b_.w, zs=sqrt(max(1.-d*d,0.))*b_.w, c=clamp((1.-d)*b_.w*vp.z+.5,0.,1.); T*=1.-aw.y*c*smoothstep(-1.5,1.5,b_.z+zs-z); } return T*mix(.48,1.,smoothstep(-1.,1.15,(U.x*.75+z*.25)/aw.z)); }
 void main(){ clip(); vec2 h=here(), c_=h-ce; if(max(abs(q.x)-r.z,abs(q.y)-r.w)>0.) discard; float R=a.x, gr=b.w, me=U.y; int o=int(a.y+.5); vec2 p=vec2(c_.x,-c_.y)/R; float d=length(p), ed=(1.-d)*R, zz=sqrt(max(1.-d*d,0.)); vec3 n=d>1.?vec3(p/d,0.):vec3(p,zz), nf=vec3(n.xy,-n.z), ax=b.xyz;
  vec3 e1=normalize(cross(ax,rf)), e2=cross(ax,e1); float lw=mix(1.,LW,smoothstep(14.,110.,R))*mix(.9,1.,me)*mix(1.,clamp(R/aw.z,.85,1.12),aw.x), tn=1., tf=1., tl_=1.; if(aw.x>0.){ tn=mix(1.,thru(U.x+zz*R,h,o),aw.x); tf=mix(1.,thru(U.x-zz*R,h,o),aw.x); tl_=mix(1.,thru(U.x,h,o),aw.x); }
  /* the solid sphere at this pixel, and whether it hides this one's near and far surface */
  vec2 s=vec2(h.x-so.x,so.y-h.y); float ds=length(s)/so.w, sz=so.z+sqrt(max(1.-ds*ds,0.))*so.w, in_=sk*clamp((1.-ds)*so.w*vp.z+.5,0.,1.)*(1.-E.w);
  float hn=1.-in_*clamp(sz-(U.x+zz*R)+.5,0.,1.), hf=1.-in_*clamp(sz-(U.x-zz*R)+.5,0.,1.), hl=1.-in_*clamp(sz-U.x+.5,0.,1.);
  /* f: how far outside this sphere the solid one's surface is; inside it the two overlap, and only there does this one's pattern cross the solid */ vec3 cs=vec3(s.x+so.x-ce.x,s.y-so.y+ce.y,sz-U.x); float f=length(cs)-R, fw=px(vec2(dFdx(f),dFdy(f))), lens=clamp(.5-f/fw*vp.z,0.,1.), out_=1.-in_*(1.-lens);
  float keep=smoothstep(ro.z*.25,ro.z,length(h-ro.xy)), kp=mix(keep,1.,me), thin=(1.-me)*max(in_,o==2?1.:0.);
  float an=pat(n,ax,e1,e2,R,o,lw,thin,max(me,1.-ro.w)), af=0.; if(U.w>0.) af=pat(nf,ax,e1,e2,R,o,lw*mix(1.,.8,aw.x),1.,0.);
  float st=mix(1.,mix(.30,1.,smoothstep(-.05,.80,dot(n,normalize(vec3(-.50,.62,.60))))),me), inn=smoothstep(0.,2.5,ed)*step(d,1.)*gr*kp;
  float ln=an*st*U.z*hn*inn*out_*mix(1.,E.z,in_)*tn, lf=af*U.w*hf*inn*(1.-me)*(1.-in_)*tf;
  float lim=clamp((lw*1.05-ed)*vp.z+.5,0.,1.)*clamp(ed*vp.z+.5,0.,1.), ls=mix(max(U.z*1.6,a.w),mix(.42,1.,smoothstep(-.55,.65,dot(n,normalize(vec3(-.50,.62,.60))))),me); ls=min(ls,1.)*hl*mix(max(.55,a.w),1.,out_)*mix(tl_,1.,a.w);
  float seam=at(f,fw,lw*.5)*in_*smoothstep(1.,3.,(1.-ds)*so.w)*step(.02,1.-me);
  float rod=0.; if(o==4){ /* the axis, from the root through the centre and out: a rod with a small ball at its end */ vec2 dir=-ax.xy; float L=length(dir)*R; dir/=max(length(dir),1e-4); float al_=dot(vec2(c_.x,-c_.y),dir), ac=dot(vec2(c_.x,-c_.y),vec2(-dir.y,dir.x)), end=L*1.12;
    rod=max(clamp((lw*.42-abs(ac))*vp.z+.5,0.,1.)*step(-L,al_)*step(al_,end),clamp((mix(1.8,3.2,smoothstep(60.,200.,R))-length(vec2(al_-end,ac)))*vp.z+.5,0.,1.)); float z=U.x-ax.z*al_/max(L,1.)*R; rod*=(1.-in_*step(z,sz))*(1.-me)*gr*keep*min(1.,U.z*1.1)*(1.-aw.x); }
  float body=me*clamp(ed*vp.z+.5,0.,1.), li=max(max(ln,lf),rod), hv=max(lim*ls,seam*max(E.x,a.w)), glass=mix(1.,mix(.30,4.4,pow(1.-zz,2.0))*(.70+.75*smoothstep(-.4,.9,dot(n,normalize(vec3(-.50,.62,.60)))))*tn,aw.x), veil=max(E.y*in_*lens,gv*glass*hn*clamp(ed*vp.z+.5,0.,1.))*(1.-me)*step(d,1.)*inkAt(h); /* a tint goes with the ink: on the paper it would show the stage's rectangle */
  vec3 lc=mix(lineCol(h),cV,hv>=li?a.w*(1.-me):0.); float l=max(li,hv); l=l+veil*(1.-l)*mix(0.,1.,aw.x)+max(veil-l,0.)*(1.-aw.x); l*=edgeFade(h); float al=1.-(1.-body)*(1.-l);
  if(al<.004) discard; gl_FragColor=vec4((lc*l+bodyCol(h)*body*(1.-l))/al,al); }`, { ...bu, ...ou, U, E, ce }); return { ...q, U: U.value, E: E.value, ce: ce.value }; };
/* the root: a vermillion point and a fine paper crosshair. A: the point's radius, the cross's reach, line width */
const root = quads(1, `varying vec2 q; varying vec4 r,a; void main(){ clip(); vec2 d=abs(q); float l=length(q), k=max(clamp((a.z*.5-d.x)*vp.z+.5,0.,1.)*step(d.y,a.y),clamp((a.z*.5-d.y)*vp.z+.5,0.,1.)*step(d.x,a.y))*.9, dot_=clamp((a.x-l)*vp.z+.5,0.,1.), gap=clamp((a.x+2.-l)*vp.z+.5,0.,1.); k*=1.-gap; float al=max(k,gap); if(al<.004) discard; gl_FragColor=vec4(mix(mix(vec3(.0784,.0745,.0706),cP,k),cV,dot_),al); }`);
/* the boards. A: glyph, lit, hover, mark?   B: opacity, backing?, how far the letters have sunk into the dark */
const GL = [...new Set(DATA.flatMap(d => [...d.name.toUpperCase()]))], AC = 6, AH = 240, AW = Math.round(AH * CELL), ARows = Math.ceil((GL.length + N) / AC);
const tu = { tx: { value: null } };
const boards = i => quads(SET[i].L + 1, `#define BIAS -.75
uniform sampler2D tx; varying vec2 q; varying vec4 r,a,b; void main(){ clip(); vec2 hs=r.zw, e=(hs-abs(q))*vp.z; float al=clamp(e.x+.5,0.,1.)*clamp(e.y+.5,0.,1.)*b.x; if(al<.004) discard; if(b.y>.5){ gl_FragColor=vec4(cI,al); return; }
  vec2 uv=vec2(.5+q.x/(2.*hs.y*${CELL}),.5-q.y/(2.*hs.y)), g=vec2(mod(a.x,${AC}.),floor(a.x/${AC}.+.001)); float t=abs(q.x)<hs.x?texture2D(tx,vec2((g.x+uv.x)/${AC}.,1.-(g.y+1.-uv.y)/${ARows}.),BIAS).r:0.; /* BIAS: the small names take a sharper level of the sheet than the card picks by itself */
  float ed=min(e.x,e.y)/vp.z, hair=1.-smoothstep(.75,1.25,ed), th=max(1.,.05*hs.y); /* a thin board: its lower edge shows */
  vec3 F=mix(cI*1.25,cV,a.z*(1.-b.z)), U=mix(F,cP,max(t*mix(.62,1.,a.z),hair*mix(.36,.9,a.z))*(1.-b.z));
  vec3 L=mix(cP,a.w>.5?cV:cI,t); L=mix(L,cP*.66,step(hs.y-th,q.y)); gl_FragColor=vec4(mix(U,L,a.y),al); }`, tu);
/* what holds a name to its globe: hairlines. A: width, opacity, hover */
const wires = () => quads(24, `varying vec2 q; varying vec4 r,a; void main(){ clip(); float c=clamp((r.y-abs(q.y))*vp.z+.5,0.,1.)*clamp((r.x-abs(q.x))*vp.z+.5,0.,1.)*a.y*edgeFade(here()); if(c<.004) discard; gl_FragColor=vec4(mix(lineCol(here()),cV,a.z),c); }`, {}, true);
/* small lettering on the instrument: numerals and law-lines, IBM Plex Mono. A: the cell in the sheet (u0, v0, u1, v1)   B: opacity */
const lu = { tl: { value: null } }, labels = quads(10, `uniform sampler2D tl; varying vec2 q; varying vec4 r,a,b; void main(){ clip(); vec2 u=q/r.zw*.5+.5; if(any(lessThan(u,vec2(0.)))||any(greaterThan(u,vec2(1.)))) discard; float t=texture2D(tl,vec2(mix(a.x,a.z,u.x),1.-mix(a.y,a.w,u.y))).r*b.x; float k=b.y; if(k>0.){ vec2 e=(r.zw-abs(q))*vp.z; k*=smoothstep(0.,5.*vp.z,min(e.x,e.y)); } gl_FragColor=vec4(mix(vec3(.0784,.0745,.0706),cP,t),max(t,k)); }`, lu);
/* the poster's soft shadow on what is behind it, then the poster: a gate that opens from its middle, dips through ink to change */
const shade = quads(1, `varying vec2 q; varying vec4 r,a; void main(){ clip(); vec2 s=smoothstep(-a.z,a.z,a.xy-abs(q)); gl_FragColor=vec4(cI*.5,a.w*s.x*s.y*inkAt(here())); }`);
const pu = { pic: { value: null } };
const plate = quads(1, `uniform sampler2D pic; varying vec2 q; varying vec4 r,a; void main(){ clip(); vec2 e=(r.zw-abs(q))*vp.z; float al=clamp(e.x+.5,0.,1.)*clamp(e.y+.5,0.,1.); if(al<.004) discard; vec2 u=q/a.xy*.5+.5; vec3 c=mix(texture2D(pic,vec2(u.x,1.-u.y)).rgb,cI,a.z); float k=min(e.x,e.y)/vp.z; c=mix(c,cP,clamp((a.w-k)*vp.z+.5,0.,1.)); gl_FragColor=vec4(c,al); }`, pu);
const ORBS = DATA.map(orb), TILES = DATA.map((d, i) => boards(i)), small = ball(), wire = wires();

/* ------------------------------------------------------------------ lettering: one sheet of glyphs and marks, one of small lettering, drawn once */
const FD = '"Archivo Black"', FM = '"IBM Plex Mono"';
const marker = [ // the site's orbit-dial icons, in a 24 box
  x => x.fill(new Path2D('M10 2h4v6h6v4h-6v10h-4V12H4V8h6z')),
  x => x.fill(new Path2D('M12 2l2 5v8h-4V7zM7 15h10v2H7zM11 17h2v5h-2z')),
  x => { x.font = `400 24px ${FD}`; x.letterSpacing = '0px'; x.textAlign = 'center'; x.fillText('$', 12, 20.5); x.textAlign = 'left'; },
  x => x.fill(new Path2D('M12 3l9 8H3zM6 11h12v10H6z')),
  x => { x.beginPath(); x.arc(12, 5, 2.8, 0, TAU); x.fill(); x.lineWidth = 2.6; x.lineCap = 'round'; x.stroke(new Path2D('M12 8v7M7 11h10M12 15l-3.5 6M12 15l3.500 6')); }];
function tex(cv, mip = true) { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = mip; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy()); return t; }
function atlas() {
  const cv = document.createElement('canvas'), x = cv.getContext('2d'); cv.width = AC * AW; cv.height = ARows * AH; x.fillStyle = '#000'; x.fillRect(0, 0, cv.width, cv.height); x.fillStyle = x.strokeStyle = '#fff';
  x.font = `400 1000px ${FD}`; const cap = CAP * AH, fs = cap * 1000 / x.measureText('H').actualBoundingBoxAscent, base = (AH + cap) / 2;
  [...GL, 0, 1, 2, 3, 4].forEach((g, k) => { x.save(); x.beginPath(); x.rect(k % AC * AW, Math.floor(k / AC) * AH, AW, AH); x.clip(); x.translate(k % AC * AW + AW / 2, Math.floor(k / AC) * AH);
    if (typeof g === 'number') { const ms = AH * .60; x.translate(-ms / 2, AH / 2 - ms / 2); x.scale(ms / 24, ms / 24); marker[g](x); }
    else { x.font = `400 ${fs}px ${FD}`; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; const m = x.measureText(g); x.fillText(g, (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, base); }
    x.restore(); }); tu.tx.value = tex(cv); }
const LS = 48, LX = 1024, LY = 1152, LAB = []; // numerals 0..4, law-lines 5..9, 10 the root's: { w: width in letter sizes, uv }
function labelSheet() { const cv = document.createElement('canvas'), x = cv.getContext('2d'); cv.width = LX; cv.height = LY; x.fillStyle = '#000'; x.fillRect(0, 0, LX, LY); x.fillStyle = '#fff'; x.textBaseline = 'middle';
  DATA.flatMap((d, i) => [['0' + (i + 1), i, 0], [d.law.toUpperCase(), i, 1]]).concat([['ONE LAW', 5, 1]]).forEach(([s, i, k]) => { x.font = `500 ${LS}px ${FM}`; x.letterSpacing = k ? '7px' : '2px'; const y = (i + k * 5) * 96 + 48, w = x.measureText(s).width; x.fillText(s, 8, y); LAB[i + k * 5] = { w: (w + 16) / LS, uv: [0, (y - 40) / LY, (w + 16) / LX, (y + 40) / LY] }; });
  lu.tl.value = tex(cv); }
/* the posters, by URL. Until one is in (a slow line) its frame is plain ink */
const pics = [], got = DATA.map(() => false);
async function picture(i) {
  const cv = document.createElement('canvas'), x = cv.getContext('2d'); cv.width = 1280; cv.height = 720; x.fillStyle = '#0b0b0b'; x.fillRect(0, 0, 1280, 720);
  try { const im = new Image(); im.src = DATA[i].poster; await im.decode(); x.drawImage(im, 0, 0, 1280, 720); } catch (_) { /* a poster that will not load stays ink; the card still says everything */ }
  pics[i].dispose(); pics[i] = tex(cv); renderer.initTexture(pics[i]); got[i] = true;
}
/* the lettering is drawn on the canvas, so the fonts must be in first. If they cannot be had, or take over eight seconds, it is drawn in the page's fallback, and again when they come */
async function fonts(again) {
  const all = Promise.all([`400 30px ${FD}`, `400 20px ${FM}`, `500 20px ${FM}`].map(f => document.fonts.load(f))).then(() => true, () => true); let late = false;
  await Promise.race([all, new Promise(ok => setTimeout(() => { late = true; ok(); }, 8000))]); if (late) all.then(again);
}
const letter = () => { tu.tx.value?.dispose(); lu.tl.value?.dispose(); atlas(); labelSheet(); renderer.initTexture(tu.tx.value); renderer.initTexture(lu.tl.value); };
/* ready when the lettering and the first poster are in; the others follow */
async function load(redraw = () => {}) {
  await fonts(() => { letter(); redraw(); }); resize(); letter();
  { const cv = document.createElement('canvas'); cv.width = cv.height = 2; const x = cv.getContext('2d'); x.fillStyle = '#0b0b0b'; x.fillRect(0, 0, 2, 2); DATA.forEach((d, i) => { pics[i] = tex(cv, false); }); }
  await Promise.all([picture(0), renderer.extensions.has('KHR_parallel_shader_compile') && renderer.compileAsync(scene, camera)]);
  const rest = Promise.all([1, 2, 3, 4].map(i => picture(i).then(redraw))); if (FILM) await rest;
}

/* ------------------------------------------------------------------ the pose: a pure function of the state S
   S = { t, mt (motion clock, stops on pause), yaw (the cluster turned by hand while alone, in places), slide (px dragged), sv (its speed), lx, ly (pointer lean), hv (names pointed at), vf (a film is playing: the four other names step back), ev, cuts }.
   A choice keeps the pose and the speed it starts from, so any choice can interrupt any other without a jump.
   turn: which place of the cluster is at the bottom, in fifths of a turn (it never wraps); o: 0 the cluster alone, 1 presented; sig: how solid each sphere is; post: the title's posts, 0 lifted .. 1 planted */
const last = S => S.ev[S.ev.length - 1], selOf = S => S.ev.length ? last(S).sel : -1;
const ease = x => { x = clamp(x); return smoother(1 - Math.pow(1 - x, 1.35)); }; // in and out, with a long settle
const slideTo = S => { const s = selOf(S); return s < 0 || !S.slide ? -1 : (s + (S.slide < 0 ? 1 : -1) + 5) % 5; };
const pull = S => clamp(Math.abs(S.slide) / V.P, 0, .5); // how far a drag has carried the move
const mod5 = k => ((k % 5) + 5) % 5;
function turnOf(S) {
  const e = last(S); if (!e) return A0 + S.mt * RATE - S.yaw; const f = e.f, u = S.t - e.t;
  if (e.sel < 0) { const m = Math.max(0, S.mt - e.mt); return f.turn + RATE * (m - .9 * (1 - Math.exp(-m / .9))) - S.yaw; }
  if (S.cuts) return e.to; const k = ease(u / T_MOVE), go = e.to - f.turn, v = f.v * go > 0 ? Math.sign(go) * Math.min(Math.abs(f.v), 3.2 * Math.abs(go)) : f.v;
  return f.turn + go * k + v * .16 * (1 - Math.exp(-u / .16)) * (1 - k) * (1 - k) - S.slide / V.P; // it keeps the speed it had, and loses it; by hand, the poster's width is one place
}
function model(S) {
  const e = last(S), f = e && e.f, u = e ? S.t - e.t : 0, q = pull(S), sel = selOf(S), M = { turn: turnOf(S) };
  M.o = !e ? 0 : S.cuts ? +(sel >= 0) : lerp(f.o, +(e.sel >= 0), ease(u / T_MOVE));
  M.op = !e ? 0 : S.cuts ? +(sel >= 0) : e.sel >= 0 ? lerp(f.op, 1, ease(u / .85)) : f.op * (1 - ease((u - .22) / 1.1)); // the root's own way down (or up): it is clear of the title before the title lights
  M.sig = DATA.map((d, i) => { if (!e) return 0; if (S.cuts) return +(i === sel); let s = f.sig[i] * (1 - smooth(u / .53)); if (i === e.sel) s = Math.max(s, smooth((u - .70) / .66)) * (1 - smooth(q / .5)); return s; });
  M.post = !e ? 0 : S.cuts ? 1 : e.sel < 0 ? f.post * (1 - smooth(u / .3)) : Math.max(f.post * (1 - smooth(u / .35)), smooth((u - 1.08) / .48)) * (1 - smooth(q / .15));
  const n = slideTo(S); M.hov = DATA.map((d, i) => Math.max(e && !S.cuts ? f.hov[i] * (1 - smooth((u - .25) / .7)) : 0, S.hv && i !== sel ? S.hv[i] : 0, i === n ? smooth(q / .1) : 0)); return M;
}
/* which names stand where, and their light. show: the title's sphere, or -1 when every name hangs by its own globe; d: 0 in the light .. 1 dark. The letters change in the dark */
const DIPN = [.46, .11, .05, .13];
function dip(f, u, [w0, w1, w2, w3]) { const a = w0 * (1 - f), b = a + w1 * (1 - f), c = b + w2; return { d: u < b ? lerp(f, 1, smooth((u - a) / Math.max(b - a, 1e-4))) : 1 - smooth((u - c) / w3), nu: u >= b + w2 * .4 }; }
function namesAt(S) {
  const e = last(S), done = (show, d) => ({ show, d, was: show, k: 1 }); if (!e) return done(-1, 0); const f = e.f.names, u = S.t - e.t; if (S.cuts) return done(e.sel, 0);
  if (f.show === e.sel) return done(e.sel, f.d * (1 - smooth(u / .16))); const g = dip(f.d, u, e.sel < 0 || f.show < 0 ? e.sel < 0 ? [.04, .16, .04, .18] : [.20, .18, .05, .16] : DIPN); return { show: g.nu ? e.sel : f.show, d: g.d, was: f.show, k: smooth((u - DIPN[0] * (1 - f.d)) / .3) };
}
/* the five places round the root, read smoothly between them: which way each sphere stands, its radius, its tilt. Then the cluster alone: five on one cone, open toward us, seen from a little above */
function knot(K, x, turn = 0) { const j = Math.floor(x), f = x - j, v = k => K[mod5(k)] + turn * Math.floor(k / 5), a = v(j - 1), b = v(j), c = v(j + 1), d = v(j + 2); return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); }
const CONE = 67 * DEG, ABOVE = 60 * DEG, ROLL = -9 * DEG; // alone: the five stand on a cone round the cluster's axis; the axis leans 60 degrees from our line of sight, so some globes stand in front of the root and some behind it, and 9 degrees to the right
const roll = v => [v[0] * Math.cos(ROLL) - v[1] * Math.sin(ROLL), v[0] * Math.sin(ROLL) + v[1] * Math.cos(ROLL), v[2]];
const slerp = (a, b, k) => { const d = clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1), w = Math.acos(d), s = Math.sin(w); return s < 1e-4 ? a : a.map((v, j) => (v * Math.sin((1 - k) * w) + b[j] * Math.sin(k * w)) / s); };
function poses(S, M = model(S)) {
  const o = M.o, w = S.mt * TAU / 16, turn = M.turn + 1.4 / 72 * Math.sin(w) * o, near = lerp(.6, 1, o), ab = ABOVE + .05 * S.ly;
  const rt = { x: lerp(V.ax, V.rx, M.op) + (1.2 * Math.sin(w) - 5 * S.lx) * near, y: lerp(V.ay, V.rt, M.op) + (.8 * Math.sin(w * .8 + 1) - 2 * S.ly) * near };
  const P = DATA.map((d, i) => { const x = i - turn, ps = knot(V.SL.psi, x, 360) * DEG, ta = knot(V.SL.tau, x) * DEG, al = x * 72 * DEG, sb = Math.sin(CONE), cb = Math.cos(CONE), s1 = Math.sin(ab), c1 = Math.cos(ab);
    const A = [Math.sin(ps) * Math.cos(ta), -Math.cos(ps) * Math.cos(ta), -Math.sin(ta)], B = roll([sb * Math.sin(al), cb * s1 - sb * Math.cos(al) * c1, cb * c1 + sb * Math.cos(al) * s1]), c = slerp(B, A, o);
    const r = Math.exp(lerp(Math.log(V.ar / (1 - NEAR * B[2])), knot(V.SL.r, x), o)); return { c, r, al, x: rt.x + c[0] * r, y: rt.y - c[1] * r, z: c[2] * r, sig: M.sig[i], hov: M.hov[i] }; });
  P.root = rt; P.rf = roll([0, Math.sin(ab), Math.cos(ab)]).map((v, k) => lerp(v, [.02, .1, 1][k], o)); return P;
}
/* where name i stands: the title, one of four plates in the band (over the side of the root its sphere is on: nearest below, farthest above), or by its own globe */
function nameBox(i, show, P) {
  if (show === i) { const h = V.row[i]; return { x: V.cx, y: V.sill - h / 2, h, w: SET[i].W * h, title: true }; }
  if (show >= 0) { const k = mod5(i - show), s = k < 3 ? 1 : -1, h = V.hm, w = SET[i].W * h, gx = V.cx + s * V.sx, y = V.B[k === 1 || k === 4 ? 1 : 0]; return { x: gx - s * (V.rs + V.sg + w / 2), y, h, w, gx }; }
  /* alone: each plate rides round the cluster with its globe, level, on an ellipse just inside the stage: below when its globe is nearest, above when it is farthest */
  const p = P[i], h = V.ha, w = SET[i].W * h, m = V.ph ? 8 : 30, t = V.atop + (V.ph ? 9 : 14) + h / 2, b = V.y1 - (V.ph ? 9 : 26) - h / 2;
  return { x: V.cx + Math.sin(p.al) * ((V.x1 - V.x0) / 2 - m - w / 2), y: (t + b) / 2 + Math.tanh(1.8 * Math.cos(p.al)) / Math.tanh(1.8) * (b - t) / 2, h, w, p };
}
/* the poster. dark: how far into the ink; show: which sphere's; gx, gy: the gate */
const DIP = [.32, .25, .083, .25];
function plateAt(S) {
  const e = last(S); if (!e) return { dark: 0, show: 0, gx: 0, gy: 0 }; const f = e.p, u = S.cuts ? 99 : S.t - e.t, o = {};
  if (e.sel < 0) { o.gy = f.gy * (1 - smoother(u / .5)); o.gx = f.gx * (1 - smoother((u - .4) / .4)); o.dark = f.dark; o.show = f.show; return o; }
  o.gx = lerp(f.gx, 1, smoother((u - .3) / .55)); o.gy = lerp(f.gy, 1, smoother((u - .62) / .8));
  const [w0, w1, w2, w3] = DIP, a = w0 * (1 - f.dark), b = a + w1 * (1 - f.dark), c = b + w2;
  if (f.gy < .02) { o.dark = 0; o.show = e.sel; } else { o.dark = u < b ? lerp(f.dark, 1, smooth((u - a) / Math.max(b - a, 1e-4))) : 1 - smooth((u - c) / w3); o.show = u >= b + .02 ? e.sel : f.show; }
  if (S.slide) o.dark = Math.max(o.dark, smooth((pull(S) - .14) / .30)); return o;
}
function mkEvent(S, sel) {
  const p = plateAt(S);
  const D = 1 / 60, M = model(S), b = turnOf({ ...S, t: S.t - D, mt: S.mt - D, slide: S.slide - (S.sv || 0) * D }), f = { turn: M.turn, v: S.cuts ? 0 : clamp((M.turn - b) / D, -4, 4), o: M.o, op: M.op, sig: M.sig, post: M.post, hov: M.hov, names: namesAt(S) };
  return { t: S.t, mt: S.mt, sel, p, f, to: sel < 0 ? 0 : sel + 5 * Math.round((M.turn - sel) / 5) }; // the shorter way round
}

/* ------------------------------------------------------------------ draw */
const axisOf = i => { const b = TIP0[i] * DEG, c = Math.cos(b); return [Math.sin(LEAN * DEG) * c, Math.cos(LEAN * DEG) * c, Math.sin(b)]; };
function applyScene(S) {
  const M = model(S), P = poses(S, M), pl = plateAt(S), nm = namesAt(S), o = M.o, sel = selOf(S), it = 1;
  nm.lit = nm.show < 0 ? 0 : 1 - smooth(nm.d / .55); const dim = nm.show < 0 ? nm.d : smooth((nm.d - .45) / .55); Object.assign(V, { S, pl, pose: P, o, nm }); V.names = DATA.map((d, i) => nameBox(i, nm.show, P)); bu.LW.value = V.LW;
  /* the stage */
  const sw = V.x1 - V.x0; su.lc.value.set(V.cx - .06 * sw, lerp(V.ay, V.pt + V.ph2 * .55, o), sw * lerp(.62, .72, o), V.y1 * lerp(.60, .52, o)); su.rl.value.set(V.B[0], V.B[1], .20 * (1 - S.vf) * (nm.show < 0 ? 0 : nm.was < 0 || sel < 0 ? 1 - nm.d : 1), 1);
  stage.put([(V.x0 + V.x1) / 2, (V.y0 + V.y1) / 2, sw / 2, (V.y1 - V.y0) / 2]); stage.done(0);
  /* the five spheres: the solid one first, the glass ones over it, each hidden pixel by pixel where the solid one is nearer */
  let s = 0; for (let i = 1; i < N; i++) if (M.sig[i] > M.sig[s]) s = i; const so = P[s], bare = smooth(o * 1.5) * (1 - so.sig); /* while a change leaves no sphere solid, the glass ones carry the stage: brighter */ ou.so.value.set(so.x, so.y, so.z, so.r); ou.sk.value = so.sig; P.forEach((p, i) => ou.sp.value[i].set(p.x, p.y, p.z, p.r)); ou.rf.value.set(...P.rf); ou.aw.value.set(1 - o, SMOKE, V.ar, 0); ou.ro.value.set(P.root.x, P.root.y, lerp(16, 24, o) * (V.ph ? 1 : 1.35), o);
  const dp = v => Math.round(v * V.dpr) / V.dpr, X0 = V.px - V.P / 2 * pl.gx + 3, X1 = V.px + V.P / 2 * pl.gx - 3, Y0 = V.cy - V.ph2 / 2 * pl.gy + 3, Y1 = V.cy + V.ph2 / 2 * pl.gy - 3, hole = X1 > X0 && Y1 > Y0;
  P.forEach((p, i) => { const g = ORBS[i], pad = i === 4 ? 1.16 : 1, me = i === s ? p.sig : 0; g.U.set(p.z, me, lerp(lerp(.80, .38, smooth(o * 1.5)) + .30 * bare, 1, me), (lerp(.32, .115, o) + .07 * bare) * (1 - me)); { const x = Math.abs(i - M.turn), n = 1 - smooth(Math.abs(x - 5 * Math.round(x / 5)) - 1); g.E.set(lerp(.10, .72, n) * o, .13 * n * o, n, +(i === s)); }
    const e = p.r * pad + 6, x0 = dp(Math.max(V.x0, p.x - e)), x1 = dp(Math.min(V.x1, p.x + e)), y0 = dp(Math.max(V.y0, p.y - e)), y1 = dp(Math.min(V.y1, p.y + e)), box = (a, b, c, d) => { if (c > a && d > b) g.put([(a + c) / 2, (b + d) / 2, (c - a) / 2, (d - b) / 2], [p.r, i, (S.mt * SPIN[i] + SPIN0[i]) * DEG, p.hov], [-p.c[0], -p.c[1], -p.c[2], it]); }; g.ce.set(p.x, p.y);
    if (!hole) box(x0, y0, x1, y1); else { const a = clamp(dp(Y0), y0, y1), b = clamp(dp(Y1), y0, y1); box(x0, y0, x1, a); box(x0, b, x1, y1); box(x0, a, Math.min(x1, dp(X0)), b); box(Math.max(x0, dp(X1)), a, x1, b); } g.done(i === s ? 10 : 11 + i); });
  const D = V.ph ? 1 : clamp(V.P / 560, 1, 1.5); root.put([P.root.x, P.root.y, 14 * D, 14 * D], [3.5 * D, 12 * D, V.ph ? 1 : 1.2, 0]); root.done(17);
  /* beside the root: what it is, and the sphere's numeral */
  const LZ = V.lab, L = LAB[10], clear = nm.show < 0 ? 1 - smooth(M.op * 6) : smooth((M.op - .86) / .14); labels.put([P.root.x + 17 * D + L.w * LZ / 2, P.root.y, L.w * LZ / 2, 80 / LS * LZ / 2], L.uv, [.82 * clear, .85 * clear, 0, 0]);
  if (nm.show >= 0) { const z = LZ * 1.1, K = LAB[nm.show], a = (1 - nm.d) * clear; labels.put([P.root.x - 17 * D - K.w * z / 2, P.root.y, K.w * z / 2, 80 / LS * z / 2], K.uv, [a * .9, a * .85, 0, 0]); }
  /* the names: upright, level, and they do not move with the spheres; they change by light */
  DATA.forEach((d, i) => { const b = V.names[i], h = b.h, X = b.x, Y = b.y, hv = b.title ? 0 : M.hov[i], T = TILES[i]; let al = 1, bw = b.w;
    if (b.title) { const solo = nm.was < 0 || sel < 0; al = (solo ? 1 - nm.d : 1) * (V.wide ? 1 - S.vf : 1); bw = lerp(SET[nm.was < 0 ? i : nm.was].W * (nm.was < 0 ? h : V.row[nm.was]), SET[sel < 0 ? i : sel].W * V.row[sel < 0 ? i : sel], nm.k); const hw = bw / 2, y = V.sill, a = al * .85, lw = V.LW, len = V.R * (V.ph ? .062 : .05) * M.post, qx = hw * .74;
      wire.put([X - hw, y + lw * .5 + 1, X + hw, y + lw * .5 + 1], [lw, a, 0, 0]); if (len > .5) for (const k of [-1, 1]) { wire.put([X + k * qx, y + 1, X + k * qx, y + len], [lw, a, 0, 0]); wire.put([X + k * qx - 4.5, y + len, X + k * qx + 4.5, y + len], [lw, a * smooth(M.post * 3), 0, 0]); }
      if (!V.ph) { const J = LAB[i + 5], z = clamp(V.P * .018, 11, 17) * .95, m = nm.lit * smooth(o * 3 - 2); labels.put([X, y + z * 1.7, J.w * z / 2, 80 / LS * z / 2], J.uv, [m, m, 0, 0]); } }
    else if (b.p) { /* alone: a short hairline from its globe */ al = 1 - nm.d; const p = b.p, tx = clamp(p.x, X - b.w / 2 + 3, X + b.w / 2 - 3), ty = clamp(p.y, Y - h / 2, Y + h / 2), e = Math.hypot(tx - p.x, ty - p.y); if (e > p.r + 1) wire.put([p.x + (tx - p.x) * p.r / e, p.y + (ty - p.y) * p.r / e, tx, ty], [1.1, .7 * al, hv, 0]); }
    else { const a = (1 - nm.d) * (1 - S.vf), k = b.gx < X ? 1 : -1; al = a; /* the board goes with its letters: over the light of the fade a blank board would show as a bar */ small.put([b.gx, Y, V.rs * (i === 4 ? 1.5 : 1) + 1, V.rs * (i === 4 ? 1.5 : 1) + 1], [V.rs, i + a * .5, (S.mt * SPIN[i] + i * 37 + 8) * DEG, hv], [...axisOf(i), 2]); wire.put([b.gx + k * V.rs, Y, X - k * b.w / 2, Y], [1.1, .7 * a, hv, 0]); }
    T.put([X, Y, bw / 2 - .5, h / 2 - .5], [0, 0, 0, 0], [al, 1, 0, 0]); SET[i].w.forEach((w, c) => T.put([X + SET[i].x[c] * h, Y, w * h / 2, h / 2], [c ? GL.indexOf(d.name.toUpperCase()[c - 1]) : GL.length + i, b.title ? nm.lit : 0, hv, c ? 0 : 1], [al, 0, b.title ? dim : 0, 0])); T.done(24 + i); });
  small.done(20); wire.done(21); labels.done(32);
  /* the poster */
  const vis = pl.gx > .002, hx = V.P / 2 * pl.gx, hy = Math.max(V.LW * .5, V.ph2 / 2 * pl.gy); if (vis) { shade.put([V.px, V.cy + 4, hx + 22, hy + 22], [hx, hy, 16, .72 * smooth(pl.gy * 2)]); plate.put([V.px, V.cy, hx, hy], [V.P / 2, V.ph2 / 2, pl.dark, V.LW]); pu.pic.value = pics[pl.show]; }
  shade.done(18); plate.done(34); if (!S.dry) { renderer.setScissorTest(false); renderer.clear(); renderer.setScissor(V.x0, V.H - V.y1, sw, V.y1 - V.y0); renderer.setScissorTest(true); renderer.render(scene, camera); }
}
/* where things stand on screen, in canvas pixels */
const nameAt = i => { const b = V.names[i]; return [b.x, b.y]; };
const boxOf = i => { const b = V.names[i], r = b.gx === undefined ? 0 : V.rs, x0 = Math.min(b.x - b.w / 2, r ? b.gx - r : 1e9), x1 = Math.max(b.x + b.w / 2, r ? b.gx + r : -1e9), hh = Math.max(b.h / 2, r); return { x: x0, y: b.y - hh, w: x1 - x0, h: 2 * hh, tile: b.h }; };
/* what is under a point: { hoop: sphere } or { plate }. A finger that lands beside a name gets the nearest within `near` px */
function pick(px, py, pad = 3, near = 0) {
  if (px < V.x0 || py > V.y1 + near) return null; let best = null, bd = Math.max(pad, near) + .01;
  if (V.pl.gy > .9 && Math.abs(px - V.px) < V.P / 2 && Math.abs(py - V.cy) < V.ph2 / 2) { if (!near) return { plate: true }; best = { plate: true }; bd = 4; }
  for (let i = 0; i < N; i++) { const n = V.names[i], b = boxOf(i), d = Math.hypot(Math.max(b.x - px, 0, px - b.x - b.w), Math.max(b.y - py, 0, py - b.y - b.h)); if (n.title ? d === 0 && !best : d < bd) { if (!n.title) bd = d; best = { hoop: i }; } }
  if (!best && V.nm.show < 0) { /* alone, a sphere can be chosen too: the one whose middle is nearest */ let m = 1; V.pose.forEach((p, i) => { const d = Math.hypot(px - p.x, py - p.y) / p.r; if (d < m) { m = d; best = { hoop: i }; } }); }
  return best;
}

/* ------------------------------------------------------------------ the page: also a pure function of the state */
const R1 = v => FILM ? Math.round(v) : +v.toFixed(2);
const setY = (el, y, on = true) => { y = R1(y); el.style.transform = y ? `translateY(${y}px)` : 'none'; el.style.visibility = on ? '' : 'hidden'; };
const place = (el, x, y, s = '') => { el.style.transform = `translate(${R1(x)}px,${R1(y)}px)${s}`; };
function applyDom(S) {
  const t = S.t, cuts = S.cuts, e = last(S), sel = selOf(S), ph = isPhone();
  V.S = S;
  const late = (el, t0) => { const u = cuts ? 1 : eout((t - t0) / .5); setY(el, (1 - u) * 14, u > 0); };
  late($('hud'), .8); late($('hint'), 1.1); late(tog, 1.1); if (S.touched && ph) $('hint').style.visibility = 'hidden';
  { const u = cuts ? 1 : eout((t - (ph ? .55 : .85)) / .6); setY(rail, (1 - u) * (ph ? 30 : rail.offsetHeight * 1.05), u > 0); }
  $('count').textContent = '0' + (sel + 1);
  railBtns.forEach((b, i) => { const on = i === sel; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); railRules[i].style.transform = `scaleX(${on ? S.fill.toFixed(4) : 0})`; });
  if (cardShown !== sel) { card.innerHTML = CARDS[sel + 1]; cardShown = sel; cardLines = [...card.querySelectorAll('.rise')]; }
  const c0 = e ? e.t : ph ? .85 : .75;
  cardLines.forEach((el, i) => { const u = cuts ? 1 : eout((t - c0 - i * 2 * F + (e ? F : 0)) / (12 * F)); setY(el, (1 - u) * 18, u > 0); });
  /* the current sphere's link in the header is marked too */
  navLinks.forEach((a, i) => a.classList.toggle('cur', i === sel));
  hero.dataset.sphere = sel + 1; if (sel >= 0) hero.dataset.world = DATA[sel].slug; else delete hero.dataset.world;
  const w = card.querySelector('.watch'); if (w) w.setAttribute('aria-pressed', !!S.film);
  const top = canvas.getBoundingClientRect().top - hero.getBoundingClientRect().top; // the canvas's place in the hero
  if (S.film) { const st = player.style, [x, y, w, h] = (V.wide ? [0, V.y0 + 44 + top, V.W, Math.max(200, V.W * 9 / 16)] : [V.px - V.P / 2, V.cy - V.ph2 / 2 + top, V.P, V.ph2]).map(v => v + 'px'); st.left = x; st.top = y; st.width = w; st.height = h; player.classList.toggle('wide', V.wide); } /* the player stands exactly on the poster; on a phone, across the stage under its Close button */
  const tag = $('tag'), on = S.tag && sel >= 0; tag.hidden = !on; if (on) { if (tag._s !== sel) { tag._s = sel; tag.innerHTML = TRI + DATA[sel].pitch; } place(tag, V.px + V.P / 2 - 14 - tag.offsetWidth, V.pb - 14 - tag.offsetHeight + top); }
}

/* read-only, for tests (window.__probe): where things stand on screen right now, in CSS pixels of the viewport */
function where(S) {
  const b = canvas.getBoundingClientRect(), f = v => +v.toFixed(1), r = (x, y, w, h) => ({ x: f(x + b.left), y: f(y + b.top), w: f(w), h: f(h) }), c = selOf(S), P = last(S), box = i => { const t = boxOf(i); return { ...r(t.x, t.y, t.w, t.h), tile: f(t.tile), letter: f(t.tile * CAP) }; };
  return { sphere: c + 1, world: c < 0 ? null : DATA[c].slug, busy: !!(P && !S.cuts && S.t - P.t < T_MOVE) || !!S.slide, stage: r(V.x0, V.y0, V.x1 - V.x0, V.y1 - V.y0),
    plate: c < 0 ? null : r(V.px - V.P / 2 * V.pl.gx, V.cy - V.ph2 / 2 * V.pl.gy, V.P * V.pl.gx, V.ph2 * V.pl.gy), title: c < 0 ? null : box(c),
    menu: c < 0 || S.film ? [] : [0, 1, 2, 3, 4].filter(i => i !== c).map(i => { const { tile, ...m } = box(i); return { sphere: i + 1, name: DATA[i].name, ...m }; }) };
}

/* ================================================================== FILM (?film=1, for proofs): no clocks. A scripted visit through all five spheres, one kind of input each, for proof stills */
function film() {
  const T = { open: 2.4, d0: 4.3, d1: 5.0, rail: 7.0, key: 9.4, over: 11.35, tap: 11.8 }, REL = T.d1 + F / 2, TAPN = clamp(+(Q.get('tap') ?? 4) | 0, 0, 4); /* ?tap=0..4: which name the last tap chooses, for proofs */
  const base = t => ({ t, mt: t, yaw: 0, slide: 0, sv: 0, lx: 0, ly: 0, hv: [0, 0, 0, 0, 0], vf: 0, film: false, cuts: false, hover: -1, tag: false, ev: [], fill: 0, px: 0, py: 0 });
  let ev = [], tip, _S; const S0 = () => _S;
  const DX = () => V.ph ? -118 : -.42 * V.P, drag = t => t <= T.d0 ? 0 : DX() * smooth((t - T.d0) / (T.d1 - T.d0));
  function make(t) { const S = base(t); if (t < REL) S.slide = drag(t);
    const v = t < T.tap ? smooth((t - (V.ph ? T.tap - .12 : T.over)) / .25) : 0; S.hv[TAPN] = v; return S; }
  function setup() { resize(); ev = []; V.film = null; let S;
    for (const [t, s, o] of [[T.open, 0], [REL, 1], [T.rail, 2], [T.key, 3], [T.tap, TAPN]]) { S = make(t); if (t === REL) S.slide = DX(); if (t === T.tap) S.hv[TAPN] = 1; S.ev = ev.slice(); applyScene({ ...S, dry: true }); applyDom(S); ev.push(mkEvent(S, s, o)); if (t === T.tap) tip = nameAt(TAPN); }
    V.film = T; }
  window.frame = t => {
    if (V.W !== canvas.clientWidth || V.H !== canvas.clientHeight || !V.film) setup();
    const S = make(t), ph = V.ph; S.ev = ev.filter(e => e.t <= t + 1e-6); S.fill = S.ev.length ? eout((t - last(S).t) / .5) : 0; S.touched = ph && t >= T.d0;
    let c = null; if (!ph && t > T.over - .9) { const A = [V.W - 60, V.cy + V.P * .1], k = smooth((t - T.over + .9) / .9), out = smooth((t - T.tap - .3) / .9); c = [lerp(lerp(A[0], tip[0] + V.P * .05, k), V.x1 - 70, out), lerp(lerp(A[1], tip[1] + V.P * .02, k), V.cy, out)]; S.px = c[0]; S.py = c[1]; S.lx = k * clamp((c[0] - V.cx) / (V.W * .3), -1, 1); S.ly = k * clamp((c[1] - V.cy) / (V.H * .5), -1, 1); if (t >= T.over && t < T.tap) S.hover = TAPN; }
    _S = S; applyScene(S); applyDom(S);
  };
  window.__probe = () => ({ ...where(S0()), dpr: V.dpr });
  return load().then(() => { window.frame(0); hero.classList.add('is-live'); });
}

/* ================================================================== LIVE */
function live() {
  const DWELL = 4.2; let S = { t: 0, mt: 0, yaw: 0, slide: 0, sv: 0, lx: 0, ly: 0, cuts: REDUCED, hover: -1, tag: false, hv: [0, 0, 0, 0, 0], vf: 0, film: false, ev: [], fill: 0, px: -1, py: -1, touched: false };
  let paused = REDUCED, attract = !REDUCED, vy = 0, rest = 0, down = null, over = false, onscreen = true, running = false, prev = 0, tx = 0, ty = 0, busyTill = 9, nextAt = isPhone() ? 2.1 : 2.8, frames = 0, live = false;
  let loaded = false, fitted = false; const cur = () => selOf(S), wake = () => { if (!loaded) return; /* nothing is drawn until the lettering and the pictures are in */ busyTill = S.t + T_MOVE + .1; if (!running && onscreen && !document.hidden) { if (!fitted) { fitted = true; fit(); } running = true; prev = 0; requestAnimationFrame(loop); } };
  const push = e => { S.ev.push(e); while (S.ev.length > 2) S.ev.shift(); wake(); };
  const select = i => { if (i === cur()) return; if (S.film) { const had = player.contains(document.activeElement); closeFilm(); if (had && i >= 0) railBtns[i].focus({ preventScroll: true }); } const e = mkEvent(S, i); S.yaw = vy = rest = 0; push(e); };
  const step = d => select(cur() < 0 ? (d > 0 ? 0 : 4) : (cur() + d + 5) % 5);
  /* the pitch film plays on the poster. Nothing is asked of YouTube before this. While it is open the scene holds still and does not answer to the pointer */
  const openFilm = () => { const c = cur(); if (c < 0) return; if (S.film) { closeFilm(true); return; } const f = DATA[c].film; S.film = true; S.tag = false; S.slide = S.sv = vy = 0; down = null;
    player.insertAdjacentHTML('beforeend', `<iframe src="https://www.youtube-nocookie.com/embed/${f.id}${f.query}${f.query ? '&amp;' : '?'}autoplay=1&amp;rel=0&amp;playsinline=1" title="${f.title}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`);
    player.hidden = false; applyDom(S); $('close').focus({ preventScroll: true });
    { const r = player.getBoundingClientRect(), up = r.top - 52, dn = r.bottom + 8 - innerHeight; if (up < 0 || dn > 0) scrollBy({ top: up < 0 ? up : Math.min(dn, up), behavior: REDUCED ? 'auto' : 'smooth' }); } /* the film is brought into view, Close button and all: on a phone the button that opens it stands under the stage */
    wake(); };
  const closeFilm = back => { if (!S.film) return; S.film = false; player.querySelector('iframe')?.remove(); player.hidden = true; if (back) card.querySelector('.watch')?.focus({ preventScroll: true }); wake(); };
  const home = () => { if (S.film) closeFilm(true); else if (!isPhone()) select(-1); };
  const input = () => { if (attract) { attract = false; card.setAttribute('aria-live', 'polite'); } wake(); }; /* not before: the self-running loop must not be read out every four seconds */
  let hot = -1; // the menu name under a finger, from touch-down
  const at = e => { const b = canvas.getBoundingClientRect(); S.px = e.clientX - b.left; S.py = e.clientY - b.top; };
  const hoverAt = () => { const h = over && !S.film && !down?.moved && S.t - (last(S)?.t ?? -9) > .45 ? pick(S.px, S.py) : null, c = cur(); S.hover = h && h.hoop !== undefined && h.hoop !== c ? h.hoop : -1; if (hot >= 0 && (!down || down.moved || down.dead)) hot = -1; if (hot >= 0 && hot !== c) S.hover = hot; const pl = h?.plate && c >= 0; S.tag = !!pl;
    canvas.style.cursor = S.film ? 'default' : down?.moved ? 'grabbing' : S.hover >= 0 || pl ? 'pointer' : 'grab'; };
  canvas.addEventListener('pointerdown', e => { if (e.button || down) return; input(); if (S.film) return; if (e.pointerType !== 'mouse') S.touched = true; at(e); vy = 0; down = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t0: performance.now(), lt: performance.now(), moved: false, dead: false }; if (e.pointerType !== 'mouse') hot = pick(S.px, S.py, 3, 14)?.hoop ?? -1; if (e.pointerType === 'mouse') canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { at(e); if (e.pointerType === 'mouse') { over = true; tx = clamp((S.px - V.cx) / (V.W * .3), -1, 1); ty = clamp((S.py - V.cy) / (V.H * .5), -1, 1); } wake();
    if (!down || down.id !== e.pointerId || down.dead) return; const X = e.clientX - down.x, Y = e.clientY - down.y, touch = e.pointerType !== 'mouse';
    if (!down.moved && Math.hypot(X, Y) >= 8) { if (touch && Math.abs(Y) > Math.abs(X)) { down.dead = true; return; } down.moved = true; down.sel = cur(); down.lx = e.clientX; down.ly = e.clientY; try { canvas.setPointerCapture(e.pointerId); } catch (_) {} }
    if (!down.moved) return; const n = performance.now(), dt = Math.max(.004, (n - down.lt) / 1000);
    if (cur() >= 0) { const s0 = S.slide; S.slide = clamp(X, -V.P * .5, V.P * .5); S.sv = lerp(S.sv, (S.slide - s0) / dt, .5); }
    else { const dx = (e.clientX - down.lx) / (V.ar * 1.58); S.yaw += dx; vy = lerp(vy, dx / dt, .5); }
    down.lx = e.clientX; down.ly = e.clientY; down.lt = n; });
  const up = e => { if (!down || down.id !== e.pointerId) return; const d = down; down = null; wake(); const c = cur();
    if (d.moved) { if (c >= 0) { const s = S.slide; if (e.type === 'pointerup' && Math.abs(s) > .2 * V.P) { const ev = mkEvent(S, (c + (s < 0 ? 1 : -1) + 5) % 5); S.slide = S.sv = 0; push(ev); } } else { if (REDUCED || paused || performance.now() - d.lt > 90) vy = 0; rest = Math.round(S.yaw + clamp(vy, -4, 4) * .22); const go = rest - S.yaw; vy = go * vy > 0 ? Math.sign(go) * Math.min(Math.abs(vy), 4 * Math.abs(go)) : 0; } S.sv = 0; return; }
    if (e.type !== 'pointerup' || d.dead || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10) return; /* a tap is a release that has not moved, however long the finger rested: a touched name lights up, so people linger. Moving off cancels. */
    const h = pick(S.px, S.py, 3, e.pointerType === 'mouse' ? 0 : 14); if (!h) { if (!isPhone()) select(-1); } else if (h.plate) openFilm(); else select(h.hoop); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', () => { over = false; tx = ty = 0; wake(); });
  hero.addEventListener('pointermove', input); hero.addEventListener('pointerdown', input);
  railBtns.forEach((b, i) => b.addEventListener('click', () => { input(); S.touched = true; select(i); }));
  card.addEventListener('click', e => { if (e.target.closest('.watch')) { input(); openFilm(); } });
  $('close').addEventListener('click', () => closeFilm(true));
  addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey || e.altKey || !onscreen) return; input();
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { step(e.key === 'ArrowRight' ? 1 : -1); if (rail.contains(document.activeElement)) railBtns[cur()].focus(); e.preventDefault(); } else if (e.key === 'Escape') home(); });
  const label = () => { tog.innerHTML = paused ? '/ Play<span class="d-only"> motion</span>' : '/ Pause<span class="d-only"> motion</span>'; tog.setAttribute('aria-pressed', paused); };
  tog.addEventListener('click', () => { input(); paused = !paused; vy = 0; label(); wake(); });
  const paint = () => { if (V.W !== canvas.clientWidth || V.H !== canvas.clientHeight || V.ph !== isPhone()) resize(); hoverAt(); S.fill = cur() < 0 ? 0 : attract ? clamp((S.t - last(S).t) / DWELL) : 1; applyScene(S); applyDom(S); if (!live) { live = true; hero.classList.add('is-live'); } };
  function loop(now) {
    if (!onscreen || document.hidden) { running = false; return; }
    const dt = Math.min(.1, prev ? (now - prev) / 1000 : 0); prev = now; S.t += dt; if (!paused && !S.film) S.mt += dt;
    { const g = S.film ? 1 : 0; S.vf = REDUCED ? g : clamp(S.vf + (g * 2 - 1) * dt / .25); }
    if (!down) { /* alone, the cluster glides to the nearest place and stops there, critically damped, never past it; a drag let go too soon goes back */
      const w = 4, x = S.yaw - rest, c = vy + w * x, k = Math.exp(-w * dt); if (REDUCED) S.yaw = rest; else if (Math.abs(x) > 1e-4 || Math.abs(vy) > 1e-3) { S.yaw = rest + (x + c * dt) * k; vy = (vy - c * w * dt) * k; } else { S.yaw = rest; vy = 0; }
      S.slide *= REDUCED ? 0 : Math.exp(-dt / .14); if (Math.abs(S.slide) < .3) S.slide = 0; }
    for (let i = 0; i < 5; i++) { const g = S.hover === i ? 1 : 0; S.hv[i] = REDUCED ? g : clamp(S.hv[i] + Math.sign(g - S.hv[i]) * dt / .25, Math.min(g, S.hv[i]), Math.max(g, S.hv[i])); }
    const q = 1 - Math.exp(-dt / .18), hush = paused || S.film ? 0 : 1; S.lx = lerp(S.lx, tx * hush, q); S.ly = lerp(S.ly, ty * hush, q);
    if (!down && !S.film && S.t >= nextAt && (attract || (isPhone() && cur() < 0))) { const n = attract ? (cur() + 1) % 5 : 0; if (got[n]) { select(n); nextAt = S.t + DWELL; } } /* it waits for the next poster */
    paint(); frames++;
    if ((paused || S.film) && !down && S.t > busyTill) { running = false; return; }
    requestAnimationFrame(loop);
  }
  new IntersectionObserver(es => { onscreen = es[es.length - 1].intersectionRatio > 0; if (onscreen) wake(); }).observe(hero);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  addEventListener('resize', () => { wake(); });
  /* a phone draws its own pixels, up to 3 to a CSS pixel. Is a frame light enough for that here? Before the first frame shown, three are drawn and waited for (reading one pixel makes the graphics card finish); if the lightest takes over 12 ms the scene goes back to 2 to a pixel, as it was before 2026-12-27. Measured once: a phone that holds its frames to 30 a second to save its battery is not mistaken for a slow one */
  const fit = () => { if (Q.has('res') || !V.ph || V.dpr <= 2) return; const gl = renderer.getContext(), one = new Uint8Array(4), cost = () => { const t = performance.now(); applyScene(S); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one); return performance.now() - t; };
    cost(); if (Math.min(cost(), cost(), cost()) > 12) { RES = 2; resize(); } };
  canvas.addEventListener('webglcontextrestored', wake);
  window.__probe = () => ({ ...where(S), frames, film: S.film, attract, paused, running, dpr: V.dpr });
  return load(wake).then(() => { loaded = true; if (REDUCED) { S.t = 5; S.mt = 2; label(); select(0); } wake(); });
}
export const ready = FILM ? film() : live();
