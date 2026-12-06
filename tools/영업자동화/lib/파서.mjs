// 영업 대상 정본 두 장을 결정적으로 읽는다(설계 docs/설계_자동화_3대파이프라인_20261206.md 5.2).
//   SHIFT 출강 30곳: docs/SHIFT/출강홍보_실행꾸러미_20261206/출강영업_30곳_목록_및_메일초안.md(A1~A10 · B1~B20, 제목 · 본문 틀 포함)
//   LAB · PATH 30곳: docs/영업_명단.md 「## 명단」 표(개인 이름 · 주소 없음, 「메일 찾는 말」의 to:@도메인만 뽑는다)
// LAB · PATH id는 행 번호가 아니라 (브랜드, 기관) 해시다(GB2). 정본에는 연락처가 없다. 받는 주소 · 담당자 이름은 비공개 보관함(lib/원장.mjs 연락처.json)에서만 붙는다(CA12).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(HERE, '..', '..', '..');
export const 출강목록경로 = path.join('docs', 'SHIFT', '출강홍보_실행꾸러미_20261206', '출강영업_30곳_목록_및_메일초안.md');
export const 영업명단경로 = path.join('docs', '영업_명단.md');

const 그룹 = Object.freeze({ A: '교육회사·HRD', B: '창업·소상공인 지원기관' });
// 「먼저 내밀 강의」의 번호 → shift-ops 강의 id(experiences/shift-lectures/data.mjs의 no 순서, GB13: 7번 literacy까지)
export const 번호강의 = Object.freeze({ 1: 'talk', 2: 'report', 3: 'automation', 4: 'maker', 5: 'video', 6: 'promo', 7: 'literacy' });
// 강의마다 받는 길이(data.mjs durations). 하루(day)는 4시간 강의 둘을 묶는 판이라 ①(automation) · ②(maker)만 쓴다
const 강의길이 = Object.freeze({ talk: ['2h'], report: ['2h', '4h'], automation: ['4h'], maker: ['4h'], video: ['4h'], promo: ['2h', '4h'], literacy: ['2h'] });
// 하루 7시간 ①은 문서 · 업무 자동화(automation 4h + report 4h), ②는 바이브코딩 · 에이전트(maker 4h + 에이전트)
const 하루강의 = Object.freeze({ '①': 'automation', '②': 'maker' });
const 사시간되는강의 = new Set(['report', 'automation', 'maker', 'video']);

const 줄들 = (t) => String(t ?? '').replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
const 칸나누기 = (줄) => 줄.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

/** 「먼저 내밀 강의」 한 항목 → { shiftLecture, duration } */
function 추천항목(항목, raw) {
  const 하루 = /하루\s*7시간\s*([①②])/.exec(항목) || /^\s*([①②])\s*$/.exec(항목);
  if (하루) return { shiftLecture: 하루강의[하루[1]], duration: 'day' };
  const 번 = /(\d+)\s*번/.exec(항목);
  const id = 번 ? 번호강의[Number(번[1])] : null;
  if (!id) throw new Error(`추천 강의를 읽지 못했다: ${raw}`);
  return { shiftLecture: id, duration: id !== 'promo' && 사시간되는강의.has(id) ? '4h' : '2h' };
}

/** 「먼저 내밀 강의」 칸 → 모든 항목 [{ shiftLecture, duration }] */
export const 추천강의목록 = (raw) => String(raw ?? '').split(/[,，]/).map((x) => x.trim()).filter(Boolean).map((x) => 추천항목(x, raw));

/** 「먼저 내밀 강의」 칸 → { shiftLecture, duration } (첫 항목 기준 — 메일에서 과정을 읽지 못할 때의 물러남) */
export function 추천강의매핑(raw) {
  const 목록 = 추천강의목록(raw);
  if (!목록.length) throw new Error(`추천 강의를 읽지 못했다: ${raw}`);
  return 목록[0];
}

// 메일 글에서 과정을 알아보는 말(GB10). 위치가 가장 앞선 것이 그 메일이 실제로 내미는 과정이다
const 강의말 = Object.freeze([
  ['maker', /바이브코딩|코딩 없이|도구\s?만들기|도구를[^.,]{0,20}만드|웹 도구/],
  ['video', /AI 영상|영상,|광고 영상|영상 워크숍/],
  ['automation', /업무 자동화|자동화 입문|자동화/],
  // 「2주 뒤 1쪽 보고서 · 적용도 보고서」는 수업 뒤 드리는 결과 보고라 과정 말이 아니다
  ['report', /AI 보고서|AI 문서|보고서와 (?:메일|공문)|보고서 작성|보고서를 (?:회사|내|우리) 양식|문서와 (?:업무|보고)/],
  ['promo', /홍보|가게|소개글/],
  ['literacy', /리터러시|진로/],
  ['talk', /첫걸음|AI 셋과|입문 집합|전 직원 대상/],
]);
// 「…판도 있습니다 · …나눠 열 수도 있습니다 · …함께 열 수 있습니다 · …이어 갈 수도 있습니다」는 곁가지 안내라 과정 · 시간을 정하는 데 쓰지 않는다
const 곁가지꼴 = /판(?:도|과 [^,.]*판이) 있습니다|수도 있습니다|함께 열 수 있습니다|이어 갈 수|과정도 있습니다|까지 있고/;
// 길이(GB11): 명시 시간이 먼저다(7시간 이상 → day, 4시간 → 4h, 2시간 → 2h). 「오전 2시간, 오후 2시간」처럼 오전 · 오후에 시간을 함께 적으면
//   더한 값(4시간 → 4h)으로 본다. 오전 · 오후가 함께 나와도 「오전 또는 오후 · 오전/오후 중 · 오전·오후 중 선택」 같은 택일이면 하루가 아니다.
const 택일꼴 = /오전\s*(?:또는|혹은|이나|아니면|\/|·|,)\s*오후|오전[^.\n]{0,12}?오후\s*(?:중|가운데)|(?:중\s*(?:하나|선택|택)|택\s*1|골라)/;
const 시간길이 = (n) => (n >= 6 ? 'day' : n === 4 ? '4h' : n === 2 ? '2h' : null);
export function 길이찾기(글) {
  const s = String(글 ?? '');
  const 후보 = [];
  const 덮음 = [];
  const 택일구간 = []; // GB11 · CB1: 「오전 4시간 또는 오후 4시간」처럼 택일이면 더하지 않고, 낱 시간(4시간)만 본다
  for (const m of s.matchAll(/오전\s*(\d+(?:\.\d+)?)\s*시간[^.\n]{0,20}?오후\s*(\d+(?:\.\d+)?)\s*시간/g)) {
    const 끝 = m.index + m[0].length;
    // GA5: 괄호 안 설명(「오전 2시간(보고서/메일), 오후 2시간」의 /)은 택일이 아니다 — 괄호를 걷어 낸 글에서만 택일을 본다
    const 괄호밖 = m[0].replace(/\([^)]*\)/g, ' ');
    if (/또는|혹은|아니면|중\s*(?:선택|택|하나)|\//.test(괄호밖) || /^\s*(?:중\s*(?:선택|택|하나)|가운데)/.test(s.slice(끝, 끝 + 12))) { 택일구간.push([m.index, 끝]); continue; }
    const 합 = Number(m[1]) + Number(m[2]);
    const id = 시간길이(합);
    덮음.push([m.index, m.index + m[0].length]);
    if (id) 후보.push({ id, at: m.index });
  }
  const 덮였나 = (i) => 덮음.some(([a, b]) => i >= a && i < b);
  for (const m of s.matchAll(/(?<![\d.])(\d+(?:\.\d+)?)\s*시간/g)) {
    if (덮였나(m.index)) continue;
    const id = 시간길이(Number(m[1]));
    if (id) 후보.push({ id, at: m.index });
  }
  const 하루 = /하루/.exec(s);
  if (하루) 후보.push({ id: 'day', at: 하루.index });
  // 시간 없이 오전과 오후를 함께 쓰는 판(오전에는 … 오후에는 …)은 하루다 — 택일이면 아니다
  if (!택일꼴.test(s)) {
    const 둘 = /오전[^.]*오후|오후에는/.exec(s);
    if (둘 && !덮였나(둘.index) && !택일구간.some(([x, y]) => 둘.index >= x && 둘.index < y)) 후보.push({ id: 'day', at: 둘.index });
  }
  후보.sort((a, b) => a.at - b.at);
  return 후보[0]?.id || null;
}

/** 글에서 강의 · 길이 말 → { lectures(앞선 차례), duration(가장 앞선 것) } */
function 글읽기(글) {
  const 강의들 = 강의말.map(([id, re]) => ({ id, at: (re.exec(글) || { index: -1 }).index })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at);
  return { lectures: 강의들.map((x) => x.id), duration: 길이찾기(글) };
}

/** 본문에서 곁가지 안내 마디를 뺀 글(문장 · 쉼표 마디 단위) */
function 본줄기(본문) {
  return String(본문 ?? '').split(/\n+/).flatMap((줄) => 줄.split(/(?<![0-9A-Za-z])[.!?](?:\s|$)/))
    .map((문장) => 문장.split(/,\s/).filter((마디) => !곁가지꼴.test(마디)).join(', '))
    .filter((x) => x.trim()).join('. ');
}

/**
 * SHIFT 대상의 강의 · 길이(GB10): 첫 메일이 실제로 내미는 과정과 시간을 먼저 쓴다.
 *   ① 제목에서 과정 · 시간 말 ② 없으면 본문(곁가지 안내 마디 제외)에서 ③ 그래도 없으면 「먼저 내밀 강의」 칸.
 *   하루(7시간 · 오전/오후)면 문서 · 자동화는 ①(automation), 바이브코딩 · 도구는 ②(maker)로 묶는다.
 *   길이가 그 강의가 받지 않는 값이면 메일이 말한 다른 길이 → 강의 기본 길이 순으로 맞춘다.
 *   → { shiftLecture, duration, source: 'mail' | 'recommendation' }
 */
export function 메일과정매핑({ subject = '', body = '', recommended = '' } = {}) {
  const 추천 = (() => { try { return 추천강의목록(recommended); } catch { return []; } })();
  const 제목 = 글읽기(subject);
  const 본 = 글읽기(본줄기(body));
  let lecture = 제목.lectures[0] || 본.lectures[0] || null;
  let duration = 제목.duration || 본.duration || null;
  const 말한길이 = [제목.duration, 본.duration].filter(Boolean);
  const 출처 = lecture ? 'mail' : 'recommendation';
  if (!lecture) lecture = 추천[0]?.shiftLecture || null;
  if (!lecture) throw new Error(`과정을 읽지 못했다: ${subject}`);
  if (duration === 'day') {
    const 묶음 = [...제목.lectures, ...본.lectures];
    const 하루감 = 묶음.find((x) => ['automation', 'report', 'maker'].includes(x)) || lecture;
    if (하루감 === 'maker') return { shiftLecture: 'maker', duration: 'day', source: 출처 };
    if (['automation', 'report'].includes(하루감)) return { shiftLecture: 'automation', duration: 'day', source: 출처 };
    duration = null; // 하루 과정이 없는 강의는 아래에서 받는 길이로
  }
  const 받는 = 강의길이[lecture] || ['2h'];
  if (!duration) {
    const 추천길이 = 추천.find((x) => x.shiftLecture === lecture)?.duration;
    if (추천길이 === 'day' && ['automation', 'maker'].includes(lecture)) return { shiftLecture: lecture, duration: 'day', source: 출처 };
    duration = 받는.includes(추천길이) ? 추천길이 : null;
  }
  if (!duration || !받는.includes(duration)) duration = 말한길이.find((x) => 받는.includes(x)) || 받는[0];
  return { shiftLecture: lecture, duration, source: 출처 };
}

/** 대상층: 소상공인 · 상인 · 자영업 지원 창구면 가게(shop), 그 밖은 회사(company) */
const 대상층 = (lecture, type = '') => (/소상공인|소공인|상인|자영업|전통시장/.test(type) ? 'shop' : (lecture === 'promo' ? 'shop' : 'company'));

/** 출강 30곳 문서 → SHIFT 대상 배열(A1~A10, B1~B20 순서) */
export function 출강목록파싱(mdText) {
  const 행 = 줄들(mdText);
  const 표 = new Map();
  for (const 줄 of 행) {
    if (!/^\|\s*[AB]\d+\s*\|/.test(줄)) continue;
    const [code, org, type, 확인, , 강의] = 칸나누기(줄);
    if (표.has(code)) throw new Error(`출강 목록에 같은 번호가 두 번 있다: ${code}`);
    표.set(code, { code, org, type, 확인, 강의 });
  }
  // 본문: ### A1. 기관 아래 인용(>) 줄들
  const 본문 = new Map();
  let 지금 = null;
  for (const 줄 of 행) {
    const 머리 = /^###\s+([AB]\d+)\.\s*(.+)$/.exec(줄);
    if (머리) { 지금 = { code: 머리[1], 제목줄: 머리[2].trim(), 인용: [] }; 본문.set(머리[1], 지금); continue; }
    if (/^#{1,3}\s|^---\s*$/.test(줄)) { 지금 = null; continue; }
    if (지금 && /^>/.test(줄)) 지금.인용.push(줄.replace(/^>\s?/, ''));
  }
  const out = [];
  for (const [code, r] of 표) {
    const b = 본문.get(code);
    if (!b) throw new Error(`출강 목록 ${code}의 메일 초안이 없다`);
    const 제목자리 = b.인용.findIndex((l) => /^\*\*제목\*\*\s*:/.test(l));
    if (제목자리 < 0) throw new Error(`출강 목록 ${code}의 제목 줄이 없다`);
    const subject = b.인용[제목자리].replace(/^\*\*제목\*\*\s*:\s*/, '').trim();
    const bodyTemplate = b.인용.slice(제목자리 + 1).join('\n').replace(/^\s*\n+/, '').replace(/\s+$/, '');
    if (!bodyTemplate.includes('(공통 서명)')) throw new Error(`출강 목록 ${code}의 본문에 (공통 서명)이 없다`);
    const 확인필요 = r.확인.includes('확인 필요') || !/^확인(?:\s|\(|$)/.test(r.확인);
    추천강의목록(r.강의); // 추천 칸 꼴 검사(7번까지)
    const { shiftLecture, duration, source } = 메일과정매핑({ subject, body: bodyTemplate, recommended: r.강의 });
    out.push({
      id: `SHIFT-${code}`, code, brand: 'SHIFT', group: 그룹[code[0]], org: r.org, type: r.type,
      verifyStatus: 확인필요 ? '확인 필요' : '확인', verifyNote: r.확인,
      recommendedLecturesRaw: r.강의, shiftLecture, audience: 대상층(shiftLecture, r.type), duration, lectureSource: source,
      subject, bodyTemplate, followupDays: 7,
    });
  }
  const 순서 = (c) => (c[0] === 'A' ? 0 : 100) + Number(c.slice(1));
  return out.sort((a, b) => 순서(a.code) - 순서(b.code));
}

/** 공통 서명 인용 블록(자리표시자 포함 원문 줄) */
export function 공통서명파싱(mdText) {
  const 행 = 줄들(mdText);
  const i = 행.findIndex((l) => /^###\s+공통 서명\s*$/.test(l));
  if (i < 0) return [];
  const out = [];
  for (const 줄 of 행.slice(i + 1)) {
    if (/^#{1,3}\s|^---\s*$/.test(줄)) break;
    if (/^>/.test(줄)) out.push(줄.replace(/^>\s?/, ''));
  }
  return out;
}

/** 「메일 찾는 말」 → 도메인 배열(to:@example.ac.kr) */
export const 도메인뽑기 = (hint) => [...String(hint ?? '').matchAll(/to:@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g)].map((m) => m[1].toLowerCase());

const 명단머리 = ['브랜드', '상대', '창구(부서·직함)', '처음 연락', '보낸 것', '마지막 연락', '상태', '다음 할 일 · 날짜', '메일 찾는 말'];

/** 영업 명단 표의 위치 → { 머리줄, 시작, 끝 } (줄 번호, 끝은 마지막 행 다음) */
export function 명단표위치(mdText) {
  const 행 = 줄들(mdText);
  const 절 = 행.findIndex((l) => /^##\s+명단\s*$/.test(l));
  if (절 < 0) throw new Error('영업 명단에 「## 명단」 절이 없다');
  let 머리줄 = -1;
  for (let i = 절 + 1; i < 행.length && !/^##\s/.test(행[i]); i++) {
    if (/^\|/.test(행[i]) && 칸나누기(행[i]).join('|') === 명단머리.join('|')) { 머리줄 = i; break; }
  }
  if (머리줄 < 0) throw new Error('영업 명단 표의 머리 줄이 예상과 다르다');
  let 끝 = 머리줄 + 2;
  while (끝 < 행.length && /^\|/.test(행[끝])) 끝 += 1;
  return { 행, 머리줄, 시작: 머리줄 + 2, 끝, 열수: 명단머리.length };
}

/** 기관 이름 정규화(NFC · 앞뒤 공백 · 겹 공백 · 대소문자) — 안정 id와 기관 바인딩(ORG_MISMATCH) 비교에 쓴다 */
export const 기관정규화 = (org) => String(org ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();

/** 공개 명단 행의 안정 id(GB2): 브랜드 + 정규화한 기관 이름의 SHA-256 앞 8자 → LIST-xxxxxxxx (행 순서 · 삽입과 무관) */
export const 명단id = (brand, org) => `LIST-${crypto.createHash('sha256').update(`${String(brand ?? '').trim().toUpperCase()}|${기관정규화(org)}`).digest('hex').slice(0, 8)}`;
export const 명단id꼴 = /^LIST-[0-9a-f]{8}$/;

/** docs/영업_명단.md → LAB · PATH 대상 배열(id는 명단id — 행 순서가 바뀌어도 같은 기관은 같은 id) */
export function 영업명단파싱(mdText) {
  const { 행, 시작, 끝, 열수 } = 명단표위치(mdText);
  const out = [];
  const 본id = new Map();
  for (let i = 시작; i < 끝; i++) {
    const c = 칸나누기(행[i]);
    if (c.length !== 열수) throw new Error(`영업 명단 ${i + 1}째 줄의 칸 수가 ${열수}가 아니다`);
    const [brand, org, contactRole, firstContact, sentItem, lastContact, status, nextAction, hintRaw] = c;
    const searchHint = hintRaw.replace(/`/g, '').trim();
    const id = 명단id(brand, org);
    if (본id.has(id)) throw new Error(`영업 명단에 같은 (브랜드, 상대)가 두 줄 있다: ${brand} ${org} (${본id.get(id)}째 · ${i + 1}째 줄)`);
    본id.set(id, i + 1);
    out.push({
      id, brand, org, contactRole, firstContact, sentItem, lastContact, status, nextAction,
      searchHint, domains: 도메인뽑기(searchHint), verifyStatus: '확인', followupDays: null, line: i + 1,
    });
  }
  return out;
}

/** 두 정본을 합친 60곳 */
export function 전체대상읽기({ repo = REPO } = {}) {
  const shift = 출강목록파싱(fs.readFileSync(path.join(repo, 출강목록경로), 'utf8'));
  const list = 영업명단파싱(fs.readFileSync(path.join(repo, 영업명단경로), 'utf8'));
  return [...shift, ...list];
}

/** 공통 서명(SHIFT 정본) 원문 줄 */
export function 공통서명읽기({ repo = REPO } = {}) {
  return 공통서명파싱(fs.readFileSync(path.join(repo, 출강목록경로), 'utf8'));
}

export const 명단열쇠 = (brand, org) => `${String(brand).trim()}|${String(org).trim()}`;
