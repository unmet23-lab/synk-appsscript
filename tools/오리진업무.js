'use strict';

// Claude Code와 Codex의 공용 입구. 공개 가능한 독립 과제를 표준 입력으로 받는다.
// 브라우저, 계정 대기열과 보냄 표시는 아르곤웹이 맡는다. 파일 첨부와 API 대체 호출은 없다.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomBytes } = require('node:crypto');
const { execFile } = require('node:child_process');
const 실행파일 = require('node:util').promisify(execFile);
const 웹 = require('./아르곤웹.js');
const { 아르곤웹돌리기 } = require('./lib/카본웹부르기.js');
const { 웹먼저인가 } = require('./lib/카본웹먼저.js');
const { 전부막힘 } = require('./lib/오리진웹상태.js');
const { 후보조회, 배정계획 } = require('./lib/오리진배정.js');
const { 구독대체 } = require('./lib/오리진구독대체.js');

const 샌드박스 = path.join(os.homedir(), 'workspace', 'mcp-sandbox');
const 기본폴더 = path.join(샌드박스, 'origin-tasks');
const 번호꼴 = /^[a-f0-9]{24}$/;
const 안내 = 'UTF-8 표준 입력으로 한 건은 --공개업무 또는 --미리보기, 독립적인 글 2~5개의 JSON 배열은 --병렬업무, 업무와 예상초를 담은 객체는 --자동배정, 다섯 건을 함께 시작하려면 --동시출발, 기존 요청은 --회수 <번호>를 쓴다.';

function 공개문안(글) {
  const 본문 = String(글 || '').replace(/\r\n?/g, '\n').trim();
  if (!본문 || 본문.length > 3600 || /[\x00-\x08\x0b-\x1f\ufffd]/.test(본문)) throw Error('공개 과제를 1~3600자의 글로 정리해 주세요.');
  // 공개 여부는 의뢰하는 세션이 먼저 판단한다. 흔한 누락은 디스크에 쓰기 전 한 번 더 거른다.
  const 검사 = 본문.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '');
  if (/@|\.env\b|\.ssh\b|\.aws\b|[a-z]:[\\/]|\\\\|(?:^|[\s"'(])(?:~?\/|\.\.?[\\/])|file:|localhost|127\.0\.0\.1|::1|https?:\/\/\S*[?#]|(?:user data|cookies?|로그인 정보|브라우저 데이터)/i.test(검사)
    || /api[-_ ]?key|api\s*키|비밀번호|암호키|개인키|인증\s*토큰|authorization|bearer\s|password|token\s*[:=]|secret\s*[:=]|private key|ssh-|(?:AIza|gh[pousr]_|sk-|xox[baprs]-)[a-z0-9_-]{10,}|\b[\w-]{36,}\b/i.test(검사)
    || /01[016789][ -]?\d{3,4}[ -]?\d{4}|\d{6}[- ]?[1-8]\d{6}|(?:\d[ -]?){15,19}/.test(검사)) throw Error('계정, 비밀값, 개인정보 또는 로컬 주소로 보이는 내용이 있어 전송하지 않았습니다.');
  return 본문;
}

function 작업내용(글, 번호) {
  const 본문 = 공개문안(글);
  const prompt = [
    '일회성 분석 과제입니다. 아래 글만 자료로 사용하세요. 외부 작업, 앱이나 파일 접근, 메시지 전송, 예약은 하지 마세요.',
    '완료한 뒤 최종 답만 한국어로 쓰세요. 첫 줄은 START-' + 번호 + ', 마지막 줄은 END-' + 번호 + ' 로 각각 한 줄에 표시하세요.',
    '', 본문,
  ].join('\n');
  return { 태스크: true, files: [], prompt, out: '답.md', head: '오리진 태스크', answerMin: 20 };
}

// 고정된 폴더와 파일만 쓴다. 회수 번호를 경로로 해석하거나 연결된 다른 파일을 열지 않는다.
function 자리확인(자리, 폴더) {
  const 상태 = fs.lstatSync(자리, { throwIfNoEntry: false });
  if (!상태) return false;
  if (폴더 ? !상태.isDirectory() : !상태.isFile() || 상태.nlink !== 1) throw Error('태스크 저장 위치를 확인해 주세요.');
  return true;
}

// 가족 공유 화면과 대조한 계정만 이 PC에 등록한다. 줄 번호가 다른 계정으로 바뀌어도 넘기지 않는다.
function 태스크인자(폴더, 표시) {
  const 파일 = path.join(폴더, 'family.json');
  if (!자리확인(파일, false)) throw Error('가족 계정 설정이 없습니다. 보내지 않았습니다.');
  let 등록;
  try { 등록 = JSON.parse(fs.readFileSync(파일, 'utf8')); }
  catch { throw Error('가족 계정 설정을 읽지 못했습니다. 보내지 않았습니다.'); }
  if (!Array.isArray(등록) || !등록.length ||
      등록.some(x => typeof x?.key !== 'string' || !/^[a-z]$/.test(x.key) || typeof x?.id !== 'string' || !/^[a-f0-9]{64}$/.test(x.id)) ||
      new Set(등록.map(x => x.key)).size !== 등록.length || new Set(등록.map(x => x.id)).size !== 등록.length) {
    throw Error('가족 계정 설정을 확인해 주세요. 보내지 않았습니다.');
  }
  const 대상 = 표시 ? 등록.filter(x => 'gemini-' + x.key === 표시.줄 && x.id === 웹.태스크계정값(표시.계정이름)) : 등록;
  if (!대상.length) throw Error('기존 태스크를 접수한 가족 계정 확인 필요. 다른 계정으로 보내지 않았습니다.');
  return ['--줄', 대상.map(x => x.key).join(','), '--태스크대조', 대상.map(x => x.id).join(',')];
}

function 결과읽기(out, 번호) {
  const 원문 = fs.readFileSync(out, 'utf8');
  const 대화 = /^대화: (https:\/\/gemini\.google\.com\/(?:u\/\d+\/)?app\/[a-f0-9]+)\s*$/m.exec(원문.split('\n')[2] || '')?.[1];
  const 답 = 웹.태스크본문(웹.답파일몸(원문), 번호);
  if (!대화 || !답) return { 상태: '확인필요', 번호, 대화, 사유: '해당 태스크의 최종 답을 확인하지 못했습니다. 다시 보내지 마세요.' };
  return { 상태: '완료', 번호, 대화, 답 };
}

function 구독답(파일, 번호) {
  const 답 = 웹.태스크본문(fs.readFileSync(파일, 'utf8'), 번호);
  return 답 ? { 상태: '완료', 번호, 통로: 'AGY', 답 }
    : { 상태: '확인필요', 번호, 통로: 'AGY', 사유: '구독 응답 확인 필요. 재전송하지 않습니다.' };
}

// 같은 일괄 접수에서 구독 실행기를 한꺼번에 여러 개 띄우지 않는다.
let 구독순서 = Promise.resolve();
function 차례대로(실행) {
  const 완료 = 구독순서.then(실행);
  구독순서 = 완료.catch(() => {});
  return 완료;
}

async function 분배({ 글, 회수, 미리보기 = false, 병렬 = false }, {
  폴더 = 기본폴더, 실행 = 아르곤웹돌리기, 사용 = 웹먼저인가, 알림 = () => {}, 출발전,
  막힘 = 폴더 === 기본폴더 ? 전부막힘 : () => false, 대체 = 구독대체,
  접수 = { 시각: Date.now() }, 조회 = 폴더 === 기본폴더 ? 후보조회 : null,
} = {}) {
  if (회수 !== undefined && !번호꼴.test(회수)) throw Error('회수 번호를 확인해 주세요.');
  const 번호 = 회수 || randomBytes(12).toString('hex');
  const dir = path.join(폴더, 번호);
  const 작업파일 = path.join(dir, '업무.json');
  const out = path.join(dir, '답.md');
  const 구독파일 = path.join(dir, '구독답.txt');
  const 표시 = 웹.표시경로(out);
  const 내용 = 회수 ? null : 작업내용(글, 번호);
  if (미리보기) return { 상태: '미리보기', 내용 };
  if (폴더 === 기본폴더 && (!자리확인(path.dirname(샌드박스), true) || !자리확인(샌드박스, true))) return { 상태: '로컬', 사유: '승인된 작업 폴더가 없습니다.' };
  자리확인(폴더, true);
  if (회수) {
    if (!자리확인(dir, true) || !자리확인(작업파일, false)) throw Error('이 번호에 해당하는 의뢰가 없습니다.');
    if (자리확인(out, false)) return 결과읽기(out, 번호);
    if (자리확인(구독파일, false)) return 구독답(구독파일, 번호);
    if (!자리확인(표시, false) || !웹.대화아이디(웹.표시읽기(out)?.대화)) return { 상태: '확인필요', 번호, 사유: '기록된 대화 주소가 없어 다시 보내지 않았습니다.' };
  }
  if (!사용()) return { 상태: '로컬', 사유: '현재 환경에서 Gemini 웹을 사용할 수 없습니다.' };
  if (!자리확인(path.join(폴더, 'family.json'), false)) {
    return { 상태: 회수 ? '확인필요' : '로컬', ...(회수 ? { 번호 } : {}), 사유: '등록된 가족 계정 설정이 없습니다.' };
  }
  const 계정인자 = 태스크인자(폴더, 회수 ? 웹.표시읽기(out) : null);
  // 묶음 안에서는 한 번만 읽는다. 접수 후 바뀐 명단이나 휴식은 실행기가 다시 확인한다.
  if (!회수 && 조회 && !Object.hasOwn(접수, '후보')) 접수.후보 = 조회(웹.차례경로(), 계정인자[1]);
  if (!회수) {
    fs.mkdirSync(폴더, { recursive: true });
    fs.mkdirSync(dir);
    fs.writeFileSync(작업파일, JSON.stringify(내용, null, 2), { flag: 'wx' });
  } else {
    const 기록 = JSON.parse(fs.readFileSync(작업파일, 'utf8'));
    const 원문 = 기록.prompt.split('\n').slice(3).join('\n');
    if (JSON.stringify(작업내용(원문, 번호)) !== JSON.stringify(기록)) throw Error('의뢰 기록이 변경돼 중단했습니다.');
  }
  알림('오리진 태스크 ' + 번호 + (회수 ? ' 결과 확인' : 출발전 ? ' 동시출발 접수' : ' 대기열 등록'), 번호);
  const 동료 = 출발전 && !회수 ? await 출발전(계정인자, 웹.줄이름([{ out }])) : null;
  // 웹을 호출하기 전에만 나눈다. 웹을 한번이라도 시도했거나 회수 중인 건은 구독으로 재전송하지 않는다.
  if (!회수 && 막힘(계정인자)) {
    const 대체결과 = await 차례대로(async () => {
      const 재확인 = () => 자리확인(dir, true) && 자리확인(작업파일, false)
        && JSON.stringify(태스크인자(폴더, null)) === JSON.stringify(계정인자)
        && !자리확인(표시, false) && !자리확인(out, false) && !자리확인(구독파일, false);
      if (!재확인()) throw Error('기존 접수나 등록 변경 확인 필요');
      if (!막힘(계정인자)) return null;
      const 대체방 = path.join(dir, '구독');
      fs.mkdirSync(대체방);
      try {
        const 원문 = await 대체({ prompt: 내용.prompt, dir: 대체방, 인자: 계정인자,
          재확인: () => 재확인() && 막힘(계정인자) });
        fs.writeFileSync(구독파일, 원문, { flag: 'wx' });
        return 구독답(구독파일, 번호);
      } catch {
        return { 상태: '로컬', 번호, 통로: '현재 세션', 사유: '웹 전송 전 전체 중지, AGY 답 미확인. 현재 세션에서 직접 처리하고 외부에 재전송하지 마세요.' };
      }
    });
    if (대체결과) return 대체결과;
  }
  const 인자 = [require.resolve('./아르곤웹.js'), 회수 ? '읽기' : '보내기', 작업파일, '--역할', '기본', ...계정인자];
  if (!회수 && 조회) {
    인자.push('--태스크접수', String(접수.시각), '--태스크부하', 접수.후보?.부하 || '미상');
    const 우선 = 출발전 ? 접수.출발우선 : 접수.후보?.우선;
    if (우선) 인자.push('--태스크우선', 우선);
    if (출발전) 인자.push('--태스크묶음', '동시');
  }
  if (동료) 인자.push('--동시표', 동료);
  if (병렬 && !회수) 인자.push('--태스크병렬', 병렬);
  const { 꼬리 } = await 실행({ 작업파일, 인자, 표시파일: 표시, 보낸뒤ms: 25 * 60000 });
  if (자리확인(out, false)) return 결과읽기(out, 번호);
  const 사유 = /권한 창|권한창|permission prompt|초기 안내 승인 필요/i.test(꼬리) ? '권한 확인 필요' :
    /사용량 한도|한도에 도달/.test(꼬리) ? '웹 한도 도달' :
    /가족 계정 대기/.test(꼬리) ? '현재 사용할 수 있는 가족 계정 없음' :
    /로그인|계정이 |계정 확인 필요/.test(꼬리) ? '로그인 확인 필요' : '웹 태스크 결과 미확인';
  const 보냄 = 자리확인(표시, false);
  const 대기 = 보냄 && 웹.대화아이디(웹.표시읽기(out)?.대화) && !사유.includes('확인 필요');
  return { 상태: 대기 ? '대기' : 보냄 || 사유.includes('확인 필요') ? '확인필요' : '로컬', 번호, 사유 };
}

// 한 묶음에서 한 번만 확인한다. 이 동안 어느 계정에도 표를 두지 않는다.
async function 다섯자리(키) {
  const 시작 = performance.now();
  const { stdout } = await 실행파일('python', ['-B', '-X', 'utf8',
    require.resolve('./lib/태스크차례.py'), 웹.차례경로(), '--group-ready', 키],
    { windowsHide: true, timeout: 255000, maxBuffer: 16384 });
  const 상태 = stdout.trim();
  if (!['ready', 'precheck', 'staged', 'handover', 'timeout', 'unavailable'].includes(상태)) throw Error('동시 출발 상태 확인 필요');
  return { 상태, 대기ms: Math.round(performance.now() - 시작) };
}

async function 동시분배(글들, 설정 = {}) {
  if (!Array.isArray(글들) || 글들.length < 2 || 글들.length > 5 || !Array.from(글들).every(x => typeof x === 'string')) throw Error(안내);
  // 전부 검사하기 전에는 첫 건도 넘기지 않는다. 한 건이 실패해도 다른 결과는 입력 순서대로 보존한다.
  const 목록 = 글들.map(공개문안);
  if (new Set(목록.map(x => x.normalize('NFKC').replace(/\s+/g, ' '))).size !== 목록.length) throw Error('같은 업무가 두 번 들어 있습니다.');
  let 출발;
  const { 순번, 차등 } = 배정계획(목록, 설정.예상초);
  설정 = { ...설정, 접수: { 시각: Date.now() } };
  if (설정.동시출발) {
    if (목록.length !== 5) throw Error('동시출발은 독립적인 업무 다섯 건에만 쓸 수 있습니다.');
    const { 폴더 = 기본폴더, 출발확인 = 폴더 === 기본폴더 ? 다섯자리 : null,
      조회 = 폴더 === 기본폴더 ? 후보조회 : null } = 설정;
    const 준비 = [];
    let 함께;
    const 출발전 = (계정인자, 표) => {
      준비.push({ 계정: JSON.stringify(계정인자), 표 });
      // 업무 번호는 즉시 발급한다. 공용 대기표는 다섯 자리가 준비된 뒤 함께 받는다.
      함께 ??= Promise.resolve().then(async () => {
        if (준비.length !== 5) throw Error('동시출발 준비 미완료');
        const 등록 = 태스크인자(폴더, null);
        if (준비.some(x => x.계정 !== JSON.stringify(등록))) throw Error('등록 변경');
        const 표들 = 준비.map(x => x.표);
        if (new Set(표들).size !== 5) throw Error('동시출발 번호표 중복');
        const 다섯 = 등록[1].split(',').length === 5;
        if (다섯 && 출발확인) {
          const { 상태, 대기ms } = await 출발확인(등록[1]);
          // 접수 때의 부하는 그대로 기록한다. 실제 등록 직전에 한 번만 다시 보고
          // 먼저 열리는 자리를 긴 업무에 대응한다. 공용 표의 순서와 결과 순서는 그대로다.
          if (차등 && 조회 && ['precheck', 'staged', 'handover'].includes(상태)) {
            설정.접수.출발우선 = 조회(웹.차례경로(), 등록[1])?.우선;
          }
          if (JSON.stringify(태스크인자(폴더, null)) !== JSON.stringify(등록)) throw Error('대기 중 등록 변경');
          const 이유 = { ready: '다섯 자리 확인', precheck: '교대 중 사전 확인', staged: '선행 배정 후 사전 확인', handover: '대기 상한 후 교대 확인', timeout: '대기 상한' };
          출발 = { 이유: 이유[상태] || '가용 계정 변경', 대기ms };
          // 상한에서도 선행 웹 작업과 교대만 남으면 같은 다섯 표로 바로 등록한다.
          return ['ready', 'precheck', 'staged', 'handover'].includes(상태) ? 표들.join(',') : null;
        }
        출발 = { 이유: 다섯 ? '즉시 대기열 등록' : '일반 배정', 대기ms: 0 };
        return 다섯 ? 표들.join(',') : null;
      });
      return 함께;
    };
    설정 = { ...설정, 출발전 };
  }
  const 결과 = await Promise.all(목록.map(async (글, i) => {
    let 번호;
    try {
      return await 분배({ 글, 병렬: `${순번[i]}/${목록.length}` }, { ...설정, 알림: (말, id) => {
        번호 = id;
        설정.알림?.(`[${i + 1}/${목록.length}] ${말}`, id);
      } });
    } catch {
      return 번호 ? { 상태: '확인필요', 번호, 사유: '처리 중단. 다시 보내지 말고 이 번호로만 확인하세요.' }
        : { 상태: '로컬', 사유: '전송 전 등록과 작업 위치 확인 필요' };
    }
  }));
  const 상태 = ['확인필요', '로컬', '대기'].find(s => 결과.some(r => r.상태 === s)) || '완료';
  return { 상태, 결과, ...(출발 ? { 출발 } : {}) };
}

function 자동배정(입력, 설정 = {}) {
  if (!Array.isArray(입력?.업무) || Object.keys(입력).some(k => !['업무','동시출발','예상초'].includes(k)) ||
      ![undefined,true,false].includes(입력.동시출발)) throw Error(안내);
  return 동시분배(입력.업무, { ...설정, 동시출발: 입력.동시출발 === true, 예상초: 입력.예상초 });
}

async function main(args) {
  const [명령, 번호] = args;
  const 회수 = 명령 === '--회수';
  if (회수 ? args.length !== 2 : (args.length !== 1 || !['--공개업무', '--병렬업무', '--동시출발', '--자동배정', '--미리보기'].includes(명령) || process.stdin.isTTY)) throw Error(안내);
  const 글 = 회수 ? undefined : fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, '');
  const 설정 = { 알림: s => console.error(s) };
  let r;
  if (명령 === '--병렬업무' || 명령 === '--동시출발' || 명령 === '--자동배정') {
    let 목록;
    try { 목록 = JSON.parse(글); } catch { throw Error(안내); }
    r = 명령 === '--자동배정' ? await 자동배정(목록, 설정) : await 동시분배(목록, { ...설정, 동시출발: 명령 === '--동시출발' });
  } else r = await 분배({ 글, 회수: 번호, 미리보기: 명령 === '--미리보기' }, 설정);
  console.log(JSON.stringify(r));
  if (!['완료', '미리보기'].includes(r.상태)) process.exitCode = r.상태 === '대기' ? 3 : 2;
}

if (require.main === module) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 2; });
module.exports = { 분배, 동시분배, 자동배정, 공개문안, 작업내용, 결과읽기, 태스크인자 };
