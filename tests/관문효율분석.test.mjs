import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePerspectiveGroup, analyzeReviewResults, 보고글 } from '../tools/관문효율분석.mjs';

test('관점 이름에서 번호와 컷 범위를 떼고 알려지지 않은 관점은 기타로 모은다', () => {
  assert.deepEqual(['컷 전수 1(C1~C5)', '컷 사이 2', '얼굴 1', '이야기 · 끝(처음 보는 시청자)', '이야기 1/2',
    '고친 컷 1(C3)', '빠진 것', '빠진 것 찾기', '얼굴색', null].map(normalizePerspectiveGroup),
  ['컷 전수', '컷 사이', '얼굴', '이야기', '이야기', '고친 컷', '빠진 것', '빠진 것', '기타', '기타']);
});

const 결과 = {
  검수자: ['컷 전수 1', '컷 전수 2', '얼굴 1', '이야기 1/2', '빠진 것 찾기'],
  지적: [
    { id: 'a', 컷: 'C1', 검수자: '컷 전수 1', 등급: 'P0', 상태: '유지', 반박: ['반박'] },
    { id: 'b', 컷: 'C2', 검수자: '컷 전수 2', 등급: 'P1', 상태: '기각', 반박: true },
    { id: 'c', 컷: 'C3', 검수자: '컷 전수 2', 등급: 'P1' },
    { id: 'd', 컷: 'C3', 검수자: '얼굴 1', 등급: 'P1', 같음: ['c'] },
    { id: 'e', 컷: 'C4', 검수자: '이야기 1/2', 등급: 'P1' },
  ],
};

test('같은 회차의 여러 검수자는 관점군 표본 한 건이고, 고유 지적과 비율은 원래 겹침 판정으로 계산한다', () => {
  const r = analyzeReviewResults([결과, { 검수자: ['컷 전수 3'] }]);
  assert.deepEqual(r.관점군별.find(x => x.이름 === '컷 전수'), {
    이름: '컷 전수', 결과수: 2, 지적: 3, P0P1: 3, 유효P0P1: 2, 유지P0P1: 1, 고유유효P0P1: 1,
    반박받음: 2, 반박기각: 1, 기각: 1, 고유비율: 0.5, 반박기각률: 0.5, 지적기각률: 0.333,
  });
  assert.deepEqual(r.관점군별.map(x => x.고유유효P0P1), [1, 1, 0, 0]);
  assert.equal(r.관점군별.find(x => x.이름 === '빠진 것').지적, 0);
  assert.equal(r.검수자별.length, 6);
  assert.equal(r.넷째이후추가발견율, 0.333);
  assert.match(보고글(r), /순번  지적[\s\S]*검수자\(고유[\s\S]*관점군별\(정예화 비교\)[\s\S]*정예화 진단.*2\/10/);
});

test('투입 순번을 아는 결과만 열 건이면 판단하고, 빈 보고서에는 추가 표를 싣지 않는다', () => {
  for (const n of [0, 9, 10, 11]) {
    const r = analyzeReviewResults([...Array(n).fill(결과), { 지적: [{ 검수자: '빠진 것' }] }]);
    const d = r.정예화진단;
    assert.equal(d.순번기록표본, n);
    assert.equal(d.권장최소표본, 10);
    assert.equal(d.판단가능, n >= 10);
    assert.equal(d.부족표본, Math.max(0, 10 - n));
    assert.equal(d.넷째이후추가발견율, r.넷째이후추가발견율);
    assert.ok(d.권고.length);
  }
  assert.doesNotMatch(보고글(analyzeReviewResults([])), /관점군별|정예화 진단/);
});
