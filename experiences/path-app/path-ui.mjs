// PATH 3단계 「내 길」 화면. 상태를 받아 HTML 글을 내는 순수 함수만 둔다(창, DOM, 저장소를 쓰지 않는다).
// 결: 시안 2판(.sx). 공개 CSP(style-src 'self')라 인라인 스타일을 쓰지 않는다(진행 줄은 <progress>).
import { PROGRAM_DOCS, visaDocsFor, visaFor, translateKindOf } from './docs-data.mjs';
import { buildAdmissionPlan } from './admission-plan.mjs';
import { PREPARATION_DAYS, earlierRoundDocs, renderAdmissionControls, renderPlanDates } from './admission-plan-ui.mjs';
import { renderServiceFeesPanel } from './service-fees-ui.mjs';
import { INTERVIEW_PROGRAMS } from './interview-shape.mjs';
import { accreditationStale, programById } from './study-data.mjs';
import { appliedRound } from './study-profile.mjs';
import { nextDate, monthDay, isStalePost } from './channel-data.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const svg = (p) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${p}</svg>`;
const GO = svg('<path d="M4 10h11.5M11 5.5 15.5 10 11 14.5"/>');
const BACK = svg('<path d="M12.5 4.5 7 10l5.5 5.5"/>');
const ON = svg('<path d="m5 10.4 3.2 3.1L15 6.6"/>');

export function ctx(view) {
  const now = view.now || new Date();
  const en = view.lang === 'en';
  const L = (ko, e) => (en ? e : ko);
  const pick = (o) => (o ? (en ? o.en : o.ko) : '');
  const asOf = new Date(new Date(now).getTime() + 9 * 3600000).toISOString().slice(0, 10);
  const thisYear = Number(asOf.slice(0, 4));
  return { now, asOf, en, L, pick, md: (d) => monthDay(d, en, thisYear), profile: view.profile || {}, programs: view.programs || [], persisted: view.persisted !== false, store: ['account', 'renew', 'blocked', 'wait'].includes(view.store) ? view.store : 'tab', storeNote: String(view.storeNote || ''), note: typeof view.note === 'string' ? view.note : '' };
}
const newTab = (T) => `<span class="sr-only"> (${T.L('새 탭에서 열림', 'opens in new tab')})</span>`;
const STAGE = {
  apply: { ko: '원서와 함께', en: 'With the application', who: { ko: '대학에 내요', en: 'To the university' } },
  admitted: { ko: '합격 뒤', en: 'After admission', who: { ko: '대학에 내요', en: 'To the university' } },
  visa: { ko: '비자', en: 'Visa', who: { ko: '비자신청센터(KVAC)에 내요', en: 'To the visa center (KVAC)' } }
};

/** 선택 차수의 원서와 서류 일정을 표지, 안내문, 오늘 카드가 같은 순서로 보여 준다. 「냈어요」로 표시한 차수면 남은 서류 기한만 보고, 면접부터의 날짜는 준비 탭으로 보낸다. */
function planSummary({ plan, program }, T) {
  if (plan.status !== 'available') return { card: T.L('이 학기 요강 확인이 필요해요.', 'Check the guide for this intake.') };
  const post = { dates: plan.timeline.filter(d => d.basis === 'guide') };
  if (appliedRound(T.profile, program) === plan.round.start) {
    const due = nextDate({ dates: post.dates.filter(d => d.docsDue) }, T.now), sent = T.L('원서를 냈어요', 'You applied');
    const tag = due ? `${T.pick(due.date.label)} ${T.md(due.due)}` : sent, next = `${sent}. ${T.L('다음 날짜는 준비 일정에서 봐요', 'See your next date in the schedule')}`;
    return { tag, card: due ? `${sent}. ${tag}` : next, message: `${next}.`, applied: true };
  }
  const apply = nextDate(post, T.now, { skipDocs: true });
  if (apply) {
    const st = apply.status.state, md = T.md(apply.due);
    const when = st === 'before' ? T.L(`${md} 시작`, `opens ${md}`) : st === 'open' ? T.L(`${md} 마감`, `closes ${md}`) : md;
    const tag = `${T.pick(apply.date.label)} · ${when}`;
    return { tag, card: T.L(`다음: ${tag}`, `Next: ${tag}`) };
  }
  const hasOpenOrFutureRound = plan.rounds.some(round => round.status.state !== 'past');
  const docs = nextDate(post, T.now);
  if (docs) {
    const tag = `${T.pick(docs.date.label)} ${T.md(docs.due)}`;
    const closed = hasOpenOrFutureRound ? '' : T.L('이번 원서 접수는 끝났어요. ', 'Applications for this intake have closed. ');
    return {
      tag,
      message: closed + T.L(`이 차수에 원서를 냈다면 다음 기한을 챙겨 주세요. ${tag}`, `If you applied in this round, your next deadline is ${tag}.`),
      card: T.L(`이미 원서를 냈다면 · ${tag}`, `If you applied · ${tag}`)
    };
  }
  if (hasOpenOrFutureRound) {
    const tag = T.L('선택한 차수 접수 끝남', 'Selected round closed');
    return { tag, card: tag, message: T.L('선택한 차수의 원서 접수가 끝났어요. 다른 차수의 접수 기간도 살펴보세요.', 'Your selected round has closed. Check the other rounds for this intake.') };
  }
  return { tag: T.L('이번 원서 접수 끝남', 'Applications closed'), card: T.L('이번 원서 접수는 끝났어요', 'Applications closed'),
    message: T.L('이번 원서 접수는 끝났어요. 다음 요강을 기다려요.', 'Applications for this intake have closed. Wait for the next guide.') };
}

/** 고른 과정. 실제로 싣는 과정이 아니거나 서류 자료가 없으면 null. markFirst는 차수를 고르는 칸이 없는 준비 탭이 넘긴다. */
export function pathTarget(view, T = ctx(view), markFirst = false) {
  const id = T.profile.target;
  const program = id ? programById(T.programs, id) : null;
  const documentGuide = program && !program.example ? PROGRAM_DOCS[program.id] : null;
  if (!documentGuide) return null;
  const form = view.admission || {};
  const targetTerm = form.targetTerm || program.intake;
  const lead = PREPARATION_DAYS.find(n => String(n) === String(form.prepareDaysBefore));
  // 차수: 내 길에서 고른 것이 있으면 그것, 없으면 준비 탭에서 「냈어요」로 표시한 것. 빈 글은 「현재 또는 다음 차수」를 고른 것이다.
  // 준비 탭은 거꾸로 표시가 앞서고, 고르기만 한 지난 차수는 따르지 않는다. 아직 낼 수 있는 다음 차수를 가리지 않게.
  const picked = form.roundStart, marked = appliedRound(T.profile, program);
  const open = (start) => (program.applyRounds || []).some(([from, to]) => from === start && to >= T.asOf);
  const roundStart = (markFirst ? marked ?? (open(picked) ? picked : '') : picked ?? marked) ?? '';
  // 계획도 화면과 같은 과정 객체를 읽는다(인증 결과 · 확인일이 화면과 어긋나지 않게).
  const plan = buildAdmissionPlan({ programId: id, targetTerm, asOf: T.asOf, profile: T.profile, programs: T.programs,
    roundStart: roundStart || null, prepareDaysBefore: lead ?? null,
    visaApplicationCountry: form.visaApplicationCountry || null, nationality: form.nationality || null });
  const all = plan.checklist;
  const set = { program: documentGuide, visa: plan.visaGuide ? visaDocsFor(program) : null, all,
    mine: all.filter(d => d.requirement === 'required'), notMine: all.filter(d => d.requirement === 'conditional') };
  return { program, plan, set, roundStart };
}

const doneIds = set => new Set(set.all.filter(d => d.selfMarkedAt).map(d => d.id));
/** 묶음마다 표시한 수와 전체(접힌 「해당자만」 서류는 세지 않는다). */
export function stageCounts(set, profile) {
  const done = new Set((profile.docs || []).map((d) => d.id));
  const out = {};
  for (const stage of ['apply', 'admitted', 'visa']) {
    const list = set.mine.filter((d) => d.stage === stage);
    out[stage] = { n: list.filter((d) => done.has(d.id)).length, total: list.length };
  }
  return out;
}

/** 요강이나 KVAC 안내만으로 알 수 없어 학생이 물어봐야 하는 글의 머리. 내 길과 준비 탭이 같은 말을 쓴다. */
export const askLabel = (visa, T) => (visa ? T.L('KVAC에 물어볼 것', 'Ask KVAC') : T.L('대학에 물어볼 것', 'Ask the university'));
/** 내 길과 준비 탭이 함께 쓰는 문장([한국어, 영어]). T.L(...PATH_TEXT.mark)로 고른다. */
export const PATH_TEXT = Object.freeze({
  mark: ['「준비했어요」는 내가 표시한 것이에요. 대학이나 비자신청센터(KVAC)가 확인한 것이 아니에요.', '“Ready” is your own mark. It is not a check by the university or the visa center (KVAC).'],
  full: ['표시가 예순 개라 더 넣을 수 없어요. 다른 과정의 표시를 뺀 뒤 넣어 주세요.', 'You already have 60 marks. Remove some from another program first.'],
  recheck: ['준비 표시 뒤에 서류 요건이 바뀌었어요. 다시 확인해 주세요.', 'The document requirements changed after you marked it ready. Check them again.']
});

function docRow(d, T, done) {
  const on = done.has(d.id);
  const line = (label, o) => (o ? `<p class="sx-doc-line"><b>${label}</b> ${esc(T.pick(o))}</p>` : '');
  const visa = d.stage === 'visa';
  const recheck = d.needsRecheck ? `<p class="sx-note is-box">${T.L(...PATH_TEXT.recheck)}</p>` : '';
  const unclear = recheck + (d.unclear ? `<div class="sx-unclear"><p><b>${askLabel(visa, T)}</b> ${esc(T.pick(d.unclear))}</p></div>` : '');
  const acts = (visa ? '' : `<button type="button" class="sx-link sx-trlink" data-action="dcOpen" data-id="${esc(d.id)}">${T.L('서류 점검', 'Check this document')}<span class="sr-only"> · ${esc(T.pick(d.name))}</span>${GO}</button>`)
    + (translateKindOf(d.id) ? `<button type="button" class="sx-link sx-trlink is-tr" data-action="trOpen" data-id="${esc(d.id)}">${T.L('몽골어 서류의 번역 초안 만들기', 'Make a translation draft of the Mongolian document')}<span class="sr-only"> · ${esc(T.pick(d.name))}</span>${GO}</button>` : '');
  return `<li class="sx-docrow jb-doc${on ? ' is-on' : ''}"><div class="jb-doc-h"><span class="jb-sheet" aria-hidden="true"></span><div class="sx-doc-main"><b class="sx-doc-name">${esc(T.pick(d.name))}</b>${T.en ? `<small class="sx-doc-ko" lang="ko">${esc(d.name.ko)}</small>` : ''}</div><button type="button" class="sx-btn2 sm sx-docbtn" aria-pressed="${on}" data-action="docToggle" data-id="${esc(d.id)}"><span class="sx-on">${ON}</span>${T.L('준비했어요', 'Ready')}<span class="sr-only"> ${esc(T.pick(d.name))}</span></button></div><div class="jb-doc-body">${d.only ? `<p class="sx-doc-line"><b>${T.L('해당자', 'Who')}</b> ${esc(T.pick(d.only.cond))}</p>` : ''}${line(T.L('구하는 곳', 'Where to get it'), d.from)}${line(T.L('날짜 조건', 'Date rule'), d.when)}${d.note ? `<p class="sx-doc-note">${esc(T.pick(d.note))}</p>` : ''}${unclear}${acts ? `<div class="jb-acts">${acts}</div>` : ''}</div></li>`;
}

function stageBlock(stage, t, T, done, counts) {
  const docs = t.set.mine.filter((d) => d.stage === stage), folds = t.set.notMine.filter((d) => d.stage === stage);
  if (!docs.length && !folds.length) return '';
  const src = stage === 'visa' ? t.set.visa : t.set.program;
  const c = counts[stage];
  const label = stage === 'visa' ? `${T.pick(STAGE.visa)} · ${T.pick(t.set.visa.name)}` : T.pick(STAGE[stage]);
  const head = `<div class="sx-stage-head"><h2 class="sx-h" id="sx-stage-${stage}" tabindex="-1">${esc(label)}</h2><span class="sx-stage-who">${T.pick(STAGE[stage].who)}</span></div>`;
  const meta = `<p class="sx-src"><b>${T.L('출처', 'Source')}</b> <a href="${esc(src.source.url)}" target="_blank" rel="noopener noreferrer">${esc(T.pick(src.source.title))}${newTab(T)}</a> · ${T.L('확인', 'checked')} ${esc(src.checkedAt)}${stage !== 'visa' && t.set.program.term ? ` · ${esc(T.pick(t.set.program.term))}` : ''}</p>`;
  const stale = (isStalePost({ checkedAt: src.checkedAt }, T.now) ? `<p class="sx-note is-box">${T.L('확인한 지 90일이 지났어요. 서류는 원문에서 다시 확인하세요.', 'This was checked more than 90 days ago. Check the documents in the original.')}</p>` : '')
    // 비자 묶음이 대학 인증 결과로 「우수 인증 대학은 해당되지 않음」을 풀었으면(visaDocsFor) 그 결과도 따로 낡는다.
    + (stage === 'visa' && accreditationStale(src.accreditation, T.now) ? `<p class="sx-note is-box" data-stale="accreditation">${T.L(`이 대학의 교육국제화역량 인증 결과는 ${src.accreditation.checkedAt}에 확인한 뒤 90일이 지났어요. 그사이 새 결과가 나왔을 수 있으니, 아래에서 인증 결과로 낸 결론은 KVAC에 다시 물어보세요.`, `This university’s accreditation result was last checked on ${src.accreditation.checkedAt}, more than 90 days ago. A newer result may be out, so confirm with KVAC any conclusion below that is based on it.`)}</p>` : '');
  // 과정의 공통 규칙은 첫 대학 묶음(원서와 함께)에만 둔다(합격 뒤 묶음에서 되풀이하지 않는다).
  const rules = stage !== 'admitted' && ((src.rules || []).length || (src.unclear || []).length)
    ? `<ul class="sx-rules">${(src.rules || []).map((r) => `<li>${esc(T.pick(r))}</li>`).join('')}${(src.unclear || []).map((r) => `<li class="is-unclear"><b>${askLabel(stage === 'visa', T)}</b> ${esc(T.pick(r))}</li>`).join('')}</ul>` : '';
  const progress = `<div class="sx-prog-row"><progress class="sx-prog" value="${c.n}" max="${c.total}" aria-labelledby="sx-stage-${stage} sx-prog-${stage}"></progress><span class="sx-prog-text" id="sx-prog-${stage}">${T.L(`${c.n}/${c.total} 표시`, `${c.n} of ${c.total} marked`)}</span></div>`;
  let doneMsg = '';
  if (stage === 'apply' && c.total > 0 && c.n === c.total) {
    const folded = folds.length, unclear = docs.filter((d) => d.unclear).length + (t.set.program.unclear || []).length;
    const extra = [folded ? T.L(`해당하는 사람만 내는 서류 ${folded}개`, `${folded} document${folded === 1 ? '' : 's'} only some applicants submit`) : '', unclear ? T.L(`대학에 물어볼 것 ${unclear}가지`, `${unclear} question${unclear === 1 ? '' : 's'} for the university`) : ''].filter(Boolean);
    doneMsg = `<p class="sx-note is-box sx-done">${T.L('원서 서류를 다 표시했어요.', 'You have marked all application documents.')}${extra.length ? ` ${T.L(`${extra.join(', ')}는 따로 확인하세요.`, `Check separately: ${extra.join('; ')}.`)}` : ''} ${T.L('접수 방법은 요강에서 확인하세요.', 'Check how to apply in the guide.')} <a href="${esc(t.set.program.source.url)}" target="_blank" rel="noopener noreferrer">${T.L('요강 보기', 'Open the guide')}${newTab(T)}</a></p>`;
  }
  const marked = folds.filter((d) => done.has(d.id)).length;
  const foldedList = folds.length
    ? `<details class="sx-past sx-folded" data-fold="docs-${stage}"><summary>${T.L(`해당하는 사람만 내는 서류 ${folds.length}개`, `${folds.length} document${folds.length === 1 ? '' : 's'} only some applicants submit`)}${marked ? T.L(` · ${marked}개 표시`, ` · ${marked} marked`) : ''}</summary><ul class="sx-docs">${folds.map((d) => docRow(d, T, done)).join('')}</ul></details>` : '';
  return `<section class="sx-stage" aria-labelledby="sx-stage-${stage}">${head}${meta}${stale}${docs.length ? progress : ''}${rules}${docs.length ? `<ul class="sx-docs">${docs.map((d) => docRow(d, T, done)).join('')}</ul>` : ''}${foldedList}${doneMsg}</section>`;
}

export function storeNote(T) {
  if ((T.store === 'blocked' || T.store === 'wait' || T.store === 'renew') && T.storeNote) return `<p class="sx-fine">${esc(T.storeNote)}</p>`;
  if (T.store === 'account') return `<p class="sx-fine">${T.L('표시는 계정에 저장돼요. 내 정보에서 지울 수 있어요.', 'Marks are saved to your account. You can delete them on the Profile page.')}</p>`;
  return T.persisted
    ? `<p class="sx-fine">${T.L('표시는 이 탭에만 있어요. 탭을 닫거나 로그아웃하면 사라져요.', 'Marks stay in this tab only. They disappear when you close the tab or sign out.')}</p>`
    : `<p class="sx-store is-warn">${T.L('이 브라우저에서는 저장할 수 없어서 표시를 지금 화면에서만 기억해요. 새로 고치면 사라져요.', 'This browser cannot store marks, so they are remembered on this screen only and are lost on reload.')}</p>`;
}

/** 요강에 면접이나 면접 동영상이 있는 과정이면 「면접 연습」으로 가는 상자. 연습 쪽은 한국어다. */
function interviewCard(program, T) {
  if (!Object.hasOwn(INTERVIEW_PROGRAMS, program.id)) return '';
  return `<section class="sx-card lapis" aria-labelledby="sx-interview-h"><h2 id="sx-interview-h">${T.L('면접을 한국어로 연습해 봐요', 'Practice the interview in Korean')}</h2><p>${T.L('여섯 질문에 글이나 말로 답해요. 실제 질문은 대학마다 달라요. 연습이고, 점수나 합격을 말하지 않아요.', 'Answer six questions by typing or speaking. Real questions differ by university. It is practice and gives no score or admission result.')}</p><button type="button" class="sx-btn2" data-action="interviewOpen" data-id="${esc(program.id)}">${T.L('면접 연습', 'Interview practice')}${GO}</button></section>`;
}

/** 서류 화면. start는 과정을 고르기 전에 「대학 보기」 단추 대신 둘 과정 고르기 줄이다(앱이 준다). */
export function renderPath(view, start = '') {
  const T = ctx(view), t = pathTarget(view, T);
  const back = `<button type="button" class="sx-back" data-action="nav" data-page="today">${BACK}${T.L('내 길', 'My path')}</button>`;
  if (!t) {
    return `<div class="sx">${back}<header class="sx-head"><p class="sx-kicker">${T.L('서류', 'Documents')}</p><h1 class="sx-title page-title" tabindex="-1">${T.L('준비할 과정을 골라 주세요', 'Pick a program to prepare for')}</h1><p class="sx-lead">${T.L('대학 화면에서 과정을 열고 「이 과정으로 준비하기」를 누르면 그 과정의 서류와 기한을 여기에 모아 보여 줘요.', 'Open a program in Schools and select “Prepare for this program” to see its documents and deadlines here.')}</p></header>${start || `<button type="button" class="sx-cta" data-action="nav" data-page="univ">${T.L('대학 보기', 'Browse schools')} ${GO}</button>`}${renderServiceFeesPanel(view)}</div>`;
  }
  const { program, plan, set } = t, done = doneIds(set), counts = stageCounts(set, T.profile);
  const controls = renderAdmissionControls(view, t, T);
  if (plan.status !== 'available') return `<div class="sx jb">${back}<header class="jb-dh"><h1 class="sx-title page-title" tabindex="-1">${esc(T.pick(program.name))}</h1></header>${controls}${renderServiceFeesPanel(view)}<button class="sx-btn2 line" data-action="pathPick" data-id="${esc(program.id)}">${T.L('준비 그만하기', 'Stop preparing')}</button></div>`;
  const { tag, message, applied } = planSummary(t, T);
  const closed = (message ? `<p class="sx-note is-box">${esc(message)}</p>` : '') + (applied ? `<button type="button" class="jb-more" data-action="nav" data-page="prepare"><span>${T.L('준비 일정 모두 보기', 'See the full schedule')}</span>${GO}</button>` : '');
  const status = set.program.status ? `<p class="sx-note is-box">${esc(T.pick(set.program.status))}</p>` : '';
  const ask = [[T.L('서류 보낼 곳', 'Send documents to'), set.program.mail], [T.L('물을 곳', 'Ask'), set.program.ask]].map(([label, o]) => (o ? `<p class="sx-fine"><b>${label}</b> ${esc(T.pick(o))}</p>` : '')).join('');
  // 머리 판(시안 B 마감, 2026-11-30): 꼭 내는 서류 전체에서 준비했어요 수를 크게, 묶음마다 칸을 나눠 보인다. 접힌 「해당자만」 서류는 세지 않는다.
  const stages = ['apply', 'admitted', 'visa'], total = stages.reduce((a, s) => a + counts[s].total, 0), doneN = stages.reduce((a, s) => a + counts[s].n, 0);
  const segs = stages.map((s) => Array.from({ length: counts[s].total }, (_, i) => { const c = [i < counts[s].n ? 'is-on' : '', i === 0 && s !== 'apply' ? 'is-gap' : ''].filter(Boolean).join(' '); return c ? `<i class="${c}"></i>` : '<i></i>'; }).join('')).join('');
  const stageName = (s) => (s === 'visa' ? T.pick(STAGE.visa) : T.pick(STAGE[s]));
  const sum = `<section class="jb-card jb-sum" aria-labelledby="jb-sum-h"><div class="jb-dnum"><p class="jb-n" id="jb-sum-h"><span aria-hidden="true"><b>${doneN}</b><small>/${total}</small><em>${T.L('준비했어요', 'ready')}</em></span><span class="sr-only">${T.L(`꼭 내는 서류 ${total}개 가운데 ${doneN}개를 준비했어요`, `${doneN} of ${total} required documents ready`)}</span></p><span class="jb-due">${esc(tag)}</span></div>
<div class="jb-segs" aria-hidden="true">${segs}</div><ul class="jb-stg">${stages.filter((s) => counts[s].total).map((s) => `<li>${esc(stageName(s))} <b>${counts[s].n}/${counts[s].total}</b></li>`).join('')}</ul></section>`;
  return `<div class="sx jb jb-docs">${back}
<header class="jb-dh"><p class="sx-kicker">${T.L('준비 중인 과정', 'Preparing for')} · ${esc(T.pick(program.place))}</p>
<h1 class="sx-title page-title" tabindex="-1">${esc(T.pick(program.name))}${program.level !== 'language' ? T.L(' 학부', ' undergraduate') : ''}</h1>
<p class="jb-dsub">${set.program.term ? `${esc(T.pick(set.program.term))} · ` : ''}${T.L('요강 확인', 'guide checked')} ${esc(set.program.checkedAt)}</p></header>
${sum}${controls}
<p class="sx-lead">${esc(T.pick(set.program.how))}</p>${closed}${status}${ask}
<p class="sx-note">${T.L(...PATH_TEXT.mark)}</p>
${storeNote(T)}${view.docFull ? `<p class="sx-store is-warn">${T.L(...PATH_TEXT.full)}</p>` : ''}
${renderPlanDates(view, t, T)}
${interviewCard(program, T)}
${['apply', 'admitted', 'visa'].map((s) => stageBlock(s, t, T, done, counts)).join('')}
${renderServiceFeesPanel(view)}
<div class="sx-row2"><button type="button" class="sx-btn2" data-action="univOpen" data-id="${esc(program.id)}">${T.L('과정 자세히 보기', 'Program details')}</button><button type="button" class="sx-btn2 line" data-action="pathPick" data-id="${esc(program.id)}">${T.L('준비 그만하기', 'Stop preparing')}</button></div>
<p class="sx-fine">${T.L('이 목록은 입학이나 비자를 약속하지 않아요. 마지막 판단은 대학과 출입국이 해요.', 'This list does not promise admission or a visa. The university and immigration office make the final decision.')}</p></div>`;
}

/** 입학 준비 일정 칸을 바꾼 뒤 화면 낭독기에 읽어 줄 요약. 고른 과정이 없으면 빈 글. */
export function pathPlanSay(view) {
  const T = ctx(view), t = pathTarget(view, T);
  if (!t) return '';
  const { plan } = t;
  const end = (s) => (/[.!?]$/.test(s) ? s : `${s}.`);
  const parts = [end(planSummary(t, T).card)];
  if (plan.status === 'available') {
    const earlier = earlierRoundDocs(t, T.asOf).length;
    if (earlier) parts.push(T.L(`앞 차수에 원서를 냈다면 챙길 서류 기한 ${earlier}개도 함께 보여요.`, `${earlier} remaining document deadline${earlier === 1 ? '' : 's'} for earlier rounds ${earlier === 1 ? 'is' : 'are'} also shown.`));
    const personal = plan.timeline.filter((d) => d.basis === 'personal').length;
    if (personal) parts.push(T.L(`내가 정한 준비 시작일 ${personal}개가 보여요.`, `${personal} preparation date${personal === 1 ? '' : 's'} shown.`));
    parts.push(plan.visaGuide
      ? T.L('비자 서류도 함께 보여요.', 'Visa documents are shown too.')
      : T.L('비자 서류는 국적과 비자 신청 국가를 모두 몽골로 고르면 보여요.', 'Visa documents appear when you choose Mongolia for both nationality and visa application country.'));
  }
  return parts.join(' ');
}

/** 오늘 화면의 내 길 카드. 고른 과정이 없으면 빈 글. */
export function renderPathCard(view) {
  const T = ctx(view), t = pathTarget(view, T);
  if (!t) return '';
  const c = stageCounts(t.set, T.profile).apply;
  const { card: next, applied } = planSummary(t, T);
  const progress = c.total && !applied ? `<span class="sx-prog-row"><progress class="sx-prog" value="${c.n}" max="${c.total}" aria-hidden="true"></progress><span>${T.L(`원서 서류 ${c.n}/${c.total} 표시`, `Application documents ${c.n} of ${c.total} marked`)}</span></span>` : '';
  return `<section class="sx sx-today" aria-labelledby="sx-path-h"><h2 class="sx-h" id="sx-path-h">${T.L('내 길', 'My path')}</h2><button type="button" class="sx-pathcard" data-action="nav" data-page="${applied ? 'prepare' : 'path'}"><span class="sx-pathcard-main"><small>${T.L('준비 중인 과정', 'Preparing for')}</small><b>${esc(T.pick(t.program.name))}${t.program.level !== 'language' ? T.L(' 학부', ' undergraduate') : ''}</b>${progress}<small>${esc(next)}</small></span><span class="sx-go" aria-hidden="true">${GO}</span></button></section>`;
}

/** 오늘 화면의 제목과 도장 세 칸이 내 길 카드와 같은 잣대를 쓰게 한다. 카드가 없으면 null, 카드가 「원서를 냈어요」를 보이면 'applied', 아니면 'picked'. */
export function pathCardStage(view) {
  const T = ctx(view), t = pathTarget(view, T);
  if (!t) return null;
  return planSummary(t, T).applied ? 'applied' : 'picked';
}

/** 대학 자세히의 「이 과정으로 준비하기」 상자. 서류 자료가 없는 과정이면 빈 글. */
export function renderPathPick(view, program) {
  const T = ctx(view);
  if (!program || program.example) return '';
  if (!Object.hasOwn(PROGRAM_DOCS, program.id)) return '';
  const on = T.profile.target === program.id;
  const visa = visaFor(program) === 'D-2' ? T.L('유학(D-2)', 'student (D-2)') : T.L('어학연수(D-4-1)', 'language trainee (D-4-1)');
  return `<section class="sx-card butter sx-pathpick"><p class="sx-k">${T.L('준비', 'Prepare')}</p><h2>${T.L(`이 과정의 원서부터 ${visa} 비자와 입학까지 한곳에서 챙겨요.`, `Follow this program from application to your ${visa} visa and first class in one place.`)}</h2><div class="sx-row2"><button type="button" class="sx-btn2" aria-pressed="${on}" data-action="pathPick" data-id="${esc(program.id)}"><span class="sx-on">${ON}</span>${T.L('이 과정으로 준비하기', 'Prepare for this program')}</button>${on ? `<button type="button" class="sx-link" data-action="nav" data-page="prepare">${T.L('준비 일정 모두 보기', 'See the full schedule')}${GO}</button>` : ''}</div></section>`;
}
// 새 겉(view-data.mjs)이 같은 차수 요약을 쓰게 내보낸다.
export { planSummary };
