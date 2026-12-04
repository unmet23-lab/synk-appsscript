#!/usr/bin/env node
// 자동화 전용 서버 synk-auto-1을 보고 켜고 끈다(PC에서 돈다). tools/일꾼서버.js와 같은 GCE REST API와 호스트 키 고정을 쓴다.
// 방화벽은 만들거나 고치지 않는다. 기본 규칙 default-allow-ssh가 있는지 읽어 보기만 한다.
//   node tools/자동화서버/노드.mjs            지금 상태(아무것도 바꾸지 않는다)
//   node tools/자동화서버/노드.mjs --주소      켜져 있으면 IP 한 줄
//   node tools/자동화서버/노드.mjs --켜기 | --끄기
//   node tools/자동화서버/노드.mjs --키고정    서버가 구글에 알린 SSH 열쇠를 이 PC에 고정한다
//   node tools/자동화서버/노드.mjs --세우기    서버가 없을 때만 만든다(yuhobuilds 무료 크레딧 · 4코어 16GB 80GB)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const PROJECT = 'project-8e081299-8708-4cc1-9aa', ZONE = 'asia-northeast3-a', NAME = 'synk-auto-1', MACHINE = 'e2-standard-4', DISK_GB = 80, USER = 'synk';
export const KEY = path.join(os.homedir(), '.ssh', 'synk_auto');
// PC 받기 전용: 서버에서 exports/를 읽기만 하는 사용자와 열쇠. 관리(sudo) 열쇠 KEY와 나눈다(GC2).
export const PULL_USER = 'synk-auto-pull';
export const PULL_KEY = path.join(os.homedir(), '.ssh', 'synk_auto_pull');
export const KNOWN = path.join(os.homedir(), '.ssh', 'known_hosts_synk_auto');
export const ALIAS = 'synk-auto';
const BASE = `https://compute.googleapis.com/compute/v1/projects/${PROJECT}`;
const INSTANCE = `${BASE}/zones/${ZONE}/instances/${NAME}`;
const 잠깐 = (ms) => new Promise((r) => setTimeout(r, ms));

export async function 토큰({ file = path.join(os.homedir(), '.clasprc.json'), fetch = globalThis.fetch } = {}) {
  // 자격 파일의 원문이나 JSON 파싱 오류(본문 조각이 섞일 수 있다)를 내보내지 않고 고정 코드만 던진다(GA1).
  let 글;
  try { 글 = fs.readFileSync(file, 'utf8'); } catch { throw new Error('DEPLOY_AUTH_MISSING'); }
  let j;
  try { j = JSON.parse(글); } catch { throw new Error('DEPLOY_AUTH_INVALID'); }
  const t = (j && typeof j === 'object' && j.tokens && j.tokens.default) || j;
  const 글자 = (v) => typeof v === 'string' && v.length > 0;
  if (!t || typeof t !== 'object' || !글자(t.client_id) || !글자(t.client_secret) || !글자(t.refresh_token)) throw new Error('DEPLOY_AUTH_INVALID');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000), headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: t.client_id, client_secret: t.client_secret, refresh_token: t.refresh_token, grant_type: 'refresh_token' }),
  });
  const v = await r.json().catch(() => ({}));
  if (!v.access_token) throw new Error(`토큰 갱신 실패 ${r.status}(unmet23으로 npx clasp login)`);
  return v.access_token;
}

async function 부르기(tok, method, url, body, { fetch = globalThis.fetch, timeoutMs = 30_000 } = {}) {
  const r = await fetch(url, { method, redirect: 'error', signal: AbortSignal.timeout(timeoutMs), headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json', 'x-goog-user-project': PROJECT }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch { j = {}; }
  return { ok: r.ok, code: r.status, j };
}
const 꼭 = (r, 무엇) => { if (!r.ok) throw new Error(`${무엇} 실패 ${r.code}: ${String(r.j?.error?.message || '').slice(0, 200)}`); return r.j; };

/** 서버 하나 → 인스턴스 또는 null(404만 없음이다. 다른 오류는 던진다). */
export async function 서버(tok, o = {}) {
  const r = await 부르기(tok, 'GET', INSTANCE, null, o);
  if (r.code === 404) return null;
  return 꼭(r, '서버 조회');
}
const 주소꼴 = /^\d{1,3}(\.\d{1,3}){3}$/;
const 주소 = (s) => { const a = s?.networkInterfaces?.[0]?.accessConfigs?.[0]?.natIP; return 주소꼴.test(a || '') ? a : null; };

/** 기본 규칙이 SSH를 열어 두었나(읽기만). */
export async function 문확인(tok, o = {}) {
  const f = 꼭(await 부르기(tok, 'GET', `${BASE}/global/firewalls/default-allow-ssh`, null, o), '방화벽 조회');
  return !f.disabled && f.direction === 'INGRESS' && (f.allowed || []).some((a) => a.IPProtocol === 'tcp' && (a.ports || []).includes('22'));
}

/** 호스트 키를 인스턴스 id에 묶어 고정한다. 같은 서버의 열쇠가 바뀌었으면 던진다. → 고정했나 */
export async function 키고정(tok, s, { known = KNOWN, ...o } = {}) {
  const id = String(s.id || '');
  const r = await 부르기(tok, 'GET', `${INSTANCE}/getGuestAttributes?queryPath=hostkeys/`, null, o);
  const ed = (r.ok ? (r.j.queryValue?.items || []) : []).find((x) => x.key === 'ssh-ed25519');
  if (!ed || !/^\d{5,30}$/.test(id) || !/^[A-Za-z0-9+/=]{60,120}$/.test(String(ed.value).trim())) return false;
  const 줄 = `${ALIAS} ssh-ed25519 ${String(ed.value).trim()}\n`;
  const idFile = `${known}.id`;
  const 읽기 = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; return null; } };
  const 있던 = 읽기(known), 있던id = 읽기(idFile)?.trim() ?? null;
  if (있던 !== null && (있던id === null || 있던id === id)) {
    if (있던.trim() !== 줄.trim()) throw new Error(`서버(${id}) SSH 열쇠가 고정한 것과 다르다. 접속하지 않는다(${known})`);
    if (있던id === null) fs.writeFileSync(idFile, `${id}\n`);
    return true;
  }
  fs.mkdirSync(path.dirname(known), { recursive: true });
  fs.writeFileSync(known, 줄);
  fs.writeFileSync(idFile, `${id}\n`);
  return true;
}

/**
 * 켜져 있는 서버의 주소. 프로젝트 · 이름 · 고정한 인스턴스 id가 맞을 때만 준다.
 * expectedId(정본 id)를 주면 GCE 응답의 id와 고정 파일(<known>.id) 둘 다 그 값과 정확히 같아야 한다(GC4) — 부른 쪽이 .id를 먼저 읽고
 * 여기서 다시 읽는 사이에 파일이 바뀌어도(TOCTOU) 정본이 아닌 VM에 붙지 않는다.
 */
export async function currentAddress({ tok = null, known = KNOWN, expectedId = null, ...o } = {}) {
  const s = await 서버(tok || await 토큰(o), o);
  if (!s || s.status !== 'RUNNING' || s.name !== NAME) throw new Error('NODE_NOT_RUNNING');
  let id; try { id = fs.readFileSync(`${known}.id`, 'utf8').trim(); } catch { throw new Error('HOST_KEY_NOT_PINNED'); }
  if (String(s.id) !== id) throw new Error('NODE_MISMATCH');
  if (expectedId !== null && expectedId !== undefined && (String(s.id) !== String(expectedId) || id !== String(expectedId))) throw new Error('NODE_MISMATCH');
  const a = 주소(s);
  if (!a) throw new Error('ADDRESS_INVALID');
  return a;
}

function 붙는인자(user, address, key, known) {
  if (!주소꼴.test(String(address))) throw new Error('ADDRESS_INVALID');
  return ['-i', key, '-o', 'BatchMode=yes', '-o', 'IdentitiesOnly=yes', '-o', 'StrictHostKeyChecking=yes', '-o', `UserKnownHostsFile=${known.replaceAll('\\', '/')}`,
    '-o', `HostKeyAlias=${ALIAS}`, '-o', 'CheckHostIP=no', '-o', 'ConnectTimeout=15', '-o', 'ServerAliveInterval=20', `${user}@${address}`];
}

/** 관리용 ssh 인자(고정 호스트 키 · 전용 열쇠 · 비밀번호 묻지 않음). 뒤에 원격 명령 하나를 붙여 쓴다. */
export function sshArgs(address, { key = KEY, known = KNOWN } = {}) { return 붙는인자(USER, address, key, known); }

/** 받기용 ssh 인자. sudo가 없고 exports/만 읽는 사용자로 붙는다. */
export function pullSshArgs(address, { key = PULL_KEY, known = KNOWN } = {}) { return 붙는인자(PULL_USER, address, key, known); }

/** GCE 작업이 끝날 때까지 본다. 조회에 걸린 시간까지 넣어 지정 초를 넘기지 않는다(GD13). */
export async function 기다림(tok, op, 초 = 240, { fetch = globalThis.fetch, 시계 = Date.now, 잠 = 잠깐 } = {}) {
  const 끝 = 시계() + 초 * 1000;
  while (op?.selfLink && 시계() < 끝) {
    let r;
    try { r = 꼭(await 부르기(tok, 'GET', op.selfLink, null, { fetch, timeoutMs: Math.max(1, Math.min(30_000, Math.ceil(끝 - 시계()))) }), '작업 조회'); } catch (e) {
      if (시계() >= 끝) break;
      throw e;
    }
    if (r.status === 'DONE') { if (r.error) throw new Error(`작업 실패: ${JSON.stringify(r.error).slice(0, 300)}`); return; }
    await 잠(Math.max(0, Math.min(3000, 끝 - 시계())));
  }
  if (op?.selfLink) throw new Error('작업이 제한 시간 안에 끝나지 않았다');
}

/** 새 서버 몸(시험이 본다): 표준 비선점형, 4코어 16GB, 80GB, 이 서버 열쇠만. 서비스 계정을 붙이지 않는다. */
export function 서버몸(공개키) {
  return {
    name: NAME, machineType: `zones/${ZONE}/machineTypes/${MACHINE}`,
    disks: [{ boot: true, autoDelete: true, initializeParams: { sourceImage: 'projects/debian-cloud/global/images/family/debian-12', diskSizeGb: String(DISK_GB), diskType: `zones/${ZONE}/diskTypes/pd-balanced` } }],
    networkInterfaces: [{ network: 'global/networks/default', accessConfigs: [{ name: 'External NAT', type: 'ONE_TO_ONE_NAT' }] }],
    metadata: { items: [{ key: 'ssh-keys', value: `${USER}:${공개키}` }, { key: 'enable-guest-attributes', value: 'TRUE' }, { key: 'block-project-ssh-keys', value: 'TRUE' }] },
    scheduling: { provisioningModel: 'STANDARD', preemptible: false, automaticRestart: true, onHostMaintenance: 'MIGRATE' },
    labels: { role: 'auto', owner: 'synk' },
  };
}

async function 키기다림(tok) {
  for (let i = 0; i < 30; i += 1) { const s = await 서버(tok); if (s?.status === 'RUNNING' && await 키고정(tok, s)) return true; await 잠깐(5000); }
  return false;
}

async function main(argv) {
  const 아는 = ['--주소', '--켜기', '--끄기', '--키고정', '--세우기'];
  if (argv.length > 1 || argv.some((a) => !아는.includes(a))) { console.error('쓰는 법: node tools/자동화서버/노드.mjs [--주소 | --켜기 | --끄기 | --키고정 | --세우기]'); return 2; }
  const tok = await 토큰();
  const 명령 = argv[0];
  if (명령 === '--주소') { console.log(await currentAddress({ tok })); return 0; }
  let s = await 서버(tok);
  if (명령 === '--세우기') {
    if (s) console.log('서버가 이미 있다');
    else {
      if (!await 문확인(tok)) throw new Error('default-allow-ssh가 22번을 열어 두지 않았다(방화벽은 여기서 바꾸지 않는다)');
      if (!fs.existsSync(`${KEY}.pub`)) throw new Error(`공개키가 없다: ssh-keygen -t ed25519 -N "" -C synk-auto -f ${KEY}`);
      await 기다림(tok, 꼭(await 부르기(tok, 'POST', `${BASE}/zones/${ZONE}/instances`, 서버몸(fs.readFileSync(`${KEY}.pub`, 'utf8').trim())), '서버 만들기'), 300);
      console.log(await 키기다림(tok) ? '서버를 만들고 열쇠를 고정했다' : '서버를 만들었다. 열쇠는 아직 올라오지 않았다(--키고정)');
    }
  } else if (명령) {
    if (!s) throw new Error('서버가 없다(--세우기)');
    if (명령 === '--키고정') console.log(await 키고정(tok, s) ? '열쇠를 고정했다' : '서버가 열쇠를 아직 올리지 않았다');
    else {
      await 기다림(tok, 꼭(await 부르기(tok, 'POST', `${INSTANCE}/${명령 === '--켜기' ? 'start' : 'stop'}`, {}), 명령));
      if (명령 === '--켜기') await 키기다림(tok);
    }
  }
  s = await 서버(tok);
  if (!s) { console.log(`${NAME}: 없다`); return 0; }
  console.log(`${NAME}: ${s.status} · ${String(s.machineType).split('/').pop()} · ${ZONE} · ${s.scheduling?.provisioningModel || 'STANDARD'} · 주소 ${주소(s) || '없음'}`);
  console.log(`SSH 22번(default-allow-ssh): ${await 문확인(tok) ? '열림' : '닫힘'} · 열쇠 고정: ${fs.existsSync(KNOWN) ? '됨' : '아직'} · 전용 열쇠: ${fs.existsSync(KEY) ? '있음' : '없음'}`);
  if (s.status === 'RUNNING' && fs.existsSync(KNOWN) && 주소(s)) {
    const r = spawnSync('ssh', [...sshArgs(주소(s)), 'uptime -p; free -m | sed -n 2,3p; df -h / | tail -1'], { encoding: 'utf8', timeout: 40_000, windowsHide: true });
    console.log(`들어가 보기: ${r.status === 0 ? r.stdout.trim().replace(/\n/g, ' · ') : '실패'}`);
  }
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.message); process.exitCode = 1; });
}
