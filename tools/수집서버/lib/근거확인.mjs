// 근거 확인(설계 6-7 2): 카드 사실의 근거 주소를 열어 인용이 원문에 있는지 본다. 코드만 돈다(AI 없음).
// 여는 일은 tools/lib/공개쪽읽기.js의 읽기에 맡긴다: http · https만, 기본 포트만, 이름을 풀어 모두 공인 IP일 때 그 IP로만 붙고,
// 넘김마다 처음부터 다시 확인하며, 숫자 주소(169.254.169.254 같은 메타데이터 주소)와 안쪽 이름(metadata.google.internal)을 열지 않는다.
// 메타데이터 머리말 · 쿠키 · 로그인을 보내지 않는다. 15초 · 2MB · 넘김 3번, EUC-KR도 읽는다. 인용 대조는 grok-contests.cjs의 본문 정리와 같다.
// 결과는 사실마다 「확인됨 · 인용 없음 · 열리지 않음 · 확인 못 함(PDF · HWP · 스크립트 화면)」이다.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const 공개쪽 = require('../../lib/공개쪽읽기.js');
const 그록 = require('../../lib/grok-contests.cjs');

export const 결과들 = Object.freeze(['확인됨', '인용 없음', '열리지 않음', '확인 못 함']);
export const 기본선택 = Object.freeze({ 시한: 15000, 전체시한: 20000, 최대바이트: 2 * 1024 * 1024, 최대넘김: 3 });

/**
 * 한 바퀴 동안 쓰는 확인기. 같은 주소는 한 번만 연다. 한도(주소 수)를 넘으면 null(다음 바퀴에 다시)을 돌려준다.
 * 시험만 쓰는 자리: 읽기(바꿔 끼울 읽기 함수), 선택(공개쪽읽기의 lookup · 주소허용 · 포트허용). 운영 코드는 넘기지 않는다.
 */
export function 근거확인기({ 한도 = 80, 읽기 = 공개쪽.읽기, 선택 = {} } = {}) {
  const 쪽들 = new Map();
  let 연수 = 0;
  const 쪽 = (url) => {
    if (!쪽들.has(url)) {
      if (연수 >= 한도) return null;
      연수 += 1;
      쪽들.set(url, Promise.resolve(읽기(url, { ...기본선택, ...선택 })).catch(() => ({ 됨: false, 까닭: '읽는 중에 끊겼다' })));
    }
    return 쪽들.get(url);
  };
  /** 사실 하나 → { check, checkedUrl } 또는 null(한도로 이번에 못 봄). 근거 주소가 없으면 { check: null }. */
  async function 사실(fact) {
    if (!fact?.sourceUrl) return { check: null, checkedUrl: null };
    const 약속 = 쪽(fact.sourceUrl);
    if (!약속) return null;
    const page = await 약속;
    if (!page?.됨) return { check: /^글이 아닌 형식/.test(page?.까닭 || '') ? '확인 못 함' : '열리지 않음', checkedUrl: page?.끝주소 || null };
    const quote = 그록.본문(fact.quote || '');
    if (quote.length < 5) return { check: '확인 못 함', checkedUrl: page.끝주소 };
    const body = 그록.본문(page.글);
    if (body.includes(quote)) return { check: '확인됨', checkedUrl: page.끝주소 };
    // 글이 거의 없는 쪽은 스크립트가 그리는 화면이다 — 인용이 없다고 말할 수 없다.
    return { check: body.length < 200 ? '확인 못 함' : '인용 없음', checkedUrl: page.끝주소 };
  }
  return { 사실, 열어본수: () => 연수 };
}

/** 주소의 사이트(www. 뺌). */
export const 사이트 = (url) => { try { return new URL(url).hostname.replace(/^www\./i, '').toLowerCase(); } catch { return ''; } };

// 여러 사람이 한 호스트 아래 글을 올리는 곳. 호스트가 같아도 주인이 다르다(주최의 블로그 글과 남이 옮겨 적은 글이 모두 blog.naver.com이다).
const 여럿이쓰는곳 = new RegExp('(^|\\.)(?:' + ['(?:blog|cafe|post|form)\\.naver\\.com', 'naver\\.me', '(?:blog|cafe)\\.daum\\.net', 'instagram\\.com', 'facebook\\.com', 'x\\.com', 'twitter\\.com',
  'threads\\.(?:net|com)', 'youtube\\.com', 'youtu\\.be', 'tiktok\\.com', 'linkedin\\.com', 'reddit\\.com', 'brunch\\.co\\.kr', 'velog\\.io', 'medium\\.com', 'github\\.com', 'band\\.us',
  '(?:pf|open)\\.kakao\\.com', 'forms\\.gle', '(?:docs|drive|sites)\\.google\\.com', 'notion\\.so', 'linktr\\.ee'].join('|') + ')$', 'i');
/** 호스트만 같아서는 같은 주인이라고 볼 수 없는 주소인가. */
export const 여럿이쓰는곳인가 = (url) => 여럿이쓰는곳.test(사이트(url));

/** 확인한 주소가 카드의 공식 원문인가: 공식 주소와 같은 사이트이고 모음 사이트가 아니다(여럿이 쓰는 곳은 부르는 쪽이 같은 쪽인지 더 본다). */
export function 공식원문인가(card, url) {
  if (!url || !card.officialUrl) return false;
  const a = 사이트(url), b = 사이트(card.officialUrl);
  return Boolean(a) && a === b && !그록.모음사이트.test(a);
}

/** 여러 사실을 동시 n개로 확인한다. 바뀐 카드 id 목록을 돌려준다. */
export async function 카드들확인(cards, 확인기, { 지금 = Date.now(), 동시 = 6, 다시열기ms = 6 * 3600e3 } = {}) {
  const 일 = [];
  for (const card of cards) {
    for (const fact of card.facts || []) {
      if (!fact.sourceUrl) continue;
      const 때됨 = fact.check == null || (fact.check === '열리지 않음' && (fact.tries || 0) < 3 && 지금 - Date.parse(fact.checkedAt || 0) >= 다시열기ms);
      if (때됨) 일.push({ card, fact });
    }
  }
  const 바뀐 = new Set();
  let i = 0;
  const 일꾼 = async () => {
    while (i < 일.length) {
      const { card, fact } = 일[i++];
      const r = await 확인기.사실(fact);
      if (!r) continue;
      fact.check = r.check; fact.checkedUrl = r.checkedUrl; fact.checkedAt = new Date(지금).toISOString(); fact.tries = (fact.tries || 0) + 1;
      바뀐.add(card.id);
    }
  };
  await Promise.all(Array.from({ length: Math.min(동시, 일.length) }, 일꾼));
  return [...바뀐];
}

/** 근거 주소가 있는 사실이 모두 한 번은 확인됐나(1단계 거르기는 그 뒤에 한다). */
export const 확인끝났나 = (card) => (card.facts || []).every((f) => !f.sourceUrl || f.check != null);
