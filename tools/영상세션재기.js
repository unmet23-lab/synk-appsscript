#!/usr/bin/env node
'use strict';
/* 영상 세션 재기 — 영상 규칙을 읽고 검사를 돌린 흔적을 Claude와 Antigravity 세션 기록에서 센다.
 *
 * 왜: 유호님 11-10 「지적했던 걸 까먹고 같은 실수를 반복 … 이 과정이 알아서 학습이 되고 있는 건지」. 그날 재 보니 규칙은 다 적혀 있는데 읽히지 않았다
 *   (11-07~10에 영상을 구운 세션 14개 가운데 지시문 틀을 읽은 세션 1개 · 굽기 제출 명령 115번 가운데 같은 문맥에서 지시문 검사가 돈 것 많아야 10번 · 세션마다 문맥 압축 1.5번).
 *   「반영됐다」를 말이 아니라 이 숫자로 본다 — 진단: docs/마케팅/제작양식/영상작업_진단_20261110.md, 입구: .claude/skills/synk-video/SKILL.md.
 *
 *   node tools/영상세션재기.js [--부터 2026-11-07] [--까지 2026-11-11] [--json] [--모두]
 *     --부터 · --까지: 세션이 시작한 날(한국 시각, 기본 부터 = 7일 전). --모두: 굽기 제출이 없는 영상 세션도 줄로 보인다.
 *
 * Claude 프로젝트의 JSONL과 Antigravity 편집기·CLI의 프로젝트 색인, 대화 원문을 읽는다. 대화 본문은 출력하지 않는다.
 * 기존 줄·합은 원래의 굽기 제출/--모두 기준이다. 관문감사에는 굽기 명령 없이 완성본을 전달한 세션도 표시한다.
 * 출품 제출과 본편 공개 게시 완료도 선언으로 센다. 제출 첨부나 안내한 본편 경로로 실제 편을 찾아 선언 시각마다 대조한다.
 * 읽기만 한 다른 편의 컷표나 공용 임시 검수 폴더는 경로 없는 선언의 근거가 되지 않는다.
 * 편별관문은 현재 편/검수/{굽기전,마감}_<회차>/결과.json의 존재 여부다. 완성 선언보다 나중인 표준 시각의 회차는 그 선언의 근거에서 뺀다.
 * 한 세션 안에서 같은 편의 경고는 한 건으로 묶고 완성 선언은 매번 센다. 묶인 경고의 선언별누락에 각 시각과 누락 관문을 남긴다.
 * 현재 편/검수/마감교차검수/의 Markdown 보고서는 표에 개수와 이름, JSON에 파일명 목록을 표시한다. 표준 관문의 누락 여부는 결과.json으로 판정한다.
 * 맡기기표확인은 단계별_맡기기.md 또는 컨셉주전.json을 읽는 도구 호출 기록이다.
 * 세는 것(세션마다):
 *   압축    — 「This session is being continued from a previous conversation」로 문맥이 다시 시작된 횟수. 압축 앞에 읽은 규칙은 그 뒤 문맥에 없다.
 *   스킬    — synk-video 스킬을 부른 횟수(11-13부터 압축 뒤 훅 tools/압축뒤입구.js가 한 장을 넣은 것도 센다), 「압축뒤」는 압축 뒤 다시 부른 문맥 수 / 압축 수.
 *   읽음    — 지시문 틀(영상양식/지시문_틀.md · 옛 굽기 시트 47~61줄) · 제작 규칙 · 슬롭 점검표를 연 횟수.
 *   검사    — 컷연속성검사 · 꾸러미점검 · 편집전점검 · 사람움직임 · 미학맹검 · 직시청 · 관문대조를 돌린 횟수.
 *   제출    — 크레딧내기 · 드리미나내기 · 해피완내기 --실행 및 오리지널5종제작 submit-happywan 실요청 수.
 *             「규칙」 = 그 문맥(마지막 압축 뒤) 안에 스킬 호출이나 지시문 틀 읽기가 있던 제출,
 *             「검사」 = 그 문맥 안에 컷연속성검사 · 꾸러미점검이 돈 제출(11-10부터는 내기 도구가 스스로 검사하므로 제출 = 검사다 — 이 칸은 그 전 기록과 견주려고 둔다),
 *             「무시」 = --걸림무시로 낸 제출.
 *   흠 시작 줄 — 흠 장부의 시작 줄(「[흠 장부] <길> …」, tools/흠장부.js 시작)이 도구 결과에 나온 횟수와 띄운 명령(새편 · 컷표 검사 · 직접 · 그 밖).
 *             합은 이 기간 모든 세션에서 센다(굽기 제출이 없는 SNS 회차도) — 새편.js로 새 편을 세운 세션 · 컷연속성검사를 돌린 세션 가운데 줄이 뜬 세션.
 *             낼 흠이 없으면 줄이 뜨지 않으므로 0이 곧 끊김은 아니다 — 장부(`node tools/흠장부.js 시작 <길>`)에 낼 것이 있는데 0이면 끊긴 것이다
 *             (흠 장부 설계 「시험」 셋째 · 「여섯 달 뒤」 — 저장소 밖 예약 지시문과의 연결이 조용히 끊기는지 본다, 2026-11-15).
 * 한계: 웹에서 손으로 낸 판(Flow · 힉스필드 웹)과 GPT가 낸 판은 기록에 없다. 같은 문맥이라는 것은 「그 검사가 그 판을 봤다」는 뜻까지는 아니다.
 *   셸의 명령 문자열은 한 단계만 펼친다. 변수 확장이나 별칭으로 실행하는 도구는 놓칠 수 있다.
 */
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { 세션기록목록 } = require('./lib/세션기록.js');
const { 어댑터판정 } = require('./lib/회고어댑터.js');
const { 세션관문, 명령묶음, 파이썬위치 } = require('./lib/영상세션관문.js');

const 인자 = process.argv.slice(2);
const 값 = (k, d) => (인자.includes(k) ? 인자[인자.indexOf(k) + 1] : d);
const 날 = s => new Date(`${s}T00:00:00+09:00`);
const 부터 = 인자.includes('--부터') ? 날(값('--부터')) : new Date(Date.now() - 7 * 864e5);
const 까지 = 인자.includes('--까지') ? 날(값('--까지')) : new Date(Date.now() + 864e5);
const JSON출력 = 인자.includes('--json');
const 모두 = 인자.includes('--모두');

const 홈 = process.env.USERPROFILE || process.env.HOME || '';
const 뿌리 = process.env.SYNK_RETRO_PROJECTS || path.join(홈, '.claude', 'projects');
const 제미나이홈 = process.env.SYNK_RETRO_GEMINI_HOME || (!process.env.SYNK_RETRO_PROJECTS && path.join(홈, '.gemini'));
const 큰줄 = 300 * 1024; // 그림이 든 줄 — 우리가 세는 것은 여기에 없다
const 사이 = '[' + String.fromCharCode(92) + String.fromCharCode(92) + '/]';
const 틀읽기 = new RegExp('영상양식' + 사이 + '지시문_틀[.]md');
const 옛틀읽기 = new RegExp('시댄스무제한' + 사이 + 'README[.]md');
const 스킬읽기 = new RegExp('synk-video' + 사이 + 'SKILL[.]md$', 'i');
const 규칙읽기 = /AI광고영상_제작규칙[.]md/;
const 점검표읽기 = /광고영상_슬롭점검표[.]md/;
const 검사들 = {
  컷연속성: /컷연속성검사[.]py/, 꾸러미점검: /꾸러미점검[.]py/, 편집전: /편집전점검[.]py|사람움직임[.]py/, 미학맹검: /미학맹검[.]js/,
  직시청: /영상직시청관문[.]mjs/, 관문대조: /영상관문대조[.]js/,
};
const 제출식 = /(?:^|[/\\])(드리미나내기|크레딧내기|해피완내기|오리지널5종제작)[.]py$/;
const 영상낱말 = /드리미나내기|크레딧내기|dreamina-canvas|꾸러미|컷순서|컷표|시댄스|이미지지시문|해피완내기|오리지널5종제작|해피완60fps|happy-wan|영상직시청관문|영상관문대조|맞대결심사|sfx_네온설계|마감레일/;
const 압축식 = /^(?:This session is being continued from a previous conversation|<CONTEXT_SUMMARY>)/;
const 안티읽기오류식 = /(?:ENOENT|does not exist|Failed to read|No such file|cannot find the (?:file|path)|파일을 찾을 수 없)/i;
const 안티맡기기표 = /(?:^|[/\\])(?:단계별_맡기기\.md|컨셉주전\.json)$/;
// 흠 장부 시작 줄의 머리(tools/흠장부.js 시작글) · 그 줄을 띄우는 명령. 줄 맨 앞에서 머리 꼴 그대로일 때만 센다 — 시험 파일이나 이 도구의 소스를
// 읽은 결과(줄 번호가 앞에 붙거나 글 속 「\n」으로 적힌 것)를 「줄이 떴다」로 세지 않게(GPT 검수 GA2, 11-15)
// 머리는 둘이다 — 「검사가 아직 못 잡는 흠」과 「검사가 띄웠는데 넘겨서 최종 확인에서 다시 잡힌 흠」(11-15 3단계 뒤). 어느 쪽이든 줄이 뜬 것이다
const 흠시작식 = /^\[흠 장부\] (?:컷표영상|그래픽|LAB)[^\n]* · 최근 \d+편에서 검사가 (?:아직 못 잡는|띄웠는데 넘겨서 최종 확인에서 다시 잡힌) 흠 \d+개/m;
const 새편식 = new RegExp('tools' + 사이 + '새편[.]js(?![^\\n]*\\s부품(?:\\s|$))');
const 흠직접식 = /흠장부[.]js["']?\s+시작/;
const 흠출처 = (명령) => (새편식.test(명령) ? '새편' : 검사들.컷연속성.test(명령) ? '컷표검사' : 흠직접식.test(명령) ? '직접' : '그밖');
function 결과글(b) {
  const c = b && b.content;
  if (typeof c === 'string') return c;
  return Array.isArray(c) ? c.filter((x) => x && x.type === 'text').map((x) => String(x.text || '')).join('\n') : '';
}
const 한국 = ts => new Date(new Date(ts).getTime() + 9 * 36e5).toISOString().slice(5, 16).replace('T', ' ');

// Antigravity 로그의 tool_calls.args 값은 JSON 문자열로 한 번 더 감싸져 저장된다(예: "\"C:/.../파일\"").
function 제미나이값(v) {
  if (typeof v !== 'string') return v;
  if (v.length >= 2 && v[0] === '"' && v.at(-1) === '"') {
    try { const p = JSON.parse(v); if (typeof p === 'string') return p; } catch { /* 그대로 */ }
  }
  return v;
}

// 두 형식의 실제 모델 호출을 같은 계수기로 넘긴다. GENERIC 결과는 답이 아니라 도구 출력·오류 확인에만 쓴다.
function 제미나이메시지(o, 순번) {
  if (o.type === 'USER_INPUT') {
    if (typeof o.content === 'string' && 압축식.test(o.content.trim())) {
      return { type: 'user', message: { content: o.content } };
    }
    const 사람 = 어댑터판정(o, 'Antigravity', 줄 => 줄, () => '');
    return 사람.type === 'user' ? 사람 : null;
  }
  if (o.type === 'GENERIC') {
    return { type: 'generic', status: o.status, content: typeof o.content === 'string' ? o.content : '' };
  }
  if (o.type !== 'PLANNER_RESPONSE' || o.source !== 'MODEL') return null;
  const content = [];
  if (typeof o.content === 'string') content.push({ type: 'text', text: o.content });
  const 호출들 = Array.isArray(o.tool_calls) ? o.tool_calls : [];
  for (let idx = 0; idx < 호출들.length; idx++) {
    const c = 호출들[idx];
    const a = c?.args;
    if (!a || typeof a !== 'object') continue;
    const id = c.id || `ag:${o.step_index ?? 순번}:${idx}`;
    if (c.name === 'run_command' && typeof a.CommandLine === 'string') {
      content.push({ type: 'tool_use', id, name: 'Bash', input: { command: 제미나이값(a.CommandLine), cwd: 제미나이값(a.Cwd) } });
    } else if (['read_file', 'view_file'].includes(c.name)) {
      const start = Number(제미나이값(a.StartLine)) || 1;
      const end = Number(제미나이값(a.EndLine)) || null;
      const filePath = 제미나이값(a.Path || a.AbsolutePath || a.TargetFile);
      content.push({ type: 'tool_use', id, name: 'Read', input: { file_path: filePath, offset: start, limit: end && end >= start ? end - start + 1 : null } });
    } else if (['write_file', 'write_to_file'].includes(c.name)) {
      content.push({ type: 'tool_use', id, name: 'Write', input: { file_path: 제미나이값(a.Path || a.TargetFile) } });
    } else if (['edit_file', 'replace_file_content', 'multi_replace_file_content'].includes(c.name)) {
      content.push({ type: 'tool_use', id, name: 'Edit', input: { file_path: 제미나이값(a.Path || a.TargetFile) } });
    } else if (c.name === 'notify_user' && typeof a.Message === 'string') {
      content.push({ type: 'text', text: 제미나이값(a.Message) });
    }
  }
  return { type: 'assistant', message: { content } };
}

async function 한세션(기록) {
  const 파일 = 기록.경로;
  const 출처 = 기록.형식 || 'Claude';
  const 관문 = new 세션관문();
  const 줄들 = readline.createInterface({ input: fs.createReadStream(파일, { encoding: 'utf8' }), crlfDelay: Infinity });
  const 일 = []; // {ts, 꼴, …}
  const 명령들 = new Map(); // tool_use id → 명령 글(흠 시작 줄이 어느 명령의 결과였나)
  let cwd = 기록.cwd;
  let 시작 = null, 끝 = null, 영상수 = 0, 영상요청 = false, 줄번호 = 0;
  let 최근안티명령 = [], 최근안티표읽기 = [];
  for await (const 줄 of 줄들) {
    줄번호++;
    if (!줄 || 줄[0] !== '{' || 줄.length > 큰줄) continue;
    let o;
    try { o = JSON.parse(줄); } catch { continue; }
    const 날짜 = 출처 === 'Antigravity' ? o.created_at : o.timestamp;
    const ts = typeof 날짜 === 'string' && Number.isFinite(Date.parse(날짜)) ? 날짜 : null;
    if (ts) { if (!시작) 시작 = ts; 끝 = ts; }
    if (출처 === 'Antigravity') {
      o = 제미나이메시지(o, 줄번호);
      if (!o) continue;
      if (o.type === 'generic') {
        if (흠시작식.test(o.content)) {
          일.push({ ts, 꼴: '흠시작', 출처: 흠출처(최근안티명령.at(-1) || '') });
        }
        if (최근안티표읽기.length && (o.status === 'ERROR' || 안티읽기오류식.test(o.content))) {
          const 일치 = 최근안티표읽기.filter(x => o.content.includes(x.이름));
          const 대상 = 일치.length ? 일치 : (o.status === 'ERROR' || 최근안티표읽기.length === 1 ? [최근안티표읽기[0]] : []);
          for (const x of 대상) 관문.표읽기.delete(x.id);
          최근안티표읽기 = 최근안티표읽기.filter(x => !대상.includes(x));
        }
        continue;
      }
    }
    if (!o.isSidechain && typeof o.cwd === 'string' && path.isAbsolute(o.cwd)) cwd = o.cwd;
    // 11-13 압축 뒤 훅(tools/압축뒤입구.js)이 한 장을 넣은 것도 「스킬을 다시 부름」으로 센다 — 하네스가 넣어 세션이 Skill을 부르지 않는다
    if (!o.isSidechain && o.type === 'attachment' && o.attachment && o.attachment.type === 'hook_additional_context' && 줄.includes('압축 뒤 영상 입구')) { 일.push({ ts, 꼴: '스킬' }); continue; }
    if (o.isSidechain || !o.message) continue;
    const c = o.message.content;
    if (o.type === 'user') {
      const 글 = typeof c === 'string' ? c : Array.isArray(c) ? c.filter(b => b && b.type === 'text').map(b => b.text).join('\n') : '';
      if (/(?:영상\s*(?:제작|편집|만들)|영상을\s*(?:만들|제작)|컷표|완성\s*영상|final video)/i.test(글)) 영상요청 = true;
      if (압축식.test(글.trim())) 일.push({ ts, 꼴: '압축' });
      if (Array.isArray(c)) {
        for (const b of c) {
          if (b?.type === 'tool_result' && b.is_error && b.tool_use_id) 관문.표읽기.delete(b.tool_use_id);
          if (!b || b.type !== 'tool_result' || !흠시작식.test(결과글(b))) continue;
          일.push({ ts, 꼴: '흠시작', 출처: 흠출처(명령들.get(b.tool_use_id) || '') });
        }
      }
    } else if (o.type === 'assistant') {
      if (출처 === 'Antigravity') { 최근안티명령 = []; 최근안티표읽기 = []; }
      const 블록 = Array.isArray(c) ? c : [{ type: 'text', text: c }];
      for (const b of 블록) {
        if (b?.type === 'text' && typeof b.text === 'string') {
          관문.답(b.text, cwd, ts, 영상요청 || 영상수 > 0);
        }
        if (!b || b.type !== 'tool_use' || !b.input) continue;
        const i = b.input;
        if (typeof i.file_path === 'string') {
          관문.파일(i.file_path, cwd, b.name, b.id);
          if (출처 === 'Antigravity' && b.name === 'Read' && 안티맡기기표.test(i.file_path)) {
            최근안티표읽기.push({ id: b.id, 이름: path.basename(i.file_path) });
          }
        }
        if (b.name === 'Skill' && /synk-video/.test(String(i.skill || ''))) 일.push({ ts, 꼴: '스킬' });
        if (b.name === 'Read' && i.file_path) {
          const f = String(i.file_path);
          const 처음 = Number(i.offset || 1), 줄수 = i.limit ? Number(i.limit) : null;
          if (스킬읽기.test(f)) 일.push({ ts, 꼴: '스킬' });
          else if (틀읽기.test(f)) 일.push({ ts, 꼴: '틀' });
          else if (옛틀읽기.test(f) && 처음 <= 47 && (줄수 === null || 처음 + 줄수 > 47)) 일.push({ ts, 꼴: '틀' });
          else if (규칙읽기.test(f)) 일.push({ ts, 꼴: '규칙' });
          else if (점검표읽기.test(f)) 일.push({ ts, 꼴: '점검표' });
          if (영상낱말.test(f)) 영상수++;
        }
        const 명령 = String(i.command || '');
        if (명령) {
          관문.명령(명령, typeof i.cwd === 'string' ? i.cwd : cwd, b.id);
          if (b.id) 명령들.set(b.id, 명령);
          if (출처 === 'Antigravity') 최근안티명령.push(명령);
          if (새편식.test(명령)) 일.push({ ts, 꼴: '새편' });
          if (흠직접식.test(명령)) 일.push({ ts, 꼴: '흠직접' });
          if (영상낱말.test(명령)) 영상수++;
          // 한 줄의 미리 보기와 뒤따르는 다른 명령의 --실행을 섞지 않는다.
          if (/\.(?:py|m?js)/.test(명령)) for (const 낱말 of 명령묶음(명령)) {
            const 위치 = 파이썬위치(낱말);
            const 스크립트 = 위치 >= 0 ? 낱말[위치] : /^node(?:\.exe)?$/i.test(path.win32.basename(낱말[0]))
              ? 낱말.slice(1).find(x => !x.startsWith('-')) : 낱말[0];
            for (const [이름, 식] of Object.entries(검사들)) if (식.test(스크립트)) 일.push({ ts, 꼴: '검사', 이름 });
            if (위치 < 0 || !제출식.test(스크립트)) continue;
            const 뒤 = 낱말.slice(위치 + 1);
            const 제출 = 낱말[위치].endsWith('오리지널5종제작.py')
              ? 뒤.includes('submit-happywan') && !뒤.some(x => ['--드라이런', '--미리보기'].includes(x))
              : 뒤.includes('--실행');
            if (제출) 일.push({ ts, 꼴: '제출', 무시: 뒤.some(x => x === '--걸림무시' || x.startsWith('--걸림무시=')) });
          }
        }
      }
    }
  }
  if (!시작) return null;
  일.sort((a, b) => (a.ts < b.ts ? -1 : 1));
  const r = { 세션: 기록.세션.slice(0, 8), 출처, ...관문.결과(), 시작, 끝, 영상수, 압축: 0, 스킬: 0, 압축뒤스킬: 0, 틀: 0, 규칙: 0, 점검표: 0, 검사: {}, 제출: 0, 제출_규칙: 0, 제출_검사: 0, 제출_무시: 0,
    새편: 0, 흠직접: 0, 흠시작: 0, 흠시작출처: {} };
  let 창 = { 규칙: false, 검사: false, 스킬: false }, 압축뒤 = false;
  for (const e of 일) {
    if (e.꼴 === '압축') { r.압축++; 창 = { 규칙: false, 검사: false, 스킬: false }; 압축뒤 = true; }
    else if (e.꼴 === '스킬') { r.스킬++; if (압축뒤 && !창.스킬) r.압축뒤스킬++; 창.스킬 = true; 창.규칙 = true; }
    else if (e.꼴 === '틀') { r.틀++; 창.규칙 = true; }
    else if (e.꼴 === '규칙') r.규칙++;
    else if (e.꼴 === '점검표') r.점검표++;
    else if (e.꼴 === '검사') { r.검사[e.이름] = (r.검사[e.이름] || 0) + 1; if (e.이름 === '컷연속성' || e.이름 === '꾸러미점검') 창.검사 = true; }
    else if (e.꼴 === '제출') { r.제출++; if (창.규칙) r.제출_규칙++; if (창.검사) r.제출_검사++; if (e.무시) r.제출_무시++; }
    else if (e.꼴 === '새편') r.새편++;
    else if (e.꼴 === '흠직접') r.흠직접++;
    else if (e.꼴 === '흠시작') { r.흠시작++; r.흠시작출처[e.출처] = (r.흠시작출처[e.출처] || 0) + 1; }
  }
  return r;
}

// 흠 시작 줄 합 — 이 기간의 모든 세션에서(목록에 오르는 굽기 세션만이 아니다)
function 흠합치기(모든) {
  const 합 = { 세션: 모든.length, 띄운세션: 0, 새편세션: 0, 새편이띄운세션: 0, 컷표검사세션: 0, 컷표검사가띄운세션: 0, 직접부른세션: 0, 출처: {} };
  for (const r of 모든) {
    if (r.흠시작) 합.띄운세션++;
    for (const [k, v] of Object.entries(r.흠시작출처)) 합.출처[k] = (합.출처[k] || 0) + v;
    if (r.새편) { 합.새편세션++; if (r.흠시작출처.새편) 합.새편이띄운세션++; }
    if (r.검사.컷연속성) { 합.컷표검사세션++; if (r.흠시작출처.컷표검사) 합.컷표검사가띄운세션++; }
    if (r.흠직접) 합.직접부른세션++;
  }
  return 합;
}

(async () => {
  if (!fs.existsSync(뿌리) && !(제미나이홈 && fs.existsSync(제미나이홈))) {
    console.error(`세션 기록 폴더가 없다: ${뿌리}`); process.exitCode = 2; return;
  }
  // Claude의 옛 폴더 이름 필터와 실제 디렉터리 범위를 그대로 유지한다.
  const 못오름 = [];
  const 파일들 = 세션기록목록({ 기록뿌리: 뿌리, 폴더규칙: { 꼴: [/SYNK-appsscript/i], 연결폴더: false }, 제미나이홈, 코덱스홈: false }, 못오름, 부터.getTime());
  if (못오름.length) console.error(`세션 색인 또는 기록 ${못오름.length}곳을 읽지 못했습니다.`);
  const 줄 = [], 모든 = [];
  for (const f of 파일들) {
    let r;
    try { r = await 한세션(f); } catch (e) { console.error(`못 읽음 ${f.세션}: ${e.code || '기록 오류'}`); continue; }
    if (!r) continue;
    const 시 = new Date(r.시작);
    if (시 < 부터 || 시 >= 까지) continue;
    모든.push(r);
    if (r.제출 === 0 && !(모두 && r.영상수 >= 5)) continue;
    줄.push(r);
  }
  const 흠 = 흠합치기(모든);
  줄.sort((a, b) => (a.시작 < b.시작 ? -1 : 1));
  const 합 = { 세션: 줄.length, 압축: 0, 스킬부른세션: 0, 틀읽은세션: 0, 압축뒤스킬: 0, 제출: 0, 제출_규칙: 0, 제출_검사: 0, 제출_무시: 0 };
  for (const r of 줄) {
    합.압축 += r.압축; 합.압축뒤스킬 += r.압축뒤스킬; 합.제출 += r.제출; 합.제출_규칙 += r.제출_규칙; 합.제출_검사 += r.제출_검사; 합.제출_무시 += r.제출_무시;
    if (r.스킬) 합.스킬부른세션++;
    if (r.틀) 합.틀읽은세션++;
  }
  const 기존목록 = new Set(줄);
  const 관문감사 = 모든.filter(r => 기존목록.has(r) || r.완성선언 || (모두 && (r.영상기준호출 || r.맡기기표확인 || r.편별관문.length)))
    .sort((a, b) => Date.parse(a.시작) - Date.parse(b.시작))
    .map(({ 세션, 출처, 시작, 영상기준호출, 맡기기표확인, 편별관문, 완성선언, 선언횟수, 경고건수, 경고 }) => ({
      세션, 출처, 시작, 영상기준호출, 맡기기표확인, 편별관문, 완성선언, 선언횟수, 경고건수, 경고,
    }));
  if (JSON출력) { console.log(JSON.stringify({ 부터: 부터.toISOString(), 까지: 까지.toISOString(), 합, 흠시작: 흠, 줄, 관문감사 }, null, 1)); return; }
  console.log(`영상 세션 ${합.세션}개(${한국(부터)} ~ ${한국(까지)} 시작, 굽기 제출이 있는 세션${모두 ? ' + 영상 도구를 쓴 세션' : ''})`);
  for (const r of 줄) {
    const 검사 = Object.entries(r.검사).map(([k, v]) => `${k} ${v}`).join(' · ') || '없음';
    console.log(`${r.세션} ${한국(r.시작)} · 압축 ${r.압축} · 스킬 ${r.스킬}(압축뒤 ${r.압축뒤스킬}/${r.압축}) · 읽음 틀 ${r.틀} 규칙 ${r.규칙} 점검표 ${r.점검표} · 검사 ${검사} · 제출 ${r.제출}(규칙 ${r.제출_규칙} · 검사 ${r.제출_검사} · 무시 ${r.제출_무시}) · 흠 시작 줄 ${r.흠시작}`);
  }
  const 몫 = (a, b) => (b ? `${a}/${b}(${Math.round((a / b) * 100)}%)` : '0/0');
  console.log(`합: 스킬을 부른 세션 ${몫(합.스킬부른세션, 합.세션)} · 지시문 틀을 읽은 세션 ${몫(합.틀읽은세션, 합.세션)} · 압축 ${합.압축}번(세션마다 ${합.세션 ? (합.압축 / 합.세션).toFixed(1) : 0}) · 압축 뒤 스킬을 다시 부른 문맥 ${몫(합.압축뒤스킬, 합.압축)}`);
  console.log(`    굽기 제출 ${합.제출}번 — 같은 문맥에 스킬 · 지시문 틀 ${몫(합.제출_규칙, 합.제출)} · 같은 문맥에 지시문 검사 ${몫(합.제출_검사, 합.제출)} · 걸림무시 ${합.제출_무시}번`);
  const 출처글 = [['새편', '새편'], ['컷표검사', '컷표 검사'], ['직접', '직접'], ['그밖', '그 밖']].filter(([k]) => 흠.출처[k]).map(([k, 이름]) => `${이름} ${흠.출처[k]}번`).join(' · ') || '없음';
  console.log(`흠 장부 시작 줄(이 기간 세션 ${흠.세션}개 모두): 줄이 뜬 세션 ${흠.띄운세션}개(${출처글}) · 새편.js를 돌린 세션 ${흠.새편세션}개 가운데 새편이 띄운 세션 ${흠.새편이띄운세션}개 · 컷표 검사를 돌린 세션 ${흠.컷표검사세션}개 가운데 검사가 띄운 세션 ${흠.컷표검사가띄운세션}개 · 장부를 직접 부른 세션 ${흠.직접부른세션}개 — 낼 흠이 없으면 줄이 뜨지 않는다`);
  console.log('\n세션\tAI 출처\t영상기준 호출\t맡기기 표 확인\t편 폴더\t현재 굽기 전 결과\t현재 마감 결과\t완성 선언\t선언 시점 경고\t선언 횟수\t경고 건수\t현재 마감 교차검수 보고서');
  const 표시 = 값 => 값 == null ? '확인 불가' : 값 ? '있음' : '없음';
  for (const r of 관문감사) {
    const 편들 = [...r.편별관문];
    const 미확인수 = r.경고.filter(x => !x.편).length;
    if (!편들.length || 미확인수) 편들.push({ 편: null, 완성선언: 미확인수 > 0, 선언횟수: 미확인수, 경고건수: 미확인수 });
    for (const p of 편들) {
      const 경고 = new Set(r.경고.filter(x => x.편 === p.편).map(x => [x.사유, ...x.누락].join(' ')));
      const 보고서 = p.마감교차검수보고서;
      let 보고서표시 = '확인 불가';
      if (보고서) {
        보고서표시 = 보고서.length + '개';
        if (보고서.length) 보고서표시 += ' (' + 보고서.join(', ') + ')';
      }
      console.log([
        r.세션, r.출처, 표시(r.영상기준호출), 표시(r.맡기기표확인), p.편 || '미확인', 표시(p.굽기전), 표시(p.마감),
        표시(p.완성선언), [...경고].join(', '), p.선언횟수, p.경고건수, 보고서표시,
      ].join('\t'));
    }
  }
})();
