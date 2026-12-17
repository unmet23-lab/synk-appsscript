import { PICK_COPY, candidatesFromIdea } from './solio-pick-model.mjs';
import { launchBlindPick, pickBridge } from './solio-pick-arena.mjs';

const PHASE_KO = {
  collecting: '의견 수집',
  synthesizing: '팀장 비교·종합',
  cancelled: '취소됨',
  completed: '비교 완료',
  failed: '실패',
};
const ROLE_KO = {
  leader: '리더',
  employee: '실무자',
  reviewer: '검토자'
};
const AUTH_CODE_RE = /^(NOT_ALLOWED|SIGN_IN_REQUIRED|ACCOUNT_CHANGED|AUTH_CHANGED|NOT_AVAILABLE|LAUNCHER_ONLY)$/;
const STATE_CODE_RE = /^(NOT_ALLOWED|SIGN_IN_REQUIRED|ACCOUNT_CHANGED|SESSION_BUSY|INVALID_SPEC|LOCAL_MODEL_MISSING|LOCAL_MODEL_UNAVAILABLE|NO_QUORUM|LEADER_BUDGET|LEADER_TIMEOUT|LEADER_SCHEMA)$/;
const CODE_STR_RE = /^[A-Z][A-Z0-9_]{1,47}$/;
const ERROR_KO = {
  LOCAL_MODEL_CHANGED: "작업 중 모델 버전이 바뀌었습니다. 처음 모델로 돌아가 이어가거나 이 작업을 취소하고 새 주제를 시작하세요.",
  IDEA_ERROR: "아이디어를 생성하는 중 문제가 생겼습니다. 다시 시도해 주세요.",
  LEADER_ADAPTER_ERROR: "팀장 AI를 불러오지 못했습니다. 다시 시도해 주세요.",
  LEADER_LIMIT_EXCEEDED: "팀장 AI의 처리 한도를 넘었습니다.",
  LEADER_USAGE_INVALID: "팀장 AI의 사용량 정보를 확인하지 못했습니다.",
  LEADER_PROMPT_LIMIT: "팀장 AI에게 전달할 내용이 허용 길이를 넘었습니다.",
  VALUE: "주제를 바르게 입력해 주세요.",
  SESSION_NOT_FOUND: "진행 중인 기록을 찾지 못했습니다. 새로 시작해 주세요.",
  empty_topic: '논의할 주제를 입력해 주세요.',
  topic_too_long: '주제가 너무 깁니다. 조금만 줄여서 입력해 주세요.',
  NOT_ALLOWED: '이 기능을 사용할 권한이 없습니다.',
  SIGN_IN_REQUIRED: '로그인이 필요합니다. 먼저 로그인한 뒤 다시 시도해 주세요.',
  ACCOUNT_CHANGED: '로그인 계정이 변경되어 이전 회의 화면을 닫았습니다.',
  SESSION_BUSY: '이미 진행 중인 회의가 있어 최신 상태를 불러옵니다.',
  INVALID_SPEC: '회의 요청 형식이 올바르지 않습니다.',
  LOCAL_MODEL_MISSING: '로컬 AI 모델을 찾을 수 없습니다. 모델 설치 상태를 확인해 주세요.',
  LOCAL_MODEL_UNAVAILABLE: '로컬 AI 서버에 연결할 수 없습니다. 실행 상태를 확인해 주세요.',
  LOCAL_MODEL_REQUIRED: '설치된 qwen3.8:27b 모델의 설정이 기본값과 달라 쓸 수 없습니다. 모델을 기본 설정으로 다시 설치해 주세요.',
  LOCAL_MODEL_RESPONSE: '로컬 AI의 답을 읽지 못했습니다. 잠시 뒤 이어가기를 눌러 다시 시도해 주세요.',
  CANCELLED: '진행을 멈췄습니다. 필요하면 이어가기나 새 주제로 다시 시작해 주세요.',
  PROMPT_LIMIT: '주제가 너무 길어 AI에게 보낼 수 없습니다. 조금 줄여서 입력해 주세요.',
  NO_QUORUM: '응답한 참여자가 부족해 결론을 내지 못했습니다.',
  LEADER_BUDGET: '리더 정리 단계에서 허용 분량을 초과해 회의를 마쳤습니다.',
  LEADER_TIMEOUT: '리더 정리 시간이 초과되어 회의를 마쳤습니다.',
  LEADER_SCHEMA: '리더 결론 형식이 맞지 않아 회의를 마쳤습니다.'
};
const WARN_KO = {
  USAGE_INVALID: "직원 AI의 사용량 정보를 확인하지 못했습니다.",
  LIMIT_EXCEEDED: "직원 AI의 처리 한도를 넘었습니다.",
  PROMPT_LIMIT: "전달할 내용이 허용 길이를 넘었습니다.",
  INVALID_ANSWER: "직원 AI의 답변을 바르게 읽지 못했습니다.",
  ANSWER_LIMIT: "직원 AI의 답변이 허용 길이를 넘었습니다.",
  TIMEOUT: '응답 시간 초과',
  ADAPTER_ERROR: '호출 오류',
  EMPTY_ANSWER: '빈 응답',
  BUDGET: '분량 한도 도달',
  LEADER_SCHEMA: '결론 형식 오류'
};

export function createIdeaView(taskHost, win) {
  const doc = taskHost?.ownerDocument;
  const desktop = win?.synkDesktop;
  const api = desktop?.office;
  if (
    !doc ||
    typeof taskHost?.after !== 'function' ||
    typeof api?.ideaSnapshot !== 'function' ||
    typeof api?.ideaStart !== 'function' ||
    typeof api?.ideaCancel !== 'function' ||
    typeof api?.ideaResume !== 'function'
  ) {
    return { render() {}, open: () => false, dispose() {} };
  }

  const cssHref = new URL('./office-idea-view.css', import.meta.url).href;
  const Enc = win.TextEncoder || globalThis.TextEncoder;
  const enc = Enc ? new Enc() : null;
  const utf8Bytes = (s) => (enc ? enc.encode(s).byteLength : unescape(encodeURIComponent(s)).length);
  const el = (tag, role, text) => {
    const node = doc.createElement(tag);
    if (role) node.dataset.ideaRole = role;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const errMessage = (code, fallback = '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.') =>
    ERROR_KO[code] || (typeof code === 'string' && code && !CODE_STR_RE.test(code) ? code : fallback);
  const fmtSources = (list) =>
    Array.isArray(list) ? list.map((s) => (s?.model ? `${s.name || '직원'} (${s.model})` : s?.name || '')).filter(Boolean).join(', ') : '';
  const isResumable = (s) => Boolean(s && (s.phase === 'cancelled' || (!s.active && (s.phase === 'collecting' || s.phase === 'synthesizing'))));

  const panel = el('details', 'panel');
  panel.className = 'idea-panel';
  panel.hidden = true;
  const summary = el('summary', 'summary', '아이디어 띵킹');
  const body = el('div', 'body');
  const intro = el('p', 'intro', "이 컴퓨터의 로컬 AI 직원 두 명이 각자 답하면 팀장이 이름을 가린 채 비교해 추천합니다.");
  // 처음 빈 화면에는 내부 모델 이름(qwen3.8:27b)을 날것으로 두지 않는다. 실제 모델 이름은 회의가 열린 뒤 직원 줄에 선다(GPT 검수 GA6)
  const fixedTeam = el('p', 'team-fixed', "기획 직원과 실행 직원, 팀장이 이 PC에 설치된 같은 로컬 AI 모델에서 저마다 따로 대화합니다.");
  const errBox = el('p', 'error');
  errBox.setAttribute('role', 'alert');
  const statusBox = el('section', 'status');
  const form = el('form', 'composer');
  const topicInput = el('textarea', 'topic');
  topicInput.setAttribute('data-idea-topic', '');
  topicInput.setAttribute('aria-label', '회의 주제 입력');
  statusBox.setAttribute('role', 'status');
  statusBox.setAttribute('aria-live', 'polite');
  topicInput.rows = 3;
  topicInput.placeholder = "동네 작은 서점에 주말 손님을 모을 부담 없는 행사 아이디어를 추천해 주세요.";
  const startBtn = el('button', 'start', '시작');
  startBtn.type = 'submit';
  form.append(topicInput, startBtn);
  const actions = el('div', 'actions');
  const cancelBtn = el('button', 'cancel', '취소');
  const resumeBtn = el('button', 'resume', '이어가기');
  const newBtn = el('button', 'new-topic', '새 주제');
  for (const btn of [cancelBtn, resumeBtn, newBtn]) {
    btn.type = 'button';
    actions.append(btn);
  }
  const resultBox = el('section', 'result');
  body.append(intro, fixedTeam, errBox, statusBox, form, actions, resultBox);
  panel.append(summary, body);

  let gen = 0, seq = 0, inflightSnap = 0;
  let mounted = false, visible = false, disposed = false, busy = false, composeNew = false;
  let timer = null, snap = null, errText = '', statusSig = '', resultSig = '', lastAuthKey;
  // 계정 전환으로 비교 화면이 닫힐 때의 문구. 전환 뒤 다시 읽은 첫 응답이 오류 줄을 비우지 않게 한 번 더 세운다
  let authNote = '';
  // Consecutive failed status reads. Each one doubles the wait up to 30 seconds,
  // so a main process that keeps failing is not asked again every 1.2 seconds.
  let readFailures = 0;

  const stopTimer = () => {
    if (timer !== null) {
      (win.clearTimeout || clearTimeout)(timer);
      timer = null;
    }
  };

  function syncControls() {
    const active = Boolean(snap?.active);
    const resumable = isResumable(snap);
    const showForm = snap !== null && snap.ok === true && !snap.active && (snap.phase === 'idle' || (Boolean(composeNew) && ['cancelled', 'completed', 'failed'].includes(snap.phase)));
    fixedTeam.hidden = Boolean(snap?.team?.length);
    errBox.textContent = errText;
    errBox.hidden = !errText;
    form.hidden = !showForm;
    topicInput.disabled = busy;
    startBtn.disabled = busy;
    cancelBtn.hidden = !(active || snap?.phase === 'collecting' || snap?.phase === 'synthesizing');
    resumeBtn.hidden = !resumable;
    newBtn.hidden = active || composeNew || !(snap && (snap.phase === 'cancelled' || snap.phase === 'completed' || snap.phase === 'failed'));
    cancelBtn.disabled = resumeBtn.disabled = newBtn.disabled = busy;
    actions.hidden = cancelBtn.hidden && resumeBtn.hidden && newBtn.hidden;
  }

  function purge(keepVisible) {
    gen += 1;
    seq += 1;
    inflightSnap = 0;
    readFailures = 0;
    busy = false;
    composeNew = false;
    stopTimer();
    snap = null;
    errText = statusSig = resultSig = '';
    if (!keepVisible) authNote = '';
    topicInput.value = '';
    statusBox.replaceChildren();
    resultBox.replaceChildren();
    statusBox.hidden = resultBox.hidden = errBox.hidden = true;
    errBox.textContent = '';
    if (!keepVisible) {
      visible = false;
      panel.open = false;
      panel.hidden = true;
    } else {
      syncControls();
    }
  }

  function renderStatus(s) {
    const nextSig = s && s.phase !== 'idle' ? JSON.stringify([s.phase, s.active, s.topic, s.answered, s.total, s.team, s.warnings, s.failure]) : '';
    if (nextSig === statusSig) return;
    statusSig = nextSig;
    statusBox.replaceChildren();
    statusBox.hidden = !nextSig;
    if (!nextSig) return;
    if (s.topic) statusBox.append(el('p', 'current-topic', `주제: ${s.topic}`));
    const step = `${PHASE_KO[s.phase] || '진행'}${!s.active && (s.phase === 'collecting' || s.phase === 'synthesizing') ? ' (중단됨)' : ''}`;
    const progress = typeof s.answered === 'number' || typeof s.total === 'number' ? ` · 답변 ${s.answered ?? 0} / ${s.total ?? 2}` : '';
    statusBox.append(el('p', 'progress', `단계: ${step}${progress}`));
    if (Array.isArray(s.team) && s.team.length) {
      const ul = el('ul', 'team');
      for (const m of s.team) {
        if (m) ul.append(el('li', 'member', `${[ROLE_KO[m.role] || m.role || '직원', m.name].filter(Boolean).join(' ')} (${m.model || 'qwen3.8:27b'})`));
      }
      statusBox.append(ul);
    }
    if (Array.isArray(s.warnings) && s.warnings.length) {
      const text = s.warnings.filter(Boolean).map((w) => `${WARN_KO[w.code] || '일부 응답 주의'}${w.count > 1 ? ` (${w.count}건)` : ''}`).join(', ');
      if (text) statusBox.append(el('p', 'warnings', `경고: ${text}`));
    }
    if (s.failure) {
      const f = typeof s.failure === 'string' ? errMessage(s.failure, '아이디어 정리 중 오류가 발생했습니다.') : errMessage(s.failure.code || s.failure.message);
      statusBox.append(el('p', 'failure', `실패 사유: ${f}`));
    }
  }

  function renderResult(r) {
    const nextSig = r ? JSON.stringify(r) : '';
    if (nextSig === resultSig) return;
    resultSig = nextSig;
    resultBox.replaceChildren();
    resultBox.hidden = !r;
    if (!r) return;
    const addCard = (role, title, text, whyLabel, why, sources) => {
      const card = el('article', role);
      card.append(el('h4', 'candidate-title', title));
      if (text) card.append(el('p', 'candidate-text', text));
      if (why) card.append(el('p', 'candidate-reason', `${whyLabel}: ${why}`));
      const src = fmtSources(sources);
      if (src) card.append(el('p', 'candidate-sources', `출처: ${src}`));
      resultBox.append(card);
    };
    const cands = Array.isArray(r.candidates) ? r.candidates.filter(Boolean) : [];
    const rejected = Array.isArray(r.rejected) ? r.rejected.filter(Boolean) : [];
    // Solio Pick(12-09): 후보가 둘 이상이면 결과 위에 블라인드 비교 진입 단추를 둔다. 이 방에는 확정 동작이 없어 비교와 공개만 한다
    const blindCands = candidatesFromIdea(cands);
    if (blindCands.length >= 2 && pickBridge(win)) {
      const pickBtn = el('button', 'blind-pick', PICK_COPY.entry);
      pickBtn.type = 'button';
      pickBtn.addEventListener('click', () => { launchBlindPick({ win, domain: 'biz_strategy', candidates: blindCands, onAuthClosed: msg => { if (!msg || disposed) return; errText = authNote = msg; syncControls(); } }); });
      resultBox.append(pickBtn);
    }
    const first = r.firstChoice;
    const topIdx = first?.label ? cands.findIndex((c) => c.label === first.label) : -1;
    const top = topIdx >= 0 ? cands[topIdx] : null;
    if (first && (first.label || first.reason || top)) {
      addCard('first-choice', `1순위 제안${first.label ? ` · ${first.label}` : ''}${top?.count > 1 ? ` (${top.count}명 제안)` : ''}`, top?.text, '선정 이유', first.reason, top?.sources);
    }
    const rejMap = new Map(rejected.map((x) => [x.label, x.reason]));
    const seen = new Set(first?.label ? [first.label] : []);
    cands.forEach((c, idx) => {
      if (idx === topIdx) return;
      if (c.label) seen.add(c.label);
      addCard('candidate', `${c.label || '다른 후보'}${c.count > 1 ? ` (${c.count}명 제안)` : ''}`, c.text, '비교 이유', rejMap.get(c.label), c.sources);
    });
    for (const x of rejected) {
      if (x?.label && !seen.has(x.label)) addCard('candidate', x.label, '', '제외 이유', x.reason, null);
    }
    for (const [role, title, items] of [['consensus', '합의점', r.consensus], ['conflicts', '쟁점', r.conflicts], ['risks', '위험 요소', r.risks]]) {
      if (!Array.isArray(items) || !items.length) continue;
      const sec = el('div', role);
      const ul = el('ul', `${role}-list`);
      items.filter(Boolean).forEach((item) => ul.append(el('li', `${role}-item`, item)));
      sec.append(el('h4', `${role}-title`, title), ul);
      resultBox.append(sec);
    }
  }

  function schedulePoll() {
    stopTimer();
    if (disposed || !visible || (snap !== null && !snap.active)) return;
    const g = gen;
    const delay = Math.min(1200 * 2 ** readFailures, 30_000);
    timer = (win.setTimeout || setTimeout)(() => {
      timer = null;
      if (!disposed && visible && g === gen && !busy) void loadSnapshot();
    }, delay);
  }

  const validResponse = (res) =>
    Boolean(res && typeof res === 'object' && res.ok === true &&
      ['idle', 'collecting', 'synthesizing', 'cancelled', 'completed', 'failed'].includes(res.phase));

  function applyResponse(res, keepErr = false) {
    if (!validResponse(res)) {
      const code = res?.code || '';
      if (AUTH_CODE_RE.test(code)) { purge(false); return; }
      errText = errMessage(code);
      syncControls();
      schedulePoll();
      return;
    }
    if (!keepErr) errText = authNote;
    authNote = '';
    const typing = !res.active && (Boolean(topicInput.value) || doc.activeElement === topicInput);
    if (res.active) composeNew = false;
    else if (res.phase !== 'idle' && typing) composeNew = true;
    snap = res;
    renderStatus(res);
    renderResult(res.result || null);
    syncControls();
    schedulePoll();
  }

  async function loadSnapshot(keepErr = false) {
    if (disposed || !visible || busy || inflightSnap) return;
    const g = gen, id = ++seq;
    inflightSnap = id;
    try {
      const res = await api.ideaSnapshot();
      if (!disposed && visible && g === gen && id >= seq) {
        readFailures = validResponse(res) ? 0 : readFailures + 1;
        applyResponse(res, keepErr);
      }
    } catch {
      if (!disposed && visible && g === gen && id >= seq) {
        readFailures += 1;
        errText = '아이디어 상태를 불러오지 못했습니다.';
        syncControls();
        schedulePoll();
      }
    } finally {
      if (inflightSnap === id) inflightSnap = 0;
    }
  }

  function restoreActionFocus(before) {
    if (!before || ![startBtn, cancelBtn, resumeBtn].includes(before)) return;
    if (doc.activeElement !== before && doc.activeElement !== doc.body) return;

    const isVisible = (el) => {
      if (!el || el.hidden || el.isConnected === false) return false;
      const view = win;
      for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
        if (n.hidden) return false;
        const s = view?.getComputedStyle ? view.getComputedStyle(n) : n.style;
        if (s && (s.display === 'none' || s.visibility === 'hidden')) return false;
      }
      return true;
    };

    if (!visible || !panel.open || !isVisible(panel)) return;

    const target = [cancelBtn, resumeBtn, newBtn, startBtn].find(
      (btn) => btn && !btn.disabled && isVisible(btn)
    );
    if (target) target.focus();
  }

  async function runAction(call, clearTopic = false) {
    if (disposed || !visible || busy) return;
    const before = doc.activeElement;
    busy = true;
    inflightSnap = 0;
    errText = '';
    stopTimer();
    const g = gen, id = ++seq;
    syncControls();
    try {
      const res = await call();
      if (disposed || !visible || g !== gen || id !== seq) return;
      busy = false;
      if (clearTopic && res !== null && res?.ok === true && typeof res.phase === 'string' && res.phase.length > 0) {
        composeNew = false;
        topicInput.value = '';
      }
      if (res && res.ok !== false && typeof res.phase === 'string') {
        applyResponse(res);
      } else if (res?.ok === false) {
        applyResponse(res);
        if (STATE_CODE_RE.test(res.code || '')) await loadSnapshot(true);
      } else {
        syncControls();
        await loadSnapshot();
      }
    } catch {
      if (disposed || !visible || g !== gen || id !== seq) return;
      busy = false;
      errText = '요청 처리 중 오류가 발생했습니다.';
      syncControls();
      await loadSnapshot(true);
    } finally {
      if (g === gen && visible && !busy) restoreActionFocus(before);
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (disposed || busy || !visible || form.hidden) return;
    const topic = topicInput.value.trim();
    if (!topic) return ((errText = ERROR_KO.empty_topic), syncControls());
    if (utf8Bytes(topic) > 8192) return ((errText = ERROR_KO.topic_too_long), syncControls());
    void runAction(() => api.ideaStart(topic), true);
  });
  cancelBtn.addEventListener('click', () => void runAction(() => api.ideaCancel()));
  resumeBtn.addEventListener('click', () => void runAction(() => api.ideaResume()));
  newBtn.addEventListener('click', () => {
    if (busy) return;
    errText = '';
    composeNew = true;
    syncControls();
    topicInput.focus();
  });

  function onAuth(ev) {
    if (disposed) return;
    const nextKey = JSON.stringify([ev?.status, ev?.account?.synk_user_id, ev?.sessionGeneration]);
    if (nextKey === lastAuthKey) return;
    const hadPrev = lastAuthKey !== undefined || visible;
    lastAuthKey = nextKey;
    if (hadPrev) {
      purge(visible && ev?.status === 'signed-in');
      if (visible) void loadSnapshot();
    }
  }
  const offAuth = desktop.onAuthChanged?.(onAuth);
  if (typeof desktop.authStatus === 'function') {
    void desktop.authStatus().then(ev => { if (lastAuthKey === undefined) onAuth(ev); }, () => {});
  }

  return {
    render(v, shown) {
      if (disposed) return;
      const eligible = Boolean(v?.visible && v?.tasking && shown && (!v.chat || v.chat.sel === 'all'));
      if (!eligible) {
        if (visible || snap || timer !== null || busy || topicInput.value || errText) purge(false);
        return;
      }
      const root = doc.head || doc.documentElement;
      if (root && !Array.from(root.querySelectorAll('link[rel="stylesheet"]')).some((l) => l.href === cssHref || l.getAttribute('href') === cssHref)) {
        const link = doc.createElement('link');
        link.rel = 'stylesheet';
        link.href = cssHref;
        root.append(link);
      }
      if (!mounted || (!panel.isConnected && taskHost.parentNode)) {
        taskHost.after(panel);
        mounted = true;
      }
      panel.hidden = false;
      if (!visible) {
        visible = true;
        syncControls();
        void loadSnapshot();
      }
    },
    /* 원클릭 허브 · Ctrl+K의 「아이디어 정리」: 보이는 패널을 펼치고 주제 칸(없으면 패널 머리)에 초점을 둔다. 보이지 않으면 false */
    open() {
      if (disposed || !visible || panel.hidden) return false;
      panel.open = true;
      try { panel.scrollIntoView?.({ block: 'nearest' }); } catch { /* 자리는 사람이 옮길 수 있다 */ }
      const target = !form.hidden && !topicInput.disabled ? topicInput : summary;
      try { target.focus({ preventScroll: true }); } catch { /* 초점은 사람이 옮길 수 있다 */ }
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      purge(false);
      if (typeof offAuth === 'function') offAuth();
      panel.remove();
    },
  };
}
