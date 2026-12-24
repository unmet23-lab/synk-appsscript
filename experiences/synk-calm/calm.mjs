// SYNK Calm. 까만 바닥에 놓인 젤리 한 덩이가 곧 숨 하나다.
//   core/   숨, 소리, 세션, 저장, 문구               stage/  젤리 무대(모양, 셰이더, 용수철)
//   views/  첫 화면, 세션, 끝 화면                   sheets/ 소리, 기록, 근거 시트
//   ui/     고르는 줄, 메뉴, 손길, 기기, 뒤로 가기   qa/     시험(node qa/verify-calm.mjs)
import {
  PROTOCOLS, SESSION_STATUS, createCalmStorage, createSessionEngine, createSoundEngine, detectPlatformContext, getProtocol,
} from './core/index.mjs';
import { createStage } from './stage/stage.mjs';
import { homeMarkup, mountHome } from './views/home-view.mjs';
import { mountSession, sessionMarkup } from './views/session-view.mjs';
import { doneMarkup, mountDone } from './views/done-view.mjs';
import { mountSheets, sheetsMarkup } from './sheets/sheets.mjs';
import { createMenus } from './ui/menu.mjs';
import { createBack } from './ui/back.mjs';
import { createDevice } from './ui/handset.mjs';
import { attachTouch } from './ui/touch.mjs';
import { reduceMotion } from './ui/soft-motion.mjs';
import { minutesOf, onDot } from './ui/dom.mjs';

const AMBIENT_HIDE_MS = 3200;
const PREVIEW_KEY = 'synkCalm.previewSound';
const TOUCH_NOTES = { reset: 130.81, focus: 164.81, recover: 146.83, sleep: 98.0 };

function localStore() {
  try { return window.localStorage; } catch (_) { return null; }
}

export function mountCalm(root) {
  const store = localStore();
  // 잠금 화면이나 이어폰에서 멈추거나 전화가 오면 숨도 함께 멈추고, 소리가 다시 나면 함께 이어진다
  const sound = createSoundEngine({ onCut: (cut) => { if (cut) session.pause(); else session.resume(); } });
  const storage = createCalmStorage(store);
  const session = createSessionEngine({ soundEngine: sound, storage });
  const platform = detectPlatformContext(window);
  let previewOn = true;
  try { previewOn = store?.getItem(PREVIEW_KEY) !== '0'; } catch (_) { /* 저장소를 못 쓰는 환경 */ }
  let audioArmed = false; // 브라우저는 첫 손길 전에는 소리를 낼 수 없다
  let ambientTimer = 0;

  root.className = 'calm is-opening';
  root.dataset.view = 'home';
  root.classList.toggle('has-fine-pointer', window.matchMedia('(hover: hover) and (pointer: fine)').matches);
  root.innerHTML = `
    <canvas class="stage" aria-hidden="true"></canvas>
    ${homeMarkup({ platform, previewOn })}
    ${sessionMarkup()}
    ${doneMarkup()}
    ${sheetsMarkup()}`;

  const app = {
    root, session, sound, storage, platform, stage: null, view: 'home', focus: -1,
    protocol: () => (app.view === 'home' ? PROTOCOLS[Math.max(0, app.focus)] : session.getState().protocol),
    audible: () => (app.view === 'home' ? previewOn && audioArmed : session.getState().status === SESSION_STATUS.RUNNING),
    buzz: () => app.device.buzz(),
    art: (name) => new URL(`./assets/jelly/${name}.webp`, import.meta.url).href, // 블렌더에서 구운 그림
  };

  // ---------------------------------------------------------------- 무대
  const canvas = root.querySelector('.stage');
  app.home = mountHome(app);
  app.sessionView = mountSession(app);
  app.sheets = mountSheets(app);
  app.done = mountDone(app);
  app.device = createDevice(app);

  function onLayout(spot) {
    const s = root.style;
    s.setProperty('--u', `${spot.type.toFixed(2)}px`);
    const at = { edge: spot.edge, jelly: spot.from, crest: spot.crest, now: spot.nowX, floor: spot.floor, row: spot.row, ball: spot.hands.home * spot.ppu, hand: spot.hands.session * spot.ppu };
    for (const [name, v] of Object.entries(at)) s.setProperty(`--${name}`, `${onDot(v)}px`);
    root.dataset.wide = String(spot.wide);
    if (!app.stage) return;
    app.home.refresh();
    app.done.place();
  }
  app.stage = createStage(canvas, {
    art: app.art, reduceMotion, onLayout, onFrame: () => { app.home.follow(); app.done.follow(); },
  });

  // ---------------------------------------------------------------- 마지막 손길
  // 사파리는 손가락이나 마우스로 누른 단추에 초점을 두지 않아, 그 뒤 코드가 옮긴 초점까지 글쇠로 온 것(:focus-visible)으로 친다.
  // 마지막 손길을 직접 적어 두고, 글쇠로 다니는 손님에게만 초점을 굵은 글로 알린다
  window.addEventListener('pointerdown', () => root.classList.add('by-hand'), { capture: true, passive: true });
  window.addEventListener('keydown', () => root.classList.remove('by-hand'), { capture: true });
  const keyed = () => !root.classList.contains('by-hand') && Boolean(root.querySelector('.session :focus-visible'));

  // ---------------------------------------------------------------- 조작 숨기기(세션)
  const quiet = () => app.view === 'session' && session.getState().status === SESSION_STATUS.RUNNING && !app.sheets.open && !app.menus.open;
  app.wake = () => {
    root.classList.remove('is-ambient');
    clearTimeout(ambientTimer);
    if (quiet()) ambientTimer = setTimeout(() => { if (quiet() && !keyed()) root.classList.add('is-ambient'); }, AMBIENT_HIDE_MS);
  };
  app.hold = () => { root.classList.remove('is-ambient'); clearTimeout(ambientTimer); };

  app.menus = createMenus(app, {
    session: { btn: root.querySelector('#moreBtn'), menu: root.querySelector('#moreMenu'), onOpen: () => app.sessionView.refresh() },
    home: { btn: root.querySelector('#homeMoreBtn'), menu: root.querySelector('#homeMenu') },
  });
  attachTouch(app, canvas);
  window.addEventListener('pointermove', (e) => { if (app.view === 'session' && e.pointerType !== 'touch') app.wake(); }, { passive: true });

  // ---------------------------------------------------------------- 화면 바꾸기
  function setView(next, { immediate = false } = {}) {
    app.view = next;
    root.dataset.view = next;
    for (const [name, node] of [['home', app.home.node], ['session', app.sessionView.node], ['done', app.done.node]]) {
      node.toggleAttribute('inert', name !== next);
      node.setAttribute('aria-hidden', String(name !== next));
    }
    app.menus.hide();
    app.stage?.setView(next, { immediate });
    if (next === 'home') { app.hold(); app.home.refresh(); } else { sound.stopPreview(); app.wake(); }
    app.sheets.syncExpanded();
    app.device.sync(session.getState());
    app.back?.sync();
  }

  app.focusScene = (idx, { silent = false, immediate = false } = {}) => {
    const next = ((idx % PROTOCOLS.length) + PROTOCOLS.length) % PROTOCOLS.length;
    const changed = next !== app.focus;
    app.focus = next;
    root.dataset.protocol = PROTOCOLS[next].id;
    if (changed && app.view === 'home') session.selectMode(PROTOCOLS[next].id); // 첫 화면에서 연 사운드 공간이 보이는 장면의 소리를 고친다
    // 장면 넷은 하나만 고르는 묶음이다. 고른 칸 하나만 Tab에 서고, 방향키나 숫자로 고르면 초점도 그 칸으로 옮긴다
    const had = app.home.tiles.includes(document.activeElement);
    app.home.show(next, { immediate });
    if (had && document.activeElement !== app.home.tiles[next]) app.home.tiles[next].focus({ preventScroll: true });
    if ((changed || immediate) && app.view === 'home') { app.stage?.showScene(PROTOCOLS[next], { immediate }); if (immediate) app.home.placeDims(); }
    if (changed && !silent) {
      sound.playSoftTouch(TOUCH_NOTES[PROTOCOLS[next].id] || 130.81);
      if (app.audible() && app.view === 'home') sound.previewMode(PROTOCOLS[next]);
    }
  };

  app.enterSession = (protocolId, { autoStart = true, immediate = false } = {}) => {
    app.menus.hide();
    app.sheets.close({ restoreFocus: false });
    sound.stopPreview();
    app.sessionView.resetWords();
    app.focusScene(PROTOCOLS.findIndex((p) => p.id === protocolId), { silent: true, immediate });
    session.selectMode(protocolId);
    const { protocol } = session.getState();
    if (!immediate) sound.playTransitionSwell(protocol.audioPreset.chordHz[0] || 98);
    setView('session', { immediate });
    app.stage?.startSession(protocol, { immediate });
    if (autoStart) session.start();
    app.render();
    if (!immediate) requestAnimationFrame(() => app.sessionView.primary.focus({ preventScroll: true }));
  };
  app.startFocused = () => { if (app.view === 'home') app.enterSession(PROTOCOLS[app.focus].id); };

  app.goHome = () => {
    app.sheets.close({ restoreFocus: false });
    app.view = 'home'; // 떠나는 화면이 「시작 전」 모습으로 한 번 깜빡이지 않게 자리를 먼저 넘긴다
    lastStatus = null;
    session.reset();
    setView('home');
    app.stage?.showScene(PROTOCOLS[app.focus]);
    requestAnimationFrame(() => app.home.play.focus({ preventScroll: true }));
    if (previewOn && audioArmed) sound.previewMode(PROTOCOLS[app.focus]);
  };

  app.restart = () => {
    app.sessionView.resetWords();
    setView('session');
    app.stage?.startSession(session.getState().protocol);
    session.restart();
    app.render();
    requestAnimationFrame(() => app.sessionView.primary.focus({ preventScroll: true }));
  };

  /** 저장한 소리를 고르면 그 장면으로 가고, 첫 화면이었으면 바로 시작한다 */
  app.applyPreset = (preset) => {
    if (app.view !== 'session') {
      app.enterSession(preset.protocolId, { autoStart: false });
      session.applyPreset(preset, { autoStart: true });
    } else {
      const before = session.getState().protocol.id;
      session.applyPreset(preset, { autoStart: false });
      const { protocol } = session.getState();
      if (protocol.id !== before) { app.focusScene(PROTOCOLS.indexOf(protocol), { silent: true }); app.stage?.startSession(protocol); }
    }
    app.render();
  };

  function finish(state) {
    setView('done');
    app.done.show(state);
    requestAnimationFrame(() => { if (!app.sheets.open) app.done.slider.focus({ preventScroll: true }); }); // 시트를 보던 중이면 닫을 때 옮긴다
  }

  // ---------------------------------------------------------------- 세션 상태 → 화면
  let lastStatus = null;
  let lastProtocol = null;
  app.render = (state = session.getState()) => {
    if (state.status !== lastStatus) { lastStatus = state.status; if (app.view === 'session') app.wake(); }
    if (state.protocol.id !== lastProtocol) {
      // 집중을 마치고 3분 뇌 식히기로 넘어가면 젤리도 그 장면으로 바뀐다
      if (lastProtocol && app.view === 'session' && state.autoCooldownTransition) {
        app.focusScene(PROTOCOLS.indexOf(state.protocol), { silent: true });
        app.stage?.startSession(state.protocol);
      }
      lastProtocol = state.protocol.id;
    }
    app.sessionView.render(state);
    app.sheets.sync(state);
    app.device.sync(state);
    if (state.status === SESSION_STATUS.COMPLETED && app.view === 'session') finish(state);
  };
  session.subscribe((state) => { if (app.view !== 'home') app.render(state); });

  // ---------------------------------------------------------------- 소리 열기
  function armAudio(e) {
    if (audioArmed) return;
    audioArmed = true;
    // 소리 단추와 시작 단추는 누름이 끝난 뒤 제 일을 한다. 누르는 순간 미리 듣기를 먼저 틀면 끄려고 누른 손님에게 소리가 한 번 울린다
    if (e?.target?.closest?.('#previewToggle, #playBtn')) return;
    if (previewOn && app.view === 'home') sound.previewMode(PROTOCOLS[app.focus]);
  }
  window.addEventListener('pointerdown', armAudio, { capture: true, passive: true });
  window.addEventListener('keydown', armAudio, { capture: true });
  const previewToggle = root.querySelector('#previewToggle');
  previewToggle.addEventListener('click', () => {
    previewOn = !previewOn;
    previewToggle.setAttribute('aria-checked', String(previewOn));
    try { store?.setItem(PREVIEW_KEY, previewOn ? '1' : '0'); } catch (_) { /* 저장소를 못 쓰는 환경 */ }
    audioArmed = true;
    if (previewOn && app.view === 'home') sound.previewMode(PROTOCOLS[app.focus]); else sound.stopPreview();
  });
  // 전화나 다른 앱이 세운 미리 듣기, 소리를 모두 끄고 쉬던 숨의 소리 장치는 화면이 다시 보이거나 손님이 손을 떼면 다시 켠다.
  // 휴대폰은 누르는 순간이 아니라 떼는 순간에 소리를 허락하므로 첫 손길의 소리도 여기서 열린다(사파리는 밀었다 뗀 것은 치지 않아 톡 눌러야 열린다)
  const revive = () => { if (!document.hidden) sound.wake(); };
  for (const name of ['pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(name, revive, { capture: true, passive: true });
  window.addEventListener('pageshow', revive);
  // 화면이 꺼지거나 다른 앱에 가 있는 동안 첫 화면의 미리 듣기는 쉬고, 시작한 숨은 소리로 이어진다. 그림이 멈춰 숨을 세는 이가 없으니
  // 1초에 한 번 맞추고, 시간이 다 되면 그때 끝낸다
  let unseen = 0;
  document.addEventListener('visibilitychange', () => {
    clearInterval(unseen);
    unseen = document.hidden ? setInterval(() => session.tick(), 1000) : 0;
    if (document.hidden) sound.stopPreview(); else if (app.view === 'home' && app.audible()) sound.previewMode(PROTOCOLS[app.focus]);
    revive();
  });

  // ---------------------------------------------------------------- 키보드
  // 직접 호흡을 맞추는 동안 스페이스는 초점이 어디에 있든 들숨이다. 단추는 Enter로 누른다
  let inhaling = false;
  const breathes = () => { const s = session.getState(); return app.view === 'session' && s.touchBreathEnabled && s.status === SESSION_STATUS.RUNNING && !app.menus.open && !app.sheets.open; };
  const exhale = () => { if (!inhaling) return; inhaling = false; if (app.view === 'session') session.setTouchHolding(false); };
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.metaKey || e.ctrlKey || e.altKey || !breathes()) return;
    e.preventDefault(); e.stopPropagation();
    app.wake();
    if (!e.repeat) { inhaling = true; session.setTouchHolding(true); }
  }, { capture: true });
  window.addEventListener('keyup', (e) => { if (e.code === 'Space' && inhaling) { e.preventDefault(); e.stopPropagation(); exhale(); } }, { capture: true });
  window.addEventListener('blur', exhale);

  window.addEventListener('keydown', (e) => {
    if (app.view === 'session') app.wake();
    if (e.defaultPrevented) return;
    const active = document.activeElement;
    const typing = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA');
    if (e.key === 'Escape') { if (app.menus.open) app.menus.hide({ restoreFocus: true }); else if (app.sheets.open) app.sheets.close(); return; }
    if (typing || app.sheets.open || e.metaKey || e.ctrlKey || e.altKey) return;
    if ((e.key === 'f' || e.key === 'F') && app.view !== 'home') { e.preventDefault(); app.device.toggleFull(); return; }
    if (app.view === 'home') {
      if (app.menus.open) return;
      const onControl = active && active !== document.body && active.closest('button, a');
      const onTile = app.home.tiles.includes(active);
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || (onTile && (e.key === 'ArrowDown' || e.key === 'ArrowUp'))) {
        e.preventDefault();
        app.focusScene(app.focus + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1));
      } else if (/^[1-4]$/.test(e.key)) app.focusScene(Number(e.key) - 1);
      else if ((e.key === 'Enter' || e.code === 'Space') && !onControl) { e.preventDefault(); app.startFocused(); }
      return;
    }
    if (app.view === 'session' && e.code === 'Space' && !app.menus.open) {
      if (active && active !== document.body && active.closest('button, [role="slider"], a')) return;
      e.preventDefault();
      session.togglePause();
    }
  });

  // ---------------------------------------------------------------- 처음 화면(주소 쿼리 지원)
  const q = new URLSearchParams(window.location.search);
  const mode = getProtocol(q.get('mode'));
  const hour = new Date().getHours();
  const start = mode || getProtocol(hour >= 22 || hour < 5 ? 'sleep' : 'reset');
  app.focusScene(PROTOCOLS.indexOf(start), { silent: true, immediate: true });
  const wanted = q.get('view');
  if (wanted === 'session') {
    app.enterSession(start.id, { immediate: true });
    if (q.get('touch') === '1') { session.setTouchBreathEnabled(true); app.render(); }
  } else if (wanted === 'done') {
    setView('done', { immediate: true });
    app.done.showSample(start, minutesOf(start.defaultDurationSec));
  } else setView('home', { immediate: true });
  if (q.get('drawer')) app.sheets.show(q.get('drawer'));
  app.back = createBack(app);

  document.fonts?.ready?.then(() => { app.home.refresh(); app.sessionView.refresh(); app.done.place({ immediate: app.view === 'done' }); });
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('is-opening')));

  window.__synkCalmDebug = {
    getView: () => app.view, getOpenDrawer: () => app.sheets.open, isMenuOpen: () => Boolean(app.menus.open), getFocus: () => app.focus,
    getState: () => session.getState(), getTelemetry: () => sound.getTelemetry(), getAnalytics: () => session.getAnalytics(), getPresets: () => session.getPresets(),
    getLift: () => app.done.value, getFrameCount: () => app.stage?.frames ?? 0, session, soundEngine: sound, storage, stage: app.stage, app,
  };
  return { destroy() { clearTimeout(ambientTimer); clearInterval(unseen); app.device.letSleep(); app.sessionView.destroy(); app.stage?.destroy(); session.destroy(); sound.destroy(); } };
}
