// 열두 줄. 사진 한 장에서 줄을 하나씩 떼어 내, 손끝에 걸리면 휘고 놓이면 떨리게 그린다.
// 뜯은 줄은 눈에 보이는 그대로 번진다. 줄이 빠르게 지나는 가운데는 옅은 안개처럼 비치고, 되돌아서느라 잠깐 머무는 가장자리는 밝다. 안족과 화면 끝에서는 늘 한 점으로 닫히고, 소리가 잦아드는 만큼 다시 한 줄로 모인다.
// 세 배음이 저마다의 빠르기로 떨려서 번진 자리 안의 밝은 결이 천천히 엇갈린다.
const VS = `#version 300 es
in vec2 a; out vec2 uv; void main(){ uv=a*.5+.5; gl_Position=vec4(a,0.,1.); }`;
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
const half = (v) => { if (v < 6.1e-5) return Math.round(v / 5.960464e-8); const e = Math.floor(Math.log2(v)); return ((e + 15) << 10) | Math.min(1023, Math.round((v / 2 ** e - 1) * 1024)); };
const LINEAR = Uint16Array.from({ length: 256 }, (_, i) => { const s = (i / 255) ** (1 / .6); return half(s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4); });
// 조금 오래된 아이폰에는 화면 밖 캔버스가 없다. 그때는 보통 캔버스를 쓴다
const sheet = (w, h) => { if (globalThis.OffscreenCanvas) return new OffscreenCanvas(w, h); const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export class Strings {
  constructor(canvas) {
    this.canvas = canvas; const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('이 브라우저는 WebGL2를 지원하지 않습니다');
    const p = this.p = gl.createProgram(); for (const [t, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); gl.useProgram(p);
    this.u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i += 1) { const a = gl.getActiveUniform(p, i).name; this.u[a.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, a); }
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const loc = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.vib = new Float32Array(48); this.held = new Float32Array(48); this.body = new Float32Array(48); this.look = { lamp: [400, 900, 260, 1], tip: [0, 0, 90, 0], grade: [1, 1, 1], light: 1, dim: .3, wind: [0, 0], sun: 0, quiet: [180, 100, 9999, .5] };
  }
  async load(base, name) {
    const gl = this.gl; this.all ||= await (await fetch(base + 'lines.json')).json(); const d = this.all[name]; const texture = async (src, unit) => { const bmp = await createImageBitmap(await (await fetch(base + src)).blob(), { colorSpaceConversion: 'none' }); const c = sheet(bmp.width, bmp.height), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0); const s = x.getImageData(0, 0, bmp.width, bmp.height).data, o = new Uint16Array(s.length); for (let i = 0; i < s.length; i += 4) { o[i] = LINEAR[s[i]]; o[i + 1] = LINEAR[s[i + 1]]; o[i + 2] = LINEAR[s[i + 2]]; o[i + 3] = 15360; } const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, bmp.width, bmp.height, 0, gl.RGBA, gl.HALF_FLOAT, o); if (unit === 1) this.average(s, bmp.width, d); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); };
    await Promise.all([texture(`${name}.webp`, 0), texture(`${name}-s.webp`, 1), texture(`${name}-l.webp`, 3)]); this.name = name; this.d = d; this.size = d.size; d.half.forEach((h, i) => { this.body[i * 4] = h; this.body[i * 4 + 1] = d.bridge[i]; this.body[i * 4 + 3] = h * 1.5 + 5; }); return this;
  }
  // 떨리는 폭에 쓸 줄의 고른 빛깔. 실의 꼬임이 세로 줄무늬로 보이지 않게 옆으로 넓게 섞어 둔다
  average(s, w, d) {
    const gl = this.gl, N = 48, o = new Float32Array(N * 12 * 4), lin = (v) => { const x = (v / 255) ** (1 / .6); return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; };
    for (let i = 0; i < 12; i += 1) for (let k = 0; k < N; k += 1) { const c = (k + .5) / N * w, acc = [0, 0, 0]; let n = 0; const hh = Math.max(1, Math.round(d.half[i] * .6)); for (let x = Math.max(0, Math.round(c - 36)); x < Math.min(w, c + 36); x += 2) for (let r = -hh; r < hh; r += 1) { const j = ((i * 32 + 16 + r) * w + x) * 4; acc[0] += lin(s[j]); acc[1] += lin(s[j + 1]); acc[2] += lin(s[j + 2]); n += 1; } const j = (i * N + k) * 4; for (const e of [0, 1, 2]) o[j + e] = acc[e] / n; o[j + 3] = 1; }
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, N, 12, 0, gl.RGBA, gl.FLOAT, o); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  // 줄 i가 x에서 지나는 높이(그림 픽셀)
  y(i, x) { const [a, b, c, e] = this.d.lines[i], X = Math.min(1, Math.max(0, x / this.d.size[0])); return ((a * X + b) * X + c) * X + e; }
  resize(w, h, dpr) { this.w = w; this.h = h; this.dpr = dpr; this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr); }
  put(x, y, s) { this.place = [x, y, s]; }
  at(x, y) { const [a, b, s] = this.place; return [(x - a) / s, (y - b) / s]; }
  to(x, y) { const [a, b, s] = this.place; return [x * s + a, y * s + b]; }
  render(time) {
    const gl = this.gl, u = this.u, L = this.look; gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.uniform1i(u.bgT, 0); gl.uniform1i(u.stT, 1); gl.uniform1i(u.meT, 2); gl.uniform1i(u.liT, 3); gl.uniform2f(u.size, ...this.size); gl.uniform2f(u.bare, ...this.d.bare); gl.uniform2f(u.view, this.w, this.h); gl.uniform3f(u.place, ...this.place);
    gl.uniform4fv(u.line, this.flat ||= new Float32Array(48)); this.d.lines.forEach((l, i) => this.flat.set(l, i * 4)); gl.uniform4fv(u.line, this.flat); gl.uniform4fv(u.body, this.body); gl.uniform4fv(u.vib, this.vib); gl.uniform4fv(u.held, this.held); gl.uniform4f(u.lamp, ...L.lamp); gl.uniform4f(u.tip, ...L.tip); gl.uniform3f(u.grade, ...L.grade); gl.uniform1f(u.light, L.light); gl.uniform1f(u.dim, L.dim); gl.uniform1f(u.sun, L.sun); gl.uniform2f(u.wind, ...L.wind); gl.uniform4f(u.quiet, ...L.quiet); { const [x, , k] = this.place; gl.uniform2f(u.ends, (-x - this.w * .05) / k, (this.w * 1.03 - x) / k); } gl.uniform1f(u.time, time % 60); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
