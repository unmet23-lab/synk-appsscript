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

const realTmp = () => { try { return fs.realpathSync(os.tmpdir()); } catch { return os.tmpdir(); } };
function fixture(t, {pin = {}, ffmpeg = FFMPEG, ffprobe = FFPROBE, withFfmpeg = true, licenseFiles = {'LICENSE.txt': LICENSE}, extra = {}} = {}) {
  const dir = fs.mkdtempSync(path.join(realTmp(), 'sf-pkg-'));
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
const deps = (root, extra = {}) => ({desktopRoot: root, verifyRenderer: () => {}, ...extra});
/* E2 · GE8: 합성 바이트는 Mach-O가 아니므로 macOS 실기에서도 실제 lipo · otool에 넘기지 않고 이 대역이 답한다(서명 확인 대역은 verifyMacReleaseSignature) */
const fakeMacBinary = (arch, log = null) => (exe, args) => {
  log?.push([exe, path.basename(args[1])]);
  if (exe === '/usr/bin/lipo') return (arch === 'x64' ? 'x86_64' : 'arm64') + '\n';
  if (exe === '/usr/bin/otool') return args[1] + ':\n\t/usr/lib/libSystem.B.dylib (compatibility version 1.0.0, current version 1345.0.0)\n';
  throw new Error('unexpected ' + exe);
};
const runtimeOf = config => JSON.parse(fs.readFileSync(path.join(config.directories.app, 'runtime.json'), 'utf8'));

test('GF1: prepare()는 숏폼 FFmpeg를 extraResources로 넘기지 않고, 검증한 핀을 runtime.json shortformFfmpeg에 봉인한다', t => {
  const f = fixture(t);
  const config = pkg.prepare('platform', DEV, deps(f.root));
  assert.equal(config.extraResources.some(r => /shortform-ffmpeg/.test(String(r.to)) || /shortform-ffmpeg/.test(String(r.from))), false);
  assert.deepEqual(runtimeOf(config).shortformFfmpeg, {ffmpegSha256: sha(FFMPEG), ffprobeSha256: sha(FFPROBE), licenses: ['LGPL']});
  // macOS 2단계: 플랫폼 macOS signIgnore에 ad-hoc 서명된 ffmpeg · ffprobe와 shortform-maclock을 넣어 재서명(봉인 해시 변조)을 막는다
  const rt = require('../tools/shortform-ffmpeg-runtime.cjs');
  for (const arch of ['arm64', 'x64']) {
    const ignore = pkg.configFor('platform', {mode: 'release', platform: 'darwin', arch}).mac.signIgnore;
    assert.ok(ignore.includes(rt.SHORTFORM_FFMPEG_MAC_SIGN_IGNORE) && ignore.includes(rt.SHORTFORM_MACLOCK_MAC_SIGN_IGNORE), arch);
  }
  assert.equal(pkg.configFor('world', {mode: 'release', platform: 'darwin', arch: 'arm64'}).mac.signIgnore, undefined, 'WORLD는 숏폼을 싣지 않는다');
  // GC7: 재서명 제외 정규식을 실제 .app 안 경로로 직접 대 본다(ffmpeg · ffprobe · dylib · 도우미만, 앱 실행 파일 · 다른 폴더는 아니다)
  const ff = new RegExp(rt.SHORTFORM_FFMPEG_MAC_SIGN_IGNORE), ml = new RegExp(rt.SHORTFORM_MACLOCK_MAC_SIGN_IGNORE), app = '/Applications/SYNK Platform Preview.app';
  for (const rel of ['/Contents/Resources/shortform-ffmpeg/ffmpeg', '/Contents/Resources/shortform-ffmpeg/ffprobe', '/Contents/Resources/shortform-ffmpeg/libavcodec.dylib']) {
    assert.ok(ff.test(rel) && ff.test(app + rel), rel);
    assert.equal(ml.test(app + rel), false, rel);
  }
  assert.ok(ml.test('/Contents/Resources/shortform-maclock/shortform-maclock') && ml.test(app + '/Contents/Resources/shortform-maclock/shortform-maclock'));
  for (const rel of ['/Contents/MacOS/SYNKPlatformPreview', '/Contents/Resources/other/ffmpeg', '/Contents/Resources/shortform-ffmpeg/LICENSE.txt', '/Contents/Resources/shortform-ffmpeg/ffmpeg.bak',
    '/Contents/Resources/shortform-maclock/other', '/Contents/Resources/shortform-maclock/shortform-maclock.old', '/Contents/Frameworks/libavcodec.dylib']) {
    assert.equal(ff.test(app + rel) || ml.test(app + rel), false, rel);
  }
  assert.equal('SHORTFORM_FFMPEG_MAC_SIGN_IGNORE' in pkg, false);
  // macOS도 대상이 되어, win32 준비 폴더(pin.json platform win32)를 mac 판에 실으려 하면 대상 불일치로 멈춘다
  assert.throws(() => pkg.prepare('platform', {...DEV, platform: 'darwin', arch: 'arm64'}, deps(f.root)), /platform does not match the build target/);
  assert.throws(() => pkg.prepare('platform', {...DEV, platform: 'darwin', arch: 'arm64', shortformFfmpegDir: f.ffDir}, deps(f.root)), /platform does not match the build target/);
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
  // macOS 2단계: darwin-arm64 · darwin-x64 릴리스도 숏폼 FFmpeg 없이는 멈추고, 비대상(win32-arm64)만 지나간다
  for (const arch of ['arm64', 'x64']) assert.throws(() => pkg.guardShortformFfmpeg(config, {...DEV, mode: 'release', platform: 'darwin', arch}), /must bundle the verified shortform FFmpeg/);
  assert.equal(pkg.guardShortformFfmpeg(config, {...DEV, mode: 'release', arch: 'arm64'}), null);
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

test('12-09: release 판은 외부 핀을 주지 않아도 서명된 shortform-ffmpeg-pins.cjs의 공식 해시와 대조해 임의 바이너리를 거절한다', t => {
  const f = fixture(t);
  const releaseConfig = path.join(f.dir, 'release.json');
  fs.writeFileSync(releaseConfig, JSON.stringify({version: 1, approved: true, releases: []}));
  const RELEASE = {mode: 'release', platform: 'win32', arch: 'x64', releaseConfig, allowMissingMotifNode: 'true'};
  // 합성 바이너리는 공식 빌드 해시와 다르므로 pin.json이 스스로 맞아도 싣지 않는다
  assert.throws(() => pkg.prepare('platform', RELEASE, deps(f.root)), /expected external pins/);
  // 개발 판은 기본 외부 핀을 대지 않는다(합성 준비 폴더 그대로)
  assert.ok(runtimeOf(pkg.prepare('platform', DEV, deps(f.root))).shortformFfmpeg);
  // GA2: 명시한 외부 핀이 합성 바이너리와 맞아도 서명된 공식 핀 대조를 우회하지 못한다
  const good = {ffmpeg: sha(FFMPEG), ffprobe: sha(FFPROBE)};
  assert.throws(() => pkg.prepare('platform', {...RELEASE, shortformFfmpegExpectedPins: {...good, licenseFiles: {'LICENSE.txt': sha(LICENSE)}}}, deps(f.root)), /expected external pins/);
  assert.throws(() => pkg.prepare('platform', {...RELEASE, shortformFfmpegExpectedPins: {...good, licenseFiles: {'LICENSE.txt': 'e'.repeat(64)}}}, deps(f.root)), /expected external pins/);
  assert.throws(() => pkg.prepare('platform', {...RELEASE, shortformFfmpegExpectedPins: {...good, licenseFiles: {'COPYING.txt': sha(LICENSE)}}}, deps(f.root)), /expected external pins/);
  // 기본 외부 핀은 서명된 저장소 핀(공식 LGPL 8.1 빌드)의 값이다
  const {SHORTFORM_FFMPEG_ARCHIVE_PINS} = require('../src/shortform-ffmpeg-pins.cjs');
  const official = SHORTFORM_FFMPEG_ARCHIVE_PINS['win32-x64'];
  const pinned = fixture(t, {pin: {ffmpeg: official.ffmpegSha256, ffprobe: official.ffprobeSha256}});
  assert.throws(() => pkg.prepare('platform', RELEASE, deps(pinned.root)), /ffmpeg\.exe does not match pin\.json/, '핀 해시만 베껴 쓴 pin.json은 실제 바이트에서 걸린다');
  // macOS 2단계: darwin 릴리스는 Developer ID 서명본의 외부 핀이 있어야 하고(GD1), 준비 폴더를 대상과도 대조한다(win32 준비 폴더는 대상 불일치로 멈춘다)
  assert.throws(() => pkg.prepare('platform', {...RELEASE, platform: 'darwin', arch: 'arm64'}, deps(f.root)), /Release macOS builds require Developer-ID-signed FFmpeg pins \(--shortform-ffmpeg-pins=<file>\); default darwin pins are ad-hoc preview binaries/);
  assert.throws(() => pkg.prepare('platform', {...RELEASE, platform: 'darwin', arch: 'arm64', shortformFfmpegExpectedPins: {...good, libs: {}, licenses: ['LGPL'], licenseFiles: {'LICENSE.txt': sha(LICENSE)}}}, deps(f.root)), /platform does not match the build target/);
  // 준비 폴더가 없는 required 호출은 우회 없이 멈춘다
  const empty = fixture(t, {withFfmpeg: false});
  assert.equal(pkg.resolveShortformFfmpegBundle({root: empty.root, platform: 'win32', arch: 'x64'}), null);
  assert.throws(() => pkg.resolveShortformFfmpegBundle({root: empty.root, platform: 'win32', arch: 'x64', required: true}), /must bundle the verified shortform FFmpeg/);
});

test('12-09: verifyDeliveredShortformFfmpeg는 resources/shortform-ffmpeg 안의 기대 목록 밖 파일을 거절한다', async t => {
  const f = fixture(t);
  const config = pkg.prepare('platform', DEV, deps(f.root));
  const guard = pkg.guardShortformFfmpeg(config, DEV);
  const appOutDir = path.join(f.dir, 'dist', 'win-unpacked');
  fs.mkdirSync(path.join(appOutDir, 'resources'), {recursive: true});
  await config.afterPack({appOutDir});
  const resourcesDir = path.join(appOutDir, 'resources'), target = path.join(resourcesDir, 'shortform-ffmpeg');
  const pins = {resourcesDir, platform: 'win32', ffmpegSha256: sha(FFMPEG), ffprobeSha256: sha(FFPROBE), licenseFiles: {'LICENSE.txt': sha(LICENSE)}, libs: {}};
  assert.ok(pkg.verifyDeliveredShortformFfmpeg(pins));
  for (const name of ['pin.json', 'ffplay.exe', 'avcodec-62.dll', 'COPYING.extra']) {
    fs.writeFileSync(path.join(target, name), 'unexpected');
    assert.throws(() => pkg.verifyDeliveredShortformFfmpeg(pins), new RegExp('unexpected file: ' + name.replace(/\./g, '\\.')), name);
    await assert.rejects(config.afterSign({appOutDir}), /unexpected file/, name);
    assert.throws(() => guard.verifyBuilt(), /unexpected file/, name);
    fs.rmSync(path.join(target, name));
  }
  // licenseFiles를 모르는 호출은 라이선스 원문 이름만 더 허용한다
  fs.writeFileSync(path.join(target, 'NOTICE.txt'), 'notice');
  assert.ok(pkg.verifyDeliveredShortformFfmpeg({...pins, licenseFiles: null}));
  assert.throws(() => pkg.verifyDeliveredShortformFfmpeg(pins), /unexpected file: NOTICE\.txt/);
  fs.rmSync(path.join(target, 'NOTICE.txt'));
  await config.afterSign({appOutDir});
  assert.equal(guard.verifyBuilt().length, 1);
});

// ── R1 교차 검수 회귀(GA2 · GA3 · CA2 · A2 · CA3 · CA4 · GA11 · CA8) ──
const RELEASE_OF = f => {
  const releaseConfig = path.join(f.dir, 'release.json');
  fs.writeFileSync(releaseConfig, JSON.stringify({version: 1, approved: true, releases: []}));
  return {mode: 'release', platform: 'win32', arch: 'x64', releaseConfig, allowMissingMotifNode: 'true'};
};
// 서명된 공식 핀(src/shortform-ffmpeg-pins.cjs)을 이 시험 동안만 합성 바이트의 핀으로 바꿔 '공식 바이너리'를 흉내 낸다(끝나면 원복)
function withSignedPins(pin, fn) {
  const key = require.resolve('../src/shortform-ffmpeg-pins.cjs');
  require(key);
  const mod = require.cache[key], original = mod.exports;
  mod.exports = {...original, SHORTFORM_FFMPEG_ARCHIVE_PINS: Object.freeze({'win32-x64': Object.freeze(pin)})};
  try { return fn(); } finally { mod.exports = original; }
}
const SIGNED = {file: 'ffmpeg-synthetic-win64-lgpl.zip', url: 'https://example.invalid/ffmpeg-synthetic-win64-lgpl.zip', sha256: 'a'.repeat(64), ffmpegSha256: sha(FFMPEG), ffprobeSha256: sha(FFPROBE), licenseFile: 'LICENSE.txt', licenseSha256: sha(LICENSE), licenses: ['LGPL', 'OpenH264']};
const OFFICIAL_PIN = {licenses: ['LGPL', 'OpenH264']};

test('A2 · CA3: release 판(win32-x64)은 준비 폴더가 없으면 prepare()에서 바로 멈춘다(fail-closed)', t => {
  const f = fixture(t, {withFfmpeg: false});
  assert.throws(() => pkg.prepare('platform', RELEASE_OF(f), deps(f.root)), /must bundle the verified shortform FFmpeg/);
  // 개발 판은 그대로 지나간다(기존 DEV 동작)
  assert.equal(runtimeOf(pkg.prepare('platform', DEV, deps(f.root))).shortformFfmpeg, undefined);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'tools', 'package.cjs'), 'utf8'), /required:true,signedPins:defaultShortformExpectedPins\(platform,arch\)/);
});

test('GA2: release 판은 외부 핀(--shortform-ffmpeg-pins · shortformFfmpegExpectedPins)으로 서명된 공식 핀 대조를 우회하지 못하고, 둘 다 맞아야 한다', t => {
  const f = fixture(t, {pin: OFFICIAL_PIN});
  const RELEASE = RELEASE_OF(f);
  const forged = {ffmpeg: sha(FFMPEG), ffprobe: sha(FFPROBE), licenses: ['LGPL', 'OpenH264'], licenseFiles: {'LICENSE.txt': sha(LICENSE)}};
  const pinsFile = path.join(f.dir, 'pins.json');
  fs.writeFileSync(pinsFile, JSON.stringify(forged));
  // 저장소의 실제 공식 핀과 다른 합성 바이너리는 외부 핀이 맞아도 거절
  assert.throws(() => pkg.prepare('platform', {...RELEASE, shortformFfmpegExpectedPins: forged}, deps(f.root)), /expected external pins/);
  assert.throws(() => pkg.prepare('platform', {...RELEASE, shortformFfmpegPins: pinsFile}, deps(f.root)), /expected external pins/);
  withSignedPins(SIGNED, () => {
    // 공식 핀과 같으면 외부 핀 없이 통과하고, 공식 핀이 정한 종류(LGPL · OpenH264)를 봉인한다
    assert.deepEqual(runtimeOf(pkg.prepare('platform', RELEASE, deps(f.root))).shortformFfmpeg, {ffmpegSha256: sha(FFMPEG), ffprobeSha256: sha(FFPROBE), licenses: ['LGPL', 'OpenH264']});
    assert.ok(runtimeOf(pkg.prepare('platform', {...RELEASE, shortformFfmpegExpectedPins: forged}, deps(f.root))).shortformFfmpeg);
    // 공식 핀은 맞아도 함께 준 외부 핀이 다르면 거절(둘 다 맞아야 한다)
    assert.throws(() => pkg.prepare('platform', {...RELEASE, shortformFfmpegExpectedPins: {...forged, ffmpeg: 'e'.repeat(64)}}, deps(f.root)), /expected external pins/);
    assert.throws(() => pkg.prepare('platform', {...RELEASE, shortformFfmpegExpectedPins: {...forged, licenseFiles: {'LICENSE.txt': 'e'.repeat(64)}}}, deps(f.root)), /license files do not match the expected external pins/);
    assert.throws(() => pkg.prepare('platform', {...RELEASE, shortformFfmpegExpectedPins: {...forged, licenseFiles: {'COPYING.txt': sha(LICENSE)}}}, deps(f.root)), /license files do not match the expected external pins/);
    fs.writeFileSync(pinsFile, JSON.stringify({...forged, ffprobe: 'e'.repeat(64)}));
    assert.throws(() => pkg.prepare('platform', {...RELEASE, shortformFfmpegPins: pinsFile}, deps(f.root)), /expected external pins/);
  });
});

test('GA3 · CA2: release 판은 공식 바이너리에 extra.dll이 붙거나 OpenH264 라이선스 종류 · 원문이 다르면 거절한다', t => {
  const DLL = Buffer.from('MZ extra dll');
  withSignedPins(SIGNED, () => {
    const extraDll = fixture(t, {pin: {...OFFICIAL_PIN, libs: {'extra.dll': sha(DLL)}}, extra: {'extra.dll': DLL}});
    assert.throws(() => pkg.prepare('platform', RELEASE_OF(extraDll), deps(extraDll.root)), /libs do not match the expected external pins/);
    const noOpenH264 = fixture(t, {pin: {licenses: ['LGPL']}});
    assert.throws(() => pkg.prepare('platform', RELEASE_OF(noOpenH264), deps(noOpenH264.root)), /licenses do not match the expected external pins/);
    const gpl = fixture(t, {pin: {licenses: ['LGPL', 'OpenH264', 'GPL']}});
    assert.throws(() => pkg.prepare('platform', RELEASE_OF(gpl), deps(gpl.root)), /licenses do not match the expected external pins/);
    const extraNotice = fixture(t, {pin: OFFICIAL_PIN, licenseFiles: {'LICENSE.txt': LICENSE, 'NOTICE.txt': Buffer.from('extra notice')}});
    assert.throws(() => pkg.prepare('platform', RELEASE_OF(extraNotice), deps(extraNotice.root)), /license files do not match the expected external pins/);
    const ok = fixture(t, {pin: OFFICIAL_PIN});
    assert.ok(runtimeOf(pkg.prepare('platform', RELEASE_OF(ok), deps(ok.root))).shortformFfmpeg);
  });
  // 기본 공식 핀에는 libs · licenses · licenseFiles가 모두 들어 있다
  const {SHORTFORM_FFMPEG_ARCHIVE_PINS} = require('../src/shortform-ffmpeg-pins.cjs');
  const official = SHORTFORM_FFMPEG_ARCHIVE_PINS['win32-x64'];
  const src = fs.readFileSync(path.join(__dirname, '..', 'tools', 'package.cjs'), 'utf8');
  assert.match(src, /return \{ffmpeg:pin\.ffmpegSha256,ffprobe:pin\.ffprobeSha256,libs:\{\.\.\.\(pin\.libs\|\|\{\}\)\},licenses:\[\.\.\.pin\.licenses\],licenseFiles:\{\[pin\.licenseFile\]:pin\.licenseSha256\}\};/);
  assert.deepEqual([...official.licenses].sort(), ['LGPL', 'OpenH264']);
});

test('CA4: win32-arm64 release는 build/shortform-ffmpeg 없이 null로 지나가고, 숏폼 옵션을 주면 win32-x64 only로 멈춘다', t => {
  const f = fixture(t, {withFfmpeg: false});
  const ARM = {...RELEASE_OF(f), arch: 'arm64'};
  assert.equal(runtimeOf(pkg.prepare('platform', ARM, deps(f.root))).shortformFfmpeg, undefined);
  assert.equal(pkg.guardShortformFfmpeg(pkg.prepare('platform', ARM, deps(f.root)), ARM), null);
  // 준비 폴더가 있어도 win32-arm64에는 싣지 않는다
  const staged = fixture(t);
  assert.equal(runtimeOf(pkg.prepare('platform', {...DEV, arch: 'arm64'}, deps(staged.root))).shortformFfmpeg, undefined);
  fs.writeFileSync(path.join(f.dir, 'pins.json'), JSON.stringify({ffmpeg: sha(FFMPEG), ffprobe: sha(FFPROBE)}));
  for (const extra of [{shortformFfmpegDir: staged.ffDir}, {shortformFfmpegPins: path.join(f.dir, 'pins.json')}, {shortformFfmpegExpectedPins: {ffmpeg: sha(FFMPEG), ffprobe: sha(FFPROBE)}}]) {
    assert.throws(() => pkg.prepare('platform', {...ARM, ...extra}, deps(f.root)), /supports win32-x64 only on Windows \(macOS: darwin-arm64 and darwin-x64\)$/, JSON.stringify(Object.keys(extra)));
    // macOS 2단계 · GA13: darwin-x64는 대상이라 「win32-x64 only」가 아니라, win32 준비 폴더를 실으려 해 정확히 대상 불일치로 멈춘다
    assert.throws(() => pkg.prepare('platform', {...DEV, platform: 'darwin', arch: 'x64', ...extra}, deps(staged.root)), /platform does not match the build target/, JSON.stringify(Object.keys(extra)));
  }
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'tools', 'package.cjs'), 'utf8'), /const isShortformTarget=isShortformFfmpegTarget\(\{clientId:id,platform,arch\}\);/);
});

test('GA11: verifyDeliveredShortformFfmpeg(licenseFiles: null)도 라이선스 원문 0건 · 폴더 · 링크인 라이선스를 거절한다', async t => {
  const f = fixture(t);
  const config = pkg.prepare('platform', DEV, deps(f.root));
  pkg.guardShortformFfmpeg(config, DEV);
  const appOutDir = path.join(f.dir, 'dist', 'win-unpacked');
  fs.mkdirSync(path.join(appOutDir, 'resources'), {recursive: true});
  await config.afterPack({appOutDir});
  const resourcesDir = path.join(appOutDir, 'resources'), target = path.join(resourcesDir, 'shortform-ffmpeg');
  const loose = {resourcesDir, platform: 'win32', ffmpegSha256: sha(FFMPEG), ffprobeSha256: sha(FFPROBE), licenseFiles: null, libs: {}};
  assert.ok(pkg.verifyDeliveredShortformFfmpeg(loose));
  fs.rmSync(path.join(target, 'LICENSE.txt'));
  assert.throws(() => pkg.verifyDeliveredShortformFfmpeg(loose), /license text is missing/);
  fs.mkdirSync(path.join(target, 'NOTICE.txt'));
  assert.throws(() => pkg.verifyDeliveredShortformFfmpeg(loose), /NOTICE\.txt must be a regular file/);
  fs.rmSync(path.join(target, 'NOTICE.txt'), {recursive: true});
  // 링크(Windows는 정션)인 라이선스 이름도 거절한다
  const elsewhere = path.join(f.dir, 'elsewhere');
  fs.mkdirSync(elsewhere);
  fs.symlinkSync(elsewhere, path.join(target, 'COPYING'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => pkg.verifyDeliveredShortformFfmpeg(loose), /COPYING must be a regular file/);
});

// 최소 stored ZIP(CRC-32 포함): 실제 shortform-ffmpeg-runtime.cjs 준비 결과를 package.cjs가 그대로 받는지 본다
function storedZip(entries) {
  const zlib = require('node:zlib'), locals = [], centrals = [];
  let offset = 0;
  for (const [entryName, data] of entries) {
    const name = Buffer.from(entryName), crc = zlib.crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt32LE(crc, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(name.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, name, data); centrals.push(central, name); offset += 30 + name.length + data.length;
  }
  const directory = Buffer.concat(centrals), eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10); eocd.writeUInt32LE(directory.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, eocd]);
}

test('CA8: stageBundledShortformFfmpeg가 만든 실제 pin.json(schemaVersion · version · archive · archiveSha256 · licenses)을 prepare()가 그대로 받는다', t => {
  const rt = require('../tools/shortform-ffmpeg-runtime.cjs');
  const f = fixture(t, {withFfmpeg: false});
  const file = 'ffmpeg-n9.9.9-synthetic-win64-lgpl-9.9.zip', top = file.replace(/\.zip$/, '');
  const archive = storedZip([[top + '/bin/ffmpeg.exe', FFMPEG], [top + '/bin/ffprobe.exe', FFPROBE], [top + '/LICENSE.txt', LICENSE]]);
  const archivePath = path.join(f.dir, file);
  fs.writeFileSync(archivePath, archive);
  const pin = {...SIGNED, file, url: 'https://example.invalid/' + file, sha256: sha(archive)};
  rt.stageBundledShortformFfmpeg({platform: 'win32', arch: 'x64', archivePath, destDir: f.ffDir, pins: {'win32-x64': pin}, version: '9.9.9-20991231'});
  const manifest = JSON.parse(fs.readFileSync(path.join(f.ffDir, 'pin.json'), 'utf8'));
  assert.deepEqual(Object.keys(manifest).sort(), ['arch', 'archive', 'archiveSha256', 'ffmpeg', 'ffprobe', 'licenseFiles', 'licenses', 'platform', 'schemaVersion', 'version']);
  assert.deepEqual(manifest.licenses, ['LGPL', 'OpenH264']);
  const expected = {ffmpegSha256: sha(FFMPEG), ffprobeSha256: sha(FFPROBE), licenses: ['LGPL', 'OpenH264']};
  assert.deepEqual(runtimeOf(pkg.prepare('platform', DEV, deps(f.root))).shortformFfmpeg, expected);
  assert.deepEqual(runtimeOf(pkg.prepare('platform', {...DEV, shortformFfmpegExpectedPins: {ffmpeg: sha(FFMPEG), ffprobe: sha(FFPROBE), licenses: ['OpenH264', 'LGPL'], libs: {}, licenseFiles: {'LICENSE.txt': sha(LICENSE)}}}, deps(f.root))).shortformFfmpeg, expected);
  withSignedPins(pin, () => assert.deepEqual(runtimeOf(pkg.prepare('platform', RELEASE_OF(f), deps(f.root))).shortformFfmpeg, expected));
  // R2 GA3: 공식 준비본과 함께 [] · [null] · null 핀 파일이나 빈 배열 외부 핀을 주면 통과하지 않고 즉시 거절한다
  withSignedPins(pin, () => {
    for (const badBody of ['[]', '[null]', 'null', '[{}]']) {
      const pinsFile = path.join(f.dir, 'bad-pins-' + badBody.replace(/[^a-z0-9]/gi, '_') + '.json');
      fs.writeFileSync(pinsFile, badBody);
      assert.throws(() => pkg.prepare('platform', {...RELEASE_OF(f), shortformFfmpegPins: pinsFile}, deps(f.root)), /expected pins need lowercase SHA-256/, badBody);
    }
    for (const badVal of [[], [null], [{ffmpeg: sha(FFMPEG), ffprobe: sha(FFPROBE)}, null]]) {
      assert.throws(() => pkg.prepare('platform', {...RELEASE_OF(f), shortformFfmpegExpectedPins: badVal}, deps(f.root)), /expected pins need lowercase SHA-256/, JSON.stringify(badVal));
    }
    // R3 GA2: 해시가 다른 핀 파일과 shortformFfmpegExpectedPins: null을 함께 넘겨도 핀 파일 검사를 건너뛰지 않고 거절한다
    const wrongPinsFile = path.join(f.dir, 'wrong-pins.json');
    fs.writeFileSync(wrongPinsFile, JSON.stringify({ffmpeg: 'e'.repeat(64), ffprobe: sha(FFPROBE)}));
    assert.throws(() => pkg.prepare('platform', {...RELEASE_OF(f), shortformFfmpegPins: wrongPinsFile, shortformFfmpegExpectedPins: null}, deps(f.root)), /does not match the expected external pins/);
    const badFile = path.join(f.dir, 'empty-with-null.json');
    fs.writeFileSync(badFile, '[]');
    assert.throws(() => pkg.prepare('platform', {...RELEASE_OF(f), shortformFfmpegPins: badFile, shortformFfmpegExpectedPins: null}, deps(f.root)), /expected pins need lowercase SHA-256/);
  });
});

test('macOS 2단계: darwin-arm64 · darwin-x64 prepare()는 확장자 없는 ffmpeg · ffprobe 준비 폴더를 검증해 runtime.json에 봉인하고, 릴리스는 서명된 darwin 핀과 대조한다', async t => {
  for (const arch of ['arm64', 'x64']) {
    const dir = fs.mkdtempSync(path.join(realTmp(), 'sf-pkg-mac-'));
    t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
    const root = path.join(dir, 'desktop');
    const write = (rel, data) => { fs.mkdirSync(path.dirname(path.join(root, rel)), {recursive: true}); fs.writeFileSync(path.join(root, rel), data); };
    write('src/main.cjs', "'use strict';\n");
    for (const name of ['index.html', 'launcher.mjs', 'launcher.css']) write('renderer/' + name, '/* synthetic */\n');
    write('assets/synthetic.txt', 'asset');
    write('build/shortform-ffmpeg/ffmpeg', FFMPEG);
    write('build/shortform-ffmpeg/ffprobe', FFPROBE);
    write('build/shortform-ffmpeg/LICENSE.txt', LICENSE);
    write('build/shortform-ffmpeg/pin.json', JSON.stringify({ffmpeg: sha(FFMPEG), ffprobe: sha(FFPROBE), licenses: ['LGPL', 'OpenH264'], platform: 'darwin', arch}));
    const MAC = {mode: 'development', platform: 'darwin', arch};
    const macDeps = deps(root, {verifyMacReleaseBinary: fakeMacBinary(arch)});
    const config = pkg.prepare('platform', MAC, macDeps);
    assert.deepEqual(runtimeOf(config).shortformFfmpeg, {ffmpegSha256: sha(FFMPEG), ffprobeSha256: sha(FFPROBE), licenses: ['LGPL', 'OpenH264']});
    assert.equal(config.extraResources.some(r => /shortform-ffmpeg/.test(String(r.to)) || /shortform-ffmpeg/.test(String(r.from))), false);
    // afterPack이 .app/Contents/Resources/shortform-ffmpeg로 직접 복사 · 0755 · 해시 대조한다
    const guard = pkg.guardShortformFfmpeg(config, MAC);
    const appOutDir = path.join(dir, 'mac-' + arch), resources = path.join(appOutDir, 'SYNKPlatformPreview.app', 'Contents', 'Resources');
    fs.mkdirSync(resources, {recursive: true});
    await guard.afterPack({appOutDir, packager: {appInfo: {productFilename: 'SYNKPlatformPreview'}}});
    {
      assert.deepEqual(fs.readdirSync(path.join(resources, 'shortform-ffmpeg')).sort(), ['LICENSE.txt', 'ffmpeg', 'ffprobe']);
      if (process.platform !== 'win32') for (const name of ['ffmpeg', 'ffprobe', '.']) assert.equal(fs.statSync(path.join(resources, 'shortform-ffmpeg', name)).mode & 0o7777, 0o755, name);
      assert.equal(guard.verifyBuilt().length, 1);
      // 릴리스 판(GD1): 저장소의 darwin 공식 핀은 ad-hoc 프리뷰 핀이므로 쓰지 않고, Developer ID 서명본의 외부 핀이 없으면 멈추며
      // 외부 핀과 바이트가 다르면 싣지 않는다
      const releaseConfig = path.join(dir, 'release.json');
      fs.writeFileSync(releaseConfig, JSON.stringify({version: 1, approved: true, releases: []}));
      const REL = {mode: 'release', platform: 'darwin', arch, releaseConfig, allowMissingMotifNode: 'true'};
      const full = {libs: {}, licenses: ['LGPL', 'OpenH264'], licenseFiles: {'LICENSE.txt': sha(LICENSE)}};
      assert.throws(() => pkg.prepare('platform', REL, macDeps), /require Developer-ID-signed FFmpeg pins/);
      assert.throws(() => pkg.prepare('platform', {...REL, shortformFfmpegExpectedPins: {ffmpeg: 'e'.repeat(64), ffprobe: sha(FFPROBE), ...full}}, macDeps), /pin\.json does not match the expected external pins/);
    }
  }
});

// ── 2단계 교차 검수 GB1 · B2 · GB3: macOS 불변 잠금 도우미(shortform-maclock) 동봉 · 서명 · 권한 ──
const MACLOCK = Buffer.from('\xcf\xfa\xed\xfe synthetic shortform-maclock', 'latin1');
const NIX = process.platform !== 'win32';
function macFixture(t, arch = 'arm64') {
  const dir = fs.mkdtempSync(path.join(realTmp(), 'sf-pkg-maclock-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const root = path.join(dir, 'desktop');
  const write = (rel, data) => { fs.mkdirSync(path.dirname(path.join(root, rel)), {recursive: true}); fs.writeFileSync(path.join(root, rel), data); };
  write('src/main.cjs', "'use strict';\n");
  for (const name of ['index.html', 'launcher.mjs', 'launcher.css']) write('renderer/' + name, '/* synthetic */\n');
  write('assets/synthetic.txt', 'asset');
  write('build/shortform-ffmpeg/ffmpeg', FFMPEG);
  write('build/shortform-ffmpeg/ffprobe', FFPROBE);
  write('build/shortform-ffmpeg/LICENSE.txt', LICENSE);
  write('build/shortform-ffmpeg/pin.json', JSON.stringify({ffmpeg: sha(FFMPEG), ffprobe: sha(FFPROBE), licenses: ['LGPL'], platform: 'darwin', arch}));
  const helper = path.join(dir, 'shortform-maclock');
  fs.writeFileSync(helper, MACLOCK);
  const releaseConfig = path.join(dir, 'release.json');
  fs.writeFileSync(releaseConfig, JSON.stringify({version: 1, approved: true, releases: []}));
  const signedPins = () => ({ffmpeg: sha(FFMPEG), ffprobe: sha(FFPROBE), libs: {}, licenses: ['LGPL'], licenseFiles: {'LICENSE.txt': sha(LICENSE)}});
  const signed = [];
  const okSigner = ({name, file, arch: target}) => { assert.equal(target, arch, '서명 확인에 빌드 대상 아키텍처를 넘긴다'); signed.push([name, path.basename(file)]); return {ok: true}; };
  return {dir, root, helper, arch, signed, MAC: {mode: 'development', platform: 'darwin', arch},
    // GD1: macOS 릴리스는 Developer ID로 서명한 FFmpeg의 외부 핀을 함께 넘긴다(저장소 darwin 핀은 ad-hoc 프리뷰 핀)
    RELEASE: {mode: 'release', platform: 'darwin', arch, releaseConfig, allowMissingMotifNode: 'true', shortformFfmpegExpectedPins: signedPins()},
    deps: (extra = {}) => ({desktopRoot: root, verifyRenderer: () => {}, shortformSignedPins: signedPins, verifyMacReleaseSignature: okSigner,
      verifyMaclockBinary: fakeMacBinary(arch), verifyMacReleaseBinary: fakeMacBinary(arch), ...extra})};
}
async function afterPackInto(guard, f) {
  const appOutDir = path.join(f.dir, 'mac-' + f.arch), resources = path.join(appOutDir, 'SYNKPlatformPreview.app', 'Contents', 'Resources');
  fs.mkdirSync(resources, {recursive: true});
  const context = {appOutDir, packager: {appInfo: {productFilename: 'SYNKPlatformPreview'}}};
  await guard.afterPack(context);
  return {context, helper: path.join(resources, 'shortform-maclock', 'shortform-maclock'), dir: path.join(resources, 'shortform-maclock')};
}

test('GB1: --shortform-maclock은 macOS 플랫폼 판에서 검증 · 봉인(runtime.json shortformMaclockSha256)되고, afterPack이 직접 복사 · afterSign · verifyBuilt가 대조한다', async t => {
  assert.equal(pkg.parseOptions(['--platform=darwin', '--arch=arm64', '--shortform-maclock=/tmp/build/shortform-maclock']).shortformMaclock, '/tmp/build/shortform-maclock');
  const f = macFixture(t);
  const config = pkg.prepare('platform', {...f.MAC, shortformMaclock: f.helper}, f.deps());
  assert.equal(runtimeOf(config).shortformMaclockSha256, sha(MACLOCK));
  assert.equal(config.extraResources.some(r => /shortform-maclock/.test(String(r.from)) || /shortform-maclock/.test(String(r.to))), false, 'extraResources로 넘기지 않는다');
  const guard = pkg.guardShortformMaclock(config, f.MAC);
  assert.throws(() => guard.verifyBuilt(), /Delivered shortform maclock was never checked/);
  const out = await afterPackInto(guard, f);
  assert.deepEqual(fs.readFileSync(out.helper), MACLOCK);
  if (NIX) assert.equal(fs.statSync(out.helper).mode & 0o7777, 0o755);
  assert.equal(guard.verifyBuilt().length, 1);
  await config.afterSign(out.context);
  // 서명 단계가 도우미를 바꾸면(재서명 · 변조) afterSign · verifyBuilt가 멈춘다
  fs.appendFileSync(out.helper, 'tamper');
  await assert.rejects(config.afterSign(out.context));
  assert.throws(() => guard.verifyBuilt());
  // 개발 판은 도우미 없이도 지나가고(봉인 없음 → 가드 null), 도우미 원본이 바뀌면 afterPack이 거절한다
  const dev = pkg.prepare('platform', f.MAC, f.deps());
  assert.equal(runtimeOf(dev).shortformMaclockSha256, undefined);
  assert.equal(pkg.guardShortformMaclock(dev, f.MAC), null);
  const c2 = pkg.prepare('platform', {...f.MAC, shortformMaclock: f.helper}, f.deps());
  const g2 = pkg.guardShortformMaclock(c2, f.MAC);
  fs.appendFileSync(f.helper, 'changed');
  await assert.rejects(afterPackInto(g2, {...f, dir: path.join(f.dir, 'second')}), /changed after it was built/);
});

test('GB1: 링크 · 빈 파일 · 없는 도우미와 macOS가 아닌 판의 --shortform-maclock은 거절하고, macOS 릴리스는 도우미 없이 멈춘다(prepare · guard 모두 fail-closed)', async t => {
  const f = macFixture(t);
  assert.throws(() => pkg.resolveShortformMaclockBinary(path.join(f.dir, 'missing')), /helper is missing/);
  const empty = path.join(f.dir, 'empty'); fs.writeFileSync(empty, '');
  assert.throws(() => pkg.resolveShortformMaclockBinary(empty), /helper is empty/);
  const link = path.join(f.dir, 'link');
  let linked = false; try { fs.symlinkSync(f.helper, link); linked = true; } catch { /* 링크를 못 만드는 PC */ }
  if (linked) assert.throws(() => pkg.resolveShortformMaclockBinary(link), /regular file \(not a link\)/);
  assert.throws(() => pkg.resolveShortformMaclockBinary(f.dir), /regular file/);
  const win = fixture(t);
  assert.throws(() => pkg.prepare('platform', {...DEV, shortformMaclock: f.helper}, deps(win.root)), /supports macOS platform builds only/);
  // 릴리스 macOS 판은 --shortform-maclock 없이 prepare()에서 멈춘다
  assert.throws(() => pkg.prepare('platform', f.RELEASE, f.deps()), /Release macOS builds must bundle a verified shortform-maclock helper \(--shortform-maclock=<file>\)/);
  // 도우미를 주면 통과하고 봉인한다
  const rel = pkg.prepare('platform', {...f.RELEASE, shortformMaclock: f.helper}, f.deps());
  assert.equal(runtimeOf(rel).shortformMaclockSha256, sha(MACLOCK));
  assert.ok(pkg.guardShortformMaclock(rel, f.RELEASE));
  // 개발 판으로 만든 구성을 릴리스 가드에 넘겨도(봉인 없음) fail-closed
  const dev = pkg.prepare('platform', f.MAC, f.deps());
  const runtimeFile = path.join(dev.directories.app, 'runtime.json');
  fs.writeFileSync(runtimeFile, JSON.stringify({...runtimeOf(dev), mode: 'release'}));
  assert.throws(() => pkg.guardShortformMaclock(dev, f.RELEASE), /Release macOS builds must bundle a verified shortform-maclock helper \(runtime\.json has no shortformMaclockSha256\)\./);
  // 봉인값을 고쳐 쓰거나 다른 대상 가드에 넘기면 거절
  fs.writeFileSync(path.join(rel.directories.app, 'runtime.json'), JSON.stringify({...runtimeOf(rel), shortformMaclockSha256: 'a'.repeat(64)}));
  assert.throws(() => pkg.guardShortformMaclock(rel, f.RELEASE), /does not match the verified helper/);
  fs.writeFileSync(path.join(rel.directories.app, 'runtime.json'), JSON.stringify({...runtimeOf(rel), shortformMaclockSha256: sha(MACLOCK)}));
  assert.throws(() => pkg.guardShortformMaclock(rel, {...f.RELEASE, platform: 'win32', arch: 'x64'}), /macOS platform build only/);
  // main()이 maclock 가드를 걸고 빌드 뒤 다시 대조한다
  const src = fs.readFileSync(path.join(__dirname, '..', 'tools', 'package.cjs'), 'utf8');
  assert.match(src, /const maclockGuard=guardShortformMaclock\(config,options\);/);
  assert.match(src, /if\(maclockGuard\)maclockGuard\.verifyBuilt\(\);/);
});

test('B2: macOS 릴리스는 다시 서명하지 않는 ffmpeg · ffprobe · shortform-maclock이 Developer ID + Hardened Runtime으로 서명돼야 싣고, 확인 수단이 없는 OS는 기본 검증기가 멈춘다', t => {
  const f = macFixture(t);
  pkg.prepare('platform', {...f.RELEASE, shortformMaclock: f.helper}, f.deps());
  assert.deepEqual(f.signed, [['ffmpeg', 'ffmpeg'], ['ffprobe', 'ffprobe'], ['shortform-maclock', 'shortform-maclock']]);
  assert.equal(f.signed.length, 3, '개발 판은 서명을 보지 않는다(아래)');
  f.signed.length = 0;
  pkg.prepare('platform', {...f.MAC, shortformMaclock: f.helper}, f.deps());
  assert.deepEqual(f.signed, []);
  for (const [bad, re] of [
    [({name}) => (name === 'shortform-maclock' ? {ok: false, reason: 'ad-hoc signature'} : {ok: true}), /signed shortform-maclock \(ad-hoc signature\)/],
    [({name}) => name !== 'ffprobe', /signed ffprobe/],
    [() => { throw new Error('codesign failed'); }, /signed ffmpeg: codesign failed/],
    [() => undefined, /signed ffmpeg/],
  ]) assert.throws(() => pkg.prepare('platform', {...f.RELEASE, shortformMaclock: f.helper}, f.deps({verifyMacReleaseSignature: bad})), re);
  assert.throws(() => pkg.verifyMacReleaseBinaries({shortformFfmpeg: null, shortformMaclock: {binaryPath: f.helper}, platform: 'darwin', verify: null}), /need a signature verifier/);
  assert.equal(pkg.verifyMacReleaseBinaries({shortformFfmpeg: null, shortformMaclock: {binaryPath: f.helper}, platform: 'darwin', verify: () => true}), 1);
  if (process.platform !== 'darwin') {
    assert.throws(() => pkg.defaultVerifyMacReleaseSignature({name: 'shortform-maclock', file: f.helper, arch: 'arm64'}), /Cannot verify Developer ID \+ Hardened Runtime signatures/);
    // 주입하지 않은 릴리스 판은 이 PC에서 만들 수 없다(fail-closed)
    const {verifyMacReleaseSignature: _drop, ...noSigner} = f.deps();
    assert.throws(() => pkg.prepare('platform', {...f.RELEASE, shortformMaclock: f.helper}, noSigner), /Release macOS builds require Developer ID \+ Hardened Runtime signed ffmpeg: Cannot verify/);
  } else {
    // GC3 · C6: macOS 호스트에서는 실제 codesign으로 무서명 합성 파일을 실행 검증해 거절한다
    const r = pkg.defaultVerifyMacReleaseSignature({name: 'shortform-maclock', file: f.helper, arch: 'arm64'});
    assert.equal(r.ok, false, JSON.stringify(r));
  }
});

test('GD2: 기본 서명 검증기는 codesign --verify --strict를 먼저 통과해야 하고, ad-hoc · leaf가 Developer ID가 아닌 서명 · Hardened Runtime 없음 · 보안 타임스탬프 없음을 거절한다', () => {
  const GOOD = ['Executable=/x/ffmpeg', 'Identifier=ffmpeg', 'Format=Mach-O thin (arm64)', 'CodeDirectory v=20500 size=1234 flags=0x10000(runtime) hashes=30+7 location=embedded',
    'Signature size=9000', 'Authority=Developer ID Application: SYNK Inc. (ABCDE12345)', 'Authority=Developer ID Certification Authority', 'Authority=Apple Root CA',
    'Timestamp=Dec 9, 2026 at 10:00:00 AM', 'TeamIdentifier=ABCDE12345'].join('\n');
  const REQ = require('../tools/shortform-ffmpeg-runtime.cjs').DEVELOPER_ID_REQUIREMENT;
  const run = ({verify = 0, show = 0, text = GOOD, arch = 'arm64'} = {}) => {
    const calls = [];
    const spawnImpl = (exe, args) => { calls.push([exe, ...args]); return args[0] === '--verify' ? {status: verify, stdout: '', stderr: ''} : {status: show, stdout: '', stderr: text}; };
    return {r: pkg.defaultVerifyMacReleaseSignature({file: '/x/ffmpeg', arch}, {spawnImpl, platform: 'darwin'}), calls};
  };
  const ok = run();
  assert.deepEqual(ok.r, {ok: true});
  assert.deepEqual(ok.calls, [['/usr/bin/codesign', '--verify', '--strict', '--verbose=2', '-R=' + REQ, '/x/ffmpeg'], ['/usr/bin/codesign', '-dvv', '--architecture', 'arm64', '/x/ffmpeg']], '검증이 먼저, 표시가 다음');
  // GE1: Apple TN3127의 Developer ID 요구사항(Apple 뿌리 · 중간 6.2.6 · leaf 6.1.13)을 실제 검증에 붙인다. 이름만 같은 사내 인증서는 사슬에서도 걸린다
  assert.match(REQ, /^anchor apple generic and certificate 1\[field\.1\.2\.840\.113635\.100\.6\.2\.6\] exists and certificate leaf\[field\.1\.2\.840\.113635\.100\.6\.1\.13\] exists$/);
  for (const broken of [GOOD.replace('Authority=Developer ID Certification Authority\n', ''), GOOD.replace('Authority=Apple Root CA', 'Authority=SYNK Internal Root'), GOOD.replace('Authority=Developer ID Certification Authority\n', 'Authority=Developer ID Certification Authority (copy)\n')]) {
    assert.deepEqual(run({text: broken}).r, {ok: false, reason: 'incomplete Apple Developer ID certificate chain'});
  }
  // E1: 대상 아키텍처 단일 Mach-O에 내장된 서명만 받는다(다른 슬라이스 · 유니버설 · xattr에만 있는 서명 거절)
  assert.deepEqual(run({arch: 'x64', text: GOOD.replace('(arm64)', '(x86_64)')}).r, {ok: true});
  for (const [text, arch] of [[GOOD, 'x64'], [GOOD.replace('Mach-O thin (arm64)', 'Mach-O universal (x86_64 arm64)'), 'arm64'], [GOOD.replace('Mach-O thin (arm64)', 'generic'), 'arm64'], [GOOD.replace('location=embedded', 'location=xattr'), 'arm64']]) {
    assert.match(run({text, arch}).r.reason, /not an embedded (?:arm64|x86_64) Mach-O signature/);
  }
  assert.throws(() => pkg.defaultVerifyMacReleaseSignature({file: '/x/ffmpeg'}, {platform: 'darwin', spawnImpl: () => ({status: 0})}), /needs the build target arch/);
  // ① 실제 바이트 · 서명 체인 검증 실패면 -dvv를 보지도 않고 거절한다
  const bad = run({verify: 1});
  assert.deepEqual(bad.r, {ok: false, reason: 'codesign verify failed'});
  assert.equal(bad.calls.length, 1);
  assert.deepEqual(run({show: 1}).r, {ok: false, reason: 'codesign failed'});
  // ② ad-hoc · leaf 인증서 · runtime 플래그 · 타임스탬프
  assert.deepEqual(run({text: GOOD.replace('Signature size=9000', 'Signature=adhoc')}).r, {ok: false, reason: 'ad-hoc signature'});
  // 첫 Authority(leaf)가 정식 인증서여야 한다
  const leafNotDevId = GOOD.replace('Authority=Developer ID Application: SYNK Inc. (ABCDE12345)\n', 'Authority=Apple Development: someone (XYZ)\nAuthority=Developer ID Application: SYNK Inc. (ABCDE12345)\n');
  assert.deepEqual(run({text: leafNotDevId}).r, {ok: false, reason: 'not signed with a Developer ID Application certificate'}, '첫 Authority(leaf)만 본다');
  assert.deepEqual(run({text: GOOD.replace(/^Authority=.*\n/gm, '')}).r, {ok: false, reason: 'not signed with a Developer ID Application certificate'});
  assert.deepEqual(run({text: GOOD.replace('flags=0x10000(runtime)', 'flags=0x0(none)')}).r, {ok: false, reason: 'Hardened Runtime flag missing'});
  assert.deepEqual(run({text: GOOD.replace('flags=0x10000(runtime)', 'flags=0x10000(runtimex)')}).r, {ok: false, reason: 'Hardened Runtime flag missing'});
  assert.deepEqual(run({text: GOOD.replace(/^Timestamp=.*$/m, 'Signed Time=Dec 9, 2026 at 10:00:00 AM')}).r, {ok: false, reason: 'secure timestamp missing'}, '로컬 Signed Time은 보안 타임스탬프가 아니다');
  assert.deepEqual(run({text: GOOD.replace(/^Timestamp=.*$/m, 'Timestamp=none').replace('Timestamp=none', '')}).r, {ok: false, reason: 'secure timestamp missing'});
  // 비-macOS 호스트는 확인할 수단이 없어 멈춘다
  assert.throws(() => pkg.defaultVerifyMacReleaseSignature({file: '/x/ffmpeg', arch: 'arm64'}, {platform: 'linux', spawnImpl: () => ({status: 0})}), /Cannot verify Developer ID/);
});

test('GB3: 패키지 단계의 숏폼 바이너리 대조는 0o7777 전체를 보아 setuid · setgid · sticky · 그룹/타인 쓰기를 거절한다', {skip: !NIX ? 'POSIX 권한 비트가 없는 Windows' : false}, async t => {
  const f = macFixture(t);
  const config = pkg.prepare('platform', {...f.MAC, shortformMaclock: f.helper}, f.deps());
  const ffGuard = pkg.guardShortformFfmpeg(config, f.MAC);
  const mlGuard = pkg.guardShortformMaclock(config, f.MAC);
  // C5: electron-builder처럼 등록된 설정의 afterPack · afterSign 사슬을 그대로 부른다(두 가드가 모두 걸린다)
  const out = await afterPackInto({afterPack: ctx => config.afterPack(ctx)}, f);
  await config.afterSign(out.context);
  assert.equal(ffGuard.verifyBuilt().length, 1);
  assert.equal(mlGuard.verifyBuilt().length, 1);
  const resourcesDir = path.dirname(out.dir);
  const ffDir = path.join(resourcesDir, 'shortform-ffmpeg');
  const pins = {resourcesDir, platform: 'darwin', ffmpegSha256: sha(FFMPEG), ffprobeSha256: sha(FFPROBE), licenseFiles: {'LICENSE.txt': sha(LICENSE)}, libs: {}};
  assert.ok(pkg.verifyDeliveredShortformFfmpeg(pins));
  for (const [name, file] of [['ffmpeg', path.join(ffDir, 'ffmpeg')], ['ffprobe', path.join(ffDir, 'ffprobe')]]) assert.equal(fs.statSync(file).mode & 0o7777, 0o755, name);
  assert.equal(fs.statSync(ffDir).mode & 0o7777, 0o755, 'GD5: shortform-ffmpeg 폴더도 0o755로 만든다');
  for (const mode of [0o4755, 0o2755, 0o1755, 0o775, 0o757, 0o644]) {
    for (const name of ['ffmpeg', 'ffprobe']) {
      const file = path.join(ffDir, name);
      fs.chmodSync(file, mode);
      assert.throws(() => pkg.verifyDeliveredShortformFfmpeg(pins), undefined, name + ' ' + mode.toString(8));
      await assert.rejects(config.afterSign(out.context), undefined, 'afterSign ' + name + ' ' + mode.toString(8));
      fs.chmodSync(file, 0o755);
    }
    fs.chmodSync(out.helper, mode);
    assert.throws(() => mlGuard.verifyBuilt(), undefined, 'maclock ' + mode.toString(8));
    fs.chmodSync(out.helper, 0o755);
  }
  // GD5 · GC8: 두 폴더 모두 정확히 0o755여야 한다(그룹 쓰기 0o775 · 특수 비트 거절)
  for (const mode of [0o775, 0o757, 0o1755, 0o2755, 0o700]) {
    fs.chmodSync(ffDir, mode);
    assert.throws(() => pkg.verifyDeliveredShortformFfmpeg(pins), /directory must be mode 0755/, 'shortform-ffmpeg 폴더 ' + mode.toString(8));
    fs.chmodSync(ffDir, 0o755);
    fs.chmodSync(out.dir, mode);
    assert.throws(() => mlGuard.verifyBuilt(), undefined, 'shortform-maclock 폴더 ' + mode.toString(8));
    fs.chmodSync(out.dir, 0o755);
  }
  assert.ok(pkg.verifyDeliveredShortformFfmpeg(pins));
  await config.afterSign(out.context);
  assert.equal(mlGuard.verifyBuilt().length, 1);
});

// ── 2단계 3회차(GD1 · GD3 · GD5 · GD6 · GD7 · D3 · D6) 회귀 ──
const OTOOL_OK = file => file + ':\n\t/usr/lib/libSystem.B.dylib (compatibility version 1.0.0, current version 1345.0.0)\n';
function binRunner({lipo = 'arm64', otool = OTOOL_OK} = {}) {
  const calls = [];
  const run = (exe, args) => {
    calls.push([exe, ...args]);
    if (exe === '/usr/bin/lipo') return lipo + '\n';
    if (exe === '/usr/bin/otool') return typeof otool === 'function' ? otool(args[1]) : otool;
    throw new Error('unexpected ' + exe);
  };
  return {run, calls};
}

test('GD3: resolveShortformMaclockBinary는 대상 아키텍처 단일 슬라이스(lipo)와 libSystem만 링크(otool)를 확인하고, prepare()가 대상 arch를 넘긴다', t => {
  const f = macFixture(t);
  const ok = binRunner();
  assert.deepEqual(pkg.resolveShortformMaclockBinary(f.helper, {arch: 'arm64', verifyBinaryImpl: ok.run}), {binaryPath: f.helper, sha256: sha(MACLOCK)});
  assert.deepEqual(ok.calls, [['/usr/bin/lipo', '-archs', f.helper], ['/usr/bin/otool', '-L', f.helper]]);
  assert.ok(pkg.resolveShortformMaclockBinary(f.helper, {arch: 'x64', verifyBinaryImpl: binRunner({lipo: 'x86_64'}).run}));
  for (const [opts, re] of [
    [{lipo: 'x86_64'}, /single arm64 slice \(got x86_64\)/],
    [{lipo: 'arm64 x86_64'}, /single arm64 slice/],
    [{lipo: ''}, /single arm64 slice \(got none\)/],
    [{otool: file => OTOOL_OK(file) + '\t/usr/local/lib/libfoo.dylib (compatibility version 1.0.0)\n'}, /link only \/usr\/lib\/libSystem\.B\.dylib: \/usr\/local\/lib\/libfoo\.dylib/],
    [{otool: file => OTOOL_OK(file) + '\t/usr/lib/libc++.1.dylib (compatibility version 1.0.0)\n'}, /libc\+\+\.1\.dylib/],
    [{otool: file => file + ':\n'}, /link only \/usr\/lib\/libSystem\.B\.dylib/],
  ]) assert.throws(() => pkg.resolveShortformMaclockBinary(f.helper, {arch: 'arm64', verifyBinaryImpl: binRunner(opts).run}), re, JSON.stringify(opts.lipo ?? 'otool'));
  assert.throws(() => pkg.resolveShortformMaclockBinary(f.helper, {arch: 'ia32', verifyBinaryImpl: ok.run}), /arm64 and x64 only/);
  // prepare(): 대상 arch를 넘겨 확인한다(x64 판에 arm64 도우미면 멈춘다)
  const seen = binRunner();
  pkg.prepare('platform', {...f.MAC, shortformMaclock: f.helper}, f.deps({verifyMaclockBinary: seen.run}));
  assert.equal(seen.calls.length, 2);
  const x64 = macFixture(t, 'x64');
  assert.throws(() => pkg.prepare('platform', {...x64.MAC, shortformMaclock: x64.helper}, x64.deps({verifyMaclockBinary: binRunner({lipo: 'arm64'}).run})), /single x86_64 slice \(got arm64\)/);
  // main(): macOS 호스트가 그 아키텍처를 실행할 수 있으면 빌드 전에 도우미를 실제로 실증한다
  const src = fs.readFileSync(path.join(__dirname, '..', 'tools', 'package.cjs'), 'utf8');
  const main = src.slice(src.indexOf('async function main('));
  assert.match(main, /if\(maclockGuard&&process\.platform==='darwin'\)\{[\s\S]*?rt\.canExecuteMaclockArch\(process\.arch,options\.arch\)\)await rt\.smokeTestShortformMaclock\(source\.binaryPath,\{sha256:source\.sha256\}\);/);
  const iSmoke = main.indexOf('smokeTestShortformMaclock'), iBuild = main.indexOf('await build(');
  assert.ok(iSmoke >= 0 && iBuild >= 0 && iSmoke < iBuild, '빌드 전에 실증한다');
});

test('GD6: verifyPackagedMacDmg는 DMG를 읽기 전용으로 마운트해 .app 안 shortform-ffmpeg · shortform-maclock · app.asar runtime.json을 대조하고 늘 떼어 낸다', async t => {
  const f = macFixture(t);
  const config = pkg.prepare('platform', {...f.RELEASE, shortformMaclock: f.helper}, f.deps());
  const ffmpegGuard = pkg.guardShortformFfmpeg(config, f.RELEASE), maclockGuard = pkg.guardShortformMaclock(config, f.RELEASE);
  const out = await afterPackInto({afterPack: ctx => config.afterPack(ctx)}, f);
  const app = path.dirname(path.dirname(path.dirname(out.dir)));
  const resources = path.join(app, 'Contents', 'Resources');
  const runtimeText = fs.readFileSync(path.join(config.directories.app, 'runtime.json'), 'utf8');
  // 합성 app.asar: runtime.json 원문을 그대로 담는다(읽기 함수를 주입한다)
  fs.writeFileSync(path.join(resources, 'app.asar'), runtimeText);
  const mountRoot = path.join(f.dir, 'mounts'); fs.mkdirSync(mountRoot);
  const dmg = path.join(f.dir, 'SYNK-Platform-Preview-mac-arm64.dmg'); fs.writeFileSync(dmg, 'dmg');
  const log = [];
  const hdiutilImpl = args => {
    log.push(args[0]);
    if (args[0] === 'attach') {
      assert.deepEqual(args.slice(0, 5), ['attach', '-readonly', '-nobrowse', '-noautoopen', '-mountpoint']);
      assert.equal(args[6], dmg);
      fs.cpSync(app, path.join(args[5], path.basename(app)), {recursive: true});
    } else if (args[0] === 'detach') fs.rmSync(path.join(args[1], path.basename(app)), {recursive: true, force: true});
    return '';
  };
  const verifyRuntimeImpl = ({asarPath}) => JSON.parse(fs.readFileSync(asarPath, 'utf8'));
  const builtAsarSha256 = sha(Buffer.from(runtimeText));
  const check = (extra = {}) => pkg.verifyPackagedMacDmg({artifacts: [dmg, path.join(f.dir, 'x.zip')], config, options: f.RELEASE, ffmpegGuard, maclockGuard, builtAsarSha256, hdiutilImpl, verifyRuntimeImpl, mountRoot, ...extra});
  assert.deepEqual(await check(), [dmg]);
  assert.deepEqual(log, ['attach', 'detach']);
  assert.deepEqual(fs.readdirSync(mountRoot), [], '마운트 자리를 치웠다');
  // 변조 · 누락은 멈추고, 그래도 늘 떼어 낸다
  const tamper = async (mutate, restore, re) => {
    mutate(); log.length = 0;
    await assert.rejects(check(), re);
    assert.deepEqual(log, ['attach', 'detach'], String(re));
    restore();
  };
  const ffmpeg = path.join(resources, 'shortform-ffmpeg', 'ffmpeg'), helper = path.join(resources, 'shortform-maclock', 'shortform-maclock');
  await tamper(() => fs.appendFileSync(ffmpeg, 'x'), () => fs.writeFileSync(ffmpeg, FFMPEG), /does not match runtime\.json/);
  await tamper(() => fs.appendFileSync(helper, 'x'), () => fs.writeFileSync(helper, MACLOCK), /does not match runtime\.json/);
  await tamper(() => fs.rmSync(path.join(resources, 'shortform-maclock'), {recursive: true}), () => { fs.mkdirSync(path.join(resources, 'shortform-maclock')); fs.writeFileSync(helper, MACLOCK, {mode: 0o755}); if (NIX) { fs.chmodSync(helper, 0o755); fs.chmodSync(path.dirname(helper), 0o755); } }, /maclock directory is missing/);
  await tamper(() => fs.writeFileSync(path.join(resources, 'app.asar'), JSON.stringify({...JSON.parse(runtimeText), shortformMaclockSha256: 'a'.repeat(64)})), () => fs.writeFileSync(path.join(resources, 'app.asar'), runtimeText), /app\.asar runtime\.json differs/);
  await tamper(() => fs.rmSync(path.join(resources, 'app.asar')), () => fs.writeFileSync(path.join(resources, 'app.asar'), runtimeText), /app\.asar runtime\.json is missing/);
  assert.deepEqual(await check(), [dmg]);
  // GE7: runtime.json 내용이 같아도 app.asar 전체 바이트가 이 빌드의 것과 다르면(옛 src/main.cjs가 든 판) 멈춘다
  await tamper(() => fs.writeFileSync(path.join(resources, 'app.asar'), runtimeText + '\n \n'), () => fs.writeFileSync(path.join(resources, 'app.asar'), runtimeText), /app\.asar differs from the app\.asar of this build/);
  await assert.rejects(check({builtAsarSha256: null}), /SHA-256 of the built app\.asar is required/);
  // E4: Contents · Contents/Resources가 링크면 DMG 밖의 파일을 검사하지 않고 멈춘다
  {
    const outside = path.join(f.dir, 'outside-contents');
    const linkedAttach = args => {
      const r = hdiutilImpl(args);
      if (args[0] === 'attach') {
        const contents = path.join(args[5], path.basename(app), 'Contents');
        fs.rmSync(outside, {recursive: true, force: true});
        fs.cpSync(contents, outside, {recursive: true});
        fs.rmSync(contents, {recursive: true});
        fs.symlinkSync(outside, contents, process.platform === 'win32' ? 'junction' : 'dir');
      }
      return r;
    };
    log.length = 0;
    await assert.rejects(check({hdiutilImpl: linkedAttach}), /contains a link/);
    assert.deepEqual(log, ['attach', 'detach']);
    assert.ok(fs.existsSync(path.join(outside, 'Resources', 'app.asar')), '링크 너머는 건드리지 않는다');
  }
  // E4: 정식 플랫폼 판은 가드를 넘기지 않아도 FFmpeg · 도우미가 모두 봉인돼 있어야 한다
  const runtimeFile = path.join(config.directories.app, 'runtime.json');
  for (const [key, re] of [['shortformFfmpeg', /must bundle the verified shortform FFmpeg/], ['shortformMaclockSha256', /must bundle a verified shortform-maclock helper/]]) {
    const less = JSON.parse(runtimeText); delete less[key];
    fs.writeFileSync(runtimeFile, JSON.stringify(less));
    await assert.rejects(check({ffmpegGuard: null, maclockGuard: null}), re);
  }
  // E4: 싣지 않은 판(개발 · 하위 앱)의 DMG에는 두 폴더가 없어야 한다
  const bare = JSON.parse(runtimeText); delete bare.shortformFfmpeg; delete bare.shortformMaclockSha256;
  fs.writeFileSync(runtimeFile, JSON.stringify(bare));
  fs.writeFileSync(path.join(resources, 'app.asar'), JSON.stringify(bare));
  const bareCheck = () => check({options: f.MAC, ffmpegGuard: null, maclockGuard: null, builtAsarSha256: sha(Buffer.from(JSON.stringify(bare)))});
  await assert.rejects(bareCheck(), /unverified shortform-ffmpeg directory/);
  fs.rmSync(path.join(resources, 'shortform-ffmpeg'), {recursive: true});
  await assert.rejects(bareCheck(), /unverified shortform-maclock directory/);
  fs.rmSync(path.join(resources, 'shortform-maclock'), {recursive: true});
  assert.deepEqual(await bareCheck(), [dmg]);
  // macOS가 아니면 아무것도 하지 않는다. .app 폴더만 만드는 빌드(--dir=true)는 DMG가 없어도 된다
  assert.deepEqual(await pkg.verifyPackagedMacDmg({artifacts: [dmg], config, options: {...f.RELEASE, platform: 'win32'}, hdiutilImpl: () => { throw new Error('no'); }}), []);
  assert.deepEqual(await pkg.verifyPackagedMacDmg({artifacts: [], config, options: {...f.RELEASE, dir: 'true'}, hdiutilImpl: () => { throw new Error('no'); }}), []);
  // GE6: 설치본 빌드 결과에 ZIP만 있고 DMG가 없으면 검사한 것처럼 지나가지 않는다
  for (const artifacts of [[path.join(f.dir, 'x.zip')], [], undefined]) {
    for (const options of [f.RELEASE, f.MAC]) await assert.rejects(pkg.verifyPackagedMacDmg({artifacts, config, options, builtAsarSha256, hdiutilImpl: () => { throw new Error('no'); }}), /Missing macOS DMG artifact/);
  }
  // main()은 macOS 빌드 직후 이 대조를 건다
  const src = fs.readFileSync(path.join(__dirname, '..', 'tools', 'package.cjs'), 'utf8');
  assert.match(src.slice(src.indexOf('async function main(')), /if\(options\.platform==='darwin'\)await verifyPackagedMacDmg\(\{artifacts,config,options,ffmpegGuard,maclockGuard,builtAsarSha256:options\.dir==='true'\?null:asarGuard\.sha256\(\)\}\);/);
});

test('GE7: guardBuiltAsar는 포장 직후 · 서명 뒤의 app.asar SHA-256을 기억하고, 서명 중 바뀌었거나 기록이 없으면 멈춘다', async t => {
  const f = macFixture(t);
  const appOutDir = path.join(f.dir, 'mac-arm64'), resources = path.join(appOutDir, 'SYNKPlatformPreview.app', 'Contents', 'Resources');
  fs.mkdirSync(resources, {recursive: true});
  fs.writeFileSync(path.join(resources, 'app.asar'), 'asar bytes');
  const context = {appOutDir, packager: {appInfo: {productFilename: 'SYNKPlatformPreview'}}};
  const order = [], config = {afterPack: async () => order.push('pack'), afterSign: async () => order.push('sign')};
  const guard = pkg.guardBuiltAsar(config, f.MAC);
  assert.throws(() => guard.sha256(), /never recorded/);
  await config.afterPack(context);
  await config.afterSign(context);
  assert.deepEqual(order, ['pack', 'sign'], '앞선 훅도 그대로 부른다');
  assert.equal(guard.sha256(), sha(Buffer.from('asar bytes')));
  fs.appendFileSync(path.join(resources, 'app.asar'), 'x');
  await assert.rejects(config.afterSign(context), /changed while the app was signed/);
});

test('GE2: macOS 판의 외부 핀 파일로 준비 폴더 자신의 pin.json(같은 경로 · 링크 · 하드 링크)을 주면 자기 증명이라 거절한다', t => {
  const f = macFixture(t);
  const own = path.join(f.root, 'build', 'shortform-ffmpeg', 'pin.json');
  const full = {ffmpeg: sha(FFMPEG), ffprobe: sha(FFPROBE), libs: {}, licenses: ['LGPL'], licenseFiles: {'LICENSE.txt': sha(LICENSE)}};
  fs.writeFileSync(own, JSON.stringify({...full, platform: 'darwin', arch: 'arm64'}));
  const {shortformFfmpegExpectedPins: _drop, ...REL} = f.RELEASE;
  const go = pins => pkg.prepare('platform', {...REL, shortformMaclock: f.helper, shortformFfmpegPins: pins}, f.deps());
  const aliases = [own, path.join(f.root, 'build', 'x', '..', 'shortform-ffmpeg', 'pin.json')];
  const hard = path.join(f.dir, 'hard-pin.json');
  try { fs.linkSync(own, hard); aliases.push(hard); } catch { /* 하드 링크를 못 만드는 볼륨 */ }
  const viaDir = path.join(f.dir, 'via');
  try { fs.symlinkSync(path.dirname(own), viaDir, process.platform === 'win32' ? 'junction' : 'dir'); aliases.push(path.join(viaDir, 'pin.json')); } catch { /* 링크를 못 만드는 PC */ }
  for (const pins of aliases) assert.throws(() => go(pins), /must not be the staged pin\.json itself/, pins);
  // 따로 둔 외부 핀 파일은 받는다
  const external = path.join(f.dir, 'release-pins.json');
  fs.writeFileSync(external, JSON.stringify(full));
  assert.equal(runtimeOf(go(external)).shortformFfmpeg.ffmpegSha256, sha(FFMPEG));
});

test('GE3: macOS 릴리스 외부 핀은 libs · licenses · licenseFiles까지 모두 있어야 하고 하나라도 다르면 멈춘다', t => {
  const f = macFixture(t);
  const full = f.RELEASE.shortformFfmpegExpectedPins;
  const go = pins => pkg.prepare('platform', {...f.RELEASE, shortformMaclock: f.helper, shortformFfmpegExpectedPins: pins}, f.deps());
  assert.ok(go(full));
  for (const bad of [{libs: undefined}, {licenses: undefined}, {licenses: []}, {licenseFiles: undefined}, {licenseFiles: {}}, {libs: []}]) assert.throws(() => go({...full, ...bad}), /must list libs, licenses and licenseFiles/, JSON.stringify(bad));
  assert.throws(() => go([full, {ffmpeg: full.ffmpeg, ffprobe: full.ffprobe}]), /must list libs, licenses and licenseFiles/, '여러 핀 가운데 하나라도 빠지면 거절');
  assert.throws(() => go({...full, licenses: ['LGPL', 'OpenH264']}), /licenses do not match/);
  // 서명된 실행 파일은 그대로 두고 라이선스 원문만 빈 파일로 바꾼 준비본
  fs.writeFileSync(path.join(f.root, 'build', 'shortform-ffmpeg', 'LICENSE.txt'), '');
  assert.throws(() => go(full), /license files do not match the expected external pins/);
});

test('GE4 · GE5 · E1: macOS 판은 ffmpeg · ffprobe · 동봉 dylib 모두 대상 아키텍처 단일 슬라이스이고 동봉하지 않은 라이브러리를 참조하지 않아야 한다(릴리스는 확인할 수단이 없으면 멈춘다)', t => {
  const f = macFixture(t);
  const ffDir = path.join(f.root, 'build', 'shortform-ffmpeg'), LIB = Buffer.from('synthetic dylib');
  fs.writeFileSync(path.join(ffDir, 'libavcodec.61.dylib'), LIB);
  const libs = {'libavcodec.61.dylib': sha(LIB)};
  fs.writeFileSync(path.join(ffDir, 'pin.json'), JSON.stringify({ffmpeg: sha(FFMPEG), ffprobe: sha(FFPROBE), licenses: ['LGPL'], platform: 'darwin', arch: 'arm64', libs}));
  const REL = {...f.RELEASE, shortformMaclock: f.helper, shortformFfmpegExpectedPins: {...f.RELEASE.shortformFfmpegExpectedPins, libs}};
  const log = [], SYS = '\t/usr/lib/libSystem.B.dylib (x)\n';
  const runner = ({lipo = {}, otool = {}} = {}) => (exe, args) => {
    const name = path.basename(args[1]);
    log.push([path.basename(exe), name]);
    return exe === '/usr/bin/lipo' ? (lipo[name] ?? 'arm64') + '\n' : args[1] + ':\n' + (otool[name] ?? SYS + '\t@rpath/libavcodec.61.dylib (x)\n');
  };
  for (const options of [REL, {...f.MAC, shortformMaclock: f.helper}]) {
    log.length = 0;
    assert.ok(pkg.prepare('platform', options, f.deps({verifyMacReleaseBinary: runner()})));
    assert.deepEqual(log, ['ffmpeg', 'ffprobe', 'libavcodec.61.dylib'].flatMap(n => [['lipo', n], ['otool', n]]), '세 파일 모두 본다');
    for (const [opts, re] of [
      [{lipo: {ffmpeg: 'x86_64'}}, /ffmpeg must be a single arm64 slice \(got x86_64\)/],
      [{lipo: {ffprobe: 'x86_64 arm64'}}, /ffprobe must be a single arm64 slice/],
      [{lipo: {'libavcodec.61.dylib': ''}}, /libavcodec\.61\.dylib must be a single arm64 slice \(got none\)/],
      [{otool: {ffmpeg: SYS + '\t/opt/homebrew/lib/libx264.dylib (x)\n'}}, /ffmpeg links libraries that are not bundled: \/opt\/homebrew\/lib\/libx264\.dylib/],
      [{otool: {ffprobe: SYS + '\t@rpath/libx264.dylib (x)\n'}}, /ffprobe links libraries that are not bundled: @rpath\/libx264\.dylib/],
      [{otool: {'libavcodec.61.dylib': SYS + '\t/System/Volumes/Data/Users/ci/libz.dylib (x)\n'}}, /libavcodec\.61\.dylib links libraries/],
      [{otool: {ffmpeg: ''}}, /ffmpeg: otool -L reported no linked libraries/],
    ]) assert.throws(() => pkg.prepare('platform', options, f.deps({verifyMacReleaseBinary: runner(opts)})), re, options.mode + ' ' + JSON.stringify(opts));
  }
  if (process.platform !== 'darwin') assert.throws(() => pkg.prepare('platform', REL, f.deps({verifyMacReleaseBinary: null})), /Cannot verify the architecture and dependencies/);
});

test('GD7: 폴더를 주지 않으면 대상별 .stage/shortform-ffmpeg/<platform>-<arch>를 공용 build/shortform-ffmpeg보다 먼저 고른다(깨진 링크도 그 자리에서 거절)', t => {
  const f = macFixture(t);
  // 공용 폴더에는 Windows 준비본이 남아 있다
  fs.writeFileSync(path.join(f.root, 'build', 'shortform-ffmpeg', 'pin.json'), JSON.stringify({ffmpeg: sha(FFMPEG), ffprobe: sha(FFPROBE), licenses: ['LGPL'], platform: 'win32', arch: 'x64'}));
  assert.throws(() => pkg.prepare('platform', f.MAC, f.deps()), /platform does not match the build target/);
  const staged = path.join(f.root, '.stage', 'shortform-ffmpeg', 'darwin-arm64');
  fs.mkdirSync(staged, {recursive: true});
  const FF2 = Buffer.from('staged darwin ffmpeg'), FP2 = Buffer.from('staged darwin ffprobe');
  fs.writeFileSync(path.join(staged, 'ffmpeg'), FF2); fs.writeFileSync(path.join(staged, 'ffprobe'), FP2); fs.writeFileSync(path.join(staged, 'LICENSE.txt'), LICENSE);
  fs.writeFileSync(path.join(staged, 'pin.json'), JSON.stringify({ffmpeg: sha(FF2), ffprobe: sha(FP2), licenses: ['LGPL'], platform: 'darwin', arch: 'arm64'}));
  assert.equal(pkg.defaultShortformFfmpegDir(f.root, 'darwin', 'arm64'), staged);
  assert.equal(pkg.defaultShortformFfmpegDir(f.root, 'darwin', 'x64'), path.join(f.root, 'build', 'shortform-ffmpeg'));
  assert.deepEqual(runtimeOf(pkg.prepare('platform', f.MAC, f.deps())).shortformFfmpeg, {ffmpegSha256: sha(FF2), ffprobeSha256: sha(FP2), licenses: ['LGPL']});
  assert.equal(pkg.resolveShortformFfmpegBundle({root: f.root, platform: 'darwin', arch: 'arm64'}).dir, staged);
  // 명시한 폴더가 우선이다(대상별 준비 폴더를 무시하고 그 폴더를 검사한다: 공용 폴더는 Windows 준비본이라 대상 불일치)
  assert.throws(() => pkg.resolveShortformFfmpegBundle({root: f.root, platform: 'darwin', arch: 'arm64', dir: path.join(f.root, 'build', 'shortform-ffmpeg')}), /platform does not match the build target/);
  // 깨진 링크는 공용 폴더로 넘어가지 않고 그 자리에서 거절한다
  fs.rmSync(staged, {recursive: true});
  let linked = false;
  try { fs.symlinkSync(path.join(f.dir, 'gone'), staged, 'dir'); linked = true; } catch { /* 링크를 못 만드는 PC */ }
  if (linked) assert.throws(() => pkg.resolveShortformFfmpegBundle({root: f.root, platform: 'darwin', arch: 'arm64'}), /must be a real directory/);
});

test('D3 · D6: compileShortformMaclock은 umask 0002로 만든 출력 폴더도 0755로 맞추고, loadShortformMaclockModule은 상대 경로를 작업 폴더 기준 절대 경로로 불러온다', {skip: !NIX ? 'POSIX 권한 비트가 없는 Windows' : false}, async t => {
  const rt = require('../tools/shortform-ffmpeg-runtime.cjs');
  const dir = fs.mkdtempSync(path.join(realTmp(), 'sf-pkg-d3-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const outDir = path.join(dir, 'maclock-out');
  const old = process.umask(0o002);
  try { fs.mkdirSync(outDir); } finally { process.umask(old); }
  fs.chmodSync(outDir, 0o775);
  assert.equal(fs.statSync(outDir).mode & 0o7777, 0o775, '그룹 쓰기 폴더에서 시작한다');
  let dirModeAtSmoke = null;
  const commandImpl = (exe, args) => {
    if (exe === 'clang') { fs.writeFileSync(args[args.indexOf('-o') + 1], MACLOCK); return ''; }
    if (exe === 'lipo') return 'arm64\n';
    if (exe === 'otool') return OTOOL_OK(args[1]);
    return '';
  };
  const r = await rt.compileShortformMaclock({sourceFile: path.join(__dirname, '..', 'src', 'native', 'shortform-maclock.c'), outDir, arch: 'arm64', commandImpl,
    smokeImpl: async bin => { dirModeAtSmoke = fs.statSync(path.dirname(bin)).mode & 0o7777; }});
  assert.equal(dirModeAtSmoke, 0o755, '실증 전에 0755');
  assert.equal(fs.statSync(r.dir).mode & 0o7777, 0o755);
  // 새로 만드는 폴더도 umask와 상관없이 0755
  const fresh = path.join(dir, 'fresh', 'maclock');
  const old2 = process.umask(0o002);
  try { await rt.compileShortformMaclock({sourceFile: path.join(__dirname, '..', 'src', 'native', 'shortform-maclock.c'), outDir: fresh, arch: 'arm64', commandImpl, smokeImpl: async () => {}}); } finally { process.umask(old2); }
  assert.equal(fs.statSync(fresh).mode & 0o7777, 0o755);
  // D6: 상대 경로 모듈
  const modDir = path.join(dir, 'mods'); fs.mkdirSync(modDir);
  fs.writeFileSync(path.join(modDir, 'fake-maclock.cjs'), "module.exports = {createMacLock: () => 'fake'};\n");
  const cwd = process.cwd();
  process.chdir(dir);
  try {
    const m = rt.loadShortformMaclockModule(path.join('mods', 'fake-maclock.cjs'));
    assert.equal(m.createMacLock(), 'fake');
  } finally { process.chdir(cwd); }
  const src = fs.readFileSync(path.join(__dirname, '..', 'tools', 'shortform-ffmpeg-runtime.cjs'), 'utf8');
  assert.match(src, /return require\(path\.resolve\(found\)\);/);
});
