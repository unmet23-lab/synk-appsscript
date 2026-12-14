const BIZINFO_URL = 'https://www.bizinfo.go.kr/web/lay1/bbs/S1T122C128/AS/74/list.do';

const REGION_ALIASES = [
  ['서울특별시', '서울시', '서울'],
  ['부산광역시', '부산시', '부산'],
  ['대구광역시', '대구시', '대구'],
  ['인천광역시', '인천시', '인천'],
  ['광주광역시', '광주시', '광주'],
  ['대전광역시', '대전시', '대전'],
  ['울산광역시', '울산시', '울산'],
  ['세종특별자치시', '세종시', '세종'],
  ['경기도', '경기'],
  ['강원특별자치도', '강원도', '강원'],
  ['충청북도', '충북'],
  ['충청남도', '충남'],
  ['전북특별자치도', '전라북도', '전북'],
  ['전라남도', '전남'],
  ['경상북도', '경북'],
  ['경상남도', '경남'],
  ['제주특별자치도', '제주도', '제주']
];

const INDUSTRY_GROUPS = [
  ['카페', '커피', '베이커리', '디저트', '음료', '휴게음식점', '외식'],
  ['식당', '한식', '분식', '중식', '일식', '양식', '치킨', '고기', '음식점', '일반음식점', '외식', '식품접객'],
  ['미용', '헤어', '네일', '피부', '세탁', '수선', '사진', '생활밀착', '서비스업'],
  ['소매', '마트', '편의점', '꽃집', '옷가게', '의류', '잡화', '도소매'],
  ['학원', '교습소', '공방', '운동', '필라테스', '교육', '체험']
];

const NEED_STOPWORDS = new Set([
  '지원', '사업', '비용', '신청', '받고', '싶은', '내용', '관련', '위한', '필요', '희망', '보조', '자금', '및', '또는'
]);

function clean(value) {
  return String(value == null ? '' : value).trim();
}

function fallbackEsc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getEsc(ctx) {
  return ctx && typeof ctx.esc === 'function' ? ctx.esc : fallbackEsc;
}

function readProfile(ctx) {
  const raw = ctx && ctx.state && ctx.state.profile && typeof ctx.state.profile === 'object'
    ? ctx.state.profile
    : {};
  return {
    shop: clean(raw.shop),
    industry: clean(raw.industry),
    hours: clean(raw.hours),
    service: clean(raw.service),
    price: clean(raw.price),
    tone: clean(raw.tone),
    region: clean(raw.region),
    rules: clean(raw.rules)
  };
}

function hasProfileData(profile) {
  return Boolean(
    profile.shop || profile.industry || profile.hours ||
    profile.service || profile.tone || profile.region || profile.rules
  );
}

function splitLines(text) {
  return String(text == null ? '' : text)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function formatKoreanDate(isoDate) {
  const m = /^(\d{4})\D+(\d{1,2})\D+(\d{1,2})$/.exec(clean(isoDate));
  if (!m) return clean(isoDate);
  return `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일`;
}

function compactDateDigits(isoDate) {
  const digits = clean(isoDate).replace(/\D/g, '');
  return digits.length === 8 ? digits : '오늘';
}

function safeFilenamePart(value) {
  const base = clean(value).replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '');
  return (base || '업무').slice(0, 24);
}

function runCopy(ctx, root, nextToken, isLatest, button, text, successMessage) {
  const content = clean(text);
  if (!content || !ctx || typeof ctx.copy !== 'function') return;
  const token = nextToken();
  if (button) button.disabled = true;
  Promise.resolve()
    .then(() => ctx.copy(content))
    .then((ok) => {
      if (!root.isConnected || !isLatest(token)) return;
      if (ok === false) {
        if (typeof ctx.toast === 'function') ctx.toast('복사하지 못했습니다. 다시 시도해 주세요.');
        return;
      }
      if (typeof ctx.toast === 'function') ctx.toast(successMessage || '복사했습니다.');
    })
    .catch(() => {
      if (!root.isConnected || !isLatest(token)) return;
      if (typeof ctx.toast === 'function') ctx.toast('복사하지 못했습니다. 내용을 직접 선택해 복사해 주세요.');
    })
    .finally(() => {
      if (button && root.isConnected) button.disabled = false;
    });
}

function runDownload(ctx, filename, text) {
  const content = clean(text);
  if (!content || !ctx || typeof ctx.download !== 'function') return;
  try {
    ctx.download(filename, content, 'text/plain;charset=utf-8');
    if (typeof ctx.toast === 'function') ctx.toast('텍스트 파일을 내려받았습니다.');
  } catch (_err) {
    if (typeof ctx.toast === 'function') ctx.toast('파일을 내려받지 못했습니다.');
  }
}

function mountAi(ctx, box, promptText) {
  if (!box) return;
  box.replaceChildren();
  if (!ctx || typeof ctx.ai !== 'function' || !clean(promptText)) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  try {
    ctx.ai(box, promptText);
  } catch (_err) {
    box.hidden = true;
  }
}

function buildGrantKeywords(industry, region, need) {
  const ind = clean(industry);
  const regParts = clean(region).split(/[\s,]+/).filter((w) => w.length >= 2);
  const needParts = clean(need)
    .split(/[\s,/]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !NEED_STOPWORDS.has(w));

  const shortReg = regParts.length > 1 ? regParts[regParts.length - 1] : (regParts[0] || '');
  const wideReg = regParts[0] || '';
  const mainNeed = needParts.slice(0, 2).join(' ');
  const firstNeed = needParts[0] || '';

  const candidates = [];
  if (shortReg && firstNeed) candidates.push(`${shortReg} 소상공인 ${firstNeed}`);
  if (wideReg && mainNeed) candidates.push(`${wideReg} ${mainNeed}`);
  if (shortReg && ind) candidates.push(`${shortReg} ${ind}`);
  if (ind && firstNeed) candidates.push(`소상공인 ${ind} ${firstNeed}`);
  if (mainNeed) candidates.push(`소상공인 ${mainNeed}`);
  if (shortReg) candidates.push(`${shortReg} 소상공인`);
  if (ind) candidates.push(`소상공인 ${ind}`);

  const unique = [];
  for (const item of candidates) {
    const normalized = item.replace(/\s+/g, ' ').trim();
    if (normalized && !unique.includes(normalized)) unique.push(normalized);
    if (unique.length >= 5) break;
  }
  return unique;
}

const MAX_GRANT_NOTICES = 15;

function splitAllGrantNotices(rawText) {
  const source = String(rawText == null ? '' : rawText).replace(/\r\n/g, '\n').trim();
  if (!source) return [];

  let blocks = source.split(/\n\s*={3,}\s*\n/).map((b) => b.trim()).filter(Boolean);
  if (blocks.length === 1 && /\n\s*\[공고\s*\d+\]/.test(source)) {
    blocks = source.split(/\n(?=\s*\[공고\s*\d+\])/).map((b) => b.trim()).filter(Boolean);
  }
  return blocks;
}

function splitGrantNotices(rawText) {
  return splitAllGrantNotices(rawText).slice(0, MAX_GRANT_NOTICES);
}

function extractSentences(block) {
  const lines = splitLines(block);
  const result = [];
  for (const line of lines) {
    const parts = line.split(/(?<=[다요함음임됨]\.)\s+/).map((s) => s.trim()).filter(Boolean);
    for (const part of parts) result.push(part);
  }
  return result;
}

function expandRegionTokens(regionInput) {
  const rawParts = clean(regionInput).split(/[\s,]+/).filter((w) => w.length >= 2);
  const tokens = new Set();
  for (const part of rawParts) {
    tokens.add(part);
    const stripped = part.replace(/(특별자치시|특별자치도|특별시|광역시|자치구)$/, '');
    if (stripped.length >= 2) tokens.add(stripped);
    for (const group of REGION_ALIASES) {
      if (group.includes(part) || group.includes(stripped)) {
        for (const alias of group) tokens.add(alias);
      }
    }
  }
  return Array.from(tokens);
}

function matchGrantRegion(sentences, regionInput) {
  if (!clean(regionInput)) {
    return { status: 'skip', label: '지역 조건 미입력', evidence: [] };
  }
  const rawParts = clean(regionInput).split(/[\s,]+/).filter((w) => w.length >= 2);
  const allWideSet = new Set();
  for (const group of REGION_ALIASES) {
    for (const alias of group) {
      if (alias.length >= 2) allWideSet.add(alias);
    }
  }
  const wideTokens = new Set();
  const localTokens = new Set();
  for (const part of rawParts) {
    const stripped = part.replace(/(특별자치시|특별자치도|특별시|광역시|자치구)$/, '');
    const matchedGroups = REGION_ALIASES.filter((g) => g.includes(part) || (stripped.length >= 2 && g.includes(stripped)));
    if (matchedGroups.length > 0 && !/자치구$/.test(part)) {
      wideTokens.add(part);
      if (stripped.length >= 2) wideTokens.add(stripped);
      for (const g of matchedGroups) {
        for (const alias of g) wideTokens.add(alias);
      }
    } else {
      localTokens.add(part);
      if (stripped.length >= 2) localTokens.add(stripped);
      if (/특례시$/.test(part)) localTokens.add(part.replace(/특례시$/, '시'));
    }
  }
  const wideList = Array.from(wideTokens);
  const localList = Array.from(localTokens);
  const hasWideInput = wideList.length > 0;
  const hasLocalInput = localList.length > 0;
  const otherWideGroups = REGION_ALIASES.filter((g) => !g.some((a) => wideTokens.has(a)));
  const hasOtherWide = (s) => otherWideGroups.some((g) => g.some((a) => a.length >= 2 && s.includes(a)));
  const hasUserWide = (s) => wideList.some((t) => s.includes(t));
  const hasAnyWide = (s) => Array.from(allWideSet).some((a) => s.includes(a));

  const isNationwide = (s) => {
    if (/(지역\s*제한\s*없|지역\s*무관|(?:국내|대한민국)\s*전\s*(?:지역|국))/.test(s)) return true;
    if (/전국(?!\s*프랜차이즈)/.test(s)) return true;
    if (/(전\s*지역|전지역)/.test(s)) {
      const scoped = /(?:관내|도내|시내|군내|구내|[가-힣]{1,6}(?:시|군|구|도))\s*전\s*지역/.test(s) || hasAnyWide(s);
      return !scoped;
    }
    return false;
  };

  if (hasLocalInput) {
    const localMatched = sentences.filter((s) =>
      localList.some((t) => s.includes(t)) && (!hasWideInput || hasUserWide(s) || !hasOtherWide(s))
    );
    if (localMatched.length > 0) {
      return { status: 'match', label: '입력 지역 문구 확인', evidence: localMatched.slice(0, 2) };
    }
  } else if (hasWideInput) {
    const wideMatched = sentences.filter(hasUserWide);
    if (wideMatched.length > 0) {
      return { status: 'match', label: '입력 지역 문구 확인', evidence: wideMatched.slice(0, 2) };
    }
  }

  if (hasLocalInput) {
    const localAdminRe = /(?:(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충청북도|충남|충청남도|전북|전라북도|전남|전라남도|경북|경상북도|경남|경상남도|제주)(?:특별자치시|특별자치도|특별시|광역시|도|시)?\s+([가-힣]{1,5}(?:시|군|구))|([가-힣]{1,5}(?:시|군|구))\s*(?:소재|관내|전\s*지역|전지역))(?![가-힣])/g;
    const ignoreLocal = new Set(['특별시', '광역시', '특별자치시', '자치구', '시군구']);
    const otherLocal = sentences.filter((s) => {
      localAdminRe.lastIndex = 0;
      let m;
      while ((m = localAdminRe.exec(s)) !== null) {
        const cand = m[1] || m[2];
        if (cand && !ignoreLocal.has(cand) && !allWideSet.has(cand) && !localList.some((t) => cand.includes(t) || t.includes(cand))) return true;
      }
      return false;
    });
    if (otherLocal.length > 0 && !sentences.some(isNationwide)) {
      return { status: 'mismatch', label: '다른 관할 지역 대상 가능성 확인 필요', evidence: otherLocal.slice(0, 2) };
    }
    if (hasWideInput) {
      const wideOnly = sentences.filter(hasUserWide);
      if (wideOnly.length > 0) {
        return { status: 'partial', label: '상위 지역 문구만 확인됨 (세부 시군구 대상 확인 필요)', evidence: wideOnly.slice(0, 2) };
      }
    }
  }

  const nationwide = sentences.filter(isNationwide);
  if (nationwide.length > 0) {
    return { status: 'wide', label: '전국 또는 지역 제한 없음 문구 확인', evidence: nationwide.slice(0, 2) };
  }
  const otherRegions = [];
  for (const group of otherWideGroups) {
    for (const s of sentences) {
      if (group.some((g) => g.length >= 2 && s.includes(g))) {
        otherRegions.push(s);
        break;
      }
    }
  }
  if (otherRegions.length > 0) {
    return { status: 'mismatch', label: '다른 지역 대상 가능성 확인 필요', evidence: otherRegions.slice(0, 2) };
  }
  return { status: 'unknown', label: '원문 내 지역 명시 문장 미확인', evidence: [] };
}

function matchGrantIndustry(sentences, industryInput) {
  const ind = clean(industryInput);
  const exclRe = /(제외\s*업종|지원\s*제외|신청\s*제외|참여\s*제외|제외\s*대상|유흥|사행|불가\s*업종|지원\s*불가|신청\s*불가)/;
  const exclusions = sentences.filter((s) => exclRe.test(s));
  if (!ind) {
    return { status: 'skip', label: '업종 조건 미입력', evidence: [], exclusions: exclusions.slice(0, 2) };
  }
  const positivePool = [];
  const exclusionPool = [];
  for (const s of sentences) {
    const stripped = s
      .replace(/\([^)]*(?:제외|불가|유흥|사행)[^)]*\)/g, ' ')
      .replace(/\[[^\]]*(?:제외|불가|유흥|사행)[^\]]*\]/g, ' ');
    if (exclRe.test(stripped)) exclusionPool.push({ raw: s, text: stripped });
    else positivePool.push({ raw: s, text: stripped });
  }
  const directTerms = ind.split(/[\s,/]+/).filter((w) => w.length >= 2);
  const directHits = positivePool.filter((p) => directTerms.some((t) => p.text.includes(t))).map((p) => p.raw);
  if (directHits.length > 0) {
    return {
      status: 'match',
      label: '입력 업종 직접 일치 문구 확인',
      evidence: directHits.slice(0, 2),
      exclusions: exclusions.slice(0, 2)
    };
  }
  if (exclusionPool.some((p) => directTerms.some((t) => p.text.includes(t)))) {
    return {
      status: 'excluded',
      label: '지원 제외 문장 내 입력 업종 확인 (제외 대상 여부 확인 필요)',
      evidence: [],
      exclusions: exclusions.slice(0, 2)
    };
  }
  const related = new Set();
  for (const term of directTerms) {
    for (const group of INDUSTRY_GROUPS) {
      if (group.some((item) => item.includes(term) || term.includes(item))) {
        for (const item of group) related.add(item);
      }
    }
  }
  const relatedList = Array.from(related);
  const relatedHits = positivePool.filter((p) => relatedList.some((t) => p.text.includes(t))).map((p) => p.raw);
  if (relatedHits.length > 0) {
    return {
      status: 'related',
      label: '연관 업종 범주 문구 확인 (세부 업종표 대조 필요)',
      evidence: relatedHits.slice(0, 2),
      exclusions: exclusions.slice(0, 2)
    };
  }
  const generalHits = positivePool.filter((p) => /(소상공인|소기업|자영업|전\s*업종)/.test(p.text)).map((p) => p.raw);
  if (generalHits.length > 0) {
    return {
      status: 'general',
      label: '소상공인 일반 문구 확인 (가능 업종 대조 필요)',
      evidence: generalHits.slice(0, 2),
      exclusions: exclusions.slice(0, 2)
    };
  }
  return {
    status: 'unknown',
    label: '업종 일치 문구 미확인',
    evidence: [],
    exclusions: exclusions.slice(0, 2)
  };
}

function matchGrantNeeds(sentences, needInput) {
  const terms = clean(needInput)
    .split(/[\s,/]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !NEED_STOPWORDS.has(w));
  if (terms.length === 0) {
    return { status: 'skip', label: '지원 희망 내용 미입력', matchedTerms: [], evidence: [] };
  }
  const matchedTerms = [];
  const evidence = [];
  for (const term of terms) {
    const hits = sentences.filter((s) => s.includes(term));
    if (hits.length > 0) {
      matchedTerms.push(term);
      for (const h of hits) {
        if (!evidence.includes(h) && evidence.length < 3) evidence.push(h);
      }
    }
  }
  if (matchedTerms.length > 0) {
    return {
      status: 'match',
      label: `일치 단어 확인 (${matchedTerms.join(', ')})`,
      matchedTerms,
      evidence
    };
  }
  return { status: 'none', label: '입력한 지원 단어 직접 일치 미확인', matchedTerms: [], evidence: [] };
}

function parseDateTimeSegment(segment) {
  const text = clean(segment);
  if (!text) return { hasFullDate: false, hasPartialDate: false, hasTime: false };

  let year = 0;
  let month = 0;
  let day = 0;
  let hasFullDate = false;
  let hasPartialDate = false;
  let rest = text;

  const validYmd = (y, m, d) => {
    const dt = new Date(Date.UTC(y, m - 1, d));
    return m >= 1 && m <= 12 && d >= 1 && d <= 31 && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  };
  const pickFirst = (a, b) => (a && b ? (a.index <= b.index ? a : b) : (a || b));
  const findDateMatch = (src) => {
    const fKr = /(?:^|[^\d])(((?:19|20)\d{2})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일)/.exec(src);
    const fSep = /(?:^|[^\d])(((?:19|20)\d{2})\s*([.\-/])\s*(\d{1,2})\s*\3\s*(\d{1,2})(?:\s*일|\.?))(?!(?:\d|\s*\x3a|\s*[시분차호개명]))/.exec(src);
    const okKr = fKr && validYmd(Number(fKr[2]), Number(fKr[3]), Number(fKr[4])) ? { kind: 'full', token: fKr[1], index: src.indexOf(fKr[1], fKr.index), y: Number(fKr[2]), m: Number(fKr[3]), d: Number(fKr[4]) } : null;
    const okSep = fSep && validYmd(Number(fSep[2]), Number(fSep[4]), Number(fSep[5])) ? { kind: 'full', token: fSep[1], index: src.indexOf(fSep[1], fSep.index), y: Number(fSep[2]), m: Number(fSep[4]), d: Number(fSep[5]) } : null;
    const f = pickFirst(okKr, okSep);
    if (f) return f;
    const sYr = /(?:^|[^\d])('?\d{2}\s*([.\-/])\s*(\d{1,2})\s*\2\s*(\d{1,2})(?:\s*일|\.?))(?!(?:\d|\s*\x3a|\s*[시분차호개명]))/.exec(src);
    const pKr = /(\d{1,2})\s*월\s*(\d{1,2})\s*일/.exec(src);
    const pDot = /(?:^|[^\d])((\d{1,2})\s*[.\-/]\s*(\d{1,2})(?:\s*일|\.?))(?=\s*\([월화수목금토일]\)|\s|$|[~∼〜]|부터|까지|마감|종료|기한|,)/.exec(src);
    const pm = sYr || pKr || pDot;
    const mo = pm ? Number(sYr ? pm[3] : (pKr ? pm[1] : pm[2])) : 0;
    const da = pm ? Number(sYr ? pm[4] : (pKr ? pm[2] : pm[3])) : 0;
    if (pm && validYmd(2024, mo, da)) {
      const tok = pKr ? pm[0] : pm[1];
      return { kind: 'partial', token: tok, index: src.indexOf(tok, pm.index), y: 0, m: mo, d: da };
    }
    return null;
  };

  let afterDate = '';
  let hasExtraDate = false;
  const dm = findDateMatch(text);
  if (dm) {
    if (dm.kind === 'full') {
      year = dm.y; month = dm.m; day = dm.d; hasFullDate = true;
    } else {
      month = dm.m; day = dm.d; hasPartialDate = true;
    }
    afterDate = text.slice(dm.index + dm.token.length);
    rest = `${text.slice(0, dm.index)} ${afterDate}`;
    hasExtraDate = Boolean(findDateMatch(rest));
  }

  rest = rest.replace(/\([월화수목금토일]\)/g, ' ');
  let timeTarget = rest;
  if (hasFullDate || hasPartialDate) {
    const post = afterDate.replace(/^\s*(?:\([월화수목금토일]\)|[월화수목금토일]요일)/, '');
    const linked = /^\s*(?:,\s*)?(?:당일\s*)?(?:(?:마감|까지|종료|시작|개시)?\s*\(\s*)?(?:(?:오전|오후)\s*\d{1,2}\s*(?:\x3a\s*\d{2}|시(?!\s*간|[작점기행군도청민장설])(?:\s*\d{1,2}\s*분)?)|\d{1,2}\s*\x3a\s*\d{2}|\d{1,2}\s*시(?!\s*간|[작점기행군도청민장설])(?:\s*\d{1,2}\s*분)?|자정|정오)/.exec(post);
    timeTarget = linked ? linked[0] : '';
  }

  let hour = -1;
  let minute = 0;
  let hasTime = false;

  const colonTime = /(오전|오후)?\s*(\d{1,2})\s*\x3a\s*(\d{2})/.exec(timeTarget);
  const koreanTime = /(오전|오후)?\s*(\d{1,2})\s*시(?!\s*간|[작점기행군도청민장설])(?:\s*(\d{1,2})\s*분)?/.exec(timeTarget);
  const tm = colonTime || koreanTime;
  if (tm) {
    const meridiem = tm[1] || '';
    let h = Number(tm[2]);
    const min = tm[3] ? Number(tm[3]) : 0;
    if (meridiem === '오후' && h >= 1 && h <= 11) h += 12;
    if (meridiem === '오전' && h === 12) h = 0;
    if (h >= 0 && h <= 24 && min >= 0 && min <= 59) {
      hour = h;
      minute = min;
      hasTime = true;
    }
  } else if (/자정/.test(timeTarget)) {
    hour = 24;
    minute = 0;
    hasTime = true;
  } else if (/정오/.test(timeTarget)) {
    hour = 12;
    minute = 0;
    hasTime = true;
  }

  const isoDate = hasFullDate
    ? `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    : '';
  const dateText = hasFullDate
    ? `${year}년 ${month}월 ${day}일`
    : (hasPartialDate ? `${month}월 ${day}일 (연도 미기재)` : '');
  const timeText = hasTime
    ? `${String(hour).padStart(2, '0')}시 ${String(minute).padStart(2, '0')}분`
    : '';

  const hm = hasTime ? `${String(hour).padStart(2, '0')}\x3a${String(minute).padStart(2, '0')}` : '';
  return { hasFullDate, hasPartialDate, hasTime, hasExtraDate, isoDate, dateText, timeText, hm };
}

function splitScheduleRange(line) {
  const tildeOut = line.replace(/\([^)]*\)|\[[^\]]*\]/g, (m) => ' '.repeat(m.length)).search(/[~∼〜]/);
  const tildeIdx = tildeOut >= 0 ? tildeOut : (/^\s*[(\[]/.test(line) ? line.search(/[~∼〜]/) : -1);
  if (tildeIdx >= 0) {
    const left = line.slice(0, tildeIdx), right = line.slice(tildeIdx + 1), rp = parseDateTimeSegment(right);
    if (/(마감|까지|기한|종료)/.test(left) && !/(기간|일정|시작|개시|오픈|부터)/.test(left) && !rp.hasFullDate && !rp.hasPartialDate) return null;
    return [left, right];
  }
  const fromMatch = /(.*?(?:(?:19|20)?\d{2}\s*[.\-/]\s*\d{1,2}\s*[.\-/]\s*\d{1,2}\.?|(?<!\d)\d{1,2}\s*[.\-/]\s*\d{1,2}\.?|(?<!\d)\d{1,2}\s*일|(?<!\d)\d{1,2}\s*시|(?<!\d)\d{1,2}\s*분|(?<!\d)\d{1,2}\s*\x3a\s*\d{2}|\([월화수목금토일]\)|[월화수목금토일]요일))\s*부터\s*(.+)/.exec(line);
  if (fromMatch) return [fromMatch[1], fromMatch[2]];
  const pairMatch = /(.*?(?:시작|개시|오픈)[^,;\/|\n]*?\d[^,;\/|\n]*?)\s*(?:[,;\/]|\s+)\s*((?:(?:접수|신청|모집|제출)\s*)?(?:마감|기한|종료).*)/.exec(line);
  if (pairMatch) return [pairMatch[1], pairMatch[2]];
  const dashRange = /(.*?(?:(?:19|20)\d{2}\s*(?:년|[.\-/])\s*\d{1,2}\s*(?:월|[.\-/])\s*\d{1,2}|\d{1,2}\s*월\s*\d{1,2}\s*일)[^\n]*?)\s+[\-–—]\s+((?:(?:19|20)\d{2}|\d{1,2}\s*(?:월|[.\-/])).*)/.exec(line);
  if (dashRange && !/(마감|까지|기한|종료|공고|개업|설립|기준)/.test(dashRange[1])) {
    const lp = parseDateTimeSegment(dashRange[1]), rp = parseDateTimeSegment(dashRange[2]);
    if ((lp.hasFullDate || lp.hasPartialDate) && (rp.hasFullDate || rp.hasPartialDate)) return [dashRange[1], dashRange[2]];
  }
  return null;
}

function collectScheduleLines(rawLines) {
  const merged = [];
  for (let i = 0; i < rawLines.length; i += 1) {
    const cur = rawLines[i];
    if (/^(?:(?:신청|접수|모집|제출)\s*(?:기간|기한|마감(?:일|일시)?|일정|일시|시작(?:일|일시)?)|마감\s*(?:일시|기한|일))[\s\x3a]*$/.test(cur) && rawLines[i + 1]) {
      merged.push(`${cur} ${rawLines[i + 1]}`);
      i += 1;
    } else {
      merged.push(cur);
    }
  }
  const expanded = [];
  for (const line of merged) {
    const parts = line.split(/(?<=[다요함음임됨]\.)\s+/).map((s) => s.trim()).filter(Boolean);
    for (const part of parts) expanded.push(part);
  }
  const scheduleLabelRe = /((?:접수|신청|모집|제출)\s*(?:기간|기한|마감|일정|일시|시작|개시)|(?:마감|종료)\s*(?:일시|기한|일(?!\s*현재)))/;
  const nonProject = expanded.filter((line) => {
    const isNonSchedule = /(사업\s*기간|수행\s*기간|협약\s*기간|지원\s*기간|운영\s*기간|개업|폐업|설립|창업|업력|공고일|기준일|매출|상시\s*근로자|(?:신청|지원|참여|모집)\s*(?:대상|자격|요건)|자격\s*요건)/.test(line);
    return !isNonSchedule || scheduleLabelRe.test(line);
  });
  const direct = nonProject.filter((line) => scheduleLabelRe.test(line));
  const secondary = nonProject.filter((line) => !scheduleLabelRe.test(line) && /(접수|마감|기한|까지)/.test(line) && !/(?:신청|지원|참여|모집)\s*(?:방법|서류|인원|규모|문의)/.test(line));
  const others = nonProject.filter((line) => !direct.includes(line) && !secondary.includes(line));
  return [...direct, ...secondary, ...others];
}

function analyzeGrantSchedule(block, todayStr) {
  const rawLines = splitLines(block);
  const candidateLines = collectScheduleLines(rawLines);
  const fullText = candidateLines.join(' ');

  const conditions = [];
  if (/(예산\s*소진|선착순|조기\s*마감|한도\s*소진)/.test(block)) {
    conditions.push('예산 소진 또는 선착순 조기 마감 조건 있음');
  }
  if (/(상시\s*접수|수시\s*접수|연중\s*상시|상시\s*모집|별도\s*공고\s*시까지)/.test(block)) {
    conditions.push('상시 또는 수시 접수 조건 있음');
  }

  let startInfo = null;
  let endInfo = null;
  let startOnlyDetected = false;
  let sourceLine = '';

  const focusLine = (line) => {
    const m = /((?:접수|신청|모집|제출)\s*(?:기간|기한|마감(?:일|일시)?|일정|일시|시작(?:일|일시)?|개시)|마감\s*(?:일시|기한|일(?!\s*현재)))/.exec(line);
    const tail = m && m.index > 0 ? line.slice(m.index) : '';
    const tp = tail ? parseDateTimeSegment(tail) : null;
    return tp && (tp.hasFullDate || tp.hasPartialDate) ? tail : line;
  };
  const hasDateInfo = (info) => Boolean(info && (info.hasFullDate || info.hasPartialDate));
  for (const line of candidateLines) {
    const range = splitScheduleRange(focusLine(line));
    if (!range) continue;
    const left = parseDateTimeSegment(range[0]), right = parseDateTimeSegment(range[1]);
    if (left.hasExtraDate || right.hasExtraDate) continue;
    const leftOk = hasDateInfo(left), rightOk = hasDateInfo(right);
    if (leftOk && rightOk) {
      startInfo = left; endInfo = right; sourceLine = line;
      startOnlyDetected = false;
      break;
    }
    if (leftOk && !hasDateInfo(startInfo)) {
      startInfo = left;
      if (!hasDateInfo(endInfo)) { startOnlyDetected = true; sourceLine = line; }
    } else if (rightOk && !hasDateInfo(endInfo)) {
      endInfo = right; startOnlyDetected = false; sourceLine = line;
    }
  }
  if (!hasDateInfo(startInfo) || !hasDateInfo(endInfo)) {
    for (const line of candidateLines) {
      const target = focusLine(line);
      if (splitScheduleRange(target)) continue;
      const parsed = parseDateTimeSegment(target);
      if ((!parsed.hasFullDate && !parsed.hasPartialDate) || parsed.hasExtraDate) continue;
      const cue = target.replace(/(?:예산|한도)\s*소진[^,.)\n]*?(?:마감|종료)|조기\s*(?:마감|종료)|마감\s*(?:시|후|일?\s*(?:별도|추후))/g, ' ');
      const hasEndCue = /(마감|까지|기한|종료)/.test(cue), hasStartCue = /(시작|개시|오픈|부터)/.test(cue) && !hasEndCue;
      if (hasStartCue && !hasDateInfo(startInfo)) {
        startInfo = parsed;
        if (!hasDateInfo(endInfo)) { startOnlyDetected = true; if (!sourceLine) sourceLine = line; }
      } else if (hasEndCue && !hasDateInfo(endInfo)) {
        endInfo = parsed; startOnlyDetected = false; sourceLine = line;
      } else if (!hasDateInfo(startInfo) && !hasDateInfo(endInfo) && /(접수|신청|모집)/.test(cue)) {
        startInfo = parsed; startOnlyDetected = true; sourceLine = line;
      }
      if (hasDateInfo(startInfo) && hasDateInfo(endInfo)) break;
    }
  }

  let startLabel = '원문 내 시작 일시 미확인';
  if (startInfo && (startInfo.hasFullDate || startInfo.hasPartialDate)) {
    startLabel = startInfo.timeText
      ? `${startInfo.dateText} ${startInfo.timeText} (한국 표준시)`
      : `${startInfo.dateText} (시작 시각 미기재)`;
  }

  let endLabel = '';
  let isConfirmed = false;
  let isPast = false;
  let caution = '';

  const hasEndDate = Boolean(endInfo && (endInfo.hasFullDate || endInfo.hasPartialDate));
  const hasOngoingOrCond = conditions.length > 0 || /(상시|수시|예산\s*소진)/.test(fullText);

  if (!hasEndDate && hasOngoingOrCond) {
    endLabel = `확정 마감일 없음 (${conditions.join(', ') || '조건부 또는 상시 접수'})`;
    caution = startOnlyDetected
      ? '별도 종료 날짜 없이 예산 소진이나 상시 접수 조건이 확인됩니다. 현재 접수 가능 여부와 잔여 예산을 공고 기관에 먼저 확인해 주세요.'
      : '현재 접수 가능 여부와 잔여 예산을 공고 기관에 먼저 확인해 주세요.';
  } else if (startOnlyDetected && !hasEndDate) {
    endLabel = '확정 불가 (접수 시작일만 확인되고 마감 일시가 없음)';
    caution = '시작일만 보고 마감일로 오인하지 않도록 공식 공고문의 마감 기한을 반드시 확인해 주세요.';
  } else if (endInfo && endInfo.hasPartialDate && !endInfo.hasFullDate) {
    const partialTime = endInfo.timeText ? ` ${endInfo.timeText}` : '';
    const condSuffix = conditions.length > 0 ? `, ${conditions.join(', ')}` : '';
    endLabel = `확정 불가 (${endInfo.dateText}${partialTime}, 연도 불명확${condSuffix})`;
    caution = '마감 연도가 생략되어 있으므로 공식 원문에서 정확한 연월일을 대조해 주세요.';
  } else if (endInfo && endInfo.hasFullDate) {
    const dateIsPast = Boolean(todayStr && endInfo.isoDate < todayStr);
    const dateIsToday = Boolean(todayStr && endInfo.isoDate === todayStr);
    if (dateIsPast) isPast = true;
    if (conditions.length > 0) {
      const t = endInfo.timeText ? ` ${endInfo.timeText}` : ' (시각 미상)';
      endLabel = `조건부 일정으로 확정 불가 (참고 표기 ${endInfo.dateText}${t}, ${conditions.join(', ')})`;
      caution = dateIsPast
        ? `오늘(${formatKoreanDate(todayStr)}) 기준으로 기재된 마감 날짜가 지났을 가능성이 있습니다. 연장 공고 여부를 확인해 주세요.`
        : '기재된 날짜 전이라도 예산 소진 등으로 접수가 조기 종료될 수 있습니다.';
    } else if (!endInfo.hasTime) {
      endLabel = `확정 불가 (${endInfo.dateText} 날짜만 확인됨, 마감 시각 미상)`;
      caution = dateIsPast
        ? `오늘(${formatKoreanDate(todayStr)}) 기준으로 기재된 마감 날짜가 지났을 가능성이 있습니다. 연장 공고 여부를 확인해 주세요.`
        : (dateIsToday
          ? '오늘이 마감 날짜로 표기되어 있습니다. 오후 5시나 오후 6시 등 마감 시각이 다를 수 있으니 원문 시각을 즉시 확인해 주세요.'
          : '같은 날짜라도 오후 5시나 오후 6시 등 마감 시각이 다를 수 있으니 원문 시각을 꼭 확인해 주세요.');
    } else {
      endLabel = `${endInfo.dateText} ${endInfo.timeText} (한국 표준시, 원문 최종 대조 필요)`;
      isConfirmed = true;
      if (dateIsPast) {
        caution = `오늘(${formatKoreanDate(todayStr)}) 기준으로 기재된 마감 날짜가 지났을 가능성이 있습니다. 연장 공고 여부를 확인해 주세요.`;
      } else if (dateIsToday) {
        const parts = new Intl.DateTimeFormat('ko', { timeZone: 'Asia/Seoul', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date());
        const partVal = (t) => String((parts.find((p) => p.type === t) || {}).value || '00').replace(/\D/g, '').padStart(2, '0');
        const kh = partVal('hour'), nowHm = typeof arguments[2] === 'string' && arguments[2] ? arguments[2] : `${kh === '24' ? '00' : kh}\x3a${partVal('minute')}`;
        if (endInfo.hm && nowHm > endInfo.hm) {
          isPast = true;
          caution = `한국 표준시 기준으로 오늘 기재된 마감 시각(${endInfo.timeText})이 지났습니다. 연장 공고나 마감 시각 변경 여부를 원문에서 확인해 주세요.`;
        } else {
          caution = '오늘이 마감 날짜로 표기되어 있습니다. 한국 표준시 기준 남은 접수 시각을 즉시 원문에서 확인해 주세요.';
        }
      }
    }
  } else {
    endLabel = '확정 불가 (원문에서 명확한 마감 연월일과 시각을 찾지 못함)';
    caution = '첨부된 공고문 본문에서 접수 시작일과 마감 일시를 직접 확인해 주세요.';
  }

  return {
    startLabel,
    endLabel,
    isConfirmed,
    isPast,
    conditions,
    caution,
    sourceLine
  };
}

function extractGrantConditions(sentences) {
  const hits = sentences.filter((s) =>
    /(신청\s*자격|지원\s*대상|신청\s*대상|자격\s*요건|참여\s*요건|소상공인|사업자등록|상시\s*근로자|매출액|연매출|개업)/.test(s)
  );
  return hits.slice(0, 4);
}

function buildGrantQuestions(item) {
  const list = [];
  if (item.region.status === 'wide' || item.region.status === 'partial' || item.region.status === 'unknown' || item.region.status === 'mismatch') {
    list.push('사업장 소재지 시군구가 실제 지원 대상 지역에 포함되는지 공고문 관할 구역을 확인하셨나요?');
  }
  if (item.industry.status !== 'match' || item.industry.exclusions.length > 0) {
    list.push('사업자등록증의 업태와 종목 코드가 공고문 별표의 지원 제외 업종에 해당하지 않는지 대조하셨나요?');
  }
  if (!item.schedule.isConfirmed || item.schedule.conditions.length > 0) {
    list.push('정확한 접수 마감 시각(한국 표준시)과 예산 소진에 따른 조기 마감 여부를 접수처에서 확인하셨나요?');
  }
  list.push('매출액과 상시근로자 수, 개업 기간 기준 및 필수 제출 서류 발급일을 공식 공고문 첨부파일과 대조하셨나요?');
  return list;
}

function scoreGrantNotice(item) {
  let score = 0;
  if (item.region.status === 'match') score += 4;
  else if (item.region.status === 'wide' || item.region.status === 'partial') score += 2;
  else if (item.region.status === 'mismatch') score -= 4;

  if (item.industry.status === 'match') score += 4;
  else if (item.industry.status === 'related') score += 2;
  else if (item.industry.status === 'general') score += 1;

  if (item.need.matchedTerms.length > 0) {
    score += Math.min(4, item.need.matchedTerms.length * 2);
  }
  if (item.schedule.isPast) score -= 3;
  return score;
}

function interestTier(score) {
  if (score >= 6) return '높은 관심 후보';
  if (score >= 2) return '보통 관심 후보';
  return '세부 요건 우선 확인';
}

function analyzeSingleNotice(block, index, filters, todayStr) {
  const lines = splitLines(block);
  const firstLine = lines[0] || `붙여넣은 공고 ${index + 1}`;
  const title = firstLine.length > 64 ? `${firstLine.slice(0, 64)}...` : firstLine;
  const sentences = extractSentences(block);

  const region = matchGrantRegion(sentences, filters.region);
  const industry = matchGrantIndustry(sentences, filters.industry);
  const need = matchGrantNeeds(sentences, filters.need);
  const conditions = extractGrantConditions(sentences);
  const schedule = analyzeGrantSchedule(block, todayStr);

  const partial = { index, title, region, industry, need, conditions, schedule };
  const score = scoreGrantNotice(partial);
  const tier = interestTier(score);
  const questions = buildGrantQuestions(partial);

  return { ...partial, score, tier, questions };
}

function formatGrantsPlainText(filters, items) {
  const lines = [
    '[지원사업 공고 대조 요약]',
    `입력 조건 업종(${filters.industry || '미입력'}) 지역(${filters.region || '미입력'}) 희망 내용(${filters.need || '미입력'})`,
    '실제 지원 대상 여부와 선정 결과는 공고 기관의 공식 심사와 원문 기준으로만 결정됩니다.',
    ''
  ];
  items.forEach((item, idx) => {
    lines.push(`${idx + 1}. ${item.title} [${item.tier}]`);
    lines.push(`   [지역 대조] ${item.region.label}`);
    for (const ev of item.region.evidence) lines.push(`     근거 문장 "${ev}"`);
    lines.push(`   [업종 대조] ${item.industry.label}`);
    for (const ev of item.industry.evidence) lines.push(`     근거 문장 "${ev}"`);
    for (const ex of item.industry.exclusions) lines.push(`     제외 주의 문장 "${ex}"`);
    lines.push(`   [지원 내용 대조] ${item.need.label}`);
    for (const ev of item.need.evidence) lines.push(`     근거 문장 "${ev}"`);
    lines.push(`   [접수 시작] ${item.schedule.startLabel}`);
    lines.push(`   [접수 마감] ${item.schedule.endLabel}`);
    if (item.schedule.caution) lines.push(`   [일정 유의] ${item.schedule.caution}`);
    if (item.conditions.length > 0) {
      lines.push('   [신청 조건 발췌]');
      for (const c of item.conditions) lines.push(`     "${c}"`);
    }
    lines.push('   [공식 원문 대조 질문]');
    for (const q of item.questions) lines.push(`     ${q}`);
    lines.push('');
  });
  return lines.join('\n').trim();
}

const GRANTS_SAMPLE = {
  industry: '베이커리 카페',
  region: '서울 마포구',
  need: '노후 간판 교체 및 스마트 주문 기기',
  raw: [
    '[공고 1] 2026년 마포구 소상공인 점포 환경개선 및 간판 교체 지원사업 공고',
    '지원대상은 서울특별시 마포구에 사업장을 두고 6개월 이상 영업 중인 소상공인입니다.',
    '음식점과 베이커리 카페, 소매업 등 생활밀착형 점포가 신청할 수 있으며 유흥 및 사행성 업종은 지원 제외 대상입니다.',
    '지원내용은 노후 간판 교체, 어닝 설치, 매장 내부 조명 및 위생 환경 개선 공사비 일부 지원입니다.',
    '신청자격은 상시근로자 5인 미만 소상공인으로 국세 및 지방세 체납이 없어야 합니다.',
    '접수기간은 2026년 12월 10일 09시 00분부터 2026년 12월 28일 18시 00분까지입니다.',
    '===',
    '[공고 2] 소상공인 스마트상점 기술보급 스마트 주문 기기 도입 모집 공고',
    '전국 소상공인 점포를 대상으로 매장 운영 효율화를 위한 스마트 기기 도입을 지원합니다.',
    '테이블형 스마트 주문 기기, 무인 단말기, 주방 표시 시스템 도입 비용의 일부를 보조합니다.',
    '신청자격은 사업자등록증을 보유하고 정상 영업 중인 소상공인입니다.',
    '신청기간은 2026년 12월 12일 09시 00분부터 예산 소진 시까지 상시 접수합니다.',
    '===',
    '[공고 3] 부산광역시 영도구 외식업 친환경 포장 용기 구입 지원 안내',
    '부산광역시 영도구 관내 일반음식점 및 휴게음식점 영업자를 대상으로 합니다.',
    '배달 및 포장용 친환경 용기 구입 비용을 지원합니다.',
    '접수마감은 2026년 12월 26일까지이며 방문 또는 우편으로 서류를 제출해 주세요.'
  ].join('\n')
};

export function grants(ctx) {
  if (!ctx || !ctx.root) return;
  const root = ctx.root;
  const esc = getEsc(ctx);
  const profile = readProfile(ctx);

  let isSample = false;
  let analyzedItems = [];
  let lastPlainSummary = '';
  let asyncSeq = 0;
  const nextToken = () => {
    asyncSeq += 1;
    return asyncSeq;
  };
  const isLatest = (token) => token === asyncSeq;

  root.innerHTML = `
    <h2>지원사업 찾기</h2>
    <p class="lead">우리 가게 조건으로 추천 검색어를 만들어 기업마당에서 공고를 찾고 원문을 붙여넣어 조건과 일정을 대조해 보세요.</p>
    <div class="split">
      <section class="stack">
        <div class="actions">
          <button type="button" data-action="fill-sample">수업용 예시 채우기</button>
          <button type="button" data-action="reset-form" hidden>새로 쓰기</button>
        </div>
        <p class="note" data-role="sample-banner" hidden>수업용 예시 자료가 채워져 있습니다. 실제 가게 정보는 바뀌지 않으며 새로 쓰기를 누르면 원래 입력 상태로 돌아갑니다.</p>
        <div class="pair">
          <div class="stack">
            <label for="grants-industry">업종</label>
            <input id="grants-industry" type="text" value="${esc(profile.industry)}" placeholder="예 카페, 한식당, 미용실">
          </div>
          <div class="stack">
            <label for="grants-region">지역</label>
            <input id="grants-region" type="text" value="${esc(profile.region)}" placeholder="예 서울 마포구, 경기 수원시">
          </div>
        </div>
        <div class="stack">
          <label for="grants-need">지원 받고 싶은 내용</label>
          <input id="grants-need" type="text" placeholder="예 노후 간판 교체, 스마트 주문 기기, 경영 컨설팅">
        </div>
        <div class="item stack">
          <strong>기업마당 추천 검색어</strong>
          <p class="muted">검색어를 복사한 뒤 공식 기업마당 목록 화면을 열어 검색창에 붙여넣으세요. 입력하신 조건은 외부 주소로 전송되지 않습니다.</p>
          <div class="actions" data-role="keyword-chips"></div>
          <div class="actions">
            <button type="button" data-action="copy-keywords">추천 검색어 복사</button>
            <a class="link" href="${BIZINFO_URL}" target="_blank" rel="noopener noreferrer" data-action="open-bizinfo">공식 기업마당 열기</a>
          </div>
        </div>
        <div class="stack">
          <label for="grants-raw">공고 원문 붙여넣기 (여러 공고는 줄 바꿈 후 === 한 줄로 구분, 한 번에 최대 15건)</label>
          <textarea id="grants-raw" rows="10" placeholder="기업마당 공고 본문에서 지원대상, 지원내용, 신청자격, 접수기간 부분을 복사해 붙여넣으세요. 여러 공고를 함께 비교하려면 공고 사이에 === 를 한 줄 넣어 구분해 주세요. 한 번에 최대 15건까지 대조합니다."></textarea>
        </div>
        <p class="error" data-role="form-error" hidden></p>
        <div class="actions">
          <button type="button" class="primary" data-action="analyze">공고 조건 대조하기</button>
        </div>
      </section>
      <section class="result stack" aria-live="polite">
        <div class="row" data-role="sort-bar" hidden>
          <label for="grants-sort">정렬 순서</label>
          <select id="grants-sort">
            <option value="interest">관심도 높은 순</option>
            <option value="input">붙여넣은 순서</option>
          </select>
        </div>
        <div class="stack" data-role="result-body">
          <p class="muted">공고 원문을 붙여넣고 공고 조건 대조하기를 누르면 지역과 업종 일치 근거, 신청 마감 일정, 공식 원문 확인 질문을 정리해 드립니다.</p>
        </div>
        <div class="actions" data-role="result-actions" hidden>
          <button type="button" data-action="copy-result">대조 결과 복사</button>
        </div>
        <div class="stack" data-role="ai-box" hidden></div>
      </section>
    </div>
  `;

  const industryInput = root.querySelector('#grants-industry');
  const regionInput = root.querySelector('#grants-region');
  const needInput = root.querySelector('#grants-need');
  const rawInput = root.querySelector('#grants-raw');
  const sortSelect = root.querySelector('#grants-sort');
  const sortBar = root.querySelector('[data-role="sort-bar"]');
  const sampleBanner = root.querySelector('[data-role="sample-banner"]');
  const resetBtn = root.querySelector('[data-action="reset-form"]');
  const keywordChips = root.querySelector('[data-role="keyword-chips"]');
  const errorEl = root.querySelector('[data-role="form-error"]');
  const resultBody = root.querySelector('[data-role="result-body"]');
  const resultActions = root.querySelector('[data-role="result-actions"]');
  const aiBox = root.querySelector('[data-role="ai-box"]');

  function getFilters() {
    return {
      industry: clean(industryInput.value),
      region: clean(regionInput.value),
      need: clean(needInput.value)
    };
  }

  function renderKeywordChips() {
    const filters = getFilters();
    const keywords = buildGrantKeywords(filters.industry, filters.region, filters.need);
    keywordChips.replaceChildren();
    if (keywords.length === 0) {
      const span = document.createElement('span');
      span.className = 'muted';
      span.textContent = '업종이나 지역, 지원 내용을 입력하면 맞춤 검색어가 나타납니다.';
      keywordChips.appendChild(span);
      return;
    }
    for (const kw of keywords) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = kw;
      btn.addEventListener('click', () => {
        runCopy(ctx, root, nextToken, isLatest, btn, kw, `"${kw}" 검색어를 복사했습니다.`);
      });
      keywordChips.appendChild(btn);
    }
  }

  function clearResults(changedByInput) {
    analyzedItems = [];
    lastPlainSummary = '';
    errorEl.hidden = true;
    errorEl.textContent = '';
    sortBar.hidden = true;
    resultActions.hidden = true;
    aiBox.replaceChildren();
    aiBox.hidden = true;
    resultBody.innerHTML = `<p class="muted">${
      changedByInput
        ? '입력 내용이 바뀌어 이전 대조 결과를 지웠습니다. 공고 조건 대조하기를 다시 눌러 주세요.'
        : '공고 원문을 붙여넣고 공고 조건 대조하기를 누르면 지역과 업종 일치 근거, 신청 마감 일정, 공식 원문 확인 질문을 정리해 드립니다.'
    }</p>`;
  }

  function updateResetVisibility() {
    const hasInput = Boolean(clean(rawInput.value) || clean(needInput.value) || isSample);
    resetBtn.hidden = !hasInput;
    sampleBanner.hidden = !isSample;
  }

  function renderAnalyzedList() {
    if (analyzedItems.length === 0) return;
    const filters = getFilters();
    const sorted = analyzedItems.slice();
    if (sortSelect.value === 'interest') {
      sorted.sort((a, b) => (b.score - a.score) || (a.index - b.index));
    } else {
      sorted.sort((a, b) => a.index - b.index);
    }

    lastPlainSummary = formatGrantsPlainText(filters, sorted);

    const cardsHtml = sorted.map((item, idx) => {
      const renderQuotes = (arr, prefix) => arr.map((q) => `<p class="muted">${esc(prefix)} "${esc(q)}"</p>`).join('');
      const condHtml = item.conditions.length > 0
        ? item.conditions.map((c) => `<li>${esc(c)}</li>`).join('')
        : '<li>원문에서 신청 자격 문장을 찾지 못했습니다. 공식 공고문의 지원대상 항목을 직접 확인해 주세요.</li>';
      const qHtml = item.questions.map((q) => `<li>${esc(q)}</li>`).join('');

      return `
        <article class="item stack">
          <div class="row">
            <strong>${idx + 1}. ${esc(item.title)}</strong>
            <span class="note">${esc(item.tier)}</span>
          </div>
          <div class="stack">
            <p><strong>[지역 대조]</strong> ${esc(item.region.label)}</p>
            ${renderQuotes(item.region.evidence, '근거 문장')}
            <p><strong>[업종 대조]</strong> ${esc(item.industry.label)}</p>
            ${renderQuotes(item.industry.evidence, '근거 문장')}
            ${renderQuotes(item.industry.exclusions, '제외 주의 문장')}
            <p><strong>[지원 내용 대조]</strong> ${esc(item.need.label)}</p>
            ${renderQuotes(item.need.evidence, '근거 문장')}
          </div>
          <div class="stack">
            <p><strong>[접수 시작]</strong> ${esc(item.schedule.startLabel)}</p>
            <p><strong>[접수 마감]</strong> ${esc(item.schedule.endLabel)}</p>
            ${item.schedule.caution ? `<p class="note">${esc(item.schedule.caution)}</p>` : ''}
          </div>
          <div class="stack">
            <strong>[신청 조건 발췌]</strong>
            <ul>${condHtml}</ul>
          </div>
          <div class="stack">
            <strong>[공식 원문 대조 및 문의 질문]</strong>
            <ul>${qHtml}</ul>
          </div>
        </article>
      `;
    }).join('');

    const totalInputCount = analyzedItems.totalCount || sorted.length;
    const omittedCount = Math.max(0, totalInputCount - sorted.length);
    const limitNoteHtml = omittedCount > 0
      ? `<p class="note">붙여넣은 공고 ${totalInputCount}건 가운데 처리 한도인 앞의 ${sorted.length}건만 대조했으며 뒤의 ${omittedCount}건은 누락되었습니다. 누락된 공고는 따로 붙여넣어 확인해 주세요.</p>`
      : '';

    resultBody.innerHTML = `
      <p class="note">아래 결과는 붙여넣은 원문 문장을 대조한 참고 정리입니다. 지원 대상 해당 여부와 최종 선정은 공고 기관의 공식 공고문과 첨부 요건으로만 결정되니 원문과 반드시 대조해 주세요.</p>
      ${limitNoteHtml}
      <p class="muted">${omittedCount > 0 ? `전체 ${totalInputCount}건 중 한도 내 ${sorted.length}건의 공고를 대조했습니다 (한도 초과 ${omittedCount}건 누락).` : `총 ${sorted.length}건의 공고를 대조했습니다.`}</p>
      <div class="stack">${cardsHtml}</div>
    `;

    sortBar.hidden = sorted.length < 2;
    resultActions.hidden = false;

    const aiPrompt = [
      '다음 소상공인 지원사업 공고 대조 결과를 바탕으로 사장님이 공고 담당 기관에 전화나 온라인으로 확인할 핵심 질문과 미리 챙겨 둘 서류 준비 목록을 쉬운 존댓말로 정리해 주세요.',
      '지원 대상 확정이나 선정 가능성 판단은 절대 하지 마시고, 날짜와 시간이나 금액 같은 수치를 임의로 추측하거나 바꾸지 마세요.',
      '가운뎃점이나 줄표, 쌍점, 과장된 표현 없이 짧은 행동 중심으로 작성해 주세요.',
      '',
      lastPlainSummary
    ].join('\n');
    mountAi(ctx, aiBox, aiPrompt);
  }

  function handleInputChange() {
    renderKeywordChips();
    updateResetVisibility();
    clearResults(true);
  }

  industryInput.addEventListener('input', handleInputChange);
  regionInput.addEventListener('input', handleInputChange);
  needInput.addEventListener('input', handleInputChange);
  rawInput.addEventListener('input', () => {
    updateResetVisibility();
    clearResults(true);
  });

  sortSelect.addEventListener('change', () => {
    renderAnalyzedList();
  });

  let savedDraft = null;

  root.querySelector('[data-action="fill-sample"]').addEventListener('click', () => {
    if (!isSample) {
      savedDraft = {
        industry: industryInput.value,
        region: regionInput.value,
        need: needInput.value,
        raw: rawInput.value
      };
    }
    isSample = true;
    industryInput.value = GRANTS_SAMPLE.industry;
    regionInput.value = GRANTS_SAMPLE.region;
    needInput.value = GRANTS_SAMPLE.need;
    rawInput.value = GRANTS_SAMPLE.raw;
    renderKeywordChips();
    updateResetVisibility();
    clearResults(false);
    if (typeof ctx.toast === 'function') ctx.toast('수업용 예시를 채웠습니다. 공고 조건 대조하기를 눌러 확인해 보세요.');
  });

  resetBtn.addEventListener('click', () => {
    isSample = false;
    if (savedDraft) {
      industryInput.value = savedDraft.industry;
      regionInput.value = savedDraft.region;
      needInput.value = savedDraft.need;
      rawInput.value = savedDraft.raw;
      savedDraft = null;
    } else {
      const freshProfile = readProfile(ctx);
      industryInput.value = freshProfile.industry;
      regionInput.value = freshProfile.region;
      needInput.value = '';
      rawInput.value = '';
    }
    renderKeywordChips();
    updateResetVisibility();
    clearResults(false);
  });

  root.querySelector('[data-action="copy-keywords"]').addEventListener('click', (e) => {
    const filters = getFilters();
    const keywords = buildGrantKeywords(filters.industry, filters.region, filters.need);
    const text = keywords.length > 0 ? keywords.join(', ') : '소상공인 지원사업';
    runCopy(ctx, root, nextToken, isLatest, e.currentTarget, text, '추천 검색어를 복사했습니다.');
  });

  root.querySelector('[data-action="analyze"]').addEventListener('click', () => {
    const raw = clean(rawInput.value);
    if (!raw) {
      errorEl.textContent = '비교할 공고 원문을 한 건 이상 붙여넣어 주세요.';
      errorEl.hidden = false;
      rawInput.focus();
      return;
    }
    const allNotices = splitAllGrantNotices(raw);
    const notices = allNotices.slice(0, MAX_GRANT_NOTICES);
    if (notices.length === 0) {
      errorEl.textContent = '공고 내용을 확인할 수 없습니다. 본문 문장을 붙여넣어 주세요.';
      errorEl.hidden = false;
      return;
    }
    errorEl.hidden = true;
    errorEl.textContent = '';
    const filters = getFilters();
    const todayStr = typeof ctx.today === 'function' ? clean(ctx.today()) : '';
    analyzedItems = notices.map((block, index) => analyzeSingleNotice(block, index, filters, todayStr));
    analyzedItems.totalCount = allNotices.length;
    sortSelect.value = 'interest';
    renderAnalyzedList();
  });

  root.querySelector('[data-action="copy-result"]').addEventListener('click', (e) => {
    runCopy(ctx, root, nextToken, isLatest, e.currentTarget, lastPlainSummary, '공고 대조 결과를 복사했습니다.');
  });

  renderKeywordChips();
  updateResetVisibility();
}

const REVIEW_TOPICS = [
  {
    id: 'speed',
    title: '대기 시간 및 메뉴 제공 속도',
    keywords: ['대기', '기다', '웨이팅', '늦', '느리', '느려', '느렸', '오래 걸', '한참', '안 나와', '안나와'],
    suggestion: '바쁜 시간대에는 조리가 오래 걸리는 메뉴의 예상 소요 시간을 주문 시 먼저 안내하고 사전 준비 분량을 점검해 보세요.',
    replyCore: '바쁘신 걸음에 기다리시는 시간이 길어 불편을 드려 죄송합니다. 주문이 몰리는 시간대의 조리 동선과 사전 준비 과정을 다시 점검하여 더 원활하게 제공해 드리겠습니다.'
  },
  {
    id: 'service',
    title: '직원 응대 및 안내 태도',
    keywords: ['불친절', '응대', '직원', '알바', '말투', '표정', '퉁명', '무시', '인사', '짜증', '태도', '눈치', '안내'],
    suggestion: '계산과 주문 접수 시 기본 인사말과 눈맞춤 원칙을 직원들과 짧게 공유하고 바쁜 시간대 응대 표현을 통일해 보세요.',
    replyCore: '매장 이용 중 응대 과정에서 불편한 마음을 드려 진심으로 죄송합니다. 말씀해 주신 내용을 전 직원과 함께 돌아보고 바쁜 순간에도 정중하고 세심하게 안내할 수 있도록 고치겠습니다.'
  },
  {
    id: 'quality',
    title: '맛 및 음식 온도 상태',
    keywords: ['맛없', '맛이 없', '짜요', '짜서', '짰', '싱거', '비려', '비린', '식어', '식은', '차가워', '차가웠', '질겨', '질겼', '딱딱', '눅눅', '타서', '탄 맛', '냄새'],
    suggestion: '제공 직전 음식 온도와 간 기준을 계량 레시피로 다시 맞추고 출고 전 상태 확인 순서를 정해 보세요.',
    replyCore: '기대하고 찾아주셨는데 메뉴 상태가 만족스럽지 못해 죄송합니다. 조리 온도와 계량 기준을 즉시 다시 점검하여 언제 오셔도 일정한 품질로 준비하겠습니다.'
  },
  {
    id: 'value',
    title: '가격 체감 및 제공량',
    keywords: ['비싸', '비쌌', '가격', '가성비', '양이 적', '양 적', '적어', '적네', '부족', '돈 아까', '부담스럽', '추가금'],
    suggestion: '메뉴판에 중량이나 구성 사진을 명확히 안내하고 기본 제공량의 정량 계량 기준을 일정하게 유지해 보세요.',
    replyCore: '메뉴 구성과 양에서 아쉬움을 느끼게 해 드려 죄송합니다. 정량 제공 기준과 메뉴 구성 안내를 꼼꼼히 살피고 더 든든하게 만족하실 수 있도록 보완하겠습니다.'
  },
  {
    id: 'hygiene',
    title: '위생 및 매장 청결',
    keywords: ['위생', '청결', '더럽', '더러', '지저분', '머리카락', '이물질', '벌레', '파리', '끈적', '먼지', '화장실', '수저', '컵이'],
    suggestion: '조리모 착용과 식기 세척 후 검수, 테이블 정리 시 마른 행주 마무리 순서를 시간대별 점검표에 넣어 확인해 보세요.',
    replyCore: '가장 기본이 되어야 할 청결과 위생 문제로 큰 불편을 드려 깊이 사과드립니다. 매장 청소와 식기 검수 과정을 즉시 재점검하여 위생 관리에 빈틈이 없도록 하겠습니다.'
  },
  {
    id: 'space',
    title: '매장 공간 및 주차 편의',
    keywords: ['주차', '좁아', '좁았', '협소', '시끄러', '소음', '의자', '테이블 간격', '좌석', '더웠', '더워', '추웠', '추워', '환기'],
    suggestion: '인근 주차 가능 위치 안내문을 출입구와 온라인 소개에 미리 적어 두고 실내 온도와 음악 음량을 시간대별로 확인해 보세요.',
    replyCore: '매장 머무시는 동안 공간과 이용 환경이 불편하셨다니 죄송합니다. 안내 표시와 실내 환경을 세심히 손보아 한결 편안하게 머무실 수 있도록 챙기겠습니다.'
  },
  {
    id: 'delivery',
    title: '포장 밀폐 및 주문 누락',
    keywords: ['포장', '배달', '누락', '빠졌', '빠뜨', '새서', '샜', '흘러', '흘렀', '쏟아', '잘못 왔', '다른 메뉴', '용기'],
    suggestion: '포장 전달 전 영수증 품목과 수저, 소스 동봉 여부를 두 번 대조하고 국물 용기 밀폐 상태를 눌러 확인해 보세요.',
    replyCore: '포장 및 전달 과정에서 세심히 챙기지 못해 불편을 드려 죄송합니다. 출고 전 품목 대조와 용기 밀폐 확인을 더욱 철저히 하여 같은 실수가 반복되지 않게 하겠습니다.'
  }
];

const NEGATIVE_CUES = [
  '아쉽', '아쉬웠', '아쉬워', '불편', '별로', '불친절', '퉁명', '무시', '짜증', '실망', '최악',
  '다시는', '안 갈', '오래 걸', '기다렸', '느려', '느렸', '느리게', '늦게', '늦었', '안 나와', '안나와',
  '비싸', '비쌌', '부담스럽', '적어', '적었', '적네', '부족', '돈 아까',
  '식어', '식은', '차가웠', '차가워', '짜요', '짜서', '짰', '싱거웠', '싱거워', '비려', '비렸', '눅눅', '질겨', '질겼', '맛없', '맛이 없',
  '더럽', '더러웠', '지저분', '끈적', '머리카락', '이물질', '벌레',
  '시끄러웠', '시끄러워', '좁아', '좁았', '협소', '더웠', '추웠', '힘들었', '힘드네',
  '누락', '빠졌', '빠뜨', '새서', '샜', '흘러', '흘렀', '쏟아', '잘못 왔',
  '좋지 않', '친절하지 않', '깨끗하지 않', '편하지 않', '만족스럽지 않', '안 좋', '개선', '고쳐'
];

const POSITIVE_CUES = [
  '맛있', '친절', '깔끔', '깨끗', '좋아', '좋았', '좋네', '만족', '재방문', '단골',
  '추천', '감사', '푸짐', '든든', '빠르', '빨리', '금방', '편리', '편했', '쾌적', '넓어', '넓고', '신선', '정성'
];

function stripNegatedNegatives(line) {
  return String(line == null ? '' : line)
    .replace(/(비싸|길|느리|늦|적|짜|싱겁|불편하|나쁘|실망스럽|어렵|불친절하|더럽|시끄럽|식|좁|부족하|딱딱하|질기|느끼하)(지|진|지도|지는)\s*(않|안|못)[가-힣]*/g, ' ')
    .replace(/(불편|걱정|우려|고민)(할\s*줄\s*알았|했)(는데|지만)/g, ' ')
    .replace(/기대\s*(하지\s*않았|안\s*했)(는데|지만)/g, ' ')
    .replace(/나쁘(지|진|지도)\s*않[가-힣]*/g, ' ');
}

function applyNegatedPositives(clause) {
  return clause
    .replace(/(?:맛있(?:지|진|지도|지는)\s*(?:않|안|못)[가-힣]*|(?:안|못)\s*맛있[가-힣]*|맛이\s*좋(?:지|진|지도)\s*(?:않|못)[가-힣]*)/g, ' 맛이 없 ')
    .replace(/(?:친절하(?:지|진|지도|지는)\s*(?:않|안|못)[가-힣]*|(?:안|못)\s*친절[가-힣]*)/g, ' 불친절 ')
    .replace(/(?:(?:깨끗하|깔끔하)(?:지|진|지도|지는)\s*(?:않|안|못)[가-힣]*|(?:안|못)\s*(?:깨끗|깔끔)[가-힣]*)/g, ' 위생 지저분 ')
    .replace(/(?:(?:푸짐하|든든하)(?:지|진|지도|지는)\s*(?:않|안|못)[가-힣]*|(?:안|못)\s*(?:푸짐|든든)[가-힣]*)/g, ' 양이 적 ')
    .replace(/(?:빠르(?:지|진|지도|지는)\s*(?:않|안|못)[가-힣]*|(?:빨리|금방)\s*(?:나오|주|준비되)(?:지|진|지도)\s*(?:않|못)[가-힣]*|(?:안|못)\s*빠르[가-힣]*|(?:빨리|금방)\s*안\s*(?:나와|나오|주)[가-힣]*)/g, ' 느려 ')
    .replace(/(?:넓(?:지|진|지도|지는)\s*(?:않|안|못)[가-힣]*|(?:안|못)\s*넓[가-힣]*)/g, ' 좁아 ')
    .replace(/(?:(?:좋|좋아하|만족스럽|만족하|편리하|편하|쾌적하|신선하|정성스럽|괜찮)(?:지|진|지도|지는)\s*(?:않|안|못)[가-힣]*|(?:추천|재방문)(?:하고\s*싶|하)?(?:지|진|지도)?\s*(?:않|안|못|의사\s*없|생각\s*없)[가-힣]*|(?:안|못)\s*(?:좋|편리|편하|편했|쾌적|신선|괜찮)[가-힣]*)/g, ' 아쉽 ');
}

function classifySingleReview(rawLine) {
  const base = stripNegatedNegatives(rawLine);
  const hasContrast = /(?:[가-힣](?:지만|는데|은데|한데|던데|으나)\s|(?:^|\s)(?:하지만|그런데|근데|다만|그러나|반면)\s)/.test(base);
  const clauses = base
    .split(/(?:[.!?;,]+|(?<=[가-힣](?:지만|는데|은데|한데|던데|으나|했고|았고|었고|였고|하고|좋고|있고|없고))\s+|\s+(?=(?:하지만|그런데|근데|다만|그러나|반면)\s))/)
    .map((c) => applyNegatedPositives(c).trim())
    .filter(Boolean);

  const negClauses = [];
  const posOnlyClauses = [];
  const neutralClauses = [];
  for (const c of clauses) {
    const cNeg = NEGATIVE_CUES.some((cue) => c.includes(cue));
    const cPos = POSITIVE_CUES.some((cue) => c.includes(cue));
    if (cNeg) negClauses.push(c);
    else if (cPos) posOnlyClauses.push(c);
    else neutralClauses.push(c);
  }

  if (negClauses.length === 0) {
    if (posOnlyClauses.length > 0 && !(hasContrast && neutralClauses.length > 0)) {
      return { type: 'positive', topicIds: [] };
    }
    return { type: 'unclassified', topicIds: [] };
  }

  const matchedTopics = [];
  for (const topic of REVIEW_TOPICS) {
    if (negClauses.some((c) => topic.keywords.some((kw) => c.includes(kw)))) {
      matchedTopics.push(topic.id);
    }
  }
  if (matchedTopics.length === 0 && neutralClauses.length > 0) {
    for (const topic of REVIEW_TOPICS) {
      if (neutralClauses.some((c) => topic.keywords.some((kw) => c.includes(kw)))) {
        matchedTopics.push(topic.id);
      }
    }
  }
  if (matchedTopics.length === 0) {
    return { type: 'unclassified', topicIds: [] };
  }
  return { type: 'complaint', topicIds: matchedTopics };
}

function buildTopicReply(topic, shopName, toneMode, profileTone) {
  const cleanTone = clean(profileTone);
  if (toneMode === 'profile' && cleanTone) {
    const isSoft = /(해요|부드럽|부드러|친근|다정|편안|이웃|동네|상냥)/.test(cleanTone);
    const core = isSoft
      ? topic.replyCore
        .replace(/깊이 사과드립니다\./g, '진심으로 죄송해요.')
        .replace(/죄송합니다\./g, '죄송해요.')
        .replace(/하겠습니다\./g, '할게요.')
      : topic.replyCore;
    const greetings = shopName
      ? (isSoft
        ? [`안녕하세요, ${shopName}입니다.`, `찾아주신 고객님, ${shopName}입니다.`, `소중한 의견 남겨 주신 고객님, ${shopName}입니다.`]
        : [`안녕하세요, ${shopName}입니다.`, `소중한 의견 남겨 주셔서 감사합니다. ${shopName}입니다.`, `찾아주신 고객님께 인사드립니다. ${shopName}입니다.`])
      : (isSoft
        ? ['안녕하세요, 찾아주셔서 고맙습니다.', '소중한 걸음 해 주셔서 고맙습니다.', '방문 후 의견 남겨 주셔서 고맙습니다.']
        : ['안녕하세요, 찾아주셔서 감사합니다.', '소중한 걸음 해 주셔서 감사합니다.', '방문 후 의견 남겨 주셔서 감사합니다.']);
    let closings;
    if (/(간결|짧|담백|핵심|깔끔|단정)/.test(cleanTone)) {
      closings = isSoft
        ? ['말씀 주신 부분을 바로 점검하고 고쳐 나갈게요. 고맙습니다.', '짚어 주신 사항을 즉시 보완해 다음에는 만족을 드릴게요.']
        : ['말씀 주신 사항을 즉시 점검하고 바로잡겠습니다. 감사합니다.', '지적해 주신 부분을 꼼꼼히 보완하여 불편이 없도록 하겠습니다. 감사합니다.'];
    } else if (/(빠르|신속|즉시|실천|행동|개선)/.test(cleanTone)) {
      closings = isSoft
        ? ['말씀해 주신 부분은 오늘 바로 현장에서 확인하고 즉시 고쳐 둘게요. 고맙습니다.', '지적해 주신 점을 직원들과 바로 공유해 현장에서 즉시 개선할게요.']
        : ['말씀해 주신 사항은 오늘 바로 현장에서 확인하고 즉시 개선하겠습니다. 감사합니다.', '지적해 주신 점을 직원들과 즉시 공유하여 같은 불편이 반복되지 않게 하겠습니다. 감사합니다.'];
    } else if (/(솔직|진심|진솔|성심|공감)/.test(cleanTone)) {
      closings = isSoft
        ? ['변명 없이 부족한 모습을 돌아보고 진심을 담아 하나씩 고쳐 나갈게요. 고맙습니다.', '불편하셨을 마음에 깊이 공감하며 성심껏 보완해 나아진 모습을 보여 드릴게요.']
        : ['변명 없이 부족한 점을 돌아보고 말씀 주신 부분을 성심껏 바로잡겠습니다. 감사합니다.', '불편하셨을 마음에 깊이 공감하며 정성을 다해 개선하겠습니다. 감사합니다.'];
    } else if (/(밝|활기|씩씩|에너지|명랑)/.test(cleanTone)) {
      closings = isSoft
        ? ['소중한 말씀 덕분에 꼭 고칠 점을 알았어요. 다음에는 기분 좋게 머무실 수 있게 활기차게 준비할게요.', '남겨 주신 의견을 밑거름 삼아 밝고 정성스러운 모습으로 맞이할게요. 고맙습니다.']
        : ['소중한 의견 덕분에 꼭 보완할 점을 확인했습니다. 다음에는 기분 좋게 만족하실 수 있도록 활기차고 세심하게 준비하겠습니다. 감사합니다.', '남겨 주신 말씀을 밑거름 삼아 밝고 정돈된 모습으로 맞이하겠습니다. 감사합니다.'];
    } else if (/(따뜻|온기|세심|배려)/.test(cleanTone)) {
      closings = isSoft
        ? ['걸음해 주신 마음에 보답하지 못해 아쉬움이 커요. 세심히 살피고 다음에는 따뜻하고 편안한 시간 드릴게요.', '남겨 주신 말씀을 마음 깊이 새기고 다음에는 온기 있는 시간만 드릴 수 있게 챙길게요.']
        : ['걸음해 주신 마음에 보답하지 못해 송구합니다. 세심하게 다시 살피고 다음에는 따뜻하고 편안한 시간을 드리겠습니다. 감사합니다.', '남겨 주신 말씀을 깊이 새기고 작은 부분까지 배려하여 만족스러운 방문이 되도록 준비하겠습니다. 감사합니다.'];
    } else {
      closings = isSoft
        ? ['말씀해 주신 부분을 꼼꼼히 챙겨서 다음에는 한결 편안한 모습으로 맞이할게요. 고맙습니다.', '소중한 의견 잘 새겨듣고 하나씩 정성껏 보완해 나갈게요. 찾아주셔서 고맙습니다.', '아쉬우셨던 점을 차근차근 고쳐서 다음 방문에는 기분 좋은 시간 드릴게요. 고맙습니다.']
        : ['말씀해 주신 부분을 꼼꼼히 보완하여 다음에는 한결 나아진 모습으로 맞이하겠습니다. 감사합니다.', '전해 주신 의견을 무겁게 새기고 매장 운영을 차분히 재점검하겠습니다. 감사합니다.', '남겨 주신 지적을 바탕으로 부족한 점을 바로잡아 믿고 찾으실 수 있도록 노력하겠습니다. 감사합니다.'];
    }
    let hash = 0;
    for (let i = 0; i < cleanTone.length; i += 1) hash = (hash * 31 + cleanTone.charCodeAt(i)) >>> 0;
    return `${greetings[hash % greetings.length]} ${core} ${closings[(hash >>> 3) % closings.length]}`;
  }
  const greeting = shopName ? `안녕하세요, ${shopName}입니다.` : '안녕하세요, 찾아주셔서 감사합니다.';
  let closing = '소중한 말씀 새겨듣고 다음 방문에는 더 편안하고 만족스러운 시간을 드릴 수 있도록 정성을 다하겠습니다. 감사합니다.';
  if (toneMode === 'warm') {
    closing = '남겨 주신 말씀을 마음 깊이 새기고 하나씩 정성껏 고쳐 나가겠습니다. 다음에 들러 주실 때는 기분 좋은 시간만 드릴 수 있도록 노력하겠습니다.';
  }
  return `${greeting} ${topic.replyCore} ${closing}`;
}

function analyzeReviewsBatch(lines, shopName, toneMode, profileTone) {
  const bucketMap = new Map();
  for (const topic of REVIEW_TOPICS) {
    bucketMap.set(topic.id, { topic, sentences: [] });
  }
  const positiveLines = [];
  const unclassifiedLines = [];
  let complaintLineCount = 0;

  for (const line of lines) {
    const res = classifySingleReview(line);
    if (res.type === 'positive') {
      positiveLines.push(line);
    } else if (res.type === 'unclassified') {
      unclassifiedLines.push(line);
    } else {
      complaintLineCount += 1;
      for (const id of res.topicIds) {
        bucketMap.get(id).sentences.push(line);
      }
    }
  }

  const activeTopics = Array.from(bucketMap.values())
    .filter((b) => b.sentences.length > 0)
    .sort((a, b) => b.sentences.length - a.sentences.length)
    .map((b) => ({
      id: b.topic.id,
      title: b.topic.title,
      count: b.sentences.length,
      sentences: b.sentences,
      suggestion: b.topic.suggestion,
      reply: buildTopicReply(b.topic, shopName, toneMode, profileTone)
    }));

  return {
    totalCount: lines.length,
    complaintLineCount,
    positiveLines,
    unclassifiedLines,
    activeTopics
  };
}

function formatReviewsPlainText(report) {
  const lines = [
    '[익명 리뷰 불만 주제 정리 및 답장 초안]',
    `전체 ${report.totalCount}건 중 불만 후보 ${report.complaintLineCount}건, 긍정 제외 ${report.positiveLines.length}건, 미분류 ${report.unclassifiedLines.length}건`,
    ''
  ];

  if (report.activeTopics.length === 0) {
    lines.push('반복되는 명확한 불만 주제가 감지되지 않았습니다.');
  } else {
    report.activeTopics.forEach((item, idx) => {
      lines.push(`${idx + 1}. ${item.title} (${item.count}회 언급)`);
      lines.push('   [실제 해당 문장]');
      for (const s of item.sentences) lines.push(`     "${s}"`);
      lines.push(`   [개선 제안] ${item.suggestion}`);
      lines.push(`   [답장 초안] ${item.reply}`);
      lines.push('');
    });
  }

  if (report.unclassifiedLines.length > 0) {
    lines.push('[미분류 문장 (직접 확인 권장)]');
    for (const u of report.unclassifiedLines) lines.push(`  "${u}"`);
  }

  return lines.join('\n').trim();
}

const REVIEWS_SAMPLE = [
  '점심시간에 음식이 나오는 데 35분 넘게 기다려서 일정이 빠듯하고 힘들었어요.',
  '주문하고 한참 동안 메뉴가 안 나와서 기다림이 너무 길었습니다.',
  '대기 줄도 긴데 조리가 느리게 나와서 아쉬웠습니다.',
  '포장 용기 뚜껑이 덜 닫혔는지 봉투 안에 국물이 새서 불편했어요.',
  '배달 포장해 왔는데 기본으로 주시는 소스가 누락되어 빠졌네요.',
  '바쁘신 건 이해하지만 계산할 때 직원분 말투가 퉁명스러워서 아쉬웠습니다.',
  '대기 시간이 길지 않아서 금방 먹고 갈 수 있어 좋았어요.',
  '가격도 비싸지 않고 양도 부족하지 않아서 만족스럽게 잘 먹었습니다.',
  '주말 오후에 방문했는데 손님이 꽤 많았고 메뉴 구성이 전과 조금 바뀐 듯합니다.'
].join('\n');

export function reviews(ctx) {
  if (!ctx || !ctx.root) return;
  const root = ctx.root;
  const esc = getEsc(ctx);
  const profile = readProfile(ctx);

  let isSample = false;
  let lastSummary = '';
  let asyncSeq = 0;
  const nextToken = () => {
    asyncSeq += 1;
    return asyncSeq;
  };
  const isLatest = (token) => token === asyncSeq;

  root.innerHTML = `
    <h2>리뷰 불만 분석과 답장</h2>
    <p class="lead">고객 리뷰를 한 줄에 하나씩 붙여넣으면 자주 나오는 불만 주제와 원문 문장, 개선 행동, 답장 초안을 함께 정리합니다.</p>
    <div class="split">
      <section class="stack">
        <div class="actions">
          <button type="button" data-action="fill-sample">예시 리뷰 채우기</button>
          <button type="button" data-action="reset-form" hidden>새로 쓰기</button>
        </div>
        <p class="note" data-role="sample-banner" hidden>예시 리뷰가 채워져 있습니다. 실제 가게 정보는 바뀌지 않으며 새로 쓰기를 누르면 비워집니다.</p>
        <div class="stack">
          <label for="reviews-raw">익명 리뷰 목록 (한 줄에 리뷰 하나씩, 고객 실명이나 연락처 제외)</label>
          <textarea id="reviews-raw" rows="11" placeholder="고객 이름이나 전화번호는 빼고 리뷰 문장만 한 줄에 하나씩 붙여넣어 주세요."></textarea>
        </div>
        <div class="stack">
          <label for="reviews-tone">답장 말투 선택</label>
          <select id="reviews-tone">
            <option value="polite">차분하고 정중한 말투</option>
            <option value="warm">따뜻하고 세심한 말투</option>
            <option value="profile">가게 정보에 등록한 말투 반영</option>
          </select>
        </div>
        <p class="error" data-role="form-error" hidden></p>
        <div class="actions">
          <button type="button" class="primary" data-action="analyze">불만 주제 정리하기</button>
        </div>
      </section>
      <section class="result stack" aria-live="polite">
        <div class="stack" data-role="result-body">
          <p class="muted">리뷰를 입력하고 불만 주제 정리하기를 누르면 긍정 문장은 제외하고 불만 후보와 미분류 문장을 나누어 보여 드립니다.</p>
        </div>
        <div class="actions" data-role="result-actions" hidden>
          <button type="button" data-action="copy-all">전체 분석과 답장 복사</button>
        </div>
        <div class="stack" data-role="ai-box" hidden></div>
      </section>
    </div>
  `;

  const rawInput = root.querySelector('#reviews-raw');
  const toneSelect = root.querySelector('#reviews-tone');
  const sampleBanner = root.querySelector('[data-role="sample-banner"]');
  const resetBtn = root.querySelector('[data-action="reset-form"]');
  const errorEl = root.querySelector('[data-role="form-error"]');
  const resultBody = root.querySelector('[data-role="result-body"]');
  const resultActions = root.querySelector('[data-role="result-actions"]');
  const aiBox = root.querySelector('[data-role="ai-box"]');

  function clearResults(changedByInput) {
    lastSummary = '';
    errorEl.hidden = true;
    errorEl.textContent = '';
    resultActions.hidden = true;
    aiBox.replaceChildren();
    aiBox.hidden = true;
    resultBody.innerHTML = `<p class="muted">${
      changedByInput
        ? '입력 내용이 바뀌어 이전 분석 결과를 지웠습니다. 불만 주제 정리하기를 다시 눌러 주세요.'
        : '리뷰를 입력하고 불만 주제 정리하기를 누르면 긍정 문장은 제외하고 불만 후보와 미분류 문장을 나누어 보여 드립니다.'
    }</p>`;
  }

  function updateControls() {
    resetBtn.hidden = !(clean(rawInput.value) || isSample);
    sampleBanner.hidden = !isSample;
  }

  rawInput.addEventListener('input', () => {
    updateControls();
    clearResults(true);
  });

  toneSelect.addEventListener('change', () => {
    clearResults(true);
  });

  root.querySelector('[data-action="fill-sample"]').addEventListener('click', () => {
    isSample = true;
    rawInput.value = REVIEWS_SAMPLE;
    updateControls();
    clearResults(false);
    if (typeof ctx.toast === 'function') ctx.toast('예시 리뷰를 채웠습니다. 불만 주제 정리하기를 눌러 보세요.');
  });

  resetBtn.addEventListener('click', () => {
    isSample = false;
    rawInput.value = '';
    toneSelect.value = 'polite';
    updateControls();
    clearResults(false);
  });

  root.querySelector('[data-action="analyze"]').addEventListener('click', () => {
    const lines = splitLines(rawInput.value);
    if (lines.length === 0) {
      errorEl.textContent = '분석할 리뷰를 한 줄 이상 입력해 주세요.';
      errorEl.hidden = false;
      rawInput.focus();
      return;
    }
    errorEl.hidden = true;
    errorEl.textContent = '';

    const activeProfile = isSample ? { shop: '', tone: '' } : readProfile(ctx);
    const report = analyzeReviewsBatch(lines, activeProfile.shop, toneSelect.value, activeProfile.tone);
    lastSummary = formatReviewsPlainText(report);

    const topicsHtml = report.activeTopics.length > 0
      ? report.activeTopics.map((item, idx) => {
          const quotes = item.sentences.map((s) => `<li>"${esc(s)}"</li>`).join('');
          return `
            <article class="item stack">
              <div class="row">
                <strong>${idx + 1}. ${esc(item.title)}</strong>
                <span class="big">${item.count}회</span>
              </div>
              <div class="stack">
                <strong>[실제 해당 문장]</strong>
                <ul>${quotes}</ul>
              </div>
              <p><strong>[개선 제안]</strong> ${esc(item.suggestion)}</p>
              <div class="stack">
                <strong>[답장 초안]</strong>
                <div class="output">${esc(item.reply)}</div>
                <div class="actions">
                  <button type="button" data-reply-idx="${idx}">이 답장만 복사</button>
                </div>
              </div>
            </article>
          `;
        }).join('')
      : '<p class="note">부정 표현이 결합된 반복 불만 후보가 발견되지 않았습니다. 아래 미분류 문장이 있다면 직접 확인해 주세요.</p>';

    const unclassifiedHtml = report.unclassifiedLines.length > 0
      ? `
        <div class="item stack">
          <strong>[미분류 문장 ${report.unclassifiedLines.length}건]</strong>
          <p class="muted">표현이 모호하거나 주제를 단정하기 어려워 불만 횟수에 넣지 않은 문장입니다. 직접 읽어 보고 판단해 주세요.</p>
          <ul>${report.unclassifiedLines.map((u) => `<li>"${esc(u)}"</li>`).join('')}</ul>
        </div>
      `
      : '';

    const positiveNote = report.positiveLines.length > 0
      ? `<p class="muted">긍정 표현으로 확인된 ${report.positiveLines.length}줄(예 "비싸지 않고 좋았어요" 등)은 불만 집계에서 제외했습니다.</p>`
      : '';

    resultBody.innerHTML = `
      <div class="item stack">
        <p>전체 <strong>${report.totalCount}줄</strong> 중 불만 후보 <strong>${report.complaintLineCount}줄</strong>, 긍정 제외 <strong>${report.positiveLines.length}줄</strong>, 미분류 <strong>${report.unclassifiedLines.length}줄</strong></p>
        ${positiveNote}
      </div>
      <div class="stack">${topicsHtml}</div>
      ${unclassifiedHtml}
    `;

    resultBody.querySelectorAll('[data-reply-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-reply-idx'));
        const target = report.activeTopics[idx];
        if (!target) return;
        runCopy(ctx, root, nextToken, isLatest, btn, target.reply, '답장 초안을 복사했습니다.');
      });
    });

    resultActions.hidden = false;

    const selectedTone = toneSelect.value;
    const customTone = clean(activeProfile.tone);
    const useCustomTone = selectedTone === 'profile' && customTone && (!isSample || (report.activeTopics.length > 0 && !report.activeTopics[0].reply.endsWith('정성을 다하겠습니다. 감사합니다.')));
    const toneHint = selectedTone === 'warm'
      ? '따뜻하고 세심하게 공감하며 변명 없는 자연스러운 존댓말을 사용해 주세요.'
      : (useCustomTone
        ? `가게 응대 말투 기준은 "${customTone}"입니다. 이 말투 기준에 맞춰 변명 없이 자연스럽게 작성해 주세요.`
        : '차분하고 정중하며 변명 없는 자연스러운 존댓말을 사용해 주세요.');

    const aiPrompt = [
      '아래 고객 리뷰 불만 주제 정리 결과를 바탕으로 각 불만 리뷰에 바로 달 수 있는 맞춤 답장 문구와 이번 주 매장에서 직원들과 실천할 개선 행동 세 가지를 다듬어 주세요.',
      toneHint,
      '이미 계산된 언급 횟수나 줄 수 같은 수치를 새로 세거나 임의로 판단하지 마시고, 가운뎃점이나 줄표, 쌍점, 과장된 약속 없이 작성해 주세요.',
      '',
      lastSummary
    ].join('\n');
    mountAi(ctx, aiBox, aiPrompt);
  });

  root.querySelector('[data-action="copy-all"]').addEventListener('click', (e) => {
    runCopy(ctx, root, nextToken, isLatest, e.currentTarget, lastSummary, '전체 분석 결과와 답장 초안을 복사했습니다.');
  });

  updateControls();
}

function normalizeManualStep(line) {
  const cleaned = clean(line).replace(/^[1-9]\d*\s*(?:(?:\.(?!\d)|\))\s*|단계(?:\s*[.)\x3a]\s*|\s+))/, '').trim();
  if (!cleaned) return '';
  return /[.?!]$/.test(cleaned) ? cleaned : `${cleaned}.`;
}

function buildPracticeDrill(data, shopContext) {
  const firstStep = data.steps[0] || '첫 준비 작업';
  const lastStep = data.steps[data.steps.length - 1] || '마무리 정리';
  const mainCaution = data.cautions[0] || '안전과 위생 수칙';
  const stopRule = data.stops[0] || '평소와 다른 이상 징후가 보일 때';
  const doneRule = data.dones[0] || '정해진 마무리 상태 확인';

  const drills = [
    {
      question: `작업 도중 "${stopRule}" 상황이 생기면 어떻게 행동해야 하나요?`,
      criteria: '혼자 임의로 해결하려 하지 않고 즉시 작업을 멈춘 뒤 사장님이나 관리자에게 바로 알리는지 확인합니다.'
    },
    {
      question: `업무 시작 전에 꼭 기억해야 할 주의사항("${mainCaution}")을 직접 말하고 준비 상태를 보여 주세요.`,
      criteria: '위험 요소나 위생 구분 기준을 정확히 이해하고 보호구나 도구를 올바르게 구분해 챙기는지 확인합니다.'
    },
    {
      question: `매뉴얼을 보면서 첫 단계("${firstStep}")부터 마지막 단계("${lastStep}")까지 순서대로 실습해 보세요.`,
      criteria: '중간 순서를 건너뛰지 않고 각 단계를 차분하게 수행하며 매장 원칙을 지키는지를 봅니다.'
    },
    {
      question: '작업을 모두 마친 뒤 무엇을 보고 완료되었다고 판단하는지 스스로 점검해 보고해 주세요.',
      criteria: `"${doneRule}" 기준을 빠짐없이 직접 눈으로 확인한 뒤 마무리하는지 점검합니다.`
    }
  ];

  if (shopContext.rules) {
    drills.push({
      question: `이 업무를 하면서 우리 매장 기본 원칙("${shopContext.rules}")을 어떻게 함께 지켜야 하나요?`,
      criteria: '매장 공통 원칙을 실제 작업 동선과 손님 응대에 자연스럽게 연결해 설명하는지 확인합니다.'
    });
  }

  return drills;
}

function formatGuidePlainText(manual, checkedSet) {
  const lines = [
    `[${manual.title} 신규 직원 교육 매뉴얼]`,
    ''
  ];

  if (manual.contextLines.length > 0) {
    lines.push('[매장 기본 안내]');
    for (const info of manual.contextLines) lines.push(`  ${info}`);
    lines.push('');
  }

  lines.push('[즉시 작업 중지 및 보고 기준]');
  for (const s of manual.stops) lines.push(`  ${s}`);
  lines.push('');

  lines.push('[작업 전 주의사항]');
  for (const c of manual.cautions) lines.push(`  ${c}`);
  lines.push('');

  lines.push('[순서별 작업 절차]');
  manual.steps.forEach((step, i) => {
    lines.push(`  ${i + 1}단계. ${step}`);
  });
  lines.push('');

  lines.push('[업무 완료 확인 기준]');
  for (const d of manual.dones) lines.push(`  ${d}`);
  lines.push('');

  lines.push('[현장 점검 체크리스트]');
  manual.checklist.forEach((item, idx) => {
    const mark = checkedSet.has(idx) ? '[완료]' : '[미완료]';
    lines.push(`  ${mark} ${item}`);
  });
  lines.push('');

  lines.push('[신규 직원 실습 문제와 확인 기준]');
  manual.drills.forEach((drill, idx) => {
    lines.push(`  실습 ${idx + 1}. ${drill.question}`);
    lines.push(`    확인 기준 ${drill.criteria}`);
  });

  return lines.join('\n').trim();
}

const GUIDE_SAMPLE = {
  shopContext: {
    shop: '해오름 브런치 카페',
    industry: '브런치 카페',
    hours: '오전 8시 30분부터 오후 8시까지',
    service: '커피 음료 및 구운 샌드위치',
    tone: '밝고 차분한 존댓말',
    rules: '조리 전 손 씻기와 행주 용도별 구분 사용'
  },
  title: '오픈 커피 머신 점검 및 시음 추출',
  steps: [
    '매장 환기 팬과 조명을 켜고 손 세정제로 손을 30초 이상 깨끗이 씻습니다',
    '커피 머신 전원을 확인하고 보일러 압력과 온도가 정상 범위에 올랐는지 봅니다',
    '그룹헤드에 뜨거운 물을 5초간 흘려보내 내부에 남은 잔여물을 비웁니다',
    '그라인더 분쇄도를 확인하고 첫 에스프레소 두 잔을 내려 추출 시간을 잽니다',
    '추출 상태를 확인한 뒤 스팀 노즐을 전용 젖은 행주로 닦고 증기를 한 번 분사해 비웁니다'
  ].join('\n'),
  caution: [
    '그룹헤드와 스팀 노즐 금속 부분은 매우 뜨거우니 맨손으로 만지지 마세요',
    '우유 스팀 전용 행주와 작업대 닦기용 행주를 절대 섞어 쓰지 마세요'
  ].join('\n'),
  stop: '머신에서 타는 냄새나 이상 경보음이 나거나 보일러 압력이 오르지 않으면 작업을 즉시 멈추고 사장님에게 연락합니다',
  done: '에스프레소 추출 시간이 25초에서 30초 사이로 맞춰지고 작업대 물기와 원두 가루가 깨끗이 정리되어 있으면 완료입니다'
};

export function guide(ctx) {
  if (!ctx || !ctx.root) return;
  const root = ctx.root;
  const esc = getEsc(ctx);
  const initialProfile = readProfile(ctx);
  const profileReady = hasProfileData(initialProfile);

  let isSample = false;
  let currentManual = null;
  let checkedIndices = new Set();
  let asyncSeq = 0;
  const nextToken = () => {
    asyncSeq += 1;
    return asyncSeq;
  };
  const isLatest = (token) => token === asyncSeq;

  const profileNoticeHtml = profileReady
    ? `<div class="item stack" data-role="profile-box">
         <strong>등록된 가게 정보가 매뉴얼에 함께 반영됩니다</strong>
         <p class="muted">${esc([initialProfile.shop, initialProfile.industry, initialProfile.hours].filter(Boolean).join(', ') || '가게 기본 원칙과 응대 기준 반영')}</p>
       </div>`
    : `<div class="item row" data-role="profile-box">
         <span class="muted">가게 정보를 먼저 등록해 두면 매장 이름과 영업 원칙이 교육 매뉴얼에 자동 반영됩니다.</span>
         <button type="button" class="link" data-action="go-profile">가게 정보 입력하러 가기</button>
       </div>`;

  root.innerHTML = `
    <h2>직원 교육 매뉴얼</h2>
    <p class="lead">반복되는 매장 업무를 한 줄씩 적어 주시면 신규 직원이 바로 따라 할 수 있는 순서별 매뉴얼과 점검표, 실습 문제를 만듭니다.</p>
    <div class="split">
      <section class="stack">
        <div class="actions">
          <button type="button" data-action="fill-sample">수업용 예시 채우기</button>
          <button type="button" data-action="reset-form" hidden>새로 쓰기</button>
        </div>
        <p class="note" data-role="sample-banner" hidden>수업용 예시가 채워져 있습니다. 실제 가게 정보와 섞이지 않도록 예시 매장 기준으로 매뉴얼을 만들며 새로 쓰기를 누르면 돌아갑니다.</p>
        <p class="note">실제 고객의 이름이나 전화번호, 주소 같은 개인정보는 어떤 칸에도 입력하지 마세요.</p>
        ${profileNoticeHtml}
        <div class="stack">
          <label for="guide-title">반복 업무명</label>
          <input id="guide-title" type="text" placeholder="예 오픈 커피 머신 점검, 마감 홀 청소, 포장 주문 확인">
        </div>
        <div class="stack">
          <label for="guide-steps">사장님 작업 설명 (한 줄에 한 단계씩 순서대로 입력)</label>
          <textarea id="guide-steps" rows="6" placeholder="한 줄에 한 동작씩 순서대로 적어 주세요."></textarea>
        </div>
        <div class="stack">
          <label for="guide-caution">주의사항 (안전, 위생, 자주 틀리는 점)</label>
          <textarea id="guide-caution" rows="3" placeholder="직원이 다치거나 실수하기 쉬운 점을 한 줄씩 적어 주세요."></textarea>
        </div>
        <div class="stack">
          <label for="guide-stop">중지 조건 (작업을 즉시 멈추고 보고할 상황)</label>
          <textarea id="guide-stop" rows="2" placeholder="직원이 임의로 처리하지 말고 바로 멈춘 뒤 알려야 하는 상황을 적어 주세요."></textarea>
        </div>
        <div class="stack">
          <label for="guide-done">완료 기준 (마무리 확인 기준)</label>
          <textarea id="guide-done" rows="2" placeholder="어떤 상태가 되어야 업무가 제대로 끝난 것인지 적어 주세요."></textarea>
        </div>
        <p class="error" data-role="form-error" hidden></p>
        <div class="actions">
          <button type="button" class="primary" data-action="generate">교육 매뉴얼 만들기</button>
        </div>
      </section>
      <section class="result stack" aria-live="polite">
        <div class="stack" data-role="result-body">
          <p class="muted">업무 내용과 중지 조건, 완료 기준을 입력하고 교육 매뉴얼 만들기를 누르면 단계별 지침과 실습 체크리스트가 준비됩니다.</p>
        </div>
        <div class="actions" data-role="result-actions" hidden>
          <button type="button" data-action="copy-manual">매뉴얼 복사</button>
          <button type="button" data-action="download-manual">텍스트 내려받기</button>
        </div>
        <div class="stack" data-role="ai-box" hidden></div>
      </section>
    </div>
  `;

  const titleInput = root.querySelector('#guide-title');
  const stepsInput = root.querySelector('#guide-steps');
  const cautionInput = root.querySelector('#guide-caution');
  const stopInput = root.querySelector('#guide-stop');
  const doneInput = root.querySelector('#guide-done');
  const sampleBanner = root.querySelector('[data-role="sample-banner"]');
  const profileBox = root.querySelector('[data-role="profile-box"]');
  const resetBtn = root.querySelector('[data-action="reset-form"]');
  const errorEl = root.querySelector('[data-role="form-error"]');
  const resultBody = root.querySelector('[data-role="result-body"]');
  const resultActions = root.querySelector('[data-role="result-actions"]');
  const aiBox = root.querySelector('[data-role="ai-box"]');
  const goProfileBtn = root.querySelector('[data-action="go-profile"]');

  if (goProfileBtn) {
    goProfileBtn.addEventListener('click', () => {
      if (typeof ctx.go === 'function') ctx.go('profile');
    });
  }

  function hasAnyInput() {
    return Boolean(
      clean(titleInput.value) || clean(stepsInput.value) ||
      clean(cautionInput.value) || clean(stopInput.value) ||
      clean(doneInput.value) || isSample
    );
  }

  function updateControls() {
    resetBtn.hidden = !hasAnyInput();
    sampleBanner.hidden = !isSample;
    if (profileBox) profileBox.hidden = isSample;
  }

  function clearResults(changedByInput) {
    currentManual = null;
    checkedIndices = new Set();
    errorEl.hidden = true;
    errorEl.textContent = '';
    resultActions.hidden = true;
    aiBox.replaceChildren();
    aiBox.hidden = true;
    resultBody.innerHTML = `<p class="muted">${
      changedByInput
        ? '입력 내용이 바뀌어 이전 매뉴얼을 지웠습니다. 교육 매뉴얼 만들기를 다시 눌러 주세요.'
        : '업무 내용과 중지 조건, 완료 기준을 입력하고 교육 매뉴얼 만들기를 누르면 단계별 지침과 실습 체크리스트가 준비됩니다.'
    }</p>`;
  }

  function buildContextLines(shopCtx) {
    const lines = [];
    if (shopCtx.shop || shopCtx.industry) {
      lines.push(`매장 안내 ${[shopCtx.shop, shopCtx.industry].filter(Boolean).join(' ')}`);
    }
    if (shopCtx.hours) lines.push(`영업 시간 ${shopCtx.hours}`);
    if (shopCtx.service) lines.push(`주요 메뉴 및 서비스 ${shopCtx.service}`);
    if (shopCtx.tone) lines.push(`손님 응대 말투 ${shopCtx.tone}`);
    if (shopCtx.rules) lines.push(`매장 기본 원칙 ${shopCtx.rules}`);
    return lines;
  }

  function updateChecklistStatus() {
    if (!currentManual) return;
    const statusEl = resultBody.querySelector('[data-role="check-progress"]');
    const doneNoteEl = resultBody.querySelector('[data-role="check-complete"]');
    const total = currentManual.checklist.length;
    const doneCount = checkedIndices.size;
    if (statusEl) {
      statusEl.textContent = `전체 ${total}개 항목 중 ${doneCount}개 확인 완료`;
    }
    if (doneNoteEl) {
      doneNoteEl.hidden = !(total > 0 && doneCount === total);
    }
  }

  function renderManual() {
    if (!currentManual) return;
    const m = currentManual;

    const contextHtml = m.contextLines.length > 0
      ? `<div class="item stack">
           <strong>[매장 기본 기준]</strong>
           <ul>${m.contextLines.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>
         </div>`
      : '';

    const checklistHtml = m.checklist.map((item, idx) => {
      const id = `guide-chk-${idx}`;
      const checkedAttr = checkedIndices.has(idx) ? ' checked' : '';
      return `
        <div class="row">
          <input id="${id}" type="checkbox" data-chk-idx="${idx}"${checkedAttr}>
          <label for="${id}">${esc(item)}</label>
        </div>
      `;
    }).join('');

    const drillsHtml = m.drills.map((d, idx) => `
      <div class="item stack">
        <strong>실습 ${idx + 1}. ${esc(d.question)}</strong>
        <p class="muted">확인 기준 ${esc(d.criteria)}</p>
      </div>
    `).join('');

    resultBody.innerHTML = `
      <h3>${esc(m.title)} 매뉴얼</h3>
      ${contextHtml}
      <div class="note stack">
        <strong>[즉시 작업 중지 및 보고 조건]</strong>
        <ul>${m.stops.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
      </div>
      <div class="item stack">
        <strong>[작업 전 주의사항]</strong>
        <ul>${m.cautions.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
      </div>
      <div class="item stack">
        <strong>[순서별 작업 절차]</strong>
        <ol>${m.steps.map((step) => `<li>${esc(step)}</li>`).join('')}</ol>
      </div>
      <div class="item stack">
        <strong>[업무 완료 확인 기준]</strong>
        <ul>${m.dones.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>
      </div>
      <div class="item stack">
        <div class="row">
          <strong>[실습 및 현장 점검 체크리스트]</strong>
          <button type="button" data-action="restart-checks">체크 다시 시작</button>
        </div>
        <p class="muted" data-role="check-progress"></p>
        <div class="stack">${checklistHtml}</div>
        <p class="note" data-role="check-complete" hidden>모든 점검 항목을 완료했습니다. 마무리 상태를 한 번 더 살핀 뒤 업무를 마쳐 주세요.</p>
      </div>
      <div class="stack">
        <strong>[신규 직원 실습 문제와 확인 기준]</strong>
        ${drillsHtml}
      </div>
    `;

    const syncGuideAiPrompt = () => {
      const plainForAi = formatGuidePlainText(m, checkedIndices);
      const aiPrompt = [
        '다음 신규 직원 교육 매뉴얼 초안을 바탕으로 일을 처음 배우는 직원이 더 쉽게 이해할 수 있도록 어려운 표현을 풀고 자주 묻는 질문 두 가지를 덧붙여 주세요.',
        '단계 수나 시간 같은 수치를 임의로 바꾸거나 판단하지 마시고, 고객 개인정보 예시를 넣지 마세요.',
        '가운뎃점이나 줄표, 쌍점, 과장된 표현 없이 짧은 행동 중심의 자연스러운 존댓말로 작성해 주세요.',
        '',
        plainForAi
      ].join('\n');
      mountAi(ctx, aiBox, aiPrompt);
    };

    resultBody.querySelectorAll('[data-chk-idx]').forEach((box) => {
      box.addEventListener('change', () => {
        const idx = Number(box.getAttribute('data-chk-idx'));
        if (box.checked) checkedIndices.add(idx);
        else checkedIndices.delete(idx);
        updateChecklistStatus();
        syncGuideAiPrompt();
      });
    });

    const restartBtn = resultBody.querySelector('[data-action="restart-checks"]');
    if (restartBtn) {
      restartBtn.addEventListener('click', () => {
        checkedIndices = new Set();
        resultBody.querySelectorAll('[data-chk-idx]').forEach((box) => {
          box.checked = false;
        });
        updateChecklistStatus();
        syncGuideAiPrompt();
        if (typeof ctx.toast === 'function') ctx.toast('체크리스트를 처음부터 다시 점검할 수 있게 비웠습니다.');
      });
    }

    updateChecklistStatus();
    resultActions.hidden = false;
    syncGuideAiPrompt();
  }

  [titleInput, stepsInput, cautionInput, stopInput, doneInput].forEach((el) => {
    el.addEventListener('input', () => {
      updateControls();
      clearResults(true);
    });
  });

  root.querySelector('[data-action="fill-sample"]').addEventListener('click', () => {
    isSample = true;
    titleInput.value = GUIDE_SAMPLE.title;
    stepsInput.value = GUIDE_SAMPLE.steps;
    cautionInput.value = GUIDE_SAMPLE.caution;
    stopInput.value = GUIDE_SAMPLE.stop;
    doneInput.value = GUIDE_SAMPLE.done;
    updateControls();
    clearResults(false);
    if (typeof ctx.toast === 'function') ctx.toast('수업용 예시를 채웠습니다. 교육 매뉴얼 만들기를 눌러 확인해 보세요.');
  });

  resetBtn.addEventListener('click', () => {
    isSample = false;
    titleInput.value = '';
    stepsInput.value = '';
    cautionInput.value = '';
    stopInput.value = '';
    doneInput.value = '';
    updateControls();
    clearResults(false);
  });

  root.querySelector('[data-action="generate"]').addEventListener('click', () => {
    const title = clean(titleInput.value);
    const steps = splitLines(stepsInput.value).map(normalizeManualStep).filter(Boolean);
    if (!title) {
      errorEl.textContent = '반복 업무명을 입력해 주세요.';
      errorEl.hidden = false;
      titleInput.focus();
      return;
    }
    if (steps.length === 0) {
      errorEl.textContent = '사장님 작업 설명을 한 줄 이상 입력해 주세요.';
      errorEl.hidden = false;
      stepsInput.focus();
      return;
    }

    const cautionsRaw = splitLines(cautionInput.value).map(normalizeManualStep).filter(Boolean);
    const stopsRaw = splitLines(stopInput.value).map(normalizeManualStep).filter(Boolean);
    const donesRaw = splitLines(doneInput.value).map(normalizeManualStep).filter(Boolean);

    const cautions = cautionsRaw.length > 0
      ? cautionsRaw
      : ['작업 전 손 위생과 주변 안전 상태를 먼저 확인합니다.'];
    const stops = stopsRaw.length > 0
      ? stopsRaw
      : ['장비 이상이나 안전 위험이 보이면 즉시 작업을 멈추고 사장님에게 알립니다.'];
    const dones = donesRaw.length > 0
      ? donesRaw
      : ['사용한 도구와 주변 정리를 마치고 빠진 단계가 없는지 확인합니다.'];

    errorEl.hidden = true;
    errorEl.textContent = '';

    const shopCtx = isSample ? GUIDE_SAMPLE.shopContext : readProfile(ctx);
    const contextLines = buildContextLines(shopCtx);
    const checklist = [
      ...steps.map((s, idx) => `${idx + 1}단계 수행 확인 ${s}`),
      ...dones.map((d) => `완료 기준 확인 ${d}`)
    ];
    const drills = buildPracticeDrill({ steps, cautions, stops, dones }, shopCtx);

    currentManual = {
      title,
      contextLines,
      steps,
      cautions,
      stops,
      dones,
      checklist,
      drills
    };
    checkedIndices = new Set();
    renderManual();
  });

  root.querySelector('[data-action="copy-manual"]').addEventListener('click', (e) => {
    if (!currentManual) return;
    const text = formatGuidePlainText(currentManual, checkedIndices);
    runCopy(ctx, root, nextToken, isLatest, e.currentTarget, text, '교육 매뉴얼을 복사했습니다.');
  });

  root.querySelector('[data-action="download-manual"]').addEventListener('click', () => {
    if (!currentManual) return;
    const text = formatGuidePlainText(currentManual, checkedIndices);
    const datePart = compactDateDigits(typeof ctx.today === 'function' ? ctx.today() : '');
    const fname = `직원교육매뉴얼_${safeFilenamePart(currentManual.title)}_${datePart}.txt`;
    runDownload(ctx, fname, text);
  });

  updateControls();
}
