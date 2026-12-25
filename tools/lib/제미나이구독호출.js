#!/usr/bin/env node
'use strict';
/**
 * Google AI 구독(agy에 로그인한 개인 Google 계정)으로 Gemini를 부르는 로컬 통로.
 * 2026-10-17 기준 agy 로그인은 Google AI Ultra 계정(77yuhbs)이다. 계정 확인은
 * `~/.gemini/antigravity-cli/cli.log`의 「authenticated successfully as」 줄로 한다(토큰은 보지 않는다).
 *
 * API 키·Vertex·Google Cloud 결제는 쓰지 않는다. `agy`의 저장된 개인 Google 로그인만 쓰고,
 * 빈 임시 폴더 + sandbox에서 한 번 호출한다. 지원하지 않는 모델은 다른 모델로 내리지 않고 멈춘다.
 * 답(stream-json의 result 사건)이 오면 agy가 끝나기를 기다리지 않고 받는다(10-19, `agy받기`).
 * 무료 API 몫이 찼을 때 `제미나이호출.js`가 같은 모델로 이 통로를 부른다(10-17 사용자 결정).
 *
 * 계정은 역할 차례로 고른다(12-07 — 카본검수 · 현지어대조 · 기본, tools/lib/제미나이역할.js). 고른 계정이 한도 · 서버 오류 · 로그인 · 설정으로
 * 막히면 그 계정을 잠깐 쉬게 하고 같은 요청을 다음 계정으로 보낸다(한 요청에 계정 셋까지).
 *
 * 웹 먼저(12-16): 부르기의 웹먼저나 손잡이의 --웹을 준 카본 부름만 Gemini Ultra 웹 카본이 먼저 받고, 웹이 던지면 agy로 한 번 넘긴다(아래 「웹」 절).
 * AI 스튜디오 먼저(12-18): 부르기의 스튜디오먼저나 손잡이의 --스튜디오를 준 카본 · 하이드로젠 high 부름은 같은 Ultra 계정의 AI 스튜디오 놀이터가
 * 먼저 받고, 던지면 agy로 한 번 넘긴다(아래 「AI 스튜디오 먼저」 절). 무료 등급이라 공개할 글 · 우리가 쓴 공개 카피만 보낸다.
 * 검수(역할 맹검 · 카본검수 · 현지어대조, 또는 검수 · --검수를 준 부름)는 2027-01-03까지 웹먼저 · 스튜디오먼저를 줘도 바로 agy다(12-24, 카본웹부르기.js 통로고르기).
 * 그림(12-24): 부르기의 그림들이나 손잡이의 --그림 <파일>(여러 번)을 주면 agy가 그림을 직접 열어 보고 답한다. 그림이 있는 부름은 늘 agy다.
 *   한 장이라도 열지 않고 낸 답은 받지 않는다 — agy가 남기는 도구 사건으로 확인한다(12-25, 연파일 · 연것확인).
 *
 * 사용:
 *   node tools/lib/제미나이구독호출.js --model <정책 모델> [--thinking high] [--역할 카본검수]
 *     [--schema <json>] -o <출력> [--timeout <ms>] [--웹 | --스튜디오] [--검수] [--그림 <파일> …]   (프롬프트 = stdin)
 *   const { 부르기 } = require('./제미나이구독호출.js');  → await 부르기({ model, prompt, schema, thinking, 역할, 웹먼저, 스튜디오먼저, 검수, 그림들 })
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const agy계정 = require('./agy계정.js');
const 제미나이역할 = require('./제미나이역할.js');

/* 이번 호출의 agy 계정(12-01 unmet23 더함 — tools/lib/agy계정.js). 가짜 agy(SYNK_AGY_BIN)로 시험할 때는
 * 시험이 계정 폴더를 따로 주지 않는 한 기본 계정만 쓴다 — 이 PC의 실제 계정 폴더를 시험이 읽지 않게. */
function 계정고르기(고르기 = () => agy계정.고르기()) {
  // 리눅스 서버(tools/서버자동화 · synk-argon-ultra)는 다중 계정 장부 없이 지금 HOME의 agy 로그인 하나만 쓴다.
  // 단, 로그인된 서버 홈(SYNK_AGY_HOMES)이 있으면 그 홈들을 역할 차례로 돌린다(12-11).
  if (process.env.SYNK_AGY_SINGLE_ACCOUNT === '1' && !agy계정.서버홈있나()) return agy계정.단일계정();
  // 계정을 지정했으면 늘 고르기를 거친다 — 없는 계정이면 멈추고, 기본 계정으로 조용히 넘어가지 않는다(GPT GA3).
  // 시험 길은 가짜 agy(.js)일 때뿐이다 — 실제 agy 경로를 SYNK_AGY_BIN에 줘도 고르기를 거친다(GPT agy-unmet23-e GA1)
  if (agy계정.가짜agy() && !process.env.SYNK_AGY_ACCOUNTS_DIR && !process.env.SYNK_AGY_ACCOUNT && !agy계정.서버홈있나()) return { 이름: '기본', 집: null, 몫: null, 까닭: '시험' };
  return 고르기();
}

const 경로표 = Object.freeze({
  /* 12-03 `agy models` 실측: gemini-3.8-flash-*가 agy에서 빠져 부르면 「invalid model selection」으로 바로 실패한다.
   * 그 자리에 들어온 gemini-4-hydrogen(high가 몽골어 직역을 7.6초에 냈다 — 카본 23.0초)을 구독 역번역에 쓴다.
   * gemini-3.8-flash 요청은 아래 하이드로젠올림()이 같은 사고 수준의 hydrogen으로 바꾼다(AI Studio 무료 API에는 3.8-flash가 그대로 있다). */
  'gemini-4-hydrogen': Object.freeze({
    low: 'gemini-4-hydrogen-low',
    medium: 'gemini-4-hydrogen-medium',
    high: 'gemini-4-hydrogen-high',
    xhigh: 'gemini-4-hydrogen-xhigh',
  }),
  /* gemini-4-argon은 경로표에서 뺐다 — 아르곤을 달라는 요청은 아래 카본올림()이 gemini-4-carbon high로 바꾼다.
   * (10-18에 몽골어 검문 비교용으로 더했던 줄. 11-11 「전부 카본」 뒤에도 옛 문서 · 예약 · 세션이 --model gemini-4-argon을
   * 계속 넘겨 그대로 아르곤으로 돌았다 — 11-11 유호님 「왜 아직 적용이 안되고 다 아르곤으로 작업하고있는거지」.) */
  /* 11-11 유호님 「제미나이 관련한 검수나 이미지 생성 · 딥리서치 전부 카본(max)」 — 아르곤 검수 · 문법 채점의 기본 모델.
   * agy 1.5.5 목록은 low · medium · high까지이고 `--effort max`는 「gemini-4-carbon has no "max" effort」로 거절된다 —
   * 이 통로에서 가장 높은 수준은 high다(현장 노트 AI_CLI). */
  'gemini-4-carbon': Object.freeze({
    low: 'gemini-4-carbon-low',
    medium: 'gemini-4-carbon-medium',
    high: 'gemini-4-carbon-high',
  }),
  'gemini-4-neon': Object.freeze({
    low: 'gemini-4-neon-low',
    medium: 'gemini-4-neon-medium',
    high: 'gemini-4-neon-high',
    xhigh: 'gemini-4-neon-xhigh',
  }),
});

function 값(argv, 이름) {
  const i = argv.indexOf(이름);
  if (i < 0) return null;
  const v = argv[i + 1];
  if (!v || /^--?/.test(v)) throw new Error(`${이름} 뒤에 값이 없다`);
  return v;
}
/* 아르곤 요청(gemini-4-argon, 수준 붙은 slug 포함)은 수준과 상관없이 카본 가장 높은 단계(high)로 올린다.
 * 올렸으면 올림에 원래 요청을 적어 돌려준다 — 부르는 쪽 기록 · 경고에 쓴다. */
function 카본올림(model, thinking = 'high') {
  const 요청 = String(model || '');
  if (!/^gemini-4-argon(?:-(?:low|medium|high))?$/.test(요청)) return { model, thinking, 올림: null };
  return { model: 'gemini-4-carbon', thinking: 'high', 올림: `${요청}/${thinking || 'high'}` };
}
/* agy에서 빠진 gemini-3.8-flash 요청을 같은 사고 수준의 gemini-4-hydrogen으로 올린다(12-03).
 * 수준 규칙: 이름에 수준이 붙었으면(gemini-3.8-flash-low) 그 수준을 쓴다 — agy 관례대로 slug가 수준을 고른다(아래 --effort 주석).
 *   수준이 안 붙은 이름(gemini-3.8-flash)이면 thinking 인자(없으면 high)를 쓴다.
 * 3.8-flash에 있던 low · medium · high만 올린다. 그 밖의 수준(xhigh · 엉뚱한 값)은 올리지 않고 그대로 돌려줘
 * 구독모델()이 「지원하지 않는 픽」으로 멈추게 한다 — 다른 수준으로 내리거나 조용히 바꾸지 않는다. */
const 플래시수준 = ['low', 'medium', 'high'];
function 하이드로젠올림(model, thinking = 'high') {
  const 요청 = String(model || '');
  const m = /^gemini-3\.8-flash(?:-(low|medium|high))?$/.exec(요청);
  if (!m) return { model, thinking, 올림: null };
  const 수준 = m[1] || String(thinking || 'high');
  if (!플래시수준.includes(수준)) return { model, thinking, 올림: null };
  return { model: 'gemini-4-hydrogen', thinking: 수준, 올림: m[1] ? 요청 : `${요청}/${수준}` };
}
function 구독모델(model, thinking = 'high') {
  const 요청모델 = model;
  ({ model, thinking } = 카본올림(model, thinking));
  ({ model, thinking } = 하이드로젠올림(model, thinking));
  const 모델 = 경로표[String(model)];
  const 고른것 = 모델 && 모델[String(thinking || 'high')];
  if (!고른것) {
    const 가능한것 = Object.entries(경로표)
      .flatMap(([m, levels]) => Object.keys(levels).map((level) => `${m}/${level}`)).join(' · ');
    const 플래시 = /^gemini-3\.8-flash/.test(String(요청모델 || ''))
      ? ` (gemini-3.8-flash는 agy에서 빠져 ${플래시수준.join(' · ')}만 gemini-4-hydrogen으로 올린다)` : '';
    throw new Error(`Google AI 구독 통로가 지원하지 않는 픽 ${model}/${thinking || 'high'}${플래시} — 가능: ${가능한것}. 다른 모델로 자동 대체하지 않는다.`);
  }
  return 고른것;
}

function 실행파일() {
  if (process.env.SYNK_AGY_BIN) return process.env.SYNK_AGY_BIN;
  if (process.platform === 'win32') {
    const p = path.join(os.homedir(), 'AppData', 'Local', 'agy', 'bin', 'agy.exe');
    if (fs.existsSync(p)) return p;
  }
  return 'agy';
}

/* SYNK_AGY_BIN이 .js면 node로 띄운다 — 시험의 가짜 agy(Windows는 .js를 바로 실행하지 못한다). */
function 실행할것(bin = 실행파일()) {
  return /\.[cm]?js$/i.test(bin) ? { 파일: process.execPath, 앞인자: [bin] } : { 파일: bin, 앞인자: [] };
}

function 설정파일() {
  return process.env.SYNK_AGY_SETTINGS
    || path.join(os.homedir(), '.gemini', 'antigravity-cli', 'settings.json');
}

/**
 * Antigravity는 false 기본값을 파일에서 생략하는 희소 저장을 쓴다. 따라서 값 없음과 false는 안전하고,
 * true만 거절한다. API 키 제공자 선택도 구독 호출이 아니므로 거절한다.
 */
function 구독설정확인(파일 = 설정파일()) {
  if (!fs.existsSync(파일)) return { useG1Credits: false, sparseDefault: true };
  let j;
  try { j = JSON.parse(fs.readFileSync(파일, 'utf8')); }
  catch (e) { throw new Error(`Antigravity 설정 JSON을 못 읽었다: ${e.message}`); }
  if (j.useG1Credits === true) {
    throw new Error('Antigravity의 Use G1 Credits가 켜져 있다. 구독 기본 몫 소진 뒤 크레딧을 쓰지 않도록 먼저 꺼야 한다.');
  }
  if (j.modelProvider) {
    throw new Error(`Antigravity modelProvider=${j.modelProvider}는 계정 구독 통로가 아니다. modelProvider를 지우고 Google 로그인으로 돌아가야 한다.`);
  }
  return { useG1Credits: false, sparseDefault: j.useG1Credits === undefined };
}

/* stream-json 한 줄을 사건으로 읽는다. JSON이 아니면 멈춘다(출력 모양이 바뀐 agy를 조용히 넘기지 않는다). */
function 사건읽기(줄, 번호) {
  try { return JSON.parse(줄); }
  catch (e) { throw new Error(`agy 출력 ${번호}번째 줄이 JSON이 아니다: ${줄.slice(0, 160)}`); }
}

/* 다 받은 출력에서 init과 하나뿐인 result를 꺼낸다(저장해 둔 출력 다시 읽기). 호출 중에는 agy받기가 줄마다 읽는다. */
function 결과읽기(stdout) {
  const 줄들 = String(stdout || '').split(/\r?\n/).filter((s) => s.trim());
  const 사건들 = 줄들.map((줄, i) => 사건읽기(줄, i + 1));
  const 결과들 = 사건들.filter((e) => e && e.event === 'result' && e.result).map((e) => e.result);
  if (결과들.length !== 1) throw new Error(`agy 완료 결과가 하나가 아니다(받은 수 ${결과들.length})`);
  const init = 사건들.find((e) => e && e.event === 'init' && e.init);
  return { init: init ? init.init : null, result: 결과들[0] };
}

/* 이 사건이 파일을 연 것이면 그 경로(agy가 적은 그대로), 아니면 '' — stream-json은 도구를 쓸 때마다 step_update를 남긴다(12-25 실측).
 * 그림 · 영상을 열면 read_file이 DONE으로 끝나고, 없는 파일은 ERROR다. 그림이 아닌 파일은 글로 열려 DONE이어도 output에
 * 「1 lines, 1 bytes」가 붙는다 — 그림 · 영상을 본 것이 아니니 세지 않는다. */
const 여는도구 = new Set(['read_file', 'view_file']);
function 연파일(사건) {
  const s = 사건 && 사건.event === 'step_update' && 사건.step_update;
  if (!s || s.step_type !== 'tool' || s.state !== 'DONE' || !여는도구.has(s.tool_name)) return '';
  const 정보 = s.tool_info || {};
  if (정보.error || /^\d+ lines?, \d+ bytes/.test(String(정보.output || ''))) return '';
  return Object.values(정보.parameters || {}).find((v) => typeof v === 'string') || ''; // { Path, ImageOptions? · VideoOptions? }
}

/** 방에 붙인 그림 · 영상을 agy가 모두 열고 답했나(받음 = agy받기의 결과). 하나라도 열지 않았으면 던진다 — 보지 않은 것을 본 척한 검수를 받지 않게.
 *  이번 방에 둔 그 파일이어야 한다. 이름만 같은 다른 폴더의 파일을 연 것은 세지 않는다. 방 경로는 줄인 이름(RUNNER~1)이나 링크일 수 있어 풀린 경로로도 본다. */
function 연것확인(받음, 방, 이름들) {
  const 꼴 = (...길) => { const p = path.resolve(...길).normalize('NFC'); return process.platform === 'win32' ? p.toLowerCase() : p; };
  const 연 = new Set((받음.연것 || []).map((p) => 꼴(방, p)));
  const 안연 = 이름들.filter((n) => ![방, fs.realpathSync.native(방)].some((d) => 연.has(꼴(d, n))));
  if (안연.length) throw new Error(`agy가 붙인 파일을 열지 않고 답했다(${안연.join(', ')}) — 보지 않고 낸 답이라 받지 않는다. 같은 명령으로 다시 부른다`);
}

/** 한 번에 실어 보내는 그림 · 영상의 합. 모델은 같은 영상을 구간마다 여러 번 열고, 열 때마다 파일 크기가 요청에 더해진다. 한 요청이 24MiB(글자로 바꾼 뒤라
 *  날것 18.8MB, agy 1.6.2부터는 64MiB)를 넘으면 agy가 오래된 것부터 빼고 이름과 크기만 보낸다. 한 파일이 그보다 크면 처음 연 것부터 빠져 한 번도 못 보는데,
 *  파일은 「열었다」로 남아 연것확인이 못 잡는다(12-25 실측: 영상 관문 회귀시험 스무 편 가운데 열아홉이 그렇게 「흠 없음」이었다). */
const 한번에바이트 = 16_000_000;

/** 새로 연 그림 · 영상이 정말 모델에 실렸나(기록파일 = 이 호출의 --log-file, 차례 = agy받기가 준 「모델 부름마다 그 앞에서 새로 연 수」). 안 실렸으면 던진다.
 *  빠지는 것은 오래된 것부터라, 빠진 수가 그 전 차례까지 연 수를 넘지 않으면 새로 연 것은 모두 실린 것이다(12-25에 세 크기 스물두 부름에서 맞았다).
 *  기록이 없는 부름(기본 계정 · 시험)은 보지 못한다. 부름 수가 서로 달라 맞춰 볼 수 없으면, 빠진 것이 있을 때 받지 않는다. */
function 닿은것확인(기록파일, 차례 = []) {
  let 글 = '';
  try { 글 = 기록파일 ? fs.readFileSync(기록파일, 'utf8') : ''; } catch { return; }
  const 빠짐 = [], 크기 = new Set();
  let 지금 = 0, 앞서연 = 0;
  for (const 줄 of 글.split('\n')) {
    const m = /degrading over-budget media \([^)]*?mime="([^"]*)"[^)]*?size=(\d+)\)/.exec(줄);
    if (m) { 지금 += 1; 크기.add(`${m[1]} ${(Number(m[2]) / 1e6).toFixed(1)}MB`); }
    else if (/streamGenerateContent/.test(줄)) { 빠짐.push(지금); 지금 = 0; }
  }
  if (!크기.size) return;
  const 맞춤 = 차례.length === 빠짐.length;
  const 못봄 = !맞춤 || 빠짐.some((n, i) => { const 못실림 = 차례[i] > 0 && n > 앞서연; 앞서연 += 차례[i]; return 못실림; });
  if (못봄) throw new Error(`agy가 파일이 커서 빼고 이름만 보냈다(${[...크기].join(', ')}${맞춤 ? '' : `, 부름 ${차례.length}번과 기록 ${빠짐.length}번이 달라 맞춰 보지 못함`}) — 모델이 보지 못한 답이라 받지 않는다. 합쳐서 ${한번에바이트 / 1e6}MB 아래로 나누거나 줄여 다시 부른다`);
}

/* 받은 init·result를 지금까지와 같은 기록 모양으로 만든다. 성공이 아니거나, 고른 모델이 요청과 다르거나,
 * 답이 비었으면 멈춘다. */
function 기록만들기({ init, result }, { model, thinking, selectedModel }) {
  if (result.status !== 'SUCCESS') throw new Error(`agy 상태 ${result.status}: ${result.error || '(원인 없음)'}`);
  if (init && init.model && init.model !== selectedModel) {
    throw new Error(`agy가 고른 모델이 요청과 다르다: 요청 ${selectedModel} · 실행 ${init.model}`);
  }
  const text = result.structured_output !== undefined
    ? JSON.stringify(result.structured_output)
    : String(result.response || '').trim();
  if (!text) throw new Error('agy가 빈 답을 냈다');
  return {
    text,
    modelVersion: selectedModel,
    finishReason: result.status,
    usage: result.usage || null,
    route: 'google-ai-subscription',
    requestedModel: model,
    requestedThinking: thinking,
    selectedModel,
  };
}

/* agy와 그 아래 프로세스(상태줄 명령·업데이터 등)를 함께 닫는다. 이미 끝났으면 아무것도 하지 않는다. */
function 묶음닫기(p) {
  if (!p.pid || p.exitCode !== null || p.signalCode !== null) return false;
  if (process.platform === 'win32') {
    try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 15_000 }); }
    catch { /* 그사이 끝났다 */ }
  } else {
    try { process.kill(-p.pid, 'SIGKILL'); }
    catch { try { p.kill('SIGKILL'); } catch { /* 그사이 끝났다 */ } }
  }
  return true;
}

function 쉬기(ms) { return new Promise((r) => setTimeout(r, ms).unref()); }

/* 답을 낸 agy가 스스로 끝날 틈. 짧은 호출은 1초 안에 끝난다(10-19 실측). */
const 끝남여유Ms = 5_000;

/**
 * agy를 띄워 stdout을 줄마다 읽는다. 끝나기를 기다렸다 읽지 않는다 — 10-19 긴 검수에서 agy가 답(result 사건)을
 * 3분 만에 내고도 17분 넘게 끝나지 않아, 종료를 기다리던 spawnSync가 시간 제한에 걸려 받은 답까지 버렸다.
 * result가 오면 { init, result, 연것(열어 본 파일 경로들), 차례(모델 부름마다 그 앞에서 새로 연 수), 닫기 }로 바로 풀린다. 닫기()는 스스로 끝날 틈(여유Ms)을 준 뒤 아직 살아 있으면
 * 묶음을 닫고, 닫았으면 true를 돌려준다. result 전에 끝나거나, 제한Ms가 지나거나, JSON이 아닌 줄이 오면
 * 묶음을 닫고 오류로 끝난다.
 */
function agy받기({ args, cwd, input, env, 제한Ms = 330_000, 여유Ms = 끝남여유Ms, bin = 실행파일() }) {
  const { 파일, 앞인자 } = 실행할것(bin);
  const p = spawn(파일, [...앞인자, ...args], {
    cwd, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
    detached: process.platform !== 'win32', // POSIX는 프로세스 그룹째 닫으려고 새 그룹으로 띄운다
  });
  const 끝남 = new Promise((r) => p.once('exit', r));
  let 진단 = '';
  p.stderr.setEncoding('utf8');
  p.stderr.on('data', (d) => { 진단 = (진단 + d).slice(-64 * 1024); });
  const 진단끝 = () => 진단.trim().split(/\r?\n/).filter(Boolean).slice(-3).join(' / ') || '(진단 없음)';
  const 정리 = () => { p.stdin.destroy(); p.stdout.destroy(); p.stderr.destroy(); p.unref(); };

  const 첫결과 = new Promise((resolve, reject) => {
    let 버퍼 = '';
    let 번호 = 0;
    let init = null;
    let 정해짐 = false;
    let 나감후 = null;
    const 연것 = [], 차례 = [];
    let 새로연 = 0;
    const 제한 = setTimeout(() => 끝(new Error(`agy가 ${Math.round(제한Ms / 1000)}초 안에 결과를 내지 않았다(시간 제한)`)), 제한Ms);
    function 끝(e, 값) {
      if (정해짐) return;
      정해짐 = true;
      clearTimeout(제한);
      clearTimeout(나감후);
      if (e) reject(e); else resolve(값);
    }
    function 줄읽기(줄) {
      if (정해짐 || !줄.trim()) return;
      let 사건;
      try { 사건 = 사건읽기(줄, ++번호); } catch (e) { 끝(e); return; }
      if (사건 && 사건.event === 'init' && 사건.init) init = 사건.init;
      const 연 = 연파일(사건);
      if (연) { 연것.push(연); 새로연 += 1; }
      if (사건?.step_update?.step_type === 'agent_response' && 사건.step_update.state === 'DONE') { 차례.push(새로연); 새로연 = 0; }
      if (사건 && 사건.event === 'result' && 사건.result) 끝(null, { init, result: 사건.result, 연것, 차례 });
    }
    const 남은줄 = () => { const 줄 = 버퍼; 버퍼 = ''; 줄읽기(줄); };
    const 결과없음 = (code, signal) => {
      남은줄();
      끝(new Error(`agy가 결과 없이 끝났다(종료 ${code ?? signal}): ${진단끝()}`));
    };
    p.stdout.setEncoding('utf8');
    p.stdout.on('data', (d) => {
      if (정해짐) return; // 결과 뒤에도 읽어 버린다 — 파이프가 차서 agy가 끝나지 못하는 일이 없게
      버퍼 += d;
      let i;
      while ((i = 버퍼.indexOf('\n')) >= 0) {
        const 줄 = 버퍼.slice(0, i);
        버퍼 = 버퍼.slice(i + 1);
        줄읽기(줄);
      }
      if (버퍼.length > 32 * 1024 * 1024) 끝(new Error('agy 출력 한 줄이 32MB를 넘었다'));
    });
    p.stdout.on('end', 남은줄);
    p.on('error', (e) => 끝(new Error(`agy 실행 실패: ${e.message}`)));
    p.on('close', 결과없음);
    /* 손주 프로세스가 파이프를 물고 있으면 close가 오지 않는다 — 끝난 뒤 1초 안에 남은 줄을 마저 본다. */
    p.on('exit', (code, signal) => { if (!정해짐) 나감후 = setTimeout(() => 결과없음(code, signal), 1_000); });
    p.stdin.on('error', () => { /* 읽기 전에 끝난 agy — 끝난 쪽 오류로 알린다 */ });
    p.stdin.end(input, 'utf8');
  });

  return 첫결과.then(
    (받음) => ({
      ...받음,
      async 닫기() {
        if (p.exitCode === null && p.signalCode === null) await Promise.race([끝남, 쉬기(여유Ms)]);
        const 닫음 = 묶음닫기(p);
        if (닫음) await Promise.race([끝남, 쉬기(2_000)]);
        정리();
        return 닫음;
      },
    }),
    async (e) => {
      if (묶음닫기(p)) await Promise.race([끝남, 쉬기(2_000)]);
      정리();
      throw e;
    },
  );
}

function 임시방지우기(방, 지우기 = fs.rmSync) {
  const 임시루트 = path.resolve(os.tmpdir()) + path.sep;
  const 대상 = path.resolve(방);
  if (!대상.startsWith(임시루트) || !path.basename(대상).startsWith('synk-agy-review-')) {
    throw new Error(`임시방 경계 밖은 지우지 않는다: ${대상}`);
  }
  /* agy가 띄우는 `--bg-updater`가 이 방을 작업 폴더로 물려받아 잠깐 잡고 있는다(10-14 실측: 답은 받았는데
   * 지우기가 EPERM으로 터져 호출 전체가 실패로 나갔다). 몇 초 기다리며 다시 지우고, 그래도 안 되면
   * 방만 남기고 알린다 — 이미 받은 답을 임시 폴더 때문에 버리지 않는다. */
  try {
    지우기(대상, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
    return true;
  } catch (e) {
    console.error(`주의: 임시방을 못 지워 남겨 둔다(${e.code || e.message}) — ${대상}`);
    return false;
  }
}

function 비밀환경걷기(env = process.env) {
  const 안전 = { ...env };
  for (const 이름 of [
    'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY',
    'GOOGLE_APPLICATION_CREDENTIALS', 'GOOGLE_GEMINI_BASE_URL', 'SYNK_ALLOW_PAID_API',
  ]) delete 안전[이름];
  return 안전;
}

/* agy는 에이전트라 전역 GEMINI.md를 읽고 「먼저 자료를 보자」며 도구를 부르기도 한다. 도구를 부르면
 * 전역 PreToolUse 훅이 돌고, 10-14에는 그 훅(없는 파일을 가리키는 orca-status)이 CP949 오류문을 내
 * agy가 `proto: … invalid UTF-8`로 통째로 실패했다(몽골어 검문 문법 층). 이 통로의 일은 «모델에게 한 번
 * 묻기»이므로 도구 없이 주어진 글만 보고 답하라고 앞에 붙인다. */
const 도구없이 = '[이 요청은 도구 없이 답한다] 파일 읽기·명령 실행·검색 같은 도구를 쓰지 말고, '
  + '아래에 주어진 글만 보고 바로 답해라. 다른 문서를 읽어야 하는 요청이 아니다.\n\n';

/* ── 그림(12-24) ──────────────────────────────────────────────────
 * 그림을 붙이는 검수(화면 묶음의 「후」 캡처 · 시안 맹검)는 웹만 그림을 봐서 웹 줄에 섰다. 12-24 유호님 「웹으로 하지말고 … 전부 cli 나 터미널로」에 맞춰
 * agy도 그림을 본다 — 이번 호출의 빈 방에 그림1.png … 으로 베껴 두고, 그 파일만 read_file로 열게 한다(영상 직시청 carbonWatchFiles와 같은 길).
 * 12-24 실측: 390px 캡처 한 장 100초, 1440px 두 장과 390px 한 장(가장 큰 것 2.0MB) 133초에 화면 글자를 그대로 읽었다. */
const 그림한도 = 10;
const 그림꼴 = /\.(?:png|jpe?g|webp)$/i;
/** 앞 열두 바이트로 본 그림인가(PNG · JPEG · WebP) — 이름만 그림인 파일은 agy가 글로 연다(12-25). */
const 그림머리인가 = (b) => /^(?:\x89PNG\r\n\x1a\n|\xff\xd8\xff|RIFF[^]{4}WEBP)/.test(b.toString('latin1'));
/** 방에 베낄 때의 이름(그림1.png …) — 부르는 쪽이 의뢰 글에 어느 그림인지 적을 때도 이것을 쓴다. */
const 그림이름들 = (그림들) => 그림들.map((g, i) => `그림${i + 1}${path.extname(g).toLowerCase()}`);
const 그림보고 = (이름들) => `[이 요청은 그림 ${이름들.length}장을 눈으로 보고 답한다] 먼저 현재 작업 폴더의 그림 파일 ${이름들.join(', ')}을(를) read_file 도구(ImageOptions의 MediaResolution은 high)로 하나도 빠짐없이 직접 열어 본다. `
  + '그 밖의 파일 읽기·명령 실행·검색은 하지 말고, 그 그림과 아래에 주어진 글만 보고 답해라. 열지 못한 그림이 있으면 본 척하지 말고 어느 것을 못 열었는지 답에 적어라.\n\n';

/** 붙일 그림을 확인해 절대 경로로 돌려준다 — 없는 파일 · 빈 파일 · 그림이 아닌 파일(이름만 그림인 것도)은 부르기 전에 멈춘다. 정말 열었는지는 부른 뒤 연것확인이 본다. */
function 그림확인(그림들) {
  const 목록 = (그림들 == null ? [] : Array.isArray(그림들) ? 그림들 : [그림들]).map((g) => path.resolve(String(g)));
  if (목록.length > 그림한도) throw new Error(`그림은 한 번에 ${그림한도}장까지다(받은 수 ${목록.length})`);
  for (const g of 목록) {
    if (!그림꼴.test(g)) throw new Error(`그림 파일(png · jpg · webp)이 아니다: ${g}`);
    let 크기 = 0;
    try { 크기 = fs.statSync(g).size; } catch { throw new Error(`그림 파일이 없다: ${g}`); }
    if (!크기) throw new Error(`그림 파일이 비었다: ${g}`);
    const 머리 = Buffer.alloc(12), fd = fs.openSync(g, 'r');
    try { fs.readSync(fd, 머리, 0, 12, 0); } finally { fs.closeSync(fd); }
    if (!그림머리인가(머리)) throw new Error(`그림이 아니거나 깨진 파일이다(png · jpg · webp 머리가 없다): ${g}`);
  }
  const 합 = 목록.reduce((n, g) => n + fs.statSync(g).size, 0);
  if (합 > 한번에바이트) throw new Error(`그림을 합쳐 ${(합 / 1e6).toFixed(1)}MB라 agy가 이름만 보낸다 — 한 번에 ${한번에바이트 / 1e6}MB 아래로 나누거나 jpg로 줄여 보낸다`);
  return 목록;
}

/* ── 웹 ──────────────────────────────────────────────────────────
 * 12-16 유호님 「이것도 전부 옮겨」 — 글만 주고받는 PC 예약 가운데 이 통로를 쓰는 셋(그록 콜드메일 초안 · 영업 메일 다시 쓰기 ·
 * 티스토리 주간 검사)의 카본은 Gemini Ultra 웹 카본(tools/lib/카본웹부르기.js, 종류 「글」)이 먼저 받는다. 웹먼저(부르기) · --웹(손잡이)을
 * 준 부름만 이렇게 돌고, 주지 않은 부름(몽골어 · 현지어 대조, 문의 답장 등)은 예전 그대로 agy다. 웹이 던지면(못 보냄 · 늦음 · 꼴 아님)
 * 까닭 한 줄을 남기고 같은 요청을 agy로 한 번 넘긴다. 의뢰 전문은 글 파일로 붙이고, agy에 붙이던 「도구 없이」와 같은 뜻을 지시에 적는다.
 * 웹으로 가는 때와 시간 바닥(답분 20, 의뢰가 100KB를 넘으면 30 · 제한 35분)은 tools/lib/카본웹먼저.js 한 곳에 둔다. */
const 웹지시 = '이 대화는 SYNK의 글 의뢰다. 첨부한 글 파일 「의뢰」가 의뢰서 전문이다. 처음부터 끝까지 읽고 그 안의 지시를 그대로 따르라.\n'
  + '검색하거나 다른 자료를 찾지 말고, 의뢰서에 주어진 글만 보고 답한다.';

/** 이 부름을 웹이 먼저 받을까 — 카본(아르곤 요청은 카본으로 올린다)이고 카본웹먼저.웹먼저인가가 「예」일 때. 시험웹(웹묻기를 바꿔 끼운 시험)은 가짜 agy여도 본다.
 *  검수면 2027-01-03까지 아니오다(지금은 시험이 바꿔 끼운다). */
function 웹으로갈까({ model, thinking = 'high', env = process.env, 플랫폼 = process.platform, 시험웹 = false, 검수 = false, 지금 } = {}) {
  if (카본올림(model, thinking).model !== 'gemini-4-carbon') return false;
  return require('./카본웹먼저.js').웹먼저인가({ env: 시험웹 ? { ...env, SYNK_AGY_BIN: '' } : env, 플랫폼, 검수, 지금 });
}

/** 웹 카본에 한 번 묻고 agy 기록과 같은 꼴로 돌려준다(route gemini-web · 통로 웹). 스키마가 없으면 받을꼴 「글」(웹받을꼴 json이면 JSON 하나). */
async function 웹으로부르기({ model, thinking = 'high', prompt, schema = null, 받을꼴 = null, 역할, timeoutMs, 웹묻기 = null, 알리기 = (s) => console.error(s) }) {
  const { 웹바닥, 웹답분 } = require('./카본웹먼저.js');
  const 글 = String(prompt ?? '');
  const r = await (웹묻기 || require('./카본웹부르기.js').카본웹묻기)({
    지시: 웹지시, 글자료: [{ 이름: '의뢰', 글 }],
    ...(schema ? { 스키마: schema } : { 받을꼴: 받을꼴 === 'json' ? 'json' : '글' }),
    역할: 제미나이역할.역할정하기(역할), 답분: 웹답분(글), 제한ms: Math.max(웹바닥.제한ms, Number(timeoutMs) || 0), 알리기,
  });
  const text = String(r?.text ?? '').trim();
  if (!text) throw new Error('카본 웹이 빈 답을 냈다');
  const selectedModel = r.selectedModel || 'gemini-4-carbon-web';
  return {
    text, modelVersion: selectedModel, finishReason: 'SUCCESS', usage: null, route: 'gemini-web',
    requestedModel: model, requestedThinking: thinking, selectedModel, 통로: '웹',
  };
}

const 웹막힘줄 = (e) => require('./카본웹먼저.js').막힘줄(e);

/* ── AI 스튜디오 먼저(12-18) ──────────────────────────────────────
 * 12-17 유호님 「옮겨 줘」 — LAB 판본의 현지어 · 몽골어 대조(tools/현지어대조.js · tools/몽골어대조.js)는 같은 Ultra 계정의 AI 스튜디오 놀이터
 * (tools/아르곤스튜디오.js — 카본웹부르기.js의 곳 「스튜디오」)가 먼저 받고, 던지면 까닭 한 줄을 남기고 agy로 한 번 넘긴다. 스튜디오먼저(부르기)를 준
 * 부름만 이렇게 돈다. 놀이터는 API와 같은 맨 모델이라 몽골어대조.js 기본 문(무료 API 키)과 결이 같고, agy가 부를 모델을 이름 그대로 고른다(아르곤은 카본,
 * 3.8-flash는 하이드로젠으로 올린 뒤). 카본 · 하이드로젠 high만 보낸다 — 놀이터 목록에 있는 것을 12-18에 확인했고, 목록에 없는 이름은 「모델없음」으로
 * 그 계정 줄의 스튜디오를 12시간 쉬게 하니 보내지 않는다. 무료 등급이라 입력이 검토 · 학습에 쓰일 수 있다 — 우리가 쓴 공개 카피만 넣는 두 도구만
 * 이 손잡이를 준다(문의 답장처럼 남의 글이 든 부름은 주지 않는다). 먼저 가는 때(Windows · 손 스위치 · 가짜 agy 아님)는 웹먼저와 같다. */
const 스튜디오모델들 = Object.freeze(['gemini-4-carbon', 'gemini-4-hydrogen']);
const 스튜디오제한ms = 20 * 60_000; // 줄 기다림까지 친 바닥 — 짧은 대조 글은 보낸 뒤 1분 안팎에 온다(12-18 실측)

/** 놀이터에서 고를 모델 — agy가 부를 이름(아르곤 → 카본, 3.8-flash → 하이드로젠)이 카본 · 하이드로젠의 high일 때만, 아니면 null. */
function 스튜디오모델고르기(model, thinking = 'high') {
  let r = 카본올림(model, thinking);
  r = 하이드로젠올림(r.model, r.thinking);
  return 스튜디오모델들.includes(String(r.model)) && String(r.thinking || 'high') === 'high' ? String(r.model) : null;
}

/** 이 부름을 AI 스튜디오가 먼저 받을까 — 보낼 모델이 있고 카본웹먼저.웹먼저인가가 「예」일 때. 시험웹 · 검수 · 지금은 웹으로갈까와 같다. */
function 스튜디오로갈까({ model, thinking = 'high', env = process.env, 플랫폼 = process.platform, 시험웹 = false, 검수 = false, 지금 } = {}) {
  if (!스튜디오모델고르기(model, thinking)) return false;
  return require('./카본웹먼저.js').웹먼저인가({ env: 시험웹 ? { ...env, SYNK_AGY_BIN: '' } : env, 플랫폼, 검수, 지금 });
}

/** AI 스튜디오에 한 번 묻고 agy 기록과 같은 꼴로 돌려준다(route ai-studio · 통로 스튜디오). 지시 한도가 없어 의뢰를 그대로 싣는다.
 *  스키마가 없으면 받을꼴 「글」(받을꼴 json이면 JSON 하나 — JSON이 아닌 답은 던져 agy로 넘긴다). */
async function 스튜디오로부르기({ model, thinking = 'high', prompt, schema = null, 받을꼴 = null, 역할, timeoutMs, 웹묻기 = null, 알리기 = (s) => console.error(s) }) {
  const 모델 = 스튜디오모델고르기(model, thinking);
  if (!모델) throw new Error(`AI 스튜디오로 보내지 않는 모델 ${model}/${thinking || 'high'}`);
  const r = await (웹묻기 || require('./카본웹부르기.js').카본웹묻기)({
    지시: String(prompt ?? ''),
    ...(schema ? { 스키마: schema } : { 받을꼴: 받을꼴 === 'json' ? 'json' : '글' }),
    역할: 제미나이역할.역할정하기(역할), 곳: '스튜디오', 스튜디오: { 모델 }, 제한ms: Math.max(스튜디오제한ms, Number(timeoutMs) || 0), 알리기,
  });
  const text = String(r?.text ?? '').trim();
  if (!text) throw new Error('AI 스튜디오가 빈 답을 냈다');
  const selectedModel = r.selectedModel || `${모델}-studio`;
  return {
    text, modelVersion: selectedModel, finishReason: 'SUCCESS', usage: null, route: 'ai-studio',
    requestedModel: model, requestedThinking: thinking, selectedModel, 통로: '스튜디오',
  };
}

const 스튜디오막힘줄 = (e) => `참고: AI 스튜디오 막힘 — 같은 요청을 agy로 한 번 넘긴다(${String(e?.message || e).replace(/\s+/g, ' ').trim().slice(0, 200)})`;

/* 딸린: 시험이 바꿔 끼운다(읽기 · 웹묻기 · 넘기며 · 플랫폼 · env). */
async function main(argv = process.argv.slice(2), { 읽기 = () => fs.readFileSync(0, 'utf8'), 웹묻기 = null, 넘기며 = 넘기며부르기, 플랫폼 = process.platform, env = process.env } = {}) {
  const model = 값(argv, '--model');
  const out = 값(argv, '-o');
  if (!model || !out) throw new Error('사용: --model <정책 모델> -o <출력> 이 필요하다');
  const thinking = 값(argv, '--thinking') || 'high';
  const schemaArg = 값(argv, '--schema');
  const timeoutMs = Math.max(1_000, Number(값(argv, '--timeout')) || 300_000);
  const schema = schemaArg ? path.resolve(schemaArg) : null;
  if (schema && !fs.existsSync(schema)) throw new Error(`스키마를 못 찾았다: ${schema}`);
  // 역할 이름은 agy를 부르기 전에 확인한다 — 오타가 조용히 기본 차례로 가지 않게
  const 역할 = 제미나이역할.역할정하기(값(argv, '--역할') ?? env.SYNK_AGY_ROLE);
  // 검수(역할이 검수이거나 --검수)는 2027-01-03까지 --웹 · --스튜디오를 줘도 바로 agy다(12-24). 그림이 있으면 늘 agy — 웹 · 스튜디오 길은 글만 싣는다
  const 검수 = argv.includes('--검수') || 제미나이역할.검수역할인가(역할);
  const 그림들 = 그림확인(argv.flatMap((a, i) => (a === '--그림' ? [argv[i + 1]] : [])).map((g) => {
    if (g === undefined || g.startsWith('--')) throw new Error('--그림 뒤에 그림 파일이 없다');
    return g;
  }));
  const prompt = 읽기();
  if (!prompt.trim()) throw new Error('stdin 프롬프트가 비었다');

  // --웹(12-16): 웹 카본이 먼저 받고, 던지면 까닭 한 줄을 남기고 아래 agy로 한 번 넘긴다(카본이 아니거나 손 스위치가 agy면 바로 agy)
  let 웹 = false;
  if (argv.includes('--웹') && !그림들.length) { try { 웹 = 웹으로갈까({ model, thinking, env, 플랫폼, 시험웹: Boolean(웹묻기), 검수 }); } catch (e) { console.error(웹막힘줄(e)); } }
  if (웹) {
    try {
      const 기록 = await 웹으로부르기({ model, thinking, prompt, schema: schema ? JSON.parse(fs.readFileSync(schema, 'utf8')) : null, 역할, timeoutMs, 웹묻기 });
      const 절대출력 = path.resolve(out);
      fs.mkdirSync(path.dirname(절대출력), { recursive: true });
      fs.writeFileSync(절대출력, JSON.stringify(기록), 'utf8');
      return 기록;
    } catch (e) {
      console.error(웹막힘줄(e));
    }
  }
  // --스튜디오(12-18 「옮겨 줘」): AI 스튜디오 놀이터가 먼저 받고, 던지면 까닭 한 줄을 남기고 아래 agy로 한 번 넘긴다(카본 · 하이드로젠 high만,
  // --웹으로 웹이 이미 맡았으면 오지 않는다). 무료 등급이라 남의 글이 든 의뢰에는 붙이지 않는다 — 질문형 글 주간 회차처럼 공개할 글만
  let 스튜디오 = false;
  if (!웹 && argv.includes('--스튜디오') && !그림들.length) { try { 스튜디오 = 스튜디오로갈까({ model, thinking, env, 플랫폼, 시험웹: Boolean(웹묻기), 검수 }); } catch (e) { console.error(스튜디오막힘줄(e)); } }
  if (스튜디오) {
    try {
      const 기록 = await 스튜디오로부르기({ model, thinking, prompt, schema: schema ? JSON.parse(fs.readFileSync(schema, 'utf8')) : null, 역할, timeoutMs, 웹묻기 });
      const 절대출력 = path.resolve(out);
      fs.mkdirSync(path.dirname(절대출력), { recursive: true });
      fs.writeFileSync(절대출력, JSON.stringify(기록), 'utf8');
      return 기록;
    } catch (e) {
      console.error(스튜디오막힘줄(e));
    }
  }

  // 「다 쓰면 교체」(12-01): 고를 때 몫을 새로 읽어 바닥나지 않은 계정을 고른다(agy계정.고르기). 호출이 실패하면 그 계정의 기억을 지워
  // 다음 고르기가 몫을 다시 읽게 한다.
  // 12-07 유호님 「계정마다 역할별로 세션 나눠서 집행하면 서버에 문제가 없을것같은데」 — 12-01의 「같은 호출을 다른 계정으로 다시 보내지
  // 않는다」를 바꿨다. 계정 탓인 막힘(한도 · 서버 오류 · 로그인 · 설정 — 넘길까닭)만 다음 계정으로 넘기고, 시간 넘김 · 빈 답 · 출력 꼴 ·
  // 모델 바뀜은 계정을 바꿔도 같아 넘기지 않는다(GPT agy-unmet23-e GA8 ~ k GA3이 걱정한 「한도가 아닌 실패의 되풀이」를 막는다).
  return 넘기며({ 역할, model, thinking, schema, timeoutMs, prompt, out, ...(그림들.length ? { 그림들 } : {}) });
}

/* 막힌 호출을 다음 계정으로 넘길 까닭(12-07) → '한도' · '서버오류' · '로그인' · '설정' · '붐빔'(12-25, 보내기 전 로그인 확인이 늦음) · null.
 * 넘기는 것은 계정 탓인 막힘뿐이다. 시간 넘김 · 빈 답은 묶음 크기 · 출력 한도 탓이라(현장 노트 AI_CLI 11-04 · 11-18 — 같은 묶음이 계정 ·
 * 시각을 바꿔도 같았다), 출력 꼴 · 모델 바뀜 · 지원하지 않는 모델 · 옛 agy · 실행 실패는 계정과 상관없어 넘기지 않는다. 모르는 꼴도 넘기지 않는다. */
function 넘길까닭(e) {
  const 글 = String(e?.message || e || '');
  if (/JSON이 아니다|고른 모델이 요청과 다르다|지원하지 않는 픽|옛 판이라|agy 실행 실패|시간 제한\)|빈 답을 냈다|32MB를 넘었다/.test(글)) return null;
  if (/PC가 붐벼 제때 끝나지 않았다/.test(글)) return '붐빔';
  if (/RESOURCE_EXHAUSTED|\bquota\b|rate.?limit|\b429\b|\bexhausted\b|usage limit|too many requests|사용량 한도/i.test(글)) return '한도';
  if (/UNAUTHENTICATED|\b401\b|authenticat(?:e|ion) failed|not signed in|이름표\(.*\)와 다르다|로그인이 확인한 뒤 바뀌었/i.test(글)) return '로그인';
  if (/\b50[0-4]\b|\bUNAVAILABLE\b|\bINTERNAL\b|overloaded|server error|backend error|try again later|temporarily|stream was interrupted|stream idle timeout/i.test(글)) return '서버오류';
  if (/Use G1 Credits가 켜져|modelProvider=|설정 JSON을 못 읽었다/.test(글)) return '설정';
  return null;
}

const 넘김최대 = 3; // 한 요청이 거치는 계정 수(첫 계정 포함)
/* 서버 홈(SYNK_AGY_HOMES)은 셋보다 많을 수 있어 그 수만큼(최대 6) 돈다(12-11) */
const 서버넘김상한 = 6;
const 이번넘김최대 = () => Math.min(서버넘김상한, Math.max(넘김최대, agy계정.서버홈목록().length));
/* 이보다 오래 돈 끝에 끊긴 호출(서버 오류 꼴)은 넘기지 않는다 — 20분 넘게 돌다 「The stream was interrupted」로 끊기는 것은 큰 묶음 탓이었다
 * (현장 노트 AI_CLI 10-29 · 10-30 · 11-11, 몫은 줄지 않았다). 다른 계정으로 다시 보내면 같은 시간을 한 번 더 쓰고 또 끊긴다. */
const 긴호출Ms = 10 * 60_000;
/* 넘기지 않는 고르기 까닭 — 시험 · 서버 단일 계정 · 사람이 지정한 계정 · 계정이 하나뿐 */
const 고정까닭 = new Set(['시험', '단일계정', '지정', '계정 하나']);

/* 역할 차례로 고른 계정으로 부르고, 계정 탓으로 막히면 그 계정을 쉬게 한 뒤 다음 계정으로 같은 요청을 보낸다.
 * 부를 때마다 이 PC의 동시 호출 표시를 둔다(agy계정.부르기시작 — 고르기가 붐비는 계정을 뒤로 민다). 고르기 · 부름 · 알림 · 지금은 시험이 바꿔 끼운다. */
async function 넘기며부르기({ 역할 = '기본', 고르기 = (제외) => agy계정.고르기({ 역할, 제외 }), 부름 = 한번부르기, 알림 = (s) => console.error(s), 지금 = () => Date.now(), ...요청 }) {
  const 해본 = [];
  let 계정 = 계정고르기(() => 고르기([]));
  for (;;) {
    // 서버 홈이 모두 몫 바닥으로 확인되었으면 모델을 한 번도 부르지 않고 한도 오류로 끝낸다(GPT GA1 — 바닥난 홈을 차례로 띄우지 않는다)
    if (계정?.모두바닥) throw new Error('RESOURCE_EXHAUSTED: 모든 서버 agy 계정의 몫이 바닥이다 — 몫이 풀린 뒤 다시 부른다');
    해본.push(agy계정.칸이름(계정));
    const 시험길 = 계정.까닭 === '시험' || 계정.까닭 === '단일계정';
    const 놓기 = 시험길 ? () => {} : agy계정.부르기시작(계정);
    const 시작 = 지금();
    let 오류;
    try {
      const 기록 = await 부름({ 계정, ...요청 });
      if (계정.쉬던) agy계정.쉼풀기(계정);
      return 기록;
    } catch (e) {
      오류 = e;
    } finally {
      놓기();
    }
    let 꼴 = 넘길까닭(오류);
    const 걸린 = 지금() - 시작;
    if (꼴 === '서버오류' && 걸린 > 긴호출Ms) {
      알림(`참고: agy 계정 ${계정.이름}의 긴 호출(${Math.round(걸린 / 60_000)}분)이 끊겼다 — 큰 묶음 탓일 수 있어 다른 계정으로 다시 보내지 않는다(묶음을 나누거나 수준을 낮춘다)`);
      꼴 = null;
    }
    if (!꼴) throw 오류;
    if (!시험길) agy계정.쉬게(계정, 꼴, 오류.message);
    if (고정까닭.has(계정.까닭) || 해본.length >= (계정.서버홈 ? 이번넘김최대() : 넘김최대)) throw 오류;
    let 다음;
    try { 다음 = 고르기(해본); } catch { throw 오류; }
    if (!다음 || 해본.includes(agy계정.칸이름(다음))) throw 오류;
    알림(`참고: agy 계정 ${계정.이름} 막힘(${꼴}) — 같은 요청을 다음 계정 ${다음.이름}로 보낸다`);
    계정 = 다음;
  }
}

async function 한번부르기({ 계정, model, thinking, schema, timeoutMs, prompt, out, 그림들 = [], 다시확인 = (a) => agy계정.읽어보기(a) }) {
  // 서버 홈 · 계정 폴더는 실제로 도는 그 홈의 settings.json을 본다 — useG1Credits · modelProvider 우회를 홈마다 막는다
  구독설정확인(계정.서버홈 || 계정.집 ? agy계정.설정파일(계정) : 설정파일());
  if (계정.집 || 계정.서버홈 || !['시험', '단일계정'].includes(계정.까닭)) console.error(`참고: agy 계정 ${계정.이름}(${계정.까닭}${계정.몫?.주간 != null ? ` · 주간 ${(계정.몫.주간 * 100).toFixed(1)}% 남음` : ''})`);
  const { 올림 } = 카본올림(model, thinking);
  const { 올림: 은퇴올림 } = 하이드로젠올림(model, thinking);
  const selectedModel = 구독모델(model, thinking);
  if (올림) console.error(`참고: ${올림} 요청을 ${selectedModel}로 올렸다 — 11-11부터 Gemini는 전부 카본(운영 원칙 #gemini-carbon). 부르는 문서 · 명령의 --model을 gemini-4-carbon으로 고쳐 주세요.`);
  if (은퇴올림) console.error(`참고: agy에서 은퇴한 ${은퇴올림} 요청을 ${selectedModel}로 올렸다 — 구독 역번역은 gemini-4-hydrogen을 쓴다.`);
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-agy-review-'));
  try {
    const args = [
      '--input-format', 'stream-json', '--output-format', 'stream-json',
      // agy 1.5.2(11-07)부터 모델 이름에 수준이 든 slug(gemini-4-carbon-high, gemini-4-neon-xhigh 등)에 --effort를 같이 주면 「--effort is not supported」로 거절한다 — 수준은 slug가 이미 고른다.
      '--model', selectedModel, ...(/-(low|medium|high|xhigh)$/.test(selectedModel) ? [] : ['--effort', thinking]),
      '--print-timeout', `${Math.ceil(timeoutMs / 1000)}s`,
      '--sandbox', '--disable-slash-commands',
      ...(schema ? ['--json-schema', schema] : []),
    ];
    // 계정 폴더로 부를 때는 이 호출만의 기록 파일(--log-file)에서 로그인 메일을 읽어 이름표와 대조한다(GPT GA5).
    // 폴더의 공용 기록(log/cli-*.log)은 다른 agy 프로세스의 기록과 가를 근거가 없어 쓰지 않는다(GPT agy-unmet23-f GA7).
    // 그 인자를 모르는 옛 agy는 계정 폴더로 부르지 않는다 — 기본 계정은 그대로 부른다.
    const 기록파일 = 계정.집 ? path.join(방, 'agy-call.log') : null;
    if (기록파일) args.push('--log-file', 기록파일);
    const 볼그림 = 그림확인(그림들), 그림이름 = 그림이름들(볼그림);
    볼그림.forEach((g, i) => fs.copyFileSync(g, path.join(방, 그림이름[i])));
    const input = JSON.stringify({ event: 'user', message: { content: (그림이름.length ? 그림보고(그림이름) : 도구없이) + prompt } }) + '\n';
    // agy는 켜질 때 15분에 한 번 스스로 업데이트를 확인한다. 그 확인이 콘솔 없이 `agy --version`을 띄워
    // 유호님 화면에 Windows Terminal 창이 떴다(11-15). 값은 'true'여야 한다('1'은 무시하고 확인했다).
    // 업데이트는 예약 「SYNK agy 업데이트」(tools/agy업데이트.js)가 하루 한 번 따로 한다.
    // 고를 때 확인한 뒤 그 폴더의 로그인 파일이 바뀌었으면 보내기 전에 로그인을 다시 확인한다 — 다른 계정으로 프롬프트가 나가지 않게(GPT agy-unmet23-e GA3).
    // 같은 계정을 여럿이 동시에 부르면 agy가 토큰을 새로 받아 파일을 고쳐 쓰기도 한다(12-07) — 다시 확인해 같은 계정이면 그대로 보낸다.
    if (계정.집 && 계정.확인토큰 !== undefined && agy계정.토큰표(계정) !== 계정.확인토큰) {
      const 새토큰 = agy계정.토큰표(계정);
      const 다시 = 다시확인(계정);
      if (!다시?.확인) {
        agy계정.기억지우기(계정);
        throw new Error(다시?.늦음 ? `agy 계정 폴더 ${계정.이름}의 로그인 파일이 바뀌어 다시 확인했으나 PC가 붐벼 제때 끝나지 않았다 — 보내지 않았다`
          : `agy 계정 폴더 ${계정.이름}의 로그인이 확인한 뒤 바뀌었고 다시 확인하지 못했다 — 보내지 않았다`);
      }
      계정.확인토큰 = 새토큰;
    }
    let 받음;
    try {
      받음 = await agy받기({ args, cwd: 방, input, env: { ...비밀환경걷기(), AGY_CLI_DISABLE_AUTO_UPDATE: 'true', ...agy계정.환경(계정) }, 제한Ms: timeoutMs + 30_000 });
    } catch (e) {
      agy계정.기억지우기(계정); // 한도로 막혔을 수 있다 — 다음 호출이 몫을 다시 읽고 고르게
      if (기록파일 && /log-file/i.test(String(e?.message || '')) && /unknown (flag|option|argument)|flag provided but not defined/i.test(String(e?.message || ''))) {
        throw new Error(`agy가 옛 판이라 계정 폴더 ${계정.이름}의 로그인을 확인할 수 없어 부르지 않았다 — node tools/agy업데이트.js로 올린 뒤 다시 부른다`);
      }
      throw e;
    }
    try {
      let 기록;
      try {
        기록 = 기록만들기(받음, { model, thinking, selectedModel });
        const 실제 = 기록파일 ? agy계정.로그계정(기록파일) : null;
        if (!agy계정.계정맞음(계정, 실제)) throw new Error(`agy 계정 폴더 ${계정.이름}의 실제 로그인(${실제})이 이름표(${계정.메일})와 다르다 — 그 폴더에 다시 로그인하거나 이름표를 고친다`);
      } catch (e) { agy계정.기억지우기(계정); throw e; }
      연것확인(받음, 방, 그림이름);
      닿은것확인(기록파일, 받음.차례);
      if (계정.집 || 계정.서버홈) 기록.account = 계정.이름; // 기본 계정의 기록 모양은 그대로 둔다
      const 절대출력 = path.resolve(out);
      fs.mkdirSync(path.dirname(절대출력), { recursive: true });
      fs.writeFileSync(절대출력, JSON.stringify(기록), 'utf8');
      return 기록;
    } finally {
      if (await 받음.닫기()) {
        console.error(`참고: agy가 결과를 낸 뒤 ${끝남여유Ms / 1000}초 안에 끝나지 않아 프로세스 묶음을 닫았다.`);
      }
    }
  } finally {
    임시방지우기(방);
  }
}

/* 비동기 호출 — 이 파일을 **자식 프로세스로** 띄운다. 손잡이(CLI)와 같은 길(stdin → -o 기록)을 타므로 결과가
 * 같고, agy 묶음 닫기·임시방 정리가 부르는 쪽(몽골어 검문의 맞춤법 요청 등) 프로세스 밖에서 끝난다.
 * 돌려주는 값은 main의 기록 모양이다.
 * (10-17 몽골어대조.js의 「구독으로부르기」를 여기로 옮겼다 — 손잡이 --구독과 무료 몫 대체가 한 구현을 쓴다.)
 * 역할(12-07)을 주면 자식에 --역할로 넘긴다. 안 주면 자식이 SYNK_AGY_ROLE(이 프로세스의 환경)을 물려받고, 그것도 없으면 기본 차례다.
 * 웹먼저(12-16 「이것도 전부 옮겨」)를 주면 카본 부름은 웹 카본이 이 프로세스에서 먼저 받고, 던지면 까닭 한 줄을 남기고 아래 agy 자식으로 한 번 넘긴다.
 * 스튜디오먼저(12-18 「옮겨 줘」)를 주면 카본 · 하이드로젠 high 부름은 AI 스튜디오 놀이터가 먼저 받고, 던지면 같은 식으로 agy에 한 번 넘긴다(위 「AI 스튜디오 먼저」).
 * 웹받을꼴 'json'은 스키마 없는 부름에서 JSON이 아닌 웹 · 스튜디오 답을 버리고 agy로 넘기게 한다. 웹묻기 · 플랫폼 · 지금은 시험이 바꿔 끼운다.
 * 검수(12-24)는 이 부름이 검수라는 뜻이다. 안 주면 역할(맹검 · 카본검수 · 현지어대조)로 안다. 검수는 2027-01-03까지 웹먼저 · 스튜디오먼저를 줘도 바로 agy다.
 * 그림들(파일 경로 목록)을 주면 agy가 그림을 직접 열어 본다. 웹 · 스튜디오 길은 글만 실어 그림이 있으면 늘 agy다. */
function 부르기({ model, prompt, schema = null, thinking = 'high', timeoutMs, 역할, 웹먼저 = false, 스튜디오먼저 = false, 웹받을꼴 = null, 웹묻기 = null, 플랫폼 = process.platform,
  검수 = 제미나이역할.검수역할인가(역할 ?? process.env.SYNK_AGY_ROLE), 지금, 그림들 = [] } = {}) {
  let 그림;
  try { if (역할 != null) 제미나이역할.역할정하기(역할); 그림 = 그림확인(그림들); } catch (e) { return Promise.reject(e); }
  const agy로 = () => agy자식부르기({ model, prompt, schema, thinking, timeoutMs, 역할, 그림들: 그림 });
  if (그림.length) return agy로();
  let 웹 = false;
  try { 웹 = Boolean(웹먼저) && 웹으로갈까({ model, thinking, 플랫폼, 시험웹: Boolean(웹묻기), 검수, 지금 }); } catch (e) { console.error(웹막힘줄(e)); }
  if (웹) {
    return 웹으로부르기({ model, thinking, prompt, schema, 받을꼴: 웹받을꼴, 역할: 역할 ?? process.env.SYNK_AGY_ROLE, timeoutMs, 웹묻기 })
      .catch((e) => { console.error(웹막힘줄(e)); return agy로(); });
  }
  let 스튜디오 = false;
  try { 스튜디오 = Boolean(스튜디오먼저) && 스튜디오로갈까({ model, thinking, 플랫폼, 시험웹: Boolean(웹묻기), 검수, 지금 }); } catch (e) { console.error(스튜디오막힘줄(e)); }
  if (스튜디오) {
    return 스튜디오로부르기({ model, thinking, prompt, schema, 받을꼴: 웹받을꼴, 역할: 역할 ?? process.env.SYNK_AGY_ROLE, timeoutMs, 웹묻기 })
      .catch((e) => { console.error(스튜디오막힘줄(e)); return agy로(); });
  }
  return agy로();
}

/* agy 길 — 이 파일을 자식으로 띄워 손잡이(main)와 같은 길로 부른다(웹먼저 없이). */
function agy자식부르기({ model, prompt, schema = null, thinking = 'high', timeoutMs, 역할, 그림들 = [] } = {}) {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-mn-sub-'));
  const 출력 = path.join(방, 'answer.json');
  const args = [__filename, '--model', model, '--thinking', thinking || 'high', '-o', 출력];
  if (timeoutMs) args.push('--timeout', String(timeoutMs));
  if (역할 != null && String(역할).trim()) args.push('--역할', String(역할).trim());
  for (const g of 그림들) args.push('--그림', g);
  if (schema) {
    const 스키마 = path.join(방, 'schema.json');
    fs.writeFileSync(스키마, JSON.stringify(schema), 'utf8');
    args.push('--schema', 스키마);
  }
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, args, { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
    let 진단 = '';
    p.stderr.setEncoding('utf8');
    p.stderr.on('data', (d) => { 진단 += d; });
    p.on('error', reject);
    p.on('close', (code) => {
      try {
        if (code !== 0) {
          const 끝 = 진단.trim().split(/\r?\n/).filter(Boolean).slice(-2).join(' / ');
          return reject(new Error(`구독 통로 실패(종료 ${code}) — ${끝 || '진단 없음'}`));
        }
        resolve(JSON.parse(fs.readFileSync(출력, 'utf8')));
      } catch (e) {
        reject(e);
      } finally {
        fs.rmSync(방, { recursive: true, force: true });
      }
    });
    p.stdin.end(String(prompt ?? ''), 'utf8');
  });
}

module.exports = {
  경로표, 카본올림, 하이드로젠올림, 구독모델, 결과읽기, 기록만들기, 비밀환경걷기, 설정파일, 구독설정확인, 임시방지우기, agy받기, 부르기, main, 계정고르기,
  넘길까닭, 넘기며부르기, 한번부르기, 넘김최대, 긴호출Ms, 그림한도, 그림꼴, 그림확인, 그림이름들, 연파일, 연것확인, 한번에바이트, 닿은것확인, 웹으로갈까, 웹으로부르기, 스튜디오모델들, 스튜디오모델고르기, 스튜디오로갈까, 스튜디오로부르기,
};

if (require.main === module) {
  main()
    .catch((e) => { console.error(`확인 불가: 제미나이 구독 호출 실패 — ${e.message}`); process.exitCode = 2; })
    /* 무엇이 남아 붙잡더라도 3초 뒤엔 끝낸다 — 부르기는 이 프로세스가 끝나기를 기다린다. */
    .finally(() => setTimeout(() => process.exit(), 3_000).unref());
}
