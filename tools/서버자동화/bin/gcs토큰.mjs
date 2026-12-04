#!/usr/bin/env node
// 작업실 영상 버킷을 읽을 접근 토큰을 표준 출력에 한 줄로 낸다(작업실영상정리.js의 tokenCommand).
// 1. 최소권한 서비스 계정 JSON이 있으면(SYNK_GCS_CREDENTIAL_FILE → $CREDENTIALS_DIRECTORY/gcs-media-gc.json) 그 키로 RS256 JWT를 만들어
//    devstorage.read_write 범위의 토큰으로 바꾼다(버킷 IAM은 objectViewer · objectCreator만 부여해 gc/runs/*.json 영수증 신규 생성만 허용하고 덮어쓰기 · 삭제는 막는다). 자동화 노드(synk-auto-1)는 VM 서비스 계정을 붙이지 않는다(serviceAccounts: []).
// 2. 자격 파일이 없으면 SA_FILE_MISSING으로 실패한다(GA5). 자동화 노드에는 VM 서비스 계정이 없어 메타데이터로 폴백할 곳이 없고,
//    systemd LoadCredential도 파일이 없으면 단위를 243/CREDENTIALS로 멈춘다. 설치.mjs --자격올리기로 gcs-media-gc.json을 꼭 올린다.
//    메타데이터 헬퍼(토큰받기)는 옛 노드 진단용으로만 남기고 기본 실행 경로(토큰)는 부르지 않는다.
// 실패하면 토큰을 내지 않고 까닭 코드만 표준 오류에 쓴 뒤 끝 코드 1. 토큰 · 개인키는 어디에도 기록하지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const 주소 = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';
export const 범위 = 'https://www.googleapis.com/auth/devstorage.read_write';
export const 토큰주소 = 'https://oauth2.googleapis.com/token';
export const 자격이름 = 'gcs-media-gc.json';

const 오류 = (code) => Object.assign(new Error(code), { code });

function 토큰꼴(j, code) {
  const t = j && typeof j.access_token === 'string' ? j.access_token.trim() : '';
  if (!t || /\s/.test(t) || t.length > 4096) throw 오류(code);
  return t;
}

export async function 토큰받기({ fetchFn = fetch, url = 주소, timeoutMs = 10_000 } = {}) {
  const r = await fetchFn(url, { headers: { 'Metadata-Flavor': 'Google' }, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw 오류(`METADATA_HTTP_${r.status}`);
  return 토큰꼴(await r.json(), 'METADATA_NO_TOKEN');
}

/** 서비스 계정 자격 파일 자리 → 경로 | null(없음). SYNK_GCS_CREDENTIAL_FILE이 먼저다. 주었는데 없으면 던진다(조용히 메타데이터로 새지 않게). */
export function 자격파일(env = process.env) {
  if (env.SYNK_GCS_CREDENTIAL_FILE) {
    if (!fs.existsSync(env.SYNK_GCS_CREDENTIAL_FILE)) throw 오류('SA_FILE_MISSING');
    return env.SYNK_GCS_CREDENTIAL_FILE;
  }
  if (env.CREDENTIALS_DIRECTORY) {
    const f = path.join(env.CREDENTIALS_DIRECTORY, 자격이름);
    if (fs.existsSync(f)) return f;
  }
  return null;
}

/** 자격 JSON 검사 → { client_email, private_key, token_uri }. 값은 오류에 싣지 않는다. */
export function 자격읽기(file) {
  let v;
  try { v = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch (e) { throw 오류(e?.code === 'ENOENT' ? 'SA_FILE_MISSING' : e instanceof SyntaxError ? 'SA_NOT_JSON' : 'SA_UNREADABLE'); }
  if (!v || typeof v !== 'object' || Array.isArray(v) || v.type !== 'service_account') throw 오류('SA_SHAPE');
  if (typeof v.client_email !== 'string' || !/^[^@\s]+@[^@\s]+$/.test(v.client_email)) throw 오류('SA_SHAPE');
  // 'PRIVATE KEY' 글자만 보지 않고 RSA 키로 파싱해 실제 서명까지 해 본다(GB4 — 빈 PEM 본문을 거절).
  if (typeof v.private_key !== 'string' || !RSA키맞나(v.private_key)) throw 오류('SA_SHAPE');
  const token_uri = v.token_uri === undefined ? 토큰주소 : v.token_uri;
  if (token_uri !== 토큰주소) throw 오류('SA_TOKEN_URI');
  return { client_email: v.client_email, private_key: v.private_key, token_uri };
}

/** RSA 개인키를 파싱해 서명까지 되는지 본다. 값은 내지 않는다. → 맞나 */
export function RSA키맞나(pem) {
  try {
    const key = crypto.createPrivateKey(pem);
    if (key.asymmetricKeyType !== 'rsa') return false;
    crypto.sign('RSA-SHA256', Buffer.from('synk-key-check'), key);
    return true;
  } catch { return false; }
}

const b64url = (buf) => Buffer.from(buf).toString('base64url');

/** RS256 JWT(구글 OAuth 서비스 계정 assertion). 시험이 검증한다. */
export function 서명글(sa, { now = Date.now(), scope = 범위 } = {}) {
  const iat = Math.floor(now / 1000);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify({ iss: sa.client_email, scope, aud: sa.token_uri, iat, exp: iat + 3600 }));
  let sig;
  try { sig = crypto.sign('RSA-SHA256', Buffer.from(`${head}.${body}`), sa.private_key); } catch { throw 오류('SA_SIGN_FAILED'); }
  return `${head}.${body}.${b64url(sig)}`;
}

/** 서비스 계정 키로 접근 토큰을 받는다. */
export async function 계정토큰받기(file, { fetchFn = fetch, now = Date.now(), timeoutMs = 15_000 } = {}) {
  const sa = 자격읽기(file);
  const r = await fetchFn(sa.token_uri, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: 서명글(sa, { now }) }).toString(),
  });
  if (!r.ok) throw 오류(`SA_HTTP_${r.status}`);
  let j;
  try { j = await r.json(); } catch { throw 오류('SA_NO_TOKEN'); }
  return 토큰꼴(j, 'SA_NO_TOKEN');
}

/** 자격 파일(SYNK_GCS_CREDENTIAL_FILE → $CREDENTIALS_DIRECTORY/gcs-media-gc.json)로만 토큰을 받는다. 없으면 SA_FILE_MISSING(GA5 — 메타데이터로 새지 않는다). */
export async function 토큰({ env = process.env, fetchFn = fetch, now = Date.now() } = {}) {
  const file = 자격파일(env);
  if (!file) throw 오류('SA_FILE_MISSING');
  return 계정토큰받기(file, { fetchFn, now });
}

// app은 판 폴더를 가리키는 고리라 경로 전체 대신 파일 이름으로 직접 실행을 가린다.
const 직접 = !!process.argv[1] && path.basename(process.argv[1]) === path.basename(fileURLToPath(import.meta.url));
if (직접) {
  토큰().then(
    (t) => { process.stdout.write(`${t}\n`); },
    (e) => { const code = /^[A-Z0-9_]{3,40}$/.test(e?.message || '') ? e.message : (e?.name === 'TimeoutError' ? 'TOKEN_TIMEOUT' : 'TOKEN_FAILED'); process.stderr.write(`${code}\n`); process.exitCode = 1; },
  );
}
