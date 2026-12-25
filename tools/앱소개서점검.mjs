#!/usr/bin/env node
// 앱 소개서 점검(2026-12-19, 유호님 「응, 붙여 줘」).
//   앱 소개서가 「출시 예정」으로 적은 기능이 열렸는지, 소개서 PDF의 세 사본(저장소 판, 홈 사본, synk.im 파일)이 같은지를
//   아침 점검(tools/아침점검.js)이 매일 본다. 12-18 아침 SYNK LEVEL 앱 안 실전 모의가 열린 뒤에도 소개서가 몇 시간 동안
//   출시 예정으로 적고 있었다. 그런 일을 사람이 기억하지 않아도 알아채게 하려는 점검이다. 감시 목록은 docs/발표물/앱소개서_감시.json에 있다.
//
//   약속 줄: 원고(docs/발표물/_src_앱소개서_*.html)의 한 문장 안에 표지(출시 예정, 정식 출시, 사전예약 따위)와 약속 낱말이 함께 있는 줄.
//     한국어가 아닌 판(몽골어 판 따위)은 감시 목록의 그 소개서에 그 말의 표지를 더 적는다. 약속 낱말과 허용은 띄어쓰기와 대소문자를 가리지 않는다.
//     쪽은 class에 sl이 있는 칸을 차례로 센다(여섯 권 모두 PDF 쪽 수와 같다). 알림이 고칠 쪽을 이 셈으로 알려 준다.
//   기능이 열렸다는 신호: 판의 장이 반영됨이나 닫음이 됨(닫음은 반영됨 뒤에만 온다), 제목 낱말로 찾은 장이 그렇게 됨,
//     판 밖에서 만들어 보류에 머문 장에 「공개함」 같은 적음이 생김, 결정 표에 그 기능을 공개했다는 행이 생김, 정해 둔 날이 옴.
//     제목과 결정은 띄어쓰기를 지우고 맞추며, 설계나 일정을 정한 결정 행은 공개로 치지 않는다. 감시를 시작한 날(부터) 전의 기록은 보지 않는다.
//   신호가 와도 소개서에 그 약속 줄이 없으면 싣지 않는다. 있으면 날마다 싣고, 고친 뒤에는 감시 목록의 그 약속에 끝을 적는다
//     (한 문장에 두 약속이 함께 있으면 하나만 고쳐도 줄이 남기 때문이다). 거짓 신호는 감시 목록의 찾기 낱말을 좁혀 끈다.
//   세 사본: 내용이 다르거나 synk.im 파일을 못 읽으면 둘째 날부터, 파일이 없거나 PDF가 아니면 그날 바로 싣는다.
//     synk.im은 GitHub Pages라 캐시가 10분이고 PDF에는 방문 세기 코드가 없어, 사람이 받는 주소 그대로 받는다.
//   문제가 없는 날은 아무것도 싣지 않는다. 읽기만 하고 로그인, 브라우저, AI를 쓰지 않는다.
//   node tools/앱소개서점검.mjs [--json]   지금 상태를 보인다(기록 파일은 쓰지 않는다)
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import 표 from './lib/표.js';

const 여기 = path.dirname(fileURLToPath(import.meta.url));
export const 기본뿌리 = path.join(여기, '..');
export const 기본설정파일 = path.join(기본뿌리, 'docs', '발표물', '앱소개서_감시.json');
export const 기본상태파일 = (env = process.env) =>
  path.join(env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', '앱소개서점검.json');

const 날꼴 = /^\d{4}-\d\d-\d\d$/;
const 장꼴 = /^\d{6}-[A-Z]+-[a-z0-9-]+$/;
const 반영상태 = new Set(['반영됨', '닫음']);
// 표지: 아직 열지 않은 것을 알리는 말. 띄어쓰기를 지운 글에서 찾는다.
export const 표지 = /출시예정|예정입니다|날짜미정|정식출시|사전예약/;
// 결정 행 제목: 기능을 열었다는 말이 있고, 열기 전의 행(설계, 일정, 시안 따위)이 아니어야 한다.
const 공개말 = /공개|출시|열었|연다|열기|열림|켰다|켠다/;
const 열기전 = /(?:공개|출시|열기|켜기)(?:하기)?전/;
const 결정아님 = /설계|일정|계획|예정|미루|미룸|보류|취소|시안|검토|초안/;
// 장 제목: 조사나 초안만 하는 장은 반영돼도 기능이 열린 것이 아니다.
const 장아님 = /조사|초안/;
// 보류에 머문 판 밖 장의 적음: 만들어 공개했다는 말. 되돌리거나 미룬 말은 뺀다.
const 적음공개 = /공개함|공개했|출시함|출시했|열었|켰다|켰음|열어둠|켜둠/;
const 적음아님 = /예정|미루|미룸|되돌|취소|철회/;
const 머리 = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) SYNK-app-intro-check', accept: 'application/pdf' };
const 받기한도ms = 20_000;
const 다시받기ms = [2_000, 5_000];
const 바로까닭 = new Set(['HTTP_404', 'HTTP_410', 'NOT_PDF', 'REDIRECTED']);

export const 한국날 = (ms) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
const 날말 = (d) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
const 해날말 = (d) => `${d.slice(0, 4)}년 ${날말(d)}`;
const 꼴오류 = (말) => Object.assign(new Error(말), { code: 'SHAPE_CHANGED' });
const 띄움없이 = (s) => String(s).replace(/\s+/g, '');
const 짧게 = (s, n = 40) => { const t = String(s).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };
const 받침있음 = (말) => {
  const m = String(말).match(/[가-힣](?=[^가-힣]*$)/);
  return Boolean(m) && (m[0].charCodeAt(0) - 0xac00) % 28 !== 0;
};
const 이가 = (말) => `${말}${받침있음(말) ? '이' : '가'}`;
// 제목 낱말은 띄어쓰기를 지운 글에 띄어쓰기를 지운 정규식으로 맞춘다(「35분 점검」과 「35분점검」을 같게).
const 정규식 = (r, 자리) => {
  try { return new RegExp(띄움없이(r), 'i'); } catch { throw 꼴오류(`정규식 꼴: ${자리}`); }
};
const 모두맞음 = (rs, 글) => { const d = 띄움없이(글); return rs.every((r) => r.test(d)); };
// 약속 낱말과 허용은 띄어쓰기와 대소문자를 지운 글끼리 견준다(몽골어 판의 키릴 문자도 대소문자 없이).
const 맞춤 = (s) => 띄움없이(s).toLowerCase();
// 그 소개서의 표지: 기본 표지에 감시 목록의 그 소개서가 더 적은 표지(그 판의 말로 쓴 정규식)를 더한다.
export const 소개서표지 = (x) => (x?.표지 ? 정규식(`(?:${표지.source})|(?:${x.표지})`, `${x.id}/표지`) : 표지);
export const 쪽말 = (쪽들) => {
  const 말 = [...new Set(쪽들)].sort((a, b) => a - b).map((n) => `${n}쪽`);
  return 말.length === 2 ? `${말[0]}과 ${말[1]}` : 말.join(', ');
};

export function 설정읽기(파일 = 기본설정파일) {
  let s;
  try { s = JSON.parse(fs.readFileSync(파일, 'utf8')); } catch (e) { throw Object.assign(꼴오류('감시 목록을 읽지 못했다'), { cause: e }); }
  if (!Array.isArray(s?.소개서) || !s.소개서.length || !Array.isArray(s?.약속)) throw 꼴오류('소개서나 약속이 없다');
  if (!날꼴.test(s.부터 || '')) throw 꼴오류('부터 날짜 꼴');
  const ids = new Set();
  for (const x of s.소개서) {
    if (!x?.id || !x.이름 || ids.has(x.id) || !/^docs\/발표물\/_src_앱소개서_[^/]+\.html$/.test(x.원고 || '')) throw 꼴오류(`소개서 꼴: ${x?.id}`);
    if (!/^docs\/발표물\/앱소개서_[^/]+\.pdf$/.test(x.pdf || '')) throw 꼴오류(`pdf 꼴: ${x.id}`);
    if (Boolean(x.홈) !== Boolean(x.주소)) throw 꼴오류(`사본 꼴: ${x.id}`);
    if (x.주소 && !/^https:\/\/synk\.im\/apps\/[a-z0-9-]+\.pdf$/.test(x.주소)) throw 꼴오류(`주소 꼴: ${x.id}`);
    if (x.홈 && (!/^experiences\/synk-home-v2\/public\/apps\/[a-z0-9-]+\.pdf$/.test(x.홈) || path.posix.basename(x.홈) !== path.posix.basename(x.주소))) throw 꼴오류(`홈 꼴: ${x.id}`);
    if (x.허용 !== undefined && !(Array.isArray(x.허용) && x.허용.every((w) => typeof w === 'string' && w.trim()))) throw 꼴오류(`허용 꼴: ${x.id}`);
    // 더 적은 표지는 정규식이어야 하고, 빈 글에 맞으면 모든 문장이 약속 줄이 되므로 받지 않는다
    if (x.표지 !== undefined && !(typeof x.표지 === 'string' && x.표지.trim() && !소개서표지(x).test(''))) throw 꼴오류(`표지 꼴: ${x.id}`);
    ids.add(x.id);
  }
  const 약속ids = new Set();
  for (const p of s.약속) {
    if (!p?.id || !p.무엇 || 약속ids.has(p.id) || !Array.isArray(p.소개서) || !p.소개서.every((i) => ids.has(i))) throw 꼴오류(`약속 꼴: ${p?.id}`);
    if (p.소개서.length && !(Array.isArray(p.글) && p.글.length && p.글.every((w) => typeof w === 'string' && w.trim()))) throw 꼴오류(`글 꼴: ${p.id}`);
    if (!p.소개서.length && (p.글 !== undefined || !(typeof p.비공개 === 'string' && p.비공개.trim()))) throw 꼴오류(`소개서 없는 약속은 비공개 자리만: ${p.id}`);
    if (p.끝 !== undefined && !(typeof p.끝 === 'string' && p.끝.trim())) throw 꼴오류(`끝 꼴: ${p.id}`);
    if (!Array.isArray(p.신호) || !p.신호.length) throw 꼴오류(`신호가 없다: ${p.id}`);
    for (const g of p.신호) {
      const 열쇠 = Object.keys(g || {});
      if (열쇠.length !== 1) throw 꼴오류(`신호 꼴: ${p.id}`);
      const [k] = 열쇠;
      if (k === '날') { if (!날꼴.test(g.날)) throw 꼴오류(`신호 날짜 꼴: ${p.id}`); }
      else if (k === '장') { if (!장꼴.test(g.장)) throw 꼴오류(`신호 장 꼴: ${p.id}`); }
      else if (k === '장찾기' || k === '결정찾기') {
        if (!Array.isArray(g[k]) || !g[k].length || !g[k].every((r) => typeof r === 'string' && r)) throw 꼴오류(`신호 ${k} 꼴: ${p.id}`);
        for (const r of g[k]) 정규식(r, `${p.id}/${k}`);
      } else throw 꼴오류(`모르는 신호: ${p.id}/${k}`);
    }
    약속ids.add(p.id);
  }
  return s;
}

// 보이는 글을 문장으로 나눈다. 덩이 태그(칸, 줄, 머리글)는 줄을 끊고, 안쪽 태그는 띄어 쓴다.
const 덩이태그 = /<\/?(?:p|div|li|ul|ol|td|th|tr|table|thead|tbody|tfoot|caption|h[1-6]|section|article|header|footer|figure|figcaption|br|hr|dt|dd|dl|aside|nav|main|blockquote|pre)\b[^>]*>/gi;
const 낱자 = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const 풀기 = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') {
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return Number.isFinite(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  }
  return 낱자[e.toLowerCase()] ?? m;
});
const 군것빼기 = (html) => String(html)
  .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
  .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
  .replace(/<!--[\s\S]*?-->/g, ' ');
export function 문장들(html) {
  const 글 = 풀기(군것빼기(html).replace(덩이태그, '\n').replace(/<[^>]+>/g, ' '));
  const 나온 = [];
  for (const 줄 of 글.split('\n')) {
    for (const 조각 of 줄.split(/(?<=[다요]\.)|(?<=[.!?])\s+/)) {
      const t = 조각.replace(/\s+/g, ' ').trim();
      if (t) 나온.push(t);
    }
  }
  return 나온;
}

// 쪽마다 문장을 나눈다. 쪽은 class에 sl이 있는 section이나 div가 열리는 자리부터 다음 쪽 전까지다. 쪽 칸이 없으면 빈 배열.
const 칸머리 = /<(?:section|div)\b[^>]*?\sclass\s*=\s*(["'])([^"']*)\1[^>]*>/gi;
export function 쪽나누기(html) {
  const 깨끗 = 군것빼기(html);
  const 시작 = [];
  for (const m of 깨끗.matchAll(칸머리)) if (m[2].split(/\s+/).includes('sl')) 시작.push(m.index);
  return 시작.map((s, i) => ({ 쪽: i + 1, 문장: 문장들(깨끗.slice(s, 시작[i + 1] ?? 깨끗.length)) }));
}

// 약속이 적힌 자리: 표지와 약속 낱말이 한 문장에 함께 있는 문장들. 표는 그 소개서의 표지(소개서표지)다.
export function 약속자리(쪽들, 글, 표 = 표지) {
  const 낱말 = 글.map(맞춤);
  const 나온 = [];
  for (const { 쪽, 문장 } of 쪽들) {
    for (const s of 문장) {
      const d = 맞춤(s);
      if (표.test(d) && 낱말.some((w) => d.includes(w))) 나온.push({ 쪽, 문장: s });
    }
  }
  return 나온;
}

// 표지가 있는데 어느 약속 낱말도 없고 허용한 문장(띄어쓰기와 끝의 쪽 번호 「3 / 15」를 빼고 통째로 같은 문장)도 아닌 문장.
// 감시 목록에 없는 새 약속이다. 허용은 「출시 예정인 것」 같은 머리글에만 쓴다.
export function 맡지않은줄(쪽들, 낱말들, 허용 = [], 표 = 표지) {
  const 낱 = 낱말들.map(맞춤);
  const 허 = new Set(허용.map(맞춤));
  const 나온 = [];
  for (const { 쪽, 문장 } of 쪽들) {
    for (const s of 문장) {
      const d = 맞춤(s);
      if (표.test(d) && !낱.some((w) => d.includes(w)) && !허.has(d.replace(/\d+\/\d+$/, ''))) 나온.push({ 쪽, 문장: s });
    }
  }
  return 나온;
}

// 판의 장에서 제목, 상태, 적음 기록만 읽는다. 장 파일 꼴과 기록 줄 꼴은 tools/오리진판.js의 장파일인가 · 기록식과 같다.
//   기록식처럼 종류를 모두 놓고 읽어야 상태 줄의 글 안에 「: 적음 —」이 있어도 적음으로 잘못 읽지 않는다.
const 기록종류 = ['설계중', '유호님께', '기획됨', '만드는중', '검수중', '반영됨', '닫음', '보류', '버림', '적음', '지적', '놓음', '이어받음', '설계검토'];
const 기록식 = new RegExp(`^- (\\d{4}-\\d{2}-\\d{2}) (\\d{2}:\\d{2}) (.+?): (${기록종류.join('|')})(?: — (.*))?$`);
export function 판읽기(폴더) {
  if (!fs.existsSync(폴더)) throw 꼴오류('판 폴더가 없다');
  return fs.readdirSync(폴더, { withFileTypes: true })
    .filter((d) => d.isFile() && d.name.endsWith('.md') && d.name !== 'README.md' && !/^[._]/.test(d.name))
    .map((d) => {
      const 줄들 = fs.readFileSync(path.join(폴더, d.name), 'utf8').replace(/^﻿/, '').split(/\r?\n/);
      const 첫절 = 줄들.findIndex((l) => /^##(?!#)\s/.test(l));
      const 머리글 = (첫절 < 0 ? 줄들 : 줄들.slice(0, 첫절)).join('\n');
      const 기록머리 = 줄들.findIndex((l) => /^##(?!#)\s+기록\s*$/.test(l));
      const 적음 = [];
      if (기록머리 >= 0) {
        for (let i = 기록머리 + 1; i < 줄들.length && !/^##(?!#)\s/.test(줄들[i]); i += 1) {
          const m = 기록식.exec(줄들[i].trim());
          if (m && m[4] === '적음') 적음.push({ 날: m[1], 글: m[5] || '' });
        }
      }
      return {
        id: d.name.slice(0, -3),
        제목: (머리글.match(/^#\s+(.+)$/m)?.[1] || '').trim(),
        상태: (머리글.match(/^- 상태:\s*(.+)$/m)?.[1] || '').trim(),
        적음,
      };
    });
}

// 결정 표(지금 표와, 부터 달 이후의 달별 보관)에서 부터 날 이후 행의 날짜와 제목(「 · 」 앞)만 읽는다
export function 결정행들(뿌리, 부터) {
  const 보관 = path.join(뿌리, 'docs', '_ops', '보관');
  const 파일들 = [path.join(뿌리, 'docs', '_ops', '결정.md')];
  let 이름들 = [];
  try { 이름들 = fs.readdirSync(보관); } catch { /* 보관 폴더가 없으면 지금 표만 본다 */ }
  for (const n of 이름들.sort()) {
    const m = n.match(/^결정_(\d{4}-\d\d)\.md$/);
    if (m && m[1] >= 부터.slice(0, 7)) 파일들.push(path.join(보관, n));
  }
  const 행 = [];
  for (const f of 파일들) {
    for (const 줄 of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
      const m = 줄.match(/^\|\s*(\d{4}-\d\d-\d\d)\s*\|\s*[^|]*?\|\s*(.*)/);
      const 제목 = m && m[2].replace(표.바뀜표, '').match(/^\[([^\]]*)\]/);
      if (제목 && m[1] >= 부터) 행.push({ 날: m[1], 제목: 제목[1].split(' · ')[0].trim() });
    }
  }
  return 행;
}

// 약속의 신호 가운데 처음 온 것(없으면 null)
export function 신호판정(약속, { 판 = [], 결정 = [], 오늘, 부터 = '0000-00-00' }) {
  for (const g of 약속.신호) {
    if (g.날) {
      if (오늘 >= g.날) return { 종류: '날', 날: g.날, 근거: 해날말(g.날) };
      continue;
    }
    if (g.장 || g.장찾기) {
      const rs = g.장찾기 ? g.장찾기.map((r) => 정규식(r, 약속.id)) : null;
      const 장들 = g.장 ? 판.filter((x) => x.id === g.장)
        : 판.filter((x) => 모두맞음(rs, `${x.id} ${x.제목}`) && !장아님.test(띄움없이(x.제목)));
      for (const c of 장들) {
        const 이름 = 짧게(c.제목 || c.id);
        if (반영상태.has(c.상태)) return { 종류: '장', 근거: `판 「${이름}」 ${c.상태}` };
        if (c.상태 !== '보류') continue;
        const e = (c.적음 || []).find((x) => {
          const t = 띄움없이(x.글);
          return x.날 >= 부터 && x.날 <= 오늘 && 적음공개.test(t) && !적음아님.test(t) && !열기전.test(t);
        });
        if (e) return { 종류: '장', 근거: `판 「${이름}」 ${날말(e.날)} 적음 「${짧게(e.글)}」` };
      }
      continue;
    }
    const rs = g.결정찾기.map((r) => 정규식(r, 약속.id));
    const d = 결정.find((x) => {
      const t = 띄움없이(x.제목);
      return x.날 <= 오늘 && 공개말.test(t) && !결정아님.test(t) && !열기전.test(t) && rs.every((r) => r.test(t));
    });
    if (d) return { 종류: '결정', 근거: `결정 ${날말(d.날)} 「${짧게(d.제목)}」` };
  }
  return null;
}

const 목록자리 = '감시 목록(docs/발표물/앱소개서_감시.json)';
const 권수 = { 2: '두', 3: '세', 4: '네', 5: '다섯', 6: '여섯', 7: '일곱', 8: '여덟' };

// 원고들: { 소개서 id: 쪽나누기 결과 | null(못 읽음) }
// 사본: { 소개서 id: { 저장소: sha | null, 홈: sha | null, 라이브: { ok: true, sha } | { ok: false, 까닭 } | null(안 봄) } }
export function 판정({ 설정, 원고들 = {}, 판 = [], 결정 = [], 사본 = {}, 상태 = {}, 지금 = Date.now() }) {
  const 오늘 = 한국날(지금);
  const 이벤트들 = [];
  const 줄들 = [];
  const 알림 = (id, title, detail) => 이벤트들.push({ id, kind: 'app_intro', needs_attention: true, notify: true, title, detail });
  const 소개서 = new Map(설정.소개서.map((x) => [x.id, x]));
  const 이름 = (i) => 소개서.get(i)?.이름 || i;
  const 읽힘 = (i) => Array.isArray(원고들[i]) && 원고들[i].length > 0;

  const 빠진원고 = 설정.소개서.filter((x) => !읽힘(x.id));
  if (빠진원고.length) {
    알림('app-intro-source-missing', '앱 소개서 원고를 읽지 못했어요',
      `${빠진원고.map((x) => x.원고).join(', ')}를 읽지 못했거나 쪽 칸(class에 sl)을 찾지 못했어요. 이름이나 짜임을 바꿨다면 ${목록자리}과 tools/앱소개서점검.mjs도 맞춰 주세요.`);
  }

  for (const p of 설정.약속) {
    if (p.끝) { 줄들.push(`약속 ${p.id}: 끝(${p.끝})`); continue; }
    const 근거 = 신호판정(p, { 판, 결정, 오늘, 부터: 설정.부터 });
    const 자리 = p.소개서.filter(읽힘).map((i) => ({ i, 쪽: 약속자리(원고들[i], p.글, 소개서표지(소개서.get(i))).map((x) => x.쪽) })).filter((x) => x.쪽.length);
    const 자리말 = 자리.map((x) => `${이름(x.i)}(${쪽말(x.쪽)})`).join(', ');
    줄들.push(`약속 ${p.id}(${p.무엇}): ${근거 ? `신호 있음, ${근거.근거}` : '신호 없음'}. ${p.소개서.length ? (자리말 ? `적힌 곳 ${자리말}` : '적힌 곳 없음') : `비공개 소개서(${p.비공개})`}`);
    if (!근거) continue;
    if (p.소개서.length && !자리.length) continue;
    // 아침 알림은 설명을 자르므로(항목이 많으면 75자) 어느 소개서 몇 쪽인지는 제목에 싣는다.
    const 제목 = !p.소개서.length ? `${p.무엇.replace(/\s*정식 출시$/, '')} 소개서를 고칠 때예요`
      : 자리.length === 1 ? `${이름(자리[0].i)} 소개서 ${쪽말(자리[0].쪽)}을 고칠 때예요`
        : `소개서 ${권수[자리.length] ? `${권수[자리.length]} 권` : `${자리.length}권`}을 고칠 때예요: ${자리말}`;
    const 때 = 근거.종류 === '날'
      ? `${이가(해날말(근거.날))} 됐어요(${p.무엇}). 출시했다면 출시 예정 줄을 지금에 맞게, 미뤘다면 날짜를 고쳐 주세요.`
      : `${이가(p.무엇)} 열렸다는 신호가 있어요(${근거.근거}). 출시 예정 줄을 지금에 맞게 고쳐 주세요.`;
    const 할일 = p.소개서.length
      ? ` 고친 뒤 세 사본(저장소 판, 홈 사본, synk.im 파일)을 같은 판으로 바꾸고, ${목록자리}의 이 약속도 고쳐 주세요(다 열렸으면 끝을 적어요).`
      : ` ${p.비공개}대로 다시 굽고, ${목록자리}의 이 약속도 고쳐 주세요(다 고쳤으면 끝을 적어요).`;
    알림(`app-intro-promise-${p.id}`, 제목, `${때}${할일}`);
  }

  // 세 사본 대조: 내용 다름과 못 읽음은 처음 본 날을 적어 둘째 날부터, 파일 없음 · PDF 아님 · 다른 곳으로 넘김은 그날 바로 싣는다
  const 처음 = 상태?.처음 && typeof 상태.처음 === 'object' && !Array.isArray(상태.처음) ? 상태.처음 : {};
  const 새처음 = {};
  const 바로 = [];
  const 다름 = [];
  const 못읽음 = [];
  const 처음날 = (열쇠) => {
    새처음[열쇠] = 날꼴.test(처음[열쇠] || '') && 처음[열쇠] <= 오늘 ? 처음[열쇠] : 오늘;
    return 새처음[열쇠];
  };
  for (const x of 설정.소개서.filter((y) => y.홈)) {
    const s = 사본[x.id];
    if (!s) continue;
    줄들.push(`사본 ${x.id}: 저장소 ${s.저장소?.slice(0, 12) || '없음'}, 홈 ${s.홈?.slice(0, 12) || '없음'}, synk.im ${s.라이브?.ok ? s.라이브.sha.slice(0, 12) : (s.라이브?.까닭 || '안 봄')}`);
    if (!s.저장소 || !s.홈) {
      바로.push(`${x.이름} ${!s.저장소 ? `저장소 판이 없어요(${x.pdf})` : `홈 사본이 없어요(${x.홈})`}`);
      continue;
    }
    if (s.저장소 !== s.홈) {
      const 날 = 처음날(`다름:${x.id}:홈`);
      if (날 < 오늘) 다름.push(`${x.이름} 홈 사본이 저장소 판과 달라요(${날말(날)}부터)`);
    }
    if (s.라이브?.ok) {
      if (s.라이브.sha !== s.홈) {
        const 날 = 처음날(`다름:${x.id}:라이브`);
        if (날 < 오늘) 다름.push(`${x.이름} synk.im 파일이 홈 사본과 달라요(${날말(날)}부터)`);
      }
    } else if (s.라이브) {
      if (바로까닭.has(s.라이브.까닭)) 바로.push(`${x.이름} synk.im 파일을 받을 수 없어요(${s.라이브.까닭})`);
      else {
        const 날 = 처음날(`못읽음:${x.id}`);
        if (날 < 오늘) 못읽음.push(`${x.이름}(${s.라이브.까닭}, ${날말(날)}부터)`);
      }
    }
  }
  if (바로.length || 다름.length) {
    알림('app-intro-copies', '앱 소개서 파일이 서로 달라요',
      `${[...바로, ...다름].join(', ')}. 세 사본(저장소 판 docs/발표물, 홈 사본 experiences/synk-home-v2/public/apps, synk.im 파일)은 같은 파일이어야 해요.`);
  }
  if (못읽음.length) {
    알림('app-intro-live-unreadable', '앱 소개서 synk.im 파일을 읽지 못했어요', `${못읽음.join(', ')}. 하루 넘게 읽히지 않아요.`);
  }
  return { 이벤트들, 줄들, 새상태: { 처음: 새처음 }, 오늘 };
}

const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
function 해시파일(파일) {
  try { return sha256(fs.readFileSync(파일)); } catch { return null; }
}

async function 한번받기(주소, fetchImpl) {
  try {
    const r = await fetchImpl(주소, { headers: 머리, cache: 'no-store', redirect: 'follow', signal: AbortSignal.timeout(받기한도ms) });
    if (!r.ok) return { ok: false, 까닭: `HTTP_${r.status}` };
    if (r.url) {
      const u = new URL(r.url);
      if (u.protocol !== 'https:' || u.hostname !== new URL(주소).hostname) return { ok: false, 까닭: 'REDIRECTED' };
    }
    const 몸 = Buffer.from(await r.arrayBuffer());
    const 압축 = r.headers?.get?.('content-encoding');
    const 길이 = Number(r.headers?.get?.('content-length'));
    if ((!압축 || 압축 === 'identity') && 길이 > 0 && 길이 !== 몸.length) return { ok: false, 까닭: 'TRUNCATED' };
    if (몸.subarray(0, 5).toString('latin1') !== '%PDF-') return { ok: false, 까닭: 'NOT_PDF' };
    return { ok: true, sha: sha256(몸) };
  } catch (e) {
    return { ok: false, 까닭: String(e?.code || e?.cause?.code || e?.name || 'UNKNOWN').slice(0, 40) };
  }
}
// 잠깐의 끊김(네트워크, 5xx, 429, 잘린 응답)은 2초와 5초 뒤에 두 번 더 받아 본다. 없음 · PDF 아님 같은 답은 다시 받지 않는다.
export async function 라이브받기(주소, { fetchImpl = globalThis.fetch, 쉬기 = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  let 결과 = await 한번받기(주소, fetchImpl);
  for (const ms of 다시받기ms) {
    if (결과.ok || 바로까닭.has(결과.까닭) || /^HTTP_4(?!29)\d\d$/.test(결과.까닭)) break;
    await 쉬기(ms);
    결과 = await 한번받기(주소, fetchImpl);
  }
  return 결과;
}

function 상태읽기(파일) {
  try {
    const j = JSON.parse(fs.readFileSync(파일, 'utf8'));
    return j && typeof j === 'object' && !Array.isArray(j) ? j : {};
  } catch { return {}; }
}
function 상태쓰기(파일, 값) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = `${파일}.${process.pid}.tmp`;
  fs.writeFileSync(임시, `${JSON.stringify(값, null, 2)}\n`, 'utf8');
  fs.renameSync(임시, 파일);
}

// 쓰기를 주면 다름과 못 읽음을 처음 본 날을 기록한다(둘째 날 알림에 쓴다). 라이브를 끄면 synk.im을 부르지 않는다.
export async function 점검({ 설정파일 = 기본설정파일, 뿌리 = 기본뿌리, 판폴더, fetchImpl = globalThis.fetch, 쉬기, 상태파일 = 기본상태파일(),
  지금 = Date.now(), 쓰기 = false, 라이브 = true } = {}) {
  const 설정 = 설정읽기(설정파일);
  const 원고들 = {};
  for (const x of 설정.소개서) {
    try { 원고들[x.id] = 쪽나누기(fs.readFileSync(path.join(뿌리, x.원고), 'utf8')); } catch { 원고들[x.id] = null; }
  }
  const 판 = 판읽기(판폴더 || path.join(뿌리, 'docs', '오리진', '판'));
  const 결정 = 결정행들(뿌리, 설정.부터);
  const 사본 = {};
  await Promise.all(설정.소개서.filter((x) => x.홈).map(async (x) => {
    사본[x.id] = {
      저장소: 해시파일(path.join(뿌리, x.pdf)),
      홈: 해시파일(path.join(뿌리, x.홈)),
      라이브: 라이브 ? await 라이브받기(x.주소, { fetchImpl, ...(쉬기 ? { 쉬기 } : {}) }) : null,
    };
  }));
  const 판정결과 = 판정({ 설정, 원고들, 판, 결정, 사본, 상태: 상태읽기(상태파일), 지금 });
  if (쓰기) 상태쓰기(상태파일, 판정결과.새상태);
  return { ...판정결과, 상태파일 };
}

const 직접실행 = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (직접실행) {
  const 판 = await 점검({ 쓰기: false });
  if (process.argv.includes('--json')) console.log(JSON.stringify({ 오늘: 판.오늘, 줄들: 판.줄들, 이벤트들: 판.이벤트들 }, null, 2));
  else {
    for (const 줄 of 판.줄들) console.log(줄);
    console.log(판.이벤트들.length ? `\n아침 점검에 실을 것 ${판.이벤트들.length}건` : '\n아침 점검에 실을 것 없음');
    for (const e of 판.이벤트들) console.log(`- ${e.title}: ${e.detail}`);
  }
}
