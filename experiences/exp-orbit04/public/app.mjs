// 궤도 04 클라이언트 — 제목줄·사이드바·무대(실사 관제창 / 3D 도형)·구역 계기판·윤슬 관제 로그·상태줄·배경음
// ?room=<id>&role=<role|host>[&key=<진행자 열쇠>]로 바로 들어간다. 외부 라이브러리 없음.

import { createSpaceStage, SNAP_DEG, BLINK } from './space-stage.mjs';

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const params = new URLSearchParams(location.search);
const ROOM = (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const ROLE = (params.get('role') || '').replace(/[^a-z_]/g, '');
const KEY = params.get('key') || '';
const IS_HOST = ROLE === 'host';

const ROLE_LABEL = {
  power: '전력실', oxygen: '산소실', orbit: '궤도실', comms: '통신실',
  orbit_comms: '궤도·통신실', crew_a: 'A 전력·궤도', crew_b: 'B 산소·통신', host: '진행자',
};
// 2단계 3축은 단서·게이지·조작판·진행자 제어판·경고에서 모두 같은 이름으로 부른다
const AXIS_LABEL = { pitch: '상하(pitch)', yaw: '좌우(yaw)', roll: '기울기(roll)' };
const axisName = (a) => AXIS_LABEL[a] || a;
const STAGE_TITLE = {
  1: '1단계 · 비상 전력 복구',
  2: '2단계 · 궤도 정렬과 에어록 개방',
  3: '3단계 · 최종 귀환 승인',
};
const ERR = {
  locked: '차단기가 잠겨 있습니다. 잠금이 풀리면 다시 올려 주세요.',
  wrong_sequence: '순서가 맞지 않습니다. 30초 동안 잠기고 차단기 배치가 바뀌었습니다.',
  breakers_not_cleared: '전력실 차단기가 먼저 올라가야 밸브가 열립니다.',
  not_your_panel: '이 버튼은 다른 구역 담당이 누릅니다.',
  thrust_limit: '추진력 한도를 넘었습니다. 작게 나눠 밀어 주세요.',
  axis_out_of_range: '세 축이 모두 ±5 안에 들어와야 잠깁니다.',
  wrong_code: '암호가 맞지 않습니다. 스위치는 아직 꺼져 있습니다.',
  switch_not_armed: '암호 확인이 끝나야 스위치가 켜집니다.',
  veil_active: '진행자가 체험을 멈춘 상태입니다.',
  mission_over: '임무가 끝났습니다.',
  host_key: '진행자 열쇠가 맞지 않습니다.',
  bad_sequence: '차단기 세 개를 골라 주세요.',
  bad_code: '숫자 네 자리를 넣어 주세요.',
  no_room: '방을 찾지 못했습니다. 서버가 다시 시작됐거나 방 번호가 다릅니다.',
};

// ───── 상태
let view = null;
let clockOffset = 0; // 서버 시각 - 내 시각
let ws = null, wsTries = 0, latency = null, wsStopped = false;
let actionSeq = 0;
const pending = new Map();
const local = { seq: [], code: '', step: 3, panelKey: '' };

// ───── 소리(Web Audio, 파일 없음)
let audio = null;
function tone(freq, ms = 90, type = 'sine', gain = 0.05) {
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.value = freq; g.gain.value = gain;
    o.connect(g).connect(audio.destination);
    const t = audio.currentTime; g.gain.setTargetAtTime(0, t + ms / 1000 * 0.6, 0.02);
    o.start(t); o.stop(t + ms / 1000 + 0.05);
  } catch { /* 소리를 못 내는 기기는 조용히 넘어간다 */ }
}
const sfx = { click: () => tone(880, 50, 'square', 0.025), ok: () => { tone(660, 90); setTimeout(() => tone(990, 120), 90); }, bad: () => tone(180, 220, 'sawtooth', 0.04) };

// ───── 3D 무대
const canvas = $('#stage');
const stage = createSpaceStage(canvas, {
  mode: 'room',
  onSnap: () => { $('#sb-yaw').textContent = `시점 ${Math.round(stage.yaw)}°`; },
  onXRChange: (on) => { $('#enter-vr').textContent = on ? 'VR 나가기' : 'VR 헤드셋으로 들어가기'; },
});

// ───── 실사 관제창: 구역 사진 배경. 첫 화면과 진행자는 중앙 브리지, 손님은 역할과 단계에 맞는 구역을 본다.
const ZONE_IMG = {
  power: '/assets/zone-power.webp',
  oxygen: '/assets/zone-oxygen.webp',
  orbit: '/assets/zone-orbit.webp',
  comms: '/assets/zone-comms.webp',
};
// 역할마다 [1단계, 2단계, 3단계] 배경 구역
const ROLE_STAGE_ZONE = {
  power: ['power', 'power', 'power'],
  oxygen: ['oxygen', 'oxygen', 'oxygen'],
  orbit: ['orbit', 'orbit', 'orbit'],
  comms: ['comms', 'comms', 'comms'],
  crew_a: ['power', 'orbit', 'orbit'],
  crew_b: ['oxygen', 'oxygen', 'comms'],
  orbit_comms: ['orbit', 'orbit', 'comms'],
};
const YUNSEUL_PORTRAIT = '/assets/yunseul-control.webp';
function backdropZone(v) {
  if (!v || v.viewer === 'host') return 'comms';
  const row = ROLE_STAGE_ZONE[v.role];
  if (!row) return 'comms';
  return row[Math.min(3, Math.max(1, Number(v.stage) || 1)) - 1];
}
function setBackdrop(zone) {
  const img = $('#zone-backdrop');
  if (!img || !ZONE_IMG[zone] || img.dataset.zone === zone) return;
  img.dataset.zone = zone;
  img.src = ZONE_IMG[zone];
}

// 기본은 실사 관제창. 단추로 기존 3D 도형 보기와 언제든 바꾼다.
let stageView = 'photo';
function setStageView(next) {
  stageView = next === 'webgl' ? 'webgl' : 'photo';
  $('#stage-wrap').dataset.view = stageView;
  const b = $('#toggle-view');
  if (b) b.textContent = stageView === 'photo' ? '3D 도형 보기' : '실사 관제창 보기';
  paintBlink();
}
const toggleView = () => setStageView(stageView === 'photo' ? 'webgl' : 'photo');
$('#toggle-view')?.addEventListener('click', toggleView);

// 실사 배경 위에도 30도 끊어 돌기 때의 0.16초 검은 막(BLINK)과 진행자 중단 검은 막을 똑같이 덮는다.
// 3D 도형 보기에서는 캔버스가 직접 그리므로 이 층은 CSS로 숨는다.
let blinkUntil = 0;
let blinkRaf = 0;
function paintBlink() {
  cancelAnimationFrame(blinkRaf);
  const el = $('#zone-blink');
  if (!el) return;
  const now = performance.now();
  const o = veilOn ? 1 : now < blinkUntil ? ((blinkUntil - now) / BLINK) * 0.85 : 0;
  el.style.opacity = String(o);
  if (!veilOn && now < blinkUntil) blinkRaf = requestAnimationFrame(paintBlink);
}
function startBlink() { blinkUntil = performance.now() + BLINK; paintBlink(); }

// ───── 배경음(Suno 우주 앰비언스). 손님이 켠 때만 틀고, 진행자 즉시 중단이면 바로 멈춘다.
const bgm = $('#bgm');
const bgmBtn = $('#btn-bgm');
const BGM_VOLUME = 0.28;
let bgmWanted = false;
let bgmToken = 0;
function setBgmUi(on) {
  bgmBtn?.setAttribute('aria-pressed', String(on));
  if (bgmBtn) bgmBtn.textContent = on ? '배경음 끄기' : '배경음 켜기';
}
// 자동재생 정책·오디오 미지원으로 못 틀면 오류를 내지 않고 조용히 꺼진 상태로 돌린다
function playBgm() {
  const token = ++bgmToken;
  const fail = () => { if (token !== bgmToken) return; bgmWanted = false; setBgmUi(false); try { bgm?.pause(); } catch {} };
  try {
    if (!bgm || typeof bgm.play !== 'function') { fail(); return; }
    bgm.volume = BGM_VOLUME;
    Promise.resolve(bgm.play()).catch(fail);
  } catch { fail(); }
}
function pauseBgm() { bgmToken++; try { bgm?.pause(); } catch {} }
bgm?.addEventListener('error', () => { if (bgmWanted) { bgmWanted = false; setBgmUi(false); } });
bgmBtn?.addEventListener('click', () => {
  if (bgmWanted) { bgmWanted = false; setBgmUi(false); pauseBgm(); return; }
  bgmWanted = true; setBgmUi(true);
  if (!veilOn) playBgm(); // 막이 내려와 있으면 걷힐 때 틀어 준다
});
// veilActive가 true로 들어오면 곧바로 멈추고, 풀리면 손님이 켜 둔 경우에만 다시 튼다
function syncBgmToVeil(veilActive) {
  if (veilActive === true) pauseBgm();
  else if (bgmWanted) playBgm();
}

// ───── 알림
let toastTimer = 0;
function toast(text, bad = false) {
  const el = $('#toast');
  el.textContent = text; el.classList.toggle('bad', bad); el.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

// ───── 서버 시각
const serverNow = () => Date.now() + clockOffset;
const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

// ───── 네트워크
async function api(path, body) {
  const res = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  let json = null; try { json = await res.json(); } catch {}
  return { status: res.status, json };
}

function setConn(state, text) { const el = $('#t-conn'); el.dataset.state = state; el.textContent = text; }

// 없는 방·틀린 역할·틀린 진행자 열쇠는 다시 이어도 소용이 없으니 REST로 한 번 확인한다
async function checkAccess() {
  const path = IS_HOST
    ? `/api/rooms/${encodeURIComponent(ROOM)}/host?key=${encodeURIComponent(KEY || '')}`
    : `/api/rooms/${encodeURIComponent(ROOM)}/player/${encodeURIComponent(ROLE)}`;
  try {
    const { status, json } = await api(path);
    if (status === 404 || status === 403 || status === 400) return json?.error || 'no_room';
  } catch {}
  return null; // 서버에 닿지 못했거나 정상이면 계속 다시 잇는다
}

function stopForAccess(error) {
  wsStopped = true;
  setConn('closed', '방 없음');
  if (ERR[error]) toast(ERR[error], true);
  $('#console').innerHTML = `<div class="panel-head"><h3>방에 들어가지 못했습니다</h3><span>${esc(ROOM)}</span></div>
  <div class="panel-body"><p class="lead"><span class="wide-only">열려 있는 방을 찾지 못했거나 접근 권한이 맞지 않습니다. 왼쪽에서 새 방을 만들어 주세요.</span><span class="narrow-only">열려 있는 방을 찾지 못했거나 접근 권한이 맞지 않습니다. 메뉴에서 새 방을 만들어 주세요.</span></p></div>`;
}

function connect() {
  if (!ROOM || !ROLE || wsStopped) return;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const q = new URLSearchParams({ room: ROOM, role: ROLE });
  if (IS_HOST) q.set('key', KEY);
  setConn('retry', wsTries ? '다시 잇는 중' : '잇는 중');
  ws = new WebSocket(`${proto}://${location.host}/ws?${q}`);
  let opened = false;
  ws.addEventListener('open', () => { opened = true; wsTries = 0; setConn('open', '실시간 연결됨'); ping(); });
  ws.addEventListener('message', (e) => {
    let msg; try { msg = JSON.parse(e.data); } catch { return; }
    onMessage(msg);
  });
  ws.addEventListener('close', async () => {
    ws = null;
    setConn('closed', '연결 끊김');
    const wait = Math.min(8000, 500 * 2 ** wsTries++);
    if (!opened && wsTries >= 1) {
      const error = await checkAccess();
      if (error) { stopForAccess(error); return; }
    }
    setTimeout(connect, wait);
  });
}

function ping() { if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'ping', t: performance.now() })); }
setInterval(ping, 2000);

function onMessage(msg) {
  if (msg.type === 'pong') {
    latency = performance.now() - msg.t;
    clockOffset = msg.serverNowMs + latency / 2 - Date.now();
    $('#sb-latency').textContent = `지연 ${Math.round(latency)}ms`;
    return;
  }
  if (msg.type === 'emergency_stop') { applyVeil(true); return; }
  if (msg.type === 'resume_room') { applyVeil(false); return; }
  if (msg.type === 'state') { applyView(msg.view); return; }
  if (msg.type === 'result') {
    const p = pending.get(msg.id); pending.delete(msg.id);
    if (!msg.ok && ERR[msg.error]) { toast(ERR[msg.error], true); sfx.bad(); }
    else if (msg.ok) sfx.ok();
    p?.(msg);
  }
}

function act(action) {
  if (!ws || ws.readyState !== 1) {
    // 실시간 연결이 끊겼으면 REST로 보낸다(결과는 다음 상태 알림으로 온다)
    return api(`/api/rooms/${ROOM}/action`, { actor: ROLE, key: IS_HOST ? KEY : undefined, ...action }).then(({ json }) => {
      if (json && !json.ok && ERR[json.error]) toast(ERR[json.error], true);
      return json;
    }).catch(() => {
      toast('서버에 닿지 못했습니다. 공유기 연결을 확인하고 다시 눌러 주세요.', true);
      return { ok: false, error: 'network' };
    });
  }
  const id = ++actionSeq;
  sfx.click();
  return new Promise((resolve) => { pending.set(id, resolve); ws.send(JSON.stringify({ type: 'action', id, action })); });
}

// ───── 검은 막
let veilOn = false;
// 검은 막 뒤의 손님 화면은 누르거나 초점을 옮길 수 없게 inert로 잠근다(진행자는 제어판을 계속 쓴다)
const VEIL_BEHIND = ['.titlebar', '.side', '.stage', '.ops', '.statusbar', '#survey', '#palette'];
function applyVeil(on) {
  const changed = on !== veilOn;
  veilOn = on;
  $('#veil').hidden = !on;
  $('#veil').classList.toggle('is-host', IS_HOST);
  $('.host-resume').hidden = !IS_HOST;
  // 안전 중단 막이 내려오면 떠 있는 QR 확대 화면부터 바로 닫는다(막 위를 가리지 않게)
  if (on) closeQrModal();
  if (!IS_HOST) for (const sel of VEIL_BEHIND) { const el = $(sel); if (el) el.inert = on; }
  if (on && IS_HOST) syncTitleHeight();
  if (!changed) return;
  stage.setVeil(on);
  syncBgmToVeil(on);
  paintBlink();
  // 경고음은 막이 실제로 내려오는 순간 한 번만 울린다
  if (on) { closePalette(); tone(240, 300, 'triangle', 0.05); }
}
// 390px에서 제목줄이 두 줄로 접혀도 진행자용 막이 제목줄을 가리지 않게 실제 높이를 쓴다
function syncTitleHeight() {
  const h = $('.titlebar')?.getBoundingClientRect().height;
  if (h) document.documentElement.style.setProperty('--title-real', `${Math.ceil(h)}px`);
}
if ('ResizeObserver' in window) new ResizeObserver(syncTitleHeight).observe($('.titlebar'));
syncTitleHeight();

// ───── 화면 반영
function applyView(v) {
  const prev = view;
  view = v;
  clockOffset = v.serverNowMs - Date.now() + (latency ? latency / 2 : 0);
  applyVeil(v.veilActive);
  $('#t-room').textContent = v.roomId;
  $('#t-role').textContent = v.viewer === 'host' ? '진행자' : v.roleLabel;
  renderHostQr(v);
  $('#y-stage').textContent = v.status === 'returned_success' ? '귀환 성공' : v.status === 'failed_timeout' ? '시간 초과' : STAGE_TITLE[v.stage];
  $('#sb-version').textContent = `${v.teamSize}인 방`;
  stage.setStage(v.stage);
  stage.setAxes(v.stage2?.axes || null);
  stage.setLockout(Boolean(v.stage1?.lockUntilMs));
  if (!prev || prev.role !== v.role) stage.setZone(v.zones?.[0] || 'orbit');
  setBackdrop(backdropZone(v));
  renderLog(v.log);
  renderClues(v);
  renderFragments(v);
  renderConsole(v);
  if (prev && prev.status === 'running' && v.status === 'returned_success') { sfx.ok(); setTimeout(sfx.ok, 250); }
}

function renderLog(log) {
  const ol = $('#ylog');
  ol.innerHTML = log.map((l) => {
    const t = new Date(l.atMs).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    return `<li class="${l.from === 'yunseul' ? 'yun' : 'sys'}"><time>${t}${l.from === 'yunseul' ? ' · 윤슬' : ' · 정거장'}</time>${esc(l.text)}</li>`;
  }).join('');
  ol.scrollTop = ol.scrollHeight;
}

function renderClues(v) {
  const box = $('#clues');
  if (v.viewer === 'host') { box.innerHTML = '<p class="muted">진행자 화면에는 손님 단서와 정답이 뜨지 않습니다.</p>'; return; }
  const parts = [];
  if (v.stage === 1) for (const c of v.clues) parts.push(`<div class="clue warn-log"><small>${esc(v.roleLabel)} 경고 로그</small>${esc(c.text)}</div>`);
  if (v.stage === 2 && v.stage2?.thrustLimits) {
    const lim = Object.entries(v.stage2.thrustLimits).map(([a, n]) => `${axisName(a)} ${n}`).join(', ');
    parts.push(`<div class="clue"><small>추진력 제한 수치</small>한 번에 밀 수 있는 최대값: ${esc(lim)}</div>`);
  }
  if (v.stage === 2 && v.stage2?.axes) parts.push('<div class="clue"><small>궤도실 창밖 기준선</small>세 축이 얼마나 어긋났는지는 이 화면에만 보입니다. 숫자를 불러 주세요.</div>');
  if (v.stage >= 3) {
    parts.push(`<div class="clue"><small>내 암호 조각</small>${v.fragments.map((f) => `#${f.slot} → <b>${esc(f.digit)}</b>`).join(' · ')}</div>`);
    parts.push(`<p class="note">${esc(v.notices.passcode)}</p>`);
  }
  if (v.paperFallback) parts.push(`<div class="clue warn-log"><small>종이 대체 카드</small>${esc(v.notices.fallback)}</div>`);
  box.innerHTML = parts.length ? parts.join('') : '<p class="muted">지금 단계에서는 내 구역에 뜬 경고가 없습니다. 옆 분 말을 들어 주세요.</p>';
}

function renderFragments(v) {
  const el = $('#fragments');
  if (v.viewer !== 'player' || v.stage < 3 || v.status !== 'running') { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = v.fragments.map((f) => `<div class="frag"><small>#${f.slot}</small><b>${esc(f.digit)}</b></div>`).join('');
}

// 계기판은 모양이 바뀔 때만 새로 짓고, 숫자와 게이지는 그 자리에서 고친다
function renderConsole(v) {
  const box = $('#console');
  // 진행자 화면은 차단기 시도·밸브·3축·암호 시도·스위치 누른 인원·보낸 힌트가 바뀔 때도 다시 그린다
  const hostPart = v.viewer === 'host' ? [v.progress, v.sync?.pressedCount, v.hintsSent, v.veilActive] : null;
  const key = JSON.stringify([v.viewer, v.role, v.stage, v.status, v.stage1?.breakersCleared, v.stage1?.breakers?.map((b) => b.symbol).join(''), v.sync.switchArmed, v.stage3?.pressedByMe, v.paperFallback, hostPart]);
  if (key !== local.panelKey) {
    local.panelKey = key;
    if (v.stage1?.breakers && local.seq.some((s) => !v.stage1.breakers.find((b) => b.slot === s))) local.seq = [];
    box.innerHTML = v.viewer === 'host' ? hostPanel(v) : playerPanel(v);
  }
  updateDynamic(v);
}

function lobbyPanel() {
  // 좁은 화면에서는 사이드바가 접혀 있으니 첫 카드 안에서 바로 방을 만들고 역할 탭을 연다
  return `<div class="panel-head"><h3>궤도 04 · 25분의 귀환</h3><span>좌석형 2~4인 VR 우주 정거장 협동 체험</span></div>
  <div class="panel-body"><p class="lead"><span class="wide-only">왼쪽에서 방을 만들고 역할마다 새 탭을 열어 주세요.</span><span class="narrow-only">아래에서 방을 만들고 역할마다 새 탭을 열어 주세요.</span></p>
  <div class="make lobby-make narrow-only" role="group" aria-label="방 만들기">
    <button type="button" data-make="2">2인 방 만들기</button>
    <button type="button" data-make="3">3인 방 만들기</button>
    <button type="button" data-make="4">4인 방 만들기</button>
  </div>
  <div class="narrow-only" data-lobby-made></div>
  <p class="note">각 역할을 새 탭으로 열어 2~4인 동시 접속과 실시간 동기화를 바로 시험할 수 있습니다.</p></div>`;
}

function endPanel(v) {
  const ok = v.status === 'returned_success';
  return `<div class="panel-head"><h3>${ok ? '귀환 성공' : '시간 초과'}</h3><span>${v.teamSize}인 방 ${esc(v.roomId)}</span></div>
  <div class="panel-body"><div class="y-line"><img class="y-photo" src="${YUNSEUL_PORTRAIT}" alt="지상 관제 윤슬" width="1280" height="720" decoding="async">
  <p class="lead big">${esc(v.log.filter((l) => l.from === 'yunseul').at(-1)?.text)}</p></div>
  <div class="row"><button type="button" class="act" data-do="open-survey">체험 직후 30초 익명 질문지</button>
  <a class="act primary" href="/after.html">가상 공원 · 윤슬 채널 이어 보기</a>
  <a class="act" href="/park/">온라인 가상 공원 바로 가기</a></div></div>`;
}

function playerPanel(v) {
  if (v.status !== 'running') return endPanel(v);
  const head = `<div class="panel-head"><h3>${STAGE_TITLE[v.stage]}</h3><span>${esc(v.roleLabel)}</span></div>`;
  let body = '';
  if (v.stage === 1) {
    if (v.can.breakers) {
      body += `<div class="breakers" role="group" aria-label="차단기 6개">${v.stage1.breakers.map((b) => {
        const ord = local.seq.indexOf(b.slot);
        return `<button type="button" class="brk" data-brk="${b.slot}" aria-pressed="${ord >= 0}" style="--sw:${esc(b.colorHex)}">
          ${ord >= 0 ? `<span class="ord">${ord + 1}</span>` : ''}<span class="lbl">${b.slot}</span><span class="sw"></span><span class="sym">${esc(b.symbol)}</span><span class="col">${esc(b.color)}</span></button>`;
      }).join('')}</div>
      <div class="row"><button type="button" class="act primary" data-do="breakers" ${v.stage1.breakersCleared ? 'disabled' : ''}>차단기 3개 올리기</button>
      <span class="lock" data-dyn="lock"></span>
      ${v.stage1.breakersCleared ? '<span class="muted">차단기가 올라갔습니다. 산소실 확인을 기다립니다.</span>' : '<span class="muted" data-dyn="seq"></span>'}</div>`;
    }
    if (v.can.valve) {
      body += `<div class="row"><button type="button" class="act go" data-do="valve" ${v.stage1.breakersCleared ? '' : 'disabled'}>산소실 확인 밸브 열기</button>
      <span class="muted">${v.stage1.breakersCleared ? '전력실 차단기가 올라갔습니다. 밸브를 열어 주세요.' : '전력실이 차단기 세 개를 올리면 열 수 있습니다.'}</span></div>`;
    }
    if (!v.can.breakers && !v.can.valve) {
      body += v.clues.length === 0
        ? '<p class="lead">전력실과 산소실이 맞추는 중입니다. 내 구역에 뜬 경고는 없으니 옆 분들의 대화 흐름을 함께 들어 주세요.</p>'
        : '<p class="lead">전력실과 산소실이 맞추는 중입니다. 내 구역 전용 단서 칸의 경고를 소리 내어 읽어 주세요.</p>';
    }
  } else if (v.stage === 2) {
    if (v.stage2.axes) {
      body += `<div class="axes">${['pitch', 'yaw', 'roll'].map((a) => `<div class="axis"><b>${axisName(a)}</b><div class="gauge"><span class="band"></span><span class="mid"></span><span class="needle" data-needle="${a}"></span></div><span class="val" data-val="${a}"></span></div>`).join('')}</div>`;
    }
    if (v.can.thrusters.length) {
      body += `<div class="axes">${v.can.thrusters.map((a) => `<div class="thr"><b>${axisName(a)}</b><div class="steps" role="group" aria-label="${axisName(a)} 추진기">
        ${[-10, -5, -2, -1, 1, 2, 5, 10].map((d) => { const t = `${d > 0 ? '+' : ''}${d}`; return `<button type="button" data-push="${a}" data-d="${d}" aria-label="${axisName(a)} ${t}">${t}</button>`; }).join('')}</div>
        <small>한도 ${v.stage2.thrustLimits[a]}</small></div>`).join('')}<span class="warn" data-dyn="thrust"></span></div>`;
    }
    if (v.can.dockLock) body += '<div class="row"><button type="button" class="act primary" data-do="dock">3축 도킹 잠금 확정</button><span class="muted">세 축이 모두 ±5 안에 들면 잠급니다.</span></div>';
    if (!v.stage2.axes && !v.can.thrusters.length) body += '<p class="lead">궤도실이 숫자를 부르면 하나, 둘, 셋 하고 함께 맞춰 주세요.</p>';
  } else if (v.stage === 3) {
    if (v.can.passcode && !v.sync.switchArmed) {
      body += `<div class="row"><span class="code-out" data-dyn="code"></span></div>
      <div class="keypad" role="group" aria-label="암호 키패드">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => `<button type="button" data-key="${n}">${n}</button>`).join('')}</div>
      <div class="row"><button type="button" class="act" data-key="del">지우기</button><button type="button" class="act primary" data-do="code">4자리 암호 확인</button></div>
      <p class="note">${esc(v.notices.passcode)}</p>`;
    } else if (!v.sync.switchArmed) {
      body += '<p class="lead">오른쪽 위 암호 조각을 #1부터 차례로 불러 주세요. 통신 담당이 키패드에 넣습니다.</p>';
    }
    body += `<div class="countdown" data-dyn="cd"><i></i></div>
      <div class="row"><button type="button" class="act go sync" data-do="sync" aria-pressed="${Boolean(v.stage3.pressedByMe)}" ${v.sync.switchArmed ? '' : 'disabled'}>전원 동시 귀환 스위치 누르기</button>
      <span class="muted" data-dyn="pressed"></span></div>`;
  }
  return head + `<div class="panel-body">${body}</div>`;
}

function hostPanel(v) {
  const p = v.progress;
  const cell = (k, val) => `<div><dt>${k}</dt><dd>${val}</dd></div>`;
  return `<div class="panel-head"><h3>진행자 제어판</h3><span>${v.teamSize}인 방 ${esc(v.roomId)} · ${v.status === 'running' ? STAGE_TITLE[v.stage] : v.status === 'returned_success' ? '귀환 성공' : '시간 초과'}</span></div>
  <div class="panel-body"><dl class="host-board">
    ${cell('접속', `<span data-dyn="presence"></span>`)}
    ${cell('차단기 시도', p.breakerAttempts)}${cell('차단기', p.breakersCleared ? '올라감' : '내려감')}
    ${cell('산소 밸브', p.valveOpen ? '열림' : '닫힘')}
    ${cell('3축', Object.entries(p.axesInRange).map(([a, ok]) => `${axisName(a)} ${ok ? '맞음' : '어긋남'}`).join('<br>'))}
    ${cell('암호 시도', p.passcodeAttempts)}${cell('스위치', v.sync.switchArmed ? `${v.sync.pressedCount}/${v.sync.needed}` : '꺼짐')}
    ${cell('힌트', v.hintsSent.map((h) => `${h.stage}단계`).join(', ') || '없음')}
  </dl>
  <div class="row"><button type="button" class="act" data-host="emergency_stop" style="background:var(--alert);color:var(--paper);border-color:var(--alert)">전체 즉시 중단 (검은 막)</button>
  <button type="button" class="act" data-host="send_hint" data-stage="${v.stage}">${v.stage}단계 힌트 보내기</button></div></div>`;
}

function updateDynamic(v) {
  const now = serverNow();
  const lock = $('[data-dyn=lock]');
  if (lock) lock.textContent = v.stage1.lockUntilMs > now ? `잠김 ${Math.ceil((v.stage1.lockUntilMs - now) / 1000)}초` : '';
  const btn = $('[data-do=breakers]');
  if (btn && !v.stage1.breakersCleared) btn.disabled = local.seq.length !== 3 || v.stage1.lockUntilMs > now;
  const seq = $('[data-dyn=seq]');
  if (seq) seq.textContent = local.seq.length ? `고른 순서 ${local.seq.join(' → ')}` : '올릴 차단기 세 개를 순서대로 누르세요.';
  if (v.stage2?.axes) for (const [a, val] of Object.entries(v.stage2.axes)) {
    const n = $(`[data-needle=${a}]`), t = $(`[data-val=${a}]`);
    if (n) n.style.left = `calc(${((val + 60) / 120) * 100}% - 1px)`;
    if (t) { t.textContent = (val > 0 ? '+' : '') + val; t.classList.toggle('ok', Math.abs(val) <= v.stage2.range); }
  }
  const th = $('[data-dyn=thrust]');
  if (th) th.textContent = v.stage2?.thrustWarning ? `${axisName(v.stage2.thrustWarning.axis)} 추진력 한도 초과 경고` : '';
  const code = $('[data-dyn=code]');
  if (code) code.textContent = local.code.padEnd(4, '·');
  const cd = $('[data-dyn=cd]');
  if (cd) {
    const left = v.sync.switchArmed ? Math.max(0, v.sync.countdownDeadlineMs - now) : 0;
    cd.firstElementChild.style.width = `${v.sync.switchArmed ? (left / 90000) * 100 : 0}%`;
    cd.classList.toggle('low', v.status === 'running' && v.sync.switchArmed && left < 20000);
  }
  const pr = $('[data-dyn=pressed]');
  if (pr) pr.textContent = v.sync.switchArmed
    ? `${mmss(Math.max(0, v.sync.countdownDeadlineMs - now))} 안에 ${v.sync.pressedCount}/${v.sync.needed}명 누름${v.stage3?.pressedByMe ? ' · 나는 눌렀습니다(다시 누르면 지금 시각으로 바뀝니다)' : ''}`
    : '암호 확인 전에는 스위치가 꺼져 있습니다.';
  const ps = $('[data-dyn=presence]');
  if (ps && v.presence && Array.isArray(v.roles)) ps.innerHTML = v.roles.map((r) => `${esc(r.label)} ${v.presence[r.role] ? '●' : '○'}`).join('<br>');
  // 제목줄 25분 시계
  const timer = $('#t-timer');
  if (v.status === 'running') {
    const left = v.missionDeadlineMs - now;
    timer.textContent = v.veilActive ? '멈춤' : mmss(left);
    timer.parentElement.classList.toggle('low', left < 5 * 60000);
  } else {
    // 끝난 방(귀환 성공·시간 초과)에서는 빨간 경고색을 걷는다
    timer.textContent = v.status === 'returned_success' ? '귀환' : '00:00';
    timer.parentElement.classList.remove('low');
  }
}

setInterval(() => { if (view) updateDynamic(view); }, 250);

// ───── 계기판 누르기
$('#console').addEventListener('click', (e) => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.make) { makeRoom(Number(t.dataset.make)); return; }
  if (!view) return;
  if (t.dataset.brk) {
    const i = local.seq.indexOf(t.dataset.brk);
    if (i >= 0) local.seq.splice(i, 1); else if (local.seq.length < 3) local.seq.push(t.dataset.brk);
    sfx.click(); local.panelKey = ''; renderConsole(view); return;
  }
  if (t.dataset.key) {
    if (t.dataset.key === 'del') local.code = local.code.slice(0, -1);
    else if (local.code.length < 4) local.code += t.dataset.key;
    sfx.click(); updateDynamic(view); return;
  }
  if (t.dataset.push) { act({ type: 'adjust_axis', axis: t.dataset.push, delta: Number(t.dataset.d) }); return; }
  if (t.dataset.host) { hostAct(t.dataset.host, t.dataset.stage); return; }
  switch (t.dataset.do) {
    case 'breakers': act({ type: 'submit_breakers', sequence: local.seq.slice() }).then((r) => {
      // 실패하면 고른 순서를 바로 비워 눌림 표시와 1·2·3 순번 배지가 남지 않게 한다
      if (r && !r.ok) { local.seq = []; local.panelKey = ''; if (view) renderConsole(view); }
    }); break;
    case 'valve': act({ type: 'confirm_oxygen_valve' }); break;
    case 'dock': act({ type: 'lock_docking' }); break;
    case 'code': act({ type: 'submit_passcode', code: local.code }).then((r) => { if (r && !r.ok) { local.code = ''; updateDynamic(view); } }); break;
    case 'sync': act({ type: 'press_sync_switch' }); break;
    case 'open-survey': openSurvey(); break;
  }
});

function hostAct(type, stageN) {
  if (!IS_HOST) { toast('진행자 화면에서만 쓸 수 있습니다.', true); return; }
  const action = { type };
  if (type === 'send_hint') action.stage = Number(stageN);
  return act(action);
}
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-host]');
  if (!t || t.closest('#console')) return;
  hostAct(t.dataset.host, t.dataset.stage);
});

// ───── 사이드바: 방 만들기, 열린 방
const made = JSON.parse(sessionStorage.getItem('orbit04-made') || '[]');
function madeCards(list) {
  return list.map((m) => `<div class="made-card"><header><span>${esc(m.id)}</span><span>${m.teamSize}인</span></header>
    <a href="${esc(m.links.host)}" target="_blank" rel="noopener"><span>진행자</span><span>새 탭</span></a>
    ${Object.entries(m.links.roles).map(([r, href]) => `<a href="${esc(href)}" target="_blank" rel="noopener"><span>${esc(ROLE_LABEL[r])}</span><span>새 탭</span></a>`).join('')}
    ${qrButtons(m.id, Object.entries(m.links.roles).map(([r, href]) => ({ label: ROLE_LABEL[r] || r, href })))}</div>`).join('');
}

// ───── 오프라인 QR 입장: 역할 주소를 이 서버의 QR 생성기(/shared-qr/)로 그려 헤드셋과 휴대폰이 한 번에 찍고 들어온다
const QUEUE_AR_PATH = '/go/exp-orbit04/';
const isLoopbackPage = () => /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(location.hostname);
let qrLib = null;
// 불러오기에 한 번 실패해도(서버 재시작 등) 다음 누를 때 다시 불러오게 실패한 약속을 버린다
const loadQr = () => (qrLib ||= import('/shared-qr/qr-svg.mjs').catch((e) => { qrLib = null; throw e; }));
function qrButtons(roomId, entries) {
  // 대기 줄 미리 보기는 방과 상관없는 입구라 방 코드를 보이지 않는다
  const all = [...entries.map((e) => ({ ...e, code: roomId })), { label: '대기 줄 미리 보기', href: QUEUE_AR_PATH, code: '' }];
  return `<div class="qr-row" role="group" aria-label="역할별 QR 코드 보기">${all.map((e) => `<button type="button" class="mini" data-qr="${esc(e.href)}" data-qr-label="${esc(e.label)}" data-qr-code="${esc(e.code)}">${esc(e.label)} QR</button>`).join('')}</div>`;
}
let qrReturnFocus = null;
async function openQrModal(href, label, code) {
  const url = new URL(href, location.origin).href;
  let svg;
  try { svg = (await loadQr()).renderQrSvg(url, { label }); }
  catch { toast('QR 코드를 만들지 못했습니다. 주소를 직접 열어 주세요.', true); return; }
  if (veilOn && !IS_HOST) return;
  if ($('#qr-modal').hidden) qrReturnFocus = document.activeElement;
  closePalette();
  $('#qr-status').textContent = '';
  $('#qr-title').textContent = `${label} QR 코드`;
  $('#qr-svg').innerHTML = svg;
  $('#qr-code').textContent = code ? `방 코드 ${code}` : '';
  $('#qr-url').textContent = url;
  $('#qr-warn').hidden = !isLoopbackPage();
  $('#qr-modal').hidden = false;
  $('#app').inert = true;
  $('#qr-close').focus();
}
function closeQrModal() {
  if ($('#qr-modal').hidden) return;
  $('#qr-modal').hidden = true;
  $('#qr-status').textContent = '';
  $('#app').inert = false;
  const back = qrReturnFocus;
  qrReturnFocus = null;
  if (back?.isConnected && !veilOn) back.focus?.();
}
// 모달이 열려 있으면 #app이 inert라 아래 알림이 읽히지 않으니 모달 안 알림 줄에 적는다
function qrNotice(text, bad) {
  const st = $('#qr-status');
  st.textContent = text;
  st.dataset.tone = bad ? 'error' : 'info';
}
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-qr]');
  if (b) openQrModal(b.dataset.qr, b.dataset.qrLabel, b.dataset.qrCode);
});
$('#qr-close').addEventListener('click', closeQrModal);
$('#qr-copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('#qr-url').textContent); qrNotice('주소를 복사했습니다.', false); }
  catch { qrNotice('이 기기에서는 자동 복사가 막혀 있습니다. 주소를 길게 눌러 복사해 주세요.', true); }
});
document.addEventListener('keydown', (e) => {
  if ($('#qr-modal').hidden) return;
  if (e.key === 'Escape') { e.preventDefault(); closeQrModal(); }
  e.stopPropagation();
}, true);
let hostQrRoom = '';
function renderHostQr(v) {
  if (v.viewer !== 'host' || hostQrRoom === v.roomId) return;
  hostQrRoom = v.roomId;
  const roles = Array.isArray(v.roles) ? v.roles : [];
  $('#host-qr').innerHTML = qrButtons(v.roomId, roles.map((r) => ({ label: ROLE_LABEL[r.role] || r.label, href: `/?room=${encodeURIComponent(v.roomId)}&role=${encodeURIComponent(r.role)}` })));
}
function renderMade() {
  $('#made').innerHTML = madeCards(made.slice(-3).reverse());
  // 좁은 화면 첫 카드에는 방금 만든 방 하나만 보여 바로 역할 탭을 열게 한다
  const lobby = $('[data-lobby-made]');
  if (lobby) lobby.innerHTML = madeCards(made.slice(-1));
}
async function makeRoom(size) {
  let res;
  try { res = await api('/api/rooms', { teamSize: size }); }
  catch { toast('서버에 닿지 못해 방을 만들지 못했습니다. 공유기 연결을 확인해 주세요.', true); return; }
  const { status, json } = res;
  if (status !== 201) { toast('방을 만들지 못했습니다.', true); return; }
  made.push(json); sessionStorage.setItem('orbit04-made', JSON.stringify(made.slice(-6)));
  renderMade(); loadRooms(); sfx.ok();
  toast(`${size}인 방 ${json.id}를 만들었습니다.`);
}
$$('.side [data-make]').forEach((b) => b.addEventListener('click', () => makeRoom(Number(b.dataset.make))));

let openRoomId = null;
let roomsHtml = '';
async function loadRooms() {
  const { json } = await api('/api/rooms').catch(() => ({ json: null }));
  const ul = $('#rooms');
  const state = (r) => (r.status === 'returned_success' ? '귀환' : r.status === 'failed_timeout' ? '초과' : r.veilActive ? '멈춤' : `${r.stage}단계`);
  const html = !json?.rooms?.length ? '<li class="muted note">아직 열린 방이 없습니다.</li>'
    : json.rooms.slice(-12).reverse().map((r) => `<li><button type="button" data-room="${esc(r.id)}" aria-expanded="${openRoomId === r.id}"${r.id === ROOM ? ' aria-current="true"' : ''}><b>${esc(r.id)}</b><span>${r.teamSize}인 · ${state(r)}</span></button>
    ${openRoomId === r.id ? `<div class="links">${r.roles.map((role) => `<a href="/?room=${esc(r.id)}&role=${esc(role)}" target="_blank" rel="noopener">${esc(ROLE_LABEL[role])} 새 탭</a>`).join('')}</div>` : ''}</li>`).join('');
  // 5초마다 다시 읽어도 바뀐 것이 없으면 DOM을 건드리지 않아 초점이 그대로 남는다
  if (html === roomsHtml) return;
  const focused = document.activeElement?.closest?.('#rooms [data-room]')?.dataset.room;
  roomsHtml = html;
  ul.innerHTML = html;
  if (focused) ul.querySelector(`[data-room="${CSS.escape(focused)}"]`)?.focus();
}
$('#rooms').addEventListener('click', (e) => {
  const b = e.target.closest('[data-room]'); if (!b) return;
  openRoomId = openRoomId === b.dataset.room ? null : b.dataset.room; loadRooms();
});
$('#refresh-rooms').addEventListener('click', loadRooms);

// ───── 멀미 줄이기: 30도 끊어 돌기, VR
const snap = (deg) => { stage.snapTurn(deg); startBlink(); };
$('#snap-left').addEventListener('click', () => snap(-SNAP_DEG));
$('#snap-right').addEventListener('click', () => snap(SNAP_DEG));
stage.xrSupported().then((ok) => { $('#enter-vr').title = ok ? '' : '이 브라우저에서는 VR 헤드셋 모드를 쓸 수 없습니다.'; });
$('#enter-vr').addEventListener('click', async () => {
  try { await stage.enterVR(); }
  catch { toast('이 기기에서는 VR 헤드셋 모드를 열 수 없습니다. 헤드셋 브라우저에서 HTTPS 주소로 열어 주세요.', true); }
});

// ───── 출구 질문지: 만 14세 미만을 고르면 그 자리에서 막고 아무것도 보내지 않는다
const form = $('#survey-form');
function openSurvey() {
  // 만 14세 미만으로 닫았다가 다시 열어도 처음 상태와 초점으로 돌아온다
  resetSurvey();
  $('#survey').hidden = false; closePalette(); form.querySelector('input')?.focus();
}
function closeSurvey() { $('#survey').hidden = true; }
function resetSurvey() {
  form.reset(); form.hidden = false; $('#survey-guardian').hidden = true; $('#survey-msg').textContent = '';
  $('#survey-submit').disabled = true;
}
$('#open-survey').addEventListener('click', openSurvey);
$('#close-survey').addEventListener('click', closeSurvey);
$('#survey-restart').addEventListener('click', () => { resetSurvey(); form.querySelector('input')?.focus(); });
form.addEventListener('change', (e) => {
  if (e.target.name === 'ageOver14' && e.target.value === 'no') {
    $('#survey-submit').disabled = true;
    form.hidden = true;
    $('#survey-guardian').hidden = false;
    return;
  }
  const fd = new FormData(form);
  const all = ['ageOver14', 'answeredBefore', 'immersion', 'value', 'recommend'].every((k) => fd.get(k));
  $('#survey-submit').disabled = !all || fd.get('ageOver14') !== 'yes';
});
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(form);
  if (fd.get('ageOver14') !== 'yes') return; // 만 14세 미만은 전송 자체를 하지 않는다
  const body = Object.fromEntries(['ageOver14', 'answeredBefore', 'immersion', 'value', 'recommend'].map((k) => [k, fd.get(k)]));
  $('#survey-submit').disabled = true;
  const { status } = await api('/api/survey/exit', body).catch(() => ({ status: 0 }));
  if (status === 201) { $('#survey-msg').textContent = '고맙습니다. 응답을 이름 없이 묶음으로만 셉니다.'; form.reset(); }
  else { $('#survey-msg').textContent = '보내지 못했습니다. 스태프에게 말씀해 주세요.'; $('#survey-submit').disabled = false; }
});

// ───── Ctrl+K 명령창
const COMMANDS = [
  { name: '2인 방 만들기', run: () => makeRoom(2) },
  { name: '3인 방 만들기', run: () => makeRoom(3) },
  { name: '4인 방 만들기', run: () => makeRoom(4) },
  { name: '왼쪽 30° 회전', hint: 'Q', run: () => snap(-SNAP_DEG) },
  { name: '오른쪽 30° 회전', hint: 'E', run: () => snap(SNAP_DEG) },
  { name: 'VR 헤드셋으로 들어가기', run: () => $('#enter-vr').click() },
  { name: '실사 관제창과 3D 도형 바꾸기', run: toggleView },
  { name: '배경음 켜고 끄기', run: () => bgmBtn?.click() },
  { name: '체험 직후 30초 익명 질문지', run: openSurvey },
  { name: '대기 줄 미리 보기 · 궤도 04', run: () => window.open('/ar.html', '_blank', 'noopener') },
  { name: '열린 방 새로 보기', run: loadRooms },
  ...(IS_HOST ? [
    { name: '전체 즉시 중단 (검은 막)', run: () => hostAct('emergency_stop') },
    { name: '체험 다시 열기', run: () => hostAct('resume_room') },
    { name: '1단계 힌트 보내기', run: () => hostAct('send_hint', 1) },
    { name: '2단계 힌트 보내기', run: () => hostAct('send_hint', 2) },
    { name: '3단계 힌트 보내기', run: () => hostAct('send_hint', 3) },
    { name: '종이 대체 카드 열기', run: () => hostAct('enable_paper_fallback') },
  ] : []),
];
let palIndex = 0, palItems = COMMANDS;
function renderPalette() {
  const q = $('#palette-input').value.trim();
  palItems = COMMANDS.filter((c) => !q || c.name.includes(q));
  palIndex = Math.min(palIndex, Math.max(0, palItems.length - 1));
  $('#palette-list').innerHTML = palItems.map((c, i) => `<li role="option" id="pal-opt-${i}" data-i="${i}" aria-selected="${i === palIndex}"><span>${esc(c.name)}</span><small>${esc(c.hint || '')}</small></li>`).join('');
  const input = $('#palette-input');
  if (palItems.length) {
    input.setAttribute('aria-activedescendant', `pal-opt-${palIndex}`);
    $(`#pal-opt-${palIndex}`)?.scrollIntoView({ block: 'nearest' });
  } else input.removeAttribute('aria-activedescendant');
}
function openPalette() { if (veilOn && !IS_HOST) return; $('#palette').hidden = false; $('#palette-input').value = ''; palIndex = 0; renderPalette(); $('#palette-input').focus(); }
function closePalette() { $('#palette').hidden = true; }
function runPalette(i) { const c = palItems[i]; closePalette(); c?.run(); }
$('#open-palette').addEventListener('click', openPalette);
$('#palette-input').addEventListener('input', () => { palIndex = 0; renderPalette(); });
$('#palette-list').addEventListener('click', (e) => { const li = e.target.closest('li'); if (li) runPalette(Number(li.dataset.i)); });
$('#palette').addEventListener('click', (e) => { if (e.target.id === 'palette') closePalette(); });
document.addEventListener('keydown', (e) => {
  if (e.isComposing || e.keyCode === 229) return; // 한글 입력 중에는 단축키를 쓰지 않는다
  // 검은 막이 내려온 손님 화면에서는 명령창과 시점 단축키를 모두 막는다
  if (veilOn && !IS_HOST) return;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#palette').hidden ? openPalette() : closePalette(); return; }
  if (!$('#palette').hidden) {
    if (e.key === 'Escape') { closePalette(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); palIndex = Math.min(palItems.length - 1, palIndex + 1); renderPalette(); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); palIndex = Math.max(0, palIndex - 1); renderPalette(); return; }
    if (e.key === 'Enter') { e.preventDefault(); runPalette(palIndex); return; }
    return;
  }
  if (typing) return;
  if (e.key === 'Escape' && !$('#survey').hidden) { closeSurvey(); return; }
  if (e.key === 'q' || e.key === 'Q') snap(-SNAP_DEG);
  if (e.key === 'e' || e.key === 'E') snap(SNAP_DEG);
});

// ───── 좁은 화면 메뉴(사이드바) 접기·펴기
const sideToggle = $('#toggle-side');
sideToggle?.addEventListener('click', () => {
  const open = !$('#app').classList.contains('side-open');
  $('#app').classList.toggle('side-open', open);
  sideToggle.setAttribute('aria-expanded', String(open));
  sideToggle.textContent = open ? '메뉴 닫기' : '메뉴';
  if (open) {
    // 끈끈한 제목줄 높이만큼 비켜 스크롤해야 「방 만들기」 단추가 제목줄 밑에 숨지 않는다
    const side = $('.side');
    const titleH = $('.titlebar')?.offsetHeight || 0;
    if (side) window.scrollTo({ top: Math.max(0, side.getBoundingClientRect().top + window.scrollY - titleH - 12), behavior: 'smooth' });
  }
});

// ───── 시작
loadRooms();
setInterval(loadRooms, 5000);
// 체험 후속 입구(after.html)의 「30초 익명 질문지 열기」는 /?survey=1 로 들어온다
if (params.get('view') === 'survey' || params.get('survey') === '1') openSurvey();
if (IS_HOST) $('#host-panel').hidden = false;
if (ROOM && ROLE) {
  $('#t-room').textContent = ROOM;
  $('#t-role').textContent = ROLE_LABEL[ROLE] || ROLE;
  connect();
} else {
  $('#console').innerHTML = lobbyPanel();
  renderMade();
  stage.setZone('orbit');
  setBackdrop('comms');
}
setStageView('photo');
