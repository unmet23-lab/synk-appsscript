// Chrome의 모든 요청을 로컬 파일 또는 빈 응답으로 처리한다. 설문 접수 시각은 시험값이다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { 화면앱, 화면HTML, 행동모듈, 새출력자리, 화면규칙 } from './공개사본.mjs';

const { values: 옵션 } = parseArgs({
  options: Object.fromEntries(['관용구후보', '업무후보', '업무원본', '진단후보', '유학후보', '유학원본', '모의시험후보', '이름후보', '방문자산', '행파일'].map(k => [k, { type: 'string' }]))
});
const 기존시험 = Boolean(옵션.관용구후보 || 옵션.업무후보 || 옵션.업무원본);
const 유학시험 = Boolean(옵션.유학후보 || 옵션.유학원본);
if ((기존시험 && (!옵션.관용구후보 || Boolean(옵션.업무후보) === Boolean(옵션.업무원본))) ||
    (옵션.유학후보 && 옵션.유학원본) || (!기존시험 && !옵션.진단후보 && !유학시험 && !옵션.모의시험후보 && !옵션.이름후보) || !옵션.방문자산) {
  throw Error('[--관용구후보 <후보 루트> (--업무후보 <SHIFT 후보 루트> 또는 --업무원본 <인계본 임시 시험>)] [--진단후보 <광고 진단 후보 루트>] [--유학후보 <유학 확인 후보 루트> 또는 --유학원본 <experiences/study-cost-check>] [--모의시험후보 <TOPIK 모의시험 후보 루트>] [--이름후보 <몽골어 이름 카드 후보 루트>] --방문자산 <공개 visit-count.js 사본> [--행파일 <새 시험 JSON>]');
}
if (기존시험) console.log(옵션.업무후보 ? 'SHIFT 공개 후보를 읽습니다.' : 'SHIFT 인계본의 행동을 임시로 시험합니다.');
if (옵션.진단후보) console.log('광고 진단 공개 후보도 읽습니다.');
if (유학시험) console.log(옵션.유학후보 ? '유학 확인 공개 후보를 읽습니다.' : '유학 확인 원본에 공개 사본 변환을 입혀 시험합니다.');
if (옵션.모의시험후보) console.log('TOPIK 모의시험 공개 후보를 읽습니다.');
const 한글이름 = '/korean/name/';
const 견적양식주소 = 'https://docs.google.com/forms/d/e/1FAIpQLSc4Z1BdhPxMi0bWP7enSganI4xCIsTcCxRJ8EpxiWRxyVfsIg/formResponse';
const 관용구 = '/korean/idioms/', 업무 = '/shift/ai-one-task/', 진단 = '/studio/fit/', 유학 = '/study-abroad/check/', 모의시험 = '/korean/topik-mock/';
// 공개 후보 루트를 직접 받는 화면. 등록표(화면규칙)에 있는 화면만 받는다.
const 후보루트 = new Map([[관용구, 옵션.관용구후보], [업무, 옵션.업무후보], [진단, 옵션.진단후보], [유학, 옵션.유학후보], [모의시험, 옵션.모의시험후보], [한글이름, 옵션.이름후보]]);
const 원본루트 = new Map([[업무, 옵션.업무원본], [유학, 옵션.유학원본]]);
for (const 쪽 of 후보루트.keys()) if (!화면규칙.has(쪽)) throw Error('등록되지 않은 화면입니다: ' + 쪽);
const 방문js = fs.readFileSync(옵션.방문자산, 'utf8').replaceAll('\r\n', '\n');
if (!createHash('sha256').update(방문js).digest('hex').startsWith('37cff7e301e4')) {
  throw Error('현재 후보의 visit-count.js와 다른 판입니다.');
}
const 행파일 = 옵션.행파일 ? 새출력자리(옵션.행파일) : null;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.css': 'text/css', '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg' };

// SHIFT 화면 자산이 미완성이어도 실제 복사 함수의 동작은 시험할 수 있다.
// 누락 파일은 404로 응답한다. 이런 응답은 공개 후보 생성기의 필수 파일 검사를 대신하지 않는다.
function 화면응답(쪽, 이름) {
  const 후보 = 후보루트.get(쪽);
  if (후보) {
    const 파일 = path.join(후보, 쪽.slice(1), 이름);
    return fs.existsSync(파일) ? fs.readFileSync(파일) : null;
  }
  if (이름 === 'core-action.mjs') return 행동모듈(쪽);
  if (쪽 === 유학 && !화면규칙.get(유학).필수파일.includes(이름)) return null;
  const 파일 = path.join(원본루트.get(쪽), 이름);
  if (!fs.existsSync(파일)) return null;
  const 내용 = fs.readFileSync(파일);
  if (이름 === 'app.js') return 화면앱(쪽, 내용.toString('utf8'));
  if (이름 === 'index.html') {
    const 목록 = 쪽 === 업무 ? new Set(['app.js', 'style.css', 'assets/suit-one-task.woff2']) : new Set(화면규칙.get(쪽).필수파일);
    return 화면HTML(내용.toString('utf8'), 목록, 쪽);
  }
  return 내용;
}

// 모의시험: 영역 하나(TOPIK I 읽기 40문항)를 고르고 실전을 끝까지 풀어 결과를 연다. 결과가 열리기 전에는 행동이 0건이어야 한다.
const 모의읽기고르기 = async page => {
  await page.getByRole('button', { name: 'TOPIK I', exact: true }).click();
  await page.locator('[data-key$="-reading"]').first().click();
};
async function 모의실전(page, 행동수) {
  // 결과 버튼을 누르기 전에는 송신 모듈(core-action.mjs)을 부르기조차 하지 않아야 한다. 동적 import가 진행 중인 송신도 잡도록 요청을 센다.
  const 행동모듈요청 = [];
  const 요청보기 = 요청 => { if (new URL(요청.url()).pathname.endsWith('/core-action.mjs')) 행동모듈요청.push(요청.url()); };
  page.on('request', 요청보기);
  try {
    await 모의실전흐름(page, 행동수, 행동모듈요청);
  } finally {
    page.off('request', 요청보기);
  }
}
async function 모의실전흐름(page, 행동수, 행동모듈요청) {
  await 모의읽기고르기(page);
  for (const 칸 of ['start', 'guide-go', 'ready-go']) await page.locator(`[data-key="${칸}"]`).click();
  const 번호들 = (await page.locator('.desk .omr [data-key$="-0"]').evaluateAll(칸들 => 칸들.map(칸 => 칸.dataset.key))).filter(칸 => 칸.startsWith('omr-false-'));
  assert.equal(번호들.length, 40);
  for (const [i, 칸] of 번호들.entries()) await page.locator(`[data-key="${칸.replace(/-0$/, '-' + (i % 4))}"]`).click();
  assert.equal(await page.locator('.desk .omr [aria-pressed="true"]').count(), 40);
  await page.locator('[data-key="submit"]').click();
  await page.locator('.dialog .go.small').click();
  await page.locator('[data-key="closed-go"]').waitFor();
  // 제출 확인 직후 일찍 시작한 송신(진행 중인 동적 import · 설문 요청)이 끝날 틈을 준 뒤에 0건을 본다.
  await page.evaluate(() => new Promise(r => setTimeout(r, 250)));
  await page.waitForLoadState('networkidle');
  assert.deepEqual(행동모듈요청, [], '결과를 열기 전에 송신 모듈을 불렀습니다.');
  assert.equal(행동수(), 0);
  assert.equal(await page.evaluate(() => window.행동시험완료수), 0);
  await page.locator('[data-key="closed-go"]').click();
  await page.locator('.result').waitFor();
}
// 연습 끝까지 풀기와 저장된 결과 다시 열기. 둘 다 행동을 더 보내지 않는다(부르는 쪽이 설문 건수를 본다).
// 연습은 첫 문항부터 마지막 문항(p-next가 없어지고 p-again이 나오는 끝)까지 모두 답을 누르고, 끝 문항 답을 누른 뒤에도
// 송신 모듈을 부르지 않고 완료 행동이 0건인지 본다(마지막 문항 클릭이 실전 완료처럼 행동을 보내는 회귀를 잡는다).
async function 모의연습과재열람(page) {
  await page.reload();
  await 모의읽기고르기(page);
  await page.locator('[data-key="last"]').click();
  await page.locator('.result').waitFor();
  await page.waitForTimeout(500);
  await page.reload();
  await 모의읽기고르기(page);
  const 행동모듈요청 = [];
  const 요청보기 = 요청 => { if (new URL(요청.url()).pathname.endsWith('/core-action.mjs')) 행동모듈요청.push(요청.url()); };
  page.on('request', 요청보기);
  try {
    await page.locator('[data-key="start-practice"]').click();
    // 연습 문항마다 고를 답이 나타날 때까지 기다렸다 누른다(없으면 Playwright 시간 초과로 멈춘다).
    const 답누르기 = () => page.locator('.practice .choices button').first().click({ timeout: 10000 });
    await 답누르기();
    // 다음 버튼이 비활성화되지 않는 깨진 후보에서 멈추지 않도록 상한을 둔다(읽기 영역 한 벌은 40문항).
    const 최대연습 = 120;
    for (let 횟수 = 0; await page.locator('[data-key="p-next"]:not([disabled])').count(); 횟수++) {
      if (횟수 >= 최대연습) throw new Error('연습 다음 버튼이 최대 횟수 안에 끝나지 않았습니다.');
      await page.locator('[data-key="p-next"]').click();
      await 답누르기();
    }
    // 끝 문항(p-again)에 닿았고 그 문항의 답까지 눌렀다. 진행 중인 송신이 끝날 틈을 준 뒤 0건을 본다.
    await page.locator('[data-key="p-again"]').waitFor();
    await page.waitForTimeout(500);
    await page.waitForLoadState('networkidle');
    assert.deepEqual(행동모듈요청, [], '연습 마지막 문항에서 송신 모듈을 불렀습니다.');
    assert.equal(await page.evaluate(() => window.행동시험완료수), 0, '연습 마지막 문항에서 완료 행동을 보냈습니다.');
  } finally {
    page.off('request', 요청보기);
  }
}

// 대조: 사본의 connect-src를 원래 값('self')으로 되돌리면 같은 흐름에서 방문과 행동이 모두 0건이어야 한다.
async function 화면시험(browser, 쪽, 모드, 접속경로 = 쪽, 대조 = false) {
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
    serviceWorkers: 'block',
    ...(쪽 === 유학 ? { locale: 'ko-KR' } : {})
  });
  const 기록들 = [], 견적요청들 = [], 오류들 = [], 막힌글 = [];
  try {
    await context.addInitScript(설정 => {
      Object.defineProperty(navigator, 'webdriver', { get: () => false });
      Object.defineProperty(navigator, 'globalPrivacyControl', { get: () => 설정 === 'GPC' });
      window.복사허용 = false;
      window.행동시험완료수 = 0;
      Object.defineProperty(navigator, 'clipboard', { value: {
        writeText: async () => { if (!window.복사허용) throw Error('시험용 복사 거절'); }
      } });
      document.execCommand = () => false;
      // 광고 진단의 의뢰서 링크는 새 탭을 막고 클릭 처리(복사)만 돌린다.
      document.addEventListener('click', e => { if (e.target.closest?.('a.request')) e.preventDefault(); }, true);
    }, 모드);
    await context.route('**/*', async route => {
      const 요청 = route.request(), url = new URL(요청.url());
      if (요청.url() === 견적양식주소) {
        assert.equal(요청.method(), 'POST');
        const 칸 = new URLSearchParams(요청.postData() || '');
        assert.deepEqual([...칸.keys()].sort(), ['emailAddress', 'entry.1000387687', 'entry.1372278933', 'entry.1425474537', 'fvv', 'pageHistory']);
        견적요청들.push(칸);
        return route.fulfill({ status: 200, body: '' });
      }
      if (url.hostname === 'docs.google.com' && url.pathname.endsWith('/formResponse')) {
        const 칸 = new URLSearchParams(요청.postData() || '');
        assert.equal(요청.method(), 'POST');
        assert.deepEqual([...칸.keys()], ['entry.1246660192']);
        기록들.push(JSON.parse(칸.get('entry.1246660192')));
        return route.fulfill({ status: 200, body: '' });
      }
      if (url.origin !== 'https://synk.im') return route.abort();
      if (url.pathname === '/assets/v10/visit-count.js') return route.fulfill({ contentType: MIME['.js'], body: 방문js });
      const 이름 = url.pathname.slice(쪽.length) || 'index.html';
      if (!url.pathname.startsWith(쪽) || !/^[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)*$/.test(이름) || 이름.includes('..')) return route.abort();
      let body = 화면응답(쪽, 이름);
      if (대조 && 이름 === 'index.html') {
        const 글 = body.toString('utf8');
        assert.equal(글.split(' https://docs.google.com;').length, 2);
        body = 글.replace(' https://docs.google.com;', ';');
      }
      if (body === null) {
        if (쪽 !== 업무 || 옵션.업무후보) 오류들.push('후보 파일 누락 ' + 이름);
        return route.fulfill({ status: 404, body: '' });
      }
      // 송신 Promise가 끝났을 때만 시험에 알린다. 실제 모듈의 바이트와 동작은 원본 URL의 별칭에서 그대로 제공한다.
      if (이름 === 'core-action.mjs' && !url.searchParams.has('qa-original')) {
        url.searchParams.set('qa-original', '1');
        return route.fulfill({ contentType: MIME['.mjs'], body:
          'import {sendCoreAction as send} from ' + JSON.stringify(url.href) + ';\n' +
          'export async function sendCoreAction() { try { return await send(...arguments); } finally { window.행동시험완료수++; } }'
        });
      }
      return route.fulfill({ contentType: MIME[path.extname(이름)], body });
    });

    const page = await context.newPage();
    page.on('pageerror', e => 오류들.push(e.message));
    page.on('console', m => {
      if (/Content Security Policy/i.test(m.text())) 막힌글.push(m.text());
      else if (쪽 === 모의시험 && m.type() === 'error' && !대조) 오류들.push(m.text());
    });
    const 접미사 = { 정상: '', GPC: '', 내부점검: '?from=qa', 끄기: '?nocount=1' }[모드];
    await page.goto('https://synk.im' + 접속경로 + 접미사);
    const 행동수 = () => 기록들.filter(r => r.판 === 'action-v1').length;
    const 안정 = () => page.waitForLoadState('networkidle');
    const 성공확인 = async (누르기) => {
      assert.equal(await page.evaluate(() => window.행동시험완료수), 0);
      await 누르기();
      await page.waitForFunction(() => window.행동시험완료수 >= 1, null, { timeout: 10000 });
      assert.equal(await page.evaluate(() => window.행동시험완료수), 1);
      await 안정();
    };
    let 첫화면기록;
    if (쪽 === 한글이름) {
      await page.locator('#name').fill('Анужин');
      await page.locator('#choices button').click();
      await 안정();
      assert.equal(행동수(), 0);
      await 성공확인(() => page.locator('#save').click());
      await page.locator('#card').waitFor();
      await page.locator('#save').click();
      await page.waitForFunction(() => window.행동시험완료수 >= 2);
      await 안정();
      assert.equal(행동수(), 모드 === '정상' ? 1 : 0);
      // openGift가 새 탭 이동을 막고 화면 안 견적 칸을 펼치며, 다시 눌러도 접지 않고 새 탭도 열지 않는다.
      const 견적 = page.locator('#gift-quote');
      assert.equal(await 견적.getAttribute('target'), '_blank');
      assert.ok(((await 견적.getAttribute('rel')) || '').split(/\s+/).includes('noopener'), '견적 링크 rel=noopener');
      await 견적.click();
      const 견적칸 = page.locator('#gift-panel');
      await 견적칸.waitFor();
      await 견적.click();
      assert.equal(await 견적칸.isVisible(), true);
      await page.waitForFunction(() => window.행동시험완료수 >= 4);
      await 안정();
      assert.equal(행동수(), 모드 === '정상' ? 2 : 0);
      assert.equal(context.pages().length, 1);
      await page.locator('#gift-email').fill('mn-buyer@example.com');
      await page.locator('#gift-budget').fill('50000');
      const 통화칸 = page.locator('#gift-currency');
      if (await 통화칸.evaluate(el => el.tagName === 'SELECT')) await 통화칸.selectOption('MNT');
      else await 통화칸.fill('MNT');
      const 선물날짜 = await page.evaluate(() => {
        const d = new Date();
        d.setHours(12, 0, 0, 0);
        d.setDate(d.getDate() + 14);
        const y = String(d.getFullYear()).padStart(4, '0');
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
      });
      await page.locator('#gift-date').fill(선물날짜);
      await page.locator('#gift-consent').check();
      await page.locator('#gift-submit').click();
      await page.locator('#gift-sent').waitFor();
      await page.waitForFunction(() => window.행동시험완료수 >= 5);
      await 안정();
      assert.equal(견적요청들.length, 1);
      assert.equal(행동수(), 모드 === '정상' ? 3 : 0);
      const 링크 = page.locator('#reserve');
      assert.equal(await 링크.evaluate(a => a.href), 'https://synk.im/reserve/?from=name-hangul&lang=mn');
      await 링크.evaluate(a => a.addEventListener('click', e => e.preventDefault()));
      await 링크.click();
      await 링크.click();
      await page.waitForFunction(() => window.행동시험완료수 >= 7);
    } else if (쪽 === 모의시험) {
      await 모의실전(page, 행동수);
      await page.waitForFunction(() => window.행동시험완료수 >= 1, null, { timeout: 10000 });
      await 안정();
      assert.equal(행동수(), 모드 === '정상' && !대조 ? 1 : 0);
      첫화면기록 = [...기록들];
      await 모의연습과재열람(page);
      // 다시 연 쪽마다 완료 수는 0부터다. 행동 송신이 시작조차 되지 않았는지까지 본다.
      assert.equal(await page.evaluate(() => window.행동시험완료수), 0);
      assert.equal(행동수(), 모드 === '정상' && !대조 ? 1 : 0);
    } else if (쪽 === 관용구) {
      for (let i = 0; i < 3; i++) {
        const 답누르기 = () => page.locator('button.pick').first().click();
        if (i === 2) await 성공확인(답누르기); else await 답누르기();
        if (i < 2) {
          await 안정();
          assert.equal(행동수(), 0);
          await page.getByRole('button', { name: /다음 문제/ }).click();
        }
      }
      await 안정();
      assert.equal(행동수(), 모드 === '정상' ? 1 : 0);
      await page.getByRole('button', { name: /오늘 결과 보기/ }).click();
      await 안정();
      첫화면기록 = [...기록들];
      await page.reload();
      await page.locator('section.done').waitFor();
      // 입력 없이 다시 연 화면은 보인 채 4초가 지나야 들어옴을 보낸다. 정상 모드는 수신까지, 차단 모드(끄기·내부점검·GPC)도 4초 지연 창을 넘겨 미송신을 확인한다.
      if (모드 === '정상') {
        const 기한 = Date.now() + 10000;
        while (!기록들.slice(첫화면기록.length).some(r => r.기록 === '들어옴') && Date.now() < 기한) await page.waitForTimeout(200);
      } else {
        await page.waitForTimeout(4600);
      }
    } else if (쪽 === 진단) {
      // 고르기 네 번이면 결과가 열린다. 복사 거절은 행동 0건, 주 단추와 의뢰서 링크의 성공한 복사는 각각 1건이다.
      await page.locator('[data-key="cat:product"]').click();
      await page.locator('[data-key="place:short"]').click();
      // 공개 가격이 바뀌어도 15초 영상에 해당하는 예산 구간을 선택한다.
      await page.locator('[data-key^="budget:b"]').filter({ hasText: '15초' }).click();
      await page.locator('[data-key="feel:hook"]').click();
      await page.locator('#memo').waitFor({ state: 'attached' });
      const 복사 = page.getByRole('button', { name: '준비 메모 복사하기' });
      await 복사.click();
      await page.locator('.copy-note.warn').waitFor();
      await 안정();
      assert.equal(행동수(), 0);
      assert.equal(await page.evaluate(() => window.행동시험완료수), 0);
      await page.evaluate(() => { window.복사허용 = true; });
      await 성공확인(() => 복사.click());
      await page.locator('.copy-note.ok').waitFor();
      // 의뢰서 링크: 실제 주소와 새 탭 속성을 확인한다(외부 접속은 위 route와 click 막기로 로컬에서 끊는다).
      const 의뢰 = page.getByRole('link', { name: '준비 메모 복사하고 의뢰서 열기' });
      assert.deepEqual(await 의뢰.evaluate(a => [a.matches('a.request'), a.getAttribute('href'), a.getAttribute('target')]),
        [true, 'https://workspace.synk.im/pulse-app/?start=request&fit_group=product&fit_channel=shorts&fit_pkg=s15&fit_win=impact', '_blank']);
      assert.ok(((await 의뢰.getAttribute('rel')) || '').split(/\s+/).includes('noopener'), '의뢰서 링크 rel=noopener');
      // 링크의 복사가 거절되면 행동은 늘지 않고 수동 복사 안내가 열린다.
      await page.evaluate(() => {
        window.복사허용 = false;
        document.getElementById('copy-note').className = 'copy-note';
        document.getElementById('memo-details').open = false;
      });
      await 의뢰.click();
      await page.locator('.copy-note.warn').waitFor();
      assert.equal(await page.locator('#memo-details').evaluate(d => d.open), true, '링크 복사 실패 때 메모 원문이 열린다');
      await 안정();
      assert.equal(행동수(), 모드 === '정상' ? 1 : 0);
      assert.equal(await page.evaluate(() => window.행동시험완료수), 1);
      // 링크의 복사가 성공하면 원래 탭에서 행동 1건을 더 보낸다.
      await page.evaluate(() => { window.복사허용 = true; });
      await 의뢰.click();
      await page.waitForFunction(() => window.행동시험완료수 >= 2, null, { timeout: 10000 });
      assert.equal(await page.evaluate(() => window.행동시험완료수), 2);
      await page.locator('.copy-note.ok').waitFor();
      await 안정();
      assert.equal(행동수(), 모드 === '정상' ? 2 : 0);
      assert.equal(new URL(page.url()).pathname, 접속경로);
      assert.equal(context.pages().length, 1, '시험에서는 새 탭이 실제로 열리지 않는다');
    } else if (쪽 === 유학) {
      // 고르기 세 번(과정, 급수, 자금 칩)으로 결과 화면이 열리고, 복사가 실패하면 수동 복사 칸만 보이며 행동은 보내지 않는다.
      await page.getByRole('button', { name: /학부 신입/ }).click();
      await page.getByRole('button', { name: '3급', exact: true }).click();
      await page.locator('.seg.is-chips button').first().click();
      const 복사 = page.locator('button[data-copy]');
      await 복사.waitFor();
      assert.equal(await 복사.getAttribute('data-key'), 'copy');
      assert.match(await 복사.innerText(), /내 유학 조건표 복사하기/);
      await 복사.click();
      await page.locator('.copy-note.warn').waitFor();
      await page.locator('textarea#manual').waitFor();
      await 안정();
      assert.equal(행동수(), 0);
      await page.evaluate(() => { window.복사허용 = true; });
      await 성공확인(() => 복사.click());
      await page.locator('.copy-note.ok').waitFor();
    } else {
      // 운영 화면과 이전 인계본의 버튼 문구가 다르다. 두 판의 정확한 이름만 허용한다.
      await page.getByRole('button', { name: /^(내 업무로 시작하기|내 일로 해 보기)$/ }).click();
      await page.getByRole('radio').first().click();
      await page.locator('button.task').first().click();
      const 복사 = page.getByRole('button', { name: /^(프롬프트|요청문) 복사하기$/ });
      await 복사.click();
      await page.getByRole('button', { name: /^(예시로 채우기|예시로 채워 보기)$/ }).click();
      await 복사.click();
      await page.locator('.copy-note.warn').waitFor();
      await 안정();
      assert.equal(행동수(), 0);
      await page.evaluate(() => { window.복사허용 = true; });
      await 성공확인(() => 복사.click());
      await page.locator('.copy-note.ok').waitFor();
    }
    await 안정();
    assert.deepEqual(오류들, []);
    if (대조) {
      assert.equal(기록들.length, 0);
      assert.ok(막힌글.some(글 => 글.includes('connect-src')), '원래 connect-src가 송신을 막은 기록이 있어야 합니다');
      console.log(접속경로, '대조(connect-src 원래 값)', '방문', 0, '핵심 행동', 0, 'CSP 위반', 막힌글.length);
      return [];
    }
    assert.deepEqual(막힌글, []);
    // 오래 열린 새로고침 화면은 별도의 정상 방문이다. 행동은 두 화면 모두 확인한다.
    const 집계입력 = 첫화면기록 ?? 기록들;
    if (모드 === '정상') {
      const 행동 = { 판: 'action-v1', 쪽, 행동: 화면규칙.get(쪽).행동 };
      const 기대 = 쪽 === 한글이름 ? [행동, { ...행동, 행동: 'name_hangul_gift_quote' }, { ...행동, 행동: 'name_hangul_gift_sent' }, { ...행동, 행동: 'name_hangul_to_reserve' }] : 쪽 === 진단 ? [행동, 행동] : [행동];
      assert.deepEqual(기록들.filter(r => r.판 === 'action-v1'), 기대);
      assert.deepEqual(집계입력.filter(r => r.판 === 'visit-v1' && r.기록 === '들어옴').map(r => r.쪽), [쪽]);
      const 다시들어옴 = 기록들.slice(집계입력.length).filter(r => r.기록 === '들어옴').map(r => r.쪽);
      // 새로고침한 화면(관용구)은 정상 방문 한 건을 반드시 보내야 한다. 0건이면 방문 송신이 빠진 것이다.
      // 새로고침하지 않은 화면은 첫 방문 뒤에 들어옴이 더 오면 안 된다.
      // 모의시험은 두 번(결과 다시 열기 · 연습) 새로 고치므로 정상 방문도 두 건이다.
      assert.deepEqual(다시들어옴, 쪽 === 모의시험 ? [쪽, 쪽] : 첫화면기록 ? [쪽] : []);
    } else assert.equal(기록들.length, 0);
    console.log(접속경로, 모드, '설문 요청', 기록들.length, '핵심 행동', 행동수(),
      ...(쪽 === 모의시험 ? ['첫 화면의 들어옴', 집계입력.filter(r => r.기록 === '들어옴').length, 'CSP 위반', 막힌글.length] : []));
    return [...집계입력];
  } finally { await context.close(); }
}

const browser = await chromium.launch(process.env.SYNK_PLAYWRIGHT_CHROMIUM
  ? { executablePath: process.env.SYNK_PLAYWRIGHT_CHROMIUM } : { channel: 'chrome' });
try {
  const 기록들 = [];
  for (const 쪽 of [...(기존시험 ? [관용구, 업무] : []), ...(옵션.진단후보 ? [진단] : []), ...(유학시험 ? [유학] : []), ...(옵션.모의시험후보 ? [모의시험] : []), ...(옵션.이름후보 ? [한글이름] : [])]) {
    for (const 모드 of ['정상', '끄기', '내부점검', 'GPC']) 기록들.push(...await 화면시험(browser, 쪽, 모드));
    // 이 재실행에서는 별칭을 대조한다. 예시 시트에는 위의 표준 주소 시험을 한 번씩만 넣는다.
    await 화면시험(browser, 쪽, '정상', 쪽 + 'index.html');
    if (쪽 === 모의시험) await 화면시험(browser, 쪽, '정상', 쪽, true);
  }
  if (행파일) {
    const 행들 = 기록들.map((행, i) => [new Date(Date.parse('2026-12-02T10:00:00+09:00') + i * 1000).toISOString(), JSON.stringify(행)]);
    const 임시폴더 = fs.mkdtempSync(path.join(path.dirname(행파일), '.browser-rows-'));
    const 임시파일 = path.join(임시폴더, 'rows.json');
    try {
      fs.writeFileSync(임시파일, JSON.stringify([['타임스탬프', '기록'], ...행들], null, 2));
      fs.linkSync(임시파일, 행파일);
    } finally {
      try { fs.rmSync(임시폴더, { recursive: true, force: true, maxRetries: 2 }); }
      catch (e) { console.warn('시험용 임시 파일 정리를 마치지 못했습니다.', e.code); }
    }
  }
} finally { await browser.close(); }
