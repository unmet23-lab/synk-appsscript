// 2화 「동아리 박람회」부터 8화 「몇 시?」까지의 흐름(장 261215-LIFE-seoul-drama-ep2-play, 261217-LIFE-seoul-drama-ep3-play, 261219-LIFE-seoul-drama-ep4-5-play,
// 261220-LIFE-seoul-drama-ep6-8-play). 주소가 ?ep=s1e02부터 ?ep=s1e08까지일 때만 pilot.mjs가 받는다.
//   여는 차례   강의(world-lesson-<화>.json) → 이야기 통로(부모 창의 SYNKStoryHost)의 open() → 첫 화면 → 열린 장면부터 마지막 장면까지 → 끝 화면.
//               장면 수는 화마다 lesson-shape.mjs의 EPISODES가 정한다(2화와 3화 다섯, 4화 여섯, 5화부터 7화 여덟, 8화 아홉).
//               강의를 먼저 받는다. open()은 기록을 쓰므로, 강의를 못 받은 판이 시작한 것으로 남지 않게 한다.
//   같이 쓰는 것 녹음과 동의, 판정, 되묻기, 스스로 확인, 다시 하기의 결과, 새 대사 화면은 1화 함수(ctx)를 그대로 부른다. 새 판정기와 문항 선택기는 없다.
//   여기서 하는 것 줄 일곱 꼴(상대, 나, 일부러 틀린 내 말, 지문, 화면 글, 고르기, 조각)을 차례로 그리고, 장면이 끝날 때마다 자리를 저장하고, 마지막 장면의 줄을 고른다.
//               줄은 보이기 바로 앞에 편다(flow.mjs itemFor): 장면 가운데서 바뀐 값(5화의 합격, 고른 후보)이 다음 줄에 바로 든다.
//   화마다 다른 것 아래 PLAYS 한 줄과 words.mjs의 EPISODE_WORDS뿐이다. 오디션, 지원서, 합격 전화, 방, 멤버 색이 있는지는 강의의 줄이 정한다.
//   5화의 합격 뒤 기록 통로의 문 넷(pass, roomInvite, roomDone, memberColor)은 저장이 끝나야 다음으로 간다. 막히면 그 자리에 멈추고 다시 저장하게 하며
//               건너뛰지 않는다. 문은 같은 값으로 다시 불러도 되는 꼴이라, 이어 하기로 6~8번 장면에 다시 들어와도 그대로 부른다(experiences/drama/qa/4화5화재생-20261219/계약.md 3절).
//   6화에서 는 것 부분 카드(한 화가 두 부분으로 나뉜다), 카드 없이 말하기(card:false), 고른 말투의 갈래, 감독의 한 번 더(녹음만 하고 보내지 않는다), 모니터로 장면 다시 보기.
//               들린 말(run.heard)과 고른 갈래, 녹음은 이 창에서만 쓰고 저장하지 않는다. 다음 줄이 무엇을 말했는지에 따라 갈릴 때만 본다.
//   7화에서 는 것 이야기 속 종이(paper), 글로 보내는 내 말(self의 typed), 저장하지 않고 읽기만 하는 방, 몇 번째인지 세는 작은 표시(count),
//               자막을 먼저 띄우지 않는 말(quiet), 그리고 1화의 소리를 다시 듣기(again). 글로 보낸 말은 이 창에만 있고 저장하거나 보내지 않는다.
//   8화에서 는 것 가족 이야기를 볼지 먼저 묻기(run.family, 저장하지 않는다). 넘어가기로 하면 가족 줄과 엄마 목소리는 소리 없이 글로만 서고 눌러 넘긴다. 엄마에게 하는 말(aloud)은 누구에게나 판정이 없다.
//               들은 말로 갈리는 인터뷰(branch, unless), 뜻이 없는 장면(noMeaning)과 뜻이 돌아오는 줄(gloss), 이미 이어져 있던 통화(call의 from).
//               마지막 화라 다음 화 예고가 없고, 끝 화면에서 저장한 뒤에 내 객석, 문마다의 보상, 되감기, 쿠키(review 장면의 after)가 이어진다. 보상은 8화 마침이 적힌 뒤에만 나온다.
// 지키는 것:
//  · 저장은 부모 창이 한다. 답이 account나 device일 때만 저장했다고 말하고, 저장이 안 돼도 이야기는 이어 간다.
//  · 학생의 이름과 나라는 화면에 그릴 때만 쓴다. 저장하거나 밖으로 보내지 않는다.
//  · 소리와 사진은 아직 없을 수 있다(null). 소리가 없으면 글과 뜻을 보고 눌러 넘기고, 사진이 없으면 앞 사진을 그대로 둔다.
//  · 다른 파일은 정적 import, import('…'), new URL('…', import.meta.url) 세 꼴로만 부른다(공개 빌드가 주소를 바꾼다).
import { BRIDGES, OWN_LINES, branchOf, breakLines, cellKey, endsFormal, familyOff, fillLine, innerLine, itemFor, lineToRetry, myLines, newLineItem, offBranch, pickNewLines, promptOf, rawLines, readMs, roomModel, sceneLines, screensOf, sentenceWith, spokenLines, stillAt, stillBefore, timeScreens, weightOf } from './flow.mjs';
import { fan, sceneCount } from './lesson-shape.mjs';
import { byWord, createLayer, createShots } from './views.mjs';
import { wordsOf } from './words.mjs';

// 화마다 한 줄. n은 화 번호, presentations는 한 판의 보임 수(이야기 장면의 내 줄 + 다시 하기 1 + 처음 보는 대사 2), lesson은 강의를 받는 길이다.
// 강의 주소는 글자 그대로 적는다: 개발 서버와 공개 빌드가 이 줄에서 파일 이름을 읽는다.
const PLAYS = {
  s1e02: { n: 2, presentations: 16, lesson: () => fetch('world-lesson-s1e02.json', { cache: 'no-cache' }) },
  s1e03: { n: 3, presentations: 11, lesson: () => fetch('world-lesson-s1e03.json', { cache: 'no-cache' }) },
  s1e04: { n: 4, presentations: 12, lesson: () => fetch('world-lesson-s1e04.json', { cache: 'no-cache' }) },
  s1e05: { n: 5, presentations: 17, lesson: () => fetch('world-lesson-s1e05.json', { cache: 'no-cache' }) },
  s1e06: { n: 6, presentations: 19, lesson: () => fetch('world-lesson-s1e06.json', { cache: 'no-cache' }) },
  s1e07: { n: 7, presentations: 15, lesson: () => fetch('world-lesson-s1e07.json', { cache: 'no-cache' }) },
  s1e08: { n: 8, presentations: 17, lesson: () => fetch('world-lesson-s1e08.json', { cache: 'no-cache' }) },
};
const INTERPRETER = 3;        // 오디션에서 뜻 보기를 누를 수 있는 횟수(공고의 「통역 세 번」). 저장하지 않는다
const RETRY = new Set(['불러오는중', '읽지못함', '저장못함']);
const PACED = new Set(['chat', 'unread']);                 // 말이 하나씩 도착하는 휴대폰 화면
const ON_PHONE = new Set(['chat', 'unread', 'call', 'room']); // 휴대폰 위의 화면 글
// 방(5화)에 이어지는 줄: 방의 말과 방에서 하는 내 답. 이 줄들 사이에서는 휴대폰을 내려놓지 않고 「다음으로」도 묻지 않는다.
const inRoom = (x) => !!x && ((x.type === 'screen' && x.view === 'room') || (x.type === 'student' && x.room === true) || (x.type === 'self' && x.typed === 'room'));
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
    line, meaningOf, meaningLang, syncDock, studentTurn, retakeResult, runTransfer, pickNote, coachSay, endingFix, planRevisit, newAttemptState, findDramaHost, openTrail, worldAnalysis, updateChip, reduceMotion,
    recordOnce, addTake, playTake, micUnusable, micWaitPanel, recordingPanel } = ctx;
  const episode = PLAYS[ep], TAG = `EP.0${episode.n}`, texts = wordsOf(ep), SCENES = sceneCount(ep);
  const words = () => texts[S.lang];
  const T = (v) => v?.[S.lang] ?? v?.en ?? '';

  await stylesheet(new URL('./story.css', import.meta.url).href);
  document.body.classList.add('story');
  document.body.dataset.ep = ep;                       // 4화부터의 겉만 다르게 둘 때 쓴다(story.css)

  const at = { scene: 1, done: 0, phase: 'intro' };   // 위 띠가 읽는 자리
  // door와 bridge는 5화의 합격(통로 pass())이 정한다. picked는 고친 대사 고르기에서 고른 후보다(고르기 줄 id → 후보). 셋 다 저장하지 않는다.
  // 6화부터: chosen(고르기 id → 고른 갈래), heard(학생 줄 id → 이번에 받아 적은 글), takes(학생 줄 id → 한 번 더에서 고른 녹음), reel(모니터에 다시 흐를 줄)도 이 창에만 있다.
  // ownLine만 통로가 적는다(5화에서 고른 고친 대사의 줄 id).
  // 8화: family(가족 이야기를 볼지, null이면 아직 묻지 않았다)와 passed(말하지 않고 넘긴 가족 줄)도 이 창에만 있다.
  const run = { family: null, passed: new Set(), memberColor: null, scene: 1, dream: 'idol', door: null, bridge: undefined, picked: {}, chosen: {}, heard: {}, takes: {}, reel: [], ownLine: null, call: null, application: null, road: null, student: { name: null, nameEn: null, from: null } };
  const interp = { left: 0, open: new Set(), heard: null };
  let lesson = null, reveals = {}, host = null, audition = null;   // audition은 오디션 장면의 번호다. 오디션이 없는 화(3화부터)에서는 늘 null이다
  let caption = null, poster = null, sheet = null;     // 언어를 바꿀 때 그 자리에서 다시 그릴 것: 지문, 첫 화면 표지, 지원서
  let toldSilent = false, current = null;               // current: 지금 도는 장면(방 장면의 마지막 줄을 안다)
  // 줄을 펴는 값. 꿈은 합격 뒤에는 문이고, 학생 칸(방의 답)도 그 문으로 고른다.
  const where = () => {
    const dream = run.door ?? run.dream;
    return { dream, team: run.application?.team ?? 'rivet', student: run.student, picked: run.picked, chosen: run.chosen, heard: run.heard, family: run.family, passed: run.passed, bridge: run.bridge, cell: cellKey({ dream, application: run.application }) };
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
    return button(cls, 'road', roadLabel(), leave);
  }
  // 5화부터 8화는 돌아갈 화면의 이름을 그대로 부른다(진도 기록 내길이름): 8화를 마쳤으면 내 일정, 합격했으면 문의 일정, 합격 전이면 내 길. 4화까지는 내 길(12-22 범위)
  const NAMED = ['s1e05', 's1e06', 's1e07', 's1e08'].includes(ep);
  const roadLabel = () => { const w = words().toRoad; return !NAMED ? tx('toRoad') : run.road === '내 일정' ? w.mine : run.door ? w[run.door] : tx('toRoad'); };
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
  // 뜻과 통역 단추가 없는 장면(8화 무대 인사). 그 안에서 gloss가 달린 줄부터는 뜻이 돌아온다
  const unmeant = (item) => current?.noMeaning === true && item.gloss !== true;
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
      // 고른 말투와 다르게 끝맺었으면(6화) 첫 되묻기는 그 말투를 짚는 한마디다
      if (idx === 0 && item.mismatch && S.lines.get(item.id)?.last?.obs?.note?.kind === 'ending') return { ...item.mismatch, who: lesson.speakers[item.mismatch.speaker].label };
      const who = item.reaskBy, r = lesson.reasks[who]?.[idx];
      if (!r) return null;
      // 우리말로 되묻는 사람(8화 엄마)은 소리 없이 화면 언어의 글로만 묻는다
      if (r.own) { ui.subs.replaceChildren(h('p', { class: 'who' }, T(lesson.speakers[r.speaker].name)), h('p', { class: 'told own', lang: S.lang }, byWord(h, T(r.own)))); return { ...r, audio: null, quiet: true }; }
      if (!item.room) return { ...r, who: lesson.speakers[r.speaker ?? who].label };
      // 「한 번 더」 장면에서 방 줄을 다시 하면 방 화면이 없다. 그때는 다른 줄처럼 자막으로 되묻는다
      return { ...r, audio: null, who: lesson.members?.[where().team]?.[item.from]?.name?.en ?? who, quiet: layer.roomAsk(item.from, r.text) };
    },
    hides: (item, c) => (auditioning(c) && !interp.open.has(item.id)) || (c?.phase === 'scene' && unmeant(item)),
    // 가족이 나오는 줄(8화)은 줄마다 말하지 않고 넘어갈 수 있다고 적는다
    skipText: (item) => (item.familySeat ? words().familyLine : null),
    // 오디션에서 내 차례: 뜻 보기. 누르면 방금 들은 말과 내 대사의 뜻이 함께 보이고 한 번을 쓴다.
    // 6화의 고친 대사에서는 5화에서 고른 줄이 아니라고 알리는 작은 단추다(저장이 안 돼 옛 값이 남은 학생).
    aux: (item, c) => (auditioning(c) && !interp.open.has(item.id) ? interpreter([item.id, interp.heard?.id], repaint)
      : c?.phase === 'scene' && c.recall ? button('link', 'other-line', words().otherLine, c.recall) : null),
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
      get practiceTag() { return story.blank ? words().blankTag : null; },
      get practiceHint() { return story.blank ? words().blankHint[story.blank] : words().goalHint; },
      get next() { return tx('next'); },
      get itemTitle() { return story.fresh ? words().newTitle : words().againTitle; },
      get itemDone() { return tx('next'); },
      get itemReadAlong() { return words().itemReadAlong; },
      get hintBody() { return words().itemHint; },
      get transferPass() { return words().itemPass; },
      get transferMissing() { return words().itemMissing; },
    },
    fresh: false,
    blank: null,                                       // 카드 없이 내 말로 하는 줄(6화의 빈 줄)을 하는 동안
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
    if (tally) tallyAt(tally.n);
    sheet?.control?.언어바꾸기(S.lang);
    rewardWords?.언어바꾸기?.(S.lang);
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
    const mean = (cue) => (masked() || unmeant(item) ? '' : meaningOf(cue));
    if (item.family && run.family === false) item = { ...item, audio: null };   // 가족 이야기를 넘어가기로 했다: 엄마의 말은 소리 없이 글로만 서고 눌러 넘긴다
    if (at.scene === audition) interp.heard = item;
    mark(item.phone === true ? 'call' : item.far === true ? 'far' : null);
    if (item.hometown && run.student.from) layer.form(item.hometown, run.student.from, S.lang);
    stageMode('still'); S.cardKey = null;
    const screens = (item.cues?.length ? item.cues : screensOf(item)).map((x) => ({ ...x, text: breakLines(x.text) }));
    for (;;) {
      let broken = false;
      if (item.audio) {
        if (item.quiet ? await hushed(item, who, s) : await listen(item, { screens, who, mean, masked }, s)) break;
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
  // 자막을 먼저 띄우지 않는 말(7화 하린의 한마디): 소리만 들리고, 눌러야 자막과 뜻이 보인다. 열어 보았으면 다 읽고 넘긴다. 돌려줌: 끝까지 들었는지.
  async function hushed(item, who, s) {
    let open = false;
    subs(null);   // 소리를 다시 받아 트는 때에는 앞서 글로 보인 것을 걷는다
    const show = () => { open = true; subs(breakLines(item.text), meaningOf(item), who, null, meaningLang(item)); repaint(); };
    orbMode('idle', 'Listen');
    const asked = choose(s, (go) => [goRow(open ? button('pill', 'next', tx('next'), () => go('next')) : button('ghost', 'quiet-open', words().quietOpen, show))]);
    const ok = await playUrl(item.audio, s);
    check(s);
    if (!ok) return false;
    if (!open) await sleep(s, 2400);
    check(s);
    if (open) { hideMic(); await asked; check(s); }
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
    if (item.retake) return oneMore(item);
    if (item.count) void tallyTo(item.count, s);
    // 장면을 여는 한 줄(6화부터)은 첫 사진과 함께 조금 더 오래 머문다: 어디서, 누가, 무엇을 하려는 참인지
    if (item.caption) { await tell(item.caption, s, item.holdMs ?? (item.setup ? readMs(T(item.caption)) + 1500 : null)); if (!item.inner) return; }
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
      if (inRoom(ahead) && !(ahead.type !== 'screen' && short())) return;
    } else if (item.view === 'call') layer.call(item);
    else if (item.view === 'script') layer.script(item, lesson.speakers);
    else if (item.view === 'monitor') return monitor(item);
    else if (item.view === 'again') return again(item);
    else if (item.view === 'paper') layer.paper(item);
    else if (item.view === 'notice') layer.notice(item);
    else if (item.view === 'result') layer.result(item);
    else if (item.view === 'seats') return audience(item);
    else if (item.view === 'reward') return reward();
    else if (item.view === 'recap') return rewind(item);
    else if (item.view === 'postit') layer.postit(fillLine(item.byDream[where().dream], run.student));
    else if (item.view === 'fridge') layer.fridge(item);
    else return;
    await next(s);
    check(s);
    if (item.view === 'inner') subs(null);
  }
  // 두 갈래는 무게가 같다. 무엇을 골라도 다음 줄에서 다시 만나고, 고른 것은 남기지 않는다.
  // 갈래 안의 줄도 보이기 바로 앞에 편다(6화 말투의 갈래에는 고르고 말하는 줄까지 든다). 고른 갈래는 이 창에서만 기억해 세고 다시 할 때 그 갈래의 줄만 본다.
  async function pick(item) {
    const s = step();
    hideMic(); subs(null);
    // 가족을 묻는 고르기(8화 어머니 물음)는 가족 이야기를 넘어가기로 한 학생에게 묻지 않고 강의가 정한 갈래로 간다
    const id = item.family && run.family === false ? item.family : await choose(s, (go) => [h('div', { class: 'pick', role: 'group', 'aria-label': T(item.question) }, h('p', { class: 'lead strong' }, T(item.question)),
      h('div', { class: 'pick-row' }, item.options.map((o) => button('choice', `pick-${o.id}`, T(o.label), () => go(o.id)))))]);
    check(s);
    run.chosen[item.id] = id;
    S.boot.lesson.scene = spokenLines(lesson, where());
    const from = at.done, span = weightOf(item) / at.total, items = item.options.find((o) => o.id === id).items;
    for (const [i, x] of items.entries()) {
      if (span > 1 / at.total) { at.done = from + span * ((i + 1) / (items.length + 1)); paintTop(); }
      await one(itemFor(x, where()), items[i + 1] ?? null);
    }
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
    if (familyOff(item, where())) return passFamily(item);
    const asked = item;
    if (item.slot === 'ownLine' && !item.pickOf) item = recalled(item);
    if (item.candidates && !item.pickOf) item = await choosePick(item);
    if (item.take) await takeSlate();
    for (;;) {
      const s = step('scene');
      let other = false;
      story.blank = item.card === false ? (item.to === 'friend' ? 'ban' : 'jon') : null;   // 뜻만 보고 하는 줄이라 어느 말투로 하는지도 함께 알려 준다
      const r = await turn(item, s, { phase: 'scene', ...(story.blank ? { mode: 'practice' } : {}),
        ...(asked.slot === 'ownLine' && !current?.noMeaning ? { recall: () => { if (!S.rec && !S.micWait && !S.upload) { other = true; step(); } } } : {}) });
      story.blank = null;
      if (other) { item = await choosePick(asked); continue; }
      if (!r) throw new Halted();
      run.heard[item.id] = r.take && !r.unheard && !r.invalid ? String(r.data?.transcript ?? '') : '';
      if (r.skipped && item.familySeat) { run.passed.add(item.id); S.boot.lesson.scene = spokenLines(lesson, where()); return; }
      break;
    }
    if (item.branch) await fork(item);
    if (item.room) layer.roomMine(item);               // 방에서 한 답은 내 말풍선으로 방에 남는다
    keepReel({ kind: 'mine', id: item.id, line: item.card === false && run.heard[item.id] && line(item.id).last?.obs?.kind !== 'note' ? { text: run.heard[item.id] } : { text: item.text } });
  }
  // 말하지 않고 넘기는 가족 줄(8화): 무슨 말이었는지 글로만 서고 눌러 넘긴다. 되묻기, 다시 하기, 안 한 줄 셈에서 빠진다
  async function passFamily(item) {
    run.passed.add(item.id);
    S.boot.lesson.scene = spokenLines(lesson, where());
    await asText(item);
  }
  async function asText(item) {
    const s = step();
    subs(null); hideMic(); stageMode('still');
    const asked = choose(s, (go) => [h('div', { class: 'turn self' }, h('p', { class: 'k' }, 'In the story'),
      h('p', { class: 'cardline ko', lang: 'ko' }, item.text), h('p', { class: 'mean', lang: meaningLang(item) }, meaningOf(item)), h('div', { class: 'row main' }, button('pill', 'next', tx('next'), () => go('next'))))]);
    cardIn(`self:${item.id}`);
    await asked;
    check(s);
  }
  // 엄마에게 하는 말(8화 aloud): 소리 내어 말하고 스스로 넘긴다. 마이크를 켜지 않고 판정도 기록도 없다. 무엇을 눌러도 다음은 같다
  async function sayAloud(item) {
    if (run.family === false) return asText(item);
    const s = step();
    subs(null); hideMic(); stageMode('still');
    const asked = choose(s, (go) => [h('div', { class: 'turn self aloud' }, h('p', { class: 'k' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), 'You say', h('b', {}, words().aloudLead)),
      h('p', { class: 'cardline ko', lang: 'ko' }, item.text), h('p', { class: 'mean', lang: meaningLang(item) }, meaningOf(item)),
      h('div', { class: 'row main' }, button('pill', 'next', words().aloudDone, () => go('next')), button('link', 'family-skip', words().familyLine, () => go('skip'))))]);
    cardIn(`self:${item.id}`);
    await asked;
    check(s);
  }
  // 들은 말로 갈리는 줄(8화 인터뷰 「혼자 해낸 거죠?」). 분명한 답이면 대본대로 가고, 아니면 한 번 되묻고, 그래도 아니면 두 답을 보이고 고르게 한다.
  // 무엇을 골랐는지는 이 창에만 있고, 뒤의 줄이 그 값(unless)으로 이어지거나 건너뛴다.
  async function fork(item) {
    const { again: askAgain, options } = item.branch;
    let id = options[0].id;
    if (branchOf(item, run.heard[item.id]) === 'unsure') {
      await hear(fillLine({ type: 'actor', id: `${item.id}-again`, ...askAgain }, run.student));
      const s = step('scene'), r = await turn(item, s, { phase: 'scene' });
      if (!r) throw new Halted();
      run.heard[item.id] = r.take && !r.unheard && !r.invalid ? String(r.data?.transcript ?? '') : '';
      if (branchOf(item, run.heard[item.id]) === 'unsure') {
        const t = step();
        hideMic(); subs(null); S.cardKey = null;
        const asked = choose(t, (go) => [h('div', { class: 'pick lines', role: 'group', 'aria-label': words().branchAsk }, h('p', { class: 'lead strong' }, words().branchAsk),
          h('div', { class: 'pick-row' }, options.map((o) => { const mine = fillLine(o.items[0], run.student);
            return button('choice line', `pick-${o.id}`, [h('span', { class: 'ko', lang: 'ko' }, mine.text), h('span', { class: 'mean', lang: meaningLang(mine) }, meaningOf(mine))], () => go(o.id)); })))]);
        cardIn(`fork:${item.id}`);
        id = await asked;
        check(t);
        run.chosen[item.id] = id;
        S.boot.lesson.scene = spokenLines(lesson, where());
        for (const x of options.find((o) => o.id === id).items) await one(itemFor(x, where()));
        return;
      }
    }
    run.chosen[item.id] = id;
    S.boot.lesson.scene = spokenLines(lesson, where());
  }
  // 5화에서 고친 대사를 다시 부른다. 통로가 준 값과 같은 차례의 후보가 이 줄이 된다. 값이 없으면 줄 그대로라 바로 고르기를 묻는다.
  function recalled(item) {
    const k = OWN_LINES.indexOf(run.ownLine);
    if (k < 0) return item;
    run.picked[item.id] = item.candidates[k];
    S.boot.lesson.scene = spokenLines(lesson, where());
    return itemFor(item, where());
  }
  // 고친 대사 고르기(5화): 세 후보의 대사와 뜻을 보이고, 누른 후보의 줄(id, 대사, 모범 읽기, 빈칸)로 말한다. 고른 것은 이 판에서만 기억한다.
  async function choosePick(item) {
    const s = step();
    hideMic(); subs(null); S.cardKey = null;
    const drawn = item.candidates.every((c) => c.label);  // 그림으로 고르는 줄(6화의 빈 줄): 한국어 문장을 미리 보이지 않는다
    const asked = choose(s, (go) => [h('div', { class: `pick ${drawn ? 'art' : 'lines'}`, role: 'group', 'aria-label': T(item.pick) }, h('p', { class: 'lead strong' }, T(item.pick)), h('p', { class: 'fine' }, drawn ? words().pickArt : words().pickLead),
      h('div', { class: 'pick-row' }, item.candidates.map((c, k) => {
        if (drawn) return artChoice(c, k, go);
        const mine = fillLine(c, run.student);
        return button('choice line', `pick-${k + 1}`, [h('span', { class: 'ko', lang: 'ko' }, mine.text), h('span', { class: 'mean', lang: meaningLang(mine) }, meaningOf(mine))], () => go(c.id));
      })))]);
    cardIn(`pick:${item.id}`);
    const id = await asked;
    check(s);
    run.picked[item.id] = item.candidates.find((c) => c.id === id);
    // 5화의 고친 대사와, 6화에서 어느 줄이었는지 다시 물은 자리만 적는다. 안 적혀도 이야기는 이어 간다: 이 창은 방금 고른 줄을 쓰고, 다음 화에서 다시 물을 수 있다
    if (ep === 's1e05' || item.slot === 'ownLine') {
      run.ownLine = OWN_LINES[item.candidates.findIndex((c) => c.id === id)] ?? null;
      if (run.ownLine && typeof host.ownLine === 'function') toHost(() => host.ownLine(run.ownLine)).catch(() => {});
    }
    S.boot.lesson.scene = spokenLines(lesson, where());
    return itemFor(item, where());
  }
  // 그림 하나와 그 이름. 그림을 못 받으면 그림 자리를 걷고 이름 아래에 뜻을 둔다.
  function artChoice(c, k, go) {
    const mine = fillLine(c, run.student), mean = () => h('span', { class: 'mean', lang: meaningLang(mine) }, meaningOf(mine));
    const img = c.art ? h('img', { src: c.art, alt: '', decoding: 'async' }) : null;
    const el = button('choice card', `pick-${k + 1}`, [img, h('span', { class: 'name' }, T(c.label)), img ? null : mean()], () => go(c.id));
    img?.addEventListener('error', () => { img.remove(); el.append(mean()); }, { once: true });
    return el;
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

  /* ── 6화: 한 번 더와 모니터 ── */
  // 감독이 청한 한 번 더. 녹음만 한 번 더 하고 보내지도 판정하지도 않는다(오늘 횟수와 학습 기록은 그대로다). 이 창을 닫으면 사라지는 녹음이다.
  // 앞에서 들린 글에 까닭을 말한 문장이 있으면 그 문장을, 없으면 강의의 대사를 보인다. 녹음이 둘이면 들어 보고 하나를 고르고, 그것이 모니터에서 나온다.
  async function oneMore({ retake }) {
    const heard = line(retake.of).last?.obs?.kind === 'note' ? null : sentenceWith(run.heard[retake.of], retake.any);
    const shown = heard ? { text: heard } : retake.line;
    let brief = false, take = null;
    while (!take) {
      const s = step('one-more');
      S.cardKey = brief ? S.cardKey : null;
      const asked = choose(s, (go) => {
        const mute = micUnusable(), w = words();
        if (mute) hideMic(); else orbMode('listening', 'Tap to speak', { action: () => go('record'), aria: tx('record') });
        return [h('div', { class: 'turn one-more' },
          h('p', { class: 'k' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), 'One more', h('b', {}, heard ? w.oneMoreMine : w.oneMoreModel)),
          brief ? h('p', { class: 'fine', role: 'status' }, tx('tooShort')) : null,
          h('p', { class: 'cardline ko', lang: 'ko' }, shown.text), heard ? null : h('p', { class: 'mean', lang: meaningLang(shown) }, meaningOf(shown)),
          h('div', { class: 'row aux' }, !heard && shown.modelAudio ? soundBtn(tx('modelListen'), shown.modelAudio, s) : null,
            mute ? null : button('link', 'one-more-skip', w.oneMoreSkip, () => go('skip'))),
          mute ? h('div', { class: 'row main' }, h('p', { class: 'fine' }, tx('readAlong')), button('pill', 'next', tx('next'), () => go('skip'))) : null)];
      });
      cardIn(`more:${retake.of}`);
      const v = await asked;
      check(s);
      if (v === 'skip') { hideMic(); return; }
      S.maxSeconds = 15;
      micWaitPanel();
      let tick = null;
      const out = await recordOnce(s, { onStart: () => { if (isScopeActive(s)) tick = recordingPanel(s); }, onTick: (sec) => tick?.(sec) });
      check(s);
      hideMic();
      if (!out || out.mic === false) { brief = false; continue; }     // 취소했거나 마이크를 못 쓰게 됐다: 같은 카드로 돌아간다
      brief = out.seconds < 0.6 || !out.blob.size;
      if (!brief) take = addTake(retake.of, 'more', out.blob, out.seconds);
    }
    const first = lastTake(retake.of);
    const pickedTake = first ? await chooseTake(first, take) : take;
    run.takes[retake.of] = pickedTake.id;
    if (pickedTake === take) { const mine = run.reel.findLast((x) => x.kind === 'mine' && x.id === retake.of); if (mine) mine.line = { text: shown.text }; }
  }
  const lastTake = (id) => [...S.takes].reverse().find((x) => x.lineId === id && x.phase === 'scene') ?? null;
  // 두 녹음 가운데 하나. 누르면 들리면서 골라지고, 아래 단추로 정한다. 처음에는 방금 한 것이 골라져 있다.
  async function chooseTake(first, second) {
    const s = step('two-takes');
    subs(null); hideMic(); S.cardKey = null;
    let on = second;
    const asked = choose(s, (go) => {
      const w = words();
      return [h('div', { class: 'takes', role: 'group', 'aria-label': w.takesTitle }, h('h2', {}, w.takesTitle), h('p', { class: 'fine' }, w.takesLead),
        h('div', { class: 'take-pair' }, [[first, w.takeFirst], [second, w.takeSecond]].map(([take, name], k) => h('button', { type: 'button', class: 'take', 'aria-pressed': String(on === take), data: { go: `take-${k + 1}`, sound: '1' },
          on: { click: () => { on = take; repaint(); void playTake(take, s); } } }, h('span', { class: 'ic play', 'aria-hidden': 'true' }), h('span', { class: 'name' }, name), take.seconds ? h('span', { class: 'sec' }, w.seconds(Math.max(1, Math.round(take.seconds)))) : null))),
        h('div', { class: 'row main' }, button('pill', 'take-ok', w.takeUse, () => go('ok'))))];
    });
    cardIn('two-takes');
    await asked;
    check(s);
    return on;
  }
  // 모니터에 다시 흐를 줄. 이 창에서 실제로 지나온 줄만 그때의 사진과 함께 적어 둔다(상대역의 말, 소리로 들려준 내 말, 내 차례).
  const watched = (n) => lesson.scenes.some((sc) => (sc.items ?? []).some((x) => x.view === 'monitor' && x.scenes.includes(n)));
  let placed = null;                                   // 마지막으로 깐 사진
  function keepReel(entry) { if (watched(at.scene)) run.reel.push({ scene: at.scene, still: placed, ...entry }); }
  const inReel = (x) => (x.type === 'actor' && x.speaker.startsWith('partner-')) || (x.type === 'self' && !x.typed);
  const reelLine = (x) => ({ kind: x.type, line: x, who: x.type === 'actor' ? lesson.speakers[x.speaker].label : null });
  // 앞 장면을 다른 날에 했으면(이어 하기) 이 창에는 그 장면의 줄이 없다. 강의에서 그 줄과 사진을 다시 세운다: 상대는 소리로, 녹음이 없는 내 줄은 글자로 흐른다
  function reelOf(n) {
    const walked = run.reel.filter((x) => x.scene === n);
    if (walked.length || n >= at.scene) return walked;
    const scene = lesson.scenes[n - 1], out = [];
    let still = stillBefore(lesson, where(), n);
    for (const x of sceneLines(scene, where())) {
      if (x.skip) continue;
      still = x.still ?? still;
      if (inReel(x)) out.push({ scene: n, still, ...reelLine(x) });
      else if (x.type === 'student') out.push({ scene: n, still, kind: 'mine', id: x.id, line: { text: x.text } });
    }
    return out;
  }
  // 모니터(6화): 방금 찍은 장면이 상대의 소리와 내 녹음으로 처음부터 한 번 흐른다. 점수도 칭찬도 없이 화면과 소리만 있고, 멈추거나 넘어갈 수 있다.
  // 녹음이 없는 내 줄은 글자로 지나간다. 멈췄다가 이으면 멈춘 줄의 처음부터다.
  async function monitor(item) {
    const reel = item.scenes.flatMap(reelOf), back = shots.shown;
    if (!reel.some((x) => x.kind === 'mine')) return;  // 흐를 내 줄이 없다
    await film(reel);
    if (back) void shots.show(back);
  }
  // 사진과 소리가 한 줄씩 흐르는 손(모니터와 8화의 되감기). 멈추거나 넘어갈 수 있다.
  async function film(reel, look) {
    let lost = false;                                  // 지금 줄의 소리를 받지 못했다: 글자로 흐르는 동안 다시 받을 단추를 둔다
    const controls = (go, paused) => [goRow(lost ? button('ghost', 'monitor-again', tx('replay'), () => go('again')) : null, button('ghost', paused ? 'monitor-go' : 'monitor-stop', paused ? words().monitorGo : words().monitorStop, () => go(paused ? 'go' : 'stop')), button('ghost', 'monitor-skip', words().monitorSkip, () => go('skip')))];
    layer.monitor(look);
    for (let i = 0; i < reel.length;) {
      const s = step('monitor');
      hideMic();
      if (reel[i].still) void shots.show(reel[i].still);
      lost = false;
      const asked = choose(s, (go) => controls(go, false));
      const v = await Promise.race([asked, roll(reel[i], s, () => { lost = true; repaint(); }).then(() => 'end')]);
      check(s);
      if (v === 'end') { i += 1; continue; }
      if (v === 'again') continue;                     // 그 줄을 처음부터 다시 받는다
      if (v === 'skip') break;
      lost = false;
      const t = step('monitor');                        // 멈춤: 소리를 접고 그 사진에 머문다
      subs(null);
      const w = await choose(t, (go) => controls(go, true));
      check(t);
      if (w === 'skip') break;
    }
    step('monitor');
    subs(null); layer.clear();
  }
  async function roll(x, s, onLost) {
    if (x.hold) { await sleep(s, x.hold); return; }     // 말이 없는 칸(되감기)
    const frame = x.kind === 'frame', mean = (y) => (frame ? meaningOf(y) : '');
    const take = x.kind === 'mine' ? S.takes.find((k) => k.id === run.takes[x.id]) ?? lastTake(x.id) : null;
    const url = x.kind === 'mine' ? take?.url : x.line.audio, who = x.who ?? null;
    const screens = screensOf(frame ? x.line : { text: x.line.text, meaning: '', meaningMn: '' }).map((y) => ({ ...y, text: breakLines(y.text) }));
    const cues = timeScreens(screens, take?.seconds ?? NaN);
    if (url) {
      if (!take) s.on(ui.voice, 'loadedmetadata', () => timeScreens(screens, ui.voice.duration).forEach((y, k) => { cues[k].at = y.at; }));
      const follow = followCues(cues, ui.voice, 0, who, mean);
      const ok = await playUrl(url, s);
      follow?.stop();
      if (!isScopeActive(s)) return;
      if (ok) { await sleep(s, frame ? 900 : 420); subs(null); return; }
      onLost();
    }
    for (const y of screens) { subs(y.text, mean(y) || null, who, 'words', meaningLang(y)); await sleep(s, readMs(y.text)); if (!isScopeActive(s)) return; }
    subs(null);
  }

  /* ── 7화: 다시 듣기, 글로 보내는 말, 세는 표시 ── */
  // 1화 앞 식당에서 알아듣지 못한 이모의 한마디를 같은 소리 파일로 다시 튼다. 처음에는 그날의 사진과 「듣기」 하나뿐이고, 이번에는 자막과 뜻이 소리와 함께 뜬다.
  // 한 번 다 들으면 「다음으로」가 열리고, 몇 번이든 다시 들을 수 있다. 무엇이 달라졌는지 설명하는 글은 붙이지 않는다.
  // 소리를 받지 못하면 자막과 뜻을 먼저 보이고 다시 받기와 다음을 함께 둔다.
  async function again(item) {
    const who = lesson.speakers[item.speaker].label, line1 = breakLines(item.text);
    const show = (motion = null) => subs(line1, meaningOf(item), who, motion, meaningLang(item));
    let heard = false, broken = !item.audio;
    layer.clear();
    for (;;) {
      const s = step('again');
      hideMic(); stageMode('still');
      if (heard || broken) show(); else subs(null);
      const v = await choose(s, (go) => [goRow(
        broken && item.audio ? h('p', { class: 'fine', role: 'status' }, tx('mediaFail')) : null,
        heard || broken ? button('pill', 'next', tx('next'), () => go('next')) : null,
        item.audio ? button(heard || broken ? 'ghost' : 'pill', 'again-play', broken ? words().againGet : heard ? words().againMore : words().againPlay, () => go('play')) : null)]);
      check(s);
      if (v === 'next') break;
      const t = step('again');
      panel(); orbMode('idle', 'Listen');
      show('words');
      const ok = await playUrl(item.audio, t);
      check(t);
      if (ok) { await sleep(t, 500); check(t); heard = true; }
      broken = !ok;
    }
    subs(null); hideMic();
  }
  // 글로 보내는 내 말(7화): 휴대폰에 쓴 글이 내 줄 자리에 있고, 「보내기」를 누르면 내 말풍선으로 남는다. 판정하지도 저장하지도 않는다.
  // 가족에게 쓰는 문자는 누르지 않고 이야기에 맡길 수 있다(다음 화에서 읽음 표시가 바뀌므로 문자는 어느 쪽이든 나간다). 문자 아래에는 상태(「전송됨. 읽지 않음」)가 남고, 답은 오지 않는다.
  async function compose(item) {
    const s = step();
    hideMic(); subs(null); stageMode('still');
    const room = item.typed === 'room';
    if (room) layer.room(item, lesson.members?.[where().team]); else layer.thread(item, lesson.speakers);
    const asked = choose(s, (go) => [h('div', { class: 'turn self typed' },
      h('p', { class: 'k' }, 'You text', h('b', {}, T(room ? item.roomName : item.room))),
      h('p', { class: 'cardline ko', lang: 'ko' }, item.text), h('p', { class: 'mean', lang: meaningLang(item) }, meaningOf(item)),
      h('div', { class: 'row main' }, button('pill', 'send', words().send, () => go('send')), item.skippable ? button('link', 'send-skip', words().sendSkip, () => go('skip')) : null))]);
    cardIn(`self:${item.id}`);
    await asked;
    check(s);
    panel();
    if (room) { layer.roomMine(item); return; }
    layer.threadMine(item);
    if (item.status) { await sleep(s, 900); check(s); layer.threadStatus(item.status); await sleep(s, 1200); check(s); }
    await next(s);
    check(s);
  }
  // 몇 번째인지 세는 작은 표시(7화 「한 번만 더」): 사진 위쪽의 짧은 막대 다섯. 장면이 바뀌거나 0이 오면 걷는다.
  let tally = null;
  function tallyAt(n) {
    if (!n) { tally?.remove(); tally = null; return; }
    if (!tally) { tally = h('div', { class: 'tally', role: 'img' }, [1, 2, 3, 4, 5].map(() => h('i'))); ui.app.insertBefore(tally, ui.slate); }
    tally.n = n;
    tally.setAttribute('aria-label', words().tries(n));
    [...tally.children].forEach((x, i) => x.classList.toggle('on', i < n));
  }
  async function tallyTo(n, s) {
    for (let k = (tally?.n ?? 0) + 1; k < n; k += 1) { tallyAt(k); await sleep(s, 800); if (!isScopeActive(s)) { if (tally) tallyAt(n); return; } }   // 빨리 넘기면 끝 수로 채우고, 그사이 장면이 바뀌어 걷혔으면 그대로 둔다
    tallyAt(n);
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
        h('p', { class: 'cardline ko', lang: 'ko' }, item.text), unmeant(item) ? null : h('p', { class: 'mean', lang: meaningLang(item) }, meaningOf(item)),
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

  const RUN = { actor: hear, student: speak, self: (item) => (item.typed ? compose(item) : item.aloud ? sayAloud(item) : slip(item)), stage, screen, choice: pick, fragment: (item) => (item.fragment === 'color' ? color(item) : apply()) };
  async function one(item, ahead = null) {
    if (item.skip) return;                              // 다른 문에서만 나오는 줄(6화), 갈 방향이 없는 다리 줄(5화)
    // 휴대폰은 같은 이야기가 이어지는 동안 손에 들려 있고, 냉장고 문은 답장을 고르고 붙이는 동안 앞에 있다. 그 밖의 줄이 오거나 장소가 바뀌면 사진 위의 물건을 걷는다.
    // 걸려 온 전화는 그 통화의 말(전화 너머 한국어와 내 대답)이 끝날 때까지, 그날 밤의 방은 방의 답과 멤버 색을 고를 때까지 손에 있다. 대본 한 쪽은 이어 오는 대본 줄이 쌓인다.
    const view = layer.phoneView;
    const held = (layer.phone && (item.type === 'choice' || (item.type === 'screen' && ON_PHONE.has(item.view)) || (item.type === 'stage' && !('still' in item))
        || (view === 'call' && ((item.type === 'actor' && item.phone) || item.type === 'self'))
        || (view === 'room' && (inRoom(item) || (item.type === 'fragment' && item.fragment === 'color')))))
      || (layer.board && (item.type === 'choice' || item.view === 'fridge'))
      || (layer.page && item.type === 'screen' && item.view === 'script');
    if (!held) layer.clear();
    // 방에 처음 들어갈 때 초대를 적는다(5화 방초대열기). 다시 불러도 된다. 초대 알림이 없는 방(6화)은 이미 들어와 있는 방이다.
    if (item.type === 'screen' && item.view === 'room' && view !== 'room' && current?.roomScene?.lines.some((x) => x.kind === '방알림')) await mustSave('room', () => toHost(() => host.roomInvite()));
    if (item.count !== undefined && (item.type === 'self' || item.count === 0)) tallyAt(item.count);
    if (item.still) placed = item.still;
    if ('still' in item) void shots.show(item.still);
    await RUN[item.type](item, ahead);
    if (inReel(item)) keepReel(reelLine(item));
    // 방의 마지막 줄 뒤에 첫 대화를 적는다(5화 방장면마침). 넘기는 모범 대사는 학생 칸으로 펼친 글이다(받아 적은 답이 아니다).
    if (lastRoomLine(item)) await mustSave('roomDone', () => toHost(() => host.roomDone({ model: roomModel(lesson, where()) })));
  }

  /* ── 장면 ── */
  async function title(scene) {
    const s = step();
    at.phase = 'scene'; at.done = 0; paintTop();
    layer.clear(); layer.newScene(); tallyAt(0); subs(null); hideMic(); panel(); stageMode('still');
    const place = fan(scene.still, where());
    if (place) placed = place;
    if ('still' in scene) void shots.show(place);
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
    // 뜻이 없는 장면(8화 무대 인사)에서 다시 부를 고친 대사를 모르면, 무대에 오르기 전에 뜻이 붙은 고르기를 먼저 보인다
    const own = scene.noMeaning && OWN_LINES.indexOf(run.ownLine) < 0 ? items.map((x) => (x.slot === 'ownLine' ? itemFor(x, where()) : null)).find((x) => x && !x.skip && !x.pickOf) : null;
    if (own) { layer.clear(); await choosePick(own); }
    await title(scene);
    at.total = items.reduce((n, x) => n + weightOf(x), 0);
    let passedBy = 0;
    for (const [i, item] of items.entries()) {
      at.done = passedBy / at.total; paintTop();
      // 고르기는 펴지 않고 넘긴다: 고른 갈래의 줄은 그 줄을 보이기 바로 앞에 편다(pick)
      await one(item.type === 'choice' ? item : itemFor(item, where()), items[i + 1] ?? null);
      passedBy += weightOf(item);
    }
    const said = sceneLines(scene, where()).filter((x) => x.type === 'student' && line(x.id).spoken).length;
    const saved = saveScene({ scene: scene.n, ...(scene.n === audition ? { dream: run.dream } : {}), said });
    if (scene.n === audition) await rest(saved);
    return { saved };                                  // 저장은 다음 장면과 나란히 간다. 약속을 그대로 돌려주면 여기서 기다리게 된다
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

  // 한 화 안의 부분(6화 「촬영하는 날」) 앞에 서는 카드 한 장: 부분의 제목, 지난 이야기 한 줄, 목표 한 줄. 자리는 이미 다음 장면으로 옮겨졌다.
  // 이어 하기로 이 장면에 바로 들어온 학생에게는 첫 화면이 이 글을 대신 보인다(intro).
  const partAt = (n) => lesson.parts?.find((x) => x.from === n) ?? null;
  // 한 글자 낱말은 다음 낱말에 붙여 둔다(「해 질 녘」이 줄 끝에서 갈리지 않게)
  const tied = (text) => text.split(' ').reduce((a, word, i, all) => a + (/^[가-힣]$/u.test(all[i - 1]) && /^[가-힣]/u.test(word) ? '\u00a0' : ' ') + word);
  const partLines = (part) => [h('p', { class: 'eyebrow' }, words().recap), h('p', { class: 'why' }, tied(T(part.last))), h('p', { class: 'eyebrow' }, words().partGoal), h('p', { class: 'lead' }, tied(T(part.goal)))];
  async function partCard(part, saved) {
    let state = null;
    const calling = layer.phoneView === 'call';         // 통화가 이어지는 자리에서 나뉘면(8화) 통화 화면을 남긴 채 짧은 카드로 묻는다
    if (!calling) void shots.show(stillBefore(lesson, where(), part.from));
    for (;;) {
      const s = step('part');
      hideMic(); subs(null); if (!calling) layer.clear(); S.cardKey = null;
      const chosen = choose(s, (go) => [h('div', { class: 'director part' }, h('h2', {}, T(part.title)), calling ? null : partLines(part),
        h('p', { class: 'fine', role: 'status' }, state === null ? words().saving : state ? words().restSaved : words().partNotYet),
        h('div', { class: 'row main' }, button('pill', 'go-on', words().resume, () => go('on')), button('ghost', 'rest', words().partRest, () => go('rest'))))]);
      cardIn('part');
      if (state === null) void saved.then((ok) => { state = ok; if (isScopeActive(s)) repaint(); });
      const v = await chosen;
      check(s);
      if (v === 'on') return;
      leave();
      check(s);
    }
  }

  /* ── 마지막 장면: 막혔던 한 줄, 처음 보는 대사 둘 ── */
  async function retry(scene) {
    const lines = S.boot.lesson.scene.filter((x) => x.type === 'student'), ids = lines.map((x) => x.id);
    const facts = S.trail?.review?.({ lineIds: ids }) ?? null;
    const plan = facts ? planRevisit(facts, { rank: (id) => ids.indexOf(id) }) : null;
    if (plan) plan.mistakes = plan.mistakes.filter((m) => !offBranch(lesson, where(), facts.history, m.lineId));   // 이어 하기로 갈래를 잊은 창에서, 이번에 하지 않은 갈래의 옛 실수는 다시 시키지 않는다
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
    // 가족을 말해야 하는 문항(8화)은 가족 이야기를 넘어가기로 한 학생에게 내지 않는다
    const { lines, fresh: unseen } = pickNewLines(scene.candidates.filter((c) => !(c.family && run.family === false)), (id) => S.trail?.seen?.(id) ?? null);
    story.fresh = unseen;
    const place = fan(scene.still, where());
    if (place) void shots.show(place);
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
  // 이번 판에서 할 수 있었던 내 줄. 말하지 않고 넘긴 가족 줄은 세지 않는다
  const told = () => myLines(lesson, where(), (id) => line(id).spoken);
  async function wrap(tried, after = null) {
    const s = step('story-wrap');
    at.phase = 'wrap'; paintTop();
    layer.clear(); stageMode('still'); subs(null); hideMic(); S.cardKey = null;
    const last = fan(lesson.assets.wrap ?? null, where());
    if (last) void shots.show(last);
    ui.win.hidden = true;                                // 바로 앞 대사의 「좋아요」가 기록을 덮지 않게
    coachSay(lesson.coach.wrap, s);
    const mine = told();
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
      if (state === 'failed') return h('div', { class: 'save-row' }, h('p', { class: 'lead', role: 'alert' }, w.notSaved), fine(Object.hasOwn(w.saveWhy, reason ?? '') ? w.saveWhy[reason] : w.saveWhy.그밖), button('pill', 'save-again', w.saveAgain, () => go('save')),
        after ? button('ghost', 'go-unsaved', w.goUnsaved, () => go('after')) : null);
      // 마지막 화(8화)는 저장한 뒤에 내 객석부터 쿠키까지 이어진다. 내 길로 가는 단추는 쿠키에 있다
      return h('div', { class: 'save-row' }, h('p', { class: 'fine', role: 'status' }, state === 'account' ? w.savedAccount : w.savedDevice), after ? button('pill', 'next', tx('next'), () => go('after')) : road('pill'));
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
        !lesson.next ? null : h('div', { class: 'next-story' }, lesson.next.image ? h('img', { src: lesson.next.image, alt: '', decoding: 'async' }) : null,
          h('p', { class: 'eyebrow' }, tx('wrapNext')), h('p', { class: 'strong' }, T(lesson.next.title)), h('p', { class: 'fine' }, T(lesson.next.line))),
        saveRow(go))];
    };
    for (;;) {
      // 답이 오기 전에는 저장했다고 말하지 않는다. 자리 저장이 아직 가고 있으면 그것부터 기다린다.
      void saves.then(() => toHost(() => host.finish(result))).then((out) => {
        save = ['account', 'device', 'choose'].includes(out?.result) ? { state: out.result } : { state: 'failed', reason: out?.reason };
        if (ep === 's1e08' && ['account', 'device'].includes(save.state)) run.road = '내 일정';
        if (isScopeActive(s)) repaint();
      }, () => {});
      const asked = choose(s, draw);
      cardIn('today');
      const pressed = await asked;                      // 「다시 저장하기」와 「그 장면 다시 하기」만 이 판을 끝낸다. 「내 길로」는 창을 닫는다
      check(s);
      if (pressed === 'back') return { back: backScene(save.reason).n };
      if (pressed === 'after') return { saved: save.state === 'account' || save.state === 'device' };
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
    const part = run.resumed ? partAt(run.scene) : null;
    const pressed = choose(s, (go) => [h('div', { class: part ? 'intro part' : 'intro' }, part
      ? [h('p', { class: 'k' }, `Scene ${run.scene}`, h('b', {}, T(scene.place))), h('h2', {}, T(part.title)), ...partLines(part), button('pill big', 'resume', words().resume, () => go('go'))]
      : run.resumed
      ? [h('p', { class: 'k' }, `Scene ${run.scene}`, h('b', {}, T(scene.place))), h('h2', {}, T(scene.title)), h('p', { class: 'lead' }, words().resumeLead), button('pill big', 'resume', words().resume, () => go('go'))]
      : [h('h2', { class: 'tight' }, T(lesson.title)), h('div', { class: 'recap' }, h('p', { class: 'eyebrow' }, words().recap), h('p', {}, T(lesson.recap))), h('p', { class: 'lead' }, T(lesson.logline)), h('p', { class: 'fine synth' }, tx('synthetic')),
        button('pill big', 'start', words().start, () => go('go'))])]);
    cardIn('intro');
    await pressed;
    check(s);
    cover(null);
  }

  // 가족 이야기(8화): 들어올 때와 뒤 부분 앞에서 한 번씩 묻는다. 앞에서 고른 것은 골라진 채로 놓이고 바꿀 수 있다. 고른 것은 저장하지 않는다.
  async function askFamily() {
    const s = step();
    hideMic(); subs(null); S.cardKey = null;
    const was = run.family;
    const asked = choose(s, (go) => [h('div', { class: 'pick family', role: 'group', 'aria-label': T(lesson.family.notice) }, h('p', { class: 'lead strong' }, T(lesson.family.notice)),
      h('div', { class: 'pick-row' }, [['see', true, words().familySee], ['pass', false, words().familyPass]].map(([name, v, label]) => h('button', { type: 'button', class: `choice${was === v ? ' was' : ''}`, 'aria-pressed': was === null ? null : String(was === v), data: { go: `family-${name}` }, on: { click: () => go(name) } }, label))))]);
    cardIn('family');
    run.family = await asked === 'see';
    check(s);
    S.boot.lesson.scene = spokenLines(lesson, where());
  }

  /* ── 8화: 끝 화면 뒤 ── */
  // 내 객석: 오늘 도움 없이 말한 줄(이야기의 내 줄과 처음 보는 대사)만큼 켜진다. 엄마에게 답하거나 넘긴 뒤라 예약석은 늘 켜진다. 글 없이 보고 「확인」으로 넘긴다.
  let unaided = 0;
  async function audience(item) {
    const s = step('seats');
    layer.clear(); hideMic(); subs(null); panel();
    await layer.seats(item.hall, Math.min(item.total, unaided), paced(s, reduceMotion()));
    check(s);
    await choose(s, (go) => [goRow(button('pill', 'next', words().seatsOk, () => go('next')))]);
    check(s);
  }
  // 문마다의 보상은 서울행의 조각을 그대로 띄운다. 조각은 8화 마침이 적힌 기록에서만 그리므로, 저장했다는 답을 받은 판에서만 온다.
  let rewarded = false;
  const rewardPieces = () => Promise.all([import('../../s1/화면조각/일정.mjs'), stylesheet(new URL('../../s1/화면조각/조각.css', import.meta.url).href, { must: true })]).then(([m]) => m, () => null);
  async function reward() {
    if (!rewarded) return;
    const s = step('reward');
    layer.clear(); hideMic(); subs(null); panel();
    let frag = null;
    while (!(frag = await Promise.race([rewardPieces(), sleep(s, 8000)]))) {      // 못 받았거나 너무 늦으면 다시 받거나 되감기로 이어 간다
      check(s);
      const v = await choose(s, (go) => [goRow(h('p', { class: 'fine', role: 'status' }, words().rewardLost), button('pill', 'next', tx('next'), () => go('next')), button('ghost', 'again-get', words().againGet, () => go('again')))]);
      check(s); panel();
      if (v === 'next') return;
    }
    check(s);
    const { team, call, addr } = run.application ?? {}, { dream } = where();
    const done = Object.fromEntries(['s1e02', 's1e03', 's1e04', 's1e05', 's1e06', 's1e07', 's1e08'].map((x) => [x, 1]));
    const record = { scenes: [{ id: 's1e01.wrap', at: 1 }], dream, call, team, addr, door: dream, auditionDoor: dream, memberColor: run.memberColor, epDone: done };
    if (!frag.팔화뒤보기(record)) return;
    const control = frag.팔화뒤띄우기(layer.reward(), { 저장소: { 읽기: () => record, 쓰기: () => false, 판: () => 0 }, 이름: { ko: run.student.name, en: run.student.nameEn }, 언어: S.lang });
    rewardWords = control;
    await next(s);
    rewardWords = null;
    control?.떼기?.();
    check(s);
  }
  let rewardWords = null;
  // 되감기: 1화부터 8화까지 장면 하나씩. 이미 들은 말과 이미 본 사진만 쓰고 학생의 녹음은 쓰지 않는다. 아직 없는 사진의 칸은 지나간다.
  async function rewind(item) {
    const reel = item.frames.filter((f) => f.still).map((f) => ({ kind: 'frame', still: f.still, ...(f.voice ? { line: f.voice, who: lesson.speakers[f.voice.speaker].label } : { hold: 2600 }) }));
    layer.clear();
    if (reel.length) await film(reel, { frame: false });
    layer.clear();
  }
  // 쿠키: 엄마의 쪽지 「도착.」 하나. 설명도 예고도 없이 내 길로 간다.
  async function cookie(item) {
    if (item.still) void shots.show(item.still);
    const s = step('cookie');
    layer.clear(); hideMic(); subs(null); panel();
    await sleep(s, 900);
    check(s);
    await layer.chat(item, lesson.speakers, paced(s, true));
    await sleep(s, 1400);
    check(s);
    void choose(s, () => [goRow(road('pill'))]);
  }
  async function ending(items) {
    for (const x of items) {
      const item = itemFor(x, where());
      if (item.view === 'chat') return cookie(item);
      await one(item);
    }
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
      call: opened.call ?? null, application: opened.application ?? null, ownLine: opened.ownLine ?? null, memberColor: opened.memberColor ?? null, road: opened.road ?? null, student: { ...run.student, ...opened.student } });
    run.resumed = run.scene > 1;
    // 이어 하기로 지나온 장면에서 다시 부른 고친 대사도 이 판에서 고른 것이다(복습, 대본 쪽, 모니터가 본다). 그 줄을 다시 지나면 거기서 새로 정한다
    const own = OWN_LINES.indexOf(run.ownLine);
    if (own >= 0) for (const sc of lesson.scenes.slice(0, run.scene - 1)) for (const x of rawLines(sc, where().dream)) if (x.candidates?.[0]?.id === OWN_LINES[0] || x.slot === 'ownLine') run.picked[x.id] ??= x.candidates[own];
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
    if (lesson.family) await askFamily();
    let tried = [], back = false, saved = null;
    const after = lesson.scenes.at(-1).after ?? null;
    for (;;) {
      for (const scene of lesson.scenes.slice(run.scene - 1)) {
        const part = saved && !back ? partAt(scene.n) : null;
        if (part) { await partCard(part, saved); if (lesson.family) await askFamily(); }
        at.scene = scene.n;
        if (scene.kind !== 'review') { ({ saved } = await act(scene)); continue; }
        if (back) continue;                             // 끝 화면에서 되돌아가 다시 한 뒤에는 다시 하기와 새 대사를 되풀이하지 않는다
        S.boot.lesson.scene = spokenLines(lesson, where());
        await title(scene);
        await retry(scene);
        tried = await fresh(scene);
      }
      const out = await wrap(tried, after);
      if (after && !out?.back) {
        const mine = told().filter((x) => { const L = line(x.id); return L.spoken && !L.helped && !L.opened; });
        unaided = mine.length + tried.filter((x) => x.spoke > 0 && !x.firstHinted).length;
        rewarded = out?.saved === true;
        await ending(after);
        return;
      }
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
