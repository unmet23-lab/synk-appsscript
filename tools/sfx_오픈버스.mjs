#!/usr/bin/env node
// Openverse 무료 SFX 수집기 — 상업 사용이 안전한 효과음만 찾아 받고, WAV로 맞추고, EarShot으로 고른다.
// 외부 npm 패키지 없이 Node 내장 fetch · fs · child_process만 쓴다.
//
//   node tools/sfx_오픈버스.mjs 검색 "door slam" --개수 10 --최대초 5
//   node tools/sfx_오픈버스.mjs 받기 "door slam" --밖 .tmp/sfx/문 --개수 5
//   node tools/sfx_오픈버스.mjs 고르기 --설명 "heavy wooden door slam" --폴더 .tmp/sfx/문
//   node tools/sfx_오픈버스.mjs 일괄 --큐 큐시트.json --밖 .tmp/sfx/편 --earshot
//   node tools/sfx_오픈버스.mjs 받기 "whoosh" --밖 D:\data\synk-sfx-dict\transition_whoosh --cc0전용   (소리 사전용, CC0만)

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const API = 'https://api.openverse.org/v1/audio/';
export const USER_AGENT = 'SYNK-SFX-Collector/1.0';
export const 기본라이선스 = ['cc0', 'pdm'];
export const 기본EARSHOT홈 = 'D:\\data\\earshot';
const 오디오확장자 = new Set(['.mp3', '.wav', '.ogg', '.oga', '.flac', '.m4a', '.aac', '.aif', '.aiff', '.opus', '.webm']);

// ─────────────────────────────── 라이선스

/** 라이선스 이름을 소문자 · 하이픈 꼴로 맞춘다("CC BY-NC 4.0" → "by-nc"). */
export function 라이선스정규화(raw) {
  let s = String(raw ?? '').trim().toLowerCase();
  s = s.replace(/^cc[\s_-]+(?=by|0|zero)/, '').replace(/[\s_]+/g, '-');
  s = s.replace(/-\d+(\.\d+)?$/, ''); // 구분자 뒤 판 번호만 떼기("by-4.0" → "by", "cc0"는 그대로)
  if (s === 'zero' || s === 'cc-zero' || s === 'cc0') return 'cc0';
  if (s === 'publicdomain' || s === 'public-domain' || s === 'pd' || s === 'pdm') return 'pdm';
  return s;
}

/** 비상업(NC) · 변경금지(ND)가 하나라도 붙으면 참. 이름 모양이 이상해도 조각으로 잡는다. */
export function 금지라이선스인가(raw) {
  const s = 라이선스정규화(raw);
  const 조각 = s.split(/[^a-z0-9]+/).filter(Boolean);
  return 조각.includes('nc') || 조각.includes('nd') || /noncommercial|noderiv/.test(s);
}

/**
 * 이번 수집에서 받아 줄 라이선스 목록. 금지 라이선스는 요청에 섞여 와도 뺀다.
 * cc0전용이면 pdm(녹음물 권리가 애매할 수 있음)과 by를 모두 빼고 cc0 하나만 남긴다(소리 사전 기본).
 */
export function 허용라이선스목록({ 라이선스, by허용 = false, cc0전용 = false } = {}) {
  if (cc0전용) return ['cc0'];
  let 목록 = (라이선스 ? String(라이선스).split(',') : 기본라이선스).map(라이선스정규화).filter(Boolean);
  if (by허용 && !목록.includes('by')) 목록.push('by');
  if (!by허용) 목록 = 목록.filter((x) => x !== 'by');
  목록 = 목록.filter((x) => !금지라이선스인가(x));
  return [...new Set(목록)];
}

/**
 * CC0 증서 주소인가 — http(s)이고 호스트가 creativecommons.org(또는 www.)이며 경로가 /publicdomain/zero/로 시작할 때만 참.
 * 「https://example.com/publicdomain/zero/1.0/」처럼 경로만 흉내 낸 가짜 주소는 막는다(12-07 R2 P1).
 */
export function cc0증서주소인가(raw) {
  if (raw == null || raw === '') return false;
  let u;
  try { u = new URL(String(raw).trim()); } catch { return false; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  const host = u.hostname.toLowerCase();
  if (host !== 'creativecommons.org' && host !== 'www.creativecommons.org') return false;
  // 경로는 공식 CC0 판 번호(예: 1.0)까지 맞아야 한다 — 「/publicdomain/zero/not-a-deed/」 같은 꾸민 경로는 막는다(12-07 3차 P1).
  // 판 뒤에는 증서 쪽(deed.ko 등)이나 법률 원문(legalcode)만 허용한다.
  return /^\/publicdomain\/zero\/\d+\.\d+(?:\/(?:deed\.[a-z-]+|legalcode(?:\.[a-z-]+)?)?)?\/?$/i.test(u.pathname);
}

/** 원 출처 페이지 주소인가 — http(s)이고 유효한 호스트가 있어야 참(「unknown」 같은 글은 거짓). */
export function 원출처주소인가(raw) {
  if (raw == null || raw === '') return false;
  let u;
  try { u = new URL(String(raw).trim()); } catch { return false; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  const host = u.hostname;
  return Boolean(host) && (host.includes('.') || host.startsWith('[') || host === 'localhost') && !/^\.|\.$/.test(host);
}

/** 한 결과가 상업적으로 써도 되는지 최종 판정. */
export function 라이선스통과(item, opts = {}) {
  const lic = 라이선스정규화(item?.license);
  if (!lic || 금지라이선스인가(lic)) return false;
  if (item?.license_url && /\/(by-nc|by-nd|by-nc-sa|by-nc-nd)\//i.test(item.license_url)) return false;
  // CC0 전용: 이름이 cc0여도 license_url이 진짜 CC0 증서(creativecommons.org/publicdomain/zero/)가 아니면 받지 않는다(12-07 R2 P1)
  if (opts.cc0전용 && !cc0증서주소인가(item?.license_url)) return false;
  return 허용라이선스목록(opts).includes(lic);
}

// ─────────────────────────────── 길이

/**
 * Openverse 응답의 길이를 초로 맞춘다.
 * duration_seconds(초)가 있으면 그것을, 없으면 duration을 밀리초로 보고 나눈다.
 * duration이 문자열 "00:03" · "1:02.5" 꼴이면 시:분:초로 읽는다. 모르면 null.
 */
export function 길이초(item) {
  const sec = Number(item?.duration_seconds);
  if (item?.duration_seconds != null && Number.isFinite(sec) && sec >= 0) return Math.round(sec * 1000) / 1000;
  const d = item?.duration;
  if (d == null || d === '') return null;
  if (typeof d === 'string' && d.includes(':')) {
    const parts = d.split(':').map(Number);
    if (parts.some((x) => !Number.isFinite(x))) return null;
    return Math.round(parts.reduce((acc, x) => acc * 60 + x, 0) * 1000) / 1000;
  }
  const ms = Number(d);
  if (!Number.isFinite(ms) || ms < 0) return null;
  return Math.round(ms) / 1000; // Openverse 공식 단위는 밀리초
}

/** 검색 결과를 걸러 표준 후보 꼴로 바꾼다. 길이를 모르는 후보는 남기되(받은 뒤 다시 잰다) 뒤로 보낸다. */
export function 후보거르기(results, { 최대초 = 10, 최소초 = 0, 라이선스, by허용 = false, cc0전용 = false, query = '' } = {}) {
  const 통과 = [];
  const 제외 = [];
  for (const item of results || []) {
    const durationSec = 길이초(item);
    if (!item?.url) { 제외.push({ id: item?.id, 까닭: '내려받을 주소 없음' }); continue; }
    if (!라이선스통과(item, { 라이선스, by허용, cc0전용 })) { 제외.push({ id: item.id, 까닭: `라이선스 ${item.license ?? '?'}` }); continue; }
    // CC0 전용은 증서 주소와 원 출처 페이지가 모두 있어야 한다 — 받은 뒤에 버리면 원본 · WAV 찌꺼기가 남는다(12-07 교차 검수 P2)
    // 「unknown」 같은 가짜 출처나 creativecommons.org가 아닌 증서 주소도 다운로드 전에 거른다(12-07 R2 P1 · P2)
    if (cc0전용 && !원출처주소인가(item.foreign_landing_url)) { 제외.push({ id: item.id, 까닭: 'CC0 전용인데 원 출처 페이지 주소(foreign_landing_url)가 없거나 http(s) 주소가 아님' }); continue; }
    if (cc0전용 && !cc0증서주소인가(item.license_url)) { 제외.push({ id: item.id, 까닭: 'CC0 전용인데 증서 주소(license_url)가 creativecommons.org CC0 증서가 아님' }); continue; }
    if (durationSec != null && 최대초 > 0 && durationSec > 최대초) { 제외.push({ id: item.id, 까닭: `길이 ${durationSec}초 > ${최대초}초` }); continue; }
    if (durationSec != null && durationSec < 최소초) { 제외.push({ id: item.id, 까닭: `길이 ${durationSec}초 < ${최소초}초` }); continue; }
    통과.push({
      id: String(item.id),
      title: item.title ?? '',
      creator: item.creator ?? '',
      license: 라이선스정규화(item.license),
      licenseRaw: item.license ?? '',
      license_version: item.license_version ?? '',
      license_url: item.license_url ?? '',
      foreign_landing_url: item.foreign_landing_url ?? '',
      attribution: item.attribution ?? '',
      url: item.url,
      filetype: item.filetype ?? '',
      source: item.source ?? item.provider ?? '',
      durationSec,
      query,
    });
  }
  통과.sort((a, b) => (a.durationSec == null) - (b.durationSec == null));
  return { 통과, 제외 };
}

// ─────────────────────────────── Openverse 호출

export function 검색주소(q, { 라이선스, by허용 = false, cc0전용 = false, page_size = 20, page = 1, 분류 = 'sound_effect' } = {}) {
  const u = new URL(API);
  u.searchParams.set('q', q);
  u.searchParams.set('license', 허용라이선스목록({ 라이선스, by허용, cc0전용 }).join(','));
  if (분류) u.searchParams.set('category', 분류);
  u.searchParams.set('page_size', String(Math.max(1, Math.min(20, page_size)))); // 익명 호출의 한 쪽 상한은 20
  u.searchParams.set('page', String(page));
  u.searchParams.set('mature', 'false');
  return u.toString();
}

const 잠깐 = (ms) => new Promise((r) => setTimeout(r, ms));

/** 429 · 5xx · 연결 오류면 한 번 쉬었다 다시 부른다. Retry-After가 있으면 따른다(최대 30초). */
export async function 받아오기(url, { fetchImpl = globalThis.fetch, 응답형 = 'json', 쉼ms = 2000 } = {}) {
  let 마지막오류;
  for (let 회 = 0; 회 < 2; 회++) {
    try {
      const res = await fetchImpl(url, { headers: { 'User-Agent': USER_AGENT, Accept: 응답형 === 'json' ? 'application/json' : '*/*' } });
      if (res.ok) return 응답형 === 'json' ? await res.json() : Buffer.from(await res.arrayBuffer());
      마지막오류 = new Error(`HTTP ${res.status} ${res.statusText ?? ''}`.trim());
      if (!(res.status === 429 || res.status >= 500) || 회 === 1) throw 마지막오류;
      const ra = Number(res.headers?.get?.('retry-after'));
      await 잠깐(Number.isFinite(ra) && ra > 0 ? Math.min(ra, 30) * 1000 : 쉼ms);
    } catch (e) {
      마지막오류 = e;
      if (회 === 1 || /^HTTP (4\d\d)/.test(e.message) && !/^HTTP 429/.test(e.message)) throw e;
      await 잠깐(쉼ms);
    }
  }
  throw 마지막오류;
}

// freesound처럼 category를 비워 둔 출처가 많아, sound_effect로 먼저 찾고 하나도 없으면 분류 없이 다시 찾는다.
export async function 검색(q, { 개수 = 10, 최대초 = 10, 라이선스, by허용 = false, cc0전용 = false, fetchImpl, 분류 = 'sound_effect' } = {}) {
  if (!q || !String(q).trim()) throw new Error('검색어가 비었습니다.');
  const r = await 검색한분류(q, { 개수, 최대초, 라이선스, by허용, cc0전용, fetchImpl, 분류 });
  if (r.후보.length || !분류 || r.결과수 > 0) return r;
  const 다시 = await 검색한분류(q, { 개수, 최대초, 라이선스, by허용, cc0전용, fetchImpl, 분류: '' });
  return { ...다시, 분류없이: true };
}

async function 검색한분류(q, { 개수, 최대초, 라이선스, by허용, cc0전용, fetchImpl, 분류 }) {
  const 모음 = [];
  const 제외모음 = [];
  const 본id = new Set();
  let 결과수 = 0;
  for (let page = 1; page <= 3 && 모음.length < 개수; page++) {
    const data = await 받아오기(검색주소(q, { 라이선스, by허용, cc0전용, page_size: 20, page, 분류 }), { fetchImpl });
    if (page === 1) 결과수 = Number(data?.result_count) || (data?.results?.length ?? 0);
    const { 통과, 제외 } = 후보거르기(data?.results, { 최대초, 라이선스, by허용, cc0전용, query: q });
    for (const c of 통과) if (!본id.has(c.id)) { 본id.add(c.id); 모음.push(c); }
    제외모음.push(...제외);
    if (!data?.page_count || page >= data.page_count || !(data?.results?.length)) break;
  }
  return { query: q, 후보: 모음.slice(0, 개수), 제외: 제외모음, 결과수, 분류 };
}

// ─────────────────────────────── 내려받기 · WAV 맞춤 · 라이선스 장부

export function 안전이름(s, 최대 = 40) {
  return String(s || 'sfx').normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').replace(/\s+/g, '_').replace(/^[._]+|[._]+$/g, '').slice(0, 최대) || 'sfx';
}

function 확장자추정(c) {
  try {
    const e = path.extname(new URL(c.url).pathname).toLowerCase();
    if (오디오확장자.has(e)) return e;
  } catch { /* 무시 */ }
  const ft = String(c.filetype || '').toLowerCase().replace(/^\./, '');
  return ft ? `.${ft}` : '.mp3';
}

export function ffmpeg있나() {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-version'], { encoding: 'utf8', windowsHide: true });
  return !r.error && r.status === 0;
}

// 대상 확장자가 .wav가 아닌 임시 파일(…wav.tmp-1234)이어도 WAV로 쓰게 -f wav를 박아 둔다
export function WAV변환명령(원본, 대상) {
  return ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-i', 원본, '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le', '-f', 'wav', 대상];
}

export function 파일길이초(파일) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', 파일], { encoding: 'utf8', windowsHide: true });
  const v = Number(String(r.stdout || '').trim());
  return !r.error && r.status === 0 && Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null;
}

export function 라이선스장부읽기(폴더) {
  const p = path.join(폴더, '라이선스.json');
  if (!fs.existsSync(p)) return [];
  try {
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    return Array.isArray(j) ? j : Array.isArray(j?.files) ? j.files : [];
  } catch {
    fs.copyFileSync(p, `${p}.깨짐_${Date.now()}`);
    return [];
  }
}

/** 같은 id · 같은 파일은 새 줄로 바꿔 끼우고, 나머지는 쌓는다. */
export function 라이선스장부합치기(기존, 새것) {
  const 열쇠 = (x) => `${x.id}|${x.file ?? ''}`;
  const 맵 = new Map((기존 || []).map((x) => [열쇠(x), x]));
  for (const x of 새것 || []) 맵.set(열쇠(x), x);
  return [...맵.values()];
}

export function 라이선스장부쓰기(폴더, 새것) {
  const 합 = 라이선스장부합치기(라이선스장부읽기(폴더), 새것);
  fs.writeFileSync(path.join(폴더, '라이선스.json'), JSON.stringify(합, null, 2) + '\n', 'utf8');
  return 합;
}

/** 파일의 SHA-256(64자리 소문자 16진). */
export function 파일sha256(파일) {
  return crypto.createHash('sha256').update(fs.readFileSync(파일)).digest('hex');
}

/** 라이선스 증빙 한 줄 — 원본 license · license_version · license_url을 그대로 요약한다. */
export function 라이선스증빙(c) {
  const 이름 = String(c?.licenseRaw || c?.license || '').trim() || '?';
  const 판 = String(c?.license_version || '').trim();
  const 주소 = String(c?.license_url || '').trim();
  return `${이름}${판 ? ` ${판}` : ''}${주소 ? ` (${주소})` : ''}`;
}

export async function 받기(q, { 밖, 개수 = 5, 최대초 = 10, 라이선스, by허용 = false, cc0전용 = false, wav변환 = true, fetchImpl, 조용히 = false, 검색Impl = 검색, ffmpeg있나Impl = ffmpeg있나, 변환Impl = null, 길이Impl = 파일길이초 } = {}) {
  if (!밖) throw new Error('--밖 <폴더>가 필요합니다.');
  fs.mkdirSync(밖, { recursive: true });
  const 원본폴더 = wav변환 ? path.join(밖, '_원본') : 밖;
  fs.mkdirSync(원본폴더, { recursive: true });
  if (wav변환 && !ffmpeg있나Impl()) throw new Error('ffmpeg를 찾지 못했습니다. PATH를 확인하거나 --wav변환 끔으로 원본만 받으세요.');

  const { 후보 } = await 검색Impl(q, { 개수: 개수 * 2, 최대초, 라이선스, by허용, cc0전용, fetchImpl });
  const 받은것 = [];
  const 실패 = [];
  for (const c of 후보) {
    if (받은것.length >= 개수) break;
    const 바탕 = `ov_${안전이름(c.id, 8)}_${안전이름(String(c.title || '').replace(/.(mp3|wav|aiff?|flac|ogg|oga|m4a|aac|opus|webm)$/i, ''), 32)}`;
    const 원본 = path.join(원본폴더, 바탕 + 확장자추정(c));
    let 새원본 = false;
    const 최종 = wav변환 ? path.join(밖, `${바탕}.wav`) : 원본;
    // WAV는 임시 파일에 먼저 쓰고, 길이 · 출처 · CC0 검증을 모두 통과한 뒤에만 최종 자리로 바꿔 끼운다(12-07 R2 P1).
    // 거절하면 임시 WAV와 이번 실행에서 새로 받은 원본만 지운다 — 이미 있던 최종 WAV나 원본은 건드리지 않는다
    const 임시wav = wav변환 ? `${최종}.tmp-${process.pid}` : null;
    // 새로 받는 원본도 임시 파일에 먼저 쓰고, 검증을 모두 통과한 뒤에만 원본 자리로 바꿔 끼운다(12-07 3차 P1).
    // wav변환 끔이면 원본이 곧 최종이라, 길이 · 출처 · CC0에서 탈락한 파일이 최종 자리에 남지 않게 한다.
    // 치울 때는 이 프로세스가 만든 .tmp-<pid>만 지운다 — 같은 자리를 동시에 받는 다른 프로세스의 파일은 건드리지 않는다
    const 임시원본 = `${원본}.tmp-${process.pid}`;
    let 쓸원본 = 원본;
    const 잴파일 = () => (wav변환 ? 임시wav : 쓸원본);
    const 치우기 = () => {
      if (임시wav) fs.rmSync(임시wav, { force: true });
      if (새원본) fs.rmSync(임시원본, { force: true });
    };
    try {
      if (!fs.existsSync(원본) || fs.statSync(원본).size === 0) {
        새원본 = true;
        const buf = await 받아오기(c.url, { fetchImpl, 응답형: 'buffer' });
        if (!buf?.length) throw new Error('빈 파일');
        fs.writeFileSync(임시원본, buf);
        쓸원본 = 임시원본;
      }
      if (wav변환) {
        const r = 변환Impl ? 변환Impl(쓸원본, 임시wav) : spawnSync('ffmpeg', WAV변환명령(쓸원본, 임시wav), { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
        if (r.error || r.status !== 0) throw new Error(`ffmpeg 변환 실패: ${(r.stderr || r.error?.message || '').trim().split('\n').pop()}`);
      }
      const 잰길이 = 길이Impl(잴파일());
      const durationSec = 잰길이 ?? c.durationSec;
      if (최대초 > 0 && durationSec != null && durationSec > 최대초 + 0.05) {
        치우기();
        실패.push({ id: c.id, 까닭: `받고 재 보니 ${durationSec}초 > ${최대초}초` });
        continue;
      }
      if (cc0전용 && !원출처주소인가(c.foreign_landing_url)) {
        치우기();
        실패.push({ id: c.id, 까닭: 'CC0 전용인데 원 출처 페이지 주소(foreign_landing_url)가 없거나 http(s) 주소가 아님' });
        continue;
      }
      if (cc0전용 && !cc0증서주소인가(c.license_url)) {
        치우기();
        실패.push({ id: c.id, 까닭: 'CC0 전용인데 증서 주소(license_url)가 creativecommons.org CC0 증서가 아님' });
        continue;
      }
      const 해시 = 파일sha256(잴파일());
      if (새원본) { fs.renameSync(임시원본, 원본); 쓸원본 = 원본; 새원본 = false; }
      if (임시wav) fs.renameSync(임시wav, 최종);
      const 지금 = new Date().toISOString();
      받은것.push({
        id: c.id, title: c.title, creator: c.creator, license: c.license, license_version: c.license_version,
        license_url: c.license_url, foreign_landing_url: c.foreign_landing_url, attribution: c.attribution,
        licenseProof: 라이선스증빙(c), verifiedAt: 지금, sha256: 해시,
        durationSec, query: q, downloadedAt: 지금,
        file: path.basename(최종), 원본파일: path.relative(밖, 원본).split(path.sep).join('/'), source: c.source,
      });
      if (!조용히) console.log(`  받음  ${path.basename(최종)}  (${c.license}${c.license_version ? ' ' + c.license_version : ''}, ${durationSec ?? '?'}초)`);
    } catch (e) {
      try { 치우기(); } catch { /* 치우기 실패는 까닭에 덧붙이지 않는다 */ }
      실패.push({ id: c.id, 까닭: e.message });
      if (!조용히) console.warn(`  실패  ${c.id}: ${e.message}`);
    }
  }
  if (받은것.length) 라이선스장부쓰기(밖, 받은것);
  return { query: q, 폴더: 밖, 받은것, 실패 };
}

// ─────────────────────────────── EarShot

export function earshot환경(earshot홈) {
  const env = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' };
  if (earshot홈) env.EARSHOT_HOME = earshot홈;
  else if (!env.EARSHOT_HOME && fs.existsSync(기본EARSHOT홈)) env.EARSHOT_HOME = 기본EARSHOT홈;
  return env;
}

/** earshot rank 출력(JSON 우선, 안 되면 글)을 [{순위, path, name, z, verdict, cosine}]로 바꾼다. */
export function earshot결과읽기(stdout) {
  const 글 = String(stdout || '').trim();
  const 시작 = 글.indexOf('{');
  if (시작 >= 0) {
    try {
      const j = JSON.parse(글.slice(시작));
      const rs = Array.isArray(j?.results) ? j.results : [];
      return rs.map((x, i) => ({
        순위: i + 1, path: x.path ?? x.file ?? x.name, name: x.name ?? path.basename(String(x.path ?? '')),
        z: Number(x.z ?? x.score ?? NaN), verdict: x.verdict ?? '', cosine: Number(x.cosine ?? NaN),
        soundsLike: x.sounds_most_like ?? '', nearSilent: !!x.near_silent,
      }));
    } catch { /* 글로 읽는다 */ }
  }
  const 줄들 = [];
  for (const 줄 of 글.split(/\r?\n/)) {
    const m = 줄.match(/^\s*(\d+)\.\s+z\s+(\S+)\s+(\S+)\s+cos\s+([-\d.]+)\s+(.+?)(?:\s+\(sounds most like ([^)]*)\))?(\s+NEAR-SILENT)?\s*$/);
    if (m) 줄들.push({ 순위: Number(m[1]), path: m[5], name: path.basename(m[5]), z: Number(String(m[2]).replace('+', '')), verdict: m[3], cosine: Number(m[4]), soundsLike: m[6] ?? '', nearSilent: !!m[7] });
  }
  return 줄들;
}

export class EarShot없음 extends Error {}

/** 폴더 바로 아래의 소리 파일만 고른다(_원본 같은 하위 폴더는 earshot이 다시 훑지 않게 뺀다). */
export function 폴더소리파일(폴더) {
  return fs.readdirSync(폴더, { withFileTypes: true })
    .filter((x) => x.isFile() && 오디오확장자.has(path.extname(x.name).toLowerCase()))
    .map((x) => path.join(폴더, x.name));
}

export function earshot순위(설명, 대상들, { 상위 = 3, earshot홈, spawnImpl = spawnSync } = {}) {
  const 목록 = Array.isArray(대상들) ? 대상들 : [대상들];
  const args = ['rank', 설명, ...목록, '--json'];
  if (상위) args.push('--top', String(상위));
  const r = spawnImpl('earshot', args, { encoding: 'utf8', windowsHide: true, env: earshot환경(earshot홈), maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  if (r.error?.code === 'ENOENT') throw new EarShot없음('earshot 명령을 찾지 못했습니다. `uv tool install`로 깔고 `earshot doctor`로 확인하세요(docs/현장노트/AI_CLI.md 참고).');
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`earshot rank 실패(종료 ${r.status}): ${String(r.stderr || '').trim().split('\n').slice(-3).join(' / ')}`);
  return earshot결과읽기(r.stdout).slice(0, 상위 || undefined);
}

// ─────────────────────────────── 일괄

/** 큐 시트에서 수집할 항목을 뽑는다. 네온설계의 events 꼴과 단순 items 꼴을 다 받는다. */
export function 큐항목들(큐) {
  const 줄 = Array.isArray(큐) ? 큐 : 큐?.events ?? 큐?.items ?? 큐?.cues ?? [];
  return 줄.map((e, i) => {
    const durSec = Number(e.durSec ?? e.길이);
    const 길이기준 = Number.isFinite(durSec) && durSec > 0 ? Math.min(30, Math.max(3, Math.ceil(durSec * 2 + 1))) : 10;
    return {
      id: String(e.id ?? `cue${String(i + 1).padStart(2, '0')}`),
      query: String(e.query ?? e.검색어 ?? '').trim(),
      description: String(e.earshotDesc ?? e.description ?? e.query ?? '').trim(),
      maxSec: Number(e.maxSec) > 0 ? Number(e.maxSec) : 길이기준,
    };
  }).filter((x) => x.query);
}

export async function 일괄(큐파일, { 밖, 후보수 = 4, earshot = false, by허용 = false, cc0전용 = false, earshot홈, fetchImpl, 받기Impl = 받기, 순위Impl = earshot순위 } = {}) {
  const 큐 = JSON.parse(fs.readFileSync(큐파일, 'utf8').replace(/^\uFEFF/, ''));
  const 항목 = 큐항목들(큐);
  if (!항목.length) throw new Error('큐 시트에 query가 있는 항목이 없습니다.');
  fs.mkdirSync(밖, { recursive: true });
  const matches = [];
  let earshot꺼짐 = !earshot;
  for (const it of 항목) {
    const 폴더 = path.join(밖, 안전이름(it.id, 40));
    console.log(`▶ ${it.id}  「${it.query}」 (최대 ${it.maxSec}초)`);
    const 줄 = { id: it.id, query: it.query, description: it.description, 폴더: path.relative(밖, 폴더).split(path.sep).join('/'), file: null, 선별: null, 후보: [] };
    try {
      const r = await 받기Impl(it.query, { 밖: 폴더, 개수: 후보수, 최대초: it.maxSec, by허용, cc0전용, fetchImpl });
      줄.후보 = r.받은것.map((x) => ({ file: x.file, license: x.license, durationSec: x.durationSec, id: x.id }));
      if (!r.받은것.length) { 줄.까닭 = '상업 안전 라이선스 후보 없음 — 검색어를 바꾸거나 --by허용을 검토'; matches.push(줄); continue; }
      let 고른 = r.받은것[0];
      줄.선별 = 'openverse순';
      if (!earshot꺼짐 && it.description) {
        try {
          const 순위 = 순위Impl(it.description, r.받은것.map((x) => path.join(폴더, x.file)), { 상위: 후보수, earshot홈 });
          줄.earshot = 순위.map((x) => ({ 순위: x.순위, name: x.name, z: x.z, verdict: x.verdict, cosine: x.cosine }));
          const 일등 = 순위.find((x) => !x.nearSilent) ?? 순위[0];
          const 맞은것 = 일등 && r.받은것.find((x) => x.file === 일등.name || x.file === path.basename(String(일등.path)));
          if (맞은것) { 고른 = 맞은것; 줄.선별 = 'earshot'; 줄.z = 일등.z; 줄.verdict = 일등.verdict; }
        } catch (e) {
          if (e instanceof EarShot없음) { earshot꺼짐 = true; console.warn(`  ${e.message} → 나머지는 Openverse 순서로 고릅니다.`); }
          else console.warn(`  EarShot 선별 실패: ${e.message} → Openverse 1순위로 둡니다.`);
        }
      }
      // CC0 증빙(license_url · licenseProof · foreign_landing_url · verifiedAt · sha256)은 라이선스.json 줄에서 실어 보낸다 —
      // 빠지면 「일괄 --cc0전용」으로 받은 정상 CC0 음원도 리모션변환 검증에서 걸렸다(12-07 R2 P1)
      let 장부줄 = null;
      try { 장부줄 = 라이선스장부읽기(폴더).find((x) => x && x.file === 고른.file && String(x.id) === String(고른.id)) || null; } catch { 장부줄 = null; }
      const 증빙 = { ...고른, ...(장부줄 || {}) };
      Object.assign(줄, {
        file: path.relative(밖, path.join(폴더, 고른.file)).split(path.sep).join('/'),
        파일절대경로: path.resolve(폴더, 고른.file),
        license: 증빙.license, license_version: 증빙.license_version, creator: 증빙.creator, title: 증빙.title,
        attribution: 증빙.attribution, durationSec: 증빙.durationSec,
        license_url: 증빙.license_url ?? '', licenseProof: 증빙.licenseProof ?? '', foreign_landing_url: 증빙.foreign_landing_url ?? '',
        verifiedAt: 증빙.verifiedAt ?? '', sha256: 증빙.sha256 ?? '',
      });
      console.log(`  ✔ ${줄.file}  (${줄.선별}${줄.z != null ? `, z ${줄.z}` : ''})`);
    } catch (e) {
      줄.까닭 = e.message;
      console.warn(`  ✖ ${it.id}: ${e.message}`);
    }
    matches.push(줄);
  }
  const 결과 = { 만든때: new Date().toISOString(), 큐: path.resolve(큐파일), 폴더: path.resolve(밖), earshot: earshot && !earshot꺼짐, matches };
  fs.writeFileSync(path.join(밖, '매칭결과.json'), JSON.stringify(결과, null, 2) + '\n', 'utf8');
  return 결과;
}

// ─────────────────────────────── CLI

export function 인자읽기(argv) {
  const 위치 = [];
  const 옵션 = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split(/=(.*)/s);
      if (v !== undefined) 옵션[k] = v;
      else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) 옵션[k] = argv[++i];
      else 옵션[k] = true;
    } else if (a === '-h') 옵션.help = true;
    else 위치.push(a);
  }
  return { 위치, 옵션 };
}

const 숫자 = (v, 기본) => (v === undefined || v === true ? 기본 : Number.isFinite(Number(v)) ? Number(v) : 기본);
const 켜짐 = (v, 기본) => (v === undefined ? 기본 : v === true ? true : !/^(0|false|no|끔|아니오)$/i.test(String(v)));

const 도움말 = `Openverse 무료 SFX 수집기 (상업 사용 안전 라이선스만)

쓰는 법
  node tools/sfx_오픈버스.mjs 검색 "<영문 키워드>" [--개수 10] [--최대초 10] [--라이선스 cc0,pdm] [--by허용] [--cc0전용] [--json]
  node tools/sfx_오픈버스.mjs 받기 "<영문 키워드>" --밖 <폴더> [--개수 5] [--최대초 10] [--by허용] [--cc0전용] [--wav변환 끔]
  node tools/sfx_오픈버스.mjs 고르기 --설명 "<장면 소리 설명>" --폴더 <폴더> [--상위 3] [--earshot홈 "D:\\data\\earshot"] [--json]
  node tools/sfx_오픈버스.mjs 일괄 --큐 <큐시트.json> --밖 <폴더> [--후보수 4] [--earshot] [--by허용] [--cc0전용]

라이선스
  기본은 cc0와 pdm만 받습니다. --by허용을 주면 저작자 표시(by)도 받고, 표시 문구는 라이선스.json의 attribution에 남습니다.
  NC(비상업)와 ND(변경금지)가 붙은 라이선스는 어떤 옵션으로도 받지 않습니다.
  --cc0전용은 pdm과 by를 모두 빼고 CC0 증서(publicdomain/zero)인 것만 받습니다. 소리 사전(tools/sfx_사전.mjs)의 기본입니다.
  라이선스.json에는 원 출처 주소, 확인 시각(verifiedAt), 라이선스 문구(licenseProof), WAV의 sha256이 함께 남습니다.

결과
  받기    <폴더>/*.wav (48kHz 스테레오 PCM), <폴더>/_원본/, <폴더>/라이선스.json
  일괄    <폴더>/<큐 id>/… 와 <폴더>/매칭결과.json (sfx_네온설계.mjs 믹스스크립트의 --매칭 입력)

종료 코드  0 정상 · 1 오류 · 2 인자 잘못 · 3 earshot 없음
`;

async function main(argv) {
  const { 위치, 옵션 } = 인자읽기(argv);
  const 명령 = 위치[0];
  if (!명령 || 옵션.help || 옵션.도움말 || 명령 === 'help' || 명령 === '도움말') { console.log(도움말); return 0; }
  const by허용 = !!옵션.by허용;
  const cc0전용 = !!옵션.cc0전용;

  if (명령 === '검색') {
    const q = 위치[1];
    if (!q) { console.error('검색어를 주세요: 검색 "<영문 키워드>"'); return 2; }
    const r = await 검색(q, { 개수: 숫자(옵션.개수, 10), 최대초: 숫자(옵션.최대초, 10), 라이선스: 옵션.라이선스, by허용, cc0전용 });
    if (옵션.json) { console.log(JSON.stringify(r, null, 2)); return 0; }
    console.log(`「${q}」 후보 ${r.후보.length}개 (허용 라이선스: ${허용라이선스목록({ 라이선스: 옵션.라이선스, by허용, cc0전용 }).join(', ')}, 걸러낸 것 ${r.제외.length}개${r.분류없이 ? ', 효과음 분류가 비어 분류 없이 찾음' : ''})`);
    r.후보.forEach((c, i) => console.log(`${String(i + 1).padStart(2)}. [${c.license}] ${c.durationSec ?? '?'}초  ${c.title} — ${c.creator}\n    ${c.foreign_landing_url}`));
    return 0;
  }
  if (명령 === '받기') {
    const q = 위치[1];
    if (!q || !옵션.밖 || 옵션.밖 === true) { console.error('받기 "<영문 키워드>" --밖 <폴더> 꼴로 주세요.'); return 2; }
    const r = await 받기(q, { 밖: 옵션.밖, 개수: 숫자(옵션.개수, 5), 최대초: 숫자(옵션.최대초, 10), 라이선스: 옵션.라이선스, by허용, cc0전용, wav변환: 켜짐(옵션.wav변환, true) });
    console.log(`받은 파일 ${r.받은것.length}개, 실패 ${r.실패.length}개 → ${path.resolve(옵션.밖)}`);
    return r.받은것.length ? 0 : 1;
  }
  if (명령 === '고르기') {
    if (!옵션.설명 || !옵션.폴더 || 옵션.설명 === true || 옵션.폴더 === true) { console.error('고르기 --설명 "<소리 설명>" --폴더 <폴더> 꼴로 주세요.'); return 2; }
    if (!fs.existsSync(옵션.폴더)) { console.error(`폴더가 없습니다: ${옵션.폴더}`); return 2; }
    try {
      const 파일들 = 폴더소리파일(옵션.폴더);
      if (!파일들.length) { console.error(`폴더 바로 아래에 소리 파일이 없습니다: ${옵션.폴더}`); return 1; }
      const 순위 = earshot순위(옵션.설명, 파일들.length > 150 ? [옵션.폴더] : 파일들, { 상위: 숫자(옵션.상위, 3), earshot홈: typeof 옵션.earshot홈 === 'string' ? 옵션.earshot홈 : undefined });
      if (옵션.json) { console.log(JSON.stringify(순위, null, 2)); return 0; }
      if (!순위.length) { console.log('읽을 수 있는 소리 파일이 없거나 결과가 비었습니다.'); return 1; }
      console.log(`「${옵션.설명}」에 가장 가까운 소리`);
      for (const x of 순위) console.log(`${x.순위}. z ${Number.isFinite(x.z) ? x.z.toFixed(2) : '?'}  ${x.verdict}  cos ${Number.isFinite(x.cosine) ? x.cosine.toFixed(3) : '?'}  ${x.name}${x.nearSilent ? '  (거의 무음)' : ''}`);
      return 0;
    } catch (e) {
      console.error(e.message);
      return e instanceof EarShot없음 ? 3 : 1;
    }
  }
  if (명령 === '일괄') {
    if (!옵션.큐 || !옵션.밖 || 옵션.큐 === true || 옵션.밖 === true) { console.error('일괄 --큐 <큐시트.json> --밖 <폴더> 꼴로 주세요.'); return 2; }
    const r = await 일괄(옵션.큐, { 밖: 옵션.밖, 후보수: 숫자(옵션.후보수, 4), earshot: !!옵션.earshot, by허용, cc0전용, earshot홈: typeof 옵션.earshot홈 === 'string' ? 옵션.earshot홈 : undefined });
    const 성공 = r.matches.filter((m) => m.file).length;
    console.log(`매칭 ${성공}/${r.matches.length}건 → ${path.join(path.resolve(옵션.밖), '매칭결과.json')}`);
    return 성공 === r.matches.length ? 0 : 1;
  }
  console.error(`모르는 명령: ${명령}\n`);
  console.log(도움말);
  return 2;
}

const 직접실행 = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (직접실행) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { console.error(`오류: ${e.message}`); process.exitCode = 1; });
}
