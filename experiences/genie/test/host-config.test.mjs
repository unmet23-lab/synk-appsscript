import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createGenieServer} from '../server.mjs';

const publicSettings = {
  GENIE_CLOUD_API_BASE:'https://edge.example.invalid/functions/v1/synk-genie',
  GENIE_AUTH_URL:'https://accounts.example.invalid',
  GENIE_AUTH_PUBLISHABLE_KEY:'sb_publishable_only_fixture_123',
};
async function serve(t, env) {
  const app = createGenieServer({port:0, mode:'demo', env});
  await app.listen();
  t.after(() => app.close());
  return app.url;
}

test('the account-enabled host serves only the public configuration and the pinned SYNK ID browser SDK', async t => {
  const hidden = 'private-synthetic-value';
  const url = await serve(t, {...publicSettings, GENIE_GUEST_TICKET_SECRET:hidden, GENIE_ANTHROPIC_API_KEY:hidden, SUPABASE_SERVICE_ROLE_KEY:hidden});
  const page = await fetch(url + '/?genie-auth-url=https://user-input.invalid');
  const html = await page.text();
  assert.ok(html.includes('<meta name="genie-api-base" content="' + publicSettings.GENIE_CLOUD_API_BASE + '">'));
  assert.ok(html.includes('<meta name="genie-auth-key" content="' + publicSettings.GENIE_AUTH_PUBLISHABLE_KEY + '">'));
  assert.ok(html.includes('<meta name="genie-auth-url" content="' + publicSettings.GENIE_AUTH_URL + '">'));
  const sdk = html.indexOf('<script src="/assets/genie-auth/supabase.js"></script>');
  assert.ok(sdk >= 0 && sdk < html.indexOf('src="/app.mjs"'));
  assert.doesNotMatch(html, /private-synthetic-value|user-input\.invalid/);
  const csp = page.headers.get('content-security-policy').split('; ');
  assert.ok(csp.includes("connect-src 'self' https://edge.example.invalid https://accounts.example.invalid"));
  assert.ok(csp.includes("script-src 'self'"));
  const response = await fetch(url + '/assets/genie-auth/supabase.js');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^text\/javascript/);
  const canonical = new URL('../../synk-account/node_modules/@supabase/supabase-js/dist/umd/supabase.js', import.meta.url);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), await readFile(canonical));
  for (const name of ['package.json','supabase.js.map','dist/umd/supabase.js','.env']) {
    assert.equal((await fetch(url + '/assets/genie-auth/' + name)).status, 403);
  }
});

test('no configured account keeps the loopback prototype and private CSP', async t => {
  const blank = await serve(t, {GENIE_AUTH_URL:'', GENIE_AUTH_PUBLISHABLE_KEY:'', GENIE_CLOUD_API_BASE:''});
  assert.doesNotMatch(await (await fetch(blank)).text(), /<meta name="genie-auth/);
  const url = await serve(t, {});
  const response = await fetch(url);
  assert.doesNotMatch(await response.text(), /<meta name="genie-auth|<script src="\/assets\/genie-auth/);
  assert.ok(response.headers.get('content-security-policy').split('; ').includes("connect-src 'self'"));
  assert.equal((await fetch(url + '/assets/genie-auth/supabase.js')).status, 403);
  assert.equal((await fetch(url + '/id/')).status, 404);
  assert.equal((await fetch(url + '/id/config.json')).status, 404);
});

test('the loopback host serves the canonical ID login document, its static dependencies and only public config', async t => {
  const url = await serve(t, publicSettings);
  const page = await fetch(url + '/id/');
  const html = await page.text();
  const source = relative => new URL('../../' + relative, import.meta.url);
  assert.equal(html, await readFile(source('synk-account/index.html'), 'utf8'));
  const policy = page.headers.get('content-security-policy');
  assert.ok(policy.includes("connect-src 'self' https://edge.example.invalid https://accounts.example.invalid"));
  assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval/);
  const script = html.match(/<script>([\s\S]*?)<\/script>/i)[1].replace(/\r\n?/g, '\n');
  assert.ok(policy.includes("'sha256-" + createHash('sha256').update(script).digest('base64') + "'"));
  for (const [route, original] of [
    ['/id/id.css','synk-account/id.css'], ['/id/dist/app.js','synk-account/dist/app.js'],
    ['/id/assets/SYNKSans-ui.woff2','synk-account/assets/SYNKSans-ui.woff2'],
    ['/id/assets/SYNKSans-rest.woff2','synk-account/assets/SYNKSans-rest.woff2'],
    ['/learning-hub/atlas-learning.js','learning-hub/atlas-learning.js'],
  ]) {
    const asset = await fetch(url + route);
    assert.equal(asset.status, 200, route);
    assert.deepEqual(Buffer.from(await asset.arrayBuffer()), await readFile(source(original)));
  }
  const config = await fetch(url + '/id/config.json');
  assert.equal(config.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await config.json(), {version:1, supabaseUrl:publicSettings.GENIE_AUTH_URL, accountApiUrl:publicSettings.GENIE_AUTH_URL,
    supabasePublishableKey:publicSettings.GENIE_AUTH_PUBLISHABLE_KEY, portalUrl:url + '/id/'});
  for (const route of ['/id/config.example.json', '/id/src/core.mjs', '/id/dist/client.js', '/learning-hub/index.html']) {
    assert.equal((await fetch(url + route)).status, 404);
  }
});

test('invalid endpoint, partial settings or privileged keys cannot become browser configuration', () => {
  const jwt = role => ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify({role})).toString('base64url'), 'fixture'].join('.');
  for (const overrides of [
    {GENIE_AUTH_URL:'https://example.invalid/auth/v1'}, {GENIE_AUTH_URL:'http://example.invalid'},
    {GENIE_CLOUD_API_BASE:'https://name:password@example.invalid'}, {GENIE_AUTH_PUBLISHABLE_KEY:undefined},
    {GENIE_AUTH_URL:undefined}, {GENIE_CLOUD_API_BASE:undefined},
    ...['sk-ant-synthetic','sb_secret_synthetic',jwt('service_role'),jwt('authenticated'),1].map(k => ({GENIE_AUTH_PUBLISHABLE_KEY:k})),
  ]) {
    assert.throws(() => createGenieServer({mode:'demo', env:{...publicSettings,...overrides}}));
  }
  assert.doesNotThrow(() => createGenieServer({mode:'demo', env:{...publicSettings,GENIE_AUTH_PUBLISHABLE_KEY:jwt('anon')}}));
});
