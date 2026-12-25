'use strict';
/**
 * 문서 크기 상한의 숫자는 여기에만 둔다. 그 값이 된 까닭과 올리는 기준은 docs/_ops/크기_상한.md에 있고,
 * tests/크기상한.test.js가 그 표와 맞대 본다. 값은 유호님이 정하신다.
 */
module.exports = Object.freeze({
  바이트: Object.freeze({
    'AGENTS.md': 12 * 1024,
    'docs/AI_운영원칙.md': 38 * 1024,
    'docs/AI_계정과_크레딧.md': 48 * 1024,
  }),
  글자: Object.freeze({
    '.claude/skills/synk-video/SKILL.md': 6000,
    'docs/마케팅/제작양식/영상양식/지시문_틀.md': 6000,
  }),
  새줄바이트: Object.freeze({
    'docs/_ops/결정.md': 2048,
    'docs/_ops/트랙.md': 2048,
    'docs/_ops/보관/트랙_기다림.md': 2048,
    'docs/_ops/보관/트랙_후속.md': 2048,
    'docs/_ops/관문_자동화.md': 2048,
  }),
});
