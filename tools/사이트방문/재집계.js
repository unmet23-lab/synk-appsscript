'use strict';

// '하루.jsonl' 한 줄은 그날 실행 당시까지의 7일 합이다. 오래된 줄의 날짜를 임의로 자정/하루 끝으로 바꾸지 않는다.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const 셈 = require('./방문셈.js');
const 구글 = require('./구글.js');
const { 범위읽기, 범위검사, 저장범위, 마감범위 } = require('./측정범위.js');
const { 요약자리 } = require('./요약.js');
const 읽기 = 자리 => fs.existsSync(자리) ? fs.readFileSync(자리, 'utf8') : null;
function 교체(자리, 내용) {
  if (내용 === null) { fs.unlinkSync(자리); return; }
  const 임시 = 자리 + '.' + crypto.randomUUID() + '.tmp';
  try { fs.writeFileSync(임시, 내용, {flag: 'wx'}); fs.renameSync(임시, 자리); }
  finally { if (fs.existsSync(임시)) fs.unlinkSync(임시); }
}

function 위치(폴더, 요약자리) {
  return { 요약: 요약자리, 하루: path.join(폴더, '하루.jsonl'), 기록: path.join(폴더, '방문재집계.json'),
    급증: path.join(폴더, '급증.json') };
}
const 대기자리 = 폴더 => path.join(폴더, '재집계교체중.json');

// 어느 교체에서 끊겼어도 다음 수집보다 먼저 이전 상태로 돌린다. 다른 작업의 값은 건드리지 않는다.
function 중단복원(폴더, 자리) {
  const 대기 = 대기자리(폴더);
  if (!fs.existsSync(대기)) return;
  const 목록 = JSON.parse(fs.readFileSync(대기, 'utf8'));
  if (!Array.isArray(목록) || !목록.length || 목록.some(x => !Object.hasOwn(자리, x.이름) ||
    !(x.전 === null || typeof x.전 === 'string') || typeof x.후 !== 'string')) throw new Error('재집계 교체 기록을 확인해야 합니다.');
  for (const x of 목록) {
    const 현재 = 읽기(자리[x.이름]);
    if (현재 !== x.전 && 현재 !== x.후) throw new Error('다른 작업이 바꾼 장부가 있어 자동 복원을 중단했습니다.');
  }
  for (const x of 목록) if (읽기(자리[x.이름]) !== x.전) 교체(자리[x.이름], x.전);
  fs.unlinkSync(대기);
}

function 함께교체(폴더, 자리, 목록, 쓰기 = 교체) {
  const 변경 = 목록.filter(x => x.전 !== x.후);
  if (목록.some(x => 읽기(자리[x.이름]) !== x.전)) throw new Error('원본이 바뀌어 적용을 중단했습니다.');
  if (!변경.length) return;
  const 대기 = 대기자리(폴더);
  if (fs.existsSync(대기)) throw new Error('앞선 재집계의 복원이 필요합니다.');
  교체(대기, JSON.stringify(변경));
  try {
    for (const x of 변경) {
      if (읽기(자리[x.이름]) !== x.전) throw new Error('원본이 바뀌어 적용을 중단했습니다.');
      쓰기(자리[x.이름], x.후);
    }
    fs.unlinkSync(대기);
  } catch (e) { 중단복원(폴더, 자리); throw e; }
}

const 파일 = { 읽기, 교체, 위치, 중단복원, 함께교체 };

// 11월 30일 바로 전의 검증·배포된 허용 목록. 과거 실행의 마감을 대조하는 용도로만 쓴다.
const 이전쪽 = ['/', '/lab/', '/shift/', '/pulse/', '/path/', '/atlas/', '/founder/', '/en/', '/en/lab/', '/en/shift/', '/en/pulse/', '/en/path/', '/en/atlas/', '/en/founder/', '/mn/'];
// 이 시각의 운영 요약까지는 예약 수집이 위 15쪽을 고정 사용한 사실을 확인했다.
const 구판마지막 = '2026-11-30T02:15:20.555Z';
const 수치 = ['사람', '문의', '앱받기'];

function 숫자(줄들, 마감, 원자료수 = false) {
  const { 방문, 행동 } = 셈.방문셈(줄들, { 지금: 마감 });
  return { 사람: 방문.사람, 문의: 행동.문의.합, 앱받기: 행동.앱받기.합, ...(원자료수 ? { 방문원자료줄: 방문.유효줄 } : {}) };
}
const 같은수 = (a, b) => 수치.every(k => a[k] === b[k]) && (!Number.isInteger(b.방문원자료줄) || a.방문원자료줄 === b.방문원자료줄);

function 지난줄(줄, 원범위, 이전, 복원, 현재범위, 마지막마감, 관측됨) {
  const 원래 = 줄.방문교정?.이전 || Object.fromEntries(수치.map(k => [k, 줄[k]]));
  if (줄.집계때) {
    const t = Date.parse(줄.집계때);
    if (!Number.isFinite(t) || 셈.한국날(t) !== 줄.날 || t > 마지막마감) throw new Error('과거 장부의 마감과 날짜가 일치하지 않습니다.');
    if (!관측됨(t) || !같은수(숫자(이전, t, true), 줄)) return { ...줄, 방문교정: { ...줄.방문교정, 상태: '원래 값 대조 불가', 이전: 원래, 이전범위: 줄.방문교정?.이전범위 || 원범위 } };
    return { ...줄, ...숫자(복원, t, true), 방문범위: 현재범위, 방문교정: { 상태: '기록된 마감', 이전: 원래, 이전범위: 줄.방문교정?.이전범위 || 원범위 } };
  }
  const 자정 = Date.parse(`${줄.날}T00:00:00+09:00`);
  if (!Number.isFinite(자정)) throw new Error('과거 장부 날짜를 읽지 못했습니다.');
  const 허용끝 = Math.min(자정 + 셈.하루 - 1, 마지막마감);
  if (자정 > 허용끝) return 줄;
  const 시각들 = new Set([자정]);
  // 한 한국 날짜 안에서는 이벤트가 들어오는 순간에만 세 숫자가 변한다. '< 마감'이므로 1ms 뒤부터 포함한다.
  for (const r of [...이전, ...복원]) if (r.시각 >= 자정 && r.시각 + 1 <= 허용끝) 시각들.add(r.시각 + 1);
  const 후보 = [...시각들].filter(t => 같은수(숫자(이전, t), 원래)).map(t => 숫자(복원, t));
  const 근거 = { 이전: 원래, 이전범위: 원범위 };
  if (!관측됨(허용끝) || !후보.length) return { ...줄, 방문교정: { 상태: '원래 값 대조 불가', ...근거 } };
  if (후보.every(v => 같은수(v, 후보[0]))) return { ...줄, ...후보[0], 방문범위: 현재범위, 방문교정: { 상태: '가능한 마감 모두 일치', ...근거 } };
  const 범위 = Object.fromEntries(수치.map(k => [k, [Math.min(...후보.map(v => v[k])), Math.max(...후보.map(v => v[k]))]]));
  // 마감이 사라져 둘 이상의 합이 가능한 과거 실행은 하나를 고르지 않는다.
  return { ...줄, ...원래, 방문범위: 원범위, 방문교정: { 상태: '집계 시각 미보존', ...근거, 범위 } };
}

function 재계산({ 값, 설정, 범위, 앞, 장부, 완료때 }) {
  범위검사(범위);
  if (앞?.판 !== 1 || !Array.isArray(장부) || !장부.length || 앞.방문?.상태 !== '됨' || 앞.방문.낡음 ||
      !앞.방문.받은때 || 앞.방문.받은때 !== 앞.만든때) throw new Error('같은 마감의 방문 요약과 기존 장부가 필요합니다.');
  const 끝 = Date.parse(앞.만든때);
  if (!Number.isFinite(끝)) throw new Error('요약 마감 시각이 잘못됐습니다.');
  const 전 = 셈.마감판독(값, 설정.방문기록, 이전쪽, 끝);
  const 후 = 셈.마감판독(값, 설정.방문기록, 범위.measured, 끝, 범위.retiredMeasured);
  const 구판범위 = { measured: 이전쪽, retiredMeasured: [] };
  const 숫자범위 = (r, t) => {
    const { measured, retiredMeasured } = 저장범위(r, r.확인때 || t);
    return { measured, retiredMeasured };
  };
  const 이전범위 = 숫자범위(앞.범위 || { measured: 앞.세는쪽 }, 앞.만든때);
  const 현재범위 = 숫자범위(범위, 앞.만든때);
  const 이전범위들 = new Map();
  const 범위별줄 = (범위, 마감 = 앞.만든때) => {
    const 정본 = 저장범위(범위, 마감);
    const 키 = JSON.stringify([정본.measured, 정본.retiredMeasured]);
    if (!이전범위들.has(키)) 이전범위들.set(키, 셈.마감판독(값, 설정.방문기록, 정본.measured, 끝, 정본.retiredMeasured).줄들);
    return 이전범위들.get(키);
  };
  const 직전줄 = 범위별줄(이전범위);
  // 세던 쪽에 실제 응답이 남았는지와 현재 규칙으로 셀 수 있는 응답 수는 별개다.
  // 퇴역 뒤의 정상 형식 응답은 보존 확인으로만 쓰고 방문 합계에는 넣지 않는다.
  const 보존줄 = 기준 => 범위별줄({ measured: [...new Set([...기준.measured, ...기준.retiredMeasured.map(x => x.path)])], retiredMeasured: [] });
  const 구간관측 = (줄들, t) => {
    const 시작 = Date.parse(셈.한국날(t) + 'T00:00:00+09:00') - ((앞.기간날수 || 7) - 1) * 셈.하루;
    return 줄들.some(r => r.시각 >= 시작 && r.시각 < t);
  };
  if (!구간관측(보존줄(이전범위), 끝)) throw new Error('기존 집계의 원자료를 찾지 못했습니다.');
  const 마지막 = 장부.findLastIndex(r => r.날 === 셈.한국날(끝) && (r.집계때 === 앞.만든때 || (!r.집계때 && 완료때 === 앞.만든때)));
  if ((완료때 && 완료때 !== 앞.만든때) || 마지막 < 0 || 장부.slice(마지막 + 1).some(r => r.날 >= 셈.한국날(끝))) throw new Error('요약에 맞는 마지막 장부 행이 없습니다.');
  const 현행 = 숫자(후.줄들, 끝, true);
  const 원요약 = { 사람: 앞.방문.사람, 문의: 앞.행동?.문의?.합, 앱받기: 앞.행동?.앱받기?.합 };
  const 기간 = { 지금: 끝, 날수: 앞.기간날수, 시간대분: 설정.방문기록.시간대분, 켠날: 설정.방문기록.켠날 };
  const 직전 = 셈.방문셈(직전줄, 기간);
  const 직전값 = { 사람: 직전.방문.사람, 문의: 직전.행동.문의.합, 앱받기: 직전.행동.앱받기.합 };
  const 저장값불일치 = ['본쪽', '앞사람', '다시연쪽', 'AI방문', '유효줄'].some(k => Number.isInteger(앞.방문[k]) && 앞.방문[k] !== 직전.방문[k]);
  const 마지막범위 = 장부[마지막].방문범위 ? 숫자범위(장부[마지막].방문범위, 앞.만든때) : 이전범위;
  if (저장값불일치 || !같은수(직전값, 원요약) || !같은수(숫자(범위별줄(마지막범위), 끝, true), 장부[마지막])) {
    throw new Error('기존 방문 합계가 원자료와 맞지 않아 파일을 보존했습니다.');
  }
  const 합 = 셈.방문셈(후.줄들, { ...기간, 버림: 후.버림, 버림까닭: 후.버림까닭, 시각미상: 후.시각미상 });
  const 요약 = { ...앞, 세는쪽: 범위.measured, 안세는쪽: 범위.excluded, 범위,
    방문: { ...앞.방문, ...합.방문, 급증: 앞.방문.급증 || 합.방문.급증 }, 쪽: { ...앞.쪽, ...합.쪽 },
    행동: { ...앞.행동, ...합.행동 }, AI: { ...앞.AI, AI방문: 합.방문.AI방문 } };
  const 날짜들 = [...new Set(후.줄들.map(r => 셈.한국날(r.시각)))].sort();
  const 날짜별 = 날짜들.map(날 => {
    const 그날 = 후.줄들.filter(r => 셈.한국날(r.시각) === 날);
    const 창끝 = Math.min(Date.parse(날 + 'T00:00:00+09:00') + 셈.하루, 끝);
    const { 방문, 행동 } = 셈.방문셈(그날, { 지금: 창끝 });
    return { 날, 사람: 방문.사람, 본쪽: 방문.본쪽, 문의: 행동.문의.합, 앱받기: 행동.앱받기.합, 유효줄: 그날.length };
  });
  const 교정 = 장부.map((줄, i) => {
    if (i !== 마지막) {
      if (줄.방문낡음 || 수치.some(k => !Number.isInteger(줄[k]))) return 줄;
      const 구판끝 = Date.parse(구판마지막);
      const 구형 = 줄.집계때 ? Date.parse(줄.집계때) <= 구판끝 : (줄.날 < 셈.한국날(구판끝) || 끝 <= 구판끝);
      const r = (!줄.집계때 && 줄.방문교정?.이전범위) || 줄.방문범위 || (구형 && 구판범위);
      if (!r) return { ...줄, 방문교정: { 상태: '원래 값 대조 불가', 이전: 줄.방문교정?.이전 || Object.fromEntries(수치.map(k => [k, 줄[k]])) } };
      const 당시 = 숫자범위(r, 줄.집계때);
      return 지난줄(줄, 당시, 범위별줄(당시), 후.줄들, 현재범위, 끝, t => 구간관측(보존줄(당시), t));
    }
    return { ...줄, ...현행, 집계때: 앞.만든때, 방문범위: 현재범위, 방문교정: { 상태: '기록된 마감', 이전: 줄.방문교정?.이전 || Object.fromEntries(수치.map(k => [k, 줄[k]])), 이전범위: 줄.방문교정?.이전범위 || 마지막범위 } };
  });
  const 추가쪽 = 범위.measured.filter(p => !이전쪽.includes(p)).map(쪽 => {
    const 관측 = 후.줄들.filter(r => r.쪽 === 쪽);
    return { 쪽, 유효줄: 관측.length || null, 관측날: [...new Set(관측.map(r => 셈.한국날(r.시각)))].sort() };
  });
  return { 요약, 장부: 교정, 기록: { 판: 1, 마감: 앞.만든때, 측정켠때: 설정.방문기록.켠때, 측정범위: 범위,
    복구된줄: 후.줄들.length - 전.줄들.length, 이전버림까닭: 전.버림까닭, 버림까닭: 후.버림까닭, 시각미상: 후.시각미상, 추가쪽, 날짜별 } };
}

async function 실행({ 폴더, 설정, 적용, 자리 = 요약자리(), fetch기 = fetch, 소유확인 = () => {} }) {
  const 위치 = 파일.위치(폴더, 자리);
  const 원요약 = fs.readFileSync(자리, 'utf8'), 원장부 = fs.readFileSync(위치.하루, 'utf8');
  const 완료때 = JSON.parse(파일.읽기(path.join(폴더, '마지막.json')) || '{}').돌린때;
  const 앞 = JSON.parse(원요약), 장부 = 원장부.trimEnd().split(/\r?\n/).map(l => JSON.parse(l));
  const 현재범위 = await 범위읽기({ 설정, 앞요약: 앞, fetch기, 지금: new Date() });
  const 범위 = 마감범위(설정, 현재범위, 앞.만든때, 앞);
  const 토큰 = await 구글.접근토큰(구글.열쇠읽기(), { fetch기 });
  const 값 = await 구글.시트읽기({ ...설정.방문기록, 토큰, fetch기 });
  const 결과 = 재계산({ 값, 설정, 범위, 앞, 장부, 완료때 });
  if (범위 !== 현재범위) { 결과.요약.현재범위 = 현재범위; 결과.기록.현재범위 = 현재범위; }
  const 전급증 = 파일.읽기(위치.급증);
  const 기존급증 = 전급증 === null ? null : JSON.parse(전급증);
  const 풀림장부 = 파일.읽기(path.join(폴더, '급증_풀림.jsonl'));
  const 수동해제 = (풀림장부 || '').split('\n').filter(Boolean).map(s => JSON.parse(s))
    .some(r => Date.parse(r.풀린때) >= Date.parse(앞.만든때));
  if (!기존급증 && 수동해제) 결과.요약.방문.급증 = null;
  const 새급증 = 결과.요약.방문.급증;
  const 후급증 = 기존급증 || (새급증 ? { 처음날: 새급증.처음날 || 새급증.날, 줄: 새급증.줄, 평소: 새급증.평소, 처음본때: 앞.만든때 } : null);
  if (후급증) 결과.요약.방문.급증 = { 날: 새급증?.날 || 후급증.처음날, 줄: Math.max(새급증?.줄 || 0, 후급증.줄),
    평소: 후급증.평소, 처음날: 후급증.처음날 };
  if (적용) {
    소유확인();
    const 해시 = crypto.createHash('sha256').update(원장부).update('\0').update(원요약).digest('hex');
    const 보존 = path.join(폴더, '재집계보존', 해시);
    fs.mkdirSync(보존, { recursive: true });
    for (const [이름, 내용] of [['summary.json', 원요약], ['하루.jsonl', 원장부]]) {
      const 사본 = path.join(보존, 이름);
      if (!fs.existsSync(사본)) 파일.교체(사본, 내용);
      if (fs.readFileSync(사본, 'utf8') !== 내용) throw new Error('보존 사본과 원본이 다릅니다.');
    }
    파일.함께교체(폴더, 위치, [
      { 이름: '하루', 전: 원장부, 후: 결과.장부.map(x => JSON.stringify(x)).join('\n') + '\n' },
      { 이름: '요약', 전: 원요약, 후: JSON.stringify(결과.요약, null, 1) },
      { 이름: '기록', 전: 파일.읽기(위치.기록), 후: JSON.stringify(결과.기록, null, 1) },
      ...(후급증 && !전급증 ? [{ 이름: '급증', 전: null, 후: JSON.stringify(후급증, null, 1) }] : [])
    ], (자리, 내용) => { 소유확인(); 파일.교체(자리, 내용); });
  }
  console.log(JSON.stringify({ 적용, 마감: 앞.만든때, 범위: 범위.상태, 복구된줄: 결과.기록.복구된줄, 날짜수: 결과.기록.날짜별.length,
    사람: 결과.요약.방문.사람, 본쪽: 결과.요약.방문.본쪽, 버림까닭: 결과.기록.버림까닭,
    미확정: 결과.장부.filter(r => ['원래 값 대조 불가','집계 시각 미보존'].includes(r.방문교정?.상태)).map(r => ({ 날: r.날, ...r.방문교정 })) }));
}

module.exports = { 재계산, 실행, 파일 };
