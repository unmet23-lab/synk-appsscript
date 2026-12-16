// EXPERIENCE 현장 런처 대시보드: 앱 4종 상태, 원클릭 방 열기, 역할과 좌석별 QR 카드, 확대 모달, 인증서 안내, Ctrl+K 명령창.
// 외부 라이브러리와 외부 주소 호출 없이 이 런처 서버(/api/...)만 부른다.

const $ = (s) => document.querySelector(s);
const TOKEN_KEY = 'synk-launcher-operator-token';

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c.nodeType ? c : String(c));
  return el;
}
// 서버가 만든 SVG(우리 QR 생성기 결과)만 넣는다
function svgBox(cls, svg) { const d = h('div', { class: cls }); d.innerHTML = svg; return d; }

// QR 확대 모달과 명령창은 서로 다른 곳으로 초점을 돌려준다
const state = { status: null, room: null, pendingQuick: null, qrLastFocus: null, paletteLastFocus: null, snapshot: '' };

let toastTimer = null;
function toast(text, error = false) {
  const t = $('#toast');
  t.textContent = text;
  t.dataset.tone = error ? 'error' : 'info';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.textContent = ''; }, 5000);
}

async function getJson(path) {
  const res = await fetch(path, { cache: 'no-store' });
  let body = null;
  try { body = await res.json(); } catch { /* JSON이 아닌 응답 */ }
  if (!res.ok || !body) {
    const err = new Error(body?.message || `런처가 ${res.status} 응답을 보냈습니다.`);
    err.status = res.status;
    throw err;
  }
  return body;
}

// ───── 상태
async function refresh() {
  try {
    state.status = await getJson('/api/status');
    $('#conn').dataset.state = 'ok';
    $('#conn').textContent = '런처 연결됨';
  } catch {
    showDisconnected();
    return;
  }
  renderStatus();
}

// 런처에 닿지 않으면 아래 상태줄뿐 아니라 위 준비 배지와 앱 목록도 함께 끊김으로 바꾼다
function showDisconnected() {
  $('#conn').dataset.state = 'down';
  $('#conn').textContent = '런처에 닿지 않습니다. 런처 창이 켜져 있는지 확인해 주세요.';
  const ready = $('#ready');
  ready.dataset.state = 'down';
  ready.textContent = '연결 끊김';
  document.querySelectorAll('#apps .dot').forEach((d) => { d.dataset.on = 'false'; d.textContent = '확인 안 됨'; });
  // 다시 닿으면 같은 상태여도 목록을 새로 그린다
  state.snapshot = '';
}

function renderStatus() {
  const s = state.status;
  $('#sb-time').textContent = `확인 ${new Date().toLocaleTimeString('ko-KR', { hour12: false })}`;
  // 5초마다 같은 상태를 다시 그리면 초점과 글 고르기가 끊기므로, 바뀐 때만 그린다
  const snap = JSON.stringify(s);
  if (snap === state.snapshot) {
    // 상태는 같아도 인증서 QR을 아직 못 그렸으면 다시 해 본다
    if (!certShownFor && s.tls?.enabled) renderCert();
    return;
  }
  state.snapshot = snap;
  const ready = $('#ready');
  const running = s.apps.filter((a) => a.running).length;
  ready.dataset.state = s.readiness.ready ? 'ok' : running ? 'warn' : 'down';
  ready.textContent = s.readiness.ready ? '현장 준비 완료' : `확인할 것 ${s.readiness.checks.filter((c) => !c.ok).length}개`;

  $('#apps').replaceChildren(...s.apps.map((a) => h('li', {},
    h('span', { class: 'app-name', text: a.name }),
    h('span', { class: 'dot', 'data-on': String(a.running), text: a.running ? '실행 중' : '꺼짐' }),
    h('span', { class: 'app-meta mono', text: a.running ? `${a.protocol.toUpperCase()} ${a.port}${a.via === 'proxy' ? ' (런처 경유)' : ''}` : `포트 ${a.port ?? '없음'}` }),
    a.running ? h('div', { class: 'app-act' },
      h('a', { class: 'btn small', href: a.hostUrl, target: '_blank', rel: 'noopener', text: '진행자 화면' }),
      h('button', { type: 'button', class: 'btn small', 'aria-label': `${a.name} 입구 QR 코드 크게 보기`, onclick: () => openQrFromServer(a.lanUrl, `${a.name} 입구`, '') }, 'QR')) : null)));

  const net = $('#net');
  const rows = [
    ['공유기 주소', s.network.primaryLanIp || '찾지 못함'],
    ['다른 주소', s.network.lanIps.slice(1).join(', ') || '없음'],
    ['접속 방식', s.launcher.protocol.toUpperCase()],
    ['인증서 허용 주소', s.tls.enabled ? s.tls.sanIps.join(', ') : '없음 (HTTP)'],
  ];
  net.replaceChildren(...rows.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { class: 'mono', text: v })]));
  $('#checks').replaceChildren(...s.readiness.checks.map((c) => h('li', { 'data-ok': String(c.ok), text: c.label })));

  $('#sb-lan').textContent = s.launcher.lanUrl ? `대시보드 ${s.launcher.lanUrl}` : '';
  renderCert();
}

// 인증서 QR은 실제 SVG를 화면에 넣은 뒤에만 「그렸다」고 적는다(실패하면 다음 갱신 때 다시 그린다)
let certShownFor = '';
async function renderCert() {
  const s = state.status;
  if (!s.tls?.enabled) {
    certShownFor = '';
    $('#cert-url').textContent = 'HTTP로 실행 중이라 설치할 인증서가 없습니다. 보안 접속(HTTPS)으로 다시 켜 주세요.';
    $('#cert-fp').textContent = '없음';
    $('#cert-qr').replaceChildren();
    return;
  }
  $('#cert-fp').textContent = s.tls.certFingerprintSha256 || '확인 중';
  const lan = typeof s.launcher?.lanUrl === 'string' ? s.launcher.lanUrl : '';
  if (!lan) {
    certShownFor = '';
    $('#cert-url').textContent = '런처 주소를 아직 확인하지 못했습니다. 잠시 뒤 다시 보여 드립니다.';
    $('#cert-qr').replaceChildren();
    return;
  }
  const url = `${lan.replace(/\/$/, '')}${s.tls.downloadPath}`;
  $('#cert-url').replaceChildren(h('a', { href: s.tls.downloadPath, download: '', text: url }));
  if (certShownFor === url) return;
  const svg = await fetchQrSvg(url, '인증서 받기');
  if (!svg) return;
  $('#cert-qr').replaceChildren(svgBox('qr-svg', svg));
  certShownFor = url;
}

async function fetchQrSvg(url, label) {
  try {
    const res = await fetch(`/api/qr?text=${encodeURIComponent(url)}&label=${encodeURIComponent(label)}`, { cache: 'no-store' });
    if (!res.ok) return null;
    return await res.text();
  } catch { return null; }
}

// ───── 원클릭 방
async function quickRoom(app, teamSize) {
  state.pendingQuick = { app, teamSize };
  const headers = { 'Content-Type': 'application/json' };
  const token = sessionStorage.getItem(TOKEN_KEY);
  if (token) headers['x-operator-token'] = token;
  let res, body;
  try {
    res = await fetch('/api/quick-room', { method: 'POST', headers, body: JSON.stringify(teamSize ? { app, teamSize } : { app }) });
    body = await res.json();
  } catch {
    toast('런처에 닿지 못해 방을 열지 못했습니다. 공유기 연결을 확인해 주세요.', true);
    return;
  }
  if (res.status === 401) {
    $('#token-form').hidden = false;
    $('#token-input').focus();
    if (token) {
      // 키를 넣고도 막혔으면 넣은 키가 틀린 것이다. 틀린 키는 지워 다시 받는다
      sessionStorage.removeItem(TOKEN_KEY);
      toast('운영자 키가 맞지 않습니다. 다시 확인해 주세요.', true);
    } else {
      toast('이 기기에서 방을 열려면 운영자 키가 필요합니다.', true);
    }
    return;
  }
  if (!res.ok || !body?.ok) { toast(body?.message || '방을 열지 못했습니다.', true); return; }
  $('#token-form').hidden = true;
  state.room = body;
  renderRoom();
  toast(`${body.appName} 방 코드 ${body.roomCode}가 열렸습니다. QR 코드를 찍어 들어오게 해 주세요.`);
}

function renderRoom() {
  const r = state.room;
  const head = $('#room-head');
  head.hidden = false;
  head.replaceChildren(
    h('span', { class: 'room-code', text: r.roomCode }),
    h('span', { class: 'room-label', text: `${r.appName}${r.teamSize ? ` ${r.teamSize}인` : ''} 방 코드` }),
    h('a', { class: 'btn small', href: r.hostUrl, target: '_blank', rel: 'noopener', text: '진행자 화면 열기' }));
  $('#qr-grid').replaceChildren(...r.entries.map((e) => h('article', { class: 'qr-card' },
    h('h3', { text: e.label }),
    svgBox('qr-svg', e.qrSvg),
    h('p', { class: 'qr-url mono', text: e.url }),
    h('div', { class: 'qr-act' },
      h('button', { type: 'button', class: 'btn small primary', onclick: () => openQr({ title: e.label, code: r.roomCode, url: e.url, svg: e.qrSvg }) }, '크게 보기'),
      h('button', { type: 'button', class: 'btn small', onclick: () => copyText(e.url) }, '주소 복사')))));
}

document.querySelectorAll('[data-quick]').forEach((b) => b.addEventListener('click', () => quickRoom(b.dataset.quick, b.dataset.size ? Number(b.dataset.size) : undefined)));
$('#token-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('#token-input').value.trim();
  if (v.length < 16) { toast('운영자 키는 16자 이상입니다.', true); return; }
  sessionStorage.setItem(TOKEN_KEY, v);
  $('#token-input').value = '';
  if (state.pendingQuick) quickRoom(state.pendingQuick.app, state.pendingQuick.teamSize);
});

// ───── 복사
// 모달이 열려 있으면 뒤 화면이 inert라 상태줄 알림이 읽히지 않으므로, 모달 안 알림 줄에 바로 적는다
function copyNotice(text, error) {
  const inModal = !$('#qr-modal').hidden;
  if (inModal) {
    const st = $('#qr-modal-status');
    st.textContent = text;
    st.dataset.tone = error ? 'error' : 'info';
  } else toast(text, error);
}
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    copyNotice('주소를 복사했습니다.', false);
  } catch {
    // HTTP 현장망처럼 클립보드가 막힌 곳에서는 글을 골라 두어 Ctrl+C로 복사하게 한다
    const box = $('#qr-modal-url');
    if (!$('#qr-modal').hidden && box) {
      const range = document.createRange(); range.selectNodeContents(box);
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
    }
    copyNotice('이 기기에서는 자동 복사가 막혀 있습니다. 주소를 길게 눌러 복사해 주세요.', true);
  }
}

// ───── 확대 모달
function openQr({ title, code, url, svg }) {
  if (!$('#palette').hidden) closePalette({ restore: false });
  if ($('#qr-modal').hidden) state.qrLastFocus = document.activeElement;
  $('#qr-modal-status').textContent = '';
  $('#qr-modal-title').textContent = title;
  $('#qr-modal-svg').innerHTML = svg;
  $('#qr-modal-code').textContent = code || '';
  $('#qr-modal-url').textContent = url;
  $('#qr-modal').hidden = false;
  $('#app').inert = true;
  $('#qr-modal-close').focus();
}
async function openQrFromServer(url, title, code) {
  const svg = await fetchQrSvg(url, title);
  if (!svg) { toast('QR 코드를 만들지 못했습니다.', true); return; }
  openQr({ title, code, url, svg });
}
function closeQr({ restore = true } = {}) {
  if ($('#qr-modal').hidden) return;
  $('#qr-modal').hidden = true;
  $('#qr-modal-status').textContent = '';
  $('#app').inert = false;
  const back = state.qrLastFocus;
  state.qrLastFocus = null;
  if (restore && back?.isConnected) back.focus?.();
}
$('#qr-modal-close').addEventListener('click', closeQr);
$('#qr-modal-copy').addEventListener('click', () => copyText($('#qr-modal-url').textContent));

// ───── Ctrl+K 명령창
const commands = () => [
  { label: '궤도 04 2인 방 열고 QR 띄우기', run: () => quickRoom('orbit04', 2) },
  { label: '궤도 04 3인 방 열고 QR 띄우기', run: () => quickRoom('orbit04', 3) },
  { label: '궤도 04 4인 방 열고 QR 띄우기', run: () => quickRoom('orbit04', 4) },
  { label: '기억의 소풍 방 열고 QR 띄우기', run: () => quickRoom('rest_trip') },
  { label: '인증서 설치 안내 보기', run: () => { $('#cert-guide').scrollIntoView({ behavior: 'smooth' }); $('#cert-title').focus({ preventScroll: true }); } },
  { label: '상태 새로 보기', run: refresh },
  ...(state.status?.apps || []).filter((a) => a.running).map((a) => ({ label: `${a.name} 진행자 화면 열기`, run: () => window.open(a.hostUrl, '_blank', 'noopener') })),
];
let paletteIndex = 0;
function renderPalette() {
  const q = $('#palette-input').value.trim().toLowerCase();
  const list = commands().filter((c) => !q || c.label.toLowerCase().includes(q));
  paletteIndex = Math.min(paletteIndex, Math.max(0, list.length - 1));
  $('#palette-list').replaceChildren(...list.map((c, i) => h('li', {
    role: 'option', id: `cmd-${i}`, 'aria-selected': String(i === paletteIndex),
    onclick: () => runCommand(c),
  }, c.label)));
  $('#palette-input').setAttribute('aria-activedescendant', list.length ? `cmd-${paletteIndex}` : '');
  return list;
}
function openPalette() {
  // QR 확대 모달이 떠 있는 동안에는 명령창을 열지 않는다(모달 뒤에 숨은 창이 초점을 빼앗지 않게)
  if (!$('#qr-modal').hidden) return;
  state.paletteLastFocus = document.activeElement;
  $('#palette').hidden = false;
  $('#app').inert = true;
  $('#palette-input').value = '';
  paletteIndex = 0;
  renderPalette();
  $('#palette-input').focus();
}
function closePalette({ restore = true } = {}) {
  if ($('#palette').hidden) return;
  $('#palette').hidden = true;
  $('#app').inert = false;
  const back = state.paletteLastFocus;
  state.paletteLastFocus = null;
  if (restore && back?.isConnected) back.focus?.();
}
// 명령을 고르면 명령창과 열려 있는 QR 모달을 함께 닫고 실행한다
function runCommand(c) {
  closePalette();
  closeQr({ restore: false });
  c?.run();
}
$('#open-palette').addEventListener('click', openPalette);
$('#palette-input').addEventListener('input', () => { paletteIndex = 0; renderPalette(); });
$('#palette').addEventListener('click', (e) => { if (e.target === $('#palette')) closePalette(); });
$('#palette-input').addEventListener('keydown', (e) => {
  const list = renderPalette();
  if (e.key === 'ArrowDown') { e.preventDefault(); paletteIndex = (paletteIndex + 1) % Math.max(1, list.length); renderPalette(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); paletteIndex = (paletteIndex - 1 + list.length) % Math.max(1, list.length); renderPalette(); }
  else if (e.key === 'Enter') { e.preventDefault(); const c = list[paletteIndex]; if (c) runCommand(c); }
});
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (!$('#qr-modal').hidden) return; // QR 모달이 열려 있으면 명령창 단축키를 받지 않는다
    if ($('#palette').hidden) openPalette(); else closePalette();
    return;
  }
  if (e.key === 'Escape') {
    if (!$('#palette').hidden) closePalette();
    else if (!$('#qr-modal').hidden) closeQr();
  }
});

refresh();
setInterval(refresh, 5000);
