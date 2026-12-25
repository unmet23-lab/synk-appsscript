/* 영문 60초 광고 견적 진단(/en/studio/fit/): 고를 것, 정가, 결과 문장.
   칸 id와 추천 결정 규칙은 한국어 /studio/fit/과 같고(시험이 전 조합을 대조한다), 결과 문장은 2026-12-10 영문 확정 문구 그대로다.
   확정 문구에 없는 연결 문구(물음 제목, 단추, 안내)는 아래 MEMO_LABELS, COPY, HANDOFF_NOTES에만 둔다.
   화면 글에는 가운뎃점, 줄표, 외부 AI 도구 이름을 쓰지 않는다. */

/** 한국어 화면(synk.studioFit.v1)과 따로 저장한다 */
export const STORE_KEY = 'synk.studioFitEn.v1';
export const REQUEST_URL = 'https://workspace.synk.im/pulse-app/?start=request&lang=en';
/** 의뢰서가 다시 열리는 때(한국 시각 2027년 1월 4일 0시). 그때가 지나면 아래 안내는 저절로 보이지 않는다. */
export const REQUEST_OPENS_AT = Date.parse('2027-01-04T00:00:00+09:00');
export const REQUEST_OPENS_NOTE = 'The request form opens on Monday, January 4, 2027. Copy your ad brief and save it so you can paste it into the form.';
export const AUDIT_OPENS_NOTE = 'The request form opens on Monday, January 4, 2027. Copy your review and save it so you can paste it into the form.';

export const CATEGORIES = [
  { id: 'product', label: 'Product Ad' },
  { id: 'space', label: 'Store or Venue' },
  { id: 'app', label: 'App or Web Service' },
  { id: 'brand', label: 'Company or Brand Film' },
];

export const INDUSTRIES = [
  { id: 'food', label: 'Food and Supplements' },
  { id: 'beauty', label: 'Beauty and Cosmetics' },
  { id: 'living', label: 'Home and Appliances' },
  { id: 'etc', label: 'Other' },
];
export const DEFAULT_INDUSTRY = 'etc';

export const PLACES = [
  { id: 'short', label: 'Short-Form 9:16', sub: 'Instagram, TikTok, YouTube Shorts' },
  { id: 'wide', label: 'Widescreen 16:9', sub: 'YouTube, homepage' },
  { id: 'photo', label: 'Detail Page and Banner Photos', sub: 'Store pages and ad banners' },
  { id: 'multi', label: 'Multiple Aspect Ratios', sub: 'Both vertical and widescreen' },
];

export const BUDGETS = [
  { id: 'b99', label: 'KRW 99,000+', sub: 'Photos' },
  { id: 'b29', label: 'KRW 290,000+', sub: '15s' },
  { id: 'b59', label: 'KRW 590,000+', sub: '30s + edits' },
  { id: 'b149', label: 'KRW 1,290,000+', sub: '60s, series' },
  { id: 'b250', label: 'KRW 2,500,000+', sub: 'Corporate campaign' },
  { id: 'unknown', label: 'Not decided yet', sub: '' },
];

/** 예전 판의 예산 칸 이름을 같은 자리의 지금 칸으로 옮긴다(한국어 화면과 같은 표) */
export const LEGACY_BUDGETS = { b39: 'b29', b89: 'b59', b199: 'b149' };

export const FEELS = [
  { id: 'story', label: 'Warm story that stays' },
  { id: 'hook', label: 'Instant visual impact' },
  { id: 'fun', label: 'Witty twist worth sharing' },
  { id: 'ask', label: 'Recommend the best angle' },
];

export const PRODUCTS = {
  photo: { name: '5 Product Ad Photos', price: 'KRW 99,000+', note: 'Product ads only' },
  s15: { name: '15s Vertical Ad', price: 'KRW 290,000+', note: '' },
  d30: { name: '30s Ad with Edits', price: 'KRW 590,000+', note: '' },
  p60: { name: '60s Brand Film or Three 30s Films', price: 'KRW 1,290,000+', note: '' },
  corp: { name: 'Corporate Campaign (30s to 60s + Edits)', price: 'KRW 2,500,000+', note: '' },
};

/** 의뢰서 메모에 쓰는 연출 방향 */
export const DIRECTIONS = {
  story: 'Story-led emotional flow (Brief tone: Warm story)',
  hook: 'First-3-second visual impact flow (Brief tone: Instant impact)',
  fun: 'Short comedic twist built for shares (Brief tone: Witty and shareable)',
  ask: 'Producer proposes the directing angle tailored to your category',
};

/** 정지 사진 구성이 주 추천일 때는 영상 지시(첫 3초) 대신 사진 말로 바꾼다 */
export const PHOTO_DIRECTIONS = {
  hook: {
    direction: 'Instant-impact framing and hero product placement (Brief tone: Instant impact)',
    displayDirection: 'Clear hero framing and product placement that catches attention on first glance',
  },
};

/** 화면 결과 카드에만 보이는 연출 방향(갈래 x 느낌) */
export const DISPLAY_DIRECTIONS = {
  product: {
    story: 'Open with a relatable customer moment and follow calmly to the product solution.',
    hook: 'Show the product in action on the very first frame and leave the product name clear at the close.',
    fun: 'Flip an everyday habit with a quick twist so viewers smile and remember the core benefit.',
    ask: 'Our producer proposes the opening hook and shot flow matched to your product category.',
  },
  space: {
    story: 'Follow the anticipation before arrival through the real atmosphere inside your space.',
    hook: 'Lead with the signature view of your venue and close cleanly with your store name.',
    fun: 'Put a playful twist on choosing where to visit so viewers want to drop by in person.',
    ask: 'Our producer proposes the opening hook and shot flow matched to your venue atmosphere.',
  },
  app: {
    story: 'Open with the everyday friction users feel and show calmly how your service resolves it.',
    hook: 'Put the core screen and before-and-after change up front and close cleanly with your service name.',
    fun: 'Turn a familiar workflow headache into a quick twist that makes viewers want to try it.',
    ask: 'Our producer proposes the opening hook and shot flow matched to your key service feature.',
  },
  brand: {
    story: 'Present the problem your company solves and how your team works with grounded sincerity.',
    hook: 'Lead with the defining visual moment of your brand and close clearly on your brand name.',
    fun: 'Challenge an industry cliché with a sharp twist so viewers remember your name.',
    ask: 'Our producer proposes the opening hook and shot flow matched to your company message.',
  },
};

export const MATERIALS = {
  product: ['Real product photos (front, side, and back in bright light)', 'Original logo file (high-resolution transparent image)', 'One key product summary line and store or product URL'],
  space: ['Interior and exterior photos or short smartphone clips of your venue', 'Original logo file (high-resolution transparent image)', 'Essential details to show, such as address and opening hours'],
  app: ['Actual screenshots or screen recordings of your service', 'Original logo and app icon files', 'One core feature line and website or download URL'],
  brand: ['Original logo file and brand color guide', 'Company overview deck or official website URL', 'One core message this film must leave with viewers'],
};

export const WARNINGS = {
  base: [
    'Your actual product shape, logo, and on-screen text are placed directly from your original files rather than redrawn.',
    'After your brief is received, we match and propose a suitable PULSE model for your product.',
    'Production errors such as distorted product shape, logo, or text are fixed at no charge without counting against your revision rounds.',
    'You can track production stages 24/7 in your dedicated PULSE room, and our producer replies within 2 hours on weekdays from 10:00 to 19:00 KST.',
  ],
  food: 'For food and supplement ads in Korea, virtual experts cannot endorse or recommend products (Food Labeling and Advertising Act revision effective Nov 27, 2026).',
};

export const NOTICES = {
  photoOnly: '5 Product Ad Photos is available for product ads only, so we recommend the lightest video package to start.',
  mixed: 'Based on your photo channel and budget range, we recommend combining video with product ad photos.',
};

export const REASONS = {
  photo: 'Start light with 5 product ad photos ready for store detail pages and ad banners.',
  s15: 'Deliver your core product strength fast on social feeds with a single 15-second vertical ad.',
  d30: 'Build persuasion from customer need to real usage scenes in a 30-second story with social cutdowns.',
  p60: 'Leave a lasting impression with a focused 60-second brand film or a series of three 30-second films.',
  corp: 'Communicate brand authority and your core message deeply through a hero film and cutdowns.',
  photoOnly: '5 Product Ad Photos is for product ads only, so we recommend starting light with a 15-second vertical ad.',
};

/** 제품 광고가 아닌 갈래의 이유 */
export const CAT_REASONS = {
  space: {
    s15: 'Show your venue atmosphere and reason to visit quickly on social feeds in a single 15-second vertical ad.',
    d30: 'Guide viewers from why they visit to the real experience inside your space to drive bookings and foot traffic.',
    p60: 'Anchor your venue identity with a focused 60-second story film or a series of three 30-second films.',
    corp: 'Present your venue trust and flagship message through a hero film and multi-format edits.',
  },
  app: {
    s15: 'Show your core service benefit clearly on social feeds in a single 15-second vertical ad.',
    d30: 'Connect everyday user friction to actual product screens in a persuasive 30-second story.',
    p60: 'Make your real usage moments memorable with a focused 60-second film or a series of three 30-second films.',
    corp: 'Communicate service trust and key value through a flagship film and multi-format edits.',
  },
  brand: {
    s15: 'Deliver a sharp first impression of your brand on social feeds in a single 15-second vertical ad.',
    d30: 'Build trust by pairing the problem you solve with how your company works in a 30-second story.',
    p60: 'Leave a lasting brand impression through a focused 60-second story film or a series of three 30-second films.',
    corp: 'Present company authority and core vision with depth across a hero film and derivative edits.',
  },
};

/** 숏폼이 아닌 곳을 골랐는데 예산 때문에 15초 세로 광고가 주 추천일 때: 갈래별 대상과 [올릴 곳][대안] 안내 */
export const BUDGET_SHORT_TARGETS = {
  product: 'your core product strength',
  space: 'your venue appeal',
  app: 'your core service feature',
  brand: 'your brand first impression',
};
export const BUDGET_SHORT_TAILS = {
  wide: {
    d30: 'If you need widescreen 16:9, review the alternative 30s Ad with Edits.',
    photo: 'If you need widescreen 16:9 video, you can discuss the 30s Ad with Edits option in your brief.',
  },
  photo: {
    photo: 'If you need product photos, review the alternative 5 Product Ad Photos package.',
    d30: 'Photo packages are for product ads only. For longer video, review the alternative 30s Ad with Edits.',
  },
  multi: {
    d30: 'If you need multiple aspect ratios, the alternative 30s Ad with Edits covers both vertical and widescreen.',
    photo: 'If you need multiple aspect ratios, you can request the 30s Ad with Edits package or above in your brief.',
  },
};

export const PRICE_NOTE = 'Estimated starting list price. No payment is taken here. Final quote and schedule are confirmed after reviewing your brief.';

/* ── 확정 문구에 없는 연결 문구: 여기서만 고친다 ── */

/** 준비 메모(의뢰서에 붙여 넣는 글)의 줄 이름 */
export const MEMO_LABELS = {
  title: 'Ad Brief',
  focus: 'Ad focus',
  channel: 'Primary channel',
  budget: 'Budget range',
  main: 'Recommended package',
  price: 'Starting list price',
  alt: 'Alternative',
  direction: 'Suggested direction',
  materials: 'Prep checklist',
  request: 'Request form',
};

export const COPY = {
  noSignIn: 'No sign-in required',
  koLink: '한국어',
  koHref: '/studio/fit/',
  h1: '60-Second Ad Quote Check',
  lead: 'Select four answers without signing in to get a matched ad package, starting list price, prep checklist, and a one-page ad brief in 60 seconds.',
  q: {
    cat: { title: 'What do you want to advertise?', short: 'Ad focus' },
    place: { title: 'Where will your ad run first?', short: 'Primary channel' },
    budget: { title: 'What is your budget range?', short: 'Budget range' },
    feel: { title: 'What impression should it leave?', short: 'Impression' },
    ind: { title: 'Product type', short: 'Product type' },
  },
  selected: 'selected',
  nextStep: 'Next:',
  lastCue: 'Your result opens as soon as you choose.',
  seeResult: 'See My Result',
  productOnly: 'product ads only',
  resultTitle: 'Your matched result:',
  selectedAnswers: 'Selected answers',
  change: 'Change Answers',
  restart: 'Start Over',
  mainTag: 'Recommended package',
  direction: 'Suggested direction',
  alt: 'Alternative',
  materials: 'Prep checklist',
  copyBrief: 'Copy Ad Brief',
  copyAndOpen: 'Copy Ad Brief and Open Request Form',
  previewBrief: 'Preview full ad brief',
  briefLabel: 'Ad brief',
  warnings: 'Before you send your brief',
  copied: 'Copied. Paste it into the request form.',
  copyBlocked: 'This browser blocks one-tap copy. The full brief is selected below, so press and hold or use Ctrl+C or Command+C to copy it.',
  saveCard: 'Save Result Card',
  cardSaved: 'Saved ad quote result card (PNG).',
  cardShared: 'Shared ad quote result card.',
  cardFailed: 'Could not save the card image in this browser. Please copy the brief above.',
  bespokeTag: 'BESPOKE ROSTER',
  bespokeTitle: 'An exclusive model or mascot built only for your brand',
  bespokeText: 'You can cast from the house roster or commission a dedicated face or 3D mascot that never appears for another brand, delivered with trained files, character sheets, usage guidebooks, and 10 commercial perks.',
  bespokeCasting: 'Open PULSE Casting Book',
  bespokeProposal: '1-Page Proposal (PDF)',
  stored: 'Your answers stay in this browser tab only. The ad review runs in your browser, and your product details leave this page only when you open the request form or email us.',
  notStored: 'Browser storage is limited, so your answers reset when you reopen this page. The result and copy buttons still work.',
  diagBack: 'Back to the 60-Second SYNK Diagnosis',
  audit: {
    tag: 'Free ad review',
    title: 'Get a free 1-page ad review',
    lead: 'Paste your product description to get three strengths to lead with, ad claims to double-check, and three hooks for the first 3 seconds.',
    name: 'Product or store name',
    namePlaceholder: 'Example: Morning Oat Cookies',
    text: 'Product description',
    textHint: 'Paste 3 to 5 lines from your product page, one point per line.',
    textPlaceholder: 'Example: Baked fresh every morning with Korean whole wheat. 120g per bag, lightly sweetened.',
    required: 'Required',
    privacy: 'This review runs in your browser. We do not ask for your email or contact details.',
    submit: 'Create My 1-Page Review',
    needName: 'Please enter your product or store name.',
    needText: 'Please paste your product description.',
    heading: 'Ad Review',
    strengths: '3 strengths to lead with',
    risks: 'Ad claims to double-check',
    hooks: '3 hooks for the first 3 seconds',
    found: 'Found in your text:',
    none: 'No risky ad claims were found.',
    noneNext: 'Before you publish, check every line that states a number or an effect once more.',
    disclaimer: 'This review is a planning reference and not legal advice.',
    copy: 'Copy Review',
    request: 'Open Request Form with This Review',
    mail: 'Email Us with This Review',
    copied: 'Review copied. Paste it into your notes or a message.',
    copiedWithBrief: 'Review and ad brief copied together. Paste them into the request form.',
    copyBlocked: 'This browser blocks one-tap copy. The full text is selected below, so press and hold or use Ctrl+C or Command+C to copy it.',
    rawLabel: 'Text to copy',
    mailSubject: 'Ad review request',
    shortened: '(Shortened here: please copy the full review from the screen and paste it in)',
  },
};

/** 진단에서 넘어온 코드를 채우지 못했을 때 한 줄 안내(빈 화면으로 시작) */
export const HANDOFF_NOTES = {
  consumed: 'This handoff code was already used, so your diagnosis answers were not filled in. Please get a new code from the diagnosis.',
  gone: 'This handoff code has expired or was withdrawn, so your diagnosis answers were not filled in.',
  rejected: 'We could not verify this handoff code, so your diagnosis answers were not filled in.',
  invalid: 'We could not verify this handoff code, so your diagnosis answers were not filled in.',
  'local-missing': 'No diagnosis record is left in this tab, so please select your four answers here.',
  'network-error': 'We could not reach the server to check your handoff code. Refresh this page once you are back online to try again.',
  'rate-limited': 'Too many requests right now. Wait a moment and refresh this page to try again.',
  revoked: 'You withdrew consent in the diagnosis, so the answers carried over were deleted. Please select your four answers here.',
};
