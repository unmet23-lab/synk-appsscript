'use strict';
// 가게 숏폼 FFmpeg 동봉(GF1 · GF2 · CF1 · CF2 · F1 · GE11): package.cjs prepare() + guardShortformFfmpeg()를 실제로 불러
// extraResources 미포함 · pin.json 엄격 검증 · 릴리스 fail-closed · afterPack 직접 복사 · afterSign 변조 차단을 확인한다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const pkg = require('../tools/package.cjs');

const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const FFMPEG = Buffer.from('MZ synthetic ffmpeg bytes');
const FFPROBE = Buffer.from('MZ synthetic ffprobe bytes');
const LICENSE = Buffer.from('GNU LESSER GENERAL PUBLIC LICENSE synthetic');

function fixture(t, {pin = {}, ffmpeg = FFMPEG, ffprobe = FFPROBE, withFfmpeg = true, licenseFiles = {'LICENSE.txt': LICENSE}, extra = {}} = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-pkg-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const root = path.join(dir, 'desktop');
  const write = (rel, data) => { fs.mkdirSync(path.dirname(path.join(root, rel)), {recursive: true}); fs.writeFileSync(path.join(root, rel), data); };
  write('src/main.cjs', "'use strict';\n");
  for (const name of ['index.html', 'launcher.mjs', 'launcher.css']) write('renderer/' + name, '/* synthetic */\n');
  write('assets/synthetic.txt', 'asset');
  const ffDir = path.join(root, 'build', 'shortform-ffmpeg');
  if (withFfmpeg) {
    write('build/shortform-ffmpeg/ffmpeg.exe', ffmpeg);
    write('build/shortform-ffmpeg/ffprobe.exe', ffprobe);
    for (const [name, data] of Object.entries(licenseFiles)) write('build/shortform-ffmpeg/' + name, data);
    for (const [name, data] of Object.entries(extra)) write('build/shortform-ffmpeg/' + name, data);
    const full = {ffmpeg: sha(FFMPEG), ffprobe: sha(FFPROBE), licenses: ['LGPL'], platform: 'win32', arch: 'x64', ...pin};
    for (const k of Object.keys(full)) if (full[k] === undefined) delete full[k];
    write('build/shortform-ffmpeg/pin.json', JSON.stringify(full));
  }
  return {dir, root, ffDir};
}
const DEV = {mode: 'development', platform: 'win32', arch: 'x64'};
const deps = root => ({desktopRoot: root, verifyRenderer: () => {}});
const runtimeOf = config => JSON.parse(fs.readFileSync(path.join(config.directories.app, 'runtime.json'), 'utf8'));

test('GF1: prepare()는 숏폼 FFmpeg를 extraResources로 넘기지 않고, 검증한 핀을 runtime.json shortformFfmpeg에 봉인한다', t => {
  const f = fixture(t);
  const config = pkg.prepare('platform', DEV, deps(f.root));
  assert.equal(config.extraResources.some(r => /shortform-ffmpeg/.test(String(r.to)) || /shortform-ffmpeg/.test(String(r.from))), false);
  assert.deepEqual(runtimeOf(config).shortformFfmpeg, {ffmpegSha256: sha(FFMPEG), ffprobeSha256: sha(FFPROBE), licenses: ['LGPL']});
  // GE5 · CE4: 1단계는 win32만 싣는다. macOS signIgnore에 미서명 ffmpeg · ffprobe를 넣지 않는다
  assert.equal(pkg.configFor('platform', {mode: 'release', platform: 'darwin', arch: 'arm64'}).mac.signIgnore.some(p => /shortform|ffmpeg|ffprobe/.test(p)), false);
  assert.equal('SHORTFORM_FFMPEG_MAC_SIGN_IGNORE' in pkg, false);
  assert.equal(runtimeOf(pkg.prepare('platform', {...DEV, platform: 'darwin', arch: 'arm64'}, deps(f.root))).shortformFfmpeg, undefined, 'mac 판은 숏폼 FFmpeg를 싣지 않는다');
  assert.throws(() => pkg.prepare('platform', {...DEV, platform: 'darwin', arch: 'arm64', shortformFfmpegDir: f.ffDir}, deps(f.root)), /win32 only/);
  const opts = pkg.parseOptions(['--platform=win32', '--arch=x64', '--shortform-ffmpeg-dir=D:/ff', '--shortform-ffmpeg-pins=D:/pins.json']);
  assert.equal(opts.shortformFfmpegDir, 'D:/ff');
  assert.equal(opts.shortformFfmpegPins, 'D:/pins.json');
  // GE2: 릴리스 우회 옵션은 없다
  for (const v of ['true', 'yes']) assert.throws(() => pkg.parseOptions(['--platform=win32', '--arch=x64', '--allow-missing-shortform-ffmpeg=' + v]), /Unknown argument/);
});

test('GF1: 준비 폴더가 없으면 prepare()는 그대로 지나가고, 플랫폼 릴리스만 guardShortformFfmpeg가 fail-closed로 멈춘다', t => {
  const f = fixture(t, {withFfmpeg: false});
  const config = pkg.prepare('platform', DEV, deps(f.root));
  assert.equal(runtimeOf(config).shortformFfmpeg, undefined);
  assert.equal(pkg.guardShortformFfmpeg(config, DEV), null, '개발 판은 빠져도 된다');
  assert.throws(() => pkg.guardShortformFfmpeg(config, {...DEV, mode: 'release'}), /must bundle the verified shortform FFmpeg/);
  // GE2: 예전 우회 값을 옵션 객체에 직접 넣어도 무시하고 멈춘다
  assert.throws(() => pkg.guardShortformFfmpeg(config, {...DEV, mode: 'release', allowMissingShortformFfmpeg: 'true'}), /must bundle the verified shortform FFmpeg/);
  // 1단계 미지원 macOS 릴리스는 숏폼 FFmpeg 없이 지나간다
  assert.equal(pkg.guardShortformFfmpeg(config, {...DEV, mode: 'release', platform: 'darwin'}), null);
  // 명시한 --shortform-ffmpeg-dir가 없으면 조용히 넘어가지 않는다
  assert.throws(() => pkg.prepare('platform', {...DEV, shortformFfmpegDir: path.join(f.dir, 'nope')}, deps(f.root)), /does not exist/);
});

test('GF2: pin.json 위조 · 해시 불일치 · 라이선스 · 대상 불일치 · 링크는 prepare()에서 즉시 예외', t => {
  const bad = [
    [{ffmpeg: 'A'.repeat(64)}, /lowercase SHA-256/],
    [{ffprobe: 'nothex'}, /lowercase SHA-256/],
    [{licenses: []}, /licenses/],
    [{licenses: ['nonfree']}, /licenses/],
    [{licenses: 'LGPL'}, /licenses/],
    [{licenses: ['LGPL', 'LGPL']}, /licenses/],
    [{platform: 'darwin'}, /platform does not match/],
    [{platform: undefined}, /platform does not match/],
    [{arch: 'arm64'}, /arch does not match/],
    [{arch: undefined}, /arch does not match/],
    [{ffmpeg: sha(Buffer.from('other'))}, /ffmpeg\.exe does not match pin\.json/],
  ];
  for (const [pin, re] of bad) {
    const f = fixture(t, {pin});
    assert.throws(() => pkg.prepare('platform', DEV, deps(f.root)), re, JSON.stringify(pin));
  }
  const forged = fixture(t, {ffprobe: Buffer.from('swapped probe')});
  assert.throws(() => pkg.prepare('platform', DEV, deps(forged.root)), /ffprobe\.exe does not match pin\.json/);
  const broken = fixture(t);
  fs.writeFileSync(path.join(broken.ffDir, 'pin.json'), '{not json');
  assert.throws(() => pkg.prepare('platform', DEV, deps(broken.root)), /not valid JSON/);
  const linked = fixture(t);
  const real = path.join(linked.dir, 'real-ffmpeg.exe');
  fs.writeFileSync(real, FFMPEG);
  fs.rmSync(path.join(linked.ffDir, 'ffmpeg.exe'));
  let canLink = true;
  try { fs.symlinkSync(real, path.join(linked.ffDir, 'ffmpeg.exe'), 'file'); } catch { canLink = false; }
  if (canLink) assert.throws(() => pkg.prepare('platform', DEV, deps(linked.root)), /regular file/);
});

test('GF1 · CF2: afterPack이 검증된 바이너리 · LICENSE를 resources/shortform-ffmpeg/로 직접 복사 · 대조하고, afterSign · verifyBuilt가 변조를 막는다', async t => {
  const f = fixture(t);
  const config = pkg.prepare('platform', DEV, deps(f.root));
  let prevPack = 0, prevSign = 0;
  config.afterPack = async () => { prevPack += 1; };
  config.afterSign = async () => { prevSign += 1; };
  const guard = pkg.guardShortformFfmpeg(config, DEV);
  assert.ok(guard);
  assert.throws(() => guard.verifyBuilt(), /never checked/);
  const appOutDir = path.join(f.dir, 'dist', 'win-unpacked');
  fs.mkdirSync(path.join(appOutDir, 'resources'), {recursive: true});
  const target = path.join(appOutDir, 'resources', 'shortform-ffmpeg');
  fs.mkdirSync(target);
  fs.writeFileSync(path.join(target, 'stale.dll'), 'old build leftover');
  await config.afterPack({appOutDir});
  assert.equal(prevPack, 1, '이전 afterPack을 잇는다');
  assert.deepEqual(fs.readdirSync(target).sort(), ['LICENSE.txt', 'ffmpeg.exe', 'ffprobe.exe'], 'pin.json · 남은 파일은 싣지 않는다');
  assert.deepEqual(fs.readFileSync(path.join(target, 'ffmpeg.exe')), FFMPEG);
  assert.deepEqual(fs.readFileSync(path.join(target, 'ffprobe.exe')), FFPROBE);
  await config.afterSign({appOutDir});
  assert.equal(prevSign, 1);
  assert.equal(guard.verifyBuilt().length, 1);
  // 서명 단계가 바이너리를 바꿨다(재서명 · 바꿔치기)
  fs.appendFileSync(path.join(target, 'ffmpeg.exe'), 'resigned');
  await assert.rejects(config.afterSign({appOutDir}), /does not match runtime\.json/);
  assert.throws(() => guard.verifyBuilt(), /does not match runtime\.json/);
  // 준비 폴더 원본이 prepare() 뒤 바뀌었으면 복사하지 않는다
  fs.appendFileSync(path.join(f.ffDir, 'ffprobe.exe'), 'swapped');
  await assert.rejects(config.afterPack({appOutDir}), /does not match pin\.json|changed after staging/);
  // runtime.json 봉인값과 준비 폴더 검증값이 다르면 가드를 만들지 않는다
  const g = fixture(t);
  const c2 = pkg.prepare('platform', DEV, deps(g.root));
  const rt = runtimeOf(c2);
  fs.writeFileSync(path.join(c2.directories.app, 'runtime.json'), JSON.stringify({...rt, shortformFfmpeg: {...rt.shortformFfmpeg, ffmpegSha256: 'e'.repeat(64)}}));
  assert.throws(() => pkg.guardShortformFfmpeg(c2, DEV), /does not match the verified staging/);
  // 검증 기록 없이 runtime.json만 손으로 넣은 구성은 거절
  const c3 = pkg.prepare('platform', DEV, deps(fixture(t, {withFfmpeg: false}).root));
  fs.writeFileSync(path.join(c3.directories.app, 'runtime.json'), JSON.stringify({...runtimeOf(c3), shortformFfmpeg: rt.shortformFfmpeg}));
  assert.throws(() => pkg.guardShortformFfmpeg(c3, DEV), /directory is missing/);
});

test('GF1: main()은 guardMotifNode 다음에 guardShortformFfmpeg를 걸고 빌드 뒤 verifyBuilt로 다시 대조한다', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'tools', 'package.cjs'), 'utf8');
  const main = src.slice(src.indexOf('async function main('));
  const a = main.indexOf('guardMotifNode(config,options)'), b = main.indexOf('guardShortformFfmpeg(config,options)');
  assert.ok(a > 0 && b > a, 'guardMotifNode 바로 다음');
  assert.ok(main.indexOf('ffmpegGuard.verifyBuilt()') > main.indexOf('await build('));
  assert.doesNotMatch(src, /extraResources\.push\(\{from:path\.join\(root,'build','shortform-ffmpeg'\)/);
});

test('GE6 · CE3: 라이선스 원문이 0개면 거절하고 COPYING · NOTICE 계열 이름도 함께 싣는다', async t => {
  const none = fixture(t, {licenseFiles: {}});
  assert.throws(() => pkg.prepare('platform', DEV, deps(none.root)), /at least one license text file/);
  const COPYING = Buffer.from('GNU LGPL 2.1 text'), NOTICE = Buffer.from('OpenH264 notice');
  const f = fixture(t, {licenseFiles: {'COPYING.LGPLv2.1': COPYING, 'notice-openh264.txt': NOTICE}, pin: {licenses: ['LGPL', 'OpenH264']}});
  const config = pkg.prepare('platform', DEV, deps(f.root));
  assert.deepEqual(runtimeOf(config).shortformFfmpeg.licenses, ['LGPL', 'OpenH264']);
  pkg.guardShortformFfmpeg(config, DEV);
  const appOutDir = path.join(f.dir, 'dist', 'win-unpacked');
  fs.mkdirSync(path.join(appOutDir, 'resources'), {recursive: true});
  await config.afterPack({appOutDir});
  const target = path.join(appOutDir, 'resources', 'shortform-ffmpeg');
  assert.deepEqual(fs.readdirSync(target).sort(), ['COPYING.LGPLv2.1', 'ffmpeg.exe', 'ffprobe.exe', 'notice-openh264.txt']);
  // pin.licenseFiles가 있으면 이름 · 해시가 맞아야 한다
  const pinned = fixture(t, {pin: {licenseFiles: {'LICENSE.txt': sha(Buffer.from('other text'))}}});
  assert.throws(() => pkg.prepare('platform', DEV, deps(pinned.root)), /license files do not match/);
  const pinnedOk = fixture(t, {pin: {licenseFiles: {'LICENSE.txt': sha(LICENSE)}}});
  assert.ok(runtimeOf(pkg.prepare('platform', DEV, deps(pinnedOk.root))).shortformFfmpeg);
});

test('GE4: pin.libs 공유 DLL은 해시 검증 뒤 afterPack · afterSign · verifyBuilt로 함께 복사 · 대조하고, 불일치 · 위험한 이름은 거절한다', async t => {
  const DLL = Buffer.from('MZ avcodec-61 synthetic');
  const f = fixture(t, {extra: {'avcodec-61.dll': DLL}, pin: {libs: {'avcodec-61.dll': sha(DLL)}}});
  const config = pkg.prepare('platform', DEV, deps(f.root));
  assert.deepEqual(runtimeOf(config).shortformFfmpeg.libs, {'avcodec-61.dll': sha(DLL)});
  const guard = pkg.guardShortformFfmpeg(config, DEV);
  const appOutDir = path.join(f.dir, 'dist', 'win-unpacked');
  fs.mkdirSync(path.join(appOutDir, 'resources'), {recursive: true});
  await config.afterPack({appOutDir});
  const target = path.join(appOutDir, 'resources', 'shortform-ffmpeg');
  assert.deepEqual(fs.readdirSync(target).sort(), ['LICENSE.txt', 'avcodec-61.dll', 'ffmpeg.exe', 'ffprobe.exe']);
  assert.deepEqual(fs.readFileSync(path.join(target, 'avcodec-61.dll')), DLL);
  await config.afterSign({appOutDir});
  assert.equal(guard.verifyBuilt().length, 1);
  fs.appendFileSync(path.join(target, 'avcodec-61.dll'), 'resigned');
  await assert.rejects(config.afterSign({appOutDir}), /avcodec-61\.dll does not match runtime\.json/);
  assert.throws(() => guard.verifyBuilt(), /avcodec-61\.dll/);
  fs.rmSync(path.join(target, 'avcodec-61.dll'));
  assert.throws(() => guard.verifyBuilt(), /avcodec-61\.dll is missing/);
  // 준비 폴더에서 해시 불일치 · 누락 · 위험한 이름
  assert.throws(() => pkg.prepare('platform', DEV, deps(fixture(t, {extra: {'avcodec-61.dll': Buffer.from('swapped')}, pin: {libs: {'avcodec-61.dll': sha(DLL)}}}).root)), /avcodec-61\.dll does not match pin\.json/);
  assert.throws(() => pkg.prepare('platform', DEV, deps(fixture(t, {pin: {libs: {'avcodec-61.dll': sha(DLL)}}}).root)), /avcodec-61\.dll is missing/);
  for (const name of ['../evil.dll', 'sub/evil.dll', 'sub\\evil.dll', 'evil.exe', 'ffmpeg.exe', '.hidden.dll', 'LICENSE.dll'])
    assert.throws(() => pkg.prepare('platform', DEV, deps(fixture(t, {pin: {libs: {[name]: sha(DLL)}}}).root)), /unsafe file name/, name);
  assert.throws(() => pkg.prepare('platform', DEV, deps(fixture(t, {extra: {'a.dll': DLL}, pin: {libs: {'a.dll': 'nothex'}}}).root)), /lowercase SHA-256/);
  assert.throws(() => pkg.prepare('platform', DEV, deps(fixture(t, {pin: {libs: ['a.dll']}}).root)), /libs must be an object/);
  // 링크인 DLL은 거절
  const linked = fixture(t, {extra: {'avcodec-61.dll': DLL}, pin: {libs: {'avcodec-61.dll': sha(DLL)}}});
  const real = path.join(linked.dir, 'real.dll');
  fs.writeFileSync(real, DLL);
  fs.rmSync(path.join(linked.ffDir, 'avcodec-61.dll'));
  let canLink = true;
  try { fs.symlinkSync(real, path.join(linked.ffDir, 'avcodec-61.dll'), 'file'); } catch { canLink = false; }
  if (canLink) assert.throws(() => pkg.prepare('platform', DEV, deps(linked.root)), /regular file/);
});

test('GE1 · CE1: 외부 고정 핀(expectedPins · --shortform-ffmpeg-pins)과 pin.json이 다르면 거절한다', async t => {
  const f = fixture(t);
  const good = {ffmpeg: sha(FFMPEG), ffprobe: sha(FFPROBE)};
  assert.ok(runtimeOf(pkg.prepare('platform', {...DEV, shortformFfmpegExpectedPins: good}, deps(f.root))).shortformFfmpeg);
  assert.throws(() => pkg.prepare('platform', {...DEV, shortformFfmpegExpectedPins: {...good, ffmpeg: 'e'.repeat(64)}}, deps(f.root)), /expected external pins/);
  assert.throws(() => pkg.prepare('platform', {...DEV, shortformFfmpegExpectedPins: {...good, ffprobe: 'e'.repeat(64)}}, deps(f.root)), /expected external pins/);
  assert.throws(() => pkg.prepare('platform', {...DEV, shortformFfmpegExpectedPins: {ffmpeg: good.ffmpeg}}, deps(f.root)), /expected pins need lowercase SHA-256/);
  assert.throws(() => pkg.prepare('platform', {...DEV, shortformFfmpegExpectedPins: {...good, libs: {'a.dll': 'e'.repeat(64)}}}, deps(f.root)), /libs do not match/);
  // 파일로 받는 경로
  const pinsFile = path.join(f.dir, 'pins.json');
  fs.writeFileSync(pinsFile, JSON.stringify(good));
  assert.ok(runtimeOf(pkg.prepare('platform', {...DEV, shortformFfmpegPins: pinsFile}, deps(f.root))).shortformFfmpeg);
  fs.writeFileSync(pinsFile, JSON.stringify({...good, ffmpeg: 'e'.repeat(64)}));
  assert.throws(() => pkg.prepare('platform', {...DEV, shortformFfmpegPins: pinsFile}, deps(f.root)), /expected external pins/);
  fs.writeFileSync(pinsFile, '{bad');
  assert.throws(() => pkg.prepare('platform', {...DEV, shortformFfmpegPins: pinsFile}, deps(f.root)), /not readable JSON/);
  // 외부 핀은 afterPack 직전 재검증에도 그대로 쓰인다
  const g = fixture(t);
  const c = pkg.prepare('platform', {...DEV, shortformFfmpegExpectedPins: good}, deps(g.root));
  pkg.guardShortformFfmpeg(c, DEV);
  const appOutDir = path.join(g.dir, 'dist', 'win-unpacked');
  fs.mkdirSync(path.join(appOutDir, 'resources'), {recursive: true});
  await c.afterPack({appOutDir});
  assert.ok(fs.existsSync(path.join(appOutDir, 'resources', 'shortform-ffmpeg', 'ffmpeg.exe')));
});
