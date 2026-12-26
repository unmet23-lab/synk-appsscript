#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2), check = args.includes('--check');
const option = (name, fallback) => { const i = args.indexOf(name);return i < 0 ? fallback : path.resolve(args[i + 1]); };
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--check') continue;
  if (!['--talk-root', '--source-root'].includes(args[i]) || !args[++i]) throw new Error('Usage: build-synk-account.js [--check] [--talk-root path] [--source-root path]');
}
const sourceRoot = option('--source-root', root), talkRoot = option('--talk-root', path.resolve(root, '../SYNK-talk'));
require('./build-member-activity.js').buildMemberActivity({ sourceRoot, check });
const dir = path.join(root, 'experiences/synk-account'), hashes = {};
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
// Text (code, styles, markup, the manifest) is written, compared and hashed with LF line ends, so a
// checkout that turns them into CRLF builds and verifies the same as one that does not.
const TEXT = /\.(cjs|js|css|svg|html|json)$/;
const bytesOf = (relative, content) => (TEXT.test(relative) ? Buffer.from(Buffer.from(content).toString('utf8').replace(/\r\n/g, '\n')) : Buffer.from(content));
function output(relative, content) {
  const bytes = bytesOf(relative, content), target = path.join(dir, relative);
  const same = () => fs.existsSync(target) && bytesOf(relative, fs.readFileSync(target)).equals(bytes);
  if (check) { if (!same()) throw new Error(`Stale portal artifact: ${relative}`); }
  else if (!same()) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    // Replace complete output rather than truncating a file a running preview may
    // have open. An interrupted build retains the previous complete artifact.
    const temporary = `${target}.build-${process.pid}-${crypto.randomUUID()}.tmp`;
    try { fs.writeFileSync(temporary, bytes, { flag: 'wx' });fs.renameSync(temporary, target); }
    finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
  }
  hashes[relative] = sha(bytes);
}
output('src/generated/account-client.cjs', fs.readFileSync(path.join(talkRoot, 'lib/synk-account-client.js')));
for (const name of ['wardrobe-client', 'wardrobe-catalog']) output(`src/generated/${name}.cjs`, fs.readFileSync(path.join(talkRoot, `lib/${name}.js`), 'utf8').replace("require('./wardrobe-catalog.js')", "require('./wardrobe-catalog.cjs')"));
output('src/generated/world-learning-host.cjs', fs.readFileSync(path.join(sourceRoot, 'account/world-learning-host.js')));
// 노야 여섯 벌과 유주 기본 차림(2026-12-17, 12-15에 퇴역한 친구 자리). 몽글만 SYNK-talk의 본체 그림을 쓴다.
const wardrobeAssets = JSON.parse(fs.readFileSync(path.join(sourceRoot, 'docs/_ops/코스튬_20261217/costume-assets.json'), 'utf8'));
for (const asset of wardrobeAssets.assets) output(`assets/wardrobe/${path.basename(asset.imageRelativePath)}`, fs.readFileSync(path.join(sourceRoot, 'docs/_ops/코스튬_20261217', asset.imageRelativePath)));
output('assets/wardrobe/mongle-basic.webp', fs.readFileSync(path.join(talkRoot, 'assets/마스코트/몽글_본체.webp')));
for (const [id, name] of [['paper', 'cream'], ['night', 'black'], ['lapis', 'lapis']]) output(`assets/wardrobe/felt-${id}.webp`, fs.readFileSync(path.join(sourceRoot, `docs/디자인/펠트부품/assets/배경/wide-${name}.webp`)));
for (const name of ['cream', 'blush']) output(`assets/wardrobe/cushion-${name}.webp`, fs.readFileSync(path.join(sourceRoot, `docs/디자인/펠트부품/assets/cushion/cushion-${name}.webp`)));
for (const file of ['SUIT-Variable.woff2', 'InterTight-700.woff2', 'scrapbook.css', 'sticker-book.webp', 'thread-shift.webp']) output(`assets/${file}`, fs.readFileSync(path.join(sourceRoot, 'experiences/learning-hub/assets', file)));
for (const file of ['slab-coral-long.webp', 'slab-cream-long.webp', 'chip-blush-long.webp', 'badge-cream.webp', 'badge-check.webp']) output(`assets/${file}`, fs.readFileSync(path.join(sourceRoot, 'docs/디자인/펠트부품/assets/ui', file)));
output('assets/tex-blush.webp', fs.readFileSync(path.join(sourceRoot, 'docs/디자인/펠트부품/assets/ui/tex-blush.webp')));
// 플랫폼 글꼴: SUIT를 화면 글자·나머지 두 조각(SYNK Sans), 화살표 네 글자 조각, TTF의 WOFF2(tools/build-platform-fonts.py).
for (const file of ['SYNKSans-ui.woff2', 'SYNKSans-rest.woff2', 'SYNKArrow.woff2', 'InterTight-Regular.woff2', 'InterTight-Medium.woff2', 'InterTight-SemiBold.woff2', 'DMMono-Medium.woff2']) output(`assets/${file}`, fs.readFileSync(path.join(sourceRoot, 'docs/브랜드_폰트/플랫폼_웹', file)));
// 로그인 화면이 몽골어로 열릴 때 쓰는 라틴과 키릴 조각(/world/와 같은 파일).
for (const file of ['SYNKLatin-Regular.woff2', 'SYNKLatin-SemiBold.woff2', 'SYNKCyrillic-Regular.woff2', 'SYNKCyrillic-SemiBold.woff2']) output(`assets/${file}`, fs.readFileSync(path.join(sourceRoot, 'experiences/brand-opening/assets', file)));
// 플랫폼 카드(235px)·상세(453px)에는 800px 사본이면 고해상도 화면에서도 같아 보인다(168KB→99KB).
// PATH 칸(2026-11-26): 공개된 PATH 앱 첫 화면의 「줄에 매단 카드 세 장」을 배경 없이 뜬 그림(qa/path-app-entry-20261126/shoot-cards.mjs).
output('assets/path-app-cards.webp', fs.readFileSync(path.join(sourceRoot, 'docs/디자인/플랫폼_시그널/웹그림/path-app-cards.webp')));
// 내 홈 카드 한 벌(2026-11-28): 공개된 화면에서 뜬 그림 둘(솔리오 사무실 바닥, PATH 첫 화면의 카드)과 입구의 라틴 세리프 한 낱말 글꼴(PC 로비와 같은 파일).
for (const file of ['home-solio.webp', 'home-path.webp']) output(`assets/${file}`, fs.readFileSync(path.join(sourceRoot, 'docs/디자인/플랫폼_시그널/웹그림', file)));
output('assets/NotoSerifDisplay-Light-latin.woff2', fs.readFileSync(path.join(sourceRoot, 'desktop/assets/launcher/NotoSerifDisplay-Light-latin.woff2')));
output('assets/path-vr-felt.webp', fs.readFileSync(path.join(sourceRoot, 'experiences/path-vr/assets/path-vr-felt-800.webp')));
// A 진열대(2026-11-08): 선반의 WORLD 물건은 크림 한 색 펠트 「안녕」(시안 원본에서 받침 아래 청금석 기운만 회색으로 지운 웹그림 판),
// Workspace는 PC 런처와 같은 펠트 노트북, 앱 소개의 WORLD 그림은 서울행 장면 셋(PC 런처와 같은 원본).
output('assets/world-annyeong.webp', fs.readFileSync(path.join(sourceRoot, 'docs/디자인/플랫폼_시그널/웹그림/world-annyeong.webp')));
output('assets/laptop.webp', fs.readFileSync(path.join(sourceRoot, 'docs/디자인/SNS키트/assets/felt-laptop.webp')));
for (const id of ['train', 'gate', 'idol']) output(`assets/scene-${id}.webp`, fs.readFileSync(path.join(sourceRoot, 'experiences/seoul-arrival/assets/img', `${id}.webp`)));
output('member-insight.css', fs.readFileSync(path.join(sourceRoot, 'desktop/renderer/member-insight.css')));
output('portal-entry.css', fs.readFileSync(path.join(sourceRoot, 'desktop/renderer/portal-entry.css')));
for (const file of ['wide-lapis.webp', 'wide-butter.webp']) output(`assets/member/${file}`, fs.readFileSync(path.join(sourceRoot, 'docs/디자인/펠트부품/assets/배경', file)));
// 회원 혜택 포스터 물건은 웹에서 가장 크게 보이는 크기에 맞춘 판이다(이름은 데스크톱 앱과 같고, 데스크톱 앱은 원본을 쓴다).
for (const id of ['gift', 'insight', 'subscriptions', 'care', 'fortune']) output(`assets/member/benefit-${id}.webp`, fs.readFileSync(path.join(sourceRoot, 'docs/디자인/플랫폼_시그널/웹그림', `benefit-${id}.webp`)));
// 솔리오(2026-11-13): 펠트 공구 바구니. 원본은 혜택물건/원판/solio-object.jpg, 데스크톱 앱은 혜택물건/solio-object.webp(960×1000)를 쓴다.
output('assets/member/solio-object.webp', fs.readFileSync(path.join(sourceRoot, 'docs/디자인/플랫폼_시그널/웹그림/solio-object.webp')));
for (const file of ['laptop-felt.webp', 'sticker-search.webp', 'sticker-person.webp']) output(`assets/${file}`, fs.readFileSync(path.join(sourceRoot, 'docs/마케팅/맞춤도구/assets', file)));
output('assets/synk-logo.svg', fs.readFileSync(path.join(sourceRoot, 'docs/디자인/브랜드로고_정본_20261209/svg/synk-master-dark.svg')));
output('assets/favicon.svg', fs.readFileSync(path.join(sourceRoot, 'docs/디자인/브랜드로고_정본_20261209/svg/favicon.svg')));
// 다운로드 화면 「플랫폼」 포스터의 흰 펠트 synk(홈페이지 다운로드 창·설치 창과 같은 그림).
output('assets/brand-synk-paper.webp', fs.readFileSync(path.join(sourceRoot, 'docs/디자인/SNS키트/assets/logo-synk-paper.webp')));
for (const id of ['platform', 'world']) output(`assets/app-${id}.png`, fs.readFileSync(path.join(sourceRoot, `desktop/assets/${id}.png`)));
for (const [source, name] of [['InterTight/InterTight-Regular.ttf', 'InterTight-Regular.ttf'], ['InterTight/InterTight-Medium.ttf', 'InterTight-Medium.ttf'], ['DM_Mono/DMMono-Medium.ttf', 'DMMono-Medium.ttf']]) output(`assets/${name}`, fs.readFileSync(path.join(sourceRoot, 'docs/브랜드_폰트', source)));
const esbuild = require(require.resolve('esbuild', { paths: [dir] }));
// Optional wardrobe preview: shared by portal bundles and fetched only on demand. Since 2026-12-17 it is the
// living-room Noya (experiences/synk-world-home) wearing a scarf or an apron.
const wardrobeThree = esbuild.buildSync({ absWorkingDir: dir, entryPoints: ['src/wardrobe-noya-lab.mjs'], bundle: true, write: false, platform: 'browser', format: 'esm', target: ['es2022'], charset: 'utf8', minify: true });
output('dist/wardrobe-three.js', wardrobeThree.outputFiles[0].contents);
const entries = ['app', 'client', 'preview', 'platform', 'local-world', 'teacher', 'mongle', 'early'];
const built = esbuild.buildSync({ absWorkingDir: dir, entryPoints: entries.map(name => ({ in: `src/${name}.mjs`, out: name })), outdir: path.join(dir, 'dist'), bundle: true, write: false, platform: 'browser', format: 'iife', target: ['es2022'], charset: 'utf8', minifyWhitespace: true,
  banner: { js: '// Generated by tools/build-synk-account.js. Public configuration is fetched at runtime; no environment files are read.' } });
const bundles = new Map();
for (const file of built.outputFiles) {
  const name = path.basename(file.path, '.js');
  if (!entries.includes(name) || path.resolve(file.path) !== path.join(dir, 'dist', `${name}.js`) || bundles.has(name)) throw new Error(`Unexpected or duplicate portal bundle: ${file.path}`);
  bundles.set(name, file.contents);
}
for (const name of entries) if (!bundles.has(name)) throw new Error(`Missing portal bundle: ${name}`);
// Keep artifact and manifest ordering independent of esbuild's output order.
for (const name of entries) output(`dist/${name}.js`, bundles.get(name));
const preview = fs.readFileSync(path.join(dir, 'index.html'), 'utf8').replace('./dist/app.js', './dist/preview.js').replace('<title>SYNK ID', '<title>합성 화면 예시 · SYNK ID');
output('preview.html', preview);
output('build-manifest.json', JSON.stringify({ version: 1, sdk: JSON.parse(fs.readFileSync(path.join(dir, 'package.json'))).dependencies['@supabase/supabase-js'], sha256: hashes }, null, 2) + '\n');
console.log(`${check ? 'Verified' : 'Built'} SYNK account portal: ${entries.length} bundles, public assets, source copies, preview and manifest.`);
