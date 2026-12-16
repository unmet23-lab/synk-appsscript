// PATH 「준비」 탭의 여정 줄(시안 A, 2026-12-04 유호님 「A로 지어줘」): 고른 과정의 원서부터 입학까지를 다섯 단계로 이어 보인다.
// 상태를 받아 HTML 글을 내는 순수 함수만 둔다. 날짜와 서류는 요강 자료(study-data의 afterApply, docs-data)이고 「냈어요」와 「준비했어요」는 학생의 표시다.
import { ctx, pathTarget, stageCounts, storeNote, askLabel, PATH_TEXT } from './path-ui.mjs';
import { INTERVIEW_PROGRAMS } from './interview-shape.mjs';
import { appliedRound } from './study-profile.mjs';
import { monthDay } from './channel-data.mjs';
import { daysUntil } from './study-data.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const svg = (p) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${p}</svg>`;
const GO = svg('<path d="M4 10h11.5M11 5.5 15.5 10 11 14.5"/>');
const DOWN = svg('<path d="m5.5 8 4.5 4.5L14.5 8"/>');
const ON = svg('<path d="m5 10.4 3.2 3.1L15 6.6"/>');

/* ── 날짜 글 ── span은 [첫날, 끝날]이다. 해는 붙이지 않는다. 머리 판이 입학 학기를 말하고, 마지막 단계만 해를 적는다. */
const one = (d) => (d ? [d, d] : null);
const sameMonth = ([a, b]) => a.slice(0, 7) === b.slice(0, 7);
const endText = (span, T) => (sameMonth(span) ? T.L(`${Number(span[1].slice(8))}일`, String(Number(span[1].slice(8)))) : monthDay(span[1], T.en));
/** 알약과 작은 줄: 「1월 25~27일」. */
function short(span, T) {
  const first = monthDay(span[0], T.en);
  return span[0] === span[1] ? first : T.L(`${sameMonth(span) ? first.slice(0, -1) : first}~${endText(span, T)}`, `${first}–${endText(span, T)}`);
}
/** 문장: 「1월 25일부터 27일까지」, 하루면 「1월 8일에」. */
function during(span, T) {
  const first = monthDay(span[0], T.en);
  return span[0] === span[1] ? T.L(`${first}에`, `on ${first}`) : T.L(`${first}부터 ${endText(span, T)}까지`, short(span, T));
}

/** 고른 차수의 요강 일정. 요강에 날짜가 없는 칸은 null이다. */
function schedule({ program, plan, set }) {
  const a = program.afterApply, r = a?.rounds.find((x) => x.round === plan.round.start);
  const due = (key) => set.program.deadlines.find((x) => (x.anyRound || x.round === plan.round.start) && x.key === key) ?? null;
  return { interview: r?.interview ?? null, result: one(r?.result), pay: r?.pay ?? null, payAbout: a?.payAbout ?? null, letter: one(r?.letter), start: one(a?.starts), notes: a?.notes ?? {}, docs: due('docs'), originals: due('originals') };
}

/**
 * 지금 챙길 날 하나. 원서를 내기 전이면 접수 기간, 냈으면 서류 마감부터 수업 시작까지 가운데 아직 지나지 않은 첫 날이다.
 * phase는 before(그날까지 days) · during(끝까지 days) · today다. 남은 날이 없으면 closed(접수 끝, 냈다는 표시 없음)나 over(모두 지남).
 */
export function nextStop(t, T) {
  const s = schedule(t), { round } = t.plan, applied = appliedRound(T.profile, t.program) === round.start;
  const spans = applied ? { docs: one(s.docs?.start), interview: s.interview, result: s.result, pay: s.pay, letter: s.letter, originals: one(s.originals?.start), start: s.start } : { apply: [round.start, round.end] };
  const [next] = Object.entries(spans).filter(([, span]) => span && daysUntil(span[1], T.now) !== null).sort(([, a], [, b]) => a[1].localeCompare(b[1]));
  if (!next) return { kind: applied || (s.start && daysUntil(s.start[0], T.now) === null) ? 'over' : 'closed', applied };
  const [kind, span] = next, to = daysUntil(span[0], T.now), left = daysUntil(span[1], T.now);
  return { kind, span, applied, ...(to > 0 ? { phase: 'before', days: to } : left > 0 ? { phase: 'during', days: left } : { phase: 'today', days: 0 }) };
}

/** 지금 단계. 등록금 낼 때가 지나고 원본 서류나 수업 시작만 남았으면 비자 신청이다. */
function stepNow(stop, t, T) {
  const s = schedule(t), payBy = s.pay ? s.pay[1] : s.payAbout;
  if (stop.kind === 'originals' || (stop.kind === 'start' && stop.phase !== 'today')) return payBy && payBy < T.asOf ? 'visa' : 'enroll';
  return { interview: 'result', result: 'result', pay: 'enroll', letter: 'enroll', start: 'start', over: 'start' }[stop.kind] ?? 'apply';
}

/** 검정 판의 글: [제목, 풀이]. 풀이는 큰 숫자 옆이나 제목 아래에 선다. */
function heroText(stop, t, T) {
  const { L } = T, s = schedule(t), name = T.pick(t.plan.round.label), on = stop.span && during(stop.span, T), by = stop.span && monthDay(stop.span[1], T.en);
  const more = (o) => (o ? T.pick(o) : '');
  if (stop.kind === 'over') return [L('이번 입학 일정이 끝났어요', 'This intake is over'), L('다음 모집요강이 나오면 새 날짜를 보여 드려요.', 'New dates will appear when the next guide is out.')];
  if (stop.kind === 'closed') return [L('원서 접수가 끝났어요', 'Applications have closed'), L('원서를 냈다면 아래에 표시해 주세요. 다음 날짜를 세어 드려요.', 'If you applied, mark it below to see your next date.')];
  return {
    apply: {
      before: [L(`${name}가 열리기까지`, `${name} open in`), L(`${on} 받아요.`, `Accepted ${on}.`)],
      during: [L(`${name} 마감까지`, `${name} close in`), L(`${by}까지 받아요.`, `Open until ${by}.`)],
      today: [L(`${name}가 오늘 끝나요`, `${name} close today`), T.pick(t.set.program.howShort)]
    },
    docs: { before: [L('서류 마감까지', 'Documents are due in'), L(`${by}까지예요.`, `Due ${by}.`)], today: [L('서류 마감이 오늘이에요', 'Documents are due today'), more(s.docs?.say)] },
    interview: {
      before: [L('면접까지', 'Your interview is in'), L(`${on} 봐요.`, `Held ${on}.`)],
      during: [L('지금은 면접 기간이에요', 'Interviews are on now'), L(`${by}까지 봐요.`, `Until ${by}.`)],
      today: [L('면접이 오늘이에요', 'Your interview is today'), more(s.notes.interview)]
    },
    result: { before: [L('합격 발표까지', 'Results are out in'), L(`${on} 나와요.`, `Announced ${on}.`)], today: [L('합격 발표가 오늘이에요', 'Results are out today'), more(s.notes.result)] },
    pay: {
      before: [L('등록금 내는 날까지', 'Tuition payment opens in'), L(`합격했다면 ${on} 내요.`, `If admitted, pay ${on}.`)],
      during: [L('등록금 마감까지', 'Tuition is due in'), L(`합격했다면 ${by}까지 내요.`, `If admitted, pay by ${by}.`)],
      today: [L('등록금 마감이 오늘이에요', 'Tuition is due today'), L('합격했다면 오늘까지 내요.', 'If admitted, pay today.')]
    },
    letter: { before: [L('입학허가서가 나오기까지', 'Admission letters come in'), L(`합격했다면 ${on} 나와요.`, `If admitted, issued ${on}.`)], today: [L('입학허가서가 오늘 나와요', 'Admission letters come out today'), more(s.notes.letter)] },
    originals: { before: [L('원본 서류 마감까지', 'Originals are due in'), L(`아직 내지 않은 서류가 있으면 ${by}까지 내요.`, `Send any missing ones by ${by}.`)], today: [L('원본 서류 마감이 오늘이에요', 'Originals are due today'), more(s.originals?.say)] },
    start: { before: [L('수업 시작까지', 'Classes start in'), L(`합격했다면 ${on} 시작해요.`, `If admitted, you start ${on}.`)], today: [L('수업이 오늘 시작돼요', 'Classes start today'), more(s.notes.start)] }
  }[stop.kind][stop.phase];
}

function hero(program, [title, text], days, T) {
  const who = `${esc(T.pick(program.name))}${program.level !== 'language' ? T.L(' 학부', ' undergraduate') : ''}`;
  const line = text.replace(/(\d월|[A-Z][a-z]{2}) (?=\d)/g, '$1\u00a0'); // 「12월 11일」을 두 줄로 가르지 않는다.
  // 큰 숫자는 눈으로 읽는 것이고, 화면 읽기 프로그램은 제목에서 한 문장으로 듣는다.
  const count = days ? `<p class="jb-num"><b aria-hidden="true">${days}</b><span><span aria-hidden="true">${T.L('일 남았어요.', days === 1 ? 'day.' : 'days.')} </span>${esc(line)}</span></p>` : line ? `<p class="jb-hero-lead">${esc(line)}</p>` : '';
  return `<section class="jb-hero" aria-labelledby="pv-title"><div class="jb-hero-in"><p class="jb-hero-k">${who}${program.term ? ` <span class="sx-tag wait">${esc(T.pick(program.term))}</span>` : ''}</p><h1 class="sx-title page-title jb-h1" id="pv-title" tabindex="-1">${esc(title)}${days ? `<span class="sr-only"> ${T.L(`${days}일 남았어요`, `${days} day${days === 1 ? '' : 's'}`)}</span>` : ''}</h1>${count}</div></section>`;
}

/* ── 단계 안의 조각 ── */
const tag = (cls, text) => `<span class="${cls}">${esc(text)}</span>`;
/** 날 하나: 파란 날짜, 무엇인지, 풀이. 지난 날은 회색이다. */
function fact(T, span, title, ...notes) {
  const past = span && daysUntil(span[1], T.now) === null;
  const text = notes.filter(Boolean).map((o) => esc(typeof o === 'string' ? o : T.pick(o))).join(' ');
  return title || text ? `<li>${span ? `${tag(`pv-date${past ? ' is-past' : ''}`, short(span, T))}${past ? `<span class="sr-only"> ${T.L('지남', 'passed')}</span>` : ''} ` : ''}<span>${title ? `<b>${esc(title)}</b> ` : ''}${text}</span></li>` : '';
}
const facts = (...rows) => `<ul class="pv-facts">${rows.join('')}</ul>`;

/** 서류 한 줄. 이름과 「준비했어요」가 한 줄, 풀이와 물어볼 것은 그 아래에 선다. 짧은 줄(paper · due · brief)이 없는 서류는 온 글을 보인다. */
function docRow(d, program, T) {
  const name = esc(T.pick(d.name)), brief = d.brief && (d.brief.ko ? d.brief : d.brief[program.region]);
  const meta = [d.only?.cond, d.paper].filter(Boolean).map((o) => tag('pv-kind', T.pick(o))).concat((d.due || []).map((o) => tag('pv-date', T.pick(o)))).join(' ');
  const say = (d.paper || d.due || d.brief ? [brief] : [d.from, d.when, d.note]).filter(Boolean).map((o) => `<p>${esc(T.pick(o))}</p>`).join('');
  const ask = (d.needsRecheck ? `<p class="pv-ask">${T.L(...PATH_TEXT.recheck)}</p>` : '') + (d.unclear ? `<p class="pv-ask"><b>${askLabel(d.stage === 'visa', T)}</b> ${esc(T.pick(d.unclear))}</p>` : '');
  return `<li class="pv-doc"><div class="pv-doc-t"><b>${name}</b>${T.en ? `<small class="sx-doc-ko" lang="ko">${esc(d.name.ko)}</small>` : ''}${meta ? `<span class="pv-meta">${meta}</span>` : ''}</div><button type="button" class="sx-btn2 sm sx-docbtn" aria-pressed="${!!d.selfMarkedAt}" data-action="docToggle" data-id="${esc(d.id)}"><span class="sx-on">${ON}</span>${T.L('준비했어요', 'Ready')}<span class="sr-only"> ${name}</span></button>${say || ask ? `<div class="pv-doc-x">${say}${ask}</div>` : ''}</li>`;
}
const docs = (list, program, T) => (list.length ? `<ul class="pv-docs">${list.map((d) => docRow(d, program, T)).join('')}</ul>` : '');
const fold = (key, label, body) => `<details class="pv-fold" data-fold="prep-${key}"><summary class="jb-more">${esc(label)}${DOWN}</summary>${body}</details>`;
const onlyLabel = (n, T) => T.L(`해당하는 사람만 내는 서류 ${n}개`, `${n} document${n === 1 ? '' : 's'} only some applicants submit`);
/** 꼭 내는 서류를 모두 표시한 뒤의 한 줄. 접혀 있는 「해당하는 사람만」 서류가 남았으면 그것도 보라고 한다. */
const unmarked = (only) => only.some((d) => !d.selfMarkedAt);
const allReady = (only, T) => `<p>${T.L('꼭 내는 서류를 모두 준비했어요.', 'All required documents are ready.')}${unmarked(only) ? ` ${T.L('해당하는 사람만 내는 서류도 살펴보세요.', 'Also check the documents only some applicants submit.')}` : ''}</p>`;
const bar = ({ n, total }, T) => `<div class="pv-bar"><progress class="sx-prog" value="${n}" max="${total}" aria-label="${T.L(`꼭 내는 서류 ${total}개 가운데 ${n}개를 준비했어요`, `${n} of ${total} required documents ready`)}"></progress><span aria-hidden="true">${n}/${total}</span></div>`;

const FEE = { application: ['전형료', 'application fee'], 'application-and-books': ['전형료와 교재비', 'application and textbook fee'] };
function fee(program, T) {
  const item = (program.oneTimeCosts || []).find((c) => Object.hasOwn(FEE, c.kind));
  return item ? T.L(`${FEE[item.kind][0]} ${item.won / 10000}만 원`.replaceAll(' ', '\u00a0'), `₩${item.won.toLocaleString('en-US')} ${FEE[item.kind][1]}`) : '';
}
const roundNo = (t, start) => t.plan.rounds.findIndex((r) => r.start === start) + 1;
const appliedText = (t, start, T) => (t.plan.rounds.length > 1 ? T.L(`${roundNo(t, start)}차에 냈어요`, `Applied in round ${roundNo(t, start)}`) : T.L('원서를 냈어요', 'I applied'));

function applyBody(t, stop, c, T) {
  const { program, plan, set } = t, s = schedule(t), left = c.total - c.n;
  const mark = appliedRound(T.profile, program), rounds = plan.rounds.filter((r) => r.status.state !== 'before' || r.start === mark);
  const sent = rounds.length ? `<div class="pv-sent"><p>${T.L('원서를 냈나요?', 'Have you applied?')}</p><div>${rounds.map((r) => `<button type="button" class="sx-btn2 sm sx-docbtn" aria-pressed="${r.start === mark}" data-action="prepApplied" data-id="${r.start}"><span class="sx-on">${ON}</span>${appliedText(t, r.start, T)}</button>`).join('')}</div></div>` : '';
  const only = set.notMine.filter((d) => d.stage === 'apply'), info = set.program;
  const line = !left ? allReady(only, T)
    : stop.kind === 'apply' ? `<p>${T.L(`남은 서류 ${left}개를 모으면 원서를 낼 수 있어요.`, `Collect the remaining ${left} document${left === 1 ? '' : 's'} to apply.`)}</p>` : '';
  const site = info.site && stop.kind === 'apply' && stop.phase !== 'before' ? `<a class="jb-more" href="${esc(info.site)}" target="_blank" rel="noopener noreferrer"><span>${T.L('온라인 접수 사이트 열기', 'Open the application site')}<span class="sr-only"> (${T.L('새 탭에서 열림', 'opens in new tab')})</span></span>${GO}</a>` : '';
  const rules = facts(...(info.rules || []).map((r) => fact(T, null, '', r)), ...(info.unclear || []).map((r) => `<li class="pv-ask"><b>${askLabel(false, T)}</b> ${esc(T.pick(r))}</li>`), ...[[T.L('서류 보낼 곳', 'Send documents to'), info.mail], [T.L('물어볼 곳', 'Who to ask'), info.ask]].map(([label, o]) => (o ? fact(T, null, label, o) : '')));
  const other = stop.kind === 'closed' ? `<button type="button" class="jb-more" data-action="nav" data-page="univ"><span>${T.L('지금 지원할 수 있는 과정 보기', 'See programs open now')}</span>${GO}</button>` : '';
  return `${bar(c, T)}${line}${site}${sent}${other}${s.docs ? facts(fact(T, one(s.docs.start), T.L('서류 마감', 'Document deadline'), s.docs.say)) : ''}${docs(set.mine.filter((d) => d.stage === 'apply'), program, T)}${only.length ? fold('apply', onlyLabel(only.length, T), docs(only, program, T)) : ''}${rules}`;
}

function visaBody(t, isNow, c, T) {
  const { program, plan, set } = t, s = schedule(t);
  if (!plan.visaGuide) return `<p>${T.L('비자 서류는 신청하는 나라의 한국 대사관이나 비자신청센터에서 확인해 주세요.', 'Check the visa documents with the Korean embassy or visa center where you will apply.')}</p>`;
  const { place, rules } = set.visa;
  const mine = set.mine.filter((d) => d.stage === 'visa'), only = set.notMine.filter((d) => d.stage === 'visa');
  const list = docs(mine, program, T), rest = only.length ? onlyLabel(only.length, T) : '';
  return `<p>${T.L('몽골에서 신청하는 몽골 학생에게 맞는 안내예요.', 'For Mongolian students who apply in Mongolia.')}</p>${facts(
    fact(T, null, T.L('신청하는 때', 'When'), T.L('표준입학허가서를 받으면 신청해요.', 'Apply once you have the standard certificate of admission.'), s.notes.visa),
    fact(T, null, T.L('신청하는 곳', 'Where'), place.say),
    ...rules.filter((r) => r !== place.rule).map((r) => fact(T, null, T.L('번역', 'Translation'), r)))}${isNow
    ? `${bar(c, T)}${c.n === c.total ? allReady(only, T) : ''}${list}${rest ? fold('visa', rest, docs(only, program, T)) : ''}`
    : fold('visa', T.L(`비자 서류 ${mine.length}개`, `${mine.length} visa documents`), `${list}${rest ? `<p class="pv-sub">${rest}</p>${docs(only, program, T)}` : ''}`)}`;
}

/** 다섯 단계. body는 펼친 단계만 짓는다. */
function steps(t, stop, now, T) {
  const { program, plan, set } = t, s = schedule(t), c = stageCounts(set, T.profile), { L } = T;
  const unset = L('날짜는 대학이 알려 줘요', 'The university sets the date');
  const practice = Object.hasOwn(INTERVIEW_PROGRAMS, program.id) && (s.interview ? daysUntil(s.interview[1], T.now) !== null : plan.round.status.state !== 'past');
  const visaDone = c.visa.total > 0 && c.visa.n === c.visa.total, visaOnly = set.notMine.filter((d) => d.stage === 'visa');
  const originals = s.originals ? fact(T, one(s.originals.start), L('원본 서류', 'Originals'), s.originals.say) : '';
  return [
    { id: 'apply', title: L('원서 내기', 'Apply'), done: stop.applied, sub: stop.applied ? appliedText(t, plan.round.start, T) : [T.pick(set.program.howShort), fee(program, T)].filter(Boolean).join(' '), body: () => applyBody(t, stop, c.apply, T) },
    { id: 'result', title: L('합격 발표', 'Admission result'),
      sub: [s.interview && L(`${short(s.interview, T)} 면접`, `Interview ${short(s.interview, T)}`), s.result && L(`${short(s.result, T)} 발표`, `${s.interview ? 'result' : 'Result'} ${short(s.result, T)}`)].filter(Boolean).join(', ') || unset,
      body: () => `${facts(s.interview || s.notes.interview ? fact(T, s.interview, L('면접', 'Interview'), s.notes.interview) : '', fact(T, s.result, L('합격 발표', 'Result'), s.notes.result || (s.result ? '' : unset)))}${practice ? `<button type="button" class="jb-more" data-action="interviewOpen" data-id="${esc(program.id)}"><span>${L('면접을 한국어로 연습하기', 'Practice the interview in Korean')}</span>${GO}</button>` : ''}` },
    { id: 'enroll', title: L('등록과 입학허가서', 'Tuition and admission letter'), sub: s.pay ? L(`등록금 ${short(s.pay, T)}`, `Tuition ${short(s.pay, T)}`) : unset,
      body: () => `${facts(fact(T, s.pay, L('등록금', 'Tuition'), s.notes.pay || (s.pay ? L('합격하면 이 기간에 내요.', 'Pay in this period if you are admitted.') : unset)),
        fact(T, s.letter, L('표준입학허가서', 'Standard certificate of admission'), L('비자를 신청할 때 내는 입학 허가서예요.', 'The admission letter you submit for your visa.'), s.notes.letter),
        originals)}${docs(set.all.filter((d) => d.stage === 'admitted'), program, T)}` },
    { id: 'visa', title: L(`비자 신청(${plan.visa.type})`, `Visa application (${plan.visa.type})`), done: visaDone,
      sub: !plan.visaGuide ? L('신청하는 나라에서 확인해요', 'Check where you will apply') : !visaDone ? T.pick(set.visa.place.short)
        : unmarked(visaOnly) ? L('해당하는 사람만 내는 서류도 살펴보세요', 'Also check the documents only some applicants submit') : L('꼭 내는 서류를 모두 준비했어요', 'All required documents are ready'),
      body: () => `${stop.kind === 'originals' && now === 'visa' ? facts(originals) : ''}${visaBody(t, now === 'visa', c.visa, T)}` },
    { id: 'start', title: L('입학', 'Start of classes'), sub: [s.start ? monthDay(s.start[0], T.en, 0) : T.pick(program.term), T.pick(program.place)].filter(Boolean).join(', '),
      body: () => facts(fact(T, s.start, L('수업 시작', 'Classes start'), s.notes.start || T.pick(program.name))) }
  ];
}

/** 이 화면의 날짜와 서류를 옮긴 원문. 같은 주소는 한 번만 적는다. */
function sources(view, { program, set }, T) {
  const embassy = set.visa && (view.posts || []).find((p) => p.id === 'visa-kvac-only-2027');
  // 비자 서류의 결론을 대학 인증 결과로 풀었으면(visaDocsFor) 그 발표와 확인일도 출처에 둔다.
  const list = new Map([program, set.program, set.visa, set.visa && set.visa.accreditation, embassy].filter(Boolean).map((x) => [x.source.url, x]));
  return `<ul class="pv-src" aria-label="${T.L('출처', 'Sources')}">${[...list.values()].map(({ source, checkedAt }) => `<li><a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(T.pick(source.title))}<span class="sr-only"> (${T.L('새 탭에서 열림', 'opens in new tab')})</span></a> ${T.L(`${T.md(checkedAt)} 확인`, `checked ${T.md(checkedAt)}`)}</li>`).join('')}</ul>`;
}

/** 준비 탭의 여정 줄. 고른 과정이 없으면 빈 글. view.step은 편 단계다(없으면 지금 단계, 빈 글이면 모두 접음). */
export function renderPrep(view) {
  const T = ctx(view), t = pathTarget(view, T, true);
  if (!t) return '';
  const row = (text) => `<button type="button" class="jb-more" data-action="nav" data-page="path"><span>${text}</span>${GO}</button>`;
  const top = `<p class="pv-k">${T.L('고른 과정', 'Your program')}</p>`;
  if (t.plan.status !== 'available') return `<div class="sx jb pv">${top}${hero(t.program, [T.L('이 학기 모집요강은 아직 확인하지 못했어요', 'The guide for this intake is not confirmed yet'), ''], 0, T)}${row(T.L('내 길에서 학기 바꾸기', 'Change the intake in My path'))}</div>`;
  const stop = nextStop(t, T), now = stepNow(stop, t, T), open = view.step ?? now, { plan } = t;
  // 요강 만료(날짜 · 서류 다시 확인)와 인증 만료(인증으로 푼 비자 서류만 KVAC에 다시 물음)는 따로 알린다. 인증 만료는 비자 안내가 있을 때만 있다.
  const stale = [plan.applicationGuide, plan.documentGuide, plan.visaGuide].some((g) => g?.stale), accOld = plan.visaGuide?.accreditationStale === true;
  const staleNote = [stale && T.L('확인한 지 90일이 지난 안내가 있어요. 날짜와 서류는 아래 원문에서 다시 확인하세요.', 'Some guides were checked more than 90 days ago. Check dates and documents in the originals below.'),
    accOld && (stale ? T.L('대학 인증 결과도 그사이 새로 나왔을 수 있어서, 인증 결과로 낸 비자 서류의 결론은 KVAC에 다시 물어보세요.', 'A newer university accreditation result may also be out, so confirm with KVAC the visa document conclusions based on it.')
      : T.L('대학 인증 결과를 확인한 지 90일이 지났어요. 그사이 새 결과가 나왔을 수 있어서, 인증 결과로 낸 비자 서류의 결론은 KVAC에 다시 물어보세요.', 'The university accreditation result was checked more than 90 days ago. A newer result may be out, so confirm with KVAC the visa document conclusions based on it.'))].filter(Boolean).join(' ');
  const list = steps(t, stop, now, T).map((s) => `<li class="pv-step${s.id === now ? ' is-now' : s.done ? ' is-done' : ''}"${s.id === now ? ' aria-current="step"' : ''}><span class="pv-pin" aria-hidden="true"></span><h3><button type="button" class="pv-btn" id="pv-${s.id}" aria-expanded="${s.id === open}" aria-controls="pv-${s.id}-b" data-action="prepStep" data-id="${s.id}"><span>${esc(s.title)}${s.id === now ? ` <em>${T.L('지금', 'Now')}</em>` : ''}<small>${esc(s.sub)}</small></span>${DOWN}</button></h3><div class="pv-body" id="pv-${s.id}-b"${s.id === open ? '' : ' hidden'}>${s.id === open ? s.body() : ''}</div></li>`).join('');
  return `<div class="sx jb pv">${top}${hero(t.program, heroText(stop, t, T), stop.kind === 'interview' && stop.phase === 'during' ? 0 : stop.days, T)}
${staleNote ? `<p class="sx-note is-box">${staleNote}</p>` : ''}${view.docFull ? `<p class="sx-store is-warn">${T.L(...PATH_TEXT.full)}</p>` : ''}
<section class="jb-card" aria-labelledby="pv-steps-h"><div class="jb-ch"><h2 id="pv-steps-h">${T.L('입학까지 다섯 단계', 'Five steps to your first class')}</h2></div><ol class="pv-steps">${list}</ol></section>
${row(T.L('서류 점검과 번역 초안은 내 길에서 해요', 'Check documents and draft translations in My path'))}
<p class="sx-fine">${T.L('「냈어요」와 「준비했어요」는 내가 표시한 것이에요. 대학이나 비자신청센터(KVAC)가 확인한 것이 아니에요.', '“Applied” and “Ready” are your own marks, not a check by the university or the visa center (KVAC).')}</p>${storeNote(T)}${t.set.program.status ? `<p class="sx-fine">${esc(T.pick(t.set.program.status))}</p>` : ''}
${sources(view, t, T)}</div>`;
}

/** 원클릭으로 준비를 시작할 대학 학부 3곳(접수 예정 · 진행 중). 확정 문구표 2026-12-08. */
export const QUICK_START = Object.freeze(['wku-ug', 'jj-ug', 'jbnu-ug']);
/** 확정 문구표의 5단계 수속 이름. */
const FIVE_STEPS = [['원서 접수', 'Application'], ['합격 발표', 'Results'], ['등록과 입학허가서', 'Tuition and admission letter'], ['비자 신청', 'Visa application'], ['입학', 'Enrollment']];
const STUDY_CHECK = 'https://synk.im/study-abroad/check/';
/** 지금 열려 있거나 다음에 열리는 접수 차수. 모두 지났으면 null(요강 확인). */
function nextRound(program, asOf) {
  if (program.applyRounds?.length) {
    const r = program.applyRounds.find(([, end]) => end >= asOf);
    return r ? { open: r[0] <= asOf, span: r } : null;
  }
  if (program.applyOpens) return { open: program.applyOpens <= asOf, single: program.applyOpens };
  return null;
}
/**
 * 과정을 아직 고르지 않은 유학 준비 학생에게 보이는 시작 판: 대학 고르기 한 줄, 원클릭 시작 대학 3곳(pathPick),
 * 원서 접수부터 입학까지 5단계 미리보기, 60초 유학 자격 확인 링크. 과정을 고르기 전에도 준비 탭이 비지 않는다.
 */
export function renderPrepStart(view) {
  const T = ctx(view);
  const entry = `<section class="sx sx-entry" aria-label="${T.L('대학 고르기', 'Pick a school')}"><button type="button" class="sx-entry-btn" data-action="nav" data-page="univ"><span><b>${T.L('대학을 고르면 입학까지 챙겨 드려요', 'Pick a school and follow every step to your first class')}</b><small>${T.L('원서 서류, 합격 발표, 비자, 입학 날짜를 여기에서 한 번에 봐요.', 'See application documents, results, visa and start dates in one place.')}</small></span><span class="sx-go" aria-hidden="true">${GO}</span></button></section>`;
  const picks = QUICK_START.map((id) => T.programs.find((p) => p.id === id && !p.example)).filter(Boolean);
  const cards = picks.map((p) => {
    const r = nextRound(p, T.asOf);
    const when = r
      ? (r.single
        ? `${r.open ? T.L('접수 시작', 'Opened') : T.L('접수 예정', 'Opens')} ${T.md(r.single)}`
        : `${r.open ? T.L('접수 중', 'Open now') : T.L('접수 예정', 'Opens')} ${T.md(r.span[0])}~${T.md(r.span[1])}`)
      : T.L('요강 확인', 'See guide');
    return `<li><button type="button" class="pq-card${r?.open ? ' is-open' : ''}" data-action="pathPick" data-id="${esc(p.id)}"><span class="pq-name">${esc(T.pick(p.name))}${p.level !== 'language' ? T.L(' 학부', ' undergraduate') : ''}</span><span class="pq-meta">${esc(T.pick(p.place))}</span><span class="pq-when">${esc(when)}</span><span class="pq-go">${T.L('이 과정으로 준비 시작', 'Start with this program')}${GO}</span></button></li>`;
  }).join('');
  const steps = FIVE_STEPS.map(([ko, en], i) => `<li><span class="pq-no">${i + 1}</span><span>${T.L(ko, en)}</span></li>`).join('');
  const quick = picks.length ? `<section class="pq" aria-labelledby="pq-h"><div class="sec-h"><h2 id="pq-h">${T.L('원서 접수부터 입학까지 5단계 수속', 'Five steps from application to enrollment')}</h2><span>${T.L('대학 공개 모집 요강 기준', 'Based on published university admissions guides')}</span></div><ul class="pq-grid">${cards}</ul><ol class="pq-steps">${steps}</ol><p class="pq-note">${T.L('서류 점검과 몽골어 번역 초안 작성은 각 서류 항목에서 바로 실행합니다.', 'Document checks and Mongolian draft translations run from each document item.')}</p><p class="pq-links"><a class="btn-line" href="${STUDY_CHECK}" target="_blank" rel="noopener noreferrer">${T.L('60초 유학 자격과 비용 확인', 'Check eligibility and costs in 60 seconds')}<span class="sr-only"> (${T.L('새 탭에서 열림', 'opens in new tab')})</span></a></p></section>` : '';
  return entry + quick;
}
// 새 겉(view-data.mjs)이 같은 날짜 글과 큰 숫자 글을 쓰게 내보낸다.
export { heroText, schedule, short, during };
