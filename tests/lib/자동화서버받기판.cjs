'use strict';
/* 서버가 낸 것을 이 PC가 받아 올리는 쪽(tools/자동화서버/받기.cjs)의 시험 판이다. PC 판(tests/lib/자동화서버PC판.cjs)에 가짜 서버와 PC 작업본을 더한다.
 * 받기.cjs는 올리기 도구까지 이어지는 모듈 수백 개를 부른다. 이 판을 쓰는 조각은 그 가운데 하나만 바뀌어도 뽑히므로, 받기.cjs를 실제로
 * 돌리는 조각(tests/자동화서버_받기*.test.js와 _손글씨이름*.test.js)만 쓴다.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const 판 = require('./자동화서버PC판.cjs');
const { AUTO, git, sha } = 판;

const 받기모듈 = () => require('../../tools/자동화서버/받기.cjs');

/** 서버 exports 폴더를 그대로 흉내 내는 읽기(실제 원격 글과 같은 응답 꼴). */
function 가짜서버(뿌리) {
  const 목록 = () => { const out = []; const 걷 = (d, rel, n) => { for (const e of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) { const r = rel ? `${rel}/${e.name}` : e.name; if (e.isDirectory() && n) 걷(path.join(d, e.name), r, n - 1); else if (e.isFile()) { const s = fs.statSync(path.join(d, e.name)); out.push({ rel: r, size: s.size, mtime: Math.floor(s.mtimeMs) }); } } }; 걷(뿌리, '', 2); return out; };
  const 짐들 = [];
  const 읽기 = (짐) => {
    짐들.push(짐);
    if (짐.mode === 'list') return { present: true, entries: 목록() };
    return { files: 짐.rels.map((rel) => { const f = path.join(뿌리, ...rel.split('/')); const b = fs.readFileSync(f); return { rel, size: b.length, mtime: Math.floor(fs.statSync(f).mtimeMs), sha256: sha(b), body: b.toString('base64') }; }) };
  };
  return { 읽기, 짐들 };
}

/** PC 쪽: origin을 공유하는 공용 작업본. 올리기는 실제로 commit · push한다. */
function PC(w, 더 = {}) {
  const 작업본 = path.join(w.d, 'pc');
  if (!fs.existsSync(작업본)) git(w.d, 'clone', '-q', w.origin, 작업본);
  const 알림 = [], 올림 = [];
  const s = 가짜서버(w.p.exports);
  const 옵션 = {
    작업본, 집: path.join(w.d, 'home'), 로컬: path.join(w.d, 'local'), 읽기: s.읽기, 알림: (x) => { 알림.push(x); return { ok: true }; }, 판단합치기: () => {},
    올리기: (사본, 파일들, 메시지) => { 올림.push({ 파일들, 메시지 }); git(사본, 'add', '--', ...파일들); git(사본, 'commit', '-q', '-m', 메시지); git(사본, 'push', '-q', 'origin', 'HEAD:master'); return { ok: true }; },
    ...더,
  };
  return { 작업본, 알림, 올림, 짐들: s.짐들, 방: path.join(작업본, '.tmp', '자동화서버'), 받기: (o = {}) => 받기모듈().받기({ ...옵션, ...o }), 옵션 };
}
const 원본 = (w, rel) => spawnSync('git', ['-C', w.origin, 'show', `master:${rel}`], { encoding: 'utf8' });

function 파이썬찾기() {
  return ['python3', 'python'].find((x) => spawnSync(x, ['-I', '-c', 'import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)'], { windowsHide: true }).status === 0);
}
const 읽기글 = path.join(AUTO, 'bin', '내보내기읽기.py');

module.exports = { ...판, 받기모듈, PC, 원본, 파이썬찾기, 읽기글 };
