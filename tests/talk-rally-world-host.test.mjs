import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pinTalkRallyWorldHost} from '../tools/build-world-app-public.mjs';

const source = readFileSync(new URL('../experiences/talk-rally/index.html', import.meta.url), 'utf8');
const notice = '<script src="/assets/launch-notice.js" defer></script>';
const script = '<script src="./world-host.js"></script>';

test('WORLD 말 랠리는 호스트 요청 전부터 WORLD이고 독립판은 원래 경로 판정을 유지한다', () => {
  assert.ok(source.includes(script));
  assert.ok(!source.includes('data-host="world"'));
  for (const eol of ['\n', '\r\n']) {
    const original = source.replace(/\r?\n/g, eol);
    const world = pinTalkRallyWorldHost(original);
    assert.ok(world.includes('<html lang="ko" data-host="world">'));
    assert.ok(!world.includes('world-host.js'));
    const scope = '<meta name="synk-visit-scope" content="excluded">' + eol;
    assert.ok(world.includes('<head>' + eol + scope));
    assert.ok(!world.includes('/assets/launch-notice.js'));
    assert.equal(world.replace(' data-host="world"', '').replace(scope, ''), original.replace(script + eol, '').replace(notice + eol, ''));
    assert.equal(pinTalkRallyWorldHost(original.replace(notice + eol, '')), world);
    assert.throws(() => pinTalkRallyWorldHost(world));
  }
});

test('호스트 스크립트가 없거나 중복되거나 head 밖으로 옮겨졌으면 빌드를 중단한다', () => {
  for (const html of [
    source.replace(script, ''),
    source.replace(script, script + '\n' + script),
    source.replace(script, '<!--\n' + script + '\n-->'),
    source.replace(script, '').replace('</head>', '</head>\n' + script),
    source.replace('<head>', '<head>\n<meta name="synk-visit-scope" content="measured">'),
    source.replace('<html lang="ko">', '<html lang="ko" data-host="lab">'),
  ]) assert.throws(() => pinTalkRallyWorldHost(html));
});
