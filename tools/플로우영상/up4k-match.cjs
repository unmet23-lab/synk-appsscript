'use strict';
// Flow 4K 업스케일 공용 규칙(2026-12-09 Claude) — tools/플로우영상.js(CommonJS) · tools/플로우영상/up4k.mjs(ESM dynamic import) · tests/플로우영상.test.js가 같이 쓴다.
// 브라우저 · 파일 없이 도는 순수 함수만 둔다: 다운로드 메뉴에서 4K 업스케일 항목 하나 고르기, 받은 파일 해상도 검사, 페이지 글의 오류 신호 읽기,
// 다운로드 폴더 파일 이름이 이 판의 4K인지 보기, 상세 주소에서 카드 id 뽑기.
// 「크레딧 추가」 · 업그레이드 · 구독 · 요금제 · 결제 · 구매 · 충전 항목은 4K 글이 있어도 고르지 않는다(tools/플로우영상/lib.mjs 머리의 금지 조항).

const MAX_4K_COST = 50;
const MIN_4K_SHORT_SIDE = 2160;
const MIN_4K_LONG_SIDE = 3840;

const 정규 = (s) => String(s || '').replace(/\s+/g, ' ').trim();
// 결제 · 구매 · 통화 기호 낱말(GPT 6.2 Sol GA11 · r3 GA12) — 4K 글과 값이 함께 있어도 이런 항목은 누르지 않는다
const 결제항목 = /크레딧\s*추가|업그레이드|구독|요금제|결제|구매|충전|upgrade|subscribe|billing|purchase|\bbuy\b|\bpay\b|[$€£¥₩]|\b(?:usd|krw|eur|gbp|jpy)\b|\d+\s*원|달러/i;
// 값 글: 「크레딧 · credits」 바로 앞의 빈칸 없는 토큰 전체(안쪽 빈칸 천 단위 「1 050」까지)를 통째로 잡는다(GPT 6.2 Sol r2 GA12).
// 「1’050」 · 「1'050」 · 「1_050」처럼 낯선 구분자가 끼어도 끝자리 「050」만 따로 읽히지 않는다
const 값글 = /([^\s·•|/()[\]]*\d[^\s·•|/()[\]]*(?:[\s  ]+\d+)*)\s*(?:크레딧|credits?)/gi;
// 받아 주는 값 꼴은 「0」 · 「50」 · 「1,050」(쉼표 세 자리 묶음)뿐이다. 「050」처럼 0으로 시작하는 값은 잘린 조각일 수 있어 받지 않는다
const 표준값 = /^(?:0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)$/;

/** 값 토큰 하나 → { cost } 또는 { 비표준: true, 큰값 }. 표준 꼴이 아니면 값으로 치지 않는다(상한 비교에 쓰지 않음).
 *  앞글자: 토큰 바로 앞 글자 — 빈칸 · 여는 괄호 · 글 처음이 아니면(「1·050」의 「·」처럼 숫자에 붙은 구분자) 잘린 조각으로 보고 비표준 */
function 값읽기(raw, 앞글자 = '') {
  const s = String(raw || '');
  const 붙음 = !!앞글자 && !/[\s([]/.test(앞글자);
  if (!붙음 && 표준값.test(s)) return { cost: Number(s.replace(/,/g, '')) };
  const 숫자만 = Number(s.replace(/[^\d]/g, ''));
  return { 비표준: true, 큰값: Number.isFinite(숫자만) ? 숫자만 : NaN };
}

/** [role=menuitem] 글 목록에서 4K 업스케일 항목을 하나로 좁힌다.
 *  가격이 maxCost 이하로 적힌 항목, 또는 가격 없이 「업스케일링됨」(이미 업스케일한 무료 재다운로드)인 항목만 후보다.
 *  한 항목에 값이 둘 이상 적혔거나 값을 못 읽으면 후보에서 뺀다.
 *  후보가 정확히 하나일 때만 { ok: true, index, text, cost, alreadyUpscaled }, 아니면 { ok: false, reason, menu } */
function pick4kMenuItem(menuTexts, maxCost = MAX_4K_COST) {
  const menu = (Array.isArray(menuTexts) ? menuTexts : []).map(정규);
  const 후보 = [];
  const tooExpensive = [];
  const 모호 = [];
  menu.forEach((t, index) => {
    if (!/\b4k\b/i.test(t)) return;
    if (!/업스케일|upscal/i.test(t)) return;
    if (/원본|original/i.test(t)) return; // 외부 업로드에 뜨는 「4K 원본 크기」
    if (결제항목.test(t)) return;
    const ms = [...t.matchAll(값글)];
    if (ms.length > 1) { 모호.push(t); return; }
    if (ms.length === 1) {
      const tail = t.slice(ms[0].index + ms[0][0].length);
      if (/^\s*(?:\/|per\b|초당|마다)/i.test(tail)) { 모호.push(t); return; }
      const v = 값읽기(ms[0][1], ms[0].index > 0 ? t[ms[0].index - 1] : '');
      if (v.비표준) {
        // 낯선 구분자 값은 어떤 경우에도 고르지 않는다 — 숫자만 이어 붙여 상한을 넘으면 「넘음」, 아니면 「모호」로 알린다
        if (Number.isFinite(v.큰값) && v.큰값 > maxCost) tooExpensive.push(t); else 모호.push(t);
        return;
      }
      const cost = v.cost;
      if (Number.isFinite(cost) && cost >= 0 && cost <= maxCost) 후보.push({ index, text: t, cost, alreadyUpscaled: false });
      else if (Number.isFinite(cost)) tooExpensive.push(t);
      else 모호.push(t);
      return;
    }
    if (/업스케일링됨|upscaled/i.test(t)) 후보.push({ index, text: t, cost: 0, alreadyUpscaled: true });
  });
  if (후보.length === 1) return { ok: true, ...후보[0] };
  let reason;
  if (후보.length > 1) reason = `4K 업스케일 항목이 ${후보.length}개 — 하나로 못 좁힘`;
  else if (모호.length) reason = `4K 업스케일 값을 하나로 못 읽음(${모호.join(' | ')})`;
  else if (tooExpensive.length) reason = `4K 업스케일 값이 상한 ${maxCost}크레딧을 넘음(${tooExpensive.join(' | ')})`;
  else reason = '4K 업스케일 항목(값 적힘 또는 업스케일링됨)이 없음';
  return { ok: false, reason, menu };
}

/** 받은 파일이 4K 세로(2160 × 3840 이상 · 9:16, 비율 오차 0.002 안)인가. 가로형 3840×2160은 아니다 */
function isValid4kDims(w, h) {
  return Number.isFinite(w) && Number.isFinite(h)
    && w >= MIN_4K_SHORT_SIDE && h >= MIN_4K_LONG_SIDE && Math.abs(w / h - 9 / 16) <= 0.002;
}

/** 다운로드 폴더의 파일 이름이 이 판의 Flow 4K 파일 꼴인가 — 「<제목>_<해시>_4K.mp4」(겹치면 「 (1).mp4」).
 *  「_4K」 표식이 없는 mp4는 늘 아니다.
 *  downloadName(이 판 720p를 받을 때 Flow가 준 이름, 예: 「Mongle_squashes_flat_at_table_39d22114.mp4」)을 주면
 *  「_4K」 앞 밑이름이 그 이름(확장자 · 겹침 꼬리 「 (1)」 뺌)과 글자 하나까지 같아야 한다 — 같은 제목에 해시만 다른 파일은 거절(GPT 6.2 Sol r2 GA3).
 *  downloadName이 없으면 제목(titles[0])을 글자 · 숫자만 남겨 4자 이상일 때 이름에 그 글이 들어 있어야 한다 */
function matchesExpected4kDownloadName(fileName, titles = [], downloadName = null) {
  const name = String(fileName || '').split(/[\\/]/).pop();
  if (!/_4k(?:\s*\(\d+\))?\.mp4$/i.test(name)) return false;
  if (typeof downloadName === 'string' && downloadName.trim()) {
    const actualBase = name.replace(/_4k(?:\s*\(\d+\))?\.mp4$/i, '').toLowerCase();
    const expectedBase = String(downloadName).split(/[\\/]/).pop().replace(/\.mp4$/i, '').replace(/\s*\(\d+\)$/, '').toLowerCase();
    return expectedBase.length > 0 && actualBase === expectedBase;
  }
  const list = (Array.isArray(titles) ? titles : []).filter((t) => typeof t === 'string' && t.trim());
  if (list.length) {
    const stem = String(list[0] || '').toLowerCase().replace(/[^a-z0-9가-힣]+/g, '');
    if (stem.length >= 4) {
      const normName = name.toLowerCase().replace(/[^a-z0-9가-힣]+/g, '');
      if (!normName.includes(stem)) return false;
    }
  }
  return true;
}

/** 상세 주소(…/project/<프로젝트 id>/edit/<카드 id>)에서 카드 id만. 프로젝트 id를 집으면 한 프로젝트의 모든 카드가 같은 잠금을 써서 안 된다 */
function editIdFromUrl(url) {
  const m = String(url || '').match(/\/edit\/([A-Za-z0-9_-]{8,})(?=[/?#]|$)/);
  return m ? m[1] : null;
}

/** 페이지 본문 · 토스트 글에서 업스케일을 멈춰야 할 신호 */
function hasUpscaleErrorText(text) {
  const t = String(text || '');
  if (/비정상적인 활동/.test(t)) return { kind: 'abnormal', text: t };
  if (/크레딧 추가/.test(t)) return { kind: 'creditBand', text: t };
  if (/업스케일.*실패|동영상을 다운로드할 수 없|다운로드에 실패|failed to upscale|upscal(?:e|ing) failed/i.test(t)) return { kind: 'upscaleError', text: t };
  return null;
}

module.exports = {
  MAX_4K_COST, MIN_4K_SHORT_SIDE, MIN_4K_LONG_SIDE,
  pick4kMenuItem, isValid4kDims, hasUpscaleErrorText, matchesExpected4kDownloadName, editIdFromUrl,
};
