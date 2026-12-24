#!/usr/bin/env node
'use strict';
/**
 * 플로우영상 — 매일 편(LAB · synkbrief · yuhobuilds)의 장면을 샷마다 Flow Omni 1.2 Flash 영상으로 굽는다(2026-11-25 Claude, 11-26 두 계정, 12-04 yuhobuilds 세 계정, 12-06 unmet25 네 계정, 12-09 77unmet 다섯 계정, 12-10 unmet29 여섯 계정으로 넓힘).
 * 결정 11-25 「LAB 영상 칸 엔진 · Omni 1.2 Flash · Veo 안 씀」 · 「LAB 편 전체를 영상으로」, 11-26 「Flow 크레딧은 매일 편에만 · 두 계정」. 시험과 근거는
 * docs/마케팅/LAB_하루두편_설계_20261110/검토/영상시험_20261125/README.md, 절차는 제작 절차 「LAB 영상 칸」.
 * 브라우저 조작은 tools/플로우영상/(광명역 공모 편 Flow 실행기를 옮긴 것)이 하고, 이 파일은 편 폴더 설정을 읽어 차례대로 부른다.
 *
 *   node tools/플로우영상.js 점검 <편 폴더>            계획 · 지시문 · 시작 그림만 본다(브라우저 · 크레딧 없음)
 *   node tools/플로우영상.js 준비 <편 폴더>            점검 → Flow 프로젝트 만들기(처음 한 번) → 시작 그림 올리기(안 올린 것만). 크레딧 없음
 *   node tools/플로우영상.js 굽기 <편 폴더> [칸…]      칸(샷)마다 한 판 굽고 영상칸/받음/<칸>_<a|b|…>.mp4로 받는다(칸을 안 주면 계획의 모든 칸). 끝에 작업 공간을 닫는다
 *   node tools/플로우영상.js 띠 <편 폴더> <칸> [판]    받은 판을 0.5초 간격 띠(영상칸/flow/<칸>_<판>_띠.jpg)로 — 몽글 검사용
 *   node tools/플로우영상.js 넣기 <편 폴더> <칸> [판] [--계정 <계정>] [--구간 <처음 장>-<끝 장>] [--서버 | --손질없이 | --원본(--720p)]
 *       고른 판(기본 a)을 Flow 4K로 업스케일(50크레딧 · 2160×3840)하고, 원본 720p의 색과 얼굴에 맞춘 1080×1920 판(받음/<칸>_<판>_손질.mp4)을 만들어
 *       remotion/public/vid/<칸>.mp4로 넣는다(12-09 4K 기본 — LAB · synkbrief · yuhobuilds 매일 편, 12-23 손질). 구글 4K는 벽을 분홍빛으로 돌리고 얼굴에 없던 실금을 그린다.
 *       이미 받은 영상칸/받음/<칸>_<판>_4k.mp4가 4K 9:16이고 지금 720p 판에서 나온 것이면 크레딧 없이 그것을 쓴다(같은 이름으로 새로 구운 판의
 *       옛 4K · 불량 4K는 쓰지 않고 종료 1). 한 장면에 1~2분 걸린다.
 *       구글이 4K를 안 주면(거절 · 누른 뒤 못 받음 · 이미 한 번 누른 카드 · 크레딧 바닥 · 끝난 구독) 까닭을 알리고 우리 비공개 서버에서 키운 판(받음/<칸>_<판>_서버.mp4)을
 *       넣는다. 거절됐거나 누른 뒤에 못 받은 계정은 그날(KST) 넣기가 다시 누르지 않는다(화면이 누름을 먹어 4K 요청이 아예 안 나간 때는 빼고). 구글을 다시 해 보려면
 *       4k 명령으로 받은 뒤 넣기를 부른다. 브라우저 · 로그인 · 잠금 탓에 눌러 보지도 못했으면 서버로 넘어가지 않고 종료 1이니 조금 뒤 다시 부른다. 서버는 크레딧이 안 들고
 *       ZeroGPU 몫(하루 2,400초)을 한 장에 2초쯤 쓴다. 편집이 쓰는 장 번호를 --구간으로 주면 그만큼만 키운다(0부터, 밖은 원본을 그대로 늘린 화면).
 *       둘 다 안 되면 720p로 몰래 바꾸지 않고 종료 1로 멈춘다. --서버는 구글을 건너뛰고(굽기 기록이 없어도 720p만 있으면 된다), --손질없이는 받은 4K를 그대로
 *       넣으며 서버로 넘어가지 않고, --원본(또는 --720p)은 긴급할 때 720p 원본을 넣는다.
 *   node tools/플로우영상.js 4k <편 폴더> <칸> [판] | <칸1[:판]> <칸2[:판]> … [--계정 <계정>]
 *       고른 판(들)을 차례대로 Flow 4K 업스케일해 영상칸/받음/<칸>_<판>_4k.mp4로 받는다(손질은 넣기가 한다). 계정은 그 판을 구운 계정(results.json)이고,
 *       바닥(300) · 메일 검증은 굽기와 같게 지키되 일일 상한(12샷)은 세지 않는다.
 *       어느 판이든 실패하면 남은 판을 부르지 않고 바로 멈춘다(유료 실행을 이어 가지 않음). 「비정상적인 활동」이 뜨면 이 편의 ego 세션만 재부팅하고
 *       이번 묶음은 멈춘다(4K는 구운 계정에서만 받을 수 있고 유료 누름이 겹치면 안 된다). 쉬는 시간이 없으니 바로 다시 실행할 수 있다.
 *       이미 업스케일한 판(기록 · 접수 잠금)은 「4K 업스케일링됨」 무료 다시 받기라 바닥 300에서도 브라우저를 연다(값을 요구하면 up4k.mjs가 누르지 않음).
 *   node tools/플로우영상.js 계정                      여섯 Flow 계정의 마지막으로 읽은 크레딧 · 마지막 사용 · 오늘 사용 · 경고 · 다시 차는 때와 지금 고를 계정을 보인다
 *   준비 · 굽기에 --계정 <77yuhbs|unmet23|yuhobuilds|unmet25|77unmet|unmet29>을 주면 그 계정으로만 내되 아래 잣대(메일 검증 · 상한 · 바닥)는 똑같이 지킨다.
 *   안 주면 굽기 처음에 한 계정을 골라 그 실행 내내 이어 쓰고, 그 계정이 일일 상한이나 크레딧 바닥에 닿거나 「비정상적인 활동」이 뜰 때만 다음 계정을 고른다:
 *   오늘(KST) 일일 상한(기본 12샷 · SYNK_FLOW_DAILY_CAP, 0이면 상한 없음)을 채운 계정, 남은 크레딧이 그 샷 값 + 바닥(300)보다 적은 계정,
 *   로컬 메일이 없거나 겹치는 계정을 뺀다. 남은 것 가운데 가장 오래 쉰 계정(마지막 사용 · 크레딧 · 경고 기록이 가장 이른, 한 번도 안 쓴 계정이 먼저)부터
 *   쓰고, 같으면 다시 차는 때가 먼저 오는 계정, 그다음 크레딧이 많은 계정이다.
 *   「비정상적인 활동」(2026-12-10 유호님 확정): 이 편의 ego 작업 공간(flowvid-…)만 닫아 재부팅하고, 그 계정은 이번 실행에서만 뺀 뒤 그 샷과 남은 샷을 다음
 *   정상 계정으로 바로 이어 굽는다. --계정으로 고정했으면 넘기지 않고 멈춘다. 같은 편의 다른 실행이 공간을 쓰는 중이면 닫지 않는다. 24 · 48시간 쉼과
 *   두 계정 전체 잠금(12-06)은 없앴고, 경고 시각은 이력으로만 남아 「계정」에 보인다.
 *   --두계정보호건너뜀(준비 · 굽기 · 4k · 넣기만): 두 계정 잠금이 없어져 아무 일도 하지 않는다. 옛 호출이 깨지지 않게 받아만 준다.
 *   고른 계정에 이 편의 프로젝트 · 그림이 없으면 그 자리에서 만들고 올린다. 계정 상태는
 *   여러 세션이 같이 보는 synk-vendor/_공용차례/flow_계정.json에 남는다.
 *
 * 편 폴더의 영상칸/:
 *   계획.json   { "_예산": 360, "_누적상한": <없으면 뺀다>, "<칸>": { "model": "Omni 1.2 Flash", "n": 1, "cost": "12", "dur": "4초", "proj": "omni", "start": "<시작 그림 이름>", "end": "<끝 그림 이름 — 없으면 뺀다>", "key": "<지시문 속 한 번만 나오는 구절>" } }
 *   지시문.json { "공통": "<모든 칸 뒤에 붙는 글>", "클립": [{ "id": "<칸>", "prompt": "<칸 글>" }] }
 *   시작/<start>.jpg · 시작/<end>.jpg  1080×1920(9:16) 시작 · 끝 그림 — 그 샷의 GPT 판을 맞춘 것
 *   칸의 "ratio": "16:9"(12-15 가면 토론 장면판 롱폼) — 그 칸만 가로로 굽고 시작 · 끝 그림도 16:9여야 한다. 적지 않으면 9:16.
 *     가로 판의 4K(넣기 · 4k)는 아직 대조가 없어 누르기 전에 멈춘다(720p 받음 판을 그대로 쓴다).
 *   계획.json의 _배우는말(11-26 편부터 꼭): [{ "말": "시려", "한글": "손 시려…", "읽기": "сон сирё…", "뜻": "Гар даарч байна…", "초": 3.5, "칸": ["s04"], "음성": ["f2", "f2b"] }]
 *     배우는 말 칸은 3.5초 넘게, 글(한글 · 읽기 · 뜻)은 초당 13자 안, 뜻은 한 줄, 목소리는 두 번(제작 절차 「배우는 말 칸은 천천히」 — 11-26 유호님).
 *     목소리 첫째는 Typecast tempo 0.9~1.0, 천천히 한 번 더는 0.8~0.9로 굽고, 나레이션굽기 speed(ffmpeg atempo) 감속은 쓰지 않는다(12-02 유호님 — 감속한 목소리가 찌그러짐).
 *     음성/계획.json(나레이션굽기 계획)이 있으면 굽기 전에 그 줄의 tempo · speed를 보고, 편 코드(remotion/src)와 목소리(public/vo의 vo.json · <id>.json)가
 *     있으면 실제 at · to, 구운 tempo · speed, 둘째가 첫째보다 빠르지 않은지까지 본다. 그래서 렌더하기 전에 점검을 한 번 더 돌린다.
 * 지키는 것: 모델은 Omni 1.2 Flash만, 값은 720p 1초 3크레딧(4초 12 · 8초 24)이라 계획 값이 「길이 × 3」이 아니면 멈춘다.
 *   접수 뒤 계정에 남을 크레딧이 1,000 밑이면 내지 않는다(실행기 FLOOR — 그 편은 정지 그림 판으로).
 *   _예산(기본 360)은 첫 굽기 계획 합의 상한이라 점검만 본다. 크레딧을 아끼는 선이 아니라 값 오타를 막는 선이다(11-26 유호님 「크레딧 아끼지 마」 — 샷마다 두 판을 굽고 고른다). 떨어진 샷은 계정 바닥까지 다시 굽는다(11-25 유호님 「크레딧 모자라는거 아니면 끝까지 진행해」).
 *   _누적상한을 적은 편만 다시 굽기까지 합한 값이 넘을 때 실행기가 멈춘다. 「다시 시도」 · 결제 단추는 누르지 않는다(tools/플로우영상/lib.mjs 머리).
 *   4K 업스케일은 넣기 · 4k 명령에서만, Flow 카드(/edit/<id>)마다 한 번(접수 잠금)만 누른다. 값이 50크레딧을 넘거나 메뉴를 하나로 못 좁히거나 받은 파일이 2160×3840(9:16)이 아니면 멈춘다(tools/플로우영상/up4k.mjs).
 *   두 세션의 4K가 같은 잔액을 읽고 연달아 내지 않게 업스케일 전 크레딧부터 끝 크레딧까지 ego 받기 잠금 하나로 묶는다.
 * 종료 코드: 0 = 됨 · 1 = 점검 걸림 · 굽기 실패 · 2 = 사용법 · 실행 오류.  시험: node --test tests/플로우영상.test.js(손질은 python -X utf8 tests/고화질손질.test.py)
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const { pathToFileURL } = require('node:url');
const os = require('node:os');
const 현장주입 = require('./현장주입.js');
const 제미나이역할 = require('./lib/제미나이역할.js');
const { MAX_4K_COST, pick4kMenuItem, isValid4kDims, hasUpscaleErrorText, matchesExpected4kDownloadName, blockedToday, sideLog } = require('./플로우영상/up4k-match.cjs');

const 실행기 = path.join(__dirname, '플로우영상');
const OMNI = 'Omni 1.2 Flash';
const 초당 = 3;
const 기본예산 = 360;
// Flow 계정 여섯(11-26 77yuhbs·unmet23 + 12-04 yuhobuilds + 12-06 unmet25 + 12-09 77unmet + 12-10 unmet29 Ultra 추가). 다시 차는 때는 각 계정 Flow 프로필 「… 초기화」(77yuhbs·unmet23 11-26 읽음, yuhobuilds 12-04 읽음, unmet25 12-05 읽음, 77unmet 12-09 읽음, unmet29 12-10 읽음(매월 10일 00:30), KST)
// 공개 저장소에 새로 적지 않는 계정(yuhobuilds · unmet25 · 77unmet · unmet29 등)의 메일은 읽기 전용 로컬 파일(flow_메일.json)에서만 읽는다(flow_계정.json과 분리 · lib.mjs와 같은 규칙).
const 계정들 = Object.freeze(['77yuhbs', 'unmet23', 'yuhobuilds', 'unmet25', '77unmet', 'unmet29']);
const 기본메일 = Object.freeze({ '77yuhbs': '77yuhbs@gmail.com', unmet23: 'unmet23@gmail.com' });
const 메일꼴 = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const 다시참 = Object.freeze({
  '77yuhbs': { 날: 1, 시: 21, 분: 29 },
  unmet23: { 날: 26, 시: 6, 분: 37 },
  yuhobuilds: { 날: 4, 시: 6, 분: 15 },
  unmet25: { 날: 5, 시: 18, 분: 38 },
  '77unmet': { 날: 9, 시: 19, 분: 4 },
  unmet29: { 날: 10, 시: 0, 분: 30 },
});
const 바닥 = 300; // tools/플로우영상/lib.mjs FLOOR와 같게
const 기본일일상한 = 12;
/** 계정마다 오늘(KST) 낼 수 있는 샷 수. SYNK_FLOW_DAILY_CAP이 0이면 상한 없음(Infinity), 양의 정수가 아니면 기본 12 */
function 일일상한() {
  const raw = process.env.SYNK_FLOW_DAILY_CAP;
  if (raw == null || String(raw).trim() === '') return 기본일일상한;
  const n = Number(String(raw).trim());
  if (n === 0) return Infinity;
  return Number.isInteger(n) && n > 0 ? n : 기본일일상한;
}
const 상태파일 = () => process.env.SYNK_FLOW_ACCOUNTS || path.join(os.homedir(), 'Documents', 'synk-vendor', '_공용차례', 'flow_계정.json');
const 상태기록파일 = () => `${상태파일()}.jsonl`;
const 메일파일 = () => path.join(path.dirname(상태파일()), 'flow_메일.json');
const 메일해시 = (m) => crypto.createHash('sha256').update(String(m || '').trim().toLowerCase()).digest('hex').slice(0, 16);
const 열쇠 = (계정, 기본 = 'omni') => (계정 === '77yuhbs' ? 기본 : `${기본}@${계정}`);
const 올림열쇠 = (계정) => (계정 === '77yuhbs' ? '_올림' : `_올림@${계정}`);
// 배우는 말 칸(11-26 유호님 「너무 빨라서 조금만 천천히」 → 「넣어 줘」). 글 빠르기 13자는 넷플릭스 어린이 자막 상한(여러 언어 판 — 빈칸까지 센다)이다.
// 목소리는 음절 수로 재지 않는다(12-02 유호님 「속도가 너무 늦어지면서 음성이 너무 이상해졌거든」 → 「전부 자연스럽게 타입캐스트로」) —
// 초당 3.5음절 기준이 Typecast 정상 속도(초당 5.5~7음절)보다 낮아 tempo 0.75에 ffmpeg atempo 0.66까지 겹쳐 목소리가 찌그러졌다.
// 그래서 Typecast tempo가 최소템포 밑이거나 나레이션굽기 speed가 1 밑(atempo 감속)인 목소리를 막는다. 둘째 목소리 비교 여유는 15%다.
// 12-07 완화(유호님 승인): 18~24초 길이 복귀에 맞춰 2026-12-07 이후 새 편은 최소 머묾을 2.0초로 완화하고 천천히 2회 반복을 선택(1회 통과)으로 바꾼다(speed 감속 · tempo < 0.8 차단은 유지).
// 12-15부터 세 줄을 동시에 보여 주므로 가장 긴 줄로 읽는 시간을 잰다.
const 배움 = { 시작일: '20261126', 완화일: '20261207', 개편일: '20261215', 개편최소초: 1.8, 개편최대초: 3.5, 초: 3.5, 완화초: 2.0, 글: 13, 틈: 0.05, 최소템포: 0.8, 둘째여유: 1.15 };

const kst날 = (t) => new Date(t + 9 * 3600 * 1000).toISOString().slice(0, 10);
const 슬래시 = (p) => path.resolve(p).split(path.sep).join('/');
const 읽기 = (p) => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));

/** 계획 · 지시문 · 시작 그림을 본다 → { 문제: [], 칸: [id…], 예산, 합 } */
function 점검(편) {
  const 문제 = [];
  const V = path.join(편, '영상칸');
  let 계획 = null; let 지시 = null;
  try { 계획 = 읽기(path.join(V, '계획.json')); } catch (e) { 문제.push(`영상칸/계획.json을 못 읽음 — ${e.message}`); }
  try { 지시 = 읽기(path.join(V, '지시문.json')); } catch (e) { 문제.push(`영상칸/지시문.json을 못 읽음 — ${e.message}`); }
  const 알림 = [];
  if (!계획 || !지시) return { 문제, 알림, 칸: [], 예산: 0, 합: 0 };
  const 예산 = 계획._예산 == null ? 기본예산 : Number(계획._예산);
  if (!(예산 > 0)) 문제.push(`_예산이 수가 아님: ${계획._예산}`);
  const 칸 = Object.keys(계획).filter((k) => !k.startsWith('_'));
  if (!칸.length) 문제.push('계획.json에 칸이 없음');
  const 글 = {};
  for (const c of Array.isArray(지시.클립) ? 지시.클립 : []) 글[c.id] = `${c.prompt || ''} ${c.공통 || 지시.공통 || ''}`;
  if (!Array.isArray(지시.클립)) 문제.push('지시문.json에 「클립」 배열이 없음');
  let 합 = 0;
  for (const id of 칸) {
    const p = 계획[id];
    if (!/^[A-Za-z0-9_-]+$/.test(id)) 문제.push(`${id}: 칸 이름은 영문 · 숫자 · _ · -만`);
    if (p.model !== OMNI) 문제.push(`${id}: 모델이 ${OMNI}가 아님(${p.model}) — 매일 편 영상 칸은 Omni만(결정 11-25 · 11-26)`);
    if (p.proj !== 'omni') 문제.push(`${id}: proj는 "omni"`);
    if (p.n !== 1) 문제.push(`${id}: n은 1(한 번에 한 판)`);
    if (p.ratio != null && p.ratio !== '9:16' && p.ratio !== '16:9') 문제.push(`${id}: ratio는 "9:16"이나 "16:9"(지금 ${p.ratio})`);
    const 비율 = p.ratio === '16:9' ? '16:9' : '9:16';
    const [비율가, 비율세] = 비율 === '16:9' ? [16, 9] : [9, 16];
    const 초 = Number(String(p.dur || '').replace(/[^0-9]/g, ''));
    if (!(초 >= 3 && 초 <= 10) || p.dur !== `${초}초`) 문제.push(`${id}: dur는 "3초"~"10초"(지금 ${p.dur})`);
    else if (String(p.cost) !== String(초 * 초당)) 문제.push(`${id}: cost가 ${초 * 초당}이어야 함(Omni 720p 1초 ${초당}크레딧, 지금 ${p.cost})`);
    합 += Number(p.cost) || 0;
    if (!p.start || !fs.existsSync(path.join(V, '시작', `${p.start}.jpg`))) 문제.push(`${id}: 시작 그림 영상칸/시작/${p.start}.jpg가 없음`);
    else {
      const 크기 = jpg크기(path.join(V, '시작', `${p.start}.jpg`));
      if (!크기 || Math.abs(크기.w / 크기.h - 비율가 / 비율세) > 0.01) 문제.push(`${id}: 시작 그림이 ${비율}이 아님(${크기 ? `${크기.w}x${크기.h}` : '크기 못 읽음'})`);
    }
    if (p.end != null) {
      const 끝 = path.join(V, '시작', `${p.end}.jpg`);
      if (!fs.existsSync(끝)) 문제.push(`${id}: 끝 그림 영상칸/시작/${p.end}.jpg가 없음`);
      else { const k = jpg크기(끝); if (!k || Math.abs(k.w / k.h - 비율가 / 비율세) > 0.01) 문제.push(`${id}: 끝 그림이 ${비율}이 아님`); }
    }
    if (!글[id]) 문제.push(`${id}: 지시문.json에 이 칸 글이 없음`);
    else {
      if (!p.key || 글[id].split(p.key).length - 1 !== 1) 문제.push(`${id}: key가 이 칸 글에 한 번이 아님`);
      for (const [oid, t] of Object.entries(글)) if (oid !== id && p.key && t.includes(p.key)) 문제.push(`${id}: key가 ${oid} 글에도 있음`);
      // 몽글은 감정이 바뀌어도 코와 입을 그리지 않는다(12-09 유호님 정본화 4d6b5e956f — 눈 · 볼 · 땀 · 눈물로 표정). LAB 편과 몽글이 나오는 샷만
      if ((LAB편(편) || /MONGLE/i.test(글[id])) && !/no mouth/i.test(글[id])) 문제.push(`${id}: 지시문에 몽글의 기본 얼굴(코 · 입 없음) 글이 없음(제작 절차 「편 전체를 영상으로」의 영상 공통 글을 쓴다)`);
      if ((LAB편(편) || /MONGLE/i.test(글[id])) && /felt mouth\b|\bmouth may open\b/i.test(글[id])) 알림.push(`${id}: 옛 입 허용 글(「felt mouth」)이 들어 있음 — 12-09 영상 공통 글(코 · 입 없음)로 바꾼다`);
    }
  }
  if (합 > 예산) 문제.push(`계획 합 ${합}이 편 예산 ${예산}을 넘음`);
  배움점검(편, 계획, 문제, 알림);
  return { 문제, 알림, 칸, 예산, 합 };
}

const LAB편 = (편) => /^LAB_/.test(path.basename(path.resolve(편)));
const 글자수 = (s) => [...String(s || '').normalize('NFC').replace(/\s+/g, ' ').trim()].length;
const 둘째자리 = (n) => Math.round(n * 100) / 100;

function 파일들(뿌리, 맞음, 깊이 = 5) {
  let 이름 = [];
  try { 이름 = fs.readdirSync(뿌리, { withFileTypes: true }); } catch { return []; }
  return 이름.flatMap((e) => {
    const f = path.join(뿌리, e.name);
    if (e.isDirectory()) return 깊이 > 0 && e.name !== 'node_modules' ? 파일들(f, 맞음, 깊이 - 1) : [];
    return 맞음(e.name) ? [f] : [];
  });
}

/** 편 코드에서 key가 그 말인 글 칸의 길이(초) — at · to가 숫자인 것만. 같은 말이 다시 나오면 가장 긴 칸 */
function 코드칸초(글들, 말) {
  const 길이 = [];
  for (const 글 of 글들) {
    for (const [칸글] of 글.matchAll(/\{[^{}]*\}/g)) {
      const k = 칸글.match(/\bkey:\s*(['"`])(.*?)\1/);
      if (!k || k[2] !== 말) continue;
      const at = 칸글.match(/\bat:\s*(\d+(?:\.\d+)?)\s*[,}]/);
      const to = 칸글.match(/\bto:\s*(\d+(?:\.\d+)?)\s*[,}]/);
      if (at && to) 길이.push(Number(to[1]) - Number(at[1]));
    }
  }
  return 길이.length ? Math.max(...길이) : null;
}

/** 배우는 말 칸은 천천히(제작 절차 lab-learn-pace) — 크레딧을 쓰기 전에 계획으로, 렌더 전에 편 코드와 목소리로 본다 */
function 배움점검(편, 계획, 문제, 알림) {
  if (!LAB편(편)) return; // 배우는 말은 LAB 편에만 있다
  const 날짜 = path.basename(path.resolve(편)).match(/_(\d{8})[a-z]?$/i)?.[1];
  const 완화 = Boolean(날짜 && 날짜 >= 배움.완화일);
  const 개편 = Boolean(날짜 && 날짜 >= 배움.개편일);
  const 최소초 = 개편 ? 배움.개편최소초 : 완화 ? 배움.완화초 : 배움.초;
  const 말들 = 계획._배우는말;
  if (말들 == null) {
    if (!날짜 || 날짜 >= 배움.시작일) 문제.push('_배우는말이 없음 — 배우는 말마다 한글 · 읽기 · 뜻 · 초 · 칸 · 음성을 적는다(제작 절차 「배우는 말 칸은 천천히」)');
    return;
  }
  if (!Array.isArray(말들) || !말들.length) { 문제.push('_배우는말이 빈 목록이거나 목록이 아님'); return; }
  const 코드 = 파일들(path.join(편, 'remotion', 'src'), (n) => /\.(ts|tsx|js|jsx)$/.test(n)).map((f) => fs.readFileSync(f, 'utf8'));
  const 목소리 = {};
  for (const f of 파일들(path.join(편, 'remotion', 'public', 'vo'), (n) => n === 'vo.json', 2)) {
    try { for (const l of 읽기(f).lines || []) 목소리[l.id] ||= { ...l, 폴더: path.dirname(f) }; } catch { 알림.push(`목소리 기록을 못 읽음: ${path.basename(path.dirname(f))}/vo.json`); }
  }
  const 음성계획 = 음성계획읽기(편, 알림);
  for (const [i, w] of 말들.entries()) {
    const 이름 = `배우는 말 「${(w && w.말) || i + 1}」`;
    if (!w || !w.말 || !w.한글 || !w.뜻) { 문제.push(`${이름}: 말 · 한글 · 뜻을 적는다`); continue; }
    const 초 = Number(w.초);
    if (!(초 >= 최소초)) 문제.push(`${이름}: 칸이 ${최소초}초 넘어야 함(지금 ${w.초})`);
    if (개편 && 초 > 배움.개편최대초 + 배움.틈) 문제.push(`${이름}: 배우는 말 칸이 ${초}초로 너무 김 — ${배움.개편최대초}초 안으로 줄임(12-15 개편)`);
    const 수 = 개편 ? Math.max(글자수(w.한글), 글자수(w.읽기), 글자수(w.뜻)) : 글자수(w.한글) + 글자수(w.읽기) + 글자수(w.뜻);
    const 필요 = Math.ceil((수 / 배움.글) * 10) / 10;
    if (초 > 0 && 수 / 초 > 배움.글 + 배움.틈) 문제.push(`${이름}: 글 ${수}자가 초당 ${둘째자리(수 / 초)}자 — ${배움.글}자 안이 되게 글을 줄이거나 ${필요}초로 늘림`);
    if (/[\r\n]|\(\s*=/.test(String(w.뜻).trim())) 문제.push(`${이름}: 뜻은 한 줄만 — 둘째 줄과 「(= …)」 풀이를 뺌`);
    const 샷들 = [].concat(w.칸 == null ? [] : w.칸);
    const 없는 = 샷들.filter((id) => !계획[id]);
    if (!샷들.length || 없는.length) 문제.push(`${이름}: 칸에 계획의 샷 이름을 적음${없는.length ? `(없는 샷: ${없는.join(', ')})` : ''}`);
    else {
      const 합 = 샷들.reduce((s, id) => s + (Number(String(계획[id].dur || '').replace(/[^0-9]/g, '')) || 0), 0);
      if (초 > 합) 문제.push(`${이름}: ${초}초인데 샷(${샷들.join(' + ')})은 ${합}초 — 샷을 늘림`);
    }
    const 편초 = 코드칸초(코드, w.말);
    if (편초 != null) {
      if (개편 && 편초 > 배움.개편최대초 + 배움.틈) 문제.push(`${이름}: 편 코드의 배우는 말 칸이 ${둘째자리(편초)}초로 너무 김 — ${배움.개편최대초}초 안으로 줄임(12-15 개편)`);
      if (편초 < Math.max(최소초, 필요) - 배움.틈) 문제.push(`${이름}: 편 코드의 칸이 ${둘째자리(편초)}초 — ${Math.max(최소초, 필요)}초 넘게`);
    } else if (코드.length) 알림.push(`${이름}: 편 코드에서 key가 이 말인 칸의 at · to(숫자)를 못 찾음 — 칸 길이를 눈으로 잼`);
    const 음성 = [].concat(w.음성 == null ? [] : w.음성);
    if (완화) {
      if (음성.length < 1) 문제.push(`${이름}: 음성에 목소리 줄을 하나 이상 적음(12-07 완화 — 2회 반복은 선택)`);
    } else if (음성.length < 2) {
      문제.push(`${이름}: 음성에 첫째와 천천히 한 번 더, 두 줄을 적음`);
    }
    const [첫, 둘] = 음성.map((id) => 목소리점검(편, 이름, id, 목소리[id], 음성계획[id], 문제, 알림));
    // 한쪽이 이미 걸렸으면(감속 · 낮은 tempo) 견주지 않는다 — 고쳐 구운 뒤 다시 본다
    if (첫 && 둘 && !첫.걸림 && !둘.걸림) {
      // 둘 다 tempo를 알고 다르면 tempo(× 가속 speed)로 견준다 — 첫째 0.9~1.0, 둘째 0.8~0.9는 그대로 지나간다
      if (첫.배속 != null && 둘.배속 != null && 첫.배속 !== 둘.배속) {
        if (둘.배속 > 첫.배속) 문제.push(`${이름}: 둘째 목소리가 첫째보다 빠름(Typecast tempo ${둘째자리(둘.배속)} > ${둘째자리(첫.배속)})`);
      } else if (첫.음절 && 둘.음절 && 둘.음절 > 첫.음절 * 배움.둘째여유) {
        문제.push(`${이름}: 둘째 목소리가 첫째보다 빠름(${둘째자리(둘.음절)} > ${둘째자리(첫.음절)}음절)`);
      }
    }
  }
}

/** 음성/계획.json(나레이션굽기 계획)에서 줄마다 Typecast tempo와 speed — 판(versions)이 여럿이면 먼저 나온 줄 */
function 음성계획읽기(편, 알림) {
  const f = path.join(편, '음성', '계획.json');
  if (!fs.existsSync(f)) return {};
  let raw;
  try { raw = 읽기(f); } catch (e) { 알림.push(`음성/계획.json을 못 읽음 — ${e.message}`); return {}; }
  const 기본 = (raw && raw.defaults) || {};
  const 판들 = raw && raw.versions && typeof raw.versions === 'object' ? Object.values(raw.versions)
    : [{ lines: [...(raw.lines || raw.segments || []), ...Object.entries(raw.variants || {}).map(([id, x]) => ({ ...x, id }))] }];
  const 줄 = {};
  for (const v of 판들) {
    const 판기본 = (v && v.defaults) || {};
    for (const l of (v && v.lines) || []) {
      if (!l || l.id == null || 줄[l.id]) continue;
      줄[l.id] = { tempo: l.tempo ?? 판기본.tempo ?? 기본.tempo ?? 1, speed: l.speed };
    }
  }
  return 줄;
}

/** 배우는 말 목소리 하나 — 구운 줄(<id>.json의 source)과 계획 줄의 speed 감속 · 낮은 tempo를 막고, 견줄 빠르기를 돌려준다 */
function 목소리점검(편, 이름, id, l, 계획줄, 문제, 알림) {
  let 구운 = null;
  const 메타 = [l && path.join(l.폴더, `${id}.json`), path.join(편, 'remotion', 'public', 'vo', `${id}.json`)].filter(Boolean).find((f) => fs.existsSync(f));
  if (메타) { try { 구운 = 읽기(메타).source || null; } catch { 알림.push(`${이름}: 목소리 ${id}의 줄 기록을 못 읽음`); } }
  const 수 = (x) => (x == null || x === '' ? null : Number(x));
  const 구운speed = 수(구운 && 구운.speed), 구운tempo = 수(구운 && 구운.settings && 구운.settings.tempo);
  const 계획speed = 수(계획줄 && 계획줄.speed), 계획tempo = 수(계획줄 && 계획줄.tempo);
  // 구운 줄이 먼저(렌더에 들어가는 소리), 거기서 걸리지 않으면 다음에 구울 계획 줄
  const 감속 = 구운speed != null && 구운speed < 1 ? 구운speed : 계획speed != null && 계획speed < 1 ? 계획speed : null;
  if (감속 != null) 문제.push(`${이름}: 목소리 ${id}에 ffmpeg atempo 감속(speed ${감속})이 들어감 — speed를 빼고 Typecast tempo(0.8~1.0)로 다시 구움`);
  const 느림 = 구운tempo != null && 구운tempo < 배움.최소템포 ? 구운tempo : 계획tempo != null && 계획tempo < 배움.최소템포 ? 계획tempo : null;
  if (느림 != null) 문제.push(`${이름}: 목소리 ${id}의 Typecast tempo가 ${느림} — ${배움.최소템포} 이상으로 자연스럽게 구움`);
  const tempo = 구운tempo ?? 계획tempo, speed = (구운 ? 구운speed : 계획speed) ?? 1;
  const 배속 = tempo != null && Number.isFinite(tempo) ? 둘째자리(tempo * (Number.isFinite(speed) ? speed : 1)) : null;
  const 걸림 = 감속 != null || 느림 != null;
  if (!l) { 알림.push(`${이름}: 목소리 ${id}를 아직 못 잼(vo.json에 없음)`); return { 배속, 음절: null, 걸림 }; }
  const 음절수 = (String(l.text || '').match(/[가-힣]/g) || []).length;
  const v = Number(l.syllablesPerSec) || (l.dur > 0 ? 음절수 / l.dur : 0);
  if (!(v > 0)) 알림.push(`${이름}: 목소리 ${id}의 빠르기를 못 잼`);
  return { 배속, 음절: v > 0 ? v : null, 걸림 };
}

/** JPEG 머리에서 가로 · 세로 */
function jpg크기(p) {
  const b = fs.readFileSync(p);
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    const len = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  return null;
}

/** ego-browser를 부른다. SYNK_FLOW_EGO_BROWSER에 .js · .cjs · .mjs 파일을 주면 그 파일을 지금 node로 돌린다(시험용 가짜 브라우저 —
 *  Windows에서 .cmd 래퍼는 shell 없이 spawn할 수 없어 플랫폼마다 같은 길로 시험하려고 둔다) */
function ego(args, 옵션 = {}) {
  const 대신 = process.env.SYNK_FLOW_EGO_BROWSER;
  if (대신 && /\.[cm]?js$/i.test(대신)) return spawnSync(process.execPath, [대신, ...args], 옵션);
  if (!대신) require('./lib/브라우저시작.cjs').prepareEgoSync();
  return spawnSync(대신 || 'ego-browser', args, { ...옵션, windowsHide: true });
}

/** 실행기 하나를 ego 브라우저에서 돌린다. -e 글은 ASCII만(경로는 file URL로 퍼센트 부호화) */
function 돌리기(파일, v4) {
  holder갱신();
  const 라운드 = path.join(v4.편, '영상칸', 'flow', `_라운드_${v4.round}.mjs`);
  fs.mkdirSync(path.dirname(라운드), { recursive: true });
  fs.writeFileSync(라운드, `globalThis.V4 = ${JSON.stringify(v4)};\nawait import(${JSON.stringify(pathToFileURL(path.join(실행기, 파일)).href)});\n`, 'utf8');
  const r = ego(['nodejs', '-e', `await import('${pathToFileURL(라운드).href}')`], { encoding: 'utf8', maxBuffer: 64 << 20, timeout: 20 * 60 * 1000 });
  const out = `${r.stdout || ''}${r.stderr || ''}`;
  const 줄 = out.split(/\r?\n/).filter((l) => /^\{/.test(l)).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  for (const s of 줄) if (/오류|멈춤|끝|받음|옮김|생성 시작 누름|4K (메뉴|누름|받음|이미 있음)|크레딧 (시작 전|접수 뒤|업스케일 전|업스케일 끝|끝)|새 프로젝트|올리기 끝|예산|이미지 권리 동의 누름|동의 뒤 다시 올리기|덮개 닫음/.test(s.step || '')) console.log(`  ${s.local || ''} ${s.step}${s.e ? ` — ${String(s.e).slice(0, 200)}` : ''}${s.stop ? ` — ${String(s.stop).slice(0, 200)}` : ''}${Array.isArray(s.menu) ? ` [${s.menu.join(' | ').slice(0, 200)}]` : ''}${s.text ? ` 「${String(s.text).slice(0, 80)}」` : ''}${s.width ? ` ${s.width}x${s.height}` : ''}${s.dest ? ` → ${s.dest}` : ''}${s.credits != null ? ` (크레딧 ${s.credits})` : ''}`);
  if (r.status !== 0) console.log(`  ego-browser 종료 ${r.status}: ${out.split(/\r?\n/).filter((l) => /Error/.test(l)).slice(0, 3).join(' | ').slice(0, 300)}`);
  return { status: r.status, 줄, 탓: r.error ? r.error.code || r.error.message : null };
}

/** 파일을 읽는 일을 한다. 다른 프로그램이 잠깐 쥐고 있어 못 읽은 것은 없는 것도 깨진 것도 아니니, 그때만 1초쯤까지 다시 해 본다 */
function 쥐면다시(일) {
  for (let i = 1; ; i += 1) {
    try { return 일(); } catch (e) { if (i === 5 || !재시도오류.has(e.code)) throw e; }
    Atomics.wait(재시도칸, 0, 0, 100 * i);
  }
}
/** 편의 장부. 없거나 깨졌으면 빈 것으로 본다 */
function 결과(편) { try { return 쥐면다시(() => 읽기(path.join(편, '영상칸', 'flow', 'results.json'))); } catch { return {}; } }
/** results.json을 lib.mjs와 같은 results.json.lock 안에서 최신본과 합쳐 원자 교체한다(GPT 6.2 Sol r3 GA10) */
function 결과키병합(편, mutator) {
  const resPath = path.join(편, '영상칸', 'flow', 'results.json');
  const lockPath = `${resPath}.lock`;
  fs.mkdirSync(path.dirname(resPath), { recursive: true });
  const waitBuf = new Int32Array(new SharedArrayBuffer(4));
  const deadline = Date.now() + 5000;
  let locked = false;
  while (Date.now() < deadline) {
    try { fs.writeFileSync(lockPath, `${process.pid} ${Date.now()}`, { flag: 'wx' }); locked = true; break; } catch {}
    try {
      const st = fs.statSync(lockPath);
      if (Date.now() - st.mtimeMs > 15000) {
        const grave = `${lockPath}.stale.${process.pid}.${Date.now()}`;
        try { fs.renameSync(lockPath, grave); fs.unlinkSync(grave); } catch {}
        continue;
      }
    } catch {}
    Atomics.wait(waitBuf, 0, 0, 50);
  }
  if (!locked) throw new Error('results.json 잠금을 5초 안에 못 잡음');
  try {
    const fresh = 결과(편);
    mutator(fresh);
    const tmp = `${resPath}.${process.pid}.${Date.now()}.tmp`;
    try {
      fs.writeFileSync(tmp, JSON.stringify(fresh, null, 1), 'utf8');
      fs.renameSync(tmp, resPath);
    } catch (e) {
      try { fs.unlinkSync(tmp); } catch {}
      throw e;
    }
    return fresh;
  } finally {
    try { fs.unlinkSync(lockPath); } catch {}
  }
}
const 시각 = () => new Date().toLocaleTimeString('sv-SE', { timeZone: 'Asia/Seoul' }).replace(/:/g, '');

/** 이 편의 작업 공간(flowvid-<편 경로 sha1>) 하나만 닫는다 — 다른 편 · 다른 세션의 공간은 이름이 달라 건드리지 않는다.
 *  ego가 0으로 끝나고 stdout이나 stderr에 「closed」나 「no space」 줄이 있을 때만 닫힌 것으로 본다(GPT 6.2 Sol r1 P1) → { ok, status?, err? } */
function 공간닫기(편) {
  const { createHash } = require('node:crypto');
  const SPACE = `flowvid-${createHash('sha1').update(슬래시(편)).digest('hex').slice(0, 10)}`;
  const 글 = `const s=(await listTaskSpaces()).find((x)=>x.name===${JSON.stringify(SPACE)}); if (s && s.ownership==='agent') { const t=await taskSpace(s.id); await t.finish({ keep: [] }); console.log('closed', s.id); } else console.log('no space');`;
  const r = ego(['nodejs', '-e', 글], { encoding: 'utf8', timeout: 30000 });
  // 실제 ego-browser nodejs -e는 console.log를 stderr로 내보낸다 — 돌리기()처럼 둘을 합쳐 본다
  const out = `${r.stdout || ''}\n${r.stderr || ''}`;
  if (r.status === 0 && /(?:^|\r?\n)(?:closed\b|no space\b)/.test(out)) return { ok: true };
  const err = String((r.error && r.error.message) || r.stderr || r.stdout || '').slice(0, 300);
  return { ok: false, status: r.status, err };
}

/* ── 같은 편 작업 공간 참조 세기(GPT 6.2 Sol r2 GA7) ── 같은 편의 「4k S1」 · 「4k S2」(또는 굽기 · 준비)가 함께 돌면 한 브라우저 작업 공간을 나눠 쓴다.
 * 실행마다 영상칸/flow/_space_holders/h_<pid>_<시각>_<난수>.lock을 두고, 끝날 때 제 파일만 지운 뒤 살아 있는 다른 holder가 0개일 때만 공간을 닫는다.
 * 살아 있음 = 그 pid가 아직 있고(process.kill(pid, 0)) 파일이 30분 안에 새로 쓰였음. 실행 중에는 실행기를 부를 때마다 제 파일 시각을 새로 한다(긴 굽기 실행 보호) */
const 공간holder칸 = (편) => path.join(편, '영상칸', 'flow', '_space_holders');
const 내holder들 = new Set();
const holder수명 = 30 * 60 * 1000;
const 공간잠금실패 = '작업 공간 잠금을 시간 안에 못 잡음';
/** 공간 잠금이 다른 실행에 잡혀 있다는 오류인가(SQLITE_BUSY 5 · SQLITE_LOCKED 6과 그 확장 코드) */
function 잠금바쁨(e) {
  const 코드 = Number(e && e.errcode) & 0xff;
  return 코드 === 5 || 코드 === 6 || /database is locked|database table is locked|busy/i.test(String((e && e.message) || ''));
}
/** 영상칸/flow/_space.lock.sqlite의 BEGIN EXCLUSIVE를 쥔 채 fn을 돌린다(GPT 6.2 Sol r3 P1 — holder 세기와 공간 닫기 사이에 다른 실행이 끼어들지 않게).
 *  잠금은 파일이 있고 없음이 아니라 운영체제의 파일 잠금이라, 쥔 실행이 갑자기 죽어도 바로 풀린다. 그래서 오래된 잠금을 회수하는 길이 없고 파일은 지우지 않고 남긴다.
 *  → 잡으면 { ok: true, 값: fn() }, 시간 안에 못 잡으면 { ok: false, 오류 }. 그 밖의 오류(권한 · 깨진 DB)는 던진다(부르는 쪽이 모두 fail-closed로 막는다) */
function 공간잠금안(편, fn) {
  const flow칸 = path.join(편, '영상칸', 'flow');
  fs.mkdirSync(flow칸, { recursive: true });
  const dbPath = path.join(flow칸, '_space.lock.sqlite');
  const 준대기 = String(process.env.SYNK_FLOW_SPACE_LOCK_WAIT_MS || '').trim();
  const 대기 = 준대기 !== '' && Number.isFinite(Number(준대기)) ? Math.max(0, Number(준대기)) : 50000; // '0'은 기다리지 않음
  const waitBuf = new Int32Array(new SharedArrayBuffer(4));
  const deadline = Date.now() + 대기;
  let db = null;
  let locked = false;
  try {
    for (;;) {
      try {
        if (!db) db = new DatabaseSync(dbPath);
        db.exec('PRAGMA busy_timeout = 0;');
        db.exec('BEGIN EXCLUSIVE;');
        locked = true;
        break;
      } catch (e) {
        if (!잠금바쁨(e)) throw e;
      }
      if (Date.now() >= deadline) break;
      Atomics.wait(waitBuf, 0, 0, 50);
    }
    if (!locked) return { ok: false, 오류: 공간잠금실패 };
    return { ok: true, 값: fn() };
  } finally {
    if (locked && db) { try { db.exec('ROLLBACK;'); } catch {} }
    if (db) { try { db.close(); } catch {} }
  }
}
/** 이 실행의 holder 파일을 공간 잠금 안에서 만든다. 잠금을 못 잡거나 holder를 못 남기면 던진다(GPT 6.2 Sol r2 P1 fail-closed —
 *  holder 없이 들어가면 다른 실행이 이 실행을 못 보고 공간을 닫을 수 있다. 부르는 쪽이 브라우저를 열지 않고 종료 1) */
function 공간잡기(편) {
  const 잠금 = 공간잠금안(편, () => {
    const f = path.join(공간holder칸(편), `h_${process.pid}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.lock`);
    try {
      fs.mkdirSync(공간holder칸(편), { recursive: true });
      fs.writeFileSync(f, JSON.stringify({ pid: process.pid, t: Date.now() }), { flag: 'wx' });
    } catch (e) {
      throw new Error(`작업 공간 holder를 못 남김(${String(e && e.message ? e.message : e).slice(0, 120)}) — 작업 공간에 들어가지 않음`);
    }
    내holder들.add(f);
    return f;
  });
  if (!잠금.ok) throw new Error(`${잠금.오류} — 같은 편의 다른 실행이 작업 공간을 닫는 중일 수 있어 들어가지 않음`);
  return 잠금.값;
}
function holder갱신() {
  const now = new Date();
  for (const f of 내holder들) { try { fs.utimesSync(f, now, now); } catch {} }
}
function pid살아있음(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  if (pid === process.pid) return true;
  try { process.kill(pid, 0); return true; } catch (e) { return !!(e && e.code === 'EPERM'); }
}
/** 나(빼기) 말고 살아 있는 holder 수. 죽은 pid · 30분 넘은 holder 파일은 치운다.
 *  holder 칸이 아직 없으면 0이고, 있는데 못 읽으면 던진다(몇이 쓰는지 모르는 채 공간을 닫지 않게) */
function 살아있는holder수(편, 빼기 = null) {
  const 칸 = 공간holder칸(편);
  let names = [];
  try { names = fs.readdirSync(칸); } catch (e) { if (e && e.code === 'ENOENT') return 0; throw e; }
  let n = 0;
  for (const name of names) {
    const m = name.match(/^h_(\d+)_\d+_[0-9a-f]+\.lock$/);
    if (!m) continue;
    const f = path.join(칸, name);
    if (빼기 && path.resolve(f) === path.resolve(빼기)) continue;
    let age = Infinity;
    try { age = Date.now() - fs.statSync(f).mtimeMs; } catch { continue; }
    if (age < holder수명 && pid살아있음(Number(m[1]))) { n += 1; continue; }
    try { fs.unlinkSync(f); } catch {}
  }
  return n;
}
/** 제 holder를 지우고, 닫기여부이고 살아 있는 다른 holder가 없을 때만 공간을 닫는다 — 둘 다 공간 잠금 안에서 한 번에 한다.
 *  잠금을 못 잡아도 제 holder만은 지우고 공간은 닫지 않는다 → 닫았으면 true */
function 공간놓기(편, holder, 닫기여부 = true) {
  const 지우기 = () => { if (holder) { try { fs.unlinkSync(holder); } catch {} 내holder들.delete(holder); } };
  let 잠금 = { ok: false, 오류: 공간잠금실패 };
  try {
    잠금 = 공간잠금안(편, () => {
      지우기();
      if (!닫기여부) return false;
      const 남은 = 살아있는holder수(편, holder);
      if (남은 > 0) { console.log(`  · 같은 편의 다른 실행 ${남은}개가 작업 공간을 쓰는 중 — 공간을 닫지 않음`); return false; }
      const 닫음 = 공간닫기(편);
      if (!닫음.ok) console.log('  · 작업 공간을 닫지 못함');
      return 닫음.ok;
    });
  } catch (e) {
    잠금 = { ok: false, 오류: String(e && e.message ? e.message : e) };
  } finally {
    지우기();
  }
  if (!잠금.ok) { console.log(`  · ${잠금.오류} — 제 holder만 지우고 작업 공간은 닫지 않음`); return false; }
  return 잠금.값;
}
/** 「비정상적인 활동」 뒤 이 편의 ego 작업 공간만 닫는다(12-10 유호님). 다음 라운드의 lib.mjs openSpace()가 같은 이름의 새 공간 · 새 페이지를 만든다.
 *  제 holder는 그대로 쥐고, 같은 편을 쓰는 다른 실행이 살아 있으면 닫지 않는다. holder 세기와 닫기는 공간 잠금 안에서 한 번에 한다(GPT 6.2 Sol r1 P1)
 *  → { 상태: '재부팅됨' } | { 상태: '공유건너뜀', 남은 } | { 상태: '실패', 이유 } — 실패면 부르는 쪽이 다른 계정으로 넘기지 않고 멈춘다 */
function 세션재부팅(편, holder) {
  let 잠금;
  try {
    잠금 = 공간잠금안(편, () => {
      const 남은 = 살아있는holder수(편, holder);
      if (남은 > 0) { console.log(`  · 같은 편의 다른 실행 ${남은}개가 작업 공간을 쓰는 중 — 해당 Flow ego 세션 재부팅 건너뜀`); return { 상태: '공유건너뜀', 남은 }; }
      if (!공간닫기(편).ok) { console.log('  · 해당 Flow ego 세션 재부팅 실패 — 작업 공간을 닫지 못함'); return { 상태: '실패', 이유: '작업 공간을 닫지 못함' }; }
      console.log('  · 해당 Flow ego 세션 재부팅');
      return { 상태: '재부팅됨' };
    });
  } catch (e) {
    잠금 = { ok: false, 오류: String(e && e.message ? e.message : e).slice(0, 200) };
  }
  if (!잠금.ok) { console.log(`  · 해당 Flow ego 세션 재부팅 실패 — ${잠금.오류}`); return { 상태: '실패', 이유: 잠금.오류 }; }
  return 잠금.값;
}

function main(argv) {
  const 옵션 = {};
  const 인자 = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--계정') {
      if (i + 1 >= argv.length) { console.error('--계정 뒤에 계정 이름을 준다'); return 2; }
      옵션.계정 = argv[i + 1]; i += 1;
    } else if (a === '--구간') {
      if (!/^\d+-\d+$/.test(argv[i + 1] || '')) { console.error('--구간 뒤에 「처음 장-끝 장」을 준다(예: --구간 10-57)'); return 2; }
      옵션.구간 = argv[i + 1]; i += 1;
    } else if (a === '--원본' || a === '--720p') 옵션.원본 = true;
    else if (a === '--서버') 옵션.서버 = true;
    else if (a === '--손질없이') 옵션.손질없이 = true;
    else if (a === '--두계정보호건너뜀') 옵션.두계정보호건너뜀 = true;
    else if (a.startsWith('--')) { console.error(`모르는 옵션: ${a} — 파일 머리 참고`); return 2; }
    else 인자.push(a);
  }
  if (옵션.계정 !== undefined && !계정들.includes(옵션.계정)) { console.error(`--계정은 ${계정들.join(' · ')} 가운데 하나`); return 2; }
  if ((옵션.원본 || 옵션.서버 || 옵션.손질없이 || 옵션.구간) && 인자[0] !== '넣기') { console.error('--원본 · --720p · --서버 · --손질없이 · --구간은 넣기에만 쓴다'); return 2; }
  if ([옵션.원본, 옵션.서버, 옵션.손질없이].filter(Boolean).length > 1) { console.error('--원본(--720p) · --서버 · --손질없이는 하나만 준다'); return 2; }
  // 12-10 두 계정 잠금을 없애 아무 일도 하지 않는 옛 옵션 — 쓰던 호출이 깨지지 않게 받기만 하고, 쓸 수 있는 명령은 예전 그대로 둔다
  if (옵션.두계정보호건너뜀 && !['준비', '굽기', '4k', '넣기'].includes(인자[0])) { console.error('--두계정보호건너뜀은 준비 · 굽기 · 4k · 넣기에만 쓴다'); return 2; }
  if (인자[0] === '계정') return 계정보기();
  const [명령, 편인자, ...나머지] = 인자;
  if (!명령 || !편인자 || !['점검', '준비', '굽기', '띠', '넣기', '4k'].includes(명령)) {
    console.error('쓰는 법: node tools/플로우영상.js <점검|준비|굽기|띠|넣기|4k> <편 폴더> [칸…] — 파일 머리 참고');
    return 2;
  }
  const 편 = 슬래시(편인자);
  if (!fs.existsSync(path.join(편, 'remotion'))) { console.error(`편 폴더가 아님(remotion/ 없음): ${편}`); return 2; }

  if (명령 === '띠' || 명령 === '넣기') {
    const [id, 판 = 'a'] = 나머지;
    if (!id) { console.error(`쓰는 법: node tools/플로우영상.js ${명령} <편 폴더> <칸> [판]`); return 2; }
    if (!/^[A-Za-z0-9_-]+$/.test(id) || !/^[a-z]$/.test(판)) { console.error(`칸은 영문 · 숫자 · _ · -, 판은 소문자 한 글자(지금 ${id} ${판})`); return 2; }
    if (명령 === '넣기') return 넣기(편, id, 판, 옵션);
    const src = path.join(편, '영상칸', '받음', `${id}_${판}.mp4`);
    if (!fs.existsSync(src)) { console.error(`받은 판이 없음: ${src}`); return 1; }
    const dst = path.join(편, '영상칸', 'flow', `${id}_${판}_띠.jpg`);
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-vf', 'fps=2,scale=432:768,tile=5x4', '-frames:v', '1', dst], { encoding: 'utf8' });
    if (r.status !== 0) { console.error(`ffmpeg 실패: ${r.stderr}`); return 2; }
    console.log(dst);
    return 0;
  }

  if (명령 === '4k') {
    let 대상;
    try { 대상 = 사케대상파싱(편, 나머지); } catch (e) { console.error(`${e.message}\n쓰는 법: node tools/플로우영상.js 4k <편 폴더> <칸> [판] | <칸1[:판]> <칸2[:판]> … [--계정 <계정>]`); return 2; }
    const r = 사케실행(편, 대상, { 고정계정: 옵션.계정 });
    // 오늘 막힌 계정이면 넣기가 저절로 서버로 간다. 막히지 않았으면 넣기는 구글부터 다시 해 보니, 구글을 거치지 않을 길을 알린다
    const 다음 = !r.서버로 ? '' : 오늘4k막힘(r.계정) ? ' — 되풀이해 누르지 않는다. 넣기를 부르면 우리 서버에서 키운 판이 들어간다' : ' — 구글을 거치지 않으려면 넣기 --서버를 부른다';
    if (!r.ok) console.error(`✗ 4K 업스케일 ${r.경고중단 ? '「비정상적인 활동」으로 멈춤' : `실패 ${r.실패}건`}${다음}`);
    return r.ok ? 0 : 1;
  }

  const 본 = 점검(편);
  console.log(`점검 — 칸 ${본.칸.length}개 · 계획 합 ${본.합} / 편 예산 ${본.예산}`);
  for (const p of 본.문제) console.log(`  ✗ ${p}`);
  for (const p of 본.알림) console.log(`  · ${p}`);
  if (본.문제.length) return 1;
  const 현장글 = 현장주입.줄글(현장주입.뽑기({ 단계: ['플로우'], 도구: ['플로우영상.js', 'omni'], 최대: 3 }), { 머리말: 'Flow Omni 1.2 Flash 주의' });
  if (현장글) console.log(`\n${현장글}`);
  if (명령 === '점검') return 0;

  const 고른계정 = 옵션.계정;
  if (명령 === '준비') {
    const sRes = 상태읽기상세();
    if (!sRes.ok) { console.error(`  ✗ ${sRes.오류}`); return 1; }
    const mRes = 메일맵읽기();
    // --계정으로 고정해도 같은 잣대(메일 · 상한 · 바닥)로 본다(GPT 6.2 P2-2)
    const 골라 = 계정고르기스냅샷(0, Date.now(), sRes.값, 고른계정 || null, mRes);
    const 계정 = 골라.계정;
    if (!계정) { console.log(`  ✗ 지금 낼 Flow 계정이 없음${골라.까닭 ? ` — ${골라.까닭}` : ''} — node tools/플로우영상.js 계정`); return 1; }
    let holder;
    try { holder = 공간잡기(편); } catch (e) { console.error(`  ✗ ${e.message}`); return 1; }
    let 끝 = false;
    try { 끝 = 준비하기(편, 계정, 본, null, holder); } finally { 공간놓기(편, holder, true); }
    return 끝 ? 0 : 1;
  }

  // 굽기
  const ids = 나머지.length ? 나머지 : 본.칸;
  const 모름 = ids.filter((id) => !본.칸.includes(id));
  if (모름.length) { console.error(`계획에 없는 칸: ${모름.join(', ')}`); return 2; }
  const res0 = 결과(편);
  if (!Object.keys(res0._projects || {}).some((k) => k === 'omni' || k.startsWith('omni@'))) { console.error('먼저 「준비」를 돌린다(프로젝트 · 시작 그림)'); return 1; }
  // 같은 key로 낸 줄이 프로젝트에 이미 있으면 실행기는 굽지 않고 그 줄을 기다리기만 한다 — 다시 구울 때는 칸 글과 key를 바꾼다
  const 계획 = 읽기(path.join(편, '영상칸', '계획.json'));
  const 낸key = new Set(Object.entries(res0).filter(([k, v]) => !k.startsWith('_') && v && v.accepted).map(([, v]) => `${v.id}\0${v.key}`));
  const 같은key = ids.filter((id) => 낸key.has(`${id}\0${계획[id].key}`));
  if (같은key.length) { console.error(`이미 같은 key로 낸 칸: ${같은key.join(', ')} — 다시 구우려면 지시문.json의 그 칸 글을 고치고 계획.json key를 새 글의 구절로 바꾼다`); return 1; }
  let 실패 = 0;
  const 경고난계정 = new Set(); // 「비정상적인 활동」이 난 계정은 이번 실행에서만 뺀다(12-10 유호님). 파일 기록이 실패해도 다시 고르지 않는다
  // 이번 실행에서 계정마다 상태적기에 실패해 디스크에 못 남은 샷 시각 — 11샷 뒤 12번째 기록이 실패해도 13번째를 막는다(GPT 6.2 r2 P1)
  const 이번실행미기록샷수 = new Map();
  // 한 실행은 한 계정으로 이어 굽는다. 처음 고를 때 가장 오래 쉰 계정을 잡고, 일일 상한 · 크레딧 바닥 · 「비정상적인 활동」 때만 다음 계정으로 넘긴다(Fable 5.2 P2-2 —
  // 샷마다 마지막사용때가 바뀌어 A → B → C → D로 돌며 프로젝트 만들기 · 그림 올리기를 되풀이했다)
  let 현재실행계정 = null;
  // 같은 편의 다른 실행(4k · 준비 · 굽기)이 함께 쓰는 작업 공간을 먼저 끝난 쪽이 닫지 않게 holder를 둔다(GA7). 도중에 던지면 pid가 죽어 다른 실행이 치운다
  let 공간holder;
  try { 공간holder = 공간잡기(편); } catch (e) { console.error(`  ✗ ${e.message}`); return 1; }
  const 다음길 = 고른계정 ? '고정 계정 중단' : '다음 정상 계정으로 전환';
  // 세션 재부팅(공간 닫기)을 하지 못하면(실패 · 다른 실행이 써서 건너뜀) 오염된 공간으로 다음 계정을 열지 않고 실행 전체를 멈춘다(GPT 6.2 Sol r1 · r2 P1)
  let 재부팅못함중단 = false;
  try {
  for (const id of ids) {
    const 값 = Number(계획[id].cost) || 0;
    const 쓴 = [];
    let 받음 = null;
    // 한 계정이 바닥이나 「비정상적인 활동」으로 막히면 이 샷을 다른 계정으로 이어 굽는다(--계정을 준 때는 넘기지 않는다).
    // 한 샷에서 계정마다 한 번만 쓰므로(쓴) 모든 계정이 막히면 끝난다
    while (!받음 && 쓴.length < 계정들.length) {
      if (고른계정 && 쓴.length) break;
      const 골라 = 계정고르기(값, Date.now(), undefined, 고른계정 || null, undefined, 경고난계정, { 미기록샷수: 이번실행미기록샷수, 우선: 현재실행계정, 건너뜀: 쓴 });
      if (!골라.계정) { if (!쓴.length) console.log(`  ✗ ${id} 낼 Flow 계정이 없음 — ${골라.까닭}`); break; }
      if (현재실행계정 && 골라.계정 !== 현재실행계정) console.log(`  · ${현재실행계정}에서 ${골라.계정}로 넘김 — ${골라.까닭}`);
      현재실행계정 = 골라.계정;
      쓴.push(골라.계정);
      const 준비흔적 = {};
      const 준비끝 = 준비됨(편, 골라.계정, 계획, [id]) || 준비하기(편, 골라.계정, 본, 준비흔적, 공간holder);
      // 세션 재부팅은 준비하기가 이미 했다. 이 계정을 빼고 다음 정상 계정에서 이 샷을 이어 굽는다(고정이면 위에서 멈춘다)
      if (준비흔적.비정상) {
        경고난계정.add(골라.계정);
        현재실행계정 = null;
        if (준비흔적.재부팅못함) {
          console.error(준비흔적.재부팅상태 === '실패'
            ? `  ✗ ${id} ${골라.계정} 준비 중 「비정상적인 활동」 — 세션 재부팅 실패로 다른 계정으로 넘기지 않고 멈춤`
            : `  ✗ ${id} ${골라.계정} 준비 중 「비정상적인 활동」 — 세션 재부팅 못함(${준비흔적.재부팅이유})으로 다른 계정으로 넘기지 않고 멈춤`);
          재부팅못함중단 = true;
          break;
        }
        console.log(`  · ${id} ${골라.계정} 준비 중 「비정상적인 활동」 — ${다음길}`);
        continue;
      }
      if (!준비끝) { console.log(`  ✗ ${id} ${골라.계정} 준비 실패`); continue; }
      const run = 다음run(편, id);
      console.log(`${id} → ${run} (${골라.계정})`);
      // KST 자정을 넘겨 끝난 샷이 다음 날 상한을 깎지 않게 생성 직전 시각으로 센다(GPT 6.2 P2-3)
      const 샷시작때 = Date.now();
      const r = 돌리기('clip.mjs', { 편, round: `${run}-${시각()}`, id, run, account: 골라.계정 });
      const 끝때 = Date.now();
      const 샷 = 샷씀(r.줄);
      const 기록됨 = 상태적기(골라.계정, r.줄, 끝때, { 사용때: 샷시작때, 샷: 샷 ? 1 : 0 });
      if (!기록됨) {
        console.log(`  · ${골라.계정} 계정 상태 기록 실패 — 이번 실행 안의 샷 수로 일일 상한을 센다`);
        if (샷) 이번실행미기록샷수.set(골라.계정, [...(이번실행미기록샷수.get(골라.계정) || []), 샷시작때]);
      }
      받음 = r.줄.find((s) => s.step && s.step.startsWith('받음'));
      const 비정상 = 비정상줄(r.줄);
      const 바닥막힘 = r.줄.some((s) => /Flow 크레딧 바닥/.test(JSON.stringify(s)));
      if (비정상) {
        경고난계정.add(골라.계정);
        현재실행계정 = null;
        const 재부팅 = 세션재부팅(편, 공간holder);
        // 공유건너뜀이면 다른 실행이 쓰는 공간은 닫지 않고 그대로 두되, 그 오염된 공간으로 다음 계정을 열지도 않는다(GPT 6.2 Sol r2 P1)
        if (재부팅.상태 !== '재부팅됨') {
          console.error(재부팅.상태 === '실패'
            ? `  ✗ ${id} ${골라.계정} 「비정상적인 활동」 — 세션 재부팅 실패(${재부팅.이유})로 다른 계정으로 넘기지 않고 멈춤`
            : `  ✗ ${id} ${골라.계정} 「비정상적인 활동」 — 세션 재부팅 못함(같은 편의 다른 실행 ${재부팅.남은}개가 작업 공간을 쓰는 중)으로 다른 계정으로 넘기지 않고 멈춤`);
          재부팅못함중단 = true;
          break;
        }
        if (받음) {
          console.log(`  · ${id} ${골라.계정} 「비정상적인 활동」 — 해당 Flow ego 세션 재부팅 후 ${다음길}`);
          continue; // 이미 받았으면 이 샷은 성공으로 끝나고 다음 샷부터 다른 계정으로 간다
        }
        // 생성 시작을 누른 뒤 Flow가 모든 판 실패(환불)를 확정하지 않았으면 이미 과금됐을 수 있다 — 이 칸은 다른 계정으로 다시 굽지 않는다(GPT 6.2 Sol r1 P0)
        if (!미과금확정(r.줄, 계획[id].n || 1, { 편, run })) {
          console.log(`  ✗ ${id} ${골라.계정} 생성 시작 뒤 「비정상적인 활동」(미과금 미확정) — 중복 과금을 막으려고 이 칸은 다른 계정으로 자동 재시도하지 않음`);
          break;
        }
        console.log(`  · ${id} ${골라.계정} 「비정상적인 활동」 — 해당 Flow ego 세션 재부팅 후 ${다음길}`);
        continue;
      }
      if (!받음 && !바닥막힘) break;
    }
    if (재부팅못함중단) break;
    if (!받음) { 실패 += 1; console.log(`  ✗ ${id} 받지 못함`); }
  }
  } finally {
    공간놓기(편, 공간holder, true);
  }
  if (재부팅못함중단) { console.error('✗ 「비정상적인 활동」 뒤 작업 공간을 다시 열 수 없어 굽기를 멈춤 — 공간 상태를 확인한 뒤 다시 실행한다'); return 1; }
  // 경고가 났어도 다른 계정으로 모든 샷을 받았으면 0, 하나라도 못 받았으면 1
  return 실패 ? 1 : 0;
}

/** 실행기 줄에 「비정상적인 활동」이 보였나 */
const 비정상줄 = (줄) => 줄.some((s) => /비정상적인 활동/.test(JSON.stringify(s)));
/** 생성 시작을 눌렀거나 받았으면 샷 하나를 쓴 것(일일 상한이 센다) */
const 샷씀 = (줄) => 줄.some((s) => typeof s.step === 'string' && (s.step.startsWith('생성 시작 누름') || s.step.startsWith('받음')));
const 제출뒤단계 = ['접수 확인', '크레딧 접수 뒤', '기다림', '판 결과', '받을 판 없음', '받음'];
/** 실행기 줄에 생성 시작 누름이나 그 뒤에만 나오는 단계가 있나 */
const 제출뒤줄있음 = (줄) => 샷씀(줄) || 줄.some((s) => typeof s.step === 'string' && 제출뒤단계.some((p) => s.step.startsWith(p)));
/** clip.mjs가 「생성 시작」을 누르기 직전에 남기는 디스크 흔적(<run>.submit.lock · results.json[run].submittedMs · submittedAt · accepted)이 있나.
 *  stdout이 끊기거나 줄이 빠져도 이것이 있으면 눌렀을 수 있다고 본다(GPT 6.2 Sol r2 P0) */
function 제출흔적있음(편, run) {
  if (!편 || !run) return false;
  try { if (fs.existsSync(path.join(편, '영상칸', 'flow', `${run}.submit.lock`))) return true; } catch {}
  const rec = 결과(편)[run];
  if (!rec || typeof rec !== 'object') return false;
  return Number.isFinite(rec.submittedMs) || rec.accepted === true || Boolean(rec.submittedAt);
}
/** 이 샷이 과금되지 않았다고 확정할 수 있나(GPT 6.2 Sol r1 · r2 P0).
 *  누르기 전이면(제출 뒤 줄도, 디스크 제출 흔적도 없음) 실행기가 오류 · 끝 · 경고를 실제로 남겼을 때만 true — 줄이 비었으면(크래시 · 끊김) false.
 *  누른 뒤에는 Flow가 모든 판 실패를 확정한 때(판 결과에 제목 · 영상 없이 실패 판이 기대 수 이상, 「받을 판 없음」, 끝 줄 stop이 「모든 판 실패」)만 true.
 *  받았거나 시간 넘김 · 끊김 · 오류만 남은 모호한 상태는 false. 옵션 { 편, run }을 주면 디스크 제출 흔적도 본다 */
function 미과금확정(줄, 기대판수 = 1, 옵션 = {}) {
  if (!Array.isArray(줄)) return false;
  const 단계 = (s) => (s && typeof s.step === 'string' ? s.step : '');
  if (줄.some((s) => 단계(s).startsWith('받음'))) return false;
  const 디스크제출 = Boolean(옵션 && 옵션.편 && 옵션.run && 제출흔적있음(옵션.편, 옵션.run));
  const 제출후 = 제출뒤줄있음(줄) || 디스크제출;
  if (!제출후) {
    const 남김 = 줄.some((s) => 단계(s).startsWith('오류') || 단계(s) === '끝') || 비정상줄(줄);
    return 줄.length > 0 && 남김 && !디스크제출;
  }
  const 기대 = Math.max(1, Number(기대판수) || 1);
  const 판결과 = 줄.some((s) => 단계(s).startsWith('판 결과') && Array.isArray(s.titles) && s.titles.length === 0
    && Number(s.videos || 0) === 0 && Number(s.failTitles || 0) >= 기대);
  const 받을판없음 = 줄.some((s) => 단계(s).startsWith('받을 판 없음'));
  const 끝줄 = [...줄].reverse().find((s) => 단계(s) === '끝');
  const 전판실패 = Boolean(끝줄) && typeof 끝줄.stop === 'string' && 끝줄.stop.startsWith('모든 판 실패');
  return 판결과 && 받을판없음 && 전판실패;
}
/** 이 편의 그 계정 프로젝트와, 칸들이 쓰는 그림이 다 올라가 있나 */
function 준비됨(편, 계정, 계획, ids) {
  const res = 결과(편);
  if (!(res._projects || {})[열쇠(계정)]) return false;
  const 올린 = new Set(res[올림열쇠(계정)] || []);
  return ids.every((id) => [계획[id].start, 계획[id].end].filter(Boolean).every((s) => 올린.has(s)));
}

/** 그 계정에 이 편의 프로젝트를 만들고(처음 한 번) 안 올린 시작 · 끝 그림을 올린다. 크레딧은 쓰지 않는다.
 *  실행기 줄에 「비정상적인 활동」이 보이면 그 자리에서 false로 멈추고, 흔적을 주면 흔적.비정상 = true · 흔적.때로 알린다(굽기가 이 계정을 빼고 다음 계정으로 넘기게).
 *  이때 이 편의 ego 세션을 여기서 한 번 재부팅한다(holder = 부르는 쪽이 쥔 공간 holder) */
function 준비하기(편, 계정, 본, 흔적 = null, holder = null) {
  const 경고봄 = (r) => {
    if (!비정상줄(r.줄)) return false;
    if (흔적) { 흔적.비정상 = true; 흔적.때 = r.때; }
    console.log(`  ✗ ${계정} 준비 중 「비정상적인 활동」 — 더 올리지 않고 멈춤`);
    const 재부팅 = 세션재부팅(편, holder);
    if (흔적) {
      흔적.재부팅상태 = 재부팅.상태;
      흔적.재부팅못함 = 재부팅.상태 !== '재부팅됨';
      흔적.재부팅이유 = 재부팅.상태 === '공유건너뜀' ? `같은 편의 다른 실행 ${재부팅.남은}개가 작업 공간을 쓰는 중` : (재부팅.이유 || '작업 공간을 닫지 못함');
    }
    return true;
  };
  const 돌려적기 = (파일, v4) => {
    const r = 돌리기(파일, v4);
    r.때 = Date.now();
    상태적기(계정, r.줄, r.때);
    return r;
  };
  let res = 결과(편);
  const pj = 열쇠(계정);
  if (!(res._projects || {})[pj]) {
    const r = 돌려적기('r01.mjs', { 편, round: `준비-${계정}-${시각()}`, proj: pj, account: 계정 });
    // 프로젝트가 만들어졌어도 경고가 보였으면 그림 올리기로 가지 않는다(GPT 6.2 P1-1 · Fable 5.2 P2-3)
    if (경고봄(r)) return false;
    res = 결과(편);
    if (!(res._projects || {})[pj]) { console.log(`  ✗ ${계정} Flow 프로젝트를 못 만듦 — 영상칸/flow/steps.jsonl을 본다`); return false; }
  }
  const 계획 = 읽기(path.join(편, '영상칸', '계획.json'));
  const 올린 = new Set(res[올림열쇠(계정)] || []);
  const 올릴 = [...new Set(본.칸.flatMap((id) => [계획[id].start, 계획[id].end].filter(Boolean)))].filter((s) => !올린.has(s));
  if (올릴.length) {
    const r = 돌려적기('up.mjs', { 편, round: `올리기-${계정}-${시각()}`, proj: pj, account: 계정, files: 올릴.map((s) => 슬래시(path.join(편, '영상칸', '시작', `${s}.jpg`))) });
    if (경고봄(r)) return false;
    if (r.status !== 0 || r.줄.some((s) => s.step === '오류') || !r.줄.some((s) => s.step === '올리기 끝') || !r.줄.some((s) => s.step === '끝')) {
      console.log(`  ✗ ${계정} 시작 그림 올리기 실패`);
      return false;
    }
    // 동시 실행 중인 4K 기록(upscale4k)을 덮지 않도록 results.json.lock 안에서 올림 목록만 합쳐 원자 교체한다(GPT 6.2 Sol r3 GA10)
    res = 결과키병합(편, (fresh) => {
      const k = 올림열쇠(계정);
      fresh[k] = [...new Set([...(Array.isArray(fresh[k]) ? fresh[k] : []), ...올릴])];
    });
  }
  console.log(`준비 끝(${계정}) — 프로젝트 ${res._projects[pj]} · 올린 그림 ${(res[올림열쇠(계정)] || []).length}장`);
  return true;
}

/* ── Flow 계정 고르기(11-26) ── */
function 안전JSON읽기(파일, 이름) {
  let text;
  try { text = fs.readFileSync(파일, 'utf8'); }
  catch (e) { return e && e.code === 'ENOENT' ? { ok: true, 값: {}, 없음: true } : { ok: false, 오류: `${이름} 읽기 실패: ${e.code || '오류'}` }; }
  let parsed;
  try { parsed = JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch { return { ok: false, 오류: `${이름} JSON 파싱 실패(문법 확인)` }; } // 원문 조각(메일 등)이 오류 메시지로 새지 않게 e.message 제외(GPT GA7 · Claude CA2)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, 오류: `${이름} 형식이 객체가 아님` };
  return { ok: true, 값: parsed, 없음: false };
}
function 정규경로(p) {
  const abs = path.resolve(p);
  try { return fs.realpathSync(abs); } catch {}
  try { return path.join(fs.realpathSync(path.dirname(abs)), path.basename(abs)); } catch {}
  return abs;
}
function 같은경로(a, b) {
  const ra = 정규경로(a), rb = 정규경로(b);
  if (process.platform === 'win32' || process.platform === 'darwin' ? ra.toLowerCase() === rb.toLowerCase() : ra === rb) return true;
  // 하드 링크로 같은 파일을 가리키는 경우도 dev·ino로 차단한다(GPT r3 GA1·GA6)
  try {
    const sa = fs.statSync(a, { bigint: true }), sb = fs.statSync(b, { bigint: true });
    if (sa.ino && sb.ino && sa.dev === sb.dev && sa.ino === sb.ino) return true;
  } catch {}
  return false;
}
function 메일파일충돌(대상) {
  if (path.basename(path.resolve(대상)).toLowerCase() === 'flow_메일.json') return true;
  return 같은경로(대상, 메일파일());
}
/** 계정 상태(크레딧 · 경고 · 사용)를 flow_계정.json과 덧붙이기 기록(.jsonl)에서 읽는다.
 *  계정마다 마지막사용때(마지막 크레딧 · 사용 기록 시각), 사용(샷을 낸 시각 목록), 오늘사용(now 기준 KST 오늘 낸 샷 수)을 함께 돌려준다 */
function 상태읽기상세(now = Date.now()) {
  const f = 상태파일(), logf = 상태기록파일();
  // SYNK_FLOW_ACCOUNTS나 그 .jsonl이 심볼릭 링크 포함해 읽기 전용 flow_메일.json을 가리키면 즉시 거절한다(GPT r2 GA5)
  if (메일파일충돌(f) || 메일파일충돌(logf)) {
    return { ok: false, 오류: '상태 파일 경로가 flow_메일.json과 같음 — 덮어쓰기 금지' };
  }
  const base = 안전JSON읽기(f, 'flow_계정.json');
  if (!base.ok) return base;
  const mRes = 메일맵읽기();
  const 현재해시 = (계정) => {
    const m = Object.hasOwn(기본메일, 계정) ? 기본메일[계정] : (mRes.ok ? 계정메일상세(계정, mRes.값).메일 : null);
    return m ? 메일해시(m) : null;
  };
  const 비기본 = (계정) => 계정들.includes(계정) && !Object.hasOwn(기본메일, 계정);
  const 상태 = {};
  for (const [k, v] of Object.entries(base.값)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const a = { ...v, ...(Array.isArray(v.경고) ? { 경고: [...v.경고] } : {}) };
      // 비기본 계정의 기본 잔액도 지금 flow_메일.json 메일의 해시와 맞을 때만 쓴다 — 메일을 바꾸면 옛 잔액이 새 계정을 막지 않게(GPT 6.2 P1). 경고는 이력이라 남긴다
      // 사용 기록(마지막사용때 · 사용 · 오늘사용)도 같은 잣대로 — 옛 메일 계정의 쉰 때와 오늘 샷이 새 계정을 막지 않게(GPT 6.2 P2-4)
      if (비기본(k) && !(v.메일해시 && v.메일해시 === 현재해시(k))) { delete a.크레딧; delete a.크레딧때; delete a.마지막사용때; delete a.사용; delete a.오늘사용; }
      상태[k] = a;
    }
  }
  const 사용마무리 = () => {
    for (const a of Object.values(상태)) {
      // 경고만 남은 계정도 그때 쓴 것으로 본다 — 미사용(0)으로 맨 먼저 골리지 않게(Fable 5.2 P3-2)
      const 경고들 = Array.isArray(a.경고) ? a.경고.filter((t) => Number.isFinite(t) && t <= now) : [];
      const 때들 = [a.마지막사용때, a.크레딧때, ...경고들].filter(Number.isFinite);
      if (때들.length) a.마지막사용때 = Math.max(...때들);
      else delete a.마지막사용때;
      const 사용 = Array.isArray(a.사용) ? a.사용.filter(Number.isFinite) : [];
      a.사용 = 사용;
      a.오늘사용 = 사용.filter((t) => t <= now && kst날(t) === kst날(now)).length;
    }
    return 상태;
  };
  // 덧붙이기 전용 기록(.jsonl)을 시간순으로 재생해 다중 세션 동시 기록 덮어쓰기를 없앤다(Fable 설계 검토 · GPT r2 GA4)
  let logText;
  try { logText = fs.readFileSync(logf, 'utf8'); }
  catch (e) {
    if (e && e.code === 'ENOENT') return { ok: true, 값: 사용마무리(), 없음: base.없음 };
    return { ok: false, 오류: `flow_계정.json.jsonl 읽기 실패: ${e.code || '오류'}` };
  }
  const lines = logText.replace(/^\uFEFF/, '').split(/\r?\n/);
  for (const line of lines) {
    if (!line.trim()) continue;
    let rec;
    try { rec = JSON.parse(line); }
    catch { return { ok: false, 오류: 'flow_계정.json.jsonl 파싱 실패(문법 확인)' }; }
    if (!rec || typeof rec !== 'object' || typeof rec.계정 !== 'string' || !계정들.includes(rec.계정)) continue;
    const a = 상태[rec.계정] || {};
    // 비기본 계정은 메일해시가 있고 지금 메일과 맞을 때만 잔액을 적용한다(GPT 6.2 P1)
    const 해시맞음 = 비기본(rec.계정)
      ? Boolean(rec.메일해시 && rec.메일해시 === 현재해시(rec.계정))
      : (!rec.메일해시 || rec.메일해시 === 현재해시(rec.계정));
    if (해시맞음 && Number.isFinite(rec.크레딧) && Number.isFinite(rec.크레딧때) && (a.크레딧때 == null || rec.크레딧때 >= a.크레딧때)) {
      a.크레딧 = rec.크레딧;
      a.크레딧때 = rec.크레딧때;
    }
    if (Number.isFinite(rec.경고)) {
      // 같은 밀리초에 찍힌 별도 경고 두 건을 하나로 합치지 않는다(GPT r3 GA2)
      a.경고 = [...(a.경고 || []), rec.경고].sort((x, y) => x - y);
    }
    // 사용 기록도 잔액과 같은 메일 해시 잣대를 거친다(가장 오래 쉰 계정 고르기 · 일일 상한 — GPT 6.2 P2-4)
    if (해시맞음 && Number.isFinite(rec.사용때)) {
      a.마지막사용때 = Number.isFinite(a.마지막사용때) ? Math.max(a.마지막사용때, rec.사용때) : rec.사용때;
      if (rec.샷) a.사용 = [...(Array.isArray(a.사용) ? a.사용 : []), rec.사용때].sort((x, y) => x - y);
    }
    상태[rec.계정] = a;
  }
  return { ok: true, 값: 사용마무리(), 없음: false };
}
const 메일맵읽기 = () => 안전JSON읽기(메일파일(), 'flow_메일.json');
const 재시도칸 = new Int32Array(new SharedArrayBuffer(4));
const 재시도오류 = new Set(['EPERM', 'EBUSY', 'EACCES']);
function 기록덧붙이기(사건) {
  const f = 상태기록파일();
  // 직전 파일 끝에 개행이 없더라도 새 JSON 객체가 한 줄에 붙지 않게 앞뒤 개행을 둔다(GPT r3 GA3)
  const 줄 = `\n${JSON.stringify(사건)}\n`;
  const 쉼 = [25, 50, 100];
  try {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    for (let i = 0; ; i += 1) {
      try { fs.appendFileSync(f, 줄, 'utf8'); return true; }
      catch (e) {
        if (!e || !재시도오류.has(e.code) || i >= 쉼.length) throw e;
        Atomics.wait(재시도칸, 0, 0, 쉼[i]);
      }
    }
  } catch (e) {
    console.log(`  · 계정 상태를 못 적음: ${e.message}`);
    return false;
  }
}
function 정규화메일(raw) {
  if (typeof raw !== 'string') return null;
  const v = raw.trim().toLowerCase();
  return 메일꼴.test(v) ? v : null;
}
/** 그 계정의 Flow 메일과 실패 까닭. 기본메일 외 계정은 읽기 전용 flow_메일.json(또는 전달된 메일맵)에서만 읽고, 중복·형식 오류를 거절한다. */
function 계정메일상세(계정, 메일맵) {
  if (!계정들.includes(계정)) return { 메일: null, 까닭: `모르는 Flow 계정: ${계정}` };
  if (Object.hasOwn(기본메일, 계정)) return { 메일: 기본메일[계정], 까닭: null };
  const 맵 = 메일맵 && typeof 메일맵 === 'object' ? 메일맵 : {};
  if (!Object.hasOwn(맵, 계정)) return { 메일: null, 까닭: `${계정} 로컬 메일 미설정(flow_메일.json)` };
  const v = 정규화메일(맵[계정]);
  if (!v) return { 메일: null, 까닭: `${계정} 로컬 메일 형식 오류` };
  if (Object.values(기본메일).includes(v)) return { 메일: null, 까닭: `${계정} 메일이 기본 계정과 중복` };
  for (const 다른 of 계정들) {
    if (다른 === 계정 || Object.hasOwn(기본메일, 다른)) continue;
    if (Object.hasOwn(맵, 다른) && 정규화메일(맵[다른]) === v) return { 메일: null, 까닭: `${계정} 메일이 ${다른}와 중복` };
  }
  return { 메일: v, 까닭: null };
}
function 계정메일(계정, 메일맵) {
  if (Object.hasOwn(기본메일, 계정)) return 기본메일[계정];
  if (메일맵 === undefined) {
    const mRes = 메일맵읽기();
    if (!mRes.ok) return null;
    return 계정메일상세(계정, mRes.값).메일;
  }
  return 계정메일상세(계정, 메일맵).메일;
}
/** 지금 뒤로 처음 오는 다시 차는 때(KST 그달 날 · 시 · 분, 그달에 그날이 없으면 그달 끝날) */
function 다음다시참(계정, now = Date.now()) {
  const r = 다시참[계정];
  const kst = new Date(now + 9 * 3600 * 1000);
  for (let m = 0; m < 3; m += 1) {
    const y = kst.getUTCFullYear(), mo = kst.getUTCMonth() + m;
    const 끝날 = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
    const t = Date.UTC(y, mo, Math.min(r.날, 끝날), r.시, r.분) - 9 * 3600 * 1000;
    if (t > now) return t;
  }
  return null;
}
/** 실행기 줄에서 크레딧과 「비정상적인 활동」을 읽어 덧붙이기 전용 기록(.jsonl)에 남긴다(전체 파일 교체 없음 — GPT r2 GA2·GA4).
 *  옵션.사용때를 주면 샷의 사용 시각을 그때로(생성 직전 시각 — KST 자정 경계), 옵션.샷(0 · 1)을 주면 줄 대신 그 값으로 샷을 센다 */
function 상태적기(계정, 줄, now = Date.now(), 옵션 = {}) {
  const sRes = 상태읽기상세();
  if (!sRes.ok) { console.log(`  · ${sRes.오류} — 기록을 중단함`); return false; }
  const mRes = 메일맵읽기();
  const 기대메일 = Object.hasOwn(기본메일, 계정) ? 기본메일[계정] : (mRes.ok ? 계정메일상세(계정, mRes.값).메일 : null);
  const 기대해시 = 기대메일 ? 메일해시(기대메일) : null;
  const 메일일치 = (s) => {
    if (s.emailOk === false) return false;
    if (s.email != null) return Boolean(기대메일 && String(s.email).trim().toLowerCase() === 기대메일);
    return Boolean(기대해시 && s.account === 계정 && s.emailOk === true && s.emailHash === 기대해시);
  };
  let 크레딧 = null;
  for (const s of 줄) {
    if (/^크레딧 /.test(s.step || '') && Number.isFinite(s.credits) && 메일일치(s)) 크레딧 = s.credits;
  }
  const 경고 = 비정상줄(줄);
  // 생성 시작을 눌렀거나 받았으면 샷 하나를 쓴 것(일일 상한이 센다). 크레딧만 읽혀도 마지막 사용 시각은 남긴다
  const 샷 = 옵션.샷 == null ? 샷씀(줄) : Boolean(옵션.샷);
  if (크레딧 === null && !경고 && !샷) return true;
  const 사건 = { 계정 };
  // 메일 해시는 잔액뿐 아니라 사용 기록에도 붙인다 — 메일을 바꾸면 옛 사용이 새 계정에 섞이지 않게(GPT 6.2 P2-4)
  if (기대해시) 사건.메일해시 = 기대해시;
  if (크레딧 !== null) { 사건.크레딧 = 크레딧; 사건.크레딧때 = now; }
  if (경고) 사건.경고 = now;
  if (크레딧 !== null || 샷) 사건.사용때 = 샷 && Number.isFinite(옵션.사용때) ? 옵션.사용때 : now;
  if (샷) 사건.샷 = 1;
  return 기록덧붙이기(사건);
}
/** 오늘(KST) 그 계정이 낸 샷 수 — 사용 목록이 있으면 now로 다시 세고, 없으면 상태의 오늘사용을 쓴다 */
function 오늘사용수(a, now) {
  if (Array.isArray(a.사용)) return a.사용.filter((t) => Number.isFinite(t) && t <= now && kst날(t) === kst날(now)).length;
  return Number(a.오늘사용) || 0;
}
/** 제외 = 이번 실행에서 「비정상적인 활동」이 난 계정들(그 계정만 뺀다 — 기록된 지난 경고는 고르기에 쓰지 않는다, 12-10 유호님).
 *  실행 = { 샷수: Map<계정, 샷 시각[]>(이번 실행에서 낸 샷 — 기록 실패에도 상한을 지킨다), 우선: 이번 실행이 쓰던 계정, 건너뜀: 이번 샷에서 이미 써 본 계정[] } */
function 계정고르기스냅샷(값, now, 실상태, 고정, mRes, 제외 = null, 실행 = null) {
  const 실메일맵 = mRes.ok ? mRes.값 : {};
  const 메일오류 = mRes.ok ? null : mRes.오류;
  const 상한 = 일일상한();
  const 까닭 = [];
  const 건너뜀 = new Set((실행 && 실행.건너뜀) || []);
  const 센수 = (지도, 계정) => {
    const v = 지도 instanceof Map ? 지도.get(계정) : null;
    if (Array.isArray(v)) return v.filter((t) => Number.isFinite(t) && t <= now && kst날(t) === kst날(now)).length;
    return Number(v) || 0;
  };
  const 이번 = (계정) => 센수(실행 && 실행.샷수, 계정);
  const 미기록 = (계정) => 센수(실행 && 실행.미기록샷수, 계정);
  const 후보 = (고정 ? [고정] : 계정들).filter((계정) => {
    if (!고정 && 실상태[계정]?.자동제외 === true) { 까닭.push(`${계정} 자동 선택 제외`); return false; }
    // 해지한 Ultra 구독이 끝나는 날 0시(서울)부터는 Flow 크레딧도 끊기니 자동으로 고르지 않는다(12-19, tools/lib/제미나이역할.js 구독끝). --계정 고정은 그대로
    if (!고정 && 제미나이역할.구독끝남(계정)) { 까닭.push(`${계정} 구독 끝남(${제미나이역할.구독끝[계정]}부터 자동 선택 제외)`); return false; }
    if (제외 && 제외.has(계정)) { 까닭.push(`${계정} 이번 실행에서 「비정상적인 활동」 — 세션 재부팅 후 건너뜀`); return false; }
    if (건너뜀.has(계정)) { 까닭.push(`${계정} 이번 샷에서 이미 씀`); return false; }
    if (!Object.hasOwn(기본메일, 계정) && 메일오류) { 까닭.push(`${계정} ${메일오류}`); return false; }
    const m = 계정메일상세(계정, 실메일맵);
    if (!m.메일) { 까닭.push(m.까닭); return false; }
    const a = 실상태[계정] || {};
    const 오늘 = Math.max(오늘사용수(a, now) + 미기록(계정), 이번(계정));
    if (오늘 >= 상한) { 까닭.push(`${계정} 오늘 ${오늘}샷 — 일일 상한 ${상한}`); return false; }
    // 읽은 뒤 다시 차는 때가 지났으면 다시 찬 것으로 본다(읽은 적 없으면 모름 — 내 보고 실행기가 접수 전에 잰다)
    const 찼다 = a.크레딧때 && 다음다시참(계정, a.크레딧때) <= now;
    if (Number.isFinite(a.크레딧) && !찼다 && a.크레딧 - 값 < 바닥) { 까닭.push(`${계정} 크레딧 ${a.크레딧} — 바닥 ${바닥}`); return false; }
    return true;
  });
  // 가장 오래 쉰 계정(한 번도 안 쓴 계정은 0이라 먼저)부터 → 다시 차는 때가 먼저 오는 계정 → 남은 크레딧이 많은 계정(12-06 페이블 교차 검수 — 두 계정에만 몰렸다)
  const 쉰때 = (x) => { const v = (실상태[x] || {}).마지막사용때; return Number.isFinite(v) ? v : 0; };
  후보.sort((x, y) => 쉰때(x) - 쉰때(y)
    || 다음다시참(x, now) - 다음다시참(y, now)
    || ((실상태[y] || {}).크레딧 ?? 0) - ((실상태[x] || {}).크레딧 ?? 0));
  // 이번 실행이 쓰던 계정이 아직 되면 그대로 이어 쓴다(Fable 5.2 P2-2)
  const 우선 = 실행 && 실행.우선 && 후보.includes(실행.우선) ? 실행.우선 : null;
  return { 계정: 우선 || 후보[0] || null, 까닭: 까닭.join(' · ') };
}
/** 샷 값이 「값」일 때 낼 계정과 까닭. 모든 계정이 안 되면 계정 null. 고정을 주면(--계정) 그 계정만 같은 잣대로 본다 —
 *  11-29 M75: --계정 unmet23으로 여섯 샷을 내다 넷째 샷에서 그날 둘째 「비정상적인 활동」이 났는데, 고정 계정은 잣대를 안 거쳐 다섯째 샷 준비로 넘어갔다 */
function 계정고르기(값, now = Date.now(), 상태 = undefined, 고정 = null, 메일맵 = undefined, 제외 = null, 실행 = null) {
  let 실상태 = 상태;
  let mRes;
  if (실상태 === undefined) {
    const sRes = 상태읽기상세();
    if (!sRes.ok) return { 계정: null, 까닭: sRes.오류 };
    실상태 = sRes.값;
    mRes = 메일맵 === undefined ? 메일맵읽기() : { ok: true, 값: 메일맵 };
  } else {
    mRes = { ok: true, 값: 메일맵 === undefined ? {} : 메일맵 };
  }
  return 계정고르기스냅샷(값, now, 실상태, 고정, mRes, 제외, 실행);
}

function 계정보기() {
  const sRes = 상태읽기상세();
  if (!sRes.ok) { console.error(`✗ ${sRes.오류}`); return 1; }
  const mRes = 메일맵읽기();
  const 상태 = sRes.값, now = Date.now();
  const 때 = (t) => (t ? new Date(t).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(5, 16) : '—');
  for (const 계정 of 계정들) {
    const a = 상태[계정] || {};
    let 메일표시 = '';
    if (!Object.hasOwn(기본메일, 계정)) {
      if (!mRes.ok) 메일표시 = ` · ${mRes.오류}`;
      else {
        const m = 계정메일상세(계정, mRes.값);
        if (!m.메일) 메일표시 = ` · ${m.까닭.replace(`${계정} `, '')}`;
      }
    }
    const 상한 = 일일상한();
    const 오늘 = `오늘 사용 ${오늘사용수(a, now)}${상한 === Infinity ? '' : `/${상한}`}샷`;
    const 막힘 = 오늘4k막힘(계정, now);
    console.log(`${계정}  크레딧 ${a.크레딧 ?? '모름'}(${때(a.크레딧때)} 읽음) · 마지막 사용 ${때(a.마지막사용때)} · ${오늘} · 다시 참 ${때(다음다시참(계정, now))} · 경고 ${(a.경고 || []).map(때).join(', ') || '없음'}${막힘 ? ` · 오늘 구글 4K 막힘 ${때(막힘.때)}` : ''}${메일표시}`);
  }
  // 목록과 추천이 같은 스냅샷을 보게 한다(GPT r2 GA3)
  const 골라 = 계정고르기스냅샷(0, now, 상태, null, mRes);
  console.log(`지금 고를 계정: ${골라.계정 || '없음'}${골라.까닭 ? ` — ${골라.까닭}` : ''}`);
  return 0;
}

/** 다시 굽는 판은 기록 이름을 바꾼다(같은 이름이면 접수 잠금 때문에 기다리기만 한다 — 현장 노트 브라우저_게시 11-23) */
function 다음run(편, id) {
  const res = 결과(편);
  if (!res[id]) return id;
  for (let n = 2; n < 20; n += 1) if (!res[`${id}r${n}`]) return `${id}r${n}`;
  return `${id}r${Date.now()}`;
}

/* ── 4K 업스케일(12-09) ── 넣기는 기본으로 고른 판을 Flow 4K(50크레딧 · 2160×3840)로 받아 넣고, 4k 명령은 여러 판을 차례로 받는다.
 * 4K는 그 판을 구운 계정의 프로젝트 상세 화면에서만 받을 수 있어 results.json 기록으로 계정과 프로젝트를 찾는다. 브라우저 조작은 tools/플로우영상/up4k.mjs. */

const 못잰까닭 = '다른 프로그램이 쥐고 있거나 이 PC의 메모리가 모자람';
/** ffprobe로 첫 영상 줄의 가로 · 세로 · 길이. 다른 프로그램이 쥐고 있어 못 열었거나 ffprobe가 뜨지 못했거나 메모리를 못 얻었거나 죽은 것은 파일이 깨진 것이 아니니, 그때만 3초쯤까지 다시 재고 끝내 안 되면 못잼을 단다.
 *  못 열면 이름에 한글이 있을 때는 Illegal byte sequence, 없을 때는 Permission denied라고 하고, 죽으면 종료 코드가 0xC0으로 시작한다(고화질손질.py 열어보기와 같은 잣대) */
function 영상정보(파일) {
  for (let i = 1; ; i += 1) {
    const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', 파일], { encoding: 'utf8' });
    let v = { ok: false, w: NaN, h: NaN, dur: NaN };
    try {
      const j = JSON.parse(r.stdout || '{}');
      const s = (j.streams || [])[0] || {};
      const w = Number(s.width), h = Number(s.height), dur = Number((j.format || {}).duration);
      v = { ok: r.status === 0 && w > 0 && h > 0, w, h, dur };
    } catch {}
    if (v.ok || !(r.status === null || r.status >>> 24 === 0xC0 || /Permission denied|Illegal byte sequence|allocate memory|malloc of size/.test(r.stderr))) return v;
    if (i === 5) return { ...v, 못잼: true };
    Atomics.wait(재시도칸, 0, 0, 300 * i);
  }
}

const 받은이름 = (v) => {
  if (v.destFile) return String(v.destFile);
  const d = v.download && v.download.dest;
  return d ? path.posix.basename(String(d).replace(/\\/g, '/')) : null;
};

/** results.json에서 받음/<id>_<판>.mp4를 받은 굽기 기록과, 그 판을 구운 계정 · 프로젝트 주소를 찾는다(모호하면 추정하지 않고 거절).
 *  옵션 = { stepsPath: 영상칸/flow/steps.jsonl(옛 기록의 계정 복원), 고정계정: --계정 } */
/** 받음/<id>_<판>.mp4를 받은 가장 최근 굽기 기록 [run, rec] — 계정 · 주소는 따지지 않는다(없으면 null) */
function 판기록고르기(res, id, 판) {
  const 대상파일 = `${id}_${판}.mp4`;
  const 기록들 = Object.entries(res || {}).filter(([k, v]) => !k.startsWith('_') && v && typeof v === 'object' && v.id === id);
  const 맞음 = 기록들.filter(([, v]) => 받은이름(v) === 대상파일)
    .sort((a, b) => (Number(b[1].submittedMs) || 0) - (Number(a[1].submittedMs) || 0));
  let 찾음 = 맞음[0] || null;
  if (!찾음 && 판 === 'a' && res && res[id] && typeof res[id] === 'object' && res[id].id === id && res[id].key) {
    // 받은 파일 이름을 남기기 전(12-09 이전) 기록: 첫 굽기(run = id)가 a판이다 — 다른 판 파일로 묶여 있지 않을 때만
    const n = 받은이름(res[id]);
    if (!n || n === 대상파일) 찾음 = [id, res[id]];
  }
  return 찾음;
}

function 판기록찾기(res, id, 판, 옵션 = {}) {
  const 대상파일 = `${id}_${판}.mp4`;
  const 찾음 = 판기록고르기(res, id, 판);
  if (!찾음) return { ok: false, 오류: `${대상파일}을 받은 굽기 기록을 영상칸/flow/results.json에서 못 찾음` };
  const [run, rec] = 찾음;
  const 프로젝트 = (res && res._projects) || {};
  const 유효 = (a) => typeof a === 'string' && 계정들.includes(a);
  const 고정 = 옵션.고정계정 || null;
  let account = null;
  let projectUrl = null;
  if (유효(rec.account)) {
    account = rec.account;
    projectUrl = rec.projectUrl || 프로젝트[열쇠(account)] || null;
  } else {
    const 후보 = 계정들.filter((a) => 프로젝트[열쇠(a)]);
    if (후보.length === 1) account = 후보[0];
    else if (후보.length > 1) {
      const 줄계정 = new Set();
      if (옵션.stepsPath && rec.round) {
        let 글 = '';
        try { 글 = fs.readFileSync(옵션.stepsPath, 'utf8'); } catch {}
        for (const l of 글.split(/\r?\n/)) {
          if (!l.trim()) continue;
          try { const s = JSON.parse(l); if (s && s.round === rec.round && 유효(s.account)) 줄계정.add(s.account); } catch {}
        }
      }
      if (줄계정.size === 1) account = [...줄계정][0];
      else if (고정 && 프로젝트[열쇠(고정)]) account = 고정;
    }
    if (!account) return { ok: false, 오류: `${대상파일}을 어느 계정에서 구웠는지 모름(프로젝트 ${후보.length}개 · 기록에 계정 없음) — --계정으로 정한다` };
    projectUrl = 프로젝트[열쇠(account)] || null;
  }
  if (고정 && 고정 !== account) return { ok: false, 오류: `${대상파일}은 ${account} 계정에서 구운 판 — --계정 ${고정}와 다름` };
  if (!projectUrl) return { ok: false, 오류: `${대상파일}의 ${account} 프로젝트 주소가 없음` };
  if (!rec.key && !(Array.isArray(rec.titles) && rec.titles.length)) return { ok: false, 오류: `${대상파일} 기록에 줄 찾기 key도 판 제목도 없음` };
  // 720p를 받을 때 Flow가 준 파일 이름(「<제목>_<해시>.mp4」) — up4k가 다운로드 폴더의 4K를 해시까지 맞춰 고른다(GPT 6.2 Sol r2 GA3). zip(두 판 줄)은 넘기지 않는다
  const 받은원래이름 = rec.download && typeof rec.download.name === 'string' && rec.download.name;
  const downloadName = 받은원래이름 && /\.mp4$/i.test(받은원래이름) ? 받은원래이름 : null;
  return { ok: true, run, rec, account, projectUrl, key: rec.key || '', titles: Array.isArray(rec.titles) ? rec.titles : [], downloadName };
}

/** 같은 Flow 카드를 가리킬 수 있는 형제 기록들 [run, rec] — 자기 run, 같은 key(비어 있지 않음), 같은 (계정, 첫 제목) */
function 형제기록들(res, run, account, key, titles) {
  const t0 = Array.isArray(titles) && titles.length ? String(titles[0]) : '';
  return Object.entries(res || {}).filter(([k, v]) => !k.startsWith('_') && v && typeof v === 'object'
    && (k === run || (key && v.key === key) || (t0 && v.account === account && Array.isArray(v.titles) && v.titles[0] === t0)));
}
const 정규식글 = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 형제 run들이 남긴 4K 접수 잠금(<run>_<판>_4k.submit.lock · 기록된 카드 id의 edit_<id>_4k.submit.lock) 이름들 */
function 형제접수잠금들(flow, 형제) {
  let names = [];
  try { names = fs.readdirSync(flow); } catch {}
  const hits = new Set();
  for (const [k, v] of 형제) {
    const re = new RegExp(`^${정규식글(k)}_[a-z]_4k\\.submit\\.lock$`);
    for (const n of names) if (re.test(n)) hits.add(n);
    const u = v && v.upscale4k;
    if (u && typeof u.editUuid === 'string' && names.includes(`edit_${u.editUuid}_4k.submit.lock`)) hits.add(`edit_${u.editUuid}_4k.submit.lock`);
  }
  return [...hits];
}

/** 4k 명령 인자 → [{ id, 판 }]. 「칸:판」이 하나라도 있으면 모두 그 꼴, 「칸 판」 둘이면 띠 · 넣기와 같은 문법, 아니면 칸마다 a판. 틀리면 던진다 */
function 사케대상파싱(편, 나머지) {
  const 인자 = (나머지 || []).map(String);
  if (!인자.length) throw new Error('4K로 받을 칸을 하나 이상 준다');
  let 대상;
  if (인자.some((a) => a.includes(':'))) {
    대상 = 인자.map((a) => {
      const 조각 = a.split(':');
      if (조각.length > 2) throw new Error(`칸[:판] 꼴이 아님: ${a}`);
      return { id: 조각[0], 판: 조각[1] || 'a' };
    });
  } else if (인자.length === 2 && /^[a-z]$/.test(인자[1])) {
    let 계획 = null;
    try { 계획 = 읽기(path.join(편, '영상칸', '계획.json')); } catch {}
    const 받음 = path.join(편, '영상칸', '받음');
    const 칸아님 = 계획 ? !Object.hasOwn(계획, 인자[1]) : true;
    const 판으로 = 칸아님 && (fs.existsSync(path.join(받음, `${인자[0]}_${인자[1]}.mp4`)) || !fs.existsSync(path.join(받음, `${인자[1]}_a.mp4`)));
    대상 = 판으로 ? [{ id: 인자[0], 판: 인자[1] }] : 인자.map((id) => ({ id, 판: 'a' }));
  } else {
    대상 = 인자.map((id) => ({ id, 판: 'a' }));
  }
  for (const { id, 판 } of 대상) {
    if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error(`칸 이름은 영문 · 숫자 · _ · -만: ${id}`);
    if (!/^[a-z]$/.test(판)) throw new Error(`판은 소문자 한 글자: ${id}:${판}`);
  }
  const 본 = new Set();
  return 대상.filter(({ id, 판 }) => (본.has(`${id}_${판}`) ? false : (본.add(`${id}_${판}`), true)));
}

/** 4K 업스케일을 그 계정으로 내도 되나 — 메일 · 바닥 · 구독 끝은 굽기(계정고르기스냅샷)와 같게 보고, 일일 상한(샷 수)과 지난 경고 이력은 보지 않는다.
 *  구독이 끝난 계정의 판은 끝나는 날 0시(서울)부터 4K로 올리지 않는다(올리기는 구운 계정으로만 된다 · 12-19).
 *  → { ok, 까닭, 못줌? }. 못줌은 구글이 그 계정에 4K를 내줄 수 없는 때(구독 끝 · 크레딧 모자람)이고, 나머지 까닭은 우리 기록이나 설정을 못 읽은 것이다 */
function 업스케일계정검사(계정, now, sRes, mRes, 값 = MAX_4K_COST) {
  if (!sRes || !sRes.ok) return { ok: false, 까닭: (sRes && sRes.오류) || '계정 상태를 못 읽음' };
  if (!계정들.includes(계정)) return { ok: false, 까닭: `모르는 Flow 계정: ${계정}` };
  if (제미나이역할.구독끝남(계정)) return { ok: false, 못줌: true, 까닭: `${계정} 구독 끝남(${제미나이역할.구독끝[계정]}부터) — 그 계정으로 구운 판은 4K로 올리지 않는다` };
  if (!Object.hasOwn(기본메일, 계정) && !(mRes && mRes.ok)) return { ok: false, 까닭: `${계정} ${(mRes && mRes.오류) || 'flow_메일.json을 못 읽음'}` };
  const m = 계정메일상세(계정, mRes && mRes.ok ? mRes.값 : {});
  if (!m.메일) return { ok: false, 까닭: m.까닭 };
  const a = (sRes.값 || {})[계정] || {};
  const 찼다 = a.크레딧때 && 다음다시참(계정, a.크레딧때) <= now;
  if (Number.isFinite(a.크레딧) && !찼다 && a.크레딧 - 값 < 바닥) return { ok: false, 못줌: true, 까닭: `${계정} 크레딧 ${a.크레딧} — 4K ${값}을 쓰면 바닥 ${바닥} 밑` };
  return { ok: true, 까닭: null };
}

/** 파일 첫 12바이트의 4~8번째가 「ftyp」(mp4 머리)인가. 다른 프로그램이 내내 쥐고 있어 모르면 null */
function mp4머리확인(파일) {
  try {
    return 쥐면다시(() => {
      const fd = fs.openSync(파일, 'r');
      try {
        const b = Buffer.alloc(12);
        return fs.readSync(fd, b, 0, 12, 0) >= 8 && b.toString('latin1', 4, 8) === 'ftyp';
      } finally { fs.closeSync(fd); }
    });
  } catch (e) { return 재시도오류.has(e.code) ? null : false; }
}

const 밑이름 = (p) => path.posix.basename(String(p || '').replace(/\\/g, '/'));

/** 받음/<id>_<판>_4k.mp4 캐시를 써도 되나 → { 상태: '없음' | '유효' | '못읽음' | '불량' | '오래됨', v?, 이유? }
 *  못읽음: 지금 못 여는 것이라 좋은지 나쁜지 모름. 불량: mp4 머리가 아니거나 4K 9:16(2160×3840)이 아님. 오래됨: 같은 이름으로 새로 구운 720p 판보다 옛 4K다(GA7 —
 *  720p가 4K보다 새로 쓰임 · 최신 굽기 기록이 4K보다 뒤 · 4K 기록의 원본 크기와 지금 720p 크기가 다름 · 4K가 이전 굽기 run의 결과임).
 *  옵션.res로 results.json을 넘길 수 있다(없으면 읽는다) */
function 캐시4k검사(편, id, 판, 옵션 = {}) {
  const 받음 = path.join(편, '영상칸', '받음');
  const 이름4k = `${id}_${판}_4k.mp4`;
  const dst4k = path.join(받음, 이름4k);
  const src720 = path.join(받음, `${id}_${판}.mp4`);
  if (!fs.existsSync(dst4k)) return { 상태: '없음' };
  const v = 영상정보(dst4k);
  const 머리 = mp4머리확인(dst4k);
  if (v.못잼 || 머리 === null) return { 상태: '못읽음', v, 이유: 못잰까닭 };
  if (!머리) return { 상태: '불량', v, 이유: 'mp4 머리(ftyp)가 아님' };
  if (!isValid4kDims(v.w, v.h)) return { 상태: '불량', v, 이유: `4K 9:16이 아님(${v.w}x${v.h})` };
  const st4k = fs.statSync(dst4k);
  // 720p를 옮기거나 지웠어도 장부 대조는 한다(GPT 6.2 Sol r2 GA9) — 파일 시각 · 크기 비교만 720p가 있을 때 한다
  const st720 = fs.existsSync(src720) ? fs.statSync(src720) : null;
  if (st720 && st720.mtimeMs > st4k.mtimeMs + 1000) return { 상태: '오래됨', v, 이유: '새로 구운 판이 기존 4K보다 최신임' };
  const res = 옵션.res || 결과(편);
  const 찾음 = 판기록고르기(res, id, 판);
  if (찾음) {
    const [run, rec] = 찾음;
    if (rec.submittedMs && Number(rec.submittedMs) > st4k.mtimeMs + 1000) return { 상태: '오래됨', v, 이유: '최신 굽기 기록이 기존 4K보다 최신임' };
    const u = rec.upscale4k;
    if (u && typeof u === 'object') {
      if (st720 && u.sourceSize != null && Number.isFinite(Number(u.sourceSize)) && st720.size !== Number(u.sourceSize)) {
        return { 상태: '오래됨', v, 이유: '원본 판 파일 크기가 4K 기록과 다름' };
      }
      if (st720 && u.sourceMtimeMs != null && Number.isFinite(Number(u.sourceMtimeMs)) && Math.abs(st720.mtimeMs - Number(u.sourceMtimeMs)) > 1000) {
        return { 상태: '오래됨', v, 이유: '원본 판 파일 수정 시각이 4K 기록과 다름' };
      }
    } else {
      const 이전 = Object.entries(res || {}).some(([k, x]) => k !== run && !k.startsWith('_') && x && typeof x === 'object'
        && x.upscale4k && typeof x.upscale4k === 'object' && 밑이름(x.upscale4k.dest) === 이름4k);
      if (이전) return { 상태: '오래됨', v, 이유: '기존 4K가 이전 굽기 판의 결과임' };
    }
  }
  return { 상태: '유효', v };
}

/** 캐시가 못 쓰는 것일 때 알리는 글 */
function 캐시거절글(id, 판, 캐시) {
  const 이름4k = `${id}_${판}_4k.mp4`;
  if (캐시.상태 === '못읽음') return `✗ ${이름4k}를 지금은 못 읽음(${캐시.이유}) — 지우지 말고 조금 뒤 그대로 다시 부른다`;
  if (캐시.상태 === '불량') return `✗ ${이름4k}가 있지만 ${캐시.이유} — 4K로 치지 않음. 파일을 확인하고 지운 뒤 다시 받는다(긴급히 720p 원본만 넣으려면 넣기 --원본)`;
  return `✗ ${이름4k}는 옛 4K임 — ${캐시.이유}. 옛 4K를 지우거나 옮긴 뒤 다시 받는다(새 판을 4K로 업스케일, 긴급히 720p 원본만 넣으려면 넣기 --원본)`;
}

/** 판들을 차례로(하나씩) 4K로 받는다. 유효한 4K 캐시는 다시 받지 않고, 어느 판이든 실패하면 남은 판(유료)을 부르지 않고 바로 멈추며(GA9),
 *  「비정상적인 활동」이 뜨면 이 편의 ego 세션을 재부팅하고 이번 묶음을 멈춘다(유료 누름이 겹치지 않게 다시 누르지 않음) → { ok, 실패, 경고중단, 서버로, 받음, 계정 }(뒤의 셋은 마지막 판의 것).
 *  서버로: 구글에서 이 장면의 4K를 얻을 수 없는 것이 확실한 까닭(실행기가 google을 단 멈춤 · 누른 뒤 말없이 끊긴 실행 · 구독 끝 · 크레딧 모자람) — 넣기가 이때만 우리 서버로 넘어간다.
 *  그 밖(판 · 기록 · 파일이 잘못됨, 다른 실행이 받는 중, 브라우저 · 로그인 · 잠금 · 화면 탓에 눌러 보지 못함, 온 파일을 저장 못 함)은 null — 구글이 되는 날 서버 몫을 쓰지 않게 멈추고 다시 부르게 한다
 *  받음: 온전히 받아 장부에 적었는가(받은 뒤에 경고가 떠도 참이다).
 *  계정이 오늘 막힌 것은 up4k.mjs만 적고 여기서는 읽기만 한다. 옵션.막힘보기는 계정 크레딧 잠금을 얻은 뒤에 그 기록을 한 번 더 보게 하고,
 *  옵션.원본지문은 손질할 수 있는지 살펴본 원본의 지문이다 — 누르기 앞에 원본이 그것과 다르면 누르지 않는다(둘 다 넣기만 준다) */
function 사케실행(편, 대상들, 옵션 = {}) {
  let 브라우저엶 = false;
  let 실패 = 0;
  let 경고중단 = false;
  let 서버로 = null;
  let 받음 = false;
  let 계정 = null;
  const 받음칸 = path.join(편, '영상칸', '받음');
  let holder;
  try { holder = 공간잡기(편); } catch (e) { console.error(`  ✗ ${e.message}`); return { ok: false, 실패: 1, 경고중단: false, 서버로, 받음, 계정 }; }
  try {
    for (const { id, 판 } of 대상들) {
      받음 = false;
      const 이름4k = `${id}_${판}_4k.mp4`;
      const dst4k = path.join(받음칸, 이름4k);
      const 캐시 = 캐시4k검사(편, id, 판);
      if (캐시.상태 === '유효') { console.log(`이미 4K 있음 ${이름4k} (${캐시.v.w}x${캐시.v.h}) — 캐시 씀(0크레딧)`); continue; }
      if (캐시.상태 !== '없음') { console.error(`  ${캐시거절글(id, 판, 캐시)}`); 실패 += 1; break; }
      const src720 = path.join(받음칸, `${id}_${판}.mp4`);
      if (!fs.existsSync(src720)) { console.error(`  ✗ 받은 판이 없음: ${src720}`); 실패 += 1; break; }
      // 가로(16:9) 판의 4K는 받은 파일 대조(2160×3840)가 세로 전용이라 50크레딧을 누르기 전에 멈춘다(12-15)
      { const v = 영상정보(src720);
        if (v.못잼) { console.error(`  ✗ ${id}_${판}.mp4를 지금은 못 읽어(${못잰까닭}) 4K를 누르지 않음 — 조금 뒤 그대로 다시 부른다`); 실패 += 1; break; }
        if (v.ok && Math.abs(v.w / v.h - 9 / 16) > 0.01) { console.error(`  ✗ ${id}_${판}.mp4는 ${v.w}x${v.h} 가로 판이라 4K로 받지 않는다 — 720p 받음 판을 그대로 쓴다`); 실패 += 1; break; } }
      const 찾음 = 판기록찾기(결과(편), id, 판, { stepsPath: path.join(편, '영상칸', 'flow', 'steps.jsonl'), 고정계정: 옵션.고정계정 });
      if (!찾음.ok) { console.error(`  ✗ ${찾음.오류}`); 실패 += 1; break; }
      계정 = 찾음.account;
      // 이미 업스케일한 판(기록 또는 옛 판 이름 접수 잠금)은 Flow가 「4K 업스케일링됨」으로 무료 다시 받기를 줄 수 있어 바닥 검사를 0크레딧으로 본다(GA10).
      // 같은 key · 같은 (계정, 첫 제목)인 형제 판이 같은 카드를 이미 업스케일했어도 같다(GPT 6.2 Sol r2 GA11).
      // Flow가 값을 요구하면 up4k.mjs가 메뉴의 값으로 바닥을 다시 보고 누르기 전에 멈춘다
      const flow칸 = path.join(편, '영상칸', 'flow');
      const 접수잠금 = path.join(flow칸, `${찾음.run}_${판}_4k.submit.lock`);
      const 형제 = 형제기록들(결과(편), 찾음.run, 찾음.account, 찾음.key, 찾음.titles);
      const 무료다시 = Boolean(찾음.rec && 찾음.rec.upscale4k) || fs.existsSync(접수잠금)
        || 형제.some(([, v]) => v.upscale4k && typeof v.upscale4k === 'object') || 형제접수잠금들(flow칸, 형제).length > 0;
      const 값 = 무료다시 ? 0 : MAX_4K_COST;
      const 검사 = 업스케일계정검사(찾음.account, Date.now(), 상태읽기상세(), 메일맵읽기(), 값);
      if (!검사.ok) { console.error(`  ✗ ${id}_${판} 4K 업스케일을 내지 않음 — ${검사.까닭}`); 실패 += 1; 서버로 = 검사.못줌 ? 검사.까닭 : null; break; }
      console.log(`${id}_${판} → 4K 업스케일(${찾음.account} · ${무료다시 ? '이미 업스케일한 판 — 무료 다시 받기 확인' : `${MAX_4K_COST}크레딧`})`);
      const r = 돌리기('up4k.mjs', {
        편, round: `4k-${id}_${판}-${시각()}`, id, 판, run: 찾음.run, key: 찾음.key, titles: 찾음.titles,
        account: 찾음.account, projectUrl: 찾음.projectUrl, destPath: 슬래시(dst4k), cost: MAX_4K_COST, downloadName: 찾음.downloadName,
        막힘기록: 슬래시(상태기록파일()), 막힘보기: Boolean(옵션.막힘보기), 원본지문: 옵션.원본지문 || null,
      });
      // 라운드 잠금 중복 · 이미 있는 4K면 up4k가 작업 공간을 열지 않았다 — 그때는 같은 편 공간을 쓰는 다른 실행을 닫지 않는다(GA5)
      const 중복 = r.줄.some((s) => s.step === '중복 — 그만둠');
      const 이미있음 = r.줄.some((s) => /^4K 이미 있음 /.test(s.step || ''));
      const 공간엶 = r.줄.some((s) => s.step === '작업 공간 엶' || s.step === '프로젝트' || /^4K (메뉴|누름|받음)/.test(s.step || ''));
      if (공간엶 || (r.status !== 0 && !중복 && !이미있음)) 브라우저엶 = true;
      const v = fs.existsSync(dst4k) ? 영상정보(dst4k) : null;
      const 오류줄 = r.줄.find((s) => s.step === '오류');
      const 비정상 = 비정상줄(r.줄);
      const 온전 = Boolean(v) && mp4머리확인(dst4k) && isValid4kDims(v.w, v.h);
      받음 = r.status === 0 && !오류줄 && !중복 && 온전;
      const 못적음 = r.줄.some((s) => /^4K 계정 기록 못 적음 /.test(s.step || '') && s.result); // 결과를 못 적어 앞에 적은 누름만 남았다
      const 끊음 = !오류줄 && r.탓 === 'ETIMEDOUT'; // 부모가 20분에 끊었다. ego 안의 실행은 남아 마저 끝낼 수 있어, 「4K 누름」 줄이 없어도 눌렀는지 모른다
      const 까닭 = String((오류줄 && 오류줄.e) || (끊음 ? '20분 안에 안 끝나 끊음' : r.탓 ? `ego-browser를 못 돌림 ${r.탓}` : `실행기가 ${r.status}로 끝남`)).replace(/^(Error: )?(멈춤 — )?/, '').slice(0, 200);
      const 누름 = r.줄.some((s) => /^4K 누름 /.test(s.step || ''));
      // 잔액 · 경고 · 마지막 사용만 남기고 오늘 샷 수는 늘리지 않는다
      상태적기(찾음.account, r.줄, Date.now(), { 샷: 0 });
      if (못적음) console.error(`  ✗ ${찾음.account}의 오늘 4K를 계정 기록에 못 적음 — ${받음 ? '받은 4K는 그대로 쓴다. ' : ''}오늘은 넣기가 이 계정에서 새로 누르지 않는다`);
      // 받음 폴더에 파일이 남았으면(받은 4K든 못 쓸 것이든) 서버로 넘길 일이 아니다. up4k.mjs는 4K가 아닌 파일을 그 자리에 놓지 않는다
      if (!받음 && !중복 && !v && (오류줄 ? 오류줄.google : 누름)) 서버로 = 까닭;
      if (비정상) {
        경고중단 = true;
        console.log(`  ✗ ${id}_${판} ${찾음.account} 「비정상적인 활동」 — 해당 Flow ego 세션 재부팅 후 이번 4K 묶음을 멈춤`);
        const 재부팅 = 세션재부팅(편, holder);
        if (재부팅.상태 === '재부팅됨') 브라우저엶 = false; // 이미 닫았으면 끝에서 또 닫지 않는다
        else if (재부팅.상태 === '실패') console.error(`  ✗ 해당 Flow ego 세션 재부팅 실패(${재부팅.이유}) — 작업 공간 상태를 확인한 뒤 다시 실행한다`);
        break;
      }
      if (!받음) {
        const 다시 = 누름 ? '4K는 왔는데 저장하지 못함. 까닭을 풀고 다시 부르면 값 없이 다시 받는다' : 끊음 ? '눌렀는지 모름. 조금 뒤 다시 부르면 그사이 온 4K를 쓴다' : '구글을 눌러 보지 못함. 조금 뒤 다시 부르고, 또 같은 까닭이면 넣기 --서버로 부른다';
        console.error(온전 && !중복 ? `  ✗ ${이름4k}는 받았지만 끝내지 못함 — ${까닭}`
          : `  ✗ ${이름4k}를 못 받음${중복 ? '(같은 라운드가 이미 도는 중 — 그만둠)' : !서버로 && !v ? `(${까닭} — ${다시})` : ''}${v && !온전 ? `(받은 파일${v.못잼 ? '을 지금은 못 읽음' : ` ${v.w}x${v.h} — 4K로 치지 않음`})` : ''}`);
        실패 += 1;
        break;
      }
      if (못적음) { 실패 += 1; break; } // 받은 4K는 두고, 다음 판(유료)으로 넘어가지 않는다
      console.log(`  4K 받음 ${이름4k} (${v.w}x${v.h})`);
    }
  } finally {
    공간놓기(편, holder, 브라우저엶);
  }
  return { ok: 실패 === 0 && !경고중단, 실패, 경고중단, 서버로, 받음, 계정 };
}

/* ── 손질해 넣기(12-23 유호님 「넣어 줘」) ── 만드는 일은 tools/고화질손질.py가 한다: 구글 4K를 원본 720p의 색과 얼굴에 맞추거나(받음/<칸>_<판>_손질.mp4),
 * 우리 비공개 서버(ZeroGPU)에서 키워 맞춘다(받음/<칸>_<판>_서버.mp4). 둘 다 1080×1920이고 장 수 · 빠르기 · 소리는 원본과 같다. 재료가 같으면 다시 만들지 않는다. */
const 맞는판없음 = 5; // 고화질손질.py 종료 코드 — --있던것만으로 불렀는데 지금 원본으로 만든 판이 없다
const 지금못함 = 6; // 고화질손질.py 종료 코드 — 이 PC의 지금 형편(메모리나 디스크가 모자람, 다른 프로그램이 파일을 쥠, 도구가 뜨지 못함) 탓이라 파일도 구글도 잘못이 없다. 다른 길을 권하지 않고 다시 부르게 한다
const 다시부를말 = '조금 뒤 그대로 다시 부르고, 또 같은 까닭이면 그것부터 푼다';

/** 고화질손질.py의 지문과 같은 셈(sha256 앞 16자리). 못 읽으면 null */
function 파일지문(p) {
  try { return 쥐면다시(() => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').slice(0, 16)); } catch { return null; }
}

/** 고화질손질.py를 부른다 → { ok: true, 지문(원본의 것), … } 또는 { ok: false, 코드, 까닭 }. 답을 못 준 것은 도구가 돌지 못했거나 도는 사이 죽은 것이라 지금못함이다.
 *  시험은 SYNK_FLOW_POLISH로 가짜 도구(.cjs)를 준다 */
function 손질돌리기(인자들) {
  const 도구 = process.env.SYNK_FLOW_POLISH || path.join(__dirname, '고화질손질.py');
  const [실행, ...앞] = /\.py$/i.test(도구) ? [process.env.SYNK_PYTHON || 'python', '-X', 'utf8', 도구] : [process.execPath, 도구];
  const r = spawnSync(실행, [...앞, ...인자들, '--json'], { encoding: 'utf8', windowsHide: true, timeout: 45 * 60_000, maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  const 줄 = String(r.stdout || '').split(/\r?\n/).reverse().find((l) => l.startsWith('{'));
  try {
    const o = JSON.parse(줄);
    if (o.ok === false || (o.ok === true && r.status === 0)) return o;
  } catch {}
  const 까닭 = (r.error && r.error.message) || String(r.stderr || '').trim().split(/\r?\n/).pop() || `답이 없음(종료 ${r.status})`;
  return { ok: false, 코드: 지금못함, 까닭: 까닭.slice(0, 300) };
}

/** 원본 720p에 맞춘 판을 만들어 vid에 넣는다. 길: 「손질」(구글 4K) · 「서버」. 못 만들면 넣지 않고 1, 옵션.있던것만인데 맞는 판이 없으면 맞는판없음 */
function 맞춰넣기(편, id, 판, 길, 옵션, 복사, 상대) {
  const 받음 = path.join(편, '영상칸', '받음');
  const src720 = path.join(받음, `${id}_${판}.mp4`);
  const out = path.join(받음, `${id}_${판}_${길}.mp4`);
  const 서버 = 길 === '서버';
  if (!fs.existsSync(src720)) { console.error(`✗ 받은 판이 없음: ${src720}${서버 ? '' : ' — 색과 얼굴을 맞출 원본이 없어 넣지 않음(받은 4K를 그대로 넣으려면 --손질없이)'}`); return 1; }
  if (!옵션.있던것만) console.log(`  ${id}_${판} ${서버 ? '우리 서버에서 키우는 중(4초 장면에 5분쯤)' : '구글 4K를 원본 색과 얼굴에 맞추는 중(1~2분)'}`);
  const r = 손질돌리기(서버
    ? ['서버', src720, out, '--메모', `${path.basename(편)} ${id}_${판}`, ...(옵션.구간 ? ['--구간', 옵션.구간] : []), ...(옵션.있던것만 ? ['--있던것만'] : [])]
    : ['구글', src720, path.join(받음, `${id}_${판}_4k.mp4`), out]);
  if (!r.ok && 옵션.있던것만 && r.코드 === 맞는판없음) return 맞는판없음;
  const v = r.ok && fs.existsSync(out) ? 영상정보(out) : null;
  if (r.코드 === 지금못함 || (v && v.못잼)) {
    console.error(`✗ ${id}_${판}를 지금은 못 넣음 — ${v ? `나온 파일을 못 읽음(${못잰까닭})` : r.까닭}\n  받아 두거나 키워 둔 것은 그대로 있다. ${다시부를말}`);
    return 1;
  }
  if (!v || v.w !== 1080 || v.h !== 1920) {
    const 까닭 = r.ok ? `나온 파일이 1080x1920이 아님(${v ? `${v.w}x${v.h}` : '없음'})` : r.까닭;
    console.error(`✗ ${id}_${판}를 ${서버 ? '우리 서버에서 못 키움' : '원본에 못 맞춤'} — ${까닭}`);
    if (r.코드 === 3) console.error('  편집이 쓰는 장만 --구간 처음-끝으로 주면 몫이 덜 든다. 몫은 하루가 지나면 다시 찬다');
    console.error(`  넣지 않음(${서버 ? '' : '우리 서버에서 키우려면 --서버, 4K가 이 판의 것이 맞는데 손질만 안 되면 --손질없이로 그대로, '}긴급히 720p 원본만 넣으려면 --원본)`);
    return 1;
  }
  if (r.지문 !== 파일지문(src720)) { console.error(`✗ ${id}_${판}를 넣지 않음 — 손질하는 사이 원본이 바뀜. 다시 부르면 새 원본으로 만든다`); return 1; }
  복사(out);
  const 구간 = Array.isArray(r.구간) && Number.isFinite(r.장) && (r.구간[0] > 0 || r.구간[1] < r.장 - 1) ? ` · ${r.구간[0]}~${r.구간[1]}장만 키움` : '';
  const 셈 = r.재사용 ? ' · 있던 판' : 서버 ? (Number.isFinite(r.남은초) ? ` · 오늘 남은 서버 몫 ${Math.round(r.남은초)}초` : '')
    : ` · 얼굴에 지어낸 결 ${r.얼굴금전} → ${r.얼굴금뒤}${r.채운장 ? ` · 4K에 없는 ${r.채운장}장은 원본을 키움` : ''}`;
  console.log(`넣음 ${상대} ← ${path.basename(out)} (${v.w}x${v.h} · ${서버 ? '우리 서버에서 키움' : '구글 4K 손질'}${구간}${셈})`);
  return 0;
}

/** 그 계정이 오늘(KST) 구글 4K에서 막혔으면 { 때, 까닭 }, 아니면 null. 기록을 못 읽으면 null — 업스케일계정검사가 같은 까닭으로 누르기 전에 멈춘다 */
function 오늘4k막힘(계정, now = Date.now()) {
  const mRes = 메일맵읽기();
  const 메일 = Object.hasOwn(기본메일, 계정) ? 기본메일[계정] : (mRes.ok ? 계정메일상세(계정, mRes.값).메일 : null);
  const 글 = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '');
  try { const 기록 = 상태기록파일(); return blockedToday([글(기록), 글(sideLog(기록, 계정))], 계정, 메일해시(메일), { now }); } catch { return null; }
}

/** 넣기 — 기본은 구글 4K(유효한 캐시면 그것, 없으면 업스케일)를 원본 색과 얼굴에 맞춘 판, 구글이 안 주면 우리 서버에서 키운 판.
 *  --서버 · --손질없이 · --원본(--720p)은 그 길만. 둘 다 안 되거나 캐시가 불량 · 옛 4K면 720p로 바꾸지 않고 1 */
function 넣기(편, id, 판, 옵션 = {}) {
  const 받음 = path.join(편, '영상칸', '받음');
  const src720 = path.join(받음, `${id}_${판}.mp4`);
  const dst4k = path.join(받음, `${id}_${판}_4k.mp4`);
  const dst = path.join(편, 'remotion', 'public', 'vid', `${id}.mp4`);
  const 상대 = path.relative(편, dst).split(path.sep).join('/');
  const 복사 = (from) => { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(from, dst); };
  if (옵션.원본) {
    if (!fs.existsSync(src720)) { console.error(`받은 판이 없음: ${src720}`); return 1; }
    const v = 영상정보(src720);
    if (v.못잼) { console.error(`✗ ${id}_${판}.mp4를 지금은 못 읽음(${못잰까닭}) — ${다시부를말}`); return 1; }
    if (!(v.w > 0 && v.h > 0) || Math.abs(v.w / v.h - 9 / 16) > 0.01) { console.error(`9:16 영상이 아님(${v.w}x${v.h})`); return 1; }
    복사(src720);
    console.log(`넣음 ${상대} ← ${id}_${판}.mp4 (${v.w}x${v.h} · 720p 원본)`);
    return 0;
  }
  const 맞춰 = (길, 더 = {}) => 맞춰넣기(편, id, 판, 길, { ...옵션, ...더 }, 복사, 상대);
  const 받은4k = (v, 말) => {
    if (!옵션.손질없이) return 맞춰('손질');
    복사(dst4k);
    console.log(`넣음 ${상대} ← ${id}_${판}_4k.mp4 (${v.w}x${v.h} · ${말} · 손질 없이)`);
    return 0;
  };
  const 서버로 = (까닭) => { console.log(`  구글 4K 대신 우리 서버로 — ${까닭}`); return 맞춰('서버'); };
  if (옵션.서버) return 서버로('--서버로 부름');
  const 캐시 = 캐시4k검사(편, id, 판);
  if (캐시.상태 === '유효') return 받은4k(캐시.v, '4K 캐시');
  if (캐시.상태 !== '없음') { console.error(캐시거절글(id, 판, 캐시)); return 1; }
  if (!fs.existsSync(src720)) { console.error(`받은 판이 없음: ${src720}`); return 1; }
  const 찾음 = 판기록찾기(결과(편), id, 판, { stepsPath: path.join(편, '영상칸', 'flow', 'steps.jsonl'), 고정계정: 옵션.계정 });
  if (!찾음.ok) { console.error(`✗ ${찾음.오류}(구글을 거치지 않고 우리 서버에서 키우려면 --서버)`); return 1; }
  // 앞서 서버에서 키워 둔 판이 지금 원본의 것이면 구글을 다시 누르지 않고 그것을 쓴다
  if (!옵션.손질없이 && fs.existsSync(path.join(받음, `${id}_${판}_서버.mp4`))) {
    const 있던 = 맞춰('서버', { 있던것만: true });
    if (있던 !== 맞는판없음) return 있던;
  }
  // 오늘 막힌 계정은 손질을 하든 안 하든 다시 누르지 않는다. 막힘을 무시하고 구글을 다시 해 보는 길은 사람이 부르는 4k 명령뿐이다
  const 막힘 = 오늘4k막힘(찾음.account);
  if (막힘) {
    const 때 = new Date(막힘.때).toLocaleTimeString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 5);
    const 글 = `${찾음.account}의 구글 4K가 오늘 ${때}에 막혀 다시 누르지 않음(${막힘.까닭})`;
    if (!옵션.손질없이) return 서버로(글);
    console.error(`✗ ${글} — 받아 둔 4K가 없어 넣지 않음(우리 서버에서 키우려면 --서버, 구글을 다시 해 보려면 4k 명령)`);
    return 1;
  }
  // 원본이 깨졌거나 우리가 못 다루는 꼴이면 맞춘 판을 만들 수 없으니, 구글 값을 치르기 전에 멈춘다
  let 원본지문 = null;
  if (!옵션.손질없이) {
    const 봄 = 손질돌리기(['원본', src720]);
    원본지문 = 봄.지문;
    if (봄.코드 === 지금못함) { console.error(`✗ ${id}_${판} 원본을 지금은 못 살펴봐 구글도 서버도 부르지 않음 — ${봄.까닭}\n  ${다시부를말}`); return 1; }
    if (!봄.ok) { console.error(`✗ ${id}_${판} 원본을 쓸 수 없어 구글도 서버도 부르지 않음 — ${봄.까닭}(긴급히 그대로 넣으려면 --원본)`); return 1; }
  }
  const r = 사케실행(편, [{ id, 판 }], { 고정계정: 옵션.계정, 막힘보기: true, 원본지문 });
  // 구글을 다녀온 뒤에는 까닭보다 받음 폴더의 4K를 먼저 본다. 값을 치르고 받은 4K는 그 뒤에 경고가 떴어도 쓰고, 못 쓸 파일이 남았으면 서버로 넘어가지 않는다
  const 뒤 = 캐시4k검사(편, id, 판);
  // 앞서 끊긴 실행이 그사이 받아 장부에 적은 4K도 받은 것이다. 부르기 전부터 있던 기록은 옛 4K의 것이니, 위에서 읽어 둔 것과 다르게 새로 적힌 것만 친다
  const [, 지금] = 판기록고르기(결과(편), id, 판) || [];
  const u = 지금 && 지금.upscale4k;
  const 적음 = 뒤.상태 === '유효' && Boolean(u) && JSON.stringify(u) !== JSON.stringify(찾음.rec.upscale4k) && 밑이름(u.dest) === path.basename(dst4k) && Number(u.size) === fs.statSync(dst4k).size;
  if (뒤.상태 === '유효' && (r.ok || r.받음 || 적음)) return 받은4k(뒤.v, '4K');
  if (뒤.상태 === '유효') { console.error('✗ 4K는 받아 두었지만 장부(results.json)에 못 적어 멈춤 — 다시 부르면 받아 둔 4K를 쓴다'); return 1; }
  if (뒤.상태 === '없음' && r.서버로 && !옵션.손질없이) return 서버로(r.서버로);
  if (뒤.상태 !== '유효' && 뒤.상태 !== '없음') console.error(캐시거절글(id, 판, 뒤));
  if (뒤.상태 === '못읽음') return 1; // 값을 치르고 받은 4K가 그대로 있으니 다른 길을 권하지 않는다
  console.error('✗ 4K 업스케일 실패로 넣기를 멈춤(우리 서버에서 키우려면 --서버, 긴급히 720p 원본만 넣으려면 --원본)');
  return 1;
}

module.exports = {
  점검, jpg크기, 계정고르기, 다음다시참, 계정메일, 메일해시, 상태읽기상세, 상태적기,
  판기록찾기, 사케대상파싱, 업스케일계정검사, pick4kMenuItem, isValid4kDims, hasUpscaleErrorText,
  캐시4k검사, matchesExpected4kDownloadName, mp4머리확인,
  미과금확정, 제출흔적있음, 세션재부팅, 공간잡기, 공간놓기,
};
if (require.main === module) process.exit(main(process.argv.slice(2)));
