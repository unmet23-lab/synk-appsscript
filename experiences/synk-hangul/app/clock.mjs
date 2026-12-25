// 놀이의 시계: 화면을 넘길 때마다 같은 시계로 흐른다. 멈추면 이야기도 함께 멈추고, 장면을 바꾸면 기다리던 일이 모두 사라진다.
export function createClock() {
  let t = 0, jobs = new Set();
  return {
    get t() { return t; },
    step(dt) { t += dt; for (const j of [...jobs]) if (j.test ? j.test() : t >= j.at) { jobs.delete(j); j.done(t); } },
    wait: (s) => new Promise((done) => { jobs.add({ at: t + s, done }); }),
    until: (test) => new Promise((done) => { jobs.add({ test, done }); }),
    /** 조건이 되거나 시간이 지나면. 답은 조건이 되었는가 */
    within: (s, test) => new Promise((done) => { const end = t + s; let ok = false; jobs.add({ test: () => (ok = test()) || t >= end, done: () => done(ok) }); }),
    clear() { jobs = new Set(); },
  };
}
