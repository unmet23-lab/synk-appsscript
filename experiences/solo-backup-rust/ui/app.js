// 업무 백업 0.7.0 화면 입구 — 상태를 받아(state-store.js) 모델로 바꾸고(screen-model.js) 그린다(screen-view.js). 구(orb.js)는 켜짐 · 도는 중만 맡는다.
// 화면 이름은 이 파일 안에만 있다(주소를 바꾸지 않는다 — 네이티브는 index.html 한 주소만 허락한다, protocol.rs local_url).
// 엔진에 아직 없는 기능의 단추는 「아직 준비 중」 한 줄만 띄우고 아무것도 보내지 않는다(QA 「가짜 상태로 그린 화면」).

import { createStore, failureText } from './state-store.js';
import { homeModel, startStep, restorePlace, afterUndo, moveJob, moveOpen, moveFrom, moveTakeList, moveVolumes, pickedSources, pathKey, moveLeft, moveRows,
  appsRows, appsOutcome, APPS_MAX, movedHere, movedApps, moveBigFolders, oldFolders, oldUp, scopeFailText, restNameProblem, maskProblem, AI_TOOL_ROWS, massTooBig, leftOutOf, rangeSkipText } from './screen-model.js';
import { renderScreen, drawer, heroOf, SCREENS, FAKE } from './screen-view.js';
import { codeTabOf, vaultCandidates, vaultPicked, vaultFailureText } from './vault-view.js';
import { createOrb } from './orb.js';
import { visibleText } from './banned-words.js';
import { josa } from './ko-format.js';

// 쪽 오류를 모아 둔다(tauri-driver 시험이 읽는다)
const errs = [];
addEventListener('error', (e) => errs.push(String(e.message || e).slice(0, 200)));
addEventListener('unhandledrejection', (e) => errs.push(String(e.reason?.message || e.reason).slice(0, 200)));

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const stage = $('#stage'), room = $('#room'), topR = $('#top-r'), hereS = $('#here-s'), seg = $('#seg'), segSr = $('#seg-sr'), noteBar = $('#note');
const drawerWrap = $('#drawer'), drawerPanel = $('#drawer-panel');
// SYNK 솔리오 안의 엔진 화면 자리(SOLIO_ONE_CLIENT.md 2.2): 그 자리의 preload가 내놓은 통로(bridge.js가 같은 것으로 window.backup을 만든다).
// 솔리오 띠가 방 이름 줄을 그리므로 머리 줄과 구는 숨기고(style.css), 낱말은 솔리오가 onOpen으로 넘기며, 닫기는 원클릭 판으로 돌아가기다
const solioHost = (() => { try { const h = window.synkBackupHost; return h && typeof h === 'object' ? h : null; } catch { return null; } })();
if (solioHost) document.documentElement.dataset.embedded = '1';

let lastHtml = '', screen = 'home', shownId = null, out = null, fixture = null, catalog = null, ui = { pick: 'same' }, noteTimer = 0, findTimer = 0, lit = false;
let failure = null, queued = null, closing = null, opener = null, lastDrawer = '', lastLive = '', retryTimer = 0, shownQuery = null;
// 솔리오가 낱말(settings · folders · devices · update)로 연 서랍. 손님이 그 서랍을 닫으면 엔진 화면도 닫고 원클릭 판으로 돌아간다(카본 workbackup-solio-one-ui-20261127 B1)
let drawerByTopic = false;
let prevJob = null;
// 쉬는 Wi-Fi · 가리는 낱말 칸에서 한글을 조합하는 중인지, 그동안 미룬 그리기가 있는지
let composing = false, composeWait = false;
// 창이 기억하는 개통 걸음(엔진 상태에 없는 것) — 로그인 기다림 · 기기가 다 참(LIMIT_DEVICES의 기기 목록) · 저장소가 이미 있음(REPO_EXISTS) ·
// Google 걸음 확인 · 계정의 기기 목록(devicesList). 되돌리기 미리 보기(restorePlan)는 undo에 둔다
let acct = { signing: false, limit: null, repoExists: false, googleAck: false, devices: null, devicesError: null, devicesBusy: false };
let undo = null;
// 창이 기억하는 옮겨 오기(엔진 moveState · moveDevices · movePreview · moveResult와 손님의 고름). 엔진 값을 아직 안 읽은 칸은 undefined다
let mv = null;
// 한 번만 읽는 것 — 그리기마다 부르면 실패나 BUSY가 그리기를 다시 부르며 돈다. 다시 읽을 때 그 열쇠를 지운다
const mvTried = new Set();
let mvRunning = false;
// 옛 PC 백업에서 꺼내기(조율 세션 793e0d6dc) — 고르는 중인 옛 PC 판의 자리 { from, folder, label, sub, level, error, code }와,
// 목록을 그 범위로 열 때의 요청(catalogScope { from, fromName, folder, label, sub }). 늦게 온 층 읽기는 oldSeq로 버린다
let old = null, catalogScope = null, oldSeq = 0;
// 프로그램 깔기(창 상태 move.reinstall)가 돌고 있었는지 — 끝나면 설정 되돌리기를 저절로 부른다(appsEnded)
let prevReinstall = false;
// 복구 코드 · 비상 복구 파일 · 비밀 열쇠 금고 · 토큰 제외 이어 하기의 창 기억(vault-view.js 머리말의 칸들). 복구 코드 글자는 여기에 두지 않는다
let vt = {};
// 복구 코드 입력 칸에 친 글 — 다시 그려도 남게 칸마다 둔다. 제출하는 순간과 다른 화면으로 옮길 때(go) 비운다
const CODE_INPUTS = ['code-exist', 'code-open-in', 'vault-code', 'vault-rcode'];
const typedCodes = {};
let prevCont = null, vaultScanSeq = 0;
// 단추가 보낸 호출 — 기다리는 동안과 보내는 동안 내내 둔다. 같은 호출이 또 오면 버린다(Fable FA1 · -c FA2)
const runningCalls = new Set();
function watchJobs(s) {
  if (!s) return;
  solioSetup(s);
  // 예약 백업 때문에 못 연 되살리기 목록은 그 일이 끝나면 저절로 연다(Fable F5)
  if (prevJob && !s.job && screen === 'restore' && catalog?.waiting) void openCatalog();
  // 하던 일 때문에 못 읽은 기기 목록은 그 일이 끝나면 다시 읽는다(Fable F2)
  if (prevJob && !s.job && acct.devicesError) { acct = { ...acct, devicesError: null }; if (!drawerWrap.hidden || screen === 'home') void loadDevices(); }
  // 넘긴 뒤 첫 백업 때문에 못 읽은 「프로그램과 설정」은 그 일이 끝나면 다시 읽는다 — 이 PC에 둔 꾸러미가 없으면 엔진이 저장소를 읽는다(E19)
  if (prevJob && !s.job && screen === 'move-apps' && ['JOB_BUSY', 'RUN_ACTIVE'].includes(mv?.apps?.listError)) void openApps();
  else if (prevJob && !s.job && (screen === 'move-apps' || screen === 'move-4') && mv?.apps?.checks === null) void loadChecks();
  // 「보호 시작」 작업이 처음 보일 때 지난 백업이 있었는지 기억한다 — 작업 도중 새 판이 저장돼도 진행 화면의 「첫 백업」 · 「백업」이
  // 바뀌지 않게(start3, Fable 다시 검수 F1)
  if (s.job?.kind === 'protect' && prevJob !== 'protect') acct = { ...acct, protectAfter: !!s.lastBackup?.at };
  prevJob = s.job?.kind || null;
  const moving = !!moveJob(s);
  if (mvRunning && !moving) { mv = { ...(mv || {}), state: undefined, result: undefined }; void moveEnded(); }
  else if (!mvRunning && moving && screen === 'home' && shownId === null) screen = 'move-2';
  mvRunning = moving;
  const ri = s.move?.reinstall || null, riRun = !!ri?.running;
  if (prevReinstall && !riRun && ri) void appsEnded(ri);
  prevReinstall = riRun;
  // 토큰 제외 이어 하기가 끝나면 그 화면에서 목록을 읽는다(상태에는 수만 온다)
  const cont = s.continuity?.status || null;
  if (cont !== prevCont && cont === 'done' && screen === 'continuity') void loadCont();
  prevCont = cont;
  // 금고를 켠 뒤 첫 상태가 오면 그 화면에서 담을 파일을 찾는다
  if (screen === 'vault' && s.mode === 'backup' && s.secretVaultEnabled === true && vt.scan === undefined && !vt.scanError && !vt.scanning) void loadVaultScan();
  const rs = s.account?.restore || null;
  if (rs) acct = { ...acct, lastRestore: rs, restoreEnded: null };
  else if (acct.lastRestore) acct = { ...acct, restoreEnded: acct.lastRestore, lastRestore: null };
}
// 상태 읽기가 실패하면 그 까닭을 첫 화면에 쓴다. 호출이 끝나면 밀려 있던 찾기를 잇는다(늦게 친 글이 버려지지 않게)
const store = createStore(window.backup, { onChange: (x) => { failure = x.failure; if (!fixture) watchJobs(x.state); paint(); if (!x.busy && queued) setTimeout(flushQuery, 0); } });
const orb = createOrb($('#orb'), $('#orb-btn'));

const state = () => (fixture ? fixture.state : store.state);
const now = () => (fixture ? fixture.now : Date.now());

/** 엔진에 아직 없는 기능의 화면 — 실제 상태에서는 열지 않고 「준비 중」 한 줄만 띄운다 */
const SOON = {};
const soon = (what) => note(what.startsWith('!') ? what.slice(1) : `${josa(what, '은/는')} 아직 준비 중입니다. 다음 업데이트에서 열립니다.`);

/** 실제 상태에서 아직 열 수 없는 화면이면 그 이름, 열 수 있으면 null — 되돌리기 미리 보기는 계정에 이은 PC에서만 연다 */
function notYet(to) {
  if (fixture || !to) return null;
  if (SOON[to]) return SOON[to];
  const s = state();
  // 복구 전용 연결도 되돌리기를 부른다(조율 세션 57c3d17e6) — 계정에 이어 백업을 연 PC면 연다
  if ((to === 'undo-1' || to === 'undo-2') && !(s?.account?.connected && s?.configured)) return '!사고 되돌리기는 Google 계정으로 시작한 PC에서 엽니다.';
  if (to === 'undo-3' && !s?.account?.restore) return '사고 되돌리기';
  if (to === 'lost' && !(s?.account?.connected && acct.lostTarget)) return '분실 신고';
  if (to === 'lost-2' && !s?.account?.connected) return '분실 신고';
  // 복구 코드와 비상 복구 파일은 Google로 시작해 백업하는 PC에서 만든다(워커 kitAccountReady · cloudBackupReady)
  if (to === 'code' && !(s?.configured && s.mode !== 'restore' && s.account?.connected)) return s?.configured && s.mode === 'restore' ? '!복구 코드는 백업하는 PC에서 만듭니다. 이 PC는 파일을 되살리기만 하는 연결입니다.' : '!아직 백업을 준비 중이라 복구 코드를 만들 수 없습니다. Google로 시작해 보호를 시작한 뒤 만들어 주세요.';
  if (to === 'vault' && !s?.configured) return '!비밀 열쇠 금고는 백업을 시작했거나 복구 코드로 백업을 연 뒤에 엽니다.';
  // 옮겨 오기는 계정의 백업을 되살리기 전용으로 연 새 PC에서 연다. 쓰는 PC의 「옛 PC 백업에서 꺼내기」는 다음 증분이다
  if (to === 'move-apps' && movedHere(s, mv?.state)) return null;
  if (/^move-([1-4]|apps)$/.test(to) && !moveOpen(s)) return s?.configured && s.mode !== 'restore' ? '옛 PC 백업에서 꺼내기' : '!이 PC로 옮겨 오기는 Google로 시작해 이 계정의 백업을 연 뒤에 엽니다.';
  return null;
}

function note(text, holdMs = 4200) {
  // Google 거절 글은 어느 단추에서 나든 다 읽을 만큼 둔다(Opus 대체 검수 F2)
  if (text === failureText('DENIED')) holdMs = Math.max(holdMs, 12000);
  noteBar.textContent = text; noteBar.classList.add('on');
  clearTimeout(noteTimer); noteTimer = setTimeout(() => noteBar.classList.remove('on'), holdMs);
}

/** 기본 화면이 첫 시작 · 첫 백업일 때는 그 화면으로 */
function resolve(id, s, model) {
  // 옮겨 오기가 도는 동안의 「어디에 놓을까요」는 진행 화면이다 — 도는 동안에는 미리 보기를 읽지 않는다
  if (id === 'move-1' && !fixture && moveJob(s)) return 'move-2';
  // 한꺼번에 지워짐 목록은 멈춤이 있는 동안만 — 「확인을 마침」 뒤나 다른 곳에서 풀렸으면 기본 화면으로
  if (id === 'mass-list' && !s?.massHold) return 'home';
  // 담지 못한 이름 목록도 그 이름이 있는 동안만
  if (id === 'left-out' && !(leftOutOf(s)?.count > 0)) return 'home';
  if (id !== 'home') return id;
  if (s?.job?.kind === 'protect') return 'start-3';
  if (model.id === 'start') return startStep(s) === 'signin' ? 'start-1' : 'start-2';
  // 「보호 시작」 · 「이어서 백업」의 답을 기다리는 동안은 엔진에 아직 작업이 없다. 클라우드 자리가 생긴 뒤 복구 정보를 맡기는 사이(약 20초)의
  // 엔진 상태는 복구 정보를 맡기다 멈춘 PC와 같아, 기본 화면이 「보호 시작이 중간에 멈췄습니다」를 잠깐 그렸다(T13 11-25 유호님 캡처).
  // 그동안은 진행 순서를 보인다(start3이 누른 단추로 글을 가른다). 실패하면 호출이 끝나 보호 범위 화면으로 돌아간다
  if (runningCalls.has('startProtection') || runningCalls.has('continueBackup')) return 'start-3';
  return 'home';
}

function fillBars(root, animate) {
  for (const el of $$('[data-pct]', root)) {
    const v = `${Math.max(0, Math.min(100, Number(el.dataset.pct) || 0))}%`;
    const prop = el.classList.contains('b') ? 'height' : 'width';
    if (animate) { el.style[prop] = '0'; requestAnimationFrame(() => requestAnimationFrame(() => { el.style[prop] = v; })); } else el.style[prop] = v;
  }
}

/**
 * 한꺼번에 지워지기 전 판에서 받은 폴더를 모은다(다시 검수 -b 2) — 결과(lastRestore.mass)가 새로 올 때마다 그 결과의 범위를 더한다.
 * 범위는 엔진이 적었으면(E31 folder · sub) 그것, 아니면 이 창이 그 결과보다 먼저 보낸 마지막 호출(massSent)이다. 되살리기는 한 번에 하나만 돈다
 */
/** 멈춘 뒤 100만 개를 넘어 받지 못한 한 폴더를 모은다(mass -d FA1) — 엔진은 다음 되살리기가 끝나면 실패 칸을 지운다 */
function noteMassBig(s) {
  const mh = s?.massHold, big = massTooBig(s, acct.massSent);
  if (!mh || !big) return;
  const b = acct.massBig?.beforeId === mh.beforeId ? acct.massBig : { beforeId: mh.beforeId, folders: [] };
  if (!b.folders.includes(big)) acct = { ...acct, massBig: { ...b, folders: [...b.folders, big] } };
}
function noteMassGot(s) {
  const mh = s?.massHold, lr = s?.lastRestore;
  if (!mh || !lr?.mass || lr.mass.beforeId !== mh.beforeId) return;
  const at = Date.parse(lr.at), sent = acct.massSent, eng = Object.prototype.hasOwnProperty.call(lr.mass, 'folder');
  if (!Number.isFinite(at) || (!eng && (!sent || sent.beforeId !== mh.beforeId || at < sent.at))) return;
  const g = acct.massGot?.beforeId === mh.beforeId ? acct.massGot : { beforeId: mh.beforeId, all: false, folders: [], seen: null };
  if (g.seen === lr.at) return;
  if (eng && typeof lr.mass.sub === 'string' && lr.mass.sub) { acct = { ...acct, massGot: { ...g, seen: lr.at } }; return; }
  const folder = eng ? (typeof lr.mass.folder === 'string' && lr.mass.folder ? lr.mass.folder : null) : sent.folder || null;
  acct = { ...acct, massGot: { ...g, seen: lr.at, all: g.all || folder === null, folders: folder && !g.folders.includes(folder) ? [...g.folders, folder] : g.folders } };
}
function paint() {
  const s = state();
  if (!s) {
    const say = failure ? failureText(failure) : '상태를 읽는 중입니다';
    const html = `<div class="in"><p class="kick"><i class="dot" aria-hidden="true"></i>${say}</p></div>`;
    if (lastHtml !== html) { room.innerHTML = html; lastHtml = html; }
    paintChrome(null, null, 'home');
    return;
  }
  if (screen === 'undo-3' && s?.account?.restore?.state === 'failed' && s.account.restore.jobId) acct.undoSeen = s.account.restore.jobId;
  if (!fixture) { noteMassBig(s); noteMassGot(s); }
  const model = homeModel(s, { now: now(), undoSeen: acct.undoSeen || null, move: mv?.state || null, result: mv?.result || null, checks: mv?.apps?.checks,
    place: ui.place, sentDefaultAt: ui.sentDefaultAt, massAsk: ui.massAsk || null, massSent: acct.massSent || null, massGot: acct.massGot || null, massBig: acct.massBig || null });
  // 한 번 더 묻던 것은 그 화면(한꺼번에 지워짐)이 보일 때만 산다 — 백업이 도는 사이 사라졌다가 끝난 뒤 저절로 다시 뜨지 않게
  if (ui.massAsk && model.id !== 'home-mass') ui = { ...ui, massAsk: null };
  const id = resolve(screen, s, model);
  if ((screen === 'mass-list' || screen === 'left-out') && id === 'home') screen = 'home';
  if (!fixture) prepare(id, s);
  out = renderScreen(id, { state: s, model, now: now(), catalog, ui, acct, undo, mv, old, vt, fake: !!fixture });
  stage.dataset.tone = out.tone; stage.dataset.kind = out.kind; stage.dataset.screen = id;
  orb.setBusy(!!s.job);
  hereS.textContent = out.here || '';
  seg.innerHTML = out.seg ? Array.from({ length: out.seg[1] }, (_, i) => `<i class="${i < out.seg[0] ? 'on' : ''}"></i>`).join('') : '';
  segSr.textContent = out.seg ? `${out.seg[1]}걸음 가운데 ${out.seg[0]}` : '';
  topR.innerHTML = out.top.map((t) => `<button class="tbtn" type="button" data-act="${t.id}">${t.label}</button>`).join('');
  const fresh = id !== shownId;
  // 같은 화면을 다시 그릴 때는 찾기 칸의 글과 커서, 목록의 스크롤, 포커스가 있던 단추나 줄을 지킨다(Fable F4 · F7)
  const active = document.activeElement, inRoom = active && room.contains(active);
  const key = inRoom ? focusKey(active) : null;
  const caret = active?.tagName === 'INPUT' && active.type !== 'checkbox' ? [active.selectionStart, active.selectionEnd] : null;
  // 한글을 조합하는 칸이 있으면 갈아 끼우지 않는다 — 조합이 끝나면(compositionend) 다시 그린다(Opus 대체 검수 F3)
  const hold = composing && inRoom && active?.tagName === 'INPUT';
  const typed = active?.id === 'find' ? active.value : null;
  const sameList = id === 'restore' ? (catalog?.query ?? null) === shownQuery : !fresh;
  const filesTop = sameList ? [...room.querySelectorAll('.files')].map((e) => e.scrollTop) : [], roomTop = room.scrollTop;
  shownQuery = id === 'restore' ? (catalog?.query ?? null) : null;
  if (fresh) { stage.classList.remove('shown'); room.scrollTop = 0; }
  if (lastHtml !== out.html && hold) composeWait = true;
  else if (lastHtml !== out.html) {
    room.innerHTML = out.html; lastHtml = out.html; fillBars(room, fresh);
    for (const [id, k] of [['rest-in', 'restDraft'], ['mask-in', 'maskDraft']]) { const el = room.querySelector(`#${id}`); if (el && ui[k]) el.value = ui[k]; }
    for (const id of CODE_INPUTS) { const el = room.querySelector(`#${id}`); if (el && typedCodes[id]) el.value = typedCodes[id]; }
    if (!fresh) { room.querySelectorAll('.files').forEach((e, i) => { e.scrollTop = filesTop[i] || 0; }); room.scrollTop = roomTop; }
  }
  if (key && !hold) { const el = room.querySelector(key); if (el) { if (typed !== null) el.value = typed; el.focus({ preventScroll: true }); if (caret) el.setSelectionRange(...caret); } }
  const live = out.kind === 'home' ? `${model.kick}. ${model.title}` : out.here || '';
  if (live !== lastLive) { lastLive = live; $('#live').textContent = live; }
  if (fresh) {
    shownId = id;
    void room.offsetWidth; stage.classList.add('shown');
    if (!lit) { lit = true; orb.lightUp(); }
  }
  if (!drawerWrap.hidden) {
    const d = drawer(s, { devices: acct.devices, devicesError: acct.devicesError, now: now(), moved: movedApps(s, mv?.state, mv?.apps?.checks) });
    if (d !== lastDrawer) {
      // 기기 목록이 늦게 와 서랍을 다시 그려도 키보드 포커스를 그 단추에 둔다(카본 A7)
      const a = document.activeElement, k = a && drawerPanel.contains(a) && a !== drawerPanel ? focusKey(a) : null;
      lastDrawer = d; drawerPanel.innerHTML = d;
      if (k) drawerPanel.querySelector(k)?.focus({ preventScroll: true });
    }
  }
  chromeModel = model; paintChrome(s, model, id);
}

/* ── 창의 틀: 왼쪽 메뉴 · 아래 상태줄 · 찾기와 명령(Ctrl K) ─────────────────────────
   화면 안의 단추(data-act)와 겹치지 않게 메뉴와 명령창은 data-nav · data-cmd로만 움직이고, 가는 길은 화면 단추와 같은
   run · go · openTopic · openDrawer를 그대로 부른다(엔진 호출도 같은 줄을 탄다). 솔리오 안에서는 솔리오가 틀을 그리므로 숨긴다 */
const side = $('#side'), sbar = $('#sbar'), cmdk = $('#cmdk'), cmdkQ = $('#cmdk-q'), cmdkList = $('#cmdk-list');
const SVG = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true">${d}</svg>`;
const ICON = {
  home: SVG('<path d="M8 1.9 2.6 4v3.9c0 3.1 2.2 5.3 5.4 6.2 3.2-.9 5.4-3.1 5.4-6.2V4z"/><path d="m5.6 8 1.7 1.7 3.1-3.2"/>'),
  start: SVG('<path d="M8 3v10M3 8h10"/>'),
  restore: SVG('<path d="M2.7 8a5.3 5.3 0 1 0 1.6-3.8"/><path d="M2.6 2.4v2.9h2.9"/><path d="M8 5.1v3.1l2.1 1.3"/>'),
  ai: SVG('<path d="M2.6 3.2h10.8v7.3H7.6l-3 2.4v-2.4h-2z"/><path d="M5.6 6.9h.1M8 6.9h.1M10.4 6.9h.1"/>'),
  undo: SVG('<path d="M5.4 3.4 2.6 6.2 5.4 9"/><path d="M2.6 6.2h7.1a3.4 3.4 0 0 1 0 6.8H6.5"/>'),
  move: SVG('<rect x="3" y="3" width="10" height="7" rx="1"/><path d="M1.8 12.8h12.4M6.4 6.5h3.4M8.6 5.1l1.4 1.4-1.4 1.4"/>'),
  drawer: SVG('<path d="M2.5 4.5h6.2M11.6 4.5h1.9M2.5 11.5h1.9M7.3 11.5h6.2"/><circle cx="10.1" cy="4.5" r="1.5"/><circle cx="5.9" cy="11.5" r="1.5"/>'),
  backup: SVG('<path d="M8 12.6V4.4M5 7.2l3-2.9 3 2.9"/><path d="M3 13.6h10"/>'),
  folder: SVG('<path d="M2.5 4.2h4l1.3 1.4h5.7v6.9h-11z"/><path d="M8 7.6v3.2M6.4 9.2h3.2"/>'),
  key: SVG('<circle cx="5.4" cy="10.6" r="2.6"/><path d="m7.3 8.7 5.4-5.4M10.9 5.1l1.5 1.5"/>'),
};
const TONE_WORD = { ok: '정상', warn: '확인 필요', bad: '문제 있음', run: '백업 중' };
// 백업을 쉬거나 되살리기만 하는 PC의 상태 낱말. 본문과 상태줄이 같은 사실을 말하게 화면 이름마다 하나씩 둔다
const REST_WORD = { 'home-moved': '백업 쉬는 중', 'home-move-done': '옮겨 오기 끝', 'home-continue': '이어서 백업할 차례', 'home-restore-read': '되살리기만 함', 'home-restore-only': '되살리기만 함' };
/** 상태줄의 낱말 하나. 도는 일은 그 일의 이름으로 부른다(되살리기나 점검을 백업이라 하지 않는다) */
function statusWord(s, model) {
  if (!s.configured && !model?.progress) return '설정 전';
  if (model?.tone === 'run') { const name = model.progress?.label || ''; return !name || /백업$/.test(name) ? '백업 중' : `${name} 중`; }
  return TONE_WORD[model?.tone] || REST_WORD[model?.id] || '확인 중';
}
const pcRole = (s) => (!s.configured ? '아직 설정 전' : s.movedTo ? '백업을 넘긴 PC' : s.mode === 'restore' ? '되살리기만 하는 PC' : '백업하는 PC');
const canAi = (s) => Boolean(s?.configured && s?.aiWork && (s.mode === 'backup' || s.mode === 'restore'));
/** 메뉴 칸 — 처음 설치한 PC는 「시작하기」와 설정만 둔다. 단축키는 위에서부터 Ctrl 1, 2, 3 */
function navItems(s) {
  if (!s) return [];
  if (!s.configured) return [{ k: 'home', label: '시작하기', icon: 'start' }];
  const list = [{ k: 'home', label: '백업 상태', icon: 'home' }, { k: 'restore', label: '파일 되살리기', short: '되살리기', icon: 'restore' }];
  if (canAi(s)) list.push({ k: 'ai-work', label: 'AI 작업', icon: 'ai' });
  if (s.account?.connected) list.push({ k: 'undo-1', label: '사고 되돌리기', short: '되돌리기', icon: 'undo' });
  list.push({ k: 'move', label: '새 PC로 옮겨 오기', short: '옮겨 오기', icon: 'move' });
  return list.map((x, i) => ({ ...x, key: String(i + 1) }));
}
/** 지금 화면이 메뉴의 어느 칸에 속하는지 — 설정 서랍에서 여는 화면은 「설정」 */
function navOf(id) {
  if (!drawerWrap.hidden) return 'drawer';
  if (id === 'restore') return 'restore';
  if (id === 'ai-work') return 'ai-work';
  if (/^undo-/.test(id)) return 'undo-1';
  if (/^move-/.test(id) || id === 'restore-old') return 'move';
  if (/^(code|code-open|vault|continuity|rest-net|ai-tools|space-free|range-edit|lost|lost-2)$/.test(id)) return 'drawer';
  return 'home';
}
let lastSide = '', lastSbar = '', chromeModel = null;
/** 서랍을 열고 닫을 때 메뉴의 고른 칸만 다시 맞춘다 */
const rechrome = () => paintChrome(state(), chromeModel, shownId || 'home');
function paintChrome(s, model, id) {
  if (solioHost) return;
  const cur = navOf(id), tone = model ? (TONE_WORD[model.tone] ? model.tone : '') : '';
  const nav = (x) => `<button class="nav" type="button" data-nav="${x.k}"${x.key ? ` aria-keyshortcuts="Control+${x.key}"` : ''}>${ICON[x.icon]}<span class="lb">${x.short ? `<span class="lf">${x.label.slice(0, -x.short.length)}</span>${x.short}` : x.label}</span>${x.k === 'home' && tone ? `<i class="dot ${tone}" aria-hidden="true"></i>` : x.key ? `<kbd>Ctrl ${x.key}</kbd>` : ''}</button>`;
  const who = s ? `<p class="who-s"><b>${esc(s.device || '이 PC')}</b>${pcRole(s)}</p>` : '';
  const sideHtml = s ? `<p class="grp">업무 백업</p>${navItems(s).map(nav).join('')}<div class="end">${who}${nav({ k: 'drawer', label: '설정', icon: 'drawer' })}</div>` : '';
  if (sideHtml !== lastSide) {
    const a = document.activeElement, k = a && side.contains(a) ? a.dataset.nav : null;
    side.innerHTML = sideHtml; lastSide = sideHtml;
    if (k) side.querySelector(`[data-nav="${CSS.escape(k)}"]`)?.focus({ preventScroll: true });
  }
  // 고른 칸은 그 자리에서 바꾼다 — 단추를 다시 만들지 않아 서랍을 연 단추로 포커스가 돌아온다
  for (const b of side.querySelectorAll('[data-nav]')) { if (b.dataset.nav === cur) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  // 상태줄 — 낱말 하나(statusWord), 마지막 백업, 다음 확인, 도는 일
  const head = model?.evidence?.head || [];
  // 본문이 큰 시각으로 「마지막 백업」을 세운 화면만 같은 이름을 쓴다 — 그 밖에는 확인서 줄과 같은 「마지막 확인」
  const lastK = model && heroOf(model) ? '마지막 백업' : '마지막 확인', lastV = String(head[0]?.v || '').split(' · ')[0], nextV = head.find((x) => x.k === '다음 확인')?.v || '';
  const pct = model?.progress && model.progress.percent !== null && model.progress.percent !== undefined ? Number(model.progress.percent) : null;
  const items = s ? [
    `<span class="it${tone === 'bad' ? ' bad' : ''}"><i class="dot ${tone}" aria-hidden="true"></i><b>${esc(statusWord(s, model))}</b></span>`,
    lastV ? `<span class="it">${lastK} <b>${esc(lastV)}</b></span>` : '',
    nextV ? `<span class="it nx">다음 확인 ${esc(nextV)}</span>` : '',
    pct !== null ? `<span class="it"><span class="mini"><i data-pct="${pct}"></i></span>${pct}%</span>` : '',
    '<span class="sp"></span>',
    '<button type="button" data-sb="cmdk" aria-label="찾기와 명령 열기">찾기와 명령 <kbd>Ctrl K</kbd></button>',
  ].join('') : '';
  if (items !== lastSbar) { sbar.innerHTML = items; lastSbar = items; fillBars(sbar, false); }
}
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** 메뉴 한 칸으로 간다 — 화면 단추와 같은 길(설정 서랍 · 옮겨 오기 낱말 · 열 수 없는 화면의 「준비 중」) */
function navTo(k) {
  if (k === 'drawer') { if (drawerWrap.hidden) openDrawer(side.querySelector('[data-nav="drawer"]')); else dismissDrawer(); return; }
  closeDrawer();
  if (k === 'move') { openTopic('move'); return; }
  // 이미 되살리기 목록이면 찾던 글과 고른 파일을 지킨다. 옛 PC 판을 보고 있었거나 목록을 열지 못했을 때만 이 PC 목록을 새로 연다
  if (k === 'restore' && screen === 'restore' && !fixture) {
    if (catalogScope || catalog?.error) { catalogScope = null; void openCatalog(); } else room.focus({ preventScroll: true });
    return;
  }
  void run({ id: k, to: k });
}
side.addEventListener('click', (e) => { const b = e.target.closest('[data-nav]'); if (b) navTo(b.dataset.nav); });
sbar.addEventListener('click', (e) => { if (e.target.closest('[data-sb="cmdk"]')) openCmdk(); });
$('#kbar').addEventListener('click', () => openCmdk());

/** 명령창의 줄 — 메뉴 칸 전부와 자주 쓰는 할 일. 그때 쓸 수 없는 것은 넣지 않는다 */
function cmdkItems() {
  const s = state(); if (!s) return [];
  const out = navItems(s).map((x) => ({ id: `nav:${x.k}`, label: x.label, icon: x.icon, grp: '이동', kbd: x.key ? `Ctrl ${x.key}` : '', go: () => navTo(x.k) }));
  out.push({ id: 'nav:drawer', label: '설정 열기', icon: 'drawer', grp: '이동', go: () => { if (drawerWrap.hidden) openDrawer(); } });
  if (s.configured && s.mode === 'backup' && !s.readOnly) {
    // 「지금 백업」은 상태 화면이 그 단추를 주는 때에만 — 도는 중이거나 대량 삭제, 분실을 먼저 확인할 때는 넣지 않는다
    const now = !s.job && chromeModel && (chromeModel.tone === 'ok' || chromeModel.actions?.some((a) => a.call === 'backupNow'));
    if (now) out.push({ id: 'do:backup', label: '지금 백업', icon: 'backup', grp: '할 일', go: () => run({ id: 'backup', call: 'backupNow' }) });
    out.push({ id: 'do:add', label: '지킬 폴더 더하기', icon: 'folder', grp: '할 일', go: () => run({ id: 'add', call: 'addSources' }) });
  }
  if (s.configured) {
    out.push({ id: 'do:code', label: '복구 코드', icon: 'key', grp: '설정', go: () => { closeDrawer(); void run({ id: 'code', to: 'code' }); } });
    out.push({ id: 'do:vault', label: '비밀 열쇠 금고', icon: 'key', grp: '설정', go: () => { closeDrawer(); void run({ id: 'vault', to: 'vault' }); } });
  }
  return out;
}
let cmdkSel = 0, cmdkBack = null, cmdkShown = [];
function drawCmdk() {
  const q = cmdkQ.value.trim().toLowerCase().replace(/\s+/g, '');
  cmdkShown = cmdkItems().filter((x) => !q || x.label.toLowerCase().replace(/\s+/g, '').includes(q) || x.grp.replace(/\s+/g, '').includes(q));
  cmdkSel = Math.min(cmdkSel, Math.max(0, cmdkShown.length - 1));
  let grp = '';
  cmdkList.innerHTML = cmdkShown.length ? cmdkShown.map((x, i) => {
    const g = x.grp !== grp ? `<li class="grp" role="presentation">${x.grp}</li>` : ''; grp = x.grp;
    return `${g}<li role="presentation"><button class="opt" type="button" role="option" id="cmdk-${i}" data-cmd="${i}" aria-selected="${i === cmdkSel}" tabindex="-1">${ICON[x.icon] || ''}<span class="lb">${esc(x.label)}</span>${x.kbd ? `<kbd>${x.kbd}</kbd>` : ''}</button></li>`;
  }).join('') : '<li class="none" role="presentation">맞는 것이 없습니다. 다른 낱말로 찾아 보세요.</li>';
  cmdkQ.setAttribute('aria-activedescendant', cmdkShown.length ? `cmdk-${cmdkSel}` : '');
  cmdkList.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
}
function openCmdk() {
  if (solioHost || !cmdk.hidden || !state()) return;
  cmdkBack = document.activeElement !== document.body ? document.activeElement : null;
  cmdkQ.value = ''; cmdkSel = 0; drawCmdk(); cmdk.hidden = false;
  for (const el of [$('header.top'), side, room, sbar, drawerWrap]) el.inert = true;
  cmdkQ.focus();
}
function closeCmdk(refocus = true) {
  if (cmdk.hidden) return;
  cmdk.hidden = true;
  drawerWrap.inert = false;
  for (const el of behind()) el.inert = !drawerWrap.hidden;
  const back = cmdkBack; cmdkBack = null;
  if (refocus) (back && back.isConnected ? back : drawerWrap.hidden ? room : drawerPanel).focus({ preventScroll: true });
}
function runCmdk(i) {
  const x = cmdkShown[i]; if (!x) return;
  closeCmdk(); x.go(); // 먼저 원래 자리로 포커스를 돌려야 서랍이 숨은 입력 칸을 돌아갈 자리로 기억하지 않는다
}
cmdkQ.addEventListener('input', () => { cmdkSel = 0; drawCmdk(); });
cmdkList.addEventListener('click', (e) => { const b = e.target.closest('[data-cmd]'); if (b) runCmdk(Number(b.dataset.cmd)); });
cmdkList.addEventListener('mousemove', (e) => { const b = e.target.closest('[data-cmd]'); if (b && Number(b.dataset.cmd) !== cmdkSel) { cmdkSel = Number(b.dataset.cmd); drawCmdk(); } });
$('#cmdk-dim').addEventListener('click', () => closeCmdk());
cmdkQ.addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = cmdkShown.length; if (n) { cmdkSel = (cmdkSel + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; drawCmdk(); } }
  else if (e.key === 'Enter') { e.preventDefault(); runCmdk(cmdkSel); }
});

/** 다시 그린 뒤 같은 요소를 찾을 열쇠(id · 고른 줄 · 단추 · 고르는 칸) */
function focusKey(el) {
  const q = (k, v) => `[${k}="${CSS.escape(v)}"]`;
  if (el.id) return `#${CSS.escape(el.id)}`;
  if (el.dataset?.file) return q('data-file', el.dataset.file);
  if (el.dataset?.cand) return q('data-cand', el.dataset.cand);
  if (el.dataset?.snap) return q('data-snap', el.dataset.snap);
  if (el.dataset?.pick) return q('data-pick', el.dataset.pick);
  if (el.dataset?.path) return q('data-path', el.dataset.path); // 서랍의 폴더 「빼기」는 같은 data-act가 여럿이다
  // 옮겨 오기의 자리 고르기 · 옛 PC · 지킬 폴더도 같은 data-act가 여럿이다
  if (el.dataset?.mode) return `${q('data-folder', el.dataset.folder || '')}${q('data-mode', el.dataset.mode)}`;
  if (el.dataset?.from) return q('data-from', el.dataset.from);
  if (el.dataset?.name) return q('data-name', el.dataset.name);
  if (el.dataset?.folder) return `${q('data-act', el.dataset.act || '')}${q('data-folder', el.dataset.folder)}`;
  if (el.dataset?.root) return q('data-root', el.dataset.root);
  // 같은 줄의 고르는 단추와 페이지 단추는 data-app이 같다 — 페이지 단추는 종류까지, 고르는 단추는 data-act까지 본다(Fable F2)
  if (el.dataset?.app && el.dataset.kind) return `${q('data-app', el.dataset.app)}${q('data-kind', el.dataset.kind)}`;
  if (el.dataset?.app) return `${q('data-act', el.dataset.act || '')}${q('data-app', el.dataset.app)}`;
  if (el.dataset?.check) return q('data-check', el.dataset.check);
  if (el.dataset?.device) return q('data-device', el.dataset.device);
  if (el.dataset?.tool) return q('data-tool', el.dataset.tool);
  if (el.dataset?.act) return q('data-act', el.dataset.act);
  return null;
}

function go(id, scope = null) {
  if (id !== 'restore' && screen === 'restore') { closeCatalog(); ui = { ...ui, confirmAll: false }; }
  vaultLeave(id);
  if (ui.massAsk && id !== screen) ui = { ...ui, massAsk: null };
  // 목록을 옛 PC 판의 범위로 여는 것은 「이 폴더 열기」로 들어올 때뿐이다 — 다른 길로 「파일 되살리기」에 오면 이 PC의 판을 연다
  if (id !== 'restore' || screen !== 'restore') catalogScope = id === 'restore' ? scope : null;
  // 옛 PC 판의 고름은 그 두 화면 사이에서만 지킨다
  if (id !== 'restore' && id !== 'restore-old') { old = null; oldSeq++; }
  // 옛 기기 이름을 못 읽었으면 이 두 화면에 올 때 한 번 더 읽는다(Opus 대체 검수 F5)
  if ((id === 'restore' || id === 'restore-old') && acct.devicesError && !acct.devicesBusy) { acct = { ...acct, devicesError: null, devices: null }; mvTried.delete('names'); }
  screen = SCREENS.includes(id) ? id : 'home';
  // 쉬는 Wi-Fi는 들어올 때마다 지금 Wi-Fi 이름을, AI 도구는 이어 온 도구 목록을 다시 읽는다(창 상태에는 창을 연 때 읽은 것만 있다)
  if (!fixture && screen === 'rest-net') void loadWifi();
  if (!fixture && screen === 'ai-tools') void loadAiTools();
  if (!fixture && screen === 'space-free') void loadSpaceFree();
  if (!fixture && screen === 'range-edit') rangeFindOnEnter();
  if (screen !== 'home') acct = { ...acct, solioNoMove: false, solioBox: null };
  if (screen === 'restore') openCatalog();
  // 되돌리기 화면을 떠나면 찾은 시각을 버린다 — 다시 들어오면 새로 찾는다(서버가 5분 동안 같은 답을 준다)
  if (!screen.startsWith('undo-')) undo = null;
  // 결과 없이 넘기기(옮겨 오기를 그만둠)는 그 화면에서만 — 넘기기를 떠나면 옮겨 온 결과로 돌아간다
  if (mv?.quit && screen !== 'move-4') mv = { ...mv, quit: false };
  if ((screen === 'move-apps' || screen === 'move-4') && mv?.apps?.checks === null) mvTried.delete('apps-checks');
  // 하던 일 때문에 못 읽은 목록은 그 일이 끝난 뒤 들어오면 다시 읽는다(Fable F3 — 일이 끝나는 순간 다른 화면에 있었으면 다시 읽지 않았다)
  if (screen === 'move-apps' && ['JOB_BUSY', 'RUN_ACTIVE'].includes(mv?.apps?.listError) && !state()?.job) mvTried.delete('apps');
  // 넘긴 PC에서 옮겨 오기 상태를 못 읽었으면 기본 화면에 올 때 한 번 더 읽는다(Fable FA3)
  if (screen === 'home' && mv?.stateFailed && !fixture && backingPC(state())) { mv = { ...mv, state: undefined, stateFailed: false }; mvTried.delete('state'); }
  if (screen === 'undo-1' && !fixture && !undo?.value && !undo?.loading) void loadPlan();
  if (!fixture && screen === 'vault' && state()?.mode === 'backup' && state()?.secretVaultEnabled === true) void loadVaultScan();
  if (!fixture && screen === 'continuity') void contEnter();
  paint();
  room.focus({ preventScroll: true });
}

/**
 * 폴더 자동 추천(range-edit, 12-07)에 들어올 때마다 이 PC를 다시 찾는다 — 마지막으로 찾은 지 하루가 안 됐어도 그사이 만든 업무 폴더가 빠지지 않게(GPT GA9).
 * 찾는 중이면 겹쳐 부르지 않는다. 되살리기만 하는 PC는 찾지 않고, 범위가 없으면 그 까닭을 적어 「찾고 있습니다」에 갇히지 않게 한다.
 * 창의 호출 줄이 바쁘면 잠깐 기다렸다 한 번 보낸다
 */
function rangeFindOnEnter() {
  const s = state(), r = s?.range;
  acct = { ...acct, rangeError: null };
  if (r?.status === 'scanning') return;
  if (s?.readOnly || s?.mode === 'restore') return;
  // 찾기를 부르지 못하면(창이 계속 바쁨 · 읽기 전용 · 거절) 그 까닭을 적어 「찾고 있습니다」에 갇히지 않게 한다(Fable 설계 검토 P1 #9)
  const fail = (code) => { acct = { ...acct, rangeError: code || 'FAILED' }; if (screen === 'range-edit') paint(); };
  void (async () => {
    if (store.busy && !(await untilFree(15000))) return fail('JOB_BUSY');
    if (screen !== 'range-edit') return;
    const res = await store.call('rangeFind');
    if (!res.ok) return fail(res.code);
    acct = { ...acct, rangeError: null };
    if (screen === 'range-edit') paint();
  })().catch(() => fail('FAILED'));
}

/* ── 개통(engine/src/account.cjs) ── */
/** 이 PC가 계정의 백업을 하는 연결인지 — 넘긴 PC가 그렇다 */
const backingPC = (s) => !!(s?.configured && s.mode !== 'restore' && s.account?.connected);
/** 그 화면이 엔진에서 먼저 읽을 것 — 보호 범위는 b2 프로필의 고른 폴더를, 다른 PC가 쓰는 계정은 기기 목록을 */
function prepare(id, s) {
  // 한 번만 시도한다 — 그리기마다 부르면 실패나 BUSY가 그리기를 다시 부르며 돈다
  if (id === 'start-2' && startStep(s) === 'scope' && s.profile !== 'b2' && !acct.switchTried) {
    acct.switchTried = true; setTimeout(() => void store.call('selectProfile', 'b2'), 0);
  }
  if (id === 'start-2' && startStep(s) === 'read' && acct.devices === null && !acct.devicesError && !acct.devicesBusy) setTimeout(() => void loadDevices(), 0);
  // 넘긴 PC(이 PC가 계정의 백업을 하는 연결) — 옮겨 온 결과가 있으면 「프로그램과 설정」을 연다(E19). 기본 화면 줄과 서랍 줄을 그리려고
  // moveState를 한 번 읽고, 그 화면에서는 목록과 체크 목록을 읽는다(Fable F1 — 앞서는 복구 전용 PC가 아니면 여기서 돌아가 읽지 않았다)
  if (id === 'restore-old' && !old?.folder && mv?.result === undefined) mvOnce('result', loadMoveResult);
  // 옛 기기 이름(「작업 노트북」)은 계정의 기기 목록에서 온다 — 기본 화면이나 「파일 되살리기」로 들어오면 아직 안 읽었을 수 있다(카본 A1)
  if ((id === 'restore-old' || (id === 'restore' && mv?.state?.from)) && acct.devices === null && !acct.devicesError && !acct.devicesBusy) mvOnce('names', loadDevices);
  if (backingPC(s)) {
    if ((id === 'home' || id === 'move-apps') && mv?.state === undefined) mvOnce('state', loadMoveState);
    if (id === 'move-apps' && movedHere(s, mv?.state)) {
      mvOnce('apps', openApps);
      if (mv?.apps?.checks === null && !store.busy) mvOnce('apps-checks', loadChecks);
    }
    return;
  }
  if (!moveOpen(s)) return;
  if ((id === 'home' || /^move-([1-4]|apps)$/.test(id)) && mv?.state === undefined) mvOnce('state', loadMoveState);
  // 프로그램과 설정(4b) — 목록 뒤에 체크 목록. 넘기기 화면은 「다시 로그인할 곳 N곳 남음」에 체크 목록만 읽는다
  if (id === 'move-apps') mvOnce('apps', openApps);
  // 앞서 읽지 못한 체크 목록은 화면에 들어올 때 한 번 더 읽는다(Fable F2) — 열쇠는 go()가 지운다
  if ((id === 'move-apps' || id === 'move-4') && mv?.apps?.checks === null && !store.busy) mvOnce('apps-checks', loadChecks);
  if (id === 'move-4' && mv?.apps?.checks === undefined) mvOnce('apps-checks', loadChecks);
  if (id === 'move-1' && !moveJob(s)) mvOnce('plan', () => loadMovePlan());
  if ((id === 'move-3' || id === 'move-4') && mv?.result === undefined) mvOnce('result', loadMoveResult);
  if (id === 'move-4' && mv?.devices === undefined && !moveJob(s)) mvOnce('devices', loadMoveDevices);
  if (/^move-[1-4]$/.test(id) && acct.devices === null && !acct.devicesError && !acct.devicesBusy) mvOnce('names', loadDevices);
}
/** 다른 호출(단추 · 목록 읽기)이 끝날 때까지 기다린다 — 창의 호출은 한 번에 하나라 겹치면 BUSY로 튕긴다(카본 A1) */
async function untilFree(limitMs = 60000) {
  for (let waited = 0; store.busy && waited < limitMs; waited += 250) await new Promise((r) => setTimeout(r, 250));
  return !store.busy;
}
async function loadDevices() {
  if (fixture || !state()?.account?.connected || acct.devicesBusy) return;
  acct.devicesBusy = true;
  let r;
  try { r = (await untilFree()) ? await store.call('devicesList') : { ok: false, code: 'BUSY' }; } finally { acct.devicesBusy = false; }
  // 읽지 못하면 빈 목록이 아니라 「읽지 못함」이다 — 다른 기기가 없다고 말하지 않는다(카본 A2). 서랍을 다시 열면 다시 읽는다
  acct = r.ok && Array.isArray(r.value) ? { ...acct, devices: r.value, devicesError: null } : { ...acct, devices: null, devicesError: failureText(r.code) };
  paint();
}
/**
 * 기기가 다 찼을 때 되살리기만 하는 기기를 끊는다(revokeDevice — 이 PC에 기기가 없어도 Google 확인만으로 된다, 화면 요청 9).
 * 끊은 줄은 목록에서 빼고(revoked) 「다시 시작」을 누르게 한다(기기가 다 찬 동안 주 단추의 이름)
 */
async function limitRevoke(deviceId) {
  const d = (acct.limit || []).find((x) => x && x.id === deviceId && x.role === 'read' && (!x.state || x.state === 'active'));
  if (!d || acct.freed) return;
  if (fixture) return note('예시 화면이라 실제로 보내지 않았습니다.');
  if (runningCalls.has('revokeDevice') || acct.signing) return;
  runningCalls.add('revokeDevice');
  acct = { ...acct, running: 'limit-revoke', revoking: d.id, googleWait: true, limitWhy: null }; paint();
  try {
    if (store.busy && !(await untilFree(15000))) return note(failureText('BUSY'));
    note('브라우저에서 Google 로그인을 마쳐 주세요. Google Drive가 적힌 칸이 나오면 켜고 「계속」을 눌러 주세요. 5분 안에 마치지 않으면 다시 눌러야 합니다.', 300000);
    const r = await store.call('revokeDevice', d.id);
    const name = String(d.name || '').trim() || '이름 없는 기기';
    if (r.ok) { acct = { ...acct, limit: (acct.limit || []).map((x) => (x && x.id === d.id ? { ...x, state: 'revoked' } : x)), freed: name }; note(`「${name}」 연결을 끊었습니다. 「다시 시작」을 눌러 주세요.`, 9000); }
    else if (r.code === 'DENIED') note('Google에서 허락을 받지 못해 끊지 않았습니다. 다시 눌러 Google 화면에서 「계속」까지 눌러 주세요. Google Drive가 적힌 칸이 나오면 켜 주세요.', 12000);
    else if (['REAUTH', 'CANCELED'].includes(r.code)) note('Google 로그인을 마치지 않아 끊지 않았습니다. 다시 눌러 주세요.');
    // 서버는 그때 백업하는 기기를 끊지 않는다 — 목록이 낡았다(그 사이 자리가 옮겨졌다)
    // 다른 Google 계정을 골랐거나(그 계정에 이 기기가 없다) 그 사이 다른 곳에서 끊겼다 — 공용 글 「그 요청을 찾지 못했습니다」로는 알 수 없다(Fable F1)
    else if (r.code === 'NOT_FOUND' || r.code === 'DEVICE_STATE') {
      const text = r.code === 'NOT_FOUND'
        ? `이 Google 계정에서 「${name}」${josa(name, '을/를').slice(name.length)} 찾지 못했습니다. 기기 목록을 받을 때 고른 Google 계정으로 다시 눌러 주세요. 같은 계정이었다면 「다시 시작」을 눌러 목록을 새로 받아 주세요.`
        : `「${name}」${josa(name, '은/는').slice(name.length)} 지금 백업하는 기기라 끊을 수 없습니다. 「다시 시작」을 눌러 목록을 새로 받아 주세요.`;
      acct = { ...acct, limitWhy: { name, text } }; note(text, 9000);
    }
    else note(failureText(r.code));
  } finally {
    runningCalls.delete('revokeDevice');
    acct = { ...acct, running: null, revoking: null, googleWait: false };
    if (/^브라우저에서 Google/.test(noteBar.textContent)) noteBar.classList.remove('on');
    paint();
    // 끊은 뒤에는 「끊기」가 모두 사라진다 — 포커스가 그 단추와 함께 떨어졌을 때만 다음에 누를 「다시 시작」에 둔다(Fable -b 1).
    // 기다리는 동안 손님이 다른 곳(위쪽 단추 등)으로 옮겨 둔 포커스는 끌어오지 않는다(Fable -c 1)
    const fell = !document.activeElement || document.activeElement === document.body;
    if (acct.freed && fell) room.querySelector('[data-act="google"]')?.focus({ preventScroll: true });
  }
}
/** Google로 시작 — 브라우저 로그인을 기다린다(5분이면 엔진이 REAUTH로 끝낸다). solio는 솔리오가 넘긴 처음 시작({ mode, hint }, 설계 4.13) */
async function signIn(solio = null) {
  const s = state();
  if (s?.account && s.account.available === false) return note(failureText('NO_GOOGLE'));
  // 기기를 끊는 중이면 버린다 — 목록을 먼저 지우고 BUSY로 끝나지 않게(단추도 그동안 막힌다)
  if (acct.signing || runningCalls.has('revokeDevice')) return;
  acct = { ...acct, signing: true, limit: null, freed: null, limitWhy: null, denied: false, solio: solio?.mode || null, solioNoMove: false };
  if (/^Google(에서 허락을 받지 못| 로그인을 마치지 않)/.test(noteBar.textContent)) noteBar.classList.remove('on');
  paint();
  const r = await store.call('signInGoogle', solio?.hint ? { hint: solio.hint } : {});
  acct = { ...acct, signing: false, devices: null, solio: null };
  if (!r.ok) {
    if (r.code === 'LIMIT_DEVICES') acct = { ...acct, limit: Array.isArray(r.details?.devices) ? r.details.devices : [] };
    // Drive 칸을 켜지 않았거나 Google 화면에서 그만둠(DENIED) — 다시 누르기 전에 그 칸을 상자로도 보인다
    else if (r.code === 'DENIED') { acct = { ...acct, denied: true }; note(failureText('DENIED'), 12000); }
    else if (['REAUTH', 'CANCELED'].includes(r.code)) note('Google 로그인을 마치지 않았습니다. 다시 눌러 주세요.');
    else note(failureText(r.code));
  } else if (solio?.mode === 'move') solioMove();
  paint();
}
/**
 * 솔리오가 넘긴 처음 시작(state.solio.setup — 엔진 창이 떠 있는 동안 요청 파일에서 받아 30분 둔다, 설계 4.13). 손님은 솔리오에서 이미
 * 눌렀으므로 「Google로 시작」을 건너뛰고 Google 로그인을 바로 연다. 같은 요청(at)은 한 번만 — 로그인을 마치지 않아도 되풀이하지 않고
 * 「Google로 시작」 화면으로 남긴다(signInGoogle을 부르면 엔진이 setup을 지운다)
 */
function solioSetup(s) {
  const st = s?.solio?.setup;
  if (!st || typeof st.at !== 'string' || acct.setupAt === st.at || s.job) return;
  acct = { ...acct, setupAt: st.at };
  const mode = st.mode === 'move' ? 'move' : 'protect';
  // 이미 설정한 PC(옮겨 온 백업을 되살리기만 하는 PC, 외장 드라이브만 쓰는 PC)는 엔진이 요청을 받지만 이 창이 바로 이을 길이 없다 —
  // 말없이 버리지 않고 기본 화면에 그 까닭과 이 PC에서 할 수 있는 다음 걸음을 쓴다(Opus 대체 검수 F2)
  if (s.configured) { acct = { ...acct, solioBox: { mode, restore: s.mode === 'restore' } }; closeDrawer(); if (screen !== 'home') go('home'); else paint(); return; }
  if (startStep(s) === 'signin') { closeDrawer(); if (screen !== 'home') go('home'); setTimeout(() => void signIn({ mode, hint: typeof st.hint === 'string' ? st.hint : null }), 0); }
  else if (mode === 'move') setTimeout(solioMove, 0);
}
/** 솔리오의 「이 PC로 옮겨 오기」 — 다른 PC가 이 계정을 백업하고 있으면 옮겨 오기를 바로 연다(Google 걸음 · 실패는 openAccount가 알린다). 아니면 그 까닭을 보인다 */
function solioMove() {
  const step = startStep(state());
  if (step === 'read') void openMove();
  else if (step === 'scope') { acct = { ...acct, solioNoMove: true }; paint(); }
}
/* ── 솔리오 잇기 — 쉬는 Wi-Fi(설계 4.14) · AI 도구(4.16) ── */
let wifiSeq = 0;
/** 지금 이어진 Wi-Fi 이름 — 그 메서드가 없는 엔진 판이거나 실패하면 false(화면은 직접 적는 칸만 둔다), 못 읽으면 null */
async function loadWifi() {
  const seq = ++wifiSeq;
  ui = { ...ui, wifi: undefined };
  const r = await store.aside('wifiName');
  if (seq !== wifiSeq || screen !== 'rest-net') return;
  ui = { ...ui, wifi: r.ok ? (typeof r.value === 'string' && r.value ? r.value : null) : false }; paint();
}
/** MCP로 이어 온 도구 목록 — 창 상태의 것은 창을 연 때 읽은 것이다 */
async function loadAiTools() {
  const r = await store.aside('aiToolsState');
  if (screen !== 'ai-tools' || !r.ok || !Array.isArray(r.value?.clients)) return;
  ui = { ...ui, aiClients: r.value.clients }; paint();
}
/** 지운 줄 다음 줄의 「빼기」(없으면 앞 줄, 그것도 없으면 이름 칸) — 지운 단추와 함께 포커스가 떨어지지 않게(Opus 대체 검수 F5) */
function nextDrop(act, list, gone, input) {
  const i = list.indexOf(gone), next = list[i + 1] ?? list[i - 1];
  return next === undefined ? input : `[data-act="${act}"][data-name="${CSS.escape(next)}"]`;
}
/** 더한 뒤 칸을 비운다 — 칸의 글은 그림에 넣지 않으므로 지금 칸도 직접 비운다 */
function draftOut(id) { const el = room.querySelector(`#${id}`); if (el) el.value = ''; }
/** 쉬는 Wi-Fi · AI 도구 설정을 엔진에 쓴다(답은 새 창 상태). 고르는 동안 두 화면의 단추를 막는다. focus는 끝난 뒤 옮길 곳(F5) */
async function solioSave(method, arg, done, onOk = null, focus = null) {
  if (acct.running) return false;
  acct = { ...acct, running: method }; paint();
  const r = await store.call(method, arg);
  acct = { ...acct, running: null };
  if (r.ok) { if (method === 'setAiTools') ui = { ...ui, aiClients: undefined }; onOk?.(); note(done, 5000); }
  else note(r.code === 'BAD_INPUT' ? (method === 'setRestNetworks' ? 'Wi-Fi 이름을 받지 못했습니다. 이름을 고쳐 다시 더해 주세요.' : method === 'setStartLine' ? '정한 선을 받지 못했습니다. 그 드라이브 크기보다 작은 GB 숫자로 적어 주세요.' : 'AI 도구 설정을 받지 못했습니다. 다시 눌러 주세요.')
    : r.code === 'NOT_AVAILABLE' ? '이 PC에서는 아직 공간 비우기를 켤 수 없습니다.' : failureText(r.code));
  paint();
  // 키보드로 누른 단추가 그림과 함께 사라졌으면 정한 곳으로(그 사이 손님이 옮겨 둔 포커스는 두고)
  const fell = !document.activeElement || document.activeElement === document.body;
  if (r.ok && focus && fell) room.querySelector(focus)?.focus({ preventScroll: true });
  return r.ok;
}
/** 공간 비우기 2판 — 들어올 때마다 지난 누름과 정한 선을 다시 읽는다(창 상태에는 창을 연 때 읽은 것만 있다) */
async function loadSpaceFree() {
  const r = await store.aside('spaceFreeState');
  if (screen !== 'space-free' || !r.ok || typeof r.value !== 'object') return;
  ui = { ...ui, spaceFree: r.value }; paint();
}
function pressFree(on) {
  return solioSave('setPressFree', on, on ? '켰습니다. 이제 솔리오 원클릭을 누르면 다시 만들 수 있는 것만 비웁니다.' : '껐습니다. 이제 누를 때마다 무엇을 비울지 미리 보기만 합니다.',
    // 켜고 끄면 단추가 서로 바뀌므로, 키보드로 누른 손님의 포커스를 새 단추로 옮긴다(카본 A7)
    // 창 상태는 push가 닿은 뒤에야 바뀌므로, 바뀐 켬 · 끔을 먼저 그리고 엔진의 값을 다시 읽는다. 그래야 새 단추로 포커스를 옮길 수 있다
    () => { ui = { ...ui, spaceFree: { ...(ui.spaceFree || state()?.solio?.spaceFree || {}), on, since: on ? new Date().toISOString() : null } }; void loadSpaceFree(); },
    on ? '[data-act="press-off"]' : '[data-act="press-on"]');
}
function lineSave(drive) {
  const raw = String(room.querySelector(`#line-${CSS.escape(drive || '')}`)?.value ?? '').trim();
  const gb = Number(raw);
  if (!/^[A-Z]$/.test(drive || '') || !/^[0-9]+$/.test(raw) || !Number.isSafeInteger(gb) || gb < 1) return note('정한 선은 1 이상의 GB 숫자로 적어 주세요.', 6000);
  return solioSave('setStartLine', { drive, gb }, `${drive}: 정한 선을 ${gb}GB로 바꿨습니다.`, () => { ui = { ...ui, spaceFree: undefined }; void loadSpaceFree(); });
}
const restNames = () => (Array.isArray(state()?.solio?.restNetworks) ? state().solio.restNetworks : []);
const aiState = () => state()?.solio?.aiTools || {};
/** typed는 칸에 적은 이름(앞뒤 빈칸을 뗀다), 아니면 지금 Wi-Fi 이름 그대로 */
function restAdd(raw, typed) {
  let name = typed ? String(raw ?? '').trim() : raw, fixed = false;
  if (typed && typeof ui.wifi === 'string' && name !== ui.wifi && name.toLowerCase() === ui.wifi.toLowerCase()) { name = ui.wifi; fixed = true; }
  const names = restNames(), why = restNameProblem(name, names);
  if (why) return note(why, 6000);
  return solioSave('setRestNetworks', [...names, name], fixed ? `대소문자를 지금 이어진 Wi-Fi 이름에 맞춰 「${name}」 그대로 더했습니다. 이 Wi-Fi에 이어져 있는 동안 매시간 백업을 쉽니다.` : `「${name}」에 이어져 있는 동안 매시간 백업을 쉽니다.`,
    typed ? () => { ui = { ...ui, restDraft: '' }; draftOut('rest-in'); } : null, '#rest-in');
}
function restDrop(name) {
  const names = restNames();
  if (!names.includes(name)) return;
  return solioSave('setRestNetworks', names.filter((n) => n !== name), `이제 「${name}」에서도 매시간 백업합니다.`, null, nextDrop('rest-drop', names, name, '#rest-in'));
}
function aiToggle(id) {
  const t = AI_TOOL_ROWS.find((x) => x.id === id);
  if (!t) return;
  const on = aiState().tools?.[id] === true;
  return solioSave('setAiTools', { tools: { [id]: !on } }, on ? `${t.obj} 껐습니다. AI 도구가 물어도 답하지 않습니다.` : `${t.obj} 켰습니다. AI 도구가 물으면 답합니다.`);
}
function maskAdd(raw) {
  const w = String(raw ?? '').trim(), masks = Array.isArray(aiState().masks) ? aiState().masks : [], why = maskProblem(w, masks);
  if (why) return note(why, 6000);
  return solioSave('setAiTools', { tools: {}, masks: [...masks, w] }, `「${w}」 낱말이 든 경로는 이제 AI 도구에 보이지 않습니다.`, () => { ui = { ...ui, maskDraft: '' }; draftOut('mask-in'); }, '#mask-in');
}
function maskDrop(w) {
  const masks = Array.isArray(aiState().masks) ? aiState().masks : [];
  if (!masks.includes(w)) return;
  return solioSave('setAiTools', { tools: {}, masks: masks.filter((m) => m !== w) }, `「${w}」 낱말을 더는 가리지 않습니다.`, null, nextDrop('mask-drop', masks, w, '#mask-in'));
}
/** 사고 되돌리기 — 서버가 찾은 시각과 그 시각의 계획(restorePlan). 계획은 시각마다 한 번만 묻는다(서버 하루 20번) */
async function loadPlan(at) {
  if (fixture) return;
  if (at === undefined) undo = { loading: true, plans: {} };
  else undo = { ...undo, pickAt: at, planError: null };
  paint();
  const r = (await untilFree()) ? await store.call('restorePlan', ...(at === undefined ? [] : [at])) : { ok: false, code: 'BUSY' };
  if (!screen.startsWith('undo-')) return; // 그사이 화면을 떠났다 — 다시 들어오면 새로 찾는다(카본 A8)
  if (!r.ok) {
    if (at === undefined) undo = { error: r.code === 'BUSY' ? failureText('BUSY') : failureText(r.code), plans: {} };
    else undo = { ...undo, planError: failureText(r.code) };
    return paint();
  }
  const v = r.value || {};
  const plans = { ...(undo?.plans || {}) };
  if (v.plan && Number.isFinite(Number(v.plan.at))) plans[Number(v.plan.at)] = v.plan;
  undo = at === undefined ? { value: v, plans, pickAt: Number(v.plan?.at ?? v.suggestions?.[0]?.at) } : { ...undo, value: { ...undo.value, plan: v.plan ?? undo.value?.plan }, plans };
  paint();
}

/**
 * 다른 PC가 쓰는 계정을 이 PC에서 이어서 백업한다(조율 세션 c725f319c 부탁 12): 계정의 백업을 열고(openAccountBackup —
 * 열기 전에 고른 폴더를 설정에 옮겨 적는다) → 쓰는 자리를 이 PC로(takeWriteSeat — 폴더를 먼저 검사한다) → 예약과 첫 백업(continueBackup).
 * 분실 신고 뒤 받은 출입증이 없으면(READ_KEY) Google 걸음을 확인한 경우에만 rotateReadKey로 먼저 받는다.
 * 중간에 멈추면 기본 화면(복구 전용 · 읽기 역할)의 같은 단추로 잇는다.
 */
/** 다른 PC가 쓰는 계정을 이 PC에서 되살리기만 하는 연결로 연다. 분실 신고 뒤(Google 걸음)에는 확인한 뒤 새 읽기 출입증부터 받는다(Fable 둘째 F2).
 *  이미 열었으면 그대로 둔다. 연 뒤 참 */
async function openAccount() {
  const s = state(), step = !!s?.account?.googleStepRequired;
  if (s?.configured) return true;
  if (step && !acct.googleAck) { note(failureText('GOOGLE_STEP')); return false; }
  if (step) { const k = await store.call('rotateReadKey', { googleStepDone: true }); if (!k.ok) { if (k.code !== 'CANCELED') note(failureText(k.code)); return false; } }
  const r = await store.call('openAccountBackup');
  if (!r.ok) { if (r.code === 'READ_KEY') void store.refresh(); if (r.code !== 'CANCELED') note(failureText(r.code)); return false; }
  acct = { ...acct, googleAck: false };
  return true;
}
async function openRead() { if (await openAccount()) go('home'); }
/** 첫 시작의 「이 PC로 옮겨 오기」 — 옮겨 오기 메서드는 계정의 백업을 연 뒤에만 돈다(Fable 옮겨 오기 검토 F1) */
async function openMove() { if (!(await openAccount())) return; mvForget(); go('move-1'); }
async function takeOver() {
  const s = state();
  if (s?.account?.googleStepRequired && !acct.googleAck) return note(failureText('GOOGLE_STEP'));
  const stop = (r) => (r.code === 'CANCELED' ? undefined : note(failureText(r.code)));
  if (!s?.configured) {
    let r = await store.call('openAccountBackup');
    if (!r.ok && r.code === 'READ_KEY' && acct.googleAck) {
      const k = await store.call('rotateReadKey', { googleStepDone: true });
      if (!k.ok) return stop(k);
      r = await store.call('openAccountBackup');
    }
    if (!r.ok) { if (r.code === 'READ_KEY') void store.refresh(); return stop(r); }
  }
  const t = await store.call('takeWriteSeat', {});
  if (!t.ok) return stop(t);
  // 이어서 백업의 답을 기다리는 동안 기본 화면의 「자동 백업이 꺼져 있습니다」가 그려지지 않게 진행 화면을 고른다(resolve, Fable P3).
  // 앞의 Google 걸음(takeWriteSeat)에는 걸지 않는다 — 그 화면의 로그인 그만두기 단추가 남아야 한다
  runningCalls.add('continueBackup'); paint();
  let c;
  try { c = await store.call('continueBackup', { googleStepDone: acct.googleAck === true }); } finally { runningCalls.delete('continueBackup'); }
  if (!c.ok) return stop(c);
  acct = { ...acct, take: false, googleAck: false };
  return go('home');
}

/* ── 새 PC로 옮겨 오기(조율 세션 d32d25233 · moveState · folders[].roots) ── */
function mvOnce(key, fn) { if (mvTried.has(key)) return; mvTried.add(key); setTimeout(() => void fn(), 0); }
/** 읽은 옮겨 오기를 버린다 — 다시 들어오면 새로 읽는다. 엔진의 옮겨 오기 상태(state)는 남긴다 */
function mvForget() { mv = { state: mv?.state }; for (const k of ['plan', 'result', 'devices', 'apps', 'apps-checks']) mvTried.delete(k); }
const mvError = (code) => (code === 'BAD_INPUT' ? '옮겨 올 PC의 백업을 다시 찾지 못했습니다. 다시 읽어 주세요.' : failureText(code));
// 미리 보기의 실패 — 글과 함께 부호를 남긴다(목록 초과는 다시 읽어도 같아 다른 단추를 둔다, Fable F1)
const mvFail = (code) => ({ error: mvError(code), errorCode: code || 'FAILED' });
/** 옮겨 오기의 지금(moveState — 읽기 호출이라 창의 호출 줄을 잡지 않는다). 못 읽으면 기본 화면에 줄을 두지 않는다 */
// 옮겨 오기 상태 읽기의 순번 — 겹친 읽기에서 늦게 온 앞선 답(특히 실패)이 나중 답을 덮지 않게 마지막 읽기의 답만 받는다(Fable -d FA1)
let moveStateSeq = 0;
async function loadMoveState() {
  const my = ++moveStateSeq;
  const r = await store.aside('moveState');
  if (my !== moveStateSeq) return;
  // 못 읽었으면 stateFailed — 넘긴 PC는 서랍을 열 때와 기본 화면에 올 때 한 번 더 읽는다(Fable FA3)
  mv = { ...(mv || {}), state: r.ok && r.value && typeof r.value === 'object' ? r.value : null, stateFailed: !r.ok };
  paint();
}
async function loadMoveResult() {
  mv = { ...(mv || {}), loading: true }; paint();
  const r = await store.aside('moveResult');
  mv = { ...mv, loading: false, result: r.ok && r.value && typeof r.value === 'object' ? r.value : null };
  paint();
}
/** 넘기기 직전에 옛 PC의 새 판을 본다(Fable F15) — 못 읽으면 권하지 않을 뿐이다 */
async function loadMoveDevices() {
  const d = (await untilFree()) ? await store.call('moveDevices') : { ok: false, code: 'BUSY' };
  mv = { ...(mv || {}), devices: d.ok && Array.isArray(d.value) ? d.value : mv?.devices ?? null };
  paint();
}
/**
 * 「어디에 놓을까요」 — 옛 기기를 고르고(moveDevices · 기기 이름은 devicesList) 그 기기의 미리 보기(movePreview)를 읽는다.
 * 멈춘 옮겨 오기를 이으면 저장된 기기와 고름을 그대로 쓴다(Fable F6). 미리 보기는 폴더마다 목록을 읽어 몇 분 걸릴 수 있다
 */
async function loadMovePlan(from) {
  mv = { ...(mv || {}), error: null, errorCode: null, preview: null, first: null, dirty: false, counting: false };
  paint();
  if (mv.state === undefined) { const st = await store.aside('moveState'); mv = { ...mv, state: st.ok && st.value && typeof st.value === 'object' ? st.value : null }; }
  if (!Array.isArray(mv.devices)) {
    const d = (await untilFree()) ? await store.call('moveDevices') : { ok: false, code: 'BUSY' };
    if (!d.ok) { mv = { ...mv, ...mvFail(d.code) }; return paint(); }
    mv = { ...mv, devices: Array.isArray(d.value) ? d.value.filter((x) => x && typeof x.from === 'string') : [] };
  }
  if (!mv.devices.length) return paint();
  // 기기 이름(devicesList)을 읽는 중이면 끝을 기다린다 — 지금 백업하는 기기를 먼저 고르기 때문이다(Fable F18)
  for (let i = 0; acct.devicesBusy && i < 240; i++) await new Promise((r) => setTimeout(r, 250));
  if (acct.devices === null) await loadDevices();
  const pick = from && mv.devices.some((d) => d.from === from) ? from : moveFrom(mv.devices, mv.state, acct.devices);
  // 멈췄거나 끝난 같은 옛 기기의 옮겨 오기가 있으면 그때 고른 자리로 센다 — 다시 돌릴 때 넘겨받기는 놓인 자리가 같아야 한다(E11, Fable F3)
  const st = mv.state, same = st?.from === pick && (st.unfinished || st.resultAt) && !st.released;
  const choices = same && st.choices && typeof st.choices === 'object' && !Array.isArray(st.choices) ? { ...st.choices } : {};
  mv = { ...mv, from: pick, choices, open: false };
  paint();
  const p = (await untilFree()) ? await store.call('movePreview', { from: pick, choices }) : { ok: false, code: 'BUSY' };
  if (mv.from !== pick) return; // 그사이 다른 기기를 골랐다
  if (!p.ok || !p.value || typeof p.value !== 'object') { mv = { ...mv, ...mvFail(p.ok ? 'FAILED' : p.code) }; return paint(); }
  const first = Object.fromEntries((Array.isArray(p.value.folders) ? p.value.folders : []).map((x) => [x.original, { files: x.files, bytes: x.bytes }]));
  mv = { ...mv, preview: p.value, first };
  paint();
}
/** 바꾼 고름으로 공간을 다시 센다 — 처음 본 폴더별 수는 그대로 두고, 그때 0이던 폴더만 채운다 */
async function moveCount() {
  if (!mv?.preview || !mv.from) return false;
  const from = mv.from, choices = mv.choices || {}, asked = JSON.stringify(choices);
  mv = { ...mv, counting: true }; paint();
  const p = (await untilFree()) ? await store.call('movePreview', { from, choices }) : { ok: false, code: 'BUSY' };
  mv = { ...mv, counting: false };
  // 세는 동안 기기나 고름이 바뀌었으면 그 답은 지금 고름의 공간이 아니다 — 바꾼 것으로 남겨 다시 세게 한다(카본 A1)
  if (mv.from !== from || JSON.stringify(mv.choices || {}) !== asked) { paint(); return false; }
  if (!p.ok || !p.value) { note(mvError(p.ok ? 'FAILED' : p.code)); paint(); return false; }
  // 미리 보기는 이번에 받을 것만 센다(E8 · E11) — 옮기는 폴더는 새로 센 수로 갈아 넣고, 「옮기지 않음」인 폴더만 처음 본 수를 둔다(Fable F3)
  const first = { ...(mv.first || {}) };
  for (const x of Array.isArray(p.value.folders) ? p.value.folders : []) if ((choices[x.original]?.mode || x.mode) !== 'skip' || !first[x.original]) first[x.original] = { files: x.files, bytes: x.bytes };
  mv = { ...mv, preview: p.value, first, dirty: false };
  paint();
  return true;
}
/** 시작 — 같은 옛 기기의 끝나지 않은 옮겨 오기는 엔진이 멈춘 곳부터 잇는다 */
async function moveStartWith(from, choices, preview = null, freshPlan = false) {
  if (!from) { mvForget(); return go('move-1'); }
  const r = await store.call('moveStart', { from, choices: choices || {} });
  if (!r.ok) {
    if (r.code === 'BAD_INPUT') { mvForget(); note('옮겨 올 PC를 다시 골라 주세요.'); return go('move-1'); }
    return r.code === 'CANCELED' ? undefined : note(failureText(r.code));
  }
  // 옛 기기 목록도 버린다 — 넘기기 화면이 옮겨 오는 동안 옛 PC가 다시 백업했는지 새로 읽어야 한다(Fable F15)
  // 미리 본 계획은 같은 기기면 남겨 진행 화면의 「옮겨 올 것」에 쓴다(Fable 화면 검수 F5)
  const plan = preview || (mv?.from === from ? mv?.preview : null) || null;
  const counted = plan ? Object.fromEntries((plan.folders || []).map((x) => [x.original, { files: x.files, bytes: x.bytes }])) : null;
  // 같은 옛 기기면 앞선 결과는 새 결과가 적힐 때까지 남는다(E13). 다른 옛 기기면 엔진이 비운다
  const same = mv?.state?.from === from;
  mv = { ...(mv || {}), from, preview: plan, first: plan ? (!freshPlan && mv?.first) || counted : null,
    result: undefined, devices: undefined, added: [], off: [], gone: [], quit: false, apps: undefined,
    state: { ...(mv?.state || {}), from, choices: choices || {}, startedAt: new Date().toISOString(), unfinished: true, resultAt: same ? mv?.state?.resultAt ?? null : null, released: null, complete: same ? mv?.state?.complete ?? null : null } };
  // 새 옮겨 오기의 프로그램 목록 · 체크 목록은 새로 읽는다(카본 A4)
  for (const k of ['result', 'plan', 'devices', 'apps', 'apps-checks']) mvTried.delete(k);
  return go('move-2');
}
async function moveGo() {
  if (!mv?.preview || !mv.from) return;
  if (mv.dirty && !(await moveCount())) return;
  if (moveVolumes(mv.preview).short.length) return note('빈 공간이 모자란 드라이브가 있습니다. 공간을 비우거나 다른 자리를 고른 뒤 다시 눌러 주세요.');
  // 받을 것이 없으면 시작하지 않는다(Fable FA4) — 멈춘 옮겨 오기를 잇는 것은 남은 것이 0이어도 확인서를 마저 쓴다
  const resuming = mv.state?.unfinished && mv.state.from === mv.from;
  // 뒷문장은 같은 옛 PC의 끝난 옮겨 오기가 있을 때만 — 화면의 hadResult와 같은 조건이다(Fable -c FA2)
  const hadResult = !!(mv.state?.resultAt && mv.state.from === mv.from);
  if (!resuming && Number(mv.preview.files) === 0 && moveRows(mv.preview, mv.choices, mv.first).places) return note(`받을 파일이 없어 시작하지 않았습니다.${hadResult ? ' 앞서 옮겨 온 파일은 고른 자리에 그대로 있습니다.' : ''}`, 9000);
  return moveStartWith(mv.from, mv.choices, mv.preview);
}
/**
 * 끝난 옮겨 오기를 다시 돌린다(「다시 옮겨 오기」 · 「한 번 더 옮겨 오기」). 엔진은 새 번호로 시작하되 앞서 놓고 그대로인 파일은 넘겨받고(E11),
 * 미리 보기는 이번에 받을 것만 센다(E8 · E11). 먼저 그 양으로 공간을 세고, 모자라면 시작하지 않는다(Fable 화면 검수 F1). 받을 것이 없으면 시작하지 않는다
 */
async function moveAgain() {
  const from = mv?.state?.from || mv?.from, choices = mv?.state?.choices || mv?.choices || {};
  if (!from) { mvForget(); return go('move-1'); }
  // 세는 동안(몇 분일 수 있다) 확인서 · 넘기기 화면이 그 사실을 말한다(Fable 화면 검수 FA2)
  mv = { ...(mv || {}), counting: true }; paint();
  let p;
  try { p = (await untilFree()) ? await store.call('movePreview', { from, choices }) : { ok: false, code: 'BUSY' }; } finally { mv = { ...(mv || {}), counting: false }; }
  if (!p.ok || !p.value) return note(mvError(p.ok ? 'FAILED' : p.code));
  const short = moveVolumes(p.value).short;
  if (short.length) return note(`${short.map((v) => `${v.drive} 드라이브`).join(', ')}의 빈 공간이 모자라 다시 옮겨 오지 않았습니다. 다시 받을 양만큼 빈 공간이 있어야 합니다. 공간을 비운 뒤 다시 눌러 주세요.`, 12000);
  if (Number(p.value.files) === 0) return note(moveLeft(mv?.result).failed ? '다시 받을 수 있는 파일이 없습니다. 옮기지 못한 파일은 까닭이 그대로라 다시 옮겨 와도 놓이지 않습니다. 확인서의 까닭을 보고 고친 뒤 다시 눌러 주세요.' : moveLeft(mv?.result).big ? '다시 받을 파일이 없습니다. 옮겨 온 파일은 고른 자리에 그대로 있고, 너무 커서 옮기지 않은 폴더는 다시 해도 옮기지 않습니다.' : '다시 받을 파일이 없습니다. 고른 자리에 모두 놓여 있습니다.', 12000);
  return moveStartWith(from, choices, p.value, true);
}
/** 끝난 옮겨 오기 — 상태와 결과를 다시 읽고, 진행 화면에 있었으면 확인서로 넘어간다 */
async function moveEnded() {
  const st = await store.aside('moveState'), res = await store.aside('moveResult');
  mv = { ...(mv || {}), state: st.ok && st.value && typeof st.value === 'object' ? st.value : null, result: res.ok && res.value && typeof res.value === 'object' ? res.value : null };
  if (screen === 'move-2' && mv.state?.resultAt && !mv.state.unfinished) return go('move-3');
  paint();
}
/** 넘기기 — 쓰는 자리를 이 PC로(takeWriteSeat — 폴더를 먼저 검사한다) → 예약과 첫 백업(continueBackup). 고른 폴더를 둘 다에 준다(설계 검토 권고 1) */
async function moveTake() {
  const s = state();
  if (s?.account?.googleStepRequired && !acct.googleAck) return note(failureText('GOOGLE_STEP'));
  const sources = moveTakeList(s, mv).checked;
  if (!sources.length || sources.length > 30) return;
  const stop = (r) => (r.code === 'CANCELED' ? undefined : note(failureText(r.code)));
  const t = await store.call('takeWriteSeat', { sources });
  // 없거나 열 수 없는 폴더는 엔진이 한꺼번에 모아 준다(E15 SOURCES_MISSING · details.paths) — 목록에서 빼고 다시 누르게 한다
  if (!t.ok && t.code === 'SOURCES_MISSING' && Array.isArray(t.details?.paths) && t.details.paths.length) {
    const gone = t.details.paths.filter((p) => typeof p === 'string');
    mv = { ...(mv || {}), gone: [...new Set([...(mv?.gone || []), ...gone])] }; paint();
    return note(`이 PC에 없거나 열 수 없는 폴더 ${gone.length}곳을 목록에서 뺐습니다. 남은 폴더를 확인한 뒤 다시 눌러 주세요.`, 9000);
  }
  if (!t.ok) return stop(t);
  const c = await store.call('continueBackup', { sources, googleStepDone: acct.googleAck === true });
  if (!c.ok) return stop(c);
  const keep = mv?.apps || null;
  // 옮겨 오기 상태는 넘긴 뒤 다시 읽는다(state: undefined) — 기본 화면 줄과 서랍 줄이 그것으로 그려진다(Fable F1)
  acct = { ...acct, googleAck: false }; mv = keep ? { apps: keep, state: undefined } : { state: undefined }; mvTried.clear();
  if (keep?.list) mvTried.add('apps');
  if (Array.isArray(keep?.checks)) mvTried.add('apps-checks');
  note('이 PC가 이어서 매시간 백업합니다.');
  return go('home');
}
/** 「끊지 않고 이 PC는 백업하지 않기」 — 실패하면 그 자리에 남는다(Fable F17) */
async function moveRelease() {
  const r = await store.call('moveRelease');
  if (!r.ok) return r.code === 'CANCELED' ? undefined : note(`${failureText(r.code)} 다시 눌러 주세요.`);
  mv = { state: { ...(mv?.state || {}), released: new Date().toISOString() } };
  for (const k of ['plan', 'result', 'devices']) mvTried.delete(k);
  note('옛 PC가 계속 백업합니다. 이 PC는 파일을 되살리기만 합니다.');
  return go('home');
}
/** 지킬 폴더 더하기 — 폴더 고르는 창(chooseSources)은 고른 것을 설정(nextSources)에 갈아 넣으므로, 화면 목록은 창이 따로 합쳐 둔다 */
async function moveAdd() {
  const before = state();
  if (before?.profile !== 'b2') { const sw = await store.call('selectProfile', 'b2'); if (!sw.ok) return note(failureText(sw.code)); }
  // 고르기 전의 목록(창 기억 off · added가 바탕이다)
  const base = moveTakeList(before, mv);
  const r = await store.call('chooseSources');
  // 창을 닫으면 CANCELED가 온다(E14) — 답이 왔으면 손님이 고른 것이다
  if (!r.ok) return r.code === 'CANCELED' ? undefined : note(failureText(r.code));
  const got = (Array.isArray(r.value) ? r.value : []).filter((p) => typeof p === 'string' && p);
  if (!got.length) return;
  // 결과 없이 넘길 때는 앞서 고른 폴더도 목록에 남긴다 — 고르는 창이 설정의 고른 폴더를 새것으로 갈아 넣기 때문이다
  const keep = mv?.result && !mv?.quit ? [] : pickedSources(before);
  // 이번에 고른 폴더는 체크를 켠다(카본 A2). 없다고 뺐던 자리도 다시 고르면 넣는다
  const gotKeys = new Set(got.map(pathKey));
  mv = { ...(mv || {}), added: [...new Set([...(mv?.added || base.added), ...keep, ...got])], off: (mv?.off || base.off).filter((k) => !gotKeys.has(k)),
    gone: (mv?.gone || []).filter((p) => !gotKeys.has(pathKey(p))) };
  paint();
}
/* ── 옮겨 오기 4b · 프로그램과 설정(엔진 moveReinstallList · moveReinstall · moveRestoreSettings · moveChecklist · moveCheck) ── */
// 창 기억은 mv.apps에 둔다. 깔기의 진행과 결과는 창 상태(move.reinstall — 작업자 기억이라 앱을 다시 켜면 사라진다)에서 읽는다
const appsOf = () => mv?.apps || {};
function setApps(patch) { mv = { ...(mv || {}), apps: { ...appsOf(), ...patch } }; }
/** 옛 PC의 프로그램 목록 — winget을 부르고 꾸러미를 읽어 몇 분 걸릴 수 있다. 깔고 있으면 다시 읽지 않는다(Fable D12) */
async function loadApps() {
  if (state()?.move?.reinstall?.running) return;
  setApps({ list: undefined, listError: null }); paint();
  const r = (await untilFree(120000)) ? await store.call('moveReinstallList') : { ok: false, code: 'BUSY' };
  setApps(r.ok && r.value && typeof r.value === 'object' ? { list: r.value, listError: null } : { list: null, listError: r.code });
  paint();
}
/** 다시 로그인할 곳 — 꾸러미만으로 나오므로 깔기와 상관없이 읽는다(Fable D10) */
async function loadChecks() {
  const r = (await untilFree(120000)) ? await store.call('moveChecklist') : { ok: false, code: 'BUSY' };
  setApps({ checks: r.ok && Array.isArray(r.value) ? r.value.filter((x) => x && typeof x.id === 'string') : appsOf().checks ?? null });
  paint();
}
/** 「프로그램과 설정」에 들어올 때 — 목록 뒤에 체크 목록(한 번에 하나씩: 둘 다 창의 호출 줄을 잡는다) */
async function openApps() { await loadApps(); if (appsOf().checks === undefined || appsOf().checks === null) await loadChecks(); }
/**
 * 고른 것 깔기(moveReinstall — 곧바로 돌아오고 뒤에서 돈다). 고른 것이 없으면 설정만 되돌린다. 깔기가 끝나면 watchJobs가
 * 설정 되돌리기를 저절로 부른다(appsEnded — 하나라도 깔렸을 때만, Fable D9)
 */
async function appsGo() {
  const a = appsOf(), view = appsRows(a.list, a.picks);
  if (a.list && a.list.wingetStatus?.ready !== true) return;
  if (!view.ids.length) return appsRestore();
  if (view.ids.length > APPS_MAX) return;
  const r = await store.call('moveReinstall', { ids: view.ids });
  if (!r.ok) return r.code === 'CANCELED' ? undefined : note(r.code === 'JOB_BUSY' ? '옮겨 오는 중이거나 프로그램을 까는 중입니다. 끝난 뒤 다시 눌러 주세요.' : failureText(r.code));
  setApps({ ran: view.ids, names: { ...(a.names || {}), ...view.names }, settings: undefined, settingsError: null });
  paint();
}
/** 깔기가 끝남 — 하나라도 깔렸으면 설정을 저절로 되돌린다. 모두 깔지 못했으면 고르는 화면에 남아 까닭을 보인다(Fable D9) */
async function appsEnded(job) {
  const out = appsOutcome(job, { ...appsRows(appsOf().list).names, ...(appsOf().names || {}) });
  // 목록은 여기서 다시 읽지 않는다 — 몇 분 동안 창의 호출 줄을 잡아 설정 되돌리기가 기다린다. 「다시 깔기」가 새로 읽는다
  // 옛 PC의 앱이 다른 판이면 엔진이 앱 설정을 쓰지 않으므로 부르지 않고 결과로 간다(카본 A1 · E21 rules-old)
  if (out?.restore && (appsOf().list?.kitProblems || []).includes('rules-old')) { setApps({ settings: [], settingsError: null }); return paint(); }
  if (out?.restore) await appsRestore();
  else paint();
}
/** 설정 되돌리기(moveRestoreSettings — 덮지 않고, 다시 불러도 같은 내용은 되돌림으로 센다). 거절되면 단추로 물러선다(D9) */
async function appsRestore() {
  setApps({ restoring: true, settingsError: null }); paint();
  let r;
  try { r = (await untilFree(120000)) ? await store.call('moveRestoreSettings') : { ok: false, code: 'BUSY' }; } finally { setApps({ restoring: false }); }
  setApps(r.ok && Array.isArray(r.value) ? { settings: r.value, settingsError: null } : { settings: undefined, settingsError: r.code || 'FAILED' });
  paint();
}
/** 「다시 깔기」 · 「목록 다시 읽기」 — 결과를 접고 목록을 새로 읽는다 */
async function appsReload() { setApps({ settings: undefined, settingsError: null, fresh: true }); mvTried.add('apps'); await openApps(); }
/** 다시 로그인할 곳 체크 — 먼저 그려 두고, 엔진에 적지 못하면 되돌리고 알린다 */
async function appsCheck(id) {
  const list = appsOf().checks; if (!Array.isArray(list)) return;
  const item = list.find((x) => x.id === id); if (!item) return;
  const done = !item.done, flip = (v) => setApps({ checks: (appsOf().checks || []).map((x) => (x.id === id ? { ...x, done: v } : x)) });
  flip(done); paint();
  if (fixture) return;
  const r = (await untilFree(120000)) ? await store.call('moveCheck', { id, done }) : { ok: false, code: 'BUSY' };
  if (!r.ok) { flip(!done); paint(); note(`체크를 적지 못했습니다. ${failureText(r.code)}`); }
}
const MOVE_FLOWS = {
  moveOpen: openMove, moveGo, moveCount, moveTake, moveRelease, moveAdd, appsGo, appsReload, appsRestore,
  moveResume: () => moveStartWith(mv?.state?.from, mv?.state?.choices),
  moveAgain,
};

/* ── 파일 되살리기 목록(엔진 openFileCatalog · queryFileCatalog · setFileSelection) ── */
async function openCatalog() {
  const s = state(); if (fixture || !s) return;
  const req = catalogScope;
  catalog = { loading: true, query: '', rows: [], req }; queued = null; paint();
  if (closing) await closing;
  if (screen !== 'restore' || catalogScope !== req) return;
  const opened = await store.call('openFileCatalog', { profile: s.profile, ...(req ? { from: req.from, folder: req.folder, ...(req.sub ? { sub: req.sub } : {}) } : {}) });
  if (screen !== 'restore' || catalogScope !== req) {
    if (opened.ok && opened.value?.token) void store.call('closeFileCatalog', { profile: opened.value.profile ?? s.profile, token: opened.value.token });
    return;
  }
  if (!opened.ok) {
    const waiting = ['RUN_ACTIVE', 'JOB_BUSY', 'BUSY'].includes(opened.code);
    // 옛 PC 판의 거절 글은 그릴 때 옛 기기 이름으로 만든다(카본 A1) — 여기는 공통 글
    catalog = { loading: false, waiting, req, errorCode: opened.code, error: waiting ? '예약 백업이나 하던 일이 끝나면 저절로 엽니다.' : failureText(opened.code), rows: [] };
    clearTimeout(retryTimer);
    if (waiting) retryTimer = setTimeout(() => { if (screen === 'restore' && catalog?.waiting) void openCatalog(); }, 15000);
    paint(); return;
  }
  catalog = { ...opened.value, req, query: '', rows: [], offset: 0, loading: false };
  await query('', 0, false);
}
async function query(q, offset, append) {
  if (!catalog?.token) { if (catalog?.loading) queued = { q, offset, append }; return; }
  const r = await store.call('queryFileCatalog', { profile: catalog.profile, token: catalog.token, query: q, offset });
  if (!r.ok) {
    if (r.code === 'BUSY') { queued = { q, offset, append }; return; } // 앞선 호출이 끝나면 이어서 찾는다
    if (r.code === 'CATALOG_EXPIRED') return openCatalog();
    return note(failureText(r.code));
  }
  if (!catalog?.token) return;
  catalog = { ...catalog, ...r.value, rows: append ? [...catalog.rows, ...r.value.rows] : r.value.rows, offset: append ? catalog.offset : r.value.offset, query: q };
  paint();
}
function flushQuery() {
  if (!queued || store.busy || !catalog?.token) return;
  const x = queued; queued = null;
  void query(x.q, x.offset, x.append);
}
async function select(action, ids) {
  if (!catalog?.token) return;
  const r = await store.call('setFileSelection', { profile: catalog.profile, token: catalog.token, revision: catalog.selection.revision, action, ...(ids ? { ids } : {}), ...(action === 'all' ? { query: catalog.query || '' } : {}) });
  if (!r.ok) {
    if (r.code === 'SELECTION_STALE' || r.code === 'CATALOG_EXPIRED') return openCatalog();
    // 모두 고르기는 이미 고른 것에 더한다 — 합이 1,000개를 넘은 까닭을 그대로 쓴다(Opus -b FA4)
    if (action === 'all' && r.code === 'SELECTION_LIMIT') return note('이미 고른 파일과 합치면 1,000개를 넘습니다. 「고른 것 비우기」 뒤 다시 눌러 주세요.', 7000);
    return note(failureText(r.code));
  }
  if (action === 'all') { catalog = { ...catalog, ...r.value }; return void query(catalog.query || '', 0, false); }
  const picked = new Set(ids || []);
  catalog = { ...catalog, ...r.value, rows: catalog.rows.map((f) => (action === 'clear' ? { ...f, selected: false } : picked.has(f.id) ? { ...f, selected: action === 'add' } : f)) };
  paint();
}
/* ── 옛 PC 백업에서 꺼내기(조율 세션 793e0d6dc — browseBackupFolder · openFileCatalog의 from · folder · sub) ── */
/** 들어오기 — 옮겨 온 PC의 옛 기기(moveState.from). 너무 커서 옮기지 않은 폴더가 하나뿐이면 그 폴더부터 연다 */
function oldStart(folder) {
  const from = mv?.state?.from;
  if (!from) return note('옮겨 온 옛 PC를 아직 읽지 못했습니다. 잠시 뒤 다시 눌러 주세요.');
  const big = moveBigFolders(mv?.result), list = oldFolders(mv?.result);
  const f = folder ? list.find((x) => x.original === folder) : big.length === 1 ? list.find((x) => x.original === big[0].original) : null;
  old = { from, folder: f?.original || null, label: f?.label || null, sub: '' };
  go('restore-old');
  if (old.folder) void oldLoad();
}
/** 한 층 읽기 — 늦게 온 답(다른 폴더로 옮긴 뒤)은 버린다 */
async function oldLoad() {
  if (!state() || !old?.folder) return;
  const my = ++oldSeq; old = { ...old, level: undefined, error: null, code: null }; paint();
  if (fixture) return;
  // 「파일 되살리기」에서 들어오면 그 화면이 연 이 PC의 목록 열기가 호출 줄을 쥐고 있다 — 2분까지 기다린다(Opus 대체 검수 F6)
  if (store.busy && !(await untilFree(120000))) { if (my === oldSeq && old) { old = { ...old, level: null, error: '앞서 열던 목록을 정리하느라 아직 읽지 못했습니다. 「다시 읽기」를 눌러 주세요.', code: 'BUSY' }; paint(); } return; }
  // 기다리는 사이 다른 층이나 화면으로 갔으면 부르지 않는다(카본 A4)
  if (my !== oldSeq || !old?.folder) return;
  const s = state(), ask = { from: old.from, folder: old.folder, sub: old.sub };
  const r = await store.call('browseBackupFolder', { profile: s.profile, from: ask.from, folder: ask.folder, ...(ask.sub ? { sub: ask.sub } : {}) });
  if (my !== oldSeq || !old) return;
  // 옛 PC 판의 거절 글은 그릴 때 옛 기기 이름으로 만든다(oldFailText) — 여기는 그 밖의 부호의 공통 글만 둔다(카본 A1)
  old = r.ok && r.value && typeof r.value === 'object' ? { ...old, level: r.value } : { ...old, level: null, code: r.code, error: failureText(r.code) };
  paint();
}
/** 고른 범위로 목록을 연다 — 「파일 되살리기」 화면이 그 범위로 그린다 */
function oldOpen() {
  if (!old?.folder || !old.level) return;
  go('restore', { from: old.from, folder: old.folder, label: old.label, sub: old.sub || '' });
}
/** 첫 목록(폴더 고르기)으로 — 판이 바뀌어 고른 자리를 못 찾았을 때도(카본 A5) */
function oldTop() {
  if (!old && !catalog?.req) return;
  oldSeq++; old = { from: old?.from || catalog.req.from, folder: null, label: null, sub: '' };
  if (screen === 'restore-old') return paint();
  go('restore-old');
}
function closeCatalog() {
  const c = catalog; catalog = null; queued = null; clearTimeout(retryTimer);
  if (c?.token && !fixture) closing = store.call('closeFileCatalog', { profile: c.profile, token: c.token }).finally(() => { closing = null; });
}

/* ── 복구 코드 · 비상 복구 파일 · 비밀 열쇠 금고 · 토큰 제외 이어 하기(RECOVERY_VAULT_AND_CONTINUITY_DESIGN.md · 워커 RPC 17개) ── */
const EXAMPLE_NOTE = '예시 화면이라 실제로 보내지 않았습니다.';
/** 칸에 친 복구 코드를 꺼내고 그 자리에서 칸과 기억을 비운다(제출 직후 비우기). 없으면 빈 글 */
function takeCode(id) {
  const el = room.querySelector(`#${id}`), v = String((el?.value || typedCodes[id] || '')).trim();
  if (el) el.value = '';
  delete typedCodes[id];
  return v;
}
function clearCodes() { for (const id of CODE_INPUTS) { delete typedCodes[id]; const el = room.querySelector(`#${id}`); if (el) el.value = ''; } }
/** 복구 코드가 비었을 때 — 알리고 그 칸으로 */
function needCode(id) { note('복구 코드를 넣어 주세요.'); room.querySelector(`#${id}`)?.focus({ preventScroll: true }); }
/**
 * 화면을 옮길 때의 정리. 복구 코드 칸은 언제나 비운다. 복구 코드 화면들을 떠나면 워커가 쥔 코드 초안과 고른 파일 표를 버린다(recoveryCodeClear) —
 * 새 코드로 USB 파일을 저장한 뒤 금고를 다시 잠그러 가는 길(code → vault)만 초안을 남기고, 금고 화면을 떠날 때 버린다
 */
/** 창에 보이는 새 복구 코드 초안의 10분 — 워커가 지우는 때에 맞춰 창에서도 지우고 알린다 */
let draftTimer = null;
const DRAFT_MS = 10 * 60 * 1000;
function clearDraftTimer() { if (draftTimer) { clearTimeout(draftTimer); draftTimer = null; } }
function armDraftTimer() {
  clearDraftTimer();
  draftTimer = setTimeout(() => {
    draftTimer = null;
    if (!vt.draft && !vt.saved?.draftId && !vt.resealDraft) return;
    vt = { ...vt, draft: null, resealDraft: null, ...(vt.saved ? { saved: { ...vt.saved, draftId: null } } : {}) };
    paint();
    note('새 복구 코드 초안이 10분이 지나 닫혔습니다. 필요하면 코드를 다시 만들어 주세요.', 9000);
  }, DRAFT_MS);
}
function vaultLeave(id) {
  syncAiVt();
  clearCodes();
  if (id === screen) return;
  if (vt.aiConsent || vt.aiErr) vt = { ...vt, aiConsent: null, aiErr: null };
  const reseal = screen === 'code' && id === 'vault' && vt.saved?.needsVaultReseal && vt.saved?.draftId;
  const dropCode = (screen === 'code' || screen === 'code-open') && !reseal;
  const dropReseal = screen === 'vault' && vt.resealDraft;
  if ((dropCode || dropReseal) && !fixture) void store.aside('recoveryCodeClear');
  if (dropCode || dropReseal) clearDraftTimer();
  if (screen === 'code' || screen === 'code-open' || screen === 'vault' || screen === 'continuity') {
    // 들어올 때마다 새로 읽는다 — 고른 것과 결과(지문 · 경로 목록)를 화면 밖에 남기지 않는다
    vt = { show: {}, ...(reseal ? { resealDraft: vt.saved.draftId } : {}), ...(id === 'continuity' || screen === 'continuity' ? {} : { cont: vt.cont }) };
    vaultScanSeq++;
  }
}
/** 금고 화면들의 엔진 호출 — 같은 단추를 두 번 보내지 않고, 도는 동안 그 화면의 단추를 막는다. 다른 호출이 쥐고 있으면 잠깐 기다린다 */
async function vtCall(id, method, ...args) {
  if (runningCalls.has(method) || vt.running) return { ok: false, code: 'SKIP' };
  runningCalls.add(method);
  vt = { ...vt, running: id }; paint();
  try {
    if (store.busy && !(await untilFree(15000))) { note(failureText('BUSY')); return { ok: false, code: 'SKIP' }; }
    return await store.call(method, ...args);
  } finally { runningCalls.delete(method); vt = { ...vt, running: null }; paint(); }
}
const quiet = (r) => r.code === 'CANCELED' || r.code === 'SKIP';

async function codeDraft() {
  if (fixture) return note(EXAMPLE_NOTE);
  const r = await vtCall('code-draft', 'recoveryCodeDraft');
  if (r.ok && r.value && Array.isArray(r.value.groups)) { vt = { ...vt, draft: r.value, saved: null, resealError: null, codeError: null, recordError: null }; armDraftTimer(); }
  else if (!quiet(r)) vt = { ...vt, codeError: r.ok ? 'FAILED' : r.code };
  paint();
  if (vt.draft) {
    // F3: 좁은 창에서도 새 코드 종이가 보이게 한다
    room.querySelector('.print-area')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    room.querySelector('[data-act="reveal"]')?.focus({ preventScroll: true });
  }
}
/**
 * USB 파일과 이 PC 설정 기록을 모두 마친 뒤의 창 기억. F3: 새 코드 초안은 바로 지우지 않고 창을 떠나거나 10분이 될 때까지 종이에 적고 인쇄할 수
 * 있게 남긴다 — 워커에서는 이미 쓴 초안이라, saved가 있는 동안 화면은 저장 단추 대신 인쇄만 보인다
 */
function kitSavedState(value, aio) {
  const again = !!value?.needsVaultReseal && typeof value?.draftId === 'string';
  vt = { ...vt, saved: { needsVaultReseal: again, draftId: again ? value.draftId : null, aio }, resealError: null, codeError: null, recordError: null, recordRetryError: null };
  if (again) armDraftTimer();
  else if (!vt.draft) clearDraftTimer();
  return again;
}
async function codeSave() {
  if (fixture) return note(EXAMPLE_NOTE);
  const s = state(), tab = codeTabOf(s, vt), aio = vt.keep === 'all-in-one';
  if (aio && vt.aioOk !== true) return note('한 파일에 함께 보관하려면 확인 칸에 먼저 체크해 주세요.');
  const arg = { mode: aio ? 'all-in-one' : 'split', ...(aio ? { confirmAllInOne: true } : {}) };
  if (tab === 'new') {
    if (!vt.draft?.draftId) return note('먼저 「새 코드 만들기」를 눌러 주세요.');
    // 이미 저장에 쓴 초안은 다시 보내지 않는다(F3)
    if (vt.saved && !vt.recordError) return note('이 코드로 비상 복구 파일을 이미 저장했습니다. 새로 만들려면 「코드 다시 만들기」를 눌러 주세요.');
    arg.draftId = vt.draft.draftId;
  }
  else { const code = takeCode('code-exist'); if (!code) return needCode('code-exist'); arg.existingCode = code; }
  const r = await vtCall('code-save', 'saveUsbRecoveryKit', arg);
  if (r.ok && r.value?.recordError) {
    // USB 파일은 저장했지만 이 PC 설정에 적지 못했다 — 새 코드 초안을 지우지 않고(워커도 10분 더 쥔다) 경고를 띄운다
    vt = { ...vt, saved: null, recordError: r.value.recordError, recordRetryError: null, codeError: null, resealError: null };
    if (vt.draft) armDraftTimer();
    note('비상 복구 파일은 USB에 저장했지만 이 PC 설정에 기록하지 못했습니다. 방금 만든 복구 코드는 버리지 마세요.', 9000);
  } else if (r.ok) {
    const again = kitSavedState(r.value, aio);
    note(again ? '비상 복구 파일을 저장했습니다. 이어서 금고를 새 코드로 다시 잠가 주세요.' : '비상 복구 파일을 저장했습니다.', 7000);
  } else if (!quiet(r)) { vt = { ...vt, codeError: r.code, ...(r.code === 'DRAFT_EXPIRED' ? { draft: null } : {}) }; if (r.code === 'DRAFT_EXPIRED') clearDraftTimer(); }
  paint();
  if (vt.saved?.needsVaultReseal) room.querySelector('[data-act="code-reseal"], [data-act="code-to-vault"]')?.focus({ preventScroll: true });
}
/** 「설정 기록 다시 저장」 — USB 파일은 다시 쓰지 않고 워커가 쥔 기록만 이 PC 설정에 다시 적는다(GA3 · Q3) */
async function codeRecordRetry() {
  if (fixture) return note(EXAMPLE_NOTE);
  const r = await vtCall('code-record-retry', 'saveUsbRecoveryKit', { recordOnly: true });
  if (r.ok) {
    const again = kitSavedState(r.value, r.value?.kit?.mode === 'all-in-one');
    note(again ? '이 PC 설정에 기록했습니다. 이어서 금고를 새 코드로 다시 잠가 주세요.' : '이 PC 설정에 기록했습니다.', 7000);
  } else if (!quiet(r)) {
    vt = { ...vt, recordRetryError: r.code };
    note(r.code === 'DRAFT_EXPIRED' ? '시간이 지나 다시 기록할 내용이 닫혔습니다. 「USB에 비상 파일 저장」을 다시 눌러 주세요.' : vaultFailureText(r.code), 9000);
  }
  paint();
  if (vt.saved?.needsVaultReseal) room.querySelector('[data-act="code-reseal"], [data-act="code-to-vault"]')?.focus({ preventScroll: true });
}
async function codeReseal() {
  if (fixture) return note(EXAMPLE_NOTE);
  const draftId = vt.saved?.draftId;
  if (!draftId) return note(failureText('DRAFT_EXPIRED'));
  const r = await vtCall('code-reseal', 'secretVaultSeal', { draftId, useSealedFiles: true });
  if (r.ok) { clearDraftTimer(); vt = { ...vt, saved: { needsVaultReseal: false, resealed: true }, draft: null, resealError: null }; note('비밀 열쇠 금고를 새 복구 코드로 다시 잠갔습니다.', 7000); }
  else if (!quiet(r)) {
    vt = { ...vt, resealError: r.code, ...(r.code === 'DRAFT_EXPIRED' ? { saved: { ...vt.saved, draftId: null }, draft: null } : {}) };
    if (r.code === 'DRAFT_EXPIRED') clearDraftTimer();
  }
  paint();
}
async function openPick() {
  if (fixture) return note(EXAMPLE_NOTE);
  const r = await vtCall('open-pick', 'pickUsbRecoveryKit');
  if (r.ok && r.value?.kitToken) vt = { ...vt, kit: r.value, extOk: false, openError: null };
  else if (!quiet(r)) vt = { ...vt, kit: null, extOk: false, openError: r.code === 'INVALID' || r.code === 'BAD_INPUT' ? 'KIT_INVALID' : r.code };
  paint();
}
async function openGo() {
  if (fixture) return note(EXAMPLE_NOTE);
  const kit = vt.kit;
  if (!kit?.kitToken) return note('먼저 비상 복구 파일을 골라 주세요.');
  if (vt.extOk !== true) return note('직접 만든 파일인지 확인 칸에 먼저 체크해 주세요.');
  const code = kit.needsCode ? takeCode('code-open-in') : '';
  if (kit.needsCode && !code) return needCode('code-open-in');
  const r = await vtCall('open-go', 'openUsbRecoveryKit', { kitToken: kit.kitToken, confirmedExternal: true, ...(code ? { recoveryCode: code } : {}) });
  if (r.ok) { vt = { show: {} }; note('복구 전용 연결을 열었습니다. 파일 되살리기나 비밀 열쇠 금고에서 자료를 꺼내세요.', 9000); return go('home'); }
  if (quiet(r)) return;
  // 코드만 틀렸으면 고른 파일은 그대로 두고 코드만 다시 받는다. 그 밖에는 파일부터 다시 고른다(워커가 고른 파일을 버린다)
  const retype = ['BAD_CODE', 'BAD_CHECKSUM', 'KEY_MISMATCH', 'RECOVERY_CODE_REQUIRED'].includes(r.code);
  vt = { ...vt, openError: r.code, ...(retype ? {} : { kit: null, extOk: false }) };
  paint();
  if (retype) room.querySelector('#code-open-in')?.focus({ preventScroll: true });
}
/** 금고에 담을 파일 찾기(읽기 호출이라 창의 호출 줄을 잡지 않는다). 화면을 떠나면 늦은 답은 버린다 */
async function loadVaultScan() {
  // 워커는 찾기를 한 번에 하나만 받는다(JOB_BUSY) — 도는 찾기가 있으면 그 답을 기다린다
  if (fixture || vt.scanning) return;
  const my = ++vaultScanSeq;
  vt = { ...vt, scan: undefined, scanError: null, scanning: true }; paint();
  const r = await store.aside('secretVaultScan');
  if (my !== vaultScanSeq || screen !== 'vault') return;
  vt = { ...vt, scanning: false, ...(r.ok && r.value && Array.isArray(r.value.candidates) ? { scan: r.value, removalOk: false, picks: {} } : { scan: null, scanError: r.code === 'JOB_BUSY' ? 'BUSY' : r.code || 'FAILED' }) };
  paint();
}
async function vaultEnable() {
  if (fixture) return note(EXAMPLE_NOTE);
  const r = await vtCall('vault-enable', 'secretVaultEnable');
  if (r.ok) { vt = { ...vt, vaultError: null }; note('비밀 열쇠 금고를 켰습니다. 담을 파일을 고르고 복구 코드로 첫 금고를 잠가 주세요.', 9000); void loadVaultScan(); }
  else if (!quiet(r)) { vt = { ...vt, vaultError: r.code }; paint(); }
}
async function vaultPickFiles() {
  if (fixture) return note(EXAMPLE_NOTE);
  const r = await vtCall('vault-pick', 'secretVaultPickFiles');
  if (r.ok) {
    const got = Array.isArray(r.value?.accepted) ? r.value.accepted : [], picks = { ...(vt.picks || {}) };
    for (const c of got) picks[c.id] = true;
    vt = { ...vt, picked: [...(vt.picked || []).filter((x) => !got.some((c) => c.id === x.id)), ...got], picks, pickRejected: Array.isArray(r.value?.rejected) ? r.value.rejected : [] };
    if (got.length) note(`파일 ${count(got.length)}개를 목록에 더했습니다.`);
  } else if (!quiet(r)) note(vaultFailureText(r.code));
  paint();
}
async function vaultSeal() {
  if (fixture) return note(EXAMPLE_NOTE);
  const list = vaultCandidates(vt), ids = list.filter((c) => vaultPicked(c, vt.picks)).map((c) => c.id);
  const removing = list.some((c) => c.inVault && !vaultPicked(c, vt.picks));
  if (!ids.length) return note(failureText('EMPTY_VAULT'));
  if (removing && vt.removalOk !== true) return note(failureText('VAULT_REMOVAL_NOT_ALLOWED'));
  const draftId = vt.resealDraft || null, code = draftId ? '' : takeCode('vault-code');
  if (!draftId && !code) return needCode('vault-code');
  const r = await vtCall('vault-seal', 'secretVaultSeal', { candidateIds: ids, ...(draftId ? { draftId } : { recoveryCode: code }), ...(removing ? { allowRemoval: true } : {}) });
  if (r.ok) {
    const rej = Array.isArray(r.value?.rejected) ? r.value.rejected : [];
    vt = { ...vt, resealDraft: null, removalOk: false, picks: {}, picked: [], pickRejected: rej, vaultError: null };
    note(`비밀 열쇠 금고를 잠갔습니다.${rej.length ? ` 담지 못한 파일 ${count(rej.length)}개는 목록 아래에 적었습니다.` : ''}`, 7000);
    void loadVaultScan();
    return;
  }
  if (quiet(r)) return;
  vt = { ...vt, vaultError: r.code, ...(r.code === 'DRAFT_EXPIRED' ? { resealDraft: null } : {}) };
  paint();
  if (r.code === 'VAULT_SOURCE_CHANGED') void loadVaultScan();
}
async function vaultSet(id, method, arg, done) {
  if (fixture) return note(EXAMPLE_NOTE);
  const r = arg === undefined ? await vtCall(id, method) : await vtCall(id, method, arg);
  if (r.ok) note(done); else if (!quiet(r)) note(vaultFailureText(r.code));
}
async function vaultList() {
  if (fixture) return note(EXAMPLE_NOTE);
  vt = { ...vt, listError: null };
  const r = await vtCall('vault-list', 'secretVaultList');
  if (r.ok && Array.isArray(r.value)) vt = { ...vt, list: r.value, snap: r.value.some((x) => x.id === vt.snap) ? vt.snap : r.value[0]?.id || null, result: null, resultError: null };
  else if (!quiet(r)) vt = { ...vt, list: null, listError: r.code };
  paint();
}
/** 보관된 금고 열기 — 폐기할 목록만(inspect) 또는 되살리기(restore). target을 주면 그 자리로(건너뛴 파일 꺼내기) */
async function vaultOpen(kind, target = null, onlyRelPaths = null) {
  if (fixture) return note(EXAMPLE_NOTE);
  if (!vt.snap) return note('보관된 금고 판을 먼저 골라 주세요.');
  const code = takeCode('vault-rcode');
  if (!code) return needCode('vault-rcode');
  const reason = vt.reason === 'lost_or_stolen' ? 'lost_or_stolen' : 'broken_or_replaced', lost = reason === 'lost_or_stolen';
  const targetMode = target || (vt.target === 'mapped_projects' ? 'mapped_projects' : 'safe_folder');
  // F6: 건너뛴 파일 꺼내기(target)는 실패해도 앞선 결과와 놓을 자리를 그대로 둔다 — 코드를 다시 넣어 또 누를 수 있게
  vt = { ...vt, skippedError: null, ...(target ? {} : { resultError: null }) };
  const r = kind === 'inspect'
    ? await vtCall('vault-inspect', 'secretVaultInspect', { snapshotId: vt.snap, recoveryCode: code })
    : await vtCall(target ? 'vault-skipped-out' : 'vault-restore', 'secretVaultRestore', { snapshotId: vt.snap, recoveryCode: code, reason, ...(lost ? { allowOnLost: vt.lostOk === true } : {}), targetMode, ...(onlyRelPaths ? { onlyRelPaths } : {}) });
  if (r.ok) {
    vt = { ...vt, resultError: null, ...(target ? { target } : {}), result: { kind, reason, value: r.value || {}, target: targetMode } };
    if (kind === 'restore') note(r.value?.blocked ? '디스크에는 쓰지 않고 폐기할 열쇠 목록만 보여 드립니다.' : `금고 파일 ${count(Number(r.value?.restored) || 0)}개를 되살렸습니다.`, 7000);
  } else if (!quiet(r)) {
    if (target) { vt = { ...vt, skippedError: r.code }; note(vaultFailureText(r.code), 8000); }
    else vt = { ...vt, result: null, resultError: r.code };
  }
  paint();
}
/** 토큰 제외 이어 하기 — 들어오면 끝난 목록은 읽고, 아니면 새로 훑는다. 도는 동안에는 그대로 둔다(창 옆에서 돈다) */
async function contEnter() {
  const st = state()?.continuity?.status;
  if (st === 'done') return loadCont();
  if (st !== 'running') return contStart();
}
async function contStart() {
  if (fixture) return note(EXAMPLE_NOTE);
  vt = { ...vt, cont: null, running: 'cont-rescan' }; paint();
  const r = await store.aside('continuityStart');
  vt = { ...vt, running: null };
  if (!r.ok) note(failureText(r.code));
  paint();
}
async function loadCont() {
  if (fixture) return;
  const r = await store.aside('continuityState');
  if (screen !== 'continuity') return;
  if (r.ok && r.value && typeof r.value === 'object') { vt = { ...vt, cont: r.value }; paint(); }
}
/** 고르는 칸(「묶음:값」) — 창 기억만 바꾼다 */
function choosePick(v) {
  const [g, val] = String(v).split(':');
  if (g === 'ct' && ['new', 'existing'].includes(val)) vt = { ...vt, codeTab: val, codeError: null };
  else if (g === 'ck' && ['split', 'all-in-one'].includes(val)) vt = { ...vt, keep: val, aioOk: false };
  else if (g === 'vr' && ['broken_or_replaced', 'lost_or_stolen'].includes(val)) vt = { ...vt, reason: val, lostOk: false, result: null, resultError: null };
  else if (g === 'vt' && ['safe_folder', 'mapped_projects'].includes(val)) vt = { ...vt, target: val };
  else ui = { ...ui, pick: v };
}
/** 금고 화면들의 단추 · 확인 칸. 처리했으면 참 */
const aiCurState = () => state();

function inAiFixture() {
  return Boolean(fixture);
}

let aiReqSeq = 0;

function aiErrKo(code) {
  if (code === 'AI_WORK_CHANGED') return 'AI 작업 구성이 바뀌어 설정을 적용하지 못했습니다. 내용을 다시 확인한 뒤 동의해 주세요.';
  if (code === 'AI_WORK_FULL') return '일반 작업 폴더가 30개일 때는 AI 작업 백업을 켤 수 없습니다. 일반 작업 폴더를 29개 이하로 줄이면 켤 수 있습니다.';
  if (code === 'JOB_BUSY' || code === 'RUN_ACTIVE' || code === 'BUSY') return '다른 백업이나 복구 작업이 진행 중입니다. 작업이 끝난 뒤 다시 시도해 주세요.';
  if (code === 'POINT_NOT_FOUND' || code === 'POINT_DELETED' || code === 'SNAPSHOT_NOT_FOUND' || code === 'NOT_FOUND') return '선택한 완료 시점을 찾을 수 없거나 보관 기간이 지나 삭제되어 복구를 중단했습니다.';
  if (code === 'INVALID_TOKEN' || code === 'TOKEN_EXPIRED' || code === 'AI_RESUME_CHANGED' || code === 'RESUME_STALE' || code === '복구한 자료를 다시 확인해 주세요.') return '미리보기 정보가 바뀌었거나 만료되었습니다. 다시 미리보기를 실행해 주세요.';
  return '요청을 처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
}

function aiFail(msg) {
  vt = { ...vt, aiErr: msg };
  if (typeof note === 'function') note(msg);
  paint();
}

function aiAsk() {
  const s = aiCurState();
  if (!s || s.mode === 'restore' || !s.aiWork || vt.running || s.job) return true;
  const scope = s.aiWork.scope;
  if (!scope) {
    aiFail('동의 대상을 아직 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
    return true;
  }
  vt = { ...vt, aiConsent: scope, aiErr: null };
  paint();
  return true;
}

async function aiSet(nextEnabled) {
  const s = aiCurState();
  if (!s || s.mode === 'restore' || !s.aiWork || vt.running || s.job) return;
  if (inAiFixture(s)) {
    aiFail('미리 보기 화면에서는 실제 설정을 바꾸거나 백업을 보내지 않습니다.');
    return;
  }
  const scope = s.aiWork.scope;
  if (nextEnabled) {
    if (!scope || !vt.aiConsent || vt.aiConsent !== scope) {
      vt = { ...vt, aiConsent: null };
      aiFail(aiErrKo('AI_WORK_CHANGED'));
      return;
    }
  }
  const res = await vtCall(nextEnabled ? 'ai-accept' : 'ai-off', 'setAiWorkBackup', {
    scope: scope ?? null,
    enabled: Boolean(nextEnabled),
  });
  if (!res || res.code === 'SKIP') return;
  if (!res.ok) {
    const code = res.code || res.reason || res.error || '';
    if (code === 'AI_WORK_CHANGED') vt = { ...vt, aiConsent: null };
    aiFail(aiErrKo(code));
    return;
  }
  vt = { ...vt, aiConsent: null, aiErr: null };
  paint();
}

async function aiBackupNow() {
  const s = aiCurState();
  if (!s || s.mode === 'restore' || !s.aiWork || vt.running || s.job) return;
  if (inAiFixture(s)) {
    aiFail('미리 보기 화면에서는 실제 설정을 바꾸거나 백업을 보내지 않습니다.');
    return;
  }
  if (!s.aiWork.enabled) {
    aiFail('먼저 AI 작업 백업을 켠 뒤 지금 백업을 실행해 주세요.');
    return;
  }
  const res = await vtCall('ai-now', 'backupNow');
  if (!res || res.code === 'SKIP') return;
  if (!res.ok) {
    const code = res.code || res.reason || res.error || '';
    if (code === 'AI_WORK_CHANGED') vt = { ...vt, aiConsent: null };
    aiFail(aiErrKo(code));
    return;
  }
  vt = { ...vt, aiConsent: null, aiErr: null };
  vaultLeave('home');
  go('home');
}

function syncAiVt(s = aiCurState()) {
  const ai = s?.aiWork;
  const ctx = typeof ai?.context === 'string' && ai.context ? ai.context : null;
  const readyId = ctx && typeof ai?.ready?.id === 'string' && ai.ready.id ? ai.ready.id : null;
  let next = vt;
  let changed = false;
  if (next.aiConsent && next.aiConsent !== ai?.scope) {
    next = { ...next, aiConsent: null };
  }
  if (next.aiCtx !== undefined && next.aiCtx !== ctx) {
    changed = true;
    next = { ...next, aiConsent: null, aiErr: null, aiResume: null, aiApplied: null, aiHistory: null };
  }
  if (next.aiResume && (next.aiResume.context !== ctx || next.aiResume.readyId !== readyId)) {
    changed = true;
    next = { ...next, aiResume: null };
  }
  if (next.aiApplied && (next.aiApplied.context !== ctx || (readyId && next.aiApplied.readyId !== readyId))) {
    changed = true;
    next = { ...next, aiApplied: null };
  }
  if (next.aiHistory) {
    if (next.aiHistory.context !== ctx) {
      changed = true;
      next = { ...next, aiHistory: null };
    } else if (next.aiHistory.selected && next.aiHistory.readyId !== readyId) {
      changed = true;
      next = { ...next, aiHistory: { ...next.aiHistory, readyId, selected: null } };
    }
  }
  if (next.aiCtx !== ctx || next.aiReadyId !== readyId) {
    next = { ...next, aiCtx: ctx, aiReadyId: readyId };
  }
  if (changed) aiReqSeq += 1;
  if (next !== vt) vt = next;
}

async function aiDrill() {
  const s = aiCurState();
  if (!s || s.mode !== 'backup' || !s.aiWork?.context || !s.aiWork?.enabled) return;
  if (vt.running || s.job) return;
  if (inAiFixture(s)) {
    aiFail('미리 보기 화면에서는 실제 검사를 실행하지 않습니다.');
    return;
  }
  const ctx = s.aiWork.context;
  const reqId = ++aiReqSeq;
  const res = await vtCall('ai-drill', 'probeRestore');
  if (!res || quiet(res)) return;
  const cur = aiCurState();
  if (reqId !== aiReqSeq || !cur?.aiWork || cur.aiWork.context !== ctx) return;
  if (!res.ok) {
    const code = res.code || res.reason || res.error || '';
    aiFail(aiErrKo(code));
    return;
  }
  if (res.value && (res.value.canceled === true || res.value.started === false)) return;
  vt = { ...vt, aiErr: null };
  vaultLeave('home');
  go('home');
}

async function aiPreview() {
  const s = aiCurState();
  const ai = s?.aiWork;
  const ready = ai?.ready;
  if (!s || !ai?.context || !ready || typeof ready.id !== 'string' || !ready.id) return;
  if (vt.running || s.job) return;
  if (inAiFixture(s)) {
    aiFail('미리 보기 화면에서는 실제 미리보기를 실행하지 않습니다.');
    return;
  }
  const ctx = ai.context;
  const readyId = ready.id;
  const reqId = ++aiReqSeq;
  const res = await vtCall('ai-preview', 'previewAiResume', { id: readyId });
  if (!res || quiet(res)) return;
  const cur = aiCurState();
  if (reqId !== aiReqSeq || !cur?.aiWork || cur.aiWork.context !== ctx || cur.aiWork.ready?.id !== readyId) return;
  if (!res.ok || !res.value || typeof res.value !== 'object') {
    const code = res.code || res.reason || res.error || '';
    aiFail(aiErrKo(code));
    return;
  }
  const v = res.value;
  vt = {
    ...vt,
    aiCtx: ctx,
    aiReadyId: readyId,
    aiErr: null,
    aiApplied: null,
    aiResume: {
      context: ctx,
      readyId,
      preview: {
        token: typeof v.token === 'string' ? v.token : '',
        available: Math.max(0, Number(v.available) || 0),
        conflicts: Math.max(0, Number(v.conflicts) || 0),
        manual: Math.max(0, Number(v.manual) || 0),
        tools: Array.isArray(v.tools) ? v.tools.filter(Boolean).map(String) : [],
      },
    },
  };
  paint();
}

async function aiApply() {
  const s = aiCurState();
  const ai = s?.aiWork;
  const ready = ai?.ready;
  if (!s || !ai?.context || !ready || typeof ready.id !== 'string' || !ready.id) return;
  if (vt.running || s.job) return;
  const resume = vt.aiResume;
  if (!resume || resume.context !== ai.context || resume.readyId !== ready.id || !resume.preview) return;
  if (!(Number(resume.preview.available) > 0) || !resume.preview.token) return;
  if (inAiFixture(s)) {
    aiFail('미리 보기 화면에서는 실제 적용을 실행하지 않습니다.');
    return;
  }
  const ctx = ai.context;
  const readyId = ready.id;
  const token = resume.preview.token;
  const reqId = ++aiReqSeq;
  const res = await vtCall('ai-apply', 'applyAiResume', { token });
  if (!res || quiet(res)) return;
  const cur = aiCurState();
  if (reqId !== aiReqSeq || !cur?.aiWork || cur.aiWork.context !== ctx) return;
  if (cur.aiWork.ready && cur.aiWork.ready.id !== readyId) return;
  if (!res.ok || !res.value || typeof res.value !== 'object') {
    const code = res.code || res.reason || res.error || '';
    vt = { ...vt, aiResume: null };
    const msg = (code === 'INVALID_TOKEN' || code === 'TOKEN_EXPIRED' || code === 'AI_RESUME_CHANGED' || code === 'RESUME_STALE' || code === '복구한 자료를 다시 확인해 주세요.')
      ? aiErrKo(code)
      : (code === 'JOB_BUSY' || code === 'RUN_ACTIVE' || code === 'BUSY')
        ? '다른 백업이나 복구 작업이 진행 중입니다. 작업이 끝난 뒤 미리보기를 다시 열어 시도해 주세요.'
        : '요청을 처리하지 못했습니다. 미리보기를 다시 열어 시도해 주세요.';
    aiFail(msg);
    return;
  }
  const v = res.value;
  const curReadyId = typeof cur.aiWork.ready?.id === 'string' && cur.aiWork.ready.id ? cur.aiWork.ready.id : null;
  vt = {
    ...vt,
    aiCtx: ctx,
    aiReadyId: curReadyId,
    aiErr: null,
    aiResume: null,
    aiHistory: vt.aiHistory && vt.aiHistory.context === ctx ? { ...vt.aiHistory, readyId: curReadyId } : vt.aiHistory,
    aiApplied: {
      context: ctx,
      readyId,
      added: Math.max(0, Number(v.added) || 0),
      conflicts: Math.max(0, Number(v.conflicts) || 0),
      failed: Math.max(0, Number(v.failed) || 0),
      manual: Math.max(0, Number(v.manual) || 0),
    },
  };
  paint();
}

async function aiLoadPoints(nextOffset = 0) {
  const s = aiCurState();
  const ai = s?.aiWork;
  if (!s || !ai?.context) return;
  if (vt.running || s.job) return;
  if (inAiFixture(s)) {
    aiFail('미리 보기 화면에서는 완료 시점 목록을 불러오지 않습니다.');
    return;
  }
  const ctx = ai.context;
  const readyId = typeof ai.ready?.id === 'string' && ai.ready.id ? ai.ready.id : null;
  const offset = Math.max(0, Number(nextOffset) || 0);
  const reqId = ++aiReqSeq;
  const res = await vtCall('ai-history', 'listRestorePoints', { context: ctx, offset });
  if (!res || quiet(res)) return;
  const cur = aiCurState();
  if (reqId !== aiReqSeq || !cur?.aiWork || cur.aiWork.context !== ctx) return;
  const curReadyId = typeof cur.aiWork.ready?.id === 'string' && cur.aiWork.ready.id ? cur.aiWork.ready.id : null;
  if (curReadyId !== readyId) return;
  if (!res.ok || !res.value || typeof res.value !== 'object') {
    const code = res.code || res.reason || res.error || '';
    aiFail(aiErrKo(code));
    return;
  }
  const rawItems = Array.isArray(res.value.items) ? res.value.items : [];
  const items = rawItems
    .filter((x) => x && typeof x.id === 'string' && x.id)
    .slice(0, 5)
    .map((x) => ({ id: x.id, at: x.at ?? null, ai: Boolean(x.ai) }));
  vt = {
    ...vt,
    aiCtx: ctx,
    aiReadyId: curReadyId,
    aiErr: null,
    aiHistory: {
      context: ctx,
      readyId: curReadyId,
      offset,
      items,
      more: Boolean(res.value.more),
      selected: null,
    },
  };
  paint();
}

function aiSelectPoint(idx) {
  const s = aiCurState();
  if (!s?.aiWork?.context || vt.running || s.job) return true;
  const hist = vt.aiHistory;
  if (!hist || hist.context !== s.aiWork.context || !Array.isArray(hist.items)) return true;
  const item = hist.items[idx];
  if (!item) return true;
  const same = hist.selected?.id === item.id;
  vt = { ...vt, aiErr: null, aiHistory: { ...hist, selected: same ? null : item } };
  paint();
  return true;
}

async function aiRestorePoint() {
  const s = aiCurState();
  const ai = s?.aiWork;
  if (!s || !ai?.context) return;
  if (vt.running || s.job) return;
  const hist = vt.aiHistory;
  const sel = hist && hist.context === ai.context ? hist.selected : null;
  if (!sel || typeof sel.id !== 'string' || !sel.id) return;
  if (inAiFixture(s)) {
    aiFail('미리 보기 화면에서는 실제 복구를 실행하지 않습니다.');
    return;
  }
  const ctx = ai.context;
  const pointId = sel.id;
  const reqId = ++aiReqSeq;
  const res = await vtCall('ai-restore', 'restoreLatest', {
    point: { id: pointId, context: ctx },
    place: 'pick',
  });
  if (!res || quiet(res)) return;
  const cur = aiCurState();
  if (reqId !== aiReqSeq || !cur?.aiWork || cur.aiWork.context !== ctx) return;
  if (!res.ok) {
    const code = res.code || res.reason || res.error || '';
    if (res.error === '복구를 취소했습니다.' || code === 'CANCELED' || code === '복구를 취소했습니다.') return;
    aiFail(aiErrKo(code));
    return;
  }
  if (res.value && (res.value.canceled === true || res.value.started === false)) return;
  vt = { ...vt, aiErr: null, aiHistory: vt.aiHistory ? { ...vt.aiHistory, selected: null } : null };
  vaultLeave('home');
  go('home');
}

function vaultAct(id, el) {
  syncAiVt();
  const flip = (k) => { vt = { ...vt, [k]: !vt[k] }; paint(); };
  switch (id) {
    case 'code-draft': case 'code-redraft': void codeDraft(); return true;
    case 'code-save': void codeSave(); return true;
    case 'code-record-retry': void codeRecordRetry(); return true;
    case 'code-reseal': void codeReseal(); return true;
    case 'code-to-vault': go('vault'); return true;
    case 'code-print': if (fixture && !vt.draft) note(EXAMPLE_NOTE); else window.print(); return true;
    case 'code-aio-ok': flip('aioOk'); return true;
    case 'code-show': { const f = el.dataset.for; if (!CODE_INPUTS.includes(f)) return true; vt = { ...vt, show: { ...(vt.show || {}), [f]: !vt.show?.[f] } }; paint(); room.querySelector(`[data-act="code-show"][data-for="${f}"]`)?.focus({ preventScroll: true }); return true; }
    case 'open-pick': void openPick(); return true;
    case 'open-ok': flip('extOk'); return true;
    case 'open-go': void openGo(); return true;
    case 'vault-restore-open': {
      // 옮겨 오기 화면의 「비밀 열쇠 금고 되살리기」 — 백업하는 PC에서도 금고의 되살리기 쪽으로 바로 연다
      if (notYet('vault')) { void run(GLOBAL.vault, el); return true; }
      go('vault'); vt = { ...vt, tab: 'restore' }; paint(); return true;
    }
    case 'vault-enable': void vaultEnable(); return true;
    case 'vault-tab-seal': case 'vault-tab-restore': vt = { ...vt, tab: id === 'vault-tab-restore' ? 'restore' : 'seal' }; clearCodes(); paint(); room.querySelector(`[data-act="${id}"]`)?.focus({ preventScroll: true }); return true;
    case 'vault-auto': void vaultSet(id, 'secretVaultSetAutoReseal', !(state()?.secretVaultAutoReseal !== false), state()?.secretVaultAutoReseal !== false ? '자동 갱신을 껐습니다. 바뀐 파일은 직접 다시 잠가 주세요.' : '자동 갱신을 켰습니다. 잠근 파일이 바뀌면 이 PC가 저절로 다시 잠급니다.'); return true;
    case 'vault-rotated': void vaultSet(id, 'secretVaultMarkRotated', undefined, '열쇠를 새로 바꿨다고 적었습니다.'); return true;
    case 'vault-rescan': void loadVaultScan(); return true;
    case 'vault-pick': void vaultPickFiles(); return true;
    // 고름이 바뀌면 「금고에서 빼기」 확인은 다시 받는다
    case 'vault-cand': { const c = vaultCandidates(vt).find((x) => x.id === el.dataset.cand); if (c) { vt = { ...vt, picks: { ...(vt.picks || {}), [c.id]: !vaultPicked(c, vt.picks) }, removalOk: false }; paint(); } return true; }
    case 'vault-removal-ok': flip('removalOk'); return true;
    case 'vault-seal': void vaultSeal(); return true;
    case 'vault-list': void vaultList(); return true;
    case 'vault-snap': vt = { ...vt, snap: el.dataset.snap || null, result: null, resultError: null }; paint(); return true;
    case 'vault-lost-ok': vt = { ...vt, lostOk: !vt.lostOk, result: null }; paint(); return true;
    case 'vault-inspect': void vaultOpen('inspect'); return true;
    case 'vault-restore': void vaultOpen('restore'); return true;
    case 'vault-skipped-out': {
      // 직전 결과에서 되살리지 못한 파일만 안전 폴더로 꺼낸다
      const left = (Array.isArray(vt.result?.value?.results) ? vt.result.value.results : []).filter((x) => x?.status && x.status !== 'restored' && typeof x.relPath === 'string' && x.relPath).map((x) => x.relPath);
      if (!left.length) { note('건너뛴 파일이 없습니다.'); return true; }
      void vaultOpen('restore', 'safe_folder', [...new Set(left)].slice(0, 500)); return true;
    }
    case 'cont-rescan': void contStart(); return true;
    case 'ai-ask': return aiAsk();
    case 'ai-cancel': if (!vt.running) { vt = { ...vt, aiConsent: null, aiErr: null }; paint(); } return true;
    case 'ai-accept': void aiSet(true); return true;
    case 'ai-off': void aiSet(false); return true;
    case 'ai-now': void aiBackupNow(); return true;
    case 'ai-drill': void aiDrill(); return true;
    case 'ai-preview': void aiPreview(); return true;
    case 'ai-apply': void aiApply(); return true;
    case 'ai-resume-cancel': if (!vt.running) { aiReqSeq += 1; vt = { ...vt, aiResume: null, aiApplied: null, aiErr: null }; paint(); } return true;
    case 'ai-history': void aiLoadPoints(0); return true;
    case 'ai-history-prev': void aiLoadPoints(Math.max(0, (Number(vt.aiHistory?.offset) || 0) - 5)); return true;
    case 'ai-history-next': if (vt.aiHistory?.more) void aiLoadPoints((Number(vt.aiHistory?.offset) || 0) + 5); return true;
    case 'ai-point-0': case 'ai-point-1': case 'ai-point-2': case 'ai-point-3': case 'ai-point-4': return aiSelectPoint(Number(id.slice(9)));
    case 'ai-point-clear': if (!vt.running && vt.aiHistory) { vt = { ...vt, aiErr: null, aiHistory: { ...vt.aiHistory, selected: null } }; paint(); } return true;
    case 'ai-restore': void aiRestorePoint(); return true;
    case 'cont-cancel': if (fixture) note(EXAMPLE_NOTE); else void store.aside('continuityCancel').then((r) => note(r?.ok ? '훑기를 그만두는 중입니다.' : failureText(r?.code))); return true;
    default: return false;
  }
}

/* ── 단추 ── */
async function run(a, el) {
  if (!a) return;
  if (a.confirmAll) {
    ui = { ...ui, confirmAll: true }; paint();
    $('#live').textContent = [...(room.querySelector('#confirm-all')?.childNodes || [])].map((n) => n.textContent.trim()).filter(Boolean).join(' ');
    room.querySelector('[data-act="restore-all-go"]')?.focus({ preventScroll: true }); return;
  }
  if (a.call === 'restoreLatest' && ui.confirmAll) ui = { ...ui, confirmAll: false };
  // 한꺼번에 지워짐(설계 4.4) — 기본 자리로 되살리기와 「확인을 마침」은 상자로 한 번 더 묻는다. 폴더 하나만이면 그 줄의 경로를 둔다
  if (a.massAsk) {
    ui = { ...ui, massAsk: a.massAsk === 'ok' ? 'ok' : { folder: a.massAsk === 'one' ? el?.dataset?.path || null : null } }; paint();
    // 기본 화면이 다른 일을 먼저 보이면 상자가 열리지 않는다 — 말없이 지나가지 않게 알린다(FA2)
    if (!ui.massAsk) return note(failureText('JOB_BUSY'));
    const b = room.querySelector('.box');
    if (b) $('#live').textContent = [...b.childNodes].map((n) => n.textContent.trim()).filter(Boolean).join(' ');
    // 좁은 창(한 단)에서 아래쪽 폴더의 단추를 눌렀으면 상자가 위에 생긴다 — 상자를 보이게 굴린다(FA4)
    const r0 = b?.getBoundingClientRect();
    if (r0 && (r0.top < 96 || r0.bottom > innerHeight - 24)) b.scrollIntoView({ block: 'center' });
    room.querySelector('[data-act="mass-restore-go"], [data-act="mass-ok-go"]')?.focus({ preventScroll: true }); return;
  }
  if (a.pending) return soon(a.pending);
  if (a.drawer) return openDrawer(el);
  if (a.to && notYet(a.to)) return soon(notYet(a.to));
  if (a.to) return go(a.to);
  if (!a.call && !a.flow) return;
  if (fixture) return note('예시 화면이라 실제로 보내지 않았습니다.');
  if (a.signin) return signIn();
  // 같은 호출이 이미 기다리거나 도는 중이면 버린다 — 두 번 눌러 폴더 고르기 창이 다시 뜨지 않게(프로필 바꾸기를 먼저 보내는 단추도 같다).
  // 다른 호출(기기 목록 읽기 · 시각 찾기)이 잡고 있을 때만 잠깐 기다렸다 보낸다
  const key = a.call || a.flow;
  if (runningCalls.has(key)) return;
  runningCalls.add(key);
  // 도는 동안 그 단추를 막는다 — 창 상태(acct.running)에 두어 화면을 다시 그려도 막힌 채 나온다(Fable FA2).
  // Google 안내: takeWriteSeat는 늘 브라우저를 연다. rotateReadKey는 받아 둔 열쇠가 없을 때만 열어 두 경우에 다 맞는 글을 쓴다(Fable -c FA1)
  acct = { ...acct, running: a.id, googleWait: !!a.google }; paint();
  try {
    // 넘기기처럼 몇 분짜리 목록 읽기 뒤에 이어서 해도 되는 단추는 더 기다린다(a.wait, Fable 4b D12)
    if (store.busy && a.wait) note('앞서 읽던 목록을 다 읽은 뒤 이어서 합니다.', a.wait);
    if (store.busy && !(await untilFree(a.wait || 15000))) return note(failureText('BUSY'));
    if (a.google) note(a.google === 'maybe' ? '브라우저가 열리면 Google 로그인을 마쳐 주세요. Google Drive가 적힌 칸이 나오면 켜고 「계속」을 눌러 주세요. 5분 안에 마치지 않으면 다시 눌러야 합니다.' : '브라우저에서 Google 로그인을 마쳐 주세요. Google Drive가 적힌 칸이 나오면 켜고 「계속」을 눌러 주세요. 5분 안에 마치지 않으면 다시 눌러야 합니다.', 300000);
    return await send(a, el);
  } finally {
    runningCalls.delete(key);
    acct = { ...acct, running: null, googleWait: false };
    if (a.google && /^브라우저(에서|가 열리면) Google/.test(noteBar.textContent)) noteBar.classList.remove('on');
    paint();
  }
}
/** 분실 신고 뒤 Google 계정 페이지 — 주소는 엔진이 정한다(openGoogleAccount, 조율 세션 616e9dce5). 읽기 호출이라 창의 호출 줄을 잡지 않는다.
 *  브라우저를 못 열면 넣을 주소를 한 줄로 알린다 */
async function openGoogle(kind) {
  if (fixture) return note('예시 화면이라 실제로 열지 않았습니다.');
  const r = await store.aside('openGoogleAccount', kind);
  if (r.ok) return;
  const removal = String(state()?.account?.googleRemovalUrl || acct.lost?.url || 'myaccount.google.com/connections').replace(/^[a-z]+:\/\//i, '');
  note(`브라우저를 열지 못했습니다. ${kind === 'devices' ? 'myaccount.google.com/device-activity' : kind === 'apps' ? 'myaccount.google.com/connections' : removal} 주소를 브라우저에 직접 넣어 주세요.`, 12000);
}
/** 단추 하나의 호출과 그 답의 갈래 */
async function send(a, el) {
  if (a.flow === 'takeOver') return takeOver();
  if (a.flow === 'openRead') return openRead();
  if (a.flow && MOVE_FLOWS[a.flow]) return MOVE_FLOWS[a.flow]();
  if (a.call === 'closeWindow') {
    // 솔리오 안에서는 자리를 닫고 원클릭 판으로 돌아간다(window.close로 떨어지면 자리만 빈다)
    if (solioHost) { try { if (typeof solioHost.close === 'function') solioHost.close(); } catch { /* 자리가 이미 닫힘 */ } return; }
    const w = window.__TAURI__?.window?.getCurrentWindow?.(); return w ? w.close() : window.close();
  }
  let r;
  const where = ['restoreSelected', 'restoreLatest', 'restoreScope', 'restoreMassBefore'].includes(a.call) ? restorePlace(state(), ui.place, now(), ui.sentDefaultAt) : null;
  const place = where?.mode ?? null;
  // 기본 자리로 보낸 때를 적어 둔다 — 그 뒤의 겹침 거절만 「다운로드에는 놓을 수 없다」로 읽는다(Fable 셋째 -b FA1).
  // 그렇게 거절된 뒤 고른 자리로 보내면 이 창에서는 고르기를 굳힌다 — 다음에 다운로드로 돌아가 같은 실패를 되풀이하지 않게(-c FA1)
  if (where) ui = where.unsafe ? { ...ui, place: 'pick' } : { ...ui, sentDefaultAt: place === 'default' ? now() : null };
  if (a.call === 'restoreSelected') {
    if (!catalog?.token || !catalog.selection?.count) return;
    r = await store.call('restoreSelected', { profile: catalog.profile, token: catalog.token, revision: catalog.selection.revision, place });
    if (r.ok && r.value?.started) { catalog = null; screen = 'home'; return go('home'); }
    if (!r.ok && (r.code === 'CATALOG_EXPIRED' || r.code === 'SELECTION_STALE')) { note(failureText(r.code)); return openCatalog(); }
  } else if (a.call === 'restoreLatest') r = await store.call('restoreLatest', { place });
  // 옛 PC 판의 고른 층을 통째로 새 폴더에 받는다(restoreScope, E27) — 뒤에서 도는 되살리기라 기본 화면에서 진행과 「그만두기」를 본다
  else if (a.call === 'restoreScope') {
    if (!old?.folder) return;
    r = await store.call('restoreScope', { profile: state()?.profile, folder: old.folder, ...(old.from ? { from: old.from } : {}), ...(old.sub ? { sub: old.sub } : {}), place });
    if (r.ok) { catalog = null; return go('home'); }
    if (!(r.code === 'OUTPUT_UNSAFE' && place === 'default') && scopeFailText(r.code)) return note(scopeFailText(r.code), 9000);
  }
  // 한꺼번에 지워지기 전 판에서 바뀐 폴더들(또는 그 가운데 한 폴더)을 새 폴더로 받는다(restoreMassBefore, 9ddcbeb40) — 뒤에서 도는 되살리기다
  else if (a.call === 'restoreMassBefore') {
    const folder = a.perFolder ? el?.dataset?.path : a.folder, held = state()?.massHold?.beforeId || null, sentAt = Date.now();
    r = await store.call('restoreMassBefore', { place, ...(typeof folder === 'string' && folder ? { folder } : {}) });
    if (r.ok) { ui = { ...ui, massAsk: null }; acct = { ...acct, massSent: { beforeId: held, folder: typeof folder === 'string' && folder ? folder : null, at: sentAt } }; return go('home'); }
    // 다른 창이나 다른 길로 이미 확인을 마쳐 붙들어 둔 판이 없다
    if (r.code === 'NOT_FOUND') { ui = { ...ui, massAsk: null }; await store.refresh(); paint(); return note('붙들어 둔 판이 이제 없습니다. 이미 확인을 마쳤을 수 있습니다. 필요한 파일은 「파일 되살리기」에서 꺼내 주세요.', 9000); }
  }
  // 「확인을 마침」 — 멈춤을 풀고, 그 뒤 정리가 그 전의 판을 지우기 시작한다(massConfirm)
  else if (a.call === 'massConfirm') {
    r = await store.call('massConfirm');
    if (r.ok) { ui = { ...ui, massAsk: null }; note('확인을 마쳤습니다. 이제 정리가 보관 기간이 지난 판을 지웁니다.', 9000); return go('home'); }
  }
  else if (a.call === 'removeSource') r = await store.call('removeSource', el?.dataset.path ?? a.arg);
  // 첫 보호 범위(설계 4.17) — 줄마다의 「넣기 · 빼기」와 「추가 보호」. 더하지 못한 폴더는 그 까닭을 한 줄로 알린다
  else if (a.call === 'rangeSet') r = await store.call('rangeSet', { path: el?.dataset.path, on: el?.dataset.on === '1' });
  else if (a.call === 'rangeAdd') {
    r = await store.call('rangeAdd');
    if (r.ok && Array.isArray(r.value?.skipped) && r.value.skipped.length) note(rangeSkipText(r.value.skipped), 12000);
  }
  // 폴더 자동 추천의 「이 목록으로 바꾸기」(12-07) — 엔진의 답(applied · canceled · unchanged)을 그대로 읽는다(Fable 설계 검토 P1 #3).
  // 바꿨으면 기본 화면으로 돌아가 알리고, 확인 창에서 취소했으면 이 화면에 남는다
  else if (a.call === 'rangeApply') {
    r = await store.call('rangeApply');
    if (r.ok) {
      if (r.value?.applied === true) { note('지키는 폴더를 새 추천 목록으로 바꿨습니다. 다음 백업부터 반영됩니다.', 9000); return go('home'); }
      paint();
      if (r.value?.unchanged === true) return note('지키는 폴더는 그대로입니다.');
      return undefined;
    }
  }
  // 「다시 찾기」 — 거절되면(복구 전용 · 이미 보호 중) 폴더 자동 추천 화면이 실패 상자를 보이게 적는다
  else if (a.call === 'rangeFind') {
    r = await store.call('rangeFind');
    acct = { ...acct, rangeError: r.ok ? null : r.code || 'FAILED' };
    if (!r.ok) paint();
  }
  // 분실 신고 뒤에는 Google 걸음을 확인받아야 봉투를 올린다(설계 2.4 (5)(나)) — 확인했을 때만 googleStepDone
  else if (a.account) {
    if (state()?.account?.googleStepRequired && !acct.googleAck) return note(failureText('GOOGLE_STEP'));
    r = await store.call(a.call, { googleStepDone: acct.googleAck === true });
    // Google 걸음 확인은 그 한 번의 호출에만 쓴다 — 성공하면 비워, 같은 창에서 다시 걸음이 생기면 다시 확인받는다(카본 A3)
    if (r.ok) acct = { ...acct, googleAck: false };
  } else if (a.onAccountProfile) {
    // 보호 범위의 폴더는 b2 프로필에 고른다 — 새로 깐 PC의 지금 프로필은 local이다(profiles.cjs)
    if (state()?.profile !== 'b2') { const sw = await store.call('selectProfile', 'b2'); if (!sw.ok) return note(failureText(sw.code)); }
    r = await store.call(a.call);
    if (r.ok) void store.refresh();
  }
  else if (a.withProfile) r = await store.call(a.call, { profile: state()?.profile, ...(a.extra || {}) });
  else if (a.args) r = await store.call(a.call, ...a.args);
  else if (a.arg !== undefined) r = await store.call(a.call, a.arg);
  else r = await store.call(a.call);
  // 다른 일이 도는 중이라 거절된 것은 폴더가 없다는 뜻이 아니다(FA3)
  // 만들다 만 폴더(E29 — unfinished)는 지우러 여는 것이라, 없으면 이미 지운 것이다
  const unfinished = a.arg?.unfinished === true || a.extra?.unfinished === true;
  if (!r.ok && (a.call === 'openSelectedRestoreFolder' || a.call === 'openRestoreFolder') && !['BUSY', 'JOB_BUSY', 'CANCELED'].includes(r.code)) return note(unfinished ? '만들다 만 폴더를 찾을 수 없습니다. 이미 지웠다면 더 할 일은 없습니다.' : '되살린 폴더를 찾을 수 없습니다. 옮기거나 지웠다면 「파일 되살리기」로 다시 꺼내 주세요.');
  if (!r.ok && r.code === 'OUTPUT_UNSAFE' && place === 'default') { ui = { ...ui, place: 'pick', massAsk: null }; note('다운로드가 지키는 폴더와 겹쳐 그 안에는 되살릴 수 없습니다. 놓을 자리를 고르도록 바꿨으니 다시 눌러 주세요.'); return paint(); }
  if (!r.ok && r.code === 'REPO_EXISTS') { acct = { ...acct, repoExists: true }; return paint(); }
  if (!r.ok && r.code === 'GOOGLE_STEP') acct = { ...acct, googleAck: false };
  if (!r.ok) return r.code === 'CANCELED' ? undefined : note(failureText(r.code));
  if (a.call === 'startProtection' || a.call === 'continueBackup') { acct = { ...acct, repoExists: false, googleAck: false }; return go('home'); }
  // 분실 신고 → 남은 걸음 화면 · 새 복구 정보를 맡긴 뒤 → 기본 화면
  if (a.after === 'lost') { acct = { ...acct, lost: { name: acct.lostTarget?.name || '', at: Date.now(), url: r.value?.googleRemovalUrl || null, next: r.value?.next || null }, lostTarget: null, devices: null }; return go('lost-2'); }
  if (a.after === 'lost-done') { acct = { ...acct, lost: null, googleAck: false }; note('새 복구 정보를 맡겼습니다.'); return go('home'); }
  if (a.call === 'restoreChoose' && a.args?.[1] === 'continue') {
    const after = afterUndo(state());
    note(`되돌린 판에서 이어 갑니다.${after.text ? ` ${after.text}` : ''}`, 9000);
    // 이 PC가 다시 백업하면 알렸으니 기본 화면에 같은 줄을 또 띄우지 않는다(엔진 restoreEnded → restoreSeen).
    // 백업이 저절로 돌지 않는 끝(되살리기만 하는 PC 등)은 기본 화면 줄로 「확인」까지 남긴다(Fable F3)
    if (after.backing && typeof a.args[0] === 'string') void store.call('restoreSeen', a.args[0]);
    return go('home');
  }
  if (a.call === 'restoreLatest' && store.state?.job) { catalog = null; screen = 'home'; return go('home'); }
  // 도는 되살리기 그만두기(요청 16) — false는 그만둘 것이 없다는 뜻이다. 그 사이 끝났는지, 마무리나 실패를 적는 중인지는
  // 상태를 다시 읽어 가린다(카본 A1 — 끝난 되살리기에 「곧 끝납니다」라 하지 않게)
  if (a.call === 'cancelRestore') {
    if (r.value?.stopping) { note('되살리기를 그만두는 중입니다. 곧 멈춥니다.', 6000); return void store.refresh(); }
    await store.refresh();
    const j = store.state?.job, still = !!j && (j.kind === 'restore' || j.kind === 'restore-selected');
    return note(still ? '되살리기가 끝나 가는 중이라 그만둘 수 없습니다. 곧 결과를 이 화면에 적습니다.' : '되살리기가 이미 끝났습니다. 결과는 이 화면에 적었습니다.', 6000);
  }
  if (a.then) go(a.then);
}

const GLOBAL = {
  home: { to: 'home' }, drawer: { drawer: true }, 'drawer-close': {}, restore: { to: 'restore' }, 'ai-work': { to: 'ai-work' },
  add: { call: 'addSources' }, drop: { call: 'removeSource' }, 'auto-on': { call: 'setAutomatic', arg: true }, 'auto-off': { call: 'setAutomatic', arg: false },
  code: { to: 'code' }, 'code-open': { to: 'code-open' }, vault: { to: 'vault' }, 'vault-restore-open': { to: 'vault' }, continuity: { to: 'continuity' }, lost: { to: 'lost' }, 'undo-1': { to: 'undo-1' }, 'move-apps': { to: 'move-apps' }, partial: { to: 'partial' }, 'partial-std': { to: 'partial-std' }, 'move-0': { to: 'move-0' }, 'mass-list': { to: 'mass-list' }, 'left-out': { to: 'left-out' },
  'move-count': { flow: 'moveCount' }, 'move-add': { flow: 'moveAdd' },
  'rest-net': { to: 'rest-net' }, 'ai-tools': { to: 'ai-tools' }, 'space-free': { to: 'space-free' }, 'range-edit': { to: 'range-edit' },
  external: { pending: '외장 드라이브 사본' }, tray: { pending: '트레이 아이콘' }, telemetry: { pending: '시범 측정 내용 보기' }, help: { pending: '도움 요청' },
};

stage.addEventListener('click', (e) => {
  const fileBtn = e.target.closest('[data-file]');
  if (fileBtn && room.contains(fileBtn)) return void select(fileBtn.getAttribute('aria-checked') === 'true' ? 'remove' : 'add', [fileBtn.dataset.file]);
  const pick = e.target.closest('[data-pick]');
  if (pick) { choosePick(pick.dataset.pick); return paint(); }
  const el = e.target.closest('[data-act]'); if (!el || el.getAttribute('aria-disabled') === 'true') return;
  const id = el.dataset.act;
  if (id === 'drawer-close') return dismissDrawer();
  if (room.contains(el) && vaultAct(id, el)) return;
  // 옛 PC 백업에서 꺼내기의 안쪽 층은 「뒤로」가 한 칸 위다(화면의 back 값과 맞춘다, 카본 A2)
  if (id === 'back' && screen === 'restore-old' && old?.folder) { if (old.sub) { old = { ...old, sub: oldUp(old.sub) }; return void oldLoad(); } return oldTop(); }
  if (id === 'back') return go(out?.back || 'home');
  if (id === 'more' && catalog) return void query(catalog.query, (catalog.offset || 0) + catalog.rows.length, true);
  if (id === 'clear') return void select('clear');
  if (id === 'reopen') return void openCatalog();
  if (id === 'limit-revoke') return void limitRevoke(el.dataset.device);
  // 솔리오 잇기 — 설정 서랍에서 여는 쉬는 Wi-Fi · AI 도구
  if (id === 'rest-add') return void restAdd(room.querySelector('#rest-in')?.value, true);
  if (id === 'rest-here') return void restAdd(ui.wifi, false);
  if (id === 'rest-drop') return void restDrop(el.dataset.name);
  if (id === 'ai-tool') return void aiToggle(el.dataset.tool);
  if (id === 'press-on') return void pressFree(true);
  if (id === 'press-off') return void pressFree(false);
  if (id === 'line-save') return void lineSave(el.dataset.drive);
  if (id === 'mask-add') return void maskAdd(room.querySelector('#mask-in')?.value);
  if (id === 'mask-drop') return void maskDrop(el.dataset.name);
  // 옛 PC 백업에서 꺼내기 — 고르기는 창 안에서, 한 층 읽기와 목록 열기는 엔진에
  if (id === 'old-start') return oldStart(el.dataset.folder);
  if (id === 'old-folder') { const f = oldFolders(mv?.result).find((x) => x.original === el.dataset.folder); if (!f || !old) return; old = { ...old, folder: f.original, label: f.label, sub: '' }; return void oldLoad(); }
  if (id === 'old-in') { const n = el.dataset.name; if (!n || !old?.folder) return; old = { ...old, sub: old.sub ? `${old.sub}/${n}` : n }; return void oldLoad(); }
  if (id === 'old-up') { if (!old) return; if (old.sub) { old = { ...old, sub: oldUp(old.sub) }; return void oldLoad(); } oldSeq++; old = { from: old.from, folder: null, label: null, sub: '' }; return paint(); }
  if (id === 'old-top') return oldTop();
  if (id === 'old-reload') { if (old?.folder) return void oldLoad(); if (fixture) return; mvTried.delete('result'); mv = { ...(mv || {}), result: undefined }; return paint(); }
  if (id === 'old-open') return oldOpen();
  if (id === 'old-all') { if (fixture) return note('예시 화면이라 실제로 보내지 않았습니다.'); return void select('all'); }
  if (id === 'old-back') {
    // 판이 바뀌어 목록을 못 열었으면 고르던 층도 낡았다 — 처음부터(카본 A5)
    if (catalog?.errorCode === 'INVALID_REQUEST') return oldTop();
    if (!old && catalog?.req) old = { from: catalog.req.from, folder: catalog.req.folder, label: catalog.req.label, sub: catalog.req.sub };
    go('restore-old'); if (old?.folder && old.level === undefined) void oldLoad(); return;
  }
  if (id === 'google-ack') { acct = { ...acct, googleAck: !acct.googleAck }; return paint(); }
  if (id === 'place-pick' || id === 'place-default') { ui = { ...ui, place: id === 'place-pick' ? 'pick' : 'default', confirmAll: false, massAsk: null }; return paint(); }
  // 한 번 더 묻던 것을 그만두면 그 물음을 연 단추로 포커스를 돌린다
  if (id === 'mass-no') {
    const ask = ui.massAsk; ui = { ...ui, massAsk: null }; paint();
    const back = ask === 'ok' ? '[data-act="mass-ok"], [data-act="mass-done"]' : ask?.folder ? `[data-act="mass-one"][data-path="${CSS.escape(ask.folder)}"]` : '[data-act="mass-restore"]';
    room.querySelector(back)?.focus({ preventScroll: true }); return;
  }
  // 분실 신고 뒤의 「연결된 앱」은 신고가 준 정리 페이지(removal), 되돌리기 화면의 「연결된 앱」은 연결된 앱 페이지(apps)다(Fable 셋째 F5)
  if (id === 'g-dev' || id === 'g-app' || id === 'g-apps') return void openGoogle(id === 'g-dev' ? 'devices' : id === 'g-app' ? 'removal' : 'apps');
  if (id === 'restore-all-no') { ui = { ...ui, confirmAll: false }; paint(); room.querySelector('[data-act="restore-all"]')?.focus({ preventScroll: true }); return; }
  if (id === 'devices-reload') { acct = { ...acct, devicesError: null }; paint(); return void loadDevices(); }
  // Google 로그인 기다림을 끊는다 — 창의 호출 줄을 잡지 않는 길이라 기다리는 호출과 겹쳐도 간다. 기다리던 호출은 CANCELED로 조용히 끝난다
  if (id === 'google-cancel') { if (!fixture) void store.aside('cancelGoogle'); return; }
  if (id === 'take') { acct = { ...acct, take: true }; return paint(); }
  if (id === 'take-back') { acct = { ...acct, take: false, googleAck: false }; return paint(); }
  if (id === 'lost-dev') {
    const d = (acct.devices || []).find((x) => x && x.id === el.dataset.device);
    if (!d) return;
    acct = { ...acct, lostTarget: { id: d.id, name: d.name || '' } };
    closeDrawer(); return go('lost');
  }
  if (id === 'replan') return void loadPlan();
  // 옮겨 오기 — 창 안에서만 바뀌는 고름(엔진에 보내지 않는다). 공간은 「공간 다시 세기」나 시작할 때 다시 센다(Fable F12)
  if (id === 'move-open') { mv = { ...(mv || {}), open: !mv?.open }; return paint(); }
  if (id === 'move-mode') {
    const folder = el.dataset.folder, m = el.dataset.mode; if (!folder || !m) return;
    mv = { ...(mv || {}), choices: { ...(mv?.choices || {}), [folder]: m === 'sameDrive' ? { mode: 'original', sameDrive: true } : { mode: m } }, dirty: true }; return paint();
  }
  if (id === 'move-from') { const from = el.dataset.from; if (!from || from === mv?.from) return; if (fixture) { mv = { ...mv, from }; return paint(); } return void loadMovePlan(from); }
  if (id === 'move-root') {
    // 넘기기 고름은 창 기억에만 둔다(카본 A3)
    const base = moveTakeList(state(), mv), k = pathKey(el.dataset.root), off = new Set(mv?.off || base.off);
    if (off.has(k)) off.delete(k); else off.add(k);
    mv = { ...(mv || {}), off: [...off], added: mv?.added || base.added }; return paint();
  }
  // 옮겨 온 자리 열기(E6 moveOpen — 결과가 적은 자리만 연다. 창의 호출 줄을 잡지 않는 읽기다)
  if (id === 'move-folder') {
    const path = el.dataset.path; if (!path || fixture) return;
    return void store.aside('moveOpen', { path }).then((r) => { if (!r.ok) note(r.code === 'BAD_INPUT' ? '옮겨 온 결과에 없는 자리라 열지 않았습니다.' : failureText(r.code)); });
  }
  if (id === 'move-reload') { if (fixture) return; mvForget(); return void loadMovePlan(); }
  if (id === 'move-quit') { mv = { ...(mv || {}), quit: true }; return go('move-4'); }
  // 프로그램과 설정(4b) — 고르기와 펼치기는 창 안에서만 바뀐다. 체크는 엔진에 적는다
  if (id === 'app-pick') {
    const app = el.dataset.app, row = [...appsRows(appsOf().list, appsOf().picks).table, ...appsRows(appsOf().list, appsOf().picks).others].find((p) => p.id === app);
    if (!row) return;
    setApps({ picks: { ...(appsOf().picks || {}), [app]: !row.on } }); return paint();
  }
  if (id === 'app-check') return void appsCheck(el.dataset.check);
  if (id === 'app-page') {
    const app = el.dataset.app, kind = el.dataset.kind; if (!app || !['site', 'license'].includes(kind) || fixture) return;
    return void store.aside('moveOpenProgramPage', { id: app, kind }).then((r) => { if (!r.ok) note('브라우저를 열지 못했습니다. 위에 적힌 주소를 골라 복사해 주세요.', 7000); });
  }
  if (id === 'app-checks-reload') { if (fixture) return; setApps({ checks: undefined }); paint(); return void loadChecks(); }
  if (id === 'app-others' || id === 'app-manual' || id === 'app-cmds') { const k = id.slice(4); setApps({ open: { ...(appsOf().open || {}), [k]: !appsOf().open?.[k] } }); return paint(); }
  if (id === 'undo-pick') {
    const at = Number(el.dataset.at); if (!Number.isFinite(at)) return;
    if (fixture) { undo = { ...undo, pickAt: at }; return paint(); }
    if (undo?.plans?.[at]) { undo = { ...undo, pickAt: at }; return paint(); }
    return void loadPlan(at);
  }
  if (id === 'reveal') {
    const cg = $('#cg'); if (!cg) return;
    const hidden = cg.classList.toggle('hide');
    cg.setAttribute('aria-hidden', String(hidden)); el.setAttribute('aria-expanded', String(!hidden));
    el.textContent = hidden ? '글자 보기' : '글자 가리기'; return;
  }
  const inDrawer = drawerPanel.contains(el);
  const a = (!inDrawer && out?.acts?.[id]) || GLOBAL[id];
  if (inDrawer && a?.to && !notYet(a.to)) closeDrawer();
  void run(a, el);
});
$('#orb-btn').addEventListener('click', () => { closeDrawer(); go('home'); });
room.addEventListener('compositionstart', () => { composing = true; });
room.addEventListener('compositionend', () => { composing = false; if (composeWait) { composeWait = false; paint(); } });
room.addEventListener('input', (e) => {
  // 쉬는 Wi-Fi · 가리는 낱말 칸 — 다시 그려도 적던 글이 남게 초안으로 둔다
  if (e.target.id === 'rest-in') { ui = { ...ui, restDraft: e.target.value }; return; }
  if (e.target.id === 'mask-in') { ui = { ...ui, maskDraft: e.target.value }; return; }
  if (CODE_INPUTS.includes(e.target.id)) { typedCodes[e.target.id] = e.target.value; return; }
  if (e.target.id !== 'find') return;
  const q = e.target.value.trim().slice(0, 200);
  clearTimeout(findTimer); findTimer = setTimeout(() => void query(q, 0, false), 250);
});

const behind = () => [$('header.top'), side, room, sbar];
function openDrawer(from) {
  opener = from || (document.activeElement !== document.body ? document.activeElement : null);
  // 못 읽었으면 「읽는 중」(undefined)으로 되돌리고 다시 읽는다. 읽는 중이면 앞의 읽기를 기다린다 — 다시 읽는 사이에 서랍을 닫았다 열어도
  // 읽기가 겹치지 않는다(Fable -c FA2 · -d FA1)
  if (!fixture && backingPC(state()) && mv?.stateFailed) { mv = { ...mv, state: undefined, stateFailed: false }; mvTried.delete('state'); }
  if (!fixture && backingPC(state()) && mv?.state === undefined) mvOnce('state', loadMoveState);
  lastDrawer = drawer(state(), { devices: acct.devices, devicesError: acct.devicesError, now: now(), moved: movedApps(state(), mv?.state, mv?.apps?.checks) });
  drawerPanel.innerHTML = lastDrawer; drawerWrap.hidden = false;
  if (!fixture && state()?.account?.connected) { acct = { ...acct, devicesError: null }; void loadDevices(); }
  for (const el of behind()) if (el) el.inert = true;
  drawerPanel.focus();
  rechrome();
}
function closeDrawer() {
  if (drawerWrap.hidden) return;
  drawerByTopic = false;
  drawerWrap.hidden = true; drawerPanel.innerHTML = ''; lastDrawer = '';
  for (const el of behind()) if (el) el.inert = false;
  rechrome();
  // 솔리오 안에서는 구 단추가 숨어 있어 방으로 돌아간다
  const back = opener && opener.isConnected ? opener : solioHost ? room : $('#orb-btn'); opener = null;
  back.focus();
}
/* 사람이 서랍을 닫았다(닫기 · 바깥 · Esc). 솔리오가 낱말로 연 서랍이면 원클릭 판으로 돌아간다. 화면 안의 단추로 연 서랍은 그 화면으로 돌아간다 */
function dismissDrawer() {
  const back = solioHost && drawerByTopic && !drawerWrap.hidden;
  closeDrawer();
  if (back) { try { if (typeof solioHost.close === 'function') void Promise.resolve(solioHost.close()).catch(() => {}); } catch { /* 자리가 이미 닫힘 */ } }
}
$('#drawer-dim').addEventListener('click', dismissDrawer);
const IS_MAC = /Mac/i.test(navigator.platform || '');
/** 글을 적는 칸인가 — 단추와 고르는 칸(checkbox · radio)은 아니다 */
const typingIn = (t) => Boolean(t?.closest?.('textarea, select, [contenteditable="true"], input:not([type="checkbox"]):not([type="radio"]):not([type="button"])'));
document.addEventListener('keydown', (e) => {
  // 찾기와 명령(Ctrl K) — 어디서나 열고 닫는다. 열려 있는 동안 Esc는 명령창만 닫는다
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K') && !e.isComposing && !solioHost && !(IS_MAC && e.ctrlKey && cmdk.hidden && typingIn(e.target))) { e.preventDefault(); if (cmdk.hidden) openCmdk(); else closeCmdk(); return; }
  if (!cmdk.hidden) { if (e.key === 'Escape') { e.preventDefault(); closeCmdk(); } return; }
  // 메뉴 칸 단축키(Ctrl 1~5) — 글을 적는 중이나 솔리오 안에서는 쓰지 않는다(적던 글과 자리를 잃는다)
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && /^[1-9]$/.test(e.key) && !e.isComposing && !solioHost && !typingIn(e.target)) {
    const x = navItems(state())[Number(e.key) - 1];
    if (x) { e.preventDefault(); navTo(x.k); }
    return;
  }
  const pk = e.target.closest?.('[data-pick]');
  if (pk && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pk.click(); return; }
  if (pk && /^Arrow(Up|Down|Left|Right)$/.test(e.key)) {
    e.preventDefault();
    // 「묶음:값」 꼴의 칸은 같은 묶음 안에서만 옮긴다(한 화면에 고르는 묶음이 여럿이다)
    const group = (v) => (String(v).includes(':') ? String(v).split(':')[0] : '');
    const all = $$('[data-pick]', room).filter((x) => group(x.dataset.pick) === group(pk.dataset.pick)), i = all.indexOf(pk), next = all[(i + (/Up|Left/.test(e.key) ? all.length - 1 : 1)) % all.length];
    choosePick(next.dataset.pick); paint(); room.querySelector(`[data-pick="${CSS.escape(next.dataset.pick)}"]`)?.focus(); return;
  }
  // 보관된 금고 목록(role=radio 단추) — 화살표로 판 사이를 옮기며 고른다
  const sn = e.target.closest?.('[data-act="vault-snap"]');
  if (sn && /^Arrow(Up|Down|Left|Right)$/.test(e.key)) {
    e.preventDefault();
    if (sn.getAttribute('aria-disabled') === 'true') return;
    const all = [...room.querySelectorAll('[data-act="vault-snap"]')], i = all.indexOf(sn), next = all[(i + (/Up|Left/.test(e.key) ? all.length - 1 : 1)) % all.length];
    if (!next) return;
    vt = { ...vt, snap: next.dataset.snap || null, result: null, resultError: null }; paint();
    room.querySelector(`[data-act="vault-snap"][data-snap="${CSS.escape(next.dataset.snap || '')}"]`)?.focus(); return;
  }
  // 복구 코드 칸에서 Enter는 그 화면의 주 단추(막혀 있으면 그대로)
  if (e.key === 'Enter' && !e.isComposing && CODE_INPUTS.includes(e.target.id)) {
    e.preventDefault();
    const main = room.querySelector('.pill.main[data-act]');
    if (main && main.getAttribute('aria-disabled') !== 'true') main.click();
    return;
  }
  // 두 칸에서 Enter는 「더하기」 — 한글을 조합하는 동안의 Enter는 버린다
  if (e.key === 'Enter' && !e.isComposing && (e.target.id === 'rest-in' || e.target.id === 'mask-in') && !e.target.readOnly) {
    e.preventDefault(); return void (e.target.id === 'rest-in' ? restAdd(e.target.value, true) : maskAdd(e.target.value));
  }
  if (e.key !== 'Escape') return;
  if (!drawerWrap.hidden) return dismissDrawer();
  if (screen !== 'home' && out?.kind === 'flow' && out.top.some((t) => t.id === 'home')) go('home');
});

// 열기 주소의 낱말(설계 4.2 「알림」 여덟 + 11-16 `move`) → 화면. 네이티브가 'backup:open' 알림으로 낱말을 넘기면 그 화면으로 간다.
// 누르기만으로 실행되는 화면은 열지 않는다 — 모두 보기 · 고르기 화면이고, 실행은 그 화면의 단추를 손님이 눌러야 한다.
// 「바뀜」 · 「상태」는 기본 화면이 엔진 상태로 갈래를 고르므로(한꺼번에 지워짐 · 점검 실패 등) 기본 화면이다.
// 「공간」은 공간 비우기 2판이 열린 PC(시험 표식)에서 그 화면으로, 아니면 기본 화면이다(SPACE_DESIGN.md 12.5).
// 솔리오는 두 낱말을 더 넘긴다(SOLIO_ONE_CLIENT.md 2.2): `settings`는 머리 줄의 「설정」을 대신해 지금 화면 위에 설정 서랍을 열고,
// `start`는 지금 상태에 맞는 첫 화면이다 — 보호 전이면 첫 시작 화면(기본 화면이 resolve로 고른다).
const TOPICS = { status: 'home', changes: 'home', restore: 'restore', signin: 'home', space: 'space', folders: 'drawer', devices: 'drawer', update: 'drawer', move: 'move', settings: 'settings', start: 'home' };
export function openTopic(topic) {
  const to = Object.hasOwn(TOPICS, topic) ? TOPICS[topic] : null; if (!to) return false;
  // 솔리오의 「설정」은 원클릭 판에서만 온다. 다시 쓰는 자리에 앞서 연 화면(되살리기 · 옮겨 오기)이 남아 있지 않게 기본 화면 위에 연다
  if (to === 'settings') { if (drawerWrap.hidden) { go('home'); openDrawer(); } drawerByTopic = !!solioHost; return true; }
  if (to === 'drawer') { closeDrawer(); go('home'); openDrawer(); drawerByTopic = !!solioHost; return true; }
  // 열린 서랍은 먼저 닫는다. 닫지 않으면 옮겨 오기 화면 위에 서랍이 남고 뒤 화면이 inert로 남는다(카본 B2)
  if (to === 'move') { closeDrawer(); const s = state(); if (moveOpen(s)) go(moveJob(s) ? 'move-2' : 'move-1'); else if (s?.configured) go('move-0'); else if (fixture) go('move-1'); else go('home'); return true; }
  if (to === 'space') { closeDrawer(); go(state()?.solio?.spaceFree?.open ? 'space-free' : 'home'); return true; }
  if (to === 'restore' && screen === 'restore' && catalogScope) go('home');
  closeDrawer(); go(to); return true;
}
try { window.__TAURI__?.event?.listen?.('backup:open', (e) => { const t = e && typeof e.payload === 'object' ? e.payload?.topic : e?.payload; if (typeof t === 'string') openTopic(t); }); } catch { /* 알림이 없는 판 */ }
// 솔리오 안에서는 알림 낱말과 두 낱말을 솔리오가 직접 받아 넘긴다(호스트를 거치지 않는다). 낱말 하나 또는 { topic }
if (solioHost && typeof solioHost.onOpen === 'function') {
  try { Promise.resolve(solioHost.onOpen((t) => { const w = t && typeof t === 'object' ? t.topic : t; if (typeof w === 'string') openTopic(w); })).catch(() => {}); } catch { /* 통로가 없는 판 */ }
}

// 화면 확인용 손잡이 — 시험 · 캡처 · tauri-driver가 예시 상태로 한 화면에 바로 선다. 엔진에 아무것도 보내지 않는다.
window.__wb = Object.freeze({
  screens: SCREENS, fake: FAKE,
  show(id, opt = {}) {
    if (opt.state) fixture = { state: opt.state, now: opt.now ?? Date.now() }; else if (opt.live) fixture = null;
    catalog = opt.catalog ?? null; ui = { pick: 'same', ...(opt.ui || {}) };
    acct = { signing: false, limit: null, repoExists: false, googleAck: false, devices: null, devicesError: null, devicesBusy: false, ...(opt.acct || {}) }; undo = opt.undo ?? null;
    mv = opt.mv ?? null; mvTried.clear(); old = opt.old ?? null; catalogScope = null;
    vt = { show: {}, ...(opt.vt || {}) }; for (const k of CODE_INPUTS) delete typedCodes[k];
    closeDrawer(); screen = SCREENS.includes(id) ? id : 'home'; shownId = null; paint();
    if (opt.drawer) openDrawer();
    stage.classList.toggle('still', !!opt.still);
    if (opt.still) { stage.classList.add('shown'); fillBars(room, false); }
    return { screen: stage.dataset.screen, tone: stage.dataset.tone };
  },
  text: () => visibleText(document.body.innerHTML),
  errors: () => errs.slice(0, 20),
  live() { fixture = null; shownId = null; paint(); },
  open: openTopic,
});

void store.start();
paint();
