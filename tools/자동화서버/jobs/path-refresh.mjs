import fs from 'node:fs';
import path from 'node:path';
import * as 지시 from '../lib/지시문.mjs';
import { 가린끝, 커밋있나, 서울날, 서울시, 서울자정 } from '../lib/공통.mjs';
import { 분, 시간, 도구, 노드, JSON풀기, 알리기, 사본에서, 무겁게, 시한, 읽기도구, 모델, 패치로, 작업대기중, 요약글, 가둔노드, 시험 } from './shared.mjs';

// ---------- PATH 자료 ----------

async function pathRefresh(c) {
  const 오늘 = 서울날(c.now());
  const 시 = 서울시(c.now());
  // 정해진 때가 아니면 돌지 않는다. 밀린 오전 회차가 낮에 깨어나 오후 회차 자리를 차지하지 못하게 한다(GB11).
  if (!c.force && !((시 >= 4 && 시 < 12) || 시 >= 16)) return { status: 'skipped', code: 'OUT_OF_WINDOW', detail: { hour: 시 } };
  const 오전 = 시 < 12;
  const 회차 = 오전 ? '05' : '17';
  const 부터 = 서울자정(c.now()) + (오전 ? 0 : 12 * 시간);
  return 사본에서(c, 'path-refresh', async (w) => {
    if (!c.force && 커밋있나(w.dir, new RegExp(`^PATH 자료 확인 ${오늘} ${회차}(?:\\D|$)`), 부터)) return { status: 'skipped', code: 'ALREADY_DONE', detail: { round: 회차 } };
    const key = `${오늘}-${회차}`;
    const 있음 = 작업대기중(c, 'path-refresh');
    if (있음) return 있음;
    const 방 = path.join(c.p.data, 'path-refresh');
    const env = { SYNK_PATH_REFRESH_ROOT: 방 };
    // 이번 모델이 쓴 판단만 쓴다. 앞서 끊긴 회차의 판단 파일은 먼저 치운다.
    const 판단파일 = path.join(방, `판단_${오늘}-${회차}.json`);
    fs.rmSync(판단파일, { force: true });
    const r0 = await 노드(c, w.dir, 'tools/path자료/원문대조.mjs', ['받기', '--브라우저안함', '--json'], { env, timeoutMs: 시한(c, 30) });
    const j = r0.code === 0 ? JSON풀기(r0.out) : null;
    if (!j || !Array.isArray(j.판정)) return { status: 'failed', code: r0.code === 0 ? 'DIFF_OUTPUT' : `EXIT_${r0.code}`, error: 가린끝(r0.err, 200) };
    const 볼것 = j.판정.filter((x) => x && !x.같음).map((x) => ({ id: x.id, 종류: x.종류, 까닭: x.까닭 }));
    const detail = { round: 회차, items: j.판정.length, review: 볼것.length };
    const 마무리 = async (요약) => {
      // 확정은 모델이 고쳤을 수 있는 experiences/path-app 자료 모듈을 불러온다. 시험과 같은 샌드박스 안에서만 돌린다.
      // 확정은 장부를 바꾸므로 회차마다 꼭 한 번만 돌린다(GD6 · GD7 · CD2).
      const 판단 = fs.existsSync(판단파일) ? ['--판단', 판단파일] : [];
      const f = await 가둔노드(c, w.dir, [도구(w.dir, 'tools/path자료/원문대조.mjs'), '확정', '--같음', ...판단, '--실행'], 시한(c, 5), { env, rwBinds: [방] });
      if (f.code !== 0) return { status: 'failed', code: 'CONFIRM_FAILED', error: 가린끝(f.err || f.out, 300), detail };
      const 실패 = await 시험(c, w, /^(path자료_|path유학자료|prepare-path-app).*\.test\.m?js$/);
      if (실패) { await 알리기(c, `[PATH 자료 확인 ${오늘} ${회차}] 시험이 통과하지 않아 내보내지 않았어요.`); return { ...실패, detail }; }
      return 패치로(c, w, { jobId: 'path-refresh', targetKey: key, commitMessage: `PATH 자료 확인 ${오늘} ${회차}: 서버 회차(검토 뒤 반영)`, 제목: `PATH 자료 확인 ${오늘} ${회차}`, 요약, 더할: detail });
    };
    // 모두 같으면 확인일만 올린다(모델을 부르지 않아 비용이 없다).
    if (!볼것.length) return 마무리('공식 원문이 모두 지난번과 같아 확인일만 올렸어요.');
    return 무겁게(c, 15 * 분, async () => {
      const r = await 모델(c, w, {
        용도: 'path-refresh', 입력: 지시.PATH확인({ 오늘, 회차, 볼것: 볼것.slice(0, 80), 결과파일: j.파일, 방 }), env, 추가폴더: [방].filter((d) => fs.existsSync(d)),
        allow: [...읽기도구, 'Edit(experiences/path-app/**)', `Edit(/${방.replaceAll('\\', '/')}/**)`],
        비용상한USD: 20, 뒤분: 18,
      });
      return 마무리(요약글(r.글));
    });
  });
}

export { pathRefresh };
