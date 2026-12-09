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
  assert.throws(() => pkg.prepare('platform', {...DEV, platform: 'darwin', arch: 'arm64', shortformFfmpegDir: f.ffDir}, deps(f.root)), /win32-x64 only/);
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
  // 1단계는 win32만: darwin 릴리스에는 기본 핀을 대지 않는다
  assert.equal(runtimeOf(pkg.prepare('platform', {...RELEASE, platform: 'darwin', arch: 'arm64'}, deps(f.root))).shortformFfmpeg, undefined);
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
  for (const extra of [{shortformFfmpegDir: staged.ffDir}, {shortformFfmpegPins: path.join(f.dir, 'pins.json')}, {shortformFfmpegExpectedPins: {ffmpeg: sha(FFMPEG), ffprobe: sha(FFPROBE)}}]) {
    assert.throws(() => pkg.prepare('platform', {...ARM, ...extra}, deps(f.root)), /win32-x64 only/, JSON.stringify(Object.keys(extra)));
    assert.throws(() => pkg.prepare('platform', {...DEV, platform: 'darwin', arch: 'x64', ...extra}, deps(f.root)), /win32-x64 only/);
  }
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'tools', 'package.cjs'), 'utf8'), /const isShortformTarget=id==='platform'&&platform==='win32'&&arch==='x64';/);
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
