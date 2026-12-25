/**
 * OpenAI API 키 차례와 부르기 — GPT Pro 구독의 월 API 크레딧을 쓰는 도구(`tools/GPT콘티굽기.mjs` · `tools/GPT시험관.mjs` · 받아쓰기 ·
 * `tools/lib/그림눈.js`와 `tools/lib/뜻검사GPT.js`의 API 크레딧 길)가 같이 쓴다.
 *
 * 차례: OPENAI_KEY_FILE 하나(시험 · 손으로 고를 때) → 키 목록 ~/SYNK_보안/openai_키목록.json(`[{이름, 파일, 까지?, 안씀?}]`, 파일은 목록 옆
 * 상대 경로, 「까지」 날 한국 시각 0시부터 그 키는 건너뛴다) → ~/SYNK_보안/openai.txt 하나. 키 값은 찍지 않는다.
 * 부르는 도구가 용도(예: '콘티')를 주면 「안씀」 배열에 그 용도가 든 키는 건너뛴다 — 크레딧을 다른 일 몫으로 남길 때 쓴다.
 * 한 키가 크레딧 바닥(429 credit_balance_exhausted) · 키 거절(401) · 권한 없음(403)이면 다음 키로 다시 부른다 — 모두 결제 수단 없는
 * 무료 크레딧 조직이라 돈 드는 길이 아니다. 속도 제한 · 서버 오류 · 그 밖의 오류는 넘기지 않고 멈춘다. 마지막 키까지 바닥이면 코드 3.
 * 시험은 SYNK_OPENAI_BASE로 가짜 서버를, SYNK_OPENAI_KEYLIST로 임시 키 목록을 준다.
 * 2026-11-03 유호님 「openai크레딧은 다른데 쓰지말고 여기에만 써」: 월 API 크레딧은 WORLD 말하기 받아 적기 몫이다. 용도 '말하기'가 아니면
 * 키를 내주지 않고 코드 3(쓸 크레딧 없음)으로 멈춘다 — 콘티 굽기는 그 자리에서 구독 경로로 넘어가고, 시험관 · 상황극 시제품은 부르지 않는다.
 * 가짜 서버 · 임시 키 목록을 준 시험은 크레딧을 쓰지 않으므로 막지 않는다.
 * 2026-11-05 유호님 「앞으로 오픈ai api는 받아쓰기인가? 그거에 쓰기로하자」: 같은 결정을 다시 확인했다. 이 문을 피해 가던 옛 도구도 막고, 새 길이 생기면 tests/오픈AI크레딧길.test.mjs가 잡는다.
 * 같은 날(11-03) 유호님 「일단 제공되는 무료크레딧안에서 해결하자」: 「제2의 나」 사진 아바타 시범(용도 '사진')은 받아 적기 몫을 먼저 떼고 남은
 * 만큼만 쓴다. 사진 몫 파일(~/SYNK_보안/openai_사진몫.json — 주기 · 월 크레딧 · 지난 주기 받아 적기 실사용)로 상한을 셈하고, 사진 장부
 * (~/SYNK_보안/openai_사진장부.jsonl)에 부를 때마다 어림을 먼저 적는다. 넘치면 코드 3 — 굽기는 「배송 지연」으로 미루고 돈 드는 길로 돌리지 않는다.
 * 돈이 들지 않는 부르기(파일 지우기 · 결과 받기)는 어림 0으로 불러 막지 않는다 — 학생 사진 지우기가 몫 때문에 멈추면 안 된다.
 * 주기 끝 25시간 안에는 돈 드는 사진 부르기를 막는다(그때 낸 일괄 묶음은 다음 주기 크레딧으로 청구될 수 있음). PC의 용도 「사진」은
 * 대역 시험 · 시범 준비까지다 — 서버 길(talk 원장 · 주기 상한 문)을 켠 뒤에는 끄거나 그 합을 서버 상한에서 뺀다(설계 5절, Fable 설계 검토 5).
 * 2026-12-02 유호님 「GPT 구독제 한도 없으면 이렇게 적용해줘」: GPT 구독 몫이 다 찬 날의 GPT 검수(용도 '검수')가 이 문의 셋째 쓰임이다.
 * 크레딧용도 목록에 넣지 않고 따로 지난다 — 차례로부르기({용도: '검수'})와 검수키등록만 받고(키차례('검수')는 키를 내주지 않는다), OPENAI_KEY_FILE은 듣지 않는다.
 * 허용 목록(~/SYNK_보안/openai_검수몫.json, 문판 2 — 검수조직마다 키지문 · 31일 상한 · 하루 상한 · 결제 수단 없음을 확인한 날, 모델별 단가)에 적힌
 * 조직의 키만 쓰고, 파일이 없거나 문판이 이 도구와 다르거나 검수조직이 없거나 그 모델의 단가가 없으면 부르지 않는다(코드 3). 문판이 다르면 닫히므로
 * 이 판을 따라오지 않은 사본의 옛 문은 새 꼴의 허용 목록을 읽지 못하고 생략으로 돌아간다(설계 검토 12-02 물음 1의 다). 옛 칸 「조직」이 함께 남은
 * 허용 목록은 옛 문이 그 칸을 읽을 수 있어 받지 않는다(12-03 GC9).
 * 조직마다 장부(~/SYNK_보안/openai_검수장부.jsonl) 잠금 안에서 허용 목록 · 키 목록 · 키 값을 다시 읽어 그 이름이 아직 쓸 수 있는지(목록에 있음 ·
 * 안씀 · 확인일 · 키지문 · 시험 키 · 모델 단가) 보고, 그 키의 청구 조직 표(조직표)를 장부에서 찾아 방금 읽은 상한으로 위 어림(요청 바이트 + 출력
 * 상한 × 단가)을 대 본 뒤 예약으로 적는다. 그래서 부르는 도중에 허용 목록에서 뺀 조직, 「안씀」에 검수를 넣은 키, 키 파일을 바꾼 키에는 보내지 않는다.
 * 낮춘 상한은 그 자리에서 읽은 값으로 판정한다(이미 쓴 값과 이번 어림이 새 상한 안이면 보낸다). 같은 청구 조직의 키가 여럿 적혀 있으면 한 키를
 * 닫아도 다른 키는 열려 있고, 상한은 그 키들 가운데 가장 낮은 값을 함께 쓴다(GC5). 자격을 읽은 뒤 보내기까지의 순간에 고친 것은 그 요청 하나에는
 * 반영되지 않는다.
 * 조직표를 모르는 키로는 검수를 보내지 않는다 — 키를 허용 목록에 적은 뒤 `node tools/lib/오픈AI키.mjs 검수키등록 <이름>`이 작은 요청 하나(예약 반 센트 안)로
 * 응답 머리(openai-organization)를 보고 그 지문을 장부에 적는다. 검수 응답의 머리가 아는 조직표와 다르면 그 값을 장부에 적고(그 키는 그 뒤로 닫힌다)
 * 바탕 응답을 취소하고 예약을 남긴 채 멈춘다. 머리는 본문을 읽기 전에 보므로 본문이 끊겨도 대 본다(GC6). 그 키의 금액 줄은 알려진 두 조직
 * 모두의 합에 든다(GC2). 조직표 값은 장부에만 적고 알림 · 오류 글 · 돌려주는 값에는 싣지 않는다. 합을 내는 규칙은 검수장부합에 있다.
 * 값이 나가는 요청(만들기 POST)은 한 함수로만, 이 부름을 시작할 때 읽은 바탕 주소로만 보낸다(GC1) — 남은 시간이 응답 id를 받을 여유(검수시작여유:
 * 30초와 제한의 20분의 1 가운데 작은 값)보다 적으면 보내지 않고 예약을 취소한다. 물어 받기는 마감까지만 한다(한 번이 1초 안에서 넘길 수 있다).
 * 마감 뒤에는 취소와 지우기만 보낸다. 셋 다 값이 나가지 않는 요청이다.
 * 답을 받으면 실제 토큰 값으로 고친다. 답이나 토큰 수를 못 받으면 예약이 어림 그대로 31일 남는다(어림은 실제의 두 배쯤이다).
 * 답이 45분까지 걸리므로 바탕 모드(background)로 보내고 끝날 때까지 물어 받는다 — Node fetch는 응답 머리를 5분 넘게 기다리지 않는다(12-02 실측 305초).
 * 오류 글에 섞여 오는 가려진 키 조각과 조직 ID는 가리기()로 지운 뒤에 던진다.
 * 시험 자리 불변식(12-02 GPT 검수 GA1): 바탕이 공식 주소면 실제 키 목록 · 허용 목록 · 장부만 쓰고, 시험 자리(SYNK_OPENAI_KEYLIST ·
 * SYNK_OPENAI_REVIEW_BUDGET · SYNK_OPENAI_REVIEW_LEDGER)가 하나라도 켜져 있으면 닫는다. 바탕이 공식 주소가 아니면(SYNK_OPENAI_BASE) 시험 자리
 * 셋이 모두 있어야 하고 `sk-test-`로 시작하는 키만 보낸다 — 실제 키는 어떤 설정으로도 공식 주소 밖으로 나가지 않는다.
 * 승인은 표시 이름이 아니라 키에 묶는다(GA3): 허용 목록의 조직마다 「키지문」(키 값 sha256의 앞 16자)이 지금 키와 같아야 하고,
 * 결제 수단 없음 확인은 「확인유효일수」(기본 40일)가 지나면 다시 봐야 한다(GA4). 요청 몸은 받는 칸만 지나간다(GA5).
 * 묶음의 마감은 한 번만 정한다(다음 조직은 남은 시간만). 한 조직에라도 보낸 뒤의 실패는 「보내기전」이 아니다.
 * 한계(유호님 12-02 승인): 결제 수단 없음을 확인한 뒤에 누가 그 조직에 결제 수단을 붙이는 경우는 코드로 막지 못한다 — 붙이기 전에 허용 목록에서
 * 그 조직을 빼거나 키 목록 「안씀」에 검수를 넣는다(돌고 있는 부름도 그 뒤에 보낼 요청부터 듣는다. 같은 청구 조직에 키를 둘 적었으면 둘 다 막는다).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** 코드: 1 = API 오류 · 2 = 쓰는 법 · 키 파일 문제 · 3 = 크레딧 바닥(돈 드는 길로 돌리지 않음). 상태 = API가 JSON 오류로 답한 HTTP 상태(그때만) */
export class 부르기오류 extends Error {
  constructor(코드, 말, 상태) {
    super(말);
    this.코드 = 코드;
    if (상태 !== undefined) this.상태 = 상태;
  }
}

export const 바탕주소 = () => (process.env.SYNK_OPENAI_BASE || 'https://api.openai.com/v1').replace(/\/$/, '');
const 보안 = () => path.join(os.homedir(), 'SYNK_보안');
export const 목록파일 = () => process.env.SYNK_OPENAI_KEYLIST || path.join(보안(), 'openai_키목록.json');

/** 쓸 키 차례 — 이름과 파일만. 값은 부르기 직전에 읽는다. 용도를 주면 「안씀」에 그 용도가 든 키를 뺀다. */
export function 키차례(용도) {
  return 목록키(용도).쓸;
}

/** OpenAI 월 API 크레딧을 쓸 수 있는 용도 — WORLD 말하기 받아 적기(운영 talk 비밀값과 같은 몫)와, 그 몫을 남긴 만큼의 「제2의 나」 사진 */
export const 크레딧용도 = Object.freeze(['말하기', '사진']);

export const 사진몫파일 = () => process.env.SYNK_OPENAI_PHOTO_BUDGET || path.join(보안(), 'openai_사진몫.json');
export const 사진장부파일 = () => process.env.SYNK_OPENAI_PHOTO_LEDGER || path.join(보안(), 'openai_사진장부.jsonl');
/** 받아 적기 몫 = 지난 주기 실사용의 3배, 적어도 $20 — 학생이 늘어도 한 주기 안에서 받아 적기가 먼저 바닥나지 않게(2026-11-03) */
export const 받아적기몫 = (지난실사용) => Math.max(20, 3 * 지난실사용);
/** 기록 어림은 사용 화면보다 약 26% 낮게 나왔다(10-30 실측) — 장부에는 1.3배로 적는다 */
export const 어림보정 = 1.3;

const 날 = (s) => Date.parse(`${s}T00:00:00+09:00`);

/** 사진 몫 파일을 읽어 지금 주기의 상한을 낸다 — 없거나 주기가 지났거나 숫자가 맞지 않으면 코드 3(사진 굽기를 열지 않음) */
export function 사진몫(지금 = Date.now()) {
  const 파일 = 사진몫파일();
  if (!fs.existsSync(파일)) throw new 부르기오류(3, `사진 몫이 정해지지 않았다 — ${파일}에 주기 · 월 크레딧 · 지난 주기 받아 적기 실사용을 적어야 사진 굽기를 연다(받아 적기가 먼저, 결정 11-03)`);
  let 몫;
  try {
    몫 = JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^﻿/, ''));
  } catch (e) {
    throw new 부르기오류(3, `사진 몫 파일을 읽지 못했다: ${파일} (${e.message})`);
  }
  if (!몫 || typeof 몫 !== 'object' || Array.isArray(몫)) throw new 부르기오류(3, `사진 몫 파일 꼴이 맞지 않다: ${파일} — 맨 위가 {…} 객체여야 한다`);
  const 시작 = 날(몫?.주기?.시작), 끝 = 날(몫?.주기?.끝);
  // 금액은 JSON 숫자만 받는다 — null · 빈 글 · false를 0으로 읽으면 모르는 받아 적기 실사용이 0이 되어 몫이 커진다. 여유만 빠졌을 때 10
  const 크레딧 = 몫?.월크레딧USD, 실사용 = 몫?.받아적기?.지난주기실사용USD, 여유 = 몫 && !('여유USD' in 몫) ? 10 : 몫?.여유USD;
  const 금액 = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  if (![시작, 끝].every(Number.isFinite) || 끝 <= 시작 || ![크레딧, 실사용, 여유].every(금액)) {
    throw new 부르기오류(3, `사진 몫 파일 꼴이 맞지 않다: ${파일} — {주기:{시작,끝}, 월크레딧USD, 받아적기:{지난주기실사용USD}, 여유USD}`);
  }
  if (지금 < 시작 || 지금 >= 끝) throw new 부르기오류(3, `사진 몫의 주기(${몫.주기.시작}~${몫.주기.끝})가 지금이 아니다 — 새 주기의 받아 적기 실사용을 보고 다시 적는다`);
  const 남길 = 받아적기몫(실사용);
  return { 시작, 끝, 상한: Math.max(0, 크레딧 - 남길 - 여유), 남길, 주기: 몫.주기 };
}

/** 이번 주기에 사진 장부에 적힌 합(USD). 금액이 숫자가 아니거나 때를 읽을 수 없는 줄이 하나라도 있으면 쓴 돈을 모르므로 코드 3 */
export function 사진씀(시작, 끝) {
  const 파일 = 사진장부파일();
  if (!fs.existsSync(파일)) return 0;
  let 합 = 0;
  const 깨짐 = (말) => new 부르기오류(3, `사진 장부 줄이 깨졌다(${말}): ${파일} — 고치기 전에는 사진 굽기를 열지 않는다`);
  for (const 줄 of fs.readFileSync(파일, 'utf8').split('\n')) {
    if (!줄.trim()) continue;
    let r;
    try { r = JSON.parse(줄); } catch { throw 깨짐('JSON 아님'); }
    const t = Date.parse(r?.때);
    if (typeof r?.USD !== 'number' || !Number.isFinite(r.USD)) throw 깨짐('USD가 숫자가 아님');
    if (!Number.isFinite(t)) throw 깨짐('때를 읽을 수 없음');
    if (t >= 시작 && t < 끝) 합 += r.USD;
  }
  return 합;
}

/** 사진 부르기 전 몫을 보고 장부에 어림(보정)을 먼저 적는다. 어림 0(지우기 · 받기)은 적지도 막지도 않는다. 적은 값과 때를 돌려준다(되돌림은 같은 때로 — 주기를 넘겨도 같은 주기에서 빠지게). */
function 사진몫잡기(어림USD, 메모) {
  if (typeof 어림USD !== 'number' || !Number.isFinite(어림USD) || 어림USD < 0) {
    throw new 부르기오류(2, '용도 「사진」은 어림USD(이 부르기의 어림 값, 지우기 · 받기는 0)를 숫자로 줘야 한다');
  }
  if (어림USD === 0) return null;
  const { 시작, 끝, 상한, 남길, 주기 } = 사진몫();
  // 주기 끝 25시간 안에 낸 일괄 묶음은 다음 주기 크레딧으로 청구될 수 있어 그 주기 받아 적기 몫을 먹는다(Fable 설계 검토 11-03 밤)
  if (Date.now() + 25 * 3600 * 1000 >= 끝) {
    throw new 부르기오류(3, `사진 몫 주기 끝(${주기.끝}) 25시간 안이라 새로 굽지 않는다 — 「배송 지연」으로 미루고 다음 주기에 굽는다`);
  }
  const 적을 = Number((어림USD * 어림보정).toFixed(4));
  const 씀 = 사진씀(시작, 끝);
  if (씀 + 적을 > 상한) {
    throw new 부르기오류(3, `사진 몫이 모자라다(이번 주기 ${주기.시작}~${주기.끝} 상한 $${상한.toFixed(2)} · 씀 $${씀.toFixed(2)} · 이번 $${적을.toFixed(2)}, 받아 적기 몫 $${남길.toFixed(2)}는 남김) — 굽기를 「배송 지연」으로 미루고 다음 주기(${주기.끝})를 기다린다. 돈 드는 길로 돌리지 않는다`);
  }
  const 때 = new Date().toISOString();
  fs.mkdirSync(path.dirname(사진장부파일()), { recursive: true });
  fs.appendFileSync(사진장부파일(), JSON.stringify({ 때, USD: 적을, 메모: 메모 || '' }) + '\n');
  return { 적을, 때 };
}

/** 값이 나가지 않은 것이 분명한 실패만 — 크레딧 바닥(코드 3) · 키 파일 문제(코드 2, 보내기 전) · API가 4xx JSON 오류로 거절. 끝나지 않음 · 본문을 다 못 읽음 · 5xx · 모르는 오류는 쓴 것으로 둔다 */
function 값안나감(e) {
  return e instanceof 부르기오류 && (e.코드 === 3 || e.코드 === 2 || (e.코드 === 1 && e.상태 >= 400 && e.상태 < 500));
}

/** 키 목록에서 쓸 키와, 용도 때문에 뺀 키 이름을 함께 낸다 */
function 목록키(용도) {
  // 검수는 허용 목록 · 상한 · 장부를 지나는 검수로부르기만 키를 읽는다 — 키 차례만 따로 내주지 않는다(시험도 같다)
  if (용도 === 검수용도) throw new 부르기오류(3, '용도 「검수」의 키는 차례로부르기 안에서 허용 목록 · 상한을 지난 뒤에만 읽는다 — 키 차례를 따로 내주지 않는다');
  if (!크레딧용도.includes(용도) && !process.env.SYNK_OPENAI_BASE && !process.env.SYNK_OPENAI_KEYLIST) {
    throw new 부르기오류(3, `OpenAI API 크레딧은 WORLD 말하기 받아 적기에만 쓴다(2026-11-03 유호님) — GPT 구독 몫이 다 찬 날의 GPT 검수(용도 「검수」, 허용 목록과 상한 안, 12-02)만 따로 문을 지난다. 용도 「${용도 || '없음'}」에는 키를 내주지 않는다(docs/AI_계정과_크레딧.md 「GPT」)`);
  }
  if (process.env.OPENAI_KEY_FILE) return { 쓸: [{ 이름: path.basename(process.env.OPENAI_KEY_FILE), 파일: process.env.OPENAI_KEY_FILE }], 뺌: [] };
  const 목록경로 = 목록파일();
  if (!fs.existsSync(목록경로)) return { 쓸: [{ 이름: 'openai.txt', 파일: path.join(보안(), 'openai.txt') }], 뺌: [] };
  let 목록;
  try {
    목록 = JSON.parse(fs.readFileSync(목록경로, 'utf8').replace(/^﻿/, ''));
  } catch (e) {
    throw new 부르기오류(2, `키 목록을 읽지 못했다: ${목록경로} (${e.message})`);
  }
  if (!Array.isArray(목록)) throw new 부르기오류(2, `키 목록은 [{이름, 파일, 까지?, 안씀?}] 배열이어야 한다: ${목록경로}`);
  const 산 = 목록.filter((k) => !k.까지 || Date.now() < Date.parse(`${k.까지}T00:00:00+09:00`));
  const 막힘 = (k) => Boolean(용도) && Array.isArray(k.안씀) && k.안씀.includes(용도);
  return {
    쓸: 산.filter((k) => !막힘(k)).map((k) => ({ 이름: k.이름 || k.파일, 파일: path.isAbsolute(k.파일) ? k.파일 : path.join(path.dirname(목록경로), k.파일) })),
    뺌: 산.filter(막힘).map((k) => k.이름 || k.파일),
  };
}

function 키읽기({ 이름, 파일 }) {
  if (!fs.existsSync(파일)) throw new 부르기오류(2, `키 파일이 없다(${이름}): ${파일}`);
  const 값 = fs.readFileSync(파일, 'utf8').replace(/^﻿/, '').trim();
  if (!/^sk-\S+$/.test(값)) throw new 부르기오류(2, `키 파일에 sk- 로 시작하는 값이 없다(${이름}): ${파일}`);
  return 값;
}

/**
 * 만들기() → { 주소, 몸, json } 을 키마다 새로 만들어 부른다. 성공하면 { 답, 글, 요청, 초, 쓴키 }.
 * 알림(말)은 다음 키로 넘길 때 한 줄씩 받는다. 용도는 키 목록의 「안씀」과 맞춰 본다.
 * 용도 '사진'은 어림USD(돈이 안 드는 지우기 · 받기는 0)를 함께 주고, 사진 몫 안에서만 부른다 — API가 거절한 부르기는 적은 어림을 되돌린다.
 * 키이름을 주면 그 키 하나로만 부른다(일괄 처리의 파일 · 묶음은 만든 조직의 키로만 받고 지운다). 날글이면 JSON으로 읽지 않는다(묶음 결과 JSONL).
 * 용도 '검수'는 검수로부르기로 간다 — 허용 목록 · 조직 상한 · 장부 예약을 이 문 안에서 강제하고, 성공하면 { 답, 글, 요청, 초, 쓴키, 어림USD, USD }.
 */
export async function 차례로부르기(만들기, { 알림 = () => {}, 제한ms: 준제한ms, 용도, 어림USD, 메모, 방법 = 'POST', 키이름, 날글 = false, 물음간격ms } = {}) {
  // 검수는 제한을 주지 않으면 검수로부르기의 기본(45분)을 쓴다 — 여기 기본(15분)을 넘기면 긴 묶음이 15분에 취소되고 예약만 남는다
  if (용도 === 검수용도) return 검수로부르기(만들기, { 알림, ...(준제한ms === undefined ? {} : { 제한ms: 준제한ms }), 메모, 방법, 키이름, 날글, 물음간격ms });
  const 제한ms = 준제한ms ?? 15 * 60 * 1000;
  const { 쓸: 모든키, 뺌 } = 목록키(용도);
  const 키들 = 키이름 ? 모든키.filter((k) => k.이름 === 키이름) : 모든키;
  const 뺀말 = 뺌.length ? ` — 「${용도}」에 쓰지 않기로 한 키(${뺌.join(', ')})는 부르지 않았다(docs/AI_계정과_크레딧.md 「GPT」)` : '';
  if (키이름 && !키들.length) throw new 부르기오류(2, `키 「${키이름}」가 키 목록에 없다: ${목록파일()}`);
  if (!키들.length) throw new 부르기오류(3, `쓸 수 있는 키가 없다 — 키 목록의 「까지」가 지났거나 「안씀」으로 막혔다: ${목록파일()}${뺀말}`);
  const 잡음 = 용도 === '사진' ? 사진몫잡기(어림USD, 메모) : null;
  try {
    return await 키마다부르기(만들기, 키들, 뺀말, { 알림, 제한ms, 방법, 날글 });
  } catch (e) {
    if (잡음 && 값안나감(e)) {
      fs.appendFileSync(사진장부파일(), JSON.stringify({ 때: 잡음.때, USD: -잡음.적을, 메모: `되돌림 ${메모 || ''}`.trim() }) + '\n');
    }
    throw e;
  }
}

async function 키마다부르기(만들기, 키들, 뺀말, { 알림, 제한ms, 방법, 날글 }) {
  for (const [i, k] of 키들.entries()) {
    const { 주소, 몸, json } = 만들기();
    const 머리 = { Authorization: `Bearer ${키읽기(k)}` };
    if (json) 머리['Content-Type'] = 'application/json';
    const 시작 = Date.now();
    let res;
    try {
      res = await fetch(주소, { method: 방법, headers: 머리, ...(몸 === undefined ? {} : { body: 몸 }), signal: AbortSignal.timeout(제한ms) });
    } catch (e) {
      throw new 부르기오류(1, `요청이 끝나지 않았다(${k.이름}): ${e.message}`);
    }
    const 초 = Math.round((Date.now() - 시작) / 1000);
    let 글;
    try {
      글 = await res.text();
    } catch (e) {
      throw new 부르기오류(1, `답을 다 읽지 못했다(${k.이름} · ${res.status}): ${e.message}`);
    }
    if (날글 && res.ok) return { 글, 요청: res.headers.get('x-request-id'), 초, 쓴키: k.이름 };
    let 답;
    try {
      답 = JSON.parse(글);
    } catch {
      throw new 부르기오류(1, `JSON이 아닌 답(${k.이름} · ${res.status}): ${글.slice(0, 300)}`);
    }
    const 요청 = res.headers.get('x-request-id');
    if (res.ok && !답.error) return { 답, 글, 요청, 초, 쓴키: k.이름 };
    const 오류 = 답.error || {};
    // 크레딧 바닥은 두 꼴로 온다(credit_balance_exhausted · insufficient_quota 429) — 검수 길의 크레딧바닥과 같게 둘 다 다음 키로 넘긴다(12-19)
    const 바닥 = ['credit_balance_exhausted', 'insufficient_quota'].includes(오류.code) || 오류.type === 'insufficient_quota';
    if ((바닥 || res.status === 401 || res.status === 403) && i < 키들.length - 1) {
      알림(`${k.이름} 키: ${res.status} ${오류.code || ''} — 다음 키(${키들[i + 1].이름})로 다시 부른다`);
      continue;
    }
    if (바닥) {
      throw new 부르기오류(3, `API 크레딧이 바닥났다(마지막 키 ${k.이름} · ${res.status}) — 돈 드는 길로 돌리지 않는다. 크레딧이 든 조직의 키인지 docs/AI_계정과_크레딧.md 「GPT」를 본다(요청 ${요청})${뺀말}`);
    }
    throw new 부르기오류(1, `오류(${k.이름}) ${res.status} ${오류.code || ''}: ${오류.message || 글.slice(0, 300)} (요청 ${요청})`, res.status);
  }
  throw new 부르기오류(1, '부를 키가 없다');
}

/* ── 용도 「검수」 — GPT 구독 몫이 다 찬 날의 GPT 검수(2026-12-02) ─────────────────────────────── */

/** 용도 이름. 크레딧용도 목록 밖에서 검수로부르기만 받는다(키차례('검수')는 막힌다). */
export const 검수용도 = '검수';
/** 허용 목록의 판 표식 — 이 도구가 읽는 꼴의 판. 꼭 맞아야 연다. 꼴을 바꿀 때마다 올리면 따라오지 않은 사본의 옛 문이 저절로 닫힌다 */
export const 검수문판 = 2;
/** 값이 나가는 요청을 시작하려면 남아 있어야 할 시간(ms) — 응답 id를 받을 여유. 30초와 제한의 20분의 1 가운데 작은 값(제한 45분이면 30초).
 *  남은 몇 ms에 시작한 요청은 서버가 받아 끝까지 돌며 값이 나가도 이쪽은 응답 id를 몰라 취소하지 못한다(설계 검토 12-02 물음 6) */
export const 검수시작여유 = (제한ms) => Math.min(30_000, 제한ms / 20);
/** 등록 요청(검수키등록)의 출력 상한 — 응답 머리만 보면 되므로 가장 작게 */
const 등록출력상한 = 16;
/** 등록 요청 하나의 예약 어림 위(USD, 반 센트) — 조직을 알기 전에 나가는 요청이라 위를 정해 둔다(12-03 GC8). 실제 단가(입력 2 · 캐시쓰기 2.5 ·
 *  출력 10, 보정 1.3)로는 어림이 0.004쯤이다. 이 값을 넘으면 단가 설정이 틀린 것이라 보내지 않는다 */
const 등록어림상한USD = 0.005;
/** 허용 목록에 출력상한토큰이 없을 때의 한 번 출력(추론 포함) 위 — 11월 구독 GPT 검수 761건의 출력 토큰 99번째 백분위가 45,111이었다 */
export const 검수출력상한기본 = 48_000;
/** OpenAI 공식 바탕 주소 — 실제 키는 이 주소로만 나간다 */
export const 공식바탕 = 'https://api.openai.com/v1';
const 시험자리이름 = Object.freeze(['SYNK_OPENAI_KEYLIST', 'SYNK_OPENAI_REVIEW_BUDGET', 'SYNK_OPENAI_REVIEW_LEDGER']);
/** 시험 자리를 듣는 때 — 바탕이 공식 주소가 아니고 시험 자리 셋이 모두 있을 때뿐이다(검수자리의 불변식과 같다) */
const 시험자리켜짐 = () => 바탕주소() !== 공식바탕 && 시험자리이름.every((k) => process.env[k]);
/** 허용 목록 파일 — 임시 자리(SYNK_OPENAI_REVIEW_BUDGET)는 시험 자리 셋이 모두 있고 바탕이 가짜 서버일 때만 듣는다 */
export const 검수몫파일 = () => (시험자리켜짐() ? process.env.SYNK_OPENAI_REVIEW_BUDGET : path.join(보안(), 'openai_검수몫.json'));
/** 장부 파일 — 임시 자리(SYNK_OPENAI_REVIEW_LEDGER)도 같다 */
export const 검수장부파일 = () => (시험자리켜짐() ? process.env.SYNK_OPENAI_REVIEW_LEDGER : path.join(보안(), 'openai_검수장부.jsonl'));
/** 키 지문 — 키 값 sha256의 앞 16자. 허용 목록의 승인을 표시 이름이 아니라 키에 묶는다(12-02 GPT 검수 GA3). 키 값은 어디에도 남기지 않는다 */
export const 키지문 = (값) => crypto.createHash('sha256').update(String(값)).digest('hex').slice(0, 16);

const 날ms = 864e5;
const 올림4 = (v) => Math.ceil(v * 1e4) / 1e4;
const KST날 = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
const 달력날 = (s) => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);   // 13월 · 0일처럼 날짜가 아닌 값은 NaN이다 — toISOString이 던지기 전에 거른다
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s;
};
const 잠깐동기 = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const 잠깐 = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));

/**
 * 오류 글에서 키 값 · 가려진 키 조각(sk-…, ****abcd) · 조직 ID(org-…) · 프로젝트 ID(proj_…)를 지운다. OpenAI는 401 본문에 가려진 키 조각을,
 * 429 본문에 조직 ID를 넣는다 — 검수 결과 · 알림 · 장부에 남기기 전에 늘 거친다. 같은 글을 두 번 거쳐도 그대로다.
 */
export function 가리기(글, 값들 = []) {
  let s = String(글 ?? '');
  for (const v of 값들) if (v) s = s.split(v).join('sk-가림');
  return s
    .replace(/sk-[^\s"'`<>,;)\]}]+/g, 'sk-가림')
    .replace(/\*{4,}[A-Za-z0-9_-]{0,12}/g, '가림')
    .replace(/\borg-[A-Za-z0-9_-]{6,}/g, 'org-가림')
    .replace(/\bproj_[A-Za-z0-9_-]{6,}/g, 'proj_가림');
}

/** 검수 길의 오류 — 보내기전: 아무 요청도 보내지 않고 닫혔다(허용 목록 · 단가 · 상한 · 키 목록). 부르는 쪽은 이때 시간이 흐르지 않았다고 본다 */
const 검수오류 = (코드, 말, { 보내기전 = false, 상태, 키값 } = {}) => Object.assign(new 부르기오류(코드, 가리기(말, [키값]), 상태), 보내기전 ? { 보내기전: true } : {});
const 닫힘 = (말) => 검수오류(3, `GPT 검수의 API 크레딧 길이 닫혀 있다 — ${말} (docs/AI_계정과_크레딧.md 「GPT」)`, { 보내기전: true });

/**
 * 이번 부름이 읽고 쓸 자리 — 시험 자리 불변식(12-02 GPT 검수 GA1)을 여기서 강제한다.
 *   공식 주소: 실제 키 목록 · 허용 목록 · 장부만. 시험 자리가 하나라도 켜져 있으면 조용히 무시하지 않고 닫는다.
 *   공식 주소가 아님(SYNK_OPENAI_BASE): 시험 자리 셋이 모두 있어야 한다(보낼 키는 sk-test-만 — 검수로부르기가 본다).
 *   node --test 안에서는 공식 주소로 가지 않는다(실제 보안 폴더 막음).
 * 바탕 주소는 여기서 한 번만 읽어 「바탕」 칸으로 함께 돌려준다(12-03 GC1). 키를 고르는 판정(공식인가)과 실제로 보낼 주소의 대조가 같은 때의
 * 설정을 보게 하려는 것이다 — 부르는 도중 바탕 주소 설정이 바뀌어도 검수로부르기는 바탕주소()를 다시 읽지 않고 이 값과 댄다.
 */
function 검수자리() {
  const 바탕 = 바탕주소(), 공식 = 바탕 === 공식바탕;
  const 켜진 = 시험자리이름.filter((k) => process.env[k]);
  if (공식 && 켜진.length) throw 닫힘(`공식 주소로 보낼 때는 시험 자리를 듣지 않는다 — 켜진 자리(${켜진.join(' · ')})를 지우거나, 시험이면 SYNK_OPENAI_BASE로 가짜 서버를 준다`);
  if (!공식 && 켜진.length < 시험자리이름.length) throw 닫힘(`공식 주소가 아닌 바탕(SYNK_OPENAI_BASE)에는 시험 자리 셋(${시험자리이름.join(' · ')})이 모두 있어야 한다 — 빠진 자리 ${시험자리이름.filter((k) => !process.env[k]).join(' · ')}`);
  if (공식 && process.env.NODE_TEST_CONTEXT) throw 닫힘('시험 중에는 공식 주소로 보내지 않는다 — SYNK_OPENAI_BASE(가짜 서버)와 시험 자리 셋을 준다(실제 보안 폴더 막음)');
  // 자리도 위에서 읽은 바탕 하나로 정한다(검수몫파일 · 검수장부파일과 같은 규칙: 공식이면 보안 폴더, 아니면 위에서 셋 다 있음을 본 시험 자리)
  return {
    공식, 바탕,
    몫: 공식 ? path.join(보안(), 'openai_검수몫.json') : process.env.SYNK_OPENAI_REVIEW_BUDGET,
    장부: 공식 ? path.join(보안(), 'openai_검수장부.jsonl') : process.env.SYNK_OPENAI_REVIEW_LEDGER,
    목록: 공식 ? path.join(보안(), 'openai_키목록.json') : process.env.SYNK_OPENAI_KEYLIST,
  };
}

/**
 * 허용 목록을 읽는다. 꼴(문판 2, docs/AI_계정과_크레딧.md 「GPT」에 예시):
 *   { "문판": 2,
 *     "검수조직": [{ "이름": "<키 목록의 이름>", "키지문": "<키 값 sha256 앞 16자>", "31일상한USD": 수, "하루상한USD": 수, "결제수단없음확인": "YYYY-MM-DD", "갱신일"?: 1~31 }],
 *     "단가": { "<모델>": { "입력": 수, "캐시입력": 수, "캐시쓰기": 수, "출력": 수,
 *                         "긴문맥"?: { "넘으면": 토큰 수, "입력": 수, "캐시입력": 수, "캐시쓰기": 수, "출력": 수 } } }   (100만 토큰당 USD.
 *        긴문맥은 입력 토큰이 「넘으면」을 넘는 요청 전체에 붙는 단가 — 그런 단가가 있는 모델은 적어야 덜 세지 않는다)
 *     "출력상한토큰"?: 정수(기본 48000), "어림보정"?: 1 이상(기본 1.3), "확인유효일수"?: 7~90 정수(기본 40) }
 * 문판은 꼭 2여야 한다(없거나 다르면 닫힘). 조직 목록의 칸 이름이 「조직」이 아니라 「검수조직」인 것도 판 표식이다 — 옛 판의 문은 이 꼴을
 * 「조직이 적혀 있지 않다」로 닫는다. 그래서 옛 칸 「조직」이 맨 위에 함께 남아 있으면 닫는다(12-03 GC9) — 옛 판의 문은 그 칸을 읽어
 * 새 검수조직에서 뺀 키로도 보낼 수 있다. 파일이 없거나 꼴이 틀리거나 검수조직이 없으면 코드 3(닫힘). 키지문 · 확인 유효 기간은 조직마다 검수키들이 본다.
 * 검수로부르기가 첫머리에서 한 번, 검수예약이 조직마다 장부 잠금 안에서 다시 읽는다.
 */
export function 검수몫읽기(지금 = Date.now(), 자리 = 검수자리()) {
  const 파일 = 자리.몫;
  if (!fs.existsSync(파일)) throw 닫힘(`허용 목록(${path.basename(파일)})이 없다. 조직을 적기 전에는 키를 내주지 않는다`);
  let j;
  try { j = JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^﻿/, '')); } catch (e) { throw 닫힘(`허용 목록을 읽지 못했다(${e.message})`); }
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw 닫힘('허용 목록 맨 위가 {…} 객체가 아니다');
  if (j.문판 !== 검수문판) throw 닫힘(`허용 목록의 문판이 이 도구와 다르다(이 도구는 "문판": ${검수문판}) — 허용 목록을 이 판의 꼴로 고치거나 이 사본을 origin에 맞춘다`);
  if (!Array.isArray(j.검수조직) || !j.검수조직.length) throw 닫힘('허용 목록에 검수조직이 적혀 있지 않다');
  if (Object.hasOwn(j, '조직')) throw 닫힘('허용 목록에 옛 칸 「조직」이 남아 있다 — 따라오지 않은 사본의 옛 판 문이 그 칸을 읽어 보낼 수 있으니 그 칸을 지우고 검수조직에만 적는다');
  const 금액 = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
  const 오늘 = KST날(지금), 이름들 = new Set();
  // 결제 수단 없음 확인의 유효 기간(12-02 GPT 검수 GA4) — 결제 수단은 언제든 붙을 수 있어 한 번 본 날을 영원히 믿지 않는다
  const 확인유효일수 = j.확인유효일수 ?? 40;
  if (!Number.isInteger(확인유효일수) || 확인유효일수 < 7 || 확인유효일수 > 90) throw 닫힘('확인유효일수는 7~90 사이 정수여야 한다');
  const 조직 = j.검수조직.map((o, i) => {
    if (!o || typeof o.이름 !== 'string' || !o.이름.trim()) throw 닫힘(`검수조직 ${i + 1}번에 이름이 없다`);
    // 이름은 검수 결과 · 집계 · 알림 · 장부에 그대로 남는다 — 짧은 별칭만 받고, 키 조각 · 조직 ID 꼴은 이름 어디에 있어도 받지 않는다
    // (앞머리만 보면 「팀이름_org-…」이 지나간다 — 12-02 GPT 재검수 Q6). 가리기()를 거쳐도 그대로인 이름만 받는다
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(o.이름) || /(sk-|org-|proj_)/i.test(o.이름) || 가리기(o.이름) !== o.이름) throw 닫힘(`검수조직 ${i + 1}번의 이름은 영문 · 숫자 · 점 · 밑줄 · 붙임표로 된 40자 안의 별칭이어야 한다(키나 조직 ID를 적지 않는다)`);
    if (이름들.has(o.이름)) throw 닫힘(`조직 이름이 겹친다: ${o.이름}`);
    이름들.add(o.이름);
    if (!금액(o['31일상한USD']) || !금액(o.하루상한USD)) throw 닫힘(`${o.이름}: 31일상한USD · 하루상한USD는 0보다 큰 수여야 한다`);
    if (!달력날(o.결제수단없음확인) || o.결제수단없음확인 > 오늘) throw 닫힘(`${o.이름}: 결제수단없음확인은 결제 수단이 없음을 확인한 날(YYYY-MM-DD, 오늘이나 그 전)이어야 한다`);
    const 갱신일 = o.갱신일 ?? null;
    if (갱신일 !== null && !(Number.isInteger(갱신일) && 갱신일 >= 1 && 갱신일 <= 31)) throw 닫힘(`${o.이름}: 갱신일은 1~31 또는 비움`);
    const 지난날 = Math.round((Date.parse(`${오늘}T00:00:00Z`) - Date.parse(`${o.결제수단없음확인}T00:00:00Z`)) / 날ms);
    // 키지문은 꼴이 틀려도 여기서 닫지 않는다 — 검수키들이 지금 키의 지문을 알려 주며 그 조직만 닫는다
    const 키지문 = typeof o.키지문 === 'string' && o.키지문.trim() ? o.키지문.trim().toLowerCase() : null;
    return { 이름: o.이름, 달상한: o['31일상한USD'], 하루상한: o.하루상한USD, 확인: o.결제수단없음확인, 확인지남: 지난날 > 확인유효일수, 갱신일, 키지문 };
  });
  // 한 조직을 두 이름으로 적으면 상한이 두 겹으로 열린다(GA3) — 적힌 지문이 겹치면 길 전체를 닫는다(키 파일 · 실제 지문 겹침은 검수키들이 본다)
  const 지문주인 = new Map();
  for (const o of 조직) {
    if (!o.키지문) continue;
    if (지문주인.has(o.키지문)) throw 닫힘(`${지문주인.get(o.키지문)}와 ${o.이름}의 키지문이 같다 — 한 조직은 한 이름으로만 적는다`);
    지문주인.set(o.키지문, o.이름);
  }
  const 단가 = j.단가 && typeof j.단가 === 'object' && !Array.isArray(j.단가) ? j.단가 : {};
  const 출력상한 = j.출력상한토큰 ?? 검수출력상한기본;
  if (!Number.isInteger(출력상한) || 출력상한 < 1000 || 출력상한 > 400_000) throw 닫힘('출력상한토큰은 1000~400000 사이 정수여야 한다');
  const 보정 = j.어림보정 ?? 어림보정;
  if (typeof 보정 !== 'number' || !Number.isFinite(보정) || 보정 < 1 || 보정 > 5) throw 닫힘('어림보정은 1~5 사이 수여야 한다');
  return { 조직, 단가, 출력상한, 보정, 확인유효일수 };
}

/** 그 모델의 단가(100만 토큰당 USD) — 입력 · 출력은 0보다 큰 수, 캐시입력은 0 이상의 수여야 한다. 아니면 null(부르지 않는다).
 *  0 단가를 받으면 어림이 0이 되어 상한이 듣지 않는다 — 비워 둔(null) 예시를 그대로 옮겨도 열리지 않는다 */
function 검수단가(허용, 모델) {
  const v = Object.hasOwn(허용.단가, 모델) ? 허용.단가[모델] : null;
  const 수 = (x) => typeof x === 'number' && Number.isFinite(x) && x >= 0;
  // 캐시쓰기(프롬프트 캐시에 새로 저장되는 입력 토큰의 단가)도 꼭 적는다 — 빠지거나 0이면 유료 캐시 쓰기를 덜 세므로 닫는다(GA 재검수 4)
  const 맞음 = (p) => Boolean(p) && typeof p === 'object' && 수(p.입력) && p.입력 > 0 && 수(p.캐시입력) && 수(p.캐시쓰기) && p.캐시쓰기 > 0 && 수(p.출력) && p.출력 > 0;
  if (!맞음(v)) return null;
  // 긴 문맥 단가(입력 토큰이 「넘으면」을 넘는 요청은 요청 전체가 이 단가다)는 있으면 꼴이 맞아야 한다 — 틀리면 싸게 세지 않고 닫는다
  if (v.긴문맥 != null && !(맞음(v.긴문맥) && Number.isInteger(v.긴문맥.넘으면) && v.긴문맥.넘으면 > 0)) return null;
  return v;
}
/** 입력 토큰 수에 맞는 단가 줄 — 긴 문맥 단가가 적혀 있고 입력이 그 문턱을 넘으면 요청 전체를 그 단가로 센다 */
const 단가줄 = (값, 입력토큰) => (값.긴문맥 && 입력토큰 > 값.긴문맥.넘으면 ? 값.긴문맥 : 값);

/**
 * 허용 목록 차례대로 쓸 조직의 키({ 이름, 파일, 조직, 지문, 값 } — 값은 찍지 않는다)와, 뺀 조직의 까닭 → { 키들, 까닭들 }.
 * 값은 검수예약이 장부 잠금 안에서 부를 때만 그 조직에 보낼 값으로 쓴다 — 첫머리의 확인은 값을 버린다.
 * 키 목록이 없으면 닫는다(openai.txt 하나로 건너뛰지 않는다). 두 조직이 같은 키 파일이나 같은 키를 가리키면 상한이 두 겹으로 열리므로
 * 길 전체를 닫는다(GA3). 조직 하나만 빼는 까닭: 키 목록에 없음 · 「안씀」에 검수 · 키 파일 문제 · 시험 바탕인데 시험 키가 아님(GA1) ·
 * 결제 수단 없음 확인이 지남(GA4) · 키지문이 없거나 지금 키와 다름(GA3).
 */
function 검수키들(허용, 자리) {
  const 목록경로 = 자리.목록;
  if (!fs.existsSync(목록경로)) throw 닫힘(`키 목록(${path.basename(목록경로)})이 없다`);
  let 목록;
  try { 목록 = JSON.parse(fs.readFileSync(목록경로, 'utf8').replace(/^﻿/, '')); } catch (e) { throw 닫힘(`키 목록을 읽지 못했다(${e.message})`); }
  if (!Array.isArray(목록)) throw 닫힘('키 목록이 배열이 아니다');
  const 산 = 목록.filter((k) => k && typeof k.파일 === 'string' && (!k.까지 || Date.now() < Date.parse(`${k.까지}T00:00:00+09:00`)));
  const 겹침 = (앞, 뒤, 무엇) => 닫힘(`${앞}와 ${뒤}가 ${무엇} — 한 조직은 한 이름으로만 적는다(키를 바꾸면 지문을 다시 적어 다시 허용한다)`);
  const 파일주인 = new Map(), 지문주인 = new Map(), 키들 = [], 까닭들 = [];
  for (const o of 허용.조직) {
    const k = 산.find((x) => (x.이름 || x.파일) === o.이름);
    if (!k) { 까닭들.push(`${o.이름}: 키 목록에 살아 있는 키가 없다`); continue; }
    if (Array.isArray(k.안씀) && k.안씀.includes(검수용도)) { 까닭들.push(`${o.이름}: 키 목록의 「안씀」에 검수가 있다`); continue; }
    const 파일 = path.isAbsolute(k.파일) ? k.파일 : path.join(path.dirname(목록경로), k.파일);
    const 파일열쇠 = process.platform === 'win32' ? path.resolve(파일).toLowerCase() : path.resolve(파일);
    if (파일주인.has(파일열쇠)) throw 겹침(파일주인.get(파일열쇠), o.이름, '같은 키 파일을 가리킨다');
    파일주인.set(파일열쇠, o.이름);
    let 값;
    try { 값 = 키읽기({ 이름: o.이름, 파일 }); } catch (e) { 까닭들.push(`${o.이름}: ${e.message}`); continue; }
    const 지문 = 키지문(값);
    if (지문주인.has(지문)) throw 겹침(지문주인.get(지문), o.이름, '같은 키를 쓴다');
    지문주인.set(지문, o.이름);
    // 가짜 서버로는 시험 키만 보낸다 — 실제 키는 어떤 설정으로도 공식 주소 밖으로 나가지 않는다(GA1). 말에 키 앞머리를 적지 않는다(가리기가 지운다)
    if (!자리.공식 && !값.startsWith('sk-test-')) { 까닭들.push(`${o.이름}: 공식 주소가 아닌 바탕에는 시험 키만 보낸다(실제 키는 공식 주소로만 나간다)`); continue; }
    const 막힘 = [];
    if (o.확인지남) 막힘.push(`결제수단없음확인(${o.확인})이 ${허용.확인유효일수}일을 지났다 — 결제 화면을 다시 보고 결제수단없음확인 날짜를 고친다`);
    if (o.키지문 !== 지문) 막힘.push(`허용 목록의 키지문이 ${o.키지문 ? '지금 키와 다르다' : '없다'} — 이 키를 허용하려면 "키지문": "${지문}"을 적는다`);
    if (막힘.length) { 까닭들.push(`${o.이름}: ${막힘.join(' · ')}`); continue; }
    키들.push({ 이름: o.이름, 파일, 조직: o, 지문, 값 });
  }
  return { 키들, 까닭들 };
}

/** 기준 뒤 첫 갱신일 0시(한국 시각). 짧은 달은 말일로 당긴다 */
function 다음갱신(갱신일, 기준) {
  const k = new Date(기준 + 9 * 3600e3);
  const 날 = (y, m) => Date.UTC(y, m, Math.min(갱신일, new Date(Date.UTC(y, m + 1, 0)).getUTCDate())) - 9 * 3600e3;
  let 후보 = 날(k.getUTCFullYear(), k.getUTCMonth());
  if (후보 <= 기준) 후보 = 날(k.getUTCFullYear(), k.getUTCMonth() + 1);
  return 후보;
}

/** 장부의 줄들. 맨 앞 BOM은 뗀다. JSON 객체로 못 읽는 줄이 하나라도 있으면 쓴 돈을 모르는 것이라 닫는다(사진 장부와 같다) —
 *  조용히 건너뛰면 끊긴 조각에 붙은 예약 · 바닥 줄이 통째로 빠져 덜 세는 쪽으로 틀린다(12-02 Fable 검수 CA2) */
function 장부줄들(파일) {
  let 글;
  try { 글 = fs.readFileSync(파일, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  const 줄들 = [];
  for (const [i, 한줄] of 글.replace(/^\uFEFF/, '').split('\n').entries()) {
    if (!한줄.trim()) continue;
    let r = null;
    try { r = JSON.parse(한줄); } catch { /* 아래에서 닫는다 */ }
    if (!r || typeof r !== 'object' || Array.isArray(r)) throw 닫힘(`검수 장부 ${i + 1}째 줄을 읽을 수 없다(${path.basename(파일)}) — 그 줄을 고치거나 지우기 전에는 이 길을 열지 않는다`);
    줄들.push(r);
  }
  return 줄들;
}

/**
 * 키 하나(지문)가 보는 지난 31일 합 · 지난 24시간 합(USD)과 크레딧 바닥으로 닫힌 때 → { 달, 하루, 바닥까지, 표앎, 표여럿 }.
 * 조직 = { 이름(닫힘 글에만 쓴다), 갱신일, 지문 }. 표앎은 이 키의 청구 조직 표를 장부가 아는지다(값은 내지 않는다 — 장부합안이 검수예약에만 준다).
 * 별칭(장부 줄의 「조직」 칸, 허용 목록의 이름)은 합에 쓰지 않는다 — 꼬리표일 뿐이다(설계 검토 12-02 물음 2). 어느 줄을 세는지는 이렇게 정한다.
 *   지도: 장부 전체에서 키지문과 조직표가 함께 적힌 줄로 키지문 → 조직표들을 만든다(날짜로 거르지 않는다).
 *   줄표(r): r의 조직표, 없으면 r의 키지문이 지도에서 조직표 하나로만 풀릴 때 그 값, 그것도 없으면 모름.
 *   표들(r): r의 키지문이 지도에서 조직표를 둘 이상 가지면(응답이 다른 청구 조직을 알린 키) 그 조직표들 모두, 아니면 줄표(r) 하나, 모르면 모름.
 *     그런 키의 금액 줄은 줄에 적힌 옛 조직표 하나로만 보내지 않고 알려진 조직 모두의 합에 넣는다 — 실제로 청구된 새 조직의 다른 키가
 *     그 예약을 세지 않으면 상한을 넘겨 보낸다(12-03 GC2).
 *   금액표들(r): 표들(r), 모르면 그 예약을 끝낸 끝 · 취소 줄의 표들.
 *   내 표 T: 지도에서 내 지문의 조직표가 하나뿐이면 그 값(조직표). 둘 이상이면 표여럿이고 부르는 쪽은 이 키를 닫는다(응답이 다른 조직을 알렸다).
 *   금액 줄(예약 줄, 예약과 짝 없는 끝 줄)은 키지문이 내 지문이거나, 금액표들에 T가 있거나, 금액표들을 모르면 내 합에 든다 — 조직을 알 수 없는 지출
 *     (키지문 · 조직표 칸이 없는 옛 줄, 조직을 끝내 못 배운 키의 줄)은 모든 키의 합에 든다. 더 세는 쪽으로만 틀린다.
 *   바닥 줄은 키지문이 내 지문이거나 줄표가 T일 때만 나를 닫는다 — 조직을 알 수 없는 바닥은 그 키만 닫는다(다른 키는 그 조직에
 *     한 번 더 보내 값 없이 거절당한 뒤 제 바닥 줄을 적는다).
 *   예약 줄의 값: 같은 예약의 끝 줄이 있으면 그 USD, 취소 줄이 있으면 0, 없으면 예약 어림(답을 못 받은 부름은 어림 그대로 남는다). 때는 예약의 때로 센다.
 *   예약 줄이 없는 끝 줄(깨진 줄을 지우다 예약을 잃은 지출): 그 끝 줄의 때로 그 USD를 센다(GA 재검수 5).
 *   바닥 줄: 그 뒤 첫 갱신일 0시까지(갱신일을 모르면 31일) 닫는다.
 * 세는 줄의 때를 읽을 수 없거나 금액 칸이 0 이상의 수가 아니면 쓴 돈을 모르는 것이라 닫는다.
 */
export function 검수장부합(줄들, 조직, 지금 = Date.now()) {
  const { 조직표, 같은표지문, 바닥때, ...합 } = 장부합안(줄들, 조직, 지금);
  return { ...합, 표앎: 조직표 !== null };
}
/** 검수장부합과 같고 이 키의 조직표 값(T)과, 지도에서 조직표 가운데 T가 들어 있는 키지문들(같은표지문 — 같은 청구 조직의 키, 이 키 포함)까지
 *  낸다 → { 달, 하루, 바닥까지, 조직표, 표여럿, 같은표지문 }. 응답이 두 조직을 알린 키(조직표가 둘 이상)도 T가 그 가운데 있으면 넣는다 —
 *  그 키의 금액을 알려진 조직 모두에 세는 것과 같은 쪽이고, 상한을 더 낮게 잡는 쪽으로만 틀린다. T를 모르면 같은표지문은 비어 있다.
 *  조직표 값은 장부 줄에만 옮긴다 */
function 장부합안(줄들, 조직, 지금 = Date.now()) {
  const 글 = (v) => (typeof v === 'string' && v ? v : null);
  const 이름 = 조직?.이름 ?? '?', 내지문 = 글(조직?.지문);
  const 지도 = new Map();
  for (const r of 줄들) {
    const f = 글(r.키지문), t = 글(r.조직표);
    if (f && t) { if (!지도.has(f)) 지도.set(f, new Set()); 지도.get(f).add(t); }
  }
  const 하나뿐 = (f) => { const s = f ? 지도.get(f) : null; return s && s.size === 1 ? [...s][0] : null; };
  const 줄표 = (r) => (r ? 글(r.조직표) ?? 하나뿐(글(r.키지문)) : null);
  // 예약 번호는 장부 전체에서 하나뿐이다 — 끝 · 취소 줄과 예약 줄의 짝은 이름과 상관없이 장부 전체에서 찾는다
  const 끝남 = new Map(), 예약들 = new Set();
  for (const r of 줄들) {
    if (r.단계 === '예약' && r.예약) 예약들.add(r.예약);
    if (r.예약 && (r.단계 === '끝' || r.단계 === '취소')) 끝남.set(r.예약, r);
  }
  const 표들 = (r) => {
    if (!r) return null;
    const s = 지도.get(글(r.키지문));
    if (s && s.size > 1) return s;   // 줄에 적힌 조직표도 이 집합에 들어 있다(지도는 그 줄로도 만들었다)
    const t = 줄표(r);
    return t === null ? null : new Set([t]);
  };
  const 금액표들 = (r) => 표들(r) ?? (r.단계 === '예약' ? 표들(끝남.get(r.예약)) : null);
  const 내표들 = 내지문 ? 지도.get(내지문) : null;
  const 표여럿 = Boolean(내표들 && 내표들.size > 1);
  const T = 내표들 && 내표들.size === 1 ? [...내표들][0] : null;
  const 내키 = (r) => 내지문 !== null && r.키지문 === 내지문;
  const 금액듦 = (r) => { if (내키(r)) return true; const s = 금액표들(r); return s === null || (T !== null && s.has(T)); };
  const 바닥듦 = (r) => 내키(r) || (T !== null && 줄표(r) === T);
  const 수 = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  const 때 = (r) => {
    const t = Date.parse(r.때);
    if (!Number.isFinite(t)) throw 닫힘(`장부 줄의 때를 읽을 수 없다(${이름}) — 고치기 전에는 이 조직을 쓰지 않는다`);
    return t;
  };
  let 달 = 0, 하루 = 0, 바닥 = null;
  for (const r of 줄들) {
    if (r.단계 === '바닥') { if (바닥듦(r)) 바닥 = Math.max(바닥 ?? 0, 때(r)); continue; }
    if (r.단계 === '끝' && !(r.예약 && 예약들.has(r.예약))) {
      if (!금액듦(r)) continue;
      const t = 때(r);
      if (!수(r.USD)) throw 닫힘(`장부 끝 줄의 USD가 수가 아니다(${이름})`);
      if (지금 - t < 31 * 날ms) 달 += r.USD;
      if (지금 - t < 날ms) 하루 += r.USD;
      continue;
    }
    if (r.단계 !== '예약' || !금액듦(r)) continue;
    const t = 때(r);
    const e = 끝남.get(r.예약);
    if (e?.단계 === '끝' && !수(e.USD)) throw 닫힘(`장부 끝 줄의 USD가 수가 아니다(${이름})`);
    if (!수(r.어림USD)) throw 닫힘(`장부 예약 줄의 어림USD가 수가 아니다(${이름})`);
    const 값 = e?.단계 === '취소' ? 0 : e ? e.USD : r.어림USD;
    if (지금 - t < 31 * 날ms) 달 += 값;
    if (지금 - t < 날ms) 하루 += 값;
  }
  const 바닥까지 = 바닥 == null ? null : 조직?.갱신일 ? 다음갱신(조직.갱신일, 바닥) : 바닥 + 31 * 날ms;
  const 같은표지문 = new Set();
  if (T !== null) for (const [f, s] of 지도) if (s.has(T)) 같은표지문.add(f);
  return { 달, 하루, 바닥까지: 바닥까지 != null && 바닥까지 > 지금 ? 바닥까지 : null, 바닥때: 바닥, 조직표: T, 표여럿, 같은표지문 };
}

/**
 * 장부 잠금(<장부>.lock, 배타 만들기) 안에서 fn을 돌린다. 여러 세션이 같은 때 검수를 돌려도 「합을 읽고 → 예약을 적는」 사이에 남이 끼지 않는다.
 * 낡은 잠금을 저절로 걷지 않는다(둘이 같이 걷다 새 잠금을 지우는 경합) — 한계가 지나면 주인과 함께 알리고 이 길은 닫힌다(생략 증거로 돌아간다).
 */
function 장부잠금(장부, fn, { 한계ms = 30_000 } = {}) {
  fs.mkdirSync(path.dirname(장부), { recursive: true });
  const 잠금 = `${장부}.lock`, 표 = `${process.pid}-${crypto.randomUUID()}`, 끝 = Date.now() + 한계ms;
  for (;;) {
    try { fs.writeFileSync(잠금, 표, { flag: 'wx' }); break; }
    catch (e) { if (!['EEXIST', 'EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e; }
    if (Date.now() > 끝) {
      let 주인 = '?';
      try { 주인 = fs.readFileSync(잠금, 'utf8'); } catch { /* 그새 풀림 */ }
      throw 검수오류(2, `검수 장부 잠금을 ${Math.round(한계ms / 1000)}초 동안 얻지 못했다(주인 ${주인}) — 다른 검수가 돌고 있지 않으면 ${잠금}을 지운다`, { 보내기전: true });
    }
    잠깐동기(15 + Math.floor(Math.random() * 35));
  }
  try { return fn(); } finally { 잠금풀기(잠금, 표); }
}

/** 내 잠금만 지운다. Windows에서 백신 · 색인이 방금 만든 파일을 잠깐 잡으면 읽기 · 지우기가 EBUSY · EPERM으로 실패하므로 몇 번 다시 해 보고,
 *  끝내 못 풀면 조용히 넘기지 않고 표준 오류에 알린다 — 남은 잠금은 다음 검수들을 30초 뒤 생략으로 떨어뜨린다(12-02 Fable 검수 CA3) */
function 잠금풀기(잠금, 표) {
  let 까닭 = '';
  for (let i = 0; i < 8; i++) {
    try {
      if (fs.readFileSync(잠금, 'utf8') !== 표) return;   // 남의 잠금이다(내 것은 이미 없다)
      fs.rmSync(잠금, { force: true, maxRetries: 5, retryDelay: 20 });
      return;
    } catch (e) {
      if (e.code === 'ENOENT') return;
      까닭 = e.code || e.message;
      잠깐동기(20 + i * 15);
    }
  }
  process.stderr.write(`검수 장부 잠금을 풀지 못했다(${까닭}) — 다른 검수가 돌고 있지 않으면 ${잠금}을 지운다\n`);
}

const 장부줄 = (줄) => JSON.stringify({ 때: new Date().toISOString(), ...줄 }) + '\n';
/** 잠금 안에서만 부른다. 앞 줄이 개행 없이 끝났으면(쓰다 죽은 조각 · 손으로 고친 파일) 개행을 먼저 넣어 새 줄이 그 조각에 붙지 않게 한다 */
function 장부덧붙이기(장부, 줄) {
  let 앞 = '';
  try {
    const { size } = fs.statSync(장부);
    if (size > 0) {
      const fd = fs.openSync(장부, 'r');
      try { const b = Buffer.alloc(1); fs.readSync(fd, b, 0, 1, size - 1); if (b[0] !== 0x0a) 앞 = '\n'; } finally { fs.closeSync(fd); }
    }
  } catch (e) { if (e.code !== 'ENOENT') throw e; }
  fs.appendFileSync(장부, 앞 + 장부줄(줄));
}
/** 여러 줄을 한 잠금 안에서 잇달아 적는다 — 예약 취소와 바닥처럼 따로 적으면 그 사이에 다른 검수가 반쪽 장부를 읽는 줄들(GA 재검수 2) */
function 장부여럿(장부, 줄들) { 장부잠금(장부, () => { for (const 줄 of 줄들) 장부덧붙이기(장부, 줄); }); }

/** 로컬 그림 입력(요청꼴검사가 받는 base64 data URL)의 한도 — 한 요청의 장수 · data URL 한 개의 글자 수(원본 10 MiB쯤) · 어림에 잡는 한 장의 위 토큰 */
const 그림최대장수 = 20, 그림최대글자 = 14_000_000, 그림위토큰 = 10_000, 그림낮음토큰 = 5000;
/** 그림 크기를 읽을 때 풀어 보는 base64 앞머리 글자 수(풀면 약 1.5 MiB) — JPEG는 EXIF · 썸네일 뒤에 크기 칸(SOF)이 온다 */
const 그림머리글자 = 2_000_000;
/** 크기를 아는 그림의 위 토큰에 곱하는 여유 — 모델마다 패치 토큰에 곱하는 배수가 달라(1 이상) 덜 세지 않게 */
const 그림여유배 = 1.5;

/** base64 data URL의 실제 가로 · 세로(px) → { 가로, 세로 } 또는 null. 선언한 꼴과 상관없이 PNG · JPEG · WebP 머리를 모두 찾아본다 */
function 그림크기(dataURL) {
  const 쉼표 = String(dataURL).indexOf(',');
  if (쉼표 < 0) return null;
  const 앞 = String(dataURL).slice(쉼표 + 1, 쉼표 + 1 + 그림머리글자).replace(/[\r\n]/g, '');
  const b = Buffer.from(앞.slice(0, 앞.length - (앞.length % 4)), 'base64');
  const 맞음 = (가로, 세로) => (Number.isInteger(가로) && Number.isInteger(세로) && 가로 > 0 && 세로 > 0 ? { 가로, 세로 } : null);
  // PNG: 서명 8바이트 → IHDR(가로 · 세로 4바이트씩)
  if (b.length >= 24 && b.readUInt32BE(0) === 0x89504e47 && b.toString('latin1', 12, 16) === 'IHDR') return 맞음(b.readUInt32BE(16), b.readUInt32BE(20));
  // JPEG: 표지를 따라가 첫 SOF(C0~CF, C4 · C8 · CC 빼고)의 높이 · 너비
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i += 1; continue; }
      const m = b[i + 1];
      if (m === 0xff) { i += 1; continue; }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      const 길이 = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return 맞음(b.readUInt16BE(i + 7), b.readUInt16BE(i + 5));
      if (길이 < 2) return null;
      i += 2 + 길이;
    }
    return null;
  }
  // WebP: RIFF....WEBP 뒤 VP8 · VP8L · VP8X
  if (b.length >= 30 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const 꼴 = b.toString('latin1', 12, 16);
    if (꼴 === 'VP8 ') return 맞음(b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff);
    if (꼴 === 'VP8L') { const v = b.readUInt32LE(21); return 맞음((v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1); }
    if (꼴 === 'VP8X') return 맞음(b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1);
  }
  return null;
}

/** 그림 한 장의 위 토큰(12-04 GPT 검수 GA1). 크기를 읽으면 줄이지 않은 원래 크기로 두 산식 — 512px 타일(85 + 170 × 타일 수)과 32px 패치
 *  (패치 하나에 한 토큰) — 가운데 큰 쪽에 그림여유배를 곱하고, 적어도 그림위토큰(10,000)이다. 4096×3072는 패치 12,288개라 18,432토큰이다.
 *  최소치는 512×512 high도 덮는다 — GPT-4o mini는 그 한 장을 8,500토큰으로 센다(12-04 재검수 r2 GA5).
 *  detail low는 서버가 작게 줄여 보므로 그림낮음토큰(5,000 — 앞 판의 장당 어림을 내리지 않는다, 12-04 재검수 r3 GA1)이다. 크기를 읽지 못한 그림도 low가 아니면 그림위토큰으로 둔다 */
function 그림토큰(c) {
  if (c.detail === 'low') return 그림낮음토큰;
  const 크기 = 그림크기(c.image_url);
  if (!크기) return 그림위토큰;
  const { 가로, 세로 } = 크기;
  const 타일 = 85 + 170 * Math.ceil(가로 / 512) * Math.ceil(세로 / 512);
  const 패치 = Math.ceil(가로 / 32) * Math.ceil(세로 / 32);
  return Math.max(그림위토큰, Math.ceil(Math.max(타일, 패치) * 그림여유배));
}

/** 보낼 요청의 입력 어림 토큰(머리 몫 1,000은 어림셈이 더한다). 그림이 없으면 요청 JSON의 UTF-8 바이트 그대로다.
 *  그림이 있으면 data URL을 비운 JSON의 바이트 + 장마다 그림토큰 — base64 글자는 토큰으로 세지지 않는데 바이트로 세면 한 장이 수십만 토큰이 된다 */
function 검수입력어림(보낼몸, 보낼) {
  let 그림수 = 0, 그림합 = 0;
  const input = 보낼몸.input.map((m) => ({ ...m, content: m.content.map((c) => {
    if (c.type !== 'input_image') return c;
    그림수 += 1;
    그림합 += 그림토큰(c);
    return { ...c, image_url: '' };
  }) }));
  return 그림수 ? Buffer.byteLength(JSON.stringify({ ...보낼몸, input }), 'utf8') + 그림합 : Buffer.byteLength(보낼, 'utf8');
}

/** 위 어림(USD): 토큰은 1바이트 이상이라 입력어림(검수입력어림 — 글은 요청 JSON의 UTF-8 바이트) + 머리 몫 1,000토큰을 입력의 위로, 출력은 상한까지 — 보정을 곱한다.
 *  위 토큰이 긴 문맥 문턱을 넘을 수 있으면 요청 전체를 긴 문맥 단가로 잡고, 입력 토큰이 모두 캐시에 새로 쓰일 수도 있으니 입력 · 캐시쓰기 단가 가운데 큰 쪽으로 */
function 어림셈(값, 보정, 입력어림, 출력) {
  const 위입력 = 입력어림 + 1000, p = 단가줄(값, 위입력);
  return 올림4((위입력 * Math.max(p.입력, p.캐시쓰기) + 출력 * p.출력) / 1e6 * 보정);
}

/**
 * 보낼 자격과 예약 — 장부 잠금 안에서 차례로 한다(설계 검토 12-02 물음 1의 나 · 5절의 1). 자격을 본 때와 보내는 때 사이는 잠금을 푸는 순간뿐이다.
 *   허용 목록을 다시 읽어 그 이름이 아직 검수조직에 있고 모델 단가가 있는지 → 키 목록 · 키 값을 다시 읽어 안씀 · 확인일 · 키지문 · 시험 키를 보고
 *   → 장부에서 그 키의 조직표를 찾아(둘 이상이면 닫음, 모르면 등록일 때만 받음) → 방금 읽은 상한으로 합을 대 보고 → 예약 줄을 적는다.
 * 상한은 이 이름의 것만이 아니다(12-03 GC5). 같은 청구 조직의 키들(허용 목록의 다른 검수조직 가운데 적힌 키지문의 장부 조직표에 이 키의
 * 조직표가 들어 있는 것 — 응답이 두 조직을 알려 닫힌 키도 든다)은 합을 함께 쓰므로 31일 · 하루 상한도 그 가운데 가장 낮은 값으로 판정한다.
 * 조직표를 모르는 등록 요청은 제 상한만 쓴다.
 * 등록 요청은 어림이 반 센트(등록어림상한USD)를 넘으면 예약하지 않는다(GC8).
 * → { 예약, 키값, 지문, 조직표, 미등록, 값(단가), 보정, 어림 } 또는 { 거절: 까닭 }. 미등록은 이 예약을 잡은 때 장부가 이 키의 조직표를 몰랐는지다. 예약 줄에는 키지문과 그때 아는 조직표를 적는다.
 * 허용 목록 · 키 목록 · 장부가 통째로 깨졌으면 던진다(길 전체가 닫힌다). 조직표 값은 장부 줄과 부르는 함수 안에만 머문다.
 */
function 검수예약(이름, { 자리, 모델, 출력, 입력어림, 메모, 등록 = false }) {
  return 장부잠금(자리.장부, () => {
    const 허용 = 검수몫읽기(Date.now(), 자리);
    const o = 허용.조직.find((x) => x.이름 === 이름);
    if (!o) return { 거절: '허용 목록의 검수조직에서 빠졌다' };
    const 값 = 검수단가(허용, 모델);
    if (!값) return { 거절: `모델 ${모델}의 단가가 허용 목록에서 빠졌거나 0이다` };
    if (출력 > 허용.출력상한) return { 거절: `max_output_tokens(${출력})가 허용 목록의 출력상한토큰(${허용.출력상한})을 넘는다` };
    const { 키들, 까닭들 } = 검수키들(허용, 자리);
    const k = 키들.find((x) => x.이름 === 이름);
    if (!k) {
      const 까닭 = 까닭들.find((m) => m.startsWith(`${이름}: `));
      return { 거절: 까닭 ? 까닭.slice(이름.length + 2) : '키 목록에서 빠졌다' };
    }
    const 합 = 장부합안(장부줄들(자리.장부), { 이름, 갱신일: o.갱신일, 지문: k.지문 });
    if (합.표여럿) return { 거절: '이 키의 응답이 알려 준 청구 조직이 장부에 둘 이상 적혀 있어 닫는다 — 키를 새로 만들어 허용 목록에 적고 등록한다' };
    if (!합.조직표 && !등록) return { 거절: `이 키의 청구 조직을 아직 모른다 — 등록을 먼저 한다(node tools/lib/오픈AI키.mjs 검수키등록 ${이름})` };
    // 같은 청구 조직의 키들(GC5)은 상한도 바닥이 풀리는 날도 함께 쓴다
    const 함께 = 허용.조직.filter((x) => x === o || (x.키지문 !== null && 합.같은표지문.has(x.키지문)));
    // 바닥이 풀리는 날은 같은 청구 조직 별칭들이 함께 쓴다(12-04 GA5). 별칭들의 갱신일이 모두 같으면 그 날을, 모두 비었으면 바닥을 본 때부터
    // 31일을 쓴다. 서로 다르거나 한쪽만 비었으면(별칭 a는 15일, b는 1일인데 실제 조직은 20일일 수 있다) 설정이 어긋난 것이라 바닥이 있든 없든,
    // 31일이 지났든 닫는다 — 허용 목록의 갱신일을 하나로 맞출 때까지(12-04 재검수 r3 GA5)
    const 갱신일들 = new Set(함께.map((x) => x.갱신일 || null));
    if (갱신일들.size > 1) return { 거절: '같은 청구 조직에 서로 다른 갱신일이 적혀 있어 닫는다 — 허용 목록의 갱신일을 하나로 맞춘다' };
    const 함께갱신일 = [...갱신일들][0] ?? null;
    const 바닥까지 = 합.바닥때 == null ? null : 함께갱신일 ? 다음갱신(함께갱신일, 합.바닥때) : 합.바닥때 + 31 * 날ms;
    if (바닥까지 != null && 바닥까지 > Date.now()) return { 거절: `크레딧 바닥을 본 조직이라 ${new Date(바닥까지).toISOString().slice(0, 10)}까지 닫혀 있다` };
    const 어림 = 어림셈(값, 허용.보정, 입력어림, 출력);
    if (등록 && 어림 > 등록어림상한USD) return { 거절: `등록 요청의 위 어림 $${어림.toFixed(4)}가 반 센트($${등록어림상한USD})를 넘는다 — 허용 목록에 적은 그 모델의 입력, 캐시쓰기, 출력 단가와 어림보정이 맞는지 본다` };
    // 별칭마다 제 상한을 쓰면 낮춘 쪽의 상한을 넘겨 다른 별칭으로 보낸다 — 가장 낮은 상한을 함께 쓴다(GC5)
    const 낮은 = (칸) => 함께.reduce((a, x) => (x[칸] < a[칸] ? x : a), o);
    const 누구 = (x) => (x === o ? '' : `(같은 청구 조직에 적힌 ${x.이름}의 상한)`);
    const 달 = 낮은('달상한'), 하루 = 낮은('하루상한');
    if (합.달 + 어림 > 달.달상한) return { 거절: `지난 31일 $${합.달.toFixed(2)}에 이번 위 어림 $${어림.toFixed(2)}를 더하면 31일 상한 $${달.달상한}${누구(달)}을 넘는다` };
    if (합.하루 + 어림 > 하루.하루상한) return { 거절: `지난 24시간 $${합.하루.toFixed(2)}에 이번 위 어림 $${어림.toFixed(2)}를 더하면 하루 상한 $${하루.하루상한}${누구(하루)}을 넘는다` };
    const 예약 = `${Date.now().toString(36)}-${process.pid}-${crypto.randomUUID().slice(0, 8)}`;
    // 메모는 부르는 쪽이 지은 글이라 키 조각 · 조직 ID가 섞일 수 있다 — 장부에 남기기 전에 가린다(GA6)
    장부덧붙이기(자리.장부, { 조직: 이름, 단계: '예약', 예약, 어림USD: 어림, 모델, 메모: 가리기(메모 || ''), 키지문: k.지문, ...(합.조직표 ? { 조직표: 합.조직표 } : {}) });
    return { 예약, 키값: k.값, 지문: k.지문, 조직표: 합.조직표, 미등록: !합.조직표, 값, 보정: 허용.보정, 어림 };
  });
}

/** 이 답의 입력 토큰 가운데 캐시에서 읽은 것(cached_tokens)과 캐시에 새로 쓴 것(cache_write_tokens). 없으면 0, 입력 토큰을 넘지 않게 자른다 */
function 캐시토큰(u) {
  const 읽기 = Math.min(u.input_tokens, Math.max(0, Number(u.input_tokens_details?.cached_tokens) || 0));
  const 쓰기 = Math.min(u.input_tokens - 읽기, Math.max(0, Number(u.input_tokens_details?.cache_write_tokens) || 0));
  return { 읽기, 쓰기 };
}

/** 실제 토큰 값(USD, 보정 곱함). 입력 · 출력 토큰 수가 없으면 null — 그때는 예약 어림을 그대로 둔다. 출력 토큰에는 추론 토큰이 들어 있다.
 *  (입력 − 캐시 읽기 − 캐시 쓰기) × 입력 + 캐시 읽기 × 캐시입력 + 캐시 쓰기 × 캐시쓰기 + 출력 × 출력 (단가는 모두 검수단가가 확인한 값) */
function 사용값(u, 값, 보정) {
  if (!u || !Number.isFinite(u.input_tokens) || !Number.isFinite(u.output_tokens)) return null;
  const { 읽기, 쓰기 } = 캐시토큰(u);
  const p = 단가줄(값, u.input_tokens);
  return 올림4(((u.input_tokens - 읽기 - 쓰기) * p.입력 + 읽기 * p.캐시입력 + 쓰기 * p.캐시쓰기 + u.output_tokens * p.출력) / 1e6 * 보정);
}

const 크레딧바닥 = (오) => ['credit_balance_exhausted', 'insufficient_quota'].includes(오?.code) || 오?.type === 'insufficient_quota';
const 끝상태 = new Set(['completed', 'failed', 'incomplete', 'cancelled', 'canceled']);

/** 청구 조직 표 — 응답 머리 openai-organization 값의 sha256 앞 12자. 머리 값 자체는 이 함수 밖으로 내지 않는다(GA 재검수 Q3) */
const 조직표로 = (머리값) => (머리값 ? crypto.createHash('sha256').update(String(머리값)).digest('hex').slice(0, 12) : null);

/** 미등록 키의 등록 요청이 401 · 403으로 거절됐는지 — 이때만 응답 머리의 조직표를 적지 않는다(r2 GA1 · r3 GA2 · GA3) */
const 미등록거절 = (미등록등록, 상태) => Boolean(미등록등록 && (상태 === 401 || 상태 === 403));

/** 요청 하나 → { 상태, ok, 답, 글, 요청, 조직표 }. 응답 머리(조직표 · 요청 id)는 본문을 읽기 전에 뽑는다(12-03 GC6) — 다른 조직의 머리가 온 뒤
 *  본문을 읽다 끊기거나 시간이 지나도 이미 받은 조직표를 버리지 않게, 본문 읽기가 실패하면 던지는 오류의 「조직표」 칸에 실어 보낸다.
 *  오류 글에는 머리 값도 조직표도 싣지 않는다. fetch 자체가 실패하면(머리를 못 받음) 조직표 칸이 없다.
 *  머리받음(조직표)을 주면 본문을 읽기 전에 곧바로 부르고 그 판정을 「머리판」 칸(던질 때도)에 싣는다(12-04 GPT 검수 GA2) — 본문이 느리게 오는
 *  사이에 다른 프로세스가 장부를 읽어도 새 조직표가 이미 적혀 있어 그 키로 또 보내지 않는다. 본문은 그대로 끝까지 읽는다(바닥 판정에 쓴다).
 *  미등록 키의 등록 요청(미등록등록 — 만들기 POST와 물어 받기 GET 모두)이 401 · 403으로 거절되면 머리받음을 부르지 않는다(12-04 재검수 r2 GA1 ·
 *  r3 GA3) — 거절된 키의 조직표를 본문보다 먼저 적으면 본문이 늦는 사이 일반 검수가 그 키를 등록된 키로 읽는다. 이미 조직표가 있는 키의
 *  재등록은 여기에 들지 않는다 — 다른 조직 머리의 403도 곧바로 적어 키를 닫는다(r3 GA2). 던지는 오류에도 「상태」를 실어 부르는 쪽이 같은 판정을 하게 한다 */
async function 검수한번(키값, 주소, 방법, 몸, 제한ms, 머리받음 = null, 미등록등록 = false) {
  const 머리 = { Authorization: `Bearer ${키값}` };
  if (몸 !== undefined) 머리['Content-Type'] = 'application/json';
  const res = await fetch(주소, { method: 방법, headers: 머리, ...(몸 === undefined ? {} : { body: 몸 }), redirect: 'error', signal: AbortSignal.timeout(제한ms) });
  const 조직표 = 조직표로(res.headers.get('openai-organization')), 요청 = res.headers.get('x-request-id');
  const 판 = 머리받음 && !미등록거절(미등록등록, res.status) ? { 머리판: 머리받음(조직표) } : {};
  let 글;
  try { 글 = await res.text(); } catch (e) {
    throw Object.assign(new Error(`답 본문을 다 읽지 못했다(${res.status}): ${e?.message ?? e}`), { 조직표, 상태: res.status, ...판 });
  }
  let 답 = null;
  try { 답 = JSON.parse(글); } catch { /* JSON 아님 */ }
  return { 상태: res.status, ok: res.ok, 답, 글, 요청, 조직표, ...판 };
}

/**
 * 돈이 들지 않는 뒷정리(취소 · 지우기) → { ok, 상태 }. 검수 결과는 바꾸지 않는다(부르는 쪽이 실패를 알린다).
 * 429 · 5xx · 응답 없음은 잠깐 쉬고 두 번 더 해 본다. 404는 이미 없는 것이라 된 것으로 본다. 그 밖의 4xx는 다시 하지 않는다(GA8).
 */
async function 뒷정리(키값, 주소, 방법, 쉼 = [200, 600]) {
  let 상태 = '응답 없음';
  for (let i = 0; i <= 쉼.length; i++) {
    if (i) await 잠깐(쉼[i - 1]);
    let r;
    try { r = await 검수한번(키값, 주소, 방법, undefined, 30_000); } catch { 상태 = '응답 없음'; continue; }
    if (r.ok || r.상태 === 404) return { ok: true, 상태: r.상태 };
    상태 = r.상태;
    if (r.상태 !== 429 && r.상태 < 500) break;
  }
  return { ok: false, 상태 };
}

/** 요청 몸에서 받는 칸(GA5). 어림은 요청 바이트 · 그림 장수 · 출력 상한으로만 잡으므로, 그 밖의 값을 부를 수 있는 칸(도구 · 파일 입력 · 앞 응답 잇기 ·
 *  저장된 프롬프트 · 캐시 보관 기간 등)은 이름을 하나씩 막지 않고 받는 칸만 지나가게 한다. 그림은 로컬 파일을 옮긴 base64 data URL
 *  (png · jpeg · webp)만 받는다 — 밖의 주소 · file_id · svg는 막는다. background · store는 이 문이 켠다 */
const 받는칸 = Object.freeze(['model', 'reasoning', 'input', 'text', 'max_output_tokens']);
const 그림자료꼴 = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/][A-Za-z0-9+/=\r\n]*$/;
function 요청꼴검사(본문) {
  const 틀림 = (말) => 검수오류(2, `용도 「검수」의 요청 몸이 받는 꼴이 아니다 — ${말} (받는 칸: ${받는칸.join(' · ')}, input은 [{role, content:[{type: input_text, text} 또는 {type: input_image, image_url: base64 data URL, detail?}]}])`, { 보내기전: true });
  const 객체 = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  const 칸만 = (v, 칸들) => Object.keys(v).every((k) => 칸들.includes(k));
  if (!객체(본문)) throw 틀림('맨 위가 {…} 객체가 아니다');
  const 밖 = Object.keys(본문).filter((k) => !받는칸.includes(k));
  if (밖.length) throw 틀림(`받지 않는 칸 ${밖.join(' · ')}`);
  if (typeof 본문.model !== 'string' || !본문.model) throw 틀림('model이 없다');
  if (본문.reasoning !== undefined && !(객체(본문.reasoning) && 칸만(본문.reasoning, ['effort', 'summary']) && Object.values(본문.reasoning).every((v) => typeof v === 'string'))) {
    throw 틀림('reasoning은 {effort, summary?} 글 값만 받는다');
  }
  if (본문.text !== undefined) {
    const t = 본문.text, f = t?.format;
    const 형식맞음 = f === undefined || (객체(f) && ((f.type === 'text' && 칸만(f, ['type'])) || (f.type === 'json_schema' && 칸만(f, ['type', 'name', 'strict', 'schema', 'description']))));
    if (!객체(t) || !칸만(t, ['format', 'verbosity']) || (t.verbosity !== undefined && typeof t.verbosity !== 'string') || !형식맞음) {
      throw 틀림('text는 {format: json_schema 또는 text, verbosity?}만 받는다');
    }
  }
  if (!Array.isArray(본문.input) || !본문.input.length) throw 틀림('input은 메시지 배열이어야 한다');
  const 글조각 = (c) => 객체(c) && 칸만(c, ['type', 'text']) && c.type === 'input_text' && typeof c.text === 'string';
  const 그림조각 = (c) => 객체(c) && 칸만(c, ['type', 'image_url', 'detail']) && c.type === 'input_image'
    && typeof c.image_url === 'string' && c.image_url.length <= 그림최대글자 && 그림자료꼴.test(c.image_url)
    && (c.detail === undefined || ['low', 'high', 'auto'].includes(c.detail));
  let 그림수 = 0;
  for (const m of 본문.input) {
    if (!객체(m) || !칸만(m, ['role', 'content']) || !['user', 'developer', 'system'].includes(m.role)) throw 틀림('input의 메시지는 {role: user · developer · system, content}만 받는다');
    if (!Array.isArray(m.content) || !m.content.length || !m.content.every((c) => 글조각(c) || 그림조각(c))) {
      throw 틀림(`content는 input_text 글과 로컬 base64 그림(png · jpeg · webp, data URL ${그림최대글자}자까지)만 받는다(파일 입력과 밖의 그림 주소는 어림 밖이다)`);
    }
    그림수 += m.content.filter((c) => c.type === 'input_image').length;
  }
  if (그림수 > 그림최대장수) throw 틀림(`그림은 한 요청에 ${그림최대장수}장까지다(${그림수}장)`);
}

/**
 * 용도 「검수」의 한 번. 만들기()는 { 주소: <바탕>/responses, 몸: JSON, json: true }여야 한다. 몸은 받는 칸만 지나간다(요청꼴검사).
 * max_output_tokens가 없으면 허용 목록의 출력상한토큰으로 채우고, 넘으면 거절한다. background · store는 이 문이 켠다(끝나면 지운다).
 * 조직마다: 잠금 안에서 자격을 다시 보고 예약(검수예약) → 시작 여유를 보고 만들기(값나가는요청) → 끝날 때까지 물어 받기 → 토큰 값으로 고침.
 * 만들기()가 준 주소는 이 부름을 시작할 때 검수자리가 읽은 바탕(자리.바탕)과 대 본다 — 바탕주소()를 다시 읽지 않는다(12-03 GC1).
 * 청구 조직 표를 모르는 키는 예약에서 닫힌다(등록을 먼저 한다). 응답 머리의 청구 조직이 아는 조직표와 다르면 그 값을 장부에 적고(그 키는 닫힌다)
 * 응답 id를 알면 바탕 응답을 취소하고 지운 뒤, 예약을 남긴 채 멈춘다(다음 조직으로 넘어가지 않는다). 머리는 본문을 읽기 전에 보므로 본문이
 * 끊겨도 대 본다(GC6). 그 값을 장부에 적지 못했으면 「닫혔다」고 하지 않는다(GC7 — 다음 부름이 같은 자리에서 다시 보고 닫는다).
 * 다른 조직을 알린 응답이 4xx 크레딧 바닥이면 예약 취소와 함께 바닥 줄을 응답이 알려 준 조직표로 적는다(GC2 — 그 조직의 다른 키가 닫힌다).
 * 크레딧 바닥 · 키 거절(401) · 권한 없음(403)은 예약을 취소하고(값이 안 나감) 다음 조직으로. 바닥은 취소와 한 잠금에서 적고, 그 주기 동안 닫는다.
 * 제한ms는 묶음 전체의 마감이다 — 다음 조직으로 넘어가도 다시 시작하지 않는다. 물어 받기는 마감까지만 하고(한 번이 1초 안에서 넘길 수 있다),
 * 마감 뒤에는 취소와 지우기만 보낸다.
 * 그 밖의 4xx(속도 제한 포함)는 예약을 취소하고 멈춘다. 끝나지 않음 · 5xx · 시간 초과 · 토큰 수 없음은 예약을 남긴다.
 * 등록(검수키등록만 넘긴다 — { 이름, 배움, 까닭, 바닥 })이면 그 이름 하나에만 보내고, 조직표를 몰라도 예약을 받고(반 센트 안), 머리를 처음 본 자리에서
 *   조직표 줄을 적고, 끝 상태가 무엇이든 정산한 뒤 { 상태 }를 돌려준다. 배웠는지는 등록.배움에, 그 조직의 크레딧 바닥을 적었는지는 등록.바닥에
 *   남는다(던져도 남는다).
 */
async function 검수로부르기(만들기, { 알림 = () => {}, 제한ms = 45 * 60 * 1000, 메모, 방법 = 'POST', 키이름, 날글, 물음간격ms } = {}, 등록 = null) {
  if (방법 !== 'POST' || 키이름 || 날글) throw 검수오류(2, '용도 「검수」는 Responses 만들기(POST)만 받는다 — 키이름 · 날글 · 다른 방법은 쓰지 않는다', { 보내기전: true });
  if (!(Number.isFinite(제한ms) && 제한ms > 0)) throw 검수오류(2, '용도 「검수」의 제한ms는 0보다 큰 수여야 한다', { 보내기전: true });
  // 시험 자리 불변식(GA1)은 검수자리가 맨 먼저 본다 — 공식 주소에 시험 자리가 켜져 있거나, 가짜 서버에 시험 자리 셋이 다 없으면 닫힌다
  const 자리 = 검수자리();
  const { 장부 } = 자리;
  // 첫머리의 확인은 닫힘을 일찍 알리고 요청 몸을 다듬는 몫이다 — 보낼 자격은 조직마다 예약 잠금 안에서 다시 본다(검수예약)
  const 허용 = 검수몫읽기(Date.now(), 자리);
  if (등록 && !허용.조직.some((o) => o.이름 === 등록.이름)) throw 닫힘('등록할 이름이 허용 목록의 검수조직에 없다 — 허용 목록에 먼저 적는다');
  const 처음 = 검수키들(허용, 자리);
  const 키들 = 처음.키들.filter((k) => !등록 || k.이름 === 등록.이름).map(({ 이름 }) => ({ 이름 }));
  const 까닭들 = 처음.까닭들.filter((m) => !등록 || m.startsWith(`${등록.이름}: `));
  for (const 까닭 of 까닭들) 알림(`검수 API: ${까닭}. 이 조직은 쓰지 않는다`);
  if (!키들.length) throw 닫힘(`허용 목록의 조직 가운데 쓸 수 있는 키가 없다(${까닭들.join(' / ')})`);
  const { 주소, 몸, json } = 만들기();
  // 키를 고른 판정(자리.공식)과 같은 때의 바탕으로만 보낸다 — 만들기 안에서 바탕 설정이 바뀌어 새 주소가 와도 그 주소로 보내지 않는다(GC1)
  if (주소 !== `${자리.바탕}/responses` || !json || typeof 몸 !== 'string') throw 검수오류(2, '용도 「검수」는 이 부름을 시작할 때의 바탕 주소(<바탕>/responses)에 JSON 몸 하나로만 보낸다', { 보내기전: true });
  let 본문;
  try { 본문 = JSON.parse(몸); } catch { throw 검수오류(2, '용도 「검수」의 몸이 JSON이 아니다', { 보내기전: true }); }
  요청꼴검사(본문);
  if (!검수단가(허용, 본문.model)) throw 닫힘(`모델 ${본문.model}의 단가(입력 · 캐시입력 · 캐시쓰기 · 출력, 긴문맥이 있으면 그 안에도)가 허용 목록에 없거나 0이다 — 단가를 모르는 모델은 부르지 않는다`);
  const 출력 = 본문.max_output_tokens ?? 허용.출력상한;
  if (!Number.isInteger(출력) || 출력 < 1 || 출력 > 허용.출력상한) throw 검수오류(2, `max_output_tokens는 허용 목록의 출력상한토큰(${허용.출력상한}) 안의 정수여야 한다`, { 보내기전: true });
  const 보낼몸 = { ...본문, max_output_tokens: 출력, background: true, store: true };
  const 보낼 = JSON.stringify(보낼몸);
  const 입력어림 = 검수입력어림(보낼몸, 보낼);
  const 간격 = (n) => (Number.isFinite(물음간격ms) ? 물음간격ms : [1000, 2000, 4000, 8000][n] ?? 10_000);
  const 쉼 = Number.isFinite(물음간격ms) ? [물음간격ms, 물음간격ms] : [200, 600];
  const 뺀 = [...까닭들];
  let 보냄 = false;
  // 묶음 하나의 마감은 여기서 한 번만 정한다 — 다음 조직으로 넘어가도 다시 시작하지 않고 남은 시간만 준다(GA 재검수 6)
  const 마감 = Date.now() + 제한ms, 남은때 = () => 마감 - Date.now(), 분 = Math.round(제한ms / 60_000), 여유 = 검수시작여유(제한ms);
  const 적기 = (줄들, 못적음) => { try { 장부여럿(장부, 줄들); return true; } catch (e) { 알림(`검수 API: ${못적음} — ${가리기(e.message)}`); return false; } };
  /** 값이 나가는 요청(만들기 POST)은 이 함수로만 보낸다(설계 검토 12-02 물음 6). 남은 시간을 한 번 재고, 응답 id를 받을 시작 여유가 없으면
   *  보내지 않고 null. 넉넉하면 「보냄」을 켜고 그 잰 값으로 보낸다 — 재는 것과 fetch 시작 사이에 await가 없다(검수한번은 fetch까지 곧바로 간다) */
  const 값나가는요청 = (키값, 머리받음, 미등록등록) => {
    const 남 = 남은때();
    if (남 < 여유) return null;
    보냄 = true;
    return 검수한번(키값, 주소, 'POST', 보낼, Math.min(남, 5 * 60_000), 머리받음, 미등록등록);
  };
  try {
    for (const [i, k] of 키들.entries()) {
      if (남은때() < 여유) throw 검수오류(1, `검수 API 시간 초과(${분}분) — 묶음의 마감이 가까워 다음 조직(${k.이름})으로 보내지 않았다`, { 보내기전: !보냄 });
      const 잡음 = 검수예약(k.이름, { 자리, 모델: 본문.model, 출력, 입력어림, 메모, 등록: Boolean(등록) });
      if (잡음.거절) { 뺀.push(`${k.이름}: ${잡음.거절}`); 알림(`검수 API: ${k.이름} — ${잡음.거절}. 이 조직은 쓰지 않는다`); continue; }
      const { 키값, 지문, 값, 보정, 어림 } = 잡음;
      // 이 예약을 잡은 때 아직 조직표가 없던 키의 등록인지 — 이때만 401 · 403의 머리를 적지 않는다(만들기 · 물어 받기 모두, r3 GA2 · GA3).
      // 이미 조직표가 있는 키의 재등록은 다른 조직 머리를 곧바로 적어 닫는다
      const 미등록등록 = Boolean(등록 && 잡음.미등록);
      // 물어 받기(GET)는 부를 때마다 다시 잰다(12-04 재검수 r4 GA1 · GA4) — 만들기 응답의 머리로 이미 조직표를 배웠으면 더는 미등록이 아니라서
      // 그 뒤 GET이 다른 조직 머리의 401 · 403을 주면 곧바로 적어 키를 닫는다. 만들기에 머리가 없어 아직 못 배웠으면 그대로 적지 않는다(r3 GA3)
      const 미등록등록지금 = () => Boolean(미등록등록 && !등록.배움);
      /** 등록 요청이 401 · 403이면 머리를 배웠어도 쓸 수 있는 키가 아니다(GA8) — 본문이 JSON이 아니거나 읽다 끊겨도 상태만으로 거절이다(r4 GA2) */
      const 거절보기 = (상태, 답) => {
        if (등록 && (상태 === 401 || 상태 === 403) && !등록.거절) 등록.거절 = `${상태} ${답?.error?.code || ''}`.trim();
      };
      // 이 키의 줄에는 늘 키지문과 그때 아는 조직표를 적는다. 등록은 모르는 채 시작해 머리를 처음 본 자리에서 배운다
      let 아는표 = 잡음.조직표;
      const 줄 = (덧) => ({ 조직: k.이름, ...덧, 키지문: 지문, ...(아는표 ? { 조직표: 아는표 } : {}) });
      const 취소줄 = () => 줄({ 단계: '취소', 예약: 잡음.예약, USD: 0 });
      const 바닥줄 = () => 줄({ 단계: '바닥' });
      const 바닥알림 = () => 알림(`검수 API: ${k.이름} 조직의 API 크레딧이 바닥났다 — 이 주기 동안 검수에 쓰지 않는다(받아쓰기 몫을 깎지 않게)`);
      const 오류 = (코드, 말, 상태) => 검수오류(코드, 말, { 상태, 키값 });
      // 다른 조직을 본 값을 장부에 적었는지(GC7) — 적지 못했으면 이 키는 아직 닫히지 않았으므로 닫혔다고 하지 않는다
      let 다름적음 = true;
      const 다른조직 = () => `${k.이름} 키의 응답이 알려 준 청구 조직이 장부에 적힌 것과 다르다 — ${다름적음
        ? '그 값을 장부에 적어 이 키는 닫혔다(키를 새로 만들어 허용 목록에 적고 등록한다)'
        : '그 값을 장부에 적지 못해 이 키는 아직 닫히지 않았다. 장부를 쓸 수 있게 한 뒤 다시 부르면 같은 자리에서 닫힌다'}`;
      /** 응답 머리의 조직표를 아는 값과 대 본다 → '없음' · '같음' · '배움' · '다름'. 장부의 이 키 지도에 없는 값이면 곧바로 한 줄 적는다
       *  (정산을 기다리지 않는다 — 그 뒤 시간 초과로 끝 줄이 안 적혀도 본 것을 잃지 않게). 값은 장부에만 적고 알림 · 오류 글에는 싣지 않는다 */
      const 머리보기 = (표) => {
        if (!표) return '없음';
        if (표 === 아는표) { if (등록) 등록.배움 = true; return '같음'; }
        const 적음 = 적기([{ 조직: k.이름, 단계: '조직표', 키지문: 지문, 조직표: 표 }], '응답이 알려 준 청구 조직 표를 장부에 적지 못했다');
        if (아는표 === null) {
          아는표 = 표;
          if (등록) { 등록.배움 = 적음; if (!적음) 등록.까닭 = '응답이 알려 준 청구 조직 표를 장부에 적지 못했다(알림을 본다)'; }
          return '배움';
        }
        if (등록) 등록.배움 = false;
        다름적음 = 적음;
        return '다름';
      };
      /** 응답 하나의 서버 뒷정리 — 지우기와 취소하고지우기. 응답 id는 끝 6자만 알린다(GA8) */
      const 뒤처리 = (id) => {
        const 이곳 = `${주소}/${encodeURIComponent(id)}`;
        // 서버 보관분(store) 지우기 — 끝내 못 지워도 검수 결과는 그대로 두고 알린다
        const 지우기 = async () => {
          const d = await 뒷정리(키값, 이곳, 'DELETE', 쉼);
          if (!d.ok) 알림(`검수 API: 서버 보관분을 지우지 못했다(${d.상태}, 응답 …${id.slice(-6)}) — 검수 결과는 그대로다`);
        };
        // 취소하고 지운 뒤, 취소가 받아들여졌는지를 던지는 글에 넣는다
        const 취소하고지우기 = async () => {
          const c = await 뒷정리(키값, `${이곳}/cancel`, 'POST', 쉼);
          await 지우기();   // 취소한 응답의 서버 보관분도 지운다
          return c.ok ? '바탕 응답을 취소했다' : c.상태 === '응답 없음' ? '취소 요청에 응답이 없었다' : `취소 요청이 거절됐다(${c.상태})`;
        };
        return { 이곳, 지우기, 취소하고지우기 };
      };
      /** 응답 객체의 정산 줄 — 토큰 수가 왔으면 실제 값의 끝 줄, 아니면 null(예약 어림을 그대로 둔다) */
      const 끝줄로 = (응답) => {
        const USD = 사용값(응답.usage, 값, 보정);
        if (USD == null) return null;
        const u = 응답.usage, 캐 = 캐시토큰(u);
        return 줄({ 단계: '끝', 예약: 잡음.예약, USD, 상태: 응답.status,
          사용: { 입력: u.input_tokens, 캐시입력: 캐.읽기, 캐시쓰기: 캐.쓰기, 출력: u.output_tokens, 추론: u.output_tokens_details?.reasoning_tokens ?? null } });
      };
      /** 다른 조직을 알린 응답이 200으로 왔지만 이미 크레딧 바닥으로 끝난 것(만들기 · 물어 받기, 12-04 GPT 검수 GA4)이면 정산(토큰이 없으면 취소)과
       *  바닥 줄을 한 잠금에서 응답이 알려 준 조직표로 적고 서버 보관분을 지운다 — 4xx 바닥(GC2)과 같게 그 조직의 다른 키를 닫는다.
       *  정산 끝 줄에도 응답이 알려 준 실제 청구 조직(받은표)을 적는다(12-04 재검수 r2 GA3 · GA6).
       *  해당하지 않으면 null, 해당하면 던질 오류 글의 꼬리 — 장부에 적지 못했으면 「적었다」고 하지 않는다(r2 GA4) */
      const 다름바닥 = async (응답, 받은표) => {
        if (!응답 || 응답.status === 'completed' || !끝상태.has(응답.status) || !크레딧바닥(응답.error || {})) return null;
        const 끝줄 = 끝줄로(응답);
        const 적음 = 적기([끝줄 ? { ...끝줄, 조직표: 받은표 } : 취소줄(), { 조직: k.이름, 단계: '바닥', 키지문: 지문, 조직표: 받은표 }], '정산과 바닥을 적지 못했다(다음 부름이 다시 본다)');
        알림(적음
          ? `검수 API: ${k.이름} 키의 응답이 알려 준 청구 조직의 API 크레딧이 바닥났다 — 그 조직의 키는 이 주기 동안 검수에 쓰지 않는다`
          : `검수 API: ${k.이름} 키의 응답이 알려 준 청구 조직의 API 크레딧이 바닥났는데 장부에 적지 못해 그 조직은 아직 닫히지 않았다 — 장부를 쓸 수 있게 한 뒤 다시 부르면 같은 자리에서 닫힌다`);
        await 뒤처리(응답.id).지우기();
        return 적음
          ? '응답이 크레딧 바닥으로 끝나 정산하고 응답이 알려 준 조직의 크레딧 바닥도 적었다'
          : '응답이 크레딧 바닥으로 끝났지만 정산과 바닥을 장부에 적지 못해 응답이 알려 준 조직은 아직 닫히지 않았다';
      };
      const 시작 = Date.now();
      const 나감 = 값나가는요청(키값, 머리보기, 미등록등록);
      if (!나감) {
        적기([취소줄()], '예약 취소를 적지 못했다(어림이 남는다)');
        throw 검수오류(1, `검수 API 시간 초과(${분}분) — 묶음의 마감이 가까워 ${k.이름}에 보내지 않았다(응답 id를 받을 여유가 남지 않았다)`, { 보내기전: !보냄 });
      }
      let r;
      try { r = await 나감; }
      catch (e) {
        // 머리는 받았는데 본문을 읽다 끊겼으면 그 머리로도 청구 조직을 대 본다(GC6). 응답 id를 모르니 취소하지 못하고 예약을 남긴다.
        // 등록이면 여기서도 배운다(머리를 처음 본 자리에서 조직표 줄을 적는다)
        // 미등록 키의 등록 요청이 401 · 403이면 거절된 키라 머리를 보지 않는다(r2 GA1 · r3 GA2)
        // 401 · 403 본문을 읽다 끊겼어도 등록은 거절로 끝낸다 — 머리로 배운 채 성공으로 돌려주지 않는다(r4 GA2)
        거절보기(e?.상태, null);
        if (!미등록거절(미등록등록, e?.상태) && (e?.머리판 ?? 머리보기(e?.조직표)) === '다름') throw 오류(1, `검수 API: ${다른조직()} — 답 본문을 다 받지 못해 응답 id를 모른다. 값이 나갔을 수 있어 예약을 남긴다`);
        throw 오류(1, `검수 API 요청이 끝나지 않았다(${k.이름}) — 값이 나갔을 수 있어 예약을 남긴다: ${e.message}`);
      }
      // 오류 봉투({ error })와 응답 객체를 가른다 — 끝난 응답 객체에도 error 칸이 있다(status failed). id가 있는 200은 응답이다
      const 응답됨 = r.ok && typeof r.답?.id === 'string';
      거절보기(r.상태, r.답);
      // 미등록 키의 등록 요청이 401 · 403으로 거절됐으면 본문을 받은 뒤에도 조직표를 적지 않는다 — 거절된 키를 등록된 키로 남기지 않는다(r2 GA1).
      // 이미 조직표가 있는 키의 재등록이면 다른 조직 머리를 적고 닫는다(r3 GA2)
      if (!미등록거절(미등록등록, r.상태) && (r.머리판 ?? 머리보기(r.조직표)) === '다름') {
        const 바닥말 = 응답됨 ? await 다름바닥(r.답, r.조직표) : null;
        if (바닥말) throw 오류(1, `검수 API: ${다른조직()} — ${바닥말}`);
        if (응답됨) { const 말 = await 뒤처리(r.답.id).취소하고지우기(); throw 오류(1, `검수 API: ${다른조직()} — ${말}. 값이 나갔을 수 있어 예약을 남긴다`); }
        if (r.답 && r.상태 >= 400 && r.상태 < 500) {
          // 응답이 알려 준 조직이 크레딧 바닥이라고 답했으면 예약 취소와 한 잠금에서 바닥 줄을 그 조직표로 적는다 — 그 조직의 다른 키가
          // 다시 보내지 않게(GC2). 줄()은 이 키가 알던 옛 조직표를 붙이므로 바닥 줄에는 쓰지 않는다
          const 바닥 = 크레딧바닥(r.답.error || {});
          적기(바닥 ? [취소줄(), { 조직: k.이름, 단계: '바닥', 키지문: 지문, 조직표: r.조직표 }] : [취소줄()],
            바닥 ? '예약 취소와 바닥을 적지 못했다(다음 부름이 다시 본다)' : '예약 취소를 적지 못했다(어림이 남는다)');
          if (바닥) 알림(`검수 API: ${k.이름} 키의 응답이 알려 준 청구 조직의 API 크레딧이 바닥났다 — 그 조직의 키는 이 주기 동안 검수에 쓰지 않는다`);
          throw 오류(1, `검수 API: ${다른조직()} — ${r.상태} 거절이라 예약은 취소했다${바닥 ? '(응답이 알려 준 조직의 크레딧 바닥도 적었다)' : ''}`, r.상태);
        }
        throw 오류(1, `검수 API: ${다른조직()} — 값이 나갔을 수 있어 예약을 남긴다`, r.상태);
      }
      if (!응답됨) {
        const 오 = r.답?.error || {};
        // 401 · 403은 본문이 JSON이 아니어도(빈 글 · HTML 오류 쪽) 키 거절로 다룬다 — 예약을 취소하고 다음 조직으로(r4 GA2)
        if ((r.답 && 크레딧바닥(오)) || r.상태 === 401 || r.상태 === 403) {
          // 예약 취소와 바닥 줄은 한 잠금 안에서 함께 적는다 — 「예약은 빠졌는데 바닥은 아직 없는」 장부를 다른 검수가 읽지 않게(GA 재검수 2)
          const 바닥 = 크레딧바닥(오);
          const 적음 = 적기(바닥 ? [취소줄(), 바닥줄()] : [취소줄()], 바닥 ? '예약 취소와 바닥을 적지 못했다(다음 부름이 다시 본다)' : '예약 취소를 적지 못했다(어림이 남는다)');
          if (바닥) 바닥알림();
          if (바닥 && 등록 && 적음) 등록.바닥 = true;
          // 등록 요청의 키 거절 · 권한 없음은 머리를 배웠어도 쓸 수 있는 키가 아니다(12-04 GPT 검수 GA8) — 위 거절보기가 이미 적었다
          // 까닭 글(가린 뒤 200자)도 남긴다 — 401은 틀린 키와 「이 키에 Responses 권한이 없다」가 같은 상태로 온다(12-02 첫 실제 호출)
          뺀.push(`${k.이름}: ${r.상태} ${오.code || ''} ${가리기(String(오.message || ''), [키값]).slice(0, 200)}`.replace(/\s+/g, ' ').trim());
          if (i < 키들.length - 1) { 알림(`검수 API: ${k.이름} ${r.상태} ${오.code || ''} — 다음 조직(${키들[i + 1].이름})으로`); continue; }
          throw 오류(3, `검수 API: 쓸 조직이 남지 않았다(${뺀.join(' · ')}) — 돈 드는 길로 돌리지 않는다`);
        }
        if (r.답 && r.상태 >= 400 && r.상태 < 500) { 적기([취소줄()], '예약 취소를 적지 못했다(어림이 남는다)'); throw 오류(1, `검수 API 오류(${k.이름}) ${r.상태} ${오.code || ''}: ${오.message || ''} (요청 ${r.요청})`, r.상태); }
        throw 오류(1, `검수 API 답을 읽지 못했다(${k.이름} · ${r.상태}) — 값이 나갔을 수 있어 예약을 남긴다: ${r.글.slice(0, 200)}`, r.상태);
      }
      let 답 = r.답, 실패 = 0, n = 0;
      const { 이곳, 지우기, 취소하고지우기 } = 뒤처리(답.id);
      while (!끝상태.has(답.status)) {
        // 잠깐 쉰 뒤에 남은 때를 다시 센다 — 이미 지났으면 물어보지 않고 바로 취소한다(GA9).
        // 쉬는 사이에 마감이 오면(쉴 ≥ 남) 마감까지만 자고 깬 뒤에는 지난 것으로 본다 — 타이머가 몇 ms 일찍 깨도 물어보지 않는다
        const 쉴 = 간격(n++), 남 = 남은때();
        if (남 > 0) await 잠깐(Math.min(쉴, 남));
        const 남음 = 쉴 >= 남 ? 0 : 남은때();
        if (남음 <= 0) {
          const 취소말 = await 취소하고지우기();
          throw 오류(1, `검수 API 시간 초과(${분}분, ${k.이름}) — ${취소말}. 값이 나갔을 수 있어 예약을 남긴다`);
        }
        let p = null, 까닭 = '', 받은표 = null;
        // 한 번 물어보는 시간도 남은 때 안에서만 — 60초를 넘지 않고, 적어도 1초(값이 나가지 않는 요청이다)
        // 머리는 본문을 읽기 전에 대 본다(GA2). 본문을 읽다 끊긴 물어 받기의 머리도 대 본다(GC6) — 응답 id는 알므로 취소하고 지운다
        let 머리판 = '없음';
        // 미등록 키의 등록이면 물어 받기의 401 · 403 머리도 적지 않는다(r3 GA3) — 본문이 늦는 사이 일반 검수가 그 키를 등록된 키로 읽지 않게
        // 미등록인지는 이 GET을 부르는 때에 잰다(r4 GA1 · GA4) — 만들기의 머리로 이미 배웠으면 이 GET의 다른 조직 머리를 곧바로 적는다
        const 미등록이번 = 미등록등록지금();
        let 물음상태;
        try { p = await 검수한번(키값, 이곳, 'GET', undefined, Math.max(1000, Math.min(60_000, 남음)), 머리보기, 미등록이번); 받은표 = p.조직표; 머리판 = p.머리판 ?? '없음'; 물음상태 = p.상태; }
        catch (e) { 까닭 = e.message; 받은표 = e?.조직표 ?? null; 물음상태 = e?.상태; 머리판 = 미등록거절(미등록이번, e?.상태) ? '없음' : e?.머리판 ?? 머리보기(받은표); }
        // 등록의 GET이 401 · 403이면 본문이 끊겼거나 JSON이 아니어도 거절로 끝낸다(r4 GA1 · GA2)
        거절보기(물음상태, p?.답);
        if (머리판 === '다름') {
          const 바닥말 = p?.ok && p.답?.id === 답.id ? await 다름바닥(p.답, 받은표) : null;
          if (바닥말) throw 오류(1, `검수 API: ${다른조직()} — ${바닥말}`);
          const 취소말 = await 취소하고지우기();
          throw 오류(1, `검수 API: ${다른조직()} — ${취소말}. 값이 나갔을 수 있어 예약을 남긴다`);
        }
        if (등록?.거절) {
          // 거절된 키로 더 물어보지 않는다 — 취소하고 지운다. 만들기는 받아들여졌으니 값이 나갔을 수 있어 예약을 남긴다
          const 취소말 = await 취소하고지우기();
          throw 오류(1, `검수 API: ${k.이름} 키의 물어 받기가 ${물음상태}로 거절됐다 — ${취소말}. 값이 나갔을 수 있어 예약을 남긴다`, 물음상태);
        }
        if (p?.ok && p.답 && p.답.id === 답.id) { 답 = p.답; 실패 = 0; continue; }
        if (++실패 >= 5) {
          const 취소말 = await 취소하고지우기();
          throw 오류(1, `검수 API 답을 다섯 번 잇달아 물어보지 못했다(${k.이름} · ${p ? p.상태 : 까닭}) — ${취소말}. 예약을 남긴다`);
        }
      }
      const 초 = Math.round((Date.now() - 시작) / 1000);
      const 끝줄 = 끝줄로(답), USD = 끝줄 ? 끝줄.USD : null;
      // 바탕 응답이 200으로 열린 뒤 크레딧 바닥으로 끝난 것 — 동기 429 바닥과 같게 다룬다(12-02 카본 검수 A3)
      const 늦은바닥 = 답.status !== 'completed' && 크레딧바닥(답.error || {});
      // 늦은 바닥: 정산(토큰이 왔으면 끝 줄, 아니면 취소 — 토큰이 쓰이지 않은 거절)과 바닥 줄을 한 잠금에서 함께 적고, 서버 뒷정리는 그 뒤에 한다(GA 재검수 2)
      if (늦은바닥) {
        const 적음 = 적기([끝줄 ?? 취소줄(), 바닥줄()], '정산과 바닥을 적지 못했다(다음 부름이 다시 본다)');
        바닥알림();
        if (등록 && 적음) 등록.바닥 = true;
      }
      else if (끝줄) 적기([끝줄], '실제 값을 장부에 적지 못했다(예약 어림이 남는다)');
      else 알림(`검수 API: 답에 토큰 수가 없어 예약 어림 $${어림}을 그대로 둔다(${k.이름})`);
      await 지우기();
      // 등록은 출력 상한 16에 걸려 incomplete로 끝나는 것이 보통이다 — 끝 상태가 무엇이든 정산했으면 돌려준다(배웠는지는 등록.배움)
      if (등록) return { 상태: 답.status };
      if (답.status === 'completed') return { 답, 글: JSON.stringify(답), 요청: r.요청, 초, 쓴키: k.이름, 어림USD: 어림, USD, 제한ms };
      const 오 = 답.error || {};
      if (늦은바닥) {
        뺀.push(`${k.이름}: ${답.status} ${오.code || ''}`.trim());
        if (i < 키들.length - 1) { 알림(`검수 API: ${k.이름} ${답.status} ${오.code || ''} — 다음 조직(${키들[i + 1].이름})으로`); continue; }
        throw 오류(3, `검수 API: 쓸 조직이 남지 않았다(${뺀.join(' · ')}) — 돈 드는 길로 돌리지 않는다`);
      }
      throw 오류(1, `검수 API 답이 끝나지 못했다(${k.이름} · ${답.status}${답.incomplete_details?.reason ? ` · ${답.incomplete_details.reason}` : ''}${오.code ? ` · ${오.code}` : ''})${오.message ? `: ${오.message}` : ''}`);
    }
  } catch (e) {
    // 한 조직에라도 보낸 뒤의 실패는 「보내기 전」이 아니다 — 뒤 조직의 예약이 닫혀 끝나도 부르는 쪽이 계정을 다시 읽게 표시만 뗀다(닫힘 글은 그대로, GA 재검수 1)
    if (보냄 && e?.보내기전) delete e.보내기전;
    throw e;
  }
  if (!보냄) throw 닫힘(`쓸 수 있는 조직이 없다(${뺀.join(' · ')})`);
  throw 검수오류(3, `검수 API: 쓸 조직이 남지 않았다(${뺀.join(' · ')}) — 돈 드는 길로 돌리지 않는다`);
}

/** 등록할 모델 — 주지 않으면 허용 목록에서 단가가 확인된 모델이 하나뿐일 때 그 모델 */
function 등록모델() {
  const 허용 = 검수몫읽기(Date.now(), 검수자리());
  const 모델들 = Object.keys(허용.단가).filter((m) => 검수단가(허용, m));
  if (모델들.length !== 1) throw 검수오류(2, `등록에 쓸 모델을 --모델로 준다(허용 목록에 단가가 확인된 모델이 ${모델들.length}개다)`, { 보내기전: true });
  return 모델들[0];
}

/**
 * 키 등록 — 운영자가 키를 허용 목록의 검수조직에 적은 직후에 한 번 부른다(설계 검토 12-02 3절). 검수 흐름은 청구 조직 표를 아는 키로만
 * 본 요청을 보내므로 새 키는 이것을 거쳐야 쓰인다. 문이 이미 보내는 바탕 만들기 꼴(만들기 → 물어 받기 → 지우기)에 가장 작은 몸(한 낱말,
 * 출력 상한 16)을 실어 그 조직 하나에만 보낸다. 자격 · 예약 · 시작 여유 · 정산 · 뒷정리 · 가리기는 검수와 같은 길이고 값이 조금 나간다.
 * 조직표를 몰라도 예약을 받는다(합은 이 키의 줄 + 조직을 알 수 없는 금액 줄, 어림은 반 센트 안이어야 한다). 응답 머리를 처음 본 자리에서
 * 조직표 줄을 적는다 — 본문을 읽다 끊겨도 머리만으로 배운다. 이미 아는 키면 「이 키가 아직 그 조직인가」를 다시 보는 확인이 된다(다르면 그 키는 닫힌다).
 * → { 배웠다: true } · { 배웠다: true, 바닥: true }(배웠지만 그 조직의 크레딧 바닥을 장부에 적었다 — 이 주기 동안 검수에 쓰이지 않는다, 12-03 GC10)
 *   · { 배웠다: false, 거절: true, 까닭 }(키 거절 401 · 권한 없음 403 — 머리를 받았어도 쓸 수 없는 키다, 12-04 GA8) 또는 { 배웠다: false, 까닭 }. 던지지 않는다. 조직표 값은 돌려주지도 알리지도 않는다(장부에만 있다).
 */
export async function 검수키등록(이름, { 모델, 알림 = () => {}, 제한ms = 2 * 60_000, 물음간격ms } = {}) {
  const 등록 = { 이름: String(이름 ?? ''), 배움: false, 까닭: null, 바닥: false, 거절: null };
  let 던진 = null;
  try {
    const 쓸모델 = 모델 ?? 등록모델();
    const 몸 = JSON.stringify({ model: 쓸모델, input: [{ role: 'user', content: [{ type: 'input_text', text: 'ping' }] }], max_output_tokens: 등록출력상한 });
    await 검수로부르기(() => ({ 주소: `${바탕주소()}/responses`, 몸, json: true }),
      { 알림, 제한ms, 메모: '조직 알아보기', ...(Number.isFinite(물음간격ms) ? { 물음간격ms } : {}) }, 등록);
  } catch (e) { 던진 = e; }
  // 키가 거절됐으면(401 · 403) 청구 조직 머리를 받았어도 성공이 아니다 — 조직표 줄은 장부에 남지만 이 키로는 검수를 보낼 수 없다(GA8)
  if (등록.거절) return { 배웠다: false, 거절: true, 까닭: `키가 거절됐다(${가리기(등록.거절)}) — 이 키로는 GPT 검수를 쓸 수 없다. 키가 살아 있고 Responses 권한이 있는지 본 뒤 새 키를 허용 목록에 적고 다시 등록한다` };
  if (등록.배움) return 등록.바닥 ? { 배웠다: true, 바닥: true } : { 배웠다: true };
  const 까닭 = 등록.까닭 ?? (던진 ? (던진.message ?? String(던진)) : '어느 응답에도 청구 조직 머리(openai-organization)가 오지 않았다 — 다시 등록하면 값이 또 나가므로 까닭을 본 뒤에 한다');
  return { 배웠다: false, 까닭: 가리기(String(까닭)) };
}

/* ── 직접 실행: node tools/lib/오픈AI키.mjs 검수키등록 <이름> [--모델 <모델>] (가져올 때는 아무것도 하지 않는다) ─────────────── */
const 사용법 = [
  '쓰는 법: node tools/lib/오픈AI키.mjs 검수키등록 <이름> [--모델 <모델>]',
  '  허용 목록(문판 2)의 검수조직에 적은 키 하나에 작은 요청을 보내, 그 키의 청구 조직 표를 검수 장부에 적는다(값이 조금 나간다).',
  '  모델을 주지 않으면 허용 목록에 단가가 확인된 모델이 하나뿐일 때 그 모델을 쓴다.',
].join('\n');
function 직접실행인가() {
  if (!process.argv[1]) return false;
  const 정리 = (p) => { let q = path.resolve(p); try { q = fs.realpathSync(q); } catch { /* 그대로 */ } return process.platform === 'win32' ? q.toLowerCase() : q; };
  return 정리(process.argv[1]) === 정리(fileURLToPath(import.meta.url));
}
if (직접실행인가()) {
  const [명령, 이름, ...나머지] = process.argv.slice(2);
  let 모델 = null, 맞음 = 명령 === '검수키등록' && typeof 이름 === 'string' && 이름 !== '' && !이름.startsWith('--');
  for (let i = 0; 맞음 && i < 나머지.length; i += 2) {
    if (나머지[i] === '--모델' && 나머지[i + 1] && 모델 === null) 모델 = 나머지[i + 1]; else 맞음 = false;
  }
  if (!맞음) { console.log(사용법); process.exitCode = 2; }
  else {
    검수키등록(이름, { ...(모델 ? { 모델 } : {}), 알림: (말) => console.error(가리기(말)) }).then((r) => {
      if (r.배웠다 && r.바닥) console.log(`배웠다 — ${가리기(이름)} 키의 청구 조직 표를 검수 장부에 적었다. 다만 이 조직은 API 크레딧이 바닥이라 이 주기 동안 검수에 쓰이지 않는다`);
      else if (r.배웠다) console.log(`배웠다 — ${가리기(이름)} 키의 청구 조직 표를 검수 장부에 적었다. 이제 GPT 검수가 이 키를 쓸 수 있다`);
      else { console.log(`못 배웠다 — ${r.까닭}`); process.exitCode = 1; }
    });
  }
}
