#!/usr/bin/env node
// 점검 [--저장소 경로] | 재시도판정 runId | 합치기 runId [--arm64-run runId] --출력 경로
// --실행이 없으면 GitHub는 읽기만 한다. 공개와 서명은 이 도구의 명령이 아니다.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import 조립도구 from '../desktop/tools/assemble-platform-release.cjs';
import 차이도구 from '../desktop/tools/release-gap.cjs';
import 빌더 from '../desktop/tools/build-platform-release.cjs';

const 루트 = path.resolve(import.meta.dirname, '..');
const 기본저장소 = 'unmet23-lab/synk-appsscript';
const 흐름 = 'desktop-platform-unified.yml';
const 흐름명 = 'SYNK Platform unified Preview';
const 대상들 = {
  'win32-x64': { name: 'Platform Windows x64', artifact: 'platform-unified-win32-x64' },
  'darwin-x64': { name: 'Platform macOS x64', artifact: 'platform-unified-x64' },
  'darwin-arm64': { name: 'Platform macOS arm64', artifact: 'platform-unified-arm64' },
};
const 친구들 = ['mongle', 'solio', 'noya', 'yuzu', 'bito', 'moru'];
const 커밋꼴 = /^[0-9a-f]{40}$/i;
const 확인 = (조건, 글) => { if (!조건) throw Error(글); };
const 읽기 = 파일 => JSON.parse(fs.readFileSync(파일, 'utf8'));
function 실행파일(file, args, cwd = 루트) {
  return execFileSync(file, args, { cwd, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20,
    stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function 자산검사(루트, 이름) {
  const 방 = path.join(루트, 'desktop/assets', 이름);
  const 파일 = [], 퇴역 = [];
  function 탐색(폴더) {
    for (const 칸 of fs.readdirSync(폴더, { withFileTypes: true })) {
      const 위치 = path.join(폴더, 칸.name);
      const 이름 = 칸.name.normalize('NFC');
      // face_mongle_2 등은 사무실의 현행 표정 프레임이다.
      if (/^(noya_work2|mongle_2|noya_2|solio_2)(?:[_. -]|$)|마린|까몽|(?:^|[_-])(?:marin|marine|kkamong|kamong)(?:[_. -]|$)/i.test(이름)) {
        퇴역.push(path.relative(루트, 위치));
      }
      if (칸.isDirectory()) 탐색(위치);
      if (칸.isFile() && fs.statSync(위치).size > 0) 파일.push(이름);
    }
  }
  const 존재 = !!fs.lstatSync(방, { throwIfNoEntry: false })?.isDirectory();
  if (존재) 탐색(방);
  const 누락 = 이름 === 'friends' ? 친구들.filter(id => !파일.some(x => new RegExp('^' + id + '(?:[_-].*)?\\.(?:webp|png|jpe?g)$', 'i').test(x))) : [];
  return { 존재, 파일수: 파일.length, 퇴역, 누락, ok: 존재 && 파일.length > 0 && !퇴역.length && !누락.length };
}

export function 점검(저장소 = 루트) {
  const 집 = path.resolve(저장소);
  const git = (...args) => {
    try { return 실행파일('git', args, 집); } catch { return null; }
  };
  const rev = ref => git('rev-parse', '--verify', ref + '^{commit}');
  const head = rev('HEAD'), pcRelease = rev('refs/heads/pc-release') ?? rev('refs/remotes/origin/pc-release');
  const office3d = 자산검사(집, 'office3d'), friends = 자산검사(집, 'friends');
  let version = null;
  try { version = 읽기(path.join(집, 'desktop/package.json')).version ?? null; } catch { /* 체크리스트에서 알린다. */ }
  // pc-release는 별도 이력의 동결 사본이다. 커밋 차이로 실제 파일 반영 여부를 단정하지 않는다.
  const 차이 = head && pcRelease ? git('rev-list', '--count', pcRelease + '..' + head) : null;
  const 미반영커밋수 = 차이 === null ? null : Number(차이);
  const 요약 = !pcRelease ? 'pc-release 참조가 없어 비교할 수 없습니다.'
    : 차이 === null ? '커밋 이력을 확인할 수 없습니다.'
    : 'HEAD에만 있는 커밋 ' + 차이 + '개. 동결 파일의 차이는 release-gap.cjs로 확인하세요.';
  const 체크리스트 = Object.entries({ office3d, friends }).map(([이름, 값]) =>
    (값.ok ? '[통과] ' : '[실패] ') + 이름 + ' 파일 ' + 값.파일수 + '개'
    + (값.누락.length ? ' 누락 ' + 값.누락.join(', ') : '') + (값.퇴역.length ? ' 퇴역 ' + 값.퇴역.join(', ') : ''));
  체크리스트.push(version ? '[통과] desktop ' + version : '[실패] desktop 버전 없음',
    'HEAD ' + (head ?? '없음'), 'pc-release ' + (pcRelease ?? '없음'), 요약);
  return { ok: !!(office3d.ok && friends.ok && version && head), office3d, friends, version, head, pcRelease, 미반영커밋수, 요약, 체크리스트 };
}

function 번호확인(id) {
  확인(/^[1-9]\d*$/.test(String(id)), 'GitHub 실행 번호를 확인하세요.');
  return String(id);
}
function 작업들(run, 대상) {
  return (run.jobs ?? []).filter(job => job.name === 대상들[대상].name || job.name === 대상);
}
function 성공(run, 대상) {
  const jobs = 작업들(run, 대상);
  if (jobs.length !== 1 || jobs[0].conclusion !== 'success') return false;
  const { status, steps = [] } = jobs[0];
  if (status && status !== 'completed' || steps.some(s => ['failure', 'cancelled', 'timed_out'].includes(s.conclusion))) return false;
  if (!steps.length) return true;
  return ['Build the frozen common release', 대상 === 'win32-x64' ? 'Verify the exact packaged Windows app' : 'Verify the mounted installer',
    'Save the checked installer'].every(prefix => steps.some(s => s.name.startsWith(prefix) && s.conclusion === 'success'));
}
const 원천 = run => run.inputs?.source ?? run.source ?? run.sourceSha;
const 타겟 = run => run.inputs?.targets ?? run.inputs?.target ?? run.targets ?? run.target;
const 후보실행 = run => ['queued', 'in_progress', 'pending', 'waiting', 'requested'].includes(run.status) || run.conclusion === 'success';
const 재시도형태 = run => 타겟(run) ? 타겟(run) === 'arm64-26'
  : !작업들(run, 'darwin-x64').length && !작업들(run, 'win32-x64').some(j => j.conclusion !== 'skipped');

function 배정실패(job) {
  if (job.runnerName || job.runner_name || job.runner_id || job.steps?.some(s => s.conclusion !== 'skipped')) return false;
  const 메시지 = (job.annotations ?? []).map(x => typeof x === 'string' ? x : x.message).join('\n');
  return /(?:not|never) (?:acquired|picked up|accepted) by (?:a |any )?runner|(?:unable to|failed to|couldn.t|could not) (?:acquire|assign|allocate|find|provision) .{0,40}runner|no (?:available |hosted |matching )?runners?\b|runner.{0,60}(?:not assigned|not available|unavailable|not acquired|wasn.t acquired)|러너.{0,15}배정.{0,10}(?:실패|못)/i.test(메시지);
}

function 앞실행검사(run) {
  if (run.workflowName !== 흐름명 || run.status !== 'completed') return '공통 설치판 실행이 끝나지 않았거나 다른 작업입니다.';
  if (!성공(run, 'win32-x64') || !성공(run, 'darwin-x64')) return 'Windows와 Intel Mac의 빌드 및 검사 성공이 필요합니다.';
  const arm = 작업들(run, 'darwin-arm64');
  if (arm.length !== 1 || arm[0].conclusion !== 'cancelled' || run.jobs.length !== 3 ||
      (run.conclusion && run.conclusion !== 'cancelled')) return 'Apple Silicon만 취소된 실행이 아닙니다.';
  if (run.inputs?.test_only === true || run.inputs?.test_only === 'true' ||
      run.jobs.some(j => j.steps?.some(s => s.name.startsWith('Require the mail-send') && s.conclusion === 'skipped'))) return '시험용 빌드는 출시판으로 재시도하지 않습니다.';
  return null;
}

export function 재시도판정(run, 최근, repo = 기본저장소) {
  const source = 원천(run);
  const 거절 = 이유 => ({ 재시도: false, 이유 });
  const 문제 = 앞실행검사(run);
  if (문제) return 거절(문제);
  if (!배정실패(작업들(run, 'darwin-arm64')[0])) return 거절('러너 배정 실패를 확인할 수 없습니다.');
  if (!커밋꼴.test(source)) return 거절('빌드 원천 커밋을 확인할 수 없습니다.');
  for (const 다른 of 최근) {
    if (!후보실행(다른) || !재시도형태(다른)) continue;
    if (!커밋꼴.test(원천(다른))) return 거절('다른 실행의 원천을 확인할 수 없어 중복 가능성이 있습니다.');
    if (원천(다른).toLowerCase() === source.toLowerCase()) return 거절('같은 원천의 arm64-26 실행이 진행 중이거나 성공했습니다.');
  }
  // 실제 workflow_dispatch 입력은 복수형 targets다.
  return { 재시도: true, 이유: 'Windows와 Intel Mac은 검사를 통과했고 Apple Silicon만 러너를 배정받지 못했습니다.',
    source, 명령: ['gh', 'workflow', 'run', 흐름, '--repo', repo, '-f', 'targets=arm64-26', '-f', 'source=' + source] };
}

function github(repo, gh) {
  확인(/^[\w-]+\/[\w.-]+$/.test(repo), '저장소 이름은 소유자/저장소 형식입니다.');
  const json = args => JSON.parse(gh(args));
  const 보기 = id => json(['run', 'view', 번호확인(id), '--repo', repo, '--json', 'status,conclusion,headSha,jobs,workflowName']);
  // headSha는 워크플로가 있는 가지다. 입력이 빠진 gh 응답은 checkout 단계의 ref에서만 복원한다.
  function 원천읽기(run, id, 대상) {
    if (커밋꼴.test(원천(run))) return 원천(run);
    const job = 작업들(run, 대상)[0];
    if (!job?.databaseId || job.conclusion !== 'success') return null;
    const 로그 = gh(['run', 'view', 번호확인(id), '--repo', repo, '--job', 번호확인(job.databaseId), '--log']);
    const ref = 로그.split(/\r?\n/).find(line => /actions\/checkout@/i.test(line) && /\bref:\s*[0-9a-f]{40}\s*$/i.test(line));
    return ref?.match(/\bref:\s*([0-9a-f]{40})/i)?.[1] ?? null;
  }
  const 목록읽기 = () => json(['run', 'list', '--workflow', 흐름, '--repo', repo, '--limit', '100', '--json', 'databaseId,status,conclusion,headSha,workflowName']);
  function 최근읽기(id, 목록) {
    const 최근 = [];
    for (const row of 목록) {
      if (String(row.databaseId) === id || !후보실행(row) || 타겟(row) && !재시도형태(row)) continue;
      const run = row.jobs || 타겟(row) && 원천(row) ? row : 보기(row.databaseId);
      if (!재시도형태(run)) continue;
      최근.push({ ...run, source: 원천읽기(run, row.databaseId, 'darwin-arm64') });
    }
    return 최근;
  }
  function 재시도(id, 실행) {
    const run = 보기(id);
    if (!앞실행검사(run)) {
      const arm = 작업들(run, 'darwin-arm64')[0];
      if (!arm.annotations && arm.databaseId) {
        arm.annotations = json(['api', 'repos/' + repo + '/check-runs/' + 번호확인(arm.databaseId) + '/annotations']);
      }
      if (배정실패(arm)) run.source = 원천읽기(run, id, 'win32-x64');
    }
    const 예비 = 재시도판정(run, [], repo);
    if (!예비.재시도) return 예비;
    const 목록 = 목록읽기();
    const 결과 = 재시도판정(run, 최근읽기(id, 목록), repo);
    if (실행 && 결과.재시도) {
      // 다른 실행의 로그를 대조하던 사이에 새 요청이 들어온 경우에도 중복을 피한다.
      const 변경 = 목록읽기().filter(row => 후보실행(row) &&
        !목록.some(앞 => 앞.databaseId === row.databaseId && 앞.status === row.status && 앞.conclusion === row.conclusion));
      const 직전 = 재시도판정(run, 최근읽기(id, 변경), repo);
      if (!직전.재시도) return 직전;
      결과.응답 = gh(결과.명령.slice(1));
    }
    return 결과;
  }
  return { 보기, 원천읽기, 재시도 };
}

// 실행 artifact에는 동결 원문이 없다. 움직이는 가지 끝 대신 실제로 지은 커밋만 별도 폴더에 받는다.
function 동결받기(집, repo, source) {
  const 사본 = path.join(집, 'pc');
  fs.mkdirSync(사본);
  const git = (...args) => 실행파일('git', ['-c', 'core.autocrlf=false', ...args], 사본);
  git('init', '--quiet');
  git('fetch', '--quiet', '--depth=1', '--no-tags', 'https://github.com/' + repo + '.git', source);
  확인(git('rev-parse', 'FETCH_HEAD') === source.toLowerCase(), '가져온 커밋이 빌드 원천과 다릅니다.');
  git('restore', '--source=' + source, '--worktree', '--', 'unified/release-input.json', 'unified/source');
  return path.join(사본, 'unified');
}
function 설치파일검사(방, target, spec) {
  const 파일 = path.join(방, 'build-report.json');
  확인(fs.lstatSync(파일).isFile() && fs.statSync(파일).size <= (16 << 20), '빌드 보고서의 형식이나 크기를 확인하세요.');
  const 보고 = 읽기(파일);
  for (const key of ['version', 'buildId', 'sourceHash']) 확인(보고[key] === spec[key], target + ' ' + key + ' 불일치');
  const [platform, arch] = target.split('-'), win = platform === 'win32';
  const a = 보고.artifact;
  확인(보고.ok && a?.platform === platform && a.arch === arch, target + ' 대상 불일치');
  const 이름 = 'SYNK-Platform-Preview-' + spec.version + '-Signal-' + (win ? 'win' : 'mac') + '-' + arch + (win ? '.exe' : '.dmg');
  const 폴더 = path.join(방, win ? 'signal' : 'dist');
  확인(fs.lstatSync(폴더).isDirectory(), target + ' 설치 폴더 오류');
  const 설치 = path.join(폴더, 이름), 정보 = fs.lstatSync(설치);
  확인(정보.isFile() && 정보.size > 0 && 정보.size === a.bytes, target + ' 파일 크기 불일치');
  확인(빌더.sha(설치) === a.sha256, target + ' SHA-256 불일치');
  return { 파일, 설치, 이름 };
}

function 합치기(id, armId, 출력, 실행, repo, gh, api, deps) {
  확인(출력?.trim(), '--출력 폴더가 필요합니다.');
  const 원래 = api.보기(id);
  확인(원래.workflowName === 흐름명 && 원래.status === 'completed' && 성공(원래, 'win32-x64') && 성공(원래, 'darwin-x64'),
    '원래 실행의 Windows와 Intel Mac 검사 결과를 확인하세요.');
  const source = api.원천읽기(원래, id, 'win32-x64');
  확인(커밋꼴.test(source), '원래 실행의 빌드 원천 커밋을 확인할 수 없습니다.');
  if (armId) {
    확인(!앞실행검사(원래), 'Apple Silicon만 취소된 원래 실행이 필요합니다.');
    const 다시 = api.보기(armId);
    확인(다시.workflowName === 흐름명 && 다시.status === 'completed' && 다시.conclusion === 'success' &&
      성공(다시, 'darwin-arm64') && 재시도형태(다시), 'arm64-26 재시도 성공을 확인할 수 없습니다.');
    확인(api.원천읽기(다시, armId, 'darwin-arm64') === source, '재시도의 원천 커밋이 다릅니다.');
  } else 확인(원래.conclusion === 'success' && 성공(원래, 'darwin-arm64'), 'Apple Silicon이 성공한 --arm64-run이 필요합니다.');
  const 집 = path.resolve(출력), installers = path.join(집, 'installers'), output = path.join(집, 'preview.json');
  const 대상 = Object.entries(대상들).map(([target, { artifact }]) => ({
    target, artifact, runId: target === 'darwin-arm64' && armId ? armId : id, 방: path.join(집, 'build', target),
  }));
  const 다음명령 = ['node', 'desktop/tools/publish-platform-release.cjs', '--manifest=' + output, '--artifacts=' + installers,
    '--public=<공개 저장소>', '--client=<홈페이지 원천>/site-v10/desktop-release.js', '--website=<홈페이지 원천>'];
  const 결과 = { 실행, source, 대상, 다음명령 };
  if (!실행) return 결과;
  fs.mkdirSync(집, { recursive: true });
  확인(fs.lstatSync(집).isDirectory() && !fs.readdirSync(집).length, '다른 판과 섞이지 않게 빈 출력 폴더를 지정하세요.');
  fs.mkdirSync(path.join(집, 'build'));
  const release = (deps.동결받기 ?? 동결받기)(집, repo, source);
  const spec = 빌더.validateSnapshot(release);
  const 자료 = 대상.map(({ target, runId, artifact, 방 }) => {
    gh(['run', 'download', runId, '--repo', repo, '--name', artifact, '--dir', 방]);
    return 설치파일검사(방, target, spec);
  });
  fs.mkdirSync(installers);
  for (const { 설치, 이름 } of 자료) fs.copyFileSync(설치, path.join(installers, 이름), fs.constants.COPYFILE_EXCL);
  const { manifest, ...검증 } = 조립도구.assemble({ release, reports: 자료.map(x => x.파일), artifactRoot: installers, output });
  확인(검증.ok && 검증.verification.length === 3, '설치판 취합 검증 실패');
  let 파일차이;
  try { 파일차이 = 차이도구.formatGap(차이도구.findGap({ release: 차이도구.folderRelease(release, '이번에 조립한 판') })); }
  catch (e) { 파일차이 = '동결 파일 비교를 마치지 못했습니다. ' + e.message; }
  return { ...결과, 검증, 파일차이 };
}

export function main(argv, deps = {}) {
  const [명령, ...args] = argv;
  확인(['점검', '재시도판정', '합치기'].includes(명령), '점검, 재시도판정 <runId>, 합치기 <runId> 중 하나를 지정하세요.');
  const 표시 = { type: 'boolean' }, 값 = { type: 'string' };
  const { values: 옵션, positionals } = parseArgs({ args, allowPositionals: true, options: {
    json: 표시, ...(명령 === '점검' ? { 저장소: 값 } : { 실행: 표시, 미리보기: 표시, 저장소이름: 값 }),
    ...(명령 === '합치기' ? { 'arm64-run': 값, 출력: 값 } : {}),
  } });
  확인(!(옵션.미리보기 && 옵션.실행) && positionals.length === Number(명령 !== '점검'), '대상과 실행 옵션을 확인하세요.');
  if (명령 === '점검') return 점검(옵션.저장소);
  const repo = 옵션.저장소이름 ?? 기본저장소, id = 번호확인(positionals[0]);
  const gh = deps.gh ?? (인자 => 실행파일('gh', 인자));
  const api = github(repo, gh);
  if (명령 === '재시도판정') return api.재시도(id, !!옵션.실행);
  return 합치기(id, 옵션['arm64-run'] && 번호확인(옵션['arm64-run']), 옵션.출력, !!옵션.실행, repo, gh, api, deps);
}

if (import.meta.main) {
  const json = process.argv.includes('--json');
  try {
    const 결과 = main(process.argv.slice(2));
    if (결과.ok === false) process.exitCode = 1;
    if (json) fs.writeSync(1, JSON.stringify(결과) + '\n');
    else if (결과.체크리스트) console.log(결과.체크리스트.join('\n'));
    else if (결과.이유) console.log([결과.이유, 결과.명령?.join(' '), 결과.응답].filter(Boolean).join('\n'));
    else {
      console.table(결과.대상);
      if (결과.검증) console.log(결과.검증.manifestFile, '\n', 결과.파일차이);
      console.log('취합 검증 후 운영 키로 서명하고 공개할 때 쓸 명령\n' + 결과.다음명령.map(x => x.includes(' ') ? '"' + x + '"' : x).join(' '));
    }
  } catch (e) {
    process.exitCode = 1;
    if (json) fs.writeSync(1, JSON.stringify({ ok: false, 오류: e.message }) + '\n');
    else console.error(e.message);
  }
}
