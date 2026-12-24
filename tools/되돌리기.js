#!/usr/bin/env node
'use strict';
/* 되돌리기 — 내보낸 것에 문제가 생겼을 때 바로 앞의 정상 판으로 돌아간다(2026-12-24 유호님 「몇 초 만에 직전 정상 버전으로」).
 *
 *   node tools/되돌리기.js 홈페이지 [--커밋 <공개 커밋>] [--새파일도]
 *       synk.im. 그 공개가 바꾼 파일을 그 전에 손님에게 실제로 나가 있던 판으로 돌린다. 준비 1분, 화면에 나오기까지 2~4분(GitHub Pages가 새로 짓는 시간)
 *       전부터 있던 파일만 돌리고 그 공개가 새로 올린 파일은 남긴다. 새 쪽이나 새 파일까지 내려야 하면 --새파일도를 붙인다
 *   node tools/되돌리기.js 앱스크립트 [--버전 <번호>]      Apps Script 웹앱. 이미 만들어 둔 앞 버전으로 바꾼다. 몇 초
 *   node tools/되돌리기.js 서버 [<서비스>] [--판 <판 이름>]  Cloud Run. 이미 떠 있던 앞 판으로 손님을 옮긴다. 몇 초
 *   node tools/되돌리기.js 커밋 <커밋> [--기다림]          master의 커밋 하나를 되돌린 변경을 문지기로 보낸다. 통과하면 저절로 합쳐진다
 *
 * 앞의 셋은 살피고 준비한 뒤 「실행할 한 줄」을 보인다. 실제로 바꾸는 것은 늘 평소 배포 도구의 명령이라, 배포할 때와 같은 확인과 같은 권한 규칙을
 * 그대로 지난다. 여기서 대신 실행하지 않는다.
 * 회사 서버, PC 앱, 유학 앱(path/app)은 여기에 없다. 까닭과 하는 법은 docs/_ops/배포와_되돌리기.md에 있다. 시험: node --test tests/되돌리기.test.js
 */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { 멈춤, 돌리기, git, gh, 받기, 보내기, 바뀐파일, 내용들, 인자읽기, 짧게 } = require('./문지기.js');
const { 명세자리 } = require('./lib/묶음명세.cjs');
const { 원격받기 } = require('./lib/git-commit-core.cjs');
const { 임시버전 } = require('./deploy-security-check.js');

/** 모든 워크트리가 나눠 쓰는 공용 작업본. 공개와 clasp는 여기서만 한다. */
const 공용작업본 = (root) => path.dirname(git(root, ['rev-parse', '--path-format=absolute', '--git-common-dir']));
const 인용 = (a) => (/^[\w@%+=:,./가-힣-]+$/.test(a) ? a : `"${a.replace(/(["$`])/g, '\\$1')}"`);

// ── 홈페이지(synk.im) ───────────────────────────────────────────────────────

const 공개저장소 = 'unmet23-lab/synk-policy';
const 공개사본 = path.join(os.homedir(), 'Documents', 'synk-vendor', 'synk-policy-publish.git'); // tools/공개.js가 쓰는 사본
const 등록표 = 'site-visit-scope.json'; // 어느 쪽의 방문을 재는지 적은 표
const 사이트맵 = 'sitemap.xml';
/** 공개마다 제 줄만 고치는 파일. 이 파일을 함께 고쳤다고 이어진 공개로 보지 않는다. */
const 나눠쓰나 = (p) => p === 등록표 || p === 사이트맵 || p.startsWith('.github/');

/** 손님에게 실제로 나간 판들(GitHub Pages가 끝까지 지은 커밋). 연달아 올리면 앞의 것은 새것에 밀려 나가지 않는다(12-24에만 네 번). */
function 나간판들(부르기 = gh) {
  const r = 부르기(['api', `repos/${공개저장소}/pages/builds?per_page=100`, '--jq', '.[] | select(.status == "built") | .commit']);
  if (!r.ok) throw new 멈춤(`손님에게 나간 판을 GitHub에서 못 읽었다: ${r.오류}`);
  return new Set(r.out.split('\n').map((x) => x.trim()).filter(Boolean));
}

/** 두 판 사이에 바뀐 파일 → [{ 상태, 경로, 옛, 새 }] (옛과 새는 blob) */
function 바뀐것(g, 앞, 뒤) {
  const 칸 = g(['diff-tree', '-r', '-z', '--no-renames', '--raw', 앞, 뒤]).toString('utf8').split('\0').filter(Boolean);
  const 나옴 = [];
  for (let i = 0; i + 1 < 칸.length; i += 2) { const [, , 옛, 새, 상태] = 칸[i].split(' '); 나옴.push({ 상태: 상태[0], 경로: 칸[i + 1], 옛, 새 }); }
  return 나옴;
}

/** 그 공개는 어느 판 다음에, 어느 판에 담겨 나갔나. 줄기는 공개 커밋(새것부터) → { 앞, 뒤, 사이: [앞 다음부터 뒤까지, 새것부터] } */
function 나간사이(줄기, 나간, 커밋) {
  const i = 줄기.indexOf(커밋);
  const 앞 = 줄기.findIndex((c, k) => k > i && 나간.has(c));
  if (앞 < 0) throw new 멈춤(`${짧게(커밋)}보다 앞서 손님에게 나간 판을 못 찾았다. GitHub는 최근 공개 100번까지만 알려 준다`);
  let 뒤 = i; // 아직 다 짓지 않았으면 맨 끝 공개까지로 본다
  while (뒤 > 0 && !나간.has(줄기[뒤])) 뒤--;
  return { 앞: 줄기[앞], 뒤: 줄기[뒤], 사이: 줄기.slice(뒤, 앞) };
}

/** 같은 파일을 고쳐 따로 뗄 수 없는 공개까지 모은다 → { 함께: Set(커밋), 경로들: Set }. 고친것(커밋) → [경로] */
function 이어진공개(사이, 커밋, 고친것) {
  const 함께 = new Set(), 경로들 = new Set();
  const 넣기 = (c) => { 함께.add(c); for (const p of 고친것(c)) 경로들.add(p); };
  넣기(커밋);
  for (let 앞수 = 0; 앞수 !== 함께.size;) {
    앞수 = 함께.size;
    for (const c of 사이) if (!함께.has(c) && 고친것(c).some((p) => !나눠쓰나(p) && 경로들.has(p))) 넣기(c);
  }
  return { 함께, 경로들 };
}

/** 앞 판을 다시 걸어서는 안 되는 공개 → 까닭 글 또는 null */
function 못돌리는까닭(경로들) {
  if (경로들.includes('desktop/releases/preview.json')) return 'PC 앱의 새 판이다. 깔린 앱은 더 높은 판만 받으니, 앞 판의 내용으로 새 판을 낸다(docs/_ops/배포와_되돌리기.md의 「PC 앱」)';
  // 앞 묶음을 그대로 올리면 그때의 입학 마감과 요강까지 돌아온다. 공개.js도 그런 묶음을 막는다(tools/lib/묶음명세.cjs)
  if (경로들.some(명세자리)) return '유학 앱의 묶음이다. 앞 화면에 지금 자료를 담아 새로 짓는 전용 방법으로 되돌린다(docs/_ops/배포와_되돌리기.md의 「유학 앱」)';
  return null;
}

/** 다른 공개를 고르려 할 때 볼 최근 공개 몇 개 */
const 다른공개 = (g, 가지, 뺄) => {
  const 줄들 = g.글(['log', '-9', '--first-parent', '--format=%h %cd %s', '--date=format-local:%m-%d %H:%M', 가지]).split('\n').filter((l) => !뺄.startsWith(l.split(' ')[0]));
  return 줄들.length ? `\n다른 공개를 되돌리려면 --커밋으로 고른다:\n${줄들.slice(0, 6).map((l) => `  ${l.slice(0, 110)}`).join('\n')}` : '';
};

const 쪽파일 = (길) => (길.endsWith('/') ? `${길.slice(1)}index.html` : 길.slice(1));
const 표분류 = (글) => { const 표 = JSON.parse(글 || '{}'); return new Map(['measured', 'excluded'].flatMap((칸) => (표[칸] || []).map((길) => [길, 칸]))); };
const 맵줄 = (줄) => /^\s*<url>.*<loc>\s*https:\/\/synk\.im(\/[^<\s]*)\s*<\/loc>.*<\/url>\s*$/.exec(줄)?.[1];
const 맵줄들 = (글) => new Map((글 || '').split(/\r?\n/).filter(맵줄).map((줄) => [맵줄(줄), 줄])); // 줄 끝 표기만 바뀐 줄은 바뀐 줄이 아니다

/** 여럿이 나눠 쓰는 표에서 되돌리는 공개들이 바꾼 줄만 새것부터 거꾸로 푼다 → { 새: Map, 바꾼길: Set }. 고침들은 새것부터 [{ 전, 후 }](Map(주소 → 줄)).
 *  다른 공개가 그 뒤에 다시 고친 줄은 지금 그대로 둔다. */
function 줄되돌리기(지금줄, 고침들) {
  const 새 = new Map(지금줄), 바꾼길 = new Set(), 멈춘 = new Set();
  for (const { 전, 후 } of 고침들) for (const 길 of new Set([...전.keys(), ...후.keys()])) {
    if (전.get(길) === 후.get(길)) continue;
    바꾼길.add(길);
    if (새.get(길) !== 후.get(길)) 멈춘.add(길); // 다른 공개가 다시 정한 줄이다. 더 오래된 고침과 값이 우연히 같아도 풀지 않는다
    if (멈춘.has(길)) continue;
    if (전.has(길)) 새.set(길, 전.get(길)); else 새.delete(길);
  }
  return { 새, 바꾼길 };
}

/** 등록표에서 되돌리는 공개가 바꾼 주소만 그 전의 분류로 돌린다. 있나(주소): 되돌린 뒤에 그 쪽이 있나.
 *  재던 쪽을 이제 안 재면 「지난 쪽」으로 옮긴다. 그래야 그동안의 방문 기록이 남는다(tools/lib/사이트방문범위.js가 요구한다). */
function 등록표되돌리기(지금글, 고침들, 있나, 때 = new Date()) {
  const 지금줄 = 표분류(지금글), { 새, 바꾼길 } = 줄되돌리기(지금줄, 고침들), 표 = JSON.parse(지금글);
  const 지난 = new Map((표.retiredMeasured || []).map((x) => [x.path, x]));
  for (const 길 of 바꾼길) {
    // 파일이 남는 쪽은 재든 안 재든 표에 있어야 하고, 없는 쪽은 빠져야 한다
    if (!있나(길)) 새.delete(길); else if (!새.has(길)) 새.set(길, 지금줄.get(길) || 'excluded');
    if (새.get(길) === 'measured') 지난.delete(길); else if (지금줄.get(길) === 'measured') 지난.set(길, { path: 길, until: 때.toISOString() });
  }
  if (새.size === 지금줄.size && [...새].every(([길, 칸]) => 지금줄.get(길) === 칸)) return 지금글;
  const 모음 = (칸) => [...new Set([...지금줄.keys(), ...새.keys()])].filter((길) => 새.get(길) === 칸); // 남는 줄의 차례는 그대로 둔다
  return `${JSON.stringify({ ...표, measured: 모음('measured'), excluded: 모음('excluded'), retiredMeasured: [...지난.values()] }, null, 2)}\n`;
}

/** 사이트맵은 쪽마다 한 줄이다. 되돌리는 공개가 바꾼 줄만 그 전의 줄로 돌린다. 되돌린 뒤에 없는 쪽의 줄은 뺀다. */
function 사이트맵되돌리기(지금글, 고침들, 있나) {
  const 지금줄 = 맵줄들(지금글), { 새, 바꾼길 } = 줄되돌리기(지금줄, 고침들);
  for (const 길 of 바꾼길) if (!있나(길)) 새.delete(길);
  const 줄들 = 지금글.split(/\r?\n/).flatMap((줄) => { const 길 = 맵줄(줄); return !길 || !바꾼길.has(길) ? [줄] : 새.has(길) ? [새.get(길)] : []; });
  const 끝 = 줄들.findIndex((줄) => 줄.includes('</urlset>'));
  줄들.splice(끝 < 0 ? 줄들.length : 끝, 0, ...[...새].filter(([길]) => !지금줄.has(길)).map(([, 줄]) => 줄));
  return 줄들.join(지금글.includes('\r\n') ? '\r\n' : '\n');
}

const 글파일인가 = (p) => /\.(?:html?|css|m?js|json|svg|webmanifest)$/i.test(p);
/** 글에 적힌 주소 가운데 없어진(Map의 열쇠) 파일을 가리키는 것 → [경로]. 쪽과 스타일의 주소는 그 파일이 있는 폴더에서 풀리고,
 *  스크립트 속 주소는 스크립트를 부른 쪽을 기준으로 풀리기도 해서 위 폴더들에서도 찾는다. */
function 부르는것(경로, 내용, 없어진) {
  if (!글파일인가(경로)) return [];
  const 스크립트 = /\.(?:m?js|json)$/i.test(경로);
  const 이름들 = new Set([...없어진.keys()].map((p) => path.posix.basename(p))), 찾은 = [];
  for (const 조각 of String(내용).split(/[\s"'`()<>\\,;=?#]+/)) {
    if (!조각.includes('.')) continue;
    let 길 = 조각.replace(/^https:\/\/synk\.im(?=\/)/, '');
    if (길.includes('%')) try { 길 = decodeURIComponent(길); } catch { /* 적힌 그대로 본다 */ }
    if (!이름들.has(path.posix.basename(길))) continue;
    for (let 곳 = path.posix.dirname(경로); ; 곳 = path.posix.dirname(곳)) {
      const p = path.posix.join(길.startsWith('/') ? '.' : 곳, 길);
      if (없어진.has(p)) 찾은.push(p);
      if (곳 === '.' || 길.startsWith('/') || !스크립트) break;
    }
  }
  return 찾은;
}

/** 사본은 내용을 빼고 받아 둔 것이다. 볼 내용 가운데 없는 것만 한 번에 받는다. */
function 내용받기(g, 것들) {
  const 볼 = [...new Set(것들)].filter((x) => x && !/^0+$/.test(x));
  if (!볼.length) return;
  const 없는 = g(['cat-file', '--batch-check'], { input: `${볼.join('\n')}\n` }).toString('utf8').split('\n').filter((l) => / missing$/.test(l)).map((l) => l.split(' ')[0]);
  if (없는.length) g(['-c', 'fetch.negotiationAlgorithm=noop', 'fetch', '-q', '--no-tags', '--filter=blob:none', '--stdin', 'origin'], { input: `${없는.join('\n')}\n` });
}

/** 되돌릴 공개를 고르고, 그 전에 나가 있던 판의 파일을 새 폴더에 꺼낸다. 나간은 나간판들()
 *  → { 커밋, 앞, 뒤, 기준, 함께: [커밋], 따로: [커밋], 폴더, 올릴: [경로], 되살린: [경로], 지울: [경로], 남길: [경로] } */
function 홈페이지준비({ g, 나간, 가지 = 'refs/remotes/origin/main', 커밋 = null, 둘곳, 새파일도 = false, 지금 = new Date() }) {
  const 줄기 = g.글(['rev-list', '--first-parent', '-300', 가지]).split('\n');
  const 기억 = new Map();
  const 한일 = (c) => { if (!기억.has(c)) 기억.set(c, 바뀐것(g, `${c}^`, c)); return 기억.get(c); };
  const 고친것 = (c) => 한일(c).map((x) => x.경로);
  const 이름 = (c) => `${짧게(c)} ${g.글(['log', '-1', '--format=%s', c])}`;
  let 고른;
  if (커밋) {
    const r = g.돌리기(['rev-parse', '--verify', '-q', `${커밋}^{commit}`], { 허용: null });
    고른 = r.stdout.toString('utf8').trim();
    if (r.status !== 0 || !줄기.includes(고른)) throw new 멈춤(`synk.im에 최근 올린 공개가 아니다: ${커밋}`, 2);
    if (!한일(고른).length) throw new 멈춤(`바꾼 파일이 없는 커밋이다: ${이름(고른)}`, 2);
  } else {
    // 빈 커밋(배포를 다시 거는 것)과 배포 점검의 기준 그림만 바꾼 커밋은 화면을 바꾸지 않는다. 화면을 바꾼 가장 새 공개를 고른다
    고른 = 줄기.slice(0, 40).find((c) => 고친것(c).some((p) => !p.startsWith('.github/')));
    if (!고른) throw new 멈춤('최근 40개 공개에서 화면을 바꾼 것을 못 찾았다. --커밋으로 고른다');
  }
  const { 앞, 뒤, 사이 } = 나간사이(줄기, 나간, 고른);
  const { 함께, 경로들 } = 이어진공개(사이, 고른, 고친것);
  for (const c of 함께) {
    const 까닭 = 못돌리는까닭(고친것(c));
    if (까닭) throw new 멈춤(`${c === 고른 ? '되돌리려는 공개가' : '같은 파일을 고쳐 함께 돌아가야 하는 공개가'} ${까닭}\n  ${이름(c)}${다른공개(g, 가지, 고른)}`);
  }
  const 블롭 = (c, p) => { const r = g.돌리기(['rev-parse', '--verify', '-q', `${c}:${p}`], { 허용: null }); return r.status === 0 ? r.stdout.toString('utf8').trim() : null; };
  const 끝 = 줄기[0], 그뒤 = new Map(뒤 === 끝 ? [] : 바뀐것(g, 뒤, 끝).map((x) => [x.경로, x])); // 그 판 다음에 더 올라간 공개들이 바꾼 것
  const 줄표인가 = (p) => [등록표, 사이트맵].includes(p) && Boolean(블롭(앞, p) && 블롭(끝, p)); // 통째로 지웠거나 새로 만든 표는 여느 파일처럼 다룬다
  const 따로 = 사이.filter((c) => !함께.has(c)), 남도고친 = new Set(따로.flatMap(고친것));
  const 돌릴 = 바뀐것(g, 앞, 뒤).filter((x) => 경로들.has(x.경로) && !줄표인가(x.경로) && !남도고친.has(x.경로));
  // 새로 올린 것은 남긴다. 방금 쪽을 연 손님은 10분쯤 그 판을 써서, 그림과 스크립트를 함께 지우면 그 화면이 깨진다. 새 쪽도 들어가는 길이 앞 판으로 돌아가면서 사라진다
  const 새것 = 돌릴.filter((x) => x.상태 === 'A' && 그뒤.get(x.경로)?.상태 !== 'D');
  // 그 뒤에 다른 공개가 지웠거나 새로 만든 파일은 그쪽을 따른다
  const 옛것 = new Map(돌릴.filter((x) => { const 또 = 그뒤.get(x.경로); return x.상태 !== 'A' && (!또 || (또.상태 === 'M' && 또.새 !== x.옛)); }).map((x) => [x.경로, x.옛]));
  const 지울 = new Map(새파일도 ? 새것.filter((x) => !그뒤.has(x.경로)).map((x) => [x.경로, x.새]) : []), 또고친 = [...옛것.keys()].filter((p) => 그뒤.has(p));

  const 표들 = [등록표, 사이트맵].filter((p) => 경로들.has(p) && 줄표인가(p)).map((p) => ({ 경로: p, 지금: 블롭(끝, p), 고침: 사이.filter((c) => 함께.has(c)).flatMap((c) => 한일(c).filter((x) => x.경로 === p)) }));
  내용받기(g, [...옛것.values(), ...또고친.flatMap((p) => [그뒤.get(p).옛, 그뒤.get(p).새]), ...표들.flatMap((x) => [x.지금, ...x.고침.flatMap((y) => [y.옛, y.새])])]);
  const 글 = (oid) => (/^0+$/.test(oid) ? '' : g(['cat-file', 'blob', oid]).toString('utf8'));
  const 옛내용 = 내용들(g.폴더, [...new Set(옛것.values())]), 올릴것 = new Map([...옛것].map(([p, oid]) => [p, 옛내용.get(oid)]));
  // 되돌릴 파일을 그 뒤의 공개도 고쳤으면 뒤의 고침은 남기고 되돌릴 고침만 뺀다. 그림은 뒤의 공개가 통째로 바꾼 것이라 뺄 것이 없다
  const 겹친 = 또고친.filter((p) => {
    if (올릴것.get(p).subarray(0, 8000).includes(0)) { 올릴것.delete(p); return false; }
    const r = g.돌리기(['merge-file', '-p', '--object-id', 그뒤.get(p).새, 그뒤.get(p).옛, 옛것.get(p)], { 허용: null });
    if (r.status === 0) 올릴것.set(p, r.stdout);
    return r.status !== 0;
  });
  if (겹친.length) {
    const 그공개 = 줄기.slice(0, 줄기.indexOf(뒤)).filter((c) => 고친것(c).some((p) => 겹친.includes(p)));
    throw new 멈춤(`그 뒤의 공개가 같은 줄을 다시 고쳐서 이것만 따로 되돌릴 수 없다: ${겹친.join(', ')}\n  뒤의 공개부터 --커밋으로 되돌리거나, 고친 판을 새로 올린다:\n${그공개.map((c) => `  ${이름(c)}`).join('\n')}`);
  }
  /** 시작한 글들이 부르는 파일을 이어서 따라가며 후보(Map(경로 → blob))에서 꺼낸다 → [[경로, 내용]] */
  const 따라가기 = (시작, 후보) => {
    const 나옴 = [];
    for (let 볼 = 시작; 볼.length && 후보.size;) {
      const 찾은 = [...new Set(볼.flatMap(([p, 내용]) => 부르는것(p, 내용, 후보)))].map((p) => [p, 후보.get(p)]);
      내용받기(g, 찾은.map(([, oid]) => oid));
      const 온 = 내용들(g.폴더, [...new Set(찾은.map(([, oid]) => oid))]);
      볼 = 찾은.map(([p, oid]) => { 후보.delete(p); return [p, 온.get(oid)]; });
      나옴.push(...볼);
    }
    return 나옴;
  };
  const 쪽인가 = (p) => /\.html?$/i.test(p), 그동안 = 바뀐것(g, 앞, 끝);
  // 앞 판의 화면이 부르던 파일을 다른 공개가 「이제 안 쓴다」며 지웠을 수 있다. 그 파일도 앞 판에서 함께 되살린다(쪽은 빼고). 그대로 남아 있는 스타일과 스크립트를 거쳐 부르는 것까지 따라간다
  const 지워진 = new Map(그동안.filter((x) => x.상태 === 'D' && !올릴것.has(x.경로) && !쪽인가(x.경로) && !x.경로.startsWith('.github/')).map((x) => [x.경로, x.옛]));
  const 남은것 = !지워진.size && !지울.size ? [] : g(['ls-tree', '-r', '-z', 끝]).toString('utf8').split('\0').map((l) => /^\S+ blob (\S+)\t([\s\S]+\.(?:css|m?js))$/i.exec(l)).filter((m) => m && !올릴것.has(m[2])).map((m) => [m[2], m[1]]);
  const 되살린 = 따라가기([...올릴것], new Map([...남은것, ...지워진])).filter(([p]) => 지워진.has(p));
  for (const [p, 내용] of 되살린) 올릴것.set(p, 내용);
  // 내리려는 새 파일의 이름이 남는 글 어디에든 보이면 내리지 않는다. 스타일과 스크립트는 그대로인 것까지 모두 본다. 주소를 풀어 따지지 않는다. 잘못 남긴 파일은 해가 없지만 잘못 지운 파일은 화면을 깨뜨린다. 새 쪽은 시킨 대로 내린다
  if (지울.size) {
    const 남는글 = [...new Map([...남은것, ...그동안.filter((x) => x.상태 !== 'D' && 글파일인가(x.경로)).map((x) => [x.경로, x.새])])].filter(([p]) => !지울.has(p) && !올릴것.has(p)), 새글 = [...지울].filter(([p]) => 글파일인가(p));
    내용받기(g, [...남는글, ...새글].map(([, oid]) => oid));
    const 온 = 내용들(g.폴더, [...new Set([...남는글, ...새글].map(([, oid]) => oid))]);
    for (let 볼 = [...[...올릴것].filter(([p]) => 글파일인가(p)).map(([, 내용]) => 내용), ...남는글.map(([, oid]) => 온.get(oid))]; 볼.length;) {
      const 글 = 볼.join('\n'), 푼글 = 글.replace(/(?:%[0-9a-f]{2})+/gi, (s) => { try { return decodeURIComponent(s); } catch { return s; } });
      const 남김 = [...지울.keys()].filter((p) => !쪽인가(p) && [글, 푼글].some((x) => x.includes(path.posix.basename(p))));
      볼 = 남김.filter(글파일인가).map((p) => 온.get(지울.get(p)));
      for (const p of 남김) 지울.delete(p);
    }
  }
  const 있나 = (길) => { const p = 쪽파일(길); return !지울.has(p) && (올릴것.has(p) || Boolean(블롭(끝, p))); };
  for (const x of 표들) {
    const 읽기 = x.경로 === 등록표 ? 표분류 : 맵줄들, 지금글 = 글(x.지금), 고침들 = x.고침.map((y) => ({ 전: 읽기(글(y.옛)), 후: 읽기(글(y.새)) }));
    const 새글 = x.경로 === 등록표 ? 등록표되돌리기(지금글, 고침들, 있나, 지금) : 사이트맵되돌리기(지금글, 고침들, 있나);
    if (새글 !== 지금글) 올릴것.set(x.경로, 새글);
  }

  fs.mkdirSync(둘곳, { recursive: true });
  const 폴더 = fs.mkdtempSync(path.join(둘곳, `${짧게(고른)}-`)); // 부를 때마다 새로 만든다. 두 세션이 함께 준비해도 서로의 파일을 건드리지 않는다
  for (const [p, 내용] of 올릴것) {
    const 자리 = path.join(폴더, ...p.split('/'));
    if (내용 === null || path.relative(폴더, 자리).startsWith('..')) throw new 멈춤(`꺼낼 수 없는 파일이다: ${p}`);
    fs.mkdirSync(path.dirname(자리), { recursive: true });
    fs.writeFileSync(자리, 내용);
  }
  return { 커밋: 고른, 앞, 뒤, 기준: 끝, 함께: [...함께].filter((c) => c !== 고른), 따로, 폴더, 올릴: [...올릴것.keys()].sort(), 되살린: 되살린.map(([p]) => p), 지울: [...지울.keys()], 남길: 새것.map((x) => x.경로).filter((p) => !지울.has(p)) };
}

/** 공개 도구에 줄 인자. 기준은 준비할 때의 맨 끝 공개다. 준비한 뒤에 다른 사람이 같은 파일을 고쳤으면 공개 도구가 그 고침을 남기거나 멈춘다.
 *  되돌린 것을 다시 되돌릴 때는, 고른 그 공개를 다시 내는 줄 알고 하는 것이라 되돌림풀기에 적는다. 함께 돌아가는 되돌림은 고른 사람이 모를 수 있어 적지 않는다. 공개 도구가 멈추고 묻는다. */
function 공개인자({ 커밋, 앞, 기준, 폴더, 올릴, 지울 }) {
  // 꺼내 둔 폴더를 통째로 준다. 파일이 많아도 명령 길이 한도에 걸리지 않는다
  return ['올리기', ...(올릴.length ? ['--원본', 폴더.replace(/\\/g, '/'), '.'] : []), '--기준', 짧게(기준), ...지울.flatMap((p) => ['--지움', p]), '--되돌림풀기', 짧게(커밋), '--검수없이', `되돌림: ${짧게(커밋)} 전에 손님에게 나가 있던 판 ${짧게(앞)}`];
}

function 홈페이지(o) {
  const root = git(process.cwd(), ['rev-parse', '--show-toplevel']), 공용 = 공용작업본(root);
  if (!fs.existsSync(path.join(공개사본, 'HEAD'))) throw new 멈춤(`공개 사본이 없다: ${공개사본}. node tools/공개.js 확인 main을 한 번 돌리면 만들어진다`);
  const g = require('./공개.js')._시험.git도구(공개사본);
  원격받기(g, 'origin', 'main', { 덧: ['--no-tags', '--filter=blob:none'] });
  const 준비 = 홈페이지준비({ g, 나간: 나간판들(), 커밋: o.커밋, 둘곳: path.join(공용, '.tmp', '되돌리기'), 새파일도: o.새파일도 });
  const 제목 = (c) => g.글(['log', '-1', '--format=%s', c]);
  const 소개 = (c) => `${짧게(c)} · ${new Date(Number(g.글(['log', '-1', '--format=%ct', c])) * 1000).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })} · ${제목(c).slice(0, 100)}`;
  const 여럿 = (말, 커밋들) => { if (커밋들.length) console.log(`${말} ${커밋들.length}개\n${커밋들.map((c) => `  ${소개(c)}`).join('\n')}`); };
  console.log(`되돌릴 공개: ${소개(준비.커밋)}`);
  console.log(`돌아갈 판: ${소개(준비.앞)} (손님에게 실제로 나가 있던 판)`);
  여럿('같은 파일을 고쳐 함께 돌아가는 공개', 준비.함께);
  여럿('같은 때 나갔지만 그대로 두는 공개. 이쪽이 문제면 --커밋으로 고른다:', 준비.따로);
  const 안내린말 = `새로 올린 파일 ${준비.남길.length}개는 남는 쪽의 글에 이름이 보이거나 그 뒤의 공개가 다시 고쳐서 내리지 않는다: ${준비.남길.join(', ')}. 그래도 내려야 하면 따로 내린다: node tools/공개.js 올리기 --지움 <경로>`;
  if (!준비.올릴.length && !준비.지울.length) {
    if (준비.남길.length) throw new 멈춤(o.새파일도 ? 안내린말 : '새 파일만 올린 공개라 돌아갈 앞 판이 없다. 그 파일을 내리려면 --새파일도를 붙인다', 2);
    console.log('이 공개가 바꾼 것은 이미 되돌아가 있거나, 그 뒤의 공개가 다시 바꿨다. 되돌릴 것이 없다');
    return 0;
  }
  console.log(`앞 판으로 돌아갈 파일 ${준비.올릴.length}개${준비.지울.length ? `, 새로 올라와 내릴 파일 ${준비.지울.length}개` : ''}`);
  if (준비.되살린.length) console.log(`이 가운데 ${준비.되살린.length}개는 다른 공개가 지웠지만 되돌린 화면이 부르는 파일이라 함께 되살린다: ${준비.되살린.join(', ')}. 일부러 내린 것이 있으면 ${준비.폴더.replace(/\\/g, '/')}에서 지우고, 아래 줄에서 --실행과 --계획을 빼고 불러 다시 준비한다`);
  const 남는쪽 = 준비.남길.filter((p) => /\.html?$/i.test(p));
  if (준비.남길.length && o.새파일도) console.log(안내린말);
  else if (준비.남길.length) console.log(`새로 올린 파일 ${준비.남길.length}개는 남긴다${남는쪽.length ? `. 이 가운데 쪽 ${남는쪽.length}개는 주소를 직접 치면 열린다(${남는쪽.slice(0, 3).join(', ')}${남는쪽.length > 3 ? ' …' : ''})` : ''}. 모두 내리려면 --새파일도를 붙인다`);
  const r = spawnSync(process.execPath, [path.join(공용, 'tools', '공개.js'), ...공개인자(준비)], { cwd: 공용, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'inherit'] });
  if (r.error) throw new 멈춤(`공개 도구를 못 돌렸다: ${r.error.message}`);
  const 메시지 = `되돌림: ${제목(준비.커밋).replace(/['\r\n]/g, ' ')}`;
  console.log(r.stdout.replace("-m '<메시지>'", () => `-m '${메시지}'`).trimEnd());
  if (r.status === 0 && r.stdout.includes("-m '<메시지>'")) console.log(`\n위의 마지막 줄을 ${공용}에서 실행하면 돌아간다. 올린 뒤 화면에 나오기까지 2~4분 걸린다`);
  if (r.status !== 0) console.log(`\n멈춘 명령(${공용}에서): node tools/공개.js ${공개인자(준비).map(인용).join(' ')}`);
  return r.status ?? 1;
}

// ── 앱스크립트(Apps Script 웹앱) ─────────────────────────────────────────────

/** 지금 웹앱에 붙은 버전 → { 배포, 지금 }. 배포들은 [{ deploymentId, 버전 }], 버전이 없는 것은 시험용 @HEAD다. */
function 웹앱버전(배포들) {
  const 고정 = 배포들.filter((x) => Number.isInteger(x.버전));
  if (고정.length !== 1) throw new 멈춤(고정.length ? `버전에 붙은 배포가 ${고정.length}개라 어느 것인지 모른다: ${고정.map((x) => `${x.deploymentId} @${x.버전}`).join(', ')}` : '버전에 붙은 배포가 없다');
  return { 배포: 고정[0].deploymentId, 지금: 고정[0].버전 };
}

/** 돌아갈 버전을 고른다. 버전들은 [{ 버전, 설명 }]. 배포 도구가 버전 설명에 적어 둔 「#prev:번호」(그때 나가 있던 버전)로만 저절로 고른다.
 *  번호가 하나 작다고 앞 판이 아니다. 만들고 나서 확인에 걸려 손님에게 나가지 않은 버전도 번호를 차지한다. */
function 앞버전고르기(지금, 버전들, 버전 = null) {
  const 쓸만한 = 버전들.filter((x) => x.버전 !== 지금 && !임시버전(x.설명)).sort((a, b) => b.버전 - a.버전);
  const 적힌 = [...(버전들.find((x) => x.버전 === 지금)?.설명 || '').matchAll(/#prev:(\d+)\b/g)].at(-1)?.[1]; // 배포 도구는 늘 맨 뒤에 적는다
  const 앞 = 쓸만한.find((x) => x.버전 === Number(버전 || 적힌));
  const 고를것 = 쓸만한.filter((x) => x.버전 < 지금).slice(0, 5), 목록 = 고를것.map((x) => `  @${x.버전} ${x.설명 || ''}`).join('\n');
  if (!앞) throw new 멈춤(`${버전 ? `돌아갈 수 있는 버전이 아니다: ${버전}` : `@${지금}에는 그 전에 어느 버전이 나가 있었는지 적혀 있지 않다`}. 손님에게 나갔던 버전을 --버전으로 고른다\n${목록 || '  (앞선 버전이 없다)'}`, 2);
  return { 앞, 고를것 };
}

async function 앱스크립트(o) {
  const root = git(process.cwd(), ['rev-parse', '--show-toplevel']), 공용 = 공용작업본(root);
  const 번호 = JSON.parse(fs.readFileSync(path.join(root, '.clasp.json'), 'utf8')).scriptId;
  const { getAccessToken } = await import('./클라우드런배포.mjs');
  const 열쇠 = await getAccessToken();
  const 읽기 = async (무엇) => {
    const 모음 = [];
    for (let 다음 = ''; ;) {
      const r = await fetch(`https://script.googleapis.com/v1/projects/${번호}/${무엇}?pageSize=50${다음 && `&pageToken=${encodeURIComponent(다음)}`}`, { headers: { Authorization: `Bearer ${열쇠}` }, signal: AbortSignal.timeout(30000) });
      const v = await r.json().catch(() => ({}));
      if (!r.ok) throw new 멈춤(`Apps Script ${무엇}을 못 읽었다(${r.status}): ${v.error?.message || ''}`);
      모음.push(...(v[무엇] || []));
      if (!v.nextPageToken) return 모음;
      다음 = v.nextPageToken;
    }
  };
  const { 배포, 지금 } = 웹앱버전((await 읽기('deployments')).map((x) => ({ deploymentId: x.deploymentId, 버전: x.deploymentConfig?.versionNumber })));
  const 버전들 = (await 읽기('versions')).map((x) => ({ 버전: x.versionNumber, 설명: x.description }));
  console.log(`지금 웹앱: @${지금} ${버전들.find((x) => x.버전 === 지금)?.설명 || ''}`);
  const { 앞, 고를것 } = 앞버전고르기(지금, 버전들, o.버전);
  console.log(`돌아갈 버전: @${앞.버전} ${앞.설명 || ''}`);
  if (고를것.length > 1) console.log(`다른 버전으로 가려면 --버전으로 고른다\n${고를것.filter((x) => x !== 앞).map((x) => `  @${x.버전} ${x.설명 || ''}`).join('\n')}`);
  // 그 버전의 지문도 옮겨 적는다. 배포판 점검(tools/배포판점검.js)이 이 표시로 지금 나간 코드와 저장소를 견준다
  const 말 = [`되돌림: @${지금}에서 @${앞.버전}로`, /#fp:[0-9a-f]{8}\b/.exec(앞.설명 || '')?.[0]].filter(Boolean).join(' ');
  console.log(`\n실행할 한 줄(${공용}에서):\n  node tools/deploy-security-check.js --되돌림 ${앞.버전} --지금 ${지금} --deployment ${배포} --description ${인용(말)}`);
  console.log('\n이 한 줄은 웹앱만 돌린다. 예약으로 도는 함수는 버전이 아니라 올려 둔 최신 코드를 쓴다. 예약까지 돌려야 하면 이 도구의 「커밋」으로 코드를 되돌린 뒤 평소 배포 명령으로 다시 올린다');
  return 0;
}

// ── 서버(Cloud Run) ──────────────────────────────────────────────────────────

function 서버(o) {
  // 어느 판으로 가는지와 「실행할 한 줄」은 배포 도구가 스스로 보인다. --확인을 주지 않으니 바뀌는 것은 없다
  const 인자 = o.말[0] ? ['되돌리기', o.말[0], ...(o.판 ? ['--판', o.판] : [])] : ['목록'];
  const r = spawnSync(process.execPath, [path.join(__dirname, '클라우드런배포.mjs'), ...인자], { stdio: 'inherit', windowsHide: true });
  if (r.status === 0 && !o.말[0]) console.log('\n되돌릴 서비스를 고른다: node tools/되돌리기.js 서버 <서비스>');
  return r.status ?? 1;
}

// ── 커밋(master) ─────────────────────────────────────────────────────────────

/** 바탕(최신 master)에서 커밋 하나의 변화만 거꾸로 얹은 커밋을 만든다 → { 커밋, 둔것: [경로] } | { 없음 } | { 기록뿐 } | { 충돌: [파일] } | { 두갈래: [부모], 바깥 }. 작업본은 건드리지 않는다.
 *  트랙과 결정 같은 기록은 되돌리지 않고 둔다. 날마다 같은 자리에 줄이 늘어 늘 겹치고, 되돌린 일도 지난 일로 남아야 한다. */
function 되돌린커밋(root, 바탕, 커밋, 메시지) {
  // 문지기가 master에 합친 커밋은 첫 부모가 앞의 master라 그 변경만 빠진다. 자기 가지에 master를 받아 합친 커밋은 거꾸로라, 되돌리면 남의 변경이 빠진다. 제목이 같을 수 있어 master의 본줄기에 있는지도 본다
  const [원제목, 부모들] = git(root, ['log', '-1', '--format=%s%x00%P', 커밋]).split('\0');
  if (부모들.includes(' ')) {
    const 본줄기 = git(root, ['log', '--first-parent', '--format=%H%x00%P%x00%s', `${커밋}^1..${바탕}`]).split('\n').map((x) => x.split('\0'));
    // 바깥: 확인하는 사이 master가 움직여 문지기가 이 커밋을 한 번 더 합쳐 넣은 커밋. master에 바로 얹힌 것은 그쪽이다
    if (!원제목.startsWith('합침: ') || !본줄기.some(([c]) => c === 커밋)) return { 두갈래: 부모들.split(' '), 바깥: 본줄기.find(([, 부모, 말]) => 말?.startsWith('합침: ') && 부모.split(' ')[1] === 커밋)?.[0] || null };
  }
  const 바뀐 = 바뀐파일(root, `${커밋}^1`, 커밋).map((x) => x.경로);
  // 무엇이 기록인지는 부른 작업본이 아니라 되돌릴 바탕에 적힌 대로 가른다. 가지마다 답이 다르면 안 된다
  const 칸 = git(root, ['check-attr', '--source', 바탕, '--stdin', '-z', 'merge'], { input: 바뀐.map((p) => `${p}\0`).join('') }).split('\0');
  const 규칙 = 돌리기('git', ['cat-file', 'blob', `${바탕}:.github/workflows/syntax-check.yml`], { cwd: root, 허용: null });
  const 기록인가 = require('./관련시험.js').기록경로판정(root, 규칙.status === 0 ? 규칙.stdout : null);
  const 둔것 = 바뀐.filter((p, i) => 칸[i * 3 + 2] === 'union' || 기록인가(p));
  if (바뀐.length && 둔것.length === 바뀐.length) return { 기록뿐: true };
  let 앞 = `${커밋}^1`;
  if (둔것.length) {
    // 앞 판에서 기록만 이 커밋의 것으로 바꾼 판을 만들어 견준다. 그러면 기록에는 되돌릴 변화가 없다
    const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-revert-')), env = { ...process.env, GIT_INDEX_FILE: path.join(폴더, 'index') };
    try {
      git(root, ['read-tree', 앞], { env });
      const 날 = git(root, ['diff-tree', '-r', '-z', '--no-renames', '--raw', 앞, 커밋]).split('\0'), 줄들 = [];
      for (let i = 0; i + 1 < 날.length; i += 2) if (둔것.includes(날[i + 1])) { const [, 모드, , 새] = 날[i].split(' '); 줄들.push(`${/^0+$/.test(새) ? 0 : 모드} ${새}\t${날[i + 1]}\0`); }
      git(root, ['update-index', '-z', '--index-info'], { env, input: 줄들.join('') });
      앞 = git(root, ['commit-tree', git(root, ['write-tree'], { env }), '-m', '되돌리기 준비']);
    } finally { fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 3 }); }
  }
  const r = 돌리기('git', ['merge-tree', '--write-tree', '--name-only', '--no-messages', '-z', `--merge-base=${커밋}`, 바탕, 앞], { cwd: root, 허용: [0, 1] });
  const 나온 = r.stdout.split('\0').filter(Boolean);
  if (r.status === 1) return { 충돌: [...new Set(나온.slice(1))] };
  if (나온[0] === git(root, ['rev-parse', `${바탕}^{tree}`])) return { 없음: true };
  return { 커밋: git(root, ['commit-tree', 나온[0], '-p', 바탕, '-m', 메시지]), 둔것 };
}

async function 커밋(o) {
  if (!o.말[0]) throw new 멈춤('되돌릴 커밋을 준다: node tools/되돌리기.js 커밋 <커밋>', 2);
  const root = git(process.cwd(), ['rev-parse', '--show-toplevel']);
  const 바탕 = 받기(root);
  const 대상 = git(root, ['rev-parse', '--verify', `${o.말[0]}^{commit}`]);
  if (돌리기('git', ['merge-base', '--is-ancestor', 대상, 바탕], { cwd: root, 허용: [0, 1] }).status !== 0) throw new 멈춤(`master에 들어간 커밋이 아니다: ${o.말[0]}`, 2);
  const 제목 = `되돌림: ${git(root, ['log', '-1', '--format=%s', 대상])}`;
  const r = 되돌린커밋(root, 바탕, 대상, `${제목}\n\n${대상}을 되돌린다.`);
  if (r.없음) { console.log('이미 되돌려져 있다'); return 0; }
  if (r.기록뿐) { console.log('기록만 고친 커밋이다. 기록은 되돌리지 않는다. 틀린 줄이 있으면 그 줄을 고쳐 바로올리기로 올린다'); return 2; }
  if (r.두갈래) {
    console.log(`두 갈래를 합친 커밋이라 어느 쪽을 뺄지 여기서 정하지 않는다. 원인 커밋 하나를 알면 그 커밋을 준다\n${r.두갈래.map((c, i) => `  ${i + 1}쪽: ${git(root, ['log', '-1', '--format=%h %s', c])}`).join('\n')}`);
    console.log(r.바깥 ? `  → 이 커밋은 master에 ${짧게(r.바깥)}로 들어갔다. 그 변경을 통째로 빼려면: node tools/되돌리기.js 커밋 ${짧게(r.바깥)}`
      : '  → 통째로 빼야 하면 자기 가지에서 git revert -m <남길 쪽 번호> <커밋>으로 되돌려, 바뀐 파일을 확인한 뒤 node tools/문지기.js 올리기로 보낸다');
    return 3;
  }
  if (r.충돌) {
    console.log(`그 뒤에 같은 곳을 고친 변경이 있어 저절로 되돌리지 못한다: ${r.충돌.join(', ')}`);
    console.log('  → 자기 가지에서 git revert로 되돌리며 겹친 곳을 고르고, 커밋한 뒤 node tools/문지기.js 올리기로 보낸다');
    return 3;
  }
  if (r.둔것.length) console.log(`기록 ${r.둔것.length}개는 그대로 둔다: ${r.둔것.slice(0, 5).join(', ')}. 되돌렸다는 한 줄은 따로 적는다`);
  return 보내기({ root, 내: r.커밋, 이름: `revert-${짧게(대상)}`, 제목, 기다림: o.기다림 });
}

// ── 명령줄 ──────────────────────────────────────────────────────────────────

const 안내 = `무엇을 되돌리나
  홈페이지 [--커밋 <공개 커밋>] [--새파일도]   synk.im. 그 공개가 바꾼 파일을 그 전에 나가 있던 판으로. 준비 1분, 반영 2~4분
  앱스크립트 [--버전 <번호>]        Apps Script 웹앱. 이미 만들어 둔 앞 버전으로. 몇 초
  서버 [<서비스>] [--판 <판 이름>]   Cloud Run. 이미 떠 있던 앞 판으로. 몇 초
  커밋 <커밋> [--기다림]            master의 커밋 하나. 문지기를 지나 합쳐진다
회사 서버, PC 앱, 유학 앱은 docs/_ops/배포와_되돌리기.md를 본다`;
const 명령들 = { 홈페이지: [0, '커밋', '새파일도'], 앱스크립트: [0, '버전'], 서버: [1, '판'], 커밋: [1, '기다림'] };

async function main(argv = process.argv.slice(2)) {
  if (!argv.length) { console.log(안내); return 0; }
  const o = 인자읽기(argv, 명령들, 안내);
  return { 홈페이지, 앱스크립트, 서버, 커밋 }[o.명령](o);
}

module.exports = { 나간판들, 홈페이지준비, 공개인자, 웹앱버전, 앞버전고르기, 되돌린커밋, 명령들, main };

if (require.main === module) main().then((c) => { process.exitCode = c; }, (e) => { console.error(e instanceof 멈춤 ? e.message : e.stack || e.message); process.exitCode = e.코드 || 1; });
