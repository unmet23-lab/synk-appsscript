import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import { spawn, spawnSync } from 'node:child_process';
import vault from '../tools/복원/암호.js';
import work from '../tools/복원/작업방식.cjs';
import { md5파일, 암호문검사 } from '../tools/복원/GCS백업.mjs';
import bridge from '../tools/lib/cortex-native-bridge.cjs';
import diff from '../tools/lib/git-diff-helper-bridge.cjs';
// git-diff-helper도 같은 CORTEX 실행 파일의 git-diff-classify 명령을 사용한다.
import { native } from './_cortex-native.cjs';

const pair = () => generateKeyPairSync('rsa', { modulusLength: 2048 });
const { publicKey, privateKey } = pair();
const pub = publicKey.export({ type: 'spki', format: 'pem' });
const hash = (data, alg, format = 'hex') => createHash(alg).update(data).digest(format);
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault 시험-'));
  t.after(() => fs.rmSync(dir, { force: true, recursive: true }));
  return dir;
}

async function mode(value, run) {
  const old = process.env.SYNK_CORTEX_NATIVE;
  process.env.SYNK_CORTEX_NATIVE = value;
  try { return await run(); } finally {
    if (old === undefined) delete process.env.SYNK_CORTEX_NATIVE;
    else process.env.SYNK_CORTEX_NATIVE = old;
  }
}

test('SYNK-ENC-1 Node ↔ Rust across AES, stream and MiB boundaries', native, async t => {
  const dir = fixture(t);
  const file = path.join(dir, '가.enc'), out = path.join(dir, '복원');
  for (const size of [0, 1, 15, 16, 17, 1 << 20, (2 << 20) + 31]) {
    const data = randomBytes(size);
    for (const [from, to] of [['off', 'require'], ['require', 'off']]) {
      const stream = Readable.from([data.subarray(0, 7), data.subarray(7, 35), data.subarray(35)]);
      const e = await mode(from, () => vault.encryptStream(pub, stream, file, '묶음.tar.zst'));
      assert.equal(e.bytes, size);
      assert.equal(e.sha256, hash(data, 'sha256'));
      assert.equal(e.md5b64, hash(data, 'md5', 'base64'));
      assert.equal(e.keyId, vault.keyId(pub));
      if (from === 'require') {
        assert.equal(e.engine, 'rust');
        assert.equal(e.encryptedMd5, hash(fs.readFileSync(file), 'md5'));
      }
      if (size) assert.equal(암호문검사(file).ok, true);
      const r = await mode(to, () => vault.decryptFile(privateKey, file, out));
      if (to === 'require') assert.equal(r.engine, 'rust');
      assert.equal(r.name, '묶음.tar.zst');
      assert.equal(r.sha256, e.sha256);
      assert.deepEqual(fs.readFileSync(out), data);
    }
  }
});

test('SYNK-KEY-1 locked RSA-4096 restores on both paths, including a stand-alone kit', native, async t => {
  const dir = fixture(t);
  const password = 'local fixture only';
  const { locked, pubPem } = vault.makeKeys(password);
  assert.equal(locked.format, 'SYNK-KEY-1');
  assert.deepEqual([locked.kdf, locked.N, locked.r, locked.p], ['scrypt', 131072, 8, 1]);
  assert.throws(() => vault.unlockPrivate(locked, 'wrong'));
  const key = vault.unlockPrivate(locked, password);
  const src = randomBytes(1025);
  const file = path.join(dir, 'bundle.enc'), out = path.join(dir, 'bundle');
  await mode('require', () => vault.encryptStream(pubPem, Readable.from([src]), file, 'bundle'));
  await mode('require', () => vault.decryptFile(key, file, out));
  assert.deepEqual(fs.readFileSync(out), src);
  fs.copyFileSync(new URL('../tools/복원/암호.js', import.meta.url), path.join(dir, 'standalone.cjs'));
  const { default: standalone } = await import(pathToFileURL(path.join(dir, 'standalone.cjs')));
  await mode('auto', () => standalone.decryptFile(key, file, out));
  assert.deepEqual(fs.readFileSync(out), src);
  await assert.rejects(mode('require', () => standalone.decryptFile(key, file, out)), /REQUIRED_UNAVAILABLE/);
});

// 암호묶음.py uses Node for encryption and accepts already decrypted tar.zst
// for extraction. Check OAEP and GCM in Python when cryptography is available.
const pythonCheck = String.raw`

import sys, json, base64, io, hashlib, tarfile, subprocess, os
from contextlib import contextmanager
from pathlib import Path
try:
    import requests
except ImportError:
    from pip._vendor import requests
    sys.modules['requests'] = requests
sys.path.insert(0, str(Path('tools/복원').resolve()))
import 암호묶음 as bundle

# Python < 3.14 lacks tarfile zst modes. Use the local Node zstd codec
# for this small test archive only. The production module stays unchanged.
if sys.version_info < (3,14):
    original = tarfile.open
    def zstd(method, data):
        js = "process.stdout.write(require('zlib')."+method+"(require('fs').readFileSync(0)))"
        return subprocess.check_output(['node','-e',js],input=data)
    @contextmanager
    def archive(name=None, mode='r', fileobj=None, **opts):
        if mode == 'w|zst':
            plain = io.BytesIO()
            with original(fileobj=plain, mode='w|', **opts) as tar:
                yield tar
            fileobj.write(zstd('zstdCompressSync', plain.getvalue()))
        elif mode == 'r:zst':
            plain = io.BytesIO(zstd('zstdDecompressSync', Path(name).read_bytes()))
            with original(fileobj=plain, mode='r:') as tar:
                yield tar
        else:
            raise AssertionError(mode)
    tarfile.open = archive

root = Path(sys.argv[1])
decode = base64.b64decode
der = decode(sys.stdin.read())
try:
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import padding
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
except ModuleNotFoundError as exc:
    if exc.name != 'cryptography':
        raise

    def decrypt(path):
        js = """
        import { createPrivateKey } from 'node:crypto';
        import { readFileSync } from 'node:fs';
        import vault from './tools/복원/암호.js';
        const key = createPrivateKey({ key: readFileSync(0), type: 'pkcs8', format: 'der' });
        await vault.decryptFile(key, process.argv[1], process.argv[2]);
        """
        out = path.with_suffix('.node-decrypted')
        subprocess.run([bundle.node_path(), '--input-type=module', '-e', js, path, out],
                       input=der, check=True, env={**os.environ, 'SYNK_CORTEX_NATIVE': 'off'})
        return out.read_bytes()
else:
    key = serialization.load_der_private_key(der, password=None)

    def decrypt(path):
        magic, line, body = path.read_bytes().split(b'\n',2)
        assert magic == b'SYNK-ENC-1'
        h = json.loads(line)
        k = key.decrypt(decode(h['wrappedKey']), padding.OAEP(
            mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None))
        return AESGCM(k).decrypt(decode(h['iv']),body,None)

if sys.argv[2] == 'seal':
    out = root/'python.tar.zst.enc'
    info, _, skipped = bundle.seal([], {'시험.bin':(root/'plain').read_bytes()}, out, root/'pub.pem')
    assert not skipped
    compressed = decrypt(out)
    assert hashlib.sha256(compressed).hexdigest() == info['sha256']
    (root/'expected').write_bytes(compressed)
    os.environ['SYNK_CORTEX_NATIVE']='require'
    bundle.encrypt_file(root/'plain', root/'flow.enc', root/'pub.pem')
    assert decrypt(root/'flow.enc') == (root/'plain').read_bytes()
else:
    compressed = decrypt(root/'rust.enc')
    assert compressed == (root/'expected').read_bytes()
    (root/'rust.tar.zst').write_bytes(compressed)
    result = bundle.extract(root/'rust.tar.zst', root/'back')
    assert result['풀림'] == 1 and not result['손상']
`;

test('Python seal → Rust decrypt and Rust encrypt → Python OAEP + GCM + extract', native, async t => {
  const dir = fixture(t);
  const data = randomBytes(65539);
  fs.writeFileSync(path.join(dir, 'plain'), data);
  fs.writeFileSync(path.join(dir, 'pub.pem'), pub);
  function python(action) {
    const child = spawnSync(process.env.SYNK_복원_파이썬 || 'python',
      ['-X', 'utf8', '-B', '-c', pythonCheck, dir, action], {
        cwd: path.resolve(import.meta.dirname, '..'), windowsHide: true, encoding: 'utf8',
        env: { ...process.env, SYNK_CORTEX_NATIVE: 'off' },
        input: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
      });
    assert.ifError(child.error);
    assert.equal(child.status, 0, child.stderr);
  }
  python('seal');
  const plain = path.join(dir, 'python.tar.zst');
  await mode('require', async () => {
    await vault.decryptFile(privateKey, plain + '.enc', plain);
    assert.deepEqual(fs.readFileSync(plain), fs.readFileSync(path.join(dir, 'expected')));
    await vault.encryptStream(pub, fs.createReadStream(plain), path.join(dir, 'rust.enc'), 'rust.tar.zst');
  });
  python('extract');
  assert.deepEqual(fs.readFileSync(path.join(dir, 'back', '시험.bin')), data);
});

test('wrong key, invalid header, truncated or changed ciphertext and tag never replace existing output', native, t =>
  mode('require', async () => {
    const dir = fixture(t);
    const file = path.join(dir, 'a.enc'), out = path.join(dir, 'a');
    fs.writeFileSync(out, 'original');
    await vault.encryptStream(pub, Readable.from([randomBytes(1048627)]), file, 'a');
    const original = fs.readFileSync(file);
    await assert.rejects(vault.decryptFile(pair().privateKey, file, out));
    const end = original.indexOf(10, 11);
    const damaged = [original.subarray(0, 16), original.subarray(0, -1)];
    for (const pos of [0, end + 1, original.length - 1, ...['alg', 'keyId', 'iv', 'wrappedKey'].map(k => {
      const prefix = '"' + k + '":"';
      return original.indexOf(prefix) + prefix.length;
    })]) {
      const copy = Buffer.from(original);
      copy[pos] = copy[pos] === 65 ? 66 : 65;
      damaged.push(copy);
    }
    for (const bad of damaged) {
      fs.writeFileSync(file, bad);
      await assert.rejects(vault.decryptFile(privateKey, file, out), /VAULT_/);
      assert.equal(fs.readFileSync(out, 'utf8'), 'original');
      assert.deepEqual(fs.readdirSync(dir).filter(n => n.endsWith('.part')), []);
    }
    async function* interrupted() { yield randomBytes(3000); throw new Error('source failed'); }
    await assert.rejects(vault.encryptStream(pub, interrupted(), out, 'broken'));
    assert.equal(fs.readFileSync(out, 'utf8'), 'original');
    assert.deepEqual(fs.readdirSync(dir).filter(n => n.endsWith('.part')), []);
  }));

test('mutating native crash cannot replay encryption or decryption', native, async () => {
  for (const cmd of ['vault-encrypt', 'vault-decrypt']) {
    let retries = 0;
    await assert.rejects(bridge.runNativeCommand({
      cmd, env: { ...process.env, SYNK_CORTEX_NATIVE: 'auto' },
      spawnImpl: (_, __, opts) => spawn(process.execPath, ['-e', 'process.stdin.resume()'], opts),
      jsFallback: () => { retries++; },
    }), { code: 'CORTEX_NATIVE_MUTATING_CRASH_RECOVERY_REQUIRED' });
    assert.equal(retries, 0);
  }
});

test('GCS md5 base64, hex and SHA-256 over the exact same bytes', native, async t => {
  const file = path.join(fixture(t), 'hash');
  const data = randomBytes(3 * 1024 * 1024 + 1);
  fs.writeFileSync(file, data);
  const actual = await mode('require', async () => bridge.nativeResult(await bridge.runNativeCommand({
    cmd: 'vault-hash-md5-sha256', payload: { inPath: file },
  })));
  assert.equal(actual.engine, 'rust');
  assert.deepEqual(actual, { bytes: data.length, md5: hash(data, 'md5'),
    md5b64: hash(data, 'md5', 'base64'), sha256: hash(data, 'sha256') });
  for (const m of ['require', 'off']) assert.equal(await mode(m, () => md5파일(file)), actual.md5b64);
});

test('작업방식 batch and binary policies match JS, including word boundaries, padding and short OAuth values', native, async t => {
  const dir = fixture(t);
  const oauth = path.join(dir, '.synk-drive-unmet23');
  fs.mkdirSync(oauth);
  const short = 'OnlyTest123', padded = 'OnlyTestInternal=Separator12345==';
  fs.writeFileSync(path.join(oauth, 'drive-oauth.json'), JSON.stringify({ token: short, access_token: padded }));
  const { 모음 } = work.열쇠토큰모음(work.집자리({ SYNK_복원_집: dir }));
  const prefixes = ['AKIA', 'AIza', 'ghp_', 'gho_', 'github_pat_', 'xoxb-', 'sk-', 'sk-proj-', 'ya29.',
    '1//0', 'GOCSPX-', 'hf_', 'sbp_', 'sk-ant-', 'sk_', 'AKID'];
  const samples = prefixes.map(s => s + (s === 'AKIA' ? 'Z'.repeat(16) : 'b'.repeat(33)));
  samples.push('eyJ' + ['ab'.repeat(10), 'cd'.repeat(10), 'ef'.repeat(10)].join('.'),
    '-----BEGIN ' + 'RSA PRIVATE KEY-----');
  const texts = [...samples, ...samples.map(x => '가' + x), ...samples.map(x => 'X' + x),
    '', 'normal', 'sk-abc', 'memo==' + short, '=' + padded, 'x ' + short, 'x' + short];
  const expected = await mode('off', () => work.비밀검사(texts, 모음));
  const actual = await mode('require', () => work.비밀검사(texts, 모음));
  assert.equal(actual.engine, 'rust');
  assert.deepEqual(actual, expected);
  assert.ok(actual.slice(0, samples.length).every(r => r === 'secret-signature'));
  assert.deepEqual(actual.slice(-4), ['known-secret-value', 'known-secret-value', 'known-secret-value', null]);
  const binary = Buffer.from('\xff' + padded + '\0', 'latin1');
  const decide = () => work.판정({ 곳: 'test', 검사: '설정' }, { rel: 'x.png' },
    { 금지인가: () => false }, 모음, binary);
  assert.deepEqual(await mode('require', decide), await mode('off', decide));
  assert.equal((await mode('require', decide)).까닭, 'secret-in-binary');
});

test('작업방식 cache and exclusions preserve input order across batches', native, async t => {
  const dir = fixture(t);
  const 줄 = { 곳: 'test', 뿌리: dir, 안봄: new Set(), 고름: () => true, 필수: true };
  const 도구 = { 금지인가: () => false, textPolicy: () => null };
  // Cross the size boundary and interleave direct exclusions with token decisions.
  const content = '한'.repeat(540000);
  for (let i = 0; i < 6; i++) {
    fs.writeFileSync(path.join(dir, i + '.md'), content + (i % 2 ? 'ghp_' + 'x'.repeat(20) : ''));
  }
  fs.writeFileSync(path.join(dir, '3.log'), 'excluded');
  const select = cache => work.고르기({}, 도구, [줄], cache, 'fixture', new Set());
  const legacy = await mode('off', () => select({}));
  const current = await mode('require', () => select({}));
  assert.deepEqual(current, legacy);
  assert.equal(current.내보냄.size, 3);
  assert.equal(current.뺌.length, 3);
  assert.deepEqual(await mode('require', () => select(current.새캐시)), legacy);
});

test('stateless diff hunk ranges, mixed EOL and large binary paths', native, () => {
  const input = { largeBytes: 4096, files: [
    { path: '이름 #.txt', patch: '--- a/name\n+++ b/name\n@@ -1 +1,2 @@ section\n-a\r\n+b\n+c\r\n@@ -8 +9,0 @@\n-x\n\\ No newline at end of file\n' },
    { path: 'bin', bytes: 2 ** 32 + 1, patch: 'Binary files a/a and b/a differ\n' },
    { path: 'add', bytes: 4096, patch: '@@ -0,0 +1 @@\n+++ added\r\n' },
    { path: 'empty', bytes: 0 },
    { path: 'last', patch: '@@ -0,0 +1 @@\n+last\n\\ No newline at end of file\n' },
  ] };
  const run = value => diff.classifyGitDiff(input, { env: { ...process.env, SYNK_CORTEX_NATIVE: value } });
  const result = run('require');
  assert.equal(result.engine, 'rust');
  const legacy = run('off');
  assert.deepEqual(result, legacy);
  assert.equal(JSON.stringify(result), JSON.stringify(legacy));
  assert.equal(result.files.at(-1).eol, 'none');
  const [text, binary, add] = result.files;
  assert.deepEqual(text.hunks[1], { oldStart: 8, oldLines: 1, newStart: 9, newLines: 0 });
  assert.equal(text.eol, 'mixed');
  assert.ok(text.noNewline && binary.large && binary.binary && add.large);
  assert.equal(add.eol, 'crlf');
});
