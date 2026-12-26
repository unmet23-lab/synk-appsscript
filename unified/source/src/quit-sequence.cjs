'use strict';
// 앱을 끝낼 때의 정리(솔리오 통합 합류 설계 5-2절 「끝낼 때」).
// before-quit은 창과 초안 보호가 종료를 받아들이기 전에 오므로 거기서는 아무것도 닫지 않는다. 창이 모두 닫힌 뒤에 오는 첫 will-quit에서
// 종료를 한 번 멈추고 정리를 한 번 돌린 다음 app.quit()를 다시 부른다. 정리 중에 온 종료 요청은 멈춰 두기만 한다.
// 상태는 셋이다: 정리 전(idle), 정리 중(cleaning), 정리 끝(done). 업데이트 설치 넘김이 실패하면 reset()으로 정리 전으로 돌린다.

function createQuitSequence({quit, steps, stepMs = 1000, totalMs = 3000, setTimer = setTimeout, clearTimer = clearTimeout, defer = setImmediate,
  log = (...args) => console.warn('[quit]', ...args)}) {
  let phase = 'idle', round = 0;
  const limit = (work, ms, name) => new Promise(resolve => {
    let timer = setTimer(() => { timer = null; log(name, '정리를 기다리는 시간이 지나 그대로 끝냅니다.'); resolve(); }, ms);
    const end = () => { if (timer !== null) { clearTimer(timer); timer = null; } resolve(); };
    Promise.resolve().then(work).then(end, error => { log(name, error?.code || error?.message || 'failed'); end(); });
  });
  /* 한 자리에서 끝나는 정리(run이 약속을 돌려주지 않음)는 기다리지 않고, 나머지는 함께 시작해 각자 상한까지 기다린다.
     stage가 낮은 것부터 차례로 돈다: 진행 중 작업 취소, 곁창 닫기, RAM 소거, 네이티브 코어.
     꼭 끝내야 하는 정리(누른 답장을 마저 보내기)는 ms로 자기 상한을 준다. 그 차례에 쓴 시간은 나머지 정리의 시간에서 빼지 않는다 */
  async function clean(list) {
    const stages = [...new Set(list.map(s => s.stage ?? 0))].sort((a, b) => a - b);
    let spent = 0;
    for (const stage of stages) {
      const rows = list.filter(s => (s.stage ?? 0) === stage), started = Date.now(), left = totalMs - spent;
      await Promise.all(rows.map(step => {
        let out;
        try { out = step.run(); } catch (error) { log(step.key, error?.code || error?.message || 'failed'); return null; }
        return out && typeof out.then === 'function' ? limit(() => out, step.ms ?? Math.max(1, Math.min(stepMs, left)), step.key) : null;
      }));
      if (!rows.some(s => s.ms)) spent += Date.now() - started;
    }
  }
  return {
    /* will-quit에서 부른다. 멈췄으면 true이고, 그때는 다른 종료 처리를 하지 않는다 */
    hold(event) {
      if (phase === 'done') return false;
      if (phase === 'cleaning') { event.preventDefault(); return true; }
      const list = steps().filter(Boolean);
      if (!list.length) { phase = 'done'; return false; }
      event.preventDefault();
      phase = 'cleaning';
      const mine = ++round;
      void clean(list).catch(error => log('clean', error?.message || 'failed')).finally(() => defer(() => {
        if (mine !== round) return;
        phase = 'done';
        quit();
      }));
      return true;
    },
    accepting: () => phase === 'idle',
    phase: () => phase,
    reset() { phase = 'idle'; round += 1; },
  };
}

module.exports = {createQuitSequence};
