import fs from 'node:fs';
import path from 'node:path';
import * as 지시 from '../lib/지시문.mjs';
import { 가린끝, git, 커밋있나, 서울날, 서울자정 } from '../lib/공통.mjs';
import { 분, 도구, 알리기, 사본에서, 무겁게, 읽기도구, 모델, 패치로, 작업대기중, 요약글, 판환경, 판도구 } from './shared.mjs';

/** 작업 장부 「한눈에」 표에 오늘 총괄 줄(| 12-04 | 총괄 |)이 있나. 다른 회차가 같은 날 쓴 줄은 세지 않는다. */
export function 장부오늘줄(글, 오늘) {
  return new RegExp(`^\\|\\s*(?:${오늘}|${오늘.slice(5)})[^|\\n]*\\|[^|\\n]*총괄`, 'm').test(String(글 || ''));
}

/** 「| 12-04 | 총괄 |」 같은 날짜 행의 날짜와 구분 칸마다 몇 줄 있나. */
const 장부행들 = (글) => {
  const 수 = new Map();
  for (const l of String(글 || '').split(/\r?\n/)) {
    const m = /^\|\s*((?:\d{4}-)?\d{2}-\d{2})\b[^|]*\|\s*([^|]*?)\s*(?:\||$)/.exec(l);
    if (m) { const k = `${m[1]}|${m[2]}`; 수.set(k, (수.get(k) || 0) + 1); }
  }
  return 수;
};
/** 옛 장부의 날짜 행이 새 장부에 모두 남아 있나 → 사라진 행 열쇠들(GD8). */
export function 사라진장부행(옛글, 새글) {
  const 새 = 장부행들(새글);
  return [...장부행들(옛글)].filter(([k, n]) => (새.get(k) || 0) < n).map(([k]) => k);
}

async function originChief(c) {
  const 오늘 = 서울날(c.now());
  return 사본에서(c, 'origin-chief', async (w) => {
    let 장부 = '';
    try { 장부 = fs.readFileSync(path.join(w.dir, 'docs', '오리진', '작업장부.md'), 'utf8'); } catch { /* 새 장부 */ }
    if (!c.force && (장부오늘줄(장부, 오늘) || 커밋있나(w.dir, /^오리진 총괄/, 서울자정(c.now())))) return { status: 'skipped', code: 'ALREADY_DONE' };
    const 있음 = 작업대기중(c, 'origin-chief');
    if (있음) return 있음;
    return 무겁게(c, 12 * 분, async () => {
      const r = await 모델(c, w, { 용도: 'origin-chief', 입력: 지시.총괄({ 오늘 }), allow: [...읽기도구, 'Edit(docs/오리진/작업장부.md)', ...판도구('보기', '다음', '숫자')], 비용상한USD: 12, env: 판환경(w) });
      const 장부길 = 'docs/오리진/작업장부.md';
      if (git(w.dir, ['cat-file', '-e', `${w.baseSha}:${장부길}`]).code === 0) {
        const 옛 = git(w.dir, ['cat-file', 'blob', `${w.baseSha}:${장부길}`]);
        if (옛.code !== 0) return { status: 'failed', code: 'LEDGER_UNREADABLE', error: 가린끝(옛.err, 200) };
        let 새 = '';
        try { 새 = fs.readFileSync(도구(w.dir, 장부길), 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
        const 빠짐 = 사라진장부행(옛.out, 새);
        if (빠짐.length) {
          await 알리기(c, '[오리진 총괄] 작업 장부의 옛 줄이 사라져 내보내지 않았어요.');
          return { status: 'failed', code: 'LEDGER_HISTORY_DROPPED', error: '작업 장부 기존 행이 사라져 내보내지 않음', detail: { dropped: 빠짐.length } };
        }
      }
      return 패치로(c, w, { jobId: 'origin-chief', targetKey: 오늘, commitMessage: `오리진 총괄 ${오늘}: 서버 회차`, 제목: '오리진 총괄', 요약: 요약글(r.글) });
    });
  });
}

export { originChief };
