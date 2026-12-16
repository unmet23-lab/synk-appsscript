'use strict';
/* 서버못본시험 — 일꾼 서버(리눅스)가 통과시킨 시험 파일에서, 서버가 실제로는 보지 못한 시험만 이름으로 가려낸다 (2026-12-15).
 *
 * 왜 있나: 그전에는 시험이나 시험이 부르는 도구의 글에 process.platform · chrome · SYNK-talk 같은 낱말이 하나라도 있으면 그 파일을 이 PC에서
 *   통째로 다시 돌았다. 서버가 46초에 다 통과시킨 시험 14개 가운데 13개가 그렇게 남아 바쁜 PC에서 15분 한도를 넘겼는데, 서버가 정말 못 본 것은
 *   파일마다 이름 몇 개였다(현장노트 시험_화면확인 「서버가 못 본 시험만」).
 * 서버가 못 본 시험은 세 갈래로 센다.
 *   ① 건너뛴 시험 — 서버 TAP에 SKIP으로 남는다(건너뛴시험).
 *   ② 말없이 지나간 확인 — 통과로 끝나 TAP에 흔적이 없다(말없는시험). 시험 글을 구문 나무로 읽어 리눅스에서 안 도는 자리를 짚는다:
 *      `if (process.platform === 'win32') assert…`, `if (!크롬) return;` 뒤의 확인, 윈도우에서만 등록하는 시험, 윈도우에서만 늘어나는 목록을 도는
 *      확인, `assert.match(글, win ? /가/ : /나/)`처럼 기대가 갈리는 확인. 시험 폴더의 도우미 안에 있으면 그것을 부르는 시험에 매긴다.
 *      서버가 시험한 커밋 그대로 서버에서 셈한다 — acorn은 저장소 뿌리 package.json에 있어 서버 자리에 늘 깔린다.
 *      준비만 달리하는 자리(정션 · taskkill · chmod)는 뒤의 확인이 서버에서도 똑같이 돌므로 짚지 않는다.
 *   ③ 환경 낱말에 닿는 시험(바닥, 닿는시험 — 12-16 Fable 설계 검토 안 D) — ②는 짚을 꼴을 나열하는 구조라 모르는 꼴은 지나간다. 그래서 예전 규칙의
 *      낱말(환경무늬)이 자기 글이나 시험 쪽 도우미 글에 있는 파일에서는, 그 낱말이나 그 낱말에 닿은 이름을 글로 품은 시험을 흐름과 상관없이 모두
 *      이름으로 짚는다. 말없는시험은 ②와 ③을 합친다(한쪽이 전체면 전체, 아니면 이름의 합).
 * 이름으로 못 짚으면(이름이 실행 중에 정해짐 · 구문을 못 읽음 · 너무 많음) 파일 전체다.
 * 못 보는 것(한계 잣대): 환경무늬에 없는 낱말로만 갈리는 시험 가운데 ②가 모르는 꼴(os.EOL · path.sep · APPDATA처럼 ②만 덤으로 보는 낱말,
 *   글자를 이어 붙여 만든 이름), 시험이 부르는 도구 안의 윈도우 갈래(관련시험.js 이PC몫이 바꾼 코드의 가까운 시험으로 본다), 글에 낱말도 닿은
 *   이름도 없는 시험이 같은 파일의 다른 시험이 남긴 상태로만 윈도우에서 달리 도는 것. process.env.CI로 갈리는 자리는 서버와 워크트리가 똑같이
 *   CI=1이라 짚지 않는다.
 * 이름으로 도는 법: node --test --test-name-pattern=<무늬>. 묶음(describe) 안의 시험은 「묶음 이름 + 빈칸 + 시험 이름」으로 맞는다. 맞는 시험이
 *   없어도 종료 0에 「통과 1건」이 나오므로, 돈 뒤에 못나온무늬로 이름이 정말 나왔는지 본다(관련시험몰이.cjs).
 */
const fs = require('node:fs');
const path = require('node:path');

// 예전 규칙(tools/관련시험.js 환경시험)의 낱말 — ③ 바닥과 예전 규칙이 한 상수를 같이 쓴다(12-16 Fable 설계 검토 안 D).
const 환경무늬 = /SYNK-talk|SYNK_TALK|SYNK_REQUIRE_TALK|SYNK_CHROME|크롬|chrome|chromium|playwright|process[.]platform|\bplatform\s*\(\s*\)|win32|_git밖/i;

const 이름한도 = 60, 글한도 = 12000; // Windows 명령줄(32,767자)보다 넉넉히 작게 — 넘으면 파일 전체를 돈다
const 식문자 = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const 조각식 = (이름) => (typeof 이름 === 'string' ? 식문자(이름) : 이름.map((s) => 식문자(s)).join('.*'));
const 못쓸이름 = (이름) => 이름 === null || (Array.isArray(이름) ? !이름.some((s) => s.trim()) : !이름.trim()) ||
  /[\0-\x1f\x7f]/.test(Array.isArray(이름) ? 이름.join('') : 이름);

/** 묶음 이름들과 시험 이름(글 또는 `${}`로 나뉜 조각들) → --test-name-pattern 값. 이름으로 못 쓰면 null(파일 전체). */
function 이름무늬(길) {
  if (!길.length || 길.some(못쓸이름)) return null;
  return `/^${길.map(조각식).join(' ')}$/`;
}
const 무늬식 = (무늬) => new RegExp(무늬.slice(1, -1), '');

/** 무늬 모음 → { 무늬: [...] } 또는 { 전체: 까닭 }. 하나라도 이름으로 못 쓰거나 너무 많으면 파일 전체다. */
function 묶기(무늬들, 까닭) {
  const 모음 = [...new Set(무늬들)];
  if (모음.includes(null)) return { 전체: `${까닭}(이름으로 못 짚음)` };
  if (모음.length > 이름한도 || 모음.join('').length > 글한도) return { 전체: `${까닭}(시험 ${모음.length}개)` };
  return { 무늬: 모음.sort() };
}

// ── TAP ──────────────────────────────────────────────────────────────────────

const 탈출 = { b: '\b', f: '\f', t: '\t', n: '\n', r: '\r', v: '\v' };
const tap글 = (s) => s.replace(/\\([\\#bftnrv])/g, (_, c) => 탈출[c] || c);

/** TAP → 시험 나무의 마디들 [{ 이름, 부모, 묶음(describe)인가, 건너뜀, 깊이 }]. 자식 줄이 부모 결과보다 먼저 나온다. */
function tap마디(글) {
  const 마디들 = [], 자리 = [];
  let 마지막 = null;
  for (const 원줄 of String(글 ?? '').split('\n')) {
    const 줄 = 원줄.endsWith('\r') ? 원줄.slice(0, -1) : 원줄;
    const 머리 = /^( *)# Subtest: (.*)$/.exec(줄);
    if (머리 && 머리[1].length % 4 === 0) {
      const 깊이 = 머리[1].length / 4;
      자리.length = Math.min(자리.length, 깊이);
      자리[깊이] = { 이름: tap글(머리[2]), 부모: 깊이 ? 자리[깊이 - 1] || null : null, 깊이, 묶음: false, 건너뜀: false, 끝남: false };
      continue;
    }
    const 결과 = /^( *)(?:not )?ok \d+(?: - (.*))?$/.exec(줄);
    if (결과 && 결과[1].length % 4 === 0) {
      const 깊이 = 결과[1].length / 4, 글줄 = 결과[2] || '';
      const 지시 = / # (SKIP|TODO)(?: |$)/.exec(글줄);
      const 이름 = tap글(지시 ? 글줄.slice(0, 지시.index) : 글줄);
      const 칸 = 자리[깊이] && 자리[깊이].이름 === 이름 && !자리[깊이].끝남 ? 자리[깊이]
        : { 이름, 부모: 깊이 ? 자리[깊이 - 1] || null : null, 깊이, 묶음: false, 건너뜀: false };
      칸.끝남 = true;
      칸.건너뜀 = 지시?.[1] === 'SKIP';
      마디들.push(칸);
      마지막 = 칸;
      continue;
    }
    if (마지막 && /^ *type: 'suite'$/.test(줄)) 마지막.묶음 = true;
  }
  return 마디들;
}
/** 그 마디를 돌리려면 부를 이름길 — 묶음은 지나고 처음 만나는 시험에서 멈춘다(그 안의 t.test는 시험째로 돈다). */
function 이름길(마디) {
  const 줄기 = [];
  for (let n = 마디; n; n = n.부모) 줄기.unshift(n);
  const 첫시험 = 줄기.findIndex((n) => !n.묶음);
  return (첫시험 < 0 ? 줄기 : 줄기.slice(0, 첫시험 + 1)).map((n) => n.이름);
}

/** 서버 TAP에서 건너뛴 시험 → { 무늬 } · { 전체 } · 없으면 null. 요약의 건너뜀 수가 찾은 줄보다 많으면 파일 전체다. */
function 건너뛴시험(글) {
  const 건너뜀 = tap마디(글).filter((n) => n.건너뜀);
  const 셈 = /^# skipped (\d+)$/m.exec(String(글 ?? ''));
  if (셈 && Number(셈[1]) > 건너뜀.length) return { 전체: '서버에서 건너뜀(줄을 다 못 찾음)' };
  return 건너뜀.length ? 묶기(건너뜀.map((n) => 이름무늬(이름길(n))), '서버에서 건너뜀') : null;
}

/** 이름으로 돈 TAP에 나오지 않은 무늬들 — 작업본의 시험 글이 서버가 본 커밋과 다르면 이름이 없을 수 있다.
 *  이 PC에서도 건너뛴 시험은 나오지 않은 것으로 본다. 앞 시험이 윈도우에서만 켜는 준비에 기대 건너뛰는 시험은 이름만 돌면 또 건너뛰므로,
 *  파일 전체를 돌아야 정말로 본다(GPT 검수 GA1). 속 시험(t.test)이 하나라도 건너뛴 바깥 시험도 같다 — 서버에서 건너뛴 속 시험은 바깥 시험의
 *  이름으로 돌기 때문에, 바깥 시험이 통과했다고 그 속 시험을 본 것은 아니다(2차 카본 A1 · GPT GA2 · GA7). */
function 못나온무늬(무늬들, 글) {
  const 마디들 = tap마디(글), 건너뛴줄기 = new Set();
  for (const n of 마디들) if (n.건너뜀) for (let x = n; x; x = x.부모) 건너뛴줄기.add(x);
  const 이름들 = 마디들.filter((n) => !건너뛴줄기.has(n)).map((n) => { const 줄기 = []; for (let x = n; x; x = x.부모) 줄기.unshift(x.이름); return 줄기.join(' ').trim(); });
  return 무늬들.filter((무늬) => { const 식 = 무늬식(무늬); return !이름들.some((이름) => 식.test(이름)); });
}

/** 서버가 잰 그 파일의 시험 시간(초) — 없으면 null. */
function tap초(글) {
  const m = /^# duration_ms (\d+(?:\.\d+)?)$/m.exec(String(글 ?? ''));
  return m ? Number(m[1]) / 1000 : null;
}

// ── 말없이 지나간 확인 ────────────────────────────────────────────────────────

const 모름 = Symbol('모름');
// 서버와 이 PC가 다르게 갖춘 것들 — 이것으로 갈린 길은 어느 쪽이 돌았는지 글만으로는 모른다.
const 환경글 = /SYNK-talk|Program Files|\.exe$|^(?:powershell|pwsh|cmd|taskkill|icacls|reg|schtasks|wscript|cscript)$/i;
const 환경이름 = /^(?:SYNK_(?:REQUIRE_)?TALK\w*|SYNK_CHROME\w*|CHROME_PATH|APPDATA|LOCALAPPDATA|ProgramFiles.*|ProgramW6432|ProgramData|SystemRoot|windir|ComSpec|OneDrive\w*)$/i;
const 환경모듈 = /_git밖|playwright|puppeteer|크롬|chrome/i;
const 윈도우이름 = /^is_?win(?:dows|32)?$/i; // 다른 프로세스나 도우미가 알려 준 값 — 리눅스에서는 거짓이다
// 환경에 닿은 값을 받으면 결과도 환경에 닿는 함수들. 띄우기(spawnSync 따위)는 첫 인자가 윈도우 명령일 때만이다.
const 전달 = new Set(['existsSync', 'statSync', 'lstatSync', 'accessSync', 'readdirSync', 'readFileSync', 'realpathSync', 'join', 'resolve', 'dirname', 'normalize',
  'fileURLToPath', 'pathToFileURL', 'Boolean', 'String', 'existsAsync', 'access', 'stat']);
const 띄우기 = new Set(['spawnSync', 'execFileSync', 'execSync', 'spawn', 'execFile', 'exec']);
const 시험이름 = new Set(['test', 'it', 'describe', 'suite']);
const 묶음이름 = new Set(['describe', 'suite']);
const 함수인가 = (n) => /^(?:FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(n.type);
const 자식들 = (n) => {
  const 모음 = [];
  for (const k of Object.keys(n)) {
    const v = n[k];
    if (Array.isArray(v)) { for (const x of v) if (x && typeof x.type === 'string') 모음.push(x); } else if (v && typeof v.type === 'string') 모음.push(v);
  }
  return 모음;
};
const 열쇠글 = (n) => {
  if (!n.computed) return n.property?.name ?? null;
  const p = n.property;
  if (p?.type === 'Literal') return String(p.value);
  return p?.type === 'TemplateLiteral' && !p.expressions.length ? p.quasis[0].value.cooked ?? null : null;
};

/** 이름이 어디서 왔는지 푸는 범위 나무. 함수와 블록마다 하나씩 둔다. */
function 범위짓기(트리) {
  const 표 = new WeakMap();
  const 새범위 = (위, 함수) => ({ 위, 이름: new Map(), 함수: 함수 || !위 });
  // 열쇠길: 풀어 꺼낸 이름이 값의 어느 열쇠인가 — const { env: { APPDATA } } = process면 ['env', 'APPDATA']. 모르는 열쇠는 '?'다.
  // 객체의 나머지(const { ...남은 } = process)는 그 값과 같이 본다 — 남은.platform은 process.platform이다.
  const 묶인이름 = (무늬, 넣기, 열쇠길 = []) => {
    if (!무늬) return;
    if (무늬.type === 'Identifier') 넣기(무늬.name, 열쇠길);
    else if (무늬.type === 'AssignmentPattern') 묶인이름(무늬.left, 넣기, 열쇠길);
    else if (무늬.type === 'RestElement') 묶인이름(무늬.argument, 넣기, [...열쇠길, '?']);
    else if (무늬.type === 'ArrayPattern') 무늬.elements.forEach((e) => 묶인이름(e, 넣기, [...열쇠길, '?']));
    else if (무늬.type === 'ObjectPattern') for (const p of 무늬.properties) p.type === 'RestElement' ? 묶인이름(p.argument, 넣기, 열쇠길) : 묶인이름(p.value, 넣기, [...열쇠길, p.computed ? '?' : p.key.name ?? String(p.key.value)]);
  };
  const 대입들 = [];
  const 돌기 = (n, 범위) => {
    if (n.type === 'ImportDeclaration') {
      for (const s of n.specifiers) 범위.이름.set(s.local.name, { 종류: 'import', 곳: String(n.source.value), 열쇠: s.imported ? s.imported.name ?? s.imported.value : s.type === 'ImportDefaultSpecifier' ? 'default' : '*', 범위 });
      return;
    }
    if (n.type === 'VariableDeclaration') {
      let 둘곳 = 범위;
      if (n.kind === 'var') while (!둘곳.함수) 둘곳 = 둘곳.위;
      for (const d of n.declarations) 묶인이름(d.id, (이름, 열쇠길) => 둘곳.이름.set(이름, { 종류: n.kind, 값: d.init, 열쇠: d.id.type === 'Identifier' ? null : 열쇠길.at(-1) ?? '?', 열쇠길, 범위, 대입: [] }));
    } else if (n.type === 'FunctionDeclaration' && n.id) 범위.이름.set(n.id.name, { 종류: '함수', 값: n, 열쇠: null, 범위 });
    else if (n.type === 'ClassDeclaration' && n.id) 범위.이름.set(n.id.name, { 종류: '클래스', 값: n, 열쇠: null, 범위 });
    else if (n.type === 'AssignmentExpression' && n.left.type === 'Identifier') 대입들.push([n, 범위]);
    let 안 = 범위;
    if (함수인가(n)) {
      안 = 새범위(범위, true);
      for (const p of n.params) 묶인이름(p, (이름) => 안.이름.set(이름, { 종류: '인자', 값: null, 열쇠: null, 범위: 안 }));
    } else if (/^(?:BlockStatement|ForStatement|ForOfStatement|ForInStatement|SwitchStatement|CatchClause|StaticBlock)$/.test(n.type)) {
      안 = 새범위(범위, false);
      if (n.type === 'CatchClause' && n.param) 묶인이름(n.param, (이름) => 안.이름.set(이름, { 종류: '인자', 값: null, 열쇠: null, 범위: 안 }));
    }
    표.set(n, 안);
    for (const c of 자식들(n)) 돌기(c, 안);
  };
  const 뿌리 = 새범위(null, true);
  돌기(트리, 뿌리);
  const 찾기 = (이름, 범위) => { for (let s = 범위; s; s = s.위) if (s.이름.has(이름)) return s.이름.get(이름); return null; };
  for (const [n, 범위] of 대입들) 찾기(n.left.name, 범위)?.대입?.push(n.right);
  return { 표, 뿌리, 찾기 };
}

/** 시험 글(또는 시험 도우미 글) 하나에서 리눅스라면 말없이 안 도는 확인을 찾는다.
 *  도우미자리(곳): 이 글이 부르는 시험 쪽 모듈에 그런 자리가 있나(말없는시험이 준다).
 *  → { 전체: 까닭|null, 무늬: [이름 무늬 | null(이름으로 못 짚음)…], 함수자리: 시험 밖 함수에 자리가 있나 } */
function 말없는자리(글, rel, { 도우미자리 = () => false, 트리: 받은트리 = null } = {}) {
  const 트리 = 받은트리 || require('./cortex-syntax.cjs').checkSyntax(rel, 글); // 말없는시험이 ③과 같이 쓰려고 먼저 읽어 줄 수 있다
  const { 표, 찾기 } = 범위짓기(트리);
  const 안범위 = (n, 범위) => 표.get(n) || 범위;

  // 모듈 이름 — import의 곳이나 require('…')의 글. 없으면 null.
  const 모듈곳 = (n, 범위, 깊이 = 0) => {
    if (!n || 깊이 > 8) return null;
    if (n.type === 'AwaitExpression') return 모듈곳(n.argument, 범위, 깊이 + 1);
    if (n.type === 'ImportExpression') return n.source.type === 'Literal' ? String(n.source.value) : null;
    if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === 'require' && n.arguments[0]?.type === 'Literal') return String(n.arguments[0].value);
    if (n.type === 'MemberExpression') return 모듈곳(n.object, 범위, 깊이 + 1);
    if (n.type === 'Identifier') {
      const d = 찾기(n.name, 범위);
      if (d?.종류 === 'import') return d.곳;
      // const만이 아니라 let · var도 — 처음 값이나 뒤의 대입 가운데 모듈을 가리키는 것이 있으면 그 모듈이다(GPT 2차 GA5 · GA8)
      if (!d || !/^(?:const|let|var)$/.test(d.종류)) return null;
      for (const x of [d.값, ...(d.대입 || [])]) { const 곳 = x ? 모듈곳(x, d.범위, 깊이 + 1) : null; if (곳) return 곳; }
      return null;
    }
    return null;
  };
  // 이 식이 가리키는 환경 물건 — 'process' · 'process.env' · 'os' · 'path'와, 그 값이 늘 그것인가(확실: 다시 대입하지 않는 이름). 아니면 null.
  // 이름에 담거나(const · let · var) 풀어 꺼내거나(const { env } = process) require('node:os') · globalThis.process로 써도 따라간다(GPT 2차 GA4 · GA6).
  const 모듈물건 = (곳) => { const m = /^(?:node:)?(process|os|path)$/.exec(곳 || ''); return m ? m[1] : null; };
  const 열쇠로 = (위, 열쇠) => (위?.곳 === 'process' && 열쇠 === 'env' ? { 곳: 'process.env', 확실: 위.확실 } : null);
  const 근원 = (n, 범위, 깊이 = 0) => {
    if (!n || 깊이 > 12) return null;
    if (n.type === 'ChainExpression' || n.type === 'ParenthesizedExpression') return 근원(n.expression, 범위, 깊이 + 1);
    if (n.type === 'Identifier') {
      const d = 찾기(n.name, 범위);
      if (!d) return n.name === 'process' ? { 곳: 'process', 확실: true } : null;
      if (d.종류 === 'import') {
        const 물건 = 모듈물건(d.곳);
        if (!물건) return null;
        return d.열쇠 === 'default' || d.열쇠 === '*' ? { 곳: 물건, 확실: true } : 열쇠로({ 곳: 물건, 확실: true }, d.열쇠);
      }
      if (!/^(?:const|let|var)$/.test(d.종류)) return null;
      const 값들 = [d.값, ...(d.대입 || [])].filter(Boolean);
      for (const x of 값들) {
        let 위 = 근원(x, d.범위, 깊이 + 1);
        for (const 열쇠 of d.열쇠길 || []) 위 = 열쇠로(위, 열쇠);
        if (위) return { 곳: 위.곳, 확실: 위.확실 && d.종류 === 'const' }; // let · var는 풀어 대입([os] = …)으로 바뀔 수 있어 값은 모른다
      }
      return null;
    }
    if (n.type === 'MemberExpression') {
      const 이름 = 열쇠글(n);
      if (이름 === 'process' && n.object.type === 'Identifier' && /^(?:globalThis|global)$/.test(n.object.name) && !찾기(n.object.name, 범위)) return { 곳: 'process', 확실: true };
      return 이름 === 'env' ? 열쇠로(근원(n.object, 범위, 깊이 + 1), 이름) : null;
    }
    const 물건 = 모듈물건(모듈곳(n, 범위)); // require('node:os') · await import('node:path')
    return 물건 ? { 곳: 물건, 확실: true } : null;
  };

  // ── 리눅스라면 무슨 값인가. [값 | 모름, 환경에 닿나]
  /** 모듈의 이름 하나가 환경 값인가 — process.platform · path.sep · path.delimiter · os.EOL. 아니면 null.
   *  process.platform처럼 점으로 꺼내든, { sep } = require('node:path') · import { EOL } from 'node:os'처럼 풀어 꺼내든 같다(카본 A2 · GPT GA6). */
  const 모듈값 = (곳, 이름) => {
    if (!곳 || !이름) return null;
    if (/^(?:node:)?process$/.test(곳) && 이름 === 'platform') return ['linux', true];
    if (/^(?:node:)?path$/.test(곳)) { if (이름 === 'sep') return ['/', true]; if (이름 === 'delimiter') return [':', true]; }
    if (/^(?:node:)?os$/.test(곳) && 이름 === 'EOL') return ['\n', true];
    return null;
  };
  const d열쇠근원 = (d) => { let 위 = 근원(d.값, d.범위); for (const 열쇠 of d.열쇠길.slice(0, -1)) 위 = 열쇠로(위, 열쇠); return 위; };
  const 세는중 = new Set();
  const 늘린 = new Set(); // 윈도우에서만 더하거나 바꾸는 이름의 선언(늘린찾기)
  const 값 = (n, 범위, 깊이 = 0) => {
    if (!n || 깊이 > 60) return [모름, false];
    const 다음 = (x, s = 범위) => 값(x, s, 깊이 + 1);
    // 글 속에 환경글이 있나 — 상수에 담아 둔 경로(const 크롬 = 'C:/Program Files/…')도 따라가 본다
    const 닿는글 = (x, s = 범위, d = 0) => {
      if (!x || d > 12 || 함수인가(x)) return false;
      if (x.type === 'Literal') return typeof x.value === 'string' && 환경글.test(x.value);
      if (x.type === 'TemplateElement') return 환경글.test(x.value.cooked || '');
      if (x.type === 'Identifier') { const 선언 = 찾기(x.name, s); return Boolean(선언 && 선언.종류 === 'const' && 선언.열쇠 === null && 선언.값) && 닿는글(선언.값, 선언.범위, d + 1); }
      return 자식들(x).some((y) => 닿는글(y, s, d + 1));
    };
    switch (n.type) {
      case 'Literal': return [n.regex ? 모름 : n.value, false];
      case 'TemplateLiteral': return n.expressions.length ? [모름, n.expressions.some((e) => 다음(e)[1])] : [n.quasis[0].value.cooked, false];
      case 'AwaitExpression': return 다음(n.argument);
      case 'ChainExpression': case 'ParenthesizedExpression': return 다음(n.expression);
      case 'SequenceExpression': return 다음(n.expressions.at(-1));
      case 'AssignmentExpression': return 다음(n.right);
      case 'SpreadElement': return [모름, 다음(n.argument)[1]];
      case 'ArrayExpression': return [모름, n.elements.some((e) => e && 다음(e)[1])];
      case 'ObjectExpression': return [모름, n.properties.some((p) => !함수인가(p.value || p) && 다음(p.value || p.argument)[1])];
      case 'Identifier': {
        if (n.name === 'undefined') return [undefined, false];
        const d = 찾기(n.name, 범위);
        if ((!d || d.종류 === '인자' || d.종류 === 'import') && 윈도우이름.test(n.name)) return [false, true];
        if (!d || d.종류 === '인자' || d.종류 === '함수' || d.종류 === '클래스') return [모름, false];
        if (늘린.has(d)) return [모름, true];
        if (d.종류 === 'import') return 모듈값(d.곳, d.열쇠) || (/^(?:node:)?os$/.test(d.곳) || !환경모듈.test(d.곳) ? [모름, false] : [모름, true]);
        if (세는중.has(d)) return [모름, false];
        세는중.add(d);
        try {
          // 풀어 꺼낸 이름 — const { platform } = process · let { sep } = require('node:path') · var { APPDATA } = process.env ·
          // const { env: { APPDATA } } = process. const이고 다시 대입하지 않으면 리눅스 값을 알고, 아니면 값은 모른다(GPT 2차 GA4 · GA6).
          if (d.열쇠길?.length && d.값) {
            let 위 = 근원(d.값, d.범위);
            for (const 열쇠 of d.열쇠길.slice(0, -1)) 위 = 열쇠로(위, 열쇠);
            if (위?.곳 === 'process.env') return [모름, 환경이름.test(d.열쇠)];
            const 정한 = 위 ? 모듈값(위.곳, d.열쇠) : null;
            if (정한) return [위.확실 && d.종류 === 'const' && !(d.대입 || []).length ? 정한[0] : 모름, true];
          }
          if (d.종류 === 'const' && d.값) {
            if (d.열쇠 === null) return 값(d.값, d.범위, 깊이 + 1);
            if (d.열쇠 && 윈도우이름.test(d.열쇠)) return [false, true];
            return [모름, 환경모듈.test(모듈곳(d.값, d.범위) || '') || 값(d.값, d.범위, 깊이 + 1)[1]];
          }
          return [모름, [d.값, ...(d.대입 || [])].some((x) => x && 값(x, d.범위, 깊이 + 1)[1])];
        } finally { 세는중.delete(d); }
      }
      case 'MemberExpression': {
        const 이름 = 열쇠글(n), o = n.object;
        // process.platform · process.env.APPDATA · path.sep · os.EOL — import process from 'node:process'(GPT GA6), 이름에 담은 것(const e = process.env),
        // require('node:os').EOL, globalThis.process도 같다(GPT 2차 GA4 · GA6). 다시 대입할 수 있는 이름이면 값은 모른다.
        const 위 = 근원(o, 범위);
        if (위?.곳 === 'process.env') {
          const 열쇠 = 이름 ?? (n.computed ? 다음(n.property)[0] : null);
          return [모름, typeof 열쇠 === 'string' && 환경이름.test(열쇠)];
        }
        const 정한 = 위 ? 모듈값(위.곳, 이름) : null;
        if (정한) return [위.확실 ? 정한[0] : 모름, true];
        if (이름 && 윈도우이름.test(이름)) return [false, true];
        return [모름, 다음(o)[1]];
      }
      case 'CallExpression': {
        // 부르는 이름 — 풀어 꺼내며 이름을 바꿨으면(const { platform: 판 } = os) 원래 열쇠, import { type as 종류 }면 원래 이름
        const c = n.callee, 부른 = c.type === 'Identifier' ? 찾기(c.name, 범위) : null;
        const 이름 = c.type === 'MemberExpression' ? 열쇠글(c) : c.type !== 'Identifier' ? null
          : 부른?.종류 === 'import' && 부른.열쇠 !== 'default' && 부른.열쇠 !== '*' ? 부른.열쇠 : 부른?.열쇠길?.length ? 부른.열쇠 : c.name;
        if (이름 === 'platform' || 이름 === 'type') {
          const 곳 = c.type === 'MemberExpression' ? 근원(c.object, 범위)?.곳
            : 부른?.종류 === 'import' ? 모듈물건(부른.곳)
            : 부른?.열쇠길?.length && 부른.값 ? d열쇠근원(부른)?.곳 : null;
          if (곳 === 'os') return [이름 === 'platform' ? 'linux' : 'Linux', true];
        }
        if (이름 === 'require' && n.arguments[0]?.type === 'Literal') return [모름, 환경모듈.test(String(n.arguments[0].value))];
        if (이름 === 'Boolean' && n.arguments.length === 1) { const [v, t] = 다음(n.arguments[0]); return [v === 모름 ? 모름 : Boolean(v), t]; }
        if (전달.has(이름)) return [모름, n.arguments.some((a) => 닿는글(a) || 다음(a)[1])];
        if (띄우기.has(이름)) return [모름, Boolean(n.arguments[0]) && 닿는글(n.arguments[0])];
        const d = c.type === 'Identifier' ? 찾기(c.name, 범위) : null;
        const 함수 = d && (d.종류 === '함수' ? d.값 : d.종류 === 'const' && d.값 && 함수인가(d.값) ? d.값 : null);
        if (함수) {
          if (세는중.has(함수)) return [모름, false];
          세는중.add(함수);
          try {
            const 속 = 안범위(함수, d.범위);
            if (함수.body.type === 'ObjectExpression') return [모름, false]; // 묶음을 돌려주는 무대 — 아래 ReturnStatement와 같다
            if (함수.body.type !== 'BlockStatement') return 함수.params.length ? [모름, 값(함수.body, 속, 깊이 + 1)[1]] : 값(함수.body, 속, 깊이 + 1);
            let 닿음 = false;
            const 봄 = (x, s) => { if (닿음 || (함수인가(x) && x !== 함수)) return; const 안 = 안범위(x, s); if (x.type === 'ReturnStatement' && x.argument && x.argument.type !== 'ObjectExpression' && 값(x.argument, 안, 깊이 + 1)[1]) 닿음 = true; else 자식들(x).forEach((y) => 봄(y, 안)); };
            봄(함수.body, 속);
            return [모름, 닿음];
          } finally { 세는중.delete(함수); }
        }
        if (d?.종류 === 'import') return [모름, 환경모듈.test(d.곳)];
        if (d && d.종류 === 'const') return [모름, 다음(c)[1]];
        return [모름, c.type === 'MemberExpression' && 다음(c.object)[1]];
      }
      case 'UnaryExpression': { const [v, t] = 다음(n.argument); return [n.operator === '!' && v !== 모름 ? !v : 모름, t]; }
      case 'BinaryExpression': {
        const [a, t] = 다음(n.left), [b, u] = 다음(n.right);
        const 맞댐 = a !== 모름 && b !== 모름 && /^[!=]==?$/.test(n.operator);
        return [맞댐 ? (n.operator[0] === '=') === (a === b) : 모름, t || u];
      }
      case 'LogicalExpression': {
        const [a, t] = 다음(n.left), [b, u] = 다음(n.right);
        if (n.operator === '??') return a !== 모름 ? (a ?? null) !== null ? [a, t] : [b, t || u] : [모름, t || u];
        const 멈춤 = n.operator === '||';
        if (a !== 모름) return Boolean(a) === 멈춤 ? [a, t] : [b, t || u];
        return b !== 모름 && Boolean(b) === 멈춤 ? [멈춤, t || u] : [모름, t || u]; // x && false · x || true
      }
      case 'ConditionalExpression': {
        const [v, t] = 다음(n.test);
        if (v !== 모름) { const [w, u] = 다음(v ? n.consequent : n.alternate); return [w, t || u]; }
        return [모름, t || 다음(n.consequent)[1] || 다음(n.alternate)[1]];
      }
      default: return [모름, false];
    }
  };

  /** `if (win) 경로들.push('C:/…')`처럼 서버가 안 탄 쪽에서만 더하거나 바꾸는 이름을 표시한다 — 그 목록을 도는 확인은 서버에서 그만큼 덜 본다. */
  const 늘린찾기 = (n, 범위) => {
    const 안 = 안범위(n, 범위);
    const 조건 = n.type === 'IfStatement' || n.type === 'ConditionalExpression' ? n.test : n.type === 'LogicalExpression' && n.operator !== '??' ? n.left : null;
    const [v, 닿음] = 조건 ? 값(조건, 안) : [모름, false];
    if (닿음 && v !== 모름) {
      const 안탄 = n.type !== 'LogicalExpression' ? (v ? n.alternate : n.consequent) : Boolean(v) === (n.operator === '||') ? n.right : null;
      const 모으기 = (x, s) => {
        const 속 = 안범위(x, s);
        const 이름 = x.type === 'AssignmentExpression' ? x.left : x.type === 'CallExpression' && x.callee.type === 'MemberExpression' && /^(?:push|unshift|add)$/.test(열쇠글(x.callee) || '') ? x.callee.object : null;
        if (이름?.type === 'Identifier') { const d = 찾기(이름.name, 속); if (d) 늘린.add(d); }
        자식들(x).forEach((y) => 모으기(y, 속));
      };
      if (안탄) 모으기(안탄, 안);
    }
    자식들(n).forEach((x) => 늘린찾기(x, 안));
  };
  늘린찾기(트리, null);

  // ── 시험 등록과 확인
  /** 부르는 것이 시험 등록인가 → { 묶음, 조용한별명 } · 아니면 null. t.test(…)는 바깥 시험의 일부라 등록으로 세지 않는다. */
  const 등록 = (n, 범위, 깊이 = 0) => {
    if (n.type !== 'CallExpression') return null;
    const 뿌리 = (c, s, d) => {
      if (!c || d > 8) return null;
      // require('node:test')('이름', …) · require('node:test').describe(…)처럼 불러온 자리에서 바로 부른다(GPT GA7)
      if (c.type === 'CallExpression' && c.callee.type === 'Identifier' && c.callee.name === 'require' && !찾기('require', s) &&
        c.arguments[0]?.type === 'Literal' && /^(?:node:)?test$/.test(String(c.arguments[0].value))) return { 묶음: false };
      if (c.type === 'MemberExpression') { const 이름 = 열쇠글(c); const r = 뿌리(c.object, s, d + 1); if (!r) return null; return 시험이름.has(이름) ? { 묶음: 묶음이름.has(이름) } : /^(?:skip|only|todo)$/.test(이름) ? r : null; }
      if (c.type === 'ConditionalExpression') { // const 윈도우시험 = win ? test : test.skip
        const 쪽 = [c.consequent, c.alternate].map((x) => 뿌리(x, s, d + 1));
        const 하나 = 쪽.find(Boolean);
        if (!하나) return null;
        return { ...하나, ...(쪽.every(Boolean) ? {} : 값(c.test, s)[1] ? { 조용한별명: true } : {}) };
      }
      if (c.type !== 'Identifier') return null;
      const decl = 찾기(c.name, s);
      if (!decl) return 시험이름.has(c.name) ? { 묶음: 묶음이름.has(c.name) } : null;
      const 곳 = decl.종류 === 'import' ? decl.곳 : 모듈곳(decl.값, decl.범위);
      if (곳 && /^(?:node:)?test$/.test(곳)) { const 이름 = decl.열쇠 && decl.열쇠 !== 'default' && decl.열쇠 !== '*' ? decl.열쇠 : c.name; return { 묶음: 묶음이름.has(이름) }; }
      return /^(?:const|let|var)$/.test(decl.종류) && decl.값 ? 뿌리(decl.값, decl.범위, d + 1) : null;
    };
    return 뿌리(n.callee, 범위, 깊이);
  };
  const 등록이름 = (n) => {
    const a = n.arguments[0];
    if (a?.type === 'Literal' && typeof a.value === 'string') return a.value;
    if (a?.type === 'TemplateLiteral') return a.expressions.length ? a.quasis.map((q) => q.value.cooked ?? '') : a.quasis[0].value.cooked;
    if (a?.type === 'BinaryExpression' && a.operator === '+') { // '앞글 ' + 값
      const 조각 = []; const 봄 = (x) => { if (x.type === 'BinaryExpression' && x.operator === '+') { 봄(x.left); 봄(x.right); } else 조각.push(x.type === 'Literal' ? String(x.value) : null); };
      봄(a);
      return 조각.reduce((모음, s) => { if (s === null) 모음.push(''); else 모음[모음.length - 1] += s; return 모음; }, ['']);
    }
    return null;
  };
  const 확인모듈 = (곳) => Boolean(곳) && /^(?:node:)?assert(?:\/strict)?$/.test(곳);
  const 확인기억 = new Map();
  const 뿌리선언 = (c, 범위) => { let 뿌리 = c; while (뿌리.type === 'MemberExpression') 뿌리 = 뿌리.object; return [뿌리, 뿌리.type === 'Identifier' ? 찾기(뿌리.name, 범위) : null]; };
  /** assert.…(…) · t.assert.…(…) · expect(…) 부르기인가. */
  const 확인부르기 = (n, 범위) => {
    const [뿌리, d] = 뿌리선언(n.callee, 범위);
    if (뿌리.type === 'Identifier' && /^(?:assert|expect)$/.test(뿌리.name)) return true;
    for (let x = n.callee; x.type === 'MemberExpression'; x = x.object) if (열쇠글(x) === 'assert') return true;
    return 확인모듈(d ? (d.종류 === 'import' ? d.곳 : 모듈곳(뿌리, 범위)) : null);
  };
  /** 이 조각에 확인이 있나 — assert · expect 부르기, 시험 등록, 그런 것이 든 이 글의 함수나 시험 도우미 부르기. 던짐: throw도 확인으로 본다. */
  // catch가 받아 넘기는 try — catch에 확인도 throw도 없고, try 몸이 return · break · continue로 빠져나가지 않는다. 그러면 throw가 나든 안 나든
  // try 뒤로 똑같이 이어지므로 그 몸의 throw는 확인이 아니다(world 브라우저 시험의 playwright 찾기). 몸이 빠져나가면 throw한 쪽만 try 뒤의 확인에
  // 닿을 수 있어 예전처럼 throw를 확인으로 센다(GPT 3차 GA2 — try { if (win) throw …; return; } catch {} assert.ok(설정.ok)).
  const 빠짐있나 = (n) => Boolean(n) && !함수인가(n) && (/^(?:Return|Break|Continue)Statement$/.test(n.type) || 자식들(n).some(빠짐있나));
  const 삼키는try = (n, 범위) => n.type === 'TryStatement' && Boolean(n.handler) && !빠짐있나(n.block) && !확인있나(n.handler, 범위, true);
  const 확인있나 = (n, 범위, 던짐) => {
    const 열쇠 = 던짐 ? 1 : 0, 앞 = 확인기억.get(n);
    if (앞 && 앞[열쇠] !== undefined) return 앞[열쇠];
    const 칸 = 앞 || [undefined, undefined];
    칸[열쇠] = false; // 서로 부르는 함수
    확인기억.set(n, 칸);
    let r = false;
    const 안 = 안범위(n, 범위);
    if (n.type === 'ThrowStatement') r = 던짐;
    // catch가 다시 던지거나 확인하지 않으면 try 안의 throw는 삼켜진다 — 그 throw는 확인이 아니다. 확인 부르기는 그대로 센다
    if (n.type === 'TryStatement' && n.handler) {
      const 삼킴 = 삼키는try(n, 안);
      r = 확인있나(n.handler, 안, 던짐) || 확인있나(n.block, 안, 던짐 && !삼킴) || Boolean(n.finalizer && 확인있나(n.finalizer, 안, 던짐));
      칸[열쇠] = r;
      return r;
    }
    if (!r && n.type === 'CallExpression') {
      const c = n.callee;
      const [뿌리, d] = 뿌리선언(c, 안);
      const 곳 = d ? (d.종류 === 'import' ? d.곳 : 모듈곳(뿌리, 안)) : null;
      if (확인부르기(n, 안)) r = true;
      else if (등록(n, 안) || (c.type === 'MemberExpression' && 열쇠글(c) === 'test' && c.object.type === 'Identifier')) r = true;
      else if (곳 && /^\.\.?\//.test(곳) && 시험쪽(path.posix.join(path.posix.dirname(rel), 곳))) r = true;
      else if (d && (d.종류 === '함수' || (d.종류 === 'const' && d.값))) r = 확인있나(d.값, d.범위, 던짐);
    }
    if (!r) for (const x of 자식들(n)) if (확인있나(x, 안, 던짐)) { r = true; break; }
    칸[열쇠] = r;
    return r;
  };
  /** 확인에 바로 넣은 값이 환경에 따라 갈리나 — `assert.match(글, win ? /가/ : /나/)`는 서버가 윈도우 쪽 기대를 보지 못한 것이다.
   *  부르기 안쪽(spawnSync(python, …))은 준비라 보지 않는다. */
  const 기대갈림 = (n, 범위, 깊이 = 0) => {
    if (!n || 깊이 > 8 || 함수인가(n)) return false;
    // 리눅스 값이 정해진 환경 값을 그대로 기대에 넣었다 — const win = process.platform === 'win32' · path.sep(GPT GA10)
    const [정한값, 환경값] = 값(n, 범위);
    if (환경값 && 정한값 !== 모름) return true;
    if (n.type === 'ConditionalExpression') return 값(n.test, 범위)[1];
    if (n.type === 'LogicalExpression') { const [v, 닿음] = 값(n.left, 범위); return (닿음 && v !== 모름) || 기대갈림(n.right, 범위, 깊이 + 1); } // !win || 확인
    if (n.type === 'Identifier') { const d = 찾기(n.name, 범위); return 늘린.has(d) || Boolean(d && d.종류 === 'const' && d.열쇠 === null && d.값 && /^(?:Conditional|Logical)Expression$/.test(d.값.type)) && 기대갈림(d.값, d.범위, 깊이 + 1); }
    return /^(?:ArrayExpression|ObjectExpression|Property|SpreadElement|TemplateLiteral|UnaryExpression|BinaryExpression)$/.test(n.type) && 자식들(n).some((x) => 기대갈림(x, 범위, 깊이 + 1));
  };
  const 드러남 = (n) => { // t.skip(…)으로 멈추면 서버 TAP에 남는다
    if (!n) return false;
    if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && 열쇠글(n.callee) === 'skip') return true;
    return !함수인가(n) && 자식들(n).some(드러남);
  };
  const 나감 = (n) => Boolean(n) && (/^(?:Return|Continue|Break|Throw)Statement$/.test(n.type) || (n.type === 'BlockStatement' && n.body.some(나감)) ||
    (n.type === 'IfStatement' && 나감(n.consequent) && 나감(n.alternate)));

  // ── 훑기
  const 무늬들 = [], 자리함수 = new Set(), 쓰임 = [], 밖함수 = []; // 쓰임: [길, 시험 마디, 범위] · 밖함수: 묶음 밖 맨 위 함수 [마디, 범위]
  let 전체 = null;
  const 짚기 = (조각들, 범위, 곁) => {
    // 시험 안이면 그 시험, 시험 밖이면 조각 속에 등록된 시험들. 그도 아니면 그 함수를 부르는 시험들(뒤에서 잇는다)이나 파일 전체다.
    if (곁.시험) { 무늬들.push(이름무늬(곁.길)); return; }
    let 남은확인 = false;
    const 봄 = (n, s, 삼킴 = Boolean(곁.삼킴)) => {
      const 안 = 안범위(n, s), 등 = 등록(n, 안);
      if (등) { 무늬들.push(이름무늬([...곁.길, 등록이름(n)])); return; }
      // 확인을 부르거나 바로 던지는 것 — 도우미 안의 if (process.env.APPDATA) throw …도 그 도우미를 부르는 시험이 본다(GPT 2차 GA3).
      // catch가 받아 넘기는 try 안의 throw는 확인이 아니다
      if ((n.type === 'CallExpression' && 확인있나(n, 안, false)) || (n.type === 'ThrowStatement' && !삼킴)) 남은확인 = true;
      if (삼키는try(n, 안)) {
        봄(n.block, 안, true); 봄(n.handler, 안, 삼킴); if (n.finalizer) 봄(n.finalizer, 안, 삼킴);
        return;
      }
      자식들(n).forEach((x) => 봄(x, 안, 삼킴));
    };
    for (const n of 조각들) if (n) 봄(n, 범위);
    if (!남은확인) return;
    if (곁.함수) 자리함수.add(곁.함수); else 전체 ??= `${rel}의 맨 위 확인이 리눅스에서 안 돈다`;
  };
  /** 갈림 하나 — 리눅스에서 안 도는(또는 어느 쪽이 돌았는지 모르는) 조각에 확인이 있으면 짚는다. 뒤: 갈림 다음 문장들. 뒤를 더 볼지 돌려준다. */
  const 갈림 = (조건, 참, 거짓, 뒤, 범위, 곁) => {
    const [v, 닿음] = 값(조건, 범위);
    if (!닿음) return true;
    const 던짐 = !곁.삼킴; // catch가 받아 넘기는 try 안이면 throw는 확인이 아니다
    if (v !== 모름) {
      const 탄 = v ? 참 : 거짓, 안탄 = v ? 거짓 : 참;
      if (안탄 && 확인있나(안탄, 범위, 던짐)) 짚기([안탄], 범위, 곁);
      if (!나감(탄)) return true;
      // 리눅스는 여기서 나가므로 뒤의 throw도 서버가 못 본 확인이다(GPT GA9 — `if (platform !== 'win32') return; if (!설정.ok) throw …`)
      if (!드러남(탄) && 뒤.some((n) => 확인있나(n, 범위, 던짐))) 짚기(뒤, 범위, 곁);
      return false; // 뒤는 리눅스에서 안 돈다 — t.skip으로 나갔으면 TAP의 SKIP이 그 시험을 짚는다
    }
    if (드러남(참) || 드러남(거짓)) return true;
    // 그 안에서 바로 던지는 것도 확인이다 — if (!설정.ok) { if (process.env.APPDATA) throw … }는 APPDATA가 없는 서버에서 지나간다(GPT 2차 GA3)
    const 볼것 = [참, 거짓].filter((n) => n && 확인있나(n, 범위, 던짐));
    // 그 갈래가 나가면(return, 또는 catch가 받아 넘기는 throw) 뒤의 확인은 서버가 못 봤을 수 있다
    const 나가며 = (x) => Boolean(x) && 나감(x) && (!던지나(x) || !던짐);
    if (나가며(참) || 나가며(거짓)) 볼것.push(...뒤.filter((n) => 확인있나(n, 범위, 던짐)));
    if (볼것.length) 짚기(볼것, 범위, 곁);
    return true;
  };
  const 던지나 = (n) => n.type === 'ThrowStatement' || (n.type === 'BlockStatement' && n.body.some(던지나));
  const 문장들 = (목록, 범위, 곁) => {
    for (const [i, n] of 목록.entries()) {
      if (n.type === 'IfStatement') {
        const 더 = 갈림(n.test, n.consequent, n.alternate, 목록.slice(i + 1), 범위, 곁);
        훑기(n.test, 범위, 곁); 훑기(n.consequent, 범위, 곁); if (n.alternate) 훑기(n.alternate, 범위, 곁);
        if (!더) return;
      } else 훑기(n, 범위, 곁);
    }
  };
  const 훑기 = (n, 범위, 곁) => {
    const 안 = 안범위(n, 범위);
    if (곁.삼킴 && 함수인가(n)) 곁 = { ...곁, 삼킴: false };
    const 던짐 = !곁.삼킴;
    if (n.type === 'Program' || n.type === 'BlockStatement') { 문장들(n.body, 안, 곁); return; }
    // catch가 다시 던지거나 확인하지 않는 try — 그 몸의 throw는 확인이 아니다(playwright를 못 찾으면 다른 길로 가는 try 따위)
    if (삼키는try(n, 안)) {
      훑기(n.block, 안, { ...곁, 삼킴: true }); 훑기(n.handler, 안, 곁); if (n.finalizer) 훑기(n.finalizer, 안, 곁);
      return;
    }
    if (n.type === 'SwitchStatement' && 값(n.discriminant, 안)[1]) {
      const 갈래 = n.cases.filter((c) => c.consequent.some((x) => 확인있나(x, 안, 던짐)));
      if (갈래.length) 짚기(갈래, 안, 곁);
    }
    if (n.type === 'SwitchCase') { 문장들(n.consequent, 안, 곁); return; }
    if (n.type === 'IfStatement') { 갈림(n.test, n.consequent, n.alternate, [], 안, 곁); }
    else if (n.type === 'ConditionalExpression') 갈림(n.test, n.consequent, n.alternate, [], 안, 곁);
    else if (n.type === 'LogicalExpression' && n.operator !== '??') {
      const [v, 닿음] = 값(n.left, 안);
      if (닿음 && (v === 모름 || Boolean(v) === (n.operator === '||')) && 확인있나(n.right, 안, 던짐)) 짚기([n.right], 안, 곁);
    } else if ((n.type === 'ForOfStatement' || n.type === 'ForInStatement') && 값(n.right, 안)[1] && 확인있나(n.body, 안, 던짐)) 짚기([n.body], 안, 곁);
    // 환경에 따라 도는 횟수가 갈리는 고리 — 그 안의 확인과 throw는 서버가 덜 본다
    else if (/^(?:While|DoWhile|For)Statement$/.test(n.type) && n.test && 값(n.test, 안)[1] && 확인있나(n.body, 안, 던짐)) 짚기([n.body], 안, 곁);
    else if (n.type === 'CallExpression') {
      const c = n.callee;
      if (c.type === 'MemberExpression' && /^(?:forEach|map|flatMap|every|some|filter|find|reduce)$/.test(열쇠글(c) || '') && 값(c.object, 안)[1] && n.arguments[0] && 확인있나(n.arguments[0], 안, 던짐)) 짚기([n.arguments[0]], 안, 곁);
      if (확인부르기(n, 안) && n.arguments.some((a) => 기대갈림(a, 안))) 짚기([n], 안, 곁);
      const 등 = 곁.시험 ? null : 등록(n, 안);
      if (등) {
        const 길 = [...곁.길, 등록이름(n)];
        if (등.조용한별명) 무늬들.push(이름무늬(길));
        if (!등.묶음) 쓰임.push([길, n, 안]);
        for (const a of n.arguments) 훑기(a, 안, { ...곁, 길, 시험: !등.묶음 });
        return;
      }
    }
    if (!곁.시험 && 함수인가(n) && !곁.함수이름) { // 시험 밖 함수 — 자리는 그 함수를 부르는 시험에 매긴다
      if (!곁.함수 && !곁.길.length) 밖함수.push([n, 범위]);
      자식들(n).forEach((x) => 훑기(x, 안, { ...곁, 함수: 곁.함수 || n }));
      return;
    }
    자식들(n).forEach((x) => 훑기(x, 안, 곁));
  };
  훑기(트리, null, { 길: [], 시험: false, 함수: null });

  /** 상대 경로로 부른 시험 도우미 모듈 이름 — `도우미.확인()`의 도우미나 그 자리의 require('./도우미'). 아니면 null. */
  const 도우미곳 = (n, 범위) => {
    if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === 'require' && n.arguments[0]?.type === 'Literal') {
      const 곳 = String(n.arguments[0].value);
      return /^\.\.?\//.test(곳) ? 곳 : null;
    }
    if (n.type === 'AwaitExpression' || n.type === 'ImportExpression') { const 곳 = 모듈곳(n, 범위); return 곳 && /^\.\.?\//.test(곳) ? 곳 : null; }
    if (n.type !== 'Identifier') return null;
    const 곳 = 모듈곳(n, 범위); // import · const · let · var(GPT 2차 GA5 · GA8)
    return 곳 && /^\.\.?\//.test(곳) ? 곳 : null;
  };
  // 묶음 밖 맨 위 함수가 자리를 품은 다른 시험 도우미를 부르면 그 함수도 자리 함수다 — 도우미가 도우미를 부르는 길을 끝까지 잇는다(GPT GA8)
  const 도우미기억 = new Map();
  const 도우미에닿나 = (n, 범위) => {
    if (도우미기억.has(n)) return 도우미기억.get(n);
    도우미기억.set(n, false);
    const 안 = 안범위(n, 범위), 곳 = 도우미곳(n, 안);
    let r = Boolean(곳) && 도우미자리(곳);
    if (!r) for (const x of 자식들(n)) if (도우미에닿나(x, 안)) { r = true; break; }
    도우미기억.set(n, r);
    return r;
  };
  for (const [f, s] of 밖함수) if (!자리함수.has(f) && 도우미에닿나(f, s)) 자리함수.add(f);

  // ── 시험 밖 함수의 자리 → 그 함수(나 자리가 든 시험 도우미)에 닿는 시험
  const 닿는기억 = new Map();
  const 자리에닿나 = (n, 범위) => {
    if (닿는기억.has(n)) return 닿는기억.get(n);
    닿는기억.set(n, false);
    let r = 자리함수.has(n);
    const 안 = 안범위(n, 범위);
    if (!r && n.type === 'CallExpression' && 도우미곳(n, 안)) r = 도우미자리(도우미곳(n, 안));
    if (!r && n.type === 'Identifier') {
      const d = 찾기(n.name, 안), 곳 = 도우미곳(n, 안);
      if (곳 && 도우미자리(곳)) r = true;
      else if (d && d.종류 !== '인자') r = [d.값, ...(d.대입 || [])].some((x) => x && 자리에닿나(x, d.범위));
    }
    if (!r) for (const x of 자식들(n)) if (자리에닿나(x, 안)) { r = true; break; }
    닿는기억.set(n, r);
    return r;
  };
  const 밖 = { 값: false };
  for (const [길, n, 범위] of 쓰임) if (n.arguments.some((a) => 자리에닿나(a, 범위))) 무늬들.push(이름무늬(길));
  // 시험에 매기지 못한 자리(맨 위에서 바로 부르거나 before 훅에서 부름)는 파일 전체다.
  if (!전체) {
    const 봄 = (x, s) => {
      if (밖.값) return;
      const 안 = 안범위(x, s);
      if (함수인가(x) || 등록(x, 안)?.묶음 === false) return;
      if (x.type === 'CallExpression' && 자리에닿나(x.callee, 안)) { 밖.값 = true; return; }
      if (x.type === 'CallExpression' && /^(?:before|after|beforeEach|afterEach)$/.test(x.callee.name || 열쇠글(x.callee) || '') && x.arguments.some((a) => 자리에닿나(a, 안))) { 밖.값 = true; return; }
      자식들(x).forEach((y) => 봄(y, 안));
    };
    if (자리함수.size) 봄(트리, null);
    if (밖.값) 전체 = `${rel}의 준비 함수에 리눅스에서 안 도는 확인이 있다`;
  }
  // 어느 시험에도 매기지 못한 자리 함수가 남으면 파일 전체다 — 알아보지 못한 꼴로 등록한 시험이나 묶음(describe) 안 준비에서만 부르는 자리는
  // 이름으로 짚을 수 없다(GPT GA7). 시험 도우미 글이면 그 도우미를 부르는 시험 쪽이 함수자리로 잇는다.
  if (!전체 && 자리함수.size) {
    const 닿은 = new Set();
    const 따라가기 = (n, 범위) => {
      if (!n || 닿은.has(n)) return;
      닿은.add(n);
      const 안 = 안범위(n, 범위);
      if (n.type === 'Identifier') { const d = 찾기(n.name, 안); if (d && d.종류 !== '인자') for (const x of [d.값, ...(d.대입 || [])]) if (x) 따라가기(x, d.범위); }
      for (const x of 자식들(n)) 따라가기(x, 안);
    };
    for (const [, n, 범위] of 쓰임) for (const a of n.arguments) 따라가기(a, 범위);
    if ([...자리함수].some((f) => !닿은.has(f))) 전체 = `${rel}에 어느 시험에도 매기지 못한 확인 함수가 있다`;
  }
  return { 전체, 무늬: 무늬들, 함수자리: 자리함수.size > 0 };
}

/** ③ 바닥 — 꼴을 가르지 않는 셈(12-16 Fable 설계 검토 안 D). 위 말없는자리는 짚을 꼴을 나열해서 모르는 꼴은 지나간다(검수 세 회차의 P1이
 *  모두 그런 꼴이었다). 그래서 예전 규칙의 낱말(환경무늬)이 자기 글이나 시험 쪽 도우미 글에 있는 시험 파일에서는 흐름(갈래 · 반환 · throw · try ·
 *  기대값 · 준비만 달리함)을 따지지 않고, 그 낱말이나 그 낱말에 닿은 이름을 글로 품은 시험을 모두 이름으로 짚는다.
 *  · 문장은 셋으로만 가른다 — 선언(import · const/let/var · function · class, 묶음 몸 안의 것도), 시험 등록(이름 꼴의 첫 인자와 함수 인자가 있는
 *    부르기, 묶음은 몸으로 내려간다), 그 밖(훅 · 맨 위의 if · 고리 · 부르기, 묶음을 부르는 쪽과 옵션). 시험의 글은 부르는 쪽 · 옵션 · 몸 전부다.
 *  · 닿은 이름: 글에 낱말이 있거나 환경 도우미로 가는 선언의 이름에서 시작해, 닿은 이름을 글로 품은 선언의 이름으로 번진다. 범위는 보지 않고 이름이
 *    같으면 닿은 것이다. 바뀔 수 있는 이름(let · var, 배열 · 객체 · new로 시작한 const)은 닿은 시험이나 선언이 품으면 닿은 이름이 된다 — 한 시험이
 *    윈도우에서만 바꾼 상태를 다른 시험이 확인하는 경우다.
 *  · 파일 전체: 그 밖 문장이 닿음, 어느 짚힌 시험에도 이어지지 않은 닿은 선언(부를 때 확인하거나 시험을 등록할 수 있다), 이름이 글이 아닌 시험,
 *    이름 한도 넘음(묶기). 구문을 못 읽거나 셈이 던지면 부르는 쪽(말없는시험)이 파일 전체로 본다.
 *  · 등록으로 잘못 본 부르기(process.on('exit', …) 따위)는 그 이름이 TAP에 안 나오므로 이 PC 몰이가 파일 전체로 다시 돈다(못나온무늬).
 *  환경곳(곳): 상대 경로 글 곳이 환경무늬를 품은 시험 쪽 도우미로 가나. → null | { 무늬: [...] } | { 전체: 까닭 } */
function 닿는시험(글, 트리, 환경곳) {
  const 정보기억 = new Map();
  // 조각 하나의 글에 낱말이 있나(환경 도우미로 가는 상대 경로 글 포함)와, 그 조각이 품은 이름들
  const 정보 = (n) => {
    let r = 정보기억.get(n);
    if (r) return r;
    r = { 환경: 환경무늬.test(글.slice(n.start, n.end)), 이름들: new Set() };
    const 돌기 = (x) => {
      if (x.type === 'Identifier') r.이름들.add(x.name);
      else if (!r.환경) {
        const 곳 = x.type === 'Literal' && typeof x.value === 'string' ? x.value
          : x.type === 'TemplateLiteral' && !x.expressions.length ? x.quasis[0].value.cooked : null;
        if (곳 && /^\.\.?\//.test(곳) && 환경곳(곳)) r.환경 = true;
      }
      for (const c of 자식들(x)) 돌기(c);
    };
    돌기(n);
    정보기억.set(n, r);
    return r;
  };
  const 이름모으기 = (무늬, 모음) => {
    if (!무늬) return;
    if (무늬.type === 'Identifier') 모음.push(무늬.name);
    else if (무늬.type === 'AssignmentPattern') 이름모으기(무늬.left, 모음);
    else if (무늬.type === 'RestElement') 이름모으기(무늬.argument, 모음);
    else if (무늬.type === 'ArrayPattern') for (const e of 무늬.elements) 이름모으기(e, 모음);
    else if (무늬.type === 'ObjectPattern') for (const p of 무늬.properties) 이름모으기(p.type === 'RestElement' ? p.argument : p.value, 모음);
  };
  // 시험 이름 — 글이면 글, 값이 낀 글틀이면 조각들, 그 밖(이어 붙인 글)이면 null(이름으로 못 짚음)
  const 이름글 = (a) => (a.type === 'Literal' ? a.value
    : a.type === 'TemplateLiteral' ? (a.expressions.length ? a.quasis.map((q) => q.value.cooked ?? '') : a.quasis[0].value.cooked ?? null) : null);
  const 등록인가 = (식) => {
    const c = 식?.type === 'AwaitExpression' ? 식.argument : 식;
    if (c?.type !== 'CallExpression') return null;
    const a = c.arguments[0], 몸 = c.arguments.find(함수인가);
    if (!몸 || !a || !((a.type === 'Literal' && typeof a.value === 'string') || a.type === 'TemplateLiteral' || (a.type === 'BinaryExpression' && a.operator === '+'))) return null;
    let 묶음 = false;
    for (let x = c.callee; x; x = x.type === 'MemberExpression' ? x.object : null) {
      const 이름 = x.type === 'MemberExpression' ? (x.computed ? null : x.property.name) : x.type === 'Identifier' ? x.name : null;
      if (/^(?:before|after|beforeEach|afterEach)$/.test(이름 || '')) return null; // 훅은 그 밖이다
      if (묶음이름.has(이름)) 묶음 = true;
    }
    return { c, a, 몸, 묶음, 이름: 이름글(a) };
  };
  const 선언들 = [], 시험들 = [], 기타 = [];
  const 문장 = (n, 길) => {
    if ((n.type === 'ExportNamedDeclaration' || n.type === 'ExportDefaultDeclaration') && n.declaration) return 문장(n.declaration, 길);
    if (n.type === 'ImportDeclaration') return void 선언들.push({ n, 이름: n.specifiers.map((s) => s.local.name), 가져옴: true });
    if (n.type === 'VariableDeclaration') {
      const 이름 = [];
      for (const d of n.declarations) 이름모으기(d.id, 이름);
      return void 선언들.push({ n, 이름, 바뀜: n.kind !== 'const' || n.declarations.some((d) => /^(?:Array|Object|New)Expression$/.test(d.init?.type || '')) });
    }
    if ((n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration') && n.id) return void 선언들.push({ n, 이름: [n.id.name] });
    const 등 = n.type === 'ExpressionStatement' ? 등록인가(n.expression) : null;
    if (등 && !등.묶음) return void 시험들.push({ n, 길: [...길, 등.이름] });
    if (등) {
      기타.push(등.c.callee, ...등.c.arguments.filter((x) => x !== 등.a && x !== 등.몸));
      if (등.몸.body.type === 'BlockStatement') for (const x of 등.몸.body.body) 문장(x, [...길, 등.이름]);
      else 기타.push(등.몸.body);
      return;
    }
    if (n.type !== 'EmptyStatement') 기타.push(n);
  };
  for (const n of 트리.body) 문장(n, []);
  const 닿은 = new Set(), 바뀔이름 = new Set(선언들.filter((d) => d.바뀜).flatMap((d) => d.이름));
  const 닿나 = (n) => {
    const { 환경, 이름들 } = 정보(n);
    if (환경) return true;
    for (const x of 이름들) if (닿은.has(x)) return true;
    return false;
  };
  for (let 더 = true; 더;) {
    더 = false;
    const 더하기 = (x) => { if (!닿은.has(x)) { 닿은.add(x); 더 = true; } };
    for (const d of 선언들) {
      if (!닿나(d.n)) continue;
      d.이름.forEach(더하기);
      if (!d.가져옴) for (const x of 정보(d.n).이름들) if (바뀔이름.has(x)) 더하기(x);
    }
    for (const t of 시험들) if (닿나(t.n)) for (const x of 정보(t.n).이름들) if (바뀔이름.has(x)) 더하기(x);
  }
  const 조각글 = (n) => 글.slice(n.start, Math.min(n.end, n.start + 60)).replace(/\s+/g, ' ');
  const 기타닿음 = 기타.find(닿나);
  if (기타닿음) return { 전체: `시험 밖 문장이 환경에 닿는다(${조각글(기타닿음)})` };
  const 짚은 = 시험들.filter((t) => 닿나(t.n));
  // 닿은 선언이 짚힌 시험에 이어지나 — 짚힌 시험이 품은 이름에서 시작해, 이어진 선언이 품은 이름으로 번진다
  const 이어진 = new Set(), 이은선언 = new Set();
  const 잇기 = (n) => { for (const x of 정보(n).이름들) 이어진.add(x); };
  for (const t of 짚은) 잇기(t.n);
  for (let 더 = true; 더;) {
    더 = false;
    for (const d of 선언들) if (!이은선언.has(d) && d.이름.some((x) => 이어진.has(x))) { 이은선언.add(d); 잇기(d.n); 더 = true; }
  }
  const 외딴 = 선언들.find((d) => !이은선언.has(d) && 닿나(d.n));
  if (외딴) return { 전체: `환경에 닿은 선언이 어느 짚힌 시험에도 이어지지 않는다(${조각글(외딴.n)})` };
  return 짚은.length ? 묶기(짚은.map((t) => 이름무늬(t.길)), '환경 낱말에 닿는 시험') : null;
}

/** 시험 쪽 모듈인가 — 확인을 품을 수 있는 도우미 자리. 도구와 앱 코드는 여기 안 든다. */
const 시험쪽 = (p) => /(?:^|\/)(?:tests?|qa|__tests__)\//.test(p) || /\.test\.[cm]?[jt]sx?$/.test(p) || /^tests\//.test(p);
// 구문을 읽을지 거르는 낱말 — 아래 분석이 짚는 것(환경글 · 환경이름 · 환경모듈 · 윈도우이름 · platform · type() · sep · delimiter · EOL)을 모두 담는다.
// 여기 빠진 낱말로만 갈리는 시험은 구문을 읽지 않아 놓친다(GPT 검수 GA5 — os.type() === 'Windows_NT', path.delimiter, ProgramData).
const 볼글 = /platform|\btype\s*\(|win32|Windows_NT|SYNK-talk|SYNK_|CHROME_PATH|_git밖|chrom|크롬|playwright|puppeteer|\bEOL\b|\bsep\b|\bdelimiter\b|\.exe|powershell|pwsh|\bcmd\b|taskkill|icacls|\breg\b|schtasks|wscript|cscript|Program\s?Files|ProgramW6432|ProgramData|APPDATA|SystemRoot|windir|ComSpec|OneDrive|is_?win/i;

/** 서버가 시험한 커밋의 작업 자리에서 부른다 — 시험마다 서버가 말없이 지나간 시험을 짚는다. ②(말없는자리)와 ③(바닥, 닿는시험)을 합친다 —
 *  한쪽이 전체면 전체, 아니면 이름의 합이다. { 바닥: false }는 시험에서 ②만 따로 볼 때만 쓴다.
 *  → { <시험 파일>: { 무늬: [...] } | { 전체: 까닭 } }. 그런 자리가 없는 파일은 넣지 않는다. 구문 도구(acorn)가 없으면 던진다 — 부르는 쪽이 옛 넓은 규칙으로 돈다. */
function 말없는시험(root, 시험들, { 바닥 = true } = {}) {
  require('acorn');
  const { checkSyntax } = require('./cortex-syntax.cjs');
  const 기억 = new Map();
  // 바로 앞에 읽은 구문 나무 — ②가 읽은 시험 파일의 나무를 ③이 다시 읽지 않고 쓴다
  let 방금 = null;
  const 나무 = (rel, 글) => (방금 && 방금.rel === rel && 방금.글 === 글 ? 방금.트리 : (방금 = { rel, 글, 트리: checkSyntax(rel, 글) }).트리);
  const 파일 = (p) => [p, `${p}.js`, `${p}.cjs`, `${p}.mjs`, `${p}/index.js`].find((x) => { try { return fs.statSync(path.join(root, x)).isFile(); } catch { return false; } }) || null;
  const 보기 = (rel) => {
    if (기억.has(rel)) return 기억.get(rel);
    기억.set(rel, { 전체: null, 무늬: [], 함수자리: false }); // 서로 부르는 도우미
    let r;
    try {
      const 글 = fs.readFileSync(path.join(root, rel), 'utf8');
      const 도우미자리 = (곳) => {
        const 대상 = path.posix.join(path.posix.dirname(rel), 곳);
        const 본 = 시험쪽(대상) && 대상 !== rel ? 파일(대상) : null;
        if (!본 || !/\.[cm]?[jt]sx?$/.test(본)) return false;
        const 속 = 보기(본);
        return Boolean(속.전체 || 속.함수자리 || 속.무늬.length);
      };
      // 이 글에도 부르는 도우미에도 갈릴 낱말이 없으면 구문을 읽지 않는다
      const 부름 = [...글.matchAll(/['"](\.\.?\/[^'"\n]+)['"]/g)].some((m) => 도우미자리(m[1]));
      if (볼글.test(글) || 부름) {
        const 트리 = 나무(rel, 글);
        r = 말없는자리(글, rel, { 도우미자리, 트리 });
        방금 = { rel, 글, 트리 }; // 도우미를 읽느라 바뀌었을 수 있다 — 바로 뒤 ③이 이 나무를 쓴다
      } else r = { 전체: null, 무늬: [], 함수자리: false };
    } catch (e) {
      r = { 전체: `구문을 못 읽음(${e.code || e.message})`, 무늬: [], 함수자리: false };
    }
    기억.set(rel, r);
    return r;
  };
  // ③ 바닥 — 상대 경로 곳이 시험 쪽 도우미로 가고, 그 도우미나 그것이 부르는 도우미의 글에 환경무늬 낱말이 있나(못 읽으면 있다고 본다)
  const 도우미곳 = (from, 곳) => {
    const 대상 = path.posix.join(path.posix.dirname(from), 곳);
    const 본 = 시험쪽(대상) && 대상 !== from ? 파일(대상) : null;
    return 본 && /\.[cm]?[jt]sx?$/.test(본) ? 본 : null;
  };
  const 상대곳들 = (글) => [...글.matchAll(/['"`](\.\.?\/[^'"`\n]+)['"`]/g)].map((m) => m[1]);
  const 환경기억 = new Map();
  const 환경도우미 = (첫) => {
    if (환경기억.has(첫)) return 환경기억.get(첫);
    const 본 = new Set([첫]), 남은 = [첫];
    let r = false;
    while (남은.length && !r) {
      const p = 남은.pop();
      let g;
      try { g = fs.readFileSync(path.join(root, p), 'utf8'); } catch { r = true; break; }
      if (환경무늬.test(g)) r = true;
      else for (const 곳 of 상대곳들(g)) { const q = 도우미곳(p, 곳); if (q && !본.has(q)) { 본.add(q); 남은.push(q); } }
    }
    환경기억.set(첫, r);
    return r;
  };
  const 바닥보기 = (rel) => {
    let 글;
    try { 글 = fs.readFileSync(path.join(root, rel), 'utf8'); } catch { return null; } // 못 읽은 파일은 ②가 전체로 본다
    const 환경곳 = (곳) => { const q = 도우미곳(rel, 곳); return Boolean(q) && 환경도우미(q); };
    if (!환경무늬.test(글) && !상대곳들(글).some(환경곳)) return null;
    try { return 닿는시험(글, 나무(rel, 글), 환경곳); } catch (e) { return { 전체: `구문을 못 읽음(${e.code || e.message})` }; }
  };
  const 결과 = {};
  for (const t of 시험들) {
    const rel = String(t).replace(/\\/g, '/'), r = 보기(rel), 셋 = 바닥 ? 바닥보기(rel) : null;
    const 전체 = r.전체 || 셋?.전체;
    if (전체) 결과[t] = { 전체 };
    else if (r.무늬.length || 셋?.무늬.length) 결과[t] = 묶기([...r.무늬, ...(셋?.무늬 || [])], '리눅스에서 안 도는 확인');
  }
  return 결과;
}

module.exports = { 이름무늬, 묶기, 건너뛴시험, 못나온무늬, tap초, 말없는시험, 환경무늬 };
