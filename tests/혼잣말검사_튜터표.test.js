'use strict';
/* 혼잣말검사 ⑩ — 미리 서울 튜터 문장 표(노야 · 유주)의 세 줄 규칙과 지문 교차 회귀 (2026-12-17)
 *
 * 무엇을 지키나: 12-15 튜터가 까몽 · 마린에서 노야 · 유주로 바뀐 뒤 검사기가 두 친구의 정본을 몰라서,
 *   장 261207-ACADEMY-mongle-first-three-weeks의 「문장 표가 혼잣말검사의 세 줄 규칙을 지난다」가 재지 않은 채 남았던 구멍.
 * 재는 법: 문장 표를 임시 폴더에 복사해 한 줄만 바꾸고, env SYNK_튜터표로 그 사본을 가리켜 검사기를 띄운다(소개 카드 시험과 같은 꼴).
 *   혼잣말 정본과 소개글 정본은 그대로 두므로 이 시험이 잡는 것은 튜터 표 층뿐이다.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const 검사기 = path.join(ROOT, 'tools', '혼잣말검사.js');
const 표 = path.join(ROOT, 'experiences', 'mongle-app', 'tutor', 'lines.json');

function 돌리기(사본경로) {
  return spawnSync(process.execPath, [검사기], {
    cwd: ROOT, encoding: 'utf8', timeout: 60000,
    env: { ...process.env, SYNK_튜터표: 사본경로 },
  });
}

function 사본(바꾸기) {
  const j = JSON.parse(fs.readFileSync(표, 'utf8'));
  바꾸기(j);
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-튜터표-')), 'lines.json');
  fs.writeFileSync(p, JSON.stringify(j), 'utf8');
  return p;
}
const 첫줄 = (j, 튜터) => j.lines['day.open'][튜터][0];

test('실물 문장 표 그대로면 초록이고 두 튜터의 줄을 모두 잰다(대조군)', () => {
  const r = 돌리기(표);
  assert.strictEqual(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /\[튜터표\] 노야 [1-9]\d* \+ 유주 [1-9]\d*줄/);
});

test('🔴 노야가 해요체로 말하면 빨개진다', () => {
  const r = 돌리기(사본((j) => { 첫줄(j, 'noya').ko = '어서 와요. 오늘 간판은 꽤 볼 만해요.'; }));
  assert.strictEqual(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /튜터표 open\.n01 노야\/day\.open: 세 줄 규칙 — 노야는/);
});

test('🔴 노야가 호들갑을 떨면 빨개진다', () => {
  const r = 돌리기(사본((j) => { 첫줄(j, 'noya').ko = '우와, 왔네! 오늘 간판 대박이야.'; }));
  assert.strictEqual(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /노야\/day\.open: 세 줄 규칙 — 노야는/);
});

test('🔴 유주가 반말로 끝내면 빨개진다', () => {
  const r = 돌리기(사본((j) => { 첫줄(j, 'yuzu').ko = '왔구나, 오늘도 천천히 가자.'; }));
  assert.strictEqual(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /유주\/day\.open: 세 줄 규칙 — 유주는/);
});

test('🔴 유주가 재촉하면 해요체여도 빨개진다', () => {
  const r = 돌리기(사본((j) => { 첫줄(j, 'yuzu').ko = '자, 빨리 다음 간판 봐요.'; }));
  assert.strictEqual(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /유주\/day\.open: 세 줄 규칙 — 유주는/);
});

test('🔴 유주가 노야의 「어머」를 쓰면 지문 교차로 빨개진다', () => {
  const r = 돌리기(사본((j) => { 첫줄(j, 'yuzu').ko = '어머, 오셨어요. 천천히 가요.'; }));
  assert.strictEqual(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /유주\/day\.open: 노야 전용 어휘를 유주가 씀/);
});

test('낫표 안의 배우는 말은 노야의 말투로 치지 않는다', () => {
  const r = 돌리기(사본((j) => { 첫줄(j, 'noya').ko = '「괜찮아요?」 하고 물으면 돼. 천천히 따라 해 봐.'; }));
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});

test('🔴 한 튜터의 줄이 모두 빠지면 빨개진다 — 「없다」는 「안 재봤다」가 아니다', () => {
  const r = 돌리기(사본((j) => { for (const 칸 of Object.values(j.lines)) 칸.yuzu = []; }));
  assert.strictEqual(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /튜터표: 유주의 한국어 줄이 하나도 없다/);
});

test('🔴 문장 표 파일이 없으면 빨개진다 — 검사 생략은 통과가 아니다', () => {
  const r = 돌리기(path.join(os.tmpdir(), 'synk-없는-튜터표', 'lines.json'));
  assert.strictEqual(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /튜터표: 파일이 없다/);
});
