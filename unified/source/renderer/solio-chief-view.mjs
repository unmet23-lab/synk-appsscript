/* 솔리오 치프 방(body에 붙는 <dialog class="sc">, 또는 넘겨받은 자리에 붙는 방).
   solio-motif-view.mjs와 같은 순흑 옵시디언 + 1px 헤어라인 + 젤리 알약 + 단일 아이보리 CTA 규칙을 따른다.
   글은 모두 textContent로 넣고, 화면 문구는 solio-chief-model.mjs의 고정 문구만 쓴다.
   확인 카드가 서면 기본 초점은 「이번엔 건너뛰기」이고, 누르는 즉시 두 단추를 잠가 두 번 처리되지 않게 한다 */

import { createFeatureKit, safeCall } from './office-feature-kit.mjs';
import { CHIEF_TEXT, buildChiefScene, chiefCodeSay, editMinutes } from './solio-chief-model.mjs';
import { createSolioAgenda, consumeChiefAgendaOpen, isLikelyAgendaGoal, notifyChiefAgendaChanged } from './solio-agenda-view.mjs';

const rid = () => {
  const c = globalThis.crypto;
  if (c?.randomUUID) return 'r' + c.randomUUID().replace(/-/g, '').slice(0, 24);
  return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
};
const POLL_MS = 3000;
/* 상태 갱신을 이어 받아야 하는 실행인가(진행 · 확인, 예전 저장본의 결과 기다림). 부서 기능에 맡긴 단계는 끝난 단계라 기다리지 않는다.
   「이대로 실행」을 누르기 전의 계획 화면은 뒤에서 도는 일이 없으니 다시 그리지 않는다(초점을 지킨다) */
const planOnly = (run, approved) => run.status === 'planning' && approved !== true && !(Array.isArray(run.steps) && run.steps.some(s => s?.status !== 'planning'));
export const shouldPoll = (run, approved = false) => !!run && !planOnly(run, approved) && ['planning', 'running', 'awaiting_approval', 'awaiting_feature_result'].includes(run.status);
const ACTIVE_RUN = Object.freeze(['planning', 'running', 'awaiting_approval']);

export function mountSolioChief({ doc = globalThis.document, api = null, onClose = () => {}, onNavigateFeature = () => {}, host = null } = {}) {
  const inRoom = !!host;
  const frame = inRoom ? doc.createElement('section') : doc.createElement('dialog');
  const shell = doc.createElement('div');
  frame.className = 'sc' + (inRoom ? ' sc-room' : '');
  shell.className = 'sc-shell';
  frame.setAttribute('aria-label', CHIEF_TEXT.title);
  frame.append(shell);

  let closing = false;
  let openFlag = false, gen = 0, seq = 0, back = null, unsub = null, poll = null, roomSessionId = '';
  let focusedGate = '', focusedChoice = '';
  let authRetry = null;
  let activity = []; // 완료 화면에서 실제 편집 활동(글 입력 · 키 누름)만
  // 방을 닫았다 다시 열어도 남는 것: 결과물 방을 연 시각(수정 후 사용 시간)과 새 목표로 넘긴 실행(그때의 상태. 상태가 바뀌면 다시 보인다)
  const openedAt = new Map();
  const dismissedRuns = new Map();
  const editedRuns = new Set(); // 「수정 후 사용」을 적은 실행(본체 snapshot은 채택만 돌려준다)
  let st = fresh();
  function fresh() { return { compartment: 'company', snapshot: null, run: null, auth: false, busy: false, deciding: false, error: '', notice: '', wipeOpen: false, loading: true, approved: false, dismissed: null, editedRuns, choice: null }; }
  // 방금 부른 빠른 시작(본체가 부서를 골라 달라고 답하면 이 빠른 시작의 고르는 줄을 세운다)
  let asking = null;

  const hasAgenda = typeof api?.agenda === 'function';
  const chiefHost = hasAgenda ? doc.createElement('div') : shell;
  const footHost = hasAgenda ? doc.createElement('div') : null;
  if (footHost) footHost.className = 'sc-foot-host';
  let footKey = '';
  const agenda = hasAgenda
    ? createSolioAgenda({
      doc,
      api,
      getCompartment: () => st.compartment,
      onAuthChanged: () => { if (openFlag && !st.auth) { authChanged(); paint(); } },
      onSendToChiefGoal: goalText => {
        if (!openFlag || st.busy) return false;
        asking = null;
        void call('plan', { goal: goalText }).then(r => {
          if (r?.ok) { st.fieldSeq = (st.fieldSeq || 0) + 1; st.choice = null; paint(); }
        });
        return true;
      },
    })
    : null;
  if (hasAgenda) shell.append(chiefHost, agenda.element, footHost);
  const onFootClick = ev => {
    if (!footHost) return;
    const b = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('[data-fx-act]') : null;
    if (!b || !footHost.contains(b) || b.disabled) return;
    void act({ act: b.dataset.fxAct, arg: b.dataset.fxArg || '', fields: {} });
  };
  footHost?.addEventListener('click', onFootClick);

  const kit = createFeatureKit(chiefHost, e => void act(e), doc);
  const { el, btn } = kit;

  /* ── 그리기 ── */
  const pill = (text, act, arg = '', disabled = false) => btn(text, act, arg, 'sc-pill', disabled);
  const ghost = (text, act, arg = '', disabled = false) => btn(text, act, arg, 'sc-ghost', disabled);
  function head(sc) {
    const h = el('div', 'sc-head');
    const left = el('div', 'sc-head-left');
    left.append(kit.say([sc.title, sc.lead]));
    h.append(left, ghost(CHIEF_TEXT.close, 'close', '', sc.deciding));
    const area = el('div', 'sc-area');
    area.append(el('span', 'sc-k', CHIEF_TEXT.areaLabel), kit.jelly(CHIEF_TEXT.areaLabel, sc.compartments.map(c => [c.label, c.id, null, sc.busy || ['progress', 'approval'].includes(sc.state)]), sc.compartment, 'area'));
    return [h, area];
  }
  function stepList(sc) {
    const ol = el('ol', 'sc-steps');
    ol.setAttribute('aria-label', CHIEF_TEXT.planTitle);
    for (const s of sc.steps) {
      const li = el('li', 'sc-step');
      li.dataset.status = s.status;
      if (s.current) li.setAttribute('aria-current', 'step');
      const top = el('div', 'sc-step-top');
      top.append(el('span', 'sc-no fx-num', s.no), el('span', 'sc-step-t', s.title), el('span', 'sc-state', s.statusLabel));
      const meta = el('div', 'sc-meta');
      meta.append(el('span', 'sc-tag', s.place), el('span', 'sc-tag', s.sensitivity));
      if (s.thirdParty) meta.append(el('span', 'sc-tag', CHIEF_TEXT.thirdParty));
      if (s.approval) meta.append(el('span', 'sc-tag sc-tag-strong', '실행 전 확인'));
      if (s.minutes != null) meta.append(el('span', 'sc-tag fx-num', `약 ${s.minutes}분`));
      li.append(top, meta);
      if (s.summary) li.append(el('p', 'sc-sum', s.summary));
      if (s.error) li.append(el('p', 'sc-err', s.error));
      ol.append(li);
    }
    return ol;
  }
  function goalForm(sc) {
    const box = el('section', 'sc-sec');
    const label = el('label', 'sc-h2', CHIEF_TEXT.goalLabel);
    const input = el('textarea', 'sc-goal');
    input.id = 'sc-goal-input';
    label.setAttribute('for', input.id);
    input.dataset.fxF = 'goal';
    input.setAttribute('rows', '2');
    input.setAttribute('maxlength', '1000');
    input.setAttribute('placeholder', CHIEF_TEXT.goalPlaceholder);
    input.setAttribute('aria-label', CHIEF_TEXT.goalLabel);
    const row = el('div', 'sc-row');
    row.append(pill(CHIEF_TEXT.makePlan, 'plan', '', sc.busy));
    const quick = el('div', 'sc-quick');
    quick.setAttribute('role', 'group');
    quick.setAttribute('aria-label', CHIEF_TEXT.quickLabel);
    for (const q of sc.quick) quick.append(btn(q.label, 'quick', q.id, 'sc-jelly', sc.busy));
    box.append(label, input, row, el('p', 'sc-k', CHIEF_TEXT.quickLabel), quick);
    if (sc.choice) box.append(chooser(sc));
    return box;
  }
  /* 맡을 부서 고르기: 빠른 시작을 누른 그 자리 아래에, 맡을 부서가 여럿인 기능만 줄로 세운다. 줄마다 하나씩 고르면 바로 계획을 만든다 */
  function chooser(sc) {
    const c = sc.choice;
    const box = el('div', 'sc-choice');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', c.title);
    box.dataset.scChoice = c.template;
    const top = el('div', 'sc-choice-top');
    const t = el('div', 'sc-choice-h');
    t.append(el('h3', 'sc-h2', c.title), ...(c.label ? [el('span', 'sc-k', c.label)] : []));
    const off = ghost(CHIEF_TEXT.cancel, 'choice-close', '', false);
    off.setAttribute('aria-label', '부서 고르기 닫기');
    top.append(t, off);
    box.append(top, el('p', 'sc-note', c.lead));
    for (const r of c.rows) {
      const row = el('div', 'sc-choice-row');
      const on = r.options.find(o => o.on);
      row.append(el('span', 'sc-choice-k', r.name), kit.jelly(r.name + ' ' + CHIEF_TEXT.choiceGroup,
        r.options.map(o => [o.name, r.capability + '|' + o.id, null, sc.busy]), on ? r.capability + '|' + on.id : '', 'choice-pick'));
      box.append(row);
    }
    return box;
  }
  function card(sc) {
    const c = sc.card;
    const sec = el('section', 'sc-card');
    sec.setAttribute('role', 'group');
    sec.setAttribute('aria-label', CHIEF_TEXT.approvalTitle);
    sec.append(el('h3', 'sc-h2', CHIEF_TEXT.approvalTitle), el('p', 'sc-card-t', c.title));
    const meta = el('div', 'sc-meta');
    meta.append(el('span', 'sc-tag', c.sensitivity));
    if (c.thirdParty) meta.append(el('span', 'sc-tag', CHIEF_TEXT.thirdParty));
    sec.append(meta);
    const dl = el('dl', 'sc-dl');
    for (const r of c.rows) { const row = el('div', 'sc-dl-row'); row.append(el('dt', '', r.key), el('dd', 'sc-val', r.value)); dl.append(row); }
    sec.append(dl);
    if (c.body) { sec.append(el('p', 'sc-k', CHIEF_TEXT.mailBody)); const pre = el('pre', 'sc-pre', c.body); pre.tabIndex = 0; sec.append(pre); }
    if (c.files.length) {
      sec.append(el('p', 'sc-k', `${CHIEF_TEXT.filesList} ${c.files.length}개`));
      const ul = el('ul', 'sc-files'); ul.tabIndex = 0;
      for (const f of c.files) ul.append(el('li', 'sc-val', f));
      sec.append(ul);
    }
    if (c.note) sec.append(el('p', 'sc-note', c.note));
    const acts = el('div', 'sc-card-acts');
    const skip = ghost(c.negative, 'gate', 'skip', sc.busy || sc.deciding);
    skip.dataset.scSkip = '';
    acts.append(skip, pill(c.positive, 'gate', 'approve', sc.busy || sc.deciding));
    sec.append(acts);
    return sec;
  }
  function mailFollowupRows(state) {
    if (state.loading || state.loadFailed || state.auth || state.compartment !== 'company' || state.snapshot?.compartment !== 'company') return [];
    const raw = state.snapshot?.mailFollowups;
    if (!Array.isArray(raw)) return [];
    const out = [];
    const seen = new Set();
    for (const x of raw) {
      if (!x || typeof x !== 'object') continue;
      const departmentId = typeof x.departmentId === 'string' ? x.departmentId.trim() : '';
      if (!departmentId || seen.has(departmentId)) continue;
      const open = typeof x.open === 'number' && Number.isFinite(x.open) && x.open > 0 ? Math.floor(x.open) : 0;
      if (!open) continue;
      const due = typeof x.due === 'number' && Number.isFinite(x.due) && x.due > 0 ? Math.floor(x.due) : 0;
      const overdue = typeof x.overdue === 'number' && Number.isFinite(x.overdue) && x.overdue > 0 ? Math.floor(x.overdue) : 0;
      seen.add(departmentId);
      const departmentName = typeof x.departmentName === 'string' ? x.departmentName.trim() : '';
      const parts = [`메일 할 일 ${open}건`];
      if (due) parts.push(`마감 임박 ${due}건`);
      if (overdue) parts.push(`기한 지남 ${overdue}건`);
      const baseLabel = `${parts.join(', ')} (치프 할 일 필터에서 확인)`;
      out.push({ departmentId, open, due, overdue, label: departmentName ? `${departmentName} ${baseLabel}` : baseLabel });
    }
    return out;
  }
  function mailFollowupBox(rows, deciding = false) {
    const sec = el('section', 'sc-sec');
    sec.setAttribute('aria-label', '메일 할 일');
    const ul = el('ul', 'sc-links');
    for (const r of rows) {
      const li = el('li');
      const linkBtn = btn(r.label, 'mail-followup', r.departmentId, 'sc-link', deciding);
      linkBtn.title = r.label;
      linkBtn.setAttribute('title', r.label);
      li.append(linkBtn);
      ul.append(li);
    }
    sec.append(ul);
    return sec;
  }
  function links(list) {
    const ul = el('ul', 'sc-links');
    for (const a of list) { const li = el('li'); li.append(btn(a.label, 'nav', a.capability + '|' + a.departmentId, 'sc-link')); ul.append(li); }
    return ul;
  }
  function body(sc) {
    const out = [];
    if (sc.error) { const p = el('p', 'sc-alert', sc.error); p.setAttribute('role', 'alert'); out.push(p); }
    if (sc.notice) out.push(el('p', 'sc-notice', sc.notice));
    if (sc.caution) out.push(el('p', 'sc-notice', CHIEF_TEXT.caution));
    if (Array.isArray(sc.mailFollowups) && sc.mailFollowups.length && sc.state !== 'loading' && sc.state !== 'auth') out.push(mailFollowupBox(sc.mailFollowups, sc.deciding));
    switch (sc.state) {
      case 'loading': out.push(section(el('p', 'sc-k', CHIEF_TEXT.loading))); break;
      case 'auth': out.push(section(el('h3', 'sc-h2', CHIEF_TEXT.authTitle), el('p', 'sc-note', CHIEF_TEXT.authLead))); break;
      case 'empty': out.push(goalForm(sc)); break;
      case 'plan': {
        const sec = el('section', 'sc-sec');
        sec.append(el('h3', 'sc-h2', CHIEF_TEXT.planTitle), el('p', 'sc-note', CHIEF_TEXT.planLead), stepList(sc));
        const row = el('div', 'sc-row');
        row.append(ghost(CHIEF_TEXT.cancel, 'cancel', '', sc.busy), pill(CHIEF_TEXT.runPlan, 'approve-plan', '', sc.busy));
        sec.append(row);
        out.push(sec);
        break;
      }
      case 'progress': case 'approval': {
        const sec = el('section', 'sc-sec');
        // 승인 상태에서는 단계 목록 제목을 「진행 단계」로 두어 아래 확인 카드의 「실행 전 확인」과 중복 제목을 피한다(UI CA4)
        sec.append(el('h3', 'sc-h2', sc.state === 'approval' ? CHIEF_TEXT.stepsTitle : CHIEF_TEXT.progressTitle), stepList(sc));
        out.push(sec);
        if (sc.card) out.push(card(sc));
        const row = el('div', 'sc-row'); row.append(ghost(CHIEF_TEXT.cancel, 'cancel', '', sc.busy || sc.deciding)); out.push(row);
        break;
      }
      case 'waiting': out.push(section(el('h3', 'sc-h2', CHIEF_TEXT.waiting), el('p', 'sc-note', CHIEF_TEXT.waitingLead), stepList(sc), rowNew(sc))); break;
      case 'interrupted':
        out.push(section(el('h3', 'sc-h2', CHIEF_TEXT.interrupted), el('p', 'sc-note', CHIEF_TEXT.interruptedLead), stepList(sc), ...partials(sc), rowNew(sc)));
        break;
      case 'outcome_unknown': {
        const row = el('div', 'sc-row'); row.append(pill(CHIEF_TEXT.acknowledge, 'ack', '', sc.busy));
        out.push(section(el('h3', 'sc-h2', sc.unknownTitle), el('p', 'sc-note', sc.unknownLead), stepList(sc), row));
        break;
      }
      case 'completed': {
        const sec = el('section', 'sc-brief');
        // 완료 브리프에도 민감도와 다른 사람의 글 포함 표식을 함께 보인다
        const meta = el('div', 'sc-meta');
        if (sc.sensitivity) meta.append(el('span', 'sc-tag', sc.sensitivity));
        if (sc.thirdParty) meta.append(el('span', 'sc-tag', CHIEF_TEXT.thirdParty));
        sec.append(el('h3', 'sc-h2', CHIEF_TEXT.completedTitle), ...(meta.childNodes.length ? [meta] : []), el('p', 'sc-k', CHIEF_TEXT.conclusion), el('p', 'sc-conclusion', sc.brief?.conclusion || ''));
        if (sc.brief?.artifacts.length) sec.append(el('p', 'sc-k', CHIEF_TEXT.artifacts), links(sc.brief.artifacts));
        if (sc.brief?.checklist.length) { sec.append(el('p', 'sc-k', CHIEF_TEXT.checklist)); const ul = el('ul', 'sc-check'); for (const c of sc.brief.checklist) ul.append(el('li', '', c)); sec.append(ul); }
        // 주 단추는 하나: 쓰기를 적기 전에는 「그대로 쓰기」, 적은 뒤에는 「새 목표」
        if (sc.recorded) { const p = el('p', 'sc-notice', sc.recorded); p.tabIndex = -1; p.dataset.scRecorded = ''; sec.append(p, rowNew(sc)); }
        // 맡기기만 한 실행처럼 끝난 단계가 없으면 쓸 결과물이 없으니 쓰기를 묻지 않고 새 목표만 둔다(6회차 GA5)
        else if (sc.hasResult) { const row = rowNew(sc, ghost); row.append(ghost(CHIEF_TEXT.edited, 'edited', '', sc.busy), pill(CHIEF_TEXT.adopt, 'adopt', '', sc.busy)); sec.append(row); }
        else sec.append(rowNew(sc));
        if (sc.canExport) { const adv = el('div', 'sc-row sc-adv'); adv.append(btn(CHIEF_TEXT.exportLabel, 'export', '', 'sc-link', sc.busy)); sec.append(adv); }
        out.push(sec);
        break;
      }
      case 'failed': case 'cancelled': case 'acknowledged': {
        const title = sc.state === 'failed' ? CHIEF_TEXT.failedTitle : sc.state === 'cancelled' ? CHIEF_TEXT.cancelledTitle : CHIEF_TEXT.acknowledgedTitle;
        out.push(section(el('h3', 'sc-h2', title), ...(sc.state === 'failed' ? [el('p', 'sc-note', CHIEF_TEXT.failedLead)] : []),
          ...(sc.note ? [el('p', 'sc-note', sc.note)] : []), stepList(sc), ...partials(sc), rowNew(sc)));
        break;
      }
      default: break;
    }
    return out;
  }
  function rowNew(sc, kind = pill) { const row = el('div', 'sc-row'); row.append(kind(CHIEF_TEXT.newGoal, 'new', '', sc.busy)); return row; }
  // 모든 상태의 본문은 작업 영역 아래 같은 구분선(sc-sec)에서 시작한다
  function section(...nodes) { const sec = el('section', 'sc-sec'); sec.append(...nodes); return sec; }
  const partials = sc => (sc.partial.length ? [el('p', 'sc-k', CHIEF_TEXT.partialArtifacts), links(sc.partial)] : []);
  function foot(sc) {
    const f = el('div', 'sc-foot');
    f.append(el('span', 'sc-k fx-num', sc.foot.aggregates));
    if (!sc.wipeOpen) f.append(btn(CHIEF_TEXT.wipeOpen, 'wipe-open', '', 'sc-link', sc.busy || sc.deciding));
    else {
      const box = el('div', 'sc-wipe');
      if (agenda) {
        const wipeAgendaNote = sc.compartment === 'personal'
          ? '개인 공간은 Google과 무관해 현재 영역만 지우면 개인 일정만 지워지고, 회원 전체를 지우면 회사 공간의 일정과 Google 연결까지 모두 지워지며 외부 Google 사본은 그대로 남습니다.'
          : '현재 영역만 지우면 회사 공간의 일정과 Google 연결이, 회원 전체를 지우면 Google과 무관한 개인 공간 일정까지 모두 지워지며 외부 Google 사본은 그대로 남습니다.';
        box.append(el('p', 'sc-note', '이 범위에서 치프의 실행 기록과 확인 기록을 지웁니다.'), el('p', 'sc-note', wipeAgendaNote));
      } else {
        box.append(el('p', 'sc-note', CHIEF_TEXT.wipeLead));
      }
      const row = el('div', 'sc-row');
      const off = sc.busy || sc.deciding;
      const closeWipe = ghost(CHIEF_TEXT.wipeClose, 'wipe-close', '', sc.deciding);
      closeWipe.setAttribute('aria-label', '기록 지우기 닫기');
      row.append(closeWipe, btn(CHIEF_TEXT.wipeArea, 'wipe', 'compartment', 'sc-danger', off), btn(CHIEF_TEXT.wipeAll, 'wipe', 'member', 'sc-danger', off));
      box.append(row);
      f.append(box);
    }
    return f;
  }
  function paint() {
    if (!openFlag) return;
    const sc = buildChiefScene(st);
    const mailFollowups = mailFollowupRows(st);
    const renderScene = { ...sc, ...(mailFollowups.length ? { mailFollowups } : {}), fieldSeq: st.fieldSeq || 0 };
    if (hasAgenda) {
      kit.render(renderScene, s => [...head(s), ...body(s)], 'sc-in sc-' + sc.state);
      agenda.element.hidden = st.auth === true;
      if (sc.foot) {
        const nextFootKey = [sc.compartment, sc.foot.aggregates, sc.wipeOpen, sc.busy, sc.deciding].join('|');
        if (nextFootKey !== footKey) {
          footKey = nextFootKey;
          footHost.replaceChildren(foot(sc));
        }
      } else if (footKey) {
        footKey = '';
        footHost.replaceChildren();
      }
    } else {
      kit.render(renderScene, s => [...head(s), ...body(s), ...(s.foot ? [foot(s)] : [])], 'sc-in sc-' + sc.state);
    }
    // 확인 카드가 새로 서면 기본 초점은 「이번엔 건너뛰기」
    if (sc.card && sc.card.token !== focusedGate) {
      focusedGate = sc.card.token;
      shell.querySelector('[data-sc-skip]')?.focus();
    }
    if (!sc.card) focusedGate = '';
    const choiceKey = sc.choice ? sc.choice.template + ':' + sc.choice.rows.map(r => r.capability).join(',') : '';
    if (choiceKey && choiceKey !== focusedChoice) [...shell.querySelectorAll('[data-sc-choice] [data-fx-act="choice-pick"]')].find(b => !b.disabled)?.focus();
    focusedChoice = choiceKey;
    if (sc.state !== 'completed') activity = [];
  }

  /* ── 본체 부르기 ── */
  /* 로그인이 바뀌었다: 이전 계정의 실행 · 판 · 알림을 모두 비우고, 안내대로 잠시 뒤 새 계정 기준으로 다시 연다 */
  function authChanged() {
    st.auth = true; st.run = null; st.snapshot = null; st.wipeOpen = false; st.choice = null; st.error = ''; st.notice = ''; st.approved = false;
    agenda?.onAuthLost();
    if (authRetry) return;
    const g = gen;
    authRetry = setTimeout(() => { authRetry = null; if (openFlag && g === gen) void load('enter_room'); }, 1200);
  }
  function apply(res, { keepRun = false } = {}) {
    if (!res) return;
    if (res.code === 'AUTH_CHANGED') { authChanged(); return; }
    if (res.run) { st.run = res.run; if (!ACTIVE_RUN.includes(st.run.status)) st.approved = false; }
    if (res.code === 'CHIEF_DEPARTMENT_CHOICE' && asking && Array.isArray(res.choices) && res.choices.length) {
      // 다시 물어 온 기능의 고른 값만 비우고, 다른 기능에서 고른 부서는 그대로 둔다
      const picked = { ...(st.choice?.template === asking ? st.choice.picked : {}) };
      for (const r of res.choices) delete picked[r.capability];
      st.choice = { template: asking, choices: res.choices, picked };
      st.error = ''; st.loadFailed = false;
      return;
    }
    // 동작 실패 알림은 이 동작의 것이다: 뒤이은 다시 읽기가 성공해도 걷지 않는다(카본 A1)
    if (!res.ok) { st.error = res.manual || chiefCodeSay(res); st.loadFailed = false; }
    else if (!keepRun) st.error = '';
  }
  async function load(reason = 'refresh') {
    const g = gen, my = ++seq;
    const res = await safeCall(api, 'snapshot', { compartment: st.compartment, reason, ...(reason === 'enter_room' ? { roomSessionId } : {}) });
    if (g !== gen || my !== seq || !openFlag) return;
    st.loading = false;
    if (res?.code === 'AUTH_CHANGED') { authChanged(); paint(); return; }
    // 새 계정으로 다시 열다 다른 까닭으로 실패하면 더 다시 열지 않으니 「잠시 뒤 다시 엽니다」를 걷는다(카본 A2)
    if (!res?.ok) {
      if (st.snapshot && st.snapshot.compartment !== st.compartment) st.snapshot = null;
      st.error = chiefCodeSay(res);
      st.loadFailed = true;
      st.auth = false;
      paint();
      return;
    }
    // 앞선 화면 읽기 실패 알림은 성공하면 걷는다(동작 실패 알림은 그대로 둔다)
    if (st.loadFailed) { st.error = ''; st.loadFailed = false; }
    const wasAuth = st.auth;
    st.auth = false;
    if (wasAuth && agenda) void agenda.reload();
    st.snapshot = res;
    const recent = res.recent || [];
    const hidden = r => !!r && dismissedRuns.get(r.runId) === r.status;
    let cur = res.active || recent.find(r => r.runId === st.run?.runId) || null;
    // 방을 다시 열었을 때 진행 중인 실행이 없으면, 아직 채택을 적지 않은 가장 최근 완료 실행을 이어 보여 준다
    if (!cur && !st.run && recent[0]?.status === 'completed' && !recent[0]?.metrics?.adopted) cur = recent[0];
    st.run = cur && !hidden(cur) ? cur : st.run && !hidden(st.run) && recent.some(r => r.runId === st.run.runId) ? st.run : null;
    if (!st.run || !ACTIVE_RUN.includes(st.run.status)) st.approved = false;
    paint();
    if (shouldPoll(st.run, st.approved) && !poll) schedulePoll();
  }
  async function call(name, input, after = 'refresh', onOk = null) {
    if (st.busy) return null;
    st.busy = true; st.error = ''; st.notice = ''; paint();
    const g = gen;
    const res = await safeCall(api, name, { compartment: st.compartment, requestId: rid(), ...input });
    if (res?.ok) onOk?.(); // 기다리는 사이 방을 닫았어도 본체는 받았다
    if (g !== gen || !openFlag) return null;
    st.busy = false;
    apply(res);
    paint();
    // 로그인이 바뀌었으면 잠시 뒤 다시 여는 안내를 바로 덮지 않는다
    if (after && !st.auth) await load(after);
    return res;
  }

  /* 기록을 지우기 전에 예약해 둔 다시 읽기와 앞서 나간 읽기의 늦은 답부터 버려, 지운 뒤에 되살아나지 않게 한다(솔리오 통합 합류 설계 5-6절).
     쓰던 목표와 편집 시간은 지운 뒤에 버린다. 거절되거나 실패하면 그대로 남는다 */
  function dropPending() {
    seq++;
    if (poll) { clearTimeout(poll); poll = null; }
    if (authRetry) { clearTimeout(authRetry); authRetry = null; }
  }

  async function act(e) {
    const a = e.act, arg = e.arg;
    // 확인 카드를 처리하는 동안에는 닫기 · 취소 · 기록 지우기를 받지 않는다
    if (st.deciding && ['close', 'cancel', 'wipe-open', 'wipe-close', 'wipe'].includes(a)) return;
    switch (a) {
      case 'close': close(); return;
      case 'area':
        if (arg !== st.compartment && ['personal', 'company'].includes(arg) && !st.busy) {
          st.compartment = arg; st.run = null; st.snapshot = null; st.loading = true; st.choice = null; st.error = ''; st.notice = ''; st.wipeOpen = false; st.dismissed = null; st.approved = false;
          agenda?.setCompartment(arg);
          paint();
          await load('enter_room');
          if (shouldPoll(st.run, st.approved)) schedulePoll();
        }
        return;
      case 'quick': {
        if (st.busy) return;
        // 다른 빠른 시작을 누르면 앞서 고르던 줄은 접는다
        if (st.choice && st.choice.template !== arg) st.choice = null;
        asking = arg;
        const r = await call('plan', { template: arg });
        if (r?.ok) { st.fieldSeq = (st.fieldSeq || 0) + 1; st.choice = null; paint(); }
        return;
      }
      case 'choice-pick': {
        const c = st.choice;
        if (!c || st.busy) return;
        const cut = String(arg).indexOf('|'), cap = String(arg).slice(0, cut), id = String(arg).slice(cut + 1);
        if (cut < 1 || !c.choices.some(x => x.capability === cap && (x.departments || []).some(d => d.id === id))) return;
        c.picked = { ...c.picked, [cap]: id };
        paint();
        if (!c.choices.every(x => typeof c.picked[x.capability] === 'string')) return;
        asking = c.template;
        const r = await call('plan', { template: c.template, departmentPick: { ...c.picked } });
        if (r?.ok) { st.fieldSeq = (st.fieldSeq || 0) + 1; st.choice = null; paint(); }
        return;
      }
      case 'choice-close': dropChoice(); return;
      case 'plan': {
        const goal = String(e.fields?.goal || '').trim();
        if (!goal) { st.error = chiefCodeSay({ ok: false, code: 'CHIEF_GOAL_INVALID' }); paint(); return; }
        if (agenda && isLikelyAgendaGoal(goal)) {
          st.error = ''; st.notice = ''; st.choice = null;
          st.fieldSeq = (st.fieldSeq || 0) + 1;
          paint();
          await agenda.handoffGoal(goal);
          return;
        }
        asking = null;
        const r = await call('plan', { goal });
        if (r?.ok) { st.fieldSeq = (st.fieldSeq || 0) + 1; st.choice = null; paint(); }
        return;
      }
      case 'approve-plan': if (st.run) { st.approved = true; const r = await call('approvePlan', { runId: st.run.runId, planVersion: st.run.planVersion }, null); if (!r?.ok) { st.approved = false; paint(); } if (r && !st.auth) await load('refresh'); schedulePoll(); } return;
      case 'cancel': if (st.run) { const r = await call('cancel', { runId: st.run.runId }); if (r?.ok && r.message) { st.notice = r.message; paint(); } } return;
      case 'gate': {
        const sc = buildChiefScene(st);
        if (!sc.card || st.busy || st.deciding || !['approve', 'skip'].includes(arg)) return;
        // 누르는 즉시 잠근다(두 번 눌러도 한 번만 처리)
        st.deciding = true;
        for (const b of shell.querySelectorAll('[data-fx-act="gate"]')) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); }
        paint();
        const g = gen;
        const res = await safeCall(api, 'decideGate', { compartment: st.compartment, requestId: rid(), runId: st.run.runId, stepId: sc.card.stepId, approvalToken: sc.card.token, decision: arg, planVersion: sc.card.planVersion });
        if (g !== gen || !openFlag) return;
        st.deciding = false;
        apply(res);
        paint();
        if (!st.auth) await load('refresh');
        schedulePoll();
        return;
      }
      case 'ack': if (st.run) await call('acknowledgeOutcome', { runId: st.run.runId }); return;
      case 'mail-followup': {
        if (st.deciding) return;
        const deptId = typeof arg === 'string' ? arg.trim() : '';
        const row = deptId ? mailFollowupRows(st).find(x => x.departmentId === deptId) : null;
        if (!row) return;
        let ok = false;
        try { ok = onNavigateFeature({ capability: 'auto-reply', departmentId: row.departmentId }) === true; } catch { ok = false; }
        if (!ok) {
          if (openFlag) { st.notice = ''; st.error = '방을 열지 못했습니다. 사무실에서 부서가 그대로 있는지 확인해 주세요.'; paint(); }
          return;
        }
        close();
        return;
      }
      case 'nav': {
        const [capability, departmentId] = String(arg).split('|');
        // 창을 닫으면 지금 상태를 비우므로 실행 번호와 칸을 먼저 잡아 둔다
        const doneRun = st.run && st.run.status === 'completed' ? st.run.runId : null;
        const comp = st.compartment;
        let ok = false;
        try { ok = onNavigateFeature({ capability, departmentId }) === true; } catch { ok = false; }
        // 방을 실제로 열었을 때만 열람으로 세고 창을 닫는다. 못 열었으면 창을 그대로 두고 한 줄로 알린다(단추가 반응 없이 끝나지 않게)
        if (!ok) {
          if (openFlag) { st.notice = ''; st.error = '방을 열지 못했습니다. 사무실에서 부서가 그대로 있는지 확인해 주세요.'; paint(); }
          return;
        }
        if (doneRun) {
          if (!openedAt.has(doneRun)) openedAt.set(doneRun, Date.now());
          void safeCall(api, 'recordReviewMetrics', { compartment: comp, requestId: rid(), runId: doneRun, event: 'opened_artifact' });
        }
        // 호스트(onNavigateFeature)가 창을 닫지 않는 경우를 위한 안전망(이미 닫혔으면 openFlag로 무해하게 통과)
        close();
        return;
      }
      // 그대로 쓰기는 고치지 않고 쓴 것이라 사람 수정 시간은 0분이다(읽은 시간이나 누른 시각은 세지 않는다)
      case 'adopt': await record('adopted_without_edit', () => 0); return;
      case 'edited': await record('edited', editedMinutes); return;
      case 'export': {
        if (!st.run) return;
        const r = await call('exportBenchmarkDraft', { runId: st.run.runId }, null);
        if (r?.ok && r.draft) { if (saveJson(r.draft)) st.notice = CHIEF_TEXT.exported; else st.error = chiefCodeSay({ ok: false, code: 'NOT_AVAILABLE' }); paint(); }
        return;
      }
      case 'new': st.dismissed = st.run?.runId || null; if (st.dismissed) dismissedRuns.set(st.dismissed, st.run.status); st.run = null; st.error = ''; st.notice = ''; paint(); kit.focusHead(); return;
      case 'wipe-open': st.wipeOpen = true; paint(); return;
      case 'wipe-close': st.wipeOpen = false; paint(); return;
      case 'wipe': {
        const w = st.snapshot?.wipe;
        const token = arg === 'member' ? w?.memberToken : w?.compartmentToken;
        if (!token || st.busy) return;
        dropPending();
        const g = gen;
        const r = await call('wipe', { scope: arg === 'member' ? 'member' : 'compartment', confirmToken: token }, null, () => {
          if (g !== gen || !openFlag) notifyChiefAgendaChanged(api);
        });
        st.wipeOpen = false;
        const partial = typeof r?.message === 'string' && r.message.length > 0;
        if (r?.ok) { activity = []; openedAt.clear(); st.fieldSeq = (st.fieldSeq || 0) + 1; st.run = null; st.notice = r.message ? CHIEF_TEXT.wiped + ' ' + r.message : CHIEF_TEXT.wiped; }
        else if (partial) st.notice = r.message; // 일부만 지워졌어도 이미 넘긴 건수는 알린다(GC9)
        if (r?.ok || partial || r?.code === 'CHIEF_WIPED') {
          if (openFlag && agenda) {
            agenda.onRoomClose();
            agenda.onRoomOpen(st.compartment);
          }
          notifyChiefAgendaChanged(api);
        }
        paint();
        if (!st.auth) await load('refresh');
        return;
      }
      default: return;
    }
  }
  /* 쓰기는 실행마다 한 번만 적는다(거듭 눌러 수정 시간을 덮어쓰지 않는다). 본체가 받았을 때만 적은 것으로 보이고, 초점을 그 알림으로 옮긴다 */
  async function record(event, minutesOf) {
    const runId = st.run?.runId;
    const scene = buildChiefScene(st);
    if (!runId || st.busy || scene.recorded || !scene.hasResult) return;
    const res = await call('recordReviewMetrics', { runId, event, humanEditMinutes: minutesOf(runId) }, 'refresh', () => { if (event === 'edited') editedRuns.add(runId); });
    if (res?.ok) shell.querySelector('[data-sc-recorded]')?.focus();
  }
  /* 수정 후 사용의 사람 수정 시간: 60초 넘는 무입력을 뺀 실제 편집 활동 구간. 결과물 방에 다녀온 시간은 활동 한 구간(최대 1분)으로만 센다(최소 0.01분, 하루 이내) */
  function editedMinutes(runId) {
    const typed = editMinutes(activity);
    const since = openedAt.get(runId);
    const away = Number.isFinite(since) ? Math.min(Math.max(0, Date.now() - since) / 60000, 1) : 0;
    const m = Math.max(typed, Math.round(away * 100) / 100, 0.01);
    return Math.min(Math.round(m * 100) / 100, 24 * 60);
  }
  function saveJson(obj) {
    try {
      const blob = new globalThis.Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
      const url = globalThis.URL.createObjectURL(blob);
      const a = doc.createElement('a');
      a.href = url; a.download = 'solio-chief-draft.json';
      doc.body.append(a); a.click?.(); a.remove();
      setTimeout(() => globalThis.URL.revokeObjectURL?.(url), 1000);
      return true;
    } catch { return false; } // 저장 창을 못 열면 오류 알림을 띄운다
  }
  function schedulePoll() {
    if (poll || !openFlag) return;
    const tickPoll = async () => {
      poll = null;
      if (!openFlag || !shouldPoll(st.run, st.approved)) return;
      // 확인 카드가 서 있으면 다시 그리지 않고(초점을 지킨다) 기다리기만 한다
      const cardUp = st.run?.status === 'awaiting_approval' && !!buildChiefScene(st).card;
      if (!st.busy && !st.deciding && !cardUp) await load('poll');
      if (openFlag && !poll && shouldPoll(st.run, st.approved)) { poll = setTimeout(tickPoll, POLL_MS); poll?.unref?.(); }
    };
    poll = setTimeout(tickPoll, POLL_MS);
    poll?.unref?.();
  }
  // 자리 옮기기 키(Tab · Escape · 방향키 따위)는 편집 활동으로 세지 않는다
  const NAV_KEYS = /^(?:Tab|Escape|Arrow(?:Up|Down|Left|Right)|Home|End|PageUp|PageDown|Shift|Control|Alt|Meta|CapsLock)$/;
  const onActivity = e => {
    if (agenda && e?.target && agenda.element.contains(e.target)) return;
    if (e?.type === 'keydown' && NAV_KEYS.test(e.key || '')) return;
    if (openFlag && buildChiefScene(st).state === 'completed') activity.push(Date.now());
  };
  shell.addEventListener('keydown', onActivity);
  shell.addEventListener('input', onActivity);

  /* ── 열기 · 닫기 ── */
  function close() {
    if (!openFlag) return false;
    openFlag = false;
    closing = true;
    gen++;
    if (poll) { clearTimeout(poll); poll = null; }
    if (authRetry) { clearTimeout(authRetry); authRetry = null; }
    if (unsub) { try { unsub(); } catch { /* 무시 */ } unsub = null; }
    agenda?.onRoomClose();
    st = fresh();
    focusedGate = '';
    activity = [];
    footKey = '';
    footHost?.replaceChildren();
    kit.render(null);
    if (!inRoom && frame.open) { try { frame.close(); } catch { /* 이미 닫힘 */ } }
    closing = false;
    if (inRoom) frame.remove();
    const to = back;
    back = null;
    if (to?.isConnected) { try { to.focus({ preventScroll: true }); } catch { /* 무시 */ } }
    onClose();
    return true;
  }
  function open(opts = null) {
    if (openFlag || typeof api?.snapshot !== 'function') return false;
    const pendingHint = consumeChiefAgendaOpen(api);
    const hasOptHint = Boolean(opts && typeof opts === 'object' && (opts.agenda === true || typeof opts.eventId === 'string' || typeof opts.agendaId === 'string'));
    const optEventId = hasOptHint
      ? (typeof opts.eventId === 'string' && opts.eventId.trim()
        ? opts.eventId.trim()
        : typeof opts.agendaId === 'string'
          ? opts.agendaId.trim()
          : '')
      : '';
    const hint = hasOptHint
      ? {
        compartment: opts.compartment === 'personal' ? 'personal' : (pendingHint?.compartment || 'company'),
        eventId: optEventId || pendingHint?.eventId || '',
      }
      : pendingHint;
    const a = doc.activeElement;
    if (inRoom) host.append(frame);
    else {
      if (!frame.isConnected) doc.body.append(frame);
      try { frame.showModal(); } catch { frame.setAttribute('open', ''); }
    }
    back = a && a !== doc.body ? a : null;
    openFlag = true;
    gen++;
    st = fresh();
    if (hint?.compartment) st.compartment = hint.compartment;
    roomSessionId = rid();
    if (typeof api.onProgress === 'function') {
      try {
        unsub = api.onProgress(p => {
          if (!openFlag) return;
          if (p?.status === 'auth_changed') { authChanged(); paint(); return; }
          if (!p || p.compartment !== st.compartment || st.busy || st.deciding) return;
          void load('poll');
        });
      } catch { unsub = null; }
    }
    agenda?.onRoomOpen(st.compartment, hint);
    paint();
    void load('enter_room').then(() => schedulePoll());
    if (!hint) kit.focusHead();
    return true;
  }
  /* 고르는 줄을 접고 그 줄을 연 빠른 시작 단추로 초점을 돌려준다. 줄이 보이지 않으면 접지 않는다(Escape가 방 닫기로 간다) */
  function dropChoice() {
    const shown = buildChiefScene(st).choice;
    if (!shown || st.busy) return false;
    st.choice = null;
    paint();
    [...shell.querySelectorAll('[data-fx-act="quick"]')].find(b => b.dataset.fxArg === shown.template)?.focus();
    return true;
  }
  const onCancel = e => { e.preventDefault(); if (!st.deciding && !agenda?.handleEscape() && !dropChoice()) close(); };
  // 빠른 연속 Escape 등으로 cancel 없이 대화 상자가 닫혀도 정리(타이머, 구독, onClose)를 한 번만 한다
  const onNativeClose = () => { if (openFlag && !closing) close(); };
  /* Escape: 고르는 줄이 보이면 그 줄만 접는다. 대화 창은 Escape 키를 먼저 막아야 닫기 요청(cancel)이 생기지 않는다
     (누른 적 없이 연 대화 창은 cancel을 막아도 닫히므로 cancel에만 기대지 않는다) */
  const onKey = e => {
    if (e.key !== 'Escape' || st.deciding) return;
    if (agenda?.handleEscape()) { e.preventDefault?.(); return; }
    if (inRoom) { e.preventDefault?.(); if (!dropChoice()) close(); return; }
    if (buildChiefScene(st).choice && !st.busy) { e.preventDefault?.(); dropChoice(); }
  };
  frame.addEventListener('keydown', onKey);
  if (!inRoom) { frame.addEventListener('cancel', onCancel); frame.addEventListener('close', onNativeClose); }

  return {
    open, close, isOpen: () => openFlag, element: frame,
    refresh: () => { agenda?.reload(); return load('refresh'); },
    dispose() { back = null; close(); footHost?.removeEventListener('click', onFootClick); agenda?.dispose(); frame.removeEventListener('keydown', onKey); frame.removeEventListener('cancel', onCancel); frame.removeEventListener('close', onNativeClose); shell.removeEventListener('keydown', onActivity); shell.removeEventListener('input', onActivity); frame.remove(); },
  };
}
