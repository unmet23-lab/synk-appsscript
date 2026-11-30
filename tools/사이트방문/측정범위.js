'use strict';

// 공개 빌더가 사이트맵과 실제 스크립트를 대조해 만든 목록만 승인한다.
// 설문 응답에서 본 경로는 공개 목록을 넓히는 근거로 쓰지 않는다.
const 주소 = 'https://synk.im/site-visit-scope.json';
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

module.exports = { 범위검사, 범위읽기, 저장범위, 마감범위 };
