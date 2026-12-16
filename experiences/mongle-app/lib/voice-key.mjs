// 미리 서울 — 말 소리 파일의 이름 (2026-12-15)
//
// 낱말 소리는 글자의 유니코드 번호를 그대로 이름으로 쓴다(sound.mjs). 말은 길고 목소리가 여럿이라, 목소리마다 폴더를 두고 짧은 번호를 쓴다.
// 어느 번호가 무슨 말인지는 assets/voice/s/list.json에 있다(build/bake_lines.mjs가 적고, 시험이 빠진 소리를 잡는다).
export const VOICES = Object.freeze({
  hana: '하나',      // 나의 말, 낱말
  jinhee: '진희',    // 점원, 모임 사람(여자)
  jaeyoung: '재영',  // 점원, 모임 사람(남자)
  beomsu: '범수',    // 빵집 주인, 손님(남자)
});
// 같은 말은 빈칸이나 줄바꿈이 달라도 같은 소리다
export const clean = (text) => String(text).replace(/\s+/g, ' ').trim();
// 32비트 두 벌을 이어 붙인 번호. 말이 몇천 개여도 겹치지 않는다
export function hashOf(text) {
  let a = 0x811c9dc5, b = 0x1b873593;
  for (const ch of clean(text)) { const c = ch.codePointAt(0); a = Math.imul(a ^ c, 0x01000193) >>> 0; b = Math.imul(b ^ c, 0x5bd1e995) >>> 0; b = (b ^ (b >>> 13)) >>> 0; }
  return a.toString(36).padStart(7, '0') + b.toString(36).padStart(7, '0');
}
export const lineFile = (voice, text) => `s/${voice}/${hashOf(text)}.mp3`;
// 소리 열쇠 「목소리:말」 → 파일. 그런 꼴이 아니면 null
export function fileOfLine(key) {
  const i = key.indexOf(':');
  return i > 0 && Object.hasOwn(VOICES, key.slice(0, i)) ? lineFile(key.slice(0, i), key.slice(i + 1)) : null;
}
