// 가치 경영 체험의 화면 조립. 엔진 상태를 오른쪽 패널, 입체 무대, VR 보드에 같은 순간에 그린다.
// 학생이 적은 글과 진행은 이 탭의 sessionStorage에만 두고 서버로 보내지 않는다.
import { validateSimJob, HINT_LANGUAGES, RECOVERY_RULE, josa } from './sim-schema.mjs';
import { createSimSession, employerRecordLines, cleanSelfText, SELF_LIMITS } from './sim-engine.mjs';
import { createSimStage, FLOOR_COLORS } from './sim-stage3d.mjs';
import { createSimAudio } from './sim-audio.mjs';

const JOBS = Object.freeze([
  { id: 'hotel-front', name: '호텔 프런트' },
  { id: 'trade-office', name: '해외영업과 무역' },
]);
const STORE = 'synk-path-sim';
const METRIC_COLORS = { customer: '#2453d4', trust: '#1a7f5a', energy: '#8a5508' };
const LANGUAGE_LABELS = { '': '한국어만', en: 'English', mn: 'Монгол', vi: 'Tiếng Việt' };
// 화면 고정 문구의 모국어 도움말.
const UI_GLOSS = {
  start: { en: 'Start the value run', mn: 'Үнэ цэнийн менежментийг эхлэх', vi: 'Bắt đầu quản lý giá trị' },
  now: { en: 'What to do now', mn: 'Одоо хийх зүйл', vi: 'Việc cần làm bây giờ' },
  pickTalk: { en: 'Pick the one thing you would really say.', mn: 'Та жинхэнэ хэлэх нэг үгээ сонгоно уу.', vi: 'Chọn một câu bạn thật sự sẽ nói.' },
  customerGets: { en: 'What the customer takes home', mn: 'Үйлчлүүлэгчийн авч явах зүйл', vi: 'Điều khách hàng nhận được' },
  myGrowth: { en: 'How I grow', mn: 'Миний өсөлт', vi: 'Tôi trưởng thành thế nào' },
  myAttitude: { en: 'The attitude I keep', mn: 'Миний баримтлах хандлага', vi: 'Thái độ tôi giữ' },
  next: { en: 'Next', mn: 'Дараах', vi: 'Tiếp' },
  mirror: { en: 'Mirror of the values I kept', mn: 'Миний хамгаалсан үнэ цэнийн толь', vi: 'Tấm gương giá trị tôi đã giữ' },
  kit: { en: 'First-day and interview kit', mn: 'Анхны өдөр ба ярилцлагын багц', vi: 'Bộ chuẩn bị ngày đầu và phỏng vấn' },
  record: { en: 'One-page record for employers', mn: 'Ажил олгогчид зориулсан нэг хуудас тэмдэглэл', vi: 'Bản ghi một trang cho nhà tuyển dụng' },
};

// ---------- 작은 DOM 도구 ----------
const $ = (selector) => document.querySelector(selector);
function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'on') for (const [type, fn] of Object.entries(value)) node.addEventListener(type, fn);
    else if (key === 'style') for (const [name, v] of Object.entries(value)) node.style.setProperty(name, v);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat(Infinity)) if (child !== null && child !== undefined && child !== false) node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  return node;
}
const fill = (node, ...kids) => node.replaceChildren(...kids.flat(Infinity).filter((kid) => kid !== null && kid !== undefined && kid !== false));
const store = {
  read(key) { try { return JSON.parse(sessionStorage.getItem(`${STORE}:${key}`) || 'null'); } catch { return null; } },
  write(key, value) { try { sessionStorage.setItem(`${STORE}:${key}`, JSON.stringify(value)); } catch {} },
  clear() { try { for (const key of Object.keys(sessionStorage)) if (key.startsWith(`${STORE}:`)) sessionStorage.removeItem(key); } catch {} },
};

// ---------- 상태 ----------
const EMPTY_SELF = Object.freeze({ name: '', hard: '', pledge: '' });
const app = {
  jobs: new Map(),
  reality: new Map(),
  jobId: 'hotel-front',
  lang: '',
  session: null,
  stage: null,
  audio: createSimAudio({ muted: true }),
  previewFloor: 1,
  summaryTab: 'mirror',
  towerFloor: 4,
  guideSeen: { task: false, dilemma: false },
  self: { ...EMPTY_SELF },
};
const job = () => app.jobs.get(app.jobId);
const clip = (value) => (typeof value === 'string' ? value : '');
/** 이름은 일터와 상관없이 이어 쓰고, 힘들 것 같은 점과 대비 다짐은 일터마다 따로 둔다. */
function readSelf(id) {
  const own = store.read(`self:${id}`) || {};
  return { name: clip(store.read('self:name')), hard: clip(own.hard), pledge: clip(own.pledge) };
}
function writeSelf(key) {
  if (key === 'name') store.write('self:name', app.self.name);
  else store.write(`self:${app.jobId}`, { hard: app.self.hard, pledge: app.self.pledge });
}
/** 결산과 VR 보드의 「다른 일터도 해 보기」 대상. 다른 직종 자료가 실제로 들어와 있을 때만 있다. */
const otherJob = () => (app.jobs.size > 1 ? JOBS.find((item) => item.id !== app.jobId && app.jobs.has(item.id)) || null : null);
/** 한글 없이 알파벳으로 된 문장(영어 대사, 영어 예시 말)은 화면 읽기 프로그램이 영어로 읽게 한다. */
const langOf = (value) => (typeof value === 'string' && !/[가-힣]/.test(value) && /[A-Za-z]/.test(value) ? 'en' : null);
const ready = () => !!(app.session && app.stage && app.jobs.has(app.jobId));
const gloss = (hints) => (app.lang && hints && hints[app.lang] ? h('p', { class: 'gloss', lang: app.lang, text: hints[app.lang] }) : null);
const uiGloss = (key) => gloss(UI_GLOSS[key]);

// ---------- 시작 ----------
async function boot() {
  const params = new URLSearchParams(location.search);
  const wanted = params.get('job');
  const savedJob = store.read('job');
  app.jobId = JOBS.some((item) => item.id === wanted) ? wanted : JOBS.some((item) => item.id === savedJob) ? savedJob : 'hotel-front';
  const savedLang = store.read('lang');
  app.lang = HINT_LANGUAGES.includes(savedLang) ? savedLang : '';

  const status = $('#sim-status');
  const loaded = await Promise.all(JOBS.map(async ({ id }) => {
    try {
      const response = await fetch(`./data/${id}.json`, { cache: 'no-store' });
      if (!response.ok) throw Error(String(response.status));
      const data = await response.json();
      const result = validateSimJob(data);
      if (!result.ok) throw Error(result.errors[0]);
      app.jobs.set(id, data);
      return true;
    } catch { return false; }
  }));
  if (!loaded.some(Boolean)) { status.hidden = false; status.textContent = '체험 자료를 불러오지 못했어요. 잠시 뒤 새로 고침해 주세요.'; return; }
  if (!app.jobs.has(app.jobId)) app.jobId = [...app.jobs.keys()][0];

  app.stage = await createSimStage($('#stage'), {
    onFloorPick: (floor) => pickFloor(floor),
    onBoardAction: (id) => act(id),
    onXRChange: ({ status: xrStatus, message }) => {
      const button = $('#vr-btn');
      button.hidden = !['ready', 'active', 'starting'].includes(xrStatus);
      button.textContent = xrStatus === 'active' ? 'VR 끝내기' : 'VR로 하기';
      button.disabled = xrStatus === 'starting';
      $('#vr-note').textContent = message || '';
    },
  });
  document.body.dataset.stage = app.stage.kind;
  app.stage.xr.check?.();
  // 단추와 고르기 상자는 자료와 무대가 모두 준비된 뒤에 잇는다. 그 전에 누른 입력이 빈 상태를 건드리지 않게 한다.
  wireChrome();
  selectJob(app.jobId, { restore: true });
}

function wireChrome() {
  const roster = $('#job-pills');
  for (const { id, name } of JOBS) roster.append(h('button', { type: 'button', class: 'pill', 'data-job': id, 'aria-pressed': 'false', on: { click: () => { if (!ready() || !app.jobs.has(id)) return; if (app.jobId !== id) selectJob(id, { restore: true }); } } }, name));
  const select = $('#lang');
  for (const [code, label] of Object.entries(LANGUAGE_LABELS)) select.append(h('option', { value: code, text: label }));
  select.value = app.lang;
  select.addEventListener('change', () => { app.lang = select.value; store.write('lang', app.lang); if (ready()) render(); });
  // 소리는 꺼진 채로 시작하고, 소리 단추를 직접 눌렀을 때만 켠다. 다른 곳을 눌렀다고 몰래 켜지 않는다.
  $('#sound-btn').addEventListener('click', () => {
    if (app.audio.unlocked && !app.audio.muted) { app.audio.setMuted(true); syncSound(); return; }
    app.audio.unlock();
    app.audio.setMuted(false);
    syncSound();
    app.audio.play('click');
  });
  $('#vr-btn').addEventListener('click', async () => { if (!ready()) return; if (app.stage.xr.active) await app.stage.xr.exit(); else await app.stage.xr.enter(); });
  for (let floor = 1; floor <= 4; floor++) $('#floor-pick').append(h('button', { type: 'button', class: 'floor-btn', 'data-floor': floor, 'aria-pressed': 'false', style: { '--floor': FLOOR_COLORS[floor - 1] }, on: { click: () => pickFloor(floor) } }, `${floor}층`));
  syncSound();
}
function syncSound() {
  const button = $('#sound-btn');
  const on = app.audio.unlocked && !app.audio.muted;
  button.dataset.sound = on ? 'on' : 'off';
  button.textContent = on ? '소리 끄기' : '소리 켜기';
}

function selectJob(id, { restore = false } = {}) {
  app.jobId = id;
  store.write('job', id);
  app.session = createSimSession(job());
  if (restore) app.session.restore(store.read(`run:${id}`));
  app.session.subscribe((state) => store.write(`run:${id}`, state));
  const restored = app.session.state;
  app.previewFloor = restored.phase === 'summary' ? 4 : restored.phase === 'promote' ? restored.floor + 1 : restored.floor;
  app.self = readSelf(id);
  app.guideSeen = { task: app.session.state.history.some((row) => row.kind === 'task'), dilemma: app.session.state.history.some((row) => row.kind === 'dilemma') };
  app.stage.setJob(id);
  const url = new URL(location.href); url.searchParams.set('job', id); history.replaceState(null, '', url);
  if (!app.reality.has(id)) loadReality(id);
  render();
}

async function loadReality(id) {
  app.reality.set(id, { status: 'loading' });
  try {
    const response = await fetch(`../reality/${id}.json`, { cache: 'no-store' });
    if (!response.ok) throw Error(String(response.status));
    const data = await response.json();
    if (data?.jobId !== id || !Array.isArray(data.marketSignals)) throw Error('shape');
    app.reality.set(id, { status: 'ok', data });
  } catch { app.reality.set(id, { status: 'failed' }); }
  if (id === app.jobId && app.session?.state.phase === 'summary') render();
}

function pickFloor(floor) {
  if (!ready()) return;
  app.previewFloor = floor;
  document.body.dataset.floorTouched = 'true';
  if (app.session.state.phase === 'summary') app.towerFloor = floor;
  app.audio.play('click');
  render();
}

// ---------- 행동: 화면 단추와 VR 보드가 같은 길을 쓴다 ----------
function act(id) {
  if (!ready()) return;
  const session = app.session, before = session.state.phase;
  const [kind, optionId] = id.split(':');
  let ok = false;
  if (kind === 'start') { ok = session.start(); if (ok) app.audio.play('bell'); }
  else if (kind === 'task') { ok = session.chooseTask(optionId); if (ok) { app.guideSeen.task = true; app.audio.play(session.state.last.option.correct ? 'confirm' : 'miss'); } }
  else if (kind === 'retry') ok = session.retryTask();
  else if (kind === 'dilemma') { ok = session.chooseDilemma(optionId); if (ok) { app.guideSeen.dilemma = true; app.audio.play('click'); } }
  else if (kind === 'recovery') { ok = session.chooseRecovery(optionId); if (ok) app.audio.play('confirm'); }
  else if (kind === 'next') {
    ok = session.next();
    if (ok && session.state.phase === 'recovery') app.audio.play('alert');
    if (ok && before === 'promote') app.audio.play('bell');
    if (ok && session.state.phase === 'promote') app.audio.play('promote');
    if (ok && session.state.phase === 'summary') { app.audio.play('promote'); app.summaryTab = 'mirror'; app.towerFloor = 4; }
  }
  else if (kind === 'restart') { session.reset(); app.guideSeen = { task: false, dilemma: false }; ok = true; }
  else if (kind === 'other') {
    // 다른 일터를 구경하고 돌아와도 방금 마친 결산과 기록 한 장이 남도록 저장한 진행을 되살린다.
    const other = otherJob();
    if (!other) return;
    selectJob(other.id, { restore: true });
    focusPhase();
    return;
  }
  if (!ok) return;
  app.previewFloor = session.state.phase === 'summary' ? 4 : session.state.phase === 'promote' ? session.state.floor + 1 : session.state.floor;
  render();
  const panel = $('#panel');
  if (panel && before !== session.state.phase) {
    panel.scrollTop = 0;
    if (matchMedia('(max-width: 900px)').matches && before !== 'intro') panel.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    focusPhase();
  }
}
/** 단계가 바뀌면 새 카드로 초점을 옮겨, 눌렀던 단추가 사라져도 키보드 초점이 문서 맨 앞으로 떨어지지 않게 한다. */
function focusPhase() {
  const phase = app.session.state.phase;
  const target = phase === 'intro' ? $('#headline') : phase === 'summary' ? $('#view-summary .summary-title') : $('#play-card');
  target?.focus({ preventScroll: true });
}

// ---------- 그리기 ----------
function render() {
  if (!ready()) return;
  const data = job(), state = app.session.state;
  document.body.dataset.phase = state.phase;
  document.body.dataset.job = app.jobId;
  document.documentElement.lang = 'ko';
  for (const button of document.querySelectorAll('#job-pills .pill')) {
    const on = button.dataset.job === app.jobId; button.setAttribute('aria-pressed', String(on)); button.classList.toggle('on', on);
    button.disabled = !app.jobs.has(button.dataset.job);
  }
  moveJelly();
  const inPlay = !['intro', 'summary'].includes(state.phase);
  $('#job-pills').toggleAttribute('data-locked', inPlay);
  for (const button of document.querySelectorAll('#job-pills .pill')) if (inPlay && button.dataset.job !== app.jobId) button.disabled = true;

  // 무대
  const lighting = state.phase === 'intro' ? 'morning' : state.phase === 'summary' ? 'peak' : data.acts[state.actIndex].lighting;
  const reached = state.phase === 'summary' ? 4 : state.phase === 'promote' ? state.floor + 1 : state.floor;
  app.stage.setProgress({ reached, selected: app.previewFloor, lighting, actIndex: state.phase === 'summary' ? 3 : state.phase === 'promote' ? state.actIndex + 1 : state.actIndex });
  for (const button of document.querySelectorAll('#floor-pick .floor-btn')) {
    const floor = Number(button.dataset.floor);
    button.setAttribute('aria-pressed', String(floor === app.previewFloor));
    button.classList.toggle('reached', floor <= reached);
  }
  renderFloorCard();

  $('#view-intro').hidden = state.phase !== 'intro';
  $('#view-play').hidden = !inPlay;
  $('#view-summary').hidden = state.phase !== 'summary';
  if (!inPlay) playCardKey = '';
  if (state.phase === 'intro') renderIntro();
  else if (inPlay) renderPlay();
  else renderSummary();
  renderPrintSheet();
  app.stage.setBoard(boardModel());
}

function moveJelly() {
  const roster = $('#job-pills'), active = roster.querySelector('.pill.on'), jelly = roster.querySelector('.jelly');
  if (!active || !jelly) return;
  jelly.style.width = `${active.offsetWidth}px`;
  jelly.style.transform = `translateX(${active.offsetLeft - 4}px)`;
}

let floorCardKey = '';
function renderFloorCard() {
  // 같은 층, 같은 일터, 같은 도움말 언어면 다시 채우지 않는다. 다시 채우면 aria-live가 같은 글을 또 읽는다.
  const key = `${app.jobId}:${app.previewFloor}:${app.lang}`;
  if (key === floorCardKey) return;
  floorCardKey = key;
  const floor = job().careerTower[app.previewFloor - 1];
  const card = $('#floor-card');
  card.style.setProperty('--floor', FLOOR_COLORS[floor.floor - 1]);
  fill(card, 
    h('p', { class: 'floor-kicker' }, h('span', { class: 'floor-num', text: `${floor.floor}층` }), floor.isPeak ? h('span', { class: 'peak-tag', text: '고점' }) : null, h('span', { class: 'floor-years', text: floor.years })),
    h('h3', { class: 'floor-title', text: floor.title }),
    gloss(floor.hints),
    h('dl', { class: 'floor-facts' },
      h('dt', { text: '할 수 있는 일' }), h('dd', { text: floor.authority }),
      h('dt', { text: '참고 급여' }), h('dd', { class: 'pay', text: floor.payNote })),
    h('p', { class: 'floor-source', text: floor.paySourceNote }),
  );
}

function renderIntro() {
  const data = job(), vp = data.valueProposition;
  const view = $('#intro-body');
  fill(view, 
    h('p', { class: 'kicker' }, h('span', { text: data.role }), h('span', { class: 'kicker-sep', text: `약 ${data.minutes}분, 4막` })),
    h('h1', { class: 'headline', id: 'headline', tabindex: '-1', text: vp.headline }),
    gloss(vp.hints),
    h('div', { class: 'pillars' },
      pillar('customer', '고객이 가져가는 것', vp.customerGets, 'customerGets'),
      pillar('trust', '내가 얻는 성장', vp.myGrowth, 'myGrowth'),
      pillar('energy', '내가 지킬 태도', vp.myAttitude, 'myAttitude')),
    h('div', { class: 'start-row' },
      h('button', { type: 'button', class: 'btn-primary', id: 'start-btn', on: { click: () => act('start') } }, '가치 경영 시작하기'),
      h('p', { class: 'start-note', text: '실무 확인과 가치 갈림길을 막마다 하나씩 지나며 1층에서 4층 고점까지 올라가요.' })),
    uiGloss('start'),
    h('p', { class: 'money-note', text: vp.moneyWarning }),
  );
}
function pillar(color, title, body, key) {
  return h('div', { class: 'pillar', style: { '--accent': METRIC_COLORS[color] } }, h('h3', { text: title }), h('p', { text: body }), uiGloss(key));
}

function metricStrip({ deltas = true } = {}) {
  const data = job(), state = app.session.state;
  return h('div', { class: 'metrics' }, data.metrics.map((metric) => {
    const value = state.metrics[metric.id], change = deltas ? state.deltas[metric.id] || 0 : 0;
    return h('div', { class: 'metric', style: { '--accent': METRIC_COLORS[metric.colorKey] }, 'data-low': value < data.recovery.triggerBelow ? 'true' : null },
      h('div', { class: 'metric-head' },
        h('span', { class: 'metric-label', text: metric.label }),
        h('span', { class: 'metric-num' }, h('b', { text: String(value) }), change ? h('span', { class: `delta ${change > 0 ? 'up' : 'down'}`, text: change > 0 ? `+${change}` : String(change) }) : null)),
      h('div', { class: 'meter', role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(value), 'aria-label': metric.label }, h('span', { style: { width: `${value}%` } })),
      gloss(metric.hints));
  }));
}

let playCardKey = '';
function renderPlay() {
  const data = job(), state = app.session.state, actData = data.acts[state.actIndex];
  const floor = data.careerTower[state.floor - 1];
  fill($('#play-strip'), 
    h('div', { class: 'strip-top' },
      h('p', { class: 'rank', style: { '--floor': FLOOR_COLORS[state.floor - 1] } }, h('span', { class: 'rank-num', text: `${state.floor}층` }), h('span', { text: floor.title })),
      h('ol', { class: 'progress', 'aria-label': `4막 가운데 ${state.actIndex + 1}막` }, [0, 1, 2, 3].map((i) => h('li', { class: i < state.actIndex ? 'done' : i === state.actIndex ? 'now' : '', 'aria-current': i === state.actIndex ? 'step' : null }, h('span', { class: 'sr', text: `${i + 1}막` })))),
      h('span', { class: 'act-count', text: `${state.actIndex + 1} / 4막` })),
    metricStrip(),
  );
  const card = $('#play-card');
  // 진행 카드는 단계나 고른 답이 바뀔 때만 다시 채운다. 층 단추로 구경만 해도 다시 그리면 화면 읽기 프로그램이 같은 카드를 또 읽는다.
  const key = [app.jobId, state.phase, state.actIndex, app.lang, state.disabledTaskOptions.join(','), state.last?.option?.id ?? '', state.recoveryMetric ?? '', state.recoveryPending ?? '', state.taskRetried, app.guideSeen.task, app.guideSeen.dilemma].join('|');
  if (key === playCardKey && card.childElementCount) return;
  playCardKey = key;
  const head = h('header', { class: 'act-head' },
    h('p', { class: 'act-shift' }, h('span', { text: actData.shiftLabel }), h('span', { class: 'pressure', text: actData.pressureTag })),
    h('h2', { class: 'act-title', text: actData.title }));
  const body = playBody(data, state, actData);
  fill(card, head, ...body);
  card.dataset.phase = state.phase;
}

function guide(textKo, glossKey, extraHints) {
  return h('div', { class: 'guide', role: 'note' }, h('p', { class: 'guide-label', text: '지금 할 일' }), h('p', { class: 'guide-text', text: textKo }), extraHints ? gloss(extraHints) : uiGloss(glossKey));
}
function deltaChips(deltas) {
  const data = job();
  const chips = data.metrics.filter((metric) => deltas[metric.id]).map((metric) => {
    const change = deltas[metric.id];
    return h('span', { class: `chip ${change > 0 ? 'up' : 'down'}`, style: { '--accent': METRIC_COLORS[metric.colorKey] } }, h('span', { text: metric.label }), h('b', { text: change > 0 ? `+${change}` : String(change) }));
  });
  return chips.length ? h('div', { class: 'chips' }, chips) : null;
}
function toolTable(rows) {
  const head = h('thead', {}, h('tr', {}, rows[0].map((cell) => h('th', { scope: 'col', text: cell }))));
  const body = h('tbody', {}, rows.slice(1).map((row) => h('tr', {}, row.map((cell, i) => (i === 0 ? h('th', { scope: 'row', text: cell }) : h('td', { text: cell }))))));
  return h('table', {}, head, body);
}
// 선택지를 막마다 다른 순서로 놓아 맞는 답이 늘 같은 자리에 있지 않게 한다. 화면과 VR 보드가 같은 순서를 쓴다.
const optionOrder = (count, actIndex) => Array.from({ length: count }, (_, i) => (i + actIndex + 1) % count);

function playBody(data, state, actData) {
  const out = [];
  const task = actData.task, dilemma = actData.dilemma, last = state.last;
  switch (state.phase) {
    case 'task': {
      if (!app.guideSeen.task) out.push(guide(task.prompt, null, task.hints));
      out.push(h('section', { class: 'tool', 'data-kind': task.toolKind },
        h('h3', { class: 'tool-title', text: task.toolTitle }),
        h('div', { class: 'table-wrap' }, toolTable(task.rows)),
        task.note ? h('p', { class: 'tool-note', text: task.note }) : null));
      if (app.guideSeen.task) out.push(h('p', { class: 'prompt', text: task.prompt }), gloss(task.hints));
      out.push(h('div', { class: `options${app.guideSeen.task ? '' : ' first-turn'}` }, optionOrder(task.options.length, state.actIndex).map((index) => {
        const option = task.options[index];
        const closed = state.disabledTaskOptions.includes(option.id);
        return h('button', { type: 'button', class: 'option', disabled: closed, on: { click: () => act(`task:${option.id}`) } }, h('span', { class: 'option-label', text: option.label }), gloss(option.hints));
      })));
      break;
    }
    case 'task-result': {
      const option = last.option;
      out.push(h('section', { class: `result ${option.correct ? 'good' : 'miss'}` },
        h('p', { class: 'verdict', text: option.correct ? '바르게 읽었어요' : '다시 볼 곳이 있어요' }),
        h('p', { class: 'picked', text: option.label }),
        h('p', { class: 'feedback', text: option.feedback }),
        deltaChips(state.deltas)));
      const buttons = [];
      if (!option.correct && !state.taskRetried) buttons.push(h('button', { type: 'button', class: 'btn-ghost', on: { click: () => act('retry') } }, '다시 골라 보기'));
      buttons.push(nextButton(state.recoveryPending ? '수습하러 가기' : '갈림길로 가기'));
      out.push(h('div', { class: 'actions' }, buttons));
      break;
    }
    case 'dilemma': {
      if (!app.guideSeen.dilemma) out.push(guide('세 가지 말 가운데 내가 실제로 할 말 하나를 고르세요. 정답은 없고, 고른 말마다 현실의 대가가 따라와요.', 'pickTalk'));
      out.push(h('section', { class: 'dilemma' },
        h('p', { class: 'speaker' }, h('b', { text: dilemma.speaker }), h('span', { text: dilemma.role })),
        h('p', { class: 'situation', text: dilemma.situation }),
        h('blockquote', { class: 'quote' }, h('p', { lang: langOf(dilemma.quote), text: dilemma.quote })),
        sameAsQuote(dilemma) ? null : gloss(dilemma.hints)));
      out.push(h('div', { class: `options talk${app.guideSeen.dilemma ? '' : ' first-turn'}` }, optionOrder(dilemma.options.length, state.actIndex).map((index) => {
        const option = dilemma.options[index];
        return h('button', { type: 'button', class: 'option', on: { click: () => act(`dilemma:${option.id}`) } }, h('span', { class: 'option-label', text: option.label }), gloss(option.hints));
      })));
      break;
    }
    case 'dilemma-result': {
      const option = last.option;
      out.push(h('section', { class: 'result outcome', 'data-stance': option.stance },
        h('p', { class: 'consequence', text: option.consequenceTag }),
        h('p', { class: 'picked', text: option.label }),
        h('p', { class: 'feedback', text: option.feedback }),
        deltaChips(state.deltas),
        h('dl', { class: 'impact' },
          h('div', {}, h('dt', { text: '고객이 가져간 것' }), h('dd', { text: option.customerImpact })),
          h('div', {}, h('dt', { text: '내 성장 포인트' }), h('dd', { text: option.growthNote })),
          option.nextNote ? h('div', {}, h('dt', { text: '앞으로 이어지는 파장' }), h('dd', { text: option.nextNote })) : null),
        option.stance === 'value'
          ? h('div', { class: 'say' }, h('p', { class: 'say-label', text: '실제로 이렇게 말해요' }), h('p', { class: 'say-text', lang: langOf(option.sayExample), text: option.sayExample }))
          : h('div', { class: 'say caution' }, h('p', { class: 'say-label', text: '이 선택에서 나온 말' }), h('p', { class: 'say-text', lang: langOf(option.sayExample), text: option.sayExample }))));
      const label = state.recoveryPending ? '수습하러 가기' : state.actIndex < data.acts.length - 1 ? '다음 층으로 올라가기' : '오늘 결산 보기';
      out.push(h('div', { class: 'actions' }, nextButton(label)));
      break;
    }
    case 'recovery': {
      const metric = data.metrics.find((item) => item.id === state.recoveryMetric);
      out.push(h('section', { class: 'recovery', style: { '--accent': METRIC_COLORS[metric.colorKey] } },
        h('p', { class: 'alert-tag', text: `${josa(metric.label, '이', '가')} 위험해요` }),
        h('h3', { class: 'recovery-title', text: data.recovery.title }),
        h('p', { class: 'situation', text: data.recovery.situations?.[metric.id] || data.recovery.situation }),
        h('p', { class: 'tool-note', text: '수습은 한 막에 한 번, 오늘 두 번까지예요.' })));
      out.push(h('div', { class: 'options' }, data.recovery.options.map((option) => h('button', { type: 'button', class: 'option', on: { click: () => act(`recovery:${option.id}`) } }, h('span', { class: 'option-label', text: option.label }), gloss(option.hints)))));
      break;
    }
    case 'recovery-result': {
      const lifted = recoveryLifted(data, last.option);
      out.push(h('section', { class: `result ${lifted ? 'good' : 'miss'}` }, h('p', { class: 'verdict', text: recoveryVerdict(lifted) }), h('p', { class: 'feedback', text: last.option.feedback }), deltaChips(state.deltas)));
      out.push(h('div', { class: 'actions' }, nextButton(recoveryNextLabel(state))));
      break;
    }
    case 'promote': {
      const floor = data.careerTower[state.floor];
      out.push(h('section', { class: 'promote', style: { '--floor': FLOOR_COLORS[floor.floor - 1] } },
        h('p', { class: 'promote-kicker', text: `${floor.floor}층으로 올라왔어요${floor.isPeak ? ', 고점이에요' : ''}` }),
        h('h3', { class: 'promote-title', text: floor.title }),
        gloss(floor.hints),
        h('dl', { class: 'impact' },
          h('div', {}, h('dt', { text: '새로 열린 권한' }), h('dd', { text: floor.authority })),
          h('div', {}, h('dt', { text: '책상에 더해진 것' }), h('dd', { text: floor.deskUpgrade })),
          h('div', {}, h('dt', { text: '이 층의 핵심 역량' }), h('dd', { text: floor.coreSkill })))));
      out.push(h('div', { class: 'actions' }, nextButton(`${floor.floor}막 시작하기`)));
      break;
    }
    default: break;
  }
  return out;
}
/** 영어 대사에 같은 영어 도움말을 또 붙이지 않는다. */
const sameAsQuote = (dilemma) => app.lang === 'en' && langOf(dilemma.quote) === 'en' && String(dilemma.hints?.en ?? '').trim() === dilemma.quote.trim();
/** 수습 선택지가 위험 지표를 기준만큼 되살렸는지. 혼자 버티기처럼 조금만 되살린 선택은 부담이 남은 결과로 보여 준다. */
const recoveryLifted = (data, option) => (option?.delta?.focus || 0) >= (data.recovery.minLift ?? RECOVERY_RULE.minLift);
const recoveryVerdict = (lifted) => (lifted ? '한숨 돌렸어요' : '당장은 넘겼지만 부담이 남아요');
const recoveryNextLabel = (state) => (state.resumeTo === 'dilemma' ? '갈림길로 가기' : state.resumeTo === 'summary' ? '오늘 결산 보기' : '다음 층으로 올라가기');
function nextButton(label) {
  return h('button', { type: 'button', class: 'btn-primary', on: { click: () => act('next') } }, label, uiGloss('next') ? h('span', { class: 'btn-gloss', lang: app.lang, text: UI_GLOSS.next[app.lang] }) : null);
}

// ---------- 결산 ----------
function renderSummary() {
  const tabs = [['mirror', '오늘 지켜 낸 가치 거울'], ['kit', '첫 출근과 면접 생존 키트'], ['record', '고용주용 기록 한 장']];
  const list = $('#summary-tabs');
  fill(list, ...tabs.map(([id, label]) => h('button', { type: 'button', role: 'tab', id: `tab-${id}`, 'aria-controls': 'summary-body', 'aria-selected': String(app.summaryTab === id), tabindex: app.summaryTab === id ? '0' : '-1', class: 'tab', on: { click: () => { app.summaryTab = id; render(); document.getElementById(`tab-${id}`)?.focus(); }, keydown: (event) => tabKeys(event, tabs) } }, label)));
  const body = $('#summary-body');
  body.setAttribute('aria-labelledby', `tab-${app.summaryTab}`);
  fill(body, ...(app.summaryTab === 'mirror' ? mirrorTab() : app.summaryTab === 'kit' ? kitTab() : recordTab()));
  const other = otherJob();
  fill($('#summary-actions'),
    h('button', { type: 'button', class: 'btn-ghost', on: { click: () => act('restart') } }, '처음부터 다시 해 보기'),
    other ? h('button', { type: 'button', class: 'btn-ghost', on: { click: () => act('other') } }, `${other.name}도 해 보기`) : null);
}
function tabKeys(event, tabs) {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  const index = tabs.findIndex(([id]) => id === app.summaryTab), next = (index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
  app.summaryTab = tabs[next][0]; render(); document.getElementById(`tab-${app.summaryTab}`)?.focus();
}

function mirrorTab() {
  const data = job(), state = app.session.state, profile = app.session.mirror();
  const dilemmas = state.history.filter((row) => row.kind === 'dilemma');
  const floor = data.careerTower[app.towerFloor - 1];
  return [
    h('section', { class: 'mirror' },
      h('p', { class: 'mirror-note', text: '이 거울은 나를 돌아보는 용도예요. 고용주용 기록에는 실리지 않아요.' }),
      uiGloss('mirror'),
      metricStrip({ deltas: false }),
      h('div', { class: 'profile' },
        h('h2', { class: 'profile-title', text: profile.title }),
        h('p', { text: profile.summary }),
        h('dl', { class: 'impact' },
          h('div', {}, h('dt', { text: '오늘 보인 힘' }), h('dd', { text: profile.strength })),
          h('div', {}, h('dt', { text: '다음에 챙길 것' }), h('dd', { text: profile.watchOut }))))),
    h('section', { class: 'recap' },
      h('h3', { text: '4막 동안 고른 말과 파장' }),
      h('ol', {}, dilemmas.map((row) => h('li', {}, h('p', { class: 'recap-act', text: `${row.actIndex + 1}막, ${data.acts[row.actIndex].title}` }), h('p', { class: 'recap-pick', text: row.optionLabel }), h('p', { class: 'recap-tag', text: row.consequenceTag }))))),
    h('section', { class: 'tower-explore', style: { '--floor': FLOOR_COLORS[floor.floor - 1] } },
      h('h3', { text: '고점까지 올라가는 길' }),
      h('div', { class: 'tower-pick', role: 'group', 'aria-label': '층 고르기' }, data.careerTower.map((item) => h('button', { type: 'button', class: 'floor-btn reached', 'data-floor': String(item.floor), 'aria-pressed': String(item.floor === app.towerFloor), style: { '--floor': FLOOR_COLORS[item.floor - 1] }, on: { click: () => { app.towerFloor = item.floor; app.previewFloor = item.floor; render(); document.querySelector(`.tower-pick .floor-btn[data-floor="${item.floor}"]`)?.focus(); } } }, `${item.floor}층`))),
      h('div', { class: 'tower-detail' },
        h('p', { class: 'floor-kicker' }, h('span', { class: 'floor-num', text: `${floor.floor}층` }), floor.isPeak ? h('span', { class: 'peak-tag', text: '고점' }) : null, h('span', { class: 'floor-years', text: floor.years })),
        h('h4', { class: 'floor-title', text: floor.title }), gloss(floor.hints),
        h('dl', { class: 'floor-facts' },
          h('dt', { text: '할 수 있는 일' }), h('dd', { text: floor.authority }),
          h('dt', { text: '필요한 역량' }), h('dd', { text: floor.coreSkill }),
          h('dt', { text: '참고 급여' }), h('dd', { text: floor.payNote })),
        h('p', { class: 'floor-source', text: floor.paySourceNote }),
        floor.peakExtension ? h('p', { class: 'peak-ext', text: floor.peakExtension }) : null)),
  ];
}

function kitTab() {
  const entry = app.reality.get(app.jobId);
  if (!entry || entry.status === 'loading') return [h('p', { class: 'kit-status', role: 'status', text: '현장 자료를 불러오고 있어요.' }), uiGloss('kit')];
  if (entry.status !== 'ok') {
    const data = job(), state = app.session.state;
    return [
      h('p', { class: 'kit-status', role: 'status', text: '현장 자료를 지금 불러오지 못했어요. 아래는 오늘 체험에서 다룬 내용을 다시 모은 요약이에요.' }),
      h('section', { class: 'kit-block' }, h('h3', { text: '오늘 다룬 현장 실무' }), h('ul', {}, data.acts.map((item) => h('li', {}, h('b', { text: item.task.recordLabel }), h('p', { text: item.task.note || item.task.prompt }))))),
      h('section', { class: 'kit-block' }, h('h3', { text: '갈림길에서 쓸 수 있는 말' }), h('ul', {}, data.acts.map((item) => { const value = item.dilemma.options.find((option) => option.stance === 'value'); return h('li', {}, h('b', { text: item.dilemma.recordLabel }), h('p', { lang: langOf(value.sayExample), text: value.sayExample })); }))),
      h('p', { class: 'floor-source', text: `오늘 고른 갈림길 ${state.history.filter((row) => row.kind === 'dilemma').length}곳` }),
    ];
  }
  const r = entry.data;
  const block = (title, items, render, open = false) => h('details', { class: 'kit-block', open }, h('summary', {}, h('span', { text: title }), h('span', { class: 'count', text: `${items.length}` })), h('ul', {}, items.map(render)));
  const signalMax = Math.max(...r.marketSignals.map((row) => row.total || 1));
  return [
    h('p', { class: 'kit-lead', text: r.title }),
    uiGloss('kit'),
    h('section', { class: 'kit-signals' },
      h('h3', { text: `채용공고 ${signalMax}건에서 본 신호` }),
      h('ul', {}, r.marketSignals.map((row) => h('li', {},
        h('div', { class: 'signal-head' }, h('span', { text: row.label }), h('b', { text: `${row.pct}%` })),
        h('div', { class: 'meter' }, h('span', { style: { width: `${row.pct}%` } })),
        h('p', { text: row.meaning }))))),
    block('현직자가 말하는 스트레스', r.stresses, (row) => h('li', {}, h('b', { text: row.title }), h('p', { text: row.body }), h('p', { class: 'cope', text: row.cope })), true),
    block('신입이 자주 하는 실수', r.rookieMistakes, (row) => h('li', {}, h('b', { text: row.title }), h('p', { text: row.what }), h('p', { class: 'cope', text: row.prevent }))),
    block('꼭 알아 둘 현장 말', r.toolkitTerms, (row) => h('li', {}, h('b', { text: row.term }), h('p', { text: row.plain }))),
    block('상황별로 이렇게 말해요', r.survivalScripts, (row) => h('li', {}, h('b', { text: row.situation }), h('p', { class: 'avoid', text: `피할 말: ${row.avoid}` }), h('p', { class: 'cope', text: row.say }))),
    block('면접에서 자주 받는 질문', r.interviewQuestions, (row) => h('li', {}, h('b', { text: row.question }), h('p', { text: row.intent }), h('p', { class: 'cope', text: row.answerFrame }))),
    h('p', { class: 'floor-source', text: r.disclaimer }),
  ];
}

function recordTab() {
  const field = (key, label, limit, multiline) => {
    const input = h(multiline ? 'textarea' : 'input', { id: `self-${key}`, class: 'self-input', maxlength: String(limit), rows: multiline ? '2' : null, type: multiline ? null : 'text', autocomplete: key === 'name' ? 'name' : 'off' });
    input.value = app.self[key] || '';
    const warn = h('p', { class: 'self-warn', id: `self-${key}-warn`, role: 'status', 'aria-live': 'polite' });
    input.setAttribute('aria-describedby', `self-${key}-warn`);
    // 기록 한 장은 연락처와 평가처럼 읽히는 말을 지운 글로 만든다. 지운 것이 있으면 바로 알려 준다.
    const check = () => {
      const tidy = Array.from(String(input.value ?? '').replace(/\s+/g, ' ').trim()).slice(0, limit).join('');
      warn.textContent = tidy !== cleanSelfText(input.value, limit) ? '입력한 글 가운데 연락처나 기록에 넣지 않는 표현이 있어 미리보기에서 빠졌어요. 문장이 자연스럽게 이어지도록 다듬어 보세요.' : '';
      warn.hidden = !warn.textContent;
    };
    check();
    input.addEventListener('input', () => { app.self[key] = input.value; writeSelf(key); check(); renderPrintSheet(); const preview = $('#record-preview'); if (preview) fill(preview, ...recordSheet()); });
    // 알림 문단은 label 밖 형제로 둔다. label 안에 두면 규격에 어긋나고 화면 읽기 프로그램이 이름과 알림을 겹쳐 읽는다.
    return h('div', { class: 'self-field' }, h('label', { for: `self-${key}` }, label), input, warn);
  };
  return [
    h('p', { class: 'record-lead', text: '이 한 장에는 오늘 일어난 일과 내가 고른 말, 내가 직접 적은 글만 실려요. 이 기기에서 만들고, 어디에도 보내지 않아요.' }),
    h('p', { class: 'record-rule', text: '연락처나 평가처럼 읽힐 수 있는 표현은 기록 한 장에서 자동으로 빠져요.' }),
    uiGloss('record'),
    h('div', { class: 'self-form' },
      field('name', '이름', SELF_LIMITS.name, false),
      field('hard', '이 일에서 힘들 것 같은 점', SELF_LIMITS.hard, true),
      field('pledge', '나의 대비 다짐', SELF_LIMITS.pledge, true)),
    h('div', { class: 'record-preview', id: 'record-preview' }, recordSheet()),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'btn-primary', on: { click: () => { renderPrintSheet(); window.print(); } } }, '인쇄하거나 PDF로 저장'),
      h('button', { type: 'button', class: 'btn-ghost', on: { click: eraseDevice } }, '이 기기에서 지우기')),
  ];
}
function currentRecord() {
  // 체험한 날은 실제로 마친 날(없으면 시작한 날)로 고정한다. 다음 날 새로 고침해도 날짜가 바뀌지 않는다.
  const { finishedAt, startedAt } = app.session.state;
  return app.session.employerRecord({ ...app.self, date: new Date(finishedAt || startedAt || Date.now()) });
}
function recordSheet() {
  const record = currentRecord();
  return [
    h('header', { class: 'sheet-head' }, h('img', { src: '../../assets/logo-path-320.webp', alt: 'SYNK PATH', width: '160', height: '54' }), h('h2', { text: record.heading })),
    h('dl', { class: 'sheet-facts' },
      h('dt', { text: '일터' }), h('dd', { text: `${record.workplace} (${record.role})` }),
      h('dt', { text: '체험한 날' }), h('dd', { text: record.date }),
      h('dt', { text: '마친 막' }), h('dd', { text: record.acts }),
      h('dt', { text: '걸린 시간' }), h('dd', { text: record.duration })),
    h('section', {}, h('h3', { text: '직접 다룬 현장 실무' }), h('ul', {}, record.tasks.map((label) => h('li', { text: label })))),
    h('section', {}, h('h3', { text: '마주한 가치 갈림길과 고른 말' }), h('ul', {}, record.dilemmas.map((row) => h('li', {}, h('b', { text: row.situation }), h('p', { text: row.choice }))))),
    h('section', { class: 'sheet-self' }, h('h3', { text: record.selfWritten.label }),
      h('dl', {},
        h('dt', { text: '이름' }), h('dd', { text: record.selfWritten.name || '적지 않음' }),
        h('dt', { text: '이 일에서 힘들 것 같은 점' }), h('dd', { text: record.selfWritten.hard || '적지 않음' }),
        h('dt', { text: '나의 대비 다짐' }), h('dd', { text: record.selfWritten.pledge || '적지 않음' }))),
    h('footer', { class: 'sheet-notice' }, record.notice.map((line) => h('p', { text: line }))),
  ];
}
function renderPrintSheet() {
  const sheet = $('#print-sheet');
  if (!sheet) return;
  if (app.session.state.phase !== 'summary') { fill(sheet); return; }
  fill(sheet, ...recordSheet());
  sheet.dataset.lines = String(employerRecordLines(currentRecord()).length);
}
function eraseDevice() {
  store.clear();
  app.self = { ...EMPTY_SELF };
  app.session.reset();
  app.guideSeen = { task: false, dilemma: false };
  app.previewFloor = 1;
  store.write('job', app.jobId);
  store.write('lang', app.lang);
  const status = $('#sim-status'); status.hidden = false; status.textContent = '이 기기에 남은 체험 기록과 적은 글을 모두 지웠어요.';
  setTimeout(() => { status.hidden = true; }, 4000);
  render();
  // 처음부터 다시 해 보기와 같이 첫 카드로 초점을 옮기고, 좁은 화면에서는 패널 머리로 올린다.
  const panel = $('#panel');
  if (panel) {
    panel.scrollTop = 0;
    if (matchMedia('(max-width: 900px)').matches) panel.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  focusPhase();
}

// ---------- VR 보드 ----------
function boardModel() {
  const data = job(), state = app.session.state, actData = data.acts[state.actIndex];
  const metrics = data.metrics.map((metric) => ({ label: metric.label, value: state.metrics[metric.id], color: METRIC_COLORS[metric.colorKey] }));
  const next = (label) => [{ id: 'next', label, primary: true }];
  switch (state.phase) {
    case 'intro': return { title: data.valueProposition.headline, body: [`고객이 가져가는 것: ${data.valueProposition.customerGets}`, `내가 지킬 태도: ${data.valueProposition.myAttitude}`], buttons: [{ id: 'start', label: '가치 경영 시작하기', primary: true }] };
    case 'task': {
      // 표 머리줄까지 넣어야 칸의 뜻이 보인다. 풀이(note)도 함께 싣고, 단추는 화면과 같은 순서로 놓는다.
      const task = actData.task;
      const buttons = optionOrder(task.options.length, state.actIndex).map((index) => task.options[index]).filter((option) => !state.disabledTaskOptions.includes(option.id)).map((option) => ({ id: `task:${option.id}`, label: option.label }));
      return { title: task.prompt, metrics, body: [...task.rows.map((row) => row.join(' / ')), ...(task.note ? [task.note] : [])], buttons };
    }
    case 'task-result': return { title: state.last.option.correct ? '바르게 읽었어요' : '다시 볼 곳이 있어요', metrics, body: [state.last.option.feedback], buttons: [...(!state.last.option.correct && !state.taskRetried ? [{ id: 'retry', label: '다시 골라 보기' }] : []), ...next(state.recoveryPending ? '수습하러 가기' : '갈림길로 가기')] };
    case 'dilemma': return { title: actData.dilemma.quote, metrics, body: [`${actData.dilemma.speaker}: ${actData.dilemma.situation}`], buttons: optionOrder(3, state.actIndex).map((index) => ({ id: `dilemma:${actData.dilemma.options[index].id}`, label: actData.dilemma.options[index].label })) };
    case 'dilemma-result': return { title: state.last.option.consequenceTag, metrics, body: [state.last.option.feedback, `고객이 가져간 것: ${state.last.option.customerImpact}`], buttons: next(state.recoveryPending ? '수습하러 가기' : state.actIndex < 3 ? '다음 층으로 올라가기' : '오늘 결산 보기') };
    case 'recovery': return { title: data.recovery.title, metrics, body: [data.recovery.situations?.[state.recoveryMetric] || data.recovery.situation], buttons: data.recovery.options.map((option) => ({ id: `recovery:${option.id}`, label: option.label })) };
    case 'recovery-result': return { title: recoveryVerdict(recoveryLifted(data, state.last.option)), metrics, body: [state.last.option.feedback], buttons: next(recoveryNextLabel(state)) };
    case 'promote': { const floor = data.careerTower[state.floor]; return { title: `${floor.floor}층 ${floor.title}`, metrics, body: [`새로 열린 권한: ${floor.authority}`, `책상에 더해진 것: ${floor.deskUpgrade}`], buttons: next(`${floor.floor}막 시작하기`) }; }
    case 'summary': { const profile = app.session.mirror(); return { title: profile.title, metrics, body: [profile.summary, '결산 세 장은 헤드셋을 벗고 화면에서 볼 수 있어요.'], buttons: [{ id: 'restart', label: '처음부터 다시 해 보기' }, ...(otherJob() ? [{ id: 'other', label: `${otherJob().name}도 해 보기` }] : [])] }; }
    default: return null;
  }
}

addEventListener('resize', () => moveJelly());
boot();
