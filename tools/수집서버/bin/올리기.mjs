#!/usr/bin/env node
// 올리기 입구(synk-collect-push.service — 5분마다, 선별이 끝나면 곧바로): node bin/올리기.mjs
// 칸마다 outbox 판을 워크스페이스에 올리고, 사람 판단을 받아 두고, 수집 상태 문서를 올린다.
// 토큰은 systemd LoadCredential의 $CREDENTIALS_DIRECTORY/push-token에서만 읽는다(환경변수 · 인자로 받지 않는다).
// 끝 코드: 0 정상(올리기 실패도 state/에 기록했으면 0 — 다음 회차가 다시 보낸다), 1 예상 못 한 오류,
//          2 쓰는 법이 틀림(인자를 받지 않는다), 3 설정(workspaceUrl)이나 토큰이 없음.
import { 설정읽기 } from '../lib/바탕.mjs';
import { 올리기돌리기, 토큰읽기, 워크스페이스주소 } from '../lib/올리기.mjs';

if (process.argv.length > 2) {
  console.error('쓰는 법: node bin/올리기.mjs');
  process.exit(2);
}
let 설정;
try { 설정 = 설정읽기(); } catch (e) {
  console.error(`설정 파일을 읽지 못했다(${e.code || e.name})`);
  process.exit(3);
}
if (!워크스페이스주소(설정.workspaceUrl)) {
  console.error('설정에 workspaceUrl(https 주소)이 없다');
  process.exit(3);
}
const 토큰 = 토큰읽기();
if (!토큰) {
  console.error('올리기 토큰이 없다($CREDENTIALS_DIRECTORY/push-token)');
  process.exit(3);
}
try {
  const r = await 올리기돌리기({ 설정, 토큰 });
  console.log(JSON.stringify(r));
} catch (e) {
  console.error(e?.stack || String(e));
  process.exitCode = 1;
}
