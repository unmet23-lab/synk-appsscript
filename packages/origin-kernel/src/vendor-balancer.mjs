// 멀티벤더 밸런서 — 마스터 설계 7-3절 1번 · 7-2절 「효율성」.
//
// 작업 종류와 실시간 잔여 한도 스냅샷을 받아 결정론으로 실행 줄을 고른다. 한 벤더의 주간 한도가 100% 차도(잔여 0%)
// 다른 줄로 넘어가 회차가 2초 만에 멈추지 않게 한다. 쓸 수 있는 줄이 하나도 없을 때만 ALL_VENDORS_EXHAUSTED다.
//
//   ui_experience  화면 · 체험      → 원격 오푸스 8슬롯(--로컬대체) → 로컬 GPT워커 Sol → 네온
//   backend_auto   백엔드 · 자동화 · 시험 → 로컬 GPT워커 Sol → 원격 오푸스 → 로컬 GPT워커 Astra (r3Escalated면 Astra 먼저)
//   core_astra_r3  핵심 난제 핀셋     → 로컬 GPT워커 Astra(r3) → 원격 오푸스 → 로컬 GPT워커 Sol
//   public_copy    대외 신뢰도 카피   → 네온 → 카본 (AI 운영원칙: 네온 · 카본 전담, 오푸스 초안 금지 — 다른 벤더로 넘기지 않는다)
//
// 스냅샷: 줄마다 따로 볼 수 있다(같은 벤더 안 네온 → 카본, Sol → Astra 넘김이 실제로 되게). 줄 하나의 상태는 이 차례로 찾는다.
//   quotas.lanes[줄] → quotas[줄] → quotas['벤더:별칭'] → quotas[별칭] → quotas[벤더]
//   예: neon → quotas.lanes.neon · quotas.neon · quotas['gemini:neon'] · quotas.gemini
//       gpt-sol → quotas.lanes['gpt-sol'] · quotas['gpt-sol'] · quotas['openai:sol'] · quotas.sol · quotas.openai
// 각 상태는 { remainingPct, freeSlots? }. 아무 상태도 없는 줄은 쓸 수 없는 것으로 본다(Fail-Closed).

export const TASK_KINDS = Object.freeze(['ui_experience', 'backend_auto', 'core_astra_r3', 'public_copy']);

export const LANES = Object.freeze({
  'remote-opus': Object.freeze({ vendor: 'claude', alias: 'opus', label: '원격 오푸스 8슬롯', model: 'claude-opus-5-5', command: Object.freeze(['node', 'tools/원격오푸스워커.js', '--로컬대체']), maxSlots: 8 }),
  'gpt-sol': Object.freeze({ vendor: 'openai', alias: 'sol', label: '로컬 격리 GPT워커(Sol)', model: 'sol', command: Object.freeze(['node', 'tools/GPT워커.js', '--모델', 'sol']) }),
  'gpt-astra': Object.freeze({ vendor: 'openai', alias: 'astra', label: '로컬 격리 GPT워커(Astra r3)', model: 'astra', command: Object.freeze(['node', 'tools/GPT워커.js', '--모델', 'astra', '--사유', 'core_astra_r3']) }),
  // 네온은 Antigravity 심층 모델, 카본은 agy 카본 호출 — 실행 명령과 모델 식별자를 따로 둔다
  neon: Object.freeze({ vendor: 'gemini', alias: 'neon', label: '네온 슬롯', model: 'gemini-4-neon', command: Object.freeze(['agy', '-p', '--model', 'gemini-4-neon']) }),
  carbon: Object.freeze({ vendor: 'gemini', alias: 'carbon', label: '카본 슬롯', model: 'gemini-4-carbon-high', command: Object.freeze(['agy', '-p', '--model', 'gemini-4-carbon-high']) }),
});

export const ROUTES = Object.freeze({
  ui_experience: Object.freeze(['remote-opus', 'gpt-sol', 'neon']),
  backend_auto: Object.freeze(['gpt-sol', 'remote-opus', 'gpt-astra']),
  core_astra_r3: Object.freeze(['gpt-astra', 'remote-opus', 'gpt-sol']),
  public_copy: Object.freeze(['neon', 'carbon']),
});

// 정책으로 다른 벤더에 넘기지 않는 작업 — 이 줄들이 막히면 다른 벤더 상태와 상관없이 POLICY_LOCKED_LANES_EXHAUSTED로 기다린다
export const POLICY_LOCKED = Object.freeze({ public_copy: '대외 신뢰도 글쓰기는 네온 · 카본 전담(오푸스 초안 금지)' });

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** 줄 하나의 한도 상태 — 줄별 칸이 있으면 그것을, 없으면 벤더 칸을 본다. 돌려줌 { snapshot, source } 또는 null. */
export function laneSnapshot(lane, quotas) {
  const meta = LANES[lane];
  if (!meta || !isObj(quotas)) return null;
  const keys = [];
  if (isObj(quotas.lanes)) {
    for (const k of [lane, `${meta.vendor}:${meta.alias}`, meta.alias]) if (isObj(quotas.lanes[k])) return { snapshot: quotas.lanes[k], source: `lanes.${k}` };
  }
  keys.push(lane, `${meta.vendor}:${meta.alias}`, meta.alias, meta.vendor);
  for (const k of keys) if (isObj(quotas[k])) return { snapshot: quotas[k], source: k };
  return null;
}

function laneAvailable(lane, quotas) {
  const found = laneSnapshot(lane, quotas);
  if (!found) return { ok: false, why: 'no_snapshot' };
  const q = found.snapshot;
  const pct = q.remainingPct;
  if (typeof pct !== 'number' || !Number.isFinite(pct) || pct <= 0) return { ok: false, why: 'exhausted', source: found.source };
  if (q.freeSlots !== undefined) {
    const s = q.freeSlots;
    if (typeof s !== 'number' || !Number.isFinite(s) || s <= 0) return { ok: false, why: 'no_free_slot', source: found.source };
  }
  return { ok: true, pct, source: found.source };
}

function anyVendorAvailable(quotas) {
  return Object.keys(LANES).some((l) => laneAvailable(l, quotas).ok);
}

/** 작업의 줄 차례 — backend_auto에 r3Escalated가 켜지면 Astra를 맨 앞으로 올린다. */
export function routeOrder(taskKind, { r3Escalated = false } = {}) {
  const order = [...ROUTES[taskKind]];
  if (r3Escalated === true && taskKind === 'backend_auto') return ['gpt-astra', ...order.filter((l) => l !== 'gpt-astra')];
  return order;
}

const picked = (taskKind, lane, i, tried, source) => ({
  ok: true, taskKind, lane, vendor: LANES[lane].vendor, label: LANES[lane].label, model: LANES[lane].model, command: [...LANES[lane].command], fallbackUsed: i > 0, quotaSource: source, tried,
});

/**
 * 실행 줄 고르기. 돌려줌:
 *   { ok: true, taskKind, lane, vendor, label, model, command, fallbackUsed, quotaSource, tried }
 *   { ok: false, error: 'ALL_VENDORS_EXHAUSTED' | 'POLICY_LOCKED_LANES_EXHAUSTED' | 'UNKNOWN_TASK_KIND', tried }
 */
export function routeTask({ taskKind, quotas, r3Escalated = false } = {}) {
  if (!TASK_KINDS.includes(taskKind)) return { ok: false, error: 'UNKNOWN_TASK_KIND', taskKind, tried: [] };
  const tried = [];
  const order = routeOrder(taskKind, { r3Escalated });
  for (let i = 0; i < order.length; i += 1) {
    const lane = order[i];
    const a = laneAvailable(lane, quotas);
    tried.push({ lane, vendor: LANES[lane].vendor, ok: a.ok, ...(a.ok ? {} : { why: a.why }) });
    if (a.ok) return picked(taskKind, lane, i, tried, a.source);
  }
  // 정책 잠금 작업은 허용 줄이 모두 막히면 다른 벤더 상태와 상관없이 언제나 같은 답을 낸다
  if (POLICY_LOCKED[taskKind]) return { ok: false, error: 'POLICY_LOCKED_LANES_EXHAUSTED', taskKind, why: POLICY_LOCKED[taskKind], tried };
  if (!anyVendorAvailable(quotas)) return { ok: false, error: 'ALL_VENDORS_EXHAUSTED', taskKind, tried };
  // 정의된 줄이 모두 막혔지만 다른 줄이 살아 있다 — 남은 줄 가운데 잔여가 가장 큰 것으로 넘긴다(무중단)
  const spare = Object.keys(LANES)
    .filter((l) => !order.includes(l) && laneAvailable(l, quotas).ok)
    .sort((a, b) => laneAvailable(b, quotas).pct - laneAvailable(a, quotas).pct || a.localeCompare(b))[0];
  if (spare) return picked(taskKind, spare, order.length, tried, laneAvailable(spare, quotas).source);
  return { ok: false, error: 'ALL_VENDORS_EXHAUSTED', taskKind, tried };
}
