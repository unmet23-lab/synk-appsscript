// 검수가 쓰는 버려도 되는 사본. 저장소의 객체만 빌려 읽는 독립 저장소라서, 검수자가 무엇을 해도 작업본의 가지, 보관함, 색인에 닿지 않는다.
// 바뀐 앱과 tools, tests, packages만 꺼내고(보통 6천 파일), 검수가 닫힐 때까지 같은 사본을 다시 쓴다.
// node_modules는 이음(정션)으로 걸고, 지우기 전에 반드시 이음부터 끊는다.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const 윈도 = process.platform === 'win32';
export const 슬래시 = (p) => String(p || '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '').normalize('NFC');
const 큰새파일 = 5 * 1024 * 1024; // 아직 git에 없는 파일이 이보다 크면 검수 판에 넣지 않는다

export function git(자리, 인자, { env = {}, input, 봐줌 = false } = {}) {
  const 환경 = { ...process.env, LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0' };
  for (const k of Object.keys(환경)) if (/^GIT_(DIR|WORK_TREE|INDEX_FILE|PREFIX|COMMON_DIR|OBJECT_DIRECTORY)$/.test(k)) delete 환경[k];
  const r = spawnSync('git', ['-c', 'core.quotepath=false', '-c', 'core.hooksPath=/dev/null', ...인자],
    { cwd: 자리, input, encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 28, env: { ...환경, ...env } });
  if (r.status !== 0 && !봐줌) throw new Error(`git ${인자.slice(0, 2).join(' ')} 실패: ${String(r.stderr || r.error?.message).trim().split('\n').slice(-2).join(' ')}`);
  return r.status === 0 ? r.stdout : '';
}
const 목록 = (글) => 글.split('\0').filter(Boolean).map((p) => p.normalize('NFC'));
const 그대로 = (경로들) => 경로들.map((p) => `:(literal)${p}`);

export const 저장소뿌리 = (자리) => path.resolve(git(자리, ['rev-parse', '--show-toplevel']).trim());
const 아는것 = new Map();
const 공용git = (뿌리) => { if (!아는것.has(뿌리)) 아는것.set(뿌리, path.resolve(git(뿌리, ['rev-parse', '--path-format=absolute', '--git-common-dir']).trim())); return 아는것.get(뿌리); };
export const 공용뿌리 = (뿌리) => path.dirname(공용git(뿌리));
export const 커밋찾기 = (뿌리, 이름) => git(뿌리, ['rev-parse', '--verify', '--quiet', `${이름}^{commit}`], { 봐줌: true }).trim();
export const 나무 = (뿌리, 커밋) => git(뿌리, ['rev-parse', `${커밋}^{tree}`]).trim();

/** 커밋하지 않은 변경까지 담은 임시 커밋. 작업본의 색인은 베껴서 쓰므로 그대로다. 경로를 주면 그 경로만 담는다. */
export function 임시커밋(뿌리, 경로들 = []) {
  const [머리, 머리판, 색인글] = git(뿌리, ['rev-parse', 'HEAD', 'HEAD^{tree}', '--git-path', 'index']).trim().split('\n');
  const 안 = (p) => !경로들.length || 경로들.some((r) => p === r || p.startsWith(`${r}/`));
  const 바뀜 = git(뿌리, ['status', '--porcelain', '--no-renames', '-uall', '-z']).split('\0').filter(Boolean).map((l) => ({ 색: l[0], 경로: l.slice(3).normalize('NFC') }));
  const 담을것 = 바뀜.filter((x) => 안(x.경로) && (x.색 !== '?' || fs.lstatSync(path.join(뿌리, x.경로), { throwIfNoEntry: false })?.size <= 큰새파일)).map((x) => x.경로);
  if (!담을것.length) return 머리;
  const 색인 = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-review-')), 'index');
  const env = { GIT_INDEX_FILE: 색인 };
  const 넘기기 = (인자, 파일들) => 파일들.length && git(뿌리, [...인자, '--pathspec-from-file=-', '--pathspec-file-nul'], { env, input: 그대로(파일들).join('\0') });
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

/** 바탕과 끝 사이에 바뀐 파일 [{ 경로, 더함, 뺌 }] */
export function 바뀐파일(뿌리, 바탕, 끝, 경로들 = []) {
  return 목록(git(뿌리, ['diff', '--numstat', '-z', '--no-renames', 바탕, 끝, '--', ...그대로(경로들)])).map((줄) => {
    const [더함, 뺌, 경로] = 줄.split('\t');
    return { 경로, 더함: Number(더함) || 0, 뺌: Number(뺌) || 0 };
  });
}

export const 사본뿌리 = () => path.resolve(process.env.SYNK_REVIEW_COPIES || (윈도 && fs.existsSync('D:/SYNK-worktrees') ? 'D:/SYNK-worktrees/synk-review' : path.join(os.tmpdir(), 'synk-review')));
const 안전한자리 = (자리) => { if (path.dirname(path.resolve(자리)) !== 사본뿌리()) throw new Error(`검수 사본이 아닌 폴더는 건드리지 않는다: ${자리}`); };

/** 그 파일이 든 앱의 뿌리. package.json이 있는 가장 가까운 폴더이고, 없으면 저장소의 큰 갈래다. */
export function 앱뿌리(뿌리들, 파일) {
  for (let d = path.posix.dirname(파일); d !== '.'; d = path.posix.dirname(d)) if (뿌리들.some((r) => fs.existsSync(path.join(r, d, 'package.json')))) return d;
  const 토막 = 파일.split('/').slice(0, -1);
  return 토막.slice(0, 토막[0] === 'docs' ? 3 : 토막[0] === 'experiences' ? 2 : 1).join('/');
}

const 꺼냄파일 = (자리) => path.join(자리, '.git', 'info', 'sparse-checkout');
const 무늬 = (폴더) => `/${폴더.replace(/[[\]*?!\\#]/g, '\\$&')}/`;
/** 사본에 꺼내 둔 폴더. 검수자가 더 꺼낸 것까지 들어 있어, 나중에 사본을 다시 열 때 그대로 쓴다. */
export const 꺼낸폴더 = (자리) => fs.readFileSync(꺼냄파일(자리), 'utf8').split('\n').filter((l) => /^\/.+\/$/.test(l) && l !== '/*/').map((l) => l.slice(1, -1).replace(/\\(.)/g, '$1'));
function 꺼내기(자리, 폴더들) {
  fs.mkdirSync(path.dirname(꺼냄파일(자리)), { recursive: true });
  fs.writeFileSync(꺼냄파일(자리), `${['/*', '!/*/', ...폴더들.map(무늬)].join('\n')}\n`);
}

/** 바뀐 파일에서 상대 경로로 닿는 곳 가운데 사본에 없는 파일 */
function 빠진파일(자리, 커밋, 파일들) {
  const 본 = new Set(), 줄 = 파일들.filter((p) => /\.[cm]?[jt]sx?$/.test(p)), 빠짐 = new Set();
  while (줄.length && 본.size < 400) {
    const p = 줄.shift();
    if (본.has(p)) continue;
    본.add(p);
    let 글; try { 글 = fs.readFileSync(path.join(자리, p), 'utf8'); } catch { continue; }
    for (const [, 대상] of 글.matchAll(/(?:require\(|from|import\(|import)\s*['"](\.\.?\/[^'"]+)['"]/g)) {
      const 곳 = path.posix.normalize(path.posix.join(path.posix.dirname(p), 대상));
      if (곳.startsWith('..')) continue;
      const 있음 = ['', '.js', '.cjs', '.mjs', '.ts', '.json', '/index.js'].map((x) => 곳 + x).find((x) => fs.statSync(path.join(자리, x), { throwIfNoEntry: false })?.isFile());
      if (있음) 줄.push(있음); else 빠짐.add(곳);
    }
  }
  return 목록(빠짐.size ? git(자리, ['ls-tree', '-r', '--name-only', '-z', 커밋, '--', ...빠짐]) : '');
}

function 이음끊기(폴더) {
  for (const x of fs.readdirSync(폴더, { withFileTypes: true })) {
    const p = path.join(폴더, x.name);
    if (x.isSymbolicLink()) { try { fs.unlinkSync(p); } catch { fs.rmdirSync(p); } } else if (x.isDirectory()) 이음끊기(p);
  }
}

/** 사본을 그 커밋에 맞춘다. 재현 시험과 검수 자료는 두고, 검수자가 제품 폴더에 남긴 것은 걷는다. */
export function 사본맞추기(자리, 커밋) {
  안전한자리(자리);
  fs.rmSync(path.join(자리, '.git', 'index.lock'), { force: true }); // 도중에 끊긴 검수자가 남긴 것
  git(자리, ['checkout', '--detach', '--force', '--quiet', 커밋]);
  for (const p of 목록(git(자리, ['ls-files', '-o', '--exclude-standard', '-z']))) if (!/^(?:재현|검수자료)\//.test(p)) fs.rmSync(path.join(자리, p), { force: true });
}

/** 사본을 연다. 이미 있으면 맞추기만 한다. */
export function 사본열기({ 뿌리, 이름, 커밋, 파일들, 꺼냄 = [] }) {
  const 자리 = path.join(사본뿌리(), 이름), 공용 = 공용git(뿌리), 뿌리들 = [뿌리, path.dirname(공용)];
  if (fs.existsSync(꺼냄파일(자리))) { 사본맞추기(자리, 커밋); return 자리; }
  사본닫기(자리);
  fs.mkdirSync(자리, { recursive: true });
  git(자리, ['init', '-q', '--template=', '.']);
  fs.mkdirSync(path.join(자리, '.git', 'objects', 'info'), { recursive: true });
  fs.writeFileSync(path.join(자리, '.git', 'objects', 'info', 'alternates'), `${슬래시(path.join(공용, 'objects'))}\n`);
  const 줄끝 = git(뿌리, ['config', '--get', 'core.autocrlf'], { 봐줌: true }).trim() || 'false';
  fs.appendFileSync(path.join(자리, '.git', 'config'), `[core]\n\tautocrlf = ${줄끝}\n\tlongpaths = true\n\tquotepath = false\n\tsparseCheckout = true\n\tsparseCheckoutCone = false\n[gc]\n\tauto = 0\n[user]\n\tname = synk-review\n\temail = review@localhost\n`);
  const 폴더들 = new Set(['tools', 'tests', 'packages', ...꺼냄, ...파일들.map((p) => 앱뿌리(뿌리들, p)).filter(Boolean)]);
  꺼내기(자리, [...폴더들]);
  git(자리, ['checkout', '--detach', '--force', '--quiet', 커밋]);
  const 더 = 빠진파일(자리, 커밋, 파일들).map((p) => 앱뿌리(뿌리들, p)).filter((d) => d && !폴더들.has(d));
  if (더.length) { 더.forEach((d) => 폴더들.add(d)); 꺼내기(자리, [...폴더들]); git(자리, ['read-tree', '-mu', 'HEAD']); }
  for (const 앱 of ['', ...폴더들]) {
    const 곳 = path.join(자리, 앱, 'node_modules');
    if (!fs.existsSync(path.join(자리, 앱)) || fs.lstatSync(곳, { throwIfNoEntry: false })) continue;
    const 원본 = 뿌리들.map((r) => path.join(r, 앱, 'node_modules')).find((p) => fs.existsSync(p));
    if (원본) fs.symlinkSync(fs.realpathSync.native(원본), 곳, 윈도 ? 'junction' : 'dir');
  }
  return 자리;
}

/** 사본을 치운다. 이음을 모두 끊은 뒤에만 지우고, 남이 쥐고 있어 못 지우면 이름을 바꿔 두어 다음 사본을 막지 않는다. */
export function 사본닫기(자리) {
  안전한자리(자리);
  if (!fs.existsSync(자리)) return;
  이음끊기(자리);
  try { fs.rmSync(자리, { recursive: true, force: true, maxRetries: 4, retryDelay: 250 }); } catch { fs.renameSync(자리, `${자리}.버림-${process.pid}-${Date.now()}`); }
}
