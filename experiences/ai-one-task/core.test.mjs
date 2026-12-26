import { test } from 'node:test';
import { readFileSync } from 'node:fs';
const require_fs = () => ({ readFileSync });
import assert from 'node:assert/strict';
import { ROLES, TASKS } from './data.mjs';
import {
  tasksFor, examplesFor, fillPrompt, parseMinutes, compare, formatMinutes, minutesSince,
  emptyState, setDraft, addRun, lastRunOf, totals, streak, makeStore, pickFromSearch, openTaskState, fromSheet, ownValues,
} from './core.mjs';

const 아직안돌림 = new Set(['adCopy']);

test('직업별 모든 일이 빈칸과 예시를 갖고 복사하는 글에 입력을 반영한다', () => {
  const 나온일 = new Set();
  for (const 직업 of ROLES) {
    const 일들 = tasksFor(직업.id);
    assert.ok(일들.length);
    assert.deepEqual(일들.map(일 => 일.id), 직업.tasks);
    for (const 일 of 일들) {
      나온일.add(일.id);
      const 예시 = examplesFor(일.id, 직업.id);
      const 빈글 = fillPrompt(일.id);
      assert.deepEqual(new Set(빈글.missing), new Set(일.fields.map(칸 => 칸.key)));
      const 결과 = fillPrompt(일.id, 예시);
      assert.deepEqual(결과.missing, []);
      assert.ok(결과.text.includes('[확인 필요]'), 일.title);
      assert.ok(일.check?.trim(), 일.title);
      // 직접 돌려 본 답은 실제로 받은 글만 싣는다. 아직 돌려 보지 않은 일(adCopy)은 비워 두고 화면도 그 상자를 숨긴다
      if (!아직안돌림.has(일.id)) assert.ok(일.tried?.trim(), 일.title + ' 예시 요청에 받은 답');
      assert.equal(결과.parts.map(조각 => 조각.text).join(''), 결과.text);
      for (const 칸 of 일.fields) assert.ok(결과.text.includes(예시[칸.key]));
    }
  }
  assert.deepEqual(나온일, new Set(Object.keys(TASKS)));
  assert.deepEqual(tasksFor('없는 직업'), []);
});

test('빈 값이 있는 칸만 알려 주고 요청문 안에 입력한 줄바꿈을 담는다', () => {
  const 입력 = { topic: '  \t', reader: '내 팀', memo: '하나\r\n둘' };
  const 결과 = fillPrompt('report', 입력);
  assert.deepEqual(결과.missing, ['topic']);
  assert.deepEqual(결과.parts.filter(p => p.empty).map(p => p.field), ['topic']);
  assert.ok(결과.text.includes('하나\n둘'));
  assert.ok(fillPrompt('report', { ...입력, topic: '<보기>' }).text.includes('<보기>'));
});

test('1~600분의 직접 입력과 절약·동일·증가 세 결과를 구분한다', () => {
  for (const [입력, 기대] of [['1분', 1], [' 600 ', 600], ['', null], ['0', null],
    ['601', null], ['-3', null], ['1.5', null], ['1:30', null]]) {
    assert.equal(parseMinutes(입력), 기대);
  }
  assert.deepEqual(compare(40, 15), { kind: 'saved', diff: 25, pct: 63 });
  assert.deepEqual(compare(40, 40), { kind: 'same', diff: 0, pct: 0 });
  assert.deepEqual(compare(40, 50), { kind: 'more', diff: 10, pct: 25 });
  assert.equal(formatMinutes(80), '1시간 20분');
  assert.equal(minutesSince(10000, 70000), 1);
  assert.equal(minutesSince(10000, 69999), null);
  assert.equal(minutesSince(10000, 10000 + 601 * 60000), null);
});

test('완료하면 초안 대신 시간과 다시 쓸 칸만 남고 날짜별 연속 기록과 누적 시간을 읽는다', () => {
  const 값 = { topic: '오늘 할 일', memo: '오늘만 쓰는 글', reader: '내 팀' };
  const 초안 = setDraft(emptyState(), { role: 'office', task: 'report', values: 값, copiedAt: 40000 });
  const 기록 = { date: '2026-12-02', role: 'office', task: 'report', before: 40, after: 15, values: 값 };
  assert.deepEqual(addRun(초안, { ...기록, after: 0 }), 초안);
  const 첫날 = addRun(초안, 기록);
  assert.equal(첫날.draft, undefined);
  assert.deepEqual(첫날.kept.report, { reader: '내 팀' });
  assert.ok(!JSON.stringify(첫날).includes('오늘만 쓰는 글'));
  const 다음날 = addRun(첫날, { ...기록, date: '2026-12-03', before: 20, after: 30 });
  assert.deepEqual(totals(다음날), { count: 2, net: 15, days: 2 });
  assert.equal(lastRunOf(다음날, 'report').date, '2026-12-03');
  assert.equal(streak(다음날, '2026-12-04'), 2);
  assert.equal(streak(다음날, '2026-12-05'), 0);
});

test('저장소 접근과 쓰기 거부 뒤에도 현재 창에서 초안과 완료 기록을 유지한다', () => {
  const 거부 = () => { throw Error('저장소 거부'); };
  const 자료 = setDraft(emptyState(), { role: 'office', task: 'report', values: { reader: '내 팀' } });
  const 쓰기거부 = { getItem: () => null, setItem: (키) => { if (!키.endsWith('.probe')) 거부(); }, removeItem() {} };
  for (const 저장소 of [makeStore(거부), makeStore(쓰기거부)]) {
    assert.equal(저장소.save(자료), false);
    assert.equal(저장소.ok, false);
    assert.deepEqual(저장소.load(), 자료);
    const 완료 = addRun(저장소.load(), { date: '2026-12-02', role: 'office', task: 'report', before: 10, after: 4 });
    저장소.save(완료);
    assert.deepEqual(totals(저장소.load()), { count: 1, net: 6, days: 1 });
    저장소.clear();
    assert.deepEqual(저장소.load(), emptyState());
  }
});

test('아홉 가지 일의 요청문이 모두 적지 않은 사실과 숫자 · 이름 · 날짜 · 약속을 지어내지 말고 [확인 필요]로 두라고 말한다', () => {
  const 일들 = Object.keys(TASKS);
  assert.equal(일들.length, 9);
  for (const id of 일들) {
    const 줄 = TASKS[id].template.split('\n').find(문장 => 문장.includes('[확인 필요]'));
    assert.ok(줄, id + ' 요청문에 [확인 필요] 줄이 없습니다.');
    assert.doesNotMatch(TASKS[id].template, /(필요하면|필요\s*시|필요할 때|필요한 경우|가능하면|되도록|가급적)[^\n]*\[확인 필요\]/,
      id + ' 요청문이 [확인 필요] 표시를 선택에 맡깁니다.');
    assert.match(줄, /(적지 않은|없는) (사실|내용|항목 값)/, id + ' 요청문이 숫자나 이름이 아닌 일반 사실을 막지 않습니다.');
    assert.doesNotMatch(줄, /(메모에|가게 사실에|아래 내용에) 없는/, id + ' 요청문이 다른 입력칸을 근거 범위에서 뺍니다.');
    assert.match(줄, /지어내지 말고/, id + ' 요청문에 지어내지 말라는 금지가 없습니다.');
    const 완성 = fillPrompt(id, examplesFor(id, TASKS[id].triedRole)).text;
    for (const 낱말 of ['숫자', '이름', '날짜', '약속', '[확인 필요]']) {
      assert.ok(줄.includes(낱말), `${id} 요청문의 [확인 필요] 줄에 「${낱말}」이 없습니다.`);
      assert.ok(TASKS[id].template.includes(낱말), `${id} 틀에 「${낱말}」이 없습니다.`);
      assert.ok(완성.includes(낱말), `${id} 완성 요청문에 「${낱말}」이 없습니다.`);
    }
  }
});

test('맞춤 강의 주소: 안전한 from만 출처에 잇고, 이상한 값은 버리고 기본 출처를 쓴다', async () => {
  const { lectureLink } = await import('./core.mjs');
  const 기본 = 'https://synk.im/ai/?from=ai-one-task#curriculum';
  assert.equal(lectureLink(''), 기본);
  assert.equal(lectureLink(), 기본);
  assert.equal(lectureLink('?utm_source=x'), 기본);
  assert.equal(lectureLink('?from=threads'), 'https://synk.im/ai/?from=ai-one-task__threads#curriculum');
  assert.equal(lectureLink('?a=1&from=ig_reels-12'), 'https://synk.im/ai/?from=ai-one-task__ig_reels-12#curriculum');
  for (const 나쁨 of ['?from=javascript:alert(1)', '?from=a%20b', '?from=%3Cscript%3E', '?from=https://evil.example', '?from=', '?from=' + 'a'.repeat(41), '?from=한글', '?from=a%22onmouseover']) {
    assert.equal(lectureLink(나쁨), 기본, 나쁨);
  }
  const 긴 = lectureLink('?from=' + 'b'.repeat(40));
  const 출처 = new URL(긴).searchParams.get('from');
  assert.ok(출처.length <= 60);
  assert.match(출처, /^ai-one-task__b+$/);
  assert.equal(new URL(긴).hash, '#curriculum');
  assert.equal(lectureLink(null), 기본);
});

test('가게 사장님의 「받은 광고 영상의 업로드 문구」: 네 칸, 과장 빼기, 본문 두 안 · 해시태그 다섯 · 첫 질문 하나', () => {
  const shop = ROLES.find(r => r.id === 'shop');
  assert.ok(shop.tasks.includes('adCopy'));
  assert.equal(shop.tasks[0], 'reply', '가게 사장님의 첫 일은 그대로 자주 오는 문의 답장이다');
  const 일 = TASKS.adCopy;
  assert.equal(일.triedRole, 'shop');
  assert.equal(일.title, '받은 광고 영상의 업로드 문구');
  assert.equal(일.sub, '완성된 광고 영상의 본문 두 가지, 해시태그 다섯 개, 댓글을 부르는 첫 질문을 1분 만에 뽑아요');
  assert.deepEqual(일.fields.map(칸 => 칸.key), ['product', 'where', 'avoid', 'voice']);
  assert.equal(일.check, '제품 효능을 과장하거나 내가 적지 않은 할인·기간이 들어가지 않았는지 한 줄씩 확인해 보세요.');
  assert.equal(일.tried, undefined, '직접 돌려 본 답이 없으면 지어 넣지 않는다');
  const 글 = fillPrompt('adCopy', examplesFor('adCopy', 'shop')).text;
  for (const 낱말 of ['본문 두 가지', '해시태그 다섯 개', '댓글을 부르는 첫 질문 하나', '치료, 완치, 100% 효과, 최고', '제가 적은 사실만', '[확인 필요]']) assert.ok(글.includes(낱말), 낱말);
  assert.ok(일.fields.some(칸 => 칸.key === 일.next.field));
});

test('주소로 바로 열기: ?role=shop&task=adCopy는 그 일을, 잘못된 값은 버린다', () => {
  assert.deepEqual(pickFromSearch('?role=shop&task=adCopy'), { role: 'shop', task: 'adCopy' });
  assert.deepEqual(pickFromSearch('?task=adCopy&role=shop&from=threads'), { role: 'shop', task: 'adCopy' });
  assert.deepEqual(pickFromSearch('?task=adCopy'), { role: 'shop', task: 'adCopy' }, '직업 없이 일만 오면 그 일을 해 본 직업으로');
  assert.deepEqual(pickFromSearch('?role=office&task=adCopy'), { role: 'office', task: null }, '그 직업에 없는 일이면 직업만');
  assert.deepEqual(pickFromSearch('?role=shop&task=constructor'), { role: 'shop', task: null });
  for (const 나쁨 of ['', '?', '?role=ceo', '?role=constructor&task=adCopy', '?task=toString', '?task=__proto__', '?role=%3Cscript%3E', null, undefined, 42]) {
    assert.equal(pickFromSearch(나쁨), null, String(나쁨));
  }
});

test('쪽 아래 연결 두 줄과 직접 돌려 본 답이 없는 일의 상자 숨김', async () => {
  const fs = await import('node:fs');
  const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  assert.match(html, /<a href="\/ai\/book\/"><span>실전 AI 매뉴얼 보기<\/span><\/a>/);
  assert.match(html, /<a href="\/studio\/fit\/"><span>직접 제작이 막막한 신제품 광고 영상 무료 진단<\/span><\/a>/);
  const app = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  assert.match(app, /task\.tried \? h\('details', \{ class: 'tried-box' \}/);
  assert.match(app, /const asked = pickFromSearch\(location\.search\);/);
});

test('GA1: 보고서 초안 저장 뒤 ?role=shop&task=adCopy로 열기만 해서는 보고서 초안이 그대로 남는다', () => {
  const m = new Map();
  const storage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  const store = makeStore(() => storage);
  const 보고서 = setDraft(emptyState(), { role: 'office', task: 'report', values: { topic: '주간 매출 보고', memo: '화요일 회의 메모' }, copiedAt: 50000 });
  store.save(보고서);
  const 물음 = pickFromSearch('?role=shop&task=adCopy');
  const 열림 = openTaskState(store.load(), 물음, { hold: true });
  assert.equal(열림.held, true);
  assert.equal(열림.draft.task, 'adCopy');
  assert.equal(열림.draft.copiedAt, undefined, '다른 일의 복사 시각을 가져오지 않는다');
  assert.deepEqual(열림.state.draft, 보고서.draft);
  // 화면은 hold면 저장하지 않는다. 저장소에도 보고서 초안이 그대로다
  if (!열림.held) store.save(열림.state);
  assert.deepEqual(store.load().draft, 보고서.draft);
  // 손님이 광고 문구 칸에 실제로 적으면 그때 새 초안으로 바뀐다
  const 적음 = setDraft(store.load(), { role: 'shop', task: 'adCopy', values: { product: '우리밀 쿠키' } });
  assert.equal(적음.draft.task, 'adCopy');
  // 같은 일을 주소로 다시 열면(ChatGPT에 다녀온 때) 적던 칸과 복사 시각을 살려 저장한다
  const 같은일 = openTaskState(보고서, { role: 'office', task: 'report', values: 보고서.draft.values }, { hold: true });
  assert.equal(같은일.held, false);
  assert.deepEqual(같은일.state.draft, 보고서.draft);
  // 목록에서 고른 때(hold 아님)는 지금처럼 새 일로 바꾼다
  assert.equal(openTaskState(보고서, { role: 'shop', task: 'adCopy' }).state.draft.task, 'adCopy');
  // 초안이 없으면 hold여도 그대로 새 초안을 만든다
  assert.equal(openTaskState(emptyState(), 물음, { hold: true }).state.draft.task, 'adCopy');
  const fs = require_fs();
  const app = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  assert.match(app, /openTask\(asked\.role, asked\.task, same \? state\.draft\.values : undefined, \{ hold: true \}\);/);
  assert.match(app, /if \(!opened\.held\) \{ state = opened\.state; save\(\); \}/);
  for (const m2 of app.matchAll(/from '(\.\/[^']+)'/g)) assert.match(m2[1], /\?v=4$/, m2[1]);
});

test('Wave 4: 아홉 가지 일 모두 복사 전 전후 비교(vagueAsk, vagueProblem, structuredGain)를 갖고 화면이 .ba-mini로 그린다', async () => {
  const fs = await import('node:fs');
  assert.equal(Object.keys(TASKS).length, 9);
  for (const [id, t] of Object.entries(TASKS)) {
    assert.ok(t.beforeAfter, id);
    for (const k of ['vagueAsk', 'vagueProblem', 'structuredGain']) {
      assert.equal(typeof t.beforeAfter[k], 'string', `${id}.${k}`);
      assert.ok(t.beforeAfter[k].trim().length > 5, `${id}.${k}`);
    }
  }
  assert.equal(TASKS.report.beforeAfter.vagueAsk, '11월 광고 보고서 써 줘.');
  assert.equal(TASKS.script.beforeAfter.structuredGain, '첫 30초 질문과 입말 톤을 맞추고 내 메모 숫자만 쓰며 예상 질문 2개까지 함께 받습니다.');
  const app = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  assert.match(app, /h\('div', \{ class: 'ba-mini' \}/);
  assert.match(app, /'ba-mini-col bad'/);
  assert.match(app, /'ba-mini-col good'/);
  assert.ok(app.includes("'복사 전에 확인하는 전후 차이'"));
  assert.ok(app.includes("'그냥 짧게 물었을 때'"));
  assert.ok(app.includes("'이 구조로 복사해 넣었을 때'"));
  // 2단계 제목 바로 아래, 프롬프트 미리보기와 복사 단추 바로 위
  assert.match(app, /'2  프롬프트를 복사해 ChatGPT에 붙여 넣습니다'\),\r?\n\s*baMini\(task\),\r?\n\s*preview,\r?\n\s*copyBtn,/);
  const css = fs.readFileSync(new URL('./style.css', import.meta.url), 'utf8');
  for (const sel of ['.ba-mini {', '.ba-mini-grid {', '.ba-mini-col.bad {', '.ba-mini-col.good {', '.next-grid {']) assert.ok(css.includes(sel), sel);
  const added = css.slice(css.indexOf('/* 복사 전에 보는 전후 차이'));
  assert.ok(added.length > 100 && !/box-shadow|gradient/.test(added), '새 블록에 그림자와 그러데이션 없음');
});

test('Wave 4: 끝 화면 두 갈래(솔리오 /shift/solio/?from=ai-one-task, 아카데미 lectureLink)와 쪽 아래 솔리오 링크', async () => {
  const fs = await import('node:fs');
  const app = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  assert.match(app, /h\('div', \{ class: 'next-help next-grid' \}/);
  assert.match(app, /h\('div', \{ class: 'next-card solio' \}/);
  assert.match(app, /h\('a', \{ class: 'primary next-help-link', href: '\/shift\/solio\/\?from=ai-one-task' \}, '솔리오 PC 앱 자세히 보기'\)/);
  assert.match(app, /h\('div', \{ class: 'next-card academy' \}/);
  assert.match(app, /h\('a', \{ class: 'secondary next-help-link', href: lectureLink\(location\.search\) \}, '맞춤 AI 교육 및 출강 안내 보기'\)/);
  assert.ok(app.includes("'이 업무를 매일 자동으로 돌리려면'"));
  const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  assert.match(html, /<a href="\/shift\/solio\/"><span>반복 업무를 매일 대신 처리하는 1인 AI 사무실 앱 솔리오<\/span><\/a>/);
  assert.match(html, /<a href="\/ai\/"><span>SYNK 아카데미 AI 실무 교육 및 출강 안내<\/span><\/a>/);
  assert.equal((html.match(/<a href=/g) || []).length, 4, '기존 세 링크 + 솔리오');
  assert.ok(html.includes('./assets/suit-one-task.woff2?v=5') && html.includes('./style.css?v=6') && html.includes('./app.js?v=7'));
  const css = fs.readFileSync(new URL('./style.css', import.meta.url), 'utf8');
  assert.ok(css.includes('url(./assets/suit-one-task.woff2?v=5)'));
});

/* 2026-12-09 슬라이스 1: 절감 시간 카드(PNG) */

const fakeMeasure = (font, s) => {
  const size = Number(/(\d+)px/.exec(font)[1]);
  let w = 0;
  for (const ch of Array.from(s)) w += /[ㄱ-힣]/.test(ch) ? size : /[A-Z0-9]/.test(ch) ? size * 0.68 : size * 0.56;
  return w;
};
const wideMeasure = (font, s) => Number(/(\d+)px/.exec(font)[1]) * 1.25 * Array.from(s).length;

function assertInside(card, layout, measure) {
  assert.ok(layout.bottom <= card.CONTENT_BOTTOM, `본문 아래 끝 ${layout.bottom}`);
  for (const op of layout.ops) {
    if (op.kind !== 'text') {
      assert.ok(op.x >= 0 && op.y >= 0 && op.x + op.w <= card.CARD_WIDTH && op.y + op.h <= card.CARD_HEIGHT, JSON.stringify(op));
      continue;
    }
    const width = op.box.width ?? card.CARD_WIDTH - card.CARD_PAD * 2;
    assert.ok(measure(op.font, op.text) <= width + 0.01, `${op.text}: 칸 너비`);
    assert.ok(op.box.x >= card.CARD_PAD && op.y + op.box.height <= card.CARD_HEIGHT - card.CARD_PAD + 8, `${op.text}: 자리`);
  }
}

test('절감 시간 카드: 확정 문구와 자리(.done 안의 .share-card-row), 파일 이름과 글꼴', async () => {
  const card = await import('./share-card.mjs');
  assert.equal(card.CARD_FILE_NAME, 'synk-ai-time-card.png');
  assert.equal(card.CARD_LABEL, 'SYNK 3분 AI 실무 체험');
  assert.equal(card.CARD_URL, 'synk.im/shift/ai-one-task/');
  assert.deepEqual([card.CARD_WIDTH, card.CARD_HEIGHT], [1080, 1350]);
  assert.deepEqual({ ...card.CARD_COLORS }, { bg: '#0B0B0B', ink: '#FFFFFF', gold: '#FED027', muted: '#A8A8A8', hair: 'rgba(255,255,255,0.18)' });
  assert.equal(card.CARD_FONT_FAMILY, '"SHIFT One Task", SUIT, "Inter Tight", sans-serif');
  const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  for (const s of ["save: '절감 시간 카드 저장하기'", "saved: '절감 시간 카드(PNG)를 저장했습니다.'", "shared: '절감 시간 카드를 공유했습니다.'",
    "failed: '이 브라우저에서는 카드 이미지를 저장하지 못했습니다.'"]) assert.ok(app.includes(s), s);
  assert.match(app, /return h\('div', \{ class: 'share-card-row' \}, btn, status\);/);
  assert.match(app, /h\('p', \{ class: 'copy-note share-card-status', 'aria-live': 'polite' \}\)/);
  const done = app.slice(app.indexOf('function renderDone()'), app.indexOf('/** 복사 전에 보는 전후 차이'));
  assert.match(done, /h\('section', \{ class: 'done' \},[\s\S]*shareCardRow\(buildShareCardModel\(\{/);
  // 손님이 적은 칸의 값(values)은 카드 모델로 넘기지 않는다
  assert.ok(!/buildShareCardModel\(\{[^}]*values/.test(done));
});

test('renderFill의 doCopy 복사 성공 · 실패 구조는 그대로다(공개 사본 송신 주입 계약)', () => {
  // Windows 작업본은 줄끝이 CRLF라 LF로 맞춘 뒤 본다
  const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(app, /    copyBtn\.after\(copyNote\);\n    const ok = await copyText\(p\.text\);\n    if \(ok\) \{\n      if \(!copyBtn\.isConnected\) return;/);
  assert.match(app, /      save\(\);\n    \} else \{\n      if \(!copyBtn\.isConnected\) return;\n      selectNode\(preview\);/);
});

test('절감 시간 카드 모델: 업무 이름과 시간 숫자만 싣고 손님이 적은 메모는 싣지 않는다, 세 경우의 큰 글', async () => {
  const card = await import('./share-card.mjs');
  const memo = '김민수 010-1234-5678 화요일 회의 메모';
  const saved = card.buildShareCardModel({ taskTitle: TASKS.report.title, roleLabel: '사무직', before: 40, after: 15, totalSaved: 55, streak: 3, values: { memo }, memo });
  assert.deepEqual(Object.keys(saved), ['width', 'height', 'fileName', 'label', 'kind', 'head', 'title', 'compare', 'stats', 'url', 'note']);
  assert.equal(saved.head, '25분 단축');
  assert.equal(saved.title, `${TASKS.report.title} (사무직)`);
  assert.equal(saved.compare, '기존 40분 -> AI 활용 15분');
  assert.deepEqual(saved.stats, ['누적 55분 절약', '연속 3일']);
  assert.ok(!JSON.stringify(saved).includes('010') && !JSON.stringify(saved).includes('김민수'));
  assert.equal(card.buildShareCardModel({ taskTitle: 'x', before: 30, after: 30 }).head, '시간 동일');
  const more = card.buildShareCardModel({ taskTitle: 'x', before: 10, after: 25, totalSaved: -15, streak: 1 });
  assert.equal(more.head, '기준 기록 완료');
  assert.deepEqual(more.stats, ['누적 0분 절약', '연속 1일']);
  for (const role of ROLES) {
    for (const t of tasksFor(role.id)) {
      for (const [b, a] of [[600, 1], [1, 600], [45, 45]]) {
        const m = card.buildShareCardModel({ taskTitle: t.title, roleLabel: role.label, before: b, after: a, totalSaved: 99999, streak: 365 });
        for (const measure of [fakeMeasure, wideMeasure]) assertInside(card, card.layoutShareCard(m, measure), measure);
      }
    }
  }
});

test('절감 시간 카드 글자는 모두 화면 글꼴(build-font.py가 굽는 네 파일의 글자)에 들어 있다', async () => {
  const card = await import('./share-card.mjs');
  const have = new Set();
  for (const f of ['index.html', 'app.js', 'core.mjs', 'data.mjs']) for (const ch of readFileSync(new URL(`./${f}`, import.meta.url), 'utf8')) have.add(ch);
  const texts = [card.CARD_LABEL, card.CARD_URL, card.CARD_NOTE];
  for (const role of ROLES) for (const t of tasksFor(role.id)) {
    const m = card.buildShareCardModel({ taskTitle: t.title, roleLabel: role.label, before: 40, after: 15, totalSaved: 1234567890, streak: 12 });
    texts.push(m.head, m.title, m.compare, ...m.stats, card.buildShareCardModel({ before: 1, after: 1 }).head, card.buildShareCardModel({ before: 1, after: 2 }).head);
  }
  const missing = [...new Set(texts.join('').split(''))].filter((ch) => !have.has(ch));
  assert.deepEqual(missing, []);
});

test('가게 한 장이 있으면 사장님 일의 가게 칸을 채우고, 없거나 못 읽으면 빈칸 그대로 둔다', () => {
  const sheet = { name: '연두지붕 케이크 공방', line: '설탕을 줄인 주문 케이크', goods: '작은 케이크', price: '작은 케이크 22,000원', terms: '화요일부터 토요일', tone: '다정하게', avoid: '무조건' };
  const box = (text) => () => ({ getItem: () => text }), put = (over) => box(JSON.stringify({ v: 1, sheet, at: 1, ...over }));
  assert.deepEqual(fromSheet('reply', put()), { shop: '연두지붕 케이크 공방, 설탕을 줄인 주문 케이크', facts: '파는 것: 작은 케이크\n값: 작은 케이크 22,000원\n운영 조건: 화요일부터 토요일' });
  assert.deepEqual(fromSheet('promo', put()), { voice: '다정하게' });
  assert.deepEqual(fromSheet('adCopy', put()), { avoid: '무조건', voice: '다정하게' });
  assert.deepEqual(fillPrompt('reply', fromSheet('reply', put())).missing, ['question'], '손님 질문 한 칸만 남는다');
  assert.deepEqual(fromSheet('report', put()), {}, '가게 칸이 없는 일은 건드리지 않는다');
  for (const get of [put({ v: 2 }), put({ sheet: {} }), box('깨진 글'), box(null), () => { throw new Error('저장이 막힌 브라우저'); }]) assert.deepEqual(fromSheet('reply', get), {});
  // 한 줄 칸으로 가는 글은 줄을 나눠 적었어도 낱말이 붙지 않는다
  for (const [적은글, 바람] of [['최고\n100%', '최고, 100%'], ['다정하게\n짧게\n광고 티 나지 않게', '다정하게, 짧게, 광고 티 나지 않게'], ['존댓말로 짧게.\n이모지는 쓰지 않는다', '존댓말로 짧게. 이모지는 쓰지 않는다'], ['치료,\n\n 완치 ', '치료, 완치'], ['\n', undefined]]) assert.equal(fromSheet('adCopy', put({ sheet: { avoid: 적은글 } })).avoid, 바람);
  assert.equal(fromSheet('reply', put({ sheet: { name: '달빛 케이크\n성수점', price: '1호 42,000원\n2호 48,000원' } })).facts, '값: 1호 42,000원\n2호 48,000원', '여러 줄 칸은 적은 그대로');
});

test('한 장에서 옮겨 온 칸은 고치기 전까지 실습에 저장하지 않는다', () => {
  const took = { shop: '연두지붕', facts: '값: 42,000원' };
  assert.deepEqual(ownValues({ ...took, question: '토요일에 되나요?' }, took), { question: '토요일에 되나요?' });
  assert.deepEqual(ownValues({ ...took, facts: '값: 45,000원' }, took), { facts: '값: 45,000원' }, '고친 칸은 내 글이다');
  const s = addRun(emptyState(), { date: '2026-12-26', role: 'shop', task: 'reply', before: 20, after: 5, values: ownValues({ ...took, question: '되나요?' }, took) });
  assert.deepEqual(s.kept, {}, '다음에 열면 그때의 한 장을 다시 읽는다');
});
