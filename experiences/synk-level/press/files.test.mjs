// 앱은 /level/ 아래에서 열린다. 파일을 맨 위 주소에서 찾으면 고치는 서버에서는 멀쩡하고 공개한 뒤에만 사라지니, 여기서 미리 막는다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const HERE = import.meta.dirname, TOOLS = new Set(['build.mjs', 'dev.mjs', 'files.mjs', 'host.mjs']);
const pages = fs.readdirSync(HERE).filter((f) => f.endsWith('.mjs') && !f.endsWith('.test.mjs') && !TOOLS.has(f)).map((f) => [f, fs.readFileSync(path.join(HERE, f), 'utf8')]);
/** fileAt을 거치지 않고 맨 위에서 찾는 주소 */
const bare = (code) => code.replace(/fileAt\((?:[^()]|\([^()]*\))*\)/g, '').match(/\b(?:url|src|href)\s*[:=][^,;`'"]*[`'"]\/[^`'"]*|[`'"]\/(?:(?:art|audio|fonts|img|units)\/|check\.json)[^`'"]*/g) ?? [];

test('화면은 파일을 앱이 놓인 자리에서 찾는다', () => {
  assert.deepEqual(bare("url: `/${item.audio}`, src = fileAt(`/img/${name}.webp`), a = '/audio/hello.mp3'"), ['url: `/${item.audio}', "'/audio/hello.mp3"], '맨 위에서 찾는 주소를 알아보지 못한다');
  assert.ok(pages.length > 20, `화면 파일을 ${pages.length}개만 찾았다`); assert.deepEqual(pages.flatMap(([f, code]) => bare(code).map((at) => `${f} ${at}`)), []);
});
