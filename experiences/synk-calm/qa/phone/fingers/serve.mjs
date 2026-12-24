// 앱의 사본을 주고, 쪽이 300ms마다 적어 보내는 제 모습을 파일로 남긴다(진짜 손가락 시험이 그 파일을 읽는다)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const SITE = path.resolve(process.env.SITE || '../site'), SHARE = process.env.SHARE || '/Users/Shared/calm', WEB = 8123;
const PROBE = fs.readFileSync(new URL('../check.mjs', import.meta.url), 'utf8').match(/const PROBE = `([\s\S]*?)`;/)[1];
const REPORT = `(()=>{const tag=location.pathname.split('/')[1],P=(q)=>{const e=document.querySelector(q);if(!e)return null;const r=e.getBoundingClientRect();return r.width>2?[Math.round(r.left+r.width/2),Math.round(r.top+r.height/2)]:null;};let longest=0,since=0,picked='-';
for(const n of ['pointerdown','pointerup','pointercancel','lostpointercapture','touchend','touchcancel'])addEventListener(n,(e)=>{const d=window.__synkCalmDebug;if(d&&d.getView()==='done')(window.__ev||[]).push([Math.round(performance.now()),n,e.target&&e.target.id||'']);},true);
setInterval(()=>{const d=window.__synkCalmDebug;let o={ready:0,wall:Date.now(),ev:(window.__ev||[]).splice(0).map(x=>x.join(' ')),err:(window.__err||[]).slice(0,6)};
try{if(d&&d.getFrameCount()>3){const t=d.getTelemetry(),s=d.getState(),st=d.app.stage,sp=st.spot;if(s.touchHolding){since=since||performance.now();longest=Math.max(longest,(performance.now()-since)/1000);}else since=0;const sel=String(getSelection());if(sel)picked=sel.slice(0,20);
o={...o,ready:1,view:d.getView(),scene:d.getFocus(),status:s.status,sec:+s.elapsedSec.toFixed(1),audio:t.contextState||'none',run:t.running?1:0,clock:window.__ctx?+window.__ctx.currentTime.toFixed(2):0,level:+t.level.toFixed(4),quiet:d.app.root.classList.contains('is-ambient')?1:0,ring:(document.querySelector('.session :focus-visible')||{}).id||'-',focus:document.activeElement&&document.activeElement.id||'-',kind:navigator.audioSession?navigator.audioSession.type:'없음',sheet:d.getOpenDrawer()||'-',menu:d.isMenuOpen()?1:0,hold:s.touchHolding?1:0,longest:+longest.toFixed(1),picked,deep:(history.state&&history.state.calm)||0,hist:history.length,hidden:document.hidden?1:0,query:location.search,size:[innerWidth,innerHeight],lift:d.getLift().value,rated:d.getLift().rated?1:0,dragging:document.querySelector('.lift.is-dragging')?1:0,frames:d.getFrameCount(),
at:{play:P('#playBtn'),tile0:P('.scenes [data-idx="0"]'),tile1:P('.scenes [data-idx="1"]'),tile2:P('.scenes [data-idx="2"]'),tile3:P('.scenes [data-idx="3"]'),jelly:[Math.round(Math.min(innerWidth*.62,sp.nowX+sp.ppu*2.4)),Math.round((sp.crest+sp.floor)/2)],bead:[Math.round(st.bead.x),Math.round(st.bead.y)],primary:P('#primaryActionBtn'),stop:P('#stopBtn'),sound:P('#soundBtn'),more:P('#moreBtn'),touchBreath:P('#touchBreathSwitch'),back:P('#backToHomeBtn'),close:P('#soundDrawer .sheet-close'),doneHome:P('#doneHomeBtn')}};}}catch(e){o.err.push(String(e));}
fetch('/state?tag='+tag,{method:'POST',body:JSON.stringify(o)}).catch(()=>{});},300);})();`;
const OK = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>ok</title><body style="margin:0;height:100vh;background:#123;color:#fff;font:20px system-ui">ok<script>const q=new URLSearchParams(location.search),post=(o)=>fetch('/state?tag='+q.get('tag'),{method:'POST',body:JSON.stringify({wall:Date.now(),...o})});post({ok:1});addEventListener('pointerdown',(e)=>{post({hitX:e.clientX,hitY:e.clientY});if(q.get('next'))setTimeout(()=>{location.href=q.get('next');},2500);},{once:true});</script>`;
// 잠금 화면의 그림 자리가 비었을 때 견줄 쪽. 앱과 상관없이 소리 파일 하나에 같은 그림을 건다
const ART = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>art</title><body style="margin:0;height:100vh;background:#421;color:#fff;font:20px system-ui">art<script>
const n=8000*40,b=new DataView(new ArrayBuffer(44+n)),w=(o,s)=>[...s].forEach((c,i)=>b.setUint8(o+i,c.charCodeAt(0)));
w(0,'RIFF');b.setUint32(4,36+n,true);w(8,'WAVEfmt ');b.setUint32(16,16,true);b.setUint16(20,1,true);b.setUint16(22,1,true);b.setUint32(24,8000,true);b.setUint32(28,8000,true);b.setUint16(32,1,true);b.setUint16(34,8,true);w(36,'data');b.setUint32(40,n,true);
for(let i=0;i<n;i++)b.setUint8(44+i,128+20*Math.sin(i*.17));
const a=new Audio(URL.createObjectURL(new Blob([b],{type:'audio/wav'})));a.loop=true;
navigator.mediaSession.metadata=new MediaMetadata({title:'견줄 그림',artist:'소리 파일',artwork:[{src:'/calm/assets/icon-512.png',sizes:'512x512',type:'image/png'}]});
addEventListener('pointerdown',()=>{a.play().then(()=>{document.body.style.background='#153';});},{once:true});</script>`;
// 밀어서 뒤로 가기가 안 먹을 때 견줄 쪽. 화면을 꽉 채운 링크를 누르면 다음 장으로 가고, 지금 몇째 장인지 적는다(바탕을 누른 것은 사파리가 누름으로 치지 않는다).
// auto는 손길을 사파리가, none은 쪽이 맡고, push는 앱처럼 주소를 안 바꾸고 방문 기록만 쌓는다
const SWIPE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>swipe</title><body style="margin:0"><a style="display:block;height:100vh;color:#fff;font:60px system-ui"></a><script>
const q=new URLSearchParams(location.search),way=q.get('way')||'auto',a=document.querySelector('a');let n=+q.get('n')||1;
const draw=()=>{a.textContent=n+' '+way;a.style.background='hsl('+n*90+' 45% 30%)';a.href='/swipe?n='+(n+1)+'&way='+way;};a.style.touchAction=way==='auto'?'auto':'none';draw();
const post=()=>fetch('/state?tag=swipe',{method:'POST',body:JSON.stringify({wall:Date.now(),n})}).catch(()=>{});addEventListener('pageshow',post);setInterval(()=>{if(!document.hidden)post();},500);
if(way==='push'){a.addEventListener('click',(e)=>{e.preventDefault();n+=1;history.pushState({n},'');draw();});addEventListener('popstate',()=>{n=(history.state||{}).n||1;draw();});}</script>`;
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const last = {}, newest = {};
http.createServer((q, s) => {
  const u = new URL(q.url, 'http://x'), p0 = decodeURIComponent(u.pathname);
  if (p0 === '/state') {
    let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => {
      s.writeHead(204); s.end(); const tag = String(u.searchParams.get('tag') || 'x').replace(/\W/g, '');
      try {
        const o = JSON.parse(b), file = `${SHARE}/${tag}.json`;
        // 바쁜 맥에서는 글이 순서를 바꿔 닿는다. 늦게 온 옛 모습이 새 모습을 덮으면 판정이 뒤섞이므로 기록에만 남긴다
        if (!(o.wall < newest[tag])) { newest[tag] = o.wall; fs.writeFileSync(`${file}.새`, b); fs.renameSync(`${file}.새`, file); }
        const { at, wall, clock, sec, level, frames, ev, ...rest } = o, key = JSON.stringify(rest);
        if (ev?.length || key !== last[tag]?.key || wall - last[tag].wall > 2000) { last[tag] = { key, wall }; fs.appendFileSync(`${SHARE}/page-${tag}.log`, `${wall} ${JSON.stringify({ ...rest, clock, sec, level, frames, 늦음: Date.now() - wall, ev })}\n`); }
      } catch (e) { console.log('못 적음', String(e).slice(0, 200)); }
    }); return;
  }
  const plain = { '/ok': OK, '/art': ART, '/swipe': SWIPE }[p0];
  if (plain) { s.writeHead(200, { 'content-type': MIME['.html'] }); s.end(plain); return; }
  if (/icon-\d+\.png$/.test(p0)) console.log('그림을 달라고 함', p0, new Date().toISOString().slice(11, 19));
  const f = path.join(SITE, p0.endsWith('/') ? `${p0}index.html` : p0); let b;
  try { if (!f.startsWith(SITE)) throw 0; b = fs.readFileSync(f); } catch { console.log('없는 파일', p0); s.writeHead(404); s.end(); return; }
  if (f.endsWith('.html')) b = Buffer.from(String(b).replace(/<head[^>]*>/, (m) => `${m}<script>${PROBE}${REPORT}</script>`));
  s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store', 'content-length': b.length }); s.end(b);
}).listen(WEB, '127.0.0.1', () => console.log('서버 켜짐'));
