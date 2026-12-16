'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { AI측정점검 } = require('../tools/lib/AI측정점검.js');

function 요약파일(AI) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ai-measure-'));
  const f = path.join(dir, 'summary.json');
  if (AI !== undefined) fs.writeFileSync(f, typeof AI === 'string' ? AI : JSON.stringify({ 판: 1, AI }), 'utf8');
  return { f, 지우기: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
const 서비스 = (이름, 일반, 답, 브랜드 = 6, 브랜드답 = 브랜드) => ({ 이름, 일반질문: 일반, 답받음: 답, 언급: 0, 인용: 0, 브랜드질문: 브랜드, 브랜드답받음: 브랜드답, 브랜드인용: 0 });
const 지금 = Date.parse('2026-12-15T00:00:00Z'); // 회차(12-14) 이튿날 09:00 KST

test('요약 파일이 아직 없거나 첫 회차 전이면 알리지 않는다', () => {
  const 없음 = 요약파일();
  try { assert.deepEqual(AI측정점검({ 경로: 없음.f, 지금 }), { 상태: '미실행', 문제: [] }); } finally { 없음.지우기(); }
  const 첫 = 요약파일({ 상태: '측정 전', 까닭: '첫 회차를 아직 재지 않았습니다.' });
  try { assert.equal(AI측정점검({ 경로: 첫.f, 지금 }).상태, '미실행'); } finally { 첫.지우기(); }
});

test('12-14처럼 한 서비스가 한 문항도 답하지 못하면 까닭을 줄여 알린다', () => {
  const s = 요약파일({ 회차날: '2026-12-14', 서비스: [서비스('Claude', 3, 0, 0, 0), 서비스('Gemini', 24, 24, 6, 5)],
    멈춤: { Claude: '쓸 수 있는 키가 없다 — unmet27:소진, unmet25:소진, founder:소진. --상태로 확인' } });
  try {
    const r = AI측정점검({ 경로: s.f, 지금 });
    assert.equal(r.상태, '문제');
    assert.deepEqual(r.문제, ['AI 인용 측정 2026-12-14 회차에서 Claude가 한 문항도 답하지 못했습니다(Claude API 무료 크레딧 키가 모두 소진)']);
    assert.doesNotMatch(r.문제[0], /unmet27/, '키 이름은 싣지 않는다');
    assert.equal(AI측정점검({ 경로: s.f, 지금: Date.parse('2026-12-14T00:00:00Z') }).문제.length, 1, '회차 날 아침');
    assert.deepEqual(AI측정점검({ 경로: s.f, 지금: Date.parse('2026-12-13T00:00:00Z') }).문제, [], '회차 전날에는 알리지 않는다');
    assert.deepEqual(AI측정점검({ 경로: s.f, 지금: Date.parse('2026-12-16T00:00:00Z') }).문제, [], '사흘째부터는 되풀이하지 않는다');
  } finally { s.지우기(); }
});

test('모두 답했으면 조용하고, 중간에 멈춘 서비스와 여드레 넘게 없는 회차는 알린다', () => {
  const 좋음 = 요약파일({ 회차날: '2026-12-14', 서비스: [서비스('Claude', 24, 24), 서비스('Gemini', 24, 24)], 멈춤: {} });
  try { assert.deepEqual(AI측정점검({ 경로: 좋음.f, 지금 }).문제, []); } finally { 좋음.지우기(); }
  const 중간 = 요약파일({ 회차날: '2026-12-14', 서비스: [서비스('Claude', 24, 10, 6, 0), 서비스('Gemini', 24, 24)], 멈춤: { Claude: '429 too many requests' } });
  try { assert.match(AI측정점검({ 경로: 중간.f, 지금 }).문제[0], /Claude가 중간에 멈췄습니다\(답 10\/30: 429 too many requests\)/); } finally { 중간.지우기(); }
  const 낡음 = 요약파일({ 회차날: '2026-12-01', 서비스: [서비스('Claude', 24, 24), 서비스('Gemini', 24, 24)], 멈춤: {} });
  try { assert.deepEqual(AI측정점검({ 경로: 낡음.f, 지금 }).문제, ['AI 인용 측정이 14일째 없습니다(마지막 회차 2026-12-01)']); } finally { 낡음.지우기(); }
});

test('서비스 칸에 없이 멈춤에만 남은 서비스도 알린다', () => {
  for (const 서비스칸 of [[서비스('Gemini', 24, 24)], undefined]) {
    const s = 요약파일({ 회차날: '2026-12-14', 서비스: 서비스칸, 멈춤: { Claude: '로그인이 풀렸다' } });
    try { assert.deepEqual(AI측정점검({ 경로: s.f, 지금 }).문제, ['AI 인용 측정 2026-12-14 회차에서 Claude가 막혔습니다(로그인이 풀렸다)']); } finally { s.지우기(); }
  }
});

test('첫머리에 BOM이 붙은 요약도 읽는다', () => {
  const s = 요약파일(`\uFEFF${JSON.stringify({ AI: { 회차날: '2026-12-14', 서비스: [서비스('Claude', 24, 24)], 멈춤: {} } })}`);
  try { assert.equal(AI측정점검({ 경로: s.f, 지금 }).상태, '정상'); } finally { s.지우기(); }
});

test('회차 날짜를 풀지 못하면 그 한 줄만 알린다', () => {
  const s = 요약파일({ 회차날: '모름', 서비스: [서비스('Claude', 3, 0)], 멈춤: {} });
  try { assert.deepEqual(AI측정점검({ 경로: s.f, 지금 }).문제, ['AI 인용 측정 마지막 회차 날짜를 알 수 없습니다']); } finally { s.지우기(); }
});

test('깨진 파일과 AI 칸이 없는 요약은 한 줄로 알린다', () => {
  const 깨짐 = 요약파일('{');
  try { assert.deepEqual(AI측정점검({ 경로: 깨짐.f, 지금 }).문제, ['AI 인용 측정 요약 파일이 깨져 있습니다']); } finally { 깨짐.지우기(); }
  const 칸없음 = 요약파일(null);
  try { assert.deepEqual(AI측정점검({ 경로: 칸없음.f, 지금 }).문제, ['방문 요약에 AI 인용 측정 칸이 없습니다']); } finally { 칸없음.지우기(); }
});
