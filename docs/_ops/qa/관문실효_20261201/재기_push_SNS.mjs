// 관문 실효 재기 — push 관문(바로올리기)과 SNS 올리기 전 검사 (2026-12-01, 한 번 쓰는 스크립트)
// 쓰는 법: node 재기_push_SNS.mjs [공용 작업본]   → 같은 폴더에 결과_push_SNS.json
// 재료: origin/master 커밋 메시지(건너뜀 까닭), 올림 장부(<git 폴더>/바로올리기-올림.jsonl), 편 폴더 게시/검사이력.jsonl · 게시/준비.json
// 관문을 돌리지 않는다. 남은 기록만 읽는다.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const 여기 = path.dirname(fileURLToPath(import.meta.url));
const 공용 = process.argv[2] || 'C:/Users/q1212/Documents/SYNK-appsscript';
const 창시작 = '2026-11-01T00:00:00+09:00';
const 창시작ms = Date.parse(창시작);

// ── 1) 커밋 메시지 ──
const 로그 = execFileSync('git', ['log', 'origin/master', `--since=${창시작}`, '--format=%x01%H%x02%cI%x02%s%x02%b'],
  { cwd: 여기, encoding: 'utf8', maxBuffer: 1 << 30 }).split('\x01').slice(1);
const 꼬리 = { 관련시험: /^관련 시험 건너뜀: (.*)$/m, 짝검사: /^짝 검사 건너뜀: (.*)$/m, 계획표: /^계획표 검사 건너뜀: (.*)$/m };
const 갈래 = (글) => {
  if (/(트랙|기록|문서|글|장부|결정)[^.]{0,20}(만|뿐)|문서만|글만|줄만/.test(글)) return '글 · 기록만 고침';
  if (/sparse|부분 사본|임시 (사본|작업본)|얇은|워크트리에(서만| 없는)|사본에 없|없는 (파일|모듈|패키지)|패키지가 없|가볍게 뺀/.test(글)) return '사본에 없는 파일 · 모듈';
  if (/origin|다른 세션|전부터|이미 (깨|있)|무관|남의|원래/.test(글)) return '이 변경과 무관한 기존 실패';
  if (/부하|시간|한도|느려|초과|끊/.test(글)) return '부하 · 시간';
  if (/직접 돌|따로 돌|혼자 돌|통과/.test(글)) return '따로 돌려 통과';
  return '그 밖';
};
const 건너뜀 = {};
for (const k of Object.keys(꼬리)) 건너뜀[k] = { 수: 0, 갈래: {} };
for (const c of 로그) {
  const 본문 = c.split('\x02')[3] || '';
  for (const [k, re] of Object.entries(꼬리)) {
    const m = 본문.match(re);
    if (!m) continue;
    건너뜀[k].수 += 1;
    const g = 갈래(m[1]);
    건너뜀[k].갈래[g] = (건너뜀[k].갈래[g] || 0) + 1;
  }
}

// ── 2) 올림 장부 — 바로올리기로 올라간 push 수(공용 git 폴더 + 남아 있는 워크트리 git 폴더) ──
const git폴더 = path.join(공용, '.git');
const 장부들 = [path.join(git폴더, '바로올리기-올림.jsonl')];
try { for (const w of fs.readdirSync(path.join(git폴더, 'worktrees'))) 장부들.push(path.join(git폴더, 'worktrees', w, '바로올리기-올림.jsonl')); } catch { /* 없음 */ }
const push때 = new Set(); const 올린커밋 = new Set(); let 장부첫줄 = null; let 읽은장부 = 0;
for (const f of 장부들) {
  let 글; try { 글 = fs.readFileSync(f, 'utf8'); } catch { continue; }
  읽은장부 += 1;
  for (const l of 글.split('\n')) {
    if (!l.trim()) continue;
    try { const j = JSON.parse(l); if (Date.parse(j.때) < 창시작ms) continue; push때.add(`${f}|${j.때}`); 올린커밋.add(j.커밋); if (!장부첫줄 || j.때 < 장부첫줄) 장부첫줄 = j.때; } catch { /* 깨진 줄 */ }
  }
}

// ── 3) SNS 올리기 전 검사 — 편 폴더 게시/검사이력.jsonl(눈: 올리기전검사) ──
const 규칙무리 = [
  ['① · ⑬ 비율 · 한 구성', /^(one-composition|still|aspect|shot-ranges)/],
  ['⑭ 목소리', /^voice-/],
  ['⑩ · ⑫ · ⑯ 돌림 · 간격 · 무대', /^(rotation-|time-slot|time$|time-past|slot|same-platform|same-language|stage-|ending-|daily-plate)/],
  ['⑱ 미학 맹검(권고)', /^aesthetic-/],
  ['⑲ 배경음 층', /^music-layer-/],
  ['⑳ 최종본', /^final-cut-/],
  ['㉑ 몽골 편 고르기', /^mn-pick-/],
  ['㉒ 맞는 말 · 틀린 말 색', /^right-wrong-/],
  ['㉓ 화면 글 머묾 · 새 낱말', /^screen-text-/],
  ['㉔ 바탕 잡음', /^bed-noise/],
];
const 마케팅 = path.join(공용, 'docs', '마케팅');
const sns = { 돈횟수: 0, 걸림으로끝난횟수: 0, 편수: 0, 첫줄: null, 무리: {}, 표밖규칙: {} };
for (const [이름] of 규칙무리) sns.무리[이름] = { 걸림든실행: 0, 확인만든실행: 0, 걸림든편: new Set() };
const 판단칸 = { 가로판: 0, 한구성판단: 0, 음악꺼짐판단: 0, 최종본판단: 0, 화면글판단: 0, 바탕소리판단: 0 };
let 준비읽은편 = 0;
for (const 편 of fs.readdirSync(마케팅)) {
  const 게시 = path.join(마케팅, 편, '게시');
  const 날 = (편.match(/_(\d{8})$/) || [])[1];
  if (날 && 날 >= '20261101') {
    try {
      const 준비 = JSON.parse(fs.readFileSync(path.join(게시, '준비.json'), 'utf8').replace(/^\uFEFF/, ''));
      준비읽은편 += 1;
      for (const k of Object.keys(판단칸)) if (준비[k] !== undefined && 준비[k] !== null && 준비[k] !== '' && 준비[k] !== false) 판단칸[k] += 1;
    } catch { /* 준비 없음 */ }
  }
  let 글; try { 글 = fs.readFileSync(path.join(게시, '검사이력.jsonl'), 'utf8'); } catch { continue; }
  let 이편 = false;
  for (const l of 글.split('\n')) {
    if (!l.trim()) continue;
    let j; try { j = JSON.parse(l); } catch { continue; }
    if (j.눈 !== '올리기전검사' || Date.parse(j.때) < 창시작ms) continue;
    이편 = true; sns.돈횟수 += 1;
    if (j.결과 === '걸림') sns.걸림으로끝난횟수 += 1;
    if (!sns.첫줄 || j.때 < sns.첫줄) sns.첫줄 = j.때;
    const 걸림무리 = new Set(); const 확인무리 = new Set();
    for (const g of j.걸림 || []) {
      const 무리 = 규칙무리.find(([, re]) => re.test(g.규칙));
      if (!무리) { if (g.등급 === '걸림') sns.표밖규칙[g.규칙] = (sns.표밖규칙[g.규칙] || 0) + 1; continue; }
      (g.등급 === '걸림' ? 걸림무리 : 확인무리).add(무리[0]);
    }
    for (const n of 걸림무리) { sns.무리[n].걸림든실행 += 1; sns.무리[n].걸림든편.add(편); }
    for (const n of 확인무리) if (!걸림무리.has(n)) sns.무리[n].확인만든실행 += 1;
  }
  if (이편) sns.편수 += 1;
}
for (const v of Object.values(sns.무리)) v.걸림든편 = v.걸림든편.size;

const 결과 = {
  잰때: new Date().toISOString(), 창시작,
  push: {
    master커밋수: 로그.length,
    올림장부: { 읽은장부, 첫줄: 장부첫줄, push수: push때.size, 올린커밋수: 올린커밋.size, 한계: '장부는 11-12부터 쌓였다. 지워진 워크트리의 장부는 남지 않았다.' },
    건너뜀,
    막은횟수: null,
    막은횟수까닭: '바로올리기는 막으면 아무 기록도 남기지 않는다. 세션 기록에 찍힌 막음은 재기_세션기록.mjs가 따로 센다.',
  },
  sns올리기전검사: { ...sns, 준비읽은편, 판단칸적힌편: 판단칸, 한계: '검사이력은 11-15부터 쌓였다. 한 줄에 걸림 40개까지만 남는다. 같은 판을 같은 결과로 다시 돌린 줄은 덧붙지 않는다.' },
};
fs.writeFileSync(path.join(여기, '결과_push_SNS.json'), `${JSON.stringify(결과, null, 2)}\n`);
console.log(JSON.stringify(결과, null, 2));
