#!/usr/bin/env node
'use strict';
/* 실사 학습 환류(2026-12-07 유호님 확정 — 「작업의 시행착오를 학습해서 다음에 공모전이든 지금 만드는 이 양산형 콘텐츠든 전부 잘 학습해서
 * 최종적으로 우리 PULSE 광고제작에 유의미한 퀄리티 증가가 자동으로 되었으면 좋겠어」).
 *
 * 실사 · 아이돌 · 광고 편(LAB_오팔린* · PULSE_* · 준비.json 「형식」 오팔린실사 또는 「실사」 true · 납품_매니페스트.json이나 게시/입모양검사.json이 있는 편)의
 * 기계 기록을 모아, 다음 공모전 · PULSE 광고 · OPALIN 편이 시작할 때 바로 읽을 한 장(docs/마케팅/제작양식/PULSE_실사학습.json)을 만든다.
 * 순수 Node.js — 네트워크 · AI 없이 같은 입력이면 같은 결과다(갱신시각만 다르고, 내용이 같으면 앞 파일의 갱신시각을 그대로 둔다).
 *
 *   node tools/실사학습환류.js 수집 [--폴더 <docs/마케팅>] [--성과 <게시성과.jsonl>] [--만족사례 <장부.md>] [--흠갈래 <흠갈래.json>] [--출력 <PULSE_실사학습.json>] [--덮어쓰기] [--json]
 *   node tools/실사학습환류.js 요약 [--파일 <PULSE_실사학습.json>] [--json]
 *   node tools/실사학습환류.js 본보기후보 [--폴더 <docs/마케팅>] [--성과 <게시성과.jsonl>] [--json]
 * 하위 명령마다 받는 선택만 받는다(「수집 --파일」 · 「요약 --출력」은 바로 멈춘다). 기본 뿌리는 공용 작업본(tools/lib/공용작업본.js — 영상기준.js와 같은
 * 기록 · 출력 자리)이라 워크트리에서 돌려도 같은 파일을 본다. --폴더가 없거나 못 읽으면 빈 결과로 덮어쓰지 않고 멈추고, --출력이 읽는 파일
 * (성과 장부 · 만족 사례 · 흠갈래 · 편 기록)과 같은 파일이면 쓰지 않고 멈춘다(12-07 교차 검수 GB3 · GB6 · GB7 · B4).
 *
 * 읽는 것(편마다, 없으면 건너뜀): ① 입모양 검사 기록 — 게시/입모양.json · 게시/입모양검사.json · <편>/(게시/)*_입모양/입모양.json(tools/lib/실사기록.js,
 *   걸림 · 확인 · 무음입 · 밀림) ② 게시/검사이력.jsonl(검사 걸림 규칙 — 등급 고칠 것 · 걸림 · 확인)
 *   ③ 게시/최종확인_이력.jsonl · 게시/최종확인.json(흠 갈래) ④ 게시/미디어지문.json(길이 · 컷 간격 · 첫 1초 차이 · 분당 밀도 · 무음 비율 · 첫 3초 소리)
 *   ⑤ 납품_매니페스트.json(AE 마감 레일 — cacheGuard · readyForReview · 경고 수 · 렌더 크기, 편 폴더 세 단계 안)
 *   ⑥ docs/_ops/게시성과.jsonl 72시간 판정(tools/lib/성과지문연결.js 과적합 방어 — 지문이 이어진 고유 편 30편 미만이면 「가설단계」, 규칙을 자동으로 바꾸지 않는다.
 *      조회만 있고 지문이 없는 편은 성과표본수에만 들고 지문표본수 · 좋음 후보에는 들지 않는다)
 *   그리고 만족 사례 장부의 실사 · PULSE · OPALIN 사례 제목과 흠갈래.json의 실사 핵심 흠(#26 · #32 · #51 · 사람 묶음 G04~G06).
 * 공개 저장소에 올라가는 파일이라 개인 절대경로 · 비밀값 꼴을 지우고, 편은 폴더 이름(논리 라벨)으로만, 공모전 사례 제목은 감춘다
 * (머리글뿐 아니라 그 사례 본문에 공모 · 출품 · 제출 전 · 수상 · 대회가 있어도). 공모전 · 비공개 편(이름이 공모식에 맞거나 준비.json 「비공개」 true ·
 * 「공모전」)은 폴더 이름 대신 「공모전편-<sha256 앞 6자리>」 익명 이름으로만 적는다(12-07 2차 교차 검수 GC4 · CC10).
 *
 * 12-07 2차 교차 검수(GC2~GC17 · CC5 · CC6 · CC10 · GA7~GA9) — 편의 후보 기록 파일은 읽기 전에 보호 목록에 넣고(없거나 깨져도 --출력으로 못 덮는다),
 * 기존 출력 파일은 학습 결과물(스키마 synk-pulse-real-learning/v1 · 옛 판 1 모양)이나 빈 파일일 때만 덮어쓴다. 기본 입력을 바꾸면 --출력을 함께 줘야 하고,
 * 성과 장부 · 만족 사례 · 흠갈래가 없거나 못 읽으면 빈 목록이 아니라 오류로 멈춘다. 시행착오상위는 실제로 관측된(1편 이상) 것만, 26초 상한은
 * LAB 몽골어 오팔린 학습 편에만(PULSE 광고 · 공모전 30초 납품본 제외) 적용한다.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const 성과 = require('./lib/성과지문연결.js');
const 실사기록 = require('./lib/실사기록.js');
const { 공용작업본 } = require('./lib/공용작업본.js');
const 학습상태 = require('./lib/실사학습상태.js');
const { OS잠금 } = require('./lib/OS잠금.js');

// 기본 뿌리 — 공용 작업본(영상기준.js가 PULSE_실사학습.json을 읽는 자리와 같게, 12-07 GB6). 못 찾으면 이 저장소.
const 뿌리 = (() => { const 여기 = path.resolve(__dirname, '..'); try { return 공용작업본(여기) || 여기; } catch { return 여기; } })();
const 모듈뿌리 = 뿌리;
const 기본 = Object.freeze({
  폴더: 'docs/마케팅',
  성과: 'docs/_ops/게시성과.jsonl',
  출력: 'docs/마케팅/제작양식/PULSE_실사학습.json',
  만족사례: 'docs/마케팅/제작양식/만족사례_장부.md',
  흠갈래: 'docs/마케팅/제작양식/흠갈래.json',
});
const 최소표본 = 성과.최소표본; // 30
const 스키마 = 'synk-pulse-real-learning/v1';
const 권장상한초 = 26;
const 포맷들 = Object.freeze(['한단어억양', '현지어인사', '교과서vs진짜POV', '귀테스트', 'K팝드라마속뜻']);
const 실사흠번호 = Object.freeze([26, 32, 51]);
const 실사흠묶음 = Object.freeze(['G04', 'G05', 'G06']);
const 사례식 = /PULSE|OPALIN|오팔린|실사|아이돌|뮤직/i;
const 공모식 = /공모|출품|제출\s*전|수상|대회/;
const 검사등급 = Object.freeze(['고칠 것', '걸림', '확인']);
const 본보기상한 = Object.freeze({ 전체: 20, 좋음: 12, 나쁨: 8 });

// 시행착오 열쇠 → 예방 규칙(다음 편 시작 때 그대로 지킬 한 줄)
const 예방 = Object.freeze({
  '입모양-밀림': '말 컷은 굽기 전에 목소리를 먼저 확정하고, 받은 뒤 tools/입모양검사.py --종류 말 --밖 게시/video_입모양으로 밀림(0.12초 넘음)을 재 남긴다',
  '입모양-굳음': '입이 굳은 컷은 말 컷에서 빼거나 얼굴 가까운 판으로 다시 굽는다 — 노래 · 말 컷은 입이 크게 보이는 앵글로 짠다',
  '입모양-무음입': '목소리가 없는 구간에서 입이 움직이면 그 구간은 입 닫힘으로 다시 굽거나 컷을 바꾼다',
  '입모양-걸림': '입모양 걸림이 남은 판은 내지 않는다 — 걸린 컷만 다시 굽고 같은 검사로 0을 확인한다',
  '첫3초-무음': '첫 3초 안에 소리 사건(효과음 · 첫 말) 하나를 둔다 — 무음으로 열면 넘겨진다',
  '무음-과다': '무음 구간을 25% 밑으로 — 빈 구간에는 숨 · 공간음 · 짧은 효과음을 깐다',
  '길이-26초초과': `LAB 몽골어 오팔린 학습 숏폼은 ${권장상한초}초 이하로 — 한 단어 · 한 억양에 집중하고 반복 컷을 줄인다(PULSE 광고 · 공모전 30초 납품본에는 적용하지 않는다)`,
  '컷-늘어짐': '컷 간격 중앙이 3.5초를 넘지 않게 — 같은 그림이 길면 앵글 · 크기를 바꾼다',
  '첫1초-정지': '첫 1초에 움직임을 — 정지 화면으로 열지 않는다',
  'AE-경고': 'AE 마감 레일(tools/vfx/마감레일.mjs) 경고가 0일 때만 검토로 넘긴다',
  'AE-캐시가드': 'AE 렌더 전에 캐시 가드를 통과시킨다(디스크 캐시 정리 · 경로 확인) — cacheGuard.status ok가 아니면 다시 돌린다',
  'AE-검토준비안됨': '납품 매니페스트 readyForReview가 false면 보내지 않는다 — 렌더 크기 · 경고 · 캐시를 먼저 고친다',
});

const 수 = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const 둘째 = (x) => (x === null ? null : Math.round(x * 100) / 100);
function 중앙값(xs) {
  const v = xs.filter((x) => 수(x) !== null).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}
// 이번 모으기가 읽은 파일(--출력이 입력과 겹치는지 보려고 — 12-07 GB3)
let 읽은기록 = null;
const 읽음 = (file) => { if (읽은기록) 읽은기록.add(path.resolve(file)); };
// 후보 파일은 읽기(파싱) 전에 보호 목록에 넣는다 — 없거나 깨진 기록 자리도 --출력으로 덮어쓰지 않게(12-07 GC2)
function json읽기(file) { 읽음(file); try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } }
function 줄글(글) {
  const out = [];
  for (const l of 글.split(/\r?\n/)) { if (!l.trim()) continue; try { out.push(JSON.parse(l)); } catch { /* 깨진 줄은 건너뜀 */ } }
  return out;
}
// 꼭 있어야 하는 JSONL(성과 장부) — 내용이 있는데 못 읽는 줄이 있으면 그 줄 번호로 멈춘다(기존 공개 학습 파일을 덮지 않게, 12-07 v2 확인 검수 GD5)
function 엄격줄글(글, 이름) {
  const out = [];
  글.split(/\r?\n/).forEach((l, i) => {
    if (!l.trim()) return;
    try { out.push(JSON.parse(l)); } catch (e) { throw new Error(`${이름} ${i + 1}번째 줄이 JSON이 아니다(${e.message}) — 장부를 고친 뒤 다시 돌린다`); }
  });
  return out;
}
function 줄읽기(file) {
  읽음(file);
  let 글;
  try { 글 = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''); } catch { return []; }
  return 줄글(글);
}
// 꼭 있어야 하는 입력(성과 장부 · 만족 사례 · 흠갈래) — 없거나 못 읽으면 빈 목록이 아니라 오류(12-07 CC5)
function 꼭읽기(file, 이름) {
  읽음(file);
  try {
    if (!fs.statSync(file).isFile()) throw Object.assign(new Error('파일이 아니다'), { code: 'EISDIR' });
    return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  } catch (e) { throw new Error(`${이름}을(를) 읽지 못했다(${path.basename(String(file))} — ${e.code || e.message}) — 경로를 확인한다`); }
}

// 공개 저장소 안전 — 절대경로 · 비밀값 꼴을 지운다(문자열 전부에)
// 드라이브 글자 앞에 글자 · 숫자가 붙으면 경로가 아니다(https://… 의 「s:/」를 지우지 않게), 닫는 기호(」 ] } > , ;)는 문장 부호라 남긴다(12-07 B3)
const 경로끝 = `[^\\s"'\`|)」\\]}>,;]`;
const 경로꼴 = new RegExp(`(?:(?<![A-Za-z0-9_])[A-Za-z]:[\\\\/]${경로끝}*|(?<![\\w.])\\/(?:home|Users|opt|mnt|root|tmp|var|srv|dev)\\/${경로끝}*|\\\\\\\\${경로끝}+)`, 'g');
// 밑줄 라벨에 붙은 비밀값(PULSE_sk-…)도 — 앞을 \b가 아니라 영숫자가 아닌 글자로 끊고, 뒤는 토큰 글자가 끝날 때까지 모두 지운다(12-07 v2 확인 검수 GD4)
// GitHub 세분 토큰(github_pat_…)도(12-07 v3 확인 검수 GE4)
const 비밀꼴 = /(?<![A-Za-z0-9])(?:github_pat_[A-Za-z0-9_]{10,}|sk-[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|gh[pousr]_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|ya29\.[A-Za-z0-9._-]{20,}|AKIA[0-9A-Z]{16})(?![A-Za-z0-9])/g;
// 밑줄로 붙은 메일(PULSE_artist@example.com_20261207)도 — 앞뒤를 \b가 아니라 글자 꼴로 끊는다(12-07 GC5 · CC6)
const 메일꼴 = /(?<![A-Za-z0-9.%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}(?![A-Za-z])/g;
// 전화번호 꼴(구분 기호가 있는 것만 — 날짜 · 해시 숫자를 지우지 않게). 밑줄 라벨(PULSE_010-0000-0000_20261207) 안도 — 앞뒤를 영숫자 · - 로만 끊는다(12-07 v2 확인 검수 GD4)
const 전화꼴 = /(?<![A-Za-z0-9-])(?:\+\d{1,3}[-. ]?\d{1,4}[-. ]\d{3,4}[-. ]\d{4}|0\d{1,2}[-. ]\d{3,4}[-. ]\d{4})(?![A-Za-z0-9-])/g;
// 빈칸이 든 윈도 경로(C:/Work Area/Users/EXAMPLE/private/clip.mp4 · C:\\Users\\Hong Gildong\\x.mp4) · 깃 배시(/c/Users/<이름>/…) ·
// 상대 경로(../../Users/<이름>/…)를 빈칸 너머 확장자 · 닫는 기호 · Users/<이름> 마디까지 지운다(12-07 GC5 · CC6)
const 닫음 = `"'\`|)」\\]}>,;\\r\\n`;
// 빈칸 든 POSIX · macOS 사람 경로(/Users/Example Person/project/clip.mp4 · /home/Example Person/…)도 같은 길로 지운다(12-07 v2 확인 검수 GD4)
const 넓은경로 = new RegExp(`(?:(?<![A-Za-z0-9_])[A-Za-z]:[\\\\/]|(?<![\\w./])\\/[A-Za-z]\\/|(?<![\\w.])\\/(?:home|Users)\\/|(?<![\\w.])(?:\\.\\.[\\\\/])+)[^${닫음}]{0,260}`, 'g');
const 확장자끝 = new RegExp(`^[^${닫음}]*?\\.[A-Za-z0-9]{1,5}(?=[\\s${닫음}]|$)`);
const 사람마디 = /^[^\r\n]*?[\\/](?:Users|home)[\\/][^\\/]+(?:[\\/][^\s"'`|)」\]}>,;]*)?/;
// 절대경로 시작(C:/… · /Users/… · /home/…)을 찾으면 마지막 파일 이름에 빈칸이 있어도 아는 확장자까지 한 번에 지운다
// (「C:/clips/고객 홍길동.mp4」가 「<경로> 홍길동.mp4」로 새지 않게, 12-07 v3 확인 검수 GE3)
const 절대시작 = /^(?:[A-Za-z]:[\\/]|\/(?:home|Users)\/)/;
const 아는확장자 = 'mp4|mov|m4v|webm|mkv|avi|mxf|json|jsonl|png|jpe?g|gif|webp|heic|tiff?|wav|mp3|m4a|aac|flac|ogg|aiff?|txt|md|csv|pdf|psd|aep|prproj|srt|vtt|zip|sqlite|log';
const 절대확장자끝 = new RegExp(`^[^${닫음}]*?\\.(?:${아는확장자})(?=[\\s${닫음}.]|$)`, 'i');
function 넓은경로지움(s) {
  return s.replace(넓은경로, (m) => {
    const 첫마디 = m.match(new RegExp(`^[^\\s${닫음}]*`))[0];
    const 확 = m.match(확장자끝)?.[0];
    const 사람 = m.match(사람마디)?.[0];
    const 절대확 = 절대시작.test(m) ? m.match(절대확장자끝)?.[0] : null;
    const 길이 = Math.max(첫마디.length, 확 && (!/\s/.test(확) || /[\\/]/.test(확.slice(첫마디.length))) ? 확.length : 0, 사람 ? 사람.length : 0, 절대확 ? 절대확.length : 0);
    // 남은 꼬리에 다른 경로가 또 있을 수 있다(한 줄에 경로 여럿) — 꼬리도 다시 지운다(12-07 v2 확인 검수 GD4)
    return '<경로>' + 넓은경로지움(m.slice(Math.max(1, 길이)));
  });
}
const 사람자리꼴 = /(?<![A-Za-z])(?:Users|home)[\\/][^\\/\s"'`|)」\]}>,;]+/g;
function 지움(v) {
  if (typeof v === 'string') return 넓은경로지움(v).replace(경로꼴, '<경로>').replace(사람자리꼴, '<경로>').replace(비밀꼴, '<비밀값>').replace(메일꼴, '<메일>').replace(전화꼴, '<전화>');
  if (Array.isArray(v)) return v.map(지움);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, 지움(x)]));
  return v;
}

// ── 편 고르기 ──
// 편 준비.json 둘(<편>/준비.json · <편>/게시/준비.json)을 함께 읽는다 — 게시 쪽이 뒤에서 덮는다. 있는데 못 읽는(깨진 · 객체 아닌) 파일은
// {}로 보지 않고 「깨짐」으로 알려 그 편을 익명으로 적는다(비공개 표시를 못 읽었을 수 있다, 12-07 v2 확인 검수 GD3)
function 준비읽기(dir) {
  const 값들 = [];
  let 깨짐 = false;
  for (const f of [path.join(dir, '준비.json'), path.join(dir, '게시', '준비.json')]) {
    읽음(f);
    let 글;
    try { 글 = fs.readFileSync(f, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') 깨짐 = true; continue; }
    try {
      const v = JSON.parse(글.replace(/^\uFEFF/, ''));
      if (v && typeof v === 'object' && !Array.isArray(v)) 값들.push(v); else 깨짐 = true;
    } catch { 깨짐 = true; }
  }
  return { prep: Object.assign({}, ...값들), 값들, 깨짐 };
}
// 적힌 부정(준비.json 「실사」 false · 실사가 아닌 형식 이야기 · 그래픽 · 손글씨이름 · 코믹 컨셉)이 이름(PULSE_ …) 추정보다 먼저다 —
// tools/영상기준.js 실사편인가와 같은 차례(12-07 v3 확인 검수 GE8)
const 비실사형식 = new Set(['이야기', '그래픽', '손글씨이름']);
const 코믹컨셉꼴 = /코믹|만화|comic/i;
const 형식칸들 = (prep) => [prep?.형식, prep?.포맷, prep?.돌림?.형식].map((x) => String(x ?? '').replace(/\s+/g, ''));
// 편틀 · 자산 은행 폴더(LAB_오팔린틀 · LAB_손글씨이름틀 · …은행)는 편이 아니다 — 실사 편으로 세지 않는다(Fable 설계 검토 #5)
const 틀폴더꼴 = /틀$|은행$/;
const 실사이름식 = /^LAB_(?:윤슬|노아|시우)(?=_|실사|$)|^PULSE_|(?:^|_)(?:OPALIN|RIVET|NOCTIN|PULSE)(?=_|실사|$)|오팔린|리벳|녹틴/i;
function 실사편인가(이름, dir) {
  if (틀폴더꼴.test(String(이름))) return false;
  const { 값들 } = 준비읽기(dir);
  for (const prep of 값들) {
    if (prep.실사 === false) return false;
    if (형식칸들(prep).some((x) => 비실사형식.has(x))) return false;
    if (코믹컨셉꼴.test(String(prep.컨셉 ?? ''))) return false;
  }
  const 컷표 = json읽기(path.join(dir, '컷표.json'));
  if (컷표 && typeof 컷표.컨셉 === 'string' && 코믹컨셉꼴.test(컷표.컨셉.trim())) return false;
  if (값들.some((prep) => 형식칸들(prep).some((x) => x === 'PULSE실사' || x === '오팔린실사') || prep.실사 === true)) return true;
  if (실사이름식.test(이름)) return true;
  if (실사기록.입모양파일들(dir).length) return true;
  return Boolean(매니페스트찾기(dir));
}
function 매니페스트찾기(dir, 깊이 = 3) { return 매니페스트들(dir, 깊이)[0] || null; }
// 편 폴더 세 단계 안의 납품_매니페스트.json 모두(넓이 차례 · 이름 차례, 12-07 GC11)
function 매니페스트들(dir, 깊이 = 3) {
  const 이름 = '납품_매니페스트.json';
  const 차례 = [[dir, 0]];
  const out = [];
  while (차례.length) {
    const [d, n] = 차례.shift();
    if (fs.existsSync(path.join(d, 이름))) out.push(path.join(d, 이름));
    if (n >= 깊이) continue;
    let 목록 = [];
    try { 목록 = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of 목록.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) if (e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules') 차례.push([path.join(d, e.name), n + 1]);
  }
  return out;
}
// 매니페스트 고르기 — ① 확정 해시가 맞는 것 ② 가장 늦은 generatedAt(없으면 파일 시각) ③ 내용이 다른데 가릴 수 없으면 보류(12-07 GC11)
// 해시 후보는 files.publishedVideo(음량 마감 게시본) · files.deliveryMp4(납품 MP4) · files.master 셋 다 — 확정 해시와 맞는 칸이
// publishedVideo면 가장 먼저, deliveryMp4면 그다음, master면 마지막으로 고른다(12-07 AE 마감 레일 원커맨드)
const 매해시칸 = ['publishedVideo', 'deliveryMp4', 'master'];
function 매니페스트고르기(파일들, 확정해시들) {
  const 후보 = 파일들.map((f) => {
    const 값 = json읽기(f);
    if (!값 || typeof 값 !== 'object' || Array.isArray(값)) return null;
    let 시각 = Date.parse(String(값.generatedAt || ''));
    if (!Number.isFinite(시각)) { try { 시각 = fs.statSync(f).mtimeMs; } catch { 시각 = 0; } }
    return { 파일: f, 값, 시각, 글: JSON.stringify(값) };
  }).filter(Boolean);
  if (!후보.length) return null;
  const 확정 = [...new Set(확정해시들.map((h) => String(h).toLowerCase()).filter(Boolean))];
  const 칸해시 = (x, 칸) => { const v = x.값.files?.[칸]?.sha256; return typeof v === 'string' ? v.trim().toLowerCase() : ''; };
  const 해시있음 = (x) => 매해시칸.some((칸) => 칸해시(x, 칸));
  const 맞나 = (h) => 확정.some((k) => k === h || (k.length >= 12 && h.startsWith(k)));
  // 칸 차례대로: 앞 칸(publishedVideo)에서 맞는 매니페스트가 있으면 뒤 칸은 보지 않는다
  let 맞음 = [];
  for (const 칸 of 매해시칸) {
    맞음 = 후보.filter((x) => { const h = 칸해시(x, 칸); return h && 맞나(h); });
    if (맞음.length) break;
  }
  // 확정 해시가 있는데 매니페스트 해시가 분명히 다르면 그 매니페스트는 다른 납품본 — 시각으로 고르지 않는다. 시각 고름은 확정 해시가 없거나
  // 해시를 안 적은 매니페스트에만, 남는 것이 없으면 보류(12-07 v2 확인 검수 GD9)
  const 줄 = 맞음.length ? 맞음 : 확정.length ? 후보.filter((x) => !해시있음(x)) : 후보;
  if (!줄.length) return { 보류: true, 후보수: 후보.length };
  const 최대 = Math.max(...줄.map((x) => x.시각));
  const 늦은 = 줄.filter((x) => x.시각 === 최대);
  if (new Set(늦은.map((x) => x.글)).size > 1) return { 보류: true, 후보수: 후보.length };
  return { ...늦은[0], 후보수: 후보.length };
}
// LAB 몽골어 오팔린 학습 편인가 — 26초 상한은 이 편들에만(PULSE 광고 · 공모전 30초 납품본 제외, 12-07 GA7 · GA8 · GA9 · GC16).
// 몽골 대상만: 이름의 언어 꼬리표(_en_ · _ko_ …)나 준비.json 언어가 mn이 아니면 빼고, 공모전(이름 · 「공모전」) · 광고 편(이름 광고 · AD · CF · 홍보,
// 준비.json 「광고」 true · 형식에 광고)도 뺀다. 꼬리표가 없으면 LAB 오팔린 학습 편의 기본(몽골어)으로 본다(12-07 v2 확인 검수 GD13)
const 언어꼬리표 = (이름) => [...String(이름).matchAll(/_([a-z]{2})(?=_|$)/g)].map((m) => m[1]);
function 오팔린학습편인가(이름, prep = {}) {
  if (!/^LAB_/i.test(이름)) return false;
  const p = prep && typeof prep === 'object' ? prep : {};
  if (p.실사 === false) return false;
  const 형식들 = 형식칸들(p);
  if (형식들.some((x) => 비실사형식.has(x))) return false;
  const 실사형식 = 형식들.some((x) => x === 'PULSE실사' || x === '오팔린실사');
  const 실사이름 = 실사이름식.test(이름);
  const 실사포맷 = Boolean(String(p.실사포맷 || p.오팔린포맷 || '').trim());
  if (!(실사형식 || 실사이름 || 실사포맷)) return false;
  if (언어꼬리표(이름).some((x) => x !== 'mn')) return false;
  const 언어 = String(prep?.언어 || prep?.lang || prep?.language || '').trim().toLowerCase();
  if (언어 && !['mn', 'mon', '몽골어', 'mongolian'].includes(언어)) return false;
  if (공모식.test(String(이름)) || Boolean(prep?.공모전)) return false;
  if (/광고|홍보|(?:^|_)(?:AD|ADS|CF)(?=_|$)/i.test(이름) || prep?.광고 === true || /광고/.test(String(prep?.형식 || ''))) return false;
  return true;
}
// 공모전 · 비공개 편 — 이름이 공모식이거나 준비.json 「비공개」 true · 「공모전」 → 공개 익명 이름(12-07 GC4 · CC10)
function 비공개편인가(이름, prep = {}) {
  return 공모식.test(String(이름)) || prep?.비공개 === true || Boolean(prep?.공모전);
}
const 익명이름 = (이름) => `공모전편-${crypto.createHash('sha256').update(String(이름)).digest('hex').slice(0, 6)}`;
// 입모양 기록이 가리키는 영상 이름(파일 이름 · 없으면 「<이름>_입모양」 폴더에서)
function 입영상이름(x) {
  const 영상 = typeof x.값?.영상 === 'string' ? x.값.영상.split(/[\\/]/).pop() : '';
  if (영상) return 영상.toLowerCase();
  const 폴더 = x.파일.split('/').slice(-2, -1)[0] || '';
  return /_입모양$/.test(폴더) ? 폴더.replace(/_입모양$/, '').toLowerCase() : '';
}
const 줄기 = (이름) => String(이름).toLowerCase().replace(/\.[a-z0-9]{1,5}$/, '');
// 수집 폴더가 없거나 못 읽으면 빈 목록으로 학습 파일을 덮어쓰지 않게 멈춘다(12-07 GB7)
function 편목록(폴더) {
  let 목록 = [];
  try { 목록 = fs.readdirSync(폴더, { withFileTypes: true }); } catch (e) { throw new Error(`수집 폴더를 읽지 못했다(${path.basename(String(폴더))} — ${e.code || e.message}) — --폴더를 확인한다`); }
  return 목록.filter((e) => e.isDirectory() && !e.name.startsWith('.') && !e.name.startsWith('_'))
    .map((e) => e.name).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .filter((이름) => 실사편인가(이름, path.join(폴더, 이름)));
}
const 날짜of = (이름) => (String(이름).match(/_(\d{8})$/) || [])[1] || '';
// 오팔린포맷을 먼저, 다음 포맷 — 등록된 세부 포맷(포맷들)에 실제로 맞는 값을 고른다(「포맷: 오팔린실사 · 오팔린포맷: 현지어인사」 → 현지어인사, 12-07 v3 확인 검수 GE7)
function 포맷of(이름, prep) {
  const 낮춤 = (s) => String(s).toLowerCase().replace(/\s+/g, '');
  for (const 적힘 of [prep?.실사포맷, prep?.오팔린포맷, prep?.포맷]) {
    if (typeof 적힘 !== 'string' || !적힘.trim()) continue;
    const 맞음 = 포맷들.find((f) => 낮춤(적힘) === 낮춤(f));
    if (맞음) return 맞음;
  }
  return 포맷들.find((f) => 낮춤(이름).includes(낮춤(f))) || null;
}

// 입모양 기록들의 셈 — 컷에 원인코드가 있으면 그 코드를 그대로 세고(GD11), 없는 옛 기록은 밀림을 |밀림| ≥ 0.12초 · (최고 - 자리) ≥ 0.20일 때만,
// 굳음은 까닭 글로 센다(12-07 v2 확인 검수 GD11). 걸림 · 확인은 기록 머리 수가 있으면 그것, 없으면 컷 판정으로
function 입원인셈(입들) {
  const 컷들 = (x) => (Array.isArray(x.값.컷) ? x.값.컷 : []).filter((c) => c && typeof c === 'object');
  const 셈 = (k, 판정) => 입들.reduce((n, x) => n + (수(x.값[k]) ?? 컷들(x).filter((c) => c.판정 === 판정).length), 0);
  const 컷 = 입들.flatMap(컷들);
  const 코드 = (c) => (Array.isArray(c.원인코드) ? c.원인코드.map(String) : null);
  const 밀림 = 컷.filter((c) => { const k = 코드(c); return k ? k.includes('밀림') : Math.abs(수(c.밀림) ?? 0) >= 0.12 && (수(c.최고) ?? -Infinity) - (수(c.자리) ?? Infinity) >= 0.20 - 1e-9; }).length;
  const 굳음 = 컷.filter((c) => { const k = 코드(c); return k ? k.includes('굳음') || k.includes('멈춤') : Array.isArray(c.까닭) && c.까닭.some((x) => /움직이지 않|굳/.test(String(x))); }).length;
  const 무음입 = 컷.filter((c) => { const k = 코드(c); return k ? k.includes('무음입') : Boolean(c.무음입 && (!Array.isArray(c.무음입) || c.무음입.length)); }).length;
  return { 걸림: 셈('걸림', '걸림'), 확인: 셈('확인', '확인'), 밀림, 굳음, 무음입, 검사컷수: 컷.length, 걸림컷수: 컷.filter((c) => c.판정 === '걸림').length };
}

// ── 편 하나 읽기 → { 이름, 날짜, 포맷, 사건: Set(열쇠), 입모양, 최종확인, 지문들, 매니페스트 } ──
// opts.우선해시: 이 편의 성과 장부 fileHash(앞 것부터) — 본보기 후보 지문해시를 그 영상에 맞춘다(12-07 GB9)
function 편읽기(폴더, 이름, { 우선해시 = [] } = {}) {
  const dir = path.join(폴더, 이름);
  const 게시 = path.join(dir, '게시');
  // 후보 기록 파일 모두를 읽기 전에 보호 목록에 — 없거나 깨진 자리도(12-07 GC2)
  const 매파일들 = 매니페스트들(dir);
  for (const f of [path.join(dir, '준비.json'), path.join(게시, '준비.json'), path.join(게시, '입모양.json'), path.join(게시, '입모양검사.json'), ...실사기록.입모양파일들(dir),
    path.join(게시, '검사이력.jsonl'), path.join(게시, '최종확인_이력.jsonl'), path.join(게시, '최종확인.json'), path.join(게시, '미디어지문.json'),
    path.join(dir, '납품_매니페스트.json'), ...매파일들]) 읽음(f);
  // 편 뿌리 준비.json과 게시/준비.json 모두에서 비공개 표시를 읽고, 있는데 깨진 준비.json이면 익명으로(12-07 v2 확인 검수 GD3)
  const 준비 = 준비읽기(dir);
  const prep = 준비.prep;
  const 사건 = new Map(); // 열쇠 → 출처
  const 더함 = (열쇠, 출처) => { if (!사건.has(열쇠)) 사건.set(열쇠, 출처); };
  const 비공개 = 준비.깨짐 || 준비.값들.some((v) => 비공개편인가(이름, v)) || 비공개편인가(이름, prep);
  const 편 = { 이름, 공개: 비공개 ? 익명이름(이름) : 이름, 비공개, 날짜: 날짜of(이름), 포맷: 포맷of(이름, prep), 오팔린학습: 오팔린학습편인가(이름, prep), 사건, 자료: [] };
  const 확정해시들 = 실사기록.최종확인해시들(dir);
  const 확인문서 = json읽기(path.join(게시, '최종확인.json'));
  const 확정영상들 = (Array.isArray(확인문서?.파일) ? 확인문서.파일 : []).map((x) => String(x?.경로 || '').split(/[\\/]/).pop().toLowerCase()).filter(Boolean);
  const 확정소문자 = 확정해시들.map((h) => String(h).toLowerCase());
  const 확정해시맞나 = (h) => 확정소문자.some((k) => k === h || (h.length >= 12 && k.startsWith(h)) || (k.length >= 12 && h.startsWith(k)));

  // ① 입모양 검사 — 표준 출력 자리 모두(게시/입모양.json · 게시/입모양검사.json · *_입모양/입모양.json, 12-07 GA3 · GB10). 여러 기록이면 더한다
  const 입들 = 실사기록.입모양읽기(dir);
  if (입들.length) {
    편.자료.push('입모양');
    편.입모양파일 = 입들.map((x) => x.파일);
    const 전체 = 입원인셈(입들);
    편.입모양 = { 걸림: 전체.걸림, 확인: 전체.확인, 무음입: 전체.무음입, 밀림: 전체.밀림, 굳음: 전체.굳음 };
    // 확정 영상에 이어진 입모양 기록(초안 걸림은 시행착오로만 남기고, 본보기 판정은 최종본 기록으로 — 12-07 GC10).
    // 영상sha256이 있는 기록은 확정 해시와 견주고(이름이 같아도 해시가 다르면 확정본이 아니다), 해시 없는 옛 기록은 이름으로 —
    // 같은 이름 옛 기록이 둘 이상이면 어느 것이 확정본인지 가릴 수 없어 입모양 최종 판정을 보류한다(12-07 v2 확인 검수 GD10)
    const 이름맞음 = (x) => { const v = 입영상이름(x); return Boolean(v && 확정영상들.some((f) => f === v || 줄기(f) === 줄기(v))); };
    const 해시있음 = (x) => /^[0-9a-f]{64}$/i.test(String(x.값.영상sha256 || ''));
    const 해시최종 = 확정소문자.length ? 입들.filter((x) => 해시있음(x) && 확정해시맞나(String(x.값.영상sha256).toLowerCase())) : [];
    const 옛최종 = 입들.filter((x) => !(해시있음(x) && 확정소문자.length) && 이름맞음(x));
    let 최종입 = [];
    if (해시최종.length) 최종입 = 해시최종;
    else if (옛최종.length > 1 && new Set(옛최종.map((x) => 줄기(입영상이름(x)))).size < 옛최종.length) 편.입모양보류 = true;
    else 최종입 = 옛최종;
    // 확정 해시가 있는데 그 해시(또는 해시 없는 옛 기록이면 확정 영상 이름)에 이어진 입모양 기록이 없으면 최종 입모양은 미측정(null) —
    // 초안 걸림은 시행착오상위 셈에만 들고 최종본의 나쁨 사유로 끌어오지 않는다(12-07 v3 확인 검수 GE6 · GC5)
    if (확정소문자.length && !최종입.length && !편.입모양보류) 편.최종입모양 = null;
    if (최종입.length) 편.최종입모양 = { 걸림: 입원인셈(최종입).걸림 };
    // 컷 통계 — 검사한 컷 · 걸린 컷 · 확정본 재검사로 풀린 원인(12-07 v2 확인 검수 GD15)
    const 최종셈 = 최종입.length ? 입원인셈(최종입) : null;
    const 풀림 = 최종셈 ? ['걸림', '밀림', '굳음', '무음입'].filter((k) => 전체[k] > 0 && 최종셈[k] === 0) : [];
    편.컷통계 = { 검사컷수: 전체.검사컷수, 걸림컷수: 전체.걸림컷수, 원인컷: { 걸림: 전체.걸림컷수, 밀림: 전체.밀림, 굳음: 전체.굳음, 무음입: 전체.무음입 }, 풀림 };
    if (전체.걸림) 더함('입모양-걸림', '입모양검사');
    if (전체.밀림) 더함('입모양-밀림', '입모양검사');
    if (전체.굳음) 더함('입모양-굳음', '입모양검사');
    if (전체.무음입) 더함('입모양-무음입', '입모양검사');
  }
  // ② 검사이력 — 편마다 규칙 하나를 한 번만 센다(같은 편을 여러 번 돌린 걸림을 부풀리지 않는다)
  const 이력 = 줄읽기(path.join(게시, '검사이력.jsonl'));
  if (이력.length) 편.자료.push('검사이력');
  for (const r of 이력) {
    for (const g of Array.isArray(r?.걸림) ? r.걸림 : []) {
      if (!g || typeof g.규칙 !== 'string' || !g.규칙.trim()) continue;
      if (g.등급 && !검사등급.includes(g.등급)) continue;
      더함(`검사:${String(r.눈 || '검사')}:${g.규칙.trim()}`, String(r.눈 || '검사'));
    }
  }
  // ③ 최종확인 — 흠 갈래
  const 확인들 = [...줄읽기(path.join(게시, '최종확인_이력.jsonl')), json읽기(path.join(게시, '최종확인.json'))].filter((x) => x && typeof x === 'object');
  if (확인들.length) 편.자료.push('최종확인');
  for (const r of 확인들) {
    if (r.결과 === '통과') continue;
    for (const g of Array.isArray(r.갈래) ? r.갈래 : []) if (typeof g === 'string' && g.trim()) 더함(`최종확인:${g.trim()}`, '최종확인');
  }
  const 마지막확인 = 확인들.length ? 확인들[확인들.length - 1] : null;
  편.최종확인 = 마지막확인 ? String(마지막확인.결과 || '') || null : null;
  // ④ 미디어지문
  const 지문파일 = json읽기(path.join(게시, '미디어지문.json'));
  편.지문들 = [];
  // 유효한 측정이 있는 지문 항목(전체 해시 → 요약) — 성과 줄 fileHash와 맞출 때 쓴다(12-07 GC9)
  편.유효지문 = new Map(Object.entries(지문파일?.항목 || {}).map(([h, v]) => [String(h).toLowerCase(), 성과.지문요약(v?.지문)]).filter(([, v]) => v && Object.values(v).some((x) => x !== null)));
  // 본보기 지문해시 — 성과 장부 fileHash → 최종확인 확정 영상 → 지금 게시 영상 → 가장 늦게 잰 항목(정렬 첫 항목이 아니라, 12-07 GB9)
  const 지문고름 = 실사기록.지문항목고르기(dir, 지문파일?.항목, [...우선해시, ...실사기록.최종확인해시들(dir)]);
  // 고른 항목이 유효지문(측정값 1개 이상)에 있을 때만 — 빈 지문({})은 해시 없는 72시간 성과의 대체 지문 · 지문표본이 아니다(12-07 v2 확인 검수 GD7)
  const 고른열쇠 = 지문고름 ? String(지문고름[0]).toLowerCase() : null;
  편.지문전체해시 = 고른열쇠 && 편.유효지문.has(고른열쇠) ? 고른열쇠 : null;
  편.지문해시 = 편.지문전체해시 ? 편.지문전체해시.slice(0, 12) : null;
  편.연결지문 = 편.지문전체해시 ? 편.유효지문.get(편.지문전체해시) : null;
  for (const [열쇠, 항목] of Object.entries(지문파일?.항목 || {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const 요약 = 성과.지문요약(항목?.지문);
    if (!요약) continue;
    편.지문들.push({ 해시: String(열쇠).slice(0, 12), ...요약 });
    if (요약.첫3초소리사건있음 === false) 더함('첫3초-무음', '미디어지문');
    if (수(요약.무음비율) !== null && 요약.무음비율 > 0.25) 더함('무음-과다', '미디어지문');
    if (편.오팔린학습 && 수(요약.길이초) !== null && 요약.길이초 > 권장상한초) 더함('길이-26초초과', '미디어지문');
    if (수(요약.컷간격중앙초) !== null && 요약.컷간격중앙초 > 3.5) 더함('컷-늘어짐', '미디어지문');
    if (수(요약.첫0_1초차이) !== null && 요약.첫0_1초차이 < 0.02) 더함('첫1초-정지', '미디어지문');
  }
  if (편.지문들.length) 편.자료.push('미디어지문');
  // ⑤ 납품 매니페스트(AE 마감 레일) — 후보 모두를 보고 확정 납품 해시 · 가장 늦은 것을 고른다. 가릴 수 없으면 본보기 판정을 보류(12-07 GC11)
  const 고른매 = 매니페스트고르기(매파일들, [...우선해시, ...확정해시들]);
  if (고른매?.보류) { 편.자료.push('납품매니페스트'); 편.매니페스트보류 = true; }
  const 매 = 고른매 && !고른매.보류 ? 고른매.값 : null;
  if (매 && typeof 매 === 'object') {
    편.자료.push('납품매니페스트');
    // 경고 수를 안 적은 매니페스트는 「0건」이 아니라 미측정(12-07 GC12)
    const 경고 = 수(매.ae?.warningsCount) ?? (Array.isArray(매.ae?.warnings) ? 매.ae.warnings.length : null);
    // cacheGuard · readyForReview 칸이 없는 매니페스트는 미측정(null) — 사건 · 나쁨 판정 · 비율 분모에서 뺀다(12-07 v2 확인 검수 CD3)
    const 캐시 = 매.cacheGuard && typeof 매.cacheGuard === 'object' ? String(매.cacheGuard.status || '') || null : null;
    const 검토준비 = typeof 매.readyForReview === 'boolean' ? 매.readyForReview : null;
    const 바이트 = 수(매.files?.deliveryMp4?.bytes);
    편.매니페스트 = { 경고, 캐시가드: 캐시, 검토준비, 바이트 };
    if (경고 !== null && 경고 > 0) 더함('AE-경고', '납품매니페스트');
    if (캐시 !== null && 캐시 !== 'ok') 더함('AE-캐시가드', '납품매니페스트');
    if (검토준비 === false) 더함('AE-검토준비안됨', '납품매니페스트');
  }
  return 편;
}

// ── 성과(72시간) — 편마다 플랫폼을 더한 조회 · 저장 · 공유 · 댓글 ──
// 성과 줄의 영상 해시(있으면) — fileHash · fingerprint.sha256 · 지문.sha256
const 줄해시 = (r) => [r?.fileHash, r?.fingerprint?.sha256, r?.지문?.sha256].find((h) => typeof h === 'string' && /^[0-9a-f]{12,64}$/i.test(h)) || null;
// 성과줄: 성과 장부 줄 배열(또는 옛 부름처럼 파일 경로)
const 성과줄of = (x) => (Array.isArray(x) ? x : 줄읽기(x));
function 성과해시들(성과줄, 이름들) {
  const 대상 = new Set(이름들);
  const out = new Map();
  for (const r of 성과.최신판정(성과줄of(성과줄))) {
    const h = 줄해시(r);
    if (!h || !대상.has(r.folder)) continue;
    out.set(r.folder, [...new Set([...(out.get(r.folder) || []), h])]);
  }
  return out;
}
function 성과읽기(성과줄, 이름들) {
  const 대상 = new Set(이름들);
  const rows = 성과.최신판정(성과줄of(성과줄)).filter((r) => r.point === '72h' && 대상.has(r.folder));
  const 편별 = new Map();
  for (const r of rows) {
    const m = r.metrics || {};
    const x = 편별.get(r.folder) || { 조회: null, 저장: null, 공유: null, 댓글: null };
    const 더 = (k, v) => { if (수(v) !== null) x[k] = (x[k] || 0) + v; };
    더('조회', m.views); 더('저장', m.saves); 더('공유', m.shares); 더('댓글', m.comments);
    // 72시간 줄이 적은 영상 해시 — 있으면 그 해시의 지문만 지문표본으로 센다(12-07 GC9)
    const h = 줄해시(r);
    if (h) {
      Object.defineProperty(x, '해시들', { value: [...new Set([...(x.해시들 || []), h.toLowerCase()])], enumerable: false, configurable: true });
      // 해시마다 72시간 조회(영상 해시로 먼저 잇는다 — 12-07 v2 확인 검수 GD8)
      const 해시조회 = x.해시조회 || new Map();
      if (수(m.views) !== null) 해시조회.set(h.toLowerCase(), (해시조회.get(h.toLowerCase()) || 0) + m.views);
      Object.defineProperty(x, '해시조회', { value: 해시조회, enumerable: false, configurable: true });
    }
    편별.set(r.folder, x);
  }
  return 편별;
}

// 묶음(상위 · 하위 25%)의 지문 — 유효표본수 · 컷 간격 중앙 · 첫 3초 소리 비율 · 무음 비율 중앙(12-07 GC14)
function 묶음지문(이름들, 지문들) {
  const 요약들 = 이름들.map((k) => (지문들 instanceof Map ? 지문들.get(k) : null)).filter((x) => x && typeof x === 'object');
  const 소리 = 요약들.map((x) => x.첫3초소리사건있음).filter((x) => typeof x === 'boolean');
  return {
    유효표본수: 요약들.length,
    컷간격중앙초: 둘째(중앙값(요약들.map((x) => x.컷간격중앙초))),
    첫3초소리비율: 소리.length ? 둘째(소리.filter(Boolean).length / 소리.length) : null,
    무음비율: 둘째(중앙값(요약들.map((x) => x.무음비율))),
  };
}

// 편별: 이름 → 72시간 숫자 · 지문있음: 지문이 이어진 편 이름 Set 또는 Map(이름 → 지문 요약)(주지 않으면 모두 지문 있음으로 본다 — 옛 부름).
// 성과표본수 = 72시간 조회가 있는 편, 지문표본수 = 그 가운데 지문이 이어진 편. 유의미 · 상위/하위 25%는 지문표본으로만 센다(12-07 GB8).
// 상위 25%의 최소 조회가 하위 25%의 최대 조회보다 크지 않으면(모두 같음 · 0 등 동률) 성과로 좋음 · 나쁨 후보를 내지 않는다(12-07 GC15).
function 성과요약(편별, 지문있음 = null) {
  const 성과줄 = [...편별.entries()].filter(([, x]) => 수(x.조회) !== null).sort((a, b) => b[1].조회 - a[1].조회 || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const 줄 = 지문있음 ? 성과줄.filter(([k]) => 지문있음.has(k)) : 성과줄;
  const 성과표본수 = 성과줄.length;
  const 지문표본수 = 줄.length;
  const 표본수 = 지문표본수;
  const 상태 = 지문표본수 >= 최소표본 ? '유의미' : '가설단계';
  const q = Math.floor(지문표본수 / 4);
  const 상위 = q ? 줄.slice(0, q) : [];
  const 하위 = q ? 줄.slice(-q) : [];
  const 동률 = Boolean(q) && Math.min(...상위.map(([, x]) => x.조회)) <= Math.max(...하위.map(([, x]) => x.조회));
  const 권고 = 상태 === '유의미'
    ? `지문이 이어진 실사 편 ${지문표본수}편(72시간) — 상위 25%와 하위 25%의 지문 차이를 검토할 가설로 본다(규칙 변경은 사람이 확정)`
    : `지문이 이어진 실사 편 72시간 표본 ${지문표본수}편 < ${최소표본}편(성과 표본 ${성과표본수}편) — 가설단계라 성과로 규칙을 바꾸지 않고, 기계 검사 시행착오만 다음 편에 적용한다`;
  return {
    요약: { 표본수, 성과표본수, 지문표본수, 상태, 상위25중앙: 상위.length ? 둘째(중앙값(상위.map(([, x]) => x.조회))) : null, 하위25중앙: 하위.length ? 둘째(중앙값(하위.map(([, x]) => x.조회))) : null,
      ...(동률 ? { 동률: true } : {}),
      상위25지문: 묶음지문(상위.map(([k]) => k), 지문있음), 하위25지문: 묶음지문(하위.map(([k]) => k), 지문있음),
      권고: 동률 ? `${권고} — 상위 · 하위 25% 조회가 동률이라 성과로 본보기 후보를 내지 않는다` : 권고 },
    상위이름: 동률 ? [] : 상위.map(([k]) => k), 하위이름: 동률 ? [] : 하위.map(([k]) => k),
  };
}

// ── 장부 둘 ──
// 사례마다 머리글과 다음 머리글 앞까지의 본문을 함께 본다 — 본문에만 출품 사실이 있는 사례(S78)도 제목을 감춘다(12-07 GB4)
// 비공개이름들: 편을 읽으며 가린 공모전 · 비공개 편 폴더 이름 — 사례 제목에 있으면 익명 이름으로 바꾼다(12-07 v3 확인 검수 GE2)
// 지운 모델의 사례는 다시 넣지 않는다 — 12-10 「PULSE 옛 스톡모델 12명 완전 삭제」(유호님 12-09 「옛 스톡모델은 싹다 지워 기록에서도 지워.」)로
// PULSE_실사학습.json에서 S21(F02 하린) · S25(F04 지유)를 손으로 뺐는데, 장부에는 사례가 남아 있어 다시 만들 때마다 되살아났다(12-12 서버자동화 받기).
const 지운사례 = new Set(['S21', 'S25']);

function 사례읽기(파일, 비공개이름들 = []) {
  const 글 = 꼭읽기(파일, '만족 사례 장부');
  const 가릴 = [...new Set(비공개이름들.map(String).filter(Boolean))].sort((a, b) => b.length - a.length || (a < b ? -1 : a > b ? 1 : 0));
  const 가림 = (t) => 가릴.reduce((x, 이름) => x.split(이름).join(익명이름(이름)), t);
  const 줄 = 글.split(/\r?\n/);
  const out = [];
  for (let i = 0; i < 줄.length; i += 1) {
    const m = /^### (S\d+) · ([^·]+?) · (.+)$/.exec(줄[i]);
    if (!m || 지운사례.has(m[1])) continue;
    let 끝 = i + 1;
    while (끝 < 줄.length && !/^#{1,3} /.test(줄[끝])) 끝 += 1;
    const 제목 = m[3].trim();
    const 본문 = 줄.slice(i + 1, 끝).join('\n');
    const 공모 = 공모식.test(`${제목}\n${본문}`);
    // 제목에 실사 · PULSE · OPALIN이 있거나, 공모전 사례면 본문에만 있어도(제목은 감춰 번호로만 남긴다)
    if (!사례식.test(제목) && !(공모 && 사례식.test(본문))) continue;
    out.push({ 사례: m[1], 날짜: m[2].trim(), 제목: 공모 ? '공모전 사례(제목 비공개)' : 가림(제목).slice(0, 80) });
  }
  return out;
}
function 흠읽기(파일) {
  let d;
  try { d = JSON.parse(꼭읽기(파일, '흠갈래')); } catch (e) { throw /읽지 못했다/.test(e.message) ? e : new Error(`흠갈래(${path.basename(String(파일))})가 JSON이 아니다 — ${e.message}`); }
  if (!d || !Array.isArray(d.줄)) throw new Error(`흠갈래(${path.basename(String(파일))})에 「줄」 목록이 없다`);
  const 묶음 = d.묶음 && typeof d.묶음 === 'object' ? d.묶음 : {};
  return d.줄.filter((x) => x && (실사흠번호.includes(x.번호) || 실사흠묶음.includes(x.묶음)))
    .sort((a, b) => a.번호 - b.번호)
    .map((x) => ({ 번호: x.번호, 묶음: x.묶음 || null, 뜻: typeof 묶음[x.묶음] === 'string' ? 묶음[x.묶음] : null, 잴수: x.잴수 || null }));
}

// ── 모으기 ──
// 읽은: 이번에 읽은 파일 경로를 담을 Set(주면 채운다 — 쓰기 전에 --출력과 겹치는지 본다)
function 모으기({ 폴더 = path.join(뿌리, 기본.폴더), 성과파일 = path.join(뿌리, 기본.성과), 사례파일 = path.join(뿌리, 기본.만족사례), 흠파일 = path.join(뿌리, 기본.흠갈래), 읽은 = null } = {}) {
  const 앞기록 = 읽은기록;
  읽은기록 = 읽은 || 앞기록;
  try { return 모으기본(폴더, 성과파일, 사례파일, 흠파일); } finally { 읽은기록 = 앞기록; }
}
function 모으기본(폴더, 성과파일, 사례파일, 흠파일) {
  const 이름들 = 편목록(폴더);
  const 성과줄 = 엄격줄글(require('./서버자동화/lib/게시장부.cjs').text(성과파일, 꼭읽기(성과파일, '성과 장부')), '성과 장부');
  const 실사흠 = 흠읽기(흠파일);
  const 해시들 = 성과해시들(성과줄, 이름들);
  const 편들 = 이름들.map((이름) => 편읽기(폴더, 이름, { 우선해시: 해시들.get(이름) || [] }));
  // 편을 읽으며 정한 비공개 편 이름을 만족 사례 공개 단계에 넘긴다(12-07 v3 확인 검수 GE2)
  const 만족사례 = 사례읽기(사례파일, 편들.filter((p) => p.비공개).map((p) => p.이름));
  // 시행착오 — 열쇠마다 편 수 · 가장 최근 편
  const 셈 = new Map();
  for (const 편 of 편들) {
    for (const [열쇠, 출처] of 편.사건) {
      const x = 셈.get(열쇠) || { 열쇠, 출처, 횟수: 0, 최근편: null, 최근날: '' };
      x.횟수 += 1;
      // 입모양 열쇠는 편 수(횟수)와 함께 컷 통계 — 검사컷수 · 걸림컷수(그 원인 컷) · 재검사해소편수(12-07 v2 확인 검수 GD15)
      const 원인 = 열쇠.startsWith('입모양-') ? 열쇠.slice(4) : null;
      if (원인 && 편.컷통계) {
        x.컷통계 = x.컷통계 || { 검사컷수: 0, 걸림컷수: 0, 재검사해소편수: 0 };
        x.컷통계.검사컷수 += 편.컷통계.검사컷수;
        x.컷통계.걸림컷수 += 편.컷통계.원인컷[원인] || 0;
        if (편.컷통계.풀림.includes(원인)) x.컷통계.재검사해소편수 += 1;
      }
      if (편.날짜 >= x.최근날) { x.최근날 = 편.날짜; x.최근편 = 편.공개; }
      셈.set(열쇠, x);
    }
  }
  const 규칙of = (열쇠) => 예방[열쇠] || (열쇠.startsWith('검사:') ? `「${열쇠.split(':').slice(2).join(':')}」 걸림 — ${열쇠.split(':')[1]}를 올리기 전에 먼저 돌려 0으로 맞춘다`
    : 열쇠.startsWith('최종확인:') ? `최종 확인 흠 「${열쇠.slice(5)}」 — 시작 그림 · 컷 경계에서 먼저 본다` : '같은 흠이 다시 나지 않게 시작 전에 확인한다');
  const 관측 = [...셈.values()].sort((a, b) => b.횟수 - a.횟수 || (b.최근날 < a.최근날 ? -1 : b.최근날 > a.최근날 ? 1 : 0) || (a.열쇠 < b.열쇠 ? -1 : a.열쇠 > b.열쇠 ? 1 : 0))
    .map(({ 열쇠, 출처, 횟수, 최근편, 컷통계 }) => ({ 열쇠, 출처, 횟수, ...(컷통계 ? { 컷통계 } : {}), 최근편, 예방규칙: 규칙of(열쇠) }));
  // 전체 입모양 컷 통계(12-07 v2 확인 검수 GD15) — 요약줄 · 영상기준 기획 참고 블록에 그대로 넘긴다
  const 입편들 = 편들.filter((p) => p.컷통계);
  const 컷통계 = { 검사컷수: 입편들.reduce((n, p) => n + p.컷통계.검사컷수, 0), 걸림컷수: 입편들.reduce((n, p) => n + p.컷통계.걸림컷수, 0),
    재검사해소편수: 입편들.filter((p) => p.컷통계.풀림.length).length };
  // 실제로 관측된(1편 이상) 것만 — 흠갈래의 고정 실사 핵심 흠(0편)은 「실사핵심흠」 칸에 따로 둔다(12-07 GA7 · GA8)
  const 시행착오상위 = 관측.filter((x) => x.횟수 >= 1).slice(0, 12);

  // 성과 — 72시간 줄에 fileHash가 있으면 그 해시의 유효한 지문만 이어진 지문으로 센다(12-07 GC9)
  // 72시간 조회와 지문을 영상 해시로 먼저 잇는다 — 해시가 유효지문에 맞으면 그 해시 줄의 조회 · 그 지문, 줄에 해시가 하나도 없을 때만 편의 고른
  // 유효 지문(측정 1개 이상)으로 대신한다. 상위 · 하위 묶음 지문과 좋음 후보의 지문해시는 모두 이 한 결과를 쓴다(12-07 v2 확인 검수 GD7 · GD8)
  const 편별원 = 성과읽기(성과줄, 이름들);
  const 편별 = new Map();
  const 연결지문 = new Map();
  const 연결해시 = new Map();
  for (const [이름, x] of 편별원) {
    const p = 편들.find((q) => q.이름 === 이름);
    const 줄해시들 = x.해시들 || [];
    let 잇기 = null;
    if (p && 줄해시들.length) {
      // 명시 해시가 있는 편은 같은 해시 줄에 유효 지문과 숫자 조회가 둘 다 있을 때만 잇는다 — 조회 없는 해시 지문에 편 전체 조회를
      // 억지로 붙이지 않고, 그런 편은 성과 표본에만 둔다(12-07 v3 확인 검수 GE5)
      for (const h of 줄해시들) {
        const 맞음 = [...p.유효지문].find(([k]) => k === h || (h.length >= 12 && k.startsWith(h)));
        const 조회 = 수(x.해시조회?.get(h));
        if (맞음 && 조회 !== null) { 잇기 = { 해시: 맞음[0], 요약: 맞음[1], 조회 }; break; }
      }
    } else if (p && p.지문전체해시) 잇기 = { 해시: p.지문전체해시, 요약: p.연결지문, 조회: null };
    편별.set(이름, 잇기 && 잇기.조회 !== null ? { ...x, 조회: 잇기.조회 } : x);
    if (잇기) { 연결지문.set(이름, 잇기.요약); 연결해시.set(이름, 잇기.해시.slice(0, 12)); }
  }
  const 성 = 성과요약(편별, 연결지문);

  // 포맷별 성적
  const 포맷별성적 = Object.fromEntries(포맷들.map((f) => {
    const 속 = 편들.filter((p) => p.포맷 === f);
    // 해시별로 나눈 조회가 아니라 플랫폼을 더한 편 전체(편별원)로(두 플랫폼 100 + 200 = 300, 12-07 v3 확인 검수 GE11)
    const 값들 = 속.map((p) => 편별원.get(p.이름)).filter(Boolean);
    const 중 = (k) => 둘째(중앙값(값들.map((x) => x[k])));
    return [f, { 편수: 속.length, 성과편수: 값들.length, 조회72h중앙: 중('조회'), 저장72h중앙: 중('저장'), 공유72h중앙: 중('공유'), 댓글72h중앙: 중('댓글') }];
  }));

  // 어도비 마감 통계
  const 마감 = 편들.filter((p) => p.매니페스트);
  const 비율 = (n, d = 마감.length) => (d ? 둘째(n / d) : null);
  const 크기들 = 마감.map((p) => p.매니페스트.바이트).filter((x) => 수(x) !== null);
  const 경고잰 = 마감.filter((p) => p.매니페스트.경고 !== null);
  const 캐시잰 = 마감.filter((p) => p.매니페스트.캐시가드 !== null);
  const 어도비마감통계 = {
    마감편수: 마감.length,
    AE경고0건율: 비율(경고잰.filter((p) => p.매니페스트.경고 === 0).length, 경고잰.length),
    경고미측정편수: 마감.length - 경고잰.length,
    캐시가드통과율: 비율(캐시잰.filter((p) => p.매니페스트.캐시가드 === 'ok').length, 캐시잰.length),
    캐시가드미측정편수: 마감.length - 캐시잰.length,
    검토준비미측정편수: 마감.filter((p) => p.매니페스트.검토준비 === null).length,
    평균렌더크기MB: 크기들.length ? Math.round(크기들.reduce((s, x) => s + x, 0) / 크기들.length / 1e5) / 10 : null,
  };

  // 관문 본보기 후보 — 좋음: 지문이 이어진 72시간 상위 25%(표본이 없으면 비움, 결함 기록이 있는 편은 뺀다) · 나쁨: 입모양 걸림 · 최종 확인 흠 ·
  // 마감 검토 준비 안 됨. 같은 편이 좋음 · 나쁨에 함께 들지 않고, 20자리는 좋음 12 · 나쁨 8로 나눠 남는 자리를 다른 쪽이 채운다(12-07 B2)
  // 매니페스트를 가릴 수 없는 편은 본보기 판정을 보류한다(12-07 GC11). 입모양은 확정 영상 기록이 있고 최종 확인이 통과면 그 기록으로(12-07 GC10)
  // 좋음 후보의 지문해시는 72시간 잇기 결과(연결해시)와 같게, 나쁨 후보는 편의 고른 유효 지문(12-07 v2 확인 검수 GD8)
  const 해시of = (p) => 연결해시.get(p.이름) || p.지문해시 || null;
  const 판정편 = 편들.filter((p) => !p.매니페스트보류);
  // 입모양 확정본을 가릴 수 없는 편(같은 이름 옛 기록 여럿)은 입모양 사유를 내지 않고 좋음 후보에서도 뺀다(12-07 v2 확인 검수 GD10)
  // 최종 입모양이 미측정인데 초안 걸림이 있는 편도 좋음 후보로 내세우지 않는다(나쁨 사유도 아님, 12-07 v3 확인 검수 GE6)
  const 보류편 = new Set(편들.filter((p) => p.매니페스트보류 || p.입모양보류 || (p.최종입모양 === null && p.입모양?.걸림 > 0)).map((p) => p.이름));
  const 나쁨 = 판정편.map((p) => {
    const 사유 = [];
    // 최종 입모양 미측정(null — 확정 해시에 이어진 기록 없음)이면 초안 걸림을 사유로 끌어오지 않는다(12-07 v3 확인 검수 GE6)
    const 입걸림 = p.최종입모양 === null ? 0 : p.최종확인 === '통과' && p.입모양보류 ? 0 : p.최종확인 === '통과' && p.최종입모양 ? p.최종입모양.걸림 : p.입모양?.걸림;
    if (입걸림) 사유.push(`입모양 걸림 ${입걸림}`);
    if (p.최종확인 && !['통과', '작은 흠'].includes(p.최종확인)) 사유.push(`최종 확인 「${p.최종확인}」`);
    if (p.매니페스트 && p.매니페스트.검토준비 === false) 사유.push('납품 매니페스트 검토 준비 안 됨');
    return 사유.length ? { 이름: p.이름, 편: p.공개, 판정: '나쁨', 사유: 사유.join(' · '), 지문해시: 해시of(p) } : null;
  }).filter(Boolean);
  const 결함편 = new Set(나쁨.map((x) => x.이름));
  for (const x of 나쁨) delete x.이름;
  const 좋음 = 성.상위이름.filter((이름) => !결함편.has(이름) && !보류편.has(이름)).map((이름) => 편들.find((p) => p.이름 === 이름)).filter(Boolean)
    .map((p) => ({ 편: p.공개, 판정: '좋음', 사유: `72시간 조회 상위 25%(${편별.get(p.이름).조회}회 · ${성.요약.상태})`, 지문해시: 연결해시.get(p.이름) || null }));
  const 관문본보기후보 = 본보기나눔(좋음, 나쁨);

  // 적용 규칙(최대 6) — 관측 상위 예방 규칙 셋 + 기본 실사 규칙, 겹치면 뺀다
  const 기본규칙 = [
    예방['입모양-밀림'],
    `첫 3초 안에 소리 사건 하나 — 미디어 지문(tools/미디어지문.js)으로 확인한다(${권장상한초}초 상한은 LAB 몽골어 오팔린 학습 편에만, PULSE 광고 · 공모전 30초 납품본 제외)`,
    예방['AE-경고'],
  ];
  const 표본규칙 = 성.요약.상태 === '유의미' ? '72시간 상위 25% 편의 지문(컷 간격 · 첫 3초 · 무음 비율)을 다음 편 출발값으로 견준다(규칙 확정은 사람이)'
    : `성과 신호는 가설단계(표본 ${성.요약.표본수}/${최소표본}) — 성과로 규칙을 바꾸지 않고 기계 검사 시행착오만 적용한다`;
  const PULSE적용규칙 = [...new Set([...관측.slice(0, 3).map((x) => x.예방규칙), ...기본규칙, 표본규칙])].slice(0, 6);

  const 판 = 지움({
    판: 1,
    스키마,
    스캔편수: 편들.length,
    자료있는편수: 편들.filter((p) => p.자료.length).length,
    표본상태: 성.요약.상태,
    시행착오상위,
    컷통계,
    성과지문요약: 성.요약,
    포맷별성적,
    어도비마감통계,
    관문본보기후보,
    PULSE적용규칙,
    만족사례,
    실사핵심흠: 실사흠,
  });
  // 이번 수집이 스캔한 편의 공개 이름(열거 안 됨 — 파일에는 안 쓰고, 불완전 수집 방어가 앞 판의 편이 빠졌는지 본다, 12-07 v3 확인 검수 GE1)
  Object.defineProperty(판, '편공개들', { value: 지움(편들.map((p) => p.공개)), enumerable: false });
  return 판;
}

// 좋음 최대 12 · 나쁨 최대 8, 남는 자리는 다른 쪽에서 채워 모두 20
function 본보기나눔(좋음, 나쁨, 상한 = 본보기상한) {
  let g = Math.min(좋음.length, 상한.좋음);
  let b = Math.min(나쁨.length, 상한.나쁨);
  let 남음 = 상한.전체 - g - b;
  const 더g = Math.min(좋음.length - g, 남음); g += 더g; 남음 -= 더g;
  b += Math.min(나쁨.length - b, 남음);
  return [...좋음.slice(0, g), ...나쁨.slice(0, b)];
}

// 같은 파일인가 — 있으면 실제 경로로, 윈도는 대소문자를 가리지 않는다
function 같은경로(a, b) {
  const 풀 = (p) => { const r = path.resolve(p); try { return fs.realpathSync.native(r); } catch { return r; } };
  const x = 풀(a); const y = 풀(b);
  return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y;
}
// --출력이 읽는 파일과 겹치면 쓰지 않고 멈춘다(12-07 GB3 — 성과 장부 · 만족 사례를 학습 JSON으로 덮어쓰고 종료 0이었다)
function 겹침검사(출력, 입력들) {
  const 겹친 = [...입력들].filter(Boolean).find((f) => 같은경로(출력, f));
  if (겹친) throw new Error(`--출력(${path.basename(출력)})이 읽는 파일(${path.basename(겹친)})과 같다 — 원본을 덮어쓰지 않는다. 다른 출력 경로를 준다`);
}

// 학습 결과물인가 — 스키마가 맞거나, 스키마 전 옛 판 1 모양(판 1 · 시행착오상위 · PULSE적용규칙 배열)
function 학습결과물인가(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return false;
  if (x.스키마 === 스키마) return true;
  return x.스키마 === undefined && x.판 === 1 && Array.isArray(x.시행착오상위) && Array.isArray(x.PULSE적용규칙);
}
// 출력마다 OS 잠금(<출력>.lock.sqlite) — 수집 시작부터 원자 교체가 끝날 때까지 잡는다. 같은 프로세스에서 이미 잡은 출력이면 다시 잡지 않는다
// (SQLite 잠금은 연결마다라 겹쳐 잡으면 스스로 막힌다, 12-07 v2 확인 검수 GD6)
const 잠금기다림ms = 30_000;
const 잡은잠금 = new Map(); // 실제 출력 경로 → { 손잡이, 겹 }
const 잠금열쇠 = (출력) => path.resolve(출력);
function 출력잠그기(출력, { 기다림ms = 잠금기다림ms } = {}) {
  const 열쇠 = 잠금열쇠(출력);
  const 있음 = 잡은잠금.get(열쇠);
  if (있음) { 있음.겹 += 1; return { 지키기: () => 있음.손잡이.지키기(), 풀기: () => { 있음.겹 -= 1; if (!있음.겹) { 잡은잠금.delete(열쇠); 있음.손잡이.풀기(); } } }; }
  const 손잡이 = OS잠금(`${열쇠}.lock.sqlite`, { 기다림ms });
  if (손잡이.busy) throw new Error(`--출력(${path.basename(출력)})을 다른 수집이 쓰는 중이다(${Math.round(기다림ms / 1000)}초 기다림) — 끝난 뒤 다시 돌린다`);
  const 칸 = { 손잡이, 겹: 1 };
  잡은잠금.set(열쇠, 칸);
  return { 지키기: () => 손잡이.지키기(), 풀기: () => { 칸.겹 -= 1; if (!칸.겹) { 잡은잠금.delete(열쇠); 손잡이.풀기(); } } };
}
function 잠그고(출력, 일, 선택) {
  const 잠금 = 출력잠그기(출력, 선택);
  try { return 일(잠금); } finally { 잠금.풀기(); }
}

// 불완전 수집 방어(12-07 v3 확인 검수 GE1 · GD3) — 잠그고(출력) 안에서 쓰기 전에 부른다(CLI 수집 · 게시성과.js 같은 함수).
// 지금 공개 파일(학습 결과물)보다 새 수집의 자료있는편수 · 스캔편수가 적거나, 앞 판에 있던 공개 편(시행착오 최근편 · 본보기 후보)이
// 이번에 스캔한 편에 없으면 { 까닭, 앞편수, 새편수 } — 부르는 쪽은 앞 파일과 그 수집 시각을 그대로 둔다. 파일이 없거나(처음 만듦)
// 학습 결과물이 아니면 null(쓰기가 따로 가린다). CLI는 --덮어쓰기로 넘긴다.
function 줄어듦검사(결과, 출력) {
  let 앞;
  try { 앞 = JSON.parse(fs.readFileSync(출력, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; }
  if (!학습결과물인가(앞)) return null;
  const 까닭 = [];
  for (const k of ['자료있는편수', '스캔편수']) {
    const a = 수(앞[k]); const b = 수(결과?.[k]);
    if (a !== null && b !== null && b < a) 까닭.push(`${k} ${a} → ${b}`);
  }
  if (결과 && Array.isArray(결과.편공개들)) {
    const 지금편 = new Set(결과.편공개들);
    const 앞편 = [...(Array.isArray(앞.시행착오상위) ? 앞.시행착오상위 : []).map((x) => x?.최근편), ...(Array.isArray(앞.관문본보기후보) ? 앞.관문본보기후보 : []).map((x) => x?.편)];
    const 사라진 = [...new Set(앞편.filter((x) => typeof x === 'string' && x))].filter((x) => !지금편.has(x)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    if (사라진.length) 까닭.push(`앞 판의 편 ${사라진.length}개가 이번 수집에 없다(${사라진.slice(0, 3).join(', ')}${사라진.length > 3 ? ' …' : ''})`);
  }
  return 까닭.length ? { 까닭, 앞편수: 수(앞.자료있는편수), 새편수: 수(결과?.자료있는편수) } : null;
}

// 내용이 같으면 앞 파일의 갱신시각 · 바이트를 그대로 두고 쓰지 않는다(같은 입력 → 같은 파일). 돌려주는 판에 「바뀜」(열거 안 됨)을 단다(12-07 GA6 · CC4).
// 이미 있는 출력 파일은 학습 결과물이거나 빈 파일일 때만 덮어쓴다(12-07 GC2).
// 수집이 성공하면 git 밖(<뿌리>/.tmp/)에 마지막수집시각을, 실제로 쓴 때만 쓴 글의 SHA-256을 남긴다(tools/lib/실사학습상태.js —
// 영상기준.js · 게시성과.js · 받기.cjs가 읽는다, 12-07 v2 확인 검수 GA8 · CB5 · CD1 · GD14). 상태 기록 실패는 쓰기를 막지 않는다.
//   쓰기(결과, 출력, 지금 = new Date(), { 뿌리 = 모듈 기본 뿌리, 기다림ms } = {})
function 쓰기(결과, 출력, 지금 = new Date(), { 뿌리: 상태뿌리 = 뿌리, 기다림ms = 잠금기다림ms } = {}) {
  return 잠그고(출력, (잠금) => {
    let 앞글 = null;
    let 앞버퍼 = null;
    try { 앞버퍼 = fs.readFileSync(출력); 앞글 = 앞버퍼.toString('utf8'); } catch (e) { if (e.code !== 'ENOENT') throw new Error(`--출력(${path.basename(출력)})을 읽지 못했다 — ${e.code || e.message}`); }
    let 앞 = null;
    if (앞글 !== null && 앞글.replace(/^\uFEFF/, '').trim()) {
      try { 앞 = JSON.parse(앞글.replace(/^\uFEFF/, '')); } catch { 앞 = null; }
      if (!학습결과물인가(앞)) throw new Error(`--출력(${path.basename(출력)})이 실사 학습 결과물(${스키마})이 아니다 — 원본을 덮어쓰지 않는다. 다른 출력 경로를 준다`);
    }
    const 본문 = (x) => { const { 갱신시각, ...나머지 } = x || {}; return JSON.stringify(나머지); };
    const 같음 = Boolean(앞 && 본문(앞) === 본문(결과));
    const 시각 = 같음 && typeof 앞.갱신시각 === 'string' ? 앞.갱신시각 : 지금.toISOString();
    const 판 = { 판: 결과.판, 갱신시각: 시각, ...결과 };
    const 글 = JSON.stringify(판, null, 2) + '\n';
    // 내용이 같으면(줄끝 · BOM · 들여쓰기만 다른 것도) 바이트를 건드리지 않는다(12-07 v2 확인 검수 GA8 · CB5)
    const 바뀜 = !같음 && (앞글 === null || 앞글.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n') !== 글);
    if (바뀜) {
      fs.mkdirSync(path.dirname(출력), { recursive: true });
      const 임시 = `${출력}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      fs.writeFileSync(임시, 글);
      try { 잠금.지키기(); fs.renameSync(임시, 출력); } catch (e) { try { fs.unlinkSync(임시); } catch { /* 이미 없음 */ } throw e; }
    }
    const 지금시각 = new Date();
    // 실제로 쓴 때만 만든 글(글)의 SHA-256을 도구 몫으로 적는다 — 쓰지 않은 회차에 디스크를 다시 읽어 사람이 고친 바이트를 도구 몫으로
    // 적지 않는다(쓰지 않으면 마지막수집시각만, 12-07 v3 확인 검수 GC7 · GD1)
    if (바뀜) { try { 학습상태.마지막쓰기기록(상태뿌리, 출력, 학습상태.sha256(Buffer.from(글, 'utf8')), 지금시각); } catch { /* 비차단 */ } }
    try { 학습상태.마지막수집기록(상태뿌리, 출력, 지금시각); } catch { /* 비차단 */ }
    Object.defineProperty(판, '바뀜', { value: 바뀜, enumerable: false });
    return 판;
  }, { 기다림ms });
}

// 영상기준.js가 쓰는 짧은 요약(없거나 깨진 파일이면 null)
function 요약줄(판) {
  if (!판 || typeof 판 !== 'object') return null;
  const 착오 = (Array.isArray(판.시행착오상위) ? 판.시행착오상위 : []).filter((x) => x && x.열쇠).slice(0, 3);
  const 규칙 = (Array.isArray(판.PULSE적용규칙) ? 판.PULSE적용규칙 : []).filter((x) => typeof x === 'string' && x.trim()).slice(0, 4);
  const s = 판.성과지문요약 && typeof 판.성과지문요약 === 'object' ? 판.성과지문요약 : null;
  if (!착오.length && !규칙.length && !s) return null;
  const 표본글 = s && (s.성과표본수 != null || s.지문표본수 != null) ? ` · 성과 표본 ${s.성과표본수 ?? '?'}편 · 지문 표본 ${s.지문표본수 ?? '?'}편` : '';
  const 성과글 = s ? `표본 ${s.표본수 ?? '?'}편 · ${s.상태 || 판.표본상태 || '?'}${표본글}${s.상위25중앙 != null ? ` · 상위25% 중앙 ${s.상위25중앙}회` : ''}${s.하위25중앙 != null ? ` · 하위25% 중앙 ${s.하위25중앙}회` : ''}${s.권고 ? ` — ${s.권고}` : ''}` : null;
  // 상위 · 하위 25% 묶음 지문(12-07 GC14)
  const 묶음글 = (x) => (x && typeof x === 'object' ? `유효 ${x.유효표본수 ?? 0}편 · 컷 간격 중앙 ${x.컷간격중앙초 ?? '?'}초 · 첫 3초 소리 ${x.첫3초소리비율 ?? '?'} · 무음 ${x.무음비율 ?? '?'}` : null);
  const 지문글 = s && (s.상위25지문 || s.하위25지문) ? `상위25% ${묶음글(s.상위25지문) || '없음'} / 하위25% ${묶음글(s.하위25지문) || '없음'}` : null;
  // 입모양 컷 통계(12-07 v2 확인 검수 GD15) — 착오 항목의 컷통계와 함께 기획 참고 블록으로 넘긴다
  const 컷통계 = 판.컷통계 && typeof 판.컷통계 === 'object' ? 판.컷통계 : null;
  return { 표본상태: 판.표본상태 || s?.상태 || null, 갱신시각: 판.갱신시각 || null, 스캔편수: 판.스캔편수 ?? null, 착오, 규칙, 성과글, 지문글, 컷통계,
    성과표본수: s?.성과표본수 ?? null, 지문표본수: s?.지문표본수 ?? null, 상위25지문: s?.상위25지문 ?? null, 하위25지문: s?.하위25지문 ?? null };
}

const 컷글 = (c) => (c && typeof c === 'object' ? ` · 검사 ${c.검사컷수 ?? '?'}컷 중 ${c.걸림컷수 ?? '?'}컷 · 재검사 해소 ${c.재검사해소편수 ?? '?'}편` : '');
function 요약글(판) {
  const r = 요약줄(판);
  if (!r) return '실사 학습 파일이 비었거나 읽지 못했다 — node tools/실사학습환류.js 수집을 먼저 돌린다';
  return [`PULSE 실사 학습 · 갱신 ${r.갱신시각 || '?'} · 스캔 ${r.스캔편수 ?? '?'}편 · ${r.표본상태 || '?'}`,
    '시행착오 상위', ...(r.착오.length ? r.착오.map((x, i) => `  ${i + 1}. ${x.열쇠} (${x.출처} · ${x.횟수}편${컷글(x.컷통계)}${x.최근편 ? ` · 최근 ${x.최근편}` : ''}) — ${x.예방규칙}`) : ['  (아직 없음)']),
    ...(r.컷통계 ? [`입모양 컷 통계  검사 ${r.컷통계.검사컷수 ?? '?'}컷 · 걸림 ${r.컷통계.걸림컷수 ?? '?'}컷 · 재검사로 풀린 편 ${r.컷통계.재검사해소편수 ?? '?'}편`] : []),
    '적용 규칙', ...r.규칙.map((x, i) => `  ${i + 1}. ${x}`),
    ...(r.성과글 ? ['성과 지문', `  ${r.성과글}`] : []),
    ...(r.지문글 ? [`  ${r.지문글}`] : [])].join('\n');
}

// 하위 명령마다 받는 선택(12-07 B4 — 「수집 --파일」 · 「요약 --출력」이 조용히 무시돼 엉뚱한 파일을 읽거나 썼다)
const 받는선택 = Object.freeze({
  수집: ['--폴더', '--성과', '--만족사례', '--흠갈래', '--출력', '--덮어쓰기', '--json'],
  요약: ['--파일', '--json'],
  본보기후보: ['--폴더', '--성과', '--만족사례', '--흠갈래', '--json'],
});
const 선택칸 = { '--폴더': '폴더', '--성과': '성과', '--만족사례': '만족사례', '--흠갈래': '흠갈래', '--출력': '출력', '--파일': '파일' };
function 인자(argv) {
  const o = { 명령: argv[0], 폴더: null, 성과: null, 만족사례: null, 흠갈래: null, 출력: null, 파일: null, json: false, 덮어쓰기: false };
  if (!Object.hasOwn(받는선택, String(o.명령))) throw Error('명령은 수집 · 요약 · 본보기후보 가운데 하나');
  for (let i = 1; i < argv.length; i += 1) {
    const a = argv[i];
    if (!(a in 선택칸) && a !== '--json' && a !== '--덮어쓰기') throw Error(`모르는 선택 ${a}`);
    if (!받는선택[o.명령].includes(a)) throw Error(`${o.명령}에는 ${a}를 쓰지 않는다(받는 선택: ${받는선택[o.명령].join(' ')})`);
    if (a === '--json') { o.json = true; continue; }
    if (a === '--덮어쓰기') { o.덮어쓰기 = true; continue; }
    const v = argv[++i];
    if (!v || v.startsWith('--')) throw Error(`${a} 뒤에 경로를 준다`);
    o[선택칸[a]] = v;
  }
  return o;
}

// opts.뿌리: 기본 입력 · 출력 · git 밖 상태를 찾을 뿌리(시험은 임시 뿌리를 넣어 공용 작업본을 건드리지 않는다, 12-07 v2 확인 검수 GB4 · CB7)
function main(argv, { 출력줄 = console.log, 오류줄 = console.error, 지금 = () => new Date(), 뿌리: 주입뿌리 = null } = {}) {
  const 뿌리 = 주입뿌리 ? path.resolve(주입뿌리) : 모듈뿌리;
  let o;
  try { o = 인자(argv); } catch (e) {
    오류줄(`${e.message}\n사용: node tools/실사학습환류.js 수집 [--폴더 <docs/마케팅>] [--성과 <게시성과.jsonl>] [--만족사례 <장부.md>] [--흠갈래 <흠갈래.json>] [--출력 <PULSE_실사학습.json>] [--덮어쓰기] [--json]\n      node tools/실사학습환류.js 요약 [--파일 <PULSE_실사학습.json>] [--json]\n      node tools/실사학습환류.js 본보기후보 [--폴더 <docs/마케팅>] [--성과 <게시성과.jsonl>] [--json]`);
    return 2;
  }
  const 풀기 = (p, d) => path.resolve(p || path.join(뿌리, d));
  try {
    if (o.명령 === '요약') {
      const 판 = json읽기(풀기(o.파일, 기본.출력));
      if (!판) { 오류줄(`실사 학습 파일을 읽지 못했다 — node tools/실사학습환류.js 수집을 먼저 돌린다`); return 1; }
      // 요약을 만들 수 없는 JSON({} 등)은 null · 종료 0이 아니라 오류(12-07 GC17)
      const 줄 = 요약줄(판);
      if (!줄) { 오류줄('실사 학습 파일에 요약할 내용이 없다(시행착오상위 · PULSE적용규칙 · 성과지문요약 없음) — node tools/실사학습환류.js 수집을 다시 돌린다'); return 1; }
      출력줄(o.json ? JSON.stringify(줄, null, 2) : 요약글(판));
      return 0;
    }
    // 기본(공용) 입력을 바꿨는데 --출력이 없으면 공용 PULSE_실사학습.json을 덮지 않고 멈춘다(12-07 GC3)
    if (o.명령 === '수집' && !o.출력) {
      const 바뀐 = [['폴더', 기본.폴더], ['성과', 기본.성과], ['만족사례', 기본.만족사례], ['흠갈래', 기본.흠갈래]]
        .some(([k, d]) => o[k] && !같은경로(path.resolve(o[k]), path.join(뿌리, d)));
      if (바뀐) { 오류줄('기본 입력을 바꿀 때는 --출력 <경로>를 함께 지정한다'); return 2; }
    }
    const 입력 = { 폴더: 풀기(o.폴더, 기본.폴더), 성과파일: 풀기(o.성과, 기본.성과), 사례파일: 풀기(o.만족사례, 기본.만족사례), 흠파일: 풀기(o.흠갈래, 기본.흠갈래) };
    const 읽은 = new Set();
    if (o.명령 === '본보기후보') {
      const 결과 = 모으기({ ...입력, 읽은 });
      출력줄(o.json ? JSON.stringify(결과.관문본보기후보, null, 2)
        : (결과.관문본보기후보.length ? 결과.관문본보기후보.map((x) => `${x.판정} · ${x.편} · ${x.사유}${x.지문해시 ? ` · ${x.지문해시}` : ''}`).join('\n') : `본보기 후보 없음(스캔 ${결과.스캔편수}편 · ${결과.표본상태})`));
      return 0;
    }
    const 출력 = 풀기(o.출력, 기본.출력);
    // 수집 시작부터 원자 교체까지 출력 잠금을 쥔다(12-07 v2 확인 검수 GD6). 불완전 수집이면 앞 파일 · 수집 시각을 두고 멈춘다(--덮어쓰기로 넘김, GE1)
    let 줄어듦 = null;
    const 판 = 잠그고(출력, () => {
      const 결과 = 모으기({ ...입력, 읽은 });
      겹침검사(출력, [입력.성과파일, 입력.사례파일, 입력.흠파일, ...읽은]);
      줄어듦 = o.덮어쓰기 ? null : 줄어듦검사(결과, 출력);
      return 줄어듦 ? null : 쓰기(결과, 출력, 지금(), { 뿌리 });
    });
    if (줄어듦) { 오류줄(`실사 학습 수집이 불완전해 보여 ${path.basename(출력)}을(를) 덮어쓰지 않았다(${줄어듦.까닭.join(' · ')}) — 기록을 확인하고, 정말 줄었으면 --덮어쓰기로 다시 돌린다`); return 1; }
    출력줄(o.json ? JSON.stringify(판, null, 2) : `${요약글(판)}\n→ ${path.relative(뿌리, 풀기(o.출력, 기본.출력)).split(path.sep).join('/')}`);
    return 0;
  } catch (e) { 오류줄(`실사 학습 환류가 멈췄다: ${e.message}`); return 1; }
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { 모으기, 편읽기, 준비읽기, 입원인셈, 출력잠그기, 잠그고, 줄어듦검사, 편목록, 실사편인가, 포맷of, 성과요약, 사례읽기, 흠읽기, 쓰기, 요약줄, 요약글, 지움, main, 인자, 겹침검사, 같은경로, 본보기나눔,
  학습결과물인가, 오팔린학습편인가, 비공개편인가, 익명이름, 매니페스트고르기, 기본, 뿌리, 포맷들, 최소표본, 스키마 };
