// PATH 딥리서치 지시문에 넣을 「지금 앱이 보이는 값」 요약(2026-11-27, 자료갱신 설계 「회차 흐름」 3).
// 갈래마다 한 덩이 글(한 줄로 이어 붙는다)을 낸다. 지시문 전체가 4,000자 안에 들도록 1,900자에서 자른다.
//   node tools/path자료/현재자료.mjs <대학|일자리|비자|소식>     요약을 찍는다
// 시험: node --test tests/path자료_카본조사.test.js
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const 갈래들 = Object.freeze(['대학', '일자리', '비자', '소식']);
export const 상한 = 1900;
const 저장소 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const 금액서식 = new Intl.NumberFormat('ko-KR');
const 원화 = n => typeof n === 'number' ? `${금액서식.format(n)}원` : '안내 없음';
const 차수 = (p) => (Array.isArray(p.applyRounds) && p.applyRounds.length ? p.applyRounds.map((r) => `${r[0]}~${r[1]}`).join(', ') : p.applyOpens ? `${p.applyOpens}부터` : '일정 없음');
const 급수 = (n) => (n ? `TOPIK ${n}급 이상` : 'TOPIK 없어도 지원');
const 백분율 = new Intl.NumberFormat('ko-KR', { style: 'percent', maximumSignificantDigits: 16, useGrouping: false });

function 장학(과정, 유학) {
  if (!과정.scholarship.length) return '산정된 급수별 금액 없음';
  let 앞단위;
  return 과정.scholarship.map(단계 => {
    const 합계 = 유학.scholarshipAmount(과정, 단계);
    const 단위 = 유학.scholarshipPeriod(과정, 단계);
    const 학기별 = 단위 === 'perSemester';
    const 기간 = 학기별 ? (과정.scholarshipTerms === 1 ? '첫 학기만 반영' : `첫 ${과정.scholarshipTerms}학기 반영`)
      : 단위 === 'perYear' ? '연간 기준' : '1회 지급';
    const 머리 = 단위 === 앞단위 ? '' : `[${기간}] `;
    앞단위 = 단위;
    const 대상 = 단계.topik === 0 ? '모든 신입생' : `TOPIK ${단계.topik}급 이상`;
    let 산식 = '';
    if (단계.tuitionRate !== undefined) 산식 = `(${학기별 ? '학기별' : '연간'} 등록금의 ${백분율.format(단계.tuitionRate)})`;
    else if (학기별 && 과정.scholarshipTerms > 1) 산식 = `(학기당 ${원화(단계.won)})`;
    return `${머리}${대상} ${원화(합계)}${산식}`;
  }).join(', ');
}

// 대학 행은 금액과 요강 주소를 함께 전달한다. 한도를 넘으면 온전히 들어가는 행과 생략한 과정 수를 보인다.
function 대학요약(유학) {
  const 행들 = 유학.PROGRAMS.filter(p => !p.example).map(p => {
    const 과정 = `${p.name.ko} ${p.level === 'language' ? '한국어 과정' : '학부'}(${p.term?.ko ?? ''}, ${p.visa})`;
    const 비용 = `연간 등록금 ${원화(p.costs.tuition)}, 연간 기숙사비 ${원화(p.costs.dorm)}`;
    return `${과정}: ${비용}, ${급수(p.requires.topik)}, 접수 ${차수(p)}, 첫해 장학금 ${장학(p, 유학)}. 요강 ${p.source.url}`.replace(/\s+/g, ' ').trim();
  });
  const 전체 = 행들.join(' / ');
  if (전체.length <= 상한) return 전체;
  const 담은 = [];
  let 길이 = 0;
  for (const 행 of 행들) {
    const 다음 = 길이 + (담은.length ? 3 : 0) + 행.length;
    const 꼬리 = ` / … ${행들.length - 담은.length - 1}개 과정 생략`;
    if (다음 + 꼬리.length > 상한) continue;
    담은.push(행);
    길이 = 다음;
  }
  return [...담은, `… ${행들.length - 담은.length}개 과정 생략`].join(' / ');
}

export async function 모듈읽기(뿌리 = 저장소) {
  const m = async (이름) => import(pathToFileURL(path.join(뿌리, 'experiences/path-app', 이름)).href);
  const [유학, 채널, 서류, 안내] = await Promise.all(['study-data.mjs', 'channel-data.mjs', 'docs-data.mjs', 'content.mjs'].map(m));
  return { 유학, 채널, 서류, 안내 };
}

/** 갈래의 요약 글. 모듈 = 모듈읽기()의 값. */
export function 요약(갈래, { 유학, 채널, 서류, 안내 }) {
  const 줄 = [];
  const 글목록 = (ids) => 채널.POSTS.filter((p) => ids.includes(p.channel)).map((p) => `「${p.title.ko}」(출처 ${p.source.url}, 확인 ${p.checkedAt})`);
  if (갈래 === '대학') return 대학요약(유학);
  if (갈래 === '비자') {
    for (const r of 유학.RULES) {
      if (r.kind === 'finance') 줄.push(`재정 기준 ${r.visa} ${r.region === 'metro' ? '수도권' : '지방'} ${원화(r.won)}(출처 ${r.source.url})`);
      else if (r.kind === 'finance-proof') 줄.push(`잔고 증명 ${r.visa}: 발급 ${r.issuedWithinDays}일 안, ${r.heldDays}일 넘게 예치(출처 ${r.source.url})`);
      else if (r.kind === 'finance-waiver') 줄.push(`TOPIK ${r.topik}급 이상 재정 증명 면제는 ${r.status === 'announced' ? '계획 발표 단계' : '시행 중'}(출처 ${r.source.url})`);
    }
    for (const v of Object.values(서류.VISA_DOCS)) 줄.push(`KVAC 몽골 ${v.name.ko} 서류 ${v.docs.length}가지(${v.docs.slice(0, 6).map((d) => d.name.ko).join(', ')} …, 출처 ${v.source.url})`);
    줄.push(...글목록(['visa']));
  } else if (갈래 === '일자리') {
    const 취업 = 글목록(['jobs']);
    줄.push(취업.length ? `취업 채널 글: ${취업.join(' · ')}` : '취업 채널 글은 아직 없다.');
    for (const l of 안내.OFFICIAL_LINKS.filter((x) => x.goal === 'job' || x.goal === null)) 줄.push(`공식 안내 ${l.title.ko}(${l.url})`);
    줄.push('개별 채용 공고는 앱에 싣지 않는다.');
  } else if (갈래 === '소식') {
    줄.push(...글목록(['topik', 'scholarship', 'scam']));
  } else throw new Error(`갈래는 ${갈래들.join(' · ')} 가운데 하나: ${갈래}`);
  const 글 = 줄.join(' / ').replace(/\s+/g, ' ').trim();
  return 글.length > 상한 ? `${글.slice(0, 상한 - 1)}…` : 글;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const 갈래 = process.argv[2];
  if (!갈래들.includes(갈래)) { console.error(`사용: node tools/path자료/현재자료.mjs <${갈래들.join('|')}>`); process.exitCode = 2; }
  else { const 글 = 요약(갈래, await 모듈읽기()); console.log(글); console.error(`${글.length}자`); }
}
