import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { 가리기, 가린끝, 서울날 } from '../lib/공통.mjs';
import {
  도구, 결과로, 노드, JSON풀기, 시한, 꺼짐값, 링크오류, 링크없는폴더, 링크없이만들기, 원자내보내기, 내보낼방, 날판정읽기, 보통파일들, 시각꼴, 보관이름,
  덮지않고옮기기, 보관하기, 정한자리로, 링크비켜두기, 회차넣기,
} from './shared.mjs';

// ---------- origin-autonomy ----------

/** 돌리기 판정에 엔진이 늘 내는 핵심 키(mode 문자열 · decisions 배열)가 있나(r3 GA6). 상태 판정은 { mode, day, caps }다. */
const 자율판정맞나 = (j) => !!j && typeof j === 'object' && !Array.isArray(j) && typeof j.mode === 'string' && j.mode.trim() !== '' && Array.isArray(j.decisions);

/** r4 GA5 · GA11: mode가 없는 구형 회차는 command로 추론한다(돌리기 → run, 그 밖 → status). */
const 자율모드 = (x) => (typeof x?.mode === 'string' && x.mode ? x.mode : x?.command === '돌리기' ? 'run' : 'status');

/** 앞 날짜 파일을 회차 목록으로 올린다: 신형 { runs } 그대로, 구형 단일 { ranAt, command, mode, result, lastStatusCheck? }는 회차 1~2개로(r3 GA5 · GA11). */
function 자율회차들(앞) {
  if (!앞) return [];
  if (Array.isArray(앞.runs)) return 앞.runs.filter((x) => x && typeof x === 'object').map((x) => (typeof x.mode === 'string' && x.mode ? x : { ...x, mode: 자율모드(x) }));
  const out = [];
  if (앞.result !== undefined || 앞.mode || 앞.command) out.push({ ranAt: 앞.ranAt ?? null, command: 앞.command ?? null, mode: 자율모드(앞), result: 앞.result ?? null, archived: 앞.archived ?? null });
  if (앞.lastStatusCheck && typeof 앞.lastStatusCheck === 'object') out.push({ ranAt: 앞.lastStatusCheck.checkedAt ?? null, command: '상태', mode: 'status', result: 앞.lastStatusCheck.statusPayload ?? null, archived: null });
  return out;
}

/** 엔진이 실패한 선점 입력: input.json 자리가 비어 있으면 그 자리로 되돌리고(덮지 않는다), 새 입력이 이미 있으면 failed/로 격리한다. */
function 자율입력되돌리기(c, 방, claimed, inputPath) {
  try { 덮지않고옮기기(claimed, inputPath); return 'input.json'; } catch (e) { if (e?.code !== 'EEXIST') throw e; }
  return 자율입력격리(c, 방, claimed);
}
function 자율입력격리(c, 방, claimed) {
  return `failed/${보관하기(claimed, 링크없이만들기(c.p.data, path.join(방, 'failed')), 'input', c.now())}`;
}

async function originAutonomy(c) {
  if (꺼짐값(c.env.SYNK_ORIGIN_AUTONOMY_V3)) return { status: 'ok', code: 'MANUAL_PAUSED', detail: { pausedByEnv: true, mode: 'manual_paused' } };
  const 방 = path.join(c.p.data, 'autonomy');
  const inputPath = path.join(방, 'input.json');
  let 입력있음 = false;
  try {
    if (링크없는폴더(c.p.data, 방) === 'ok') {
      let st = null;
      try { st = fs.lstatSync(inputPath); } catch (e) {
        // GA12: 없음(ENOENT)만 「입력 없음」이다. 권한 · 디스크 오류는 숨기지 않는다
        if (e?.code !== 'ENOENT') return { status: 'failed', code: 'INPUT_STAT_ERROR', error: 가리기(e?.code || e?.message || 'ERROR', 80), detail: { input: 'input.json' } };
      }
      if (st?.isSymbolicLink()) throw new 링크오류('autonomy/input.json');
      입력있음 = !!st?.isFile();
    }
  } catch (e) { if (e instanceof 링크오류) return { status: 'failed', code: e.code, error: e.message }; throw e; }
  const sync = c.sync();
  // GA9: 엔진 도구가 리포에 아직 없으면 실패 대신 조용히 건너뛴다
  if (!fs.existsSync(도구(c.p.repo, 'tools/오리진자율엔진.mjs'))) return { status: 'skipped', code: 'NO_ORIGIN_SCRIPT', detail: { repo: sync.head || null } };
  // r3 GA2 · GA9: 엔진을 부르기 전에 input.json을 processing/<고유 이름>으로 원자 선점한다. 실행 중 생산자가 새 input.json을 써도 그것은 남고, 선점한 것만 판정한다
  let claimed = null;
  if (입력있음) {
    try {
      링크없는폴더(c.p.data, 방);
      const st = fs.lstatSync(inputPath);
      if (st.isSymbolicLink() || !st.isFile()) throw new 링크오류('autonomy/input.json');
      const 처리방 = 링크없이만들기(c.p.data, path.join(방, 'processing'));
      const dest = path.join(처리방, 보관이름('input', c.now()));
      fs.renameSync(inputPath, dest);
      const st2 = fs.lstatSync(dest);
      if (st2.isSymbolicLink() || !st2.isFile()) { 링크비켜두기(c, 방, dest, 'input'); throw new 링크오류('autonomy/input.json'); }
      claimed = dest;
    } catch (e) {
      if (e instanceof 링크오류) return { status: 'failed', code: e.code, error: e.message };
      if (e?.code !== 'ENOENT') throw e; // 그새 다른 회차가 가져갔으면 상태만 본다
    }
  }
  // r4 GA4: 단위 잠금 안에서 시작했는데 processing/에 보통 .json이 남아 있으면 앞 회차가 선점 직후 비정상 종료한 입력이다.
  // input.json이 없을 때 가장 오래된 잔여 입력을 이어서 돌린다(링크는 따라가지 않는다)
  let 이어받음 = false;
  if (!claimed) {
    try {
      if (링크없는폴더(c.p.data, 방) === 'ok') {
        const 처리방 = path.join(방, 'processing');
        if (링크없는폴더(c.p.data, 처리방) === 'ok') {
          const 남은 = 보통파일들(처리방, (n) => n.endsWith('.json'));
          if (남은.length) { claimed = path.join(처리방, 남은[0]); 이어받음 = true; }
        }
      }
    } catch (e) { if (e instanceof 링크오류) return { status: 'failed', code: e.code, error: e.message }; throw e; }
  }
  // 트랙 2(12-12): 수동 input.json도 processing/ 잔여도 없을 때만, 리포에 공급기(tools/오리진자율공급.mjs)가 있으면 공개 · 집계 원천으로 입력을 만들어 돌린다.
  // 공급 파일은 processing/<auto-feed-…>.json에 바로 만들어 선점 입력과 같은 길(processed/ · failed/)을 탄다. 공급기가 실패하면 상태 조회로 물러난다(Fail-Open)
  let 자동공급 = false, 공급실패 = null;
  const rsi후보오류 = [];
  if (!claimed && fs.existsSync(도구(c.p.repo, 'tools/오리진자율공급.mjs'))) {
    let feedDest = null;
    try {
      const 처리방 = 링크없이만들기(c.p.data, path.join(방, 'processing'));
      feedDest = path.join(처리방, 보관이름('auto-feed', c.now()));
      // A1 · GA7: 이 단위가 읽을 수 있는 RSI 스냅샷 폴더를 운영 지표 원천으로 넘긴다. 1) rsi-health가 날짜 스냅샷만 복사한 순수 POSIX 공유 칸
      // data/rsi-snapshots(2750 synk-auto-agent:synk-auto-shared), 2) exports/rsi, 3) 원본 data/rsi/snapshots(서버에서는 0750이라 못 읽는다) 순이다.
      // 링크 · 못 읽음 · 날짜 스냅샷 없음이면 다음 후보로 넘어간다
      const rsi인자 = (() => {
        for (const [이름, root, dir] of [['rsi-snapshots', c.p.data, path.join(c.p.data, 'rsi-snapshots')], ['exports/rsi', c.p.exports, path.join(c.p.exports, 'rsi')], ['data/rsi/snapshots', c.p.data, path.join(c.p.data, 'rsi', 'snapshots')]]) {
          try {
            if (링크없는폴더(root, dir) !== 'ok') continue;
            fs.accessSync(dir, fs.constants.R_OK);
            if (보통파일들(dir, (n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n)).length > 0) return ['--rsi', dir];
          } catch (e) { rsi후보오류.push(`${이름}:${e?.code || 'ERR'}`); } // GA3: 링크 · 권한 오류를 삼키지 않고 남긴 뒤 다음 후보로
        }
        return [];
      })();
      if (rsi후보오류.length > 0) c.log(`[origin-autonomy] RSI 후보 건너뜀(${rsi후보오류.join(', ')})`);
      const fr = await 노드(c, c.p.repo, 'tools/오리진자율공급.mjs', ['--저장소', c.p.repo, '--출력', feedDest, '--현재', String(c.now()), '--json', ...rsi인자], { timeoutMs: 시한(c, 3, 1) });
      let st = null;
      try { st = fs.lstatSync(feedDest); } catch { /* 안 생겼다 */ }
      if (fr.code === 0 && !fr.timedOut && st && !st.isSymbolicLink() && st.isFile()) { claimed = feedDest; 자동공급 = true; }
      else 공급실패 = fr.timedOut ? 'TIMEOUT' : fr.code !== 0 ? `EXIT_${fr.code}` : st ? 'NOT_REGULAR_FILE' : 'NO_OUTPUT';
    } catch (e) {
      if (e instanceof 링크오류) return { status: 'failed', code: e.code, error: e.message };
      공급실패 = 가리기(e?.code || e?.message || 'ERROR', 80);
    }
    if (!자동공급 && feedDest) { try { fs.rmSync(feedDest, { force: true }); } catch { /* 다음 회차가 잔여로 보지 않게 지우려 했다 */ } }
    if (공급실패) c.log(`[origin-autonomy] 자동 공급 실패(${공급실패}) — 상태 조회로 물러난다`);
  }
  const mode = claimed ? 'run' : 'status';
  const args = claimed ? ['돌리기', '--입력', claimed, '--json'] : ['상태', '--json'];
  // 원장은 공용 리포(.git) 대신 이 단위의 data 칸에 둔다(리포 맞추기와 섞이지 않게)
  const env = {
    SYNK_ORIGIN_AUTONOMY_LEDGER: path.join(방, '자율엔진_원장.json'),
    ...(c.env.SYNK_WARM_POOL ? { SYNK_WARM_POOL: c.env.SYNK_WARM_POOL } : {}),
    ...(c.env.SYNK_AGENT_LOOP_V1 ? { SYNK_AGENT_LOOP_V1: c.env.SYNK_AGENT_LOOP_V1 } : {}),
    ...(c.env.SYNK_ORIGIN_AUTONOMY_V3 ? { SYNK_ORIGIN_AUTONOMY_V3: c.env.SYNK_ORIGIN_AUTONOMY_V3 } : {}),
  };
  const r = await 노드(c, c.p.repo, 'tools/오리진자율엔진.mjs', args, { env, timeoutMs: 시한(c, 8, 1) });
  const extra = { command: args[0], mode, repo: sync.head || null, syncWarning: sync.warning || null, ...(이어받음 ? { recoveredFromProcessing: true } : {}), ...(자동공급 ? { autoFed: true } : {}), ...(공급실패 ? { autoFeedError: 공급실패 } : {}), ...(rsi후보오류.length ? { rsiCandidateErrors: rsi후보오류 } : {}) };
  if (r.code !== 0) {
    const 결과 = 결과로(r, extra);
    // 자동 공급 입력은 수동 input.json 자리로 되돌리지 않고 failed/로 격리한다(다음 회차가 새로 공급한다)
    if (claimed) 결과.detail.input = 자동공급 || path.basename(claimed).startsWith('auto-feed-') ? 자율입력격리(c, 방, claimed) : 자율입력되돌리기(c, 방, claimed, inputPath);
    return 결과;
  }
  const j = JSON풀기(r.out);
  if (!j || typeof j !== 'object' || Array.isArray(j)) {
    return { status: 'failed', code: 'BAD_OUTPUT', error: 가린끝(r.out, 200) || '판정 JSON이 없다', detail: { ...extra, ...(claimed ? { input: 자율입력격리(c, 방, claimed) } : {}) } };
  }
  // r3 GA6: 돌리기가 끝 코드 0으로 {} 같은 빈 판정을 내면 성공으로 치지 않고, 선점 입력은 processed/가 아니라 failed/로 격리한다(엔진이 이미 반영했을 수 있어 자동 재시도하지 않는다)
  if (mode === 'run' && !자율판정맞나(j)) {
    return { status: 'failed', code: 'INVALID_ORIGIN_OUTPUT', error: '돌리기 판정에 mode · decisions가 없다', detail: { ...extra, input: 자율입력격리(c, 방, claimed) } };
  }
  const ranAt = new Date(c.now()).toISOString();
  const 날 = 서울날(c.now());
  // 선점 이름은 이미 고유하니 processed/에도 같은 이름으로 옮긴다(내보내기에 미리 적는다)
  const archived = claimed ? path.basename(claimed) : null;
  // r3 GA5 · GA11: <날>.json은 그날 모든 회차(06시 돌리기 · 18시 돌리기 · 상태 조회)를 runs에 쌓고, latest.json은 가장 최신 회차만 가리킨다
  // r4 GA3 · GA8: 돌리기 회차의 runId는 선점 이름으로 정한다 — 앞 회차가 <날>.json을 쓴 뒤 processed/로 옮기기 전에 멈춰 잔여 입력을 다시 돌려도 같은 회차를 갱신할 뿐 두 번 쌓지 않는다
  const runId = archived ? `run:${archived}` : `status:${시각꼴(c.now())}-${crypto.randomBytes(4).toString('hex')}`;
  const entry = { runId, ranAt, command: args[0], mode, result: j, archived, ...(이어받음 ? { recoveredFromProcessing: true } : {}) };
  const dest = 내보낼방(c, 'autonomy');
  const runs = 회차넣기(자율회차들(날판정읽기(c, 'autonomy', 날)), entry);
  const lastRun = [...runs].reverse().find((x) => x.mode === 'run') || null;
  const 스키마 = 'synk-auto-origin-autonomy/v2';
  원자내보내기(path.join(dest, `${날}.json`), { schema: 스키마, date: 날, ...entry, runCount: runs.length, lastRun, runs }, 'autonomy');
  // A6 · r4 GA8: 돌리기를 마친 입력은 <날>.json에 판정이 남은 뒤 processed/로 옮겨 다음 회차에 다시 적용되지 않게 한다.
  // latest.json이 실패해도 이미 기록한 입력은 되돌리지 않는다(되돌리면 엔진이 같은 입력을 두 번 적용한다)
  let 보관 = archived;
  if (claimed) 보관 = 정한자리로(claimed, 링크없이만들기(c.p.data, path.join(방, 'processed')), archived, 'input', c.now());
  원자내보내기(path.join(dest, 'latest.json'), { schema: 스키마, ...entry, todayDate: 날, todayRunCount: runs.length }, 'autonomy');
  return { status: 'ok', code: j.mode === 'manual_paused' ? 'MANUAL_PAUSED' : null, detail: { ...extra, engineMode: j.mode || null, decisions: Array.isArray(j.decisions) ? j.decisions.length : null, day: 날, runCount: runs.length, ...(보관 ? { archived: 보관 } : {}) } };
}

export { originAutonomy };
