// 공개용 폴더에 정본 변환기와 손글씨 자료를 모은다.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

const here = import.meta.dirname;
export const DIST = path.join(here, 'dist');
const fonts = [
  ['InterTight', 'OFL.txt', '1dcfd7cf59c0d8f20fbadc6326dd1bc2389dddfc42082978490d8c818206a743'],
  ['SUIT', 'LICENSE_OFL.txt', 'aa894a204d5a6fbae259dac6868d350cbd373a390caee0313f92946af741df23'],
];

export function build(out = DIST) {
  out = path.resolve(out);
  if (out !== DIST && fs.existsSync(out)) throw new Error('새 출력 폴더를 지정하세요.');
  if (fs.existsSync(out) && (fs.lstatSync(out).isSymbolicLink() || !fs.statSync(out).isDirectory())) {
    throw new Error('출력 위치가 실제 폴더가 아닙니다.');
  }
  const temp = fs.mkdtempSync(path.join(path.dirname(out), '.dist-'));
  const fresh = path.join(temp, 'new'), old = path.join(temp, 'old');
  const copy = (source, target) => fs.copyFileSync(path.resolve(here, source), path.join(fresh, target));
  try {
    fs.mkdirSync(path.join(fresh, 'fonts'), { recursive: true });
    for (const file of ['index.html', 'style.css', 'app.mjs', 'gift-form.mjs', 'ink.mjs', 'gift.webp']) copy(file, file);
    for (const file of ['hangul-strokes.mjs', 'name-ink.mjs']) copy('../seoul-arrival/' + file, file);
    for (const [font, license, expected] of fonts) {
      const folder = '../../docs/브랜드_폰트/' + font + '/';
      const name = font + '-Variable.woff2';
      const dest = 'fonts/' + name;
      copy(folder + name, dest);
      if (createHash('sha256').update(fs.readFileSync(path.join(fresh, dest))).digest('hex') !== expected) {
        throw new Error('글꼴 지문을 확인하세요. ' + font);
      }
      copy(folder + license, 'fonts/' + font + '-OFL.txt');
    }
    buildSync({
      stdin: {
        contents: "import source from '../../tools/lib/몽골이름한글.js'; export const convert = value => source.변환하기(value, { 이름게시물: true });",
        resolveDir: here, sourcefile: 'name-source.mjs',
      },
      outfile: path.join(fresh, 'engine.mjs'), bundle: true, platform: 'browser',
      format: 'esm', target: 'es2022', charset: 'utf8', legalComments: 'none', minify: true,
    });
    if (out === DIST && fs.existsSync(out)) fs.renameSync(out, old);
    try { fs.renameSync(fresh, out); }
    catch (error) {
      if (fs.existsSync(old)) fs.renameSync(old, out);
      throw error;
    }
    return out;
  } finally {
    // 복원까지 실패한 경우 이전 판은 old에 보존한다.
    if (!fs.existsSync(old) || !fs.existsSync(fresh)) fs.rmSync(temp, { recursive: true, force: true });
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(path.relative(process.cwd(), build()));
}
