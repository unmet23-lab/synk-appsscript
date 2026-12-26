// 묶은 앱(SITE/level/)을 내주면서 쪽마다 맨 앞에 look.js를 끼운다. phone.mjs가 불러 쓴다: serve({ site, port, ask })
// 아이폰은 밖에서 쪽 안을 들여다볼 길이 없어서, 쪽이 「시킬 일 있나요」를 거듭 묻고(/poll) 답을 실어 보낸다. 안드로이드와 PC는 크롬의 개발자 길로 바로 묻는다.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.mp4': 'video/mp4', '.webm': 'video/webm' };
const EYE = `${process.env.LOCK ? 'window.__lock=1;' : ''}${process.env.OLD ? 'window.__old=1;' : ''}${process.env.MUTE ? 'window.__mute=1;' : ''}${process.env.HOLD ? 'window.__hold=1;' : ''}${fs.readFileSync(new URL('./look.js', import.meta.url), 'utf8')}`; // LOCK=1: 이 PC의 크롬에서 사파리의 소리 규칙을, OLD=1: 옛 안드로이드 크롬(146까지)의 click을, MUTE=1: 담긴 것이 없는 마이크를 흉내 낸다
/** 쪽이 스스로 묻는다. 가려진 동안에는 뜸하게 묻고, 대답을 못 받으면 다시 묻는다. 뒤로 가서 되살아난 쪽은 멈춰 있던 물음을 버리고 바로 새로 묻는다. 묻는 길은 앱보다 먼저 붙들어 둔 fetch라 앱이 바꿔도 그대로다 */
const POLL = `(()=>{const get=window.fetch.bind(window),page=Math.round(performance.timeOrigin)+'-'+Math.random().toString(36).slice(2,6);let ans=null,cut=null;addEventListener('pageshow',(e)=>{if(e.persisted&&cut)cut.abort();});(async()=>{for(;;){try{cut=new AbortController();const late=setTimeout((c)=>c.abort(),9000,cut),r=await get('/poll',{method:'POST',body:JSON.stringify({page,hidden:document.hidden,ans}),signal:cut.signal});clearTimeout(late);if(r.status===200){const{id,code}=await r.json();let v=null,bad=null;try{v=await(0,eval)(code);}catch(e){bad=String(e&&e.stack||e).slice(0,600);}ans={id,v:v===undefined?null:v,bad};continue;}ans=null;}catch(e){}await new Promise((r)=>setTimeout(r,document.hidden?900:50));}})();})();`;
/** 화면의 점과 쪽의 점을 맞추고, 여기서 진짜로 눌러 앱에 들어가는 앞 쪽. 앱을 떠나면 여기로 돌아온다 */
const FRONT = (go) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>앞 쪽</title></head><body style="margin:0;height:100vh;background:#7a8;font:20px system-ui"><p style="padding:20px">앞 쪽</p>${go ? `<a id="go" href="${go.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}" style="position:fixed;left:40px;right:40px;top:200px;height:120px;display:grid;place-items:center;background:#fff;color:#000">들어가기</a>` : ''}</body></html>`;

/** 앱 없이 마이크만 재는 빈 쪽. ?how=plain은 소리 자리(audioSession)를 건드리지 않고, seat는 앱처럼 ambient로 시작해 play-and-record로 연 뒤 13초를 두고 보고, 그다음 쥔 채 playback으로 바꿔 본다(12월 26일 낮까지의 앱이 그랬다). 마이크 줄이 언제 끊기는지로 앱 탓과 가상 기기 탓을 가른다 */
const MIC = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>마이크 재기</title></head><body style="margin:0;height:100vh;background:#a78;font:20px system-ui"><p style="padding:20px">마이크 재기</p><button id="go" style="position:fixed;left:40px;right:40px;top:200px;height:140px;font:inherit">시작</button><script>
const how = new URLSearchParams(location.search).get('how'), A = navigator.audioSession, out = window.__lab = { how, rows: [], done: false }, zero = performance.now(), say = (...x) => out.rows.push([Math.round(performance.now() - zero), ...x]), seat = (t) => { if (!A) return; try { A.type = t; } catch (e) { say('자리를 못 바꿈', t, String(e)); } };
document.getElementById('go').addEventListener('click', async () => {
  try {
    if (how === 'seat') seat('ambient');
    const ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); await ctx.resume(); say('소리판', ctx.state, A ? A.type : null); if (how === 'seat') seat('play-and-record');
    const ask = () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }), look = ctx.createAnalyser(), wave = new Float32Array(1024); look.fftSize = 1024;
    let s = await ask(), t = s.getAudioTracks()[0]; say('열림', t.label, t.readyState, t.muted); ctx.createMediaStreamSource(s).connect(look);
    const watch = async (name, ms) => { const from = performance.now(); let was = '', got = false; while (performance.now() - from < ms) { look.getFloatTimeDomainData(wave); let v = 0; for (const x of wave) v = Math.max(v, Math.abs(x)); got = got || v > 1e-6; const key = [t.readyState, t.muted, got, ctx.state, A && A.type].join(); if (key !== was) { was = key; say(name, Math.round(performance.now() - from), t.readyState, t.muted ? '막힘' : '트임', got ? '소리 들어옴' : '조용', ctx.state, A ? A.type : null); } await new Promise((r) => setTimeout(r, 60)); } };
    await watch('연 뒤', 13000);
    if (how === 'seat' && A) { seat('playback'); await watch('playback으로 바꾼 뒤', 5000); seat('play-and-record'); await watch('되돌린 뒤', 3000); if (t.readyState !== 'live') { const again = performance.now(); s = await ask(); t = s.getAudioTracks()[0]; say('다시 엶', Math.round(performance.now() - again) + 'ms 걸림', t.readyState); ctx.createMediaStreamSource(s).connect(look); await watch('다시 연 뒤', 5000); } }
    t.stop();
  } catch (e) { say('막힘', e.name, e.message); }
  out.done = true;
});
</script></body></html>`;

/** ask()는 쪽이 물을 때마다 불린다. 답이 실려 있으면 받고, 시킬 일이 있으면 { id, code }를 준다 */
export function serve({ site, port, ask = null }) {
  const missing = new Set(), root = path.resolve(site);
  const inject = (html) => Buffer.from(String(html).replace(/<head[^>]*>/, (m) => `${m}<script>${EYE}${ask ? POLL : ''}</script>`));
  const server = http.createServer((q, s) => {
    const url = new URL(q.url, 'http://x'), at = decodeURIComponent(url.pathname), html = (text) => { const b = inject(text); s.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-cache', 'content-length': b.length }); s.end(b); };
    if (at === '/poll') {
      let b = ''; q.on('data', (d) => { b += d; }); q.on('end', async () => {
        let todo = null; try { const got = JSON.parse(b); const till = Date.now() + 400; todo = ask?.(got); while (!todo && Date.now() < till) { await new Promise((r) => { setTimeout(r, 15); }); todo = ask?.({ ...got, ans: null }); } } catch (e) { console.log('못 읽음', String(e).slice(0, 200)); }
        s.writeHead(todo ? 200 : 204, { 'content-type': TYPES['.json'], 'cache-control': 'no-store' }); s.end(todo ? JSON.stringify(todo) : undefined);
      }); return;
    }
    if (at === '/front') { html(FRONT(url.searchParams.get('go'))); return; }
    if (at === '/mic') { html(MIC); return; }
    if (at.startsWith('/assets/v10/visit-count')) { s.writeHead(200, { 'content-type': TYPES['.js'] }); s.end('export const send = () => false; export default {};'); return; } // 방문은 세지 않는다
    if (/^\/(reserve|korean|privacy|study-abroad|world)\//.test(at)) { html(`<!doctype html><html><head><title>synk.im의 다른 쪽</title><meta name="viewport" content="width=device-width"></head><body>${at.replace(/</g, '')}</body></html>`); return; } // 밖으로 내보내지 않는다
    if (at === '/') { s.writeHead(302, { location: `/synk-rally/${url.search}` }); s.end(); return; }
    const file = path.join(root, at.endsWith('/') ? `${at}index.html` : at); let b;
    try { if (!file.startsWith(root + path.sep)) throw new Error('밖'); b = fs.readFileSync(file); } catch { if (!/favicon\.ico|apple-touch-icon/.test(at)) missing.add(at); s.writeHead(404); s.end(); return; }
    const late = Math.min(9000, Number(url.searchParams.get('late')) || 0);
    if (file.endsWith('.html')) { let t = String(b); if (late) t = t.replace(/(<link rel="stylesheet" href="[^"]*)"/g, (m, a) => `${a}${a.includes('?') ? '&' : '?'}late=${late}"`); html(t); return; } // ?late=2500: 스타일 파일만 그만큼 늦게 준다
    const head = { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': late ? 'no-store' : 'public, max-age=600', 'accept-ranges': 'bytes' };
    const range = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range ?? ''), from = range ? Number(range[1]) : 0, to = Math.min(range?.[2] ? Number(range[2]) : b.length - 1, b.length - 1); // 사파리는 영상을 토막으로 달라고 한다
    if (late) { setTimeout(() => { s.writeHead(200, { ...head, 'content-length': b.length }); s.end(b); }, late); return; }
    s.writeHead(range ? 206 : 200, { ...head, ...(range ? { 'content-range': `bytes ${from}-${to}/${b.length}` } : {}), 'content-length': Math.max(0, to - from + 1) }); s.end(b.subarray(from, to + 1));
  });
  return new Promise((ok, no) => { server.on('error', no); server.listen(port, '127.0.0.1', () => ok({ missing, close: () => server.close() })); });
}
