'use strict';
/* TAP 실패 읽기 — `node --test` TAP에서 «실제로 깨진» 시험(잎)을 이름 길과 함께 뽑는다 (2026-10-22).
 * ci빨간불(CI 로그)·관련시험(push 전)·ci넓은시험(기준선 래칫)이 같이 쓴다.
 *
 * 왜 있나: describe·t.test 안의 하위 시험은 들여 써서 찍히고, 그 부모도 failureType 'subtestsFailed'로 함께 not ok가 된다.
 *   맨 앞 not ok만 세면 같은 묶음 안에서 새로 깨진 시험이 「이미 아는 실패(부모)」에 묻힌다(아르곤 10-22 P1).
 *   그래서 잎만 세고, 이름은 「부모 › 잎」으로 짓는다. 파일째 죽은 시험(모듈 없음·최상위 예외)은 이름이 시험 파일 경로이고
 *   location이 없을 수 있다 — 그때는 그 이름으로 파일을 잡는다.
 * 돌려주는 것: { 시험, 통과, 실패수, 취소, 건너뜀, 셈, 실패: [{ 시험(이름 길), 잎, 파일, 위치(파일:줄), 오류(첫 줄), 안내[], 까닭[] }] }
 *   셈 = 읽은 not ok 가운데 node가 `# fail`에 세는 것의 수(describe 빼고 TODO·SKIP 빼고). 실패수(# fail)가 이보다 크면 못 읽은 실패가 있다.
 *   파일·위치는 root를 주면 그 저장소 기준이고, 아니면 경로 안의 tests/·tools/·docs/·desktop/·experiences/부터 자른다(CI 로그).
 *   까닭(12-17): 깨진 까닭을 짧게 보이는 줄 몇 개(아래 까닭읽기) — push 전 관련 시험이 ✗ 줄 아래에 찍는다. 못 읽으면 빈 배열이다.
 */
const path = require('node:path');

const 앞자리 = /((?:tests|tools|docs|desktop|experiences|atlas)\/[^':]+?)(?::(\d+))?(?::\d+)?$/;

function 줄이기(경로, root) {
  if (!경로) return null;
  // TAP은 역슬래시를 두 겹으로 적는다. Linux의 path는 역슬래시를 구분자로 안 보니, 계산하기 전에 슬래시로 바꾼다(10-22 CI에서 깨짐).
  const 바른 = String(경로).replace(/\\\\/g, '\\').replace(/\\/g, '/');
  if (root) {
    const rel = path.relative(root, path.resolve(root, 바른));
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) return rel.split(path.sep).join('/');
  }
  const m = 바른.replace(/\\/g, '/').match(앞자리);
  return m ? m[1] : null;
}

function 위치읽기(값, root) {
  const m = String(값).match(/^(.*?)(?::(\d+))?(?::\d+)?$/);
  const 파일 = 줄이기(m ? m[1] : 값, root);
  return 파일 ? { 파일, 위치: m && m[2] ? `${파일}:${m[2]}` : 파일 } : { 파일: null, 위치: null };
}

// ── 까닭(12-17) ───────────────────────────────────────────────────────────────
// push 전 관련 시험이 깨졌을 때 결과에는 시험 이름만 남고 TAP은 지워져, 까닭을 알려고 같은 시험을 따로 여러 번 다시 돌려야 했다
// (12-17 WAL 시간 시험 S390). 그래서 실패마다 까닭을 몇 줄 뽑는다. 오류 글(error, 앞 두 줄. deepEqual 차이는 실제와 기대 한 줄씩),
// 오류 글에 안 나온 기대와 실제(expected, actual), 결과 블록 뒤에 그 시험이 남긴 `# ` 진단 줄(t.diagnostic — 부하 판정이 여기에 남는다)이다.
// 파일째 죽은 시험은 오류가 「test failed」뿐이라, 그 앞에 찍힌 stderr에서 오류 줄을 찾는다.
const 까닭줄수 = 5, 까닭줄길이 = 200;
// 파일째 죽은 시험의 stderr에서 고를 줄 — 오류 머리(Error: · SyntaxError: · AssertionError [ERR_ASSERTION]: …)가 먼저다.
// 그다음이 tools/ci넓은시험.js 실패읽기와 같은 낱말이다(SyntaxError 앞에 찍힌 소스 줄 「throw new Error(…)」를 고르지 않게).
const 오류머리 = /^\s*(?:[A-Za-z_$][\w$]*)?(?:Error|Exception)(?:\s*\[[^\]]*\])?:\s/;
const 오류낱말 = /Error|ENOENT|Cannot find|not found/i;
const 범례줄 = /^\+ actual - expected\b/;
/** node가 `# ` 줄에 적을 때 겹친 \ 와 # 를 한 겹 푼다. */
const 탭풀기 = (s) => s.replace(/\\([\\#])/g, '$1');
const 색빼기 = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');
/** 한 줄 값(util.inspect의 '…' · "…" · `…`)의 따옴표를 벗긴다. 따옴표가 없으면(숫자 · true · ~) 그대로다. */
function 따옴표풀기(v) {
  const m = v.match(/^(['"`])([\s\S]*)\1$/);
  return m ? m[2].replace(/\\(['"`\\])/g, '$1') : v;
}
const 블록값 = (v) => /^[|>][-+]?\d*$/.test(v);
const 정규글 = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** i번째 결과 줄(들여쓰기 d) 밑의 YAML 블록 → { 끝(블록 마지막 줄 번호, 블록이 없으면 i), 칸: Map(키 → { 값, 줄[] }) }.
 *  키는 결과 줄보다 두 칸, 블록 값(|- 따위)의 본문은 네 칸 깊다(node TAP 보고기). 블록 안의 깊은 '...'은 닫힘이 아니다. */
function 블록읽기(줄들, i, d) {
  const 바탕 = ' '.repeat(d + 2), 칸 = new Map();
  if (줄들[i + 1] !== `${바탕}---`) return { 끝: i, 칸 };
  let 지금 = null;
  for (let j = i + 2; j < 줄들.length; j++) {
    const b = 줄들[j];
    if (b === `${바탕}...`) return { 끝: j, 칸 };
    if (b.trim() && !b.startsWith(바탕)) return { 끝: j - 1, 칸 };
    const 키 = b.startsWith(바탕) && b[바탕.length] !== ' ' ? b.slice(바탕.length).match(/^([A-Za-z_]\w*):(?: (.*))?$/) : null;
    if (키) {
      지금 = { 값: (키[2] || '').trim(), 줄: [] };
      if (!칸.has(키[1])) 칸.set(키[1], 지금);
    } else if (지금) 지금.줄.push(b.slice(d + 4));
  }
  return { 끝: 줄들.length - 1, 칸 };
}

/** 같은 깊이에서 줄 k부터 한 방향(앞 -1 · 뒤 +1)으로 이어진 `# ` 줄(「# Subtest:」 빼고) — 탭풀기를 한 글. */
function 진단줄(줄들, k, d, 방향) {
  const 머리 = `${' '.repeat(d)}# `, 모음 = [];
  for (; k >= 0 && k < 줄들.length && 모음.length < 200; k += 방향) {
    const b = 줄들[k];
    if (!b.startsWith(머리) || b.startsWith(`${머리}Subtest: `)) break;
    모음.push(탭풀기(b.slice(머리.length)));
  }
  return 방향 < 0 ? 모음.reverse() : 모음;
}

/** i번째 결과 줄(들여쓰기 d)이 깨진 까닭 → 짧은 줄 몇 개(까닭줄수까지, 줄마다 까닭줄길이까지). 읽지 못하면 빈 배열이다.
 *  차례는 오류 첫 줄 하나 · 덧줄 둘까지(차이의 실제와 기대, 또는 둘째 줄과 기대와 실제) · 진단 줄 둘까지라 지금은 다섯 줄 안에 다 든다.
 *  덧줄이 늘어 넘치면 덧줄부터 줄인다 — 시간 목표 시험은 진단 줄이 까닭이다. 화면(관련시험.js 실패글)은 이 줄을 모두 찍는다. */
function 까닭읽기(줄들, i, d, { 파일째 = false } = {}) {
  const { 끝, 칸 } = 블록읽기(줄들, i, d);
  const 값 = (키) => (칸.has(키) ? 칸.get(키) : null);
  const 오류 = 값('error');
  const 글 = !오류 ? [] : 블록값(오류.값) ? 오류.줄 : [따옴표풀기(오류.값)];
  // 시험이 오류 글에 적은 → 줄은 안내로 따로 찍힌다
  const 글줄 = 글.map((l) => 색빼기(l).trimEnd()).filter((l) => l.trim() && !/^\s*→/.test(l));
  const 이름 = 값('name') ? 따옴표풀기(값('name').값) : '';
  // 결과 블록 바로 뒤 같은 깊이의 `# ` 줄 — 보통은 그 시험이 남긴 진단(t.diagnostic)이다. 결과 블록이 없으면 결과 줄 바로 뒤다.
  const 뒤 = 진단줄(줄들, 끝 + 1, d, 1).map(색빼기);
  let 머리 = null;
  const 덧 = [];
  if (파일째 && (!글줄.length || /^test failed$/i.test(글줄[0].trim()))) {
    // 파일째 죽은 시험 — node는 그 파일의 stdout · stderr를 「# Subtest: <파일>」 바로 앞에 `# ` 줄로 찍는다(tools/ci넓은시험.js 파일째출력).
    // 판에 따라 결과 블록 뒤에 올 수도 있어 뒤의 `# ` 줄도 후보로 본다.
    const k = new RegExp(`^ {${d}}# Subtest: `).test(줄들[i - 1] || '') ? i - 2 : i - 1;
    const 쓸줄 = (l) => l.trim() && !/^\s+at /.test(l) && !/^Node\.js v\d/.test(l);
    const 앞 = 진단줄(줄들, k, d, -1).map(색빼기).filter(쓸줄), 뒤쪽 = 뒤.filter(쓸줄), 후보 = [...앞, ...뒤쪽];
    const 오류줄 = 후보.find((l) => 오류머리.test(l)) || 후보.find((l) => 오류낱말.test(l)) || 앞[앞.length - 1] || 뒤쪽[0];
    const 종료 = 값('exitCode'), 신호 = 값('signal');
    머리 = 오류줄 ? 오류줄.trim()
      : `${글줄[0] ? 글줄[0].trim() : 'test failed'}${종료 && 종료.값 && 종료.값 !== '~' ? ` (종료 ${종료.값})` : ''}${신호 && 신호.값 && 신호.값 !== '~' ? ` (신호 ${따옴표풀기(신호.값)})` : ''}`;
  } else if (글줄.length) {
    const 첫 = 글줄[0].trim();
    머리 = 이름 && !['Error', 'AssertionError'].includes(이름) && !첫.startsWith(이름) ? `${이름}: ${첫}` : 첫;
    const 나머지 = 글줄.slice(1).filter((l) => !범례줄.test(l));
    // deepStrictEqual 같은 차이 글(「+ actual - expected」 범례 뒤 + · - 줄) — 처음 나온 실제 줄과 기대 줄 하나씩
    const 차이 = 글줄.some((l) => 범례줄.test(l)) ? 나머지.filter((l) => /^[+-]/.test(l)) : [];
    const 고른 = [차이.findIndex((l) => l[0] === '+'), 차이.findIndex((l) => l[0] === '-')].filter((k) => k >= 0).sort((a, b) => a - b);
    for (const k of 고른) 덧.push(`${차이[k][0] === '+' ? '실제' : '기대'}: ${차이[k].slice(1).trim()}`);
    if (!고른.length && 나머지.length) 덧.push(나머지[0].trim());
    // 기대와 실제(한 줄 값일 때만) — 오류 글에 「2 !== 3」처럼 실제, 비교, 기대가 이어 나왔으면 덧붙이지 않는다.
    // 낱말 속 숫자(「12번 항목」의 1과 2)는 나온 것으로 치지 않는다(GPT GA5). assert.ok(거짓)처럼 operator ==의 true · false도 덧붙일 것이 없다.
    const 기대 = 값('expected'), 실제 = 값('actual'), 연산 = 값('operator');
    const 한줄 = (x) => Boolean(x && x.값 && !블록값(x.값));
    if (!고른.length && 한줄(기대) && 한줄(실제)) {
      // YAML의 ~는 null이다 — 오류 글(「null !== 0」)과 같은 말로 견주고 보인다
      const e = 기대.값 === '~' ? 'null' : 기대.값, a = 실제.값 === '~' ? 'null' : 실제.값;
      const 참거짓 = e === 'true' && a === 'false' && (!연산 || 따옴표풀기(연산.값) === '==');
      const 견줌 = new RegExp(`(?:^|\\s)${정규글(a)}\\s*(?:!==|===|!=|==|<=|>=|<|>)\\s*${정규글(e)}(?:\\s|$)`);
      if (!참거짓 && !글줄.some((l) => 견줌.test(l.trim()))) 덧.push(`기대: ${e} · 실제: ${a}`);
    }
  }
  // 그 시험이 남긴 진단 둘 — 파일째 죽은 시험은 시험이 아니라 진단을 남길 수 없으니(뒤 줄은 그 파일의 출력이다) 붙이지 않는다
  const 진단 = 파일째 ? [] : 뒤.map((l) => l.trim()).filter(Boolean).slice(0, 2).map((l) => `# ${l}`);
  const 머리들 = 머리 ? [머리] : [];
  const 까닭 = [...머리들, ...덧.slice(0, Math.max(0, 까닭줄수 - 머리들.length - 진단.length)), ...진단];
  return 까닭.slice(0, 까닭줄수).map((l) => (l.length > 까닭줄길이 ? `${l.slice(0, 까닭줄길이 - 1)}…` : l));
}

function tap실패(글, { root = null } = {}) {
  const 줄들 = String(글 || '').replace(/\r/g, '').split('\n');
  const 들여 = (l) => l.match(/^ */)[0].length;
  const 수 = (k) => Number((줄들.find((l) => l.startsWith(`# ${k} `)) || '').split(' ')[2] || 0);
  const 쌓임 = []; // { 깊이, 이름 } — 지금 열린 하위 시험들
  const 모음 = new Map();
  const 부모이름 = new Set(), 부모잎 = new Set(); // subtestsFailed로 건너뛴 부모 — 요약 칸에 블록 없이 다시 찍혀도 세지 않는다
  let 셈 = 0;
  for (let i = 0; i < 줄들.length; i++) {
    const l = 줄들[i];
    const 하위 = l.match(/^( *)# Subtest: (.*)$/);
    if (하위) {
      const d = 하위[1].length;
      while (쌓임.length && 쌓임[쌓임.length - 1].깊이 >= d) 쌓임.pop();
      쌓임.push({ 깊이: d, 이름: 하위[2].trim() });
      continue;
    }
    const 결과 = l.match(/^( *)(not ok|ok) \d+ - (.+?)\s*(?:# (TODO|SKIP)\b.*)?$/i);
    if (!결과) continue;
    const d = 결과[1].length;
    while (쌓임.length && 쌓임[쌓임.length - 1].깊이 > d) 쌓임.pop();
    const 부모들 = 쌓임.filter((x) => x.깊이 < d).map((x) => x.이름);
    if (쌓임.length && 쌓임[쌓임.length - 1].깊이 === d) 쌓임.pop();
    // TODO·SKIP은 깨져도 실패가 아니다(node도 # fail에 안 센다 — 아르곤 10-22).
    if (결과[2] !== 'not ok' || 결과[4]) continue;
    // 진단 블록: 다음 줄부터, 이 결과 줄보다 깊게 들여 쓴 줄들(빈 줄 포함) — '...'에서 끝난다.
    let 종류 = null, 위치값 = null, 오류 = null, 꼴 = null, 블록 = false;
    const 안내 = [];
    for (let j = i + 1; j < 줄들.length && j < i + 400; j++) {
      const b = 줄들[j];
      if (b.trim() && 들여(b) <= d) break;
      if (b.trim() === '...' ) break;
      const 종 = b.match(/^\s*failureType: '?([^']+)'?\s*$/);
      if (종) 종류 = 종[1];
      const 형 = b.match(/^\s*type: '?(suite|test)'?\s*$/);
      if (형 && !꼴) 꼴 = 형[1];
      if (b.trim() === '---') 블록 = true;
      const 위 = b.match(/^\s*location: '(.+)'\s*$/);
      if (위 && !위치값) 위치값 = 위[1];
      const 오 = b.match(/^\s*error: (.*)$/);
      if (오 && !오류) {
        const v = 오[1].trim();
        오류 = /^[|>][-+]?$/.test(v) ? (줄들.slice(j + 1).find((x) => x.trim()) || '').trim() : v.replace(/^['"]|['"]$/g, '');
      }
      const 화 = b.match(/^\s*→\s*(.+)$/);
      if (화 && 안내.length < 3 && !안내.includes(화[1])) 안내.push(화[1].slice(0, 300));
    }
    const 잎 = 결과[3].trim();
    // node가 # fail에 세는 것 — describe(suite)는 안 세고, t.test 자식을 둔 test 부모는 센다. 블록 없이 다시 찍힌 요약 줄은 안 센다.
    if (블록 && 꼴 !== 'suite') 셈++;
    if (종류 === 'subtestsFailed') { 부모이름.add([...부모들, 잎].join(' › ')); 부모잎.add(잎); continue; } // 부모 — 깨진 잎이 따로 찍힌다
    let { 파일, 위치 } = 위치값 ? 위치읽기(위치값, root) : { 파일: null, 위치: null };
    // 파일째 죽은 시험은 부모 없이 이름이 그 파일 경로다(Windows는 역슬래시). 위치가 없거나 그 파일일 때만 그렇게 본다 —
    // 이름이 .test.js로 끝나는 보통 시험까지 파일 이름으로 덮으면 같은 파일의 실패가 합쳐져 사라진다(아르곤 10-22).
    const 이름파일 = !부모들.length && /\.test\.[cm]?js$/.test(잎) ? 줄이기(잎, root) || 잎.replace(/\\+/g, '/') : null;
    const 파일째 = Boolean(이름파일) && (!파일 || 파일 === 이름파일);
    if (파일째 && !파일) { 파일 = 이름파일; 위치 = 이름파일; }
    const 이름길 = 파일째 ? 이름파일 : [...부모들, 잎].join(' › ');
    const 열쇠 = `${파일 || ''}\0${이름길}`;
    if (!모음.has(열쇠)) {
      let 까닭 = [];
      try { 까닭 = 까닭읽기(줄들, i, d, { 파일째 }); } catch { /* 까닭은 덤이다 — 못 읽어도 실패는 그대로 센다 */ }
      모음.set(열쇠, { 시험: 이름길.slice(0, 300), 잎: 잎.slice(0, 200), 파일, 위치, ...(오류 ? { 오류: 오류.slice(0, 200) } : {}), 안내, 까닭 });
    }
  }
  // 위치 없이 다시 찍힌 줄(CI 단계의 「--- not ok ---」 요약 따위)은 버린다 — 부모 경로가 빠진 채 다시 찍힐 수 있으니
  // 이름 길과 잎 이름 둘 다로 위치 있는 실패·건너뛴 부모와 대조한다.
  const 위치있는 = [...모음.values()].filter((x) => x.파일);
  const 아는이름 = new Set([...위치있는.map((x) => x.시험), ...위치있는.map((x) => x.잎), ...부모이름, ...부모잎]);
  const 실패 = [...모음.values()].filter((x) => x.파일 || (!아는이름.has(x.시험) && !아는이름.has(x.잎)));
  return { 시험: 수('tests'), 통과: 수('pass'), 실패수: 수('fail'), 취소: 수('cancelled'), 건너뜀: 수('skipped'), 셈, 실패 };
}

module.exports = { tap실패, 줄이기, 까닭읽기, 까닭줄수 };
