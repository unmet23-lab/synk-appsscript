#!/usr/bin/env node
'use strict';

// 설치된 앱을 처음 사용할 때만 실행한다. 이미 열린 창의 표시 상태는 바꾸지 않는다.
async function prepare(app) {
  if (!['ego', 'aside'].includes(app)) throw new Error('사용법  node tools/브라우저준비.cjs ego|aside');
  if (process.platform !== 'win32') return;
  if (app === 'ego') return require('./lib/브라우저시작.cjs').prepareEgo();
  // 일반 작업의 시작만으로 네이버 클립 전용 프로필 복구를 실행하지 않는다.
  await require('./네이버클립/lib/설정.js').ensureAsideReady({ prepare: null });
}

// 통계 수집은 계정마다 연결할 PC가 다를 수 있다. 로컬 브라우저를 쓰는 계정만 시작한다.
async function prepareAsideForAccount(account, signal, { platform = process.platform,
  test = process.env.NODE_TEST_CONTEXT, execute, browser } = {}) {
  if (platform !== 'win32' || test || !account || signal?.aborted) return;
  try {
    const aside = browser || require('./네이버클립/lib/설정.js');
    if ((aside.isAsideOpen() && await aside.isAsideAlive(undefined, { timeoutMs: 500 })) || signal?.aborted) return;
    const launch = execute || require('node:util').promisify(require('node:child_process').execFile);
    const { stdout } = await launch('aside', ['host', 'status', '--account', account, '--json'],
      { windowsHide: true, timeout: 5000, signal });
    if (JSON.parse(stdout)?.host?.spec !== 'local' || signal?.aborted) return;
    await aside.ensureAsideReady({ prepare: null });
  } catch { /* 연결 대상을 확인할 수 없으면 기존 CLI의 판단을 따른다. */ }
}

module.exports = { prepare, prepareAsideForAccount };

if (require.main === module) {
  prepare(process.argv[2]).catch(e => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
