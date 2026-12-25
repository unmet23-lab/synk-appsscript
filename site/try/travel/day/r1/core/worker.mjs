/* 뒤에서 셈하는 쪽. 부르는 이름과 하는 일의 표이고, 뒤에서 돌릴 수 없을 때는 brain.mjs가 이 표로 그 자리에서 셈한다 */
import { plan, nextAsk, versus, others, insert, late, shelter } from './engine.mjs';
import { hunch } from './hunch.mjs';
import { load } from './move.mjs';

const JOBS = { plan, next: nextAsk, versus, others, insert, late, shelter, hunch, load, sketch: t => plan(t, { fix: false }) };
export const work = (job, args) => JOBS[job](...args);

/* 일꾼으로 떴을 때만 말을 듣는다. 화면에서는 표만 가져다 쓴다 */
if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) {
  globalThis.onmessage = async ({ data: { id, job, args } }) => {
    try {
      globalThis.postMessage({ id, value: await work(job, args) });
    } catch (e) {
      globalThis.postMessage({ id, error: String(e?.stack || e) });
    }
  };
}
