const codes = new Set([
  'SOVEREIGN_SECRET', 'SOVEREIGN_HASH_MISMATCH', 'INVALID_SOVEREIGN_SCHEMA',
  'INVALID_SOVEREIGN_JSON', 'INVALID_SOVEREIGN_FILE', 'SOVEREIGN_TOO_LARGE',
  'SYMLINK_REJECTED', 'PATH_OUTSIDE_ROOT', 'ENOTDIR', 'SOVEREIGN_INSTALL_FAILED', 'SOVEREIGN_LOCKED',
]);

// 오류 객체와 자식 stderr 모두 경로와 원문을 버리고 알려진 코드 하나만 남긴다.
export function sovereignSyncError(err) {
  if (codes.has(err?.code)) return err.code;
  const text = typeof err === 'string' ? err : err?.message;
  if (typeof text === 'string') {
    for (const [token] of text.matchAll(/\b[A-Z_]+\b/g)) if (codes.has(token)) return token;
  }
  return 'SYNC_FAILED';
}
