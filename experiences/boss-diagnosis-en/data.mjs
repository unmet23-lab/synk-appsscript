/* 영문 60초 진단(/en/diagnosis/): 네온 영문 확정 문구표(2026-12-07)와 결정 규칙, 실물 준비서 틀.
   결정 규칙과 전송 칸 값(id, path, nextStep, target, purpose)은 한국어 /diagnosis/와 글자 그대로 같다(서버 계약과 256조합 대조 시험).
   화면 글은 영어 정본만 쓰고 가운뎃점, 줄표, 외부 AI 도구 이름을 쓰지 않는다. */

/** 한국어 화면과 따로 저장한다(두 화면의 진행 상태가 서로 덮지 않게) */
export const STORE_KEY = 'synk.bossDiagnosisEn.v1';
/** 같은 탭에서 다음 화면(/en/studio/fit/ 등)이 읽는 이어받기 기록(한국어 화면과 같은 이름) */
export const HANDOFF_SESSION_KEY = 'synk.handoff.v1';
export const HANDOFF_ENDPOINT = 'https://workspace.synk.im/api/public/handoff';
/** /studio/fit/이 같은 탭에 남기는 고른 값(철회하면 함께 지운다) */
export const STUDIO_FIT_STORE_KEY = 'synk.studioFit.v1';
/** 영문 견적 화면 /en/studio/fit/의 고른 값(철회하면 한국어 화면 값과 함께 지운다) */
export const STUDIO_FIT_EN_STORE_KEY = 'synk.studioFitEn.v1';
/** /ai/ 와 /shift/solio/ 가 같은 탭에 남기는 이어받은 진단 조건(철회하면 함께 지운다) */
export const AI_HANDOFF_STORE_KEY = 'synk.aiHandoff.v1';
export const SOLIO_HANDOFF_STORE_KEY = 'synk.solioHandoff.v1';
export const CONSENT_VERSION = '2026-12-07-v1';
export const SOURCE_SERVICE = 'boss-diagnosis';
export const HANDOFF_DAYS = 7;

/** 이어받기 코드를 실제로 꺼내 쓰는 화면(마케팅은 영문 화면, 아카데미와 SHIFT는 아직 한국어 화면만 코드를 받는다) */
export const HANDOFF_TARGETS = { academy: '/ai/', shift: '/shift/solio/', marketing: '/en/studio/fit/' };

/** 언어 화면마다 다른 흐름 값(app.js와 handoff-client.mjs는 두 화면이 같다) */
export const FLOW = {
  /** 철회할 때 지우는 견적 값. keepOwnFit이면 철회한 코드로 채운 것만 지운다 */
  fitStoreKeys: [STUDIO_FIT_STORE_KEY, STUDIO_FIT_EN_STORE_KEY],
  keepOwnFit: true,
  /** true면 진행 중 문구를 #handoff-status 한 곳에만 쓰고 지난 안내를 비운다 */
  singleStatus: true,
  /** 되찾기 요청이 4xx로 거절되면 모두 「서버에 기록 없음」으로 본다(false면 404, 410, 400, 422만) */
  anyRejectIsGone: false,
};

export const COPY = {
  brand: 'synk',
  homeHref: '/en/',
  quoteLink: 'Ad Studio (EN)',
  quoteHref: '/en/studio/',
  langLink: '한국어',
  langHref: '/diagnosis/',
  langCode: 'ko',
  title: '60-Second SYNK Diagnosis | SYNK',
  description: 'Answer four questions without signing in to get your top execution path and a ready-to-use one-page action brief in 60 seconds.',
  h1: 'Find the right execution path for your business in 60 seconds',
  lead: 'Select four answers without signing in to see whether to learn, build with tools, or delegate, along with a one-page action brief you can use today.',
  prev: 'Back',
  next: 'Next',
  finish: 'See My Result',
  restart: 'Start Over',
  progress: 'Progress',
  topPick: 'Top pick',
  ladderTitle: 'SYNK Growth Ladder: every next step connects in one flow',
  deliverableTitle: 'Your one-page action brief, ready to use now',
  copyAll: 'Copy Full Brief',
  copied: 'Copied',
  print: 'Print or Save as PDF',
  handoffTitle: 'Carry this diagnosis straight into the next screen',
  handoffLead: 'We issue a one-time handoff code so you never re-enter the same answers. Only the items shown below are sent, and they expire automatically after 7 days.',
  previewTitle: 'Preview of items to be sent',
  noPersonal: 'No personal identifiers such as email, phone number, or name are included.',
  consent: 'I agree to send the items above once to the selected SYNK service and keep them for 7 days.',
  issue: 'Get a One-Time Handoff Code',
  codeLabel: 'Handoff code',
  copyCode: 'Copy Code',
  goWithCode: 'Continue with This Code',
  withdraw: 'Withdraw Consent and Delete Now',
  withdrawn: 'Your consent has been withdrawn and the diagnosis data you sent was deleted right away.',
  localSaved: 'We could not reach the server, so a temporary handoff record was saved safely in this browser. Your answers stay as they are when you come back or use the button below.',
  localOpen: 'Continue with Saved Answers',
  issuing: 'Issuing your handoff code.',
  withdrawFailed: 'We could not reach the server to send your withdrawal. Please tap once more after you are back online.',
  withdrawRetryLater: 'Please withdraw again once the server connection is restored. The record in this browser was deleted, but we could not yet confirm the server record.',
  alreadyGone: 'This code no longer exists on the server (expired, withdrawn, or already used). Any record left in this browser was also deleted.',
  memoryOnly: 'Browser storage is limited, so your answers disappear when you close this screen. Please copy the brief before leaving.',
  sessionBlocked: 'Temporary browser storage is blocked, so your answers cannot pass to the next screen automatically. Please copy the brief above.',
  localOpenAcademy: 'Open the Academy Guide',
  localOpenShift: 'Go to the SOLIO Guide',
  /** 서버 장애와 sessionStorage 차단이 겹쳐 코드 없이 빈 /en/studio/fit/을 열 때(이어서 넣기로 오해하지 않게) */
  localOpenMarketingFallback: 'Open 60s Ad Quote Check',
  withdrawRetry: 'Try Withdrawing Again',
  withdrawing: 'Sending your withdrawal request.',
  withdrawForbidden: 'The server did not accept the withdrawal check, so we could not confirm the server record was deleted. Please do not continue with this code and try again.',
  withdrawPending: 'You cannot continue with this code until the withdrawal is complete. Please tap Try Withdrawing Again below.',
  usedNote: 'This code was already passed to the next screen. To hand off again, agree below and get a new code.',
  issueAgain: 'Issue a New Handoff Code',
  withdrawnPick: 'Consent withdrawn. Your previous answers and handoff record were all deleted. You can start over whenever you like.',
  needConsent: 'Check the items below, agree, and get a code to continue to the next screen without re-entering anything.',
  codeHint: 'The button below passes this code automatically so your answers apply right away. Marketing opens in English, while Academy and SHIFT guides open in Korean for now. You can also paste the code into a consultation email.',
  mailDeliverable: 'Email Us with This Brief',
  /* 결과 카드 PNG(2026-12-09 확정 문구). 카드는 이 브라우저에서만 그리고 서버로 보내지 않는다 */
  saveCard: 'Save Result Card',
  cardSaved: 'Saved diagnosis result card (PNG).',
  cardShared: 'Shared diagnosis result card.',
  cardFailed: 'Could not save the card image in this browser. Please copy the brief above.',
  auditLink: 'Get a free 1-page ad review',
  auditHref: '/en/studio/fit/#audit',
  expires: 'Valid until',
  secondPrefix: 'Second pick',
  secondSep: ': ',
  whyPrefix: 'Why we recommend this',
};

export const QUESTIONS = [
  {
    key: 'role', no: 'Q1', title: 'What kind of business do you run?', short: 'Business type',
    list: [
      { id: 'store', label: 'Local Store or Offline Business', sub: 'Restaurant, cafe, clinic, academy, retail' },
      { id: 'brand', label: 'Product or Commerce Brand', sub: 'Food, beauty, lifestyle goods, online store' },
      { id: 'solo', label: 'Solo Founder or Freelancer', sub: 'Consulting, coaching, development, design, small team' },
      { id: 'org', label: 'Company or Institutional Team', sub: 'Marketing, operations, planning, or training team' },
    ],
  },
  {
    key: 'bottleneck', no: 'Q2', title: 'Which bottleneck do you want to solve first?', short: 'Main bottleneck',
    list: [
      { id: 'ad', label: 'Ads and Promotional Content', sub: 'Short-form videos, product visuals, brand films' },
      { id: 'workflow', label: 'Repetitive Work and Customer Replies', sub: 'Cutting daily research, docs, and reply time' },
      { id: 'skill', label: 'Practical AI Capability for You or Your Team', sub: 'Real workflow automation beyond basic intro sessions' },
      { id: 'growth', label: 'Traffic and Sales Conversion Structure', sub: 'Search visibility, lead capture, and structured follow-ups' },
    ],
  },
  {
    key: 'mode', no: 'Q3', title: 'Which working style fits you best right now?', short: 'Working style',
    list: [
      { id: 'learn', label: 'Learn Directly and Build Internal Skill', sub: 'Hands-on Academy workshops and team training' },
      { id: 'diy', label: 'Run Faster Yourself with AI Tools', sub: 'SYNK SHIFT SOLIO, SYNK Motif, and automated creation' },
      { id: 'delegate', label: 'Delegate to a Production Team', sub: 'SYNK Marketing and PULSE ad production' },
      { id: 'recommend', label: 'Recommend Based on My Current Situation', sub: 'Automatic priority pick by cost and speed' },
    ],
  },
  {
    key: 'budget', no: 'Q4', title: 'What is your current budget and timeline?', short: 'Budget range',
    list: [
      { id: 'zero', label: 'Under KRW 150,000/mo (~$100), Start Immediately', cardLabel: 'Under KRW 150k / mo', sub: 'Free tryouts and self-serve tools first' },
      { id: 'mid', label: 'KRW 150,000 to 2,000,000 (~$100 to $1,500), Start This Month', cardLabel: 'KRW 150k - 2M / mo', sub: 'Workshops, 15s to 30s ad films, tool setup' },
      { id: 'high', label: 'KRW 2,000,000+ (~$1,500+), Focused Buildout', cardLabel: 'KRW 2M+ buildout', sub: 'Custom team tracks, brand films, full automation' },
      { id: 'undecided', label: 'Not Decided Yet', cardLabel: 'Not decided yet', sub: 'Compare options across budget tiers' },
    ],
  },
];

export const PATHS = {
  academy: {
    badge: 'Top Pick: Learn (SYNK Academy)',
    title: 'Start with practical AI training you can apply at work right away',
    desc: 'We skip the light intro and go straight into building real document, research, and automation workflows. Each course is designed around the time saved, including real adoption and revision time measured 7 days after class.',
    cta: { label: 'View AI Training Curriculum', href: '/en/ai/' },
    sub: null,
    short: 'Learn (SYNK Academy)',
    target: 'academy', purpose: 'training-match', nextStep: 'academy-curriculum',
    nextLabel: 'Review the Academy curriculum',
  },
  shift: {
    badge: 'Top Pick: Build Yourself (SYNK SHIFT)',
    title: 'Cut your daily repetitive work yourself with SOLIO and SYNK Motif',
    desc: 'Inside the SOLIO PC app, connect SOLIO Chief with SYNK Motif, which includes voice conversation by default, and create store mascot short-form videos in one place.',
    cta: { label: 'Explore SYNK SHIFT', href: '/en/shift/' },
    sub: { label: 'Practical AI Book', href: '/ai/book/en/' },
    short: 'Build Yourself (SYNK SHIFT)',
    target: 'shift', purpose: 'solio-setup', nextStep: 'solio-setup',
    nextLabel: 'Install the SOLIO preview and make your first connection',
  },
  marketing: {
    badge: 'Top Pick: Delegate (SYNK Marketing)',
    title: 'Receive finished ads and a conversion structure from our proven PULSE production team',
    desc: 'From product photos starting at KRW 99,000 to 15s and 30s ads and brand films, every project runs at a fixed list price matched to your goal and budget, and you can check progress around the clock.',
    cta: { label: 'Check Ad Quote & Materials', href: '/en/studio/fit/' },
    sub: { label: 'Explore Ad Studio (EN)', href: '/en/studio/' },
    short: 'Delegate (SYNK Marketing)',
    target: 'studio-fit', purpose: 'quote-prefill', nextStep: 'studio-fit-quote',
    nextLabel: 'Continue to the ad quote check',
  },
};

export const LADDER = [
  { id: 'academy', label: 'Step 1: Learn (Academy)', text: 'Set your internal standards with intensive hands-on AI training and on-site workshops.' },
  { id: 'shift', label: 'Step 2: Build Yourself (SHIFT)', text: 'Run daily work yourself with SOLIO, SYNK Motif voice conversation, and store mascot short-form videos.' },
  { id: 'marketing', label: 'Step 3: Delegate (Marketing)', text: 'Hand your key campaigns and branding to top-tier production with PULSE models.' },
];

/** 전송 항목: 서버에 보내는 칸 이름(영문)과 미리보기 이름 */
export const HANDOFF_FIELDS = [
  { key: 'role', label: 'Business type' },
  { key: 'bottleneck', label: 'Main bottleneck' },
  { key: 'mode', label: 'Working style' },
  { key: 'budget', label: 'Budget range' },
  { key: 'path', label: 'Recommended path' },
  { key: 'nextStep', label: 'Next step' },
];

/** 추천 까닭 한 줄. 열쇠는 core.mjs의 결정 규칙이 고른다(한국어 화면과 같은 열쇠) */
export const REASONS = {
  chosenLearn: 'You chose to build internal skill, so practical training comes first.',
  chosenDiy: 'You chose to run things yourself with AI tools, so SOLIO and SYNK Motif come first.',
  chosenDelegate: 'You chose to receive finished work, so Marketing production comes first.',
  skill: 'When team capability is the bottleneck, setting internal standards before tools or outsourcing cuts revision time the most.',
  workflow: 'For work that repeats every day, running it yourself with tools saves the most time for the cost.',
  orgWorkflow: 'For company and institutional teams, aligning everyone through training first is the fastest way to run repetitive work on the same standard.',
  adLow: 'With a small promotion budget, making your own store mascot short-form videos and posting steadily costs the least.',
  adPaid: 'If you have an ad production budget, receiving finished ads at a fixed list price is the most reliable for both time and results.',
  adUndecided: 'If your goal is ads that connect straight to sales and inquiries, starting with the lightest 15s ad at a fixed list price and watching the response is the most reliable for both time and results.',
  growthHigh: 'To fix traffic and conversion at once, having ads and the conversion structure designed and delivered together is the fastest route.',
  growthOrg: 'For company and institutional teams, traffic improvements last only when your own staff can manage search terms and follow-ups.',
  growthLow: 'Without a large budget, start by organizing search terms and follow-ups and running them yourself with tools.',
  growthUndecided: 'If you have not set a budget yet, we first look at a setup that starts light and expands step by step.',
};

/** 2순위 까닭(경로별) */
export const SECOND_REASONS = {
  academy: 'To use tools and outside partners for the long run, your team needs its own judgment standards, so practical training comes next.',
  shift: 'Running what you learned and what you received every day continues with SOLIO and SYNK Motif.',
  marketing: 'Delegating one key campaign or brand piece to professional production makes the rest of your operations lighter.',
};

/* ── 실물 준비서 틀 ── */

export const DELIVERABLE_TITLES = {
  academy: 'Your Team 7-Day Practical AI Action Plan + First Automation Prompt Set',
  shift: 'SOLIO and SYNK Motif 10-Minute Setup Checklist + Store Mascot and Voice Workflow Brief',
  marketing: 'Ad and Marketing Production Prep Memo + Estimated Price and Conversion Funnel Checklist',
};

/** 준비서와 상담 메일의 칸 이름, 섹션 제목, 문장 틀(core.mjs가 채운다) */
export const DOC = {
  facts: { role: 'Business type', bottleneck: 'Main bottleneck', mode: 'Working style', budget: 'Budget range', path: 'Recommended path' },
  pathLine: (first, second) => `${first}, then ${second}`,
  nextStep: 'Next step',
  headings: {
    days: 'Day 1 to Day 7 Action Checklist', metrics: 'Metrics to Track', prompt: 'First Automation Prompt, Ready to Paste',
    setup: 'SOLIO Install and Connection Check', voice: 'SYNK Motif Voice Routine', mascot: 'Store Mascot Short-Form Brief',
    product: 'Recommended Package and Estimated List Price', materials: '3 Essential Materials', funnel: 'Conversion Funnel Checklist',
    twoWeeks: 'First 14 Days Conversion Checklist',
  },
  dayLine: (n, text) => `Day ${n}: ${text}`,
  targetsHeading: (role) => `First 3 Automation Targets for Your ${role.replace(/\b\w/g, (c) => c.toUpperCase())}`,
  prompt: (role, t) => [
    `You are the hands-on operator of a ${role}. Using the materials below, create ${t.task}.`,
    'Materials: (paste the source text here)',
    `Output shape: ${t.shape}`,
    'Review criteria: Do not write anything untrue or exaggerated. Mark anything not in the materials as "[Needs check]".',
    'Last line: briefly list 3 places a person should revise.',
  ],
  main: 'Recommended',
  alt: 'Alternative',
  mail: {
    subject: '60s Diagnosis consultation', code: 'Handoff code', summary: 'Brief summary',
    cutTail: '(Shortened here: please copy the full brief from the screen and paste it in)',
  },
};

/** 결과 카드(PNG)의 파일 이름, 라벨, 주소와 준비서 제목 줄 수 */
export const CARD = { fileName: 'synk-diagnosis-en-result.png', label: '60-Second SYNK Diagnosis', url: 'synk.im/en/diagnosis/', secondSep: ': ', docLines: 2 };

export const ROLE_WORDS = { store: 'store', brand: 'brand', solo: 'solo business', org: 'team' };

export const ACADEMY_DAYS = {
  ad: [
    'Record the time and number of revisions spent on promotional materials over the past month.',
    'Summarize your product or store introduction on one page and build a base prompt.',
    'Turn 3 short-form scripts into prompts and time how long human edits take.',
    'Generate product photo descriptions and product page copy drafts with the same prompt.',
    'Attach a checklist that filters exaggerated, comparative, or efficacy claims to the prompt.',
    'Lock the full flow from draft to publishing into a single one-page document.',
    'Compare against Day 1 and write down time saved and remaining bottlenecks.',
  ],
  workflow: [
    'List 5 tasks you repeat every day and how long each takes.',
    'Pick the slowest one and define the input materials and the shape of the output.',
    'Make 3 outputs with your first prompt and time the edits.',
    'Draft answers to your 10 most frequent inquiries.',
    'Turn one research or document task into a prompt sequence a coworker can follow.',
    'Collect failed results and revised prompts on one page.',
    'Summarize time saved, edit time, and 2 next automation candidates.',
  ],
  skill: [
    'Map each team member\'s repetitive tasks and AI usage level in one table.',
    'Set a shared prompt format (role, materials, output shape, review criteria).',
    'Have each team member handle 1 real task with a prompt.',
    'Swap outputs for review and record edit time.',
    'Collect the best prompts in a shared team document.',
    'Build one flow from research to report draft.',
    'Summarize the adoption rate (share of people who actually used it) and time saved.',
  ],
  growth: [
    'List last month\'s traffic sources and number of inquiries in one table.',
    'Generate 20 terms customers would search with a prompt, then pick by hand.',
    'Rewrite your introduction and FAQ around the chosen search terms.',
    'Write a 3-step follow-up message to send after an inquiry.',
    'Cut your inquiry form down to 5 fields or fewer.',
    'Send the follow-up to 3 real inquiries and record the replies.',
    'Compare traffic, inquiries, and replies against Day 1.',
  ],
};

export const ACADEMY_METRICS = [
  'Time per task: compare Day 1 and Day 7',
  'Time spent editing AI drafts: record for every output',
  'Time saved = (previous task time) - (new task time + edit time)',
  'Number of real tasks done and number of people who used it over 7 days',
];

export const ACADEMY_PROMPT_TASKS = {
  ad: { task: '3 versions of a 15s vertical ad script', shape: 'a table with scene number, visual, caption, and length (seconds)' },
  workflow: { task: 'a one-page process document for a repetitive task', shape: 'a table with step, input materials, output, and time required' },
  skill: { task: 'one shared team work prompt', shape: 'four fields: role, materials, output shape, and review criteria' },
  growth: { task: '20 customer search terms and one introduction', shape: 'a list of search terms and an introduction of about 300 characters' },
};

export const SHIFT_TARGETS = {
  store: ['Draft replies to bookings and inquiries', 'Today\'s menu or notice post', '15s store mascot short-form video'],
  brand: ['Product page copy drafts', 'Customer review summaries and replies', 'Product introduction short-form script and scenes'],
  solo: ['Proposal and quote drafts', 'Consultation note summaries', 'Service introduction short-form video'],
  org: ['Meeting notes and to-do summaries', 'Research summary reports', 'Internal notices and training announcements'],
};

export const SHIFT_VOICE = [
  'Start of day: tell SYNK Motif your tasks out loud and get them back as a list.',
  'Between replies: summarize an inquiry by voice and get a reply draft.',
  'Before closing: recap today by voice and roll it into tomorrow\'s tasks.',
];

export const SHIFT_SETUP = [
  'Download and install the SOLIO preview on your PC.',
  'Enter your business type and introduction once in SOLIO Chief.',
  'Turn on SYNK Motif voice conversation permissions on your phone and PC.',
  'Make and save one output for your first automation target.',
  'Upload one photo or drawing of your store mascot to make a short-form draft.',
];

export const SHIFT_MASCOT_BRIEF = [
  'Mascot name and a one-line personality',
  'One thing it often says and one thing it never says',
  'Three scenes to show in short-form (signature product, work in progress, customer reaction)',
];

/** 광고 상품 정가(2026-12-07 판매가 시작가 다섯 가지, /studio/fit/과 같은 값) */
export const PRODUCTS = {
  photo: { name: '5 product ad photos', price: 'from KRW 99,000' },
  s15: { name: '15s vertical ad', price: 'from KRW 290,000' },
  d30: { name: '30s ad with edited cuts', price: 'from KRW 590,000' },
  p60: { name: '60s brand film or 3-part series', price: 'from KRW 1,290,000' },
  corp: { name: 'Corporate campaign 30s to 60s with edited cuts', price: 'from KRW 2,500,000' },
};

export const BUDGET_NOTES = {
  zero: 'Under KRW 150,000 (~$100) a month, we suggest running daily promotion with self-serve tools and delegating only one key piece.',
  mid: 'To start this month, begin with one 15s ad, check the response, then expand to 30s.',
  high: 'With a focused buildout budget, make one hero video with short edited cuts and split them across channels.',
  undecided: 'Price guide: photos from KRW 99,000, 15s from KRW 290,000, 30s from KRW 590,000, brand films from KRW 1,290,000, corporate campaigns from KRW 2,500,000.',
};

export const MARKETING_MATERIALS = {
  store: ['5 or more photos of your storefront and interior', '3 signature menu items or services with prices', 'Logo file, location, and opening hours'],
  brand: ['The actual product or high-resolution product photos', '3 key product strengths with ingredient and spec details', 'Logo file and sales page URL'],
  solo: ['5 profile photos or work samples', 'A 3-line service introduction and price range', 'Logo or preferred name styling'],
  org: ['One company or institution introduction document', 'Overview of the project or event to promote', 'Logo file and usage guidelines'],
};

export const MARKETING_FUNNEL = [
  'Reach: channels to post on and budget per channel',
  'Interest: the first 3 seconds and the first line',
  'Action: where the inquiry or buy button sits and how many taps it takes',
  'Return: follow-up messages and repurchase offers',
];

export const MARKETING_14_DAYS = [
  'Days 1 to 3: record baseline views and inquiries per channel.',
  'Days 4 to 7: pick the piece with the biggest drop in the first 3 seconds and change only the opening scene.',
  'Days 8 to 10: click through the path from the ad to an inquiry or purchase yourself.',
  'Days 11 to 14: divide spend by inquiries to calculate cost per inquiry.',
];

/** /studio/fit/ 고른 값으로 옮길 때 쓰는 대응(한국어 화면 data.mjs와 같은 표, 시험이 대조) */
export const FIT_CAT = { store: 'space', brand: 'product', solo: 'brand', org: 'brand' };
export const FIT_PLACE = { ad: 'short', growth: 'multi', workflow: 'short', skill: 'short' };
export const FIT_BUDGET = { zero: 'b29', mid: 'b29', high: 'b149', undecided: 'unknown' };
export const FIT_BUDGET_BY_ROLE = { zero: { brand: 'b99' }, high: { org: 'b250' } };
