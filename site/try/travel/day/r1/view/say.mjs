/* 말하는 자리. 큰 말, 작은 말, 단추, 알림 한 줄을 바꾼다 */
import { $, app, side, make, calm, sound, free, tall } from '../stage.mjs';

const bold = $('#bold'), light = $('#light'), sub = $('#sub'), does = $('#do'), note = $('#note'), live = $('#live');
let turning = 0, settled = 0, speaking = 0, born = 0;
/* 새 장면의 단추가 같은 자리에 들어서자마자 두 번 누른 손에 걸리지 않게 잠깐 쉰다 */
const REST = 380;

/* 셈이 눈에 띄게 길어지면 누르신 단추가 「짜는 중」이 된다. 다음 말이 나오거나 셈이 끝나면 제 글로 돌아온다 */
const SLOW = 700, TOIL = '짜는 중';
function toil(b, job) {
  if (!job?.finally) return;
  const text = b.textContent, id = setTimeout(() => {
    if (b.textContent !== text) return;
    b.textContent = TOIL;
    b.setAttribute('aria-busy', 'true');
  }, SLOW);
  job.catch(() => {}).finally(() => {
    clearTimeout(id);
    b.removeAttribute('aria-busy');
    if (b.textContent === TOIL) b.textContent = text;
  });
}
/* 단추 하나. 이름(key)이 같으면 있던 단추를 그대로 두고 글만 바꾼다. 그래야 글쇠로 누른 자리가 남는다 */
export function press(a, old) {
  if (a.node) return a.node;
  const b = old || make('button');
  b.className = a.kind || 'side';
  b.dataset.key = a.key || a.text;
  if (b.textContent !== a.text) b.textContent = a.text;
  if (a.say) b.setAttribute('aria-label', a.say); else b.removeAttribute('aria-label');
  b.onclick = () => {
    if (performance.now() - born < REST) return;
    sound.wake();
    toil(b, free(a.run));
  };
  return b;
}
function fill(box, list) {
  const old = new Map([...box.children].map(n => [n.dataset.key, n]));
  const next = list.filter(Boolean).map(a => press(a, old.get(a.key || a.text)));
  if (next.length === box.children.length && next.every((n, i) => n === box.children[i])) return;
  /* 글쇠로 누른 단추가 사라지면 초점을 첫 단추로 옮긴다 */
  const on = document.activeElement, mine = box.contains(on);
  box.replaceChildren(...next);
  if (mine) (next.includes(on) ? on : next[0])?.focus({ preventScroll: true });
}

/* 큰 말의 굵은 줄과 가는 줄, 작은 말, 단추. quick이면 갈아 끼우는 움직임 없이 바로 바꾼다 */
export function tell(a, b, c = '', list = [], quick = false) {
  const put = () => {
    if (bold.innerHTML !== a) bold.innerHTML = a;
    if (light.innerHTML !== b) light.innerHTML = b;
    if (sub.innerHTML !== c) sub.innerHTML = c;
    sub.hidden = !c;
    fill(does, list);
    side.classList.remove('turn');
  };
  clearTimeout(turning);
  if (quick || calm() || (bold.innerHTML === a && light.innerHTML === b && sub.innerHTML === c)) return put();
  side.classList.add('turn');
  turning = setTimeout(put, 180);
}

/* 장면이 바뀔 때는 옛 말과 새 말이 섞이지 않게 한꺼번에 바꾸고 함께 들어온다 */
export function fresh() {
  born = performance.now();
  if (calm()) return true;
  clearTimeout(settled);
  side.classList.remove('fresh');
  void side.offsetWidth;
  side.classList.add('fresh');
  settled = setTimeout(() => side.classList.remove('fresh'), 1300);
  return true;
}

/* 알림 한 줄. 못 넣은 것, 비, 알아챈 것처럼 손님이 정할 것이 있을 때만 나온다. 바뀌었으면 참 */
export function remark(n) {
  const was = note.hidden, key = n?.key || '';
  if (!n) {
    /* 알림의 단추를 글쇠로 눌렀으면 초점을 아래 단추로 옮긴다 */
    if (note.contains(document.activeElement)) does.firstElementChild?.focus({ preventScroll: true });
    note.hidden = true;
    note.dataset.key = '';
    delete app.dataset.note;
    return !was;
  }
  /* 휴대폰에서는 맨 위에, 다른 화면에서는 단추 아래에 선다. 글쇠도 눈에 보이는 차례대로 지난다 */
  if (tall()) { if (side.firstElementChild !== note) side.prepend(note); } else if (does.nextElementSibling !== note) does.after(note);
  const text = $('p', note) || make('p'), box = $('.do', note) || make('div', 'do');
  if (!text.isConnected) note.append(text, box);
  text.innerHTML = n.text;
  fill(box, n.does || []);
  box.hidden = !n.does?.length;
  note.hidden = false;
  if (note.dataset.key !== key) {
    if (!calm()) { note.classList.remove('in'); void note.offsetWidth; note.classList.add('in'); }
    due.note = () => [text.textContent, ...[...box.children].filter(b => b.textContent).map(b => `${b.textContent} 단추가 있습니다.`)].join(' ');
    if (!speaking) soon(700);
  }
  note.dataset.key = key;
  /* 휴대폰에서는 이 한 줄이 서는 만큼 말하는 자리가 높아진다 */
  app.dataset.note = 'true';
  return was;
}

/* 화면 읽기에만 들리는 말. 밀거나 이어 누르는 동안에는 쌓지 않고 멈춘 뒤 한 번만 읽는다.
   큰 말은 장면이 바뀌고 조금 뒤에 갈리므로, 함수를 넘기면 읽는 순간의 글을 읽는다. 그사이 알림이 떴으면 이어서 읽는다 */
const due = { word: '', note: '' };
const now = x => (typeof x === 'function' ? x() : x) || '';
function read() {
  speaking = 0;
  const word = now(due.word), more = now(due.note), text = word.includes(more) ? word : `${word}${/[^.?!]$/.test(word) ? '. ' : ' '}${more}`.trim();
  due.word = due.note = '';
  /* 종이가 펴져 있으면 그 밖의 말은 읽히지 않으므로 종이 안의 자리에 적는다 */
  const at = [...document.querySelectorAll('dialog[open] > .live')].at(-1) || live;
  at.textContent = at.textContent === text ? `${text} ` : text;
}
function soon(wait) {
  clearTimeout(speaking);
  speaking = setTimeout(read, wait);
}
export function speak(text, wait = 500) {
  due.word = text;
  soon(wait);
}
/* 지금 떠 있는 큰 말 */
export const headline = () => `${bold.textContent} ${light.textContent}`;
