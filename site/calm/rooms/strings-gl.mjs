// 열두 줄. 사진 한 장에서 줄을 하나씩 떼어 내, 손끝에 걸리면 휘고 놓이면 떨리게 그린다.
// 뜯은 줄은 눈에 보이는 그대로 번진다. 줄이 빠르게 지나는 가운데는 옅은 안개처럼 비치고, 되돌아서느라 잠깐 머무는 가장자리는 밝다. 안족과 화면 끝에서는 늘 한 점으로 닫히고, 소리가 잦아드는 만큼 다시 한 줄로 모인다.
// 세 배음이 저마다의 빠르기로 떨려서 번진 자리 안의 밝은 결이 천천히 엇갈린다.
import { VS_FULL, closeGL, cover, fine, linear, openGL, pause, picture, pixels, programs, putLight, texture } from './gl.mjs';

const FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D bgT, stT, meT, liT; uniform vec2 size, view; uniform vec3 place; uniform vec4 line[12]; uniform vec4 body[12]; // body: 반굵기, 안족 x, 밝기, 뜬 높이
uniform vec4 vib[12]; uniform vec4 held[12]; // vib: 오른쪽 떨림, 왼쪽 떨림, 둘째 결, 이번 숨에 쓰는 줄인지(0이면 어둠으로 물러난다) / held: 걸린 x, 휜 폭
uniform vec4 lamp, tip, quiet; uniform vec3 grade; uniform vec2 wind, ends, bare; uniform float light, dim, time, sun; // bare: 마지막 안족의 발이 끝나는 높이와 그림 맨 위 빈 나무의 높이, ends: 화면 양끝의 그림 자리, quiet: 글이 놓이는 자리(아래, 단추 높이, 오른쪽, 어두운 정도)
const float PI=3.14159265;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float ac(float x){ return acos(clamp(x,-1.,1.)); }
// 줄이 한 번 오가는 동안 이 자리에 머무는 시간의 몫. 한 바퀴를 스물넷으로 나누고, 토막마다 줄이 쓸고 간 폭에 고르게 편다. a는 세 배음의 폭, w는 둘째와 셋째 배음이 어긋난 각
float veil(float d,vec3 a,float e,vec2 w){
  float s=0.,c=1.,n=0.,y0=a.x+a.y*cos(w.x)+a.z*cos(w.y),g0=tanh(clamp(1.2025*(y0-d)/e,-6.,6.)); vec2 cw=cos(w),sw=sin(w);
  for(int k=0;k<24;k++){ float t=c*.9659258-n*.2588190; n=n*.9659258+c*.2588190; c=t; float c2=2.*c*c-1.,s2=2.*n*c,c3=c*(4.*c*c-3.),s3=n*(3.-4.*n*n); float y=a.x*c+a.y*(c2*cw.x-s2*sw.x)+a.z*(c3*cw.y-s3*sw.y),g=tanh(clamp(1.2025*(y-d)/e,-6.,6.)),dy=(y-y0)/e; s+=abs(dy)>.03?.8862*(g-g0)/dy:exp(-(y-d)*(y-d)/(e*e)); y0=y; g0=g; }
  return s/24.;
}
void main(){
  vec2 c=vec2(uv.x,1.-uv.y)*view, p=(c-place.xy)/place.z; float px=1./place.z; vec2 q=p; q.x=clamp(q.x,1.,size.x-1.);
  // 그을린 오동나무. 결은 제자리에 두고 그 위에 떨어진 빛만 옮겨서 가지 그림자가 바람에 흔들린다. 그림 밖은 같은 나무가 어둠으로 이어진다. 아래로는 뒤집지 않고 맨 위의 빈 나무결을 이어 붙인다. 뒤집으면 안족이 거꾸로 비친다
  vec2 w=vec2(p.x<0.?-p.x:p.x>size.x?2.*size.x-p.x:p.x,min(abs(p.y),size.y))/size; vec2 blow=wind*(.62+.38*sin(p.yx*vec2(.0047,.0071)+time*vec2(.53,.41)));
  vec3 l0=texture(liT,w).rgb,l1=texture(liT,w+blow/size).rgb; vec3 wood=texture(bgT,w).rgb/(l0+.0015); float more=smoothstep(bare.x,size.y-4.,p.y); if(more>0.){ vec2 v=vec2(w.x,(bare.y-abs(mod(p.y-bare.x,2.*bare.y)-bare.y)+2.)/size.y); wood=mix(wood,texture(bgT,v).rgb/(texture(liT,v).rgb+.0015),more); } vec3 col=wood*(l1+.0015); float day=smoothstep(.012,.13,dot(l1,vec3(.2126,.7152,.0722)));
  col*=smoothstep(-300.,-10.,p.y)*(1.-smoothstep(size.y-40.,size.y+260.,p.y));
  float X=q.x/size.x; vec2 l=(p-lamp.xy)/vec2(lamp.z*1.9,lamp.z*.60); float near=lamp.w*exp(-dot(l,l)); vec2 f=(p-tip.xy)/vec2(tip.z*1.5,tip.z); float touch=tip.w*exp(-dot(f,f)); float il=dim+near+touch*.8;
  col=mix(col,dot(col,vec3(.2126,.7152,.0722))*vec3(.98,.99,1.04),.36);                       // 그을린 재 빛깔. 갈색으로 돌지 않게 한다
  col*=(dim*3.1+near*1.25+touch*.75)*(1.+sun*day); vec3 S=vec3(0.); float shade=1.;
  for(int i=0;i<12;i++){
    vec4 L=line[i]; float y=((L.x*X+L.y)*X+L.z)*X+L.w, dy=p.y-y, h=body[i].x, bx=body[i].y; float A; vec3 a; float far=ends.y, back=ends.x;
    // 떨림은 안족과 화면 끝에서 닫히는 길쭉한 잎 모양이다
    if(q.x>bx){ float u=clamp((q.x-bx)/(far-bx),0.,1.); float z=max(vib[i].z,vib[i].x*.26); a=vec3(vib[i].x*sin(PI*u),z*sin(2.*PI*u),z*.62*sin(3.*PI*u)); A=abs(a.x)+abs(a.y)*.8+abs(a.z)*.7; } else { float u=clamp((bx-q.x)/(bx-back),0.,1.); A=vib[i].y*sin(PI*u); a=vec3(A,0.,0.); }
    float off=0.; if(held[i].y!=0.){ float hx=held[i].x; float x0=hx>bx?bx:back, x1=hx>bx?far:bx; if(q.x>x0&&q.x<x1) off=held[i].y*(q.x<hx?(q.x-x0)/max(1.,hx-x0):(x1-q.x)/max(1.,x1-hx)); }
    float d=dy-off, r=abs(d); if(r>A*1.6+h*8.+8.+body[i].w) continue;
    // 줄이 나무에 떨군 그림자. 떨리는 동안에는 넓고 옅어진다
    float sw=h*1.15+1.6+A*.45, sd=(d-body[i].w)/sw; shade*=1.-.62*(h*1.15+1.6)/sw*exp(-sd*sd)*mix(.35,1.,vib[i].w);
    float row=(float(i)+.5)*32.; vec2 T=vec2(size.x,384.);
    vec3 still=r<15.?texture(stT,vec2(q.x,row+d)/T).rgb:vec3(0.);
    vec3 mean=texture(meT,vec2(X,(float(i)+.5)/12.)).rgb;
    float k=smoothstep(.5,1.8,A); vec3 blur=vec3(0.); if(k>0.){ float t=float(i)*1.7+time*(.9+.07*float(i)); blur=mean*pow(max(0.,veil(d,a,max(h*.40,.60*px),vec2(t,1.3+t*1.61))),.80)*1.5; } vec3 s=mix(still,blur,k);
    S+=s*((il*.90+.18+near*.55)*mix(.14,1.,vib[i].w)+body[i].z*1.45);
  }
  col*=shade; float top=(1.-smoothstep(quiet.x*.80,quiet.x*1.55,c.y))*(1.-smoothstep(quiet.z*.82,quiet.z*1.35,c.x)),low=smoothstep(view.y-quiet.y*1.7,view.y-quiet.y*.7,c.y); col*=mix(1.,quiet.w,max(top,low));
  col+=S; col*=grade*light; vec3 hi=max(col-.66,0.); col=min(col,.66)+hi/(1.+hi*1.9);
  vec3 e=mix(col*12.92,1.055*pow(max(col,1e-5),vec3(1./2.4))-.055,step(.0031308,col)); o=vec4(e+(hash(gl_FragCoord.xy+fract(time)*61.)-.5)/235.*smoothstep(0.,.02,e.b),1.);
}`;
const LINES = 12;
const ROW = 32; // 줄만 떼어 둔 그림에서 한 줄이 차지하는 높이
const MEAN = 48;

export const SHADERS = [[VS_FULL, FS, '줄']];

export class Strings {
  constructor(canvas) {
    this.gl = openGL(canvas);
    this.canvas = canvas;
    this.held = [];
    this.flat = new Float32Array(LINES * 4);
    this.vib = new Float32Array(LINES * 4);
    this.hold = new Float32Array(LINES * 4);
    this.body = new Float32Array(LINES * 4);
    this.look = { lamp: [400, 900, 260, 1], tip: [0, 0, 90, 0], grade: [1, 1, 1], light: 1, dim: 0.3, wind: [0, 0], sun: 0, quiet: [180, 100, 9999, 0.5] };
  }

  async build() {
    const [{ p, u }] = await programs(this.gl, SHADERS);
    this.gl.useProgram(p);
    cover(this.gl, p);
    this.u = u;
  }

  async load(base, name) {
    const gl = this.gl;
    const first = !this.name;
    const [all, wood, line, light] = await Promise.all([
      this.all || fetch(`${base}lines.json`).then((res) => { if (!res.ok) throw new Error(`줄의 자리를 받지 못했습니다(${res.status})`); return res.json(); }),
      ...['', '-s', '-l'].map((k) => picture(`${base}${name}${k}.webp`)),
    ]);
    this.all = all;
    const d = all[name];
    const put = (unit, bitmap) => {
      const image = pixels(bitmap);
      bitmap.close?.();
      gl.deleteTexture(this.held[unit]);
      this.held[unit] = texture(gl, unit);
      putLight(gl, image);
      return image;
    };
    // 처음 열 때는 한 장씩 틈을 두고 올린다. 창을 돌린 때는 옛 그림과 섞여 보이지 않게 한꺼번에 올린다
    put(0, wood);
    if (first) await pause();
    const image = put(1, line);
    if (first) await pause();
    this.average(image, d);
    put(3, light);
    this.name = name;
    this.d = d;
    this.size = d.size;
    d.lines.forEach((l, i) => this.flat.set(l, i * 4));
    d.half.forEach((h, i) => {
      this.body[i * 4] = h;
      this.body[i * 4 + 1] = d.bridge[i];
      this.body[i * 4 + 3] = h * 1.5 + 5;
    });
  }

  /** 떨리는 폭에 쓸 줄의 고른 빛깔. 실의 꼬임이 세로 줄무늬로 보이지 않게 옆으로 넓게 섞어 둔다 */
  average({ data, width }, d) {
    const gl = this.gl;
    const o = new Float32Array(MEAN * LINES * 4);
    for (let i = 0; i < LINES; i += 1) {
      const reach = Math.max(1, Math.round(d.half[i] * 0.6));
      for (let k = 0; k < MEAN; k += 1) {
        const c = (k + 0.5) / MEAN * width;
        const sum = [0, 0, 0];
        let n = 0;
        for (let x = Math.max(0, Math.round(c - 36)); x < Math.min(width, c + 36); x += 2) {
          for (let r = -reach; r < reach; r += 1) {
            const at = ((i * ROW + ROW / 2 + r) * width + x) * 4;
            for (const e of [0, 1, 2]) sum[e] += linear(data[at + e]);
            n += 1;
          }
        }
        const to = (i * MEAN + k) * 4;
        for (const e of [0, 1, 2]) o[to + e] = sum[e] / n;
        o[to + 3] = 1;
      }
    }
    gl.deleteTexture(this.held[2]);
    this.held[2] = texture(gl, 2);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, MEAN, LINES, 0, gl.RGBA, gl.FLOAT, o);
  }

  /** 줄 i가 x에서 지나는 높이(그림 픽셀) */
  y(i, x) {
    const [a, b, c, e] = this.d.lines[i];
    const X = Math.min(1, Math.max(0, x / this.d.size[0]));
    return ((a * X + b) * X + c) * X + e;
  }

  resize(w, h, dpr) {
    this.w = w;
    this.h = h;
    fine(this.canvas, w, h, dpr);
  }

  // 그림을 화면에 놓는 자리와 크기. at은 화면에서 그림으로, to는 그림에서 화면으로 옮긴다
  put(x, y, s) { this.place = [x, y, s]; }
  at(x, y) { const [a, b, s] = this.place; return [(x - a) / s, (y - b) / s]; }
  to(x, y) { const [a, b, s] = this.place; return [x * s + a, y * s + b]; }

  render(time) {
    const { gl, u, look: L } = this;
    const [x, , k] = this.place;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    ['bgT', 'stT', 'meT', 'liT'].forEach((key, i) => gl.uniform1i(u[key], i));
    gl.uniform2f(u.size, ...this.size);
    gl.uniform2f(u.bare, ...this.d.bare);
    gl.uniform2f(u.view, this.w, this.h);
    gl.uniform3f(u.place, ...this.place);
    gl.uniform2f(u.ends, (-x - this.w * 0.05) / k, (this.w * 1.03 - x) / k);
    gl.uniform4fv(u.line, this.flat);
    gl.uniform4fv(u.body, this.body);
    gl.uniform4fv(u.vib, this.vib);
    gl.uniform4fv(u.held, this.hold);
    for (const key of ['lamp', 'tip', 'quiet']) gl.uniform4f(u[key], ...L[key]);
    for (const key of ['light', 'dim', 'sun']) gl.uniform1f(u[key], L[key]);
    gl.uniform3f(u.grade, ...L.grade);
    gl.uniform2f(u.wind, ...L.wind);
    gl.uniform1f(u.time, time % 60);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  destroy() { closeGL(this.gl); }
}
