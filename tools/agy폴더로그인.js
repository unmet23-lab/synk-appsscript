#!/usr/bin/env node
'use strict';
/**
 * agy 파일 로그인 폴더에 로그인하거나 다시 로그인한다(2026-12-01). 이 PC의 agy 기본 로그인(Windows 자격 증명)은 건드리지 않는다.
 * 폴더 규칙은 desktop/src/agy-file-login.cjs, 고르기는 tools/lib/agy계정.js다. 솔리오 구독 관리도 같은 폴더를 읽는다.
 *
 *   node tools/agy폴더로그인.js                  계정 폴더 목록(로그인 파일 · 이름표 메일)
 *   node tools/agy폴더로그인.js <폴더 이름|메일>  그 폴더로 새 PowerShell 창을 열고 인자 없는 agy를 띄운다
 *   node tools/agy폴더로그인.js 새                새 계정 폴더(gemini-<8자>)를 만들고 위와 같이 띄운다
 *
 * 열린 창에서 할 일(유호님): Enter로 「Google OAuth」 → 브라우저에서 계정을 고르고 허용 → 나온 코드를 그 창에 붙여 넣고 Enter → /exit.
 * 로그인 코드는 그 창에만 넣는다. 이름표(synk-account.json)는 도구가 처음 읽을 때 실제 로그인 메일로 적는다.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const 계정 = require('./lib/agy계정.js');
const 폴더규칙 = require('../desktop/src/agy-file-login.cjs');

const 들 = () => process.env.SYNK_AGY_ACCOUNTS_DIR || path.join(계정.앱폴더(), 'accounts');

function 목록() {
  let 이름들 = [];
  try { 이름들 = fs.readdirSync(들()).filter((n) => 폴더규칙.FOLDER.test(n)).sort(); } catch { /* 없음 */ }
  return 이름들.map((n) => { const 집 = path.join(들(), n); const 표 = 폴더규칙.readTag(집); return { 이름: n, 집, 로그인: 폴더규칙.signedIn(집), 메일: 표.state === 'ok' ? 표.email : 표.state === 'broken' ? '(이름표 깨짐)' : null }; });
}

/* PowerShell 작은따옴표 글자 */
const 따옴 = (s) => `'${String(s).replace(/'/g, "''")}'`;

function 띄우기(집) {
  const env = 폴더규칙.fileEnv(집);
  const 명령 = [
    ...Object.entries({ ...env, AGY_CLI_DISABLE_AUTO_UPDATE: 'true' }).map(([k, v]) => `$env:${k} = ${따옴(v)}`),
    `Set-Location ${따옴(집)}`,
    `Write-Host ${따옴(`agy 파일 로그인 폴더: ${집}`)}`,
    `Write-Host ${따옴('Enter로 「Google OAuth」 → 브라우저에서 계정 허용 → 나온 코드를 이 창에 붙여 넣고 Enter → /exit')}`,
    'agy',
  ].join('; ');
  const p = spawn('powershell.exe', ['-NoProfile', '-Command', `Start-Process powershell.exe -ArgumentList '-NoExit','-NoProfile','-Command',${따옴(명령)}`], { stdio: 'ignore', windowsHide: true, detached: true });
  p.unref();
}

function main(argv) {
  const 무엇 = String(argv[0] || '').trim();
  if (!무엇) {
    const 다 = 목록();
    if (!다.length) { console.log(`계정 폴더가 없다 — ${들()}`); return 0; }
    for (const a of 다) console.log(`${a.이름} · ${a.로그인 ? '로그인 파일 있음' : '로그인 없음'} · ${a.메일 || '이름표 없음'}`);
    return 0;
  }
  let 집;
  if (무엇 === '새') {
    집 = path.join(들(), `gemini-${crypto.randomBytes(6).toString('base64').replace(/[^a-z0-9]/gi, '').toLowerCase().padEnd(8, '0').slice(0, 8)}`);
    fs.mkdirSync(집, { recursive: true });
  } else {
    const 찾음 = 목록().filter((a) => a.이름 === 무엇 || (a.메일 || '').toLowerCase() === 무엇.toLowerCase());
    if (찾음.length !== 1) { console.error(`「${무엇}」인 계정 폴더가 ${찾음.length}개다. 인자 없이 돌려 목록을 본다.`); return 2; }
    집 = 찾음[0].집;
  }
  if (process.platform !== 'win32') { console.log(`이 PC에서는 직접 띄운다:\n  AGY_CLI_FORCE_FILE_TOKEN_STORAGE=1 USERPROFILE=${집} HOME=${집} agy`); return 0; }
  띄우기(집);
  console.log(`새 PowerShell 창에 agy를 띄웠다 — ${집}`);
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));
module.exports = { 목록, main };
