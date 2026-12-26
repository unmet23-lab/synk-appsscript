import { GOALS, OPPORTUNITIES, OFFICIAL_LINKS, EXISTING_TOOLS, PATH_SCENES, GOAL_SCENES, TRACK_TEXT, RESERVE_URL, STUDY_CHECK_URL, VR_HUB_URL, VR_PHRASEBOOK_URL } from './content.mjs';
import { createPathSession } from './account.mjs';
import { renderAccountPanel, renderAccountNotice, getAccountErrorMessage } from './account-ui.mjs';
import { createJobsFeed, renderJobs, updateJobSections, jobOpportunity } from './jobs-ui.mjs';
import { SCHEMA_VERSION, STORAGE_KEY, createInitialState, normalizeState, updateProfile, upsertTask, confirmTask, getNextTask } from './state.mjs';
import { PROGRAMS, RULES, rulesAt, programsFor } from './study-data.mjs';
import { createProfileStore, createProfile, setField, toggleCompare, parseWhole, GUEST_OWNER, MAX_DATES, addDate, removeDate, confirmDate, keepDates, toggleChannel, setTarget, toggleDoc, isAppliedMark, toggleApplied } from './study-profile.mjs';
import { normalizeProfile as normalizeStudyProfile } from './study-profile.mjs';
import { createStudyAccount } from './study-account.mjs';
import { renderStudyConsent, renderStudyNotices, renderStudyAccountSettings, RENEW_TEXT, DELETED_TEXT } from './consent-ui.mjs';
import { POSTS, allPosts, findDate, endDay, dateStatus } from './channel-data.mjs';
import { renderChannels, renderPost, renderUpcoming, renderNews, icsText } from './channel-ui.mjs';
import { renderPath, renderPathCard, renderPathPick, pathTarget, pathPlanSay, pathCardStage, stageCounts, PATH_TEXT } from './path-ui.mjs';
import { renderPrep, renderPrepStart } from './prep-ui.mjs';
import { handleServiceFeesEvent } from './service-fees-ui.mjs';
import { docsFor, translateKindOf, translateKindChoice } from './docs-data.mjs';
import { renderTranslate, draftText, countText as trCountText, ERROR_TEXT } from './translate-ui.mjs';
import { splitPasted, maskLines, validateTranslateRequest, validateTranslateReply, validateCheckReply, draftRows, TRANSLATE_CONSENT_VERSION } from './translate-shape.mjs';
import { docCheckItems, docCheckRows, validateDocCheckRequest, validateDocCheckReply, DOC_CHECK_CONSENT_VERSION } from './doc-check.mjs';
import { renderDocCheck, dcCanSend, dcMarkKey, DC_ERROR_TEXT } from './doc-check-ui.mjs';
import { INTERVIEW_PROGRAMS } from './interview-shape.mjs';
import { freshText } from './freshness.mjs';
import { createAskController } from './ask-app.mjs';
import { createSettleController } from './settle-app.mjs';
import { createCareController } from './care-app.mjs';
import { createArrivalController } from './settle-90d-ui.mjs';
import { createLadderController } from './career-ladder-app.mjs';
import { renderUniv, renderUnivDetail, renderUnivCompare, renderCond, renderCondResult, renderStudyEntry, studyCountSay, condHint, STUDY_FILTERS, GRADE_MAX, FUNDS_MAX_MAN } from './study-ui.mjs';
import { frame, NAV_OF, capHtml, ico, onboardScreen, todayScreen, univScreen, univCap, compareCap, practiceScreen, practiceCap, docsCap, docsStrip, jobsCap, askCap, arrivalCap, moreSheet, photoOf, roadPeek, workRows, companies, evidenceHtml, NAV } from './view-ui.mjs';
import { createHands, focusKey, refocus } from './hands.mjs';
import { PHOTOS, viewCtx, road, docGroups, programRows, practiceScenes, uniPhoto, studyToday, docItem, stayToday, jobRows } from './view-data.mjs';
import { splitProgramName } from './home-feed.mjs';
import { viewText } from './view-text.mjs';
import { findEvidence } from './evidence.mjs';

void SCHEMA_VERSION; void STORAGE_KEY;
const root = document.getElementById('app');
const announcer = document.getElementById('announcer');
// 손(hands.mjs)은 화면 듣기가 다 선 뒤에 켠다. 그 전에 그려도 손이 없으면 그리기만 한다.
let hands = null, undoSlot = null;

// 화면 결: 시안 A 「시네마 스테이지」(2026-12-08 확정) — 딥 옵시디언 다크 위 대형 실사 무대와 우측 결정 패널, 1px 헤어라인 구획.
const DICT = {
  langLabel: ['언어', 'Language'], navLabel: ['주요 메뉴', 'Main menu'],
  today: ['오늘', 'Today'], channels: ['채널', 'News'], univ: ['대학', 'Schools'], explore: ['찾기', 'Explore'], prepare: ['준비', 'Prepare'], help: ['도움', 'Help'], profile: ['나', 'Me'],
  signIn: ['로그인', 'Sign in'], myAccount: ['내 계정', 'My account'], ask: ['물어보기', 'Ask'],
  q1: ['지금 어떤 준비를 하고 있나요?', 'What are you preparing for right now?'],
  obT1: ['한국에서 쓸', 'Pick the first card'], obT2: ['첫 카드를 골라 보세요.', 'you’ll carry in Korea.'],
  obLead: ['지금 준비 중인 목표에 맞는 카드를 고르면 첫 화면이 그 준비에 맞춰져요.', 'What are you preparing for right now? Pick a card and your first screen will match it.'],
  startCard: ['시작하기', 'Start'], browse: ['둘러보기', 'Browse first'],
  obFine: ['목표는 나중에 바꿀 수 있어요.', 'You can change your goal later.'], fineTune: ['조금 더 맞추기', 'Fine-tune'],
  obHint: ['카드를 누르면 앞으로 나와요.', 'Tap a card to bring it forward.'], picked: ['고른 카드', 'Your card'],
  step2: ['선택 · 조금 더 맞추기', 'Optional · Fine-tune'],
  next: ['다음', 'Next'], skip: ['건너뛰기', 'Skip'], back: ['이전', 'Back'], cancel: ['취소', 'Cancel'], start: ['시작하기', 'Start'], save: ['저장', 'Save'],
  q2: ['조금 더 알려 주세요.', 'Tell us a little more.'], q2lead: ['모두 선택 사항이에요.', 'Everything here is optional.'],
  interests: ['관심 있는 것', 'Interests'], secondary: ['함께 보고 싶은 목표', 'Other goals to follow'], location: ['지금 있는 곳', 'Where you are now'],
  locHint: ['목표에 맞춰 미리 골라 두었어요. 언제든 바꿀 수 있어요.', 'Pre-selected from your goal. You can change it.'],
  abroad: ['해외', 'Abroad'], korea: ['한국', 'Korea'], unknown: ['정하지 않음', 'Not decided'],
  myCard: ['내 목표', 'Your goal'], changeCard: ['목표 바꾸기', 'Change goal'], pickCard: ['목표 고르기', 'Pick a goal'], nextStep: ['다음 한 걸음', 'Next step'],
  hNone1: ['오늘은 여기부터 시작해요.', 'Start here today.'], hNone2: ['기회를 둘러보고 하나를 골라 보세요.', 'Browse and pick one to prepare.'],
  hNone2Study: ['대학을 둘러보고 과정 하나를 골라 보세요.', 'Browse universities and pick a program.'],
  hPick1: ['과정을 골랐어요.', 'You picked a program.'], hPick2: ['이제 원서 서류를 챙길 차례예요.', 'Now it’s time to gather your application documents.'],
  hSent1: ['원서를 냈어요.', 'Your application is in.'], hSent2: ['이제 발표와 다음 날짜를 직접 확인해요.', 'Now check the results and next dates yourself.'],
  hDraft1: ['첫 단계를 마쳤어요.', 'You finished the first step.'], hDraft2: ['이제 자료를 준비할 차례예요.', 'Now it’s time to prepare your materials.'],
  hDone1: ['세 단계를 모두 마쳤어요.', 'All three steps completed.'], hDone2: ['이제 공식 창구에 낼 차례예요.', 'Now it’s time to submit through the official channel.'],
  doneNext: ['다른 기회도 하나 더 준비해 볼까요?', 'Prepare for one more opportunity?'],
  nT1: ['어디서부터 시작할까요?', 'Where would you like to start?'], nT2: ['하나를 고르면 그 준비에 맞는 화면이 열려요.', 'Pick one to open the screen for that goal.'],
  stampsLabel: ['준비의 세 칸', 'Three steps'], sDone: ['마침', 'Done'], sNow: ['지금', 'Now'], sNext: ['다음', 'Next'],
  j1: ['기회 찾기', 'Find opportunities'], j2: ['자료 준비', 'Prepare materials'], j3: ['직접 확인', 'Check it yourself'],
  n1: ['실제 정보와 연습용 예시를 구분해 둘러봐요.', 'Browse real information and practice examples, clearly labeled.'],
  n2: ['내 말로 답변 초안을 적어 둬요.', 'Draft your answers in your own words.'],
  n3: ['직접 확인하고, 실제 제출은 공식 경로로 진행해요.', 'Review it yourself; submit only through official channels.'],
  resume: ['이어서 쓰기', 'Continue writing'], resumeS: ['작성 중 · 아직 확인 전이에요', 'Drafting · not reviewed yet'], viewPrep: ['내 준비 보기', 'View my preparation'],
  homeOpps: ['연습 예시', 'Practice examples'], demoSub: ['실제 기관이나 공고가 아니에요', 'Not real institutions or postings'],
  offSub: ['새 탭에서 열려요', 'Opens in a new tab'],
  jobsOff: ['채용 공고 연결을 준비하고 있어요. 현재 공고는 공식 사이트에서 확인해 주세요.', 'We are preparing to connect job listings. For current openings, please check the official sites.'],
  demoNote: ['연습용 예시예요. 실제 기관이나 공고가 아니니 실제 정보는 공식 안내에서 확인하세요.', 'Practice examples only, not real institutions or postings. Check official sources for real details.'],
  tools: ['SYNK의 다른 체험', 'Other SYNK experiences'], official: ['공식 안내', 'Official links'], officialBadge: ['공식', 'Official'], demo: ['예시', 'Example'],
  checked: ['확인일', 'Checked'], openNew: ['새 탭에서 열기', 'opens in new tab'],
  exploreTitle: ['기회 둘러보기', 'Explore opportunities'], exploreT2: ['실제 공고와 연습 예시를 구분해서 봐요.', 'Real postings and practice examples, kept apart.'],
  exploreT2Study: ['대학이 공개한 모집요강으로 과정을 비교해요.', 'Compare programs using the guides universities publish.'],
  all: ['전체', 'All'], filter: ['목표로 거르기', 'Filter by goal'], practice: ['연습 예시', 'Practice examples'],
  details: ['자세히', 'Details'], compareAdd: ['비교에 담기', 'Add to compare'], compareOn: ['비교 중', 'Comparing'], compareTitle: ['비교', 'Comparison'],
  compareMax: ['최대 3개까지 비교할 수 있어요.', 'You can compare up to 3.'], clearCompare: ['비교 비우기', 'Clear comparison'],
  requirements: ['준비할 내용', 'What to prepare'], prepareThis: ['이것 준비하기', 'Prepare for this'], backList: ['목록으로', 'Back to list'],
  prepareTitle: ['내 준비', 'My preparation'], prepareT2: ['작성하던 준비를 이어서 진행해요.', 'Pick up where you left off.'],
  noTasks: ['아직 시작한 준비가 없어요. 찾기에서 하나를 골라 보세요.', 'No preparation yet. Pick one in Explore.'],
  open: ['열기', 'Open'], draft: ['작성 중', 'Drafting'], done: ['준비 완료 · 미제출', 'Ready · Not submitted'],
  source: ['출처', 'Source'], srcK: ['지금 쓰는 준비', 'Now writing'], srcNote: ['연습용 예시예요. 실제 기관이나 공고가 아니에요.', 'A practice example, not a real institution or posting.'],
  liveNote: ['공식 채용 공고에서 가져왔어요. 조건은 원문에서 확인하세요.', 'From an official job posting. Check the original for conditions.'], reopen: ['다시 보기', 'View again'],
  edEyebrow: ['자료 준비', 'Prepare'], backPrep: ['내 준비', 'My preparation'],
  body: ['내 답변', 'Your answer'], savedGuest: ['이 탭에만 저장돼요', 'Stored only in this tab'], savedAccount: ['계정과 동기화돼요', 'Syncs with your account'],
  sealSlot: ['확인', 'Check'], confirmNote: ['준비 완료는 제출이 아니에요. 아무 곳에도 보내지 않아요.', 'Ready is not a submission. Nothing is sent anywhere.'],
  confirmCheck: ['내용을 직접 확인했고 실제 제출은 공식 경로로 한다는 점을 이해했어요', 'I reviewed this myself and understand real submission happens through official channels'],
  confirm: ['준비 완료로 표시', 'Mark as ready'], needBody: ['내용을 먼저 적어 주세요.', 'Please write something first.'], needCheck: ['확인 칸에 표시해 주세요.', 'Please tick the confirmation box.'],
  confirmed: ['준비 완료로 표시했어요. 아무 곳에도 제출되지 않았어요.', 'Marked as ready. Nothing was submitted anywhere.'],
  nextAction: ['다음 준비로', 'Go to next task'], exploreMore: ['다른 기회 보기', 'See other opportunities'], editInvalid: ['내용이 바뀌어 다시 확인이 필요해요.', 'Content changed; please confirm again.'],
  result: ['정리된 내용', 'Your summary'], missing: ['찾을 수 없는 항목이에요.', 'Item not found.'],
  helpTitle: ['도움 받기', 'Get help'], helpT2: ['물어볼 내용을 정리해요.', 'Draft what to ask.'],
  helpLead: ['공식 기관에 물어볼 질문을 정리해요. 답을 대신 판단하지는 않아요.', 'Draft a question for official sources. PATH does not judge answers.'],
  topic: ['주제', 'Topic'], general: ['일반 체류 안내', 'General stay info'], template: ['질문 틀', 'Question template'], copy: ['복사하기', 'Copy'],
  copied: ['복사했어요.', 'Copied.'], copyFail: ['복사하지 못했어요. 아래 글을 직접 선택해 복사하세요.', 'Copy failed. Select the text below and copy it manually.'],
  profileTitle: ['내 정보', 'Profile'], profileT2: ['계정, 목표, 언어, 저장', 'Account, goal, language and storage'], goal: ['내 목표', 'Your goal'], none: ['고르지 않음', 'Not selected'], lang: ['언어', 'Language'],
  changeGoal: ['목표 바꾸기', 'Change goal'], storage: ['저장 방식', 'Storage'],
  storageText: ['로그인하지 않으면 작성 내용은 이 탭에만 저장돼요. 로그인하면 이 탭의 자료를 계정으로 가져올지, 계정에 저장된 자료를 쓸지 고를 수 있어요. 공용 기기라면 사용 후 데이터를 지워 주세요.', 'Without signing in, drafts are saved only in this tab. When you sign in, you can choose to import this tab’s data into your account or use the data saved in your account. On a shared device, clear the data when you are done.'],
  deleteFail: ['저장된 데이터를 지우지 못했어요. 현재 상태는 그대로 두었어요.', 'Could not delete saved data. Your current state was kept as is.'],
  clear: ['이 탭의 PATH 데이터 지우기', 'Clear PATH data in this tab'], clearAsk: ['이 탭에 저장된 PATH 데이터를 지울까요?', 'Clear PATH data saved in this tab?'], cleared: ['지웠어요.', 'Cleared.'],
  blocked: ['저장된 데이터를 읽을 수 없어 저장을 멈췄어요. 원본은 그대로 두었고 현재 화면은 메모리로만 동작해요.', 'Saved data could not be read, so saving is paused. The original is untouched; this screen runs in memory only.'],
  reset: ['저장 데이터 초기화', 'Reset saved data'], resetAsk: ['읽을 수 없는 저장 데이터를 지우고 새로 시작할까요?', 'Delete unreadable saved data and start fresh?'],
  storeFail: ['이 탭에 저장하지 못했어요. 작성 내용은 화면에 남아 있어요.', 'Could not save in this tab. Your text stays on screen.'],
  pageAnn: ['페이지', 'page'],
  datesStore: ['「다가오는 날」은 계정에 저장되지 않고 이 탭에만 남아요. 탭을 닫거나 로그아웃하면 사라져요.', '“Coming up” dates are not saved to your account; they stay in this tab only and disappear when you close the tab or sign out.'],
  studyStore: ['「내 조건」(한국어, 성적, 준비한 돈)과 「다가오는 날」은 계정에 저장되지 않고 이 탭에만 남아요. 탭을 닫거나 로그아웃하면 사라져요.', '“My conditions” (Korean level, grades, funds) and “Coming up” dates are not saved to your account; they stay in this tab only and disappear when you close the tab or sign out.'],
  settleStore: ['「내 날짜」(체류 기간, TOPIK 유효기간, 시간제 취업 시간, 할 일)는 계정에 저장되지 않고 이 탭에만 남아요. 탭을 닫거나 로그아웃하면 사라져요. 「입국 첫 90일」의 입국일과 완료 표시도 마찬가지예요.', '“My dates” (period of stay, TOPIK validity, part-time hours, tasks) are not saved to your account; they stay in this tab only and disappear when you close the tab or sign out. The same goes for your arrival date and checks in “First 90 days”.'],
  meNote: ['한국어 급수, 준비한 돈, 목표, 지금 있는 곳, 입국일은 이 기기의 다른 SYNK 앱에서도 쓰여요. 따로 쓰시면 다른 앱에서 지워져요.', 'Your Korean level, funds, goal, location and arrival date are also used by other SYNK apps on this device. Turn this off to remove them from the other apps.'],
  studyStoreMe: ['「내 조건」의 성적과 「다가오는 날」은 계정에 저장되지 않고 이 탭에만 남아요. 탭을 닫거나 로그아웃하면 사라져요.', 'Your grades in “My conditions” and “Coming up” dates are not saved to your account; they stay in this tab only and disappear when you close the tab or sign out.'],
  settleStoreMe: ['「내 날짜」(체류 기간, TOPIK 유효기간, 시간제 취업 시간, 할 일)와 「입국 첫 90일」의 완료 표시는 계정에 저장되지 않고 이 탭에만 남아요. 탭을 닫거나 로그아웃하면 사라져요.', '“My dates” (period of stay, TOPIK validity, part-time hours, tasks) and your “First 90 days” checks are not saved to your account; they stay in this tab only and disappear when you close the tab or sign out.'],
  toolsLead: ['공식 안내와 별개인 SYNK 페이지예요. 새 탭에서 열리며 PATH 저장 내용과 분리돼요.', 'Separate SYNK pages, not official sources. They open in a new tab, apart from PATH data.'],
  // 시안 A 확정 문구표(docs/디자인/PATH_클라이언트_20261214/README.md 4절)
  launch: ['2027년 2월 정식 출시 예정', 'Official launch planned for February 2027'],
  heroTitle: ['한국 유학부터 첫 출근까지 한 화면에서 준비합니다', 'Prepare from studying in Korea to your first day at work, on one screen'],
  heroSubN: ['실제 대학 모집 요강 비교, 한국 일터 실사 VR 체험, {n}건의 실시간 한국 근무 공고를 지금 바로 이용할 수 있습니다.', 'Compare real admissions guides, try lifelike VR simulations of Korean workplaces and browse {n} live job postings in Korea right now.'],
  heroSub0: ['실제 대학 모집 요강 비교, 한국 일터 실사 VR 체험, 공식 채용 안내를 한 화면에서 확인할 수 있습니다.', 'Compare real admissions guides, try lifelike VR simulations of Korean workplaces and check official job links on one screen.'],
  vrTitle: ['지금 바로 체험하는 한국 일터와 면접', 'Korean workplaces and interviews to try now'],
  reserve: ['사전예약', 'Pre-register'],
  statVr: ['실사 VR', 'Live VR'], statVrV: ['7곳', '7 sites'], statProg: ['공개 과정', 'Programs'], statJobs: ['실시간 공고', 'Live jobs'],
  vrDoneBadge: ['완주함', 'Completed'],
  vrProgress: ['이 브라우저 실사 일터 완주 {n} / 7', 'Completed live VR workplaces in this browser: {n} / 7'],
  vrProgressNote: ['도장은 이 브라우저에만 저장되며 계정으로 전송되지 않습니다', 'Stamps stay only in this browser and are never sent to servers'],
  vrPhraseBtn: ['일터 표현 수첩 음성 듣기', 'Listen to workplace phrasebook'],
  statJobsOff: ['공식 공고 안내', 'Official postings'],
  basis: ['대학 공개 모집 요강 기준', 'Based on published university admissions guides'],
  disclaimer: ['입학과 비자, 채용 결과를 보장하지 않으며 공식 출처 확인을 돕습니다.', 'We do not guarantee admission, visas or hiring. We help you check official sources.'],
  // 확정 문구표에 없는 보조 문구(완료 보고에 따로 적는다)
  sceneMenu: ['장면 전환', 'Switch scene'], trackPick: ['목표를 고르면 첫 화면이 그 준비에 맞춰집니다.', 'Pick a goal and your first screen will match it.'],
  homeMore: ['내 준비 한눈에', 'My preparation at a glance']
};
const t = (k) => (DICT[k] || [k, k])[state.lang === 'en' ? 1 : 0];
const pick = (o) => (o ? o[state.lang] ?? o.ko : '');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const goalById = (id) => GOALS.find((g) => g.id === id);
const oppById = (id) => {
  const demo = OPPORTUNITIES.find((o) => o.id === id);
  if (demo) return demo;
  const saved = (session.document()?.savedJobs || []).find((j) => j.id === id);
  return saved ? jobOpportunity(saved) : undefined;
};
const say = (m) => { announcer.textContent = ''; setTimeout(() => { announcer.textContent = m; }, 30); };
/** 새 겉의 글(view-text.mjs). 옛 사전(DICT)은 깊은 화면이 그대로 쓴다. */
const VT = (k, v) => viewText(state.lang)(k, v);

// ── 다른 SYNK 앱과 함께 쓰는 상자(play-common/me) ──
// 말은 어디서나 고르신 말로 연다. 급수, 돈, 목표, 있는 곳은 함께 쓰기를 켜신 동안에만 적고 읽는다. 이 앱은 적으신 것이 이 탭에만 남는다고 말하기 때문이다.
const me = globalThis.SynkMe?.start('path') ?? null;
let spoken = me?.lang() ?? null; // 이 기기에서 마지막으로 고르신 말. 이 탭이나 계정에 남은 말보다 먼저고, 여기서 바꾸시면 그 말이 된다
/** 지금 문서. 보이는 말만 바꾸고, 계정에 두신 말은 다른 것을 고치실 때 함께 바뀐다. */
const mine = (doc = session.document()) => (doc?.state && spoken && doc.state.lang !== spoken ? { ...doc.state, lang: spoken } : doc?.state);
const tellMe = (what, v) => me?.pick(what, v); // 켜지 않으셨으면 상자가 받지 않는다. 비우시면 null을 준다
// 알려 주신 것은 비어 있는 칸에 골라만 둔다. 화면에 얹을 뿐 저장하지 않고, 누르시면 그때 이 앱의 값이 된다. 이번에 손대신 칸은 다시 채우지 않는다.
const SEATS = { goal: '첫 목표', topik: '한국어 급수', fundsWon: '준비한 돈', trip: '한국에 들어가는 날', results: '성적이 나오는 날', ladder: '일자리 사다리의 급수' };
const SEAT_FOCUS = { goal: '.goal-choice', topik: '[data-action="studySet"]', fundsWon: '#sx-funds', trip: '#today-arr-date', ladder: '[data-key="topik"]' };
const handled = new Set();
const seatOf = (key) => (handled.has(key) ? null : me?.seat(SEATS[key]) ?? null);
const whyHtml = (key, seat) => (seat ? `<p class="because"><span>${esc(seat.why(state.lang))}</span><button type="button" class="lk" data-action="meUndo" data-id="${key}">${esc(me.words(state.lang).undo)}</button></p>` : '');
/** 화면에 보일 조건과 그 까닭. 저장하는 자리는 이것이 아니라 studyProfile()을 쓴다. */
function shownStudy() {
  let profile = studyProfile();
  const why = {};
  for (const key of ['topik', 'fundsWon']) {
    const seat = profile[key] === null && !studyLocked() ? seatOf(key) : null;
    if (seat) try { profile = setField(profile, key, seat.value); why[key] = whyHtml(key, seat); } catch { /* 이 앱이 받지 않는 값이면 비워 둔다 */ }
  }
  return { profile, why };
}
/** 여기 이미 적어 두신 것을 알린다. 상자가 아직 모르는 것만 적히고, 다른 앱에서 하신 말씀은 덮지 않는다. 로그인하지 않으셨으면 창마다 따로 적히니, 다른 창에서 나중에 하신 말씀도 덮지 않는다. */
function tellKnown() {
  const p = studyProfile();
  me?.tell({ aim: byHand.linked ? null : state.primaryGoal, place: state.location !== 'unknown' && byHand.place === state.location ? state.location : null, grade: p.topik, fund: S.studyErrors.fundsWon ? null : p.fundsWon, trip: arrivalCtl.snapshot().arrivalDate }, !session.status().accountId);
}
const signedOut = () => studySettled && ['signed-out', 'unconfigured'].includes(session.status().accountStatus);
let sharedBefore = me?.sharing() ?? null, toldAs = null;
/** 그릴 때마다 맞춘다. 다른 창에서 함께 쓰기를 켜거나 끄셨을 수도, 쓰시는 분이 바뀌었을 수도 있다. */
function syncMe() {
  if (!me) return;
  const account = session.status().accountId || null, on = me.sharing();
  // 로그아웃하셨으면 그 계정에서 알린 것을 상자에서도 지운다. 계정에 남아 있어, 다시 로그인하시면 tellKnown()이 알린다.
  const left = !account && toldAs !== null && signedOut();
  if (account) toldAs = account; else if (left) { toldAs = null; me.forget(); }
  if (me.meet() || left || on !== sharedBefore) { sharedBefore = on; handled.clear(); tellKnown(); }
}
const sharingHtml = () => {
  const on = me?.sharing() ?? null; if (on === null) return ''; // 아직 여쭙지 않았으면 이 줄도 없다
  const w = me.words(state.lang);
  return `<p>${esc(on ? w.on : w.off)}${on ? `. ${t('meNote')}` : ''}</p><button type="button" class="btn-line" data-action="meShare">${esc(on ? w.stop : w.join)}</button>`;
};
/** 다른 앱에서 알려 주신 것으로 지금 화면이 달라질 때, 여기서도 쓸지 한 번 여쭙는다. */
let inviting = 0;
function inviteSoon() {
  clearTimeout(inviting);
  if (!me || me.sharing() !== null) return;
  const page = S.page, on = (...pages) => S.page === page && pages.includes(page), open = (key) => STUDY_ON && !studyLocked() && studyProfile()[key] === null;
  inviting = setTimeout(() => {
    if (S.page !== page || document.hidden) return;
    // 카드의 모양을 받는 사이 다른 화면으로 가시거나 손수 고르셨을 수 있어, 자리마다 그때의 화면을 보고 답한다.
    me.invite({ lang: () => state.lang, foot: 'mine', slots: {
      [SEATS.goal]: () => on('onboard', 'today') && !state.primaryGoal,
      [SEATS.topik]: () => open('topik') && (on('univ', 'cond') || (on('today') && state.primaryGoal === 'study' && !studyProfile().target)),
      [SEATS.fundsWon]: () => on('cond') && open('fundsWon'),
      [SEATS.ladder]: () => on('ladder') && !handled.has('ladder'),
      [SEATS.results]: (day) => on('today') && CHANNEL_ON && !studyProfile().dates.some((d) => d.start === day && /^topik/.test(d.id)), // 소식에서 같은 발표일을 이미 넣으셨으면 달라지지 않는다
      [SEATS.trip]: () => on('today') && state.primaryGoal === 'student' && !arrivalCtl.snapshot().arrivalDate
    }, done: () => render(false) });
  }, 700);
}

// 움직임은 CSS 전환만 쓰고 prefers-reduced-motion: reduce에서 모두 끈다(스크립트 애니메이션 없음).

let state, blocked = false, storageError = false, localMutation = false, hadDoc = false, activeOwner = null, wasOnboarded = false;
let composingEl = null, composingOwner = null, deferredRender = false, deferredFocus = false, compTimer = null, pendingBackup = null;
function cancelComposition() { composingEl = null; composingOwner = null; deferredRender = false; deferredFocus = false; if (compTimer) { clearTimeout(compTimer); compTimer = null; } }
const ownerKey = () => { const st = session.status(); return `${st.mode ?? ''}:${st.accountId ?? ''}`; };
const ownerAccount = (key) => { const s = String(key ?? ''); return s.slice(s.indexOf(':') + 1); };
// 일자리 메뉴는 공고부터 보인다. 유학 거르기는 과정 입구만 남아 공고가 사라지므로, 유학 목표의 기본 거르기는 「전체」다(대학은 대학 메뉴가 맡는다).
const jobsFilter = (g) => (g && g !== 'study' ? g : 'all');
function resetForDoc(doc) {
  cancelComposition(); pendingBackup = null;
  S.workHours = {}; resetPathDraft(null);
  S.tr = null; S.dc = null;
  S.taskId = null; S.oppId = null; S.compare = []; S.step = 1; S.error = null; S.draft = newDraft();
  // 새 겉의 메모리 상태(펼친 줄, 미리 보는 걸음, 더 보기, 근거 찾기 기록, 서류 묶음)도 앞 문서 주인의 것이라 비운다.
  S.open = new Set(); S.peek = null; S.more = false; S.ev = null; S.docGroup = null;
  S.filter = jobsFilter(state.primaryGoal); S.help = state.primaryGoal || 'study';
  if (!doc?.state) S.page = 'profile';
  else if (!state.onboarded) S.page = session.status().canImportGuest ? 'profile' : 'onboard';
  else S.page = 'today';
}
// 「내 조건 · 대학」. 공개판(공개 묶음이 넣는 표시가 있는 화면)에는 예시 과정을 싣지 않는다. 실을 과정이 없으면 탭과 입구를 감춘다.
const PUBLIC_WEB = (() => { try { return document.querySelector?.('meta[name="synk-path-runtime"]')?.getAttribute('content') === 'public-web'; } catch { return false; } })();
const STUDY_PROGRAMS = programsFor(PROGRAMS, PUBLIC_WEB);
const STUDY_ON = STUDY_PROGRAMS.length > 0;
const STUDY_IDS = STUDY_PROGRAMS.map((p) => p.id);
// 채널: 손으로 쓴 글이 하나라도 있을 때만 탭을 연다. 「대학 소식」 글은 실을 과정에서 만든다(공개판에는 예시 과정이 없다).
const CHANNEL_POSTS = allPosts(STUDY_PROGRAMS);
const CHANNEL_ON = POSTS.length > 0;
// 조건은 계정 문서와 섞지 않고 이 탭에만 둔다. 저장값에 주인(손님 또는 계정 ID)을 함께 적는다.
// 손님이 넣은 조건은 로그인한 계정이 이어받는다. 주인이 다른 계정이거나 로그아웃 · 세션 만료로 손님이 되면 지운다(공용 기기).
// 시작할 때는 계정 상태가 정해지기 전이라 주인이 다르면 감추기만 하고, 정해진 뒤(studySettled)에 지운다.
const study = createProfileStore((() => { try { return sessionStorage; } catch { return null; } })());
let studySettled = false;
const studyOwnerNow = () => session.status().accountId || GUEST_OWNER;
function syncStudyOwner() {
  const now = studyOwnerNow(), saved = study.owner();
  if (saved === now) return false;
  if (saved === GUEST_OWNER) { study.setOwner(now); return false; }
  if (now === GUEST_OWNER && !studySettled) return false;
  study.clear(); if (now !== GUEST_OWNER) study.setOwner(now);
  byHandSet({ place: null });
  S.studyText = {}; S.studyErrors = {}; S.univId = null; S.univFilter = 'all';
  return true;
}
// 계정의 유학 준비 문서(3-1b). 동의한 학생의 조건은 계정 문서에, 동의 전 · 거부 · 손님은 탭 저장(study)에 둔다.
// 이 탭에서 이 계정의 동의를 확인했으면(CONSENT_SEEN_KEY) 계정을 못 쓸 때 탭으로 몰래 돌아가지 않고 고침을 막는다.
const CONSENT_SEEN_KEY = 'synk-path-study-consent-seen';
const tabStorage = () => { try { return sessionStorage; } catch { return null; } };
const seenGet = () => { try { return tabStorage()?.getItem(CONSENT_SEEN_KEY) || null; } catch { return null; } };
const seenSet = (id) => { try { if (id) tabStorage()?.setItem(CONSENT_SEEN_KEY, id); else tabStorage()?.removeItem(CONSENT_SEEN_KEY); } catch {} };
// 손수 고르셨는지. 주소(#arrival)가 정해 준 목표(linked)와, 목표를 고르실 때 저절로 채운 「지금 있는 곳」은 다른 앱에 알리지 않는다. place에는 손수 고르신 곳만 적는다
const HAND_KEY = 'synk-path-by-hand';
const byHand = (() => { try { return JSON.parse(tabStorage()?.getItem(HAND_KEY)) ?? {}; } catch { return {}; } })();
const byHandSet = (next) => { if (Object.keys(next).every((k) => (byHand[k] || null) === (next[k] || null))) return; Object.assign(byHand, next); try { tabStorage()?.setItem(HAND_KEY, JSON.stringify(byHand)); } catch { /* 이 창에서만 기억한다 */ } };
const goalPicked = (id) => { byHandSet({ linked: false }); handled.add('goal'); tellMe('aim', id); };
const CONSENT_REFUSED_KEY = 'synk-path-study-consent-refused';
const refusedGet = () => { try { return tabStorage()?.getItem(CONSENT_REFUSED_KEY) || null; } catch { return null; } };
const refusedSet = (id) => { try { if (id) tabStorage()?.setItem(CONSENT_REFUSED_KEY, id); else tabStorage()?.removeItem(CONSENT_REFUSED_KEY); } catch {} };
let studyAcctId = null;
let studyCompared = null;
let studyGone = false, studyConsentGone = false;
const studyAcct = createStudyAccount({ request: (op, v) => session.studyRequest(op, v), storage: tabStorage(), onChange: (sn) => {
  if (!studyAcctId) return;
  // 다른 곳에서 지워진 것을 처음 알았을 때: 앞의 「계정에 저장했어요」 같은 알림을 지우고, 계정에 닿지 못한 이 탭의 고침만 탭에 남긴다.
  // 동의를 거둔 뒤이므로 다시 묻지 않는다(「나」의 「계정에 저장하기」로는 다시 저장할 수 있다).
  if (sn?.deletedElsewhere && !studyGone) {
    S.flash = null; S.consentAsk = false; S.consentRefused = true; refusedSet(studyAcctId);
    const op = studyAcct.takeOrphan();
    // 그 고침은 studyAcctId 계정의 것이다. 세션 계정이 그새 바뀌었으면(조합 중이라 계정 맞춤이 늦을 때) 버린다.
    if (op && session.status().accountId === studyAcctId) { const base = tabStudyProfile(); if (study.owner() !== studyAcctId) { study.clear(); study.setOwner(studyAcctId); } try { study.set(op(base)); } catch {} }
  }
  studyGone = !!sn?.deletedElsewhere;
  // 다른 기기에서 동의가 바뀌어 이 탭의 고침을 버렸으면, 앞서 띄운 「…했어요 · 되돌리기」는 사실이 아니니 내린다.
  if (sn?.consentChanged && !studyConsentGone) { S.flash = null; if (undoSlot?.kind === 'study') dropUndo(); }
  studyConsentGone = !!sn?.consentChanged;
  if (sn?.phase === 'none') { if (seenGet() === studyAcctId) seenSet(null); studyCompared = null; S.studyChoice = false; }
  if (sn?.phase === 'choose') seenSet(studyAcctId);
  // 옛 판 동의 문서는 읽기만 된다: 동의를 확인한 탭으로 남기되(불러오지 못하면 막는다), 이 탭과 견주는 일은 다시 동의한 뒤로 미룬다.
  if (sn?.phase === 'consented' && sn.outdated) seenSet(studyAcctId);
  // 동의하는 중(서버 확인 전)에는 견주지 않는다: 실패하면 탭의 조건이 그대로 남아야 한다.
  if (sn?.phase === 'consented' && !sn.outdated && studyCompared !== studyAcctId && !S.consentBusy) settleStudy(sn);
  // 다시 묻는 화면을 보는 사이 다른 곳에서 다시 동의했거나 지웠으면 그 화면을 닫고 알린다(지금 계정 상태와 맞지 않는 글을 남기지 않는다).
  if (S.page === 'studyConsent' && S.consentRenew && !S.consentBusy && ((sn?.phase === 'consented' && !sn.outdated) || sn?.phase === 'none')) { closeRenew(sn.phase === 'none' ? 'deleted' : 'exists'); return; }
  render(false);
} });
// 이 계정의 동의 문서를 처음 받았을 때 한 번: 이 탭의 「동의 확인」을 남기고, 탭에도 넣은 것이 있으면 같으면 비우고 다르면 고르게 한다(고르기 전에는 지우지 않는다).
function settleStudy(sn) {
  studyCompared = studyAcctId; seenSet(studyAcctId);
  const tabP = tabStudyProfile();
  if (hasStudyData(tabP)) { if (sameStudy(tabP, sn.profile)) { study.clear(); study.setOwner(studyAcctId); } else S.studyChoice = true; }
}
// 연결이 돌아오면 올라가지 않은 변경을 다시 보낸다.
try { globalThis.addEventListener?.('online', () => { if (studyAcctId && studyAcct.snapshot().pending) void studyAcct.retry(); }); } catch {}
const STUDY_SCALARS = ['topik', 'gradePct', 'fundsWon', 'education', 'target'];
const STUDY_LISTS = { compare: (x) => x, channelsOff: (x) => x, dates: (x) => x.id, docs: (x) => x.id };
const hasStudyData = (p) => STUDY_SCALARS.some((k) => p[k] !== null && p[k] !== undefined) || Object.keys(STUDY_LISTS).some((k) => (p[k] || []).length > 0);
const sameStudy = (a, b) => JSON.stringify(normalizeStudyProfile({ ...a, v: 1 })) === JSON.stringify(normalizeStudyProfile({ ...b, v: 1 }));
// 판 충돌 때 계정 것 위에 다시 적용할 동작: 바뀐 칸만, 목록은 더하고 뺀 것만 옮긴다.
function studyDiff(before, after) {
  return (base) => {
    const out = { ...base };
    for (const k of STUDY_SCALARS) if (before[k] !== after[k]) out[k] = after[k];
    for (const [k, id] of Object.entries(STUDY_LISTS)) {
      const b = new Map((before[k] || []).map((x) => [id(x), x])), a = new Map((after[k] || []).map((x) => [id(x), x]));
      let list = (base[k] || []).filter((x) => !(b.has(id(x)) && !a.has(id(x))));
      for (const [key, v] of a) if (!b.has(key) || JSON.stringify(b.get(key)) !== JSON.stringify(v)) { const i = list.findIndex((y) => id(y) === key); if (i >= 0) list[i] = v; else list.push(v); }
      out[k] = list;
    }
    return normalizeStudyProfile({ ...out, v: 1 });
  };
}
function tabStudyProfile() {
  const o = study.owner();
  return o === GUEST_OWNER || o === studyOwnerNow() ? study.get() : createProfile();
}
/**
 * 지금 조건을 어디에 두는지: 'account'(동의함) · 'renew'(옛 판 동의라 다시 동의하기 전까지 계정 것을 읽기만) · 'blocked'(남은 초안 고르기,
 * 또는 이 탭에서 동의를 확인했는데 지금 계정을 못 씀) · 'wait'(동의를 확인한 탭에서 불러오는 중) · 'tab'.
 */
function studyStore() {
  if (!studyAcctId) return 'tab';
  const sn = studyAcct.snapshot(), phase = sn.phase;
  if (phase === 'consented') return sn.outdated ? 'renew' : 'account';
  if (phase === 'choose') return 'blocked';
  if (seenGet() === studyAcctId && phase === 'loading') return 'wait';
  if (seenGet() === studyAcctId && ['paused', 'error'].includes(phase)) return 'blocked';
  return 'tab';
}
const studyLocked = () => ['blocked', 'wait', 'renew'].includes(studyStore());
// 조건 · 날 · 과정 · 표시 · 비교 · 채널을 바꾸는 동작. 막힌 동안에는 받지 않는다(바꾼 것처럼 알리지 않게).
const STUDY_WRITE_ACTS = new Set(['channelShow', 'dateToggle', 'dateConfirm', 'datesClean', 'studySet', 'studyClear', 'pathPick', 'docToggle', 'prepApplied', 'studyCompare', 'studyCompareClear']);
function studyStoreNote() {
  const where = studyStore();
  if (where === 'wait') return accL('계정에 저장한 조건을 불러오는 중이에요.', 'Loading the conditions saved to your account.');
  if (where === 'renew') return accL(...RENEW_TEXT.note);
  if (where === 'blocked') return studyAcct.snapshot().phase === 'choose'
    ? accL('계정에 올라가지 않은 변경이 남아 있어요. 위에서 어느 쪽을 쓸지 고르면 조건을 고칠 수 있어요.', 'Some changes never reached your account. Choose which to use above, then you can change conditions.')
    : accL('계정에 저장한 조건을 지금 불러오지 못해 고칠 수 없어요. 위의 「다시 시도」를 눌러 주세요.', 'Your saved conditions could not be loaded, so they cannot be changed right now. Press Retry above.');
  return '';
}
function syncStudyAccount() {
  const id = session.status().accountId || null;
  if (id === studyAcctId) return;
  studyAcctId = id; studyCompared = null; S.consentAsk = false; S.studyChoice = false; S.consentRenew = false;
  if (refusedGet() && refusedGet() !== id) refusedSet(null);
  S.consentRefused = !!id && refusedGet() === id;
  if (!id) { studyAcct.close(); seenSet(null); refusedSet(null); return; }
  void studyAcct.open(id).then(() => { if (studyAcctId === id) { tellKnown(); render(false); } });
}
// 감춰 둔 남의 조건 위에 쓰지 않는다: 주인이 다르면 비우고 지금 주인 것으로 새로 쓴다.
function studyWrite(next, guard = null) {
  const where = studyStore();
  if (where === 'blocked' || where === 'wait' || where === 'renew') return studyProfile();
  if (where === 'account') {
    // 계정과 탭이 다르다고 묻는 중에 계정 쪽 조건을 고치면 계정 것을 고른 것으로 본다(옛 탭 값으로 나중에 덮지 않게).
    if (S.studyChoice) { study.clear(); study.setOwner(studyAcctId); S.studyChoice = false; }
    const before = studyProfile(), after = normalizeStudyProfile({ ...next, v: 1 });
    // guard: 되돌리기는 판 충돌로 다시 적용할 때도 계정 값이 누른 직후와 같을 때만 되쓴다(설계 6절).
    const diff = studyDiff(before, after), op = guard ? (base) => (guard(base) ? diff(base) : normalizeStudyProfile({ ...base, v: 1 })) : diff;
    try { studyAcct.write(after, op); } catch { /* 고르기 · 불러오기 중: 알림이 막힌 까닭을 보인다 */ }
    return after;
  }
  if (study.owner() !== studyOwnerNow()) { study.clear(); study.setOwner(studyOwnerNow()); }
  const out = study.set(next);
  // 로그인했고 계정에 동의 문서가 없으면 한 번 묻는다. 누른 동작은 이미 탭에 반영됐다.
  if (studyAcctId && studyAcct.snapshot().phase === 'none' && !S.consentRefused && hasStudyData(out)) S.consentAsk = true;
  return out;
}
function studyProfile() {
  const where = studyStore();
  if (where === 'blocked' || where === 'wait') return createProfile();
  const p = where === 'account' || where === 'renew' ? normalizeStudyProfile({ ...studyAcct.snapshot().profile, v: 1 }) : study.owner() !== studyOwnerNow() ? null : study.get();
  if (!p) return createProfile();
  return { ...p, compare: p.compare.filter((id) => STUDY_IDS.includes(id)) };
}
const STUDY_PAGES = ['today', 'prepare', 'path', 'univ', 'univDetail', 'univCompare', 'cond', 'channels', 'post'];
function studyNoticesHtml() {
  if (!STUDY_ON || !studyAcctId || !STUDY_PAGES.includes(S.page)) return '';
  const sn = studyAcct.snapshot();
  const renew = sn.phase === 'consented' && sn.outdated;
  return renderStudyNotices({ lang: state.lang, busy: !!S.consentBusy, ask: S.consentAsk && sn.phase === 'none', choice: S.studyChoice && sn.phase === 'consented' && !renew, drafts: sn.phase === 'choose', deleted: sn.deletedElsewhere, blocked: studyStore() === 'blocked' && sn.phase !== 'choose', pending: sn.phase === 'consented' && sn.sendFailed, renew, consentChanged: sn.consentChanged });
}
const session = createPathSession({
  configUrl: './config.json', storage: tabStorage(), lang: spoken,
  onDocument(doc) {
    state = mine(doc) || createInitialState(state?.lang || 'ko');
    const owner = ownerKey(), ready = !!doc?.state, onb = !!state.onboarded;
    const changed = activeOwner !== null && (owner !== activeOwner || (ready && !hadDoc) || (wasOnboarded && !onb));
    activeOwner = owner; hadDoc = ready; wasOnboarded = onb;
    if (changed) resetForDoc(doc);
    if (ready && studySettled && flushPendingArrivalHash()) return;
    if (!localMutation) render(false);
  },
  onStatus() { if (!localMutation) render(false); }
});
state = mine() || createInitialState('ko');
hadDoc = !!session.document()?.state;

const S = { consentAsk: false, consentRefused: false, consentMinor: null, consentGuardian: false, consentBusy: false, consentError: '', consentReturn: null, consentRenew: false, studyChoice: false,page: state.onboarded ? 'today' : 'onboard', step: 1, draft: null, filter: jobsFilter(state.primaryGoal), compare: [], oppId: null, taskId: null, help: state.primaryGoal || 'study', flash: null, copyMsg: null, error: null, scene: null, practiceOpen: false, univId: null, univFilter: 'all', studyText: {}, studyErrors: {}, channelId: null, postId: null, dateNote: null, docFull: false, ladderFrom: 'today' };
activeOwner = ownerKey(); wasOnboarded = !!state.onboarded;
S.workHours = {}; resetPathDraft(null);
// 새 겉의 화면 상태는 메모리에만 둔다: 펼친 줄, 미리 보는 걸음, 휴대폰 더 보기, 근거 찾기, 서류 묶음.
S.open = new Set(); S.peek = null; S.more = false; S.ev = null; S.docGroup = null;
function persist() { return commit(state); }
function commit(next) {
  if (!next) return false;
  if (!session.status().canEdit) {
    const err = session.status().error;
    const m = err ? getAccountErrorMessage(err, state.lang)
      : state.lang === 'en' ? 'You can\'t change data right now. Please check the save status in Profile.' : '현재는 자료를 바꿀 수 없어요. 내 정보에서 저장 상태를 확인해 주세요.';
    S.flash = esc(m); say(m); return false;
  }
  localMutation = true;
  try {
    session.updateState(next);
    state = mine();
    return true;
  } catch (e) {
    state = mine() || state;
    const m = getAccountErrorMessage(e, state.lang);
    S.flash = esc(m); say(m);
    return false;
  } finally {
    localMutation = false;
  }
}
// 목표, 언어, 지금 있는 곳: 저장이 막힌 손님도 이 탭 메모리에서 바꾼다(account.mjs updateChoice). 로그인한 계정이 잠긴 동안은 막는다.
const canChoose = (st = session.status()) => st.canChoose ?? st.canEdit;
function choose(next) {
  if (!next) return false;
  if (!canChoose()) {
    const err = session.status().error;
    const m = err ? getAccountErrorMessage(err, state.lang) : state.lang === 'en' ? 'You can\'t change data right now. Please check the save status in Profile.' : '현재는 자료를 바꿀 수 없어요. 내 정보에서 저장 상태를 확인해 주세요.';
    S.flash = esc(m); say(m); return false;
  }
  localMutation = true;
  try {
    session.updateChoice(next);
    state = mine();
    return true;
  } catch (e) {
    state = mine() || state;
    const m = getAccountErrorMessage(e, state.lang);
    S.flash = esc(m); say(m);
    return false;
  } finally {
    localMutation = false;
  }
}
function newDraft() {
  return { primaryGoal: state.primaryGoal, interests: [...(state.interests || [])], secondaryGoals: [...(state.secondaryGoals || [])], location: state.location || 'unknown' };
}

/* ── 그림 조각 ── */
const svg = (box, sw, p) => `<svg viewBox="0 0 ${box} ${box}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${p}</svg>`;
const ICON = {
  arrow: svg(20, 1.7, '<path d="M4 10h11.5M11 5.5 15.5 10 11 14.5"/>'),
  back: svg(20, 1.7, '<path d="M16 10H4.5M9 5.5 4.5 10 9 14.5"/>'),
  out: svg(20, 1.7, '<path d="M6 14 14 6M7.5 6H14v6.5"/>'),
  check: svg(20, 2.4, '<path d="m5 10.4 3.2 3.1L15 6.6"/>')
};

// 글쓰기의 확인 칸 표시: 체크 하나.
const doneMark = () => `<span class="done-mark" aria-hidden="true">${ICON.check}</span>`;
// 일터 실사 체험의 완주 도장(이 브라우저에만 있다). 연습 화면이 읽는다.
const VR_STAMP_KEY = 'synk-path-vr-stamps';
function readVrStamps() {
  try {
    const store = globalThis.localStorage;
    if (!store) return {};
    const raw = store.getItem(VR_STAMP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch { return {}; }
}
const vrUrl = (base, addLang = true) => {
  if (!addLang || state.lang !== 'en') return base;
  const hashIdx = base.indexOf('#');
  const head = hashIdx >= 0 ? base.slice(0, hashIdx) : base;
  const hash = hashIdx >= 0 ? base.slice(hashIdx) : '';
  return `${head}${head.includes('?') ? '&' : '?'}lang=en${hash}`;
};
const sceneById = (id) => PATH_SCENES.find((x) => x.id === id);
const sec = (title, sub, body, cls = '') => `<section class="sec${cls ? ` ${cls}` : ''}"><div class="sec-h"><h2>${title}</h2>${sub ? `<span>${sub}</span>` : ''}</div>${body}</section>`;
const head = (title, eyebrow, lead, title2) => `<header class="page-head">${eyebrow ? `<p class="eyebrow">${eyebrow}</p>` : ''}<h1 class="title page-title" tabindex="-1"><span>${title}</span>${title2 ? ` <span class="title-2">${title2}</span>` : ''}</h1>${lead ? `<p class="lead">${lead}</p>` : ''}</header>`;
const ext = (url, label) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}<span class="sr-only"> (${t('openNew')})</span></a>`;
function demoBadge(o) {
  if (o?.source === 'live') return `<span class="badge">${state.lang === 'en' ? 'Official job posting' : '공식 채용 공고'}</span>`;
  return `<span class="badge">${t('demo')}</span>`;
}
const liveLink = (o) => o?.source === 'live' && o.url ? `<p><a href="${esc(o.url)}" target="_blank" rel="noopener noreferrer">${state.lang === 'en' ? 'View original posting (opens in new tab)' : '원문 공고 보기 (새 탭)'}</a></p>` : '';
const findJobEntry = (id) => (jobsFeed.snapshot().jobs || []).find((j) => j.id === id) || (session.document()?.savedJobs || []).find((j) => j.id === id);
const oppRow = (o) => `<li><button type="button" class="row" data-action="detail" data-id="${esc(o.id)}"><span><b>${demoBadge(o)}${esc(pick(o.title))}</b><small>${esc(pick(o.summary))}</small></span><span class="row-go" aria-hidden="true">${ICON.arrow}</span></button></li>`;

const UNIV_PAGES = ['cond', 'univDetail', 'univCompare'];

// 「계정 저장됨」은 준비 글(계정 문서)의 표시다. 유학 조건이 계정에 없을 때(이 탭에만 · 다시 동의 전 · 못 불러옴) 조건을 다루는 화면에 남으면
// 조건이 계정에 저장된 것으로 읽힌다(아래 「이 탭에만 저장돼요」 · 「보기만 할 수 있어요」와 엇갈린다). 동의 화면도 같다.
// 오늘 · 준비는 준비 글도 함께 보이는 쪽이라 넣은 조건이 있을 때만 숨긴다. 저장 실패 · 오류 알림은 어디서나 그대로 둔다.
function hidesSavedStatus() {
  if (S.page === 'studyConsent') return true;
  if (!STUDY_ON || !studyAcctId || !STUDY_PAGES.includes(S.page)) return false;
  const where = studyStore();
  return where !== 'account' && (where !== 'tab' || !['today', 'prepare'].includes(S.page) || hasStudyData(studyProfile()));
}

// quiet = 첫 실행에서는 「로그인하지 않은 상태」 안내를 빼고(첫 화면을 카드에 양보), 오류 · 저장 실패 · 막힘만 보인다
function notices(quiet = false, noFlash = false) {
  const accSt = session.status();
  blocked = !!accSt.guestBlocked;
  storageError = accSt.error?.code === 'LOCAL_STORAGE_UNAVAILABLE';
  const guestStore = storageError && !accSt.signedIn;
  const plainGuest = !accSt.signedIn && !accSt.error;
  let h = guestStore || (quiet && plainGuest) ? '' : (renderAccountNotice({ ...accSt, shared: !!me?.sharing() }, state.lang) || '');
  if (hidesSavedStatus() && h.includes('data-state="saved"')) h = '';
  if (blocked) h += `<div class="notice error" role="alert"><p>${t('blocked')}</p><div class="actions"><button type="button" class="secondary" data-action="reset">${t('reset')}</button></div></div>`;
  h += `<div id="store-note" class="notice error" role="status"${storageError ? '' : ' hidden'}><span>${esc(VT('t.storeFail'))}</span>${guestStore ? ` <button type="button" class="text-button" data-action="accountRetry">${accL('다시 시도', 'Retry')}</button>` : ''}</div>`;
  h += studyNoticesHtml();
  if (S.flash && !noFlash) h += `<div id="flash" class="notice" role="status">${S.flash}</div>`;
  return `<div class="notices">${h}</div>`;
}

function officialList(goal) {
  const list = OFFICIAL_LINKS.filter((l) => goal === 'all' || l.goal === goal || l.goal === null);
  return `<ul class="rows">${list.map((l) => `<li><a class="row" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer"><span><b><span class="badge official">${t('officialBadge')}</span>${esc(pick(l.title))}</b><small>${esc(pick(l.summary))} · ${t('checked')} ${esc(l.checkedAt)}</small></span><span class="row-go" aria-hidden="true">${ICON.out}</span><span class="sr-only"> (${t('openNew')})</span></a></li>`).join('')}</ul>${freshHome(list)}`;
}
function freshHome(items) {
  const f = freshText(items, new Date());
  return f ? `<p class="fresh">${esc(pick(f))}</p>` : '';
}
const toolRows = () => `<ul class="rows">${EXISTING_TOOLS.map((x) => `<li><a class="row" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer"><span><b>${esc(pick(x.title))}</b><small>${esc(pick(x.summary))}</small></span><span class="row-go" aria-hidden="true">${ICON.out}</span><span class="sr-only"> (${t('openNew')})</span></a></li>`).join('')}</ul>`;

/* ── 찾기 · 자세히 ── */
function explore() {
  const f = S.filter;
  const filt = ['all', ...GOALS.map((g) => g.id)].map((id) => `<button type="button" class="chip" aria-pressed="${f === id}" data-action="filter" data-id="${id}">${id === 'all' ? t('all') : esc(pick(goalById(id).description))}</button>`).join('');
  // 실제 대학 과정이 있으면 유학 연습 예시(예시대학 A · B)는 싣지 않고, 학교 · 유학 거르기에서는 대학 탭으로 잇는다.
  const list = OPPORTUNITIES.filter((o) => (f === 'all' || o.goal === f) && !(STUDY_ON && o.goal === 'study'));
  const full = S.compare.length >= 3;
  // 학교 · 유학 거르기에는 공고도 연습 예시도 없고 대학 입구만 남아, 머리글도 대학으로 잇는다.
  let h = head(t('exploreTitle'), esc(VT('nav.explore')), '', t(STUDY_ON && f === 'study' ? 'exploreT2Study' : 'exploreT2')) + ladderCtl.cardHtml();
  h += `<div role="group" aria-label="${t('filter')}" class="chips filters">${filt}</div>`;
  if (['all', 'job', 'student'].includes(f)) h += jobsHtml(jobsFeed.snapshot());
  // 전체 거르기는 일자리 메뉴의 첫 모습이라 사진 글(회사가 직접 올린 공고)과 맞게 대학 입구를 싣지 않는다. 대학은 학교 · 유학 거르기와 대학 메뉴에서 연다
  if (STUDY_ON && f === 'study') h += renderStudyEntry(studyView());
  if (!list.length) return h + sec(t('official'), t('offSub'), officialList(f));
  h += `<details class="practice"${S.practiceOpen ? ' open' : ''}><summary><span>${t('practice')}</span><small>${t('demoSub')}</small></summary><p class="meta">${t('demoNote')}</p>`;
  h += `<ul class="rows opp-rows">${list.map((o) => {
    const on = S.compare.includes(o.id);
    return `<li class="opp"><div class="opp-text"><b>${demoBadge(o)}${esc(pick(o.title))}</b><small>${esc(pick(o.summary))}</small></div><div class="opp-acts"><button type="button" class="btn-line" data-action="detail" data-id="${o.id}">${t('details')}</button><button type="button" class="chip" aria-pressed="${on}" data-action="compare" data-id="${o.id}"${full && !on ? ' disabled' : ''}>${on ? t('compareOn') : t('compareAdd')}</button></div></li>`;
  }).join('')}</ul>`;
  if (full) h += `<p class="meta">${t('compareMax')}</p>`;
  if (S.compare.length) {
    h += `<div class="sec-h compare-h"><h2>${t('compareTitle')} (${S.compare.length}/3)</h2><button type="button" class="text-button" data-action="clearCompare">${t('clearCompare')}</button></div><div class="compare-grid">${S.compare.map(oppById).map((o) => `<div class="compare-item">${demoBadge(o)}<h3>${esc(pick(o.title))}</h3><ol class="reqs">${o.requirements.map((r, i) => `<li><b>${i + 1}</b>${esc(pick(r))}</li>`).join('')}</ol></div>`).join('')}</div>`;
  }
  h += '</details>';
  h += sec(t('official'), t('offSub'), officialList(f));
  return h;
}

function detail() {
  const o = oppById(S.oppId);
  if (!o) return head(t('missing')) + `<button type="button" class="btn-line" data-action="nav" data-page="explore">${t('backList')}</button>`;
  return `<article class="detail"><button type="button" class="back" data-action="nav" data-page="explore">${ICON.back}${t('backList')}</button><p class="eyebrow">${demoBadge(o)} ${esc(pick(goalById(o.goal)?.label))}</p><h1 class="title page-title" tabindex="-1"><span>${esc(pick(o.title))}</span></h1><p class="lead">${esc(pick(o.summary))}</p>${liveLink(o)}
<h2 class="h2">${t('requirements')}</h2><ol class="reqs">${o.requirements.map((r, i) => `<li><b>${i + 1}</b>${esc(pick(r))}</li>`).join('')}</ol>
<div class="actions"><button type="button" class="btn" data-action="${o.source === 'live' ? 'prepareJob' : 'prepareThis'}" data-id="${esc(o.id)}">${t('prepareThis')} ${ICON.arrow}</button></div></article>
${sec(t('official'), t('offSub'), officialList(o.goal))}`;
}

/* ── 내 준비 · 쓰기 ── */
const statusHtml = (task) => `<span class="status" data-state="${task.confirmedAt ? 'done' : 'draft'}">${task.confirmedAt ? t('done') : t('draft')}</span>`;
function tasksHtml() {
  let h = '';
  for (const g of GOALS) {
    const ts = state.tasks.filter((x) => x.goal === g.id);
    if (!ts.length) continue;
    h += sec(esc(pick(g.label)), '', `<ul class="rows">${ts.map((x) => { const so = oppById(x.sourceId); return `<li><button type="button" class="row" data-action="openTask" data-id="${esc(x.id)}"><span><b>${demoBadge(so)}${so ? esc(pick(so.title)) : t('missing')}</b><small>${statusHtml(x)}</small></span><span class="row-go" aria-hidden="true">${ICON.arrow}</span></button></li>`; }).join('')}</ul>`);
  }
  return h;
}
// 과정을 골랐으면 원서부터 입학까지의 여정 줄이 먼저 서고, 쓰던 자료는 그 아래에 둔다.
function prepare() {
  const journey = STUDY_ON ? renderPrep(prepView()) : '';
  if (journey) return `${journey}<div class="pv-rest">${tasksHtml()}${ladderCtl.cardHtml()}</div>`;
  const start = STUDY_ON && !studyLocked() && [null, 'study'].includes(state.primaryGoal) ? renderPrepStart(prepView()) : '';
  const rest = tasksHtml() || (start ? '' : `<p class="empty">${t('noTasks')}</p><div class="actions"><button type="button" class="btn" data-action="nav" data-page="explore">${t('exploreTitle')} ${ICON.arrow}</button></div>`);
  return head(t('prepareTitle'), t('prepare'), '', t('prepareT2')) + start + ladderCtl.cardHtml() + rest;
}

const countText = (v) => `${String(v || '').length.toLocaleString(state.lang === 'en' ? 'en-US' : 'ko-KR')} / 6,000${state.lang === 'en' ? '' : '자'}`;
function editor() {
  const task = state.tasks.find((x) => x.id === S.taskId);
  const o = task && oppById(task.sourceId);
  if (!o) return `${head(t('missing'))}<button type="button" class="btn-line" data-action="nav" data-page="prepare">${t('prepare')}</button>`;
  const goal = goalById(task.goal) ? task.goal : 'job';
  const st = session.status(), signed = st.signedIn;
  const savedOk = st.canEdit && !st.error;
  let h = `<div class="ed"><aside class="ed-stage" aria-label="${t('source')}" data-goal="${goal}">
<div class="ed-src"><span class="launch">${t('srcK')}</span><b>${t('source')}</b><p>${demoBadge(o)}<span>${esc(pick(o.title))}</span></p><small>${o.source === 'live' ? t('liveNote') : t('srcNote')}</small>${liveLink(o)}<button type="button" class="link" data-action="detail" data-id="${esc(o.id)}">${t('reopen')}</button></div></aside>
<div class="ed-main"><button type="button" class="back" data-action="nav" data-page="prepare">${ICON.back}${t('backPrep')}</button>
<p class="eyebrow">${t('edEyebrow')}</p><h1 class="title page-title" tabindex="-1"><span>${esc(pick(o.prompt))}</span></h1>
<ol class="reqs" aria-label="${t('requirements')}">${o.requirements.map((r, i) => `<li><b>${i + 1}</b>${esc(pick(r))}</li>`).join('')}</ol>
<section class="editor"><div class="field"><label for="body" class="field-label">${t('body')}</label>
<textarea id="body" maxlength="6000" aria-describedby="body-hint edit-err" data-action="body"${S.error === 'needBody' ? ' aria-invalid="true"' : ''}>${esc(task.body)}</textarea>
<div class="field-meta" id="body-hint"><span class="count" id="count">${countText(task.body)}</span>${savedOk ? `<span class="saved">${ICON.check}${signed ? t('savedAccount') : t('savedGuest')}</span>` : ''}</div></div>
<p id="task-status" class="task-status">${statusHtml(task)}</p>
<label class="check"><input type="checkbox" id="ack"${task.confirmedAt ? ' checked' : ''}><span class="box" aria-hidden="true">${ICON.check}</span><span>${t('confirmCheck')}</span></label>
<p id="edit-err" class="err" role="alert">${S.error ? t(S.error) : ''}</p>
<div class="confirm-row"><button type="button" class="btn" data-action="confirm">${t('confirm')}</button><span class="slot slot-sm${task.confirmedAt ? ' is-sealed' : ''}" id="seal-slot" aria-hidden="true">${task.confirmedAt ? doneMark() : t('sealSlot')}</span></div>
${S.flash ? `<div id="flash" class="notice flash-inline" role="status">${S.flash}</div>` : ''}<p class="fine">${t('confirmNote')}</p></section>`;
  if (task.confirmedAt) {
    const nx = getNextTask(state);
    h += `<div id="confirmed-result" class="result"><div class="sec-h"><h2>${t('result')}</h2>${demoBadge(o)}</div><div class="result-body">${esc(task.body)}</div>
<div class="actions">${nx && nx.id !== task.id && !nx.confirmedAt ? `<button type="button" class="btn" data-action="openTask" data-id="${esc(nx.id)}">${t('nextAction')} ${ICON.arrow}</button>` : ''}<button type="button" class="btn-line" data-action="exploreGoal" data-id="${task.goal}">${t('exploreMore')}</button></div></div>`;
  }
  return h + '</div></div>';
}

/* ── 도움 · 내 정보 ── */
function helpTemplate(topic) {
  const g = goalById(topic);
  const subj = g ? pick(g.label) : t('general');
  return state.lang === 'en'
    ? `Hello,\nI am contacting you about: ${subj}.\nMy current location: ${t(state.location || 'unknown')}.\n\n1. What official requirements apply to my situation?\n2. Which documents should I prepare, and where can I find the official list?\n3. Is there an official page or contact I should check first?\n\nThank you.`
    : `안녕하세요.\n다음 주제로 문의드립니다: ${subj}\n현재 있는 곳: ${t(state.location || 'unknown')}\n\n1. 제 상황에 적용되는 공식 요건은 무엇인가요?\n2. 준비해야 할 서류와 공식 목록은 어디에서 확인할 수 있나요?\n3. 먼저 확인해야 할 공식 페이지나 문의처가 있을까요?\n\n감사합니다.`;
}
function help() {
  const opts = [...GOALS.map((g) => [g.id, pick(g.label)]), ['general', t('general')]].map(([id, l]) => `<option value="${id}"${S.help === id ? ' selected' : ''}>${esc(l)}</option>`).join('');
  return head(t('helpTitle'), t('help'), t('helpLead'), t('helpT2')) + `<div class="field field-inline"><label for="topic" class="field-label">${t('topic')}</label><select id="topic" class="select" data-action="topic">${opts}</select></div>
<section class="sec"><div class="sec-h"><h2>${t('template')}</h2><button type="button" class="btn-line" data-action="copy">${t('copy')}</button></div>
${S.copyMsg ? `<p class="notice${S.copyMsg === 'copyFail' ? ' error' : ''}" role="status">${t(S.copyMsg)}</p>` : ''}<pre class="result-body" id="tpl">${esc(helpTemplate(S.help))}</pre></section>
${sec(t('official'), t('offSub'), officialList(S.help === 'general' ? 'none' : S.help))}
${sec(t('tools'), t('offSub'), `<p class="meta">${t('toolsLead')}</p>${toolRows()}`)}`;
}

function profile() {
  const g = goalById(state.primaryGoal);
  const accSt = session.status();
  return head(t('profileTitle'), '', '', t('profileT2')) + renderAccountPanel({ ...accSt, shared: !!me?.sharing() }, state.lang, { pendingBackup: !!pendingBackup && !!accSt.canConfirmBackup && pendingBackup.owner === ownerKey(), useRemote: !!pendingBackup?.useRemote }) + `<div class="settings">
<section class="settings-group"><h2>${t('goal')}</h2><p>${g ? esc(pick(g.label)) : t('none')}</p><button type="button" class="btn-line" data-action="changeGoal">${t('changeGoal')}</button></section>
<section class="settings-group"><h2 id="me-loc-h">${esc(VT('me.where'))}</h2><select id="me-loc" class="select" data-action="loc" aria-labelledby="me-loc-h">${['abroad', 'korea', 'unknown'].map((v) => `<option value="${v}"${(state.location || 'unknown') === v ? ' selected' : ''}>${esc(VT(`me.${v}`))}</option>`).join('')}</select></section>
<section class="settings-group"><h2 id="me-lang-h">${t('lang')}</h2><div class="seg" role="group" aria-labelledby="me-lang-h">${[['ko', '한국어'], ['en', 'English']].map(([id, nm]) => `<button type="button" data-action="setLang" data-id="${id}" aria-pressed="${(state.lang === 'en') === (id === 'en')}" lang="${id}">${nm}</button>`).join('')}</div></section>
<section class="settings-group"><h2>${t('storage')}</h2>${accSt.signedIn ? `<p>${state.lang === 'en' ? 'Syncs to your account. Please check the save status above.' : '계정에 동기화합니다. 위의 저장 상태를 확인해 주세요.'}</p>` : `<p>${t('storageText')}</p><button type="button" class="btn-line danger" data-action="clear">${t('clear')}</button>`}${STUDY_ON ? (studyStore() === 'tab' ? `<p>${t(me?.sharing() ? 'studyStoreMe' : 'studyStore')}</p>` : '') : CHANNEL_ON ? `<p>${t('datesStore')}</p>` : ''}${settleOn() ? `<p>${t(me?.sharing() ? 'settleStoreMe' : 'settleStore')}</p>` : ''}${sharingHtml()}</section>${STUDY_ON && accSt.signedIn ? renderStudyAccountSettings({ lang: state.lang, busy: !!S.consentBusy, phase: studyAcct.snapshot().phase, consent: studyAcct.snapshot().consent, outdated: studyAcct.snapshot().outdated, store: studyStore(), errorCode: studyAcct.snapshot().error?.code || null }) : ''}
<section class="settings-group"><h2>${t('helpTitle')}</h2><p>${t('helpLead')}</p><div class="acts"><button type="button" class="btn-line" data-action="nav" data-page="help">${t('helpTitle')}</button><a class="btn-line" href="${RESERVE_URL}" target="_blank" rel="noopener noreferrer">${t('reserve')}<span class="sr-only"> (${t('openNew')})</span></a></div></section>
<section class="settings-group me-photo"><h2>${esc(VT('me.photo'))}</h2><p>${esc(VT('me.photoText'))}</p><ul class="credits">${Object.values(PHOTOS).filter((p) => p.credit).map((p) => `<li><a href="${esc(p.credit.url)}" target="_blank" rel="noopener noreferrer">${esc(p.credit.file)}<span class="sr-only"> (${t('openNew')})</span></a>, ${esc(p.credit.by)}, ${esc(p.credit.license)}</li>`).join('')}</ul></section></div>`;
}

const studyView = () => ({ lang: state.lang, ...shownStudy(), results: seatOf('results'), programs: STUDY_PROGRAMS, rules: rulesAt(RULES, new Date()), now: new Date(), store: studyStore(), storeNote: studyStoreNote() });
const condView = () => ({ ...studyView(), persisted: study.persisted(), shared: !!me?.sharing(), text: S.studyText, errors: S.studyErrors });
// 날짜 목록 위 경고는 종류만 기억하고 그릴 때 지금 언어로 고른다(언어를 바꿔도 앞 언어로 남지 않게).
const DATE_NOTES = {
  full: ['다가오는 날이 서른 개라 더 넣을 수 없어요. 다가오는 날에서 하나를 뺀 뒤 넣어 주세요.', 'Coming up already has 30 dates. Remove one first.'],
  ics: ['이 브라우저에서는 달력 파일을 만들 수 없어요. 날짜를 직접 적어 두세요.', 'This browser cannot create the calendar file. Please note the date yourself.']
};
const dateNoteText = () => (DATE_NOTES[S.dateNote] ? accL(...DATE_NOTES[S.dateNote]) : '');
const channelView = () => ({ ...studyView(), posts: CHANNEL_POSTS, condOn: STUDY_ON, persisted: study.persisted(), note: dateNoteText() });
const channels = () => renderChannels({ ...channelView(), channelId: S.channelId });
const post = () => renderPost({ ...channelView(), postId: S.postId, workHours: S.workHours });
// 다가오는 날은 넣은 날이 하나라도 있으면 카드와 상관없이 오늘 화면에 둔다.
const upcomingHtml = () => {
  if (!CHANNEL_ON) return '';
  const v = channelView(), seat = v.results;
  return renderUpcoming({ ...v, results: seat && { day: seat.value, say: seat.why(state.lang), undo: me.words(state.lang).undo } });
};
// 새 소식도 카드와 상관없이 둔다. 채널 탭은 모두에게 열리고, 채널의 「오늘 화면에 보이기」가 이 자리를 가리킨다.
const newsHtml = () => (CHANNEL_ON ? renderNews(channelView()) : '');
const univ = () => renderUniv({ ...studyView(), filter: S.univFilter });
// 「이 과정으로 준비하기」 상자는 path-ui가 짓고 대학 자세히에 끼운다(study-ui ↔ path-ui가 서로 부르지 않게).
const univDetail = () => { const v = { ...channelView(), programId: S.univId }; return renderUnivDetail({ ...v, pathPick: renderPathPick(v, STUDY_PROGRAMS.find((p) => p.id === S.univId)) }); };
function resetPathDraft(target) {
  S.admission = {}; S.serviceFees = {}; S.prepStep = null; S.pathDraftTarget = target;
}
function pathView() {
  const view = channelView();
  if (S.pathDraftTarget !== view.profile.target) resetPathDraft(view.profile.target);
  return { ...view, admission: S.admission, serviceFees: S.serviceFees, docFull: S.docFull };
}
// 준비 탭: 나라를 묻지 않고 몽골에서 신청하는 몽골 학생의 비자 서류를 먼저 보인다(화면에 누구의 안내인지 적는다). 내 길에서 고른 나라가 있으면 그것을 따른다.
const prepView = () => ({ ...pathView(), step: S.prepStep, admission: { ...S.admission, nationality: S.admission.nationality || 'MN', visaApplicationCountry: S.admission.visaApplicationCountry || 'MN' } });
// 과정을 고르지 않은 채 서류를 열면 「대학 보기」 단추 하나 대신 세 과정 바로 고르기와 대학 목록 입구를 둔다(설계 5절, 검수 path-c-move-1216b Opus 대체 F3).
const path = () => {
  const v = pathView(), start = !pathTarget(v) && STUDY_ON && !studyLocked() && [null, 'study'].includes(state.primaryGoal) ? renderPrepStart(prepView()) : '';
  return renderPath(v, start) + askCtl.markerHtml();
};
const pathHtml = () => (STUDY_ON ? renderPathCard(pathView()) : '');
const univCompare = () => renderUnivCompare(studyView());
const cond = () => renderCond(condView());
const studyConsent = () => renderStudyConsent({ lang: state.lang, minor: S.consentMinor, guardian: S.consentGuardian, busy: S.consentBusy, error: S.consentError, renew: S.consentRenew });
// 서류 번역 초안(번역초안_설계.md). 원문과 초안은 이 메모리(S.tr)에만 둔다. 탭 저장 · 계정 문서 · 서버 어디에도 남기지 않는다.
// 다른 쪽으로 가면(초안이 있으면 확인받고) 지우고, 계정이 바뀌거나 로그아웃하면 지우며 그동안 온 응답은 버린다.
// 뒤로 가서 다시 연 서류(prog)는 그 서류를 보던 과정에서 찾는다. 지금 준비하는 과정은 바꾸지 않는다.
const docTarget = (x) => {
  const v = pathView();
  return pathTarget(x.prog && x.prog !== v.profile?.target ? { ...v, profile: { ...v.profile, target: x.prog }, admission: {} } : v);
};
const trDoc = () => {
  const t = S.tr && docTarget(S.tr);
  const d = t ? t.set.all.find((x) => x.id === S.tr.docId) : null;
  if (d) return { doc: d, rules: d.stage === 'visa' ? (t.set.visa.rules || []) : [...(t.set.program.rules || []), ...(t.set.program.unclear || [])] };
  // 로그인 복귀에는 서류 ID만 남는다. 번역할 서류는 복원하되 앞사람의 비자 조건은 이어받지 않는다.
  if (!S.tr?.loginReturn || t?.plan.status !== 'available') return null;
  const doc = docsFor(t.program)?.visa?.docs.find(item => item.id === S.tr.docId);
  return doc ? { doc, rules: [{
    ko: '비자 제출용 번역 기준은 국적과 신청 국가에 따라 달라요. 내 길에서 두 항목을 선택해 확인하세요.',
    en: 'Visa translation requirements depend on your nationality and where you apply. Select both in My path to check the guide.'
  }] } : null;
};
const translate = () => {
  const found = trDoc();
  return renderTranslate({ lang: state.lang, signedIn: session.status().signedIn === true, docName: found?.doc.name, rules: found?.rules || [], kindChoice: Boolean(S.tr && translateKindChoice(S.tr.docId)), tr: S.tr || {} });
};
const trMsg = (key) => (ERROR_TEXT[key] || ERROR_TEXT.unavailable)[state.lang === 'en' ? 1 : 0];
const trHidden = () => (state.lang === 'en' ? '[hidden number]' : '[가린 번호]');
const newTr = (docId) => ({ owner: ownerKey(), docId, kind: translateKindOf(docId) || 'grad', text: '', age: null, guardian: false, agree: false, phase: 'edit', error: null, notice: null,
  remaining: null, rows: null, drafts: null, sent: null, check: 'idle', compared: false, onlyFlagged: false, seq: 0 });
const trConsent = (tr) => ({ v: TRANSLATE_CONSENT_VERSION, age: tr.age, guardian: tr.age === 'teen', lang: state.lang === 'en' ? 'en' : 'ko' });
const trCanSend = (tr) => tr.phase !== 'sending' && (tr.age === 'adult' || (tr.age === 'teen' && tr.guardian)) && tr.agree === true && String(tr.text || '').trim().length > 0;
/** 실패를 화면 문장 열쇠로. 연결이 끊기거나 시간이 지나면 한 장이 쓰였을 수 있다(lost). */
function trFailKey(err) {
  const code = err?.code || '';
  if (code === 'NETWORK' || code === 'INVALID_TRANSLATE_REPLY' || code === 'INVALID_RESPONSE') return 'lost';
  if (code === 'NOT_MONGOLIAN') return 'language';
  return 'unavailable';
}
const trStale = (tr, seq) => S.tr !== tr || tr.seq !== seq || tr.owner !== ownerKey();
async function trSend() {
  const tr = S.tr;
  if (!tr || !trCanSend(tr)) return;
  const split = splitPasted(tr.text);
  if (split.error) { tr.error = split.error; render(false); root.querySelector('#tr-text')?.focus(); say(trMsg(split.error)); return; }
  const { lines, slots } = maskLines(split.lines);
  let body;
  try { body = validateTranslateRequest({ action: 'translate', request_id: crypto.randomUUID(), kind: tr.kind, lines, consent: trConsent(tr) }); }
  catch (err) {
    if (err?.code === 'NOT_MONGOLIAN') { tr.error = 'language'; render(false); root.querySelector('#tr-text')?.focus(); say(trMsg(tr.error)); return; }
    tr.notice = 'unavailable'; render(false); say(trMsg(tr.notice)); return;
  }
  const seq = ++tr.seq;
  Object.assign(tr, { phase: 'sending', error: null, notice: null });
  render(false); say(accL('한국어로 옮기는 중이에요. 1분쯤 걸려요. 이 화면을 열어 두세요.', 'Translating into Korean. This takes about a minute. Keep this screen open.'));
  let reply = null, failed = null;
  try { reply = validateTranslateReply(await session.translate(body), lines.length); } catch (err) { failed = err; }
  if (trStale(tr, seq)) return;
  if (reply && reply.remaining !== null) tr.remaining = reply.remaining;
  if (failed || reply.status !== 'done') {
    tr.phase = 'edit'; tr.notice = failed ? trFailKey(failed) : reply.status;
    render(false); root.querySelector('[data-action="trSend"]')?.focus(); say(trMsg(tr.notice)); return;
  }
  Object.assign(tr, { phase: 'draft', sent: { lines, slots, kind: body.kind }, drafts: reply.lines, rows: draftRows(lines, reply.lines, null, slots, trHidden()), check: 'idle', compared: false, copied: null });
  render(false); root.querySelector('.page-title')?.focus();
  say(accL('번역 초안이 나왔어요. 번역본이 아니에요. 이어서 다시 몽골어로 옮겨 비교해요.', 'The translation draft is ready. It is not a translation for submission. Next, it is translated back into Mongolian for a check.'));
  void trRunCheck(tr);
}
// 서류 점검(서류점검_모의면접_설계.md 1절). 붙여 넣은 글 · 찾은 줄 · 누른 표시는 이 메모리(S.dc)에만 둔다. 지우는 때는 번역 초안과 같다.
const dcDoc = () => {
  const t = S.dc && docTarget(S.dc);
  const doc = t ? t.set.all.find((x) => x.id === S.dc.docId && x.stage !== 'visa') : null;
  return doc ? { doc, src: t.set.program, program: t.program } : null;
};
const doccheck = () => {
  const found = dcDoc();
  return found ? renderDocCheck({ lang: state.lang, signedIn: session.status().signedIn === true, now: new Date(), doc: found.doc, src: found.src, programName: found.program.name, dc: S.dc }) : '';
};
const dcMsg = (key) => (DC_ERROR_TEXT[key] || DC_ERROR_TEXT.unavailable)[state.lang === 'en' ? 1 : 0];
const newDc = (docId) => ({ owner: ownerKey(), docId, text: '', age: null, guardian: false, agree: false, phase: 'edit', error: null, notice: null, remaining: null, rows: null, marks: new Set(), seq: 0 });
async function dcSend() {
  const dc = S.dc;
  if (!dc || !docCheckItems(dc.docId) || !dcCanSend(dc)) return;
  // 글의 언어는 가리지 않는다(답이 줄 번호뿐이다). 나머지 한도와 가리기는 번역 초안과 같다.
  const split = splitPasted(dc.text);
  if (split.error && split.error !== 'language') { dc.error = split.error; render(false); root.querySelector('#dc-text')?.focus(); say(dcMsg(split.error)); return; }
  let body;
  try {
    body = validateDocCheckRequest({ action: 'doc_check', request_id: crypto.randomUUID(), doc: dc.docId, lines: maskLines(split.lines).lines,
      consent: { v: DOC_CHECK_CONSENT_VERSION, age: dc.age, guardian: dc.age === 'teen', lang: state.lang === 'en' ? 'en' : 'ko' } });
  } catch { dc.notice = 'unavailable'; render(false); root.querySelector('[data-action="dcSend"]')?.focus(); say(dcMsg(dc.notice)); return; }
  const seq = ++dc.seq;
  Object.assign(dc, { phase: 'sending', error: null, notice: null });
  // 보내는 동안 단추가 막혀 초점이 사라지므로 기다림 안내로 옮긴다.
  render(false); root.querySelector('#dc-wait')?.focus(); say(accL('글에서 찾는 중이에요. 이 화면을 열어 두세요.', 'Looking through the text. Keep this screen open.'));
  let reply = null, failed = null;
  try { reply = validateDocCheckReply(await session.translate(body), dc.docId, body.lines.length); } catch (err) { failed = err; }
  if (S.dc !== dc || dc.seq !== seq || dc.owner !== ownerKey()) return;
  if (reply && reply.remaining !== null) dc.remaining = reply.remaining;
  if (failed || reply.status !== 'done') {
    dc.phase = 'edit'; dc.notice = failed ? (['NETWORK', 'INVALID_DOC_CHECK_REPLY', 'INVALID_RESPONSE'].includes(failed.code) ? 'lost' : 'unavailable') : reply.status;
    render(false); root.querySelector('[data-action="dcSend"]')?.focus(); say(dcMsg(dc.notice)); return;
  }
  // 화면에는 학생이 붙여 넣은 줄 그대로를 보인다(가린 번호는 보낼 때만 가린다).
  Object.assign(dc, { phase: 'done', rows: docCheckRows(dc.docId, reply.items, split.lines) });
  render(false); root.querySelector('#dc-result')?.focus();
  say(accL('글에서 찾은 줄이 나왔어요. 대학의 확인이 아니에요. 종이 서류와 맞춰 보세요.', 'The lines found in the text are ready. This is not a check by the university. Compare with the paper document.'));
}
// 대조가 끝나 쪽을 다시 그리면 id 없는 단추의 초점이 사라진다. 누르던 단추를 다시 찾아 돌려준다.
// data-action만으로는 탭 · 언어처럼 같은 동작의 다른 단추가 걸리므로 data-page · data-id까지 견주고, 같은 단추가 위아래에 둘이면 몇 번째였는지로 가른다.
function trFocusTarget(el) {
  if (!el || !root.contains(el) || el.id || !el.getAttribute('data-action')) return null;
  const parts = ['data-action', 'data-page', 'data-id'].filter((a) => el.getAttribute(a) !== null).map((a) => [a, el.getAttribute(a)]);
  if (!parts.every(([, v]) => /^[\w-]+$/.test(v))) return null;
  const sel = parts.map(([a, v]) => `[${a}="${v}"]`).join('');
  const at = [...root.querySelectorAll(sel)].indexOf(el);
  return at < 0 ? null : { sel, at };
}
function trRender() {
  const target = trFocusTarget(document.activeElement);
  render(false);
  if (target) [...root.querySelectorAll(target.sel)][target.at]?.focus();
}
// 손님이 번역 쪽이나 서류 점검 쪽에서 로그인하면 웹 로그인이 쪽을 새로 연다. 돌아온 뒤 같은 서류의 그 쪽을 다시 연다.
// 이 탭에 두는 것은 서류 줄 id와 누른 때뿐이다(글 · 초안 · 동의는 없다). 10분이 지나거나 다른 쪽으로 가거나 손님으로 돌아오면 지운다.
const TR_RETURN_KEY = 'synk-path-translate-return', TR_RETURN_MS = 10 * 60 * 1000;
const trReturnSet = (id, to) => { try { tabStorage()?.setItem(TR_RETURN_KEY, JSON.stringify(to ? { id, at: Date.now(), to } : { id, at: Date.now() })); } catch { /* 저장이 막힌 탭: 돌아오기만 없다 */ } };
const trReturnClear = () => { try { tabStorage()?.removeItem(TR_RETURN_KEY); } catch { /* 위와 같음 */ } };
// 로그인한 뒤 번역 쪽이 열리기 전에 저절로 거치는 쪽. 학생이 다른 쪽으로 가면 돌아올 값을 지운다(go · nav).
const TR_WAIT_PAGES = ['today', 'onboard', 'profile', 'studyConsent', 'translate', 'doccheck'];
function trReturnGet() {
  let raw = null;
  try { raw = tabStorage()?.getItem(TR_RETURN_KEY) ?? null; } catch { return null; }
  if (raw === null) return null;
  try {
    const v = JSON.parse(raw), age = Date.now() - v.at;
    const known = typeof v.id === 'string' && (v.to === 'doccheck' ? docCheckItems(v.id) : v.to === undefined && translateKindOf(v.id));
    if (known && Number.isFinite(age) && age >= 0 && age <= TR_RETURN_MS) return { id: v.id, to: v.to === 'doccheck' ? 'doccheck' : 'translate' };
  } catch { /* 깨진 값은 지운다 */ }
  trReturnClear();
  return null;
}
/** 돌아올 서류가 있고 계정과 조건이 준비됐으면 그 쪽을 연다(빈 쪽). 열었으면 true. 계정의 과정이 달라 그 서류가 없으면 열지 않는다. */
function trResume() {
  if (S.page === 'translate' || S.page === 'doccheck') { if (session.status().signedIn) trReturnClear(); return false; }
  if (S.tr || S.dc || S.page !== 'today' || !session.status().signedIn || !session.document()?.state || !state.onboarded) return false;
  const back = trReturnGet();
  // 계정의 조건을 아직 못 읽었거나 고르기를 기다리는 동안에는 열지 않고 기다린다.
  if (!back || studyLocked() || studyAcct.snapshot().phase === 'loading') return false;
  trReturnClear();
  if (back.to === 'doccheck') {
    S.dc = newDc(back.id);
    if (!dcDoc()) { S.dc = null; return false; }
  } else {
    S.tr = newTr(back.id);
    S.tr.loginReturn = true;
    if (!trDoc()) { S.tr = null; return false; }
  }
  S.page = back.to;
  return true;
}
async function trRunCheck(tr) {
  if (!tr?.sent || !tr.drafts) return;
  const seq = ++tr.seq;
  tr.check = 'checking'; render(false);
  let reply = null, failed = null;
  try {
    const body = validateTranslateRequest({ action: 'check', request_id: crypto.randomUUID(), kind: tr.sent.kind, lines: tr.sent.lines, drafts: tr.drafts.map((d) => d.ko), consent: trConsent(tr) });
    reply = validateCheckReply(await session.translate(body), tr.sent.lines.length);
  } catch (err) { failed = err; }
  if (trStale(tr, seq)) return;
  // 대조는 원장의 다른 연산(path.translate.check)이라 남은 장(초안 연산)을 바꾸지 않는다.
  if (failed || reply.status !== 'done') { tr.check = 'failed'; trRender(); say(accL('다시 옮겨 비교하지 못했어요. 초안은 이 화면에 남아 있으니 원문과 직접 비교해 보세요.', 'The back-translation check did not finish. The draft stays on this screen; compare it with the original yourself.')); return; }
  Object.assign(tr, { check: 'done', compared: reply.compared, rows: draftRows(tr.sent.lines, tr.drafts, reply.lines, tr.sent.slots, trHidden()) });
  trRender();
  const n = tr.rows.filter((r) => r.verdict === 'differs' || r.verdict === 'unsure').length;
  say(reply.compared ? accL(`비교를 마쳤어요. 뜻이 달라 보이는 줄이 ${n}곳 있어요.`, `Check finished. ${n} line(s) may differ in meaning.`) : accL('자동 대조를 하지 못했어요. 원문과 다시 옮긴 몽골어를 직접 비교해 보세요.', 'The automatic check did not run. Compare the original and the back-translation yourself.'));
}
const PAGES = { path, channels, post, univDetail, univCompare, cond, explore, detail, prepare, editor, help, profile, studyConsent, translate, doccheck, ask: () => askCtl.page(), askBrief: () => askCtl.briefPage(), settle: () => settleCtl.page() + arrivalCtl.cardHtml(), arrival: () => arrivalCtl.page(), ladder: () => ladderCtl.page(), care: () => careCtl.page() };
// 앞 화면 넷(첫 화면, 내 길, 대학, 연습)은 view-ui.mjs가 사진 글과 판을 함께 낸다. 나머지는 모듈이 낸 판에 사진과 사진 글을 붙인다.
const FRONT = { onboard: (V) => onboardScreen(V), today: (V) => todayScreen(V), univ: (V) => univScreen(V), practice: (V) => practiceScreen(V) };
const LOCKED_ACTIONS = ['prepareThis', 'confirm', 'body', 'prepareJob', 'saveJob', 'removeJob'];
// 고르기(목표, 언어, 지금 있는 곳)는 canChoose로 막는다: 저장이 막힌 손님도 메모리에서 고르고, 잠긴 계정만 막힌다.
const CHOICE_ACTIONS = ['pickGoal', 'setGoal', 'skip', 'loc', 'setLang', 'changeGoal'];
// 깊은 화면의 사진: 그 일이 속한 걸음의 사진이다.
const DEEP_PHOTO = { prepare: 'docs', channels: 'campus', post: 'campus', care: 'airport', univDetail: null, cond: 'campus', univCompare: null, translate: 'docs', doccheck: 'docs', settle: 'airport', detail: 'jobs', editor: 'jobs', ladder: 'jobs', askBrief: 'ask', profile: 'campus', help: 'ask', studyConsent: 'campus' };
// 소식 화면의 사진 위 제목은 메뉴 이름(소식)과 같게 둔다. 「새 소식」은 내 길 안의 칸 이름이다(검수 path-after-1217a Fable F2).
const DEEP_TITLE = { univDetail: 'u.detail', univCompare: 'cmp.title', channels: 'nav.news', post: 'nav.news', profile: 'nav.me' };
const WIDE = ['editor', 'post', 'channels', 'translate', 'doccheck', 'univCompare'];
/** 화면 함수가 함께 받는 값. 자료 계산(viewCtx)에 지금 목표, 펼친 줄, 공고, 입국일, 끼울 조각을 더한다. */
function vv() {
  const view = { ...pathView(), goal: state.primaryGoal }, T = viewCtx(view), st = session.status();
  const iv = Object.keys(INTERVIEW_PROGRAMS)[0] || null;
  const target = studyProfile().target, aim = state.primaryGoal ? null : seatOf('goal'), trip = seatOf('trip');
  const nt = getNextTask(state), task = nt && !nt.confirmedAt ? nt : null, so = task && oppById(task.sourceId);
  // 지원 준비(prepare)는 과제가 하나라도 있으면 늘 이 칸에서 연다. 다음 과제가 있으면 그 줄을 먼저 둔다.
  const drafts = state.tasks.length ? `<section class="sec" aria-labelledby="drafts-h"><div class="sec-h"><h2 id="drafts-h">${esc(VT('work.drafts'))}</h2></div>${task ? `<ul class="items"><li class="item"><button type="button" class="item-t solo" data-action="openTask" data-id="${esc(task.id)}"><span class="tx"><span class="nm">${so ? esc(pick(so.title)) : t('missing')}</span><span class="sub">${statusHtml(task)}</span></span></button></li></ul>` : ''}<p class="more-row"><button type="button" class="lk" data-action="nav" data-page="prepare">${esc(VT('work.prep'))}${ico('fwd')}</button></p></section>` : '';
  return {
    T, view, t: T.t, L: (ko, en) => (T.en ? en : ko), lang: state.lang, goal: state.primaryGoal, onboarded: !!state.onboarded,
    aim: aim?.value ?? null, trip: trip?.value ?? null, why: { ...view.why, goal: whyHtml('goal', aim), trip: whyHtml('trip', trip) },
    open: S.open, peek: S.peek, signedIn: !!st.signedIn, feed: jobsFeed.snapshot(), arrival: arrivalCtl.snapshot(),
    channelOn: CHANNEL_ON, studyOn: STUDY_ON, stamps: readVrStamps(), scene: S.scene, vrUrl,
    interviewId: INTERVIEW_PROGRAMS[target] ? target : iv, phraseUrl: vrUrl(VR_PHRASEBOOK_URL), lobbyUrl: vrUrl(VR_HUB_URL), ev: evNow(),
    x: { cases: askCtl.casesHtml(), upcoming: upcomingHtml(), care: careOn() ? careCtl.cardHtml() : '', ladder: ladderCtl.cardHtml(), settle: settleCtl.cardHtml(), drafts, study: STUDY_ON ? renderStudyEntry(studyView()) : '' },
  };
}
const pageNotices = () => (S.page === 'onboard' || S.page === 'profile' ? notices(true) : S.page === 'editor' ? notices(false, true) : notices());
/**
 * 서류 묶음 띠에서 묶음을 고르면 판에서도 그 묶음 머리로 옮긴다(검수 path-c-move-1216b Opus 대체 F2: 띠와 사진 글만 바뀌고 판은 그대로였다).
 * 움직임 없이 바로 옮긴다. 눌러서 골랐으면 초점도 그 머리에 두고, 화살표로 넘길 때는 옮기기만 한다.
 * scrollIntoView는 쓰지 않는다. 넘침을 숨긴 틀(.app-shell)까지 굴려 머리 막대를 화면 밖으로 밀어 올린다.
 * 넓은 화면은 판(.pane-body)이 굴러가니 판만, 좁은 화면은 문서가 굴러가니 문서를 머리 막대 아래까지 굴린다.
 */
function showDocGroup(i, focus = true) {
  const V = vv(), r = road(V.view, V.T), groups = r.target ? docGroups(r.target, V.T) : [];
  const g = groups[Math.min(i, groups.length - 1)], h = g && root.querySelector(`#sx-stage-${g.key}`);
  if (!h) return;
  if (typeof h.getBoundingClientRect === 'function') {
    const box = h.closest('.pane-body'), gap = 12;
    if (box && box.scrollHeight > box.clientHeight) box.scrollTop += h.getBoundingClientRect().top - box.getBoundingClientRect().top - gap;
    else {
      const bar = root.querySelector('.top')?.getBoundingClientRect().bottom || 0;
      globalThis.scrollBy?.(0, h.getBoundingClientRect().top - Math.max(0, bar) - gap);
    }
  }
  if (focus) { try { h.focus({ preventScroll: true }); } catch { h.focus(); } }
}
/** 지금 화면: { photo, cap, segs, strip, pane, dock, wide }. */
function screen(V) {
  const p = S.page;
  if (FRONT[p]) return FRONT[p](V);
  const pane = p === 'ask' ? askCtl.page(evidenceHtml(V, evNow())) : PAGES[p]();
  if (p === 'path') {
    const r = road(V.view, V.T), tg = r.target, groups = tg ? docGroups(tg, V.T) : [], i = Math.min(S.docGroup ?? 0, Math.max(0, groups.length - 1));
    const m = tg ? studyToday(r, V.T) : null;
    const dock = m ? `${m.ics && !m.closed ? `<button type="button" class="btn main" data-action="dateIcs" data-id="${esc(m.ics)}">${esc(VT('dock.ics'))}</button>` : ''}${m.source.url ? `<a class="btn line" href="${esc(m.source.url)}" target="_blank" rel="noopener noreferrer">${esc(VT('dock.guide'))}<span class="sr-only"> (${esc(VT('bar.newTab'))})</span></a>` : ''}` : '';
    return { photo: 'docs', label: VT('nav.path'), cap: docsCap(V, groups, i), strip: groups.length ? docsStrip(V, groups, i) : '', pane, dock };
  }
  if (p === 'arrival') return { photo: 'airport', label: VT('nav.arrival'), cap: arrivalCap(V), pane };
  if (p === 'explore') return { photo: 'jobs', label: VT('nav.explore'), cap: jobsCap(V, companies(V)), pane };
  if (p === 'ask') return { photo: 'ask', label: VT('nav.ask'), cap: askCap(V), pane };
  const photo = p === 'univDetail' ? uniPhoto(S.univId) : p === 'univCompare' ? (studyProfile().compare[0] ? uniPhoto(studyProfile().compare[0]) : 'campus') : DEEP_PHOTO[p] || 'campus';
  const cap = p === 'univCompare' ? compareCap(V) : p === 'univDetail' && STUDY_PROGRAMS.some((x) => x.id === S.univId) ? univDetailCap(V) : { title: VT(DEEP_TITLE[p] || `deep.${p}`) };
  return { photo, label: cap.title || '', cap, pane, wide: WIDE.includes(p), deep: true };
}
function univDetailCap(V) {
  const r = programRows(V.T).find((x) => x.id === S.univId), pr = STUDY_PROGRAMS.find((x) => x.id === S.univId);
  return r && pr ? univCap(V, r, pr) : { title: VT('u.detail') };
}
/** 화면 열쇠: 같은 열쇠면 다시 그린 뒤 밀린 자리를 되돌린다(설계 3절). */
// 내 길은 걸음(목표와 고른 과정)이 바뀌면 다른 화면이다.
const viewKey = () => [S.page, S.univId, S.postId, S.channelId, S.oppId, S.taskId, S.page === 'today' ? `${state.primaryGoal}|${studyProfile().target}` : ''].join('/');
let renders = 0; // 판을 다시 그린 횟수. 내 길 날짜 칸이 click 뒤로 미룬 다시 그리기를 다른 동작이 이미 했는지 본다.
function render(focus = true) {
  if (composingEl && root.contains(composingEl) && document.activeElement === composingEl) { deferredRender = true; deferredFocus = deferredFocus || focus; return; }
  composingEl = null;
  syncStudyOwner();
  syncStudyAccount();
  askCtl.sync();
  settleCtl.sync();
  arrivalCtl.sync();
  ladderCtl.sync();
  syncMe();
  careCtl.sync();
  backResume();
  if (S.page === 'care' && (!careOn() || !careCtl.open())) S.page = 'today';
  if (!STUDY_ON && (S.page === 'univ' || S.page === 'path' || UNIV_PAGES.includes(S.page))) S.page = 'today';
  if (!CHANNEL_ON && (S.page === 'channels' || S.page === 'post')) S.page = 'today';
  // 번역 초안: 계정이 바뀌었거나 로그아웃했으면 메모리의 원문과 초안을 지운다. 고른 서류가 없으면 내 길로.
  // 글도 초안도 없는 빈 쪽이면(손님이 이 쪽에서 로그인한 경우) 지우지 않고 새 계정의 빈 쪽으로 남긴다. 고른 나이 · 동의는 넘기지 않는다.
  // 빈 쪽을 새로 만들 때 로그인 복귀 표시는 같은 계정 ID일 때만 잇는다. 다른 계정이나 손님이 되면 비운다.
  if (S.tr && S.tr.owner !== ownerKey()) {
    const had = S.tr.phase !== 'edit' || S.tr.text;
    const sameAccount = ownerAccount(S.tr.owner) !== '' && ownerAccount(S.tr.owner) === ownerAccount(ownerKey());
    if (had) { S.tr = null; if (S.page === 'translate') S.flash = esc(trMsg('account')); }
    else S.tr = { ...newTr(S.tr.docId), prog: S.tr.prog, ...(S.tr.loginReturn && sameAccount ? { loginReturn: true } : {}) };
  }
  if (S.page === 'translate' && (!S.tr || !trDoc())) { S.tr = null; S.page = STUDY_ON ? 'path' : 'today'; }
  // 서류 점검도 같다: 계정이 바뀌면 붙여 넣은 글과 찾은 줄을 지운다. 글이 없으면 새 계정의 빈 쪽으로 남긴다.
  if (S.dc && S.dc.owner !== ownerKey()) {
    const had = S.dc.phase !== 'edit' || S.dc.text;
    if (had) { S.dc = null; if (S.page === 'doccheck') S.flash = esc(dcMsg('account')); } else S.dc = { ...newDc(S.dc.docId), prog: S.dc.prog };
  }
  if (S.page === 'doccheck' && (!S.dc || !dcDoc())) { S.dc = null; S.page = STUDY_ON ? 'path' : 'today'; }
  if (trResume()) focus = true;
  const accSt = session.status();
  const ae = document.activeElement;
  const keepId = !focus && ae && root.contains(ae) ? ae.id : '';
  const keepKey = !focus && !keepId ? focusKey(ae, root) : null;
  let selS = null, selE = null;
  if (keepId) { try { selS = ae.selectionStart; selE = ae.selectionEnd; } catch { selS = selE = null; } }
  // 로그인했는데 계정 자료가 아직 없으면 내 정보로 보낸다. 물어보기(맨 위 「위험해요」)와 그 요약 화면은 그대로 연다(설계 2절 5).
  if (accSt.signedIn && !session.document()?.state && S.page !== 'ask' && S.page !== 'askBrief') { S.page = 'profile'; S.draft = null; }
  if (!S.draft) S.draft = newDraft();
  if (!FRONT[S.page] && !PAGES[S.page]) S.page = state.onboarded ? 'today' : 'onboard';
  // 걸음 미리 보기는 사진 글만 바꾼 잠깐의 상태다. 판을 다시 그리면 지금 걸음으로 돌아온다.
  if (S.page === 'today') S.peek = null;
  if (undoSlot && undoSlot.owner !== ownerKey()) dropUndo();
  document.documentElement.lang = state.lang;
  const place = hands?.keep();
  const V = vv(), sc = screen(V);
  const openFolds = focus ? [] : [...root.querySelectorAll('[data-fold]')].filter((d) => d.open).map((d) => d.getAttribute('data-fold'));
  const nav = NAV.filter(([p]) => (p !== 'univ' && p !== 'path') || STUDY_ON);
  // 일자리 사다리는 연 화면(일자리, 내 길, 준비 일정)의 메뉴를 켠 채 둔다.
  renders += 1;
  root.innerHTML = frame(sc, { t: V.t, lang: state.lang, page: S.page, cur: S.page === 'ladder' ? NAV_OF[S.ladderFrom] || 'today' : null, nav, home: state.onboarded ? 'today' : 'onboard', signedIn: !!accSt.signedIn, more: S.more, sheet: S.more ? moreSheet(V) : '', notices: pageNotices(), cmp: !!sc.wide });
  for (const f of openFolds) { const d = root.querySelector(`[data-fold="${f}"]`); if (d) d.open = true; }
  const lock = (names) => root.querySelectorAll('[data-action]').forEach((c) => { if (names.includes(c.dataset.action) && 'disabled' in c) c.disabled = true; });
  if (!accSt.canEdit) {
    lock(LOCKED_ACTIONS);
    const ackLock = root.querySelector('#ack'); if (ackLock) ackLock.disabled = true;
  }
  if (!canChoose(accSt)) lock(CHOICE_ACTIONS);
  if (keepId) {
    const n = document.getElementById(keepId);
    if (n && !n.disabled) {
      try { n.focus({ preventScroll: true }); } catch { n.focus(); }
      if (selS != null && typeof n.setSelectionRange === 'function') { try { n.setSelectionRange(selS, selE ?? selS); } catch { /* not selectable */ } }
    }
  } else if (keepKey) refocus(keepKey, root, document);
  // 누른 단추가 사라졌으면(고른 뒤 줄이 바뀐 때) 초점을 판 제목에 둔다. 판 밖에 있던 초점은 건드리지 않는다.
  if (!focus && (keepId || keepKey) && !root.contains(document.activeElement)) {
    const h = root.querySelector('h1'); if (h) { try { h.focus({ preventScroll: true }); } catch { h.focus(); } }
  }
  hands?.restore(place, viewKey());
  hands?.showPhoto(sc.photo, photoOf(sc.photo));
  const h1 = root.querySelector('h1');
  const h1Text = h1 ? h1.textContent.replace(/\s+/g, ' ').trim() : '';
  document.title = `${h1Text} · PATH`;
  if (focus && h1) { try { h1.focus({ preventScroll: true }); } catch { h1.focus(); } say(h1Text); }
  noteView();
}
// 휴대폰과 브라우저의 뒤로 가기: 화면을 옮길 때마다 주소는 그대로 두고 기록만 한 칸 쌓아, 뒤로 가면 앱을 떠나지 않고 앞 화면이 열린다.
const VIEW_IDS = { univDetail: 'univId', post: 'postId', channels: 'channelId', detail: 'oppId', editor: 'taskId' };
// 번역 초안과 서류 점검은 어느 서류였는지만 적는다. 붙여 넣은 글과 결과는 기록에 남기지 않아, 뒤로 가면 같은 서류의 빈 화면이 열린다.
const docOf = (page) => (page === 'translate' ? S.tr : page === 'doccheck' ? S.dc : null);
const viewNow = () => { const k = VIEW_IDS[S.page], d = docOf(S.page); return { pathView: { page: S.page, ...(k ? { [k]: S[k] } : {}), ...(d ? { docId: d.docId, prog: d.prog || studyProfile().target } : {}) } }; };
let notedView = '', moving = false; // moving: go()로 옮기는 중. 계정 확인처럼 저절로 바뀐 화면은 쌓지 않고 지금 칸만 고친다.
let backView = null; // 다른 쪽에 다녀와 되살릴 앞 화면(readBackView). 계정과 조건을 다 읽으면 비운다.
let inPlace = false; // 해시 링크처럼 브라우저가 이미 한 칸을 쌓은 이동은 그 칸을 고쳐 쓴다.
function noteView() {
  if (backView) return; // 앞 화면을 되살리는 동안에는 그 칸을 덮어쓰지 않는다.
  const v = viewNow(), key = JSON.stringify(v);
  if (key === notedView) return;
  try { history[moving && notedView && !inPlace ? 'pushState' : 'replaceState'](v, ''); } catch { /* 기록을 못 쓰는 환경에서도 화면은 연다 */ }
  notedView = key;
}
/** 기록 한 칸이 가리키는 대학, 글, 서류를 메모리에 되돌린다. 서류는 글을 비운 채 연다. */
function takeView(v, newDoc) {
  const k = VIEW_IDS[v.page]; if (k) S[k] = v[k] ?? null;
  if (newDoc && v.page === 'translate') S.tr = { ...newTr(v.docId), prog: v.prog };
  if (newDoc && v.page === 'doccheck') S.dc = { ...newDc(v.docId), prog: v.prog };
}
// 면접 연습처럼 다른 쪽에 다녀오면 앱이 처음부터 다시 켜진다. 뒤로 가기로 돌아온 때만 보던 화면을 다시 연다(새로 고침과 새로 연 주소는 첫 화면이다).
// 앞 내용이 메모리에만 있던 화면(동의, 상담 요약, 시작)은 빈 채로 열지 않는다.
const BACK_SKIP = ['onboard', 'studyConsent', 'askBrief'];
function readBackView() {
  try {
    if (performance.getEntriesByType('navigation')[0]?.type !== 'back_forward') return null;
    const v = history.state?.pathView;
    return v && Object.hasOwn({ ...FRONT, ...PAGES }, v.page) && !BACK_SKIP.includes(v.page) ? v : null;
  } catch { return null; }
}
/** 계정과 조건을 읽는 동안 첫 화면으로 밀리면 보던 화면으로 다시 맞추고, 다 읽으면 끝낸다. 사람이 먼저 화면을 옮기면 go()가 거둔다. */
function backResume() {
  if (!backView) return;
  const v = backView, st = session.status();
  if (studySettled && studyAcct.snapshot().phase !== 'loading') backView = null;
  // 계정 자료를 못 읽었거나 손님 자료를 가져올지 고르셔야 하면 그 화면이 먼저다.
  if (!st.loaded || st.canImportGuest || (st.signedIn && !session.document()?.state)) return;
  const d = docOf(v.page), newDoc = !!v.docId && (d?.docId !== v.docId || d.prog !== v.prog);
  if (S.page === v.page && !newDoc) return;
  takeView(v, newDoc); S.page = v.page;
}
// 화면을 옮기면 맨 위에서 시작한다(앞 화면에서 내려 둔 자리에 머물러 뒤로 · 출처 줄이 머리 막대 밑에 숨지 않게).
const toTop = () => { try { if (typeof scrollTo === 'function') scrollTo(0, 0); } catch { /* 시험 환경 */ } };
/** 번역 초안과 서류 점검을 떠나도 되는지 먼저 묻는다. 떠나면 그 메모리를 지운다. 머물면 false. */
function leaveCheck(page) {
  if (S.page === 'translate' && page !== 'translate') {
    if (S.tr?.phase === 'draft' && !confirm(state.lang === 'en' ? 'Leaving this page deletes the draft. It is not stored anywhere. Leave?' : '이 화면을 떠나면 초안이 지워져요. 어디에도 저장하지 않아요. 떠날까요?')) return false;
    if (S.tr?.phase === 'sending' && !confirm(state.lang === 'en' ? 'The draft is still being made. If you leave, it is discarded and one of today’s 10 may still be used. Leave?' : '초안을 만드는 중이에요. 지금 떠나면 초안은 버려지고 오늘 한 장이 쓰일 수 있어요. 떠날까요?')) return false;
    S.tr = null; trReturnClear();
  } else if (S.page === 'doccheck' && page !== 'doccheck') {
    if (S.dc?.phase === 'done' && !confirm(accL('이 화면을 떠나면 찾은 줄과 붙여 넣은 글이 지워져요. 어디에도 저장하지 않아요. 떠날까요?', 'Leaving this page deletes the result and the pasted text. They are not stored anywhere. Leave?'))) return false;
    if (S.dc?.phase === 'sending' && !confirm(accL('글에서 찾는 중이에요. 지금 떠나면 결과는 버려지고 오늘 한 번이 쓰일 수 있어요. 떠날까요?', 'The search is still running. If you leave, the result is discarded and one of today’s 10 may still be used. Leave?'))) return false;
    S.dc = null; trReturnClear();
  } else if (!TR_WAIT_PAGES.includes(page)) trReturnClear();
  return true;
}
function go(page) {
  if (!leaveCheck(page)) return;
  backView = null;
  if (S.page === 'path' && page !== 'path') S.serviceFees = {};
  if (S.page !== page) { dropUndo(); S.peek = null; S.docGroup = null; }
  hands?.closeAll(false);
  S.prepStep = null; S.more = false;
  if (S.page === 'studyConsent' && page !== 'studyConsent') S.consentRenew = false; // 다시 묻는 화면의 상태는 그 화면을 떠나면 내린다.
  S.page = page; S.flash = null; S.dateNote = null; S.docFull = false; S.error = null; S.copyMsg = null; S.studyText = {}; S.studyErrors = {};
  moving = !returning;
  try { render(); } finally { moving = false; }
  toTop(); inviteSoon(); }
let returning = false; // 뒤로 가기로 앞 화면을 여는 중

function ensureTask(oppId) {
  const o = oppById(oppId);
  if (!o || !session.status().canEdit) return null;
  const id = o.goal + '-' + o.id;
  if (!state.tasks.some((x) => x.id === id) && !commit(upsertTask(state, { id, goal: o.goal, sourceId: o.id, body: '' }))) return null;
  return id;
}

function jobsHtml(feed) {
  return renderJobs({
    feed, lang: state.lang, savedJobs: session.document()?.savedJobs || [],
    query: S.jobQuery ?? '', queryText: S.jobQueryText, board: S.jobBoard || 'all',
    onlySaved: !!S.onlySaved, page: S.jobPage || 0, canEdit: session.status().canEdit,
  });
}

const jobsFeed = createJobsFeed({
  configUrl: './config.json',
  autoRefresh: true,
  onChange(feed) {
    // 내 길(취업 준비)의 공고 세 줄과 숫자, 일자리 화면의 사진 글은 그 자리만 고친다(판의 밀린 자리와 초점, 쓰던 글을 지킨다).
    const box = root.querySelector('#today-jobs-box');
    if (box && S.page === 'today') {
      const V = vv(), active = document.activeElement, key = box.contains(active) ? focusKey(active, root) : null;
      box.innerHTML = workRows(V);
      const count = root.querySelector('#today-jobs-n'), n = feed.status === 'ready' ? feed.jobs.length : 0;
      if (count) count.textContent = n ? VT('work.count', { n }) : '';
      if (key && !refocus(key, root, document)) root.querySelector('h1')?.focus({ preventScroll: true });
    }
    const cap = root.querySelector('#cap');
    if (cap && S.page === 'explore') { const V = vv(); cap.innerHTML = capHtml(jobsCap(V, companies(V))); }
    const jobs = root.querySelector('section.jobs');
    if (!jobs) return;
    const active = document.activeElement;
    const hadJobFocus = jobs.contains(active);
    const fragment = document.createElement('div');
    fragment.innerHTML = jobsHtml(feed);
    const replacement = fragment.querySelector('section.jobs');
    const refresh = jobs.querySelector('#job-refresh');
    const nextRefresh = replacement.querySelector('#job-refresh');
    if (refresh && nextRefresh) {
      // Keep open pickers and the search input's native editing state during refresh.
      jobs.setAttribute('aria-busy', replacement.getAttribute('aria-busy'));
      refresh.setAttribute('aria-disabled', nextRefresh.getAttribute('aria-disabled'));
      if (refresh.textContent !== nextRefresh.textContent) refresh.textContent = nextRefresh.textContent;
      updateJobSections(jobs, replacement);
    } else {
      if (hadJobFocus && active === composingEl) return render(false);
      jobs.replaceWith(replacement);
    }
    if (!hadJobFocus || root.contains(active)) return;
    const control = active.id && document.getElementById(active.id);
    const next = control && !control.disabled ? control : root.querySelector('#jobs-heading');
    next?.focus({ preventScroll: true });
  }
});
const resumeJobsRefresh = () => { if (!document.hidden) void jobsFeed.refreshIfDue(); };
document.addEventListener?.('visibilitychange', resumeJobsRefresh);
globalThis.addEventListener?.('pageshow', resumeJobsRefresh);
// 물어보기(AI 상담) · 사람 연결 · 내 상담(AI상담_설계.md). 대화는 이 탭에 가린 글로만 두고, 상태와 그리기는 ask-app.mjs가 맡는다.
const askCtl = createAskController({
  S, root, session, render, go, say, page: () => S.page, lang: () => state.lang, confirm: (m) => confirm(m), uuid: () => crypto.randomUUID(), now: () => Date.now(),
  storage: tabStorage(), rAF: typeof requestAnimationFrame === 'function' ? (f) => requestAnimationFrame(f) : null,
  studyProfile: () => studyProfile(), programs: STUDY_PROGRAMS, posts: CHANNEL_POSTS, studyOn: STUDY_ON, channelOn: CHANNEL_ON,
  pathPick: (id) => ACT.pathPick({ dataset: { id } }), officialHtml: () => sec(t('official'), t('offSub'), officialList(state.primaryGoal || 'all'))
});

// 정착 동행 1조각 「내 날짜」(settle-app.mjs): 주 카드가 「한국에서 유학 중」일 때만 연다. 넣은 값은 이 탭에만 두고 서버로 보내지 않는다.
// 계정 문서 · 「내 조건」과 섞지 않으므로 STUDY_PAGES · STUDY_WRITE_ACTS · LOCKED_ACTIONS · TR_WAIT_PAGES에 넣지 않는다(조건이 잠겨도 날짜는 넣을 수 있다).
const SETTLE_LINKS = OFFICIAL_LINKS.filter((l) => l.id === 'hikorea').map((l) => ({ title: l.title, url: l.url }));
// 「입국 첫 90일」과 「내 날짜」는 누구에게나 연다(설계 2절 3). 주간 안부는 지금처럼 로그인한 유학 중인 사람에게만 연다.
const settleOn = () => true;
const careOn = () => state.primaryGoal === 'student';
const settleCtl = createSettleController({
  root, session, storage: tabStorage(), render, go, say, lang: () => state.lang, confirm: (m) => confirm(m), now: () => Date.now(),
  // 시작 직후(studySettled 전)와 계정 확인이 실패한 동안은 로그아웃으로 보지 않는다: 계정 주인의 값을 지우지 않고 가린다.
  signedOut,
  links: () => SETTLE_LINKS,
  download(text, filename, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
});
// 정착 동행 「입국 첫 90일」(settle-90d-ui.mjs): 「내 날짜」와 같은 사람에게 열고 같은 주인 규칙으로 이 탭에만 둔다.
const arrivalCtl = createArrivalController({
  root, session, storage: tabStorage(), render, go, say, lang: () => state.lang, confirm: (m) => confirm(m), now: () => Date.now(),
  signedOut,
  told: (day) => tellMe('trip', day), shared: () => me?.sharing(),
  tasks: () => settleCtl.tasks(), addTask: (x) => settleCtl.addTask(x), updateTaskDay: (x) => settleCtl.updateTaskDay(x), enabled: () => settleOn(), workPost: CHANNEL_ON ? 'jobs-parttime-d2-d4' : null
});
// 「일자리 사다리 · 내 기록 한 장」(career-ladder-app.mjs): 로그인 없이 쓴다. 적은 것은 메모리에만 있다.
const ladderCtl = createLadderController({
  known: () => { const seat = seatOf('ladder'); return seat && { value: seat.value, why: whyHtml('ladder', seat) }; }, touched: () => handled.add('ladder'),
  root, session, signedOut, render, say, lang: () => state.lang, from: () => S.ladderFrom, today: () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10),
  copy: (text) => (navigator.clipboard?.writeText ? navigator.clipboard.writeText(text) : Promise.reject(new Error('clipboard'))),
  // 어느 탭에서 열었는지 기억해 돌아가기와 활성 탭을 맞춘다.
  go: (p) => { S.ladderFrom = ['explore', 'prepare'].includes(S.page) ? S.page : 'today'; go(p); },
  print: () => globalThis.print()
});
// 정착 동행 3조각 「주간 안부」(care-app.mjs): 로그인한 학생 가운데 중앙 반에 들고 안부가 열린 사람에게만 입구가 있다.
// 스위치가 꺼졌거나 공유가 꺼졌거나 수업이 거절하면 아무것도 그리지 않는다. 저장소는 쓰지 않는다. 설계: docs/디자인/PATH_정착동행_20261130/안부_설계.md
const careCtl = createCareController({
  root, session, render, go, say, lang: () => state.lang, confirm: (m) => confirm(m), now: () => Date.now(),
  eligible: () => careOn() && studySettled,
});
// 「입국 첫 90일」 딥링크(/path/app/#arrival72, #arrival). 링크로 들어온 사람은 「한국에서 유학 중」으로 바꿔 화면을 바로 연다.
// 다른 카드를 골라 두었어도 이 링크를 눌렀다면 유학 중으로 옮긴다. 「내 조건」(synk-path-study-v1)과 다른 탭 저장은 지우지 않는다.
// 처리한 뒤 주소의 해시만 지운다(?lang=en 같은 쿼리는 남긴다). 입국일은 채우지 않는다.
const ARRIVAL_HASHES = ['#arrival72', '#arrival'];
let arrivalHashPending = null;
function arrivalGoalOn() {
  // 이미 시작한 사람(목표를 골랐거나 둘러보기로 들어온 사람)의 목표는 바꾸지 않는다. 처음 온 사람만 유학 중으로 시작한다(저장이 막혀도 이 탭 메모리에서).
  if (!state.onboarded) {
    if (!choose(updateProfile(state, { primaryGoal: 'student', onboarded: true }))) return false;
    byHandSet({ linked: true });
    S.filter = 'student'; S.help = 'student';
  }
  S.step = 1; S.draft = newDraft();
  return true;
}
function consumeArrivalHash() {
  let hash = '';
  try { hash = String(location.hash || ''); } catch { return null; }
  if (!ARRIVAL_HASHES.includes(hash)) return null;
  try { history.replaceState(viewNow(), '', location.pathname + location.search); } catch { /* 주소를 못 고쳐도 화면은 연다 */ }
  return hash;
}
function applyArrivalHash() {
  const hash = consumeArrivalHash();
  if (!hash) return null;
  if (!arrivalGoalOn()) return null;
  return hash;
}
function flushPendingArrivalHash() {
  if (!arrivalHashPending) return false;
  const st = session.status();
  // 계정 확인 중이거나 손님 자료 가져오기, 계정 자료 없음으로 막힌 동안은 갈 곳을 들고 있다가 풀리면 연다.
  if (!st.loaded || st.canImportGuest || (st.signedIn && !session.document()?.state)) return false;
  const hash = arrivalHashPending; arrivalHashPending = null;
  if (!leaveCheck('arrival') || !arrivalGoalOn()) return false;
  settleCtl.sync();
  S.page = 'arrival'; render(false);
  if (hash === '#arrival72') focusFirst72();
  return true;
}
function focusFirst72() {
  const h = root.querySelector('#sd-arr-g-first72');
  if (!h) return;
  h.focus();
  try { h.scrollIntoView?.({ block: 'start' }); } catch { /* 시험 환경 */ }
  say(h.textContent);
}
try {
  globalThis.addEventListener?.('hashchange', () => {
    // 번역 초안이나 서류 점검을 떠날지 먼저 묻고, 떠나기로 한 뒤에만 목표와 주소 해시를 다룬다(머물면 아무것도 저장하지 않는다).
    let peek = '';
    try { peek = String(location.hash || ''); } catch { return; }
    if (!ARRIVAL_HASHES.includes(peek)) return;
    // 머물기로 하면 화면과 초안은 그대로 두고 주소의 입국 해시만 지운다. 남겨 두면 같은 링크를 다시 눌러도 열리지 않고, 새로 고치면 취소한 곳이 열린다.
    if (!leaveCheck('arrival')) { consumeArrivalHash(); return; }
    const st = session.status();
    if (!st.loaded || st.canImportGuest || (st.signedIn && !session.document()?.state)) { arrivalHashPending = consumeArrivalHash(); return; }
    const hash = applyArrivalHash();
    if (!hash) return;
    inPlace = true;
    try { go('arrival'); } finally { inPlace = false; }
    if (hash === '#arrival72' && S.page === 'arrival') focusFirst72();
  });
} catch { /* 시험 환경 */ }
try {
  globalThis.addEventListener?.('popstate', (e) => {
    const v = e.state?.pathView;
    if (!v) return;
    // 쓰던 초안이 있어 머물기로 하면, 방금 빠진 칸을 다시 쌓아 지금 화면에 남는다.
    const newDoc = v.docId && (v.page !== S.page || v.docId !== docOf(S.page)?.docId);
    if (!leaveCheck(newDoc && v.page === S.page ? '' : v.page)) { try { history.pushState(viewNow(), ''); } catch { /* 위와 같다 */ } return; }
    takeView(v, newDoc);
    returning = true;
    try { go(v.page); } finally { returning = false; }
  });
} catch { /* 시험 환경 */ }
// 탭으로 돌아왔을 때 서울 날짜가 바뀌었으면 남은 날을 다시 센다(뒤로 가기로 되살아난 화면도 같다).
try {
  const settleAgain = () => { if (!document.hidden && (settleCtl.dayChanged() | careCtl.weekChanged())) render(false); };
  document.addEventListener?.('visibilitychange', settleAgain); globalThis.addEventListener?.('pageshow', settleAgain);
} catch { /* 시험 환경 */ }

const ACT = {
  noop() {},
  async refreshJobs(el) { if (el.getAttribute('aria-disabled') !== 'true') await jobsFeed.load(); },
  searchJobs() {
    const v = root.querySelector('#job-query')?.value ?? S.jobQueryText ?? '';
    S.jobQueryText = v; S.jobQuery = v; S.jobPage = 0;
    render(false); root.querySelector('#job-query')?.focus();
  },
  jobPage(el) {
    const n = Number(el.dataset.value ?? el.dataset.page);
    if (!Number.isInteger(n) || n < 0) return;
    S.jobPage = n; render(false);
  },
  saveJob(el) {
    const entry = findJobEntry(el.dataset.id);
    if (!entry || !session.status().canEdit) return;
    localMutation = true;
    try { session.saveJob(entry); state = mine(); } finally { localMutation = false; }
    render(false);
  },
  removeJob(el) {
    if (!session.status().canEdit) return;
    localMutation = true;
    try { session.removeJob(el.dataset.id); state = mine(); } finally { localMutation = false; }
    render(false);
  },
  prepareJob(el) {
    const entry = findJobEntry(el.dataset.id);
    if (!entry || !session.status().canEdit) return;
    localMutation = true;
    try { session.saveJob(entry); state = mine(); } finally { localMutation = false; }
    const id = ensureTask(entry.id);
    if (id == null) { render(false); return; }
    S.taskId = id; go('editor');
  },
  nav: (el) => { if (el.dataset.page === 'channels') S.channelId = null; if (el.dataset.page !== 'today' && S.page !== 'translate' && S.page !== 'doccheck') trReturnClear(); go(el.dataset.page); },
  univOpen(el) { S.univId = el.dataset.id; go('univDetail'); },
  channelOpen(el) { S.channelId = el.dataset.id || null; go('channels'); },
  postOpen(el) { S.postId = el.dataset.id; go('post'); },
  channelShow(el) {
    const id = el.dataset.id, next = studyWrite(toggleChannel(studyProfile(), id));
    render(false); root.querySelector(`[data-action="channelShow"][data-id="${id}"]`)?.focus();
    say(next.channelsOff.includes(id) ? accL('내 길 새 소식에서 뺐어요.', 'Removed from Latest news on My path.') : accL('내 길 새 소식에 보여요.', 'Shown in Latest news on My path.'));
  },
  dateToggle(el) {
    const id = el.dataset.id, hit = findDate(CHANNEL_POSTS, id);
    if (!hit) return;
    const cur = studyProfile(), now = new Date();
    let msg;
    if (cur.dates.some((x) => x.id === id)) {
      studyWrite(removeDate(cur, id)); S.dateNote = null;
      msg = accL('다가오는 날에서 뺐어요.', 'Removed from Coming up.');
    } else {
      const st = dateStatus(hit.date, now).state;
      if (st === 'past' || st === 'cancelled') return;
      let base = cur;
      // 서른 개면 지난 날과 글에서 사라진 날부터 정리한다.
      if (base.dates.length >= MAX_DATES) base = keepDates(base, base.dates.filter((x) => { const h = findDate(CHANNEL_POSTS, x.id); const s2 = h && dateStatus(h.date, now).state; return h && s2 !== 'past' && s2 !== 'cancelled'; }).map((x) => x.id));
      const r = addDate(base, { id, start: hit.date.start, end: endDay(hit.date) });
      // 실패 안내는 화면 읽기 알림만이 아니라 날짜 목록 위에도 보인다.
      if (r.full) { S.dateNote = 'full'; msg = dateNoteText(); }
      else {
        S.dateNote = null;
        studyWrite(r.profile);
        msg = studyStore() === 'account' ? accL('다가오는 날에 넣었어요. 계정에 저장돼요.', 'Added to Coming up. Saved to your account.') : study.persisted() ? accL('이 탭의 다가오는 날에 넣었어요.', 'Added to Coming up in this tab.') : accL('이 브라우저에서는 저장할 수 없어 지금 화면에서만 기억해요.', 'This browser cannot store it, so it is kept on this screen only.');
      }
    }
    render(false); (root.querySelector(`[data-action="dateToggle"][data-id="${id}"]`) || root.querySelector('#sx-dates-h') || root.querySelector('.page-title'))?.focus(); say(msg);
  },
  dateConfirm(el) {
    const hit = findDate(CHANNEL_POSTS, el.dataset.id);
    if (!hit) return;
    studyWrite(confirmDate(studyProfile(), { id: hit.date.id, start: hit.date.start, end: endDay(hit.date) }));
    render(false);
    const row = root.querySelector(`.sx-dayrow-btn[data-date="${hit.date.id}"]`), fold = row && row.closest('details');
    if (fold) fold.open = true;
    (row || root.querySelector('#sx-up-h'))?.focus();
    say(accL('바뀐 날짜를 확인했어요.', 'Changed date confirmed.'));
  },
  datesClean() {
    const cur = studyProfile();
    studyWrite(keepDates(cur, cur.dates.filter((x) => findDate(CHANNEL_POSTS, x.id)).map((x) => x.id)));
    render(false); (root.querySelector('#sx-up-h') || root.querySelector('.page-title'))?.focus();
    say(accL('글에서 빠진 날을 목록에서 지웠어요.', 'Removed dates that are no longer in the posts.'));
  },
  dateIcs(el) {
    const hit = findDate(CHANNEL_POSTS, el.dataset.id);
    if (!hit) return;
    try {
      const url = URL.createObjectURL(new Blob([icsText(hit.post, hit.date, state.lang)], { type: 'text/calendar;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url; a.download = `${hit.date.id}.ics`; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      if (S.dateNote) { S.dateNote = null; render(false); root.querySelector(`[data-action="dateIcs"][data-id="${hit.date.id}"]`)?.focus(); }
      say(accL('달력 파일을 내려받았어요. 파일을 열어 달력에 넣으세요.', 'Calendar file downloaded. Open it to add the date to your calendar.'));
    } catch {
      S.dateNote = 'ics';
      render(false); root.querySelector(`[data-action="dateIcs"][data-id="${hit.date.id}"]`)?.focus();
      say(dateNoteText());
    }
  },
  studyFilter(el) {
    S.univFilter = STUDY_FILTERS.includes(el.dataset.id) ? el.dataset.id : 'all';
    render(false); root.querySelector(`[data-action="studyFilter"][data-id="${S.univFilter}"]`)?.focus();
  },
  studySet(el) {
    const key = el.dataset.key, id = el.dataset.id;
    const value = key === 'topik' ? (id === '' ? null : Number(id)) : id;
    const cur = studyProfile(), next = cur[key] === value ? null : value;
    studyWrite(setField(cur, key, next)); handled.add(key);
    if (key === 'topik') tellMe('grade', next);
    // 대학 화면에서 급수를 처음 고르면 펼쳐 둔 칸이 접히지 않게 한다(누른 단추에 초점이 남게).
    if (key === 'topik' && S.page === 'univ') S.open.add('cond:level');
    render(false); root.querySelector(`[data-action="studySet"][data-key="${key}"][data-id="${id}"]`)?.focus();
    sayStudyCount();
  },
  studyClear() {
    // 조건만 지운다. 비교에 담은 과정, 다가오는 날, 채널 설정, 고른 과정과 서류 표시는 남긴다.
    const cur = studyProfile();
    studyWrite({ ...createProfile(), compare: cur.compare, dates: cur.dates, channelsOff: cur.channelsOff, target: cur.target, docs: cur.docs }); S.studyText = {}; S.studyErrors = {};
    tellMe('grade', null); tellMe('fund', null); handled.add('topik').add('fundsWon');
    render(false); root.querySelector('[data-action="studySet"]')?.focus();
    say(accL('조건을 모두 지웠어요.', 'All conditions cleared.'));
  },
  pathPick(el) {
    const id = el.dataset.id, program = STUDY_PROGRAMS.find((p) => p.id === id), cur = studyProfile();
    if (!program) return;
    let msg;
    if (cur.target === id) {
      studyWrite(setTarget(cur, null).profile);
      msg = accL('이 과정 준비를 그만했어요. 서류 표시는 남겨 둬요.', 'Stopped preparing for this program. Your marks are kept.');
    } else {
      // 「원서를 냈어요」는 서류가 아니고 과정마다 따로라 지우지 않는다.
      const set = docsFor(program, cur), keep = [...(set ? set.all : []).map((d) => d.id), ...cur.docs.map((d) => d.id).filter(isAppliedMark)];
      const drop = cur.docs.filter((d) => !keep.includes(d.id)).length;
      // 다른 과정으로 바꾸면 그 과정에 없는 표시를 지운다. 지우기 전에 묻는다.
      if (drop && !confirm(accL(`앞 과정에서 표시한 서류 ${drop}개를 지우고 이 과정으로 바꿀까요?`, `Remove ${drop} mark${drop === 1 ? '' : 's'} from the previous program and switch to this one?`))) return;
      studyWrite(setTarget(cur, id, keep).profile);
      msg = drop ? accL(`이 과정으로 준비해요. 앞 과정의 표시 ${drop}개를 지웠어요.`, `Now preparing for this program. Removed ${drop} earlier mark${drop === 1 ? '' : 's'}.`)
        : accL('이 과정으로 준비해요. 준비 일정에서 원서부터 입학까지 볼 수 있어요.', 'Now preparing for this program. Schedule shows key dates from application to your first class.');
    }
    resetPathDraft(studyProfile().target);
    render(false); (root.querySelector(`[data-action="pathPick"][data-id="${id}"]`) || root.querySelector('.page-title'))?.focus(); say(msg);
  },
  trOpen(el) {
    const id = el.dataset.id;
    if (!translateKindOf(id)) return;
    S.tr = newTr(id); go('translate');
  },
  dcOpen(el) {
    S.dc = newDc(el.dataset.id);
    if (!dcDoc()) { S.dc = null; return; }
    go('doccheck');
  },
  dcLeave() { go(STUDY_ON ? 'path' : 'today'); },
  dcSend: () => dcSend(),
  dcEdit() {
    if (S.dc?.phase !== 'done') return;
    Object.assign(S.dc, { phase: 'edit', rows: null, notice: null, seq: S.dc.seq + 1 });
    render(false); root.querySelector('#dc-text')?.focus();
  },
  dcFresh() {
    if (S.dc?.phase !== 'done') return;
    Object.assign(S.dc, { phase: 'edit', rows: null, notice: null, text: '', agree: false, guardian: false, seq: S.dc.seq + 1 });
    render(false); root.querySelector('#dc-text')?.focus();
  },
  // 면접 연습은 다른 쪽이다. 같은 탭에서 옮겨야 로그인이 이어진다. 넘기는 것은 고른 과정과 TOPIK 급수뿐이다.
  interviewOpen(el) {
    const program = el.dataset.id;
    if (!Object.hasOwn(INTERVIEW_PROGRAMS, program)) return;
    const topik = studyProfile().topik;
    try { tabStorage()?.setItem('synk-path-interview', JSON.stringify({ program, topik: Number.isInteger(topik) ? topik : 0 })); } catch { /* 저장이 막힌 탭: 연습 쪽에서 다시 고른다 */ }
    location.assign('../interview/study/');
  },
  trLeave() { go(STUDY_ON ? 'path' : 'today'); },
  trSend: () => trSend(),
  // 「다시 견주기」 단추는 다시 그리면 사라지므로 초점을 쪽 제목에 먼저 둔다(제목은 id가 있어 다시 그려도 남는다).
  trRecheck: () => { if (S.tr?.phase !== 'draft') return; root.querySelector('#tr-title')?.focus(); say(accL('다시 몽골어로 옮겨 원문과 견주는 중이에요.', 'Translating back into Mongolian to compare again.')); return trRunCheck(S.tr); },
  trFlagged() {
    if (!S.tr) return;
    S.tr.onlyFlagged = !S.tr.onlyFlagged; render(false); root.querySelector('[data-action="trFlagged"]')?.focus();
  },
  async trCopy() {
    const found = trDoc();
    if (!S.tr?.rows || !found) return;
    // 결과 글은 단추 줄 바로 아래에 그린다(쪽 맨 위 알림 줄은 이 자리에서 보이지 않는다).
    const tr = S.tr;
    try { await navigator.clipboard.writeText(draftText(tr.rows, found.doc.name)); tr.copied = 'copied'; }
    catch { tr.copied = 'copyFail'; }
    if (S.tr !== tr) return;
    render(false); root.querySelector('[data-action="trCopy"]')?.focus();
    say(tr.copied === 'copied' ? accL('초안을 복사했어요. 맨 위와 맨 아래에 「번역 초안」 표시가 함께 들어가요.', 'Copied the draft. The “translation draft” label is included at the top and bottom.') : accL('복사하지 못했어요. 「초안 내려받기」를 써 주세요.', 'Could not copy. Use “Download draft”.'));
  },
  trDownload() {
    const found = trDoc();
    if (!S.tr?.rows || !found) return;
    const kind = S.tr.sent?.kind === 'transcript' ? '성적증명서' : '졸업증명서';
    const url = URL.createObjectURL(new Blob([draftText(S.tr.rows, found.doc.name)], { type: 'text/plain;charset=utf-8' }));
    let a = null;
    try { a = document.createElement('a'); a.href = url; a.download = `번역초안_${kind}_${accStamp()}.txt`; a.rel = 'noopener'; document.body.appendChild(a); a.click(); }
    finally { a?.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
  },
  trEdit() {
    if (!S.tr) return;
    if (S.tr.phase === 'draft' && !confirm(accL('초안이 지워져요. 붙여 넣은 글은 남겨요. 글을 고칠까요?', 'The draft will be deleted. The pasted text stays. Edit the text?'))) return;
    Object.assign(S.tr, { phase: 'edit', rows: null, drafts: null, sent: null, check: 'idle', compared: false, onlyFlagged: false, notice: null, copied: null, seq: S.tr.seq + 1 });
    render(false); root.querySelector('#tr-text')?.focus();
  },
  trFresh() {
    if (!S.tr) return;
    if ((S.tr.phase === 'draft' || S.tr.text) && !confirm(accL('붙여 넣은 글과 초안을 모두 지울까요?', 'Delete the pasted text and the draft?'))) return;
    const id = S.tr.docId, keep = { age: S.tr.age, remaining: S.tr.remaining, loginReturn: S.tr.loginReturn };
    // 로그인 복귀로 연 비자 서류는 loginReturn이 있어야 trDoc()이 찾는다. 빠지면 내 길로 튕긴다.
    S.tr = { ...newTr(id), remaining: keep.remaining, age: keep.age, ...(keep.loginReturn ? { loginReturn: true } : {}) };
    render(false); root.querySelector('#tr-text')?.focus();
  },
  docToggle(el) {
    const id = el.dataset.id, cur = studyProfile(), r = toggleDoc(cur, id, new Date());
    if (r.full) { S.docFull = true; render(false); root.querySelector(`[data-action="docToggle"][data-id="${id}"]`)?.focus(); say(accL(...PATH_TEXT.full)); return; }
    S.docFull = false;
    const next = studyWrite(r.profile), t = pathTarget({ ...(S.page === 'prepare' ? prepView() : pathView()), profile: next });
    render(false);
    const btn = root.querySelector(`[data-action="docToggle"][data-id="${id}"]`), fold = btn && btn.closest('details');
    if (fold) fold.open = true;
    btn?.focus();
    const doc = t && t.set.mine.find((d) => d.id === id), c = doc ? stageCounts(t.set, next)[doc.stage] : null;
    const count = c ? accL(` 이 묶음 ${c.n}/${c.total}.`, ` ${c.n} of ${c.total} in this group.`) : '';
    say((r.on ? accL('준비했어요로 표시했어요.', 'Marked as ready.') : accL('표시를 뺐어요.', 'Mark removed.')) + count);
  },
  // 준비 탭의 단계를 펴고 접는다. 위 단계가 접혀도 누른 단추가 손 밑에 남게 화면을 함께 옮긴다.
  prepStep(el) {
    const id = el.dataset.id, top = el.getBoundingClientRect?.().top;
    S.prepStep = el.getAttribute('aria-expanded') === 'true' ? '' : id;
    render(false);
    const btn = root.querySelector(`#pv-${id}`), moved = btn?.getBoundingClientRect?.().top - top;
    btn?.focus({ preventScroll: true });
    if (moved) scrollBy(0, moved);
  },
  // 원서를 낸 차수를 표시하면 다음 날짜와 다음 단계로 넘어간다.
  prepApplied(el) {
    const id = el.dataset.id, cur = studyProfile(), program = STUDY_PROGRAMS.find((p) => p.id === cur.target);
    if (!program) return;
    const r = toggleApplied(cur, program, id, new Date());
    S.docFull = r.full;
    if (!r.full) { studyWrite(r.profile); delete S.admission.roundStart; S.prepStep = null; }
    render(false);
    (root.querySelector(`[data-action="prepApplied"][data-id="${id}"]`) || root.querySelector('.pv-btn[aria-expanded="true"]'))?.focus();
    say(r.full ? accL(...PATH_TEXT.full) : `${r.on ? accL('원서를 냈어요로 표시했어요.', 'Marked as applied.') : accL('표시를 뺐어요.', 'Mark removed.')} ${root.querySelector('h1').textContent}`);
  },
  studyCompare(el) {
    const id = el.dataset.id, cur = studyProfile(), before = cur.compare.length;
    const next = studyWrite(toggleCompare(cur, id, STUDY_IDS));
    render(false);
    (root.querySelector(`[data-action="studyCompare"][data-id="${id}"]`) || root.querySelector('h1'))?.focus();
    const n = next.compare.length;
    say(n === before ? accL('세 곳까지 담을 수 있어요.', 'You can compare up to 3.')
      : n < before ? accL(`비교에서 뺐어요. 지금 ${n}곳을 담았어요.`, `Removed from compare. ${n} in compare now.`)
        : accL(`비교에 담았어요. 지금 ${n}곳을 담았어요.`, `Added to compare. ${n} in compare now.`));
  },
  setLang(el) {
    const id = el.dataset.id === 'en' ? 'en' : 'ko';
    const back = () => {
      const same = root.querySelector(`[data-action="setLang"][data-id="${id}"]`);
      (same && same.offsetParent !== null ? same : root.querySelector('[data-action="setLang"][aria-pressed="false"]') || same)?.focus();
    };
    if (!canChoose()) { render(false); back(); return; }
    if (me) spoken = id;
    const ok = choose(updateProfile(state, { lang: id }));
    if (ok) { S.flash = null; me?.pick('lang', id); }
    render(false); back(); if (ok) say(t('langLabel'));
  },
  pickGoal(el) {
    const g = goalById(el.dataset.id);
    if (!g || !canChoose()) return;
    // 저장한 「지금 있는 곳」은 목표를 바꿔도 남긴다. 정하지 않았을 때만 목표에 맞는 값으로 미리 고른다.
    const location = state.location && state.location !== 'unknown' ? state.location : g.defaultLocation;
    const next = updateProfile(state, { primaryGoal: g.id, onboarded: true, location,
      interests: (state.interests || []).filter((i) => g.interests.some((x) => x.id === i)), secondaryGoals: (state.secondaryGoals || []).filter((x) => x !== g.id) });
    if (!choose(next)) { render(false); return; }
    goalPicked(g.id);
    S.draft = newDraft(); S.step = 1; S.scene = null; S.filter = jobsFilter(g.id); S.help = g.id;
    go('today');
  },
  step2() { if (S.draft.primaryGoal) { S.step = 2; render(); toTop(); } },
  step1() { S.step = 1; render(); toTop(); },
  skip() { if (!canChoose()) return; if (!choose(updateProfile(state, { onboarded: true, primaryGoal: null }))) { render(false); return; } goalPicked(null); S.scene = null; S.filter = 'all'; go('today'); },
  cancelOnboard() { S.draft = newDraft(); S.scene = null; if (state.onboarded) go('profile'); else { S.step = 1; render(); } },
  toggle(el) {
    if (!session.status().canEdit) return;
    const arr = S.draft[el.dataset.key], id = el.dataset.id, i = arr.indexOf(id);
    if (i < 0) arr.push(id); else arr.splice(i, 1);
    el.setAttribute('aria-pressed', String(i < 0));
  },
  finish() {
    if (!session.status().canEdit || !S.draft.primaryGoal) return;
    if (!commit(updateProfile(state, { ...S.draft, onboarded: true }))) { render(false); return; }
    S.step = 1; S.filter = jobsFilter(state.primaryGoal); S.help = state.primaryGoal || 'study'; go('today');
  },
  exploreGoal(el) {
    // 유학의 실제 과정은 대학 탭에 있다. 찾기의 연습 예시로 보내지 않는다(대조표 다.1).
    if (el.dataset.id === 'study' && STUDY_ON) { go('univ'); return; }
    S.filter = el.dataset.id; S.practiceOpen = true; go('explore');
  },
  filter(el) { S.filter = el.dataset.id; render(false); root.querySelector(`[data-action="filter"][data-id="${el.dataset.id}"]`)?.focus(); },
  compare(el) {
    const id = el.dataset.id, i = S.compare.indexOf(id);
    if (i >= 0) S.compare.splice(i, 1); else if (S.compare.length < 3) S.compare.push(id); else return say(t('compareMax'));
    render(false); root.querySelector(`[data-action="compare"][data-id="${id}"]`)?.focus(); say(`${t('compareTitle')} ${S.compare.length}/3`);
  },
  clearCompare() { S.compare = []; render(false); say(t('clearCompare')); },
  detail(el) { S.oppId = el.dataset.id; go('detail'); },
  prepareThis(el) { const id = ensureTask(el.dataset.id); if (id == null) { render(false); return; } S.taskId = id; go('editor'); },
  openTask(el) { S.taskId = el.dataset.id; go('editor'); },
  confirm() {
    const body = root.querySelector('#body').value, ack = root.querySelector('#ack').checked;
    const err = !body.trim() ? 'needBody' : !ack ? 'needCheck' : null;
    if (err) { S.error = err; render(false); root.querySelector(err === 'needBody' ? '#body' : '#ack').focus(); return; }
    if (!session.status().canEdit) return;
    if (!saveBody(body)) { render(false); return; }
    const next = confirmTask(state, S.taskId);
    if (!next) return;
    if (!commit(next)) { render(false); return; }
    S.error = null; S.flash = t('confirmed'); render(); say(t('confirmed'));
  },
  copy() {
    const txt = helpTemplate(S.help);
    const done = (m) => { S.copyMsg = m; render(false); say(t(m)); };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(txt).then(() => done('copied'), () => done('copyFail'));
    else done('copyFail');
  },
  changeGoal() { if (!canChoose()) return; S.draft = newDraft(); S.scene = null; S.step = 1; go('onboard'); },
  // 장면 전환 줄: 고른 장면만 큰 무대로 올린다(저장하지 않는 화면 상태)
  scene(el) {
    if (!sceneById(el.dataset.id)) return;
    S.scene = el.dataset.id; render(false);
    root.querySelector(`[data-action="scene"][data-id="${el.dataset.id}"]`)?.focus(); say(pick(sceneById(el.dataset.id).title));
  },
  // 오늘 화면의 목표 트랙 세그먼트: 고른 트랙으로 바로 바꾸고 그 트랙 장면을 세운다
  setGoal(el) {
    const g = goalById(el.dataset.id);
    if (!g || !canChoose()) return;
    if (state.primaryGoal !== g.id && !choose(updateProfile(state, { primaryGoal: g.id }))) { render(false); return; }
    goalPicked(g.id);
    S.filter = jobsFilter(g.id); S.help = g.id;
    render(); say(pick(TRACK_TEXT[g.id].name));
  },
  // ── 새 겉의 동작(설계 6절). 펼친 줄, 미리 보기, 묶음, 시트는 메모리에만 둔다 ──
  /** 줄 펼치기: 그 자리에서 다시 그리고 초점은 누른 줄에 남는다. 과정 줄을 펴면 사진과 사진 글도 그 과정으로 바뀐다. */
  rowOpen(el) {
    const key = el.dataset.id;
    if (!key) return;
    if (S.open.has(key)) S.open.delete(key); else S.open.add(key);
    if (key.startsWith('prog:') && S.open.has(key)) S.peek = key.slice(5);
    render(false);
  },
  roadPeek(el) { peekStep(Number(el.dataset.id)); },
  docGroup(el) {
    const i = Number(el.dataset.id);
    if (!Number.isInteger(i) || i < 0) return;
    S.docGroup = i; render(false); showDocGroup(i);
  },
  more() {
    S.more = !S.more; moreAt = Date.now(); render(false);
    (S.more ? root.querySelector('#more-sheet')?.querySelector('nav')?.querySelector('button') : root.querySelector('nav.tabbar')?.querySelector('[data-action="more"]'))?.focus();
  },
  find() { hands?.find(); },
  undo: () => undoNow(),
  meUndo(el) {
    const key = el.dataset.id;
    seatOf(key)?.undo(); render(false);
    root.querySelector(SEAT_FOCUS[key] || '#pane .page-title')?.focus();
  },
  meShare() {
    me?.share(!me.sharing()); render(false);
    root.querySelector('[data-action="meShare"]')?.focus(); say(me?.words(state.lang)[me.sharing() ? 'on' : 'off'] ?? '');
  },
  studyCompareClear() {
    const cur = studyProfile();
    if (!cur.compare.length) return;
    studyWrite({ ...cur, compare: [] });
    render(false); say(VT('t.compareClear'));
  },
  evAsk(el) { evidenceAsk(el.dataset.q || ''); },
  evPick(el) {
    const i = Number(el.dataset.id);
    if (!evNow() || !S.ev.asked[i]) return;
    S.ev.cur = i; render(false); root.querySelector('#ev-q')?.focus();
  },
  clear() { return ACT.clearGuest(); },
  reset() { return ACT.clearGuest(); }
};
for (const [k, f] of Object.entries(askCtl.actions)) { if (Object.hasOwn(ACT, k)) throw new Error('ask action name clash: ' + k); ACT[k] = f; }
for (const [k, f] of Object.entries(settleCtl.actions)) { if (Object.hasOwn(ACT, k)) throw new Error('settle action name clash: ' + k); ACT[k] = f; }
for (const [k, f] of [...Object.entries(arrivalCtl.actions), ...Object.entries(ladderCtl.actions)]) { if (Object.hasOwn(ACT, k)) throw new Error('arrival/ladder action name clash: ' + k); ACT[k] = f; }
for (const [k, f] of Object.entries(careCtl.actions)) { if (Object.hasOwn(ACT, k)) throw new Error('care action name clash: ' + k); ACT[k] = f; }

// ── 누르기 입구 하나(설계 2절 1): 화면 단추, 명령창, 메뉴, 단축키가 모두 이 길로 누른다 ──
// 되돌리기(설계 6절)는 이 여덟 동작만 8초 들고 있다. 바뀐 칸만 되쓰고, 그사이 값이 바뀌었으면 아무것도 되쓰지 않는다.
const UNDO_ACTS = new Set(['docToggle', 'prepApplied', 'pathPick', 'studySet', 'studyCompare', 'studyCompareClear', 'saveJob', 'removeJob']);
const savedJob = (id) => (session.document()?.savedJobs || []).some((j) => j.id === id);
// 저장을 지울 때 되돌릴 판은 실시간 목록의 수정본이 아니라 저장해 둔 그 판이다.
const savedJobEntry = (id) => (session.document()?.savedJobs || []).find((j) => j.id === id) || null;
const studyKeys = (a, b) => [...STUDY_SCALARS, ...Object.keys(STUDY_LISTS)].filter((k) => JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null));
const sameOn = (x, y, keys) => keys.every((k) => JSON.stringify(x?.[k] ?? null) === JSON.stringify(y?.[k] ?? null));
function run(action, el) {
  if (!ACT[action] || el?.disabled) return;
  if (STUDY_WRITE_ACTS.has(action) && studyLocked()) { const m = studyStoreNote(); S.flash = esc(m); render(false); say(m); return; }
  const fail = (err) => { const m = getAccountErrorMessage(err, state.lang); S.flash = esc(m); render(false); say(m); };
  const job = action === 'saveJob' || action === 'removeJob', id = el?.dataset?.id;
  const before = UNDO_ACTS.has(action) ? (job ? { saved: savedJob(id), entry: savedJobEntry(id) || findJobEntry(id) } : { prof: studyProfile() }) : null;
  try {
    const out = ACT[action](el);
    if (before) undoKeep(action, el, before);
    Promise.resolve(out).catch(fail);
  } catch (err) { fail(err); }
}
const progLabel = (pid) => { const p = STUDY_PROGRAMS.find((x) => x.id === pid); if (!p) return ''; const nm = splitProgramName(p); return `${pick(nm.uni)} ${pick(nm.name)}`.trim(); };
function undoMsg(action, el, b, a) {
  const id = el?.dataset?.id;
  if (action === 'pathPick') return a.target ? VT('t.choose', { p: progLabel(a.target) }) : VT('t.unchoose', { p: progLabel(b.target) });
  if (action === 'studyCompare') return VT(a.compare.includes(id) ? 't.compareOn' : 't.compareOff', { p: progLabel(id) });
  if (action === 'studyCompareClear') return VT('t.compareClear');
  if (action === 'prepApplied') return VT(a.docs.filter((d) => isAppliedMark(d.id)).length > b.docs.filter((d) => isAppliedMark(d.id)).length ? 't.applied' : 't.unapplied');
  if (action === 'studySet') {
    if (el?.dataset?.key !== 'topik') return VT('t.cond');
    return a.topik === null || a.topik === undefined ? VT('t.levelOff') : VT('t.level', { v: a.topik === 0 ? VT('level.none') : VT('level.n', { n: a.topik }) });
  }
  if (action === 'docToggle') {
    const V = vv(), tg = road(V.view, V.T).target, d = tg?.set.all.find((x) => x.id === id), name = d ? docItem(d, V.T, tg.program).name : '';
    if (!a.docs.some((x) => x.id === id)) return VT('t.unready', { doc: name });
    const apply = tg ? tg.set.mine.filter((x) => x.stage === 'apply') : [], left = apply.filter((x) => !x.selfMarkedAt).length;
    if (d?.stage !== 'apply') return VT('t.ready', { doc: name });
    return left ? VT('t.readyLeft', { doc: name, n: left }) : VT('t.readyAll');
  }
  return VT('t.cond');
}
/** 동작이 실제로 바꾼 뒤에만 되돌리기 알림을 띄운다(막혔거나 바뀐 것이 없으면 띄우지 않는다). */
function undoKeep(action, el, b) {
  const owner = ownerKey(), page = S.page, id = el?.dataset?.id;
  if (action === 'saveJob' || action === 'removeJob') {
    const now = savedJob(id);
    if (now === b.saved || !b.entry) return;
    undoSlot = { kind: 'job', id, entry: b.entry, saved: now, owner, page };
    hands?.toast(VT(now ? 't.jobOn' : 't.jobOff'), true);
    return;
  }
  const after = studyProfile();
  if (sameStudy(b.prof, after)) return;
  undoSlot = { kind: 'study', before: b.prof, after, keys: studyKeys(b.prof, after), owner, page, target: action === 'pathPick' };
  hands?.toast(undoMsg(action, el, b.prof, after), true);
}
function dropUndo() { if (!undoSlot) return; undoSlot = null; hands?.dropToast(); }
function tell(msg) { undoSlot = null; say(msg); hands?.toast(msg, false); }
function undoNow() {
  const s = undoSlot;
  if (!s) return;
  undoSlot = null; hands?.dropToast();
  if (s.owner !== ownerKey()) { tell(VT('t.undoStale')); return; }
  if (s.kind === 'job') {
    if (!session.status().canEdit) { tell(VT('t.undoBlocked')); return; }
    if (savedJob(s.id) !== s.saved) { tell(VT('t.undoStale')); return; }
    let ok = true;
    localMutation = true;
    try { if (s.saved) session.removeJob(s.id); else session.saveJob(s.entry); state = mine(); } catch { ok = false; } finally { localMutation = false; }
    if (!ok) { tell(VT('t.undoBlocked')); return; }
    render(false); tell(VT('t.undone')); return;
  }
  if (studyLocked()) { tell(VT('t.undoBlocked')); return; }
  const cur = studyProfile();
  // 누른 직후와 지금이 다르면(다른 탭, 다른 동작, 계정에서 온 판) 아무것도 되쓰지 않는다.
  if (!sameOn(cur, s.after, s.keys)) { tell(VT('t.undoStale')); return; }
  studyWrite(studyDiff(s.after, s.before)(cur), (base) => sameOn(base, s.after, s.keys));
  if (sameStudy(studyProfile(), cur)) { tell(VT('t.undoBlocked')); return; }
  if (s.target) resetPathDraft(studyProfile().target);
  if (s.keys.includes('topik')) { me?.unpick('grade'); if (studyProfile().topik === null) handled.delete('topik'); }
  render(false); tell(VT('t.undone'));
}

/** 내 길의 걸음 미리 보기: 사진, 사진 글, 띠만 바꾼다(판과 밀린 자리는 그대로). */
function peekStep(i) {
  if (S.page !== 'today') return false;
  const V = vv(), p = roadPeek(V, i);
  if (!p) return false;
  const now = road(V.view, V.T).now;
  S.peek = now && i === now - 1 ? null : i;
  const cap = root.querySelector('#cap');
  if (cap) cap.innerHTML = p.cap;
  for (const b of root.querySelectorAll('[data-action="roadPeek"]')) {
    const on = Number(b.dataset.id) === i, cls = String(b.getAttribute('class') || '').split(/\s+/).filter((c) => c && c !== 'peek');
    if (on) cls.push('peek');
    b.setAttribute('class', cls.join(' '));
    b.setAttribute('aria-pressed', String(on));
  }
  hands?.showPhoto(p.photo, photoOf(p.photo));
  if (cap) say(cap.textContent.replace(/\s+/g, ' ').trim());
  return true;
}
/** ←→: 걸음, 서류 묶음, 과정, 연습 장면을 넘긴다. 넘긴 것이 있으면 true. */
function stepSide(dir) {
  if (S.page === 'today') {
    const V = vv(), r = road(V.view, V.T), cur = S.peek ?? (r.now ? r.now - 1 : -1), i = Math.max(0, Math.min(r.steps.length - 1, cur + dir));
    return i !== cur && peekStep(i);
  }
  if (S.page === 'path') {
    const n = root.querySelectorAll('[data-action="docGroup"]').length;
    if (!n) return false;
    // 화면은 묶음 수에 맞춰 줄인 번호(screen)를 보이므로 그 번호에서 움직인다
    const cur = Math.min(S.docGroup ?? 0, n - 1), i = Math.max(0, Math.min(n - 1, cur + dir));
    if (i === cur) return false;
    S.docGroup = i; render(false); showDocGroup(i, false); return true;
  }
  if (S.page === 'univ') {
    const rows = programRows(vv().T);
    if (!rows.length) return false;
    const i = rows.findIndex((x) => x.id === S.peek), mine = rows.findIndex((x) => x.mine), at = i >= 0 ? i : Math.max(0, mine);
    const to = Math.max(0, Math.min(rows.length - 1, at + dir));
    if (to === at) return false;
    S.peek = rows[to].id; render(false); return true;
  }
  if (S.page === 'practice') {
    const list = practiceScenes(vv().T), i = Math.max(0, list.findIndex((x) => x.id === S.scene));
    S.scene = list[(i + dir + list.length) % list.length].id; render(false); return true;
  }
  return false;
}
/** Esc: 시트를 닫거나, 미리 보던 걸음에서 지금 걸음으로 돌아온다. 한 일이 있으면 true. */
function escapeKey() {
  if (S.more) { S.more = false; render(false); root.querySelector('nav.tabbar')?.querySelector('[data-action="more"]')?.focus(); return true; }
  if (S.page === 'today' && S.peek !== null) { const V = vv(), r = road(V.view, V.T); if (r.now) peekStep(r.now - 1); S.peek = null; return true; }
  return false;
}

// ── 찾기(Ctrl K)의 줄: 화면, 과정, 서류, 소식, 정착 할 일, 공고. 줄을 고르면 화면 단추를 대신 누른다 ──
const navBtn = (p) => root.querySelector('nav.nav')?.querySelector(`button[data-page="${p}"]`) || null;
const openOut = (url) => { try { globalThis.open?.(url, '_blank', 'noopener,noreferrer'); } catch { /* 막힌 창: 줄의 링크로 연다 */ } };
function openProgram(id) {
  if (S.page === 'univ') {
    S.open.add(`prog:${id}`); S.peek = id; render(false);
    root.querySelector(`[data-action="rowOpen"][data-id="prog:${id}"]`)?.focus();
    return;
  }
  run('univOpen', { dataset: { id } });
}
function openDoc(id) {
  const row = root.querySelector(`[data-action="rowOpen"][data-id="doc:${id}"]`);
  if (row) { S.open.add(`doc:${id}`); render(false); root.querySelector(`[data-action="rowOpen"][data-id="doc:${id}"]`)?.focus(); return; }
  go('path');
  root.querySelector(`[data-action="docToggle"][data-id="${id}"]`)?.focus();
}
function findItems() {
  const V = vv(), { t } = V, out = [];
  for (const [p, key, icon] of NAV) {
    if ((p === 'univ' || p === 'path') && !STUDY_ON) continue;
    const page = p === 'today' ? (state.onboarded ? 'today' : 'onboard') : p;
    out.push({ group: t('find.gScreen'), label: t(key), icon: icon === 'docs' ? 'doc' : icon, top: true,
      run: () => { const b = navBtn(page); if (b && !b.disabled) run(b.dataset.action, b); else run(p === 'ask' ? 'askOpen' : 'nav', { dataset: { page } }); } });
  }
  if (STUDY_ON) {
    for (const r of programRows(V.T)) {
      const pr = STUDY_PROGRAMS.find((x) => x.id === r.id), nm = pr ? splitProgramName(pr) : null;
      out.push({ group: t('find.gUniv'), label: `${r.uni} ${r.name}`, sub: [r.city, r.due.date || r.due.text].filter(Boolean).join(', '), icon: 'univ', top: r.mine,
        words: nm ? `${nm.uni.ko} ${nm.name.ko} ${nm.uni.en} ${nm.name.en}` : '', run: () => openProgram(r.id) });
    }
    const tg = road(V.view, V.T).target;
    if (tg) for (const d of tg.set.mine) {
      const x = docItem(d, V.T, tg.program);
      out.push({ group: t('find.gDoc'), label: x.name, sub: x.tag || '', words: x.nameKo, icon: 'doc', run: () => openDoc(x.id) });
    }
  }
  if (CHANNEL_ON) for (const p of CHANNEL_POSTS.slice(0, 60)) out.push({ group: t('find.gNews'), label: pick(p.title), icon: 'news', words: `${p.title.ko} ${p.title.en}`, run: () => run('postOpen', { dataset: { id: p.id } }) });
  for (const i of stayToday(V.arrival, V.T).plan.items) {
    out.push({ group: t('find.gTask'), label: pick(i.title), sub: i.dueDate ? V.T.md(i.dueDate) : '', icon: 'settle', words: `${i.title.ko} ${i.title.en}`,
      run: () => { go('arrival'); root.querySelector(`[data-action="arrivalToggle"][data-id="${i.id}"]`)?.focus(); } });
  }
  for (const j of jobRows(V.feed, V.T, 40).rows) out.push({ group: t('find.gJob'), label: j.title, sub: j.co, icon: 'jobs', run: () => openOut(j.url) });
  return out;
}
/** 찾기의 맨 끝 줄: 두 글자부터 「물어보기」. 고르면 공식 자료에서 찾고 물어보기를 연다. */
const askRow = (raw) => [{ group: VT('nav.ask'), label: VT('find.ask', { q: raw }), icon: 'ask', run: () => evidenceAsk(raw, true) }];
/** 근거 찾기 기록은 그 물음을 쓴 문서 주인에게만 보인다(같은 탭에서 계정을 바꾸면 앞 사람의 물음이 남지 않는다). */
function evNow() { return S.ev && S.ev.owner === ownerKey() ? S.ev : null; }
/** 공식 자료에서 찾기(evidence.mjs): 받아 둔 자료 안에서만 찾고, 쓴 글은 이 탭 메모리에만 둔다. */
function evidenceAsk(raw, open = false) {
  const q = String(raw || '').trim();
  if (!q) { root.querySelector('#ev-q')?.focus(); return; }
  const r = findEvidence(q, { lang: state.lang, programs: STUDY_PROGRAMS, rules: rulesAt(RULES, new Date()), target: studyProfile().target, now: new Date() });
  S.ev = { owner: ownerKey(), asked: [r, ...(evNow()?.asked || [])].slice(0, 20), cur: 0 };
  if (open && S.page !== 'ask') { const b = navBtn('ask'); run('askOpen', b || { dataset: { page: 'ask' } }); }
  else render(false);
  root.querySelector('#ev-q')?.focus();
  say(r.hits.length ? `${VT(r.hits[0].program ? 'q.inGuide' : 'q.inNotice')}: ${r.hits[0].line}` : VT('q.none'));
}
/** 오른쪽 클릭(휴대폰은 길게 누르기) 메뉴: 그 줄의 동작, 공식 원문, 링크 복사. */
function copyLink(url) {
  const done = (ok) => tell(ok ? VT('t.copied') : t('copyFail'));
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(() => done(true), () => done(false));
  else done(false);
}
function rowMenu(li) {
  const key = li.getAttribute('data-row') || '', out = [];
  const opener = li.querySelector('[data-action="rowOpen"]');
  const tog = (k) => ({ label: VT(S.open.has(k) ? 'menu.less' : 'menu.detail'), icon: 'fwd', run: () => run('rowOpen', root.querySelector(`[data-action="rowOpen"][data-id="${k}"]`) || { dataset: { id: k } }) });
  const src = (url) => (url ? [{ label: VT('menu.source'), icon: 'ext', run: () => openOut(url) }, { label: VT('menu.copy'), icon: 'copy', run: () => copyLink(url) }] : []);
  if (key.startsWith('prog:')) {
    const id = key.slice(5), p = STUDY_PROGRAMS.find((x) => x.id === id), cur = studyProfile();
    if (!p) return [];
    out.push(tog(key));
    out.push({ label: VT(cur.target === id ? 'd.stop' : 'act.choose'), icon: 'road', run: () => run('pathPick', { dataset: { id } }) });
    out.push({ label: VT(cur.compare.includes(id) ? 'act.uncompare' : 'act.compare'), icon: 'compare', run: () => run('studyCompare', { dataset: { id } }) });
    out.push({ label: VT('more.full'), icon: 'univ', run: () => run('univOpen', { dataset: { id } }) });
    return [...out, ...src(p.source?.url)];
  }
  if (key.startsWith('doc:')) {
    const id = key.slice(4), V = vv(), tg = road(V.view, V.T).target, d = tg?.set.all.find((x) => x.id === id);
    if (opener) out.push(tog(key));
    const ck = li.querySelector('[data-action="docToggle"]');
    if (ck) out.push({ label: ck.getAttribute('aria-label') || VT('keys.mark'), icon: 'check', run: () => run('docToggle', ck) });
    const url = d ? (tg.set.visa?.docs?.some((x) => x.id === id) ? tg.set.visa.source?.url : tg.set.program?.source?.url || tg.program.source?.url) : '';
    return [...out, ...src(url)];
  }
  const a = li.querySelector('a[href]');
  if (a) return src(a.getAttribute('href'));
  const b = li.querySelector('button[data-action]');
  if (b) return [{ label: VT('menu.detail'), icon: 'fwd', run: () => run(b.dataset.action, b) }];
  return [];
}

function sayStudyCount() {
  say(studyCountSay(studyView()));
}
// 숫자 칸: 읽을 수 있는 값이면 바로 조건에 넣고, 아니면 조건은 그대로 두고 칸 아래에 알린다. 돈은 다른 앱에도 알리니, 읽지 못하면 적으시기 전의 값으로 둔다(「100-120」을 치시는 동안 들어간 100이 남지 않게).
// 치는 동안 칸은 다시 그리지 않는다(커서와 휴대폰 자판을 지킨다). 칸 아래 글과 결과 자리만 바꾼다.
let studySayTimer = null, typed = null; // 지금 치시는 돈 칸(el)과 적으시기 전의 값(was)
function studyInput(el) {
  const key = el.dataset.key;
  if (key !== 'gradePct' && key !== 'fundsWon') return;
  const v = parseWhole(el.value, 0, key === 'gradePct' ? GRADE_MAX : FUNDS_MAX_MAN);
  if (key === 'fundsWon' && typed?.el !== el) typed = { el, was: studyProfile().fundsWon };
  S.studyText = { ...S.studyText, [key]: el.value };
  if (v === undefined) { S.studyErrors = { ...S.studyErrors, [key]: true }; if (key === 'fundsWon' && !studyLocked() && studyProfile().fundsWon !== typed.was) studyWrite(setField(studyProfile(), key, typed.was)); }
  else {
    const { [key]: _gone, ...rest } = S.studyErrors; S.studyErrors = rest; handled.add(key);
    root.querySelector(`[data-action="meUndo"][data-id="${key}"]`)?.closest('.because')?.remove(); // 직접 적으시면 골라 둔 까닭은 사라진다
    if (!studyLocked()) studyWrite(setField(studyProfile(), key, v === null ? null : key === 'fundsWon' ? v * 10000 : v));
  }
  const bad = !!S.studyErrors[key];
  if (bad) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
  const hint = root.querySelector(`#${el.id}-hint`);
  if (hint) { hint.textContent = condHint(state.lang, key, bad); hint.setAttribute('class', bad ? 'sx-hint is-error' : 'sx-hint'); }
  const result = root.querySelector('#sx-cond-result');
  if (result) result.innerHTML = renderCondResult(condView());
  const note = root.querySelector('.sx-store');
  if (note && !study.persisted() && !/is-warn/.test(note.getAttribute('class') || '')) { render(false); return; }
  if (studySayTimer) clearTimeout(studySayTimer);
  studySayTimer = setTimeout(() => {
    studySayTimer = null;
    if (S.page !== 'cond') return;
    if (S.studyErrors[key]) say(condHint(state.lang, key, true)); else sayStudyCount();
  }, 900);
}

function saveBody(body) {
  const task = state.tasks.find((x) => x.id === S.taskId);
  if (!task) return false;
  if (task.body === body) return true;
  if (!session.status().canEdit) return false;
  let next = upsertTask(state, { id: task.id, goal: task.goal, sourceId: task.sourceId, body });
  if (!next) return false;
  if (task.confirmedAt) next = { ...next, tasks: next.tasks.map((x) => (x.id === task.id ? { ...x, confirmedAt: null } : x)) };
  if (!commit(next)) return false;
  const ackEl = root.querySelector('#ack');
  if (ackEl) ackEl.checked = false;
  if (task.confirmedAt) {
    const st = root.querySelector('#task-status');
    if (st) st.innerHTML = statusHtml({ confirmedAt: null });
    S.flash = null;
    root.querySelector('#flash')?.remove();
    root.querySelector('#confirmed-result')?.remove();
    const sl = root.querySelector('#seal-slot'); if (sl) { sl.textContent = t('sealSlot'); sl.classList?.remove('is-sealed'); }
    say(t('editInvalid'));
  }
  return true;
}

function downloadPath(data, filename) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  let a = null;
  try {
    a = document.createElement('a');
    a.href = url; a.download = filename; a.rel = 'noopener';
    document.body.appendChild(a); a.click();
  } finally { a?.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
}
function requestCurrentBackup(useRemote, name) {
  pendingBackup = null;
  const snap = session.exportCurrent();
  downloadPath(snap, name);
  if (snap && snap.backupToken) pendingBackup = { snap, useRemote, owner: ownerKey() };
  return !!pendingBackup;
}
const accL = (ko, en) => (state.lang === 'en' ? en : ko);
const accOk = (r) => r !== false && r?.ok !== false;
const accStamp = () => new Date().toISOString().slice(0, 10);
/** 동의 화면을 닫고 돌아갈 쪽: 연 쪽이 학습 화면이나 내 정보면 그 쪽, 아니면 오늘. */
function consentBackPage() { return STUDY_PAGES.includes(S.consentReturn) || S.consentReturn === 'profile' ? S.consentReturn : 'today'; }
/** 동의 화면에 있으면 닫고 돌아간다. 보내는 사이 다른 쪽으로 옮겼으면 그 쪽에 그대로 둔다. */
const leaveConsent = () => { if (S.page === 'studyConsent') go(consentBackPage()); };
/** 다시 묻는 화면을 닫고 그사이 일어난 일을 알린다: 다른 곳에서 이미 다시 동의함(exists) · 다른 곳에서 지움(deleted, 동의를 거둔 뒤이므로 다시 묻지 않는다). */
function closeRenew(kind) {
  S.consentRenew = false; S.consentError = '';
  // 지워진 것은 아래 알림으로 한 번만 알린다(동기화가 띄우는 「다른 곳에서 지워졌어요」 알림을 함께 남기지 않는다).
  if (kind === 'deleted') { S.consentAsk = false; S.consentRefused = true; refusedSet(studyAcctId); studyAcct.clearNotice(); }
  // 다른 곳에서 이미 다시 동의했으면 다시 동의를 누른 것과 같이 계정 것을 이어 쓰고, 이 탭에 넣어 둔 조건과 바로 견준다
  // (이 화면을 보는 동안 미뤘다. 계정 알림이 이미 견줬으면 건너뛴다).
  if (kind === 'exists') {
    seenSet(studyAcctId); refusedSet(null); S.consentRefused = false; S.consentAsk = false;
    const sn = studyAcct.snapshot();
    if (sn.phase === 'consented' && !sn.outdated && studyCompared !== studyAcctId) settleStudy(sn);
  }
  leaveConsent();
  S.flash = accL(...(kind === 'deleted' ? DELETED_TEXT : RENEW_TEXT.exists)); render(false); say(S.flash);
}
// 계정에서 지우지 못했을 때: 다시 묻는 화면이면 누른 단추 곁의 알림 칸에, 그새 다른 화면으로 옮겼으면 위 알림에 띄운다.
function refuseFailed() {
  const msg = accL('지우지 못했어요. 잠시 뒤 다시 시도해 주세요.', 'Could not delete. Please try again later.');
  if (S.page === 'studyConsent') S.consentError = msg; else S.flash = msg;
  render(false); say(msg);
}
/** 옛 판 동의 문서에 다시 동의한다(동의 화면의 「다시 동의하고 계정에 계속 저장」). 조건은 보이던 것 그대로다. */
async function renewConsent() {
  S.consentBusy = 'save'; S.consentError = ''; render(false);
  const id = studyAcctId, ok = await studyAcct.renew({ minor: S.consentMinor, lang: state.lang === 'en' ? 'en' : 'ko' });
  S.consentBusy = false;
  if (id !== studyAcctId) return;
  const sn = studyAcct.snapshot();
  if (ok === true || ok === 'exists') {
    seenSet(id); refusedSet(null); S.consentRefused = false; S.consentAsk = false; S.consentRenew = false;
    // 다시 동의한 뒤에야 이 탭에 넣어 둔 조건과 견준다(같으면 비우고, 다르면 어느 쪽을 쓸지 고르게 한다).
    studyCompared = null; if (sn.phase === 'consented' && !sn.outdated) settleStudy(sn);
    leaveConsent(); S.flash = accL(...(ok === true ? RENEW_TEXT.renewed : RENEW_TEXT.exists)); render(false); say(S.flash); return;
  }
  // 그새 다른 곳에서 지워졌으면 다시 묻는 화면은 맞지 않는다: 닫고 알린다. 그 밖의 실패는 이 화면에 까닭을 띄운다.
  if (sn.phase === 'none') { closeRenew('deleted'); return; }
  S.consentError = accL(...RENEW_TEXT.error); render(false); say(S.consentError);
}
Object.assign(ACT, {
  studyConsentOpen() {
    if (S.consentBusy) return; // 계정에서 지우거나 저장하는 중에는 이 화면을 새로 열지 않는다(끝나면 상태가 바뀐다).
    S.consentReturn = S.page === 'studyConsent' ? S.consentReturn : S.page; S.consentMinor = null; S.consentGuardian = false; S.consentError = '';
    // 옛 판 동의 문서가 있으면 같은 화면을 「다시 묻기」로 연다(바뀐 점과 계정에서 지우고 이 탭에 두기).
    const sn = studyAcct.snapshot(); S.consentRenew = sn.phase === 'consented' && sn.outdated === true;
    go('studyConsent');
  },
  consentBack() { if (S.consentBusy) return; S.consentRenew = false; go(consentBackPage()); },
  consentAge(el) { if (S.consentBusy) return; S.consentMinor = el.dataset.id === 'minor'; if (!S.consentMinor) S.consentGuardian = false; S.consentError = ''; render(false); root.querySelector(`[data-action="consentAge"][data-id="${el.dataset.id}"]`)?.focus(); },
  consentGuardian() { if (S.consentBusy) return; S.consentGuardian = !S.consentGuardian; render(false); root.querySelector('[data-action="consentGuardian"]')?.focus(); },
  async consentSave() {
    if (S.consentBusy || S.consentMinor === null || (S.consentMinor && !S.consentGuardian)) return;
    if (S.consentRenew) { await renewConsent(); return; }
    S.consentBusy = 'save'; S.consentError = ''; render(false);
    const id = studyAcctId, sent = tabStudyProfile(), ok = await studyAcct.give({ profile: sent, minor: S.consentMinor, lang: state.lang === 'en' ? 'en' : 'ko' });
    S.consentBusy = false;
    if (id !== studyAcctId) return; // 그사이 다른 계정으로 바뀌었다: 앞 계정의 결과를 이 계정에 알리지 않는다.
    if (ok === 'exists') {
      S.consentAsk = false; studyCompared = null;
      const sn = studyAcct.snapshot(); if (sn.phase === 'consented' && !sn.outdated) settleStudy(sn);
      leaveConsent();
      S.flash = accL('이 계정에는 이미 계정에 저장한 조건이 있어요. 그 조건을 이어서 써요.', 'This account already has saved conditions. Continuing with them.'); render(false); say(S.flash); return;
    }
    if (ok !== true) { S.consentError = accL('계정에 저장하지 못했어요. 조건은 이 탭에 그대로 있어요. 잠시 뒤 다시 시도해 주세요.', 'Could not save to your account. Your conditions are still in this tab. Please try again later.'); render(false); say(S.consentError); return; }
    seenSet(id); refusedSet(null); S.consentRefused = false; studyCompared = id; S.consentAsk = false; S.studyChoice = false;
    // 서버가 받은 뒤에만 탭을 비운다. 보내는 사이 다른 쪽에서 더 고친 것은 탭에 있으니, 계정 문서에 이어 적고 비운다(적지 못하면 탭에 두고 고르게 한다).
    const later = tabStudyProfile();
    let moved = true;
    if (!sameStudy(sent, later)) { try { studyAcct.write(normalizeStudyProfile({ ...later, v: 1 }), studyDiff(sent, later)); } catch { moved = false; } }
    if (moved) { study.clear(); study.setOwner(id); } else S.studyChoice = true;
    leaveConsent(); S.flash = accL('계정에 저장했어요. 다른 기기에서도 이어서 볼 수 있어요.', 'Saved to your account. You can continue on other devices.'); render(false); say(S.flash);
  },
  // 옛 판 동의 문서를 다시 동의하지 않는다: 계정 것을 이 탭에 옮겨 두고 계정에서 지운다(설계 P1-9). 지우지 못하면 아무것도 옮기지 않는다.
  async studyRenewRefuse() {
    if (S.consentBusy || !studyAcctId) return;
    const id = studyAcctId;
    let sn = studyAcct.snapshot();
    // 다시 동의가 끊겨 계정 것을 잠깐 못 보는 채(또는 계정에 닿지 못한 채) 이 화면에 남았으면 먼저 다시 불러온다.
    // 누른 단추가 아무 일도 하지 않게 두지 않고, 지울 수 있는지 모르는 채 지울지 묻지 않는다.
    if (S.consentRenew && (!(sn.phase === 'consented' && sn.outdated) || sn.error)) {
      S.consentBusy = 'refuse'; S.consentError = ''; render(false);
      try { await studyAcct.retry(); } catch { /* 아래에서 상태로 판단한다 */ }
      S.consentBusy = false;
      if (id !== studyAcctId) return;
      sn = studyAcct.snapshot();
      if (sn.phase === 'none') { closeRenew('deleted'); return; }
      if (sn.phase === 'consented' && !sn.outdated) { closeRenew('exists'); return; }
      if (sn.phase !== 'consented' || sn.error) { refuseFailed(); return; }
      render(false);
    }
    if (!(sn.phase === 'consented' && sn.outdated)) return;
    // 다시 동의 전에는 이 탭과 견주기를 미룬다: 로그인 전에 이 탭에 넣어 둔 조건이 계정 것과 다르면, 지운 뒤 계정 것으로 바뀐다고 미리 알리고 묻는다.
    const tabP = tabStudyProfile(), replaces = !!sn.profile && hasStudyData(tabP) && !sameStudy(tabP, sn.profile);
    if (!confirm(accL(...(replaces ? RENEW_TEXT.confirmRefuseReplace : RENEW_TEXT.confirmRefuse)))) return;
    const keep = sn.profile ? normalizeStudyProfile({ ...sn.profile, v: 1 }) : null;
    S.consentBusy = 'refuse'; S.consentError = ''; render(false);
    const ok = await studyAcct.remove();
    S.consentBusy = false;
    if (id !== studyAcctId) return;
    if (ok) {
      // 지운 계정의 조건을 그 계정 주인의 탭 저장으로 옮긴다(로그아웃하면 탭 저장 규칙대로 지워진다).
      if (keep && session.status().accountId === id) { study.clear(); study.setOwner(id); try { study.set(keep); } catch {} }
      seenSet(null); S.consentRefused = true; refusedSet(id); S.studyChoice = false; studyCompared = null; studyAcct.clearNotice();
      S.consentRenew = false; leaveConsent();
      S.flash = accL(...RENEW_TEXT.refused); render(false); say(S.flash); return;
    }
    refuseFailed();
  },
  consentRefuse() {
    if (S.consentBusy) return;
    S.consentRefused = true; refusedSet(studyAcctId); S.consentAsk = false;
    if (S.page === 'studyConsent') go(STUDY_PAGES.includes(S.consentReturn) || S.consentReturn === 'profile' ? S.consentReturn : 'today');
    S.flash = accL('이 탭에만 둘게요. 내 정보에서 언제든 계정에 저장할 수 있어요.', 'Kept in this tab only. You can save to your account any time on the Profile page.'); render(false); say(S.flash);
  },
  async studyAccountDelete() {
    if (S.consentBusy) return;
    if (!confirm(accL('계정에 저장한 「내 조건」 · 「다가오는 날」 · 고른 과정 · 서류 표시를 지우고 동의를 거둬요. 지울까요?', 'Delete the conditions, upcoming dates, program and marks saved to your account and withdraw your consent?'))) return;
    const id = studyAcctId;
    S.consentBusy = 'refuse'; render(false);
    const ok = await studyAcct.remove();
    S.consentBusy = false;
    if (id !== studyAcctId) return;
    // 이 탭에서 지웠으니 지우는 사이 알게 된 「다른 곳에서 지워졌어요」는 끈다(같은 일을 두 번 알리지 않게).
    if (ok) { seenSet(null); S.consentRefused = true; refusedSet(studyAcctId); S.studyChoice = false; studyCompared = null; studyAcct.clearNotice(); me?.forget(); }
    S.flash = ok ? accL('계정의 유학 준비 자료를 지웠어요. 이제 넣는 조건은 이 탭에만 남아요.', 'Deleted your study data from the account. Conditions you add now stay in this tab only.') : accL('지우지 못했어요. 잠시 뒤 다시 시도해 주세요.', 'Could not delete. Please try again later.');
    render(false); say(S.flash);
  },
  async studyAccountRetry() { await studyAcct.retry(); render(false); },
  studyUseAccount() { study.clear(); if (studyAcctId) study.setOwner(studyAcctId); S.studyChoice = false; S.flash = accL('계정에 저장된 조건을 써요.', 'Using the conditions saved to your account.'); render(false); say(S.flash); },
  studyUseTab() {
    const tabP = tabStudyProfile();
    if (!hasStudyData(tabP)) { ACT.studyUseAccount(); return; }
    const next = normalizeStudyProfile({ ...tabP, v: 1 });
    try { studyAcct.write(next, () => next); } catch { return; }
    study.clear(); if (studyAcctId) study.setOwner(studyAcctId); S.studyChoice = false;
    S.flash = accL('이 탭의 조건으로 계정을 바꿨어요.', 'Replaced your account conditions with this tab.'); render(false); say(S.flash);
  },
  studyNoticeClose() { studyAcct.clearNotice(); render(false); },
  async studyDraftAccount() { await studyAcct.useAccount(); S.flash = accL('계정에 저장된 조건을 써요.', 'Using the conditions saved to your account.'); render(false); say(S.flash); },
  async studyDraftPick() {
    const d = studyAcct.snapshot().localDrafts[0];
    if (!d) return;
    const ok = await studyAcct.pickDraft(d.id);
    S.flash = ok ? accL('남은 변경을 계정에 올려요.', 'Sending the unsent changes to your account.') : accL('남은 변경을 찾지 못했어요. 계정 것을 써요.', 'Could not find the unsent changes. Using the account.');
    render(false); say(S.flash);
  },
  accountSignIn: async () => {
    if (S.page === 'translate' && S.tr) trReturnSet(S.tr.docId);
    else if (S.page === 'doccheck' && S.dc && docCheckItems(S.dc.docId)) trReturnSet(S.dc.docId, 'doccheck');
    try { if (!(await session.signIn())) trReturnClear(); } catch (err) { trReturnClear(); throw err; }
  },
  accountSignOut: async () => {
    // 계정에 올라가지 않은 조건 변경이 있으면 한 번 더 보내 보고, 그래도 남으면 확인받고 지운다(공용 기기).
    // 고르기를 기다리는 남은 초안도 올라가지 않은 변경이다(그때 동기화는 보내는 중이 아니라고 알린다).
    const unsent = () => { const sn = studyAcct.snapshot(); return sn.pending || sn.localDrafts.length > 0; };
    if (unsent()) {
      if (studyAcct.snapshot().pending) await studyAcct.retry();
      if (unsent()) {
        if (!confirm(accL('계정에 아직 올라가지 않은 조건 변경이 있어요. 로그아웃하면 이 변경은 지워져요. 로그아웃할까요?', 'Some condition changes are not in your account yet. Signing out deletes them. Sign out?'))) return;
      }
    }
    const studyId = studyAcctId;
    trReturnClear(); // 로그아웃하는 동안 손님 화면을 다시 그리며 번역 쪽이 열리거나, 다음 사람에게 남지 않게 먼저 지운다.
    const r = await session.signOut();
    // 준비 글 쪽 사정으로 로그아웃이 거절되면 조건 초안도 그대로 둔다. 로그아웃한 뒤에만 이 계정의 초안 · 복구 기록을 지운다.
    if (!accOk(r)) { render(false); return; }
    studyAcct.discardLocal(studyId);
    S.flash = accL('로그아웃했습니다.', 'Signed out.'); render(false); say(S.flash);
  },
  accountRetry: async () => { await session.retry(); render(false); },
  accountImport: async () => {
    const r = await session.importGuest();
    if (accOk(r)) { S.flash = accL('이 탭의 경로를 계정으로 가져왔습니다.', 'Imported this tab\'s path into your account.'); say(S.flash); }
    render(false);
  },
  accountUseRemote: async () => {
    const st0 = session.status();
    if (st0.signedIn && !st0.loaded && st0.syncStatus === 'local-conflict') {
      pendingBackup = null;
      const owner0 = ownerKey();
      const acct0 = st0.accountId;
      const draft0 = S.draft;
      const ok = confirm(accL('이 기기에 보존된 로컬 복구 자료는 지우지 않고 그대로 남아 있어요. 계정에 저장된 자료를 불러올까요?', 'The preserved local recovery data on this device is kept and stays available. Load the version saved in your account?'));
      if (!ok) { render(false); return; }
      const st1 = session.status();
      if (S.draft !== draft0 || ownerKey() !== owner0 || st1.accountId !== acct0 || !(st1.signedIn && !st1.loaded && st1.syncStatus === 'local-conflict')) {
        S.flash = accL('계정 상태가 바뀌었어요. 내 정보에서 계정 상태를 확인한 뒤 다시 시도해 주세요.', 'Your account status changed. Check your account status in Profile and try again.');
        say(S.flash); render(false); return;
      }
      let r;
      try { r = await session.useRemote(); } catch (e) { r = false; }
      if (ownerKey() !== owner0 || session.status().accountId !== acct0) {
        S.flash = accL('계정이 바뀌어 작업을 마치지 않았어요. 계정 상태를 확인한 뒤 다시 시도해 주세요.', 'The account changed, so the action was not completed. Check your account status and try again.');
      } else if (accOk(r) && session.status().loaded) {
        S.flash = accL('계정 자료를 불러왔어요. 로컬 복구 자료는 이 기기에 그대로 남아 있어요.', 'Loaded the account version. The local recovery data is still kept on this device.');
      } else {
        S.flash = accL('계정 자료를 불러오지 못했어요. 연결과 계정 상태를 확인한 뒤 다시 시도해 주세요.', 'Could not load the account version. Check your connection and account status, then try again.');
      }
      say(S.flash); render(false); return;
    }
    if (requestCurrentBackup(true, `path-backup-${accStamp()}.json`)) { S.flash = accL('백업 파일 저장을 요청했어요. 파일이 저장된 것을 직접 확인한 뒤 내 정보의 확인 버튼을 누르면 계정 자료를 불러와요.', 'A backup file download was requested. After you check the file is saved, use the confirmation button in Profile to load the account version.'); say(S.flash); }
    else { S.flash = accL('아직 계정 자료를 불러올 준비가 되지 않았어요. 잠시 후 다시 시도하거나 계정 상태를 확인해 주세요.', 'Not ready to load the account version yet. Try again shortly or check your account status.'); say(S.flash); }
    render(false);
  },
  accountConfirmBackup: async () => {
    const p = pendingBackup;
    if (!p || p.owner !== ownerKey() || !session.status().canConfirmBackup) { pendingBackup = null; render(false); return; }
    if (p.useRemote && !confirm(accL('백업 파일이 저장된 것을 확인했다고 표시하고, 계정에 저장된 경로를 불러올까요? 현재 화면의 자료는 바뀝니다.', 'Mark that you checked the backup file is saved, and load the path saved in your account? The current view will be replaced.'))) { render(false); return; }
    if (!session.confirmBackup(p.snap)) { pendingBackup = null; S.flash = accL('자료가 바뀌어 이 백업 확인은 더 이상 유효하지 않아요. 다시 내보내 주세요.', 'Your data changed, so this backup confirmation is no longer valid. Please export again.'); render(false); say(S.flash); return; }
    pendingBackup = null;
    if (p.useRemote) {
      const r = await session.useRemote();
      if (accOk(r)) { S.flash = accL('계정에 저장된 경로를 불러왔습니다.', 'Loaded the path saved in your account.'); say(S.flash); }
    } else { S.flash = accL('백업 파일을 확인했다고 표시했어요.', 'Marked that you checked the backup file.'); say(S.flash); }
    render(false);
  },
  accountRecover: async (el) => {
    const r = await session.chooseRecovery(el.dataset.id);
    if (accOk(r)) { S.flash = accL('선택한 경로로 복구했습니다.', 'Restored the selected path.'); say(S.flash); }
    render(false);
  },
  accountExport: () => {
    if (requestCurrentBackup(false, `path-${accStamp()}.json`)) { S.flash = accL('백업 파일 저장을 요청했어요. 파일이 저장된 것을 직접 확인했다면 내 정보에서 확인 버튼을 눌러 주세요.', 'A backup file download was requested. If you checked the file is saved, use the confirmation button in Profile.'); say(S.flash); }
    render(false);
  },
  accountExportGuest: () => { downloadPath(session.exportGuest(), `path-device-${accStamp()}.json`); render(false); },
  accountExportRemote: async () => { downloadPath(await session.exportRemote(), `path-account-${accStamp()}.json`); render(false); },
  accountExportRecovery: () => { downloadPath(session.exportRecovery(), `path-recovery-${accStamp()}.json`); render(false); },
  clearGuest: () => {
    if (!confirm(accL('이 탭에 저장된 게스트 자료를 지울까요? 계정에 저장된 자료에는 영향이 없습니다.', 'Clear the guest data saved in this tab? Data saved in your account is not affected.'))) return;
    const r = session.clearGuest();
    if (accOk(r)) {
      settleCtl.clearGuest(); arrivalCtl.clearGuest(); ladderCtl.clearGuest();
      if (!session.status().accountId) { study.clear(); S.workHours = {}; resetPathDraft(null); S.studyText = {}; S.studyErrors = {}; me?.forget(); handled.clear(); byHandSet({ linked: false, place: null }); } // 로그인하셨으면 조건과 알려 주신 것은 그 계정의 것이라 남긴다
      S.flash = accL('이 탭의 게스트 자료를 지웠습니다.', 'Cleared guest data in this tab.'); say(S.flash);
    }
    render(false);
  },
});
let moreAt = 0;
root.addEventListener('click', (e) => {
  // 본문으로 건너뛰기: 주소와 방문 기록은 그대로 두고 초점만 본문 제목으로 옮긴다.
  if (e.target.closest?.('a.skip')) { e.preventDefault?.(); root.querySelector('#pane h1, h1')?.focus(); return; }
  const el = e.target.closest('button[data-action]');
  if (!el) return;
  // 「더 보기」를 두 번 누른 손님의 둘째 누름이 막 열린 메뉴의 줄에 닿지 않게 한다(키보드로 누른 것은 detail이 0이다).
  if (S.more && e.detail > 0 && Date.now() - moreAt < 600) return;
  run(el.dataset.action, el);
});
function feeEvent(event) {
  return S.page === 'path' && root.contains(event.target) &&
    handleServiceFeesEvent(event, { lang: state.lang, serviceFees: S.serviceFees });
}
root.addEventListener('toggle', (e) => {
  if (feeEvent(e)) return;
  if (e.target?.classList?.contains('practice')) S.practiceOpen = !!e.target.open;
}, true);
root.addEventListener('compositionstart', (e) => {
  if (!root.contains(e.target)) return;
  if (compTimer) { clearTimeout(compTimer); compTimer = null; }
  composingEl = e.target; composingOwner = ownerKey();
});
root.addEventListener('compositionend', (e) => {
  const el = e.target;
  if (el !== composingEl) return;
  if (compTimer) clearTimeout(compTimer);
  compTimer = setTimeout(() => {
    compTimer = null;
    if (composingEl !== el) return;
    composingEl = null; composingOwner = null;
    if (deferredRender) { const f = deferredFocus; deferredRender = false; deferredFocus = false; render(f); }
  }, 0);
});
root.addEventListener('input', (e) => {
  if (!root.contains(e.target)) return;
  if (e.isComposing) { if (composingEl !== e.target) { composingEl = e.target; composingOwner = ownerKey(); } }
  if (composingEl === e.target && composingOwner !== ownerKey()) return;
  if (feeEvent(e)) return;
  if (e.target.dataset.action === 'jobQuery') { S.jobQueryText = e.target.value; return; }
  if (askCtl.input(e.target)) return;
  if (settleCtl.input(e.target)) return;
  if (ladderCtl.input(e.target)) return;
  if (e.target.dataset.action === 'trText') {
    // 다시 그리지 않고 글자 수와 단추만 고친다(한글 · 키릴 입력 중에 칸을 덮지 않게).
    if (!S.tr || S.tr.phase === 'sending') return;
    S.tr.text = e.target.value;
    const cnt = root.querySelector('#tr-count'); if (cnt) cnt.textContent = trCountText(S.tr.text, state.lang === 'en');
    const btn = root.querySelector('[data-action="trSend"]'); if (btn) btn.disabled = !trCanSend(S.tr);
    if (S.tr.error) { S.tr.error = null; e.target.removeAttribute('aria-invalid'); e.target.setAttribute('aria-describedby', 'tr-count'); root.querySelector('#tr-err')?.remove(); }
    return;
  }
  if (e.target.dataset.action === 'dcText') {
    if (!S.dc || S.dc.phase === 'sending') return;
    S.dc.text = e.target.value;
    const cnt = root.querySelector('#dc-count'); if (cnt) cnt.textContent = trCountText(S.dc.text, state.lang === 'en');
    const btn = root.querySelector('[data-action="dcSend"]'); if (btn) btn.disabled = !dcCanSend(S.dc);
    if (S.dc.error) { S.dc.error = null; e.target.removeAttribute('aria-invalid'); e.target.setAttribute('aria-describedby', 'dc-count'); root.querySelector('#dc-err')?.remove(); }
    return;
  }
  if (e.target.dataset.action === 'studyInput') {
    try { studyInput(e.target); } catch (err) { const m = getAccountErrorMessage(err, state.lang); S.flash = esc(m); render(false); say(m); }
    return;
  }
  if (e.target.dataset.action === 'body') {
    const v = e.target.value, ss = e.target.selectionStart, se = e.target.selectionEnd;
    if (!saveBody(v)) {
      render(false);
      const b = root.querySelector('#body');
      if (b && b.value !== v) { b.value = v; if (document.activeElement === b) { try { b.setSelectionRange(ss, se); } catch { /* ignore */ } } }
      return;
    }
    const cnt = root.querySelector('#count'); if (cnt) cnt.textContent = countText(v);
    if (S.error === 'needBody' && e.target.value.trim()) { S.error = null; e.target.removeAttribute('aria-invalid'); const err = root.querySelector('#edit-err'); if (err) err.textContent = ''; }
  }
});
// 내 길(유학 중) 날짜 칸: 자판으로 친 날짜는 칸을 떠나거나 Enter를 누를 때 확정한다. 치는 동안 브라우저가 내는 change
// (연도 첫 숫자의 0002년, 연-월-일 순서에서 일 첫 숫자의 1일)로 저장하고 판을 다시 그리면 칸이 새로 만들어져 치던 날짜가
// 지워지거나 덜 친 날짜가 저장된다(검수 path-c-move-1216b Opus 대체 F1). 확정한 날이 저장되면 판을 다시 그리고,
// 넣을 수 없는 날짜면 칸은 그대로 두고 정착 화면과 같은 까닭 글을 칸 아래에 붙인다.
// 칸을 떠나면 날짜는 바로 저장하고 판은 그 뒤에 다시 그린다. 다른 단추를 누르며 떠나면 그 click이 끝난 뒤에, Tab으로 떠나면
// 초점이 다음 자리로 옮겨 간 뒤에 그린다(먼저 그리면 누른 단추가 바뀌어 click이 사라지고, 옮겨 간 초점을 잃는다).
// 까닭 글도 같이 미룬다. 누르는 도중에 붙이면 아래 단추가 밀려 click이 빗나간다(검수 path-c-move-1216c Opus 대체 FA1, FA2).
// arrTyped는 자판으로 친 칸, arrPick은 달력을 여는 손짓(칸 누르기, Alt+아래, F4, Space)을 한 칸이다. 달력에서 고른 날은 친 뒤라도 바로 확정한다(FA3).
let arrTyped = null, arrPick = null, arrPointing = false, arrLater = null;
const isTodayArrival = (el) => S.page === 'today' && el?.id === 'today-arr-date';
function commitTodayArrival(el, later = false) {
  arrTyped = null; arrPick = null;
  const before = JSON.stringify(arrivalCtl.snapshot() ?? null);
  if (!arrivalCtl.change(el, { commit: true })) return;
  const same = JSON.stringify(arrivalCtl.snapshot() ?? null) === before;
  if (later) arrLater = { at: renders, el: same ? el : null };
  else if (same) todayArrivalError(el);
  else render(false);
}
function flushTodayArrival() {
  const w = arrLater; arrLater = null;
  if (!w || w.at !== renders) return;
  if (!w.el) render(false);
  else if (root.contains(w.el)) todayArrivalError(w.el);
}
/** 내 길 날짜 칸 아래의 까닭 글을 붙이거나 뗀다. 칸은 다시 만들지 않는다. */
function todayArrivalError(input) {
  const msg = arrivalCtl.dateError(), box = input.closest('.date-pick');
  let p = root.querySelector('#s90-err');
  if (!msg || !box) { p?.remove(); return; }
  if (!p) {
    p = document.createElement('p');
    p.setAttribute('id', 's90-err'); p.setAttribute('class', 'err'); p.setAttribute('role', 'alert');
    box.appendChild(p);
  }
  p.textContent = msg;
}
// 칸 바깥을 누르면 달력을 여는 손짓은 끝난 것이다. 남겨 두면 떠나며 온 change가 그리기를 미루지 못한다(검수 path-after-1217a 카본 A2).
root.addEventListener('pointerdown', (e) => { arrPointing = true; arrPick = isTodayArrival(e.target) ? e.target : null; }, true);
const arrPointerUp = () => { arrPointing = false; if (arrLater) setTimeout(flushTodayArrival, 0); };
root.addEventListener('pointerup', arrPointerUp, true);
globalThis.addEventListener?.('pointerup', arrPointerUp, true);
globalThis.addEventListener?.('pointercancel', arrPointerUp, true);
root.addEventListener('focusout', (e) => {
  const el = e.target;
  if (!isTodayArrival(el) || arrTyped !== el) return;
  commitTodayArrival(el, true);
  // 누르는 중이면 손을 뗄 때(pointerup) 그린다. 그 밖(Tab, 손을 먼저 떼고 초점이 나중에 옮겨 가는 터치 기기)은 타이머가 그린다.
  if (!arrPointing) setTimeout(flushTodayArrival, 0);
});
root.addEventListener('change', (e) => {
  const a = e.target.dataset.action;
  if (feeEvent(e)) return;
  if (a === 'workHoursChange' && S.page === 'post') {
    S.workHours[e.target.dataset.key] = e.target.value;
    render(false);
    const result = root.querySelector('[data-work-result]')?.querySelector('strong');
    if (result) say(result.textContent);
    return;
  }
  if (e.target.dataset.admissionField && S.page === 'path') {
    const key = e.target.dataset.admissionField;
    S.admission[key] = e.target.value;
    if (key === 'targetTerm') delete S.admission.roundStart;
    render(false);
    const summary = pathPlanSay(pathView());
    if (summary) say(summary);
    return;
  }
  if (askCtl.change(e.target)) return;
  if (settleCtl.change(e.target)) return;
  // 내 길 날짜 칸: 자판으로 치는 동안(칸에 초점이 있고 자판을 친 뒤)의 change는 치는 중이다. 달력에서 고른 날짜는 바로 확정한다.
  // 칸을 떠나는 중에 온 change(글 칸처럼 떠날 때 값을 넘기는 브라우저는 누른 단추로 초점이 옮겨 간 뒤에 보낸다)는 focusout처럼 그리기만 미룬다(WebKit 실측).
  if (isTodayArrival(e.target)) {
    const el = e.target;
    if (arrPick === el || arrTyped !== el || document.activeElement !== el) {
      const leaving = arrPick !== el && document.activeElement !== el;
      commitTodayArrival(el, leaving);
      if (leaving && !arrPointing) setTimeout(flushTodayArrival, 0);
    }
    return;
  }
  if (arrivalCtl.change(e.target)) { if (S.page === 'today') render(false); return; }
  if (ladderCtl.change(e.target)) return;
  if (careCtl.change(e.target)) return;
  if (a === 'loc') {
    const v = e.target.value;
    if (v !== state.location) {
      if (canChoose() && choose(updateProfile(state, { location: v }))) { byHandSet({ place: v }); tellMe('place', v === 'unknown' ? null : v); S.draft = newDraft(); render(false); say(`${VT('me.where')}: ${VT(`me.${v}`)}`); }
      // 못 바꿨으면(잠김, 저장 실패) 선택 칸을 지금 값으로 다시 그리고, choose가 남긴 까닭(S.flash)을 보인다.
      else { render(false); root.querySelector('[data-action="loc"]')?.focus(); }
    }
  }
  else if (a === 'studyInput' && e.target.dataset.key === 'fundsWon') { typed = null; if (!S.studyErrors.fundsWon && !studyLocked()) tellMe('fund', studyProfile().fundsWon); } // 글자마다가 아니라 다 적으셨을 때 한 번. 읽지 못한 금액은 알리지 않는다
  else if (a === 'jobBoard') { S.jobBoard = e.target.value || 'all'; S.jobPage = 0; render(false); root.querySelector('[data-action="jobBoard"]')?.focus(); }
  else if (a === 'savedJobs') { S.onlySaved = !!e.target.checked; S.jobPage = 0; render(false); root.querySelector('[data-action="savedJobs"]')?.focus(); }
  else if (a === 'topic') { S.help = e.target.value; S.copyMsg = null; render(false); root.querySelector('#topic')?.focus(); }
  // 점검 줄의 표시는 다시 그리지 않는다(칸이 스스로 보인다). 번호만 이 메모리에 둔다.
  else if (S.dc && a === 'dcMark') {
    const i = Number(e.target.dataset.value);
    if (Number.isInteger(i) && i >= 0) { const key = dcMarkKey(state.lang, i); if (e.target.checked) S.dc.marks.add(key); else S.dc.marks.delete(key); }
  }
  else if (S.dc && S.dc.phase !== 'sending' && ['dcAge', 'dcGuardian', 'dcAgree'].includes(a)) {
    if (a === 'dcAge' && ['adult', 'teen', 'under14'].includes(e.target.value)) { S.dc.age = e.target.value; if (S.dc.age !== 'teen') S.dc.guardian = false; if (S.dc.age === 'under14') S.dc.agree = false; }
    else if (a === 'dcGuardian') S.dc.guardian = !!e.target.checked;
    else if (a === 'dcAgree') S.dc.agree = !!e.target.checked;
    const id = e.target.id;
    render(false); if (id) root.querySelector('#' + id)?.focus();
  }
  else if (S.tr && S.tr.phase !== 'sending' && ['trKind', 'trAge', 'trGuardian', 'trAgree'].includes(a)) {
    if (a === 'trKind' && translateKindChoice(S.tr.docId) && ['grad', 'transcript'].includes(e.target.value)) S.tr.kind = e.target.value;
    else if (a === 'trAge' && ['adult', 'teen', 'under14'].includes(e.target.value)) { S.tr.age = e.target.value; if (S.tr.age !== 'teen') S.tr.guardian = false; if (S.tr.age === 'under14') S.tr.agree = false; }
    else if (a === 'trGuardian') S.tr.guardian = !!e.target.checked;
    else if (a === 'trAgree') S.tr.agree = !!e.target.checked;
    const id = e.target.id;
    render(false); if (id) root.querySelector('#' + id)?.focus();
  }
});
root.addEventListener('submit', (e) => {
  if (feeEvent(e)) return;
  if (e.target?.getAttribute?.('data-form') === 'ev') { e.preventDefault(); evidenceAsk(e.target.querySelector('#ev-q')?.value || ''); return; }
  if (!e.target.classList?.contains('jobs-filters')) return;
  e.preventDefault();
  ACT.searchJobs();
});
root.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'job-query') { e.preventDefault(); ACT.searchJobs(); return; }
  if (isTodayArrival(e.target)) {
    const el = e.target;
    if (e.key === 'Enter') {
      // 빈 칸이고 저장된 날도 까닭 글도 없으면 확정할 것이 없어 Enter를 가로채지 않는다(FA3).
      // 까닭 글이 떠 있으면 빈 칸 Enter로 걷는다(검수 path-after-1217a 카본 A1).
      if (el.value || el.validity?.badInput || arrivalCtl.snapshot()?.arrivalDate || arrivalCtl.dateError()) { e.preventDefault(); commitTodayArrival(el); }
      return;
    }
    if (e.key === 'F4' || e.key === ' ' || (e.altKey && e.key === 'ArrowDown')) arrPick = el;
    else if (e.key?.length === 1 || ['ArrowUp', 'ArrowDown', 'Backspace', 'Delete'].includes(e.key)) { arrTyped = el; arrPick = null; }
    else if (e.key === 'Tab') arrPick = null;
  }
  if (settleCtl.key(e)) return;
  const el = e.target.closest?.('.goal-choice');
  if (!el || !['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft'].includes(e.key)) return;
  e.preventDefault();
  const all = [...root.querySelectorAll('.goal-choice')], i = all.indexOf(el);
  const n = all[(i + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length];
  try { n.focus({ preventScroll: false }); } catch { n.focus(); }
});

hands = createHands({ doc: document, win: globalThis, root, run, items: findItems, askRow, step: stepSide, escape: escapeKey, rowMenu, t: VT, onUndoGone: () => { undoSlot = null; } });
S.draft = newDraft();
backView = readBackView();
arrivalHashPending = consumeArrivalHash();
if (arrivalHashPending) backView = null;
if (backView) notedView = JSON.stringify({ pathView: backView }); // 되살리는 사이 사람이 화면을 옮기면 이 칸 위에 쌓는다.
render(false);
void session.init().catch((err) => { const m = getAccountErrorMessage(err, state.lang); S.flash = esc(m); render(false); say(m); })
  .finally(() => {
    studySettled = true;
    // 로그인을 그만두고 손님으로 돌아온 것이 확실할 때만 지운다(일시 연결 오류나 로그인 이동 중에는 남긴다).
    if (['signed-out', 'unconfigured'].includes(session.status().accountStatus)) trReturnClear();
    // 「내 날짜」도 이때 주인을 정한다(로그아웃이 확실하면 지우고, 같은 계정이면 가렸던 값을 다시 보인다).
    const studyCleared = syncStudyOwner(), settleShown = settleOn() && ['today', 'settle', 'arrival'].includes(S.page);
    const arrivalCleared = arrivalCtl.sync(), ladderCleared = ladderCtl.sync();
    tellKnown();
    // 딥링크는 세션 주인과 문서가 확정된 뒤 한 번만 주 카드를 바꾸고 화면을 연다(부팅 중 손님 문서를 먼저 덮지 않는다).
    if (flushPendingArrivalHash()) return;
    if (ladderCleared || settleCtl.sync() || arrivalCleared || studyCleared || settleShown || backView) render(false);
    inviteSoon();
  });
void jobsFeed.load();
