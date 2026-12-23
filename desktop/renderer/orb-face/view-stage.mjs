// 화면 상태, 무대와 소리, 눈길, 구의 움직임(컨트롤러가 부른다).
// 조립: ../orb-face-view.mjs
import { HOME_R, createOrbStage, easeIO, easeOut, lerp, smooth, PLACE_LON } from '../orb-stage.mjs';
import { createOrbSound, followSoundPreference } from '../orb-sound.mjs';
import { createOrbSignature } from '../orb-signature.mjs';
import { EASE, SPACE_SIG_LABEL, NON_HOST_TAGS } from './view-markup.mjs';

export function installViewStage(core) {
  const { root, options, look, getReducedMotion, doc, win, $, stageEl, app } = core;

  core.disposed = false;
  // 구의 움직임 세대. 점 로고가 도는 동안 다른 움직임(로그아웃으로 묻는 화면에 돌아가기 따위)이 시작되면
  // arrive가 남은 자리 옮기기를 하지 않는다(검수 A8)
  core.motionGen = 0;
  core.scene = null;
  core.appliedFocusSeq = -1;
  let hostLocked = false;
  const savedHost = new Map();
  core.introWait = null;
  core.lastLayer = 'none';
  // 솔리오 안의 프로그램과 방문자 분석의 줄. 펼침은 화면만의 상태다(컨트롤러는 어느 프로그램이 열렸는지만 안다)
  core.lastProg = null;
  core.restoringVis = false;
  const moreKeys = new WeakMap();
  core.railSince = -1e9; core.progTimer = 0; let visTimer = 0; core.visLeave = 0; let subTimer = 0; core.subLeave = 0;
  /* 구 곁의 펼침(2단계 첫 조각 설계 1.3절). 다가가 머무는 판정은 화면이 하고, 열고 닫는 것은 컨트롤러에 알린다 */
  core.fanKey = ''; core.fanTimer = 0; core.fanLeave = 0; core.fanWasOpen = false; core.fanReturn = null; core.fanRefocus = null; core.fanRestoring = false;
  /* 방(2단계 둘째 조각). asideReturn은 방을 연 자리(닫을 때 초점을 돌려줄 곳)다. applied는 컨트롤러가 보낸 요청(열 줄, 접을 줄, 초점)을 한 번씩만 따르려고 적어 둔다.
     stale은 입력 중이거나 누르는 중이라 다시 짓기를 미룬 안쪽이다. 손을 떼거나 초점이 그 안쪽을 떠나면 마저 짓는다 */
  core.lastAside = null; core.asideReturn = null; core.pressing = false; core.liveSeq = 0; core.fldSeq = 0;
  // 칸에서 Enter로 누른 단추. 일이 끝났는데 칸이 남아 있으면(실패나 칸이 남는 저장) 초점을 그 칸으로 돌린다(PC 0.5.0 설계 2절)
  // 끝났는지는 그 일이 그린 마지막 판을 보고 정한다. 한 번에 끝나는 저장도 중간에 한 번 그리므로, 판단은 그리기 묶음이 지나간 뒤로 미룬다
  core.enterBack = null; core.enterTimer = 0;
  /* 방 안에서 옛 화면(마을 기록)을 열 때 누른 단추. 옛 화면을 닫으면 그리로 초점을 돌린다 */
  core.legacyReturn = null; core.lastModeSeen = null;
  const applied = { open: {}, close: {}, focus: {} };
  const stale = new Map();
  const ptrPx = { x: -1e4, y: -1e4, t: 0, v: 0 };
  // 계정 관리의 오른쪽 칸이 줄을 덮는 좁은 폭(orb-face.css의 640px 규칙과 같은 기준)
  const narrowPanel = () => { try { return win.matchMedia?.('(max-width: 640px)')?.matches === true; } catch { return false; } };
  const canHover = () => { try { return win.matchMedia?.('(hover: hover)')?.matches !== false; } catch { return true; } };
  const clock = () => { try { return win.performance?.now?.() ?? Date.now(); } catch { return Date.now(); } };
  // 키보드로 옮긴 초점인가. 창에 초점이 없으면 :focus-visible이 맞지 않으므로 마지막 입력이 자판이었는지도 본다
  let keyboardModality = false;
  const focusVisible = el => { if (keyboardModality) return true; try { return el.matches(':focus-visible'); } catch { return false; } };
  const onAnyKey = event => { if (event.key === 'Tab' || event.key?.startsWith?.('Arrow')) keyboardModality = true; };
  // 포인터를 누르면 Enter로 누른 단추의 되돌림 약속도 버린다(PC 0.5.0 설계 2.2, 검토 D10)
  const onAnyPointer = () => { keyboardModality = false; core.enterBack = null; };
  // 그 단추에서 초점이 떠나면(되돌리는 중이 아닐 때) 약속을 버린다. 그리기 없이 끝난 일 뒤에 1분 장면이 초점을 끌어오지 않는다
  const onEnterLeave = event => { if (core.enterBack && !core.restoringVis && event.target?.dataset?.roomAct === core.enterBack.act && (event.target.dataset.roomArg ?? '') === core.enterBack.arg) core.enterBack = null; };

  const reduced = () => {
    try { if (getReducedMotion() === true) return true; } catch { /* 무시 */ }
    if (doc?.documentElement?.dataset?.motion === 'reduced') return true;
    try { return win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true; } catch { return false; }
  };
  /* 손이 움직일 때마다 무대 · 구 단추 · 이름 단추 · 오브제 줄 · 펼침의 자리를 다시 재면 한 번 움직일 때 레이아웃을 네댓 번 강제로 계산한다.
     잰 값을 잠깐(RECT_TTL) 들고 있다가 크기가 바뀌거나(ResizeObserver · 창 크기) 장면 · 오브제 줄 · 펼침이 바뀌면 버린다.
     ResizeObserver가 없는 곳(시험의 가짜 창)이나 폭이 0인 값(숨은 단추)은 들고 있지 않고 그때그때 잰다 */
  const RECT_TTL = 300;
  const rectCache = new Map();
  core.sizeGen = 0;
  function invalidateRectCache() { rectCache.clear(); }
  function rectOf(key, el) {
    const t = clock(), hit = rectCache.get(key);
    if (hit && hit.el === el && t - hit.t < RECT_TTL) return hit.r;
    const r = el.getBoundingClientRect();
    if (typeof win.ResizeObserver === 'function' && r && r.width > 0) rectCache.set(key, { el, r, t }); else rectCache.delete(key);
    return r;
  }
  const homePoint = () => {
    const b = app.orbBtn.getBoundingClientRect(), s = stageEl.getBoundingClientRect();
    return { x: b.left - s.left + b.width / 2, y: b.top - s.top + b.height / 2 };
  };
  let noWebGL = false, noCanvas = false;
  /* 시작 창에서 넘어올 때: 드러남이 시작 창과 같은 자세에서 이어지는 첫 장을 그리면 본체에 알린다. 본체는 그때 앱 창을 보이고 시작 창을 없앤다(1-가 구현 설계 2절) */
  let introPainted = false, firstFrameSent = false;
  const onRender = () => { if (!introPainted || firstFrameSent) return; firstFrameSent = true; try { void Promise.resolve(options.onFirstFrame?.()).catch(() => {}); } catch { /* 무시 */ } };
  /* 오프닝 셔터가 남기는 것들(2026-12-15). 셔터를 여는 동안의 data-shutter, 안전 타이머, 착지 뒤 눈길 · 미소 타이머, 오프닝 소리.
     다른 움직임(intro · move · dive · settle)이 시작되거나, 창이 숨거나, 얼굴을 거둘 때 clearArriveFx가 한꺼번에 거둔다 */
  let arriveTimers = [], gazeTimers = []; core.arriveGaze = false; let gazeSmile = false, arriveSound = false;
  const arriveLater = (ms, fn, list = arriveTimers) => { const t = setTimeout(() => { const i = list.indexOf(t); if (i >= 0) list.splice(i, 1); fn(); }, ms); list.push(t); return t; };
  /* 눈길 유도만 거둔다. 사용자가 손을 움직이면 바로 부른다. 미소가 남아 있었으면 미소만 따로 남긴다 */
  function cancelGaze() {
    for (const t of gazeTimers) clearTimeout(t);
    gazeTimers = [];
    const smileLeft = core.arriveGaze && gazeSmile, gen = core.motionGen;
    core.arriveGaze = false; gazeSmile = false;
    if (smileLeft) arriveLater(240, () => { if (!core.disposed && gen === core.motionGen) void core.stage.setMood?.('smile', 900); });
  }
  function clearArriveFx() {
    for (const t of arriveTimers) clearTimeout(t);
    for (const t of gazeTimers) clearTimeout(t);
    arriveTimers = []; gazeTimers = []; core.arriveGaze = false; gazeSmile = false;
    if (arriveSound) { arriveSound = false; try { core.sound.hush?.(); } catch { /* 무시 */ } }
    if (stageEl.dataset.shutter !== undefined) delete stageEl.dataset.shutter;
  }
  /* 오늘에서 지금 누를 노란 단추. 한 화면에 하나다 */
  const LIST_GO = '.room-list .btn.go, .room-list .f-go.go';
  /* 셔터가 머리줄을 지나 구가 드러날 즈음, 두 눈이 화면의 주 행동 단추를 0.45초 바라보고 한 번 깜빡인 뒤 정면으로 돌아온다 */
  function gazeAtMain(smile, live) {
    core.arriveGaze = true; gazeSmile = !!smile;
    arriveLater(320, () => {
      if (!live() || !core.arriveGaze) return;
      const pick = sel => { const b = root.querySelector?.(sel), r = b?.getBoundingClientRect?.(); return r && r.width > 0 ? r : null; };
      const r = pick(LIST_GO) || pick('.todo-main'), s = stageEl.getBoundingClientRect();
      if (!r || !s.width || !s.height) { cancelGaze(); return; }
      core.stage.setPointer((r.left + r.width / 2 - s.left) / s.width, (r.top + r.height / 2 - s.top) / s.height);
      arriveLater(450, () => {
        if (!live() || !core.arriveGaze) return;
        void core.stage.eyesWake?.();
        const h = homePoint(), b = stageEl.getBoundingClientRect();
        if (b.width && b.height) core.stage.setPointer(h.x / b.width, h.y / b.height);
        const wantSmile = gazeSmile;
        core.arriveGaze = false; gazeSmile = false;
        // 깜빡임(감고 뜨기 약 0.62초)이 끝난 뒤에 웃는다. 깜빡이는 중에 표정을 바꾸면 깜빡임이 끊긴다
        if (wantSmile) arriveLater(640, () => { if (live()) void core.stage.setMood?.('smile', 900); });
      }, gazeTimers);
    }, gazeTimers);
  }
  /* 「지금 점검하기」가 실제로 끝난 한 번(오늘 화면의 onSweepDone, 2026-12-15). 맑은 완료 소리를 내고(소리 설정 · 창 초점 가드는 sound가 지킨다),
     움직임을 줄이지 않았으면 한 번 깜빡인 뒤 챙길 것이 있으면 1순위 노란 단추를 0.45초 바라보고 정면으로 돌아와 웃는다. 챙길 것이 없으면 바로 웃는다.
     타이머는 착지 눈길과 같은 gazeTimers · arriveTimers에 둬서 손을 움직이거나(cancelGaze) 방을 옮기거나(cancelSweepGaze) move · dive · settle · 거둘 때(clearArriveFx) 바로 거둔다 */
  function cancelSweepGaze() {
    for (const t of gazeTimers) clearTimeout(t);
    gazeTimers = []; core.arriveGaze = false; gazeSmile = false;
  }
  function handleTodaySweepDone(warnCount) {
    if (core.disposed || core.scene?.layer !== 'app' || core.scene?.mode !== 'app' || core.lastAside || core.fanShown()) return;
    try { core.sound.done?.(); } catch { /* 소리는 없어도 된다 */ }
    if (reduced()) return;
    cancelSweepGaze();
    const gen = core.motionGen, live = () => !core.disposed && gen === core.motionGen && core.scene?.layer === 'app' && !core.lastAside && !core.fanShown();
    void core.stage.eyesWake?.();
    // 챙길 것이 없으면 깜빡임이 끝나자마자 웃는다(깜빡이는 중에 표정을 바꾸면 깜빡임이 끊긴다)
    if (!(warnCount > 0)) { arriveLater(640, () => { if (live()) void core.stage.setMood?.('smile', 1100); }, gazeTimers); return; }
    core.arriveGaze = true; gazeSmile = true;
    // 깜빡임(약 0.62초)이 끝난 뒤에 눈길을 옮긴다
    arriveLater(640, () => {
      if (!live() || !core.arriveGaze) return;
      const b = root.querySelector?.(LIST_GO), r = b?.getBoundingClientRect?.(), s = stageEl.getBoundingClientRect();
      if (!r || !(r.width > 0) || !s.width || !s.height || r.bottom < s.top || r.top > s.bottom) { core.arriveGaze = false; gazeSmile = false; void core.stage.setMood?.('smile', 900); return; }
      core.stage.setPointer((r.left + r.width / 2 - s.left) / s.width, (r.top + r.height / 2 - s.top) / s.height);
      arriveLater(450, () => {
        if (!live() || !core.arriveGaze) return;
        const h = homePoint(), w = stageEl.getBoundingClientRect();
        if (w.width && w.height) core.stage.setPointer(h.x / w.width, h.y / w.height);
        core.arriveGaze = false; gazeSmile = false;
        void core.stage.setMood?.('smile', 900);
      }, gazeTimers);
    }, gazeTimers);
  }

  /* ── 옛 런처 가리기(지금 얼굴의 lockHostElements와 같다) ── */
  function hostElements() {
    if (Array.isArray(options.hostElements) && options.hostElements.length > 0) return options.hostElements.filter(el => el && el !== root && el.nodeType === 1);
    const parent = root.parentElement;
    if (!parent) return [];
    return [...parent.children].filter(el => el && el !== root && el.nodeType === 1 && !NON_HOST_TAGS.has(el.tagName) && el.tagName !== 'DIALOG' && el.id !== 'toast');
  }
  function setHostLocked(locked) {
    if (locked === hostLocked) return;
    if (locked) {
      for (const el of hostElements()) {
        if (!savedHost.has(el)) savedHost.set(el, { inert: Boolean(el.inert), inertAttr: el.hasAttribute?.('inert') === true, ariaHidden: el.getAttribute?.('aria-hidden') ?? null });
        el.inert = true; el.setAttribute?.('inert', ''); el.setAttribute?.('aria-hidden', 'true');
      }
    } else {
      for (const [el, prev] of savedHost.entries()) {
        el.inert = prev.inert;
        if (prev.inertAttr || prev.inert) el.setAttribute?.('inert', ''); else el.removeAttribute?.('inert');
        if (prev.ariaHidden === null) el.removeAttribute?.('aria-hidden'); else el.setAttribute?.('aria-hidden', prev.ariaHidden);
      }
      savedHost.clear();
    }
    hostLocked = locked;
  }

  /* ── 움직임(컨트롤러가 부른다) ── */
  function wait(ms) {
    return new Promise(resolve => {
      const t = setTimeout(() => { core.introWait = null; resolve(); }, ms);
      core.introWait = () => { clearTimeout(t); core.introWait = null; resolve(); };
    });
  }
  let introHurried = false;
  /* startedAt(본체가 정한 드러남 시작 시각, 밀리초)을 받으면 그만큼 지난 자리에서 이어 그린다. 시작 창이 먼저 그리던 드러남을 앱 창이 끊김 없이 잇는다 */
  async function intro(kind, { delay = 520, ms = 2400, asleepAt = null, wakeAt = null, startedAt = null } = {}) {
    const gen = ++core.motionGen;
    introHurried = false;
    core.sig.stop();
    clearArriveFx();
    core.stage.setSpin(0);
    core.stage.snap('void');
    core.stage.eyesOff?.();
    const elapsed = Number.isFinite(startedAt) ? Math.max(0, Date.now() - startedAt) : 0;
    /* 눈: 빛이 자리를 잡을 즈음 잠든 눈이 떠오르고 곧 눈을 뜬다. 시작 창에서 이미 뜬 눈이면 뜬 채로 잇는다 */
    if (Number.isFinite(asleepAt) && Number.isFinite(wakeAt)) {
      // 시작 창에서 이미 보이던 눈은 앱 창의 첫 장에서도 그대로 보인다. 떠오르는 중에 넘어오면 0에서 다시 떠오르며 깜빡인 듯 보였다(0.4.96 검수 B3)
      const at = (when, fn) => { const left = when - elapsed; if (left <= 0) fn(true); else setTimeout(() => { if (!core.disposed && gen === core.motionGen) fn(false); }, reduced() ? Math.min(left, 120) : left); };
      if (elapsed >= wakeAt) core.stage.eyesCalm?.({ instant: true });
      else { at(asleepAt, instant => core.stage.eyesAsleep?.({ instant })); at(wakeAt, () => { void core.stage.eyesWake?.(); }); }
    }
    if (elapsed >= delay + ms) { core.stage.snap('rest'); introPainted = true; core.stage.draw?.(); return; }
    if (elapsed < delay) await wait(reduced() ? Math.min(delay - elapsed, 120) : delay - elapsed);
    // 기다리는 동안 다른 움직임이 시작됐으면 덮지 않는다. 기다리는 동안 서둘렀으면 드러나는 움직임도 짧게 한다(0.4.95 원천 후보 검수)
    if (core.disposed || gen !== core.motionGen) return;
    const moving = core.stage.tween('rest', introHurried ? Math.min(ms, 320) : ms, easeOut, (t, a, b) => lerp(a, b, smooth(0, 0.62, t)), { elapsed: Math.max(0, elapsed - delay) });
    introPainted = true;
    await moving;
  }
  function hurryIntro() {
    introHurried = true;
    if (core.introWait) core.introWait();
    core.stage.hurry('rest');
  }
  async function move(pose, { ms = 760, ease = 'io', face = null } = {}) {
    if (core.disposed) return;
    core.motionGen++;
    core.sig.stop();
    clearArriveFx();
    const from = core.stage.pose;
    if (pose === 'sw') {
      if (from !== 'sw') core.sound.map(false);
      const to = face || core.scene?.space || 'solio';
      core.stage.setFace(null);
      core.stage.setSpace(core.scene?.mode === 'portal' ? to : (core.scene?.space || 'solio'));
      core.stage.setSpin(-PLACE_LON[to]);
      if (core.scene?.mode === 'portal') core.stage.setFace(to);
    } else if (pose === 'fan') {
      // 구가 제자리에서 자라며 눈의 점이 흩어져 별이 된다(시안 openFan)
      core.stage.setFace(null);
      core.stage.setSpin(-PLACE_LON[core.scene?.space || 'solio']);
      if (from !== 'fan') core.sound.map(true);
    } else {
      core.stage.setFace(null);
      if (pose === 'home' && (from === 'fan' || from === 'sw')) core.sound.unmap();
    }
    await core.stage.tween(pose, ms, EASE[ease] || easeIO);
  }
  async function dive(space, ms = 1250) {
    if (core.disposed) return;
    const gen = ++core.motionGen;
    core.sig.stop();
    clearArriveFx();
    core.stage.setFace(null);
    core.stage.setAutoFace(false);
    core.stage.setDive(space);
    core.stage.setHot(space);
    if (core.stage.state().mark < 0.05) core.stage.setSpin(-PLACE_LON[space]);
    await core.stage.tween('inside', ms, easeIO, (t, a) => a * (1 - smooth(0.7, 0.97, t)));
    if (core.disposed || gen !== core.motionGen) return;
    core.stage.setSpace(space);
  }
  /* 오프닝 셔터(2026-12-15 J 아키텍처 셔터 + I 공간 포털). 칠흑 바탕에 수평선 · 락업 · 공간 이름이 드러난 뒤,
     셔터가 화면을 덮은 채로 구를 왼쪽 위 제자리에 세워 두고 위아래 셔터를 연다. 앱 층은 .965에서 1로 살짝 다가오며 착지한다.
     점 로고를 끈 판이나 창이 숨은 때는 예전처럼 작은 구가 크게 떴다가 제자리로 줄어든다 */
  async function arrive(space, sigKind, { smile = false } = {}) {
    if (core.disposed) return;
    clearArriveFx();
    // 연달아 불려도 앞 arrive가 뒤늦게 fade를 부르지 않도록 세대를 올리고 앞 셔터를 바로 거둔다(카본 A1)
    const gen = ++core.motionGen;
    core.sig.stop();
    const live = () => !core.disposed && gen === core.motionGen;
    const shutter = !!sigKind && !doc?.hidden;
    if (shutter) {
      if (sigKind === 'full' && !reduced()) { arriveSound = true; core.sound.openingAir(0.44); }
      await core.sig.play(sigKind, { spaceLabel: SPACE_SIG_LABEL[space] || 'SOLIO', onTick: () => { if (live() && !reduced()) { arriveSound = true; core.sound.openingTick(sigKind); } } });
    }
    if (!live()) return;
    // 기다리는 사이에 창이 숨어 셔터가 거둬졌으면(sig.stop) 셔터 없는 길로 간다
    const covered = shutter && !doc?.hidden && core.sig.active;
    core.stage.setHot(null);
    core.stage.snap('home');
    if (covered) {
      core.stage.setLit(1);
      core.stage.setRadius(HOME_R);
      core.stage.eyesCalm?.({ instant: true });
      const still = reduced();
      if (!still) stageEl.dataset.shutter = 'open';
      // 라이트인지는 셔터가 열리는 순간에 다시 본다
      const isLight = () => stageEl.hasAttribute('data-lobby') && stageEl.dataset.lobbyTheme !== 'dark';
      core.sig.fade({
        light: isLight,
        onOpen: () => { if (live() && !reduced() && sigKind === 'full') { arriveSound = true; core.sound.openingLand(); } },
        onDone: () => { if (!live()) return; if (stageEl.dataset.shutter !== undefined) delete stageEl.dataset.shutter; core.stage.refreshHome?.(); },
      });
      // 셔터가 끝을 알리지 못하는 어떤 경우에도 data-shutter가 남지 않고, 구는 .here-orb 한가운데를 다시 잰다
      arriveLater(700, () => { if (core.disposed) return; if (stageEl.dataset.shutter !== undefined) delete stageEl.dataset.shutter; core.stage.refreshHome?.(); });
      if (sigKind === 'full' && !still && space === 'solio') gazeAtMain(smile, live);
      else if (smile) arriveLater(still ? 160 : 560, () => { if (live()) void core.stage.setMood?.('smile', 1100); });
      return;
    }
    core.stage.setLit(0);
    core.stage.setRadius(5);
    core.stage.eyesCalm?.();
    core.sig.fade();
    // 처음 들어온 때는 작은 구가 자리를 잡은 뒤 잠깐 웃는다(시안 enter). 점 로고를 끈 판에서도 같다
    void Promise.resolve(core.stage.tween('home', 700, easeOut)).then(() => { if (smile && live()) void core.stage.setMood?.('smile', 1100); });
  }

  // 다른 조각이 부르는 이름
  Object.assign(core, {
    moreKeys, visTimer, subTimer, applied, stale, ptrPx, narrowPanel, canHover, clock, focusVisible, onAnyKey, onAnyPointer, onEnterLeave,
    reduced, rectCache, invalidateRectCache, rectOf, homePoint, cancelGaze, clearArriveFx, LIST_GO, cancelSweepGaze, handleTodaySweepDone,
    setHostLocked, arrive, intro, hurryIntro, move, dive,
  });

  // 다리를 잇고 하위 화면이나 조종기를 세우는 문장. 모든 조각의 이름이 실린 뒤 원래 차례로 돈다
  return function init() {
    try { noWebGL = globalThis.__synkOrbNoWebGL === true || win.__synkOrbNoWebGL === true; } catch { noWebGL = false; }
    try { noCanvas = globalThis.__synkOrbNoCanvas === true || win.__synkOrbNoCanvas === true; } catch { noCanvas = false; }
    core.stage = createOrbStage($('.orb-canvas'), { getReducedMotion: reduced, getHome: homePoint, places: look.places !== false, eyes: look.eyes !== false, noWebGL, noCanvas, onRender, onEyes: m => { stageEl.dataset.eyes = m; } });
    /* 지도의 효과음(2026-11-20 유호님). look.sound가 false이거나 설정 방 「화면」 줄에서 끄면 내지 않는다 */
    core.soundPref = followSoundPreference(options.rooms?.desktop);
    core.sound = createOrbSound({ win, enabled: () => look.sound !== false && core.soundPref.on() && doc?.hasFocus?.() !== false });   // 앱 창이 뒤에 있을 때는 내지 않는다(Fable 최종 검수 F3)
    core.sig = createOrbSignature($('.orb-sig'), { getReducedMotion: reduced, getWidth: () => stageEl.getBoundingClientRect().width || win.innerWidth || 1440, getHeight: () => stageEl.getBoundingClientRect().height || win.innerHeight || 900 });
  };
}
