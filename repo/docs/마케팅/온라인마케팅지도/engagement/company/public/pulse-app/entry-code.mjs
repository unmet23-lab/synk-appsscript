// 짧은 초대코드(12-18 설계 「초대코드와 크몽 주문 직통 입구」 2절): 사람이 보고 칠 수 있는 12자리 코드.
// 크로퍼드 base32(0~9와 I · L · O · U를 뺀 영문 대문자)라 헷갈리는 글자가 없고, 보일 때는 4자리씩 하이픈으로 묶는다(K7M3-Q9X2-HT4P).
// 받을 때는 대소문자 · 띄어쓰기 · 하이픈을 가리지 않고, 크로퍼드 규칙대로 O는 0, I와 L은 1로 읽는다. 서버와 손님 화면이 같은 규칙을 쓴다.
export const INVITE_CODE_ALPHABET='0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const INVITE_CODE_LENGTH=12;
const CODE=/^[0-9A-HJKMNP-TV-Z]{12}$/;

// 코드가 아니면 ''를 돌려준다(링크 토큰 · 빈 값 · 다른 글자가 든 값).
export function normalizeInviteCode(value){
  if(typeof value!=='string'||value.length>40)return '';
  const text=value.toUpperCase().replace(/[\s-]/g,'').replace(/O/g,'0').replace(/[IL]/g,'1');
  return CODE.test(text)?text:'';
}

export function formatInviteCode(value){
  const code=normalizeInviteCode(value);
  return code?code.match(/.{4}/g).join('-'):'';
}
