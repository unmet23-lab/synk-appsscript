#!/usr/bin/env node
// 일요일 21:30에 도구 감시 원문을 받아 22:00 주간 초안의 비공개 입력으로 둔다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { atomic, check, cli, InputError, json, local, options, privatePath, readJson } from './주간업데이트초안.mjs';

const defaultName = 'SYNK 도서 웹북 도구 변경점 주간 감시';
const defaultFallbackName = 'SYNK 주간 대표 최종 브리핑';
const defaultOutput = path.join(local, 'book-tool-watch', 'latest.md');
const filesUrl = 'https://www.googleapis.com/drive/v3/files';
const googleDoc = 'application/vnd.google-apps.document';
const fields = 'id,name,mimeType,modifiedTime,trashed';
const maxBytes = 512 * 1024;
const nonempty = value => typeof value === 'string' && !!value.trim();

function readCredentials(file) {
  try {
    const auth = readJson(file);
    let client_id = auth.client_id || auth.installed?.client_id;
    let client_secret = auth.client_secret || auth.installed?.client_secret;
    if (!client_id || !client_secret) {
      const extra = readJson(path.join(path.dirname(file), 'client.json'));
      const client = extra.installed ?? extra;
      client_id ||= client.client_id;
      client_secret ||= client.client_secret;
    }
    const credentials = {
      client_id, client_secret,
      refresh_token: auth.refresh_token || auth.installed?.refresh_token,
    };
    if (Object.values(credentials).every(nonempty)) return credentials;
  } catch { /* 자격 파일의 경로, 파싱 오류와 원문을 노출하지 않는다. */ }
  throw new InputError('invalid_oauth_credentials');
}

async function request(fetchImpl, url, init, error) {
  try {
    const response = await fetchImpl(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(60_000) });
    if (response.ok) return response;
  } catch { /* 외부 오류에는 헤더나 요청 본문이 포함될 수 있다. */ }
  throw new InputError(error);
}

async function requestJson(fetchImpl, url, init, error) {
  const response = await request(fetchImpl, url, init, error);
  try { return await response.json(); }
  catch { throw new InputError(error); }
}

export async function refreshAccessToken({ credentials, fetchImpl = fetch }) {
  const body = new URLSearchParams({ ...credentials, grant_type: 'refresh_token' });
  const result = await requestJson(fetchImpl, 'https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body,
  }, 'oauth_refresh_failed');
  check(nonempty(result?.access_token), 'oauth_refresh_failed');
  return result.access_token;
}

function validDocument(file) {
  return file && !file.trashed && nonempty(file.name) && nonempty(file.id) && /^[\w-]+$/.test(file.id) &&
    nonempty(file.modifiedTime) && Number.isFinite(Date.parse(file.modifiedTime)) && (file.mimeType === googleDoc ||
      (!file.mimeType?.startsWith('application/vnd.google-apps.') && /\.(md|txt)$/i.test(file.name)));
}

function driveNameClause(name) {
  const tokens = [...new Set(name.trim().split(/\s+/))];
  const conditions = tokens.map(token => {
    const escaped = token.replaceAll('\\', '\\\\').replaceAll("'", "\\'");
    return `name contains '${escaped}'`;
  });
  return `(${conditions.join(' and ')})`;
}

export async function findWatchDocument({ accessToken, documentId, documentName = defaultName, fallbackName, fetchImpl = fetch }) {
  const init = { headers: { Authorization: 'Bearer ' + accessToken } };
  const get = (suffix, params) => requestJson(fetchImpl, filesUrl + suffix + '?' + new URLSearchParams(params),
    init, 'drive_lookup_failed');
  if (documentId) {
    check(/^[\w-]+$/.test(documentId), 'invalid_document_id');
    const file = await get('/' + documentId, { fields });
    check(validDocument(file) && file.id === documentId, 'unsupported_document');
    return file;
  }
  check(nonempty(documentName), 'invalid_document_name');
  // 날짜가 앞에 붙은 Google Docs도 찾도록 이름 조건은 텍스트 파일에만 적용한다.
  const names = fallbackName ? [documentName, fallbackName] : [documentName];
  const clauses = names.map(driveNameClause);
  const nameFilter = clauses.length === 1 ? clauses[0] : `(${clauses.join(' or ')})`;
  const params = {
    q: `trashed = false and (mimeType = '${googleDoc}' or ((mimeType = 'text/markdown' or mimeType = 'text/plain' ` +
      `or name contains '.md' or name contains '.txt') and ${nameFilter}))`,
    fields: 'nextPageToken,incompleteSearch,files(' + fields + ')', orderBy: 'modifiedTime desc', pageSize: '1000',
  };
  // 앞 페이지의 브리핑보다 뒤 페이지의 기본 문서가 우선이다.
  let fallback;
  do {
    const page = await get('', params);
    check(!page?.incompleteSearch && Array.isArray(page?.files), 'drive_lookup_failed');
    const documents = page.files.filter(validDocument);
    const newest = name => documents.filter(file => file.name.includes(name))
      .sort((a, b) => Date.parse(b.modifiedTime) - Date.parse(a.modifiedTime))[0];
    const match = newest(documentName);
    if (match) return match;
    if (fallbackName) fallback ??= newest(fallbackName);
    params.pageToken = page.nextPageToken;
  } while (params.pageToken);
  if (fallback) return fallback;
  throw new InputError('document_not_found');
}

export async function exportDocumentText({ accessToken, file, fetchImpl = fetch }) {
  check(validDocument(file), 'unsupported_document');
  const suffix = file.mimeType === googleDoc ? '/export?mimeType=text%2Fplain' : '?alt=media';
  const response = await request(fetchImpl, filesUrl + '/' + file.id + suffix,
    { headers: { Authorization: 'Bearer ' + accessToken } }, 'drive_export_failed');
  const chunks = [];
  let bytes = 0;
  try {
    if (Number(response.headers.get('content-length')) > maxBytes) {
      await response.body?.cancel();
      throw new InputError('document_too_large');
    }
    if (response.body) {
      for await (const chunk of response.body) {
        bytes += chunk.byteLength;
        check(bytes <= maxBytes, 'document_too_large');
        chunks.push(chunk);
      }
    }
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))
      .replace(/\r\n?/g, '\n').replace(/\0/g, '').trim();
    check(text.length, 'empty_document');
    return text;
  } catch (e) {
    if (e instanceof InputError) throw e;
    throw new InputError('drive_export_failed');
  }
}

export function maskSensitive(text) {
  return text
    .replace(/[\w.%+-]{1,128}@[\w.-]+\.[a-z]{2,}/gi, '[이메일]')
    .replace(/\bBearer\s+[\w.~+/=-]+/gi, '[토큰]')
    .replace(/(?:api[ _-]?key|(?:access|refresh|id)[ _-]?token|token|client_secret|password|비밀번호|토큰|API\s*키)["']?\s*[:=]\s*["']?[^"'\s,;&}]+/gi, '[비밀값]')
    .replace(/(?:AIza[\w-]{16,}|sk-[\w-]{8,}|gh[pousr]_[\w-]+|github_pat_[\w-]+|ya29\.[\w.-]+|1\/\/[\w-]+|eyJ[\w-]+\.[\w-]+\.[\w-]+)/g, '[토큰]')
    .replace(/(?:\b[a-z]:[\\/]|\\\\|file:\/\/|~\/|\/(?:home|Users|root|tmp|var|mnt|private|Volumes|opt|etc)\/)[^\r\n"'<>\x60|]*/gi, '[로컬 경로]');
}

const digest = data => createHash('sha256').update(data).digest('hex');

function checkOutput(output, credentialsFile) {
  const metaFile = path.join(path.dirname(output), 'meta.json');
  check(path.basename(output).toLowerCase() !== 'meta.json', 'invalid_output');
  const protectedFiles = [credentialsFile, path.join(path.dirname(credentialsFile), 'client.json')];
  for (const file of [output, metaFile]) {
    privatePath(file);
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!stat) continue;
    check(stat.isFile() && stat.nlink === 1, 'invalid_output');
    for (const protectedFile of protectedFiles) {
      if (fs.existsSync(protectedFile)) {
        check(path.relative(fs.realpathSync(file), fs.realpathSync(protectedFile)) !== '', 'invalid_output');
      }
    }
  }
  return metaFile;
}

function unchanged(output, metaFile, fileId, sha256) {
  if (!fs.existsSync(output) || !fs.existsSync(metaFile)) return false;
  let previous;
  try { previous = readJson(metaFile); }
  catch (error) {
    if (error instanceof SyntaxError) return false;
    throw error;
  }
  if (!previous || typeof previous !== 'object' || Array.isArray(previous)) return false;
  return previous.fileId === fileId && previous.sha256 === sha256 &&
    fs.statSync(output).size <= maxBytes && digest(fs.readFileSync(output)) === sha256;
}

export async function syncToolWatch({
  documentName = defaultName, documentId, output = defaultOutput, execute = false, fetchImpl = fetch,
  credentialsFile = process.env.SYNK_BOOK_WATCH_OAUTH || path.join(os.homedir(), '.synk-drive-77yuhbs', 'drive-oauth.json'),
} = {}) {
  output = path.resolve(output);
  const metaFile = checkOutput(output, credentialsFile);
  const credentials = readCredentials(credentialsFile);
  const accessToken = await refreshAccessToken({ credentials, fetchImpl });
  const fallbackName = !documentId && documentName === defaultName ? defaultFallbackName : undefined;
  const file = await findWatchDocument({ accessToken, documentName, documentId, fallbackName, fetchImpl });
  const fallbackUsed = !!fallbackName && !file.name.includes(documentName);
  const raw = await exportDocumentText({ accessToken, file, fetchImpl });
  const clean = value => {
    for (const secret of [accessToken, credentials.refresh_token, credentials.client_secret]) {
      value = value.replaceAll(secret, '[비밀값]');
    }
    return maskSensitive(value);
  };
  const text = clean(raw);
  const info = { fileId: file.id, name: clean(file.name), modifiedTime: file.modifiedTime, fallbackUsed };
  if (fallbackUsed) info.matchedName = defaultFallbackName;
  if (!execute) {
    const chars = Array.from(text);
    return { ...info, chars: chars.length, preview: chars.slice(0, 200).join('') };
  }
  const bytes = Buffer.byteLength(text);
  check(bytes <= maxBytes, 'document_too_large');
  const sha256 = digest(text);
  // 22시 초안이 파일의 수정 시각을 수집일로 사용하므로 같은 자료에는 손대지 않는다.
  checkOutput(output, credentialsFile);
  if (unchanged(output, metaFile, file.id, sha256)) return { ...info, unchanged: true };
  const meta = { ...info, syncedAt: new Date().toISOString(), sha256, bytes };
  atomic(output, text, { mode: 0o600 });
  atomic(metaFile, json(meta), { mode: 0o600 });
  return { ...meta, unchanged: false };
}

export function main(argv, { fetchImpl } = {}) {
  const args = options(argv, ['문서이름', '문서id', '자격파일', '출력'], ['미리보기', '실행']);
  return syncToolWatch({
    documentName: args.문서이름, documentId: args.문서id, credentialsFile: args.자격파일,
    output: args.출력, execute: args.실행, fetchImpl,
  });
}

if (import.meta.main) await cli(main);
