/* 솔리오 유료 9(12-04) 「AI 협업 흐름」 지도의 줄 자료와 상태. DOM이 없다.
   본체(desktop/src/solio-workflow-config.cjs snapshot)의 판을 3열 흐름 지도(기획과 작성 → 검수 → 수집)와 모델 고르기 판으로 옮긴다.
   단계 카드마다 담당 모델, 회사, 구독 연결, 예비 모델, 경고를 계산하고, 프리셋 넷과 모델 설명을 평범한 말로 둔다.
   createWorkflowMap: solioWorkflow 다리를 들고 1클릭 모델 바꾸기 · 프리셋 · 기본값 되돌리기를 보낸다. 계정이 바뀌거나 방을 닫으면 세대(gen)가 올라 늦은 답을 버린다.
   화면 글에는 가운뎃점과 줄표를 쓰지 않는다. 시험: desktop/tests/solio-workflow-map.test.mjs */
import { josa } from './solio-today.mjs';

export const WF_COLUMNS = Object.freeze([
  Object.freeze({ key: 'work', title: '기획과 작성', nodes: Object.freeze(['writer']) }),
  Object.freeze({ key: 'review', title: '검수 시스템', nodes: Object.freeze(['reviewPrimary', 'reviewFinal']) }),
  Object.freeze({ key: 'collect', title: '수집 시스템', nodes: Object.freeze(['collectDesign', 'collectOss', 'collectContests']) }),
]);
export const WF_NODE_IDS = Object.freeze(WF_COLUMNS.flatMap(c => c.nodes));
export const WF_NODE_NAMES = Object.freeze({
  writer: '작성과 구현', reviewPrimary: '1차 교차 검수', reviewFinal: '2차 최종 검수',
  collectDesign: '디자인 참고 수집', collectOss: 'GitHub와 허깅페이스 수집', collectContests: '공모전과 지원사업 수집',
});
export const WF_VENDORS = Object.freeze({ claude: 'Anthropic', gpt: 'OpenAI', gemini: 'Google' });
export const WF_PRESETS = Object.freeze([['solio_recommended', '솔리오 추천'], ['speed_saving', '속도 절약'], ['claude_lead', 'Claude 중심'], ['gpt_lead', 'GPT 중심']]);
/* 구성마다 무엇이 다른지 한 줄. 본체 WORKFLOW_PRESETS의 실제 배정과 같은 말이다 */
export const WF_PRESET_SAY = Object.freeze({
  solio_recommended: '솔리오 추천: 작성은 Claude, 1차 검수는 GPT로 서로 다른 회사가 교차 검수합니다.',
  speed_saving: '속도 절약: 여섯 단계 모두 가벼운 모델이 맡아 빠르고 사용량이 적습니다.',
  claude_lead: 'Claude 중심: 작성은 Claude, 1차 검수는 GPT, 2차 검수와 수집은 Gemini가 맡습니다.',
  gpt_lead: 'GPT 중심: 작성과 수집은 GPT, 1차 검수는 Claude, 2차 검수는 Gemini가 맡습니다.',
});
export const WF_CUSTOM_SAY = '직접 고른 모델 구성입니다.';
/* 모델 강점 한 줄(본체 설명을 화면 말로 다듬었다) */
export const WF_MODEL_STRENGTH = Object.freeze({
  'claude-opus-5-5': '복잡한 구현과 긴 문서 작성에 강합니다',
  'claude-fable-5-2': '설계 검토와 최종 품질 검수에 강합니다',
  'claude-haiku-5-5': '빠르고 가벼운 첫 분류에 맞습니다',
  'gpt-6.3-astra-xhigh': '독립 교차 검수와 정밀 구조 점검에 강합니다',
  'gpt-6.3-astra': '일반 구현과 웹 조사에 강합니다',
  'gpt-6-luna': '적은 사용량으로 빠른 첫 탐색을 맡습니다',
  'gemini-4-neon': '전체 기획 조율과 깊은 조사에 강합니다',
  'gemini-4-carbon-high': '화면 점검과 디자인, 오픈소스 수집에 강합니다',
});
const TIER = Object.freeze({ high: '깊이', light: '속도' });
const CODE_SAY = Object.freeze({
  VALUE: '고른 값을 확인해 주세요.', SIGN_IN_REQUIRED: '로그인을 확인하는 중입니다. 잠시 뒤 다시 해 주세요.',
  NOT_ALLOWED: '이 계정에서는 AI 협업 흐름을 쓸 수 없습니다.',
  AUTH_CHANGED: '로그인이 바뀌어 저장하지 않았습니다.', STORAGE: '저장하지 못했습니다. 잠시 뒤 다시 해 주세요.',
  LAUNCHER_ONLY: '이 화면은 PC 앱에서만 바꿀 수 있습니다.', NOT_AVAILABLE: '지금은 바꿀 수 없습니다. 잠시 뒤 다시 해 주세요.',
});
export const wfCodeSay = code => (code && Object.hasOwn(CODE_SAY, code) ? CODE_SAY[code] : '저장하지 못했습니다. 잠시 뒤 다시 해 주세요.');
const clean = t => String(t || '').replace(/\s*[·—]\s*/g, ', ');

const modelsOf = snap => (Array.isArray(snap?.models) ? snap.models.filter(m => m && typeof m.id === 'string') : []);
const modelOf = (snap, id) => modelsOf(snap).find(m => m.id === id) || null;
const nodeOf = (snap, id) => (Array.isArray(snap?.nodes) ? snap.nodes.find(n => n && n.id === id) : null) || null;
/* 회사 구독 연결 글. 모르면 빈 글 */
export const wfConn = (snap, vendor) => { const c = snap?.connected?.[vendor]; return c === true ? '연결됨' : c === false ? '미연결' : ''; };

/* 경고: 본체가 계산한 것을 쓰고, 없으면 같은 규칙으로 센다 */
export function wfWarnings(snap) {
  if (Array.isArray(snap?.warnings)) return snap.warnings.filter(w => w && typeof w.code === 'string');
  const out = [], a = snap?.assignments || {}, w = modelOf(snap, a.writer), r = modelOf(snap, a.reviewPrimary);
  if (w && r && w.vendor === r.vendor) out.push({ code: 'SAME_VENDOR_REVIEW', nodes: ['writer', 'reviewPrimary'], vendor: w.vendor });
  return out;
}
/* 단계 카드 오른쪽 위의 경고. 같은 회사 검수만 적는다. 미연결은 카드 아래 「구독 미연결」 한 번으로 족하다 */
function nodeWarn(warns, id) {
  if (warns.some(w => w.code === 'SAME_VENDOR_REVIEW' && Array.isArray(w.nodes) && w.nodes.includes(id))) return '작성과 같은 회사';
  return '';
}

/* 큰 결론 문장 두 줄 */
export function wfHeadline(snap) {
  if (!snap) return ['AI 협업 흐름을 읽는 중입니다.', ''];
  if (snap.ok === false) return ['AI 협업 흐름을 읽지 못했습니다.', wfCodeSay(snap.code)];
  const warns = wfWarnings(snap);
  if (warns.some(w => w.code === 'SAME_VENDOR_REVIEW')) return ['작성과 1차 검수가 같은 회사 모델로 묶여 있습니다.', '1차 교차 검수를 다른 회사 모델로 바꾸면 놓친 문제를 더 잘 찾습니다.'];
  const off = warns.filter(w => w.code === 'UNCONNECTED_VENDOR');
  if (off.length) return ['지금 AI 협업 흐름과 담당 모델입니다.', `${off.length}단계는 고른 모델의 구독이 아직 연결되지 않았습니다. 구독 방에서 연결하면 바로 씁니다.`];
  const preset = WF_PRESETS.find(([id]) => id === snap.preset);
  return ['지금 AI 협업 흐름과 담당 모델입니다.', preset ? `${preset[1]} 구성입니다. 단계를 누르면 아래에서 담당 모델을 바꿀 수 있습니다.` : '단계를 누르면 아래에서 담당 모델을 바꿀 수 있습니다.'];
}

/* 지도 장면. ui: { sel, busy, live, error } */
export function wfMapScene(snap, ui = {}) {
  const say = wfHeadline(snap);
  if (!snap) return { stage: 'loading', say, live: ui.live || '' };
  if (snap.ok === false) return { stage: 'error', say, live: ui.live || '', retry: { label: ui.loading ? '불러오는 중' : '다시 불러오기', off: !!ui.loading } };
  const a = snap.assignments || {}, warns = wfWarnings(snap);
  const sel = WF_NODE_IDS.includes(ui.sel) ? ui.sel : 'reviewPrimary';
  const card = id => {
    const m = modelOf(snap, a[id]), n = nodeOf(snap, id), fb = modelOf(snap, n?.fallback);
    return { id, name: WF_NODE_NAMES[id], model: m ? m.name : '고르지 않음', vendor: m ? WF_VENDORS[m.vendor] || '' : '', conn: m ? wfConn(snap, m.vendor) : '',
      fallback: fb ? fb.name : '', sel: id === sel, warn: nodeWarn(warns, id) };
  };
  const warnLines = warns.map(w => ({ off: w.code === 'UNCONNECTED_VENDOR', text: w.code === 'SAME_VENDOR_REVIEW' ? '작성과 1차 검수를 같은 회사 모델이 맡고 있습니다. 다른 회사 모델로 검수하면 놓친 문제를 더 잘 찾습니다.'
    : w.code === 'UNCONNECTED_VENDOR' ? `${WF_NODE_NAMES[w.node] || '한 단계'}에 고른 ${modelOf(snap, w.model)?.name || '모델'}의 구독이 아직 연결되지 않았습니다.` : clean(w.message) })).filter(w => w.text);
  const cur = modelOf(snap, a[sel]), node = nodeOf(snap, sel), fb = modelOf(snap, node?.fallback);
  return {
    stage: 'ready', say, busy: ui.busy || null, live: ui.live || '', error: ui.error || '',
    presets: WF_PRESETS.map(([id, label]) => ({ id, label, on: snap.preset === id })),
    presetSay: Object.hasOwn(WF_PRESET_SAY, snap.preset ?? '') ? WF_PRESET_SAY[snap.preset] : WF_CUSTOM_SAY,
    columns: WF_COLUMNS.map(c => ({ key: c.key, title: c.title, cards: c.nodes.map(card) })),
    warnings: warnLines.map(w => w.text),
    // 구독을 연결하러 가는 단추는 미연결 경고 첫 줄 옆에 한 번만 둔다
    warnItems: warnLines.map((w, i) => ({ text: w.text, subs: w.off && warnLines.findIndex(x => x.off) === i })),
    picker: {
      nodeId: sel, title: `${WF_NODE_NAMES[sel]} 담당 모델 고르기`, current: cur ? cur.name : '',
      models: modelsOf(snap).map(m => ({ id: m.id, name: m.name, vendor: WF_VENDORS[m.vendor] || '', strength: WF_MODEL_STRENGTH[m.id] || clean(m.description), tier: TIER[m.tier] || '',
        conn: wfConn(snap, m.vendor), on: m.id === a[sel] })),
      fallback: fb ? fb.name : '',
      fallbackNote: '예비 모델은 담당 모델이 답하지 못할 때 대신 맡습니다. 지금은 솔리오가 단계마다 정해 둔 모델을 씁니다.',
    },
  };
}

/* 상태와 동작. api: window.synkDesktop.solioWorkflow */
export function createWorkflowMap({ api = null, changed = () => {} } = {}) {
  const has = name => !!api && typeof api[name] === 'function';
  let gen = 0, seq = 0, account = null, snap = null, sel = 'reviewPrimary', busy = null, live = '', error = '', off = null;
  // loading: 조회를 기다리는 중. pendingReload: 저장하는 동안 「바뀌었다」는 알림이 왔다. retried: 실패한 조회를 그리기가 한 번 다시 부탁했다(끝없이 되풀이하지 않게)
  let loading = false, pendingReload = false, retried = false;
  const call = (name, ...a) => { try { return Promise.resolve(api[name](...a)).catch(() => null); } catch { return Promise.resolve(null); } };
  async function load() {
    if (!has('snapshot') || !account) return null;
    const my = gen, n = ++seq;
    loading = true;
    const res = await call('snapshot');
    if (my !== gen || n !== seq) return null;
    loading = false;
    if (res && res.ok !== false) retried = false;
    // 읽어 둔 판이 있으면 실패한 다시 읽기로 지우지 않는다. 이 계정에 허용되지 않는다는 답이면 앞 판도 버린다
    if (res && (res.ok !== false || res.code === 'NOT_ALLOWED')) snap = res; else if (!snap || snap.ok === false) snap = res && typeof res === 'object' ? res : { ok: false };
    changed();
    return snap;
  }
  /* 바꾸기 한 번: 본체가 새 판 전체로 답한다. 그 판으로 지도와 경고를 곧바로 고친다 */
  async function send(name, arg, okText) {
    if (!has(name) || !account) return false;
    if (busy) { live = '앞의 변경을 저장하는 중입니다.'; changed(); return false; }
    const my = gen, n = ++seq, cut = loading; // cut: 이 저장이 끊은 조회가 있었다
    loading = false;
    busy = name; live = ''; error = ''; changed();
    const res = await (arg === undefined ? call(name) : call(name, arg));
    if (my !== gen) return false;
    busy = null;
    const again = pendingReload;
    pendingReload = false;
    if (!res || res.ok === false) {
      if (res?.code === 'NOT_ALLOWED') snap = res; else error = wfCodeSay(res?.code);
      if (again || cut) void load();
      changed();
      return false;
    }
    const whole = n === seq && Array.isArray(res.nodes);
    if (whole) snap = res;
    if (again || !whole) void load();
    live = okText;
    changed();
    return true;
  }
  function listen() {
    if (off || !has('onChanged')) return;
    try { const o = api.onChanged(() => { if (!account) return; if (busy) pendingReload = true; else void load(); }); off = typeof o === 'function' ? o : null; } catch { off = null; }
  }
  return {
    get available() { return has('snapshot'); },
    sync(accountKey) {
      const next = accountKey || null;
      if (next === account) {
        // 앞 조회가 실패로 남아 있으면 한 번 다시 부탁한다. 그 뒤로는 방에 들어올 때(reloadIfFailed)와 「다시 불러오기」가 부탁한다
        if (account && snap?.ok === false && snap.code !== 'NOT_ALLOWED' && !loading && !retried) { retried = true; void load(); }
        return;
      }
      gen += 1; account = next; snap = null; loading = false; pendingReload = false; retried = false; busy = null; live = ''; error = ''; sel = 'reviewPrimary';
      if (next) { listen(); void load(); }
    },
    reload: () => load(),
    /* 실패한 채 남은 판이면 다시 읽는다(방에 들어올 때) */
    reloadIfFailed() { if (account && snap?.ok === false && !loading) { void load(); changed(); return true; } return false; },
    /* 첫 답이 왔는가 · 이 계정에 허용되지 않는가 */
    loaded: () => !!snap,
    /* 지금 판 그대로(점검실 04 줄이 경고만 센다). 이 계정에 허용되지 않거나 못 읽었으면 그 답이다 */
    raw: () => snap,
    denied: () => snap?.ok === false && snap.code === 'NOT_ALLOWED',
    scene: () => wfMapScene(snap, { sel, busy, live, error, loading }),
    async handle(act, arg = '') {
      if (!account) return false;
      const a = String(act || ''), v = String(arg ?? '');
      if (a === 'wf-retry') { if (!busy && !loading) { void load(); changed(); } return true; }
      if (a === 'wf-node') { if (WF_NODE_IDS.includes(v) && v !== sel) { sel = v; live = ''; error = ''; changed(); } return true; }
      if (a === 'wf-model') {
        if (!modelsOf(snap).some(m => m.id === v) || snap?.assignments?.[sel] === v) return true;
        const node = sel, name = modelOf(snap, v)?.name || '';
        return send('setAssignment', { nodeId: node, modelId: v }, `${josa(WF_NODE_NAMES[node], ['을', '를'])} ${name}에게 맡겼습니다.`);
      }
      if (a === 'wf-preset') {
        const p = WF_PRESETS.find(([id]) => id === v);
        if (!p) return true;
        return send('applyPreset', v, `${p[1]} 구성으로 여섯 단계를 바꿨습니다.`);
      }
      if (a === 'wf-reset') return send('reset', undefined, '솔리오 기본값으로 되돌렸습니다.');
      return false;
    },
    dispose() { gen += 1; try { off?.(); } catch { /* 무시 */ } off = null; account = null; snap = null; },
  };
}
