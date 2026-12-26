// 물어보기의 「공식 자료에서 찾기」(evidence.mjs) 시험. 앞쪽은 셈의 원칙 하나하나를, 가운데와 맨 뒤는 학생과 학부모 말투의 물음 240개로 첫 답이 맞는 몫을 본다.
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
const uniOf = (p, lang = 'ko') => splitProgramName(p).uni[lang], otherOf = (p) => programs.find((x) => uniOf(x) !== uniOf(p));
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
ko|전북대어학당언제접수해요?|prog-jbnu-lang-apply#1|prog-jbnu-lang-apply#2
ko|전북대 학부 지원 할때 서류 뭐 내야 해요?|docs-jbnu-ug#all
ko|어학당 다니는 동안 기숙사에서 살고 싶어요. 전북대 어학당 학생도 기숙사 신청 되나요?|prog-jbnu-lang-costs#3|prog-jbnu-lang-costs#1
ko|전북대 학부 개강일|prog-jbnu-ug-apply#5
ko|원광대 학부 면접 언제 봐요?|prog-wku-ug-apply#4|prog-wku-ug-apply#3
ko|원광대 학부 지원할때 서류 무엇을 준비해야 돼요?|docs-wku-ug#all
ko|아이가 사정이 생겨서 입학 취소해야 할 것 같아요. 원광대 한국문화교육센터 등록금 환불 어떻게 받아요?|-
ko|전주대 합격 결과 어디서 봐요?|prog-jj-ug-apply#9
ko|몽골 고등학교 졸업증명서 있어요. 전주대 학부 낼 때 아포스티유 꼭 받아야 되는지 알려주세요.|doc-jj-ug-grad|docs-jj-ug#3
ko|전주대 등록금 환불 기간|-
ko|어학당 끝나고 대학교 학부 들어가려고 해요. 한국 안에서 D-4 비자를 D-2로 바꿀 수 있어요?|-
ko|비자 거절 당하면 언제 다시 신청 할 수 있어요?|-
ko|몽골 KVAC 몇 시까지 열어요?|-|post-visa-kvac-jan-2027
ko|아들 비자 심사 끝났다고 연락 왔어요. 부모가 대신 KVAC 가서 여권 찾아와도 되나요?|-
ko|통장 잔고 증명 떼고 나서 돈 바로 빼면 안돼요?|rule-finance-proof-mn|doc-visa-d2-deposit#2|doc-visa-d4-deposit#2
ko|2027토픽시험응시료얼마예요|-
ko|토픽 시험 보고 성적 나오는데 얼마나 걸려요?|post-topik-mn-2027
ko|아직 토픽 점수가 없어요. 토픽 없이도 정부 초청 장학금 GKS 학부 지원 할 수 있어요?|post-gks-2027-u
ko|GKS 장학금 받으면 매달 생활비 얼마 줘요?|post-gks-2027-u
ko|외국인등록증 발급 수수료|-
ko|유학생 방학 때는 일주일에 몇 시간 일해도 돼요?|post-jobs-parttime-d2-d4
ko|졸업하고 D-10 구직비자로 바꾸려고 해요. 통장에 돈 얼마 있어야 신청 되는지 궁금해요.|-|post-jobs-jobseeker-d10
ko|유학 브로커한테 사기 당한 것 같아요. 이거 어디에 신고 해야 돼요?|post-scam-visa-guarantee
ko|한양대학교 학부 장학금 조건 알려주세요|help-programs#1
ko|한국에서 휴대폰 개통 하려면 어느 통신사가 제일 싸요?|-
ko|전주에서 몽골 음식 파는 식당 어디 있어요?|-
en|When does Jeonbuk National University Korean language school accept applications?|prog-jbnu-lang-apply#1|prog-jbnu-lang-apply#2
en|My high school transcript is in Mongolian. Does JBNU require a Korean or English translation?|doc-jbnu-ug-transcript|docs-jbnu-ug#4|docs-jbnu-lang#2
en|Is the Wonkwang University undergraduate interview online or in person?|prog-wku-ug-apply#6
en|Can I get a tuition refund from Wonkwang University if my visa is denied?|-
en|Jeonju University undergraduate semester start date|prog-jj-ug-apply#7
en|Where do I apply for the Jeonju University dormitory after admission?|-|prog-jj-ug-costs#3
en|After finishing language school, can I change from a D-4 to a D-2 visa without leaving Korea?|-
en|Is a tuberculosis test required for a D-2 visa from Mongolia?|doc-visa-d2-tb|post-visa-docs-mn|doc-visa-d2-tuberculosis
en|I am using my father's bank balance certificate for my visa. Do I also need a family relationship certificate?|doc-visa-d2-family|doc-visa-d4-family
en|Where do I register for the 2027 TOPIK test in Mongolia?|post-topik-mn-2027|post-topik-2027-plan
en|What high school GPA is required to apply for the GKS undergraduate scholarship?|post-gks-2027-u
en|I moved to a new room near campus. How many days do I have to report my address change on HiKorea?|-
en|If I delete my account in this app, how long does it take to completely remove my data?|help-delete-account#1|-
en|How much is monthly rent for a one-room studio near Hongdae in Seoul?|-
ko|전북대 학부 2027 봄학기 1차 모집 일정|prog-jbnu-ug-apply#0|prog-jbnu-ug-apply#3|prog-jbnu-ug-apply#2
ko|원광대어학당등록금얼마예요|prog-wku-lang-costs#0|prog-wku-lang-costs#3
ko|몽골 고3 학생인데 토픽 3급 땄어요. 전주대 학부 입학 장학금 얼마나 받을 수 있나요?|prog-jj-ug-scholarship#1|prog-jj-ug-scholarship#4
ko|전북대 한국어학당 기숙사 비융이랑 식비|prog-jbnu-lang-costs#3|prog-jbnu-lang-costs#1
ko|D-4 비자 은행잔고 8000달러 유지기간|doc-visa-d4-deposit#2|rule-finance-proof-mn-d4#0
ko|딸이 이번에 원광대학교 학부에 지원하려고 합니다. 부모님 재직증명서랑 소득서류는 아포스티유 받아야 하나요?|doc-visa-d2-sponsor|-
ko|몽골토픽시험몇월에있어요|post-topik-mn-2027
ko|전주대 2차 모집 토픽 없이 지원 가능한가요|prog-jj-ug#5|prog-jj-ug#4
ko|KVAC 울란바토르 비자 접수 예약 방법|post-visa-kvac-jan-2027|post-scam-visa-guarantee
ko|한국 온 지 3개월 된 어학당 학생이에요. 지금 카페에서 아르바이트 해도 되나요?|post-jobs-parttime-d2-d4
ko|외국인등녹증 처음 만들때 필요 서류|post-visa-hikorea-visit-2026
ko|GKS 학부 장학금 몽골 대사관 전형 자격|post-gks-2027-u
ko|졸업 후 D-10 구직비자 조건|post-jobs-jobseeker-d10
ko|유학원에서 비자 100프로 보장한다면서 돈을 먼저 달라고 해요. 이거 사기인지 어떻게 확인하나요?|post-scam-visa-guarantee
ko|전북대 학부 토픽 4급 있으면 등록금 감면 몇 프로인가요|prog-jbnu-ug-scholarship#2
ko|원광대 한국문화교육센터 2027년 여름학기 신청 마감|prog-wku-lang-apply#1
ko|D2비자서류몽골은행잔고증명서|doc-visa-d2-deposit|rule-finance-proof-mn-d2#0|post-visa-funds-proof
ko|한국 토픽 105회 접수 날짜|-
ko|전주대 학부 지원할때 고등학교 성적증명서 번역공증 꼭 해야되나요? 영어로 된 거는 안되나요?|doc-jj-ug-transcript|docs-jj-ug#3
ko|전북대 어학당 4학기 등록금 총액|prog-jbnu-lang-costs#0|prog-jbnu-lang-costs#3
ko|서울대학교 학부 외국인 입학 조건|help-programs#1
ko|전북대 대학원 석사 장학금 신청 방법|help-programs#1
ko|전주에서 외국인 학생 싸게 갈수있는 병원|-
ko|원광대 근처 원룸 보증금 싼 방 구하는 법|-
ko|D-2 비자 만료 한달 전인데 연장 서류 뭐 필요해요|-
en|JBNU undergrad fall semester tuition fee|prog-jbnu-ug-costs#0|prog-jbnu-ug-costs#3
en|how much money need in bank account for D-2 visa|rule-finance-d2-local#0|rule-finance-d2-metro#0|doc-visa-d2-deposit#3
en|I am high school student in Ulaanbaatar. Can I apply Wonkwang university with TOPIK 2?|prog-wku-ug#5|prog-wku-ug#4
en|kvac mongolia visa processing time how many days|post-visa-kvac-jan-2027|post-visa-docs-mn
en|Jeonju university application fee and deadline 2027 spring|docs-jj-ug#1|prog-jj-ug-apply#2|prog-jj-ug-apply#3
en|GKS scholarship monthly allowance how much|post-gks-2027-u
en|Wonkwang Korean language center admission documents list|docs-wku-lang#all
en|part time job max hours for D-2 student|post-jobs-parttime-d2-d4
en|how to register TOPIK exam in Ulaanbaatar|post-topik-mn-2027
en|My friend say agency can make fake bank statement for visa. Is it dangerous?|post-visa-kvac-only-2027|post-scam-agency-registration|post-scam-visa-guarantee
en|how long take to get ARC card after apply|-
en|D-10 visa after graduate how many months can stay|post-jobs-jobseeker-d10
en|how to use korean bank app for foreigner|-
en|Yonsei university korean language program tuition|help-programs#1
en|Wonkwang university master degree admission schedule|help-programs#1
ko|전북대 2027년 1학기 외국인 2차 모집 언제 시작해요?|prog-jbnu-ug-apply#1|prog-jbnu-lang-apply#1|prog-jbnu-ug-apply#2
ko|전북대 어학당 1년 학비|prog-jbnu-lang-costs#0
ko|저는 지금 토픽 2급밖에 없고 3급 시험을 기다리고 있어요. 원광대 학부 지원할 때 토픽 2급으로도 되나요?|prog-wku-ug#5|prog-wku-ug#4
ko|원광대어학당입학서류뭐필요해요|docs-wku-lang#all
ko|전주대 토픽 4급 이면 장학금 얼만큼 밭을수 있어요?|prog-jj-ug-scholarship#2|prog-jj-ug-scholarship#4
ko|전주대 외국인 면접 온라인으로 봐요?|prog-jj-ug-apply#8|doc-jj-ug-video
ko|전북대 합격 발표 나고 등록금 내는 기간이 며칠이에요?|prog-jbnu-ug-apply#8|prog-jbnu-lang-apply#3|prog-jbnu-lang-apply#4
ko|등록금 냈는데 표준입학허가서 언재 나와요|prog-jbnu-ug-apply#9|prog-jbnu-lang-apply#8|prog-wku-ug-apply#9|prog-wku-ug-apply#3|prog-wku-ug-apply#4|prog-wku-lang-apply#5|prog-jj-ug-apply#11
ko|아이가 올해 가을학기에 한국 대학교에 가려고 합니다. 몽골에서 D-2 비자 신청할 때 부모 소득 서류는 무엇을 준비해야 하나요?|doc-visa-d2-sponsor
ko|D-4 어학연수 비자 은행 잔고는 왜 몇 달 전에 미리 넣어둬야 하나요?|doc-visa-d4-deposit#2|rule-finance-proof-mn-d4#0
ko|울란바토르 KVAC 예약 방법|post-visa-kvac-jan-2027|post-scam-visa-guarantee
ko|비자 신청했는데 결과 어디서 확인해요?|post-visa-kvac-jan-2027
ko|몽골에서 10월에 보는 토픽 시험 접수 언제 해요?|post-topik-mn-2027
ko|한국토픽성적발표몇시에나와요|post-topik-110-kr-apply
ko|고등학교 성적이 85점 정도인데 GKS 학부 장학금 지원해도 되나요?|post-gks-2027-u
ko|한국 입국하고 외국인등록중 몇일 안에 만들어야 되요?|post-visa-hikorea-visit-2026
ko|하이코리아 방문예약 하는법|post-visa-hikorea-visit-2026
ko|어학당 온 지 이제 3개월 됐고 생활비가 조금 부족합니다. 지금 바로 카페 아르바이트 허가 받을 수 있나요?|post-jobs-parttime-d2-d4
ko|학부 졸업하고 구직 비자 D-10으로 바꾸려면 뭐가 필요해요?|post-jobs-jobseeker-d10
ko|유학원이 여권이랑 통장 비밀번호 달라고 하는데 왜 주면 안 돼요?|post-scam
ko|이 앱 탈퇴하면 내 저장한 자료 다 지워지나요?|help-delete-account
ko|전북대 대학원 석사 과정 모집 일정 알려주세요|help-programs#1
ko|전주 학교 근처 원룸 보증금 싸게 구하는 방법|-
ko|유학생 감기 걸려서 병원 가면 보험 적용 되나요?|-
ko|D-2 비자 만료 한 달 남았는데 연장 서류 뭐예요?|-
en|JBNU undergraduate application documents list|docs-jbnu-ug#all
en|Wonkwang university korean language center fall semester tuition how much?|prog-wku-lang-costs#0|prog-wku-lang-costs#3
en|If I get TOPIK level 3, can I get scholarship in Jeonju University?|prog-jj-ug-scholarship#1|prog-jj-ug-scholarship#4
en|When does JBNU language school send certificate of admission after pay tuition?|prog-jbnu-lang-apply#8
en|I forgot my password how to login this app again?|help-sign-in
en|Why D-2 visa bank balance need to freeze in Mongolia bank?|doc-visa-d2-deposit|rule-finance-proof-mn-d2#0
en|I want to apply D-4 visa in Ulaanbaatar KVAC. Do I need apostille for high school diploma?|doc-visa-d4-school#2|doc-visa-d4-school#3|post-visa-docs-mn
en|TOPIK 2027 schedule in Mongolia and score release date|post-topik-mn-2027
en|GKS undergraduate scholarship age limit and GPA requirement|post-gks-2027-u
en|How to book HiKorea appointment for ARC card?|post-visa-hikorea-visit-2026
en|I am D-2 student first semester in Korea. Can I work part time job 20 hours?|post-jobs-parttime-d2-d4
en|After graduate university how to change D-2 to D-10 visa?|post-jobs-jobseeker-d10
en|Agency ask me to send my ID card photo on Facebook, is it scam?|post-scam
en|Seoul National University undergraduate tuition fee for Mongolian student|help-programs#1
en|How to buy Korean SIM card with passport before ARC?|-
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
    assert.ok(last >= day ? end(h.line) >= day : h.line.includes(last.slice(5)), `${p.id} ${ask}: ${say(h)}`);
    assert.ok(d?.program === p.id && !d.papers && /\d{4}-\d{2}-\d{2}/.test(d.line), `${p.id} ${papers}: ${say(d)}`);
  }
  for (const [q, lang] of [['how long do I have to get a residence card', 'en'], ['외국인등록 며칠 안에 해야 해요?', 'ko']]) assert.match(first(q, lang).line, /90/, q);
  for (const [q, lang] of [['비자 얼마나 기다려야 해요?', 'ko'], ['How long do I have to wait for the visa?', 'en']]) assert.match(first(q, lang)?.line || '', /심사 기간|한 달|processing period|a month/, q);
});

test('접수와 등록금 날짜가 모두 지난 뒤에도 날짜를 물으면 날짜가 적힌 줄이 먼저다', () => {
  const later = new Date(NOW.getTime() + 60 * 86400000), alive = buildAskSources(later).items.map((it) => it.id), bad = [];
  for (const p of programs.filter((x) => alive.includes(`prog-${x.id}-apply`))) for (const [q, lang] of [[`${nameOf(p.id)} 원서 접수 언제예요?`, 'ko'], [`${nameOf(p.id)} 등록금 언제 내요?`, 'ko'], [`${nameOf(p.id)} 서류 언제까지 내요?`, 'ko'], [`When is the application deadline for ${nameOf(p.id, 'en')}?`, 'en']]) {
    const h = findEvidence(q, { lang, programs, rules, now: later }).hits[0];
    if (!/\d{4}-\d{2}|\d월 (\d|초|중순|말)/.test(h?.line || '')) bad.push(`${q}: ${say(h)}`);
  }
  assert.deepEqual(bad, []);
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

// 여기부터는 콕 집어 물은 것(차수, 회차, 학기, 급수, 지역, 학생)을 지키는지 본다. 바랄 줄은 자료에서 읽어 정하므로 자료가 바뀌어도 그대로 돈다
const rowsOf = (id, lang = 'ko') => (items.find((it) => it.id === id)?.lines[lang] || []).map((s) => s.replace(/\s·\s/g, ', '));
/** 물음마다 어긋난 것을 모아 한 번에 보인다. rows: [물음, 말, 고른 과정, 첫 답과 모든 답이 맞는지 보는 식] */
const wrongOf = (rows) => rows.flatMap(([q, lang, target, ok]) => { const { hits } = find(q, lang, target); return ok(hits[0] || null, hits) ? [] : [`${q} (${target}): ${hits.map(say).join(' / ') || '답 없음'}`]; });

test('몇 차, 몇 회인지 콕 집어 물으면 그 차수의 줄이 첫 답이고, 자료에 없는 회차를 물으면 다른 회차의 날짜를 내지 않는다', () => {
  const rows = [];
  for (const p of programs) for (const [lang, head, event, ask] of [
    ['ko', /^(\d)차에 원서를 낸 뒤: /, /합격 발표 \d/, (n) => `${nameOf(p.id)} ${n}차 합격 발표 언제예요?`],
    ['en', /^After applying in round (\d): /, /results \d/, (n) => `When are the round ${n} results for ${nameOf(p.id, 'en')}?`]
  ]) for (const s of rowsOf(`prog-${p.id}-apply`, lang)) { const n = s.match(head)?.[1]; if (n && event.test(s)) rows.push([ask(n), lang, null, (h) => h?.line === s]); }
  assert.ok(rows.length > 6, '차수마다 적은 줄이 자료에서 사라졌다');
  const rounds = [...new Set(items.filter((it) => it.id.startsWith('post-topik')).flatMap((it) => it.lines.ko.join(' ').match(/제(1\d\d)회/g) || []).map((s) => s.match(/\d+/)[0]))];
  for (const n of rounds) rows.push([`토픽 ${n}회 언제예요?`, 'ko', null, (h) => `${h?.line} ${h?.title}`.includes(n)], [`TOPIK round ${n} dates`, 'en', null, (h) => `${h?.line} ${h?.title}`.includes(n)]);
  if (rounds.length) rows.push([`토픽 ${Math.max(...rounds) + 40}회 접수 언제예요?`, 'ko', null, (h) => !h], [`TOPIK round ${Math.max(...rounds) + 40} registration dates`, 'en', null, (h) => !h]);
  assert.deepEqual(wrongOf(rows), []);
});

test('한 해 금액과 한 학기 금액, 수도권과 비수도권의 잔고를 가른다', () => {
  const rows = [], won = /학기[^.]{0,8} [\d,]+원/, half = /₩[\d,]+ (per semester|per term|for the first semester)/;
  for (const p of programs) {
    rows.push([`${nameOf(p.id)} 등록금 일 년에 얼마예요?`, 'ko', null, (h) => /^한 해 (등록금|수업료): /.test(h?.line)], [`${nameOf(p.id, 'en')} tuition per year`, 'en', null, (h) => /^Tuition per year: /.test(h?.line)]);
    if (rowsOf(`prog-${p.id}-costs`).some((s) => won.test(s))) rows.push([`${nameOf(p.id)} 한 학기 등록금 얼마예요?`, 'ko', null, (h) => won.test(h?.line)]);
    if (rowsOf(`prog-${p.id}-costs`, 'en').some((s) => half.test(s))) rows.push([`${nameOf(p.id, 'en')} tuition per semester`, 'en', null, (h) => half.test(h?.line)]);
  }
  for (const visa of ['D-2', 'D-4']) for (const [area, ko, en] of [['metro', '수도권', 'in the Seoul area'], ['local', '비수도권', 'outside the Seoul area'], ['local', '수도권이 아닌', 'not in the capital region']]) for (const target of targets) {
    const want = (h) => h?.item === `rule-finance-${visa.toLowerCase().replace('-', '')}-${area}`;
    rows.push([`${ko} 대학 ${visa} 비자 잔고 얼마 있어야 해요?`, 'ko', target, want], [`bank balance for a ${visa} visa ${en}`, 'en', target, want]);
  }
  assert.deepEqual(wrongOf(rows), []);
});

test('급수를 대고 장학금을 물으면 그 급수가 받는 것 가운데 가장 높은 줄이나 모두 모은 줄이 첫 답이다', () => {
  const rows = [];
  for (const p of programs) for (const [lang, at, ask] of [
    ['ko', /^TOPIK (\d)급 이상 기준/, (n) => `토픽 ${n}급인데 ${nameOf(p.id)} 장학금 얼마예요?`], ['en', /with TOPIK level (\d) or higher, the/, (n) => `I have TOPIK level ${n}. How much scholarship at ${nameOf(p.id, 'en')}?`],
    ['ko', /^TOPIK (\d)급 이상 기준/, (n) => `전에는 토픽 1급이었어요. ${nameOf(p.id)} ${n}급 장학금 얼마예요?`], ['en', /with TOPIK level (\d) or higher, the/, (n) => `I had TOPIK level 1. How much is the TOPIK level ${n} scholarship at ${nameOf(p.id, 'en')}?`]
  ]) {
    const of = (s) => Number(s?.match(at)?.[1] || 0), levels = rowsOf(`prog-${p.id}-scholarship`, lang).map(of).filter(Boolean);
    if (levels.length) for (const n of [3, 4, 5, 6]) rows.push([ask(n), lang, null, (h) => h?.program === p.id && (!of(h.line) || of(h.line) === Math.max(0, ...levels.filter((l) => l <= n)))]);
  }
  assert.ok(rows.length > 10, '급수마다 적은 장학금 줄이 자료에서 사라졌다');
  assert.deepEqual(wrongOf(rows), []);
});

test('어학연수생인지 학위과정 학생인지 말하면 그 학생을 두고 쓴 줄이 첫 답이다', () => {
  const rows = [], post = rowsOf('post-jobs-parttime-d2-d4'), en = rowsOf('post-jobs-parttime-d2-d4', 'en');
  for (const [s, lang, qs] of [
    [post.find((x) => /^어학연수생은/.test(x)), 'ko', ['어학당 다니는데 알바 몇 시간 할 수 있어요?', '한국 온 지 3개월 된 어학당 학생이에요. 지금 카페에서 아르바이트 해도 되나요?', 'D-4 학생 알바 시간']],
    [post.find((x) => /^학위과정 학생은/.test(x)), 'ko', ['학부생인데 알바 몇 시간 할 수 있어요?', '대학교 다니면서 아르바이트 몇 시간까지 돼요?']],
    [en.find((x) => /^Language trainees/.test(x)), 'en', ['language school student part-time job hours']],
    [en.find((x) => /^Degree students/.test(x)), 'en', ['How many hours can undergraduate students work?', 'I am D-2 student first semester in Korea. Can I work part time job 20 hours?']]
  ]) if (s) for (const q of qs) rows.push([q, lang, null, (h) => h?.line === s]);
  assert.deepEqual(wrongOf(rows), []);
});

test('자료에 없는 입학 학기를 물으면 다른 학기의 접수 날짜 대신 그 과정의 자료가 어느 입학의 것인지 먼저 보인다', () => {
  assert.deepEqual(wrongOf(programs.map((p) => {
    const own = [...rowsOf(`prog-${p.id}`), ...rowsOf(`prog-${p.id}-apply`)].some((s) => /가을학기|9월 입학/.test(s));
    return [`${nameOf(p.id)} 가을학기 원서 접수 언제예요?`, 'ko', null, (h) => (own ? h?.item === `prog-${p.id}-apply` : h?.key === `prog-${p.id}#1`)];
  })), []);
});

test('대학 이름을 줄여 쓰거나 대학원, 편입을 물어도 PATH에 없는 것이면 없다고 먼저 말하고, 대학 이름이 아닌 말은 대학으로 읽지 않는다', () => {
  const none = (h, hits) => h?.item === 'help-programs' && !hits.some((x) => x.program), some = (h) => h?.item !== 'help-programs';
  assert.deepEqual(wrongOf([
    ...['고려대 등록금 얼마예요', '전주교대 원서 언제 받아요', '한국외대 한국어과정 있어요?', '홍대 미술 전공 등록금', '서울대학교 입학 서류', '전북대 대학원 원서 접수', '원광대 편입 서류', '전북대 학부 편입 등록금 얼마예요?', '원광대 학부 교환학생 원서 접수 언제예요?', '학부 졸업하고 전북대 대학원 가고 싶어요 접수 언제예요?', '전북대 말고 부산대 학부 모집 일정이랑 토픽 조건 알려주세요', '석사 과정 등록금 얼마예요'].map((q) => [q, 'ko', null, none]),
    ...['yonsei university language school fee', 'Does Kyung Hee University give scholarships?', 'Woosuk University dormitory', 'documents for Korea University', 'Jeonbuk National University master program application', 'transfer admission Jeonju University', 'Undergraduate exchange student tuition Jeonju University', 'I finished bachelor in Mongolia, when is the JBNU master degree application?', 'graduate school tuition'].map((q) => [q, 'en', null, none]),
    ...['우리 대학교 기숙사비 얼마예요', '몽골국립대학교 졸업했는데 졸업증명서 아포스티유 받아야 해요?', '대사관에서 받은 병원 목록 어디 있어요', '비자 신청 시간대 예약 돼요?', '우대 사항 있어요?', '상대평가 성적도 돼요?'].map((q) => [q, 'ko', null, some]),
    ...['Is my high school diploma from Mongolian National University of Education ok?', 'Which University has the cheapest tuition?'].map((q) => [q, 'en', null, some]),
    ...['JBNU 학부 등록금', 'Jeonbuk National University 학부 등록금', 'Chonbuk National University 학부 등록금', '전북 대학교 학부 등록금'].map((q) => [q, 'ko', null, (h) => h?.item === 'prog-jbnu-ug-costs']),
    ...programs.flatMap((p) => [`${uniOf(p)} tuition fee`, `${uniOf(p).slice(0, 2)}대 dormitory fee`].map((q) => [q, 'en', null, (h) => Boolean(h?.program) && uniOf(programs.find((x) => x.id === h.program)) === uniOf(p)]))
  ]), []);
});

test('금액, 시각, 몇 시간을 물으면 그 값이 있는 줄만 답이 된다', () => {
  const each = (re) => (h, hits) => hits.every((x) => re.test(x.line)), won = /\d원|\d ?%|무료|알 수 없|적지 않|없어요/, fee = /₩\s?\d|\d ?%|\bfree\b|not known|not listed/i;
  assert.deepEqual(wrongOf([
    ...['전주대 기숙사비 얼마예요?', '비자 수수료 얼마예요?', '토픽 응시료 얼마예요?', '외국인등록증 발급 수수료'].map((q) => [q, 'ko', null, each(won)]),
    ...['How much is the visa fee?', 'TOPIK test fee', 'How much is the dormitory at Jeonju University?'].map((q) => [q, 'en', null, each(fee)]),
    ['비자센터 몇 시까지 열어요?', 'ko', null, each(/\d{1,2}:\d{2}|\d시/)], ['아르바이트 몇 시간까지 할 수 있어요?', 'ko', null, each(/\d+\s?시간/)], ['How many hours can I work?', 'en', null, each(/\d+ (weekday )?hours?/)]
  ]), []);
});

test('서류 하나를 콕 집어 묻거나 만드는 법을 물으면 서류 목록이나 사본 줄로 답하지 않고, 단계만 말하면 그 단계의 목록이 나온다', () => {
  const notList = (h) => Boolean(h) && !h.papers;
  assert.deepEqual(wrongOf([
    ['여권 사본 몇 장 내요?', 'ko', null, notList], ['비자 서류 번역 꼭 해야 돼요?', 'ko', null, notList], ['Do documents need an apostille?', 'en', null, notList],
    ['외국인등록증 어떻게 만들어요?', 'ko', null, (h, hits) => hits.every((x) => !/^서류: .*사본/.test(x.line))],
    ['어학당 서류 뭐 필요해요?', 'ko', null, (h) => /^docs-.+-lang#all$/.test(h?.key)], ['what docs do I need for JBNU undergraduate?', 'en', null, (h) => h?.key === 'docs-jbnu-ug#all']
  ]), []);
});

test('확인한 지 오래되어 근거에서 빠진 서류도 목록에서는 이름이 빠지지 않는다', () => {
  const at = (n, q) => { const now = new Date(NOW.getTime() + n * 86400000); return findEvidence(q, { lang: 'ko', programs, rules, now }).hits[0]?.papers?.flatMap((g) => g.names).sort().join(', '); };
  for (const q of ['D-2 비자 서류 뭐예요?', 'D-4 비자 서류 뭐예요?']) {
    const whole = at(0, q);
    assert.ok(whole?.length > 40, q);
    for (let n = 2; n < 100; n += 3) { const names = at(n, q); assert.ok(names === undefined || names === whole, `${n}일 뒤 ${q}: ${names}`); }
  }
});

test('다른 비자나 비자 연장, 변경을 물으면 D-2와 D-4를 새로 받는 서류와 잔고로 답하지 않는다', () => {
  const none = (h, hits) => hits.every((x) => !/^(docs?-visa-|rule-finance-)/.test(x.item));
  assert.deepEqual(wrongOf(targets.flatMap((target) => [
    ...['관광비자 서류 뭐예요?', 'C-3 비자 통장 잔고 얼마예요?', '부모님 방문 비자 서류', 'D-2 비자 연장 서류 뭐 내요?', '비자 만료 한 달 남았는데 갱신 서류 뭐예요?', '어학당 비자에서 유학 비자로 바꾸려면 서류 뭐 내요?'].map((q) => [q, 'ko', target, none]),
    ...['documents for a tourist visa', 'How do I extend my D-4 visa?', 'change my visa from D-4 to D-2'].map((q) => [q, 'en', target, none])
  ])), []);
});

test('앞에 적은 사정이 길어도 묻는 문장의 답은 그대로이고, 휴대폰 자판의 둥근 따옴표도 같은 글자로 읽는다', () => {
  for (const [side, q, lang] of [
    ['토픽 3급이에요. 부모님이 통장을 걱정하세요.', '전북대 어학당 등록금 얼마예요?', 'ko'], ['안녕하세요. 저는 24살이고 몽골에서 고등학교를 졸업했어요.', '전주대 학부 기숙사비 얼마예요?', 'ko'],
    ['Hello! I have TOPIK level 3 and my parents worry about money.', 'How much is tuition at Jeonju University?', 'en'], ['I finished high school in Ulaanbaatar.', 'When does Wonkwang University undergraduate start classes?', 'en']
  ]) assert.equal(first(`${side} ${q}`, lang)?.key, first(q, lang)?.key, `${side} ${q}`);
  for (const q of ["I don't have TOPIK. Can I apply to Jeonju University?", "I can't log in", "What's the D-4 visa bank balance?"]) {
    assert.ok(first(q, 'en'), q);
    assert.equal(first(q.replaceAll("'", '’'), 'en')?.key, first(q, 'en').key, q);
  }
});

test('묻는 말에 적은 대학, 비자, 차수가 앞에 적은 사정보다 먼저다', () => {
  const same = (side, q, lang = 'ko') => { const want = first(q, lang)?.key; return [`${side} ${q}`, lang, null, (h) => Boolean(want) && h?.key === want]; }, rows = [];
  for (const p of programs) {
    const o = otherOf(p), ko = nameOf(p.id), en = nameOf(p.id, 'en');
    rows.push(same(`${uniOf(o)}에 합격했어요.`, `${ko} 등록금 얼마예요?`), same(`${uniOf(o)}에 떨어졌어요`, `${ko} 등록금 얼마예요`), same(`${uniOf(o)} 1차 붙었어요.`, `${ko} 합격 발표 언제예요?`), same(`${uniOf(o)} 지원했어요.`, `${ko} 서류 뭐 내요?`));
    rows.push(same(`I applied to ${uniOf(o, 'en')}.`, `How much is tuition at ${en}?`, 'en'), same(`I passed round 1 at ${uniOf(o, 'en')}.`, `When are the results for ${en}?`, 'en'));
  }
  const visa = (id) => (h) => Boolean(h?.item.startsWith(`docs-visa-${id}`)), none = (h, hits) => hits.every((x) => !/^(docs?-visa-|rule-finance-)/.test(x.item));
  for (const target of targets) {
    for (const [q, id] of [['어학당 다녀요. D-2 비자 신청 서류', 'd2'], ['D-4 비자 있어요. D-2 비자 서류 뭐 준비해요?', 'd2'], ['지금 D-2예요. D-4 비자 서류 뭐 내요?', 'd4'], ['학부생이에요. D-4 비자 신청 서류', 'd4']]) rows.push([q, 'ko', target, visa(id)]);
    for (const [q, id] of [['I study at a language institute. What documents do I need for a D-2 visa?', 'd2'], ['My visa is D-2. What documents do I need for D-4?', 'd4']]) rows.push([q, 'en', target, visa(id)]);
    rows.push(...['D-2예요. C-3 비자 잔고 얼마예요?', 'D-2 유학생이에요. 부모님 방문 비자 서류 뭐예요?', 'D-2 비자 있어요. E-7 비자 서류 뭐예요?'].map((q) => [q, 'ko', target, none]), ['I have a D-2 visa. How much bank balance for a C-3 visa?', 'en', target, none]);
  }
  assert.deepEqual(wrongOf(rows), []);
});

test('상관없는 사정을 한 문장 앞에 붙여도 맞던 첫 답은 거의 모두 그대로 맞는다', (t) => {
  const sides = {
    ko: ['서울대 떨어졌어요.', 'GKS 떨어졌어요.', '서류는 다 냈어요.', '작년에 비자 연장했어요.', '1차에 떨어졌어요.', '2026년 9월에 한국 왔어요.'],
    en: ['I failed Seoul National University.', 'I was rejected by GKS.', 'I already submitted my documents.', 'I extended my visa last year.', 'I was rejected in round 1.', 'I came to Korea in September 2026.']
  }, right = (h, want) => (h ? want.some((w) => w !== '-' && h.key.startsWith(w)) : want.includes('-')), wrong = [];
  let asked = 0;
  ASKS.forEach(([lang, q, want], i) => {
    if (!right(first(q, lang), want)) return;
    for (const side of sides[lang].filter((_, n) => (i + n) % 3 === 0)) { const h = first(`${side} ${q}`, lang); asked += 1; if (!right(h, want)) wrong.push(`${side} ${q}: ${say(h)}`); }
  });
  t.diagnostic(`사정을 붙인 물음 ${asked}개 가운데 ${wrong.length}개가 달라짐`);
  assert.ok(wrong.length <= asked / 40, `${wrong.length}/${asked}\n  ${wrong.join('\n  ')}`);
});

const DAY = /\d{4}-\d\d-\d\d|\d월 \d|(January|February|March|April|May|June|July|August|September|October|November|December) \d/;

test('자료에 없는 차수, 회차, 입학 연도를 물으면 다른 차수나 다른 해의 날짜를 답으로 내지 않는다', () => {
  const rows = [];
  for (const p of programs) {
    const rounds = rowsOf(`prog-${p.id}-apply`).map((s) => Number(s.match(/^(\d)차 원서 접수: /)?.[1] || 0)), n = Math.max(0, ...rounds) + 1;
    if (n > 1) rows.push(...['합격 발표', '면접'].map((e) => [`${nameOf(p.id)} ${n}차 ${e} 언제예요?`, 'ko', null, (h) => !h || !DAY.test(h.line) || !/\d차/.test(h.line)]), [`When are the round ${n} results for ${nameOf(p.id, 'en')}?`, 'en', null, (h) => !h || !DAY.test(h.line) || !/round \d/i.test(h.line)]);
    const year = Number(rowsOf(`prog-${p.id}`).join(' ').match(/(20\d\d)년 (3월|9월|봄학기|가을학기)/)?.[1] || 0) + 1;
    if (year > 1) rows.push(...[`${nameOf(p.id)} ${year}년 3월 입학 원서 접수 언제예요?`, `${nameOf(p.id)} ${year}년 봄학기 지원 마감일`].map((q) => [q, 'ko', null, (h) => !h?.program || !/접수/.test(h.line) || !DAY.test(h.line)]));
  }
  const plan = rowsOf('post-topik-2027-plan').join(' '), ibt = plan.match(/IBT가 제(\d+)회부터 제(\d+)회까지/);
  if (ibt) for (let n = Number(ibt[1]); n <= Number(ibt[2]) + 1; n++) rows.push([`IBT ${n}회 시험 언제예요?`, 'ko', null, (h) => !h || !DAY.test(h.line) || h.line.includes(`제${n}회`)], [`TOPIK IBT round ${n} results`, 'en', null, (h) => !h || !DAY.test(h.line) || new RegExp(`round ${n}\\b`).test(h.line)]);
  // 몽골과 한국은 접수일이 다르다
  for (const n of ['111', '112', '114', '115'].filter((x) => plan.includes('제110회'))) rows.push([`한국에서 보는 토픽 ${n}회 접수 언제예요?`, 'ko', null, (h) => !h || !DAY.test(h.line) || (h.line.includes(n) && /한국/.test(h.line))]);
  assert.deepEqual(wrongOf(rows), []);
});

test('다음 면접이나 다음 발표를 물으면 아직 지나지 않은 날짜 가운데 가장 이른 줄이 첫 답이다', () => {
  const today = new Date(NOW.getTime() + 9 * 3600000).toISOString().slice(0, 10), rows = [];
  for (const p of programs) for (const [lang, head, event, ask] of [
    ['ko', /원서를 낸 뒤: /, '면접', () => `${nameOf(p.id)} 다음 면접 언제예요?`], ['ko', /원서를 낸 뒤: /, '합격 발표', () => `${nameOf(p.id)} 다음 합격 발표 언제예요?`],
    ['en', /^After applying/, 'interview', () => `When is the next interview at ${nameOf(p.id, 'en')}?`], ['en', /^After applying/, 'results', () => `When are the next results for ${nameOf(p.id, 'en')}?`]
  ]) {
    const day = (s) => s.match(new RegExp(`${event} [\\d-]+(?:(?:부터| to) ([\\d-]+))?`))?.[0].match(/\d{4}-\d\d-\d\d/g)?.at(-1) || '';
    const next = rowsOf(`prog-${p.id}-apply`, lang).filter((s) => head.test(s) && day(s) >= today).sort((a, b) => day(a).localeCompare(day(b)))[0];
    if (next) rows.push([ask(), lang, null, (h) => h?.line === next]);
  }
  assert.deepEqual(wrongOf(rows), []);
});

test('면접, 발표, 등록금 날짜가 모두 지난 뒤에 물으면 나중 차수의 줄이 먼저고, 차수를 콕 집으면 그 차수의 줄이 첫 답이다', () => {
  const wrong = []; let seen = 0;
  for (const p of programs) for (const [lang, asks] of [['ko', [['면접', '면접 언제예요?', '1차 면접 언제였어요?'], ['합격 발표', '합격 발표 언제예요?', '1차 합격 발표 언제였어요?'], ['등록금', '등록금 언제 내요?', '1차 등록금 언제 내요?']]],
    ['en', [['interview', 'When is the interview?', 'When was the round 1 interview?'], ['results', 'When do results come out?', 'When did round 1 results come out?'], ['tuition', 'When is tuition due?', 'When is round 1 tuition due?']]]]) for (const [thing, q, one] of asks) {
    const told = rowsOf(`prog-${p.id}-apply`, lang).filter((s) => /^(\d차에 원서를 낸 뒤|After applying in round \d): /.test(s)).flatMap((s) => { const day = s.split(', ').map((x) => x.replace(/^.*: /, '')).find((x) => x.startsWith(thing))?.match(/\d{4}-\d\d-\d\d/g)?.at(-1); return day ? [[day, s]] : []; });
    if (told.length < 2) continue;
    const [day, last] = [...told].sort().at(-1), now = new Date(Date.parse(`${day}T12:00:00+09:00`) + 864e5);
    for (const [ask, want] of [[q, last], [one, told[0][1]]]) {
      const { hits } = findEvidence(ask, { lang, programs, rules, target: p.id, now });
      if (!hits.length) continue; // 확인한 지 오래되어 근거에서 빠졌다
      seen++;
      if (hits[0].line !== want) wrong.push(`${p.id} ${ask} (${day} 다음 날): ${say(hits[0])}`);
    }
  }
  assert.ok(seen > 10, `${seen}`);
  assert.deepEqual(wrong, []);
});

test('서류 기한, 서류 보낼 곳, 원서 접수 비용, 계열을 물으면 그 값이 적힌 줄이 첫 답이다', () => {
  const rows = [];
  for (const p of programs) {
    const ko = nameOf(p.id), docs = rowsOf(`docs-${p.id}`), costs = rowsOf(`prog-${p.id}-costs`), send = docs.find((s) => /^서류 보낼 곳: /.test(s)), mail = rowsOf(`docs-${p.id}`, 'en').find((s) => /^Send documents to: /.test(s));
    if (send) rows.push(...['서류 보낼 주소', '서류 어디로 보내요?', '원서 서류 우편으로 어느 주소로 부쳐요?'].map((q) => [`${ko} ${q}`, 'ko', null, (h) => h?.line === send]));
    if (mail) rows.push([`${nameOf(p.id, 'en')} mailing address for documents`, 'en', null, (h) => h?.line === mail]);
    for (const s of docs) { const n = s.match(/^(\d)차 서류 [^:]*(마감|기한)/)?.[1]; if (n) rows.push(...['서류 제출 기한', '서류 언제까지 내요?'].map((q) => [`${ko} ${n}차 ${q}`, 'ko', null, (h) => h?.line === s])); }
    if ([...docs, ...costs].some((s) => /전형료[^.]*\d원/.test(s))) rows.push(...['원서 접수 비용 얼마예요?', '원서 접수비'].map((q) => [`${ko} ${q}`, 'ko', null, (h) => /전형료[^.]*\d원/.test(h?.line)]));
    const field = costs.find((s) => /공학|공과/.test(s));
    if (field) rows.push(...['공대', '의대', '간호학과'].map((f) => [`${ko} ${f} 등록금 얼마예요?`, 'ko', null, (h) => h?.line === field]), [`${ko} 공대 토픽 6급 장학금 얼마예요?`, 'ko', null, (h) => !h || !/기준으로 계산한/.test(h.line)]);
  }
  const papers = rowsOf('post-gks-2027-u-university-round2').find((s) => /졸업 서류 제출 마감: /.test(s));
  if (papers) rows.push(['GKS 대학 전형 졸업증명서 제출 마감', 'ko', null, (h) => h?.item === 'post-gks-2027-u-university-round2' && /졸업/.test(h.line)]);
  assert.deepEqual(wrongOf(rows), []);
});

test('마침표나 물음표 없이 이어 쓴 물음도 묻는 자리를 찾고, 어학당 신입생과 비자 번호는 그 과정으로 읽는다', () => {
  const at = (item) => (h) => Boolean(h?.item.startsWith(item)), rows = [];
  for (const p of programs) {
    const visa = p.level === 'language' ? 'D-4' : 'D-2', open = rowsOf(`prog-${p.id}-apply`)[0];
    rows.push([`등록금 얼마예요 ${nameOf(p.id)}?`, 'ko', null, at(`prog-${p.id}-costs`)], [`저는 고등학교 졸업했어요 ${nameOf(p.id)} 가고 싶어요 등록금 얼마예요`, 'ko', null, at(`prog-${p.id}-costs`)], [`I finished high school in Mongolia how much is tuition at ${nameOf(p.id, 'en')}`, 'en', null, at(`prog-${p.id}-costs`)]);
    for (const target of targets) rows.push([`${uniOf(p)} ${visa} 등록금 얼마예요?`, 'ko', target, at(`prog-${p.id}-costs`)], [`${nameOf(p.id)} 신입생 등록금 얼마예요?`, 'ko', target, at(`prog-${p.id}-costs`)]);
    if (open) rows.push([`${nameOf(p.id)} 아직 지원할 수 있어요?`, 'ko', null, at(`prog-${p.id}-apply`)], [`Can I still apply to ${nameOf(p.id, 'en')}?`, 'en', null, at(`prog-${p.id}-apply`)]);
  }
  rows.push(['전북대 학부 면접은 온라인으로 해요 아니면 한국 가서 해요?', 'ko', null, at('prog-jbnu-ug-apply')], ['전북대 기숙사비 얼마예요 한학기?', 'ko', null, at('prog-jbnu-ug-costs')], ['계정 삭제하고 싶어요', 'ko', null, at('help-delete-account')]);
  const gks = items.find((it) => it.id.startsWith('post-gks-') && it.lines.ko.some((s) => /항공료/.test(s)));
  if (gks) rows.push(['GKS 비행기표도 줘요?', 'ko', null, (h) => /항공료/.test(h?.line)], ['Does GKS pay for the flight ticket?', 'en', null, (h) => /airfare/.test(h?.line)]);
  assert.deepEqual(wrongOf(rows), []);
});

test('유학원이 무엇을 달라는 말에는 조심할 글이, 비밀번호를 잊었다는 말에는 로그인 도움말이 먼저이고, 앱이 다루지 않는 일은 답을 지어내지 않는다', () => {
  const scam = (h) => /^post-scam-/.test(h?.item), sign = (h) => h?.item === 'help-sign-in', none = (h) => !h, said = (word, lang) => items.some((it) => `${it.title[lang]} ${it.lines[lang].join(' ')}`.toLowerCase().includes(word));
  assert.deepEqual(wrongOf([
    ...['유학원에서 여권 원본 맡기라는데 맞아요?', '브로커가 비자 100% 나온다고 하는데 믿어도 돼요?', '유학원이 비자를 보장한다면서 돈을 먼저 달래요. 사기인지 어떻게 확인해요?'].map((q) => [q, 'ko', null, scam]), ...['An agent says he can guarantee my visa', 'The agency wants my bank password'].map((q) => [q, 'en', null, scam]),
    ...['비밀번호 잊어버렸어요', '로그인이 안 돼요'].map((q) => [q, 'ko', null, sign]), ...['I cannot log in', 'reset my password'].map((q) => [q, 'en', null, sign]),
    ...[['체류지', 'ko', '자취방으로 이사했는데 외국인등록증 주소 변경은 며칠 안에 해야 하나요?'], ['체류지', 'ko', '이사했어요. 신고 언제까지 해야 해요?'], ['체류지', 'ko', '여권 새로 만들었는데 출입국에 신고해야 돼요?'], ['change of address', 'en', 'I moved to a new apartment, how many days do I have to report my address change?'], ['change of address', 'en', 'I got a new passport, do I need to report it to immigration?'],
      ['유심', 'ko', '한국 유심 어디서 사요?'], ['원룸', 'ko', '원룸 보증금 얼마예요?'], ['거절', 'ko', '비자 거절되면 언제 다시 신청해요?'], ['운전면허', 'ko', '한국 운전면허 따는 법'], ['sim card', 'en', 'Where can I buy a SIM card in Korea?'], ['denied', 'en', 'My visa was denied. Can I apply again?']]
      .filter(([word, lang]) => !said(word, lang)).map(([, lang, q]) => [q, lang, null, none])
  ]), []);
});

test('고른 과정이 있으면 보낼 곳, 문의처, 값은 그 과정의 것만 답하고, 버리거나 거쳐 온 대학 대신 가려는 대학을 답한다', () => {
  const rows = [], mine = (id) => (h) => !h?.program || h.program === id, at = (item) => (h) => h?.item === item, peer = (p, level) => programs.find((x) => uniOf(x) === uniOf(p) && x.level === level);
  for (const p of programs) {
    rows.push(...['서류 어디로 보내요?', '입학처 전화번호 알려 주세요', '토픽 4급 장학금 얼마예요?', '토픽 5급인데 장학금 받을 수 있어요?'].map((q) => [q, 'ko', p.id, mine(p.id)]), ...['Where do I send documents?', 'How much scholarship can I get with TOPIK level 4?'].map((q) => [q, 'en', p.id, mine(p.id)]));
    rows.push(['이 대학 등록금 얼마예요', 'ko', p.id, at(`prog-${p.id}-costs`)], ['이 대학교 등록금 얼마예요?', 'ko', p.id, at(`prog-${p.id}-costs`)], ['얼마예요?', 'ko', p.id, at(`prog-${p.id}-costs`)], ['How much is it?', 'en', p.id, at(`prog-${p.id}-costs`)]);
    const lang = peer(p, 'language');
    if (p.level !== 'language') rows.push(['이 학교 어학당 수업료 얼마예요?', 'ko', p.id, lang ? at(`prog-${lang.id}-costs`) : at('help-programs')]);
    // 앞에 댄 대학은 버린 대학이거나 거쳐 온 대학이다
    for (const other of programs.filter((x) => uniOf(x) !== uniOf(p) && x.level === p.level)) {
      const want = at(`prog-${p.id}-costs`), [ko, was] = [nameOf(p.id), uniOf(other)];
      rows.push(...[`${was} 대신 ${ko} 등록금 얼마예요?`, `${was}가 아닌 ${ko} 등록금 얼마예요?`, `${was} 떨어지면 ${ko} 등록금 얼마예요?`, `${was}는 안 가고 ${ko} 갈 건데 등록금 얼마예요?`, `친구가 ${was} 다니는데 저는 ${ko} 가고 싶어요. 등록금 얼마예요?`].map((q) => [q, 'ko', other.id, want]),
        [`I study at ${uniOf(other, 'en')} and want to know the tuition at ${nameOf(p.id, 'en')}`, 'en', null, want]);
    }
  }
  assert.deepEqual(wrongOf(rows), []);
});

test('PATH에 없는 대학은 어떻게 불러도 다른 대학의 값을 내지 않고, 단과대학을 붙여 쓴 이름은 그 대학으로 읽는다', () => {
  const none = (h, hits) => !hits.some((x) => x.program), rows = [];
  rows.push(...['전주비전대학 등록금 얼마예요?', '전주기전대학 원서 접수 언제예요?', '전주교육대학 서류 뭐예요?', '서울예대 장학금 얼마예요?', '이대 등록금 얼마예요?'].map((q) => [q, 'ko', null, none]));
  for (const target of targets) rows.push(...['How much is tuition at the University of Seoul?', 'University of Ulsan application deadline', 'University of Science and Technology tuition'].map((q) => [q, 'en', target, none]));
  for (const p of programs.filter((x) => x.level !== 'language')) rows.push(...['공대', '의대'].map((c) => [`${uniOf(p).slice(0, 2)}${c} 등록금 얼마예요?`, 'ko', null, (h) => h?.item === `prog-${p.id}-costs`]));
  assert.deepEqual(wrongOf(rows), []);
});

test('들어가려는 달을 어떻게 말해도 그 입학의 자료를 찾고, 자료가 없으면 다른 학기의 날짜를 답으로 내지 않는다', () => {
  const rows = [], summer = (h) => /여름학기|summer/i.test(h?.line);
  const told = programs.filter((p) => p.level === 'language').every((p) => rowsOf(`prog-${p.id}-apply`).some((s) => /여름학기/.test(s)));
  if (told) rows.push(...['6월부터 어학당 다니고 싶어요. 접수 언제예요?', '6월 입학 어학당 접수 언제예요?', '여름학기 어학당 접수 언제예요?'].map((q) => [q, 'ko', null, summer]), ['I want to start language school in June. When is the application?', 'en', null, summer]);
  for (const p of programs) {
    const lines = [...rowsOf(`prog-${p.id}`), ...rowsOf(`prog-${p.id}-apply`)], fall = lines.filter((s) => /가을학기|9월 입학/.test(s));
    if (fall.some((s) => /(가을학기|9월 입학).{0,20}\d{4}-\d\d/.test(s))) continue; // 가을 요강이 나왔으면 그 날짜가 답이다
    const want = (h) => (fall.length ? h?.line === fall[0] : h?.key === `prog-${p.id}#1`);
    rows.push(...['9월에 가려면 접수 언제예요?', '9월에 들어가고 싶은데 서류 언제까지 내요?', '9월 입학 등록금 언제 내요?', '9월 입학 비자 신청 언제예요?'].map((q) => [`${nameOf(p.id)} ${q}`, 'ko', null, want]), [`${nameOf(p.id, 'en')} September application deadline`, 'en', null, (h) => !h || !/^(Round \d a|A)pplications?: |^Tuition: |^Visa application: /.test(h.line)]);
  }
  rows.push(['원서 접수 12월에 시작하나요?', 'ko', null, (h) => h?.item !== 'help-programs'], ['9월 입학 어학당 접수 언제예요?', 'ko', null, (h) => !h || !/topik/.test(h.item)]);
  assert.deepEqual(wrongOf(rows), []);
});

test('비자 비용은 잔고가 아니고, 세부 번호가 다른 비자나 연장에는 새로 받는 서류로 답하지 않으며, 한국어를 배우러 가는 것은 어학연수다', () => {
  const rows = [], fresh = (h, hits) => !hits.some((x) => /^(docs?-visa|rule-finance)/.test(x.item)), rule = (visa) => (h) => Boolean(h?.item.startsWith(`rule-finance-${visa}`));
  for (const q of ['D-4 비자 발급 비용 얼마예요?', 'D-2 비자 신청 비용 얼마예요?', '비자 비용 얼마예요?', '비자 받는 데 돈 얼마 들어요?']) rows.push([q, 'ko', null, (h) => !rule('')(h)]);
  for (const q of ['How much is the D4 visa application fee?', 'How much does a student visa cost?', 'What is the visa price?']) rows.push([q, 'en', null, (h) => !rule('')(h)]);
  rows.push(['비자 받으려면 통장에 돈 얼마 있어야 해요?', 'ko', null, rule('d2')], ['한국어 배우러 가는데 비자 잔고 얼마예요?', 'ko', null, rule('d4')], ['딸이 한국어 공부하러 가요. 비자 잔고 얼마 있어야 해요?', 'ko', null, rule('d4')], ['I want to study Korean. How much bank balance do I need?', 'en', null, rule('d4')]);
  for (const p of programs) rows.push(['학부모입니다. 비자 잔고 얼마예요?', 'ko', p.id, rule(p.visa.toLowerCase().replace('-', ''))], ['학부모입니다. 등록금 얼마예요?', 'ko', p.id, (h) => h?.item === `prog-${p.id}-costs`]);
  for (const q of ['D-4-6 비자 서류 뭐예요?', '몽골에서 왔어요. 비자 연장 서류 뭐예요?', '한국에 있어요. 비자 연장 서류 뭐예요?']) rows.push([q, 'ko', null, fresh]);
  for (const q of ['D-4-3 visa documents', 'I am from Mongolia. What documents do I need to extend my D-4 visa?', 'I am Mongolian. How much bank balance for D-2 visa renewal?']) rows.push([q, 'en', null, fresh]);
  const days = rowsOf('doc-visa-d2-deposit').some((s) => /14일/.test(s));
  if (days) rows.push(['전북대 학부 비자 신청 잔고증명서 며칠 안에 발급받아야 해요?', 'ko', null, (h) => !h?.program && /14일|2주/.test(h?.line)]);
  const seek = rowsOf('post-jobs-jobseeker-d10', 'en').find((s) => /\d+ (weekday )?hours/.test(s));
  if (seek) rows.push(['How many hours can I work on a D-10 visa?', 'en', null, (h) => h?.line === seek], ['D-4 비자 주말에 알바 몇 시간까지 돼요?', 'ko', null, (h) => /^어학연수생은/.test(h?.line)]);
  assert.deepEqual(wrongOf(rows), []);
});

test('토픽은 시험을 보는 나라의 날짜를, 떨어진 급수 대신 가진 급수의 장학금을, 어학당에는 한국어 성적이 없어도 된다고 답한다', () => {
  const rows = [], kr = (h) => !h || /topik/.test(h.item) && !/몽골에서|in Mongolia/.test(h.line) && !/-mn-/.test(h.item), mn = (h) => Boolean(h) && !/-kr-/.test(h.item);
  for (const q of ['한국에 있어요. 토픽 접수 언제예요?', '토픽 111회 접수 언제예요? 한국에서 봐요', '한국에서 보는 112회 접수 언제예요?', '토픽 114회 한국에서 언제 신청해요?']) rows.push([q, 'ko', null, kr]);
  for (const q of ['9월에 한국 가고 싶어요. 토픽 언제 봐야 해요?', '한국에서 공부하려면 토픽 언제 봐요?', '한국 대학 가려면 토픽 시험 언제 봐야 돼요?']) rows.push([q, 'ko', null, mn]);
  rows.push(['I am in Korea now. When can I take TOPIK?', 'en', null, kr]);
  for (const p of programs) {
    const levels = rowsOf(`prog-${p.id}-scholarship`).map((s) => Number(s.match(/^TOPIK (\d)급 이상 기준/)?.[1] || 0)).filter(Boolean);
    if (levels.includes(3) && levels.includes(4)) rows.push(...['토픽 4급 떨어지고 3급인데', '토픽 4급 못 따고 3급인데', '4급 준비 중이고 지금 3급인데', '토픽 3급인데 4급 못 땄어요.'].map((s) => [`${s} ${nameOf(p.id)} 장학금 얼마예요?`, 'ko', null, (h) => /^TOPIK 3급 이상 기준/.test(h?.line)]), [`I failed TOPIK level 4 but have level 3. How much scholarship at ${nameOf(p.id, 'en')}?`, 'en', null, (h) => /TOPIK level 3 or higher, the/.test(h?.line)]);
  }
  const lang = (h) => programs.some((p) => p.level === 'language' && h?.item === `prog-${p.id}`);
  for (const q of ['어학당 가려면 토픽 필요해요?', '한국어 배우러 가는데 토픽 필요해요?', '한국에서 한국어 배우려면 토픽 필요해요?']) rows.push([q, 'ko', null, (h) => lang(h) && /없어도|조건은 없/.test(h.line)]);
  rows.push(['Do I need TOPIK to study Korean in Korea?', 'en', null, (h) => lang(h) && /without|no Korean/.test(h.line)]);
  assert.deepEqual(wrongOf(rows), []);
  // 접수가 끝난 회차는 다음 접수의 답이 아니다. 영어로 적은 날짜도 같다
  for (const [q, l] of [['When is the next TOPIK registration in Mongolia?', 'en'], ['몽골 다음 토픽 접수 언제예요?', 'ko']]) for (const s of rowsOf('post-topik-2027-plan', 'en')) {
    const end = s.match(/in Mongolia, registration runs from ([A-Z][a-z]+) (\d+) to (\d+), (\d{4})/);
    if (!end) continue;
    const after = new Date(Date.parse(`${end[1]} ${end[3]}, ${end[4]} 12:00:00 GMT+0900`) + 86400000), h = findEvidence(q, { lang: l, programs, rules, now: after }).hits[0];
    assert.ok(!h || h.item !== 'post-topik-2027-plan' || !/registration runs from|부터 22일까지/.test(h.line), `${q} (${after.toISOString().slice(0, 10)}): ${say(h)}`);
  }
});

test('무엇인지 적지 않고 값, 기간, 갈 곳만 물으면 등록금, 과정 길이, 그 단계의 과정을 보인다', () => {
  const lang = programs.filter((p) => p.level === 'language').map((p) => `prog-${p.id}`), all = (n) => (h, hits) => hits.length === lang.length && hits.every((x) => lang.includes(x.item) && x.key.endsWith(`#${n}`));
  assert.deepEqual(wrongOf([
    ...['한국어 배우고 싶은데 어디가 좋아요?', '한국어 배우고 싶어요', '어학당 추천해 주세요'].map((q) => [q, 'ko', null, all(0)]), ['I want to learn Korean. Where can I study?', 'en', null, all(0)],
    ...['어학당 몇 주예요?', '어학당 기간이 얼마나 돼요?'].map((q) => [q, 'ko', null, all(1)]), ['How many weeks is the language course?', 'en', null, all(1)],
    ['어학당 얼마예요?', 'ko', null, (h) => lang.includes(h?.item.replace(/-costs$/, '')) && /\d원/.test(h.line)], ['How much is the language school?', 'en', null, (h) => lang.includes(h?.item.replace(/-costs$/, '')) && /₩/.test(h.line)],
    ...['유학 가고 싶어요', '어떤 대학이 있어요?', '대학 추천해 주세요'].map((q) => [q, 'ko', null, (h) => h?.key === 'help-programs#0']), ['I want to study in Korea', 'en', null, (h) => h?.key === 'help-programs#0'],
    ...programs.filter((p) => rowsOf(`prog-${p.id}-costs`).some((s) => /계열|대학 기준/.test(s))).flatMap((p) => ['화학과', '수의학과', '자연계열'].map((f) => [`${nameOf(p.id)} ${f} 등록금 얼마예요?`, 'ko', null, (h) => h?.item === `prog-${p.id}-costs` && /계열|대학 기준/.test(h.line)]))
  ]), []);
});

test('접수, 방법, 전형료, 발표, 등록금, 서류를 학생이 쓰는 어떤 말로 물어도 그 과정의 그 줄이 첫 답이다', () => {
  // [자료의 줄(한, 영), 한국어 물음, 영어 물음]. 그 과정의 자료에 그런 줄이 있을 때만 바란다
  const TOPICS = [
    [/접수(는|가)?[^.]*\d\d-\d\d|접수: \d/, /applications?[^.]*\d{4}-\d\d-\d\d/i, ['지원 언제까지 해요?', '지원 기간이 언제예요?', '언제 지원해요?', '지금 지원할 수 있어요?', '몇 월에 지원해요?', '입학 신청 언제 해요?', '접수 끝났어요?', '언제 원서 써요?', '접수 언제 시작해요?'], ['can I apply now?', 'when can I apply?', 'admission deadline', 'is it too late to apply?', 'when are applications due?', 'how late can I apply?', 'when do applications open?']],
    [/온라인으로 접수|접수 방법은|온라인 원서|우편이나 방문으로 내/, /apply online|ways to submit|by post or in person/i, ['지원은 어떻게 해요?', '원서 접수 방법 알려 주세요', '원서 어디에 내요?', '온라인으로 지원할 수 있어요?', '서류 이메일로 보내도 돼요?'], ['how do I apply?', 'where do I apply?', 'can I apply online?', 'how do I send the documents?']],
    [/전형료/, /\bfee (is|of) ₩|application fee/i, ['원서 낼 때 돈 얼마 내요?', '원서비 얼마예요?', '지원비 얼마예요?'], ['how much does it cost to apply?', 'do I have to pay to apply?']],
    [/합격 발표/, /results/i, ['결과 언제 나와요?', '합격 통보 언제 와요?', '붙었는지 언제 알아요?', '합격 여부 언제 알려 줘요?', '합격 확인 어떻게 해요?'], ['when will I know if I got in?', 'when do I hear back?', 'where can I check the result?', 'when do they announce results?']],
    [/(등록금|수업료|수강료)[^.]*[\d,]+원/, /tuition[^.]*₩/i, ['돈 얼마 내요?', '학교 다니는 데 얼마 들어요?', '등록금 액수'], ['how expensive is it?', 'how much does it cost?']],
    [/등록금[^.]*(\d{4}-\d\d-\d\d|\d월|이 기간)/, /tuition[^.]*(\d{4}-\d\d-\d\d|January|February|December|period)/i, ['등록금 납부 기간', '등록 기간 언제예요?', '합격하면 돈 언제 내요?'], ['when is tuition due?', 'tuition payment deadline']],
    [/장학금/, /scholarship/i, ['학비 할인 돼요?', '장학금 종류'], ['tuition discount']],
    [/기숙사/, /dorm/i, ['어디서 살아요?', '생활관비', '기숙사 돈 얼마 내요?'], ['how expensive is the dorm?']],
    [/수업 시작|수업은|개강/, /classes/i, ['입학식 언제예요?', '학교 언제부터 가요?'], ['when does the semester begin?', 'first day of class']],
    [/TOPIK|한국어 성적/, /TOPIK|Korean test/i, ['필요한 토픽 급수', '한국어 능력 조건'], ['TOPIK requirement', 'is TOPIK required?']],
    [/^학교: /, /^School: /, ['학교 어디 있어요?', '어느 도시예요?', '학교 위치'], ['where is the school?', 'which city is it in?']],
    [/^원서와 함께 대학에 내는 서류/, /^Submitted to the university with the application/, ['지원할 때 뭐 내요?', '지원하려면 뭐 필요해요?'], ['paperwork', 'what do I need to apply?']]
  ];
  const rows = [];
  for (const p of programs) for (const lang of ['ko', 'en']) for (const [own, ...topic] of [items.filter((it) => it.program === p.id).flatMap((it) => rowsOf(it.id, lang))].flatMap((own) => TOPICS.map((x) => [own, ...x]))) {
    const [re, qs] = lang === 'ko' ? [topic[0], topic[2]] : [topic[1], topic[3]];
    if (!/서류|Submitted/.test(re.source) && !own.some((s) => re.test(s))) continue;
    const ok = (h) => h?.program === p.id && re.test(h.line);
    for (const q of qs) rows.push([q, lang, p.id, ok], [`${nameOf(p.id, lang)} ${q}`, lang, null, ok]);
  }
  assert.ok(rows.length > 400, '자료의 줄이 많이 바뀌었다. 위의 식을 지금 자료에 맞춘다');
  assert.deepEqual(wrongOf(rows), []);
});

test('토픽, 비자, GKS의 신청이나 앞에 적은 사정은 원서 접수로 읽지 않고, 자료에 없는 것은 비슷한 값으로 답하지 않는다', () => {
  const dates = (h) => /^(\d차 )?원서 접수: |^(Round \d a|A)pplications?: /.test(h?.line || ''), rows = [];
  for (const q of ['토픽 볼 때 돈 얼마 내요?', '토픽 시험비 얼마예요?', '토픽 응시료 얼마예요?']) rows.push([q, 'ko', null, (h) => !h || /topik/.test(h.item)]);
  for (const q of ['how much is the TOPIK test?', 'how expensive is TOPIK?']) rows.push([q, 'en', null, (h) => !h || /topik/.test(h.item)]);
  for (const q of ['지원하고 나서 발표는 언제예요?', '지원한 뒤에 면접은 언제예요?']) rows.push([q, 'ko', null, (h) => /면접|합격 발표/.test(h?.line) && !dates(h)]);
  for (const q of ['아직 졸업 안 했는데 지원할 수 있어요?', '지금 고등학교 3학년인데 지원할 수 있어요?', '원서 작성 방법 알려 주세요', '기숙사 지원 기간 언제예요?', '축구 경기 결과 알려 줘']) rows.push([q, 'ko', null, (h) => !dates(h)]);
  for (const q of ['when can I apply for a visa?', 'when can I apply for the dorm?', 'when should I apply for the residence card?', 'football match results']) rows.push([q, 'en', null, (h) => !dates(h) && !/^Results: /.test(h?.line || '')]);
  for (const q of ['when do GKS applications open?', 'GKS eligibility']) rows.push([q, 'en', null, (h) => /gks/.test(h?.item)]);
  rows.push(['외국인등록 기간 언제까지예요?', 'ko', null, (h) => !/^등록금/.test(h?.line || '')], ['등록금 나눠서 낼 수 있어요?', 'ko', null, (h) => !h || /나눠|나누어|분할/.test(h.line)], ['can I pay tuition in installments?', 'en', null, (h) => !h || /instal/i.test(h.line)], ['visa requirements', 'en', null, (h) => /^docs-visa/.test(h?.item)]);
  // 있는 차수의 다음 차수는 자료에 없다. 개강이나 다른 차수의 날짜로 답하지 않는다. 떨어진 뒤 다음 차수를 물으면 같은 대학의 그 차수다
  for (const p of programs) {
    const turns = rowsOf(`prog-${p.id}-apply`).map((s) => Number(s.match(/^(\d)차 원서 접수: /)?.[1] || 0)).filter(Boolean), last = Math.max(0, ...turns);
    if (!last) continue;
    rows.push([`${nameOf(p.id)} ${last + 1}차 원서 접수 언제예요?`, 'ko', null, (h) => !h || !/수업 시작|\d{4}-\d\d-\d\d부터/.test(h.line)]);
    if (last > 1) rows.push([`${nameOf(p.id)} ${last - 1}차 떨어졌는데 ${last}차 지원할 수 있어요?`, 'ko', null, (h) => h?.program === p.id && h.line.startsWith(`${last}차 원서 접수: `)]);
    const other = otherOf(p);
    if (other.level === p.level) rows.push([`I was rejected by ${uniOf(p, 'en')}. When is the ${uniOf(other, 'en')} application?`, 'en', null, (h) => h?.program.split('-')[0] === other.id.split('-')[0]]);
  }
  assert.deepEqual(wrongOf(rows), []);
});

test('정부 장학금, 비자, 아르바이트, 졸업 뒤의 일, 대학 고르기를 흔한 말로 물으면 그 일의 줄이 첫 답이다', () => {
  const rows = [], on = (item, re, lang, qs) => { if (items.some((it) => item.test(it.id) && rowsOf(it.id, lang).some((s) => re.test(s)))) for (const q of qs) rows.push([q, lang, null, (h) => item.test(h?.item) && re.test(h.line)]); };
  on(/gks/, /지원 조건은/, 'ko', ['정부 장학금 조건', '정부 장학금 어떻게 받아요?', 'GKS 조건이 뭐예요?', 'GKS 어떻게 지원해요?', '국가 장학금 외국인도 받을 수 있어요?']);
  on(/gks/, /학업장려금|생활비/, 'ko', ['GKS가 뭐예요?', 'GKS 돈 얼마 줘요?', 'GKS 혜택이 뭐예요?']);
  on(/gks/, /접수(는|했|가)/, 'ko', ['정부 장학금 언제 신청해요?', 'GKS 신청 언제 시작해요?', 'GKS 신청 언제 해요?']);
  on(/gks/, /under \d\d/, 'en', ['GKS requirements', 'how do I get a government scholarship?', 'how do I apply for GKS?', 'who can apply for GKS?']);
  on(/gks/, /stipend/, 'en', ['what is GKS?', 'what does GKS cover?', 'how much does GKS pay?']);
  on(/gks/, /applications/i, 'en', ['is GKS still open?', 'when do GKS applications open?']);
  on(/parttime/, /개월이 지나야/, 'ko', ['알바 언제부터 할 수 있어요?', '언제부터 일할 수 있어요?']);
  on(/parttime/, /\d months after/, 'en', ['when can I start working part-time?', 'when can I get a job?']);
  on(/parttime/, /시간제 취업 허가/, 'ko', ['편의점 알바 해도 돼요?', '식당에서 일해도 돼요?', '카페 알바 할 수 있어요?']);
  on(/parttime/, /part-time work permit/, 'en', ['can I work while studying?', 'can students work in Korea?', 'can I work at a restaurant?']);
  on(/jobseeker/, /구직\(D-10/, 'ko', ['졸업하고 취업하려면 비자 뭐예요?', '취업 비자 조건', '졸업한 뒤에 회사 다니고 싶은데 비자 어떻게 바꿔요?']);
  on(/hikorea/, /residence card/, 'en', ['what should I do when I arrive in Korea?', 'what to do first after arriving in Korea?']);
  on(/visa/, /KVAC/, 'ko', ['비자 어떻게 받아요?', '유학 비자 어떻게 신청해요?', '비자 신청 방법 알려 주세요']);
  on(/visa/, /KVAC/, 'en', ['how do I apply for a visa?', 'how do I get a student visa?']);
  on(/^docs-visa-d2$/, /./, 'ko', ['D-2 비자 어떻게 받아요?']);
  on(/^docs-visa-d2$/, /./, 'en', ['how do I get a D-2 visa?']);
  on(/^help-programs$/, /지금 자료를 갖춘/, 'ko', ['제일 싼 대학 어디예요?', '학교 추천해 주세요', '어느 대학이 제일 좋아요?']);
  on(/^help-programs$/, /has data for/, 'en', ['cheapest university', 'which university is the best?']);
  // 대학 이름만 대거나 아무것도 대지 않고 장학금이 얼마인지 물으면, 장학금이 없다는 어학당 줄보다 금액이 적힌 줄이 먼저다
  on(/scholarship$/, /\d원|\d ?%/, 'ko', ['장학금 얼마예요?', '장학금 많이 주는 대학 어디예요?', ...programs.filter((p) => p.level !== 'language').map((p) => `${uniOf(p)} 장학금 얼마예요?`)]);
  on(/scholarship$/, /₩|\d ?%/, 'en', ['how much is the scholarship?']);
  rows.push(['어학당 장학금 있어요?', 'ko', null, (h) => programs.some((p) => p.level === 'language' && p.id === h?.program)]);
  for (const q of ['how do I get a phone number in Korea?', 'where can I buy a SIM card?']) rows.push([q, 'en', null, (h) => !h || /phone number|sim card/i.test(h.line)]);
  // 앞 문장의 GKS가 뒤의 딴 물음을 바꾸지 않는다
  for (const p of programs.filter((x) => rowsOf(`prog-${x.id}-costs`).some((s) => /기숙사/.test(s)))) rows.push([`GKS 떨어졌어요. ${nameOf(p.id)} 기숙사비 얼마예요?`, 'ko', null, (h) => h?.program === p.id && /기숙사/.test(h.line)]);
  assert.deepEqual(wrongOf(rows), []);
});

test('비자, 토픽, 기숙사처럼 대학 원서가 아닌 일을 물으면 원서의 날짜, 합격 발표, 전형료, 대학 서류로 답하지 않는다', () => {
  // [일의 이름들(한, 영), 그 일을 적은 줄(한, 영)]. 대학의 줄이 첫 답이면 그 줄이나 제목에 물은 일이 적혀 있어야 한다. 대학에 내는 등록증 사본은 등록증을 만드는 일이 아니다
  const THINGS = [
    [['비자', '유학 비자', '비자센터', '학생 비자'], ['a visa', 'a student visa', 'a D-2 visa'], /비자|D-[24]|KVAC/, /visa|D-[24]|KVAC/i],
    [['외국인등록', '외국인등록증'], ['a residence card', 'an ARC'], /외국인등록(?!증 (앞뒤 )?사본)/, /residence card(?! cop)|registration/i],
    [['토픽', 'TOPIK', '한국어능력시험'], ['TOPIK', 'the TOPIK test'], /TOPIK|토픽/, /TOPIK/i],
    [['기숙사', '생활관'], ['a dorm room', 'housing'], /기숙사|생활관/, /dorm|housing/i],
    [['장학금', 'GKS'], ['a scholarship', 'GKS'], /장학|GKS/, /scholarship|GKS/i],
    [['아르바이트 허가', '알바'], ['a work permit', 'a part-time job'], /아르바이트|취업|일자리/, /work|job/i],
    [['건강보험'], ['health insurance'], /보험/, /insurance/i], [['휴학'], ['a loan'], /휴학/, /loan/i]
  ];
  const ko = ['신청 언제 해요?', '신청 마감일', '지원 언제까지 해요?', '접수 언제 시작해요?', '합격 통보 언제 와요?', '붙었는지 언제 알아요?', '신청했는데 결과 언제 나와요?', '신청했어요. 결과 언제 나와요?', '신청할 때 돈 얼마 내요?', '신청할 때 뭐 내요?', '신청 어떻게 해요?'];
  const en = ['When can I apply for {}?', 'What is the deadline to apply for {}?', 'Is it too late to apply for {}?', 'When are applications due for {}?', 'Can I still apply for {}?', 'I applied for {}. When are the results?', 'How much does it cost to apply for {}?', 'What do I need to apply for {}?', 'How do I apply for {}?'];
  const rows = [], some = () => programs[rows.length % programs.length]; // 과정은 물음마다 돌아가며 하나씩 고른다
  for (const [names, things, line, lineEn] of THINGS) {
    const about = (re) => (h) => !h?.program || re.test(h.line) || re.test(h.title);
    for (const name of names) for (const a of ko) { rows.push([`${name} ${a}`, 'ko', null, about(line)]); rows.push([`${name} ${a}`, 'ko', some().id, about(line)]); rows.push([`${uniOf(some())} ${name} ${a}`, 'ko', null, about(line)]); }
    for (const name of things) for (const a of en) { rows.push([a.replace('{}', name), 'en', null, about(lineEn)]); rows.push([a.replace('{}', name), 'en', some().id, about(lineEn)]); }
  }
  assert.ok(rows.length > 700);
  assert.deepEqual(wrongOf(rows), []);
});

test('입학 연도, 붙여 쓴 학부모집, 도시, 원서 낼 때 내는 돈, 앞 문장에 댄 과정을 놓치지 않는다', () => {
  const rows = [], dates = (h) => /(원서 접수|applications?): \d{4}-/i.test(h?.line || ''), later = NOW.getFullYear() + 2;
  const twin = (p) => programs.find((x) => uniOf(x) === uniOf(p) && x.id !== p.id), hours = (start) => items.some((it) => rowsOf(it.id).some((s) => s.startsWith(start)));
  for (const p of programs) {
    const own = items.filter((it) => it.program === p.id).flatMap((it) => rowsOf(it.id)), name = nameOf(p.id), uni = uniOf(p);
    for (const q of [`${name} ${later}년 입학 지원 기간 언제예요?`, `${name} ${later}년 3월 입학 지원 언제 해요?`]) rows.push([q, 'ko', null, (h) => !dates(h)]);
    for (const q of [`When is the ${later} admission deadline?`, `When can I apply for ${later} admission?`, `Can I still apply for ${later} admission?`]) rows.push([q, 'en', p.id, (h) => !dates(h)]);
    if (own.some((s) => /3월 입학/.test(s) && /^과정: /.test(s)) && own.some((s) => /원서 접수: \d/.test(s))) rows.push([`${name} 3월 입학 지원 마감일`, 'ko', null, (h) => h?.program === p.id && /접수/.test(h.line)]);
    if (own.some((s) => /전형료/.test(s))) for (const q of ['원서 접수할 때 돈 얼마 내요?', '입학 신청할 때 돈 얼마 내요?', '원서 쓸 때 돈 얼마 들어요?']) rows.push([q, 'ko', p.id, (h) => h?.program === p.id && /전형료/.test(h.line)]);
    rows.push([`Which city is ${uniOf(p, 'en')} in?`, 'en', otherOf(p).id, (h) => /^School: /.test(h?.line || '') && h.program.split('-')[0] === p.id.split('-')[0]]);
    if (p.level !== 'language' && twin(p)) for (const q of ['등록금 얼마예요?', '원서 접수 언제예요?']) rows.push([`${uni} 학부모집 ${q}`, 'ko', twin(p).id, (h) => h?.program === p.id]);
    if (p.level !== 'language' && !twin(p)) for (const q of ['어학당 가고 싶어요. 언제 지원해요?', '한국어 과정에 관심 있어요. 어떻게 지원해요?']) rows.push([`${uni} ${q}`, 'ko', otherOf(p).id, (h) => !h?.program]);
    const mine = p.level === 'language' ? '어학연수생' : '학위과정 학생';
    if (hours(mine)) for (const q of ['알바 몇 시간까지 가능해요?', '알바 시간 제한']) rows.push([q, 'ko', p.id, (h) => (h?.line || '').startsWith(mine)]);
  }
  for (const q of ['Which city is Seoul National University in?', 'What city is Korea University in?']) rows.push([q, 'en', programs[0].id, (h) => !h?.program]);
  assert.deepEqual(wrongOf(rows), []);
  // 비자센터의 D-2 목록은 D-2-1부터 D-2-4까지의 것이다
  for (const [q, lang] of [['D-2-6 비자 신청할 때 뭐 내요?', 'ko'], ['How do I get a D-2-8 visa?', 'en'], ['D-2-6 visa requirements', 'en']]) assert.ok(!find(q, lang).hits.some((h) => h.item === 'docs-visa-d2' && h.papers), q);
});

test('첫마디에는 PATH가 다루는 과정과 이 앱이 하는 일을, 문의할 곳에는 그 대학의 문의처를 보이고, 붙여 쓴 말도 같은 답에 닿는다', () => {
  const rows = [], start = (h) => /^help-/.test(h?.item || '') && /자료를 갖춘 과정|has data for/.test(h.line);
  for (const target of targets) {
    for (const q of ['유학 가고 싶은데 어떻게 해요?', '한국 유학 어떻게 가요?', '유학 뭐부터 해요?', '저도 유학 갈 수 있어요?', '안녕하세요', '뭘 도와줄 수 있어요?', '한국 가려면 뭐 필요해요?']) rows.push([q, 'ko', target, start]);
    for (const q of ['How can I study in Korea?', 'I want to go to a Korean university', 'Where do I start?', 'What can you do?', 'What do I need to study in Korea?']) rows.push([q, 'en', target, start]);
  }
  for (const p of programs) {
    if (rowsOf(`docs-${p.id}`).some((s) => /문의처: /.test(s))) for (const q of ['기숙사 어디에 물어봐요?', '장학금 문의 어디로 해요?']) rows.push([q, 'ko', p.id, (h) => h?.program === p.id && /문의처: /.test(h.line)]);
    for (const [apart, joined] of [['지원 언제까지 해요?', '지원언제까지해요?'], ['원서 접수 언제예요?', '원서접수언제에요'], ['등록금 얼마예요?', '등록금얼마야'], ['무슨 서류 내요?', '무슨서류내요?'], ['기숙사비 얼마예요?', '기숙사비얼마에요?']]) rows.push([joined, 'ko', p.id, (h) => h?.key === first(apart, 'ko', p.id)?.key]);
  }
  assert.deepEqual(wrongOf(rows), []);
});

test('늦었는지, 며칠 남았는지로 물어도 언제까지인지 물은 것과 같은 답이고, 흔한 맞춤법 실수도 같은 답이다', () => {
  const rows = [], like = (apart, q, lang, target) => rows.push([q, lang, target, (h) => h?.item === first(apart, lang, target)?.item]);
  for (const target of targets) {
    for (const thing of ['원서 접수', '지원', '등록금 납부', '토픽 접수']) for (const late of ['늦었나요?', '아직 안 늦었나요?', '며칠 남았어요?', '얼마나 남았어요?', '기간 지났나요?']) like(`${thing} 언제까지예요?`, `${thing} ${late}`, 'ko', target);
    for (const late of ['Am I late for the application?', 'Is it too late for the application?', 'How many days left for the application?', 'How much time do I have for the application?', 'Did I miss the application?']) like('What is the deadline for the application?', late, 'en', target);
    for (const [right, wrong] of [['등록금 냈는데 표준입학허가서 언제 나와요?', '등록금 냇는데 표준입학허가서 언재 나와요?'], ['지금 지원할 수 있어요?', '지금 지원할 수 잇어요?'], ['비자 신청 어떻게 해요?', '비자 신청 어떡해 해요?'], ['원서 접수 며칠 남았어요?', '원서 접수 몇칠 남앗어요?']]) like(right, wrong, 'ko', target);
    for (const [right, wrong] of [['tuition fee', 'tution fee'], ['documents for visa', 'documants for visa'], ['university application date', 'univercity aplication date'], ['scholarship', 'scholership']]) like(right, wrong, 'en', target);
  }
  // 늦었다는 말이 날짜를 묻는 말이 아닌 때는 그대로 둔다
  rows.push(['등록금 늦게 내도 돼요?', 'ko', null, (h) => !h || /늦|기간/.test(h.line)], ['떨어지면 어떡해요?', 'ko', null, (h) => !h], ['I was rejected. What should I do?', 'en', null, (h) => !h || !/^help-/.test(h.item)]);
  assert.deepEqual(wrongOf(rows), []);
});

test('두 대학을 견주면 두 대학의 줄을 함께 보이고, 대학 이름을 대고 물은 장학금에 정부 장학금의 날짜를 답하지 않는다', () => {
  const rows = [], has = (p, re) => (h, hits) => hits.some((x) => x.program?.split('-')[0] === p.id.split('-')[0] && re.test(x.line)), named = programs.filter((p, i) => programs.findIndex((x) => uniOf(x) === uniOf(p)) === i);
  for (const a of named) for (const b of named.filter((x) => x !== a)) {
    const both = (re) => (h, hits) => [a, b].every((p) => has(p, re)(h, hits));
    for (const q of [`${uniOf(a)}랑 ${uniOf(b)} 중에 어디가 좋아요?`, `${uniOf(a)} ${uniOf(b)} 비교해 주세요`]) rows.push([q, 'ko', null, both(/^과정: /)]);
    for (const q of [`${uniOf(a)}랑 ${uniOf(b)} 중에 등록금 어디가 더 싸요?`, `${uniOf(a)}랑 ${uniOf(b)} 어디가 더 싸요?`]) rows.push([q, 'ko', null, both(/등록금|수업료/)]);
    rows.push([`${uniOf(a, 'en')} or ${uniOf(b, 'en')}, which is better?`, 'en', null, both(/^Program: /)], [`Which is cheaper, ${uniOf(a, 'en')} or ${uniOf(b, 'en')}?`, 'en', null, both(/tuition/i)]);
  }
  // 한쪽은 어학당 이름을 끝까지, 한쪽은 「어학당」이라고만 적어도 둘 다 본다
  const lang = programs.filter((p) => p.level === 'language');
  for (const a of lang) for (const b of lang.filter((x) => x !== a)) rows.push([`${uniOf(a)} 어학당이랑 ${nameOf(b.id)} 중에 어디가 학비 싸요?`, 'ko', null, (h, hits) => [a, b].every((p) => hits.some((x) => x.program === p.id))]);
  for (const p of programs) {
    for (const q of [`${uniOf(p)} 장학금 결과 언제 나와요?`, `${uniOf(p)} 장학금 신청 언제 해요?`]) rows.push([q, 'ko', null, (h, hits) => !hits.some((x) => /gks|topik/.test(x.item))]);
    rows.push([`When will ${uniOf(p, 'en')} scholarship results come out?`, 'en', null, (h, hits) => !hits.some((x) => /gks|topik/.test(x.item))]);
    for (const q of [`${nameOf(p.id)} 가고 싶은데 어떻게 해요?`, `${nameOf(p.id)} 유학 어떻게 준비해요?`]) rows.push([q, 'ko', null, (h) => h?.item === `prog-${p.id}`]);
  }
  assert.deepEqual(wrongOf(rows), []);
});

test('토픽에 apply한다고 물어도 접수 날짜를, 서류를 언제 뗀 것이어야 하는지 물으면 그 대학에 내는 서류의 기한을 답하고, 영어로 적은 다른 대학 이름을 놓치지 않는다', () => {
  const rows = [], reg = (h) => /^post-topik/.test(h?.item || '') && /regist/i.test(h.line) && DAY.test(h.line);
  for (const target of targets) {
    for (const q of ['When can I apply for TOPIK?', 'Can I still apply for TOPIK?', 'Is it too late to apply for TOPIK?', 'When does the TOPIK application start?', "I want to study in Korea next year but I don't know when TOPIK registration is"]) rows.push([q, 'en', target, reg]);
    for (const q of ['Can I apply online? (Sun Moon University)', 'When is the application deadline of Sun Moon University?', 'How much is the tuition at Dong Seoul University?']) rows.push([q, 'en', target, (h) => !h?.program]);
  }
  for (const p of programs) {
    const mine = (h) => h?.program === p.id, name = nameOf(p.id);
    for (const it of items.filter((x) => x.id.startsWith('doc-') && x.program === p.id)) {
      const by = it.lines.ko.find((s) => /^날짜 조건: .*\d+(일|개월) 안에 발급된/.test(s)), paper = it.lines.ko[0].match(/[가-힣]*(잔고증명서|아포스티유)/)?.[0];
      if (by && paper) for (const q of [`${name} ${paper} 언제 뗀 거여야 돼요?`, `${name} ${paper} 발급한 지 며칠 이내꺼여야 돼요?`]) rows.push([q, 'ko', null, (h) => h?.item === it.id && h.line.startsWith('날짜 조건: ')]);
    }
    if (rowsOf(`prog-${p.id}-apply`).some((s) => /등록금:? \d/.test(s))) for (const q of ['등록금 내는 날', '등록금 내는 시기 알려 주세요']) rows.push([`${name} ${q}`, 'ko', null, (h) => mine(h) && /등록금:? \d/.test(h.line)]);
    rows.push([`토픽 점수가 아예 없는데 ${name} 갈 수 있어요?`, 'ko', null, (h) => mine(h) && h.key === first(`토픽 점수가 없는데 ${name} 갈 수 있어요?`)?.key]);
    rows.push([`${name} 기숙사 신청했어요. 배정 결과 언제 나와요?`, 'ko', null, (h, hits) => !hits.some((x) => /합격 발표/.test(x.line))]);
  }
  assert.ok(rows.length > 60, `${rows.length}`);
  assert.deepEqual(wrongOf(rows), []);
});

test('예약을 어떤 말로 물어도 지금 예약 없이 가도 되는지부터 보이고, 이미 한 예약을 물으면 그 예약의 줄을, 비자센터를 물으면 비자센터의 줄을 보인다', () => {
  const VISIT = 'post-visa-hikorea-visit-2026', CENTER = ['post-visa-kvac-jan-2027', 'post-visa-kvac-only-2027'];
  const paused = (h) => h?.item === VISIT && /예약 없이|멈춘|without a HiKorea booking|paused/.test(h.line), kept = (h) => h?.item === VISIT && /이미 해 둔|already have/.test(h.line), center = (h) => CENTER.includes(h?.item);
  // 하이코리아가 예약을 다시 열어 그 글이 바뀌면 그 줄을 묻는 시험은 쉰다
  const wrong = [], has = (id, lang, re) => { const it = items.find((x) => x.id === id); return Boolean(it) && rowsOf(id, lang).some((s) => re.test(s)); };
  for (const [lang, on, ok, asks] of [
    ['ko', has(VISIT, 'ko', /멈춘/), paused, ['하이코리아 예약 돼요?', '방문예약 해야 해요?', '출입국 예약 어떻게 해요?', '예약 없이 가도 돼요?', '예약 안 하고 가도 되나요?', '출입국관리사무소 그냥 가도 돼요?', '출입국사무소에 바로 가도 되나요?', '외국인등록증 만들러 예약 없이 가도 돼요?', '외국인등록 예약 꼭 해야 돼요?', '하이코리아 예약이 안 잡혀요']],
    ['en', has(VISIT, 'en', /paused/), paused, ['Can I book a visit on HiKorea?', 'Can I still reserve a visit at HiKorea?', 'Can I make a HiKorea reservation?', 'How do I schedule an immigration visit?', 'Can I just walk in to the immigration office?', 'Do I need to reserve before getting my ARC?', 'HiKorea won\'t let me reserve', 'Can I go without a reservation?']],
    ['ko', has(VISIT, 'ko', /이미 해 둔/), kept, ['예약 이미 했는데 가도 돼요?', '하이코리아 예약해 놨는데 유효해요?', '벌써 방문예약 했는데 그대로 가도 돼요?', '하이코리아 예약 취소 어떻게 해요?']],
    ['en', has(VISIT, 'en', /already have/), kept, ['I already have a HiKorea booking, can I still go?', 'I already reserved a visit, is it valid?', 'How do I cancel my HiKorea booking?']],
    ['ko', has(CENTER[0], 'ko', /예약/), center, ['KVAC 예약 없이 가도 돼요?', '비자센터 예약 어떻게 해요?', '비자센터 그냥 가도 돼요?', '비자 신청 예약해야 해요?', '비자 접수하러 갈 때 예약 필요해요?']],
    ['en', has(CENTER[0], 'en', /book/), center, ['How do I reserve a KVAC visit?', 'Can I visit KVAC without a reservation?', 'Is a reservation required at the visa center?', 'How to make an appointment at the visa center?', 'Can I walk in at KVAC?']]
  ]) if (on) for (const q of asks) { const h = first(q, lang); if (!ok(h)) wrong.push(`${q}: ${say(h)}`); }
  assert.deepEqual(wrong, []);
});

test('「무엇 없이 돼요?」는 그것을 적은 줄로 답하고, 한국어를 몰라도 된다는 줄은 한국어를 물을 때만 답이다', () => {
  const wrong = [];
  for (const [lang, q, re] of [['ko', '잔고증명 없이 비자 나와요?', /잔고 ?증명/], ['ko', '아포스티유 없이 돼요?', /아포스티유/], ['ko', '졸업증명서 없이 지원 돼요?', /졸업/], ['ko', '전주대 면접 없이 갈 수 있어요?', /면접/], ['ko', '여권 없이 지원할 수 있어요?', /여권/], ['ko', '번역 없이 내도 돼요?', /번역/], ['ko', '유학원 없이 비자 신청할 수 있어요?', /직접|유학원/], ['ko', '한국어 없이 지원 돼요?', /한국어/], ['ko', '토픽 없이 돼요?', /한국어|TOPIK/],
    ['en', 'Can I apply without an apostille?', /apostille/i], ['en', 'Can I apply without a passport?', /passport/i], ['en', 'Can I apply without an interview?', /interview/i], ['en', 'Can I get a visa without a bank statement?', /₩|bank/i], ['en', 'Can I apply without Korean?', /Korean|TOPIK/]]) {
    const h = first(q, lang);
    if (!re.test(h?.line || '') || (!/한국어|토픽|Korean/.test(q) && /몰라도|TOPIK은 필수가 아니|TOPIK is not required/.test(h.line))) wrong.push(`${q}: ${say(h)}`);
  }
  assert.deepEqual(wrong, []);
});

test('아주 긴 글이나 기호뿐인 글을 넣어도 멈추지 않고 답한다', () => {
  for (const lang of ['ko', 'en']) for (const q of ['a'.repeat(80000), '가'.repeat(80000), '1'.repeat(5000), '[.*+?^$(){}|\\]', '( ( ( (', `${'토픽 '.repeat(400)}접수 언제예요?`]) {
    const from = performance.now();
    assert.ok(Array.isArray(find(q, lang).hits), q.slice(0, 20));
    assert.ok(performance.now() - from < 3000, `${lang} ${q.slice(0, 20)}: ${Math.round(performance.now() - from)}ms`);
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
