'use strict';
/* 희소읽기 — push 전 관련 시험이 읽은 추적 파일 가운데, 그 시험이 도는 CI 워크플로의 희소 체크아웃이 내려받지 않는 것을 짚는다(2026-12-07).
 *
 * 왜 있나: 이 PC와 일꾼 서버에는 파일이 다 있어 관련 시험이 통과해도, CI는 워크플로의 sparse-checkout 목록이 뺀 미디어를 받지 않아
 *   시험이 ENOENT로 깨졌다(11-30 편 틀 끝 소리 9cc8e02a3 · 12-06 관용구 소리 폴더 7d4aa86e3d · 12-06 솔리오 백업 data-worker.wasm d0da708199).
 *   낸 쪽은 CI 알림이 올 때까지 몰랐다. Bazel 샌드박스의 짜임 「CI에 없을 파일은 이 PC에서도 없는 것으로 친다」를 가져오되, 시험마다
 *   입력을 적지 않고 워크플로 파일의 sparse-checkout 목록 하나를 기준으로 쓴다(목록을 따로 베껴 두지 않는다).
 * 무엇을:
 *   CI에내려오나 — 워크플로 글과 추적 파일들 → 파일마다 그 CI 체크아웃에 내려오는가. 판정은 git 자신(`git sparse-checkout check-rules`)이 하고,
 *     블록은 CI 읽기 대조와 같은 tools/ci읽기대조.cjs 희소단계들로 읽는다.
 *   시험읽음 — tools/ci읽기기록.cjs가 남긴 프로세스 기록을 고른 시험 파일별 「연 추적 파일」과 「자식 명령에 건넨 추적 파일」로 묶는다.
 *   희소판정 — 시험마다 그 시험이 실제로 도는 워크플로만 기준으로 빠진 파일을 낸다.
 * 무엇을 「읽음」으로 치나: CI 읽기 대조(tools/ci읽기대조.cjs)와 같다. 연 · 읽은 · 있는지 본 · 잰 파일은 세고 폴더 나열만은 세지 않는다(열었나).
 *   자식 명령의 인자 경로(인자경로)는 wide-tests만 센다 — CI도 wide 희소 대조만 그것을 센다(syntax-check ③은 읽기만 본다).
 * 어느 워크플로가 그 시험을 도나(워크플로 글에서 읽는다):
 *   syntax-check — `node --test` 줄의 tests/ 파일과 무늬. wide-tests — matrix bundle 줄의 묶음(tools/ci넓은시험.js 묶음들).
 *   conditional-qa — matrix route 줄의 길(windows · linux)로 tools/conditional-qa/cases.json에 등록된 파일.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { 희소단계들, 열었나, 인자경로 } = require('../ci읽기대조.cjs');

const 흐름글자리 = (이름) => `.github/workflows/${이름}.yml`;

const 상대 = (full, root) => {
  const rel = path.relative(root, full);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return rel.split(path.sep).join('/');
};
const 무늬식 = (무늬) => new RegExp('^' + 무늬.replace(/[.+^$()|\\[\]{}?]/g, '\\$&').replace(/\*/g, '[^/]*') + '$');

/** 워크플로마다 「이 시험 파일을 도나」를 가르는 함수를 만든다. 못 읽으면 던진다(부르는 쪽이 못봄으로 적는다). */
const 흐름들 = Object.freeze([
  {
    이름: 'syntax-check',
    시험: (root, yaml) => {
      // 주석(# …)은 빼고 실제 실행되는 node --test 명령의 인자만 읽는다(12-07 6차 GA1)
      const 코드줄 = String(yaml).replace(/\r\n/g, '\n').split('\n').map((l) => l.replace(/(^|\s)#.*$/, '')).join('\n');
      const 명령들 = [...코드줄.matchAll(/(?:^|[;&|(]|\brun:\s*)[^\n]*?\bnode\s+--test\b((?:[^|;\n]|&(?!&))*)/gm)];
      const 무늬 = [...new Set(명령들.flatMap((m) => {
        const 앞 = m[0].slice(0, m[0].indexOf('node'));
        // echo "node --test ..." 같은 문자열 안이나 다른 명령의 인자는 제외한다
        if (!/^(?:\s*(?:-\s+)?run:\s*|[;&|(]\s*|\s*)(?:(?:then|else|do)\s+)?(?:[A-Za-z_]\w*=\S+\s+)*$/.test(앞)) return [];
        return [...m[1].matchAll(/(?<![\w./-])tests\/[^\s'"`|;&()]+\.test\.[cm]?js(?![\w.-])/g)].map((x) => x[0]);
      }))];
      if (!무늬.length) throw new Error('node --test 줄에서 시험 파일을 못 찾았다');
      const 식들 = 무늬.map(무늬식);
      const 도나 = (p) => 식들.some((식) => 식.test(p));
      // 글로브(*) 없이 경로를 직접 적은 시험 — 지워져도 CI가 그 경로를 돌려 실패한다(12-07 5차 GA1)
      도나.직접 = new Set(무늬.filter((m) => !m.includes('*')));
      return 도나;
    },
  },
  {
    이름: 'wide-tests',
    자식명령: true,
    시험: (root, yaml) => {
      const m = yaml.match(/^\s*bundle:\s*\[([^\]\n]*)\]\s*$/m);
      if (!m) throw new Error('matrix bundle 줄을 못 찾았다');
      const { 묶음들 } = require('../ci넓은시험.js');
      const 맞음들 = m[1].split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean).map((이름) => {
        if (typeof 묶음들[이름] !== 'function') throw new Error(`모르는 묶음 ${이름}`);
        return 묶음들[이름];
      });
      return (p) => !/(^|\/)node_modules\//.test(p) && 맞음들.some((맞음) => 맞음(p));
    },
  },
  {
    이름: 'conditional-qa',
    // 파일읽기(rel): 등록부를 어디서 읽나 — 올릴 커밋에서 읽게 넘긴다(12-07 GA1). 없으면 작업본 파일이다.
    시험: (root, yaml, 파일읽기) => {
      const 길 = [...yaml.matchAll(/^\s*(?:-\s+)?route:\s*([\w-]+)\s*$/gm)].map((m) => m[1]);
      if (!길.length) throw new Error('matrix route 줄을 못 찾았다');
      const 글 = typeof 파일읽기 === 'function' ? 파일읽기('tools/conditional-qa/cases.json')
        : fs.readFileSync(path.join(root, 'tools', 'conditional-qa', 'cases.json'), 'utf8');
      const 등록 = JSON.parse(String(글));
      const 파일 = new Set(등록.cases.filter((c) => 길.includes(c.route)).map((c) => c.file));
      const 도나 = (p) => 파일.has(p);
      도나.직접 = 파일;  // 등록부에 경로를 직접 적었다(12-07 5차 GA1)
      return 도나;
    },
  },
].map((x) => Object.freeze({ ...x, 파일: 흐름글자리(x.이름) })));

/** 워크플로 글(yaml)의 저장소 체크아웃에 파일들이 내려오는가 → Map(파일 → 참·거짓).
 *  sparse-checkout이 없거나 비었으면 다 받는다(actions/checkout은 빈 목록이면 희소로 받지 않는다). 저장소 체크아웃이 둘 이상이면 던진다.
 *  git 2.41 이상의 `sparse-checkout check-rules`가 작업본 · 색인을 바꾸지 않고 목록만 판정한다(희소 사본이 아니어도 된다). */
function CI에내려오나({ root, 흐름글, 파일들 }) {
  const 목록 = [...new Set(파일들)].filter((f) => typeof f === 'string' && f && !f.includes('\0'));
  const 결과 = new Map();
  const 단계 = 희소단계들(흐름글);
  if (단계.length > 1) throw new Error(`저장소 체크아웃의 sparse-checkout이 ${단계.length}개다`);
  if (!단계.length || !단계[0].규칙.length || !목록.length) { for (const f of 목록) 결과.set(f, true); return 결과; }
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-희소규칙-'));
  try {
    const 규칙파일 = path.join(폴더, 'rules');
    fs.writeFileSync(규칙파일, `${단계[0].규칙.join('\n')}\n`);
    // core.ignoreCase=false — Windows 저장소 설정(true)을 따르면 /keep/tray.png가 keep/TRAY.PNG까지 받는다고 본다. CI(리눅스)는 대소문자를 가른다.
    const r = spawnSync('git', ['-c', 'core.quotepath=false', '-c', 'core.ignoreCase=false', 'sparse-checkout', 'check-rules', 단계[0].원뿔 ? '--cone' : '--no-cone', '--rules-file', 규칙파일, '-z'],
      { cwd: root, input: `${목록.join('\0')}\0`, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20, timeout: 30000 });
    if (r.error || r.status !== 0) {
      throw new Error(`git sparse-checkout check-rules를 못 돌렸다(${r.error ? r.error.code || r.error.message : `종료 ${r.status}: ${String(r.stderr).trim().split('\n')[0]}`}) — git 2.41 이상이 있어야 한다`);
    }
    const 들어옴 = new Set(String(r.stdout).split('\0').filter(Boolean));
    for (const f of 목록) 결과.set(f, 들어옴.has(f));
  } finally {
    fs.rmSync(폴더, { recursive: true, force: true });
  }
  return 결과;
}

/** 읽기 기록 폴더의 JSON들. 깨진 기록은 건너뛴다(쓰다 죽은 프로세스). */
function 기록읽기(폴더) {
  let 이름들 = [];
  try { 이름들 = fs.readdirSync(폴더); } catch { return []; }
  const 결과 = [];
  for (const 이름 of 이름들) {
    if (!이름.endsWith('.json')) continue;
    try {
      const r = JSON.parse(fs.readFileSync(path.join(폴더, 이름), 'utf8'));
      if (r && Number.isInteger(r.pid) && Array.isArray(r.argv)) 결과.push(r);
    } catch { /* 위와 같다 */ }
  }
  return 결과;
}

function 추적목록(root) {
  const r = spawnSync('git', ['-c', 'core.quotepath=false', 'ls-files', '-z'], { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 256 << 20, timeout: 60000 });
  if (r.error || r.status !== 0) throw new Error('git ls-files를 못 돌렸다');
  return String(r.stdout).split('\0').filter(Boolean);
}

/** 커밋의 추적 파일 목록 — 올릴 커밋 그대로 센다(작업본 색인이 아니라, 12-07 GA1). 못 읽으면 던진다. */
function 커밋추적목록(root, 커밋) {
  const r = spawnSync('git', ['-c', 'core.quotepath=false', 'ls-tree', '-r', '-z', '--name-only', String(커밋)],
    { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 256 << 20, timeout: 60000 });
  if (r.error || r.status !== 0) throw new Error(`커밋 ${커밋}의 파일 목록을 못 읽었다(${r.error ? r.error.code || r.error.message : String(r.stderr).trim().split('\n')[0]})`);
  return String(r.stdout).split('\0').filter(Boolean);
}

/** 두 커밋 사이에 바뀐 경로(추가 · 지움 · 고침) — push가 거절돼 다시 쌓은 커밋에서 어느 시험의 읽기 기록이 낡았나 가른다(12-07 GA2). 못 돌리면 던진다.
 *  --no-renames: 이름을 바꾼 파일도 옛 경로(지움)와 새 경로(더함)를 둘 다 낸다 — 옛 경로를 읽던 시험을 놓치지 않는다(12-07 3차 GA2 · GA4).
 *  사용자 설정 diff.renames(copies 포함)보다 이 플래그가 이긴다. */
function 커밋바뀐파일(root, 앞커밋, 뒤커밋) {
  const r = spawnSync('git', ['-c', 'core.quotepath=false', 'diff', '--no-renames', '--name-only', '-z', String(앞커밋), String(뒤커밋)],
    { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20, timeout: 30000 });
  if (r.error || r.status !== 0) throw new Error(`커밋 ${String(앞커밋).slice(0, 10)}..${String(뒤커밋).slice(0, 10)}의 바뀐 파일을 못 읽었다(${r.error ? r.error.code || r.error.message : String(r.stderr).trim().split('\n')[0]})`);
  return String(r.stdout).split('\0').filter(Boolean);
}

/** 실제로 내용을 연 읽기인가(read · open) — 있는지만 본(exists · stat) 것은 빠진 파일을 너그럽게 다루는 시험일 수 있어 「커밋에 없음」으로는 짚지 않는다(12-07 GA1). */
const 직접열었나 = (kinds) => Array.isArray(kinds) && kinds.some((k) => k === 'read' || k === 'open');

/** 커밋 안 파일을 읽는 함수(rel → 글)를 만든다(12-07 GA1) — 워크플로 · 조건부 등록부를 작업본이 아니라 실제로 올릴 커밋에서 읽는다.
 *  그 커밋에 파일이 없을 때만 ENOENT로 던진다(그 워크플로는 없는 것이다). 커밋 해시가 틀렸거나 git이 실패하면 일반 오류로 던져
 *  부르는 쪽이 못봄에 적는다 — 파일 없음으로 착각해 조용히 건너뛰지 않게. */
function 커밋파일읽기(root, 커밋) {
  return (rel) => {
    const p = String(rel).replace(/\\/g, '/');
    const 덧 = (r) => (r.error ? r.error.code || r.error.message : `종료 ${r.status}: ${String(r.stderr).trim().split('\n')[0]}`);
    const t = spawnSync('git', ['-c', 'core.quotepath=false', 'ls-tree', '-z', '--format=%(objecttype) %(objectname)', String(커밋), '--', p],
      { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 10000 });
    if (t.error || t.status !== 0) throw new Error(`커밋 ${커밋}의 ${p}를 못 찾았다(${덧(t)})`);
    const 줄 = String(t.stdout).split('\0').filter(Boolean)[0];
    if (!줄) throw Object.assign(new Error(`커밋 ${커밋}에 ${p}가 없다`), { code: 'ENOENT' });
    const [종류, sha] = 줄.trim().split(' ');
    if (종류 !== 'blob') throw new Error(`커밋 ${커밋}의 ${p}가 파일이 아니다(${종류})`);
    const b = spawnSync('git', ['-c', 'core.quotepath=false', 'cat-file', 'blob', sha],
      { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20, timeout: 10000 });
    if (b.error || b.status !== 0) throw new Error(`커밋 ${커밋}의 ${p}를 못 읽었다(${덧(b)})`);
    return String(b.stdout);
  };
}

/** 읽기 기록을 고른 시험 파일별로 묶는다 → { 읽음: { 시험: [연 추적 파일] }, 인자: { 시험: [자식 명령에 건넨 추적 파일] }, 본: [기록이 있는 시험] }.
 *  주인: 프로세스와 그 조상 가운데 argv에 고른 시험 파일이 있는 맨 바깥 것(시험이 다른 시험 파일을 띄워도 몰이가 띄운 쪽이 주인이다).
 *  pid는 한 실행 안에서 다시 쓰이고, worker 스레드도 같은 pid로 기록을 따로 남긴다. 그래서 부모 후보는 자식이 시작할 때 살아 있던 같은 pid의
 *  기록이고, 후보들이 서로 다른 주인으로 이어지면 잇지 않는다(잘못 짚기보다 못 보는 쪽을 고른다).
 *  추적: 저장소 추적 파일(없으면 시험이 돈 작업본의 git ls-files에 커밋의 파일을 더한 합집합 — 작업본에서 git add만 하고 커밋에 빠뜨린 파일의
 *  읽기도 버리지 않는다, 12-07 GA1). 더할추적: 이번 push로 처음 들어가는 파일(push 전 작업본에서는 아직 추적 밖이다).
 *  직접도: 참이면 결과에 직접읽음(시험별로 read · open으로 실제로 연 추적 파일)을 더한다 — 희소판정이 올릴 커밋에 없는 파일을 가른다.
 *  셸(cmd.exe · sh)이나 npm처럼 Node가 아닌 프로세스를 거쳐 뜬 자식은 ppid로 기록이 이어지지 않는다 — 기록기가 물려준 조상 Node pid
 *  사슬(ancestors)을 뒤에서부터 보아 처음으로 살아 있던 후보가 있는 조상을 부모로 쓴다(12-07 CA2).
 *  임시 폴더 · node_modules · .tmp처럼 추적되지 않는 파일은 세지 않는다. */
function 시험읽음({ root, 시험, 폴더, 추적 = null, 더할추적 = [], 커밋 = null, 직접도 = false }) {
  const 고른 = new Set(시험.map((t) => String(t).replace(/\\/g, '/')));
  const 기록들 = 기록읽기(폴더);
  if (!기록들.length) return { 읽음: {}, 인자: {}, 본: [], ...(직접도 ? { 직접읽음: {} } : {}) };
  const 기본추적 = 추적 || [...추적목록(root), ...(커밋 ? 커밋추적목록(root, 커밋) : [])];
  const 추적들 = new Set([...기본추적, ...더할추적.map((p) => String(p).replace(/\\/g, '/'))]);
  // 시험의 cwd는 실제 경로(getcwd)라, 저장소 자리가 링크를 거치면 글자가 다르다 — 둘 다 저장소로 본다.
  let 실제 = root;
  try { 실제 = fs.realpathSync.native(root); } catch { /* 그대로 */ }
  const 저장소안 = (full) => 상대(full, root) ?? (실제 !== root ? 상대(full, 실제) : null);
  const byPid = new Map();
  for (const r of 기록들) { if (!byPid.has(r.pid)) byPid.set(r.pid, []); byPid.get(r.pid).push(r); }
  const 시험인가 = (r) => {
    for (const a of r.argv.slice(1)) {
      if (typeof a !== 'string' || !a || a.startsWith('-')) continue;
      const rel = 저장소안(path.resolve(typeof r.cwd === 'string' ? r.cwd : root, a));
      if (rel && 고른.has(rel)) return rel;
    }
    return null;
  };
  const 살았나 = (부모, 자식) => !Number.isFinite(자식.시작) || !Number.isFinite(부모.시작) ||
    (부모.시작 <= 자식.시작 && (!Number.isFinite(부모.끝) || 자식.시작 <= 부모.끝));
  const 기억 = new Map();
  const 주인 = (r, 깊이 = 0) => {
    if (기억.has(r)) return 기억.get(r);
    기억.set(r, null); // 고리를 끊는다
    const 자기 = 시험인가(r);
    let 위 = null;
    if (깊이 < 64) {
      const 후보찾기 = (pid) => (pid === r.pid ? [] : (byPid.get(pid) || []).filter((p) => p !== r && 살았나(p, r)));
      let 부모들 = 후보찾기(r.ppid);
      if (!부모들.length && Array.isArray(r.ancestors)) {
        for (let i = r.ancestors.length - 1; i >= 0 && !부모들.length; i--) {
          if (Number.isInteger(r.ancestors[i])) 부모들 = 후보찾기(r.ancestors[i]);
        }
      }
      // null(주인 없음)도 하나의 갈래로 센다 — 모호한 pid 재사용이면 잇지 않는다
      const 주인들 = new Set(부모들.map((p) => 주인(p, 깊이 + 1)));
      if (주인들.size === 1) 위 = [...주인들][0];
    }
    const 값 = 위 || 자기;
    기억.set(r, 값);
    return 값;
  };
  const 읽음 = new Map(), 인자 = new Map(), 직접 = new Map(), 본 = new Set();
  const 더하기 = (표, t, rel) => { if (!표.has(t)) 표.set(t, new Set()); 표.get(t).add(rel); };
  for (const r of 기록들) {
    const t = 주인(r);
    if (!t) continue;
    본.add(t);
    for (const [full, kinds] of Array.isArray(r.reads) ? r.reads : []) {
      if (!열었나(kinds) || typeof full !== 'string') continue;
      const rel = 저장소안(path.resolve(full));
      if (!rel || !추적들.has(rel)) continue;
      더하기(읽음, t, rel);
      if (직접도 && 직접열었나(kinds)) 더하기(직접, t, rel);
    }
    for (const s of Array.isArray(r.spawns) ? r.spawns : []) {
      for (const rel of [...인자경로(s, root), ...(실제 !== root ? 인자경로(s, 실제) : [])]) if (추적들.has(rel)) 더하기(인자, t, rel);
    }
  }
  const 글로 = (표) => Object.fromEntries([...표].sort(([a], [b]) => (a < b ? -1 : 1)).map(([t, s]) => [t, [...s].sort()]));
  return { 읽음: 글로(읽음), 인자: 글로(인자), 본: [...본].sort(), ...(직접도 ? { 직접읽음: 글로(직접) } : {}) };
}

/** 시험별 읽음을 그 시험이 도는 워크플로의 희소 체크아웃에 댄다 → { 걸림: [{ 흐름, 흐름파일, 시험, 파일들 }], 못봄: [글] }.
 *  흐름글읽기(rel): 워크플로 글을 돌려준다. 파일이 없으면(ENOENT) 그 워크플로는 이 저장소에 없는 것이라 건너뛴다. 그 밖에 못 읽거나
 *  못 가르면 못봄에 적는다(막지 않는다 — CI가 다시 본다). 모름: 읽기 기록을 얻지 못한 시험(일꾼 서버가 읽음을 보내지 않음) —
 *  그 워크플로가 도는 시험이면 못봄에 적는다. 로컬모름: 이 PC에서 돌았는데 읽기 기록이 없거나 빠진 시험(12-07 GA3) — 같이 못봄에 적는다.
 *  파일읽기(rel): 워크플로 밖 기준 파일(conditional-qa 등록부)을 읽는다 — 흐름글읽기와 같은 곳(올릴 커밋)에서 읽게 넘긴다(12-07 GA1).
 *  직접읽음 · 커밋파일(Set): 둘 다 주면, 시험이 실제로 연(read · open) 파일 가운데 올릴 커밋에 아예 없는 것(작업본에서 git add만 하고 이번 push에서
 *  빠뜨린 파일)을 커밋없음 걸림으로 낸다 — 희소 예외 줄이 있어도 CI에는 없다(12-07 GA1). 이미 희소 제외로 걸린 파일은 겹쳐 내지 않는다.
 *  오래됨: push가 거절돼 다시 쌓는 사이 시험 · 의존 파일이 바뀌어 읽기 기록을 버린 시험(12-07 GA2) — 그 워크플로가 도는 시험이면 못봄에 적고,
 *  결과의 오래됨에 남긴다(부르는 쪽이 새 커밋에서 다시 돌릴 수 있게). */
function 희소판정({ root, 읽음 = {}, 인자 = {}, 직접읽음 = null, 커밋파일 = null, 모름 = [], 로컬모름 = [], 오래됨 = [], 흐름글읽기, 파일읽기 = null }) {
  const 걸림 = [], 못봄 = [], 도는오래됨 = new Set();
  const 시험들 = [...new Set([...Object.keys(읽음), ...Object.keys(인자), ...Object.keys(직접읽음 || {})])];
  if (!시험들.length && !모름.length && !로컬모름.length && !오래됨.length && !커밋파일) return { 걸림, 못봄, 오래됨: [] };
  const 읽기함수 = 흐름글읽기 || 파일읽기;
  for (const 흐름 of 흐름들) {
    let yaml;
    try { yaml = 읽기함수(흐름.파일); } catch (e) {
      if (e && e.code === 'ENOENT') continue;
      못봄.push(`${흐름.이름}: 워크플로를 못 읽었다(${e && (e.code || e.message)})`);
      continue;
    }
    try {
      const 도나 = 흐름.시험(root, String(yaml), 파일읽기);
      // 올릴 커밋에서 지워진 시험 파일은 CI가 돌지 않는다 — 못봄 · 오래됨(재실행)에 넣지 않는다(12-07 4차 GA1)
      const 존재 = (t) => !커밋파일 || 커밋파일.has(t);
      const 못본 = 모름.filter((t) => 도나(t) && 존재(t));
      if (못본.length) 못봄.push(`${흐름.이름}: 일꾼 서버가 읽기 기록을 보내지 않아 시험 ${못본.length}개(${못본.slice(0, 2).join(', ')}${못본.length > 2 ? ' …' : ''})의 읽기를 못 봤다`);
      const 로컬못본 = 로컬모름.filter((t) => 도나(t) && 존재(t));
      if (로컬못본.length) 못봄.push(`${흐름.이름}: 이 PC에서 읽기 기록을 얻지 못해 시험 ${로컬못본.length}개(${로컬못본.slice(0, 2).join(', ')}${로컬못본.length > 2 ? ' …' : ''})의 읽기를 못 봤다`);
      const 낡은 = 오래됨.filter((t) => 도나(t) && 존재(t));
      if (낡은.length) {
        for (const t of 낡은) 도는오래됨.add(t);
        못봄.push(`${흐름.이름}: 다시 쌓은 커밋에서 시험·의존 파일이 바뀌어 시험 ${낡은.length}개(${낡은.slice(0, 2).join(', ')}${낡은.length > 2 ? ' …' : ''})의 읽기를 못 봤다`);
      }
      // 올릴 커밋에서 지웠는데 워크플로 · 등록부에는 경로가 직접 남은 시험 — 첫 판에 고른 시험이 아니어도 CI가 그 경로를 돌려 실패한다(12-07 6차 GA3)
      if (커밋파일 && 도나.직접 && 도나.직접.size) {
        const 빠진시험 = [...도나.직접].filter((t) => !커밋파일.has(t)).sort();
        for (const t of 빠진시험) 걸림.push({ 흐름: 흐름.이름, 흐름파일: 흐름.파일, 시험: t, 파일들: [t], 시험없음: true });
      }
      const 판 = 시험들.filter(도나).map((t) => [t, [...new Set([...(읽음[t] || []), ...(흐름.자식명령 ? 인자[t] || [] : [])])]]);
      if (!판.length) continue;
      const 내려옴 = CI에내려오나({ root, 흐름글: String(yaml), 파일들: 판.flatMap(([, 파일들]) => 파일들) });
      for (const [t, 파일들] of 판) {
        const 빠짐 = 파일들.filter((f) => 내려옴.get(f) === false).sort();
        if (빠짐.length) 걸림.push({ 흐름: 흐름.이름, 흐름파일: 흐름.파일, 시험: t, 파일들: 빠짐 });
        if (!커밋파일 || !직접읽음) continue;
        const 빠짐집합 = new Set(빠짐);
        const 없는파일들 = [...new Set(직접읽음[t] || [])].filter((f) => !커밋파일.has(f) && !빠짐집합.has(f)).sort();
        if (없는파일들.length) 걸림.push({ 흐름: 흐름.이름, 흐름파일: 흐름.파일, 시험: t, 파일들: 없는파일들, 커밋없음: true });
      }
    } catch (e) {
      못봄.push(`${흐름.이름}: ${e && e.message}`);
    }
  }
  return { 걸림, 못봄, 오래됨: [...도는오래됨].sort() };
}

/** 걸림 하나를 사람이 읽는 한 줄로 — 무엇을 어디에 더하거나 빼면 되는지까지. */
function 걸림글(x) {
  const 보기 = x.파일들.slice(0, 3).join(', ') + (x.파일들.length > 3 ? ` 외 ${x.파일들.length - 3}개` : '');
  if (x.시험없음) return `${x.시험}가 ${x.흐름} CI에 직접 적혀 있는데 올릴 커밋에서 지워졌다 — ${x.흐름파일}에서도 빼거나 시험 파일을 되살려라`;
  if (x.커밋없음) return `${x.시험}가 올릴 커밋에 없는 파일을 읽는다(${보기}) — 이 파일도 함께 올리거나 시험이 읽지 않게 하라`;
  return `${x.시험}가 ${x.흐름} CI의 희소 체크아웃이 받지 않는 파일을 읽는다(${보기}) — ${x.흐름파일}의 sparse-checkout 예외 줄에 더하거나 시험이 읽지 않게 하라`;
}

/** 시험 프로세스에 읽기 기록을 붙이는 환경 — CI가 쓰는 tools/ci읽기기록.cjs 그대로. 이미 붙은 NODE_OPTIONS 뒤에 더한다. */
function 기록환경(폴더, 앞 = process.env.NODE_OPTIONS) {
  const 기록기 = path.join(__dirname, '..', 'ci읽기기록.cjs').split(path.sep).join('/');
  return { SYNK_READ_TRACE_DIR: 폴더, NODE_OPTIONS: [앞, `--require "${기록기}"`].filter(Boolean).join(' ') };
}

module.exports = { 흐름들, CI에내려오나, 시험읽음, 희소판정, 걸림글, 기록환경, 기록읽기, 추적목록, 커밋추적목록, 커밋바뀐파일, 커밋파일읽기 };
