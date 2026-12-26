'use strict';
/*
 * 솔리오 디자인실 6번째 방 「브랜드 팩」(2026-12-08). 설치판 회원 누구나 쓴다.
 * - 사업계획서 정본과 확정 브랜드 키트를 이어받아 열 가지 실무 자산을 짓는다:
 *   촬영 프리셋 30종과 가이드북, 첫 3초 훅 3종, 전속 IP 보증서 HTML, 시그니처 사운드 3트랙, QR 앰배서더 위젯 HTML과 QR SVG,
 *   실물 굿즈 키트(1도 스탬프 SVG, 칼선 SVG, 인쇄 사양서 HTML), CS 스티커 12종, 광고 표시 키트, 영어와 일본어와 중국어 현지화 팩, 운영 룰북과 무료 튜닝 보장권.
 * - AI 없이 정본과 키트만으로 늘 같은 결과를 바로 짓는다(0토큰). useAi를 켜고 AI가 연결되어 있으면 훅, 사운드, 앰배서더, 현지화 문구만 한 번 더 다듬는다.
 *   AI가 없거나 실패하면 저장된 상태를 건드리지 않고 정직한 오류 코드를 돌려준다.
 * - 저장: SolioDesign/<subjectHash>/pack/state.json(락 .pack.lock, 0o600, 링크 거부, rootBoundary). 저장에는 입력 칸과 AI 다듬은 문구만 두고,
 *   산출물(프리셋, HTML, SVG)은 읽을 때마다 새로 짓는다. 모든 HTML은 sanitizeHomepageHtml를 지난 것만 내보낸다.
 * - 렌더러에는 경로를 보내지 않는다. 파일 저장은 office-feature-files.cjs의 saveText만 쓴다.
 */
const path = require('node:path');
const C = require('./solio-design-common.cjs');
const H = require('./office-homepage-html.cjs');
const {renderQrSvg} = require('./solio-qr-svg.cjs');

const PACK_MODULES = Object.freeze(['presets', 'hooks', 'certificate', 'sound', 'ambassador', 'goods', 'stickers', 'compliance', 'localization', 'rulebook']);
const EXPORT_FORMATS = Object.freeze(['presets-json', 'presets-md', 'hooks-md', 'certificate-html', 'sound-md', 'ambassador-html', 'ambassador-qr-svg',
  'goods-html', 'goods-diecut-svg', 'goods-stamp-svg', 'stickers-html', 'stickers-json', 'compliance-html', 'compliance-md', 'localization-md', 'localization-json', 'rulebook-html', 'rulebook-md']);
const AI_MODULES = Object.freeze(['hooks', 'sound', 'ambassador', 'localization']);
const ASPECTS = Object.freeze(['9:16', '1:1', '16:9']);
const STICKER_SHAPES = Object.freeze(['round', 'rounded', 'arch', 'diecut']);
const SPEECH_STYLES = Object.freeze(['friendly', 'polite']);
const DISCLOSURE_STYLES = Object.freeze(['minimal', 'standard', 'detailed']);
const LANGS = Object.freeze(['en', 'ja', 'zh']);
/* 정해진 낱말 하나만 받는 칸(젤리 탭) */
const CHOICES = Object.freeze({stickerShape: STICKER_SHAPES, speechStyle: SPEECH_STYLES, disclosureStyle: DISCLOSURE_STYLES, activeLang: LANGS});
const BOOL_FIELDS = Object.freeze(['similarityChecked', 'exclusiveLocked', 'hasHealthClaim', 'tuningIncluded']);
/* 바꿔도 AI가 다듬은 문구와 어긋나지 않는 칸(보기 언어만 고른다) */
const POLISH_NEUTRAL = Object.freeze({localization: Object.freeze(['activeLang'])});
const DEFAULT_GOODS_TYPES = '컵홀더, 택배 박스, 원형 스티커, 아크릴 키링';
const DEFAULT_STICKER_CHANNELS = '카카오톡 채널, 네이버 톡톡, 채널톡, 인스타그램 스토리';
const DEFAULT_AD_CHANNELS = '메타 인스타그램, 네이버 쇼핑, 유튜브 쇼츠, 쿠팡';
const DEFAULT_AI_SCOPE = '브랜드 전속 모델 이미지와 광고 영상 생성';
const DEFAULT_ALLOWED = '정면과 45도 자연광 시선, 은은한 미소와 제품 라벨이 선명히 보이는 손동작';
const DEFAULT_FORBIDDEN = '과한 네온 조명, 과장된 표정, 제품 라벨 왜곡, 실존 인물과 닮은 변형';
const COLORS = Object.freeze(['primary', 'secondary', 'accent', 'surface', 'ink']);
const DEFAULT_PALETTE = Object.freeze({primary: '#1F2A37', secondary: '#5B6472', accent: '#B5643C', surface: '#F3F1EC', ink: '#111113'});
const DEFAULT_ASSET_SCOPE = '전용 LoRA 학습 파일, 3면 캐릭터 시트, 표정 그리드, 실무 가이드북';
const DEFAULT_MEDIA_SCOPE = '자사몰 상세페이지, SNS 광고, 옥외 배너, 패키지 인쇄';
const DEFAULT_URL = 'https://synk.im/';
const FIELD_MAX = Object.freeze({
  subjectName: 80, loraTrigger: 40, studioUrl: 512,
  productFocus: 160, campaignGoal: 160,
  brandName: 80, modelName: 80, exclusiveId: 40, assetScope: 240, mediaScope: 240,
  soundMood: 100, keySignature: 40, instruments: 160,
  personaName: 80, roleLine: 120, greeting: 240, targetUrl: 512, voiceTone: 120,
  itemName: 80, productTypes: 160, characterName: 80, channels: 160, adChannels: 160, aiUsageScope: 160,
  heroProduct: 160, keyBenefit: 200, pricePoint: 120, allowedAngles: 240, forbiddenLook: 240, captionRule: 240,
});
const FIELDS = Object.freeze({
  presets: ['subjectName', 'loraTrigger', 'loraWeight', 'studioUrl'],
  hooks: ['productFocus', 'campaignGoal', 'aspect'],
  certificate: ['brandName', 'modelName', 'exclusiveId', 'loraHash', 'assetScope', 'mediaScope', 'similarityChecked', 'exclusiveLocked'],
  sound: ['soundMood', 'tempoBpm', 'keySignature', 'instruments'],
  ambassador: ['personaName', 'roleLine', 'greeting', 'targetUrl', 'voiceTone', 'faqs'],
  goods: ['itemName', 'productTypes', 'stickerShape', 'bleedMm', 'stampInk'],
  stickers: ['characterName', 'speechStyle', 'channels'],
  compliance: ['brandName', 'adChannels', 'aiUsageScope', 'disclosureStyle', 'hasHealthClaim'],
  localization: ['brandName', 'heroProduct', 'keyBenefit', 'pricePoint', 'activeLang'],
  rulebook: ['brandName', 'modelName', 'allowedAngles', 'forbiddenLook', 'captionRule', 'tuningIncluded'],
});
const FAQ_MAX = Object.freeze({q: 120, a: 320, min: 1, max: 5});
const HEX = /^#[0-9a-f]{6}$/i;
const SHA = /^[0-9a-f]{64}$/;
const TRIGGER = /^[A-Za-z0-9_-]{2,40}$/;
const EXCLUSIVE_ID = /^[A-Z0-9][A-Z0-9-]{3,39}$/;
const MISSING = Symbol('missing');
const fail = code => Object.assign(new Error(code), {code});

/* ── 글 다듬기 ── */
/* 화면과 문서에 나가는 글: 개인 식별자를 가리고, 가운뎃점과 줄표를 쉼표로 바꾸고, 길이 상한으로 자른다 */
const noMarks = s => String(s).replace(/\s*[·—]\s*/g, ', ').replace(/^,\s*/, '').replace(/,\s*,/g, ',');
const line = (v, max) => C.clean(noMarks(C.scrub(typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '')), max);
const multi = (v, max) => C.cleanMulti(noMarks(C.scrub(typeof v === 'string' ? v : '')), max);
const listOf = v => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).map(x => line(x, 200)).filter(Boolean);
const firstOf = (...vals) => { for (const v of vals) { const s = Array.isArray(v) ? listOf(v)[0] || '' : line(v, 400); if (s) return s; } return ''; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
/* 받침에 맞는 조사(은/는, 이/가, 을/를, 과/와) */
function josa(word, withFinal, without) {
  const ch = String(word || '').trim().slice(-1);
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) {
    const fin = (code - 0xac00) % 28;
    // 으로/로는 ㄹ 받침 뒤에도 로를 쓴다
    if (withFinal === '으로' && fin === 8) return word + without;
    return word + (fin ? withFinal : without);
  }
  return word + (/[013678lmn]$/i.test(ch) ? withFinal : without);
}
const shortText = (s, n) => {
  const raw = String(s || '').trim();
  const a = [...raw];
  if (a.length <= n) return raw;
  const cut = a.slice(0, n).join('');
  const sp = cut.lastIndexOf(' ');
  const out = sp >= Math.floor(n * 0.5) ? cut.slice(0, sp) : cut;
  return out.replace(/[\s,]+$/, '').trim();
};

/* ── 공개 HTTPS 주소 ── */
const PRIVATE_HOST = /^(?:localhost|.*\.local|.*\.localhost|.*\.internal|0\.0\.0\.0|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+|\[.*\])$/i;
function publicHttps(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (!s || s.length > 512 || /[\s<>"'`\\]/.test(s) || !/^https:\/\//i.test(s)) return null;
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || !u.hostname || !u.hostname.includes('.') || PRIVATE_HOST.test(u.hostname)) return null;
  if (u.href.length > 512 || Buffer.byteLength(u.href, 'utf8') > 512 || C.hasSecret(s) || C.hasSecret(u.href)) return null;
  if (C.scrub(s) !== s || C.scrub(u.href) !== u.href) return null;
  return u.href;
}

/* ── 정본과 키트에서 쓸 재료 ── */
function paletteOf(kit) {
  const out = {...DEFAULT_PALETTE};
  const p = kit?.palette;
  if (C.plainObject(p)) { for (const k of COLORS) if (HEX.test(p[k] ?? '')) out[k] = p[k].toUpperCase(); }
  else if (Array.isArray(p)) {
    const hexes = p.map(x => (typeof x === 'string' ? x : x?.hex)).filter(x => HEX.test(x ?? ''));
    hexes.slice(0, 5).forEach((x, i) => { out[COLORS[i]] = x.toUpperCase(); });
  }
  return out;
}
function materialsOf(canonBrief, brandKit) {
  const b = C.plainObject(canonBrief) ? canonBrief : {};
  const k = C.plainObject(brandKit) ? brandKit : {};
  const products = listOf(b.products);
  const brandName = firstOf(k.brandName, b.brandName, b.title) || '우리 브랜드';
  const product = products[0] || firstOf(b.oneLiner, b.overview) || '대표 상품';
  const visual = listOf(b.visualKeywords).slice(0, 6);
  const fonts = C.plainObject(k.typography) ? k.typography : C.plainObject(k.fonts) ? k.fonts : {};
  return {
    hasCanon: !!(b.brandName || b.oneLiner || products.length || b.canonReady),
    hasKit: !!(k.palette),
    brandName: line(brandName, 80),
    industry: line(listOf(b.industry).join(', '), 120),
    product: line(product, 80),
    products,
    oneLiner: line(b.oneLiner, 200),
    target: line(listOf(b.targetCustomers).join(', '), 160) || '핵심 고객',
    pain: line(firstOf(b.customerPain, b.problem), 200),
    solution: line(firstOf(b.solution, b.oneLiner), 300),
    pricing: line(b.pricing, 300),
    diffs: listOf(b.differentiators).slice(0, 3),
    proof: line(b.proof, 240),
    goal: line(b.conversionGoal, 160),
    mood: line(firstOf(b.brandMood, Array.isArray(k.keywords) ? k.keywords.join(', ') : ''), 120) || '깔끔하고 신뢰감 있는',
    visual,
    avoid: line(firstOf(b.avoidStyle, b.avoidColors), 160),
    voice: line(firstOf(k.voice, b.voiceTone, b.tone), 120) || '다정하고 또렷한 존댓말',
    slogan: line(firstOf(k.tagline, k.slogan), 100),
    palette: paletteOf(k),
    fontHeading: line(fonts.heading, 40) || 'Pretendard',
    fontBody: line(fonts.body, 40) || 'Pretendard',
  };
}

/* ── 입력 칸 ── */
const hashHex = s => C.sha256Hex(String(s));
const triggerFrom = name => {
  const ascii = String(name || '').normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').toUpperCase().slice(0, 24);
  return (ascii ? ascii : 'SYNK_BRAND') + '_V1';
};
const autoExclusiveId = (who, mat, year) => `SYNK-IP-${year}-${hashHex(`synk-pack-ip:${who.subjectHash}:${mat.brandName}`).slice(0, 8).toUpperCase()}`;
const autoLoraHash = (who, brandName, modelName, trigger) => hashHex(`synk-pack-lora:${who.subjectHash}:${brandName}:${modelName}:${trigger}`);

function defaultFaqs(mat) {
  const out = [
    {q: `${josa(mat.product, '은', '는')} 어떤 상품인가요?`, a: mat.solution || mat.oneLiner || `${mat.brandName}의 대표 상품으로, ${mat.target}의 일상에 맞춰 준비했습니다.`},
    {q: '가격과 구성은 어떻게 되나요?', a: mat.pricing || '가격과 구성은 자사몰 상품 페이지에서 가장 정확하게 확인하실 수 있습니다.'},
    {q: `${mat.brandName}만의 다른 점은 무엇인가요?`, a: mat.diffs.length ? mat.diffs.join(', ') : (mat.proof || `${mat.target}의 고민을 먼저 듣고 만든 브랜드입니다.`)},
  ];
  return out.map(f => ({q: line(f.q, FAQ_MAX.q), a: multi(f.a, FAQ_MAX.a)}));
}
function defaultInputs(who, mat, year) {
  const subject = `${mat.brandName} 전속 모델`;
  const trigger = triggerFrom(mat.brandName);
  return {
    presets: {subjectName: line(subject, 80), loraTrigger: trigger, loraWeight: '0.80', studioUrl: ''},
    hooks: {productFocus: line(mat.oneLiner ? `${mat.product}, ${mat.oneLiner}` : mat.product, 160), campaignGoal: line(mat.goal || '상품 상세페이지 방문과 구매', 160), aspect: '9:16'},
    certificate: {brandName: mat.brandName, modelName: line(subject, 80), exclusiveId: autoExclusiveId(who, mat, year), loraHash: '', assetScope: DEFAULT_ASSET_SCOPE, mediaScope: DEFAULT_MEDIA_SCOPE,
      similarityChecked: false, exclusiveLocked: false},
    sound: {soundMood: line(`${mat.mood}, 밝고 기억에 남는`, 100), tempoBpm: 108, keySignature: 'C Major', instruments: '마림바, 부드러운 신스 패드, 맑은 벨, 가벼운 핑거 스냅'},
    ambassador: {personaName: line(subject, 80), roleLine: line(`${mat.brandName}의 상품을 가장 잘 아는 안내 담당`, 120),
      greeting: line(`안녕하세요, ${mat.brandName}입니다. ${mat.product}에 대해 궁금한 점을 눌러 보세요.`, 240),
      targetUrl: DEFAULT_URL, voiceTone: line(mat.voice, 120), faqs: defaultFaqs(mat)},
    goods: {itemName: line(`${mat.brandName} 마스코트`, 80), productTypes: DEFAULT_GOODS_TYPES, stickerShape: 'diecut', bleedMm: 3, stampInk: stampInkOf(mat)},
    stickers: {characterName: line(subject, 80), speechStyle: 'friendly', channels: DEFAULT_STICKER_CHANNELS},
    compliance: {brandName: mat.brandName, adChannels: DEFAULT_AD_CHANNELS, aiUsageScope: DEFAULT_AI_SCOPE, disclosureStyle: 'minimal', hasHealthClaim: false},
    localization: {brandName: mat.brandName, heroProduct: line(mat.product, 160),
      keyBenefit: line(shortText(firstOf(mat.solution, mat.diffs.join(', '), mat.oneLiner) || `${mat.target}의 일상에 맞춘 ${mat.product}`, 200), 200),
      pricePoint: line(shortText(mat.pricing, 120), 120) || '첫 구매 체험 세트 구성', activeLang: 'en'},
    rulebook: {brandName: mat.brandName, modelName: line(subject, 80), allowedAngles: DEFAULT_ALLOWED,
      forbiddenLook: mat.avoid ? line(`${mat.avoid}, 과장된 표정, 제품 라벨 왜곡, 실존 인물과 닮은 변형`, 240) : DEFAULT_FORBIDDEN,
      captionRule: line(`${mat.voice} 유지, 과장된 홈쇼핑 느낌의 느낌표 남발 금지, 한 줄 16자 이내`, 240), tuningIncluded: true},
  };
}
/* 1도 스탬프 기본 잉크: 확정 키트의 대표색이 크라프트 위에서도 또렷할 만큼 어두우면 그 색, 아니면 먹색 */
const stampInkOf = mat => (mat.hasKit && luminance(mat.palette.primary) <= 0.2 ? mat.palette.primary : '#111113');

/* 저장된 칸을 다시 검증한다(잘못된 값은 기본값으로 돌린다) */
function weightText(v) {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d(?:\.\d{1,3})?$/.test(v.trim()) ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0.5 && n <= 1 ? n.toFixed(2) : null;
}
const bpmOf = v => (Number.isInteger(typeof v === 'string' && /^\d{2,3}$/.test(v) ? Number(v) : v) && Number(v) >= 60 && Number(v) <= 180 ? Number(v) : null);
function reviveInputs(saved, base) {
  const out = structuredClone(base);
  if (!C.plainObject(saved)) return out;
  for (const mod of PACK_MODULES) {
    const s = saved[mod];
    if (!C.plainObject(s)) continue;
    const r = coerce(mod, s, {strict: false});
    if (r.ok) Object.assign(out[mod], r.value);
  }
  return out;
}
/* 모듈 하나의 칸 묶음을 정리한다. strict이면 하나라도 틀리면 VALUE, 아니면 틀린 칸만 건너뛴다 */
function coerce(mod, patch, {strict = true} = {}) {
  if (!PACK_MODULES.includes(mod) || !C.plainObject(patch)) return {ok: false, code: 'VALUE'};
  const value = {};
  const bad = () => ({ok: false, code: 'VALUE'});
  for (const [k, v] of Object.entries(patch)) {
    if (!FIELDS[mod].includes(k)) { if (strict) return bad(); continue; }
    let val;
    if (BOOL_FIELDS.includes(k)) val = typeof v === 'boolean' ? v : undefined;
    else if (k === 'bleedMm') val = Number.isInteger(v) && v >= 2 && v <= 5 ? v : undefined;
    else if (k === 'stampInk') val = typeof v === 'string' && HEX.test(v.trim()) ? v.trim().toUpperCase() : undefined;
    else if (Object.hasOwn(CHOICES, k)) val = CHOICES[k].includes(v) ? v : undefined;
    else if (k === 'loraWeight') val = weightText(v) ?? undefined;
    else if (k === 'tempoBpm') val = bpmOf(v) ?? undefined;
    else if (k === 'aspect') val = ASPECTS.includes(v) ? v : undefined;
    else if (k === 'faqs') {
      if (Array.isArray(v) && v.length >= FAQ_MAX.min && v.length <= FAQ_MAX.max && v.every(x => C.plainObject(x) && Object.keys(x).every(n => n === 'q' || n === 'a')
        && typeof (x.q ?? '') === 'string' && typeof (x.a ?? '') === 'string' && [...(x.q ?? '')].length <= FAQ_MAX.q * 2 && [...(x.a ?? '')].length <= FAQ_MAX.a * 2)) {
        const mapped = v.map(x => ({q: line(x.q, FAQ_MAX.q), a: multi(x.a, FAQ_MAX.a)}));
        if (strict) {
          val = mapped.every(x => x.q && x.a) ? mapped : undefined;
        } else {
          const list = mapped.filter(x => x.q && x.a);
          val = list.length >= FAQ_MAX.min ? list : undefined;
        }
      }
    } else if (typeof v === 'string' && [...v].length <= (FIELD_MAX[k] || 40) * 2) {
      if (k === 'studioUrl') val = v.trim() === '' ? '' : publicHttps(v) ?? undefined;
      else if (k === 'targetUrl') val = publicHttps(v) ?? undefined;
      else if (k === 'loraTrigger') { const t = v.trim(); val = TRIGGER.test(t) ? t : undefined; }
      else if (k === 'loraHash') { const t = v.trim().toLowerCase(); val = t === '' || SHA.test(t) ? t : undefined; }
      else if (k === 'exclusiveId') { const t = v.trim().toUpperCase(); val = EXCLUSIVE_ID.test(t) ? t : undefined; }
      else if (k === 'greeting') { const t = line(v, FIELD_MAX[k]); val = t || undefined; }
      else { const t = line(v, FIELD_MAX[k]); val = t || (strict ? undefined : undefined); }
    }
    if (val === undefined) { if (strict) return bad(); continue; }
    value[k] = val;
  }
  return {ok: true, value};
}

/* ── 1. 촬영 프리셋 30종 ── */
const CAT_LABEL = Object.freeze({detail: '상세페이지', season: '시즌 화보', sns: 'SNS 썸네일'});
/* [제목, 비율, 조명, 렌즈와 구도, 장면] */
const PRESET_ROWS = Object.freeze({
  detail: [
    ['정면 히어로 패키지', '3:4', '부드러운 소프트박스 정면광과 은은한 림 라이트', '85mm, 정면 눈높이, 제품을 화면 중앙 60% 크기로', '모델이 제품을 가슴 높이에 들고 정면을 보는 대표 컷'],
    ['45도 제품 손 모델 컷', '4:5', '왼쪽 45도 창가 자연광과 반사판 보조', '100mm 매크로, 45도 사선 구도', '손끝으로 제품을 살짝 기울여 라벨과 질감을 함께 보여 주는 컷'],
    ['성분 질감 매크로 컷', '1:1', '측면 스트립 라이트로 결을 세우는 사광', '100mm 매크로, 초근접 화면 가득', '내용물의 결과 방울, 표면 질감을 손등 위에서 크게 담는 컷'],
    ['사용 직후 광채 클로즈업', '4:5', '뷰티 디시 정면광과 하이라이트 반사', '85mm, 얼굴 3분의 2 클로즈업', '사용 직후 피부와 표정의 생기를 담는 컷'],
    ['구성품 전체 플랫레이', '1:1', '천장 확산광, 그림자 최소화', '50mm, 수직 탑뷰, 격자 정렬', '구성품 전체를 브랜드 색 바탕 위에 가지런히 놓은 컷'],
    ['사이즈 비교 생활 소품 컷', '4:5', '따뜻한 실내 자연광', '50mm, 눈높이 약간 위', '손바닥, 컵, 휴대폰처럼 익숙한 소품 곁에 제품을 둔 크기 비교 컷'],
    ['개봉 언박싱 3단계 컷', '3:4', '정면 소프트박스와 상단 보조광', '35mm, 3단 세로 분할 구도', '상자를 열고, 꺼내고, 손에 드는 세 장면을 한 장에 이어 붙인 컷'],
    ['브랜드 컬러 스튜디오 배경 컷', '3:4', '배경 컬러 조명과 키 라이트 분리', '70mm, 전신 또는 반신 중앙 배치', '브랜드 대표색 무지 배경 앞에서 모델과 제품을 함께 세운 컷'],
    ['선물 패키지 리본 컷', '4:5', '따뜻한 보케 조명과 정면 소프트광', '85mm, 얕은 심도', '리본을 묶은 선물 포장을 두 손으로 건네는 컷'],
    ['상세 하단 신뢰 마무리 컷', '16:9', '차분한 균일광', '50mm, 와이드 여백 구도', '모델이 제품을 곁에 두고 미소 짓는, 하단 신뢰 문구용 여백 컷'],
  ],
  season: [
    ['봄 햇살 창가 에디토리얼', '4:5', '아침 창가 역광과 얇은 커튼 확산', '85mm, 창틀 프레이밍', '연한 봄빛 창가에서 제품을 들고 바깥을 보는 화보'],
    ['여름 청량 야외 리조트 컷', '4:5', '한낮 직사광과 수면 반사광', '35mm, 수평선 3분할', '물가 리조트에서 시원한 색감으로 제품을 드는 컷'],
    ['가을 따뜻한 우드 카페 컷', '4:5', '오후 텅스텐 톤 창가광', '50mm, 테이블 위 사선', '나무 테이블 카페에서 제품과 따뜻한 음료를 함께 둔 컷'],
    ['겨울 포근한 니트 실내 컷', '3:4', '실내 램프의 따뜻한 키 라이트', '85mm, 상반신 클로즈업', '니트를 입은 모델이 담요 곁에서 제품을 감싸 쥔 컷'],
    ['연말 홀리데이 기프트 화보', '4:5', '전구 보케와 정면 소프트광', '70mm, 얕은 심도', '연말 장식 사이에서 선물 상자와 제품을 함께 든 화보'],
    ['신년 리뉴얼 클린 스튜디오', '3:4', '하이키 균일광', '50mm, 중앙 대칭 구도', '흰 스튜디오에서 새 단장한 제품을 정갈하게 선보이는 컷'],
    ['런칭 팝업스토어 현장 컷', '16:9', '매장 천장광과 스팟 조명', '24mm, 공간 전체가 보이는 와이드', '팝업스토어 진열대 앞에서 모델이 손님을 맞이하는 현장 컷'],
    ['브랜드 매거진 표지 구도', '3:4', '뷰티 디시와 배경 그라데이션', '85mm, 상단 제호 여백 확보', '잡지 표지처럼 위쪽에 제목 자리를 비운 정면 인물 컷'],
    ['새벽 자연광 루틴 화보', '4:5', '해 뜨기 직전 푸른 자연광', '50mm, 거울 반사 구도', '하루를 시작하는 루틴 속에서 제품을 쓰는 화보'],
    ['밤 도시 무드 캠페인 컷', '16:9', '네온 반사와 차가운 림 라이트', '35mm, 도시 야경 배경', '밤거리 불빛 속에서 제품을 든 캠페인 컷'],
  ],
  sns: [
    ['릴스 커버 시선 고정 컷', '9:16', '정면 링 라이트', '50mm, 눈높이 정면, 얼굴 상단 3분의 1', '카메라를 똑바로 보며 제품을 얼굴 옆에 든 커버 컷'],
    ['비포 애프터 분할 비교 컷', '1:1', '좌우 같은 조건의 균일광', '50mm, 좌우 2분할', '같은 자리와 같은 조명에서 쓰기 전과 쓴 뒤를 나란히 둔 컷'],
    ['한 손 들기 세로 숏폼 컷', '9:16', '창가 자연광', '28mm 셀피 시점', '모델이 한 손으로 제품을 들고 화면 가까이 내미는 컷'],
    ['스토리 투표용 여백 컷', '9:16', '부드러운 정면광', '35mm, 하단 40% 여백', '아래쪽에 투표 스티커를 놓을 자리를 비운 컷'],
    ['카드뉴스 1장 임팩트 컷', '4:5', '강한 측광과 짙은 그림자', '50mm, 대각선 구도', '첫 장에서 손이 멈추게 제품을 크게 앞세운 컷'],
    ['리뷰 인용 텍스트 여백 컷', '4:5', '하이키 균일광', '70mm, 오른쪽 절반 여백', '후기 문구를 얹을 수 있게 한쪽을 비운 미소 컷'],
    ['언박싱 썸네일 표정 컷', '16:9', '정면 소프트박스', '35mm, 얼굴과 상자 함께', '상자를 여는 순간 놀란 표정을 크게 잡은 썸네일'],
    ['이벤트 공지 포스터 구도', '4:5', '배경 컬러 조명', '50mm, 상단 제목과 하단 혜택 여백', '이벤트 제목과 혜택을 얹을 자리를 위아래로 비운 포스터 컷'],
    ['캐릭터 마스코트 인사 컷', '1:1', '밝고 고른 정면광', '50mm, 정면 전신', '전속 모델이나 마스코트가 손을 흔들어 인사하는 컷'],
    ['자사몰 배너 와이드 컷', '16:9', '넓게 퍼지는 확산광', '35mm, 왼쪽 인물 오른쪽 문구 여백', '자사몰 첫 화면 배너에 맞춘 와이드 컷'],
  ],
});
function buildPresets(inp, mat) {
  const p = inp.presets;
  const pal = mat.palette;
  const visual = mat.visual.length ? `, ${mat.visual.join(', ')}` : '';
  const avoid = mat.avoid ? `${mat.avoid}, ` : '';
  const items = [];
  let n = 0;
  for (const cat of ['detail', 'season', 'sns']) {
    for (const [title, ratio, light, framing, scene] of PRESET_ROWS[cat]) {
      n++;
      const no = String(n).padStart(2, '0');
      const prompt = `${p.loraTrigger}, ${p.subjectName}, ${scene}, ${mat.brandName} ${mat.product}, ${mat.mood} 분위기${visual}, `
        + `브랜드 색 ${pal.primary}와 포인트 색 ${pal.accent}를 배경과 소품에 반영, ${light}, ${framing}, 비율 ${ratio}, LoRA 가중치 ${p.loraWeight}, 상업 사진 품질, 선명한 제품 라벨`;
      const negative = `${avoid}흐린 초점, 왜곡된 손가락, 잘린 제품, 과한 보정, 워터마크, 실존 인물 닮은 얼굴`;
      items.push({no, cat, catLabel: CAT_LABEL[cat], title, ratio, light, framing, scene, prompt, negative});
    }
  }
  const steps = [
    `트리거 낱말 ${p.loraTrigger}와 가중치 ${p.loraWeight}로 시작하고, 얼굴이 무너지면 0.65까지 낮추고 닮음이 약하면 0.95까지 올립니다.`,
    '쓰려는 자리에 맞는 프리셋 번호를 고르고 상품 이름과 장면만 바꿔 같은 조명과 구도로 새 컷을 뽑습니다.',
    `배경이나 소품 하나에는 브랜드 색 ${pal.primary} 또는 ${pal.accent}를 꼭 넣고, 제외 프롬프트는 프리셋에 적힌 그대로 둡니다.`,
    `채택한 컷은 프리셋 번호와 함께 보관해 다음 촬영의 기준으로 씁니다.${p.studioUrl ? ` 전용 스튜디오(${p.studioUrl})에서 바로 이어 만들 수 있습니다.` : ''}`,
  ];
  return {items, guidebook: {steps}, counts: {detail: 10, season: 10, sns: 10}};
}

/* ── 2. 첫 3초 훅 ── */
const ASPECT_GUIDE = Object.freeze({
  '9:16': {label: '9:16 릴스 쇼츠', safe: '위 14%와 아래 20%는 계정 이름과 버튼이 덮으니 비워 두고, 오른쪽 12%의 반응 단추 자리도 피합니다.', caption: '자막은 화면 위쪽 3분의 1 지점, 가운데 정렬로 두 줄 안에 넣습니다.'},
  '1:1': {label: '1:1 피드', safe: '네 모서리 6%는 잘릴 수 있으니 핵심 피사체를 가운데 80% 안에 둡니다.', caption: '자막은 아래쪽 4분의 1 지점, 한 줄 18자 안으로 넣습니다.'},
  '16:9': {label: '16:9 유튜브 웹', safe: '오른쪽 아래 재생바와 추천 영상 자리(아래 15%)를 비워 둡니다.', caption: '자막은 왼쪽 아래 3분의 1 지점에 두고 소리 없이 봐도 이해되게 씁니다.'},
});
function buildHooks(inp, mat, polish) {
  const hk = inp.hooks;
  const subject = inp.presets.subjectName;
  const focus = hk.productFocus || mat.product;
  const pain = mat.pain || `${josa(mat.target, '이', '가')} 매번 겪는 불편`;
  const goal = hk.campaignGoal;
  const g = ASPECT_GUIDE[hk.aspect] || ASPECT_GUIDE['9:16'];
  const base = [
    {key: 'A', type: '제품 접사 충격형',
      hook: `${focus}의 질감을 화면 가득 초근접으로 잡고, 0.5초마다 결이 바뀌는 컷을 빠르게 붙입니다.`,
      develop: `카메라가 천천히 빠지며 ${focus}의 전체 모습이 드러나고 브랜드 색 배경 위에 제품이 놓입니다.`,
      caption: shortText(`이 질감, 처음 보셨죠?`, 60),
      narration: `${josa(focus, '을', '를')} 가까이서 보면 이유를 알 수 있습니다.`,
      camera: '매크로 렌즈 초근접에서 시작해 2초 동안 천천히 줌 아웃'},
    {key: 'B', type: '공감 질문형',
      hook: `화면 첫 장에 고객의 고민을 질문으로 띄웁니다. "${shortText(pain, 40)}, 혹시 지금도 그러신가요?"`,
      develop: `고개를 끄덕이는 ${subject} 컷 뒤로 ${josa(focus, '이', '가')} 해답처럼 등장합니다.`,
      caption: shortText(`${shortText(pain, 24)}, 아직도 참고 계신가요?`, 60),
      narration: `${shortText(pain, 40)}, 이제 ${josa(focus, '으로', '로')} 가볍게 풀어 보세요.`,
      camera: '정면 고정 숏에서 1초 뒤 제품 쪽으로 빠른 팬'},
    {key: 'C', type: '모델 시선 고정형',
      hook: `${josa(subject, '이', '가')} 카메라를 정면으로 바라보며 1초간 말없이 멈춥니다. 시선이 마주치는 순간 화면이 멈춘 듯 보입니다.`,
      develop: `브랜드 시그니처 제스처로 ${josa(focus, '을', '를')} 얼굴 옆으로 들어 올리고 작게 미소 짓습니다.`,
      caption: shortText(`${josa(mat.brandName, '이', '가')} 고른 단 하나`, 60),
      narration: `${josa(mat.brandName, '이', '가')} 직접 추천합니다. ${goal}까지 한 번에 이어집니다.`,
      camera: '눈높이 고정, 얕은 심도로 배경을 흐리고 마지막에 살짝 밀고 들어가기'},
  ];
  const items = base.map(x => {
    const pl = polish?.[x.key];
    const merged = pl ? {...x, hook: pl.hook || x.hook, develop: pl.develop || x.develop, caption: pl.caption || x.caption, narration: pl.narration || x.narration} : x;
    return {...merged, beats: [{t: '0~1초', label: '시선 멈춤', text: merged.hook}, {t: '1~3초', label: '전개', text: merged.develop}],
      aspect: hk.aspect, safeZone: g.safe, captionPlace: g.caption, goal,
      script: [`[훅 ${x.key}] ${x.type}`, `0~1초 시선 멈춤: ${merged.hook}`, `1~3초 전개: ${merged.develop}`, `화면 자막: ${merged.caption}`, `내레이션: ${merged.narration}`,
        `카메라: ${x.camera}`, `비율 ${g.label}: ${g.safe} ${g.caption}`, `전환 행동: ${goal}`].join('\n')};
  });
  return {items, aspect: hk.aspect, aspectGuides: ASPECT_GUIDE, polished: !!polish};
}

/* ── 3. 전속 IP 보증서 ── */
/* 흰 종이 문서(.doc) 위에서 어두운 키트(surface #121212, ink #FFFFFF 등)를 써도 글자가 사라지지 않게 대비를 맞춘다 */
function docPalette(pal) {
  const ink = contrast(pal.ink, '#FFFFFF') >= 7 ? pal.ink : '#141715';
  const primary = contrast(pal.primary, '#FFFFFF') >= 4.5 ? pal.primary
    : contrast(pal.accent, '#FFFFFF') >= 4.5 ? pal.accent : '#1F2A37';
  const secondary = contrast(pal.secondary, '#FFFFFF') >= 4.5 ? pal.secondary : '#4B5563';
  const accent = contrast(pal.accent, '#FFFFFF') >= 3.0 ? pal.accent : '#B5643C';
  const surface = luminance(pal.surface) >= 0.72 && contrast(ink, pal.surface) >= 7 ? pal.surface : '#F5F4F0';
  const onPrimary = contrast('#FFFFFF', primary) >= 4.5 ? '#FFFFFF' : '#111113';
  return {primary, secondary, accent, surface, ink, onPrimary};
}
function certificateOf(inp, mat, who, at) {
  const c = inp.certificate;
  const hash = c.loraHash || autoLoraHash(who, c.brandName, c.modelName, inp.presets.loraTrigger);
  const date = new Date(at + 9 * 3600_000).toISOString().slice(0, 10).replace(/-/g, '.');
  const dp = docPalette(mat.palette);
  const badge = (on, title, desc) => `<div class="badge ${on ? 'ok' : 'wait'}"><p class="badge-t">${on ? '통과' : '확인 전'}</p><p class="badge-n">${esc(title)}</p><p class="badge-d">${esc(desc)}</p></div>`;
  const autoHash = !c.loraHash;
  const hashHeading = autoHash ? '임시 식별 해시 (실제 LoRA 파일 등록 전)' : '전용 LoRA 고유 지문 (SHA-256)';
  const hashNote = autoHash ? '<p class="foot">실제 LoRA 파일 지문이 아직 입력되지 않아 임시 식별 해시로 표시됩니다. 납품 파일의 SHA-256 지문을 입력한 뒤 최종 발행해 주세요.</p>' : '';
  const raw = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(c.brandName)} 전속 IP 안전 보증서</title><style>
*{box-sizing:border-box}
body{margin:0;background:${dp.surface};color:${dp.ink};font-family:"${esc(mat.fontBody)}","Pretendard","Apple SD Gothic Neo","Malgun Gothic",sans-serif;line-height:1.6;word-break:keep-all}
.doc{max-width:760px;margin:24px auto;background:#FFFFFF;border:1px solid #D9D6CF;padding:48px 52px}
.top{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid ${dp.primary};padding-bottom:16px}
.kicker{margin:0;font-size:12px;letter-spacing:.12em;color:${dp.secondary}}
h1{margin:6px 0 0;font-family:"${esc(mat.fontHeading)}","Pretendard",sans-serif;font-size:28px;color:${dp.primary}}
.no{margin:0;font-size:13px;text-align:right;color:${dp.secondary}}
.no b{display:block;font-size:16px;color:${dp.ink};font-variant-numeric:tabular-nums}
table{width:100%;border-collapse:collapse;margin:24px 0}
th,td{border:1px solid #D9D6CF;padding:10px 12px;text-align:left;font-size:14px;vertical-align:top}
th{width:30%;background:${dp.surface};font-weight:600}
.badges{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:8px 0 24px}
.badge{border:1px solid #D9D6CF;padding:14px 16px}
.badge.ok{border-color:${dp.accent}}
.badge-t{margin:0;font-size:12px;font-weight:700;color:${dp.accent}}
.badge.wait .badge-t{color:${dp.secondary}}
.badge-n{margin:4px 0 0;font-weight:700}
.badge-d{margin:4px 0 0;font-size:13px;color:${dp.secondary}}
.hash{border:1px solid #D9D6CF;background:${dp.surface};padding:12px 14px;font-family:"Consolas","D2Coding",monospace;font-size:13px;word-break:break-all}
h2{font-size:15px;margin:24px 0 8px;color:${dp.primary}}
p.body{margin:0;font-size:14px}
.sign{display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px;margin-top:40px}
.sign div{border-top:1px solid ${dp.ink};padding-top:8px;font-size:13px}
.foot{margin-top:28px;font-size:12px;color:${dp.secondary}}
@media print{body{background:#FFFFFF}.doc{margin:0;border:0;max-width:none;padding:0}}
@page{size:A4;margin:18mm}
</style></head><body><main class="doc">
<header class="top"><div><p class="kicker">EXCLUSIVE IP CERTIFICATE</p><h1>전속 IP 안전 보증서</h1></div><p class="no">독점 등록 번호<b>${esc(c.exclusiveId)}</b></p></header>
<table><tbody>
<tr><th scope="row">고객사 브랜드</th><td>${esc(c.brandName)}</td></tr>
<tr><th scope="row">전속 모델 또는 마스코트</th><td>${esc(c.modelName)}</td></tr>
<tr><th scope="row">전용 트리거 낱말</th><td>${esc(inp.presets.loraTrigger)}</td></tr>
<tr><th scope="row">발행일</th><td>${esc(date)}</td></tr>
</tbody></table>
<section class="badges">${badge(c.similarityChecked, '실존 인물 유사도 사전 점검', c.similarityChecked ? '특정 실존 인물과 혼동되지 않도록 사전 유사도 기준을 확인했습니다.' : '아직 점검을 마치지 않았습니다. 점검을 마친 뒤 발행해 주세요.')}${badge(c.exclusiveLocked, '타사 미사용 독점 보관 등록', c.exclusiveLocked ? '승인된 모델과 캐릭터 시트를 고객사 전용 보관함에 분리 등록했습니다.' : '아직 전용 보관함 등록을 마치지 않았습니다. 등록을 마친 뒤 발행해 주세요.')}</section>
<h2>${hashHeading}</h2><p class="hash">${esc(hash)}</p>${hashNote}
<h2>제공 자산 범위</h2><p class="body">${esc(c.assetScope)}</p>
<h2>상업 매체 활용 범위</h2><p class="body">${esc(c.mediaScope)}</p>
<section class="sign"><div>발행 SYNK</div><div>고객사 확인</div><div>법무 검토</div></section>
<p class="foot">이 보증서는 위 독점 등록 번호와 고유 지문이 일치하는 자산에만 적용됩니다.</p>
</main></body></html>`;
  const html = H.sanitizeHomepageHtml(raw, {tidy: true});
  const summary = [`전속 IP 안전 보증서 요약`, `고객사 브랜드: ${c.brandName}`, `전속 모델 또는 마스코트: ${c.modelName}`, `독점 등록 번호: ${c.exclusiveId}`,
    `실존 인물 유사도 사전 점검: ${c.similarityChecked ? '통과' : '확인 전'}`, `타사 미사용 독점 보관 등록: ${c.exclusiveLocked ? '완료' : '확인 전'}`,
    `${autoHash ? '임시 식별 해시(LoRA 파일 등록 전)' : '전용 LoRA 고유 지문'}: ${hash}`, `제공 자산 범위: ${c.assetScope}`, `상업 매체 활용 범위: ${c.mediaScope}`, `발행일: ${date}`].join('\n');
  return {html, summary, loraHash: hash, autoHash, issuedAt: date};
}

/* ── 4. 시그니처 사운드 ── */
const NOTE_INDEX = Object.freeze({C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11});
const KO_NOTE = Object.freeze({다: ['C', 0], 라: ['D', 2], 마: ['E', 4], 바: ['F', 5], 사: ['G', 7], 가: ['A', 9], 나: ['B', 11]});
function keyOf(text) {
  const norm = String(text || '').replace(/[♯＃]/g, '#').replace(/♭/g, 'b').trim();
  const km = /^(올림|내림|샵|플랫)?\s*([다라마바사가나])\s*(#|b|샵|플랫)?\s*(장조|단조)$/.exec(norm);
  if (km) {
    const [letter, base] = KO_NOTE[km[2]];
    const accRaw = km[1] || km[3] || '';
    const acc = accRaw === '올림' || accRaw === '샵' || accRaw === '#' ? '#' : accRaw === '내림' || accRaw === '플랫' || accRaw === 'b' ? 'b' : '';
    const root = (base + (acc === '#' ? 1 : acc === 'b' ? -1 : 0) + 12) % 12;
    const minor = km[4] === '단조';
    return {root, minor, name: `${letter}${acc} ${minor ? 'Minor' : 'Major'}`};
  }
  const m = /^([A-Ga-g])\s*([#b]?)\s*(major|minor|maj|min|m|장조|단조)?$/i.exec(norm);
  if (!m) return {root: 0, minor: false, name: 'C Major'};
  let root = NOTE_INDEX[m[1].toUpperCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  root = (root + 12) % 12;
  const q = (m[3] || '').toLowerCase();
  const minor = q === 'minor' || q === 'min' || m[3] === 'm' || q === '단조';
  return {root, minor, name: `${m[1].toUpperCase()}${m[2] || ''} ${minor ? 'Minor' : 'Major'}`};
}
const freqOf = semi => Math.round(440 * 2 ** ((semi - 9) / 12) * 100) / 100;
function buildSound(inp, mat, polish) {
  const s = inp.sound;
  const k = keyOf(s.keySignature);
  const third = k.minor ? 3 : 4;
  const triad = [0, third, 7].map(x => freqOf(k.root + x));
  const beat = Math.round(60000 / s.tempoBpm);
  const base = [
    {key: 'jingle', title: '3초 브랜드 시그니처 징글', seconds: 3.0, usage: '로고가 뜨는 영상 엔딩과 릴스 오프닝 첫 3초',
      design: `${s.keySignature} 으뜸화음을 위로 펼치는 세 음 아르페지오로 시작해 마지막 음을 1초 동안 길게 남깁니다. 템포 ${s.tempoBpm} BPM, 한 박은 약 ${beat}ms입니다.`,
      instruments: s.instruments,
      prompt: `3 second brand sonic logo, ${k.name}, ${s.tempoBpm} BPM, ascending three note arpeggio resolving on the tonic, ${s.instruments}, mood: ${s.soundMood}, clean ending with short reverb tail, no vocals`,
      preview: {kind: 'arp', notes: triad, beatMs: beat}},
    {key: 'mascot', title: '마스코트 전용 등장음', seconds: 1.8, usage: '캐릭터가 화면에 튀어나올 때, 앱 알림, 팝업 안내',
      design: `높은 5도에서 으뜸음으로 톡 떨어지는 두 음 팝으로, 마림바의 짧은 타격감과 가벼운 반짝임을 겹칩니다.`,
      instruments: '마림바, 글로켄슈필, 짧은 버블 팝 효과',
      prompt: `1.8 second cute mascot appear sound, two note marimba pop from fifth to tonic in ${k.name}, light glockenspiel sparkle, playful and friendly, mood: ${s.soundMood}, no vocals`,
      preview: {kind: 'pop', notes: [freqOf(k.root + 7 + 12), freqOf(k.root + 12)], beatMs: Math.round(beat / 2)}},
    {key: 'foley', title: '제품 질감 폴리 효과음', seconds: 2.8, usage: `${mat.product} 개봉 장면, 질감 클로즈업, 마무리 잔향`,
      design: `뚜껑이나 포장을 여는 짧은 마찰음 뒤에 ${mat.product}의 질감을 닮은 부드러운 소리를 얹고, 맑은 벨 한 번으로 마무리합니다.`,
      instruments: '종이와 천 마찰음, 부드러운 거품 소리, 맑은 벨',
      prompt: `2.8 second product foley, soft packaging open texture, gentle tactile sound of ${mat.product}, single clear bell at the end in ${k.name}, close mic, mood: ${s.soundMood}, no music bed`,
      preview: {kind: 'foley', notes: [freqOf(k.root + 24)], beatMs: beat}},
  ];
  const tracks = base.map(t => {
    const pl = polish?.[t.key];
    return pl ? {...t, design: pl.design || t.design, prompt: pl.prompt || t.prompt} : t;
  });
  return {tracks, key: k.name, tempoBpm: s.tempoBpm, polished: !!polish};
}

/* ── 5. QR 앰배서더 ── */
function luminance(hex) {
  const ch = i => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return HEX.test(hex) ? 0.2126 * ch(1) + 0.7152 * ch(3) + 0.0722 * ch(5) : 1;
}
function buildAmbassador(inp, mat, polish) {
  const a = inp.ambassador;
  const pal = mat.palette;
  const dp = docPalette(pal);
  const greeting = polish?.greeting || a.greeting;
  const faqs = a.faqs.map((f, i) => ({q: f.q, a: polish?.answers?.[i] || f.a}));
  // 스캔이 되도록 어두운 칸은 충분히 어두운 색만 쓴다(밝은 글자색이면 거의 검정으로)
  const qr = renderQrSvg(a.targetUrl, {dark: luminance(pal.ink) <= 0.08 ? pal.ink : '#111113', light: '#FFFFFF', label: `${a.personaName} QR`});
  const qrSvg = qr.ok ? qr.svg : '';
  const raw = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(a.personaName)} 앰배서더</title><style>
*{box-sizing:border-box}
body{margin:0;background:${dp.surface};color:${dp.ink};font-family:"${esc(mat.fontBody)}","Pretendard","Apple SD Gothic Neo","Malgun Gothic",sans-serif;line-height:1.6;word-break:keep-all}
.w{max-width:440px;margin:0 auto;padding:20px 16px 28px}
.hd{background:${dp.primary};color:${dp.onPrimary};padding:20px 20px 18px}
.hd h1{margin:0;font-family:"${esc(mat.fontHeading)}","Pretendard",sans-serif;font-size:22px}
.hd p{margin:4px 0 0;font-size:14px;opacity:.88}
.tone{display:inline-block;margin-top:10px;border:1px solid rgba(255,255,255,.6);padding:2px 10px;font-size:12px}
.hi{background:#FFFFFF;border:1px solid #D9D6CF;border-left:3px solid ${dp.accent};margin:16px 0;padding:14px 16px;font-size:15px}
.qa{margin:0 0 8px;background:#FFFFFF;border:1px solid #D9D6CF}
.qa summary{cursor:pointer;list-style:none;padding:12px 16px;font-weight:600}
.qa summary::-webkit-details-marker{display:none}
.qa summary::after{content:"+";float:right;color:${dp.accent}}
.qa[open] summary::after{content:"-"}
.qa[open] summary{color:${dp.primary};border-bottom:1px solid #D9D6CF}
.qa p{margin:0;padding:12px 16px;font-size:14px}
.qr{display:grid;grid-template-columns:120px 1fr;gap:16px;align-items:center;margin-top:20px;background:#FFFFFF;border:1px solid #D9D6CF;padding:14px}
.qr svg{width:120px;height:120px;display:block}
.qr p{margin:0;font-size:13px}
.qr b{display:block;font-size:14px;color:${dp.primary};word-break:break-all}
.ft{margin-top:14px;font-size:12px;color:${dp.secondary}}
</style></head><body><main class="w">
<header class="hd"><h1>${esc(a.personaName)}</h1><p>${esc(a.roleLine)}</p><span class="tone">${esc(a.voiceTone)}</span></header>
<p class="hi">${esc(greeting)}</p>
<section aria-label="자주 묻는 질문">${faqs.map((f, i) => `<details class="qa"${i === 0 ? ' open' : ''}><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</section>
<section class="qr">${qrSvg}<p>휴대폰 카메라로 비추면 바로 이어집니다.<b>${esc(a.targetUrl)}</b></p></section>
<p class="ft">${esc(mat.brandName)}${mat.slogan ? `, ${esc(mat.slogan)}` : ''}</p>
</main></body></html>`;
  const html = H.sanitizeHomepageHtml(raw, {tidy: true});
  const guide = [`${a.personaName} QR 앰배서더 체험 안내`, greeting, `QR 연결 주소: ${a.targetUrl}`,
    ...faqs.map((f, i) => `Q${i + 1}. ${f.q}\nA. ${f.a}`), '배치 팁: 팝업스토어 계산대 옆과 상품 진열대 눈높이에 QR을 두고, 자사몰에는 위젯 HTML을 상세페이지 하단에 넣습니다.'].join('\n');
  return {html, qrSvg, qrVersion: qr.ok ? qr.version : null, guide, faqs, greeting, voiceTone: a.voiceTone, targetUrl: a.targetUrl, polished: !!polish};
}

/* ── SVG 도우미: 무해화 허용 목록(svg, g, path, circle, rect, polygon)만 쓰고 글자(text)는 넣지 않는다. 닫는 꼬리표를 늘 적는다 ── */
const fx = v => String(Math.round(v * 100) / 100 || 0);
const svgOpen = (viewBox, w, h, label) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${w}" height="${h}" role="img" aria-label="${esc(label)}">`;
const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/* 마스코트 실루엣: 위를 0으로 도는 극좌표 몸통에 두 귀를 올린 둥근 모양. grow는 바깥 법선 방향으로 넓힐 거리(음수면 안쪽) */
const EAR = Object.freeze({at: 0.62, width: 0.26, height: 0.42});
function mascotBasePt(cx, cy, scale, t) {
  const a = t > Math.PI ? t - Math.PI * 2 : t;
  const ear = at => EAR.height * Math.exp(-(((a - at) / EAR.width) ** 2));
  const r = scale * (1 + ear(EAR.at) + ear(-EAR.at));
  return [cx + r * Math.sin(t), cy - r * Math.cos(t) * 0.96];
}
function mascotPts(cx, cy, scale, grow = 0, n = 128) {
  const eps = 1e-4;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const [x, y] = mascotBasePt(cx, cy, scale, t);
    if (!grow) { pts.push([x, y]); continue; }
    const [x1, y1] = mascotBasePt(cx, cy, scale, t - eps);
    const [x2, y2] = mascotBasePt(cx, cy, scale, t + eps);
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
    pts.push([x + grow * (dy / len), y + grow * (-dx / len)]);
  }
  return pts;
}
const ptsToPath = pts => `M${pts.map(([x, y]) => `${fx(x)} ${fx(y)}`).join(' L')} Z`;
const mascotPath = (cx, cy, scale, grow = 0, n = 128) => ptsToPath(mascotPts(cx, cy, scale, grow, n));
/* 한 가지 잉크로 찍을 때 얼굴은 비워 둔 자리로 그린다(evenodd) */
function faceHoles(cx, cy, s) {
  const eye = x => { const rx = 0.085 * s, ry = 0.12 * s, y = cy - 0.06 * s; return `M${fx(x - rx)} ${fx(y)} A${fx(rx)} ${fx(ry)} 0 1 0 ${fx(x + rx)} ${fx(y)} A${fx(rx)} ${fx(ry)} 0 1 0 ${fx(x - rx)} ${fx(y)} Z`; };
  const y0 = cy + 0.2 * s;
  const smile = `M${fx(cx - 0.17 * s)} ${fx(y0)} Q${fx(cx)} ${fx(cy + 0.4 * s)} ${fx(cx + 0.17 * s)} ${fx(y0)} Q${fx(cx)} ${fx(cy + 0.29 * s)} ${fx(cx - 0.17 * s)} ${fx(y0)} Z`;
  return `${eye(cx - 0.36 * s)} ${eye(cx + 0.36 * s)} ${smile}`;
}
const sparkle = (x, y, s) => `M${fx(x)} ${fx(y - s)} Q${fx(x)} ${fx(y)} ${fx(x + s)} ${fx(y)} Q${fx(x)} ${fx(y)} ${fx(x)} ${fx(y + s)} Q${fx(x)} ${fx(y)} ${fx(x - s)} ${fx(y)} Q${fx(x)} ${fx(y)} ${fx(x)} ${fx(y - s)} Z`;
const circlePath = (cx, cy, r) => `M${fx(cx - r)} ${fx(cy)} A${fx(r)} ${fx(r)} 0 1 0 ${fx(cx + r)} ${fx(cy)} A${fx(r)} ${fx(r)} 0 1 0 ${fx(cx - r)} ${fx(cy)} Z`;
function roundRectPath(cx, cy, w, h, rr) {
  const x0 = cx - w / 2, y0 = cy - h / 2, x1 = cx + w / 2, y1 = cy + h / 2, r = Math.max(0.5, rr);
  return `M${fx(x0 + r)} ${fx(y0)} L${fx(x1 - r)} ${fx(y0)} A${fx(r)} ${fx(r)} 0 0 1 ${fx(x1)} ${fx(y0 + r)} L${fx(x1)} ${fx(y1 - r)} A${fx(r)} ${fx(r)} 0 0 1 ${fx(x1 - r)} ${fx(y1)} `
    + `L${fx(x0 + r)} ${fx(y1)} A${fx(r)} ${fx(r)} 0 0 1 ${fx(x0)} ${fx(y1 - r)} L${fx(x0)} ${fx(y0 + r)} A${fx(r)} ${fx(r)} 0 0 1 ${fx(x0 + r)} ${fx(y0)} Z`;
}
/* 아치형 라벨: 위는 반원, 아래 모서리는 살짝 둥글다. d만큼 바깥(음수면 안쪽)으로 */
function archPath(cx, top, w, h, d) {
  const R = w / 2 + d, ya = top + w / 2, yb = top + h + d, rc = Math.max(1, 4 + d);
  return `M${fx(cx - R)} ${fx(yb - rc)} L${fx(cx - R)} ${fx(ya)} A${fx(R)} ${fx(R)} 0 0 1 ${fx(cx + R)} ${fx(ya)} L${fx(cx + R)} ${fx(yb - rc)} `
    + `Q${fx(cx + R)} ${fx(yb)} ${fx(cx + R - rc)} ${fx(yb)} L${fx(cx - R + rc)} ${fx(yb)} Q${fx(cx - R)} ${fx(yb)} ${fx(cx - R)} ${fx(yb - rc)} Z`;
}
const PAGE_FONT = mat => `font-family:"${esc(mat.fontBody)}","Pretendard","Apple SD Gothic Neo","Malgun Gothic",sans-serif`;
const HEAD_FONT = mat => `font-family:"${esc(mat.fontHeading)}","Pretendard",sans-serif`;

/* ── 6. 실물 굿즈 키트 ── */
const SHAPE_LABEL = Object.freeze({diecut: '캐릭터 윤곽 칼선', round: '원형 스티커', rounded: '둥근 사각', arch: '아치형 라벨'});
const TRIM_MM = 60, SAFE_MM = 3, CUT_GAP_MM = 4;
const CUT_COLOR = '#D946EF', BLEED_COLOR = '#E11D48', SAFE_COLOR = '#0284C7', KRAFT = '#C9A57A';
const GOODS_MEMOS = Object.freeze([
  [/컵홀더|슬리브|컵/, () => '컵 둘레에 감기므로 마크는 가운데 40mm 안에 두고, 크라프트 슬리브에는 1도 스탬프로 찍습니다.'],
  [/박스|택배|상자|포장/, () => '골판지는 잉크가 번지기 쉬워 선 두께 0.5mm 이상인 1도 스탬프로 찍는 편이 깔끔합니다.'],
  [/스티커|라벨|씰/, b => `아트워크는 CMYK로, 칼선은 별도 레이어로 넘기고 도련은 ${b}mm 둡니다.`],
  [/키링|아크릴|배지|뱃지/, () => '투명 아크릴은 아트워크 아래에 흰색 인쇄 레이어를 한 장 더 넣고, 연결 고리 자리는 칼선 안쪽 위에 둡니다.'],
  [/쇼핑백|봉투|에코백|티셔츠|의류|천/, () => '천과 종이 봉투는 1도 실크스크린이 깔끔하니 스탬프 SVG를 그대로 판으로 씁니다.'],
]);
const goodsMemo = (item, b) => { for (const [re, say] of GOODS_MEMOS) if (re.test(item)) return say(b); return '재질과 인쇄 방식을 인쇄소와 먼저 맞춘 뒤 아트워크와 칼선 파일을 함께 보냅니다.'; };
function stampSvgOf(g) {
  const ink = g.stampInk, cx = 120, cy = 114, s = 50;
  return svgOpen('0 0 240 240', '50mm', '50mm', `${g.itemName} 1도 스탬프`)
    + `<circle cx="120" cy="120" r="110" fill="none" stroke="${ink}" stroke-width="8"></circle>`
    + `<path d="${mascotPath(cx, cy, s)} ${faceHoles(cx, cy, s)}" fill="${ink}" fill-rule="evenodd"></path>`
    + `<rect x="84" y="174" width="72" height="12" rx="6" fill="${ink}"></rect>`
    + `<path d="${sparkle(182, 84, 11)} ${sparkle(58, 98, 8)} ${sparkle(184, 150, 6)}" fill="${ink}"></path>`
    + '</svg>';
}
const mmText = v => String(Math.round(v * 10) / 10);
function diecutSvgOf(g, dp) {
  const b = g.bleedMm, cx = 45, cy = 45;
  const art = (x, y, s) => `${mascotPath(x, y, s)} ${faceHoles(x, y, s)}`;
  let cut, bleed, safe, artwork, widthMm, heightMm, trimLabel;
  if (g.stickerShape === 'round') {
    const r = TRIM_MM / 2;
    [cut, bleed, safe, artwork] = [circlePath(cx, cy, r), circlePath(cx, cy, r + b), circlePath(cx, cy, r - SAFE_MM), art(cx, cy + 2, 16)];
    widthMm = TRIM_MM; heightMm = TRIM_MM; trimLabel = `지름 ${TRIM_MM}mm`;
  } else if (g.stickerShape === 'rounded') {
    [cut, bleed, safe, artwork] = [roundRectPath(cx, cy, TRIM_MM, TRIM_MM, 8), roundRectPath(cx, cy, TRIM_MM + 2 * b, TRIM_MM + 2 * b, 8 + b),
      roundRectPath(cx, cy, TRIM_MM - 2 * SAFE_MM, TRIM_MM - 2 * SAFE_MM, 5), art(cx, cy + 2, 17)];
    widthMm = TRIM_MM; heightMm = TRIM_MM; trimLabel = `${TRIM_MM}×${TRIM_MM}mm`;
  } else if (g.stickerShape === 'arch') {
    const top = 13, w = 52, h = 64;
    [cut, bleed, safe, artwork] = [archPath(cx, top, w, h, 0), archPath(cx, top, w, h, b), archPath(cx, top, w, h, -SAFE_MM), art(cx, cy + 6, 15)];
    widthMm = w; heightMm = h; trimLabel = `${w}×${h}mm`;
  } else {
    const s = 20, y = cy + 2;
    const cutPts = mascotPts(cx, y, s, CUT_GAP_MM);
    const xs = cutPts.map(p => p[0]), ys = cutPts.map(p => p[1]);
    widthMm = Math.round((Math.max(...xs) - Math.min(...xs)) * 10) / 10;
    heightMm = Math.round((Math.max(...ys) - Math.min(...ys)) * 10) / 10;
    trimLabel = `${mmText(widthMm)}×${mmText(heightMm)}mm`;
    [cut, bleed, safe, artwork] = [ptsToPath(cutPts), mascotPath(cx, y, s, CUT_GAP_MM + b), mascotPath(cx, y, s, CUT_GAP_MM - SAFE_MM), art(cx, y, s)];
  }
  // 인쇄소가 레이어 이름으로 알아보게 g마다 이름을 단다(CutContour는 칼선 레이어의 관례 이름)
  const svg = svgOpen('0 0 90 90', '90mm', '90mm', `${g.itemName} ${SHAPE_LABEL[g.stickerShape]} 칼선 시트`)
    + `<g id="bleed"><path d="${bleed}" fill="${dp.surface}" stroke="${BLEED_COLOR}" stroke-width="0.3" stroke-dasharray="1.6 1"></path></g>`
    + `<g id="artwork"><path d="${artwork}" fill="${dp.primary}" fill-rule="evenodd"></path></g>`
    + `<g id="safe"><path d="${safe}" fill="none" stroke="${SAFE_COLOR}" stroke-width="0.25" stroke-dasharray="0.9 0.9"></path></g>`
    + `<g id="CutContour"><path d="${cut}" fill="none" stroke="${CUT_COLOR}" stroke-width="0.35"></path></g>`
    + '</svg>';
  return {svg, widthMm, heightMm, trimLabel};
}
function buildGoods(inp, mat) {
  const g = inp.goods;
  const dp = docPalette(mat.palette);
  const b = g.bleedMm;
  const shape = SHAPE_LABEL[g.stickerShape] || SHAPE_LABEL.diecut;
  const stampSvg = stampSvgOf(g);
  const dc = diecutSvgOf(g, dp);
  const diecutSvg = dc.svg;
  const items = g.productTypes.split(/[,，、/]+/).map(s => s.trim()).filter(Boolean).slice(0, 8);
  const memos = items.map(item => ({item, memo: goodsMemo(item, b)}));
  const checks = [
    ['해상도', '아트워크는 실제 크기 기준 300DPI 이상으로 넘깁니다.'],
    ['색상 모드', `아트워크는 CMYK, 스탬프는 1도 별색입니다. 잉크는 ${g.stampInk}에 가장 가까운 별색으로 인쇄소와 맞춥니다.`],
    ['도련', `재단선 바깥으로 ${b}mm, 바탕색과 그림을 도련선 끝까지 채웁니다.`],
    ['안전 여백', `재단선 안쪽 ${SAFE_MM}mm 안에 얼굴과 글자를 둡니다.`],
    ['칼선 레이어', 'CutContour 이름의 별도 레이어에 마젠타 실선 하나로 두고, 아트워크와 겹쳐 인쇄하지 않습니다.'],
    ['파일 형식', '아트워크는 PDF(PDF/X-1a) 또는 AI로, 칼선과 1도 스탬프는 함께 받은 SVG 벡터 그대로 보냅니다.'],
  ];
  const raw = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(mat.brandName)} 실물 굿즈 인쇄 사양서</title><style>
*{box-sizing:border-box}
body{margin:0;background:${dp.surface};color:${dp.ink};${PAGE_FONT(mat)};line-height:1.6;word-break:keep-all}
.doc{max-width:860px;margin:24px auto;background:#FFFFFF;border:1px solid #D9D6CF;padding:44px 48px}
.top{display:flex;justify-content:space-between;align-items:flex-end;gap:24px;border-bottom:2px solid ${dp.primary};padding-bottom:16px}
.kicker{margin:0;font-size:12px;letter-spacing:.12em;color:${dp.secondary}}
h1{margin:6px 0 0;${HEAD_FONT(mat)};font-size:26px;color:${dp.primary}}
.sub{margin:6px 0 0;font-size:14px;color:${dp.secondary}}
.no{margin:0;font-size:13px;text-align:right;color:${dp.secondary};white-space:nowrap}
.no b{display:block;font-size:16px;color:${dp.ink};font-variant-numeric:tabular-nums}
.pv{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin:28px 0 8px}
.card{margin:0;border:1px solid #D9D6CF;border-radius:10px;overflow:hidden;background:#FFFFFF}
.kraft,.sheet{display:flex;align-items:center;justify-content:center;height:260px}
.kraft{background-color:${KRAFT};background-image:repeating-linear-gradient(112deg,rgba(255,255,255,.08) 0 2px,transparent 2px 7px),repeating-linear-gradient(24deg,rgba(90,60,30,.07) 0 1px,transparent 1px 6px)}
.kraft svg{width:190px;height:190px;mix-blend-mode:multiply;opacity:.92}
.sheet{background:#FFFFFF;border-bottom:1px solid #EEECE7}
.sheet svg{width:250px;height:250px}
figcaption{padding:14px 16px 16px}
figcaption b{display:block;font-size:15px;color:${dp.primary}}
figcaption span{display:block;font-size:13px;color:${dp.secondary}}
.legend{display:flex;flex-wrap:wrap;gap:6px 16px;margin:10px 0 0;padding:0;list-style:none;font-size:12px;color:${dp.ink}}
.legend li{display:flex;align-items:center;gap:6px}
.lg{display:inline-block;width:22px;height:0;border-top:2px solid}
.lg-bleed{border-top-style:dashed;border-color:${BLEED_COLOR}}
.lg-cut{border-color:${CUT_COLOR}}
.lg-safe{border-top-style:dashed;border-color:${SAFE_COLOR}}
h2{font-size:15px;margin:28px 0 8px;color:${dp.primary}}
table{width:100%;border-collapse:collapse}
th,td{border:1px solid #D9D6CF;padding:10px 12px;text-align:left;font-size:13.5px;vertical-align:top}
th{width:22%;background:${dp.surface};font-weight:600}
td.box{width:56px;text-align:center}
td.box span{display:inline-block;width:14px;height:14px;border:1.5px solid ${dp.secondary};border-radius:3px}
.foot{margin-top:24px;font-size:12px;color:${dp.secondary}}
@media (max-width:640px){.pv{grid-template-columns:1fr}.doc{padding:28px 22px}}
@media print{body{background:#FFFFFF}.doc{margin:0;border:0;max-width:none;padding:0}.card{break-inside:avoid}}
@page{size:A4;margin:16mm}
</style></head><body><main class="doc">
<header class="top"><div><p class="kicker">PRINT READY GOODS KIT</p><h1>${esc(mat.brandName)} 실물 굿즈 인쇄 사양서</h1><p class="sub">${esc(g.itemName)}, ${esc(g.productTypes)}</p></div><p class="no">1도 스탬프 색<b>${esc(g.stampInk)}</b></p></header>
<section class="pv">
<figure class="card"><div class="kraft">${stampSvg}</div><figcaption><b>1도 단색 스탬프</b><span>크라프트 박스와 컵홀더에 잉크 한 가지로 찍는 마크입니다.</span></figcaption></figure>
<figure class="card"><div class="sheet">${diecutSvg}</div><figcaption><b>스티커 칼선 시트</b><span>${esc(shape)}, 재단 크기 ${esc(dc.trimLabel)}</span><ul class="legend"><li><i class="lg lg-bleed"></i>도련선 ${b}mm</li><li><i class="lg lg-cut"></i>재단 칼선</li><li><i class="lg lg-safe"></i>안전 여백 ${SAFE_MM}mm</li></ul></figcaption></figure>
</section>
<h2>품목별 제작 메모</h2>
<table><tbody>${memos.map(m => `<tr><th scope="row">${esc(m.item)}</th><td>${esc(m.memo)}</td></tr>`).join('')}</tbody></table>
<h2>인쇄소 접수 체크표</h2>
<table><tbody>${checks.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td><td class="box"><span></span></td></tr>`).join('')}</tbody></table>
<p class="foot">칼선 SVG와 1도 스탬프 SVG는 실제 크기(칼선 시트 90mm, 스탬프 50mm)로 저장되어 바로 열어 쓸 수 있습니다.</p>
</main></body></html>`;
  const html = H.sanitizeHomepageHtml(raw, {tidy: true});
  const summary = [`${mat.brandName} 실물 굿즈 인쇄 사양`, `캐릭터: ${g.itemName}`, `제작 품목: ${g.productTypes}`, `스티커 모양: ${shape}, 재단 크기 ${dc.trimLabel}`,
    ...checks.map(([k, v]) => `${k}: ${v}`), '품목별 메모:', ...memos.map(m => `- ${m.item}: ${m.memo}`)].join('\n');
  return {html, stampSvg, diecutSvg, summary, shape: g.stickerShape, shapeLabel: shape, bleedMm: b, safeMm: SAFE_MM, trimMm: Math.round(Math.max(dc.widthMm, dc.heightMm)), trimWidthMm: dc.widthMm, trimHeightMm: dc.heightMm, trimLabel: dc.trimLabel, stampInk: g.stampInk, memos};
}

/* ── 7. CS 스티커 12종 ── */
function starPoints(cx, cy, R, r) {
  const out = [];
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, d = i % 2 ? r : R; out.push(`${fx(cx + d * Math.cos(a))},${fx(cy + d * Math.sin(a))}`); }
  return out.join(' ');
}
const ICONS = Object.freeze({
  heart: (fg, ac) => `<path d="M48 72 C30 60 22 50 22 40 C22 31 29 25 37 25 C42 25 46 28 48 32 C50 28 54 25 59 25 C67 25 74 31 74 40 C74 50 66 60 48 72 Z" fill="${fg}"></path><path d="${sparkle(72, 24, 7)}" fill="${ac}"></path>`,
  truck: (fg, ac) => `<rect x="16" y="32" width="38" height="28" rx="4" fill="${fg}"></rect><path d="M57 40 H68 L78 50 V60 H57 Z" fill="${fg}"></path><circle cx="31" cy="64" r="7" fill="${ac}"></circle><circle cx="66" cy="64" r="7" fill="${ac}"></circle>`,
  hourglass: (fg, ac) => `<path d="M30 22 H66 V27 C66 38 55 44 52 48 C55 52 66 58 66 69 V74 H30 V69 C30 58 41 52 44 48 C41 44 30 38 30 27 Z" fill="${fg}"></path><path d="M38 69 C38 62 45 58 48 56 C51 58 58 62 58 69 Z" fill="${ac}"></path>`,
  burst: (fg, ac) => `<path d="${sparkle(46, 50, 25)}" fill="${fg}"></path><path d="${sparkle(71, 25, 9)}" fill="${ac}"></path><path d="${sparkle(24, 73, 6)}" fill="${ac}"></path>`,
  star: (fg, ac) => `<polygon points="${starPoints(48, 51, 27, 12)}" fill="${fg}"></polygon><path d="${sparkle(75, 24, 6)}" fill="${ac}"></path>`,
  bubble: (fg, ac) => `<path d="M22 30 C22 25 26 22 31 22 H65 C70 22 74 25 74 30 V56 C74 61 70 64 65 64 H44 L32 74 V64 H31 C26 64 22 61 22 56 Z" fill="${fg}"></path><path d="M36 43 L45 52 L61 35" fill="none" stroke="${ac}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"></path>`,
  tag: (fg, ac) => `<path d="M50 20 H72 C74 20 76 22 76 24 V46 L44 78 L18 52 Z" fill="${fg}"></path><circle cx="64" cy="32" r="5" fill="${ac}"></circle><path d="M36 56 L54 38" fill="none" stroke="${ac}" stroke-width="5" stroke-linecap="round"></path>`,
  cake: (fg, ac) => `<rect x="22" y="46" width="52" height="28" rx="5" fill="${fg}"></rect><path d="M22 55 C30 61 36 49 48 55 C60 61 66 49 74 55 V51 C74 48 72 46 69 46 H27 C24 46 22 48 22 51 Z" fill="${ac}"></path><rect x="45" y="30" width="6" height="16" rx="2" fill="${fg}"></rect><path d="M48 16 C52 21 53 25 48 28 C43 25 44 21 48 16 Z" fill="${ac}"></path>`,
  arrows: (fg, ac) => `<path d="M26 44 C28 32 37 24 49 24 C58 24 65 28 69 35" fill="none" stroke="${fg}" stroke-width="7" stroke-linecap="round"></path><polygon points="76,24 75,43 58,37" fill="${ac}"></polygon>`
    + `<path d="M70 52 C68 64 59 72 47 72 C38 72 31 68 27 61" fill="none" stroke="${fg}" stroke-width="7" stroke-linecap="round"></path><polygon points="20,72 21,53 38,59" fill="${ac}"></polygon>`,
  bell: (fg, ac) => `<path d="M48 20 C60 20 68 29 68 42 V56 L74 64 H22 L28 56 V42 C28 29 36 20 48 20 Z" fill="${fg}"></path><path d="M41 68 C41 72 44 75 48 75 C52 75 55 72 55 68 Z" fill="${ac}"></path><path d="${sparkle(76, 26, 7)}" fill="${ac}"></path>`,
  gift: (fg, ac) => `<rect x="22" y="42" width="52" height="32" rx="4" fill="${fg}"></rect><rect x="18" y="32" width="60" height="12" rx="3" fill="${fg}"></rect><rect x="44" y="32" width="8" height="42" fill="${ac}"></rect>`
    + `<path d="M48 32 C40 20 28 22 32 30 C34 33 42 33 48 32 Z M48 32 C56 20 68 22 64 30 C62 33 54 33 48 32 Z" fill="${ac}"></path>`,
  crown: (fg, ac) => `<path d="M22 64 L26 30 L39 45 L48 24 L57 45 L70 30 L74 64 Z" fill="${fg}"></path><rect x="22" y="67" width="52" height="8" rx="3" fill="${ac}"></rect>`,
});
/* [번호, 상황, 아이콘, 배지(해요체, 합니다체), 표정, 동작, 응대 문구(브랜드, 상품) => [해요체, 합니다체]] */
const STICKER_ROWS = Object.freeze([
  ['01', '주문 감사', 'heart', ['주문 감사합니다', '주문 감사합니다'], '두 손을 모으고 환하게 웃는 표정', '고개를 꾸벅 숙였다 드는 인사 동작',
    (b, p) => [`${josa(b, '을', '를')} 찾아 주셔서 고마워요. 주문하신 ${josa(p, '은', '는')} 정성껏 준비해서 보내 드릴게요.`, `${josa(b, '을', '를')} 찾아 주셔서 감사합니다. 주문하신 ${josa(p, '은', '는')} 정성껏 준비해 보내 드리겠습니다.`]],
  ['02', '배송 출발', 'truck', ['오늘 출발해요', '오늘 출발합니다'], '신난 눈빛으로 상자를 번쩍 든 표정', '상자를 들고 제자리에서 통통 뛰는 동작',
    () => ['주문하신 상품이 오늘 출발했어요. 송장 번호로 배송 상황을 바로 확인하실 수 있어요.', '주문하신 상품이 오늘 출발했습니다. 송장 번호로 배송 상황을 확인하실 수 있습니다.']],
  ['03', '품절 임박', 'hourglass', ['곧 품절돼요', '곧 품절됩니다'], '눈을 동그랗게 뜬 다급한 표정', '모래시계를 가리키며 살짝 흔들리는 동작',
    (b, p) => [`${josa(p, '은', '는')} 남은 수량이 얼마 없어요. 필요하시면 조금 서둘러 주세요.`, `${p}의 남은 수량이 많지 않습니다. 필요하신 분은 조금 서둘러 주시기 바랍니다.`]],
  ['04', '신상 오픈', 'burst', ['신상 나왔어요', '신상이 출시되었습니다'], '반짝이는 눈으로 짠 하고 내미는 표정', '양팔을 벌리면 반짝임이 터지는 동작',
    b => [`${b}의 새 상품이 나왔어요. 가장 먼저 구경해 보세요.`, `${b}의 신상품이 출시되었습니다. 지금 가장 먼저 만나 보세요.`]],
  ['05', '리뷰 감사', 'star', ['소중한 리뷰 감사해요', '소중한 리뷰 감사합니다'], '볼이 발그레한 감동한 표정', '별을 품에 안고 좌우로 흔드는 동작',
    () => ['소중한 후기 남겨 주셔서 정말 고마워요. 보내 주신 말씀은 다음 상품을 만들 때 꼭 참고할게요.', '소중한 후기를 남겨 주셔서 진심으로 감사합니다. 보내 주신 의견은 다음 상품 준비에 꼭 반영하겠습니다.']],
  ['06', '문의 확인', 'bubble', ['바로 확인 중이에요', '바로 확인 중입니다'], '집중한 눈빛으로 고개를 끄덕이는 표정', '말풍선에 체크 표시가 톡 떠오르는 동작',
    () => ['문의 잘 받았어요. 지금 바로 확인하고 빠르게 답변드릴게요.', '문의를 잘 받았습니다. 바로 확인한 뒤 빠르게 답변드리겠습니다.']],
  ['07', '할인 시작', 'tag', ['지금 혜택 중이에요', '특별 혜택이 시작되었습니다'], '윙크하며 엄지를 든 표정', '가격표를 흔들며 반짝이는 동작',
    () => ['기다리시던 혜택이 시작됐어요. 기간과 조건은 상품 페이지에서 확인해 주세요.', '준비한 특별 혜택이 시작되었습니다. 기간과 조건은 상품 페이지에서 확인해 주시기 바랍니다.']],
  ['08', '생일 축하', 'cake', ['생일 축하해요', '생일을 축하합니다'], '축하 고깔을 쓰고 활짝 웃는 표정', '케이크 촛불이 살랑이는 동작',
    b => [`생일 진심으로 축하해요. 오늘 하루 ${josa(b, '이', '가')} 함께 응원할게요.`, `생일을 진심으로 축하드립니다. 행복한 하루 보내시길 ${josa(b, '이', '가')} 함께 응원하겠습니다.`]],
  ['09', '교환 안내', 'arrows', ['빠르게 도와드릴게요', '빠르게 도와드리겠습니다'], '미안한 듯 눈썹을 내린 다정한 표정', '두 손을 모아 꾸벅하는 동작',
    () => ['불편을 드려 죄송해요. 주문 번호를 알려 주시면 교환을 빠르게 도와드릴게요.', '불편을 드려 죄송합니다. 주문 번호를 남겨 주시면 교환 절차를 빠르게 도와드리겠습니다.']],
  ['10', '재입고 알림', 'bell', ['다시 돌아왔어요', '재입고되었습니다'], '반가워 두 팔을 번쩍 든 표정', '종이 좌우로 흔들리는 동작',
    (b, p) => [`기다리시던 ${josa(p, '이', '가')} 다시 들어왔어요. 지금 바로 주문하실 수 있어요.`, `기다려 주신 ${josa(p, '이', '가')} 재입고되었습니다. 지금 바로 주문하실 수 있습니다.`]],
  ['11', '첫 구매 환영', 'gift', ['만나서 반가워요', '첫 구매를 환영합니다'], '손을 흔들며 반기는 표정', '선물 상자 리본이 스르르 풀리는 동작',
    b => [`${josa(b, '과', '와')} 처음 만나 주셔서 반가워요. 궁금한 점은 언제든 편하게 물어봐 주세요.`, `${b}의 첫 구매를 진심으로 환영합니다. 궁금하신 점은 언제든 편하게 문의해 주세요.`]],
  ['12', '단골 감사', 'crown', ['늘 찾아 주셔서 감사해요', '항상 찾아 주셔서 감사합니다'], '눈웃음 짓는 다정한 표정', '하트를 두 손으로 건네는 동작',
    b => [`늘 ${josa(b, '을', '를')} 찾아 주셔서 고마워요. 앞으로도 실망시키지 않게 잘 준비할게요.`, `항상 ${josa(b, '을', '를')} 찾아 주셔서 감사합니다. 앞으로도 믿고 찾으실 수 있도록 정성껏 준비하겠습니다.`]],
]);
const SPEECH_LABEL = Object.freeze({friendly: '친근한 해요체', polite: '정중한 합니다체'});
function stickerColors(pal) {
  const bg = luminance(pal.primary) <= 0.25 ? pal.primary : luminance(pal.ink) <= 0.25 ? pal.ink : '#1F2A37';
  const ac = contrast(pal.accent, bg) >= 2.2 ? pal.accent : contrast(pal.surface, bg) >= 2.2 ? pal.surface : '#F5C451';
  return {bg, fg: '#FFFFFF', ac};
}
function buildStickers(inp, mat) {
  const s = inp.stickers;
  const pal = mat.palette;
  const dp = docPalette(pal);
  const k = s.speechStyle === 'polite' ? 1 : 0;
  const col = stickerColors(pal);
  const items = STICKER_ROWS.map(([no, situation, icon, badges, expression, motionCue, reply]) => {
    const badgeText = badges[k];
    const iconSvg = svgOpen('0 0 96 96', '96', '96', `${situation} 스티커`)
      + `<rect x="2" y="2" width="92" height="92" rx="26" fill="#FFFFFF"></rect><rect x="8" y="8" width="80" height="80" rx="22" fill="${col.bg}"></rect>${ICONS[icon](col.fg, col.ac)}</svg>`;
    const prompt = `${s.characterName}, ${expression}, ${josa(motionCue, '을', '를')} 2초 동안 반복하는 루프, 말풍선 배지에 "${badgeText}" 손글씨, 두꺼운 흰 테두리 스티커 일러스트, `
      + `투명 배경 PNG 512x512와 같은 동작의 루프 GIF, 브랜드 색 ${pal.primary}와 포인트 색 ${pal.accent}, ${mat.mood} 분위기`;
    return {no, situation, badgeText, replyText: reply(mat.brandName, mat.product)[k], expression, motionCue, prompt, iconSvg};
  });
  const speech = SPEECH_LABEL[s.speechStyle] || SPEECH_LABEL.friendly;
  const raw = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(mat.brandName)} CS 스티커 12종</title><style>
*{box-sizing:border-box}
body{margin:0;background:${dp.surface};color:${dp.ink};${PAGE_FONT(mat)};line-height:1.6;word-break:keep-all}
.w{max-width:900px;margin:0 auto;padding:28px 24px 36px}
.kicker{margin:0;font-size:12px;letter-spacing:.12em;color:${dp.secondary}}
h1{margin:6px 0 0;${HEAD_FONT(mat)};font-size:26px;color:${dp.primary}}
.sub{margin:6px 0 0;font-size:14px;color:${dp.secondary}}
.board{margin:22px 0 8px;padding:22px;border:1px solid #D9D6CF;border-radius:12px;background-color:#FFFFFF;background-image:linear-gradient(45deg,#EDEDF0 25%,transparent 25%),linear-gradient(-45deg,#EDEDF0 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#EDEDF0 75%),linear-gradient(-45deg,transparent 75%,#EDEDF0 75%);background-size:24px 24px;background-position:0 0,0 12px,12px -12px,-12px 0}
.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:18px 14px;margin:0;padding:0;list-style:none}
.tile{display:flex;flex-direction:column;align-items:center;text-align:center}
.tile svg{width:96px;height:96px;display:block;filter:drop-shadow(0 2px 3px rgba(0,0,0,.16))}
.badge{margin:8px 0 0;padding:4px 12px;border-radius:999px;background:#FFFFFF;border:1.5px solid ${dp.primary};font-size:13px;font-weight:700;color:${dp.primary}}
.sit{margin:4px 0 0;font-size:12px;color:${dp.secondary}}
.sit b{font-variant-numeric:tabular-nums;margin-right:4px}
h2{font-size:15px;margin:26px 0 8px;color:${dp.primary}}
table{width:100%;border-collapse:collapse;background:#FFFFFF}
th,td{border:1px solid #D9D6CF;padding:9px 11px;text-align:left;font-size:13.5px;vertical-align:top}
thead th{background:${dp.surface};font-weight:600}
td.n{width:48px;font-variant-numeric:tabular-nums;color:${dp.secondary}}
td.s{white-space:nowrap}
.foot{margin-top:18px;font-size:12px;color:${dp.secondary}}
@media (max-width:720px){.grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (max-width:480px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style></head><body><main class="w">
<header><p class="kicker">CS STICKER PACK</p><h1>${esc(mat.brandName)} CS 스티커 12종</h1><p class="sub">${esc(s.characterName)}, ${esc(speech)}, 활용 채널: ${esc(s.channels)}</p></header>
<section class="board" aria-label="스티커 12종 시트"><ol class="grid">${items.map(x => `<li class="tile">${x.iconSvg}<p class="badge">${esc(x.badgeText)}</p><p class="sit"><b>${x.no}</b>${esc(x.situation)}</p></li>`).join('')}</ol></section>
<h2>상황별 CS 응대 문구</h2>
<table><thead><tr><th scope="col">번호</th><th scope="col">상황</th><th scope="col">스티커 문구</th><th scope="col">응대 문구</th></tr></thead><tbody>${items.map(x => `<tr><td class="n">${x.no}</td><td class="s">${esc(x.situation)}</td><td>${esc(x.badgeText)}</td><td>${esc(x.replyText)}</td></tr>`).join('')}</tbody></table>
<p class="foot">투명 배경 PNG와 루프 GIF는 함께 저장하는 제작팩 JSON의 프롬프트로 만듭니다. 바둑판 무늬는 투명한 자리를 뜻합니다.</p>
</main></body></html>`;
  const html = H.sanitizeHomepageHtml(raw, {tidy: true});
  const copyAll = [`${mat.brandName} CS 응대 문구 12종 (${speech})`, '', ...items.flatMap(x => [`${x.no} ${x.situation} [${x.badgeText}]`, x.replyText, ''])].join('\n').trim();
  return {items, html, copyAll, speechStyle: s.speechStyle, speechLabel: speech, colors: col};
}

/* ── 8. 광고 표시 키트 ── */
/* 가상인물 표시는 인물이 나오는 동안 얼굴 가까이에 계속 띄운다. 끝 장면에 한 번만 넣는 방식은 권하지 않는다.
 * 기준과 근거: docs/마케팅/PULSE_AI모델_캐스팅_20260930/README.md 「가상인물 표시 안내」(disclosure-20261225). 메뉴 이름이 바뀌면 거기부터 고친다 */
const SCREEN_BADGE = 'AI 가상인물';
const CAPTION_NOTICE = 'AI를 기반으로 생성된 가상인물이 포함된 게시물입니다. 이 콘텐츠는 광고입니다.';
const DISCLOSURE_LABEL = Object.freeze({minimal: '작은 글자', standard: '기본 이름표', detailed: '큰 이름표'});
const DISCLOSURE_LINE = Object.freeze({screen: '화면에 띄우는 표시', caption: '캡션과 설명란 첫 줄', detail: '상세페이지 모델 옆 문구'});
/* 언제 어디에 두는지(SCREEN_PLACE, DETAIL_PLACE)는 형식과 상관없이 같고, 어떤 모습인지(SCREEN_HINT)만 형식마다 다르다 */
const SCREEN_PLACE = '가상인물이 나오는 동안 얼굴 가까운 자리에 계속 띄우고, 프로필과 단추, 캡션이 겹치는 자리는 피합니다.';
const DETAIL_PLACE = '모델 이미지 안에 「AI 가상인물」 표시를 넣고, 이미지 바로 옆에 안내 문구를 함께 붙입니다.';
const SCREEN_HINT = Object.freeze({
  minimal: '짙은 그림자를 받친 흰 글자로 「AI 가상인물」을 휴대폰에서도 바로 읽히는 크기로 띄웁니다.',
  standard: '짙은 바탕을 깐 이름표로 「AI 가상인물」을 휴대폰에서 한눈에 읽히는 크기로 띄워 어떤 배경에서도 잘 보이게 합니다.',
  detailed: '짙은 바탕을 깐 「AI 가상인물」 이름표를 휴대폰에서도 단번에 알아볼 만큼 넉넉한 크기로 띄워 어떤 배경에서도 또렷하게 보이게 합니다.',
});
const DISCLOSURE_FOOT = '이 점검표는 광고 등록을 준비할 때 참고하는 실무 기준이며 법률 자문을 대신하지 않습니다. 광고를 올리기 직전에 각 매체의 최신 정책을 한 번 더 확인하시기 바랍니다.';
/* 매체별로 올리기 전에 보는 항목(네이버 다섯, 나머지 넷). 식품과 화장품 점검을 켜면 그 매체의 한 항목과 모든 매체에 같은 한 항목(EXPERT_RULE)을 더한다.
 * 확인한 메뉴 이름과 규정만 적고, 권고를 의무로 적지 않는다 */
const EXPERT_RULE = '식품과 화장품 광고에서는 AI라고 표시해도 금지되므로, 의사, 약사, 교수 같은 전문가가 추천하는 것으로 오인하게 하는 차림과 대사는 뺍니다.';
const COMPLIANCE_MEDIA = Object.freeze([
  {key: 'meta', label: '메타 인스타그램', match: /메타|인스타|페이스북|릴스|meta|instagram|facebook|reels/i, items: [
    '프로필과 단추, 캡션을 피해 인물이 나오는 동안 가까운 자리에 배경과 구분되는 색으로 「AI 가상인물」을 표시합니다.',
    '일반 게시물과 릴스는 인스타그램 앱에서 「AI 레이블 추가」를 켜고, 광고는 광고 관리자에 AI 사용 항목이 나오면 체크합니다.',
    '가상인물이 직접 써 본 듯한 대사와 자막 대신 확인된 제품 사실로 소개합니다.',
    '사용 전후 비교나 신체 특정 부위를 강조한 컷은 외모와 건강 관련 광고 정책에 걸리기 쉬우니 피합니다.'],
  health: '치료, 완치, 즉시 효과처럼 효능을 단정하는 말은 쓰지 않고, 기능성 표현은 인정받은 범위 안에서만 씁니다.'},
  {key: 'naver', label: '네이버 스마트스토어', match: /네이버|스마트\s?스토어|naver/i, items: [
    'AI로 만든 대표 이미지 안에 AI 활용 문구나 아이콘은 넣고, 가격, 배송, 홍보 문구는 뺍니다.',
    '상세페이지 맨 아래가 아니라 모델 이미지나 영상 안, 또는 바로 옆에 「AI 가상인물」 표시를 넣습니다.',
    '의료기기, 건강기능식품, 유아식품, 신선식품, 의약외품은 AI 이미지를 쓸 수 있는지 먼저 확인합니다.',
    'AI 표시를 했더라도 상품 종류와 상관없이, 의사나 약사 같은 전문가로 오인할 수 있는 가상인물 이미지와 직접 써 본 것처럼 적은 문구는 상품 페이지에서 뺍니다.',
    '최고, 최초, 1위 같은 표현은 객관적 근거 자료가 있을 때만 쓰고, 근거의 출처를 함께 적습니다.'],
  health: '기능성 화장품과 건강기능식품은 인정받은 기능성 문구만 쓰고, 표시광고 사전 심의가 필요한지 등록 전에 확인합니다.'},
  {key: 'youtube', label: '유튜브 쇼츠', match: /유튜브|쇼츠|youtube|shorts/i, items: [
    '아래쪽 제목과 오른쪽 단추를 피해 인물이 나오는 동안 가까운 자리에 배경과 구분되는 색으로 「AI 가상인물」을 표시합니다.',
    '유튜브 스튜디오에서 영상을 올릴 때 「속성」의 「AI 사용」에서 「예」를 고릅니다.',
    '영상 대사와 자막에서 가상인물이 직접 써 본 듯한 표현은 빼고, 확인된 제품 사실로 소개합니다.',
    '광고비를 받거나 협찬이 들어간 영상이면 세부정보에서 유료 프로모션 표시를 켭니다.'],
  health: '가상인물의 사용 전후 모습을 실제 효과처럼 보여 주지 않습니다.'},
  {key: 'coupang', label: '쿠팡 로켓', match: /쿠팡|로켓|coupang/i, items: [
    '대표 이미지는 글자와 로고를 얹지 않은 흰 배경 상품 사진으로 두고, 의류처럼 모델 착용이 되는 카테고리는 따로 확인합니다.',
    '추가 이미지와 상세페이지의 모델 컷 안이나 바로 옆에 「AI 가상인물」 표시를 넣습니다.',
    '가상인물이 직접 써 본 것처럼 적은 문장은 상세 문구에서 뺍니다.',
    '상세 설명의 효능, 수치, 인증 표기는 실제 시험 성적서와 인증서 내용에 똑같이 맞춥니다.'],
  health: '질병 치료처럼 의약품으로 오인될 효능 표현은 빼고, 효능과 함량, 인증 표기는 시험 성적서와 인증서 원본으로 확인한 뒤 올립니다.'},
]);
/* 「릴스 없이 쇼츠만」, 「네이버, 쿠팡은 제외」, 「no Reels」처럼 빼겠다고 적은 매체는 집행할 매체로 세지 않는다.
 * 빼는 말에 바로 이어진 이름만 걷어 내므로 「인스타 피드만, 릴스 제외」에서는 메타가 남는다 */
const MEDIA_NAME = '(?:메타|인스타(?:그램)?|페이스북|릴스|네이버|스마트\\s?스토어|유튜브|쇼츠|쿠팡|로켓(?:배송|그로스|프레시)?|meta|instagram|facebook|reels|naver|youtube|shorts|coupang)';
const MEDIA_CHAIN = `${MEDIA_NAME}(?:\\s*(?:${MEDIA_NAME}|피드|스토리|쇼핑|라이브|광고|영상|상품|상세(?:페이지)?|배너|채널|와|과|랑|및|하고|or|and|&))*`;
const MEDIA_DROP = '(?:없(?:이|음|고|는)|제외(?!\\s*없)|미집행|미진행|보류|중단(?!\\s*배너)|취소|말고|빼(?:고|기|는|요)|뺀|뺌|안\\s?(?:함|해|하|씀|써|쓰|올)|(?:하|쓰|올리)지\\s?않)';
const DROPPED_MEDIA = new RegExp(`${MEDIA_CHAIN}(?:은|는|이|가|을|를|도|만|에는|에)?\\s*(?:(?:집행|진행|게시|운영|계획|예정)(?:은|는|을|를|이|도)?\\s*)?${MEDIA_DROP}`
  + `|\\b(?:no|not|without|except(?:\\s+for)?|excluding)\\s+${MEDIA_CHAIN}|제외[^,/():]{0,6}:[^/()]*`, 'gi');
const plannedMedia = text => String(text || '').replace(DROPPED_MEDIA, ' ');
/* 표시 위치 그림의 사람과 앱 단추, 상품. 꾸밈 도형이라 화면 읽기에서는 뺀다 */
const SHOT_PERSON = '<path fill="#17181B" d="M58 184C52 150 55 98 90 98C125 98 128 150 122 184C122 192 104 196 90 196C76 196 58 192 58 184Z"/><path fill="#FFFFFF" fill-opacity=".3" d="M14 320C14 238 42 202 77 193C82 201 98 201 103 193C138 202 166 238 166 320Z"/>'
  + '<path fill="#CDB6A4" d="M80 150H100V184C100 196 80 196 80 184Z"/><path fill="#E6D2C2" d="M70 132C70 116 78 109 90 109C102 109 110 116 110 132C110 149 101 163 90 163C79 163 70 149 70 132Z"/>'
  + '<path fill="#17181B" d="M67 140C64 114 76 103 92 103C107 103 115 115 113 140C110 128 106 121 99 116C92 125 78 129 67 140Z"/>';
const SHOT_VIDEO = '<svg viewBox="0 0 180 320" aria-hidden="true">' + SHOT_PERSON
  + '<g fill="none" stroke="#FFFFFF" stroke-opacity=".72" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M160 236C154 231 152 228 152 224.5C152 219.5 158 218.5 160 222.5C162 218.5 168 219.5 168 224.5C168 228 166 231 160 236Z"/>'
  + '<path d="M152 250H168V262H161L156 266V262H152Z"/><path d="M152 285L168 279L163 293L160 287Z"/></g>'
  + '<g fill="#FFFFFF" fill-opacity=".5"><rect x="12" y="272" width="13" height="13" rx="4"/><rect x="30" y="276" width="44" height="5" rx="2.5"/><rect x="12" y="293" width="96" height="4.5" rx="2.2"/><rect x="12" y="302" width="66" height="4.5" rx="2.2"/></g></svg>';
const SHOT_DETAIL = accent => '<svg viewBox="0 0 320 320" aria-hidden="true"><g transform="translate(-14 -122) scale(1.42)">' + SHOT_PERSON + '</g>'
  + '<path fill="#000000" fill-opacity=".2" d="M0 292H320V320H0Z"/><g stroke="#FFFFFF" stroke-opacity=".45" stroke-width="1.5"><path fill="' + accent + '" d="M240 214H284V286C284 290 281 292 277 292H247C243 292 240 290 240 286Z"/><path fill="' + accent + '" d="M249 199H275V211H249Z"/></g><path fill="#FFFFFF" fill-opacity=".9" d="M248 236H276V262H248Z"/></svg>';
/* 「 」로 묶은 메뉴 이름과 바로 붙는 조사가 두 줄로 갈라지지 않게 묶는다 */
const keepNames = s => esc(s).replace(/「[^」]{1,24}」[가-힣]{0,3}/g, m => `<span class="k">${m}</span>`);
/* 인쇄 글자를 줄이기 시작하는 글 길이(상호는 두 배로 센다). 첫 쪽이 다 차기 세 줄쯤 앞이고, 큰 이름표는 상호와 활용 범위가 문구에도 들어가 먼저 찬다 */
const LONG_COPY = Object.freeze({minimal: 240, standard: 160, detailed: 80});
function buildCompliance(inp, mat) {
  const c = inp.compliance;
  const dp = docPalette(mat.palette);
  const brand = c.brandName;
  const style = DISCLOSURE_STYLES.includes(c.disclosureStyle) ? c.disclosureStyle : 'minimal';
  const styleLabel = DISCLOSURE_LABEL[style];
  const sameBrand = String(inp.certificate?.brandName || '').trim().toLowerCase() === String(brand || '').trim().toLowerCase();
  const simChecked = inp.certificate?.similarityChecked === true && sameBrand;
  const screenBadge = SCREEN_BADGE, captionNotice = CAPTION_NOTICE;
  /* 상세페이지에 붙이는 문구. 첫 문장은 그림 속 이미지 바로 아래에도 보여 준다 */
  const [noticeLead, noticeRest] = style === 'minimal' ? ['이 이미지는 AI로 만들었으며, 모델은 가상인물입니다.', '제품을 사용하는 모습은 연출된 장면입니다.']
    : style === 'standard' ? ['모델 이미지와 광고 영상에는 AI로 만든 가상인물이 등장합니다.', '실제 인물이 아니며, 제품을 사용하는 모습은 연출된 장면입니다. 상품 구성과 사용법은 상세 설명을 기준으로 합니다.']
      : [`[AI 생성물 안내] ${josa(brand, '은', '는')} ${c.aiUsageScope}에 생성형 AI를 활용했습니다.`,
        `등장하는 모델은 실존 인물이 아닌 가상인물입니다.${simChecked ? ' 특정 실존 인물과 혼동되지 않도록 사전 유사도 점검을 마쳤습니다.' : ''} ` + '제품을 사용하는 모습은 연출된 장면이며, 상품의 색상과 질감은 화면 설정에 따라 실제와 조금 다를 수 있습니다. 상품 구성과 사용법은 상세 설명과 표시 사항을 기준으로 합니다. 궁금한 점은 고객센터로 문의해 주세요.'];
  const detailNotice = `${noticeLead} ${noticeRest}`;
  const planned = plannedMedia(c.adChannels);
  /* 글이 길어 첫 쪽을 넘을 때만 인쇄 글자와 그림을 한 단계 줄인다 */
  const long = brand.length * 2 + c.adChannels.length + c.aiUsageScope.length > LONG_COPY[style];
  const checklists = COMPLIANCE_MEDIA.map(m => ({key: m.key, label: m.label, inUse: m.match.test(planned), items: [...m.items, ...(c.hasHealthClaim ? [m.health, EXPERT_RULE] : [])]}));
  const raw = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(brand)} 광고 표시 키트</title><style>
*{box-sizing:border-box}
body{margin:0;background:${dp.surface};color:${dp.ink};${PAGE_FONT(mat)};line-height:1.6;word-break:keep-all;overflow-wrap:anywhere}
.doc{max-width:860px;margin:24px auto;background:#FFFFFF;border:1px solid #D9D6CF;padding:44px 48px}
.top{display:flex;justify-content:space-between;align-items:flex-end;gap:24px;border-bottom:1px solid ${dp.primary};padding-bottom:16px}
.top>div{min-width:0}
.kicker{margin:0;font-size:12px;letter-spacing:.12em;color:${dp.secondary}}
h1{margin:6px 0 0;${HEAD_FONT(mat)};font-size:26px;color:${dp.primary}}
.sub{margin:6px 0 0;font-size:13.5px;color:${dp.secondary}}
.no{margin:0;font-size:13px;text-align:right;color:${dp.secondary};white-space:nowrap}
.no b{display:block;font-size:16px;color:${dp.ink}}
h2{font-size:15px;margin:30px 0 8px;color:${dp.primary}}
.hint{margin:0;font-size:13px;color:${dp.secondary}}
.k{white-space:nowrap}
.shots{display:grid;grid-template-columns:282fr 456fr;gap:24px;align-items:start;margin-top:16px}
.shot{margin:0}
.shot figcaption{margin:10px 0 0;font-size:13px}
.frame{position:relative;overflow:hidden}
.frame svg{display:block;width:100%;height:100%}
.v{aspect-ratio:9/16;border-radius:8px;background:radial-gradient(74% 42% at 50% 40%,rgba(255,255,255,.3),rgba(255,255,255,0)),linear-gradient(180deg,${dp.primary} 0%,#0B0B0D 100%)}
.page{border:1px solid #D9D6CF;border-radius:8px;overflow:hidden}
.d{aspect-ratio:1/1;background:radial-gradient(62% 56% at 36% 36%,rgba(255,255,255,.28),rgba(255,255,255,0)),linear-gradient(180deg,${dp.secondary} 0%,${dp.primary} 100%)}
.lead{margin:0;padding:11px 14px;font-size:12.5px}
.zone{position:absolute;left:0;right:0;bottom:0;height:35%;margin:0;padding:7px 22% 7px 12px;border-top:1px dashed rgba(255,255,255,.5);background:rgba(255,255,255,.07);color:#FFFFFF;font-size:11px;line-height:1.4;text-shadow:0 1px 3px rgba(0,0,0,.9)}
.mark{position:absolute;margin:0;color:#FFFFFF;font-weight:600;line-height:1.35;white-space:nowrap}
.v .mark{left:7%;bottom:71%;font-size:12px}
.d .mark{left:56%;top:24%;font-size:14px}
.s-minimal .mark{text-shadow:0 1px 3px rgba(0,0,0,.9),0 0 1px rgba(0,0,0,.9)}
.s-standard .mark{padding:3px 8px;border-radius:3px;background:rgba(10,10,12,.82)}
.s-detailed .mark{padding:5px 11px;border-radius:3px;background:rgba(10,10,12,.88);font-size:15.5px}
.s-detailed .d .mark{font-size:19px}
.lines{margin:0;border-top:1px solid #D9D6CF}
.lines div{display:grid;grid-template-columns:172px 1fr;gap:16px;padding:12px 0;border-bottom:1px solid #D9D6CF;break-inside:avoid}
.lines dt{font-size:12.5px;color:${dp.secondary}}
.lines dd{margin:0;font-size:13.5px}
.media{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.m{border:1px solid #D9D6CF;border-radius:8px;padding:14px 16px}
.m.on{border-color:${dp.primary}}
.m h3{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 8px;font-size:14px;color:${dp.primary}}
.tag{flex:none;font-size:11px;font-weight:600;white-space:nowrap;padding:2px 8px;border-radius:3px;background:${dp.primary};color:${dp.onPrimary}}
.m ul{margin:0;padding:0;list-style:none}
.m li{position:relative;padding:6px 0 6px 24px;font-size:13px;border-top:1px solid #EEECE7}
.m li:first-child{border-top:0}
.m li::before{content:"";position:absolute;left:0;top:10px;width:13px;height:13px;border:1.5px solid ${dp.secondary};border-radius:3px}
.foot{margin-top:24px;font-size:12px;color:${dp.secondary}}
@media (max-width:640px){.media,.shots{grid-template-columns:1fr}.shot .v{max-width:282px}.lines div{grid-template-columns:1fr;gap:2px}.doc{padding:28px 22px}.top{display:block}.no{margin-top:12px;text-align:left}}
@media (max-width:360px){.s-detailed .d .mark{font-size:15px}}
@media print{body{background:#FFFFFF;line-height:1.45}.doc{margin:0;border:0;max-width:none;padding:0}.m,.shots{break-inside:avoid}.frame,.tag,.mark,.zone{print-color-adjust:exact;-webkit-print-color-adjust:exact}.shots{width:70%;margin-top:12px}.s-detailed .d .mark{font-size:16px}.check{break-inside:avoid}h2{margin-top:18px;break-after:avoid}.lines div{padding:7px 0}.m{padding:11px 14px}.m li{padding:4px 0 4px 21px;font-size:11.5px}.m li::before{top:6px}.foot{margin-top:14px;break-before:avoid}
.long h1{font-size:19px}.long .sub{margin-top:4px;font-size:11px;line-height:1.4}.long .no{font-size:11.5px}.long .no b{font-size:13px}.long .shots{width:62%}.long .d .mark{font-size:14px}.long .shot figcaption{margin-top:7px;font-size:11.5px}.long .lead{padding:8px 11px;font-size:10.5px;line-height:1.4}.long .lines dd{font-size:12px}}
@page{size:A4;margin:16mm}
</style></head><body><main class="doc${long ? ' long' : ''}">
<header class="top"><div><p class="kicker">VIRTUAL MODEL DISCLOSURE</p><h1>${esc(brand)} 광고 표시 키트</h1><p class="sub">집행 매체: ${esc(c.adChannels)}</p><p class="sub">AI 활용 범위: ${esc(c.aiUsageScope)}</p></div><p class="no">표시 형식<b>${esc(styleLabel)}</b></p></header>
<h2>화면 표시 위치 안내</h2>
<p class="hint">${keepNames(SCREEN_HINT[style])}</p>
<div class="shots s-${style}">
<figure class="shot"><div class="frame v">${SHOT_VIDEO}<p class="zone">단추와 캡션이 겹치는 자리</p><p class="mark">${esc(screenBadge)}</p></div><figcaption>${keepNames(SCREEN_PLACE)}</figcaption></figure>
<figure class="shot"><div class="page"><div class="frame d">${SHOT_DETAIL(dp.accent)}<p class="mark">${esc(screenBadge)}</p></div><p class="lead">${esc(noticeLead)}</p></div><figcaption>${keepNames(DETAIL_PLACE)}</figcaption></figure>
</div>
<h2>그대로 붙여 넣는 표시 문구</h2>
<dl class="lines"><div><dt>${DISCLOSURE_LINE.screen}</dt><dd>${esc(screenBadge)}</dd></div><div><dt>${DISCLOSURE_LINE.caption}</dt><dd>${esc(captionNotice)}</dd></div><div><dt>${DISCLOSURE_LINE.detail}</dt><dd>${esc(detailNotice)}</dd></div></dl>
<section class="check"><h2>올리기 전 매체별 점검표</h2>
<div class="media">${checklists.map(m => `<section class="m${m.inUse ? ' on' : ''}"><h3>${esc(m.label)}${m.inUse ? '<span class="tag">집행 예정</span>' : ''}</h3><ul>${m.items.map(x => `<li>${keepNames(x)}</li>`).join('')}</ul></section>`).join('')}</div>
<p class="foot">${DISCLOSURE_FOOT}</p></section>
</main></body></html>`;
  const html = H.sanitizeHomepageHtml(raw, {tidy: true});
  const summary = [`${brand} 광고 표시 키트`, `표시 형식: ${styleLabel}`, '', `${DISCLOSURE_LINE.screen}: ${screenBadge}`, SCREEN_PLACE, SCREEN_HINT[style], '', `${DISCLOSURE_LINE.caption}: ${captionNotice}`, '', `${DISCLOSURE_LINE.detail}: ${detailNotice}`, DETAIL_PLACE, '',
    ...checklists.flatMap(m => [`[${m.label}]${m.inUse ? ' 집행 예정' : ''}`, ...m.items.map(x => `- ${x}`), '']), DISCLOSURE_FOOT].join('\n');
  return {screenBadge, screenPlace: SCREEN_PLACE, screenHint: SCREEN_HINT[style], captionNotice, detailNotice, style, styleLabel, checklists, html, summary, healthIncluded: c.hasHealthClaim === true};
}

/* ── 9. 다국어 해외몰 ── */
/* 브랜드 이름의 로마자 표기(국어의 로마자 표기법 기본값, 받침 이어 읽기는 하지 않는다) */
const RR_INIT = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
const RR_VOWEL = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
const RR_FINAL = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'];
const HAS_HANGUL = /[가-힣ㄱ-ㅎㅏ-ㅣ]/;
function romanize(text) {
  const raw = String(text || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!raw) return '';
  // 이미 확정된 라틴 문자 브랜드 표기(예: café de lune, d'Alba)는 악센트와 대소문자를 그대로 지킨다
  if (!HAS_HANGUL.test(raw) && /\p{Script=Latin}/u.test(raw) && !/[^\p{Script=Latin}\p{M}0-9\s&+.'()-]/u.test(raw)) {
    const kept = [...raw].filter(ch => /[\p{Script=Latin}\p{M}0-9\s&+.'-]/u.test(ch)).join('').replace(/\s+/g, ' ').trim();
    return /\p{Script=Latin}/u.test(kept) ? kept.slice(0, 60).trim() : '';
  }
  // 괄호 병기(예: 솔리오(SOLIO))는 단어 경계로 나누고, 한자와 가나가 빠진 뒤 숫자와 기호만 남은 값은 빈 문자열로 돌려 원문 폴백을 지킨다
  const words = raw.replace(/[()[\]{}]+/g, ' ').trim().split(/\s+/).map(w => {
    let out = '';
    let hadHangul = false;
    for (const ch of w) {
      const c = ch.codePointAt(0);
      if (c >= 0xac00 && c <= 0xd7a3) {
        hadHangul = true;
        const i = c - 0xac00;
        out += RR_INIT[Math.floor(i / 588)] + RR_VOWEL[Math.floor((i % 588) / 28)] + RR_FINAL[i % 28];
      } else if (/[\p{Script=Latin}\p{M}0-9&+.'-]/u.test(ch)) {
        out += ch;
      }
    }
    out = out.replace(/lr/g, 'll');
    return hadHangul && /^[a-z]/.test(out) ? out[0].toUpperCase() + out.slice(1) : out;
  }).filter(Boolean);
  const res = words.join(' ').slice(0, 60).trim();
  return /\p{Script=Latin}/u.test(res) ? res : '';
}
/* 상품 이름에서 고른 품목 낱말(영, 일, 중). 긴 복합어를 먼저 매칭해 아이스크림이 화장품 크림으로 오인되지 않게 한다 */
const LOC_NOUNS = Object.freeze([
  ['아이스크림', 'ice cream', 'アイスクリーム', '冰淇淋'], ['젤라토', 'gelato', 'ジェラート', '意式冰淇淋'],
  ['크림치즈', 'cream cheese', 'クリームチーズ', '奶油奶酪'], ['생크림', 'whipped cream', '生クリーム', '鲜奶油'],
  ['슈크림', 'cream puff', 'シュークリーム', '泡芙'], ['크림빵', 'cream bread', 'クリームパン', '奶油面包'],
  ['컵케이크', 'cupcake', 'カップケーキ', '纸杯蛋糕'], ['머그컵', 'mug', 'マグカップ', '马克杯'],
  ['핸드크림', 'hand cream', 'ハンドクリーム', '护手霜'], ['바디크림', 'body cream', 'ボディクリーム', '身体乳霜'],
  ['아이크림', 'eye cream', 'アイクリーム', '眼霜'], ['수분크림', 'moisturizing cream', '保湿クリーム', '保湿面霜'],
  ['선크림', 'sunscreen', '日焼け止め', '防晒霜'], ['마스크팩', 'sheet mask', 'シートマスク', '面膜'], ['클렌징', 'cleanser', 'クレンジング', '洁面产品'], ['클렌저', 'cleanser', 'クレンジング', '洁面产品'],
  ['앰플', 'ampoule', 'アンプル', '安瓶精华'], ['세럼', 'serum', '美容液', '精华液'], ['에센스', 'essence', 'エッセンス', '精华水'], ['토너', 'toner', '化粧水', '爽肤水'], ['크림', 'cream', 'クリーム', '面霜'],
  ['립스틱', 'lipstick', 'リップスティック', '口红'], ['틴트', 'lip tint', 'リップティント', '唇釉'], ['샴푸', 'shampoo', 'シャンプー', '洗发水'], ['비누', 'soap', '石けん', '香皂'], ['향수', 'perfume', '香水', '香水'],
  ['향초', 'candle', 'キャンドル', '香薰蜡烛'], ['캔들', 'candle', 'キャンドル', '香薰蜡烛'], ['디퓨저', 'diffuser', 'ディフューザー', '香薰扩香器'],
  ['머그', 'mug', 'マグカップ', '马克杯'], ['텀블러', 'tumbler', 'タンブラー', '随行杯'], ['접시', 'plate', 'プレート皿', '盘子'], ['그릇', 'bowl', 'うつわ', '碗'], ['도자기', 'ceramics', '陶器', '陶瓷器皿'],
  ['케이크', 'cake', 'ケーキ', '蛋糕'], ['쿠키', 'cookies', 'クッキー', '曲奇'], ['초콜릿', 'chocolate', 'チョコレート', '巧克力'], ['빵', 'bread', 'パン', '面包'], ['원두', 'coffee beans', 'コーヒー豆', '咖啡豆'],
  ['커피', 'coffee', 'コーヒー', '咖啡'], ['녹차', 'green tea', '緑茶', '绿茶'], ['홍차', 'black tea', '紅茶', '红茶'], ['김치', 'kimchi', 'キムチ', '韩式泡菜'], ['소스', 'sauce', 'ソース', '酱料'],
  ['떡', 'rice cake', 'トック', '韩式年糕'], ['견과', 'nuts', 'ナッツ', '坚果'], ['영양제', 'supplement', 'サプリメント', '营养补充剂'], ['비타민', 'vitamins', 'ビタミン', '维生素'], ['유산균', 'probiotics', '乳酸菌サプリ', '益生菌'],
  ['컵', 'cup', 'カップ', '杯子'], ['티셔츠', 'T-shirt', 'Tシャツ', 'T恤'], ['셔츠', 'shirt', 'シャツ', '衬衫'], ['니트', 'knitwear', 'ニット', '针织衫'], ['원피스', 'dress', 'ワンピース', '连衣裙'],
  ['가방', 'bag', 'バッグ', '包包'], ['지갑', 'wallet', '財布', '钱包'], ['모자', 'cap', 'キャップ', '帽子'], ['양말', 'socks', 'ソックス', '袜子'], ['운동화', 'sneakers', 'スニーカー', '运动鞋'],
  ['신발', 'shoes', 'シューズ', '鞋子'], ['귀걸이', 'earrings', 'ピアス', '耳环'], ['목걸이', 'necklace', 'ネックレス', '项链'], ['반지', 'ring', 'リング', '戒指'], ['키링', 'keyring', 'キーホルダー', '钥匙扣'],
  ['인형', 'plush toy', 'ぬいぐるみ', '毛绒玩偶'], ['스티커', 'stickers', 'ステッカー', '贴纸'], ['다이어리', 'planner', '手帳', '手账本'], ['쿠션', 'cushion', 'クッション', '抱枕'],
  ['수건', 'towel', 'タオル', '毛巾'], ['타월', 'towel', 'タオル', '毛巾'], ['이불', 'bedding', '寝具', '床品'], ['반려', 'pet goods', 'ペット用品', '宠物用品'],
]);
const LOC_NOUNS_SORTED = Object.freeze([...LOC_NOUNS].sort((a, b) => b[0].length - a[0].length));
const COSMETIC_CREAM_PREFIX = /(?:수분|보습|영양|탄력|진정|장벽|미백|재생|나이트|데이|톤업|시카|젤|넥|페이스|수딩|리페어|퍼밍|비비|씨씨|립)$/;
const CUP_PREFIX = /(?:머그|종이|유리|커피|에스프레소|티|캠핑|보온)$/;
function nounMatch(p, ko) {
  let idx = p.indexOf(ko);
  while (idx !== -1) {
    const before = idx > 0 ? p.slice(0, idx) : '';
    const prev = before.slice(-1);
    const attachedKo = /[가-힣]/.test(prev);
    if (ko === '크림' && attachedKo && !COSMETIC_CREAM_PREFIX.test(before)) { idx = p.indexOf(ko, idx + 1); continue; }
    if (ko === '컵' && attachedKo && !CUP_PREFIX.test(before)) { idx = p.indexOf(ko, idx + 1); continue; }
    return true;
  }
  return false;
}
function nounOf(product) {
  const p = String(product || '');
  const hit = LOC_NOUNS_SORTED.find(([ko]) => nounMatch(p, ko));
  return hit ? {en: hit[1], ja: hit[2], zh: hit[3], matched: true} : {en: 'signature item', ja: '看板アイテム', zh: '人气单品', matched: false};
}
const titleCase = s => String(s).split(' ').map(w => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');
const LOC_META = Object.freeze({
  en: {label: '영어 Amazon', market: 'Amazon US'},
  ja: {label: '일본어 Qoo10', market: 'Qoo10 Japan'},
  zh: {label: '중국어 Xiaohongshu', market: 'Xiaohongshu'},
});
const LOC_FIELDS = Object.freeze(['hookSubtitle', 'voiceScript', 'storeTitle', 'cta']);
function localeDraft(code, brand, noun, L) {
  const benefit = L.keyBenefit;
  const offer = L.pricePoint;
  if (code === 'ja') return {
    hookSubtitle: `毎日使いたくなる、韓国生まれの${noun.ja}。`,
    voiceScript: `こんにちは、${brand}です。韓国生まれの${noun.ja}をお届けします。特長は「${benefit}」。${offer ? `ご案内中の構成は「${offer}」です。` : ''}Qoo10で今すぐチェックしてみてくださいね。`,
    storeTitle: `【${brand}】韓国ブランドの${noun.ja} 毎日使いやすい定番アイテム`,
    bullets: [`韓国ブランド${brand}がデザインした${noun.ja}です。`, `特長: ${benefit}`, `価格と特典: ${offer || '最新の価格とセット内容は商品ページでご確認ください。'}`],
    cta: '今すぐカートに入れて、使い心地を確かめてください。',
    culturalNote: '일본 큐텐은 정중한 경어체와 꼼꼼한 사용 설명을 신뢰합니다. 메가와리 같은 정기 할인 시즌에 맞춘 세트 구성을 함께 준비하고, 효능을 단정하는 표현은 일본 약기법 기준으로 피합니다.',
  };
  if (code === 'zh') return {
    hookSubtitle: `来自韩国的宝藏${noun.zh}，每天都想用！`,
    voiceScript: `大家好，这里是${brand}。这款来自韩国的${noun.zh}，核心亮点是「${benefit}」。${offer ? `参考方案：${offer}。` : ''}喜欢的话记得收藏哦。`,
    storeTitle: `${brand}｜韩国品牌${noun.zh}，日常好物分享`,
    bullets: [`韩国品牌${brand}原创设计`, `核心亮点：${benefit}`, `价格与活动：${offer || '最新价格和套装内容请以商品页面为准'}`],
    cta: '先收藏起来，下单前再看看细节吧。',
    culturalNote: '샤오홍슈는 광고 문구보다 노트처럼 편하게 쓴 글에 해시태그를 서너 개 붙이는 형식이 자연스럽습니다. 다만 직접 써 본 사람의 말로 꾸미지 말고, 확인된 제품 사실과 쓰는 상황을 담습니다. 중국 광고법은 최고, 최초 같은 극단 표현을 금지하니 쓰지 않습니다.',
  };
  const n = noun.en, N = titleCase(noun.en);
  return {
    hookSubtitle: `Meet your new everyday ${n} from Korea.`,
    voiceScript: `Hi, this is ${brand}, a brand from Korea. Our ${n} stands out for ${benefit}. ${offer ? `Current offer: ${offer}. ` : ''}Find ${brand} on Amazon today.`,
    storeTitle: `${brand} ${N}, Designed in Korea for Everyday Use`,
    bullets: [`DESIGNED IN KOREA: Created by ${brand}, a Korean brand that cares about everyday quality.`, `KEY BENEFIT: ${benefit}`,
      `CURRENT OFFER: ${offer || 'Check this page for the latest price and available sets.'}`],
    cta: `Add ${brand} to your cart today.`,
    culturalNote: '미국 아마존은 제목 앞쪽에 브랜드명과 품목을 둡니다. 근거 없는 최상급 표현(best, No.1)이나 효능 단정은 심사에서 걸리기 쉬우니 피하고, 가격과 장점은 달러 기준과 원어민 표현으로 바꿔 올립니다.',
  };
}
const LOC_LINE = Object.freeze({hook: '훅 자막', voice: '15초 대본', title: '해외몰 상품 제목', bullet: '핵심 장점', cta: '행동 유도 문구', note: '현지화 포인트'});
function buildLocalization(inp, mat, polish) {
  const L = inp.localization;
  const brand = romanize(L.brandName) || L.brandName;
  const noun = nounOf(L.heroProduct);
  const langs = LANGS.map(code => {
    const base = localeDraft(code, brand, noun, L);
    const pl = polish?.[code];
    const merged = pl ? {...base, ...Object.fromEntries(LOC_FIELDS.filter(k => pl[k]).map(k => [k, pl[k]]))} : base;
    const meta = LOC_META[code];
    const script = [`[${meta.label}] ${meta.market}`, `${LOC_LINE.hook}: ${merged.hookSubtitle}`, `${LOC_LINE.voice}: ${merged.voiceScript}`, `${LOC_LINE.title}: ${merged.storeTitle}`,
      ...merged.bullets.map((x, i) => `${LOC_LINE.bullet} ${i + 1}: ${x}`), `${LOC_LINE.cta}: ${merged.cta}`, `${LOC_LINE.note}: ${merged.culturalNote}`].join('\n');
    return {code, label: meta.label, market: meta.market, ...merged, script};
  });
  return {langs, activeLang: L.activeLang, brandLatin: brand, nounMatched: noun.matched,
    brief: {brandName: L.brandName, heroProduct: L.heroProduct, keyBenefit: L.keyBenefit, pricePoint: L.pricePoint}, polished: !!polish};
}

/* ── 10. 운영 룰북 ── */
const SWATCH_ROLE = Object.freeze({primary: '대표색', secondary: '보조색', accent: '포인트색', surface: '바탕색', ink: '글자색'});
const splitList = s => String(s || '').split(/[,，、\n]+/).map(x => x.trim()).filter(Boolean);
const tuneCode = (who, brandName, year) => `SYNK-TUNE-${year}-${hashHex(`synk-pack-tune:${who.subjectHash}:${brandName}`).slice(0, 6).toUpperCase()}`;
function buildRulebook(inp, mat, who, at) {
  const r = inp.rulebook;
  const pal = mat.palette;
  const dp = docPalette(pal);
  const kst = new Date(at + 9 * 3600_000);
  const date = kst.toISOString().slice(0, 10).replace(/-/g, '.');
  const doList = [...splitList(r.allowedAngles).slice(0, 2).map(x => `${josa(x, '을', '를')} 기본으로 합니다.`),
    `배경이나 소품 한 곳에는 브랜드 색 ${pal.primary} 또는 ${josa(pal.accent, '을', '를')} 넣습니다.`,
    `새 컷은 트리거 낱말 ${josa(inp.presets.loraTrigger, '과', '와')} 촬영 프리셋 번호로 시작해 같은 얼굴을 지킵니다.`,
    '완성본은 넘기기 전에 얼굴, 손가락 수, 제품 라벨을 한 번 더 확인합니다.'].slice(0, 4);
  const userDont = splitList(r.forbiddenLook).map(x => `${josa(x, '은', '는')} 피합니다.`);
  const fallbackDont = ['다른 브랜드 로고나 상표가 보이는 컷은 피합니다.', '얼굴 비율이 바뀌는 과한 보정과 필터는 피합니다.', '모델이 실제 사용 후기를 말하는 것처럼 꾸미지 않습니다.'];
  const dontList = userDont.length >= 4 ? userDont : [...userDont, ...fallbackDont].slice(0, 4);
  const steps = ['룰북과 촬영 프리셋 JSON, 전속 IP 보증서를 함께 넘깁니다.', '첫 시안 3컷을 먼저 받아 Do와 Don\'t 기준으로 확인합니다.', '최종본은 자막 기준과 AI 표시 문구를 확인한 뒤 게시합니다.'];
  const voucherCode = r.tuningIncluded ? tuneCode(who, r.brandName, kst.getUTCFullYear()) : null;
  const voucherText = '첫 광고 집행일로부터 30일 안에 노출, 클릭, 3초 시청 데이터를 보내 주시면 촬영 프리셋과 첫 3초 훅 1세트를 한 번 무료로 보정해 드립니다.';
  const voucher = voucherCode
    ? `<section class="vc" aria-label="무료 튜닝 보장권"><p class="vc-k">TUNING VOUCHER</p><h2 class="vc-t">30일 데이터 피드백 1회 무료 튜닝 보장권</h2><p class="vc-code">${esc(voucherCode)}</p>`
      + `<p class="vc-d">${esc(voucherText)}</p><p class="vc-m">대상: ${esc(r.brandName)}, ${esc(r.modelName)} / 발행일: ${esc(date)} / 사용: 1회</p></section>`
    : '<p class="novc">이번 룰북에는 무료 튜닝 보장권이 포함되어 있지 않습니다.</p>';
  const raw = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(r.brandName)} 브랜드 모델 운영 룰북</title><style>
*{box-sizing:border-box}
body{margin:0;background:${dp.surface};color:${dp.ink};${PAGE_FONT(mat)};line-height:1.6;word-break:keep-all}
.doc{max-width:860px;margin:24px auto;background:#FFFFFF;border:1px solid #D9D6CF;padding:44px 48px}
.top{display:flex;justify-content:space-between;align-items:flex-end;gap:24px;border-bottom:2px solid ${dp.primary};padding-bottom:16px}
.kicker{margin:0;font-size:12px;letter-spacing:.12em;color:${dp.secondary}}
h1{margin:6px 0 0;${HEAD_FONT(mat)};font-size:26px;color:${dp.primary}}
.sub{margin:6px 0 0;font-size:14px;color:${dp.secondary}}
.no{margin:0;font-size:13px;text-align:right;color:${dp.secondary};white-space:nowrap}
.no b{display:block;font-size:16px;color:${dp.ink};font-variant-numeric:tabular-nums}
h2{font-size:15px;margin:26px 0 10px;color:${dp.primary}}
.sw{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin:24px 0 0}
.chip{border:1px solid #D9D6CF;border-radius:8px;overflow:hidden}
.chip span{display:block;height:44px}
.chip p{margin:0;padding:6px 8px;font-size:12px}
.chip code{display:block;font-family:"Consolas","D2Coding",monospace;font-size:12px;color:${dp.secondary}}
.dd{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:22px}
.col{border:1px solid #D9D6CF;border-radius:10px;padding:14px 16px}
.col.do{border-top:4px solid ${dp.primary}}
.col.dont{border-top:4px solid ${dp.accent}}
.col h2{margin:0;font-size:16px}
.col .cap{margin:0 0 6px;font-size:12px;color:${dp.secondary}}
.col ul{margin:0;padding:0 0 0 18px;font-size:13.5px}
.col li{margin:4px 0}
.body{margin:0;font-size:13.5px}
.steps{margin:0;padding:0 0 0 20px;font-size:13.5px}
.steps li{margin:4px 0}
.vc{margin-top:28px;padding:20px 22px;border:2px solid ${dp.primary};border-radius:12px;background:${dp.surface}}
.vc-k{margin:0;font-size:11px;letter-spacing:.14em;color:${dp.secondary}}
.vc-t{margin:4px 0 0;font-size:17px}
.vc-code{display:inline-block;margin:10px 0 0;padding:4px 12px;border:1px dashed ${dp.primary};border-radius:6px;background:#FFFFFF;font-family:"Consolas","D2Coding",monospace;font-size:15px;letter-spacing:.06em;color:${dp.ink}}
.vc-d{margin:10px 0 0;font-size:13.5px}
.vc-m{margin:6px 0 0;font-size:12px;color:${dp.secondary}}
.novc{margin-top:26px;font-size:13px;color:${dp.secondary}}
@media (max-width:640px){.sw{grid-template-columns:repeat(3,minmax(0,1fr))}.dd{grid-template-columns:1fr}.doc{padding:28px 22px}}
@media print{body{background:#FFFFFF}.doc{margin:0;border:0;max-width:none;padding:0}.vc,.col{break-inside:avoid}}
@page{size:A4;margin:16mm}
</style></head><body><main class="doc">
<header class="top"><div><p class="kicker">BRAND MODEL RULEBOOK</p><h1>${esc(r.brandName)} 브랜드 모델 운영 룰북</h1><p class="sub">전속 모델: ${esc(r.modelName)}</p></div><p class="no">발행일<b>${esc(date)}</b></p></header>
<section class="sw" aria-label="브랜드 색">${COLORS.map(k => `<div class="chip"><span style="background:${pal[k]}"></span><p>${esc(SWATCH_ROLE[k])}<code>${esc(pal[k])}</code></p></div>`).join('')}</section>
<section class="dd"><div class="col do"><h2>Do</h2><p class="cap">이렇게 합니다</p><ul>${doList.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`
    + `<div class="col dont"><h2>Don't</h2><p class="cap">이렇게 하지 않습니다</p><ul>${dontList.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div></section>
<h2>허용 각도와 표정</h2><p class="body">${esc(r.allowedAngles)}</p>
<h2>자막과 말투 기준</h2><p class="body">${esc(r.captionRule)}</p>
<h2>외주 전달 3단계</h2><ol class="steps">${steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
${voucher}
</main></body></html>`;
  const html = H.sanitizeHomepageHtml(raw, {tidy: true});
  const summary = [`${r.brandName} 브랜드 모델 운영 룰북`, `전속 모델: ${r.modelName}`, `브랜드 색: ${COLORS.map(k => `${SWATCH_ROLE[k]} ${pal[k]}`).join(', ')}`,
    'Do', ...doList.map(x => `- ${x}`), 'Don\'t', ...dontList.map(x => `- ${x}`), `허용 각도와 표정: ${r.allowedAngles}`, `자막과 말투 기준: ${r.captionRule}`,
    '외주 전달 3단계', ...steps.map((x, i) => `${i + 1}. ${x}`),
    voucherCode ? `30일 데이터 피드백 1회 무료 튜닝 보장권: ${voucherCode} (${voucherText})` : '무료 튜닝 보장권: 포함하지 않음'].join('\n');
  return {doList, dontList, steps, voucherCode, voucherText: voucherCode ? voucherText : '', issuedAt: date, html, summary, tuningIncluded: !!voucherCode};
}

/* ── AI 다듬기 ── */
const hookSchema = {type: 'object', required: ['hook', 'develop', 'caption', 'narration'], additionalProperties: false, properties: {
  hook: {type: 'string', maxLength: 200}, develop: {type: 'string', maxLength: 240}, caption: {type: 'string', maxLength: 60}, narration: {type: 'string', maxLength: 200}}};
const trackSchema = {type: 'object', required: ['design', 'prompt'], additionalProperties: false, properties: {design: {type: 'string', maxLength: 300}, prompt: {type: 'string', maxLength: 500}}};
const LOC_MAX = Object.freeze({hookSubtitle: 120, voiceScript: 400, storeTitle: 200, cta: 120});
const localeSchema = {type: 'object', required: [...LOC_FIELDS], additionalProperties: false,
  properties: Object.fromEntries(LOC_FIELDS.map(k => [k, {type: 'string', maxLength: LOC_MAX[k]}]))};
const AI_SCHEMA = Object.freeze({
  hooks: {type: 'object', required: ['A', 'B', 'C'], additionalProperties: false, properties: {A: hookSchema, B: hookSchema, C: hookSchema}},
  sound: {type: 'object', required: ['jingle', 'mascot', 'foley'], additionalProperties: false, properties: {jingle: trackSchema, mascot: trackSchema, foley: trackSchema}},
  ambassador: {type: 'object', required: ['greeting', 'answers'], additionalProperties: false, properties: {greeting: {type: 'string', maxLength: 240}, answers: {type: 'array', maxItems: 5, items: {type: 'string', maxLength: 320}}}},
  localization: {type: 'object', required: [...LANGS], additionalProperties: false, properties: Object.fromEntries(LANGS.map(c => [c, localeSchema]))},
});
/* 언어별 다듬은 문구 하나를 정리한다. 하나라도 비면 null */
function localeOf(x) {
  if (!C.plainObject(x)) return null;
  const t = Object.fromEntries(LOC_FIELDS.map(k => [k, line(x[k], LOC_MAX[k])]));
  return LOC_FIELDS.every(k => t[k]) ? t : null;
}
function polishPrompt(mods, built, mat, inputs) {
  const onlyLoc = mods.length === 1 && mods[0] === 'localization';
  const parts = [
    onlyLoc
      ? '너는 글로벌 이커머스 카피라이터다. 아래 원문 브리프와 초안의 사실과 구조는 그대로 두고, 각 시장(en, ja, zh)의 원어민 표현으로 자연스럽게 다듬어라.'
      : '너는 한국 브랜드의 광고 카피라이터다. 아래 초안의 사실과 구조는 그대로 두고, 지정된 말투와 대상에 맞춰 더 자연스럽고 맛깔나게 다듬어라.',
    '확인되지 않은 숫자, 수상, 후기, 효능은 지어내지 않는다. 가운뎃점과 줄표 문자는 쓰지 않는다. JSON만 돌려준다.',
    `브랜드: ${mat.brandName}, 상품: ${mat.product}, 고객: ${mat.target}, 분위기: ${mat.mood}, 기본 말투: ${mat.voice}`,
  ];
  if (mods.includes('hooks')) parts.push(
    `hooks 설정(모델: ${inputs.presets.subjectName}, 주력 상품: ${inputs.hooks.productFocus}, 전환 목표: ${inputs.hooks.campaignGoal})에 맞춰 hooks 초안(A, B, C 각각 hook, develop, caption, narration)을 다듬는다:`,
    JSON.stringify(Object.fromEntries(built.hooks.items.map(x => [x.key, {hook: x.hook, develop: x.develop, caption: x.caption, narration: x.narration}]))),
  );
  if (mods.includes('sound')) parts.push('sound 초안(jingle, mascot, foley 각각 design은 한국어 설명, prompt는 영어 음향 생성 지시문):', JSON.stringify(Object.fromEntries(built.sound.tracks.map(t => [t.key, {design: t.design, prompt: t.prompt}]))));
  if (mods.includes('ambassador')) parts.push(
    `ambassador 초안(greeting 첫 인사말, answers는 질문 순서대로의 답변). 캐릭터(${inputs.ambassador.personaName}, ${inputs.ambassador.roleLine})의 응대 말투는 반드시 "${built.ambassador.voiceTone}"에 맞춰 다듬는다:`,
    JSON.stringify({personaName: inputs.ambassador.personaName, roleLine: inputs.ambassador.roleLine, voiceTone: built.ambassador.voiceTone, greeting: built.ambassador.greeting, questions: built.ambassador.faqs.map(f => f.q), answers: built.ambassador.faqs.map(f => f.a)}),
  );
  if (mods.includes('localization')) {
    const loc = built.localization;
    parts.push('localization은 한국어가 아니라 각 시장의 원어민 표현으로 쓴다. en은 미국 아마존용 영어, ja는 일본 큐텐용 일본어 경어체, zh는 샤오홍슈용 간체 중국어다.',
      `아래 원문 브리프의 상품과 장점, 가격 포인트를 각 언어로 자연스럽게 옮겨 hookSubtitle(짧은 자막), voiceScript(15초 분량 대본), storeTitle(해외몰 상품 제목), cta를 다듬는다. 브랜드 표기는 ${loc.brandLatin}로 통일한다.`,
      '원문 브리프:', JSON.stringify(loc.brief),
      'localization 초안(en, ja, zh 각각 hookSubtitle, voiceScript, storeTitle, cta):', JSON.stringify(Object.fromEntries(loc.langs.map(x => [x.code, Object.fromEntries(LOC_FIELDS.map(k => [k, x[k]]))]))));
  }
  parts.push(`돌려줄 JSON 열쇠: ${mods.join(', ')}`);
  return parts.join('\n');
}
function takePolish(mods, value, built) {
  if (!C.plainObject(value)) return null;
  const out = {};
  if (mods.includes('hooks')) {
    const v = value.hooks;
    if (!C.plainObject(v)) return null;
    out.hooks = {};
    for (const k of ['A', 'B', 'C']) {
      const x = v[k];
      if (!C.plainObject(x)) return null;
      const t = {hook: line(x.hook, 200), develop: line(x.develop, 240), caption: line(x.caption, 60), narration: line(x.narration, 200)};
      if (!t.hook || !t.develop || !t.caption || !t.narration) return null;
      out.hooks[k] = t;
    }
  }
  if (mods.includes('sound')) {
    const v = value.sound;
    if (!C.plainObject(v)) return null;
    out.sound = {};
    for (const k of ['jingle', 'mascot', 'foley']) {
      const x = v[k];
      if (!C.plainObject(x)) return null;
      const t = {design: line(x.design, 300), prompt: line(x.prompt, 500)};
      if (!t.design || !t.prompt) return null;
      out.sound[k] = t;
    }
  }
  if (mods.includes('ambassador')) {
    const v = value.ambassador;
    if (!C.plainObject(v) || !Array.isArray(v.answers)) return null;
    const greeting = line(v.greeting, 240);
    const answers = built.ambassador.faqs.map((_, i) => multi(v.answers[i], FAQ_MAX.a));
    if (!greeting || answers.some(x => !x)) return null;
    out.ambassador = {greeting, answers};
  }
  if (mods.includes('localization')) {
    const v = value.localization;
    if (!C.plainObject(v)) return null;
    out.localization = {};
    for (const code of LANGS) {
      const t = localeOf(v[code]);
      if (!t) return null;
      out.localization[code] = t;
    }
  }
  return out;
}

/* ── 저장 판 ── */
function cleanPolish(raw) {
  const out = {};
  if (!C.plainObject(raw)) return out;
  if (C.plainObject(raw.hooks) && ['A', 'B', 'C'].every(k => C.plainObject(raw.hooks[k]))) {
    out.hooks = Object.fromEntries(['A', 'B', 'C'].map(k => [k, {hook: line(raw.hooks[k].hook, 200), develop: line(raw.hooks[k].develop, 240), caption: line(raw.hooks[k].caption, 60), narration: line(raw.hooks[k].narration, 200)}]));
  }
  if (C.plainObject(raw.sound) && ['jingle', 'mascot', 'foley'].every(k => C.plainObject(raw.sound[k]))) {
    out.sound = Object.fromEntries(['jingle', 'mascot', 'foley'].map(k => [k, {design: line(raw.sound[k].design, 300), prompt: line(raw.sound[k].prompt, 500)}]));
  }
  if (C.plainObject(raw.ambassador) && Array.isArray(raw.ambassador.answers)) {
    out.ambassador = {greeting: line(raw.ambassador.greeting, 240), answers: raw.ambassador.answers.slice(0, 5).map(x => multi(x, FAQ_MAX.a))};
  }
  if (C.plainObject(raw.localization)) {
    const langs = LANGS.map(code => localeOf(raw.localization[code]));
    if (langs.every(Boolean)) out.localization = Object.fromEntries(LANGS.map((code, i) => [code, langs[i]]));
  }
  return out;
}
function cleanPolishMeta(raw) {
  const out = {};
  if (!C.plainObject(raw)) return out;
  if (C.plainObject(raw.sound) && typeof raw.sound.product === 'string') out.sound = {product: line(raw.sound.product, 80)};
  if (C.plainObject(raw.hooks)) out.hooks = {brandName: line(raw.hooks.brandName, 80), pain: line(raw.hooks.pain, 200)};
  return out;
}
function validPolishFor(saved, mat) {
  const polish = cleanPolish(saved?.polish);
  const meta = cleanPolishMeta(saved?.polishMeta);
  if (polish.sound && meta.sound && meta.sound.product !== mat.product) delete polish.sound;
  if (polish.hooks && meta.hooks && (meta.hooks.brandName !== mat.brandName || meta.hooks.pain !== mat.pain)) delete polish.hooks;
  return polish;
}
/* AI 다듬기가 기대는 칸만(보기 언어처럼 문구와 상관없는 칸은 뺀다) */
const aiInputOf = (mod, inputs) => {
  const neutral = POLISH_NEUTRAL[mod] || [];
  return neutral.length ? Object.fromEntries(Object.entries(inputs[mod]).filter(([k]) => !neutral.includes(k))) : inputs[mod];
};
const timeOf = (saved, key) => (Number.isSafeInteger(saved?.[key]) ? saved[key] : Number.isSafeInteger(saved?.generatedAt) ? saved.generatedAt : null);

function createDesignPack({root, llm = null, now = Date.now} = {}) {
  if (!root) throw new TypeError('root required');
  const dirOf = who => path.join(C.memberRoot(root, who.subjectHash), 'pack');
  const fileOf = who => path.join(dirOf(who), 'state.json');
  const lockOf = who => path.join(dirOf(who), '.pack.lock');
  const running = new Set();

  async function readState(who) {
    const file = fileOf(who);
    let v;
    try { v = await C.readJsonSafe(file, MISSING, {strict: true, checkParentsUpTo: root}); }
    catch (err) {
      if (['ACCOUNT', 'SYMLINK_FORBIDDEN', 'UNSAFE_PATH', 'AUTH_CHANGED', 'LOCK_TIMEOUT'].includes(err?.code)) throw err;
      throw fail('CORRUPT');
    }
    if (v === MISSING) return null;
    if (!C.plainObject(v) || v.v !== 1 || !C.plainObject(v.inputs)) throw fail('CORRUPT');
    return v;
  }
  const yearOf = () => new Date(now() + 9 * 3600_000).getUTCFullYear();
  /* 저장 판과 정본으로 지금의 입력 칸을 짓는다 */
  function inputsOf(who, saved, mat) {
    const base = defaultInputs(who, mat, yearOf());
    return reviveInputs(saved?.inputs, base);
  }
  function build(who, inputs, mat, polish, at, ruleAt = at) {
    return {
      presets: buildPresets(inputs, mat),
      hooks: buildHooks(inputs, mat, polish.hooks),
      certificate: certificateOf(inputs, mat, who, at),
      sound: buildSound(inputs, mat, polish.sound),
      ambassador: buildAmbassador(inputs, mat, polish.ambassador),
      goods: buildGoods(inputs, mat),
      stickers: buildStickers(inputs, mat),
      compliance: buildCompliance(inputs, mat),
      localization: buildLocalization(inputs, mat, polish.localization),
      rulebook: buildRulebook(inputs, mat, who, ruleAt),
    };
  }
  function view(who, saved, mat, {runningOverride = null} = {}) {
    const inputs = inputsOf(who, saved, mat);
    const polish = validPolishFor(saved, mat);
    const certAt = Number.isSafeInteger(saved?.certificateUpdatedAt) ? saved.certificateUpdatedAt
      : Number.isSafeInteger(saved?.generatedAt) ? saved.generatedAt : now();
    const built = build(who, inputs, mat, polish, certAt, timeOf(saved, 'rulebookUpdatedAt') ?? certAt);
    return {
      saved: !!saved, updatedAt: Number.isSafeInteger(saved?.updatedAt) ? saved.updatedAt : null,
      canonReady: mat.hasCanon, brandReady: mat.hasKit, brandName: mat.brandName, palette: mat.palette,
      inputs, ...built,
      polished: Object.fromEntries(AI_MODULES.map(m => [m, !!polish[m]])),
      running: runningOverride === null ? running.has(who.subjectHash) : runningOverride,
      modules: PACK_MODULES, exportFormats: EXPORT_FORMATS,
    };
  }
  async function snapshot(who, {canonBrief = null, brandKit = null} = {}) {
    const saved = await readState(who);
    return view(who, saved, materialsOf(canonBrief, brandKit));
  }
  async function save(who, state, isCurrent) {
    if (!isCurrent()) throw fail('AUTH_CHANGED');
    C.assertNoSecret(state);
    await C.writeJson(fileOf(who), state, root, {checkpoint: isCurrent});
  }
  const guardCodes = e => (['ACCOUNT', 'AUTH_CHANGED', 'SECRET_DETECTED', 'CORRUPT', 'SYMLINK_FORBIDDEN', 'UNSAFE_PATH', 'LOCK_TIMEOUT'].includes(e?.code) ? {ok: false, code: e.code} : null);

  async function generate(who, {module = 'all', useAi = false, canonBrief = null, brandKit = null, isCurrent = () => true, preferred = 'auto'} = {}) {
    if (!(module === 'all' || PACK_MODULES.includes(module)) || typeof useAi !== 'boolean') return {ok: false, code: 'VALUE'};
    const mods = module === 'all' ? [...PACK_MODULES] : [module];
    const mat = materialsOf(canonBrief, brandKit);
    if (!useAi) {
      try {
        return await C.withFileLock(lockOf(who), async () => {
          const saved = await readState(who);
          const fresh = defaultInputs(who, mat, yearOf());
          const cur = inputsOf(who, saved, mat);
          const inputs = structuredClone(cur);
          for (const m of mods) {
            inputs[m] = fresh[m];
            // 이미 발급한 등록 번호는 유지하고, 대상 브랜드와 모델명이 같으면 등록한 지문과 점검 표시도 함께 지킨다
            if (m === 'certificate' && saved) {
              inputs.certificate.exclusiveId = cur.certificate.exclusiveId;
              const sameTarget = inputs.certificate.brandName === cur.certificate.brandName
                && inputs.certificate.modelName === cur.certificate.modelName;
              if (sameTarget) {
                inputs.certificate.loraHash = cur.certificate.loraHash;
                inputs.certificate.similarityChecked = cur.certificate.similarityChecked;
                inputs.certificate.exclusiveLocked = cur.certificate.exclusiveLocked;
              }
            }
          }
          const polish = cleanPolish(saved?.polish);
          const polishMeta = cleanPolishMeta(saved?.polishMeta);
          for (const m of mods) { delete polish[m]; delete polishMeta[m]; }
          if (mods.includes('presets')) { delete polish.hooks; delete polishMeta.hooks; }
          const at = now();
          const prevCertAt = Number.isSafeInteger(saved?.certificateUpdatedAt) ? saved.certificateUpdatedAt
            : Number.isSafeInteger(saved?.generatedAt) ? saved.generatedAt : at;
          const certificateUpdatedAt = mods.includes('certificate') ? at : prevCertAt;
          const rulebookUpdatedAt = mods.includes('rulebook') ? at : timeOf(saved, 'rulebookUpdatedAt') ?? at;
          const state = {v: 1, inputs, polish, polishMeta, generatedAt: Number.isSafeInteger(saved?.generatedAt) ? saved.generatedAt : at, certificateUpdatedAt, rulebookUpdatedAt, updatedAt: at};
          await save(who, state, isCurrent);
          return {ok: true, pack: view(who, state, mat)};
        }, {rootBoundary: root});
      } catch (e) { const g = guardCodes(e); if (g) return g; throw e; }
    }
    // AI로 다듬기: 훅, 사운드, 앰배서더 문구만. 실패하면 저장된 상태를 건드리지 않는다
    const aiMods = mods.filter(m => AI_MODULES.includes(m));
    if (!aiMods.length) return {ok: false, code: 'VALUE'};
    const run = llm && (typeof llm.runJson === 'function' ? llm.runJson.bind(llm) : typeof llm.completeJson === 'function' ? llm.completeJson.bind(llm) : null);
    if (!run) return {ok: false, code: 'NO_AI'};
    const key = who.subjectHash;
    if (running.has(key)) return {ok: false, code: 'BUSY'};
    running.add(key);
    try {
      const saved = await readState(who);
      const inputs = inputsOf(who, saved, mat);
      const before = validPolishFor(saved, mat);
      const baseStamp = Number.isSafeInteger(saved?.updatedAt) ? saved.updatedAt : null;
      const baseInputSnap = JSON.stringify({
        mods: aiMods.map(m => aiInputOf(m, inputs)),
        subject: aiMods.includes('hooks') ? inputs.presets.subjectName : null,
        soundProduct: aiMods.includes('sound') ? mat.product : null,
      });
      const built = build(who, inputs, mat, before, now());
      const prompt = polishPrompt(aiMods, built, mat, inputs);
      if (C.hasSecret(prompt)) return {ok: false, code: 'SECRET_DETECTED'};
      const schema = {type: 'object', required: aiMods, additionalProperties: false, properties: Object.fromEntries(aiMods.map(m => [m, AI_SCHEMA[m]]))};
      if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
      let res;
      try { res = await run({prompt, schema, isCurrent, preferred, maxTokens: 4096}); }
      catch (e) { return {ok: false, code: e?.code === 'AUTH_CHANGED' ? 'AUTH_CHANGED' : 'AI'}; }
      if (!res?.ok) return {ok: false, code: res?.code || 'AI'};
      if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
      let taken;
      try { C.assertNoSecret(res.value); taken = takePolish(aiMods, res.value, built); }
      catch { return {ok: false, code: 'AI'}; }
      if (!taken) return {ok: false, code: 'AI_SCHEMA'};
      return await C.withFileLock(lockOf(who), async () => {
        const latest = await readState(who);
        const latestStamp = Number.isSafeInteger(latest?.updatedAt) ? latest.updatedAt : null;
        const latestInputs = inputsOf(who, latest, mat);
        const latestInputSnap = JSON.stringify({
          mods: aiMods.map(m => aiInputOf(m, latestInputs)),
          subject: aiMods.includes('hooks') ? latestInputs.presets.subjectName : null,
          soundProduct: aiMods.includes('sound') ? mat.product : null,
        });
        if (latestStamp !== baseStamp || latestInputSnap !== baseInputSnap) return {ok: false, code: 'VERSION_CONFLICT'};
        const polish = {...cleanPolish(latest?.polish), ...taken};
        const polishMeta = cleanPolishMeta(latest?.polishMeta);
        if (aiMods.includes('sound')) polishMeta.sound = {product: mat.product};
        if (aiMods.includes('hooks')) polishMeta.hooks = {brandName: mat.brandName, pain: mat.pain};
        const at = now();
        const prevCertAt = Number.isSafeInteger(latest?.certificateUpdatedAt) ? latest.certificateUpdatedAt
          : Number.isSafeInteger(latest?.generatedAt) ? latest.generatedAt : at;
        const state = {v: 1, inputs: latestInputs, polish, polishMeta, generatedAt: Number.isSafeInteger(latest?.generatedAt) ? latest.generatedAt : at, certificateUpdatedAt: prevCertAt,
          rulebookUpdatedAt: timeOf(latest, 'rulebookUpdatedAt') ?? prevCertAt, updatedAt: at};
        await save(who, state, isCurrent);
        return {ok: true, pack: view(who, state, mat, {runningOverride: false}), polishedModules: aiMods};
      }, {rootBoundary: root});
    } catch (e) { const g = guardCodes(e); if (g) return g; throw e; }
    finally { running.delete(key); }
  }

  async function update(who, {module, patch, canonBrief = null, brandKit = null, isCurrent = () => true} = {}) {
    if (!PACK_MODULES.includes(module) || !C.plainObject(patch) || !Object.keys(patch).length) return {ok: false, code: 'VALUE'};
    const strings = [];
    const walk = v => { if (typeof v === 'string') strings.push(v); else if (Array.isArray(v)) v.forEach(walk); else if (C.plainObject(v)) Object.entries(v).forEach(([k, x]) => { strings.push(k); walk(x); }); };
    walk(patch);
    if (strings.some(C.hasSecret)) return {ok: false, code: 'SECRET_DETECTED'};
    const r = coerce(module, patch, {strict: true});
    if (!r.ok) return r;
    const mat = materialsOf(canonBrief, brandKit);
    try {
      return await C.withFileLock(lockOf(who), async () => {
        const saved = await readState(who);
        const inputs = inputsOf(who, saved, mat);
        const prevCert = module === 'certificate' ? {...inputs.certificate} : null;
        Object.assign(inputs[module], r.value);
        // 보증서의 브랜드, 모델명, LoRA 지문이 바뀌면 이전 대상의 유사도 점검과 독점 보관 상태를 승계하지 않는다
        if (prevCert) {
          const targetChanged = inputs.certificate.brandName !== prevCert.brandName
            || inputs.certificate.modelName !== prevCert.modelName
            || inputs.certificate.loraHash !== prevCert.loraHash;
          if (targetChanged) {
            if (!Object.hasOwn(r.value, 'similarityChecked')) inputs.certificate.similarityChecked = false;
            if (!Object.hasOwn(r.value, 'exclusiveLocked')) inputs.certificate.exclusiveLocked = false;
          }
        }
        const polish = cleanPolish(saved?.polish);
        const polishMeta = cleanPolishMeta(saved?.polishMeta);
        // 고친 칸과 어긋난 AI 문구는 버리고 고친 칸으로 다시 짓는다(보기 언어만 바꾼 것은 문구와 상관없어 남긴다)
        const neutral = POLISH_NEUTRAL[module] || [];
        if (Object.keys(r.value).some(k => !neutral.includes(k))) { delete polish[module]; delete polishMeta[module]; }
        if (module === 'presets' && Object.hasOwn(r.value, 'subjectName')) { delete polish.hooks; delete polishMeta.hooks; }
        const at = now();
        const prevCertAt = Number.isSafeInteger(saved?.certificateUpdatedAt) ? saved.certificateUpdatedAt
          : Number.isSafeInteger(saved?.generatedAt) ? saved.generatedAt : at;
        const certificateUpdatedAt = module === 'certificate' ? at : prevCertAt;
        const rulebookUpdatedAt = module === 'rulebook' ? at : timeOf(saved, 'rulebookUpdatedAt') ?? at;
        const state = {v: 1, inputs, polish, polishMeta, generatedAt: Number.isSafeInteger(saved?.generatedAt) ? saved.generatedAt : at, certificateUpdatedAt, rulebookUpdatedAt, updatedAt: at};
        await save(who, state, isCurrent);
        return {ok: true, pack: view(who, state, mat)};
      }, {rootBoundary: root});
    } catch (e) { const g = guardCodes(e); if (g) return g; throw e; }
  }

  function artifactOf(format, pk) {
    const p = pk.inputs.presets;
    switch (format) {
      case 'presets-json':
        return {defaultName: '솔리오_브랜드팩_촬영프리셋.json', name: 'JSON', extensions: ['json'], text: JSON.stringify({
          brand: pk.brandName, subject: p.subjectName, loraTrigger: p.loraTrigger, loraWeight: p.loraWeight, studioUrl: p.studioUrl || null, palette: pk.palette,
          presets: pk.presets.items.map(x => ({no: x.no, category: x.cat, title: x.title, ratio: x.ratio, light: x.light, framing: x.framing, scene: x.scene, prompt: x.prompt, negative: x.negative})),
          guidebook: pk.presets.guidebook.steps}, null, 2) + '\n'};
      case 'presets-md':
        return {defaultName: '솔리오_브랜드팩_가이드북.md', name: 'Markdown', extensions: ['md'], text: [
          `# ${pk.brandName} 실무 활용 가이드북`, '', `전속 모델 또는 마스코트: ${p.subjectName}`, `트리거 낱말: ${p.loraTrigger}, 추천 가중치: ${p.loraWeight}`, ...(p.studioUrl ? [`전용 스튜디오: ${p.studioUrl}`] : []), '',
          '## 4단계 체크리스트', '', ...pk.presets.guidebook.steps.map((s, i) => `${i + 1}. ${s}`), '',
          ...['detail', 'season', 'sns'].flatMap(cat => [`## ${CAT_LABEL[cat]} 10종`, '', ...pk.presets.items.filter(x => x.cat === cat).flatMap(x => [
            `### ${x.no} ${x.title}`, '', `- 비율: ${x.ratio}`, `- 조명: ${x.light}`, `- 구도: ${x.framing}`, '', '```', x.prompt, '```', '', `제외: ${x.negative}`, ''])]),
        ].join('\n')};
      case 'hooks-md':
        return {defaultName: '솔리오_브랜드팩_첫3초훅.md', name: 'Markdown', extensions: ['md'], text: [
          `# ${pk.brandName} 첫 3초 훅 테스트 팩`, '', `주력 상품: ${pk.inputs.hooks.productFocus}`, `광고 목표: ${pk.inputs.hooks.campaignGoal}`, `비율: ${pk.hooks.aspectGuides[pk.hooks.aspect].label}`, '',
          ...pk.hooks.items.flatMap(x => [`## 훅 ${x.key}. ${x.type}`, '', '```', x.script, '```', '']),
          '## 비율별 세이프존', '', ...Object.values(pk.hooks.aspectGuides).map(g => `- ${g.label}: ${g.safe} ${g.caption}`), ''].join('\n')};
      case 'certificate-html':
        return {defaultName: '솔리오_전속IP_보증서.html', name: 'HTML', extensions: ['html'], text: pk.certificate.html};
      case 'sound-md':
        return {defaultName: '솔리오_브랜드팩_시그니처사운드.md', name: 'Markdown', extensions: ['md'], text: [
          `# ${pk.brandName} 시그니처 사운드 키트`, '', `소리 분위기: ${pk.inputs.sound.soundMood}`, `템포: ${pk.inputs.sound.tempoBpm} BPM, 음정과 화성: ${pk.inputs.sound.keySignature}`, `주요 악기: ${pk.inputs.sound.instruments}`, '',
          ...pk.sound.tracks.flatMap(t => [`## ${t.title} (${t.seconds}초)`, '', `- 활용 시점: ${t.usage}`, `- 악기 구성: ${t.instruments}`, `- 음향 설계: ${t.design}`, '', '```', t.prompt, '```', ''])].join('\n')};
      case 'ambassador-html':
        return {defaultName: '솔리오_QR앰배서더_위젯.html', name: 'HTML', extensions: ['html'], text: pk.ambassador.html};
      case 'ambassador-qr-svg':
        return {defaultName: '솔리오_QR앰배서더.svg', name: 'SVG', extensions: ['svg'], text: pk.ambassador.qrSvg};
      case 'goods-html':
        return {defaultName: '솔리오_굿즈키트_인쇄사양서.html', name: 'HTML', extensions: ['html'], text: pk.goods.html};
      case 'goods-diecut-svg':
        return {defaultName: '솔리오_굿즈키트_칼선.svg', name: 'SVG', extensions: ['svg'], text: pk.goods.diecutSvg};
      case 'goods-stamp-svg':
        return {defaultName: '솔리오_굿즈키트_1도스탬프.svg', name: 'SVG', extensions: ['svg'], text: pk.goods.stampSvg};
      case 'stickers-html':
        return {defaultName: '솔리오_CS스티커_12종.html', name: 'HTML', extensions: ['html'], text: pk.stickers.html};
      case 'stickers-json':
        return {defaultName: '솔리오_CS스티커_제작팩.json', name: 'JSON', extensions: ['json'], text: JSON.stringify({
          brand: pk.brandName, character: pk.inputs.stickers.characterName, speechStyle: pk.stickers.speechStyle, speechLabel: pk.stickers.speechLabel,
          channels: pk.inputs.stickers.channels, palette: pk.palette,
          stickers: pk.stickers.items.map(x => ({no: x.no, situation: x.situation, badgeText: x.badgeText, replyText: x.replyText, expression: x.expression, motionCue: x.motionCue, prompt: x.prompt, iconSvg: x.iconSvg}))}, null, 2) + '\n'};
      case 'compliance-html':
        return {defaultName: '솔리오_광고표시키트.html', name: 'HTML', extensions: ['html'], text: pk.compliance.html};
      case 'compliance-md': {
        const c = pk.compliance;
        return {defaultName: '솔리오_광고표시키트_표시문구.md', name: 'Markdown', extensions: ['md'], text: [
          `# ${pk.inputs.compliance.brandName} 광고 표시 키트`, '', `집행 매체: ${pk.inputs.compliance.adChannels}`, `AI 활용 범위: ${pk.inputs.compliance.aiUsageScope}`, `표시 형식: ${c.styleLabel}`, '',
          `## ${DISCLOSURE_LINE.screen}`, '', c.screenBadge, '', c.screenPlace, '', c.screenHint, '', `## ${DISCLOSURE_LINE.caption}`, '', c.captionNotice, '', `## ${DISCLOSURE_LINE.detail}`, '', c.detailNotice, '', DETAIL_PLACE, '', '## 올리기 전 매체별 점검표', '',
          ...c.checklists.flatMap(m => [`### ${m.label}${m.inUse ? ' (집행 예정)' : ''}`, '', ...m.items.map(x => `- [ ] ${x}`), '']),
          DISCLOSURE_FOOT, ''].join('\n')};
      }
      case 'localization-md': {
        const loc = pk.localization;
        const order = [...loc.langs].sort((a, b) => (a.code === loc.activeLang ? -1 : b.code === loc.activeLang ? 1 : 0));
        return {defaultName: '솔리오_다국어_캠페인.md', name: 'Markdown', extensions: ['md'], text: [
          `# ${loc.brief.brandName} 다국어 해외몰 캠페인`, '', `브랜드 표기: ${loc.brandLatin}`, `해외 주력 상품: ${loc.brief.heroProduct}`, `핵심 장점과 근거: ${loc.brief.keyBenefit}`,
          `현지 가격과 프로모션: ${loc.brief.pricePoint}`, `주력 시장: ${(loc.langs.find(x => x.code === loc.activeLang) || loc.langs[0]).label}`, '',
          ...order.flatMap(x => [`## ${x.label} (${x.market})`, '', `- ${LOC_LINE.hook}: ${x.hookSubtitle}`, `- ${LOC_LINE.voice}: ${x.voiceScript}`, `- ${LOC_LINE.title}: ${x.storeTitle}`,
            ...x.bullets.map((b, i) => `- ${LOC_LINE.bullet} ${i + 1}: ${b}`), `- ${LOC_LINE.cta}: ${x.cta}`, `- ${LOC_LINE.note}: ${x.culturalNote}`, ''])].join('\n')};
      }
      case 'localization-json': {
        const loc = pk.localization;
        return {defaultName: '솔리오_다국어_캠페인.json', name: 'JSON', extensions: ['json'], text: JSON.stringify({
          brand: loc.brief.brandName, brandLatin: loc.brandLatin, activeLang: loc.activeLang, brief: loc.brief, polished: loc.polished,
          langs: loc.langs.map(x => ({code: x.code, label: x.label, market: x.market, hookSubtitle: x.hookSubtitle, voiceScript: x.voiceScript, storeTitle: x.storeTitle, bullets: x.bullets, cta: x.cta, culturalNote: x.culturalNote}))}, null, 2) + '\n'};
      }
      case 'rulebook-html':
        return {defaultName: '솔리오_브랜드모델_운영룰북.html', name: 'HTML', extensions: ['html'], text: pk.rulebook.html};
      case 'rulebook-md': {
        const r = pk.rulebook, ri = pk.inputs.rulebook;
        return {defaultName: '솔리오_브랜드모델_운영룰북.md', name: 'Markdown', extensions: ['md'], text: [
          `# ${ri.brandName} 브랜드 모델 운영 룰북`, '', `전속 모델: ${ri.modelName}`, `발행일: ${r.issuedAt}`, '',
          '## 브랜드 색', '', ...COLORS.map(k => `- ${SWATCH_ROLE[k]}: ${pk.palette[k]}`), '',
          '## Do', '', ...r.doList.map(x => `- ${x}`), '', '## Don\'t', '', ...r.dontList.map(x => `- ${x}`), '',
          '## 허용 각도와 표정', '', ri.allowedAngles, '', '## 자막과 말투 기준', '', ri.captionRule, '',
          '## 외주 전달 3단계', '', ...r.steps.map((x, i) => `${i + 1}. ${x}`), '',
          ...(r.voucherCode ? ['## 30일 데이터 피드백 1회 무료 튜닝 보장권', '', `보장권 번호: ${r.voucherCode}`, '', r.voucherText, ''] : ['무료 튜닝 보장권은 이번 룰북에 포함하지 않았습니다.', ''])].join('\n')};
      }
      default: return null;
    }
  }
  async function exportArtifact(who, {format, canonBrief = null, brandKit = null, saveFile, isCurrent = () => true} = {}) {
    if (!EXPORT_FORMATS.includes(format)) return {ok: false, code: 'VALUE'};
    let pk;
    try { pk = await snapshot(who, {canonBrief, brandKit}); }
    catch (e) { const g = guardCodes(e); if (g) return g; throw e; }
    const art = artifactOf(format, pk);
    if (!art || typeof art.text !== 'string' || !art.text.trim()) return {ok: false, code: 'NOT_FOUND'};
    if (C.hasSecret(art.text)) return {ok: false, code: 'SECRET_DETECTED'};
    if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
    const {saveText} = require('./office-feature-files.cjs');
    return saveText({saveFile, current: isCurrent}, art);
  }

  return {snapshot, generate, update, exportArtifact, isBusy: () => running.size > 0};
}

module.exports = {createDesignPack, PACK_MODULES, EXPORT_FORMATS, AI_MODULES, ASPECTS, FIELDS, publicHttps, materialsOf, keyOf, josa, coerce,
  STICKER_SHAPES, SPEECH_STYLES, DISCLOSURE_STYLES, LANGS, romanize};
