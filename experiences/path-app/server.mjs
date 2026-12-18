import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { bundlePathApp, validatePathConfig, pathContentSecurityPolicy, UI_IMAGES, APP_ICONS } from '../../tools/prepare-path-app-public.mjs';
import { IMAGE_IDS, PROGRAMS, programsFor } from './study-data.mjs';
import { homeFeed } from './home-feed.mjs';

const APP_ROOT = fileURLToPath(new URL('./', import.meta.url));
const FONT_ROOT = new URL('../../docs/브랜드_폰트/', import.meta.url);

// Inter Tight: approved static files (Regular 400, Medium 500, SemiBold 600 basic Latin) for the older screens, and the light variable file that synk.im's home ships for the C screens.
// 승인된 그림: 자료(study-data.mjs)의 그림 이름 목록 하나를 서버와 공개 묶음 도구가 함께 읽는다.
export const imageRoutes = root => IMAGE_IDS.map(id => ['/assets/' + id + '.webp', [path.join(root, 'assets', id + '.webp'), 'image/webp']]);
export const FONT_FILES = Object.freeze({
  '/assets/SUIT-Variable.woff2': new URL('SUIT/SUIT-Variable.woff2', FONT_ROOT),
  '/assets/InterTight.woff2': new URL('플랫폼_웹/InterTight-Regular.woff2', FONT_ROOT),
  '/assets/InterTight-Variable.woff2': new URL('../../experiences/synk-home-v2/public/assets/v13/fonts/InterTight-Variable.woff2', FONT_ROOT),
  '/assets/SUIT-LICENSE.txt': new URL('SUIT/LICENSE_OFL.txt', FONT_ROOT),
  '/assets/InterTight-LICENSE.txt': new URL('InterTight/OFL.txt', FONT_ROOT),
  '/assets/InterTight-Medium.woff2': new URL('플랫폼_웹/InterTight-Medium.woff2', FONT_ROOT),
  '/assets/InterTight-SemiBold.woff2': new URL('플랫폼_웹/InterTight-SemiBold.woff2', FONT_ROOT),
  '/assets/DMMono-Medium.woff2': new URL('플랫폼_웹/DMMono-Medium.woff2', FONT_ROOT),
  '/assets/DMMono-LICENSE.txt': new URL('DM_Mono/OFL.txt', FONT_ROOT),
});

const HEADERS = Object.freeze({
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
});

/** A local static preview. Request paths are never resolved against the disk. */
export function createServer({ root = APP_ROOT, appBundle = null, config = null, previewJobs = null } = {}) {
  if (config && previewJobs) throw new TypeError('Use a public config or a local jobs preview.');
  const publicConfig = config ? validatePathConfig(config, { local: true, targetUrl: config.clients?.['path-app']?.redirectUri }) : null;
  const policy = pathContentSecurityPolicy(publicConfig);
  const previewPolicy = previewJobs ? policy.replace("connect-src 'none'", "connect-src 'self'") : policy;
  const headers = { ...HEADERS, 'Content-Security-Policy': previewPolicy + "; frame-ancestors 'none'" };
  const files = new Map([
    ['/', [path.join(root, 'index.html'), 'text/html; charset=utf-8']],
    ['/index.html', [path.join(root, 'index.html'), 'text/html; charset=utf-8']],
    ['/styles.css', [path.join(root, 'styles.css'), 'text/css; charset=utf-8']],
    ...['app.mjs', 'state.mjs', 'content.mjs'].map(name => [
      `/${name}`, [path.join(root, name), 'text/javascript; charset=utf-8'],
    ]),
    ...Object.entries(FONT_FILES).map(([route, file]) => [
      route, [file, route.endsWith('.woff2') ? 'font/woff2' : 'text/plain; charset=utf-8'],
    ]),
    ...imageRoutes(root),
    ...UI_IMAGES.map(name => ['/' + name, [path.join(root, name), 'image/webp']]),
    ...APP_ICONS.map(name => ['/' + name, [path.join(root, name), 'image/png']]),
  ]);

  return http.createServer(async (req, res) => {
    const send = (status, body, type = 'text/plain; charset=utf-8', extra = {}) => {
      const bytes = Buffer.isBuffer(body) ? body : Buffer.from(body);
      res.writeHead(status, { ...headers, 'Content-Type': type, 'Content-Length': bytes.length, ...extra });
      res.end(req.method === 'HEAD' ? undefined : bytes);
    };
    if (!['GET', 'HEAD'].includes(req.method)) return send(405, 'Method not allowed\n', undefined, { Allow: 'GET, HEAD' });

    const port = res.socket.localPort;
    if (![ `127.0.0.1:${port}`, `localhost:${port}` ].includes(req.headers.host)) return send(403, 'Local preview only\n');

    // Keep the raw path: URL normalization must not turn /../app.mjs into an
    // allowed route. Encoded names, dot segments and backslashes stay unlisted.
    const pathname = (req.url ?? '').split('?', 1)[0];
    if (pathname === '/config.json' && (publicConfig || previewJobs)) {
      // The jobs client only needs the local endpoint. Account login requires a separate real configuration.
      const configForPage = publicConfig || {
        version: 1,
        accountApiUrl: `http://${req.headers.host}/`,
        supabasePublishableKey: 'sb_publishable_local_path_jobs',
      };
      return send(200, JSON.stringify(configForPage), 'application/json; charset=utf-8');
    }
    if (previewJobs && req.url === '/functions/v1/synk-path?action=jobs') {
      if (req.method !== 'GET') return send(405, 'Method not allowed\n', undefined, { Allow: 'GET' });
      try { return send(200, JSON.stringify(await previewJobs()), 'application/json; charset=utf-8'); }
      catch { return send(503, 'Job listings could not be loaded\n'); }
    }
    // 유학 안내 홈이 읽는 과정 자료. 다 지은 묶음 폴더를 주면 그 묶음의 것을 내고, 앱 폴더면 공개 묶음과 같은 함수로 지어 낸다.
    // 다 지은 묶음(명세가 있는 폴더)에 없거나 읽지 못하면 작업본의 자료로 메우지 않는다. 메우면 앱과 다른 판의 과정이 보이고 빠진 파일이 드러나지 않는다(4차 교차 검수 GA2).
    if (pathname === '/home-feed.json') {
      const built = await readFile(path.join(root, 'home-feed.json')).catch(e => (e.code === 'ENOENT' ? null : e));
      if (built instanceof Error) return send(500, 'The study feed could not be read\n');
      if (built) return send(200, built, 'application/json; charset=utf-8');
      // 명세가 있는지 모르는 것(읽지 못함)도 없는 것으로 치지 않는다. 다 지은 묶음일 수 있으니 작업본 자료로 메우지 않고 오류를 낸다(5차 교차 검수 GA2).
      const manifest = await readFile(path.join(root, 'build-manifest.json')).then(() => true, e => (e.code === 'ENOENT' ? false : e));
      if (manifest instanceof Error) return send(500, 'The study feed could not be read\n');
      if (manifest) return send(404, 'Not found\n');
      return send(200, JSON.stringify(homeFeed(programsFor(PROGRAMS, true))) + '\n', 'application/json; charset=utf-8');
    }
    if (pathname === '/app.mjs' && appBundle) return send(200, appBundle, 'text/javascript; charset=utf-8');
    const file = files.get(pathname);
    if (!file) return send(404, 'Not found\n');
    try { return send(200, await readFile(file[0]), file[1]); }
    catch { return send(404, 'Not found\n'); }
  });
}

export async function serve({ port = Number(process.env.PATH_APP_PORT ?? 4326), root = APP_ROOT, configPath = null, jobsSource = null } = {}) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new TypeError('PATH_APP_PORT must be an integer between 0 and 65535.');
  if (configPath && jobsSource) throw new TypeError('Use a public config or a local jobs preview.');
  if (configPath && port !== 4326) throw new TypeError('Configured PATH preview requires registered port 4326.');
  let config = null;
  if (configPath) {
    const bytes = await readFile(configPath);
    if (bytes.length > 65536) throw new TypeError('PATH public configuration is too large.');
    const raw = JSON.parse(bytes.toString('utf8'));
    config = validatePathConfig(raw, { local: true, targetUrl: raw.clients?.['path-app']?.redirectUri });
  }
  let previewJobs = null;
  if (jobsSource) {
    const moduleUrl = pathToFileURL(path.resolve(jobsSource, 'lib/synk-path-jobs.js'));
    const { default: { createPathJobsService } } = await import(moduleUrl.href);
    previewJobs = createPathJobsService();
  }
  const compiled = await bundlePathApp({ appRoot: root });
  const server = createServer({ root, appBundle: Buffer.from(compiled.bytes), config, previewJobs });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.length && (args.length !== 2 || !['--config', '--jobs-preview'].includes(args[0])))
      throw new TypeError('Usage: node experiences/path-app/server.mjs [--config <public-config.json> | --jobs-preview <SYNK-talk checkout>]');
    const server = await serve({ configPath: args[0] === '--config' ? args[1] : null,
      jobsSource: args[0] === '--jobs-preview' ? args[1] : null });
    console.log(`SYNK PATH: http://127.0.0.1:${server.address().port}/`);
    const stop = () => { server.close(); server.closeAllConnections(); };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  } catch (error) {
    console.error(error.code === 'EADDRINUSE' ? 'PATH preview port is already in use.' : error.message);
    process.exitCode = 1;
  }
}
