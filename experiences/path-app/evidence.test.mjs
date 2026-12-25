// 물어보기의 「공식 자료에서 찾기」(evidence.mjs) 시험. 앞쪽은 셈의 원칙 하나하나를, 뒤쪽은 학생과 학부모 말투의 물음 120개로 첫 답이 맞는 몫을 본다.
// 자료 회차가 날마다 글을 갈아도 막히지 않게 소식 글은 글 단위로만 견주고, 자료에서 사라진 글을 바라는 물음은 세지 않는다.
// 틀린 답을 고칠 때는 그 물음에 맞추지 말고 갈래(사전의 한 칸, 무게 하나)를 고친 뒤 마지막 시험이 알려 주는 몫을 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { findEvidence } from './evidence.mjs';
import { buildAskSources } from './ask-sources.mjs';
import { PROGRAMS, RULES, programsFor, rulesAt } from './study-data.mjs';
import { PROGRAM_DOCS, VISA_DOCS } from './docs-data.mjs';
import { POSTS } from './channel-data.mjs';
import { splitProgramName } from './home-feed.mjs';
import { viewText } from './view-text.mjs';

// 앱이 그날 자료로 보이는 답을 본다: 자료에서 가장 늦은 확인일을 오늘로 친다
const NOW = new Date(`${POSTS.map((p) => p.checkedAt).sort().at(-1)}T12:00:00+09:00`);
const programs = programsFor(PROGRAMS, true), rules = rulesAt(RULES, NOW), targets = [null, ...programs.map((p) => p.id)];
const find = (q, lang = 'ko', target = null) => findEvidence(q, { lang, programs, rules, target, now: NOW });
const first = (q, lang, target) => find(q, lang, target).hits[0] || null;
const say = (h) => (h ? `${h.key} ${h.line.slice(0, 50)}` : '답 없음');
const nameOf = (id, lang = 'ko') => { const v = splitProgramName(programs.find((p) => p.id === id)); return `${v.uni[lang]} ${v.name[lang]}`; };
const items = buildAskSources(NOW).items;

// 물음과 첫 답이 되어야 할 자리(하나라도 맞으면 된다). 「#」 앞만 적은 것은 그 항목의 아무 줄, 「-」는 답이 없어도 맞다. 앞머리만 적어도 된다.
// 물음은 자료를 보지 않은 쪽이 학생과 학부모 말투로 지었고, 자리는 찾기를 돌리기 전에 자료만 읽고 정했다.
const ASKS = `
ko|전북대학부언제접수해요?|prog-jbnu-ug-apply
ko|전북대 어학당 등록금|prog-jbnu-lang-costs#0
ko|전북대 기숙사비 얼마예요 한학기?|prog-jbnu-ug-costs#1|prog-jbnu-ug-costs#3
ko|저 토픽 4급 있어요. 전북대 학부 들어가면 장학금 받을 수 있어요?|prog-jbnu-ug-scholarship
ko|전북대 학부 면접은 온라인으로 해요 아니면 한국 가서 해요?|prog-jbnu-ug-apply#6
ko|전북대합격발표날짜알려주세요|prog-jbnu-ug-apply
ko|전북대 한국어학당 신청할때 무슨 서류 내야돼요?|docs-jbnu-lang|doc-jbnu-lang
ko|원광대 학부 접수일|prog-wku-ug-apply
ko|원광대 학부 등록금이 얼마에요?|prog-wku-ug-costs#0
ko|원광대장학금조건뭐예요|prog-wku-ug-scholarship
ko|우리 딸 한국어 먼저 배우고 싶어요. 원광대 한국문화교육센터 학비 얼마인가요?|prog-wku-lang-costs#0
ko|원광대 한국문화교육센터 언제부터 접수 해요?|prog-wku-lang-apply
ko|원광대 면접 보고 합격발표 언제 나와요?|prog-wku-ug-apply|prog-wku-lang-apply
ko|전주대학부원서접수언제까지예요|prog-jj-ug-apply
ko|전주대 기숙사비 얼마|prog-jj-ug-costs#1
ko|전주대 학부 지원할때 서류 뭐 필요해요?|docs-jj-ug|doc-jj-ug
ko|아이가 전주대 가고 싶어하는데 등록금이 걱정이에요. 외국인 장학금 얼마나 주나요?|prog-jj-ug-scholarship
ko|전주대 학부 면접 꼭 봐야 되는지 궁금해요|prog-jj-ug-apply#8
ko|D-2 비자 서류|docs-visa-d2|doc-visa-d2
ko|D-4 비자 신청하면 나오는데 얼마나 걸려요?|post-visa-kvac-jan-2027|post-visa-docs-mn
ko|어학당 먼저 가려고 해요. 그러면 D-2 말고 D-4 비자 받아야 해요?|prog-jbnu-lang#2|prog-jbnu-lang#5|prog-wku-lang#2|prog-wku-lang#5
ko|몽골 KVAC 예약 어디서 해요?|post-visa-kvac-jan-2027
ko|몽골비자센터수수료얼마예요|post-scam-visa-guarantee|post-visa-kvac-jan-2027
ko|비자 신청할때 통장 잔고 증명 얼마 있어야 돼요?|rule-finance
ko|학생 이름으로 통장 없어요. 부모님 통장 잔고 증명 내도 되나요?|doc-jbnu-ug-bank#3|post-visa-funds-proof
ko|2027 토픽 몽골 일정|post-topik-mn-2027|post-topik-2027-plan
ko|2027년 한국에서 보는 토픽 시험 언제 접수해요?|post-topik-2027-plan
ko|몽골에서 정부 초청 장학금 준비하고 있어요. GKS 학부 지원은 언제 해요?|post-gks
ko|GKS장학금등록금다주나요|post-gks
ko|한국 도착하고 외국인등록 며칠안에 해야 돼요?|post-visa-hikorea-visit-2026
ko|하이코리아에서 방문 예약 어떻게 하는지 알려주세요|post-visa-hikorea-visit-2026
ko|한국어학당 다니면서 일하고 싶어요. D-4 비자도 바로 아르바이트 할 수 있어요?|post-jobs-parttime-d2-d4
ko|유학생아르바이트일주일몇시간가능해요|post-jobs-parttime-d2-d4
ko|대학 졸업하고 한국에서 일 찾고 싶은데 D-10 비자 어떻게 바꿔요?|post-jobs-jobseeker-d10
ko|브로커가 여권 사진이랑 통장 비밀번호 달라고 해요. 이거 유학 사기 맞아요?|post-scam
ko|이 앱에서 내 계정하고 자료 다 지우고 싶은데 어디서 해요?|help-delete
ko|연세대학교 학부 등록금 얼마예요?|help-programs#1
ko|인천공항에서 전주 가는 버스 표 어디서 사요?|-
ko|울란바토르에서 원화 환전 어디가 제일 싸요?|-
ko|한국 겨울은 몽골보다 덜 추워요?|-
en|When is the application deadline for Jeonbuk National University undergraduate?|prog-jbnu-ug-apply
en|JBNU Korean language school tuition fee|prog-jbnu-lang-costs#0
en|I have TOPIK level 3. Can I get a scholarship at Wonkwang University?|prog-wku-ug-scholarship
en|What documents do I need for Wonkwang University Korean language course?|docs-wku-lang|doc-wku-lang
en|Does Jeonju University undergraduate require an interview?|prog-jj-ug-apply#8
en|Jeonju University admission result date|prog-jj-ug-apply
en|What documents are needed for D-2 student visa?|docs-visa-d2
en|How long does it take to get a D-4 visa in Mongolia?|post-visa-kvac-jan-2027|post-visa-docs-mn
en|Where can I book an appointment at KVAC Mongolia?|post-visa-kvac-jan-2027
en|KVAC Mongolia visa fee how much|post-scam-visa-guarantee|post-visa-kvac-jan-2027
en|My son is applying for D-4 visa. How much money must be in the bank balance certificate?|rule-finance
en|When is the 2027 TOPIK test in Mongolia?|post-topik-mn-2027
en|Can Mongolian students apply for GKS undergraduate scholarship?|post-gks-2027-u
en|How do I make a reservation on HiKorea for alien registration?|post-visa-hikorea-visit-2026
en|I am studying at a Korean language school. Can I do part-time work?|post-jobs-parttime-d2-d4
en|How long can I stay in Korea with a D-10 job seeker visa after graduation?|post-jobs-jobseeker-d10
en|An agency asked for my passport copy and full tuition in cash. Could this be a study abroad scam?|post-scam
en|Where can I delete my account and personal data in this app?|help-delete
en|How much is tuition at Korea University in Seoul?|help-programs#1
en|How can I buy a KTX train ticket from Seoul to Jeonju?|-
ko|전북대 학부 등록금 얼마|prog-jbnu-ug-costs#0|prog-jbnu-ug-costs#3
ko|저 한국어 조금 할 줄 알아요. 전북대 어학당 들어가면 배치시험 언제 봐요?|prog-jbnu-lang#5
ko|전북대어학당수업언제시작해요|prog-jbnu-lang-apply
ko|전북대 기숙사 합격하고 어디서 신청 해요?|prog-jbnu-ug-costs|prog-jbnu-lang-costs
ko|첫 학기에 전북대 장학금 받았어요. 다음 학기도 계속 받으려면 성적 얼마 나와야 돼요?|prog-jbnu-ug-scholarship
ko|전북대 학부 낼 서류 복사본으로 내도 돼요 아니면 원본 꼭 필요해요?|docs-jbnu-ug
ko|아이가 비자 안 나와서 못 갈 수도 있어요. 전북대 어학당 등록금 환불 받을 수 있나요?|docs-jbnu-lang#1|prog-jbnu-lang-costs
ko|부모님 둘 다 몽골 국적이어야 전북대 외국인 전형 지원 되는지 궁금해요|doc-jbnu-ug-family|prog-jbnu-ug#
ko|원광대기숙사비얼마예요|prog-wku-ug-costs|prog-wku-lang-costs
ko|원광대 학부 지원할때 졸업증명서 아포스티유 꼭 받아야 돼요?|doc-wku-ug-verify|doc-wku-ug-grad
ko|원광대 어학당 개강일|prog-wku-lang-apply
ko|원광대 한국문화교육센터 다니려고 해요. 어학당 학생도 기숙사 신청 할 수 있어요?|prog-wku-lang-costs
ko|원광대 합격 결과 어디서 확인 해요?|prog-wku-ug-apply#7
ko|몽골어로 된 성적표 있어요. 원광대 낼때 한국어나 영어로 번역해야 돼요?|docs-wku-ug|docs-wku-lang|doc-wku-ug-transcript|doc-wku-ug-translator|doc-wku-lang-transcript
ko|전주대학부등록금얼마에요|prog-jj-ug-costs#0|prog-jj-ug-costs#3
ko|전주대 합격발표 언제|prog-jj-ug-apply
ko|전주대 장학금 2학기에도 받으려면 조건 뭐예요?|prog-jj-ug-scholarship
ko|딸이 전주대 붙었어요. 기숙사 신청 언제까지 해야 되는지 알려주세요.|prog-jj-ug-costs
ko|D-2비자나오는데얼마나걸려요|post-visa-kvac-jan-2027|post-visa-docs-mn
ko|D-4 비자 필요 서류|docs-visa-d4-1|doc-visa-d4
ko|비자 신청 했는데 통과됐는지 어디서 확인해요?|post-visa-kvac-jan-2027
ko|아들이 지방에 있어서 울란바토르에 못 가요. 부모가 대신 몽골 KVAC 가서 비자 신청 해도 되나요?|post-visa-kvac-only-2027|docs-visa|post-visa-kvac-jan-2027
ko|KVAC 예약 날짜 바꿀 수 있어요?|post-visa-kvac-jan-2027|post-scam-visa-guarantee|-
ko|은행에서 잔고 증명서 미리 떼려고 해요. 비자 낼때 며칠 안에 발급한 거만 인정돼요?|rule-finance-proof-mn|doc-visa-d2-deposit|doc-visa-d4-deposit|post-visa-funds-proof
ko|통장 잔고 증명 몽골 투그릭으로 되어 있어도 되는지 알려주세요|rule-finance|doc-visa-d2-deposit|doc-visa-d4-deposit|post-visa-funds-proof|-
ko|작년에 토픽 3급 땄어요. 토픽 성적 유효기간 몇 년이에요?|post-topik-mn-2026-results
ko|2027몽골토픽접수언제해요|post-topik-mn-2027|post-topik-2027-plan
ko|2027 한국 토픽 시험 날짜|post-topik-110-kr-apply|post-topik-2027-plan
ko|정부 초청 장학금 GKS 신청할때 무슨 서류 필요 해요?|post-gks
ko|저 지금 24살이에요. GKS 학부 장학금 나이 제한 있어요?|post-gks-2027-u
ko|외국인등록 준비물 뭐예요|post-visa-hikorea-visit-2026|-
ko|외국인등록 신청하고 카드 나오는데 얼마나 걸려요?|post-visa-hikorea-visit-2026|-
ko|한국에서 식당 아르바이트 하려고 해요. 일하기 전에 하이코리아에서 허가 받아야 돼요?|post-jobs-parttime-d2-d4
ko|D-10비자바꿀때서류뭐필요해요|post-jobs-jobseeker-d10
ko|이상한 사이트에 여권 번호 넣은 것 같아요. 내 개인정보 유출됐는지 어디서 확인해요?|post-scam
ko|이 앱에서 계정 지우면 나중에 다시 살릴 수 있어요?|help-delete|-
ko|부산대학교 학부 접수일 언제예요?|help-programs#1
ko|한국 가서 유심칩 공항에서 사는게 좋아요?|-
ko|울란바토르에서 인천 비행기표 얼마예요|-
ko|몽골 운전면허증 한국에서 바로 쓸 수 있어요?|-
en|When is the placement test for JBNU Korean language school?|prog-jbnu-lang#5
en|I got accepted to Jeonbuk National University. How do I apply for the dormitory?|prog-jbnu-ug-costs|prog-jbnu-lang-costs
en|JBNU tuition refund if visa rejected|docs-jbnu|prog-jbnu-ug-costs|prog-jbnu-lang-costs|prog-jbnu-ug-apply#8|-
en|Do I need an apostille on my high school diploma for Wonkwang University?|doc-wku-ug-verify|doc-wku-ug-grad|doc-wku-lang-verify
en|When do classes start at Wonkwang University Korean language center?|prog-wku-lang-apply
en|Wonkwang University dormitory fee per semester|prog-wku-ug-costs|prog-wku-lang-costs
en|How much is undergraduate tuition at Jeonju University?|prog-jj-ug-costs#0|prog-jj-ug-costs#3
en|My daughter got a scholarship at Jeonju University. What GPA does she need to keep it next semester?|prog-jj-ug-scholarship
en|How long does D-2 student visa take in Mongolia?|post-visa-kvac-jan-2027|post-visa-docs-mn
en|For D-4 visa, do I submit original documents or copies?|docs-visa-d4-1|doc-visa-d4
en|My son lives outside Ulaanbaatar. Can I apply for his visa at KVAC Mongolia instead of him?|post-visa-kvac-only-2027|docs-visa|post-visa-kvac-jan-2027
en|How recent must the bank balance certificate be for Korean visa?|rule-finance-proof-mn|doc-visa-d2-deposit|doc-visa-d4-deposit|post-visa-funds-proof|doc-jbnu-ug-bank|doc-jj-ug-bank|doc-wku
en|How long is a TOPIK score valid for university admission?|post-topik-mn-2026-results
en|2027 TOPIK Korea registration date|post-topik-2027-plan
en|What documents are required for GKS undergraduate application?|post-gks-2027-u
en|What documents do I need to bring for alien registration in Korea?|post-visa-hikorea-visit-2026|-
en|I am a D-2 student. Where do I apply for part-time work permission?|post-jobs-parttime-d2-d4
en|I think my personal information was leaked by a broker. How can I check and report it?|post-scam
en|What is the application deadline for Seoul National University?|help-programs#1
en|How do I get a T-money card for the subway in Korea?|-
`.trim().split('\n').map((s) => { const [lang, q, ...want] = s.trim().split('|'); return [lang, q, want]; });

test('같은 과정이라도 무엇을 물었는지에 맞는 줄이 첫 답이고, 어디서, 언제, 어떻게 같은 묻는 말만 겹친 줄은 앞서지 않는다', () => {
  for (const [q, lang, item, line] of [
    ['전북대 어학당 등록금 얼마예요?', 'ko', 'prog-jbnu-lang-costs', /등록금|수업료/], ['전북대 어학당 기숙사비 얼마예요?', 'ko', 'prog-jbnu-lang-costs', /기숙사/],
    ['전북대 어학당 원서 접수 언제까지예요?', 'ko', 'prog-jbnu-lang-apply', /접수/], ['전북대 어학당 면접 어떻게 봐요?', 'ko', 'prog-jbnu-lang-apply', /^면접/], ['전북대 어학당 언제 개강해요?', 'ko', 'prog-jbnu-lang-apply', /수업/],
    ['전주대 학부 합격 발표 어디서 봐요?', 'ko', 'prog-jj-ug-apply', /합격 발표/], ['원광대 학부 등록금 언제 내요?', 'ko', 'prog-wku-ug-apply', /등록금/],
    ['How much is tuition at Jeonju University?', 'en', 'prog-jj-ug-costs', /tuition/i], ['How much is the dormitory at Jeonju University?', 'en', 'prog-jj-ug-costs', /dorm/i],
    ['When do classes start at Jeonju University?', 'en', 'prog-jj-ug-apply', /classes/i]
  ]) for (const target of targets) {
    const h = first(q, lang, target);
    assert.equal(h?.item, item, `${q} (${target}): ${say(h)}`);
    assert.match(h.line, line, `${q} (${target})`);
  }
});

test('띄어 쓰지 않은 말, 사정이 섞인 긴 말, 달리 쓴 대학 이름도 같은 답에 닿는다', () => {
  for (const [item, ...qs] of [
    ['prog-wku-ug-scholarship', '원광대 장학금 조건 뭐예요?', '원광대장학금조건뭐예요', '원광 대학교 장학금 조건 알고 싶어요', 'WKU 장학금 조건', '저희 딸이 원광대에 가려고 하는데 장학금 조건 좀 알려 주세요'],
    ['prog-jj-ug-costs', '전주대 등록금 얼마예요?', '전주대등록금얼마예요', '아이가 전주대에 가고 싶어 하는데 등록금이 얼마인지 궁금해요']
  ]) for (const q of qs) assert.equal(first(q)?.item, item, `${q}: ${say(first(q))}`);
  for (const q of ['JBNU undergraduate tuition fee', 'Chonbuk National University undergraduate tuition fee']) assert.equal(first(q, 'en')?.item, 'prog-jbnu-ug-costs', q);
});

test('「D-2 말고 D-4」는 D-4 물음이고, 고른 과정과 다른 비자를 물으면 물은 비자를 따른다', () => {
  assert.match(first('D-2 말고 D-4 비자 서류 뭐예요?').item, /^docs-visa-d4/);
  for (const target of targets) assert.equal(first('D-2 비자 서류 뭐예요?', 'ko', target).item, 'docs-visa-d2', String(target));
  assert.match(first('documents for a D-4 visa, not D-2', 'en').item, /^docs-visa-d4/);
});

test('PATH에 없는 대학이나 그 대학에 없는 과정을 물으면 PATH가 다루는 과정부터 알리고 다른 대학의 줄을 섞지 않는다', () => {
  const bad = [];
  for (const [q, lang] of [['서울대학교 등록금 얼마예요?', 'ko'], ['연세대 어학당 원서 접수 언제예요?', 'ko'], ['부산대 기숙사비', 'ko'], ['전주대 어학당 등록금 얼마예요?', 'ko'], ['How much is tuition at Yonsei University?', 'en'], ['Kyungpook National University dormitory', 'en']]) for (const target of targets) {
    const r = find(q, lang, target);
    if (r.hits[0]?.item !== 'help-programs' || r.hits.some((h) => h.program)) bad.push(`${q} (${target}): ${r.hits.map((h) => h.key).join(' ')}`);
  }
  assert.deepEqual(bad, []);
});

test('대학 이름만 치면 그 과정이 어떤 과정인지 보이고, 연락처를 물으면 다른 기관의 번호를 내지 않는다', () => {
  for (const p of programs) for (const lang of ['ko', 'en']) {
    const uni = splitProgramName(p).uni[lang], same = programs.filter((x) => splitProgramName(x).uni[lang] === uni).map((x) => x.id);
    for (const q of lang === 'en' ? [uni, `${uni} phone number`, `${uni} email address`] : [uni, `${uni.slice(0, 2)}대`, `${uni} 전화번호 뭐예요?`, `${uni} 이메일 주소 알려 주세요`]) {
      const r = find(q, lang);
      assert.ok(r.hits.length > 0 && r.hits.every((h) => same.includes(h.program)), `${q}: ${r.hits.map((h) => h.key).join(' ')}`);
    }
    assert.equal(find(uni, lang).hits[0].item, `prog-${same[0]}`);
  }
});

test('언제까지인지 물으면 날짜가 먼저다: 접수가 모두 지났으면 가장 나중 차수, 서류를 물어도 서류 목록보다 마감', () => {
  const day = NOW.toISOString().slice(0, 10), end = (s) => (s.match(/\d{4}-\d{2}-\d{2}/g) || ['']).sort().at(-1);
  for (const p of programs) for (const [lang, round, ask, papers] of [['ko', /원서 접수: \d/, '원서 마감 언제예요?', '서류 언제까지 내요?'], ['en', /applications?: \d/i, 'When is the application deadline?', 'How long do I have to submit the documents?']]) {
    const rounds = items.find((it) => it.id === `prog-${p.id}-apply`).lines[lang].filter((s) => round.test(s)).map(end), last = rounds.sort().at(-1), h = first(ask, lang, p.id), d = first(papers, lang, p.id);
    assert.equal(h?.item, `prog-${p.id}-apply`, `${p.id} ${ask}: ${say(h)}`);
    assert.ok(last >= day ? end(h.line) >= day : end(h.line) === last, `${p.id} ${ask}: ${say(h)}`);
    assert.ok(d?.program === p.id && !d.papers && /\d{4}-\d{2}-\d{2}/.test(d.line), `${p.id} ${papers}: ${say(d)}`);
  }
  for (const [q, lang] of [['how long do I have to get a residence card', 'en'], ['외국인등록 며칠 안에 해야 해요?', 'ko']]) assert.match(first(q, lang).line, /90/, q);
  for (const [q, lang] of [['비자 얼마나 기다려야 해요?', 'ko'], ['How long do I have to wait for the visa?', 'en']]) assert.match(first(q, lang)?.line || '', /심사 기간|한 달|processing period|a month/, q);
});

test('대학을 고르지 않고 값을 물으면 금액이 적힌 줄이 「알 수 없다」는 줄보다 먼저이고, 고른 과정이 있으면 그 과정의 줄이 넷 안에 꼭 든다', () => {
  for (const [q, lang] of [['기숙사비 얼마예요?', 'ko'], ['How much is the dormitory?', 'en']]) assert.match(first(q, lang).line, /\d원|₩\s?\d/, q);
  // 비자에 내는 잔고증명과 대학에 내는 잔고증명은 다르다. 첫 답은 비자의 금액이고, 대학 서류에 잔고증명이 있으면 함께 보인다
  for (const p of programs) for (const [lang, q, bank] of [['ko', '잔고 증명', /잔고/], ['en', 'proof of funds', /proof of funds|bank balance/i]]) {
    const r = find(q, lang, p.id), has = items.some((it) => it.id.startsWith('doc-') && it.program === p.id && bank.test(it.title[lang]));
    assert.match(r.hits[0].item, /^rule-finance-/, `${p.id} ${q}`);
    if (has) assert.ok(r.hits.some((h) => h.program === p.id), `${p.id} ${q}: ${r.hits.map((h) => h.key).join(' ')}`);
  }
});

test('무슨 서류를 내는지 물으면 그 과정이나 비자의 서류 이름을 빠짐없이 모은 한 줄이 첫 답이고, 일부만 내는 서류는 누가 내는지로 나눈다', () => {
  const tidy = (s) => s.replace(/\s·\s/g, ', ');
  const all = [...Object.entries(PROGRAM_DOCS).filter(([id]) => programs.some((p) => p.id === id)).map(([id, d]) => [d.id, d.docs, { ko: `${nameOf(id)} 무슨 서류 내요?`, en: `What documents do I need for ${nameOf(id, 'en')}?` }]),
    ...Object.values(VISA_DOCS).map((d) => [d.id, d.docs, d.id.includes('d2') ? { ko: 'D-2 비자 서류 뭐 필요해요?', en: 'What documents do I need for a D-2 visa?' } : { ko: 'D-4 비자 서류 뭐 필요해요?', en: 'What documents do I need for a D-4 visa?' }])];
  assert.ok(all.length > 4);
  for (const [id, docs, q] of all) for (const lang of ['ko', 'en']) {
    const h = first(q[lang], lang);
    assert.equal(h?.key, `${id}#all`, `${q[lang]}: ${say(h)}`);
    const names = h.papers.flatMap((g) => g.names); // 화면은 이 묶음을 목록으로 그린다
    for (const d of docs.filter((x) => items.some((it) => it.id === `doc-${x.id}`))) assert.ok(names.includes(tidy(d.name[lang]).replace(/\.$/, '')), `${id}: ${d.name[lang]}`);
    assert.equal(h.line, h.papers.map((g) => `${g.when}: ${g.names.join(', ')}.`).join(' '));
    if (lang === 'en') assert.doesNotMatch(h.line, /[가-힣]/);
  }
  assert.match(first(`${nameOf('jbnu-ug')} 무슨 서류 내요?`).line, /^원서와 함께 대학에 내는 서류: .+\. 한국에 살고 있는 사람만 내는 서류: 외국인등록증 사본/);
  assert.ok(!find('전북대 학부 등록금 얼마예요?').hits.some((h) => h.key.endsWith('#all')), '서류를 묻지 않으면 나오지 않는다');
});

test('자료에 없는 것을 물으면 억지로 답하지 않고, 영어 답에 한글이 섞이지 않는다', () => {
  for (const [q, lang] of [['김치찌개 맛있게 끓이는 법', 'ko'], ['오늘 전주 날씨 어때요?', 'ko'], ['축구 경기 결과 알려 줘', 'ko'], ['best pizza in Jeonju', 'en'], ['how to cook bulgogi', 'en'], ['', 'ko'], ['???', 'ko']]) for (const target of targets) {
    const r = find(q, lang, target);
    assert.equal(r.hits.length, 0, `${q} (${target}): ${r.hits.map(say).join(' / ')}`);
  }
  for (const [lang, q] of ASKS.filter(([l]) => l === 'en')) for (const h of find(q, lang).hits) assert.doesNotMatch(`${h.line} ${h.title}`, /[가-힣]/, q);
});

test('화면이 보여 주는 보기 물음 넷은 어느 과정을 골라도 그 과정의 답을 첫 줄로 낸다', () => {
  for (const lang of ['ko', 'en']) for (const p of programs) {
    const t = viewText(lang), ex = [t('q.ex1', { p: nameOf(p.id, lang) }), t('q.ex2'), t('q.ex3'), t('q.ex4')], [level, money, papers, meet] = ex.map((q) => first(q, lang, p.id));
    const at = (h) => `${p.id} ${lang}: ${say(h)}`;
    assert.equal(level?.item, `prog-${p.id}`, at(level)); assert.match(level.line, /TOPIK|한국어|Korean/, at(level));
    assert.match(money?.item || '', /^rule-finance-/, at(money)); assert.ok(items.find((it) => it.id === money.item).title.ko.includes(`(${p.visa}`), at(money));
    assert.equal(papers?.program, p.id, at(papers)); assert.match(`${papers.line} ${papers.title}`, /아포스티유|[Aa]postille/, at(papers));
    assert.equal(meet?.item, `prog-${p.id}-apply`, at(meet)); assert.match(meet.line, /^(면접|Interview)/, at(meet));
  }
});

test('학생과 학부모 말투의 물음에서 첫 답이 맞는 몫이 다섯에 넷을 넘는다', (t) => {
  const keys = items.map((it) => it.id), alive = (w) => w === '-' || keys.some((id) => id.startsWith(w.split('#')[0]));
  const asked = ASKS.filter(([, , want]) => want.some(alive)), wrong = [];
  for (const [lang, q, want] of asked) {
    const h = first(q, lang);
    if (!(h ? want.some((w) => w !== '-' && h.key.startsWith(w)) : want.includes('-'))) wrong.push(`${q}\n    나온 답: ${say(h)}\n    바란 답: ${want.join(' ')}`);
  }
  t.diagnostic(`물음 ${asked.length}개 가운데 ${asked.length - wrong.length}개가 맞음`);
  assert.ok(asked.length >= 60, '자료에서 글이 많이 사라졌다. 지금 자료에 맞는 물음으로 갈아 준다');
  assert.ok(wrong.length <= asked.length / 5, `맞은 몫이 모자란다(${asked.length - wrong.length}/${asked.length})\n  ${wrong.join('\n  ')}`);
});
