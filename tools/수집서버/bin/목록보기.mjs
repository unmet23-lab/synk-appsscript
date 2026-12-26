#!/usr/bin/env node
// 공모 목록 보기 입구(synk-collect-list.service — 밤 10시 반 타이머가 부른다): node bin/목록보기.mjs
// 모음 사이트 열두 곳의 목록을 열어 새로 올라온 글을 담는다(AI 없음). 담은 글은 10시 45분 contest-read-gpt가 읽는다.
// 끝 코드: 0 정상(몇 곳을 못 열었어도 까닭을 적었으면 0), 1 예상 못 한 오류나 한 곳도 못 연 밤, 2 쓰는 법이 틀림(인자를 받지 않는다).
import { 목록보기 } from '../lib/목록보기.mjs';

if (process.argv.length > 2) {
  console.error('쓰는 법: node bin/목록보기.mjs');
  process.exit(2);
}
try {
  const { sites, ...셈 } = await 목록보기();
  for (const s of sites) console.log(`${s.name}: ${s.ok ? `목록 ${s.rows}줄, 새 글 ${s.fresh}건, 담음 ${s.kept}건` : '못 봄'}${s.why ? ` (${s.why})` : ''}`);
  console.log(JSON.stringify(셈));
  if (!sites.some((s) => s.ok)) process.exitCode = 1;
} catch (e) {
  console.error(e?.stack || String(e));
  process.exitCode = 1;
}
