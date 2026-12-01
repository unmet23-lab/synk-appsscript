// 관문 실효 재기 — Claude 세션 기록에 찍힌 관문 도구 호출과 막음 (2026-12-01, 한 번 쓰는 스크립트)
// 도구가 막을 때 스스로 기록을 남기지 않는 관문(바로올리기 등)의 「막은 횟수」를 세션 기록에서 센다.
//
// 1단계(셸, 52GB를 훑는다 — 뒤에서 돌린다):
//   { find "D:/SYNK-claude-history/projects" -maxdepth 2 -name "*.jsonl" -newermt 2026-11-01;
//     find ~/.claude/projects ~/.claude-unmet29/projects ~/.claude-qa/projects -maxdepth 2 -name "*.jsonl" -type f -newermt 2026-11-01; } > files.txt
//   tr '\n' '\0' < files.txt | xargs -0 rg --no-line-number --with-filename --no-messages \
//     -e '"type":"tool_use".*(바로올리기\.js|공개\.js|deploy-security-check\.js|검수묶음\.mjs|크레딧내기\.py|드리미나내기\.py|게시장부\.js|작업실예약\.js)' \
//     -e '아무것도 올리지 않았다|멈춤: 지시문 걸림|설계 관문 — 같은 파일이|멈춤: 검사기' > hits.txt
// 2단계: node 재기_세션기록.mjs <hits.txt>   → 같은 폴더에 결과_세션기록.json
//
// 한계: Claude 세션(앱 · 예약 · 헤드리스)의 주 기록만 본다. GPT(Codex) 세션, 보조 에이전트 기록, Windows 예약이 node로 바로 부른 실행은 없다.
//   막음은 도구 호출 id로 짝지은 결과 글에서만 센다(소스나 문서를 읽은 결과, AI가 옮겨 적은 글은 세지 않는다). 이어받은 세션의 겹친 줄은 id로 한 번만 센다.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const 여기 = path.dirname(fileURLToPath(import.meta.url));
const 입력 = process.argv[2];
if (!입력) { console.error('쓰는 법: node 재기_세션기록.mjs <hits.txt>'); process.exit(2); }
const 창시작ms = Date.parse('2026-11-01T00:00:00+09:00');

// [이름, 파일 꼴, 세는 인자]
const 도구들 = [
  ['바로올리기', '바로올리기\\.js', ['--실행', '--시험건너뜀', '--짝검사건너뜀', '--계획표건너뜀']],
  ['공개', '공개\\.js', ['--실행', '--공개전점검건너뜀', '--허용', '--다시걸기안함']],
  ['Apps Script 배포', 'deploy-security-check\\.js', ['--push']],
  ['검수묶음', '검수묶음\\.mjs', ['--설계검토', '--함께올림', '--페이블생략', '--끝판', '--합침만', '--생성물', '--시험결과']],
  ['크레딧내기', '크레딧내기\\.py', ['--실행', '--걸림무시']],
  ['드리미나내기', '드리미나내기\\.py', ['--실행', '--걸림무시', '--첫컷건너뜀']],
  ['게시장부', '게시장부\\.js', ['--이미올림']],
  ['작업실예약', '작업실예약\\.js', ['--실행']],
].map(([이름, 꼴, 인자]) => ({
  이름, 인자,
  // 같은 명령 토막(; & | 줄바꿈 전) 안에서 node · python이 이 파일을 부른 것만 센다. grep · cat으로 소스를 읽은 것과 node --check는 뺀다.
  // 인자는 파일 이름 뒤부터 다음 node · python 호출 앞까지에서 읽는다(커밋 메시지에 ; 나 줄바꿈이 들어가도 끊기지 않게).
  re: new RegExp(`(?:node|python|py)(?:\\.exe)?\\s+(--check\\s+)?[^\\n;&|]{0,160}?${꼴}([\\s\\S]*?)(?=[\\s;&|(](?:node|python|py)(?:\\.exe)?\\s|$)`),
}));

// [이름, 꼴, 주인 도구]
const 막음꼴 = [
  ['관련 시험', /관련 시험이 깨졌다\(/, ['바로올리기']],
  ['짝 검사', /짝 파일이 원천과 어긋난다\(/, ['바로올리기']],
  ['낡은 곳(계획표 머리 줄)', /머리 줄이 없다 — 아무것도 올리지 않았다/, ['바로올리기']],
  ['올릴 판 검사(모두)', /올릴 판 검사에 걸렸다 — 아무것도 올리지 않았다/, ['바로올리기']],
  ['올릴 판 검사 — 공개 검사', /올릴 판 검사에 걸렸다[\s\S]*(\(공개 검사\)|공개 검사:)/, ['바로올리기']],
  ['올릴 판 검사 — 저장 용량 위반', /올릴 판 검사에 걸렸다[\s\S]*저장 용량\(/, ['바로올리기']],
  ['올릴 판 검사 — 저장 용량 검사를 못 돌림', /올릴 판 검사에 걸렸다[\s\S]*저장 용량 검사를 돌리지 못했다/, ['바로올리기']],
  ['올릴 판 검사 — 줄끝', /올릴 판 검사에 걸렸다[\s\S]*줄끝이 원격 판과 다른 줄/, ['바로올리기']],
  ['올릴 판 검사 — 파일 대조', /올릴 판 검사에 걸렸다[\s\S]*(내 커밋에 없는 줄이 올라간다|내가 지우지 않은 원격 줄이 빠진다|남의 커밋이 섞였다|바이너리 파일이 내 마지막 판과 다르다)/, ['바로올리기']],
  ['올림 장부', /올림 장부를 적지 못해 아무것도 올리지 않았다/, ['바로올리기']],
  ['공용 작업본 꼬리(관문 아님)', /꼬리\)이 \d+개 있다 — 아무것도 올리지 않았다/, ['바로올리기']],
  ['origin 위에 얹지 못함(겹침, 관문 아님)', /origin 위에 얹지 못한 경로가 있다 — 아무것도 올리지 않았다/, ['바로올리기']],
  ['공개.js 검사 걸림', /(^|[^판]\s|\n)검사에 걸렸다 — 아무것도 올리지 않았다/, ['공개']],
  ['지시문 걸림', /멈춤: 지시문 걸림/, ['크레딧내기', '드리미나내기']],
  ['검사기 못 부름', /멈춤: 검사기/, ['크레딧내기', '드리미나내기']],
  ['설계 관문', /설계 관문 — 같은 파일이/, ['검수묶음']],
];

const 호출 = new Map();   // "tool_use id|도구" → { id, 도구, 인자, 하위 }
const 결과글 = new Map(); // tool_use id → 글
const rl = readline.createInterface({ input: fs.createReadStream(입력, 'utf8'), crlfDelay: Infinity });
let 줄수 = 0; let 못읽음 = 0;
for await (const 줄 of rl) {
  줄수 += 1;
  const i = 줄.indexOf('.jsonl:{');
  if (i < 0) { 못읽음 += 1; continue; }
  let j; try { j = JSON.parse(줄.slice(i + 7)); } catch { 못읽음 += 1; continue; }
  if (!(Date.parse(j.timestamp || '') >= 창시작ms)) continue;
  const 내용 = j.message && Array.isArray(j.message.content) ? j.message.content : [];
  for (const c of 내용) {
    if (c.type === 'tool_use' && c.input && typeof c.input.command === 'string') {
      for (const d of 도구들) {
        const m = c.input.command.match(d.re);
        if (!m || m[1]) continue;
        const 꼬리 = m[2] || '';
        const 열쇠 = `${c.id}|${d.이름}`;
        if (호출.has(열쇠)) continue;
        const 하위 = d.이름 === '검수묶음' ? ((꼬리.match(/^["']?\s+["']?([가-힣]{2,6})(?=[\s"']|$)/) || [])[1] || '그 밖') : null;
        호출.set(열쇠, { id: c.id, 도구: d.이름, 인자: d.인자.filter((a) => 꼬리.includes(a)), 하위 });
      }
    } else if (c.type === 'tool_result' && c.tool_use_id && !결과글.has(c.tool_use_id)) {
      결과글.set(c.tool_use_id, typeof c.content === 'string' ? c.content : Array.isArray(c.content) ? c.content.map((x) => x.text || '').join('\n') : '');
    }
  }
}

const 표 = {};
for (const d of 도구들) 표[d.이름] = { 호출: 0, 인자: {}, 막음: {}, 막힌호출: 0, ...(d.이름 === '검수묶음' ? { 하위: {} } : {}) };
for (const h of 호출.values()) {
  const t = 표[h.도구];
  t.호출 += 1;
  if (h.하위) t.하위[h.하위] = (t.하위[h.하위] || 0) + 1;
  for (const a of h.인자) t.인자[a] = (t.인자[a] || 0) + 1;
  const 글 = 결과글.get(h.id);
  if (!글) continue;
  let 막힘 = false;
  for (const [이름, re, 주인] of 막음꼴) {
    if (!주인.includes(h.도구) || !re.test(글)) continue;
    t.막음[이름] = (t.막음[이름] || 0) + 1; 막힘 = true;
  }
  if (막힘) t.막힌호출 += 1;
}
const 결과 = { 잰때: new Date().toISOString(), 읽은줄: 줄수, 못읽은줄: 못읽음, 표,
  한계: 'Claude 세션 주 기록만. GPT 세션 · 보조 에이전트 · Windows 예약의 직접 실행은 없다. 한 호출에 도구가 여럿 묶이면 도구마다 따로 세고, 막음 글은 그 꼴의 주인 도구에만 센다. 올릴 판 검사의 갈래는 한 번에 여럿 걸릴 수 있다. 결과 글이 길어 잘린 호출은 막음을 놓칠 수 있다.' };
fs.writeFileSync(path.join(여기, '결과_세션기록.json'), `${JSON.stringify(결과, null, 2)}\n`);
console.log(JSON.stringify(결과, null, 2));
