import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import os from 'node:os';
import { buildPublicGenie } from '../public-host/build.mjs';
import { accountOrigin, genieAccountMeta } from '../public-host/config.mjs';
import { staticGuestReply } from '../public-host/guest.mjs';
import { allExpressionFiles } from '../../../packages/genie/src/modes.mjs';
import { SCENE_FILES, geniePortrait, genieScene } from '../public/portrait.mjs';

const origin = 'http://127.0.0.1:51427';
const page = 'http://localhost:51428/genie/';
const config = {
  version: 1, portalUrl: new URL('/id/', page).href, supabaseUrl: origin,
  accountApiUrl: origin, supabasePublishableKey: 'sb_publishable_fixture_only',
};

test('정적 호스트는 기존 같은 출처의 계정 설정과 지정한 프로젝트만 사용한다', () => {
  assert.deepEqual(genieAccountMeta(config, origin, page), {
    'genie-api-base': origin + '/functions/v1/synk-genie', 'genie-auth-url': origin,
    'genie-auth-key': config.supabasePublishableKey,
  });
  for (const bad of ['http://site.invalid', 'https://*.invalid', 'http://127.0.0.1:51427/a', 'http://[::1]:51427',
    'https://name:pass@site.invalid', 'https://site.invalid?port=123', "https://a.invalid;'unsafe-inline'"]) {
    assert.throws(() => accountOrigin(bad));
  }
  const service = ['e30', Buffer.from('{"role":"service_role"}').toString('base64url'), 'test'].join('.');
  for (const invalid of [{ supabaseUrl: 'https://wrong.invalid' }, { accountApiUrl: 'https://wrong.invalid' },
    { portalUrl: 'https://wrong.invalid/id/' }, { supabasePublishableKey: 'sb_secret_fixture' },
    { supabasePublishableKey: 'some-private-value' }, { supabasePublishableKey: service },
    { databasePassword: 'synthetic' }]) assert.throws(() => genieAccountMeta({ ...config, ...invalid }, origin, page));
});

test('공개 묶음에는 지니 클라이언트와 필수 자산만 있고 계정 페이지 원본과 키는 들어가지 않는다', async t => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'genie-static-'));
  t.after(() => rm(tmp, { force: true, recursive: true }));
  const out = path.join(tmp, 'genie');
  const { files } = await buildPublicGenie({ out, accountOrigin: origin });
  const expected = ['index.html', 'app.js', 'genie.css', 'assets/supabase.js', 'assets/fonts/SUIT-Variable.woff2',
    'assets/brand/favicon.svg', 'assets/brand/synk-master-dark.svg',
    ...SCENE_FILES.map(name => 'scenes/' + name), ...allExpressionFiles().map(name => 'assets/mascot/' + name)];
  assert.deepEqual(files.sort(), expected.sort());
  assert.deepEqual(await readdir(tmp), ['genie']);
  const html = await readFile(path.join(out, 'index.html'), 'utf8');
  const css = await readFile(path.join(out, 'genie.css'), 'utf8');
  assert.ok(html.indexOf('http-equiv="Content-Security-Policy"') < html.indexOf('<script'));
  assert.ok(html.includes("connect-src 'self' " + origin + ';'));
  assert.ok(html.includes('<meta name="synk-visit-scope" content="excluded">'));
  assert.ok(html.indexOf('name="synk-visit-scope"') < html.indexOf('</head>'));
  for (const [name, pattern] of [['assets/supabase.js', /src="\.\/assets\/supabase\.js\?v=([0-9a-f]{12})"/],
    ['genie.css', /href="\.\/genie\.css\?v=([0-9a-f]{12})"/], ['app.js', /src="\.\/app\.js\?v=([0-9a-f]{12})"/]]) {
    const token = html.match(pattern)?.[1];
    assert.ok(token, name + ' 참조에 내용 토큰이 있어야 합니다.');
    assert.equal(token, createHash('sha256').update(await readFile(path.join(out, name))).digest('hex').slice(0, 12));
  }
  assert.doesNotMatch(html, /__GENIE_|href="\/|src="\/|genie-auth-key|sb_publishable_|unsafe-inline/);
  assert.match(css, /url\('\.\/assets\/fonts\/SUIT-Variable\.woff2'\)/);
  const js = await readFile(path.join(out, 'app.js'), 'utf8');
  assert.doesNotMatch(js, /GENIE_ANTHROPIC_API_KEY|GENIE_GUEST_TICKET_SECRET|SUPABASE_DB_URL|ANTHROPIC_API_KEY|\.\.\/packages\/genie\//);
  assert.ok(js.includes('/id/config.json'));
  const scene = await readFile(path.join(out, 'scenes/mongle-welcome.webp'));
  assert.match(html, /id="genie-face" src="\.\/scenes\/mongle-welcome\.webp"/);
  assert.equal(scene.toString('ascii', 8, 12), 'WEBP');
  assert.deepEqual(scene, await readFile(new URL('../public/scenes/mongle-welcome.webp', import.meta.url)));
  assert.equal(SCENE_FILES.length, 4);
  for (const name of SCENE_FILES) {
    const built = await readFile(path.join(out, 'scenes', name));
    assert.equal(built.toString('ascii', 8, 12), 'WEBP');
    assert.deepEqual(built, await readFile(new URL('../public/scenes/' + name, import.meta.url)));
  }
  await assert.rejects(buildPublicGenie({ out, accountOrigin: origin }), /이미 있는 폴더/);
});

test('처음 인사하는 몽글만 전용 장면을 쓰고 다른 단계와 캐릭터 전환은 원래 표정을 쓴다', () => {
  const greeting = { stage: 'greeting', firstActGreeting: true };
  assert.equal(geniePortrait('mongle', '몽글_눈웃음.webp', greeting).src, './scenes/mongle-welcome.webp');
  for (const [character, file, options] of [
    ['mongle', '몽글_눈웃음.webp', { stage: 'greeting' }],
    ['mongle', '몽글_집중.webp', { ...greeting, stage: 'loading' }],
    ['kkamong', '까몽_눈웃음.webp', greeting], ['marine', '마린_본체.webp', greeting],
  ]) assert.equal(decodeURIComponent(geniePortrait(character, file, options).src), './assets/mascot/' + file);
});

test('몽글만 봉투와 지침 완성 장면을 쓰고 다른 캐릭터와 알 수 없는 장면은 비운다', () => {
  for (const key of ['envelope-sealed', 'envelope-opened', 'export-ready']) {
    const scene = genieScene('mongle', key);
    assert.equal(scene.src, `./scenes/mongle-${key}.webp`);
    assert.ok(SCENE_FILES.includes(`mongle-${key}.webp`));
    assert.ok(scene.alt.startsWith('몽글이 '));
    assert.equal(scene.width, 800);
    assert.equal(scene.height, 450);
    assert.equal(genieScene('kkamong', key), null);
    assert.equal(genieScene('marine', key), null);
  }
  for (const key of ['welcome', 'unknown', undefined, 'toString', '__proto__']) assert.equal(genieScene('mongle', key), null);
});

test('비회원 정적 페이지의 모든 생성 경로는 기기에서 체험 응답을 돌려준다', () => {
  const domain = 'work', topic = '합성 회의록';
  for (const roundIndex of [1, 2, 3]) {
    const ab = staticGuestReply('/api/generate-ab', { domain, topic, roundIndex,
      round1Winner: 'directness', round2Winner: 'evidence' });
    assert.equal(ab.origin, 'demo');
    assert.ok(ab.optionA.text && ab.optionB.text);
  }
  const task = staticGuestReply('/api/proof-task', { domain, topic, index: 0 });
  assert.ok(task.prompt && task.total >= 3);
  const proof = staticGuestReply('/api/before-after', { domain, taskPrompt: task.prompt });
  assert.equal(proof.pairOrigin, 'demo');
  assert.ok(proof.baseline.text && proof.genie.text);
  assert.ok(staticGuestReply('/api/refine', { text: '말을 더 짧게 써 줘' }).rules.length);
});
