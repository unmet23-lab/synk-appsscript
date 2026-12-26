import test from 'node:test';
import assert from 'node:assert/strict';
import { CHANNELS, POSTS, COLLECTING, allPosts, univPosts, validateChannelData, dateStatus, upcomingDates, featuredPost, latestPosts, isStalePost, isNewPost, findDate, endDay, monthDay } from './channel-data.mjs';
import { renderChannels, renderPost, renderUpcoming, renderNews, forYouLines, icsText, leftText } from './channel-ui.mjs';
import { PROGRAMS, RULES, programsFor, programById } from './study-data.mjs';
import { createProfile, normalizeProfile, setField, addDate, removeDate, confirmDate, keepDates, toggleChannel, hasDate, isEmptyProfile, createProfileStore, MAX_DATES, STUDY_KEY, GUEST_OWNER } from './study-profile.mjs';

const REAL = programsFor(PROGRAMS, true);
const IDS = PROGRAMS.map((p) => p.id);
const ALL = allPosts(REAL);
const NOW = new Date('2026-11-21T12:00:00+09:00');
const textOf = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const view = (profile, extra = {}) => ({ lang: 'ko', profile, posts: ALL, programs: REAL, rules: RULES, now: NOW, ...extra });
const saved = (id) => { const h = findDate(ALL, id); return { id, start: h.date.start, end: endDay(h.date) }; };
const memory = () => ({ data: {}, getItem(k) { return Object.hasOwn(this.data, k) ? this.data[k] : null; }, setItem(k, v) { this.data[k] = String(v); }, removeItem(k) { delete this.data[k]; } });

test('채널 자료: 모든 글에 출처 · 확인한 날 · 상태 · 요점 셋이 있고 날 id는 하나뿐이다', () => {
  assert.equal(validateChannelData(CHANNELS, ALL, IDS), true);
  assert.ok(POSTS.length >= 1, '손으로 쓴 글이 있어야 채널 탭이 열린다');
  for (const p of ALL) {
    assert.ok(/^https:\/\//.test(p.source.url), p.id);
    assert.ok(p.points.every((x) => x.ko.length <= 300 && x.en.length <= 300), p.id);
    for (const d of p.dates) if (d.url) assert.ok(/^https:\/\//.test(d.url), d.id);
    if (p.action) assert.ok(/^https:\/\//.test(p.action.url), p.id);
  }
  const dateIds = ALL.flatMap((p) => p.dates.map((d) => d.id));
  assert.equal(new Set(dateIds).size, dateIds.length);
  assert.ok(ALL.filter((p) => p.forYou === 'topikExam').every((p) => p.dates.some((d) => d.kind === 'result')), '시험 글에는 성적 발표 날이 있다');
  assert.equal(COLLECTING.length, 4);
});

test('채널 자료 검사는 빠진 출처, 셋이 아닌 요점, 겹친 id, 모르는 규칙, 근거 없는 규칙을 막는다', () => {
  const p = POSTS[0];
  const bad = (x) => assert.throws(() => validateChannelData(CHANNELS, [x], IDS), /Invalid channel data/);
  bad({ ...p, source: { ...p.source, url: 'http://example.com/' } });
  bad({ ...p, points: p.points.slice(0, 2) });
  bad({ ...p, status: 'rumor' });
  bad({ ...p, forYou: 'guess' });
  bad({ ...p, dates: p.dates.filter((d) => d.kind !== 'result') });
  bad({ ...p, dates: [{ ...p.dates[0], url: 'javascript:alert(1)' }] });
  bad({ ...p, dates: [{ id: 'x-apply', kind: 'apply', start: '2026-12-10', end: '2026-12-01', label: p.title }] });
  assert.throws(() => validateChannelData(CHANNELS, [p, p], IDS), /Invalid channel data/);
  const gks = POSTS.find((x) => x.forYou === 'gksGrade');
  bad({ ...gks, criteria: undefined });
  const u = univPosts(REAL)[0];
  assert.throws(() => validateChannelData(CHANNELS, [u], []), /Invalid channel data/, '없는 과정을 가리키는 대학 소식');
});

test('대학 소식: 실제 과정마다 한 편, 날은 접수 차수와 같고 id는 차수의 시작 날이라 차수를 끼워도 그대로다', () => {
  const posts = univPosts(REAL);
  assert.equal(posts.length, REAL.filter((p) => p.applyRounds && p.applyRounds.length).length);
  for (const post of posts) {
    const prog = programById(REAL, post.programId);
    assert.deepEqual(post.dates.filter((d) => d.kind === 'apply').map((d) => [d.start, d.end]), prog.applyRounds.map((r) => [r[0], r[1]]));
    assert.equal(post.action, null, '요강 주소를 접수처 단추로 걸지 않는다');
    assert.match(post.points[2].ko, /협약한 대학은 아니에요/);
  }
  assert.equal(univPosts(PROGRAMS.filter((p) => p.example)).length, 0, '예시 과정은 글을 만들지 않는다');
  assert.deepEqual(univPosts([, REAL[0], , REAL[1]]), univPosts(REAL.slice(0, 2)), '비어 있는 칸을 건너뛰고 과정 순서를 보존한다');
  const jj = programById(REAL, 'jj-ug');
  const before = univPosts([jj])[0].dates.map((d) => d.id);
  const added = univPosts([{ ...jj, applyRounds: [['2026-09-01', '2026-09-05'], ...jj.applyRounds] }])[0].dates.map((d) => d.id);
  const dropped = univPosts([{ ...jj, applyRounds: jj.applyRounds.slice(1) }])[0].dates.map((d) => d.id);
  assert.deepEqual(added.slice(1), before);
  assert.deepEqual(dropped, before.slice(1));
  assert.match(univPosts([jj])[0].points[0].ko, /3차 2027년 1월 4일 – 2027년 1월 13일/, '해가 바뀌는 차수에는 해를 붙인다');
  // 3단계: 서류 기한도 날로 들어가고 id는 그 차수의 시작 날에 매달린다(기한 날짜가 바뀌어도 그대로).
  const jjDates = univPosts([jj])[0].dates;
  assert.deepEqual(jjDates.filter((d) => d.docsDue).map((d) => d.id), ['univ-jj-ug-2026-12-01-docs', 'univ-jj-ug-2027-01-04-docs']);
  assert.ok(jjDates.every((d, i) => i === 0 || jjDates[i - 1].start <= d.start), '날짜순');
  assert.match(jjDates.find((d) => d.docsDue).label.ko, /2차 원서를 낸 사람만, 대학 도착 기준/);
  // 원서가 끝난 차수의 서류 기한은 채널 맨 위 글을 고르지 않는다(12-13: 전주대 서류 도착 12-18보다 전북대 어학당 2차 마감 12-25).
  assert.equal(featuredPost(ALL.filter((p) => p.channel === 'univ'), new Date('2026-12-13T12:00:00+09:00')).id, 'univ-jbnu-lang');
});

test('날 상태: 접수 기간은 시작 전 · 접수 중 · 지남, 하루짜리는 남은 날, 한국 날짜로 센다', () => {
  const apply = { kind: 'apply', start: '2026-12-01', end: '2026-12-11' };
  assert.deepEqual(dateStatus(apply, NOW), { state: 'before', days: 10 });
  assert.deepEqual(dateStatus(apply, new Date('2026-12-05T12:00:00+09:00')), { state: 'open', days: 6 });
  assert.deepEqual(dateStatus(apply, new Date('2026-12-11T23:00:00+09:00')), { state: 'open', days: 0 });
  assert.deepEqual(dateStatus(apply, new Date('2026-12-12T00:10:00+09:00')), { state: 'past', days: null });
  const exam = { kind: 'exam', start: '2026-11-28' };
  assert.deepEqual(dateStatus(exam, new Date('2026-11-27T23:30:00+08:00')), { state: 'soon', days: 0 }, '몽골 밤 11시 반은 한국으로 이미 그날이다');
  assert.equal(dateStatus({ ...exam, cancelled: true }, NOW).state, 'cancelled');
});

test('넣은 날 저장: 넣기 · 빼기 · 확인 · 정리, 서른 개 한도, 옛 저장값과 틀린 값', () => {
  let p = createProfile();
  assert.deepEqual([p.dates, p.channelsOff], [[], []]);
  let r = addDate(p, saved('topik-pbt109-result'));
  assert.equal(r.added, true); p = r.profile;
  assert.equal(addDate(p, saved('topik-pbt109-result')).added, false, '같은 날은 한 번만');
  assert.equal(hasDate(p, 'topik-pbt109-result'), true);
  assert.equal(isEmptyProfile(p), true, '넣은 날은 조건이 아니다(오늘 입구는 그대로)');
  p = confirmDate(p, { id: 'topik-pbt109-result', start: '2026-12-23', end: '2026-12-23' });
  assert.equal(p.dates[0].start, '2026-12-23');
  p = removeDate(p, 'topik-pbt109-result');
  assert.deepEqual(p.dates, []);
  let full = createProfile();
  for (let i = 0; i < MAX_DATES; i++) full = addDate(full, { id: `d-${i}`, start: '2026-12-01', end: '2026-12-01' }).profile;
  const over = addDate(full, { id: 'd-over', start: '2026-12-01', end: '2026-12-01' });
  assert.deepEqual([over.added, over.full], [false, true]);
  assert.equal(keepDates(full, ['d-1', 'd-2']).dates.length, 2);
  assert.throws(() => addDate(createProfile(), { id: 'x', start: '2026-13-40', end: '2026-12-01' }), RangeError);
  assert.deepEqual(normalizeProfile({ v: 1, topik: 3 }).dates, [], '이 칸이 없던 옛 저장값');
  assert.deepEqual(normalizeProfile({ v: 1, dates: [{ id: '../x', start: '2026-12-01', end: '2026-12-01' }, { id: 'ok', start: '2026-12-02', end: '2026-12-01' }, 'x'] }).dates, []);
  let c = toggleChannel(createProfile(), 'scam');
  assert.deepEqual(c.channelsOff, ['scam']);
  c = toggleChannel(c, 'scam');
  assert.deepEqual(c.channelsOff, []);
});

test('날만 넣은 손님이 로그인하면 그 계정이 이어받는다', () => {
  const storage = memory();
  const store = createProfileStore(storage);
  store.set(addDate(store.get(), saved('topik-pbt109-result')).profile);
  store.setOwner('qa-account');
  const back = JSON.parse(storage.getItem(STUDY_KEY));
  assert.equal(back.owner, 'qa-account');
  assert.equal(back.dates.length, 1);
  store.clear();
  assert.equal(storage.getItem(STUDY_KEY), null);
  assert.equal(store.owner(), GUEST_OWNER);
});

test('다가오는 날: 가까운 순, 시작 전 접수는 시작 날로, 바뀐 날 · 사라진 날 · 지난 날을 나눈다', () => {
  const list = [saved('topik-pbt109-result'), saved('univ-wku-ug-2026-11-23'), saved('univ-jbnu-ug-2026-11-09'), { id: 'gone-date', start: '2026-12-01', end: '2026-12-01' }, { ...saved('topik-pbt108-result'), start: '2026-12-09', end: '2026-12-09' }];
  const u = upcomingDates(ALL, list, NOW);
  assert.deepEqual(u.upcoming.map((r) => r.date.id), ['univ-wku-ug-2026-11-23', 'topik-pbt108-result', 'topik-pbt109-result']);
  assert.deepEqual(u.past.map((r) => r.date.id), ['univ-jbnu-ug-2026-11-09']);
  assert.equal(u.missing, 1);
  assert.deepEqual(u.upcoming[1].changed, { start: '2026-12-09', end: '2026-12-09' });
  assert.equal(u.upcoming[0].changed, null);
  const html = renderUpcoming(view({ ...createProfile(), dates: list })), text = textOf(html);
  assert.match(text, /넣은 날은 이 탭에만 있어요/);
  assert.match(text, /11월 23일~27일/);
  assert.match(text, /시작 D-2/);
  assert.match(text, /2일 뒤 접수 시작/, '화면 읽기 글');
  assert.match(text, /날짜가 바뀌었어요\(전에 본 날 12월 9일\)/);
  assert.match(html, /data-action="dateConfirm" data-id="topik-pbt108-result">확인했어요<span class="sr-only"> PBT 제108회 성적 발표<.span>/, '확인 단추에도 날 이름');
  assert.match(html, /data-date="topik-pbt108-result"/, '줄 단추는 날 id를 갖는다(확인 뒤 초점)');
  assert.match(html, /id="sx-up-h" tabindex="-1"/);
  assert.match(text, /글에서 빠지거나 바뀐 날이 1개 있어요/);
  assert.match(html, /<details class="sx-past"><summary>지난 날 1개/);
  assert.equal(renderUpcoming(view(createProfile())), '', '넣은 날이 없으면 칸을 두지 않는다');
  const order = upcomingDates(ALL, [saved('topik-pbt108-result'), saved('univ-jbnu-lang-2026-11-30'), saved('topik-ibt16-exam-mn')], NOW).upcoming.map((r) => r.date.id);
  assert.deepEqual(order, ['topik-ibt16-exam-mn', 'univ-jbnu-lang-2026-11-30', 'topik-pbt108-result'], '시작 전 접수(11-30 시작 · 12-11 마감)는 날짜 칸에 보이는 시작 날로 센다');
  const en = textOf(renderUpcoming(view({ ...createProfile(), dates: [saved('topik-pbt109-result')] }, { lang: 'en' })));
  assert.match(en, /31 days left/);
  assert.doesNotMatch(en, /D-31/);
});

test('채널 글: 넣기 단추는 aria-pressed와 날 이름을 갖고, 지난 날은 넣을 수 없고, 90일이 지나면 다시 확인하라고 한다', () => {
  const post = ALL.find((p) => p.id === 'topik-mn-2026-results');
  const html = renderPost(view({ ...createProfile(), dates: [saved('topik-pbt109-result')] }, { postId: post.id }));
  assert.match(html, /aria-pressed="true" data-action="dateToggle" data-id="topik-pbt109-result"><span class="sx-on">.*?<\/span>내 길에 넣기<span class="sr-only"> PBT 제109회 성적 발표<\/span>/);
  assert.match(html, /aria-pressed="false" data-action="dateToggle" data-id="topik-pbt108-result">/);
  const after = renderPost(view(createProfile(), { postId: post.id, now: new Date('2026-12-20T12:00:00+09:00') }));
  assert.doesNotMatch(after, /data-action="dateToggle" data-id="topik-pbt108-result"/, '지난 날에는 넣기 단추가 없다');
  assert.match(after, /data-action="dateToggle" data-id="topik-pbt109-result"/);
  // 확인일은 하루 두 번 오르므로(2026-11-27 자료갱신) 90일 경계를 그 글의 확인일에서 센다: 확인일 + 90일째 정오는 아직, 91일째 정오는 지남
  const noon = (days) => new Date(Date.parse(post.checkedAt + 'T12:00:00+09:00') + days * 86400000);
  assert.doesNotMatch(textOf(renderPost(view(createProfile(), { postId: post.id, now: noon(90) }))), /90일이 지났어요/);
  assert.match(textOf(renderPost(view(createProfile(), { postId: post.id, now: noon(91) }))), /확인한 지 90일이 지났어요/);
  assert.equal(isStalePost(post, noon(400).getTime()), true);
  assert.equal(validateChannelData(CHANNELS, ALL, IDS), true, '검사는 날짜가 지나도 깨지지 않는다');
  assert.match(textOf(renderPost(view(createProfile(), { postId: 'scam-agency-registration' }))), /계획 발표 · 시행일 미정/);
  const action = renderPost(view(createProfile(), { postId: 'scam-check-university' }));
  assert.match(action, /class="sx-cta" href="https:\/\/www\.studyinkorea\.go\.kr\/ko\/plan\/certifiedUniversity\.do" target="_blank" rel="noopener noreferrer">/);
  const uni = renderPost(view(createProfile(), { postId: 'univ-wku-ug' }));
  assert.doesNotMatch(uni, /class="sx-cta"/);
  assert.match(uni, /data-action="univOpen" data-id="wku-ug"/);
  assert.match(uni, /id="sx-dates-h" tabindex="-1"/, '지난 날을 빼서 단추가 사라지면 초점이 갈 제목');
  assert.match(textOf(uni), /넣은 날은 이 탭에만 있어요/);
  // 날이 모두 지난 글에는 넣을 단추가 없으므로 저장 안내를 띄우지 않는다. 요점은 지나도 맞는 말이고 해를 밝힌다.
  assert.match(textOf(uni), /탭을 닫거나 로그아웃하면 사라지니/, '로그아웃해도 지워진다고 알린다(페이블 F1)');
  // 저장이 막힌 브라우저와 넣기 · 달력 실패는 눈으로도 보인다(페이블 F3).
  const blocked = renderPost(view(createProfile(), { postId: 'univ-wku-ug', persisted: false }));
  assert.match(blocked, /class="sx-store is-warn sx-store-line">이 브라우저에서는 저장할 수 없어서 넣은 날을 지금 화면에서만 기억해요/);
  assert.match(renderUpcoming(view({ ...createProfile(), dates: [saved('topik-pbt109-result')] }, { persisted: false })), /sx-store is-warn/);
  assert.match(renderPost(view(createProfile(), { postId: 'univ-wku-ug', note: '다가오는 날이 서른 개라 더 넣을 수 없어요.' })), /<p class="sx-store is-warn sx-date-note">다가오는 날이 서른 개라 더 넣을 수 없어요\.<\/p>/);
  assert.doesNotMatch(uni, /sx-date-note/);
  const shut = textOf(renderPost(view(createProfile(), { postId: 'univ-jbnu-ug', now: new Date('2027-03-01T12:00:00+09:00') })));
  assert.doesNotMatch(shut, /이 탭에만 있어요/);
  assert.match(shut, /접수 기간\(2026년\): 1차 9월 21일 – 10월 2일, 2차 11월 9일 – 11월 20일\./);
  // 조건 화면이 없는 판(과정 0)에서는 「내 조건 넣기」를 걸지 않는다.
  const noCond = renderPost(view(createProfile(), { postId: 'visa-funds-proof', condOn: false }));
  assert.doesNotMatch(noCond, /data-page="cond"/);
  assert.doesNotMatch(textOf(noCond), /넣으면 나란히/);
  const funds = renderPost(view(createProfile(), { postId: 'visa-funds-proof' }));
  assert.match(funds, /data-page="cond"/);
  assert.match(textOf(funds), /KVAC 몽골 유학\(D-2\) 서류 목록 7번 칸:/, 'KVAC에서 읽은 사실은 출처 줄과 따로(페이블 FA2)');
  assert.match(textOf(funds), /두 목록도 이 글의 확인일에 함께 확인했어요/, '확인일이 KVAC 목록까지 덮는다(카본 B3) — 본문에 옛 확인일을 박지 않는다');
  assert.doesNotMatch(textOf(funds), /\d{4}-\d{2}-\d{2} 확인/);
  assert.match(funds, /class="sx-cta" href="https:\/\/www\.visaforkorea\.mn\/ko\/study-visa-d-2-1d-2-4"/);
  assert.match(textOf(renderPost(view(createProfile(), { postId: 'gks-2027-u' }))), /지방 대학에만 지원하는 R-GKS 전형 2명/);
  assert.match(textOf(renderPost(view(createProfile(), { postId: 'no-such' }))), /글을 찾지 못했어요/);
});

test('「내게 해당되나요?」: 판정 말 대신 기준과 내 값, 지방 · 수도권 금액, 확인 중인 금액은 비교하지 않음', () => {
  const fin = ALL.find((p) => p.forYou === 'finance');
  const lines = (profile, rules = RULES, lang = 'ko') => forYouLines(fin, { lang, profile, posts: ALL, programs: REAL, rules, now: NOW }).map((l) => l.text).join(' / ');
  const ko = lines(setField(createProfile(), 'fundsWon', 12000000));
  assert.match(ko, /어학연수\(D-4\): 지방 대학 800만 원, 수도권 대학 1,000만 원/);
  assert.match(ko, /유학\(D-2\): 지방 대학 1,600만 원, 수도권 대학 2,000만 원/);
  assert.match(ko, /내 값: 1,200만 원/);
  assert.match(ko, /14일 안에 발급받고, 그 금액을 30일 이상/);
  assert.match(ko, /계획 발표: TOPIK 4급/);
  assert.doesNotMatch(ko, /맞아요|모자라요|넘고/);
  assert.match(lines(createProfile()), /준비한 돈을 넣으면 나란히 보여 줘요/);
  const loose = RULES.map((r) => (r.kind === 'finance' && r.region === 'metro' ? { ...r, inCurrentGuide: false } : r));
  assert.match(lines(createProfile(), loose), /수도권 대학 금액 확인 중\(비교하지 않음\)/);
  const stale = RULES.map((r) => (r.kind === 'finance' && r.visa === 'D-4' && r.region === 'local' ? { ...r, stale: true } : r));
  assert.match(lines(createProfile(), stale), /지방 대학 금액 확인 중/);
  assert.match(lines(createProfile(), RULES, 'en'), /Study \(D-2\): outside Seoul area ₩16,000,000, Seoul area ₩20,000,000/);
  const gks = ALL.find((p) => p.forYou === 'gksGrade');
  const g = forYouLines(gks, view(setField(createProfile(), 'gradePct', 78))).map((l) => l.text).join(' / ');
  assert.match(g, /기준: 고등학교 전 학년 성적 평균 80% 이상 \(또는 석차 상위 20% 안/);
  assert.match(g, /내 값: 평균 78%/);
  const t = forYouLines(ALL.find((p) => p.id === 'topik-mn-2026-results'), view(createProfile())).map((l) => l.text).join(' / ');
  assert.match(t, /마감 전에 성적이 나오는 곳이에요\. \/ 전북대학교 한국어학당 1차\(12월 11일 마감\): PBT 제108회 \/ /);
  assert.match(t, /전북대학교 한국어학당 2차\(12월 25일 마감\): PBT 제108회, IBT 제16회, PBT 제109회 \/ 원광대학교 한국문화교육센터\(12월 28일 마감\)/);
  assert.match(t, /전주대학교 학부 3차\(2027년 1월 13일 마감\): PBT 제108회, IBT 제16회, PBT 제109회 \/ 성적표를/);
  assert.match(t, /성적표를 언제까지 내야 하는지는 과정마다 달라요/);
  const prog = forYouLines(ALL.find((p) => p.id === 'univ-wku-ug'), view(setField(createProfile(), 'topik', 3))).map((l) => l.text).join(' / ');
  assert.match(prog, /내 조건 4개 중 \d개 맞음/);
  assert.match(textOf(renderPost(view(createProfile(), { postId: fin.id }))), /약속하지 않아요/);
});

test('소식 화면: 맨 위 글은 가장 가까운 날, 주제마다 「내 길에 보이기」, 글이 없는 주제는 한 줄로', () => {
  assert.equal(featuredPost(ALL, NOW).id, 'univ-wku-ug', '11-23에 열리는 원광대 1차가 가장 가깝다');
  const html = renderChannels(view(createProfile())), text = textOf(html);
  assert.match(html, /aria-pressed="true" data-action="channelShow" data-id="scam"><span class="sx-on">[\s\S]*?<\/span>내 길에 보이기<span class="sr-only"> 사기 주의<\/span>/);
  // 취업 채널(2026-11-27)은 글이 생겨 채널 목록에 나오고 「글을 모으는 중」에서 빠진다
  assert.match(text, /글을 모으는 중: 한국 생활, 선배 이야기, 부모님 방/);
  assert.match(html, /data-action="channelOpen" data-id="jobs"/);
  const noJobs = textOf(renderChannels(view(createProfile(), { posts: ALL.filter((p) => p.channel !== 'jobs') })));
  assert.match(noJobs, /글을 모으는 중: 한국 생활, 취업, 선배 이야기, 부모님 방/, '취업 글이 없으면 모으는 중 목록에 남는다');
  assert.doesNotMatch(html, /<button[^>]*class="sx-ch"[^>]*>(?:(?!<\/button>).)*<button/s, '줄 단추 안에 다른 단추를 넣지 않는다');
  const off = renderChannels(view({ ...createProfile(), channelsOff: ['scam'] }));
  assert.match(off, /aria-pressed="false" data-action="channelShow" data-id="scam"/);
  const one = textOf(renderChannels(view(createProfile(), { channelId: 'scam' })));
  assert.match(one, /사기 주의/);
  assert.match(one, /「비자를 받아 준다」는 말은 믿지 마세요/);
  assert.match(one, /계획 발표 해외 유학원 등록제는 아직 계획이에요/);
  const first = POSTS.find((p) => p.id === 'topik-mn-2026-results');
  assert.equal(isNewPost(first, NOW), true);
  assert.equal(isNewPost(first, new Date('2026-12-06T12:00:00+09:00')), false);
  assert.deepEqual(latestPosts(ALL, CHANNELS.map((c) => c.id).filter((id) => id !== 'scam'), 5).map((p) => p.channel), POSTS.filter((p) => p.channel === 'scam').map(() => 'scam'));
  assert.match(textOf(renderNews(view(createProfile()))), /새 소식/);
  assert.match(renderNews(view(createProfile())), /<h2 class="sx-h" id="sx-news-h">새 소식<\/h2><button/, '제목 안에 단추를 넣지 않는다(구역 이름이 「새 소식」으로만 읽힌다)');
  assert.equal(renderNews(view({ ...createProfile(), channelsOff: CHANNELS.map((c) => c.id) })), '');
  assert.match(textOf(renderChannels(view(createProfile(), { lang: 'en' }))), /Show on My path/);
});

test('달력 파일: 줄끝은 CRLF, 한 줄 75바이트 안, 접수 기간은 마감 날 종일 일정', () => {
  const hit = findDate(ALL, 'univ-wku-ug-2026-12-28');
  const ics = icsText(hit.post, hit.date, 'ko', new Date('2026-11-21T03:00:00Z'));
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
  assert.match(ics, /DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101/);
  assert.match(ics, /UID:univ-wku-ug-2026-12-28@path\.synk\.im/);
  assert.match(ics, /SUMMARY:원광대학교 학부 2차 원서 접수 마감/, '달력 목록에서 어느 대학인지 보인다');
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  assert.doesNotMatch(ics.replace(/\r\n /g, ''), /[^\\],(?=[^\r\n]*\r\nURL)/, '설명의 쉼표는 이스케이프한다');
  const one = icsText(findDate(ALL, 'topik-pbt109-result').post, findDate(ALL, 'topik-pbt109-result').date, 'en');
  assert.match(one, /DTSTART;VALUE=DATE:20261222/);
  assert.match(one, /SUMMARY:PBT round 109 results/);
});

test('남은 날 글과 날짜 글', () => {
  const T = { L: (ko) => ko };
  assert.deepEqual(leftText({ state: 'open', days: 0 }, T), { shown: '오늘 마감', said: '오늘 마감' });
  assert.deepEqual(leftText({ state: 'soon', days: 3 }, T).said, '3일 남음');
  assert.equal(monthDay('2027-01-13', false, 2026), '2027년 1월 13일');
  assert.equal(monthDay('2026-12-11', true, 2026), 'Dec 11');
});

test('2027년 몽골 TOPIK: 네 회차의 접수 · 시험 · 성적 발표일이 topik.mn 표와 같고, 한국 접수일과 섞이지 않는다', () => {
  // topik.mn 「Шалгалтын тов」 2027년 표를 2026-12-25에 직접 읽어 옮긴 기대값(자료 파일과 따로 적는다). 제113회는 그 표에 없다.
  const table = {
    111: [['2027-01-18', '2027-01-22'], '2027-04-11', '2027-05-31'],
    112: [['2027-02-15', '2027-02-19'], '2027-05-16', '2027-06-24'],
    114: [['2027-06-28', '2027-07-02'], '2027-10-17', '2027-12-09'],
    115: [['2027-08-16', '2027-08-20'], '2027-11-14', '2027-12-23']
  };
  const post = POSTS.find((p) => p.id === 'topik-mn-2027');
  assert.equal(post.source.url, 'https://topik.mn/Home/Content/3');
  assert.equal(post.dates.length, 12);
  for (const [round, [apply, exam, result]] of Object.entries(table)) {
    const of = (kind) => post.dates.filter((d) => d.kind === kind && d.label.ko.includes(`제${round}회`) && d.label.en.includes(`round ${round} `));
    assert.deepEqual(of('apply').map((d) => [d.start, d.end]), [apply], `제${round}회 접수`);
    assert.deepEqual(of('exam').map((d) => d.start), [exam], `제${round}회 시험`);
    assert.deepEqual(of('result').map((d) => d.start), [result], `제${round}회 발표`);
    // 요점 글에 적은 날도 표와 같다.
    const body = post.points.map((x) => x.ko).join(' '), en = post.points.map((x) => x.en).join(' ');
    for (const day of [apply[0], exam, result]) {
      const [, m, d] = day.split('-').map(Number);
      assert.ok(body.includes(`${m}월 ${d}일`), `한국어 요점에 ${day}`);
      assert.ok(en.includes(`${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m - 1]} ${d}`), `영어 요점에 ${day}`);
    }
  }
  assert.match(post.note.ko, /제110회와 제113회는 몽골 일정에 없어요/);
  assert.deepEqual(post.dates.map((d) => d.start), post.dates.map((d) => d.start).sort(), '날은 이른 차례로 보인다');
  const plan = POSTS.find((p) => p.id === 'topik-2027-plan');
  assert.match(plan.points[1].ko, /몽골에서 보는 제111회 PBT는 2027년 1월 18일부터 22일까지/);
  assert.match(plan.points[2].ko, /한국 국내 접수는 2027년 1월 26일부터 2월 1일까지/);
  const shown = textOf(renderPost(view(createProfile(), { postId: post.id, now: new Date('2026-12-25T12:00:00+09:00') })));
  assert.match(shown, /PBT 제111회 접수\(몽골\)/);
  assert.match(shown, /지금 목록에는 이 성적 발표 뒤에 마감하는 접수가 없어요/);
});

test('2027년 1월 4일 KVAC 변경: 온라인 예약, 이메일 알림, 출력물, F 계열과 사증발급인정서, 창구 수수료를 모두 알린다', () => {
  const post = POSTS.find((p) => p.id === 'visa-kvac-jan-2027'), text = [...post.points, post.note].map((x) => x.ko).join(' ');
  for (const re of [/2027년 1월 4일부터 한국비자신청센터\(KVAC\) 방문 예약을 온라인으로/, /온라인 예약 때 적은 이메일로 알려/, /인쇄한 종이를 더 주지 않아요/, /출력 서비스/, /2027년 1월 1일부터 모두 KVAC에서 접수/, /F 계열 비자와 사증발급인정서로 신청하는 비자는 업체에 맡길 수 없고, 1월 4일부터 반드시 KVAC/, /미리 보내지 않아도 돼요/]) assert.match(text, re);
  // 비자포털은 2026-12-22부터 회원가입을 해야 쓴다. 가입이 열리기 전에는 비자센터에 묻는다.
  assert.match(text, /비자포털\(visa\.go\.kr\)에서 직접 조회할 수도 있지만, 이제 회원가입을 해야 해요/);
  assert.match(text, /12월 말쯤부터 가입할 수 있을 예정/);
  assert.match(text, /비자센터\(KVAC\)에 물어보세요\. 전화번호는 7766-8888, 이메일은 kvacmninfo@iom\.int예요/);
  // 심사 기간은 KVAC의 유학, 어학연수 쪽에 적힌 값이고, 비자 서류 글과 같아야 한다.
  assert.match(text, /유학\(D-2\)과 어학연수\(D-4-1\) 비자의 심사 기간은 20일이에요/);
  assert.ok(POSTS.some((p) => p.id !== post.id && p.points.some((x) => /심사는 20일 걸리고/.test(x.ko))), '비자 서류 글도 20일이라고 적는다');
  const scam = POSTS.find((p) => p.id === 'scam-visa-guarantee').points[1];
  assert.match(scam.ko, /예약은 무료예요/);
  assert.match(scam.ko, /2027년 1월 4일부터는 온라인 예약도/);
  assert.doesNotMatch(scam.ko + scam.en, /이메일과 전화로만|only by email and phone/, '온라인 예약이 열리므로 이메일과 전화뿐이라고 적지 않는다');
  assert.deepEqual(latestPosts(ALL, [], 2).map((p) => p.id), ['topik-mn-2027', 'visa-kvac-jan-2027'], '오늘 화면의 새 소식 두 자리에 먼저 뜬다');
});

test('유학 누리집 정보 유출 글은 해당되지 않는 회원도 있다고 적고 공식 조회 쪽으로 보낸다', () => {
  const post = POSTS.find((p) => p.id === 'scam-studyinkorea-leak-2026');
  const ko = post.points.map((x) => x.ko).join(' '), en = post.points.map((x) => x.en).join(' ');
  assert.match(ko, /모든 회원이 해당되지는 않아요/);
  assert.match(en, /Not every member is affected/);
  assert.match(ko, /12월 21일에 가입할 때 적은 이메일로 알렸어요/);
  assert.match(en, /December 21/);
  for (const url of [post.source.url, post.action.url]) assert.equal(new URL(url).host, 'www.studyinkorea.go.kr');
  assert.match(renderPost(view(createProfile(), { postId: post.id })), /href="https:\/\/www\.studyinkorea\.go\.kr\/leaks\/check\.do"/);
  // 급한 두 소식(몽골 토픽 접수, 비자센터 변경)이 홈의 두 자리를 지킨다
  assert.deepEqual(latestPosts(POSTS, [], 2).map((p) => p.id), ['topik-mn-2027', 'visa-kvac-jan-2027']);
});

test('하이코리아 방문예약 글은 등록 전과 등록 뒤를 나누고, 이미 한 예약과 멈춘 조회를 함께 알린다', () => {
  const post = POSTS.find((p) => p.id === 'visa-hikorea-visit-2026'), [before, limit, down] = post.points;
  assert.match(before.ko, /외국인등록을 하지 않은 외국인의 방문예약을 잠시 멈춘다고/);
  assert.match(before.ko, /예약 없이 내가 사는 곳을 맡는 출입국관서\(흔히 출입국관리사무소라고 해요\)에 가서 신청하면 돼요/);
  assert.match(before.en, /without an appointment/);
  // 이미 한 예약과 등록을 마친 사람의 예약은 덧붙임에 둔다. 기한 줄에 「예약」이 있으면 몽골에서 비자 예약을 묻는 학생에게 이 줄이 먼저 나온다.
  assert.match(post.note.ko, /이미 해 둔 방문예약은 그대로 유효/);
  assert.match(post.note.ko, /방문예약을 확인하거나 취소하려면, 가입한 뒤 하이코리아 질의응답\(Q&A\) 게시판에/);
  assert.match(post.note.ko, /외국인등록을 마친 사람은 하이코리아에 회원가입을 해야 방문예약을 할 수 있어요/);
  assert.doesNotMatch(limit.ko, /예약/);
  assert.match(down.ko, /2026년 12월 31일까지/);
  // 90일 기한은 점검이 끝나는 12월 31일보다 앞줄에 둔다. 뒤에 두면 「외국인등록 언제까지」에 12월 31일이 먼저 나온다.
  assert.match(limit.ko, /외국인등록증 신청 기간은 입국한 날부터 90일까지/);
  assert.match(limit.en, /within 90 days of arrival/);
  // 몽골어 상담은 저녁 6시까지이고 공휴일에는 쉰다. 빠뜨리면 저녁이나 공휴일에 전화한 학생이 몽골어로 묻지 못한다.
  for (const text of [down, POSTS.find((p) => p.id === 'scam-visa-portal-leak-2026').note]) {
    assert.match(text.ko, /몽골어 상담은 (한국 시간으로 )?평일 오전 9시부터 오후 6시까지[^]*공휴일은 쉬/);
    assert.match(text.en, /9:00 to 18:00[^]*except public holidays/);
  }
  for (const url of [post.source.url, post.action.url]) assert.equal(new URL(url).host, 'www.hikorea.go.kr');
});

test('비자포털과 하이코리아 유출 글은 두 곳의 날짜와 항목을 나누고, 사칭 연락을 공식 번호로 확인하게 한다', () => {
  const post = POSTS.find((p) => p.id === 'scam-visa-portal-leak-2026');
  const ko = post.points.map((x) => x.ko).join(' '), en = post.points.map((x) => x.en).join(' ');
  assert.match(ko, /비자포털은 12월 14일, 하이코리아는 12월 14일과 19일이에요/);
  assert.match(en, /Korea Visa Portal \(visa\.go\.kr\) on December 14, and on HiKorea on December 14 and 19/);
  assert.match(ko, /초청자와 비상연락인의 이름과 연락처도/);
  assert.match(ko, /공지에는 몇 명이 해당하는지도, 내 정보가 유출됐는지 어떻게 알아보는지도 적혀 있지 않아요/);
  assert.match(ko, /링크와 첨부파일은 열지 마세요/);
  assert.match(post.note.ko, /전화번호 1345, 해외에서는 \+82-2-1345/);
  assert.equal(new URL(post.action.url).host, 'www.visa.go.kr');
  assert.deepEqual(latestPosts(POSTS, [], 2).map((p) => p.id), ['topik-mn-2027', 'visa-kvac-jan-2027'], '급한 두 소식이 홈의 두 자리를 지킨다');
});

test('학생이 흔히 쓰는 말로 물어도 새 소식이 첫 답으로 나온다', async () => {
  // 물어보기의 찾기는 주제어를 글에서 찾는다. 공식 이름(한국비자신청센터, 출입국관서)만 적고 흔히 쓰는 이름을 빼면 짝 사전에 없는 말로는 닿지 않는다.
  const { findEvidence } = await import('./evidence.mjs');
  const asks = [
    ['visa-kvac-jan-2027', 'ko', '비자센터 예약은 언제부터예요?'], ['visa-kvac-jan-2027', 'ko', '비자센터 예약 어떻게 해요?'], ['visa-kvac-jan-2027', 'ko', '비자센터 수수료는 어디서 내요?', /수수료/],
    ['visa-kvac-jan-2027', 'ko', '비자 예약 어디서 해요?'], ['visa-kvac-jan-2027', 'en', 'visa center phone number', /7766-8888/],
    ['visa-kvac-jan-2027', 'en', 'visa center appointment'], ['visa-hikorea-visit-2026', 'ko', '출입국관리사무소 예약해야 해요?'], ['visa-hikorea-visit-2026', 'ko', '하이코리아 예약이 안 돼요'],
    ['scam-visa-portal-leak-2026', 'ko', '비자포털 해킹됐어요?'], ['topik-mn-2027', 'ko', '몽골에서 토픽 접수는 어디서 해요?'],
    ['topik-mn-2027', 'ko', '토픽 성적 발표일', /5월 31일/], ['topik-mn-2027', 'en', 'When are TOPIK results announced?', /May 31/], ['topik-mn-2027', 'ko', 'topik.mn 전화번호', /7755-0855/],
    ['visa-kvac-jan-2027', 'ko', '비자 결과 언제 나와요?', /20일/], ['visa-kvac-jan-2027', 'ko', '비자센터 전화번호', /7766-8888/], ['visa-kvac-jan-2027', 'en', 'book a visit to KVAC'],
    ['visa-hikorea-visit-2026', 'ko', '외국인등록 언제까지 해야 해요?', /90일/], ['visa-hikorea-visit-2026', 'ko', '외국인등록 기간', /90일/], ['visa-hikorea-visit-2026', 'ko', '방문예약 취소 어떻게 해요?', /Q&A/], ['visa-hikorea-visit-2026', 'ko', '외국인등록증 만들려면 어디로 가요?'], ['visa-hikorea-visit-2026', 'en', 'How do I get a residence card?'],
    ['visa-hikorea-visit-2026', 'en', 'residence card deadline', /90 days/], ['visa-hikorea-visit-2026', 'en', 'HiKorea appointment'],
    ['scam-visa-portal-leak-2026', 'en', 'Was the visa portal hacked?'], ['scam-visa-portal-leak-2026', 'en', 'Was HiKorea hacked?'], ['scam-studyinkorea-leak-2026', 'en', 'Was Study in Korea hacked?'],
    ['scam-studyinkorea-leak-2026', 'ko', '유출 확인 어디서 해요?'], ['gks-2027-u-round2', 'en', 'university choice deadline', /2026-12-29/]
  ];
  const bad = [], first = (q, lang, target, day) => findEvidence(q, { lang, programs: PROGRAMS, rules: RULES, target, now: new Date(`${day}T12:00:00+09:00`) }).hits[0];
  for (const [id, lang, q, line] of asks) {
    const post = POSTS.find((p) => p.id === id);
    if (!post) continue; // 때가 지나 지운 글의 물음은 보지 않는다
    for (const target of [null, ...PROGRAMS.map((p) => p.id)]) {
      const h = first(q, lang, target, post.checkedAt);
      if (h?.item !== `post-${id}` || (line && !line.test(h.line))) bad.push(`${q} (${target}): ${h ? `${h.item} ${h.line.slice(0, 40)}` : '답 없음'}`);
    }
  }
  assert.deepEqual(bad, []);
  // 찾기는 「어디서, 언제까지, 나와요」를 묻는 꼴로만 본다. 그 말이 든 새 글이 주제가 다른 물음을 가져가면 안 된다.
  const taken = [], today = POSTS.map((p) => p.checkedAt).sort().at(-1);
  for (const [q, lang, wrong] of [
    ['GKS 결과 언제 나와요?', 'ko', /TOPIK 성적|심사 기간/], ['원서 접수 어디서 해요?', 'ko', /topik\.mn|KVAC/], ['비자 연장 어디서 해요?', 'ko', /KVAC/],
    ['전북대 전화번호', 'ko', /7766-8888|7755-0855/], ['Jeonbuk phone number', 'en', /7766-8888|7755-0855/]
  ]) for (const target of [null, ...PROGRAMS.map((p) => p.id)]) {
    const h = first(q, lang, target, today);
    if (h && wrong.test(h.line)) taken.push(`${q} (${target}): ${h.item} ${h.line.slice(0, 40)}`);
  }
  assert.deepEqual(taken, []);
});

test('비자 대리 신청: 주몽골 대사관 2026-11-23 공고 원문대로 「KVAC나 대사관에 등록한 업체」라고만 적는다', async () => {
  // 공고 첨부(사증 대리 신청업체 모집 공고문_20261123.hwp)의 문장: 「KVAC 또는 대사관에 등록한 업체를 통해서만 대리신청이 가능합니다」.
  const { VISA_DOCS } = await import('./docs-data.mjs');
  const { allAskSources } = await import('./ask-sources.mjs');
  // 자리마다 따로 모은다: 한 자리(예: 비자 규칙 줄)만으로 개수가 채워져 다른 자리에서 문구가 빠져도 지나가는 일이 없게.
  const walk = (v, out = [], skip = null) => { if (typeof v === 'string') out.push(v); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (k !== skip) walk(x, out, skip); return out; };
  const visas = Object.values(VISA_DOCS);
  const places = {
    '채널 글': walk(POSTS),
    '비자 규칙 줄(VISA_DOCS)': visas.flatMap((v) => walk(v, [], 'say')),
    '준비 탭 한 줄(place.say)': visas.flatMap((v) => walk(v.place?.say)),
    '물어보기 근거(allAskSources)': walk(allAskSources())
  };
  for (const [where, texts] of Object.entries(places)) {
    const ko = texts.filter((t) => /등록한 업체/.test(t)), en = texts.filter((t) => /agency registered with/.test(t));
    assert.ok(ko.length >= 1, `${where}에 한국어 대리 신청 문구가 있다`);
    assert.ok(en.length >= 1, `${where}에 영어 대리 신청 문구가 있다`);
    for (const t of ko) assert.match(t, /KVAC나 대사관에 등록한 업체/, `${where}: ${t}`);
    for (const t of en) assert.match(t, /registered with KVAC or the embassy/, `${where}: ${t}`);
  }
  const post = POSTS.find((p) => p.id === 'visa-kvac-only-2027');
  assert.ok(post.points.some((x) => /KVAC나 대사관에 등록한 업체를 통해야 해요/.test(x.ko)));
});
