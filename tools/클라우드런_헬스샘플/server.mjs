import http from 'node:http';

const port = Number(process.env.PORT || 8080);
const service = process.env.K_SERVICE || 'synk-edge-gateway';
const revision = process.env.K_REVISION || 'local';

const server = http.createServer((req, res) => {
  let url;
  try {
    url = new URL(req.url || '/', 'http://localhost');
  } catch {
    res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: 'BAD_REQUEST' }));
    return;
  }
  if (url.pathname === '/health' || url.pathname === '/') {
    const body = JSON.stringify({
      ok: true,
      service,
      revision,
      region: 'asia-northeast3',
      now: new Date().toISOString(),
    });
    res.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    });
    res.end(body);
    return;
  }
  res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ ok: false, error: 'NOT_FOUND' }));
});

server.listen(port, '0.0.0.0', () => {
  console.log(`listening on ${port}`);
});
