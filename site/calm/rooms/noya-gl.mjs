// 자는 노야. 사진 한 장에서 뽑은 입체(면의 방향, 깊이, 부위)를 써서 등이 숨 쉬고, 귀가 움찔하고,
// 손끝이 지나간 자리의 털이 빗기고, 눌린 자리에 그늘이 진다. 잔결은 블렌더에서 구운 올 그림, 빗긴 털은 한 올씩 심은 그림이다.
import { VS_FULL, closeGL, fine, openGL, pause, picture, pixels, programs, putLight, texture } from './gl.mjs';

const PILES = 16, PILE_PX = 256;
// 그림마다 다른 자리(그림 픽셀). center는 몸이 바닥에 닿은 곳, hand는 보이지 않는 손이 오가는 길, brow는 두 귀 사이의 이마다
export const PLATES = {
  ph: { size: [852, 1846], center: [700, 1560], ridge: 680, floor: 1672, left: 4, earL: [120, 1230], earR: [415, 1075], hand: [[688, 1420], [668, 1112], [606, 792]], brow: [285, 1215], finger: 23 },
  pc: { size: [1586, 992], center: [1240, 860], ridge: 187, floor: 958, left: 462, earL: [610, 600], earR: [870, 485], hand: [[1236, 764], [1196, 530], [1130, 296]], brow: [752, 622], finger: 22 },
};

// 손끝이 지나간 길을 눌러 담는다. 가장자리는 살이 닿는 힘처럼 고르지 않다
const VS_STAMP = `#version 300 es
in vec2 a; in vec4 seg; in vec4 prm; uniform vec2 size; out vec2 q; flat out vec4 sg; flat out vec4 pr;
void main(){
  vec2 d=seg.zw-seg.xy; float L=length(d); vec2 u=L>1e-4?d/L:vec2(1.,0.); vec2 n=vec2(-u.y,u.x); float R=prm.x*1.25;
  vec2 c=mix(seg.xy-u*R,seg.zw+u*R,a.x*.5+.5)+n*R*a.y; q=c; sg=seg; pr=prm; gl_Position=vec4(c/size*2.-1.,0.,1.);
}`;
const FS_STAMP = `#version 300 es
precision highp float; in vec2 q; flat in vec4 sg; flat in vec4 pr; out vec4 o; uniform sampler2D whoT;
float h1(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*13.7); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
void main(){
  if(abs(texelFetch(whoT,ivec2(q*.5),0).r*4.25-pr.w)>.5) discard;                      // 손끝이 닿은 부위에만 눕는다
  vec2 d=sg.zw-sg.xy; float L2=dot(d,d); float t=L2>1e-4?clamp(dot(q-sg.xy,d)/L2,0.,1.):0.;
  vec2 off=q-(sg.xy+d*t); vec2 dir=L2>1e-4?normalize(d):vec2(0.); float across=dot(off,vec2(-dir.y,dir.x))/pr.x;
  float streak=ns(vec2(across*6.5+pr.z,dot(q,dir)*.012+pr.z*3.1));                       // 결을 따라 이어지는 줄무늬
  float mine=step(50.,pr.z);
  float r=length(off)/(pr.x*(.92+.10*(streak-.5)+mix(.12*(ns(q*.05)-.5),.26*(ns(q*.034)-.5)+.22*(ns(q*.12+7.)-.5),mine)));
  if(r>1.) discard; float f=1.-r*r; float w=f*f*(3.-2.*f)*pr.y*mix(.80+.36*streak,.62+.62*streak,mine);
  float L=sqrt(L2),hits=(2.*pr.x*sqrt(max(.04,1.-r*r))+L)/max(L,.01); w=1.-pow(1.-min(.985,w),1.6/max(hits,1.6));
  o=vec4(normalize(dir+off/pr.x*mix(.16,.42,mine)),mine,w);
}`;
const FS_FADE = `#version 300 es
precision highp float; out vec4 o; void main(){ o=vec4(0.); }`;

const FS_LOOK = `#version 300 es
precision highp float; precision highp sampler2DArray;
in vec2 uv; out vec4 o;
uniform sampler2D plateT, moveT, partT, faceT, stateT, whoT; uniform sampler2DArray pileT;
uniform vec2 size, view; uniform vec3 place; uniform vec4 center; uniform float breath, follow, time, tile, grain;
uniform vec2 headMove, tipMove, sway, lean, drag; uniform vec4 earL, earR; uniform vec4 press[2]; uniform vec4 lamp[2]; uniform vec3 grade, lampTint; uniform vec4 key; // 빛: 온 쪽 x, y, 높이, 숨 따라 차오르는 몫
uniform float light, sheen;
const float PI=3.14159265;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 shift(vec2 p){
  vec2 u=clamp(p/size,.001,.999); vec3 m=texture(moveT,u).rgb; vec2 e=texture(partT,u).rg;
  vec2 d=m.r*breath*(p-center.xy)*center.zw+m.g*(follow*headMove+lean)+m.b*tipMove;
  vec2 a=p-earL.xy; d+=e.r*vec2(a.x*earL.z-a.y*earL.w,a.x*earL.w+a.y*earL.z);
  vec2 b=p-earR.xy; d+=e.g*vec2(b.x*earR.z-b.y*earR.w,b.x*earR.w+b.y*earR.z); return d;
}
vec2 fibre(vec2 nap,vec2 p){
  float a=atan(-nap.y,nap.x)/(2.*PI)*float(${PILES}); a=mod(a+float(${PILES}),float(${PILES})); float k=floor(a),f=a-k; vec2 t=p*tile;
  vec2 A=texture(pileT,vec3(t,k)).rg,B=texture(pileT,vec3(t,mod(k+1.,float(${PILES})))).rg; return mix(A*A,B*B,vec2(smoothstep(0.,1.,f),smoothstep(.22,.78,f)))*vec2(3.2,2.9);
}
float strand(vec2 nap,vec2 p){ return fibre(nap,p).r; }
// 사진에 든 빛과 같은 쪽에서 오는 빛의 세기
float glow(vec3 N,vec3 L){ float d=dot(N,L); return .16+.95*smoothstep(-.40,.95,d)+.85*pow(1.-clamp(N.z,0.,1.),2.4)*smoothstep(-.25,.6,d); }
void main(){
  vec2 c=vec2(uv.x,1.-uv.y)*view; vec2 q=(c-place.xy)/place.z;
  float near=texture(faceT,clamp(q/size,.001,.999)).b; q+=sway*(near-.55);
  vec2 q0=q; for(int i=0;i<2;i++){ vec2 d=q-press[i].xy; q+=d*press[i].w*.17*exp(-dot(d,d)/(press[i].z*press[i].z)*.8); }
  { vec2 d=q0-press[0].xy; q-=drag*exp(-dot(d,d)/(press[0].z*press[0].z)*.42); }
  vec2 p=q; for(int i=0;i<4;i++) p=q-shift(p);
  if(p.x<0.||p.y<0.||p.y>size.y){ o=vec4(0.,0.,0.,1.); return; } p.x=min(p.x,size.x-1.);
  vec2 u=p/size; vec3 pt=texture(partT,u).rgb; float M=smoothstep(.25,.85,pt.b); if(M<=0.&&texture(plateT,u).b<=.00002){ o=vec4(0.,0.,0.,1.); return; } vec3 F=texture(faceT,u).rgb; vec2 nx=(F.rg*2.-1.)*vec2(1.,-1.);
  vec3 N0=normalize(vec3(nx,sqrt(max(.03,1.-dot(nx,nx))))); vec2 g=vec2(0.); float ao=1.;
  for(int i=0;i<2;i++){ float R=press[i].z; vec2 d=(q0-press[i].xy)/R; float r2=dot(d,d); g+=press[i].w*(1.9*exp(-r2*1.5)-.16*exp(-r2*.40))*d; ao*=1.-.42*clamp(press[i].w,0.,1.)*exp(-r2*1.7); }
  vec3 N=normalize(vec3(N0.xy/N0.z-g,1.)); vec3 L=normalize(key.xyz);
  vec3 col=texture(plateT,u).rgb; vec3 low=.25*(textureLod(plateT,(p+vec2(5.,2.))/size,2.7)+textureLod(plateT,(p+vec2(-2.,5.))/size,2.7)+textureLod(plateT,(p+vec2(-5.,-2.))/size,2.7)+textureLod(plateT,(p+vec2(2.,-5.))/size,2.7)).rgb; vec3 wh=texture(whoT,u).rgb; float cream=wh.g,face=1.-min(1.,abs(wh.r*4.25-2.)*2.),rim=smoothstep(0.,.9,wh.b); vec3 tex=clamp(col/max(low,vec3(.0008)),0.,1.8);
  // 누운 결: 사진의 잔결을 쓴 방향으로 빗어 늘이고, 결이 갈라지는 자리에만 옅은 가르마를 둔다
  vec2 fr=normalize(vec2(.35,1.)+.4*vec2(sin(p.x*.043+p.y*.021),sin(p.y*.037-p.x*.029))); float id=strand(fr,p);
  vec4 s=texture(stateT,(p+vec2(id-1.,strand(vec2(1.,0.),p*1.3)-1.)*3.2)/size);
  // 얼굴은 털이 짧다. 자국을 넓고 부드럽게 펴고, 눈매와 콧등의 결은 그대로 둔 채 빛만 따라오게 한다. 부위가 만나는 가장자리(rim)에서는 어디든 자국이 잦아든다
  if(face>.01){ vec2 sum=vec2(0.); float n=0.; for(int i=0;i<12;i++){ float a=float(i)*2.39996+id*1.7,r=sqrt((float(i)+.5)/12.)*38.; vec2 w=p+vec2(cos(a),sin(a))*r; float k=step(abs(texelFetch(whoT,ivec2(w*.5),0).r*4.25-2.),.5)*exp(-r*r/1300.); sum+=k*texture(stateT,w/size).xy; n+=k; } s.xy=mix(s.xy,sum/max(n,1e-3),face); }
  float raw=length(s.xy),len=min(1.,raw)*M*rim; vec2 nap=s.xy/max(raw,1e-3);
  // 손님의 손이 낸 길(own)은 얕게 꺼져서 빛을 받는 비탈과 등진 비탈이 갈린다
  float own=clamp(s.z/max(raw,.08),0.,1.)*M*rim*(1.-face); vec2 e2=vec2(6.,0.)/size; vec4 a1=texture(stateT,p/size+e2.xy),a0=texture(stateT,p/size-e2.xy),b1=texture(stateT,p/size+e2.yx*size.x/size.y),b0=texture(stateT,p/size-e2.yx*size.x/size.y);
  vec2 slope=vec2(a1.z*length(a1.xy)-a0.z*length(a0.xy),b1.z*length(b1.xy)-b0.z*length(b0.xy))*M*rim*(1.-face);
  float seen=mix(1.,smoothstep(.0040,.0220,dot(low,vec3(.2126,.7152,.0722))),step(abs(wh.r*4.25-3.),.5));
  col*=mix(1.,.55+.45*id,grain*M*(1.-len));
  // 손이 지나간 자리는 사진의 털 대신 쓴 쪽으로 빗긴 털로 바뀐다
  vec2 fb=fibre(nap,p); float hair=min(fb.g,2.3),st=mix(1.,mix(fb.r,hair,.85),mix(.36,.50,own)); float tuft=mix(.40,mix(.60,.24,cream),own); vec3 rr=vec3(1.-tuft+tuft*hair); col=mix(col,low*rr,len*mix(.80,.62,cream)*(1.-.82*face));
  vec2 e1=vec2(2.4,0.)/size; float part=(texture(stateT,p/size+e1.xy).x-texture(stateT,p/size-e1.xy).x)+(texture(stateT,p/size+e1.yx*size.x/size.y).y-texture(stateT,p/size-e1.yx*size.x/size.y).y);
  col*=1.-clamp(part*M,-.03,.13)*(.55+.45*st)*rim*(1.-face);
  float to=dot(nap,normalize(key.xy)); float lit=smoothstep(-.35,.75,dot(N0,normalize(key.xyz)));
  float gain=to>0.?1.+len*to*mix(mix(.85,1.42,own),.22,cream)*(.50+.85*st)*mix(.10+.90*lit,.34+.80*lit,own):exp(len*to*mix(mix(.62,.70,own),.20,cream)*(1.15-.30*st)); col*=gain;
  { vec3 G=normalize(vec3(N0.xy/N0.z+slope*2.2,1.)); float edge=clamp(glow(G,L)/glow(N0,L),.45,2.0); col*=mix(1.,edge,1.-cream*.6); col+=vec3(.0120,.0107,.0255)*max(edge-1.,0.)*(1.-cream)*st*seen; }
  // 내려 쓴 길에는 비단 같은 옅은 윤이 남는다
  col+=vec3(.0180,.0160,.0384)*own*len*max(-to,0.)*(.25+.75*hair)*(.35+.65*lit)*(1.-cream)*seen;
  col+=vec3(.0400,.0357,.0854)*len*max(to,0.)*st*st*lit*lit*(1.-cream)*sheen*seen;
  // 눌린 자리의 그늘과 숨 따라 차오르는 빛
  col*=glow(N,L)/glow(N0,L)*ao; float up=smoothstep(-.1,.9,dot(N0,L)); col*=1.+key.w*breath*(.35+.95*up)*mix(1.,.35,cream);
  // 손을 따라다니는 빛
  vec3 alb=mix(low/max(dot(low,vec3(.2126,.7152,.0722)),.0015)*vec3(.016),low*.62,cream); alb=mix(alb,vec3(.0257,.0229,.0547),.62*(1.-cream))*seen*smoothstep(.0006,.0050,dot(low,vec3(.2126,.7152,.0722))); vec3 add=vec3(0.);
  for(int i=0;i<2;i++){ vec3 P=vec3(lamp[i].xy-q0,lamp[i].z); float p2=dot(P,P); vec3 Lp=P/sqrt(p2); float d=dot(N,Lp); float at=lamp[i].z*lamp[i].z/p2; at*=at; add+=lamp[i].w*at*(smoothstep(-.15,.95,d)*.8+1.5*pow(1.-clamp(N.z,0.,1.),2.)*smoothstep(-.1,.7,d)); }
  col+=alb*add*mix(lampTint,vec3(dot(lampTint,vec3(.3333))),.8*cream)*M*mix(tex*(.6+.4*id),vec3(.10+.95*st*st)*mix(vec3(1.),clamp(rr,0.,1.6),.6),len)*mix(1.,gain,.6);
  col*=mix(grade,vec3(dot(grade,vec3(.3333))),.62*cream)*light*smoothstep(0.,3.,p.x);                          // 크림색 털에는 빛깔을 덜 입힌다
  // 밝은 쪽만 부드럽게 눕힌다
  vec3 hi=max(col-.62,0.); col=min(col,.62)+hi/(1.+hi*2.4);
  vec3 e=mix(col*12.92,1.055*pow(max(col,1e-5),vec3(1./2.4))-.055,step(.0031308,col));
  o=vec4(e+(hash(gl_FragCoord.xy+fract(time)*61.)-.5)/210.*smoothstep(0.,.02,e.b),1.);
}`;

const STATE = 0.75; // 쓰다듬은 자국을 적어 두는 그림의 크기(사진에 견준 몫)

export const SHADERS = [[VS_STAMP, FS_STAMP, '자국'], [VS_FULL, FS_FADE, '되살기'], [VS_FULL, FS_LOOK, '모습']];

export class Noya {
  constructor(canvas) {
    const gl = this.gl = openGL(canvas);
    this.canvas = canvas;
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('자국을 적어 둘 수 없는 기기입니다');
    gl.getExtension('EXT_float_blend');
    this.held = [];
    this.queue = [];
    this.age = 0;
    this.tau = 50;
    // press와 lamp의 자리는 그림 픽셀, 귀의 각은 라디안이다
    this.look = {
      breath: 0, follow: 0, lean: [0, 0], earL: 0, earR: 0, tip: [0, 0], sway: [0, 0], drag: [0, 0],
      press: [[0, 0, 60, 0], [0, 0, 60, 0]], lamp: [[0, 0, 150, 0], [0, 0, 150, 0]],
      grade: [1, 1, 1], tint: [1, 1, 1], key: [-0.55, -0.7, 0.3, 0.42], light: 1, swell: [0.016, 0.058], grain: 0.08, sheen: 0.6,
    };
  }

  async build() {
    const { gl } = this;
    [this.stampP, this.fadeP, this.lookP] = await programs(gl, SHADERS);
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.full = gl.createVertexArray();
    gl.bindVertexArray(this.full);
    for (const { p } of [this.lookP, this.fadeP]) {
      const a = gl.getAttribLocation(p, 'a');
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    }
    this.inst = gl.createBuffer();
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const loc = (n) => gl.getAttribLocation(this.stampP.p, n);
    gl.enableVertexAttribArray(loc('a'));
    gl.vertexAttribPointer(loc('a'), 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
    for (const [n, offset] of [['seg', 0], ['prm', 16]]) {
      gl.enableVertexAttribArray(loc(n));
      gl.vertexAttribPointer(loc(n), 4, gl.FLOAT, false, 32, offset);
      gl.vertexAttribDivisor(loc(n), 1);
    }
    gl.bindVertexArray(null);
  }

  tex(unit, options) {
    const gl = this.gl;
    gl.deleteTexture(this.held[unit]);
    this.held[unit] = texture(gl, unit, options);
    return this.held[unit];
  }

  async load(base, name) {
    const gl = this.gl;
    // 처음 열 때는 한 장씩 틈을 두고 올린다. 창을 돌린 때는 옛 그림과 섞여 보이지 않게 한꺼번에 올린다
    const rest = this.name ? () => null : pause;
    const files = ['', '-move', '-part', '-face', '-who'].map((k) => `${name}${k}.webp`);
    const [plate, move, part, face, who, pile, comb] = await Promise.all([...files, ...(this.piled ? [] : ['pile.webp', 'comb.webp'])].map((f) => picture(base + f)));
    this.name = name;
    this.plate = PLATES[name];
    this.tex(0, { min: gl.LINEAR_MIPMAP_LINEAR });
    putLight(gl, pixels(plate));
    gl.generateMipmap(gl.TEXTURE_2D);
    await rest();
    for (const [unit, bitmap] of [[1, move], [2, part], [3, face], [6, who]]) {
      this.tex(unit);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    }
    await rest();
    this.moveMap = pixels(move);
    this.partMap = pixels(part);
    this.whoMap = pixels(who);
    await rest();
    if (pile) this.plant(pixels(pile), pixels(comb));
    for (const bitmap of [plate, move, part, face, who, pile, comb]) bitmap?.close?.();
    await rest();

    this.stateSize = this.plate.size.map((v) => Math.round(v * STATE));
    const state = this.tex(4);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, ...this.stateSize);
    this.fbo ||= gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, state, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('자국을 적을 자리를 만들지 못했습니다');
    this.smooth();
  }

  /** 열여섯 방향으로 심은 털. 한 장에 네 칸씩 네 줄로 놓인 그림을 층층이 쌓는다 */
  plant(pile, comb) {
    const gl = this.gl;
    this.tex(5, { target: gl.TEXTURE_2D_ARRAY, min: gl.LINEAR_MIPMAP_LINEAR, wrap: gl.REPEAT });
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(PILE_PX) + 1, gl.RG8, PILE_PX, PILE_PX, PILES);
    const both = new Uint8Array(PILE_PX * PILE_PX * 2);
    for (let k = 0; k < PILES; k += 1) {
      const left = (k % 4) * PILE_PX;
      const top = Math.floor(k / 4) * PILE_PX;
      for (let y = 0; y < PILE_PX; y += 1) {
        for (let x = 0; x < PILE_PX; x += 1) {
          const to = (y * PILE_PX + x) * 2;
          both[to] = pile.data[((top + y) * pile.width + left + x) * 4];
          both[to + 1] = comb.data[((top + y) * comb.width + left + x) * 4];
        }
      }
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, k, PILE_PX, PILE_PX, 1, gl.RG, gl.UNSIGNED_BYTE, both);
    }
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    this.piled = true;
  }

  /** 쓰다듬은 자국을 모두 지운다 */
  smooth() {
    const gl = this.gl;
    this.queue.length = 0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, ...this.stateSize);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  resize(w, h, dpr) {
    [this.w, this.h, this.port] = [w, h, null];
    fine(this.canvas, w, h, dpr);
  }

  /** 그림판 왼쪽 위 귀퉁이에만 k배로 그린다. 고르는 칸의 작은 그림을 뜰 때 쓴다 */
  corner(w, h, k) { [this.w, this.h, this.port] = [w, h, [0, this.canvas.height - Math.round(h * k), Math.round(w * k), Math.round(h * k)]]; }

  // 그림을 화면에 놓는 자리와 크기. at은 화면에서 그림으로, to는 그림에서 화면으로 옮긴다
  put(x, y, s) { this.place = [x, y, s]; }
  at(x, y) { const [a, b, s] = this.place; return [(x - a) / s, (y - b) / s]; }
  to(x, y) { const [a, b, s] = this.place; return [x * s + a, y * s + b]; }

  /** 지도의 한 점 읽기(0~1) */
  read(map, px, py) {
    const [w, h] = this.plate.size;
    const x = Math.max(0, Math.min(map.width - 1, Math.round(px / w * map.width)));
    const y = Math.max(0, Math.min(map.height - 1, Math.round(py / h * map.height)));
    const i = (y * map.width + x) * 4;
    return [map.data[i] / 255, map.data[i + 1] / 255, map.data[i + 2] / 255];
  }

  /** 숨 쉬며 옮겨 간 자리에서 원래 결의 자리를 찾는다(셰이더의 shift와 같은 셈) */
  rest(qx, qy) {
    const [cx, cy] = this.plate.center;
    const { breath, follow, lean, swell: [sx, sy] } = this.look;
    let x = qx;
    let y = qy;
    for (let i = 0; i < 3; i += 1) {
      const [m, h] = this.read(this.moveMap, x, y);
      x = qx - m * breath * (x - cx) * sx + h * (follow * 3 - lean[0]);
      y = qy - m * breath * (y - cy) * sy + h * (follow * 11 - lean[1]);
    }
    return [x, y];
  }

  /** 이 자리에 무엇이 있는지: 몸과 그 부위, 두 귀 */
  what(px, py) {
    const [w, h] = this.plate.size;
    if (px < 0 || py < 0 || px >= w || py >= h) return { body: false };
    const [l, r, b] = this.read(this.partMap, px, py);
    return { body: b > 0.5, who: Math.round(this.read(this.whoMap, px, py)[0] * 4.25), earL: l > 0.35, earR: r > 0.35 };
  }

  stroke(x0, y0, x1, y1, radius, { strength = 1, seed = 0, who = 1 } = {}) { this.queue.push(x0, y0, x1, y1, radius, strength, seed, who); }

  settle(dt, tau) { this.age += dt; this.tau = tau; }

  render(time) {
    const { gl, look: L, plate: P } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, ...this.stateSize);
    gl.enable(gl.BLEND);
    if (this.age > 0.2) {
      gl.useProgram(this.fadeP.p);
      gl.blendColor(0, 0, 0, Math.exp(-this.age / this.tau));
      gl.blendFunc(gl.ZERO, gl.CONSTANT_ALPHA);
      gl.bindVertexArray(this.full);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      this.age = 0;
    }
    if (this.queue.length) {
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      gl.useProgram(this.stampP.p);
      gl.uniform2f(this.stampP.u.size, ...P.size);
      gl.uniform1i(this.stampP.u.whoT, 6);
      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.queue), gl.DYNAMIC_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.queue.length / 8);
      this.queue.length = 0;
    }
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(...(this.port || [0, 0, this.canvas.width, this.canvas.height]));
    const { p, u } = this.lookP;
    const ear = (a) => [Math.cos(a) - 1, Math.sin(a)];
    gl.useProgram(p);
    gl.bindVertexArray(this.full);
    ['plateT', 'moveT', 'partT', 'faceT', 'stateT', 'pileT', 'whoT'].forEach((key, i) => gl.uniform1i(u[key], i));
    gl.uniform2f(u.size, ...P.size);
    gl.uniform2f(u.view, this.w, this.h);
    gl.uniform3f(u.place, ...this.place);
    gl.uniform4f(u.center, ...P.center, ...L.swell);
    gl.uniform2f(u.headMove, -3, -11);
    gl.uniform2f(u.tipMove, ...L.tip);
    gl.uniform4f(u.earL, ...P.earL, ...ear(L.earL));
    gl.uniform4f(u.earR, ...P.earR, ...ear(L.earR));
    gl.uniform4fv(u.press, L.press.flat());
    gl.uniform4fv(u.lamp, L.lamp.flat());
    gl.uniform3f(u.grade, ...L.grade);
    gl.uniform3f(u.lampTint, ...L.tint);
    gl.uniform4f(u.key, ...L.key);
    gl.uniform1f(u.time, time);
    gl.uniform1f(u.tile, 1 / 250);
    for (const key of ['lean', 'sway', 'drag']) gl.uniform2f(u[key], ...L[key]);
    for (const key of ['breath', 'follow', 'grain', 'light', 'sheen']) gl.uniform1f(u[key], L[key]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  destroy() { closeGL(this.gl); }
}
