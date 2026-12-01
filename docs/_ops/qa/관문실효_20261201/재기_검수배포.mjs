// 관문 실효 재기(검수 도구 안의 관문 + 배포 · 공개 관문) — 2026-12-01 일회용.
// 이미 남은 기록만 읽는다: 공용 작업본 .tmp/검수(+ 자동 정리가 옮긴 D:/SYNK_정리대기/<날짜>/검수) · .tmp/공개후보 · .tmp/company-*,
// 공개본 저장소(gh api, 읽기). 관문 도구는 돌리지 않는다. 쓰기는 이 폴더의 결과_검수배포.json 하나.
//   node 재기_검수배포.mjs [--gh안함]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const 공용 = 'C:/Users/q1212/Documents/SYNK-appsscript';
const 정리대기 = 'D:/SYNK_정리대기';
const 창시작 = '2026-10-31T15:00:00Z'; // 2026-11-01 00:00 KST
const 공개본 = 'unmet23-lab/synk-policy';
const 창 = Date.parse(창시작), 안 = t => Date.parse(t || '') >= 창;
const 읽기 = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const 목록 = d => { try { return fs.readdirSync(d); } catch { return []; } };
const 셈 = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; return o; };
const tmp = path.join(공용, '.tmp'), 뿌리 = path.join(tmp, '검수');

// ── 1. 검수 묶음(<뿌리>/<이름>/묶음.json · 지적표.json · 보고.md · 검수자 답). 같은 이름은 지금 자리의 것을 쓴다.
const 뿌리들 = [뿌리, ...목록(정리대기).map(d => path.join(정리대기, d, '검수')).filter(d => fs.existsSync(d))];
const 모두 = new Map(), 자리 = { 지금: 0, 정리대기: 0, 창밖: 0, 묶음없는폴더: 0 };
for (const [i, r] of 뿌리들.entries()) for (const n of 목록(r)) {
  const 폴더 = path.join(r, n), j = 읽기(path.join(폴더, '묶음.json'));
  if (!j || !j.만든때) { 자리.묶음없는폴더++; continue; }
  const 열쇠 = j.이름 || n;
  if (모두.has(열쇠)) continue;
  모두.set(열쇠, { 폴더, j });
  if (!안(j.만든때)) 자리.창밖++; else 자리[i ? '정리대기' : '지금']++;
}
const 묶음들 = new Map([...모두].filter(([, x]) => 안(x.j.만든때)));
const 검 = { 준비: 0, 다시: 0, 합침: 0, 종류: {}, 작성자: {}, 설계검토: 0, 설계검토_준비: 0, 설계검토_다시: 0, 설계검토기록: new Set(), 경고: 0,
  화면첫묶음: 0, 함께올림: 0, 함께올림_없으면막힘: 0, 끝판: 0, 시험결과받음: 0, 시험결과받음_1123뒤: 0, 시험돌림: 0, 시험없음: 0, 시험실패있음: 0, 생성물: 0, 배포후보: {}, 후보캡처: 0, 가져온캡처: 0,
  카본작성화면: 0, 페이블생략_첫판: 0, 페이블생략_다시: 0, 페이블자료: 0, 페이블다시뜸: 0, 준비뒤커밋있음: 0, 지적: {}, P0P1: 0, 처리_P0P1: {}, 한계닫음: {}, 재확인: {},
  집계함: 0, 배포조건: {}, 미충족사유: {}, 미충족_파일해시: 0, 답: 0, 답상태: {}, 답_다른입력: 0, 답_검증오류: 0, 답_표식틀림: 0, 답_빠진항목: 0, 주별: {} };
const 사유갈래 = s => /끝 판을 Claude/.test(s) ? '끝 판 미확인' : /Fable 최종 검수 미완료|Fable 대체|Fable 검수로 대신|^Fable:/.test(s) ? 'Fable 최종 미완료 · 오류'
  : /미전송|검수 미완료|미완료/.test(s) ? '필수 · 다시 검수 미완료(미전송 포함)' : /미해결/.test(s) ? 'P0·P1 미해결' : /다른 입력|입력이 다르/.test(s) ? '다른 입력'
  : /합침/.test(s) ? '합침 대조' : /생성물/.test(s) ? '생성물' : /검수 뒤 파일 변경|바뀐 부분만 다시 검수|자료 변경/.test(s) ? '검수 뒤 파일 바뀜'
  : /준비 뒤 바뀌|해시|맞지 않는다|빠졌다|다르다/.test(s) ? '준비 뒤 바뀜 · 해시 불일치' : /효력이 없다/.test(s) ? '최종 판정 효력 없음' : '기타';
for (const { 폴더, j } of 묶음들.values()) {
  const 갈래 = j.갈래 === '합침' ? '합침' : j.갈래 === '델타' ? '다시' : '준비';
  검[갈래]++;
  const 날 = new Date(Date.parse(j.만든때) + 9 * 3600e3).toISOString().slice(0, 10);
  셈(검.주별, 날 < '2026-11-08' ? '11-01~07' : 날 < '2026-11-15' ? '11-08~14' : 날 < '2026-11-22' ? '11-15~21' : 날 < '2026-11-29' ? '11-22~28' : '11-29~12-01');
  if (갈래 === '합침') continue;
  const 대상수 = (j.대상 || []).length, 소스바뀜 = (j.바뀐경로?.소스 || []).length > 0;
  셈(검.종류, j.종류); 셈(검.작성자, j.정책?.작성자 ?? '?'); if (j.종류 === '화면' && 갈래 === '준비') 검.화면첫묶음++;
  if (j.설계검토) { 검.설계검토++; 검[`설계검토_${갈래}`]++; 검.설계검토기록.add(j.설계검토.sha256); }
  if (j.경고) 검.경고++;
  if (j.함께올림) { 검.함께올림++; if (!대상수 && 소스바뀜 && !j.끝판) 검.함께올림_없으면막힘++; }
  if (j.끝판) 검.끝판++;
  if (j.설정?.시험결과) { 검.시험결과받음++; if (날 >= '2026-11-23') 검.시험결과받음_1123뒤++; } else if (j.시험?.명령) 검.시험돌림++; else 검.시험없음++;
  if (j.시험?.실패 > 0) 검.시험실패있음++;
  if (j.설정?.생성물 || j.증명?.생성물) 검.생성물++;
  셈(검.배포후보, j.증명?.배포후보?.종류 ?? '없음');
  if (j.화면?.후후보) 검.후보캡처++; if (j.가져온캡처) 검.가져온캡처++;
  if (j.정책?.작성자 === '카본' && j.종류 === '화면' && 갈래 === '준비') 검.카본작성화면++;
  if (j.정책?.페이블생략) 검[갈래 === '준비' ? '페이블생략_첫판' : '페이블생략_다시']++;
  const 페 = 읽기(path.join(폴더, '페이블자료.json'));
  if (페) { 검.페이블자료++; if (Date.parse(페.때) - Date.parse(j.만든때) > 120e3) 검.페이블다시뜸++; if (페.준비뒤커밋?.수 > 0) 검.준비뒤커밋있음++; }
  for (const x of 읽기(path.join(폴더, '지적표.json'))?.지적 || []) {
    셈(검.지적, `${x.출처}:${x.등급}`); 셈(검.재확인, String(x.재확인 ?? '없음'));
    if (['P0', 'P1'].includes(x.등급)) { 검.P0P1++; 셈(검.처리_P0P1, String(x.처리 ?? '미정')); }
    if (x.처리 === '한계로 닫음') 셈(검.한계닫음, x.등급);
  }
  let 보고 = null; try { 보고 = fs.readFileSync(path.join(폴더, '보고.md'), 'utf8'); } catch { /* 집계 안 함 */ }
  if (보고) {
    검.집계함++; const m = 보고.match(/^- 배포 조건\([^\n]*?\): (충족|미충족 — [^\n]*)$/m);
    if (!m) 셈(검.배포조건, '줄 없음'); else if (m[1] === '충족') 셈(검.배포조건, '충족');
    else { 셈(검.배포조건, '미충족'); const 갈래들 = new Set(m[1].slice(6).split(' / ').map(사유갈래)); for (const k of 갈래들) 셈(검.미충족사유, k); if (갈래들.has('검수 뒤 파일 바뀜') || 갈래들.has('준비 뒤 바뀜 · 해시 불일치')) 검.미충족_파일해시++; }
  }
  const 묶음해시 = Object.fromEntries((j.묶음 || []).map(b => [b.이름, b.sha256]));
  for (const n of 목록(폴더)) {
    const m = n.match(/^(아르곤|GPT|Claude|Fable)-([A-Z0-9]+)\.json$/); if (!m) continue;
    const a = 읽기(path.join(폴더, n)); if (!a) continue;
    검.답++; 셈(검.답상태, String(a.상태 ?? '?'));
    if (a.입력sha256 && 묶음해시[m[2]] && a.입력sha256 !== 묶음해시[m[2]]) 검.답_다른입력++;
    if ((a.검증오류 || []).length) 검.답_검증오류++; if (a.표식맞음 === false) 검.답_표식틀림++; if ((a.빠진항목 || []).length) 검.답_빠진항목++;
  }
}
검.설계검토기록 = 검.설계검토기록.size;
// 사슬: 앞 이름을 따라 머리까지. 길이는 검수 고리 수(합침 고리는 뺀다). 끝 고리가 창 안인 사슬만.
const 뒤있음 = new Set([...모두.values()].map(x => x.j.앞?.이름).filter(Boolean));
const 사슬 = { 수: 0, 길이분포: {}, 가장긴: 0, 앞고리없어끊김: 0, GPT작성백엔드: 0, 그중끝판있음: 0 };
for (const [이름, x] of 묶음들) {
  if (뒤있음.has(이름)) continue;
  let n = 0, 끝판 = false, 지금 = x;
  for (let i = 0; 지금 && i < 300; i++) {
    if (지금.j.갈래 !== '합침') n++; if (지금.j.끝판) 끝판 = true;
    const 앞 = 지금.j.앞?.이름; if (앞 && !모두.has(앞)) 사슬.앞고리없어끊김++;
    지금 = 앞 ? 모두.get(앞) : null;
  }
  사슬.수++; 셈(사슬.길이분포, n >= 10 ? '10+' : n >= 6 ? '6-9' : n >= 4 ? '4-5' : String(n)); 사슬.가장긴 = Math.max(사슬.가장긴, n);
  if (x.j.정책?.작성자 === 'GPT' && x.j.정책?.종류 === '백엔드') { 사슬.GPT작성백엔드++; if (끝판) 사슬.그중끝판있음++; }
}
const 한계승인 = 목록(뿌리).filter(n => /한계승인(?:-\d+)?\.json$/.test(n)).map(n => 읽기(path.join(뿌리, n))).filter(Boolean);
const 한계 = { 기록파일: 한계승인.length, 기록에적힌지적: 한계승인.reduce((s, h) => s + Object.keys(h.지적 || {}).length, 0) };

// ── 2. 공개 후보 폴더(.tmp/공개후보/<이름>/후보.json — 공개.js --후보폴더가 쓴다. 옛 것은 자동 정리가 옮긴다)
const 공개후보 = 목록(path.join(tmp, '공개후보')).filter(n => { try { return fs.statSync(path.join(tmp, '공개후보', n, '후보.json')).mtimeMs >= 창; } catch { return false; } }).length;

// ── 3. 회사 판(.tmp/company-release-queue · company-*qa*/result.json · company-completed-* · company-ha-rest-20261113)
const 회사 = { 줄_완료묶음: 0, 줄_완료판: [], 줄_되돌린묶음: 0, 줄_비운묶음: 0, 되돌린까닭: {}, 줄_되돌린건: 0, 격리시험: { 돈: 0, 통과: 0, 실패: 0 }, 완료봉인: { 수: 0, 꼴: {} }, 릴리스폴더판: new Set(), 쉰뒤_감시기켬: null };
const 줄 = path.join(tmp, 'company-release-queue');
const 까닭갈래 = s => /격리 QA|격리 시험|failed-local|로컬 도구 시험|compat\.test/.test(s) ? '격리 · 로컬 시험' : /디스크|free|여유/.test(s) ? '주 노드 디스크 여유'
  : /지문/.test(s) ? '공용 도구 지문 불일치' : /자동 모드/.test(s) ? '자동 모드 판정기' : /held|멈춤|걸림|불가/.test(s) ? '판 폴더 단계 검사(계약 · 결속 · 단언)' : '기타';
for (const n of 목록(path.join(줄, 'done'))) { const c = 읽기(path.join(줄, 'done', n, 'closed.json')); if (c && 안(c.at)) { 회사.줄_완료묶음++; 회사.줄_완료판.push(c.release); } }
for (const n of 목록(path.join(줄, 'returned'))) {
  const p = path.join(줄, 'returned', n);
  if (!/^batch-/.test(n)) { if (안(읽기(path.join(p, 'returned.json'))?.at)) 회사.줄_되돌린건++; continue; }
  const u = 읽기(path.join(p, 'untaken.json')), b = 읽기(path.join(p, 'batch.json'));
  if (!안(u?.at ?? b?.at)) continue;
  if (u) { 회사.줄_되돌린묶음++; 셈(회사.되돌린까닭, 까닭갈래(u.reason || '')); } else 회사.줄_비운묶음++;
}
for (const n of 목록(tmp)) {
  if (!/^company-/.test(n)) continue;
  const m = n.match(/^company-[a-z-]*?(\d{2,3})-release-/); if (m) 회사.릴리스폴더판.add(+m[1]);
  if (/qa/.test(n)) { const r = 읽기(path.join(tmp, n, 'result.json')); if (r?.schema?.startsWith('synk-company-isolated-local-qa') && 안(r.startedAt)) { 회사.격리시험.돈++; 회사.격리시험[r.ok ? '통과' : '실패']++; } }
  if (/^company-completed-/.test(n)) { const f = path.join(tmp, n, 'completed-release.json'); try { if (fs.statSync(f).mtimeMs >= 창) { 회사.완료봉인.수++; 셈(회사.완료봉인.꼴, /ha-rest/.test(읽기(f)?.schema) ? 'HA 쉬기 꼴' : '재무장 꼴'); } } catch { /* 없음 */ } }
}
회사.릴리스폴더판 = [...회사.릴리스폴더판].sort((a, b) => a - b);
const 쉼 = Date.parse('2026-11-13T13:12:00Z'), 쉼폴더 = path.join(tmp, 'company-ha-rest-20261113'); // 11-13 22:12 KST
if (fs.existsSync(쉼폴더)) 회사.쉰뒤_감시기켬 = 목록(쉼폴더).filter(n => /^controller-start-\d+\.json$/.test(n) && fs.statSync(path.join(쉼폴더, n)).mtimeMs > 쉼).length;

// ── 4. GitHub(읽기): 공개본 커밋 · 배포 점검 · 통합 설치본 검사 단계 · PATH 묶음 명세
const gh = args => execFileSync('gh', ['api', ...args], { encoding: 'utf8', maxBuffer: 64 << 20 });
const 줄들 = s => s.trim().split('\n').filter(Boolean);
let 깃 = null;
if (!process.argv.includes('--gh안함')) try {
  const 커밋 = 줄들(gh(['--paginate', '-X', 'GET', `repos/${공개본}/commits`, '-f', `since=${창시작}`, '-f', 'per_page=100', '--jq', '.[] | {m: .commit.message, d: .commit.committer.date}'])).map(l => JSON.parse(l));
  const 실행수 = (wf, 상태) => +gh(['-X', 'GET', `repos/${공개본}/actions/workflows/${wf}/runs`, '-f', `created=>=${창시작}`, '-f', 'per_page=1', ...(상태 ? ['-f', `status=${상태}`] : []), '--jq', '.total_count']);
  const 워크 = wf => ({ 돈: 실행수(wf), 성공: 실행수(wf, 'success'), 실패: 실행수(wf, 'failure'), 취소: 실행수(wf, 'cancelled') });
  const 설치단계 = {};
  for (const id of 줄들(gh(['-X', 'GET', `repos/${공개본}/actions/workflows/desktop-platform-unified.yml/runs`, '-f', `created=>=${창시작}`, '-f', 'per_page=100', '--jq', '.workflow_runs[].id'])))
    for (const l of 줄들(gh([`repos/${공개본}/actions/runs/${id}/jobs?per_page=100`, '--jq', '.jobs[] | .name as $j | .steps[]? | select(.name | test("^Verify (the mounted installer|the exact packaged Windows)")) | "\\($j) · \\(.conclusion)"']))) 셈(설치단계, l);
  const 뒷걸음 = {};
  const 명세 = 줄들(gh(['--paginate', '-X', 'GET', `repos/${공개본}/commits`, '-f', 'path=path/app/build-manifest.json', '-f', `since=${창시작}`, '-f', 'per_page=100', '--jq', '.[].sha']));
  for (const s of 명세) {
    let r; try { r = JSON.parse(gh([`repos/${공개본}/contents/path/app/build-manifest.json?ref=${s}`, '-H', 'Accept: application/vnd.github.raw'])).regression; } catch { 셈(뒷걸음, '못 읽음'); continue; }
    셈(뒷걸음, !r ? 'regression 칸 없음(관문 전 판)' : r.skipped === undefined ? '공개본과 견줌' : r.skipped === 'not requested' ? '안 견줌(not requested)' : '건너뜀(까닭 있음)');
  }
  깃 = { 공개커밋: 커밋.length, 다시걸기빈커밋: 커밋.filter(c => c.m.startsWith('Pages 다시 걸기 — ')).length, 공개전점검건너뜀: 커밋.filter(c => /\n공개 전 점검 건너뜀: /.test(c.m)).length,
    공개전점검든뒤커밋: 커밋.filter(c => c.d >= '2026-11-08').length, 방문범위든뒤커밋: 커밋.filter(c => c.d >= '2026-11-30T18:00:43Z').length,
    검수이름적은커밋: 커밋.filter(c => /검수 [A-Za-z0-9가-힣][\w가-힣.-]{3,}/.test(c.m)).length,
    배포점검: 워크('site-check.yml'), 페이지배포: 워크('328343952'), 통합설치본: 워크('desktop-platform-unified.yml'), 통합설치본_검사단계: 설치단계, PATH명세커밋: 명세.length, PATH뒷걸음: 뒷걸음 };
} catch (e) { 깃 = null; console.error(`gh 못 읽음: ${String(e.message).slice(0, 200)}`); }

// ── 5. 관문마다 한 줄. 숫자를 못 재면 null. 「막은횟수」는 기록이 남은 것만 센다.
const 다시준비 = 검.준비 + 검.다시, 검자리 = '.tmp/검수/<묶음>/묶음.json(+ D:/SYNK_정리대기/<날짜>/검수)';
const 흔적없음 = '막을 때 도구가 throw로 끝나 파일이 남지 않는다. 막은 횟수는 세션 기록 쪽에서만 볼 수 있다.';
const g = 깃 || {}, 값 = v => (v === undefined ? null : v);
const 줄하나 = (관문, 담당도구, 돈횟수, 막은횟수, 넘긴횟수, 잰방법, 기록자리, 한계글, 덧) => ({ 관문, 담당도구, 돈횟수: 값(돈횟수), 막은횟수: 값(막은횟수), 넘긴횟수: 값(넘긴횟수), 잰방법, 기록자리, 한계: 한계글, ...(덧 ? { 덧 } : {}) });
const 관문 = [
  줄하나('1 설계 관문', 'tools/검수묶음.mjs 준비 · 다시', 다시준비, null, 검.설계검토, '돈: 성공한 준비 · 다시 묶음 수(하한). 넘긴: 묶음.json에 설계검토 칸이 있는 묶음(걸렸고 --설계검토 기록으로 지나감)', 검자리, 흔적없음, { 넘긴_준비: 검.설계검토_준비, 넘긴_다시: 검.설계검토_다시, 쓰인설계검토기록_고유: 검.설계검토기록, 두회차연달아_경고묶음: 검.경고 }),
  줄하나('2 P0·P1 없이 소스만 고친 다시 거절', 'tools/검수묶음.mjs 다시', 검.다시, null, 검.함께올림_없으면막힘, '돈: 성공한 다시 묶음 수(하한). 넘긴: 함께올림 칸이 있고 다시 볼 지적 0건 · 소스 바뀜 · 끝판 아님인 묶음', 검자리, 흔적없음, { 함께올림칸_전체: 검.함께올림 }),
  줄하나('3 끝 판', 'tools/검수묶음.mjs 다시 --끝판 · 확인 · 집계', 검.끝판, 값(검.미충족사유['끝 판 미확인'] ?? 0), 0, '돈: 끝판 칸이 있는 다시 묶음 수. 막은: 마지막 집계(보고.md)의 미충족 까닭이 끝 판 미확인인 묶음 수', `${검자리} · 보고.md`, '보고.md는 마지막 집계만 남는다. 확인 · 공개 · 배포 도구가 막은 횟수는 흔적이 없다. 넘기기 인자가 없다.', { GPT작성백엔드사슬: 사슬.GPT작성백엔드, 그중끝판고리있음: 사슬.그중끝판있음 }),
  줄하나('4 합침 고리', 'tools/검수묶음.mjs 다시 --합침만', 검.합침, null, 0, '돈: 갈래가 합침인 묶음 수(이어진 것만)', 검자리, `${흔적없음} 넘기기 인자가 없다.`),
  줄하나('5 재확인 집계', 'tools/검수묶음.mjs 집계 · 확인', 검.집계함, 값(검.배포조건['미충족'] ?? 0), 0, '돈: 보고.md가 있는 묶음 수(집계를 한 번 이상 돌림). 막은: 마지막 집계의 배포 조건이 미충족인 묶음 수', '.tmp/검수/<묶음>/보고.md', '집계를 몇 번 돌렸는지, 확인 명령이 몇 번 막았는지는 남지 않는다. 미충족 묶음은 뒤에 다시 검수 고리로 풀렸을 수 있다.', { 미충족까닭_갈래별묶음수: 검.미충족사유, 지적표_재확인칸: 검.재확인, 검수자답: 검.답, 답_상태: 검.답상태, 답_다른입력: 검.답_다른입력, 답_검증오류: 검.답_검증오류, 답_표식틀림: 검.답_표식틀림, 답_빠진항목: 검.답_빠진항목 }),
  줄하나('6 Fable 최종 자료의 끝', 'tools/검수묶음.mjs 페이블', 검.페이블다시뜸, null, 0, '돈: 페이블자료.json의 때가 준비보다 2분 넘게 뒤인 묶음 수(다시 뜬 것의 하한)', '.tmp/검수/<묶음>/페이블자료.json', `${흔적없음} 페이블자료.json은 준비 때도 쓰고 덮어써서 명령 횟수가 남지 않는다.`, { 페이블자료있는묶음: 검.페이블자료, 준비뒤커밋이있던묶음: 검.준비뒤커밋있음 }),
  줄하나('7 받은 시험 결과(TAP 셈 줄)', 'tools/검수묶음.mjs 준비 · 다시 · 페이블 --시험결과', 검.시험결과받음_1123뒤, null, 0, '돈: 관문이 든 11-23부터 시험결과를 받아 선 묶음 수', 검자리, 흔적없음, { 창전체_시험결과받은묶음: 검.시험결과받음, 도구가시험돌린묶음: 검.시험돌림, 시험없는묶음: 검.시험없음, 실패가적힌묶음: 검.시험실패있음 }),
  줄하나('8 검수 파일 내용과 모드', 'tools/lib/검수증명.mjs', 다시준비, 검.미충족_파일해시, 0, '돈: 준비 · 다시가 설 때마다 자동으로 돈다(하한). 막은: 마지막 집계의 미충족 까닭이 검수 뒤 파일 바뀜이거나 해시 불일치인 묶음 수', `${검자리} · 보고.md`, '확인 · 집계 · 공개 때 돈 횟수는 남지 않는다. 고친 뒤 다시 검수로 이어진 묶음도 마지막 집계가 그 상태면 센다.'),
  줄하나('9 생성물 칸', 'tools/검수묶음.mjs 준비 --생성물 · tools/lib/검수생성물.mjs', 검.생성물, 값(검.미충족사유['생성물'] ?? 0), 0, '돈: 생성물 칸이 있는 묶음 수. 막은: 마지막 집계의 미충족 까닭에 생성물이 든 묶음 수', 검자리, '준비가 멈춘 횟수는 흔적이 없다. 넘기기 인자가 없다.'),
  줄하나('10 synk.im 후보 캡처 거절', 'tools/검수묶음.mjs', 검.후보캡처, null, 0, '돈: 화면 칸에 끼운 후보(후후보)가 적힌 묶음 수', 검자리, 흔적없음, { 캡처를가져온묶음: 검.가져온캡처 }),
  줄하나('11 카본 작성 화면', 'tools/검수묶음.mjs 준비 --작성자 카본 --종류 화면', 검.카본작성화면, null, 0, '돈: 정책 작성자가 카본인 화면 첫 묶음 수', 검자리, 흔적없음),
  줄하나('12 정적 PNG 검수 비용', 'tools/lib/클로드키.js', null, null, null, '재지 않음', '키 폴더의 사용 기록(저장소 밖)', '기록 자리가 API 키 폴더라 열지 않았다. 막을 때는 throw로 끝난다.'),
  줄하나('13a 긴 줄 UTF-8 대조', 'tools/검수묶음.mjs', null, null, null, '관문 아님 — 동작', 'tests/검수_UTF8낱말diff.test.mjs', '해독에 실패하면 전체 diff로 돌아갈 뿐 멈추지 않는다.'),
  줄하나('13b 생성 청크 이름 대조', 'tools/검수묶음.mjs', null, null, null, '재지 못함', '기록 없음', '원문 SHA가 다르면 막는 가지가 있어 관문이다. 돈 때도 막은 때도 묶음에 표시가 없다.'),
  줄하나('13c 공개 토큰 복원 · CSP', 'tools/공개.js · tools/lib/importmap-csp.cjs', null, null, null, '관문 아님 — 동작', 'tests/공개-importmap-csp.test.cjs', '후보 바이트를 맞추는 변환이다. 막는 가지가 따로 없다.'),
  줄하나('13d Atlas 학습 기록 쓰기 주인', 'Atlas 런타임(Web Locks)', null, null, null, '관문 아님 — 동작', 'tests/atlas-history-writer.test.cjs', '손님 브라우저에서 도는 제품 동작이다. 작업을 막는 문이 아니다.'),
  줄하나('14 회사 판 격리 시험', 'tools/company-release/local-qa.cjs', 회사.격리시험.돈, 회사.격리시험.실패, 0, '돈 · 막은: .tmp/company-*qa*/result.json의 ok 값', '.tmp/company-*qa*/result.json', '자동 정리가 옮긴 옛 판(11-15 전)은 거의 없다. 생략 옵션이 없다.', { 통과: 회사.격리시험.통과, 줄에서_격리시험까닭으로_되돌린묶음: 값(회사.되돌린까닭['격리 · 로컬 시험'] ?? 0) }),
  줄하나('15a 한계 승인 기록(처리 한계)', 'tools/검수묶음.mjs 처리', 검.P0P1, null, 값(검.한계닫음.P1 ?? 0), '돈: 지적표의 P0·P1 수. 넘긴: 처리가 한계로 닫음인 P1 수', '.tmp/검수/<묶음>/지적표.json · .tmp/검수/*한계승인*.json', '11-30에 들어온 처리다. 곁 세션 노트 폴더의 기록 둘은 세지 않았다.', { 한계승인기록파일: 한계.기록파일, 기록에적힌지적: 한계.기록에적힌지적, P0P1_처리별: 검.처리_P0P1 }),
  줄하나('15b Fable 생략(--페이블생략)', 'tools/검수묶음.mjs 준비 --페이블생략', 검.화면첫묶음, null, 검.페이블생략_첫판, '돈: 화면 첫 묶음 수(준비). 넘긴: 정책에 페이블생략이 적힌 첫 묶음 수', 검자리, '까닭은 묶음에 남지만 갈래를 나누지 않았다.', { 생략을물려받은다시묶음: 검.페이블생략_다시 }),
  줄하나('16a synk.im 공개 — 이름 · 경로 · 생성 표시 · 거둔 말 막음', 'tools/공개.js', g.공개커밋, null, null, '돈: 공개본 저장소의 창 안 커밋 수(올림이 끝난 것)', `github ${공개본} 커밋`, '막은 실행도 --허용 쓴 실행도 흔적이 없다. 미리 보기 실행과 공개.js 밖에서 온 커밋은 가르지 못한다.', { 그중_Pages다시걸기빈커밋: g.다시걸기빈커밋 }),
  줄하나('16b synk.im 공개 — 검수 ID 대조', 'tools/공개.js --검수', g.공개커밋, null, 0, '돈: 공개본 커밋 수(상한)', `github ${공개본} 커밋 · .tmp/공개후보`, '어느 검수 ID로 올렸는지 도구가 적지 않는다. 커밋 메시지에 손으로 적은 것만 보인다. 넘기기 인자가 없다.', { 검수이름을적은공개커밋: g.검수이름적은커밋, synk후보가든검수묶음: 값(검.배포후보['synk.im'] ?? 0), 남은공개후보폴더: 공개후보 }),
  줄하나('16c synk.im 공개 전 점검', 'tools/lib/공개전점검.js', g.공개전점검든뒤커밋, null, g.공개전점검건너뜀, '돈: 관문이 든 11-08 뒤 공개본 커밋 수(상한). 넘긴: 커밋 메시지 꼬리 「공개 전 점검 건너뜀:」 수', `github ${공개본} 커밋 메시지`, '막은 실행은 흔적이 없다. 크롬을 못 띄워 「못 잼」으로 넘어간 수도 남지 않는다.'),
  줄하나('16d synk.im 배포 점검', '공개본 site-check.yml · tools/공개.js 확인', g.배포점검?.돈, g.배포점검?.실패, null, '돈 · 막은: 공개본 「synk.im 배포 점검」 워크플로 실행 수와 실패 수', `github ${공개본} Actions`, '공개 뒤 점검이라 실패가 공개를 되돌리지는 않는다. --점검안함 · --다시걸기안함 쓴 수는 흔적이 없다.', { 성공: g.배포점검?.성공, 취소: g.배포점검?.취소, Pages배포: g.페이지배포 }),
  줄하나('17 synk.im 방문 측정 범위', 'tools/lib/사이트방문범위.js', g.방문범위든뒤커밋, null, 0, '돈: 관문이 든 12-01 03:00 KST 뒤 공개본 커밋 수(상한)', `github ${공개본} 커밋`, '12-01에 들어와 창의 마지막 날만 해당한다. 막은 실행은 흔적이 없다.'),
  줄하나('18 PATH 앱 묶음', 'tools/prepare-path-app-public.mjs · tools/path자료/공개판짓기.mjs', 값(g.PATH뒷걸음?.['공개본과 견줌'] ?? (깃 ? 0 : undefined)), null, 값(g.PATH뒷걸음?.['건너뜀(까닭 있음)'] ?? (깃 ? 0 : undefined)), '공개본 path/app/build-manifest.json의 판마다 regression 칸을 읽음', `github ${공개본} path/app/build-manifest.json 이력`, '공개까지 간 묶음만 보인다. 지었다가 멈춘 묶음은 흔적이 없다. 관문은 11-29에 들어왔다.', { 창안_명세커밋: g.PATH명세커밋, 판별: g.PATH뒷걸음 }),
  줄하나('19 Apps Script 배포', 'tools/deploy-security-check.js --push --검수', null, null, 0, '재지 못함', 'Apps Script 배포 설명(Google 쪽)', '배포 이력은 clasp로만 읽혀 열지 않았다. 창 안에 배포 파일(Code.js · 엔진_synkbrief.js)을 바꾼 커밋은 1개(11-18)다.', { apps_script후보가든검수묶음: 값(검.배포후보['apps-script'] ?? 0), 배포파일커밋: 1 }),
  줄하나('20a PC 설치본 공통 진입 검사 · 솔리오 Mac 카드 대조', '공개본 desktop-platform-unified.yml', g.통합설치본?.돈, g.통합설치본?.실패, 0, '돈 · 막은: 「SYNK Platform unified Preview」 실행 수와 실패 수. 검사 단계 결과는 덧에', `github ${공개본} Actions`, 'Mac 검사 단계 하나에 진입 검사와 카드 대조가 함께 있어 가르지 못한다.', { 성공: g.통합설치본?.성공, 취소: g.통합설치본?.취소, 검사단계_일별결과: g.통합설치본_검사단계 }),
  줄하나('20b 솔리오 Windows 카드 파일 판별(S255)', 'tools/conditional-qa', null, null, null, '재지 못함', 'github synk-appsscript conditional-qa 실행', '12-01에 등록했다. 실행 목록이 건별 결과를 주지 않는다.'),
  줄하나('21 회사 릴리스(PREPARE 잠금 · 교체 병렬 단계 · 완료판 봉인 · STOP)', '회사 배포 도구 · tools/company-release/closed-release.cjs', 회사.완료봉인.수, 회사.줄_되돌린묶음, 0, '돈: 창 안 완료판 봉인 수. 막은: 묶음 줄에서 까닭을 적고 되돌린 묶음 수(11-16부터)', '.tmp/company-completed-*/completed-release.json · .tmp/company-release-queue', '단계별(PREPARE 잠금 · STOP · 병렬) 막은 횟수는 판 폴더의 노드 기록을 풀지 않아 null이다. 묶음 줄은 11-16에 생겼다.', { 단계별막은횟수: null, 완료봉인_꼴: 회사.완료봉인.꼴, 줄_완료묶음: 회사.줄_완료묶음, 줄_완료판: 회사.줄_완료판, 줄_비운묶음: 회사.줄_비운묶음, 줄_되돌린건: 회사.줄_되돌린건, 되돌린까닭_갈래: 회사.되돌린까닭, 남은릴리스폴더의판: 회사.릴리스폴더판, HA쉰뒤_감시기켠기록: 회사.쉰뒤_감시기켬 }),
];
const 결과 = { 잰때: new Date().toISOString(), 창시작, 검수기록범위: { ...자리, 주별묶음: 검.주별, 사슬 }, 지적수: 검.지적, 관문 };
fs.writeFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '결과_검수배포.json'), JSON.stringify(결과, null, 1) + '\n');
console.log(JSON.stringify(결과, null, 1));
