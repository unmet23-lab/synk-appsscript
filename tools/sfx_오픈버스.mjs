#!/usr/bin/env node
// Openverse 무료 SFX 수집기 — 상업 사용이 안전한 효과음만 찾아 받고, WAV로 맞추고, EarShot으로 고른다.
// 외부 npm 패키지 없이 Node 내장 fetch · fs · child_process만 쓴다.
//
//   node tools/sfx_오픈버스.mjs 검색 "door slam" --개수 10 --최대초 5
//   node tools/sfx_오픈버스.mjs 받기 "door slam" --밖 .tmp/sfx/문 --개수 5
//   node tools/sfx_오픈버스.mjs 고르기 --설명 "heavy wooden door slam" --폴더 .tmp/sfx/문
//   node tools/sfx_오픈버스.mjs 일괄 --큐 큐시트.json --밖 .tmp/sfx/편 --earshot

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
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

/** 이번 수집에서 받아 줄 라이선스 목록. 금지 라이선스는 요청에 섞여 와도 뺀다. */
export function 허용라이선스목록({ 라이선스, by허용 = false } = {}) {
  let 목록 = (라이선스 ? String(라이선스).split(',') : 기본라이선스).map(라이선스정규화).filter(Boolean);
  if (by허용 && !목록.includes('by')) 목록.push('by');
  if (!by허용) 목록 = 목록.filter((x) => x !== 'by');
  목록 = 목록.filter((x) => !금지라이선스인가(x));
  return [...new Set(목록)];
}

/** 한 결과가 상업적으로 써도 되는지 최종 판정. */
export function 라이선스통과(item, opts = {}) {
  const lic = 라이선스정규화(item?.license);
  if (!lic || 금지라이선스인가(lic)) return false;
  if (item?.license_url && /\/(by-nc|by-nd|by-nc-sa|by-nc-nd)\//i.test(item.license_url)) return false;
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
export function 후보거르기(results, { 최대초 = 10, 최소초 = 0, 라이선스, by허용 = false, query = '' } = {}) {
  const 통과 = [];
  const 제외 = [];
  for (const item of results || []) {
    const durationSec = 길이초(item);
    if (!item?.url) { 제외.push({ id: item?.id, 까닭: '내려받을 주소 없음' }); continue; }
    if (!라이선스통과(item, { 라이선스, by허용 })) { 제외.push({ id: item.id, 까닭: `라이선스 ${item.license ?? '?'}` }); continue; }
    if (durationSec != null && 최대초 > 0 && durationSec > 최대초) { 제외.push({ id: item.id, 까닭: `길이 ${durationSec}초 > ${최대초}초` }); continue; }
    if (durationSec != null && durationSec < 최소초) { 제외.push({ id: item.id, 까닭: `길이 ${durationSec}초 < ${최소초}초` }); continue; }
    통과.push({
      id: String(item.id),
      title: item.title ?? '',
      creator: item.creator ?? '',
      license: 라이선스정규화(item.license),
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

export function 검색주소(q, { 라이선스, by허용 = false, page_size = 20, page = 1, 분류 = 'sound_effect' } = {}) {
  const u = new URL(API);
  u.searchParams.set('q', q);
  u.searchParams.set('license', 허용라이선스목록({ 라이선스, by허용 }).join(','));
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
export async function 검색(q, { 개수 = 10, 최대초 = 10, 라이선스, by허용 = false, fetchImpl, 분류 = 'sound_effect' } = {}) {
  if (!q || !String(q).trim()) throw new Error('검색어가 비었습니다.');
  const r = await 검색한분류(q, { 개수, 최대초, 라이선스, by허용, fetchImpl, 분류 });
  if (r.후보.length || !분류 || r.결과수 > 0) return r;
  const 다시 = await 검색한분류(q, { 개수, 최대초, 라이선스, by허용, fetchImpl, 분류: '' });
  return { ...다시, 분류없이: true };
}

async function 검색한분류(q, { 개수, 최대초, 라이선스, by허용, fetchImpl, 분류 }) {
  const 모음 = [];
  const 제외모음 = [];
  const 본id = new Set();
  let 결과수 = 0;
  for (let page = 1; page <= 3 && 모음.length < 개수; page++) {
    const data = await 받아오기(검색주소(q, { 라이선스, by허용, page_size: 20, page, 분류 }), { fetchImpl });
    if (page === 1) 결과수 = Number(data?.result_count) || (data?.results?.length ?? 0);
    const { 통과, 제외 } = 후보거르기(data?.results, { 최대초, 라이선스, by허용, query: q });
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

export function WAV변환명령(원본, 대상) {
  return ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-i', 원본, '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le', 대상];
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

export async function 받기(q, { 밖, 개수 = 5, 최대초 = 10, 라이선스, by허용 = false, wav변환 = true, fetchImpl, 조용히 = false } = {}) {
  if (!밖) throw new Error('--밖 <폴더>가 필요합니다.');
  fs.mkdirSync(밖, { recursive: true });
  const 원본폴더 = wav변환 ? path.join(밖, '_원본') : 밖;
  fs.mkdirSync(원본폴더, { recursive: true });
  if (wav변환 && !ffmpeg있나()) throw new Error('ffmpeg를 찾지 못했습니다. PATH를 확인하거나 --wav변환 끔으로 원본만 받으세요.');

  const { 후보 } = await 검색(q, { 개수: 개수 * 2, 최대초, 라이선스, by허용, fetchImpl });
  const 받은것 = [];
  const 실패 = [];
  for (const c of 후보) {
    if (받은것.length >= 개수) break;
    const 바탕 = `ov_${안전이름(c.id, 8)}_${안전이름(String(c.title || '').replace(/.(mp3|wav|aiff?|flac|ogg|oga|m4a|aac|opus|webm)$/i, ''), 32)}`;
    const 원본 = path.join(원본폴더, 바탕 + 확장자추정(c));
    try {
      if (!fs.existsSync(원본) || fs.statSync(원본).size === 0) {
        const buf = await 받아오기(c.url, { fetchImpl, 응답형: 'buffer' });
        if (!buf?.length) throw new Error('빈 파일');
        fs.writeFileSync(원본, buf);
      }
      let 최종 = 원본;
      if (wav변환) {
        최종 = path.join(밖, `${바탕}.wav`);
        const r = spawnSync('ffmpeg', WAV변환명령(원본, 최종), { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
        if (r.error || r.status !== 0) throw new Error(`ffmpeg 변환 실패: ${(r.stderr || r.error?.message || '').trim().split('\n').pop()}`);
      }
      const 잰길이 = 파일길이초(최종);
      const durationSec = 잰길이 ?? c.durationSec;
      if (최대초 > 0 && durationSec != null && durationSec > 최대초 + 0.05) {
        if (wav변환) fs.rmSync(최종, { force: true });
        실패.push({ id: c.id, 까닭: `받고 재 보니 ${durationSec}초 > ${최대초}초` });
        continue;
      }
      받은것.push({
        id: c.id, title: c.title, creator: c.creator, license: c.license, license_version: c.license_version,
        license_url: c.license_url, foreign_landing_url: c.foreign_landing_url, attribution: c.attribution,
        durationSec, query: q, downloadedAt: new Date().toISOString(),
        file: path.basename(최종), 원본파일: path.relative(밖, 원본).split(path.sep).join('/'), source: c.source,
      });
      if (!조용히) console.log(`  받음  ${path.basename(최종)}  (${c.license}${c.license_version ? ' ' + c.license_version : ''}, ${durationSec ?? '?'}초)`);
    } catch (e) {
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

export async function 일괄(큐파일, { 밖, 후보수 = 4, earshot = false, by허용 = false, earshot홈, fetchImpl, 받기Impl = 받기, 순위Impl = earshot순위 } = {}) {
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
      const r = await 받기Impl(it.query, { 밖: 폴더, 개수: 후보수, 최대초: it.maxSec, by허용, fetchImpl });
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
      Object.assign(줄, {
        file: path.relative(밖, path.join(폴더, 고른.file)).split(path.sep).join('/'),
        파일절대경로: path.resolve(폴더, 고른.file),
        license: 고른.license, license_version: 고른.license_version, creator: 고른.creator, title: 고른.title,
        attribution: 고른.attribution, foreign_landing_url: 고른.foreign_landing_url, durationSec: 고른.durationSec,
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
  node tools/sfx_오픈버스.mjs 검색 "<영문 키워드>" [--개수 10] [--최대초 10] [--라이선스 cc0,pdm] [--by허용] [--json]
  node tools/sfx_오픈버스.mjs 받기 "<영문 키워드>" --밖 <폴더> [--개수 5] [--최대초 10] [--by허용] [--wav변환 끔]
  node tools/sfx_오픈버스.mjs 고르기 --설명 "<장면 소리 설명>" --폴더 <폴더> [--상위 3] [--earshot홈 "D:\\data\\earshot"] [--json]
  node tools/sfx_오픈버스.mjs 일괄 --큐 <큐시트.json> --밖 <폴더> [--후보수 4] [--earshot] [--by허용]

라이선스
  기본은 cc0와 pdm만 받습니다. --by허용을 주면 저작자 표시(by)도 받고, 표시 문구는 라이선스.json의 attribution에 남습니다.
  NC(비상업)와 ND(변경금지)가 붙은 라이선스는 어떤 옵션으로도 받지 않습니다.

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

  if (명령 === '검색') {
    const q = 위치[1];
    if (!q) { console.error('검색어를 주세요: 검색 "<영문 키워드>"'); return 2; }
    const r = await 검색(q, { 개수: 숫자(옵션.개수, 10), 최대초: 숫자(옵션.최대초, 10), 라이선스: 옵션.라이선스, by허용 });
    if (옵션.json) { console.log(JSON.stringify(r, null, 2)); return 0; }
    console.log(`「${q}」 후보 ${r.후보.length}개 (허용 라이선스: ${허용라이선스목록({ 라이선스: 옵션.라이선스, by허용 }).join(', ')}, 걸러낸 것 ${r.제외.length}개${r.분류없이 ? ', 효과음 분류가 비어 분류 없이 찾음' : ''})`);
    r.후보.forEach((c, i) => console.log(`${String(i + 1).padStart(2)}. [${c.license}] ${c.durationSec ?? '?'}초  ${c.title} — ${c.creator}\n    ${c.foreign_landing_url}`));
    return 0;
  }
  if (명령 === '받기') {
    const q = 위치[1];
    if (!q || !옵션.밖 || 옵션.밖 === true) { console.error('받기 "<영문 키워드>" --밖 <폴더> 꼴로 주세요.'); return 2; }
    const r = await 받기(q, { 밖: 옵션.밖, 개수: 숫자(옵션.개수, 5), 최대초: 숫자(옵션.최대초, 10), 라이선스: 옵션.라이선스, by허용, wav변환: 켜짐(옵션.wav변환, true) });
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
    const r = await 일괄(옵션.큐, { 밖: 옵션.밖, 후보수: 숫자(옵션.후보수, 4), earshot: !!옵션.earshot, by허용, earshot홈: typeof 옵션.earshot홈 === 'string' ? 옵션.earshot홈 : undefined });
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
