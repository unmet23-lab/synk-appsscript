/* 저녁달. 가로 결 한 줄이 하루이고, 결의 떨림은 그날 한 말의 소리다. 위쪽은 지난 밤, 아래쪽 매끈한 면은 오지 않은 날이다.
   달의 밝은 쪽은 그 날짜의 실제 달 모양을 따른다. 그림은 셰이더 하나로 그리고, 화면 밖 상태는 모두 P에 있다 */
export const DAY = 0.058, CAP = 0.34, TODAY = 21, ROWS = 64, WIDE = 4096, NIB = 0.42, AMP = 0.43, DOTS = 14;
const FS = `#version 300 es
precision highp float;
uniform vec2 uC; uniform float uToday,uR,uDpr,uSpin,uOff,uProg,uHeat,uDay,uLit,uFocus,uFocusOn,uGuide,uSeed,uFall;
uniform vec3 uA,uL; uniform vec4 uTouch,uRip,uNibP; uniform vec4 uP[${DOTS}]; uniform vec2 uQ[${DOTS}];
uniform sampler2D uW; out vec4 o;
const float PI=3.14159265,D=${DAY.toFixed(4)},CAP=${CAP.toFixed(3)},AMP=${AMP.toFixed(3)};
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
float h2(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*7.31);}
float brush(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float wave(float lon,float row){return texture(uW,vec2(lon/(2.*PI),(row+.5)/${ROWS}.)).r*2.-1.;}
void main(){
  vec2 f=gl_FragCoord.xy,q=(f-uC)/uR; float d=length(q),px=(d-1.)*uR/uDpr; vec2 dir=q/max(d,1e-4);
  vec3 warm=vec3(1.,.985,.955),gold=vec3(1.,.80,.15);
  float cd=min(d,.9996); vec3 n=vec3(dir*cd,sqrt(1.-cd*cd));
  float th=acos(clamp(dot(n,uA),-1.,1.));
  vec3 E=normalize(vec3(0.,0.,1.)-uA*uA.z),F=cross(uA,E); float a=dot(n,E),b=dot(n,F);
  /* 손가락이 닿은 자리에서 결이 벌어지고, 톡 치면 물결이 번진다 */
  float tt=acos(clamp(dot(uTouch.xyz,uA),-1.,1.)),td=length(n-uTouch.xyz),tg=uTouch.w*exp(-td*td/.075);
  th-=.52*(th-tt)*tg;
  float rd=length(n-uRip.xyz)-uRip.w*1.75; th+=.026*exp(-uRip.w*2.3)*sin(rd*30.)*exp(-rd*rd/.03);
  vec2 gt=vec2(dFdx(th),dFdy(th))/D,gl=(a*vec2(dFdx(b),dFdy(b))-b*vec2(dFdx(a),dFdy(a)))/max(a*a+b*b,1e-4);
  float side=dot(dir,normalize(uL.xy+vec2(1e-4))),crest=smoothstep(-.45,1.,side);crest*=crest;
  vec3 bg=vec3(uDay);
  float R=uR/uDpr,out0=max(px,0.);
  bg+=warm*uLit*(1.-uDay)*crest*(.16*exp(-out0/2.6)+.055*exp(-out0/(.13*R)));
  vec2 sq=vec2(q.x*1.35,(q.y+1.10)*8.); bg-=uDay*.17*exp(-dot(sq,sq)*1.5)*smoothstep(-.2,.5,uDay);
  vec3 col=bg;
  if(px<2.){
    float lon=atan(b,a),u=(th-CAP)/D,day=floor(u),fr=u-day-.5,TD=uToday,k=day-TD; bool now=abs(k)<.5;
    float am=AMP*smoothstep(.02,.5,n.z),ls=lon+uSpin+(now?uOff:0.),e=.0022,w=wave(ls,day),dw=(wave(ls+e,day)-wave(ls-e,day))/(2.*e);
    float sg=(fr-am*w)/max(length(gt-am*dw*gl),1e-5)/uDpr,dist=abs(sg),per=1./max(length(gt),1e-5)/uDpr,vis=smoothstep(2.,5.4,per)*smoothstep(-1.5,6.,day+3.*exp(-pow(day-uFocus,2.))*uFocusOn);
    /* 달빛을 받는 쪽은 은빛 새틴이고, 가는 붓결이 결을 따라 돈다 */
    float nl=dot(n,uL),lit=smoothstep(-.07,.42,nl)*(.34+.66*pow(clamp(nl,0.,1.),.7)),sub=smoothstep(1.7,3.4,per/5.);
    vec3 T=normalize(cross(uA,n)),H=normalize(uL+vec3(0.,0.,1.1)); float t1=dot(T,H),an=pow(max(1.-t1*t1,0.),46.);
    float fr1=pow(1.-n.z,3.2),br=brush(vec2(th*118.,lon*2.2+uSpin*2.2))-.5+.45*sin(u*31.41593)*sub;
    float body=.014+lit*(.60+.19*br*smoothstep(1.,.35,1.-n.z)+.40*an)+fr1*(.20*crest+.050);
    float dayB=.030+.12*lit*(1.+br*.5)+.30*an*lit+.46*fr1; body=mix(body,dayB,uDay);
    float behind=mod(${NIB.toFixed(2)}-lon,2.*PI),carved=now?1.-smoothstep(uProg-.012,uProg+.012,behind):(k<0.?1.:0.);
    float fo=exp(-pow(day-uFocus,2.)*2.6)*uFocusOn,ls1=smoothstep(.10,.34,body)*(1.-uDay);
    float wd=mix(.42+.30*fo+.45*uDay*lit,.60+.40*fo,ls1)+(now?.25:0.),cov=(1.-smoothstep(wd-.45,wd+.45,dist))*vis*carved;
    float h=now?uHeat*exp(-behind*uFall):0.;
    /* 은빛 위에서는 파인 홈으로, 그늘에서는 빛을 문 가는 실로 보인다 */
    vec3 c=vec3(body)*warm*uLit;
    c*=1.-cov*ls1*mix(.90,.35,max(fo,h));
    c+=vis*carved*ls1*uLit*.30*exp(-pow((sg-wd-.75)/.62,2.));
    float lb=(.17+.55*lit+.70*fo+(now?.34:0.)+tg*.40)*(1.-ls1)+ls1*fo*.5;
    c+=cov*(1.-c)*mix(warm*min(lb,1.),mix(warm,gold,min(h*1.5,1.)),min(h*2.,1.))*max(uLit,h);
    /* 앞날의 옅은 안내선은 굴리거나 빛을 옮길 때만 보인다 */
    float gd=abs(fr)*per; c+=(k>.5?1.:0.)*uGuide*vis*(1.-smoothstep(.1,.8,gd))*(.075+.40*fo)*(1.-.6*ls1)*warm;
    /* 갓 새긴 결은 달아올라 있다가 식는다 */
    float dt=abs(u-TD-.5-am*wave(lon+uSpin+uOff,TD))/max(length(gt),1e-5)/uDpr,hh=uHeat*exp(-behind*uFall)*step(behind,uProg);
    c+=gold*hh*(.42*exp(-dt/3.2)+.13*exp(-dt/13.));
    float dn=length(n-uNibP.xyz)*R; c+=uNibP.w*(vec3(1.,.95,.78)*(1.-smoothstep(1.8,3.6,dn))*1.2+gold*(.95*exp(-dn/6.)+.22*exp(-dn/26.)+.05*exp(-dn/90.)));
    for(int i=0;i<${DOTS};i++){ if(uP[i].w<.004)continue; float dp=length(n-uP[i].xyz)*R,s=uQ[i].x; vec3 pc=mix(warm,gold,uQ[i].y); c*=1.-uP[i].w*.72*ls1*exp(-dp/(s*2.6));
      c+=uP[i].w*(mix(warm,vec3(1.,.97,.86),uQ[i].y)*(1.-smoothstep(s-.7,s+.7,dp))+pc*(.30*exp(-max(dp-s,0.)/2.6)+(.05+.09*uQ[i].y)*exp(-dp/(s*6.)))); }
    col=mix(bg,c,1.-smoothstep(-.8,.8,px*uDpr));
  }
  col+=(ign(f+uSeed*7.31)+ign(f.yx+17.+uSeed*3.17)-1.)*2.4/255.;
  o=vec4(clamp(col,0.,1.),1.);
}`;
const VS = `#version 300 es
in vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;

const FIRST = { today: TODAY, cx: 0, cy: 0, R: 100, roll: .30, pitch: .42, spin: 0, off: 0, prog: 9, heat: 0, fall: 1.25, day: 0, lit: 0, focus: TODAY, focusOn: 0, guide: 0,
  light: [.7, .3, .1], touch: [0, 0, 1, 0], rip: [0, 0, 1, 9], nib: [0, 0, 1, 0], pts: [] };
export const P = {};
export const fresh = () => Object.assign(P, structuredClone(FIRST));
fresh();
const unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
export function frameOf() {
  const c = Math.cos(P.pitch), A = [c * Math.sin(P.roll), c * Math.cos(P.roll), Math.sin(P.pitch)], E = unit([-A[0] * A[2], -A[1] * A[2], 1 - A[2] * A[2]]);
  return { A, E, F: [A[1] * E[2] - A[2] * E[1], A[2] * E[0] - A[0] * E[2], A[0] * E[1] - A[1] * E[0]] };
}
export const theta = row => CAP + (row + .5) * DAY;
export function at(row, lon, f = frameOf()) { const t = theta(row), s = Math.sin(t), c = Math.cos(t), x = Math.cos(lon), y = Math.sin(lon); return f.A.map((a, i) => c * a + s * (x * f.E[i] + y * f.F[i])); }
export const xy = v => [P.cx + v[0] * P.R, P.cy - v[1] * P.R];
/* 화면의 점이 달의 어느 날, 어느 경도인지 */
export function pick(x, y) {
  let a = (x - P.cx) / P.R, b = (P.cy - y) / P.R; const l = Math.hypot(a, b), inside = l < 1; if (l > .985) { a *= .985 / l; b *= .985 / l; }
  const n = [a, b, Math.sqrt(1 - a * a - b * b)], f = frameOf(), dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  return { n, inside, row: (Math.acos(dot(n, f.A)) - CAP) / DAY - .5, lon: Math.atan2(dot(n, f.F), dot(n, f.E)) };
}
/* 그 날짜의 달. 2027년 1월 8일 새벽(한국)이 그믐과 초승 사이다 */
export function moonlight(date) {
  const age = ((date - Date.UTC(2027, 0, 7, 20, 24)) / 864e5 + 11 / 24) % 29.5306, psi = age / 29.5306 * Math.PI * 2;
  return unit([Math.sin(psi) * .95, .34, -Math.cos(psi) * .95 + .06]);
}

/* 말의 소리를 결로 바꾼다. 모음이 크게 열리면 크게, 닫히면 작게 떨리고, 쉬는 자리는 곧은 선이다 */
const OPEN = [1, .82, .95, .8, .9, .84, .85, .8, .72, .9, .85, .75, .68, .6, .8, .75, .55, .58, .4, .48, .46];
export const STEP = .066;
export function syllables(text) {
  const out = []; let s = 0;
  for (const ch of text) {
    const c = ch.charCodeAt(0) - 0xac00;
    if (c >= 0 && c < 11172) { out.push({ s, e: OPEN[Math.floor(c % 588 / 28)] * (c % 28 ? .92 : 1), f: Math.floor(c / 588) >= 14 ? 2 : 1 }); s += 1; }
    else if (/[a-z0-9]/i.test(ch)) { out.push({ s, e: .6, f: 1 }); s += .8; }
    else s += /[.!?…\n]/.test(ch) ? 1.5 : ch === ' ' ? .32 : .9;
  }
  return { list: out, len: s };
}
export const carve = (text, start, k = 1) => cut(syllables(text), start, k);
export function cut({ list, len }, start, k = 1) {
  const w = new Uint8Array(WIDE).fill(128), step = Math.min(STEP * k, 5.6 / Math.max(len, 1)), per = WIDE / (Math.PI * 2);
  for (const y of list) {
    const from = start + y.s * step, wide = step * 1.06;
    for (let i = Math.floor(from * per); i <= (from + wide) * per; i++) {
      const u = (i / per - from) / wide; if (u <= 0 || u >= 1) continue;
      const v = y.e * Math.pow(Math.sin(Math.PI * u), .55) * Math.sin(u * y.f * Math.PI * 2), j = ((i % WIDE) + WIDE) % WIDE;
      w[j] = Math.max(0, Math.min(255, Math.round(w[j] + v * 126)));
    }
  }
  return { row: w, len: len * step };
}

export function start(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  if (!gl) return null;
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
  gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, 'p'); const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, WIDE, ROWS, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(WIDE * ROWS).fill(128));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const U = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (o[k] = gl.getUniformLocation(pr, k))) }), one = (k, v) => gl.uniform1f(U[k], v);
  let dpr = 1, H = 1, seed = 0, q = 1;
  return {
    row(i, data) { gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, i, WIDE, 1, gl.RED, gl.UNSIGNED_BYTE, data); },
    quality(v) { q = v; },
    size(w, h) { H = h; dpr = Math.max(.8, q * Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(4e6 / (w * h)))); canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); gl.viewport(0, 0, canvas.width, canvas.height); },
    draw() {
      const f = frameOf(); seed = (seed + 1) % 64;
      gl.uniform2f(U.uC, P.cx * dpr, (H - P.cy) * dpr); one('uR', P.R * dpr); one('uDpr', dpr); one('uSpin', P.spin); one('uOff', P.off); one('uProg', P.prog); one('uHeat', P.heat); one('uFall', P.fall);
      one('uToday', P.today); one('uDay', P.day); one('uLit', P.lit); one('uFocus', P.focus); one('uFocusOn', P.focusOn); one('uGuide', P.guide); one('uSeed', seed);
      gl.uniform3fv(U.uA, f.A); gl.uniform3fv(U.uL, P.light); gl.uniform4fv(U.uTouch, P.touch); gl.uniform4fv(U.uRip, P.rip); gl.uniform4fv(U.uNibP, P.nib);
      const p = new Float32Array(DOTS * 4), q = new Float32Array(DOTS * 2);
      P.pts.slice(0, DOTS).forEach((o, i) => { const v = at(o.row, o.lon, f); p.set([v[0], v[1], v[2], o.a * Math.max(0, Math.min(1, v[2] * 6))], i * 4); q.set([o.s, o.hot], i * 2); });
      gl.uniform4fv(U['uP[0]'], p); gl.uniform2fv(U['uQ[0]'], q); gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    end() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
