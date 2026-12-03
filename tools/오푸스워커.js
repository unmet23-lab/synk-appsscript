#!/usr/bin/env node
'use strict';
/**
 * 오푸스 워커 실행기 — `claude -p`를 Claude 구독 계정 여러 개로 돌린다. 한 계정이 한도면 기다리지 않고 곧바로 다음 계정으로 넘어간다.
 *
 *   node tools/오푸스워커.js [--model <모델>] [--지시문 <파일>] [--작업폴더 <경로>] [-- <claude에 그대로 넘길 인자...>]
 *
 * 규칙
 * - 지시문은 기본 stdin, --지시문 파일이 있으면 그 파일. 기본 모델 claude-opus-5-5, 언제나 --permission-mode auto.
 * - 계정 차례는 tools/lib/클로드구독계정.js의 클로드구독계정조회()를 쓴다. 맨 앞 「기본」 로그인은 `claude auth status`의 email로
 *   보드(board.json) 사용률을 채운 뒤 사용률 오름차순으로 다시 놓고, 100% 이상으로 알려진 계정은 지우지 않고 맨 뒤로 민다.
 * - 계정마다 `claude -p --output-format stream-json --verbose`를 띄운다. CLAUDE_CONFIG_DIR은 그 계정 폴더(기본은 지움),
 *   ANTHROPIC_API_KEY · ANTHROPIC_AUTH_TOKEN은 반드시 지운다(구독으로만 돈다).
 * - 진행(assistant 글 · 도구 이름)은 stderr에 짧게, 마지막 result 글은 stdout에 낸다.
 * - result가 is_error이거나 종료 코드가 0이 아닐 때 글이 한도나 로그인 문제면 다음 계정으로 넘어간다.
 *   도구 호출이 한 번이라도 있었으면 다음 계정에는 이어하기 머리말과 앞 워커의 마지막 assistant 글(4000자 이내)을 붙인다.
 * - 종료 코드: 성공 0 · 모든 계정이 한도/로그인 문제 3 · 그 밖의 실패는 자식 코드(없으면 1)이고 다음 계정으로 넘기지 않는다.
 * - stderr의 계정 표시는 별칭(이메일 @ 앞이나 폴더 이름)만 쓴다.
 * - 시험용: SYNK_CLAUDE_BIN(claude 실행 파일, .js면 node로 띄운다), SYNK_CLAUDE_SUBS_DIR(구독 폴더).
 */

const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { 클로드구독계정조회, 보드사용률찾기 } = require('./lib/클로드구독계정.js');

const 한도문구 = /(?:^Claude quota — |hit your (?:[\w-]+ )?limit|usage limit|rate[_ ]?limit|quota.*(?:exceeded|exhausted)|out of (?:usage|extra usage)|limit reached|429.*(?:quota|rate)|Claude.*한도|reached your .*limit|weekly limit|5-hour limit|Fable limit)/im;
const 로그인문구 = /(?:not logged in|failed to authenticate|\/login\b|login required|please run.*login|OAuth.*expired|invalid (?:oauth|access|refresh) token)/i;
const 이어하기머리말 = '앞 워커가 계정 한도로 중간에 멈췄다. 먼저 `git status`와 `git diff`로 이미 바뀐 것을 확인하고, 아래 원래 지시를 끝까지 이어서 완료하라. 이미 한 일을 되돌리거나 처음부터 다시 하지 마라.';
const 앞글최대 = 4000;

function 인자읽기(argv) {
  const 옵션 = { model: 'claude-opus-5-5', 지시문: null, 작업폴더: null, 넘길: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { 옵션.넘길 = argv.slice(i + 1); break; }
    const 값 = () => { if (i + 1 >= argv.length) throw new Error(`${a} 뒤에 값이 없다`); return argv[++i]; };
    if (a === '--model') 옵션.model = 값();
    else if (a === '--지시문') 옵션.지시문 = 값();
    else if (a === '--작업폴더') 옵션.작업폴더 = 값();
    else throw new Error(`모르는 인자: ${a}`);
  }
  return 옵션;
}

function 실행파일(env) {
  const bin = env.SYNK_CLAUDE_BIN || 'claude';
  return /\.(c|m)?js$/i.test(bin) ? { 명령: process.execPath, 앞인자: [bin] } : { 명령: bin, 앞인자: [] };
}

/** 자식 환경 — API 키 계열은 대소문자 상관없이 지우고, CLAUDE_CONFIG_DIR은 계정 폴더로(기본은 지움). */
function 자식환경(base, configDir) {
  const env = {};
  for (const [k, v] of Object.entries(base)) {
    const 큰 = k.toUpperCase();
    if (큰 === 'ANTHROPIC_API_KEY' || 큰 === 'ANTHROPIC_AUTH_TOKEN' || 큰 === 'CLAUDE_CONFIG_DIR') continue;
    env[k] = v;
  }
  if (configDir) env.CLAUDE_CONFIG_DIR = configDir;
  return env;
}

function 로그인email(계정, env) {
  const { 명령, 앞인자 } = 실행파일(env);
  try {
    const r = spawnSync(명령, [...앞인자, 'auth', 'status'], { env: 자식환경(env, 계정.configDir), encoding: 'utf8', timeout: 20000, windowsHide: true });
    const j = JSON.parse(String(r.stdout || '').trim());
    return j && j.loggedIn !== false && typeof j.email === 'string' ? j.email : null;
  } catch { return null; }
}

/** 계정 차례 — 사용률 모르는 계정은 auth status로 채우고, 오름차순, 100% 이상은 맨 뒤. */
function 계정차례(env = process.env) {
  const { 계정들 } = 클로드구독계정조회({ env });
  const 채움 = 계정들.map(a => {
    if (a.사용률 != null) return { ...a };
    const email = 로그인email(a, env);
    const 사용률 = email ? 보드사용률찾기(email, { env }) : null;
    const 앞 = email && email.includes('@') ? email.slice(0, email.indexOf('@')) : '';
    return { ...a, 이름: 앞 ? `${a.이름}(${앞})` : a.이름, 사용률 };
  });
  const 값 = a => (a.사용률 == null ? 50 : a.사용률);
  const 앞들 = 채움.filter(a => 값(a) < 100).sort((x, y) => 값(x) - 값(y));
  const 뒤들 = 채움.filter(a => 값(a) >= 100);
  return [...앞들, ...뒤들];
}

const 짧게 = (s, n = 160) => { const t = String(s).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };

/** 한 계정으로 한 번 돌린다 — { code, 결과, is_error, 도구수, 마지막글, session_id, 남은글 } */
function 한번돌리기({ 계정, 지시문, 옵션, env }) {
  return new Promise(resolve => {
    const { 명령, 앞인자 } = 실행파일(env);
    const args = [...앞인자, '-p', '--model', 옵션.model, '--permission-mode', 'auto', '--output-format', 'stream-json', '--verbose', ...옵션.넘길];
    const 상태 = { 결과: null, is_error: false, 도구수: 0, 마지막글: '', session_id: null, 남은글: '' };
    let child;
    try {
      child = spawn(명령, args, { env: 자식환경(env, 계정.configDir), cwd: 옵션.작업폴더 || process.cwd(), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    } catch (e) {
      resolve({ ...상태, code: 1, 남은글: String(e?.message || e) });
      return;
    }
    let 버퍼 = '';
    let 오류글 = '';
    const 줄처리 = line => {
      if (!line.trim()) return;
      let m;
      try { m = JSON.parse(line); } catch { 상태.남은글 += `${line}\n`; return; }
      if (m.session_id && !상태.session_id) 상태.session_id = m.session_id;
      if (m.type === 'assistant' && Array.isArray(m.message?.content)) {
        const 글들 = [];
        for (const b of m.message.content) {
          if (b?.type === 'text' && b.text) { 글들.push(b.text); process.stderr.write(`  ┊ ${짧게(b.text)}\n`); }
          else if (b?.type === 'tool_use') { 상태.도구수++; process.stderr.write(`  ┊ [도구] ${b.name}\n`); }
        }
        if (글들.length) 상태.마지막글 = 글들.join('\n');
      } else if (m.type === 'result') {
        상태.결과 = typeof m.result === 'string' ? m.result : (m.result == null ? '' : JSON.stringify(m.result));
        상태.is_error = Boolean(m.is_error) || (m.subtype && m.subtype !== 'success');
        if (m.session_id) 상태.session_id = m.session_id;
      }
    };
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', d => { 버퍼 += d; let i; while ((i = 버퍼.indexOf('\n')) >= 0) { 줄처리(버퍼.slice(0, i)); 버퍼 = 버퍼.slice(i + 1); } });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', d => { 오류글 += d; if (오류글.length > 20000) 오류글 = 오류글.slice(-20000); });
    child.stdin.on('error', () => {});
    child.on('error', e => { 오류글 += `\n${e?.message || e}`; });
    child.on('close', code => {
      if (버퍼) 줄처리(버퍼);
      resolve({ ...상태, code: code == null ? 1 : code, 남은글: `${상태.남은글}${오류글}` });
    });
    child.stdin.end(지시문);
  });
}

function 막힘종류(r) {
  if (!(r.is_error || r.code !== 0)) return null;
  // 워커 자신의 글(마지막글)은 보지 않는다 — 한도 코드를 다루는 작업이면 그 글에 limit 낱말이 흔해 엉뚱하게 넘어간다.
  const 글 = [r.결과 || '', r.남은글 || ''].join('\n');
  if (한도문구.test(글)) return '한도';
  if (로그인문구.test(글)) return '로그인';
  return null;
}

function 이어하기지시문(원래, 앞글) {
  const 붙일 = 앞글 ? `\n\n[앞 워커의 마지막 글]\n${앞글.length > 앞글최대 ? 앞글.slice(-앞글최대) : 앞글}` : '';
  return `${이어하기머리말}${붙일}\n\n[원래 지시]\n${원래}`;
}

async function 실행(argv, env = process.env) {
  const 옵션 = 인자읽기(argv);
  const 원래 = 옵션.지시문 ? fs.readFileSync(옵션.지시문, 'utf8').replace(/^﻿/, '') : fs.readFileSync(0, 'utf8');
  if (!원래.trim()) throw new Error('지시문이 비었다');
  const 차례 = 계정차례(env);
  process.stderr.write(`[오푸스워커] 계정 차례: ${차례.map(a => `${a.이름}${a.사용률 == null ? '' : `(${a.사용률}%)`}`).join(' → ')}\n`);
  let 일했음 = false;
  let 앞글 = '';
  for (let i = 0; i < 차례.length; i++) {
    const 계정 = 차례[i];
    const 지시문 = 일했음 ? 이어하기지시문(원래, 앞글) : 원래;
    process.stderr.write(`[오푸스워커] ${i + 1}/${차례.length}번째 시도 · 계정 ${계정.이름}${일했음 ? ' · 이어하기' : ''}\n`);
    const r = await 한번돌리기({ 계정, 지시문, 옵션, env });
    if (r.session_id) process.stderr.write(`[오푸스워커] session_id ${r.session_id}\n`);
    if (!r.is_error && r.code === 0 && r.결과 != null) {
      process.stdout.write(`${r.결과}\n`);
      process.stderr.write(`[오푸스워커] 완료 · 계정 ${계정.이름}\n`);
      return 0;
    }
    const 종류 = 막힘종류(r);
    if (!종류) {
      process.stderr.write(`[오푸스워커] 계정 ${계정.이름}에서 한도 아닌 실패(종료 ${r.code}) · 다음 계정으로 넘기지 않는다\n${짧게(r.결과 || r.남은글 || '', 2000)}\n`);
      return r.code || 1;
    }
    process.stderr.write(`[오푸스워커] 계정 ${계정.이름} ${종류} 문제 · 도구 호출 ${r.도구수}번 · 곧바로 다음 계정으로\n`);
    if (r.도구수 > 0) 일했음 = true;
    if (r.도구수 > 0 && r.마지막글) 앞글 = r.마지막글;
  }
  process.stderr.write('[오푸스워커] 모든 계정이 한도나 로그인 문제로 막혔다\n');
  return 3;
}

module.exports = { 실행, 계정차례, 막힘종류, 이어하기머리말, 자식환경 };

if (require.main === module) {
  실행(process.argv.slice(2)).then(code => { process.exitCode = code; }, e => {
    process.stderr.write(`[오푸스워커] ${e?.message || e}\n`);
    process.exitCode = 2;
  });
}
