'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 훅 = require('../tools/지금상태.js');

const 한도 = 24 * 1024 * 1024;
const 시각 = '2026-11-29T01:02:03Z';
const 줄 = (o) => JSON.stringify(o);
const 쓰기 = (길) => 줄({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Edit', input: { file_path: 길, old_string: '캐시에 복제하지 않을 내용' } }] } });
const 물음 = (글) => 줄({ type: 'user', timestamp: 시각, message: { content: 글 } });
const 경계 = 줄({ type: 'system', subtype: 'compact_boundary' });
const 주입 = 줄({ type: 'attachment', timestamp: 시각, attachment: { type: 'hook_additional_context', content: ['〔지금 상태〕'] } });

function 기준(본문, 문맥비움 = false) {
  const 끝 = 본문.subarray(Math.max(0, 본문.length - 한도));
  const 세션 = 훅.세션읽기(훅.기록풀기(끝.toString('utf8')), { 문맥비움 });
  const 시작 = /"timestamp":"([^"]+)"/.exec(본문.subarray(0, 256 * 1024).toString('utf8'));
  return { 세션, 시작때: 시작?.[1] || null };
}

test('기존 기록 해석 기준은 압축 전 도구와 마지막 주입을 유지하고 압축 뒤 유효 줄만 문맥에 넣는다', () => {
  const 끝 = 물음('한글🙂');
  const 본문 = Buffer.from([쓰기('tools/a.js'), 주입, 경계, '손상', 끝, '{미완'].join('\n'));
  const r = 기준(본문);
  assert.equal(r.시작때, 시각);
  assert.equal(r.세션.지난주입, 시각);
  assert.equal(r.세션.문맥글, 끝);
  assert.deepEqual(훅.곳찾기(r.세션.도구들).map(x => x.곳), ['tools/a.js']);
  assert.equal(기준(본문, true).세션.문맥글, '');
});

function 시험환경(t) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-now-index-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  const 파일 = path.join(폴더, '기록.jsonl');
  const 캐시 = path.join(폴더, '색인.json');
  const { 기록색인읽기 } = require('../tools/lib/지금상태기록.js');
  // 이 시험의 도구 입력은 Edit만 넣는다. 훅의 실제 경로 산정과는 별도로 JSONL 처리 결과를 대조한다.
  const 도구경로 = (도구) => 도구.이름 === 'Edit' ? [[도구.입력.file_path, true]] : [];
  function 읽기(문맥비움 = false) { return 기록색인읽기(파일, 캐시, { 문맥비움, 도구경로 }); }
  function 검산(바늘들, 문맥비움 = false) {
    const 원본 = fs.readFileSync(파일);
    const 예상 = 기준(원본, 문맥비움);
    const r = 읽기(문맥비움);
    try {
      assert.equal(r.시작때, 예상.시작때);
      assert.equal(r.기록크기, 원본.length);
      assert.equal(r.세션.지난주입, 예상.세션.지난주입);
      assert.deepEqual(r.세션.도구들.flatMap(x => x.기록경로), 예상.세션.도구들.flatMap(도구경로));
      for (const 바늘 of 바늘들) assert.equal(r.세션.문맥포함(바늘), 예상.세션.문맥글.includes(바늘), 바늘);
      assert.equal(r.세션.문맥글, 예상.세션.문맥글);
    } finally { r.닫기(); }
  }
  return { 파일, 캐시, 읽기, 검산 };
}

test('줄바꿈 없는 끝줄, UTF-8 중간 잘림, CRLF, 압축과 큰 줄을 덧붙일 때마다 원본과 같다', t => {
  const { 파일, 캐시, 검산 } = 시험환경(t);
  const 바늘들 = ['한글🙂', '나중 문맥', '캐시에 복제하지 않을 내용', '〔지금 상태〕', '찾을 수 없음'];
  fs.writeFileSync(파일, [물음('한글🙂'), 쓰기('tools/a.js'), 주입].join('\r\n'));
  검산(바늘들);
  const 잘림 = Buffer.from(물음('나중 문맥🙂'));
  const 자리 = 잘림.indexOf(Buffer.from('🙂')) + 2;
  fs.appendFileSync(파일, '\n' + 경계 + '\n');
  fs.appendFileSync(파일, 잘림.subarray(0, 자리));
  검산(바늘들);
  fs.appendFileSync(파일, 잘림.subarray(자리));
  검산(바늘들);
  fs.appendFileSync(파일, '\n' + 물음('한'.repeat(310 * 1024)) + '\n' + 쓰기('tools/b.js'));
  검산(바늘들, true);
  검산(바늘들);
  assert.equal(fs.readFileSync(캐시, 'utf8').includes('캐시에 복제하지 않을 내용'), false);
});

test('같은 길이 덮어쓰기, 파일 교체, 축소, 망가진 캐시 뒤에도 지금 원본만 본다', t => {
  const { 파일, 캐시, 검산 } = 시험환경(t);
  const 바늘들 = ['tools/a.js', 'tools/b.js', '새 일'];
  fs.writeFileSync(파일, 쓰기('tools/a.js') + '\n');
  검산(바늘들);
  fs.writeFileSync(파일, 쓰기('tools/b.js') + '\n');
  검산(바늘들);
  fs.renameSync(파일, 파일 + '.old');
  fs.writeFileSync(파일, 주입 + '\n' + 물음('새 일'));
  검산(바늘들);
  fs.writeFileSync(파일, '{}');
  검산(바늘들);
  fs.writeFileSync(캐시, '{잘림');
  검산(바늘들);
});

test('같은 시각 눈금의 동일 크기 재작성은 가운데까지 확인하고 시각 확정 뒤에는 원본을 다시 읽지 않는다', t => {
  const { 파일, 검산, 읽기 } = 시험환경(t);
  const 수정시각 = 1800000000000;
  let 현재시각 = 수정시각;
  t.mock.method(Date, 'now', () => 현재시각);
  const fstat = fs.fstatSync;
  t.mock.method(fs, 'fstatSync', function (...args) {
    const s = fstat.apply(this, args);
    // 한 파일시스템 시각 눈금 안에서 두 쓰기가 끝난 상황을 모든 운영체제에서 재현한다.
    s.mtimeNs = s.ctimeNs = BigInt(수정시각) * 1000000n;
    return s;
  });
  const 여백 = 물음('x'.repeat(1024));
  const 본문 = 길 => [여백, 쓰기(길), 여백, ''].join('\n');
  const 바늘들 = ['tools/a.js', 'tools/b.js', 'tools/c.js', 'tools/d.js'];
  fs.writeFileSync(파일, 본문('tools/a.js'));
  검산(바늘들);
  fs.writeFileSync(파일, 본문('tools/b.js'));
  검산(바늘들);
  fs.appendFileSync(파일, 여백 + '\n');
  검산(바늘들);
  fs.writeFileSync(파일, 본문('tools/c.js') + 여백 + '\n');
  검산(바늘들);
  // 눈금 안의 마지막 덮어쓰기를 다음 훅이 한참 뒤에 처음 본다.
  fs.writeFileSync(파일, 본문('tools/d.js') + 여백 + '\n');
  현재시각 += 10000;
  검산(바늘들);
  const 원본 = fs.statSync(파일, { bigint: true });
  let 읽은양 = 0;
  const read = fs.readSync;
  t.mock.method(fs, 'readSync', function (fd, ...args) {
    const n = read.call(this, fd, ...args);
    const s = fstat(fd, { bigint: true });
    if (s.ino === 원본.ino && s.dev === 원본.dev) 읽은양 += n;
    return n;
  });
  const 다시 = 읽기();
  try {
    assert.equal(다시.세션.문맥포함('tools/d.js'), true);
    assert.equal(다시.세션.문맥포함('tools/c.js'), false);
    assert.equal(읽은양, 0);
  } finally { 다시.닫기(); }
});

test('24MB 경계 앞 도구는 빠지고 그 경계가 유효한 JSON으로 시작하는 경우도 원본 그대로 읽는다', t => {
  const { 파일, 검산 } = 시험환경(t);
  const 내부 = 물음('맨앞 바늘');
  const 끝 = '\n' + 쓰기('tools/last.js') + '\n';
  const 큰줄 = 'X'.repeat(한도 - Buffer.byteLength(내부 + '\n' + 끝));
  fs.writeFileSync(파일, 쓰기('tools/old.js') + '\n망가진 접두어' + 내부 + '\n' + 큰줄);
  검산(['맨앞 바늘']);
  fs.appendFileSync(파일, 끝);
  검산(['맨앞 바늘', 'tools/old.js', 'tools/last.js']);
});

test('이미 찾은 바늘을 새 줄 뒤에 물어도 예전 본문 전체를 다시 읽지 않는다', t => {
  const { 파일, 읽기 } = 시험환경(t);
  fs.writeFileSync(파일, [물음('이전 바늘'), ...Array(16).fill(물음('가'.repeat(30000)))].join('\n') + '\n');
  const 처음 = 읽기();
  try {
    assert.equal(처음.세션.문맥포함('이전 바늘'), true);
    assert.equal(처음.세션.문맥포함('없는 바늘'), false);
  } finally { 처음.닫기(); }
  fs.appendFileSync(파일, 물음('새 줄') + '\n');
  let 바이트 = 0;
  const 원래 = fs.readSync;
  t.mock.method(fs, 'readSync', function (...args) {
    const n = 원래.apply(this, args);
    바이트 += n;
    return n;
  });
  const 다음 = 읽기();
  try {
    assert.equal(다음.세션.문맥포함('이전 바늘'), true);
    assert.equal(다음.세션.문맥포함('없는 바늘'), false);
    assert.ok(바이트 < 100 * 1024, String(바이트));
  } finally { 다음.닫기(); }
});

test('문맥이 4MB를 지나거나 새 압축 경계가 생기면 이전 검색 결과를 버린다', t => {
  const { 파일, 검산 } = 시험환경(t);
  const 채움 = (물음('x'.repeat(230 * 1024)) + '\n').repeat(19);
  fs.writeFileSync(파일, 물음('빠질 바늘') + '\n');
  검산(['빠질 바늘', '최근 바늘']);
  fs.appendFileSync(파일, 채움 + 물음('최근 바늘') + '\n');
  검산(['빠질 바늘', '최근 바늘']);
  fs.appendFileSync(파일, 경계 + '\n' + 물음('압축 뒤') + '\n');
  검산(['빠질 바늘', '최근 바늘', '압축 뒤']);
  fs.appendFileSync(파일, 채움);
  검산(['빠질 바늘', '최근 바늘', '압축 뒤']);
});
