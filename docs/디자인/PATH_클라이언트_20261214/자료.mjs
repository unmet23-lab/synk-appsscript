// PATH 클라이언트 시안의 자료(2026-12-14).
// 지금 앱의 자료 모듈(experiences/path-app/*-data.mjs)을 그대로 읽어 시안 화면의 꼴로만 바꾼다.
// 금액, 날짜, 조건, 출처는 모두 그 모듈의 값이고 시안이 지어낸 숫자는 없다. 날짜는 앱과 같이 한국 날짜로 센다.
import { PROGRAMS, RULES, programsFor, applyWindow, financeRule, scholarshipAmount, accreditationShort, accreditationLine } from '../../../experiences/path-app/study-data.mjs';
import { CHANNELS, allPosts, programDates, nextDate, dateStatus, isNewPost } from '../../../experiences/path-app/channel-data.mjs';
import { docsFor, TRANSLATE_DOCS } from '../../../experiences/path-app/docs-data.mjs';
import { ARRIVAL_MILESTONES, ARRIVAL_GROUPS, createArrivalPlan } from '../../../experiences/path-app/settle-90d.mjs';
import { EXISTING_TOOLS } from '../../../experiences/path-app/content.mjs';
import { TRACKS } from '../../../experiences/path-app/interview-shape.mjs';
import { buildAskSources } from '../../../experiences/path-app/ask-sources.mjs';
import { CONTACTS, EMERGENCY_CHECKED, URGENT_TEXT } from '../../../experiences/path-app/emergency.mjs';
import { maskAsk, MASK_TOKEN } from '../../../experiences/path-app/ask-shape.mjs';

// ── 날짜와 돈 ──
const DAY = 86400000;
const todayKst = () => Math.floor((Date.now() + 9 * 3600000) / DAY);
/** 그날까지 남은 날(지났으면 음수). */
export const daysTo = (d) => (d ? Date.parse(d + 'T00:00:00Z') / DAY - todayKst() : null);
const md = (d) => { if (!d) return ''; const [, m, dd] = d.split('-').map(Number); return `${m}월\u00a0${dd}일`; };
const won = (n) => (n == null ? '' : `${n.toLocaleString('ko-KR')}원`);
// 「324만 8,000원」: 공개 앱의 근거 문장(ask-sources wonKo)과 같은 꼴. 소수 만 원(324.8만 원)은 쓰지 않는다
const man = (n) => { const m = Math.floor(n / 10000), r = n % 10000; return m ? `${m.toLocaleString('ko-KR')}만${r ? ` ${r.toLocaleString('ko-KR')}원` : ' 원'}` : won(n); };
// 자료의 가운뎃점 나열은 화면에서 쉼표로 읽힌다
const tidy = (s) => String(s ?? '').replace(/\s·\s/g, ', ');
// 접수 안내 문장 속 「2026-12-28부터 12-31까지」를 「12월 28일부터 12월 31일까지」로. 날짜가 문장에 묻히지 않게(12-14 맹검)
const dateKo = (s) => String(s ?? '')
  .replace(/(\d{4})-(\d{2})-(\d{2})~(\d{2})-(\d{2})/g, (_, y, m, d, m2, d2) => `${+m}월\u00a0${+d}일~${+m2}월\u00a0${+d2}일`)
  .replace(/(\d{4})-(\d{2})-(\d{2})/g, (_, y, m, d) => `${+m}월\u00a0${+d}일`)
  .replace(/(?<![\d-])(\d{2})-(\d{2})(?![\d-])/g, (_, m, d) => `${+m}월\u00a0${+d}일`);
// 처음 보는 사람이 막히는 약어는 보이는 글에서 처음 나올 때 풀어 쓴다(12-14 맹검 [이해]). 자료 원문은 그대로 둔다
const GLOSS = [[/\bIBT(?!\()/, 'IBT(컴퓨터 시험)'], [/\bPBT(?!\()/, 'PBT(종이 시험)'], [/(?<![(\-A-Za-z])GKS(?![)A-Za-z])/, '정부초청장학생(GKS)'], [/(?<![(A-Za-z])KVAC(?![)A-Za-z])/, '한국비자신청센터(KVAC)']];
const gloss = (s) => GLOSS.reduce((t, [re, to]) => t.replace(re, to), String(s ?? ''));
// 할 일 자세히에 「접수 기간」 줄을 따로 두면, 안내 문장에서 같은 기간을 말하는 문장은 뺀다
const dropDate = (s, iso) => String(s || '').split(/(?<=\.)\s+/).filter((x) => !x.includes(`${md(iso)}부터`)).join(' ');
// 목록 줄에는 첫 문장만 둔다. 나머지는 자세히에 있다(12-14 맹검 [C129])
export const firstSent = (s) => String(s || '').split(/(?<=[.요])\s+/)[0] || '';
// 소식의 날 자세히: 접수 기간(시각까지)과 시험 날을 칸으로 세우고, 본문에서는 그 날짜를 말하는 문장을 뺀다(12-14 맹검 [C129])
const dayKo = (iso) => { const [, m, d] = String(iso).split('-'); return `${+m}월 ${+d}일`; };
const hourAt = (text, iso, verb) => { const r = text.match(new RegExp(`${dayKo(iso)} (\\d{1,2})시에 ${verb}`)); return r ? `\u00a0${r[1]}시` : ''; };
function newsFacts(post, d) {
  const text = post.points.map((x) => x.ko).join(' ');
  const facts = [], used = [];
  if (d.kind === 'apply' && d.end && d.end !== d.start) {
    facts.push(['접수 기간', `${md(d.start)}${hourAt(text, d.start, '시작')}부터 ${md(d.end)}${hourAt(text, d.end, '끝나')}까지`]);
    used.push(d.start, d.end);
    const exam = post.dates.find((x) => x.kind === 'exam');
    if (exam) { facts.push(['시험 날', md(exam.start)]); used.push(exam.start); }
  }
  const rest = (s) => s.split(/(?<=[.요])\s+/).filter((x) => !used.some((iso) => x.includes(dayKo(iso)))).join(' ');
  return { facts, lead: facts.length ? gloss(tidy(rest(post.points[0].ko))) : gloss(tidy(post.title.ko)), points: facts.length ? [] : [gloss(tidy(post.points[0].ko))] };
}
const asset = (n) => new URL(`../../../experiences/path-app/assets/${n}.webp`, import.meta.url).href;

// ── 과정: 공개판과 같은 실제 과정만(예시 과정은 싣지 않는다) ──
const REAL = programsFor(PROGRAMS, true);
const KIND = { language: '어학', undergraduate: '학부' };
function splitName(p) {
  const [uni, ...rest] = p.name.ko.split(' ');
  return { uni, name: rest.join(' ') || '학부 신입학' };
}
const rounds = (p) => p.applyRounds || [[p.applyOpens ?? null, p.applyCloses ?? null]];
function semesterFee(p) {
  if (Array.isArray(p.tuitionBySemester)) return p.tuitionBySemester[0];
  return Math.round(p.costs.tuition / (p.semestersPerYear || 1));
}
/** 다음 접수 마감. 접수 중이면 그 차수, 시작 전이면 다음 차수. 다 끝났으면 null. */
function nextOf(p) {
  const w = applyWindow(p);
  if (w.state !== 'open' && w.state !== 'before') return null;
  const all = rounds(p), i = (w.round || 1) - 1, [a, b] = all[i];
  const n = all.length > 1 ? `${i + 1}차 ` : '';
  return { id: `univ-${p.id}-${a}`, days: daysTo(b), date: b, opens: w.state === 'before' ? a : null, opensMd: w.state === 'before' ? md(a) : '', toOpen: w.state === 'before' ? w.days : null, label: `${n}원서 마감`, short: `${n}마감`, round: a };
}

export const schoolLabel = (k) => ({ high: '고등학교 졸업(예정)' }[k] || '');
export const money = (n) => man(n);

function fitOf(p, c) {
  const need = p.requires.topik, t = c.topik;
  const fr = financeRule(RULES, p.visa, p.region);
  const items = [
    { label: '한국어', me: t == null ? '아직 안 넣음' : t === 0 ? '급수 없음' : `TOPIK ${t}급`, need: need ? `TOPIK ${need}급 이상 필요` : '급수 없어도 돼요', state: !need ? 'ok' : t == null ? 'unk' : t >= need ? 'ok' : 'miss', miss: '한국어 급수' },
    { label: '학력', me: c.school ? schoolLabel(c.school) : '아직 안 넣음', need: '고등학교 졸업(예정) 필요', state: c.school ? 'ok' : 'unk', miss: '학력' },
    { label: '준비한 돈', me: c.money ? man(c.money) : '아직 안 넣음', need: fr ? `잔고 ${man(fr.won)} 이상 필요` : '확인 필요', state: !fr || c.money == null ? 'unk' : c.money >= fr.won ? 'ok' : 'miss', miss: '준비한 돈' },
  ];
  const miss = items.find((x) => x.state === 'miss');
  const unknown = !miss && (items[0].state === 'unk' || items[1].state === 'unk');
  const okCount = items.filter((x) => x.state === 'ok').length;
  // ok: 급수와 학력이 맞음(준비한 돈은 아직 모를 수 있다). full: 세 조건이 모두 맞음. 목록 줄이 자세히의 「2 / 3 맞음」과 어긋나지 않게 나눈다
  return { items, ok: !miss && !unknown, full: !miss && okCount === items.length, unknown, missLabel: miss ? miss.miss : '', okCount };
}

function scholarOf(p, c) {
  const steps = p.scholarship || [];
  const mineAt = c.topik == null ? -1 : steps.reduce((k, s, i) => (s.topik <= c.topik ? i : k), -1);
  return steps.map((s, i) => ({
    k: s.topik ? `TOPIK ${s.topik}급 이상${i === mineAt ? ', 내 급수' : ''}` : `모든 신입생${i === mineAt ? ', 내 급수' : ''}`,
    v: `${won(scholarshipAmount(p, s))}${p.scholarshipTerms === 1 ? ' 감면, 첫 학기' : ' 감면'}`,
    mine: i === mineAt,
  }));
}

function programView(p, c) {
  const nm = splitName(p);
  const oneTime = p.oneTimeCosts || [];
  const costs = [{ label: '등록금, 한 해', v: won(p.costs.tuition) }];
  costs.push(p.costs.dorm != null ? { label: `기숙사, ${tidy(p.dormLabel?.ko || '한 해')}`, v: won(p.costs.dorm) } : { label: '기숙사', v: '한 해 금액 안내 없음' });
  for (const o of oneTime) costs.push({ label: `${o.label.ko}, 처음 한 번`, v: won(o.won) });
  if (p.costs.living == null) costs.push({ label: '생활비', v: '대학 안내 없음' });
  const total = p.costs.tuition + (p.costs.dorm || 0) + (p.costs.living || 0) + oneTime.reduce((s, o) => s + o.won, 0);
  const short = accreditationShort(p), line = accreditationLine(p);
  const fee = semesterFee(p);
  return {
    id: p.id, uni: nm.uni, name: nm.name, kind: KIND[p.level], city: p.place.ko, term: p.term?.ko || '',
    needKorean: p.requires.topik ? `TOPIK ${p.requires.topik}급 이상` : '급수 없어도 돼요',
    requiresNote: tidy(p.requiresNote?.ko),
    feeShort: man(fee), fee: won(fee),
    next: nextOf(p), fit: fitOf(p, c),
    costs, costTotal: won(total), costNote: tidy(p.costsNote?.ko),
    rounds: rounds(p).map(([a, b], i, all) => ({ name: all.length > 1 ? `${i + 1}차` : '접수', range: `${md(a)} ~ ${md(b)}`, days: daysTo(b) })),
    applyNote: dateKo(tidy(p.applyNote?.ko)),
    scholar: scholarOf(p, c), scholarNote: tidy(p.scholarshipNote?.ko),
    accr: short ? { k: short.ko, v: line.ko } : null,
    src: { url: p.source.url, label: p.source.title.ko, checked: md(p.checkedAt) },
  };
}

/** 대학과 과정: 접수가 남은 과정부터 마감이 가까운 순서로. */
export function programs(S) {
  const all = REAL.map((p) => programView(p, S.cond));
  return all.sort((a, b) => (a.next ? a.next.days : 1e9) - (b.next ? b.next.days : 1e9));
}

/** 홈의 과정 표. */
export function programRows() {
  const rows = programs({ cond: { topik: null, school: null, money: null } }).map((p) => ({
    uni: p.uni, prog: `${p.name}, ${p.term}`, korean: p.needKorean, fee: p.fee,
    dueCls: !p.next ? 'gone' : p.next.days <= 14 ? 'now' : '',
    due: !p.next ? '이번 접수 끝' : p.next.opens ? `${md(p.next.opens)} 시작, ${md(p.next.date)} 마감` : `${md(p.next.date)}, D-${p.next.days}`,
  }));
  return { rows, checked: oldestCheck() };
}

export function oldestCheck() {
  const d = [...REAL.map((p) => p.checkedAt), ...RULES.map((r) => r.checkedAt)].filter(Boolean).sort()[0];
  return md(d);
}

// ── 서류: 고른 과정의 세 묶음(지금 앱의 묶음 이름) ──
const STAGE = { apply: '원서와 함께', admitted: '합격 뒤', visa: '비자' };
const briefKo = (b, p) => (!b ? '' : b.ko ? b.ko : b[p.region]?.ko || '');
function docItem(d, p, src, checkedAt) {
  const brief = tidy(briefKo(d.brief, p));
  return {
    id: d.id, name: tidy(d.name.ko), where: tidy(d.from?.ko), when: tidy(d.when?.ko), form: tidy(d.paper?.ko),
    due: (d.due || []).map((x) => x.ko).join(', '), note: tidy(d.note?.ko), ask: tidy(d.unclear?.ko),
    line: tidy(d.from?.ko) || brief || tidy(d.note?.ko),
    tag: d.paper && d.paper.ko.length <= 7 ? d.paper.ko : '',
    optional: !!d.only, onlyCond: tidy(d.only?.cond?.ko),
    translate: Object.hasOwn(TRANSLATE_DOCS, d.id), groupLabel: STAGE[d.stage],
    src: { url: src.url, label: src.title.ko, checked: md(checkedAt) },
  };
}
export function docGroups(S) {
  const p = REAL.find((x) => x.id === S.prog);
  const set = p && docsFor(p);
  if (!set) return null;
  const nm = splitName(p);
  const groups = ['apply', 'admitted', 'visa'].map((k) => ({
    key: k, label: STAGE[k],
    items: set.all.filter((d) => d.stage === k).map((d) => docItem(d, p, k === 'visa' ? set.visa.source : set.program.source, k === 'visa' ? set.visa.checkedAt : set.program.checkedAt)),
  })).filter((g) => g.items.length);
  return { prog: { ...nm, term: p.term?.ko || '' }, groups, how: tidy(set.program.howShort?.ko), ask: tidy(set.program.ask?.ko) };
}

// ── 내 길: 고른 과정의 단계와 다음 날 ──
// 셋째 값은 휴대폰 눈금에 쓰는 짧은 이름(다섯 칸에 한 줄로 든다. 지금 단계의 긴 이름은 카드 아래 「지금 단계」 줄에 있다)
const STEPS = [['대학 고르기', 'programs', '대학'], ['원서와 서류', 'docs', '서류'], ['입학 면접', 'practice', '면접'], ['도착 첫 72시간', 'settle', '도착'], ['첫 출근', 'jobs', '출근']];
/** 원서를 낸 뒤의 일정(지금 차수). 학생이 나가는 면접, 합격 발표, 등록금. */
function afterOf(p, roundStart) {
  const a = p.afterApply;
  const r = a && a.rounds.find((x) => x.round === roundStart);
  if (!r) return [];
  const out = [];
  if (r.interview) out.push({ key: 'interview', title: '입학 면접', date: r.interview[0], note: a.notes.interview?.ko });
  out.push({ key: 'result', title: '합격 발표', date: r.result, note: a.notes.result?.ko });
  if (r.pay) out.push({ key: 'pay', title: '등록금 내기', date: r.pay[1], note: a.notes.pay?.ko });
  if (r.letter) out.push({ key: 'letter', title: '표준입학허가서', date: r.letter, note: a.notes.letter?.ko });
  out.push({ key: 'start', title: '수업 시작', date: a.starts, note: a.notes.start?.ko });
  return out.map((x) => ({ ...x, id: `after-${p.id}-${roundStart}-${x.key}`, days: daysTo(x.date), note: dateKo(tidy(x.note)) }));
}
function applyDocs(S) {
  const g = docGroups(S);
  return g ? (g.groups.find((x) => x.key === 'apply')?.items || []).filter((d) => !d.optional) : [];
}
export function road(S) {
  const p = REAL.find((x) => x.id === S.prog);
  if (!p) {
    const mode = S.cond.topik == null ? 'topik' : 'pick';
    const fits = programs(S).filter((x) => x.next && x.fit.items[0].state === 'ok').length;
    return { empty: true, mode, fits, steps: STEPS.map(([label, go, short], i) => ({ label, go, short, state: i === 0 ? 'now' : '', p: i === 0 ? (mode === 'topik' ? '8%' : '50%') : '' })) };
  }
  const v = programView(p, S.cond);
  const docs = applyDocs(S), doneN = docs.filter((d) => S.done.includes(d.id)).length;
  const after = v.next ? afterOf(p, v.next.round) : [];
  const interview = after.find((x) => x.key === 'interview');
  const applying = !!v.next;
  const steps = STEPS.map(([label, go, short]) => ({ label, go, short, state: '', p: '' }));
  steps[0].state = 'done';
  if (applying) { steps[1].state = 'now'; steps[1].p = `${Math.max(8, Math.round((doneN / Math.max(docs.length, 1)) * 100))}%`; }
  else { steps[1].state = 'done'; steps[2].state = 'now'; steps[2].p = '30%'; }
  const left = docs.length - doneN;
  const now = applying
    ? { label: '원서와 서류', hint: left ? (left === docs.length ? `원서와 함께 낼 서류가 ${left}개예요.` : `원서와 함께 낼 서류 ${docs.length}개 가운데 ${left}개가 남았어요.`) : '서류를 다 챙겼어요.',
        due: left ? `${v.next.opens ? `${md(v.next.opens)}부터 ` : ''}${md(v.next.date)}까지 내요.` : `${md(v.next.date)}까지 원서를 내요.`, go: 'docs', cta: left ? '남은 서류 챙기기' : '서류 다시 보기' }
    : { label: '입학 면접', hint: interview ? `${md(interview.date)}에 면접을 봐요.` : '이번 접수는 끝났어요. 다음 모집 요강을 기다려요.', go: 'practice', cta: '면접 연습하기' };
  return {
    empty: false,
    prog: { uni: v.uni, name: v.name, term: v.term },
    next: v.next ? { id: v.next.id, days: v.next.days, label: v.next.label, short: v.next.short } : null,
    now, steps, interview: interview ? { date: md(interview.date), days: interview.days } : null,
  };
}
export function nextDue(S) {
  const r = road(S);
  return r.empty || !r.next ? null : { title: `${r.prog.uni} ${r.next.label}`, days: r.next.days };
}

// ── 소식: 지금 앱의 채널 글 + 대학 소식 ──
const POSTS = allPosts(REAL);
const chName = (id) => { const n = CHANNELS.find((c) => c.id === id)?.name.ko || ''; return n === 'TOPIK' ? '한국어능력시험 TOPIK' : n; };
function postView(p) {
  const n = nextDate(p, new Date(), { skipDocs: true });
  return {
    id: p.id, ch: chName(p.channel), channel: p.channel, title: gloss(tidy(p.title.ko)), lead: gloss(tidy(p.points[0].ko)),
    days: n ? n.status.days : null, posted: p.postedAt, checked: md(p.checkedAt), checkedShort: md(p.checkedAt),
    points: p.points.map((x) => gloss(tidy(x.ko))), note: tidy(p.note?.ko || ''), who: null, fresh: isNewPost(p),
    dates: p.dates.map((d) => { const st = dateStatus(d); return { id: d.id, label: gloss(tidy(d.label.ko)), date: d.kind === 'apply' ? `${md(d.start)} ~ ${md(d.end)}` : md(d.start), days: st.state === 'past' || st.state === 'cancelled' ? -1 : st.days }; }),
    src: { url: p.source.url, label: p.source.title.ko },
  };
}
export function channels() {
  return CHANNELS.map((c) => ({ id: c.id, name: c.name.ko, count: POSTS.filter((p) => p.channel === c.id).length })).filter((c) => c.count);
}
export function posts(tab = 'all') {
  return POSTS.filter((p) => tab === 'all' || p.channel === tab).map(postView)
    .sort((a, b) => (a.days ?? 1e9) - (b.days ?? 1e9) || (a.posted < b.posted ? 1 : a.posted > b.posted ? -1 : 0));
}

// ── 일자리: 공개 앱과 같은 길(공개 설정 파일 → 회사 서버)로 공식 공고를 받는다. 공고를 지어 넣지 않는다 ──
const COMPANY_KO = { Coupang: '쿠팡', Moloco: '몰로코' };
const KR = /^(서울|한국)$/;
const placesKo = (s) => String(s || '').split(';').map((x) => x.trim()).map((x) => (/^Seoul(, (South )?Korea)?$/i.test(x) ? '서울' : /^(South )?Korea$/i.test(x) ? '한국' : x))
  .filter((x, i, a) => x && a.indexOf(x) === i).sort((a, b) => (KR.test(b) ? 1 : 0) - (KR.test(a) ? 1 : 0));
const pad2 = (n) => String(n).padStart(2, '0');
const localDay = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? '' : md(`${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`); };
const localTime = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? '' : `${localDay(iso)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
let JOBS = { status: 'idle', jobs: [], at: '' };
export const jobsState = () => JOBS;
export const resetJobs = () => { JOBS = { status: 'idle', jobs: [], at: '' }; };
export async function loadJobs(done) {
  if (JOBS.status !== 'idle') return;
  JOBS = { ...JOBS, status: 'loading' };
  try {
    const c = await (await fetch('https://synk.im/path/app/config.json', { credentials: 'omit' })).json();
    const u = new URL('functions/v1/synk-path', String(c.accountApiUrl).replace(/\/?$/, '/'));
    u.searchParams.set('action', 'jobs');
    const r = await fetch(u.href, { headers: { apikey: c.supabasePublishableKey }, credentials: 'omit' });
    const d = await r.json();
    if (!r.ok || d.disabled || !Array.isArray(d.jobs)) throw new Error('off');
    const jobs = d.jobs.filter((j) => /^https:\/\//.test(j.url || '') && j.title)
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
      .map((j) => { const pl = placesKo(j.location); return { id: j.id, title: j.title, company: COMPANY_KO[j.company] || j.company, place: pl.length > 1 ? `${pl[0]} 외 ${pl.length - 1}곳` : pl[0] || '', placeAll: pl.join(', '), url: j.url, updated: j.updatedAt ? localDay(j.updatedAt) : '', seen: j.observedAt ? localTime(j.observedAt) : '' }; });
    JOBS = { status: 'ready', jobs, at: localTime(d.refresh?.checkedAt || d.jobs[0]?.observedAt || '') };
  } catch { JOBS = { status: 'error', jobs: [], at: '' }; }
  done?.();
}

// ── 연습: 지금 앱의 실사 장면과 공개 문구 ──
const tool = (id) => EXISTING_TOOLS.find((t) => t.id === id);
const PRACTICE = [
  { id: 'interview', tool: 'interview-study', k: '대학 면접실', t: '대학 입학 면접 연습', m: ['질문 6개', '약 5분'], qs: TRACKS.map((x) => ({ k: x.name, q: x.main })), photo: './그림/연습/interview.webp', go: '면접 연습 시작하기', short: '입학 면접' },
  { id: 'hotel', tool: 'workday-vr', k: '서울 호텔 로비', t: '호텔 프런트 실사 VR', m: ['실사 16편', '음성 발화'], img: 'hotel-vr', go: '호텔 프런트 체험하기', short: '호텔 프런트' },
  { id: 'trade', tool: 'trade-vr', k: '서울 강남 무역 사무실', t: '해외영업과 무역 실사 VR', m: ['실사 16편', '음성 발화'], img: 'trade-vr', go: '무역 사무실 체험하기', short: '해외영업과 무역' },
  { id: 'medical', tool: 'medical-vr', k: '서울 강남 국제진료실', t: '의료 코디네이터 실사 VR', m: ['실사 16편', '음성 발화'], img: 'medical-vr', go: '국제진료실 체험하기', short: '의료 코디네이터' },
  { id: 'kbeauty', tool: 'kbeauty-vr', k: '서울 성수 플래그십 스토어', t: 'K-뷰티 어드바이저 실사 VR', m: ['실사 16편', '음성 발화'], img: 'kbeauty-vr', go: '뷰티 매장 체험하기', short: 'K-뷰티 어드바이저' },
  { id: 'cafe', tool: 'cafe-vr', k: '서울 연남동 카페', t: '카페 바리스타 실사 VR', m: ['실사 16편', '음성 발화'], img: 'cafe-vr', go: '카페 체험하기', short: '카페 바리스타' },
  { id: 'startup', tool: 'startup-vr', k: '서울 성수 스타트업', t: 'IT 스타트업 오피스 실사 VR', m: ['실사 16편', '음성 발화'], img: 'startup-vr', go: '스타트업 체험하기', short: 'IT 스타트업' },
  { id: 'airport', tool: 'airport-vr', k: '인천공항 체크인 카운터', t: '인천공항 체크인 실사 VR', m: ['실사 16편', '음성 발화'], img: 'airport-vr', go: '공항 카운터 체험하기', short: '인천공항 체크인' },
].map((x) => ({ ...x, d: x.d || tool(x.tool)?.summary.ko || '', href: tool(x.tool)?.url || 'https://synk.im/path/vr/', img: x.photo ? new URL(x.photo, import.meta.url).href : asset(x.img) }));
// 입학 면접은 공개 앱의 애니메이션풍 그림(interview-study.webp) 대신 다른 장면과 같은 실사로 보인다(12-15 유호님 「앞으로 이 애니메이션 버전은 없애버리자」)
export const practice = () => PRACTICE;

export function sideCards(S) {
  const news = [...POSTS].sort((a, b) => (a.postedAt < b.postedAt ? 1 : -1)).slice(0, 3)
    .map((p) => ({ id: p.id, title: gloss(tidy(p.title.ko)), ch: chName(p.channel), checked: md(p.checkedAt), fresh: isNewPost(p) }));
  return { news, practice: PRACTICE.slice(0, 3).map((x) => ({ id: x.id, href: x.href, img: x.img, t: x.t, m: x.k })) };
}

// ── 도착과 정착: 지금 앱의 첫 72시간과 첫 90일 ──
const MS = new Map(ARRIVAL_MILESTONES.map((m) => [m.id, m]));
const whenOf = (m) => (m.offset != null ? (m.kind === 'legal' ? `도착 ${m.offset}일 안` : m.offset === 1 ? '도착 다음 날' : `도착 ${m.offset}일 뒤`) : m.when?.ko || (m.refMonths ? `${m.refMonths}개월 뒤 확인` : ''));
// 목록 오른쪽 칸에 드는 짧은 말(자세히에는 규칙 원문을 그대로 보인다)
const whenShort = (m) => (m.when?.ko ? m.when.ko.replace('이사한 날부터 ', '이사 뒤 ').replace(/ 이내$/, ' 안') : whenOf(m));
export const todayIso = () => new Date(todayKst() * DAY).toISOString().slice(0, 10);
export const mdDay = (d) => md(d);
// 도착 날짜를 넣으면 공개 앱과 같은 계산(createArrivalPlan)으로 항목마다 내 날짜와 남은 날을 센다
export function settle(S = {}) {
  const plan = createArrivalPlan({ arrivalDate: S.arrive || null, completedIds: S.done || [], today: todayIso() });
  const P = new Map(plan.items.map((i) => [i.id, i]));
  return ARRIVAL_GROUPS.map((g) => ({
    label: g.ko.replace(/\s*\(.*\)$/, ''), items: g.ids.map((id) => MS.get(id)).filter(Boolean).map((m) => {
      const p = P.get(m.id), due = p?.dueDate || p?.refDate || null;
      return { id: m.id, t: m.title.ko, d: m.note.ko, prep: m.prep?.ko || '', rule: m.kind === 'advice' && m.offset != null ? `${whenOf(m)}까지` : whenOf(m), must: m.kind === 'legal' || m.kind === 'event', when: due ? md(due) : whenShort(m), date: due ? md(due) : '', days: p?.dueDate ? p.daysLeft : null,
        group: g.ko.replace(/\s*\(.*\)$/, ''), src: m.source ? { url: m.source.url, label: m.source.ko } : null, checked: md(m.checkedAt) };
    }),
  }));
}

// ── 할 일: 날이 있는 일은 가까운 순서, 서류는 그 사이에 한 묶음 ──
export function todos(S) {
  const p = REAL.find((x) => x.id === S.prog);
  const dated = [];
  if (p) {
    const v = programView(p, S.cond);
    for (const d of programDates(p)) {
      if (d.docsDue) continue; // 원서를 낸 사람만의 서류 기한은 이 줄에 넣지 않는다
      const st = dateStatus(d);
      if (st.state === 'past' || st.state === 'cancelled') continue;
      const before = st.state === 'before';
      dated.push({ id: d.id, kind: 'due', title: `${d.label.ko} ${before ? '시작' : '마감'}`, sub: `${v.uni} ${v.name}`, days: before ? st.days : daysTo(d.end),
        date: md(before ? d.start : d.end), facts: d.end && d.end !== d.start ? [['접수 기간', `${md(d.start)}부터 ${md(d.end)}까지`]] : [], kindLabel: '원서 접수', body: d.end && d.end !== d.start ? dropDate(v.applyNote, d.start) : v.applyNote, src: v.src, go: ['programs', p.id], goLabel: '과정 자세히 보기', ics: d.id });
    }
    if (v.next) for (const a of afterOf(p, v.next.round)) {
      if (a.days == null || a.days < 0 || a.key === 'start' || a.key === 'letter') continue;
      dated.push({ id: a.id, kind: 'due', after: true, title: a.title, sub: firstSent(a.note), days: a.days, date: md(a.date), kindLabel: '원서를 낸 뒤', body: a.note, src: v.src,
        go: a.key === 'interview' ? ['practice', 'interview'] : ['programs', p.id], goLabel: a.key === 'interview' ? '면접 연습하기' : '과정 자세히 보기', ics: a.id });
    }
  }
  // 소식의 날: 3주 안에 있는 시험과 발표(대학 소식은 위 과정 날과 겹치므로 뺀다)
  for (const post of POSTS) {
    if (post.channel === 'univ') continue;
    for (const d of post.dates) {
      const st = dateStatus(d);
      if (st.state === 'past' || st.state === 'cancelled' || st.days == null || st.days > 21) continue;
      dated.push({ id: `news-${d.id}`, kind: 'news', title: gloss(tidy(d.label.ko)), sub: chName(post.channel), days: st.days, date: md(d.kind === 'apply' && st.state !== 'before' ? d.end : d.start),
        kindLabel: chName(post.channel), ...(({ facts, lead, points }) => ({ facts, body: lead, points }))(newsFacts(post, d)), src: { url: post.source.url, label: tidy(post.source.title.ko), checked: md(post.checkedAt) },
        go: ['news', post.id], goLabel: '소식 보기', ics: d.id });
    }
  }
  // 내 과정의 날이 먼저, 그다음 낼 서류, 소식에 나온 날은 맨 아래에 넷까지
  dated.sort((a, b) => a.days - b.days);
  const mine = dated.filter((t) => t.kind === 'due').map((t) => ({ ...t, bucket: t.after ? '원서를 낸 뒤' : '내 과정의 날' }));
  const news = dated.filter((t) => t.kind === 'news').slice(0, 4).map((t) => ({ ...t, bucket: '소식에 나온 날' }));
  const docs = applyDocs(S).map((d) => ({ id: `doc-${d.id}`, kind: 'doc', docId: d.id, title: d.name, sub: firstSent(d.line), days: null, date: '', bucket: '원서와 함께 낼 서류',
    kindLabel: '원서와 함께 낼 서류', body: d.note, points: d.ask ? [`대학에 물어볼 것: ${d.ask}`] : [], src: d.src, go: ['docs', d.id], goLabel: '서류에서 자세히 보기' }));
  docs.sort((a, b) => S.done.includes(a.docId) - S.done.includes(b.docId));
  // 하는 차례대로: 내 과정의 날, 원서와 함께 낼 서류, 원서를 낸 뒤, 소식(12-14 맹검 [C018])
  return [...mine.filter((t) => !t.after), ...docs, ...mine.filter((t) => t.after), ...news];
}
export function group(arr, fn) {
  const out = [];
  for (const x of arr) { const k = fn(x); let g = out.find((y) => y.key === k); if (!g) out.push((g = { key: k, items: [] })); g.items.push(x); }
  return out;
}

// ── 사이드바 숫자 ──
export function counts(S) {
  const out = {};
  const ps = programs(S);
  out.programs = { v: ps.length, now: ps.some((p) => p.next && p.next.days <= 14) }; // 목록 머리 「대학과 과정 N」과 같은 수(12-14 맹검 [C018])
  const left = applyDocs(S).filter((d) => !S.done.includes(d.id)).length;
  if (left) out.docs = { v: left, now: false };
  const fresh = POSTS.filter((p) => isNewPost(p)).length;
  if (fresh) out.news = { v: fresh, now: false };
  const week = todos(S).filter((t) => t.days != null && t.days >= 0 && t.days <= 7).length;
  if (week) out.today = { v: week, now: true };
  return out;
}

// ── 찾기와 표시 ──
const DOC_NAMES = new Map();
for (const p of REAL) { const s = docsFor(p); if (s) for (const d of s.all) DOC_NAMES.set(d.id, tidy(d.name.ko)); }
for (const m of ARRIVAL_MILESTONES) DOC_NAMES.set(m.id, m.title.ko);
export const docName = (id) => DOC_NAMES.get(id) || '';
export const isDoc = (id) => String(id).startsWith('doc-') || MS.has(id);
export const todoDoc = (id) => (String(id).startsWith('doc-') ? id.slice(4) : id);

/** 처음 열었을 때 고른 과정: 접수가 남은 원광대 학부, 끝났으면 접수가 남은 첫 과정. */
export function defaultProgram() {
  const want = REAL.find((p) => p.id === 'wku-ug' && nextOf(p));
  return (want || REAL.find((p) => nextOf(p)) || REAL[0]).id;
}
/** 처음 열었을 때 이미 챙긴 서류 둘(진행 막대가 보이게). */
export function seedDone() {
  return applyDocs({ prog: defaultProgram(), cond: {} }).slice(0, 2).map((d) => d.id);
}

export const askSamples = () => ['이 과정은 한국어 몇 급이 필요해요?', '잔고 증명은 얼마나 있어야 해요?', '졸업증명서에 아포스티유가 필요해요?', '외국에 있으면 면접은 어떻게 봐요?'];

/** 달력 파일(.ics). 과정 날, 원서 뒤 날, 소식 날 모두 찾는다. */
export function icsFor(id) {
  const all = [];
  for (const p of REAL) {
    const v = splitName(p);
    for (const d of programDates(p)) all.push({ id: d.id, title: `${v.uni} ${v.name} ${d.label.ko}`, start: d.kind === 'apply' ? d.end : d.start });
    for (const [a] of rounds(p)) for (const x of afterOf(p, a)) all.push({ id: x.id, title: `${v.uni} ${x.title}`, start: x.date });
  }
  for (const post of POSTS) for (const d of post.dates) all.push({ id: d.id, title: tidy(d.label.ko), start: d.kind === 'apply' ? d.end : d.start });
  const key = String(id).replace(/^news-/, '');
  const hit = all.find((x) => x.id === key);
  if (!hit) return null;
  const ymd = (s) => s.replace(/-/g, '');
  const end = new Date(Date.parse(hit.start + 'T00:00:00Z') + DAY).toISOString().slice(0, 10);
  const text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SYNK//PATH//KO', 'BEGIN:VEVENT', `UID:${hit.id}@path.synk.im`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`, `DTSTART;VALUE=DATE:${ymd(hit.start)}`, `DTEND;VALUE=DATE:${ymd(end)}`,
    `SUMMARY:${hit.title}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  return { title: hit.title, file: `${hit.id}.ics`, text };
}

/** 오른쪽 클릭 「원문 열기」의 주소. */
export function srcOf(view, id) {
  if (view === 'programs') return REAL.find((p) => p.id === id)?.source.url || null;
  if (view === 'news') return POSTS.find((p) => p.id === id)?.source.url || null;
  if (view === 'settle') return MS.get(id)?.source?.url || null;
  if (view === 'jobs') return JOBS.jobs.find((j) => j.id === id)?.url || null;
  if (view === 'docs' || (view === 'today' && String(id).startsWith('doc-'))) {
    const did = todoDoc(id);
    for (const p of REAL) { const s = docsFor(p); if (s && s.all.some((d) => d.id === did)) return (s.visa.docs.some((d) => d.id === did) ? s.visa.source : s.program.source).url; }
  }
  if (view === 'today') { const t = todos({ prog: null, cond: {}, done: [] }).find((x) => x.id === id); return t?.src?.url || null; }
  return null;
}

// ── 물어보기 ──
// 공개 앱이 AI에게 근거로 주는 묶음(ask-sources, 낡은 항목은 빠진다)에서 질문에 닿는 문장을 바로 찾는다.
// 문장은 고쳐 쓰지 않고 그대로 보인다. AI의 짧은 답은 공개 앱에서 SYNK ID로 로그인한 뒤 받는다.
let ASK_ITEMS = null;
const askItems = () => (ASK_ITEMS ??= buildAskSources(new Date()).items);
const STOP = new Set(['이', '그', '저', '이거', '과정', '대학', '어떻게', '있어야', '좀', '제가', '저는', '내가', '나는', '수', '할', '하는', '되는', '있는', '있나', '들어갈', '뭐', '무엇']);
// 묻는 말과 자료의 말이 다를 때 잇는다(자료 문장은 바꾸지 않는다)
const SYN = { 한국어: ['한국어', 'TOPIK'], 토픽: ['TOPIK'], topik: ['TOPIK'], 급수: ['한국어 성적', 'TOPIK'], 없이: ['없어도', '필수가 아니'], 필요: ['필요', '필수', '없어도'],
  얼마나: ['#원'], 얼마: ['#원'], 언제: ['까지', '기간'], 돈: ['잔고', '금액'], 비용: ['비용', '등록금', '수업료'], 졸업증명서: ['졸업(예정)증명서', '졸업증명서', '학력인증'],
  성적증명서: ['성적증명서'], 등록금: ['등록금', '수업료'], 비자: ['비자', 'D-2', 'D-4'], 마감: ['마감', '접수'], 외국: ['외국에'] };
const ENDING = /(해야|어야|아야|하나요|되나요|있나요|인가요|해요|돼요|봐요|내요|나요|어요|아요|에요|예요|으면|면)$/;
const PARTICLE = /(에서는|에서|으로는|으로|에게|까지|부터|은|는|이|가|을|를|에|의|로|와|과|도|만)$/;
const UNI_STEMS = [...new Set(REAL.map((x) => splitName(x).uni.slice(0, 2) + '대'))];
function askTerms(q) {
  const out = [];
  for (let w of String(q).replace(/[?？!.,()「」"']/g, ' ').split(/\s+/)) {
    if (!w) continue;
    if (SYN[w]) { out.push(SYN[w]); continue; }
    w = w.replace(ENDING, '');
    w = w.replace(PARTICLE, '') || w;
    if (SYN[w]) { out.push(SYN[w]); continue; }
    // 대학 이름과 과정 갈래는 찾을 범위를 정하는 데만 쓴다(askFocus)
    if (STOP.has(w) || w.length < 2 || UNI_STEMS.some((u) => w.startsWith(u)) || /^(한국어)?학당$|^학부$|^어학$|^어학당$/.test(w)) continue;
    out.push(SYN[w.toLowerCase()] || [w]);
  }
  return out;
}
/** 근거 항목이 시안의 어느 화면에서 열리는가. */
function askGo(it, S) {
  const sc = it.screen || '';
  if (sc.startsWith('univDetail/')) return ['programs', sc.slice(11)];
  if (sc.startsWith('post/')) return ['news', sc.slice(5)];
  if (it.kind === 'doc' && it.id.startsWith('doc-')) {
    const p = REAL.find((x) => x.id === S.prog), did = it.id.slice(4);
    if (p && docsFor(p)?.all.some((d) => d.id === did)) return ['docs', did];
  }
  if (it.program) return ['programs', it.program];
  return null;
}
/** 질문에 나온 대학(또는 「이 과정」)의 과정 id들. 없으면 null. */
function askFocus(q, p) {
  const named = REAL.filter((x) => q.includes(splitName(x).uni.slice(0, 2) + '대'));
  if (named.length) {
    const lang = /어학|학당|연수|교육센터/.test(q), ug = /학부|신입/.test(q);
    const pick = named.filter((x) => (lang ? x.level === 'language' : ug ? x.level !== 'language' : true));
    return (pick.length ? pick : named).map((x) => x.id);
  }
  if (p && /이\s*(과정|대학|학교)|여기/.test(q)) return [p.id];
  return null;
}
const has = (text, t) => (t === '#원' ? /\d원/.test(text) : text.includes(t));
let ASK_LINES = null;
function askLines() {
  if (ASK_LINES) return ASK_LINES;
  ASK_LINES = [];
  for (const it of askItems()) it.lines.ko.forEach((raw, i) => ASK_LINES.push({ it, i, line: tidy(raw), title: tidy(it.title.ko) }));
  return ASK_LINES;
}
/**
 * 질문에 닿는 근거 문장. 드문 낱말일수록 무겁게 센다(아포스티유, 화상 같은 말이 한국어, 필요 같은 말보다 앞선다).
 * 질문에 대학 이름이 있으면 그 대학, 「이 과정」이면 고른 과정, 「있나요」처럼 여러 과정을 묻는 말이면 고루, 그 밖에는 고른 과정을 조금 앞에 둔다.
 */
// 여권번호, 등록번호 같은 숫자는 공개 앱과 같은 함수로 가린 뒤에 찾고 남긴다
export const askMask = (q) => maskAsk(String(q).trim()).replaceAll(MASK_TOKEN, '[가린 번호]');
export function askFind(q, S) {
  q = askMask(q);
  const terms = askTerms(q), lines = askLines(), N = lines.length;
  const p = REAL.find((x) => x.id === S.prog) || null;
  const focus = askFocus(q, p), across = !focus && /있나요|어느|어디|어떤 (과정|대학)/.test(q);
  const fin = p ? financeRule(RULES, p.visa, p.region) : null;
  const idf = terms.map((set) => Math.log((N + 1) / (1 + lines.filter((l) => set.some((t) => has(l.line, t))).length)));
  const hits = [];
  for (const { it, i, line, title } of lines) {
    let s = 0, inLine = 0, met = 0;
    terms.forEach((set, k) => {
      if (set.some((t) => has(line, t))) { s += idf[k]; inLine++; met++; } else if (set.some((t) => has(title, t))) { s += idf[k] * 0.4; met++; }
    });
    // 낱말이 둘 이상이면 줄이나 그 제목에서 둘 이상 겹쳐야 한다(「필요」 한 낱말만 겹친 줄은 빼기)
    if (!inLine || met < Math.min(2, terms.length)) continue;
    let mult = 1;
    if (focus) mult = it.program ? (focus.includes(it.program) ? 2 : 0.2) : 0.7;
    else if (it.program && p && !across) mult = it.program === p.id ? 1.4 : 0.8;
    else if (it.kind === 'rule' && p) mult = fin && it.id === `rule-${fin.id}` ? 1.8 : it.title.ko.includes(`(${p.visa})`) ? 1.3 : it.title.ko.includes('(D-') ? 0.6 : 1;
    if (it.kind === 'channel') mult *= 0.8;
    hits.push({ key: `${it.id}#${i}`, item: it.id, program: it.program, line, title, score: s * mult, checked: it.checked ? md(it.checked) : '', src: it.source, go: askGo(it, S) });
  }
  hits.sort((x, y) => y.score - x.score);
  const top = hits[0]?.score || 0, out = [], per = new Map();
  for (const h of hits) {
    if (out.length >= 4 || h.score < Math.max(2.5, top * 0.45)) break;
    const n = per.get(h.item) || 0; if (n >= 2) continue;
    per.set(h.item, n + 1); out.push(h);
  }
  const fp = focus ? REAL.filter((x) => focus.includes(x.id)) : !across && p && out.some((h) => h.program === p.id) ? [p] : [];
  return { q, hits: out, count: REAL.length, focus: fp.map((x) => { const v = splitName(x); return `${v.uni} ${v.name}`; }).join(', ') };
}

/** 「위험해요」: 공개 앱과 같은 긴급 번호. AI를 부르지 않는다. 한국에서 지내는 목표면 한국 번호부터. */
export function emergency(goal) {
  const pack = (c) => CONTACTS.filter((x) => x.country === c).map((x) => ({ number: x.number, label: tidy(x.label.ko), what: tidy(x.what.ko), h24: x.hours === '24h', src: x.source }));
  const kr = { name: '한국에 있다면', items: pack('KR') }, mn = { name: '몽골에 있다면', items: pack('MN') };
  return { text: URGENT_TEXT.ko, checked: md(EMERGENCY_CHECKED), groups: goal === 'study' ? [mn, kr] : [kr, mn] };
}
