'use strict';

// 공개 빌더가 사이트맵과 실제 스크립트를 대조해 만든 목록만 승인한다.
// 설문 응답에서 본 경로는 공개 목록을 넓히는 근거로 쓰지 않는다.
const 주소 = 'https://synk.im/site-visit-scope.json';
const 행동화면 = Object.keys(require('./핵심행동목록.json'));
function 공개경로(p) {
  if (typeof p !== 'string' || p.length > 80) return false;
  if (/^\/(?:[a-z0-9_-]+\/)*$/.test(p)) return true;
  // 방문 코드는 index.html을 폴더 주소로 보내고 독립 HTML은 원래 경로로 보낸다.
  return !p.endsWith('/index.html') && /^\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.html?$/.test(p);
}

function 범위검사(j) {
  if (j?.version !== 1 || !Array.isArray(j.measured) || !j.measured.includes('/') || !Array.isArray(j.excluded)) throw new Error('목록 형식');
  const retiredMeasured = j.retiredMeasured ?? [];
  if (!Array.isArray(retiredMeasured)) throw new Error('퇴역 목록 형식');
  const 전체 = [...j.measured, ...j.excluded];
  const 퇴역 = retiredMeasured.map(x => x?.path);
  if (전체.length + 퇴역.length > 2000 || 전체.length !== new Set(전체).size || 퇴역.length !== new Set(퇴역).size ||
      퇴역.some(p => j.measured.includes(p)) || retiredMeasured.some(x => typeof x?.until !== 'string' ||
        !Number.isFinite(Date.parse(x.until)) || new Date(x.until).toISOString() !== x.until) ||
      [...전체, ...퇴역].some(p => !공개경로(p))) throw new Error('경로 형식 또는 중복');
  return { version: 1, measured: [...j.measured], excluded: [...j.excluded], retiredMeasured: retiredMeasured.map(({path, until}) => ({path, until})) };
}

// 공개할 화면의 사본과 함께 내보낼 목록. 현재 공개본의 부가 필드와 과거 마감도 보존한다.
function 공개사본범위(기준, 쪽) {
  const 범위 = 범위검사(기준);
  if (!행동화면.includes(쪽)) throw new Error('행동을 등록한 화면만 공개 사본을 만들 수 있습니다.');
  if (범위.excluded.includes(쪽) || 범위.retiredMeasured.some(행 => 행.path === 쪽)) {
    throw new Error('이 화면은 공개 기준에서 제외 또는 퇴역했습니다. 현재 측정 정책을 확인하세요.');
  }
  if (범위.measured.includes(쪽)) return 기준;
  const 후보 = { ...기준, measured: [...기준.measured, 쪽] };
  범위검사(후보);
  return 후보;
}

// 마감 없는 퇴역 경로를 보존한 이전 캐시가 있다면 그 때까지의 기록만 인정한다.
// 라이브 정본은 이 변환을 거치지 않아 마감이 없는 새 퇴역 목록을 승인하지 않는다.
function 저장범위(j, 마감) {
  const 끝 = Date.parse(마감);
  const 퇴역 = (j.retiredMeasured || []).map(x => typeof x === 'string' && Number.isFinite(끝) ?
    { path: x, until: new Date(끝 + 1).toISOString() } : x);
  return 범위검사({ version: j.version ?? 1, measured: j.measured, excluded: j.excluded || [], retiredMeasured: 퇴역 });
}

async function 범위읽기({ 설정, 앞요약, fetch기, 지금, 공개확인 = true }) {
  try {
    if (!공개확인) throw new Error('이번에는 방문 수집을 실행하지 않음');
    const r = await fetch기(주소, { redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error('공개본 응답 실패');
    const 목록 = 범위검사(await r.json());
    return { ...목록, 상태: '공개본 확인', 확인때: 지금.toISOString() };
  } catch {
    const 보존 = 앞요약?.현재범위 || 앞요약?.범위;
    const 변경때 = Date.parse(설정.측정범위변경?.적용때);
    const 더최근공개 = 보존?.확인때 && Date.parse(보존.확인때) < 변경때 && 변경때 <= +지금;
    if (보존?.확인때 && !더최근공개) {
      try {
        const 목록 = 저장범위(보존, 보존.확인때);
        return { ...목록, 상태: '마지막 확인본 사용', 확인때: 보존.확인때 };
      } catch { /* 깨진 이전 목록 대신 동봉본을 쓴다. */ }
    }
    try {
      return { ...동봉범위(설정, +지금), 상태: '동봉 목록 사용', 확인때: null };
    } catch {
      return { version: 1, measured: [], excluded: [], retiredMeasured: [], 상태: '사용 가능한 범위 없음', 확인때: null };
    }
  }
}

// 11:15의 운영 스냅샷과 16:50의 공개 변경은 서로 다른 목록이다.
function 동봉범위(설정, 시각) {
  // 이 파일에 관용구 페이지가 추가된 사본부터 쓴다. 11월 마감의 기준은 아래에서 복원한다.
  if (시각 >= Date.parse('2026-12-02T09:36:31+09:00')) return 범위검사(require('./site-visit-scope.json'));
  const 변경 = 설정.측정범위변경;
  const 이후 = 변경 && 시각 >= Date.parse(변경.적용때);
  const retiredMeasured = 이후 ? 변경.퇴역한쪽.map(path => ({ path, until: 변경.적용때 })) : [];
  const measured = 이후 ? 설정.세는쪽.filter(p => !변경.퇴역한쪽.includes(p)) : 설정.세는쪽;
  const excluded = 이후 ? [...설정.안세는쪽, ...변경.추가제외쪽] : 설정.안세는쪽;
  return 범위검사({ version: 1, measured, excluded, retiredMeasured });
}

function 마감범위(설정, 현재, 마감, 앞요약) {
  const 시각 = Date.parse(마감), 변경때 = Date.parse(설정.측정범위변경?.적용때);
  if (!(시각 < 변경때)) return 현재;
  let 이전;
  if (시각 === Date.parse(설정.측정범위변경.이전목록확인마감)) {
    이전 = 동봉범위(설정, 시각);
  } else {
    if (앞요약?.만든때 !== 마감) throw new Error('해당 마감의 공개 범위를 확인할 수 없습니다.');
    const 기록 = 앞요약.범위 || { measured: 앞요약.세는쪽, excluded: 앞요약.안세는쪽 };
    이전 = 저장범위(기록, 기록.확인때 || 마감);
  }
  const 승인 = new Set([...현재.measured, ...현재.retiredMeasured.filter(r => Date.parse(r.until) >= 시각).map(r => r.path)]);
  return { ...이전, 상태: '당시 공개 목록', 확인때: null, 현재목록과대조: 이전.measured.every(p => 승인.has(p)) };
}

// 시트 수집에 성공한 회차만 이 마감을 전진시킨다. 공개 범위를 확인한 시각과 다를 수 있다.
function 행동수집범위(범위, 받은때, 앞) {
  const measured = 행동화면.filter(p => 범위.measured.includes(p));
  const retired = (범위.retiredMeasured || []).map(r => r.path).filter(p => 행동화면.includes(p));
  const 하한 = { ...앞?.하한 };
  for (const 쪽 of [...measured, ...retired]) {
    if (!앞 || 앞.measured.includes(쪽)) continue;
    // 첫 등록, 재개, 전에 미등록이었던 퇴역 목록의 사후 추가.
    if (measured.includes(쪽) || !앞.retired.includes(쪽)) 하한[쪽] = 앞.받은때;
  }
  return { 받은때, measured, retired, 하한 };
}

function 앞행동수집범위(s, 장부읽기, 지금) {
  const 시각인가 = 값 => typeof 값 === 'string' && Number.isFinite(Date.parse(값)) && Date.parse(값) <= +지금;
  const 기록 = s?.행동수집범위;
  const 경로목록 = 목록 => Array.isArray(목록) && 목록.every(p => 행동화면.includes(p));
  if (시각인가(기록?.받은때) && 경로목록(기록.measured) && 경로목록(기록.retired) &&
      기록.하한 && typeof 기록.하한 === 'object' && !Array.isArray(기록.하한) &&
      Object.entries(기록.하한).every(([쪽, 때]) => 행동화면.includes(쪽) && 시각인가(때) && Date.parse(때) <= Date.parse(기록.받은때))) {
    return 기록;
  }

  // 구판은 행동 경계를 별도로 보존하지 않았다. 성공한 장부의 마감과 그때 쓴 범위만 함께 재생한다.
  const 받은때 = s?.방문?.상태 === '됨' && 시각인가(s.방문.받은때) ? s.방문.받은때 : null;
  const 마감 = 받은때 ? Date.parse(받은때) : +지금;
  let 앞 = null;
  function 복원(범위, 때) {
    try { 앞 = 행동수집범위(저장범위(범위, 때), 때, 앞); return true; }
    catch { return false; }
  }
  for (const 행 of 장부읽기()) {
    if (!행 || 행.방문낡음 || !Number.isInteger(행.사람) || !행.방문범위 || !시각인가(행.집계때)) continue;
    const 때 = Date.parse(행.집계때);
    if (때 <= 마감 && (!앞 || Date.parse(앞.받은때) <= 때)) 복원(행.방문범위, 행.집계때);
  }
  if (!받은때) return 앞;
  if (!s.방문.낡음 && s.만든때 === 받은때) {
    if (복원(s.범위, 받은때) || 복원({ measured: s.세는쪽 }, 받은때)) return 앞;
  } else if (s.범위?.확인때 === 받은때 && 복원(s.범위, 받은때)) return 앞;
  if (앞?.받은때 === 받은때) return 앞;
  // 성공 시각만 남았다. 그 마감 전에 어떤 경로를 거부했는지 복원할 수 없어 지난 행의 소급을 막는다.
  return 행동수집범위({ measured: [] }, 받은때, 앞);
}

module.exports = { 공개경로, 범위검사, 공개사본범위, 범위읽기, 저장범위, 마감범위, 행동수집범위, 앞행동수집범위 };
