'use strict';
// 솔리오 유료 9(12-04): LLM 협업 워크플로우 지도와 원클릭 검수 · 수집 모델 바꾸기.
// - 저장: userData/SolioWorkflowConfig/m-<회원 번호 SHA-256>.json. 회원마다 한 줄 차례, 임시 파일 + rename, 이름 바꾸기 앞뒤의 로그인 확인.
// - 회원은 getAuthState()에서만 읽는다. 구독 연결은 getSubscriptions()의 회사별 참 · 거짓만 읽는다(이메일 · 비밀값은 받지 않는다).
// - 자동 점검: 작성과 1차 검수가 같은 회사면 SAME_VENDOR_REVIEW, 연결하지 않은 회사의 모델을 맡긴 자리는 UNCONNECTED_VENDOR.
const {fail, createLogin, memberBase, readMemberJson, writeAtomic, createLine, fsp} = require('./solio-member-file.cjs');

const model = (id, name, vendor, tier, description) => Object.freeze({id, name, vendor, tier, description});
const WORKFLOW_MODELS = Object.freeze([
  model('claude-opus-5-5', 'Claude Opus 5.5', 'claude', 'high', '복잡한 구현과 긴 문서 작성에 강합니다'),
  model('claude-fable-5-2', 'Claude Fable 5.2', 'claude', 'high', '설계 검토와 최종 품질 검수에 강합니다'),
  model('claude-haiku-5-5', 'Claude Haiku 5.5', 'claude', 'light', '빠르고 가벼운 1단계 분류에 맞습니다'),
  model('gpt-6.2-sol-max', 'GPT 6.2 SOL MAX', 'gpt', 'high', '독립 교차 검수와 웹 수집 조사에 강합니다'),
  model('gpt-6.2-astra', 'GPT 6.2 Astra', 'gpt', 'high', '백엔드 구조 점검과 정밀 분석에 강합니다'),
  model('gpt-6-luna', 'GPT 6 Luna', 'gpt', 'light', '낮은 비용으로 빠른 1차 탐색을 맡습니다'),
  model('gemini-4-neon', 'Gemini 4 Neon', 'gemini', 'high', '전체 기획 조율과 심층 리서치에 강합니다'),
  model('gemini-4-carbon-high', 'Gemini 4 Carbon', 'gemini', 'high', '화면 점검과 오픈소스와 디자인 수집에 강합니다'),
]);
const MODEL_BY_ID = new Map(WORKFLOW_MODELS.map(m => [m.id, m]));
const node = (id, group, name, defaultModel, fallback) => Object.freeze({id, group, name, defaultModel, fallback});
const WORKFLOW_NODES = Object.freeze([
  node('writer', 'work', '작성과 구현', 'claude-opus-5-5', 'gpt-6.2-astra'),
  node('reviewPrimary', 'review', '1차 교차 검수', 'gpt-6.2-sol-max', 'gemini-4-carbon-high'),
  node('reviewFinal', 'review', '2차 최종 검수', 'claude-fable-5-2', 'claude-opus-5-5'),
  node('collectDesign', 'collect', '디자인 참고 수집', 'gpt-6.2-sol-max', 'gemini-4-carbon-high'),
  node('collectOss', 'collect', 'GitHub와 허깅페이스 수집', 'gemini-4-carbon-high', 'gpt-6.2-sol-max'),
  node('collectContests', 'collect', '공모전과 지원사업 수집', 'gpt-6.2-sol-max', 'gemini-4-neon'),
]);
const NODE_IDS = Object.freeze(WORKFLOW_NODES.map(n => n.id));
const DEFAULT_ASSIGNMENTS = Object.freeze(Object.fromEntries(WORKFLOW_NODES.map(n => [n.id, n.defaultModel])));
const preset = (id, name, description, assignments) => Object.freeze({id, name, description, assignments: Object.freeze(assignments)});
const WORKFLOW_PRESETS = Object.freeze([
  preset('solio_recommended', '솔리오 추천 균형 구성', '작성은 Claude Opus 5.5, 1차 검수는 GPT 6.2 SOL MAX, 2차 검수는 Claude Fable 5.2, 수집은 GPT와 Gemini가 나눠 맡습니다.',
    {...DEFAULT_ASSIGNMENTS}),
  preset('speed_saving', '토큰 절약 빠른 구성', '가벼운 모델을 먼저 써서 빠르고 적은 사용량으로 돌립니다.',
    {writer: 'claude-haiku-5-5', reviewPrimary: 'gpt-6-luna', reviewFinal: 'claude-haiku-5-5', collectDesign: 'gpt-6-luna', collectOss: 'gpt-6-luna', collectContests: 'gpt-6-luna'}),
  preset('gpt_lead', 'GPT 중심 구성', '작성은 GPT 6.2 Astra, 1차 검수는 Claude Fable 5.2, 2차 검수는 Gemini 4 Carbon이 맡습니다.',
    {writer: 'gpt-6.2-astra', reviewPrimary: 'claude-fable-5-2', reviewFinal: 'gemini-4-carbon-high', collectDesign: 'gpt-6.2-sol-max', collectOss: 'gpt-6.2-sol-max', collectContests: 'gpt-6.2-sol-max'}),
  preset('claude_lead', 'Claude 중심 구성', '작성은 Claude Opus 5.5, 1차 검수는 GPT 6.2 SOL MAX, 2차 검수는 Gemini 4 Carbon이 맡습니다.',
    {writer: 'claude-opus-5-5', reviewPrimary: 'gpt-6.2-sol-max', reviewFinal: 'gemini-4-carbon-high', collectDesign: 'gemini-4-carbon-high', collectOss: 'gemini-4-carbon-high', collectContests: 'gemini-4-neon'}),
]);
const PRESET_BY_ID = new Map(WORKFLOW_PRESETS.map(p => [p.id, p]));
const VENDORS = Object.freeze(['claude', 'gpt', 'gemini']);

function normalise(raw) {
  const assignments = {...DEFAULT_ASSIGNMENTS};
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) && raw.assignments && typeof raw.assignments === 'object' ? raw.assignments : {};
  for (const id of NODE_IDS) if (typeof src[id] === 'string' && MODEL_BY_ID.has(src[id])) assignments[id] = src[id];
  // 손님이 직접 고른 자리. 나머지 자리는 추천 값을 보여 줄 뿐 실제 일의 모델을 바꾸지 않는다
  const chosen = NODE_IDS.filter(id => (Array.isArray(raw?.chosen) ? raw.chosen.includes(id) : assignments[id] !== DEFAULT_ASSIGNMENTS[id]));
  // 고른 자리가 하나도 없으면 초기화한 상태다
  const updatedAt = chosen.length && Number.isSafeInteger(raw?.updatedAt) && raw.updatedAt > 0 ? raw.updatedAt : null;
  return {v: 1, assignments, chosen, updatedAt};
}
/* 지금 배정이 프리셋 하나와 똑같으면 그 프리셋 번호 */
const presetOf = assignments => WORKFLOW_PRESETS.find(p => NODE_IDS.every(id => p.assignments[id] === assignments[id]))?.id ?? null;
/* 자동 점검. connected는 회사별 참 · 거짓(모르면 null) */
function warningsFor(assignments, connected) {
  const out = [];
  const writer = MODEL_BY_ID.get(assignments.writer), review = MODEL_BY_ID.get(assignments.reviewPrimary);
  if (writer && review && writer.vendor === review.vendor) {
    out.push({code: 'SAME_VENDOR_REVIEW', nodes: ['writer', 'reviewPrimary'], vendor: writer.vendor,
      message: '작성과 1차 검수를 같은 회사 모델이 맡고 있어요. 다른 회사 모델로 검수하면 놓친 문제를 더 잘 찾습니다.'});
  }
  if (connected) {
    for (const n of WORKFLOW_NODES) {
      const m = MODEL_BY_ID.get(assignments[n.id]);
      if (m && connected[m.vendor] === false) out.push({code: 'UNCONNECTED_VENDOR', node: n.id, vendor: m.vendor, model: m.id,
        message: `${n.name}에 고른 ${m.name}의 구독이 아직 연결되지 않았어요.`});
    }
  }
  return out;
}

function createSolioWorkflowConfig({userData, getAuthState, getSubscriptions = null, allowed = () => true, fsImpl = fsp, now = Date.now, onChanged = () => {}} = {}) {
  if (typeof userData !== 'string' || !userData) throw new TypeError('userData is required');
  const {login, same, matches} = createLogin(getAuthState);
  const base = memberBase(fsImpl, userData, 'SolioWorkflowConfig'), root = base.root;
  const line = createLine();
  let cache = null;
  let epoch = 0; // accountChanged()마다 오른다. 그 전에 시작한 쓰기는 파일을 바꾸지 못한다
  const changed = () => { try { onChanged(); } catch {} };
  const mine = held => cache && cache.id === held.id && cache.generation === held.generation ? cache.config : null;

  /* 구독 연결: 회사별 참 · 거짓만 꺼낸다. 읽지 못하면 null(경고를 내지 않는다) */
  async function connectedNow() {
    if (typeof getSubscriptions !== 'function') return null;
    let raw;
    try { raw = await getSubscriptions(); } catch { return null; }
    if (!raw || typeof raw !== 'object') return null;
    return Object.fromEntries(VENDORS.map(v => [v, raw[v] === true ? true : raw[v] === false ? false : null]));
  }
  /* 유료 기능을 쓸 수 있는 계정인지. 알 수 없으면 막는다 */
  async function permit(held) {
    let ok = false;
    try { ok = await allowed({synk_user_id: held.id, sessionGeneration: held.generation}) === true; } catch { ok = false; }
    if (!same(held)) throw fail('AUTH_CHANGED');
    if (!ok) throw fail('NOT_ALLOWED');
  }
  const codeOf = e => (['AUTH_CHANGED', 'NOT_ALLOWED'].includes(e.code) ? e.code : 'STORAGE');
  async function load(held) {
    const hit = mine(held);
    if (hit) return structuredClone(hit);
    if (!same(held)) throw fail('AUTH_CHANGED');
    let raw;
    try { raw = await readMemberJson(fsImpl, base, held.id); } catch (e) { if (e.code !== 'BROKEN') throw e; raw = null; }
    if (!same(held)) throw fail('AUTH_CHANGED');
    const config = normalise(raw);
    cache = {id: held.id, generation: held.generation, config};
    return structuredClone(config);
  }
  async function view(held, config) {
    const connected = await connectedNow();
    if (!same(held)) throw fail('AUTH_CHANGED');
    return {ok: true, models: WORKFLOW_MODELS.map(m => ({...m})),
      nodes: WORKFLOW_NODES.map(n => ({...n, model: config.assignments[n.id]})),
      presets: WORKFLOW_PRESETS.map(p => ({id: p.id, name: p.name, description: p.description, assignments: {...p.assignments}})),
      assignments: {...config.assignments}, preset: presetOf(config.assignments), connected, warnings: warningsFor(config.assignments, connected), updatedAt: config.updatedAt,
      overrideActive: Boolean(config.updatedAt)};
  }
  async function mutate(change) {
    const held = login();
    if (!held) return {ok: false, code: 'SIGN_IN_REQUIRED'};
    const began = epoch, live = () => epoch === began && same(held);
    try {
      await permit(held);
      const config = await line(held.id, async () => {
        const config = await load(held);
        config.updatedAt = now();
        change(config);
        await permit(held); // 차례를 기다리는 사이 권한이 거두어졌을 수 있다
        if (!live()) throw fail('AUTH_CHANGED');
        // 임시 파일을 쓰는 사이 권한이 거두어졌으면 바꿔 넣지 않는다
        await writeAtomic(fsImpl, base, held.id, JSON.stringify(config), live, () => permit(held));
        if (!same(held)) { if (mine(held)) cache = null; throw fail('AUTH_CHANGED'); }
        cache = {id: held.id, generation: held.generation, config: structuredClone(config)};
        return config;
      });
      const out = await view(held, config);
      changed();
      return out;
    } catch (e) { return {ok: false, code: codeOf(e)}; }
  }

  async function snapshot() {
    const held = login();
    if (!held) return {ok: false, code: 'SIGN_IN_REQUIRED'};
    try {
      await permit(held);
      const out = await view(held, await line(held.id, () => load(held)));
      await permit(held);
      return out;
    } catch (e) { return {ok: false, code: codeOf(e)}; }
  }
  function setAssignment(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== 2 ||
        !NODE_IDS.includes(input.nodeId) || !MODEL_BY_ID.has(input.modelId)) return Promise.resolve({ok: false, code: 'VALUE'});
    return mutate(config => { config.assignments[input.nodeId] = input.modelId; config.chosen = NODE_IDS.filter(id => id === input.nodeId || config.chosen.includes(id)); });
  }
  function applyPreset(presetId) {
    const p = typeof presetId === 'string' ? PRESET_BY_ID.get(presetId) : null;
    if (!p) return Promise.resolve({ok: false, code: 'VALUE'});
    return mutate(config => { config.assignments = {...p.assignments}; config.chosen = [...NODE_IDS]; });
  }
  function reset() { return mutate(config => { config.assignments = {...DEFAULT_ASSIGNMENTS}; config.chosen = []; config.updatedAt = null; }); }
  /* 다른 기능(공모전 수집 등)이 지금 회원의 한 자리 모델을 읽는다 */
  async function modelFor(nodeId) {
    const held = login();
    if (!held || !NODE_IDS.includes(nodeId)) return null;
    try { const config = await line(held.id, () => load(held)); return same(held) ? MODEL_BY_ID.get(config.assignments[nodeId]) || null : null; }
    catch { return null; }
  }
  /* 손님이 그 자리에 직접 고른 모델 번호. 고르지 않았거나 다른 로그인 · 허용되지 않은 계정이면 null */
  async function assignedModel(account, nodeId) {
    const held = login();
    if (!held || !matches(held, account) || !NODE_IDS.includes(nodeId)) return null;
    try {
      await permit(held);
      const config = await line(held.id, () => load(held));
      return same(held) && config.chosen.includes(nodeId) ? config.assignments[nodeId] : null;
    } catch { return null; }
  }
  function accountChanged() { epoch++; cache = null; changed(); }

  return {snapshot, setAssignment, applyPreset, reset, modelFor, assignedModel, accountChanged, root};
}

module.exports = {createSolioWorkflowConfig, warningsFor, presetOf, normalise, WORKFLOW_MODELS, WORKFLOW_NODES, WORKFLOW_PRESETS, DEFAULT_ASSIGNMENTS, NODE_IDS, VENDORS};
