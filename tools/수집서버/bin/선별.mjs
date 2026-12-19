#!/usr/bin/env node
// 선별 입구(synk-collect-screen.service — 받은 편지함이 바뀌면 경로 단위가, 놓친 것은 5분 타이머가 부른다): node bin/선별.mjs
// 받은 편지함 → 가리기 → 원문 보관 → 맞추기 → 사람 판단 반영 → 근거 확인 → 1단계 거르기 → 판정 묶음 · 답 반영 → 판 → 내보내기.
// 끝 코드: 0 정상, 1 예상 못 한 오류, 2 쓰는 법이 틀림(인자를 받지 않는다), 3 설정 파일을 읽지 못함.
import { 설정읽기 } from '../lib/바탕.mjs';
import 운영 from '../../lib/판단운영.js';
import { shareSegmentsAt } from '../../lib/원장스풀공유.mjs';
import { 월배정확인 } from '../../판단예산발급.mjs';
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
  let 공개분류;
  if (운영.운영자리()==='collect' && (process.env.SYNK_ENABLE_GEMINI_DECISION ?? '1')==='1') {
    try {
      월배정확인();
      process.env.SYNK_ENABLE_GEMINI_DECISION='1';
      공개분류={효율우선:true,일반소재비교:true};
    } catch { console.warn('판단 예산 확인 실패. 정밀 판정으로 넘깁니다.'); }
  }
  const r = await 선별돌리기({ 설정, 공개분류 });
  console.log(JSON.stringify({ 받음: r.받음, 새카드: r.새카드, 묶음: r.묶음.length, 판: r.판, 내보냄: r.내보냄.length }));
} catch (e) {
  console.error(e?.stack || String(e));
  process.exitCode = 1;
} finally {
  const dir = process.env.SYNK_TIER4_SPOOL_DIR;
  if (dir) {
    try {
      const { default: 포집 } = await import('../../lib/고유학습포집.js');
      await 포집.flushLearningCaptures();
      shareSegmentsAt(dir);
    } catch { /* 공유 실패가 선별 결과를 바꾸지 않는다. */ }
  }
}
