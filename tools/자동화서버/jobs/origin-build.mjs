import fs from 'node:fs';
import path from 'node:path';
import * as 지시 from '../lib/지시문.mjs';
import { 가린끝, JSON읽기, 원자JSON } from '../lib/공통.mjs';
import { 변경수집, 패치오류 } from '../lib/패치.mjs';
import { 분, 시간, 노드, JSON풀기, 알리기, 사본에서, 무겁게, 읽기도구, 모델, 패치로, 대기중, 요약글, 관련시험, 판환경 } from './shared.mjs';

const 구현시도 = (c) => path.join(c.p.state, 'build-attempts.json');
const 쿨다운ms = 7 * 24 * 시간, 쿨다운횟수 = 2;
// 장 자체 때문에 생기는 실패만 센다. 키가 떨어졌거나 서버가 바쁜 것은 장의 탓이 아니다.
const 장탓 = new Set(['TEST_FAILED', 'NO_CHANGES', 'TIMEOUT', 'BUDGET_EXCEEDED']);

function 시도적기(c, id, code) {
  const all = JSON읽기(구현시도(c), {}) || {};
  if (code === null) { if (!Object.hasOwn(all, id)) return; delete all[id]; } else {
    const 옛 = Object.hasOwn(all, id) && c.now() - all[id].lastAt < 쿨다운ms ? all[id].count : 0;
    all[id] = { count: 옛 + 1, lastAt: c.now(), lastCode: code };
  }
  원자JSON(구현시도(c), all, 0o660);
}

async function originBuild(c) {
  return 사본에서(c, 'origin-build', async (w) => {
    const n = await 노드(c, w.dir, 'tools/오리진판.js', ['다음', '--수', '5', '--json'], { env: 판환경(w), timeoutMs: 2 * 분 });
    const j = n.code === 0 ? JSON풀기(n.out) : null;
    if (!j || !Array.isArray(j.장)) return { status: 'failed', code: 'BOARD_NEXT', error: 가린끝(n.err, 200) || '판을 읽지 못했다' };
    if (!j.장.length) return { status: 'skipped', code: 'NO_CARD' };
    const 시도 = JSON읽기(구현시도(c), {}) || {};
    let id = null, 기다림 = null, 쉼 = 0, 틀림 = 0;
    for (const x of j.장.slice(0, 5)) {
      const 장 = x?.id;
      if (typeof 장 !== 'string' || !/^[A-Za-z0-9가-힣_.-]{1,120}$/.test(장) || !fs.existsSync(path.join(w.dir, 'docs', '오리진', '판', `${장}.md`))) { 틀림 += 1; continue; }
      const 있음 = 대기중(c, 'origin-build', `card-${장}`);
      if (있음) { 기다림 ||= 있음; continue; }
      // 일주일 안에 두 번 실패한 장은 일주일 쉬게 하고 다음 장으로 간다(CB4).
      const s = Object.hasOwn(시도, 장) ? 시도[장] : null;
      if (s && s.count >= 쿨다운횟수 && c.now() - s.lastAt < 쿨다운ms) { 쉼 += 1; continue; }
      id = 장; break;
    }
    if (!id) return 기다림 || (쉼 || !틀림 ? { status: 'skipped', code: 'NO_ELIGIBLE_CARD', detail: { cooling: 쉼 } } : { status: 'failed', code: 'CARD_ID' });
    const key = `card-${id}`;
    return 무겁게(c, 15 * 분, async () => {
      try {
        const r = await 모델(c, w, {
          용도: 'origin-build', 입력: 지시.구현({ id }), allow: [...읽기도구, 'Edit', 'Write'], deny: ['Edit(AGENTS.md)', 'Edit(docs/_ops/**)', 'Edit(docs/AI_운영원칙.md)', 'Edit(docs/AI_계정과_크레딧.md)'],
          비용상한USD: 30, env: 판환경(w), 뒤분: 24,
        });
        const 바뀐 = 변경수집(w.dir, 'origin-build').map((x) => x.path);
        const 실패 = 바뀐.length ? await 관련시험(c, w, 바뀐) : null;
        if (실패) {
          if (장탓.has(실패.code)) 시도적기(c, id, 실패.code);
          await 알리기(c, `[오리진 구현] ${id}: 시험이 통과하지 않아 내보내지 않았어요.`);
          return { ...실패, detail: { card: id } };
        }
        const 끝 = await 패치로(c, w, { jobId: 'origin-build', targetKey: key, commitMessage: `오리진 구현: ${id} (서버 회차, 검토 뒤 반영)`, 제목: `오리진 구현 · ${id}`, 요약: 요약글(r.글), 더할: { card: id } });
        시도적기(c, id, 끝.code === 'PATCH_EXPORTED' ? null : 끝.code);
        return 끝;
      } catch (e) {
        if (e instanceof 패치오류 ? e.code !== 'GIT_FAILED' && e.code !== 'GIT_STATUS' : 장탓.has(e?.code)) 시도적기(c, id, e.code);
        throw e;
      }
    });
  });
}

export { originBuild };
