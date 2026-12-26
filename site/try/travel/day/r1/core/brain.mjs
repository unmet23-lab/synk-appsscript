/* 셈을 시키는 자리. 하루를 짜는 셈은 수십 밀리초가 걸려 화면의 움직임이 끊기므로 뒤에서 돌리고, 뒤에서 돌릴 수 없으면 그 자리에서 셈한다 */
import { work } from './worker.mjs';

/* 첫 답을 기다리는 시간과, 한 번 답한 뒤에 다음 답을 기다리는 시간. 넘기면 일꾼을 내보내고 그 자리에서 셈한다 */
const FIRST = 4000, LATER = 10000;
const hire = () => new Worker(new URL('./worker.mjs', import.meta.url), { type: 'module' });
/* 그 자리에서 셈할 때도 화면이 한 번 그려진 뒤에 한다 */
const here = async (job, args) => {
  await new Promise(done => { setTimeout(done); });
  return work(job, args);
};

export class Brain {
  #hand = null;
  #wait = new Map();
  #count = 0;
  #met = false;
  #clock = 0;
  #turn = 0;
  #draft = null;

  constructor(make = hire) {
    try {
      this.#hand = make();
      this.#hand.onmessage = e => this.#hear(e.data);
      this.#hand.onerror = e => {
        e.preventDefault?.();
        this.#quit();
      };
      this.#hand.onmessageerror = () => this.#quit();
    } catch {
      this.#hand = null;
    }
  }

  plan(t, opts) { return this.#ask('plan', [t, opts]); }
  next(t, asked, day) { return this.#ask('next', [t, asked, day]); }
  versus(t, stops) { return this.#ask('versus', [t, stops]); }
  others(stops, i, t, n) { return this.#ask('others', [stops, i, t, n]); }
  insert(stops, id, t, at) { return this.#ask('insert', [stops, id, t, at]); }
  late(stops, t, when) { return this.#ask('late', [stops, t, when]); }
  shelter(stops, t) { return this.#ask('shelter', [stops, t]); }
  hunch(t, edits, stops) { return this.#ask('hunch', [t, edits, stops]); }

  /* 길 자료를 화면 쪽과 일꾼 쪽이 저마다 부른다. 둘 다 불렀으면 참 */
  async load(base) {
    const done = await Promise.all([work('load', [base]), this.#ask('load', [base])]);
    return done.every(Boolean);
  }

  /* 고르는 동안 길을 미리 놓아 본다. 넣을 방법은 찾지 않아 가볍고, 가장 나중 것만 답한다. 앞의 것은 셈하지 않고 null로 넘긴다 */
  async sketch(t) {
    const turn = this.#turn += 1;
    await this.#draft;
    if (turn !== this.#turn) return null;
    const job = this.#ask('sketch', [t]);
    this.#draft = job.catch(() => null);
    const day = await job;
    return turn === this.#turn ? day : null;
  }

  #ask(job, args) {
    if (!this.#hand) return here(job, args);
    return new Promise((done, fail) => {
      const id = this.#count += 1;
      this.#wait.set(id, { job, args, done, fail });
      try {
        this.#hand.postMessage({ id, job, args });
        this.#watch();
      } catch {
        /* 넘길 수 없는 것이 섞였으면 이 일만 그 자리에서 한다 */
        this.#wait.delete(id);
        here(job, args).then(done, fail);
      }
    });
  }

  #hear({ id, value, error }) {
    const one = this.#wait.get(id);
    if (!one) return;
    this.#wait.delete(id);
    this.#met = true;
    if (error) one.fail(new Error(error)); else one.done(value);
    clearTimeout(this.#clock);
    this.#clock = 0;
    this.#watch();
  }

  /* 길 자료를 받는 시간은 연결에 달린 것이라 세지 않는다 */
  #watch() {
    if (this.#clock || ![...this.#wait.values()].some(one => one.job !== 'load')) return;
    this.#clock = setTimeout(() => this.#quit(), this.#met ? LATER : FIRST);
  }

  /* 일꾼이 멈췄다. 맡겨 둔 일을 차례대로 그 자리에서 마친다 */
  #quit() {
    if (!this.#hand) return;
    clearTimeout(this.#clock);
    this.#hand.terminate?.();
    this.#hand = null;
    for (const { job, args, done, fail } of this.#wait.values()) here(job, args).then(done, fail);
    this.#wait.clear();
  }
}
