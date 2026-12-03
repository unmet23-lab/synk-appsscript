#!/usr/bin/env node
// 선별 입구(synk-collect-screen.service — 받은 편지함이 바뀌면 경로 단위가, 놓친 것은 5분 타이머가 부른다): node bin/선별.mjs
// 받은 편지함 → 가리기 → 원문 보관 → 맞추기 → 사람 판단 반영 → 근거 확인 → 1단계 거르기 → 판정 묶음 · 답 반영 → 판 → 내보내기.
// 끝 코드: 0 정상, 1 예상 못 한 오류, 2 쓰는 법이 틀림(인자를 받지 않는다), 3 설정 파일을 읽지 못함.
import { 설정읽기 } from '../lib/바탕.mjs';
import { 선별돌리기 } from '../lib/선별.mjs';

if (process.argv.length > 2) {
  console.error('쓰는 법: node bin/선별.mjs');
  process.exit(2);
}
let 설정;
try { 설정 = 설정읽기(); } catch (e) {
  console.error(`설정 파일을 읽지 못했다(${e.code || e.name})`);
  process.exit(3);
}
try {
  const r = await 선별돌리기({ 설정 });
  console.log(JSON.stringify({ 받음: r.받음, 새카드: r.새카드, 묶음: r.묶음.length, 판: r.판, 내보냄: r.내보냄.length }));
} catch (e) {
  console.error(e?.stack || String(e));
  process.exitCode = 1;
}
