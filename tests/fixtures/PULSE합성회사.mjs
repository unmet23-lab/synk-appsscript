// PULSE 합성 회사 서버 — 컷표 연결 도구 시험이 함께 쓰는 틀(2026-12-19). 실제 회사 서버 코드(createCompanyApp)를 빈 임시 폴더로 띄운다.
// 사람 이름 · 메일은 모두 가짜이고, 운영 서버 · 운영 자격은 읽지 않는다. 직원 동작은 도구가 쓰는 ws 꼴(작업실예약.js Workspace)로도 부를 수 있다.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { pathToFileURL } from 'node:url';

const 뿌리 = process.env.SYNK_TEST_ROOT || resolve(import.meta.dirname, '..', '..');
export const 회사 = join(뿌리, 'docs', '마케팅', '온라인마케팅지도', 'engagement', 'company');
const 부르기 = (파일) => import(pathToFileURL(join(회사, 파일)).href);

// 색이 다르면 지문도 다른 작은 PNG(4×4). 같은 색이면 늘 같은 바이트다.
export function 그림(색 = 0) {
  const 줄들 = Buffer.alloc(4 * (1 + 12));
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) 줄들.set([색 & 255, (색 >> 8) & 255, (색 >> 16) & 255], y * 13 + 1 + x * 3);
  const 덩이 = (이름, 속) => { const 몸 = Buffer.concat([Buffer.from(이름), 속]), 앞 = Buffer.alloc(4), 뒤 = Buffer.alloc(4); 앞.writeUInt32BE(속.length); 뒤.writeUInt32BE(crc32(몸) >>> 0); return Buffer.concat([앞, 몸, 뒤]); };
  const 머리 = Buffer.alloc(13); 머리.writeUInt32BE(4, 0); 머리.writeUInt32BE(4, 4); 머리.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), 덩이('IHDR', 머리), 덩이('IDAT', deflateSync(줄들)), 덩이('IEND', Buffer.alloc(0))]);
}

export const 의뢰답 = Object.freeze({ name: '합성 탄산수', kind: 'food', channels: ['shorts'], package: 's15', audience: '운동 끝나고 목마른 20대', oneThing: '한 병에 기포가 두 번 터진다', action: 'buy', screenText: '두 번 톡.', avoid: [], win: 'story', refs: [], models: [], modelChoice: 'ask', date: '', dateFree: true, approver: 'one', contactName: '김합성', company: '합성 음료', email: 'buyer@pulse-synthetic.test', phone: '', consent: true, rights: true, slots: {} });

export async function 합성회사(t) {
  const { createCompanyApp } = await 부르기('server.mjs'), { recordWorkspaceOwner } = await 부르기('workspace-owner.mjs');
  const 폴더 = await mkdtemp(join(tmpdir(), 'synk-pulse-cutsheet-'));
  // 서버가 아는 제 주소와 실제 주소가 같아야 명령으로 부른 도구의 저장이 출처 검사를 지난다(운영과 같은 꼴)
  const 자리 = await new Promise((풀림, 막힘) => { const s = createServer().once('error', 막힘).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => 풀림(port)); }); });
  const app = createCompanyApp({ dataDir: join(폴더, 'server'), clientIntakeDir: join(폴더, 'inbox'), host: '127.0.0.1', port: 자리, origin: `http://127.0.0.1:${자리}`, allowTestHost: true, schedule: false, workNotificationsEnabled: false, webPushEnabled: false, synkIdentityConfig: null, synkCustomerIdentityConfig: null, pulseRequestFreeBytes: async () => 100 * 1024 ** 3 });
  app.server.keepAliveTimeout = 600000; // 시험은 도구가 도는 몇십 초 동안 쉰다 — 그사이 서버가 연결을 닫는 순간과 다음 요청이 겹치면 시험만 흔들린다
  const base = 'http://127.0.0.1:' + (await app.start()).port;
  const 대표 = app.store.createUser({ name: '대표', email: 'boss@pulse-synthetic.test', role: 'admin' });
  recordWorkspaceOwner(app.store, 대표, { at: new Date().toISOString(), setBy: 'test' });
  const 담당 = app.store.createUser({ name: '담당', email: 'member@pulse-synthetic.test', role: 'member' });
  const 표 = { 대표: app.store.mint('session', 대표.id, { csrfToken: 'boss-csrf' }, 120), 담당: app.store.mint('session', 담당.id, { csrfToken: 'member-csrf' }, 120) };
  const csrf = { 대표: 'boss-csrf', 담당: 'member-csrf' };
  t.after(async () => { await app.stop(); assert.equal(dirname(resolve(폴더)), resolve(tmpdir())); await rm(폴더, { recursive: true, force: true }); });
  // 도구가 받는 ws — 실패하면 status를 단 오류를 던지는 모양까지 작업실예약.js Workspace와 같다
  const ws = (누가 = '담당') => {
    const 오류 = (p, r, data) => Object.assign(new Error(`${p} 실패(${r.status}): ${data?.error || data?.message || ''}`), { status: r.status, data });
    const w = { base, origin: app.origin, fetch: (...a) => fetch(...a), headers: (더 = {}) => ({ cookie: 'synk_company_session=' + 표[누가], origin: app.origin, 'x-csrf-token': csrf[누가], ...더 }) };
    w.parse = async (r, p) => { const 글 = await r.text(); let data = {}; try { data = 글 ? JSON.parse(글) : {}; } catch { data = { error: 글.slice(0, 200) }; } if (!r.ok) throw 오류(p, r, data); return data; };
    w.get = async (p, { signal } = {}) => w.parse(await w.fetch(base + p, { headers: w.headers(), redirect: 'error', signal }), p);
    w.post = async (p, body, { signal } = {}) => w.parse(await w.fetch(base + p, { method: 'POST', headers: w.headers({ 'content-type': 'application/json' }), body: JSON.stringify(body), redirect: 'error', signal }), p);
    return w;
  };
  // 의뢰 하나: 접수 → 담당 정하기 → 확인 → (방향) 두 안을 보내고 손님이 첫 안을 고른다
  let 주문수 = 0;
  async function 주문({ 답 = {}, 방향 = '고름', 파일 = [] } = {}) {
    주문수++;
    const 손님쿠키 = new Map();
    const 손님 = async (p, { body, raw, csrf: c = '', headers = {} } = {}) => {
      const r = await fetch(base + p, { method: body === undefined && raw === undefined ? 'GET' : 'POST', headers: { ...(손님쿠키.size ? { Cookie: [...손님쿠키].map(([k, v]) => `${k}=${v}`).join('; ') } : {}), Origin: app.origin, ...(c ? { 'X-Pulse-CSRF': c } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
      for (const 줄 of r.headers.getSetCookie?.() || []) { const [쌍, ...나머지] = 줄.split(';'), [k, v] = 쌍.split('='); if (v && !/max-age=0/i.test(나머지.join(';'))) 손님쿠키.set(k, v); else 손님쿠키.delete(k); }
      let data = null; try { data = JSON.parse(await r.text()); } catch { /* 그림 같은 바이트 응답 */ }
      return { status: r.status, data };
    };
    const 초안 = (await 손님('/pulse/api/request/start', { body: {} })).data.draft;
    for (const f of 파일) { const r = await 손님('/pulse/api/request/media', { raw: f.속, csrf: 초안.csrf, headers: { 'Content-Type': f.형식 || 'image/png', 'X-File-Name': encodeURIComponent(f.이름), 'X-Request-Slot': f.칸 } }); assert.ok(r.status < 300, `손님 파일 ${f.이름}: ${r.status} ${JSON.stringify(r.data)}`); }
    const 보냄 = await 손님('/pulse/api/request/submit', { body: { answers: { ...의뢰답, ...답 } }, csrf: 초안.csrf });
    assert.equal(보냄.status, 201, JSON.stringify(보냄.data));
    const id = 보냄.data.projectId;
    app.store.put('clientProjects', id, { ...app.store.get('clientProjects', id), ownerId: 담당.id });
    const 길 = `/api/client-projects/${id}/studio`;
    const 읽기 = async (누가 = '대표') => (await ws(누가).get(길)).project;
    const 직원 = async (body, 누가 = '담당') => (await ws(누가).post(길, { revision: (await 읽기(누가)).revision, ...body })).project;
    const 방 = async () => (await 손님('/pulse/api/project')).data;
    const 손님동작 = async (body) => { const s = await 방(), r = await 손님('/pulse/api/studio', { body: { revision: s.project.revision, ...body }, csrf: s.csrf }); assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data; };
    const 올리기 = async (속, 이름) => { const w = ws(), r = await fetch(`${base}${길}/media`, { method: 'POST', headers: w.headers({ 'content-type': 'image/png', 'x-file-name': encodeURIComponent(이름), 'x-project-revision': String((await 읽기('담당')).revision) }), body: 속 }); const d = await r.json(); assert.equal(r.status, 201, JSON.stringify(d)); return d.asset.id; };
    // 대표 검수를 거쳐 손님에게 판을 보낸다 — 담당이 요청하고 대표가 승인한다(도구는 이 동작을 부르지 못한다)
    const 판보내기 = async (한줄 = '운동 끝 첫 모금', 더 = {}) => { const p = (await 직원({ action: 'draft_submit', oneLine: 한줄, note: '', ...더 })).studio.request.pendingRound; return (await 직원({ action: 'draft_release', pendingId: p.id }, '대표')).studio.request.rounds.at(-1); };
    const 번호 = (await 읽기()).studio.request.number;
    if (방향 !== '확인전') await 직원({ action: 'request_confirm' });
    if (방향 === '보냄' || 방향 === '고름') {
      const a = await 올리기(그림(11), '방향a.png'), b = await 올리기(그림(12), '방향b.png');
      const 날 = new Date(Date.now() + 9 * 3600000); 날.setUTCDate(날.getUTCDate() + 10);
      const 안 = (assetId, name) => ({ name, sentence: '기포가 두 번 터져요.', flow: [{ at: '0:00', text: '운동이 끝나고' }], why: '소리로 풀려요.', assetId, recommended: name === '두 번' });
      await 직원({ action: 'propose_direction', lead: '두 방향으로 나눴어요.', options: [안(a, '두 번'), 안(b, '톡')], modelId: 'M11', price: 290000, dueDate: 날.toISOString().slice(0, 10), revisions: 2 });
      if (방향 === '고름') await 손님동작({ action: 'answer_direction', optionId: (await 방()).project.studio.request.directionProposal.options[0].id });
    }
    return { id, 번호, 읽기, 직원, 방, 손님, 손님동작, 올리기, 판보내기, 쿠키: () => [...손님쿠키] };
  }
  return { app, base, 폴더, ws, 주문, 주문수: () => 주문수, 대표, 담당 };
}
