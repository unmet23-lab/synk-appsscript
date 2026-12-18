import { shareSegments } from './agent-spool.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { 가리기, 가린끝, JSON읽기, 원자JSON, git, 대기패치있나, 대기패치빼기 } from '../lib/공통.mjs';
import { 패치검사, 변경수집, 경로검사 } from '../lib/패치.mjs';
import { 분, 작업오류, 자격, 도구, JSON풀기, 알리기, 사본에서, 무겁게, 읽기도구, 모델, 대기중, 팁환경 } from './shared.mjs';

function 팁모듈불러오기(뿌리, env) {
  Object.assign(process.env, env); // 모듈이 불릴 때 환경변수를 읽는다(이 프로세스는 이 작업 하나만 한다).
  const file = 도구(뿌리, 'tools/크레딧작업/팁적용안.js');
  return createRequire(file)(file);
}

const 팁이어받기 = (c) => path.join(c.p.state, 'tip-judge-review.json');
const 카드README = 'docs/참고카드/README.md';

/** 카드 검증 → 패치 원자 저장. 여기서 던지면 시트에는 한 줄도 적히지 않는다(GA7 · CA2). */
function 카드내보내기(c, w, ctx, 카드들, targetKey) {
  // 목록 도구가 다시 쓴 README는 카드가 아니다. 바탕 판으로 되돌린다.
  if (git(w.dir, ['cat-file', '-e', `${w.baseSha}:${카드README}`]).code === 0 && git(w.dir, ['checkout', '-q', w.baseSha, '--', 카드README]).code !== 0) throw new 작업오류('README_RESTORE');
  for (const k of 카드들) 경로검사('tip-judge', k);
  // 변경수집은 새 카드만 허용하므로 선택 밖의 기존 카드부터 바탕 판으로 복원한다.
  const 기존 = git(w.dir, ['diff', '--name-only', '-z', '--no-renames', '--diff-filter=MDT', w.baseSha, '--', 'docs/참고카드/카드/']);
  if (기존.code !== 0) throw new 작업오류('CARD_DIFF');
  for (const f of 기존.out.split('\0').filter(Boolean)) {
    if (카드들.includes(f)) continue;
    경로검사('tip-judge', f);
    if (git(w.dir, ['checkout', w.baseSha, '--', f]).code !== 0) throw new 작업오류('CARD_RESTORE');
  }
  const 새것 = 변경수집(w.dir, 'tip-judge').map((x) => x.path);
  // 이번 답에 쓰이지 않은 새 카드는 내보내지 않는다.
  for (const f of 새것) if (!카드들.includes(f)) fs.rmSync(path.join(w.dir, ...f.split('/')));
  const 표 = ctx.실행(c.node, ['tools/참고카드_목록.js', '--json']);
  let 목록;
  try { 목록 = JSON.parse(표.stdout); } catch { throw new 작업오류('CARD_LIST', '카드 목록을 읽지 못했다'); }
  const 이름들 = new Set(카드들.map((k) => path.posix.basename(k)));
  const 틀린 = 목록.filter((x) => x.오류 && 이름들.has(x.파일));
  if (틀린.length) throw new 작업오류('CARD_INVALID', `머리 정보가 틀린 카드 ${틀린.length}장`);
  if (!새것.some((f) => 카드들.includes(f))) return { ok: true, patchId: null }; // 이미 master에 있는 카드만 가리킨다
  const r = c.패치내보내기(w.dir, { jobId: 'tip-judge', targetKey, baseSha: w.baseSha, commitMessage: `docs(참고카드): 서버 판단 카드 ${카드들.length}장`, exportsDir: c.p.exports, stateDir: c.p.state, now: c.now() });
  if (!r.ok) throw new 작업오류('CARD_EXPORT', r.code);
  return r;
}

/** 이 열쇠로 이미 나간 카드 패치의 번호(대기 장부 → 내보낸 폴더 차례로 찾는다). 없으면 null. */
function 나간카드패치(c, 이어) {
  const 방 = path.join(c.p.exports, 'patches');
  const 맞나 = (id) => { const m = JSON읽기(path.join(방, id, 'manifest.json'), null); return m?.jobId === 'tip-judge' && m.targetKey === 이어.targetKey && m.patchId === id; };
  const e = 대기패치있나(c.p, 'tip-judge', 이어.targetKey, c.now());
  if (e && 맞나(e.patchId)) return e.patchId;
  // 대기 장부에만 적고 파일을 못 낸 채 끊겼다. 이 작업은 하나만 도니 바로 치우고 새로 판단한다.
  if (e) 대기패치빼기(c.p, e.patchId);
  let ids = [];
  try { ids = fs.readdirSync(방).filter((x) => /^tip-judge-\d{14}-[0-9a-f]{8}$/.test(x)).sort().reverse(); } catch { /* 없음 */ }
  return ids.find((id) => 맞나(id) && Date.parse(JSON읽기(path.join(방, id, 'manifest.json'), {}).createdAt) >= Date.parse(이어.at)) || null;
}

/** 이어받기 표시를 읽는다. 내보내는 중에 끊겼으면(exporting) 나간 패치를 찾아 잇고, 없으면 표시를 지워 새로 판단하게 한다(GB5). */
function 이어받기(c) {
  const v = JSON읽기(팁이어받기(c), null);
  if (!v || v.stage !== 'exporting') return v;
  const patchId = 나간카드패치(c, v);
  if (!patchId) { fs.rmSync(팁이어받기(c), { force: true }); return null; }
  const next = { ...v, stage: 'exported', patchId };
  원자JSON(팁이어받기(c), next, 0o600);
  return next;
}

async function tipJudge(c) {
  const env = 팁환경(c);
  const 이어 = 이어받기(c);
  if (!이어) {
    const r = await c.run(c.py, [도구(c.p.repo, 'tools/팁수집/ledger.py'), 'pending'], { env: c.childEnv(env), cwd: c.p.repo, timeoutMs: 3 * 분 });
    const j = r.code === 0 ? JSON풀기(r.out) : null;
    if (!j || !Array.isArray(j.rows)) return { status: 'failed', code: 'LEDGER_PENDING', error: 가린끝(r.err, 200) || '장부를 읽지 못했다' };
    if (!j.rows.length) return { status: 'skipped', code: 'NO_PENDING' };
  }
  자격(c, 'claude-keys.json');
  return 사본에서(c, 'tip-judge', async (w) => {
    const modEnv = { ...env, SYNK_TIP_NO_COMMIT: '1', SYNK_TIP_EXPORT_BEFORE_REVIEW: '1' };
    const mod = c.팁모듈(w.dir, modEnv);
    const 알림들 = [];
    const ctx = {
      spoolDir: path.join(c.p.data, 'ledger-spool-agent'),
      루트: w.dir, 방: path.join(c.p.state, 'tip-judge'), 지금: new Date(c.now()), 경로: '크레딧',
      실행: (cmd, args = [], o = {}) => c.runSync(cmd, args, { cwd: w.dir, timeout: 10 * 분, env: c.childEnv(modEnv), ...o }),
      알림: (t) => { 알림들.push(t); return { code: 0 }; },
    };
    const 사후 = async (글, 자료, 내보내기) => {
      let r;
      try { r = await mod.사후({ 글, 비용: 0, 오류: false }, 자료, { ...ctx, 패치내보내기: 내보내기 }); }
      finally {
        try { shareSegments(c.p.data); }
        catch { /* 스풀 공유 실패는 기록된 판정을 되돌리지 않는다 */ }
      }
      const 못적음 = (r.문제 || []).some((x) => /장부 기록 실패/.test(x));
      // 시트에 다 적었을 때만 이어받기 표시를 지운다.
      if (!못적음) fs.rmSync(팁이어받기(c), { force: true });
      let sent = true;
      for (const t of 알림들) sent = (await 알리기(c, t)) && sent;
      return { status: 못적음 ? 'failed' : 'ok', code: 못적음 ? 'LEDGER_WRITE' : null, detail: { recorded: r.기록 ?? 0, ...(r.비교&&{compared:r.비교,different:r.불일치,decisionMs:r.분류ms}), judged: r.판단 || [], sent, problems: (r.문제 || []).length } };
    };

    // 카드 패치는 나갔는데 시트 기록 전에 멈춘 회차: 모델을 다시 부르지 않고 기록만 잇는다.
    if (이어) {
      const 방 = path.join(c.p.exports, 'patches', String(이어.patchId || ''));
      const manifest = JSON읽기(path.join(방, 'manifest.json'), null);
      let buf = null;
      try { buf = fs.readFileSync(path.join(방, 'patch.diff')); } catch { /* 아래 */ }
      const 카드만 = 이어.stage === 'exported' && 이어.patchId === null; // 이미 master에 있던 카드만 가리킨 답
      if (!카드만 && (!manifest || !buf || manifest.patchId !== 이어.patchId || manifest.jobId !== 'tip-judge' || !패치검사(manifest, buf).ok)) {
        fs.rmSync(팁이어받기(c), { force: true });
        return { status: 'failed', code: 'RESUME_PATCH_MISSING', error: '이어 적을 카드 패치가 없다(다음 회차에 다시 판단)' };
      }
      // 일부 카드만 master에 들어갔으면 빠진 카드만 얹는다(GB6).
      const 빠진 = 카드만 ? [] : manifest.files.filter((f) => !fs.existsSync(path.join(w.dir, ...f.split('/'))));
      if (빠진.length) {
        const a = git(w.dir, ['apply', '--whitespace=nowarn', ...빠진.map((f) => `--include=${f}`), '-'], { input: buf });
        if (a.code !== 0) return { status: 'failed', code: 'RESUME_APPLY', error: 가린끝(a.err, 200) };
      }
      return 사후(이어.글, 이어.자료, async () => ({ ok: true }));
    }

    const 자료 = await mod.사전확인(ctx);
    if (!자료?.할일) return { status: 'skipped', code: /쓸 줄 없음/.test(자료?.이유 || '') ? 'NO_PENDING' : 'WAITING', detail: { why: 가리기(자료?.이유 || '', 160) } };
    const ids = 자료.줄.map((x) => `${x.row}:${x.게시물ID}`).sort().join(',');
    const targetKey = `tips-${crypto.createHash('sha256').update(ids).digest('hex').slice(0, 24)}`;
    const 있음 = 대기중(c, 'tip-judge', targetKey);
    if (있음) return 있음;
    return 무겁게(c, 15 * 분, async () => {
      let perm = {};
      try { const a = mod.인자({ 크레딧: true }); perm = JSON.parse(a[a.indexOf('--settings') + 1]).permissions || {}; } catch { perm = {}; }
      const 그림자리 = path.join(w.dir, '.tmp', 'tip-frames');
      fs.mkdirSync(그림자리, { recursive: true });
      const r = await 모델(c, w, {
        용도: 'tip-judge', 입력: `${mod.지시문(자료, ctx)}\n\n# 이 서버에서만\n팁 캐시 폴더는 읽기만 된다. 장면을 더 뽑을 때는 ${그림자리}에 두고 거기서 본다.\n`, allow: perm.allow || [...읽기도구, 'Edit(docs/참고카드/카드/**)'], deny: perm.deny || [], effort: mod.노력 || 'high', 비용상한USD: mod.비용상한USD || 15,
        읽기추가폴더: [env.SYNK_TIP_CACHE, path.join(w.dir, 'tools', '팁수집')].filter((d) => fs.existsSync(d)), 뒤분: 8,
      });
      return 사후(r.글, 자료, async ({ 카드 }) => {
        // 먼저 「내보내는 중」을 적고, 내보낸 뒤 번호를 적는다. 어느 사이에 끊겨도 다음 회차가 시트 기록을 잇는다(GB5).
        const 표시 = { targetKey, at: new Date(c.now()).toISOString(), 글: r.글, 자료: { 줄: 자료.줄, 받기그림: null }, 카드 };
        원자JSON(팁이어받기(c), { stage: 'exporting', ...표시 }, 0o600);
        let e;
        try { e = 카드내보내기(c, w, ctx, 카드, targetKey); } catch (err) {
          if (!나간카드패치(c, 표시)) fs.rmSync(팁이어받기(c), { force: true });
          throw err;
        }
        원자JSON(팁이어받기(c), { stage: 'exported', patchId: e.patchId, ...표시 }, 0o600);
        return { ok: true, patchId: e.patchId };
      });
    });
  });
}

export { 팁모듈불러오기, tipJudge };
