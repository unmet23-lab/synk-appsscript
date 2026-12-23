// 기기와 잇는 일: 화면 꺼짐 막기, 미디어 키, 전체 화면, 짧은 진동
import { BRAND, SESSION_STATUS } from '../core/index.mjs';
import { ASSETS } from './dom.mjs';

export function createDevice(app) {
  const { session } = app;
  let lock = null;
  let asking = false; // 답을 기다리는 동안 멈췄다 이어 가도 두 번 묻지 않는다
  let refused = false; // 막힌 곳에서는 되풀이해 묻지 않는다. 다시 시작하거나 화면이 다시 보일 때 한 번 더 묻는다
  let mediaFor = null;
  let playbackNow = '';

  const running = () => app.view === 'session' && session.getState().status === SESSION_STATUS.RUNNING;

  async function keepAwake() {
    if (lock || asking || refused || document.hidden || !('wakeLock' in navigator)) return;
    asking = true;
    try {
      const got = await navigator.wakeLock.request('screen');
      if (!running()) { got.release().catch(() => {}); return; }
      lock = got;
      got.addEventListener('release', () => { if (lock === got) lock = null; });
    } catch (_) { refused = true; } finally { asking = false; }
  }
  function letSleep() {
    refused = false;
    lock?.release().catch(() => {});
    lock = null;
  }

  function syncMedia(state) {
    if (!('mediaSession' in navigator)) return;
    try {
      const ms = navigator.mediaSession;
      const playback = app.view === 'home' || !state?.protocol ? 'none' : state.status === SESSION_STATUS.RUNNING ? 'playing' : state.status === SESSION_STATUS.PAUSED ? 'paused' : 'none';
      if (playback === playbackNow && mediaFor === state?.protocol?.id) return;
      playbackNow = playback;
      if (app.view === 'home' || !state?.protocol) { ms.playbackState = 'none'; return; }
      if (mediaFor !== state.protocol.id && typeof window.MediaMetadata === 'function') {
        mediaFor = state.protocol.id;
        ms.metadata = new window.MediaMetadata({
          title: state.protocol.cardTitle, artist: BRAND.name,
          artwork: [192, 512].map((n) => ({ src: `${ASSETS}/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png' })),
        });
      }
      ms.playbackState = playback;
    } catch (_) { /* 미디어 키를 못 쓰는 환경 */ }
  }
  if ('mediaSession' in navigator) {
    const act = {
      play: () => { if (app.view === 'session' && session.getState().status === SESSION_STATUS.PAUSED) session.resume(); },
      pause: () => { if (running()) session.pause(); },
      stop: () => { if (app.view === 'session') session.stop(); },
    };
    for (const [name, fn] of Object.entries(act)) { try { navigator.mediaSession.setActionHandler(name, fn); } catch (_) { /* 지원하지 않는 동작 */ } }
  }
  document.addEventListener('visibilitychange', () => { refused = false; if (!document.hidden && running()) keepAwake(); });

  const canFull = Boolean(document.fullscreenEnabled && document.documentElement.requestFullscreen);
  app.root.classList.toggle('can-fullscreen', canFull);
  const fullBtn = app.root.querySelector('#fullscreenBtn');
  function toggleFull() {
    if (!canFull) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  }
  document.addEventListener('fullscreenchange', () => fullBtn.setAttribute('aria-checked', String(Boolean(document.fullscreenElement))));
  fullBtn.addEventListener('click', () => { toggleFull(); app.menus.hide({ restoreFocus: true }); });

  return {
    sync(state) { if (running()) keepAwake(); else letSleep(); syncMedia(state); },
    toggleFull, letSleep,
    buzz(ms = 8) { try { navigator.vibrate?.(ms); } catch (_) { /* 진동이 없는 기기 */ } },
  };
}
