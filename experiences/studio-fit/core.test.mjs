// node --test experiences/studio-fit/core.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  cleanPick, isComplete, isDimBudget, decide, resultOf, memoOf, makeStore, warningsOf, displayDirectionOf,
} from './core.mjs';
import {
  CATEGORIES, INDUSTRIES, PLACES, BUDGETS, FEELS, PRODUCTS, DIRECTIONS, WARNINGS, NOTICES, REASONS, PRICE_NOTE, REQUEST_URL, STORE_KEY,
} from './data.mjs';

const HERE = import.meta.dirname;

// 판(261204-PULSE-ad-fit-check) 결정표를 글 그대로 옮긴 기대값. core.mjs와 따로 적어 서로 대조한다.
function expected(cat, place, budget) {
  const prod = cat === 'product';
  const notices = [];
  let main; let alt;
  const table = {
    b99: () => (prod ? ['photo', 's15'] : (notices.push('photoOnly'), ['s15', 'd30'])),
    b39: () => ['s15', prod ? 'photo' : 'd30'],
    b89: () => ['d30', 's15'],
    b199: () => ['p60', 'd30'],
    b250: () => ['corp', 'p60'],
  };
  if (budget !== 'unknown') {
    [main, alt] = table[budget]();
    if (place === 'photo' && ['b89', 'b199', 'b250'].includes(budget) && prod) { alt = 'photo'; notices.push('mixed'); }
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

const PRICES = { photo: '9.9만원부터', s15: '39만원부터', d30: '89만원부터', p60: '199만원부터', corp: '250만원부터' };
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
    ['9.9만원부터(사진)', '39만원부터(15초)', '89만원부터(30초+편집본)', '199만원부터(60초·시리즈)', '250만원부터(기업 캠페인)', '아직 잘 모르겠어요']);
  assert.deepEqual(FEELS.map((x) => x.label), ['이야기로 뭉클하게', '한눈에 시선 끌게', '웃으며 공유하게', '추천받고 싶어요']);
  assert.deepEqual(INDUSTRIES.map((x) => x.label), ['식품/건강기능식품', '화장품/뷰티', '생활/가전', '기타']);
  assert.equal(STORE_KEY, 'synk.studioFit.v1');
  assert.equal(REQUEST_URL, 'https://workspace.synk.im/pulse-app/?start=request');
  assert.equal(PRICE_NOTE, '예상 정가 범위이며 지금은 결제하지 않습니다. 최종 금액과 일정은 의뢰서 확인 뒤 담당자가 안내합니다.');
});

test('정가 「부터」 다섯 가지가 확정 정가와 같다', () => {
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
      assert.equal(r.warnings.length, food ? 3 : 2, tag);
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
  assert.equal(resultOf({ cat: 'product', place: 'short', budget: 'b39', feel: 'hook' }).displayDirection,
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
  const v = resultOf({ cat: 'product', place: 'short', budget: 'b39', feel: 'hook' });
  assert.equal(v.alt.code, 'photo');
  assert.equal(v.direction, DIRECTION_TEXT.hook);
  const ph = resultOf({ cat: 'product', place: 'photo', budget: 'b99', feel: 'hook' });
  assert.equal(ph.main.code, 'photo');
  assert.equal(ph.direction, PHOTO_HOOK_DIRECTION);
  assert.equal(ph.displayDirection, PHOTO_HOOK_DISPLAY);
});

test('GA6(화면 검수): 앱/웹 서비스 준비물은 지금 서비스 화면과 접속 주소까지 또렷하게 말한다', () => {
  assert.deepEqual(resultOf({ cat: 'app', place: 'short', budget: 'b39', feel: 'fun' }).materials,
    ['현재 서비스 실제 화면 캡처', '로고와 앱 아이콘 원본 파일', '핵심 기능 한 줄과 접속·내려받기 주소']);
});

test('매장/공간 · 가로 16:9 · 39만원부터 · 한눈에 시선 끌게는 예산 기준 세로 추천과 대안을 매장 말로 설명한다', () => {
  const r = resultOf({ cat: 'space', place: 'wide', budget: 'b39', feel: 'hook' });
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

test('GA1: 제품 광고 · 가로 16:9 · 39만원부터는 가로 영상이 없는 사진 대안을 가로 대안으로 가리키지 않는다', () => {
  const r = resultOf({ cat: 'product', place: 'wide', budget: 'b39', feel: 'hook' });
  assert.equal(r.main.code, 's15');
  assert.equal(r.alt.code, 'photo');
  assert.ok(!r.reason.includes('대안'), r.reason);
  assert.ok(r.reason.includes('30초 광고와 편집본'), r.reason);
  assert.equal(r.reason, '고른 예산에 맞춰 제품의 핵심 장점을 가장 가볍게 시작하는 15초 세로 광고로 먼저 제안해요. 가로 16:9 영상이 꼭 필요하면 의뢰서에서 30초 광고와 편집본 구성으로 상담해 드려요.');
  // 여러 비율도 같은 규칙
  const m = resultOf({ cat: 'product', place: 'multi', budget: 'b39', feel: 'hook' });
  assert.equal(m.alt.code, 'photo');
  assert.ok(!m.reason.includes('대안') && m.reason.includes('30초 광고와 편집본'), m.reason);
  // 사진 용도는 사진 대안을 가리킨다
  const ph = resultOf({ cat: 'product', place: 'photo', budget: 'b39', feel: 'hook' });
  assert.equal(ph.alt.code, 'photo');
  assert.ok(ph.reason.endsWith('사진이 꼭 필요하면 대안인 제품 광고 사진 5장도 함께 봐 주세요.'), ph.reason);
});

test('GA1: 매장/공간 · 사진 · 39만원부터는 30초 영상을 사진 대안으로 안내하지 않고 사진이 제품 전용임을 밝힌다', () => {
  const r = resultOf({ cat: 'space', place: 'photo', budget: 'b39', feel: 'hook' });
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
  const r = resultOf({ cat: 'product', ind: 'food', place: 'short', budget: 'b39', feel: 'hook' });
  assert.equal(memoOf(r), [
    '광고 준비 메모',
    '알릴 것: 제품 광고(식품/건강기능식품)',
    '올릴 곳: 숏폼 9:16',
    '예산 감각: 39만원부터',
    '추천 구성: 15초 세로 광고',
    '예상 정가: 39만원부터 (대안: 제품 광고 사진 5장, 9.9만원부터)',
    '추천 연출 방향: 첫 3초 시각 임팩트 중심 구성(의뢰서 느낌: 「와」 하게)',
    '챙길 준비물:',
    '1. 제품 실물 사진(앞·옆·뒤, 밝은 곳에서)',
    '2. 로고 원본 파일(배경 없는 큰 이미지)',
    '3. 꼭 넣을 제품 설명 한 줄과 판매 주소',
    `의뢰서: ${REQUEST_URL}`,
  ].join('\n'));
  assert.equal(NOTICES.photoOnly, '제품 광고 사진 5장은 제품 광고 전용이라, 영상으로 가장 가볍게 시작하는 구성으로 안내해요.');
});

test('식품/건강기능식품 주의 문구는 제품 광고에서만 붙는다', () => {
  assert.deepEqual(WARNINGS.base, [
    '실제 제품 모양·로고·화면 글자는 원본 사진과 로고 파일 합성이 필요합니다.',
    '나올 모델은 의뢰 접수 뒤 저희가 제품에 맞춰 정해 제안합니다.',
  ]);
  assert.equal(WARNINGS.food, FOOD_LINE);
  assert.equal(warningsOf({ cat: 'product', ind: 'food' }).at(-1), FOOD_LINE);
  assert.equal(warningsOf({ cat: 'space', ind: 'food' }).length, 2);
  assert.equal(warningsOf(cleanPick({ cat: 'product' })).length, 2);
});

test('고른 값 정리: 모르는 값은 버리고, 업종 기본값은 기타, 넷을 다 골라야 결과가 나온다', () => {
  assert.deepEqual(cleanPick(null), { cat: null, ind: 'etc', place: null, budget: null, feel: null });
  assert.deepEqual(cleanPick({ cat: 'music', ind: 'x', place: 'short', budget: 'b1', feel: 'fun' }),
    { cat: null, ind: 'etc', place: 'short', budget: null, feel: 'fun' });
  assert.equal(isComplete(cleanPick({ cat: 'product', place: 'short', budget: 'b39' })), false);
  assert.equal(resultOf({ cat: 'product', place: 'short', budget: 'b39' }), null);
  assert.equal(isDimBudget('space', 'b99'), true);
  assert.equal(isDimBudget('product', 'b99'), false);
  assert.equal(isDimBudget(null, 'b99'), false);
  assert.equal(isDimBudget('app', 'b39'), false);
});

test('저장: 막히거나 깨진 저장소에서도 메모리로 이어 가고 오류를 내지 않는다', () => {
  const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
  const okStorage = mem();
  const s = makeStore(() => okStorage);
  assert.equal(s.ok, true);
  const pick = cleanPick({ cat: 'product', ind: 'food', place: 'photo', budget: 'b89', feel: 'story' });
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
  storage.setItem(STORE_KEY, JSON.stringify({ pick: { cat: 'product', ind: 'food', place: 'short', budget: 'b39' }, screen: 'result' }));
  const loaded = makeStore(() => storage).load();
  assert.equal(loaded.screen, 'pick');
  assert.deepEqual(loaded.pick, { cat: 'product', ind: 'food', place: 'short', budget: 'b39', feel: null });
  // 모르는 값이 섞여 정리 뒤 모자라도 마찬가지다
  storage.setItem(STORE_KEY, JSON.stringify({ pick: { cat: 'product', place: 'short', budget: 'b39', feel: 'loud' }, screen: 'result' }));
  assert.equal(makeStore(() => storage).load().screen, 'pick');
});

test('공개 화면 소스에 런칭가 · 월 묶음 · 확정 약속 · 제작 도구 이름 · 금지 표현 · 로컬 경로가 없다', () => {
  const files = ['index.html', 'app.js', 'core.mjs', 'data.mjs', 'style.css'];
  const banned = [
    /4\.9만/, /29만/, /89만\s*\/\s*월/, /월\s*89만/, /\/\s*월/, /월 묶음/, /크몽/, /런칭/,
    /납기/, /\d+\s*일\s*(안에|이내|만에)/, /수정\s*\d+\s*회/, /무제한 수정/, /확정 견적/, /보장/,
    /chat\s*gpt/i, /openai/i, /claude/i, /gemini/i, /\bflow\b/i, /seedream/i, /\bveo\b/i, /runway/i, /midjourney/i,
    /sora/i, /kling/i, /suno/i, /elevenlabs/i, /higgsfield/i, /nano\s*banana/i, /firefly/i, /dall-?e/i, /stable diffusion/i,
    /챗GPT/, /챗지피티/, /클로드/, /제미나이/, /제미니/, /미드저니/, /런웨이/, /시드림/, /소라/, /클링/, /플로우/,
    /AI\s*생성/i, /AI로\s*만든/i, /AI가\s*만든/i, /인공지능/,
    /synk-vendor/i, /Documents[\\/]/i, /[A-Z]:[\\/]/, /visit-count\.js/, /localStorage/,
    /\[STEP/i, /입구/, /SVG/i, /PNG/i, /text-decoration:\s*underline/, /<u>/, /<mark/,
  ];
  for (const f of files) {
    const text = fs.readFileSync(path.join(HERE, f), 'utf8');
    for (const re of banned) assert.ok(!re.test(text), `${f}: ${re}`);
  }
  // 정가 숫자는 확정 다섯 가지 밖의 「만원」을 쓰지 않는다
  for (const f of ['app.js', 'core.mjs', 'data.mjs', 'index.html']) {
    const text = fs.readFileSync(path.join(HERE, f), 'utf8');
    for (const m of text.matchAll(/([\d.]+)\s*만\s*원?/g)) assert.ok(['9.9', '39', '89', '199', '250'].includes(m[1]), `${f}: ${m[0]}`);
  }
});

test('준비 메모 복사는 doCopy 안의 한 성공 분기와 sessionStorage 저장 계약을 지킨다', () => {
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  assert.equal(app.match(/const ok = await copyText\(memoText\);/g)?.length, 1);
  assert.match(app, /async function doCopy\(\) \{[\s\S]*const ok = await copyText\(memoText\);\s*if \(ok\) \{[\s\S]*\} else \{[\s\S]*selectNode\(memo\)/);
  assert.match(app, /async function copyText\(text\) \{[\s\S]*try \{[\s\S]*document\.execCommand\('copy'\);[\s\S]*\} finally \{\s*ta\.remove\(\);\s*\}/);
  assert.match(app, /makeStore\(\(\) => window\.sessionStorage, STORE_KEY\)/);
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon/.test(app), '서버 전송 없음');
  assert.match(app, /target: '_blank', rel: 'noopener'/);
});
