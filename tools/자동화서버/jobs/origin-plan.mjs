import * as 지시 from '../lib/지시문.mjs';
import { 가린끝, 커밋있나, 서울날, 서울자정 } from '../lib/공통.mjs';
import { 분, 노드, 알리기, 사본에서, 무겁게, 시한, 읽기도구, 모델, 패치로, 작업대기중, 요약글, 판환경, 판도구 } from './shared.mjs';

async function originPlan(c) {
  const 오늘 = 서울날(c.now());
  return 사본에서(c, 'origin-plan', async (w) => {
    if (!c.force && 커밋있나(w.dir, /^오리진 기획/, 서울자정(c.now()))) return { status: 'skipped', code: 'ALREADY_DONE' };
    const 있음 = 작업대기중(c, 'origin-plan');
    if (있음) return 있음;
    return 무겁게(c, 20 * 분, async () => {
      const r = await 모델(c, w, {
        용도: 'origin-plan', 입력: 지시.기획({ 오늘 }), allow: [...읽기도구, 'Edit(docs/오리진/판/**)', 'Edit(docs/오리진/수집함/**)', ...판도구('보기', '다음', '새로', '적기', '점검', '숫자')],
        비용상한USD: 20, env: 판환경(w), 뒤분: 7,
      });
      const t = await 노드(c, w.dir, 'tools/오리진판.js', ['점검'], { env: 판환경(w), timeoutMs: 시한(c, 3) });
      if (t.code !== 0) { await 알리기(c, '[오리진 기획] 장이 점검을 통과하지 않아 내보내지 않았어요.'); return { status: 'failed', code: 'BOARD_CHECK', error: 가린끝(t.out || t.err, 300) }; }
      return 패치로(c, w, { jobId: 'origin-plan', targetKey: 오늘, commitMessage: `오리진 기획 ${오늘}: 서버 회차`, 제목: '오리진 기획', 요약: 요약글(r.글) });
    });
  });
}

export { originPlan };
