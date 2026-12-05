import {
  localDateKey, ensureToday, answer, isDone, nextIndex, score, weekStamps, streak,
  choices, exampleParts, literalDiffers, makeStore,
} from './core.mjs?v=1';

const app = document.getElementById('app');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];
const ASK = {
  meaning: ['무슨 뜻일까요?', 'What does it mean?'],
  blank: ['빈칸에 어울리는 말을 골라요', 'Pick the idiom that fits the blank.'],
  literal: ['하지만 진짜 뜻은 달라요. 어느 쪽일까요?', 'The real meaning is different. Which one?'],
};
// 헷갈린 말이 다시 나올 때, 지난번과 다른 꼴로 묻는다는 것을 한 줄로 알린다
const NEW_WAY = {
  meaning: ['이번엔 뜻을 골라요.', 'This time, pick its meaning.'],
  blank: ['이번엔 빈칸에 넣어 봐요.', 'This time, fill the blank.'],
  literal: ['이번엔 진짜 뜻을 찾아요.', 'This time, find its real meaning.'],
};

/** 작은 요소 만들기. 글은 늘 textContent로 넣는다 */
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
const en = (text, tag = 'span') => h(tag, { class: 'en', lang: 'en' }, text);
// 맞음 ✓ · 틀림 ✗ 표시. 글꼴마다 굵기가 달라지지 않게 선으로 그린다
function icon(kind) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'ico');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', kind === 'right' ? 'M4.5 12.5l5 5L19.5 6.5' : 'M6.5 6.5l11 11M17.5 6.5l-11 11');
  svg.append(p);
  return svg;
}

// ── 듣기와 내 목소리 ─────────────────────────────────────────────
// 소리는 손님이 누를 때만 난다. 오디오 요소 하나에 src만 바꿔 틀고, 내 녹음은 이 기기 메모리에만 둔다(서버로 보내지 않는다).
const player = new Audio();
player.preload = 'none';
const REC_MAX = 6000;
const canRecord = !!(window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
let sayGen = 0; // 문제를 넘기면 늘어난다. 늦게 온 허락과 이어 듣기는 이 값이 바뀌었으면 멈춘다
let rec = null; // { recorder, stream, timer }
let myUrl = null;
let playGen = 0;

function stopStream(stream) { if (stream) for (const t of stream.getTracks()) t.stop(); }
function resetSay() {
  sayGen += 1;
  playGen += 1;
  player.pause();
  player.onended = null;
  if (rec) {
    clearTimeout(rec.timer);
    rec.recorder.onstop = null;
    if (rec.recorder.state !== 'inactive') { try { rec.recorder.stop(); } catch {} }
    stopStream(rec.stream);
    rec = null;
  }
  if (myUrl) { URL.revokeObjectURL(myUrl); myUrl = null; }
}
// 차례대로 튼다. 다른 소리를 누르면 앞 차례는 멈춘다. 손님이 누른 순간이 아니라 브라우저가 재생을 막으면 false
async function playList(urls) {
  const mine = ++playGen;
  for (const url of urls) {
    if (mine !== playGen) return true;
    player.pause();
    player.src = url;
    try { await player.play(); } catch (e) { return !(e && e.name === 'NotAllowedError'); }
    await new Promise((ok) => { player.onended = ok; player.onpause = ok; });
    if (mine !== playGen) return true;
    player.onended = null;
    player.onpause = null;
  }
  return true;
}
function recType() {
  for (const t of ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus']) {
    if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) return t;
  }
  return '';
}

// 답한 뒤 칸의 「따라 말해 봐요」: 문장 + 듣기 · 천천히, 그 아래 내 목소리로 말해 보기
function sayBlock(item) {
  const audio = item.example.audio;
  const sentence = h('p', { class: 'say', lang: 'ko' }, item.example.say);
  if (!audio || !audio.normal) return [sentence];
  const listen = h('div', { class: 'listen' },
    h('button', { type: 'button', class: 'hear', onclick: () => playList([audio.normal]) },
      '듣기', h('span', { class: 'en', lang: 'en' }, 'Listen')),
    audio.slow ? h('button', { type: 'button', class: 'slow', onclick: () => playList([audio.slow]) },
      '천천히', h('span', { class: 'en', lang: 'en' }, 'Slower')) : null);
  if (!canRecord) return [sentence, listen];
  const slot = h('div', { class: 'rec', 'aria-live': 'polite' });
  const gen = sayGen;
  const compare = async () => {
    const ok = await playList([audio.normal, myUrl]);
    if (gen !== sayGen) return;
    if (!ok) { showAfter(true); return; }
  };
  const recordButton = (label, enLabel) => h('button', { type: 'button', class: 'rec-go', onclick: start }, label, h('span', { class: 'en', lang: 'en' }, enLabel));
  const note = () => h('p', { class: 'rec-note' }, '녹음은 이 기기 밖으로 나가지 않아요', en('Your recording stays on this device.'));
  function showIdle() { slot.replaceChildren(recordButton('내 목소리로 말해 보기', 'Say it yourself'), note()); }
  function showAfter(blocked) {
    slot.replaceChildren(
      h('div', { class: 'rec-again' },
        blocked
          ? h('button', { type: 'button', class: 'rec-go', onclick: async () => { const ok = await playList([audio.normal, myUrl]); if (ok) showAfter(false); } },
            '견주어 듣기', h('span', { class: 'en', lang: 'en' }, 'Play both'))
          : h('button', { type: 'button', class: 'rec-go', onclick: compare }, '다시 견주기', h('span', { class: 'en', lang: 'en' }, 'Play both again')),
        blocked ? null : h('button', { type: 'button', class: 'slow', onclick: start }, '다시 녹음', h('span', { class: 'en', lang: 'en' }, 'Record again'))),
      note());
  }
  async function start() {
    if (gen !== sayGen) return;
    playGen += 1;
    player.pause();
    const wait = h('p', { class: 'rec-wait' }, '마이크 허락을 기다리고 있어요', en('Waiting for microphone permission.'));
    slot.replaceChildren(wait);
    // 허락 창을 천천히 읽는 손님이 많다. 시간이 지나도 기다림을 거두지 않고, 5초 뒤에 한 줄만 덧붙인다
    const hint = setTimeout(() => {
      if (gen === sayGen && wait.isConnected) wait.after(h('p', { class: 'rec-hint' }, '이 앱 안에서 녹음이 안 되면 듣기만 해도 돼요', en('If recording doesn’t work in this app, just listen.')));
    }, 5000);
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      clearTimeout(hint);
      if (gen !== sayGen) return;
      slot.replaceChildren(h('p', { class: 'rec-wait' }, '이 앱 안에서는 녹음이 안 돼요. 듣기는 그대로 돼요', en('Recording isn’t available here. Listening still works.')));
      return;
    }
    clearTimeout(hint);
    // 허락이 늦게 왔는데 이미 다음 문제로 갔으면 마이크를 곧바로 닫고 녹음하지 않는다
    if (gen !== sayGen) { stopStream(stream); return; }
    const type = recType();
    let recorder;
    try { recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined); } catch {
      stopStream(stream);
      slot.replaceChildren(h('p', { class: 'rec-wait' }, '이 앱 안에서는 녹음이 안 돼요. 듣기는 그대로 돼요', en('Recording isn’t available here. Listening still works.')));
      return;
    }
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    recorder.onstop = () => {
      stopStream(stream);
      if (rec && rec.recorder === recorder) { clearTimeout(rec.timer); rec = null; }
      if (gen !== sayGen) return;
      if (myUrl) URL.revokeObjectURL(myUrl);
      myUrl = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType || type || 'audio/webm' }));
      showAfter(false);
      compare();
    };
    const stop = () => { if (recorder.state !== 'inactive') recorder.stop(); stopStream(stream); };
    const bar = h('span', { class: 'rec-bar', 'aria-hidden': 'true' }, h('i', { style: `animation-duration:${REC_MAX}ms` }));
    slot.replaceChildren(
      h('button', { type: 'button', class: 'rec-go on', onclick: stop }, '멈추기', h('span', { class: 'en', lang: 'en' }, 'Stop')),
      bar, note());
    rec = { recorder, stream, timer: setTimeout(stop, REC_MAX) };
    recorder.start();
  }
  showIdle();
  return [sentence, listen, slot];
}

let items = [];
let byId = new Map();
let store;
let state;
let today;

function top(day, index) {
  const done = day ? day.a.filter((x) => x !== null).length : 3;
  return h('header', { class: 'top' },
    h('span', { class: 'brand' }, 'SYNK LAB', h('small', {}, '하루 세 문제')),
    h('div', { class: 'steps', 'aria-label': `세 문제 가운데 ${Math.min(done + (index === null ? 0 : 1), 3)}번째` },
      [0, 1, 2].map((i) => h('i', { class: i < done ? 'on' : i === index ? 'now' : '' })),
      h('b', { 'aria-hidden': 'true' }, `${Math.min(done + (index === null ? 0 : 1), 3)}/3`)));
}

function questionHead(item, q) {
  const head = [];
  if (q.review) {
    const yesterday = q.review === 'yesterday';
    const [koWay, enWay] = NEW_WAY[q.format];
    head.push(h('p', { class: 'again-note' }, `${yesterday ? '어제' : '지난번에'} 헷갈린 말이에요. ${koWay}`,
      en(`You missed this ${yesterday ? 'yesterday' : 'last time'}. ${enWay}`)));
  }
  const [ko, english] = ASK[q.format];
  if (q.format === 'blank') {
    const parts = exampleParts(item.example.ko);
    head.push(h('p', { class: 'ask' }, ko, en(english)));
    head.push(h('p', { class: 'sentence', id: 'sentence' },
      parts.map((p) => (p.key ? h('span', { class: 'slot', role: 'img', 'aria-label': '빈칸' }) : p.text))));
    return head;
  }
  if (q.format === 'literal') {
    head.push(h('h1', { class: `idiom${item.idiom.length > 11 ? ' long' : ''}` }, item.idiom));
    head.push(literalDiffers(item)
      ? h('p', { class: 'literal' }, h('small', {}, '글자 그대로 옮기면 ', h('span', { lang: 'en' }, 'Word for word')), `「${item.literal}」`)
      : h('p', { class: 'literal' }, '글자 그대로의 뜻이 아니에요.', en('It doesn’t mean what the words say.')));
    head.push(h('p', { class: 'then' }, ko, en(english)));
    return head;
  }
  head.push(h('p', { class: 'ask' }, ko, en(english)));
  head.push(h('h1', { class: `idiom${item.idiom.length > 11 ? ' long' : ''}` }, item.idiom));
  return head;
}

function renderQuestion(index) {
  resetSay();
  const day = state.days[today];
  const q = day.q[index];
  const item = byId.get(q.id);
  const options = choices(item, q.format, today);
  const groove = h('div', {
    class: `groove${q.format === 'literal' ? ' two' : ''}${q.format === 'blank' ? ' idioms' : ''}`,
    role: 'group', 'aria-label': '보기',
  });
  const buttons = options.map((opt) => h('button', {
    type: 'button', class: 'pick', onclick: () => pick(index, item, q, options, buttons, opt),
  }, h('span', { class: 'mark', 'aria-hidden': 'true' }), h('span', { class: 'txt' }, opt.text)));
  groove.append(...buttons);
  const section = h('section', { class: 'q', 'aria-live': 'polite' }, questionHead(item, q), groove);
  app.replaceChildren(top(day, index), section);
  window.scrollTo(0, 0);
}

function pick(index, item, q, options, buttons, opt) {
  if (buttons[0].disabled) return;
  state = answer(state, today, index, opt.correct);
  store.save(state);
  const groove = buttons[0].parentElement;
  groove.classList.add('answered');
  options.forEach((o, i) => {
    const b = buttons[i];
    b.disabled = true;
    const mark = b.querySelector('.mark');
    if (o.correct) { b.classList.add('right'); mark.replaceChildren(icon('right')); }
    if (o === opt) {
      b.classList.add('chosen');
      b.setAttribute('aria-pressed', 'true');
      if (!o.correct) { b.classList.add('wrong'); mark.replaceChildren(icon('wrong')); }
    }
    if (o.correct) b.setAttribute('aria-label', `${o.text}, 정답`);
    else if (o === opt) b.setAttribute('aria-label', `${o.text}, 고른 답, 틀림`);
  });
  // 빈칸 문제는 빈칸에 실제 말이 들어간다
  if (q.format === 'blank') {
    const parts = exampleParts(item.example.ko);
    document.getElementById('sentence').replaceChildren(...parts.map((p) => (p.key ? h('b', {}, p.text) : p.text)));
  }
  const day = state.days[today];
  const last = isDone(day);
  const next = h('button', { type: 'button', class: 'primary', onclick: () => (last ? renderDone() : renderQuestion(nextIndex(day))) },
    last ? '오늘 결과 보기' : '다음 문제', h('span', { class: 'en', lang: 'en' }, last ? 'See today' : 'Next'));
  const after = h('div', { class: 'after' },
    // ✓ · ✗는 보기 안에 한 번만 둔다. 틀렸을 때 제목은 빨강 대신 먹색으로, 나무라지 않고 다시 볼 날을 알린다
    opt.correct
      ? h('p', { class: 'verdict ok' }, '맞았어요', en('Nice, that’s right.'))
      : h('p', { class: 'verdict no' }, '괜찮아요, 다른 방식으로 곧 다시 나와요', en('No worries. It comes back soon, asked a new way.')),
    h('p', { class: 'eq' }, item.idiom, h('span', {}, ` = ${item.answer}`)),
    h('span', { class: 'lbl' }, '사전 뜻 ', h('span', { lang: 'en' }, 'Dictionary')),
    h('p', { class: 'dict' }, item.dict.sense),
    h('span', { class: 'lbl' }, '이렇게 써요 ', h('span', { lang: 'en' }, 'Example')),
    h('p', { class: 'ex' }, exampleParts(item.example.ko).map((p) => (p.key ? h('b', {}, p.text) : p.text))),
    h('span', { class: 'lbl' }, '따라 말해 봐요 ', h('span', { lang: 'en' }, 'Say it')),
    ...sayBlock(item),
    h('a', { class: 'src', href: item.dict.url, target: '_blank', rel: 'noopener' }, `${item.dict.source}에서 보기 ↗`));
  app.querySelector('.q').append(after, next);
  app.querySelector('.top').replaceWith(top(day, null));
  requestAnimationFrame(() => {
    const r = next.getBoundingClientRect();
    if (r.bottom > window.innerHeight) {
      const y = window.scrollY + r.bottom - window.innerHeight + 16;
      window.scrollTo({ top: y, behavior: still ? 'auto' : 'smooth' });
    }
  });
}

// 맞힌 수와 상관없이 도장은 찍힌다. 하나도 못 맞힌 날에도 나무라는 말이 없다
function scoreLine(n) {
  if (n === 3) return ['셋 다 맞혔어요! 오늘 도장을 찍었어요.', en('All three right. Today’s stamp is in.')];
  if (n === 0) return ['오늘은 셋 다 헷갈렸어요. 그래도 도장은 찍었어요.', en('All three were tricky. You still got today’s stamp.')];
  return [`3개 중 ${n}개 맞혔어요. 오늘 도장을 찍었어요.`, en(`You got ${n} of 3. Today’s stamp is in.`)];
}

function renderDone() {
  resetSay();
  const day = state.days[today];
  const n = score(day);
  const week = weekStamps(state, today);
  const run = streak(state, today);
  const stamps = week.filter((d) => d.done).length;
  const shareNote = h('p', { class: 'share-note', 'aria-live': 'polite' });
  const shareBtn = h('button', { type: 'button', class: 'primary', onclick: () => share(n, shareNote, shareBtn) },
    '친구에게 보내기', h('span', { class: 'en', lang: 'en' }, 'Send to a friend'));
  const section = h('section', { class: 'done' },
    h('h1', {}, '오늘 세 문제 끝!'),
    h('p', { class: 'score' }, ...scoreLine(n)),
    h('div', { class: 'card' },
      h('div', { class: 'card-head' },
        h('h2', {}, '최근 7일 도장'),
        run >= 2
          ? h('p', {}, `${run}일째 이어서 풀었어요`, h('span', { class: 'en', lang: 'en' }, `${run}-day streak`))
          : h('p', {}, `도장 ${stamps}개`, h('span', { class: 'en', lang: 'en' }, `${stamps} ${stamps === 1 ? 'stamp' : 'stamps'} in the last 7 days`))),
      h('ol', { class: 'week', 'aria-label': '최근 7일 도장' },
        week.map((d) => h('li', {
          class: `${d.done ? 'stamp' : ''}${d.today ? ' today' : ''}`,
          'aria-label': `${d.today ? '오늘, ' : ''}${WEEKDAY[d.weekday]}요일 ${d.day}일, ${d.done ? '도장 있음' : '도장 없음'}`,
        }, h('span', { 'aria-hidden': 'true' }, WEEKDAY[d.weekday]),
        h('span', { class: 'tile', 'aria-hidden': 'true' }, d.day),
        d.today ? h('b', { 'aria-hidden': 'true' }, '오늘') : h('span', { 'aria-hidden': 'true' }, ' '))))),
    h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', {}, '오늘 배운 세 관용구', en('Today’s three idioms'))),
      h('ul', { class: 'learned' },
        day.q.map((q, i) => {
          const item = byId.get(q.id);
          const audio = item.example.audio;
          return h('li', {},
            audio && audio.normal ? h('button', { type: 'button', class: 'slow mini', 'aria-label': `「${item.example.say}」 듣기`, onclick: () => playList([audio.normal]) }, '듣기') : null,
            h('span', { class: 'w' }, item.idiom),
            h('span', { class: 'm' }, item.answer),
            day.a[i] === false ? h('span', { class: 'again' }, '곧 다시 나와요') : null);
        }))),
    shareBtn,
    shareNote,
    h('p', { class: 'tomorrow' }, '내일 세 문제가 기다려요', en('Three new ones tomorrow.')),
    store.ok ? null : h('p', { class: 'note' }, '이 브라우저는 기록을 저장하지 못해요. 문제는 그대로 풀 수 있어요.', en('This browser can’t save your stamps.')),
    h('p', { class: 'note' }, '뜻과 예문은 표준국어대사전을 바탕으로 했어요. 기록은 이 기기에만 남아요.'));
  app.replaceChildren(top(null, null), section);
  window.scrollTo(0, 0);
}

async function share(n, note, btn) {
  const url = location.origin + location.pathname;
  const text = n > 0 ? `오늘의 한국어 관용구 세 문제, 나는 3개 중 ${n}개 맞혔어요. 같이 풀어 봐요!` : '오늘의 한국어 관용구 세 문제를 풀었어요. 1분이면 끝나요, 같이 풀어 봐요!';
  if (navigator.share) {
    try { await navigator.share({ title: '하루 세 문제 관용구', text, url }); return; } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    note.textContent = '주소를 복사했어요. 친구에게 붙여 넣어 보내 주세요.';
  } catch {
    note.textContent = '아래 주소를 길게 눌러 복사해 주세요.';
    if (!btn.nextElementSibling?.classList.contains('copy-box')) {
      const box = h('input', { class: 'copy-box', readonly: true, value: url, 'aria-label': '이 쪽 주소' });
      note.after(box);
      box.select();
    }
  }
}

function fail() {
  app.replaceChildren(top(null, null), h('section', { class: 'done' },
    h('h1', {}, '문제를 가져오지 못했어요'),
    h('p', { class: 'score' }, '인터넷 연결을 확인하고 다시 열어 주세요.', en('Please check your connection and try again.')),
    h('button', { type: 'button', class: 'primary', onclick: () => location.reload() }, '다시 열기', h('span', { class: 'en', lang: 'en' }, 'Retry'))));
}

async function start() {
  let data;
  try {
    const res = await fetch('./data.json?v=1', { cache: 'no-cache' });
    if (!res.ok) throw new Error(String(res.status));
    data = await res.json();
  } catch { fail(); return; }
  items = data.items;
  byId = new Map(items.map((x) => [x.id, x]));
  store = makeStore(() => window.localStorage);
  today = localDateKey();
  state = ensureToday(items, store.load(), today);
  store.save(state);
  const day = state.days[today];
  if (isDone(day)) renderDone();
  else renderQuestion(nextIndex(day));
}

start();
