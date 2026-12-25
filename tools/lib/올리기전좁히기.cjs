'use strict';
/* 올리기전좁히기 — push 전에는 바꾼 파일과 직접 이어진 시험만 돌고, 몇 단계 건너 이어진 시험은 push 뒤 GitHub가 확인한다
 * (2026-12-19 유호님 「왜 매번 저장소 검사를 하는거야? 이것때문에 작업이 너무 늦어지고 렉이 심해지는것같은데」 → 「그렇게 바꿔줘」).
 *
 * 왜 있나: tools/관련시험.js는 여러 모듈을 거쳐 닿는 시험까지 골라 tools/codex계정.js 하나에 272개, 솔리오 화면 묶음 하나에 603개(595개가 모듈 참조)를
 *   push 전에 돌렸다. 12-19 오후 이 PC는 CPU 100%에서 두 자리에 여덟 push가 줄을 섰고, 15분 한도까지 가고도 다 못 본 push가 있었다.
 *   GitHub의 syntax-check와 wide-tests는 push마다 같은 시험 전부를 처음부터 돈다(한 회차 20~40분, 도는 동안 쌓인 push는 다음 회차가 함께 본다).
 * 좁히는 조건(모두): 고르기가 간접으로 가른 시험이 있다 · 바꾼 경로(올릴 커밋과 바탕의 두 점 비교까지, 지운 파일도)에 핵심 경로(결제 · 인증 ·
 *   권한 · 보안 · 백업 · 개인정보 — tools/lib/검수증명.mjs 핵심승격경로인가, 검수 등급과 한 목록)와 배포 · 시험 관문(아래 관문경로들)이 없다 · master로 올린다 · push 주소가 이 GitHub 저장소다 · GitHub Actions 안의
 *   push가 아니다 · 올릴 커밋 글이 CI를 건너뛰지 않는다 · 이번 push의 경로로 세 워크플로가 모두 뜬다 · 저장소의 Actions와 세 워크플로가 켜져 있다. 하나라도 아니거나 모르면 예전처럼 다 돈다.
 * 간접이어도 미루지 않는 시험: GitHub의 리눅스에서는 확인 없이 지나가는 자리가 있는 파일(서버못본시험.cjs의 ② — 윈도우에서만 도는 확인, 크롬이 없으면
 *   돌아가는 시험). 미루면 아무도 안 본다(유호님 12-04 「막도록 고치기」). 리눅스에서 SKIP으로 남는 시험은 conditional-qa가 윈도우 러너와 PC에서
 *   따로 돈다(tools/conditional-qa/cases.json이 모든 건너뜀을 등록한다). 환경 낱말이 글에 있을 뿐인 시험(③ 바닥)은 미룬다 — 바꾼 코드와 몇 단계
 *   떨어진 시험까지 낱말로 붙들면 603개 가운데 291개가 남아 좁히는 뜻이 없다(②만이면 73개, 12-19 실측). ②가 모르는 꼴은 이 자리에서 빠진다(한계).
 * 직접과 간접의 뜻은 tools/관련시험.js 간접시험의 머리 글에 있다. 빨개지면 tools/ci빨간불.js가 10분마다 텔레그램으로 알리고 push마다 바로올리기가 보인다.
 * 무엇으로 보나: 시험 글과 GitHub 실행 목록은 작업본이 아니라 올릴 커밋에서 읽는다(못도는시험) — 낡은 작업본에서는 둘이 다를 수 있다.
 *   워크플로 비교는 작업본과 달라졌는지를 볼 뿐 정말 도는지의 보증이 아니다. 고칠 것과 한계로 둘 것은 12-19 Fable 5.2 설계 검토에서 정했다 —
 *   읽기로 한 재료(아래 목록자리, 기준선, 시험 글, 저장소 상태) 안에서 틀리면 고칠 것이고, 시험 줄이 없는 걸음 안의 변화, conditional-qa의 걸음과
 *   조건, 저장소 변수 값, 러너 고장처럼 읽지 않는 재료에서 벌어지는 일은 한계다. 워크플로를 고치는 push 자체는 관문이라 늘 모두 돈다.
 * push 직전 확인(미룸확인): 시험을 도는 사이 커밋 글이 바뀌거나 워크플로가 꺼지고, 거절돼 다시 쌓으면 남의 시험과 실행 목록이 들어온다.
 *   git-publish-core는 push 바로 앞에서 실제로 올릴 커밋과 새로 물은 저장소 상태로 같은 조건을 다시 보고, 하나라도 어긋나면 올리지 않고 멈춘다.
 * 끄기: SYNK_올리기전시험=전부 — 간접 시험도 push 전에 모두 돈다.
 */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const 덮음 = require('./윈도우CI덮음.cjs');
const { 말없는시험 } = require('./서버못본시험.cjs');

// 간접 시험을 push 뒤에 도는 워크플로 — 루트 tests/*.test.js는 첫째, 나머지는 둘째(CI시험목록의 분모와 같다), 둘이 건너뛴 시험은 셋째
const 흐름들 = Object.freeze(['syntax-check.yml', 'wide-tests.yml', 'conditional-qa.yml']);
// 핵심 경로 목록(검수 등급과 한 벌이라 여기서 넓히지 않는다)에 없는 로그인 · 돈 이름과 배포 · 시험 관문 — 뒤의 것은 바꾸면 무엇이 도는지 자체가
// 바뀐다. push 전에 모두 돈다(시험 파일은 저마다 바꾼 시험으로 돈다). 올리기와 시험 도구를 불러들일 때 함께 실리는 저장소 모듈이 여기서 빠지면
// tests/올리기전좁히기.test.js가 깨진다 — 그때 이름을 더한다
const 기준선 = 'tests/ci넓은시험_알려진실패.json'; // 여기 적힌 시험은 깨져도 GitHub가 빨강으로 치지 않는다
const 관문경로들 = Object.freeze([
  /^\.github\//,
  /^tools\/(?:company-release|company-messenger|conditional-qa|일꾼|운영사본|git훅|hidden-run)\//,
  /^tools\/(?:관련시험|일꾼[^/]*|짝검사|공개검사[^/]*|윈도우무대시험|ci[^/]*|원격ci|내커밋|git잠금|git-storage-check|낡은곳|지금상태|검수[^/]*|예약사본)\.[^/]+$/,
  /^tools\/lib\/문서상한\.js$/, // 올릴 때 재는 문서 크기 상한
  // 올리기와 시험 고르기 · 실행 도구가 바로 불러 판정에 쓰는 것들(끝까지 따라가면 솔리오 화면까지 359개가 들어 쓸 수 없다, 12-19 실측)
  /^tools\/lib\/(?:올리기전좁히기|서버못본시험|윈도우CI덮음|관련시험[^/]*|일꾼[^/]*|검수[^/]*|올림장부|장부올리기|알림고침올리기|훅지켜봄|tap실패|ci모사환경|공용꾸러미빌림[^/]*|git-[^/]*|희소읽기|공개모듈시험|시험동등기록|시험제외보고기|cortex-[^/]*|검사이력|PC백엔드후보|공용작업본|숨김실행찾기|비코드푸시|트랙파일|표)\.[^/]+$/,
  /(?:^|[/._-])(?:deploy|release|rollback)(?:[/._-]|$)/i,
  /배포/,
  /(?:^|[/._-])(?:sign-?(?:in|up|out)|log-?out|credentials|passkeys?|refunds?)(?:[/._-]|$)/i,
  /로그인|로그아웃|비밀번호|자격증명|환불|정산/,
  // 손님의 로그인, 돈과 개인정보가 사는 서버와 계정 자리는 폴더째 든다 — 이름으로 가르면 새 파일이 조용히 빠진다(12-20 실측: 회사 서버 바로 아래
  // 모듈 276개 가운데 270개가 빠져, 결제사 연동 solio-portone.mjs와 신원 확인 synk-identity.mjs도 좁혀졌다). 화면(public/)과 시험은 뺀다
  /\/engagement\/company\/(?!(?:public|solio-cake-public|qa|verification|archive|vendor)\/|.*\.test\.[^/]+$)/,
  /^(?:account|experiences\/(?:synk-account|synk-shield)|tools\/synk-id)\//,
  /^(?:Code|엔진_synkbrief)\.js$/,
  /^(?!.*(?:\.test\.[^/]+$|\/qa\/))(?:.*[/._-])?(?:accounts?|identity|vault|portone|checkout)(?:[/._-]|$)/i,
]);
function 관문인가(경로) {
  if (typeof 경로 !== 'string' || !경로) return false;
  const p = 경로.replace(/\\/g, '/').replace(/^\.\//, '');
  return p === 기준선 || !/^tests\/|\.md$/i.test(p) && 관문경로들.some((re) => re.test(p));
}
const 건너뛰기글 = /\[(?:skip ci|ci skip|no ci|skip actions|actions skip)\]|^skip-checks:\s*true\s*$/im;

/** 간접 시험을 GitHub에 맡길 수 없는 까닭(순수) — 맡겨도 되면 null. 안뜸: 이 push의 경로로 안 뜨는
 *  워크플로의 까닭을 돌려주는 함수(흐름안뜸). 상태: 저장소 상태 또는 그것을 돌려주는 함수(앞 조건을 다 지났을 때만 부른다). */
function 못맡기는까닭({ 바뀐, 핵심인가, 가지, 저장소, 액션 = false, 커밋글, 안뜸 = null, 상태 }) {
  if (!Array.isArray(바뀐)) return '바뀐 경로를 못 셌다';
  const 핵심 = 바뀐.find((p) => 핵심인가(p) || 관문인가(p));
  if (핵심) return `결제 · 인증 · 보안 · 배포 같은 핵심 경로나 시험 관문을 바꿨다(${핵심})`;
  if (가지 !== 'master') return `올릴 가지가 master가 아니다(${가지 || '모름'})`;
  if (저장소 !== 덮음.저장소이름) return `push 주소가 ${덮음.저장소이름}가 아니다(${저장소 || '모름'})`;
  if (액션) return 'GitHub Actions 안에서 올리는 push다';
  if (!Array.isArray(커밋글) || !커밋글.length) return '올릴 커밋 글을 못 읽었다';
  if (커밋글.some((g) => typeof g !== 'string' || 건너뛰기글.test(g))) return '올릴 커밋 글이 CI를 건너뛴다([skip ci] 따위)';
  const 경로까닭 = 안뜸 ? 안뜸() : null;
  if (경로까닭) return 경로까닭;
  const s = (typeof 상태 === 'function' ? 상태() : 상태) || { 못씀: '저장소 상태가 없다' };
  if (s.못씀) return s.못씀;
  if (s.켜짐 !== true) return '저장소의 GitHub Actions가 꺼져 있다';
  if (s.비공개 !== false && !(typeof s.변수 === 'string' && s.변수.toLowerCase() === 'on')) return '비공개 저장소인데 SYNK_HOSTED_CI가 on이 아니다';
  const 꺼진 = 흐름들.find((f) => !s.흐름 || s.흐름[f] !== 'active');
  return 꺼진 ? `워크플로 ${꺼진}이 켜져 있지 않다` : null;
}

/** 올릴 커밋이 바꾸는 경로 전부(지운 것 포함) — 부른 쪽이 준 경로와 바탕..올릴 커밋의 두 점 비교를 합친다. 못 세면 null. */
function 바뀐모두({ root, 바뀐, 앞, 머리, 실행 }) {
  const r = 실행('git', ['diff', '--no-renames', '--no-ext-diff', '--name-only', '-z', String(앞), String(머리), '--'], { cwd: root, timeout: 30000 });
  return r.ok ? [...new Set([...바뀐, ...r.out.split('\0').filter(Boolean)])] : null;
}
function git실행(명령, 인자, { cwd, timeout = 30000 } = {}) {
  const r = spawnSync(명령, 인자, { cwd, encoding: 'utf8', windowsHide: true, timeout, maxBuffer: 64 << 20 });
  return r.error || r.status !== 0 ? { ok: false } : { ok: true, out: String(r.stdout || '') };
}

/** 올릴 커밋의 세 워크플로가 이번 push의 경로로 모두 뜨나 → null(뜬다) 또는 까닭. GitHub의 경로 걸러내기는 두 점 비교의 앞 300개만 본다.
 *  지운 경로는 세지 않는다(바뀐셈) — 그것만으로 뜬다고 보지 않는다. */
function 흐름안뜸({ root, 앞, 머리, 실행, 글읽기 }) {
  const { 푸시필터, 걸리나 } = require('../원격ci.js');
  const 셈 = 덮음.바뀐셈({ root, 앞, 머리, ...(실행 ? { 실행 } : {}) });
  if (!셈) return '바탕과 올릴 커밋 사이 바뀐 파일을 못 셌다';
  if (셈.전체 < 1 || 셈.전체 > 덮음.비교한도) return `바뀐 파일 ${셈.전체}개 — GitHub 경로 걸러내기가 보는 1~${덮음.비교한도}개 밖이다`;
  const 읽기 = 글읽기 || 덮음.일괄읽개(root, 머리), 자리 = (f) => `.github/workflows/${f}`;
  if (typeof 읽기.미리 === 'function') 읽기.미리(흐름들.map(자리));
  for (const f of 흐름들) if (걸리나(푸시필터(읽기(자리(f))), 셈.경로) !== true) return `이번 push의 경로로는 워크플로 ${f}이 뜬다고 볼 수 없다`;
  return null;
}

const 빈말 = /^\s*(?:#.*)?$/; // YAML의 빈 줄과 설명 줄
/** 워크플로 글에서 push 걸러내기(on — 흐름안뜸이 따로 본다)와 시험을 돌지 않는 걸음만 뺀 줄들. 작업과 시험 걸음의 조건 · 묶음 표 · 환경은 어디에
 *  적혔든 남는다. 빈 줄과 설명 줄도 걸음 끝까지 남긴다 — 접힌 글(run: >-)에서는 그 한 줄만 달라도 명령이 바뀐다. 시험 걸음이 없으면 빈 배열. 걸음이 아는
 *  들여쓰기(6칸)가 아니면 걸음으로 보지 않는다 — 그러면 시험 걸음을 못 찾아 다 돈다. */
function 시험걸음줄(글, 시험줄) {
  const 남김 = [];
  let 걸음 = null, 수 = 0, 켬 = false, 걸음칸 = false;
  const 닫기 = () => {
    if (걸음 && 시험줄.test(걸음.filter((l) => !빈말.test(l)).join('\n'))) { 남김.push(...걸음); 수 += 1; }
    걸음 = null;
  };
  for (const l of 글.split('\n')) {
    if (!빈말.test(l)) {
      if (/^\S/.test(l)) 켬 = /^['"]?on['"]?:/.test(l);
      if (/^ {0,4}\S/.test(l)) { 닫기(); 걸음칸 = /^ {4}steps:\s*$/.test(l); }
      if (!켬 && 걸음칸 && /^ {6}- /.test(l)) { 닫기(); 걸음 = []; }
    }
    if (!켬) (걸음 || 남김).push(l);
  }
  닫기();
  return 수 ? 남김 : [];
}
// GitHub가 어느 시험을 도는지 정하는 자리 — [파일, 그 자리들을 뽑는 법]
const 목록자리 = Object.freeze([
  ['.github/workflows/syntax-check.yml', (글) => 시험걸음줄(글, /\bnode --test\b.*\btests\/\*/)],
  ['.github/workflows/wide-tests.yml', (글) => 시험걸음줄(글, /ci넓은시험\.js/)],
  ['tools/ci넓은시험.js', (글) => (글 ? [글] : [])], // 무엇을 고르고 어떻게 도는지가 온 파일에 있다 — 통째로(두 달에 9번 바뀜)
]);
/** 그 자리들만 이은 글 — 못 찾으면 던진다. 줄끝(CRLF)과 파일 끝의 줄바꿈 하나만 맞추고 글자 그대로 견준다(12월에 셋을 바꾼 커밋 31개에서 이 때문에 더 걸린 것은 하나였다). */
function 시험목록글(읽기) {
  return JSON.stringify(목록자리.map(([p, 뽑기]) => {
    const 자리들 = 뽑기(읽기(p).replace(/\r|\n$/g, ''));
    if (!자리들.length) throw new Error(`${p}에서 시험 목록 자리를 못 찾았다`);
    return 자리들;
  }));
}

/** 넓은 시험 기준선에 깨져도 되는 것으로 적힌 시험 파일들 — 못 읽거나 파일을 모르는 줄이 있으면 던진다. */
function 기준선파일들(읽기) {
  const 줄들 = Object.values(JSON.parse(읽기(기준선)).묶음).flat().map((x) => x.파일);
  if (줄들.some((p) => typeof p !== 'string' || !/\.test\.[cm]?js$/.test(p))) throw new Error('넓은 시험 기준선에 파일을 모르는 줄이 있다');
  return 줄들;
}

/** 올릴 커밋의 글로 볼 때 GitHub가 확인하지 못할 시험 → { 까닭 } 또는 { 못봄: Set, 목록 }. 작업본은 origin보다 낡았을 수 있고, push가 거절돼 다시 쌓으면
 *  남이 올린 시험과 실행 목록이 들어온다 — 그래서 작업본이 아니라 그 커밋으로 본다.
 *  · 시험을 고른 목록(작업본)과 커밋의 GitHub 실행 목록이 다르면 무엇이 도는지 모른다 → 까닭. 목록(고를 때 확인한 실행 목록)을 받으면 작업본
 *    대신 그것과 견준다 — 공용 작업본은 시험을 도는 사이 최신 판으로 옮겨져, 둘이 함께 바뀌면 같아 보여도 미룬 시험이 빠졌을 수 있다
 *  · 커밋에 없거나 못 읽는 시험, 넓은 시험 기준선에 적혀 깨져도 빨강이 안 되는 시험, 리눅스에서 확인 없이 지나가는 시험(서버못본시험.cjs ②)은 못봄 */
function 못도는시험({ root, 머리, 시험들, 글읽기, 목록 }) {
  const 읽기 = 글읽기 || 덮음.일괄읽개(root, 머리);
  if (typeof 읽기.미리 === 'function') 읽기.미리([...목록자리.map(([p]) => p), 기준선, ...시험들]);
  const 여기 = (p) => {
    try { return fs.readFileSync(path.join(root, p), 'utf8'); } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      return 덮음.일괄읽개(root, '')(p); // 성긴 사본이 받지 않은 파일 — 색인의 판
    }
  };
  const 커밋목록 = 시험목록글(읽기);
  if (커밋목록 !== (목록 ?? 시험목록글(여기))) return { 까닭: `올릴 커밋에서 GitHub가 도는 시험 목록이 ${목록 ? '시험을 고를 때와' : '이 작업본과'} 다르다` };
  const 못봄 = new Set([...기준선파일들(읽기), ...Object.keys(말없는시험(root, 시험들, { 바닥: false, 읽기 }))]);
  for (const t of 시험들) if (!못봄.has(t)) try { 읽기(t); } catch { 못봄.add(t); }
  return { 못봄, 목록: 커밋목록 };
}

/** 지금 이 push로 간접 시험을 GitHub에 맡겨도 되나 → null 또는 까닭. 새로: 저장소 상태를 둔 것 없이 새로 묻는다. 덧글: 시험 뒤에 커밋 글에
 *  붙을 글(--무관까닭) — 그 글이 CI를 건너뛰게 하면 처음부터 모두 돈다. */
async function 맡김까닭({ root, 바뀐, 앞, 머리, 가지, 원격, 환경, 실행, 상태, 글읽기, 덧글 = null, 새로 = false }) {
  if (!앞 || !머리) return '올릴 커밋이나 바탕을 모른다';
  const { 핵심승격경로인가 } = await import('./검수증명.mjs');
  const 덧 = 실행 ? { 실행 } : {};
  const 본가지 = 가지 === 'master';
  const 커밋글 = 본가지 ? 덮음.커밋글들({ root, 앞, 머리, ...덧 }) : null;
  return 못맡기는까닭({ 바뀐: 본가지 ? 바뀐모두({ root, 바뀐, 앞, 머리, 실행: 실행 || git실행 }) : 바뀐, 핵심인가: 핵심승격경로인가, 가지,
    저장소: 본가지 ? 덮음.push저장소({ root, 원격, ...덧 }) : null,
    액션: String(환경?.GITHUB_ACTIONS || '').toLowerCase() === 'true',
    커밋글: 커밋글 && 덧글 ? [...커밋글, String(덧글)] : 커밋글,
    안뜸: () => 흐름안뜸({ root, 앞, 머리, 실행, 글읽기 }),
    상태: 상태 || (() => 덮음.상태읽기({ root, 새로, ...덧 })) });
}

/** push 바로 앞에서 미룬 시험(미룬)을 GitHub가 돈다고 다시 본다 → null(맞음) 또는 까닭. 목록: 좁히기가 확인한 실행 목록. 던지지 않는다. */
async function 미룸확인({ 미룬, 목록, 원격 = 'origin', 환경 = process.env, ...칸 }) {
  try {
    if (!Array.isArray(미룬) || !미룬.length || !목록) return '미룬 시험 목록을 못 받았다';
    const 까닭 = await 맡김까닭({ ...칸, 원격, 환경, 새로: true });
    if (까닭) return 까닭;
    const r = 못도는시험({ root: 칸.root, 머리: 칸.머리, 시험들: 미룬, 글읽기: 칸.글읽기, 목록 });
    if (r.까닭) return r.까닭;
    const 바뀜 = 미룬.find((t) => r.못봄.has(t));
    return 바뀜 ? `미룬 시험 ${바뀜}이 올릴 커밋에는 없거나 GitHub가 확인하지 못하는 꼴이다` : null;
  } catch (e) { return `확인 실패(${e && e.message})`; }
}

/** 고르기 결과에서 push 전에 돌 시험만 남긴다 → { 고름, 미룸: { 수, 시험, 목록 } | null, 못미룸: 까닭 | null }. 던지지 않는다 — 못 가르면 다 돈다.
 *  앞: 바탕(지금 원격), 머리: 올릴 커밋. */
async function 좁히기({ root, 고름, 바뀐, 앞, 머리, 가지, 원격 = 'origin', 환경 = process.env, 실행, 상태, 글읽기, 덧글 }) {
  const 그대로 = (까닭 = null) => ({ 고름, 미룸: null, 못미룸: 까닭 });
  try {
    const 간접 = new Set(고름.간접 || []);
    let 미룰 = 고름.시험.filter((t) => 간접.has(t));
    if (!미룰.length) return 그대로();
    if (환경?.SYNK_올리기전시험 === '전부') return 그대로('SYNK_올리기전시험=전부');
    const 까닭 = await 맡김까닭({ root, 바뀐, 앞, 머리, 가지, 원격, 환경, 실행, 상태, 글읽기, 덧글 });
    if (까닭) return 그대로(까닭);
    const r = 못도는시험({ root, 머리, 시험들: 미룰, 글읽기 });
    if (r.까닭) return 그대로(r.까닭);
    미룰 = 미룰.filter((t) => !r.못봄.has(t));
    if (!미룰.length) return 그대로();
    const 뺄 = new Set(미룰);
    return { 고름: { ...고름, 시험: 고름.시험.filter((t) => !뺄.has(t)) }, 미룸: { 수: 미룰.length, 시험: 미룰, 목록: r.목록 }, 못미룸: null };
  } catch (e) {
    return 그대로(`맡겨도 되는지 못 갈랐다(${e && e.message})`);
  }
}

module.exports = { 흐름들, 시험목록글, 관문인가, 못맡기는까닭, 미룸확인, 좁히기 };
