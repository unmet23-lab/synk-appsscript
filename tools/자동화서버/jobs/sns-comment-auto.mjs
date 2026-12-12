import fs from 'node:fs';
import path from 'node:path';
import { 키폴더로 } from '../lib/클로드실행.mjs';
import { 자격, 결과로, 노드, JSON풀기, 시한 } from './shared.mjs';

// ---------- SNS 댓글 자동 소통 ----------

/**
 * 5분마다 리포의 tools/sns댓글소통/실행.js를 한 번 돌린다(12-07). 기본은 섀도(--초안만) — 답글은 워크스페이스 초안에만 쌓인다.
 * 실제 게시는 환경변수 SYNK_SNS_COMMENT_MODE=run 또는 /etc/synk-auto/sns-comment-mode 파일 내용 「run」일 때만 --실행으로 돈다(배포 직후 안전 가동).
 * 스위치 파일은 root만 쓰는 /etc/synk-auto(c.p.etc)에만 둔다 — 서비스 사용자들이 함께 쓰는 state/ 안의 mode 파일은 읽지 않는다(GC1 · CC4).
 * 키 묶음(claude-keys.json)은 PrivateTmp에 잠깐 펴서 무료 크레딧 키로만 부른다(CLI · 구독 폴백 없음). 킬 스위치 SYNK_SNS_COMMENT_AUTO=off는 그대로 넘긴다.
 */
export function 댓글모드(c) {
  const env = String(c.env.SYNK_SNS_COMMENT_MODE || '').trim().toLowerCase();
  let file = '';
  try { if (c.p?.etc) file = fs.readFileSync(path.join(c.p.etc, 'sns-comment-mode'), 'utf8').trim().toLowerCase(); } catch { /* 없으면 섀도 */ }
  return (env || file) === 'run' ? '--실행' : '--초안만';
}

async function snsCommentAuto(c) {
  const sync = c.sync();
  const 방 = path.join(c.p.state, 'sns-comment-auto');
  let 이름방 = c.p?.exports ? path.join(c.p.exports, 'name-queue') : null;
  // 원장에 댓글 원문 · 답글이 있다 — synk-auto만 읽고 쓰게 0700(메일 · 에이전트 사용자 차단, GC1). 서버에서는 tmpfiles가 먼저 만든다.
  fs.mkdirSync(방, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(방, 0o700); } catch { /* 남의 폴더면 tmpfiles 설정을 따른다 */ }
  // 이름 후보 내보내기는 비차단 — 폴더 준비 실패로 SNS 댓글 자동 소통 전체가 멈추지 않는다
  if (이름방) {
    try { fs.mkdirSync(이름방, { recursive: true }); } catch (e) {
      c.log(`sns-comment-auto: 이름 후보 내보내기 폴더 준비 실패(비차단): ${e?.code || e?.message || 'ERROR'}`);
      이름방 = null;
    }
  }
  const 모드 = 댓글모드(c);
  const keys = 자격(c, 'claude-keys.json');
  const env = {
    SYNK_WORKSPACE_CREDENTIAL_FILE: 자격(c, 'workspace.json'),
    SYNK_TELEGRAM_ENV: 자격(c, 'telegram.env'),
    SYNK_SNS_COMMENT_STATE: 방,
    ...(이름방 ? { SYNK_HANDWRITING_EXPORT_DIR: 이름방 } : {}),
    SYNK_CLAUDE_KEY_STATE: path.join(c.p.state, 'claude-key-state.json'),
    SYNK_CLAUDE_KEY_LEDGER: path.join(c.p.state, 'claude-key-ledger.jsonl'),
    ...(c.env.SYNK_SNS_COMMENT_AUTO ? { SYNK_SNS_COMMENT_AUTO: c.env.SYNK_SNS_COMMENT_AUTO } : {}),
    // 스팸 · 광고 자동 삭제 킬 스위치(off) — 설정돼 있을 때만 넘긴다(12-08)
    ...(c.env.SYNK_SNS_SPAM_DELETE ? { SYNK_SNS_SPAM_DELETE: c.env.SYNK_SNS_SPAM_DELETE } : {}),
  };
  return 키폴더로(keys, async (목록경로) => {
    const r = await 노드(c, c.p.repo, 'tools/sns댓글소통/실행.js', [모드, '--json'], { env: { ...env, SYNK_CLAUDE_KEYS: 목록경로 }, timeoutMs: 시한(c, 9, 1) });
    const j = JSON풀기(r.out);
    return 결과로(r, { mode: 모드, counts: j?.counts || null, status: j?.status || null, repo: sync.head || null, syncWarning: sync.warning || null });
  });
}

export { snsCommentAuto };
