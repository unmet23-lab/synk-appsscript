// 서버가 만든 변경을 패치로 내보내고, 서버와 PC가 같은 자로 검사한다(GA1 · GA3 · GA5 · CA3).
// auto-doc 세 작업만 PC가 자동으로 올린다(글 파일뿐이라 코드가 실행되지 않는다). 나머지는 사람이 볼 때까지 모아만 둔다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { git, 원자JSON, 대기패치적기, 대기패치빼기, 더한줄지문, 줄세기 } from './공통.mjs';

export const SCHEMA = 'synk-auto-patch/v1';
export const 패치상한 = 2 * 1024 * 1024;
export const patchId꼴 = /^[a-z][a-z0-9-]{1,40}-\d{14}-[0-9a-f]{8}$/;

// 어느 작업이든 막는 운영 문서와 AI 설정(GB2). 자동 반영 작업도 예외가 없다.
const 운영금지 = [/^\.github\//i, /(^|\/)(AGENTS|CLAUDE|GEMINI)\.md$/i, /^\.(claude|codex|agents|gemini)\//i, /^docs\/AI_운영원칙\.md$/i, /^docs\/AI_계정과_크레딧\.md$/i, /^docs\/_ops\//i];
// 어느 작업이든 막는 파일: git 속 파일, 비밀값을 담는 이름, 글이 아닌 파일.
const 늘금지 = [
  /(^|\/)\.git/i, /(^|\/)\.env/i, /(^|\/)\.npmrc$/i, /(^|\/)\.clasprc/i, /(^|\/)node_modules\//i, /\.(pem|key|p12|pfx|jks|keystore)$/i,
  /(^|\/)(id_rsa|id_ed25519|credentials?|secrets?)(\.[a-z]+)?$/i, /(^|\/)\.gitattributes$/i,
  /\.(png|jpe?g|webp|avif|gif|ico|bmp|mp[34]|webm|mov|wav|m4a|ogg|pdf|zip|gz|7z|tar|exe|dll|so|node|wasm|onnx|ttf|otf|woff2?|psd|blend|sqlite|db)$/i,
];
const 정책 = (mode, allow, o = {}) => Object.freeze({ mode, allow: Object.freeze([].concat(allow)), deny: Object.freeze(o.deny || []), newOnly: !!o.newOnly });

export const PATCH_POLICIES = Object.freeze({
  'tip-judge': 정책('auto-doc', /^docs\/참고카드\/카드\/[A-Za-z0-9가-힣_-]+\.md$/, { newOnly: true }),
  'origin-plan': 정책('auto-doc', /^docs\/오리진\/(판|수집함)\/[A-Za-z0-9가-힣_.-]+\.(md|jsonl)$/),
  'origin-chief': 정책('auto-doc', /^docs\/오리진\/작업장부\.md$/),
  'origin-build': 정책('staged-review', /^.+$/),
  'path-refresh': 정책('staged-review', [/^experiences\/path-app\//, /^tools\/path자료\/원문장부\.json$/]),
  'seoul-day': 정책('staged-review', /^experiences\/path-(travel|app)\//),
  'rsi-health': 정책('staged-review', /^docs\/.+\.md$/),
});

const 비밀꼴 = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\bsk-(?:ant|proj|svcacct|or)-[A-Za-z0-9_-]{10,}/, /\bsk-[A-Za-z0-9]{32,}/, /\b(?:sk|rk)_live_[A-Za-z0-9]{10,}/, /\bxai-[A-Za-z0-9]{20,}/,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}/, /\bAIza[0-9A-Za-z_-]{30,}/, /\bya29\.[A-Za-z0-9._-]{10,}/, /\bGOCSPX-[A-Za-z0-9_-]{16,}/,
  /\b1\/\/0[A-Za-z0-9_-]{30,}/, /\bAKIA[0-9A-Z]{16}\b/, /\b\d{8,12}:[A-Za-z0-9_-]{33,}\b/, /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/,
];
export const 비밀있나 = (글) => 비밀꼴.some((r) => r.test(글));

export class 패치오류 extends Error { constructor(code, 무엇 = '') { super(무엇 ? `${code}: ${무엇}` : code); this.code = code; } }
const 거절 = (code, 무엇) => { throw new 패치오류(code, 무엇); };

/** 경로 하나가 이 작업에 허용되는지 본다. 틀리면 던진다. */
export function 경로검사(jobId, p) {
  const pol = Object.hasOwn(PATCH_POLICIES, jobId) ? PATCH_POLICIES[jobId] : 거절('UNKNOWN_JOB', jobId);
  if (typeof p !== 'string' || !p || p.length > 300 || p !== p.normalize('NFC')) 거절('PATH_SHAPE', String(p));
  // 공백 · 따옴표 · 쌍점 · 역슬래시는 Windows와 git이 서로 다르게 읽을 수 있어 받지 않는다.
  if (/[\s"'\\:*?<>|\u0000-\u001f\u007f]/u.test(p) || p.startsWith('/') || p.startsWith('-')) 거절('PATH_SHAPE', p);
  if (p.split('/').some((x) => x === '' || x === '.' || x === '..' || x.endsWith('.'))) 거절('PATH_ESCAPE', p);
  if (늘금지.some((r) => r.test(p)) || 운영금지.some((r) => r.test(p)) || pol.deny.some((r) => r.test(p))) 거절('PATH_DENIED', p);
  if (!pol.allow.some((r) => r.test(p))) 거절('PATH_NOT_ALLOWED', p);
  if (pol.mode === 'auto-doc' && !/\.(md|jsonl)$/.test(p)) 거절('PATH_NOT_ALLOWED', p);
  return pol;
}

/**
 * 패치 글을 git이 읽는 문법 그대로 한 줄씩 읽는다 → [{ path, isNew, added[], removed[] }].
 * 아는 줄만 받는다(아는 머리 줄 + 개수가 맞는 조각). 모르는 줄이 하나라도 있으면 거절해, git apply가 다른 파일을 보지 못하게 한다.
 */
export function 패치읽기(buf) {
  let 글;
  try { 글 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buf); } catch { 거절('NOT_UTF8'); }
  if (글.includes('\0')) 거절('BINARY');
  if (!글.endsWith('\n')) 거절('DIFF_SHAPE', '끝 줄');
  const L = 글.split('\n'); L.pop();
  const 파일들 = [];
  let i = 0;
  const 보기 = () => (i < L.length ? L[i] : null);
  while (i < L.length) {
    const m = /^diff --git a\/(.+) b\/(.+)$/.exec(L[i]);
    if (!m || m[1] !== m[2] || /["\t]/.test(m[1])) 거절('DIFF_HEADER', L[i].slice(0, 80));
    const p = m[1];
    i += 1;
    let isNew = false;
    if (/^new file mode /.test(보기() || '')) {
      if (/ 120000$/.test(L[i])) 거절('SYMLINK', p);
      if (L[i] !== 'new file mode 100644') 거절('FILE_MODE', L[i]);
      isNew = true; i += 1;
    }
    if (/^(deleted file mode|rename |copy |similarity |dissimilarity |old mode |new mode )/.test(보기() || '')) 거절(/^deleted/.test(L[i]) ? 'DELETION' : 'FILE_MODE', p);
    const idx = /^index ([0-9a-f]{7,64})\.\.([0-9a-f]{7,64})(?: (\d{6}))?$/.exec(보기() || '');
    if (!idx) 거절(/^(GIT binary patch|Binary files )/.test(보기() || '') ? 'BINARY' : 'DIFF_HEADER', p);
    if (idx[3] === '120000') 거절('SYMLINK', p);
    if (isNew ? idx[3] !== undefined : !['100644', '100755'].includes(idx[3])) 거절('FILE_MODE', p);
    if (isNew !== /^0+$/.test(idx[1]) || /^0+$/.test(idx[2])) 거절('DIFF_HEADER', p);
    i += 1;
    if (/^(GIT binary patch|Binary files )/.test(보기() || '')) 거절('BINARY', p);
    if (보기() !== (isNew ? '--- /dev/null' : `--- a/${p}`)) 거절('DIFF_HEADER', `--- ${p}`);
    i += 1;
    if (보기() !== `+++ b/${p}`) 거절('DIFF_HEADER', `+++ ${p}`);
    i += 1;
    const added = [], removed = [];
    let 조각 = 0;
    while (/^@@ /.test(보기() || '')) {
      const h = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(L[i]);
      if (!h) 거절('DIFF_HUNK', p);
      let a = Number(h[2] ?? 1), b = Number(h[4] ?? 1);
      if (isNew && (h[1] !== '0' || a !== 0 || 조각)) 거절('DIFF_HUNK', p);
      if (!isNew && b === 0 && Number(h[3]) === 0) 거절('DELETION', p);
      i += 1; 조각 += 1;
      while (a > 0 || b > 0) {
        const l = 보기();
        if (l === null) 거절('DIFF_HUNK', p);
        if (l[0] === ' ') { a -= 1; b -= 1; } else if (l[0] === '-') { a -= 1; removed.push(l.slice(1)); }
        else if (l[0] === '+') { b -= 1; added.push(l.slice(1)); } else if (l !== '\\ No newline at end of file') 거절('DIFF_HUNK', p);
        if (a < 0 || b < 0) 거절('DIFF_HUNK', p);
        i += 1;
      }
      if (보기() === '\\ No newline at end of file') i += 1;
    }
    if (!조각) 거절('DIFF_HUNK', p);
    파일들.push({ path: p, isNew, added, removed });
  }
  if (!파일들.length) 거절('EMPTY_PATCH');
  if (new Set(파일들.map((f) => f.path.toLowerCase())).size !== 파일들.length) 거절('DUPLICATE_FILE');
  return 파일들;
}

/**
 * 서버와 PC가 함께 쓰는 순수 검사 → { ok: true, mode, files, parsed } 또는 { ok: false, code, error }.
 * 파일을 열거나 명령을 돌리지 않는다.
 */
export function 패치검사(manifest, patchBuf) {
  try {
    const m = manifest;
    if (!m || typeof m !== 'object' || Array.isArray(m) || m.schema !== SCHEMA) 거절('SCHEMA');
    if (!Buffer.isBuffer(patchBuf) || !patchBuf.length) 거절('EMPTY_PATCH');
    if (patchBuf.length > 패치상한) 거절('TOO_LARGE');
    if (crypto.createHash('sha256').update(patchBuf).digest('hex') !== m.patchSha256) 거절('SHA_MISMATCH');
    if (typeof m.patchId !== 'string' || !patchId꼴.test(m.patchId)) 거절('PATCH_ID');
    if (typeof m.jobId !== 'string' || !Object.hasOwn(PATCH_POLICIES, m.jobId)) 거절('UNKNOWN_JOB', String(m.jobId));
    if (!m.patchId.startsWith(`${m.jobId}-`)) 거절('PATCH_ID');
    const pol = PATCH_POLICIES[m.jobId];
    if (m.mode !== pol.mode) 거절('MODE_MISMATCH');
    if (!/^[0-9a-f]{40}$/.test(m.baseSha || '')) 거절('BASE_SHA');
    if (typeof m.targetKey !== 'string' || !/^[^\r\n\0]{1,200}$/.test(m.targetKey)) 거절('TARGET_KEY');
    if (typeof m.commitMessage !== 'string' || !/^[^-\s][^\r\n\0]{2,199}$/u.test(m.commitMessage) || 비밀있나(m.commitMessage)) 거절('COMMIT_MESSAGE');
    if (!Array.isArray(m.files) || !m.files.length || m.files.length > 200 || new Set(m.files).size !== m.files.length) 거절('FILES');
    for (const f of m.files) 경로검사(m.jobId, f);
    const parsed = 패치읽기(patchBuf);
    for (const f of parsed) {
      경로검사(m.jobId, f.path);
      if (pol.newOnly && !f.isNew) 거절('NEW_FILES_ONLY', f.path);
      if (비밀있나(f.added.join('\n'))) 거절('SECRET', f.path);
    }
    const 본 = parsed.map((f) => f.path).sort();
    if (JSON.stringify(본) !== JSON.stringify([...m.files].sort())) 거절('FILES_MISMATCH');
    return { ok: true, code: null, mode: pol.mode, files: 본, parsed };
  } catch (e) {
    if (e instanceof 패치오류) return { ok: false, code: e.code, error: e.message };
    throw e;
  }
}

/** 작업 사본에서 바뀐 파일 → [{ path, isNew }]. 허용 밖 · 링크 · 삭제 · 글 아님 · 비밀값이 하나라도 있으면 던진다. */
export function 변경수집(dir, jobId) {
  const st = git(dir, ['status', '--porcelain=v1', '-z', '-uall', '--no-renames']);
  if (st.code !== 0) 거절('GIT_STATUS');
  const out = [];
  for (const row of st.out.split('\0').filter(Boolean)) {
    const xy = row.slice(0, 2), p = row.slice(3);
    if (xy.includes('D')) 거절('DELETION', p);
    if (!['??', ' M', 'M ', 'MM', 'A ', 'AM'].includes(xy)) 거절(xy.includes('T') ? 'SYMLINK' : 'CHANGE_KIND', `${xy} ${p}`);
    const pol = 경로검사(jobId, p);
    const isNew = xy === '??' || xy[0] === 'A';
    if (pol.newOnly && !isNew) 거절('NEW_FILES_ONLY', p);
    // 중간 폴더가 링크면 사본 밖의 글이 새어 나갈 수 있다.
    let here = dir;
    for (const part of p.split('/')) {
      here = path.join(here, part);
      const s = fs.lstatSync(here);
      if (s.isSymbolicLink()) 거절('SYMLINK', p);
    }
    const s = fs.lstatSync(here);
    if (!s.isFile()) 거절('NOT_FILE', p);
    if (s.size > 패치상한) 거절('TOO_LARGE', p);
    const buf = fs.readFileSync(here);
    if (!buf.length) 거절('EMPTY_FILE', p);
    if (buf.includes(0)) 거절('BINARY', p);
    let 글;
    try { 글 = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { 거절('BINARY', p); }
    if (isNew && 비밀있나(글)) 거절('SECRET', p);
    out.push({ path: p, isNew });
  }
  return out;
}

/**
 * 작업 사본의 변경을 패치로 내보낸다 → { ok: true, patchId, manifest, dir } | { ok: false, code: 'NO_CHANGES' }.
 * 새 파일도 git add로 올린 뒤 git diff --cached로 뽑아 빠지지 않는다(GA5). 검사에 걸리면 아무것도 남기지 않고 던진다.
 */
export function 패치내보내기(worktreeDir, { jobId, targetKey, baseSha, commitMessage, exportsDir, stateDir, now = Date.now() }) {
  if (!Object.hasOwn(PATCH_POLICIES, jobId)) 거절('UNKNOWN_JOB', jobId);
  const 꼭 = (args, o) => { const r = git(worktreeDir, args, o); if (r.code !== 0) 거절('GIT_FAILED', `${args[0]} ${String(r.err).slice(-200)}`); return r.out; };
  // 모델이 커밋하거나 일부만 스테이징했어도 바탕 커밋과의 차이 전체를 다시 본다.
  꼭(['reset', '-q', baseSha]);
  const 바뀐 = 변경수집(worktreeDir, jobId);
  if (!바뀐.length) return { ok: false, code: 'NO_CHANGES' };
  const files = 바뀐.map((f) => f.path).sort();
  꼭(['add', '--sparse', '--pathspec-from-file=-', '--pathspec-file-nul'], { input: files.join('\0') + '\0', env: { GIT_LITERAL_PATHSPECS: '1' } });
  const buf = 꼭(['diff', '--cached', '--binary', '--full-index', '--no-renames', '--no-ext-diff', '--no-textconv', '--no-color', '--src-prefix=a/', '--dst-prefix=b/', baseSha], { buffer: true });
  if (!buf.length) return { ok: false, code: 'NO_CHANGES' };
  const patchSha256 = crypto.createHash('sha256').update(buf).digest('hex');
  const createdAt = new Date(now).toISOString();
  const patchId = `${jobId}-${createdAt.replace(/\D/g, '').slice(0, 14)}-${patchSha256.slice(0, 8)}`;
  const manifest = { schema: SCHEMA, patchId, jobId, targetKey, mode: PATCH_POLICIES[jobId].mode, baseSha, patchSha256, patchBytes: buf.length, commitMessage, createdAt, files };
  const 검 = 패치검사(manifest, buf);
  if (!검.ok) 거절(검.code, 검.error);
  /** 더한 줄 지문과, 패치를 건 뒤 그 줄이 파일 전체에 몇 번 나와야 하는지(GC6). */
  const 더한것 = (f) => {
    const added = 더한줄지문(f.added), 수 = 줄세기(꼭(['cat-file', 'blob', `:${f.path}`]));
    return { added, addedCounts: Object.fromEntries(added.map((h) => [h, 수.get(h) || 1])) };
  };
  const blobs = 검.parsed.map((f) => ({ path: f.path, blob: 꼭(['rev-parse', `:${f.path}`]).trim(), ...더한것(f), removed: 더한줄지문(f.removed), reordered: f.added.length > 0 && JSON.stringify([...f.added].sort()) === JSON.stringify([...f.removed].sort()) }));

  const 뿌리 = path.join(exportsDir, 'patches');
  const 끝 = path.join(뿌리, patchId), 임시 = path.join(뿌리, `.${patchId}.${crypto.randomBytes(4).toString('hex')}.tmp`);
  const p = { state: stateDir, pending: path.join(stateDir, 'pending-patches.json') };
  대기패치적기(p, { jobId, targetKey, patchId, baseSha, createdAt, files: blobs, exportPath: 끝 });
  try {
    fs.mkdirSync(뿌리, { recursive: true, mode: 0o750 });
    fs.mkdirSync(임시, { mode: 0o750 });
    fs.writeFileSync(path.join(임시, 'patch.diff'), buf, { flag: 'wx', mode: 0o640 });
    원자JSON(path.join(임시, 'manifest.json'), manifest, 0o640);
    fs.renameSync(임시, 끝);
  } catch (e) {
    fs.rmSync(임시, { recursive: true, force: true });
    대기패치빼기(p, patchId);
    throw e;
  }
  return { ok: true, code: null, patchId, manifest, dir: 끝 };
}
