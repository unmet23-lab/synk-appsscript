// PATH 서류 번역 초안 시험. 이름 · 번호는 모두 지어낸 값이다(실제 학생 자료를 넣지 않는다).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  maskLines, serverMask, restoreTokens, sameTokens, tokensOf, digitSet, sameNumbers, stripOriginals, splitPasted, mongolianEnough,
  validateTranslateRequest, checkTranslationOutput, checkBackOutput, checkCompareOutput, validateTranslateReply, validateCheckReply,
  draftRows, token, SERVER_TOKEN, MAX_LINES, MAX_TOTAL_CHARS
} from './translate-shape.mjs';

const RID = '3f2b8c1e-4a5d-4e6f-9a7b-1c2d3e4f5a6b';
const consent = { v: 1, age: 'adult', guardian: false, lang: 'mn' };
const SRC = ['БҮРЭН ДУНД БОЛОВСРОЛЫН ГЭРЧИЛГЭЭ', 'Овог нэр: Батын Тэмүүлэн', 'Регистрийн дугаар: УБ01234567', 'Төгссөн он: 2026 оны 6 сарын 15'];

test('가리기: 같은 번호는 같은 토큰, 빈칸 · 소문자 · Ө · 라틴 섞임도 찾는다', () => {
  const { lines, slots } = maskLines(['РД: УБ01234567, эцэг ӨВ 76543210', 'дахин уб-01234567', 'OCR: YБ11223344', 'утас 99112233']);
  assert.equal(lines[0], `РД: ${token(1)}, эцэг ${token(2)}`);
  assert.equal(lines[1], `дахин ${token(1)}`, '같은 번호(소문자 · 줄표)는 같은 토큰');
  assert.equal(lines[2], `OCR: ${token(3)}`, '라틴이 섞인 번호도 찾는다');
  assert.equal(lines[3], 'утас 99112233', '글자 없는 숫자 여덟 자는 그대로');
  assert.deepEqual(slots, ['УБ01234567', 'ӨВ 76543210', 'YБ11223344']);
  assert.equal(restoreTokens(`${token(2)} / ${token(1)} / ${SERVER_TOKEN} / ${token(9)}`, slots, '[가림]'), 'ӨВ 76543210 / УБ01234567 / [가림] / [가림]');
});

test('가리기: 낱말 속 우연한 일치와 이미 가린 토큰은 건드리지 않는다', () => {
  assert.deepEqual(maskLines(['АБВУБ01234567', 'УБ012345678']).lines, ['АБВУБ01234567', 'УБ012345678']);
  assert.deepEqual(serverMask([`${token(1)} ба УБ01234567`]), [`${token(1)} ба ${SERVER_TOKEN}`]);
  assert.ok(sameTokens(`${token(1)} a ${token(2)}`, `${token(1)} ${token(2)}`));
  assert.ok(!sameTokens(`${token(2)} a ${token(1)}`, `${token(1)} ${token(2)}`), '차례가 바뀌면 같지 않다(지나치게 막는 쪽)');
  assert.ok(!sameTokens(`${token(1)}`, 'none'));
  assert.deepEqual(tokensOf(`x ${token(3)} ${token(1)}`), [token(1), token(3)]);
});

test('숫자 대조: 앞의 0, 몽골어 서수, 로마 숫자, 차례를 견딘다', () => {
  assert.ok(sameNumbers('2026.06.15', '2026년 6월 15일'));
  assert.ok(sameNumbers('зургадугаар сарын 15', '6월 15일'));
  assert.ok(sameNumbers('арван хоёрдугаар анги', '12학년'));
  assert.ok(sameNumbers('XII анги', '12학년'));
  assert.ok(sameNumbers('15/06/2026', '2026년 6월 15일'));
  assert.ok(!sameNumbers('Математик 85', '수학 58'));
  assert.ok(!sameNumbers('Физик 92', '물리'));
  assert.ok(sameNumbers('хорин гуравдугаар сургууль', '제23학교'), '십 단위 + 서수');
  assert.ok(!sameNumbers('хорин гуравдугаар сургууль', '제3학교'));
  assert.ok(sameNumbers('зургаадугаар сар, долоодугаар анги', '6월, 7학년'), '긴 모음 표기');
  assert.deepEqual([...digitSet(`${token(1)} 7`)], ['7'], '토큰 번호는 세지 않는다');
});

/* ── 약속 표(설계 검토 path-shapes-company-20261130) ──
 * 꼴마다 「읽는 값」과 「놓침 없음 / 지나친 알림 / 한계」를 한 줄씩 고정한다. 「한계」로 적힌 꼴은 글자만으로 못 가르는 꼴이라
 * 모델 대조(역번역 대조 · VET_EDIT)에 맡긴다. 이 표를 바꾸려면 설계 검토를 다시 받는다. */
const MASK_HIDE = [ // 가려야 하는 꼴(개인정보: 놓침 없음). 서버의 다시 가리기도 같은 꼴을 찾는다.
  ['붙여 쓴 번호', 'УБ01234567'], ['줄표 양옆 빈칸', 'РД: АБ - 12345678'], ['다른 줄표', 'АБ–12345678'], ['빼기 기호', 'АБ−12345678'], ['전각 줄표', 'АБ－12345678'],
  ['№', 'АБ№12345678'], ['쌍점', 'АБ:12345678'], ['점', 'АБ.12345678'], ['빗금', 'АБ/12345678'], ['밑줄', 'АБ_12345678'], ['괄호', 'АБ (12345678)'],
  ['한글 뒤에 붙음', '등록번호АБ12345678입니다'], ['붙여 쓴 꼬리표', 'РДАБ12345678'], ['뒤에 조사', 'АБ12345678로'], ['뒤에 어미', 'АБ12345678тай'], ['뒤에 글자', 'AB12345678C'],
  ['위 첨자 뒤', 'АБ12345678¹'], ['위 첨자 앞', '¹АБ12345678'], ['소프트 하이픈', 'АБ12\u00AD345678'], ['결합 연결자', 'АБ12\u034F345678'], ['변형 선택자', 'АБ1234\uFE0F5678'],
  ['태그 문자', 'АБ12\u{E0020}345678'], ['전각 숫자', 'АБ１２３４５６７８'], ['띄어 쓴 생년월일 번호', 'У К 9 6 0 3 1 5 1 1'], ['넷씩 띄운 생년월일 번호', 'АБ 9603 1511'],
  ['2000년 뒤 출생', 'АБ 0423 1511'], ['라틴 섞임', 'YБ11223344']
];
const MASK_KEEP = [ // 가리지 않는 꼴
  ['글자 없는 숫자', 'Дипломын дугаар: 20201234'], ['날짜', 'Олгосон огноо: 2024-06-15'], ['빈칸 천 단위 금액', 'нь 12 000 000 төгрөг'], ['전화', 'Утас: 9911-2233'],
  ['숫자 아홉 자', 'АБ123456789'], ['낱말 속', 'АБВУБ01234567'], ['생년월일 꼴이 아닌 띄어 쓴 숫자', 'АБ 1234 5678'], ['이미 가린 자리표', `Багш ${token(1)}`]
];
// 약속 표: 가리기 경계(설계 검토 .tmp/검수/path-mask-boundary-20261130-설계검토.md 3절, Fable 5.2). [번호, 줄들, 가림?, 등급, 까닭]
// 등급: 필수(어기면 번호가 새거나 금액 · 날짜 · 해가 사라진다) · 허용(반대 판정도 흠이 아니다) · 한계(모양으로 못 가른다).
// 「허용」은 지금 판정을 고정하지만 반대 판정도 흠이 아닌 줄이고, 「한계」는 모양으로 못 가르는 줄이다(설계 검토 3절).
const MASK_CONTRACT = [ // [번호, 줄들, 가림?, 등급, 까닭, 가림 줄에서 사라져야 할 조각]
  [1, ['Нэр\tАБ01010123\tУБ'], true, '필수', '한 칸에 붙은 번호, 이웃 칸 글자는 붙이지 않는다', ['01010123']],
  [2, ['Регистр: АБ0101\t 0123'], true, '필수', '등록번호 낱말', ['0101', '0123']],
  [3, ['Регистр:\tАБ\t01010123'], true, '필수', '등록번호 낱말', ['01010123']],
  [4, ['Нэр УБ 99121234'], true, '필수', '글자와 생년월일 꼴 숫자는 진짜 번호와 구별할 수 없다(앱 경로는 탭을 빈칸으로 바꾼다)', ['99121234']],
  ['4t', ['Нэр\tУБ\t99121234'], false, '허용', '탭이 그대로 온 글에서 낱말 없이 글자 칸과 숫자 칸은 잇지 않는다'],
  [5, ['УБ 01010123'], true, '필수', '4와 같다', ['01010123']], ['5t', ['УБ\t01010123'], false, '허용', '4t와 같다'], [5, ['АБ 0101\t0123'], true, '필수', '4와 같다', ['0101', '0123']],
  [5, ['АБ0101\t 0123'], true, '필수', '4와 같다', ['0101', '0123']],
  [6, ['Нэр УБ 99123456'], true, '허용', '대문자 둘 뒤의 여덟 자', ['99123456']], ['6t', ['Нэр\tУБ\t99123456'], false, '허용', '4t와 같다'],
  [7, ['Бат\tУБ\t20191130'], false, '필수', '날짜 꼴'], [7, ['Бат УБ 20191130'], false, '필수', '날짜 꼴'],
  [8, ['УБ 1205  1730'], true, '허용', '띄어 쓴 생년월일 꼴 번호와 같다', ['1205', '1730']], ['8t', ['УБ\t1205\t 1730'], false, '허용', '4t와 같다'],
  [9, ['аб', '01010123'], true, '필수', '글자 둘뿐인 줄', ['01010123']],
  [10, ['Миний дугаар аб', '01010123'], true, '필수', '「дугаар」가 글자 바로 앞', ['01010123']],
  [11, ['АБ:0101', '0123'], true, '필수', '글자 둘과 숫자뿐인 줄', ['0101', '0123']],
  [12, ['За!', '01010123'], false, '허용', '대문자 둘이 아니고 문장 부호가 붙었다'],
  [13, ['Энэ хүсэлтийн дугаар мөн үү', '24061523'], false, '허용', '낱말과 줄 끝 글자 사이에 다른 낱말, 등록번호 낱말 없음'],
  [14, ['Registration', 'Notes: аб0103', '1512 төгрөг'], false, '필수', '금액, 「Notes」는 표제 뒷말이 아니다'],
  [15, ['Registration: 2026-11-30', 'No: аб0103', '1512 төгрөг'], false, '필수', '윗줄에 값이 이미 있어 다른 칸'],
  [16, ['Загвар: АБ0103', '2012 онд үйлдвэрлэсэн'], false, '필수', '낱말 없음, 해 구문'],
  [17, ['Регистрийн дугаар: АБ0103', '2012 он: 2026'], true, '필수', '낱말 있음, 「он:」은 새 칸 표제', ['0103', '2012']],
  [18, ['Регистрийн дугаар: АБ0103', '2012 онд төгссөн'], true, '필수', '낱말이 있으면 해 구문이어도', ['0103', '2012']],
  [19, ['Загвар: аб', '01010123 / 01010124'], false, '허용', '낱말 없음, 줄 끝 소문자 글자'],
  [20, ['Төлбөр нь', '20250315 өдөр'], false, '필수', '날짜 꼴'],
  [22, ['Регистрийн дугаарАБ01010123'], true, '필수', '소문자 낱말 뒤에 붙은 대문자 둘 + 생년월일 꼴', ['01010123']],
  [22, ['НэрАБ01010123УБ'], true, '필수', '소문자 낱말 뒤에 붙은 대문자 둘 + 생년월일 꼴', ['01010123']],
  [23, ['АБВУБ01234567'], false, '허용', '모두 대문자인 낱말 속'],
  [24, ['нь 12000000 төгрөг'], false, '필수', '금액'], [24, ['Сургалтын төлбөр нь 12000000 төгрөг'], false, '필수', '금액'],
  [25, ['Элсэлт нь 20250301 хүртэл'], false, '필수', '날짜 꼴'], [25, ['За 20250301 хүртэл'], false, '필수', '날짜 꼴'],
  [26, ['OK', '20241130'], false, '필수', '날짜 꼴'], [26, ['ТТ', '20250301'], false, '필수', '날짜 꼴'],
  [27, ['УБ20191130'], true, '허용', '붙은 꼴은 늘', ['20191130']],
  [28, ['уб 96031511'], true, '허용', '글자 둘 + 빈칸 + 생년월일 꼴', ['96031511']], [28, ['Би 99112233'], true, '허용', '글자 둘 + 빈칸 + 생년월일 꼴', ['99112233']],
  [29, ['Утас: УБ', '99112233'], true, '허용', '줄 끝 대문자 둘 + 생년월일 꼴', ['99112233']],
  [30, ['Регистрийн дугаар: 96031511'], true, '필수', '등록번호 낱말 뒤의 생년월일 꼴 여덟 자', ['96031511']], [30, ['Регистр 96031511'], true, '필수', '같다', ['96031511']],
  [31, ['Дипломын дугаар: 20201234'], false, '필수', '「дугаар」 한 낱말은 글자 없는 숫자를 가리지 않는다'],
  [32, ['Регистрийн дугаар: ОН', '96031511'], true, '필수', '낱말이 있으면 「ОН」도 번호 글자', ['96031511']],
  [32, ['Регистр: ОН9603', '1511'], true, '필수', '같다', ['9603', '1511']],
  [33, ['он', '20080101'], false, '필수', '해'], [33, ['Төрсөн он: 2008', '2026 онд төгссөн'], false, '필수', '해'],
  [34, ['УБ:', '96031511'], true, '필수', '대문자 둘뿐인 줄은 문장 부호가 붙어도', ['96031511']], [34, ['УБ.', '96031511'], true, '필수', '같다', ['96031511']],
  [34, ['(УБ)', '96031511'], true, '필수', '같다', ['96031511']],
  [35, ['уб:', '96031511'], false, '한계', '소문자 + 문장 부호는 「За!」와 못 가른다'],
  [36, ['Регистр: УБ', '(96031511)'], true, '필수', '낱말이 있으면 다음 줄 숫자 앞의 기호', ['96031511']], [36, ['Регистр: УБ', '№96031511'], true, '필수', '같다', ['96031511']],
  [37, ['Регистр: УБ', '9603 1511'], true, '필수', '낱말이 있으면 띄어 쓴 숫자', ['9603', '1511']], [37, ['Регистр УБ 96', '03 15 11'], true, '필수', '같다', ['96', '03 15 11']],
  [38, ['Регистрийн дугаар', 'АБ', '0101', '0123'], true, '필수', '낱말이 있으면 숫자뿐인 줄 세 줄까지', ['0101', '0123']],
  [39, ['АБ', '0101', '0123'], false, '한계', '낱말 없이 세 조각은 잇지 않는다'],
  [41, ['миний регистрийн дугаар бол уб', '96031511'], true, '필수', '같은 줄의 등록번호 낱말 + 줄 끝 글자 둘', ['96031511']],
  [41, ['рд нь уб', '96031511'], true, '필수', '같다', ['96031511']],
  [42, ['Регистрийн дугаар: —, Төлбөр нь 1203', '1500 төгрөг'], false, '필수', '넷 + 넷 금액 조각'],
  [45, ['У', 'К', '9', '6', '0', '3', '1', '5', '1', '1'], false, '한계', '한 글자씩 줄'],
  [46, ['РД: УБ9901O123'], false, '한계', '숫자 자리의 글자'], [46, ['РД: УБ99О10123'], false, '한계', '같다'],
  [47, ['Регистр: УБ96.03.15.11'], false, '한계', '숫자 사이의 점 · 빗금'], [47, ['УБ96/03/15/11'], false, '한계', '같다'],
  [48, ['Дипломын дугаар: АБ0103', '1512'], true, '허용', '대문자 둘이 숫자에 붙어 줄 끝(「дугаар」와 상관없이)', ['0103', '1512']],
  ['o-GA1', ['PДАБ0101\t0123'], true, '필수', '붙여 쓴 꼬리표 PД', ['0101', '0123']],
  ['o-GA2', ['Регистр:', 'АБ\t01010123'], true, '필수', '윗줄의 표제', ['01010123']],
  ['o-GA3', ['УБ:\t1205', '1730'], false, '허용', '낱말 없이 글자와 숫자 사이에 빈칸이 있는 줄은 잇지 않는다'],
  ['o-GA4', ['Дугааргүй: аб0101', '0123'], false, '필수', '「번호 없음」은 표제가 아니다'],
  ['p-GA3', ['Регистр: АБ9603', '1511 1500 төгрөг'], true, '필수', '남은 자릿수만 읽는다', ['9603', '1511']],
  ['p-GA4', ['Регистрийн дугаар: —, Сургалтын төлбөр нь', '12031500 төгрөг'], false, '필수', '쉼표 뒤는 다른 칸(학비)'],
  ['p-GA5', ['Registration 20250315–20250415'], false, '필수', '등록번호 낱말 뒤라도 날짜 꼴(접수 기간)'],
  ['p-GA6', ['Регистр: УБ', '9603-1511'], true, '필수', '되돌리면 줄표까지 원문 그대로', ['9603-1511', '1511']],
  ['p-Zs', ['АБ 9603\u202F1511'], true, '필수', '좁은 줄바꿈 방지 공백도 빈칸', ['9603', '1511']],
  ['d-GA1', ['АБ01010123\u200BВГ02020234'], true, '필수', '앞 번호를 가린 뒤에 생기는 경계', ['01010123', '02020234']],
  ['d-GA6', ['Регистрийн дугаар мөн үү?', '24061523 дугаартай хүсэлт'], false, '필수', '질문 끝말은 번호 글자가 아니다'],
  ['d-GA6', ['Регистрийн дугаар мөн үү', '24061523'], false, '허용', '같다'],
  ['d-GA7', ['Хүсэлтийн дугаар: АБ 2415 9876'], false, '필수', '접수번호의 「дугаар」는 등록번호 낱말이 아니다'],
  ['d-own', ['Миний дугаар: АБ 2415 9876'], true, '허용', '소유 대명사 뒤의 「дугаар」는 등록번호 낱말', ['2415', '9876']],
  ['q-GA4', ['Миний регистрийн дугаар энд байна (УБ)', '96031511'], true, '필수', '같은 줄 표제 뒤 괄호 안 글자 둘', ['96031511']],
  ['q-GA6', ['Регистрийн дугаар: 20250315'], true, '필수', '등록번호 표제 뒤 단독 숫자는 날짜 꼴이어도', ['20250315']],
  ['r-GA6', ['Регистрийн дугаар: 20250315 — баталгаажсан'], true, '필수', '줄표 뒤에 날짜가 없으면 날짜 구간이 아니다', ['20250315']],
  ['s-GA5', ['Регистрийн дугаар: 20250315 — 12345678'], true, '필수', '줄표 뒤 값이 날짜 꼴이 아니면 날짜 구간이 아니다', ['20250315']],
  ['f-GA5', [Array.from({ length: 70 }, (_, i) => `АБ010101${i + 10}`).join('\u200B')], true, '필수', '이어 붙은 번호 일흔', ['АБ01010110', 'АБ01010179']],
  ['e-GA6', ['АБ01010123\u200BВГ02020234\u200BАБ01010124\u200BВГ02020235'], true, '필수', '이어 붙은 번호 넷', ['01010123', '02020234', '01010124', '02020235']]
];
const NUMBERS = [ // [원문, 초안, 같은가, 갈래, 까닭]
  ['Дүн 3.05', '평점 3.5', false, '놓침 없음', '소수는 한 수'],
  ['Дүн 3.05,4.5', '평점 3.5,4.05', false, '놓침 없음', '점 · 쉼표가 섞이면 쉼표에서 나눠 다시 읽는다'],
  ['Дүн 3.05, 4.5', '평점 3.5, 4.05', false, '놓침 없음', '소수 둘'],
  ['Дүн 3,05', '평점 3.05', true, '놓침 없음', '소수 쉼표 = 점'],
  ['Дүн 3.5,4.5', '평점 3.5, 4.5', true, '놓침 없음', '목록의 빈칸 유무'],
  ['Математик 85 90 90', '수학 85 85 90', false, '놓침 없음', '같은 숫자의 개수'],
  ['85 90 90', '90 85 90', true, '놓침 없음', '차례는 보지 않는다'],
  ['1,000,000 төгрөг', '1000000투그릭', true, '놓침 없음', '쉼표 천 단위'],
  ['1,234.5', '1234.5', true, '놓침 없음', '천 단위 + 소수'],
  ['5 000 000 төгрөг', '5,000,000 투그릭', true, '놓침 없음', '빈칸 천 단위는 이어 읽기로'],
  ['100 100 100', '100, 100, 100', true, '놓침 없음', '점수 셋은 따로 읽기로'],
  ['5 000 000', '5 000', false, '놓침 없음', '자릿수가 다른 금액'],
  ['2026.06.15', '2026년 6월 15일', true, '놓침 없음', '해.달.날'],
  ['15.06.2026', '2026년 6월 15일', true, '놓침 없음', '날.달.해'],
  ['2026.06 сар', '2026년 6월', true, '놓침 없음', '해.달'],
  ['арван хоёрдугаар анги', '12학년', true, '놓침 없음', '몽골어 서수'],
  ['XII анги', '12학년', true, '놓침 없음', '로마 숫자'],
  ['ХII анги', '12학년', true, '놓침 없음', '키릴 Х로 시작한 로마 숫자'],
  ['TOPIK II түвшин', 'TOPIK \u2161 합격', true, '놓침 없음', '로마 숫자 글자'],
  ['TOPIK II түвшин', 'TOPIK II에 합격', true, '놓침 없음', '뒤에 한글 조사'],
  ['TOPIK I passed', 'TOPIK에 합격했습니다', false, '놓침 없음', '서류에서 혼자 선 I는 늘 숫자'],
  ['Төгссөн огноо: 2026.03.07', '졸업일: 2026년 7월 3일', false, '놓침 없음', '달 · 날이 바뀐 날짜'],
  ['07.03.2026', '2026년 3월 7일', true, '놓침 없음', '날.달.해'],
  ['Онооны зөрүү: −3.5', '점수 차이: +3.5', false, '놓침 없음', '빼기 부호'],
  ['D-2 виз', 'D-2 비자', true, '놓침 없음', '글자 뒤의 줄표는 부호가 아니다'],
  ['Х анги', '학년', false, '놓침 없음', '혼자 선 키릴 Х + 학년 낱말은 10'],
  ['Х анги', '10학년', true, '놓침 없음', '혼자 선 키릴 Х + 학년 낱말은 10'],
  ['Х АНГИ', '학년', false, '놓침 없음', '학년 낱말의 대문자'],
  ['Ханги боомт', '항기 국경검문소', true, '놓침 없음', '지명 속의 「анги」는 학년이 아니다'],
  ['Онооны зөрүү−3.5', '점수 차이: +3.5', false, '놓침 없음', '글자에 붙은 빼기 기호'],
  ['2026.03.07-2026.03.09', '2026년 3월 7일부터 2026년 3월 9일까지', true, '놓침 없음', '날짜 사이의 범위 줄표는 부호가 아니다'],
  ['Бүртгэл: 3 сарын 7, дахин бүртгэл: 9 сарын 10–11', '등록은 3월 7일, 추가 등록은 9월 10~11일', true, '놓침 없음', '날 범위'],
  ['9 сарын 10–11', '9월 10-11일', true, '놓침 없음', '날 범위의 줄표는 부호가 아니다'],
  ['9 сарын 10-11', '9월 10~11일', true, '놓침 없음', '날 범위의 줄표는 부호가 아니다'],
  ['Онооны зөрүү [-3.5]', '점수 차이 [+3.5]', false, '놓침 없음', '괄호 뒤의 줄표는 부호'],
  ['2026\t−3.5', '2026\t+3.5', false, '놓침 없음', '빼기 기호 −는 늘 부호'],
  ['Х ангид сурдаг', '10학년에 재학 중이다', true, '놓침 없음', '학년 낱말의 격 어미'],
  ['Х-Р АНГИ', '학년', false, '놓침 없음', '대문자 서수 접사'],
  ['2026 -3.5', '2026 +3.5', true, '한계', '빈칸 뒤 줄표는 범위와 못 가른다(빼기 기호 −는 잡는다)'],
  ['Дүн 3.00', '평점 3.0', false, '지나친 알림', '소수부 끝 0을 지우지 않는다'],
  ['6.10', '6월 10일', false, '지나친 알림', '해 없는 달.날은 소수로 읽는다'],
  ['6.10', '6.1', false, '지나친 알림', '날짜일 수도 소수일 수도 있다'],
  ['90 100', '90,100', true, '한계', '쉼표 천 단위로 읽힌다'],
  ['Дүн 2024.5', '점수 2024.05', true, '한계', '1900~2099의 소수는 해.달로 읽힌다'],
  ['Утас 0011234', '전화 11234', true, '한계', '앞 0은 지운다']
];
const TALK_I = [ // 대화 글의 혼자 선 I [글, 읽는 숫자, 갈래]
  ['I have TOPIK 3', ['3'], '놓침 없음'], ["I've passed TOPIK 3", ['3'], '놓침 없음'], ['what should I do', [], '놓침 없음'],
  ['TOPIK I에 합격', ['1'], '놓침 없음'], ['Topik I өгсөн', ['1'], '놓침 없음'], ['Level I’s minimum', ['1'], '놓침 없음'], ['I-р курс', ['1'], '놓침 없음'],
  ['I курс, анги I, II улирал', ['1', '2'], '놓침 없음'], ['vi', [], '놓침 없음'],
  ["I'm asking about TOPIK. I've taken it twice.", [], '놓침 없음'], ["For TOPIK I've taken 3", ['3'], '놓침 없음'],
  ['For TOPIK I took 3', ['1', '3'], '지나친 알림'], ['KAIST I want', ['1'], '지나친 알림']
];

test('약속 표: 가리기', () => {
  for (const [why, line] of MASK_HIDE) {
    assert.ok(serverMask([line])[0].includes(SERVER_TOKEN), `서버가 가린다: ${why}`);
    assert.equal(maskLines([line]).slots.length, 1, `앱이 가린다: ${why}`);
  }
  for (const [why, line] of MASK_KEEP) assert.deepEqual(serverMask([line]), [line], `가리지 않는다: ${why}`);
  assert.deepEqual(serverMask(['Регистрийн дугаар УК', '96031511 гэсэн']), ['Регистрийн дугаар УК', `${SERVER_TOKEN} гэсэн`], '두 줄로 갈린 번호');
  assert.deepEqual(serverMask(['Регистрийн дугаар РДАБ', '01031512']), ['Регистрийн дугаар РДАБ', SERVER_TOKEN], '꼬리표 뒤 글자 둘 + 다음 줄 숫자');
  assert.deepEqual(serverMask(['АБ0103', '1512 гэж']), [`АБ${SERVER_TOKEN}`, `${SERVER_TOKEN} гэж`], '숫자가 두 줄로 갈림');
  assert.deepEqual(serverMask(['АБ０１０３', '1512']), [`АБ${SERVER_TOKEN}`, SERVER_TOKEN], '전각 숫자가 두 줄로 갈림');
  assert.deepEqual(serverMask(['Төрсөн он: 2008', '2026 онд төгссөн']), ['Төрсөн он: 2008', '2026 онд төгссөн'], '두 줄의 해는 번호가 아니다');
  assert.deepEqual(serverMask(['ТӨРСӨН ОН: 2008', '2026 онд төгссөн']), ['ТӨРСӨН ОН: 2008', '2026 онд төгссөн'], '대문자 제목의 해도 번호가 아니다');
  assert.deepEqual(serverMask(['Регистрийн дугаар аб0103', '1512']), [`Регистрийн дугаар аб${SERVER_TOKEN}`, SERVER_TOKEN], '등록번호 낱말 뒤의 소문자 갈린 번호');
  assert.deepEqual(serverMask(['Регистрийн дугаар', 'АБ 0103', '1512']), ['Регистрийн дугаар', `АБ ${SERVER_TOKEN}`, SERVER_TOKEN], '등록번호 낱말이 윗줄에 있다');
  assert.deepEqual(serverMask(['Регистрийн дугаар: АБ01031512, Төрсөн он: 2008', '2026 онд төгссөн']), [`Регистрийн дугаар: ${SERVER_TOKEN}, Төрсөн он: 2008`, '2026 онд төгссөн'], '앞 칸의 등록번호 낱말이 뒤 칸의 해를 번호로 만들지 않는다');
  for (const lines of [['Регистрийн дугаар байхгүй', 'он: 2008', '2026 онд төгссөн'], ['Регистрийн дугаар: —, Төрсөн он: 2008', '2026 онд төгссөн'],
    ['Регистрийн дугаар байхгүй', 'ОН: 2008', '2026 онд төгссөн'], ['Регистрийн дугаар', 'нь 1203', '4567 төгрөг'],
    ['Регистрийн дугаар байхгүй', 'Төлбөр нь 1203', '1500 төгрөг'], ['Регистрийн дугаар: —, Төлбөр нь 1203', '1500 төгрөг']]) {
    assert.deepEqual(serverMask(lines), lines, `해 · 금액 조각은 번호가 아니다: ${lines.join(' / ')}`);
  }
  assert.deepEqual(serverMask(['Регистрийн дугаар №1: аб0103', '1512']), [`Регистрийн дугаар №1: аб${SERVER_TOKEN}`, SERVER_TOKEN], '표제에 순번 숫자가 있어도');
  assert.deepEqual(serverMask(['Регистрийн дугаар: АБ', '01031512 он: 2026']), ['Регистрийн дугаар: АБ', `${SERVER_TOKEN} он: 2026`], '여덟 자 숫자 뒤의 다음 칸 해 표제는 해 꼴이 아니다');
  assert.deepEqual(serverMask(['Регистрийн дугаар: АБ0103', '2012 он: 2026']), [`Регистрийн дугаар: АБ${SERVER_TOKEN}`, `${SERVER_TOKEN} он: 2026`], '뒤 칸의 해 표제 때문에 갈린 번호를 놓치지 않는다');
  assert.deepEqual(serverMask(['등록번호는 аб0103', '1512']), [`등록번호는 аб${SERVER_TOKEN}`, SERVER_TOKEN], '한국어 조사가 붙은 등록번호 낱말');
  assert.deepEqual(serverMask(['Регистрийн', 'дугаар аб0103', '1512']), ['Регистрийн', `дугаар аб${SERVER_TOKEN}`, SERVER_TOKEN], '줄바꿈된 표제');
  assert.deepEqual(serverMask(['Регистрийн', '(дугаар) аб0103', '1512']), ['Регистрийн', `(дугаар) аб${SERVER_TOKEN}`, SERVER_TOKEN], '괄호 안 표제 뒷말');
  assert.deepEqual(serverMask(['Registration numbers: аб0103', '1512']), [`Registration numbers: аб${SERVER_TOKEN}`, SERVER_TOKEN], '복수형 표제 뒷말');
  assert.deepEqual(serverMask(['АБ0103', '2012 он: 2026']), [`АБ${SERVER_TOKEN}`, `${SERVER_TOKEN} он: 2026`], '낱말 없이도 해 낱말 뒤 「:」은 새 칸 표제');
  assert.deepEqual(serverMask(['Регистрийн дугаар: АБ0103', '2012 онд төгссөн']), [`Регистрийн дугаар: АБ${SERVER_TOKEN}`, `${SERVER_TOKEN} онд төгссөн`], '등록번호 낱말이 있으면 해 구문이어도 더 가리는 쪽');
  assert.deepEqual(serverMask(['АБ0103', '2012\tон\t2026']), ['АБ0103', '2012\tон\t2026'], '탭은 빈칸: 낱말 없이 해 구문이면 잇지 않는다');
  assert.deepEqual(serverMask(['АБ0103', '20\t12 онд']), ['АБ0103', '20\t12 онд'], '낱말 없이 띄어 쓴 숫자 조각은 잇지 않는다');
  assert.deepEqual(serverMask(['Регистрийн дугаар:\tАБ0103', '1512\tТөгссөн']), [`Регистрийн дугаар:\tАБ${SERVER_TOKEN}`, `${SERVER_TOKEN}\tТөгссөн`], '가린 줄의 탭은 남긴다');
  assert.deepEqual(serverMask(['Нэр\tАБ01010123\tУБ']), [`Нэр\t${SERVER_TOKEN}\tУБ`], '한 줄 안의 탭은 칸 경계: 이웃 칸 글자를 붙이지 않는다');
  assert.deepEqual(serverMask(['АБ01010123\tСургууль']), [`${SERVER_TOKEN}\tСургууль`], '번호 뒤의 탭을 남긴다');
  assert.deepEqual(serverMask(['АБ 0101\t0123']), [SERVER_TOKEN], '탭은 빈칸: 띄어 쓴 생년월일 꼴 번호');
  assert.deepEqual(serverMask(['аб', '01010123']), ['аб', SERVER_TOKEN], '글자 둘뿐인 줄 다음의 여덟 자리(소문자도)');
  assert.deepEqual(serverMask(['аб0101', '0123']), [`аб${SERVER_TOKEN}`, SERVER_TOKEN], '글자 둘과 숫자뿐인 줄(소문자도)');
  assert.deepEqual(serverMask(['он', '20080101']), ['он', '20080101'], '「он」만 있는 줄은 번호 글자가 아니다');
  assert.deepEqual(serverMask(['Бат\tУБ\t20191130']), ['Бат\tУБ\t20191130'], '탭을 넘는 붙은 꼴은 생년월일 꼴일 때만(도시 코드와 날짜)');
  assert.deepEqual(serverMask(['УБ\t01010123']), ['УБ\t01010123'], '탭이 그대로 온 글: 낱말 없이 글자 칸과 숫자 칸은 잇지 않는다');
  assert.deepEqual(serverMask(['УБ 01010123']), [SERVER_TOKEN], '빈칸이면 대문자 둘 + 빈칸 + 숫자 여덟');
  assert.deepEqual(serverMask(['Регистр:\tАБ\t01010123']), [`Регистр:\t${SERVER_TOKEN}`], '등록번호 낱말 뒤에서는 칸을 넘는다');
  assert.deepEqual(serverMask(['АБ0101\t 0123']), [SERVER_TOKEN], '탭은 빈칸: 띄어 쓴 생년월일 꼴 숫자');
  assert.deepEqual(serverMask(['Нэр\tУБ\t99121234', 'УБ\t1205\t 1730']), ['Нэр\tУБ\t99121234', 'УБ\t1205\t 1730'], '탭이 그대로 온 글: 글자 칸과 숫자 칸');
  assert.deepEqual(serverMask(['Миний дугаар аб', '01010123']), ['Миний дугаар аб', SERVER_TOKEN], '줄 끝 글자 둘 다음 줄이 숫자 여덟 자뿐');
  assert.deepEqual(serverMask(['Нэр\tУБ\t99123456']), ['Нэр\tУБ\t99123456'], '탭이 그대로 온 글: 도시 칸과 전화 칸(허용)');
  assert.deepEqual(serverMask(['Регистр: АБ0101\t 0123']), [`Регистр: ${SERVER_TOKEN}`], '표제 뒤 숫자 사이의 탭과 빈칸');
  assert.deepEqual(serverMask(['АБ:0101', '0123']), [`АБ:${SERVER_TOKEN}`, SERVER_TOKEN], '글자 둘과 숫자뿐인 줄은 사이 기호를 받는다');
  for (const lines of [['За!', '01010123'], ['Төлбөр нь', '20250315 өдөр'], ['Загвар: аб', '01010123 / 01010124'], ['Энэ хүсэлтийн дугаар мөн үү', '24061523']]) {
    assert.deepEqual(serverMask(lines), lines, `번호가 아닌 두 줄: ${JSON.stringify(lines)}`);
  }
  assert.deepEqual(serverMask(['АБ0103', '20\t12\tон\t2026']), ['АБ0103', '20\t12\tон\t2026'], '낱말 없이 띄어 쓴 숫자 조각은 잇지 않는다');
  assert.deepEqual(serverMask(['Регистрийн дугаар: АБ0103\t', '\t1512\tТөгссөн']), [`Регистрийн дугаар: АБ${SERVER_TOKEN}\t`, `\t${SERVER_TOKEN}\tТөгссөн`], '줄 앞뒤의 탭은 조각 밖');
  assert.deepEqual(serverMask(['АБ0103 ', ' 1512']), [`АБ${SERVER_TOKEN} `, ` ${SERVER_TOKEN}`], '줄 앞뒤의 빈칸은 조각 밖');
  for (const lines of [['Загвар: АБ0103', '\t2012 онд үйлдвэрлэсэн'], ['Загвар: АБ0103', '\t2012 оных'], ['Загвар: АБ0103', ' 2012 онд']]) {
    assert.deepEqual(serverMask(lines), lines, `앞 칸이 비어도 해 구문은 그대로: ${JSON.stringify(lines)}`);
  }
  const dots = ['Registration', '.'.repeat(50_000) + 'Notes: аб0103', '1512 төгрөг'], started = Date.now();
  assert.deepEqual(serverMask(dots), dots, '긴 기호 줄도 표제가 아니다');
  assert.ok(Date.now() - started < 2000, `긴 기호 줄 검사가 선형이어야 한다(${Date.now() - started}ms)`);
  for (const lines of [['Registration', 'Notes: аб0103', '1512 төгрөг'], ['Registration Notes: аб0103', '1512 төгрөг'], ['Загвар: АБ0103', '2012 онд үйлдвэрлэсэн'],
    ['Registration: 2026-11-30', 'No: аб0103', '1512 төгрөг'], ['Загвар: АБ0103', '2012 оных'], ['Загвар: АБ0103', '2012 ОНЫ загвар']]) {
    assert.deepEqual(serverMask(lines), lines, `등록번호가 아닌 칸: ${lines.join(' / ')}`);
  }
  assert.ok(serverMask(['⟦АБ01031512⟧'])[0].includes(SERVER_TOKEN), '자리표 괄호 안의 번호');
  const split = maskLines(['Регистр: АБ01031512', 'АБ', '01031512']);
  assert.deepEqual(split.lines, [`Регистр: ${token(1)}`, 'АБ', token(2)], '갈린 조각은 한 줄짜리 같은 번호와 자리표를 함께 쓰지 않는다');
  assert.equal(restoreTokens(split.lines[2], split.slots, '[가림]'), '01031512');
  const { lines, slots } = maskLines(['Сурагч АБ12345678', `Багш ${token(1)}`, 'дахин аб-12345678']);
  assert.deepEqual(lines, [`Сурагч ${token(1)}`, 'Багш [R1]', `дахин ${token(1)}`], '학생이 쓴 자리표 꼴은 보통 대괄호, 같은 번호는 같은 자리표');
  assert.equal(restoreTokens(lines[1], slots, '[가림]'), 'Багш [R1]', '다른 줄의 번호로 되돌려지지 않는다');
  assert.deepEqual(maskLines(['РД: АБ - 12345678']).slots, ['АБ - 12345678'], '자리표는 원문 그대로의 값으로 되돌린다');
});

test('약속 표: 가리기 경계(탭 · 줄, 설계 검토 path-mask-boundary-20261130)', () => {
  for (const [no, lines, hide, grade, why, gone = []] of MASK_CONTRACT) {
    const out = serverMask(lines), text = out.join('\n');
    if (!hide) { assert.deepEqual(out, lines, `${no} ${grade} 그대로: ${why}`); continue; }
    assert.ok(gone.length && out.some((l, i) => l !== lines[i]), `${no} 가림 줄은 사라질 조각을 적는다`);
    for (const g of gone) assert.ok(!text.includes(g), `${no} ${grade} 가림: ${why} — 「${g}」이 남았다: ${JSON.stringify(out)}`);
    const app = maskLines(lines);
    for (const g of gone) assert.ok(!app.lines.join('\n').includes(g), `${no} 앱도 가린다: ${g}`);
    // 숨은 글자는 가린 줄에서 지워진다(약속). 되돌린 글은 숨은 글자를 지운 원문과 같아야 한다.
    assert.equal(restoreTokens(app.lines.join('\n'), app.slots, '?'), lines.join('\n').replace(/\u200B/g, ''), `${no} 자리표를 원문 그대로 되돌린다`);
  }
  assert.deepEqual(serverMask(['Регистрийн дугаар', 'АБ', '0101', '0123']), ['Регистрийн дугаар', 'АБ', SERVER_TOKEN, SERVER_TOKEN], '세 조각은 저마다 가린다');
  assert.deepEqual(serverMask(['Регистр: УБ', '(96031511)']), ['Регистр: УБ', `(${SERVER_TOKEN})`], '숫자 앞뒤의 기호는 남긴다');
  assert.deepEqual(serverMask(['Регистрийн дугаар: 96031511']), [`Регистрийн дугаар: ${SERVER_TOKEN}`], '표제는 남기고 숫자만');
  assert.deepEqual(serverMask(['Нэр\tАБ01010123\tУБ']), [`Нэр\t${SERVER_TOKEN}\tУБ`], '탭은 제자리에 남는다');
  assert.deepEqual(serverMask(['Регистр: АБ9603', '1511 1500 төгрөг']), [`Регистр: АБ${SERVER_TOKEN}`, `${SERVER_TOKEN} 1500 төгрөг`], '남은 자릿수만 읽고 뒤 금액 칸은 남긴다');
});
test('자리표의 차례: 두 사람의 번호가 뒤바뀐 줄은 같다고 보지 않는다', () => {
  assert.ok(!sameTokens(`Оюутан ${token(1)}, асран хамгаалагч ${token(2)}`, `학생 ${token(2)}, 보호자 ${token(1)}`));
  assert.ok(sameTokens(`Оюутан ${token(1)}, асран хамгаалагч ${token(2)}`, `학생 ${token(1)}, 보호자 ${token(2)}`));
});

test('약속 표: 숫자 대조(번역 초안)', () => {
  for (const [a, b, same, kind, why] of NUMBERS) assert.equal(sameNumbers(a, b), same, `${kind} · ${why}: ${a} | ${b}`);
});

test('약속 표: 대화 글의 혼자 선 I', () => {
  for (const [text, want, kind] of TALK_I) assert.deepEqual([...digitSet(text)].sort(), want, `${kind}: ${text}`);
});

test('괄호 속 키릴 원문을 역번역 전에 뺀다', () => {
  assert.equal(stripOriginals('성명: 바타인 테무렌(Батын Тэмүүлэн)'), '성명: 바타인 테무렌');
  assert.equal(stripOriginals('수학 (기초)'), '수학 (기초)');
});

test('붙여 넣기: 빈 줄 · 공백 정리, 한도와 언어', () => {
  const ok = splitPasted('  Овог нэр:   Батын Тэмүүлэн \r\n\r\n Математик\u200B 85 \n');
  assert.equal(ok.error, null);
  assert.deepEqual(ok.lines, ['Овог нэр: Батын Тэмүүлэн', 'Математик 85']);
  assert.equal(splitPasted('   ').error, 'empty');
  assert.equal(splitPasted('Монгол').error, 'short');
  assert.equal(splitPasted('This is an English certificate of graduation').error, 'language');
  assert.equal(splitPasted(Array.from({ length: MAX_LINES + 1 }, () => 'Математик 85').join('\n')).error, 'lines');
  assert.equal(splitPasted('Математик '.repeat(40)).error, 'line');
  assert.equal(splitPasted(Array.from({ length: 30 }, () => 'Монгол хэл ба уран зохиол '.repeat(6)).join('\n')).error, 'total');
  assert.ok(mongolianEnough(['Математик 85 A']));
  assert.deepEqual(splitPasted('ДҮНГИЙН ХУУДАС\nМатематик\t72\t96\tА').lines, ['ДҮНГИЙН ХУУДАС', 'Математик 72 96 А'], '표의 탭은 빈칸이 된다');
  assert.equal(splitPasted('Овог: Бат\nРД: УБ 01234567').error, 'short', '길이는 등록번호를 가린 꼴로 잰다(서버와 같게)');
});

test('요청 몸: 정한 꼴만, 동의 · 나이 · 보호자', () => {
  const body = { action: 'translate', request_id: RID, kind: 'grad', lines: SRC, consent };
  assert.equal(validateTranslateRequest(body).kind, 'grad');
  const bad = (patch, code = 'INVALID_TRANSLATE_REQUEST') => assert.throws(() => validateTranslateRequest({ ...body, ...patch }), { code });
  bad({ extra: 1 });
  bad({ kind: 'family' });
  bad({ request_id: 'x' });
  bad({ consent: { ...consent, age: 'teen' } }, 'INVALID_TRANSLATE_REQUEST');
  assert.equal(validateTranslateRequest({ ...body, consent: { ...consent, age: 'teen', guardian: true } }).consent.guardian, true);
  bad({ consent: { ...consent, guardian: true } });
  bad({ consent: { ...consent, v: 2 } });
  bad({ lines: [' Математик 85 ', 'Физик 90 ба бусад'] });
  bad({ lines: ['Математик\u202E 85 бусад хичээл'] });
  bad({ lines: ['Монгол'] });
  bad({ lines: ['Graduation certificate of the school'] }, 'NOT_MONGOLIAN');
  bad({ lines: Array.from({ length: 11 }, () => 'Монгол хэл ба уран зохиол '.repeat(14).trim()) });
  const check = { ...body, action: 'check', drafts: SRC.map(() => '초안 줄') };
  assert.equal(validateTranslateRequest(check).drafts.length, SRC.length);
  assert.throws(() => validateTranslateRequest({ ...check, drafts: ['하나'] }), { code: 'INVALID_TRANSLATE_REQUEST' });
  assert.throws(() => validateTranslateRequest({ ...body, drafts: [] }), { code: 'INVALID_TRANSLATE_REQUEST' }, 'translate에는 drafts가 없다');
  assert.ok(MAX_TOTAL_CHARS >= 4000);
});

test('모델 출력 검사: 줄 수 · 차례 · 길이 · 값', () => {
  const ok = { lines: SRC.map((_, i) => ({ i, ko: '줄 ' + i, flag: i === 1 ? 'name' : 'none' })) };
  assert.equal(checkTranslationOutput(ok, SRC).length, SRC.length);
  assert.equal(checkTranslationOutput({ lines: ok.lines.slice(1) }, SRC), null);
  assert.equal(checkTranslationOutput({ lines: ok.lines.map((l, i) => ({ ...l, i: i ? i : 3 })) }, SRC), null);
  assert.equal(checkTranslationOutput({ lines: ok.lines.map((l) => ({ ...l, ko: '가'.repeat(500) })) }, SRC), null);
  assert.equal(checkTranslationOutput({ lines: ok.lines.map((l) => ({ ...l, flag: 'verified' })) }, SRC), null);
  assert.deepEqual(checkTranslationOutput({ lines: [{ i: 0, ko: '수학\t72\t96\tA', flag: 'none' }] }, ['Математик 72 96 А']), [{ i: 0, ko: '수학 72 96 A', flag: 'none' }], '모델 출력의 탭은 빈칸');
  assert.deepEqual(checkBackOutput({ lines: [{ i: 0, mn: 'Математик\t72\t96' }] }, ['수학 72 96']), [{ i: 0, mn: 'Математик 72 96' }]);
  assert.equal(splitPasted('Төгссөн он: 2026, Е\u200B̈ үсэг\tбүхий нэр').lines[0], 'Төгссөн он: 2026, Ё үсэг бүхий нэр', '숨은 글자를 지운 뒤 NFC');
  assert.equal(checkTranslationOutput({ lines: ok.lines.map((l) => ({ ...l, extra: 1 })) }, SRC), null);
  assert.equal(checkBackOutput({ lines: [{ i: 0, mn: 'Тест' }] }, ['테스트']).length, 1);
  assert.equal(checkBackOutput({ lines: [{ i: 0, mn: '' }] }, ['테스트']), null);
  assert.deepEqual(checkCompareOutput({ lines: [{ i: 0, verdict: 'same', reason: 'meaning' }] }, 1), [{ i: 0, verdict: 'same', reason: 'none' }]);
  assert.equal(checkCompareOutput({ lines: [{ i: 0, verdict: 'ok', reason: 'none' }] }, 1), null);
});

test('답 검사와 화면 줄: 걸린 줄의 까닭, 토큰이 어긋난 줄은 되돌리지 않는다', () => {
  const { lines: masked, slots } = maskLines(SRC);
  const reply = validateTranslateReply({ ok: true, scope: 'synk-path', action: 'translate', prompt: 'path-translate-v1', status: 'done', remaining: 9,
    lines: [{ i: 0, ko: '완전 중등교육 증서', flag: 'term' }, { i: 1, ko: '성명: 바타인 테무렌(Батын Тэмүүлэн)', flag: 'name' },
      { i: 2, ko: '등록번호: 없음', flag: 'none' }, { i: 3, ko: '졸업 연도: 2026년 6월 16일', flag: 'none' }] }, masked.length);
  const check = validateCheckReply({ ok: true, scope: 'synk-path', action: 'check', prompt: 'path-translate-v1', status: 'done', remaining: 8, compared: true,
    lines: masked.map((_, i) => ({ i, back: i === 3 ? 'Төгссөн он: 2026 оны 6 сарын 16' : 'Тест', verdict: i === 3 ? 'differs' : 'same', reason: i === 3 ? 'meaning' : 'none' })) }, masked.length);
  const rows = draftRows(masked, reply.lines, check.lines, slots, '[가림]');
  assert.deepEqual(rows[0].reasons, ['term']);
  assert.deepEqual(rows[1].reasons, ['name']);
  assert.deepEqual(rows[2].reasons, ['id'], '토큰이 빠진 줄(토큰 번호는 숫자로 세지 않는다)');
  assert.equal(rows[2].source, 'Регистрийн дугаар: УБ01234567', '원문 칸은 되돌린다');
  assert.deepEqual(rows[3].reasons, ['numbers', 'differs']);
  assert.throws(() => validateTranslateReply({ ok: true, scope: 'synk-path', action: 'translate', prompt: 'x', status: 'limit', remaining: 0, lines: [{ i: 0, ko: 'a', flag: 'none' }] }, 1), { code: 'INVALID_TRANSLATE_REPLY' });
  assert.equal(validateTranslateReply({ ok: true, scope: 'synk-path', action: 'translate', prompt: 'x', status: 'limit', remaining: 0, lines: [] }, 4).status, 'limit');
  assert.throws(() => validateCheckReply({ ok: true, scope: 'synk-path', action: 'translate', prompt: 'x', status: 'done', remaining: 0, lines: [] }, 0), { code: 'INVALID_TRANSLATE_REPLY' });
  const noCheck = draftRows(masked, reply.lines, null, slots, '[가림]');
  assert.equal(noCheck[3].back, null);
  assert.deepEqual(noCheck[3].reasons, ['numbers']);
  const two = maskLines(['РД: УБ01234567', 'Эцгийн РД: УБ76543210']);
  const swapped = draftRows(two.lines, [{ i: 0, ko: `등록번호: ${token(1)}`, flag: 'none' }, { i: 1, ko: `부의 등록번호: ${token(2)}`, flag: 'none' }],
    [{ i: 0, back: `РД: ${token(2)}`, verdict: 'same', reason: 'none' }, { i: 1, back: `Эцгийн РД: ${token(2)}`, verdict: 'same', reason: 'none' }], two.slots, '[가림]');
  assert.equal(swapped[0].back, 'РД: [가림]', '역번역의 토큰이 원문과 어긋나면 다른 줄의 번호를 되돌리지 않는다');
  assert.equal(swapped[1].back, 'Эцгийн РД: УБ76543210');
});
