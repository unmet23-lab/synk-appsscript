// 선생님이 돌아왔다 — 화면과 흐름. 이야기·정답 판정·되돌리기·저장은 core.mjs, 교실 무대는 stage.mjs, 음성은 voice.mjs,
// 공통 학습 기록과 추천은 learning.mjs(아틀라스). 입구·게임 바·멈춤·결과·코인 줄은 kit/(SYNK LAB PLAY 키트)의 뼈대다.
// 게임은 한 화면(스크롤 없음): 위(넓은 화면은 왼쪽)는 누르는 교실, 아래(오른쪽)는 종이 판 —
// 이야기를 읽을 때는 말하는 사람과 대사·다음, 부탁을 할 때는 부탁 한 문장 · 친구 → 물건 → 놓을 곳 · 다시 듣기·힌트·되돌리기.
import { StoryGame, migrateNote } from './core.mjs';
import { EPISODE } from './story.mjs';
import { StoryStage, names, sprite } from './stage.mjs';
import { StoryAudio } from './audio.mjs';
import { StoryVoice } from './voice.mjs';
import { VOICE_LINE_BY_ID, voiceForMission } from './voice-lines.mjs';
import { createStoryLearning, skillReport, assignmentMissions, storyTargetLabel, missionMetadata, SKILL_LABELS, returnLine } from './learning.mjs';
import { $, $$, esc, fitText } from './kit/lab.mjs';

// Restore the verified account before reading progress or enabling play.
await globalThis.SynkPlayAccount.ready();

const QA = new URLSearchParams(location.search).has('qa');
const game = new StoryGame(), audio = new StoryAudio();
// 새 길(Atlas 재설계 4-6d — 단계4_계획 §23-7 · §23-8): 게임 문이 있거나 로컬 개발 깃발(?atlas=next)이 있으면 새 길 모듈(atlas-next-play.mjs)을
// 불러 새 코치를 learning.mjs와 같은 겉으로 받는다. 셸이 지금 판이라고 하면(null) 옛 길로 연다. 문도 깃발도 없으면 옛 코치를 지금처럼 이
// 자리에서 동기로 만든다. 판을 다시 정해 새 길의 겉이 닫히면 다음 판을 열 때(start) 문을 다시 연다 — 그래서 learning은 바뀔 수 있다.
const openOldLearning = () => createStoryLearning({ storage: localStorage });
async function openNextLearning() {
  try { return await (await import('./atlas-next-play.mjs')).openStoryLearning({ win: window, old: openOldLearning }); }
  catch { return createStoryLearning({ runtime: {} }); }   // 새 길 모듈을 싣지 못했다 — 새 길이 맡은 판이라 옛 길을 열지 않고 기록 없이 논다
}
// 새 길 문 확인 — 키트의 nextDoor · devFlag와 같은 조건을 키트 없이 본다(원본 play-common/atlas-gate.mjs를 글자 그대로 옮김).
// 꺼진 판은 키트를 받지 않으므로 키트를 못 받아도(404 · 응답 없음 · 깨진 글) 게임이 열린다(5-3 게임). 키트는 새 길 모듈이 부른다.
function atlasGate(win) {
  for (const up of [win?.parent, win?.top]) {
    if (!up || up === win) continue;
    try {
      if (up.SYNKAtlasGame && typeof up.SYNKAtlasGame.open === 'function') return true;
    } catch {
      // 다른 출처 — 문이 없다
    }
  }
  try {
    if (!/^(localhost|127\.0\.0\.1|\[::1\]|.+\.localhost)$/.test(win.location.hostname)) return false;
    if (new URLSearchParams(win.location.search).get('atlas') !== 'next') return false;
    return !(win.parent && win.parent !== win && win.parent.SYNKLearningHost);
  } catch {
    return false;
  }
}

let learning = atlasGate(window) ? await openNextLearning() : openOldLearning();
const initialScope = learning.progressScope();
const STORAGE = initialScope.persistent ? initialScope.key : null;
const STORY_MISSIONS = EPISODE.acts.flatMap((a) => a.missions), ALL_MISSIONS = [...STORY_MISSIONS, ...EPISODE.review];
const SPEAKER = { teacher: '선생님', yuzu: '유주', noya: '노야', mongle: '몽글', narrator: '이야기' };
const SUBJECT = { yuzu: '유주가', noya: '노야가' };
const FRIENDS = ['yuzu', 'noya'];
const OBJECT = { snacks: '과자를', paper: '종이를', cake: '케이크를', ribbon: '리본을', flowers: '꽃을', letter: '편지를' };
const DID = { box: '상자 안에 넣었어요', drawer: '서랍 안에 넣었어요', table: '책상 위에 놓았어요', shelf: '선반 위에 놓았어요', board: '칠판에 붙였어요', bin: '쓰레기통에 버렸어요' };
const announce = (text) => { const n = $('#sr-live'); n.textContent = ''; requestAnimationFrame(() => { n.textContent = text; }); };

// 공통 코인 스크립트(collection.js)를 읽지 못했으면 코인 줄을 숨긴다(모듈은 본문 끝 스크립트 뒤에 돈다).
if (!globalThis.SynkPlayCollection) for (const n of $$('.synk-collection-line')) n.hidden = true;

/* ── 음성: 한 번에 한 문장. 실제로 소리가 시작될 때 그 글의 도움으로 기록한다 ── */
let voiceKey = '', voiceHelpSerial = 0;
const voice = new StoryVoice({
  audio,
  onStatus: (s) => { $('#voice-status').textContent = s.message; $('#voice-status').dataset.state = s.state; },
  onStarted: (line) => {
    // 결과 화면에서 다시 듣는 것은 복습이라 도움으로 세지 않는다
    if (game.phase === 'complete') return;
    const ids = line.assistanceMissionIds;
    const source = ['mission', 'explanation', 'feedback'].includes(line.category) ? line.category : 'dialogue';
    if (!ids.length) return;
    game.markAudioHelp(ids, { source, voiceId: line.id });
    learning.help(ids, { kind: 'audio', source, requestId: `${line.id}:${++voiceHelpSerial}` });
    persist();
  },
});
voice.readingOnly = new URLSearchParams(location.search).get('reading') === '1';
// 입구에서 고른 도움 방식(순간 맞춤 선언 FLOW_VOICE)이 자동 읽기의 처음 값을 정한다. 이 판에서 누른 단추가 언제나 이긴다.
// WORLD 읽기 과제는 읽기 확인이라, 단계별 도움을 고르지 않았다면 부탁은 누를 때만 읽어 준다.
const chosenVoice = learning.voiceDefault({ target: !!learning.assignment() });
voice.automatic = chosenVoice;

/* ── 상태 ── */
let saved = null, started = false, busy = false, placing = null, teacherVisible = false, resultsShown = false;
let feedback = null;   // 판의 쪽지: {type: wrong|right|hint|tip|undo, text, voiceId, …}
let activeId = null;   // 지금 판에 크게 보이는 부탁
let notes = [], coinRound = null, coinState = 'idle', practiceFocus = null, gentleShown = null;

function loadSaved() {
  saved = null;
  try { const raw = STORAGE ? JSON.parse(localStorage.getItem(STORAGE)) : null; if (raw?.game && new StoryGame().restore(raw.game)) saved = raw; } catch { /* 저장 없음 */ }
}
function persist() {
  // 맞춤 연습은 한 장면짜리 판이라 하던 이야기의 저장본을 덮지 않는다.
  if (practiceFocus) return;
  try {
    const scope = learning.progressScope();
    if (!learning.assignment() && STORAGE && scope.persistent && scope.key === STORAGE)
      localStorage.setItem(STORAGE, JSON.stringify({ version: 2, game: game.snapshot(), notes: notes.slice(-60), coinRound, coinPaid: coinState === 'done' }));
  } catch { /* 저장이 막힌 브라우저 */ }
}
function rememberLine(line) {
  const key = `${game.phase}:${game.actIndex}:${game.dialogueIndex}`;
  if (line && !notes.some((n) => n.key === key)) notes.push({ ...line, voiceId: game.currentVoiceLine?.id, key });
}

const stage = new StoryStage($('#stage'), { onActor: selectActor, onObject: selectObject, onPlace: place, onCancel: cancelHeld }, {
  // 휴대폰에서 종이 판이 교실 아래를 살짝 덮는다. 그 아래에는 아무것도 두지 않는다.
  coveredBottom: () => {
    const s = $('#stage').getBoundingClientRect(), p = $('#sheet').getBoundingClientRect();
    return p.left < s.right - 1 && p.right > s.left + 1 ? Math.max(0, s.bottom - p.top) : 0;
  },
});

/* ── 화면 ── */
function show(id) {
  for (const s of ['lobby', 'game', 'results']) $('#' + s).hidden = s !== id;
  window.scrollTo(0, 0);
}
const playing = () => ['play', 'review'].includes(game.phase);
const done = (m) => game.completedIds.includes(m.id);
const open = () => game.missions.filter((m) => !done(m));
const available = () => open().filter((m) => (m.requires || []).every((id) => game.completedIds.includes(id)));
const activeMission = () => game.missions.find((m) => m.id === activeId) || game.missions[0];
function storyPool() {
  const target = learning.assignment();
  if (!target) return STORY_MISSIONS;
  const ids = new Set(assignmentMissions(ALL_MISSIONS, target).map((m) => m.id));
  return EPISODE.acts.filter((a) => a.missions.some((m) => ids.has(m.id))).flatMap((a) => a.missions);
}

/** 기록을 보고 지금 할 수 있는 부탁 중 먼저 할 것(순서 조건을 지킨다). 없으면 남은 첫 부탁. */
function recommended() {
  const ready = available(), focus = ready.find((m) => m.id === practiceFocus);
  if (focus) return focus;
  const plan = ready.length > 1 ? learning.recommend(ready) : null;
  return ready.find((m) => m.id === plan?.selected?.missionId) || ready[0] || open()[0] || null;
}

/* ── 입구 ── */
function renderLobby() {
  started = false; resultsShown = false; voice.stop();
  learning.endRun?.();   // 새 길: 그만두면 판을 기록 없이 닫는다(옛 겉에는 없다)
  loadSaved();
  const target = learning.assignment();
  $('#resume').hidden = !(saved && !target);
  practiceFocus = null;
  paintMissedButton();
  if (target) {
    const n = assignmentMissions(ALL_MISSIONS, target).length;
    $('#l-title').innerHTML = `목표 부탁 <b>${n}개</b>`;
    $('#l-reason').textContent = storyTargetLabel(target);
  } else {
    $('#l-title').innerHTML = '부탁 <b>6개</b> · 장면 3';
    $('#l-reason').textContent = lobbyReason();
  }
  $('#voice-note').hidden = !(!chosenVoice && !voice.automatic && !voice.readingOnly);
  $('#voice-note').textContent = '고른 도움 방식에 맞춰, 부탁은 「다시 듣기」를 누를 때만 소리로 읽어 줘요.';
  syncToggles(); accountStatus();
  show('lobby');
}
function paintMissedButton() {
  const button = $('#practice-missed'), hide = !!learning.assignment() || !learning.missedPractice();
  // 누르고 있던 단추가 쓰기 권한을 잃어 사라지면 포커스를 시작 단추로 옮긴다(그 밖의 포커스는 건드리지 않는다).
  if (hide && !button.hidden && document.activeElement === button) $('#start').focus({ preventScroll: true });
  button.hidden = hide;
  paintSupportOffer();
  // 근거가 있는 재방문: 그 연습이 첫 행동이고 이야기 시작은 그다음이다. 약한 제안과 과제는 기존 순서 그대로다.
  const first = !hide || (!$('#support-offer').hidden && $('#support-offer').classList.contains('first'));
  $('#start').className = `felt-cta ${first ? 'cream' : 'coral'}`;
  $('#lobby').classList.toggle('has-return', first);
}
// 약한 제안은 같은 부탁을 두 번 권하지 않고, 하던 이야기가 남아 있으면 내지 않는다(그 부탁은 아직 「지난번」이 아니다).
const gentleKey = () => STORAGE ? `${STORAGE}.gentle-offer` : null;
function gentleSeen(offer) {
  if (offer.rowId === gentleShown) return false;
  try { const key = gentleKey(); if (!key || localStorage.getItem(key) === offer.rowId) return true; localStorage.setItem(key, offer.rowId); } catch { return true; }
  gentleShown = offer.rowId; return false;
}
function currentOffer() {
  const offer = learning.supportedOffer();
  if (offer?.strength !== 'gentle') return offer;
  return (saved && saved.game?.phase !== 'complete') || gentleSeen(offer) ? null : offer;
}
function paintSupportOffer() {
  const offer = currentOffer(), box = $('#support-offer');
  // 누르고 있던 단추가 쓰기 권한을 잃어 사라지면 포커스를 시작 단추로 옮긴다(놓친 부탁 단추와 같다).
  if (!offer && !box.hidden && box.contains(document.activeElement)) $('#start').focus({ preventScroll: true });
  box.hidden = !offer;
  if (!offer) return;
  // 강한 근거는 #l-reason이 같은 문장을 말하므로 여기서는 숨기고 단추만 시작 앞에 둔다. 약한 제안은 주요 단추 뒤에 그대로 둔다.
  const repeated = offer.strength === 'repeated', go = $('#support-go'), anchor = repeated ? $('#start') : $('#resume');
  if (repeated ? box.nextElementSibling !== anchor : box.previousElementSibling !== anchor) {
    const focused = document.activeElement === go;
    if (repeated) anchor.before(box); else anchor.after(box);
    if (focused) go.focus({ preventScroll: true });
  }
  box.classList.toggle('first', repeated);
  $('#support-line').hidden = repeated;
  $('#support-line').textContent = offer.line;
  go.className = repeated ? 'felt-cta coral' : 'chip-btn';
  $('#support-go span').textContent = offer.action;
  $('#support-go').dataset.mission = offer.missionId;
}
function lobbyReason() {
  const missed = learning.missedPractice();
  // 강한 근거의 구체적인 안내는 입구 맨 위 이 칸에서 말한다(휴대폰에서 시작·이어 하기 뒤로 밀리지 않게).
  const offer = missed ? null : learning.supportedOffer();
  const line = missed ? returnLine(missed) : offer?.strength === 'repeated' ? offer.line : null;
  if (line) return `${line}${saved ? ' 하던 이야기는 이어 하기로 계속할 수 있어요.' : ''}`;
  if (saved) return '지난번에 하던 이야기가 남아 있어요. 이어서 하거나 처음부터 시작해요.';
  // 새 길은 옛 요약의 여섯 상태를 읽지 않는다(§23-6).
  const focus = learning.atlasNext ? null : skillReport(learning.summary()).find((s) => ['practice', 'review'].includes(s.status));
  if (focus) return `지난번에는 ‘${focus.label}’가 조금 어려웠어요. 이번 이야기에서 한 번 더 해 봐요.`;
  return '부탁 6개를 풀면 이야기가 끝나요. 마지막에는 조금 바뀐 부탁 3개가 더 있어요.';
}

/* ── 시작·이어 하기 ── */
let renewing = false;
async function start(resume = false, practiceId = null) {
  // 새 길: 판을 다시 정해 겉이 닫혔으면 이 판을 열 때 문을 다시 연다 — 새 길이면 새 겉, 지금 판이면 옛 길(옛 겉에는 retired가 없다).
  // 다시 여는 동안 입구 단추를 또 누르면 그 누름은 버린다 — 먼저 누른 시작만 판을 연다(끝 판 C2).
  if (learning.retired) {
    if (renewing) return;
    renewing = true;
    try { learning = await learning.renew(); } finally { renewing = false; }
  }
  const target = learning.assignment(), targetMissions = target ? assignmentMissions(ALL_MISSIONS, target) : null;
  if (target && !targetMissions.length) { $('#lobby-note').hidden = false; $('#lobby-note').textContent = '과제 부탁을 불러오지 못했어요. WORLD에서 다시 열어 주세요.'; return; }
  if (target) resume = false;
  if (busy) return;
  voice.stop(); voiceKey = ''; started = true; feedback = null; activeId = null; resultsShown = false;
  gentleShown = null;   // 이 입구에서 다시 그릴 때만 유지한다. 판을 하고 돌아온 입구는 저장된 기록을 보고 같은 부탁을 다시 권하지 않는다.
  practiceFocus = !target && !resume ? practiceId : null;
  stage.reset(); teacherVisible = false;
  if (resume && saved && game.restore(saved.game)) {
    notes = Array.isArray(saved.notes) ? saved.notes.filter((n) => n && typeof n.text === 'string' && typeof n.speaker === 'string').map(migrateNote).slice(-60) : [];
    teacherVisible = game.phase !== 'opening' || game.dialogueIndex >= 3;
    stage.teacher(teacherVisible);
    coinRound = typeof saved.coinRound === 'string' ? saved.coinRound : (globalThis.SynkPlayCollection?.roundId('story-classroom') || null);
    coinState = saved.coinPaid === true ? 'done' : 'idle';
  } else {
    if (target) game.startPractice(targetMissions.map((m) => m.id)); else if (practiceFocus) game.startPractice([practiceFocus]); else game.restart();
    notes = [];
    // 공통 코인(play-common): 이 판의 번호. 끝까지 마친 판에 한 번만 받는다. 맞춤 연습은 한 장면이라 코인이 없다(이야기 한 판을 마친 것이 아니다).
    coinRound = practiceFocus ? null : globalThis.SynkPlayCollection?.roundId('story-classroom') || null;
    coinState = 'idle';
  }
  $('#r-coins').textContent = coinState === 'done' ? '이번 판 보상은 벌써 차고에 들어갔어요.' : '';
  // 새 길은 이 판에서 낼 제시 수를 판 길이로 코치에 넘긴다(첫 제시 앞 startSet — 옛 겉은 읽지 않는다).
  learning.beginRun({ restored: resume, length: game.missionsAhead().length });
  if (game.phase !== 'complete') show('game');
  render();
  void audio.start().then(syncToggles);
  if (game.phase !== 'complete') (playing() ? $('#ask-line') : $('#dialogue-next')).focus?.({ preventScroll: true });
}

/* ── 그리기 ── */
function render() {
  if (!started) return;
  const complete = game.phase === 'complete' && !busy;
  if (complete) { if (!resultsShown) showResults(); persist(); voice.stop(); return; }
  // 옮기는 동안(busy)은 장면이 끝났어도 부탁 판을 그대로 둔다(친구가 다 옮긴 뒤 이야기로 넘어간다)
  const asking = playing() || busy;
  $('#beat').hidden = asking; $('#ask').hidden = !asking;
  renderHud();
  if (asking) renderAsk(); else renderBeat();
  stage.update(game);
  persist(); setVoice(); accountStatus(); syncVoice();
}

function renderHud() {
  const p = game.phase, review = p === 'review';
  $('#g-scene').textContent = practiceFocus ? '연습' : p === 'opening' ? '시작' : p === 'ending' ? '끝' : review ? '마지막' : `${game.actIndex + 1} / 3`;
  const pool = practiceFocus ? game.missions : review ? EPISODE.review : storyPool();
  const n = pool.filter((m) => game.completedIds.includes(m.id)).length;
  const text = `${n} / ${pool.length}`;
  if ($('#g-done').textContent !== text) {
    $('#g-done').textContent = text;
    const pill = $('#g-done-wrap'); pill.classList.remove('punch'); void pill.offsetWidth; pill.classList.add('punch');
  }
}

/** 이야기를 읽을 때: 말하는 사람(펠트 이름표 + 얼굴)과 대사, 다음 */
function renderBeat() {
  const line = game.currentLine, who = line?.speaker || 'narrator';
  rememberLine(line);
  $('#b-avatar').dataset.who = who;
  $('#b-who').textContent = SPEAKER[who] || '이야기';
  $('#b-where').textContent = beatPlace();
  $('#b-line').textContent = line?.text || '';
  // 넓은 화면은 이 장면에서 앞서 읽은 대사를 위에 흐리게 남긴다(휴대폰은 지금 대사만)
  const before = game.currentLines.slice(Math.max(0, game.dialogueIndex - 4), game.dialogueIndex);
  $('#b-history').replaceChildren(...before.map((l) => {
    const li = document.createElement('li');
    li.innerHTML = `<b>${esc(SPEAKER[l.speaker] || '이야기')}</b> ${esc(l.text)}`;
    return li;
  }));
  const last = game.dialogueIndex === game.currentLines.length - 1;
  const label = !last ? '다음'
    : game.phase === 'intro' ? '부탁 보기'
      : game.phase === 'outro' ? (game.actIndex < EPISODE.acts.length - 1 && !game.practice ? '다음 장면' : '다음')
        : game.phase === 'ending' ? (game.reviewAhead ? '마지막 정리' : '결과 보기') : '다음';
  $('#dialogue-next span').textContent = label;
  $('#dialogue-next').disabled = busy;
  $('#beat-undo').hidden = !(game.phase === 'outro' && game.canUndo);
  $('#beat-undo').disabled = busy;
  if (line?.speaker === 'teacher' && !teacherVisible) { teacherVisible = true; stage.teacher(true); audio.play('door'); }
}
function beatPlace() {
  if (game.phase === 'opening') return '교실에서 생긴 일';
  if (game.phase === 'ending') return '오늘은 특별한 날';
  const act = EPISODE.acts[game.actIndex];
  return `장면 ${game.actIndex + 1} · ${act.title.replace(/^\d+\s*·\s*/, '')}`;
}

/** 부탁을 할 때: 탭(부탁 1·2·3) · 부탁 한 문장 · 고른 것(친구 → 물건 → 놓을 곳) 또는 쪽지 · 도구 */
function renderAsk() {
  const missions = game.missions;
  // 부탁 글은 탭 하나만 누르면 보인다. 기록(아틀라스)은 이 장면의 부탁을 모두 보여 준 것으로 연다(전처럼 모든 응답이 기록되게).
  for (const m of missions) learning.present(m, { record: game.records.find((r) => r.id === m.id), visible: true });
  if (!missions.some((m) => m.id === activeId)) activeId = recommended()?.id || missions[0].id;
  const m = activeMission(), target = learning.assignment();
  const tabs = $('#ask-tabs');
  tabs.hidden = missions.length < 2;
  tabs.replaceChildren(...missions.map((x, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = `ask-tab${done(x) ? ' done' : ''}`; b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(x.id === m.id)); b.dataset.mission = x.id;
    b.innerHTML = `<span>부탁 ${i + 1}</span>${done(x) ? '<i class="tick" aria-hidden="true"></i>' : ''}`;
    b.setAttribute('aria-label', `부탁 ${i + 1}${done(x) ? ' · 완료' : ''}`);
    b.onclick = () => { if (activeId === x.id) return; activeId = x.id; feedback = null; render(); };
    return b;
  }));
  const review = game.phase === 'review';
  $('#ask-kicker').textContent = done(m) ? '마친 부탁'
    : target && assignmentMissions([m], target).length ? '이번 목표'
      : m.id === practiceFocus ? '연습할 부탁' : review ? '바뀐 부탁' : '선생님의 부탁';
  const say = $('#ask-line');
  say.dataset.text = m.text;
  say.classList.toggle('done', done(m));
  fitText(say, { maxLines: 2, minPx: 15 });
  renderSteps(); renderNote();
  // 넓은 화면: 이 장면의 다른 부탁도 판 아래에 짧게 보인다(누르면 그 부탁으로)
  $('#ask-others').replaceChildren(...missions.filter((x) => x.id !== m.id).map((x) => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.type = 'button'; b.className = `other${done(x) ? ' done' : ''}`;
    b.innerHTML = `<small>부탁 ${missions.indexOf(x) + 1}${done(x) ? ' · 마침' : ''}</small><span>${esc(x.text)}</span>`;
    b.onclick = () => { activeId = x.id; feedback = null; render(); };
    li.append(b);
    return li;
  }));
  $('#ask-middle').classList.toggle('noted', !!feedback);
  fitNote();
  $('#hint').disabled = busy || done(m);
  $('#undo').disabled = busy || !game.canUndo;
}

/** 고른 친구·물건을 둘 다 쓰는 열린 부탁이 딱 하나면 그 탭을 보여 준다(여럿이면 보던 탭 그대로). 판의 문장이 고른 것과 맞게. */
function followPicks() {
  if (!game.actor && !game.held) return;
  const fits = open().filter((m) => (!game.actor || m.actor === game.actor) && (!game.held || m.object === game.held));
  if (fits.length === 1) activeId = fits[0].id;
  else if (done(activeMission())) activeId = recommended()?.id || activeId;
}
/** 보이는 부탁이 지금 고른 것과 맞는지(안 맞으면 고른 것 위에 「지금 고른 것」) */
function picksMatch() {
  const m = activeMission();
  return !done(m) && (!game.actor || m.actor === game.actor) && (!game.held || m.object === game.held);
}

/** 판 가운데 칸이 넘치지 않게: 넓은 화면은 다른 부탁 목록을 먼저 접고, 쪽지는 짧은 판(반응 대사 → 고치는 법 한 줄),
 *  그래도 넘치면 글자와 여백을 조금 줄인다. 안쪽 스크롤 없이 쪽지가 다 보이게 한다. */
function fitNote() {
  const note = $('#note'), mid = $('#ask-middle');
  note.classList.remove('compact', 'tight'); mid.classList.remove('crowded');
  if ($('#ask').hidden) return;
  const over = () => mid.scrollHeight > mid.clientHeight + 1;
  if (over()) mid.classList.add('crowded');
  if (note.hidden) return;
  if (over()) note.classList.add('compact');
  if (over()) note.classList.add('tight');
}

/** 고른 것: 펠트 단추 셋이 고른 친구·물건·놓을 곳의 그림으로 채워진다 */
function renderSteps() {
  const list = $('#steps');
  const picks = [['actor', '친구', game.actor], ['object', '물건', game.held || placing?.object], ['place', '놓을 곳', placing?.destination]];
  const now = picks.findIndex(([, , v]) => !v);
  list.replaceChildren(...picks.map(([key, label, value], i) => {
    const li = document.createElement('li');
    li.className = `step${value ? ' filled' : ''}${i === now ? ' now' : ''}`;
    li.dataset.step = key;
    const badge = document.createElement(key === 'object' && value ? 'button' : 'span');
    badge.className = 'step-badge';
    if (key === 'object' && value) { badge.type = 'button'; badge.disabled = busy; badge.setAttribute('aria-label', `${names[value]} 내려놓기`); badge.onclick = cancelHeld; }
    if (value) badge.append(thumb(value)); else badge.textContent = String(i + 1);
    const text = document.createElement('span');
    text.className = 'step-text';
    text.innerHTML = `<small>${label}</small><b>${value ? esc(names[value]) : i === now ? '고르기' : '&nbsp;'}</b>`;
    li.append(badge, text);
    return li;
  }));
  $('#steps-label').hidden = busy || (!game.actor && !game.held) || picksMatch();
}
function thumb(id) {
  // 친구는 얼굴만 둥글게 보인다(그림은 style.css의 data-who 자리). 물건은 그림 전체.
  if (FRIENDS.includes(id)) { const face = document.createElement('i'); face.className = 'thumb face'; face.dataset.who = id; return face; }
  const img = document.createElement('img');
  img.alt = ''; img.className = `thumb thumb-${id}`;
  img.src = `./assets/${sprite(id)[0]}.webp`;
  return img;
}

/** 쪽지: 틀리면 교실에서 일어난 일과 고치는 법(빨간 X 없이), 맞으면 체크 배지, 힌트·안내 */
function renderNote() {
  const note = $('#note');
  note.hidden = !feedback;
  if (!feedback) { note.className = 'note'; note.replaceChildren(); return; }
  const f = feedback;
  note.className = `note ${f.type}`;
  if (f.type === 'wrong' || f.type === 'right') {
    // 교실에서 일어난 일(happened) · 반응한 인물의 대사(reaction) · 고치는 법 한 줄(fix). 판이 좁으면 happened를 접는다(fitNote)
    const mv = f.result.moved, who = f.result.speaker || 'teacher';
    const happened = `${SUBJECT[mv.actor]} ${OBJECT[mv.object]} ${DID[mv.destination]}.`;
    const head = f.type === 'right' ? `<span class="done-head">부탁 ${game.missions.indexOf(f.mission) + 1} 완료!</span> ` : '';
    const icon = f.type === 'right' ? '<i class="note-icon check" aria-hidden="true"></i>' : `<span class="avatar small" data-who="${who}" aria-hidden="true"><i></i></span>`;
    note.innerHTML = `${icon}<div class="note-body"><b>${head}<span class="happened">${esc(happened)}</span></b>`
      + `<p class="reaction"><span class="by">${esc(SPEAKER[who] || '')}</span> “${esc(f.result.message)}”</p>`
      + (f.type === 'wrong' ? `<small class="fix">${esc(fixLine(f.result.kind))}</small>` : '') + '</div>';
  } else {
    const kicker = { hint: '작은 힌트', undo: '되돌렸어요', tip: '' }[f.type] || '';
    const who = f.speaker && SPEAKER[f.speaker] && f.type !== 'undo' ? `<span class="by">${esc(SPEAKER[f.speaker])}</span> ` : '';
    note.innerHTML = `<i class="note-icon ${f.type}" aria-hidden="true"></i><div class="note-body">${kicker ? `<b>${kicker}</b>` : ''}<p>${who}${esc(f.text)}</p></div>`;
  }
}
function fixLine(kind) {
  if (kind === 'actor') return '되돌리기를 누르거나, 부탁에 나온 친구로 다시 옮겨요.';
  if (kind === 'order') return '되돌리기를 누르고, 먼저 할 일부터 해요.';
  if (kind === 'object') return '되돌리기를 누르고, 부탁에 나온 물건을 찾아요.';
  return '되돌리기를 누르거나, 부탁을 한 번 더 읽어요.';
}

/* ── 조작 ── */
function selectActor(id) {
  if (busy || !game.selectActor(id)) return;
  feedback = null; followPicks(); audio.play('select'); render();
}
function selectObject(id) {
  if (busy || !playing()) return;
  if (!game.actor) { feedback = { type: 'tip', text: '누가 옮길지 먼저 골라 주세요. 유주나 노야를 눌러요.' }; render(); return; }
  if (!game.selectObject(id)) return;
  feedback = null; followPicks(); audio.play('pickup'); render();
}
function cancelHeld() { if (busy || !game.held) return; game.held = null; feedback = null; render(); }

async function place(destination) {
  if (busy || !playing()) return;
  const actor = game.actor, object = game.held, result = game.place(destination);
  if (result.mission && result.moved) {
    const record = game.records.find((r) => r.id === result.mission.id);
    learning.recordResponse(result, { attemptNo: record.attempts, requestId: `${result.mission.id}:${record.attempts}` });
  }
  if (!result.moved) { feedback = { type: 'tip', text: result.message, speaker: result.speaker, voiceId: result.voiceId }; render(); return; }
  busy = true; stage.busy = true; placing = { object, destination }; feedback = null;
  if (result.mission) activeId = result.mission.id;
  audio.play('place'); render();
  try { await stage.act(actor, object, destination, result, game.scene); } finally { busy = false; stage.busy = false; placing = null; }
  audio.play(result.correct ? 'success' : 'mistake');
  if (result.correct) {
    popAt(object, result.actComplete ? (game.phase === 'complete' ? '모두 완성!' : '장면 완성!') : '부탁 완료!');
    if (result.actComplete) { feedback = null; if (game.phase === 'ending' || game.phase === 'complete') audio.play('reveal'); }
    else {
      // 마친 부탁 탭에 체크 배지, 판은 바로 다음 부탁을 보여 준다(쪽지가 방금 한 일을 알려 준다).
      // 다음 부탁은 친구부터 새로 고른다(앞 부탁의 친구가 남아 다음 문장과 어긋나지 않게)
      feedback = { type: 'right', result, mission: result.mission, voiceId: result.voiceId };
      game.actor = null;
      activeId = recommended()?.id || activeId;
    }
    announce(result.actComplete ? '장면의 부탁을 모두 마쳤어요.' : `부탁 완료. ${result.message}`);
  } else {
    feedback = { type: 'wrong', result, mission: result.mission, voiceId: result.voiceId };
    announce(`${SUBJECT[actor]} ${OBJECT[object]} ${DID[destination]}. ${result.message}`);
  }
  render();
}
function undo() {
  if (busy || !game.undo()) return;
  followPicks();   // 되돌리면 그때 고른 친구·물건이 돌아온다
  feedback = { type: 'undo', text: '한 번 전으로 돌아왔어요. 부탁을 다시 읽어 봐요.' };
  audio.play('page'); render();
}
function hint() {
  if (busy || !playing()) return;
  const m = activeMission(), r = game.help(m && !done(m) ? m.id : undefined);
  if (r.mission) {
    activeId = r.mission.id;
    learning.help(r.mission.id, { kind: 'text', revealsAnswer: true, requestId: `hint:${r.mission.id}:${game.records.find((x) => x.id === r.mission.id).helpCount}` });
  }
  feedback = { type: r.mission ? 'hint' : 'tip', text: r.message, voiceId: r.voiceId, speaker: r.speaker };
  audio.play('page'); render();
}
function advance() {
  if (busy) return;
  feedback = null;
  if (!game.advance()) return;
  audio.play('page');
  if (playing()) activeId = recommended()?.id || null;
  render();
  if (playing()) $('#ask-line').focus?.({ preventScroll: true });
}

function popAt(id, text) {
  const p = $('#pop'), pt = stage.pointOf(id);
  if (!pt) return;
  p.textContent = text; p.hidden = false;
  p.style.left = `${pt.x}px`; p.style.top = `${Math.max(28, pt.y - 18)}px`;
  p.classList.remove('go'); void p.offsetWidth; p.classList.add('go');
  clearTimeout(popAt.t); popAt.t = setTimeout(() => { p.hidden = true; }, 1000);
}

/* ── 음성 ── */
function voiceLines() {
  if (feedback?.voiceId) return [VOICE_LINE_BY_ID[feedback.voiceId]];
  if (playing()) return open().map((m) => voiceForMission(m.id));
  return [game.currentVoiceLine].filter(Boolean);
}
function syncVoice() {
  const lines = voiceLines(), key = lines.map((l) => l.id).join('|');
  if (key === voiceKey) return;
  voiceKey = key; void voice.speak(lines);
}
/** 다시 듣기: 쪽지가 있으면 그 말, 부탁 중이면 지금 보는 부탁, 이야기 중이면 지금 대사 */
function replay() {
  const lines = feedback?.voiceId ? [VOICE_LINE_BY_ID[feedback.voiceId]] : playing() ? [voiceForMission(activeMission().id)] : [game.currentVoiceLine].filter(Boolean);
  void voice.speak(lines, { manual: true });
}
function setVoice() {
  const off = voice.readingOnly || !audio.enabled;
  const mode = voice.readingOnly ? '소리 없이 읽는 중' : !audio.enabled ? '소리 꺼짐' : '';
  for (const [btn, pill] of [['#beat-replay', '#beat-mode'], ['#ask-replay', '#ask-mode']]) {
    $(btn).hidden = off; $(pill).hidden = !off; $(pill).textContent = mode;
  }
  if (voice.readingOnly) voice.status('reading', '소리 없이 글만 읽는 중이에요.');
  else if (!audio.enabled) voice.status('muted', '소리가 꺼져 있어요.');
}
function syncToggles() {
  for (const t of $$('[data-sound-toggle]')) {
    t.setAttribute('aria-pressed', String(audio.enabled));
    if (t.hasAttribute('data-sound-label')) t.textContent = audio.enabled ? '소리 켜짐' : '소리 꺼짐';
    else t.setAttribute('aria-label', audio.enabled ? '소리 끄기' : '소리 켜기');
  }
  for (const t of [$('#voice-auto'), $('#voice-auto-2')]) { t.setAttribute('aria-pressed', String(voice.automatic)); t.textContent = `대사 읽어 주기 ${voice.automatic ? '켜짐' : '꺼짐'}`; }
  for (const t of [$('#reading-mode'), $('#reading-mode-2')]) { t.setAttribute('aria-pressed', String(voice.readingOnly)); t.textContent = `소리 없이 읽기 ${voice.readingOnly ? '켜짐' : '꺼짐'}`; }
}
function toggleSound() { audio.toggle(); voice.stop(); syncToggles(); setVoice(); if (started) { voiceKey = ''; render(); } }
function toggleAuto() { voice.automatic = !voice.automatic; voice.stop(); syncToggles(); setVoice(); if (started && voice.automatic) void voice.speak(voiceLines()); }
function toggleReading() {
  voice.readingOnly = !voice.readingOnly; voice.stop(); syncToggles(); setVoice();
  if (started) { voiceKey = ''; render(); }
  if (!started) $('#voice-note').hidden = !(!chosenVoice && !voice.automatic && !voice.readingOnly);
}

/* ── WORLD 계정(입구 아래) ── */
function accountStatus() {
  const status = learning.status(), scope = learning.progressScope();
  $('#account-sign-in').hidden = scope.scope === 'account'; $('#account-sign-out').hidden = scope.scope !== 'account';
  $('#account-sync').hidden = !['offline', 'blocked', 'error'].includes(status.phase);
  const waiting = /다른 탭/.test(status.warning || '');
  $('#account-status').textContent = (waiting ? '학습 기록을 기다리는 중이에요. 다른 탭에서 쓰고 있다면 그 탭을 닫아 주세요. 그러면 여기서 이어서 저장해요.' : status.warning) || ({
    unavailable: '학습 기록을 저장할 수 없어 이번 이야기만 연습해요.',
    synced: '학습 기록이 WORLD 계정에 이어져요.',
    offline: `아직 보내지 못한 기록 ${status.queued || 0}개를 이 기기에 모아 두었어요.`,
    blocked: '학습 기록을 보내지 못했어요. WORLD 계정을 확인해 주세요.',
    local: '이 계정은 기록을 이 기기에만 저장해요. 이야기는 이 창에서만 이어져요.',
  }[status.phase] || (scope.scope === 'device' ? '학습 기록은 이 브라우저에 저장돼요.' : '학습 기록은 이 기기에 저장돼요.'));
  if (scope.scope === 'device' && location.port === '5213') $('#account-status').textContent += ' 다른 게임과 함께 보려면 WORLD 입구에서 열어 주세요.';
  // 새 길: 문이 닫히는 중이었거나(RUN_ENDED) 판을 다시 정했다 — 이번 판은 안내 없이 기록 없이 논다.
  if (status.phase === 'quiet') $('#account-status').textContent = '';
  const accountUrl = location.pathname.startsWith('/story-classroom/')
    ? new URL('../synk-account/client.html?product=world', location.href)
    : new URL('http://127.0.0.1:4280/synk-account/client.html?product=world');
  $('#account-sign-in').href = accountUrl; $('#account-sign-out').href = accountUrl;
}

/* ── 결과 ── */
// 공통 코인(play-common): 이야기를 끝까지 마친 한 판에 한 번. 도움 없이 첫 시도에 옮긴 비율로 받는다. 코인은 학습 기록에 쓰지 않는다.
function payCoins(correct, total) {
  if (coinState !== 'idle' || !coinRound || !globalThis.SynkPlayCollection) return;
  coinState = 'pending';
  globalThis.SynkPlayCollection.award({ game: 'story-classroom', total, correct, completed: true, automatic: false, roundId: coinRound })
    .then((result) => { coinState = 'done'; $('#r-coins').textContent = globalThis.SynkPlayCollection.rewardText(result); persist(); });
}

function showResults() {
  resultsShown = true; feedback = null;
  learning.endRun?.();   // 새 길: 판 끝 — 판을 기록 없이 닫는다(옛 겉에는 없다)
  const recs = game.records, total = recs.length;
  const firstTry = recs.filter((r) => r.firstCorrect).length;
  const independent = recs.filter((r) => r.firstCorrect && !r.firstHelpUsed && !r.firstAudioHelpUsed).length;
  payCoins(independent, total);
  const hinted = recs.filter((r) => r.helpUsed).length, heard = recs.filter((r) => r.audioHelpUsed).length;
  const ratio = total ? firstTry / total : 0, stars = ratio >= 1 ? 3 : ratio >= 2 / 3 ? 2 : ratio >= 1 / 3 ? 1 : 0;
  $('#r-correct').textContent = String(firstTry); $('#r-total').textContent = String(total);
  $('#r-stars').innerHTML = [1, 2, 3].map((i) => `<i class="${i <= stars ? 'on' : ''}" style="animation-delay:${0.3 + (i - 1) * 0.22}s"></i>`).join('');
  $('#r-stars').setAttribute('aria-label', `별 3개 중 ${stars}개`);
  $('#r-mongle').src = stars >= 2 ? 'kit/brand/mongle-cheer.webp' : 'kit/brand/mongle-smile.webp';
  const story = recs.filter((r) => r.mode === 'story').length, review = recs.filter((r) => r.mode === 'review').length;
  $('#r-title').textContent = practiceFocus ? '연습 끝!' : '이야기 끝!';
  $('#r-kicker').textContent = practiceFocus ? '이 부탁만 연습했어요' : review ? `이야기 속 부탁 ${story}개 · 바뀐 부탁 ${review}개` : `선생님이 돌아왔다 · 부탁 ${story}개`;
  $('#r-note').textContent = [`혼자 한 번에 해낸 부탁 ${independent}개`, `힌트 ${hinted}개`, `음성으로 들은 부탁 ${heard}개`].join(' · ');
  renderLog(); renderSkills();
  $('#r-hub').hidden = false;
  $('#r-hub').href = location.pathname.startsWith('/story-classroom/') ? '../learning-hub/' : 'http://127.0.0.1:4280/learning-hub/';
  show('results');
  audio.play('reveal');
  $('#r-title').focus({ preventScroll: true });
}

function renderLog() {
  const log = $('#r-log'); log.replaceChildren();
  for (const m of ALL_MISSIONS) {
    const r = game.records.find((x) => x.id === m.id);
    if (!r) continue;
    const li = document.createElement('li');
    li.className = r.firstCorrect ? 'ok' : 'ko';
    const detail = [skillName(m), r.firstCorrect ? '첫 시도' : `${r.attempts}번째에 해냄`];
    if (r.helpUsed) detail.push('힌트');
    if (r.audioHelpUsed) detail.push('음성으로 들음');
    const mark = r.firstCorrect
      ? '<span class="mark ok" role="img" aria-label="첫 시도에 해냄"></span>'
      : `<span class="mark again" role="img" aria-label="${r.attempts}번째에 해냄">${r.attempts}</span>`;
    li.innerHTML = `${mark}<span class="body"><span class="sent">${esc(m.text)}</span><small>${esc(detail.join(' · '))}</small>${r.firstCorrect ? '' : `<span class="why">${esc(m.explanation)}</span>`}</span>`
      + (audio.enabled && !voice.readingOnly ? `<button class="chip-btn say-again" type="button" data-voice="mission-${esc(m.id)}" aria-label="부탁 다시 듣기: ${esc(m.text)}">듣기</button>` : '');
    log.append(li);
  }
}
const SKILL_SHORT = { 'ko.reading.detail': '누가·무엇을·어디에', 'ko.reading.negation': '~지 말고·~이 아니라', 'ko.reading.sequence': '먼저 할 일' };
const skillName = (m) => SKILL_SHORT[missionMetadata(m).skillId] || '';

function renderSkills() {
  const ul = $('#r-skills'); ul.replaceChildren();
  // 새 길: 옛 요약의 여섯 상태 줄은 쓰지 않는다(§23-6) — 학습 항목마다 이번 판에 맞힌 수만 쓴다(칸 줄은 리디자인에서).
  const report = learning.atlasNext ? [] : skillReport(learning.summary());
  // 학습 기록을 쓸 수 없으면(저장이 막힌 브라우저 등) 세 영역 이름만 둔다
  const rows = report.length ? report
    : Object.entries(SKILL_LABELS).map(([id, label]) => ({ id, label, status: 'unseen', text: learning.atlasNext ? '' : '기록을 쓸 수 없어요' }));
  let focus = null;
  for (const s of rows) {
    const mine = game.records.filter((r) => missionMetadata(ALL_MISSIONS.find((m) => m.id === r.id)).skillId === s.id);
    const ok = mine.filter((r) => r.firstCorrect).length;
    const isFocus = !focus && ['practice', 'review'].includes(s.status);
    if (isFocus) focus = s;
    const li = document.createElement('li');
    li.className = isFocus ? 'focus' : s.status === 'recent-independent' ? 'good' : '';
    li.innerHTML = `<b>${esc(s.label)}${isFocus ? ' <i class="next-tag">다음 연습</i>' : ''}</b><em>이번 ${ok}/${mine.length}</em>${s.text ? `<span>${esc(s.text)}</span>` : ''}`;
    ul.append(li);
  }
  paintNext(focus);
}

/** 지금 권할 다른 부탁({ id, label, line }). 방금 연습한 그 부탁이면 없다(「방금 한 부탁 다시」가 같은 일을 한다). */
function suggestedPractice(focus) {
  if (learning.assignment()) return null;
  const missed = learning.missedPractice();
  // 기본 자동 읽기로 한 사람은 독립 근거가 없어 위 안내가 비어 있다. 같은 종류를 여러 장면에서 놓친 사실이 있을 때만 여기서 말한다.
  const offer = missed || focus ? null : learning.supportedOffer(), repeated = offer?.strength === 'repeated' ? offer : null;
  const next = missed ? { id: missed.target.id, label: '놓친 부탁 바로 연습', line: returnLine(missed) }
    : repeated ? { id: repeated.missionId, label: repeated.action, line: repeated.line } : null;
  return next?.id === practiceFocus ? null : next;
}
const resumable = () => !!saved && saved.game?.phase !== 'complete';

/**
 * 결과의 「다음」: 글이 가리키는 단추가 화면에 있고, 그 단추가 말한 판을 연다.
 * 이야기 한 판: 권할 부탁이 있으면 그 부탁이 첫 단추, 이야기를 처음부터 하는 단추가 그다음.
 * 한 장면 연습: 권할 다른 부탁 · 하던 이야기로 돌아가기(없으면 이야기 시작) · 방금 한 부탁 다시. 하던 이야기의 저장본은 덮지 않는다.
 * 과제: 이 판이 곧 목표 부탁이라 다시 하기만 있다.
 */
function paintNext(focus) {
  const held = document.activeElement, target = learning.assignment(), next = suggestedPractice(focus), practiced = !!practiceFocus;
  const practice = $('#r-practice'), story = $('#r-story'), again = $('#again');
  if (practiced) loadSaved();
  const back = practiced && resumable();
  practice.hidden = !next;
  if (next) { practice.querySelector('span').textContent = next.label; practice.dataset.mission = next.id; }
  story.hidden = !practiced;
  story.querySelector('span').textContent = back ? '하던 이야기 이어 하기' : '이야기 시작';
  story.className = `felt-cta ${next ? 'cream' : 'coral'}`;
  again.querySelector('span').textContent = practiced ? '방금 한 부탁 다시' : next ? '이야기 처음부터' : '한 번 더 놀기';
  again.className = `felt-cta ${practiced || next ? 'cream' : 'coral'}`;
  $('#r-next-reason').textContent = next ? next.line
    : practiced ? `방금 한 부탁을 다시 하거나, ${back ? '하던 이야기를 이어서 해요.' : '이야기를 처음부터 해요.'}`
      : target ? `${focus ? `‘${focus.label}’를 한 번 더 해 보면 좋아요. ` : ''}한 번 더 놀면 이번 목표 부탁을 다시 해요.`
        : focus ? `‘${focus.label}’를 한 번 더 해 보면 좋아요. 다시 하면 같은 이야기의 부탁을 처음부터 읽어요.`
          : '같은 이야기라도 다시 읽으면 더 빨라져요. 마지막의 바뀐 부탁도 다시 나와요.';
  // 누르고 있던 단추가 쓰기 권한을 잃어 사라지면 포커스를 다시 하기 단추로 옮긴다.
  if (held?.hidden && (held === practice || held === story)) again.focus({ preventScroll: true });
}

/* ── 멈춤·수첩 ── */
function pause() {
  if ($('#game').hidden || $('#pause-dialog').open) return;
  voice.stop('잠깐 쉬는 중이에요.'); voiceKey = '';
  $('#restart-confirm').hidden = true; $('#restart-row').hidden = false;
  $('#pause-dialog').showModal();
}
function resumePlay() { if ($('#pause-dialog').open) $('#pause-dialog').close(); }
function openJournal() {
  const list = $('#journal-lines'); list.replaceChildren();
  for (const n of notes) {
    const li = document.createElement('li');
    li.innerHTML = `<b>${esc(SPEAKER[n.speaker] || '이야기')}</b><p>${esc(n.text)}</p>`
      + (n.voiceId && audio.enabled && !voice.readingOnly ? `<button class="chip-btn say-again" type="button" data-voice="${esc(n.voiceId)}">듣기</button>` : '');
    list.append(li);
  }
  $('#journal-dialog').showModal();
}

/* ── 이벤트 ── */
$('#start').onclick = () => start(false);
$('#resume').onclick = () => start(true);
$('#practice-missed').onclick = () => { const missed = learning.missedPractice(); if (missed) start(false, missed.target.id); else renderLobby(); };
$('#support-go').onclick = () => { const id = $('#support-go').dataset.mission; if (id && learning.supportedOffer()) start(false, id); else renderLobby(); };
// 누르는 순간 권할 부탁을 다시 읽는다. 그사이 기록을 못 쓰게 됐으면 없는 약속으로 열지 않고 「다음」을 다시 그린다.
$('#r-practice').onclick = () => { const id = $('#r-practice').dataset.mission; if (id && suggestedPractice(skillReport(learning.summary()).find((s) => ['practice', 'review'].includes(s.status)))?.id === id) start(false, id); else renderSkills(); };
$('#r-story').onclick = () => { loadSaved(); start(resumable()); };
$('#dialogue-next').onclick = advance;
$('#beat-replay').onclick = replay;
$('#ask-replay').onclick = replay;
$('#beat-undo').onclick = undo;
$('#undo').onclick = undo;
$('#hint').onclick = hint;
$('#pause').onclick = pause;
$('#pause-close').onclick = resumePlay;
$('#pause-dialog').addEventListener('close', () => { if (started && !$('#game').hidden) { voiceKey = ''; syncVoice(); } });
$('#journal').onclick = openJournal;
$('#journal-close').onclick = () => { voice.stop(); $('#journal-dialog').close(); };
$('#restart').onclick = () => { $('#restart-row').hidden = true; $('#restart-confirm').hidden = false; $('#confirm-restart').focus(); };
$('#keep-playing').onclick = () => { $('#restart-confirm').hidden = true; $('#restart-row').hidden = false; };
// 맞춤 연습에서 다시 하면 같은 연습이다. 전체 이야기로 넘어가 이어 하기 저장본을 덮지 않는다.
$('#confirm-restart').onclick = () => { $('#pause-dialog').close(); start(false, practiceFocus); };
$('#quit').onclick = () => { $('#pause-dialog').close(); voice.stop(); persist(); renderLobby(); };
$('#again').onclick = () => start(false, practiceFocus);
$('#r-home').onclick = () => { voice.stop(); renderLobby(); };
for (const t of $$('[data-sound-toggle]')) t.onclick = toggleSound;
for (const t of [$('#voice-auto'), $('#voice-auto-2')]) t.onclick = toggleAuto;
for (const t of [$('#reading-mode'), $('#reading-mode-2')]) t.onclick = toggleReading;
$('#account-sync').onclick = () => { learning.retry(); accountStatus(); };
document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-voice]');
  if (!button || button.disabled) return;
  const line = VOICE_LINE_BY_ID[button.dataset.voice];
  if (line) void voice.speak([line], { manual: true });
});
window.addEventListener('keydown', (e) => {
  if ($('#game').hidden || e.key !== 'Escape' || $('#pause-dialog').open || $('#journal-dialog').open) return;
  e.preventDefault();
  if (game.held && !busy) cancelHeld(); else pause();
});
window.addEventListener('pagehide', (event) => { persist(); voice.stop(); audio.suspend(); if (!event.persisted) learning.dispose(); });
window.addEventListener('pageshow', (event) => { if (event.persisted) { if (audio.enabled) void audio.start(); accountStatus(); } });
let fitFrame = 0;
window.addEventListener('resize', () => {
  cancelAnimationFrame(fitFrame);
  fitFrame = requestAnimationFrame(() => { if (started && playing()) { fitText($('#ask-line'), { maxLines: 2, minPx: 15 }); fitNote(); } });
});
document.fonts?.ready.then(() => { if (started && playing()) fitText($('#ask-line'), { maxLines: 2, minPx: 15 }); });

// 확인용 읽기 전용 상태(WORLD 교사 화면 시험이 읽는다). 게임을 진행하거나 풀지 않는다.
Object.defineProperty(window, '__storyState', { get: () => ({ busy, started, ...game.snapshot() }) });
Object.defineProperty(window, '__storyVoice', { get: () => ({ state: voice.state, id: voice.currentId, automatic: voice.automatic, readingOnly: voice.readingOnly }) });
Object.defineProperty(window, '__storyLearning', { get: () => ({ summary: learning.summary(), status: learning.status(), scope: learning.progressScope() }) });

// 저장 상태가 실제로 바뀔 때(기록을 넘겨받음·잃음·오류)만 입구·결과의 안내 글을 다시 쓴다. 진행 중인 이야기·소리와 화면 전환·포커스는 건드리지 않는다.
function refreshStorageText() {
  if (!$('#lobby').hidden) { accountStatus(); paintMissedButton(); if (!learning.assignment()) $('#l-reason').textContent = lobbyReason(); }
  else if (!$('#results').hidden) renderSkills();
}
let storagePaint = false;
try {
  learning.coach?.syncPort?.subscribe?.((event) => {
    if (storagePaint || !['storage-ready', 'storage-wait', 'storage-error'].includes(event?.kind)) return;
    storagePaint = true;
    Promise.resolve().then(() => { storagePaint = false; refreshStorageText(); }).catch(() => {});
  });
} catch { /* 알림이 없어도 입구를 다시 열 때 최신 상태를 읽는다 */ }
renderLobby();
setInterval(accountStatus, 3000);

// 시험·확인용(?qa): 상태 읽기와 지금 부탁을 화면의 같은 길(친구 → 물건 → 놓을 곳)로 풀기
if (QA) {
  window.__story = {
    state: () => ({
      screen: ['lobby', 'game', 'results'].find((s) => !$('#' + s).hidden), phase: game.phase, act: game.actIndex, line: game.dialogueIndex,
      busy, started, actor: game.actor, held: game.held, scene: { ...game.scene }, completed: [...game.completedIds], active: activeId,
      missions: game.missions.map((m) => ({ id: m.id, actor: m.actor, object: m.object, destination: m.destination, requires: m.requires || [], done: done(m) })),
      note: feedback && { type: feedback.type, kind: feedback.result?.kind || null, text: $('#note').innerText },
      records: game.records.map((r) => ({
        id: r.id, mode: r.mode, attempts: r.attempts, completed: r.completed, firstCorrect: r.firstCorrect,
        firstHelpUsed: r.firstHelpUsed, firstAudioHelpUsed: r.firstAudioHelpUsed, helpUsed: r.helpUsed, audioHelpUsed: r.audioHelpUsed,
      })),
      voice: { state: voice.state, id: voice.currentId, automatic: voice.automatic, readingOnly: voice.readingOnly },
      coins: $('#r-coins').textContent,
    }),
    solve: () => { const m = activeMission(); selectActor(m.actor); selectObject(m.object); return place(m.destination); },
    advance: () => advance(),
    boxes: () => stage.boxes(),
    geometry: () => stage.geo && { layout: stage.geo.layout, unit: stage.geo.unit, floorY: stage.geo.floorY, h: stage.geo.h, W: stage.geo.W },
  };
}
