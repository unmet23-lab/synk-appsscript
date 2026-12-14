// 운영 관리 API에는 정해진 집계 SELECT와 로그 집계만 보낸다. 응답 본문은 오류에 싣지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { managementTarget } from '../드라마시범집계.mjs';

const { 공용작업본 } = createRequire(import.meta.url)('./공용작업본.js');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));

export function tier4Reader({ env = process.env, root = ROOT } = {}) {
  let text = '';
  for (const base of new Set([path.resolve(root), 공용작업본(root)])) {
    try {
      text = fs.readFileSync(path.resolve(base, '..', 'SYNK-talk', '.env'), 'utf8');
      break;
    } catch (e) { if (e.code !== 'ENOENT') throw new Error('TIER4_CONFIG_UNREADABLE'); }
  }
  const { token, ref, live } = managementTarget(env, text);
  if (!live || !token) throw new Error('TIER4_LIVE_READER_UNAVAILABLE');
  const request = async (endpoint, init = {}) => {
    const res = await fetch('https://api.supabase.com/v1/projects/' + ref + endpoint, {
      ...init, redirect: 'error', signal: AbortSignal.timeout(30_000),
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    });
    if (!res.ok) throw new Error('TIER4_HTTP_' + res.status);
    return res.json();
  };
  return {
    async query(query) {
      const rows = await request('/database/query', { method: 'POST', body: JSON.stringify({ query, read_only: true }) });
      if (!Array.isArray(rows)) throw new Error('TIER4_QUERY_FAILED');
      return rows;
    },
    async logs(sql, from, to) {
      const params = new URLSearchParams({ sql, iso_timestamp_start: new Date(from).toISOString(), iso_timestamp_end: new Date(to).toISOString() });
      const data = await request('/analytics/endpoints/logs?' + params);
      if (data.error || !Array.isArray(data.result) || data.result.length !== 1) throw new Error('TIER4_LOGS_INCOMPLETE');
      return data.result[0];
    },
  };
}

export function failRead(e) {
  console.error(/^TIER4_[A-Z0-9_]+$/.test(e?.message) ? e.message : 'TIER4_READ_FAILED');
  process.exitCode = 2;
}
