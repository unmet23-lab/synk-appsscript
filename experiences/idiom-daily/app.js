import {
  localDateKey, ensureToday, answer, isDone, nextIndex, score, weekStamps, streak,
  choices, exampleParts, literalDiffers, makeStore,
} from './core.mjs?v=2';
import { buildShareCardModel, downloadShareCard } from './share-card.mjs?v=1';

const app = document.getElementById('app');
// SYNK 앱들이 함께 쓰는 상자(play-common/me). 푼 말과 맞았는지만 적는다. 못 받았으면 지금처럼 이 앱의 기록만 쓴다
const me = globalThis.SynkMe?.start('idiom');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches || me?.calm() === true;
const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];
const ASK = {
  meaning: ['알맞은 뜻을 선택하세요', 'What does it mean?'],
  blank: ['빈칸에 어울리는 말을 선택하세요', 'Pick the idiom that fits the blank.'],
  literal: ['하지만 실제 뜻은 다릅니다. 알맞은 뜻을 선택하세요.', 'The real meaning is different. Which one?'],
};
// 헷갈린 말이 다시 나올 때, 지난번과 다른 꼴로 묻는다는 것을 한 줄로 알린다
const NEW_WAY = {
  meaning: ['이번에는 알맞은 뜻을 선택하세요.', 'This time, pick its meaning.'],
  blank: ['이번에는 빈칸에 알맞은 말을 넣으세요.', 'This time, fill the blank.'],
  literal: ['이번에는 실제 뜻을 찾으세요.', 'This time, find its real meaning.'],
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
// 맞음 ✓ · 틀림 ✗ 표시와 소리 도구 그림. 글꼴마다 굵기가 달라지지 않게 선으로 그린다
const ICON = {
  right: ['M4.5 12.5l5 5L19.5 6.5'],
  wrong: ['M6.5 6.5l11 11M17.5 6.5l-11 11'],
  speaker: ['M4 9.5h3.2L12 5.5v13l-4.8-4H4z', 'M15.6 9.2a4 4 0 0 1 0 5.6', 'M18.4 6.6a7.6 7.6 0 0 1 0 10.8'],
  quiet: ['M4 9.5h3.2L12 5.5v13l-4.8-4H4z', 'M15.6 9.2a4 4 0 0 1 0 5.6'],
  mic: ['M12 3.5a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0v-5a3 3 0 0 0-3-3z', 'M6 11a6 6 0 0 0 12 0', 'M12 17v3.5'],
  stop: ['M7.5 7.5h9v9h-9z'],
};
function icon(kind) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `ico ico-${kind}`);
  svg.setAttribute('aria-hidden', 'true');
  for (const d of ICON[kind]) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    svg.append(p);
  }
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
let cancelWait = null; // 지금 듣고 있는 차례의 기다림을 곧바로 끝낸다(다른 소리 · 녹음 · 다음 문제)

function stopStream(stream) { if (stream) for (const t of stream.getTracks()) t.stop(); }
// 앞 차례를 멈추고 기다리던 이어 듣기도 곧바로 끝낸다
function stopPlay() {
  playGen += 1;
  player.pause();
  player.onended = null;
  player.onerror = null;
  const cancel = cancelWait;
  cancelWait = null;
  if (cancel) cancel();
}
function releaseMyUrl() {
  if (!myUrl) return;
  if (player.src === myUrl || String(player.src || '').startsWith('blob:')) {
    if (typeof player.removeAttribute === 'function') player.removeAttribute('src');
    else player.src = '';
    if (typeof player.load === 'function') player.load();
  }
  URL.revokeObjectURL(myUrl);
  myUrl = null;
}
function resetSay() {
  sayGen += 1;
  stopPlay();
  if (rec) {
    clearTimeout(rec.timer);
    rec.recorder.onstop = null;
    if (rec.recorder.state !== 'inactive') { try { rec.recorder.stop(); } catch {} }
    stopStream(rec.stream);
    rec = null;
  }
  releaseMyUrl();
}
// 차례대로 튼다. 다른 소리를 누르면 앞 차례는 멈춘다.
// 한 곡이 끝났다고 보는 것은 ended와 error뿐이다. 휴대폰 잠금 화면이나 이어폰 단추로 잠깐 멈춘 것(pause)은 끝이 아니라서
// 다시 틀면 이어지고, 다른 단추를 누르거나 다음 문제로 가면 stopPlay가 기다림을 끝낸다.
// 돌려주는 값: 'ok' 다 들었다, 'blocked' 브라우저가 재생을 막았다(손님이 다시 눌러야 한다), 'error' 한 곡 이상을 불러오지 못했다, 'stopped' 다른 차례가 끼어들었다
async function playList(urls) {
  stopPlay();
  const mine = playGen;
  let failed = false;
  for (const url of urls.filter(Boolean)) {
    if (mine !== playGen) return 'stopped';
    const end = new Promise((ok) => {
      player.onended = () => ok('ended');
      player.onerror = () => ok('error');
      cancelWait = () => ok('stopped');
    });
    player.src = url;
    let how;
    try {
      await player.play();
      how = await end;
    } catch (e) {
      if (mine !== playGen) return 'stopped';
      if (e && e.name === 'NotAllowedError') { stopPlay(); return 'blocked'; }
      // 재생이 시작되기 전에 잠금 화면 · 이어폰 단추 · 브라우저가 멈추면 AbortError가 난다. 불러오기 실패가 아니라 손님이 멈춘 것이므로
      // 다음 차례(내 녹음)로 넘어가지 않고 여기서 끝낸다
      if (e && e.name === 'AbortError') { stopPlay(); return 'stopped'; }
      how = 'error';
    }
    if (mine !== playGen) return 'stopped';
    player.onended = null;
    player.onerror = null;
    cancelWait = null;
    // 한 곡을 불러오지 못해도 나머지(내 녹음)는 이어서 튼다
    if (how === 'error') failed = true;
  }
  return failed ? 'error' : 'ok';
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
  const gen = sayGen;
  // 소리를 불러오지 못했을 때만 한 줄 알린다. 다시 누르면 지운다
  const sayNote = h('p', { class: 'say-note', 'aria-live': 'polite' });
  const listenTo = async (urls) => {
    sayNote.replaceChildren();
    const how = await playList(urls);
    if (gen !== sayGen) return how;
    if (how === 'error') sayNote.replaceChildren('음성을 불러오지 못했습니다. 다시 눌러 주세요.', en('Couldn’t load the sound. Please tap again.'));
    return how;
  };
  let cancelRec = () => {};
  const listen = h('div', { class: 'listen' },
    h('button', { type: 'button', class: 'hear', onclick: () => { cancelRec(); listenTo([audio.normal]); } },
      icon('speaker'), '듣기', h('span', { class: 'en', lang: 'en' }, 'Listen')),
    audio.slow ? h('button', { type: 'button', class: 'slow', onclick: () => { cancelRec(); listenTo([audio.slow]); } },
      icon('quiet'), '천천히', h('span', { class: 'en', lang: 'en' }, 'Slower')) : null);
  if (!canRecord) return [sentence, listen, sayNote];
  const slot = h('div', { class: 'rec', 'aria-live': 'polite' });
  let waitId = 0;
  cancelRec = () => {
    waitId += 1;
    if (rec) {
      if (rec.stopping) {
        rec.quiet = true;
      } else {
        clearTimeout(rec.timer);
        rec.recorder.onstop = null;
        if (rec.recorder.state !== 'inactive') { try { rec.recorder.stop(); } catch {} }
        stopStream(rec.stream);
        rec = null;
        if (myUrl) showAfter(false); else showIdle();
      }
    } else if (slot.querySelector('.rec-wait')) {
      if (myUrl) showAfter(false); else showIdle();
    }
  };
  const compare = async () => {
    const how = await listenTo([audio.normal, myUrl]);
    if (gen !== sayGen) return;
    if (how === 'blocked') showAfter(true);
    // 막혔던 뒤 다시 눌러 재생이 됐으면(한 곡을 불러오지 못한 error 포함) 「다시 녹음」이 있는 보통 화면으로 되돌린다.
    // 불러오지 못했다는 안내(sayNote)는 그대로 남는다. 다른 차례가 끼어든 stopped는 그 차례의 화면을 덮지 않는다
    else if ((how === 'ok' || how === 'error') && slot.querySelector('.rec-again.blocked')) showAfter(false);
  };
  const recordButton = (label, enLabel) => h('button', { type: 'button', class: 'rec-go', onclick: start }, icon('mic'), label, h('span', { class: 'en', lang: 'en' }, enLabel));
  const note = () => h('p', { class: 'rec-note' }, '녹음은 이 기기 밖으로 전송되지 않습니다', en('Your recording stays on this device.'));
  function showIdle() { slot.replaceChildren(recordButton('내 목소리로 말해 보기', 'Say it yourself'), note()); }
  // 비교한 뒤: 무엇을 이어 들려주는지 한 줄로 알리고, 단추 둘을 나란히 둔다(듣기와 천천히 줄과 같은 두 칸)
  function showAfter(blocked) {
    const keepFocus = typeof document !== 'undefined' && document.activeElement != null && typeof slot.contains === 'function' && slot.contains(document.activeElement);
    const primaryBtn = blocked
      ? h('button', { type: 'button', class: 'rec-go', onclick: compare },
        icon('speaker'), '비교해 듣기', h('span', { class: 'en', lang: 'en' }, 'Play both'))
      : h('button', { type: 'button', class: 'rec-go', onclick: compare }, icon('speaker'), '모두 다시 듣기', h('span', { class: 'en', lang: 'en' }, 'Play both again'));
    slot.replaceChildren(
      h('p', { class: 'rec-what' }, '들려 드린 발음 다음에 내 목소리가 이어서 재생됩니다', en('Sample audio first, then yours.')),
      h('div', { class: `rec-again${blocked ? ' blocked' : ''}` },
        primaryBtn,
        blocked ? null : h('button', { type: 'button', class: 'slow', onclick: start }, icon('mic'), '다시 녹음', h('span', { class: 'en', lang: 'en' }, 'Record again'))),
      note());
    if (keepFocus && typeof primaryBtn.focus === 'function') primaryBtn.focus();
  }
  async function start() {
    if (gen !== sayGen) return;
    const myWait = ++waitId;
    const prevFocused = typeof document !== 'undefined' && document.activeElement != null && typeof slot.contains === 'function' && slot.contains(document.activeElement) ? document.activeElement : null;
    stopPlay();
    sayNote.replaceChildren();
    const wait = h('p', { class: 'rec-wait' }, '마이크 권한 승인을 기다리고 있습니다', en('Waiting for microphone permission.'));
    slot.replaceChildren(wait);
    // 허락 창을 천천히 읽는 손님이 많다. 시간이 지나도 기다림을 거두지 않고, 5초 뒤에 한 줄만 덧붙인다
    const hint = setTimeout(() => {
      if (gen === sayGen && myWait === waitId && wait.isConnected) wait.after(h('p', { class: 'rec-hint' }, '앱 내 녹음이 지원되지 않으면 듣기만 진행할 수 있습니다', en('If recording doesn’t work in this app, just listen.')));
    }, 5000);
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      clearTimeout(hint);
      if (gen !== sayGen || myWait !== waitId) return;
      slot.replaceChildren(h('p', { class: 'rec-denied' }, '이 앱에서는 녹음할 수 없습니다. 듣기 기능은 그대로 이용할 수 있습니다', en('Recording isn’t available here. Listening still works.')));
      return;
    }
    clearTimeout(hint);
    // 허락이 늦게 왔는데 이미 다음 문제로 갔거나 듣기를 눌렀으면 마이크를 곧바로 닫고 녹음하지 않는다
    if (gen !== sayGen || myWait !== waitId) { stopStream(stream); return; }
    const type = recType();
    let recorder;
    try { recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined); } catch {
      stopStream(stream);
      slot.replaceChildren(h('p', { class: 'rec-denied' }, '이 앱에서는 녹음할 수 없습니다. 듣기 기능은 그대로 이용할 수 있습니다', en('Recording isn’t available here. Listening still works.')));
      return;
    }
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    recorder.onstop = () => {
      stopStream(stream);
      const quiet = Boolean(rec && rec.recorder === recorder && rec.quiet);
      if (rec && rec.recorder === recorder) { clearTimeout(rec.timer); rec = null; }
      if (gen !== sayGen) return;
      releaseMyUrl();
      myUrl = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType || type || 'audio/webm' }));
      showAfter(false);
      if (!quiet) compare();
    };
    // 녹음이 실제로 시작된 뒤에만 「멈추기」와 6초 타이머를 건다. 시작이 실패하면 마이크를 곧바로 닫는다
    try { recorder.start(); } catch {
      recorder.onstop = null;
      stopStream(stream);
      slot.replaceChildren(h('p', { class: 'rec-denied' }, '이 앱에서는 녹음할 수 없습니다. 듣기 기능은 그대로 이용할 수 있습니다', en('Recording isn’t available here. Listening still works.')));
      return;
    }
    const stop = () => {
      if (rec && rec.recorder === recorder) { clearTimeout(rec.timer); rec.stopping = true; }
      if (recorder.state !== 'inactive') recorder.stop();
      stopStream(stream);
    };
    const bar = h('span', { class: 'rec-bar', role: 'status', 'aria-label': '녹음 중, 6초 뒤에 자동으로 멈춥니다' }, h('i', { style: `animation-duration:${REC_MAX}ms` }));
    const stopBtn = h('button', { type: 'button', class: 'rec-go on', onclick: stop }, icon('stop'), '멈추기', h('span', { class: 'en', lang: 'en' }, 'Stop'));
    slot.replaceChildren(stopBtn, bar, note());
    const cur = typeof document !== 'undefined' ? document.activeElement : null;
    const stillWaiting = !cur || cur === document.body || cur === prevFocused || (typeof slot.contains === 'function' && slot.contains(cur));
    if (prevFocused && stillWaiting && typeof stopBtn.focus === 'function') stopBtn.focus();
    rec = { recorder, stream, timer: setTimeout(stop, REC_MAX) };
  }
  showIdle();
  return [sentence, listen, sayNote, slot];
}

let items = [];
let byId = new Map();
let store;
let state;
let today;

function top(day, index) {
  const done = day ? day.a.filter((x) => x !== null).length : 3;
  return h('header', { class: 'top' },
    h('a', { class: 'brand', href: '/korean/' },
      h('img', { src: './assets/brand/synk-master-dark.svg', alt: 'SYNK', height: '20' }),
      h('span', { class: 'brand-sub' }, 'LAB'),
      h('small', {}, '하루 3문제')),
    h('div', { class: 'steps', 'aria-label': `세 문제 가운데 ${Math.min(done + (index === null ? 0 : 1), 3)}번째` },
      [0, 1, 2].map((i) => h('i', { class: i < done ? 'on' : i === index ? 'now' : '' })),
      h('b', { 'aria-hidden': 'true' }, `${Math.min(done + (index === null ? 0 : 1), 3)}/3`)));
}

function questionHead(item, q) {
  const head = [];
  if (q.review === 'recheck') {
    // 다시 맞힌 말을 3일 뒤 한 번 더 확인한다
    const [koWay, enWay] = NEW_WAY[q.format];
    head.push(h('p', { class: 'again-note' }, `3일 뒤 다시 확인. ${koWay}`, en(`3-day check. ${enWay}`)));
  } else if (q.review) {
    const yesterday = q.review === 'yesterday';
    const [koWay, enWay] = NEW_WAY[q.format];
    head.push(h('p', { class: 'again-note' }, `${yesterday ? '어제' : '지난번에'} 놓친 표현입니다. ${koWay}`,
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
      : h('p', { class: 'literal' }, '글자 그대로의 뜻이 아닙니다.', en('It doesn’t mean what the words say.')));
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
  me?.did({ act: 'answer', thing: `ko.idiom.${item.id}`, result: opt.correct ? 'right' : 'wrong' });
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
      ? h('p', { class: 'verdict ok' }, '정답입니다', en('Nice, that’s right.'))
      : h('p', { class: 'verdict no' }, '괜찮습니다. 다른 방식으로 곧 다시 나옵니다', en('No worries. It comes back soon, asked a new way.')),
    h('p', { class: 'eq' }, item.idiom, h('span', {}, ` = ${item.answer}`)),
    h('span', { class: 'lbl' }, '사전 뜻 ', h('span', { lang: 'en' }, 'Dictionary')),
    h('p', { class: 'dict' }, item.dict.sense),
    h('span', { class: 'lbl' }, '이렇게 사용합니다 ', h('span', { lang: 'en' }, 'Example')),
    h('p', { class: 'ex' }, exampleParts(item.example.ko).map((p) => (p.key ? h('b', {}, p.text) : p.text))),
    h('span', { class: 'lbl' }, '따라 말하기 ', h('span', { lang: 'en' }, 'Say it')),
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
  if (n === 3) return ['3문제 모두 맞혔습니다. 오늘 도장을 찍었습니다.', en('All three right. Today’s stamp is in.')];
  if (n === 0) return ['오늘은 3문제 모두 까다로웠지만 도장은 찍었습니다.', en('All three were tricky. You still got today’s stamp.')];
  return [`3개 중 ${n}개 맞혔습니다. 오늘 도장을 찍었습니다.`, en(`You got ${n} of 3. Today’s stamp is in.`)];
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
    '친구에게 공유하기', h('span', { class: 'en', lang: 'en' }, 'Send to a friend'));
  // 성취 카드(PNG): 이 브라우저에서만 그린다. 서버로 보내지 않는다
  const cardModel = buildShareCardModel({
    score: n, run, week,
    learned: day.q.map((q) => { const item = byId.get(q.id); return { idiom: item.idiom, meaning: item.answer }; }),
  });
  const cardBtn = h('button', { type: 'button', class: 'secondary', onclick: () => saveCard(cardModel, shareNote, cardBtn) },
    '성취 카드 저장하기', h('span', { class: 'en', lang: 'en' }, 'Save achievement card'));
  const section = h('section', { class: 'done' },
    h('h1', {}, '오늘의 3문제 완료'),
    h('p', { class: 'score' }, ...scoreLine(n)),
    h('div', { class: 'card' },
      h('div', { class: 'card-head' },
        h('h2', {}, '최근 7일 도장'),
        run >= 2
          ? h('p', {}, `${run}일 연속 학습 중`, ' ', h('span', { class: 'en', lang: 'en' }, `${run}-day streak`))
          : h('p', {}, `도장 ${stamps}개`, ' ', h('span', { class: 'en', lang: 'en' }, `${stamps} ${stamps === 1 ? 'stamp' : 'stamps'} in the last 7 days`))),
      h('ol', { class: 'week', 'aria-label': '최근 7일 도장' },
        week.map((d) => h('li', {
          class: `${d.done ? 'stamp' : ''}${d.today ? ' today' : ''}`,
          'aria-label': `${d.today ? '오늘, ' : ''}${WEEKDAY[d.weekday]}요일 ${d.day}일, ${d.done ? '도장 있음' : '도장 없음'}`,
        }, h('span', { 'aria-hidden': 'true' }, WEEKDAY[d.weekday]),
        h('span', { class: 'tile', 'aria-hidden': 'true' }, d.day),
        d.today ? h('b', { 'aria-hidden': 'true' }, '오늘') : h('span', { 'aria-hidden': 'true' }, ' '))))),
    (() => {
      const endNote = h('p', { class: 'say-note', 'aria-live': 'polite' });
      const endGen = sayGen;
      const playEnd = async (url) => {
        endNote.replaceChildren();
        const how = await playList([url]);
        if (endGen !== sayGen) return;
        if (how === 'error') endNote.replaceChildren('음성을 불러오지 못했습니다. 다시 눌러 주세요.', en('Couldn’t load the sound. Please tap again.'));
      };
      return h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', {}, '오늘 배운 관용구 3개', en('Today’s three idioms'))),
        h('ul', { class: 'learned' },
          day.q.map((q, i) => {
            const item = byId.get(q.id);
            const audio = item.example.audio;
            return h('li', {},
              audio && audio.normal ? h('button', { type: 'button', class: 'mini', 'aria-label': `「${item.example.say}」 듣기`, onclick: () => playEnd(audio.normal) }, icon('speaker'), '듣기') : null,
              h('span', { class: 'w' }, item.idiom),
              h('span', { class: 'm' }, item.answer),
              day.a[i] === false ? h('span', { class: 'again' }, '곧 다시 출제됩니다') : null);
          })),
        endNote);
    })(),
    shareBtn,
    cardBtn,
    shareNote,
    h('p', { class: 'tomorrow' }, '내일 새로운 3문제가 열립니다', en('Three new ones tomorrow.')),
    // 이어서 해 볼 토픽 공부. 말은 적지 않는다: 적으면 그 앱이 한국어로 굳고, 비우면 그분 기기의 말로 열린다
    h('a', { class: 'secondary', href: '/level/?from=idiom-daily' },
      '토픽 4급 공부 먼저 해 보기', h('span', { class: 'en', lang: 'en' }, 'Try TOPIK 4 prep')),
    store.ok ? null : h('p', { class: 'note' }, '이 브라우저는 기록 저장이 제한되어 있습니다. 문제는 그대로 풀 수 있습니다.', en('This browser can’t save your stamps.')),
    h('p', { class: 'note' }, '뜻과 예문은 표준국어대사전을 기준으로 작성했습니다. 기록은 이 기기에만 저장됩니다.'));
  app.replaceChildren(top(null, null), section);
  window.scrollTo(0, 0);
}

async function share(n, note, btn) {
  const url = location.origin + location.pathname;
  const text = n > 0 ? `오늘의 한국어 관용구 3문제 중 ${n}개 맞혔습니다. 같이 풀어 보세요!` : '오늘의 한국어 관용구 3문제를 풀었습니다. 1분이면 끝납니다, 같이 풀어 보세요!';
  if (navigator.share) {
    try { await navigator.share({ title: '하루 3문제 관용구', text, url }); return; } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    note.textContent = '주소를 복사했습니다. 메신저에 붙여 넣어 공유하세요.';
  } catch {
    note.textContent = '아래 주소를 길게 눌러 복사하세요.';
    if (!btn.nextElementSibling?.classList.contains('copy-box')) {
      const box = h('input', { class: 'copy-box', readonly: true, value: url, 'aria-label': '이 페이지 주소' });
      note.after(box);
      box.select();
    }
  }
}

let cardBusy = false;
async function saveCard(model, note, btn) {
  if (cardBusy) return;
  cardBusy = true;
  btn.setAttribute('aria-disabled', 'true');
  note.replaceChildren();
  const out = await downloadShareCard(model, { doc: document, nav: navigator, win: window });
  if (out === 'shared') note.replaceChildren('성취 카드를 공유했습니다.', en('Achievement card shared.'));
  else if (out === 'saved') note.replaceChildren('성취 카드(PNG)를 저장했습니다.', en('Achievement card saved.'));
  else if (out === 'failed') note.replaceChildren('이 브라우저에서는 카드 이미지를 저장하지 못했습니다.', en('Could not save the card image here.'));
  cardBusy = false;
  btn.removeAttribute('aria-disabled');
}

function fail() {
  app.replaceChildren(top(null, null), h('section', { class: 'done' },
    h('h1', {}, '문제를 불러오지 못했습니다'),
    h('p', { class: 'score' }, '인터넷 연결을 확인한 뒤 다시 시도하세요.', en('Please check your connection and try again.')),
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
