#!/usr/bin/env node
'use strict';
// TOPIK 시험 달력에서 LAB 몽골 이야기 칸의 「시험 달력 편」을 셈한다(장 261214-MARKETING-topik-calendar-content).
//   node tools/시험달력주제.js [--json] [--오늘 YYYY-MM-DD]   지금 보이는 칸 목록
//   node tools/시험달력주제.js --대조 <편 폴더> [--오늘 YYYY-MM-DD]   그 편의 날짜 줄 다섯 물음
// 달력은 experiences/play-common/topik-calendar.json 하나이고 topik-calendar.mjs의 readTopikCalendar로만 읽는다.
// 이 도구는 어떤 파일도 쓰지 않는다. 같은 달력과 같은 오늘이면 어느 사본에서 불러도 같은 칸이 나온다.
// 종료 코드: 0 정상(또는 달력 편이 아님), 1 대조에서 걸림, 2 달력을 못 읽음 · 버려진 회차 · 인자 틀림.
const fs = require('node:fs');
const path = require('node:path');
const { readTopikCalendar, isCalendarDate } = require('../experiences/play-common/topik-calendar.mjs');

const 저장소 = path.resolve(__dirname, '..');
const 기본달력 = path.join(저장소, 'experiences', 'play-common', 'topik-calendar.json');
const 기본뿌리 = path.join(저장소, 'docs', '마케팅');
const 상대 = (뿌리, 파일) => path.relative(뿌리, 파일).split(path.sep).join('/');
// 110회 2주전 창(2026-12-27)은 만들지 않는다. 창 첫날이 이보다 앞선 칸은 내지 않는다.
const 첫칸날 = '2027-01-05';
const 보이는날수 = 21;
const 늦음날수 = 3;
const 때차례 = { 접수: 0, 발표: 1, '2주전': 2 };
const 몽골계정 = ['lab-instagram', 'lab-facebook', 'lab-tiktok', 'lab-youtube'];
const 표시꼴 = /시험달력:(\d{1,3})-(접수|2주전|발표)(?![\p{L}\p{N}])/gu;
const 글날짜꼴 = /(?<!\d)\d{4}\.\d{2}\.\d{2}(?!\d)/g;

// ── 한국 날짜 문자열 셈 ──
function 한국오늘(now = new Date()) {
  return new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}
const 날 = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const 글로 = t => new Date(t).toISOString().slice(0, 10);
const 더하기 = (s, n) => 글로(날(s) + n * 86400000);
const 사이 = (a, b) => Math.round((날(b) - 날(a)) / 86400000);
const 주 = s => { const w = (new Date(날(s)).getUTCDay() + 6) % 7; return 더하기(s, -w); }; // 그 주 월요일
const 점날짜 = s => s.replace(/-/g, '.');
const 큰쪽 = (a, b) => (a > b ? a : b);

// ── 달력 ──
function 달력읽기(달력경로) {
  let 원문;
  try { 원문 = JSON.parse(fs.readFileSync(달력경로, 'utf8')); } catch (e) {
    return { 오류: `달력을 읽지 못했다(${e.code === 'ENOENT' ? '파일 없음' : 'JSON 깨짐'}): ${달력경로}` };
  }
  const 달력 = readTopikCalendar(원문);
  if (!달력) return { 오류: `달력 꼴이 틀려 readTopikCalendar가 null을 돌려줬다: ${달력경로}` };
  if (달력.dropped > 0) return { 오류: `달력에서 꼴이 틀려 버려진 회차가 ${달력.dropped}개 있다. 깨진 달력으로 기획하지 않는다: ${달력경로}`, 버려진회차: 달력.dropped };
  return { 달력 };
}

// 회차 하나에서 세 때의 칸 틀(창과 날짜 재료)을 만든다.
function 칸틀(달력) {
  const 틀 = [];
  for (const r of 달력.pbt) {
    const mn = r.abroadMN || null;
    const 한국날짜 = { 접수첫날: r.registerStart, 접수끝날: r.registerEnd, 시험일: r.exam, 발표일: r.announce };
    const 몽골날짜 = mn ? { 접수첫날: mn.receiptStart, 접수끝날: mn.receiptEnd, 시험일: mn.exam } : null;
    const 공통 = { 회차: r.round, 한국날짜, 몽골날짜 };
    const 몽골출처 = mn ? { 출처: mn.source, 확인일: 큰쪽(r.checkedAt, mn.checked) } : { 출처: r.source, 확인일: r.checkedAt };
    // 접수: 첫날부터 끝 이틀 전까지. 이틀 전이 첫날보다 앞서면 첫날 하루.
    const 접수첫 = mn ? mn.receiptStart : r.registerStart;
    const 접수끝 = mn ? mn.receiptEnd : r.registerEnd;
    틀.push({ ...공통, 때: '접수', 창첫날: 접수첫, 창끝날: 큰쪽(접수첫, 더하기(접수끝, -2)), ...몽골출처 });
    const 시험 = mn ? mn.exam : r.exam;
    틀.push({ ...공통, 때: '2주전', 창첫날: 더하기(시험, -14), 창끝날: 더하기(시험, -8), ...몽골출처 });
    // 발표는 늘 달력의 announce(몽골 발표일 칸이 없다).
    틀.push({ ...공통, 때: '발표', 창첫날: r.announce, 창끝날: 더하기(r.announce, 3), 출처: r.source, 확인일: r.checkedAt });
  }
  return 틀
    .filter(t => t.창첫날 >= 첫칸날)
    .map(t => ({ ...t, 표시: `시험달력:${t.회차}-${t.때}` }))
    .sort((a, b) => 때차례[a.때] - 때차례[b.때] || a.회차 - b.회차);
}

// 글에 쓸 날짜 목록. 기준날(낼날)에 지난 날짜는 빼고, 발표 편의 발표일만 남긴다.
function 날짜글만들기(t, 기준) {
  const 목록 = [];
  const { 한국날짜: k, 몽골날짜: m } = t;
  if (t.때 === '접수') {
    if (m && m.접수끝날 >= 기준) 목록.push(m.접수첫날, m.접수끝날);
    if (k.접수끝날 >= 기준) 목록.push(k.접수첫날, k.접수끝날);
  } else if (t.때 === '2주전') {
    if (m && m.시험일 >= 기준) 목록.push(m.시험일);
    if (k.시험일 >= 기준) 목록.push(k.시험일);
  } else {
    목록.push(k.발표일);
  }
  return [...new Set(목록)].sort().map(점날짜);
}

// ── 만든 편 찾기 ──
function 기획읽기(폴더) {
  let 글;
  try { 글 = fs.readFileSync(path.join(폴더, '기획.md'), 'utf8'); } catch { return null; }
  const 첫줄 = 글.split(/\r?\n/, 1)[0] || '';
  const 슬롯m = /슬롯\s*\**\s*(\d{4}-\d{2}-\d{2})/.exec(첫줄);
  const 슬롯 = 슬롯m && isCalendarDate(슬롯m[1]) ? 슬롯m[1] : null;
  const 표시 = [...new Set([...글.matchAll(표시꼴)].map(x => `시험달력:${Number(x[1])}-${x[2]}`))];
  const 공고m = /공고확인:\s*(\d{4}-\d{2}-\d{2})/.exec(글);
  return { 글, 슬롯, 표시, 공고확인: 공고m && isCalendarDate(공고m[1]) ? 공고m[1] : null };
}
const 폴더날짜 = 이름 => { const m = 이름.match(/_(\d{8})(?=$|_)/g); return m ? m[m.length - 1].slice(1) : '99999999'; };

function 만든편찾기(뿌리, 더할폴더) {
  const 편들 = [];
  let 이름들 = [];
  try { 이름들 = fs.readdirSync(뿌리, { withFileTypes: true }).filter(d => d.isDirectory() && /^LAB_.+_mn_.+/.test(d.name)).map(d => d.name); } catch { 이름들 = []; }
  const 본곳 = new Set();
  const 넣기 = 폴더 => {
    const 진짜 = path.resolve(폴더);
    if (본곳.has(진짜)) return;
    본곳.add(진짜);
    const 기획 = 기획읽기(진짜);
    if (기획 && 기획.표시.length) 편들.push({ 이름: path.basename(진짜), 폴더: 진짜, 슬롯: 기획.슬롯, 표시: 기획.표시 });
  };
  for (const 이름 of 이름들.sort()) 넣기(path.join(뿌리, 이름));
  if (더할폴더) 넣기(더할폴더);
  편들.sort((a, b) => 폴더날짜(a.이름).localeCompare(폴더날짜(b.이름)) || a.이름.localeCompare(b.이름));
  return 편들;
}

// ── 칸 셈 ──
function 칸셈(달력, 오늘, 편들) {
  const 칸들 = 칸틀(달력).map(t => ({ ...t, 만든편: null, 슬롯: null, 낼날: null, 밀릴날: null, 뺌: null, 늦음: false, 확인: [] }));
  const 표시로 = new Map(칸들.map(c => [c.표시, c]));
  for (const 표시 of 표시로.keys()) {
    const 같은 = 편들.filter(p => p.표시.includes(표시));
    if (!같은.length) continue;
    const c = 표시로.get(표시);
    c.만든편 = 같은[0].이름;
    c.슬롯 = 같은[0].슬롯;
    if (같은.length > 1) c.확인.push(`만든 편이 둘 이상이다(${같은.map(p => p.이름).join(', ')}). 먼저 올라간 편을 두고 뒤 편은 표시를 지운다`);
  }
  // 1) 만든 편이 있는 칸이 그 편의 슬롯 날짜로 주를 먼저 갖는다.
  const 주인 = new Map(); // 주 월요일 → [표시]
  for (const c of 칸들) {
    if (!c.만든편) continue;
    if (!c.슬롯) { c.확인.push(`만든 편 ${c.만든편}의 기획.md 첫 줄에서 슬롯 날짜를 읽지 못했다`); continue; }
    c.낼날 = c.슬롯;
    if (c.슬롯 < c.창첫날 || c.슬롯 > c.창끝날) c.확인.push(`만든 편 슬롯 ${c.슬롯}이 창 ${c.창첫날}~${c.창끝날} 밖이다`);
    const w = 주(c.슬롯);
    주인.set(w, [...(주인.get(w) || []), c.표시]);
  }
  for (const [w, 표시들] of 주인) {
    if (표시들.length < 2) continue;
    for (const 표시 of 표시들) 표시로.get(표시).확인.push(`${w} 주에 만든 달력 편이 둘 이상이다(${표시들.join(', ')})`);
  }
  const 남의주 = (d, 나) => (주인.get(주(d)) || []).some(x => x !== 나);
  const 고르기 = (c, 부터) => {
    for (let d = 큰쪽(부터, c.창첫날); d <= c.창끝날; d = 더하기(d, 1)) if (!남의주(d, c.표시)) return d;
    return null;
  };
  // 2) 나머지는 접수, 발표, 2주전 차례(같은 때면 회차가 작은 쪽)로 가장 이른 빈 주의 날을 고른다.
  for (const c of 칸들) {
    if (c.만든편) continue;
    const d = 고르기(c, 오늘);
    if (d) { c.낼날 = d; 주인.set(주(d), [...(주인.get(주(d)) || []), c.표시]); continue; }
    if (c.창끝날 < 오늘) { c.뺌 = `창 ${c.창첫날}~${c.창끝날}이 지났다`; continue; }
    const 가진 = new Set();
    for (let x = 큰쪽(오늘, c.창첫날); x <= c.창끝날; x = 더하기(x, 1)) for (const p of 주인.get(주(x)) || []) if (p !== c.표시) 가진.add(p);
    c.뺌 = `창 안 남은 날의 주를 ${[...가진].join(', ')} 칸이 가졌다`;
  }
  for (const c of 칸들) {
    if (c.낼날) c.밀릴날 = 고르기(c, 큰쪽(더하기(c.낼날, 1), 오늘));
    c.늦음 = !c.만든편 && !!c.낼날 && 사이(오늘, c.낼날) < 늦음날수;
    c.날짜글 = 날짜글만들기(c, c.낼날 || c.창첫날);
  }
  return 칸들;
}

const 내보낼꼴 = c => ({
  표시: c.표시, 회차: c.회차, 때: c.때, 창첫날: c.창첫날, 창끝날: c.창끝날, 낼날: c.낼날, 밀릴날: c.밀릴날,
  날짜글: c.날짜글, 한국날짜: c.한국날짜, 몽골날짜: c.몽골날짜, 출처: c.출처, 확인일: c.확인일,
  만든편: c.만든편, 뺌: c.뺌, 늦음: c.늦음, 확인: c.확인.length ? c.확인.join(' / ') : null,
});
const 보이나 = (c, 오늘) => c.창끝날 >= 오늘 && 사이(오늘, c.창첫날) <= 보이는날수;

/** 지금 보이는 칸 목록. → {오늘, 칸} 또는 {오류, 칸: []} */
function 칸목록({ 오늘, 달력경로 = 기본달력, 뿌리 = 기본뿌리 } = {}) {
  const 읽음 = 달력읽기(달력경로);
  if (읽음.오류) return { 오늘, 오류: 읽음.오류, ...(읽음.버려진회차 ? { 버려진회차: 읽음.버려진회차 } : {}), 칸: [] };
  const 칸들 = 칸셈(읽음.달력, 오늘, 만든편찾기(뿌리));
  return { 오늘, 칸: 칸들.filter(c => 보이나(c, 오늘)).map(내보낼꼴) };
}

// ── 대조 ──
function 글읽기(파일) { try { return fs.readFileSync(파일, 'utf8'); } catch { return null; } }
function JSON읽기(파일) { const t = 글읽기(파일); if (t == null) return null; try { return JSON.parse(t); } catch { return undefined; } }
// 준비.json의 경로는 저장소 기준(docs/마케팅/<편>/…)이거나 편 폴더 기준(게시/…)이다.
function 경로풀기(편폴더, p) {
  if (typeof p !== 'string' || !p) return null;
  const 편 = path.basename(편폴더);
  const 쪼갬 = p.split('/');
  const i = 쪼갬.indexOf(편);
  if (i >= 0) return path.join(편폴더, ...쪼갬.slice(i + 1));
  if (path.isAbsolute(p)) return p;
  return path.join(편폴더, p);
}
const 날짜들 = 글 => [...new Set(String(글).match(글날짜꼴) || [])];

function 대조({ 편폴더, 오늘, 달력경로 = 기본달력, 뿌리 = 기본뿌리 }) {
  const 폴더 = path.resolve(편폴더);
  const 이름 = path.basename(폴더);
  const 기획 = 기획읽기(폴더);
  if (!기획) return { 코드: 1, 줄: [`${이름}: 기획.md를 읽지 못했다`] };
  if (!기획.표시.length) return { 코드: 0, 줄: [`${이름}: 시험달력 표시가 없어 달력 편이 아니다`] };
  const 읽음 = 달력읽기(달력경로);
  if (읽음.오류) return { 코드: 2, 줄: [읽음.오류] };
  const 편들 = 만든편찾기(뿌리, 폴더);
  const 칸들 = 칸셈(읽음.달력, 오늘, 편들);
  const 표시 = 기획.표시[0];
  const 칸 = 칸들.find(c => c.표시 === 표시);
  if (!칸) return { 코드: 1, 줄: [`${이름}: ${표시} 칸이 달력에 없다(회차가 없거나 첫 칸 날 ${첫칸날} 앞의 창)`] };
  const 날짜글 = 날짜글만들기(칸, 기획.슬롯 || 칸.창첫날);
  const 결과 = { 하나: [], 둘: [], 셋: [], 넷: [], 다섯: [] };
  const 알림 = [];

  // 몽골 판과 판본 판의 글 파일을 준비.json에서 모은다.
  const 준비파일 = path.join(폴더, '게시', '준비.json');
  const 준비 = JSON읽기(준비파일);
  const 판들 = 준비 && Array.isArray(준비.판) ? 준비.판 : null;
  if (!판들) 결과.하나.push(`게시/준비.json을 읽지 못했거나 판이 없다`);
  const 몽골판 = (판들 || []).filter(p => 몽골계정.includes(p && p.계정));
  if (판들 && (몽골판.length !== 4 || new Set(몽골판.map(p => p.계정)).size !== 4)) 결과.하나.push(`몽골 판이 넷이 아니다(${몽골판.map(p => p.계정).join(', ') || '없음'})`);
  const 몽골파일 = new Set();
  const 몽골글 = []; // {곳, 글}
  for (const p of 몽골판) {
    const 게시글 = 경로풀기(폴더, p.게시글);
    const t = 게시글 && 글읽기(게시글);
    if (t == null) 결과.하나.push(`${p.계정} 게시글 파일을 읽지 못했다(${p.게시글 || '경로 없음'})`);
    else {
      몽골파일.add(게시글); 몽골글.push({ 곳: 상대(폴더, 게시글), 글: t });
      if (!날짜들(t).some(d => 날짜글.includes(d))) 결과.하나.push(`${상대(폴더, 게시글)}에 날짜글(${날짜글.join(', ')})의 날짜가 없다`);
    }
    if (p.첫댓글) {
      const f = 경로풀기(폴더, p.첫댓글);
      const c = f && 글읽기(f);
      if (c == null) 결과.하나.push(`${p.계정} 첫댓글 파일을 읽지 못했다(${p.첫댓글})`);
      else { 몽골파일.add(f); 몽골글.push({ 곳: 상대(폴더, f), 글: c }); }
    }
    if (p.원고) {
      const f = 경로풀기(폴더, p.원고);
      const j = f && JSON읽기(f);
      if (!j || typeof j !== 'object') { 결과.하나.push(`${p.계정} 원고를 읽지 못했다(${p.원고})`); continue; }
      몽골파일.add(f);
      const 곳 = 상대(폴더, f);
      const caption = typeof j.caption === 'string' ? j.caption : '';
      몽골글.push({ 곳: `${곳} caption`, 글: caption });
      if (typeof j.pinnedComment === 'string') 몽골글.push({ 곳: `${곳} pinnedComment`, 글: j.pinnedComment });
      if (!날짜들(caption).some(d => 날짜글.includes(d))) 결과.하나.push(`${곳} caption에 날짜글(${날짜글.join(', ')})의 날짜가 없다`);
    }
  }
  // 둘: 몽골 판 글의 날짜는 모두 날짜글 안.
  for (const { 곳, 글 } of 몽골글) {
    const 밖 = 날짜들(글).filter(d => !날짜글.includes(d));
    if (밖.length) 결과.둘.push(`${곳}에 달력 날짜글 밖의 날짜 ${밖.join(', ')}`);
  }
  // 셋: 판본 글에는 날짜가 없어야 한다.
  const 판본파일 = new Set();
  const 판본뿌리 = path.join(폴더, '게시', '판본');
  let 나라들 = [];
  try { 나라들 = fs.readdirSync(판본뿌리, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort(); } catch { 나라들 = []; }
  for (const 나라 of 나라들) {
    let 파일들 = [];
    try { 파일들 = fs.readdirSync(path.join(판본뿌리, 나라)).filter(f => f === '글.json' || /^원고_.+\.json$/.test(f)).sort(); } catch { 파일들 = []; }
    for (const f of 파일들) 판본파일.add(path.join(판본뿌리, 나라, f));
  }
  for (const p of 판들 || []) {
    if (!p || 몽골계정.includes(p.계정)) continue;
    for (const 키 of ['게시글', '원고']) {
      const f = 경로풀기(폴더, p[키]);
      if (f && !몽골파일.has(f)) 판본파일.add(f);
    }
  }
  const 읽은판본 = [];
  for (const f of [...판본파일].sort()) {
    const t = 글읽기(f);
    if (t == null) continue;
    읽은판본.push(f);
    const d = 날짜들(t);
    if (d.length) 결과.셋.push(`${상대(폴더, f)}에 날짜 ${d.join(', ')}가 있다. 판본 글에서 날짜를 지운다`);
  }
  if (!읽은판본.length) 알림.push('셋: 판본 없음, 판본을 만든 뒤 다시 돌린다');
  // 넷: 슬롯이 창 안이고 같은 주에 다른 달력 편 슬롯이 없다.
  if (기획.표시.length > 1) 결과.넷.push(`기획.md에 시험달력 표시가 둘 이상이다(${기획.표시.join(', ')})`);
  if (!기획.슬롯) 결과.넷.push('기획.md 첫 줄에서 슬롯 날짜를 읽지 못했다');
  else {
    if (기획.슬롯 < 칸.창첫날 || 기획.슬롯 > 칸.창끝날) 결과.넷.push(`슬롯 ${기획.슬롯}이 ${표시} 창 ${칸.창첫날}~${칸.창끝날} 밖이다`);
    const 겹침 = 편들.filter(p => p.폴더 !== 폴더 && p.슬롯 && 주(p.슬롯) === 주(기획.슬롯));
    if (겹침.length) 결과.넷.push(`같은 주에 다른 달력 편 슬롯이 있다(${겹침.map(p => `${p.이름} ${p.슬롯}`).join(', ')})`);
  }
  // 다섯: 공고확인 날짜가 달력 확인일과 같거나 뒤.
  if (!기획.공고확인) 결과.다섯.push('기획.md에 공고확인: 날짜가 없다');
  else if (기획.공고확인 < 칸.확인일) 결과.다섯.push(`공고확인 ${기획.공고확인}이 달력 확인일 ${칸.확인일}보다 앞이다`);

  const 줄 = [`${이름}: ${표시} 창 ${칸.창첫날}~${칸.창끝날} 슬롯 ${기획.슬롯 || '없음'} 날짜글 ${날짜글.join(', ') || '없음'}`];
  let 걸림 = 0;
  for (const [물음, 까닭들] of Object.entries(결과)) {
    if (까닭들.length) { 걸림 += 1; for (const x of 까닭들) 줄.push(`${물음} 아니오: ${x}`); } else 줄.push(`${물음} 예`);
  }
  줄.push(...알림);
  return { 코드: 걸림 ? 1 : 0, 줄, 결과 };
}

// ── 명령 ──
function 인자읽기(argv) {
  const 인자 = { json: false, 오늘: null, 대조: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--json') 인자.json = true;
    else if (a === '--오늘') { 인자.오늘 = argv[++i]; if (!isCalendarDate(인자.오늘)) return { 오류: `--오늘은 YYYY-MM-DD 날짜여야 한다: ${인자.오늘}` }; }
    else if (a === '--대조') { 인자.대조 = argv[++i]; if (!인자.대조) return { 오류: '--대조 뒤에 편 폴더를 준다' }; }
    else return { 오류: `모르는 인자: ${a}` };
  }
  return 인자;
}

/** 명령 하나를 돌려 {코드, 나감, 오류} 글을 돌려준다. 시험은 now, 달력경로, 뿌리를 바꿔 부른다. */
function 실행(argv, { now = new Date(), 달력경로 = 기본달력, 뿌리 = 기본뿌리 } = {}) {
  const 인자 = 인자읽기(argv);
  if (인자.오류) return { 코드: 2, 나감: '', 오류: `${인자.오류}\n` };
  const 오늘 = 인자.오늘 || 한국오늘(now);
  if (인자.대조) {
    const r = 대조({ 편폴더: 인자.대조, 오늘, 달력경로, 뿌리 });
    if (인자.json) return { 코드: r.코드, 나감: `${JSON.stringify({ 오늘, 코드: r.코드, 줄: r.줄 }, null, 2)}\n`, 오류: '' };
    return { 코드: r.코드, 나감: `${r.줄.join('\n')}\n`, 오류: '' };
  }
  const r = 칸목록({ 오늘, 달력경로, 뿌리 });
  const 코드 = r.오류 ? 2 : 0;
  if (인자.json) return { 코드, 나감: `${JSON.stringify(r, null, 2)}\n`, 오류: r.오류 ? `${r.오류}\n` : '' };
  if (r.오류) return { 코드, 나감: '', 오류: `${r.오류}\n칸을 내지 않는다.\n` };
  if (!r.칸.length) return { 코드, 나감: `${오늘}: 지금 보이는 시험 달력 칸이 없다\n`, 오류: '' };
  const 줄 = r.칸.map(c => [
    `${c.표시} 창 ${c.창첫날}~${c.창끝날} 낼날 ${c.낼날 || '없음'} 밀릴날 ${c.밀릴날 || '없음'}`,
    `  날짜글 ${c.날짜글.join(', ') || '없음'} 만든편 ${c.만든편 || '없음'}${c.늦음 ? ' 늦음' : ''}${c.뺌 ? ` 뺌: ${c.뺌}` : ''}${c.확인 ? ` 확인: ${c.확인}` : ''}`,
  ].join('\n'));
  return { 코드, 나감: `${오늘} 기준 시험 달력 칸 ${r.칸.length}개\n${줄.join('\n')}\n`, 오류: '' };
}

module.exports = { 실행, 칸목록, 대조, 한국오늘, 첫칸날, 기본달력, 기본뿌리 };

if (require.main === module) {
  const r = 실행(process.argv.slice(2));
  if (r.나감) process.stdout.write(r.나감);
  if (r.오류) process.stderr.write(r.오류);
  process.exitCode = r.코드;
}
