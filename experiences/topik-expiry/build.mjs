#!/usr/bin/env node
// 공개할 화면을 experiences/topik-expiry/dist/에 모은다: node experiences/topik-expiry/build.mjs
// 화면 파일은 바이트 그대로 옮기고, 화면 폴더 밖의 셈(engine.mjs)만 한 장으로 묶는다. 공개 사본(tools/사이트방문/공개사본.mjs)은 dist를 원본으로 받는다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

const HERE = import.meta.dirname, ROOT = path.resolve(HERE, '../..');
export const DIST = path.join(HERE, 'dist');
export const SCREEN_FILES = ['index.html', 'app.mjs', 'core.mjs', 'i18n.mjs', 'ics.mjs', 'style.css'];
// 몽골어 글자가 든 가변 굵기 정본. 지문이 다르면 다른 글꼴을 조용히 싣지 않고 멈춘다.
const FONT = { file: 'docs/브랜드_폰트/InterTight/InterTight-Variable.woff2', sha: '1dcfd7cf59c0d8f20fbadc6326dd1bc2389dddfc42082978490d8c818206a743' };

export function build(out = DIST) {
  const fresh = `${out}.new-${process.pid}`;
  fs.rmSync(fresh, { recursive: true, force: true });
  try {
    fs.mkdirSync(path.join(fresh, 'fonts'), { recursive: true });
    for (const name of SCREEN_FILES) fs.copyFileSync(path.join(HERE, name), path.join(fresh, name));
    buildSync({ entryPoints: [path.join(HERE, 'engine.mjs')], outfile: path.join(fresh, 'engine.mjs'), bundle: true, format: 'esm', target: 'es2022', charset: 'utf8', legalComments: 'none', logLevel: 'warning' });
    fs.copyFileSync(path.join(ROOT, 'experiences/play-common/topik-calendar.json'), path.join(fresh, 'topik-calendar.json'));
    const font = fs.readFileSync(path.join(ROOT, FONT.file));
    if (crypto.createHash('sha256').update(font).digest('hex') !== FONT.sha) throw new Error('글꼴 정본의 지문이 다르다: ' + FONT.file);
    fs.writeFileSync(path.join(fresh, 'fonts/InterTight-Variable.woff2'), font);
    fs.copyFileSync(path.join(ROOT, 'docs/브랜드_폰트/InterTight/OFL.txt'), path.join(fresh, 'fonts/InterTight-OFL.txt'));
    fs.rmSync(out, { recursive: true, force: true });
    fs.renameSync(fresh, out);
  } finally { fs.rmSync(fresh, { recursive: true, force: true }); }
  return out;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log('지었다: ' + path.relative(ROOT, build()));
