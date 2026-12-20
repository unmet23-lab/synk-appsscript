'use strict';
// 첫 줄 시험 시험틀 — 임시 뿌리(관문 시험)와 bare origin에 이은 작업 사본(배정 · 판정 시험), 꾸민 사전등록 · 편 폴더 · 게시 성과 줄을 만든다.
// tests/첫줄시험.test.js와 tests/LAB이야기관문.test.js가 함께 쓴다. 저장소의 실제 사전등록 · 원장 · 편 폴더는 열지 않는다.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const 셈 = require('../../tools/lib/첫줄시험셈.js');

const { 경로 } = 셈;
// 부른 쪽의 GIT_DIR이나 GIT_INDEX_FILE을 물려받으면 임시 저장소가 아니라 진짜 저장소를 건드린다
// 이 PC의 전역 · 시스템 git 설정(전역 제외 파일, 서명, 줄끝)도 물려받지 않는다
const 환경 = { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k))), GIT_AUTHOR_NAME: '시험', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: '시험', GIT_COMMITTER_EMAIL: 'test@example.invalid' };
function git(cwd, args, { 때 = null, 되나 = false } = {}) {
  const env = 때 ? { ...환경, GIT_AUTHOR_DATE: 때, GIT_COMMITTER_DATE: 때 } : 환경;
  const r = spawnSync('git', ['-c', 'core.quotepath=off', '-c', 'gc.auto=0', '-c', 'maintenance.auto=false', ...args], { cwd, encoding: 'utf8', env });
  if (!되나 && r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r;
}
const 쓰기 = (root, rel, 글) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 글); return f; };
const 임시 = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-firstline-')); t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 })); return d; };

/** D 2026-12-19에 7일을 더한 날의 다음 날 12-27(일)부터 매일 13:00과 21:00(수요일 13:00 제외) 40칸 — 장 「시험 칸」 표의 1 · 20 · 40번과 같다 */
const 칸들 = (() => {
  const out = [];
  for (let d = Date.parse('2026-12-27T00:00:00Z'); out.length < 40; d += 86400e3) {
    const 날 = new Date(d).toISOString().slice(0, 10); const 요 = 셈.요일of(날);
    for (const 시 of ['13:00', '21:00']) if (out.length < 40 && !(요 === '수' && 시 === '13:00')) out.push(`${날}(${요}) ${시}`);
  }
  return out;
})();
// 사전등록에 적은 판 차례의 해시. 도구에서 셈하지 않고 글자로 둔다 — 씨앗이나 섞는 법이 바뀌면 여기서 어긋나야 한다
const 등록해시 = 'f7efc25559decfec13b5b9d931aa2c47d49449b2a9644403cc65484b68113700';
const 값 = (덧 = {}) => ({ D: '2026-12-19', 씨앗: 20261213, 칸: 칸들, 제외: ['LAB_옛편_mn_20261223'], 차례해시: 등록해시, ...덧 });
const 사전등록글 = (v) => `# 사전등록(시험틀)\n\n본문\n\n\`\`\`첫줄시험값\n${typeof v === 'string' ? v : JSON.stringify(v, null, 2)}\n\`\`\`\n`;
const 판들 = 셈.판차례();
const 판of = (칸) => 판들[칸들.indexOf(칸)];
/** 그 판의 n번째 칸 */
const 판칸 = (판, n = 0) => 칸들.filter((k) => 판of(k) === 판)[n];

const 때 = '2026-12-16T10:00:00+09:00';
const 말 = ['어디가 아프세요?', '약 주세요'];
/** 그 단계에서 실제로 나올 수 있는 결과 줄의 값: 갈래마다 [가 편들의 값, 나 편들의 값, p] */
const 결과값 = { 멈춤: [-5, -4.5, 0.9], 계속: [-4.5, -4.5, 0.5], 채택: [-4.5, -5, 0.01], '근거 없음': [-5, -4.5, 0.9], '정하지 못함': [-4.5, -4.5, 0.5] };
function 결과줄(단계, 갈래, 덧 = {}) {
  const [가, 나, p] = 결과값[갈래] || 결과값.계속;
  const 분석편 = 칸들.slice(0, String(단계) === '끝' ? 40 : 20).map((칸, i) => ({ 편: `LAB_분석${i}_mn_20261221`, 칸, 판: 판of(칸), 값: 판of(칸) === '가' ? 가 : 나 }));
  const 수 = (판) => 분석편.filter((x) => x.판 === 판).length;
  return JSON.stringify({ 단계, 갈래, R: Math.exp(가 - 나), p, 분석수: { 가: 수('가'), 나: 수('나') }, 빠짐수: { 가: 0, 나: 0 }, 빈칸수: { 가: 0, 나: 0 }, 분석편, 조작: { 통과: true, 가: 1, 나: 0 }, 바탕: 'a'.repeat(40), ...덧 });
}
const 줄 = {
  배정: (칸, 편, 덧 = {}) => JSON.stringify({ 종류: '배정', 칸, 판: 판of(칸), 편, 때, 말, ...덧 }),
  빠짐: (편, 덧 = {}) => JSON.stringify({ 종류: '빠짐', 편, 때, 까닭: '소재를 바꿨다', ...덧 }),
  빈칸: (칸, 덧 = {}) => JSON.stringify({ 종류: '빈칸', 칸, 때, 까닭: '시간표가 바뀌었다', ...덧 }),
  결과: 결과줄,
};
const 이음 = (줄들) => 줄들.map((x) => `${x}\n`).join('');

function 기획글({ 슬롯 = 칸들[0], 제목 = '병원에서 듣는 말', 남는것 = '「어디가 아프세요?」 = Хаана өвдөж байна вэ? · 「약 주세요」', 첫말 = '간호사 「어디가 아프세요?」', 첫줄, 판 } = {}) {
  return [
    첫줄 !== undefined ? 첫줄 : `기획 · LAB · lab-instagram(@synk.mn) · 슬롯 **${슬롯}**(울란바토르 20:00) · 우리편`, '',
    `# ${제목}`, ...(판 ? [`- 첫줄시험: ${판}`] : []), '',
    '| 칸 | 내용 |', '|---|---|', `| 남는 것 | ${남는것} |`, '| 첫 2초 | 0.0초 병원 접수대, 간호사가 몽글에게 묻는다 |', '',
    '## 칸표', '', '| # | 초 | 길이 | 크기 · 샷 | 새로 일어나는 일 | 말 · 글 |', '|---|---|---|---|---|---|',
    `| 1 | 0.00–2.40 | 2.40 | 넓게 | 접수대 앞에 선 몽글 | ${첫말} |`, '| 2 | 2.40–4.80 | 2.40 | 가깝게 | 몽글이 배를 가리킨다 | 몽글 「배가 아파요」 |', '',
  ].join('\n');
}
/** 편 폴더 → 폴더 경로. o: 기획글 인자 + 글 · prep · 캡션 · 첫댓글 · 게시결과 */
function 편만들기(root, 편, o = {}) {
  const 폴더 = `${경로.편뿌리}/${편}`;
  const 원고 = `${폴더}/게시/01-ig`;
  쓰기(root, `${폴더}/기획.md`, o.글 ?? 기획글(o));
  const prep = o.prep || { 브랜드: 'LAB', 형식: '이야기', 판: [
    { 계정: 'lab-instagram', 게시글: `${원고}/캡션_ig.txt`, 첫댓글: `${원고}/첫댓글.txt` },
    { 계정: 'lab-facebook', 게시글: `${원고}/캡션_fb.txt`, ...(o.첫댓글fb === undefined ? {} : { 첫댓글: `${원고}/첫댓글_fb.txt` }) },
  ] };
  쓰기(root, `${폴더}/게시/준비.json`, JSON.stringify(prep));
  for (const [k, f] of [['캡션', '캡션_ig.txt'], ['캡션fb', '캡션_fb.txt'], ['첫댓글', '첫댓글.txt'], ['첫댓글fb', '첫댓글_fb.txt']]) if (o[k] !== undefined) 쓰기(root, `${원고}/${f}`, o[k]);
  if (o.게시결과) 쓰기(root, `${폴더}/게시/게시결과.json`, JSON.stringify(o.게시결과));
  return path.join(root, ...폴더.split('/'));
}
const 게시 = (덧 = {}) => ({ 판: [{ 계정: 'lab-instagram', 상태: '게시됨', 시각: '2026-12-27T21:00:00+09:00', ...덧 }] });
/** 게시 성과 원장 한 줄(인스타 @synk.mn). 관측 시각을 주지 않으면 그 나이만큼 지난 때다 */
const 나이날 = { '24h': 1, '72h': 3, '7d': 7 };
function 성과줄({ id, point = '7d', saves = 10, reach = 1000, publishedAt = '2026-12-27T12:00:30.000Z', observedAt = null, folder = '', metrics = {} }) {
  if (!observedAt && !나이날[point]) throw new Error(`관측 시각을 모르는 나이다: ${point}`);
  return JSON.stringify({ kind: '판정', post: `instagram:${id}`, point, url: `https://www.instagram.com/reel/${id}/`, channel: '인스타 @synk.mn', platform: 'instagram', account: 'lab-instagram', folder, publishedAt, observedAt: observedAt || new Date(Date.parse(publishedAt) + 나이날[point] * 86400e3).toISOString(), metrics: { views: 1500, saves, reach, shares: 3, ...metrics } });
}

/** git 없는 임시 뿌리 — 관문 시험용. 원장 · 결과는 줄 목록이나 글, null이면 파일을 두지 않는다 */
function 뿌리(t, { 등록 = 값(), 원장 = [], 결과 = null } = {}) {
  const root = 임시(t);
  기록쓰기(root, { 등록, 원장, 결과 });
  return root;
}
function 기록쓰기(root, { 등록, 원장, 결과 }) {
  if (등록) 쓰기(root, 경로.사전등록, 사전등록글(등록));
  const 글 = (x) => (Array.isArray(x) ? 이음(x) : x);
  if (원장 !== undefined && 원장 !== null) 쓰기(root, 경로.원장, 글(원장));
  if (결과 !== undefined && 결과 !== null) 쓰기(root, 경로.결과, 글(결과));
}
/** bare origin과 작업 사본 a. 채우기(a)로 첫 커밋에 들 파일을 더하고, 커밋 시각은 때로 정한다 */
function 저장소(t, { 등록 = 값(), 원장 = [], 결과 = null, 채우기 = null, 커밋때 = '2026-12-16T00:00:00+09:00' } = {}) {
  const base = 임시(t);
  const bare = path.join(base, 'origin.git'); const a = path.join(base, 'a');
  git(base, ['init', '-q', '--bare', '-b', 'master', bare]);
  fs.mkdirSync(a);
  git(a, ['init', '-q', '-b', 'master']);
  fs.appendFileSync(path.join(a, '.git', 'config'), `[core]\n\tautocrlf = false\n[remote "origin"]\n\turl = ${bare.split(path.sep).join('/')}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n`);
  기록쓰기(a, { 등록, 원장, 결과 });
  쓰기(a, '.gitattributes', 'docs/_ops/*.jsonl merge=union\n');
  쓰기(a, 경로.게시성과, '');
  if (채우기) 채우기(a);
  올림(a, '바탕', { 때: 커밋때, 합치기: false });
  return { base, bare, a };
}
function 사본(r, 이름 = 'b', { autocrlf = false } = {}) {
  const d = path.join(r.base, 이름);
  git(r.base, ['clone', '-q', '-c', `core.autocrlf=${autocrlf}`, r.bare, d]);
  return d;
}
/** 사본의 변경을 모두 커밋해 origin/master에 올린다 */
function 올림(root, 메시지 = '올림', { 때: t = null, 합치기 = true } = {}) {
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', 메시지], { 때: t });
  if (합치기) git(root, ['pull', '-q', '--rebase', 'origin', 'master'], { 때: t });
  git(root, ['push', '-q', 'origin', 'HEAD:master']);
}
/** 갈아 끼우는 올리기 — 그 파일만 커밋해 origin 위에 합쳐 바로 올린다 */
function 끼운올리기(root, rel, 메시지) {
  git(root, ['add', '--', rel]);
  git(root, ['commit', '-q', '-m', 메시지, '--', rel]);
  git(root, ['pull', '-q', '--rebase', '--autostash', 'origin', 'master']);
  return { ok: git(root, ['push', '-q', 'origin', 'HEAD:master'], { 되나: true }).status === 0, 글: '' };
}
const 원격글 = (r, rel) => git(r.base, ['--git-dir', r.bare, 'show', `master:${rel}`]).stdout;  // 파일이 없으면 빈 글로 읽지 않고 멈춘다
const 원격머리 = (r) => git(r.base, ['--git-dir', r.bare, 'rev-parse', 'master']).stdout.trim();

module.exports = { 등록해시, git, 쓰기, 임시, 칸들, 값, 사전등록글, 판of, 판칸, 줄, 이음, 말, 기획글, 편만들기, 게시, 성과줄, 뿌리, 저장소, 사본, 올림, 끼운올리기, 원격글, 원격머리 };
