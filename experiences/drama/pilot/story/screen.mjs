// 2화 「동아리 박람회」부터 5화 「봄 축제」까지의 흐름(장 261215-LIFE-seoul-drama-ep2-play, 261217-LIFE-seoul-drama-ep3-play, 261219-LIFE-seoul-drama-ep4-5-play).
// 주소가 ?ep=s1e02부터 ?ep=s1e05까지일 때만 pilot.mjs가 받는다.
//   여는 차례   강의(world-lesson-<화>.json) → 이야기 통로(부모 창의 SYNKStoryHost)의 open() → 첫 화면 → 열린 장면부터 마지막 장면까지 → 끝 화면.
//               장면 수는 화마다 lesson-shape.mjs의 EPISODES가 정한다(2화와 3화 다섯, 4화 여섯, 5화 여덟).
//               강의를 먼저 받는다. open()은 기록을 쓰므로, 강의를 못 받은 판이 시작한 것으로 남지 않게 한다.
//   같이 쓰는 것 녹음과 동의, 판정, 되묻기, 스스로 확인, 다시 하기의 결과, 새 대사 화면은 1화 함수(ctx)를 그대로 부른다. 새 판정기와 문항 선택기는 없다.
//   여기서 하는 것 줄 일곱 꼴(상대, 나, 일부러 틀린 내 말, 지문, 화면 글, 고르기, 조각)을 차례로 그리고, 장면이 끝날 때마다 자리를 저장하고, 마지막 장면의 줄을 고른다.
//               줄은 보이기 바로 앞에 편다(flow.mjs itemFor): 장면 가운데서 바뀐 값(5화의 합격, 고른 후보)이 다음 줄에 바로 든다.
//   화마다 다른 것 아래 PLAYS 한 줄과 words.mjs의 EPISODE_WORDS뿐이다. 오디션, 지원서, 합격 전화, 방, 멤버 색이 있는지는 강의의 줄이 정한다.
//   5화의 합격 뒤 기록 통로의 문 넷(pass, roomInvite, roomDone, memberColor)은 저장이 끝나야 다음으로 간다. 막히면 그 자리에 멈추고 다시 저장하게 하며
//               건너뛰지 않는다. 문은 같은 값으로 다시 불러도 되는 꼴이라, 이어 하기로 6~8번 장면에 다시 들어와도 그대로 부른다(experiences/drama/qa/4화5화재생-20261219/계약.md 3절).
// 지키는 것:
//  · 저장은 부모 창이 한다. 답이 account나 device일 때만 저장했다고 말하고, 저장이 안 돼도 이야기는 이어 간다.
//  · 학생의 이름과 나라는 화면에 그릴 때만 쓴다. 저장하거나 밖으로 보내지 않는다.
//  · 소리와 사진은 아직 없을 수 있다(null). 소리가 없으면 글과 뜻을 보고 눌러 넘기고, 사진이 없으면 앞 사진을 그대로 둔다.
//  · 다른 파일은 정적 import, import('…'), new URL('…', import.meta.url) 세 꼴로만 부른다(공개 빌드가 주소를 바꾼다).
import { BRIDGES, breakLines, cellKey, endsFormal, fillLine, innerLine, itemFor, lineToRetry, newLineItem, pickNewLines, promptOf, rawLines, readMs, roomModel, sceneLines, screensOf, spokenLines, stillAt, stillBefore, timeScreens } from './flow.mjs';
import { sceneCount } from './lesson-shape.mjs';
import { byWord, createLayer, createShots } from './views.mjs';
import { wordsOf } from './words.mjs';

// 화마다 한 줄. n은 화 번호, presentations는 한 판의 보임 수(이야기 장면의 내 줄 + 다시 하기 1 + 처음 보는 대사 2), lesson은 강의를 받는 길이다.
// 강의 주소는 글자 그대로 적는다: 개발 서버와 공개 빌드가 이 줄에서 파일 이름을 읽는다.
const PLAYS = {
  s1e02: { n: 2, presentations: 16, lesson: () => fetch('world-lesson-s1e02.json', { cache: 'no-cache' }) },
  s1e03: { n: 3, presentations: 11, lesson: () => fetch('world-lesson-s1e03.json', { cache: 'no-cache' }) },
  s1e04: { n: 4, presentations: 12, lesson: () => fetch('world-lesson-s1e04.json', { cache: 'no-cache' }) },
  s1e05: { n: 5, presentations: 17, lesson: () => fetch('world-lesson-s1e05.json', { cache: 'no-cache' }) },
};
const INTERPRETER = 3;        // 오디션에서 뜻 보기를 누를 수 있는 횟수(공고의 「통역 세 번」). 저장하지 않는다
const RETRY = new Set(['불러오는중', '읽지못함', '저장못함']);
const PACED = new Set(['chat', 'unread']);                 // 말이 하나씩 도착하는 휴대폰 화면
const ON_PHONE = new Set(['chat', 'unread', 'call', 'room']); // 휴대폰 위의 화면 글
// 방(5화)에 이어지는 줄: 방의 말과 방에서 하는 내 답. 이 줄들 사이에서는 휴대폰을 내려놓지 않고 「다음으로」도 묻지 않는다.
const inRoom = (x) => !!x && ((x.type === 'screen' && x.view === 'room') || (x.type === 'student' && x.room === true));
// 높이가 낮은 화면(667 아래)에서는 내 차례 판이 방을 거의 다 덮는다. 그때는 방의 말을 다 읽고 넘어가게 한 번 묻는다
const short = () => (globalThis.innerHeight ?? 900) < 660;

// 이야기가 다른 화면으로 넘어갔거나 멈췄다. 흐름을 접는 신호일 뿐 오류가 아니다.
class Halted extends Error {}

function storyHost(ep) {
  try {
    if (window.parent !== window && window.parent.location.origin === location.origin) {
      const host = window.parent.SYNKStoryHost;
      if (host?.ep === ep && typeof host.open === 'function') return host;
    }
  } catch { /* 다른 출처: 저장할 곳이 없다 */ }
  return null;
}

// 스타일 하나를 붙이고 다 받을 때까지 기다린다. must면 못 받았을 때 던진다(지원서는 겉 없이 띄우지 않는다).
function stylesheet(href, { must = false } = {}) {
  return new Promise((res, rej) => {
    if (document.querySelector(`link[data-story="${CSS.escape(href)}"]`)) return res();
    const link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = href; link.dataset.story = href;
    link.onload = () => res();
    link.onerror = () => { if (must) { link.remove(); rej(new Error('style')); } else res(); };
    document.head.append(link);
  });
}

export async function start(ctx) {
  const { ep, S, W, ui, h, tx, anim, panel, cardIn, subs, stageMode, slate, hideSlate, hideMic, orbMode, newScope, isScopeActive, sleep, choose, setProg, showTag, playUrl, followCues, soundBtn, mineBtn, takeById,
    line, meaningOf, meaningLang, syncDock, studentTurn, retakeResult, runTransfer, pickNote, coachSay, endingFix, planRevisit, newAttemptState, findDramaHost, openTrail, worldAnalysis, updateChip, reduceMotion } = ctx;
  const episode = PLAYS[ep], TAG = `EP.0${episode.n}`, texts = wordsOf(ep), SCENES = sceneCount(ep);
  const words = () => texts[S.lang];
  const T = (v) => v?.[S.lang] ?? v?.en ?? '';

  await stylesheet(new URL('./story.css', import.meta.url).href);
  document.body.classList.add('story');
  document.body.dataset.ep = ep;                       // 4화부터의 겉만 다르게 둘 때 쓴다(story.css)

  const at = { scene: 1, done: 0, phase: 'intro' };   // 위 띠가 읽는 자리
  // door와 bridge는 5화의 합격(통로 pass())이 정한다. picked는 고친 대사 고르기에서 고른 후보다(고르기 줄 id → 후보). 셋 다 저장하지 않는다.
  const run = { scene: 1, dream: 'idol', door: null, bridge: undefined, picked: {}, call: null, application: null, student: { name: null, nameEn: null, from: null } };
  const interp = { left: 0, open: new Set(), heard: null };
  let lesson = null, reveals = {}, host = null, audition = null;   // audition은 오디션 장면의 번호다. 오디션이 없는 화(3화부터)에서는 늘 null이다
  let caption = null, poster = null, sheet = null;     // 언어를 바꿀 때 그 자리에서 다시 그릴 것: 지문, 첫 화면 표지, 지원서
  let toldSilent = false, current = null;               // current: 지금 도는 장면(방 장면의 마지막 줄을 안다)
  // 줄을 펴는 값. 꿈은 합격 뒤에는 문이고, 학생 칸(방의 답)도 그 문으로 고른다.
  const where = () => {
    const dream = run.door ?? run.dream;
    return { dream, team: run.application?.team ?? 'rivet', student: run.student, picked: run.picked, bridge: run.bridge, cell: cellKey({ dream, application: run.application }) };
  };

  const shots = createShots({ h, anim, stage: ui.stage });
  const layer = createLayer({ h, anim, app: ui.app, before: ui.slate, lang: () => S.lang, home: () => S.home, words });

  /* ── 자판 ── */
  // 자판으로 쓰는 학생은 판이 바뀔 때마다 그 판의 주 단추로 초점을 옮긴다(주 단추가 없는 내 차례에는 음성 구). 손가락이나 마우스로 쓰면 옮기지 않는다.
  let byKey = false;
  document.addEventListener('keydown', () => { byKey = true; }, true);
  document.addEventListener('pointerdown', () => { byKey = false; }, true);
  const usable = (el) => !!el && el !== document.body && el.isConnected && !el.disabled && el.getClientRects().length > 0;
  function focus() {
    ui.panel.classList.toggle('bare', !!ui.panel.querySelector(':scope > .go-row'));
    if (!byKey) return;
    queueMicrotask(() => {
      if (ui.dialog.open || sheet || usable(document.activeElement)) return;
      const next = ui.panel.querySelector('.pill:not(:disabled)')
        ?? (!ui.mic.hidden && S.orbAction && !ui.orbBtn.disabled ? ui.orbBtn : ui.panel.querySelector('button:not(:disabled), a[href]'));
      next?.focus({ preventScroll: true });
    });
  }
  // 지금 판만 다시 그린다. 밀어 둔 자리와 누르던 단추의 초점을 지킨다.
  function repaint() {
    const on = ui.panel.contains(document.activeElement) ? document.activeElement.dataset.go : null, top = ui.panel.scrollTop;
    S.redraw?.();
    ui.panel.scrollTop = top;
    if (on) (ui.panel.querySelector(`[data-go="${on}"]:not(:disabled)`) ?? ui.panel.querySelector('.pill:not(:disabled)'))?.focus({ preventScroll: true });
  }

  /* ── 단추와 판 조각 ── */
  const button = (cls, go, label, click) => h('button', { type: 'button', class: cls, data: { go }, on: { click } }, label);
  const goRow = (...kids) => h('div', { class: 'go-row' }, kids);
  const next = (s) => choose(s, (go) => [goRow(button('pill', 'next', tx('next'), () => go('next')))]);
  const waiting = (text) => h('div', { class: 'wait', role: 'status' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), text);
  // 내 길로: 통로가 있으면 이 창을 닫고, 없으면 나의 서울 드라마로 가는 링크다.
  function road(cls, link = !host) {
    if (link) return h('a', { class: cls, data: { go: 'road' }, href: '../?seoul=road', target: '_top' }, tx('toRoad'));
    return button(cls, 'road', tx('toRoad'), leave);
  }
  function leave() { try { host.road(); } catch { changed(); } }

  /* ── 차례의 테두리 ── */
  function step(name = 'story') {
    const s = newScope();
    S.step = name; S.render = null; S.redraw = null;
    caption = null;
    mark(null);
    return s;
  }
  const check = (s) => { if (!isScopeActive(s)) throw new Halted(); };
  // 전화 너머로 들리는 말(call)이면 자막의 이름 옆에 통화 중이라고, 유리벽 너머의 말(far, 4화)이면 「유리벽 너머」라고 적는다(story.css의 .who).
  // 자막은 1화 함수(subs)가 그리므로 글은 자막 자리에 달아 둔다.
  function mark(kind) {
    delete ui.subs.dataset.call; delete ui.subs.dataset.far;
    ui.subs.style.removeProperty('--call'); ui.subs.style.removeProperty('--far');
    if (kind === 'call') { ui.subs.dataset.call = ''; ui.subs.style.setProperty('--call', JSON.stringify(words().onCall)); }
    if (kind === 'far') { ui.subs.dataset.far = ''; ui.subs.style.setProperty('--far', JSON.stringify(words().far)); }
  }
  // 위 띠의 회차 표: 보이는 글은 「2화 1차 오디션」처럼 화면 말로, 시험이 읽는 영문 꼬리표는 data-tag로(pilot.mjs showTag).
  function paintTag() {
    const name = at.phase === 'intro' ? T(lesson?.title) : at.phase === 'wrap' ? tx('wrapTitle') : T(lesson?.scenes?.[at.scene - 1]?.title);
    showTag(at.phase === 'intro' ? TAG : at.phase === 'wrap' ? `${TAG} Today` : `${TAG} Scene ${at.scene}`, tx('epNo', episode.n), name);
  }
  function paintTop() {
    paintTag();
    setProg(at.phase === 'wrap' ? SCENES : at.phase === 'intro' ? run.scene - 1 : at.scene - 1 + at.done);
  }
  // 첫 화면의 표지. 언어를 바꾸면 그대로 다시 그린다.
  function cover(draw) {
    poster = draw;
    ui.app.classList.toggle('opening', !!draw);
    if (draw) draw(); else hideSlate();
  }
  function dropSheet() { sheet?.control?.떼기(); sheet?.el.remove(); sheet = null; }

  /* ── 멈춤 ── */
  // 시작하지 못했거나 계정이 바뀌었다. 까닭 한 줄과 갈 곳만 둔다.
  function stop(text, { retry = null, link = !host } = {}) {
    const s = step('story-stop');
    cover(null); dropSheet(); layer.clear(); subs(null); hideMic(); stageMode('still');
    if (lesson && !shots.shown) void shots.show(stillBefore(lesson, where(), 1));
    const draw = () => panel(h('div', { class: 'block' }, h('p', { class: 'lead strong' }, text()), h('div', { class: 'row main' },
      retry ? button('pill', 'retry', tx('retry'), () => { if (isScopeActive(s)) retry(); }) : null, road(retry ? 'ghost' : 'pill', link))));
    draw();
    S.redraw = draw;
  }
  const changed = () => stop(() => words().stop.계정바뀜, { link: true });
  // 통로를 부른다. 계정이 바뀌었으면 어디서 부르든 멈춘다. 그 밖의 던짐은 답이 없는 것(null)이다.
  async function toHost(fn) {
    try { return await fn(); } catch (error) {
      if (error?.code !== 'ACCOUNT_CHANGED') return null;
      changed();
      throw new Halted();
    }
  }

  /* ── pilot.mjs가 부르는 것 ── */
  const attempts = new Map();
  const auditioning = (c) => at.scene === audition && c?.phase === 'scene';
  const story = {
    cells: SCENES,
    item: null,                                        // 지금 하는 처음 보는 대사(runTransfer('story'))
    phase(name) { at.phase = name === 'intro' || name === 'wrap' ? name : 'scene'; paintTop(); },
    focus,
    attempts(id) { if (!attempts.has(id)) attempts.set(id, newAttemptState()); return attempts.get(id); },
    reveal: (id) => reveals[id] ?? null,
    // 방의 답(5화)에서는 받는 멤버가 방에 글 말풍선으로 되묻는다. 자막을 띄우지 않으라고 quiet를 단다.
    reask(item, idx) {
      const who = item.reaskBy, r = lesson.reasks[who]?.[idx];
      if (!r) return null;
      if (!item.room) return { ...r, who: lesson.speakers[who].label };
      // 「한 번 더」 장면에서 방 줄을 다시 하면 방 화면이 없다. 그때는 다른 줄처럼 자막으로 되묻는다
      return { ...r, audio: null, who: lesson.members?.[where().team]?.[item.from]?.name?.en ?? who, quiet: layer.roomAsk(item.from, r.text) };
    },
    hides: (item, c) => auditioning(c) && !interp.open.has(item.id),
    // 오디션에서 내 차례: 뜻 보기. 누르면 방금 들은 말과 내 대사의 뜻이 함께 보이고 한 번을 쓴다.
    aux: (item, c) => (auditioning(c) && !interp.open.has(item.id) ? interpreter([item.id, interp.heard?.id], repaint) : null),
    extra(item, c) {
      // 부르는 말이 달랐거나 안 들렸으면(5화 방) 다시 말하는 칸에 무엇이라고 부를지 보인다. 맞게 부르면 사라진다
      const note = c?.phase === 'scene' ? S.lines.get(item.id)?.last?.obs?.note : null;
      if (note?.kind === 'call-wrong' || note?.kind === 'call-unheard') return [h('p', { class: 'call-note', role: 'status' }, noteLines(note)[0])];
      const heard = auditioning(c) && interp.open.has(item.id) ? interp.heard : null;
      return heard ? [h('div', { class: 'heard-now' }, h('p', { class: 'eyebrow' }, words().justHeard), h('p', { class: 'ko', lang: 'ko' }, heard.text), h('p', { class: 'mean', lang: meaningLang(heard) }, meaningOf(heard)))] : [];
    },
    noteLines,
    retake() {}, afterRetake() {}, finish() {},        // 다시 하기와 새 대사가 시작될 때마다 다음 차례로 바꿔 둔다
    relabel,
    text: {
      get practiceHint() { return words().goalHint; },
      get next() { return tx('next'); },
      get itemTitle() { return story.fresh ? words().newTitle : words().againTitle; },
      get itemDone() { return tx('next'); },
      get itemReadAlong() { return words().itemReadAlong; },
      get hintBody() { return words().itemHint; },
      get transferPass() { return words().itemPass; },
      get transferMissing() { return words().itemMissing; },
    },
    fresh: false,
  };
  S.story = story;

  // 말끝 노트는 그 줄이 바라는 꼴로 가른다: 친구에게 하는 줄은 「요」를 빼고, 모범에 「-습니다」가 있는 줄은 둘 다 맞다고 하고, 그 밖에는 「요」를 붙인다.
  const modelNow = () => (story.item ? reveals[story.item.id] : S.boot.lesson.scene.find((x) => x.id === S.retake?.lineId))?.text;
  const endingKind = (note) => (note.want === 'plain' ? 'plain' : endsFormal(modelNow()) ? 'formal' : 'polite');
  // [안내 한 줄, 굵은 둘째 줄]. 지금 다시 하는 줄이나 처음 보는 대사에 준 노트다.
  function noteLines(note) {
    if (note.kind === 'ending') return [words()[{ plain: 'notePlain', formal: 'noteFormal', polite: 'notePolite' }[endingKind(note)]], endingFix(note) || tx('noteEndingFix')];
    if (note.kind === 'length') return [tx('noteLength'), tx('noteLengthFix')];
    if (note.kind === 'call-wrong') return [tx('noteCallWrong', note.got, note.want), tx('noteEndingFix')];
    if (note.kind === 'call-unheard') return [tx('noteCallUnheard', note.want), tx('noteEndingFix')];
    return [tx('noteMissing', note.word || '…'), tx('noteMissingFix')];
  }
  // 화면 언어를 바꿨다. 이야기를 다시 돌리지 않고 떠 있는 글만 그 자리에서 바꾼다.
  function relabel() {
    paintTag();
    caption?.(); poster?.();
    if ('call' in ui.subs.dataset) mark('call');
    if ('far' in ui.subs.dataset) mark('far');
    layer.relabel(lesson?.speakers);
    sheet?.control?.언어바꾸기(S.lang);
    if (S.rec || S.micWait || S.upload || ['transfer', 'take2-done'].includes(S.step)) return;   // 뒤의 둘은 pilot.mjs가 다시 그린다
    repaint();
  }

  /* ── 뜻 보기 ── */
  function interpreter(ids, after) {
    if (interp.left <= 0) return h('span', { class: 'fine', data: { go: 'interp-none' } }, words().noneLeft);
    return button('ghost', 'interp', [words().showMeaning, h('span', { class: 'left' }, words().left(interp.left))], () => {
      if (interp.left <= 0) return;
      interp.left -= 1;
      for (const id of ids) if (id) interp.open.add(id);
      after();
    });
  }

  /* ── 줄: 상대 ── */
  async function hear(item) {
    if (item.skip) return;                              // 통로가 갈 방향을 주지 않은 다리 줄(5화)
    const s = step();
    // 합격 전화(5화): 이 줄이 보일 때 적기 시작하고, 줄이 끝나면 저장이 끝났는지 본다.
    const passing = item.event === 'pass' ? toHost(() => host.pass()) : null;
    passing?.catch(() => {});
    const who = lesson.speakers[item.speaker].label;
    const masked = () => at.scene === audition && !interp.open.has(item.id);
    const mean = (cue) => (masked() ? '' : meaningOf(cue));
    if (at.scene === audition) interp.heard = item;
    mark(item.phone === true ? 'call' : item.far === true ? 'far' : null);
    if (item.hometown && run.student.from) layer.form(item.hometown, run.student.from, S.lang);
    stageMode('still'); S.cardKey = null;
    const screens = (item.cues?.length ? item.cues : screensOf(item)).map((x) => ({ ...x, text: breakLines(x.text) }));
    for (;;) {
      let broken = false;
      if (item.audio) {
        if (await listen(item, { screens, who, mean, masked }, s)) break;
        broken = true;
      }
      // 알아듣기 어려운 말(이모)은 자막으로 옮기지 않는다. 소리가 없을 때만 무슨 일인지 한 줄로 알린다.
      if (item.garbled) { await tell(item.garbled, s); break; }
      if (await read({ item, screens, who, mean, masked, broken }, s) !== 'replay') break;
    }
    subs(null);
    if (item.hometown) layer.clear();
    if (passing) await passed(passing);
  }
  // 소리가 있는 대사: 자막은 소리를 따라 넘어간다. 강의에 시각(cues)이 없으면 소리 길이를 글 길이대로 나눈다. 돌려줌: 끝까지 들었는지.
  async function listen(item, { screens, who, mean, masked }, s) {
    const cues = (item.cues?.length ? screens : timeScreens(screens, NaN)).map((cue) => ({ ...cue }));
    let shown = null;
    if (!item.cues?.length) s.on(ui.voice, 'loadedmetadata', () => timeScreens(screens, ui.voice.duration).forEach((x, i) => { cues[i].at = x.at; }));
    const follow = item.garbled ? null : followCues(cues, ui.voice, 0, who, (cue) => { shown = cue; return mean(cue); });
    const asked = interp.left;
    orbMode('idle', 'Listen');
    if (!item.garbled && masked()) void choose(s, () => [goRow(masked() ? interpreter([item.id], () => { subs(shown.text, meaningOf(shown), who, null, meaningLang(shown)); repaint(); }) : null)]);
    else panel();
    const ok = await playUrl(item.audio, s);
    follow?.stop();
    check(s);
    if (!ok) return false;
    if (follow) await sleep(s, follow.left());
    check(s);
    if (interp.left < asked) { hideMic(); await next(s); check(s); }   // 듣는 동안 뜻을 열었으면 다 읽고 넘긴다
    return true;
  }
  // 소리가 없거나 틀지 못한 대사: 글과 뜻을 띄우고 눌러 넘긴다. 두 줄을 넘으면 화면마다 한 번씩.
  async function read({ item, screens, who, mean, masked, broken }, s) {
    hideMic();
    const tellSilent = broken && !toldSilent;
    if (broken) toldSilent = true;
    for (const [i, part] of screens.entries()) {
      const show = (motion) => subs(part.text, mean(part), who, motion, meaningLang(part));
      show('words');
      const v = await choose(s, (go) => [goRow(
        tellSilent && i === 0 ? h('p', { class: 'fine' }, tx('mediaFail')) : null,
        button('pill', 'next', tx('next'), () => go('next')),
        broken ? button('ghost', 'replay', tx('replay'), () => go('replay')) : null,
        masked() ? interpreter([item.id], () => { show(null); repaint(); }) : null)]);
      check(s);
      if (v === 'replay') return 'replay';
    }
    return 'next';
  }

  /* ── 줄: 지문과 화면 글 ── */
  // 지문은 화면 언어로, 자막 자리에 다른 굵기로 둔다. 읽을 시간이 지나면 저절로 넘어가고, 먼저 눌러 넘길 수도 있다.
  async function tell(text, s, ms = null) {
    hideMic();
    const draw = () => { syncDock(); ui.subs.replaceChildren(h('p', { class: 'told', lang: S.lang }, byWord(h, T(text)))); };
    const pressed = choose(s, (go) => [goRow(button('ghost', 'next', tx('next'), () => go('next')))]);
    draw(); caption = draw;
    anim(ui.subs.firstElementChild, [{ opacity: 0 }, { opacity: 1 }], { duration: 420 });
    await Promise.race([pressed, sleep(s, ms ?? readMs(T(text)))]);
    check(s);
    caption = null; subs(null);
  }
  async function stage(item) {
    const s = step();
    subs(null); stageMode('still');
    if (item.id === 'delete') layer.erase();
    if (item.id === 'blanket') layer.lower();
    if (item.goal) return goal(item, s);
    if (item.caption) { await tell(item.caption, s, item.holdMs); if (!item.inner) return; }
    if (item.inner) return think(item.inner, s);
    panel(); hideMic();
    await sleep(s, item.holdMs ?? 1500);
    check(s);
  }
  // 속말(4화, 5화): 소리 없이 내 줄 자리(자막)에 기울지 않은 가는 글씨로. 지문처럼 읽을 시간이 지나면 넘어가고 먼저 눌러 넘길 수도 있다.
  async function think(mine, s) {
    hideMic();
    const draw = () => { syncDock(); ui.subs.replaceChildren(h('p', { class: 'ko thought', lang: 'ko' }, byWord(h, mine.text)), h('p', { class: 'mean', lang: meaningLang(mine) }, meaningOf(mine))); };
    const pressed = choose(s, (go) => [goRow(button('ghost', 'next', tx('next'), () => go('next')))]);
    draw(); caption = draw;
    anim(ui.subs, [{ opacity: 0 }, { opacity: 1 }], { duration: 420, fill: 'backwards' });
    await Promise.race([pressed, sleep(s, readMs(mine.text) + 1200)]);
    check(s);
    caption = null; subs(null);
  }
  // 시즌 목표(5화): 합격 전화 뒤 처음 보이는 한 줄. 문마다 다른 글이고, 눌러야 넘어간다.
  async function goal(item, s) {
    hideMic();
    const draw = () => { syncDock(); ui.subs.replaceChildren(h('p', { class: 'goal-k' }, words().seasonGoal), h('p', { class: 'told goal', lang: S.lang }, byWord(h, T(item.goalText)))); };
    const pressed = choose(s, (go) => [goRow(button('pill', 'next', tx('next'), () => go('next')))]);
    draw(); caption = draw;
    anim(ui.subs, [{ opacity: 0 }, { opacity: 1 }], { duration: 420, fill: 'backwards' });
    await pressed;
    check(s);
    caption = null; subs(null);
  }
  // 말이 도착하는 휴대폰 화면의 빠르기. 화면을 누르거나 자판을 치면 남은 말이 바로 다 온다.
  function paced(s, hurry) {
    let wake = null;
    const rush = () => { hurry = true; wake?.(); };
    s.on(layer.el, 'click', rush);
    s.on(document, 'keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') rush(); });
    return { hurried: () => hurry, wait: (ms) => new Promise((res) => { wake = res; void sleep(s, ms).then(res); }) };
  }
  async function screen(item, ahead = null) {
    const s = step();
    hideMic(); subs(null); stageMode('still');
    if (item.view === 'inner') {
      const thought = innerLine(item, run.student.from);
      if (!thought) return;                             // 확인된 나라가 아니면 이 한 줄은 없다
      const mine = fillLine(thought, run.student);
      ui.subs.replaceChildren(h('p', { class: 'ko thought', lang: 'ko' }, byWord(h, mine.text)), h('p', { class: 'mean', lang: meaningLang(mine) }, meaningOf(mine)));
      anim(ui.subs, [{ opacity: 0 }, { opacity: 1 }], { duration: 420, fill: 'backwards' });
    } else if (PACED.has(item.view)) {
      // 말이 도착하는 동안에는 단추를 두지 않는다. 화면을 누르거나 자판을 치면 남은 말이 바로 다 온다.
      // 움직임을 줄인 화면에는 말이 한꺼번에 와 있다. 안 읽은 수는 움직임이 아니라 이야기라서 그때도 한 명씩 줄어든다.
      panel();
      const pace = paced(s, item.view === 'chat' && reduceMotion());
      if (item.view === 'chat') await layer.chat(item, lesson.speakers, pace); else await layer.unread(item, pace);
      check(s);
    } else if (item.view === 'room') {
      // 그날 밤의 방(5화): 말 하나가 읽을 틈을 두고 도착한다. 다음 줄도 방이면 단추 없이 이어 가고, 방의 마지막 말 뒤에만 「다음으로」를 묻는다.
      layer.room(item, lesson.members?.[where().team]);
      panel();
      await layer.roomSay(item, paced(s, reduceMotion()));
      check(s);
      if (inRoom(ahead) && !(ahead.type === 'student' && short())) return;
    } else if (item.view === 'call') layer.call(item);
    else if (item.view === 'script') layer.script(item, lesson.speakers);
    else if (item.view === 'notice') layer.notice(item);
    else if (item.view === 'result') layer.result(item);
    else if (item.view === 'postit') layer.postit(fillLine(item.byDream[run.dream], run.student));
    else if (item.view === 'fridge') layer.fridge(item);
    else return;
    await next(s);
    check(s);
    if (item.view === 'inner') subs(null);
  }
  // 두 갈래는 무게가 같다. 무엇을 골라도 다음 줄에서 다시 만나고, 고른 것은 남기지 않는다.
  async function pick(item) {
    const s = step();
    hideMic(); subs(null);
    const id = await choose(s, (go) => [h('div', { class: 'pick', role: 'group', 'aria-label': T(item.question) }, h('p', { class: 'lead strong' }, T(item.question)),
      h('div', { class: 'pick-row' }, item.options.map((o) => button('choice', `pick-${o.id}`, T(o.label), () => go(o.id)))))]);
    check(s);
    for (const x of item.options.find((o) => o.id === id).items) await one(x);
  }

  /* ── 줄: 지원서 ── */
  async function apply() {
    const s = step();
    hideMic(); subs(null); panel(waiting(tx('loading')));
    let paper;
    try {
      [paper] = await Promise.all([import('../../s1/화면조각/지원서.mjs'), stylesheet(new URL('../../s1/화면조각/조각.css', import.meta.url).href, { must: true })]);
    } catch {
      check(s);
      stop(() => words().stop.지원서못받음, { retry: () => location.reload() });   // 자리는 2번 장면 그대로다
      throw new Halted();
    }
    check(s);
    layer.clear(); panel();
    const el = h('div', { class: 'apply-sheet', tabindex: '-1' });
    ui.app.append(el);
    const given = run.application;
    const record = { scenes: [{ id: 's1e01.wrap', at: 1 }], dream: run.dream, call: given?.call ?? run.call, ...(given ? { team: given.team, addr: given.addr } : {}) };
    await new Promise((res) => {
      sheet = { el };
      sheet.control = paper.지원서띄우기(el, {
        저장소: { 읽기: () => record, 쓰기: () => false, 판: () => 0 },
        언어: S.lang,
        보내기: ({ call, picked }) => toHost(() => host.apply({ call, picked })),
        // 낸 화면에 보인 값이 이 판의 팀이다(통로의 답이나, 전에 낸 지원서).
        다음으로: () => { run.application = { ...sheet.control.상태.낸값 }; res(); },
      });
      anim(el, [{ opacity: 0, transform: 'translateY(40px)' }, { opacity: 1, transform: 'none' }], { duration: 420, fill: 'backwards' });
      if (byKey) el.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
      s.signal.addEventListener('abort', () => res(), { once: true });
    });
    check(s);
    dropSheet();
  }

  /* ── 줄: 나 ── */
  const turn = (item, s, opts) => new Promise((res, rej) => { studentTurn(item, s, { ...opts, onDone: (r) => res(r ?? {}) }).then(() => res(null), rej); });
  async function speak(item) {
    if (item.candidates && !item.pickOf) item = await choosePick(item);
    if (item.take) await takeSlate();
    const s = step('scene');
    if (!await turn(item, s, { phase: 'scene' })) throw new Halted();
    if (item.room) layer.roomMine(item);               // 방에서 한 답은 내 말풍선으로 방에 남는다
  }
  // 고친 대사 고르기(5화): 세 후보의 대사와 뜻을 보이고, 누른 후보의 줄(id, 대사, 모범 읽기, 빈칸)로 말한다. 고른 것은 이 판에서만 기억한다.
  async function choosePick(item) {
    const s = step();
    hideMic(); subs(null); S.cardKey = null;
    const asked = choose(s, (go) => [h('div', { class: 'pick lines', role: 'group', 'aria-label': T(item.pick) }, h('p', { class: 'lead strong' }, T(item.pick)), h('p', { class: 'fine' }, words().pickLead),
      h('div', { class: 'pick-row' }, item.candidates.map((c, k) => {
        const mine = fillLine(c, run.student);
        return button('choice line', `pick-${k + 1}`, [h('span', { class: 'ko', lang: 'ko' }, mine.text), h('span', { class: 'mean', lang: meaningLang(mine) }, meaningOf(mine))], () => go(c.id));
      })))]);
    cardIn(`pick:${item.id}`);
    const id = await asked;
    check(s);
    run.picked[item.id] = item.candidates.find((c) => c.id === id);
    S.boot.lesson.scene = spokenLines(lesson, where());
    return itemFor(item, where());
  }
  // 해 보는 30초(4화, 5화): 말하기 전에 슬레이트에 그 표시를 띄운다.
  async function takeSlate() {
    const s = step();
    hideMic(); subs(null); panel();
    slate(words().take, { k: `${TAG} Take`, ms: 1300 });
    await sleep(s, 1700);
    check(s);
    hideSlate();
  }

  /* ── 5화: 합격 뒤에 적는 것 ── */
  // 저장이 끝나야 다음으로 간다. 막히면 그 자리에 멈추고 까닭과 「다시 저장하기」를 둔다(건너뛰지 않는다). first는 이미 보낸 첫 요청이다.
  // 멤버 색의 「이미 고름」과 「배우 문」은 막힌 것이 아니다: 적힌 색이 이미 있거나 고를 색이 없다.
  async function mustSave(what, call, first = null) {
    let pending = first ?? call();
    for (;;) {
      const s = step();
      hideMic(); subs(null);
      if (!await Promise.race([pending.then(() => true, () => true), sleep(s, 400).then(() => false)])) { check(s); panel(waiting(words().saving)); }
      const out = await pending;
      check(s);
      if (out?.ok === true || (what === 'color' && ['이미고름', '배우문'].includes(out?.reason))) return out;
      await choose(s, (go) => {
        const w = words();                              // 화면 언어를 바꾸면 까닭과 단추도 함께 다시 그린다
        return [h('div', { class: 'block' }, h('p', { class: 'lead strong', role: 'alert' }, w.doorFail[what]),
          h('p', { class: 'fine' }, Object.hasOwn(w.saveWhy, out?.reason ?? '') ? w.saveWhy[out.reason] : w.doorLead),
          h('div', { class: 'row main' }, button('pill', 'save-again', w.saveAgain, () => go('again')), road('ghost')))];
      });
      check(s);
      pending = call();
    }
  }
  async function passed(first) {
    const out = await mustSave('pass', () => toHost(() => host.pass()), first);
    run.door = out.door === 'actor' ? 'actor' : 'idol';
    run.bridge = Object.hasOwn(BRIDGES, out.bridge) ? out.bridge : null;
    S.boot.lesson.scene = spokenLines(lesson, where());
  }
  // 5화 마침이 모자란 까닭마다 되돌아갈 장면: 합격이 없으면 합격 전화가 오는 장면, 방의 것이 없으면 방 장면
  const JOIN_BACK = { 합격없음: 'pass', 초대없음: 'room', 첫대화없음: 'room', 멤버색없음: 'room' };
  function backScene(reason) {
    if (!Object.hasOwn(JOIN_BACK, reason ?? '')) return null;
    return lesson.scenes.find((sc) => (JOIN_BACK[reason] === 'room' ? !!sc.roomScene : rawLines(sc, where().dream).some((x) => x.event === 'pass'))) ?? null;
  }
  const lastRoomLine = (item) => !!current?.roomScene && inRoom(item) && current.roomScene.lines.at(-1)?.id === item.id;

  /* ── 줄: 멤버 색(5화) ── */
  // 아이돌 문만. 세 색 가운데 하나를 누르고 「정하기」를 한 번 더 눌러야 적는다. 적힌 뒤에는 바꿀 수 없다는 말과 「다음으로」만 남는다.
  async function color(item) {
    if (where().dream !== 'idol') return;               // 배우 문은 고를 색이 없다
    let picked = null;
    S.cardKey = null;
    for (;;) {
      const s = step();
      hideMic(); subs(null);
      const chosen = item.colors.find((c) => c.id === picked);
      const asked = choose(s, (go) => {
        const w = words();
        return [h('div', { class: 'member-color', role: 'group', 'aria-label': w.colorTitle },
          h('p', { class: 'eyebrow' }, w.colorHead), h('h2', {}, w.colorTitle), h('p', { class: 'fine' }, w.colorHelp),
          h('div', { class: 'swatches' }, item.colors.map((c) => h('button', { type: 'button', class: 'swatch', 'aria-pressed': String(c.id === picked), data: { go: `color-${c.id}` }, style: `--sw:${c.hex}`, on: { click: () => go(c.id) } },
            h('span', { class: 'swatch-tile', 'aria-hidden': 'true' }), h('span', { class: 'name' }, T(c.name))))),
          h('div', { class: 'row main' }, h('button', { type: 'button', class: 'pill', data: { go: 'color-ok' }, disabled: !chosen, on: { click: () => go('ok') } }, chosen ? w.colorPick(T(chosen.name)) : w.colorFirst)))];
      });
      cardIn('color');
      const v = await asked;
      check(s);
      if (v !== 'ok') { picked = v; continue; }
      const out = await mustSave('color', () => toHost(() => host.memberColor(picked)));
      if (out.reason === '배우문') return;
      const t = step();
      await choose(t, (go) => [h('div', { class: 'member-color done' }, h('p', { class: 'eyebrow' }, words().colorHead),
        h('h2', {}, out.reason === '이미고름' ? words().colorTaken : T(chosen.name)), out.reason === '이미고름' ? null : h('p', { class: 'fine' }, words().colorDone),
        out.reason === '이미고름' ? null : h('span', { class: 'swatch-tile big', style: `--sw:${chosen.hex}`, 'aria-hidden': 'true' }),
        goRow(button('pill', 'next', tx('next'), () => go('next'))))]);
      check(t);
      return;
    }
  }

  /* ── 줄: 일부러 틀린 내 말 ── */
  // 이야기 속에서 내가 틀리게 하는 말(3화 「커피 나오셨습니다!」). 내 대사 카드처럼 보이고 모범 읽기 목소리로 들려준다.
  // 마이크를 켜지 않고, 판정하지도 기록하지도 않는다. 소리가 없으면 글을 보고 눌러 넘긴다.
  async function slip(item) {
    const s = step();
    subs(null); hideMic(); stageMode('still');
    for (let broken = false; ;) {
      const silent = broken || !item.audio, tellSilent = broken && !toldSilent;
      if (broken) toldSilent = true;
      const pressed = choose(s, (go) => [h('div', { class: 'turn self' },
        h('p', { class: 'k' }, 'You say', item.how ? h('b', {}, T(item.how)) : null),
        h('p', { class: 'cardline ko', lang: 'ko' }, item.text), h('p', { class: 'mean', lang: meaningLang(item) }, meaningOf(item)),
        tellSilent ? h('p', { class: 'fine' }, tx('mediaFail')) : null,
        h('div', { class: 'row main' }, button(silent ? 'pill' : 'ghost', 'next', tx('next'), () => go('next')), broken ? button('ghost', 'replay', tx('replay'), () => go('replay')) : null))]);
      cardIn(`self:${item.id}`);
      // 소리가 짧아도 한국어 한 줄과 뜻을 읽을 만큼은 카드를 남긴다
      const read = sleep(s, readMs(item.text) + readMs(meaningOf(item)));
      const heard = silent ? pressed : playUrl(item.audio, s).then(async (ok) => { if (ok) await Promise.all([sleep(s, 700), read]); return ok ? 'heard' : 'broken'; });
      const v = await Promise.race([pressed, heard]);
      check(s);
      if (v !== 'broken' && v !== 'replay') return;
      broken = v === 'broken';
    }
  }

  const RUN = { actor: hear, student: speak, self: slip, stage, screen, choice: pick, fragment: (item) => (item.fragment === 'color' ? color(item) : apply()) };
  async function one(item, ahead = null) {
    // 휴대폰은 같은 이야기가 이어지는 동안 손에 들려 있고, 냉장고 문은 답장을 고르고 붙이는 동안 앞에 있다. 그 밖의 줄이 오거나 장소가 바뀌면 사진 위의 물건을 걷는다.
    // 걸려 온 전화는 그 통화의 말(전화 너머 한국어와 내 대답)이 끝날 때까지, 그날 밤의 방은 방의 답과 멤버 색을 고를 때까지 손에 있다. 대본 한 쪽은 이어 오는 대본 줄이 쌓인다.
    const view = layer.phoneView;
    const held = (layer.phone && (item.type === 'choice' || (item.type === 'screen' && ON_PHONE.has(item.view)) || (item.type === 'stage' && !('still' in item))
        || (view === 'call' && ((item.type === 'actor' && item.phone) || item.type === 'self'))
        || (view === 'room' && (inRoom(item) || (item.type === 'fragment' && item.fragment === 'color')))))
      || (layer.board && (item.type === 'choice' || item.view === 'fridge'))
      || (layer.page && item.type === 'screen' && item.view === 'script');
    if (!held) layer.clear();
    // 방에 처음 들어갈 때 초대를 적는다(5화 방초대열기). 다시 불러도 된다.
    if (item.type === 'screen' && item.view === 'room' && view !== 'room') await mustSave('room', () => toHost(() => host.roomInvite()));
    if ('still' in item) void shots.show(item.still);
    await RUN[item.type](item, ahead);
    // 방의 마지막 줄 뒤에 첫 대화를 적는다(5화 방장면마침). 넘기는 모범 대사는 학생 칸으로 펼친 글이다(받아 적은 답이 아니다).
    if (lastRoomLine(item)) await mustSave('roomDone', () => toHost(() => host.roomDone({ model: roomModel(lesson, where()) })));
  }

  /* ── 장면 ── */
  async function title(scene) {
    const s = step();
    at.phase = 'scene'; at.done = 0; paintTop();
    layer.clear(); layer.newScene(); subs(null); hideMic(); panel(); stageMode('still');
    if ('still' in scene) void shots.show(scene.still);
    slate(T(scene.title), { k: `${TAG} Scene ${scene.n}`, sub: T(scene.place), ms: 1500 });
    await sleep(s, 2000);
    check(s);
    hideSlate();
  }
  async function act(scene) {
    // 팀은 2번 장면의 지원서에서, 문은 5화의 합격 전화에서 정해진다. 줄마다 보이기 바로 앞에 지금 값으로 편다.
    current = scene;
    const items = rawLines(scene, where().dream);
    S.boot.lesson.scene = spokenLines(lesson, where());
    shots.preload(sceneLines(scene, where()).map((x) => x.still));
    if (scene.n === audition) Object.assign(interp, { left: INTERPRETER, open: new Set(), heard: null });
    await title(scene);
    for (const [i, item] of items.entries()) {
      at.done = i / items.length; paintTop();
      await one(itemFor(item, where()), items[i + 1] ?? null);
    }
    const said = sceneLines(scene, where()).filter((x) => x.type === 'student' && line(x.id).spoken).length;
    const saved = saveScene({ scene: scene.n, ...(scene.n === audition ? { dream: run.dream } : {}), said });
    if (scene.n === audition) await rest(saved);
  }
  // 자리 저장은 앞의 것이 끝난 뒤에 부른다. 안 돼도 이야기는 이어 가고, 부모 창이 다음 저장 때 다시 적는다.
  let saves = Promise.resolve();
  function saveScene(what) {
    const done = saves.then(() => toHost(() => host.sceneEnd(what))).then((out) => out?.ok === true, () => false);
    saves = done;
    return done;
  }
  // 오디션이 끝난 자리. 합격은 말하지 않는다. 자리는 이미 다음 장면으로 옮겨졌다.
  async function rest(saved) {
    let state = null;
    for (;;) {
      const s = step();
      hideMic(); subs(null); layer.clear(); S.cardKey = null;
      const chosen = choose(s, (go) => [h('div', { class: 'director' }, h('h2', {}, words().restTitle),
        h('p', { class: 'why', role: 'status' }, state === null ? words().saving : state ? words().restSaved : words().restNotYet),
        h('div', { class: 'row main' }, button('pill', 'go-on', words().resume, () => go('on')), button('ghost', 'rest', words().rest, () => go('rest'))))]);
      cardIn('rest');
      if (state === null) void saved.then((ok) => { state = ok; if (isScopeActive(s)) repaint(); });
      const v = await chosen;
      check(s);
      if (v === 'on') return;
      leave();                                          // 부모 창이 이 창을 닫는다. 닫지 못했으면 이 판이 그대로 있다
      check(s);
    }
  }

  /* ── 마지막 장면: 막혔던 한 줄, 처음 보는 대사 둘 ── */
  async function retry(scene) {
    const lines = S.boot.lesson.scene.filter((x) => x.type === 'student'), ids = lines.map((x) => x.id);
    const facts = S.trail?.review?.({ lineIds: ids }) ?? null;
    const plan = facts ? planRevisit(facts, { rank: (id) => ids.indexOf(id) }) : null;
    const chosen = lineToRetry({ stuck: pickNote(), plan, lineIds: ids, goal: scene.goal });
    const item = lines.find((x) => x.id === chosen.lineId);
    const before = [...S.takes].reverse().find((x) => x.lineId === item.id && x.phase === 'scene');
    S.retake = { lineId: item.id, mode: chosen.mode, note: chosen.note, noteTakeId: chosen.noteTakeId ?? before?.id ?? null, take2Id: null, spoke: false };
    const prompt = promptOf(lesson, where(), item.id), place = stillAt(lesson, where(), item.id);
    const s = step();
    hideMic(); subs(null); S.cardKey = null;
    if (place) void shots.show(place);                  // 그 말을 하던 자리로 돌아간다
    const { note } = chosen, coach = lesson.coach;
    // 코치의 말끝 소리는 「요」만 말한다. 「-습니다」도 맞는 줄에서는 소리 없이 글만 둔다.
    if (note) coachSay(note.kind !== 'ending' ? coach.noteOther : { plain: coach.noteOther, formal: null, polite: coach.noteEnding }[endingKind(note)], s);
    const heard = takeById(S.retake.noteTakeId);
    const card = choose(s, (go) => {
      const fix = note ? endingFix(note) : null, [why, then] = note ? noteLines(note) : [];
      return [h('div', { class: 'director' },
        note ? h('p', { class: 'k' }, 'Coach note') : null,
        h('h2', {}, chosen.mode === 'practice' ? tx('practiceTitle') : words().stuckTitle),
        h('div', { class: 'card' }, h('p', { class: 'ko line', lang: 'ko' }, item.text), h('p', { class: 'mean', lang: meaningLang(item) }, meaningOf(item))),
        note ? h('p', { class: 'lead' }, why) : h('p', { class: 'lead' }, chosen.kind ? words().stuckPast[chosen.kind] : words().goalLead),
        fix ? h('p', { class: 'fix ko', lang: 'ko' }, fix.slice(0, -1), h('span', { class: 'yo' }, fix.slice(-1))) : note ? h('p', { class: 'lead strong' }, then) : null,
        note ? h('p', { class: 'fine' }, words().noteCheck) : null,
        prompt ? h('p', { class: 'why' }, words().stuckLead) : null,   // 먼저 말을 거는 사람이 없는 줄(교수님께 건네는 인사)에는 두지 않는다
        h('div', { class: 'row aux' }, heard ? mineBtn(heard, s) : null, item.modelAudio ? soundBtn(tx('modelListen'), item.modelAudio, s) : null),
        h('div', { class: 'row main' }, button('pill', 'again-start', tx('take2Start'), () => go('go')), button('link', 'skip', tx('skipLine'), () => go('skip'))))];
    });
    cardIn('retry');
    if (note) S.lines.get(item.id)?.trail?.help('explanation');   // 노트를 받은 것도 그 줄의 도움이다(1화와 같다)
    const v = await card;
    check(s);
    subs(null);
    if (v === 'skip') return;
    for (;;) {
      if (prompt) await hear(prompt);
      const t = step('scene');
      const r = await turn(item, t, { phase: 'retake', mode: S.retake.mode });
      if (!r) throw new Halted();
      if (!r.take) return;                              // 넘어갔거나 녹음 없이 따라 읽었다: 견줄 녹음이 없다
      if (!r.unheard && !r.invalid) S.retake.spoke = true;
      const again = await new Promise((res) => { story.retake = () => res(true); story.afterRetake = () => res(false); void retakeResult(item, r); });
      if (!again) return;
    }
  }
  async function fresh(scene) {
    const { lines, fresh: unseen } = pickNewLines(scene.candidates, (id) => S.trail?.seen?.(id) ?? null);
    story.fresh = unseen;
    if (scene.still) void shots.show(scene.still);
    const done = [];
    for (const [i, one] of lines.entries()) {
      at.done = (i + 1) / (lines.length + 1);
      layer.clear();
      story.item = newLineItem(one);
      done.push(await new Promise((res) => { story.finish = res; void runTransfer('story'); }));
    }
    story.item = null;
    return done;
  }

  /* ── 끝 화면 ── */
  async function wrap(tried) {
    const s = step('story-wrap');
    at.phase = 'wrap'; paintTop();
    layer.clear(); stageMode('still'); subs(null); hideMic(); S.cardKey = null;
    ui.win.hidden = true;                                // 바로 앞 대사의 「좋아요」가 기록을 덮지 않게
    coachSay(lesson.coach.wrap, s);
    const mine = S.boot.lesson.scene.filter((x) => x.type === 'student');
    const spoken = mine.filter((x) => line(x.id).spoken).length, aloud = mine.filter((x) => line(x.id).readAlong).length;
    const again = mine.find((x) => x.id === S.retake?.lineId);
    const said = tried.filter((x) => x.spoke > 0).length;
    const result = { t2: S.retake?.spoke === true, tr: tried.length > 0 && said === tried.length };
    const tick = (on) => h('span', { class: `tick${on ? ' on' : ''}`, 'aria-hidden': 'true' });
    const fine = (text) => h('p', { class: 'fine' }, text);
    let save = { state: 'saving' };
    const saveRow = (go) => {
      const { state, reason } = save, w = words();
      if (state === 'choose') return h('div', { class: 'save-row' }, h('p', { class: 'lead', role: 'status' }, w.stop.고를것있음));
      if (state === 'saving') return h('div', { class: 'save-row' }, h('button', { type: 'button', class: 'pill', 'aria-busy': 'true', 'aria-disabled': 'true', data: { go: 'saving' } }, w.saving));
      // 5화는 합격부터 멤버 색까지 적힌 뒤에만 마친다. 모자란 것이 있으면 다시 저장해도 같으므로, 그것을 적는 장면으로 되돌아가는 단추를 둔다
      const back = state === 'failed' ? backScene(reason) : null;
      if (back) return h('div', { class: 'save-row' }, h('p', { class: 'lead', role: 'alert' }, w.joinWhy[reason]), fine(w.joinLead), button('pill', 'scene-back', w.sceneBack(T(back.title)), () => go('back')));
      if (state === 'failed') return h('div', { class: 'save-row' }, h('p', { class: 'lead', role: 'alert' }, w.notSaved), fine(Object.hasOwn(w.saveWhy, reason ?? '') ? w.saveWhy[reason] : w.saveWhy.그밖), button('pill', 'save-again', w.saveAgain, () => go('save')));
      return h('div', { class: 'save-row' }, h('p', { class: 'fine', role: 'status' }, state === 'account' ? w.savedAccount : w.savedDevice), road('pill'));
    };
    const draw = (go) => {
      const w = words();
      return [h('div', { class: 'today' },
        h('p', { class: 'k' }, 'Today', h('b', {}, T(lesson.title))),
        h('h2', {}, tx('wrapTitle')),
        h('ul', { class: 'today-log' },
          h('li', {}, tick(spoken > 0), h('div', {}, h('b', {}, tx('wrapSpoken')), fine(run.resumed ? w.spokenNow(spoken) : tx('wrapLines', spoken, mine.length)), aloud ? fine(tx('wrapReadAlong', aloud)) : null)),
          h('li', {}, tick(result.t2), h('div', {}, h('b', {}, S.retake?.mode === 'practice' ? tx('practiceTitle') : w.stuckTitle), again ? h('p', { class: 'ko', lang: 'ko' }, again.text) : null, result.t2 ? null : fine(tx('wrapNoTake2')))),
          h('li', {}, tick(result.tr), h('div', {}, h('b', {}, story.fresh ? w.newTitle : w.againTitle), fine(said ? (story.fresh ? w.newDone(said) : w.againDone(said)) : w.newNot)))),
        // 카드의 줄이 설명하는 문장이면(3화) 이름표 아래에 왼쪽부터 쓰고 뜻을 붙인다. 짧은 예시면(2화) 이름표와 한 줄에 둔다.
        h('div', { class: lesson.card.lines.some((x) => x.meaning) ? 'levels prose' : 'levels' }, h('h3', {}, T(lesson.card.title)), h('dl', {}, lesson.card.lines.map((x) => h('div', {}, h('dt', {}, T(x.to)),
          h('dd', { lang: 'ko' }, x.text), x.meaning ? h('dd', { class: 'mean', lang: meaningLang(x) }, meaningOf(x)) : null)))),
        h('div', { class: 'next-story' }, lesson.next.image ? h('img', { src: lesson.next.image, alt: '', decoding: 'async' }) : null,
          h('p', { class: 'eyebrow' }, tx('wrapNext')), h('p', { class: 'strong' }, T(lesson.next.title)), h('p', { class: 'fine' }, T(lesson.next.line))),
        saveRow(go))];
    };
    for (;;) {
      // 답이 오기 전에는 저장했다고 말하지 않는다. 자리 저장이 아직 가고 있으면 그것부터 기다린다.
      void saves.then(() => toHost(() => host.finish(result))).then((out) => {
        save = ['account', 'device', 'choose'].includes(out?.result) ? { state: out.result } : { state: 'failed', reason: out?.reason };
        if (isScopeActive(s)) repaint();
      }, () => {});
      const asked = choose(s, draw);
      cardIn('today');
      const pressed = await asked;                      // 「다시 저장하기」와 「그 장면 다시 하기」만 이 판을 끝낸다. 「내 길로」는 창을 닫는다
      check(s);
      if (pressed === 'back') return { back: backScene(save.reason).n };
      save = { state: 'saving' };
    }
  }

  /* ── 첫 화면 ── */
  async function intro() {
    const s = step();
    const scene = lesson.scenes[run.scene - 1];
    at.phase = 'intro'; paintTop();
    stageMode('still'); subs(null); hideMic(); layer.clear(); S.cardKey = null;
    void shots.show(stillBefore(lesson, where(), run.scene));
    cover(() => slate(T(lesson.title), { k: lesson.kicker, sub: T(lesson.hero), ms: 0 }));
    const pressed = choose(s, (go) => [h('div', { class: 'intro' }, run.resumed
      ? [h('p', { class: 'k' }, `Scene ${run.scene}`, h('b', {}, T(scene.place))), h('h2', {}, T(scene.title)), h('p', { class: 'lead' }, words().resumeLead), button('pill big', 'resume', words().resume, () => go('go'))]
      : [h('h2', { class: 'tight' }, T(lesson.title)), h('div', { class: 'recap' }, h('p', { class: 'eyebrow' }, words().recap), h('p', {}, T(lesson.recap))), h('p', { class: 'lead' }, T(lesson.logline)), h('p', { class: 'fine synth' }, tx('synthetic')),
        button('pill big', 'start', words().start, () => go('go'))])]);
    cardIn('intro');
    await pressed;
    check(s);
    cover(null);
  }

  /* ── 여는 차례 ── */
  async function begin() {
    const s = step();
    hideMic(); subs(null); panel(waiting(tx('loading')));
    host = storyHost(ep);
    if (!lesson) {
      try {
        const r = await episode.lesson();
        if (!r.ok) throw new Error('lesson');
        const file = await r.json();
        if (file?.ep !== ep || file.lesson?.scenes?.length !== SCENES) throw new Error('lesson');
        W.lesson = file; lesson = file.lesson; reveals = file.reveals ?? {};
        // 냉장고 쪽지의 손글씨는 쪽지가 뜨기 전에 받아 둔다. 못 받아도 이야기는 이어진다
        if (lesson.scenes.some((x) => x.items?.some((i) => i.view === 'fridge'))) void document.fonts?.load("29px 'Fridge Pen'", '거').catch(() => {});
        audition = lesson.scenes.find((x) => x.kind === 'audition')?.n ?? null;
      } catch {
        check(s);
        stop(() => tx('bootFailWorld'), { retry: go });
        return false;
      }
      check(s);
      document.title = T(lesson.title);
      if (lesson.assets?.backdrop) document.documentElement.style.setProperty('--backdrop', `url("${lesson.assets.backdrop}")`);
    }
    if (!host) { stop(() => words().stop.통로없음); return false; }
    panel(waiting(words().opening));
    W.host = findDramaHost();
    // 받아쓰기를 쓸 수 있는지와 학습 기록은 저장 통로와 함께 묻는다. 둘 다 없어도 끝까지 간다(스스로 확인하는 길).
    const [opened, analysis, trail] = await Promise.all([toHost(() => host.open()), W.host ? worldAnalysis() : false, openTrail()]);
    check(s);
    if (!opened?.ok) {
      const reason = Object.hasOwn(words().stop, opened?.reason ?? '') ? opened.reason : '읽지못함';
      stop(() => words().stop[reason], { retry: RETRY.has(reason) ? go : null });
      return false;
    }
    const { scene, dream } = opened.run;
    Object.assign(run, { scene: Math.min(SCENES, Math.max(1, Math.trunc(Number(scene)) || 1)), dream: dream === 'actor' ? 'actor' : 'idol', door: ['idol', 'actor'].includes(opened.door) ? opened.door : null,
      call: opened.call ?? null, application: opened.application ?? null, student: { ...run.student, ...opened.student } });
    run.resumed = run.scene > 1;
    if (S.trail === undefined) S.trail = trail;
    S.trail?.expect?.(episode.presentations);
    S.boot = { lesson: { scene: spokenLines(lesson, where()), coach: lesson.coach }, capabilities: { analysis, microphone: true }, limits: { maxSeconds: 20 } };
    updateChip();
    return true;
  }
  async function play() {
    await intro();
    // 이어 하기로 합격 전화 뒤의 장면에 바로 들어왔는데 문을 모르면, 합격을 다시 불러 적힌 문을 받는다(같은 값을 그대로 준다).
    const passAt = lesson.scenes.find((sc) => rawLines(sc, where().dream).some((x) => x.event === 'pass'))?.n ?? null;
    if (passAt && run.scene > passAt && !run.door) await passed(toHost(() => host.pass()));
    let tried = [], back = false;
    for (;;) {
      for (const scene of lesson.scenes.slice(run.scene - 1)) {
        at.scene = scene.n;
        if (scene.kind !== 'review') { await act(scene); continue; }
        if (back) continue;                             // 끝 화면에서 되돌아가 다시 한 뒤에는 다시 하기와 새 대사를 되풀이하지 않는다
        S.boot.lesson.scene = spokenLines(lesson, where());
        await title(scene);
        await retry(scene);
        tried = await fresh(scene);
      }
      const out = await wrap(tried);
      if (!out?.back) return;
      back = true; run.scene = out.back;
    }
  }
  async function go() {
    try { if (await begin()) await play(); } catch (error) {
      if (error instanceof Halted) return;
      console.error(error);
      stop(() => tx('bootFailWorld'), { retry: () => location.reload() });
    }
  }
  await go();
}
