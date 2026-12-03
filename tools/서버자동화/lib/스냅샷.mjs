// 게시 성과 스냅샷(주 노드 → 예비 노드) 꼴 검사. tools/lib/게시성과읽기.cjs가 돌려주는 꼴과 같다:
//   { checkedAt, instanceId?, project?, appRunning, channels[], entries[], posts[], snapshots[] }
// 인증값 칸(credentials · password · token · secret · cookie …)이 어디에든 있으면 받지 않는다.
// 스냅샷받기.sh(받을 때)와 게시 성과 작업(쓸 때)이 같은 검사를 쓴다.

export const 스냅샷상한 = 20 * 1024 * 1024;
const 비밀칸 = /^(credentials?|password|passwd|secret|client_secret|token|access_token|refresh_token|id_token|api[_-]?key|private_key|cookie|cookies|authorization)$/i;

function 비밀칸찾기(v, 깊이 = 0) {
  if (v === null || typeof v !== 'object') return false;
  // 깊이 상한을 넘은 가지는 다 볼 수 없다 — 비밀값이 있는 것으로 보고 거절한다(GPT GB4, fail-closed).
  if (깊이 > 12) return true;
  if (Array.isArray(v)) return v.some((x) => 비밀칸찾기(x, 깊이 + 1));
  for (const [k, x] of Object.entries(v)) {
    if (비밀칸.test(k)) return true;
    if (비밀칸찾기(x, 깊이 + 1)) return true;
  }
  return false;
}

/** 꼴이 맞으면 null, 아니면 까닭 코드. */
export function 스냅샷검사(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return 'SNAPSHOT_NOT_OBJECT';
  if (typeof v.checkedAt !== 'string' || !Number.isFinite(Date.parse(v.checkedAt))) return 'SNAPSHOT_CHECKED_AT';
  for (const k of ['channels', 'entries', 'posts', 'snapshots']) if (!Array.isArray(v[k])) return `SNAPSHOT_${k.toUpperCase()}`;
  if (v.appRunning === false) return 'SNAPSHOT_APP_NOT_RUNNING';
  if (!v.channels.every((c) => c && typeof c === 'object' && typeof c.id === 'string' && typeof c.platform === 'string')) return 'SNAPSHOT_CHANNEL_SHAPE';
  if (!v.entries.every((e) => e && typeof e === 'object' && typeof e.id === 'string' && typeof e.channelId === 'string')) return 'SNAPSHOT_ENTRY_SHAPE';
  if (!v.posts.every((p) => p && typeof p === 'object' && typeof p.id === 'string' && typeof p.channelId === 'string')) return 'SNAPSHOT_POST_SHAPE';
  if (!v.snapshots.every((s) => Array.isArray(s) && typeof s[0] === 'string' && Number.isFinite(s[1]))) return 'SNAPSHOT_ROW_SHAPE';
  if (비밀칸찾기(v)) return 'SNAPSHOT_SECRET_FIELD';
  return null;
}

/** 글(버퍼)을 읽어 검사한다 → { ok, code, value }. */
export function 스냅샷글검사(buf) {
  if (!buf || buf.length === 0) return { ok: false, code: 'SNAPSHOT_EMPTY' };
  if (buf.length > 스냅샷상한) return { ok: false, code: 'SNAPSHOT_TOO_LARGE' };
  let v;
  try { v = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buf)); } catch { return { ok: false, code: 'SNAPSHOT_NOT_JSON' }; }
  const code = 스냅샷검사(v);
  return code ? { ok: false, code } : { ok: true, code: null, value: v };
}
