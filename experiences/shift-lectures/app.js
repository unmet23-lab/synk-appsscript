import { AUDIENCES, DURATIONS, GOALS, MONTHS, LECTURES, PILOT, SLOTS, COMPARE_JOBS, SAMPLES, TRAP } from './data.mjs?v=1';
import { filterLectures, recommendLectures, buildInquiryDraft, checklistFor, fitNotes, evaluateTrapQuiz, parsePeople, nameOf, detailFor, audienceFor, durationFor } from './core.mjs?v=1';

const $ = (id) => document.getElementById(id);

/** 글은 글자 그대로 넣는다(HTML 조각을 만들지 않는다). */
function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...kids.flat().filter(Boolean));
  return node;
}
const list = (items, cls = 'dash') => el(cls === 'num' ? 'ol' : 'ul', { class: cls }, items.map((t) => el('li', {}, t)));
const numbered = (items) => list(items, 'num');

/** 고르는 줄. 고른 칸만 진한 먹으로 채운다. 좌우 화살표로도 옮긴다. */
function groove(box, options, get, set) {
  const buttons = options.map((o) => el('button', { type: 'button', class: 'seg', onclick: () => { set(o.id); sync(); } }, el('span', {}, o.label)));
  const sync = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(get() === options[i].id)));
  box.addEventListener('keydown', (e) => {
    const move = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const at = buttons.indexOf(document.activeElement);
    if (!move || at < 0) return;
    e.preventDefault();
    buttons[(at + move + buttons.length) % buttons.length].focus();
  });
  box.replaceChildren(...buttons);
  sync();
  return sync;
}

const state = {
  sample: SAMPLES[0].id, audience: 'all', duration: 'all',
  mode: 'compare', job: COMPARE_JOBS[0].id, better: null, picked: [],
  org: 'company', goal: 'first', time: '2h', people: '',
};

/* 첫 화면의 완성물 견본 */
function renderSample() {
  const s = SAMPLES.find((x) => x.id === state.sample);
  const pair = ([k, v], cls) => el('div', { class: cls }, el('dt', {}, k), el('dd', {}, v));
  $('sample-card').className = `sample-card is-${s.id}`;
  $('sample-card').replaceChildren(...[
    el('p', { class: 'sample-from' }, s.from), el('h3', {}, s.title),
    s.rows && el('dl', {}, s.rows.map((r) => pair(r)), s.result && pair(s.result, 'sum')),
    s.checkTitle && el('h4', {}, s.checkTitle),
    s.checks && el('ul', { class: 'ticks' }, s.checks.map((c) => el('li', {}, c))),
  ].filter(Boolean));
}
groove($('sample-mode'), SAMPLES, () => state.sample, (v) => { state.sample = v; renderSample(); });
renderSample();

/* 강의 목록 */
const ALL = { id: 'all', label: '전체' };
function renderLectures() {
  const found = filterLectures(LECTURES, state);
  const rows = found.map((l) => el('li', {},
    el('button', { type: 'button', class: 'row', 'aria-haspopup': 'dialog', onclick: () => openDrawer(l, state.duration) },
      el('span', { class: 'no' }, String(l.no)),
      el('span', {}, el('span', { class: 'name' }, `${l.kind}: ${l.title}`), el('span', { class: 'take' }, l.takeaway)),
      el('span', { class: 'who' }, el('span', {}, l.durationText), el('span', {}, l.capacityText)),
      el('span', { class: 'go', 'aria-hidden': 'true' }, '→'))));
  const reset = () => {
    state.audience = 'all'; state.duration = 'all';
    syncAudience(); syncDuration(); renderLectures();
    $('f-audience').firstChild.focus();
  };
  $('lecture-count').textContent = `강의 ${found.length}개`;
  $('lecture-list').replaceChildren(...(rows.length ? rows
    : [el('li', { class: 'empty' }, '이 조건에 맞는 강의가 없어요.', el('button', { type: 'button', onclick: reset }, '조건 지우기'))]));
  $('pilot').hidden = !filterLectures([PILOT], state).length;
}
const syncAudience = groove($('f-audience'), [ALL, ...AUDIENCES], () => state.audience, (v) => { state.audience = v; renderLectures(); });
const syncDuration = groove($('f-duration'), [ALL, ...DURATIONS.filter((d) => d.id !== 'day')], () => state.duration, (v) => { state.duration = v; renderLectures(); });
$('pilot').append(
  el('div', {}, el('h3', {}, `학교라면 ${PILOT.title}`), el('p', {}, `${PILOT.capacityText}이 그림을 만들고 두 번 고쳐 보는 시범 수업이에요.`)),
  el('button', { type: 'button', class: 'ghost', 'aria-haspopup': 'dialog', onclick: () => openDrawer(PILOT) }, '시범 수업 자세히 보기'));
renderLectures();

/* 강의 자세히: dialog가 ESC 닫기와 초점 가두기를 맡고, 닫힌 뒤 초점은 연 단추로 돌린다. */
const drawer = $('drawer');
let opener = null;
let afterClose = null;
function openDrawer(lecture, listDuration = 'all') {
  // 추천 폼에 적은 인원을 같이 써서 추천 카드와 같은 기준으로 보여 준다.
  const l = detailFor(lecture, inputNow());
  opener = document.activeElement;
  afterClose = null;
  const h = (t) => el('h3', {}, t);
  $('drawer-body').replaceChildren(...[
    el('div', { class: 'drawer-top' }, el('p', { class: 'kind' }, l.kind), el('button', { type: 'button', class: 'close', onclick: () => drawer.close() }, '닫기')),
    el('h2', { id: 'drawer-title' }, l.title),
    l.isDemo && el('p', { class: 'mode-note' }, l.modeNote),
    el('div', { class: 'big-take' }, h('끝나고 가져가는 것'), list(l.takeaways)),
    el('dl', { class: 'meta' },
      el('dt', {}, '누구에게'), el('dd', {}, l.audienceText),
      el('dt', {}, '길이'), el('dd', {}, l.durationText),
      el('dt', {}, '인원'), el('dd', {}, l.capacityText),
      el('dt', {}, '참고'), el('dd', {}, l.capacityNote),
      el('dt', {}, '계정'), el('dd', {}, l.accountText)),
    h('스스로 확인하는 법'), el('p', { class: 'extra' }, l.selfCheck),
    h(l.planLabel),
    el('ol', { class: 'steps' }, l.steps.map((s, i) => el('li', {}, el('b', {}, s.minutes ? `${s.minutes}분` : String(i + 1)), el('span', {}, s.text)))),
    l.breakMinutes && el('p', { class: 'extra' }, `쉬는 시간 ${l.breakMinutes}분이 따로 있어요.`),
    l.extra && el('p', { class: 'extra' }, l.extra),
    h('수강생이 준비할 것'), l.attendeePrepare.length ? list(l.attendeePrepare) : el('p', { class: 'extra' }, '따로 준비할 것이 없어요.'),
    h('주최 측이 준비할 것'), list(l.hostPrepare),
    h('수업에서 지키는 선'), list(l.boundaries),
    el('button', { type: 'button', class: 'primary', onclick: () => chooseLecture(lecture, listDuration) }, '이 강의로 문의 글 쓰기'),
  ].filter(Boolean));
  document.body.classList.add('locked');
  drawer.showModal();
  drawer.scrollTop = 0;
}
drawer.addEventListener('click', (e) => { if (e.target === drawer) drawer.close(); });
drawer.addEventListener('close', () => {
  document.body.classList.remove('locked');
  if (afterClose) afterClose();
  else if (opener?.isConnected) opener.focus();
  afterClose = null;
});

/* 직접 고른 강의. 풀기 단추를 누를 때까지 그대로 둔다. 강의에 맞춰 대상과 길이만 맞추고 다른 조건은 지우지 않는다. */
let chosen = null;
let chosenNotice = '';
function chooseLecture(l, listDuration) {
  chosen = l;
  const org = audienceFor(l, state.org, state.audience);
  const time = durationFor(l, state.time, listDuration);
  chosenNotice = [
    org !== state.org && `「누가 듣나요?」를 「${AUDIENCES.find((a) => a.id === org).label}」에 맞췄어요.`,
    time !== state.time && `「시간은 얼마나 되나요?」를 「${DURATIONS.find((d) => d.id === time).label}」에 맞췄어요.`,
  ].filter(Boolean).join(' ');
  state.org = org;
  state.time = time;
  syncTime();
  syncOrg();
  renderFind();
  afterClose = () => { $('d-name').focus({ preventScroll: true }); $('draft').scrollIntoView(); };
  drawer.close();
}
$('release').addEventListener('click', () => {
  chosen = null;
  chosenNotice = '';
  renderFind();
  $('draft-title').focus({ preventScroll: true });
});

/* 맛보기 */
function renderCompare(panel) {
  const jobs = el('div', { class: 'groove g3 jobs', role: 'group', 'aria-label': '일 고르기' });
  const body = el('div');
  const draw = () => {
    const job = COMPARE_JOBS.find((j) => j.id === state.job);
    const verdict = el('p', { class: 'verdict', role: 'status' });
    const judge = el('div', { class: 'groove g2', role: 'group', 'aria-label': '더 믿을 만한 글 고르기' });
    const tell = () => {
      const r = evaluateTrapQuiz({ job: state.job, better: state.better }).compare;
      verdict.className = `verdict${r?.correct ? ' good' : ''}`;
      verdict.textContent = r ? `${r.correct ? '맞아요.' : '다시 볼까요?'} ${r.why}` : '';
    };
    groove(judge, [{ id: 'one', label: '한 줄 요청' }, { id: 'five', label: '다섯 칸 요청' }], () => state.better, (v) => { state.better = v; tell(); });
    body.replaceChildren(
      el('div', { class: 'pair' },
        el('article', { class: 'case' }, el('h3', {}, '한 줄로 부탁하면'),
          el('p', { class: 'cap' }, '요청'), el('p', { class: 'said' }, job.one.ask),
          el('p', { class: 'cap' }, '받은 글'), el('p', { class: 'got' }, job.one.result)),
        el('article', { class: 'case' }, el('h3', {}, '다섯 칸으로 부탁하면'),
          el('p', { class: 'cap' }, '요청'),
          el('dl', {}, SLOTS.map((s, i) => el('div', {}, el('dt', {}, s), el('dd', {}, job.five.ask[i])))),
          el('p', { class: 'cap' }, '받은 글'), el('p', { class: 'got' }, job.five.result))),
      el('div', { class: 'judge' }, el('p', { class: 'task' }, '사실만 확인하면 바로 쓸 수 있는 글은 어느 쪽일까요?'), judge, verdict));
    tell();
  };
  groove(jobs, COMPARE_JOBS, () => state.job, (v) => { state.job = v; state.better = null; draw(); });
  panel.append(el('p', { class: 'task' }, '일 하나를 골라 두 결과를 견줘 보세요.'), jobs, body);
  draw();
}

function renderTrap(panel) {
  const status = el('p', { role: 'status' });
  const after = el('div', { class: 'after' });
  const items = TRAP.sentences.map((s) => {
    const mark = el('span', { class: 'mark' });
    const why = el('p', { class: 'why' });
    const b = el('button', { type: 'button', class: 'line', onclick: () => {
      if (!state.picked.includes(s.id)) { state.picked.push(s.id); draw(s.id); }
    } }, el('span', {}, s.text), mark);
    return { s, b, mark, why };
  });
  const again = el('button', { type: 'button', class: 'ghost', onclick: () => { state.picked = []; draw(); items[0].b.focus(); } }, '처음부터 다시');
  const draw = (last) => {
    const r = evaluateTrapQuiz({ picked: state.picked });
    for (const it of items) {
      const ex = r.explanations.find((x) => x.id === it.s.id);
      it.b.className = `line${ex?.correct ? ' hit' : ''}`;
      it.b.setAttribute('aria-pressed', String(!!ex));
      it.b.setAttribute('aria-disabled', String(!!ex));
      it.mark.textContent = ex ? (ex.correct ? `찾았어요: ${ex.title}` : ex.title) : '';
      it.why.hidden = !ex;
      it.why.textContent = ex ? ex.why : '';
    }
    const now = r.explanations.find((x) => x.id === last);
    const count = r.complete ? '세 곳을 모두 찾았어요.' : `${r.total}곳 가운데 ${r.score}곳 찾았어요.`;
    status.replaceChildren(...[count, now && el('span', { class: 'sr' }, ` ${now.title}. ${now.why}`)].filter(Boolean));
    again.hidden = !state.picked.length;
    after.hidden = !r.complete;
    after.replaceChildren(...(r.complete ? [el('h3', {}, '내 보고서도 이렇게 확인해 보세요'), numbered(r.checklist)] : []));
  };
  panel.append(
    el('p', { class: 'task' }, '원자료와 맞지 않는 문장 세 개를 눌러 보세요.'),
    el('div', { class: 'trap' },
      el('div', { class: 'paper' }, el('h3', {}, '원자료'),
        el('dl', { class: 'src' }, TRAP.source.map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))),
        el('p', {}, '이 밖에 적힌 내용은 없어요.')),
      el('div', { class: 'paper' }, el('h3', {}, 'AI가 쓴 보고서'), el('ul', { class: 'lines' }, items.map((it) => el('li', {}, it.b, it.why))))),
    el('div', { class: 'progress' }, status, again), after);
  draw();
}

function renderTry() {
  const panel = $('try-panel');
  panel.replaceChildren();
  (state.mode === 'compare' ? renderCompare : renderTrap)(panel);
}
groove($('try-mode'), [{ id: 'compare', label: '두 요청 견주기' }, { id: 'trap', label: '틀린 곳 찾기' }], () => state.mode, (v) => { state.mode = v; renderTry(); });
renderTry();

/* 추천과 문의 글 */
function recCard(rec, title, second) {
  const l = rec.lecture;
  return el('article', { class: `rec${second ? ' second' : ''}` },
    el('p', { class: 'ord' }, title), el('h3', {}, l.title), list(rec.reasons),
    el('button', { type: 'button', class: 'more', 'aria-haspopup': 'dialog', 'aria-label': `${l.title} 수업 자세히 보기`, onclick: () => openDrawer(l) }, '수업 자세히 보기'));
}
/* 복사 단추: 문의 글이 바뀌면 예약과 진행 중인 복사 표시를 버리고 처음 문구로 돌린다. */
let copyTurn = 0;
let copyTimer;
function resetCopy() {
  copyTurn += 1;
  clearTimeout(copyTimer);
  $('copy').textContent = '문의 글 복사';
}
const inputNow = () => ({ orgType: state.org, headcount: state.people, duration: state.time, goal: state.goal });
function renderDraft(r) {
  resetCopy();
  $('d-text').value = buildInquiryDraft({
    ...inputNow(),
    orgName: $('d-name').value, preferredMonth: $('d-month').value, notes: $('d-notes').value,
    primaryLecture: chosen ?? r.primary.lecture, secondaryLecture: chosen ? null : r.secondary.lecture,
  });
  $('chosen-note').textContent = chosen ? [`고른 강의: ${nameOf(chosen)}.`, chosenNotice, ...fitNotes(chosen, inputNow())].filter(Boolean).join(' ') : chosenNotice;
  $('release').hidden = !chosen;
  $('copy-note').textContent = '';
}
function renderFind() {
  const r = recommendLectures(LECTURES, inputNow());
  const target = chosen ?? r.primary.lecture;
  const org = AUDIENCES.find((a) => a.id === state.org);
  $('d-name-label').textContent = org.nameLabel;
  $('d-name').placeholder = org.nameExample;
  $('answer').replaceChildren(
    recCard(r.primary, '첫 번째 추천'), recCard(r.secondary, '두 번째 추천', true),
    ...r.notes.map((n) => el('p', { class: 'note' }, n)),
    el('div', { class: 'checks' }, el('h3', {}, '담당자가 먼저 확인할 네 가지'), el('p', { class: 'for' }, `${nameOf(target)} 기준`), numbered(checklistFor(target, inputNow()))));
  $('answer-live').textContent = `첫 번째 추천 ${r.primary.lecture.title}, 두 번째 추천 ${r.secondary.lecture.title}`;
  const typed = state.people.trim();
  const bad = typed !== '' && parsePeople(typed) === null;
  $('a-people').setAttribute('aria-invalid', String(bad));
  $('people-hint').className = `hint${bad ? ' bad' : ''}`;
  $('people-hint').textContent = bad ? '1부터 500까지 숫자로 적어 주세요.' : '모르면 비워 두세요.';
  renderDraft(r);
}
const answer = (key) => (v) => { state[key] = v; renderFind(); };
$('d-month').append(...MONTHS.map((m) => el('option', { value: m.id }, m.label)));
const syncOrg = groove($('a-org'), AUDIENCES, () => state.org, (v) => {
  state.org = v;
  // 고른 강의가 새 대상에 맞지 않으면 풀고 추천으로 돌아간다.
  const drop = chosen && !chosen.audiences.includes(v);
  chosenNotice = drop ? `${nameOf(chosen)} 수업은 「${AUDIENCES.find((a) => a.id === v).label}」 대상이 아니라서 추천 강의로 바꿨어요.` : '';
  if (drop) chosen = null;
  renderFind();
});
groove($('a-goal'), GOALS, () => state.goal, answer('goal'));
const syncTime = groove($('a-duration'), DURATIONS, () => state.time, answer('time'));
$('a-people').addEventListener('input', (e) => { state.people = e.target.value; renderFind(); });
for (const id of ['d-name', 'd-month', 'd-notes']) $(id).addEventListener('input', () => renderDraft(recommendLectures(LECTURES, inputNow())));
renderFind();

$('copy').addEventListener('click', async () => {
  resetCopy();
  const turn = copyTurn;
  const box = $('d-text');
  let ok = false;
  try { await navigator.clipboard.writeText(box.value); ok = true; } catch {
    if (turn !== copyTurn) return;
    box.focus(); box.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    if (ok) $('copy').focus();
  }
  if (turn !== copyTurn) return;
  $('copy-note').textContent = ok ? '메일이나 문의 양식에 붙여 넣으세요.' : '자동으로 복사하지 못했어요. 위에서 선택된 글을 직접 복사해 주세요.';
  $('copy').textContent = ok ? '복사했어요' : '문의 글 복사';
  copyTimer = setTimeout(resetCopy, 2500);
});
