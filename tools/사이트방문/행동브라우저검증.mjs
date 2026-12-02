// Chrome의 모든 요청을 로컬 파일 또는 빈 응답으로 처리한다. 설문 접수 시각은 시험값이다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { 화면앱, 화면HTML, 행동모듈, 새출력자리 } from './공개사본.mjs';

const { values: 옵션 } = parseArgs({
  options: Object.fromEntries(['관용구후보', '업무후보', '업무원본', '방문자산', '행파일'].map(k => [k, { type: 'string' }]))
});
if (!옵션.관용구후보 || Boolean(옵션.업무후보) === Boolean(옵션.업무원본) || !옵션.방문자산) {
  throw Error('--관용구후보 <후보 루트> (--업무후보 <SHIFT 후보 루트> 또는 --업무원본 <인계본 임시 시험>) --방문자산 <공개 visit-count.js 사본> [--행파일 <새 시험 JSON>]');
}
console.log(옵션.업무후보 ? 'SHIFT 공개 후보를 읽습니다.' : 'SHIFT 인계본의 행동을 임시로 시험합니다.');
const 관용구 = '/korean/idioms/', 업무 = '/shift/ai-one-task/';
const 방문js = fs.readFileSync(옵션.방문자산, 'utf8').replaceAll('\r\n', '\n');
if (!createHash('sha256').update(방문js).digest('hex').startsWith('37cff7e301e4')) {
  throw Error('현재 후보의 visit-count.js와 다른 판입니다.');
}
const 행파일 = 옵션.행파일 ? 새출력자리(옵션.행파일) : null;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.css': 'text/css', '.woff2': 'font/woff2' };

// SHIFT 화면 자산이 미완성이어도 실제 복사 함수의 동작은 시험할 수 있다.
// 누락 파일은 404로 응답한다. 이런 응답은 공개 후보 생성기의 필수 파일 검사를 대신하지 않는다.
function 화면응답(쪽, 이름) {
  const 후보 = 쪽 === 관용구 ? 옵션.관용구후보 : 옵션.업무후보;
  if (후보) {
    const 파일 = path.join(후보, 쪽.slice(1), 이름);
    return fs.existsSync(파일) ? fs.readFileSync(파일) : null;
  }
  if (이름 === 'core-action.mjs') return 행동모듈(쪽);
  const 파일 = path.join(옵션.업무원본, 이름);
  if (!fs.existsSync(파일)) return null;
  const 내용 = fs.readFileSync(파일);
  if (이름 === 'app.js') return 화면앱(쪽, 내용.toString('utf8'));
  if (이름 === 'index.html') {
    return 화면HTML(내용.toString('utf8'), new Set(['app.js', 'style.css', 'assets/suit-one-task.woff2']), 업무);
  }
  return 내용;
}

async function 화면시험(browser, 쪽, 모드, 접속경로 = 쪽) {
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
    serviceWorkers: 'block'
  });
  const 기록들 = [], 오류들 = [];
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
    }, 모드);
    await context.route('**/*', async route => {
      const 요청 = route.request(), url = new URL(요청.url());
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
      const body = 화면응답(쪽, 이름);
      if (body === null) {
        if (쪽 === 관용구 || 옵션.업무후보) 오류들.push('후보 파일 누락 ' + 이름);
        return route.fulfill({ status: 404, body: '' });
      }
      // 송신 Promise가 끝났을 때만 시험에 알린다. 실제 모듈의 바이트와 동작은 원본 URL의 별칭에서 그대로 제공한다.
      if (이름 === 'core-action.mjs' && !url.searchParams.has('qa-original')) {
        url.searchParams.set('qa-original', '1');
        return route.fulfill({ contentType: MIME['.mjs'], body:
          'import {sendCoreAction as send} from ' + JSON.stringify(url.href) + ';\n' +
          'export async function sendCoreAction() { try { return await send(); } finally { window.행동시험완료수++; } }'
        });
      }
      return route.fulfill({ contentType: MIME[path.extname(이름)], body });
    });

    const page = await context.newPage();
    page.on('pageerror', e => 오류들.push(e.message));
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
    if (쪽 === 관용구) {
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
    } else {
      await page.getByRole('button', { name: '내 일로 해 보기' }).click();
      await page.getByRole('radio').first().click();
      await page.locator('button.task').first().click();
      const 복사 = page.getByRole('button', { name: '요청문 복사하기' });
      await 복사.click();
      await page.getByRole('button', { name: '예시로 채워 보기' }).click();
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
    // 오래 열린 새로고침 화면은 별도의 정상 방문이다. 행동은 두 화면 모두 확인한다.
    const 집계입력 = 첫화면기록 ?? 기록들;
    if (모드 === '정상') {
      assert.deepEqual(기록들.filter(r => r.판 === 'action-v1'), [
        { 판: 'action-v1', 쪽, 행동: 쪽 === 관용구 ? 'idiom_daily_complete' : 'ai_one_task_copy' }
      ]);
      assert.deepEqual(집계입력.filter(r => r.판 === 'visit-v1' && r.기록 === '들어옴').map(r => r.쪽), [쪽]);
      const 다시들어옴 = 기록들.slice(집계입력.length).filter(r => r.기록 === '들어옴').map(r => r.쪽);
      if (다시들어옴.length) assert.deepEqual(다시들어옴, [쪽]);
    } else assert.equal(기록들.length, 0);
    console.log(접속경로, 모드, '설문 요청', 기록들.length, '핵심 행동', 행동수());
    return [...집계입력];
  } finally { await context.close(); }
}

const browser = await chromium.launch(process.env.SYNK_PLAYWRIGHT_CHROMIUM
  ? { executablePath: process.env.SYNK_PLAYWRIGHT_CHROMIUM } : { channel: 'chrome' });
try {
  const 기록들 = [];
  for (const 쪽 of [관용구, 업무]) {
    for (const 모드 of ['정상', '끄기', '내부점검', 'GPC']) 기록들.push(...await 화면시험(browser, 쪽, 모드));
    // 이 재실행에서는 별칭을 대조한다. 예시 시트에는 위의 표준 주소 시험을 한 번씩만 넣는다.
    await 화면시험(browser, 쪽, '정상', 쪽 + 'index.html');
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
