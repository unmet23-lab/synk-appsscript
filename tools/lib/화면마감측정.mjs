/* 화면 마감 측정 — 브라우저에서 잰 값으로 줄 맞춤 · 흐름 결함을 가르는 순수 계산(2026-12-06).
 *
 * 왜: 화면 시안의 마감(나란한 글 상자의 윗선 · 간격, 같은 요소의 모서리 · 여백)을 Claude 기억의 점검 목록으로 눈으로만 봤다
 *   (회고 장부 「기획이 장으로 올릴 것」 17행 — 11-21 홈 소개 구역 간격, 11-30 앱 화면 마감 지적). 그리고 화면 검수는 정지 화면만 봐서
 *   눌러도 아무 일이 없는 단추, 덜 만든 채 열리는 자리, 장면이 바뀌는 순간 겹쳐 스치는 글을 못 봤다(같은 장부 24행).
 * 브라우저를 부르는 쪽은 tools/화면마감검사.mjs다. 여기는 숫자만 받아 판정하므로 브라우저 없이 단위 시험한다.
 *
 * 걸림 한 줄 꼴: { 종류, 등급: '결함' | '참고', 글, 요소: [선택자…], 값: {…} }. 결함이 하나라도 있으면 검사 도구가 끝 코드 1로 끝난다.
 */

export const 기본옵션 = Object.freeze({
  윗선허용: 2,        // px — 같은 행의 윗선 차이
  간격허용: 4,        // px — 같은 행 세 개 이상의 가로 간격(최대 − 최소)
  모서리허용: 1,      // px — 같은 무리의 border-radius 차이
  여백허용: 4,        // px — 한 상자의 좌우 여백 차이(참고)
  넘침허용: 1,        // px — 문서 폭 − 화면 폭
  잘림허용: 2,        // px — overflow:hidden 요소의 scroll − client
  겹침최소면적: 24,   // px² — 이보다 작은 교차는 경계 맞닿음으로 본다
  겹침비율: 0.2,      // 작은 쪽 넓이에 대한 교차 넓이의 비율
});

// 덜 만든 채 드러난 글 — 화면에 보이는 글에서 찾는다(브라우저 쪽도 이 식을 받아 쓴다).
export const 미완성식원문 = String.raw`\bTODO\b|\bFIXME\b|준비\s*중|coming\s+soon|\bundefined\b|\bNaN\b|\[object Object\]`;
export const 미완성식 = new RegExp(미완성식원문, 'i');

const 수 = (v, 기본 = 0) => (Number.isFinite(Number(v)) ? Number(v) : 기본);
const 둘째자리 = (v) => Math.round(v * 100) / 100;
const 퍼짐 = (xs) => (xs.length ? Math.max(...xs) - Math.min(...xs) : 0);
const 이름 = (e) => e?.sel || e?.id || '?';

/** 두 상자의 세로 겹침이 작은 쪽 높이의 절반 이상인가 — 같은 행으로 본다. */
function 같은행(a, b) {
  const 겹 = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return 겹 >= 0.5 * Math.min(a.h, b.h);
}
const 가로겹침 = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1;

/** 한 부모 아래 형제 상자들을 행으로 나눈다 — 세로로 같은 높이대이고 서로 가로로 겹치지 않는 것끼리. */
export function 행나누기(형제들) {
  const 행들 = [];
  for (const e of [...형제들].sort((a, b) => a.box.x - b.box.x || a.box.y - b.box.y)) {
    const 자리 = 행들.find((행) => 같은행(행[0].box, e.box) && 행.every((x) => !가로겹침(x.box, e.box)));
    if (자리) 자리.push(e); else 행들.push([e]);
  }
  return 행들.filter((행) => 행.length >= 2).map((행) => 행.sort((a, b) => a.box.x - b.box.x));
}

/**
 * 줄 맞춤 마감 판정.
 * 측정값: { viewport: { width, height }, docScrollWidth, 요소: [{ id, sel, 태그, 부모, 그룹, box: { x, y, w, h }, radius, padL, padR, 상자, overflowHidden, 말줄임, scrollW, clientW, scrollH, clientH }] }
 *   - 부모: 같은 부모의 형제끼리 행을 짓는다. 그룹: 같은 꼴(태그 + 클래스) 무리 — 모서리를 견준다.
 *   - radius: 네 모서리 가운데 가장 큰 값(px). 상자: 배경 · 테두리 · 그림자가 있어 여백이 눈에 보이는 요소.
 *   - 말줄임: text-overflow: ellipsis · line-clamp처럼 일부러 자른 글(잘림은 참고로만).
 */
export function 줄맞춤판정(측정값, 옵션 = {}) {
  const o = { ...기본옵션, ...옵션 };
  const 요소 = Array.isArray(측정값?.요소) ? 측정값.요소.filter((e) => e && e.box && e.box.w > 0 && e.box.h > 0) : [];
  const 걸림 = [];

  // 가로 넘침
  const 화면폭 = 수(측정값?.viewport?.width);
  const 문서폭 = 수(측정값?.docScrollWidth);
  if (화면폭 > 0 && 문서폭 > 화면폭 + o.넘침허용) {
    걸림.push({ 종류: '넘침', 등급: '결함', 글: `문서 폭 ${문서폭}px가 화면 폭 ${화면폭}px보다 넓어 옆으로 밀린다`, 요소: (측정값.넘친요소 || []).slice(0, 5), 값: { 문서폭, 화면폭 } });
  }

  // 같은 행 — 윗선 · 간격
  const 부모별 = new Map();
  for (const e of 요소) {
    if (e.부모 == null) continue;
    if (!부모별.has(e.부모)) 부모별.set(e.부모, []);
    부모별.get(e.부모).push(e);
  }
  for (const 형제들 of 부모별.values()) {
    if (형제들.length < 2) continue;
    for (const 행 of 행나누기(형제들)) {
      const 위 = 행.map((e) => e.box.y), 가운데 = 행.map((e) => e.box.y + e.box.h / 2), 아래 = 행.map((e) => e.box.y + e.box.h);
      const 위퍼짐 = 퍼짐(위);
      // 가운데나 아랫선으로 일부러 맞춘 행(높이가 다른 머리글과 단추)은 윗선을 따지지 않는다
      if (위퍼짐 > o.윗선허용 && 퍼짐(가운데) > o.윗선허용 && 퍼짐(아래) > o.윗선허용) {
        const 기준 = 중앙값(위);
        const 튄것 = 행.filter((e) => Math.abs(e.box.y - 기준) > o.윗선허용);
        걸림.push({ 종류: '윗선', 등급: '결함', 글: `같은 행 ${행.length}개의 윗선이 ${둘째자리(위퍼짐)}px 어긋난다(허용 ${o.윗선허용}px) — ${튄것.map(이름).join(', ')}`,
          요소: 행.map(이름), 값: { 윗선들: 위.map(둘째자리), 어긋남: 둘째자리(위퍼짐) } });
      }
      // 간격은 같은 꼴(같은 무리 · 같은 태그)끼리만 — 머리글의 상표 · 메뉴 · 단추처럼 꼴이 다른 형제는 일부러 벌린다(space-between · margin auto)
      const 꼴들 = new Set(행.map((e) => e.그룹 ?? e.태그 ?? null));
      if (행.length >= 3 && 꼴들.size === 1) {
        const 간격 = 행.slice(1).map((e, i) => e.box.x - (행[i].box.x + 행[i].box.w));
        if (간격.every((g) => g >= -1)) {
          const 간격퍼짐 = 퍼짐(간격);
          if (간격퍼짐 > o.간격허용) {
            걸림.push({ 종류: '간격', 등급: '결함', 글: `같은 행 ${행.length}개의 가로 간격이 ${간격.map((g) => `${둘째자리(g)}px`).join(' · ')}로 ${둘째자리(간격퍼짐)}px 차이 난다(허용 ${o.간격허용}px)`,
              요소: 행.map(이름), 값: { 간격들: 간격.map(둘째자리), 편차: 둘째자리(간격퍼짐) } });
          }
        }
      }
    }
  }

  // 같은 무리의 모서리 반경
  const 그룹별 = new Map();
  for (const e of 요소) {
    if (!e.그룹 || !(수(e.radius) > 0)) continue;
    if (!그룹별.has(e.그룹)) 그룹별.set(e.그룹, []);
    그룹별.get(e.그룹).push(e);
  }
  for (const [그룹, 무리] of 그룹별) {
    if (무리.length < 2) continue;
    const 반경들 = 무리.map((e) => 수(e.radius));
    if (퍼짐(반경들) <= o.모서리허용) continue;
    const 셈 = new Map();
    for (const r of 반경들) 셈.set(r, (셈.get(r) || 0) + 1);
    const 많은 = [...셈].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
    const 다른 = 무리.filter((e) => Math.abs(수(e.radius) - 많은) > o.모서리허용);
    걸림.push({ 종류: '모서리', 등급: '결함', 글: `같은 무리(${그룹}) ${무리.length}개 가운데 ${다른.length}개의 모서리가 다르다 — 대부분 ${많은}px인데 ${다른.map((e) => `${이름(e)} ${수(e.radius)}px`).join(', ')}`,
      요소: 다른.map(이름), 값: { 그룹, 대부분: 많은, 반경들: [...셈.keys()].sort((a, b) => a - b) } });
  }

  // 한 상자의 좌우 여백 비대칭(참고)
  for (const e of 요소) {
    if (!e.상자) continue;
    const L = 수(e.padL), R = 수(e.padR);
    if (L + R <= 0 || Math.abs(L - R) <= o.여백허용) continue;
    걸림.push({ 종류: '여백', 등급: '참고', 글: `${이름(e)}의 좌우 여백이 ${L}px · ${R}px로 다르다(허용 ${o.여백허용}px) — 일부러가 아니면 맞춘다`, 요소: [이름(e)], 값: { 왼쪽: L, 오른쪽: R } });
  }

  // 글자 잘림
  for (const e of 요소) {
    if (!e.overflowHidden) continue;
    const 가로 = 수(e.scrollW) - 수(e.clientW), 세로 = 수(e.scrollH) - 수(e.clientH);
    if (가로 <= o.잘림허용 && 세로 <= o.잘림허용) continue;
    걸림.push({ 종류: '잘림', 등급: e.말줄임 ? '참고' : '결함',
      글: `${이름(e)}의 내용이 ${가로 > o.잘림허용 ? `가로 ${둘째자리(가로)}px` : ''}${가로 > o.잘림허용 && 세로 > o.잘림허용 ? ' · ' : ''}${세로 > o.잘림허용 ? `세로 ${둘째자리(세로)}px` : ''} 잘려 숨는다${e.말줄임 ? '(말줄임으로 일부러 자른 글)' : ''}`,
      요소: [이름(e)], 값: { scrollW: 수(e.scrollW), clientW: 수(e.clientW), scrollH: 수(e.scrollH), clientH: 수(e.clientH) } });
  }
  return 걸림;
}

function 중앙값(xs) {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
}

/* ── 흐름 ──────────────────────────────────────────────────────────── */

// 스냅샷에서 견줄 칸 — 주소 · DOM 짜임(태그 · 클래스 · 보임) · 보이는 글 · ARIA 상태(선택 · 펼침 · 눌림 · open · 체크) · 떠 있는 대화상자 수 · 스크롤
export const 변화칸 = ['url', '구조', '글', '아리아', '모달', '스크롤'];

/**
 * 누른 뒤 무엇이 바뀌었나. 전 = 누르기 직전 스냅샷, 후들 = [{ ms, …스냅샷 }](50 · 150 · 350ms).
 * 곁: { 이동(다른 문서로 감) · 대화창(alert · confirm) · 새창(팝업) } — 하나라도 있으면 반응이다(스냅샷을 못 읽는 때).
 * → { 반응, 바뀐것: [{ ms, 칸 }], 첫반응ms }
 */
export function 클릭변화판정(전, 후들, 곁 = {}) {
  const 바뀐것 = [];
  for (const 칸 of ['이동', '대화창', '새창']) if (곁[칸]) 바뀐것.push({ ms: null, 칸 });
  for (const 후 of Array.isArray(후들) ? 후들 : []) {
    if (!후 || !전) continue;
    for (const 칸 of 변화칸) {
      if (!(칸 in 전) && !(칸 in 후)) continue;
      if (JSON.stringify(전[칸]) !== JSON.stringify(후[칸])) 바뀐것.push({ ms: 후.ms ?? null, 칸 });
    }
  }
  const 시점들 = 바뀐것.map((x) => x.ms).filter(Number.isFinite);
  return { 반응: 바뀐것.length > 0, 바뀐것, 첫반응ms: 시점들.length ? Math.min(...시점들) : null };
}

/**
 * 순간 겹침 — 서로 조상 · 자손이 아닌 두 가시 글 · 대화형 요소의 상자가 유의미하게 겹치나.
 * 요소박스들: [{ id, sel, 조상: [id…], box: { x, y, w, h }, 오버레이, 글 }]. 오버레이(고정 · 끈끈한 자리, 대화상자, data-겹침허용)는 뺀다.
 * 유의미: 교차 넓이 ≥ 겹침최소면적이고, 작은 쪽 넓이의 겹침비율 이상.
 */
export function 겹침탐지(요소박스들, 옵션 = {}) {
  const o = { ...기본옵션, ...옵션 };
  const 들 = (Array.isArray(요소박스들) ? 요소박스들 : []).filter((e) => e && !e.오버레이 && e.box && e.box.w > 0 && e.box.h > 0);
  const 조상표 = new Map(들.map((e) => [e.id, new Set(e.조상 || [])]));
  const 겹침 = [];
  for (let i = 0; i < 들.length; i += 1) {
    for (let j = i + 1; j < 들.length; j += 1) {
      const a = 들[i], b = 들[j];
      if (조상표.get(a.id).has(b.id) || 조상표.get(b.id).has(a.id)) continue;
      const w = Math.min(a.box.x + a.box.w, b.box.x + b.box.w) - Math.max(a.box.x, b.box.x);
      const h = Math.min(a.box.y + a.box.h, b.box.y + b.box.h) - Math.max(a.box.y, b.box.y);
      if (w <= 0 || h <= 0) continue;
      const 면적 = w * h, 작은 = Math.min(a.box.w * a.box.h, b.box.w * b.box.h);
      if (면적 < o.겹침최소면적 || 면적 < o.겹침비율 * 작은) continue;
      겹침.push({ 가: 이름(a), 나: 이름(b), 가글: a.글 || '', 나글: b.글 || '', 면적: Math.round(면적), 비율: 둘째자리(면적 / 작은) });
    }
  }
  return 겹침;
}

/** 겹침 한 쌍의 열쇠 — 순서와 상관없이 같다(누르기 전부터 겹쳐 있던 쌍을 거른다). */
export const 겹침열쇠 = (x) => [x.가, x.나].sort().join(' ⟷ ');

/**
 * 덜 만든 자리 — 보이는 글 줄에서 미완성 글(TODO · FIXME · 준비 중 · coming soon · undefined · NaN)을, 그림에서 깨진 것(naturalWidth 0)을 찾는다.
 * 입력: { 글들: [문자열…], 그림들: [{ sel, src, complete, naturalWidth }] } → 걸림 목록.
 */
export function 미완성판정({ 글들 = [], 그림들 = [] } = {}) {
  const 걸림 = [];
  const 본 = new Set();
  for (const 줄 of 글들) {
    const t = String(줄 || '').replace(/\s+/g, ' ').trim();
    const m = 미완성식.exec(t);
    if (!m || 본.has(t)) continue;
    본.add(t);
    걸림.push({ 종류: '미완성', 등급: '결함', 글: `덜 만든 글이 화면에 보인다(「${m[0]}」): ${t.length > 80 ? `${t.slice(0, 79)}…` : t}`, 요소: [], 값: { 낱말: m[0], 줄: t.slice(0, 200) } });
  }
  for (const g of 그림들) {
    if (!g || !g.complete || 수(g.naturalWidth) !== 0) continue;
    걸림.push({ 종류: '깨진그림', 등급: '결함', 글: `그림이 깨져 안 보인다: ${이름(g)}${g.src ? ` (${String(g.src).slice(0, 120)})` : ''}`, 요소: [이름(g)], 값: { src: g.src || '' } });
  }
  return 걸림;
}

/* ── 누를 것 고르기 ────────────────────────────────────────────────── */

export const 위험식 = /삭제|지우기|제거|탈퇴|결제|구매|주문|송금|이체|환불|해지|로그아웃|초기화|\bdelete\b|\bremove\b|\bdestroy\b|\bpay(?:ment)?\b|\bcheckout\b|\bpurchase\b|\bbuy\b|\blog\s*out\b|\bsign\s*out\b|\bunsubscribe\b|\breset\b/i;

/**
 * 누를 후보를 거른다. 후보: { 글, href, 대상창 } · 시작주소: 검사하는 페이지 주소.
 * → null(눌러도 된다) 또는 뺀 까닭. 다른 출처 링크 · mailto · tel · javascript 아닌 다른 길 · 위험 낱말은 누르지 않는다.
 */
export function 누름제외까닭(후보, 시작주소) {
  const 글 = String(후보?.글 || '');
  if (위험식.test(글)) return `위험 낱말(${위험식.exec(글)[0]})`;
  const href = 후보?.href;
  if (href) {
    if (/^\s*(mailto|tel|sms):/i.test(href)) return `${/^\s*(\w+):/.exec(href)[1]} 링크`;
    let 주소 = null;
    try { 주소 = new URL(href, 시작주소); } catch { return '읽을 수 없는 주소'; }
    if (/^https?:$/.test(주소.protocol)) {
      let 시작 = null;
      try { 시작 = new URL(시작주소); } catch { /* 없음 */ }
      if (시작 && 주소.origin !== 시작.origin) return `다른 출처 링크(${주소.origin})`;
    } else if (주소.protocol !== 'javascript:') return `${주소.protocol.replace(':', '')} 링크`;
    if (/\.(zip|pdf|exe|dmg|apk|mp4|mov)(?:[?#]|$)/i.test(주소.pathname)) return '내려받기 링크';
  }
  return null;
}

/** 걸림 목록에서 끝 코드 — 결함이 있으면 1, 없으면 0. */
export const 끝코드 = (걸림들) => (걸림들.some((x) => x.등급 === '결함') ? 1 : 0);
