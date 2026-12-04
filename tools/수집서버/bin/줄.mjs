#!/usr/bin/env node
// 줄 입구(synk-collect-lane@<줄>.service가 2분마다 부른다): node bin/줄.mjs <gpt|grok|docs|muse> [--다시켜기]
// 때가 된 일 가운데 가장 이른 것 하나를 돈다(gpt 줄은 판정 묶음을 먼저). --다시켜기는 멈춘 줄(로그인 풀림 · 결제 오류 · 모델 막힘 · 설정 꼴 틀림)의 상태만 되돌리고 끝낸다.
// 끝 코드: 0 정상(돌았음 · 할 일 없음 · 멈춰 있음 · 쉬는 때 · 이미 도는 중 — 실패한 회차도 기록했으면 0),
//          1 예상 못 한 오류, 2 쓰는 법이 틀림, 3 설정 파일(/etc/synk-collect/config.json)을 읽지 못함.
import { 줄들, 설정읽기 } from '../lib/바탕.mjs';
import { 줄돌리기 } from '../lib/줄.mjs';

const [줄, ...나머지] = process.argv.slice(2);
if (!줄들.includes(줄) || 나머지.some((a) => a !== '--다시켜기')) {
  console.error('쓰는 법: node bin/줄.mjs <gpt|grok|docs|muse> [--다시켜기]');
  process.exit(2);
}
let 설정;
try { 설정 = 설정읽기(); } catch (e) {
  console.error(`설정 파일을 읽지 못했다(${e.code || e.name})`);
  process.exit(3);
}
try {
  const r = await 줄돌리기(줄, { 설정, 다시켜기: 나머지.includes('--다시켜기') });
  console.log(JSON.stringify({ 줄, ...r }));
} catch (e) {
  console.error(e?.stack || String(e));
  process.exitCode = 1;
}
