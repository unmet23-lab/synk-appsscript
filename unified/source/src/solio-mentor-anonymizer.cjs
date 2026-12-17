'use strict';
/*
 * 솔리오 「사람 멘토 피드백」의 익명화와 동의 해시(본체 쪽 입구). 규칙의 정본은 화면과 함께 쓰는 순수 모델 desktop/renderer/solio-mentor-model.mjs 하나다.
 * 화면과 본체가 같은 파일을 쓰므로, 화면이 보인 가린 글 · 해시와 본체가 서버로 보내기 전에 다시 계산한 값이 어긋나지 않는다.
 * (Node 22.12+ · Electron 44의 require(esm). 모델에는 최상위 await가 없다)
 * - 결정적 익명화: 회사명, 대표 · 사람 이름, 메일, 전화, 주민번호, 사업자번호, 계좌, 도로명 · 지번 주소, 고객사 이름 → [회사 1] [대표 1] [이메일 1] [연락처 1] [주민번호 1] [사업자번호 1] [계좌 1] [주소 1] [고객사 A]
 * - 가림 풀기(unmask)는 항목 고유 안정 키(detections[].id = `${kind}:${SHA-256 앞 16자}`, 24자)로 받는다. 차례 번호(phone-2)가 아니라 추가 가림으로 목록이 바뀌어도 다른 항목에 옮겨 붙지 않는다
 * - 익명화는 원문 전체(안전 상한 LIMITS.planChars)에 돌리고, 가린 글을 문단 경계에서 LIMITS.packetChars로 자른다(cutPacket)
 * - packet_sha256 = SHA-256(익명화 요약의 UTF-8 바이트)
 * - consent_hash = SHA-256(canonical_json({ allow_reassign, packet_sha256, question, title, unmasked_fields })), canonical_json은 RFC 8785(JCS)
 */
const model = require('../renderer/solio-mentor-model.mjs');
const {createHash} = require('node:crypto');

/* 본체에서는 Node의 SHA-256으로 한 번 더 맞춰 본다(순수 JS 구현이 어긋나면 보내지 않는다) */
function nodeSha256Hex(input) { return createHash('sha256').update(typeof input === 'string' ? Buffer.from(input, 'utf8') : Buffer.from(input)).digest('hex'); }
function verifiedRequest(draft) {
  const r = model.buildRequest(draft);
  const digest = nodeSha256Hex(r.packet);
  const hash = nodeSha256Hex(model.canonicalJson(model.consentPayload({packetSha256: digest, title: r.title, question: r.question, unmaskedFields: r.unmaskedFields, allowReassign: r.allowReassign})));
  if (digest !== r.packetSha256 || hash !== r.consentHash) throw Object.assign(new Error('HASH_SELF_CHECK'), {code: 'HASH_SELF_CHECK'});
  return r;
}

module.exports = {...model, nodeSha256Hex, verifiedRequest};
