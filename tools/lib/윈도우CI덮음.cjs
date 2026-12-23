'use strict';
/* 윈도우 CI 덮음 — 이번 push에서 GitHub 호스티드 윈도우 CI(.github/workflows/windows-stage.yml)가 실제로 도는 시험 파일(12-17).
 *
 * 왜 있나: tools/관련시험.js의 이PC몫은 서버도 CI도 못 보는 윈도우 갈래를 이 PC가 돈다(유호님 12-04 「막도록 고치기」). 그런데 windows-stage는
 *   tools/윈도우무대시험.json의 무대 시험과 덧 시험을 GitHub 윈도우 러너에서 파일째, 건너뜀 없이 돈다. 그 워크플로가 이번 push에서 실제로 뜰
 *   때만 그 파일을 이 PC 몫에서 뺀다. 뜨는지 모르면 빼지 않는다(이 PC가 예전처럼 돈다).
 *
 * 뜨는 조건(모두, 덮음판정): 올릴 가지가 master다 · 그 원격의 push 주소가 모두 unmet23-lab/synk-appsscript다 · GitHub Actions 안에서 올리는
 *   push가 아니다(GITHUB_TOKEN으로 올린 push는 워크플로를 띄우지 않는다) · 바탕(지금 원격 master)과 올릴 커밋의 두 점 비교에서 바뀐 파일이
 *   1~300개다(GitHub 경로 걸러내기가 push에서 보는 비교와 한도 — 이름 바꿈은 옛 이름 지움과 새 이름 더함으로 넉넉히 센다) · 그 사이 커밋 글
 *   어디에도 [skip ci] 따위가 없다 · 올릴 커밋의 CI 계약(아래 지문 셋)이 아는 판과 같다 · 올릴 커밋의 경로 걸러내기에 걸린다 · 저장소의
 *   GitHub Actions가 켜져 있다 · 저장소가 공개다(비공개면 SYNK_HOSTED_CI가 on) · 워크플로가 켜져 있다.
 * CI 계약 지문: 「CI가 목록의 파일을 끝까지 돌고 건너뜀 · 실패 · 늦음을 빨간불로 남기나」를 가르는 재료는 CI가 그 커밋에서 읽는 세 파일이다.
 *   워크플로(동시 실행 묶음이 없고 단계마다 시간 한도가 있는 꼴), 실행 도구(tools/윈도우무대시험.js), 목록 JSON(파일 · 허용건너뜀 따위). 셋 모두
 *   파일 전체를 지문으로 묶어, 한 글자라도 바뀌면 덮지 않는다 — 고친 것이 그런 꼴인지 사람이 보고(허용건너뜀의 까닭이 이 PC에서도 똑같이
 *   건너뛰는 것인지 따위) 지문을 새로 적는다(tests/윈도우CI덮음.test.js가 지금 파일과 대조하고 새 지문을 찍어 준다). 목록에 시험을 넣고 빼면
 *   워크플로 paths도 바뀌니 지문 고침은 어차피 함께다(12-17 설계 검토). 실행 도구가 불러 쓰는 tools/lib/tap실패.js는 실패 이름만 뽑고 통과
 *   판정과 종료 코드를 바꾸지 못해 묶지 않는다(던지면 도구가 실패로 끝난다 — tests/윈도우무대시험.test.js가 지킨다). 재료는 올릴 커밋에서 읽는다.
 * 저장소 상태(Actions 켜짐 · 공개 여부 · 워크플로 켜짐)는 gh로 github.com에 물어 공용 git 폴더에 한 시간 둔다(시험을 고를 때). 묻다 실패하면
 *   둔 것을 지우고 빼지도 않는다. push 직전에는 GitHub가 잠깐 막힌 것이면(5xx · 연결 실패 · 시간 초과) 3분까지 쉬었다 다시 묻는다(12-23).
 * push 직전 확인(덮음확인): 시험을 고른 뒤에도 push가 거절돼 새 바탕에 다시 쌓거나, 커밋 글이 바뀌거나, 워크플로가 꺼질 수 있다.
 *   git-publish-core는 push 바로 앞에서 실제로 올릴 커밋과 바탕으로 덮음을 다시 센다(저장소 상태는 두지 않고 새로 묻는다). 이 PC가 뺀 파일
 *   가운데 하나라도 덮이지 않거나, 받은 그대로의 뺀 기록이 집합의 꼴이 아니면(배열 아닌 목록, 0 이상 정수 아닌 수, 글 아닌 칸, 같은 경로 둘,
 *   수와 고유 경로 수의 어긋남) 아무것도 올리지 않고 멈춘다. 기록하는 쪽은 이상한 기록을 「뺀 것 없음」으로 고쳐 담지 않는다.
 * 빨개지면: master run은 tools/ci빨간불.js --알림(10분마다)이 텔레그램으로 알리고, push마다 바로올리기의 빠른상태가 보인다.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const 저장소이름 = 'unmet23-lab/synk-appsscript';
const 비교한도 = 300;
const 상태수명ms = 60 * 60e3;
// push 직전에 물음 하나가 지면 방금 통과한 시험을 모두 버린다(12-23 00:17, HTTP 503 한 번에 34분). GitHub가 잠깐 막힌 꼴만 이만큼 쉬었다 다시
// 묻는다. 로그인 · 권한 · 요청 한도 · 없는 주소는 다시 물어도 같아 곧바로 멈춘다.
const 다시물을쉼들 = Object.freeze([5e3, 15e3, 30e3, 60e3, 60e3]);
const 잠깐막힘 = /\bHTTP 5\d\d\b|실행 불가\(ETIMEDOUT\)|^error connecting to |^Get "https:/;
const 잠깐쉬기 = (ms) => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };
// GitHub가 push 워크플로를 건너뛰는 글(커밋 글의 [skip ci] 다섯 꼴과 skip-checks 꼬리말)
const 건너뛰기글 = /\[(?:skip ci|ci skip|no ci|skip actions|actions skip)\]|^skip-checks:\s*true\s*$/im;
const 흐름파일 = '.github/workflows/windows-stage.yml';
const 도구파일 = 'tools/윈도우무대시험.js';
const 목록파일 = 'tools/윈도우무대시험.json';
// 지문: 줄끝을 \n으로 맞춘 파일 전체의 sha256 앞 16자
const 틀 = Object.freeze({ 흐름: 'windows-stage.yml', 흐름지문: '9d4306dfbeb477c4', 도구지문: '668eb2c10602ecd9', 목록지문: '05b8be8c8fb72b3c' });

function 기본실행(명령, 인자, { cwd, timeout = 20000 } = {}) {
  const r = spawnSync(명령, 인자, { cwd, encoding: 'utf8', windowsHide: true, timeout, maxBuffer: 16 << 20 });
  if (r.error) return { ok: false, 사유: `${명령} 실행 불가(${r.error.code || r.error.message})` };
  if (r.status !== 0) return { ok: false, 사유: String(r.stderr || '').trim().split('\n')[0] || `${명령} 종료 ${r.status}` };
  return { ok: true, out: String(r.stdout || '') };
}

/** GitHub 주소(https · ssh · scp 꼴)에서 주인/이름(작은 글자)을 뽑는다. GitHub 주소가 아니면 null.
 *  https의 사용자 정보는 RFC 3986 userinfo 글자만 받는다 — ? # / [ ] 가 든 주소(https://다른곳?x=@github.com/…)는 호스트가 github.com이 아니다. */
const 저장소꼴 = (url) => {
  const m = String(url || '').trim()
    .match(/^(?:https:\/\/(?:[A-Za-z0-9._~%!$&'()*+,;=:-]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com(?::22)?\/)([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/i);
  return m ? `${m[1]}/${m[2]}`.toLowerCase() : null;
};

/** 줄끝을 \n으로 맞춘 글의 sha256 앞 16자. */
const 지문 = (글) => crypto.createHash('sha256').update(String(글).replace(/\r\n/g, '\n')).digest('hex').slice(0, 16);

/** 올릴 커밋의 CI 계약(워크플로 · 실행 도구 · 목록 JSON, 모두 파일 전체)이 아는 판 그대로인가 → null(맞음) 또는 까닭. */
function 틀어긋남({ 흐름글, 도구글, 목록글 }, t = 틀) {
  const a = 지문(흐름글);
  if (a !== t.흐름지문) return `${t.흐름}이 아는 꼴과 다르다(지문 ${a} ≠ ${t.흐름지문})`;
  const b = 지문(도구글);
  if (b !== t.도구지문) return `${도구파일}이 아는 판과 다르다(지문 ${b} ≠ ${t.도구지문})`;
  const c = 지문(목록글);
  if (c !== t.목록지문) return `${목록파일}이 아는 판과 다르다(지문 ${c} ≠ ${t.목록지문})`;
  return null;
}

/** 저장소 상태(gh, github.com) → { 켜짐, 비공개, 변수, 흐름: { 파일: 상태 } } 또는 { 못씀 }. 공용 git 폴더에 한 시간 둔다.
 *  켜짐: 저장소의 GitHub Actions가 켜져 있나. 변수: 비공개일 때 SYNK_HOSTED_CI 값(앞뒤 빈칸까지 그대로 — 워크플로의 비교가 빈칸을 남긴다).
 *  새로: 둔 것을 읽지 않고 묻는다(push 직전 확인). 묻다 실패하면 둔 것도 지운다 — 다음 push가 옛 답으로 시험을 빼지 않게.
 *  새로 물을 때만 잠깐 막힌 물음을 다시 묻는다. 시험을 고를 때는 못 물어도 이 PC가 그 시험을 돌 뿐이라 기다리지 않는다. */
function 상태읽기({ root, 실행 = 기본실행, 지금 = Date.now(), 수명ms = 상태수명ms, 저장소 = 저장소이름, 새로 = false, 쉬기 = 잠깐쉬기 } = {}) {
  let 파일 = null;
  const 공용 = 실행('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root, timeout: 15000 });
  if (공용.ok && 공용.out.trim()) 파일 = path.join(공용.out.trim(), 'synk-윈도우CI', '저장소상태.json');
  if (파일 && !새로) {
    try {
      const c = JSON.parse(fs.readFileSync(파일, 'utf8'));
      if (c && c.저장소 === 저장소 && Number.isFinite(c.시각) && 지금 >= c.시각 && 지금 - c.시각 < 수명ms && typeof c.켜짐 === 'boolean'
        && typeof c.비공개 === 'boolean' && c.흐름 && typeof c.흐름 === 'object') return c;
    } catch { /* 없거나 깨졌으면 다시 묻는다 */ }
  }
  const 실패 = (까닭) => {
    if (파일) try { fs.rmSync(파일, { force: true }); } catch { /* 못 지우면 수명이 지나야 다시 묻는다 */ }
    return { 못씀: 까닭 };
  };
  // GH_HOST 같은 환경이 다른 호스트를 가리켜도 github.com에 묻는다 — push 주소를 github.com으로만 받기 때문이다
  const gh = (끝, jq) => {
    const 묻기 = () => 실행('gh', ['api', '--hostname', 'github.com', 끝, '--jq', jq], { cwd: root });
    let r = 묻기(), 번 = 1;
    for (const ms of 새로 ? 다시물을쉼들 : []) {
      if (r.ok || !잠깐막힘.test(r.사유)) break;
      쉬기(ms);
      r = 묻기();
      번++;
    }
    return r.ok || 번 === 1 ? r : { ...r, 사유: `${r.사유} · ${번}번 물었다` };
  };
  const 켜짐글 = gh(`repos/${저장소}/actions/permissions`, '.enabled');
  const 켜짐 = 켜짐글.ok ? 켜짐글.out.trim() : '';
  if (켜짐 !== 'true' && 켜짐 !== 'false') return 실패(`gh로 저장소의 GitHub Actions 켜짐을 못 물었다(${켜짐글.ok ? `답 ${켜짐.slice(0, 40)}` : 켜짐글.사유})`);
  const 공개 = gh(`repos/${저장소}`, '.private');
  const 값 = 공개.ok ? 공개.out.trim() : '';
  if (값 !== 'true' && 값 !== 'false') return 실패(`gh로 저장소 공개 여부를 못 물었다(${공개.ok ? `답 ${값.slice(0, 40)}` : 공개.사유})`);
  const 흐름글 = gh(`repos/${저장소}/actions/workflows?per_page=100`, '.workflows[] | [.path, .state] | @tsv');
  if (!흐름글.ok) return 실패(`gh로 워크플로 켜짐을 못 물었다(${흐름글.사유})`);
  const 흐름 = {};
  for (const 줄 of 흐름글.out.split('\n')) {
    const [p, s] = 줄.trim().split('\t');
    if (p && s) 흐름[path.posix.basename(p)] = s;
  }
  let 변수 = null;
  if (값 === 'true') {
    // 값을 JSON 글로 받아 앞뒤 빈칸까지 그대로 둔다
    const v = gh(`repos/${저장소}/actions/variables/SYNK_HOSTED_CI`, '.value | tojson');
    let 풀린 = null;
    try { 풀린 = v.ok ? JSON.parse(v.out.trim()) : null; } catch { 풀린 = null; }
    if (typeof 풀린 !== 'string') return 실패(`gh로 SYNK_HOSTED_CI를 못 물었다(${v.ok ? `답 ${v.out.trim().slice(0, 40)}` : v.사유})`);
    변수 = 풀린;
  }
  const 답 = { 시각: 지금, 저장소, 켜짐: 켜짐 === 'true', 비공개: 값 === 'true', 변수, 흐름 };
  if (파일) {
    try {
      fs.mkdirSync(path.dirname(파일), { recursive: true });
      const 임시 = `${파일}.${process.pid}.tmp`;
      fs.writeFileSync(임시, JSON.stringify(답));
      fs.renameSync(임시, 파일);
    } catch { /* 못 두면 다음 push가 다시 묻는다 */ }
  }
  return 답;
}

const 빈덮음 = (덧 = {}) => ({ 파일: new Set(), 흐름: [], 모름: null, ...덧 });

/** 올릴 커밋의 파일을 git 하나(cat-file --batch)로 몰아 읽는 읽개 → rel → 글(없으면 ENOENT로 던짐).
 *  바쁜 PC에서 파일마다 git을 띄우면 수십 초가 든다(12-17 실측 2분 넘음). 읽개.미리(rel들)로 한 번에 받아 둔다. */
function 일괄읽개(root, 커밋, { timeout = 30000 } = {}) {
  const 칸 = new Map();
  const 정리 = (rel) => String(rel).replace(/\\/g, '/');
  const 받기 = (이름들) => {
    const 새 = [...new Set(이름들)].filter((n) => !칸.has(n));
    if (!새.length) return;
    if (새.some((n) => /[\r\n]/.test(n))) throw new Error('줄바꿈이 든 경로는 읽지 않는다');
    const r = spawnSync('git', ['cat-file', '--batch'], { cwd: root, input: 새.join('\n') + '\n', maxBuffer: 256 << 20, timeout, windowsHide: true });
    if (r.error || r.status !== 0) throw new Error(`git cat-file이 실패했다(${r.error ? r.error.code || r.error.message : `종료 ${r.status}`})`);
    const 버퍼 = r.stdout;
    let i = 0;
    for (const n of 새) {
      const 끝 = 버퍼.indexOf(0x0a, i);
      if (끝 < 0) throw new Error('git cat-file 답이 짧다');
      const 머리줄 = 버퍼.toString('utf8', i, 끝);
      i = 끝 + 1;
      if (머리줄.endsWith(' missing')) { 칸.set(n, null); continue; }
      const m = /^[0-9a-f]{40,64} ([a-z]+) (\d+)$/.exec(머리줄);
      if (!m) throw new Error(`git cat-file 답을 못 읽었다(${머리줄.slice(0, 80)})`);
      const 크기 = Number(m[2]);
      if (i + 크기 > 버퍼.length) throw new Error('git cat-file 답이 짧다');
      칸.set(n, { 종류: m[1], 글: 버퍼.toString('utf8', i, i + 크기) });
      i += 크기 + 1;
    }
  };
  const 읽기 = (rel) => {
    const p = 정리(rel), n = `${커밋}:${p}`;
    if (!칸.has(n)) 받기([n]);
    const v = 칸.get(n);
    if (!v) throw Object.assign(new Error(`커밋 ${커밋}에 ${p}가 없다`), { code: 'ENOENT' });
    if (v.종류 !== 'blob') throw new Error(`커밋 ${커밋}의 ${p}가 파일이 아니다(${v.종류})`);
    return v.글;
  };
  읽기.미리 = (rel들) => 받기(rel들.map((p) => `${커밋}:${정리(p)}`));
  return 읽기;
}

/** 바탕과 올릴 커밋의 두 점 비교 → { 전체, 경로 } 또는 null(못 셈). GitHub가 push 경로 걸러내기에 쓰는 비교다.
 *  전체: 항목 수(이름 바꿈은 옛 이름 지움과 새 이름 더함 둘로 센다 — 한도를 넉넉히 본다). 경로: 올릴 커밋에 있는 바뀐 경로(지운 것은 뺀다 —
 *  지운 경로로 걸러내기에 걸린다고 보지 않는다). 모르는 상태 글자가 있으면 null. */
function 바뀐셈({ root, 앞, 머리, 실행 = 기본실행 }) {
  const r = 실행('git', ['diff', '--no-renames', '--no-ext-diff', '--name-status', '-z', String(앞), String(머리), '--'], { cwd: root, timeout: 30000 });
  if (!r.ok) return null;
  const 칸 = r.out.split('\0');
  if (칸[칸.length - 1] === '') 칸.pop();
  if (칸.length % 2) return null;
  const 경로 = [];
  for (let i = 0; i < 칸.length; i += 2) {
    if (!/^[ADMT]$/.test(칸[i]) || !칸[i + 1]) return null;
    if (칸[i] !== 'D') 경로.push(칸[i + 1]);
  }
  return { 전체: 칸.length / 2, 경로 };
}

/** 바탕..올릴 커밋 사이 커밋 글들 → [글] 또는 null(못 읽음 · 커밋이 없음). */
function 커밋글들({ root, 앞, 머리, 실행 = 기본실행 }) {
  const r = 실행('git', ['log', '-z', '--format=%H%x01%B', `${앞}..${머리}`], { cwd: root, timeout: 30000 });
  if (!r.ok) return null;
  const 글들 = [];
  for (const 칸 of r.out.split('\0')) {
    if (!칸.trim()) continue;
    const m = /^\n?([0-9a-f]{40,64})\x01([\s\S]*)$/.exec(칸);
    if (!m) return null;
    글들.push(m[2]);
  }
  return 글들.length ? 글들 : null;
}

/** 원격의 push 주소가 모두 같은 GitHub 저장소면 그 이름, 아니면 다른 것 하나(GitHub가 아니면 null). insteadOf · pushInsteadOf는 git이 풀어 준다. */
function push저장소({ root, 원격, 실행 = 기본실행 }) {
  const r = 실행('git', ['remote', 'get-url', '--push', '--all', String(원격)], { cwd: root, timeout: 15000 });
  if (!r.ok) return null;
  const 들 = r.out.split('\n').map((l) => l.trim()).filter(Boolean).map(저장소꼴);
  if (!들.length) return null;
  return 들.every((x) => x === 들[0]) ? 들[0] : (들.find((x) => x !== 저장소이름) ?? null);
}

/** 이번 push에서 덮는 파일(순수) → { 파일: Set(파일째 덮는 시험), 흐름: [{ 흐름, 뜸, 까닭?, 파일? }], 모름 }.
 *  모름: 뜨는지 가를 수 없었던 까닭(gh 실패 · 커밋을 못 읽음 · 워크플로나 도구가 낯섦) — 뜨지 않는 것이 확실한 판은 흐름의 까닭에만 적는다.
 *  액션: GitHub Actions 안에서 올리는 push인가. 바뀐: 바뀐셈. 커밋글: 커밋글들. 상태: 저장소 상태 또는 그것을 돌려주는 함수(경로 걸러내기에
 *  걸릴 때만 부른다). 글읽기: 올릴 커밋의 파일 글(rel → 글, 없으면 ENOENT로 던짐). */
function 덮음판정({ 가지, 저장소, 액션 = false, 바뀐, 커밋글, 상태, 글읽기 }) {
  const { 푸시필터, 걸리나 } = require('../원격ci.js');
  const 흐름 = (뜸, 덧 = {}) => [{ 흐름: 틀.흐름, 뜸, ...덧 }];
  const 안뜸 = (까닭) => 빈덮음({ 흐름: 흐름(false, { 까닭 }) });
  const 모름 = (까닭) => 빈덮음({ 흐름: 흐름(null, { 까닭 }), 모름: 까닭 });
  if (가지 !== 'master') return 안뜸(`올릴 가지가 master가 아니다(${가지 || '모름'})`);
  if (저장소 !== 저장소이름) return 안뜸(`push 주소가 ${저장소이름}가 아니다(${저장소 || '모름'})`);
  if (액션) return 모름('GitHub Actions 안에서 올리는 push다 — GITHUB_TOKEN으로 올리면 워크플로가 뜨지 않는다');
  if (!바뀐 || !Number.isInteger(바뀐.전체) || !Array.isArray(바뀐.경로)) return 모름('바탕과 올릴 커밋 사이 바뀐 파일을 못 셌다');
  if (바뀐.전체 < 1 || 바뀐.전체 > 비교한도) return 모름(`바뀐 파일 ${바뀐.전체}개 — GitHub 경로 걸러내기가 보는 1~${비교한도}개 밖이다`);
  if (!Array.isArray(커밋글) || !커밋글.length || 커밋글.some((g) => typeof g !== 'string')) return 모름('올릴 커밋 글을 못 읽었다');
  if (커밋글.some((g) => 건너뛰기글.test(g))) return 안뜸('올릴 커밋 글이 CI를 건너뛴다([skip ci] 따위)');
  let yaml, 도구, 목록글, 목록;
  try { yaml = 글읽기(흐름파일); } catch (e) {
    if (e && e.code === 'ENOENT') return 안뜸('올릴 커밋에 워크플로가 없다');
    return 모름(`${틀.흐름}을 못 읽었다(${e && e.message})`);
  }
  try { 도구 = 글읽기(도구파일); } catch (e) { return 모름(`${도구파일}을 못 읽었다(${e && e.message})`); }
  try { 목록글 = 글읽기(목록파일); 목록 = require('../윈도우무대시험.js').목록풀기(목록글); } catch (e) {
    return 모름(`${목록파일}을 못 읽었다(${e && e.message})`);
  }
  const 어긋남 = 틀어긋남({ 흐름글: yaml, 도구글: 도구, 목록글 });
  if (어긋남) return 모름(어긋남);
  const 걸림 = 걸리나(푸시필터(yaml), 바뀐.경로.map((p) => String(p).replace(/\\/g, '/')));
  if (걸림 === false) return 안뜸('경로 걸러내기에 안 걸린다');
  if (걸림 !== true) return 모름('경로 걸러내기를 못 읽었다');
  const s = (typeof 상태 === 'function' ? 상태() : 상태) || { 못씀: '저장소 상태가 없다' };
  if (s.못씀) return 모름(s.못씀);
  if (s.켜짐 !== true) return 안뜸('저장소의 GitHub Actions가 꺼져 있다');
  // 워크플로의 vars.SYNK_HOSTED_CI == 'on'은 글자 크기를 가리지 않고 빈칸은 그대로 비교한다
  if (s.비공개 && !(typeof s.변수 === 'string' && s.변수.toLowerCase() === 'on')) return 안뜸('비공개 저장소인데 SYNK_HOSTED_CI가 on이 아니다');
  if (!s.흐름 || s.흐름[틀.흐름] !== 'active') return 안뜸(`워크플로가 켜져 있지 않다(${(s.흐름 && s.흐름[틀.흐름]) || '없음'})`);
  const 파일 = new Set(목록.파일.map((f) => f.경로));
  return 빈덮음({ 파일, 흐름: 흐름(true, { 파일: 파일.size }) });
}

/** 관련 시험과 push 엔진이 부르는 입구 — 던지지 않는다. 앞: 바탕(지금 원격 master), 머리: 올릴 커밋.
 *  커밋 글 · 바뀐 파일은 git으로, 워크플로 · 도구 · 목록은 올릴 커밋에서 git 하나로 몰아 읽는다. 새로: 저장소 상태를 두지 않고 새로 묻는다. */
function 덮음계산({ root, 머리, 앞, 가지, 원격 = 'origin', 실행 = 기본실행, 상태 = null, 글읽기 = null, 새로 = false, 환경 = process.env }) {
  try {
    if (!머리) return 빈덮음({ 모름: '올릴 커밋을 모른다' });
    if (!앞) return 빈덮음({ 모름: '올릴 바탕(원격 master)을 모른다' });
    if (가지 !== 'master') return 덮음판정({ 가지 });
    const 저장소 = push저장소({ root, 원격, 실행 });
    if (저장소 !== 저장소이름) return 덮음판정({ 가지, 저장소 });
    const 액션 = String((환경 && 환경.GITHUB_ACTIONS) || '').toLowerCase() === 'true';
    if (액션) return 덮음판정({ 가지, 저장소, 액션 });
    const 읽기 = 글읽기 || 일괄읽개(root, 머리);
    if (typeof 읽기.미리 === 'function') 읽기.미리([흐름파일, 도구파일, 목록파일]);
    return 덮음판정({ 가지, 저장소, 바뀐: 바뀐셈({ root, 앞, 머리, 실행 }), 커밋글: 커밋글들({ root, 앞, 머리, 실행 }), 글읽기: 읽기,
      상태: 상태 || (() => 상태읽기({ root, 실행, 새로 })) });
  } catch (e) {
    return 빈덮음({ 모름: `윈도우 CI 덮음을 못 셌다(${e && e.message})` });
  }
}

/** 덮음 기록이 「뺀 것 없음」인가 — 기록이 없거나, 뺀이 없거나 빈 배열이고 수가 없거나 0일 때뿐이다. 그 밖의 꼴(정수 아닌 수, 배열 아닌 목록,
 *  객체 아닌 기록)은 뺀 것 없음으로 읽지 않고 덮음확인에 넘겨 멈추게 한다 — git-publish-core도 이것으로 확인을 건너뛸지 가른다(12-17 설계 검토). */
function 뺀없음(기록) {
  if (기록 === undefined || 기록 === null) return true;
  if (typeof 기록 !== 'object' || Array.isArray(기록)) return false;
  return (기록.뺀 === undefined || (Array.isArray(기록.뺀) && 기록.뺀.length === 0)) && (기록.수 === undefined || 기록.수 === 0);
}

/** push 직전 확인 — 시험을 고를 때 윈도우 CI 몫으로 이 PC에서 뺀 파일(기록.뺀, 그 수 기록.수)을 실제로 올릴 커밋(머리)과 바탕(앞)의
 *  push에서도 모두 덮는가. → { 맞음: true, 빠짐: [] } 또는 { 맞음: false, 빠짐: [파일], 까닭 }. 저장소 상태는 새로 묻는다. 던지지 않는다.
 *  기록은 뺀 시험의 집합이고 받은 그대로 본다(고쳐 읽지 않는다): 기록이 객체가 아니거나, 뺀이 있는데 배열이 아니거나, 수가 있는데 0 이상
 *  정수가 아니거나, 빈칸 · 글 아닌 칸이나 같은 경로가 있거나, 수가 고유 경로 수와 다르면(목록 없이 수만 온 판 따위) 무엇을 뺐는지 모르므로
 *  묻지도 않고 맞지 않다고 본다. 「뺀 것 없음」은 뺀이 없거나 빈 배열이고 수가 없거나 0일 때뿐이다(12-17 설계 검토). */
function 덮음확인({ root, 기록, 앞, 머리, 가지, 원격 = 'origin', 계산 = 덮음계산 } = {}) {
  if (뺀없음(기록)) return { 맞음: true, 빠짐: [] };
  const 틀림 = (까닭, 빠짐 = []) => ({ 맞음: false, 빠짐, 까닭 });
  if (기록 !== undefined && 기록 !== null && (typeof 기록 !== 'object' || Array.isArray(기록))) return 틀림('윈도우 CI 몫으로 뺀 시험 기록이 객체가 아니다');
  const 원목록 = 기록 ? 기록.뺀 : undefined, 원수 = 기록 ? 기록.수 : undefined;
  if (원목록 !== undefined && !Array.isArray(원목록)) return 틀림(`윈도우 CI 몫으로 뺀 시험 목록이 배열이 아니다(${typeof 원목록})`);
  const 뺀 = 원목록 || [];
  const 경로들 = 뺀.filter((p) => typeof p === 'string' && p.trim());
  if (경로들.length !== 뺀.length) return 틀림('윈도우 CI 몫으로 뺀 시험 목록에 경로가 아닌 것이 있다', 경로들);
  // 수 2에 목록 [가, 가]면 길이는 맞아도 CI가 가 하나만 덮을 수 있다(12-17 검수)
  const 겹침 = [...new Set(뺀.filter((p, i) => 뺀.indexOf(p) !== i))];
  if (겹침.length) return 틀림(`윈도우 CI 몫으로 뺀 시험 목록에 같은 경로가 두 번 있다(${겹침.slice(0, 3).join(', ')})`, [...new Set(뺀)]);
  if (원수 !== undefined && !(Number.isInteger(원수) && 원수 >= 0)) return 틀림(`윈도우 CI 몫으로 뺀 시험 수(${String(원수)})가 0 이상 정수가 아니다`, 뺀);
  const 수 = 원수 === undefined ? 뺀.length : 원수;
  if (수 !== 뺀.length) return 틀림(`윈도우 CI 몫으로 뺀 시험 수(${수})와 목록(${뺀.length}개)이 맞지 않는다`, 뺀);
  if (!뺀.length) return { 맞음: true, 빠짐: [] };
  let 덮음;
  try { 덮음 = 계산({ root, 머리, 앞, 가지, 원격, 새로: true }); } catch (e) { 덮음 = 빈덮음({ 모름: `윈도우 CI 덮음을 못 셌다(${e && e.message})` }); }
  const 파일 = 덮음 && 덮음.파일 instanceof Set ? 덮음.파일 : new Set();
  const 빠짐 = 뺀.filter((p) => !파일.has(p));
  if (!빠짐.length) return { 맞음: true, 빠짐 };
  const 까닭 = (덮음 && 덮음.모름) || ((덮음 && 덮음.흐름) || []).map((x) => x.까닭).filter(Boolean).join(' · ') || '올릴 커밋의 목록에 없다';
  return { 맞음: false, 빠짐, 까닭 };
}

module.exports = { 저장소이름, 비교한도, 틀, 흐름파일, 도구파일, 목록파일, 저장소꼴, 지문, 틀어긋남, 상태읽기, 일괄읽개, 바뀐셈, 커밋글들, push저장소,
  덮음판정, 덮음계산, 뺀없음, 덮음확인 };
