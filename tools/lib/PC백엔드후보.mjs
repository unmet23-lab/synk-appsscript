import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const root = '.github/desktop-preview/unified/';
export const PC원천 = root + 'source/';
export const PC명세 = root + 'release-input.json';
// Electron의 src에는 preload · IPC · 화면을 만드는 코드도 있다. 소유권을 확인한 계산 모듈만 등록한다.
const backend = new Set([
  'src/blake2b.cjs', 'src/native/solio-install-blake2b.wasm', 'src/native/solio-install-blake2b-LICENSE.txt',
  'src/office-capacity.cjs', // 사무실 구현 설계 6절: 본체는 CPU·메모리 수치만 계산하고, 인원 표시는 렌더러가 맡는다.
]);
const digest = b => createHash('sha256').update(b).digest('hex');
const own = (set, name) => name.startsWith(PC원천) && set.has(name.slice(PC원천.length));

export function PC백엔드경로(items) {
  return items.length > 1 && items.some(f => f.경로 === PC명세) &&
    items.every(f => f.경로 === PC명세 || own(backend, f.경로));
}

function contract(bytes) {
  const { version, releaseId, buildId, sourceHash, sourceFiles, ...settings } = JSON.parse(bytes);
  assert(settings.schemaVersion === 1 && settings.product === 'platform' && settings.channel === 'preview');
  assert(/^\d+\.\d+\.\d+$/.test(version) && releaseId === 'platform-preview-' + version);
  assert(/^\d{8}\.\d+$/.test(buildId) && /^[0-9a-f]{64}$/.test(sourceHash));
  assert(Array.isArray(sourceFiles) && sourceFiles.length);
  const files = new Map();
  for (const row of sourceFiles) {
    assert.deepEqual(Object.keys(row).sort(), ['bytes', 'path', 'sha256']);
    assert(/^(src|assets|renderer)\//.test(row.path) && !row.path.includes('\\') &&
      row.path.split('/').every(s => s && s !== '.' && s !== '..'));
    assert(!files.has(row.path) && Number.isSafeInteger(row.bytes) && row.bytes >= 0 && /^[0-9a-f]{64}$/.test(row.sha256), 'PC 동결 목록의 중복 경로·크기·해시');
    files.set(row.path, row);
  }
  return { version, buildId, sourceHash, files, settings };
}

function ahead(a, b) {
  const next = a.split('.').map(BigInt), prev = b.split('.').map(BigInt);
  const first = next.findIndex((n, i) => n !== prev[i]);
  return first !== -1 && next[first] > prev[first];
}

// prepare와 공개 직전이 같은 명세·원천·바이트를 대조한다. 공개 때는 현재 Git 트리 전체도 재계산한다.
export function PC백엔드대조({ items, before, after, reviewed, normalized, tree }) {
  assert(PC백엔드경로(items), 'PC 백엔드에 등록되지 않은 공개 경로');
  const spec = items.find(f => f.경로 === PC명세);
  assert(spec.종류 === '바꿈' && spec.모드 === '100644' && before(PC명세), 'PC 동결 명세의 앞판·모드');
  const prev = contract(before(PC명세)), next = contract(after(PC명세));
  assert.deepEqual(next.settings, prev.settings, 'PC 배포 설정·엔진·URL·고정 바탕 변경');
  assert(ahead(next.version, prev.version) && ahead(next.buildId, prev.buildId), 'PC 판·빌드 순서');
  const expected = new Map(prev.files);
  const sources = new Map(reviewed.filter(f => f.역할 === '소스').map(f => [f.경로, f]));
  const changed = new Set();
  for (const f of items.filter(f => f !== spec)) {
    const name = f.경로.slice(PC원천.length), source = sources.get('desktop/' + name), bytes = after(f.경로);
    const old = prev.files.get(name), sum = digest(bytes);
    assert(f.모드 === '100644' && f.종류 === (old ? '바꿈' : '새'), 'PC 원천 변경 종류·모드');
    assert(source?.모드 === '100644' && source.sha256 === digest(normalized(bytes)), '검수 원천과 PC 후보 불일치: ' + name);
    const previous = before(f.경로);
    assert(old ? previous && previous.length === old.bytes && digest(previous) === old.sha256 && sum !== old.sha256 : !previous, '이전 PC 원천 불일치: ' + name);
    expected.set(name, { path: name, bytes: bytes.length, sha256: sum });
    changed.add('desktop/' + name);
  }
  for (const name of sources.keys()) {
    assert(changed.has(name) || /^desktop\/(?:installer-hash|tests)\//.test(name), '다른 변경이 PC 백엔드 검수에 섞였다: ' + name);
  }
  assert.deepEqual(next.files, expected, 'PC 동결 목록과 실제 변경 불일치');
  assert.notEqual(next.sourceHash, prev.sourceHash, 'PC 동결 전체 해시가 그대로다');
  if (tree) {
    const files = tree();
    assert.equal(files.size, expected.size, 'PC 공개 트리 파일 수');
    // freeze의 inventory는 폴더 단위 영어 로캘 정렬이다. source-hash는 src, renderer, assets 순으로 같은 폴더를 걷는다.
    const order = (a, b) => {
      const aa = a.split('/'), bb = b.split('/');
      for (let i = 0; i < Math.min(aa.length, bb.length); i++) {
        const diff = aa[i].localeCompare(bb[i], 'en');
        if (diff) return diff;
      }
      return aa.length - bb.length;
    };
    const names = [...files.keys()].sort(order);
    assert.deepEqual([...next.files.keys()], names, 'PC 동결 목록 순서·경로');
    const hash = createHash('sha256');
    for (const dir of ['src/', 'renderer/', 'assets/']) {
      for (const name of names.filter(n => n.startsWith(dir))) {
        const bytes = files.get(name), row = expected.get(name);
        assert(bytes.length === row.bytes && digest(bytes) === row.sha256, 'PC 공개 트리의 동결 원천 불일치: ' + name);
        hash.update(name + '\0' + bytes.length + '\0').update(bytes);
      }
    }
    assert.equal(hash.digest('hex'), next.sourceHash, 'PC 최종 공개 원천 전체 해시');
  }
}
