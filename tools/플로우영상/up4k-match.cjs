'use strict';
// Flow 4K 업스케일 공용 규칙(2026-12-09 Claude) — tools/플로우영상.js(CommonJS) · tools/플로우영상/up4k.mjs(ESM dynamic import) · tests/플로우영상.test.js가 같이 쓴다.
// 브라우저 · 파일 없이 도는 순수 함수만 둔다: 다운로드 메뉴에서 4K 업스케일 항목 하나 고르기, 받은 파일 해상도 검사, 페이지 글의 오류 신호 읽기, 4K 요청의 답에서 거절 읽기,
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

/** 「4K 업스케일」을 누를 때 나가는 요청(batchexecute, rpcids에 p0UkFb)의 주소인가 */
function isUpscaleRequestUrl(url) {
  const s = String(url || '');
  const m = /\/batchexecute\?/.test(s) && s.match(/[?&]rpcids=([^&#]*)/);
  return Boolean(m) && m[1].split(/,|%2C/i).includes('p0UkFb');
}

/** 그 요청의 답에서 거절을 읽는다 → { kind, code, text } 또는 null(받아들임 · 모르는 답).
 *  Flow는 거절해도 화면에 아무 말을 띄우지 않고 HTTP 200 답 안에만 적는다(12-22 · 12-23 실측). 답은 JSON 줄이 이어진 글이고, 호출 하나의 답은
 *  ["wrb.fr","<이름>",<결과 또는 null>,null,null,<오류 또는 null>,…]이다. 4K 호출의 답이 모두 결과 없이 PUBLIC_ERROR_…를 달고 있을 때만 거절로 읽는다.
 *  읽는 까닭은 360초를 다 기다리지 않으려는 것뿐이다. 거절로 읽어도 접수 잠금은 그대로 두니, 잘못 읽어도 같은 카드를 두 번 누르지 않는다 */
function upscaleRefusal(body) {
  const 답들 = [];
  for (const line of String(body || '').split(/\r?\n/)) {
    if (!line.startsWith('[')) continue;
    let 줄 = null;
    try { 줄 = JSON.parse(line); } catch { return null; }
    답들.push(...줄.filter((r) => Array.isArray(r) && r[0] === 'wrb.fr' && r[1] === 'p0UkFb'));
  }
  const 코드들 = 답들.map((r) => (r[2] == null ? JSON.stringify(r[5] || null).match(/"PUBLIC_ERROR_[A-Z0-9_]+"/g) : null));
  if (!코드들.length || 코드들.some((c) => !c)) return null;
  const 모두 = 코드들.flat().map((c) => c.slice(1, -1));
  const code = 모두.find((c) => /UNUSUAL_ACTIVITY/.test(c)) || 모두[0];
  if (/UNUSUAL_ACTIVITY/.test(code)) return { kind: 'abnormal', code, text: `비정상적인 활동 — 구글이 4K 요청을 거절함(${code})` };
  return { kind: 'upscaleError', code, text: `업스케일 요청 실패 — 구글이 거절함(${code})` };
}

/** 4K 실행이 계정 기록에 끝내 못 적은 마지막 줄 하나를 두는 곁 파일의 이름. 막혔는지 볼 때는 기록과 함께 읽는다(blockedToday) */
const sideLog = (기록, 계정) => `${기록}.${String(계정 || '').replace(/[^A-Za-z0-9_-]/g, '_')}.4k`;

const 사케칸 = ['사케막힘', '사케누름', '사케받음', '사케안누름'];
/** 그 줄을 적은 때. 적은때는 12-24부터 적으니, 그 앞의 줄은 적힌 일의 때로 본다 */
const 적은때 = (r) => [r.적은때, ...사케칸.map((k) => r[k])].find(Number.isFinite);

/** 계정 기록(flow_계정.json.jsonl) 글과 곁 파일 글에서 그 계정의 마지막 4K 줄이 오늘(KST)의 막힘이면 { 때, 까닭 }, 아니면 null. 앞의 줄은 보지 않는다.
 *  한 글 안에서는 뒤에 있는 줄이, 두 글 사이에서는 나중에 적은 줄이 마지막이다. 그래서 곁 파일을 못 지워 옛 줄이 남아도 그 뒤에 기록에 적은 줄을 뒤집지 않는다.
 *  줄은 up4k.mjs만, 계정 크레딧 잠금을 쥔 채로 덧붙인다: 사케누름(4K를 누르러 Flow를 열기 앞) · 사케막힘(누른 뒤 못 받음 · 계정 경고) · 사케받음(값을 치르고 받음) · 사케안누름(적어 두고 못 눌렀거나, 눌렀지만 요청이 나가지 않음).
 *  메일 해시가 지금 메일의 것과 같은 줄만 본다 — 계정 이름에 이은 메일을 바꾸면 옛 메일의 막힘은 새 메일의 것이 아니다.
 *  깨진 줄이 있으면 그것이 막힘이었는지 알 수 없어 던진다. 까닭 글에 그 줄을 싣지 않는다 — 「비정상…」이라는 말이 들어 있으면 부르는 쪽이 새 경고로 읽는다.
 *  inLock은 그 잠금을 쥔 up4k.mjs만 참으로 준다: 결과 없이 남은 누름은 앞 실행이 중간에 끊겼거나 결과를 못 적은 것이다. 화면에서 경고를 봤는지 알 수 없으니 막힘으로 본다. 잠금 밖에서는 지금 누르고 기다리는 중일 수 있어 막힘으로 보지 않는다 */
function blockedToday(글들, account, emailHash, { now = Date.now(), inLock = false } = {}) {
  const 날 = (t) => Math.floor((t + 9 * 3600_000) / 86_400_000);
  let 끝 = null;
  for (const 글 of [].concat(글들)) {
    let 줄 = null;
    for (const line of String(글 || '').replace(/^\uFEFF/, '').split(/\r?\n/)) {
      if (!line.trim()) continue;
      let r = null;
      try { r = JSON.parse(line); } catch { throw new Error('멈춤 — 계정 기록에 깨진 줄이 있어 오늘 막혔는지 모름'); }
      if (r && r.계정 === account && r.메일해시 === emailHash && 사케칸.some((k) => Number.isFinite(r[k]))) 줄 = r;
    }
    if (줄 && (!끝 || 적은때(줄) >= 적은때(끝))) 끝 = 줄;
  }
  if (!끝) return null;
  const 막힘 = Number.isFinite(끝.사케막힘) ? { 때: 끝.사케막힘, 까닭: String(끝.사케까닭 || '') }
    : inLock && Number.isFinite(끝.사케누름) ? { 때: 끝.사케누름, 까닭: '앞 실행이 결과를 못 남김' } : null;
  return 막힘 && 날(막힘.때) === 날(now) ? 막힘 : null;
}

module.exports = {
  MAX_4K_COST, MIN_4K_SHORT_SIDE, MIN_4K_LONG_SIDE,
  pick4kMenuItem, isValid4kDims, hasUpscaleErrorText, matchesExpected4kDownloadName, editIdFromUrl, isUpscaleRequestUrl, upscaleRefusal,
  blockedToday, sideLog,
};
