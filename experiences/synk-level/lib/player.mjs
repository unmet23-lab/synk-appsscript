// 소리 하나씩 내기. 아이폰은 손으로 누른 요소만 소리를 내므로 요소 하나를 만들어 계속 쓴다.
// play의 답: 'ended' 끝까지 남, 'failed' 못 받았거나 못 냄, 'stopped' 다른 소리나 화면에 자리를 내줌
const WAIT = 12_000; // 이만큼 기다려도 첫 소리가 안 나거나, 나던 소리가 이만큼 한자리에 멈춰 있으면 못 받은 것으로 본다

export function createPlayer({ make = () => new Audio(), timer = globalThis } = {}) {
  let el = null, settle = null;
  const quiet = () => { try { el?.pause(); } catch { /* 이미 멈췄다 */ } };
  const stop = () => { quiet(); settle?.('stopped'); };
  return {
    stop,
    get busy() { return settle !== null; },
    /** onTime(0~1, 초): 어디까지 났는지. from과 to(초)를 주면 그 토막만 낸다 */
    play(url, onTime = () => {}, { from = 0, to = null } = {}) {
      stop();
      return new Promise((resolve) => {
        el ??= make();
        el.onplay = () => { if (!settle) quiet(); }; // 멈춘 소리를 이어폰이나 잠금 화면에서 다시 틀면 화면이 모르는 소리가 난다. 화면의 단추로만 튼다
        const audio = el;
        let clock = 0, spot = -1;
        // 연결이 느려져 도중에 멈춘 소리는 오류도 끝도 알려 오지 않는다. 여기서 놓치면 듣기 물음으로 갈 길도 글로 볼 길도 열리지 않는다. 다시 누르면 새로 받게 주소를 비운다
        const watch = () => { timer.clearTimeout(clock); clock = timer.setTimeout(() => { quiet(); if (audio.dataset) audio.dataset.url = ''; mine('failed'); }, WAIT); };
        const mine = (result) => {
          if (settle !== mine) return; // 이미 끝난 소리의 뒤늦은 소식
          settle = null;
          timer.clearTimeout(clock);
          audio.onended = audio.onerror = audio.ontimeupdate = audio.onpause = audio.onloadedmetadata = null;
          resolve(result);
        };
        settle = mine;
        audio.onended = () => { onTime(1, audio.duration); mine('ended'); };
        audio.onerror = () => mine('failed');
        audio.onpause = () => { if (audio.paused && !audio.ended) mine('stopped'); }; // 전화가 오거나 이어폰이 빠져 휴대폰이 멈췄다
        audio.ontimeupdate = () => {
          if (audio.currentTime !== spot) { spot = audio.currentTime; watch(); }
          if (!(audio.duration > 0)) return;
          const end = to ?? audio.duration, at = audio.currentTime;
          if (to !== null && at >= to) { quiet(); onTime(1, to); mine('ended'); return; }
          onTime(Math.max(0, Math.min(1, (at - from) / (end - from))), at);
        };
        watch();
        // 같은 소리의 다른 토막이면 다시 받지 않는다. 받다가 끊긴 소리는 처음부터 다시 받는다
        const again = audio.dataset?.url === url && audio.readyState >= 1 && !audio.error;
        if (again) audio.currentTime = from;
        else { if (from > 0) audio.onloadedmetadata = () => { audio.currentTime = from; }; audio.src = url; if (audio.dataset) audio.dataset.url = url; }
        audio.play()?.catch?.((error) => { if (error?.name !== 'AbortError') mine('failed'); });
      });
    },
  };
}
