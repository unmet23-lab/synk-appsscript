'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { WORKSPACE_ORIGIN, workspaceScopeOf, workspaceAppPartition } = require('./workspace-app.cjs');

const DAY = 86400000;
const MAX_RESPONSE = 32768;
const CHANNELS = new Set(['인스타그램','유튜브','틱톡','스레드','페이스북','X','링크드인','블로그','구글','네이버','빙','다음','그 밖의 검색','ChatGPT','퍼플렉시티','Gemini','Copilot','Claude','그록','뉴스레터','지인 추천','공유 링크','직접 입력','다른 사이트','기타','경로 미확인']);
const count = n => Number.isSafeInteger(n) && n >= 0;
const dateOnly = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const kstDate = ms => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);

function googleAiReport(directory) {
  if (!directory) return null;
  try {
    const file = path.join(directory, 'google-ai-search.json');
    if (fs.statSync(file).size > 2048) return null;
    const { 속성, 시작, 끝, 노출, 확인일 } = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    if (속성 !== 'https://synk.im/' || ![시작, 끝, 확인일].every(dateOnly) || 시작 > 끝 || 끝 > 확인일 || !count(노출)) return null;
    return { 시작, 끝, 노출, 확인일 };
  } catch { return null; }
}

// 공개 가능한 고정 채널명과 숫자만 뷰로 넘긴다. 누락·오류·미확인은 접수 0건과 구분한다.
function normalizedFunnel(data, start, end) {
  if (data?.상태 !== '됨' || data.시작 !== start || data.끝 !== end || data.기준 !== '접수일' ||
      typeof data.확인시각 !== 'string' || !Number.isFinite(Date.parse(data.확인시각)) ||
      !Array.isArray(data.채널별) || data.채널별.length > CHANNELS.size) throw Error('INVALID_FUNNEL');
  if (!['됨','미연결','못 읽음'].includes(data.양식상태) || typeof data.직접접수연결 !== 'boolean' ||
      data.직접접수보관일 !== 90 || !['전체','일부'].includes(data.집계범위) ||
      !['전체','일부','범위 밖','미연결'].includes(data.직접접수기간) || !dateOnly(data.직접접수보존경계일) ||
      typeof data.일부원천 !== 'boolean' || (data.양식수집시각 !== null && (typeof data.양식수집시각 !== 'string' ||
      !Number.isFinite(Date.parse(data.양식수집시각))))) throw Error('INVALID_COVERAGE');
  if (Object.hasOwn(data, '용도확인대기') && !count(data.용도확인대기)) throw Error('INVALID_PENDING');
  const seen = new Set();
  const rows = data.채널별.map(row => {
    if (!CHANNELS.has(row?.채널) || seen.has(row.채널) || !count(row.문의)) throw Error('INVALID_CHANNEL');
    seen.add(row.채널);
    const result = { 채널: row.채널, 문의: row.문의 };
    for (const stage of ['상담', '계약']) {
      const value = row[stage], unknown = row[stage + '미확인'];
      if (!count(unknown) || unknown > row.문의 || (value !== null && (!count(value) || value + unknown > row.문의)) ||
          (value === null && unknown !== row.문의)) throw Error('INVALID_STAGE');
      result[stage] = value;
      result[stage + '미확인'] = unknown;
    }
    return result;
  });
  return { 상태: '됨', 시작: start, 끝: end, 기준: '접수일', 확인시각: new Date(data.확인시각).toISOString(), 채널별: rows,
    ...(Object.hasOwn(data, '용도확인대기') ? { 용도확인대기: data.용도확인대기 } : {}),
    양식상태: data.양식상태, 양식수집시각: data.양식수집시각 && new Date(data.양식수집시각).toISOString(),
    직접접수연결: data.직접접수연결, 직접접수보관일: 90, 직접접수기간: data.직접접수기간,
    직접접수보존경계일: data.직접접수보존경계일, 집계범위: data.집계범위, 일부원천: data.일부원천 };
}

async function readFunnel(session, now, accountId) {
  const start = kstDate(now - 29 * DAY), end = kstDate(now);
  try {
    const url = new URL('/api/website-inquiries/funnel', WORKSPACE_ORIGIN);
    url.search = new URLSearchParams({ start, end }).toString();
    const response = await session.fetch(url.href, { method: 'GET', credentials: 'include', redirect: 'error',
      cache: 'no-store', signal: AbortSignal.timeout(5500), headers: { Accept: 'application/json', 'X-SYNK-Expected-Account': accountId } });
    if (response.status === 401 || response.status === 403) return { 상태: '권한 필요' };
    if ([404, 501].includes(response.status)) return { 상태: '미연결' };
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw Error('UNAVAILABLE');
    const reader = response.body.getReader(), chunks = [];
    let bytes = 0;
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      bytes += next.value.byteLength;
      if (bytes > MAX_RESPONSE) { await reader.cancel(); throw Error('TOO_LARGE'); }
      chunks.push(Buffer.from(next.value));
    }
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (data?.상태 === '미연결' || data?.상태 === '못 읽음') return { 상태: data.상태 };
    return normalizedFunnel(data, start, end);
  } catch { return { 상태: '못 읽음' }; }
}

async function siteVisitsWithOutcomes({ visits, getAccount, session, now = Date.now }) {
  const startState = getAccount(), owner = workspaceScopeOf(startState);
  const original = visits.snapshot(startState?.account);
  if (!original.ok || !original.available) return original;
  if (!owner) return { ok: true, available: false };
  const sameLogin = () => {
    const state = getAccount();
    return workspaceScopeOf(state) === owner && state.sessionGeneration === startState.sessionGeneration;
  };
  let outcome;
  try {
    const workspaceSession = session.fromPartition(workspaceAppPartition(owner));
    outcome = await readFunnel(workspaceSession, now(), startState.account.synk_user_id);
  } catch { outcome = { 상태: '못 읽음' }; }
  if (!sameLogin()) return { ok: true, available: false };
  const live = visits.snapshot(getAccount()?.account);
  if (!live.ok || !live.available) return live;
  const google = googleAiReport(visits.file && path.dirname(visits.file));
  const search = { ...live.summary.검색 };
  if (google) search.구글AI = google;
  return { ...live, summary: { ...live.summary, 검색: search, 영업: outcome } };
}

module.exports = { siteVisitsWithOutcomes, normalizedFunnel, googleAiReport };
