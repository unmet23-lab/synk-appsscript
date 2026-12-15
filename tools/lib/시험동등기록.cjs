'use strict';

// Node 자체의 시험 이벤트를 사용한다. stdout에 찍힌 "ok"나 요약 숫자만으로 대조하지 않는다.
const { tap } = require('node:test/reporters');
const { createHash } = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');
const digest = value => createHash('sha256').update(value).digest('hex');
// 등록 도우미와 시험 본문이 다른 폴더일 수 있다. 최종 파일 목록은 sourceDigest로 대조한다.
const 내부경로 = rel => /^(?:tests|experiences|desktop|tools|packages|atlas)\//.test(rel) &&
  !rel.split('/').some(p => !p || p === '.' || p === '..' || p === 'node_modules');

module.exports = async function* (events) {
  const files = new Set();
  const sum = createHash('sha256');
  let count = 0, bad = false;
  async function* record() {
    for await (const event of events) {
      const { type, data } = event;
      // 도우미 안에서 test()를 호출하면 결과의 file은 도우미다. 실행 파일은 파일별 요약에서 확인한다.
      if (type === 'test:summary' && data.file) {
        const rel = path.relative(process.cwd(),data.file).split(path.sep).join('/');
        if (!내부경로(rel) || files.has(rel) || !data.success || !data.counts?.tests) bad = true;
        else files.add(rel);
      }
      if (type === 'test:pass' || type === 'test:fail') {
        const rel = data.file && path.relative(process.cwd(), data.file).split(path.sep).join('/');
        if (!rel || !내부경로(rel) || !Number.isInteger(data.nesting)) bad = true;
        const suite = data.details?.type === 'suite';
        if (!suite) count++;
        sum.update(JSON.stringify([rel, data.nesting, data.name, suite, type, !!data.skip, !!data.todo]) + '\n');
      }
      yield event;
    }
  }
  yield* tap(record());
  const paths = [...files].sort();
  // 소스 경로와 본문을 따로 묶어 파일이 통째로 누락되거나 다른 판이 실행되면 거절한다.
  const source = bad || !paths.length ? '-' : sourceDigest(process.cwd(), paths);
  yield '# SYNK_EQ1 ' + [process.version, count, source, sum.digest('hex')].join(' ') + '\n';
};

function sourceDigest(root, paths) {
  return digest(JSON.stringify([...paths].sort().map(rel =>
    [rel, digest(fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n'))])));
}
module.exports.sourceDigest = sourceDigest;
