import fs from 'node:fs';
import path from 'node:path';
import * as 지시 from '../lib/지시문.mjs';
import { 가리기, JSON읽기, 원자복사, 서울날, 서울요일 } from '../lib/공통.mjs';
import { 변경수집 } from '../lib/패치.mjs';
import { 분, 자격, 결과로, 노드, 알리기, 사본에서, 무겁게, 시한, 모델, 패치로, 작업대기중, 요약글, 관련시험, 링크오류, 링크없는폴더, 보통파일들 } from './shared.mjs';

// ---------- 시스템 건강 ----------

async function rsiHealth(c) {
  const 오늘 = 서울날(c.now());
  const 방 = path.join(c.p.data, 'rsi');
  const 토큰 = 자격(c, 'rsi-upload-token.json');
  return 사본에서(c, 'rsi-health', async (w) => {
    const 스냅 = path.join(방, 'snapshots', `${오늘}.json`);
    const r1 = await 노드(c, w.dir, 'tools/시스템건강.js', ['--저장소', w.dir, '--공용', w.dir, '--기준날', 오늘, '--저장', 스냅], { env: { SYNK_RSI_DIR: 방 }, timeoutMs: 시한(c, 10) });
    if (r1.code !== 0 || !fs.existsSync(스냅)) return { ...결과로(r1), status: 'failed', code: r1.code === 0 ? 'SNAPSHOT_MISSING' : `EXIT_${r1.code}` };
    const r2 = await 노드(c, w.dir, 'tools/크레딧작업/자기개선동기.js', ['--실행', '--조용히', '--rsi방', 방], { env: { SYNK_RSI_DIR: 방, SYNK_RSI_UPLOAD_TOKEN_FILE: 토큰 }, timeoutMs: 시한(c, 5) });
    let n = 0;
    const 전체날짜파일들 = fs.readdirSync(path.join(방, 'snapshots')).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
    const 파일들 = 전체날짜파일들.slice(-14);
    for (const f of 파일들) if (원자복사(path.join(방, 'snapshots', f), path.join(c.p.exports, 'rsi', f), 0o640)) n += 1;
    // 순수 POSIX 공유 칸(2750 synk-auto-agent:synk-auto-shared): 날짜 스냅샷만 복사해 origin-autonomy(synk-auto)가 읽는다.
    // workspace-decisions.json 같은 다른 파일은 절대 두지 않는다. 칸이 링크면 쓰지 않고, 오늘을 포함한 달력 14일 창 밖 옛 스냅샷은 지운다(GA1).
    // 공유 칸의 링크 · I/O 오류(EIO · EACCES …)는 sharedError로만 남기고 아래 내보내기를 멈추지 않는다(GA2).
    const 공유방 = path.join(c.p.data, 'rsi-snapshots');
    const 시작날 = 서울날(c.now() - 13 * 86400_000);
    const 공유파일들 = 전체날짜파일들.filter((f) => { const 날짜 = f.slice(0, 10); return 날짜 >= 시작날 && 날짜 <= 오늘; });
    let 공유 = 0, 공유오류 = null;
    try {
      if (링크없는폴더(c.p.data, 공유방) === 'ok') {
        for (const f of 공유파일들) if (원자복사(path.join(방, 'snapshots', f), path.join(공유방, f), 0o640)) 공유 += 1;
        for (const old of 보통파일들(공유방, (x) => /^\d{4}-\d{2}-\d{2}\.json$/.test(x))) if (!공유파일들.includes(old)) fs.rmSync(path.join(공유방, old), { force: true });
      } else 공유오류 = 'SHARED_DIR_MISSING';
    } catch (e) {
      공유오류 = e instanceof 링크오류 ? e.code : (e?.code || 'SHARED_IO_ERROR');
      c.log(`[rsi-health] 공유 칸 건너뜀(${공유오류})`);
    }
    if (원자복사(path.join(방, 'workspace-decisions.json'), path.join(c.p.exports, 'rsi', 'workspace-decisions.json'), 0o640)) n += 1;
    const 올림 = 결과로(r2);
    const detail = { exported: n, shared: 공유, ...(공유오류 ? { sharedError: 공유오류 } : {}), upload: 올림.code || 'ok' };
    if (올림.status === 'failed') return { status: 'failed', code: `UPLOAD_${올림.code}`, error: 올림.error, detail };
    // 문서 정리는 수 · 일요일(또는 --강제)에만 한다.
    if (!c.force && ![0, 3].includes(서울요일(c.now()))) return { status: 'ok', code: null, detail };
    const key = `doc-diet-${오늘}`;
    const 있음 = 작업대기중(c, 'rsi-health');
    if (있음) return { ...있음, detail: { ...detail, ...있음.detail } };
    const 스냅값 = JSON읽기(스냅, {}) || {};
    return 무겁게(c, 8 * 분, async () => {
      const m = await 모델(c, w, {
        용도: 'rsi-health', 입력: 지시.문서정리({ 오늘, 후보: 가리기(JSON.stringify(스냅값.후보 || 스냅값.지침 || {}, null, 1), 8000) }),
        allow: ['Read', 'Glob', 'Grep', 'Edit(docs/**)', 'Bash(git diff:*)'], 비용상한USD: 8, 뒤분: 14,
      });
      const 바뀐 = 변경수집(w.dir, 'rsi-health').map((x) => x.path);
      const 실패 = 바뀐.length ? await 관련시험(c, w, 바뀐) : null;
      if (실패) { await 알리기(c, '[시스템 건강] 문서 정리를 했지만 시험이 통과하지 않아 내보내지 않았어요.'); return { ...실패, detail }; }
      return 패치로(c, w, { jobId: 'rsi-health', targetKey: key, commitMessage: `docs: 근거 있는 문서 정리 ${오늘}`, 제목: '시스템 건강 · 문서 정리', 요약: 요약글(m.글), 더할: detail });
    });
  });
}

export { rsiHealth };
