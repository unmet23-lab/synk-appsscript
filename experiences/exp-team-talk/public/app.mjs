// 팀 소통 체험 클라이언트 틀: 제목줄 · 사이드바 · 주 무대 · 오른쪽 칸 · 상태줄, 실시간 연결, Ctrl+K 명령창.

import { h, createMrStage } from './mr-stage.mjs';
import { createVrStage } from './vr-stage.mjs';

const $ = (sel) => document.querySelector(sel);
const VIEWS = ['mr', 'vr', 'host', 'survey'];
const VIEW_NAMES = { mr: '구역 1 MR 보드', vr: '구역 2 VR 면담', host: '진행자 제어판', survey: '익명 질문지' };
const ANON_NOTICE = '동의하신 분만 참여하며 이름과 연락처를 받지 않습니다. 중복 응답을 뺀 유효 응답이 5명 이상이면서 참가자의 30% 이상일 때만 비율을 집계합니다.';
const HOST_NOTICE = '이 프로그램은 팀 소통 연습 과정이며, 심리 상담이나 의학적 치료, 개인 평가에 쓰지 않습니다.';
const ZONE_SHORT = { 1: '구역 1 MR', 2: '구역 2 VR', 3: '구역 3 말하기' };

const app = {
  view: 'mr',
  state: null,
  stateAt: 0,
  schedule: null,
  questions: null,
  surveyKind: 'immediate',
  surveyDraft: { immediate: {}, day7: {} },
  surveyDone: null,
  surveyBusy: false,
  // 같은 응답을 다시 보낼 때(네트워크 재시도, 두 번 누름) 같은 번호를 써서 서버가 한 번만 세게 한다.
  surveyPendingId: { immediate: null, day7: null },
  // 진행자가 다른 화면에 있을 때 들어온 「심했다」 알림 수. 진행자 제어판을 열면 알리고 비운다.
  unreadSevereAlerts: 0,
};

/** 개인 정보와 무관한 무작위 1회용 번호(UUID v4). */
function randomId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const x = [...b].map((n) => n.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

// ── 서버 호출 ──
async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(new Error('서버에 닿지 않습니다. 같은 와이파이와 서버 실행 상태를 확인해 주세요.'), { status: 0 });
  }
  let data = {};
  try { data = await res.json(); } catch { /* 본문 없음 */ }
  if (!res.ok || data.ok === false) {
    throw Object.assign(new Error(data.message || `요청을 처리하지 못했습니다 (${res.status})`), { status: res.status, code: data.error });
  }
  return data;
}

// ── 알림 ──
let toastTimer = null;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 4200);
}

// 「심했다」 미확인 알림 배지. 숫자만 보이고 응답 내용이나 시각은 드러내지 않는다.
const SEVERE_ALERT_TEXT = '질문지에 「심했다」 응답이 들어왔습니다. 참가자 상태를 바로 살펴 주세요.';
function renderAlertBadges() {
  const n = app.unreadSevereAlerts;
  const targets = [$('#tab-host'), document.querySelector('.role-btn[data-go="host"]')].filter(Boolean);
  for (const el of targets) {
    let badge = el.querySelector('.alert-dot');
    if (n > 0) {
      if (!badge) {
        badge = h('span', { class: 'alert-dot', 'aria-hidden': 'true' });
        el.insertBefore(badge, el.querySelector('kbd')); // 사이드바는 단축키 표시 앞에 둔다
      }
      badge.textContent = n > 9 ? '9+' : String(n);
      el.dataset.alert = 'true';
      el.setAttribute('aria-label', `진행자 제어판, 확인하지 않은 불편 알림 ${n}건`);
    } else {
      badge?.remove();
      delete el.dataset.alert;
      el.removeAttribute('aria-label');
    }
  }
}

function onSevereAlert() {
  if (app.view === 'host') {
    toast(SEVERE_ALERT_TEXT);
    return;
  }
  app.unreadSevereAlerts += 1;
  renderAlertBadges();
}

function flushSevereAlerts() {
  if (app.unreadSevereAlerts <= 0) return;
  const n = app.unreadSevereAlerts;
  app.unreadSevereAlerts = 0;
  renderAlertBadges();
  toast(n > 1 ? `질문지에 「심했다」 응답이 ${n}건 들어왔습니다. 참가자 상태를 바로 살펴 주세요.` : SEVERE_ALERT_TEXT);
}

// ── 배경음 ──
// wanted는 사용자가 켜 둔 상태, holds는 잠시 멈춰야 하는 까닭(즉시 중단, VR 녹음·재생)이다.
// 까닭이 모두 풀리면 켜 둔 사람에게만 이어서 들려준다.
const BGM_VOLUME = 0.22;
const bgm = { wanted: false, holds: new Set(), attempt: 0 };

function setBgmWanted(wanted) {
  bgm.wanted = wanted;
  const btn = $('#bgm-btn');
  btn.textContent = wanted ? '배경음 끄기' : '배경음 켜기';
  btn.setAttribute('aria-label', wanted ? '배경음 켜짐, 눌러서 끄기' : '배경음 꺼짐, 눌러서 켜기');
  btn.dataset.on = String(wanted);
  syncBgm();
}

/** 켜 둔 배경음을 틀지 못했을 때 끄고 한 번만 알린다(재생 거부와 error가 잇달아 와도 한 번). */
function failBgm() {
  if (!bgm.wanted) return;
  setBgmWanted(false);
  toast('배경음을 재생하지 못했습니다.');
}

/** 키보드 미디어 키나 OS 컨트롤로 멈추면 버튼도 끈다. 우리가 멈췄거나 이미 다시 튼 뒤 늦게 온 pause는 넘긴다. */
function onBgmPause() {
  if (!bgm.wanted || bgm.holds.size > 0 || !$('#bgm-audio').paused) return;
  setBgmWanted(false);
}

/** 바깥에서 다시 틀면 버튼도 켠다. 즉시 중단이나 녹음·재생 중이면 곧바로 다시 멈춘다. 이미 멈춘 뒤 늦게 온 play는 넘긴다. */
function onBgmPlay() {
  const audio = $('#bgm-audio');
  if (audio.paused) return;
  if (bgm.holds.size > 0) audio.pause();
  else if (!bgm.wanted) setBgmWanted(true);
}

function syncBgm() {
  const audio = $('#bgm-audio');
  if (!bgm.wanted || bgm.holds.size > 0) {
    bgm.attempt += 1; // 시작을 기다리던 재생이 있으면 그 실패는 무시한다
    audio.pause();
    return;
  }
  if (!audio.paused) return;
  bgm.attempt += 1;
  const attempt = bgm.attempt;
  if (audio.error) audio.load(); // 앞서 실패했으면 파일부터 다시 불러온다
  audio.volume = BGM_VOLUME;
  audio.play().catch(() => { if (attempt === bgm.attempt) failBgm(); });
}

function holdBgm(reason, on) {
  if (bgm.holds.has(reason) === on) return; // 상태 방송이 되풀이돼도 바뀐 것이 없으면 건드리지 않는다
  if (on) bgm.holds.add(reason);
  else bgm.holds.delete(reason);
  syncBgm();
}

const toggleBgm = () => setBgmWanted(!bgm.wanted);

// ── 무대 ──
const mr = createMrStage({
  root: $('#view-mr'), api, toast,
  onChange: () => app.view === 'mr' && renderInspector(),
  onRole: (role) => go(`mr:${role}`),
});
const vr = createVrStage({
  root: $('#view-vr'), api, toast,
  onChange: () => app.view === 'vr' && renderInspector(),
  onVoice: (active) => holdBgm('voice', active), // 녹음하거나 녹음을 들을 때 배경음이 섞이지 않게 한다
});

// ── 화면 전환 ──
function go(target) {
  const [view, role] = target.split(':');
  if (!VIEWS.includes(view)) return;
  app.view = view;
  for (const v of VIEWS) {
    $(`#view-${v}`).hidden = v !== view;
    $(`#tab-${v}`).setAttribute('aria-selected', String(v === view));
  }
  if (view === 'mr' && role) mr.setRole(role);
  vr.setActive(view === 'vr');
  if (history.replaceState) history.replaceState(null, '', `#${view}${view === 'mr' ? `:${role || mr.role}` : ''}`);
  if (view === 'host') {
    renderHost();
    flushSevereAlerts();
  }
  if (view === 'survey') renderSurvey();
  updateRoleButtons();
  renderInspector();
  $('#main').scrollTop = 0;
  const workspace = $('.workspace');
  if (workspace) workspace.scrollTop = 0; // 390px 휴대폰에서는 작업 영역 전체가 스크롤된다
  window.scrollTo?.(0, 0);
}

function updateRoleButtons() {
  for (const btn of document.querySelectorAll('.role-btn')) {
    const [view, role] = btn.dataset.go.split(':');
    const on = view === app.view && (!role || role === mr.role);
    btn.setAttribute('aria-pressed', String(on));
  }
}

// ── 시간 ──
function fmt(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function sessionNow() {
  const s = app.state?.session;
  if (!s) return null;
  const drift = s.running ? Date.now() - app.stateAt : 0;
  const elapsed = Math.min(s.block.minutes * 60000, s.elapsedMs + drift);
  return { ...s, elapsedMs: elapsed, remainingMs: s.block.minutes * 60000 - elapsed };
}

function renderClock() {
  const s = sessionNow();
  if (!s) return;
  $('#side-block').textContent = s.block.title;
  $('#side-range').textContent = `${s.block.start}~${s.block.end} · ${s.block.minutes}분`;
  $('#side-clock').textContent = fmt(s.remainingMs);
  $('#side-clock-state').textContent = app.state.stopped ? '즉시 중단됨' : s.running ? '진행 중' : s.elapsedMs > 0 ? '일시정지' : '시작 전';
  $('#side-meter').style.width = `${(s.elapsedMs / (s.block.minutes * 60000)) * 100}%`;
}

function renderSidebar() {
  const st = app.state;
  if (!st) return;
  renderClock();
  const block = st.session.block;
  const groups = st.roster.groupSizes;
  $('#side-groups').replaceChildren(...['A', 'B', 'C'].map((g) => h('div', { class: 'group-row' },
    h('b', {}, g), h('span', {}, `${groups[g]}명`),
    h('em', {}, block.assignments ? ZONE_SHORT[block.assignments[g]] : block.key === 'break' ? '휴식' : '전체'))));
  $('#side-kit').textContent = `${st.roster.headcount}명 · 운영 헤드셋 ${st.roster.activeHeadsets}대(구역마다 ${st.roster.perZoneHeadsets}대) · 대여 ${st.roster.rentalHeadsets}대 · 보조 ${st.roster.assistants}명`;
}

// ── 오른쪽 칸 ──
function kv(label, value, cls) {
  return h('div', { class: `kv${cls ? ` ${cls}` : ''}` }, h('span', {}, label), h('b', {}, value));
}

function surveyBlock(summary) {
  const sec = h('section', { class: 'info-sec' }, h('h2', {}, summary.title),
    kv('받은 응답', `${summary.totalReceived}건`),
    kv('중복 응답 제외', `${summary.duplicateExcluded}건`),
    kv('유효 응답', `${summary.validCount}명 / 참가 ${summary.headcount}명`));
  if (!summary.meetsMinimum) {
    sec.append(h('p', { class: 'notice warn' }, summary.notice));
    return sec;
  }
  const labels = {};
  for (const q of app.questions?.[summary.kind]?.questions ?? []) labels[q.key] = { text: q.text, options: Object.fromEntries(q.options.map(([v, l]) => [String(v), l])) };
  for (const [key, pct] of Object.entries(summary.percentages)) {
    sec.append(h('p', { class: 'side-q' }, labels[key]?.text ?? key));
    sec.append(h('div', { class: 'bars' }, Object.entries(pct).map(([opt, value]) => {
      const fill = h('u');
      fill.style.width = `${value}%`;
      return h('div', {}, h('span', {}, labels[key]?.options[opt] ?? opt), h('b', {}, `${value}%`), h('i', {}, fill));
    })));
  }
  return sec;
}

function renderInspector() {
  const box = $('#inspector');
  const st = app.state;
  const parts = [];
  if (app.view === 'mr') {
    const s = mr.summary();
    parts.push(h('section', { class: 'info-sec' }, h('h2', {}, '지금 보드 상태'),
      kv('보는 화면', s?.role === 'guide' ? '안내자 지침서' : '착용자 보드'),
      kv('진행 단계', s ? `${s.stage}단계` : '-'),
      kv('오답', s ? `${s.errors} / 3` : '-', s?.locked ? 'alert' : null),
      kv('3단계 시계', s ? ({ idle: '시작 전', running: '30초 진행', extension: '비상 연장', completed: '완료', incomplete: '미완료' })[s.phase] : '-')));
    parts.push(h('section', { class: 'info-sec' }, h('h2', {}, '2인 1조 진행 순서'),
      h('p', {}, '15분 진행 뒤 5분 동안 위생 정리와 교대를 하고, 역할을 바꿔 15분 더 진행합니다.'),
      h('p', {}, '착용자와 안내자는 서로의 화면을 보지 않습니다. 오답이 3회 쌓이면 보드가 잠기고 진행자만 풀 수 있습니다.')));
  } else if (app.view === 'vr') {
    const s = vr.summary();
    const order = ['consent', 'speak', 'listen', 'retry', 'done'];
    const at = order.indexOf(s.step);
    const names = ['녹음 동의 확인', '내 자리에서 말하기', '상대 자리에서 듣고 느낌 고르기', '내 자리로 돌아와 다시 말하기', '교대 전 녹음 삭제'];
    parts.push(h('section', { class: 'info-sec' }, h('h2', {}, '면담 순서'),
      h('ol', { class: 'flow' }, names.map((n, i) => h('li', { dataset: { state: i < at ? 'done' : i === at ? 'now' : 'later' } }, n)))));
    parts.push(h('section', { class: 'info-sec' }, h('h2', {}, '내 목소리 보호'),
      kv('이 기기 안 임시 녹음', s.hasRecording ? '있음' : '없음'),
      kv('서버로 보내는 것', '삭제 완료 표시만'),
      kv('교대 전 삭제 확인', `${st?.observation.vrPurgeCheckedCount ?? 0}회`)));
  } else if (app.view === 'host') {
    const s = sessionNow();
    parts.push(h('section', { class: 'info-sec' }, h('h2', {}, '이 구간 진행자 말'),
      h('p', {}, s ? s.block.guide : '')));
    if (s?.block.assignments) {
      parts.push(h('section', { class: 'info-sec' }, h('h2', {}, '구역 3 진행안'),
        h('p', {}, `${Object.entries(s.block.assignments).find(([, z]) => z === 3)?.[0]}조 · ${s.block.zone3Label}`)));
    }
    parts.push(h('section', { class: 'info-sec' }, h('h2', {}, '안전'),
      kv('즉시 중단', `${st?.observation.safetyStopCount ?? 0}건`, st?.observation.safetyStopCount ? 'alert' : null),
      kv('질문지 불편 심함 알림', `${st?.observation.severeDiscomfortReports ?? 0}건`, st?.observation.severeDiscomfortReports ? 'alert' : null)));
  } else if (st) {
    parts.push(surveyBlock(st.surveys.immediate), surveyBlock(st.surveys.day7));
  }
  box.replaceChildren(...parts);
}

// ── 오프라인 QR 입장: 이 서버의 QR 생성기(/shared-qr/)로 역할 주소를 그려 헤드셋과 휴대폰이 스캔 한 번으로 들어온다 ──
const QR_ENTRIES = [
  { id: 'wearer', label: '착용자 보드', hash: '#mr:wearer' },
  { id: 'guide', label: '안내자 지침서', hash: '#mr:guide' },
  { id: 'vr', label: 'VR 면담', hash: '#vr' },
  { id: 'survey', label: '익명 질문지', hash: '#survey' },
];
let qrLib = null;
let qrClose = null;
async function openQr(entry) {
  const url = `${location.origin}/${entry.hash}`;
  let mod;
  try { mod = await (qrLib ||= import('/shared-qr/qr-svg.mjs')); }
  catch { qrLib = null; toast('QR 코드를 만들지 못했습니다. 주소를 직접 열어 주세요.'); return; }
  qrClose?.();
  closePalette(false);
  const returnTo = document.activeElement;
  const big = h('div', { class: 'qr-big' });
  big.innerHTML = mod.renderQrSvg(url, { label: entry.label });
  const loopback = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(location.hostname);
  const close = h('button', { class: 'btn', type: 'button', id: 'qr-close' }, '닫기 ', h('kbd', {}, 'Esc'));
  // 모달이 열린 동안 뒤 화면(#app)은 inert라 아래 알림이 읽히지 않으니, 복사 결과는 모달 안 알림 줄에 적는다
  const status = h('p', { class: 'qr-status', id: 'qr-status', role: 'status', 'aria-live': 'polite' });
  const copy = h('button', { class: 'btn primary', type: 'button', id: 'qr-copy', onclick: async () => {
    try { await navigator.clipboard.writeText(url); status.textContent = '주소를 복사했습니다.'; status.dataset.tone = 'info'; }
    catch { status.textContent = '이 기기에서는 자동 복사가 막혀 있습니다. 주소를 길게 눌러 복사해 주세요.'; status.dataset.tone = 'error'; }
  } }, '주소 복사');
  const sheet = h('div', { class: 'qr-modal', id: 'qr-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'qr-title' },
    h('div', { class: 'qr-sheet' },
      h('div', { class: 'qr-head' }, h('h2', { id: 'qr-title' }, `${entry.label} QR 코드`), close),
      big,
      h('p', { class: 'qr-url' }, url),
      loopback ? h('p', { class: 'qr-warn' }, '이 화면이 이 PC 안 주소(localhost)로 열려 있어 다른 기기가 찍어도 들어오지 못합니다. 현장 런처 대시보드의 공유기 주소로 진행자 화면을 다시 열어 주세요.') : null,
      h('div', { class: 'btn-row' }, copy),
      status));
  // 열려 있는 동안 화면 전환 숫자키와 Ctrl+K가 뒤 화면에 닿지 않게 문서 단계에서 먼저 받는다
  const onKeyCapture = (event) => {
    if (event.key === 'Escape') { event.preventDefault(); qrClose?.(); }
    event.stopPropagation();
  };
  qrClose = () => {
    document.removeEventListener('keydown', onKeyCapture, true);
    sheet.remove();
    $('#app').inert = haltOpen();
    qrClose = null;
    if (returnTo && document.contains(returnTo)) returnTo.focus?.();
  };
  close.addEventListener('click', () => qrClose?.());
  document.addEventListener('keydown', onKeyCapture, true);
  document.body.append(sheet);
  $('#app').inert = true;
  close.focus();
}

// ── 진행자 제어판 ──
let hostBuilt = false;
function renderHost() {
  const root = $('#view-host');
  const st = app.state;
  if (!st || !app.schedule) return;
  if (!hostBuilt) {
    hostBuilt = true;
    const input = h('input', { class: 'field', type: 'number', min: '12', max: '30', step: '1', id: 'headcount', value: String(st.roster.headcount) });
    const hygiene = h('input', { class: 'field', type: 'number', min: '0', max: '60', step: '0.5', id: 'hygiene', placeholder: '예: 5' });
    const prep = h('input', { class: 'field', type: 'number', min: '0', max: '200', step: '0.5', id: 'prep', placeholder: '예: 9.5' });
    root.replaceChildren(
      h('div', { class: 'view-head' }, h('div', {}, h('h1', {}, '진행자 제어판'))),
      h('div', { class: 'host-grid' },
        h('div', { class: 'panel' },
          h('h2', {}, '조 편성'),
          h('div', { class: 'row-form' },
            h('label', { for: 'headcount' }, '참가 인원 (12~30명)', input),
            h('button', { class: 'btn primary', type: 'button', onclick: () => applyRoster(input) }, '조 편성 적용')),
          h('div', { class: 'plan', id: 'host-plan' }),
          h('h2', { class: 'gap-top' }, '180분 시간표'),
          h('div', { class: 'sched', id: 'host-sched' }),
          h('div', { class: 'btn-row' },
            h('button', { class: 'btn primary', type: 'button', onclick: () => sessionAct('/api/session/start') }, '구간 시작'),
            h('button', { class: 'btn', type: 'button', onclick: () => sessionAct('/api/session/pause') }, '일시정지'),
            h('button', { class: 'btn', type: 'button', onclick: () => sessionAct('/api/session/reset') }, '구간 초기화'))),
        h('div', { class: 'panel' },
          h('h2', {}, '현장 관찰지 (개인 이름과 자유 발화 미기재)'),
          h('div', { class: 'obs', id: 'host-obs' }),
          h('div', { class: 'row-form' },
            h('label', { for: 'hygiene' }, '위생 교대에 걸린 시간(분)', hygiene),
            h('button', { class: 'btn', type: 'button', onclick: () => logObs({ hygieneSwapMinutes: Number(hygiene.value) }, hygiene) }, '기록')),
          h('div', { class: 'row-form' },
            h('label', { for: 'prep' }, '준비와 수습 총 투입 인시', prep),
            h('button', { class: 'btn', type: 'button', onclick: () => logObs({ prepPersonHours: Number(prep.value) }, prep) }, '기록')),
          h('div', { class: 'btn-row' },
            h('button', { class: 'btn', type: 'button', onclick: resetMrBoard }, 'MR 보드 리셋')))),
      h('div', { class: 'panel qr-panel', id: 'host-qr' },
        h('h2', {}, 'QR 코드 입장 (헤드셋과 휴대폰)'),
        h('p', { class: 'qr-note' }, '단추를 누르면 큰 QR 코드가 뜹니다. 태블릿 화면을 헤드셋이나 휴대폰 카메라 앞에 대면 주소를 치지 않고 바로 들어옵니다.'),
        h('div', { class: 'btn-row' }, ...QR_ENTRIES.map((entry) => h('button', {
          class: 'btn', type: 'button', id: `qr-${entry.id}`, 'aria-label': `${entry.label} QR 코드 보기`, onclick: () => openQr(entry),
        }, `${entry.label} QR`)))),
      h('p', { class: 'disclaimer' }, HOST_NOTICE),
    );
  }
  const plan = st.roster;
  $('#host-plan').replaceChildren(
    h('div', {}, h('b', {}, plan.groups.join(' · ')), '세 조 편성'),
    h('div', {}, h('b', {}, `${plan.activeHeadsets}대`), `운영 헤드셋 (구역마다 ${plan.perZoneHeadsets}대)`),
    h('div', {}, h('b', {}, `${plan.rentalHeadsets}대`), `대여 (예비 ${plan.spareHeadsets}대) · 보조 ${plan.assistants}명`));
  $('#host-sched').replaceChildren(...app.schedule.blocks.map((b) => h('button', {
    type: 'button', 'aria-current': String(b.index === st.session.blockIndex), onclick: () => sessionAct('/api/session/block', { index: b.index }),
  },
  h('span', {}, `${b.start}~${b.end}`),
  h('span', {}, b.title, b.assignments ? h('small', {}, `A ${ZONE_SHORT[b.assignments.A]} · B ${ZONE_SHORT[b.assignments.B]} · C ${ZONE_SHORT[b.assignments.C]}`) : null),
  h('span', {}, `${b.minutes}분`))));
  const o = st.observation;
  const rows = [
    ['용어 합의까지 평균', o.mrTermAgreementAvgMinutes === null ? '기록 없음' : `${o.mrTermAgreementAvgMinutes}분`],
    ['3단계 30초 안 합의', `${o.mrStage3Within30s}조`],
    ['3단계 비상 연장 안 합의', `${o.mrStage3WithinExtension}조`],
    ['3단계 미완료', `${o.mrStage3Incomplete}조`],
    ['비상 연장 사용', `${o.mrExtensionUsedCount}회`],
    ['오답 잠금', `${o.mrLockCount}회`],
    ['VR 교대 전 녹음 삭제 확인', `${o.vrPurgeCheckedCount}회`],
    ['VR 다시 말하기 완료', `${o.vrRetryCompletedCount}회`],
    ['멀미·불편으로 즉시 중단', `${o.safetyStopCount}건`, o.safetyStopCount > 0],
    ['위생 교대 5분 이내', `${o.hygieneWithin5Count} / ${o.hygieneSwapMinutes.length}회`],
    ['준비와 수습 인시', o.prepPersonHours === null ? '기록 없음' : `${o.prepPersonHours}시간`],
  ];
  $('#host-obs').replaceChildren(...rows.map(([label, value, alert]) => h('div', { class: `obs-row${alert ? ' alert' : ''}` }, h('span', {}, label), h('b', {}, value))));
}

async function applyRoster(input) {
  const headcount = Number(input.value);
  try {
    await api('/api/session/roster', { method: 'POST', body: { headcount } });
    toast(`${headcount}명 조 편성을 적용했습니다.`);
  } catch (error) {
    toast(error.message);
  }
}
async function sessionAct(path, body = {}) {
  try {
    await api(path, { method: 'POST', body });
  } catch (error) {
    toast(error.message);
  }
}
async function logObs(body, input) {
  const value = Object.values(body)[0];
  if (!Number.isFinite(value) || input.value === '') { toast('숫자를 입력해 주세요.'); return; }
  try {
    await api('/api/observation/log', { method: 'POST', body });
    input.value = '';
    toast('관찰지에 기록했습니다.');
  } catch (error) {
    toast(error.message);
  }
}
async function resetMrBoard() {
  try {
    await api('/api/mr/reset', { method: 'POST', body: {} });
    toast('MR 보드를 처음 상태로 되돌렸습니다.');
  } catch (error) {
    toast(error.message);
  }
}

// ── 익명 질문지 ──
function renderSurvey() {
  const root = $('#view-survey');
  if (!app.questions) return;
  const kind = app.surveyKind;
  const spec = app.questions[kind];
  const draft = app.surveyDraft[kind];
  const form = h('form', { class: 'survey-form', novalidate: true });
  spec.questions.forEach((q, i) => {
    form.append(h('div', { class: 'q' }, h('fieldset', {},
      h('legend', {}, h('span', {}, `${i + 1}`), q.text),
      h('div', { class: 'opts' }, q.options.map(([value, label]) => h('label', { class: 'opt' },
        h('input', {
          type: 'radio', name: q.key, value: String(value), checked: draft[q.key] === value,
          onchange: () => { draft[q.key] = value; app.surveyDone = null; app.surveyPendingId[kind] = null; },
        }),
        h('span', {}, label)))))));
  });
  form.append(h('div', { class: 'btn-row' }, h('button', { class: 'btn primary', type: 'submit', disabled: app.surveyBusy }, '익명 응답 보내기')));
  if (app.surveyDone === kind) form.append(h('p', { class: 'notice', role: 'status' }, '익명 응답을 받았습니다. 참여해 주셔서 고맙습니다.'));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (app.surveyBusy) return; // 두 번 누름 차단
    const missing = spec.questions.filter((q) => draft[q.key] === undefined);
    if (missing.length) { toast('세 문항 모두 골라 주세요.'); return; }
    app.surveyPendingId[kind] ??= randomId();
    app.surveyBusy = true;
    renderSurvey();
    const done = () => {
      app.surveyDraft[kind] = {};
      app.surveyPendingId[kind] = null;
      app.surveyDone = kind;
    };
    try {
      await api(`/api/survey/${kind}`, { method: 'POST', body: { ...draft, submissionId: app.surveyPendingId[kind] } });
      done();
    } catch (error) {
      if (error.code === 'duplicate_submission') done(); // 앞서 보낸 같은 응답이 이미 들어갔다
      else toast(error.message);
    } finally {
      app.surveyBusy = false;
      renderSurvey();
    }
  });
  root.replaceChildren(
    h('div', { class: 'view-head' },
      h('div', {}, h('h1', {}, '익명 질문지')),
      h('div', { class: 'seg', role: 'group', 'aria-label': '질문지 고르기' },
        h('button', { type: 'button', 'aria-pressed': String(kind === 'immediate'), onclick: () => { app.surveyKind = 'immediate'; app.surveyDone = null; renderSurvey(); } }, '체험 직후 질문지'),
        h('button', { type: 'button', 'aria-pressed': String(kind === 'day7'), onclick: () => { app.surveyKind = 'day7'; app.surveyDone = null; renderSurvey(); } }, '7일 뒤 적용 질문지'))),
    h('p', { class: 'notice' }, ANON_NOTICE),
    form,
  );
}

// ── 비상 정지 ──
function haltOpen() {
  return !$('#halt').hidden;
}

function setHaltError(message) {
  const el = $('#halt-error');
  el.textContent = message ?? '';
  el.hidden = !message;
}

function showHalt(stopped) {
  holdBgm('stopped', stopped === true);
  const halt = $('#halt');
  if (stopped && halt.hidden) {
    halt.hidden = false;
    closePalette(false);
    qrClose?.(); // 크게 띄운 QR 코드도 닫아 멈춤 화면만 남긴다
    // 멈춘 동안 뒤 화면은 누르거나 초점을 옮길 수 없게 한다.
    $('#app').inert = true;
    $('#app').setAttribute('aria-hidden', 'true');
    mr.halt();
    vr.halt();
    $('#resume-btn').focus();
  } else if (!stopped && !halt.hidden) {
    halt.hidden = true;
    setHaltError(null);
    $('#app').inert = false;
    $('#app').removeAttribute('aria-hidden');
    mr.refresh();
  }
}

async function emergencyStop() {
  showHalt(true); // 서버 응답을 기다리지 않고 이 화면부터 바로 멈춘다
  setHaltError(null);
  try {
    await api('/api/session/emergency-stop', { method: 'POST', body: {} });
  } catch (error) {
    setHaltError(`다른 기기에는 아직 멈춤이 전해지지 않았을 수 있습니다. 진행자에게 바로 알려 주세요. (${error.message})`);
    toast(error.message);
  }
}
async function resume() {
  setHaltError(null);
  try {
    await api('/api/session/resume', { method: 'POST', body: {} });
    showHalt(false);
  } catch (error) {
    setHaltError(`체험을 다시 열지 못했습니다. (${error.message})`);
  }
}

// ── 실시간 연결 ──
function setConn(state, text) {
  $('#conn').dataset.state = state;
  $('#conn-text').textContent = text;
}

function applyState(state) {
  const prevMr = JSON.stringify(app.state?.mr ? { ...app.state.mr, stage3: { ...app.state.mr.stage3, elapsedMs: 0, remainingMs: 0 } } : null);
  app.state = state;
  app.stateAt = Date.now();
  renderSidebar();
  if (app.view === 'host') renderHost();
  renderInspector();
  showHalt(state.stopped);
  const nextMr = JSON.stringify({ ...state.mr, stage3: { ...state.mr.stage3, elapsedMs: 0, remainingMs: 0 } });
  if (prevMr !== nextMr) mr.refresh();
}

function connect() {
  if (typeof EventSource === 'undefined') {
    setConn('error', '실시간 연결을 쓸 수 없어 5초마다 새로 고칩니다');
    setInterval(() => api('/api/state').then(applyState).catch(() => {}), 5000);
    return;
  }
  const source = new EventSource('/api/events');
  source.onopen = () => setConn('open', '실시간 연결됨');
  source.onerror = () => setConn('error', '연결이 끊겨 다시 잇는 중');
  source.addEventListener('state', (e) => { try { applyState(JSON.parse(e.data)); } catch { /* 깨진 조각은 건너뛴다 */ } });
  source.addEventListener('emergency', () => showHalt(true));
  source.addEventListener('resume', () => showHalt(false));
  // 참가자가 응답한 순간이 옆 사람 화면에 드러나지 않게, 알림 문구는 진행자 제어판에서만 띄운다.
  // 진행자 관찰지 숫자는 state 이벤트로 어느 화면에서든 그대로 갱신된다.
  // 다른 화면에 있으면 진행자 제어판 탭과 사이드바 항목에 숫자 배지만 쌓고, 제어판을 여는 순간 알린다.
  source.addEventListener('alert', onSevereAlert);
}

// ── 명령창(Ctrl+K) ──
const commands = [
  { label: '구역 1 착용자 보드 열기', hint: '1', run: () => go('mr:wearer') },
  { label: '구역 1 안내자 지침서 열기', hint: '2', run: () => go('mr:guide') },
  { label: '구역 2 VR 면담 열기', hint: '3', run: () => go('vr') },
  { label: '진행자 제어판 열기', hint: '4', run: () => go('host') },
  { label: '익명 질문지 열기', hint: '5', run: () => go('survey') },
  { label: '구간 시작', run: () => sessionAct('/api/session/start') },
  { label: '일시정지', run: () => sessionAct('/api/session/pause') },
  { label: '구간 초기화', run: () => sessionAct('/api/session/reset') },
  { label: 'MR 보드 리셋', run: resetMrBoard },
  { label: '교대 완료 및 녹음 즉시 삭제', run: () => vr.purge() },
  { label: '배경음 켜고 끄기', run: toggleBgm },
  { label: '즉시 중단', hint: '', run: emergencyStop },
];
let paletteIndex = 0;
let paletteItems = commands;
let paletteReturnFocus = null;

function renderPalette() {
  const input = $('#palette-input');
  const q = input.value.trim();
  paletteItems = commands.filter((c) => !q || c.label.includes(q));
  paletteIndex = Math.min(paletteIndex, Math.max(0, paletteItems.length - 1));
  $('#palette-list').replaceChildren(...paletteItems.map((c, i) => h('li', {
    id: `palette-opt-${i}`, role: 'option', 'aria-selected': String(i === paletteIndex),
    onclick: () => runCommand(i),
  }, h('span', {}, c.label), c.hint ? h('small', {}, c.hint) : null)));
  if (paletteItems.length) {
    input.setAttribute('aria-activedescendant', `palette-opt-${paletteIndex}`);
    document.getElementById(`palette-opt-${paletteIndex}`)?.scrollIntoView({ block: 'nearest' });
  } else {
    input.removeAttribute('aria-activedescendant');
  }
}
function openPalette() {
  if (haltOpen()) return;
  paletteReturnFocus = document.activeElement;
  $('#palette').hidden = false;
  $('#palette-input').setAttribute('aria-expanded', 'true');
  $('#palette-input').value = '';
  paletteIndex = 0;
  renderPalette();
  $('#palette-input').focus();
}
function closePalette(restoreFocus = true) {
  if ($('#palette').hidden) return;
  $('#palette').hidden = true;
  $('#palette-input').setAttribute('aria-expanded', 'false');
  const back = paletteReturnFocus;
  paletteReturnFocus = null;
  if (restoreFocus && back && document.contains(back) && typeof back.focus === 'function') back.focus();
}
function runCommand(i) {
  const cmd = paletteItems[i];
  closePalette();
  cmd?.run();
}

function onKey(event) {
  if (event.isComposing || event.keyCode === 229) return; // 한글 조합 중에는 단축키를 막는다
  if (haltOpen()) {
    // 멈춘 동안에는 화면 전환(1~5)과 바로 가기(Ctrl+K)를 모두 막는다. 탭·엔터로 「체험 다시 열기」만 누를 수 있다.
    const shortcut = (event.ctrlKey || event.metaKey) || /^[1-5]$/.test(event.key);
    if (shortcut) { event.preventDefault(); event.stopPropagation(); }
    return;
  }
  const paletteOpen = !$('#palette').hidden;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    if (paletteOpen) closePalette(); else openPalette();
    return;
  }
  if (paletteOpen) {
    if (event.key === 'Escape') { event.preventDefault(); closePalette(); }
    else if (event.key === 'ArrowDown') { event.preventDefault(); paletteIndex = Math.min(paletteItems.length - 1, paletteIndex + 1); renderPalette(); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); paletteIndex = Math.max(0, paletteIndex - 1); renderPalette(); }
    else if (event.key === 'Enter') { event.preventDefault(); runCommand(paletteIndex); }
    return;
  }
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) || event.target.isContentEditable;
  if (typing || event.ctrlKey || event.metaKey || event.altKey) return;
  const map = { 1: 'mr:wearer', 2: 'mr:guide', 3: 'vr', 4: 'host', 5: 'survey' };
  if (map[event.key]) go(map[event.key]);
}

// ── 시작 ──
async function boot() {
  for (const tab of document.querySelectorAll('.tab')) tab.addEventListener('click', () => go(tab.dataset.view));
  for (const btn of document.querySelectorAll('.role-btn')) btn.addEventListener('click', () => go(btn.dataset.go));
  $('#stop-btn').addEventListener('click', emergencyStop);
  $('#resume-btn').addEventListener('click', resume);
  $('#bgm-btn').addEventListener('click', toggleBgm);
  $('#bgm-audio').addEventListener('error', failBgm); // 듣던 중 끊겨도 끈 상태로 되돌린다
  $('#bgm-audio').addEventListener('pause', onBgmPause);
  $('#bgm-audio').addEventListener('play', onBgmPlay);
  $('#palette-open').addEventListener('click', openPalette);
  $('#palette').addEventListener('click', (e) => { if (e.target.id === 'palette') closePalette(); });
  $('#palette-list').addEventListener('mousedown', (e) => e.preventDefault()); // 항목을 눌러도 입력칸 초점을 지킨다
  $('#palette-input').addEventListener('input', () => { paletteIndex = 0; renderPalette(); });
  window.addEventListener('keydown', onKey);
  setInterval(renderClock, 1000);

  try {
    const [state, schedule, questions] = await Promise.all([api('/api/state'), api('/api/schedule'), api('/api/survey/questions')]);
    app.schedule = schedule;
    app.questions = questions.surveys;
    applyState(state);
  } catch (error) {
    toast(error.message);
  }
  // 첫 불러오기 전에 주소로 역할부터 정한다(#mr:guide로 들어와도 착용자 보드가 스치지 않게).
  const [view, role] = (location.hash.slice(1) || 'mr').split(':');
  if (view === 'mr') mr.initRole(role === 'guide' ? 'guide' : 'wearer');
  await Promise.all([mr.load(), vr.load()]);
  go(VIEWS.includes(view) ? `${view}${role ? `:${role}` : ''}` : 'mr');
  connect();
}

boot();
