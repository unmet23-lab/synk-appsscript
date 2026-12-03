// 4-2 관문 L7(단계 4 계획 §19-1 ⑤): 새 길 모듈 · 생활 화면 · 홈 · 튜터 · 알림이 생활 진도의 간격(dueAt · intervalDays)과 다음 복습 시각(nextReviewAt)을
// 읽는 자리의 목록을 못박는다. 새 길은 진도에 넣은 판정(world-life-next lifeDue)만 읽고, 진도의 간격은 지금 판(넣은 판정이 없을 때) 갈래에서만
// 읽는다. 새 자리가 생기면 이 시험이 깨진다 — 그 자리가 지금 판 갈래 안인지(또는 다른 기록인지) 보고 수와 설명을 고친다.
// 뺀 곳: 생활 단독 묶음(brand-opening life-standalone — 지금 판 그대로) · 진도 안(life-progress.mjs) · 손님 → 계정 옮기기.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

const acorn = createRequire(import.meta.url)('acorn');
const read = file => fs.readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
const TOKENS = ['dueAt', 'intervalDays', 'nextReviewAt'];
const count = (text, token) => (text.match(new RegExp(`\\b${token}\\b`, 'g')) ?? []).length;

// 파일 → 낱말마다 읽는 수(없으면 0)와 그 자리.
const PINNED = {
  // 엔진 기억 줄의 다음 돌아올 때(코치 요약 units[].dueAt — F)와 판정의 때만. 진도 기록의 간격은 읽지 않는다(아래 따로 확인).
  'synk-world-app/world-life-next.mjs': { why: '엔진 기억 줄 · 판정의 때', counts: null },
  // dueAt: 튜터 「이 표현 같이 연습」의 지금 판 갈래(1) · 「곧 돌아올 표현」의 지금 판 갈래(5). nextReviewAt: 진도 요약의 칸 — 새 길은 판정의 다음 때
  // (복습 첫 화면의 판정 표지 reviewSign 1 포함 — 판정이 바뀌면 그 화면을 다시 그린다, GPT 합친 끝 판 GB1).
  'synk-world-app/life-ui.mjs': { counts: { dueAt: 6, nextReviewAt: 9 } },
  // isBack의 지금 판 갈래(1) · 주석(1).
  'brand-opening/home-tutor-lines.mjs': { counts: { dueAt: 2 } },
  // 기록 꼴 확인(verifiedReviews 1) · 주석(1) · 지금 판 갈래(거르기 · 차례 · reviewAt — 4).
  'synk-world-app/world-learning-plan.mjs': { counts: { dueAt: 6 } },
  // 알림 입력(reminderInputs)의 지금 판 갈래(1) · 주석(1).
  'synk-world-app/app-shell.mjs': { counts: { dueAt: 2 } },
  // 알림 계획의 입력 설명(주석 1) — 무엇을 넣을지는 셸이 정한다.
  'synk-world-app/world-reminders.mjs': { counts: { dueAt: 1 } },
  'synk-world-app/world-reminder-device.mjs': { counts: {} },
  'brand-opening/home-tutor.mjs': { counts: {} },
  'brand-opening/home.mjs': { counts: {} },
};

test('새 길 · 홈 · 튜터 · 알림이 진도의 간격을 읽는 자리는 못박은 수 그대로다(§19-1 ⑤ L7)', () => {
  for (const [file, { counts }] of Object.entries(PINNED)) {
    if (!counts) continue;
    const text = read(file);
    for (const token of TOKENS)
      assert.equal(count(text, token), counts[token] ?? 0, `${file}의 ${token} 읽기 수 — 새 자리면 지금 판 갈래인지 보고 고친다`);
  }
});

test('새 길 판정 모듈이 진도 기록의 간격을 읽는 자리는 옛 복습(lifeDue ④)의 돌아올 때 하나다 — 나머지는 엔진 기억 줄의 다음 때만', () => {
  const code = read('synk-world-app/world-life-next.mjs')
    .split('\n')
    .filter(line => !line.trim().startsWith('//'))
    .join('\n');
  assert.equal(count(code, 'intervalDays'), 0);
  assert.equal(count(code, 'nextReviewAt'), 0);
  // 낱말이 아니라 문법으로 센다 — 점(.dueAt) · 대괄호(['dueAt']) · 구조 분해({ dueAt })를 모두 잡는다(GPT 11-25 GA2).
  const members = [];
  const patterns = [];
  const texts = [];
  const visit = (node, parent) => {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'MemberExpression' && (node.computed ? node.property.value === 'dueAt' : node.property.name === 'dueAt'))
      members.push(code.slice(node.object.start, node.object.end));
    if (node.type === 'ObjectPattern')
      for (const property of node.properties)
        if (property.type === 'Property' && (property.key.name ?? property.key.value) === 'dueAt') patterns.push(code.slice(node.start, node.end));
    const text = node.type === 'Literal' ? node.value : node.type === 'TemplateElement' ? node.value.raw : null;
    if (typeof text === 'string' && text.includes('dueAt')) texts.push(parent?.type);
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) for (const child of value) visit(child, node);
      else if (value && typeof value === 'object') visit(value, node);
    }
  };
  visit(acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module' }), null);
  assert.deepEqual(
    [...new Set(members)].sort(),
    ['a[1]', 'b[1]', 'line', 'lines.get(row.unit)', 'review'],
    '읽는 것은 코치 요약의 기억 줄과 ④의 옛 때뿐',
  );
  assert.deepEqual([patterns, texts], [[], []], '구조 분해 · 글자로도 읽지 않는다');
  // ④(계획 §1 #28 · 설계 주인 11-20): 엔진이 만난 적 없는 복습을 다리가 받는 때가 진도의 옛 돌아올 때다. 4-9에서 옮길지 거둘지 정한다.
  assert.equal(members.filter(name => name === 'review').length, 1, '진도 기록의 돌아올 때를 읽는 자리는 하나');
  const at = code.indexOf('review.dueAt');
  const block = code.slice(code.lastIndexOf('const old = lineless', at), at);
  assert.ok(at > 0 && block.startsWith('const old = lineless') && block.length < 200, '그 자리는 옛 복습(④)의 후보 식이다');
});
