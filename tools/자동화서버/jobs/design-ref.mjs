import fs from 'node:fs';
import path from 'node:path';
import { 가리기, JSON읽기, 원자JSON, 원자복사, 서울날 } from '../lib/공통.mjs';
import { 분, 시간, 자격, 결과로, 노드, JSON풀기, 무겁게, 시한 } from './shared.mjs';

// ---------- 디자인 참고 ----------

const 디자인간격ms = 70 * 시간; // 3일에서 시작이 조금 늦어질 여유 2시간을 뺀다
const 디자인주기 = (c) => path.join(c.p.state, 'design-ref-cadence.json');

/** 타이머는 매일 깨우고, 마지막 성공 뒤 3일이 지났을 때만 돈다. 달이 바뀌어도 간격이 그대로다(GB12). */
async function designRef(c) {
  const 시작 = c.now();
  const 지난 = JSON읽기(디자인주기(c), {}) || {};
  if (!c.force && Number.isFinite(지난.lastOkMs) && 지난.lastOkMs <= 시작 && 시작 - 지난.lastOkMs < 디자인간격ms) return { status: 'skipped', code: 'CADENCE_SKIP', detail: { lastOkDate: 지난.lastOkDate || null } };
  const sync = c.sync();
  const cred = 자격(c, 'workspace.json');
  const 오늘 = 서울날(c.now());
  return 무겁게(c, 8 * 분, async () => {
    const r = await 노드(c, c.p.repo, 'tools/수집/디자인참고.js', ['전부', '--보관함', path.join(c.p.data, 'design'), '--날짜', 오늘], {
      env: { PLAYWRIGHT_BROWSERS_PATH: '/opt/synk-auto/playwright', NODE_PATH: '/opt/synk-auto/cli/node_modules', SYNK_WORKSPACE_CREDENTIAL_FILE: cred, SYNK_DESIGN_REVIEWERS: 'none' }, timeoutMs: 시한(c, 28),
    });
    const a = 결과로(r, { exported: 디자인내보내기(c, 오늘), repo: sync.head || null, syncWarning: sync.warning || null });
    const 끝 = JSON풀기(String(r.out).trim().split(/\r?\n/).pop());
    // 도구는 워크스페이스에 못 올려도 0으로 끝난다. 성공으로 적지 않는다.
    if (a.status === 'ok' && /^못 올림/.test(끝?.올림 || '')) return { ...a, status: 'failed', code: 'UPLOAD_FAILED', error: 가리기(끝.올림, 200) };
    if (a.status === 'ok') 원자JSON(디자인주기(c), { lastOkDate: 오늘, lastOkMs: 시작 }, 0o660);
    return a;
  });
}

/** exports/design/<날짜>/에 내보낸다. PC는 두 겹까지만 읽으므로 shots/<이름>.jpg는 shot__<이름>.jpg로 편다 → 낸 수. */
export function 디자인내보내기(c, 날) {
  const src = path.join(c.p.data, 'design', 날), dest = path.join(c.p.exports, 'design', 날);
  let n = 0;
  for (const f of ['모음.json', '실측.json', '판.json']) if (원자복사(path.join(src, f), path.join(dest, f), 0o640)) n += 1;
  let shots = [];
  try { shots = fs.readdirSync(path.join(src, 'shots')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  for (const f of shots.filter((x) => /^[A-Za-z0-9가-힣_-][A-Za-z0-9가-힣_.-]{0,119}\.jpg$/.test(x))) if (원자복사(path.join(src, 'shots', f), path.join(dest, `shot__${f}`), 0o640)) n += 1;
  return n;
}

export { designRef };
