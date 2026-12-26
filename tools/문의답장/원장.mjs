// 문의 답장 비공개 원장(2026-12-12) — 저장소 밖(%LOCALAPPDATA%\synk\문의답장)에만 둔다. 메일 주소와 이름은 적지 않는다.
//   groups[묶음열쇠]: 마지막으로 쓴 서명, 카드 지문, 올린 카드 수(posts), 상태(drafted, posted, post-failed, draft-failed, redraft),
//                    거절 서명(행 id와 글 지문, 핵심.mjs 거절서명), 실패 횟수(failures, 그 가운데 모델이 답하지 못한 것은 modelFailures)와 다음 시도 시각
//   cards[카드 지문(iq3)]: 답할 행 id와 내용 지문(rowSigs), 글 지문(rowTexts), 거절 서명(rejectSig), 보낼 제목과 본문,
//                    가린 뜻, 맥락, 확인할 것과 말 검사, 상태와 보낸 시각, 보낸 행(sendRowId), 나갔을 수도 있음(maybeSent),
//                    답장함으로 아직 못 옮긴 행(unmoved)
//     고쳐서 보내신 답장은 처음 초안(draft)을 덮지 않고 나간 글을 곁에 적는다(12-25). 승인함이나 첫 화면에서 직접 보내신 것은 sentByHand
//     { at, subject, body }(이름과 연락처를 가림), 견적 카드에서 고친 답장 글은 sentBody(남은 문의에도 같은 글을 적어야 해 나간 그대로)다
//     상태: pending(승인함 대기), sending(보내기 시작, 결과를 기다리거나 다시 시도하는 중), sent, uncertain(나갔는지 모름. 닫지 않고,
//           그 카드의 행이 답할 문의인 동안 그 분께 새 초안을 쓰지 않는다. 나간 흔적이나 사람의 풀기로만 끝난다), failed, rejected, skipped, superseded
//     상태를 바꾸는 규칙은 핵심.mjs 수명판정 한 곳에 있다(12-13 4회차 설계)
// 잠금: 한 회차가 원장을 쥔다(예약 회차와 결정 직후 회차가 겹쳐도 같은 원장을 덮지 않게). 저장소의 OS 잠금(tools/lib/OS잠금.js)을 써서
//   프로세스가 죽으면 커널이 바로 거두고, 낡은 잠금을 지우다 남의 잠금을 지우는 일이 없다(12-12 GPT GA17).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { OS잠금 } = require('../lib/OS잠금.js');

export const 스키마 = 'synk-inquiry-reply/v1';
const 카드보관일 = 60;
const 시작로컬앱 = process.env.LOCALAPPDATA || '';
// 경로는 실제 자리로 풀어 견준다. 있는 경로는 realpath로(정션이나 링크로 운영 원장을 가리키는 다른 이름도 같은 자리로 보게), 아직 없는 경로는
// 가장 가까운 있는 윗폴더를 realpath로 풀고 나머지를 붙인다(12-14 GPT GD8)
const 실제경로 = (p) => {
  let 위 = path.resolve(p);
  const 뒤 = [];
  for (;;) {
    let 진짜 = null;
    try { 진짜 = fs.realpathSync.native(위); } catch { /* 없는 자리는 한 칸 위로 */ }
    if (진짜) return path.join(진짜, ...[...뒤].reverse());
    const 부모 = path.dirname(위);
    if (부모 === 위) return path.resolve(p);
    뒤.push(path.basename(위));
    위 = 부모;
  }
};
const 경로풀기 = (p) => { const q = 실제경로(p); return process.platform === 'win32' ? q.toLowerCase() : q; };
export const 같은경로 = (가, 나) => 경로풀기(가) === 경로풀기(나);

export function 기본원장폴더(env = process.env) {
  if (env.SYNK_INQUIRY_REPLY_DIR) return path.resolve(env.SYNK_INQUIRY_REPLY_DIR);
  const 바탕 = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(바탕, 'synk', '문의답장');
}
/** 운영 원장으로 볼 폴더들(SYNK_INQUIRY_REPLY_DIR과 상관없이 지금 환경, 모듈을 읽을 때 환경, 사용자 기본 폴더 기준) */
export function 운영원장폴더들(env = process.env) {
  return [...new Set([env.LOCALAPPDATA, 시작로컬앱, path.join(os.homedir(), 'AppData', 'Local')].filter(Boolean))].map((바탕) => path.join(바탕, 'synk', '문의답장'));
}
export const 운영원장인가 = (dir, env = process.env) => 운영원장폴더들(env).some((p) => 같은경로(p, dir));

// 원장 꼴: groups와 cards는 평범한 객체이고 그 값도 모두 평범한 객체다(배열이나 null이면 저장할 때 기록이 사라진다, 12-12 GPT GB6)
const 평범 = (o) => o !== null && typeof o === 'object' && !Array.isArray(o) && [Object.prototype, null].includes(Object.getPrototypeOf(o));
// 카드의 행 목록 칸(rowIds, unmoved, held)은 있으면 글의 목록이다. 보내는 중, 나갔는지 모름, 보냄 카드는 행 목록이 꼭 있어야 한다. 그 행들로 같은 분께
// 새 초안을 막고 뒷정리를 하니, 꼴이 깨져 막는 근거로 쓰지 못하는 카드를 읽은 채 넘어가지 않는다(12회차 GPT)
// 빈 글이나 빈칸뿐인 번호는 문의 번호가 아니다. 보내는 중, 나갔는지 모름, 보냄 카드는 문의 번호가 하나 이상 있어야 한다(빈 목록이면 막을 근거가 없다, 13회차 GPT)
const 글목록 = (x) => Array.isArray(x) && x.every((id) => typeof id === 'string' && id.trim() !== '');
const 카드꼴 = (c) => 평범(c) && ['rowIds', 'unmoved', 'held'].every((k) => c[k] === undefined || 글목록(c[k]))
  && (!['sending', 'uncertain', 'sent'].includes(c.state) || (글목록(c.rowIds) && c.rowIds.length > 0))
  // 카드를 쓸 때 본 카드 밖 기록의 상태는 { 문의 id: 상태 글 }이다(꼴이 깨진 값을 「본 적 없음」으로 읽어 보내지 않게, 12회차 카본 E)
  && (c.statusSeen === undefined || (평범(c.statusSeen) && Object.values(c.statusSeen).every((x) => typeof x === 'string')));
export function 원장읽기(dir) {
  const p = path.join(dir, '원장.json');
  let 글;
  try { 글 = fs.readFileSync(p, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return { schema: 스키마, groups: {}, cards: {} }; throw e; }
  const v = JSON.parse(글);
  const 맞음 = 평범(v) && v.schema === 스키마 && 평범(v.groups) && 평범(v.cards)
    && Object.values(v.groups).every(평범) && Object.values(v.cards).every(카드꼴);
  if (!맞음) throw Object.assign(new Error('원장 꼴이 다르다(원장.json)'), { code: 'LEDGER_SHAPE' });
  return v;
}

export function 원장쓰기(dir, 원장, { now = Date.now() } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const 기한 = now - 카드보관일 * 86_400_000;
  for (const [fp, c] of Object.entries(원장.cards)) {
    // 시각은 숫자 ms와 ISO 글 둘 다 읽는다(숫자로 적힌 오래된 카드도 기한이 지나면 지운다, 11회차 GPT)
    const 날 = [c?.sentAt, c?.closedAt, c?.createdAt].find((v) => v !== undefined && v !== null && v !== '');
    const 때 = typeof 날 === 'number' ? 날 : Date.parse(typeof 날 === 'string' ? 날 : '');
    // 보냈지만 답장함으로 못 옮긴 행이 남은 카드는 지우지 않는다(지우면 그 행을 새 문의로 보고 다시 쓴다).
    // 보내는 중이거나 나갔는지 모르는 카드도 지우지 않는다(그 분께 새 초안을 막는 근거다)
    // 사람이 쥔 행(보낸 뒤 사람이 다른 초안을 적어 옮기지 않은 행)이 남은 카드도 지우지 않는다(지우면 그 행을 새 문의로 보고 다시 써 두 통이 된다, 12-13 GPT GC4)
    const 남길 = ['pending', 'sending', 'uncertain'].includes(c?.state)
      || (c?.state === 'sent' && ((Array.isArray(c.unmoved) && c.unmoved.length > 0) || (Array.isArray(c.held) && c.held.length > 0)));
    if (c && !남길 && Number.isFinite(때) && 때 < 기한) delete 원장.cards[fp];
  }
  const p = path.join(dir, '원장.json');
  const 임시 = `${p}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(임시, `${JSON.stringify(원장, null, 2)}\n`, 'utf8');
  fs.renameSync(임시, p);
}

/** 원장 잠금(OS 잠금)을 잡는다 → 풀기 함수 또는 null(다른 회차가 쥐고 있음). 기다림ms 동안 기다린다 */
export async function 잠금잡기(dir, { 기다림ms = 0 } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const 잠금 = OS잠금(path.join(dir, '원장.lock.sqlite'), { 기다림ms });
  if (잠금.busy) return null;
  let 풀림 = false;
  return () => { if (!풀림) { 풀림 = true; 잠금.풀기(); } };
}
