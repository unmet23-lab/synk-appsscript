#!/usr/bin/env node
'use strict';
/**
 * 아침 9시 경량 점검(2026-12-01, 추천안 A) — 하루 480번 돌던 헤르메스 5분 감시·15분 진단·고침 대신
 * 매일 09:00 KST 하루 한 번 핵심 3가지(PC 백업, 회사 SNS 연결·수집, 운영 사본) + git 잠금 치움 안내만 점검한다.
 *
 * - AI 호출 없음. overview.cjs의 검증 함수들과 되살리기.js를 재사용한다.
 * - 문제가 0건이면 아무것도 보내지 않는다.
 * - 문제가 1건 이상 있으면 tools/lib/텔레그램보내기.js로 무음(silent: true) 1통만 보낸다(하루 1통 중복 방지).
 * - 12-02: 30일 지난 미참조 현장 노트 절이 하나라도 있으면 tools/현장노트닫기.js로 지난기록에 옮겨 올린다(성공·건너뜀은 알리지 않음).
 *   14일 넘게 손대지 않은 C 드라이브 작업 사본이 있으면 1줄로 알린다(지우지 않는다).
 * - 12-02: 워크플로우 계기판 스냅샷을 워크스페이스에 하루 한 번 올린다(tools/워크플로우계기판.js syncToWorkspace).
 *   결과는 반환 요약의 workflowBoardSync에만 남기고, 실패해도 점검과 알림을 막지 않는다.
 * - 12-04: 끝 보고 없이 멈췄거나 시작하지 못한 Claude 앱 예약 작업을 지난 하루치 한 줄로 싣는다(tools/예약멈춤.js --json).
 *   10분마다 보던 감시 예약이 12-02에 꺼진 뒤로 아무도 보지 않았다(유호님 12-04 「웅」).
 * - 12-06: docs/_ops/만료감시.json과 OpenAI 검수조직 결제수단없음 확인(40일)의 만료 D-7과, 지금 Claude 앱 계정의
 *   주간 사용률 85% 이상(전환 추천 두 계정)을 한 줄씩 싣는다(tools/lib/만료계정점검.js).
 * - 12-07: 레이더 후속 처리(tools/레이더후속처리.js)를 돌려 새 PULSE 수주 브리프(영문 제안 초안 준비)와 새 AI 영상 엔진 공식 속보가
 *   있을 때만 한 줄씩 싣는다(0건이면 싣지 않는다). 마른실행이면 초안 · 큐 · 상태를 쓰지 않는다.
 * - 12-09: 같은 처리에서 나온 SHIFT 해외 B2B 리드(링크 없는 영문 콜드메일 초안, 발송 전)가 있으면 한 줄(shift-b2b-lead-radar)을 더 싣는다.
 * - 12-12: Claude CLI /usage 파서 카나리(tools/lib/CLI파서카나리.js)가 형식 변경을 보거나 연속 2일 건너뛰면 맨 앞에 한 줄 싣는다.
 * - 12-24: 홈페이지와 전화의 새 AI 상담을 한국어 요약으로 싣는다(tools/lib/상담묶음.mjs, 새 상담이 없는 날은 싣지 않는다).
 * - 12-22: 페이스북 예약이 표지를 못 넣고 걸린 편을 빠질 때마다 한 번 싣는다(tools/lib/게시표지점검.js).
 * - 12-25: GPT 앱(Codex) 예약이 사용량, 요금제, 로그인 때문에 빈손으로 끝나고 있으면 몇 개가 왜 멈췄는지 맨 앞에 싣는다(tools/클로드예약/회차조회.js).
 *
 * - 12-26: 현장 노트 닫기는 한 통을 보낸 뒤에 한다. PC가 붐빈 아침에 이 정리가 origin을 따라잡느라 13분을 붙잡아, 14분 한도에 한 통까지 끊겼다.
 *   정리가 멈춘 까닭은 다음 날 한 통에 싣는다(field-note-archive.json).
 *
 *   node tools/아침점검.js                실제 점검 + 백업 1회 되살리기 + 문제 시 무음 텔레그램
 *   node tools/아침점검.js --마른실행     되살리기·텔레그램 발송·상태 저장 없이 결과만 출력
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const overview = require('./hermes-synk/overview.cjs');
const { clean } = require('./hermes-synk/monitor.cjs');
const { 되살리기 } = require('./크레딧작업/되살리기.js');
const 텔레그램 = require('./lib/텔레그램보내기.js');
const 현장주입 = require('./현장주입.js');
const 기록닫기 = require('./기록닫기.js');
const 현장노트닫기 = require('./현장노트닫기.js');
const { 공용작업본 } = require('./lib/공용작업본.js');
const { 트랙들 } = require('./lib/트랙파일.js');
const { 기본점검방 } = require('./lib/아침점검경로.js');
const 만료계정점검 = require('./lib/만료계정점검.js');
const cli파서카나리 = require('./lib/CLI파서카나리.js');
const { 상태유효검사: 클로드갱신상태유효검사 } = require('./클로드로그인갱신.js');
const { 야간QA점검 } = require('./lib/야간QA점검.js');
const { GCS백업점검 } = require('./lib/GCS백업점검.js');
const { 게시표지점검 } = require('./lib/게시표지점검.js');
const { AI측정점검 } = require('./lib/AI측정점검.js');
const { 점검: CI고침점검, 걷기점검 } = require('./ci고침감시.js');
const { 고유엔진건강점검, 고유엔진상태경로, 고유엔진상태저장, 요약활성Taste예측 } = require('./lib/고유엔진점검.js');
const 레이더후속 = require('./레이더후속처리.js');

const 대상 = 'telegram:6017495834';
const 문서상한 = require('./lib/문서상한.js');
const 핵심문서상한 = [
  ...Object.entries(문서상한.바이트).map(([경로, 상한]) => ({ 경로, 단위: 'bytes', 상한, 표시: `${상한 / 1024}KB` })),
  ...Object.entries(문서상한.글자).map(([경로, 상한]) => ({ 경로, 단위: 'chars', 상한, 표시: `${상한.toLocaleString('en-US')}자` })),
];

/**
 * 24시간 넘은 %TEMP%/synk-* 임시 항목을 조용히 치운다(2026-12-02).
 * - .git이 들어 있는 활성 임시 워크트리와 지금 잠긴 폴더는 건드리지 않는다.
 */
function 임시폴더정리({ 폴더 = os.tmpdir(), 기준시간MS = 24 * 3600_000, 지금 = new Date() } = {}) {
  const 결과 = { 지움: 0, 건너뜀: 0 };
  if (!폴더 || !fs.existsSync(폴더)) return 결과;
  const 컷 = 지금.getTime() - 기준시간MS;
  let 목록 = [];
  try { 목록 = fs.readdirSync(폴더); } catch { return 결과; }
  for (const 이름 of 목록) {
    if (!이름.startsWith('synk-')) continue;
    const 길 = path.join(폴더, 이름);
    let st;
    try { st = fs.lstatSync(길); } catch { continue; }
    if (st.mtimeMs >= 컷) continue;
    // 활성 임시 워크트리는 .git 파일/폴더가 있으므로 건드리지 않는다.
    if (st.isDirectory() && fs.existsSync(path.join(길, '.git'))) {
      결과.건너뜀 += 1;
      continue;
    }
    try {
      fs.rmSync(길, { recursive: true, force: true });
      결과.지움 += 1;
    } catch {
      결과.건너뜀 += 1;
    }
  }
  return 결과;
}

/**
 * 늘 읽는 핵심 문서 크기 상한, 결정·트랙 장부 형식 깨짐, 거대 현장 노트 비대화를 빠르게 점검한다(2026-12-02).
 * 문제가 없으면 빈 배열을 돌려준다.
 */
function 문서건강점검({ 뿌리 = path.join(__dirname, '..'), 오늘 } = {}) {
  const 문제 = [];
  if (!뿌리 || !fs.existsSync(뿌리)) return 문제;

  for (const x of 핵심문서상한) {
    const 길 = path.join(뿌리, x.경로);
    if (!fs.existsSync(길)) continue;
    try {
      const 글 = fs.readFileSync(길, 'utf8').replace(/\r\n/g, '\n');
      const 값 = x.단위 === 'chars' ? 글.length : Buffer.byteLength(글, 'utf8');
      if (값 > x.상한) {
        const 현재 = x.단위 === 'chars' ? `${값.toLocaleString('en-US')}자` : `${(값 / 1024).toFixed(1)}KB`;
        문제.push(`${x.경로} ${현재}(상한 ${x.표시} 초과)`);
      }
    } catch { /* ignore */ }
  }

  const 결정길 = path.join(뿌리, 'docs', '_ops', '결정.md');
  if (fs.existsSync(결정길)) {
    try {
      const r = 기록닫기.결정넘기기(fs.readFileSync(결정길, 'utf8'), () => null, { 오늘 });
      const 깨짐수 = (r?.셈?.못읽음 || 0) + (r?.셈?.깨짐 || 0);
      if (깨짐수 > 0) 문제.push(`결정.md 못 읽은/깨진 행 ${깨짐수}건`);
    } catch { /* ignore */ }
  }

  for (const 장 of 트랙들) {
    try {
      const r = 기록닫기.트랙닫기(fs.readFileSync(path.join(뿌리, 장), 'utf8'), null, { 오늘 });
      if ((r?.남김?.length || 0) > 10) 문제.push(`${path.basename(장)} 닫힘 형식 어긋난 줄 ${r.남김.length}건`);
    } catch { /* ignore */ }
  }

  const 노트방 = path.join(뿌리, 'docs', '현장노트');
  if (fs.existsSync(노트방)) {
    try {
      for (const 이름 of fs.readdirSync(노트방).filter((f) => f.endsWith('.md') && f !== 'README.md').sort()) {
        const 글 = fs.readFileSync(path.join(노트방, 이름), 'utf8').replace(/\r\n/g, '\n');
        const 줄수 = 글.split('\n').length;
        const 절 = /^## 먼저 볼 것[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(글)?.[1] || '';
        const 항목수 = 절.split('\n').filter((l) => /^- /.test(l)).length;
        if (줄수 > 3500 || 항목수 > 15) {
          문제.push(`현장노트/${이름} 비대화(${줄수}줄 · 먼저볼것 ${항목수}개)`);
        }
      }
    } catch { /* ignore */ }
  }

  return 문제;
}

/** 사본 폴더가 가리키는 gitdir(.git 파일의 gitdir: 줄, 폴더면 그 폴더). 못 읽으면 null. */
function gitdir찾기(사본) {
  const 점git = path.join(사본, '.git');
  try {
    const st = fs.statSync(점git);
    if (st.isDirectory()) return 점git;
    const m = /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(점git, 'utf8'));
    return m ? path.resolve(사본, m[1]) : null;
  } catch { return null; }
}

/**
 * 14일 넘게 손대지 않은 C 드라이브 git 작업 사본을 찾는다(2026-12-02). 알리기만 하고 지우지 않는다.
 * - `git -C <저장소> worktree list --porcelain`의 C: 사본 가운데 주 저장소 본체 · 운영 사본(\AppData\Local\SYNK\ops\) · 없는 폴더는 뺀다.
 * - 마지막 활동 = max(사본 폴더, gitdir의 index · HEAD)의 mtime. 폴더 안을 걷지 않아 사본이 많아도 빠르다.
 * 돌려주는 것: [{ 경로, 이름, 경과일, 잠김 }] — 오래된 순. 드라이브식은 시험용이다(리눅스 CI의 임시 폴더는 C:가 아니다).
 */
function 오래된사본점검({ 저장소, 기준일수 = 14, 지금 = new Date(), git실행, 드라이브식 = /^c:[/\\]/i } = {}) {
  const 뿌리 = path.resolve(저장소 || 공용작업본(path.join(__dirname, '..')));
  const 부르기 = git실행 || ((인자) => {
    const r = spawnSync('git', 인자, { encoding: 'utf8', windowsHide: true, timeout: 60_000, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } });
    return r.status === 0 ? (r.stdout || '') : '';
  });
  let 출력 = '';
  try { 출력 = String(부르기(['-C', 뿌리, 'worktree', 'list', '--porcelain']) || ''); } catch { return []; }
  const 사본들 = [];
  let 지금것 = null;
  for (const 줄 of 출력.split(/\r?\n/)) {
    if (줄.startsWith('worktree ')) { 지금것 = { 경로: 줄.slice(9).trim(), 잠김: false }; 사본들.push(지금것); }
    else if (지금것 && /^locked(\s|$)/.test(줄)) 지금것.잠김 = true;
  }
  const 기준MS = 기준일수 * 86400_000;
  const 주본 = path.basename(뿌리).toLowerCase();
  // 같은 폴더를 짧은 이름(RUNNER~1) · 정션 · 슬래시 차이로 다르게 적어도 주 저장소로 알아본다
  const 실경로 = (p) => { try { return fs.realpathSync.native(p); } catch { return p; } };
  const 비교꼴 = (p) => p.toLowerCase().replace(/\//g, '\\');
  const 주본들 = new Set([비교꼴(뿌리), 비교꼴(실경로(뿌리))]);
  const 결과 = [];
  for (const w of 사본들) {
    if (!드라이브식.test(w.경로)) continue;
    const 절대 = path.resolve(w.경로);
    const 비교 = 비교꼴(절대);
    if (주본들.has(비교) || 주본들.has(비교꼴(실경로(절대)))) continue;
    if (비교.includes('\\appdata\\local\\synk\\ops\\')) continue;
    let st;
    try { st = fs.statSync(절대); } catch { continue; }
    if (!st.isDirectory()) continue;
    let 마지막 = st.mtimeMs;
    const gitdir = gitdir찾기(절대);
    if (gitdir) for (const f of ['index', 'HEAD']) { try { 마지막 = Math.max(마지막, fs.statSync(path.join(gitdir, f)).mtimeMs); } catch { /* 없음 */ } }
    const 지난MS = 지금.getTime() - 마지막;
    if (지난MS <= 기준MS) continue;
    // 사본 이름이 저장소 이름(SYNK-appsscript)이나 checkout처럼 흔하면 한 단계 위 폴더 이름으로 부른다
    const 끝 = path.basename(절대);
    const 이름 = [주본, 'synk-appsscript', 'checkout'].includes(끝.toLowerCase()) ? path.basename(path.dirname(절대)) : 끝;
    결과.push({ 경로: 절대, 이름, 경과일: Math.floor(지난MS / 86400_000), 잠김: w.잠김, 지난MS });
  }
  return 결과.sort((a, b) => b.지난MS - a.지난MS).map(({ 지난MS, ...x }) => x);
}

function kst날짜(now) {
  return new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

function 기본명령실행(cmd, args = []) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, timeout: 60_000 });
  return { code: r.status ?? 1, stdout: r.stdout || '', stderr: r.stderr || '' };
}

function JSON읽기(파일, 기본 = null) {
  try { return JSON.parse(fs.readFileSync(파일, 'utf8')); } catch { return 기본; }
}

function JSON쓰기(파일, 값) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = `${파일}.${process.pid}.tmp`;
  fs.writeFileSync(임시, JSON.stringify(값, null, 2) + '\n', 'utf8');
  fs.renameSync(임시, 파일);
}

// 영업은 일반 점검의 여덟 자리를 쓰지 않는다. 표시와 발송 영수증은 같은 목록을 사용한다.
const 영업알림 = new Set(['pulse-brief-radar', 'shift-b2b-lead-radar', 'inquiry-approval', 'cs-overdue', 'ai-consult', 'quote-follow']);
// 12-19 트랙 남은 일의 날짜 알림(tools/남은일날짜.js)도 여덟 자리를 쓰지 않고 맨 끝 「날이 된 남은 일」 칸에 따로 싣는다.
const 날짜알림 = (x) => x?.kind === 'track_due';
const 성적표알림 = (x) => x?.id === 'marketing-play-scoreboard';
// 12-24 AI 상담은 한국어 요약이 본문이라 자리가 남으면 긴 글로, 넘치는 날만 짧은 글로 싣는다.
const 상담알림 = (x) => x?.id === 'ai-consult';
const 날짜알림상한 = require('./남은일날짜.js').아침상한;
// 12-25 멈춘 것을 알리는 줄도 여덟 자리를 쓰지 않는다. 뒤에 모이는 탓에 실패한 예약이 12-16부터 아침 글에서 거의 날마다 가려졌다.
// 12-26 새벽 손님 걷기와 고침 회차의 결과도 여기 둔다. 12-24부터 사흘 내내 가려져, 손님 화면의 흠을 찾아 놓고 아무도 몰랐다.
const 멈춤알림 = new Set(['gpt-app-task-stalls', 'gpt-app-task-watch', 'outcome-watch', 'sched-task-failures', 'gcs-backup-health', 'claude-sched-health', 'walk-repair', 'ci-repair', 'nightly-qa-health']);
function 보고항목(목록) {
  const 기회 = 목록.filter(x => 영업알림.has(x.id));
  const 멈춤 = [...멈춤알림].flatMap(id => 목록.filter(x => x.id === id));
  // 둘을 더해 열두 줄까지면 영업과 날짜 칸이 모두 가득한 날에도 텔레그램 한도(4096자)를 넘지 않는다.
  const 일반 = 목록.filter(x => !영업알림.has(x.id) && !멈춤알림.has(x.id) && !날짜알림(x) && !성적표알림(x)).slice(0, Math.min(8, 12 - 멈춤.length));
  const 날 = 목록.filter(날짜알림);
  // 날이 된 줄은 상한까지, 일주일 넘게 묵은 줄의 수(track-due-older)는 늘 맨 끝에 싣는다.
  const 날표시 = [...날.filter(x => x.id !== 'track-due-older').slice(0, 날짜알림상한), ...날.filter(x => x.id === 'track-due-older')];
  // 이 단계에서 원래 우선 경보 여덟 개는 유지한다. 고객 문의와 영업 기회, 멈춘 것, 날이 된 남은 일은 별도다.
  return [...기회, ...목록.filter(성적표알림).slice(0, 1), ...멈춤, ...일반, ...날표시];
}

function 본문만들기(항목들, 되살림, 실적 = '') {
  const 머리 = ['SYNK · 아침 점검'];
  if (되살림?.예약) {
    머리.push(clean('- 백업 자동 재시작: ' + 되살림.예약 + ' (' + (되살림.결과 || '시작함') + ')', 150));
  }
  const 표시 = 보고항목(항목들);
  const 영업수 = 표시.filter(x => 영업알림.has(x.id)).length;
  const 날수 = 표시.filter(날짜알림).length;
  const 날넘침 = 항목들.filter(날짜알림).length - 날수;
  const 일반넘침 = 항목들.length - 표시.length - 날넘침;
  const 끝 = [];
  if (실적) 끝.push(clean(실적, 240));
  if (일반넘침 > 0) 끝.push('그 밖에 ' + 일반넘침 + '건 더 있어요.');
  if (날넘침 > 0) 끝.push('날이 된 남은 일이 ' + 날넘침 + '줄 더 있어요(node tools/남은일날짜.js).');

  const 항목짓기 = (상담길게) => 표시.map(x => ({
    제목: clean(x.title, 150),
    설명: 상담알림(x) && 상담길게 && x.longDetail ? clean(x.longDetail, 600) : clean(x.detail, 성적표알림(x) ? 800 : 날짜알림(x) ? 90 : 상담알림(x) ? 360 : 240),
    영업: 영업알림.has(x.id), 날짜: 날짜알림(x), 성적표: 성적표알림(x), 상담: 상담알림(x),
  }));
  let 항목 = 항목짓기(true);
  function 구성(일반상한, 제목상한 = 150, 날짜상한 = 90, 성적표상한 = 800) {
    const 줄들 = [...머리];
    if (영업수) 줄들.push('오늘 볼 영업 기회');
    for (const [번호, x] of 항목.entries()) {
      if (영업수 && 번호 === 영업수 && !x.날짜) 줄들.push('확인할 일');
      if (x.날짜 && 번호 === 항목.length - 날수) 줄들.push('날이 된 남은 일');
      const 상한 = x.성적표 ? 성적표상한 : x.날짜 ? 날짜상한 : x.상담 ? 600 : x.영업 ? 240 : 일반상한;
      const 설명 = x.설명.slice(0, 상한);
      줄들.push('- ' + x.제목.slice(0, 제목상한) + (설명 ? '\n  ' + 설명 : ''));
    }
    return [...줄들, ...끝].join('\n');
  }

  // 실제 본문 길이로 계산해 영업 초안 위치와 일반 경보마다 최소 60자를 확보한다.
  const 한도 = 3890;
  if (구성(60).length > 한도) 항목 = 항목짓기(false);
  const 일반수 = 항목.filter(x => !x.영업 && !x.날짜 && !x.성적표 && x.설명).length;
  const 기본 = 구성(60);
  if (기본.length <= 한도) {
    const 줄인상한 = Math.min(240, 60 + Math.floor((한도 - 기본.length) / Math.max(1, 일반수)));
    return 구성(줄인상한);
  }
  // 긴 제목과 날짜가 겹치면 먼저 줄이고 남은 공간에 성적표를 넣는다.
  const 짧게 = 구성(60, 40, 40);
  if (짧게.length <= 한도) return 짧게;
  const 성적표길이 = 항목.find(x => x.성적표)?.설명.length ?? 0;
  return 구성(60, 40, 40, Math.max(0, 성적표길이 - (짧게.length - 한도)));
}

/**
 * Claude 앱 예약 작업의 지난 30시간 회차(tools/예약멈춤.js --json)를 따로 띄워 읽는다(12-04). 앱 기록을 읽는 데
 * 바쁜 PC에서 2분 넘게 걸려(12-04 오전 140초) 상한에서 끊는다. 끊기거나 결과를 못 읽으면 { 상태: '모름', 이유 }.
 */
function 앱예약읽기({ 상한ms = 300_000, 띄우기 = spawnSync } = {}) {
  const r = 띄우기(process.execPath, [path.join(__dirname, '예약멈춤.js'), '--json'],
    { encoding: 'utf8', windowsHide: true, timeout: 상한ms, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) {
    return { 상태: '모름', 이유: r.error.code === 'ETIMEDOUT' ? `${Math.round(상한ms / 60_000)}분 안에 앱 기록을 다 읽지 못함` : clean(r.error.message || r.error, 120) };
  }
  try {
    const 값 = JSON.parse(r.stdout);
    if (typeof 값?.상태 === 'string' && Array.isArray(값.회차들)) return 값;
  } catch { /* 아래에서 모름으로 돌려준다 */ }
  return { 상태: '모름', 이유: clean(r.stderr || `결과를 읽지 못함(종료 ${r.status})`, 120) };
}

/**
 * 26시간 전부터 2시간 전 사이에 예정됐거나 시작한 회차 가운데 알릴 것 — 매일 같은 시각에 돌면 하루씩 겹치지도 비지도 않는다.
 * 작업·날짜마다 하나만, 그날 다시 돌려 잘 끝난 것은 빼는 규칙은 예약멈춤.js 알림계획을 그대로 쓴다. 창 밖에서 멈춘 회차는 알리지 않을
 * 종류로 바꿔 넣고, 하루 한 번만 보므로 9분 이어 보기는 마친 것(확실)으로 둔다.
 */
function 앱예약고르기(지금, 지금ms) {
  const { 알림계획, 알릴종류 } = require('./예약멈춤.js');
  const 회차들 = 지금.회차들.map((x) => {
    if (!알릴종류.has(x.판정.종류)) return x;
    const 기준 = x.예정 ?? x.시작;
    const 창안 = 기준 >= 지금ms - 26 * 3600_000 && 기준 < 지금ms - 2 * 3600_000;
    return { ...x, 판정: { ...x.판정, ...(창안 ? { 확실: true } : { 종류: '창 밖' }) } };
  });
  return 알림계획(null, { ...지금, 회차들 }, 지금ms).새것들;
}

// 앱에 남겨 계속 감시하는 정본 작업 — 이관 기록이 있어도 앱 멈춤 경보에서 빼지 않는다(12-07 GPT P1 #10).
const 앱정본작업 = new Set(['origin-plan', 'origin-chief']);

/**
 * Windows 예약(tools/클로드예약)으로 실제로 옮겨 간 작업 id(12-07 헤르메스 소음 정리).
 * 목록.json의 mode가 local-rotate이고, 상태 폴더에 정본(skills/<id>/SKILL.md)이 살아 있거나 state.json에 실행 기록(lastRunAt)이 있는 것만 든다.
 * 미이관 작업 · 앱 정본 작업(origin-plan · origin-chief)은 들지 않아 계속 감시한다.
 * 원복 정지 파일(restored-<id>.flag, tools/클로드예약/이관.js 되돌리기)이 있으면 앱으로 되돌아간 것이라 정본 · 돈 기록이 남아 있어도 빼지 않는다(GC10).
 */
function 이관된앱작업({ 목록 = 클로드예약목록읽기(), 상태폴더 = 클로드예약폴더() } = {}) {
  const 이관 = new Set();
  if (!목록 || !Array.isArray(목록.tasks)) return 이관;
  let 상태 = null;
  try { 상태 = JSON.parse(fs.readFileSync(path.join(상태폴더, 'state.json'), 'utf8').replace(/^\uFEFF/, '')); } catch { /* 기록이 없으면 정본만 본다 */ }
  let 정본검사 = null;
  try { 정본검사 = require('./클로드예약/lib/공통.js').validateCanonicalSkill; } catch { /* 못 읽으면 파일이 있는지만 본다 */ }
  for (const 작업 of 목록.tasks) {
    const id = String(작업?.id || '');
    if (작업?.mode !== 'local-rotate' || !/^[a-z0-9-]+$/.test(id) || 앱정본작업.has(id)) continue;
    if (fs.existsSync(path.join(상태폴더, `restored-${id}.flag`))) continue; // 앱으로 원복됨 — 앱 멈춤 감시에 남긴다
    const 정본 = path.join(상태폴더, 'skills', id, 'SKILL.md');
    const 정본있음 = 정본검사 ? 정본검사(정본).ok === true : fs.existsSync(정본);
    const st = 상태?.tasks?.[id];
    // 앱 SKILL.md가 멈추지 않아(APP_NOT_STOPPED) 거절된 실패 기록만 있으면 이관된 것이 아니다 — 앱이 아직 돈다(GC12).
    // 그런 경우엔 실제 정상 실행 기록(lastSuccessAt)이나 정본이 있을 때만 이관으로 본다.
    const 앱미정지 = Boolean(st) && (st.lastStatus === 'app_not_stopped'
      || (st.lastStatus === 'failed' && /APP_NOT_STOPPED/.test(String(st.lastCode || st.lastError || ''))));
    const 정상실행 = Boolean(st) && Number.isFinite(Date.parse(st.lastSuccessAt || ''));
    const 돈기록 = Boolean(st && Number.isFinite(Date.parse(st.lastRunAt || '')) && (!앱미정지 || 정상실행));
    if (정본있음 || 돈기록) 이관.add(id);
  }
  return 이관;
}

/** 앱 예약 상태를 아침 점검 한 줄로. 알릴 것이 없으면 null. 못 읽었으면 감시가 조용히 멈추지 않게 그것도 한 줄로 알린다. */
function 앱예약이벤트(지금, 지금ms, 이관 = new Set()) {
  if (지금?.상태 !== '읽음') {
    return {
      id: 'app-task-watch', kind: 'app_tasks', needs_attention: true, notify: true,
      title: 'Claude 앱 예약 작업이 멈췄는지 확인하지 못했어요', detail: clean(지금?.이유 || '까닭을 모름', 200),
    };
  }
  const 항목들 = 앱예약고르기(지금, 지금ms).filter((x) => 앱정본작업.has(x.작업) || !이관.has(x.작업));
  if (!항목들.length) return null;
  const 이름 = (x) => String(x.제목 || '이름 없는 작업').replace(/^【[^】]*】\s*/, '').split(' — ')[0];
  const 때 = (x) => new Date((x.예정 ?? x.시작) + 지금.오프셋분 * 60_000).toISOString().slice(5, 16).replace('T', ' ');
  const 보기 = 항목들.slice(0, 3).map((x) => `${이름(x)}(${때(x)} 회차) ${x.판정.종류}`).join(', ');
  const 멈춘것 = 항목들.filter((x) => x.판정.종류 !== '시작 안 함');
  const 안내 = [
    멈춘것.length ? `멈춘 것은 /이어서로 다시 깨울 수 있어요${멈춘것.some((x) => x.판정.한도) ? '(한도로 끊긴 것은 풀린 뒤에)' : ''}` : '',
    멈춘것.length < 항목들.length ? '시작하지 못한 회차는 앱 예약 작업의 「지금 실행」으로 돌릴 수 있어요' : '',
  ].filter(Boolean).join('. ');
  return {
    id: 'app-task-stalls', kind: 'app_tasks', needs_attention: true, notify: true,
    title: `Claude 앱 예약 작업 ${항목들.length}건이 멈췄거나 시작하지 못한 것 같아요(지난 하루)`,
    detail: `${보기}${항목들.length > 3 ? ` 말고도 ${항목들.length - 3}건` : ''}. ${안내}.`,
  };
}

/**
 * GPT 앱 예약이 빈손으로 끝나고 있으면 몇 개가 왜 멈췄는지 한 줄로(12-25, tools/클로드예약/회차조회.js stalledTasks의 결과). null은 이 앱이 없는
 * PC라 싣지 않고, 기록을 읽지 못했으면(failed, unread) 그것도 알린다. 알림이 많은 날은 설명이 60자로 줄어 까닭과 풀리는 때를 맨 앞에 둔다.
 */
function GPT앱예약이벤트(결과, 지금ms) {
  if (!결과) return null;
  const 이벤트 = (id, title, detail) => ({ id, kind: 'gpt_app_tasks', needs_attention: true, notify: true, title, detail });
  const { tasks = [], unread = 0, failed } = 결과;
  const 못찾음 = unread ? `${unread}개는 앱에 남은 기록을 찾지 못해 확인하지 못했어요.` : '';
  if (failed || (unread && !tasks.length)) {
    return 이벤트('gpt-app-task-watch', 'GPT 앱 예약이 멈췄는지 확인하지 못했어요',
      failed ? '앱이 남긴 예약 기록을 열지 못했거나 기록의 형식이 바뀌었어요.' : 못찾음);
  }
  if (!tasks.length) return null;
  // 앱은 풀리는 때를 이 PC의 시각으로 적는다. 예약마다 다르면 가장 늦은 때라야 모두 풀린다.
  const 풀림 = new Date(Math.max(0, ...tasks.filter((x) => x.cause === 'usage').map((x) => x.resetsAt || 0)));
  const 때 = `${풀림.getMonth() + 1}월 ${풀림.getDate()}일 ${풀림.getHours()}시${풀림.getMinutes() ? ` ${풀림.getMinutes()}분` : ''}`;
  const 지남 = 풀림 <= 지금ms;
  const 까닭말 = {
    usage: !풀림.getTime() ? 'GPT 사용량이 다 찬 것이고 풀리는 때는 기록에 없어요'
      : 지남 ? `GPT 사용량이 다 찼던 것이고 ${때}에 풀려 다음 차례부터 다시 돌아요` : `GPT 사용량이 다 찬 것이고 ${때}에 풀려요`,
    plan: 'GPT 요금제가 예약과 맞지 않는 것이라 요금제를 올리거나 예약의 모델을 바꿔야 해요',
    login: 'GPT 앱 로그인이 풀린 것이라 앱에 다시 로그인해야 해요',
    error: '사용량이나 로그인과 상관없는 다른 오류예요',
  };
  const 까닭들 = Object.keys(까닭말).map((k) => [tasks.filter((x) => x.cause === k).length, 까닭말[k], k]).filter(([수]) => 수);
  // 까닭이 여럿이면 이름과 수를 먼저 늘어놓아, 설명이 60자로 줄어도 하나도 빠지지 않게 하고 하실 일이 있는 것만 풀어 쓴다(12-25 검수).
  const 짧은말 = { usage: `사용량${풀림.getTime() ? `(${때}에 ${지남 ? '풀렸어요' : '풀려요'})` : ''}`, plan: '요금제', login: '로그인', error: '다른 오류' };
  const 까닭 = 까닭들.length === 1 ? `까닭은 ${까닭들[0][1]}.` : `까닭은 ${까닭들.map(([수, , k]) => `${짧은말[k]} ${수}개`).join(', ')}예요.`
    + 까닭들.filter(([, , k]) => k === 'plan' || k === 'login').map(([, 말]) => ` ${말}.`).join('');
  const 이름들 = tasks.map((x) => 자르기(x.name.split(' — ')[0].replace(/\s*[·—]\s*/g, ' '), 30));
  const 설명 = (수) => [까닭, `멈춘 것: ${이름들.slice(0, 수).join(', ')}${tasks.length > 수 ? ` 말고도 ${tasks.length - 수}개` : ''}.`, 못찾음].filter(Boolean).join(' ');
  let 보일수 = Math.min(3, tasks.length);
  while (보일수 > 1 && 설명(보일수).length > 240) 보일수 -= 1;
  return 이벤트('gpt-app-task-stalls', `GPT 앱 예약 ${tasks.length}개가 빈손으로 ${까닭들.length === 1 && 풀림.getTime() && 지남 ? '끝났어요' : '끝나고 있어요'}`, 설명(보일수));
}

/**
 * 허깅페이스 PRO 상태 파일만 읽어 문제 글 목록을 준다(2026-12-04, 네트워크·AI 호출 없음).
 * 상태 파일이 하나도 없으면 쓰지 않는 PC로 보고 빈 배열이다.
 */
function 허깅페이스건강점검({ 상태폴더, 지금 = new Date(), uptimeSeconds = 7200 } = {}) {
  const 폴더 = 상태폴더 || process.env.SYNK_HF_STATE
    || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', '허깅페이스');
  const 문제 = [];
  const 읽기 = (이름) => {
    const 파일 = path.join(폴더, 이름);
    if (!fs.existsSync(파일)) return null;
    try {
      const 값 = JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^﻿/, ''));
      return { 값: 값 && typeof 값 === 'object' && !Array.isArray(값) ? 값 : null };
    } catch {
      return { 값: null };
    }
  };

  const 멈춤 = 읽기('멈춤.json');
  if (멈춤) 문제.push(`ZeroGPU 넘침 멈춤: ${멈춤.값?.까닭 || '까닭 모름'}`);
  const 추론멈춤 = 읽기('추론멈춤.json');
  if (추론멈춤) 문제.push(`월 $2 추론 멈춤: ${추론멈춤.값?.까닭 || '까닭 모름'}`);

  const 자동 = 읽기('자동운영.json');
  if (자동) {
    const 때 = Date.parse(자동.값?.때);
    if (!자동.값 || !Number.isFinite(때)) {
      문제.push('허깅페이스 자동운영.json을 읽지 못함');
    } else {
      // 동기화를 건너뛴 회차의 「때」가 멈춘 동기화를 가리지 않게 마지막으로 성공한 때를 먼저 본다
      const 동기화때 = Date.parse(자동.값.마지막동기화때);
      const 동기화때있음 = Number.isFinite(동기화때);
      const 경과시간 = (지금.getTime() - (동기화때있음 ? 동기화때 : 때)) / 3600_000;
      if (자동.값.동기화?.건너뜀 === true && !동기화때있음 && uptimeSeconds > 1800) {
        문제.push('허깅페이스 매일 자동 동기화를 건너뛰었고 성공한 기록도 없음(동기화 멈춤)');
      } else if (경과시간 > 36 && uptimeSeconds > 1800) {
        문제.push(`허깅페이스 매일 자동 동기화가 ${Math.floor(경과시간)}시간 넘게 멈춤`);
      }
    }
    if (Array.isArray(자동.값?.문제들)) {
      // 위에서 멈춤 파일을 읽어 이미 적은 것은 다시 적지 않는다
      const 이미적음 = [...(멈춤 ? ['ZeroGPU 멈춤', 'ZeroGPU 넘침'] : []), ...(추론멈춤 ? ['월 $2 추론 멈춤'] : [])];
      문제.push(...자동.값.문제들.map(String).filter((글) => !이미적음.some((앞) => 글.startsWith(앞))).slice(0, 3));
    }
  }
  return 문제;
}

/**
 * 오리진 매일 동기화(tools/오리진매일동기화.js, 매일 04:50)의 상태 파일만 읽어 문제 글 목록을 준다(네트워크·AI 호출 없음).
 * 예약이 돌지 않은 것도 알아야 하므로 파일이 없어도 문제다.
 */
function 오리진매일동기화점검({ 상태파일, 지금 = new Date() } = {}) {
  const 파일 = 상태파일 || path.join(공용작업본(path.join(__dirname, '..')), '.tmp', '오리진', '매일동기화_상태.json');
  if (!fs.existsSync(파일)) return ['오리진 매일 동기화 상태 파일이 없음'];
  let 값 = null;
  try { 값 = JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^\uFEFF/, '')); } catch { /* 아래에서 알린다 */ }
  const 때 = Date.parse(값?.실행때);
  if (!Number.isFinite(때)) return ['오리진 매일 동기화 상태 파일을 읽지 못함'];
  const 문제 = [];
  const 경과시간 = (지금.getTime() - 때) / 3600_000;
  if (경과시간 > 36) 문제.push(`오리진 매일 동기화가 ${Math.floor(경과시간)}시간 넘게 멈춤`);
  for (const [칸, 이름] of [['반응', '반응 장부'], ['수집', '수집 연계'], ['전환', '채널별 전환 집계']]) {
    const 단계 = 값[칸];
    if (단계?.상태 !== '정상') 문제.push(`${이름} ${단계?.상태 || '상태 없음'}${단계?.오류 ? `: ${단계.오류}` : ''}`);
  }
  // 이미 매일 동기화가 모은 숫자만 아침 요약에 넣는다. 이전 기록이나 사본의 경로는 보내지 않는다.
  const 미반영 = 값.반응?.성과?.미반영;
  if (경과시간 >= 0 && 경과시간 <= 12 && 미반영) {
    if (미반영.상태 !== '정상' || !Array.isArray(미반영.목록)) 문제.push('오리진 예약의 원격 반영 여부를 모두 확인하지 못함');
    if (Array.isArray(미반영.목록) && 미반영.목록.length) {
      const 완료 = 미반영.목록.filter(x => x?.종류 === '완료 기록 대조').length;
      문제.push(`오리진 예약의 완료 기록 ${완료}건, 후속 작업 ${미반영.목록.length - 완료}건을 성과 보고에서 확인하세요`);
    }
  }
  return 문제;
}

/**
 * 최근 24시간 오푸스 라우팅 요약(설계 3-2-2 · GA10) — .tmp/opus-routing.jsonl의 완료 레코드(resolvedTarget remote|local · 숫자 exitCode)만 센다.
 * 같은 runId는 마지막 줄만 쓴다. 파일 없음 · 깨진 줄 · 권한 오류는 조용히 넘긴다.
 * unspecified_local 3건 이상이거나 원격 4건 이상에 원격 실패율 50% 이상이면 event(opus-routing-anomaly)를 내고, 아니면 event: null(소음 0건).
 * SYNK_LOAD_GUARD=off면 읽지 않고 skipped를 돌려준다.
 */
function 오푸스라우팅점검({ 장부파일, 지금 = new Date(), env = process.env } = {}) {
  const 빈 = { total: 0, remote: 0, local: 0, remotePct: null, unspecifiedLocal: 0, remoteFailed: 0, remoteFailPct: null, event: null };
  if (/^(?:0|false|off|끔)$/i.test(String(env?.SYNK_LOAD_GUARD ?? '').trim())) return { skipped: true, ...빈 };
  const 파일 = 장부파일 || require('./lib/오푸스라우팅장부.js').기본장부파일경로(env);
  const 시작 = 지금.getTime() - 24 * 3600 * 1000;
  const 끝 = 지금.getTime() + 60_000;
  const 레코드 = new Map();
  let 순번 = 0;
  // 5 MiB 로테이션 직후에도 최근 24시간 기록이 빠지지 않도록 .1 → 본 파일 순으로 읽는다.
  for (const 후보 of [`${파일}.1`, 파일]) {
    let 글 = '';
    try { 글 = fs.readFileSync(후보, 'utf8'); } catch { continue; }
    for (const 줄 of 글.split(/\r?\n/)) {
      if (!줄.trim()) continue;
      let r;
      try { r = JSON.parse(줄); } catch { continue; }
      if (!r || typeof r !== 'object') continue;
      if (r.resolvedTarget !== 'remote' && r.resolvedTarget !== 'local') continue;
      if (typeof r.exitCode !== 'number') continue;
      const 때 = Date.parse(r.ts);
      if (!Number.isFinite(때) || 때 < 시작 || 때 > 끝) continue;
      const 열쇠 = typeof r.runId === 'string' && r.runId ? `id:${r.runId}` : `n:${순번++}`;
      레코드.delete(열쇠); // 같은 runId는 마지막 줄만 남긴다
      레코드.set(열쇠, r);
    }
  }
  const 목록 = [...레코드.values()];
  const total = 목록.length;
  const remote = 목록.filter(r => r.resolvedTarget === 'remote').length;
  const local = total - remote;
  const unspecifiedLocal = 목록.filter(r => r.resolvedTarget === 'local' && r.reasonCode === 'unspecified_local').length;
  const remoteFailed = 목록.filter(r => r.resolvedTarget === 'remote' && r.exitCode !== 0).length;
  const remotePct = total ? Math.round((remote / total) * 100) : null;
  const remoteFailPct = remote ? Math.round((remoteFailed / remote) * 100) : null;
  // 실패율 50%는 반올림한 백분율이 아니라 정수로 견준다(GB15) — 50/101(49.50%)이 반올림 50%로 경보를 내지 않게
  const 원격실패경보 = remote >= 4 && remoteFailed * 2 >= remote;
  // unspecified_local이 3건 이상이면 레코드의 source(작업 폴더 이름표) 상위 3개를 재정제(r2 GA10)해 텔레그램 240자 상한 안에서 detail 끝에 덧붙인다(GA7 · r2 GA6).
  const 상위출처 = [];
  if (unspecifiedLocal >= 3) {
    const { 출처안전정제 } = require('./lib/오푸스라우팅장부.js');
    const 셈 = new Map();
    for (const r of 목록) {
      if (r.resolvedTarget !== 'local' || r.reasonCode !== 'unspecified_local') continue;
      if (typeof r.source !== 'string' || !r.source.trim()) continue;
      const 이름 = 출처안전정제(r.source, { env });
      if (!이름) continue;
      셈.set(이름, (셈.get(이름) || 0) + 1);
    }
    상위출처.push(...[...셈].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3));
  }
  let event = null;
  if (unspecifiedLocal >= 3 || 원격실패경보) {
    const 까닭 = [];
    if (unspecifiedLocal >= 3) 까닭.push(`사유 없는 --로컬(unspecified_local) ${unspecifiedLocal}건`);
    if (원격실패경보) 까닭.push(`원격 실패 ${remoteFailed}/${remote}건(${remoteFailPct}%)`);
    const 기본설명 = `최근 24시간 ${total}건 중 원격 ${remote}건(${remotePct ?? 0}%) · 로컬 ${local}건 · unspecified_local ${unspecifiedLocal}건 · 원격 실패 ${remoteFailed}건${remoteFailPct == null ? '' : `(${remoteFailPct}%)`} · ${까닭.join(' · ')}`;
    let 출처글 = '';
    if (상위출처.length) {
      const 접두 = ' · 출처: ';
      const 한도 = 240 - 기본설명.length - 접두.length;
      const 원본조각 = 상위출처.map(([이름, n]) => `${이름}(${n})`).join(', ');
      if (원본조각.length <= 한도) {
        // 전체가 240자 안에 들어오면 한 글자도 자르지 않고 그대로 둔다(r2 GA6).
        출처글 = `${접두}${원본조각}`;
      } else if (한도 >= 6) {
        // 넘칠 때만 짧은 항목 폭을 먼저 보전하고 긴 항목만 남은 폭 안에서 자른다.
        const 항들 = 상위출처.map(([이름, n]) => ({ 이름, 꼬리: `(${n})` }));
        const 구분폭 = (항들.length - 1) * 2;
        const 꼬리합 = 항들.reduce((s, x) => s + x.꼬리.length, 0);
        let 남은이름폭 = 한도 - 구분폭 - 꼬리합;
        const 길이들 = 항들.map((x) => x.이름.length);
        const 고정 = new Array(항들.length).fill(false);
        while (남은이름폭 > 0) {
          const 미정 = 길이들.map((l, idx) => (고정[idx] ? -1 : idx)).filter((idx) => idx >= 0);
          if (!미정.length) break;
          const 몫 = Math.floor(남은이름폭 / 미정.length);
          const 짧은 = 미정.filter((idx) => 길이들[idx] <= 몫);
          if (!짧은.length) {
            let 나머지 = 남은이름폭 - 몫 * 미정.length;
            for (const idx of 미정) {
              길이들[idx] = Math.max(1, 몫 + (나머지 > 0 ? 1 : 0));
              if (나머지 > 0) 나머지--;
              고정[idx] = true;
            }
            break;
          }
          for (const idx of 짧은) { 고정[idx] = true; 남은이름폭 -= 길이들[idx]; }
        }
        const 조각들 = [];
        let 쓴폭 = 0;
        for (let i = 0; i < 항들.length; i++) {
          const { 이름: 원이름, 꼬리 } = 항들[i];
          const 허용 = Math.max(1, 길이들[i]);
          const 이름 = 원이름.length > 허용 ? (허용 >= 2 ? `${원이름.slice(0, 허용 - 1)}…` : 원이름.slice(0, 1)) : 원이름;
          const 항 = `${이름}${꼬리}`;
          const 더함 = (조각들.length ? 2 : 0) + 항.length;
          if (쓴폭 + 더함 > 한도) break;
          조각들.push(항);
          쓴폭 += 더함;
        }
        if (조각들.length) 출처글 = `${접두}${조각들.join(', ')}`;
      }
    }
    event = {
      id: 'opus-routing-anomaly',
      kind: 'opus_routing',
      needs_attention: true,
      notify: true,
      title: `오푸스 워커 라우팅 점검 필요 (원격 ${remotePct ?? 0}% · unspecified_local ${unspecifiedLocal}건 · 원격 실패 ${remoteFailed}건)`,
      detail: `${기본설명}${출처글}`,
    };
  }
  return { total, remote, local, remotePct, unspecifiedLocal, remoteFailed, remoteFailPct, event };
}

function 로컬앱폴더() {
  return process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
}

/** 클로드 예약 상태 폴더 — SYNK_CLAUDE_SCHED_DIR > %LOCALAPPDATA%\synk\claude-sched (tools/클로드예약/lib/공통.js와 같다) */
function 클로드예약폴더() {
  return process.env.SYNK_CLAUDE_SCHED_DIR ? path.resolve(process.env.SYNK_CLAUDE_SCHED_DIR) : path.join(로컬앱폴더(), 'synk', 'claude-sched');
}

/** 티스토리 세션 유지 상태 폴더 — SYNK_TISTORY_KEEPALIVE_DIR > %LOCALAPPDATA%\synk\tistory-keepalive */
function 티스토리세션폴더() {
  return process.env.SYNK_TISTORY_KEEPALIVE_DIR ? path.resolve(process.env.SYNK_TISTORY_KEEPALIVE_DIR) : path.join(로컬앱폴더(), 'synk', 'tistory-keepalive');
}

function 클로드로그인갱신폴더() {
  return process.env.SYNK_CLAUDE_RENEW_DIR ? path.resolve(process.env.SYNK_CLAUDE_RENEW_DIR) : path.join(로컬앱폴더(), 'synk', 'claude-login-renew');
}

function 클로드로그인갱신건강점검({ 상태파일, 지금 = new Date(), env = process.env } = {}) {
  if (/^(off|0|false|끔)$/i.test(env.SYNK_CLAUDE_RENEW_ENABLED?.trim())) return [];
  const 파일 = 상태파일 || path.join(클로드로그인갱신폴더(), 'state.json');
  let 값;
  try { 값 = JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^\uFEFF/, '')); }
  catch (e) { return e.code === 'ENOENT' ? [] : ['클로드 로그인 자동 갱신 상태 파일을 읽지 못함']; }
  if (!클로드갱신상태유효검사(값)) return ['클로드 로그인 갱신 상태 파일이 손상됨'];
  if (값.status === 'disabled') return [];
  const 별칭들 = 값.needsManualAliases ?? [];
  const 문제 = [];
  if (별칭들.length) {
    const 시각 = 값.lastRunAt ? new Date(Date.parse(값.lastRunAt) + 9 * 3600_000).toISOString().slice(5, 16).replace('T', ' ') : '';
    const 확인 = 시각 ? ` 마지막 확인 ${시각} KST.` : '';
    문제.push(`클로드 로그인 수동 확인 필요(${별칭들.join(', ')}).${확인} 조치 후 --계정 <별칭> 재실행`);
  }
  const 성공 = Date.parse(값.lastSuccessAt);
  const 경과 = Number.isFinite(성공) ? (지금.getTime() - 성공) / 3600_000 : Infinity;
  const 실패 = Number(값.consecutiveFailures) || 0;
  const 양보 = 값.status === 'busy' || (!값.status && 값.lastSkipReason === 'busy');
  const 처음 = Date.parse(값.firstSeenAt || 값.lastRunAt || 값.lastSkippedAt);
  if (!Number.isFinite(성공) && !실패 && 양보 && 지금.getTime() - 처음 <= 24 * 3600_000) return 문제;
  if (경과 > 240 || 실패 >= 2) {
    const 언제 = Number.isFinite(경과) ? `마지막 성공 후 ${Math.floor(경과)}시간 경과` : '성공 기록 없음';
    문제.push(`클로드 로그인 자동 갱신 ${언제}(연속 실패 ${실패}회)`);
  }
  return 문제;
}

/** 클로드 예약 목록(tools/클로드예약/목록.json) — 못 읽으면 null(미실행 감지만 건너뛴다). */
function 클로드예약목록읽기() {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(__dirname, '클로드예약', '목록.json'), 'utf8').replace(/^\uFEFF/, ''));
    return v && Array.isArray(v.tasks) ? v : null;
  } catch { return null; }
}

const 한도경보창ms = 36 * 3600_000;

/**
 * Claude 로컬 예약 자동 계정 순환(tools/클로드예약/실행.js)의 상태 파일만 읽는다(네트워크·AI 호출 없음).
 * 상태 파일과 disabled.flag가 둘 다 없으면 설치하지 않은 PC로 보고 빈 배열이다.
 * 일부러 끈 작업(disabled-<id>.flag 수동 · restored-<id>.flag 원복 · 마지막 disabled)은 실패 · 미실행으로 알리지 않는다.
 * 전부 한도는 최근 36시간 안의 실패이면서 종료 3일 때만(슬롯 건너뜀 뒤에도 유지, 주간 작업이 한 주 내내 울리지 않게, GA5 · CA1).
 * 목록의 켜진 local-rotate 작업이 매일 작업 48시간 · 주간 작업 8일 넘게 안 돌았으면 「오래 안 돈 작업」(GA4).
 * 디스크에 남은 보존 워크트리와 슬롯 부족 연속 건너뜀도 알린다.
 */
function 클로드예약건강점검({ 상태파일, 지금 = new Date(), 목록 } = {}) {
  const 지금ms = new Date(지금).getTime();
  const 파일 = 상태파일 || path.join(클로드예약폴더(), 'state.json');
  const 폴더 = path.dirname(파일);
  const 끔파일 = path.join(폴더, 'disabled.flag');
  const 있음 = fs.existsSync(파일);
  const 꺼짐 = fs.existsSync(끔파일);
  if (!있음 && !꺼짐) return [];
  const 문제 = [];
  if (꺼짐) 문제.push('클로드 예약 자동 순환이 전체 정지(disabled.flag)되어 있음');
  if (!있음) return 문제;
  let 값 = null;
  try { 값 = JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^\uFEFF/, '')); } catch { /* 아래에서 알린다 */ }
  if (!값 || typeof 값.tasks !== 'object' || 값.tasks === null) return [...문제, '클로드 예약 상태 파일을 읽지 못함'];
  const 작업들 = Object.entries(값.tasks).filter(([id, t]) => /^[a-z0-9-]+$/.test(id) && t && typeof t === 'object');
  // 지금 실제로 있는 정지 파일만 본다 — 해제 뒤 남은 옛 lastStatus: 'disabled'로 미실행을 가리지 않는다(CB3).
  const 끈작업 = (id) => fs.existsSync(path.join(폴더, `disabled-${id}.flag`))
    || fs.existsSync(path.join(폴더, `restored-${id}.flag`));
  const 최근한도 = (t) => {
    const failTs = Date.parse(t.lastFailAt || t.lastRunAt || '');
    if (!Number.isFinite(failTs) || 지금ms - failTs > 한도경보창ms || failTs - 지금ms > 한도경보창ms) return false;
    return t.lastExitCode === 3 || (Number(t.consecutiveFailures) >= 1 && t.lastFailExitCode === 3);
  };
  const 이상 = 작업들
    .filter(([id, t]) => !끈작업(id, t) && (최근한도(t) || Number(t.consecutiveFailures) >= 2))
    .map(([id, t]) => (최근한도(t)
      ? `클로드 예약 ${id}: 구독 계정이 모두 한도`
      : t.lastStatus === 'remote_failed'
        ? `클로드 예약 ${id}: ${t.consecutiveFailures}번 연속 실패(원격 서버에 맡긴 일이 결과 없이 끊김${t.lastRemoteLost?.checkpoint ? ' · 중간 결과 남음' : ''})`
        : `클로드 예약 ${id}: ${t.consecutiveFailures}번 연속 실패(종료 ${t.lastFailExitCode ?? t.lastExitCode})`));
  // 목록의 켜진 local-rotate 작업이 한동안 안 돌았는지 — 한 번이라도 돈 기록(lastRunAt)이 있는 것만 본다.
  const 카탈로그 = 목록 === undefined ? 클로드예약목록읽기() : 목록;
  if (!꺼짐 && 카탈로그 && Array.isArray(카탈로그.tasks)) {
    for (const 작업 of 카탈로그.tasks) {
      if (!작업 || 작업.mode !== 'local-rotate' || !/^[a-z0-9-]+$/.test(String(작업.id))) continue;
      const t = 값.tasks[작업.id];
      if (!t || typeof t !== 'object' || 끈작업(작업.id, t)) continue;
      const 마지막 = Date.parse(t.lastRunAt || '');
      if (!Number.isFinite(마지막)) continue;
      const 한도시간 = 작업.schedule && 작업.schedule.type === 'weekly' ? 192 : 48;
      const 지남 = (지금ms - 마지막) / 3600_000;
      if (지남 > 한도시간) 이상.push(`클로드 예약 ${작업.id}: 오래 안 돈 작업(${Math.floor(지남)}시간째 실행 없음)`);
    }
  }
  문제.push(...이상.slice(0, 3));
  if (이상.length > 3) 문제.push(`클로드 예약 그 밖에 ${이상.length - 3}건 더`);

  const 남은 = [];
  for (const [id, t] of 작업들) {
    const 보류 = Array.isArray(t.blockedPushes) ? t.blockedPushes : [t.lastPendingPush];
    for (const p of 보류) {
      if (p?.fails >= 2 && typeof p.dir === 'string' && fs.existsSync(p.dir))
        문제.push('클로드 예약 ' + id + '의 같은 커밋을 ' + p.fails + '회 연속 올리지 못했습니다.');
    }
    for (const x of Array.isArray(t.remainingWorktrees) ? t.remainingWorktrees : []) {
      if (!x || typeof x.dir !== 'string' || !fs.existsSync(x.dir) || (!x.commits && !x.changes)) continue;
      문제.push('클로드 예약 ' + id + '에 남은 작업이 있습니다. 미완성 파일 ' + (x.changes ?? '미확인') + '개, 미반영 커밋 ' + x.commits + '개' + (x.stale ? ' (3일 경과로 자동 올리기 제외)' : ''));
      // 상세 내역이 있는 사본은 아래의 예전 미정리 수에 다시 세지 않는다.
    }
    const 후보 = [...(Array.isArray(t.preservedWorktrees) ? t.preservedWorktrees : []), t.preservedWorktree];
    for (const p of 후보) {
      if (typeof p !== 'string' || !p || 남은.includes(p) || (Array.isArray(t.remainingWorktrees) && t.remainingWorktrees.some(x => x?.dir === p && (x.commits || x.changes)))) continue;
      try { if (fs.existsSync(p)) 남은.push(p); } catch { /* 못 보면 넘어간다 */ }
    }
  }
  if (남은.length) {
    const 이름 = 남은.slice(0, 3).map((p) => path.basename(p)).join(', ');
    문제.push(`클로드 예약 미정리 워크트리 ${남은.length}건(${이름}${남은.length > 3 ? ' 등' : ''})`);
  }

  for (const [id, t] of 작업들) {
    const n = Number(t.consecutiveSlotSkips) || 0;
    if (n >= 2 && !끈작업(id, t)) 문제.push(`클로드 예약 ${id}: 슬롯 부족으로 연속 ${n}회 건너뜀`);
  }
  return 문제;
}

/**
 * 티스토리 카카오 간편로그인 세션 유지(tools/티스토리세션유지.js)의 상태 파일만 읽는다. 파일이 없으면 빈 배열이다.
 * 최상위 요약은 기본 블로그 상태다(다른 블로그를 손으로 돌린 결과는 byHost에만 남는다).
 */
function 티스토리세션건강점검({ 상태파일, 지금 = new Date() } = {}) {
  const 파일 = 상태파일 || path.join(티스토리세션폴더(), 'state.json');
  if (!fs.existsSync(파일)) return [];
  let 값 = null;
  try { 값 = JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^\uFEFF/, '')); } catch { /* 아래에서 알린다 */ }
  if (!값 || typeof 값 !== 'object' || Array.isArray(값)) return ['티스토리 세션 유지 상태 파일을 읽지 못함'];
  if (값.status === 'need_password') return ['티스토리 카카오 비밀번호 다시 로그인 필요'];
  const 성공 = Date.parse(값.lastSuccessAt || 값.lastOkAt);
  const 경과 = Number.isFinite(성공) ? (지금.getTime() - 성공) / 3600_000 : Infinity;
  const 실패 = Number(값.consecutiveFailures) || 0;
  // 초기 양보 유예(GA6): 아직 성공 기록이 없어도 실패 0회이고 네이버 클립 · 자체 잠금에 양보만 했으며 처음 본 지 24시간 안이면 조용히 둔다.
  if (!Number.isFinite(성공) && 실패 === 0) {
    const 양보 = new Set(['busy_clip', 'busy']);
    const 상태 = 값.lastStatus || 값.status;
    const 양보만 = (상태 === undefined || 상태 === null || 양보.has(상태)) && (양보.has(상태) || 양보.has(값.lastSkipReason));
    const 처음 = Date.parse(값.firstSeenAt || 값.lastRunAt || 값.lastSkippedAt || '');
    if (양보만 && Number.isFinite(처음) && 지금.getTime() - 처음 <= 24 * 3600_000) return [];
  }
  // 계정을 못 찾는 설정 오류(no_account · bad_account)는 기다려도 저절로 풀리지 않으니 연속 2회부터 바로 알린다(12-08).
  // 계정 찾기 실패만 센 consecutiveAccountFailures로 본다 — timeout 1회 뒤 no_account 1회를 「연속 2회」로 부풀리지 않게(GA4).
  const 계정오류 = 값.status === 'error' && ['no_account', 'bad_account'].includes(값.step);
  if (값.consecutiveAccountFailures !== undefined) {
    const 계정실패 = Number(값.consecutiveAccountFailures) || 0;
    if (계정오류 && 계정실패 >= 2) return [`티스토리 세션 유지 계정 찾기 실패(연속 ${계정실패}회, ${값.step})`];
  } else if (계정오류 && 실패 >= 2) {
    // 옛 state.json(계정 실패 칸 없음) — 전체 연속 실패라 「계정 찾기 연속」으로 과장하지 않는다.
    return [`티스토리 세션 유지 계정 찾기 실패(${값.step}, 연속 실패 ${실패}회)`];
  }
  if (경과 > 30 || 실패 >= 3) {
    const 언제 = Number.isFinite(경과) ? `${Math.floor(경과)}시간째 성공 없음` : '성공 기록 없음';
    return [`티스토리 세션 유지 ${언제}(연속 실패 ${실패}회, 마지막 ${값.status || '모름'})`];
  }
  return [];
}

/**
 * 인스타 릴스 수집의 로그아웃 일시정지(tools/수요스캔/릴스.js가 <공용 작업본>/.tmp/수요스캔/릴스_로그아웃_일시정지.json에 남긴다).
 * 24시간 안의 로그아웃(로그인 화면) 막힘이면 그동안 수집이 조용히 0건이 되므로 알린다. 파일이 없거나 24시간이 지났으면 0건.
 */
function 인스타릴스로그아웃점검({ 상태파일, 지금 = new Date() } = {}) {
  const 파일 = 상태파일 || path.join(공용작업본(path.join(__dirname, '..')), '.tmp', '수요스캔', '릴스_로그아웃_일시정지.json');
  let 글;
  try { 글 = fs.readFileSync(파일, 'utf8'); } catch (e) {
    if (e && e.code === 'ENOENT') return [];
    return ['인스타 릴스 로그아웃 일시정지 파일을 읽지 못함'];
  }
  let 값 = null;
  try { 값 = JSON.parse(글.replace(/^\uFEFF/, '')); } catch { /* 아래에서 알린다 */ }
  if (!값 || typeof 값 !== 'object' || Array.isArray(값)) return ['인스타 릴스 로그아웃 일시정지 파일을 읽지 못함'];
  const 때 = Date.parse(값.막힌때);
  const 경과 = 지금.getTime() - 때;
  if (!Number.isFinite(때) || 경과 < 0 || 경과 >= 24 * 3600_000) return [];
  if (!/로그아웃 화면|로그인 화면/.test(String(값.까닭 || ''))) return [];
  return ['인스타 릴스 수집 로그아웃 멈춤(ego 유호 프로필 재로그인 필요)'];
}

const 자르기 = (v, n) => {
  const 글 = String(v ?? '').replace(/\s+/g, ' ').trim();
  return 글.length > n ? `${글.slice(0, n - 1)}…` : 글;
};

/**
 * 레이더 알림 세부(GA13): 항목 { title, extra, url }을 앞에서부터 상한(240자) 안에 담고 맨 뒤 꼬리(초안 폴더)를 지킨다.
 * 주소는 가운데를 자르지 않는다: 남은 폭에 주소 전체를 먼저 잡고 남는 폭만큼 제목을 줄인다. 주소 전체가 안 들어가면 주소 없이
 * 제목(+ extra)만 싣는다. → { 글, 실린수 } (실린수: 본문에 실린 앞쪽 항목 수, 알림 완료 표시에 쓴다).
 */
function 레이더묶음(항목들, 꼬리, 상한 = 240) {
  let 뒤 = 꼬리 ? ` · ${꼬리}` : '';
  if (뒤.length > 상한 - 20) 뒤 = '';
  const 한도 = 상한 - 뒤.length;
  const 최소제목 = 8;
  const 조각들 = [];
  let 길이 = 0;
  for (const 항목 of 항목들) {
    const 이음 = 조각들.length ? ' · ' : '';
    const 남음 = 한도 - 길이 - 이음.length;
    if (남음 < 최소제목) break;
    const 제목 = String(항목?.title ?? '').replace(/\s+/g, ' ').trim();
    const 덧 = 항목?.extra ? ` (${String(항목.extra).replace(/\s+/g, ' ').trim()})` : '';
    const 주소 = String(항목?.url ?? '').trim();
    let 조각 = '';
    if (주소 && !/\s/.test(주소)) {
      const 제목폭 = 남음 - 주소.length - 1 - 덧.length;
      if (제목폭 >= Math.min(최소제목, 제목.length || 최소제목)) 조각 = `${자르기(제목, 제목폭)}${덧} ${주소}`.trim();
    }
    if (!조각) 조각 = 자르기(`${제목}${덧}`, 남음);
    if (!조각 || 조각.length > 남음) break;
    조각들.push(이음 + 조각);
    길이 += 이음.length + 조각.length;
  }
  return { 글: 조각들.join('') + 뒤, 실린수: 조각들.length };
}
const 레이더요약 = (항목들, 꼬리, 상한 = 240) => 레이더묶음(항목들, 꼬리, 상한).글;

// 24시간 미응답 고객 문의(회사 서버 /api/cs-triage/overdue, SYNK 2.0 Wave 3C).
// 주소와 운영 Bearer 값이 모두 있을 때만 5초 안에 읽는다. 값이 없으면 조용히 0건으로 둔다.
// 값이 있는데 401 · 5xx · 시간 초과 · 네트워크 오류로 못 읽으면 failed와 까닭을 함께 돌려준다(아침 점검은 계속하되, 승격 고장이 묻히지 않게).
// 서버가 주는 항목에는 이메일 · 이름 · 원문이 없고, 여기서도 건수 · 분류 · 시각만 쓴다.
function cs작업실주소() {
  return String(process.env.SYNK_COMPANY_ORIGIN || 'https://workspace.synk.im').replace(/\/+$/, '');
}
async function cs미응답점검(옵션 = {}) {
  const 첫확인 = await cs미응답조회(옵션);
  if (!첫확인.failed || !/^(network|timeout|http_429|http_5\d\d)$/.test(첫확인.reason)) return 첫확인;
  await new Promise(resolve => setTimeout(resolve, 300));
  return cs미응답조회(옵션);
}
async function cs미응답조회({ url, token, fetchImpl } = {}) {
  const 주소 = url || `${cs작업실주소()}/api/cs-triage/overdue`;
  const 값 = token === undefined ? process.env.SYNK_CS_OVERDUE_TOKEN : token;
  const 빈값 = { count: 0, items: [] };
  if (!주소 || !값) return 빈값;
  const 가져오기 = fetchImpl || globalThis.fetch;
  if (typeof 가져오기 !== 'function') return 빈값;
  const 실패 = (reason) => ({ ...빈값, failed: true, reason });
  try {
    const 응답 = await 가져오기(주소, { headers: { Authorization: `Bearer ${값}`, Accept: 'application/json' }, signal: AbortSignal.timeout(5000) });
    if (!응답?.ok) return 실패(`http_${Number(응답?.status) || 0}`);
    let 본문;
    try { 본문 = await 응답.json(); } catch { return 실패('invalid_json'); }
    // HTTP 200이어도 건수(0 이상 정수) · 목록(배열)이 없거나 건수와 목록 길이가 모순되면 점검 실패다(아스트라 P2 #5).
    if (!본문 || !Number.isInteger(본문.count) || 본문.count < 0 || !Array.isArray(본문.items) || 본문.count !== 본문.items.length) return 실패('invalid-payload');
    const items = 본문.items.map((x) => ({
      id: String(x?.id || ''),
      tier: String(x?.tier || 'normal'),
      dept: String(x?.dept || 'ALL'),
      overdueHours: Number(x?.overdueHours) || 0,
      createdAt: String(x?.createdAt || ''),
    }));
    const 못읽음 = Number.isInteger(본문.unreadableCount) && 본문.unreadableCount > 0 ? 본문.unreadableCount : 0;
    return { count: Number.isInteger(본문.count) && 본문.count >= 0 ? 본문.count : items.length, items, ...(못읽음 ? { unreadableCount: 못읽음 } : {}) };
  } catch (오류) {
    return 실패(오류?.name === 'TimeoutError' || 오류?.name === 'AbortError' ? 'timeout' : 'network');
  }
}

const 노트이관파일 = (점검방) => path.join(점검방, 'field-note-archive.json');
// 예약 한도는 14분이다. 이 시각을 넘기면 새 시도를 시작하지 않고 다음 날로 넘긴다.
const 이관마감MS = 7 * 60_000;

/** 30일 지난 미참조 현장 노트 절을 지난기록으로 옮겨 올린다. 멈춘 까닭만 남기고, 성공과 건너뜀은 알리지 않는다. */
async function 노트이관하기(옵션, now, 시작) {
  let r;
  try {
    r = await (옵션.fieldNoteArchiveFn || 현장노트닫기.올려닫기)({ 실행: true, 오늘: kst날짜(now), 최소: 1, 마감: 시작 + 이관마감MS });
  } catch (e) {
    r = { 멈춤: String(e?.message || e).slice(0, 200) };
  }
  const 멈춤 = r?.멈춤 && r.멈춤 !== '다른 회차가 돌고 있다' ? r.멈춤 : null;
  try { JSON쓰기(노트이관파일(옵션.점검방 || 기본점검방()), { at: now.toISOString(), 멈춤 }); } catch { /* 적지 못하면 다음 날 알리지 못할 뿐이다 */ }
  return r?.올림?.결과 === '올림' ? Number(r.옮긴총수) || 0 : 0;
}

/** 한 통을 먼저 보내고, 급하지 않은 정리는 그 뒤에 한다. */
async function 실행(옵션 = {}) {
  const 시작 = Date.now();
  const now = 옵션.now ? new Date(옵션.now) : new Date();
  const 요약 = await 점검하고보내기({ ...옵션, now });
  if (옵션.dryRun || 옵션.skipFieldNoteArchive === true) return 요약;
  return { ...요약, archivedNotes: await 노트이관하기(옵션, now, 시작) };
}

async function 점검하고보내기(옵션 = {}) {
  const now = 옵션.now ? new Date(옵션.now) : new Date();
  const dryRun = Boolean(옵션.dryRun);
  const 점검방 = 옵션.점검방 || 기본점검방();
  const uptimeSeconds = Number.isFinite(옵션.uptimeSeconds) ? 옵션.uptimeSeconds : os.uptime();
  const ps실행 = 옵션.실행 || 기본명령실행;

  // 1. 하루 한 번 백업 실패 시 1회 자동 되살리기 (마른실행 제외)
  let 되살림 = null;
  if (!dryRun) {
    try {
      const r = 되살리기({
        방: 점검방,
        실행: ps실행,
        지금: now,
        상태파일: 옵션.backupHealthFile,
      });
      if (r?.예약) 되살림 = r;
    } catch { /* 되살리기 실패가 전체 아침 점검을 막지 않게 한다 */ }
  }

  // 1-b. 24시간 넘은 %TEMP%/synk-* 임시 폴더 조용히 정리 (마른실행 제외, 알림 없음)
  let 임시정리 = { 지움: 0, 건너뜀: 0 };
  if (!dryRun && 옵션.skipTempSweep !== true) {
    try {
      임시정리 = 임시폴더정리({ 폴더: 옵션.tempDir, 지금: now });
    } catch { /* 임시 폴더 정리 실패가 아침 점검을 막지 않게 한다 */ }
  }

  // 1-c. 워크플로우 계기판 스냅샷을 워크스페이스에 하루 한 번 올린다 (마른실행 제외).
  // 시험에서는 주입한 함수가 있을 때만 부른다(실제 서버로 보내지 않게). 결과는 요약에만 남기고 성공·건너뜀·실패 모두 알리지 않는다.
  let workflowBoardSync;
  if (!dryRun && 옵션.skipWorkflowBoardSync !== true && (옵션.workflowBoardSyncFn || !process.env.NODE_TEST_CONTEXT)) {
    const 동기화인자 = { repoRoot: 옵션.repoRoot || path.resolve(__dirname, '..'), dryRun: false };
    // 서버 응답이 멈춰도 알림이 늦지 않게 기다림에 상한을 둔다
    const 상한MS = Number.isFinite(옵션.workflowBoardSyncTimeoutMs) ? 옵션.workflowBoardSyncTimeoutMs : 120_000;
    let 타이머 = null;
    try {
      const 동기화 = Promise.resolve().then(() => (옵션.workflowBoardSyncFn
        ? 옵션.workflowBoardSyncFn(동기화인자)
        : require('./워크플로우계기판.js').syncToWorkspace(동기화인자)));
      // 타이머는 unref하지 않는다. 동기화가 아무 일 없이 멈추면 이 타이머가 프로세스를 살려 두어 알림 단계까지 간다(끝나면 finally에서 지운다).
      const 시간초과 = new Promise((_, reject) => {
        타이머 = setTimeout(() => reject(new Error(`계기판 동기화가 ${Math.round(상한MS / 1000)}초 안에 끝나지 않았습니다`)), 상한MS);
      });
      const 보고 = await Promise.race([동기화, 시간초과]);
      const 응답 = 보고?.result || {};
      const stored = 응답.stored === true;
      workflowBoardSync = { ok: stored || 응답.reason === 'same', stored, reason: 응답.reason || null };
    } catch (e) {
      workflowBoardSync = { error: String(e?.message || e).slice(0, 200) };
    } finally {
      clearTimeout(타이머);
    }
  } else {
    workflowBoardSync = { skipped: dryRun ? 'dryRun' : 옵션.skipWorkflowBoardSync === true ? 'option' : 'test' };
  }

  // 2. 핵심 3가지 + git 잠금 치움 안내 수집
  const backup = overview.backupSnapshot({
    hermesHome: 점검방,
    now,
    backupHealthFile: 옵션.backupHealthFile,
    uptimeSeconds,
    persistState: !dryRun,
  });

  let sns;
  try {
    sns = await overview.snsSnapshot({
      hermesHome: 점검방,
      now,
      remoteRefresh: true,
      readSnsRemote: 옵션.readSnsRemote,
    });
  } catch {
    sns = { available: false, stale: true, refreshFailed: true, connections: [], inbox: [], jobs: null };
  }

  const ops = overview.opsCopySnapshot({
    hermesHome: 점검방,
    now,
    opsStatusFile: 옵션.opsStatusFile,
  });

  const gitLock = overview.gitLockSnapshot({
    now,
    gitLockLogFile: 옵션.gitLockLogFile,
  });

  // 3. 알림 대상 선별 (overview.buildEvents를 재사용해 overview.cjs를 수정하지 않는다)
  const 빈수집 = { available: true, complete: true, items: [] };
  const 전체이벤트 = overview.buildEvents({
    track: 빈수집,
    tips: 빈수집,
    ledger: { available: true, stale: false, rows: [] },
    tasks: 빈수집,
    research: { available: true, items: [] },
    runtimes: [],
    now,
    backup,
    sns,
    gateway: { available: false },
    ops,
    tipWorker: null,
    tipIntake: null,
    gitLock,
  });
  const 수집이벤트 = 전체이벤트.filter((e) => e.kind !== 'notice');

  // 하루 1회 점검에서는 PC가 30분 넘게 켜져 있는데 운영 사본 갱신(5분 주기)이 30분 이상 묵었으면 멈춤으로 본다.
  if (ops?.available && ops.stale && uptimeSeconds > 1800 && !수집이벤트.some((e) => e.id === 'ops-copy-task' && e.needs_attention)) {
    수집이벤트.push({
      id: 'ops-copy-task',
      kind: 'ops',
      needs_attention: true,
      notify: true,
      title: '운영 사본 갱신이 멈춤',
      detail: `마지막 갱신 ${ops.checkedAt} · Windows 예약 「SYNK 운영 사본 갱신」을 확인해 주세요`,
    });
  }

  // SNS 원격 조회가 아예 처음부터 실패했고 캐시도 없을 때는 미확인 경고 1줄을 낸다.
  if (!sns.available && sns.refreshFailed && !수집이벤트.some((e) => e.id === 'coverage-sns' && e.needs_attention)) {
    수집이벤트.push({
      id: 'coverage-sns',
      kind: 'coverage',
      needs_attention: true,
      notify: true,
      title: '회사 SNS 상태 조회 실패',
      detail: '회사 서버를 읽지 못했습니다. SSH 연결이나 서버 상태를 확인해 주세요.',
    });
  }

  // 현장 지식 카드 오류·스택충돌·유통기한 만료 확인 (건강하면 0건, 문제 있을 때만 아침 1통에 1줄 추가)
  try {
    const 카드점검 = 옵션.fieldCardsCheck
      ? 옵션.fieldCardsCheck({ 기준일: kst날짜(now) })
      : 현장주입.점검({ 뿌리: 옵션.fieldCardsRoot, 기준일: kst날짜(now), 노트확인: false });
    const 문제수 = (카드점검?.오류?.length || 0) + (카드점검?.스택충돌?.length || 0) + (카드점검?.만료?.length || 0);
    if (문제수 > 0) {
      const 조각 = [];
      if (카드점검.오류?.length) 조각.push(`오류 ${카드점검.오류.length}건`);
      if (카드점검.스택충돌?.length) 조각.push(`스택충돌 ${카드점검.스택충돌.length}건`);
      if (카드점검.만료?.length) 조각.push(`유통기한 만료 ${카드점검.만료.length}건`);
      const 대표목록 = [
        ...(카드점검.스택충돌 || []).map((x) => x.id),
        ...(카드점검.만료 || []).map((x) => x.id),
      ].slice(0, 5);
      수집이벤트.push({
        id: 'field-cards-audit',
        kind: 'field_cards',
        needs_attention: true,
        notify: true,
        title: `현장 지식 카드 점검 필요 (${조각.join(' · ')})`,
        detail: `${대표목록.length ? `대상: ${대표목록.join(', ')} · ` : ''}node tools/현장주입.js 점검 으로 확인해 주세요`,
      });
    }
  } catch { /* 카드 점검 실패가 백업·SNS 아침 점검을 막지 않게 한다 */ }

  // 핵심 문서 상한 · 결정/트랙 형식 깨짐 · 거대 현장 노트 비대화 점검 (건강하면 0건)
  try {
    const 문서문제 = 옵션.docHealthCheck
      ? 옵션.docHealthCheck({ 오늘: kst날짜(now) })
      : 문서건강점검({ 뿌리: 옵션.repoRoot || 옵션.fieldCardsRoot, 오늘: kst날짜(now) });
    if (Array.isArray(문서문제) && 문서문제.length > 0) {
      수집이벤트.push({
        id: 'doc-bloat-audit',
        kind: 'doc_health',
        needs_attention: true,
        notify: true,
        title: `문서·장부 정리 필요 (${문서문제.length}건)`,
        detail: 문서문제.slice(0, 4).join(' · '),
      });
    }
  } catch { /* 문서 건강 점검 실패가 백업·SNS 아침 점검을 막지 않게 한다 */ }

  // 현장 노트 자동 이관이 지난번에 멈췄을 때만 1줄. 이관은 한 통을 보낸 뒤에 돌아 그 결과가 다음 날 실린다.
  const 지난이관 = JSON읽기(노트이관파일(점검방));
  if (지난이관?.멈춤) {
    수집이벤트.push({
      id: 'field-note-archive',
      kind: 'doc_health',
      needs_attention: true,
      notify: true,
      title: '현장 노트 자동 이관이 멈춤',
      detail: `${지난이관.멈춤} · node tools/현장노트닫기.js --올리기 로 확인해 주세요`,
    });
  }

  // 14일 넘게 방치된 C 드라이브 작업 사본 (건강하면 0건, 있으면 1줄)
  try {
    const 오래된 = 옵션.staleWorktreesCheck
      ? await 옵션.staleWorktreesCheck({ 지금: now })
      : 오래된사본점검({ 저장소: 옵션.mainRepoRoot, 지금: now });
    if (Array.isArray(오래된) && 오래된.length > 0) {
      수집이벤트.push({
        id: 'stale-c-worktrees',
        kind: 'worktrees',
        needs_attention: true,
        notify: true,
        title: `C 드라이브에 14일 넘은 작업 사본 ${오래된.length}곳 방치`,
        detail: `${오래된.slice(0, 3).map((x) => `${x.이름}(${x.경과일}일)`).join(', ')} · 필요 없으면 정리해 달라고 말씀해 주세요`,
      });
    }
  } catch { /* 사본 점검 실패가 아침 점검을 막지 않게 한다 */ }

  // Claude 앱 예약 작업 멈춤 (건강하면 0건, 12-04). 시험에서는 함수를 넘겼을 때만 본다(이 PC의 실제 앱 기록을 읽지 않게).
  if (옵션.skipAppTaskCheck !== true && (옵션.appTaskCheck || !process.env.NODE_TEST_CONTEXT)) {
    let 이벤트;
    // Windows 예약으로 옮겨 간 작업은 앱에서 「시작 안 함」이 당연하니 뺀다. 시험에서는 넘긴 것만 본다(이 PC의 예약 상태를 읽지 않게).
    let 이관 = new Set();
    try {
      if (옵션.migratedAppTasks) 이관 = new Set(옵션.migratedAppTasks);
      else if (옵션.claudeSchedStateDir || !process.env.NODE_TEST_CONTEXT) 이관 = 이관된앱작업({ 상태폴더: 옵션.claudeSchedStateDir || 클로드예약폴더(), ...(옵션.claudeSchedCatalog ? { 목록: 옵션.claudeSchedCatalog } : {}) });
    } catch { /* 이관 확인이 깨지면 다 감시한다 */ }
    try {
      이벤트 = 앱예약이벤트(옵션.appTaskCheck ? await 옵션.appTaskCheck({ 지금: now }) : 앱예약읽기(), now.getTime(), 이관);
    } catch (error) {
      이벤트 = 앱예약이벤트({ 상태: '모름', 이유: error.message }); // 아침 점검은 막지 않되, 감시가 조용히 멈추지도 않게 한다
    }
    if (이벤트) 수집이벤트.push(이벤트);
  }

  // 허깅페이스 PRO 매일 자동 운영 (건강하면 0건). 시험에서는 함수나 폴더를 넘겼을 때만 본다(이 PC의 실제 상태를 읽지 않게).
  if (옵션.skipHfCheck !== true && (옵션.hfHealthCheck || 옵션.hfStateDir || !process.env.NODE_TEST_CONTEXT)) {
    try {
      const hf문제 = 옵션.hfHealthCheck
        ? await 옵션.hfHealthCheck({ 지금: now, uptimeSeconds })
        : 허깅페이스건강점검({ 상태폴더: 옵션.hfStateDir, 지금: now, uptimeSeconds });
      if (Array.isArray(hf문제) && hf문제.length > 0) {
        수집이벤트.push({
          id: 'hf-pro-health',
          kind: 'hf_pro',
          needs_attention: true,
          notify: true,
          title: `허깅페이스 PRO 점검 필요 (${hf문제.length}건)`,
          detail: hf문제.slice(0, 5).join(' · '),
        });
      }
    } catch { /* 허깅페이스 점검 실패가 아침 점검을 막지 않게 한다 */ }
  }

  // 오리진 매일 동기화 (건강하면 0건). 시험에서는 함수나 파일을 넘겼을 때만 본다.
  if (옵션.skipOriginSyncCheck !== true && (옵션.originSyncCheck || 옵션.originSyncStateFile || !process.env.NODE_TEST_CONTEXT)) {
    try {
      const 상태파일 = 옵션.originSyncStateFile
        || path.join(공용작업본(옵션.mainRepoRoot || path.join(__dirname, '..')), '.tmp', '오리진', '매일동기화_상태.json');
      const 동기문제 = await (옵션.originSyncCheck || 오리진매일동기화점검)({ 상태파일, 지금: now });
      if (Array.isArray(동기문제) && 동기문제.length > 0) {
        수집이벤트.push({
          id: 'origin-daily-sync',
          kind: 'origin_sync',
          needs_attention: true,
          notify: true,
          title: `오리진 매일 동기화 점검 필요 (${동기문제.length}건)`,
          detail: 동기문제.slice(0, 5).join(' · '),
        });
      }
    } catch { /* 오리진 동기화 점검 실패가 아침 점검을 막지 않게 한다 */ }
  }

  // 오푸스 워커 라우팅(최근 24시간 · 이상할 때만 1건). 시험에서는 함수나 파일을 넘겼을 때만 본다.
  let opusRouting = null;
  if (옵션.skipOpusRoutingCheck !== true && (옵션.opusRoutingCheck || 옵션.opusRoutingFile || !process.env.NODE_TEST_CONTEXT)) {
    try {
      const 결과 = await (옵션.opusRoutingCheck || 오푸스라우팅점검)({ 장부파일: 옵션.opusRoutingFile, 지금: now, env: process.env });
      if (결과 && !결과.skipped) {
        opusRouting = { total: 결과.total, remote: 결과.remote, local: 결과.local, remotePct: 결과.remotePct,
          unspecifiedLocal: 결과.unspecifiedLocal, remoteFailed: 결과.remoteFailed, remoteFailPct: 결과.remoteFailPct };
      }
      if (결과?.event) 수집이벤트.push(결과.event);
    } catch { /* 라우팅 점검 실패가 아침 점검을 막지 않게 한다 */ }
  }

  // Claude 로컬 예약 자동 순환 · 티스토리 세션 유지 · 클라우드 야간 QA · 2차 GCS 암호 백업 · 인스타 릴스 로그아웃 일시정지 (미설치/미실행 · 건강하면 0건). 시험에서는 함수나 파일을 넘겼을 때만 본다.
  for (const 점검 of [
    { 끔: 옵션.skipClaudeSchedCheck, 함수: 옵션.claudeSchedCheck, 파일: 옵션.claudeSchedStateFile, 기본: 클로드예약건강점검, id: 'claude-sched-health', kind: 'claude_sched', 이름: '클로드 예약 자동 순환' },
    { 끔: 옵션.skipClaudeRenewCheck, 함수: 옵션.claudeRenewCheck, 파일: 옵션.claudeRenewStateFile, 기본: 클로드로그인갱신건강점검, id: 'claude-login-renew-health', kind: 'claude_login_renew', 이름: '클로드 로그인 자동 갱신' },
    { 끔: 옵션.skipTistoryKeepaliveCheck, 함수: 옵션.tistoryKeepaliveCheck, 파일: 옵션.tistoryKeepaliveStateFile, 기본: 티스토리세션건강점검, id: 'tistory-keepalive-health', kind: 'tistory_keepalive', 이름: '티스토리 세션 유지' },
    { 끔: 옵션.skipNightlyQaCheck, 함수: 옵션.nightlyQaCheck, 파일: 옵션.nightlyQaFile, 기본: ({ 상태파일, 지금 }) => 야간QA점검({ ...(상태파일 ? { 경로: 상태파일 } : {}), 지금 }).문제, id: 'nightly-qa-health', kind: 'nightly_qa', 이름: '클라우드 야간 QA' },
    // 12-16 — 서버 주간 AI 인용 측정(site-visits-ai)은 한쪽 서비스만 막혀도 성공으로 끝나 12-14 Claude 키 소진을 아무도 몰랐다. 받아 온 방문 요약의 AI 칸을 본다.
    { 끔: 옵션.skipAiMeasureCheck, 함수: 옵션.aiMeasureCheck, 파일: 옵션.aiMeasureFile, 기본: ({ 상태파일, 지금 }) => AI측정점검({ ...(상태파일 ? { 경로: 상태파일 } : {}), 지금 }).문제, id: 'ai-search-measure', kind: 'ai_search_measure', 이름: 'AI 인용 측정',
      제목: (문제) => `AI 인용 측정 손볼 곳 ${문제.length}건` },
    // 12-22 — 올린 뒤 GitHub가 도는 시험이 두 번 이어 깨지면 AI가 고친다(tools/ci고침감시.js). 못 고친 것과 오래 못 읽은 것만 싣는다.
    { 끔: 옵션.skipCiRepairCheck, 함수: 옵션.ciRepairCheck, 파일: 옵션.ciRepairStateFile, 기본: ({ 상태파일, 지금 }) => CI고침점검({ ...(상태파일 ? { 상태파일 } : {}), 지금 }), id: 'ci-repair', kind: 'ci_repair', 이름: 'GitHub 시험',
      제목: () => 'GitHub 시험에 손볼 곳이 있습니다' },
    // 12-26 — 새벽 손님 걷기가 찾은 흠을 같은 회차가 고친 결과. 못 고친 것, 내보내기만 남은 것, 하루 안에 고친 것을 싣는다.
    { 끔: 옵션.skipCiRepairCheck, 함수: 옵션.walkRepairCheck, 파일: 옵션.ciRepairStateFile, 기본: ({ 상태파일, 지금 }) => 걷기점검({ ...(상태파일 ? { 상태파일 } : {}), 지금 }), id: 'walk-repair', kind: 'walk_repair', 이름: '손님 화면',
      제목: (문제) => `손님 화면: ${[...Map.groupBy(문제, (x) => x.split(':')[0])].map(([말, 들]) => `${말} ${들.length}건`).join(', ')}` }, // 실을 일이 많은 날에는 제목이 40자에서 잘린다
    { 끔: 옵션.skipGcsBackupCheck, 함수: 옵션.gcsBackupCheck, 파일: 옵션.gcsBackupFile, 기본: ({ 상태파일, 지금 }) => GCS백업점검({ ...(상태파일 ? { 경로: 상태파일 } : {}), 지금 }).문제, id: 'gcs-backup-health', kind: 'gcs_backup', 이름: '2차 GCS 암호 백업' },
    // 12-12 — 회차마다 실패하는 Windows 예약(작업 스케줄러는 마지막 결과만 남긴다). 「SYNK 예약 결과 기록」이 30분마다 남긴 이력에 지금 결과를 더해 연속 실패만 본다(tools/예약결과.js).
    { 끔: 옵션.skipSchedTaskCheck, 함수: 옵션.schedTaskCheck, 파일: 옵션.schedTaskHistoryFile, 기본: ({ 상태파일, 지금 }) => require('./예약결과.js').점검({ 상태파일, 지금 }).map(s => s
      .replaceAll('SYNK 수집 서버 받기','수집 자료 받기')
      .replaceAll('SYNK 서버 자동화 받기','성과 장부 반영')
      .replaceAll('SYNK 자동화 서버 받기','자동화 변경안 반영')), id: 'sched-task-failures', kind: 'sched_tasks', 이름: 'SYNK 예약',
      제목: (문제) => `손볼 SYNK 예약 ${문제.length}건` },
    // 12-25 「예약됨」이나 「성공」이라는 글 대신 어제 나간 편, 예약의 마지막 성공, 받아 온 자료의 날짜를 실제로 센다(tools/결과감시.mjs).
    { 끔: 옵션.skipOutcomeCheck, 함수: 옵션.outcomeCheck, 기본: ({ 지금 }) => require('./결과감시.mjs').아침줄({ 지금 }), id: 'outcome-watch', kind: 'outcome', 이름: '결과 감시',
      제목: (문제) => `실제로 나오지 않은 것 ${문제.length}건` },
    { 끔: 옵션.skipReelsLogoutCheck, 함수: 옵션.reelsLogoutCheck, 파일: 옵션.reelsLogoutStateFile, 기본: 인스타릴스로그아웃점검, id: 'reels-logout-pause', kind: 'reels_logout', 이름: '인스타 릴스 수집',
      // 파일이 깨져 못 읽은 것까지 「로그인 풀림」으로 보이지 않게, 실제 로그아웃 멈춤일 때만 그 제목을 쓴다(GA5).
      제목: (문제) => (문제.some((m) => m.includes('로그아웃 멈춤')) ? '인스타 릴스 수집 로그인 풀림' : '인스타 릴스 수집 점검 필요') },
  ]) {
    if (점검.끔 === true || !(점검.함수 || 점검.파일 || !process.env.NODE_TEST_CONTEXT)) continue;
    try {
      const 문제 = await (점검.함수 || 점검.기본)({ 상태파일: 점검.파일, 지금: now });
      if (Array.isArray(문제) && 문제.length > 0) {
        수집이벤트.push({
          id: 점검.id,
          kind: 점검.kind,
          needs_attention: true,
          notify: true,
          title: (typeof 점검.제목 === 'function' ? 점검.제목(문제) : 점검.제목) || `${점검.이름} 점검 필요 (${문제.length}건)`,
          detail: 문제.slice(0, 5).join(' · '),
        });
      }
    } catch { /* 이 점검 실패가 아침 점검을 막지 않게 한다 */ }
  }

  // 레이더 후속 처리: 새 PULSE 수주 브리프 · 새 엔진 공식 속보 (없으면 0건, 12-07). 시험에서는 함수나 폴더를 넘겼을 때만 본다.
  let radarRes = null;
  const 레이더알림 = new Map(); // 이벤트 id → { 종류, 키들 }: 본문에 실려 발송된 것만 알림 완료로 표시한다(GA1).
  if (옵션.skipRadarCheck !== true && (옵션.radarCheck || 옵션.radarDir || !process.env.NODE_TEST_CONTEXT)) {
    try {
      radarRes = 옵션.radarCheck
        ? await 옵션.radarCheck({ 뿌리: 옵션.radarDir, dryRun, 지금: now })
        : 레이더후속.실행({ 뿌리: 옵션.radarDir, dryRun, 지금: now });
      // 알림 대기(pending*)를 싣는다: 지난번에 못 보냈거나 본문에서 잘린 항목도 다시 실린다(GA1). 주입 함수가 new*만 주면 그것을 쓴다.
      const 브리프들 = (radarRes?.pendingBriefs ?? radarRes?.newBriefs) || [];
      const 속보들 = (radarRes?.pendingEngineNews ?? radarRes?.newEngineNews) || [];
      if (브리프들.length > 0) {
        // 초안 폴더 안내는 본문에 첫째로 실리는 브리프의 날짜 폴더(GA9).
        const 첫째 = 브리프들[0];
        const 폴더 = 첫째?.draft ? `초안: 레이더/제안초안/${path.basename(path.dirname(첫째.draft))}` : '';
        const 보일것 = 브리프들.slice(0, 3);
        const 묶음 = 레이더묶음(보일것.map((b) => ({ title: 자르기(b.title, 50), extra: 자르기(b.budget || 'TBD', 24), url: b.url || '' })), 폴더);
        // 요약 알림이 실려 발송되면 그 회차의 대기 브리프 전체를 알림 완료로 본다(A1).
        레이더알림.set('pulse-brief-radar', { 종류: 'brief', 키들: 브리프들.map((b) => b?.key) });
        수집이벤트.push({
          id: 'pulse-brief-radar',
          kind: 'pulse_brief_radar',
          needs_attention: true,
          notify: true,
          title: `PULSE 해외 수주 브리프 ${브리프들.length}건 (영문 초안 준비)`,
          detail: 묶음.글,
        });
      }
      if (속보들.length > 0) {
        const 보일것 = 속보들.slice(0, 3);
        const 묶음 = 레이더묶음(보일것.map((n) => ({ title: 자르기(n.title, 60), url: n.officialUrl || n.url || '' })), '');
        레이더알림.set('engine-news-radar', { 종류: 'engine', 키들: 속보들.map((n) => n?.key) });
        수집이벤트.push({
          id: 'engine-news-radar',
          kind: 'engine_news_radar',
          needs_attention: true,
          notify: true,
          title: `AI 영상 엔진 공식 속보 ${속보들.length}건`,
          detail: 묶음.글,
        });
      }
      // SHIFT 해외 B2B 리드(12-09): 링크 없는 영문 콜드메일 초안만 준비한다. 발송은 전용 도메인이 정해진 뒤 사람이 한다.
      // GA7 · r2 GA8: 여러 날짜의 대기 리드가 쌓여 있을 때는 3일까지 모두 나열하고, 4일 이상이면 시작~끝 범위로 축약해 240자 안에서 절대 잘리지 않게 한다.
      const 리드들 = (radarRes?.pendingLeads ?? radarRes?.newLeads) || [];
      if (리드들.length > 0) {
        const 폴더날짜들 = [...new Set(리드들.map((l) => (l?.draft ? path.basename(path.dirname(l.draft)) : (l?.date || ''))).filter(Boolean))].sort();
        const 폴더표기 = 폴더날짜들.length <= 3
          ? 폴더날짜들.join(', ')
          : `${폴더날짜들[0]}~${폴더날짜들.at(-1)} (${폴더날짜들.length}일)`;
        const 폴더 = 폴더날짜들.length ? `초안: 레이더/해외리드초안/${폴더표기}` : '';
        const 최신우선 = [...리드들].sort((a, b) => String(b?.date || '').localeCompare(String(a?.date || '')));
        const 보일것 = 최신우선.slice(0, 3);
        const 묶음 = 레이더묶음(보일것.map((l) => ({ title: 자르기(l.organizer || l.title, 50), extra: l.need ? 자르기(l.need, 24) : '', url: l.url || '' })), 폴더);
        레이더알림.set('shift-b2b-lead-radar', { 종류: 'lead', 키들: 리드들.map((l) => l?.key) });
        수집이벤트.push({
          id: 'shift-b2b-lead-radar',
          kind: 'shift_b2b_lead_radar',
          needs_attention: true,
          notify: true,
          title: `SHIFT 해외 B2B 리드 ${리드들.length}건 (링크 없는 영문 메일 초안 준비, 발송 전)`,
          detail: 묶음.글,
        });
      }
    } catch { /* 레이더 후속 처리 실패가 아침 점검을 막지 않게 한다 */ }
  }

  // 만료 D-7과 Claude 85% 경보는 본문만들기의 8건 자르기 뒤로 밀리지 않게 맨 앞에 싣는다(2차 교차 검수 GB4).
  const 최우선이벤트 = [];

  // 12-25 GPT 앱 예약이 빈손으로 끝나고 있는지(건강하면 0건). 다가올 만료와 달리 이미 멈춘 것이라 그보다 앞에 싣는다.
  //   시험에서는 함수를 넘겼을 때만 본다(이 PC의 실제 앱 기록을 읽지 않게).
  if (옵션.skipGptAppTaskCheck !== true && (옵션.gptAppTaskCheck || !process.env.NODE_TEST_CONTEXT)) {
    let 이벤트;
    try {
      const 읽기 = 옵션.gptAppTaskCheck || (({ 지금 }) => require('./클로드예약/회차조회.js').stalledTasks({ now: 지금.getTime() }));
      이벤트 = GPT앱예약이벤트(await 읽기({ 지금: now }), now.getTime());
    } catch { 이벤트 = GPT앱예약이벤트({ failed: true }); } // 아침 점검은 막지 않되, 감시가 조용히 멈추지도 않게 한다
    if (이벤트) 최우선이벤트.push(이벤트);
  }

  // 계정·크레딧·구독 만료 D-7 (없으면 0건, 12-06). 시험에서는 함수나 감시 파일을 넘겼을 때만 본다(이 PC의 보안 폴더를 읽지 않게).
  if (옵션.skipExpiryCheck !== true && (옵션.expiryCheck || 옵션.expiryWatchFile || !process.env.NODE_TEST_CONTEXT)) {
    try {
      const 임박 = 옵션.expiryCheck
        ? await 옵션.expiryCheck({ 지금: now })
        : 만료계정점검.만료임박점검({ 지금: now, 감시파일: 옵션.expiryWatchFile, 오픈AI허용파일: 옵션.openaiBudgetFile });
      if (Array.isArray(임박) && 임박.length > 0) {
        최우선이벤트.push({
          id: 'expiry-watch',
          kind: 'expiry',
          needs_attention: true,
          notify: true,
          title: `만료 임박 ${임박.length}건`,
          // 2건 이상이면 짧은 꼴로 이어 다섯 건이 모두 240자 안에 들게 한다(12-06 GPT 검수 GA10).
          detail: 만료계정점검.만료요약(임박, { 상한: 240, 최대: 5 }),
        });
      }
    } catch { /* 만료 점검 실패가 아침 점검을 막지 않게 한다 */ }
  }

  // Claude 앱 로그인 계정 주간 85% (넘지 않으면 0건, 12-06). 시험에서는 함수나 파일을 넘겼을 때만 본다.
  if (옵션.skipAppAccountCheck !== true
    && (옵션.appAccountCheck || 옵션.claudeConfigFile || 옵션.claudeSubsDir || 옵션.claudeAppConfigFile || 옵션.claudeEnv || !process.env.NODE_TEST_CONTEXT)) {
    try {
      const 한도 = 옵션.appAccountCheck
        ? await 옵션.appAccountCheck({ 지금: now })
        : 만료계정점검.앱계정한도점검({ 지금: now, 환경: 옵션.claudeEnv, 앱설정파일: 옵션.claudeAppConfigFile, 클로드설정파일: 옵션.claudeConfigFile, 구독폴더: 옵션.claudeSubsDir });
      if (한도?.문제?.제목) {
        최우선이벤트.push({
          id: 'claude-app-weekly-limit',
          kind: 'claude_app_limit',
          needs_attention: true,
          notify: true,
          title: 한도.문제.제목,
          detail: 한도.문제.세부 || '',
        });
      }
    } catch { /* 앱 계정 점검 실패가 아침 점검을 막지 않게 한다 */ }
  }

  // Claude CLI /usage 형식 변경 카나리(12-12 설계 A3). 정상 응답을 못 읽을 때와 연속 2일 건너뛸 때만 맨 앞에 싣는다.
  // 시험에서는 함수를 넘겼을 때만 본다(이 PC의 Claude 계정을 건드리지 않게). 실패해도 아침 점검을 막지 않는다.
  if (옵션.skipCliCanaryCheck !== true && (옵션.cliCanaryCheck || !process.env.NODE_TEST_CONTEXT)) {
    try {
      const 결과 = 옵션.cliCanaryCheck
        ? await 옵션.cliCanaryCheck({ 지금: now, dryRun })
        : await cli파서카나리.실행({ 지금: now, dryRun });
      const 이벤트 = cli파서카나리.아침점검이벤트(결과);
      if (이벤트) 최우선이벤트.push(이벤트);
    } catch { /* 카나리 실패가 아침 점검을 막지 않게 한다 */ }
  }

  // 24시간 넘게 답하지 않은 고객 문의는 맨 앞으로 올린다(Wave 3C). 시험에서는 함수를 넘겼을 때만 본다.
  // 운영 값이 있는데 읽지 못했거나(토큰 오류 · 깨진 응답) 서버가 원문을 못 읽은 문의를 알려 오면 경고를 남긴다.
  // 이 경고들도 8건 자르기에 묻히지 않게 최우선이벤트에 싣되, 실제 미응답(cs-overdue)보다는 뒤에 둔다(아스트라 P2 #6 · 페이블 P2).
  let cs점검실패 = null;
  let cs못읽음 = 0;
  if (옵션.skipCsOverdueCheck !== true && (옵션.csOverdueCheck || !process.env.NODE_TEST_CONTEXT)) {
    try {
      const 미응답 = 옵션.csOverdueCheck ? await 옵션.csOverdueCheck({ 지금: now }) : await cs미응답점검();
      if (미응답?.failed === true) cs점검실패 = String(미응답.reason || 'unknown').slice(0, 40);
      cs못읽음 = Number.isInteger(미응답?.unreadableCount) && 미응답.unreadableCount > 0 ? 미응답.unreadableCount : 0;
      const 건수 = Number(미응답?.count) || 0;
      if (건수 > 0) {
        const 목록 = Array.isArray(미응답.items) ? 미응답.items : [];
        const 긴급 = 목록.filter((x) => x?.tier === 'urgent').length;
        const 최장 = 목록.reduce((m, x) => Math.max(m, Number(x?.overdueHours) || 0), 0);
        최우선이벤트.push({
          id: 'cs-overdue',
          kind: 'cs_overdue',
          needs_attention: true,
          notify: true,
          title: `24시간 미응답 고객 문의 ${건수}건`,
          detail: `긴급 ${긴급}건 · 기한 넘긴 지 최장 ${최장}시간 · ${cs작업실주소()}/?tab=crm&section=inquiries`,
        });
      }
    } catch { cs점검실패 = 'check_error'; /* 미응답 점검 실패가 아침 점검을 막지 않게 한다 */ }
  }
  if (cs못읽음 > 0) {
    최우선이벤트.push({
      id: 'cs-overdue-unreadable',
      kind: 'cs_overdue_unreadable',
      needs_attention: true,
      notify: true,
      title: `원문을 읽지 못한 고객 문의 ${cs못읽음}건`,
      detail: `미응답 집계에서 빠진 문의가 있어요. 회사 프로그램 문의함에서 직접 확인해 주세요 · ${cs작업실주소()}/?tab=crm&section=inquiries`,
    });
  }
  if (cs점검실패) {
    최우선이벤트.push({
      id: 'cs-overdue-check-failed',
      kind: 'cs_overdue_check_failed',
      needs_attention: true,
      notify: true,
      title: '고객 문의 미응답 점검 확인 못 함',
      detail: `회사 서버 미응답 목록을 읽지 못했어요(${cs점검실패}). SYNK_CS_OVERDUE_TOKEN · 서버 상태를 확인해 주세요 · ${cs작업실주소()}/?tab=crm&section=inquiries`,
    });
  }
  // 12-24 새 AI 상담(홈페이지 질문창과 전화)은 한국어 요약으로 영업 칸에 싣는다. 급한 상담은 상담 서버가 그때 이미 알렸다.
  //   한 통이 나간 뒤에만 실은 것으로 적는다. 시험에서는 함수를 넘겼을 때만 본다.
  const 상담실은파일 = path.join(점검방, 'ai-consult-shown.json');
  let 새상담 = null;
  let 실은상담;
  if (옵션.skipConsultCheck !== true && (옵션.consultRead || !process.env.NODE_TEST_CONTEXT)) {
    try {
      const 상담 = await import('./lib/상담묶음.mjs');
      const 읽은것 = await (옵션.consultRead || 상담.상담읽기)();
      실은상담 = 상담.실은것읽기(상담실은파일);
      새상담 = 상담.상담이벤트(읽은것.상담들, { 실은것: 실은상담, 못읽은날: 읽은것.못읽은날 });
      if (새상담?.이벤트) 최우선이벤트.push(새상담.이벤트);
      else if (읽은것.못읽은날) throw new Error(`하루 목록 ${읽은것.못읽은날}개가 열리지 않음`);
      else if (새상담 && !dryRun) {
        // 그때 바로 알려 드린 상담뿐이라 실을 것이 없다. 번호만 적어 두어 다음 한 통이 며칠 치를 세지 않게 한다
        try { 상담.실은것적기(상담실은파일, 실은상담, 새상담.실린, now.getTime()); } catch (e) { console.error(`실은 상담을 적지 못함(다음 점검에 다시 적는다): ${e?.code || 'error'}`); }
      }
    } catch (오류) {
      최우선이벤트.push({
        id: 'ai-consult-unreadable', kind: 'ai_consult_unreadable', needs_attention: true, notify: true,
        title: 'AI 상담 기록을 읽지 못했어요',
        detail: `${clean(오류?.message || 오류, 160)}. 다시 읽히는 날 못 실은 상담까지 함께 실어요. 답할 상담은 그때그때 바로 알려 드려요.`,
      });
    }
  }
  if (옵션.skipCsOverdueCheck !== true && (옵션.inquiryAudit || !process.env.NODE_TEST_CONTEXT)) {
    let 점검;
    try {
      점검 = 옵션.inquiryAudit ? await 옵션.inquiryAudit() : await (await import('./문의발송점검.mjs')).운영점검();
    } catch { 점검 = null; }
    if (!점검?.ok || 점검.attention > 0 || 점검.bounces.suspected > 0) 최우선이벤트.push({
      id:'inquiry-mail-audit', kind:'inquiry_mail_audit', needs_attention:true, notify:!점검?.ok || 점검.attention>0,
      title:점검?.ok ? '문의 메일 확인 필요' : '문의 발송 점검을 끝내지 못했어요',
      detail:(점검 ? `최근 30일 확인 필요 ${점검.attention}건, 알림 실패 ${점검.followUpFailed}건, 전체 메일함 반송 의심 ${점검.bounces.suspected}건, 반송 조회 실패 ${점검.bounces.failed}개 계정. ` : '')+
        `문의함에서 발송 기록을 확인해 주세요. ${cs작업실주소()}/?tab=crm&section=inquiries`,
    });
  }
  // 12-25 견적을 보낸 뒤 챙길 손님(tools/신사업/후속.mjs): 수락, 답장, 이레 넘게 답이 없는 견적을 읽기만 한다. 매시간 보던 Codex 예약의
  //   등록이 사라져 손님이 수락해도 알리는 곳이 없었다. 아직 싣지 않은 일만 세어 싣고, 한 통이 나간 뒤에만 실은 것으로 적는다.
  //   메일함이나 회사 서버를 읽지 못한 날은 고쳐질 때까지 날마다 알린다.
  const 견적실은파일 = path.join(점검방, 'quote-follow-shown.json');
  const 실은견적 = () => { const x = JSON읽기(견적실은파일)?.todo; return Array.isArray(x) ? x : []; };
  let 견적할일 = [];
  if (옵션.skipQuoteFollowCheck !== true && (옵션.quoteFollow || !process.env.NODE_TEST_CONTEXT)) {
    let 못읽음 = false;
    try {
      const 후속 = await import('./신사업/후속.mjs');
      const { report, todo } = await (옵션.quoteFollow || 후속.monitor)({ record: !dryRun });
      const 줄 = 후속.morning(후속.unseen(todo, new Set(실은견적())));
      견적할일 = todo.map((x) => x.id);
      if (줄) 최우선이벤트.push({ id: 'quote-follow', kind: 'quote_follow', needs_attention: true, notify: true, ...줄 });
      못읽음 = report.unread > 0;
    } catch { 못읽음 = true; }
    if (못읽음) 최우선이벤트.push({ id: 'quote-follow-unreadable', kind: 'quote_follow_unreadable', needs_attention: true, notify: true,
      title: '보낸 견적의 답을 확인하지 못했어요',
      detail: `손님이 수락했거나 답장했을 수 있어요. 운영 승인함과 회사 메일함을 봐 주세요. ${cs작업실주소()}/?tab=ops-approvals` });
  }
  // 12-14 첫 연락 묶음: 승인을 기다리는 카드가 있는 날에만 「오늘 보낼 것 N건」과 운영 승인함 주소, 이틀 멈춤(한 번), 보냈는지 확인 필요를 싣는다.
  //   승인 묶음이 쌓이지 않게 8건 자르기에 묻히지 않는 맨 앞에 둔다. 읽기만 하고, 시험에서는 함수나 보관 폴더를 넘겼을 때만 본다.
  if (옵션.skipOutreachCheck !== true && (옵션.outreachCheck || 옵션.outreachDir || !process.env.NODE_TEST_CONTEXT)) {
    try {
      const 결과 = 옵션.outreachCheck
        ? await 옵션.outreachCheck({ 지금: now.getTime() })
        : (await import(require('node:url').pathToFileURL(path.join(__dirname, '영업자동화', 'lib', '첫연락.mjs')).href))
          .아침점검줄({ ...(옵션.outreachDir ? { dir: 옵션.outreachDir } : {}), ...(옵션.outreachStateFile ? { 상태파일: 옵션.outreachStateFile } : {}), 지금: now.getTime() });
      for (const e of 결과?.이벤트들 || []) if (e?.id && e?.title) 최우선이벤트.push(e);
    } catch (e) {
      // 보관함이 없는 PC는 빈 결과로 끝나 여기 오지 않는다. 여기 온 것은 보관함 · 첫 연락 기록 · 승인 상태 파일이 깨졌거나 읽지 못한 것이라,
      // 아침 점검은 끝까지 가되 한 줄로 알린다(12-15 카본 끝판 B). 까닭은 코드만 싣는다(경로가 섞이지 않게)
      const 까닭 = String(e?.code || e?.name || 'UNKNOWN').slice(0, 60);
      최우선이벤트.push({ id: 'sales-outreach-check-failed', kind: 'sales_outreach', needs_attention: true, notify: true,
        title: '첫 연락 묶음 점검 확인 못 함',
        detail: `첫 연락 보관함이나 승인 상태를 읽지 못했어요(${까닭}). node tools/영업자동화/cli.mjs 첫연락으로 상태를 확인해 주세요.` });
    }
  }
  // 12-18 판매처 공개 화면(tools/판매처점검.mjs): 숨고와 크몽의 대표 작업과 값이 로그인 없이 보는 화면에 기대대로 있는지 본다.
  //   심사 통과는 알림이 실제로 나간 뒤에만 기록해 한 번 싣고(아래 보낸 뒤 판매처통과기록), 기한 지남 · 빠짐 · 기대에 없는 편 · 옛 이름 ·
  //   다른 값은 보이는 날마다, 못 읽음은 둘째 날부터(404 · 410은 바로) 싣는다. 문제가 없는 날은 아무것도 싣지 않는다.
  //   시험에서는 함수를 넘겼을 때만 본다(공개 화면을 부르지 않게).
  let 판매처판 = null;
  let 판매처통과기록 = 옵션.storefrontRecord || null;
  if (옵션.skipStorefrontCheck !== true && (옵션.storefrontCheck || !process.env.NODE_TEST_CONTEXT)) {
    try {
      let 결과;
      if (옵션.storefrontCheck) 결과 = await 옵션.storefrontCheck({ 지금: now.getTime(), 쓰기: !dryRun });
      else {
        const 판매처 = await import(require('node:url').pathToFileURL(path.join(__dirname, '판매처점검.mjs')).href);
        판매처통과기록 = 판매처통과기록 || 판매처.통과기록;
        결과 = await 판매처.점검({ 지금: now.getTime(), 쓰기: !dryRun });
      }
      판매처판 = 결과 || null;
      for (const e of 결과?.이벤트들 || []) if (e?.id && e?.title) 최우선이벤트.push(e);
    } catch (e) {
      const 까닭 = String(e?.code || e?.name || 'UNKNOWN').slice(0, 60);
      최우선이벤트.push({ id: 'storefront-check-failed', kind: 'storefront', needs_attention: true, notify: true,
        title: '판매처 공개 화면 점검 확인 못 함',
        detail: `숨고와 크몽 공개 화면 대조가 멈췄어요(${까닭}). node tools/판매처점검.mjs로 지금 상태를 볼 수 있어요.` });
    }
  }
  // 12-19 계정 낱말 댓글 셈(tools/댓글낱말점검.mjs): @synk.mn 「ТЕСТ」 같은 계정 낱말 줄이 걸려 있는 동안 서버 댓글 원장과 작업실 받은편지함을
  //   읽기만 해서, 끝줄 끝나는 날 이틀 전에 이어 갈지를, 메타 자동 공개 답글이 끊긴 날에는 멈춤 의심을, 서버 답글이 낱말 댓글에 겹친 날에는
  //   겹침을, 못 읽은 날에는 못 읽음을 싣는다. 사흘마다 다섯 번의 셈은 문제가 없으면 알림 대신 줄의 오리진 장 기록에 적는다(공용 작업본에서
  //   쓰고 그 장만 올린다, 12-19 오리진). 다섯째에 10건이 안 되거나 장에 적지 못한 날만 셈을 싣는다. 시험에서는 함수를 넘겼을 때만 본다.
  if (옵션.skipAccountWordCheck !== true && (옵션.accountWordCheck || !process.env.NODE_TEST_CONTEXT)) {
    try {
      const 결과 = 옵션.accountWordCheck
        ? await 옵션.accountWordCheck({ 지금: now.getTime() })
        : await (await import(require('node:url').pathToFileURL(path.join(__dirname, '댓글낱말점검.mjs')).href)).점검({ 지금: now.getTime() });
      for (const e of 결과?.이벤트들 || []) if (e?.id && e?.title) 최우선이벤트.push(e);
    } catch (e) {
      const 까닭 = String(e?.code || e?.name || 'UNKNOWN').slice(0, 60);
      최우선이벤트.push({ id: 'account-word-check-failed', kind: 'account_word', needs_attention: true, notify: true,
        title: '계정 낱말 댓글 셈 확인 못 함',
        detail: `계정 낱말 파일이나 셈 도구를 읽지 못했어요(${까닭}). node tools/댓글낱말점검.mjs로 지금 상태를 볼 수 있어요.` });
    }
  }

  // 12-19 1호 책 주간 업데이트(tools/책업데이트점검.mjs): 판매 글이 매주 월요일을 약속하는데 글이 빠졌거나, 써 두고 라이브에
  //   안 올렸으면 화요일 아침부터 날마다 싣는다. 라이브 못 읽음은 둘째 날부터다. 문제가 없는 날은 아무것도 싣지 않는다.
  //   시험에서는 함수를 넘겼을 때만 본다(공개 화면을 부르지 않게).
  if (옵션.skipBookUpdateCheck !== true && (옵션.bookUpdateCheck || !process.env.NODE_TEST_CONTEXT)) {
    try {
      const 결과 = 옵션.bookUpdateCheck
        ? await 옵션.bookUpdateCheck({ 지금: now.getTime(), 쓰기: !dryRun })
        : await (await import(require('node:url').pathToFileURL(path.join(__dirname, '책업데이트점검.mjs')).href)).점검({ 지금: now.getTime(), 쓰기: !dryRun });
      for (const e of 결과?.이벤트들 || []) if (e?.id && e?.title) 최우선이벤트.push(e);
    } catch (e) {
      const 까닭 = String(e?.code || e?.name || 'UNKNOWN').slice(0, 60);
      최우선이벤트.push({ id: 'book-update-check-failed', kind: 'book_update', needs_attention: true, notify: true,
        title: '책 주간 업데이트 점검 확인 못 함',
        detail: `책 주간 업데이트 점검이 멈췄어요(${까닭}). node tools/책업데이트점검.mjs로 지금 상태를 볼 수 있어요.` });
    }
  }

  // 지난주 길별 성적표는 한국 시각 월요일에만 싣는다. 시험에서는 주입한 점검만 실행한다.
  if (옵션.skipScoreboardCheck !== true && (옵션.scoreboardCheck || 옵션.문의동기화함수 || !process.env.NODE_TEST_CONTEXT)
      && new Date(kst날짜(now)).getUTCDay() === 1) {
    try {
      const 점검 = 옵션.scoreboardCheck
        || (await import(require('node:url').pathToFileURL(path.join(__dirname, '마케팅성적표', '성적표.mjs')).href)).아침점검용;
      const 인자 = { 지금: now.getTime(), 쓰기: !dryRun };
      if (옵션.문의동기화함수) 인자.문의동기화함수 = 옵션.문의동기화함수;
      const 결과 = await 점검(인자);
      for (const e of Array.isArray(결과) ? 결과 : 결과?.이벤트들 || []) if (e?.id && e?.title) 최우선이벤트.push(e);
    } catch (e) {
      const 까닭 = String(e?.code || e?.name || 'UNKNOWN').slice(0, 60);
      최우선이벤트.push({ id: 'marketing-play-scoreboard-failed', kind: 'marketing_scoreboard', needs_attention: true, notify: true,
        title: '마케팅 길별 성적표 확인 못 함',
        detail: `성적표 집계가 멈췄어요(${까닭}). node tools/마케팅성적표/성적표.mjs 요약으로 확인할 수 있어요.` });
    }
  }

  // 12-19 앱 소개서(tools/앱소개서점검.mjs, 유호님 「응, 붙여 줘」): 소개서가 출시 예정으로 적은 기능이 열렸는지와
  //   소개서 PDF 세 사본(저장소 판, 홈 사본, synk.im 파일)이 같은지 본다. 열렸는데 출시 예정 줄이 남았으면 고칠 소개서와 쪽을
  //   날마다 싣고, 사본 다름과 못 읽음은 둘째 날부터(파일 없음은 바로) 싣는다. 문제가 없는 날은 아무것도 싣지 않는다.
  //   여덟 줄 자르기에 묻히지 않게 최우선이벤트에 싣는다(드물게만 생긴다). 시험에서는 함수를 넘겼을 때만 본다.
  if (옵션.skipIntroCheck !== true && (옵션.introCheck || !process.env.NODE_TEST_CONTEXT)) {
    try {
      let 결과;
      if (옵션.introCheck) 결과 = await 옵션.introCheck({ 지금: now.getTime(), 쓰기: !dryRun });
      else {
        const 소개서 = await import(require('node:url').pathToFileURL(path.join(__dirname, '앱소개서점검.mjs')).href);
        결과 = await 소개서.점검({ 지금: now.getTime(), 쓰기: !dryRun });
      }
      for (const e of 결과?.이벤트들 || []) if (e?.id && e?.title) 최우선이벤트.push(e);
    } catch (e) {
      const 까닭 = String(e?.code || e?.name || 'UNKNOWN').slice(0, 60);
      최우선이벤트.push({ id: 'app-intro-check-failed', kind: 'app_intro', needs_attention: true, notify: true,
        title: '앱 소개서 점검 확인 못 함',
        detail: `앱 소개서 자동 점검이 멈췄어요(${까닭}). node tools/앱소개서점검.mjs로 지금 상태를 볼 수 있어요.` });
    }
  }
  // 12-22 페이스북 표지(tools/lib/게시표지점검.js, 유호님 「아침 점검에 넣기」): 예약 도구가 표지를 못 넣고 건 편을 싣는다. 12-25부터 인스타 릴스도 본다.
  //   빠질 때마다 한 번만, 여러 편이면 한 줄로 묶어 싣고 못 보냈거나 여덟 줄 밖으로 잘린 편은 다음 날 다시 싣는다. 묻히지 않게
  //   최우선이벤트에 싣는다(드물게만 생긴다). 기록은 예약을 건 사본과 운영 사본에 남으므로 두 곳을 본다. 시험에서는 함수를 넘겼을 때만 본다.
  if (옵션.skipPostCoverCheck !== true && (옵션.postCoverCheck || !process.env.NODE_TEST_CONTEXT)) {
    try {
      const 뿌리 = path.join(__dirname, '..');
      const 이벤트 = await (옵션.postCoverCheck || 게시표지점검)({
        뿌리들: [공용작업본(옵션.mainRepoRoot || 뿌리), 뿌리], 보낸폴더: path.join(점검방, 'outbox'), 지금: now.getTime() });
      if (이벤트) 최우선이벤트.push(이벤트);
    } catch (e) {
      const 까닭 = String(e?.code || e?.name || 'UNKNOWN').slice(0, 60);
      최우선이벤트.push({ id: 'post-cover-check-failed', kind: 'post_cover', needs_attention: true, notify: true,
        title: '게시 표지 점검 확인 못 함',
        detail: `게시 기록을 읽지 못해 표지가 빠진 편이 있는지 알 수 없어요(${까닭}).` });
    }
  }
  // 12-19 남은 일 날짜 알림(tools/남은일날짜.js): 트랙의 열린 「남은 일」 칸에 적힌 날이 됐거나 지난 줄을 맨 끝 「날이 된 남은 일」 칸에
  //   한 줄씩 싣는다. 일주일 안에 날이 된 줄만 한 줄씩(본문에는 6줄까지), 더 묵은 줄은 수 한 줄. 한 번짜리 예약 이름(-YYYYMMDD)이 붙은 날은
  //   그 예약이 하므로 이튿날부터 싣는다. 읽기만 하고, 시험에서는 함수나 트랙 파일을 넘겼을 때만 본다.
  if (옵션.skipTrackDueCheck !== true && (옵션.trackDueCheck || 옵션.trackFile || !process.env.NODE_TEST_CONTEXT)) {
    try {
      const 결과 = 옵션.trackDueCheck
        ? await 옵션.trackDueCheck({ 지금: now.getTime() })
        : require('./남은일날짜.js').아침점검줄({ ...(옵션.trackFile ? { 트랙파일: 옵션.trackFile } : {}), 지금: now });
      for (const e of 결과?.이벤트들 || []) if (e?.id && e?.title) 수집이벤트.push({ ...e, kind: 'track_due' });
    } catch (e) {
      const 까닭 = String(e?.code || e?.name || 'UNKNOWN').slice(0, 60);
      수집이벤트.push({ id: 'track-due-check-failed', kind: 'track_due', needs_attention: true, notify: true,
        title: '남은 일 날짜 알림 확인 못 함',
        detail: `트랙을 읽지 못했어요(${까닭}). node tools/남은일날짜.js로 확인해 주세요.` });
    }
  }
  const 시험생략 =process.env.NODE_TEST_CONTEXT && !옵션.sovereignManifestPath && !옵션.sovereignPackPath && !옵션.sovereignStateFile;
  const 상태파일 = 시험생략 ? null : 옵션.sovereignStateFile ?? 고유엔진상태경로(옵션.sovereignManifestPath);
  const 정책경로 = { manifestPath: 옵션.sovereignManifestPath, packPath: 옵션.sovereignPackPath };
  const sovereign = 시험생략
    ? { ok: true, status: 'skipped', activeModels: 0, activeRules: 0, models: [], issues: [], newlyActivated: false }
    : 고유엔진건강점검({
      ...정책경로, fluencyAdvisoryStatsFile: 옵션.fluencyAdvisoryStatsFile,
      stateFile: 상태파일, now, persist: false, env: 옵션.env,
    });
  const sovereignTaste = sovereign.status === 'active' && sovereign.tasteActive
    ? await 요약활성Taste예측({ ...정책경로, now, ledgerPath: 옵션.sovereignLedgerPath ?? 옵션.ledgerPath,
      env: 옵션.env, 연결: 옵션.연결 })
    : null;
  if (sovereign.status === 'attention') {
    최우선이벤트.push({ id: 'sovereign-health', needs_attention: true, title: 'SYNK 고유 엔진 점검 필요',
      detail: sovereign.issues.join(' ') });
  } else if (sovereign.status === 'active' && sovereign.newlyActivated) {
    최우선이벤트.push({ id: 'sovereign-activated', needs_attention: true,
      ...(sovereignTaste?.matched > 0 && {
        detail: `SYNK-Taste-1이 게시 형식 ${sovereignTaste.checked}개 중 ${sovereignTaste.matched}개의 72시간 반응을 예측했어요.`,
      }),
      title: `SYNK 고유 엔진 활성: ${sovereign.activeModels}개 모델, ${sovereign.activeRules}개 규칙 적용 중` });
  }
  let 실적 = '';
  const { 전날실적, 영업목록 } = require('./lib/아침실적.cjs');
  const 업무루트 = 옵션.resultRoot || (!process.env.NODE_TEST_CONTEXT && 공용작업본(옵션.mainRepoRoot || path.join(__dirname, '..')));
  if (업무루트) {
    try {
      const 요약 = 전날실적(업무루트, now, 옵션.localResults || path.join(로컬앱폴더(), 'synk'));
      실적 = 요약.실적;
      수집이벤트.unshift(...요약.결과);
    } catch { 수집이벤트.push({ id: 'result-error', needs_attention: true, title: '어제 진행 기록을 읽지 못했어요' }); }
  }
  let 판단요약='';
  if (업무루트 && !dryRun && !process.env.NODE_TEST_CONTEXT && !옵션.resultRoot && !옵션.radarDir && !옵션.radarCheck && !옵션.skipRadarCheck) {
    try {
      const {board}=await import('./그록마케팅/수주목록.mjs');
      const base=path.join(os.homedir(),'Documents','SYNK-보관함','홍보마케팅');
      const {summary:s}=board({repo:업무루트,dir:path.join(base,'뮤즈'),root:path.join(base,'웹봇')},[],now.getTime());
      const due=s.follow.filter(t=>t<=now.getTime()).length;
      if(s.open) 수집이벤트.unshift({id:'sales-followup',needs_attention:true,
        title:`수주 진행 ${s.open}건 중 오늘과 내일 마감 ${s.urgent}건, 수시 모집 ${s.rolling}건`,
        detail:`승인 후 제출 대기 ${s.submit}건, 증빙 대조 ${s.proof}건, 48시간 경과 ${due}건, 7일 점검 ${s.week.filter(t=>t<=now.getTime()).length}건, 회신 후속 ${s.response}건. 홍보마케팅/뮤즈/수주목록.md`});
    } catch { 수집이벤트.unshift({id:'sales-board-error',needs_attention:true,title:'수주 목록 갱신 실패. 이전 목록의 기준 시각을 확인하세요.'}); }
  }
  if (!process.env.NODE_TEST_CONTEXT && 업무루트) {
    try {
      const {아침문구}=await import('./lib/판단사용.mjs');
      const title=아침문구(now.getTime());
      if (title && (!title.startsWith('최근 14일') || /확인 필요|미확인/.test(title))) 수집이벤트.push({id:'decision-usage',title,needs_attention:true});
      else 판단요약=title;
    } catch { /* 다른 아침 점검은 그대로 계속한다. */ }
  }
  수집이벤트.unshift(...최우선이벤트);
  // git 잠금 치움 안내: 이미 한 번 알린 notice id는 다시 알리지 않는다.
  const 본알림파일 = path.join(점검방, 'seen-notices.json');
  const 본알림 = new Set(JSON읽기(본알림파일, []));
  const 잠금안내 = 전체이벤트.filter((e) => e.kind === 'notice' && e.needs_attention && !본알림.has(e.id));

  // 문서·장부 크기 점검(doc-bloat-audit)은 세션이 고칠 일이라 유호님 텔레그램 본문에서는 뺀다(12-07 헤르메스 소음 정리). 반환값 docBloatAudit에는 남긴다.
  const 문서비대 = 수집이벤트.find((e) => e.id === 'doc-bloat-audit') || null;
  const 모은항목 = [
    ...수집이벤트.filter((e) => e.needs_attention === true && e.notify !== false && e.id !== 'doc-bloat-audit'),
    ...잠금안내,
  ];
  // 일주일 넘게 묵은 날짜 줄의 수는 다른 알릴 것이 있는 날에만 덧붙인다 — 그 수 하나로 매일 한 통이 나가지 않게(12-19).
  const 알림항목 = 모은항목.every((e) => e.id === 'track-due-older') ? [] : 모은항목;

  const 요약 = {
    checkedAt: now.toISOString(),
    day: kst날짜(now),
    ...(판단요약 && {decisionUsage:판단요약}),
    dryRun,
    revived: 되살림?.예약 ? { task: 되살림.예약, result: 되살림.결과 } : null,
    sweptTemp: 임시정리.지움,
    archivedNotes: 0,
    workflowBoardSync,
    sovereign,
    ...(sovereignTaste && { sovereignTaste }),
    counts: {
      backupComponents: backup.components.length,
      snsConnections: sns.connections?.length || 0,
      opsAvailable: ops.available,
      attention: 알림항목.length,
    },
    attentionIds: 알림항목.map((x) => x.id),
    shownIds: 보고항목(알림항목).map((x) => x.id),
    docBloatAudit: 문서비대 ? { title: 문서비대.title, detail: 문서비대.detail } : null,
    radar: radarRes ? {
      newBriefs: radarRes.newBriefs?.length || 0,
      newEngineNews: radarRes.newEngineNews?.length || 0,
      ignoredRumors: radarRes.ignoredRumors || 0,
      // 해외 리드가 있을 때만 싣는다(리드가 없는 날의 요약 꼴은 12-07 그대로).
      ...(radarRes.newLeads?.length ? { newLeads: radarRes.newLeads.length } : {}),
    } : null,
    radarNotified: null,
    opusRouting,
  };

  if (!알림항목.length && !되살림?.예약) {
    return { ...요약, status: 'ok', sent: false, text: '' };
  }

  let text = 본문만들기(알림항목, 되살림, 실적);
  if (판단요약 && text.length + 판단요약.length<4090) text+='\n'+판단요약;
  if (dryRun) {
    return { ...요약, status: 'dryrun', sent: false, text };
  }

  // 하루 1통 중복 방지
  const outboxDir = path.join(점검방, 'outbox');
  fs.mkdirSync(outboxDir, { recursive: true });
  const claim = path.join(outboxDir, `daily-${요약.day}.claim`);
  const receipt = path.join(outboxDir, `daily-${요약.day}.receipt.json`);
  try {
    fs.writeFileSync(claim, now.toISOString(), { flag: 'wx', encoding: 'utf8' });
  } catch (e) {
    if (e.code === 'EEXIST') {
      return { ...요약, status: 'already_claimed', sent: false, text };
    }
    throw e;
  }

  const sendFn = 옵션.sender || ((target, msg, opts) => 텔레그램.보내기(target, msg, opts));
  if (radarRes && 업무루트 && !옵션.radarCheck && (radarRes.pendingBriefs?.length || radarRes.pendingLeads?.length)) {
    try {
      const 수 = 영업목록(옵션.radarDir || path.join(업무루트, '.tmp', '레이더'), radarRes);
      if (수) {
        const 목록안내 = text.replace('오늘 볼 영업 기회', '오늘 볼 영업 기회  PC 목록 .tmp/레이더/영업검토.md');
        if (목록안내.length <= 4096) text = 목록안내;
      }
    } catch { /* 본문의 원래 초안 위치를 유지한다 */ }
  }
  let sendResult;
  try {
    sendResult = await sendFn(대상, text, { silent: true });
  } catch (err) {
    sendResult = { ok: false, error: String(err?.message || err).slice(0, 200) };
  }

  const 상태 = sendResult?.ok ? 'sent' : 'failed';
  JSON쓰기(receipt, {
    day: 요약.day,
    status: 상태,
    attemptedAt: now.toISOString(),
    message_id: sendResult?.message_id ?? null,
    error: sendResult?.error ?? null,
    attentionIds: 요약.attentionIds,
    shownIds: 요약.shownIds,
  });

  // 판매처 심사 통과도 발송 성공 뒤 본문에 실린 것만 기록한다. 못 나갔거나 8건 밖으로 잘린 통과는 다음 점검에 다시 실린다.
  if (sendResult?.ok === true && 판매처판?.새통과?.length && 판매처통과기록) {
    try { await 판매처통과기록({ 판: 판매처판, 알린id: new Set(요약.shownIds) }); } catch { /* 다음 점검에 다시 싣는다 */ }
  }

  if (sendResult?.ok === true && 새상담?.이벤트 && 요약.shownIds.includes('ai-consult')) {
    const { 이벤트, 실린 } = 새상담;
    if (text.includes(clean(이벤트.longDetail, 600)) || text.includes(clean(이벤트.detail, 360))) {
      try { (await import('./lib/상담묶음.mjs')).실은것적기(상담실은파일, 실은상담, 실린, now.getTime()); } catch (e) { console.error(`실은 상담을 적지 못함(다음 점검에 한 번 더 실린다): ${e?.code || 'error'}`); }
    }
  }

  if (sendResult?.ok === true && 요약.shownIds.includes('quote-follow')) {
    try { JSON쓰기(견적실은파일, { todo: [...new Set([...실은견적(), ...견적할일])].slice(-1000), at: now.toISOString() }); } catch { /* 다음 점검에 한 번 더 싣는다 */ }
  }

  // 발송 성공 후 실제로 본문에 표시한 묶음만 알림 완료로 처리한다.
  if (sendResult?.ok === true && sovereign.newlyActivated && 요약.shownIds.includes('sovereign-activated')) {
    try { 고유엔진상태저장(상태파일, sovereign.nextState); }
    catch {
      sovereign.ok = false;
      sovereign.status = 'attention';
      sovereign.issues.push('고유 엔진의 알림 상태를 저장할 수 없습니다.');
    }
  }

  // 발송 실패 · already_claimed · 8건 밖으로 잘림이면 표시하지 않아 다음 점검에 다시 실린다. 주입 함수 시험은 radarMarkNotified가 있을 때만 표시한다.
  let radarNotified = null;
  if (sendResult?.ok === true && 레이더알림.size && (옵션.radarMarkNotified || !옵션.radarCheck)) {
    const 실린id = new Set(요약.shownIds);
    const 키 = (종류) => [...레이더알림].filter(([id, v]) => v.종류 === 종류 && 실린id.has(id)).flatMap(([, v]) => v.키들).filter((k) => typeof k === 'string' && k);
    const briefKeys = 키('brief'), engineKeys = 키('engine'), leadKeys = 키('lead');
    if (briefKeys.length || engineKeys.length || leadKeys.length) {
      try {
        const 표시 = 옵션.radarMarkNotified || ((a) => 레이더후속.알림완료표시(a));
        const r = await 표시({ 뿌리: 옵션.radarDir, briefKeys, engineKeys, leadKeys, 지금: now });
        // 실제로 표시된 것만 기록한다(GA10): 잠금에 막혔거나 0건이면 남기지 않는다. 리드 키는 있을 때만 싣는다.
        if (!r?.locked && (r?.briefKeys || 0) + (r?.engineKeys || 0) + (r?.leadKeys || 0) > 0) {
          radarNotified = { briefKeys, engineKeys, ...(leadKeys.length ? { leadKeys } : {}) };
        }
      } catch { /* 표시 실패면 다음 점검에 한 번 더 실린다 */ }
    }
  }

  if (sendResult?.ok && 잠금안내.length) {
    const merged = [...new Set([...본알림, ...잠금안내.filter(x => 요약.shownIds.includes(x.id)).map((x) => x.id)])].slice(-100);
    JSON쓰기(본알림파일, merged);
  }

  return { ...요약, radarNotified, status: 상태, sent: Boolean(sendResult?.ok), message_id: sendResult?.message_id ?? null, text };
}

module.exports = { 실행, 오푸스라우팅점검, cs미응답점검, 본문만들기, 레이더요약, 레이더묶음, 이관된앱작업, 기본점검방, kst날짜, 임시폴더정리, 문서건강점검, 오래된사본점검, 허깅페이스건강점검, 오리진매일동기화점검, 클로드예약건강점검, 클로드로그인갱신건강점검, 티스토리세션건강점검, 인스타릴스로그아웃점검, 앱예약읽기, GPT앱예약이벤트, 클로드예약목록읽기 };

if (require.main === module) {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--마른실행') || args.includes('--dry-run');
  실행({ dryRun })
    .then((r) => {
      console.log(JSON.stringify(r, null, 2));
      process.exitCode = r.status === 'failed' ? 1 : 0;
    })
    .catch((e) => {
      console.error(String(e?.message || e).slice(0, 300));
      process.exitCode = 1;
    });
}
