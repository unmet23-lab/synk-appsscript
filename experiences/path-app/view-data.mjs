// PATH 새 겉(사진 전면과 흰 판)이 그릴 자료. 창, DOM, 저장소를 쓰지 않는 순수 함수만 둔다.
// 금액, 날짜, 조건, 출처는 모두 지금 자료 모듈과 그 계산(study-data, match, path-ui, prep-ui, channel-data, settle-90d)의 값이다.
// 이 모듈은 화면이 그릴 꼴로만 바꾸고 지어내는 숫자는 없다. 글은 view-text.mjs의 열쇠로만 낸다(영어 화면에 한국어가 새지 않게).
// 새 사진 이름은 이 파일에만 온전한 글로 적는다. 공개 묶음 도구가 글에 적힌 이름 그대로 찾아 싣는다(이어 붙인 이름은 묶음이 멈춘다).
import { applyWindow, daysUntil, accreditationLine, accreditationShort, accreditationStale, annualizeWon, scholarshipAmount } from './study-data.mjs';
import { matchProgram, programCost } from './match.mjs';
import { studyCtx, needText, mineText, STATUS, KEY_NAME } from './study-ui.mjs';
import { ctx as pathCtx, pathTarget, pathCardStage } from './path-ui.mjs';
import { nextStop, heroText, schedule, short, during } from './prep-ui.mjs';
import { splitProgramName, firstTermFee, applyRoundsOf } from './home-feed.mjs';
import { viewText, koCount, josa } from './view-text.mjs';
import { CHANNELS, allPosts, isNewPost } from './channel-data.mjs';
import { INTERVIEW_PROGRAMS, TRACKS } from './interview-shape.mjs';
import { FIRST72_IDS, createArrivalPlan } from './settle-90d.mjs';
import { PATH_SCENES } from './content.mjs';
import { translateKindOf } from './docs-data.mjs';

/** 화면 함수가 함께 받는 것. 대학 화면(study-ui)의 돈, 날짜, 급수 글과 서류 화면(path-ui)의 도우미 P에 새 겉의 글 함수 t를 더한다. */
export function viewCtx(view) {
  const S = studyCtx(view), P = pathCtx(view);
  return { ...S, P, asOf: P.asOf, t: viewText(S.en ? 'en' : 'ko') };
}

// ── 글 다듬기: 자료 원문은 그대로 두고 화면에 보일 때만 ──
/** 자료의 가운뎃점 나열은 화면에서 쉼표로 읽힌다. */
export const tidy = (s) => String(s ?? '').replace(/\s·\s/g, ', ');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** 문장 속 「2026-12-28」과 「12-31」을 그 말의 날짜 꼴로 바꾼다(날짜가 숫자 덩어리로 묻히지 않게). */
export function dateText(s, en) {
  // 날짜 안은 줄이 바뀌어도 갈라지지 않는 빈칸으로 잇는다(「12월」과 「28일」이 두 줄로 나뉘지 않게).
  const day = (m, d) => (en ? `${MON[m - 1]}\u00a0${d}` : `${m}월\u00a0${d}일`);
  const out = String(s ?? '')
    .replace(/(\d{4})-(\d{2})-(\d{2})~(\d{2})-(\d{2})/g, (_, y, m, d, m2, d2) => `${day(+m, +d)}~${day(+m2, +d2)}`)
    .replace(/(\d{4})-(\d{2})-(\d{2})/g, (_, y, m, d) => day(+m, +d))
    // 「09-18시」, 「09-18h」, 「09-18:00」처럼 시간이 붙은 숫자 범위는 날짜가 아니다.
    .replace(/(?<![\d-])(\d{2})-(\d{2})(?![\d-]|\s*(?:시|時|h\b|:\d))/g, (all, m, d) => (+m >= 1 && +m <= 12 && +d >= 1 && +d <= 31 ? day(+m, +d) : all));
  // 「12월 25일」처럼 받침이 있는 날짜 뒤의 「예요」는 「이에요」로 읽힌다.
  return en ? out : out.replace(/(\d일)예요/g, '$1이에요');
}
// 처음 보는 사람이 막히는 약어는 한국어 글에서 처음 나올 때 풀어 쓴다(12-14 맹검). 영어 글은 약어를 그대로 두는 편이 읽힌다.
const GLOSS = [[/\bIBT(?!\()/, 'IBT(컴퓨터 시험)'], [/\bPBT(?!\()/, 'PBT(종이 시험)'], [/(?<![(\-A-Za-z])GKS(?![)A-Za-z])/, '정부초청장학생(GKS)'], [/(?<![(A-Za-z])KVAC(?![)A-Za-z])/, '한국비자신청센터(KVAC)']];
const gloss = (s, en) => (en ? String(s ?? '') : GLOSS.reduce((x, [re, to]) => x.replace(re, to), String(s ?? '')));
/** 자료 글 한 덩이를 화면 글로: 쉼표, 날짜, 약어 풀이. */
export const readable = (o, T) => gloss(dateText(tidy(T.pick(o)), T.en), T.en);
/** 목록 줄에는 첫 문장만 둔다. 나머지는 자세히에 있다. 문장은 마침표, 물음표, 느낌표에서 끊는다(「주요」처럼 「요」로 끝나는 낱말에서 끊지 않게). */
export const firstSentence = (s) => String(s || '').split(/(?<=[.?!])\s+/)[0] || '';

// ── 사진: 무대(#stage)에 까는 큰 사진. 화면 읽기 프로그램에는 꾸밈이라 대체 글이 없다(무대가 aria-hidden) ──
const photo = (src, m, [w, h, mw, mh], credit = null) => Object.freeze({ src, m, w, h, mw, mh, credit: credit && Object.freeze(credit) });
const WIDE = [1536, 1024, 1080, 720], UNI = [1920, 1080, 1080, 608];
export const PHOTOS = Object.freeze({
  campus: photo('./assets/path-campus.webp', './assets/path-campus-m.webp', WIDE),
  docs: photo('./assets/path-docs.webp', './assets/path-docs-m.webp', WIDE),
  interview: photo('./assets/path-interview.webp', './assets/path-interview-m.webp', WIDE),
  airport: photo('./assets/path-airport.webp', './assets/path-airport-m.webp', WIDE),
  cafe: photo('./assets/path-cafe.webp', './assets/path-cafe-m.webp', WIDE),
  ask: photo('./assets/path-ask.webp', './assets/path-ask-m.webp', WIDE),
  jobs: photo('./assets/path-jobs.webp', './assets/path-jobs-m.webp', WIDE),
  visa: photo('./assets/path-visa.webp', './assets/path-visa-m.webp', WIDE),
  // 대학 사진은 위키미디어 공용의 실제 캠퍼스 사진(CC BY-SA)을 바탕으로 다시 그린 것이라 원본과 지은이를 함께 적는다.
  'uni-wku': photo('./assets/path-wku.webp', './assets/path-wku-m.webp', UNI,
    { file: 'WongkwangUniversity.jpg', by: 'Mic-skorea', license: 'CC BY-SA 3.0', url: 'https://commons.wikimedia.org/wiki/File:WongkwangUniversity.jpg' }),
  'uni-jbnu': photo('./assets/path-jbnu.webp', './assets/path-jbnu-m.webp', UNI,
    { file: 'Jeonbuk national university 20230408 008.jpg', by: 'Mobius6', license: 'CC BY-SA 4.0', url: 'https://commons.wikimedia.org/wiki/File:Jeonbuk_national_university_20230408_008.jpg' }),
  'uni-jj': photo('./assets/path-jj.webp', './assets/path-jj-m.webp', UNI,
    { file: '전주대학교 본관.jpg', by: '이강철', license: 'CC BY-SA 3.0', url: 'https://commons.wikimedia.org/wiki/File:%EC%A0%84%EC%A3%BC%EB%8C%80%ED%95%99%EA%B5%90_%EB%B3%B8%EA%B4%80.jpg' }),
});
/** 과정의 대학 사진 열쇠(과정 id의 앞 낱말). 사진이 없는 대학은 일반 캠퍼스 사진이다. 실제 대학 사진을 다른 대학 자리에 쓰지 않는다. */
export function uniPhoto(programId) {
  const key = `uni-${String(programId ?? '').split('-')[0]}`;
  return Object.hasOwn(PHOTOS, key) ? key : 'campus';
}
/** 연습 장면의 사진은 체험 쪽이 쓰는 실사 그대로다(content.mjs의 PATH_SCENES). */
export function scenePhoto(id) {
  const s = PATH_SCENES.find((x) => x.id === id);
  return s ? Object.freeze({ src: s.img, m: null, w: s.w, h: s.h, mw: null, mh: null, credit: null }) : null;
}

// ── 과정 ──
/** 다음 접수 차수. 접수 중이면 그 차수, 시작 전이면 다음 차수. 다 끝났거나 날짜를 모르면 null. */
export function nextRound(program, now = new Date()) {
  const w = applyWindow(program, now);
  if (w.state !== 'open' && w.state !== 'before') return null;
  const rounds = applyRoundsOf(program), index = (w.round || 1) - 1, [opens, closes] = rounds[index] || [null, null];
  return { index, n: index + 1, many: rounds.length > 1, opens, closes, state: w.state,
    toOpen: w.state === 'before' ? w.days : 0, toClose: daysUntil(closes, now) };
}
/**
 * 목록의 원서 마감 칸. cls는 ''(여유), 'soon'(2주 안), 'end'(이번 접수 끝)다.
 * close는 열 이름이 없는 목록에 쓰는 「12월 31일 마감」이다. 다음 차수가 없을 때 날짜가 하나도 없는 과정(program)은 끝난 것이 아니라 일정을 확인할 과정이다.
 */
export function dueCell(round, T, program = null) {
  const { t } = T;
  if (!round) return program && applyWindow(program, T.now).state === 'unknown' ? { cls: '', text: t('due.check'), date: '', close: '' } : { cls: 'end', text: t('due.end'), date: '', close: '' };
  const date = round.closes ? T.md(round.closes) : '', close = date ? t('due.close', { date }) : '';
  if (round.state === 'before') return { cls: '', text: t('due.from', { date: T.md(round.opens) }), date, close };
  if (round.toClose === null) return { cls: '', text: t('due.open'), date, close };
  if (round.toClose === 0) return { cls: 'soon', text: t('due.today'), date, close };
  return { cls: round.toClose <= 14 ? 'soon' : '', text: t('due.left', { n: round.toClose }), date, close };
}
const lackOf = (match) => match.items.find((i) => i.status === 'lack') || null;
/** 과정 한 줄. 조건은 모자랄 때만 적고, 급수를 아직 안 넣었으면 그 과정에 필요한 급수를 적는다. */
export function programRow(program, T) {
  const { t } = T, nm = splitProgramName(program), round = nextRound(program, T.now);
  const match = matchProgram(T.profile, program, T.rules), lack = lackOf(match), need = program.requires.topik, fee = firstTermFee(program);
  const note = lack ? t('row.lack', { what: t(`lack.${lack.key}`) })
    : !Number.isInteger(T.profile.topik) ? (need ? t('row.need', { n: need }) : t('row.needNo')) : '';
  return {
    id: program.id, level: program.level, example: !!program.example,
    uni: T.pick(nm.uni), name: T.pick(nm.name), city: T.pick(program.place), term: program.term ? T.pick(program.term) : '',
    korean: need, fee, feeText: fee === null ? '' : T.won(fee),
    round, due: dueCell(round, T, program), unknown: !round && applyWindow(program, T.now).state === 'unknown', match, lack: lack ? lack.key : null, note,
    mine: T.profile.target === program.id, picked: (T.profile.compare || []).includes(program.id), photo: uniPhoto(program.id),
  };
}
/** 과정 줄 전부. 접수가 남은 과정부터 닫는 날이 가까운 차례이고, 이번 접수가 끝난 과정은 맨 아래다. */
export function programRows(T) {
  const key = (r) => (!r.round ? 2e9 : r.round.closes ? (daysUntil(r.round.closes, T.now) ?? 1e9) : 1e9);
  return T.programs.map((p) => programRow(p, T)).sort((a, b) => key(a) - key(b));
}
/** 대학 목록 위 한 문장: 내 한국어 급수로 급수 조건이 맞는 과정 수다(학력, 성적, 돈은 세지 않는다. 그건 줄마다 따로 본다). */
export function levelSay(T) {
  const { t } = T, list = T.programs, total = list.length, topik = T.profile.topik;
  if (!total) return '';
  if (!Number.isInteger(topik)) return t('say.unset');
  const fit = list.filter((p) => p.requires.topik <= topik).length;
  const v = { n: topik, all: koCount(total), k: koCount(fit), fit, total };
  if (topik === 0) return fit === total ? t('say.noAll', v) : fit ? t('say.noSome', v) : t('say.noNone', v);
  return fit === total ? t('say.all', v) : fit ? t('say.some', v) : t('say.none', v);
}
/** 사진 글의 맞춤 한 문장. 모자란 것이 있으면 그것부터 말한다. */
export function fitSay(match, program, T) {
  const { t } = T, lack = lackOf(match);
  if (lack) return t('fit.miss', { what: t(`lack.${lack.key}`) });
  if (match.items.every((i) => i.status === 'ok')) return t('fit.full');
  const st = (k) => match.items.find((i) => i.key === k)?.status;
  if (st('topik') === 'ok' && st('education') === 'ok') return program.requires.topik ? t('fit.ok') : t('fit.noLevel');
  return t('fit.unknown');
}

/** 펼친 과정의 자세히: 내 조건, 한 해 비용(합계는 programCost의 첫해 합계 하나), 접수 차수, 장학금, 인증, 출처. */
export function programDetail(program, T) {
  const { t } = T, match = matchProgram(T.profile, program, T.rules), cost = programCost(T.profile, program);
  // 성적 기준이 없는 과정은 성적 줄을 두지 않는다(넣지 않아도 맞으니 읽을 것이 없다).
  const fit = match.items.filter((i) => i.key !== 'grade' || i.need > 0).map((i) => ({
    key: i.key, name: T.pair(KEY_NAME[i.key]), need: needText(i, T), mine: mineText(i, T), status: i.status, state: T.pair(STATUS[i.status]),
    mnt: i.key === 'finance' && i.need !== null ? T.mnt(i.need) : '',
  }));
  // 비용 줄을 모두 더하면 첫해 합계와 같다(시험이 본다). 장학금은 빼는 줄로 둔다. 한 번 내는 돈(전형료 들)의 이름은 자료의 것 그대로다.
  const lines = [{ key: 'tuition', label: t(program.level === 'language' ? 'cost.tuitionLang' : 'cost.tuition'), won: cost.tuition }];
  lines.push({ key: 'dorm', label: t('cost.dorm'), sub: cost.dorm !== null && program.dormLabel ? tidy(T.pick(program.dormLabel)) : '', won: cost.dorm });
  lines.push({ key: 'living', label: t('cost.living'), sub: '', won: cost.living });
  for (const o of cost.oneTimeCosts) lines.push({ key: `once-${o.kind}`, label: tidy(T.pick(o.label)), sub: '', won: annualizeWon(o.won, o.period) });
  if (cost.scholarship) lines.push({ key: 'scholarship', label: t('cost.scholar'), sub: '', won: -cost.scholarship });
  const names = cost.missing.map((k) => t(`cost.${k}Name`));
  const missing = !names.length ? '' : t('cost.missing', { what: names.length === 2 ? t('cost.and', { a: names[0], b: names[1] }) : names[0] });
  const rounds = applyRoundsOf(program).map(([a, b], i, all) => ({
    name: all.length > 1 ? t('more.round', { n: i + 1 }) : t('more.roundOne'),
    range: a && b ? short([a, b], T.P) : T.md(a || b),
    state: b && daysUntil(b, T.now) === null ? 'past' : a && daysUntil(a, T.now) > 0 ? 'before' : 'open',
  }));
  const steps = program.scholarship || [], level = Number.isInteger(T.profile.topik) ? T.profile.topik : 0;
  // 급수를 안 넣었으면 0급으로 본다(모든 신입생 장학금은 급수 없이 받는다). 비용 합계(programCost)와 같은 기준이다.
  const mineAt = steps.reduce((k, s, i) => (s.topik <= level ? i : k), -1);
  const scholar = steps.map((s, i) => ({ level: s.topik ? t('sch.level', { n: s.topik }) : t('sch.all'),
    text: t(program.scholarshipTerms === 1 ? 'sch.offFirst' : 'sch.off', { won: T.won(scholarshipAmount(program, s)), n: program.scholarshipTerms }), mine: i === mineAt }));
  const accLine = accreditationLine(program);
  const acc = accLine ? { short: T.pick(accreditationShort(program)), line: T.pick(accLine), stale: accreditationStale(program.accreditation, T.now),
    source: { title: T.pick(program.accreditation.source.title), url: program.accreditation.source.url }, checked: T.md(program.accreditation.checkedAt) } : null;
  return {
    id: program.id, match, fit, say: fitSay(match, program, T),
    cost: { lines, total: cost.knownFirstYearWon, totalText: T.won(cost.knownFirstYearWon), mnt: T.mnt(cost.knownFirstYearWon), missing, next: cost.nextLevel },
    rounds, scholar, acc,
    applyNote: readable(program.applyNote, T), requiresNote: readable(program.requiresNote, T),
    costsNote: readable(program.costsNote, T), scholarshipNote: readable(program.scholarshipNote, T),
    source: program.source ? { title: T.pick(program.source.title), url: program.source.url, checked: T.md(program.checkedAt) } : null,
  };
}

/**
 * 비교표의 열과 결론. basis는 무엇으로 견줬는지다.
 * first: 빠진 비용이 없어 첫해 합계로 견준다.
 * known: 모든 과정에서 생활비만 빠져 「생활비를 빼면」이라고 밝히고 첫해 합계로 견준다(생활비는 학교가 받는 돈이 아니라 사람마다 다르다. 장학금은 합계에 들어 있다).
 * fee: 기숙사비처럼 학교마다 다른 비용이 빠졌거나 빠진 것이 서로 달라 한 학기 등록금으로 견준다(빠진 금액에 따라 순위가 바뀔 수 있어서).
 */
export function compareData(T) {
  const list = (T.profile.compare || []).map((id) => T.programs.find((p) => p.id === id)).filter(Boolean);
  const cols = list.map((p) => {
    const c = programCost(T.profile, p), nm = splitProgramName(p), r = nextRound(p, T.now), m = matchProgram(T.profile, p, T.rules);
    return { id: p.id, uni: T.pick(nm.uni), name: T.pick(nm.name), first: c.knownFirstYearWon, missing: c.missing.join(','), fee: firstTermFee(p),
      scholarship: c.scholarship, korean: p.requires.topik, fit: fitSay(m, p, T), due: dueCell(r, T, p), source: p.source?.url || '' };
  });
  const same = cols.length > 0 && cols.every((c) => c.missing === cols[0].missing);
  const basis = same && cols[0].missing === '' ? 'first' : same && cols[0].missing === 'living' ? 'known' : 'fee';
  const val = (c) => (basis === 'fee' ? c.fee : c.first);
  const ranked = cols.filter((c) => Number.isFinite(val(c))).sort((a, b) => val(a) - val(b));
  let say = '';
  if (ranked.length >= 2) {
    const [low, next] = ranked, gap = val(next) - val(low);
    const twin = cols.filter((c) => c.uni === next.uni).length > 1, p = twin ? `${next.uni} ${next.name}` : next.uni;
    say = gap ? T.t({ first: 'cmp.say', known: 'cmp.sayKnown', fee: 'cmp.sayFee' }[basis], { p, won: T.won(gap) }) : T.t('cmp.same', { p });
  }
  return { cols, basis, low: ranked[0]?.id ?? null, say };
}

// ── 서류 ──
export const DOC_STAGES = Object.freeze(['apply', 'admitted', 'visa']);
/** 서류 한 줄. 이름 옆 짧은 꼴(원본, 사본)은 일곱 글자 안쪽일 때만 오른쪽 작은 글로 둔다. */
export function docItem(d, T, program) {
  const brief = d.brief && (d.brief.ko ? d.brief : d.brief[program.region]);
  const text = (o) => (o ? readable(o, T) : '');
  return {
    id: d.id, stage: d.stage, name: tidy(T.pick(d.name)), nameKo: d.name.ko,
    tag: d.paper && d.paper.ko.length <= 7 ? T.pick(d.paper) : '', paper: text(d.paper),
    line: text(d.from) || text(brief) || text(d.note), from: text(d.from), when: text(d.when),
    due: (d.due || []).map((x) => T.pick(x)).join(', '), note: text(d.note), ask: text(d.unclear), only: d.only ? text(d.only.cond) : '',
    done: !!d.selfMarkedAt, recheck: !!d.needsRecheck, translate: !!translateKindOf(d.id), check: d.stage !== 'visa',
  };
}
/** 고른 과정의 서류 세 묶음(원서와 함께, 합격 뒤, 비자). 꼭 내는 것과 해당하는 사람만 내는 것을 나눈다. 비자 묶음은 계획이 비자 안내를 붙였을 때만. */
export function docGroups(target, T) {
  if (!target) return [];
  const { set, program } = target;
  return DOC_STAGES.map((key) => {
    const visa = key === 'visa', guide = visa ? set.visa : set.program;
    if (visa && !guide) return null;
    const items = set.mine.filter((d) => d.stage === key).map((d) => docItem(d, T, program));
    const only = set.notMine.filter((d) => d.stage === key).map((d) => docItem(d, T, program));
    if (!items.length && !only.length) return null;
    return { key, label: T.t(`d.${key}`), when: T.t(`d.${key}When`), items, only, n: items.filter((d) => d.done).length, total: items.length,
      source: { title: T.pick(guide.source?.title), url: guide.source?.url, checked: guide.checkedAt ? T.md(guide.checkedAt) : '' },
      ask: readable(guide.ask, T), how: readable(guide.howShort, T) };
  }).filter(Boolean);
}

// ── 내 길: 다섯 걸음 ──
export const STEPS = Object.freeze([
  Object.freeze({ n: 1, key: 'step.1', short: 'step.1s', page: 'univ', photo: 'campus', go: 'go.univ' }),
  Object.freeze({ n: 2, key: 'step.2', short: 'step.2s', page: 'path', photo: 'docs', go: 'go.path' }),
  Object.freeze({ n: 3, key: 'step.3', short: 'step.3s', page: 'practice', photo: 'interview', go: 'go.practice' }),
  Object.freeze({ n: 4, key: 'step.4', short: 'step.4s', page: 'arrival', photo: 'airport', go: 'go.arrival' }),
  Object.freeze({ n: 5, key: 'step.5', short: 'step.5s', page: 'explore', photo: 'cafe', go: 'go.explore' }),
]);
/** 면접이 있는 과정인가. 면접 연습이 있는 과정이거나 요강에 면접 날이 있으면 면접이다. 없으면 셋째 걸음은 합격 발표다. */
export const hasInterview = (target) => !!(INTERVIEW_PROGRAMS[target.program.id] || schedule(target).interview);
/**
 * 지금 걸음. 유학 준비에서 과정이 없으면 1, 과정을 골랐으면 2(접수가 끝났어도 2에 머물며 끝났다고 말한다), 「원서를 냈어요」면 3.
 * 유학 중은 4, 취업 준비는 5, 정하지 않았으면 없음. 「했다」는 표시는 실제로 고른 과정(1)과 원서 낸 표시(2)에만 단다.
 */
export function road(view, T = viewCtx(view)) {
  const goal = ['study', 'student', 'job'].includes(view.goal) ? view.goal : null;
  const target = goal === 'study' ? pathTarget(view, T.P, true) : null;
  const stop = target ? nextStop(target, T.P) : null;
  // 「원서를 냈어요」는 서류 화면에서 고른 차수를 보고 정한다(옛 오늘 화면의 도장과 같은 잣대, pathCardStage).
  const applied = !!(stop && target.plan.status === 'available' && pathCardStage(view) === 'applied');
  const now = goal === 'study' ? (!target ? 1 : applied ? 3 : 2) : goal === 'student' ? 4 : goal === 'job' ? 5 : null;
  const interview = target ? hasInterview(target) : true;
  const steps = STEPS.map((s) => {
    const result = s.n === 3 && !interview;
    const done = goal === 'study' && ((s.n === 1 && !!target) || (s.n === 2 && applied));
    // 면접이 없는 과정의 셋째 걸음은 합격 발표라 면접 연습 대신 준비 일정으로 보낸다.
    return { ...s, key: result ? 'step.3r' : s.key, short: result ? 'step.3rs' : s.short, ...(result ? { page: 'prepare', go: 'go.prepare', photo: 'docs' } : {}), state: s.n === now ? 'now' : done ? 'done' : '' };
  });
  return { goal, now, steps, target, stop, applied };
}
const progName = (target, T) => { const nm = splitProgramName(target.program); return `${T.pick(nm.uni)} ${T.pick(nm.name)}`; };
/** 걸음마다 사진 글의 한 문장. */
export function stepText(n, r, T) {
  const { t } = T, tg = r.target;
  if (n === 1) return tg ? t('s1.have', { p: progName(tg, T), term: T.pick(tg.program.term) }) : t('s1.none');
  if (n === 2) {
    if (!tg) return t('s2.none');
    const { start, end } = tg.plan.round || {};
    if (start && daysUntil(start, T.now) > 0 && end) return t('s2.before', { range: during([start, end], T.P) });
    if (end && daysUntil(end, T.now) !== null) return t('s2.open', { date: T.md(end) });
    return t('s2.none');
  }
  if (n === 3) {
    if (!tg) return t('s3.none');
    // 면접과 발표가 여러 날이면 「1월 25~27일」처럼 기간으로 적는다(첫날만 적으면 하루로 읽힌다).
    const s = schedule(tg), parts = [], when = (span) => (span[0] === span[1] ? T.md(span[0]) : short(span, T.P));
    if (s.interview) parts.push(t('s3.interview', { date: when(s.interview) }));
    if (s.result && s.pay) parts.push(t('s3.result', { date: when(s.result), pay: T.md(s.pay[1]) }));
    else if (s.result) parts.push(t('s3.resultOnly', { date: when(s.result) }));
    return parts.join(' ') || t(hasInterview(tg) ? 's3.none' : 's3.noneR');
  }
  if (n === 4) return t('s4.text', { n: FIRST72_IDS.length });
  return t(r.goal === 'student' ? 's5.student' : 's5.job');
}
/**
 * 유학 준비 2, 3걸음의 판: 큰 숫자(준비 탭과 같은 nextStop과 heroText), 원서와 함께 낼 서류, 원서를 낸 뒤의 날, 출처.
 * 큰 숫자는 그날까지 남은 날이고, 오늘이면 숫자 없이 「오늘」이다. 접수가 끝났으면 closed와 끝난 날만 준다.
 */
export function studyToday(r, T) {
  const tg = r.target;
  if (!tg) return null;
  const { t } = T, stop = r.stop, nm = splitProgramName(tg.program), s = schedule(tg);
  const closed = stop.kind === 'closed' || stop.kind === 'over';
  const [title, text] = closed ? [t('road.closed'), t('closed.sub', { date: T.md(tg.plan.round?.end || applyRoundsOf(tg.program).at(-1)?.[1]) })] : heroText(stop, tg, T.P);
  const docs = tg.set.mine.filter((d) => d.stage === 'apply').map((d) => docItem(d, T, tg.program));
  const after = [['interview', s.interview], ['result', s.result], ['pay', s.pay]].filter(([, span]) => span)
    .map(([key, span]) => ({ key, label: t(`after.${key}`), date: short(span, T.P), past: daysUntil(span[1], T.now) === null }));
  const src = tg.set.program.source || tg.program.source;
  return {
    id: tg.program.id, uni: T.pick(nm.uni), name: T.pick(nm.name), term: T.pick(tg.program.term), photo: uniPhoto(tg.program.id),
    hero: { title, text: closed ? '' : text, days: !closed && (stop.phase === 'before' || stop.phase === 'during') ? stop.days : null, today: !closed && stop.phase === 'today', kind: stop.kind },
    closed, applied: r.applied, docs, left: docs.filter((d) => !d.done).length, got: docs.filter((d) => d.done).length, after,
    afterSrc: t('after.src', { uni: T.pick(nm.uni) }), round: tg.plan.round?.start || null,
    ics: tg.plan.round?.start ? `univ-${tg.program.id}-${tg.plan.round.start}` : null,
    source: { title: T.pick(src.title), url: src.url, checked: T.md(tg.set.program.checkedAt || tg.program.checkedAt) },
  };
}
/** 1걸음(과정 없음)의 급수 칸 여덟: 모름, 없음, 1~6급. 값은 profile.topik에 그대로 들어간다(모름은 null). */
export function levelChoices(T) {
  const now = Number.isInteger(T.profile.topik) ? T.profile.topik : null;
  return [null, 0, 1, 2, 3, 4, 5, 6].map((v) => ({ v, label: v === null ? T.t('level.unknown') : v === 0 ? T.t('level.none') : T.t('level.n', { n: v }), on: v === now }));
}
/** 1걸음의 과정 줄: 접수 중이거나 곧 열리는 과정 가운데 급수가 맞는 것. 급수를 모르면 모두 보인다. */
export function startRows(T) {
  const topik = Number.isInteger(T.profile.topik) ? T.profile.topik : null;
  return programRows(T).filter((r) => r.round && (topik === null || r.korean <= topik));
}
/** 4걸음: 도착 날짜가 있으면 할 일 가운데 기한이 가장 가까운 것, 없으면 날짜를 묻는다. 계산은 정착 화면과 같은 createArrivalPlan이다. */
export function stayToday(arrival, T) {
  const plan = createArrivalPlan({ arrivalDate: arrival?.arrivalDate || null, completedIds: arrival?.done || [], today: T.asOf });
  if (!plan.arrivalDate) return { ask: true, plan, next: null, left: plan.totalCount, total: plan.totalCount };
  const next = plan.items.filter((i) => !i.done && i.dueDate).sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0] || null;
  return { ask: false, plan, left: plan.totalCount - plan.doneCount, total: plan.totalCount,
    next: next && { id: next.id, title: T.pick(next.title), date: T.md(next.dueDate), days: next.daysLeft, overdue: next.status === 'overdue' } };
}

// ── 일자리: 공고 이름 풀이 ──
// 공고 이름 앞 대괄호(계열사와 그 약자)는 처음 보는 사람이 모르니 회사 줄로 풀어 쓴다(12-14 맹검: 「[쿠팡CFS]」, 「[CPLB]」를 모른다).
const CO = {
  CFS: ['쿠팡풀필먼트서비스', 'Coupang Fulfillment Services'], 쿠팡CFS: ['쿠팡풀필먼트서비스', 'Coupang Fulfillment Services'],
  'Coupang Fulfillment Service': ['쿠팡풀필먼트서비스', 'Coupang Fulfillment Services'], CLS: ['쿠팡로지스틱스서비스', 'Coupang Logistics Services'],
  CES: ['쿠팡이츠서비스', 'Coupang Eats Service'], 'Coupang Eats': ['쿠팡이츠', 'Coupang Eats'], CPLB: ['씨피엘비(쿠팡 자체 브랜드)', 'CPLB (Coupang private brands)'],
  Coupang: ['쿠팡', 'Coupang'], 'Coupang Pay': ['쿠팡페이', 'Coupang Pay'], 'Coupang Pay Tech': ['쿠팡페이', 'Coupang Pay'], Ddnayo: ['떠나요', 'Ddnayo'],
};
const COMPANY = { Coupang: ['쿠팡', 'Coupang'], Moloco: ['몰로코', 'Moloco'], coupang: ['쿠팡', 'Coupang'], moloco: ['몰로코', 'Moloco'] };
/** 공고 피드의 회사 칸을 화면 이름으로(모르는 회사는 원문 그대로). 공고 줄과 회사 목록이 같은 이름을 쓴다. */
export const companyName = (c, T) => (Object.hasOwn(COMPANY, String(c)) ? T.pair(COMPANY[c]) : String(c || ''));
/** 직무명 끝 괄호가 번역된 직무명이 아니라 고용 조건(계약직, 인턴 들)이면 괄호를 그대로 둔다. */
const QUAL = /계약직|정규직|인턴|파견|신입|경력|단기|전환형|채용연계|아르바이트|시간제|주말|야간|주간|개월|무기|서울|부산|인천|대구|대전|광주|울산|세종|경기|판교|강남|성수|송파|재택|원격|본사|지사/;
/** 공고 이름을 회사 줄과 직무 이름으로. 앞 대괄호 가운데 회사 사전에 있는 첫 것만 회사로 읽고, 나머지(대규모채용)는 회사 줄 끝에 붙인다.
 *  회사로 읽히는 대괄호가 없으면 피드의 회사 칸을 쓴다. 영문 직무명 끝 괄호에 한국어 직무명이 있으면 한국어 화면은 그 한국어를,
 *  영어 화면은 영문을 낸다. 「(계약직)」 같은 고용 조건 괄호는 그대로 둔다. 원래 이름은 자세히에서 그대로 보인다. */
export function jobName(job, T) {
  const s = job.snapshot || job;
  let title = String(s.title || '').trim(), co = '';
  const tags = [];
  for (let m; (m = title.match(/^\[([^\]]+)\]\s*/));) {
    const k = m[1].trim();
    title = title.slice(m[0].length);
    const hit = Object.hasOwn(CO, k) ? CO[k] : null;
    if (hit && !co) co = T.pair(hit);
    else tags.push(hit ? T.pair(hit) : k);
  }
  const base = co || companyName(s.company, T);
  const both = title.match(/^(.*?)\s*\(([^()]*[가-힣][^()]*)\)\s*$/);
  const pickTitle = both && both[1] && !/[가-힣]/.test(both[1]) && !QUAL.test(both[2]) ? (T.en ? both[1].trim() : both[2].trim()) : title;
  return { co: [...new Set([base, ...tags].filter(Boolean))].join(', '), title: pickTitle || String(s.title || '') };
}
/** 근무지 「Seoul, South Korea; Korea」를 겹치지 않는 곳 이름들로. 한국 안의 곳을 먼저 둔다. */
export function jobPlaces(location, T) {
  const raw = String(location || '').split(';').map((x) => x.trim()).filter(Boolean);
  // 한국 안의 도시가 적혀 있으면 나라만 적힌 「Korea」는 같은 곳이라 따로 세지 않는다(「서울 외 1곳」이 되지 않게).
  const city = raw.some((x) => /^Seoul\b/i.test(x) || /,\s*(South )?Korea$/i.test(x));
  const list = raw.filter((x) => !(city && /^(South )?Korea$/i.test(x))).map((x) => (/^Seoul(, (South )?Korea)?$/i.test(x) ? T.L('서울', 'Seoul') : /^(South )?Korea$/i.test(x) ? T.L('한국', 'Korea') : x));
  const home = new RegExp(`^(${T.L('서울|한국', 'Seoul|Korea')})$`);
  return list.filter((x, i, a) => x && a.indexOf(x) === i).sort((a, b) => (home.test(b) ? 1 : 0) - (home.test(a) ? 1 : 0));
}
const kstDay = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? null : new Date(+d + 9 * 3600000).toISOString().slice(0, 10); };
/** 5걸음과 일자리 화면의 공고 줄(새로 고친 것부터). 공고 피드의 snapshot을 그대로 받는다. */
export function jobRows(feed, T, n = 3) {
  if (!feed || feed.status !== 'ready') return { status: feed?.status || 'idle', rows: [], total: 0 };
  const at = (j) => feed.updatedAtByJob?.[j.id] || j.snapshot?.observedAt || '';
  const rows = [...feed.jobs].sort((a, b) => at(b).localeCompare(at(a))).slice(0, n).map((j) => {
    const nm = jobName(j, T), pl = jobPlaces(j.snapshot.location, T), up = feed.updatedAtByJob?.[j.id] ? kstDay(feed.updatedAtByJob[j.id]) : null;
    return { id: j.id, co: nm.co, title: nm.title, original: j.snapshot.title, url: j.snapshot.url,
      place: pl.length > 1 ? T.t('j.placeMore', { place: pl[0], n: pl.length - 1 }) : pl[0] || '', placeAll: pl.join(', '), updated: up ? T.md(up) : '' };
  });
  return { status: 'ready', rows, total: feed.jobs.length };
}

// ── 연습: 입학 면접과 일터 일곱 ──
export const PRACTICE_IDS = Object.freeze(['interview', 'hotel', 'trade', 'medical', 'kbeauty', 'cafe', 'startup', 'airport']);
const goKey = (id) => `p.go${id[0].toUpperCase()}${id.slice(1)}`;
/** 연습 장면 여덟. 사진, 주소, 꼬리표는 체험 쪽 자료(PATH_SCENES) 그대로이고 입학 면접에는 질문 셋을 붙인다.
 *  설명은 앱 말투(~해요)로 쓴 글(p.<장면>Desc)이다. 체험 쪽 자료의 설명은 홈 말투(~합니다)라 쓰지 않는다. */
export function practiceScenes(T) {
  return PRACTICE_IDS.map((id) => {
    const s = PATH_SCENES.find((x) => x.id === id);
    return { id, name: T.t(`p.${id}`), go: T.t(goKey(id)), place: T.pick(s.place), desc: T.t(`p.${id}Desc`), tags: s.tags.map((x) => T.pick(x)),
      img: s.img, w: s.w, h: s.h, url: s.url, langParam: s.langParam, stampId: s.stampId,
      questions: id === 'interview' ? TRACKS.map((x) => ({ id: x.id, name: T.t(`iv.${x.id}`), q: T.t(`iv.${x.id}Q`) })) : null };
  });
}

// ── 소식 ──
/** 새로 올린 글부터 n개. 끈 채널은 빼고, 대학 일정 글(univ)도 함께 센다. */
export function newsRows(T, n = 3, channelsOff = []) {
  const posts = allPosts(T.programs).filter((p) => !channelsOff.includes(p.channel))
    .sort((a, b) => (a.postedAt < b.postedAt ? 1 : a.postedAt > b.postedAt ? -1 : 0)).slice(0, n);
  return posts.map((p) => ({ id: p.id, channel: p.channel, title: readable(p.title, T), channelName: T.pick(CHANNELS.find((c) => c.id === p.channel)?.name) || '',
    checked: T.md(p.checkedAt), fresh: isNewPost(p, T.now) }));
}

/** 목록에서 「A와 B」를 말하는 한국어 조사까지 붙인 이어 쓰기(영어는 and). 회사 이름 둘을 잇는 데 쓴다. */
export const andWords = (words, T) => (words.length < 2 ? words.join('') : T.en ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : `${words.slice(0, -1).map((w, i, a) => (i === a.length - 1 ? josa(w, '과') : w)).join(', ')} ${words.at(-1)}`);
