#!/usr/bin/env node
// 영업 자동화(트랙 3) — 출강 · 제휴 아웃바운드 임시보관함과 회신 팔로업. 설계 docs/설계_자동화_3대파이프라인_20261206.md 5절.
//   node tools/영업자동화/cli.mjs 목록 [--json]
//   node tools/영업자동화/cli.mjs 초기화 [--실행]
//   node tools/영업자동화/cli.mjs 연락처등록 <id> [--주소 <메일>] [--도메인 a.kr,b.kr] [--담당 <이름>] [--확인함 --출처 https://…] [--표시이름 <기관>] [--팔로업일 N]
//                                       [--제목 <첫 메일 제목>] [--본문 <첫 메일 본문, \n은 줄바꿈>] [--메모 <비공개 메모>] [--기관바꿈] [--실행]
//       (준 칸만 바꾸고 나머지는 그대로 둔다. 주소를 바꾸면 --확인함을 다시 줘야 확인됨으로 남는다)
//       확인 기록(12-14 첫 연락): [--확인일 YYYY-MM-DD] [--창구 <부서 · 창구>] [--언어 ko|mn …] [--개인(사람 이름이 든 주소, 자동 첫 연락에 안 씀)]
//       문의 양식만 있으면 --양식 <https 주소>, 못 찾았으면 --못찾음 <까닭> [--출처 <확인한 쪽> | --출처메모 <글>] (둘은 --주소와 함께 쓰지 않는다)
//   node tools/영업자동화/cli.mjs 첫연락 [--실행]               매일 첫 연락 묶음(결정 처리, 그날 첫 회차면 고쳐 쓰기 · 팔로업 · 새 첫 연락, lib/첫연락.mjs)
//   node tools/영업자동화/cli.mjs 첫연락결정 [--실행]           승인함에서 받은 첫 연락 결정만 처리한다(승인한 카드만 회사 메일로 나간다)
//   node tools/영업자동화/cli.mjs 첫연락 --풀기 <id> [--실행]   멈춘 곳(건너뜀 · 답 옴 · 반송 · 확인 필요)을 사람이 푼다
//   node tools/영업자동화/cli.mjs 꾸러미 <id> [--단계 initial|followup1|followup2] [--pdf] [--강제] [--실행]   로컬 .eml만(Gmail 적재 기록과 따로 localDrafts에)
//   node tools/영업자동화/cli.mjs 발송등록 <id> [--단계 initial] [--제목 <보낸 제목>] [--메시지 <Gmail id>] [--스레드 <Gmail thread id>] [--실행]
//       (초안 없이 Gmail에서 바로 보낸 영업 메일을 발송 이력으로 등록한다 — 등록하지 않으면 발송으로 세지 않는다)
//   node tools/영업자동화/cli.mjs 임시보관함연결 [--실행]
//   node tools/영업자동화/cli.mjs 임시보관함적재 <id> [--단계 initial] [--pdf] [--강제] [--실행]
//   node tools/영업자동화/cli.mjs 동기화 [--실행] [--명단동기화] [--일수 30] [--팔로업일 5] [--pdf]
// 공통: --미리보기(기본, 아무것도 쓰지 않음) · --실행(쓰기) · --json · --보관폴더 <폴더>(기본 ~/Documents/SYNK-보관함/영업, SYNK_SALES_DIR)
// 첫연락 · 첫연락결정 밖의 명령은 메일을 보내지 않는다(초안과 Gmail 임시보관함까지). 첫 연락은 운영 승인함에서 승인한 카드만 회사 메일 중계로 보낸다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { 전체대상읽기, 기관정규화 } from './lib/파서.mjs';
import { 기본보관폴더, 보관폴더확인, 초기화, 연락처저장, 프로필읽기, 연락처읽기, 원장읽기, 원장갱신, 항목다듬기, 기관맞춤검사, 초안막음, 발송등록, 유효연락처, 같은세대인가 } from './lib/원장.mjs';
import { 꾸러미만들기, 초안문안조립, 체크리스트검사, 제안서첨부단계인가 } from './lib/꾸러미.mjs';
import { 임시보관함연결, 임시보관함계정읽기 } from './lib/지메일.mjs';
import { 동기화, 초안적재, 초안기록 } from './lib/팔로업.mjs';
import { createRequire } from 'node:module';

const 워크스페이스모듈 = () => createRequire(import.meta.url)('../lib/워크스페이스승인동기.js');

const 값옵션 = new Set(['--주소', '--도메인', '--담당', '--출처', '--표시이름', '--팔로업일', '--단계', '--보관폴더', '--일수', '--제목', '--본문', '--메모', '--메시지', '--스레드',
  '--양식', '--못찾음', '--확인일', '--창구', '--언어', '--출처메모', '--풀기']);
const 깃발옵션 = new Set(['--실행', '--미리보기', '--json', '--확인함', '--pdf', '--강제', '--명단동기화', '--기관바꿈', '--개인']);

export function 인자풀기(argv) {
  const [명령, ...rest] = argv;
  const 옵션 = {}, 위치 = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (값옵션.has(a)) { if (i + 1 >= rest.length) throw new Error(`${a}에 값이 없다`); 옵션[a] = rest[++i]; }
    else if (깃발옵션.has(a)) 옵션[a] = true;
    else if (a.startsWith('--')) throw new Error(`모르는 옵션: ${a}`);
    else 위치.push(a);
  }
  if (옵션['--실행'] && 옵션['--미리보기']) throw new Error('--실행과 --미리보기는 함께 쓰지 않는다');
  return { 명령, 옵션, 위치 };
}

const 오류 = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code });
const 기관같음 = (a, b) => (a ? 기관정규화(a) : '') === (b ? 기관정규화(b) : '');

function 대상찾기(id, 대상들) {
  const t = (대상들 || 전체대상읽기()).find((x) => x.id === id);
  if (!t) throw Object.assign(new Error(`모르는 대상 id: ${id} (목록 명령으로 확인)`), { code: 'UNKNOWN_TARGET' });
  return t;
}

/** 연결한 임시보관함 계정(없거나 읽지 못하면 null) */
function 초안계정읽기(store) {
  try { return store === undefined ? 임시보관함계정읽기() : 임시보관함계정읽기(store); } catch { return null; }
}

/**
 * deps(시험 주입): { 출력, store(자격 보관소), fetchImpl, renderPdf, targets, now }
 */
/**
 * 이 보관함이 격리(시험 · 임시) 보관함인가 — lib/팔로업.mjs 동기화(338~341줄)가 시험 자리를 가리는 것과 같은 판정이다.
 *   ① 보관폴더확인(원장.mjs): 실경로로 저장소 · 공용 작업본 · 그 밖의 git 작업본 안이면 거절 → 격리로 본다
 *   ② 임시 폴더(os.tmpdir()) 안인가: 경로를 풀고(Windows는 대소문자 무시) path.relative로 견준다(팔로업.mjs 임시폴더안과 같은 식)
 *   임시 폴더 밖의 명시 SYNK_SALES_DIR 운영 보관함은 팔로업.mjs처럼 운영으로 인정한다. 임시뿌리는 시험이 바꿔 넣는 자리다
 */
const 경로풀기 = (p) => { const q = path.resolve(p); return process.platform === 'win32' ? q.toLowerCase() : q; };
const 안쪽인가 = (뿌리, 대상) => { const r = path.relative(경로풀기(뿌리), 경로풀기(대상)); return !(r === '..' || r.startsWith(`..${path.sep}`) || path.isAbsolute(r)); };
export function 영업격리보관함인가(dir, { 임시뿌리 = os.tmpdir() } = {}) {
  let d;
  try { d = 보관폴더확인(dir); } catch { return true; }
  return 안쪽인가(임시뿌리, d);
}

/**
 * 운영 승인함 동기화를 이 회차에서 불러도 되는가 — 실제 --실행이고, 시험 자리나 별도(격리) 상태가 아니며, 보관함이 팔로업 동기화와 같은 판정으로
 * 운영 보관함일 때만. 임시 보관함이나 저장소 안 보관함으로 도는 회차가 운영 승인함의 결정을 받아 운영 state에 반영하지 않게(PC GA7 · R3 GA4)
 */
export function 워크스페이스동기허용({ 실행, dir, env = process.env, 임시뿌리 } = {}) {
  if (!실행) return false;
  if (env.NODE_TEST_CONTEXT || env.SYNK_SALES_VAULT_DIR || env.SYNK_TELEGRAM_ACTIONS_STATE || env.SYNK_PREVIEW_APPROVAL_STATE) return false;
  const 기본 = 기본보관폴더(env);
  const 대상 = dir || 기본;
  // ① 임시 폴더 · 저장소 안 보관함은 격리다
  if (영업격리보관함인가(대상, 임시뿌리 ? { 임시뿌리 } : {})) return false;
  // ② 기본 보관함(SYNK_SALES_DIR 또는 기본 자리)과 다른 보관함을 --보관폴더로 따로 준 회차는 운영 승인함을 동기화하지 않는다(PC R4 GA4)
  if (dir && 실경로풀기(dir) !== 실경로풀기(기본)) return false;
  return true;
}
const 실경로풀기 = (p) => { let q = path.resolve(p); try { q = fs.realpathSync.native(q); } catch { /* 없는 경로는 그대로 */ } return process.platform === 'win32' ? q.toLowerCase() : q; };

export async function main(argv, { 출력 = console.log, store, fetchImpl, renderPdf, targets: 대상들, now, 동기화주입 = {}, env = process.env, 워크스페이스동기화, 경고 = console.warn, 임시뿌리, 첫연락주입 = {} } = {}) {
  const { 명령, 옵션, 위치 } = 인자풀기(argv);
  const 실행 = Boolean(옵션['--실행']);
  const json = Boolean(옵션['--json']);
  const dir = 옵션['--보관폴더'] ? path.resolve(옵션['--보관폴더']) : 기본보관폴더(env);
  const 보임 = (v, 글) => 출력(json ? JSON.stringify(v, null, 2) : 글);
  const 지금 = () => now ?? Date.now();

  if (명령 === '목록') {
    const ts = 대상들 || 전체대상읽기();
    let 원장 = { entries: {} };
    try { 원장 = 원장읽기({ dir }); } catch { /* 보관 폴더가 없어도 목록은 보인다 */ }
    const 줄 = ts.map((t) => ({ id: t.id, brand: t.brand, org: t.org, verifyStatus: t.verifyStatus, status: 원장.entries[t.id]?.status || t.status || '찾음' }));
    보임(줄, 줄.map((x) => `${x.id.padEnd(14)} ${x.brand.padEnd(5)} ${x.status.padEnd(5)} ${x.verifyStatus === '확인 필요' ? '(확인 필요) ' : ''}${x.org}`).join('\n'));
    return 0;
  }
  if (명령 === '초기화') {
    if (!실행) { 보임({ preview: true, dir: 보관폴더확인(dir) }, `미리보기: ${보관폴더확인(dir)}에 프로필.json · 연락처.json · 원장.json을 없을 때만 만든다(--실행).`); return 0; }
    const r = 초기화({ dir });
    보임(r, `보관 폴더: ${r.dir}\n만듦: ${r.created.join(', ') || '없음'}\n그대로 둠: ${r.existing.join(', ') || '없음'}`);
    return 0;
  }
  if (명령 === '연락처등록') {
    const [id] = 위치;
    const t = 대상찾기(id, 대상들);
    // GA2: 준 칸만 넘긴다(안 준 칸은 undefined → 저장된 값 그대로)
    // GB8: --기관바꿈이면 연락처와 원장을 한 잠금 안에서 함께 새 기관으로(이전 기관 원장은 archivedEntries에 보존)
    const 값 = { dir, id, org: t.org, allowOrgChange: Boolean(옵션['--기관바꿈']) };
    const 있음 = (k) => Object.prototype.hasOwnProperty.call(옵션, k);
    if (있음('--주소')) 값.to = 옵션['--주소'];
    if (있음('--도메인')) 값.domains = 옵션['--도메인'].split(',').map((x) => x.trim()).filter(Boolean);
    if (있음('--담당')) 값.contactName = 옵션['--담당'];
    if (있음('--확인함')) 값.confirmed = true;
    if (있음('--출처')) 값.sourceUrl = 옵션['--출처'];
    if (있음('--표시이름')) 값.orgDisplay = 옵션['--표시이름'];
    if (있음('--팔로업일')) 값.followupDays = Number(옵션['--팔로업일']);
    if (있음('--제목')) 값.customSubject = 옵션['--제목'];
    if (있음('--본문')) 값.customBody = 옵션['--본문'].replace(/\\n/g, '\n');
    if (있음('--메모')) 값.customNote = 옵션['--메모'];
    // 12-14 첫 연락: 채널(메일 · 양식 · 못 찾음)과 확인 기록
    const 채널깃발 = ['--주소', '--양식', '--못찾음'].filter(있음);
    if (채널깃발.length > 1) throw 오류('INVALID_CHANNEL', `${채널깃발.join(' · ')}는 함께 쓰지 않는다(메일, 양식, 못 찾음 중 하나)`);
    if (있음('--양식')) { 값.channel = 'form'; 값.formUrl = 옵션['--양식']; }
    if (있음('--못찾음')) { 값.channel = 'none'; 값.noneReason = 옵션['--못찾음']; }
    if (있음('--출처메모')) 값.sourceNote = 옵션['--출처메모'];
    if (있음('--확인일')) 값.checkedOn = 옵션['--확인일'];
    if (있음('--창구')) 값.window = 옵션['--창구'];
    if (있음('--언어')) 값.lang = 옵션['--언어'];
    if (있음('--개인')) 값.personal = true;
    const 칸 = Object.keys(값).filter((k) => !['dir', 'id', 'org', 'allowOrgChange'].includes(k));
    if (!실행) { 보임({ preview: true, id, fields: 칸 }, `미리보기: ${id} 연락처의 ${칸.join(', ') || '(바꿀 칸 없음)'}을 비공개 보관 폴더에 저장한다(--실행). 안 준 칸은 그대로 둔다.`); return 0; }
    const v = 연락처저장(값);
    const 채널말 = { mail: '메일', form: '문의 양식', none: '못 찾음' }[v.channel || 'mail'];
    보임({ ok: true, id, channel: v.channel || 'mail', fields: 칸, confirmed: v.confirmed }, `${id} 연락처를 저장했어요(${채널말}, 비공개 보관 폴더, 바꾼 칸: ${칸.join(', ') || '없음'}${v.channel === 'mail' && !v.confirmed ? ' · 아직 확인 전' : ''}).`);
    return 0;
  }
  if (명령 === '꾸러미' || 명령 === '임시보관함적재') {
    const [id] = 위치;
    const t = 대상찾기(id, 대상들);
    const stage = 옵션['--단계'] || 'initial';
    const 원장항목 = 원장읽기({ dir }).entries[id];
    // GB1 · GB3: 원장과 세대가 맞지 않는 옛 기관 연락처는 쓰지 않는다
    const 시작연락처 = 연락처읽기({ dir }).contacts[id] || null;
    const contact = 유효연락처(시작연락처, 원장항목) || {};
    const profile = 프로필읽기({ dir });
    const entry = 항목다듬기(원장항목);
    const force = Boolean(옵션['--강제']);
    const 기관 = 기관맞춤검사(t, contact, entry);
    if (기관) throw 오류(기관.code, 기관.message);
    const withPdf = Boolean(옵션['--pdf']);
    const hasPdf = withPdf && 제안서첨부단계인가(t, stage);
    const pdf안내 = withPdf && !hasPdf ? `\n안내: ${t.brand === 'SHIFT' ? '마지막 팔로업에는' : `${t.brand}에는`} 맞춤 제안서 PDF를 붙이지 않아 --pdf를 무시하고 첨부 없는 문안으로 만들어요.` : '';
    // GA8: 보내는 주소는 프로필 → 연결한 임시보관함 계정 순
    const 계정 = (명령 === '임시보관함적재' || !String(profile.보내는이메일 || '').trim()) ? 초안계정읽기(store) : null;
    const fromEmail = 계정?.email || '';
    if (!실행) {
      const 글 = 초안문안조립({ target: t, contact, profile, stage, firstSentAt: entry.firstSentAt, hasPdf });
      const 검사 = 체크리스트검사({ target: t, contact, profile, ...글, stage, ledgerEntry: entry, force, hasPdf, fromEmail, now: 지금() });
      보임({ preview: true, id, stage, subject: 글.subject, body: 글.body, hasPdf, check: 검사 }, `제목: ${글.subject}\n\n${글.body}\n첨부: ${hasPdf ? '맞춤 제안서 PDF' : '없음'}${pdf안내}\n체크리스트: ${검사.ok ? '통과' : 검사.problems.map((p) => `${p.code} ${p.message}`).join('\n  ')}\n(--실행으로 만든다)`);
      return 검사.ok ? 0 : 1;
    }
    const 만들기 = () => 꾸러미만들기({ target: t, contact, profile, stage, outDir: path.join(dir, '꾸러미'), privateRoot: dir, withPdf, ledgerEntry: entry, force, renderPdf, fromEmail, now: 지금() });
    if (명령 === '꾸러미') {
      // GA6 · GB4 · CB1: 로컬 꾸러미는 localDrafts[stage]에만 남긴다 — Gmail 적재 기록 drafts[stage](draftId · ready · uploading · uncertain)는 --강제여도 덮거나 지우지 않는다
      const r = 만들기();
      const 기록 = { ...초안기록(dir, r, 지금()), local: true };
      try {
        원장갱신({ dir }, (w) => {
          const x = 항목다듬기(w.entries[id]);
          if (!같은세대인가(x, { org: entry.org || t.org, orgEpoch: entry.orgEpoch })) throw 오류('ORG_CHANGED', `${id}의 기관이 꾸러미를 만드는 사이 바뀌었다`);
          // GA1: 연락처도 시작 때와 같은 세대 · 기관이어야 한다(원장 항목이 없던 대상에 그사이 --기관바꿈이 일어난 경우)
          const 지금연락처 = 연락처읽기({ dir }).contacts[id] || null;
          //   (세대 없는 옛 연락처는 1세대로 보고, 기관은 둘 다 적혀 있을 때만 견준다 — 메모 · 주소만 고친 저장은 바뀜이 아니다)
          const 같은연락처 = (a, b) => (a?.orgEpoch ?? 1) === (b?.orgEpoch ?? 1) && (!a?.org || !b?.org || 기관같음(a.org, b.org));
          if (!같은연락처(지금연락처, 시작연락처) || (지금연락처 && !유효연락처(지금연락처, x))) throw 오류('ORG_CHANGED', `${id}의 연락처 기관이 꾸러미를 만드는 사이 바뀌었다`);
          if (x.org && 기관맞춤검사(t, null, x)) throw 오류('ORG_MISMATCH', `${id} 원장은 다른 기관의 것이다`);
          const 막음 = 초안막음(x, stage, { now: 지금(), force });
          if (막음) throw 오류(막음.code, 막음.message);
          x.localDrafts[stage] = 기록;
          if (!x.org) x.org = t.org;
          if (stage === 'initial' && x.status === '찾음') x.status = '초안 준비';
          w.entries[id] = x;
        });
      } catch (e) {
        // CB4: 원장에 적지 못한 이번 시도 폴더는 지운다(원장이 가리키지 않는 .eml을 남기지 않는다)
        if (r.attemptDir) { try { fs.rmSync(r.attemptDir, { recursive: true, force: true }); } catch { /* 무시 */ } }
        throw e;
      }
      보임({ ok: true, id, stage, emlPath: r.emlPath, draftId: null, status: 'local', hasPdf: r.hasPdf, attachments: r.attachments }, `꾸러미(로컬 .eml): ${r.emlPath}\n첨부: ${r.attachments.map((a) => a.filename).join(', ') || '없음'}${pdf안내}\nGmail 임시보관함에는 아직 넣지 않았어요 — node tools/영업자동화/cli.mjs 임시보관함적재 ${id} --실행`);
      return 0;
    }
    if (!계정) throw 오류('DRAFT_ACCOUNT_MISSING', '임시보관함이 연결되지 않았다 — node tools/영업자동화/cli.mjs 임시보관함연결 --실행');
    const r = await 초안적재({ dir, id, stage, target: t, build: 만들기, account: 계정, ...(fetchImpl ? { fetchImpl } : {}), now: 지금(), force, 실패시: 'rollback', orgEpoch: entry.orgEpoch, 받는주소: contact.to || '' });
    if (!r.ok) {
      const 까닭 = r.needsReconciliation
        ? ` — Gmail 초안${r.draftId ? '은 만들어졌지만' : ' 결과를 모르고'} 원장 마감을 하지 못했어요. 보관 폴더의 미마감_초안.jsonl과 임시보관함을 확인해 주세요(다시 시도하지 않아요)`
        : r.uncertain ? ' — 결과가 불확실해 다시 시도하지 말고 임시보관함을 확인해 주세요(확인 뒤에만 --강제)' : ' — 원장은 이전 상태로 돌렸어요';
      throw 오류(r.code, `임시보관함 적재 실패${까닭}`);
    }
    보임({ ok: true, id, stage, emlPath: r.꾸러미.emlPath, draftId: r.기록.draftId, status: 'ready' }, `꾸러미: ${r.꾸러미.emlPath}${pdf안내}\nGmail 임시보관함(${계정.email})에 넣었어요. 읽어 보시고 직접 보내 주세요.`);
    return 0;
  }
  if (명령 === '발송등록') {
    const [id] = 위치;
    const t = 대상찾기(id, 대상들);
    const 값 = { dir, id, org: t.org, stage: 옵션['--단계'] || 'initial', subject: 옵션['--제목'], messageId: 옵션['--메시지'], threadId: 옵션['--스레드'], now: 지금() };
    if (!실행) { 보임({ preview: true, id, stage: 값.stage }, `미리보기: ${id}의 ${값.stage} 발송을 비공개 원장에 등록한다(--실행). 다음 동기화부터 이 제목 · 스레드로 보낸 편지를 영업 발송으로 센다.`); return 0; }
    const r = 발송등록(값);
    보임({ ok: true, id, stage: r.stage }, `${id}의 ${r.stage} 발송 이력을 등록했어요(비공개 원장).`);
    return 0;
  }
  if (명령 === '임시보관함연결') {
    if (!실행) { 보임({ preview: true }, '미리보기: 브라우저에서 임시보관함에 쓸 Google 계정을 연결한다(gmail.compose, founder@synk.im 제외). --실행으로 시작.'); return 0; }
    const r = await 임시보관함연결();
    보임(r, `${r.email} 임시보관함 연결됨${r.warnings.length ? ` (주의: ${r.warnings.map((w) => w.code).join(', ')})` : ''}`);
    return 0;
  }
  if (명령 === '동기화') {
    // 워크스페이스 운영 승인함(12-07) — 실제 --실행 회차의 앞(최신 결정 받기) · 뒤(새 팔로업 카드 · 결과 올리기). 미리보기 · 시험 자리는 0회, 실패해도 막지 않는다
    //   임시 · 다른 보관함(--보관폴더)이나 격리 state로 도는 회차는 앞뒤 모두 0회다
    const 워크스페이스 = 워크스페이스동기허용({ 실행, dir, env, ...(임시뿌리 ? { 임시뿌리 } : {}) }) ? async () => {
      try { return await (워크스페이스동기화 || ((o) => 워크스페이스모듈().비차단동기화(o)))({}); } catch (e) { return { ok: false, error: String(e?.message || e).slice(0, 200) }; }
    } : null;
    const 동기경고 = (이름, v) => { try { const 글 = 워크스페이스모듈().동기화경고(이름, v); if (글) 경고(글); } catch { /* 경고만 못 남긴다 */ } };
    const 앞동기 = 워크스페이스 ? await 워크스페이스() : null;
    동기경고('영업 팔로업 앞', 앞동기);
    const r = await 동기화({
      dir, execute: 실행, ...(store !== undefined ? { store } : {}), ...(fetchImpl ? { fetchImpl } : {}), ...(대상들 ? { targets: 대상들 } : {}), syncPublicList: Boolean(옵션['--명단동기화']), withPdf: Boolean(옵션['--pdf']),
      ...(옵션['--일수'] ? { sinceDays: Number(옵션['--일수']) } : {}), ...(옵션['--팔로업일'] ? { defaultFollowupDays: Number(옵션['--팔로업일']) } : {}),
      ...(now !== undefined ? { now } : {}), ...동기화주입, // 시험 격리(읽기 계정 · 액션 상태 · 알림) 주입
    });
    const 요약 = [
      `${실행 ? '동기화' : '미리보기(쓰지 않음)'}: 읽은 계정 ${r.scanned.length} · 새 발송 ${r.sentDetected.length}곳 · 새 회신 ${r.repliesDetected.length}곳`,
      ...(r.mailScanSkippedOrFailed ? ['주의: 메일 조회가 한 계정도 되지 않아 팔로업 요청 · 실행을 건너뛰었어요'] : []),
      ...Object.entries(r.accountStatus || {}).filter(([, v]) => v.truncated).map(([k]) => `주의: ${k} 메일함을 끝까지 읽지 못해 그 계정에 기대는 곳의 팔로업은 보류했어요`),
      `팔로업 요청 ${r.followupRequests.length}건 · 막힘 ${r.blocked.length}건 · 승인 실행 ${r.executed.length}건 · 건너뜀 ${r.rejected.length}건`,
      ...r.warnings.map((w) => `주의: ${w.code}${w.account ? ` (${w.account})` : ''}`),
      ...r.errors.map((e) => `오류: ${e.code}${e.account ? ` (${e.account})` : ''}`),
      ...(r.publicList ? [`공개 명단: ${r.publicList.ok ? (r.publicList.changed ? '올림' : '바뀐 것 없음') : `실패(${r.publicList.code})`}`] : []),
      ...((r.publicList?.skippedConflicts || []).length ? [`공개 명단: 그사이 사람이 고친 행 ${r.publicList.skippedConflicts.length}곳은 덮지 않았어요(${r.publicList.skippedConflicts.map((x) => x.key).join(', ')})`] : []),
    ];
    const 뒤동기 = 워크스페이스 ? await 워크스페이스() : null;
    동기경고('영업 팔로업 뒤', 뒤동기);
    // 결과에 앞뒤 동기화를 함께 남긴다(기존 결과 키는 그대로)
    if (r && typeof r === 'object') r.workspaceSync = { before: 앞동기, after: 뒤동기 };
    보임(r, 요약.join('\n'));
    return r.ok ? 0 : 1;
  }
  if (명령 === '첫연락' || 명령 === '첫연락결정') {
    const { 첫연락회차, 멈춤풀기 } = await import('./lib/첫연락.mjs');
    if (옵션['--풀기'] !== undefined) {
      if (명령 !== '첫연락') throw 오류('BAD_ARGS', '--풀기는 첫연락 명령에만 쓴다');
      const r = 멈춤풀기({ dir, id: String(옵션['--풀기']).trim(), 실행, env, ...(now !== undefined ? { now } : {}) });
      const 글 = 실행
        ? `${r.풀었음 ? `${r.id}의 멈춤을 풀었어요.` : `${r.id}에는 풀 멈춤이 없었어요.`}${r.확인필요 ? ` 확인 필요 카드 ${r.확인필요}장은 닫았고, 다음 묶음이 새 카드로 다시 세워요.` : ''}`
        : `미리보기: ${r.id}의 멈춤 ${r.멈춤 ? r.멈춤.reason : '없음'}, 확인 필요 카드 ${r.확인필요}장`;
      보임(r, 글);
      return 0;
    }
    // 운영 자리(기본 보관함, 운영 승인 버스, 시험 아님)에서만 진짜 작업실에 붙고 운영 승인함을 동기화한다
    const 운영 = 워크스페이스동기허용({ 실행, dir: 옵션['--보관폴더'] ? dir : undefined, env, ...(임시뿌리 ? { 임시뿌리 } : {}) });
    const r = await 첫연락회차({
      dir, 명령, 실행, env, ...(now !== undefined ? { now } : {}), ...(대상들 ? { 대상들 } : {}),
      ...(운영 ? { ws: () => createRequire(import.meta.url)('../작업실예약.js').connect(), 동기화: (o) => 워크스페이스모듈().비차단동기화(o) } : {}),
      ...첫연락주입,
    });
    보임(r, 첫연락요약(r));
    return r.ok ? 0 : 1;
  }
  출력('쓰는 법: node tools/영업자동화/cli.mjs 목록 | 초기화 | 연락처등록 <id> | 꾸러미 <id> | 발송등록 <id> | 임시보관함연결 | 임시보관함적재 <id> | 동기화 | 첫연락 | 첫연락결정 [--실행] [--json]');
  return 2;
}

/** 첫 연락 회차 결과를 사람이 읽는 글로(받는 주소 없음) */
export function 첫연락요약(r) {
  if (r.busy) return r.말;
  if (r.미리보기) {
    return [
      `미리보기(아무것도 쓰거나 보내지 않음): 오늘 ${r.오늘}, 오늘 묶음 ${r.묶음만듦 ? '만듦' : '아직'}, 승인을 기다리는 카드 ${r.대기}장${r.멈춤 ? ', 이틀 넘게 밀려 새 카드는 멈춤' : ''}`,
      `새로 세울 첫 연락 ${r.첫연락.length}곳: ${r.첫연락.map((x) => `${x.org}(${x.id})`).join(', ') || '없음'}`,
      `팔로업 후보 ${r.팔로업후보.length}곳${r.확인필요 ? `, 보냈는지 확인이 필요한 카드 ${r.확인필요}장` : ''}`,
      ...(Object.keys(r.뺀까닭 || {}).length ? [`고르지 않은 곳: ${Object.entries(r.뺀까닭).map(([k, n]) => `${k} ${n}곳`).join(', ')}`] : []),
    ].join('\n');
  }
  const g = r.결정;
  const 줄 = [`결정 처리: 보냄 ${g.보냄.length}, 보내지 않음 ${g.막힘.length}, 다시 볼 것 ${g.미룸.length}, 건너뜀 ${g.건너뜀.length}, 고칠 점 ${g.고칠점.length}, 확인 필요 ${g.확인필요.length}, 하루 상한으로 미룸 ${g.상한대기.length}`];
  if (g.막힘.length) 줄.push(`보내지 않은 곳: ${g.막힘.map((x) => `${x.id}(${x.code})`).join(', ')}`);
  if (r.묶음) {
    const b = r.묶음;
    줄.push(`${b.오늘} 묶음: 첫 연락 ${b.첫연락.length}장, 팔로업 ${b.팔로업.length}장, 고쳐 씀 ${b.고쳐씀.length}장${b.멈춤 ? ', 이틀 넘게 밀려 새 카드는 멈춤' : ''}`);
    if (b.못세움.length) 줄.push(`세우지 않은 것: ${b.못세움.map((x) => `${x.id || '전체'} ${x.code}`).join(', ')}`);
  }
  return 줄.join('\n');
}

/** 직접 실행인지(CA7): 실경로로 풀고 Windows는 대소문자를 맞춰 견준다 */
export function 직접실행인가(argv1 = process.argv[1], 이파일 = fileURLToPath(import.meta.url), platform = process.platform) {
  if (!argv1) return false;
  const 풀기 = (p) => { let q = path.resolve(p); try { q = fs.realpathSync.native(q); } catch { /* 없는 경로는 그대로 */ } return platform === 'win32' ? q.toLowerCase() : q; };
  return 풀기(argv1) === 풀기(이파일);
}

if (직접실행인가()) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => {
    const 글 = String(e.message || e);
    console.error(`영업 자동화 실패: ${e.code && !글.startsWith(e.code) ? `${e.code} ` : ''}${글.slice(0, 400)}`);
    process.exitCode = e.exitCode || 1;
  });
}
