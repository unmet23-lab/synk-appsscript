import fs from 'node:fs';
import path from 'node:path';
import * as 지시 from '../lib/지시문.mjs';
import { 가리기 } from '../lib/공통.mjs';
import { 분, 알리기, 사본에서, 무겁게, 읽기도구, 모델, 패치로, 대기중, 요약글, 시험 } from './shared.mjs';

// ---------- 서울 하루 ----------

async function seoulDay(c) {
  const m = await c.importExpiry(c.p.repo);
  const 지금 = new Date(c.now());
  const 오늘 = m.오늘KST(지금);
  const 잰 = await m.만료확인({ 뿌리들: [c.p.repo], 오늘, 지금: +지금 });
  const detail = { checked: 잰.확인일, left: 잰.남은날, basis: 잰.기준 };
  // 만료되는 것은 공개본이다. 공개본을 못 읽은 날에 모델을 깨우면 출처도 못 열어 크레딧만 쓴다.
  // 이때의 남은 날은 저장소 기준이라 믿을 수 없으므로 NOT_DUE보다 먼저 본다(GD12).
  if (잰.기준 !== '공개본') return { status: 'failed', code: 'PUBLIC_UNREADABLE', error: 가리기(잰.공개본?.오류 || '공개본을 읽지 못했다', 160), detail };
  if (!잰.깨울까 && !c.force) return { status: 'skipped', code: 'NOT_DUE', detail };
  return 사본에서(c, 'seoul-day', async (w) => {
    let 새확인일 = 잰.저장소확인일;
    try { if (m.저장소자료) 새확인일 = m.저장소자료(w.dir).확인일 || 새확인일; } catch { /* 위 값 */ }
    if (새확인일 && 새확인일 > 잰.확인일 && !c.force) return { status: 'skipped', code: 'WAITING_PUBLISH', detail: { ...detail, repo: 새확인일 } };
    const key = `recheck-${잰.확인일}`;
    const 있음 = 대기중(c, 'seoul-day', key);
    if (있음) return 있음;
    return 무겁게(c, 10 * 분, async () => {
      let 지난폴더 = null;
      try { 지난폴더 = fs.readdirSync(path.join(w.dir, 'experiences', 'path-travel', 'qa')).filter((x) => /^recheck-\d{8}$/.test(x)).sort().at(-1) || null; } catch { /* 없음 */ }
      const r = await 모델(c, w, {
        용도: 'seoul-day', 입력: 지시.서울하루({ ...잰, 오늘, 지난폴더 }),
        allow: [...읽기도구, 'Edit(experiences/path-travel/**)', 'Edit(experiences/path-app/**)'], 비용상한USD: 40, 뒤분: 16,
      });
      const 실패 = await 시험(c, w, /^path-travel-.*\.test\.mjs$/);
      if (실패) { await 알리기(c, `[서울 하루] 자료를 고쳤지만 시험이 통과하지 않아 내보내지 않았어요(남은 날 ${잰.남은날}일).`); return { ...실패, detail }; }
      return 패치로(c, w, { jobId: 'seoul-day', targetKey: key, commitMessage: `PATH 서울 하루 장소 자료 재확인 ${오늘}`, 제목: `서울 하루 · 남은 날 ${잰.남은날}일`, 요약: 요약글(r.글), 더할: detail });
    });
  });
}

export { seoulDay };
