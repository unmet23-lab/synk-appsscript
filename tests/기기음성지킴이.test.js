'use strict';
/* 기기 음성 지킴이 — 고객 화면(experiences/)이 허용 목록 밖에서 브라우저 · 기기의 기본 읽기 음성을 새로 부르면 깨진다 (2026-12-06).
 * 오리진 판 261206-ALL-device-voice-guard. 도구는 tools/기기음성찾기.js, 허용 목록은 tools/기기음성허용.json이다.
 * 걸리면: 녹음해 둔 목소리를 먼저 쓰고, 꼭 기기 음성이 필요하면 허용 목록에 갈래와 까닭을 적는다.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const 찾기도구 = require('../tools/기기음성찾기.js');
const { 이번push새파일 } = require('./_git밖.js');

const 뿌리 = path.resolve(__dirname, '..');
const 고칠차례파일 = 'experiences/path-vr/interview/study/app.mjs';

function 실패글(결과, 허용) {
  const 대조 = 찾기도구.대조(결과, 허용);
  return 대조.맞음 ? '' : 대조.글;
}

test('허용 목록의 모든 줄에 세 갈래 가운데 하나와 비지 않은 까닭이 있고, 면접 연습 화면은 고칠 차례로 표시돼 있다', () => {
  const 허용 = 찾기도구.허용읽기(뿌리);
  assert.ok(Array.isArray(허용.파일) && 허용.파일.length > 0, '허용 목록이 비었다');
  for (const 줄 of 허용.파일) {
    assert.ok(찾기도구.갈래들.includes(줄.갈래), `${줄.파일}의 갈래 「${줄.갈래}」가 세 갈래 밖이다`);
    assert.equal(typeof 줄.까닭, 'string', `${줄.파일}의 까닭이 글이 아니다`);
    assert.ok(줄.까닭.trim().length > 0, `${줄.파일}의 까닭이 비었다`);
  }
  assert.deepEqual(찾기도구.허용목록흠(허용), []);
  const 면접 = 허용.파일.find((줄) => 줄.파일 === 고칠차례파일);
  assert.ok(면접, `${고칠차례파일} 줄이 없다`);
  assert.equal(면접.고칠차례, true, `${고칠차례파일} 줄에 고칠차례: true가 없다`);
});

test('지금 저장소의 experiences/는 허용 목록과 맞는다(목록 밖 호출도, 낡은 줄도 없다)', () => {
  const 더할 = 이번push새파일().filter((p) => p.startsWith('experiences/'));
  const 결과 = 찾기도구.찾기({ 저장소: 뿌리, 더할파일: 더할 });
  const 글 = 실패글(결과, 찾기도구.허용읽기(뿌리));
  assert.equal(글, '', `\n${글}`);
  // 주석에만 낱말이 있는 파일은 잡지 않는다.
  assert.ok(!결과.찾음.some((f) => f.파일 === 'experiences/word-magic/audio.mjs'), 'word-magic/audio.mjs는 주석에만 낱말이 있다');
});

test('다섯 본보기: 맨 이름 · window. · globalThis?. · 주석만 · 문자열 in window', () => {
  const 잡나 = (글, 이름 = 'a.mjs') => 찾기도구.글에서찾기(글, 이름).length > 0;
  assert.equal(잡나("speechSynthesis.speak(new SpeechSynthesisUtterance('안녕'));"), true, '맨 이름 호출');
  assert.equal(잡나("window.speechSynthesis.cancel();"), true, 'window. 붙인 호출');
  assert.equal(잡나("globalThis?.speechSynthesis?.getVoices();"), true, 'globalThis?. 호출');
  assert.equal(잡나("import {SPELLS} from './content.mjs';\n/** MP3 only. No speechSynthesis, fallback voice. */\n// SpeechSynthesisUtterance 대체 없음\nexport const x = 1;"), false, '주석에만 있는 낱말');
  assert.equal(잡나("const synth = 'speechSynthesis' in window ? window['speech' + 'Synthesis'] : null;"), true, "문자열 'speechSynthesis' in window");
});

test('주석 빼기는 문자열 · 정규식 · 틀 글 안의 // 와 /* 를 깨뜨리지 않고 줄 번호를 지킨다', () => {
  const 글 = [
    "const url = 'https://a.b/c'; const s = \"/* 아님 */\";",
    "const re = /\\/\\/[a-z]/g; const t = `x // ${a /* 주석 */ + 1} y`;",
    "/* 여러 줄",
    "   speechSynthesis 주석 안 */ const k = 'speechSynthesis' in window;",
    "const d = 4 / 2; // speechSynthesis 꼬리 주석",
    "const r = x.map(v => v) / 2; const re2 = /speechSynthesis/;",
  ].join('\n');
  const 뺀 = 찾기도구.주석빼기(글, 'a.js');
  assert.equal(뺀.split('\n').length, 글.split('\n').length);
  assert.ok(뺀.includes("'https://a.b/c'"));
  assert.ok(뺀.includes('"/* 아님 */"'));
  assert.ok(뺀.includes('/\\/\\/[a-z]/g'));
  assert.ok(뺀.includes('`x // ${a '));
  assert.ok(!뺀.includes('주석 */'));
  assert.ok(!뺀.includes('꼬리 주석'));
  assert.deepEqual(찾기도구.글에서찾기(글, 'a.js').map((r) => r.줄), [4, 6]);
});

test('HTML: <!-- --> 주석은 빼고 <script> 안의 호출과 속성 안의 호출은 잡는다', () => {
  const 글 = [
    '<!doctype html>',
    '<!-- speechSynthesis 를 쓰지 않는다 -->',
    '<button onclick="speechSynthesis.cancel()">멈춤</button>',
    '<script>',
    "  // new SpeechSynthesisUtterance('주석')",
    "  const u = new SpeechSynthesisUtterance('안녕'); // 꼬리",
    '</script>',
    '<p>// speechSynthesis 는 글자다</p>',
  ].join('\n');
  assert.deepEqual(찾기도구.글에서찾기(글, 'index.html').map((r) => r.줄), [3, 6, 8]);
});

test('훑을 파일: 시험 · qa · tests · node_modules 와 experiences/ 밖은 뺀다', () => {
  assert.equal(찾기도구.훑을파일인가('experiences/a/app.mjs'), true);
  assert.equal(찾기도구.훑을파일인가('experiences/a/index.html'), true);
  assert.equal(찾기도구.훑을파일인가('experiences/a/app.test.mjs'), false);
  assert.equal(찾기도구.훑을파일인가('experiences/a/qa/run.mjs'), false);
  assert.equal(찾기도구.훑을파일인가('experiences/a/tests/run.js'), false);
  assert.equal(찾기도구.훑을파일인가('experiences/a/node_modules/x/index.js'), false);
  assert.equal(찾기도구.훑을파일인가('experiences/a/style.css'), false);
  assert.equal(찾기도구.훑을파일인가('desktop/renderer/app.js'), false);
});

function 임시저장소(파일들, 허용) {
  const 자리 = fs.mkdtempSync(path.join(os.tmpdir(), '기기음성-'));
  for (const [rel, 글] of Object.entries(파일들)) {
    fs.mkdirSync(path.dirname(path.join(자리, rel)), { recursive: true });
    fs.writeFileSync(path.join(자리, rel), 글);
  }
  fs.mkdirSync(path.join(자리, 'tools'), { recursive: true });
  fs.writeFileSync(path.join(자리, 찾기도구.허용파일), JSON.stringify(허용, null, 2));
  execFileSync('git', ['init', '-q'], { cwd: 자리 });
  execFileSync('git', ['add', '-A'], { cwd: 자리 });
  return 자리;
}

const 본보기파일 = {
  'experiences/kept/audio.mjs': "export function say(t) {\n  const u = new SpeechSynthesisUtterance(t);\n  window.speechSynthesis.speak(u);\n}\n",
  'experiences/quiet/audio.mjs': "// MP3만, 기기 음성(speechSynthesis) 대체 없음\nexport const play = () => new Audio('a.mp3').play();\n",
  'experiences/kept/qa/check.mjs': "speechSynthesis.speak(new SpeechSynthesisUtterance('시험'));\n",
};
const 본보기허용 = { 파일: [{ 파일: 'experiences/kept/audio.mjs', 갈래: '녹음 뒤 대체', 까닭: '시험용 본보기다.' }] };

test('임시 저장소: 허용 목록과 맞으면 통과한다', (t) => {
  const 자리 = 임시저장소(본보기파일, 본보기허용);
  t.after(() => fs.rmSync(자리, { recursive: true, force: true }));
  const 결과 = 찾기도구.찾기({ 저장소: 자리 });
  assert.deepEqual(결과.찾음.map((f) => f.파일), ['experiences/kept/audio.mjs']);
  assert.equal(실패글(결과, 찾기도구.허용읽기(자리)), '');
});

test('임시 저장소: 허용 목록에 없는 새 파일에 new SpeechSynthesisUtterance를 넣으면 파일 이름 · 줄 번호 · 푸는 법이 나온다', (t) => {
  const 자리 = 임시저장소({ ...본보기파일, 'experiences/new-screen/app.js': "const a = 1;\nconst b = 2;\nnew SpeechSynthesisUtterance('안녕');\n" }, 본보기허용);
  t.after(() => fs.rmSync(자리, { recursive: true, force: true }));
  const 글 = 실패글(찾기도구.찾기({ 저장소: 자리 }), 찾기도구.허용읽기(자리));
  assert.notEqual(글, '');
  assert.match(글, /experiences\/new-screen\/app\.js:3/);
  assert.ok(글.includes('녹음해 둔 목소리를 먼저 쓰고, 꼭 기기 음성이 필요하면 `tools/기기음성허용.json`에 갈래와 까닭을 적는다'), 글);
});

test('임시 저장소: git에 아직 없는 새 파일도 더할파일로 넘기면 잡는다', (t) => {
  const 자리 = 임시저장소(본보기파일, 본보기허용);
  t.after(() => fs.rmSync(자리, { recursive: true, force: true }));
  fs.mkdirSync(path.join(자리, 'experiences/fresh'), { recursive: true });
  fs.writeFileSync(path.join(자리, 'experiences/fresh/app.mjs'), "speechSynthesis.cancel();\n");
  assert.equal(실패글(찾기도구.찾기({ 저장소: 자리 }), 찾기도구.허용읽기(자리)), '');
  const 글 = 실패글(찾기도구.찾기({ 저장소: 자리, 더할파일: ['experiences/fresh/app.mjs'] }), 찾기도구.허용읽기(자리));
  assert.match(글, /experiences\/fresh\/app\.mjs:1/);
});

test('허용 목록에서 한 줄을 지우면 깨진다(지금 저장소의 목록으로)', () => {
  const 결과 = 찾기도구.찾기({ 저장소: 뿌리 });
  const 허용 = 찾기도구.허용읽기(뿌리);
  const 지운줄 = 허용.파일[0];
  const 글 = 실패글(결과, { ...허용, 파일: 허용.파일.slice(1) });
  assert.notEqual(글, '');
  assert.ok(글.includes(지운줄.파일), 글);
  assert.ok(글.includes(찾기도구.푸는법), 글);
});

test('허용 목록에 더는 기기 음성을 부르지 않거나 없는 파일 이름을 더하면 깨진다', (t) => {
  const 결과 = 찾기도구.찾기({ 저장소: 뿌리 });
  const 허용 = 찾기도구.허용읽기(뿌리);
  const 없는것 = { 파일: 'experiences/word-magic/audio.mjs', 갈래: '녹음 뒤 대체', 까닭: '주석에만 낱말이 있다.' };
  const 글 = 실패글(결과, { ...허용, 파일: [...허용.파일, 없는것] });
  assert.match(글, /허용 목록에 있는데 더는 기기 음성을 부르지 않는다.*experiences\/word-magic\/audio\.mjs/);
  const 글2 = 실패글(결과, { ...허용, 파일: [...허용.파일, { ...없는것, 파일: 'experiences/no-such/app.js' }] });
  assert.match(글2, /experiences\/no-such\/app\.js/);
  // 임시 저장소에서도: 주석에만 낱말이 있는 파일을 목록에 넣으면 낡은 줄이다.
  const 자리 = 임시저장소(본보기파일, { 파일: [...본보기허용.파일, { 파일: 'experiences/quiet/audio.mjs', 갈래: '녹음 뒤 대체', 까닭: '주석뿐이다.' }] });
  t.after(() => fs.rmSync(자리, { recursive: true, force: true }));
  assert.match(실패글(찾기도구.찾기({ 저장소: 자리 }), 찾기도구.허용읽기(자리)), /experiences\/quiet\/audio\.mjs/);
});

test('허용 목록의 갈래가 셋 밖이거나 까닭이 비면 깨진다', () => {
  assert.equal(찾기도구.허용목록흠({ 파일: [{ 파일: 'experiences/a.js', 갈래: '그냥', 까닭: '있다.' }] }).length, 1);
  assert.equal(찾기도구.허용목록흠({ 파일: [{ 파일: 'experiences/a.js', 갈래: '기기 음성만', 까닭: '  ' }] }).length, 1);
  assert.equal(찾기도구.허용목록흠({ 파일: [{ 파일: 'experiences/a.js', 갈래: '기기 음성만', 까닭: '있다.', 고칠차례: true }] }).length, 0);
});

test('Node 내장 모듈을 읽는 화면 점검 도구는 손님 화면이 아니라 뺀다', () => {
  assert.equal(찾기도구.Node도구인가("const fs = require('node:fs');\nawait evaluate('speechSynthesis.speaking');", 'x.cjs'), true);
  assert.equal(찾기도구.Node도구인가("import fs from 'node:fs';", 'x.mjs'), true);
  assert.equal(찾기도구.Node도구인가("// require('node:fs')\nspeechSynthesis.cancel();", 'x.js'), false);
  assert.equal(찾기도구.Node도구인가("speechSynthesis.cancel();", 'x.mjs'), false);
});
