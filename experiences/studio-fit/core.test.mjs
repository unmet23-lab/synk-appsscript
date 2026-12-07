// node --test experiences/studio-fit/core.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  cleanPick, isComplete, isDimBudget, decide, resultOf, memoOf, makeStore, warningsOf, displayDirectionOf, migrateBudget, auditRequestText, requestUrlOf,
} from './core.mjs';
import {
  AUDIT_URL, AUDIT_TIMEOUT_MS, AUDIT_DISCLAIMER, AUDIT_FETCH_NOTE, AUDIT_FIELDS, HOOK_TYPES, buildLocalAudit, checkAuditForm, auditRequestBody,
  normalizeServerAudit, auditText, auditIndustryOf, cleanPageUrl, josa,
  AUDIT_UNREAD_NOTE, AUDIT_UNCHECKED_LINE, AUDIT_MAIL_FAILED, settleAudit, freshAuditState, auditAfterPick,
} from './audit.mjs';
import {
  CATEGORIES, INDUSTRIES, PLACES, BUDGETS, FEELS, PRODUCTS, DIRECTIONS, WARNINGS, NOTICES, REASONS, PRICE_NOTE, REQUEST_URL, STORE_KEY,
} from './data.mjs';

const HERE = import.meta.dirname;

// 판(261204-MARKETING-ad-fit-check) 결정표를 글 그대로 옮긴 기대값. core.mjs와 따로 적어 서로 대조한다.
function expected(cat, place, budget) {
  const prod = cat === 'product';
  const notices = [];
  let main; let alt;
  const table = {
    b99: () => (prod ? ['photo', 's15'] : (notices.push('photoOnly'), ['s15', 'd30'])),
    b29: () => ['s15', prod ? 'photo' : 'd30'],
    b59: () => ['d30', 's15'],
    b149: () => ['p60', 'd30'],
    b250: () => ['corp', 'p60'],
  };
  if (budget !== 'unknown') {
    [main, alt] = table[budget]();
    if (place === 'photo' && ['b59', 'b149', 'b250'].includes(budget) && prod) { alt = 'photo'; notices.push('mixed'); }
  } else {
    const byPlace = {
      photo: () => (prod ? ['photo', 's15'] : (notices.push('photoOnly'), ['s15', 'd30'])),
      short: () => ['s15', prod ? 'photo' : 'd30'],
      wide: () => (cat === 'brand' ? ['corp', 'p60'] : ['d30', 's15']),
      multi: () => (cat === 'brand' ? ['corp', 'p60'] : ['p60', 'd30']),
    };
    [main, alt] = byPlace[place]();
  }
  return { main, alt, notices };
}

const PRICES = { photo: '9.9만원부터', s15: '29만원부터', d30: '59만원부터', p60: '149만원부터', corp: '250만원부터' };
const DIRECTION_TEXT = {
  story: '공감 이야기로 남기는 구성(의뢰서 느낌: 뭉클하게)',
  hook: '첫 3초 시각 임팩트 중심 구성(의뢰서 느낌: 「와」 하게)',
  fun: '짧은 반전과 유머로 공유를 유도하는 구성(의뢰서 느낌: 웃으며 보내게)',
  ask: '담당자가 업종에 맞춰 연출 방향을 제안',
};
// 사진 구성(정지 사진)이 주 추천일 때 「한눈에 시선 끌게」는 영상 지시(첫 3초) 대신 사진 말로 쓴다
const PHOTO_HOOK_DIRECTION = '첫눈에 시선을 붙잡는 구도와 제품 배치 중심 구성(의뢰서 느낌: 「와」 하게)';
const PHOTO_HOOK_DISPLAY = '첫눈에 시선을 붙잡는 구도와 제품 배치를 또렷하게 보여 주는 구성';
const directionText = (main, feel) => (main === 'photo' && feel === 'hook' ? PHOTO_HOOK_DIRECTION : DIRECTION_TEXT[feel]);
const REASON_TEXT = {
  photo: '상세페이지와 배너에 바로 올릴 제품 사진 5장으로 부담 없이 시작하는 구성이에요.',
  s15: '짧은 세로 영상 한 편으로 SNS 피드에서 제품 핵심 장점을 빠르게 전하는 구성이에요.',
  d30: '제품이 필요한 이유부터 쓰는 장면까지 이야기 흐름을 담아 설득력을 높이는 구성이에요.',
  p60: '브랜드 이야기나 시리즈 3편으로 기억에 오래 남기는 집중 캠페인 구성이에요.',
  corp: '브랜드 신뢰와 핵심 메시지를 본편과 파생 편집본으로 묵직하게 전하는 구성이에요.',
  photoOnly: '제품 광고 사진 5장은 제품 광고 전용이라, 영상으로 가장 가볍게 시작하는 15초 세로 광고를 골랐어요.',
};

// 갈래별 이유 기대값(제품 광고는 REASON_TEXT 그대로). 숏폼이 아닌 곳에서 예산으로 15초가 먼저 나오면 까닭과 대안을 말한다.
const CAT_REASON_TEXT = {
  space: {
    s15: '짧은 세로 영상 한 편으로 SNS 피드에서 매장의 분위기와 방문 이유를 빠르게 전하는 구성이에요.',
    d30: '매장을 찾을 이유부터 공간 안의 경험까지 이야기 흐름을 담아 가 보고 싶게 만드는 구성이에요.',
    p60: '매장 이야기나 시리즈 3편으로 공간의 분위기를 오래 기억하게 하는 집중 캠페인 구성이에요.',
    corp: '매장의 신뢰와 핵심 메시지를 본편과 파생 편집본으로 묵직하게 전하는 구성이에요.',
  },
  app: {
    s15: '짧은 세로 영상 한 편으로 SNS 피드에서 서비스 핵심 기능을 빠르게 전하는 구성이에요.',
    d30: '서비스가 필요한 이유부터 실제로 쓰는 화면까지 이야기 흐름을 담아 설득력을 높이는 구성이에요.',
    p60: '서비스 이야기나 시리즈 3편으로 쓰는 장면을 오래 기억하게 하는 집중 캠페인 구성이에요.',
    corp: '서비스의 신뢰와 핵심 메시지를 본편과 파생 편집본으로 묵직하게 전하는 구성이에요.',
  },
  brand: {
    s15: '짧은 세로 영상 한 편으로 SNS 피드에서 브랜드의 첫인상을 빠르게 전하는 구성이에요.',
    d30: '회사가 풀려는 문제부터 일하는 모습까지 이야기 흐름을 담아 신뢰를 높이는 구성이에요.',
    p60: '브랜드 이야기나 시리즈 3편으로 기억에 오래 남기는 집중 캠페인 구성이에요.',
    corp: '브랜드 신뢰와 핵심 메시지를 본편과 파생 편집본으로 묵직하게 전하는 구성이에요.',
  },
};
const TARGET_TEXT = { product: '제품의 핵심 장점', space: '매장의 핵심 매력', app: '서비스의 핵심 기능', brand: '브랜드의 첫인상' };
// [올릴 곳][대안]: 대안이 고른 형식을 지원할 때만 「대안」으로 가리키고, 아니면 제공 가능한 구성을 말한다(GA1).
const TAIL_TEXT = {
  wide: {
    d30: '가로 16:9 비율이 꼭 필요하면 대안인 30초 광고와 편집본도 함께 봐 주세요.',
    photo: '가로 16:9 영상이 꼭 필요하면 의뢰서에서 30초 광고와 편집본 구성으로 상담해 드려요.',
  },
  photo: {
    photo: '사진이 꼭 필요하면 대안인 제품 광고 사진 5장도 함께 봐 주세요.',
    d30: '사진 구성은 제품 광고 전용이라, 더 긴 영상이 필요하면 대안인 30초 광고와 편집본도 함께 봐 주세요.',
  },
  multi: {
    d30: '여러 비율이 꼭 필요하면 대안인 30초 광고와 편집본으로 넓혀 볼 수 있어요.',
    photo: '여러 비율 영상이 꼭 필요하면 의뢰서에서 30초 광고와 편집본 이상으로 상담해 드려요.',
  },
};
const PHOTO_PRODUCT_ONLY = '사진 구성은 제품 광고 전용';
function expectedReason(cat, place, exp) {
  if (exp.notices.includes('photoOnly')) return REASON_TEXT.photoOnly;
  if (exp.main === 's15' && place !== 'short') {
    return `고른 예산에 맞춰 ${TARGET_TEXT[cat]}을 가장 가볍게 시작하는 15초 세로 광고로 먼저 제안해요. ${TAIL_TEXT[place][exp.alt]}`;
  }
  return cat === 'product' ? REASON_TEXT[exp.main] : CAT_REASON_TEXT[cat][exp.main];
}

const FOOD_LINE = '식품·건강기능식품은 가상 전문가가 보증하거나 추천하는 표현을 쓸 수 없습니다(2026-11-27 시행 식품표시광고법 개정).';

test('고를 거리는 판의 네 갈래 · 네 올릴 곳 · 여섯 예산 · 네 느낌 · 네 업종 그대로다', () => {
  assert.deepEqual(CATEGORIES.map((x) => x.label), ['제품 광고', '매장/공간', '앱/웹 서비스', '회사/브랜드 영상']);
  assert.deepEqual(PLACES.map((x) => x.label), ['숏폼 9:16', '가로 영상 16:9', '상세페이지·배너 사진', '여러 비율 함께']);
  assert.deepEqual(BUDGETS.map((x) => x.label + (x.sub ? `(${x.sub})` : '')),
    ['9.9만원부터(사진)', '29만원부터(15초)', '59만원부터(30초+편집본)', '149만원부터(60초·시리즈)', '250만원부터(기업 캠페인)', '아직 잘 모르겠어요']);
  assert.deepEqual(FEELS.map((x) => x.label), ['이야기로 뭉클하게', '한눈에 시선 끌게', '웃으며 공유하게', '추천받고 싶어요']);
  assert.deepEqual(INDUSTRIES.map((x) => x.label), ['식품/건강기능식품', '화장품/뷰티', '생활/가전', '기타']);
  assert.equal(STORE_KEY, 'synk.studioFit.v1');
  assert.equal(REQUEST_URL, 'https://workspace.synk.im/pulse-app/?start=request');
  assert.equal(PRICE_NOTE, '예상 정가 범위이며 지금은 결제하지 않습니다. 최종 금액과 일정은 의뢰서 확인 뒤 담당자가 안내합니다.');
});

test('정가 「부터」 다섯 가지가 지금 판매가(15초 29만 · 30초 59만 · 60초 149만 · 기업 250만)와 같다', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(PRODUCTS).map(([k, v]) => [k, v.price])), PRICES);
  assert.equal(PRODUCTS.photo.name, '제품 광고 사진 5장');
  assert.equal(PRODUCTS.s15.name, '15초 세로 광고');
  assert.equal(PRODUCTS.d30.name, '30초 광고와 편집본');
  assert.equal(PRODUCTS.p60.name, '브랜드 필름 60초 또는 시리즈 3편');
  assert.equal(PRODUCTS.corp.name, '기업 캠페인 30~60초와 편집본');
  assert.deepEqual(DIRECTIONS, DIRECTION_TEXT);
  assert.deepEqual(REASONS, REASON_TEXT);
});

test('672조합 전부(제품은 업종 넷까지) 주 추천 · 대안 · 정가 · 연출 방향 · 안내가 결정표와 같다', () => {
  let count = 0;
  for (const c of CATEGORIES) for (const p of PLACES) for (const b of BUDGETS) for (const f of FEELS) {
    const inds = c.id === 'product' ? INDUSTRIES.map((i) => i.id) : [undefined];
    const exp = expected(c.id, p.id, b.id);
    for (const ind of inds) {
      const pick = { cat: c.id, place: p.id, budget: b.id, feel: f.id, ind };
      const r = resultOf(pick);
      const tag = JSON.stringify(pick);
      assert.ok(r, tag);
      assert.deepEqual(decide(cleanPick(pick)), exp, tag);
      assert.equal(r.main.code, exp.main, tag);
      assert.equal(r.alt.code, exp.alt, tag);
      assert.notEqual(r.main.code, r.alt.code, tag);
      assert.equal(r.main.price, PRICES[exp.main], tag);
      assert.equal(r.alt.price, PRICES[exp.alt], tag);
      assert.equal(r.direction, directionText(exp.main, f.id), tag);
      assert.deepEqual(r.notices, exp.notices.map((k) => NOTICES[k]), tag);
      assert.equal(r.priceNote, PRICE_NOTE, tag);
      // 이유는 고른 예산 숫자를 되풀이하지 않고 구성이 왜 맞는지 말한다
      assert.equal(r.reason, expectedReason(c.id, p.id, exp), tag);
      assert.ok(!/만원/.test(r.reason), tag);
      assert.equal(r.materials.length, 3, tag);
      // 제품 광고 사진은 제품 광고에만 나온다
      if (c.id !== 'product') assert.ok(![r.main.code, r.alt.code].includes('photo'), tag);
      const food = c.id === 'product' && ind === 'food';
      assert.equal(r.warnings.length, food ? 5 : 4, tag);
      assert.equal(r.warnings.includes(FOOD_LINE), food, tag);
      const memo = memoOf(r);
      assert.ok(memo.includes(`추천 구성: ${r.main.name}`) && memo.includes(r.main.price) && memo.includes(directionText(exp.main, f.id)), tag);
      for (const m of r.materials) assert.ok(memo.includes(m), tag);
      // 메모는 화면의 「의뢰 전에 알아 둘 것」을 되풀이하지 않는다
      for (const w of r.warnings) assert.ok(!memo.includes(w), tag);
      assert.ok(!memo.includes('알아 둘 것'), tag);
      assert.ok(memo.includes(REQUEST_URL), tag);
      if (c.id === 'product') assert.ok(memo.includes(`(${INDUSTRIES.find((i) => i.id === (ind || 'etc')).label})`), tag);
      count += 1;
    }
  }
  assert.equal(count, 3 * 4 * 6 * 4 + 4 * 4 * 6 * 4);
});

test('384조합 전수(갈래 × 올릴 곳 × 예산 × 느낌, 업종 넷까지): 제품 광고가 아니면 화면 연출 방향과 이유에 「제품」이 없다', () => {
  let count = 0; let checked = 0;
  for (const c of CATEGORIES) for (const p of PLACES) for (const b of BUDGETS) for (const f of FEELS) {
    count += 1;
    if (c.id === 'product') continue;
    for (const ind of INDUSTRIES) {
      const pick = { cat: c.id, place: p.id, budget: b.id, feel: f.id, ind: ind.id };
      const r = resultOf(pick);
      const tag = JSON.stringify(pick);
      assert.equal(r.displayDirection, displayDirectionOf(cleanPick(pick)), tag);
      assert.ok(r.displayDirection && !r.displayDirection.includes('제품'), tag);
      // 사진은 제품 광고 전용이라는 안내(GA1)만 「제품」을 쓸 수 있다
      if (!r.notices.includes(NOTICES.photoOnly)) assert.ok(!r.reason.replace(PHOTO_PRODUCT_ONLY, '').includes('제품'), tag);
      // 메모의 연출 방향은 장의 원문 그대로다
      assert.equal(r.direction, DIRECTION_TEXT[f.id], tag);
      checked += 1;
    }
  }
  assert.equal(count, 384);
  assert.equal(checked, 3 * 4 * 6 * 4 * 4);
  // 제품 광고의 화면 연출 방향은 예전 문장 그대로다
  assert.equal(resultOf({ cat: 'product', place: 'short', budget: 'b29', feel: 'hook' }).displayDirection,
    '첫 컷에 제품이 쓰이는 장면을 크게 보여 주고 마지막에 제품 이름을 또렷하게 남기는 구성');
});

test('GA1(화면 검수): 사진 구성이 주 추천이면 연출 방향 · 화면 문장 · 메모 어디에도 영상 지시 「3초」가 없다', () => {
  let photoMain = 0;
  for (const p of PLACES) for (const b of BUDGETS) for (const f of FEELS) for (const ind of INDUSTRIES) {
    const pick = { cat: 'product', ind: ind.id, place: p.id, budget: b.id, feel: f.id };
    const r = resultOf(pick);
    const tag = JSON.stringify(pick);
    if (r.main.code !== 'photo') {
      // 영상 구성은 장의 원문 그대로다
      assert.equal(r.direction, DIRECTION_TEXT[f.id], tag);
      continue;
    }
    photoMain += 1;
    for (const text of [r.direction, r.displayDirection, memoOf(r)]) assert.ok(!text.includes('3초'), `${tag} ${text}`);
    if (f.id === 'hook') {
      assert.equal(r.direction, PHOTO_HOOK_DIRECTION, tag);
      assert.equal(r.displayDirection, PHOTO_HOOK_DISPLAY, tag);
      assert.ok(memoOf(r).includes(`추천 연출 방향: ${PHOTO_HOOK_DIRECTION}`), tag);
    } else {
      assert.equal(r.direction, DIRECTION_TEXT[f.id], tag);
    }
  }
  assert.ok(photoMain > 0);
  // 사진이 대안일 뿐인 영상 추천은 「첫 3초」 원문을 그대로 쓴다
  const v = resultOf({ cat: 'product', place: 'short', budget: 'b29', feel: 'hook' });
  assert.equal(v.alt.code, 'photo');
  assert.equal(v.direction, DIRECTION_TEXT.hook);
  const ph = resultOf({ cat: 'product', place: 'photo', budget: 'b99', feel: 'hook' });
  assert.equal(ph.main.code, 'photo');
  assert.equal(ph.direction, PHOTO_HOOK_DIRECTION);
  assert.equal(ph.displayDirection, PHOTO_HOOK_DISPLAY);
});

test('GA6(화면 검수): 앱/웹 서비스 준비물은 지금 서비스 화면과 접속 주소까지 또렷하게 말한다', () => {
  assert.deepEqual(resultOf({ cat: 'app', place: 'short', budget: 'b29', feel: 'fun' }).materials,
    ['현재 서비스 실제 화면 캡처', '로고와 앱 아이콘 원본 파일', '핵심 기능 한 줄과 접속·내려받기 주소']);
});

test('매장/공간 · 가로 16:9 · 29만원부터 · 한눈에 시선 끌게는 예산 기준 세로 추천과 대안을 매장 말로 설명한다', () => {
  const r = resultOf({ cat: 'space', place: 'wide', budget: 'b29', feel: 'hook' });
  assert.equal(r.main.code, 's15');
  assert.equal(r.alt.code, 'd30');
  assert.equal(r.reason, '고른 예산에 맞춰 매장의 핵심 매력을 가장 가볍게 시작하는 15초 세로 광고로 먼저 제안해요. 가로 16:9 비율이 꼭 필요하면 대안인 30초 광고와 편집본도 함께 봐 주세요.');
  assert.match(r.reason, /예산/);
  assert.match(r.reason, /대안인 30초 광고와 편집본/);
  assert.ok(!r.reason.includes('제품') && !r.reason.includes('SNS 피드'));
  assert.equal(r.displayDirection, '첫 컷에 공간의 분위기와 대표 장면을 크게 보여 주고 마지막에 매장 이름을 또렷하게 남기는 구성');
  assert.ok(!r.displayDirection.includes('제품'));
  assert.equal(r.direction, DIRECTION_TEXT.hook);
});

test('GA1: 제품 광고 · 가로 16:9 · 29만원부터는 가로 영상이 없는 사진 대안을 가로 대안으로 가리키지 않는다', () => {
  const r = resultOf({ cat: 'product', place: 'wide', budget: 'b29', feel: 'hook' });
  assert.equal(r.main.code, 's15');
  assert.equal(r.alt.code, 'photo');
  assert.ok(!r.reason.includes('대안'), r.reason);
  assert.ok(r.reason.includes('30초 광고와 편집본'), r.reason);
  assert.equal(r.reason, '고른 예산에 맞춰 제품의 핵심 장점을 가장 가볍게 시작하는 15초 세로 광고로 먼저 제안해요. 가로 16:9 영상이 꼭 필요하면 의뢰서에서 30초 광고와 편집본 구성으로 상담해 드려요.');
  // 여러 비율도 같은 규칙
  const m = resultOf({ cat: 'product', place: 'multi', budget: 'b29', feel: 'hook' });
  assert.equal(m.alt.code, 'photo');
  assert.ok(!m.reason.includes('대안') && m.reason.includes('30초 광고와 편집본'), m.reason);
  // 사진 용도는 사진 대안을 가리킨다
  const ph = resultOf({ cat: 'product', place: 'photo', budget: 'b29', feel: 'hook' });
  assert.equal(ph.alt.code, 'photo');
  assert.ok(ph.reason.endsWith('사진이 꼭 필요하면 대안인 제품 광고 사진 5장도 함께 봐 주세요.'), ph.reason);
});

test('GA1: 매장/공간 · 사진 · 29만원부터는 30초 영상을 사진 대안으로 안내하지 않고 사진이 제품 전용임을 밝힌다', () => {
  const r = resultOf({ cat: 'space', place: 'photo', budget: 'b29', feel: 'hook' });
  assert.equal(r.main.code, 's15');
  assert.equal(r.alt.code, 'd30');
  assert.ok(r.reason.includes(PHOTO_PRODUCT_ONLY), r.reason);
  assert.ok(!r.reason.includes('사진이 꼭 필요하면'), r.reason);
  assert.equal(r.reason, '고른 예산에 맞춰 매장의 핵심 매력을 가장 가볍게 시작하는 15초 세로 광고로 먼저 제안해요. 사진 구성은 제품 광고 전용이라, 더 긴 영상이 필요하면 대안인 30초 광고와 편집본도 함께 봐 주세요.');
});

test('GA1: 384조합 전수(업종 넷까지) 이유가 가리키는 대안이 고른 형식을 지원한다', () => {
  let count = 0;
  for (const c of CATEGORIES) for (const p of PLACES) for (const b of BUDGETS) for (const f of FEELS) {
    count += 1;
    const inds = c.id === 'product' ? INDUSTRIES.map((i) => i.id) : [undefined];
    for (const ind of inds) {
      const pick = { cat: c.id, place: p.id, budget: b.id, feel: f.id, ind };
      const r = resultOf(pick);
      const tag = `${JSON.stringify(pick)} → ${r.reason}`;
      assert.ok(!/만원/.test(r.reason), tag);
      if (r.reason.includes('대안')) {
        // 「대안인 ○○」은 실제 대안 이름과 같아야 한다
        const named = r.reason.match(/대안인 (.+?)(도|으로)/)?.[1];
        assert.equal(named, r.alt.name, tag);
      }
      if (r.alt.code === 'photo') {
        // 사진 대안에는 가로 영상도 여러 비율도 없다
        assert.ok(!(r.reason.includes('대안') && (r.reason.includes('가로') || r.reason.includes('여러 비율'))), tag);
      } else if (p.id === 'photo') {
        // 사진이 필요한 손님에게 영상 대안을 사진 용도로 안내하지 않는다
        assert.ok(!r.reason.includes('사진이 꼭 필요하면'), tag);
        assert.ok(!/(상세페이지|배너|사진)[^.]*대안/.test(r.reason.replace(PHOTO_PRODUCT_ONLY, '')), tag);
        if (r.reason.includes('대안')) assert.ok(r.reason.includes(PHOTO_PRODUCT_ONLY), tag);
      }
    }
  }
  assert.equal(count, 384);
});

test('준비 메모는 일곱 칸과 의뢰서 주소만 담는다', () => {
  const r = resultOf({ cat: 'product', ind: 'food', place: 'short', budget: 'b29', feel: 'hook' });
  assert.equal(memoOf(r), [
    '광고 준비 메모',
    '알릴 것: 제품 광고(식품/건강기능식품)',
    '올릴 곳: 숏폼 9:16',
    '예산 감각: 29만원부터',
    '추천 구성: 15초 세로 광고',
    '예상 정가: 29만원부터 (대안: 제품 광고 사진 5장, 9.9만원부터)',
    '추천 연출 방향: 첫 3초 시각 임팩트 중심 구성(의뢰서 느낌: 「와」 하게)',
    '챙길 준비물:',
    '1. 제품 실물 사진(앞·옆·뒤, 밝은 곳에서)',
    '2. 로고 원본 파일(배경 없는 큰 이미지)',
    '3. 꼭 넣을 제품 설명 한 줄과 판매 주소',
    `의뢰서: ${REQUEST_URL}`,
  ].join('\n'));
  assert.equal(NOTICES.photoOnly, '제품 광고 사진 5장은 제품 광고 전용이라, 영상으로 가장 가볍게 시작하는 구성으로 안내해요.');
});

test('식품/건강기능식품 주의 문구는 제품 광고에서만 붙고, 기본 안내에 제작 오류 수정과 답변 시간이 있다', () => {
  assert.deepEqual(WARNINGS.base, [
    '실제 제품 모양·로고·화면 글자는 원본 사진과 로고 파일 합성이 필요합니다.',
    '나올 모델은 의뢰 접수 뒤 저희가 제품에 맞춰 정해 제안합니다.',
    '제품 형태나 로고, 글자 왜곡 같은 제작상 오류는 수정 횟수에서 빼지 않고 끝까지 바로잡아 드립니다.',
    '진행 단계는 작업방에서 24시간 확인하실 수 있고, 담당자 직접 답변은 평일 오전 10시부터 저녁 7시 사이 두 시간 안에 드립니다.',
  ]);
  assert.equal(WARNINGS.food, FOOD_LINE);
  assert.equal(warningsOf({ cat: 'product', ind: 'food' }).at(-1), FOOD_LINE);
  assert.equal(warningsOf({ cat: 'space', ind: 'food' }).length, 4);
  assert.equal(warningsOf(cleanPick({ cat: 'product' })).length, 4);
});

test('고른 값 정리: 모르는 값은 버리고, 업종 기본값은 기타, 넷을 다 골라야 결과가 나온다', () => {
  assert.deepEqual(cleanPick(null), { cat: null, ind: 'etc', place: null, budget: null, feel: null });
  assert.deepEqual(cleanPick({ cat: 'music', ind: 'x', place: 'short', budget: 'b1', feel: 'fun' }),
    { cat: null, ind: 'etc', place: 'short', budget: null, feel: 'fun' });
  assert.equal(isComplete(cleanPick({ cat: 'product', place: 'short', budget: 'b29' })), false);
  assert.equal(resultOf({ cat: 'product', place: 'short', budget: 'b29' }), null);
  assert.equal(isDimBudget('space', 'b99'), true);
  assert.equal(isDimBudget('product', 'b99'), false);
  assert.equal(isDimBudget(null, 'b99'), false);
  assert.equal(isDimBudget('app', 'b29'), false);
});

test('저장: 막히거나 깨진 저장소에서도 메모리로 이어 가고 오류를 내지 않는다', () => {
  const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
  const okStorage = mem();
  const s = makeStore(() => okStorage);
  assert.equal(s.ok, true);
  const pick = cleanPick({ cat: 'product', ind: 'food', place: 'photo', budget: 'b59', feel: 'story' });
  assert.equal(s.save({ pick, screen: 'result' }), true);
  assert.deepEqual(JSON.parse(okStorage.m.get(STORE_KEY)), { pick, screen: 'result' });
  assert.deepEqual(makeStore(() => okStorage).load(), { pick, screen: 'result' });

  for (const blocked of [
    () => { throw new DOMException('denied', 'SecurityError'); },
    () => null,
    () => ({ getItem() { throw Error('x'); }, setItem() { throw Error('quota'); }, removeItem() {} }),
  ]) {
    const b = makeStore(blocked);
    assert.equal(b.ok, false);
    assert.deepEqual(b.load(), { pick: cleanPick(null), screen: 'pick' });
    assert.equal(b.save({ pick, screen: 'result' }), false);
    assert.deepEqual(b.load(), { pick, screen: 'result' });
  }
  const broken = mem();
  broken.setItem(STORE_KEY, '{깨짐');
  assert.deepEqual(makeStore(() => broken).load(), { pick: cleanPick(null), screen: 'pick' });
  // 저장 중에 막혀도 메모리 값은 남는다
  const late = mem();
  const ls = makeStore(() => late);
  late.setItem = () => { throw Error('quota'); };
  assert.equal(ls.save({ pick, screen: 'pick' }), false);
  assert.equal(ls.ok, false);
  assert.deepEqual(ls.load(), { pick, screen: 'pick' });
});

test('저장: 결과 화면으로 저장됐어도 고른 값이 모자라면 고르기 화면으로 복원한다', () => {
  const m = new Map();
  const storage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  storage.setItem(STORE_KEY, JSON.stringify({ pick: { cat: 'product', ind: 'food', place: 'short', budget: 'b29' }, screen: 'result' }));
  const loaded = makeStore(() => storage).load();
  assert.equal(loaded.screen, 'pick');
  assert.deepEqual(loaded.pick, { cat: 'product', ind: 'food', place: 'short', budget: 'b29', feel: null });
  // 모르는 값이 섞여 정리 뒤 모자라도 마찬가지다
  storage.setItem(STORE_KEY, JSON.stringify({ pick: { cat: 'product', place: 'short', budget: 'b29', feel: 'loud' }, screen: 'result' }));
  assert.equal(makeStore(() => storage).load().screen, 'pick');
});

test('공개 화면 소스에 런칭가 · 월 묶음 · 확정 약속 · 제작 도구 이름 · 금지 표현 · 로컬 경로가 없다', () => {
  const files = ['index.html', 'app.js', 'core.mjs', 'data.mjs', 'audit.mjs', 'style.css'];
  const banned = [
    /4\.9만/, /39만/, /89만/, /199만/, /89만\s*\/\s*월/, /월\s*89만/, /\/\s*월/, /월 묶음/, /크몽/, /런칭/,
    /납기/, /\d+\s*일\s*(안에|이내|만에)/, /수정\s*\d+\s*회/, /무제한 수정/, /확정 견적/, /보장/,
    /chat\s*gpt/i, /openai/i, /claude/i, /gemini/i, /\bflow\b/i, /seedream/i, /\bveo\b/i, /runway/i, /midjourney/i,
    /sora/i, /kling/i, /suno/i, /elevenlabs/i, /higgsfield/i, /nano\s*banana/i, /firefly/i, /dall-?e/i, /stable diffusion/i,
    /챗GPT/, /챗지피티/, /클로드/, /제미나이/, /제미니/, /미드저니/, /런웨이/, /시드림/, /소라/, /클링/, /플로우/,
    /AI\s*생성/i, /AI로\s*만든/i, /AI가\s*만든/i, /인공지능/,
    /synk-vendor/i, /Documents[\\/]/i, /[A-Z]:[\\/]/, /visit-count\.js/, /localStorage/,
    /\[STEP/i, /입구/, /SVG/i, /PNG/i, /text-decoration:\s*underline/, /<u>/, /<mark/,
  ];
  for (const f of files) {
    let text = fs.readFileSync(path.join(HERE, f), 'utf8');
    // 진단서 규칙 표는 손님 글에서 「보장」 같은 표현을 찾아 알려 주는 쪽이라 그 낱말을 담는다. 그 밖의 금지 표현은 똑같이 막는다
    if (f === 'audit.mjs') text = text.replace(/보장/g, '');
    for (const re of banned) assert.ok(!re.test(text), `${f}: ${re}`);
  }
  // 정가 숫자는 지금 판매가 다섯 가지 밖의 「만원」을 쓰지 않는다
  for (const f of ['app.js', 'core.mjs', 'data.mjs', 'audit.mjs', 'index.html']) {
    const text = fs.readFileSync(path.join(HERE, f), 'utf8');
    for (const m of text.matchAll(/([\d.]+)\s*만\s*원?/g)) assert.ok(['9.9', '29', '59', '149', '250'].includes(m[1]), `${f}: ${m[0]}`);
    // 이전 가격에 줄을 긋거나 「→」로 할인처럼 보이는 표기를 쓰지 않는다(거래 이력이 없는 정가 비교 금지)
    assert.ok(!/만원[^\n]{0,6}(→|->)[^\n]{0,6}만원/.test(text) && !/<(s|del|strike)>/.test(text) && !/line-through/.test(text), `${f}: 할인 비교 표기`);
  }
});

test('준비 메모 복사는 doCopy 안의 한 성공 분기와 sessionStorage 저장 계약을 지킨다', () => {
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  assert.equal(app.match(/const ok = await copyText\(memoText\);/g)?.length, 1);
  assert.match(app, /async function doCopy\(\) \{[\s\S]*const ok = await copyText\(memoText\);\s*if \(ok\) \{[\s\S]*\} else \{[\s\S]*selectNode\(memo\)/);
  assert.match(app, /async function copyText\(text\) \{[\s\S]*try \{[\s\S]*document\.execCommand\('copy'\);[\s\S]*\} finally \{\s*ta\.remove\(\);\s*\}/);
  assert.match(app, /makeStore\(\(\) => window\.sessionStorage, STORE_KEY\)/);
  // 서버로 보내는 곳은 진단서 신청 한 곳뿐이다(고른 값 저장이나 방문 기록을 보내지 않는다)
  assert.equal(app.match(/fetch\(/g)?.length, 1);
  assert.match(app, /await fetch\(AUDIT_URL, \{/);
  assert.ok(!/XMLHttpRequest|sendBeacon/.test(app));
  assert.match(app, /target: '_blank', rel: 'noopener'/);
});

test('예전 판의 예산 칸(39 · 89 · 199)은 같은 자리의 지금 칸으로 옮겨 이어 보인다', () => {
  assert.equal(migrateBudget('b39'), 'b29');
  assert.equal(migrateBudget('b89'), 'b59');
  assert.equal(migrateBudget('b199'), 'b149');
  assert.equal(migrateBudget('b250'), 'b250');
  assert.equal(migrateBudget('constructor'), 'constructor');
  assert.equal(cleanPick({ budget: 'constructor' }).budget, null);
  assert.equal(cleanPick({ budget: 'toString' }).budget, null);
  const m = new Map();
  const storage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  for (const [old, now, main] of [['b39', 'b29', 's15'], ['b89', 'b59', 'd30'], ['b199', 'b149', 'p60']]) {
    storage.setItem(STORE_KEY, JSON.stringify({ pick: { cat: 'product', ind: 'food', place: 'short', budget: old, feel: 'hook' }, screen: 'result' }));
    const loaded = makeStore(() => storage).load();
    assert.equal(loaded.screen, 'result', old);
    assert.equal(loaded.pick.budget, now, old);
    assert.equal(resultOf(loaded.pick).main.code, main, old);
    assert.equal(resultOf(loaded.pick).main.price, PRICES[main], old);
  }
});

test('진단서: 서버 주소 · 8초 · 면책 고지 · 서버가 받는 일곱 칸', () => {
  assert.equal(AUDIT_URL, 'https://workspace.synk.im/pulse/api/free-audit');
  assert.equal(AUDIT_TIMEOUT_MS, 8000);
  assert.equal(AUDIT_DISCLAIMER, '이 진단서는 광고 기획을 돕기 위한 사전 참고용이며 법률 자문이 아닙니다.');
  assert.deepEqual(AUDIT_FIELDS, ['productName', 'industry', 'pageUrl', 'productText', 'email', 'marketingConsent', 'website']);
});

test('진단서 칸 검사: 이름 필수, 주소나 설명 하나, 메일은 체크했을 때만', () => {
  assert.deepEqual(checkAuditForm({}), { ok: false, field: 'productName', message: '제품이나 매장 이름을 적어 주세요.' });
  assert.equal(checkAuditForm({ productName: '쿠키' }).field, 'productText');
  assert.equal(checkAuditForm({ productName: '쿠키', pageUrl: 'javascript:alert(1)' }).field, 'pageUrl');
  assert.equal(checkAuditForm({ productName: '쿠키', pageUrl: 'https://a:b@shop.example/x' }).field, 'pageUrl');
  assert.equal(checkAuditForm({ productName: '쿠키', productText: '맛있어요', marketingConsent: true, email: 'nope' }).field, 'email');
  assert.equal(checkAuditForm({ productName: '쿠키', productText: '맛있어요', email: 'a@b.co' }).field, 'consent');
  const ok = checkAuditForm({ productName: '  쿠키  ', pageUrl: 'smartstore.naver.com/x/products/1', productText: '  한 줄\n두 줄 ', email: ' a@b.co ', marketingConsent: true });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.form, { productName: '쿠키', productText: '한 줄\n두 줄', pageUrl: 'https://smartstore.naver.com/x/products/1', email: 'a@b.co', marketingConsent: true, website: '' });
  assert.equal(cleanPageUrl(''), '');
  assert.equal(cleanPageUrl('localhost'), null);
  assert.equal(cleanPageUrl('ftp://shop.example/x'), null);
});

test('진단서 몸통: 서버가 받는 일곱 칸만 싣고, 체크하지 않으면 이메일을 싣지 않는다', () => {
  const form = checkAuditForm({ productName: '수분 크림', productText: '촉촉해요' }).form;
  const body = auditRequestBody(form, { cat: 'product', ind: 'beauty' });
  assert.deepEqual(Object.keys(body).sort(), [...AUDIT_FIELDS].sort());
  assert.equal(body.industry, 'beauty');
  assert.equal(body.email, '');
  assert.equal(body.marketingConsent, false);
  assert.equal(auditIndustryOf({ cat: 'product', ind: 'food' }, '건강기능식품 홍삼'), 'health');
  assert.equal(auditIndustryOf({ cat: 'product', ind: 'food' }, '쿠키'), 'food');
  assert.equal(auditIndustryOf({ cat: 'space' }), 'place');
  assert.equal(auditIndustryOf({ cat: 'app' }), 'app');
  assert.equal(auditIndustryOf({ cat: 'product', ind: 'etc' }), 'brand');
  assert.equal(auditIndustryOf({}), 'brand');
});

test('이 화면의 진단서: 매력 셋 · 업종별 주의 표현 · 첫 3초 셋 · 면책 고지, 같은 입력이면 같은 결과', () => {
  const input = { productName: '우리밀 쿠키', industry: 'food', productText: '국산 통밀로 매일 굽습니다. 한 봉지 120g이라 가볍게 먹기 좋아요. 다이어트에 최고! 100% 수제' };
  const a = buildLocalAudit(input);
  assert.deepEqual(buildLocalAudit(input), a);
  assert.equal(a.source, 'local');
  assert.equal(a.strengths.length, 3);
  assert.equal(a.hooks.length, 3);
  assert.deepEqual(a.hooks.map((h) => h.type), HOOK_TYPES);
  assert.deepEqual(a.risks.map((r) => r.word), ['다이어트 효과', '최고 · 1위', '100% · 완벽']);
  // 주의 표현이 든 문장은 매력으로 고르지 않는다
  for (const s of a.strengths) assert.ok(!/다이어트|최고|100%/.test(s), s);
  assert.ok(a.strengths.includes('한 봉지 120g이라 가볍게 먹기 좋아요.'));
  assert.ok(a.hooks[0].line.includes('우리밀 쿠키를 꺼내요'));
  assert.ok(a.hooks[2].line.includes('우리밀 쿠키로 답해요'));
  assert.equal(a.disclaimer, AUDIT_DISCLAIMER);
  // 화장품 · 건강기능식품 · 앱은 그 업종의 표현을 잡는다
  assert.ok(buildLocalAudit({ productName: '세럼', industry: 'beauty', productText: '피부 재생과 여드름 치료에 좋아요' }).risks.some((r) => r.word === '재생 · 세포'));
  assert.ok(buildLocalAudit({ productName: '홍삼', industry: 'health', productText: '약사가 추천하는 면역 제품' }).risks.some((r) => r.word === '전문가 추천'));
  assert.ok(buildLocalAudit({ productName: '가계부', industry: 'app', productText: '평생 무료로 쓰는 가계부 앱' }).risks.some((r) => r.word === '무료 조건'));
  // 설명이 없고 주소만 있으면 기본 매력과 함께 읽지 못한 까닭과 할 일을 알리고, 점검하지 않은 표현을 「없었어요」라고 하지 않는다
  const urlOnly = buildLocalAudit({ productName: '쿠키', industry: 'food', pageUrl: 'https://smartstore.naver.com/x' });
  assert.equal(urlOnly.fetchNote, AUDIT_UNREAD_NOTE);
  assert.equal(AUDIT_UNREAD_NOTE, '판매 페이지를 자동으로 읽지 못해 표현 점검을 마치지 못했어요. 제품 설명 3~5줄을 아래 칸에 붙여 넣어 다시 확인해 주세요.');
  assert.equal(urlOnly.unchecked, true);
  assert.equal(urlOnly.strengths.length, 3);
  assert.equal(urlOnly.risks.length, 0);
  assert.ok(!/없었어요/.test(urlOnly.summary), urlOnly.summary);
  const urlText = auditText(urlOnly);
  assert.ok(urlText.includes(`- ${AUDIT_UNCHECKED_LINE}`));
  assert.ok(!urlText.includes('없었어요'));
  // 기본 문장은 자막 인용으로 쓰지 않는다
  assert.ok(!urlOnly.hooks[1].line.includes('「'), urlOnly.hooks[1].line);
  assert.ok(a.hooks[1].line.includes('「한 봉지 120g이라 가볍게 먹기 좋아요」'), a.hooks[1].line);
  // 이름이 없어도 「이 제품」으로 말이 된다
  assert.ok(buildLocalAudit({ productText: '가볍고 튼튼해요' }).hooks[0].line.includes('이 제품을'));
  assert.equal(josa('사과', ['을', '를']), '를');
  assert.equal(josa('빵', ['으로', '로']), '으로');
});

test('CA6/GA8: 「으로/로」는 ㄹ 받침 · 1 · 7 · 8 · l 뒤에서 「로」', () => {
  for (const w of ['올리브 오일', '쌀', '물', '서울', '1', '7', '8', 'Gel', 'MODEL']) assert.equal(josa(w, ['으로', '로']), '로', w);
  for (const w of ['빵', '책', '3', '6', 'Cream', '밤']) assert.equal(josa(w, ['으로', '로']), '으로', w);
  for (const w of ['사과', '차', '2', '9']) assert.equal(josa(w, ['으로', '로']), '로', w);
  // 을/를은 ㄹ 받침도 받침이다
  assert.equal(josa('올리브 오일', ['을', '를']), '을');
  const a = buildLocalAudit({ productName: '올리브 오일', industry: 'food', productText: '첫물로 짠 진한 향이에요' });
  assert.ok(a.hooks[2].line.includes('올리브 오일로 답해요'), a.hooks[2].line);
});

test('CA1/CA2: 문장 나누기는 뒤돌아보기 정규식 없이, 줄마다 나눠 「제품 특징 3~5줄」을 매력으로 고른다', () => {
  const src = fs.readFileSync(path.join(HERE, 'audit.mjs'), 'utf8');
  assert.ok(!/\(\?<[=!]/.test(src), '뒤돌아보기 정규식 (?<= / (?<! 가 없다');
  const lines = '국산 통밀 100g 한 봉지\n버터 대신 올리브유로 굽는 쿠키\n아침마다 새로 굽는 수제 간식\n설탕을 줄인 담백한 맛';
  const a = buildLocalAudit({ productName: '쿠키', industry: 'food', productText: lines });
  assert.ok(a.strengths.includes('국산 통밀 100g 한 봉지'), a.strengths.join(' / '));
  assert.ok(a.strengths.every((s) => !s.includes('\n') && s.length <= 90), a.strengths.join(' / '));
  // 마침표 · 「요」 · 「다」 뒤에서도 나눈다
  const b = buildLocalAudit({ productName: '크림', industry: 'beauty', productText: '촉촉하게 오래가요 하루 종일 산뜻한 마무리입니다 50ml 대용량.' });
  assert.ok(b.strengths.includes('촉촉하게 오래가요'), b.strengths.join(' / '));
});

test('GA3: 건강기능식품이 아니라고 밝힌 식품은 식품 그대로, 「기타」 제품이 옷이면 패션', () => {
  const food = { cat: 'product', ind: 'food' };
  const deny = '본 제품은 건강기능식품이 아닙니다. 혈당을 낮추는 곡물차예요.';
  assert.equal(auditIndustryOf(food, deny), 'food');
  for (const t of ['건기식이 아니에요', '건강기능식품 아님', '건기식 아님 · 일반 식품', '건강기능식품은 아닌 간식']) assert.equal(auditIndustryOf(food, t), 'food', t);
  assert.equal(auditIndustryOf(food, '건강기능식품 인정 홍삼'), 'health');
  assert.equal(auditIndustryOf(food, '건강기능식품이 아닙니다. 다만 같은 회사의 건강기능식품 홍삼도 있어요'), 'health');
  const body = auditRequestBody(checkAuditForm({ productName: '곡물차', productText: deny }).form, food);
  assert.equal(body.industry, 'food');
  assert.ok(buildLocalAudit({ productName: '곡물차', industry: body.industry, productText: deny }).risks.some((r) => r.word === '건강 기능 표현'));
  const etc = { cat: 'product', ind: 'etc' };
  for (const t of ['린넨 원피스', '겨울 코트', '와이드 바지', '오버핏 티셔츠', '가죽 신발', '캔버스 가방', '체형 보정 레깅스', '여성 패션 의류']) assert.equal(auditIndustryOf(etc, t), 'fashion', t);
  assert.equal(auditIndustryOf(etc, '원목 도마'), 'brand');
  const fashion = buildLocalAudit({ productName: '보정 원피스', industry: auditIndustryOf(etc, '보정 원피스\n체형 보정 효과로 날씬해 보여요'), productText: '체형 보정 효과로 날씬해 보여요' });
  assert.equal(fashion.industry, 'fashion');
  assert.ok(fashion.risks.some((r) => r.word === '체형 효과'));
});

test('CA5: 브랜드 첫 3초 문장이 어색하지 않다', () => {
  const a = buildLocalAudit({ productName: '우리 브랜드', industry: 'brand', productText: '삼십 년 동안 같은 방식으로 만들어요' });
  const lines = a.hooks.map((h) => h.line).join('\n');
  assert.ok(!/마지막 한 컷|거기다고|첫 화면 가득/.test(lines), lines);
  assert.ok(lines.includes('브랜드가 지켜 온 기준이 한눈에 드러나는 첫 장면을'));
  assert.ok(lines.includes('「다 거기서 거기라고 생각했다면, 3초만요.」'));
});

test('GA2 · GA4 · CA4: 처음부터는 진단서 칸을 모두 비우고, 갈래 · 업종이 바뀌면 받은 진단서를 지우고, 못 보낸 메일은 알린다', () => {
  const fresh = freshAuditState();
  assert.deepEqual(fresh, { draft: { productName: '', pageUrl: '', productText: '', email: '', marketingConsent: false, website: '' }, result: null, busy: false, error: null });
  assert.notEqual(freshAuditState().draft, fresh.draft, '매번 새 칸');
  const filled = { draft: { ...fresh.draft, productName: '쿠키', email: 'a@b.co', marketingConsent: true }, result: { source: 'local' }, busy: true, error: { field: 'email', message: 'x' } };
  const same = auditAfterPick(filled, { cat: 'product', ind: 'food', place: 'short' }, { cat: 'product', ind: 'food', place: 'wide' });
  assert.equal(same.reset, false);
  assert.equal(same.audit, filled);
  for (const next of [{ cat: 'product', ind: 'beauty' }, { cat: 'space', ind: 'food' }]) {
    const changed = auditAfterPick(filled, { cat: 'product', ind: 'food' }, next);
    assert.equal(changed.reset, true);
    assert.equal(changed.audit.result, null);
    assert.equal(changed.audit.error, null);
    assert.equal(changed.audit.busy, false);
    assert.equal(changed.audit.draft, filled.draft, '적던 칸은 그대로');
  }
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  assert.match(app, /function restart\(\) \{[\s\S]*auditState = freshAuditState\(\);[\s\S]*\n\}/);
  assert.match(app, /function choose\(key, id\) \{[\s\S]*auditAfterPick\(auditState, before, state\.pick\)/);
  // 메일을 신청했는데 서버가 막혔거나 보내지 못했으면 알린다. 신청하지 않았으면 알리지 않는다
  const form = checkAuditForm({ productName: '쿠키', productText: '바삭해요', email: 'a@b.co', marketingConsent: true }).form;
  assert.equal(settleAudit(null, form, { cat: 'product', ind: 'food' }).mailFailed, true);
  assert.equal(settleAudit(null, form, { cat: 'product', ind: 'food' }).source, 'local');
  const server = normalizeServerAudit({ ok: true, audit: { industry: 'food', strengths: ['a'], hooks: ['b'] } });
  assert.equal(settleAudit(server, form).mailFailed, true);
  assert.equal(settleAudit({ ...server, mailed: true }, form).mailFailed, undefined);
  assert.equal(settleAudit(null, { ...form, email: '', marketingConsent: false }).mailFailed, undefined);
  assert.equal(AUDIT_MAIL_FAILED, '메일은 보내지 못했어요. 아래 복사하기로 진단서를 보관해 주세요.');
  assert.match(app, /a\.mailFailed \? h\('p'/);
});

test('CA7 · CA8 · CA10 · CA11 · CA12 · GA9 · CA14: 보내는 중 초점 · 둘 중 하나 필수 · 안내 문구 · 글자 대비 · 링크 · 복사 막힘 · 캐시 버전', () => {
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(HERE, 'style.css'), 'utf8');
  const core = fs.readFileSync(path.join(HERE, 'core.mjs'), 'utf8');
  assert.ok(!/disabled: auditState\.busy/.test(app));
  assert.match(app, /'aria-disabled': auditState\.busy \? 'true' : null/);
  assert.match(app, /id: 'audit-status', role: 'status', 'aria-live': 'polite'/);
  assert.match(app, /if \(auditState\.busy\) return;/);
  assert.equal(app.match(/둘 중 하나 필수/g)?.length, 1);
  assert.equal(app.match(/need: 'one'/g)?.length, 2);
  assert.ok(app.includes('고르신 내용은 이 창에만 남아요. 진단서를 신청하실 때는 고른 업종과 적어 주신 내용(동의 시 이메일 포함)만 보내요.'));
  const ph = /\.audit-field input::placeholder, \.audit-field textarea::placeholder \{ color: rgba\(11, 27, 48, \.(\d+)\)/.exec(css);
  assert.ok(ph && Number(`0.${ph[1]}`) >= 0.66, '흐린 안내 글 대비 4.5:1 이상');
  assert.match(css, /\.audit-privacy a \{[^}]*text-decoration: none;[^}]*\}/);
  assert.ok(!/\.audit-privacy a \{[^}]*border-bottom/.test(css));
  assert.match(css, /\.primary\[aria-disabled="true"\]/);
  assert.match(app, /raw\.textContent = text; raw\.hidden = false; selectNode\(raw\);/);
  for (const [f, text] of [['app.js', app], ['core.mjs', core]]) {
    for (const m of text.matchAll(/from '(\.\/[^']+)'/g)) assert.match(m[1], /\?v=3$/, `${f}: ${m[1]}`);
  }
  for (const word of ['조심할 표현', '강점 ']) assert.ok(!app.includes(word) && !buildLocalAudit({ productName: 'a', productText: '바삭해요 최고' }).summary.includes(word), word);
});

test('서버 답 다듬기: 갖춘 답만 쓰고, 면책 고지는 이 화면 문장, 비거나 깨지면 null', () => {
  const server = {
    ok: true, mailed: true,
    audit: {
      productName: '쿠키', industry: 'food', summary: '요약', disclaimer: '다른 문장', fetchNote: AUDIT_FETCH_NOTE,
      strengths: ['하나', '둘', '셋', '넷'], risks: [{ word: '최고 · 1위', found: '최고', why: '까닭', suggest: '대신' }, '보장'],
      hooks: [{ type: 'empathy', line: '공감' }, { type: '이상한', line: '보기' }, '반전'],
    },
  };
  const a = normalizeServerAudit(server);
  assert.equal(a.source, 'server');
  assert.deepEqual(a.strengths, ['하나', '둘', '셋']);
  assert.deepEqual(a.risks.map((r) => r.word), ['최고 · 1위', '보장']);
  assert.deepEqual(a.hooks.map((h) => h.type), ['empathy', 'visual', 'twist']);
  assert.equal(a.disclaimer, AUDIT_DISCLAIMER);
  assert.equal(a.mailed, true);
  assert.equal(a.fetchNote, AUDIT_FETCH_NOTE);
  for (const bad of [null, {}, { ok: false }, { ok: true, audit: null }, { ok: true, audit: [] }, { ok: true, audit: { strengths: [], hooks: ['a'] } }, { ok: true, audit: { strengths: ['a'], hooks: [] } }]) {
    assert.equal(normalizeServerAudit(bad), null, JSON.stringify(bad));
  }
});

test('진단서 글: 네 덩이와 면책 고지, 의뢰서용은 준비 메모까지', () => {
  const a = buildLocalAudit({ productName: '쿠키', industry: 'food', productText: '바삭하고 고소해요. 다이어트 간식' });
  const text = auditText(a);
  for (const head of ['쿠키 광고 진단서', '소비자가 끌릴 핵심 매력', '주의할 광고 표현 점검', '첫 3초 도입부', AUDIT_DISCLAIMER]) assert.ok(text.includes(head), head);
  assert.ok(text.trim().endsWith(AUDIT_DISCLAIMER));
  const r = resultOf({ cat: 'product', ind: 'food', place: 'short', budget: 'b29', feel: 'hook' });
  const both = auditRequestText(a, r);
  assert.ok(both.startsWith(text) && both.endsWith(memoOf(r)));
  assert.equal(auditRequestText(a, null), text);
  const none = auditText(buildLocalAudit({ productName: '컵', industry: 'living', productText: '튼튼하고 가벼워요' }));
  assert.ok(none.includes('눈에 띄는 주의할 광고 표현은 없었어요.'));
});

test('진단서 화면: 네 칸 · 선택 동의 · 숨은 칸 · 복사와 의뢰서 단추 · 서버가 막히면 이 화면 진단서', () => {
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  for (const text of ['내 제품 광고 진단서 한 장 받기', '제품이나 매장 이름', '제품 판매 페이지 주소', '제품 설명 직접 붙여 넣기',
    '스마트스토어처럼 주소 자동 읽기가 막힌 페이지는 제품 특징 3~5줄을 그대로 붙여 넣어 주세요.',
    '진단서를 메일로 보관하고 SYNK 광고 활용 소식을 받아 볼게요 (선택)', '진단서 복사하기', '이 내용으로 의뢰서 열기',
    '소비자가 끌릴 핵심 매력 3가지', '주의할 광고 표현 점검', '첫 3초 시선 잡는 도입부 문장 3가지']) {
    assert.ok(app.includes(text), text);
  }
  assert.match(app, /consent\.checked = auditState\.draft\.marketingConsent === true;/, '동의 칸은 미리 체크하지 않는다');
  assert.match(app, /name: 'website', tabindex: '-1'/);
  assert.match(app, /setTimeout\(\(\) => ctrl\?\.abort\(\), AUDIT_TIMEOUT_MS\)/);
  assert.match(app, /auditState\.result = settleAudit\(result, checked\.form, pick\);/);
  assert.match(app, /credentials: 'omit'/);
});

test('60초 진단 → 의뢰서 미리 채움 주소(requestUrlOf): 업종 · 올릴 곳 · 패키지 · 느낌 · 진단서 요약을 쿼리로 넘긴다', () => {
  assert.equal(requestUrlOf(null), REQUEST_URL);
  const r1 = resultOf({ cat: 'product', ind: 'food', place: 'short', budget: 'b29', feel: 'hook' });
  const u1 = new URL(requestUrlOf(r1));
  assert.equal(`${u1.origin}${u1.pathname}`, 'https://workspace.synk.im/pulse-app/');
  assert.equal(u1.searchParams.get('start'), 'request');
  assert.equal(u1.searchParams.get('fit_kind'), 'food');
  assert.equal(u1.searchParams.get('fit_group'), null);
  assert.equal(u1.searchParams.get('fit_channel'), 'shorts');
  assert.equal(u1.searchParams.get('fit_pkg'), 's15');
  assert.equal(u1.searchParams.get('fit_win'), 'impact');

  const r2 = resultOf({ cat: 'space', place: 'wide', budget: 'b59', feel: 'story' });
  const a2 = buildLocalAudit({ productName: '연남 카페', industry: 'place', productText: '직접 볶은 원두로 아침마다 내립니다.' });
  const u2 = new URL(requestUrlOf(r2, a2));
  assert.equal(u2.searchParams.get('fit_kind'), 'place');
  assert.equal(u2.searchParams.get('fit_channel'), 'youtube');
  assert.equal(u2.searchParams.get('fit_pkg'), 's30');
  assert.equal(u2.searchParams.get('fit_win'), 'story');
  assert.equal(u2.searchParams.get('fit_name'), '연남 카페');
  assert.equal(u2.searchParams.get('fit_note'), a2.hooks[0].line);

  const r3 = resultOf({ cat: 'product', ind: 'etc', place: 'photo', budget: 'b99', feel: 'ask' });
  const u3 = new URL(requestUrlOf(r3));
  assert.equal(u3.searchParams.get('fit_kind'), null);
  assert.equal(u3.searchParams.get('fit_group'), 'product');
  assert.equal(u3.searchParams.get('fit_channel'), 'store');
  assert.equal(u3.searchParams.get('fit_pkg'), 'photo');
  assert.equal(u3.searchParams.get('fit_win'), null);
});
