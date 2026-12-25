// 반영한 지 14일이 지난 장의 다음 행동(더 키우기, 고치기, 접기 검토)을 고른다. 성과 보고(tools/오리진성과보고.mjs)만 쓴다.
// 시험: node --test tests/오리진성과보고.test.mjs
import 성과 from './오리진성과.cjs';
import { sha256Hex } from './cortex-common.mjs';

const 기준 = 성과.기준;
const DAY_MS = 86_400_000;
export const D14_MS = 기준.관찰일수 * DAY_MS;

/** 장 번호에 사람 이름이 섞일 수 있어 원문 대신 해시를 쓴다. */
export const safeCardId = (raw) => `card-${sha256Hex(String(raw ?? '').normalize('NFC')).slice(0, 12)}`;

/** 받은 자료에 빈 곳이 있으면 판정을 미룬다. 확인할 것을 돌려준다. */
export function readingIssues(report, now) {
  const recent = s => typeof s === 'string' && Date.parse(s) <= now && now - Date.parse(s) <= 2 * DAY_MS;
  return [
    !recent(report.방문수신) && '방문 자료 수신 확인',
    !recent(report.행동수신) && '행동 자료 수신 확인',
    report.급증 !== false && '방문 급증 확인',
    report.깨진줄 !== 0 && '깨진 집계 확인',
  ].filter(Boolean);
}

/** 관찰 기간을 채우고 담당이 있으며 같은 화면을 두 장이 나눠 쓰지 않는 판정만 고른다. */
export function reactionRows(report, owners, now) {
  if (readingIssues(report, now).length) return [];
  const paths = new Set(), conflicts = new Set();
  for (const x of report.결과) {
    if (x.상태 !== '반영됨' || x.판정 === '인계됨') continue;
    if (paths.has(x.쪽)) conflicts.add(x.쪽);
    paths.add(x.쪽);
  }
  const days = 기준.관찰일수;
  return report.결과.filter((x) => owners.has(x.쪽) && x.측정대상 && x.상태 === '반영됨' && !conflicts.has(x.쪽)
    && ['수정', '확장', '폐기'].includes(x.판정) && x.id && Number.isSafeInteger(x.반영시각ms)
    && Number.isInteger(x.경과일) && x.경과일 >= days && x.한도초과합 === 0
    && Number.isInteger(x.측정일수) && x.결측일 === days - x.측정일수
    && x.결측일 >= 0 && x.결측일 / days <= 기준.결측한도
    && (x.판정 !== '폐기' || x.활성주소 === true),
  ).map((x) => ({ cardId: safeCardId(x.id), deployedAtMs: x.반영시각ms, visits: x.총방문, conversions: x.총핵심행동,
    measuredDays: x.측정일수, activeDays: x.켜진날수, verdict: x.판정 }));
}

const 행동 = { 확장: 'EXPAND', 수정: 'FIX', 폐기: 'DEPRECATE' };
const 셈인가 = (v) => Number.isSafeInteger(v) && v >= 0;

/** 화면의 판정을 숫자로 한 번 더 확인한다. 같은 장, 같은 반영, 같은 행동이면 날이 달라도 key가 같다. */
export function planD14Followup({ reactions, now }) {
  const unique = new Map();   // 같은 장이 두 번 나오면 어느 쪽도 쓰지 않는다
  for (const r of reactions) unique.set(r.cardId, unique.has(r.cardId) ? null : r);
  return [...unique].flatMap(([cardId, r]) => {
    const act = 행동[r?.verdict];
    if (!act) return [];
    const { visits, conversions, measuredDays, activeDays, deployedAtMs } = r;
    if (!(deployedAtMs > 0) || !(now - deployedAtMs >= D14_MS)) return [];
    if (![visits, conversions, measuredDays].every(셈인가) || visits < 기준.최소방문 || measuredDays > 기준.관찰일수
      || (기준.관찰일수 - measuredDays) / 기준.관찰일수 > 기준.결측한도) return [];
    const 전환율 = conversions / visits;
    if (전환율 < 기준.수정하한전환율 && visits < 기준.폐기최소방문) return [];
    if (r.verdict === '확장' && (전환율 < 기준.확장전환율 || conversions < 기준.최소핵심행동)) return [];
    if (r.verdict === '폐기' && (visits < 기준.폐기최소방문 || 전환율 >= 기준.수정하한전환율
      || !셈인가(activeDays) || activeDays < 기준.폐기주소일수)) return [];
    return [{ cardId, action: `D14_${act}`, key: sha256Hex(['D14', cardId, deployedAtMs, act].join('|')).slice(0, 16) }];
  });
}
