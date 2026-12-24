'use strict';
/* 엔진을 한 군데 일부러 망가뜨린 채 시험을 돌리는 고리. 본래 파일은 건드리지 않고, 읽어 들이는 순간의 글만 바꾼다.
   망가뜨리기.cjs가 node -r로 끼우고, 바꿀 것은 환경 변수 SOLIO_BREAK에 {file, from, to}로 준다 */
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const {file, from, to} = JSON.parse(process.env.SOLIO_BREAK), real = Module._extensions['.cjs'] ?? Module._extensions['.js'];
Module._extensions['.cjs'] = (module, name) => {
  if (path.basename(name) !== file || /[\\/]tests[\\/]/.test(name)) return real(module, name); // 견본도 카드와 이름이 같다
  const parts = fs.readFileSync(name, 'utf8').replace(/\r\n/g, '\n').split(from);
  if (parts.length !== 2) { console.log(`자리 ${parts.length - 1}곳`); process.exit(3); }
  module._compile(parts.join(to), name);
};
