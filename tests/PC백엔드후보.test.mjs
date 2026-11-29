import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { PC명세, PC원천, PC백엔드경로, PC백엔드대조 } from '../tools/lib/PC백엔드후보.mjs';
import { 맞춘내용 } from '../tools/lib/검수증명.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const wasm = 'src/native/solio-install-blake2b.wasm', renderer = 'renderer/main.html';
const row = (path, bytes) => ({ path, bytes: bytes.length, sha256: sha(bytes) });
const normalized = b => 맞춘내용(b).바이트;

function snapshot(source = 'src/blake2b.cjs') {
  const one = Buffer.from('v1\n'), two = Buffer.from('v2\r\n'), binary = Buffer.from([0, 97, 115, 109]), html = Buffer.from('home');
  const initial = { schemaVersion: 1, product: 'platform', channel: 'preview', version: '2.8.99', releaseId: 'platform-preview-2.8.99', buildId: '20280101.10',
    sourceHash: sha(one), electronVersion: '44.10.0', manifestUrl: 'https://example.invalid/feed', baselines: [{ sha256: sha(one) }],
    sourceFiles: [row(renderer, html), row(source, one)] };
  const final = { ...structuredClone(initial), version: '2.9.0', releaseId: 'platform-preview-2.9.0', buildId: '20280102.1',
    sourceFiles: [row(renderer, html), row(source, two), row(wasm, binary)] };
  const tree = new Map([[source, two], [wasm, binary], [renderer, html]]);
  const hash = createHash('sha256');
  for (const [p, bytes] of tree) hash.update(p + '\0' + bytes.length + '\0').update(bytes);
  final.sourceHash = hash.digest('hex');
  const items = [[PC명세, '바꿈'], [PC원천 + source, '바꿈'], [PC원천 + wasm, '새']].map(([경로, 종류]) => ({ 경로, 종류, 모드: '100644' }));
  const input = { items, before: p => p === PC명세 ? Buffer.from(JSON.stringify(initial)) : p === PC원천 + source ? one : null,
    after: p => p === PC명세 ? Buffer.from(JSON.stringify(final)) : tree.get(p.slice(PC원천.length)),
    reviewed: [source, wasm].map(p => ({ 역할: '소스', 경로: 'desktop/' + p, 모드: '100644', sha256: sha(normalized(tree.get(p))) })),
    normalized, tree: () => tree };
  return { initial, final, input, tree };
}

test('PC 백엔드 소유 경로와 동결 명세는 릴리스 판과 독립적으로 판정한다', () => {
  const { input } = snapshot();
  assert.doesNotThrow(() => PC백엔드대조(input));
  for (const p of [PC원천 + renderer, PC원천 + 'src/preload.cjs', PC원천 + 'src/platform-update.cjs',
    PC원천 + 'src/solio-backup.cjs', 'desktop/releases/preview.json', '.github/workflows/release.yml']) {
    assert.equal(PC백엔드경로([...input.items, { 경로: p }]), false, p);
  }
  assert.equal(PC백엔드경로(input.items.slice(1)), false);
  assert.equal(PC백엔드경로(input.items.slice(0, 1)), false);
});

test('사무실 CPU·메모리 계산 모듈도 실제 검수 원천과 공개 동결 해시를 요구한다', () => {
  const name = 'src/office-capacity.cjs', { input, initial, final, tree } = snapshot(name);
  // 이 모듈만 바꾼 독립 릴리스. 바탕의 화면 파일은 원래 바이트 그대로 남는다.
  input.items.pop();
  input.reviewed.pop();
  final.sourceFiles.pop();
  tree.delete(wasm);
  const hash = createHash('sha256');
  for (const [p, bytes] of tree) hash.update(p + '\0' + bytes.length + '\0').update(bytes);
  final.sourceHash = hash.digest('hex');
  assert.equal(initial.sourceFiles[1].path, name);
  assert.doesNotThrow(() => PC백엔드대조(input));
});

for (const [description, expected, mutate] of [
  ['기초 설치본의 핀 변경', /PC 배포 설정/, x => x.final.baselines[0].sha256 = '9'.repeat(64)],
  ['업데이트 주소 변경', /PC 배포 설정/, x => x.final.manifestUrl += '/changed'],
  ['Electron 버전 변경', /PC 배포 설정/, x => x.final.electronVersion = '100.0.0'],
  ['새 배포 설정', /PC 배포 설정/, x => x.final.extra = true],
  ['판 되돌림', /PC 판·빌드 순서/, x => { x.final.version = '2.8.3'; x.final.releaseId = 'platform-preview-2.8.3'; }],
  ['빌드 되돌림', /PC 판·빌드 순서/, x => x.final.buildId = '20280101.2'],
  ['명세에만 있는 렌더러 변경', /PC 동결 목록과 실제 변경/, x => x.final.sourceFiles[0].sha256 = '9'.repeat(64)],
  ['명세에만 있는 삭제', /PC 동결 목록과 실제 변경/, x => x.final.sourceFiles.shift()],
  ['목록에 중복 경로', /PC 동결 목록의 중복/, x => x.final.sourceFiles.push(x.final.sourceFiles[0])],
  ['목록 경로 순서 변경', /PC 동결 목록 순서/, x => x.final.sourceFiles.reverse()],
  ['새 원천 파일에 새 판 표시 누락', /PC 원천 변경 종류/, x => x.input.items[2].종류 = '바꿈'],
  ['실행 모드', /PC 원천 변경 종류/, x => x.input.items[1].모드 = '100755'],
  ['삭제 후보', /PC 원천 변경 종류/, x => x.input.items[1].종류 = '지움'],
  ['잘못된 이전 명세 바이트', /이전 PC 원천 불일치/, x => x.initial.sourceFiles[1].bytes++],
  ['누락된 이전 명세', /PC 동결 명세의 앞판/, x => x.input.before = () => null],
  ['실제 작성 원천 누락', /검수 원천과 PC 후보 불일치/, x => x.input.reviewed.pop()],
  ['의존 파일을 검수 원천으로 주장', /검수 원천과 PC 후보 불일치/, x => x.input.reviewed[0].역할 = '의존'],
  ['화면 변경도 원천으로 포함', /다른 변경이 PC 백엔드 검수에 섞였다/, x => x.input.reviewed.push({ 역할: '소스', 경로: 'desktop/' + renderer })],
  ['검수 원천과 공개 바이트 불일치', /검수 원천과 PC 후보 불일치/, x => x.input.reviewed[1].sha256 = '9'.repeat(64)],
  ['공개 트리의 별도 파일', /PC 공개 트리 파일 수/, x => x.tree.set('src/unlisted.cjs', Buffer.alloc(0))],
  ['공개 트리의 기존 렌더러 바이트 변경', /PC 공개 트리의 동결 원천 불일치/, x => x.tree.set(renderer, Buffer.from('new home'))],
  ['최종 전체 해시 불일치', /PC 최종 공개 원천 전체 해시/, x => x.final.sourceHash = '0'.repeat(64)],
]) {
  test('PC 백엔드 후보 거부 — ' + description, () => {
    const x = snapshot();
    mutate(x);
    assert.throws(() => PC백엔드대조(x.input), expected);
  });
}
