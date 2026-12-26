// 검수가 쓰는 버려도 되는 사본. 저장소의 객체만 빌려 읽는 독립 저장소라서, 검수자가 무엇을 해도 작업본의 가지, 보관함, 색인에 닿지 않는다.
// 바뀐 앱과 tools, tests, packages만 꺼내고(보통 6천 파일), 검수가 닫힐 때까지 같은 사본을 다시 쓴다.
// 깔린 꾸러미는 하나씩 이음(정션)으로 걸고, 지우기 전에 반드시 이음부터 끊는다. 표식이 없는 폴더는 남의 것이라 건드리지 않는다.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const 윈도 = process.platform === 'win32';
/** 한글 이름은 자모가 풀린 꼴로도 적힌다. 견줄 때만 맞추고, git과 파일에는 적힌 그대로 준다. */
export const 맞춤 = (p) => p.normalize('NFC');
export const 슬래시 = (p) => 맞춤(String(p || '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, ''));
const 큰새파일 = 5 * 1024 * 1024; // 아직 git에 없는 파일이 이보다 크면 검수 판에 넣지 않는다
const 기다리기 = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** 다른 프로그램이 잠깐 쥐고 있어 막힌 것이면 조금 뒤 다시 한다. 열 번이면 1초, 스무 번이면 3초 남짓이다. */
export function 되풀이(할일, 번 = 10) {
  for (let i = 1; ; i++) { try { return 할일(); } catch (e) { if (i > 번 || !/^(?:EPERM|EACCES|EBUSY|EPIPE|EIO)$/.test(e.code)) throw e; 기다리기(Math.min(250, 20 * i)); } }
}
/** 이름을 바꾼다. 윈도에서는 남이 그 파일을 읽기만 하고 있어도 막힌다. */
export const 이름바꾸기 = (앞, 뒤, 번 = 20) => 되풀이(() => fs.renameSync(앞, 뒤), 번);

export function git(자리, 인자, { env = {}, input, 봐줌 = false } = {}) {
  const 환경 = { ...process.env, LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' }; // 읽기만 하는 명령이 작업본의 색인을 다시 쓰지 않게
  for (const k of Object.keys(환경)) if (/^GIT_(DIR|WORK_TREE|INDEX_FILE|PREFIX|COMMON_DIR|OBJECT_DIRECTORY)$/.test(k)) delete 환경[k];
  const r = spawnSync('git', ['-c', 'core.quotepath=false', '-c', 'core.hooksPath=/dev/null', ...인자],
    { cwd: 자리, input, encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 28, env: { ...환경, ...env } });
  if (r.status !== 0 && !봐줌) throw new Error(`git ${인자.slice(0, 2).join(' ')} 실패: ${String(r.stderr || r.error?.message).trim().split('\n').slice(-2).join(' ')}`);
  return r.status === 0 ? r.stdout : '';
}
const 목록 = (글) => 글.split('\0').filter(Boolean);
/** 이 경로들 안에 든 파일인가. 경로를 안 주면 모두 든 것이다. */
export const 안에든 = (경로들) => { const 곳들 = 경로들.map(맞춤); return (p) => !곳들.length || 곳들.some((r) => 맞춤(p) === r || 맞춤(p).startsWith(`${r}/`)); };

export const 저장소뿌리 = (자리) => path.resolve(git(자리, ['rev-parse', '--show-toplevel']).trim());
const 아는것 = new Map();
const 공용git = (뿌리) => { if (!아는것.has(뿌리)) 아는것.set(뿌리, path.resolve(git(뿌리, ['rev-parse', '--path-format=absolute', '--git-common-dir']).trim())); return 아는것.get(뿌리); };
export const 공용뿌리 = (뿌리) => path.dirname(공용git(뿌리));
export const 커밋찾기 = (뿌리, 이름) => git(뿌리, ['rev-parse', '--verify', '--quiet', `${이름}^{commit}`], { 봐줌: true }).trim();
export const 나무 = (뿌리, 커밋) => git(뿌리, ['rev-parse', `${커밋}^{tree}`]).trim();

/** 커밋하지 않은 변경까지 담은 임시 커밋. 작업본의 색인은 베껴서 쓰므로 그대로다. 경로를 주면 그 경로만 담는다. */
export function 임시커밋(뿌리, 경로들 = []) {
  const [머리, 머리판, 색인글] = git(뿌리, ['rev-parse', 'HEAD', 'HEAD^{tree}', '--git-path', 'index']).trim().split('\n'), 안 = 안에든(경로들);
  const 바뀜 = 목록(git(뿌리, ['status', '--porcelain', '--no-renames', '-uall', '-z'])).map((l) => ({ 색: l[0], 경로: l.slice(3) }));
  const 담을것 = 바뀜.filter((x) => 안(x.경로) && (x.색 !== '?' || fs.lstatSync(path.join(뿌리, x.경로), { throwIfNoEntry: false })?.size <= 큰새파일)).map((x) => x.경로);
  if (!담을것.length) return 머리;
  const 색인 = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-review-')), 'index');
  const env = { GIT_INDEX_FILE: 색인 };
  const 넘기기 = (인자, 파일들) => 파일들.length && git(뿌리, [...인자, '--pathspec-from-file=-', '--pathspec-file-nul'], { env, input: 파일들.map((p) => `:(literal)${p}`).join('\0') });
  try {
    const 원본 = path.resolve(뿌리, 색인글), { atime, mtime } = fs.statSync(원본);
    fs.copyFileSync(원본, 색인);
    fs.utimesSync(색인, atime, mtime); // git은 색인의 때로 「방금 바뀐 파일」을 가린다
    넘기기(['reset', '-q', 'HEAD'], 바뀜.filter((x) => !안(x.경로) && !' ?'.includes(x.색)).map((x) => x.경로)); // 남이 올려 둔 것
    넘기기(['add', '-A', '--sparse'], 담을것);
    const 판 = git(뿌리, ['write-tree'], { env }).trim();
    if (판 === 머리판) return 머리;
    const 이름 = { GIT_AUTHOR_NAME: 'synk-review', GIT_AUTHOR_EMAIL: 'review@localhost', GIT_COMMITTER_NAME: 'synk-review', GIT_COMMITTER_EMAIL: 'review@localhost' };
    return git(뿌리, ['commit-tree', 판, '-p', 머리, '-m', '검수용 임시 판'], { env: 이름 }).trim();
  } finally { fs.rmSync(path.dirname(색인), { recursive: true, force: true }); }
}

/** 바탕과 끝 사이에 바뀐 파일 [{ 경로, 더함, 뺌 }]. 경로를 주면 그 안의 것만이다. */
export function 바뀐파일(뿌리, 바탕, 끝, 경로들 = []) {
  const 곳들 = [...new Set(경로들.flatMap((p) => [p, 맞춤(p), p.normalize('NFD')]))].map((p) => `:(literal)${p}`);
  return 목록(git(뿌리, ['diff', '--numstat', '-z', '--no-renames', 바탕, 끝, '--', ...(곳들.join(' ').length < 20_000 ? 곳들 : [])])).map((줄) => { // 너무 길면 명령줄에 안 들어가므로 모두 받아 거른다
    const [더함, 뺌, 경로] = 줄.split('\t');
    return { 경로, 더함: Number(더함) || 0, 뺌: Number(뺌) || 0 };
  }).filter((f) => 안에든(경로들)(f.경로));
}

export const 사본뿌리 = () => path.resolve(process.env.SYNK_REVIEW_COPIES || (윈도 && fs.existsSync('D:/SYNK-worktrees') ? 'D:/SYNK-worktrees/synk-review' : path.join(os.tmpdir(), 'synk-review')));
const 안전한자리 = (자리) => { if (path.dirname(path.resolve(자리)) !== 사본뿌리()) throw new Error(`검수 사본이 아닌 폴더는 건드리지 않는다: ${자리}`); };
/** 이 도구가 만든 사본이라는 표식. 꾸러미와 앱을 찾을 원본 자리도 적어 둔다. */
const 표식 = (자리) => path.join(자리, '.git', 'synk-review.json'), 버림꼴 = /\.버림-\d+-\d+$/;
const 원본들 = (자리) => { try { return JSON.parse(fs.readFileSync(표식(자리), 'utf8')).뿌리들; } catch { return null; } };
export const 우리사본인가 = (자리) => 버림꼴.test(자리) || Boolean(원본들(자리));

/** 그 파일이 든 앱의 뿌리. package.json이 있는 가장 가까운 폴더이고, 없으면 저장소의 큰 갈래다.
 * 문서 더미는 통째로 펴면 4GB가 넘으므로, 얕은 자리의 글은 그 폴더 바로 아래 파일만 꺼낸다(끝에 별표). */
export function 앱뿌리(뿌리들, 파일) {
  for (let d = path.posix.dirname(파일); d !== '.'; d = path.posix.dirname(d)) if (뿌리들.some((r) => fs.existsSync(path.join(r, d, 'package.json')))) return d;
  const 토막 = 파일.split('/').slice(0, -1);
  if (토막[0] === 'docs' && 토막.length < 3 && /\.(?:md|txt|csv|jsonl?)$/i.test(파일)) return `${토막.join('/')}/*`;
  return 토막.slice(0, 토막[0] === 'docs' ? 3 : 토막[0] === 'experiences' ? 2 : 1).join('/');
}

const 꺼냄파일 = (자리) => path.join(자리, '.git', 'info', 'sparse-checkout');
const 바로아래만 = (폴더) => 폴더.endsWith('/*');
const 무늬 = (폴더) => { const 글 = 폴더.replace(/\/\*$/, '').replace(/[[\]*?!\\#]/g, '\\$&'); return 바로아래만(폴더) ? `/${글}/*\n!/${글}/*/` : `/${글}/`; };
/** 사본에 꺼내 둔 폴더. 검수자가 더 꺼낸 것까지 들어 있어, 나중에 사본을 다시 열 때 그대로 쓴다. */
export const 꺼낸폴더 = (자리) => fs.readFileSync(꺼냄파일(자리), 'utf8').split('\n').filter((l) => /^\/.+\/\*?$/.test(l) && l !== '/*/').map((l) => l.slice(1).replace(/\/$/, '').replace(/\\(.)/g, '$1'));
function 꺼내기(자리, 폴더들) {
  fs.mkdirSync(path.dirname(꺼냄파일(자리)), { recursive: true });
  const 차례 = [...폴더들].sort((a, b) => 바로아래만(b) - 바로아래만(a) || a.length - b.length); // 뒤에 적은 것이 이긴다. 안쪽을 빼는 줄이 먼저, 얕은 것부터
  fs.writeFileSync(꺼냄파일(자리), `${['/*', '!/*/', ...차례.map(무늬)].join('\n')}\n`);
}
/** 아직 안 꺼낸 폴더만 지금 판으로 들인다. */
function 들이기(자리, 폴더들) {
  const 옛 = 꺼낸폴더(자리), 더 = [...new Set(폴더들)].filter((d) => d && !옛.includes(d) && !/(?:^|\/)(?:\.\.|\.git|node_modules)(?:\/|$)/.test(d)); // 꾸러미 안쪽은 원본으로 이어진 자리다
  if (!더.length) return;
  꺼내기(자리, [...옛, ...더]);
  git(자리, ['read-tree', '-mu', 'HEAD']);
}

/**
 * 바뀐 코드가 글자로 적어 부르는 곳 가운데 사본에 없는 파일. 상대 경로는 부르는 꼴(require, import, new URL, createRequire)을 가리지 않고 닿는 파일까지 따라간다.
 * 시험은 path.join(뿌리, 'docs', '표.json')처럼 저장소 뿌리에서 적은 것도 본다. 폴더를 적었으면 그 앱을 꺼내되, docs/마케팅 같은 큰 갈래째는 4GB가 딸려 오므로 뺀다.
 */
function 빠진파일(자리, 커밋, 파일들) {
  const 본 = new Set(), 줄 = 파일들.filter((p) => /\.[cm]?[jt]sx?$/.test(p)), 시험 = new Set(줄.filter((p) => /\.test\.[cm]?[jt]s$/.test(p))), 빠짐 = new Set();
  while (줄.length && 본.size < 400) {
    const p = 줄.shift();
    if (본.has(p)) continue;
    본.add(p);
    let 글; try { 글 = fs.readFileSync(path.join(자리, p), 'utf8'); } catch { continue; }
    for (const [, 대상] of 글.matchAll(/(?:\(|from|import)\s*['"`](\.\.?\/[^'"`\n]+)['"`]/g)) {
      const 곳 = path.posix.normalize(path.posix.join(path.posix.dirname(p), 대상));
      if (곳.startsWith('..')) continue;
      const 후보 = ['', '.js', '.cjs', '.mjs', '.ts', '.json', '/index.js'].map((x) => 곳 + x), 있음 = 후보.find((x) => fs.statSync(path.join(자리, x), { throwIfNoEntry: false })?.isFile());
      if (있음) 줄.push(있음); else 후보.forEach((x) => 빠짐.add(x));
    }
    if (시험.has(p)) for (const [적힌] of 글.matchAll(/(['"`])[^'"`\n$]+\1(?:\s*,\s*(['"`])[^'"`\n$]+\2)*/g)) {
      const 토막 = [...적힌.matchAll(/(['"`])([^'"`\n$]+)\1/g)].map((m) => m[2]);
      for (const x of [토막.join('/'), ...토막]) 빠짐.add(path.posix.normalize(x).replace(/^(?:\.\.\/)+/, ''));
    }
  }
  const 곳들 = [...빠짐].map((p) => p.replace(/\/$/, '')).filter((p) => p.includes('/') && !fs.existsSync(path.join(자리, p)));
  const 꼴 = 곳들.length ? git(자리, ['cat-file', '--batch-check=%(objecttype)'], { input: 곳들.map((p) => `${커밋}:${p}\n`).join('') }).split('\n') : [];
  return 곳들.flatMap((p, i) => (꼴[i] === 'blob' ? [p] : 꼴[i] === 'tree' && p.split('/').length > (p.startsWith('docs/') ? 2 : 1) ? [`${p}/x`] : []));
}

/** 폴더 안의 것. 검수자의 샌드박스 계정이 만든 폴더 가운데는 그 계정만 열 수 있는 것이 있다. 지우기도 그 안에는 못 들어가므로 빈 것으로 본다. */
const 안의것 = (곳) => { try { return fs.readdirSync(곳, { withFileTypes: true }); } catch { return []; } };
/** 그 자리와 안쪽의 이음을 모두 끊는다. 이음 너머의 원본은 건드리지 않는다. */
function 이음끊기(곳) {
  const 상태 = fs.lstatSync(곳, { throwIfNoEntry: false });
  if (상태?.isSymbolicLink()) { try { fs.unlinkSync(곳); } catch { fs.rmdirSync(곳); } } else if (상태?.isDirectory()) for (const x of 안의것(곳)) if (x.isSymbolicLink() || x.isDirectory()) 이음끊기(path.join(곳, x.name));
}
/** 이음을 모두 따라간 진짜 자리가 그 폴더 안인가. 밖이면 원본 작업본이나 옆 사본의 것이다. */
const 진짜안 = (곳, 폴더) => { try { const [p, d] = [곳, 폴더].map((x) => fs.realpathSync.native(x)); return p === d || p.startsWith(d + path.sep); } catch { return false; } };
/**
 * 지울 수 있는 것은 모두 지운다 → 다 지웠나. 하나가 막혀도 나머지는 남기지 않고, 남이 잠깐 쥔 것이면 조금 뒤 다시 지운다.
 * 하나씩 지울 때는 lstat으로 본 진짜 폴더 안으로만 들어간다. 아직 끊기지 않은 이음을 따라가면 원본 꾸러미가 지워진다.
 */
function 걷기(곳, 더 = 4) {
  if (!진짜안(path.dirname(곳), 사본뿌리())) throw new Error(`검수 사본 밖은 지우지 않는다: ${곳}`);
  이음끊기(곳);
  const 지우기 = (p) => {
    try { fs.rmSync(p, { recursive: true, force: true, retryDelay: 0 }); return true; } catch { /* 하나가 막히면 rm은 거기서 그친다 */ }
    if (fs.lstatSync(p, { throwIfNoEntry: false })?.isDirectory()) for (const x of 안의것(p)) 지우기(path.join(p, x.name));
    try { fs.rmdirSync(p); return true; } catch { return false; }
  };
  for (let i = 1; !지우기(곳); i++) { if (i > 더) return false; 기다리기(250 * i); }
  return true;
}
let 버린때 = 0;
const 버림이름 = (자리) => `${자리}.버림-${process.pid}-${버린때 = Math.max(Date.now(), 버린때 + 1)}`;
const 못치움 = new Set();
/**
 * 사본 안의 것을 치운다 → 치웠나. 지우지 못한 것이 남으면 통째로 사본 밖으로 옮긴다. 못 여는 폴더도 그것이 든 부모째로는 옮겨진다.
 * 사본은 검수 한 번에 네 번 넘게 맞추므로, 기다려 보고도 못 치운 곳은 이 프로세스에서 다시 기다리지 않는다.
 */
function 치우기(자리, 곳) {
  const 번 = 못치움.has(곳) ? 0 : 3;
  try { if (!걷기(곳, 번)) 이름바꾸기(곳, 버림이름(자리), 3 * 번); return true; } catch { 못치움.add(곳); return false; }
}
/** 사본 안의 폴더 하나를 비운다. 치우지 못했으면 앞에서 쓴 파일이 남지 않았을 때만 그대로 쓴다. */
export function 비우기(자리, 이름) {
  const 곳 = path.join(자리, 이름), 파일남음 = (p) => 안의것(p).some((x) => (x.isDirectory() ? 파일남음(path.join(p, x.name)) : true));
  if (!치우기(자리, 곳) && 파일남음(곳)) throw new Error(`앞에서 쓴 파일을 남이 쥐고 있어 비우지 못했다: ${곳}`);
  fs.mkdirSync(곳, { recursive: true });
}
/** 폴더를 베끼고 베끼지 못한 것을 돌려준다. 안쪽의 못 여는 폴더나 남이 쥔 파일 하나 때문에 나머지를 잃지 않는다. 그 폴더를 아예 못 읽으면 던진다. */
export function 베끼기(에서, 로) {
  const 안 = 되풀이(() => fs.readdirSync(에서, { withFileTypes: true }), 3); // 잠긴 폴더는 기다려도 열리지 않으므로 짧게만 본다
  fs.mkdirSync(로, { recursive: true });
  return 안.flatMap((x) => {
    const 앞 = path.join(에서, x.name), 뒤 = path.join(로, x.name);
    try { return x.isDirectory() ? 베끼기(앞, 뒤) : (되풀이(() => fs.cpSync(앞, 뒤, { recursive: true })), []); } catch { return [앞]; }
  });
}
/** 원본에 깔린 꾸러미를 앱마다 하나씩 이어 준다. node_modules 자체는 사본의 것이라, 빌드 캐시가 원본을 덮어쓰지 않고 다음 판으로 넘어가지도 않는다. */
function 꾸러미잇기(자리) {
  for (const 앱 of ['', ...꺼낸폴더(자리)]) {
    const 곳 = path.join(자리, 앱, 'node_modules'), 원본 = 진짜안(path.join(자리, 앱), 자리) && 원본들(자리).map((r) => path.join(r, 앱, 'node_modules')).find((p) => fs.existsSync(p));
    if (!원본) continue;
    if (fs.lstatSync(곳, { throwIfNoEntry: false })?.isSymbolicLink()) 이음끊기(곳); // 통째로 이어진 것을 두면 아래에서 원본을 걷게 된다
    fs.mkdirSync(곳, { recursive: true });
    const 이은것 = new Set();
    for (const x of fs.readdirSync(곳, { withFileTypes: true })) if (x.isSymbolicLink() || !치우기(자리, path.join(곳, x.name))) 이은것.add(x.name);
    for (const x of fs.readdirSync(원본, { withFileTypes: true })) {
      if (x.isFile() || 이은것.has(x.name) || (x.name.startsWith('.') && x.name !== '.bin')) continue;
      fs.symlinkSync(fs.realpathSync.native(path.join(원본, x.name)), path.join(곳, x.name), 윈도 ? 'junction' : 'dir');
    }
  }
}

/** 검수자가 스스로 꺼낸 폴더와, 그 시험이 부르는데 사본에 없는 폴더를 지금 판으로 들인다. */
export function 더꺼내기(자리, 시험파일들) {
  let 적힌 = ''; try { 적힌 = fs.readFileSync(path.join(자리, '재현', '꺼낸폴더.txt'), 'utf8'); } catch { /* 꺼낸 것이 없다 */ }
  들이기(자리, [...적힌.split('\n').map((d) => d.trim()), ...빠진파일(자리, 'HEAD', 시험파일들).map((p) => 앱뿌리(원본들(자리), p))]);
  꾸러미잇기(자리);
}

/** 사본을 그 커밋에 맞춘다. 재현 시험과 검수 자료는 두고, 검수자가 제품 폴더에 남긴 것은 git이 무시하는 빌드 결과까지 걷는다. */
export function 사본맞추기(자리, 커밋) {
  안전한자리(자리);
  fs.rmSync(path.join(자리, '.git', 'index.lock'), { force: true }); // 도중에 끊긴 검수자가 남긴 것
  git(자리, ['checkout', '--detach', '--force', '--quiet', 커밋]);
  for (const p of 목록(git(자리, ['ls-files', '-o', '--directory', '-z']))) {
    if (!/^(?:재현|검수자료)\/|(?:^|\/)node_modules\/$/.test(p)) 치우기(자리, path.join(자리, p.replace(/\/$/, '')));
  }
  꾸러미잇기(자리);
}

/** 사본을 연다. 이미 있으면 맞추고, 그사이 는 앱만 더 꺼낸다. */
export function 사본열기({ 뿌리, 이름, 커밋, 파일들, 꺼냄 = [] }) {
  const 자리 = path.join(사본뿌리(), 이름), 공용 = 공용git(뿌리), 뿌리들 = [뿌리, path.dirname(공용)];
  const 폴더들 = [...new Set(['tools', 'tests', 'packages', ...꺼냄, ...파일들.map((p) => 앱뿌리(뿌리들, p))])].filter(Boolean);
  if (원본들(자리) && fs.existsSync(꺼냄파일(자리))) 사본맞추기(자리, 커밋);
  else {
    사본닫기(자리);
    fs.mkdirSync(path.join(자리, '.git', 'objects', 'info'), { recursive: true });
    fs.writeFileSync(표식(자리), JSON.stringify({ 뿌리들 }));
    git(자리, ['init', '-q', '--template=', '.']);
    fs.writeFileSync(path.join(자리, '.git', 'objects', 'info', 'alternates'), `${슬래시(path.join(공용, 'objects'))}\n`);
    const 줄끝 = git(뿌리, ['config', '--get', 'core.autocrlf'], { 봐줌: true }).trim() || 'false';
    fs.appendFileSync(path.join(자리, '.git', 'config'), `[core]\n\tautocrlf = ${줄끝}\n\tlongpaths = true\n\tquotepath = false\n\tsparseCheckout = true\n\tsparseCheckoutCone = false\n[gc]\n\tauto = 0\n[user]\n\tname = synk-review\n\temail = review@localhost\n`);
    꺼내기(자리, 폴더들);
    git(자리, ['checkout', '--detach', '--force', '--quiet', 커밋]);
  }
  들이기(자리, 폴더들);
  들이기(자리, 빠진파일(자리, 커밋, 파일들).map((p) => 앱뿌리(뿌리들, p)));
  꾸러미잇기(자리);
  return 자리;
}

/** 사본을 치운다. 이음을 모두 끊고 이름을 바꾼 뒤에 지워서, 남이 쥐고 있어 덜 지워져도 다음 사본을 막지 않고 나중에 알아보고 마저 치운다. */
export function 사본닫기(자리) {
  안전한자리(자리);
  if (!fs.existsSync(자리)) return;
  if (!우리사본인가(자리)) throw new Error(`검수 사본이 아닌 폴더는 건드리지 않는다: ${자리}`);
  if (버림꼴.test(자리)) { 걷기(자리, 0); return; }
  이음끊기(자리);
  const 버림 = 버림이름(자리);
  이름바꾸기(자리, 버림);
  try { 걷기(버림); } catch { /* 낡은것치우기가 다음에 치운다 */ }
}
