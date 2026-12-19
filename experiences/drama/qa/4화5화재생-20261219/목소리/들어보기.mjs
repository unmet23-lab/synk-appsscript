#!/usr/bin/env node
/**
 * 4화와 5화의 목소리를 한 쪽에 모아 듣는 화면을 짓는다(2026-12-19). 3화 들어보기.mjs(experiences/drama/qa/3화재생-20261217/목소리/)를 두 화에 맞게 고쳤다.
 *
 *   node 들어보기.mjs              같은 폴더에 들어보기.html을 쓴다. 소리와 글꼴이 안에 들어 있어 파일 하나로 열린다
 *   node 들어보기.mjs --포트 8124   쓴 다음 http://127.0.0.1:8124/ 으로 열어 둔다(Ctrl C로 닫는다)
 *
 * 위에는 놓은 139줄(experiences/drama/s1/소리/ep04-*.json, ep05-*.json과 mp3)을 화마다, 아래에는 새 역을 고를 때 같은 줄로 견준 후보를 담는다.
 * 후보 소리는 저장소 밖 작업 폴더(.tmp/drama-ep04-05-voices/후보/)에 있어서, 그 폴더가 없는 작업본에서는 후보 칸을 비워 둔다.
 * 들어보기.html은 저장소에 올라가지 않는다(.gitignore). 다시 구운 뒤에는 이 명령을 다시 돌린다.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { recordings as 사화줄 } from '../../../pilot/story/recordings-ep04.mjs';
import { recordings as 오화줄 } from '../../../pilot/story/recordings-ep05.mjs';
import { 배역, 후보 } from './배역.mjs';

const 여기 = path.dirname(fileURLToPath(import.meta.url));
const 뿌리 = path.resolve(여기, '../../../../..');
const 소리곳 = path.join(뿌리, 'experiences/drama/s1/소리');
const 후보곳 = path.join(뿌리, '.tmp/drama-ep04-05-voices/후보');
const 낼곳 = path.join(여기, '들어보기.html');
const 브랜드폰트 = createRequire(import.meta.url)(path.join(뿌리, 'tools/lib/브랜드폰트.js'));

/** SUIT를 쪽 안에 심는다. 문서 글꼴을 빼고 받은 작업본이면 바이트가 같은 앱 쪽 파일을 쓴다. */
function 글꼴심기(html) {
 if (fs.existsSync(브랜드폰트.경로)) return 브랜드폰트.심기(html).html;
 const b = fs.readFileSync(path.join(뿌리, 'desktop/assets/launcher/SUIT.woff2'));
 if (crypto.createHash('sha256').update(b).digest('hex') !== 브랜드폰트.지문) throw new Error('SUIT 글꼴 파일이 정본과 다르다');
 return html.replace('<style>', () => `<style>@font-face{font-family:'SUIT Variable';font-weight:100 900;src:url(data:font/woff2;base64,${b.toString('base64')}) format('woff2');}`);
}

const 소개 = {
 'ep04-mom': ['엄마', '고향에서 아이들을 가르치는 선생님. 고향 말로 한참 이야기하다 끝에만 한국어로 묻는다. 전화다.'],
 'ep04-doctor': ['의사', '학교 앞 내과 의사. 차분한 해요체. 아래 셋은 되묻기다.'],
 'ep04-senior': ['태오 선배', '같은 과 3학년. 의사에게 증상을 술술 풀어 준다. 1화 녹음 결에 맞춰 음색을 보정했다.'],
 'ep04-pharmacist': ['약사', '병원 옆 약국 약사. 친절한 해요체. 아래 셋은 되묻기다.'],
 'ep04-jung': ['정 실장', '2차 시험 리딩의 심사위원. 표정 없이 짧게 말한다.'],
 'ep04-partner-rivet': ['레아 (리벳 상대역)', '리딩 날 상대 줄을 읽어 줄 멤버.'],
 'ep04-partner-noctin': ['도하 (녹틴 상대역)', '리딩 날 상대 줄을 읽어 줄 멤버.'],
 'ep04-harin': ['하린', '같은 오디션의 짝. 「익쑤캐지겓쬬」는 막힌 낱말을 천천히 소리 내 주는 줄이다.'],
 'ep04-visual-rivet': ['루이 (리벳 비주얼)', '연습실 유리벽 너머에서 작게 들린다.'],
 'ep04-visual-noctin': ['카일 (녹틴 비주얼)', '연습실 유리벽 너머에서 작게 들린다.'],
 'ep04-maknae-rivet': ['보니 (리벳 막내)', '첫 줄은 유리벽 너머, 둘째 줄은 복도에서 가까이.'],
 'ep04-maknae-noctin': ['제이든 (녹틴 막내)', '첫 줄은 유리벽 너머, 둘째 줄은 복도에서 가까이.'],
 'ep04-leader-rivet': ['카린 (리벳 리더)', '연습실 유리벽 너머에서 작게 들린다.'],
 'ep04-leader-noctin': ['태혁 (녹틴 리더)', '연습실 유리벽 너머에서 작게 들린다.'],
 'ep04-chair': ['회장', '동아리 카페 회장. 말이 짧다. 마지막 줄은 되묻기다.'],
 'ep04-model': ['따라 읽는 모범 소리', '학생이 따라 읽는 소리.'],
 'ep05-jiho': ['지호', '수첩에 다 적는 총무. 표정 없이 말한다.'],
 'ep05-chair': ['회장', '노래방과 부스에서 한 줄씩.'],
 'ep05-harin': ['하린', '최종 심사를 함께 본 짝. 마지막 줄은 무대감독에게 묻는다.'],
 'ep05-jung': ['정 실장', '셋째부터 다섯째 줄은 합격 전화다. 넷째와 다섯째는 고른 꿈에 따라 하나만 나온다.'],
 'ep05-seoha': ['서하', '부스의 장부를 맡는다.'],
 'ep05-customer': ['부스 손님', '3화 카페 손님과 같은 목소리.'],
 'ep05-stage': ['무대감독', '4학년. 무전기를 차고 공연장 입구와 무대 뒤를 맡는다.'],
 'ep05-audience': ['관객', '줄마다 다른 사람이다. 첫 줄은 옆 줄 손님, 둘째와 셋째는 표를 두고 온 손님, 나머지 셋은 입구 손님의 되묻기다.'],
 'ep05-elder': ['어르신', '손주를 보러 온 어르신. 아래 셋은 되묻기다.'],
 'ep05-office': ['국제처 담당자', '정 실장 휴대폰의 스피커 너머 목소리. 아래 셋은 되묻기다.'],
 'ep05-model': ['따라 읽는 모범 소리', '학생이 따라 읽는 소리. 방 답장 줄은 칸마다 글이 다른 것만 구웠다.'],
};

const 모든줄 = { ep04: 사화줄(), ep05: 오화줄() };

export function 모으기() {
 const 화들 = [], 없는 = [], 후보들 = [];
 for (const 화머리 of ['ep04', 'ep05']) {
  const 있는 = [];
  for (const 머리 of Object.keys(배역).filter((h) => h.startsWith(`${화머리}-`))) {
   const head = 머리.slice(5), [이름, 말씨] = 소개[머리], 제줄 = 모든줄[화머리].filter((r) => r.head === head), 표 = path.join(소리곳, `${머리}.json`);
   if (!fs.existsSync(표)) { 없는.push({ 이름: `${화머리 === 'ep04' ? '4화' : '5화'} ${이름}`, 줄수: 제줄.length }); continue; }
   const 기록 = JSON.parse(fs.readFileSync(표, 'utf8'));
   const 목소리 = 배역[머리].묶음 ? 배역[머리].묶음.map((g) => `${g.사람} ${g.이름}`).join(', ') : 배역[머리].이름;
   있는.push({ 이름, 말씨, 목소리, 줄: 제줄.map((r) => {
    const 칸 = 기록.줄.find((x) => x.번호 === r.n);
    if (!칸 || 칸.말 !== r.text) throw new Error(`${r.file}의 글이 대본과 다르다. 그 줄을 다시 굽는다`);
    return { 글: r.text, 초: 칸.초, 전화: Boolean(r.phone), 멀리: Boolean(r.far), 되묻기: r.kind === 'reask', 소리: fs.readFileSync(path.join(소리곳, r.file)).toString('base64') };
   }) });
  }
  화들.push({ 이름: 화머리 === 'ep04' ? '4화' : '5화', 있는 });
 }
 for (const 머리 of Object.keys(후보)) {
  const 표 = path.join(후보곳, 머리, '후보표.json');
  if (!fs.existsSync(표)) continue;
  const 잰 = JSON.parse(fs.readFileSync(표, 'utf8'));
  const 고른id = new Set(배역[머리].묶음 ? 배역[머리].묶음.map((g) => g.id) : [배역[머리].id]);
  후보들.push({ 이름: `${머리.startsWith('ep04') ? '4화' : '5화'} ${소개[머리][0]}`, 사람: Object.values(잰).map((h) => ({
   이름: h.묶음 === null || h.묶음 === undefined ? h.이름 : `${h.이름} (${배역[머리].묶음[h.묶음].사람})`, 고름: 고른id.has(h.id), 잰: `받아쓰기 ${h.맞은줄}/${h.줄수} · 1초에 ${h.빠르기}자 · 기본음 ${h.기본음}Hz · 엉킴 ${h.엉킴}%`,
   줄: h.줄.filter((l) => fs.existsSync(l.파일)).map((l) => ({ 글: l.말, 초: l.초, 소리: fs.readFileSync(l.파일).toString('base64') })),
  })) });
 }
 return { 화들, 없는, 후보들 };
}

const 안전 = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const 초글 = (s) => `${s.toFixed(1)}초`;

export function 쪽({ 화들, 없는, 후보들 }) {
 let k = 0, 절 = 0;
 const 표시 = (줄) => `${줄.전화 ? '<small>전화</small>' : ''}${줄.멀리 ? '<small>멀리</small>' : ''}${줄.되묻기 ? '<small>되묻기</small>' : ''}`;
 const 줄칸 = (줄) => `<li><button class="line" data-k="${k++}"><span class="mark" aria-hidden="true"></span><span class="text">${안전(줄.글)}${표시(줄)}</span><span class="sec">${초글(줄.초)}</span><i></i></button></li>`;
 const 차례 = (n) => (n > 1 ? `<button class="more" data-from="${k}" data-to="${k + n - 1}">차례로 듣기</button>` : '');
 const 역칸 = (역) => { const i = 절++; return `
  <section class="role" aria-labelledby="r${i}">
   <header><h2 id="r${i}">${안전(역.이름)}</h2><p>${안전(역.말씨)}</p><p class="voice">목소리 ${안전(역.목소리)}</p>${차례(역.줄.length)}</header>
   <ol>${역.줄.map(줄칸).join('')}</ol>
  </section>`; };
 const 화칸 = 화들.filter((화) => 화.있는.length).map((화) => `  <p class="part">${화.이름}</p>${화.있는.map(역칸).join('')}`).join('\n');
 const 견줌 = 후보들.map((역) => { const i = 절++; return `
  <section class="role" aria-labelledby="c${i}">
   <header><h2 id="c${i}">${안전(역.이름)} 후보</h2><p>${역.사람.length}개의 목소리에 같은 줄을 읽혔습니다.</p></header>
   <div>${역.사람.map((h) => `<div class="cand"><h3>${안전(h.이름)}${h.고름 ? '<small>고름</small>' : ''}</h3><p class="voice">${안전(h.잰)}</p>${차례(h.줄.length)}<ol>${h.줄.map(줄칸).join('')}</ol></div>`).join('')}</div>
  </section>`; }).join('');
 const 놓은 = 화들.flatMap((화) => 화.있는);
 const 줄수 = 놓은.reduce((n, r) => n + r.줄.length, 0), 합 = 놓은.flatMap((r) => r.줄).reduce((n, l) => n + l.초, 0), 기다림 = 없는.reduce((n, r) => n + r.줄수, 0);
 const 모든줄 = [...놓은.flatMap((r) => r.줄.map((l) => ({ 누구: r.이름, 글: l.글, 소리: l.소리 }))), ...후보들.flatMap((r) => r.사람.flatMap((h) => h.줄.map((l) => ({ 누구: `${r.이름} 후보 ${h.이름}`, 글: l.글, 소리: l.소리 }))))];
 return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SYNK LEVEL 4화 5화 목소리</title>
<style>
:root{--ink:#0b0b0b;--sub:#6a6a6a;--line:#e4e4e4;--soft:#f5f5f5}
*{box-sizing:border-box}
html,body{margin:0;background:#fff;color:var(--ink);font-family:"SUIT Variable",SUIT,sans-serif;-webkit-font-smoothing:antialiased}
button{font:inherit;color:inherit;background:none;border:0;padding:0;text-align:left;cursor:pointer}
button:focus-visible{outline:2px solid var(--ink);outline-offset:-2px}
.top{position:sticky;top:0;z-index:2;background:#fff;border-bottom:1px solid var(--line)}
.top>div{max-width:1120px;margin:0 auto;padding:18px 32px;display:flex;align-items:center;gap:24px}
h1{margin:0;font-size:20px;font-weight:800;letter-spacing:-.03em;white-space:nowrap}
.now{flex:1;min-width:0;color:var(--sub);font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.all{flex:none;min-width:116px;height:44px;padding:0 20px;background:var(--ink);color:#fff;font-size:15px;font-weight:700;text-align:center}
main{max-width:1120px;margin:0 auto;padding:0 32px 96px}
.part{margin:56px 0 0;padding-bottom:14px;border-bottom:1px solid var(--ink);font-size:14px;font-weight:700;letter-spacing:-.01em}
.role{display:grid;grid-template-columns:280px 1fr;gap:40px;padding:40px 0;border-bottom:1px solid var(--line)}
h2{margin:0 0 10px;font-size:30px;font-weight:800;letter-spacing:-.04em;line-height:1.15}
h3{margin:0;font-size:19px;font-weight:800;letter-spacing:-.03em}
h3 small,.text small{margin-left:10px;padding:2px 7px;border:1px solid var(--ink);font-size:12px;font-weight:700;vertical-align:2px;letter-spacing:0}
.text small{border-color:var(--line);color:var(--sub);font-weight:600}
header p{margin:0;font-size:15px;line-height:1.55;color:var(--sub);word-break:keep-all}
.voice{margin:6px 0 0;font-size:13px;color:var(--sub);font-variant-numeric:tabular-nums}
.more{margin-top:16px;height:40px;padding:0 16px;border:1px solid var(--ink);font-size:14px;font-weight:700}
.cand+.cand{margin-top:36px}
.cand .more{margin:12px 0 4px;height:34px;font-size:13px}
ol{list-style:none;margin:0;padding:0}
li+li{border-top:1px solid var(--line)}
.line{position:relative;display:grid;grid-template-columns:20px 1fr auto;gap:14px;align-items:start;width:100%;padding:15px 12px;line-height:1.5}
.line:hover{background:var(--soft)}
.mark{width:0;height:0;margin:6px 0 0 4px;border-left:10px solid var(--ink);border-top:6px solid transparent;border-bottom:6px solid transparent}
.text{font-size:17px;word-break:keep-all;letter-spacing:-.01em}
.sec{padding-top:2px;font-size:13px;color:var(--sub);font-variant-numeric:tabular-nums}
.line i{position:absolute;left:0;bottom:-1px;height:2px;width:0;background:var(--ink)}
.line.on{background:var(--soft)}
.line.on .text{font-weight:700}
.line.on.going .mark{width:10px;height:12px;border:0;border-left:3px solid var(--ink);border-right:3px solid var(--ink)}
.wait{padding:40px 0;color:var(--sub);font-size:15px;line-height:1.7;word-break:keep-all}
.wait b{display:block;color:var(--ink);font-weight:700}
@media(max-width:760px){
 .top>div{padding:12px 16px;gap:14px;flex-wrap:wrap}
 h1{flex:1;font-size:18px}
 .now{order:3;flex-basis:100%;font-size:14px;min-height:20px}
 .all{min-width:104px;padding:0 14px}
 main{padding:0 16px 72px}
 .role{grid-template-columns:1fr;gap:16px;padding:30px 0}
 h2{font-size:26px}
 ol{margin:0 -12px}
 .text{font-size:16px}
}
</style></head><body>
<div class="top"><div><h1>SYNK LEVEL 4화 5화 목소리</h1><div class="now" aria-live="polite">${놓은.length}명의 ${줄수}줄, 모두 ${Math.floor(합 / 60)}분 ${Math.round(합 % 60)}초</div><button class="all">모두 듣기</button></div></div>
<main>${화칸}
${기다림 ? `  <p class="wait"><b>아직 비어 있는 ${기다림}줄</b>${안전(없는.map((r) => `${r.이름} ${r.줄수}줄`).join(', '))}. 굽고 나면 이 쪽을 다시 짓습니다.</p>` : ''}
${후보들.length ? `  <p class="part">새 역을 고를 때 견준 목소리</p>${견줌}` : ''}</main>
<script>
const 줄=${JSON.stringify(모든줄)};
const 칸=[...document.querySelectorAll('.line')],지금=document.querySelector('.now'),모두=document.querySelector('.all'),첫글=지금.textContent,귀=new Audio(),본줄=${줄수};
let 자리=-1,끝자리=-1;
const 그리기=()=>{const 도는=자리>=0&&!귀.paused;칸.forEach((b,i)=>{b.classList.toggle('on',i===자리);b.classList.toggle('going',i===자리&&도는);if(i!==자리)b.querySelector('i').style.width=0;});
 지금.textContent=자리<0?첫글:줄[자리].누구+' 「'+줄[자리].글+'」';모두.textContent=도는?'멈추기':자리<0?'모두 듣기':'이어 듣기';};
const 틀기=(k,끝=k)=>{자리=k;끝자리=끝;귀.src='data:audio/mpeg;base64,'+줄[k].소리;귀.play().catch(()=>{});그리기();const r=칸[k].getBoundingClientRect();if(r.top<120||r.bottom>innerHeight-20)칸[k].scrollIntoView({block:'center'});};
const 멈춤이어=()=>{if(자리<0)틀기(0,Math.max(0,본줄-1));else if(귀.paused)귀.play();else 귀.pause();};
칸.forEach((b,i)=>b.onclick=()=>i===자리&&!귀.ended?멈춤이어():틀기(i));
document.querySelectorAll('.more').forEach(b=>b.onclick=()=>틀기(+b.dataset.from,+b.dataset.to));
모두.onclick=멈춤이어;
귀.onplay=귀.onpause=그리기;
귀.ontimeupdate=()=>{if(자리>=0&&귀.duration)칸[자리].querySelector('i').style.width=귀.currentTime/귀.duration*100+'%';};
귀.onended=()=>{if(자리<끝자리)setTimeout(()=>틀기(자리+1,끝자리),500);else{자리=-1;그리기();}};
addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||e.altKey)return;if(e.key===' '){e.preventDefault();멈춤이어();}
 else if(e.key==='ArrowDown'&&자리<줄.length-1){e.preventDefault();틀기(자리+1,Math.max(끝자리,자리+1));}
 else if(e.key==='ArrowUp'&&자리>0){e.preventDefault();틀기(자리-1,끝자리);}});
</script></body></html>
`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
 const 인자 = process.argv.slice(2), 포트 = 인자[0] === '--포트' ? Number(인자[1]) : 0;
 if (인자.length && !(Number.isInteger(포트) && 포트 > 0 && 포트 < 65536 && 인자.length === 2)) { console.error('쓰는 법: node 들어보기.mjs [--포트 8124]'); process.exit(2); }
 const 모음 = 모으기();
 fs.writeFileSync(낼곳, 글꼴심기(쪽(모음)));
 const 놓은 = 모음.화들.flatMap((화) => 화.있는);
 console.log(`${낼곳}\n${놓은.length}명 ${놓은.reduce((n, r) => n + r.줄.length, 0)}줄, 후보 ${모음.후보들.reduce((n, r) => n + r.사람.length, 0)}명을 담았다. 아직 없는 역: ${모음.없는.map((r) => `${r.이름} ${r.줄수}줄`).join(', ') || '없음'}`);
 if (포트) http.createServer((요, 답) => { 답.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); 답.end(fs.readFileSync(낼곳)); }).on('error', (e) => { console.error(`${포트}번 포트를 열지 못했다(${e.code}). 다른 번호를 준다`); process.exit(1); }).listen(포트, '127.0.0.1', () => console.log(`http://127.0.0.1:${포트}/`));
}
