#!/usr/bin/env node
'use strict';
/**
 * 수집 자료를 워크스페이스 「수집」 칸에 올린다(2026-12-01). 서버 계약은
 * docs/마케팅/온라인마케팅지도/engagement/company/COLLECTED.md, 설계는 docs/디자인/수집자료_워크스페이스_20261201/설계.md.
 * 유호님 12-01 「수집되는 정보를 분리해서 적용해야 활용이 쉬울것같아」 · 「오픈소스 조사도 분리해서 제대로 확인하고 활용하기 편하게 바꿔」.
 *
 *   node tools/수집/워크스페이스올리기.js 오픈소스 [--날짜 YYYY-MM-DD] [--일수 30] [--보관함 <폴더>] [--실행]
 *
 * 칸의 판은 통째로 갈아 끼운다. 그래서 오늘 회차만이 아니라 지난 --일수(기본 30일) 회차가 추천한 것을 새것부터 모아 한 판으로 올린다.
 * 사람이 고르지 않은 추천이 다음 회차에 사라지지 않게 하려는 것이다. 판단(써 볼 것 · 써 봄 · 보류 · 안 씀)은 서버가 갖고,
 * 올린 답으로 받은 판단은 보관함의 워크스페이스판단.json에 적는다. 오픈소스조사.js가 그 「안 씀」을 다시 추천하지 않는다.
 *
 * 줄의 칸은 셋으로 나눈다(Fable 설계 검토 P2-5). facts는 모으기가 API로 읽은 값만, readme는 조사관 인용과 README 대조 결과,
 * take는 조사관이 쓴 것이다. 조사관이 말한 숫자 · 라이선스는 facts에 넣지 않는다. 「상업 가능」 같은 단정도 만들지 않는다.
 * --실행이 없으면 올리지 않고 줄 수와 첫 줄만 보인다. 올릴 때는 작업실 자동화 자격으로 들어가고 끝에 로그아웃한다.
 */
const fs = require('node:fs');
const path = require('node:path');
const 조사 = require('./오픈소스조사.js');

const 날꼴 = /^\d{4}-\d{2}-\d{2}$/;
const 판단파일 = '워크스페이스판단.json';
const 서울날 = (ms = Date.now()) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
const 읽기 = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const 자름 = (s, n) => (typeof s === 'string' ? s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, n) : '');
const 한줄 = (s, n) => 자름(String(s ?? '').replace(/\s+/g, ' '), n);
const 천 = (n) => (Number.isFinite(n) ? Number(n).toLocaleString('en-US') : '');
const 웹주소 = (u) => { try { const p = new URL(String(u || '')); return ['http:', 'https:'].includes(p.protocol) && !p.username && !p.password ? p.href : ''; } catch { return ''; } };

/** 모으기가 읽은 값만 facts로 만든다. 최근 90일 올림은 마지막 올림 날짜로 센다. */
function 사실칸(c, 오늘) {
  if (!c) return [];
  const 칸 = [];
  const 넣기 = (label, value) => { const v = 한줄(value, 300); if (v) 칸.push({ label, value: v }); };
  넣기('어디', c.곳);
  if (c.곳 === 'GitHub') {
    넣기('별', 천(c.별));
    if (c.오름주) 넣기('이번 주', `+${천(c.오름주)}`);
    넣기('언어', c.언어);
  } else {
    넣기('좋아요', 천(c.좋아요));
    if (c.곳 === '허깅페이스 모델') { 넣기('내려받기', 천(c.내려받기)); 넣기('갈래', c.갈래); }
  }
  넣기('라이선스', c.라이선스 || '모름');
  if (c.올린날) {
    넣기('마지막 올림', c.올린날);
    const 날수 = Math.round((Date.parse(오늘) - Date.parse(c.올린날)) / 86400e3);
    if (Number.isFinite(날수)) 넣기('최근 90일 올림', 날수 <= 90 ? '있음' : '없음');
  }
  넣기('만든 날', c.만든날);
  if (c.보관됨) 넣기('보관됨', '예(더 고치지 않는 저장소)');
  return 칸.slice(0, 16);
}

const 드는일말 = Object.freeze({ 하: '적음', 중: '보통', 상: '많음' });

/** 조사관 의견 → readme(인용 대조)와 take(조사관이 쓴 것). 앞 의견이 먼저다. */
function 의견칸(의견들) {
  const 인용 = 의견들.find((o) => o.evidence?.quote && 웹주소(o.evidence?.url));
  const readme = 인용 ? { quote: 자름(인용.evidence.quote, 600), url: 웹주소(인용.evidence.url), matched: 인용.evidence.확인 === true } : null;
  const 첫 = 의견들[0] || {};
  // 조사관이 말한 라이선스 판단(「상업 이용 가능」 같은 말)은 싣지 않는다 — 라이선스는 facts의 API 값만 보인다(Fable P2-5)
  const 걸림 = [...new Set(의견들.flatMap((o) => o.risks || []))].join(' · ');
  return {
    readme,
    take: {
      where: 자름(첫.where, 600), how: 자름(첫.how, 600), gain: 자름(첫.gain, 600),
      // 화면은 「드는 일」 이름 칸 옆에 이 값만 보인다 — 이름을 값에 다시 붙이지 않는다(Fable collected-screen F4)
      // 상속된 이름(__proto__ · constructor)은 값이 아니다 — 제 키만 읽는다(GPT collected-backend-p2 GA1)
      cost: Object.hasOwn(드는일말, String(첫.effort)) ? 드는일말[String(첫.effort)] : '',
      risk: 자름(걸림, 600),
    },
  };
}

/** 보관함의 지난 회차들(새것부터)에서 칸의 판을 짓는다. → { rows, 회차들 } */
function 오픈소스판(보관함, { 오늘 = 서울날(), 일수 = 30, 한도 = 200 } = {}) {
  const 끝 = Date.parse(오늘) - 일수 * 86400e3;
  let 날들 = [];
  try { 날들 = fs.readdirSync(보관함).filter((n) => 날꼴.test(n) && n <= 오늘 && Date.parse(n) >= 끝).sort().reverse(); } catch { /* 보관함 없음 */ }
  const 본것 = 읽기(path.join(보관함, '본것.json')) || {};
  const 이름 = Object.fromEntries(Object.entries(조사.조사관들).map(([k, v]) => [k, v.이름]));
  const rows = [], 본 = new Set(), 회차들 = [];
  for (const 날 of 날들) {
    const 합침 = 읽기(path.join(보관함, 날, '합침.json'));
    const 후보 = 읽기(path.join(보관함, 날, '후보.json'));
    if (!합침 || !Array.isArray(합침.fit)) continue;
    회차들.push(날);
    const 맵 = new Map((후보?.후보 || []).map((c) => [c.id, c]));
    for (const f of 합침.fit) {
      if (본.has(f.id) || rows.length >= 한도) continue;
      const c = 맵.get(f.id);
      const url = 웹주소(c?.주소);
      if (!c || !url) continue;
      본.add(f.id);
      const { readme, take } = 의견칸(f.의견 || []);
      rows.push({
        id: 자름(f.id, 200), title: 한줄(c.이름 || f.id, 200), url, source: 한줄(c.곳, 80),
        collectedAt: 날, firstSeenAt: 날꼴.test(본것[f.id]?.처음 || '') && 본것[f.id].처음 <= 날 ? 본것[f.id].처음 : 날,
        facts: 사실칸(c, 날), readme, take,
        reviewers: [...new Set((f.의견 || []).map((o) => 이름[o.누가] || o.누가))].map((x) => 한줄(x, 24)).filter(Boolean).slice(0, 4),
        localPath: 자름(path.join(보관함, 날, '보고.md'), 260),
      });
    }
  }
  return { rows, 회차들 };
}

/** 칸 하나를 올린다. 연결은 시험이 바꿔 끼운다. 돌려주는 값: 서버 답 { stored, changed, decisions } */
async function 올리기(칸, rows, { 연결, generatedAt = new Date().toISOString() } = {}) {
  const connect = 연결 || require('../작업실예약.js').connect;
  const 직접 = !연결 && !process.env.SYNK_WORKSPACE_SESSION;
  const ws = await connect({});
  try {
    return await ws.post(`/api/collected/${칸}/snapshot`, { version: 1, generatedAt, rows });
  } finally {
    if (직접) { try { await ws.post('/api/logout', {}); } catch { /* 세션은 서버 기한에 끝난다 */ } }
  }
}

/** 받은 판단을 보관함에 적는다. 오픈소스조사.js가 「안 씀」을 다시 추천하지 않는 데 쓴다. */
function 판단쓰기(보관함, 칸, decisions, 지금 = new Date().toISOString()) {
  const 파일 = path.join(보관함, 판단파일);
  const 앞 = 읽기(파일) || {};
  앞[칸] = { 받은때: 지금, 판단: (decisions || []).map((d) => ({ id: String(d.id), status: String(d.status) })) };
  fs.mkdirSync(보관함, { recursive: true });
  fs.writeFileSync(파일, JSON.stringify(앞, null, 1));
  return 파일;
}

/** 보관함에 적힌 그 칸의 「안 씀」 id들 */
function 안씀(보관함, 칸 = 'opensource') {
  return new Set((읽기(path.join(보관함, 판단파일))?.[칸]?.판단 || []).filter((d) => d.status === '안 씀').map((d) => d.id));
}

async function main(argv) {
  const 값 = (k, d) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
  const 무엇 = argv[0];
  if (무엇 !== '오픈소스') { console.error('쓰는 법: node tools/수집/워크스페이스올리기.js 오픈소스 [--날짜 YYYY-MM-DD] [--일수 30] [--보관함 <폴더>] [--실행]'); return 2; }
  const 보관함 = path.resolve(값('--보관함', 조사.기본보관함));
  const 오늘 = 값('--날짜', 서울날());
  const { rows, 회차들 } = 오픈소스판(보관함, { 오늘, 일수: Number(값('--일수', 30)) || 30 });
  if (!argv.includes('--실행')) {
    console.log(`올리지 않음(--실행 없음) · 오픈소스 줄 ${rows.length} · 회차 ${회차들.join(', ') || '없음'}`);
    if (rows[0]) console.log(JSON.stringify(rows[0], null, 1));
    return 0;
  }
  const 답 = await 올리기('opensource', rows);
  const 파일 = 판단쓰기(보관함, 'opensource', 답.decisions);
  console.log(JSON.stringify({ 칸: 'opensource', 줄: rows.length, 저장: 답.stored, 바뀜: 답.changed, 판단: (답.decisions || []).length, 판단파일: 파일 }));
  return 0;
}

if (require.main === module) main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.stack || e.message); process.exitCode = e.code === 'NO_CREDENTIAL' ? 3 : 1; });
module.exports = { 사실칸, 의견칸, 오픈소스판, 올리기, 판단쓰기, 안씀, 판단파일 };
