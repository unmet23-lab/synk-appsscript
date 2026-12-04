#!/usr/bin/env node
// Cloud Logging access token for synk-server-backup watch.py on nodes without a VM service account (synk-auto-1, serviceAccounts: []).
// Deployed as /opt/synk-server-backup/sa-token.mjs (root 0755). Reads /etc/synk-server-backup/logging-sa.json (root 0600), signs an RS256 JWT
// for https://www.googleapis.com/auth/logging.write with Node's built-in crypto, exchanges it at oauth2.googleapis.com and prints only the
// access_token on stdout. On any failure it prints a fixed code (never the key, the JWT or the token) on stderr and exits 1.
// SYNK_LOGGING_SA_FILE overrides the key path for tests only.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const SA_FILE = '/etc/synk-server-backup/logging-sa.json';
export const SCOPE = 'https://www.googleapis.com/auth/logging.write';
export const TOKEN_URI = 'https://oauth2.googleapis.com/token';

const fail = (code) => Object.assign(new Error(code), { code });

/** Key file → { client_email, private_key }. Only an RSA key that can actually sign passes. */
export function readKey(file = process.env.SYNK_LOGGING_SA_FILE || SA_FILE) {
  let v;
  try { v = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch (e) { throw fail(e?.code === 'ENOENT' ? 'SA_FILE_MISSING' : e instanceof SyntaxError ? 'SA_NOT_JSON' : 'SA_UNREADABLE'); }
  if (!v || typeof v !== 'object' || Array.isArray(v) || v.type !== 'service_account') throw fail('SA_SHAPE');
  if (typeof v.client_email !== 'string' || !/^[^@\s]+@[^@\s]+$/.test(v.client_email)) throw fail('SA_SHAPE');
  if (v.token_uri !== undefined && v.token_uri !== TOKEN_URI) throw fail('SA_TOKEN_URI');
  let key;
  try {
    key = crypto.createPrivateKey(v.private_key);
    if (key.asymmetricKeyType !== 'rsa') throw fail('SA_SHAPE');
    crypto.sign('RSA-SHA256', Buffer.from('synk-key-check'), key);
  } catch { throw fail('SA_SHAPE'); }
  return { client_email: v.client_email, private_key: key };
}

const b64url = (v) => Buffer.from(v).toString('base64url');

/** RS256 JWT assertion for the logging.write scope. */
export function assertion(sa, { now = Date.now() } = {}) {
  const iat = Math.floor(now / 1000);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify({ iss: sa.client_email, scope: SCOPE, aud: TOKEN_URI, iat, exp: iat + 3600 }));
  let sig;
  try { sig = crypto.sign('RSA-SHA256', Buffer.from(`${head}.${body}`), sa.private_key); } catch { throw fail('SA_SIGN_FAILED'); }
  return `${head}.${body}.${b64url(sig)}`;
}

export async function accessToken({ file, fetchFn = fetch, now = Date.now(), timeoutMs = 20_000 } = {}) {
  const sa = readKey(file);
  const r = await fetchFn(TOKEN_URI, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: assertion(sa, { now }) }).toString(),
  });
  if (!r.ok) throw fail(`SA_HTTP_${r.status}`);
  let j;
  try { j = await r.json(); } catch { throw fail('SA_NO_TOKEN'); }
  const t = j && typeof j.access_token === 'string' ? j.access_token.trim() : '';
  if (!t || /\s/.test(t) || t.length > 4096) throw fail('SA_NO_TOKEN');
  return t;
}

const direct = !!process.argv[1] && path.basename(process.argv[1]) === path.basename(fileURLToPath(import.meta.url));
if (direct) {
  accessToken().then(
    (t) => { process.stdout.write(`${t}\n`); },
    (e) => { const code = /^[A-Z0-9_]{3,40}$/.test(e?.message || '') ? e.message : (e?.name === 'TimeoutError' ? 'SA_TIMEOUT' : 'SA_TOKEN_FAILED'); process.stderr.write(`${code}\n`); process.exitCode = 1; },
  );
}
