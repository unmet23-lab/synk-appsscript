/* 세 시안이 함께 쓰는 두 장: 꼭 갈 곳 찾기, 내 취향 모아 보기 */
import { PLACES, PLACE } from './places.mjs';
import * as E from './engine.mjs';
import * as W from './words.mjs';
import { pictureOf, ANSWER, src } from './pictures.mjs';
import { HOW } from './taste-profile.mjs';
import { sheet, fold, X } from './trip.mjs';
const make = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }, bare = s => s.replace(/\s+/g, '');
const quiet = text => Object.assign(make('li', '', text), { style: 'padding:22px 0;color:var(--note)' });

export function find({ host, t, has = [], sound, pick }) {
  const { n, h, body } = sheet(host, '', [], () => sound.page()), input = make('input'); input.type = 'text'; input.placeholder = '리움, 냉면, 한강'; input.setAttribute('aria-label', '꼭 갈 곳 찾기'); input.autocomplete = 'off'; input.spellcheck = false; h.append(input); h.style.flex = 1;
  const all = PLACES.filter(p => !has.includes(p.id)), rank = new Map(all.map(p => [p, E.fit(p, t).score])), list = () => {
    const q = bare(input.value.trim()), hit = q ? all.filter(p => bare(`${p.name}${p.note}${p.words.join('')}${W.nameOf[p.sub] || ''}`).includes(q)).sort((a, b) => bare(b.name).includes(q) - bare(a.name).includes(q)) : [...all].sort((a, b) => rank.get(b) - rank.get(a));
    body.replaceChildren(...hit.slice(0, 12).map(p => { const li = make('li'), b = make('button'), i = make('i'), d = make('div'); b.type = 'button'; i.style.backgroundImage = `url("${src(pictureOf(p))}")`; d.append(make('b', '', p.name), make('small', '', p.note)); b.append(i, d, make('em', '', '넣기')); b.onclick = () => { fold(n); pick(p); }; li.append(b); return li; })); if (!hit.length) body.append(quiet('아직 모르는 곳입니다. 다른 이름으로 찾아보세요.')); };
  input.oninput = list; list(); input.focus({ preventScroll: true });
}

const GROUP = { area: '가고 싶은 곳', do: '하고 싶은 것', food: '먹고 싶은 것', sub: '먹고 싶은 것', mood: '분위기', who: '함께할 사람', place: '장소' };
/* 머리줄의 수. 답할 때마다 하나씩 는다 */
export function counter(node, { host, taste, sound }) {
  const up = () => { const n = String(taste.list.length), b = node.querySelector('b'); node.hidden = n === '0'; if (b.textContent === n) return; b.textContent = n; node.classList.remove('up'); void node.offsetWidth; node.classList.add('up'); };
  taste.changed = up; node.onclick = () => { sound.wake(); know({ host, taste, sound }); }; up();
}
export function know({ host, taste, sound }) {
  const { body, n } = sheet(host, '내 취향<span>모아 보기</span>', [], () => sound.page()), draw = () => {
    const list = [...taste.list].reverse(); body.replaceChildren(...list.map(x => {
      const li = make('li'), i = make('i'), d = make('div'), pick = make('div', 'pick'), drop = make('button', 'drop'), p = x.group === 'place' && PLACE[x.what]; i.style.backgroundImage = `url("${src(p ? pictureOf(p) : ANSWER[x.what])}")`; d.append(make('b', '', p ? p.name : W.nameOf[x.what]), make('small', '', x.how === 'picked' ? GROUP[x.group] : `${GROUP[x.group]}. ${HOW[x.how]}`));
      for (const [k, text] of [['today', '오늘만'], ['always', '다음에도']]) { const b = make('button', '', text); b.type = 'button'; b.setAttribute('aria-pressed', x.keep === k); b.onclick = () => { taste.hold(x, k); sound.tok(.5); draw(); }; pick.append(b); }
      drop.type = 'button'; drop.innerHTML = X; drop.setAttribute('aria-label', '지우기'); drop.onclick = () => { taste.forget(x); sound.slide(.16); draw(); }; li.append(i, d, pick, drop); return li; })); if (!list.length) body.append(quiet('아직 고르신 것이 없습니다.')); };
  draw(); n.querySelector('.foot').append(Object.assign(make('p'), { innerHTML: W.bits('「다음에도」로 두면 다시 오실 때 미리 골라 둡니다.', '이 기기에만 저장됩니다.'), style: 'font-size:15px;color:var(--note);line-height:1.5' }));
}
