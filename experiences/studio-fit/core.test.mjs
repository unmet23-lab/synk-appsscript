// node --test experiences/studio-fit/core.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { 큰견줌 } from '../../tests/lib/큰견줌.cjs';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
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

const PRICES = { photo: '9.9만원부터', s15: '29만원부터', d30: '59만원부터', p60: '129만원부터', corp: '250만원부터' };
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
  photo: '상세페이지와 배너에 바로 올릴 제품 사진 5장으로 부담 없이 시작하는 구성입니다.',
  s15: '짧은 세로 영상 1편으로 SNS 피드에서 제품의 핵심 장점을 빠르게 전달하는 구성입니다.',
  d30: '제품이 필요한 이유부터 실제 사용 장면까지 스토리를 담아 설득력을 높이는 구성입니다.',
  p60: '브랜드 스토리나 30초 시리즈 3편으로 강한 인상을 남기는 집중 캠페인 구성입니다.',
  corp: '브랜드 신뢰도와 핵심 메시지를 본편과 파생 편집본으로 깊이 있게 전달하는 구성입니다.',
  photoOnly: '제품 광고 사진 5장은 제품 광고 전용 상품이므로, 가장 가볍게 시작하는 15초 세로 광고를 추천합니다.',
};

// 갈래별 이유 기대값(제품 광고는 REASON_TEXT 그대로). 숏폼이 아닌 곳에서 예산으로 15초가 먼저 나오면 까닭과 대안을 말한다.
const CAT_REASON_TEXT = {
  space: {
    s15: '짧은 세로 영상 1편으로 SNS 피드에서 매장 분위기와 방문 이유를 빠르게 전달하는 구성입니다.',
    d30: '매장을 찾을 이유부터 공간에서의 경험까지 스토리를 담아 방문을 이끄는 구성입니다.',
    p60: '매장 스토리나 30초 시리즈 3편으로 공간의 매력을 각인시키는 집중 캠페인 구성입니다.',
    corp: '매장의 신뢰도와 핵심 메시지를 본편과 파생 편집본으로 깊이 있게 전달하는 구성입니다.',
  },
  app: {
    s15: '짧은 세로 영상 1편으로 SNS 피드에서 서비스 핵심 기능을 직관적으로 전달하는 구성입니다.',
    d30: '서비스가 필요한 이유부터 실제 사용 화면까지 스토리를 담아 설득력을 높이는 구성입니다.',
    p60: '서비스 스토리나 30초 시리즈 3편으로 사용 장면을 선명하게 각인시키는 집중 캠페인 구성입니다.',
    corp: '서비스의 신뢰도와 핵심 메시지를 본편과 파생 편집본으로 깊이 있게 전달하는 구성입니다.',
  },
  brand: {
    s15: '짧은 세로 영상 1편으로 SNS 피드에서 브랜드의 첫인상을 선명하게 전달하는 구성입니다.',
    d30: '회사가 해결하려는 문제부터 일하는 모습까지 스토리를 담아 신뢰도를 높이는 구성입니다.',
    p60: '브랜드 스토리나 30초 시리즈 3편으로 오랜 여운을 남기는 집중 캠페인 구성입니다.',
    corp: '브랜드 신뢰도와 핵심 메시지를 본편과 파생 편집본으로 무게감 있게 전달하는 구성입니다.',
  },
};
const TARGET_TEXT = { product: '제품의 핵심 장점', space: '매장의 핵심 매력', app: '서비스의 핵심 기능', brand: '브랜드의 첫인상' };
// [올릴 곳][대안]: 대안이 고른 형식을 지원할 때만 「대안」으로 가리키고, 아니면 제공 가능한 구성을 말한다(GA1).
const TAIL_TEXT = {
  wide: {
    d30: '가로 16:9 비율이 필요하다면 대안인 30초 광고와 편집본을 함께 확인하세요.',
    photo: '가로 16:9 영상이 필요하다면 의뢰서에서 30초 광고와 편집본 구성으로 상담할 수 있습니다.',
  },
  photo: {
    photo: '제품 사진이 필요하다면 대안인 제품 광고 사진 5장 구성을 함께 확인하세요.',
    d30: '사진 구성은 제품 광고 전용입니다. 더 긴 영상이 필요하다면 대안인 30초 광고와 편집본을 함께 확인하세요.',
  },
  multi: {
    d30: '여러 비율이 필요하다면 대안인 30초 광고와 편집본으로 활용 범위를 넓힐 수 있습니다.',
    photo: '여러 비율 영상이 필요하다면 의뢰서에서 30초 광고와 편집본 이상의 구성으로 상담할 수 있습니다.',
  },
};
const PHOTO_PRODUCT_ONLY = '사진 구성은 제품 광고 전용';
function expectedReason(cat, place, exp) {
  if (exp.notices.includes('photoOnly')) return REASON_TEXT.photoOnly;
  if (exp.main === 's15' && place !== 'short') {
    return `고른 예산에 맞춰 ${TARGET_TEXT[cat]}을 가장 가볍게 시작하는 15초 세로 광고로 먼저 제안합니다. ${TAIL_TEXT[place][exp.alt]}`;
  }
  return cat === 'product' ? REASON_TEXT[exp.main] : CAT_REASON_TEXT[cat][exp.main];
}

const FOOD_LINE = '식품·건강기능식품은 가상 전문가가 보증하거나 추천하는 표현을 쓸 수 없습니다(2026-11-27 시행 식품표시광고법 개정).';

test('고를 거리는 판의 네 갈래 · 네 올릴 곳 · 여섯 예산 · 네 느낌 · 네 업종 그대로다', () => {
  assert.deepEqual(CATEGORIES.map((x) => x.label), ['제품 광고', '매장/공간', '앱/웹 서비스', '회사/브랜드 영상']);
  assert.deepEqual(PLACES.map((x) => x.label), ['숏폼 9:16', '가로 영상 16:9', '상세페이지/배너 사진', '여러 비율 함께']);
  assert.deepEqual(BUDGETS.map((x) => x.label + (x.sub ? `(${x.sub})` : '')),
    ['9.9만원부터(사진)', '29만원부터(15초)', '59만원부터(30초+편집본)', '129만원부터(60초, 시리즈)', '250만원부터(기업 홍보영상)', '아직 정하지 못했습니다']);
  assert.deepEqual(FEELS.map((x) => x.label), ['이야기로 뭉클하게', '한눈에 시선 끌게', '웃으며 공유하게', '추천 구성을 원합니다']);
  assert.deepEqual(INDUSTRIES.map((x) => x.label), ['식품/건강기능식품', '화장품/뷰티', '생활/가전', '기타']);
  assert.equal(STORE_KEY, 'synk.studioFit.v1');
  assert.equal(REQUEST_URL, 'https://workspace.synk.im/pulse-app/?start=request');
  assert.equal(PRICE_NOTE, '예상 정가 범위이며 지금은 결제하지 않습니다. 최종 금액과 일정은 의뢰서 확인 뒤 담당자가 안내합니다.');
});

test('정가 「부터」 다섯 가지가 지금 판매가(15초 29만 · 30초 59만 · 60초 129만 · 기업 250만)와 같다', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(PRODUCTS).map(([k, v]) => [k, v.price])), PRICES);
  assert.equal(PRODUCTS.photo.name, '제품 광고 사진 5장');
  assert.equal(PRODUCTS.s15.name, '15초 세로 광고');
  assert.equal(PRODUCTS.d30.name, '30초 광고와 편집본');
  assert.equal(PRODUCTS.p60.name, '브랜드 필름 60초 또는 30초 시리즈 3편');
  assert.equal(PRODUCTS.corp.name, '기업 홍보영상 30~60초와 편집본');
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
  assert.equal(r.reason, '고른 예산에 맞춰 매장의 핵심 매력을 가장 가볍게 시작하는 15초 세로 광고로 먼저 제안합니다. 가로 16:9 비율이 필요하다면 대안인 30초 광고와 편집본을 함께 확인하세요.');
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
  assert.equal(r.reason, '고른 예산에 맞춰 제품의 핵심 장점을 가장 가볍게 시작하는 15초 세로 광고로 먼저 제안합니다. 가로 16:9 영상이 필요하다면 의뢰서에서 30초 광고와 편집본 구성으로 상담할 수 있습니다.');
  // 여러 비율도 같은 규칙
  const m = resultOf({ cat: 'product', place: 'multi', budget: 'b29', feel: 'hook' });
  assert.equal(m.alt.code, 'photo');
  assert.ok(!m.reason.includes('대안') && m.reason.includes('30초 광고와 편집본'), m.reason);
  // 사진 용도는 사진 대안을 가리킨다
  const ph = resultOf({ cat: 'product', place: 'photo', budget: 'b29', feel: 'hook' });
  assert.equal(ph.alt.code, 'photo');
  assert.ok(ph.reason.endsWith('제품 사진이 필요하다면 대안인 제품 광고 사진 5장 구성을 함께 확인하세요.'), ph.reason);
});

test('GA1: 매장/공간 · 사진 · 29만원부터는 30초 영상을 사진 대안으로 안내하지 않고 사진이 제품 전용임을 밝힌다', () => {
  const r = resultOf({ cat: 'space', place: 'photo', budget: 'b29', feel: 'hook' });
  assert.equal(r.main.code, 's15');
  assert.equal(r.alt.code, 'd30');
  assert.ok(r.reason.includes(PHOTO_PRODUCT_ONLY), r.reason);
  assert.ok(!r.reason.includes('제품 사진이 필요하다면'), r.reason);
  assert.equal(r.reason, '고른 예산에 맞춰 매장의 핵심 매력을 가장 가볍게 시작하는 15초 세로 광고로 먼저 제안합니다. 사진 구성은 제품 광고 전용입니다. 더 긴 영상이 필요하다면 대안인 30초 광고와 편집본을 함께 확인하세요.');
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
        const named = r.reason.match(/대안인 (.+?)(?: 구성을|을|를|도|으로)/)?.[1];
        assert.equal(named, r.alt.name, tag);
      }
      if (r.alt.code === 'photo') {
        // 사진 대안에는 가로 영상도 여러 비율도 없다
        assert.ok(!(r.reason.includes('대안') && (r.reason.includes('가로') || r.reason.includes('여러 비율'))), tag);
      } else if (p.id === 'photo') {
        // 사진이 필요한 손님에게 영상 대안을 사진 용도로 안내하지 않는다
        assert.ok(!r.reason.includes('제품 사진이 필요하다면'), tag);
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
  assert.equal(NOTICES.photoOnly, '제품 광고 사진 5장은 제품 광고 전용 상품이므로, 가장 가볍게 시작할 수 있는 영상 구성으로 안내합니다.');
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
  const files = ['index.html', 'app.js', 'core.mjs', 'data.mjs', 'audit.mjs', 'style.css', 'share-card.mjs'];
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
    // 진단서 규칙 표는 손님 글에서 「보장」 같은 표현을 찾아 알려 주는 쪽이라 그 낱말을 담는다. 공식 브랜드 SVG 로고·파비콘 파일 경로와 JSON-LD 조직 로고 PNG 주소만 제외하고 고객 문구의 SVG · PNG 언급은 막는다
    if (f === 'audit.mjs') text = text.replace(/보장/g, '');
    // 결과 카드: 네온 확정 저장 안내(「결과 카드(PNG)」)와 파일 형식(image/png, .png)만 PNG를 쓴다
    text = text.replace(/광고 진단 결과 카드\(PNG\)를 저장했습니다\./g, '').replace(/image\/png|result\.png|카드\(PNG\)/g, '');
    text = text.replace(/\.\/assets\/brand\/(?:synk-master-dark|favicon)\.svg/g, '').replace(/type="image\/svg\+xml"/g, '');
    text = text.replace(/"logo":\s*"https:\/\/synk\.im\/assets\/favicon-synk-20260919-32\.png"/g, '');
    for (const re of banned) assert.ok(!re.test(text), `${f}: ${re}`);
  }
  // 정가 숫자는 지금 판매가 다섯 가지 밖의 「만원」을 쓰지 않는다
  for (const f of ['app.js', 'core.mjs', 'data.mjs', 'audit.mjs', 'index.html']) {
    const text = fs.readFileSync(path.join(HERE, f), 'utf8');
    for (const m of text.matchAll(/([\d.]+)\s*만\s*원?/g)) assert.ok(['9.9', '29', '59', '129', '250'].includes(m[1]), `${f}: ${m[0]}`);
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
  // 서버로 보내는 곳은 진단서 신청과 진단 인계 코드 꺼내기 두 곳뿐이다(고른 값 저장이나 방문 기록을 보내지 않는다)
  assert.equal(app.match(/fetch\(/g)?.length, 2);
  assert.match(app, /await fetch\(AUDIT_URL, \{/);
  assert.match(app, /fetchImpl: \(url, init\) => fetch\(HANDOFF_REDEEM_URL, init\)/);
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
  assert.ok(a.hooks[0].line.includes('우리밀 쿠키를 꺼냅니다'));
  assert.ok(a.hooks[2].line.includes('우리밀 쿠키로 답합니다'));
  assert.equal(a.disclaimer, AUDIT_DISCLAIMER);
  // 화장품 · 건강기능식품 · 앱은 그 업종의 표현을 잡는다
  assert.ok(buildLocalAudit({ productName: '세럼', industry: 'beauty', productText: '피부 재생과 여드름 치료에 좋아요' }).risks.some((r) => r.word === '재생 · 세포'));
  assert.ok(buildLocalAudit({ productName: '홍삼', industry: 'health', productText: '약사가 추천하는 면역 제품' }).risks.some((r) => r.word === '전문가 추천'));
  assert.ok(buildLocalAudit({ productName: '가계부', industry: 'app', productText: '평생 무료로 쓰는 가계부 앱' }).risks.some((r) => r.word === '무료 조건'));
  // 설명이 없고 주소만 있으면 기본 매력과 함께 읽지 못한 까닭과 할 일을 알리고, 점검하지 않은 표현을 「없었어요」라고 하지 않는다
  const urlOnly = buildLocalAudit({ productName: '쿠키', industry: 'food', pageUrl: 'https://smartstore.naver.com/x' });
  assert.equal(urlOnly.fetchNote, AUDIT_UNREAD_NOTE);
  assert.equal(AUDIT_UNREAD_NOTE, '판매 페이지를 자동으로 읽지 못해 표현 점검을 마치지 못했습니다. 제품 설명 3~5줄을 아래 칸에 붙여 넣어 다시 확인해 주세요.');
  assert.equal(urlOnly.unchecked, true);
  assert.equal(urlOnly.strengths.length, 3);
  assert.equal(urlOnly.risks.length, 0);
  assert.ok(!/발견되지 않았습니다|없었어요/.test(urlOnly.summary), urlOnly.summary);
  const urlText = auditText(urlOnly);
  assert.ok(urlText.includes(`- ${AUDIT_UNCHECKED_LINE}`));
  assert.ok(!urlText.includes('발견되지 않았습니다'));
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
  assert.ok(a.hooks[2].line.includes('올리브 오일로 답합니다'), a.hooks[2].line);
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
  assert.match(app, /function choose\(key, id, \{ fromArrow = false \} = \{\}\) \{[\s\S]*auditAfterPick\(auditState, before, state\.pick\)/);
  // 메일을 신청했는데 서버가 막혔거나 보내지 못했으면 알린다. 신청하지 않았으면 알리지 않는다
  const form = checkAuditForm({ productName: '쿠키', productText: '바삭해요', email: 'a@b.co', marketingConsent: true }).form;
  assert.equal(settleAudit(null, form, { cat: 'product', ind: 'food' }).mailFailed, true);
  assert.equal(settleAudit(null, form, { cat: 'product', ind: 'food' }).source, 'local');
  const server = normalizeServerAudit({ ok: true, audit: { industry: 'food', strengths: ['a'], hooks: ['b'] } });
  assert.equal(settleAudit(server, form).mailFailed, true);
  assert.equal(settleAudit({ ...server, mailed: true }, form).mailFailed, undefined);
  assert.equal(settleAudit(null, { ...form, email: '', marketingConsent: false }).mailFailed, undefined);
  assert.equal(AUDIT_MAIL_FAILED, '메일을 보내지 못했습니다. 아래 복사하기로 진단서를 보관해 주세요.');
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
  assert.ok(app.includes('선택한 내용은 이 창에만 임시 저장됩니다. 진단서 신청 시 선택한 업종과 입력 내용(동의 시 이메일 포함)만 전송됩니다.'));
  const ph = /\.audit-field input::placeholder, \.audit-field textarea::placeholder \{ color: rgba\(11, (?:27, 48|11, 11), \.(\d+)\)/.exec(css);
  assert.ok(ph && Number(`0.${ph[1]}`) >= 0.66, '흐린 안내 글 대비 4.5:1 이상');
  assert.match(css, /\.audit-privacy a \{[^}]*text-decoration: none;[^}]*\}/);
  assert.ok(!/\.audit-privacy a \{[^}]*border-bottom/.test(css));
  assert.match(css, /\.primary\[aria-disabled="true"\]/);
  assert.match(app, /raw\.textContent = text; raw\.hidden = false; selectNode\(raw\);/);
  for (const [f, text] of [['app.js', app], ['core.mjs', core]]) {
    for (const m of text.matchAll(/from '(\.\/[^']+)'/g)) assert.match(m[1], /\?v=5$/, `${f}: ${m[1]}`);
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
  assert.ok(none.includes('주의할 광고 표현은 발견되지 않았습니다.'));
});

test('진단서 화면: 네 칸 · 선택 동의 · 숨은 칸 · 복사와 의뢰서 단추 · 서버가 막히면 이 화면 진단서', () => {
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  for (const text of ['내 제품 광고 진단서 1장 받기', '제품이나 매장 이름', '제품 판매 페이지 주소', '제품 설명 직접 붙여 넣기',
    '스마트스토어처럼 주소 자동 읽기가 막힌 페이지는 제품 특징 3~5줄을 그대로 붙여 넣으세요.',
    '진단서를 이메일로 보관하고 SYNK 광고 활용 소식을 받습니다 (선택)', '진단서 복사하기', '이 내용으로 의뢰서 열기',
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

// ── 60초 통합 진단(/diagnosis/)에서 넘어온 값 승계 ──
test('진단 승계: from=diagnosis 주소 값은 이 화면 규칙으로 걸러 고른 값에 얹는다', async () => {
  const { parseDiagnosisHandoff, applyDiagnosisHandoff } = await import('./core.mjs');
  assert.equal(parseDiagnosisHandoff(''), null);
  assert.equal(parseDiagnosisHandoff('?cat=product'), null, '진단에서 온 주소가 아니면 건드리지 않는다');
  const h = parseDiagnosisHandoff('?from=diagnosis&cat=space&budget=b59&goal=ad&feel=nope');
  assert.deepEqual(h.pick, { cat: 'space', place: 'short', budget: 'b59' });
  assert.equal(h.source, 'query');
  // 모르는 값은 버리고, 예전 예산 칸은 지금 칸으로 옮긴다
  assert.deepEqual(parseDiagnosisHandoff('?from=diagnosis&cat=rocket&budget=b39&place=multi').pick, { budget: 'b29', place: 'multi' });
  // 주소의 place가 goal보다 앞선다
  assert.equal(parseDiagnosisHandoff('?from=diagnosis&goal=ad&place=wide').pick.place, 'wide');
  // 기존 저장값 위에 넘어온 칸만 바꾼다
  const saved = cleanPick({ cat: 'product', ind: 'food', place: 'photo', budget: 'b99', feel: 'hook' });
  const merged = applyDiagnosisHandoff(saved, parseDiagnosisHandoff('?from=diagnosis&budget=b149'));
  assert.deepEqual(merged, { ...saved, budget: 'b149' });
  assert.ok(isComplete(merged));
  assert.deepEqual(applyDiagnosisHandoff(saved, null), saved);
});

test('진단 승계: handoff 코드는 같은 탭 기록과 맞을 때만 그 값을 쓰고, 기한이 지나거나 다르면 주소 값만 쓴다', async () => {
  const { parseDiagnosisHandoff, DIAGNOSIS_HANDOFF_KEY } = await import('./core.mjs');
  const mem = new Map();
  const storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const now = Date.parse('2026-12-07T00:00:00Z');
  storage.setItem(DIAGNOSIS_HANDOFF_KEY, JSON.stringify({ code: 'SYNK-ABCD-EF23', savedAt: '2026-12-06T00:00:00Z', expiresAt: '2026-12-13T00:00:00Z', fit: { cat: 'product', budget: 'b99', place: 'short' } }));
  const ok = parseDiagnosisHandoff('?handoff=synk-abcd-ef23', storage, now);
  assert.equal(ok.code, 'SYNK-ABCD-EF23');
  assert.equal(ok.source, 'storage');
  assert.deepEqual(ok.pick, { cat: 'product', budget: 'b99', place: 'short' });
  // 다른 코드 · 기한 지남 · 깨진 기록 · 형식이 틀린 코드
  assert.equal(parseDiagnosisHandoff('?handoff=SYNK-ZZZZ-ZZZZ', storage, now).source, 'query');
  assert.deepEqual(parseDiagnosisHandoff('?handoff=SYNK-ABCD-EF23', storage, Date.parse('2026-12-14T00:00:00Z')).pick, {});
  assert.equal(parseDiagnosisHandoff('?handoff=<script>', storage, now), null);
  storage.setItem(DIAGNOSIS_HANDOFF_KEY, '{깨짐');
  assert.deepEqual(parseDiagnosisHandoff('?handoff=SYNK-ABCD-EF23&from=diagnosis&cat=app', storage, now).pick, { cat: 'app' });
  // 서버 없이 남긴 임시 기록(LOCAL-…)도 7일 안이면 이어받는다
  storage.setItem(DIAGNOSIS_HANDOFF_KEY, JSON.stringify({ code: 'LOCAL-0A1B2C3D4E5F', savedAt: '2026-12-06T00:00:00Z', fit: { cat: 'brand', budget: 'unknown' } }));
  assert.deepEqual(parseDiagnosisHandoff('?handoff=LOCAL-0A1B2C3D4E5F', storage, now).pick, { cat: 'brand', budget: 'unknown' });
  // 저장소가 막혀 있어도 던지지 않는다
  const blocked = { getItem: () => { throw new Error('막힘'); } };
  assert.deepEqual(parseDiagnosisHandoff('?handoff=SYNK-ABCD-EF23&from=diagnosis&cat=space', blocked, now).pick, { cat: 'space' });
});

test('진단 승계: 화면은 시작할 때 한 번 얹고 주소를 정리하며, 진단으로 돌아가는 조용한 링크 한 줄을 둔다', () => {
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  assert.match(app, /function start\(\) \{[\s\S]*state = store\.load\(\);\s*dropRevokedHandoff\(\);\s*takeDiagnosisHandoff\(\);/);
  assert.match(app, /parseDiagnosisHandoff\(window\.location\.search, tab\)/);
  assert.match(app, /window\.history\.replaceState\(/);
  assert.equal(app.match(/'60초 통합 진단으로 돌아가기'/g)?.length, 1);
  assert.equal(app.match(/diagBack\(\)/g)?.length, 3, '정의 1 + 두 화면 1씩');
});

// ── Wave 3B 교차 검수 보완: 진단 승계 분리 모듈(handoff.mjs) · 서버 1회 소비 · 주소 정리 · 예전 캐시 호환 ──
const H_MEM = () => {
  const m = new Map();
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
const H_NOW = Date.parse('2026-12-07T00:00:00Z');
const H_PAYLOAD = { role: 'brand', bottleneck: 'ad', mode: 'delegate', budget: 'high', path: 'marketing', nextStep: 'studio-fit-quote' };

test('승계 모듈: 주소 조각(#handoff=)을 먼저 읽고, 예전 ?handoff=도 읽으며, 형식이 틀리면 코드 없음', async () => {
  const { readHandoffCode } = await import('./handoff.mjs');
  assert.deepEqual(readHandoffCode({ hash: '#handoff=synk-abcd-ef23' }), { present: true, code: 'SYNK-ABCD-EF23', from: 'hash' });
  assert.deepEqual(readHandoffCode({ hash: '#handoff=SYNK-ABCD-EF23', search: '?handoff=SYNK-ZZZZ-ZZZZ' }).code, 'SYNK-ABCD-EF23');
  assert.deepEqual(readHandoffCode({ search: '?utm_source=x&handoff=LOCAL-0A1B' }), { present: true, code: 'LOCAL-0A1B', from: 'search' });
  assert.deepEqual(readHandoffCode({ hash: '#handoff=%3Cscript%3E' }), { present: true, code: '', from: 'hash' });
  assert.equal(readHandoffCode({ hash: '#top', search: '?utm_source=x' }).present, false);
});

test('승계 모듈: 주소 정리는 인계 칸만 지우고 utm_* 같은 측정 칸은 글자 그대로 모두 남긴다', async () => {
  const { cleanHandoffUrl } = await import('./handoff.mjs');
  const utm = 'utm_source=naver&utm_medium=cpc&utm_campaign=%EA%B2%A8%EC%9A%B8&utm_term=a+b&utm_content=v1&gclid=abc';
  assert.equal(cleanHandoffUrl({ pathname: '/studio/fit/', search: `?${utm}`, hash: '#handoff=SYNK-ABCD-EF23' }), `/studio/fit/?${utm}`);
  assert.equal(cleanHandoffUrl({ pathname: '/studio/fit/', search: '', hash: '#handoff=SYNK-ABCD-EF23' }), '/studio/fit/');
  assert.equal(cleanHandoffUrl({ pathname: '/studio/fit/', search: `?handoff=SYNK-ABCD-EF23&from=diagnosis&cat=space&place=short&budget=b29&goal=ad&${utm}`, hash: '' }), `/studio/fit/?${utm}`);
  assert.equal(cleanHandoffUrl({ pathname: '/studio/fit/', search: `?${utm}`, hash: '#handoff=LOCAL-0A&memo' }), `/studio/fit/?${utm}#memo`);
  // 진단에서 온 주소가 아니면 cat 같은 칸도 건드리지 않는다
  assert.equal(cleanHandoffUrl({ pathname: '/studio/fit/', search: '?cat=x&utm_source=y', hash: '#handoff=SYNK-ABCD-EF23' }), '/studio/fit/?cat=x&utm_source=y');
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign']) assert.ok(cleanHandoffUrl({ pathname: '/', search: `?${utm}&handoff=SYNK-ABCD-EF23` }).includes(`${k}=`), k);
});

test('승계 모듈: SYNK 코드는 POST {endpoint}/redeem으로 서버에서 1회 꺼내 이 화면 칸으로 바꾸고 같은 탭 기록을 지운다', async () => {
  const { redeemDiagnosisHandoff, DIAGNOSIS_HANDOFF_KEY, HANDOFF_ENDPOINT } = await import('./handoff.mjs');
  const storage = H_MEM();
  storage.setItem(DIAGNOSIS_HANDOFF_KEY, JSON.stringify({ code: 'SYNK-ABCD-EF23', expiresAt: '2026-12-13T00:00:00Z', fit: { cat: 'space' } }));
  const calls = [];
  const out = await redeemDiagnosisHandoff({
    hash: '#handoff=SYNK-ABCD-EF23', storage, clock: () => H_NOW,
    fetchImpl: async (url, init) => { calls.push({ url, init, body: JSON.parse(init.body) }); return { ok: true, status: 200, json: async () => ({ ok: true, status: 'consumed', payload: H_PAYLOAD }) }; },
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${HANDOFF_ENDPOINT}/redeem`);
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.credentials, 'omit');
  assert.deepEqual(calls[0].body, { handoffCode: 'SYNK-ABCD-EF23', targetService: 'studio-fit' });
  assert.equal(out.status, 'redeemed');
  assert.equal(out.source, 'server');
  assert.deepEqual(out.pick, { cat: 'product', place: 'short', budget: 'b149' }, '서버 값이 같은 탭 기록보다 앞선다');
  assert.equal(storage.getItem(DIAGNOSIS_HANDOFF_KEY), null);
  // 인계 칸이 없으면 서버에 묻지 않는다
  let hit = false;
  assert.equal(await redeemDiagnosisHandoff({ hash: '#top', search: '?utm_source=x', fetchImpl: async () => { hit = true; } }), null);
  assert.equal(hit, false);
});

test('승계 모듈: 409(이미 사용) · 410(만료 · 철회) · 그 밖의 4xx는 같은 탭 기록이 있어도 절대 채우지 않고 기록까지 지운다', async () => {
  const { redeemDiagnosisHandoff, DIAGNOSIS_HANDOFF_KEY, EMPTY_STATUSES } = await import('./handoff.mjs');
  for (const [status, want] of [[409, 'consumed'], [410, 'gone'], [404, 'rejected'], [403, 'rejected']]) {
    const storage = H_MEM();
    storage.setItem(DIAGNOSIS_HANDOFF_KEY, JSON.stringify({ code: 'SYNK-ABCD-EF23', expiresAt: '2026-12-13T00:00:00Z', fit: { cat: 'product', budget: 'b99', place: 'short' } }));
    const out = await redeemDiagnosisHandoff({ hash: '#handoff=SYNK-ABCD-EF23', storage, clock: () => H_NOW, fetchImpl: async () => ({ ok: false, status, json: async () => ({ ok: false }) }) });
    assert.equal(out.status, want, String(status));
    assert.deepEqual(out.pick, {}, String(status));
    assert.ok(EMPTY_STATUSES.includes(out.status));
    assert.equal(storage.getItem(DIAGNOSIS_HANDOFF_KEY), null, String(status));
  }
});

test('승계 모듈(아스트라 P1 #8): SYNK 서버 코드는 서버에 닿지 못하면 같은 탭 기록으로 채우지 않고 network-error, 기록도 남겨 둔다', async () => {
  const { redeemDiagnosisHandoff, DIAGNOSIS_HANDOFF_KEY, EMPTY_STATUSES } = await import('./handoff.mjs');
  const rec = { code: 'SYNK-ABCD-EF23', savedAt: '2026-12-06T00:00:00Z', expiresAt: '2026-12-13T00:00:00Z', fit: { cat: 'product', budget: 'b99', place: 'short' } };
  const down = [
    async () => { throw new TypeError('offline'); },
    async () => ({ ok: false, status: 503, json: async () => ({}) }),
    async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('<html>'); } }),
    null, // 바깥 요청을 넘겨받지 못함
  ];
  for (const fetchImpl of down) {
    const storage = H_MEM();
    storage.setItem(DIAGNOSIS_HANDOFF_KEY, JSON.stringify(rec));
    const out = await redeemDiagnosisHandoff({ hash: '#handoff=SYNK-ABCD-EF23', storage, clock: () => H_NOW, fetchImpl });
    assert.equal(out.status, 'network-error');
    assert.deepEqual(out.pick, {}, '오프라인 이중 소비 차단: 같은 탭 기록으로 채우지 않는다');
    assert.equal(out.settled, false, '주소의 #handoff=를 남겨 연결된 뒤 다시 시도');
    assert.ok(EMPTY_STATUSES.includes(out.status));
    assert.ok(storage.getItem(DIAGNOSIS_HANDOFF_KEY), '서버가 확정하기 전에는 같은 탭 기록을 지우지 않는다');
  }
});

test('승계 모듈: LOCAL 코드는 같은 탭 기록이 코드와 맞고 기한 안일 때만 1회 쓰고 바로 지우며 서버에 묻지 않는다', async () => {
  const { redeemDiagnosisHandoff, DIAGNOSIS_HANDOFF_KEY } = await import('./handoff.mjs');
  const storage = H_MEM();
  let hit = false;
  const fetchImpl = async () => { hit = true; };
  storage.setItem(DIAGNOSIS_HANDOFF_KEY, JSON.stringify({ code: 'LOCAL-0A1B2C3D4E5F', savedAt: '2026-12-06T00:00:00Z', expiresAt: '2026-12-13T00:00:00Z', fit: { cat: 'brand', place: 'multi', budget: 'unknown' } }));
  const out = await redeemDiagnosisHandoff({ hash: '#handoff=LOCAL-0A1B2C3D4E5F', storage, clock: () => H_NOW, fetchImpl });
  assert.equal(out.status, 'local');
  assert.deepEqual(out.pick, { cat: 'brand', place: 'multi', budget: 'unknown' });
  assert.equal(storage.getItem(DIAGNOSIS_HANDOFF_KEY), null);
  assert.equal((await redeemDiagnosisHandoff({ hash: '#handoff=LOCAL-0A1B2C3D4E5F', storage, clock: () => H_NOW, fetchImpl })).status, 'local-missing');
  storage.setItem(DIAGNOSIS_HANDOFF_KEY, JSON.stringify({ code: 'LOCAL-0A1B', expiresAt: '2026-12-06T00:00:00Z', fit: { cat: 'brand' } }));
  assert.equal((await redeemDiagnosisHandoff({ hash: '#handoff=LOCAL-0A1B', storage, clock: () => H_NOW, fetchImpl })).status, 'local-missing', '기한 지남');
  assert.equal(hit, false);
});

test('승계 모듈: 예전 ?from=diagnosis 주소 값은 이 화면 규칙으로 거르고, 덮어 얹기는 넘어온 칸만 바꾼다', async () => {
  const { parseDiagnosisHandoff, applyDiagnosisHandoff } = await import('./handoff.mjs');
  assert.equal(parseDiagnosisHandoff('?utm_source=x'), null);
  assert.deepEqual(parseDiagnosisHandoff('?from=diagnosis&cat=space&budget=b39&goal=ad&feel=nope').pick, { cat: 'space', place: 'short', budget: 'b29' });
  const saved = cleanPick({ cat: 'product', ind: 'food', place: 'photo', budget: 'b99', feel: 'hook' });
  assert.deepEqual(applyDiagnosisHandoff(saved, { pick: { budget: 'b149' } }), { ...saved, budget: 'b149' });
  assert.deepEqual(applyDiagnosisHandoff(saved, null), saved);
});

test('recommend(): 갈래 · 올릴 곳 · 예산만으로 결정표의 1순위 · 대안 · 정가를 돌려주고, 칸이 모자라면 null', async () => {
  const { recommend } = await import('./core.mjs');
  for (const cat of CATEGORIES.map((x) => x.id)) for (const place of PLACES.map((x) => x.id)) for (const budget of BUDGETS.map((x) => x.id)) {
    const r = recommend({ cat, place, budget });
    const d = decide({ cat, place, budget });
    assert.equal(r.main.code, d.main);
    assert.equal(r.alt.code, d.alt);
    assert.equal(r.main.price, PRODUCTS[d.main].price);
    assert.deepEqual(r.notices, d.notices);
  }
  assert.equal(recommend({ cat: 'product', budget: 'b29' }), null);
  assert.equal(recommend(null), null);
});

test('캐시 버전: index.html은 app.js, style.css를 ?v=6으로 읽고, app.js는 core.mjs?v=5에서 예전 판 이름만 읽고, 승계 모듈 handoff.mjs?v=5을 정적으로 읽는다(변수 동적 import 없음)', () => {
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  const OLD_CORE = ['cleanPick', 'isComplete', 'isDimBudget', 'resultOf', 'memoOf', 'makeStore', 'whatLabel', 'labelOf', 'auditRequestText', 'requestUrlOf'];
  const m = /import \{([^}]*)\} from '\.\/core\.mjs\?v=5';/.exec(app);
  assert.ok(m);
  for (const name of m[1].split(',').map((x) => x.trim()).filter(Boolean)) assert.ok(OLD_CORE.includes(name), `예전 core.mjs에 없는 이름: ${name}`);
  assert.ok(!/HANDOFF_MODULE/.test(app) && !/import\(/.test(app), '변수 동적 import를 쓰지 않는다');
  assert.match(app, /import \{[^}]*HANDOFF_REDEEM_URL[^}]*\} from '\.\/handoff\.mjs\?v=5';/);
  assert.match(app, /window\.history\.replaceState\(window\.history\.state, '', cleanHandoffUrl\(snap\)\)/);
  assert.ok(!/pathname \+ window\.location\.hash/.test(app), '검색 칸 전체(utm_*)를 지우던 정리 방식은 쓰지 않는다');
  const mod = fs.readFileSync(path.join(HERE, 'handoff.mjs'), 'utf8');
  assert.match(mod, /^import \* as core from '\.\/core\.mjs\?v=5';$/m);
  assert.ok(!/import \{[^}]*\} from '\.\/core\.mjs/.test(mod), 'core에서 이름을 꺼내 읽지 않는다(예전 판이면 SyntaxError)');
  const html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  assert.match(html, /<link rel="stylesheet" href="\.\/style\.css\?v=6">/);
  assert.match(html, /<script type="module" src="\.\/app\.js\?v=6"><\/script>/);
  assert.ok(!/(app\.js|style\.css)\?v=2/.test(html));
});

test('예전 캐시 호환(실행): core.mjs?v=2가 cleanPick만 있는 예전 판이어도 handoff.mjs가 읽히고 승계가 돈다', async (t) => {
  const os = await import('node:os');
  const { pathToFileURL } = await import('node:url');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-fit-oldcache-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'core.mjs'), "export const cleanPick = (p) => ({ cat: ['product','space','app','brand'].includes(p?.cat) ? p.cat : null, ind: 'etc', place: ['short','wide','photo','multi'].includes(p?.place) ? p.place : null, budget: ['b99','b29','b59','b149','b250','unknown'].includes(p?.budget) ? p.budget : null, feel: null });\n");
  fs.copyFileSync(path.join(HERE, 'handoff.mjs'), path.join(dir, 'handoff.mjs'));
  const H = await import(pathToFileURL(path.join(dir, 'handoff.mjs')).href);
  const out = await H.redeemDiagnosisHandoff({ hash: '#handoff=SYNK-ABCD-EF23', fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, payload: H_PAYLOAD }) }) });
  assert.deepEqual(out.pick, { cat: 'product', place: 'short', budget: 'b149' });
});

test('진단으로 돌아가기 줄: 채우지 못한 코드는 빈 화면과 한 줄 안내, 진단에서 온 주소가 아니면 모듈을 읽지 않는다', () => {
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  // 409 등 채우지 않는 답: 이 탭에 저장된 견적 값을 cleanPick(null)로 비우지 않고 안내 줄만 보인다(그 코드에서 온 값이 철회된 경우만 지운다)
  const take = app.slice(app.indexOf('async function takeDiagnosisHandoff()'), app.indexOf('function start()'));
  assert.match(take, /if \(EMPTY_STATUSES\.includes\(handoff\.status\)\) \{[\s\S]*?if \(handoff\.status === 'gone' && handoff\.code && state\.sourceHandoffCode === handoff\.code\) \{/);
  assert.ok(!/EMPTY_STATUSES\.includes\(handoff\.status\)\) \{\s*state = \{ \.\.\.state, pick: cleanPick\(null\)/.test(take));
  assert.match(app, /if \(!\/\(\^\|\[#\?&\]\)\(handoff\|from\)=\/\.test\(`\$\{loc\.search\}\$\{loc\.hash\}`\)\) return false;/);
  assert.match(app, /handoffNote \? h\('p', \{ class: 'diag-note', role: 'status' \}, handoffNote\) : null/);
});

// ── Wave 3B 2차 교차 검수 최종 마감: 1회 소비 · 늦은 답 · 해시 정리 · 공개 사본 · 캐시 ?v=3 · 방향키 ──

/** app.js에서 함수 하나의 본문만 잘라 본다 */
function fitFnBody(src, name) {
  const at = src.search(new RegExp(`(async )?function ${name}\\(`));
  assert.ok(at >= 0, name);
  const i = src.indexOf('{', src.indexOf(')', at)); let depth = 0;
  for (let j = i; j < src.length; j += 1) {
    if (src[j] === '{') depth += 1;
    else if (src[j] === '}') { depth -= 1; if (depth === 0) return src.slice(at, j + 1); }
  }
  return src.slice(at);
}

test('6. LOCAL 임시 코드만 같은 탭 기록에서 1회 꺼내고, SYNK 코드는 서버가 꺼져도 같은 탭 기록을 쓰지 않는다(이중 소비 차단)', async () => {
  const { redeemDiagnosisHandoff, DIAGNOSIS_HANDOFF_KEY } = await import('./handoff.mjs');
  const fit = { cat: 'product', budget: 'b99', place: 'short' };
  const storage = H_MEM();
  storage.setItem(DIAGNOSIS_HANDOFF_KEY, JSON.stringify({ code: 'LOCAL-0A1B', expiresAt: '2026-12-13T00:00:00Z', fit }));
  const offline = async () => { throw new TypeError('offline'); };
  const local = await redeemDiagnosisHandoff({ hash: '#handoff=LOCAL-0A1B', storage, clock: () => H_NOW, fetchImpl: offline });
  assert.equal(local.status, 'local');
  assert.deepEqual(local.pick, fit);
  assert.equal(local.settled, true);
  assert.equal(storage.getItem(DIAGNOSIS_HANDOFF_KEY), null, '1회 쓰고 바로 지운다');
  storage.setItem(DIAGNOSIS_HANDOFF_KEY, JSON.stringify({ code: 'SYNK-ABCD-EF23', expiresAt: '2026-12-13T00:00:00Z', fit }));
  for (let i = 0; i < 2; i += 1) {
    const out = await redeemDiagnosisHandoff({ hash: '#handoff=SYNK-ABCD-EF23', storage, clock: () => H_NOW, fetchImpl: offline });
    assert.equal(out.status, 'network-error');
    assert.deepEqual(out.pick, {});
  }
  // 연결이 돌아오면 서버에서 1회 꺼낸다
  const back = await redeemDiagnosisHandoff({ hash: '#handoff=SYNK-ABCD-EF23', storage, clock: () => H_NOW, fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, payload: H_PAYLOAD }) }) });
  assert.equal(back.status, 'redeemed');
  assert.equal(back.settled, true);
  assert.equal(storage.getItem(DIAGNOSIS_HANDOFF_KEY), null);
  const src = fs.readFileSync(path.join(HERE, 'handoff.mjs'), 'utf8');
  assert.ok(!/offline-restored/.test(src));
});

test('6. #handoff= 해시는 redeem 답이 확정된 뒤(성공 · 409 · 410 등)에만 지우고, 서버에 닿지 못하면 남긴다(utm_*은 늘 보존)', async () => {
  const { SETTLED_STATUSES, EMPTY_STATUSES, cleanHandoffUrl, redeemDiagnosisHandoff } = await import('./handoff.mjs');
  assert.ok(!SETTLED_STATUSES.includes('network-error'));
  for (const s of ['redeemed', 'local', 'consumed', 'gone', 'rejected']) assert.ok(SETTLED_STATUSES.includes(s), s);
  for (const [status, settled] of [[409, true], [410, true], [503, false]]) {
    const out = await redeemDiagnosisHandoff({ hash: '#handoff=SYNK-ABCD-EF23', fetchImpl: async () => ({ ok: false, status, json: async () => ({}) }) });
    assert.equal(out.settled, settled, String(status));
    assert.ok(EMPTY_STATUSES.includes(out.status));
  }
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  const take = fitFnBody(app, 'takeDiagnosisHandoff');
  const at = { redeem: take.indexOf('await redeemDiagnosisHandoff('), clean: take.indexOf('window.history.replaceState(') };
  assert.ok(at.redeem > 0 && at.clean > at.redeem, '요청을 보내기 전에 주소를 지우지 않는다');
  assert.match(take, /if \(handoff\.settled !== false\) \{\s*try \{ window\.history\.replaceState\(window\.history\.state, '', cleanHandoffUrl\(snap\)\); \}/);
  const utm = 'utm_source=naver&utm_medium=cpc&utm_campaign=a&gclid=abc&fbclid=f';
  assert.equal(cleanHandoffUrl({ pathname: '/studio/fit/', search: `?${utm}`, hash: '#handoff=SYNK-ABCD-EF23' }), `/studio/fit/?${utm}`);
});

test('6. 늦게 온 답: redeem을 기다리는 사이 손님이 직접 고르면(userInteracted) 성공 · 409 · 410 답이 그 값을 덮거나 지우지 못한다', () => {
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  assert.match(app, /^let userInteracted = false;$/m);
  assert.match(fitFnBody(app, 'choose'), /^function choose\(key, id, \{ fromArrow = false \} = \{\}\) \{\r?\n {2}userInteracted = true;/);
  assert.match(fitFnBody(app, 'restart'), /userInteracted = true;/);
  const take = fitFnBody(app, 'takeDiagnosisHandoff');
  const guard = take.indexOf('if (userInteracted) return false;');
  assert.ok(guard > take.indexOf('await redeemDiagnosisHandoff('), '답이 온 뒤에 본다');
  assert.ok(guard < take.indexOf('if (EMPTY_STATUSES.includes(handoff.status))') && guard < take.indexOf('applyDiagnosisHandoff('), '채우기 · 지우기보다 먼저 본다');
});

test('6. 이미 쓴 코드(409)로 다시 열어도 이 탭에 저장된 견적 값을 비우지 않고 안내 줄만 보인다', () => {
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  const take = fitFnBody(app, 'takeDiagnosisHandoff');
  const empty = take.slice(take.indexOf('if (EMPTY_STATUSES.includes(handoff.status)) {'), take.indexOf('} else {', take.indexOf('if (EMPTY_STATUSES.includes(handoff.status)) {')));
  assert.match(empty, /handoffNote = HANDOFF_NOTES\[handoff\.status\] \|\| HANDOFF_NOTES\.invalid;/);
  // 비우는 곳은 「지금 값이 바로 그 코드에서 왔는데 철회 · 만료(gone)」 한 경우뿐
  assert.equal(empty.match(/cleanPick\(null\)/g)?.length, 1);
  assert.match(empty, /if \(handoff\.status === 'gone' && handoff\.code && state\.sourceHandoffCode === handoff\.code\) \{\s*state = \{ pick: cleanPick\(null\), screen: 'pick' \};\s*\}/);
  assert.ok(!/consumed[^\n]*cleanPick/.test(empty));
});

test('8. HANDOFF_REDEEM_URL: handoff.mjs가 주소 그대로의 export const로 내보내고, app.js가 fetch 첫 인자로 그대로 넘긴다(모듈 안 기본 fetch 없음)', async () => {
  const { HANDOFF_REDEEM_URL, HANDOFF_ENDPOINT, redeemDiagnosisHandoff } = await import('./handoff.mjs');
  assert.equal(HANDOFF_REDEEM_URL, 'https://workspace.synk.im/api/public/handoff/redeem');
  assert.equal(HANDOFF_REDEEM_URL, `${HANDOFF_ENDPOINT}/redeem`);
  const mod = fs.readFileSync(path.join(HERE, 'handoff.mjs'), 'utf8');
  assert.match(mod, /^export const HANDOFF_REDEEM_URL = 'https:\/\/workspace\.synk\.im\/api\/public\/handoff\/redeem';$/m);
  assert.ok(!/\bfetch\(/.test(mod.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')), '모듈은 넘겨받은 fetchImpl만 부른다');
  assert.ok(!/globalThis\.fetch|window\.fetch/.test(mod));
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  assert.match(app, /fetchImpl: \(url, init\) => fetch\(HANDOFF_REDEEM_URL, init\)/);
  // app.js처럼 넘기면 실제 주소는 늘 HANDOFF_REDEEM_URL
  const seen = [];
  const fakeFetch = async (url, init) => { seen.push(url); return { ok: true, status: 200, json: async () => ({ ok: true, payload: H_PAYLOAD }) }; };
  await redeemDiagnosisHandoff({ hash: '#handoff=SYNK-ABCD-EF23', fetchImpl: (url, init) => fakeFetch(HANDOFF_REDEEM_URL, init) });
  assert.deepEqual(seen, [HANDOFF_REDEEM_URL]);
});

test('8. 실제 공개사본.mjs로 /studio/fit/ 공개 사본을 임시 폴더에 만들면 오류 없이 handoff.mjs까지 실린다', async (t) => {
  const { pathToFileURL } = await import('node:url');
  const ROOT = path.resolve(HERE, '../..');
  const { 공개사본, 규칙 } = await import(pathToFileURL(path.join(ROOT, 'tools/사이트방문/공개사본.mjs')).href);
  assert.ok(규칙('/studio/fit/').필수파일.includes('handoff.mjs'));
  assert.deepEqual(규칙('/studio/fit/').허용API.HANDOFF_REDEEM_URL, { 모듈: 'handoff.mjs', 주소: 'https://workspace.synk.im/api/public/handoff/redeem' });
  fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
  const dir = fs.mkdtempSync(path.join(ROOT, '.tmp', 'studio-fit-copy-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const 출력 = path.join(dir, 'out');
  const made = 공개사본({ 원본: HERE, 기준: path.join(ROOT, 'tools/사이트방문/site-visit-scope.json'), 경로: '/studio/fit/', 출력 });
  const 화면 = path.join(made, 'studio/fit');
  for (const f of ['index.html', 'app.js', 'core.mjs', 'data.mjs', 'audit.mjs', 'handoff.mjs', 'style.css', 'core-action.mjs', 'share-card.mjs']) assert.ok(fs.existsSync(path.join(화면, f)), f);
  큰견줌(fs.readFileSync(path.join(화면, 'handoff.mjs')), fs.readFileSync(path.join(HERE, 'handoff.mjs')));
  assert.match(fs.readFileSync(path.join(화면, 'index.html'), 'utf8'), /src="\.\/app\.js\?v=6"/);
});

test('8. 캐시 일괄: index.html의 app.js · style.css는 ?v=6, app.js · core.mjs · handoff.mjs의 모듈 주소는 모두 ?v=5', () => {
  const html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  for (const m of html.matchAll(/(?:src|href)="\.\/((?:app\.js|style\.css)[^"]*)"/g)) assert.match(m[1], /\?v=6$/, m[1]);
  for (const f of ['app.js', 'core.mjs', 'handoff.mjs']) {
    const text = fs.readFileSync(path.join(HERE, f), 'utf8');
    const refs = [...text.matchAll(/from '(\.\/[^']+)'/g)].map((m) => m[1]);
    assert.ok(refs.length, f);
    for (const r of refs) assert.match(r, /\?v=5$/, `${f}: ${r}`);
  }
});

test('9. 라디오 방향키: 진단 화면처럼 초점 + 실제 선택 + aria-checked + 저장까지(넷째 칸은 화살표만으로 결과를 열지 않음)', () => {
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  const key = fitFnBody(app, 'grooveKey');
  assert.match(key, /if \(key && id\) \{\s*choose\(key, id, \{ fromArrow: true \}\);\s*document\.querySelector\(`\[data-key="\$\{CSS\.escape\(dataKey\)\}"\]`\)\?\.focus\(/);
  assert.match(key, /if \(at < 0\) at = Math\.max\(0, opts\.findIndex\(\(o\) => o\.getAttribute\('aria-checked'\) === 'true'\)\);/);
  const choose = fitFnBody(app, 'choose');
  assert.match(choose, /save\(\);\s*keepFocus\(/, '고른 값은 저장하고 다시 그려 aria-checked를 맞춘다');
  assert.match(choose, /if \(!fromArrow && state\.screen === 'pick' && !wasComplete && isComplete\(state\.pick\)\)/);
  assert.match(choose, /if \(!fromArrow && state\.screen === 'pick' && before\[key\] === id && isComplete\(before\)\) \{[\s\S]*renderResult\(true\);/);
  assert.match(app, /'aria-checked': on \? 'true' : 'false'/);
});

// ── Slice 2: 결과 카드(PNG) 모델 · 배치 · 화면 연결 ──

/** Node 시험용 글자 너비: 한글 · 전각은 글자 크기만큼, 그 밖은 0.6배(실제 글꼴보다 넉넉하게 잰다) */
const fakeMeasureAt = (font, s) => {
  const size = Number(/(\d+)px/.exec(font)[1]);
  return Array.from(String(s)).reduce((w, ch) => w + (ch.codePointAt(0) > 0x2E7F ? size : size * 0.6), 0);
};
const CARD_FORBIDDEN = /[·—–]/;
const CARD_PRIVATE_KEYS = ['email', 'mail', 'memo', 'productName', 'productText', 'pageUrl', 'marketingConsent', 'website', 'draft', 'audit', 'sourceHandoffCode', 'code'];

function everyPick() {
  const out = [];
  for (const cat of CATEGORIES.map((x) => x.id)) {
    const inds = cat === 'product' ? INDUSTRIES.map((x) => x.id) : ['etc'];
    for (const ind of inds) for (const place of PLACES.map((x) => x.id)) for (const budget of BUDGETS.map((x) => x.id)) for (const feel of FEELS.map((x) => x.id)) {
      out.push({ cat, ind, place, budget, feel });
    }
  }
  return out;
}

test('결과 카드: 80개 조합(갈래 4 × 올릴 곳 4 × 정가 있는 예산 5) 모두 유효한 모델이고 금지 문자 · 개인정보가 없다', async () => {
  const card = await import('./share-card.mjs');
  const base = new Set();
  let n = 0;
  for (const pick of everyPick()) {
    const r = resultOf(pick);
    assert.ok(r, JSON.stringify(pick));
    if (pick.budget !== 'unknown') base.add(`${pick.cat}:${pick.place}:${pick.budget}`);
    // 진단서 입력값과 이메일이 결과에 섞여 들어와도 카드 모델에는 옮기지 않는다
    const m = card.buildShareCardModel({ ...r, email: 'a@b.co', memo: memoOf(r), audit: { productName: '비밀 제품', email: 'a@b.co' } });
    assert.ok(m, JSON.stringify(pick));
    n += 1;
    assert.equal(m.width, 1080);
    assert.equal(m.height, 1350);
    assert.equal(m.fileName, 'synk-studio-fit-result.png');
    assert.equal(m.label, 'SYNK PULSE 60초 광고 진단');
    assert.equal(m.url, 'synk.im/studio/fit/');
    assert.equal(m.note, '로그인 없이 4가지 선택으로 확인한 맞춤 광고 방향');
    assert.equal(m.footLabel, '추천 구성 기준');
    assert.deepEqual(m.facts.map(([k]) => k), ['알릴 대상', '게시 채널', '예산 범위']);
    assert.ok(m.subtitle.startsWith('대안 구성 '));
    assert.ok(m.title && m.subtitle && m.footValue && m.facts.every(([, v]) => v));
    assert.ok(m.footValue.includes(r.main.price));
    assert.ok(m.subtitle.includes(r.alt.price));
    const text = JSON.stringify(m);
    assert.doesNotMatch(text, CARD_FORBIDDEN, JSON.stringify(pick));
    assert.ok(!text.includes('a@b.co') && !text.includes('비밀 제품') && !text.includes('준비 메모'), '개인 입력값 없음');
    assert.deepEqual(Object.keys(m).sort(), ['facts', 'fileName', 'footLabel', 'footValue', 'height', 'label', 'note', 'subtitle', 'title', 'url', 'width']);
    for (const k of CARD_PRIVATE_KEYS) assert.ok(!Object.hasOwn(m, k), k);
    const { ops, bottom } = card.planShareCard(m, fakeMeasureAt);
    assert.ok(bottom <= card.CONTENT_BOTTOM, `본문이 아래 구분선을 넘지 않는다: ${bottom}`);
    for (const op of ops.filter((o) => o.kind === 'text')) {
      assert.doesNotMatch(op.text, CARD_FORBIDDEN);
      assert.ok(fakeMeasureAt(op.font, op.text) <= op.box.width + 0.5, `칸 넘침: ${op.text}`);
      assert.ok(op.x >= card.CARD_PAD && op.y >= 0 && op.y < 1350);
    }
  }
  assert.equal(base.size, 80);
  assert.ok(n >= 80);
  assert.equal(card.buildShareCardModel(null), null);
  assert.equal(card.buildShareCardModel({ pick: {} }), null);
  assert.equal(card.cleanCardText('가 · 나 — 다–라'), '가, 나, 다, 라');
  assert.deepEqual(card.CARD_COLORS, { bg: '#0B0B0B', ink: '#FFFFFF', gold: '#FED027', muted: '#A8A8A8', hair: 'rgba(255,255,255,0.18)' });
});

test('결과 카드: 서버로 보내지 않고 화면은 저장 · 공유 · 실패 안내를 상태 칸으로 알리며 doCopy 꼴은 그대로다', () => {
  const src = fs.readFileSync(path.join(HERE, 'share-card.mjs'), 'utf8');
  assert.doesNotMatch(src, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage/);
  assert.match(src, /^import \{[^}]*\} from '\.\/data\.mjs\?v=5';$/m);
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  assert.match(app, /^import \{ buildShareCardModel, saveShareCard \} from '\.\/share-card\.mjs\?v=5';$/m);
  for (const s of ['결과 카드 저장하기', '광고 진단 결과 카드(PNG)를 저장했어요.', '광고 진단 결과 카드를 공유했어요.',
    '이 브라우저에서는 카드 이미지를 저장하지 못했어요. 위 준비 메모 복사를 이용해 주세요.']) assert.ok(app.includes(`'${s}'`), s);
  assert.match(app, /id: 'card-note', class: 'copy-note', role: 'status', 'aria-live': 'polite'/);
  assert.match(fitFnBody(app, 'doCopy'), /const ok = await copyText\(memoText\);\r?\n {2}if \(ok\) \{[\s\S]*\} else \{/);
  const html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  assert.match(html, /<link rel="canonical" href="https:\/\/synk\.im\/studio\/fit\/">/);
  const ld = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);
  const byType = Object.fromEntries(ld['@graph'].map((x) => [x['@type'], x]));
  assert.equal(byType.WebApplication.name, '내 가게 60초 광고 진단');
  assert.equal(byType.WebApplication.url, 'https://synk.im/studio/fit/');
  assert.equal(byType.WebApplication.inLanguage, 'ko');
  assert.equal(byType.WebApplication.isAccessibleForFree, true);
  assert.equal(byType.Service.name, 'SYNK PULSE 광고 제작');
  assert.ok(byType.Organization);
  const css = fs.readFileSync(path.join(HERE, 'style.css'), 'utf8');
  assert.match(css, /\.card-save \{[^}]*border: 1px solid #0b0b0b; border-radius: 8px;/);
  assert.match(css, /\.card-save:not\(\[aria-busy="true"\]\):hover \{ background: #FED027;/);
  assert.match(css, /\.card-save:not\(\[aria-busy="true"\]\):focus-visible \{ background: #FED027; border-color: #0b0b0b; color: #0b0b0b; \}/);
});

// 이 화면은 쓰는 글자만 남긴 글꼴로 그린다. 글을 고치고 글꼴을 다시 굽지 않으면 새 글자만 손님 기기의 글꼴로 보인다.
// WOFF2에서 글자표(cmap)만 읽는다.
function fontChars(file) {
  const b = fs.readFileSync(file);
  assert.equal(b.toString('latin1', 0, 4), 'wOF2');
  let o = 48, at = 0, cmapAt = -1;
  const num = () => { let v = 0; for (;;) { const x = b[o++]; v = v * 128 + (x & 127); if (!(x & 128)) return v; } };
  for (let i = b.readUInt16BE(12); i > 0; i--) {
    const f = b[o++], id = f & 63, ver = f >> 6;
    if (id === 63) o += 4;
    const len = num();
    if (id === 0) cmapAt = at;
    at += (id === 10 || id === 11 ? ver === 0 : ver !== 0) ? num() : len;
  }
  const c = zlib.brotliDecompressSync(b.subarray(o, o + b.readUInt32BE(20))).subarray(cmapAt);
  const out = new Set();
  for (let i = 0; i < c.readUInt16BE(2); i++) {
    const s = c.readUInt32BE(8 + i * 8), fmt = c.readUInt16BE(s);
    if (fmt === 12) for (let g = 0; g < c.readUInt32BE(s + 12); g++) {
      for (let u = c.readUInt32BE(s + 16 + g * 12); u <= c.readUInt32BE(s + 20 + g * 12); u++) out.add(u);
    } else if (fmt === 4) for (let k = 0, n = c.readUInt16BE(s + 6) / 2; k < n; k++) {
      for (let u = c.readUInt16BE(s + 16 + n * 2 + k * 2); u <= c.readUInt16BE(s + 14 + k * 2) && u !== 0xFFFF; u++) out.add(u);
    }
  }
  return out;
}

test('글꼴: 화면에 나오는 글자가 모두 이 화면의 글꼴에 들어 있다', () => {
  const read = (f) => fs.readFileSync(path.join(HERE, f), 'utf8');
  const quoted = (f) => read(f).match(/'[^'\n]*'|"[^"\n]*"|`[^`]*`/g).join('');
  const text = read('index.html').replace(/<!--[\s\S]*?-->/g, '') + ['app.js', 'core.mjs', 'data.mjs', 'audit.mjs', 'share-card.mjs'].map(quoted).join('');
  const has = fontChars(path.join(HERE, 'assets/suit-studio-fit.woff2'));
  assert.ok(has.has('기'.codePointAt(0)) && !has.has('뷁'.codePointAt(0)));
  const lack = [...new Set(text)].filter((c) => c >= ' ' && !has.has(c.codePointAt(0)));
  assert.deepEqual(lack, [], '글꼴에 없는 글자가 있다. python -X utf8 experiences/studio-fit/qa/build-font.py로 다시 굽는다');
});
