// 시험이 띄운 자식 프로세스를 본문이 깨진 길에서도 끄고, 끝난 것을 본 뒤에 나가게 한다(2026-12-17).
//
// node:test는 t.after 뒷정리를 건 차례대로 돌다가 하나가 던지면 나머지를 돌지 않는다. 임시 폴더 지우기를 먼저 걸고 그 폴더의
// 파일을 쥔 자식의 끄기를 나중에 건 시험은, 본문이 깨지면 윈도우에서 폴더 지우기가 자식이 연 파일 때문에 EBUSY나 EPERM으로
// 던져 자식 끄기가 빠진다. setInterval, Atomics.wait, stdin 기다림으로 살아 있는 자식이 시험 파일을 붙들어, push 전 관련 시험은
// 실패를 알리지 못한 채 15분 한도를 다 썼다. 자식을 띄운 뒤의 본문을 try/finally로 감싸고 finally에서 이것을 부른다.
// 통과하는 길에서 이미 끝난 자식은 건드리지 않는다. tests/GPT워커.test.js 50번이 같은 꼴을 먼저 고쳤다(제 파일 안의 같은 함수).
'use strict';

/** 자식이 아직 살아 있으면 SIGKILL로 끄고 끝난 것을 본다(한도ms, 기본 10초). 끝났으면 true다.
 *  한도 안에 끝나지 않으면 관과 IPC 통로, 참조를 놓아 이 시험 파일을 붙잡지 않게 하고 false를 돌려준다. */
async function 자식끄기(자식, { 한도ms = 10_000 } = {}) {
  if (자식.exitCode !== null || 자식.signalCode !== null) return true;
  const 끝남 = new Promise((resolve) => 자식.once('exit', () => resolve(true)));
  try { 자식.kill('SIGKILL'); } catch { /* 이미 끝남 */ }
  let 시계;
  const 끝났나 = await Promise.race([끝남, new Promise((resolve) => { 시계 = setTimeout(resolve, 한도ms, false); })]);
  clearTimeout(시계);
  if (!끝났나) {
    for (const 관 of 자식.stdio ?? []) 관?.destroy?.();
    if (자식.connected) { try { 자식.disconnect(); } catch { /* 이미 닫힘 */ } }
    자식.unref();
  }
  return 끝났나;
}

module.exports = { 자식끄기 };
