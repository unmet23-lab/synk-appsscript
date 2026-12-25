// 화면을 띄우고 그림을 잇는 작은 부품 넷. 옛 검수 묶음의 전후 캡처에 있던 것 가운데 다른 도구가 쓰는 것만 남겼다(2026-12-25).
//   정적서버: experiences/synk-town/qa/카페0단계시험-20261031/무게재기.mjs
//   브라우저열기: tools/화면배율.mjs
//   그림잇기와 png풀기: tools/bench-media-native.mjs
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const 형식표 = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.cjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.wasm': 'application/wasm', '.ktx2': 'image/ktx2', '.bin': 'application/octet-stream',
};
const 형식of = p => 형식표[path.extname(p).toLowerCase()] || 'application/octet-stream';

/** 저장소 폴더를 그대로 내주는 정적 서버(이 PC만). 폴더 주소는 끝 / 로 돌려보내 상대 경로가 맞게 한다. */
export function 정적서버(뿌리) {
  const 바닥 = path.resolve(뿌리);
  const 서버 = http.createServer((req, res) => {
    let 경로;
    try { 경로 = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); res.end(); return; }
    let 파일 = path.resolve(바닥, '.' + 경로);
    if (파일 !== 바닥 && !파일.startsWith(바닥 + path.sep)) { res.writeHead(403); res.end(); return; }
    let 폴더 = false;
    try { 폴더 = fs.statSync(파일).isDirectory(); } catch { /* 없음 */ }
    if (폴더 && !경로.endsWith('/')) { res.writeHead(301, { location: encodeURI(경로 + '/') }); res.end(); return; }
    if (폴더) 파일 = path.join(파일, 'index.html');
    fs.readFile(파일, (e, 몸) => {
      if (e) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('없음'); return; }
      res.writeHead(200, { 'content-type': 형식of(파일), 'cache-control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : 몸);
    });
  });
  return new Promise((resolve, reject) => {
    서버.once('error', reject);
    서버.listen(0, '127.0.0.1', () => resolve({ 주소: `http://127.0.0.1:${서버.address().port}`, 닫기: () => new Promise(r => { 서버.closeAllConnections?.(); 서버.close(r); }) }));
  });
}

export async function 브라우저열기() {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { throw new Error('playwright를 못 찾았다 — 공용 작업본에서 npm ci를 한 번 돌린다(package.json devDependencies)'); }
  try { return await chromium.launch({ channel: 'chrome', headless: true }); }
  catch { return chromium.launch({ headless: true }); }
}

// ── 그림 잇기: Chromium 캡처 PNG(8비트 RGB·RGBA, 엮음 없음)를 풀어 위에서부터 붙이고 다시 묶는다 ──
const PNG머리 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** PNG → { 폭, 높이, 색, 화소 }(색 2 = RGB · 6 = RGBA, 화소는 거르개를 푼 줄들을 이은 것). 그 밖의 꼴은 멈춘다. */
export function png풀기(그림) {
  if (!그림.subarray(0, 8).equals(PNG머리)) throw new Error('PNG가 아니다');
  let 머리 = null;
  const 자료 = [];
  for (let o = 8; o + 12 <= 그림.length;) {
    const 길이 = 그림.readUInt32BE(o), 종류 = 그림.toString('latin1', o + 4, o + 8);
    if (o + 12 + 길이 > 그림.length) throw new Error(`PNG가 ${종류} 덩이에서 끊겼다`);
    const 몸 = 그림.subarray(o + 8, o + 8 + 길이);
    if (종류 === 'IHDR') 머리 = { 폭: 몸.readUInt32BE(0), 높이: 몸.readUInt32BE(4), 깊이: 몸[8], 색: 몸[9], 엮음: 몸[12] };
    else if (종류 === 'IDAT') 자료.push(몸);
    else if (종류 === 'IEND') break;
    o += 12 + 길이;
  }
  if (!머리 || 머리.깊이 !== 8 || ![2, 6].includes(머리.색) || 머리.엮음) throw new Error(`잇지 못하는 PNG 꼴: ${JSON.stringify(머리)}`);
  const { 폭, 높이, 색 } = 머리, 점 = 색 === 6 ? 4 : 3, 줄 = 폭 * 점;
  const 날 = zlib.inflateSync(Buffer.concat(자료)), 화소 = Buffer.alloc(줄 * 높이);
  if (날.length < (줄 + 1) * 높이) throw new Error('PNG 자료가 모자라다');
  for (let y = 0; y < 높이; y++) {
    const 거르개 = 날[y * (줄 + 1)], s = y * (줄 + 1) + 1, d = y * 줄;
    if (거르개 > 4) throw new Error(`모르는 PNG 거르개 ${거르개}(${y}줄)`);
    for (let x = 0; x < 줄; x++) {
      const a = x >= 점 ? 화소[d + x - 점] : 0, b = y ? 화소[d - 줄 + x] : 0, c = x >= 점 && y ? 화소[d - 줄 + x - 점] : 0;
      let 짐작 = 0;
      if (거르개 === 1) 짐작 = a;
      else if (거르개 === 2) 짐작 = b;
      else if (거르개 === 3) 짐작 = (a + b) >> 1;
      else if (거르개 === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); 짐작 = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      화소[d + x] = (날[s + x] + 짐작) & 255;
    }
  }
  return { 폭, 높이, 색, 화소 };
}

// 줄마다 거르개 0(그대로)으로 묶는다 — 캡처 그림은 이것으로도 Chromium이 묶은 것과 크기가 비슷하다(10-24 780×15,680: 2.31 → 2.28MB)
function png묶기({ 폭, 높이, 색, 화소 }) {
  const 줄 = 화소.length / 높이, 날 = Buffer.alloc((줄 + 1) * 높이);
  for (let y = 0; y < 높이; y++) 화소.copy(날, y * (줄 + 1) + 1, y * 줄, (y + 1) * 줄);
  const 덩이 = (종류, 몸) => {
    const b = Buffer.alloc(12 + 몸.length);
    b.writeUInt32BE(몸.length, 0); b.write(종류, 4, 'latin1'); 몸.copy(b, 8); b.writeUInt32BE(zlib.crc32(b.subarray(4, 8 + 몸.length)), 8 + 몸.length);
    return b;
  };
  const 머리 = Buffer.alloc(13);
  머리.writeUInt32BE(폭, 0); 머리.writeUInt32BE(높이, 4); 머리[8] = 8; 머리[9] = 색;
  return Buffer.concat([PNG머리, 덩이('IHDR', 머리), 덩이('IDAT', zlib.deflateSync(날)), 덩이('IEND', Buffer.alloc(0))]);
}

/** 같은 폭·꼴의 PNG들(긴 쪽을 나눠 찍은 조각)을 위에서부터 한 장으로 잇는다. */
export function 그림잇기(그림들) {
  const 결과 = require('../media-gate-rs/batch.cjs').joinPng(그림들);
  if (결과) return 결과;
  const 장들 = 그림들.map(png풀기);
  if (장들.some(x => x.폭 !== 장들[0].폭 || x.색 !== 장들[0].색)) throw new Error(`조각의 폭·꼴이 다르다: ${장들.map(x => `${x.폭}px·색 ${x.색}`).join(', ')}`);
  return png묶기({ 폭: 장들[0].폭, 높이: 장들.reduce((s, x) => s + x.높이, 0), 색: 장들[0].색, 화소: Buffer.concat(장들.map(x => x.화소)) });
}
