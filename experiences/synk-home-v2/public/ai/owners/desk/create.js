const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_IMAGE_EXT = /\.(jpe?g|png|webp)$/i;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_IMAGE_AXIS = 10000;
const MAX_IMAGE_PIXELS = 40000000;
const MAX_SAFE_PRICE = 100000000;

const PROMO_CHANNELS = [
  { id: 'insta', label: '인스타그램' },
  { id: 'blog', label: '네이버 블로그' },
  { id: 'daangn', label: '당근 동네' },
  { id: 'kakao', label: '카카오톡 단골' },
  { id: 'shortform', label: '장면별 숏폼 대본' }
];

const PROMO_EXAMPLE = {
  shop: '온기 베이커리',
  product: '이즈니 버터 소금빵',
  price: '3800',
  feature: '오늘 오전 갓 구워 바닥은 바삭하고 속은 고소한 버터 풍미가 살아 있습니다',
  condition: '오후 1시부터 매장 방문 포장 가능하며 1인 4개까지 구매하실 수 있습니다',
  tone: 'warm',
  color: 'dark',
  layout: 'split'
};

const SITE_EXAMPLE = {
  shop: '소담 식탁',
  intro: '제철 채소와 따뜻한 국물로 매일 정성껏 차리는 동네 한식당입니다.',
  hours: '화요일부터 일요일 오전 11시 30분부터 오후 8시 30분까지, 월요일 휴무',
  menus: [
    '제철 나물 비빔밥 11000',
    '들깨 버섯 전골 14000',
    '감자채 부침개 9000'
  ].join('\n'),
  bookingUrl: 'https://booking.example.com/sodam',
  bookingEmail: 'hello@example.com'
};

function clean(value) {
  return String(value == null ? '' : value).trim();
}

function cleanMultiline(value) {
  return String(value == null ? '' : value).replace(/\r\n?/g, '\n').trim();
}

function escFull(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function readPublicProfile(ctx) {
  const p = (ctx && ctx.state && ctx.state.profile) || {};
  return {
    shop: clean(p.shop),
    hours: clean(p.hours),
    service: clean(p.service),
    price: clean(p.price),
    tone: clean(p.tone)
  };
}

function hasPublicProfile(profile) {
  return Boolean(profile.shop || profile.hours || profile.service || profile.price);
}

function matchProfileTone(rawTone) {
  const t = clean(rawTone);
  if (!t) return 'polite';
  if (/다정|따뜻|친근|부드/.test(t)) return 'warm';
  if (/간결|짧|핵심|담백/.test(t)) return 'concise';
  return 'polite';
}

function extractInitialPrice(rawPrice) {
  const body = clean(rawPrice).replace(/\s*원$/, '').trim();
  if (!/^(?:0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)$/.test(body)) return '';
  const cleaned = body.replace(/,/g, '');
  const num = Number(cleaned);
  if (!Number.isSafeInteger(num) || num < 0 || num > MAX_SAFE_PRICE) return '';
  return String(num);
}

function parsePriceInput(raw) {
  const text = clean(raw);
  if (!text) return { ok: true, empty: true, value: null };
  const body = text.replace(/\s*원$/, '').trim();
  if (!/^(?:0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)$/.test(body)) {
    return {
      ok: false,
      error: '금액은 0원 이상의 정수로 입력해 주세요. 쉼표는 세 자리마다만 넣을 수 있습니다.'
    };
  }
  const stripped = body.replace(/,/g, '');
  const num = Number(stripped);
  if (!Number.isSafeInteger(num) || num < 0 || num > MAX_SAFE_PRICE) {
    return {
      ok: false,
      error: '금액 범위를 확인해 주세요. 1억 원 이하의 정수로 입력해 주세요.'
    };
  }
  return { ok: true, empty: false, value: num };
}

function parseMenuLines(raw, ctx) {
  const block = cleanMultiline(raw);
  if (!block) {
    return { ok: false, error: '메뉴와 금액을 한 줄 이상 입력해 주세요.' };
  }
  const lines = block.split('\n').map((line) => line.trim()).filter(Boolean);
  if (lines.length === 0) {
    return { ok: false, error: '메뉴와 금액을 한 줄 이상 입력해 주세요.' };
  }
  if (lines.length > 40) {
    return { ok: false, error: '메뉴는 40줄 이하로 정리해 입력해 주세요.' };
  }
  const items = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const match = line.match(/^([^\s,](?:.*?[^\s,])?)([\s,]+)(-?[0-9][0-9.,]*)\s*원?$/);
    if (!match) {
      return {
        ok: false,
        error: `메뉴 ${i + 1}번째 줄에 메뉴 이름과 정수 금액을 함께 적어 주세요.`
      };
    }
    if (/\d$/.test(match[1]) && match[2].includes(',')) {
      return {
        ok: false,
        error: `메뉴 ${i + 1}번째 줄의 메뉴 이름과 금액 사이를 공백으로 띄우고 금액 자릿수를 확인해 주세요.`
      };
    }
    if (match[3].startsWith('-') || match[3].includes('.')) {
      return {
        ok: false,
        error: `메뉴 ${i + 1}번째 줄의 금액을 0원 이상의 정수로 입력해 주세요.`
      };
    }
    const name = clean(match[1]);
    const priceCheck = parsePriceInput(match[3]);
    if (!name) {
      return { ok: false, error: `메뉴 ${i + 1}번째 줄의 메뉴 이름을 확인해 주세요.` };
    }
    if (!priceCheck.ok || priceCheck.empty) {
      return { ok: false, error: `메뉴 ${i + 1}번째 줄을 확인해 주세요. ${priceCheck.error}` };
    }
    items.push({
      name,
      price: priceCheck.value,
      priceText: ctx.money(priceCheck.value)
    });
  }
  return { ok: true, items };
}

function isPrivateOrLocalHost(host) {
  const h = host.toLowerCase();
  if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local')) return true;
  if (h.startsWith('[') || h.includes(':')) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) return true;
  if (!h.includes('.')) return true;
  const parts = h.split('.');
  const tld = parts[parts.length - 1];
  if (!/^(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/i.test(tld)) return true;
  return parts.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
}

function validateHttpsUrl(raw) {
  const text = clean(raw);
  if (!text) return { ok: true, value: '' };
  if (text.length > 500 || /[\s\u0000-\u001f\u007f]/.test(text)) {
    return { ok: false, error: '공개 예약 주소에 공백이나 줄바꿈을 넣을 수 없습니다.' };
  }
  let parsed;
  try {
    parsed = new URL(text);
  } catch {
    return { ok: false, error: '공개 예약 주소 형식을 확인해 주세요. https로 시작하는 전체 주소를 입력해 주세요.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: '공개 예약 주소는 보안 연결인 https 주소만 사용할 수 있습니다.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: '계정 정보가 포함된 주소는 공개 예약 주소로 사용할 수 없습니다.' };
  }
  if (isPrivateOrLocalHost(parsed.hostname)) {
    return { ok: false, error: '외부 손님이 접속할 수 있는 공개 도메인 주소를 입력해 주세요.' };
  }
  return { ok: true, value: parsed.href };
}

function validatePublicEmail(raw) {
  const text = clean(raw);
  if (!text) return { ok: true, value: '' };
  if (text.length > 254 || /[\s\u0000-\u001f\u007f]/.test(text)) {
    return { ok: false, error: '공개 이메일 주소에 공백이나 특수 제어 문자를 넣을 수 없습니다.' };
  }
  const atIndex = text.indexOf('@');
  if (atIndex <= 0 || atIndex !== text.lastIndexOf('@')) {
    return { ok: false, error: '공개 이메일 주소 형식을 다시 확인해 주세요.' };
  }
  const local = text.slice(0, atIndex);
  const domain = text.slice(atIndex + 1);
  if (local.length > 64 || local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
    return { ok: false, error: '공개 이메일의 아이디 부분을 다시 확인해 주세요.' };
  }
  if (!/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local) || isPrivateOrLocalHost(domain)) {
    return { ok: false, error: '손님이 메일을 보낼 수 있는 정확한 공개 이메일 주소를 입력해 주세요.' };
  }
  return { ok: true, value: `${local}@${domain.toLowerCase()}` };
}

function safeFileSlug(raw, fallback) {
  const cleaned = clean(raw)
    .replace(/[^0-9A-Za-z가-힣_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 28);
  return cleaned || fallback;
}

function makeHashtagWord(raw) {
  return clean(raw).replace(/[^0-9A-Za-z가-힣]/g, '');
}

async function loadCleanPhoto(file, maxSide, flattenWhite) {
  if (!file) {
    throw new Error('사진 파일을 선택해 주세요.');
  }
  const mime = clean(file.type).toLowerCase();
  const name = clean(file.name);
  const typeOk = ALLOWED_IMAGE_TYPES.has(mime) && (!name || ALLOWED_IMAGE_EXT.test(name));
  if (!typeOk) {
    throw new Error('JPG, PNG, WebP 형식의 사진 파일만 사용할 수 있습니다.');
  }
  if (file.size <= 0) {
    throw new Error('비어 있는 사진 파일입니다. 다른 사진을 골라 주세요.');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('사진 용량이 너무 큽니다. 15MB 이하 사진을 골라 주세요.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('사진을 읽을 수 없습니다. 손상되지 않은 다른 파일을 골라 주세요.'));
      el.src = objectUrl;
    });
    if (typeof img.decode === 'function') {
      try {
        await img.decode();
      } catch {
        throw new Error('사진 데이터를 해석할 수 없습니다. 다른 사진 파일을 골라 주세요.');
      }
    }
    const sw = img.naturalWidth || img.width;
    const sh = img.naturalHeight || img.height;
    if (!sw || !sh || sw < 1 || sh < 1) {
      throw new Error('사진 크기를 확인할 수 없습니다. 다른 사진을 골라 주세요.');
    }
    if (sw > MAX_IMAGE_AXIS || sh > MAX_IMAGE_AXIS) {
      throw new Error('사진 한 변의 길이가 너무 큽니다. 가로세로 각각 10000픽셀 이하이고 총 4000만 화소 이하인 사진을 골라 주세요.');
    }
    if (sw * sh > MAX_IMAGE_PIXELS) {
      throw new Error('사진의 총 화소 수가 4000만 화소를 넘습니다. 가로세로 각각 10000픽셀 이하이고 총 4000만 화소 이하인 사진을 골라 주세요.');
    }

    const scale = Math.min(1, maxSide / Math.max(sw, sh));
    const tw = Math.max(1, Math.round(sw * scale));
    const th = Math.max(1, Math.round(sh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = tw;
    canvas.height = th;
    const g = canvas.getContext('2d');
    if (!g) {
      throw new Error('기기 화면 도구를 준비하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }
    if (flattenWhite) {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, tw, th);
    }
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, tw, th);

    return {
      canvas,
      width: tw,
      height: th,
      label: `${name || '선택한 사진'} (${tw}x${th})`
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function canvasToCleanJpegUrl(canvas) {
  const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
  if (!dataUrl.startsWith('data:image/')) {
    throw new Error('사진 변환에 실패했습니다. 다른 사진으로 다시 시도해 주세요.');
  }
  return dataUrl;
}

function tonePhrases(tone, shop, product) {
  if (tone === 'warm') {
    return {
      greeting: `안녕하세요, 동네에서 매일 정성을 담아 준비하는 ${shop}입니다.`,
      hook: `오늘 ${shop}에 기분 좋은 향기가 가득합니다. 정성껏 준비한 ${product} 소식을 전해 드립니다.`,
      closing: '오가시는 길에 편한 마음으로 들러 주세요. 따뜻하게 맞이하겠습니다.',
      shortOpen: `오늘 ${shop}에서 정성껏 준비한 ${product}, 지금 바로 보여 드릴게요.`
    };
  }
  if (tone === 'concise') {
    return {
      greeting: `${shop} 오늘의 상품 안내입니다.`,
      hook: `${shop}에서 오늘 준비한 ${product} 소식을 간결하게 안내해 드립니다.`,
      closing: '방문 전 이용 조건을 확인해 주시면 더욱 편하게 이용하실 수 있습니다.',
      shortOpen: `${shop} 오늘의 메뉴 ${product} 핵심만 빠르게 안내해 드립니다.`
    };
  }
  return {
    greeting: `안녕하세요, ${shop}입니다.`,
    hook: `오늘 ${shop}에서 준비한 ${product} 소식을 정중히 전해 드립니다.`,
    closing: '언제나 믿고 찾아 주셔서 감사합니다. 오늘도 정성껏 준비해 두겠습니다.',
    shortOpen: `안녕하세요, ${shop}입니다. 오늘 준비한 ${product} 소개해 드립니다.`
  };
}

function buildPromoChannels(data, ctx) {
  const voice = tonePhrases(data.tone, data.shop, data.product);
  const priceText = data.price === null ? '[가격 입력]' : ctx.money(data.price);
  const condText = data.condition || '[이용 시간이나 구매 조건 입력]';
  const shopTag = makeHashtagWord(data.shop);
  const prodTag = makeHashtagWord(data.product);
  const tags = [
    shopTag ? `#${shopTag}` : '#[가게이름입력]',
    prodTag ? `#${prodTag}` : '#[상품명입력]',
    '#[동네이름입력]',
    '#[업종키워드입력]'
  ].join(' ');

  const insta = [
    `${data.product}, 오늘 ${data.shop}에서 만나실 수 있습니다.`,
    '',
    data.feature,
    voice.closing,
    '',
    `가게 이름  ${data.shop}`,
    `오늘 상품  ${data.product}`,
    `금액  ${priceText}`,
    `이용 안내  ${condText}`,
    '매장 위치  [동네 위치나 찾아오시는 길 입력]',
    '',
    tags
  ].join('\n');

  const blog = [
    `제목 제안  ${data.shop} 오늘의 메뉴 ${data.product} 준비 소식 안내드립니다`,
    '',
    voice.greeting,
    '[오늘 매장 분위기나 계절 인사를 한두 문장 덧붙여 주세요]',
    '',
    `오늘은 저희 매장에서 정성껏 준비한 ${data.product} 소식을 자세히 전해 드리려고 합니다.`,
    data.feature,
    '[사용한 재료나 준비 과정에서 손님께 알리고 싶은 사실을 한두 문장 적어 주세요]',
    '',
    '이용하실 때 참고하실 내용을 아래에 정리해 두었습니다.',
    `상품 이름  ${data.product}`,
    `금액 안내  ${priceText}`,
    `이용 조건  ${condText}`,
    '영업시간  [영업시간과 휴무일 입력]',
    '오시는 길  [상세 주소나 근처 건물 안내 입력]',
    '문의 방법  [전화번호나 공식 문의 창구 입력]',
    '',
    voice.closing
  ].join('\n');

  const daangn = [
    `[동네 이름 입력] 이웃님들 안녕하세요. ${data.shop}입니다.`,
    '',
    `오늘 매장에 ${data.product} 준비해 두었습니다.`,
    data.feature,
    '',
    `금액은 ${priceText}입니다.`,
    `이용 안내  ${condText}`,
    '',
    '저희 가게는 [근처 큰길이나 건물 기준 위치 입력] 쪽에 있습니다.',
    '산책하시거나 퇴근하시는 길에 편하게 들러 주세요.'
  ].join('\n');

  const kakao = [
    `[${data.shop} 오늘 소식]`,
    voice.greeting,
    '',
    `오늘의 상품은 ${data.product}입니다.`,
    data.feature,
    '',
    `금액  ${priceText}`,
    `안내  ${condText}`,
    '',
    '미리 챙겨 두기를 원하시면 [채팅 답장 또는 매장 전화번호 입력]으로 말씀해 주세요.'
  ].join('\n');

  const shortform = [
    '[장면 1  0초부터 3초까지 시선 끌기]',
    `화면  [${data.product} 전체 모습이나 가장 돋보이는 각도를 가까이 촬영한 장면]`,
    `자막  오늘 ${data.shop} ${data.product}`,
    `목소리  ${voice.shortOpen}`,
    '',
    '[장면 2  4초부터 10초까지 핵심 특징]',
    '화면  [상품의 질감이나 준비 과정을 가까이 보여 주는 손동작 장면]',
    `자막  ${data.feature}`,
    `목소리  ${data.feature}`,
    '',
    '[장면 3  11초부터 16초까지 금액과 이용 조건]',
    '화면  [포장된 모습이나 매장 진열대를 깔끔하게 비추는 장면]',
    `자막  금액 ${priceText}`,
    `자막  ${condText}`,
    `목소리  금액은 ${priceText}이며, ${condText}`,
    '',
    '[장면 4  17초부터 끝까지 방문 안내]',
    '화면  [가게 외부 간판과 입구가 잘 보이는 장면]',
    `자막  ${data.shop}  [동네 위치와 영업시간 입력]`,
    `목소리  ${voice.closing}`
  ].join('\n');

  return { insta, blog, daangn, kakao, shortform };
}

function buildPromoAiPrompt(data, channelId, draft, ctx) {
  const channelObj = PROMO_CHANNELS.find((c) => c.id === channelId) || PROMO_CHANNELS[0];
  const priceLine = data.price === null ? '미입력 (템플릿 표시 유지)' : `${ctx.money(data.price)} (숫자 변경 금지)`;
  const condLine = data.condition || '미입력 (템플릿 표시 유지)';
  const toneLabel = data.tone === 'warm'
    ? '다정하고 따뜻한 동네 인사'
    : data.tone === 'concise'
      ? '간결하고 또렷한 핵심 안내'
      : '담백하고 정중한 말투';

  return [
    `다음 가게 홍보 초안을 ${channelObj.label} 채널 특성에 맞게 자연스러운 한국어 존댓말로 다듬어 주세요.`,
    '',
    '[지켜야 할 원칙]',
    '1. 아래 원자료에 없는 재료, 효능, 할인, 위치, 수량을 절대 지어내지 마세요.',
    '2. 대괄호로 표시된 입력 자리는 사장님이 직접 채울 수 있도록 그대로 유지하세요.',
    '3. 금액과 수량 같은 숫자는 절대 계산하거나 바꾸지 마세요.',
    '4. 과장된 표현이나 대조형 구호를 쓰지 말고, 가운뎃점과 줄표, 쌍점 없이 깔끔하게 작성하세요.',
    '',
    '[원자료]',
    `가게 이름  ${data.shop}`,
    `오늘 상품  ${data.product}`,
    `금액  ${priceLine}`,
    `특징  ${data.feature}`,
    `이용 조건  ${condLine}`,
    `희망 문체  ${toneLabel}`,
    `대상 채널  ${channelObj.label}`,
    '',
    '[현재 완성 초안]',
    draft
  ].join('\n');
}

async function waitPosterFonts() {
  if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 1200))
      ]);
    } catch {
      return;
    }
  }
}

function makeGrayscaleCanvas(source) {
  const out = document.createElement('canvas');
  out.width = source.width;
  out.height = source.height;
  const g = out.getContext('2d');
  if (!g) return source;
  g.drawImage(source, 0, 0);
  try {
    const imgData = g.getImageData(0, 0, out.width, out.height);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const contrasted = Math.max(0, Math.min(255, Math.round((lum - 128) * 1.08 + 128)));
      d[i] = contrasted;
      d[i + 1] = contrasted;
      d[i + 2] = contrasted;
    }
    g.putImageData(imgData, 0, 0);
  } catch {
    return source;
  }
  return out;
}

function drawCoverImage(g, imgCanvas, dx, dy, dw, dh) {
  const sw = imgCanvas.width;
  const sh = imgCanvas.height;
  const srcRatio = sw / sh;
  const dstRatio = dw / dh;
  let sx = 0;
  let sy = 0;
  let sWidth = sw;
  let sHeight = sh;
  if (srcRatio > dstRatio) {
    sWidth = sh * dstRatio;
    sx = (sw - sWidth) / 2;
  } else {
    sHeight = sw / dstRatio;
    sy = (sh - sHeight) / 2;
  }
  g.save();
  g.beginPath();
  g.rect(dx, dy, dw, dh);
  g.clip();
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(imgCanvas, sx, sy, sWidth, sHeight, dx, dy, dw, dh);
  g.restore();
}

function splitWordByWidth(g, word, maxWidth) {
  const chunks = [];
  let current = '';
  for (const ch of word) {
    const next = current + ch;
    if (current && g.measureText(next).width > maxWidth) {
      chunks.push(current);
      current = ch;
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function wrapCanvasLines(g, rawText, maxWidth, maxLines) {
  const normalized = clean(rawText).replace(/\s+/g, ' ');
  if (!normalized) return [];
  const words = normalized.split(' ');
  const tokens = [];
  for (const w of words) {
    if (g.measureText(w).width <= maxWidth) {
      tokens.push(w);
    } else {
      tokens.push(...splitWordByWidth(g, w, maxWidth));
    }
  }
  const lines = [];
  let current = '';
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    const candidate = current ? `${current} ${token}` : token;
    if (!current || g.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = token;
    }
  }
  if (current) lines.push(current);
  if (!maxLines || lines.length <= maxLines) return lines;

  const trimmed = lines.slice(0, maxLines);
  let last = trimmed[maxLines - 1];
  while (last.length > 1 && g.measureText(`${last}...`).width > maxWidth) {
    last = last.slice(0, -1).trimEnd();
  }
  trimmed[maxLines - 1] = `${last}...`;
  return trimmed;
}

function posterFont(weight, size) {
  return `${weight} ${size}px "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif`;
}

function fitTitleSpec(g, title, maxWidth, sizes, maxLines) {
  for (const size of sizes) {
    g.font = posterFont(700, size);
    const lines = wrapCanvasLines(g, title, maxWidth, maxLines + 1);
    if (lines.length <= maxLines) {
      return { size, lines };
    }
  }
  const minSize = sizes[sizes.length - 1];
  g.font = posterFont(700, minSize);
  return { size: minSize, lines: wrapCanvasLines(g, title, maxWidth, maxLines) };
}

function getPosterPalette(colorMode) {
  if (colorMode === 'light') {
    return {
      bg: '#ffffff',
      fg: '#111111',
      sub: '#4a4a4a',
      line: '#111111',
      softLine: '#dcdcdc',
      panel: 'rgba(255, 255, 255, 0.94)',
      badgeBg: 'rgba(255, 255, 255, 0.9)',
      grayscale: false
    };
  }
  if (colorMode === 'mono') {
    return {
      bg: '#0e0e0e',
      fg: '#f5f5f3',
      sub: '#c7c7c2',
      line: '#f5f5f3',
      softLine: '#383838',
      panel: 'rgba(14, 14, 14, 0.9)',
      badgeBg: 'rgba(14, 14, 14, 0.82)',
      grayscale: true
    };
  }
  return {
    bg: '#111111',
    fg: '#ffffff',
    sub: '#cccccc',
    line: '#ffffff',
    softLine: '#333333',
    panel: 'rgba(17, 17, 17, 0.9)',
    badgeBg: 'rgba(17, 17, 17, 0.82)',
    grayscale: false
  };
}

function drawTextBlock(g, info, palette, box) {
  const { x, y, w, h } = box;
  let cursorY = y;
  g.textBaseline = 'top';
  g.textAlign = 'left';

  g.font = posterFont(600, 26);
  g.fillStyle = palette.sub;
  const shopLine = wrapCanvasLines(g, info.shop, info.priceText ? w * 0.62 : w, 1)[0] || '';
  g.fillText(shopLine, x, cursorY);

  if (info.priceText) {
    g.font = posterFont(700, 32);
    g.fillStyle = palette.fg;
    g.textAlign = 'right';
    const priceLine = wrapCanvasLines(g, info.priceText, w * 0.36, 1)[0] || '';
    g.fillText(priceLine, x + w, cursorY - 3);
    g.textAlign = 'left';
  }

  cursorY += 46;
  g.fillStyle = palette.softLine;
  g.fillRect(x, cursorY, w, 1.5);
  cursorY += 26;

  const titleSpec = fitTitleSpec(g, info.product, w, [62, 54, 46, 40], 2);
  g.font = posterFont(700, titleSpec.size);
  g.fillStyle = palette.fg;
  const titleStep = Math.round(titleSpec.size * 1.24);
  for (const line of titleSpec.lines) {
    g.fillText(line, x, cursorY);
    cursorY += titleStep;
  }

  cursorY += 18;
  const remainForBody = y + h - cursorY;
  const hasCond = Boolean(info.condition);
  const condReserve = hasCond ? 76 : 0;
  const featureMaxLines = Math.max(1, Math.min(3, Math.floor((remainForBody - condReserve) / 42)));

  g.font = posterFont(400, 29);
  g.fillStyle = palette.fg;
  const featureLines = wrapCanvasLines(g, info.feature, w, featureMaxLines);
  for (const line of featureLines) {
    g.fillText(line, x, cursorY);
    cursorY += 42;
  }

  if (hasCond && y + h - cursorY >= 36) {
    const condY = Math.max(cursorY + 14, y + h - 64);
    g.font = posterFont(500, 24);
    g.fillStyle = palette.sub;
    const condMaxLines = y + h - condY >= 64 ? 2 : 1;
    const condLines = wrapCanvasLines(g, info.condition, w, condMaxLines);
    let cy = condY;
    for (const line of condLines) {
      if (cy + 28 > y + h + 4) break;
      g.fillText(line, x, cy);
      cy += 32;
    }
  }
}

async function renderPosterCanvas(photoCanvas, data, ctx) {
  await waitPosterFonts();
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  if (!g) {
    throw new Error('포스터 도구를 준비하지 못했습니다.');
  }

  const palette = getPosterPalette(data.color);
  const picture = palette.grayscale ? makeGrayscaleCanvas(photoCanvas) : photoCanvas;
  const info = {
    shop: data.shop,
    product: data.product,
    priceText: data.price === null ? '' : ctx.money(data.price),
    feature: data.feature,
    condition: data.condition
  };

  g.fillStyle = palette.bg;
  g.fillRect(0, 0, W, H);

  if (data.layout === 'frame') {
    g.strokeStyle = palette.softLine;
    g.lineWidth = 2;
    g.strokeRect(42, 42, W - 84, H - 84);

    drawCoverImage(g, picture, 84, 84, W - 168, 706);
    g.strokeStyle = palette.line;
    g.lineWidth = 1.5;
    g.strokeRect(84, 84, W - 168, 706);

    drawTextBlock(g, info, palette, {
      x: 84,
      y: 830,
      w: W - 168,
      h: 444
    });
  } else if (data.layout === 'overlay') {
    drawCoverImage(g, picture, 0, 0, W, H);

    g.font = posterFont(600, 26);
    const badgeLabel = wrapCanvasLines(g, info.shop, 640, 1)[0] || info.shop;
    const badgeWidth = Math.min(720, Math.ceil(g.measureText(badgeLabel).width) + 56);
    g.fillStyle = palette.badgeBg;
    g.fillRect(64, 64, badgeWidth, 58);
    g.strokeStyle = palette.line;
    g.lineWidth = 1.5;
    g.strokeRect(64, 64, badgeWidth, 58);
    g.fillStyle = palette.fg;
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillText(badgeLabel, 92, 93);

    const cardX = 56;
    const cardY = 816;
    const cardW = W - 112;
    const cardH = 478;
    g.fillStyle = palette.panel;
    g.fillRect(cardX, cardY, cardW, cardH);
    g.strokeStyle = palette.line;
    g.lineWidth = 2;
    g.strokeRect(cardX, cardY, cardW, cardH);

    drawTextBlock(g, info, palette, {
      x: cardX + 48,
      y: cardY + 42,
      w: cardW - 96,
      h: cardH - 80
    });
  } else {
    const photoH = 812;
    drawCoverImage(g, picture, 0, 0, W, photoH);
    g.fillStyle = palette.line;
    g.fillRect(0, photoH, W, 2);

    drawTextBlock(g, info, palette, {
      x: 76,
      y: photoH + 46,
      w: W - 152,
      h: H - photoH - 92
    });
  }

  if (data.color === 'light') {
    g.strokeStyle = '#dcdcdc';
    g.lineWidth = 2;
    g.strokeRect(1, 1, W - 2, H - 2);
  }

  return canvas;
}

function canvasToPngBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('포스터 이미지 파일을 만들지 못했습니다.'));
    }, 'image/png');
  });
}

export function promo(ctx) {
  const root = ctx.root;
  const profile = readPublicProfile(ctx);
  const canLoadProfile = hasPublicProfile(profile);

  root.innerHTML = `
    <h2>홍보글과 포스터</h2>
    <p class="lead">오늘 알릴 상품과 사진 한 장으로 채널별 홍보글 다섯 가지와 매장 포스터를 바로 만듭니다.</p>
    <div class="actions">
      <button type="button" id="p-fill-example">예시 채우기</button>
      <button type="button" id="p-reset">새로 쓰기</button>
      <button type="button" id="p-load-profile" ${canLoadProfile ? '' : 'hidden'}>가게 기본 정보 채우기</button>
    </div>
    <p class="note" id="p-example-note" hidden>예시 내용으로 채워져 있습니다. 실제 상품 정보로 고치거나 새로 쓰기를 눌러 작성해 주세요.</p>
    <div class="split">
      <section class="stack">
        <div class="stack">
          <label for="p-photo">상품 사진 (선택, JPG, PNG, WebP)</label>
          <input type="file" id="p-photo" accept="image/jpeg,image/png,image/webp">
          <div class="row">
            <span class="muted" id="p-photo-status">사진을 넣지 않으면 글자 전용 모드로 홍보글 다섯 가지를 만듭니다.</span>
            <button type="button" id="p-photo-clear" hidden>사진 빼기</button>
          </div>
        </div>
        <div class="pair">
          <div class="stack">
            <label for="p-shop">가게 이름</label>
            <input type="text" id="p-shop" maxlength="60" placeholder="온기 베이커리">
          </div>
          <div class="stack">
            <label for="p-product">오늘의 상품명</label>
            <input type="text" id="p-product" maxlength="70" placeholder="이즈니 버터 소금빵">
          </div>
        </div>
        <div class="pair">
          <div class="stack">
            <label for="p-price">금액 (원 단위 정수, 선택)</label>
            <input type="text" id="p-price" inputmode="numeric" maxlength="12" placeholder="3800">
          </div>
          <div class="stack">
            <label for="p-tone">문체</label>
            <select id="p-tone">
              <option value="polite">담백하고 정중한 말투</option>
              <option value="warm">다정하고 따뜻한 동네 인사</option>
              <option value="concise">간결하고 또렷한 핵심 안내</option>
            </select>
          </div>
        </div>
        <div class="stack">
          <label for="p-feature">상품 특징</label>
          <textarea id="p-feature" rows="3" maxlength="220" placeholder="오늘 실제로 준비한 재료나 맛, 특징을 적어 주세요."></textarea>
        </div>
        <div class="stack">
          <label for="p-condition">이용 조건 (선택)</label>
          <input type="text" id="p-condition" maxlength="140" placeholder="오후 1시 이후 방문 포장 가능, 1인 4개 한정">
        </div>
        <div class="pair">
          <div class="stack">
            <label for="p-color">포스터 색상</label>
            <select id="p-color">
              <option value="dark">검정 배경과 흰 글자</option>
              <option value="light">흰 배경과 검정 글자</option>
              <option value="mono">흑백 사진과 깊은 먹색</option>
            </select>
          </div>
          <div class="stack">
            <label for="p-layout">포스터 배치</label>
            <select id="p-layout">
              <option value="split">위쪽 사진과 아래쪽 글자</option>
              <option value="frame">여백 액자와 가운데 사진</option>
              <option value="overlay">전체 사진 위 글자 카드</option>
            </select>
          </div>
        </div>
        <p class="error" id="p-error" hidden></p>
        <div class="actions">
          <button type="button" class="primary" id="p-generate">홍보글 만들기</button>
        </div>
      </section>

      <section class="result stack">
        <p class="muted" id="p-empty">가게 이름과 오늘의 상품명, 특징을 입력하고 홍보글 만들기를 눌러 주세요.</p>
        <div class="stack" id="p-result-body" hidden>
          <div class="actions" id="p-tabs"></div>
          <p class="note">대괄호로 표시된 자리는 사실에 맞게 직접 채워 써 주세요.</p>
          <div class="output" id="p-output"></div>
          <div class="actions">
            <button type="button" class="primary" id="p-copy-one">이 홍보글 복사</button>
            <button type="button" id="p-copy-all">다섯 가지 전체 복사</button>
          </div>
          <div class="stack" id="p-poster-wrap" hidden>
            <h3>매장 포스터 미리보기</h3>
            <p class="muted">1080x1350 고해상도 이미지입니다. 사진의 촬영 기기와 위치 정보는 제외되었습니다.</p>
            <canvas id="p-poster-view" role="img" aria-label="매장 포스터 미리보기" aria-describedby="p-poster-desc" width="1080" height="1350" style="width:100%;max-width:380px;height:auto;display:block;border:1px solid #d8d8d8;"></canvas>
            <p class="muted" id="p-poster-desc"></p>
            <div class="actions">
              <button type="button" class="primary" id="p-download-poster">포스터 이미지 내려받기</button>
            </div>
          </div>
          <p class="note" id="p-text-mode-note" hidden>사진 미지정 글자 모드로 작성되었습니다. 사진을 함께 고르면 매장 포스터 이미지도 바로 내려받을 수 있습니다.</p>
          <div id="p-ai-box"></div>
        </div>
      </section>
    </div>
  `;

  const elPhoto = root.querySelector('#p-photo');
  const elPhotoStatus = root.querySelector('#p-photo-status');
  const elPhotoClear = root.querySelector('#p-photo-clear');
  const elShop = root.querySelector('#p-shop');
  const elProduct = root.querySelector('#p-product');
  const elPrice = root.querySelector('#p-price');
  const elTone = root.querySelector('#p-tone');
  const elFeature = root.querySelector('#p-feature');
  const elCondition = root.querySelector('#p-condition');
  const elColor = root.querySelector('#p-color');
  const elLayout = root.querySelector('#p-layout');
  const elError = root.querySelector('#p-error');
  const elExampleNote = root.querySelector('#p-example-note');
  const elEmpty = root.querySelector('#p-empty');
  const elResultBody = root.querySelector('#p-result-body');
  const elTabs = root.querySelector('#p-tabs');
  const elOutput = root.querySelector('#p-output');
  const elPosterWrap = root.querySelector('#p-poster-wrap');
  const elPosterView = root.querySelector('#p-poster-view');
  const elDownloadPoster = root.querySelector('#p-download-poster');
  const elTextModeNote = root.querySelector('#p-text-mode-note');
  const elAiBox = root.querySelector('#p-ai-box');
  const elGenerate = root.querySelector('#p-generate');

  let photoCanvas = null;
  let photoBusy = false;
  let photoSeq = 0;
  let renderSeq = 0;
  let channels = null;
  let lastFormData = null;
  let activeChannel = 'insta';
  let posterBlob = null;
  let posterFilename = '';

  function showError(msg) {
    elError.textContent = msg;
    elError.hidden = !msg;
  }

  function invalidateResults(guideMessage) {
    renderSeq += 1;
    channels = null;
    lastFormData = null;
    posterBlob = null;
    posterFilename = '';
    elResultBody.hidden = true;
    elPosterWrap.hidden = true;
    elTextModeNote.hidden = true;
    elOutput.textContent = '';
    elAiBox.replaceChildren();
    elEmpty.textContent = guideMessage || '내용이 바뀌었습니다. 홍보글 만들기를 다시 눌러 결과를 갱신해 주세요.';
    elEmpty.hidden = false;
  }

  function resetPhotoState(statusText) {
    photoSeq += 1;
    photoBusy = false;
    photoCanvas = null;
    elPhoto.value = '';
    elPhotoClear.hidden = true;
    elPhotoStatus.textContent = statusText || '사진을 넣지 않으면 글자 전용 모드로 홍보글 다섯 가지를 만듭니다.';
  }

  function applyProfileDefaults() {
    elShop.value = profile.shop;
    elProduct.value = profile.service;
    elPrice.value = extractInitialPrice(profile.price);
    elTone.value = matchProfileTone(profile.tone);
    elFeature.value = '';
    elCondition.value = '';
    elColor.value = 'dark';
    elLayout.value = 'split';
  }

  function renderTabsAndChannel() {
    if (!channels || !lastFormData) return;
    elTabs.replaceChildren();
    for (const ch of PROMO_CHANNELS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      if (ch.id === activeChannel) btn.className = 'primary';
      btn.textContent = ch.label;
      btn.addEventListener('click', () => {
        if (activeChannel === ch.id || !channels) return;
        activeChannel = ch.id;
        renderTabsAndChannel();
      });
      elTabs.appendChild(btn);
    }
    const text = channels[activeChannel] || '';
    elOutput.textContent = text;
    ctx.ai(elAiBox, buildPromoAiPrompt(lastFormData, activeChannel, text, ctx));
  }

  applyProfileDefaults();

  const watchedInputs = [elShop, elProduct, elPrice, elTone, elFeature, elCondition, elColor, elLayout];
  for (const input of watchedInputs) {
    const evtName = input.tagName === 'SELECT' ? 'change' : 'input';
    input.addEventListener(evtName, () => {
      showError('');
      invalidateResults('입력 내용이 바뀌었습니다. 홍보글 만들기를 눌러 새 결과를 확인해 주세요.');
    });
  }

  elPhoto.addEventListener('change', async () => {
    showError('');
    invalidateResults('사진 선택이 바뀌었습니다. 홍보글 만들기를 다시 눌러 주세요.');
    const file = elPhoto.files && elPhoto.files[0];
    if (!file) {
      resetPhotoState();
      return;
    }

    photoSeq += 1;
    const mySeq = photoSeq;
    photoBusy = true;
    photoCanvas = null;
    elPhotoClear.hidden = true;
    elPhotoStatus.textContent = '사진을 확인하고 정리하는 중입니다...';

    try {
      const cleanImg = await loadCleanPhoto(file, 1600, false);
      if (!root.isConnected || mySeq !== photoSeq) return;
      photoCanvas = cleanImg.canvas;
      photoBusy = false;
      elPhotoClear.hidden = false;
      elPhotoStatus.textContent = `준비된 사진  ${cleanImg.label}`;
    } catch (err) {
      if (!root.isConnected || mySeq !== photoSeq) return;
      resetPhotoState('사진을 넣지 않으면 글자 전용 모드로 홍보글 다섯 가지를 만듭니다.');
      showError(err && err.message ? err.message : '사진 파일을 처리하지 못했습니다.');
    }
  });

  elPhotoClear.addEventListener('click', () => {
    showError('');
    resetPhotoState();
    invalidateResults('사진을 뺐습니다. 홍보글 만들기를 다시 눌러 주세요.');
  });

  root.querySelector('#p-fill-example').addEventListener('click', () => {
    showError('');
    resetPhotoState('예시 모드입니다. 직접 사진을 고르면 포스터 이미지도 함께 시험해 보실 수 있습니다.');
    elExampleNote.hidden = false;
    elShop.value = PROMO_EXAMPLE.shop;
    elProduct.value = PROMO_EXAMPLE.product;
    elPrice.value = PROMO_EXAMPLE.price;
    elFeature.value = PROMO_EXAMPLE.feature;
    elCondition.value = PROMO_EXAMPLE.condition;
    elTone.value = PROMO_EXAMPLE.tone;
    elColor.value = PROMO_EXAMPLE.color;
    elLayout.value = PROMO_EXAMPLE.layout;
    invalidateResults('예시 내용을 채웠습니다. 홍보글 만들기를 눌러 결과를 확인해 주세요.');
  });

  root.querySelector('#p-reset').addEventListener('click', () => {
    showError('');
    resetPhotoState();
    elExampleNote.hidden = true;
    elShop.value = '';
    elProduct.value = '';
    elPrice.value = '';
    elFeature.value = '';
    elCondition.value = '';
    elTone.value = 'polite';
    elColor.value = 'dark';
    elLayout.value = 'split';
    invalidateResults('새로 작성할 상품 정보를 입력하고 홍보글 만들기를 눌러 주세요.');
  });

  root.querySelector('#p-load-profile').addEventListener('click', () => {
    showError('');
    resetPhotoState();
    elExampleNote.hidden = true;
    applyProfileDefaults();
    invalidateResults('가게 기본 정보를 채웠습니다. 오늘의 특징을 적고 홍보글 만들기를 눌러 주세요.');
  });

  elGenerate.addEventListener('click', async () => {
    showError('');
    if (photoBusy) {
      showError('사진을 정리하고 있습니다. 잠시 후 다시 눌러 주세요.');
      return;
    }

    const shop = clean(elShop.value);
    const product = clean(elProduct.value);
    const feature = clean(elFeature.value);
    const condition = clean(elCondition.value);

    if (!shop) {
      invalidateResults();
      showError('가게 이름을 입력해 주세요.');
      elShop.focus();
      return;
    }
    if (!product) {
      invalidateResults();
      showError('오늘의 상품명을 입력해 주세요.');
      elProduct.focus();
      return;
    }
    const priceCheck = parsePriceInput(elPrice.value);
    if (!priceCheck.ok) {
      invalidateResults();
      showError(priceCheck.error);
      elPrice.focus();
      return;
    }
    if (!feature) {
      invalidateResults();
      showError('손님께 알릴 상품 특징을 한 줄 이상 입력해 주세요.');
      elFeature.focus();
      return;
    }
    {
      const posterEl = root.querySelector('#p-poster-view');
      const posterDescEl = root.querySelector('#p-poster-desc');
      const posterPrice = priceCheck.empty ? '' : `${priceCheck.value.toLocaleString('ko-KR')}원`;
      const posterParts = [`상호 ${shop}`, `상품 ${product}`];
      if (posterPrice) posterParts.push(`금액 ${posterPrice}`);
      if (condition) posterParts.push(`이용 조건 ${condition}`);
      const posterSummary = `포스터에 표시된 내용입니다. ${posterParts.join(', ')}`;
      if (posterEl) {
        posterEl.setAttribute('aria-label', `${shop} ${product}${posterPrice ? ` ${posterPrice}` : ''} 매장 포스터`);
        posterEl.textContent = posterSummary;
      }
      if (posterDescEl) {
        posterDescEl.textContent = posterSummary;
      }
    }

    renderSeq += 1;
    const myRenderSeq = renderSeq;
    const formData = {
      shop,
      product,
      price: priceCheck.empty ? null : priceCheck.value,
      feature,
      condition,
      tone: elTone.value,
      color: elColor.value,
      layout: elLayout.value
    };

    channels = buildPromoChannels(formData, ctx);
    lastFormData = formData;
    posterBlob = null;
    posterFilename = '';
    elEmpty.hidden = true;
    elResultBody.hidden = false;
    renderTabsAndChannel();

    if (!photoCanvas) {
      elPosterWrap.hidden = true;
      elTextModeNote.hidden = false;
      ctx.toast('다섯 가지 홍보글을 완성했습니다.');
      return;
    }

    elTextModeNote.hidden = true;
    elPosterWrap.hidden = true;
    elGenerate.disabled = true;
    elDownloadPoster.disabled = true;

    try {
      const rendered = await renderPosterCanvas(photoCanvas, formData, ctx);
      if (!root.isConnected || myRenderSeq !== renderSeq) return;
      const blob = await canvasToPngBlob(rendered);
      if (!root.isConnected || myRenderSeq !== renderSeq) return;

      const viewCtx = elPosterView.getContext('2d');
      if (viewCtx) {
        viewCtx.clearRect(0, 0, elPosterView.width, elPosterView.height);
        viewCtx.drawImage(rendered, 0, 0);
      }
      posterBlob = blob;
      posterFilename = `${safeFileSlug(shop, 'shop')}_${safeFileSlug(product, 'poster')}_${ctx.today()}.png`;
      elDownloadPoster.disabled = false;
      elPosterWrap.hidden = false;
      ctx.toast('홍보글 다섯 가지와 매장 포스터를 완성했습니다.');
    } catch (err) {
      if (!root.isConnected || myRenderSeq !== renderSeq) return;
      elPosterWrap.hidden = true;
      showError(err && err.message ? err.message : '포스터 이미지를 만드는 중 문제가 생겼습니다.');
    } finally {
      if (root.isConnected) {
        elGenerate.disabled = false;
      }
    }
  });

  root.querySelector('#p-copy-one').addEventListener('click', () => {
    if (!channels) return;
    const currentText = channels[activeChannel] || '';
    if (!currentText) return;
    ctx.copy(currentText);
  });

  root.querySelector('#p-copy-all').addEventListener('click', () => {
    if (!channels) return;
    const combined = PROMO_CHANNELS
      .map((ch) => `[${ch.label}]\n${channels[ch.id]}`)
      .join('\n\n\n');
    ctx.copy(combined);
  });

  elDownloadPoster.addEventListener('click', () => {
    if (!posterBlob || !posterFilename) return;
    ctx.download(posterFilename, posterBlob, 'image/png');
  });
}

const STANDALONE_SITE_SCRIPT = `
(function () {
  var dateEl = document.getElementById('res-date');
  var timeEl = document.getElementById('res-time');
  var partyEl = document.getElementById('res-party');
  var guestEl = document.getElementById('res-guest');
  var memoEl = document.getElementById('res-memo');
  var buildBtn = document.getElementById('res-build');
  var errEl = document.getElementById('res-error');
  var boxEl = document.getElementById('res-box');
  var textEl = document.getElementById('res-text');
  var confirmEl = document.getElementById('res-confirm');
  var statusEl = document.getElementById('res-status');
  var copyBtn = document.getElementById('res-copy');
  var mailBtn = document.getElementById('res-mail');
  var linkBtn = document.getElementById('res-link');
  var shopEl = document.getElementById('site-shop-name');
  var emailEl = document.getElementById('public-email');
  var urlEl = document.getElementById('public-booking-url');

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  var isPreview = Boolean(copyBtn && copyBtn.getAttribute('data-preview') === '1');
  var builtSnap = null;
  function kstNow() {
    var d = new Date(Date.now() + 32400000);
    return { date: d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()), time: pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes()) };
  }
  function localToday() {
    return kstNow().date;
  }

  function minAllowedDate() {
    var base = dateEl.getAttribute('data-min-date') || '';
    var nowStr = localToday();
    return base > nowStr ? base : nowStr;
  }

  function formatKoreanDate(ymd) {
    var parts = ymd.split('-');
    if (parts.length !== 3) return ymd;
    return parts[0] + '년 ' + Number(parts[1]) + '월 ' + Number(parts[2]) + '일';
  }

  function formatKoreanTime(hm) {
    var parts = hm.split(':');
    if (parts.length < 2) return hm;
    return Number(parts[0]) + '시 ' + pad2(Number(parts[1])) + '분';
  }

  function setError(msg) {
    errEl.textContent = msg;
    errEl.hidden = !msg;
  }

  function setStatus(msg) {
    statusEl.textContent = msg;
    statusEl.hidden = !msg;
  }

  function clearBuiltRequest() {
    boxEl.hidden = true;
    textEl.textContent = '';
    confirmEl.checked = false;
    setStatus('');
  }

  function copyPlain(text, onDone) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        onDone(true);
      }, function () {
        fallbackCopy(text, onDone);
      });
      return;
    }
    fallbackCopy(text, onDone);
  }

  function fallbackCopy(text, onDone) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      onDone(Boolean(ok));
    } catch (e) {
      onDone(false);
    }
  }

  var initialMin = minAllowedDate();
  dateEl.min = initialMin;
  if (!dateEl.value || dateEl.value < initialMin) {
    dateEl.value = initialMin;
  }

  var watchList = [dateEl, timeEl, partyEl, guestEl, memoEl];
  for (var i = 0; i < watchList.length; i += 1) {
    watchList[i].addEventListener('input', function () {
      setError('');
      clearBuiltRequest();
    });
    watchList[i].addEventListener('change', function () {
      setError('');
      clearBuiltRequest();
    });
  }

  buildBtn.addEventListener('click', function () {
    setError('');
    setStatus('');
    var minDate = minAllowedDate();
    dateEl.min = minDate;

    var dateVal = (dateEl.value || '').trim();
    var timeVal = (timeEl.value || '').trim();
    var partyRaw = (partyEl.value || '').trim();
    var guestVal = (guestEl.value || '').trim();
    var memoVal = (memoEl.value || '').trim();

    if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(dateVal)) {
      clearBuiltRequest();
      setError('방문 희망 날짜를 선택해 주세요.');
      return;
    }
    if (dateVal < minDate) {
      clearBuiltRequest();
      setError('지난 날짜는 선택할 수 없습니다. 오늘 이후 날짜를 골라 주세요.');
      return;
    }
    if (!/^([01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d)?$/.test(timeVal)) {
      clearBuiltRequest();
      return setError('방문 희망 시간을 선택해 주세요.');
    }
    var nowKst = kstNow();
    if (dateVal === nowKst.date && timeVal.slice(0, 5) < nowKst.time) {
      clearBuiltRequest();
      return setError('오늘 이미 지난 시간은 선택할 수 없습니다. 현재 시각 이후로 골라 주세요.');
    }
    if (!/^\\d+$/.test(partyRaw)) {
      clearBuiltRequest();
      setError('방문 인원을 1명 이상의 정수로 입력해 주세요.');
      return;
    }
    var partyNum = Number(partyRaw);
    if (!Number.isSafeInteger(partyNum) || partyNum < 1 || partyNum > 50) {
      clearBuiltRequest();
      setError('방문 인원은 1명부터 50명 사이로 입력해 주세요.');
      return;
    }
    if (!guestVal) {
      clearBuiltRequest();
      setError('신청자 성함과 회신받을 연락처를 적어 주세요.');
      return;
    }

    var shopName = shopEl ? (shopEl.textContent || '').trim() : '';
    var lines = [
      '[' + shopName + ' 예약 신청 요청문]',
      '아래 내용으로 방문 예약을 신청합니다.',
      '',
      '희망 날짜  ' + formatKoreanDate(dateVal),
      '희망 시간  ' + formatKoreanTime(timeVal),
      '방문 인원  ' + partyNum + '명',
      '신청자 정보  ' + guestVal
    ];
    if (memoVal) {
      lines.push('요청 메모  ' + memoVal);
    }
    lines.push('');
    lines.push('예약 가능 여부를 알려 주시면 감사하겠습니다. 가게의 확인 회신을 받은 뒤 예약이 확정됩니다.');

    textEl.textContent = lines.join('\\n');
    builtSnap = { kstDate: nowKst.date, date: dateVal, time: timeVal.slice(0, 5) };
    confirmEl.checked = false;
    boxEl.hidden = false;
    if (isPreview) setStatus('미리보기에서는 요청문 확인만 가능하며 복사와 메일 보내기 및 예약 페이지 이동은 비활성화됩니다.');
  });
  if (isPreview) {
    if (urlEl) urlEl.addEventListener('click', function (e) { e.preventDefault(); });
    [copyBtn, mailBtn, linkBtn].forEach(function (b) { if (b) b.disabled = true; });
    return;
  }
  function canSendNow() {
    var now = kstNow(), minDate = minAllowedDate();
    dateEl.min = minDate;
    var curDate = (dateEl.value || '').trim(), curTime = (timeEl.value || '').trim().slice(0, 5);
    var expired = curDate < minDate || (curDate === now.date && curTime < now.time);
    if (!builtSnap || expired || curDate !== builtSnap.date || curTime !== builtSnap.time || now.date !== builtSnap.kstDate) {
      builtSnap = null;
      clearBuiltRequest();
      setError(expired ? '선택한 방문 희망 일시가 이미 지났습니다. 현재 시각 이후로 다시 골라 요청문을 새로 만들어 주세요.' : '날짜나 시간 정보가 변경되었습니다. 방문 희망 일시를 다시 확인하고 요청문을 새로 만들어 주세요.');
      return false;
    }
    return true;
  }

  if (copyBtn) {
    copyBtn.addEventListener('click', function () {
      var body = textEl.textContent || '';
      if (!body || !canSendNow()) return;
      copyPlain(body, function (ok) {
        setStatus(ok ? '요청문을 복사했습니다. 원하시는 창구에 붙여넣어 제출해 주세요.' : '자동 복사가 제한된 환경입니다. 위 요청문을 직접 선택해 복사해 주세요.');
      });
    });
  }

  if (mailBtn && emailEl) {
    mailBtn.addEventListener('click', function () {
      var body = textEl.textContent || '';
      if (!body || !canSendNow()) return;
      if (!confirmEl.checked) {
        setStatus('먼저 아래 신청 내용 확인란에 표시해 주세요.');
        return;
      }
      var addr = (emailEl.textContent || '').trim();
      var shopName = shopEl ? (shopEl.textContent || '').trim() : '';
      if (!addr || addr.indexOf('@') < 1) return;
      var subject = '[' + shopName + '] 예약 신청 문의';
      var href = 'mailto:' + encodeURIComponent(addr) + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
      setStatus('메일 작성 창을 엽니다. 내용을 확인한 뒤 메일 앱에서 직접 보내기를 눌러 주세요.');
      window.location.href = href;
    });
  }

  if (linkBtn && urlEl) {
    linkBtn.addEventListener('click', function () {
      var body = textEl.textContent || '';
      if (!body || !canSendNow()) return;
      if (!confirmEl.checked) {
        setStatus('먼저 아래 신청 내용 확인란에 표시해 주세요.');
        return;
      }
      var targetHref = urlEl.getAttribute('href') || '';
      if (targetHref.indexOf('https://') !== 0) return;
      copyPlain(body, function (ok) {
        try { window.open(targetHref, '_blank', 'noopener,noreferrer'); } catch (e) {}
        statusEl.textContent = (ok ? '요청문을 복사했습니다. ' : '자동 복사가 제한된 환경입니다. 위 요청문을 복사한 뒤 ') + '공식 예약 페이지에서 직접 제출을 완료해 주세요. ';
        var a = document.createElement('a');
        a.href = targetHref;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = '공식 예약 페이지 열기';
        statusEl.appendChild(a);
        statusEl.hidden = false;
      });
    });
  }
})();
`;

function buildStandaloneSiteHtml(data, isPreview = false) {
  const shopEsc = escFull(data.shop);
  const introEsc = escFull(data.intro);
  const hoursEsc = escFull(data.hours);
  const todayEsc = escFull(data.todayStr);

  const photoSection = data.photoDataUrl
    ? `
      <figure class="hero">
        <img src="${escFull(data.photoDataUrl)}" alt="${shopEsc} 대표 사진">
      </figure>`
    : '';

  const menuRows = data.menus
    .map((item) => `
          <li class="menu-row">
            <span class="menu-name">${escFull(item.name)}</span>
            <span class="menu-price">${escFull(item.priceText)}</span>
          </li>`)
    .join('');

  const contactItems = [];
  if (data.bookingUrl) {
    const u = escFull(data.bookingUrl);
    contactItems.push(`
          <div class="info-item">
            <div class="info-label">공식 예약 페이지</div>
            <div class="info-val">${isPreview ? `<a id="public-booking-url" aria-disabled="true" style="opacity:0.55;cursor:not-allowed;text-decoration:none;">${u}</a><div class="notice" style="margin-top:4px;margin-bottom:0;">미리보기에서는 공식 예약 페이지 연결이 비활성화됩니다.</div>` : `<a id="public-booking-url" href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`}</div>
          </div>`);
  }
  if (data.bookingEmail) {
    const em = escFull(data.bookingEmail);
    contactItems.push(`
          <div class="info-item">
            <div class="info-label">예약 문의 이메일</div>
            <div class="info-val"><span id="public-email">${em}</span></div>
          </div>`);
  }

  const dis = isPreview ? ' disabled aria-disabled="true" style="opacity:0.5;cursor:not-allowed;"' : '';
  const actionButtons = [`<button type="button" id="res-copy"${isPreview ? ' data-preview="1"' : ''}${dis}>요청문만 복사</button>`];
  if (data.bookingEmail) actionButtons.push(`<button type="button" class="solid" id="res-mail"${dis}>메일 앱 열어 직접 보내기</button>`);
  if (data.bookingUrl) actionButtons.push(`<button type="button" class="solid" id="res-link"${dis}>복사하고 공식 예약 페이지로 이동</button>`);

  return `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${shopEsc}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body {
      margin: 0;
      background: #ffffff;
      color: #111111;
      font-family: "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif;
      line-height: 1.6;
      -webkit-font-smoothing: antialiased;
    }
    .page {
      max-width: 880px;
      margin: 0 auto;
      padding: 48px 24px 80px;
    }
    header {
      border-bottom: 2px solid #111111;
      padding-bottom: 28px;
      margin-bottom: 36px;
    }
    .eyebrow {
      font-size: 0.82rem;
      letter-spacing: 0.08em;
      color: #555555;
      margin: 0 0 10px;
    }
    h1 {
      font-size: clamp(2.2rem, 6vw, 4rem);
      line-height: 1.12;
      letter-spacing: -0.03em;
      margin: 0 0 18px;
      font-weight: 700;
      word-break: keep-all;
      overflow-wrap: anywhere;
    }
    .intro {
      font-size: clamp(1.05rem, 2.2vw, 1.25rem);
      color: #222222;
      margin: 0;
      max-width: 680px;
      white-space: pre-line;
    }
    .hero {
      margin: 0 0 40px;
      border: 1px solid #111111;
      background: #f6f6f6;
    }
    .hero img {
      display: block;
      width: 100%;
      max-height: 520px;
      object-fit: cover;
    }
    section {
      border-top: 1px solid #d8d8d8;
      padding: 32px 0;
    }
    h2 {
      font-size: 1.35rem;
      letter-spacing: -0.02em;
      margin: 0 0 20px;
      font-weight: 700;
    }
    .info-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 20px;
    }
    .info-item {
      border-left: 2px solid #111111;
      padding-left: 14px;
    }
    .info-label {
      font-size: 0.85rem;
      color: #555555;
      margin-bottom: 4px;
    }
    .info-val {
      font-size: 1rem;
      color: #111111;
      white-space: pre-line;
      word-break: break-all;
    }
    .info-val a {
      color: #111111;
      text-decoration: underline;
    }
    .menu-list {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .menu-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 16px;
      padding: 13px 0;
      border-bottom: 1px solid #ececec;
    }
    .menu-name {
      font-weight: 500;
      font-size: 1.04rem;
    }
    .menu-price {
      font-weight: 700;
      font-size: 1.04rem;
      white-space: nowrap;
    }
    .notice {
      background: #f7f7f7;
      border: 1px solid #dcdcdc;
      padding: 14px 16px;
      font-size: 0.92rem;
      color: #333333;
      margin: 0 0 22px;
    }
    .form-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 14px;
      margin-bottom: 14px;
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-bottom: 14px;
    }
    label {
      font-size: 0.88rem;
      font-weight: 600;
      color: #222222;
    }
    input[type="date"],
    input[type="time"],
    input[type="number"],
    input[type="text"],
    textarea {
      width: 100%;
      padding: 11px 12px;
      border: 1px solid #111111;
      background: #ffffff;
      color: #111111;
      font: inherit;
      font-size: 0.98rem;
      border-radius: 0;
    }
    button {
      appearance: none;
      border: 1px solid #111111;
      background: #ffffff;
      color: #111111;
      padding: 12px 18px;
      font: inherit;
      font-size: 0.95rem;
      font-weight: 600;
      cursor: pointer;
    }
    button.solid {
      background: #111111;
      color: #ffffff;
    }
    .btn-row {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 12px;
    }
    .err {
      color: #b00020;
      font-size: 0.92rem;
      font-weight: 600;
      margin: 8px 0 0;
    }
    .req-box {
      margin-top: 22px;
      border: 1px solid #111111;
      padding: 18px;
      background: #fafafa;
    }
    .req-pre {
      white-space: pre-wrap;
      word-break: break-word;
      background: #ffffff;
      border: 1px solid #dcdcdc;
      padding: 14px;
      margin: 0 0 14px;
      font: inherit;
      font-size: 0.95rem;
    }
    .check-row {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      font-weight: 400;
      font-size: 0.92rem;
      margin-bottom: 8px;
      cursor: pointer;
    }
    .check-row input {
      margin-top: 4px;
    }
    footer {
      border-top: 2px solid #111111;
      padding-top: 22px;
      margin-top: 24px;
      font-size: 0.86rem;
      color: #555555;
    }
    [hidden] { display: none !important; }
    @media (max-width: 680px) {
      .page { padding: 32px 18px 60px; }
      .form-grid { grid-template-columns: 1fr; }
      button { width: 100%; }
    }
  </style>
</head>
<body>
  <main class="page">
    <header>
      <p class="eyebrow">매장 안내와 예약 신청</p>
      <h1 id="site-shop-name">${shopEsc}</h1>
      <p class="intro">${introEsc}</p>
    </header>
    ${photoSection}
    <section>
      <h2>이용 안내</h2>
      <div class="info-grid">
        <div class="info-item">
          <div class="info-label">영업시간</div>
          <div class="info-val">${hoursEsc}</div>
        </div>
        ${contactItems.join('')}
      </div>
    </section>

    <section>
      <h2>메뉴 안내</h2>
      <ul class="menu-list">
        ${menuRows}
      </ul>
    </section>

    <section>
      <h2>예약 신청</h2>
      <p class="notice">이 양식은 예약 신청 요청문을 만드는 창구입니다. 작성만으로 자동 전송되거나 예약이 확정되지 않으며, 아래에서 직접 제출하신 뒤 가게의 회신을 받아야 예약이 확정됩니다.</p>
      <div class="form-grid">
        <div class="field">
          <label for="res-date">방문 희망 날짜</label>
          <input type="date" id="res-date" data-min-date="${todayEsc}">
        </div>
        <div class="field">
          <label for="res-time">방문 희망 시간</label>
          <input type="time" id="res-time" value="12:00">
        </div>
        <div class="field">
          <label for="res-party">방문 인원 (명)</label>
          <input type="number" id="res-party" min="1" max="50" step="1" value="2">
        </div>
      </div>
      <div class="field">
        <label for="res-guest">신청자 성함과 회신받을 연락처</label>
        <input type="text" id="res-guest" maxlength="80" placeholder="홍길동 010 0000 0000">
      </div>
      <div class="field">
        <label for="res-memo">요청 메모 (선택)</label>
        <textarea id="res-memo" rows="2" maxlength="160" placeholder="유아 의자 요청이나 알레르기 안내 등 필요한 내용을 적어 주세요."></textarea>
      </div>
      <div class="btn-row">
        <button type="button" class="solid" id="res-build">예약 요청문 만들기</button>
      </div>
      <p class="err" id="res-error" hidden></p>

      <div class="req-box" id="res-box" hidden>
        <pre class="req-pre" id="res-text"></pre>
        <label class="check-row" for="res-confirm">
          <input type="checkbox" id="res-confirm">
          <span>위 예약 신청 내용을 확인했습니다. 자동 확정되지 않으며 직접 메일이나 공식 예약 페이지로 제출합니다.</span>
        </label>
        <div class="btn-row">
          ${actionButtons.join('\n          ')}
        </div>
        <p class="notice" id="res-status" style="margin-top:12px;margin-bottom:0;" hidden></p>
      </div>
    </section>

    <footer>
      <p>${shopEsc} 안내 페이지입니다. 예약 신청 후 가게의 확인 답변을 받으시면 예약이 최종 확정됩니다.</p>
    </footer>
  </main>
  <script>${STANDALONE_SITE_SCRIPT}</script>
</body>
</html>`;
}

function buildSiteAiPrompt(data) {
  const menuSummary = data.menus.map((m) => `${m.name} ${m.priceText}`).join('\n');
  return [
    '다음 가게 홈페이지의 공개 소개글과 영업시간 안내 문장을 손님이 읽기 편하고 정중한 한국어로 다듬어 주세요.',
    '',
    '[지켜야 할 원칙]',
    '1. 메뉴 금액과 영업시간의 시각, 휴무일 같은 사실과 숫자는 절대 바꾸지 마세요.',
    '2. 입력되지 않은 수상 경력, 재료 원산지, 주차 가능 여부를 지어내지 마세요.',
    '3. 과장된 표현이나 대조형 구호, 가운뎃점, 줄표, 쌍점 없이 간결하고 품위 있게 작성해 주세요.',
    '',
    '[현재 공개 원자료]',
    `가게 이름  ${data.shop}`,
    `가게 소개  ${data.intro}`,
    `영업시간  ${data.hours}`,
    '메뉴 목록',
    menuSummary
  ].join('\n');
}

export function site(ctx) {
  const root = ctx.root;
  const profile = readPublicProfile(ctx);
  const canLoadProfile = hasPublicProfile(profile);

  root.innerHTML = `
    <h2>가게 홈페이지</h2>
    <p class="lead">가게 소개와 메뉴, 예약 신청 창구를 담아 모바일에서도 바로 열리는 단독 홈페이지 파일을 만듭니다.</p>
    <div class="actions">
      <button type="button" id="s-fill-example">예시 채우기</button>
      <button type="button" id="s-reset">새로 쓰기</button>
      <button type="button" id="s-load-profile" ${canLoadProfile ? '' : 'hidden'}>가게 기본 정보 채우기</button>
    </div>
    <p class="note" id="s-example-note" hidden>예시 내용으로 채워져 있습니다. 실제 가게 정보로 바꾸거나 새로 쓰기를 눌러 작성해 주세요.</p>
    <div class="split">
      <section class="stack">
        <div class="stack">
          <label for="s-photo">대표 사진 (선택, JPG, PNG, WebP)</label>
          <input type="file" id="s-photo" accept="image/jpeg,image/png,image/webp">
          <div class="row">
            <span class="muted" id="s-photo-status">사진을 넣지 않으면 대형 글자와 가는 선 중심의 깔끔한 화면으로 구성됩니다.</span>
            <button type="button" id="s-photo-clear" hidden>사진 빼기</button>
          </div>
        </div>
        <div class="stack">
          <label for="s-shop">가게 이름</label>
          <input type="text" id="s-shop" maxlength="60" placeholder="소담 식탁">
        </div>
        <div class="stack">
          <label for="s-intro">가게 소개</label>
          <textarea id="s-intro" rows="3" maxlength="260" placeholder="손님께 첫 화면에서 보여 줄 가게 소개를 두세 문장으로 적어 주세요."></textarea>
        </div>
        <div class="stack">
          <label for="s-hours">영업시간과 휴무 안내</label>
          <input type="text" id="s-hours" maxlength="140" placeholder="화요일부터 일요일 오전 11시 30분부터 오후 8시 30분까지, 월요일 휴무">
        </div>
        <div class="stack">
          <label for="s-menus">메뉴와 금액 (한 줄에 하나씩 메뉴 이름과 정수 금액)</label>
          <textarea id="s-menus" rows="5" maxlength="1500" placeholder="제철 나물 비빔밥 11000&#10;들깨 버섯 전골 14000"></textarea>
        </div>
        <div class="pair">
          <div class="stack">
            <label for="s-url">공개 예약 주소 (선택, https 주소)</label>
            <input type="url" id="s-url" maxlength="500" placeholder="https://booking.example.com/shop">
          </div>
          <div class="stack">
            <label for="s-email">공개 예약 이메일 (선택)</label>
            <input type="email" id="s-email" maxlength="254" placeholder="hello@example.com">
          </div>
        </div>
        <p class="muted">공개 예약 주소와 공개 예약 이메일 중 하나만 넣어도 되며, 두 가지를 모두 넣을 수도 있습니다.</p>
        <label class="row" for="s-confirm-public">
          <input type="checkbox" id="s-confirm-public">
          <span>위 항목과 선택한 사진만 홈페이지 파일에 공개되며, 자동 웹 게시나 실시간 예약 확정이 아님을 확인했습니다.</span>
        </label>
        <p class="error" id="s-error" hidden></p>
        <div class="actions">
          <button type="button" class="primary" id="s-generate">공개 내용 확인하고 미리보기</button>
        </div>
      </section>

      <section class="result stack">
        <p class="muted" id="s-empty">공개할 가게 정보를 입력하고 확인란에 표시한 뒤 미리보기를 눌러 주세요.</p>
        <div class="stack" id="s-result-body" hidden>
          <div class="stack" id="s-summary"></div>
          <p class="note">미리보기 화면에서도 날짜 선택과 예약 요청문 생성을 시험해 보실 수 있습니다. 실제 메일 앱 연결과 외부 페이지 이동은 내려받은 파일에서 동작합니다.</p>
          <iframe id="s-preview" sandbox="allow-scripts" title="가게 홈페이지 미리보기" style="width:100%;height:560px;border:1px solid #111111;background:#ffffff;"></iframe>
          <div class="actions">
            <button type="button" class="primary" id="s-download">홈페이지 파일 내려받기</button>
          </div>
          <div id="s-ai-box"></div>
        </div>
      </section>
    </div>
  `;

  const elPhoto = root.querySelector('#s-photo');
  const elPhotoStatus = root.querySelector('#s-photo-status');
  const elPhotoClear = root.querySelector('#s-photo-clear');
  const elShop = root.querySelector('#s-shop');
  const elIntro = root.querySelector('#s-intro');
  const elHours = root.querySelector('#s-hours');
  const elMenus = root.querySelector('#s-menus');
  const elUrl = root.querySelector('#s-url');
  const elEmail = root.querySelector('#s-email');
  const elConfirm = root.querySelector('#s-confirm-public');
  const elError = root.querySelector('#s-error');
  const elExampleNote = root.querySelector('#s-example-note');
  const elEmpty = root.querySelector('#s-empty');
  const elResultBody = root.querySelector('#s-result-body');
  const elSummary = root.querySelector('#s-summary');
  const elPreview = root.querySelector('#s-preview');
  const elDownload = root.querySelector('#s-download');
  const elAiBox = root.querySelector('#s-ai-box');

  let photoDataUrl = '';
  let photoBusy = false;
  let photoSeq = 0;
  let builtHtml = '';
  let builtFilename = '';

  function showError(msg) {
    elError.textContent = msg;
    elError.hidden = !msg;
  }

  function invalidateSite(guideMessage) {
    builtHtml = '';
    builtFilename = '';
    elPreview.removeAttribute('srcdoc');
    elSummary.replaceChildren();
    elAiBox.replaceChildren();
    elResultBody.hidden = true;
    elEmpty.textContent = guideMessage || '내용이 바뀌었습니다. 공개 내용을 다시 확인하고 미리보기를 눌러 주세요.';
    elEmpty.hidden = false;
  }

  function resetSitePhoto(statusText) {
    photoSeq += 1;
    photoBusy = false;
    photoDataUrl = '';
    elPhoto.value = '';
    elPhotoClear.hidden = true;
    elPhotoStatus.textContent = statusText || '사진을 넣지 않으면 대형 글자와 가는 선 중심의 깔끔한 화면으로 구성됩니다.';
  }

  function applySiteProfileDefaults() {
    elShop.value = profile.shop;
    elHours.value = profile.hours;
    const initialPrice = extractInitialPrice(profile.price);
    if (profile.service && initialPrice) {
      elIntro.value = '';
      elMenus.value = `${profile.service} ${initialPrice}`;
    } else {
      elIntro.value = profile.service;
      elMenus.value = '';
    }
    elUrl.value = '';
    elEmail.value = '';
    elConfirm.checked = false;
  }

  function renderPublicSummary(data) {
    elSummary.replaceChildren();
    const title = document.createElement('h3');
    title.textContent = '포함된 공개 항목 확인';
    elSummary.appendChild(title);

    const channels = [];
    if (data.bookingUrl) channels.push('공식 예약 페이지 링크');
    if (data.bookingEmail) channels.push('예약 문의 이메일');

    const lines = [
      `가게 이름  ${data.shop}`,
      `대표 사진  ${data.photoDataUrl ? '선택한 사진 포함 (기기 위치 정보 제외 완료)' : '사진 없음 (글자 중심 화면)'}`,
      `등록 메뉴  총 ${data.menus.length}개 항목`,
      `예약 창구  ${channels.join(', ')}`
    ];
    for (const text of lines) {
      const row = document.createElement('div');
      row.className = 'item';
      row.textContent = text;
      elSummary.appendChild(row);
    }
  }

  applySiteProfileDefaults();

  const watched = [elShop, elIntro, elHours, elMenus, elUrl, elEmail, elConfirm];
  for (const input of watched) {
    const evt = input.type === 'checkbox' ? 'change' : 'input';
    input.addEventListener(evt, () => {
      if (input !== elConfirm) elConfirm.checked = false;
      showError('');
      invalidateSite('입력 내용이 바뀌었습니다. 확인 후 미리보기를 다시 눌러 새 홈페이지를 만들어 주세요.');
    });
  }

  elPhoto.addEventListener('change', async () => {
    elConfirm.checked = false;
    showError('');
    invalidateSite('대표 사진이 바뀌었습니다. 공개 내용을 다시 확인하고 미리보기를 눌러 결과를 갱신해 주세요.');
    const file = elPhoto.files && elPhoto.files[0];
    if (!file) {
      resetSitePhoto();
      return;
    }

    photoSeq += 1;
    const mySeq = photoSeq;
    photoBusy = true;
    photoDataUrl = '';
    elPhotoClear.hidden = true;
    elPhotoStatus.textContent = '대표 사진을 확인하고 정리하는 중입니다...';

    try {
      const cleanImg = await loadCleanPhoto(file, 1280, true);
      if (!root.isConnected || mySeq !== photoSeq) return;
      photoDataUrl = canvasToCleanJpegUrl(cleanImg.canvas);
      photoBusy = false;
      elPhotoClear.hidden = false;
      elPhotoStatus.textContent = `준비된 대표 사진  ${cleanImg.label}`;
    } catch (err) {
      if (!root.isConnected || mySeq !== photoSeq) return;
      resetSitePhoto();
      showError(err && err.message ? err.message : '사진 파일을 처리하지 못했습니다.');
    }
  });

  elPhotoClear.addEventListener('click', () => {
    elConfirm.checked = false;
    showError('');
    resetSitePhoto();
    invalidateSite('대표 사진을 뺐습니다. 공개 내용을 다시 확인하고 미리보기를 눌러 주세요.');
  });

  root.querySelector('#s-fill-example').addEventListener('click', () => {
    showError('');
    resetSitePhoto('예시 모드입니다. 대표 사진을 직접 고르면 사진이 들어간 모습도 확인하실 수 있습니다.');
    elExampleNote.hidden = false;
    elShop.value = SITE_EXAMPLE.shop;
    elIntro.value = SITE_EXAMPLE.intro;
    elHours.value = SITE_EXAMPLE.hours;
    elMenus.value = SITE_EXAMPLE.menus;
    elUrl.value = SITE_EXAMPLE.bookingUrl;
    elEmail.value = SITE_EXAMPLE.bookingEmail;
    elConfirm.checked = false;
    invalidateSite('예시 내용을 채웠습니다. 공개 내용을 확인한 뒤 미리보기를 눌러 화면을 살펴보세요.');
  });

  root.querySelector('#s-reset').addEventListener('click', () => {
    showError('');
    resetSitePhoto();
    elExampleNote.hidden = true;
    elShop.value = '';
    elIntro.value = '';
    elHours.value = '';
    elMenus.value = '';
    elUrl.value = '';
    elEmail.value = '';
    elConfirm.checked = false;
    invalidateSite('새로 작성할 가게 정보를 입력하고 미리보기를 눌러 주세요.');
  });

  root.querySelector('#s-load-profile').addEventListener('click', () => {
    showError('');
    resetSitePhoto();
    elExampleNote.hidden = true;
    applySiteProfileDefaults();
    invalidateSite('가게 기본 정보를 채웠습니다. 메뉴와 예약 창구를 적고 확인란에 표시해 주세요.');
  });

  root.querySelector('#s-generate').addEventListener('click', () => {
    showError('');
    if (photoBusy) {
      showError('대표 사진을 정리하고 있습니다. 잠시 후 다시 눌러 주세요.');
      return;
    }

    const shop = clean(elShop.value);
    const intro = cleanMultiline(elIntro.value);
    const hours = clean(elHours.value);

    if (!shop) {
      invalidateSite();
      showError('가게 이름을 입력해 주세요.');
      elShop.focus();
      return;
    }
    if (!intro) {
      invalidateSite();
      showError('가게 소개를 입력해 주세요.');
      elIntro.focus();
      return;
    }
    if (!hours) {
      invalidateSite();
      showError('영업시간과 휴무 안내를 입력해 주세요.');
      elHours.focus();
      return;
    }

    const menuResult = parseMenuLines(elMenus.value, ctx);
    if (!menuResult.ok) {
      invalidateSite();
      showError(menuResult.error);
      elMenus.focus();
      return;
    }

    const urlResult = validateHttpsUrl(elUrl.value);
    if (!urlResult.ok) {
      invalidateSite();
      showError(urlResult.error);
      elUrl.focus();
      return;
    }

    const emailResult = validatePublicEmail(elEmail.value);
    if (!emailResult.ok) {
      invalidateSite();
      showError(emailResult.error);
      elEmail.focus();
      return;
    }

    if (!urlResult.value && !emailResult.value) {
      invalidateSite();
      showError('예약 신청을 받을 공개 https 주소 또는 공개 이메일 중 하나 이상을 입력해 주세요.');
      elUrl.focus();
      return;
    }

    if (!elConfirm.checked) {
      invalidateSite();
      showError('공개할 내용을 확인한 뒤 확인란에 표시해 주세요.');
      elConfirm.focus();
      return;
    }

    const siteData = {
      shop,
      intro,
      hours,
      menus: menuResult.items,
      bookingUrl: urlResult.value,
      bookingEmail: emailResult.value,
      photoDataUrl,
      todayStr: new Date(Date.now() + 32400000).toISOString().slice(0, 10)
    };

    builtHtml = buildStandaloneSiteHtml(siteData);
    builtFilename = `${safeFileSlug(shop, 'shop')}_site.html`;

    renderPublicSummary(siteData);
    elPreview.srcdoc = buildStandaloneSiteHtml(siteData, true);
    elEmpty.hidden = true;
    elResultBody.hidden = false;
    ctx.ai(elAiBox, buildSiteAiPrompt(siteData));
    ctx.toast('가게 홈페이지 미리보기와 내려받기 파일을 준비했습니다.');
  });

  elDownload.addEventListener('click', () => {
    if (!builtHtml || !builtFilename) return;
    ctx.download(builtFilename, builtHtml, 'text/html;charset=utf-8');
  });
}
