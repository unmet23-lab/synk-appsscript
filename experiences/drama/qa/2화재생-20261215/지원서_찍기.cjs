'use strict';
// 2화 지원서 조각을 재생 화면이 얹는 꼴(보내기와 다음으로를 받은 판)로 띄워 320, 390, 1440 너비와 세 언어에서 찍고 잰다(장 261215-LIFE-seoul-drama-ep2-play 「지원서」).
// 얹는 자리는 재생기의 겉(drama/pilot/pilot.css와 story/story.css의 .apply-sheet)을 그대로 쓴다: 휴대폰은 위 띠 아래를 가득 채우고, 넓은 화면은 가운데 세로 화면 안이며, 스크롤은 그 안에서만 돈다.
// 누운 휴대폰(844x390)은 잰 값만 남긴다.
// 저장소 루트를 이 스크립트 안의 작은 HTTP 서버로 띄운다(127.0.0.1, 빈 포트). 그림과 잰 값(잰것.json)은 화면/지원서/에 남는다. 걸림이 있으면 종료 1.
//   node experiences/drama/qa/2화재생-20261215/지원서_찍기.cjs [출력 폴더] [너비 이름,너비 이름]      너비 이름을 주면 그 너비만 본다
const path = require('node:path'), fs = require('node:fs'), http = require('node:http');
const { chromium } = require('playwright');
const { 화면시험, 닫기 } = require('../../../../tools/lib/화면시험.cjs');

const ROOT = path.resolve(__dirname, '../../../..');
const OUT = process.argv[2] || path.join(__dirname, '화면', '지원서');
const 너비들 = [{ 이름: '320', width: 320, height: 640 }, { 이름: '390', width: 390, height: 844 }, { 이름: '1440', width: 1440, height: 900 }];
const 누운폰 = { 이름: '844x390', width: 844, height: 390 }; // 잰 값만 남긴다(단추 줄이 낮은 화면을 다 덮지 않는지)
const 볼너비 = [...너비들, 누운폰].filter(x => !process.argv[3] || process.argv[3].split(',').includes(x.이름));
const 찍을판 = { ko: ['기다림', '실패', '냄_기기'], en: [], mn: ['실패_긴까닭', '냄_기기'] }; // 얹은 그대로 찍을 것. 나머지는 한 장에 모은다
const 언어들 = ['ko', 'en', 'mn'];
const 종류 = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.woff2': 'font/woff2' };

const 쪽 = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>지원서</title>
<link rel="stylesheet" class="재생기겉" href="/experiences/drama/pilot/pilot.css">
<link rel="stylesheet" class="재생기겉" href="/experiences/drama/pilot/story/story.css">
<link rel="stylesheet" href="/experiences/drama/s1/화면조각/조각.css">
<style>
#머리줄{position:absolute;inset:0 0 auto 0;height:76px;display:flex;align-items:center;padding:0 16px;font-size:13px}
#머리줄 button{min-height:32px;padding:0 10px;border:1px solid rgba(255,255,255,.3);background:none;color:inherit;font:inherit}
html.긴판,html.긴판 body{background:#fff}
html.긴판 body{display:block;height:auto;overflow:visible}
html.긴판 .app{height:auto;margin:0 auto;border-radius:0;overflow:visible;background:#fff}
html.긴판 #머리줄{display:none}
html.긴판 #자리{position:static;overflow:visible}
html.긴판 #자리 .wg-foot{position:static}
</style></head><body class="story"><div class="app"><div id="머리줄"><button type="button" id="밖">재생기의 위 띠 자리</button></div><div class="apply-sheet" id="자리" tabindex="-1"></div></div>
<script type="module">
import { 지원서띄우기 } from '/experiences/drama/s1/화면조각/지원서.mjs';
const 본 = { scenes: [{ id: 's1e01.wrap', at: 1 }], dream: 'idol' };
const 안옴 = new Promise(() => {});
// 판마다: 열 때의 기록, 미리 누를 것, 보내기의 답
const 판들 = {
  닫힘: [{ ...본 }],
  잠김: [{ ...본, call: '언니' }],
  열림: [{ ...본, call: '선배' }],
  고름: [{ ...본, call: '선배' }, [['팀', 'noctin']]],
  기다림: [{ ...본, call: '누나' }, [['내기']], 안옴],
  실패: [{ ...본, call: '누나' }, [['내기']], { result: 'failed' }],
  실패_긴까닭: [{ ...본, dream: 'actor', call: '언니' }, [['내기']], { result: 'failed', reason: '낼수없음' }],
  냄_계정: [{ ...본, call: '누나' }, [['내기']], { result: 'account', application: { call: '누나', team: 'noctin', addr: '형' } }],
  냄_기기: [{ ...본, call: '언니' }, [['내기']], { result: 'device', application: { call: '언니', team: 'rivet', addr: '언니' } }],
  이미냄: [{ ...본, dream: 'actor', call: '언니', team: 'noctin', addr: '선배' }],
};
window.판이름 = Object.keys(판들);
window.그림다받기 = async () => {
  for (const img of document.images) img.loading = 'eager';
  await Promise.all([...document.images].map(img => (img.complete ? null : new Promise(r => { img.onload = img.onerror = r; }))));
};
window.띄우기 = async (이름, 언어, { 긴판 = false, 답 } = {}) => {
  window.조각?.떼기();
  document.documentElement.lang = 언어;
  document.documentElement.classList.toggle('긴판', 긴판);
  const 자리 = document.getElementById('자리');
  자리.scrollTop = 0;
  const [기록, 누름들 = [], 정한답] = 판들[이름];
  window.보낸것 = []; window.넘어간수 = 0; window.답들 = 답 ?? [정한답];
  window.조각 = 지원서띄우기(자리, {
    저장소: { 읽기: () => 기록, 쓰기: () => { throw Error('읽기 전용 저장소에 적었다'); }, 판: () => 0 },
    언어,
    보내기: 고름 => { window.보낸것.push(고름); if (window.바쁨) requestAnimationFrame(() => { const 끝 = performance.now() + window.바쁨; while (performance.now() < 끝); }); return Promise.resolve(window.답들.length > 1 ? window.답들.shift() : window.답들[0]); },
    다음으로: () => { window.넘어간수 += 1; },
  });
  for (const [a, b] of 누름들) { window.조각.누르기(a, b); await new Promise(r => setTimeout(r, 20)); }
  await window.그림다받기();
  await document.fonts.ready;
};
window.떴음 = true;
</script></body></html>`;

function 서버() {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      let 길;
      try { 길 = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); res.end(); return; }
      if (길 === '/') { res.writeHead(200, { 'content-type': 종류['.html'] }); res.end(쪽); return; }
      const 파일 = path.join(ROOT, 길);
      if (!파일.startsWith(ROOT) || !fs.existsSync(파일) || fs.statSync(파일).isDirectory()) { res.writeHead(404); res.end('없음'); return; }
      res.writeHead(200, { 'content-type': 종류[path.extname(파일)] || 'application/octet-stream', 'cache-control': 'max-age=60' });
      fs.createReadStream(파일).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

// 쪽 안에서 잰다: 가로 넘침, 자리 밖으로 나간 것, 칸보다 넓은 글, 겹친 글, 높이가 어긋난 세 말, 깨진 그림, 다른 언어가 새어 든 글, 손가락으로 누르기에 작은 단추.
const 재기 = ([언어, 폭]) => {
  const 자리 = document.getElementById('자리'), 칸 = 자리.getBoundingClientRect(), 걸림 = [];
  if (document.documentElement.scrollWidth > 폭 || Math.abs(visualViewport.width - 폭) > 1) 걸림.push(`가로 넘침 ${document.documentElement.scrollWidth} ${visualViewport.width}`);
  if (자리.scrollWidth > 자리.clientWidth) 걸림.push(`자리 가로 넘침 ${자리.scrollWidth}/${자리.clientWidth}`);
  for (const el of 자리.querySelectorAll('*')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    if (r.right > 칸.right + 0.5 || r.left < 칸.left - 0.5) 걸림.push(`자리 밖 ${el.tagName}.${el.className}`);
    if (el.tagName !== 'IMG' && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline') 걸림.push(`글이 칸보다 넓음 ${el.tagName}.${el.className} ${el.textContent.trim().slice(0, 24)}`);
    if (el.tagName === 'BUTTON' && !el.disabled && r.height < 44) 걸림.push(`작은 단추 ${Math.round(r.height)} ${el.textContent.trim().slice(0, 24)}`);
  }
  for (const 줄 of 자리.querySelectorAll('.wg-card-room')) { // 이름표와 값이 나란히 선 줄
    const 표 = 줄.querySelector('small').getBoundingClientRect(), 값 = document.createRange();
    값.selectNodeContents(줄); 값.setStartAfter(줄.querySelector('small'));
    if (값.getBoundingClientRect().left < 표.right - 0.5) 걸림.push(`이름표와 값이 겹침 ${줄.textContent}`);
  }
  const 말높이 = [...자리.querySelectorAll('.wg-opt')].map(b => { const 말 = document.createRange(); 말.selectNodeContents(b); 말.setEndBefore(b.querySelector('small')); return Math.round(말.getBoundingClientRect().top); });
  if (new Set(말높이).size > 1) 걸림.push(`세 말의 높이가 다름 ${말높이}`);
  for (const img of 자리.querySelectorAll('img')) if (!img.complete || img.naturalWidth === 0) 걸림.push(`깨진 그림 ${img.src}`);
  const 글 = 자리.cloneNode(true);
  if (언어 !== 'ko') for (const x of 글.querySelectorAll('[lang=ko]')) x.remove();
  if (언어 !== 'ko' && /[가-힣]/.test(글.textContent)) 걸림.push(`한국어가 남음 ${글.textContent.match(/[가-힣 ]+/)[0]}`);
  if (언어 !== 'mn' && /[Ѐ-ӿ]/.test(글.textContent)) 걸림.push('몽골어가 섞임');
  return 걸림;
};

const 초점 = page => page.evaluate(() => { const a = document.activeElement; return a?.dataset?.done !== undefined ? '낸 제목' : a?.dataset?.act ? [a.dataset.act, a.dataset.arg].filter(Boolean).join(' ') : a?.id || a?.tagName; });
/** 그것이 자리 안에서 가려지지 않고 다 보이나. 네모 자리만 보지 않고 그 점의 맨 위가 그것인지 본다(아래에 붙는 단추 줄에 가릴 수 있다). */
const 보이나 = (page, 고르개) => page.evaluate(s => {
  const el = document.querySelector(`#자리 ${s}`); if (!el) return false;
  const r = el.getBoundingClientRect(), 칸 = document.getElementById('자리').getBoundingClientRect();
  if (r.top < 칸.top - 0.5 || r.bottom > 칸.bottom + 0.5) return false;
  return [r.top + 2, (r.top + r.bottom) / 2, r.bottom - 2].every(y => { const 위 = document.elementFromPoint(r.left + Math.min(r.width / 2, 40), y); return el === 위 || el.contains(위); });
}, 고르개);
/** 초점이 간 것이 얼마나 보이나(0~1). 붙는 단추 줄에 다 가린 채 초점만 가 있으면 안 된다. */
const 초점보임 = page => page.evaluate(() => {
  const el = document.activeElement, r = el.getBoundingClientRect(), n = 12;
  let 본 = 0;
  for (let i = 0; i < n; i += 1) { const 위 = document.elementFromPoint(r.left + r.width / 2, r.top + ((i + 0.5) * r.height) / n); if (위 && (el === 위 || el.contains(위))) 본 += 1; }
  return 본 / n;
});
/** 재생기의 겉 위에 얹혀도 조각의 겉이 그대로인지 본다(글꼴만 재생기를 따른다). 재생기의 규칙을 끄고 켜며 요소마다 견준다. */
async function 겉대조(page, 본것, 이름) {
  for (const 판 of await page.evaluate(() => window.판이름)) {
    await page.evaluate(p => window.띄우기(p, 'ko'), 판);
    const { 견준것, 다름 } = await page.evaluate(() => {
      const 값들 = ['display', 'opacity', 'color', 'backgroundColor', 'borderTopWidth', 'borderTopColor', 'borderLeftWidth', 'borderTopLeftRadius', 'padding', 'margin', 'fontSize', 'fontWeight', 'letterSpacing', 'lineHeight', 'textAlign', 'textTransform', 'textDecorationLine', 'textShadow', 'boxShadow', 'filter', 'cursor'];
      // 흐려지는 움직임이 있으면 규칙을 끈 바로 뒤에도 앞의 값이 읽힌다. 견주는 동안에는 움직임을 끈다.
      const 멈춤 = document.head.appendChild(Object.assign(document.createElement('style'), { textContent: '#자리 *{transition:none!important}' }));
      const 겉 = [...document.querySelectorAll('.재생기겉')].map(x => x.sheet), 끄기 = 값 => { for (const s of 겉) s.disabled = 값; };
      const 보기 = () => [...document.querySelectorAll('#자리 .wg, #자리 .wg *')].map(el => { const s = getComputedStyle(el); return { 것: el.className || el.tagName, 값: 값들.map(k => s[k]) }; });
      const 위 = 보기(); 끄기(true); const 맨 = 보기(); 끄기(false); 멈춤.remove();
      return { 견준것: 위.length, 다름: 위.flatMap((x, i) => 값들.filter((k, j) => x.값[j] !== 맨[i].값[j]).map(k => `${x.것} ${k}: ${맨[i].값[값들.indexOf(k)]} → ${x.값[값들.indexOf(k)]}`)) };
    });
    if (!견준것) 본것.걸림.push(`겉 대조 ${이름} ${판}: 견준 것이 없다`);
    for (const x of [...new Set(다름)]) 본것.걸림.push(`재생기의 겉이 조각에 닿음 ${이름} ${판}: ${x}`);
  }
}
const 초점테 = page => page.evaluate(() => { const s = getComputedStyle(document.activeElement); return { 꼴: s.outlineStyle, 굵기: parseFloat(s.outlineWidth), 색: s.outlineColor, 바탕: parseFloat(s.outlineOffset) < 0 && s.backgroundColor !== 'rgba(0, 0, 0, 0)' ? s.backgroundColor : 'rgb(255, 255, 255)' }; });

/** 자판만으로: Tab과 Enter와 Space만 눌러 고르고, 못 낸 뒤 다시 내고, 낸 화면에서 다음으로 간다. 누를 때마다 초점이 어디 있는지, 보이는지 본다. */
async function 자판만(page, 언어, 본것, 이름, 찍기) {
  const 확인 = (무엇, 값, 바람) => { if (JSON.stringify(값) !== JSON.stringify(바람)) 본것.걸림.push(`자판 ${이름} ${언어} ${무엇}: ${JSON.stringify(값)} (바람 ${JSON.stringify(바람)})`); };
  const 초점확인 = async (무엇, 바람) => {
    확인(무엇, await 초점(page), 바람);
    const 보임 = await 초점보임(page), 테 = await 초점테(page);
    if (보임 < 0.25) 본것.걸림.push(`자판 ${이름} ${언어} ${무엇}: 초점 간 것이 가려짐 ${보임.toFixed(2)}`);
    if (바람 !== '낸 제목' && (테.꼴 !== 'solid' || 테.굵기 < 2 || 테.색 === 테.바탕 || !['rgb(10, 10, 10)', 'rgb(255, 255, 255)'].includes(테.색))) 본것.걸림.push(`자판 ${이름} ${언어} ${무엇}: 초점 테가 보이지 않음 ${JSON.stringify(테)}`);
    await 찍기?.(무엇);
  };
  await page.evaluate(l => window.띄우기('닫힘', l, { 답: [{ result: 'failed', reason: '저장충돌' }, { result: 'device', application: { call: '선배', team: 'noctin', addr: '선배' } }] }), 언어);
  await page.focus('#밖');
  await page.keyboard.press('Tab'); await 초점확인('첫 칸', '부르는말 언니');
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
  await page.keyboard.press('Enter'); await 초점확인('선배를 고른 뒤', '부르는말 선배');
  await page.keyboard.press('Tab'); await 초점확인('첫째 팀', '팀 rivet');
  await page.keyboard.press('Tab'); await 초점확인('둘째 팀', '팀 noctin');
  await page.keyboard.press('Space'); await 초점확인('팀을 고른 뒤', '팀 noctin');
  await page.keyboard.press('Tab'); await 초점확인('지원서 내기', '내기');
  await page.keyboard.press('Enter'); await page.waitForSelector('#자리 [role=alert]');
  await 초점확인('못 낸 뒤', '내기');
  확인('못 한 까닭이 보임', [await 보이나(page, '[role=alert]'), await 보이나(page, '[data-act="내기"]')], [true, true]);
  await page.evaluate(l => window.조각.언어바꾸기(l), 언어 === 'ko' ? 'en' : 'ko'); 확인('언어를 바꾼 뒤', await 초점(page), '내기');
  await page.evaluate(l => window.조각.언어바꾸기(l), 언어);
  await page.waitForTimeout(450); // 답이 온 직후의 누름은 앞 누름을 두 번 누른 것으로 본다
  await page.keyboard.press('Enter'); await page.waitForSelector('#자리 [data-state="낸"]');
  await 초점확인('낸 뒤', '낸 제목');
  확인('낸 뒤에 보이는 것', [await 보이나(page, '[data-done]'), await 보이나(page, '.wg-saved'), await 보이나(page, '[data-act="다음"]')], [true, true, true]);
  await page.waitForTimeout(450);
  await page.keyboard.press('Tab'); await 초점확인('다음으로', '다음');
  await page.keyboard.press('Enter'); await page.keyboard.press('Enter');
  확인('보낸 것과 넘어간 수', await page.evaluate(() => [window.보낸것, window.넘어간수]), [[{ call: '선배', picked: 'noctin' }, { call: '선배', picked: 'noctin' }], 1]);
}

/** 손이 이어서 누른 두 번. 둘째는 화면이 첫 누름의 답을 그리느라 바쁜 사이에 눌린다(playwright의 클릭은 화면이 답할 때까지 둘째 누름을 미뤄, 손이 누른 것과 다르다). */
async function 이어두번(page, x, y) {
  const cdp = await page.context().newCDPSession(page);
  const 보내 = (type, clickCount) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount });
  const 첫째 = [보내('mousePressed', 1), 보내('mouseReleased', 1)];
  await new Promise(r => setTimeout(r, 120));
  await Promise.all([...첫째, 보내('mousePressed', 2), 보내('mouseReleased', 2)]);
  await cdp.detach();
}

/** 손가락으로: 긴 종이를 아래까지 밀어 낸 뒤에도 낸 제목과 「다음으로」가 함께 보이고, 빠르게 두 번 눌러도(답을 그리느라 화면이 바빠 둘째 누름이 늦게 처리돼도) 한 번만 보내며 낸 화면을 건너뛰지 않는다. */
async function 두번누르기(page, 본것, 이름) {
  for (const 언어 of 언어들) {
    await page.evaluate(l => window.띄우기('잠김', l, { 답: [{ result: 'device', application: { call: '언니', team: 'rivet', addr: '언니' } }] }), 언어);
    await page.evaluate(() => { const z = document.getElementById('자리'); z.scrollTop = z.scrollHeight; });
    const r = await page.evaluate(() => { const b = document.querySelector('#자리 [data-act="내기"]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
    await page.evaluate(() => { window.바쁨 = 700; });
    await 이어두번(page, r.x, r.y);
    await page.waitForTimeout(80);
    await page.evaluate(() => { window.바쁨 = 0; });
    const 값 = await page.evaluate(() => [window.보낸것.length, window.넘어간수, document.querySelector('#자리 [data-state]').dataset.state]);
    if (JSON.stringify(값) !== '[1,0,"낸"]') 본것.걸림.push(`두 번 누름 ${이름} ${언어}: ${JSON.stringify(값)}`);
    const 보임 = { 제목: await 보이나(page, '[data-done]'), 이기기: await 보이나(page, '.wg-saved'), 다음: await 보이나(page, '[data-act="다음"]') };
    if (!Object.values(보임).every(Boolean)) 본것.걸림.push(`낸 화면에서 안 보이는 것 ${이름} ${언어}: ${JSON.stringify(보임)}`);
  }
}

/** 누를 때마다 안을 새로 그린다. 이미 받은 그림이 한 프레임이라도 비어 깜빡이는지, 손가락이나 마우스로 누른 뒤에 자판용 초점 테가 생기는지 본다. */
async function 다시그리기(page, 본것, 이름) {
  await page.evaluate(() => window.띄우기('열림', 'ko'));
  await page.evaluate(() => {
    const z = document.getElementById('자리'), 안 = () => [...z.querySelectorAll('img')].filter(i => { const r = i.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && !(i.complete && i.naturalWidth); }).length;
    window.빈그림 = [];
    z.addEventListener('click', () => { window.빈그림.push(안()); let n = 0; const 다음 = () => { window.빈그림.push(안()); n += 1; if (n < 6) requestAnimationFrame(다음); }; requestAnimationFrame(다음); }, { once: true });
  });
  const r = await page.evaluate(() => { const b = document.querySelector('#자리 [data-act="팀"][data-arg="rivet"]'); b.scrollIntoView({ block: 'start' }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 40 }; });
  await page.mouse.click(r.x, r.y);
  await page.waitForTimeout(300);
  const 빈 = await page.evaluate(() => window.빈그림), 테 = await 초점테(page);
  본것.빈그림[이름] = 빈;
  if (빈.length < 7 || 빈.some(n => n > 0)) 본것.걸림.push(`다시 그릴 때 그림이 빔 ${이름}: ${빈}`);
  if (await 초점(page) !== '팀 rivet') 본것.걸림.push(`누른 뒤 초점 ${이름}: ${await 초점(page)}`);
  if (테.꼴 !== 'none') 본것.걸림.push(`마우스로 눌렀는데 초점 테가 생김 ${이름}: ${JSON.stringify(테)}`);
}

const 귀달기 = (page, 본것) => {
  page.setDefaultTimeout(20000);
  page.on('pageerror', e => 본것.걸림.push(`오류 ${e}`));
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) 본것.걸림.push(`콘솔 ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 400) 본것.걸림.push(`${r.status()} ${decodeURIComponent(r.url())}`); });
};

/** 여러 그림을 한 장에 나란히 놓는다. */
async function 한장(ctx, 장들, 폭, 칸수, 파일) {
  const 쪽하나 = await ctx.newPage();
  await 쪽하나.setViewportSize({ width: (폭 + 24) * 칸수 + 24, height: 600 });
  await 쪽하나.setContent(`<style>body{margin:0;padding:24px;background:#d9d9d9;color:#0a0a0a;font:600 14px 'Malgun Gothic',sans-serif;display:grid;grid-template-columns:repeat(${칸수},${폭}px);gap:24px;align-items:start}p{margin:0 0 8px}img{display:block;width:${폭}px}</style>${장들.map(([n, b]) => `<div><p>${n.replace('_', ' ')}</p><img src="data:image/jpeg;base64,${b}"></div>`).join('')}`);
  await 쪽하나.screenshot({ path: path.join(OUT, 파일), type: 'jpeg', quality: 80, fullPage: true, scale: 'css' });
  await 쪽하나.close();
}

화면시험({ 분: 10 }, async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = await 서버(), base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const 본것 = { 걸림: [], 잰판: 0, 빈그림: {} };
  try {
    for (const 너비 of 볼너비) {
      const 좁음 = 너비.width < 700, 재기만 = 너비 === 누운폰;
      const ctx = await browser.newContext({ viewport: { width: 너비.width, height: 너비.height }, deviceScaleFactor: 좁음 ? 2 : 1, hasTouch: 좁음 || 재기만, isMobile: 좁음 || 재기만 });
      const 종이 = await browser.newContext();
      const page = await ctx.newPage();
      귀달기(page, 본것);
      await page.goto(`${base}/`); await page.waitForFunction(() => window.떴음);
      const 판이름 = await page.evaluate(() => window.판이름);
      for (const 언어 of 언어들) {
        const 장들 = [], 자판장 = [];
        for (const 판 of 판이름) {
          await page.evaluate(([p, l]) => window.띄우기(p, l), [판, 언어]);
          for (const x of await page.evaluate(재기, [언어, 너비.width])) 본것.걸림.push(`${너비.이름} ${언어} ${판}: ${x}`);
          본것.잰판 += 1;
          if (재기만) continue;
          if (찍을판[언어].includes(판)) await page.screenshot({ path: path.join(OUT, `${너비.이름}_얹은자리_${언어}_${판}.jpg`), type: 'jpeg', quality: 82 });
          await page.evaluate(([p, l]) => window.띄우기(p, l, { 긴판: true }), [판, 언어]);
          장들.push([판, (await page.locator('#자리').screenshot({ type: 'jpeg', quality: 88 })).toString('base64')]);
        }
        const 폭 = 좁음 ? 너비.width : 440;
        if (!재기만) await 한장(종이, 장들, 폭, Math.ceil(장들.length / (좁음 ? 1 : 2)), `${너비.이름}_${언어}.jpg`);
        const 자판찍기 = 너비.이름 === '390' && 언어 === 'ko' ? async 무엇 => { 자판장.push([무엇, (await page.screenshot({ type: 'jpeg', quality: 85 })).toString('base64')]); } : null;
        await 자판만(page, 언어, 본것, 너비.이름, 자판찍기);
        if (자판장.length) await 한장(종이, 자판장, 너비.width, 자판장.length, '390_자판만으로_ko.jpg');
      }
      await 두번누르기(page, 본것, 너비.이름);
      await 다시그리기(page, 본것, 너비.이름);
      await 겉대조(page, 본것, 너비.이름);
      // 움직임 줄이기: 조각 안에 움직이는 것이 하나도 없다
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const 움직임 = await page.evaluate(() => [...document.querySelectorAll('#자리 .wg *')].filter(e => { const s = getComputedStyle(e); return (s.transitionProperty !== 'none' && s.transitionDuration.split(',').some(t => parseFloat(t) > 0)) || s.animationName !== 'none'; }).length);
      if (움직임) 본것.걸림.push(`움직임 줄이기에서도 움직임 ${움직임}`);
      await 종이.close(); await ctx.close();
      console.log(`${너비.이름}: 잰 판 ${본것.잰판}, 걸림 ${본것.걸림.length}`);
    }
    fs.writeFileSync(path.join(OUT, '잰것.json'), `${JSON.stringify({ 때: new Date().toISOString(), 너비: 볼너비.map(x => x.이름), 언어: 언어들, ...본것 }, null, 2)}\n`);
    for (const x of 본것.걸림.slice(0, 40)) console.log(`  ${x}`);
    if (본것.걸림.length) process.exitCode = 1;
  } finally {
    await 닫기(browser);
    srv.close();
  }
});
