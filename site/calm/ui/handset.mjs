// 기기와 잇는 일: 화면 꺼짐 막기, 미디어 키, 전체 화면, 짧은 진동
import { BRAND, SESSION_STATUS } from '../core/index.mjs';
import { ASSETS } from './dom.mjs';

const SAFARI = 'audioSession' in navigator;
const OLD_SAFARI = SAFARI && !('URLPattern' in window); // 26판 앞(iOS 18)

export function createDevice(app) {
  const { session } = app;
  let lock = null;
  let asking = false; // 답을 기다리는 동안 멈췄다 이어 가도 두 번 묻지 않는다
  let watched = false; // 손을 대지 않고 바라보는 방이 켜 두었다
  let refused = false; // 막힌 곳에서는 되풀이해 묻지 않는다. 다시 시작하거나 화면이 다시 보일 때 한 번 더 묻는다
  let mediaFor = null;
  let mediaCount = 0;
  let mediaNow = '';
  let mediaAt = 0;

  const running = () => app.view === 'session' && session.getState().status === SESSION_STATUS.RUNNING;
  const wanted = () => running() || watched;

  async function keepAwake() {
    if (lock || asking || refused || document.hidden || !('wakeLock' in navigator)) return;
    asking = true;
    try {
      const got = await navigator.wakeLock.request('screen');
      if (!wanted()) { got.release().catch(() => {}); return; }
      lock = got;
      got.addEventListener('release', () => { if (lock === got) lock = null; });
    } catch (_) { refused = true; } finally { asking = false; }
  }
  function letSleep() {
    refused = false;
    lock?.release().catch(() => {});
    lock = null;
  }

  /**
   * 잠금 화면과 미디어 키의 재생 칸. 제목과 그림, 막대와 남은 시간을 채운다(시간을 안 알려 주면 「-:--」로 비어 보인다).
   * 사파리는 웹 소리의 지난 시간을 버리고 길이만 보내서, 재생 칸이 화면을 잠그거나 멈추고 이을 때마다 0부터 다시 센다. 그래서 남은 시간을 길이로 알린다.
   * iOS 18은 멈추는 순간 앞서 알린 값을 보내고 마니 1초마다 새로 알려 둔다. 26부터는 바뀐 값을 5초마다 다시 보내므로 잠그고 멈추고 이을 때에만 알린다(1초마다 알리면 막대가 자꾸 처음으로 돌아간다)
   */
  function syncMedia(state, again = false) {
    if (!('mediaSession' in navigator)) return;
    const { protocol, status, durationSec = 0, elapsedSec = 0 } = state ?? {};
    const playback = app.view === 'home' || !protocol ? 'none' : status === SESSION_STATUS.RUNNING ? 'playing' : status === SESSION_STATUS.PAUSED ? 'paused' : 'none';
    const now = `${playback} ${protocol?.id} ${durationSec}`;
    // 재생 칸은 받은 시간을 스스로 이어 센다. 어긋났을 때에만(숨 쉬다 저장한 소리를 고르면 숨이 처음부터 다시 흐른다) 다시 맞춘다
    const at = playback === 'playing' && !OLD_SAFARI ? performance.now() / 1000 - elapsedSec : elapsedSec;
    if (!again && now === mediaNow && Math.abs(at - mediaAt) < 1) return;
    mediaNow = now;
    mediaAt = at;
    try {
      const ms = navigator.mediaSession;
      if (playback !== 'none' && mediaFor !== protocol.id && typeof window.MediaMetadata === 'function') {
        mediaFor = protocol.id;
        // 사파리는 그림 주소로 곡을 가른다. 주소가 같으면 새로 시작한 숨에 앞 숨의 제목과 시간이 그대로 남아서 숨마다 꼬리를 달리 붙인다(가상 아이폰 18.6에서 확인)
        mediaCount += 1;
        ms.metadata = new window.MediaMetadata({
          title: protocol.cardTitle, artist: BRAND.name,
          artwork: [192, 512].map((n) => ({ src: `${ASSETS}/icon-${n}.png#${mediaCount}`, sizes: `${n}x${n}`, type: 'image/png' })),
        });
      }
      ms.playbackState = playback;
      if (playback === 'none') { mediaFor = null; ms.setPositionState?.(); } else {
        const gone = Math.min(durationSec, Math.max(0, elapsedSec));
        ms.setPositionState?.({ duration: SAFARI ? durationSec - gone : durationSec, position: SAFARI ? 0 : gone, playbackRate: 1 });
      }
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
  document.addEventListener('visibilitychange', () => {
    refused = false;
    if (document.hidden) syncMedia(session.getState(), true); else if (wanted()) keepAwake();
  });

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
    sync(state) { if (wanted()) keepAwake(); else letSleep(); syncMedia(state); },
    /** 숨을 쉬지 않아도 화면을 켜 둔다 */
    stay(on) {
      if (on === watched) return;
      watched = on;
      if (wanted()) keepAwake(); else letSleep();
    },
    toggleFull, letSleep,
    buzz(ms = 8) { try { navigator.vibrate?.(ms); } catch (_) { /* 진동이 없는 기기 */ } },
  };
}
