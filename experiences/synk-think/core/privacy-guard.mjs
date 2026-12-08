// SYNK Think 민감 주제 감지
// 감지되면 sensitive_raw 표식을 세운다 → 이 기기 저장 잠금, localStorage 쓰기 하드 차단, 복사 버튼 위 외부 전송 주의 배너.
// 판단은 오프라인 규칙만 쓴다. 놓치는 것보다 지나치게 잡는 쪽을 택한다.

import { COPY } from './copy.mjs';

export const SENSITIVE_FLAG = 'sensitive_raw';

const RULES = Object.freeze([
  { category: 'health', re: /병원|진단|우울|공황|불안장애|정신과|상담\s*치료|수술|입원|항암|암\s*(?:검사|진단|수술|치료)|임신|난임|유산|질병|복용|처방|통증|건강\s*검진|장애\s*판정|자해|자살/u },
  { category: 'money', re: /대출|빚|채무|연체|파산|회생|카드\s*값|신용\s*(?:점수|등급|불량)|월급|연봉|이자|통장|계좌|적금|전세\s*(?:금|사기)|보증금|빌린\s*돈|생활비|급여/u },
  { category: 'family', re: /이혼|별거|부모님|아버지|어머니|엄마|아빠|남편|아내|배우자|시댁|처가|자녀|아들|딸(?!기)|가족|장례|돌아가셨|양육|육아/u },
  { category: 'legal', re: /소송|고소|고발|경찰|재판|합의금|변호사|형사|벌금|체불/u },
  { category: 'relationship', re: /헤어지|이별|연애|남자\s*친구|여자\s*친구|남친|여친|바람/u },
  { category: 'identity', re: /주민\s*등록|주민번호|\b\d{6}\s*-\s*[1-4]\d{6}\b|\b01[016789][-\s]?\d{3,4}[-\s]?\d{4}\b|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|\b\d{3,6}-\d{2,6}-\d{4,8}\b/u },
]);

export function detectSensitive(...texts) {
  const joined = texts.flat(Infinity).map((t) => (t == null ? '' : typeof t === 'string' ? t : JSON.stringify(t))).join('\n');
  const categories = [];
  for (const { category, re } of RULES) if (re.test(joined)) categories.push(category);
  const sensitive = categories.length > 0;
  return { sensitive, flag: sensitive ? SENSITIVE_FLAG : null, categories };
}

// 감지 결과를 화면이 따를 보호 상태 한 벌로 바꾼다.
export function stateFromDetection(d) {
  const sensitive = Boolean(d && d.sensitive);
  return {
    sensitive,
    flag: sensitive ? SENSITIVE_FLAG : null,
    categories: sensitive && Array.isArray(d.categories) ? [...d.categories] : [],
    saveLocked: sensitive,
    storageWriteBlocked: sensitive,
    showExternalBanner: sensitive,
    lockNotice: sensitive ? COPY.notices.sensitiveLock : null,
    bannerCopy: sensitive ? COPY.notices.sensitiveBanner : null,
  };
}

export function privacyState(...texts) {
  return stateFromDetection(detectSensitive(...texts));
}
