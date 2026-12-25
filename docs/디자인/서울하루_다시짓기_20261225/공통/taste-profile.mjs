/* 나에 대해 알게 된 것. 한 줄에 하나씩, 어떻게 알았는지와 오늘만인지 늘인지를 함께 둔다.
   회원 계정에 둘 취향 한 줄과 같은 꼴이라, 계정에 이어지면 저장하는 자리만 바꾼다. 지금은 이 기기에만 남는다 */
const KEY = 'synk-taste-seoul-day';
export const HOW = { picked: '직접 고르셨습니다', removed: '하루에서 빼셨습니다', swapped: '다른 곳으로 바꾸셨습니다', longer: '오래 머물게 하셨습니다' };
export class Taste {
  constructor() { try { this.list = JSON.parse(localStorage.getItem(KEY)) || []; } catch { this.list = []; } this.always = this.list.filter(x => x.keep === 'always'); }
  #save() { this.changed?.(); try { localStorage.setItem(KEY, JSON.stringify(this.list)); } catch { /* 저장이 막힌 창에서는 오늘만 기억한다 */ } }
  /* group 물음(area, do, food, sub, mood, who, place), what 답, much 얼마나 */
  learn(group, what, how = 'picked', much = 1) { const same = this.list.find(x => x.group === group && x.what === what), keep = same?.keep || 'today'; this.list = this.list.filter(x => x !== same); this.list.push({ group, what, how, much, keep, at: new Date().toISOString(), app: 'seoul-day' }); this.#save(); }
  clear(group) { this.list = this.list.filter(x => x.group !== group || x.keep === 'always'); this.#save(); }
  forget(item) { this.list = this.list.filter(x => !(x.group === item.group && x.what === item.what)); this.#save(); }
  hold(item, keep) { const x = this.list.find(y => y.group === item.group && y.what === item.what); if (x) x.keep = keep; this.#save(); }
  known(group) { return Object.fromEntries(this.always.filter(x => x.group === group && x.how === 'picked').map(x => [x.what, x.much])); }
  start() { this.list = this.list.filter(x => x.keep === 'always'); this.#save(); }
}
