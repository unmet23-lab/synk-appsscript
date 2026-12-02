import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { buildPublicGenie } from '../public-host/build.mjs';
import { resolveStatic } from '../server.mjs';

const types = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.webp':'image/webp', '.woff2':'font/woff2',
};

// Mimic a static host: only built Genie files and the existing account portal are reachable.
export async function openStaticSite(centralOrigin, key) {
  const tempRoot = path.resolve(os.tmpdir());
  const dir = await mkdtemp(path.join(tempRoot, 'synk-genie-pages-'));
  let server, url;
  async function close() {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    if (path.dirname(dir) === tempRoot && path.basename(dir).startsWith('synk-genie-pages-')) {
      await rm(dir, {recursive:true, force:true});
    }
  }
  try {
    const {out, files} = await buildPublicGenie({out:path.join(dir, 'genie'), accountOrigin:centralOrigin});
    const assets = new Map(files.map(name => ['/genie/' + name, path.join(out, name)]));
    assets.set('/genie/', assets.get('/genie/index.html'));
    async function serve(req, res) {
      const name = decodeURIComponent(new URL(req.url, url).pathname);
      if (req.method !== 'GET') { res.writeHead(405); return res.end(); }
      if (name === '/id/config.json') {
        res.writeHead(200, {'Content-Type':'application/json', 'Cache-Control':'no-store'});
        return res.end(JSON.stringify({version:1, portalUrl:url + '/id/', supabaseUrl:centralOrigin,
          accountApiUrl:centralOrigin, supabasePublishableKey:key}));
      }
      const file = assets.get(name) ?? ((name.startsWith('/id/') || name === '/learning-hub/atlas-learning.js')
        ? resolveStatic(name, true)?.file : undefined);
      if (!file) { res.writeHead(404); return res.end(); }
      const bytes = await readFile(file);
      res.writeHead(200, {'Content-Type':types[path.extname(file)] ?? 'application/octet-stream'});
      res.end(bytes);
    }
    server = http.createServer((req, res) => serve(req, res).catch(() => {res.writeHead(404); res.end();}));
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
    url = 'http://127.0.0.1:' + server.address().port;
    return {url, close};
  } catch (error) { await close(); throw error; }
}
