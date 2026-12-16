// 같은 과제와 기준으로 고정한 두 버전의 집계만 다룬다. 원본, 고객 정보, 금액 원장은 읽지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import { 같은과제비교 } from './성과비교.mjs';

function 확인(ok) {
  if (!ok) throw Error('비교 자료의 버전, 과제, 가림 평가와 합계를 확인하세요.');
}
function 형식(x, keys) {
  확인(x && Object.getPrototypeOf(x) === Object.prototype && Object.keys(x).length === keys.length
    && keys.every(k => Object.hasOwn(x, k)));
}
const 해시 = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const 항목 = ['실사용', '고객초', '직원초', '수정초', '복구초', '총비용원'];
function 합계(판) {
  const 합 = { 시도: 판.length };
  for (const k of 항목) 합[k] = 0;
  for (const x of 판) {
    형식(x, [...항목, '필수통과']);
    확인([0, 1].includes(x.실사용) && typeof x.필수통과 === 'boolean');
    for (const k of 항목) {
      확인(Number.isSafeInteger(x[k]) && x[k] >= 0);
      합[k] += x[k];
      확인(Number.isSafeInteger(합[k]));
    }
  }
  return 합;
}

function 효율(전, 후, 기존, 새방식) {
  if (!전 || !후) return { 판정: '성공 건수 부족', 절감초: null, 절감원: null };
  const 절감초 = 전.사람초 - 후.사람초, 절감원 = 전.비용원 - 후.비용원;
  const 판정 = 새방식 < 기존 ? '실사용 감소' : 절감초 < 0 || 절감원 < 0 ? '부담 증가'
    : 절감초 > 0 || 절감원 > 0 ? '건당 부담 감소' : '같음';
  return { 기존: 전, 새방식: 후, 절감초, 절감원, 판정 };
}

// 자동화별로 가장 최근 승인한 비교를 하나만 받는다. 성공한 쪽만 골라서 비교하지 않는다.
export function 대조(자료, 지금ms) {
  형식(자료, ['판', '근거', '비교']);
  확인(자료.판 === 1 && ['승인집계', '모의'].includes(자료.근거)
    && Array.isArray(자료.비교) && 자료.비교.length > 0 && 자료.비교.length <= 100);
  const 업무들 = new Set();
  return 자료.비교.map(x => {
    형식(x, ['업무', '마감', '최고본', '후보', '평가기준', '표본']);
    확인(typeof x.업무 === 'string' && /^[a-z][a-z0-9-]{1,55}$/.test(x.업무) && !업무들.has(x.업무));
    업무들.add(x.업무);
    확인(typeof x.마감 === 'string' && /^20\d\d-\d\d-\d\d$/.test(x.마감) && Number.isFinite(Date.parse(x.마감))
      && new Date(x.마감).toISOString().startsWith(x.마감)
      && x.마감 < new Date(지금ms + 9 * 3600000).toISOString().slice(0, 10));
    확인([x.최고본, x.후보, x.평가기준].every(해시) && new Set([x.최고본, x.후보, x.평가기준]).size === 3);
    확인(Array.isArray(x.표본) && x.표본.length > 0 && x.표본.length <= 2000);
    const 과제 = new Set();
    let 승 = 0, 무 = 0, 실패 = 0, 회귀 = 0, 왼쪽 = 0;
    for (const v of x.표본) {
      형식(v, ['입력', '기존', '새방식', '후보위치', '가림선택']);
      확인(해시(v.입력) && !과제.has(v.입력) && ['A','B'].includes(v.후보위치) && ['A','B','동률'].includes(v.가림선택));
      과제.add(v.입력);
      if (v.후보위치 === 'A') 왼쪽++;
      if (v.후보위치 === v.가림선택) 승++;
      if (v.가림선택 === '동률') 무++;
      if (!v.새방식?.필수통과) 실패++;
      if (v.기존?.필수통과 && !v.새방식?.필수통과) 회귀++;
    }
    const 기존 = 합계(x.표본.map(v => v.기존)), 새방식 = 합계(x.표본.map(v => v.새방식));
    const { 기존한건: 전, 새한건: 후 } = 같은과제비교({ 기존, 새방식 });
    const 부담 = 효율(전, 후, 기존.실사용, 새방식.실사용);
    const n = 과제.size;
    const 다음 = 실패 ? '필수 조건 수정' : n < 2 || Math.abs(n - 2 * 왼쪽) > 1 ? '좌우를 바꿔 재비교'
      : 승 * 2 < n ? '기존 최고본 유지' : !전 || !후 || 새방식.실사용 < 기존.실사용 ? '실사용 확인'
      : 후.수정초 > 전.수정초 / 2 || 후.사람초 >= 전.사람초 || 후.비용원 > 전.비용원
        ? '수정과 총부담 재점검' : '추가 검증 후보';
    return { 업무: x.업무, 마감: x.마감, 근거: 자료.근거, 비교수: n, 기존성공: 기존.실사용, 새성공: 새방식.실사용,
      부담, 품질: { 승, 무, 패: n - 승 - 무, 승률: 승 / n, 실패, 회귀, 다음 } };
  });
}

export function 비교읽기(파일, 지금ms, 운영 = false) {
  const st = fs.lstatSync(파일);
  확인(st.isFile() && st.size <= 2 * 1024 * 1024);
  const 자료 = JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^\uFEFF/, ''));
  확인(!운영 || 자료.근거 === '승인집계');
  return 대조(자료, 지금ms);
}
export function 업무효과(뿌리, 관측, 지금ms) {
  const 실측 = 관측.filter(x => x.건당 || x.비교불가).map(x => ({
    쪽: x.쪽, 시작: x.시작, 마감: x.마감,
    부담: 효율(x.건당?.기존, x.건당?.새방식, x.건당?.기존실사용, x.건당?.새실사용),
  }));
  let 위치 = 뿌리;
  try {
    for (const 이름 of ['.tmp', '오리진', '승인성과']) {
      위치 = path.join(위치, 이름);
      확인(fs.lstatSync(위치).isDirectory());
    }
    const 비교 = 비교읽기(path.join(위치, '업무비교.json'), 지금ms, true);
    return { 실측, 상태: '승인집계', 비교 };
  } catch (e) {
    return { 실측, 상태: e.code === 'ENOENT' ? '승인 비교 없음' : '비교 자료 점검', 비교: [] };
  }
}
