import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { main, 재시도판정 } from '../tools/솔리오릴리스자동화.mjs';
import 동결 from '../desktop/tools/freeze-platform-release.cjs';
import 갱신 from '../desktop/src/platform-update.cjs';

const source = 'a'.repeat(40), headSha = 'b'.repeat(40);
const workflowName = 'SYNK Platform unified Preview';
const 저장 = (파일, 자료) => fs.writeFileSync(파일, JSON.stringify(자료));
const 해시 = 값 => createHash('sha256').update(값).digest('hex');
const 성공 = name => ({ name, conclusion: 'success', status: 'completed' });
function 원본() {
  return { status: 'completed', conclusion: 'cancelled', workflowName, headSha, inputs: { source, targets: 'all' },
    jobs: [
      { ...성공('Platform Windows x64'), databaseId: 11 },
      { ...성공('Platform macOS x64'), databaseId: 12 },
      { ...성공('Platform macOS arm64'), databaseId: 13, conclusion: 'cancelled',
        annotations: [{ message: 'The job was not acquired by Runner of type hosted even after multiple attempts.' }] },
    ] };
}
function 다시() {
  return { status: 'completed', conclusion: 'success', workflowName, headSha, databaseId: 2, inputs: { source, targets: 'arm64-26' },
    jobs: [성공('Platform macOS arm64'), { name: 'Platform Windows x64', conclusion: 'skipped' }] };
}
function 임시집(t) {
  const 집 = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-test-'));
  t.after(() => fs.rmSync(집, { recursive: true, force: true }));
  return 집;
}
test('여섯 친구와 현재 표정 그림을 구분하고 퇴역 그림이나 친구 누락은 실패로 표시한다', t => {
  const 집 = 임시집(t), 자산 = path.join(집, 'desktop/assets');
  const 보기 = () => main(['점검', '--저장소', 집]);
  assert.equal(보기().office3d.존재, false);
  for (const 방 of ['office3d', 'friends']) fs.mkdirSync(path.join(자산, 방), { recursive: true });
  저장(path.join(집, 'desktop/package.json'), { version: '0.1.1' });
  fs.writeFileSync(path.join(자산, 'office3d/face_noya_2.webp'), 'new');
  for (const id of ['mongle', 'solio', 'noya', 'bito', 'yuzu', 'moru']) fs.writeFileSync(path.join(자산, 'friends', id + '_1.webp'), 'new');
  assert.ok(보기().office3d.ok && 보기().friends.ok);
  assert.equal(보기().version, '0.1.1');
  fs.unlinkSync(path.join(자산, 'friends/moru_1.webp'));
  for (const 이름 of ['마린', '까몽', 'mongle_2_full', 'solio_2', 'noya_2', 'noya_work2']) {
    fs.writeFileSync(path.join(자산, 'friends', 이름 + '.webp'), 'old');
  }
  const r = 보기();
  assert.equal(r.friends.퇴역.length, 6);
  assert.deepEqual(r.friends.누락, ['moru']);
  assert.equal(r.ok, false);
});

test('완료, 타겟별 성공, 러너 미배정 주석, 동결 원천이 모두 필요하다', () => {
  assert.equal(재시도판정(원본(), []).재시도, true);
  for (const 변경 of [
    r => { r.status = 'in_progress'; }, r => { r.conclusion = 'failure'; },
    r => { r.jobs[0].conclusion = 'failure'; }, r => { r.jobs[1].conclusion = 'skipped'; },
    r => { r.jobs[1].steps = [{ name: 'Verify the mounted installer', conclusion: 'failure' }]; },
    r => { r.jobs[2].conclusion = 'failure'; }, r => { r.jobs[2].annotations = []; },
    r => { r.jobs[2].annotations = ['The job was cancelled by the user.']; },
    r => { r.jobs[2].runnerName = 'mac-test'; }, r => { r.workflowName = 'other'; },
    r => { r.inputs.test_only = true; }, r => { delete r.inputs; },
    r => { r.jobs.push(r.jobs[0]); },
  ]) {
    const run = 원본();
    변경(run);
    assert.equal(재시도판정(run, []).재시도, false, String(변경));
  }
});

test('같은 원천에서 대기 중, 실행 중, 성공한 재시도가 있으면 실행을 거절한다', () => {
  for (const status of ['queued', 'in_progress', 'completed']) {
    const retry = { ...다시(), status, conclusion: status === 'completed' ? 'success' : null, headSha: 'c'.repeat(40) };
    const 호출 = [];
    const gh = args => {
      호출.push(args);
      if (args[1] === 'view') return JSON.stringify(원본());
      if (args[1] === 'list') return JSON.stringify([retry]);
      assert.fail('중복 요청');
    };
    assert.equal(main(['재시도판정', '1', '--실행'], { gh }).재시도, false);
    assert.equal(호출.length, 2);
  }
  for (const retry of [{ ...다시(), conclusion: 'failure' }, { ...다시(), inputs: { source: headSha, targets: 'arm64-26' } }]) {
    assert.equal(재시도판정(원본(), [retry]).재시도, true);
  }
});

test('gh 응답에 입력이 없으면 checkout 로그와 취소 주석을 읽고 명시한 경우에만 재시도한다', () => {
  const 앞 = 원본(), 호출 = [];
  delete 앞.inputs;
  delete 앞.jobs[2].annotations;
  const gh = args => {
    호출.push(args);
    if (args[0] === 'api') return JSON.stringify(원본().jobs[2].annotations);
    if (args.includes('--log')) return 'Platform Windows x64\tRun actions/checkout@v7\t2026-12-01T12:00:00Z   ref: ' + source;
    if (args[1] === 'view') return JSON.stringify(앞);
    if (args[1] === 'list') return JSON.stringify([{ databaseId: 1, status: 'completed', conclusion: 'cancelled' }]);
    if (args[0] === 'workflow') return 'submitted';
    assert.fail(args.join(' '));
  };
  const args = ['재시도판정', '1'];
  const r = main(args, { gh });
  assert.equal(r.source, source);
  assert.equal(호출.some(x => x[0] === 'workflow'), false);
  assert.equal(main([...args, '--실행'], { gh }).응답, 'submitted');
  assert.deepEqual(호출.at(-1), ['workflow', 'run', 'desktop-platform-unified.yml', '--repo', 'unmet23-lab/synk-appsscript',
    '-f', 'targets=arm64-26', '-f', 'source=' + source]);
  assert.throws(() => main([...args, '--실행', '--미리보기'], { gh }), /옵션/);
  assert.throws(() => main(['재시도판정', '--', '-1'], { gh }), /번호/);
});

test('실행 직전에 새로 대기열에 들어온 작업은 원천이 확인될 때까지 중복 실행을 막는다', () => {
  let 조회 = 0;
  const 대기 = { databaseId: 7, status: 'queued', conclusion: null };
  const gh = args => {
    if (args[1] === 'list') return JSON.stringify(++조회 === 1 ? [] : [대기]);
    if (args[1] === 'view') return JSON.stringify(args[2] === '1' ? 원본() : { ...대기, jobs: [] });
    assert.fail('중복 재시도');
  };
  const r = main(['재시도판정', '1', '--실행'], { gh });
  assert.equal(조회, 2);
  assert.equal(r.재시도, false);
  assert.match(r.이유, /중복/);
});

test('원래 실행이 모두 성공하면 세 artifact를 같은 실행에서 받도록 계획한다', t => {
  const 집 = 임시집(t);
  const run = 원본();
  run.jobs[2] = 성공('Platform macOS arm64');
  run.conclusion = 'success';
  const gh = args => {
    assert.equal(args[1], 'view');
    return JSON.stringify(run);
  };
  const r = main(['합치기', '1', '--출력', 집], { gh });
  assert.deepEqual(r.대상.map(x => x.runId), ['1', '1', '1']);
  assert.deepEqual(r.대상.map(x => x.artifact), ['platform-unified-win32-x64', 'platform-unified-x64', 'platform-unified-arm64']);
  assert.deepEqual(fs.readdirSync(집), []);
  assert.throws(() => main(['합치기', '1', '--출력', 집], { gh: () => JSON.stringify(원본()) }), /arm64-run/);
  const 다른 = 다시();
  다른.inputs.source = headSha;
  assert.throws(() => main(['합치기', '1', '--arm64-run', '2', '--출력', 집, '--실행'],
    { gh: args => JSON.stringify(args[2] === '1' ? 원본() : 다른) }), /원천/);
});

function 빌드자료(t) {
  const 집 = 임시집(t), 원천 = path.join(집, 'desktop'), release = path.join(집, 'frozen');
  for (const 방 of ['assets', 'renderer', 'src']) {
    fs.mkdirSync(path.join(원천, 방), { recursive: true });
    fs.writeFileSync(path.join(원천, 방, 'synthetic.txt'), 방);
  }
  for (const 이름 of ['main.cjs', 'program-root.cjs']) fs.copyFileSync(path.resolve(import.meta.dirname, '../desktop/src', 이름), path.join(원천, 'src', 이름));
  const definition = { schemaVersion: 1, product: 'platform', channel: 'preview', version: '0.4.4', releaseId: 'platform-preview-0.4.4',
    buildId: '20261014.1', manifestUrl: 갱신.MANIFEST_URL };
  동결.freeze({ source: 원천, output: release, definition });
  const { sourceHash } = JSON.parse(fs.readFileSync(path.join(release, 'release-input.json')));
  function 합치기(이름, 훼손 = () => {}) {
    const 출력 = path.join(집, 이름), 기록 = [];
    function gh(args) {
      if (args[1] === 'view') return JSON.stringify(args[2] === '1' ? 원본() : 다시());
      assert.deepEqual(args.slice(0, 2), ['run', 'download']);
      const 방 = args.at(-1), target = path.basename(방), [platform, arch] = target.split('-');
      const win = platform === 'win32';
      기록.push([args[2], args[args.indexOf('--name') + 1]]);
      const 폴더 = path.join(방, win ? 'signal' : 'dist');
      fs.mkdirSync(폴더, { recursive: true });
      const 파일 = 'SYNK-Platform-Preview-0.4.4-Signal-' + (win ? 'win' : 'mac') + '-' + arch + (win ? '.exe' : '.dmg');
      const 내용 = Buffer.from('synthetic ' + target);
      fs.writeFileSync(path.join(폴더, 파일), 내용);
      const artifact = { platform, arch, bytes: 내용.length, sha256: 해시(내용), asarSHA256: 해시(target),
        url: 'https://github.com/unmet23-lab/synk-policy/releases/download/' + definition.releaseId + '/' + 파일 };
      const report = { ...definition, sourceHash, artifact, ok: true, builtAt: '2026-10-14T12:00:00.000Z', memberCount: 3,
        installedStateTouched: false, published: false, notarized: false, unsignedPreview: win, adHocSigned: !win,
        metadata: { ...definition, sourceHash, platform, arch, clientId: 'platform', appId: 'im.synk.platform.preview', mode: 'development' } };
      저장(path.join(방, 'artifact.json'), artifact);
      if (arch === 'arm64') 훼손(report);
      저장(path.join(방, 'build-report.json'), report);
    }
    const 결과 = main(['합치기', '1', '--arm64-run', '2', '--출력', 출력, '--실행'], { gh, 동결받기: (_, repo, sha) => {
      assert.equal(sha, source);
      return release;
    } });
    return { 결과, 기록, 출력 };
  }
  return { 집, 합치기 };
}

test('동결과 취합 도구를 실제 실행하고 서명이나 공개는 안내만 한다', t => {
  const { 합치기 } = 빌드자료(t);
  const { 결과, 기록, 출력 } = 합치기('정상');
  assert.deepEqual(기록, [['1', 'platform-unified-win32-x64'], ['1', 'platform-unified-x64'], ['2', 'platform-unified-arm64']]);
  assert.equal(결과.검증.verification.length, 3);
  assert.equal(fs.readdirSync(path.join(출력, 'installers')).length, 3);
  assert.equal(JSON.parse(fs.readFileSync(path.join(출력, 'preview.json'))).artifacts.length, 3);
  assert.ok(결과.다음명령.some(x => x.startsWith('--artifacts=')));
  assert.throws(() => 합치기('정상'), /빈 출력/);
});

test('보고서와 바이트, 전달한 앱 정보 중 하나라도 다르면 manifest가 생기지 않는다', t => {
  const { 집, 합치기 } = 빌드자료(t);
  for (const key of ['version', 'buildId', 'sourceHash']) {
    assert.throws(() => 합치기(key, 보고 => { 보고[key] = 'invalid'; }), new RegExp(key));
    assert.ok(!fs.existsSync(path.join(집, key, 'preview.json')));
  }
  assert.throws(() => 합치기('크기', r => r.artifact.bytes++), /크기/);
  assert.throws(() => 합치기('해시', r => { r.artifact.sha256 = 해시('other'); }), /SHA-256/);
  assert.throws(() => 합치기('메타', r => { r.metadata.arch = 'x64'; }), /Delivered target/);
});
