// 솔리오 「오늘」의 점검 줄 이름과 여는 글(renderer/solio-today-oneclick.mjs). 옛 네 묶음 화면은 한 목록 판 2에서 걷었다
// (docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 4-5). 남은 것은 한 목록과 오늘 회차가 함께 쓰는 이름과 글이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as today from '../renderer/solio-today-oneclick.mjs';

const { TODAY_GROUPS, TODAY_CHECKUP_STEPS, TODAY_PICK_ORDER, TODAY_ROW_NAME, TODAY_CTA, countWords, dateWords, openLabel, todayOfficeSteps, nameWord } = today;
const BANNED = /[·—]|Claude Code/;

test('네 묶음과 줄 이름, 도는 차례가 묶음 차례와 같다', () => {
  assert.deepEqual(TODAY_GROUPS.map(g => [g.key, g.name, [...g.rows]]), [
    ['pc', 'PC와 파일', ['pc', 'backup', 'update']], ['ai', 'AI 도구', ['ai', 'runtime', 'rsi']],
    ['work', '손님과 일', ['todo', 'sns']], ['biz', '사이트와 사업', ['site-watch', 'site', 'biz']],
  ]);
  // 점검실 회차와 사무실 회차를 이어 붙이면 묶음 차례가 된다(rsi는 운영 계정에만 서므로 사무실 맨 앞이어도 AI 도구 묶음 끝이다)
  assert.deepEqual([...TODAY_CHECKUP_STEPS], ['pc', 'backup', 'update', 'ai', 'runtime']);
  assert.deepEqual(todayOfficeSteps(['todo', 'sns', 'site', 'biz', 'rsi']), ['rsi', 'todo', 'sns', 'site', 'biz']);
  assert.deepEqual(todayOfficeSteps(['todo', 'site', 'biz', 'chief']), ['todo', 'site', 'biz']);
  assert.deepEqual(todayOfficeSteps(null), []);
  assert.deepEqual(TODAY_PICK_ORDER.slice(0, 3), ['todo', 'backup', 'pc']);
});

test('줄 이름은 묶음의 모든 줄에 있고, 직접 챙길 차례도 같은 열 줄이다', () => {
  // 솔리오 표준의 기능(site-watch)은 카드가 제 이름을 말하고 제 줄을 세운다
  const cards = createRequire(import.meta.url)('../src/cards/index.cjs').IDS, rows = TODAY_GROUPS.flatMap(g => g.rows).filter(key => !cards.includes(key));
  assert.equal(rows.length, 10);
  assert.deepEqual(Object.keys(TODAY_ROW_NAME).sort(), [...rows].sort());
  assert.deepEqual([...TODAY_PICK_ORDER].sort(), [...rows].sort());
});

test('이름과 판정의 겹친 낱말은 한 번만 쓴다', () => {
  assert.deepEqual([nameWord('내 가게 정보와 조사', '조사 전'), nameWord('AI 도구 연결', '재로그인'), nameWord('앱 새 판', '최신'), nameWord('일감과 문의', ''), nameWord('내 사이트', '사이트')],
    ['내 가게 정보와 조사 전', 'AI 도구 연결 재로그인', '앱 새 판 최신', '일감과 문의', '내 사이트']);
});

test('단추 글 표(설계 3-2절)', () => {
  const cases = [
    [{ kind: 'aside', key: 'pc' }, 'PC 진단 보기'], [{ kind: 'room', key: 'backup' }, '백업 열기'], [{ kind: 'room', key: 'subs' }, '구독 보기'],
    [{ kind: 'room', key: 'workflows', tab: 'map' }, '협업 흐름 보기'], [{ kind: 'room', key: 'todo' }, '일감 보기'], [{ kind: 'room', key: 'health' }, 'SNS 상태 보기'],
    [{ kind: 'room', key: 'visits' }, '방문자 보기'], [{ kind: 'room', key: 'rsi' }, '시스템 건강 보기'], [{ kind: 'room', key: 'bizplan' }, 'AI 심사 열기'],
    [{ kind: 'office-feature', feature: 'contests', deptId: 'd' }, '조사 결과 보기'], [{ kind: 'office-feature', feature: 'auto-reply', deptId: 'd' }, '답장 초안 보기'],
    [{ kind: 'aside', key: 'settings', focus: 'update' }, '새 판 보기'], [{ kind: 'room', key: 'unknown' }, '자세히 보기'], [null, ''],
  ];
  for (const [open, label] of cases) assert.equal(openLabel(open), label, JSON.stringify(open));
});

test('수 읽기와 날짜', () => {
  assert.deepEqual([1, 2, 3, 4, 10, 11, 12, 13, 0].map(countWords), ['한 가지', '두 가지', '세 가지', '네 가지', '열 가지', '열한 가지', '열두 가지', '13가지', '0가지']);
  // 날짜 글은 이 PC의 현지 날짜다. 현지 정오를 넣어 어느 시간대에서 돌려도 같은 날이 되게 한다(카본 검수 C1)
  assert.equal(dateWords(new Date(2026, 11, 13, 12).getTime()), '12월 13일 일요일');
});

test('보이는 글에 가운뎃점과 줄표가 없다', () => {
  const opens = [{ kind: 'aside', key: 'pc' }, { kind: 'aside', key: 'settings', focus: 'update' }, { kind: 'room', key: 'backup' }, { kind: 'office-feature', feature: 'oss', deptId: 'd' }];
  const words = [...TODAY_GROUPS.map(g => g.name), ...Object.values(TODAY_ROW_NAME), ...Object.values(TODAY_CTA), ...opens.map(openLabel)];
  for (const w of words) assert.doesNotMatch(w, BANNED, w);
});

test('옛 네 묶음 화면은 걷었다: 장면 짓기, 화면 모듈, 그 시트가 없다(한 목록 판 2)', () => {
  assert.equal('buildTodayOneclick' in today, false);
  for (const f of ['solio-today-oneclick-view.mjs', 'solio-today-oneclick.css']) assert.equal(fs.existsSync(new URL('../renderer/' + f, import.meta.url)), false, f);
});
