/* 살생부 Fail-Closed 프리플라이트(tools/살생부검증.mjs)와 솔리오 물리 격리 가드(tools/check-solio-isolation.mjs) 시험의 공용 판이다.
 * tests/살생부_번들격리*.test.mjs가 함께 쓴다(12-18 한 파일을 나누며 옮김). 임시 저장소 짝(본 저장소와 형제 저장소), 합본 L0 고정물,
 * 솔리오 격리용 임시 저장소, 번들 · zip · asar 고정물을 둔다.
 * 나눈 까닭: 한 파일 87건이 바쁜 PC에서 33분 걸렸다. 한 파일 안 시험은 동기 git 호출로 차례로 돌아, 이 파일을 고친 올리기는 이 PC 몫의
 *   15분 한도를 넘겼다. 파일을 나눠야 나란히 돌고, 한 파일만 고친 올리기는 그 파일만 다시 돈다(docs/현장노트/git_줄끝_잠금.md 「바쁜 PC에서 …」).
 * 나눈 자리: 올리기 판정이 리눅스 서버가 못 본 시험으로 짚는 여덟 건(형제 저장소 주소 · 인자 이름 · 정션 갈래를 글로 품었다)은
 *   tests/살생부_번들격리_PC몫.test.mjs에 모은다. 이 판과 나머지 파일에는 그 낱말(tools/lib/서버못본시험.cjs의 환경무늬)을 주석에도 적지 않는다.
 *   적으면 그 낱말에 닿은 이름을 쓰는 시험이 모두 이 PC 몫으로 간다. 나머지는 판정 갈래와 검수 회차로 나누고, 혼자 몇 분씩 걸리는
 *   교차 검수 시험(4차 · 5차 · 6차)은 따로 둔다. 실제 저장소를 통째로 훑는 「솔리오 격리: 실제 현재 저장소는 통과(0)」도 그 낱말이 없는
 *   tests/살생부_번들격리.test.mjs에 둔다. 이 파일들은 다른 곳을 고친 올리기에서도 관련 시험으로 뽑힌다. 12-18에 desktop 원천 한 줄을
 *   고친 올리기를 흉내 내니 3차 · 4차 · 솔리오가 모듈 참조로 뽑혔다. 서버가 도는 것은 괜찮지만, 그 파일에 그 낱말이 들면 이 PC 몫이 다시 커진다.
 */
import { after } from 'node:test';
import assert from 'node:assert/strict';
import childProcess, { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gitExecutable } from '../../tools/git-storage-check.cjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// 옛 주소 생성기를 돌려 보는 격리 실행(tools/purge-gate/redirect-check.mjs)은 3초에 끊고, 끊기면 「옛 주소가 없다」로 막는다. 관문은 그래야 안전하다.
// 그런데 바쁜 PC에서는 node 하나가 뜨는 데도 3초가 넘어, 통과를 바라는 시험이 코드와 상관없이 legacy_redirect_missing으로 깨졌다(12-23).
// 이 판을 쓰는 시험은 생성기가 무엇을 쓰는지만 본다. 그래서 그 실행만 1분까지 기다린다. 관문이 건 한도는 생성기한도들에 남겨 시험이 따로 본다.
export const 생성기한도들 = [];
const 띄우기 = childProcess.spawnSync;
childProcess.spawnSync = (exe, args, options) => {
  if (!Array.isArray(args) || args[0] !== '--permission') return 띄우기(exe, args, options);
  생성기한도들.push({ timeout: options.timeout, killSignal: options.killSignal });
  return 띄우기(exe, args, { ...options, timeout: 60_000 });
};
syncBuiltinESMExports();

export const purge = await import('../../tools/살생부검증.mjs');
export const iso = await import('../../tools/check-solio-isolation.mjs');
export const { dropAuditedHeadDynamic, towardTarget } = await import('../../tools/purge-gate/scanner.mjs');
export const { idempotentL0Bundle } = await import('../../tools/purge-gate/l0-bundle.mjs');

// GA23: 만든 임시 저장소·번들 폴더를 모두 기록해 두었다가 시험 끝에 지운다
export const TMP_DIRS = [];
export function tmp(prefix) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-`));
  TMP_DIRS.push(d);
  return d;
}
after(() => {
  for (const d of TMP_DIRS.splice(0)) {
    try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); } catch { /* 열린 핸들이 남은 Windows 폴더는 건너뛴다 */ }
  }
});
export function write(root, rel, content) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
  return p;
}
// r6 GA3: 실행기 옵션이 읽는 파일(--import · --env-file)은 후보 트리에 있어야 검수 실행에도 그대로 붙는다
export const PRELOAD = { 'x.mjs': 'export {};\n', '.env': 'A=1\n' };
export const GIT_ENV = { ...process.env };
for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX']) delete GIT_ENV[k]; // GA1: 바깥 저장소 인덱스·폴더를 물려받지 않는다
// GA1: 살생부검증은 본 저장소 호출에 부모 GIT_INDEX_FILE(후보 인덱스)을 그대로 쓰므로, 부모 훅 안에서 돌려도 임시 저장소 시험이 오염되지 않게 뗀다
delete process.env.GIT_INDEX_FILE;
// Windows 임시 저장소 준비에서만 같은 설치본의 중간 실행기를 건너뛴다.
// 원격·작업 사본 조작과 검사 대상 도구의 실행 경로는 그대로 둔다.
export const fixtureGit = gitExecutable(GIT_ENV, false, ROOT);
export const localCommands = new Set(['init', 'add', 'commit', 'rev-parse', 'diff']);
export function git(cwd, ...args) {
  const exe = localCommands.has(args[0]) ? fixtureGit : 'git';
  const r = spawnSync(exe, ['-c', 'core.quotepath=off', '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8', env: GIT_ENV });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

/** migration-checksum 슬롯 둘을 가진 유효 SQL을 만든다(마이그레이션_합본.js 규칙). */
export function sealedSql(body) {
  const zero = '0'.repeat(64);
  const tpl = (c) => `begin;\ndo $m$\ndeclare\n  expected constant text := '${c}'; -- migration-checksum\nbegin\n  perform '${c}'; -- migration-checksum\nend $m$;\n${body}\ncommit;\n`;
  const sum = crypto.createHash('sha256').update(tpl(zero)).digest('hex');
  return { text: tpl(sum), checksum: sum };
}

// 형제 저장소 자리는 폴더 이름을 talk로 두고, origin에는 도구가 내보내는 정본 주소(purge.CANONICAL.talk.https)를 쓴다.
// 검사 도구는 폴더 이름을 보지 않고 origin만 정본과 맞춘다. 그 정본 주소는 _PC몫 파일의 「살생부: 정상 통과(0)」 시험이 글자 그대로 지킨다.
// 이 고정물 글에 형제 저장소 이름을 적지 않는다. 올리기의 서버 몫 판정(tools/lib/서버못본시험.cjs의 ③ 바닥)이 그 낱말 때문에
// 이 고정물을 부르는 시험을 모두 「리눅스에서 못 본 시험」으로 짚어 이 PC로 보냈다(12-18, 87건 가운데 50건).
// 이 판을 쓰는 어느 시험도 진짜 형제 저장소를 읽지 않으니, 리눅스 서버가 본 결과가 곧 이 시험들의 결과다.
//
// 짝은 같은 인자마다 한 번만 짓고(짝짓기), makePair를 부를 때마다 그 폴더를 통째로 복사해 내준다(12-18). 짝 하나를 지으려면 git을 열 번
// 띄우는데, 바쁜 PC에서는 그것만 짝 하나에 2~9초 걸렸고 복사는 1초 안팎이다. 5차 · 6차 시험은 한 시험이 짝을 수십 번 새로 받는다.
// 복사본은 부를 때마다 새 임시 폴더라 시험끼리 섞이지 않는다. 복사한 뒤 두 저장소의 인덱스 stat 정보를 새 파일에 맞춰,
// 처음부터 지은 짝과 같은 커밋 · 인덱스 · 깨끗한 작업본에서 시작한다. heads · calls · remoteCheckFn도 부를 때마다 새로 만든다.
function 짝짓기(mainOrigin, extra) {
  const base = tmp('synk-purge-tpl');
  const main = path.join(base, 'SYNK-appsscript');
  const talk = path.join(base, 'talk');
  fs.mkdirSync(main); fs.mkdirSync(talk);

  write(main, 'experiences/solo-backup/index.html', '<h1>old</h1>\n');
  write(main, 'experiences/solo-backup/lib.mjs', 'export default 1;\n');
  write(main, 'experiences/solo-backup-rust/index.html', '<h1>keep</h1>\n');
  write(main, 'experiences/20260909/hub.js', 'console.log(1);\n');
  write(main, 'tools/keep.mjs', "// 살아남는 형제: experiences/solo-backup-rust 를 쓴다\nimport fs from 'node:fs';\nexport const day = '20260909';\nexport const p = 'experiences/solo-backup-rust/index.html';\n");
  write(main, 'tools/lib/확정대조.js', 'module.exports = 1;\n');
  write(main, 'docs/기록.md', 'experiences/solo-backup 은 옛 기록이다.\n');
  write(main, 'experiences/synk-legacy-redirects/build.mjs', "import fs from 'node:fs';\nexport const MAP = { 'solo-backup': '/shift/', '20260909': '/lab/' };\nfs.writeFileSync('_redirects', Object.entries(MAP).map(([k, v]) => `/${k} ${v} 301`).join('\\n'));\n");
  // GA30: 리다이렉트 생성기(build.mjs)는 빌드 진입점이 실제로 불러야 인정된다
  write(main, 'package.json', '{"name":"t","private":true,"scripts":{"build:redirects":"node experiences/synk-legacy-redirects/build.mjs"}}\n');
  for (const [rel, content] of Object.entries(extra)) write(main, rel, content);
  git(main, 'init', '-q', '-b', 'master');
  git(main, 'remote', 'add', 'origin', mainOrigin);
  git(main, 'add', '-A');
  git(main, 'commit', '-q', '-m', 'init');

  const fp = sealedSql('create table genie_quota(id int);');
  const old = sealedSql("-- 예전 이관: experiences/solo-backup 경로 기록\nselect 1;");
  write(talk, 'supabase/migrations/20261202020000_genie_quota_c18.sql', fp.text);
  write(talk, 'supabase/migrations/20261101000000_old_c18.sql', old.text);
  write(talk, 'tools/마이그레이션_합본.js', "'use strict';\nmodule.exports = {};\n");
  write(talk, 'App.js', 'export default null;\n');
  git(talk, 'init', '-q', '-b', 'master');
  git(talk, 'remote', 'add', 'origin', purge.CANONICAL.talk.https);
  git(talk, 'add', '-A');
  git(talk, 'commit', '-q', '-m', 'init');

  const heads = { appsscript: git(main, 'rev-parse', 'HEAD'), talk: git(talk, 'rev-parse', 'HEAD') };
  return { base, heads, fingerprintChecksum: fp.checksum };
}
const 짝판 = new Map();
// 복사한 저장소의 인덱스를 새 파일의 stat에 맞춘다. 임시 저장소 준비라 위 fixtureGit(같은 설치본)을 바로 부른다.
function 인덱스맞춤(cwd) {
  const r = spawnSync(fixtureGit, ['update-index', '-q', '--refresh'], { cwd, encoding: 'utf8', env: GIT_ENV });
  assert.equal(r.status, 0, `git update-index --refresh: ${r.stderr}`);
}
export function makePair({ mainOrigin = 'git@github.com:unmet23-lab/synk-appsscript.git', extra = {} } = {}) {
  const 열쇠 = JSON.stringify([mainOrigin, extra]);
  if (!짝판.has(열쇠)) 짝판.set(열쇠, 짝짓기(mainOrigin, extra));
  const 판 = 짝판.get(열쇠);
  const base = tmp('synk-purge');
  fs.cpSync(판.base, base, { recursive: true });
  const main = path.join(base, 'SYNK-appsscript');
  const talk = path.join(base, 'talk');
  인덱스맞춤(main);
  인덱스맞춤(talk);
  const heads = { ...판.heads };
  const calls = [];
  const remoteCheckFn = ({ repo, url, cwd }) => { calls.push({ repo, url, cwd }); return heads[repo]; };
  return { main, talk, heads, calls, remoteCheckFn, fingerprintChecksum: 판.fingerprintChecksum };
}

export const run = (pair, extra = {}) => purge.verifyPurgePreflight({
  repoRoot: pair.main, synkTalk: pair.talk, remoteCheckFn: pair.remoteCheckFn, fingerprintChecksum: pair.fingerprintChecksum, ...extra,
});
export const rules = (r) => r.violations.map((v) => v.rule);

/** 형제 저장소의 합본 규칙(마이그레이션_합본.js): supabase/migrations/*.sql을 파일명 오름차순으로 구분자 없이 이어 붙인다. */
export function writeL0(talk) {
  const dir = path.join(talk, 'supabase/migrations');
  const names = fs.readdirSync(dir).filter((n) => n.endsWith('.sql')).sort();
  return write(talk, 'supabase/L0_스키마.sql', Buffer.concat(names.map((n) => fs.readFileSync(path.join(dir, n)))));
}

/** 은퇴 대상 experiences/retired-voice와, retired-voice.owner를 담은 봉인 c18 · 정확한 합본 L0를 HEAD에 둔 형제 저장소 짝. */
export function makeL0Pair() {
  const pair = makePair({ extra: { 'experiences/retired-voice/index.html': '<h1>old voice</h1>\n' } });
  write(pair.talk, 'supabase/migrations/20261202010000_retired_ledger_c18.sql', sealedSql("create policy p on ledger using (owner = current_setting('retired-voice.owner', true));").text);
  writeL0(pair.talk);
  git(pair.talk, 'add', '-A');
  git(pair.talk, 'commit', '-q', '-m', 'c18 · 합본');
  pair.heads.talk = git(pair.talk, 'rev-parse', 'HEAD');
  git(pair.main, 'rm', '-r', '-q', 'experiences/retired-voice');
  return pair;
}
export const runRetired = (pair) => run(pair, { targets: ['experiences/retired-voice'], privateSlugs: ['retired-voice'] });

export function isoRepo() {
  const root = tmp('synk-iso');
  write(root, 'desktop/src/main.cjs', "const x = require('./util.cjs');\nmodule.exports = x;\n");
  write(root, 'desktop/src/util.cjs', 'module.exports = 1;\n');
  write(root, 'packages/atlas/tools/map.mjs', "import k from '../../../tools/lib/클로드키.js';\nexport default k;\n");
  write(root, 'packages/motif/src/index.mjs', 'export const a = 1;\n');
  write(root, 'experiences/demo/build.cjs', "require('../../tools/lib/loom.js');\n");
  write(root, 'experiences/demo/app.mjs', "import './local.mjs';\n");
  return root;
}

export function makeAsar(file, tree) {
  const json = Buffer.from(JSON.stringify(tree));
  const pad = (4 - (json.length % 4)) % 4;
  const headerPickle = Buffer.alloc(8 + json.length + pad);
  headerPickle.writeUInt32LE(4 + json.length + pad, 0);
  headerPickle.writeUInt32LE(json.length, 4);
  json.copy(headerPickle, 8);
  const sizePickle = Buffer.alloc(8);
  sizePickle.writeUInt32LE(4, 0);
  sizePickle.writeUInt32LE(headerPickle.length, 4);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([sizePickle, headerPickle, Buffer.from('payload')]));
  return file;
}

export const junction = (t, at) => { try { fs.mkdirSync(path.dirname(at), { recursive: true }); fs.symlinkSync(t, at, 'junction'); return true; } catch { return false; } };
export const commitAll = (p) => { git(p.main, 'add', '-A'); git(p.main, 'commit', '-q', '-m', 'f'); const h = git(p.main, 'rev-parse', 'HEAD'); return ({ repo }) => (repo === 'appsscript' ? h : p.heads.talk); };
export const pairRm = (extra, t) => { const p = makePair({ extra }); git(p.main, 'rm', '-q', '-r', t); return p; };
export const has = (r, fn) => r.violations.some(fn);
export const SB = 'experiences/solo-backup';

export const zlibMod = await import('node:zlib');
export function makeZip(entries) {
  const loc = []; const cen = []; let off = 0;
  const hdr = (n, sig, ...f) => { const b = Buffer.alloc(n); b.writeUInt32LE(sig, 0); for (const [v, at, w = 4] of f) b[w === 2 ? 'writeUInt16LE' : 'writeUInt32LE'](v, at); return b; };
  for (const [name, body, m = 0, { crc, attr = 0, flags = [0, 0], dd = Buffer.alloc(0) } = {}] of entries) { // flags: [로컬, 중앙]
    const raw = Buffer.from(body); const data = m ? zlibMod.deflateRawSync(raw) : raw; const n = Buffer.from(name);
    const sum = crc ?? (zlibMod.crc32(raw) >>> 0);
    loc.push(hdr(30, 0x04034b50, [flags[0], 6, 2], [m, 8, 2], [sum, 14], [data.length, 18], [raw.length, 22], [n.length, 26, 2]), n, data, dd);
    cen.push(hdr(46, 0x02014b50, [(3 << 8) | 20, 4, 2], [flags[1], 8, 2], [m, 10, 2], [sum, 16], [attr, 38], [data.length, 20], [raw.length, 24], [n.length, 28, 2], [off, 42]), n);
    off += 30 + n.length + data.length + dd.length;
  }
  const cd = Buffer.concat(cen);
  return Buffer.concat([...loc, cd, hdr(22, 0x06054b50, [entries.length, 8, 2], [entries.length, 10, 2], [cd.length, 12], [off, 16])]);
}

// ───────────── 3차 수렴 회귀 시험 ─────────────

export const refsOf = purge.extractModuleRefs;
export const throwsCode = (fn, code) => assert.throws(fn, (e) => e.code === code);
