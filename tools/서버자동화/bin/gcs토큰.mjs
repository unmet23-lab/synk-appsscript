#!/usr/bin/env node
// GCE 메타데이터 서버에서 이 VM 기본 서비스 계정의 접근 토큰을 받아 표준 출력에 한 줄로 낸다(작업실영상정리.js의 tokenCommand).
// 실패하면 토큰을 내지 않고 까닭 코드만 표준 오류에 쓴 뒤 끝 코드 1. 토큰은 어디에도 기록하지 않는다.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const 주소 = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';

export async function 토큰받기({ fetchFn = fetch, url = 주소, timeoutMs = 10_000 } = {}) {
  const r = await fetchFn(url, { headers: { 'Metadata-Flavor': 'Google' }, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw new Error(`METADATA_HTTP_${r.status}`);
  const j = await r.json();
  const t = j && typeof j.access_token === 'string' ? j.access_token.trim() : '';
  if (!t || /\s/.test(t) || t.length > 4096) throw new Error('METADATA_NO_TOKEN');
  return t;
}

// app은 판 폴더를 가리키는 고리라 경로 전체 대신 파일 이름으로 직접 실행을 가린다.
const 직접 = !!process.argv[1] && path.basename(process.argv[1]) === path.basename(fileURLToPath(import.meta.url));
if (직접) {
  토큰받기().then(
    (t) => { process.stdout.write(`${t}\n`); },
    (e) => { const code = /^[A-Z0-9_]{3,40}$/.test(e?.message || '') ? e.message : (e?.name === 'TimeoutError' ? 'METADATA_TIMEOUT' : 'METADATA_FAILED'); process.stderr.write(`${code}\n`); process.exitCode = 1; },
  );
}
