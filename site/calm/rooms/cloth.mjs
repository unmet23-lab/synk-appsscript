// 창가의 얇은 천. 천의 불룩한 정도를 그물로 셈해 바람과 손끝에 따라 움직이고, 그 모양대로 사진의 결과 나뭇잎 그림자가 휘고 흐려진다.
// 숨이 차면 한가운데가 배처럼 불러 오며 주름이 활짝 펴지고, 창에서 멀어진 만큼 그림자가 커지고 흐려진다. 숨이 빠지면 천이 창으로 물러나 주름이 다시 접힌다.
// 손끝은 부푸는 천을 누른다. 눌린 자리는 창에 가까워져 그림자가 또렷하고, 그 둘레로 천이 부풀어 오른다.
import { VS_FULL, closeGL, cover, fine, openGL, pause, picture, programs, texture } from './gl.mjs';
import { drape } from './seats.mjs';

const FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D clothT, leaf0, leaf1, leaf2, highT; uniform vec2 size, view, grid; uniform vec3 place; uniform float swell, wind, time, sharp, shade;
uniform vec3 sun, bright, ink, dim, lamp; uniform vec2 root, bars, room; uniform vec4 pane, poke, edge; uniform float haze, fold; uniform vec3 quiet; // poke: 손끝의 자리, 누른 힘, 닿은 폭 / edge: 자락(1 아랫단, 2 오른쪽 끝), 자리, 물결, 단의 폭
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
// 그물의 높이를 매끈하게 읽는다
float high(vec2 q){ vec2 p=q*grid-.5,i=floor(p),f=p-i; vec2 w0=(1.-f)*(1.-f)*(1.-f)/6.,w1=(4.-6.*f*f+3.*f*f*f)/6.,w3=f*f*f/6.,w2=1.-w0-w1-w3; vec2 g0=w0+w1,g1=w2+w3; vec2 a=(i-.5+w1/g0)/grid,b=(i+1.5+w3/g1)/grid; return g0.y*(g0.x*texture(highT,vec2(a.x,a.y)).r+g1.x*texture(highT,vec2(b.x,a.y)).r)+g1.y*(g0.x*texture(highT,vec2(a.x,b.y)).r+g1.x*texture(highT,vec2(b.x,b.y)).r); }
// 세로 주름. 폭이 고르지 않고 아래로 갈수록 느슨하다. x는 솟은 높이(0~1), y는 골의 깊이
vec2 pleat(vec2 c){ float x=c.x+fold*(.34*sin(c.x/fold*1.73+.6)+.10*sin(c.y/fold*.31+1.1)+.20*noise(vec2(c.x/fold*.55+3.,c.y/fold*.20)))+wind*5.*sin(time*.53+c.y/fold*.9); float q=.5+.5*cos(6.2832*x/fold); return vec2(q*q*(3.-2.*q),pow(1.-q,4.)); }
// 손끝이 천을 당긴다. 눌린 자리는 깔때기처럼 꺼져서 빛을 받는 쪽과 등진 쪽이 갈리고, 매달린 쪽인 위로 길게, 옆으로 짧게, 가늘고 고르지 않은 주름이 뻗는다. 기울기(xy)와 높이(z)
vec3 pull(vec2 c){ vec2 d=c-poke.xy; float r=length(d)+.5,R=poke.w; if(poke.z<.004||r>R*7.) return vec3(0.); float a=atan(d.x,-d.y),up=.14+.86*smoothstep(-.35,1.,cos(a)); float ph=a*9.+noise(vec2(a*2.3+9.,r/R*.35))*5.; float own=.25+.75*noise(vec2(a*2.9+4.,2.)); float w=poke.z*own*up*smoothstep(.5,1.7,r/R)*exp(-r/(R*mix(.9,2.2,up))); float k=.5+.5*cos(ph); return vec3(vec2(-d.y,d.x)/r*(-1.1*pow(k,1.2)*sin(ph))*w*.92,k*k*w*R*.07); }
// 창으로 든 햇살 네 칸. 가장자리는 천이 창에서 멀어질수록 번진다
float glass(vec2 l,float soft){ vec2 k=vec2(l.x-l.y*.085,l.y+l.x*.215); float a=smoothstep(pane.x-soft,pane.x+soft,k.x)*(1.-smoothstep(pane.y-soft,pane.y+soft,k.x))*smoothstep(pane.z-soft,pane.z+soft,k.y)*(1.-smoothstep(pane.w-soft,pane.w+soft,k.y)); float wide=room.x; vec2 d=abs(k-bars); vec2 m=smoothstep(vec2(wide-soft*.8),vec2(wide+soft*.8),d); float keep=clamp(wide/(soft*.8),0.,1.); return a*mix(1.,m.x*m.y,mix(.55,.92,keep)); }
vec2 leafAt(vec2 p){ return (p+320.)/(size+640.); }
void main(){
  vec2 c=vec2(uv.x,1.-uv.y)*view; vec2 s=c/view; float h=high(s); vec2 e=vec2(1.2)/grid; float hx=high(s+vec2(e.x,0.))-high(s-vec2(e.x,0.)),hy=high(s+vec2(0.,e.y))-high(s-vec2(0.,e.y)); vec2 g=vec2(hx/(2.*e.x*view.x),hy/(2.*e.y*view.y));
  // 바람이 찬 자리는 주름이 펴진다
  float full=smoothstep(-26.,74.,h),still=max(1.-smoothstep(quiet.x*.40,quiet.x*2.5,c.y),smoothstep(view.y-quiet.y*3.2,view.y-quiet.y*.55,c.y))*(1.-smoothstep(quiet.z*.75,quiet.z*1.1,c.x)); float deep=fold*.150*(1.-.92*full)*mix(.62,1.,s.y)*(1.-.78*still); vec2 pl=pleat(c); vec3 tug=pull(c); g+=tug.xy; { vec2 d=c-poke.xy; float r=length(d)+.5,k=r/poke.w; g+=d/r*poke.z*.78*smoothstep(0.,.42,k)*exp(-k*1.25); } float dent=poke.z*exp(-dot(c-poke.xy,c-poke.xy)/(poke.w*poke.w*.55)); float ridge=(pleat(c+vec2(2.,0.)).x-pleat(c-vec2(2.,0.)).x)*deep*.25; g.x+=ridge; float fall=h+(pl.x-.5)*deep*.20; h+=(pl.x-.5)*deep+tug.z;
  // 다가온 천은 조금 크게 보이고, 기운 자리는 결이 옆으로 밀린다. 주름이 촘촘할수록 덜 밀어야 결과 그림자가 주름마루에서 거울처럼 되접히지 않는다
  vec2 mid=view*vec2(.5,.42); vec2 cc=mid+(c-mid)/(1.+h*.0012)-g*18.+vec2(ridge*max(0.,18.-fold*.056),0.); vec2 p=(cc-place.xy)/place.z;
  vec2 u=p/size; u=abs(mod(u+1.,2.)-1.); vec3 tex=texture(clothT,u).rgb; vec3 low=textureLod(clothT,u,5.5).rgb; float lm=dot(low,vec3(.3333)); vec3 weave=tex/max(low,vec3(.2)); float crease=lm/.871;
  crease=1.+(crease-1.)*mix(1.1,.35,full); crease*=1.-.17*pl.y*(1.-full); crease=1.+(crease-1.)*(1.-.70*still); vec3 N=normalize(vec3(-g*1.55,1.)); float lit=dot(N,sun)/sun.z; lit=1.+shade*(lit>1.?.17*tanh((lit-1.)*2.2):.50*tanh((lit-1.)*1.25)); lit+=max(0.,1.-lit)*still*.55; lit*=1.-.13*dent;
  // 나뭇잎 그림자: 빛이 오는 쪽으로 비껴 떨어지고, 가지는 바람에 흔들린다
  vec2 l=p+fall*sun.xy/sun.z*1.45/place.z; vec2 r=l-root; float d=length(r)/size.y; float sway=(sin(time*.71)*.55+sin(time*1.37+1.3)*.30+noise(vec2(time*.45,2.))*.6-.3)*wind; float an=sway*(.010+.060*d*d)+.012*wind*sin(time*2.3+d*9.); float ca=cos(an),sa=sin(an); r=vec2(r.x*ca-r.y*sa,r.x*sa+r.y*ca);
  r+=vec2(noise(r*.011+time*.55)-.5,noise(r*.011+7.-time*.5)-.5)*wind*17.*smoothstep(.05,.5,d); vec2 q=leafAt(root+r); float a0=texture(leaf0,q).r,a1=texture(leaf1,q).r,a2=texture(leaf2,q).r; float away=clamp(sharp+max(h,-20.)*.0085+haze*1.4,0.,2.); float sh=away<1.?mix(a0,a1,away):mix(a1,a2,away-1.); float inside=step(0.,q.x)*step(q.x,1.)*step(0.,q.y)*step(q.y,1.); sh*=inside*mix(.62,.40,clamp(away*.5,0.,1.))*(1.-.5*haze); float sun1=glass(l,room.y*(1.+1.9*away)),bloom=glass(l,150.); sh*=mix(.10,1.,sun1);
  vec3 col=bright*crease*lit*(1.+(weave-1.)*(.85+.35*(1.-swell))); col*=mix(vec3(1.),ink/max(ink.r,max(ink.g,ink.b)),clamp((1.-lit*crease)*2.,0.,.8)); col*=mix(dim*(1.+.05*swell+.13*still),lamp*(1.+.06*swell)*(1.035-.07*s.y),sun1)*(1.+(.06+.05*swell)*bloom*(1.-.6*sun1)); col=mix(col,col*ink,sh);
  col=mix(col,.86+.135*(1.-exp(-(col-.86)/.135)),step(.86,col));
  // 자락. 주름의 앞뒤를 따라 물결치고, 두 겹으로 접어 박은 단은 빛이 덜 비친다. 그 바깥은 비워 둔다
  if(edge.x>.5){ bool low=edge.x<1.5; vec2 at=low?vec2(c.x,edge.y):vec2(edge.y,c.y); float dz=high(at/view)+(low?(pleat(at).x-.5)*fold*.62:0.); float line=edge.y+dz*edge.z+(low?5.*sin(c.x/fold*.8+.7):7.*sin(c.y/view.y*4.4+time*.42)+4.*sin(c.y/view.y*11.-time*.31)); float dist=low?line-c.y:line-c.x; float hem=1.-smoothstep(edge.w-.7,edge.w+.7,dist),sew=exp(-(dist-edge.w)*(dist-edge.w)/1.1); col*=mix(1.,.80,hem)*(1.-.16*sew)*(1.-.42*exp(-max(dist,0.)/1.8)); col*=smoothstep(-.6,.6,dist); }
  o=vec4(col+(hash(gl_FragCoord.xy+fract(time)*61.)-.5)/255.,1.);
}`;
// 햇살이 든 자리(사진 속 좌표). box는 왼쪽, 오른쪽, 위, 아래
const PANE = {
  ph: { box: [96, 900, 500, 1560], bars: [500, 1016], wide: 13, soft: 15 },
  pc: { box: [560, 1560, 210, 1010], bars: [1050, 600], wide: 13, soft: 15 },
};
const ROOT = { ph: [900, -40], pc: [1640, -60] };
const rise = (v) => { const x = Math.min(1, Math.max(0, v)); return x * x * (3 - 2 * x); };

export const SHADERS = [[VS_FULL, FS, '천']];

export class Cloth {
  constructor(canvas) {
    this.gl = openGL(canvas);
    this.canvas = canvas;
    this.held = []; // 올려 둔 그림
    this.look = {
      swell: 0, wind: 0.3, sharp: 0.15, shade: 1, haze: 0,
      sun: [0.42, -0.34, 0.84], bright: [0.97, 0.975, 0.985], ink: [0.52, 0.55, 0.6], dim: [0.8, 0.82, 0.85], lamp: [1, 1, 1],
      quiet: [180, 100, 9999], poke: [0, 0, 0, 60], edge: [0, 0, 0, 0],
    };
  }

  async build() {
    const [{ p, u }] = await programs(this.gl, SHADERS);
    this.gl.useProgram(p);
    cover(this.gl, p);
    this.u = u;
  }

  async load(base, name) {
    const gl = this.gl;
    const files = [`${name}.webp`, `${name}-leaf0.webp`, `${name}-leaf1.webp`, `${name}-leaf2.webp`];
    const got = await Promise.all(files.map((f) => picture(base + f)));
    this.size = [got[0].width, got[0].height];
    this.name = name;
    got.forEach((bitmap, unit) => {
      const cloth = unit === 0;
      gl.deleteTexture(this.held[unit]);
      this.held[unit] = texture(gl, unit, { min: cloth ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR });
      gl.texImage2D(gl.TEXTURE_2D, 0, cloth ? gl.RGB8 : gl.R8, cloth ? gl.RGB : gl.RED, gl.UNSIGNED_BYTE, bitmap);
      if (cloth) gl.generateMipmap(gl.TEXTURE_2D);
      bitmap.close?.();
    });
  }

  resize(w, h, dpr) {
    fine(this.canvas, w, h, dpr);
    this.lay(w, h);
  }

  /** 그림판 왼쪽 위 귀퉁이에만 k배로 그린다. 고르는 칸의 작은 그림을 뜰 때 쓴다 */
  corner(w, h, k) {
    this.lay(w, h);
    this.port = [0, this.canvas.height - Math.round(h * k), Math.round(w * k), Math.round(h * k)];
  }

  /** 가로 w, 세로 h인 화면에 천을 건다 */
  lay(w, h) {
    this.port = null;
    this.place = drape(w, h, this.size);
    if (this.w === w && this.h === h) return; // 결만 낮출 때는 부푼 천을 그대로 둔다
    const old = this.z && { z: this.z, v: this.v, gx: this.gx, gy: this.gy };
    this.w = w;
    this.h = h;
    this.fold = w > h ? w / 9.5 : w / 3.9;
    this.cell = Math.max(w, h) / 64;
    this.gx = Math.max(20, Math.round(w / this.cell));
    this.gy = Math.max(20, Math.round(h / this.cell));
    const n = this.gx * this.gy;
    this.z = new Float32Array(n);
    this.v = new Float32Array(n);
    if (old) {
      for (let k = 0; k < n; k += 1) {
        const from = Math.floor(Math.floor(k / this.gx) / this.gy * old.gy) * old.gx + Math.floor((k % this.gx) / this.gx * old.gx);
        this.z[k] = old.z[from];
        this.v[k] = old.v[from];
      }
    }
    const gl = this.gl;
    gl.deleteTexture(this.held[4]);
    this.held[4] = texture(gl, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, this.gx, this.gy, 0, gl.RED, gl.FLOAT, this.z);
  }

  /** 그물 한 걸음. swell은 숨의 찬 정도(0~1), gust는 바람의 세기, tips는 손끝 [x, y, 누른 힘, 끄는 x, 끄는 y] */
  step(dt, t, { swell, gust, tips = [] }) {
    const { gx, gy, z, v, cell } = this;
    const n = Math.max(1, Math.ceil(dt / 0.009));
    const h = dt / n;
    const Kx = 5200 / (cell * cell);
    const Ky = 30000 / (cell * cell);
    const damp = 2.7;
    const back = 5.2;
    const big = Math.min(1.5, Math.min(this.w, this.h) / 390);
    const wide = this.w > this.h ? 0.3 : 0.44;
    const rest = (X, Y, T) => {
      const belly = Math.exp(-(((X - 0.53 - 0.07 * Math.sin(T * 0.19)) / wide) ** 2)) * rise(Y / 0.62) * (1 - 0.45 * rise((Y - 0.7) / 0.45));
      return big * ((0.42 + 0.58 * Math.min(1, Y * 1.5)) * (22 * swell - 34) + 150 * swell * belly);
    };
    for (let s = 0; s < n; s += 1) {
      const T = t + s * h;
      for (let j = 0; j < gy; j += 1) {
        for (let i = 0; i < gx; i += 1) {
          const k = j * gx + i;
          const c = z[k];
          const l = z[i ? k - 1 : k];
          const r = z[i < gx - 1 ? k + 1 : k];
          const u = j ? z[k - gx] : c * 0.55;
          const d = z[j < gy - 1 ? k + gx : k];
          const X = i / gx;
          const Y = j / gy;
          // 매달린 천은 위아래로 팽팽해서 물결이 세로로 길게 선다. 바람은 비스듬히 지나가는 넓은 물결로 민다
          const w1 = Math.sin(X * 5.1 * gx / 36 - T * 1.05 + Y * 2.1) * Math.sin(Y * 3.3 + T * 0.62 + 1);
          const w2 = Math.sin(X * 9.7 * gx / 36 + T * 1.63 + Y * 1.2 + 2) * 0.45;
          const want = rest(X, Y, T) + (0.42 + 0.58 * Math.min(1, Y * 1.5)) * gust * 24 * (w1 + w2);
          v[k] += ((l + r - 2 * c) * Kx + (u + d - 2 * c) * Ky + (want - c) * back - v[k] * damp) * h;
        }
      }
      for (const [x, y, p, vx = 0, vy = 0] of tips) {
        if (p <= 0.001) continue;
        const R = 112 * Math.sqrt(big);
        const low = rest(x / this.w, y / this.h, T) * 0.46 - 40 * big;
        const ci = x / this.w * gx;
        const cj = y / this.h * gy;
        const rr = Math.ceil(R * 2.4 / cell);
        for (let j = Math.max(0, Math.floor(cj - rr)); j < Math.min(gy, cj + rr); j += 1) {
          for (let i = Math.max(0, Math.floor(ci - rr)); i < Math.min(gx, ci + rr); i += 1) {
            const dx = (i + 0.5 - ci) * cell;
            const dy = (j + 0.5 - cj) * cell;
            const q = Math.exp(-(dx * dx + dy * dy) / (R * R));
            const k = j * gx + i;
            v[k] += ((low - z[k]) * 26 * q * p + (dx * vx + dy * vy) / R * q * p * 1.6) * h;
            v[k] *= 1 - q * p * h * 2.4;
          }
        }
      }
      for (let k = 0; k < z.length; k += 1) z[k] += v[k] * h;
    }
  }

  render(t) {
    const { gl, u, look: L } = this;
    gl.viewport(...(this.port || [0, 0, this.canvas.width, this.canvas.height]));
    gl.activeTexture(gl.TEXTURE4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.gx, this.gy, gl.RED, gl.FLOAT, this.z);
    ['clothT', 'leaf0', 'leaf1', 'leaf2', 'highT'].forEach((key, i) => gl.uniform1i(u[key], i));
    const pane = PANE[this.name];
    gl.uniform2f(u.size, ...this.size);
    gl.uniform2f(u.view, this.w, this.h);
    gl.uniform2f(u.grid, this.gx, this.gy);
    gl.uniform3f(u.place, ...this.place);
    gl.uniform2f(u.root, ...ROOT[this.name]);
    gl.uniform4f(u.pane, ...pane.box);
    gl.uniform2f(u.bars, ...pane.bars);
    gl.uniform2f(u.room, pane.wide, pane.soft);
    gl.uniform1f(u.time, t % 600);
    gl.uniform1f(u.fold, this.fold);
    for (const key of ['swell', 'wind', 'sharp', 'shade', 'haze']) gl.uniform1f(u[key], L[key]);
    for (const key of ['sun', 'bright', 'ink', 'dim', 'lamp', 'quiet']) gl.uniform3f(u[key], ...L[key]);
    for (const key of ['poke', 'edge']) gl.uniform4f(u[key], ...L[key]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  destroy() { closeGL(this.gl); }
}
