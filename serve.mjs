// 시안을 주고, 쪽이 반 초마다 적어 보내는 제 모습을 파일로 남긴다(손가락 시험이 그 파일을 읽는다)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const SITE = path.resolve(process.env.SITE || 'site'), SHARE = process.env.SHARE || 'out';
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.wasm': 'application/wasm' };
export const LOOK = `(()=>{const w=window.__물,c=document.querySelector('.calm');if(!w)return{ready:0,trouble:window.__탈||'',err:(window.__err||[]).slice(0,5)};
const h=w.hand,a=w.sound.ac,f=(v)=>v==null?null:+v.toFixed(4);
return{ready:1,step:w.s.step,t:f(w.s.t),way:w.s.way,kind:h.kind,events:h.events,asks:h.asks?1:0,home:h.home&&h.home.map(f),rawX:f(h.rawX),rawY:f(h.rawY),meanX:f(w.water.meanX),meanY:f(w.water.meanY),stir:f(w.water.stir),core:w.water.core?1:0,gap:w.s.gap&&+w.s.gap.toFixed(0),
breath:w.breath?[w.breath.step,w.breath.n,w.breath.rising?1:0,f(w.breath.len),f(w.breath.amount)]:null,went:w.breath&&w.breath.grew,tides:w.sound.tides,tide:w.sound.tideTake?1:0,light:f(w.s.light),again:document.getElementById('again').hidden?0:1,
stones:w.laid.map(e=>[e.d,f(e.show),f(e.glow)]),kept:(()=>{try{return JSON.parse(localStorage.getItem('synk.calm.stones')).days.length;}catch(e){return 0;}})(),spot:w.laid.length?(e=>{const {hx,hy}=w.pic.shape,k=Math.min(innerWidth,innerHeight);return[f((e.x+hx)*k),f((hy-e.y)*k)];})(w.laid[w.laid.length-1]):null,tap:window.__tap||null,
sound:c.dataset.sound,audio:a?a.state:'none',clock:a?+a.currentTime.toFixed(2):0,heard:w.sound.ready?1:0,played:w.sound.played,words:document.getElementById('say').textContent,fade:f(w.words()),hint:document.getElementById('hint').className+' '+document.getElementById('hint').textContent,
grain:+(document.getElementById('bowl').width/innerWidth).toFixed(2),size:[innerWidth,innerHeight,devicePixelRatio],floor:window.__floor||null,clicks:(window.__clicks||[]).slice(-4),turn:screen.orientation?screen.orientation.angle:window.orientation,secure:isSecureContext?1:0,tight:'letterSpacing' in CanvasRenderingContext2D.prototype?1:0,font:document.fonts.check('800 40px "SUIT Variable"','살며시')?1:0,err:(window.__err||[]).slice(0,5)};})()`;
const HEAD = `<script>window.__err=[];addEventListener('pointerup',(e)=>{window.__tap=[e.clientX,e.clientY];},true);addEventListener('click',(e)=>(window.__clicks=window.__clicks||[]).push([e.target.closest&&e.target.closest('button')?e.target.closest('button').id:e.target.id,e.detail,e.pointerType||'']),true);addEventListener('error',(e)=>__err.push(String(e.message)));addEventListener('unhandledrejection',(e)=>__err.push(String(e.reason&&e.reason.message||e.reason)));
for(const k of['error','warn']){const o=console[k];console[k]=(...a)=>{__err.push(a.map(String).join(' ').slice(0,300));o.apply(console,a);};}
setInterval(()=>{let o;try{o=${LOOK};if(o.ready){const p=window.__past=window.__past||{low:1,said:new Set()};p.low=Math.min(p.low,o.light);p.said.add(o.words);o.low=p.low;o.said=[...p.said].join(' / ');}}catch(e){o={ready:0,trouble:String(e)};}fetch('/state',{method:'POST',body:JSON.stringify({wall:Date.now(),slow:(window.__slow||[]).splice(0),...o})}).catch(()=>{});},500);</script>`;
// low와 said: 쪽을 연 뒤 가장 어두웠던 때와 지나간 글. 느린 가상 맥에서는 시험이 한 번 들여다보는 데 100초가 걸리기도 해서 그 순간을 놓친다
// 무엇이 화면을 붙들었나: 60밀리초를 넘긴 그림 부름과 400밀리초를 넘긴 빈틈을 [이름, 걸린 시간, 시작한 때]로 적는다
const WATCH = `<script>(()=>{const slow=window.__slow=[],note=(k,t)=>{const d=performance.now()-t;if(d>=60&&slow.length<60)slow.push([k,Math.round(d),Math.round(t)]);};
const wrap=(o,k,name)=>{const d=o&&Object.getOwnPropertyDescriptor(o,k);if(!d||typeof d.value!=='function')return;const was=d.value;o[k]=function(...a){const t=performance.now();try{return was.apply(this,a);}finally{note(name||k,t);}};};
const g=window.WebGL2RenderingContext&&WebGL2RenderingContext.prototype;if(g)for(const k of Object.getOwnPropertyNames(g))if(k!=='constructor')wrap(g,k);
wrap(HTMLCanvasElement.prototype,'getContext');for(const k of['fillText','measureText','drawImage','getImageData'])wrap(CanvasRenderingContext2D.prototype,k,'2d.'+k);
let at=performance.now();setInterval(()=>{const n=performance.now();if(n-at>400&&slow.length<60)slow.push(['빈틈',Math.round(n-at),Math.round(at)]);at=n;},50);})();</script>`;
// 바닥 그림에 칠이 빠진 자리가 있나: [빠진 칸, 본 칸, 그동안 칠한 횟수, 화면 크기가 바뀌었다고 온 횟수]. 셋째 그림의 넷째 칸이 1이면 칠해진 자리다
const FLOOR = `<script>(()=>{let bakes=0,sizes=0,seen=null;addEventListener('resize',()=>sizes++);
setInterval(()=>{const p=window.__물&&window.__물.pic;if(!p||!p.able||!p.floorFb)return;
if(seen!==p){seen=p;const was=p.bake;p.bake=function(...a){bakes++;return was.apply(this,a);};}
const gl=p.gl,[W,H]=p.floorSize,old=gl.getParameter(gl.READ_FRAMEBUFFER_BINDING),row=new Float32Array(W*4);let none=0,all=0;
gl.bindFramebuffer(gl.READ_FRAMEBUFFER,p.floorFb);gl.readBuffer(gl.COLOR_ATTACHMENT2);
for(let y=8;y<H;y+=32){gl.readPixels(0,y,W,1,gl.RGBA,gl.FLOAT,row);for(let x=8;x<W;x+=16){all++;if(!(row[x*4+3]>.5))none++;}}
gl.bindFramebuffer(gl.READ_FRAMEBUFFER,old);window.__floor=[none,all,bakes,sizes];},2000);})();</script>`;
export function serve(port = 8123) {
  let newest = 0;
  return http.createServer((q, s) => {
    const p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (p === '/state') {
      let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => {
        s.writeHead(204).end();
        try { const o = JSON.parse(b); if (o.wall < newest) return; newest = o.wall; fs.writeFileSync(`${SHARE}/state.tmp`, b); fs.renameSync(`${SHARE}/state.tmp`, `${SHARE}/state.json`); fs.appendFileSync(`${SHARE}/page.log`, b + '\n'); } catch { /* 덜 온 글은 버린다 */ }
      }); return;
    }
    const f = path.join(SITE, p.endsWith('/') ? `${p}index.html` : p); let b;
    try { if (!f.startsWith(SITE)) throw 0; b = fs.readFileSync(f); } catch { s.writeHead(404).end(); return; }
    if (f.endsWith('.html')) b = Buffer.from(String(b).replace('<head>', `<head>${HEAD}${WATCH}${FLOOR}`));
    s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store', 'content-length': b.length }).end(b);
  }).listen(port, '127.0.0.1', () => console.log('서버 켜짐'));
}
if (process.argv[1]?.endsWith('serve.mjs')) serve();
