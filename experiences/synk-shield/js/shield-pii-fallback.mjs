// SYNK Shield 개인정보 엔진 JS 폴백(개발 빌드 · macOS 합법 미탑재 전용).
// Windows 배포본에서는 네이티브 .node·.sha256 누락·불일치 때 이 파일을 절대 쓰지 않고 닫힌 실패(EGRESS_GUARD_DOWN)한다(shield-bridge.cjs).
//
// Rust shield-pii(crates/shield-pii/src/engine.rs)와 같은 계약을 같은 명령 이름으로 낸다:
//   run({ op: 'pii-mask' | 'pii-unmask' | 'pii-clear' | 'pii-ttl' | 'pii-extend' | 'pii-detect' | 'pii-pools' | 'check-urls', ... })
// - 9종 규칙: 정본 desktop/renderer/solio-mentor-model.mjs의 anonymize를 그대로 불러 쓴다(패리티는 정본 그 자체).
// - 신규 규칙: 카드 Luhn · 사업자번호 가중치 · 법인등록번호(필수), 주민번호 · 외국인등록번호(보조), API 키 20종.
// - 센티넬 ⟪PII_<nonce>:종류:번호⟫, 활성 넌스 보존, 모르는 ⟪PII 리터럴 이스케이프, strict · gateway · clipboard 3모드.
//   이스케이프 표식은 사용자 영역 글자 ESC(U+E000) · KEEP(U+E001) · BRACKET(U+E002)를 명시 이스케이프로 정의하고,
//   입력에 원래 있던 ESC는 ESC ESC로 내보내며 보존 센티넬은 좌표로 기억한다(입력 글자로 차례를 흔들 수 없다).
// - strict는 mask 호출마다 callId를 돌려주고 복원은 그 호출에 묶는다(다른 문서 A · B 교차 복원 차단).
// - 대응표는 메인 프로세스 RAM Map에만 두고 소거 때 지운다. 가장 이른 만료 시각에 unref 타이머로 청소한다
//   (V8 GC 전 잔여물은 설계 0절 경계).
// - checkUrls: Rust shield-core url.rs와 같은 표 · 같은 순서의 1단계 URL 기본 안전 규칙.
import { randomBytes, createHash } from 'node:crypto';
import { anonymize } from '../../../desktop/renderer/solio-mentor-model.mjs';

export const ENGINE = 'js-fallback';
const ESC = '\uE000';
const KEEP = '\uE001';
const BRACKET = '\uE002';
const CLIPBOARD_TTL_MS = 15 * 60 * 1000;
const EXTEND_WINDOW_MS = 2 * 60 * 1000;
const GATEWAY_TTL_MS = 15 * 60 * 1000;
const MAX_TEXT_CHARS = 1_048_576;
const SENTINEL = /⟪PII_([0-9a-f]{8}):([^:⟫\s]{1,12}):([0-9]{1,6})⟫/g;
const SENTINEL_ONE = /^⟪PII_([0-9a-f]{8}):([^:⟫\s]{1,12}):([0-9]{1,6})⟫$/;

const LABEL = { email: '이메일', rrn: '주민번호', frn: '외국인번호', bizno: '사업자번호', corpno: '법인번호', account: '계좌', phone: '연락처', address: '주소', company: '회사', client: '고객사', person: '대표', name: '사람', card: '카드', secret: '비밀키' };
export const label = kind => LABEL[kind] || '가림';
export const sensitivity = kind => (kind === 'rrn' || kind === 'frn' ? 'sensitive_raw' : kind === 'account' || kind === 'card' || kind === 'secret' ? 'always_mask' : 'pii');

// ───────────── 체크섬 ─────────────
export const digitsOf = s => [...String(s)].filter(c => c >= '0' && c <= '9').map(Number);
export function luhn(d) {
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    let v = d[d.length - 1 - i];
    if (i % 2 === 1) { v *= 2; if (v > 9) v -= 9; }
    sum += v;
  }
  return sum % 10 === 0;
}
export function cardIin(d) {
  const n = k => d.slice(0, k).reduce((a, x) => a * 10 + x, 0);
  const len = d.length;
  switch (d[0]) {
    case 4: return len === 13 || len === 16 || len === 19;
    case 5: return n(2) >= 51 && n(2) <= 55 && len === 16;
    case 2: return n(4) >= 2221 && n(4) <= 2720 && len === 16;
    case 3: return ((n(2) === 34 || n(2) === 37) && len === 15) || (n(4) >= 3528 && n(4) <= 3589 && len >= 16) || ([30, 36, 38].includes(n(2)) && len === 14);
    case 6: return (n(4) === 6011 || n(2) === 65 || (n(3) >= 644 && n(3) <= 649) || n(2) === 62) && len >= 16 && len <= 19;
    case 9: return len === 16;
    default: return false;
  }
}
export function bizno(d) {
  if (d.length !== 10) return false;
  const w = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += d[i] * w[i];
  sum += Math.floor((d[8] * 5) / 10);
  return (10 - (sum % 10)) % 10 === d[9];
}
export function corpno(d) {
  if (d.length !== 13) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += d[i] * (i % 2 === 0 ? 1 : 2);
  return (10 - (sum % 10)) % 10 === d[12];
}
const RRN_W = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5];
export function rrnChecksum(d) {
  if (d.length !== 13) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += d[i] * RRN_W[i];
  return (11 - (sum % 11)) % 10 === d[12];
}
export function frnChecksum(d) {
  if (d.length !== 13) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += d[i] * RRN_W[i];
  return (13 - (sum % 11)) % 10 === d[12];
}
export function birthGenderOk(d) {
  if (d.length < 7) return false;
  const yy = d[0] * 10 + d[1], mm = d[2] * 10 + d[3], dd = d[4] * 10 + d[5], g = d[6];
  if (g < 1 || g > 8) return false;
  const year = [1, 2, 5, 6].includes(g) ? 1900 + yy : 2000 + yy;
  if (mm < 1 || mm > 12 || dd === 0) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const max = mm === 2 ? (leap ? 29 : 28) : [4, 6, 9, 11].includes(mm) ? 30 : 31;
  return dd <= max;
}
export const BIZ_CONTEXT = ['사업자', '등록번호', '공급자', '공급받는자', '거래처', '법인', '상호', '세금계산서', '계산서', '과세', '면세'];
const bad = c => !!c && /[0-9\-._A-Za-z]/.test(c);
/* 번호 경계: 끝 바로 뒤의 문장 마침표(「.」 다음이 숫자가 아님)는 허용한다 */
const bounded = (t, s, e) => {
  if (bad(t[s - 1])) return false;
  if (e >= t.length) return true;
  if (t[e] === '.') return !/[0-9]/.test(t[e + 1] || '');
  return !bad(t[e]);
};
const isDigit = c => c >= '0' && c <= '9';
/* 찾은 숫자 묶음 [s, e)에서 유효한 카드 번호(13~19자리 · Luhn · 발급사)가 되는 가장 긴 앞쪽 묶음의 끝(없으면 -1).
   뒤따르는 유효기간(12/28) · 금액(50000원) 묶음을 삼켜도 그 앞까지만 카드로 본다 */
function cardPrefixEnd(text, s, e) {
  const ends = [];
  for (let i = s; i < e; i++) if (!isDigit(text[i])) ends.push(i);
  ends.push(e);
  for (let k = ends.length - 1; k >= 0; k--) {
    const end = ends[k], d = digitsOf(text.slice(s, end));
    if (d.length >= 13 && d.length <= 19 && luhn(d) && cardIin(d) && bounded(text, s, end)) return end;
  }
  return -1;
}
/* 「주민등록번호」 낱말(뒤에 「:」 · 「：」와 빈칸 허용)이 [s] 바로 앞에 붙어 있는가 */
function rrnLabelBefore(text, s) {
  // 앞 글 전체를 복사하지 않고 자리만 뒤로 옮긴다(번호가 많은 긴 글에서 제곱 시간이 되지 않게)
  const back = i => { while (i > 0 && (text[i - 1] === ' ' || text[i - 1] === '\t')) i--; return i; };
  let i = back(s);
  if (text[i - 1] === ':' || text[i - 1] === '：') i = back(i - 1);
  return text.endsWith('주민등록번호', i);
}
/* 정규식으로 pos부터 차례로 찾되, 후보가 맞지 않으면 그 후보 시작 바로 다음 자리에서 다시 찾는다
   (matchAll은 실패한 후보가 삼킨 뒤쪽 묶음 — 이어 붙은 두 번째 카드 · 앞 숫자 뒤의 번호 — 를 건너뛴다). accept가 끝 좌표를 돌려주면 거기서 잇는다 */
function scanFrom(text, re, accept) {
  const g = new RegExp(re.source, 'g');
  let pos = 0;
  while (pos <= text.length) {
    g.lastIndex = pos;
    const m = g.exec(text);
    if (!m) break;
    const s = m.index, e = accept(s, s + m[0].length);
    pos = typeof e === 'number' && e > s ? e : s + 1;
  }
}

/* 신규 규칙 탐지(shield-pii checksum.rs find와 같다) */
export function findChecksum(text) {
  const out = [];
  // 카드 꼴은 구분자별로 따로 찾는다(하이픈 · 빈칸 · 연속). 섞인 숫자열은 카드 꼴이 아니다
  for (const re of [/[0-9]{4}(?:-[0-9]{2,7}){2,4}/, /[0-9]{4}(?: [0-9]{2,7}){2,4}/, /[0-9]{13,19}/]) {
    scanFrom(text, re, (s, me0) => {
      // 시작이 이미 잡힌 카드 안이면 버린다. 뒤쪽에 잡힌 카드가 있으면 탐색 끝을 그 시작까지 먼저 자른 뒤
      // 앞 카드를 찾는다(「4532 0151 1283 0366 4111-1111-1111-1111」에서 빈칸 꼴이 뒤 카드 첫 묶음을 삼켜 앞 카드를 놓치지 않게)
      if (out.some(h => s >= h.start && s < h.end)) return null;
      const me = out.reduce((m, h) => (h.start > s && h.start < m ? h.start : m), me0);
      const e = cardPrefixEnd(text, s, me);
      if (e < 0 || out.some(h => s < h.end && e > h.start)) return null;
      out.push({ kind: 'card', start: s, end: e, strong: true });
      return e;
    });
  }
  scanFrom(text, /[0-9]{10}/, (s, e) => {
    // 구분자 없는 10자리는 체크섬 + 바로 앞 문맥 낱말(20자 안)을 함께 요구한다. 문장 끝 마침표(뒤가 숫자가 아님)는 경계로 본다
    // 문맥은 바로 앞 20자(서로게이트 쌍이면 UTF-16 40단위)만 잘라 본다. 앞 글 전체를 배열로 펼치면 긴 글에서 제곱 시간이 든다
    const ctx = [...text.slice(Math.max(0, s - 40), s)].slice(-20).join('');
    const m = text.slice(s, e);
    const ok = bounded(text, s, e) && bizno(digitsOf(m)) && m[0] !== '0' && BIZ_CONTEXT.some(w => ctx.includes(w));
    if (ok) out.push({ kind: 'bizno', start: s, end: e, strong: true });
    return ok ? e : null;
  });
  scanFrom(text, /[0-9]{6}[ -]?[0-9]{7}/, (s, e) => {
    if (!bounded(text, s, e)) return null;
    const m = text.slice(s, e);
    const d = digitsOf(m), hyphen = m.includes('-'), g = d[6], dateOk = birthGenderOk(d);
    // 빈칸 구분(900101 1234567)은 체크섬이 없어도 바로 앞에 「주민등록번호:」 낱말이 있으면 주민번호로 본다
    const labeled = m.includes(' ') && rrnLabelBefore(text, s);
    if (dateOk && g >= 5 && g <= 8 && (hyphen || frnChecksum(d))) out.push({ kind: 'frn', start: s, end: e, strong: frnChecksum(d) });
    else if (dateOk && g >= 1 && g <= 4 && (hyphen || labeled || rrnChecksum(d))) out.push({ kind: 'rrn', start: s, end: e, strong: rrnChecksum(d) });
    else if (corpno(d) && hyphen) out.push({ kind: 'corpno', start: s, end: e, strong: true });
    else return null;
    return e;
  });
  return out.sort((a, b) => a.start - b.start);
}

// ───────────── 비밀키 20종(shield-pii secrets.rs와 같은 표) ─────────────
export const SECRET_RULES = [
  { id: 'openai-project-key', label: 'OpenAI 키', re: /sk-(?:proj|svcacct|admin)-[A-Za-z0-9_\-]{20,}/g, group: 0, minEntropy: 3.0, needDigit: false },
  { id: 'openai-legacy-key', label: 'OpenAI 키', re: /sk-[A-Za-z0-9]{32,64}/g, group: 0, minEntropy: 3.5, needDigit: true },
  { id: 'anthropic-api-key', label: 'Anthropic 키', re: /sk-ant-(?:api|admin|sid)\d{2}-[A-Za-z0-9_\-]{20,}/g, group: 0, minEntropy: 3.0, needDigit: false },
  { id: 'aws-access-key-id', label: 'AWS 키', re: /(?:AKIA|ASIA|ABIA|ACCA)[A-Z2-7]{16}/g, group: 0, minEntropy: 2.5, needDigit: false },
  { id: 'aws-secret-access-key', label: 'AWS 비밀키', re: /aws_?secret_?access_?key["']?\s*[:=]\s*["']?([A-Za-z0-9/+=]{40})/gi, group: 1, minEntropy: 3.5, needDigit: false },
  { id: 'github-pat', label: 'GitHub 토큰', re: /gh[pousr]_[A-Za-z0-9]{36,255}/g, group: 0, minEntropy: 3.0, needDigit: false },
  { id: 'github-fine-grained-pat', label: 'GitHub 토큰', re: /github_pat_[A-Za-z0-9_]{60,255}/g, group: 0, minEntropy: 3.0, needDigit: false },
  { id: 'gitlab-pat', label: 'GitLab 토큰', re: /glpat-[A-Za-z0-9_\-]{20,}/g, group: 0, minEntropy: 3.0, needDigit: false },
  { id: 'slack-token', label: 'Slack 토큰', re: /xox[baprse]-[0-9]{8,13}-[A-Za-z0-9\-]{8,}/g, group: 0, minEntropy: 2.8, needDigit: true },
  { id: 'slack-webhook', label: 'Slack 웹훅', re: /https:\/\/hooks\.slack\.com\/(?:services|workflows)\/T[A-Z0-9]{6,}\/[A-Z0-9]{6,}\/[A-Za-z0-9]{16,}/g, group: 0, minEntropy: 0, needDigit: false },
  { id: 'stripe-key', label: 'Stripe 키', re: /(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{20,99}/g, group: 0, minEntropy: 3.0, needDigit: false },
  { id: 'gcp-api-key', label: 'Google 키', re: /AIza[0-9A-Za-z_\-]{35}/g, group: 0, minEntropy: 3.0, needDigit: false },
  { id: 'huggingface-token', label: 'Hugging Face 토큰', re: /hf_[A-Za-z0-9]{34,40}/g, group: 0, minEntropy: 3.0, needDigit: false },
  { id: 'npm-token', label: 'npm 토큰', re: /npm_[A-Za-z0-9]{36}/g, group: 0, minEntropy: 3.0, needDigit: false },
  { id: 'sendgrid-key', label: 'SendGrid 키', re: /SG\.[A-Za-z0-9_\-]{22}\.[A-Za-z0-9_\-]{43}/g, group: 0, minEntropy: 3.0, needDigit: false },
  { id: 'twilio-key', label: 'Twilio 키', re: /SK[0-9a-f]{32}/g, group: 0, minEntropy: 3.0, needDigit: true },
  { id: 'telegram-bot-token', label: '텔레그램 봇 토큰', re: /[0-9]{8,10}:AA[A-Za-z0-9_\-]{33}/g, group: 0, minEntropy: 3.0, needDigit: true },
  { id: 'discord-webhook', label: 'Discord 웹훅', re: /https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/[0-9]{6,}\/[A-Za-z0-9_\-]{40,}/g, group: 0, minEntropy: 0, needDigit: false },
  { id: 'private-key', label: '개인 키', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----/g, group: 0, minEntropy: 0, needDigit: false, tailFree: true },
  { id: 'jwt', label: 'JWT 토큰', re: /eyJ[A-Za-z0-9_\-]{10,}\.eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}/g, group: 0, minEntropy: 3.0, needDigit: false },
  { id: 'generic-api-key', label: '비밀키', re: /(?:api[_\-]?key|apikey|secret[_\-]?key|client[_\-]?secret|access[_\-]?token|auth[_\-]?token|private[_\-]?token)["']?\s*[:=]\s*["']?([A-Za-z0-9_\-+/=.]{20,1024})/gi, group: 1, minEntropy: 3.6, needDigit: true, generic: true },
];
export function shannonEntropy(s) {
  const counts = new Map();
  let n = 0;
  for (const c of s) { counts.set(c, (counts.get(c) || 0) + 1); n++; }
  if (!n) return 0;
  let h = 0;
  for (const c of counts.values()) { const p = c / n; h -= p * Math.log2(p); }
  return h;
}
const isWord = c => !!c && /[A-Za-z0-9_]/.test(c);
const placeholder = v => {
  const l = v.toLowerCase();
  return ['your', 'example', 'xxxx', 'placeholder', 'changeme', 'dummy', 'sample', 'redacted', '<', '${', '{{'].some(p => l.includes(p)) || new Set(v).size <= 3;
};
/* 개인 키 블록 끝(shield-pii secrets.rs private_key_block_end와 같은 규칙).
   짝 `-----END ...-----`가 있으면 그 끝까지, 없으면 뒤따르는 Base64 본문 줄들의 끝까지 넓혀 키 본문이 평문으로 남지 않게 한다.
   줄 구분은 실제 줄바꿈과 JSON 안의 글자 그대로 `\n` · `\r`를 모두 받는다. */
const PEM_END = /^-----END (?:RSA |EC |OPENSSH |DSA |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----/;
const MAX_PEM_BODY = 64 * 1024;
const pemHeaderLine = t => ['Proc-Type:', 'DEK-Info:', 'Comment:', 'Version:', 'Hash:', 'Charset:'].some(h => t.startsWith(h));
/* JSON이 「/」를 「\/」(이중 직렬화면 「\\/」)로 탈출한 꼴도 본문 한 글자로 본다(secrets.rs base64_prefix_len과 같다) */
const base64PrefixLen = t => /^(?:[A-Za-z0-9+/=_-]|\\+\/)*/.exec(t)[0].length;
const base64Token = t => t.length > 0 && base64PrefixLen(t) === t.length;
/* i에서 시작하는 줄바꿈의 [길이, CR인지] 또는 null. 실제 LF · CR, 글자 그대로 \n · \r, 이중 직렬화로 역슬래시가 겹친
   \\n · \\\\n(연속 역슬래시 묶음 + n/r)을 모두 줄바꿈으로 본다(secrets.rs break_len과 같다) */
function breakLen(text, i, limit) {
  if (i >= limit) return null;
  const c = text[i];
  if (c === '\n') return [1, false];
  if (c === '\r') return [1, true];
  if (c !== '\\') return null;
  let run = 0;
  while (i + run < limit && text[i + run] === '\\') run++;
  if (i + run >= limit) return null;
  const d = text[i + run];
  return d === 'n' ? [run + 1, false] : d === 'r' ? [run + 1, true] : null;
}
/* Base64 본문 낱말 바로 뒤에 닫는 글자(" ' } ] , ; 역슬래시)가 붙은 꼴이면 앞쪽 본문 길이(secrets.rs base64_prefix_before_closer와 같다) */
function base64PrefixBeforeCloser(t) {
  const n = base64PrefixLen(t);
  return n > 0 && n < t.length && `"'}],;\\`.includes(t[n]) ? n : null;
}
export function privateKeyBlockEnd(text, headerEnd) {
  const limit = Math.min(text.length, headerEnd + MAX_PEM_BODY);
  let end = headerEnd, pos = headerEnd, blank = 0;
  while (pos < limit) {
    let le = pos;
    while (le < limit && !breakLen(text, le, limit)) le++;
    // CR 다음 LF(실제, 글자 그대로 \r\n, 이중 직렬화 \\r\\n 모두)는 줄바꿈 하나로 센다
    let next = limit;
    const b1 = breakLen(text, le, limit);
    if (b1) {
      const b2 = breakLen(text, le + b1[0], limit);
      next = b1[1] && b2 && !b2[1] ? le + b1[0] + b2[0] : le + b1[0];
    }
    const line = text.slice(pos, le);
    const t = line.trim();
    if (!t) { if (++blank > 2) break; pos = next; continue; }
    blank = 0;
    if (pemHeaderLine(t)) { end = pos + line.trimEnd().length; pos = next; continue; }
    const tokens = [];
    let at = 0;
    for (const part of line.split(/[ \t]/)) { if (part) tokens.push([pos + at, part]); at += part.length + 1; }
    let lineEnd = null, long = false;
    for (let seen = 0; seen < tokens.length; seen++) {
      const [off, tok] = tokens[seen];
      if (tok.startsWith('-----END')) { const m = PEM_END.exec(text.slice(off)); return m ? off + m[0].length : lineEnd ?? end; }
      if (!base64Token(tok)) {
        // END 줄 없이 닫는 따옴표(BODY"})로 끝나는 마지막 줄: 앞쪽 Base64 본문까지는 블록에 넣는다.
        // 문장 낱말(help.)로 번지지 않게 줄 첫 낱말이거나, 긴 본문 낱말과 같은 줄이거나, 그 자체가 길 때만
        const n = base64PrefixBeforeCloser(tok);
        if (n !== null && (lineEnd === null || long || n >= 40)) return off + n;
        // 짧은 낱말 여럿 뒤의 문장 꼬리(thanks for the help,)면 이 줄은 본문이 아니다
        return long || seen <= 1 ? lineEnd ?? end : end;
      }
      long ||= tok.length >= 40;
      lineEnd = off + tok.length;
    }
    if (tokens.length > 1 && !long) break;
    if (lineEnd !== null) end = lineEnd;
    pos = next;
  }
  return end;
}

/* 바로 앞이 JSON · 소스 문자열 안의 글자 그대로 줄바꿈 · 탭(홀수 개 역슬래시 + n · r · t)인가 */
function escapedBreakBefore(text, i) {
  if (!'nrt'.includes(text[i - 1] || '\u0000')) return false;
  let k = i - 2, n = 0;
  while (k >= 0 && text[k] === '\\') { n++; k--; }
  return n % 2 === 1;
}

export function findSecrets(text) {
  const hits = [];
  for (const r of SECRET_RULES) {
    r.re.lastIndex = 0;
    const pem = r.id === 'private-key';
    for (const m of text.matchAll(r.re)) {
      const whole = { start: m.index, end: m.index + m[0].length };
      let start = whole.start, end = whole.end, v = m[0];
      if (r.group) {
        v = m[1]; start = m.index + m[0].lastIndexOf(v); end = start + v.length;
        // 값 그룹 규칙도 값 앞뒤 경계를 본다(secrets.rs와 같다). 앞이 낱말 글자면 더 긴 낱말의 일부다
        if (isWord(text[start - 1]) && !escapedBreakBefore(text, start)) continue;
        const valueChar = c => !!c && (r.id === 'aws-secret-access-key' ? /[A-Za-z0-9/+=]/ : /[A-Za-z0-9_\-+/=.]/).test(c);
        if (valueChar(text[end])) {
          // 고정 길이 값(AWS 비밀키 40자) 뒤에 값 글자가 더 붙으면 그 형식이 아니다
          if (!r.generic) continue;
          // 상한에 닿은 아주 긴 토큰은 꼬리가 평문으로 남지 않게 값 글자가 끝날 때까지 넓힌다
          while (valueChar(text[end])) end++;
          v = text.slice(start, end);
        }
      }
      if (r.group === 0) {
        // 개인 키 머리 줄은 앞 글자와 붙어 있어도 잡는다(「…key-----BEGIN」). 그 밖은 글자 그대로 \n · \r · \t 뒤만 예외로 받는다
        if (isWord(m[0][0]) && isWord(text[whole.start - 1]) && !escapedBreakBefore(text, whole.start)) continue;
        if (isWord(text[whole.end]) && !r.tailFree) continue;
      }
      // 무작위 토큰다움: 숫자가 있거나 대소문자가 섞여 있어야 한다. 일반 규칙은 숫자 필수.
      const digit = /[0-9]/.test(v), mixed = /[A-Z]/.test(v) && /[a-z]/.test(v);
      if (r.needDigit && !(digit || (mixed && !r.generic))) continue;
      if (r.minEntropy > 0 && shannonEntropy(v) < r.minEntropy) continue;
      if (r.generic && placeholder(v)) continue;
      // 개인 키는 머리 줄만이 아니라 PEM 본문 전체(END 줄까지, 없으면 뒤따르는 Base64 줄까지)를 가린다
      if (pem) end = privateKeyBlockEnd(text, whole.end);
      // 겹침: 앞 규칙 우선이되, 더 넓은 자리(개인 키 블록 · 웹훅 등)는 안쪽의 작은 자리를 흡수한다(shield-pii secrets.rs와 같다)
      const ov = hits.filter(h => start < h.end && end > h.start);
      if (ov.some(h => h.end - h.start >= end - start)) continue;
      for (const h of ov) { start = Math.min(start, h.start); end = Math.max(end, h.end); }
      for (let k = hits.length - 1; k >= 0; k--) if (ov.includes(hits[k])) hits.splice(k, 1);
      hits.push({ rule: r.id, label: r.label, start, end });
    }
  }
  return hits.sort((a, b) => a.start - b.start);
}
export function maskPreview(v) {
  const c = [...v];
  if (c.length <= 8) return '••••';
  return c.slice(0, 5).join('') + '••••' + c.slice(-2).join('');
}

// ───────────── 탐지(9종 정본 + 신규) ─────────────
/* 정본 anonymize는 위치를 돌려주지 않는다. 입력의 「[」를 규칙에 영향 없는 사용자 영역 글자로 바꿔 두면(9종 규칙 어디에도 「[」가 없다)
   가린 글은 [고정 글 L0][토큰 T1][고정 글 L1]…[Tn][Ln] 꼴이고 고정 글은 원문의 부분 그대로다. 원문을 이 차례에 맞춰
   정렬(되돌아가기 탐색)해 토큰마다 원문 구간을 되찾는다. 대소문자 · 빈칸이 다른 재등장(「HANBIT」 「Blue Ocean Labs」)도 그대로 맞는다 */
function align(safe, lits, tokens, originals) {
  const n = tokens.length;
  if (!safe.startsWith(lits[0])) return null;
  const spans = new Array(n);
  const failed = new Set();
  const stack = [];
  /* 반복형 깊이 우선 탐색. 후보는 미리 모아 두지 않고 하나씩 꺼낸다(공백으로 나뉜 긴 이메일 목록처럼
     같은 고정 글이 수없이 나오는 입력에서 토큰마다 후보 배열을 쌓아 메모리가 제곱으로 커지던 것을 막는다).
     꺼내는 차례: 정본이 고른 길이(pref)가 첫째, 그다음 pref에서 가까운 차례로 양쪽을 번갈아 본다. */
  const matchesAt = (lit, e) => (lit === '' ? e <= safe.length : safe.startsWith(lit, e));
  const cursor = (i, pos) => {
    const lit = lits[i + 1];
    if (i === n - 1) { const e = safe.length - lit.length; return { only: e > pos && safe.endsWith(lit) ? e : -1, i, pos }; }
    const pref = pos + originals[i].length;
    return { i, pos, lit, pref, d: 0, side: 0 };
  };
  const nextCandidate = c => {
    if (c.only !== undefined) { const e = c.only; c.only = -1; return e; }
    const max = safe.length;
    for (;;) {
      let e;
      if (c.d === 0) { e = c.pref; c.d = 1; c.side = 0; }
      else if (c.side === 0) { e = c.pref - c.d; c.side = 1; }
      else { e = c.pref + c.d; c.side = 0; c.d++; }
      if (c.pref - c.d < c.pos + 1 && c.pref + c.d > max + 1) return -1;
      if (e <= c.pos || e > max) continue;
      if (matchesAt(c.lit, e)) return e;
    }
  };
  if (n === 0) return safe === lits[0] ? [] : null;
  stack.push(cursor(0, lits[0].length));
  while (stack.length) {
    const top = stack[stack.length - 1];
    const e = nextCandidate(top);
    if (e < 0) { failed.add(`${top.i}:${top.pos}`); stack.pop(); continue; }
    spans[top.i] = [top.pos, e];
    if (top.i === n - 1) return spans;
    const next = e + lits[top.i + 1].length;
    if (failed.has(`${top.i + 1}:${next}`)) continue;
    stack.push(cursor(top.i + 1, next));
  }
  return null;
}

/* 탐지. 좌표는 넘겨받은 글 그대로의 좌표다(NUL은 정본 규칙 좌표에서만 빼고 원래 좌표로 되돌린다: shield-pii와 같다). */
export function detect(text) {
  const input = String(text);
  if (!input.includes('\u0000')) return detectPlain(input);
  const map = [];
  let src = '';
  for (let i = 0; i < input.length; i++) if (input[i] !== '\u0000') { map.push(i); src += input[i]; }
  map.push(input.length);
  const d = detectPlain(src);
  return { text: input, found: d.found.map(f => ({ ...f, start: map[f.start], end: map[f.end - 1] + 1 })) };
}

const PERSON_TAB = /((?:대표이사명|대표이사|대표자명|대표자|공동대표명|공동대표|창업자명|창업자|대표명|대표|성명|담당자명|담당자) *)\t(?=\s*["“'‘「『]?[가-힣A-Z])/g;
function detectPlain(src) {
  // 정본 규칙은 「[」를 쓰지 않으므로 같은 길이의 사용자 영역 글자로 바꿔 토큰 경계와 섞이지 않게 한다(좌표 1:1)
  // 표에서 붙여 넣은 「공동대표<탭>김민수, 박지훈」은 탭을 「:」로 바꿔 보여 쉼표 뒤 이름까지 잡는다(shield-pii anonymize.rs의 탭 처리와 같다. 길이 그대로)
  const safe = src.replace(/\[/g, BRACKET).replace(PERSON_TAB, '$1:');
  const r = anonymize({ text: safe });
  const byToken = new Map(r.detections.map(d => [d.token, d]));
  const lits = [], tokens = [];
  let at = 0;
  for (const m of r.packet.matchAll(/\[[^\[\]\n]{1,20}\]/g)) {
    if (!byToken.has(m[0])) continue;
    lits.push(r.packet.slice(at, m.index));
    tokens.push(byToken.get(m[0]));
    at = m.index + m[0].length;
  }
  lits.push(r.packet.slice(at));
  const spans = align(safe, lits, tokens.map(t => t.token), tokens.map(t => t.original));
  if (!spans) throw Object.assign(new Error('EGRESS_GUARD_DOWN'), { code: 'EGRESS_GUARD_DOWN' });
  const found = tokens.map((d, i) => {
    const [start, end] = spans[i];
    let kind = d.kind;
    if (kind === 'rrn') {
      const dg = digitsOf(src.slice(start, end));
      if (dg.length === 13) {
        if (dg[6] >= 5 && dg[6] <= 8 && birthGenderOk(dg)) kind = 'frn';
        else if (!birthGenderOk(dg) && corpno(dg)) kind = 'corpno';
      }
    }
    return { kind, start, end, key: d.id };
  });
  // 겹침 판정: 정본 구간은 정렬되어 서로 겹치지 않으므로 이분 탐색(긴 목록에서 제곱 비교 없음)
  const base = found.slice().sort((a, b) => a.start - b.start);
  const overlapsBase = (s, e) => {
    let lo = 0, hi = base.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (base[mid].end <= s) lo = mid + 1; else hi = mid; }
    for (let k = lo; k < base.length && base[k].start < e; k++) if (s < base[k].end && e > base[k].start) return true;
    return false;
  };
  const extra = [];
  const overlaps = (s, e) => overlapsBase(s, e) || extra.some(x => s < x.end && e > x.start);
  const secrets = findSecrets(src);
  for (const h of findChecksum(src)) if (!overlaps(h.start, h.end)) extra.push({ kind: h.kind, start: h.start, end: h.end, key: `${h.kind}\u0001${digitsOf(src.slice(h.start, h.end)).join('')}` });
  // 더 넓은 비밀 자리(PEM 개인 키 블록 · 웹훅 · 봇 토큰)가 안쪽의 메일 · 번호 같은 작은 자리와 겹치면
  // 큰 자리를 버리지 않고 작은 자리들을 흡수해 전체를 가린다. 같거나 더 큰 자리와 겹치면 버린다(shield-pii engine.rs와 같다)
  let all = [...found, ...extra];
  for (const h of secrets) {
    let s = h.start, e = h.end;
    const ov = all.filter(x => x.start < e && x.end > s);
    if (ov.some(x => x.end - x.start >= e - s)) continue;
    for (const x of ov) { s = Math.min(s, x.start); e = Math.max(e, x.end); }
    all = all.filter(x => !ov.includes(x));
    all.push({ kind: 'secret', start: s, end: e, key: `secret\u0001${src.slice(s, e)}` });
  }
  return { text: src, found: all.sort((a, b) => a.start - b.start) };
}

export function summarize(found) {
  const m = new Map();
  for (const f of found) m.set(f.kind, (m.get(f.kind) || 0) + 1);
  return [...m].map(([kind, count]) => ({ kind, label: label(kind), count, sensitivity: sensitivity(kind) }));
}

// ───────────── 풀 ─────────────
const pools = { gateway: new Map(), clipboard: new Map() };
const now = () => Date.now();
const hex = n => randomBytes(n).toString('hex');
const clipKey = (member, compartment) => `${member}\u0000${compartment}`;
/* 만료 청소: 접근할 때만이 아니라 가장 이른 만료 시각에 타이머를 걸어 쉬는 동안에도 대응표를 RAM에서 지운다.
   타이머는 unref라 프로세스 종료를 붙잡지 않는다. 만료 · 연장 · 삭제 때마다 다시 건다. */
let sweepTimer = null;
let sweepAt = Infinity;
function schedule() {
  let earliest = Infinity;
  for (const p of [pools.gateway, pools.clipboard]) for (const e of p.values()) if (e.expires < earliest) earliest = e.expires;
  if (earliest === sweepAt && sweepTimer) return;
  if (sweepTimer) { clearTimeout(sweepTimer); sweepTimer = null; }
  sweepAt = earliest;
  if (earliest === Infinity) return;
  sweepTimer = setTimeout(() => { sweepTimer = null; sweepAt = Infinity; purge(); }, Math.max(0, Math.min(earliest - now(), 0x7fffffff)) + 5);
  sweepTimer.unref?.();
}
function purge() {
  const t = now();
  for (const p of [pools.gateway, pools.clipboard]) for (const [k, e] of p) if (e.expires <= t) { wipeEntry(e); p.delete(k); }
  schedule();
}
function wipeEntry(e) { for (const c of e.calls) { c.map.clear(); c.segments.length = 0; } e.calls.length = 0; }
const nonces = e => e.calls.map(c => c.nonce);
const lookup = (e, tok) => { for (const c of e.calls) if (c.map.has(tok)) return c.map.get(tok); return undefined; };

function scopeOf(req, mode) {
  if (mode === 'clipboard' || mode === 'preview') {
    const { member, compartment } = req;
    if (typeof member !== 'string' || typeof compartment !== 'string' || !member || !compartment || member.length > 128 || compartment.length > 128) return null;
    return { kind: 'clipboard', member, compartment };
  }
  if (mode === 'gateway' || mode === 'strict') return { kind: 'gateway', handle: typeof req.handle === 'string' ? req.handle : null };
  return null;
}

/* 가림 전 작업 글(shield-pii engine.rs prepare와 같다). 특수 자리는 「자리(좌표)」로 기억해 두므로
   입력에 미리 넣어 둔 ESC · KEEP 글자로 보존 센티넬 차례를 흔들 수 없다.
   - 활성 넌스 센티넬 → 작업 글에 KEEP 한 글자(keep)
   - 모르는 「⟪PII」 리터럴의 「⟪」 → ESC(esc)
   - 입력에 원래 있던 ESC → ESC(userEsc, 내보낼 때 ESC ESC) */
function prepare(t, active, known = () => true) {
  let work = '';
  const subs = [];
  let escaped = 0, preserved = 0, at = 0;
  const plain = seg => {
    for (let i = 0; i < seg.length; i++) {
      const ch = seg[i];
      if (ch === '⟪' && seg.startsWith('⟪PII', i)) { subs.push([work.length, 'esc']); work += ESC; escaped++; }
      else if (ch === ESC) { subs.push([work.length, 'userEsc']); work += ESC; }
      else work += ch;
    }
  };
  for (const m of t.matchAll(SENTINEL)) {
    if (!active.includes(m[1]) || !known(m[0])) continue;
    plain(t.slice(at, m.index));
    subs.push([work.length, 'keep', m[0]]);
    work += KEEP;
    preserved++;
    at = m.index + m[0].length;
  }
  plain(t.slice(at));
  return { work, subs, escaped, preserved };
}

/* 작업 글 [from, to)를 내보낸다. asOriginal이면 원문 표기로, 아니면 바깥 표기로. 보존 센티넬은 seq에 차례대로 적는다 */
function emit(p, from, to, cur, asOriginal, seq) {
  let out = '', at = from;
  while (cur.si < p.subs.length && p.subs[cur.si][0] < to) {
    const [pos, kind, value] = p.subs[cur.si++];
    if (pos < at) continue;
    out += p.work.slice(at, pos);
    if (kind === 'keep') { out += value; if (!asOriginal) seq.push([value, null]); }
    else if (kind === 'esc') out += asOriginal ? '⟪' : ESC;
    else out += asOriginal ? ESC : ESC + ESC;
    at = pos + 1;
  }
  return out + p.work.slice(at, to);
}

function mask(texts, scope, strict) {
  if (texts.reduce((a, t) => a + t.length, 0) > MAX_TEXT_CHARS) return { ok: false, error: 'TEXT_TOO_LARGE' };
  purge();
  let handle, active, entry = null;
  if (scope.kind === 'gateway') {
    if (scope.handle) {
      const e = pools.gateway.get(scope.handle);
      if (!e) return { ok: false, error: 'UNKNOWN_HANDLE' };
      handle = scope.handle; active = nonces(e); entry = e;
    } else { do handle = `g-${hex(12)}`; while (pools.gateway.has(handle)); active = []; }
  } else {
    handle = `c-${createHash('sha256').update(clipKey(scope.member, scope.compartment)).digest('hex').slice(0, 16)}`;
    entry = pools.clipboard.get(clipKey(scope.member, scope.compartment)) || null;
    active = nonces(entry || { calls: [] });
  }
  // 활성 넌스라도 현재 대응표에 정확히 등록된 토큰만 보존한다(넌스만 맞춘 위조 센티넬은 리터럴로 이스케이프)
  const known = tok => !!entry && lookup(entry, tok) !== undefined;
  let nonce;
  do nonce = hex(4); while (active.includes(nonce));
  const call = { id: hex(8), nonce, map: new Map(), segments: [] };
  const byKey = new Map(), counters = new Map();
  const allFound = [], outs = [];
  let escaped = 0, preserved = 0;
  for (const t of texts) {
    const pr = prepare(t, active, known);
    escaped += pr.escaped;
    preserved += pr.preserved;
    let det;
    try { det = detect(pr.work); } catch { return { ok: false, error: 'EGRESS_GUARD_DOWN' }; }
    const cur = { si: 0 };
    const seq = [], scratch = [];
    let out = '', at = 0;
    for (const f of det.found) {
      if (f.start < at) continue;
      out += emit(pr, at, f.start, cur, false, seq);
      const orig = emit(pr, f.start, f.end, cur, true, scratch);
      let tok = byKey.get(f.key);
      if (!tok) {
        const n = (counters.get(f.kind) || 0) + 1;
        counters.set(f.kind, n);
        tok = `⟪PII_${nonce}:${label(f.kind)}:${n}⟫`;
        call.map.set(tok, orig);
        byKey.set(f.key, tok);
      }
      out += tok;
      seq.push([tok, orig]);
      at = f.end;
    }
    out += emit(pr, at, pr.work.length, cur, false, seq);
    // strict: 출력 차례대로의 기대 토큰(보존 센티넬 포함)과 자리별 원래 표기, 원문 조각
    if (strict) call.segments.push({ tokens: seq.map(x => x[0]), surfaces: seq.map(x => x[1]), original: t });
    allFound.push(...det.found);
    outs.push(out);
  }
  if (scope.kind === 'gateway') {
    if (!pools.gateway.has(handle)) pools.gateway.set(handle, { calls: [], expires: now() + GATEWAY_TTL_MS, extended: false });
    pools.gateway.get(handle).calls.push(call);
  } else {
    const k = clipKey(scope.member, scope.compartment);
    if (!pools.clipboard.has(k)) pools.clipboard.set(k, { calls: [], expires: now() + CLIPBOARD_TTL_MS, extended: false });
    pools.clipboard.get(k).calls.push(call);
  }
  schedule();
  return { ok: true, texts: outs, handle, nonce, callId: call.id, found: allFound, escaped, preserved };
}

const brokenLiteral = s => s.replace(SENTINEL, '').includes('⟪PII');
/* 바깥 표기 → 원래 표기: ESC ESC → ESC, ESC PII → ⟪PII, 그 밖의 ESC는 그대로. 왼쪽부터 한 번만 읽는다 */
function unescape(s) {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === ESC) {
      if (s[i + 1] === ESC) { out += ESC; i++; continue; }
      if (s.startsWith('PII', i + 1)) { out += '⟪'; continue; }
    }
    out += s[i];
  }
  return out;
}
/* 센티넬 사이 글은 되돌려 풀고 센티넬은 value가 주는 값으로 바꾼다 */
function restoreWith(t, value) {
  let out = '', at = 0, restored = 0, unknown = 0;
  for (const m of t.matchAll(SENTINEL)) {
    out += unescape(t.slice(at, m.index));
    const v = value(m[0]);
    if (v === undefined || v === null) { unknown++; out += m[0]; } else { restored++; out += v; }
    at = m.index + m[0].length;
  }
  return { text: out + unescape(t.slice(at)), restored, unknown };
}

const entryOf = scope => (scope.kind === 'gateway' ? (scope.handle ? pools.gateway.get(scope.handle) : undefined) : pools.clipboard.get(clipKey(scope.member, scope.compartment)));
const effectiveMode = (mode, entry, callId) => (mode === 'gateway' && typeof callId === 'string' && entry?.calls.some(c => c.id === callId && c.segments.length) ? 'strict' : mode);
function unmask(texts, mode, scope, segment, callId) {
  purge();
  const entry = entryOf(scope);
  if (!entry) {
    if (mode === 'clipboard') {
      let unknown = 0;
      const out = texts.map(t => { const r = restoreWith(t, () => undefined); unknown += r.unknown; return r.text; });
      return { ok: true, texts: out, restored: 0, unknown, fallback: [] };
    }
    return { ok: false, error: 'EGRESS_UNMASK_FAILED' };
  }
  // strict로 가린 호출의 callId면 요청 모드가 gateway(또는 생략)여도 strict 규칙을 건다
  mode = effectiveMode(mode, entry, callId);
  // strict는 mask 호출 하나(callId)에 묶는다. 없으면 그 handle의 strict 호출이 하나뿐일 때만 쓴다(다른 문서 A · B 교차 복원 차단)
  let bound = null;
  if (mode === 'strict') {
    if (typeof callId === 'string') bound = entry.calls.find(c => c.id === callId) || null;
    else {
      const stricts = entry.calls.filter(c => c.segments.length);
      bound = stricts.length === 1 ? stricts[0] : null;
    }
    if (!bound) return { ok: false, error: 'EGRESS_UNMASK_FAILED' };
  }
  if (bound) {
    // 조각 수와 번호가 묶인 호출과 맞아야 한다(shield-pii engine.rs와 같다). 일부만 · 더 많이 보내면 닫힌 실패
    const n = bound.segments.length;
    if (segment === undefined ? texts.length !== n : texts.length !== 1 || segment < 0 || segment >= n) return { ok: false, error: 'EGRESS_UNMASK_FAILED' };
  }
  const ns = nonces(entry);
  const out = [], fallback = [];
  let restored = 0, unknown = 0;
  for (let i = 0; i < texts.length; i++) {
    const t = texts[i];
    if (mode !== 'clipboard' && brokenLiteral(t)) return { ok: false, error: 'EGRESS_UNMASK_FAILED' };
    const toks = [...t.matchAll(SENTINEL)].map(m => m[0]);
    if (mode !== 'clipboard') {
      for (const tok of toks) {
        const n = SENTINEL_ONE.exec(tok)[1];
        if (!ns.includes(n) || lookup(entry, tok) === undefined) return { ok: false, error: 'EGRESS_UNMASK_FAILED' };
      }
    }
    if (bound) {
      const seg = bound.segments[segment ?? i];
      if (!seg) return { ok: false, error: 'EGRESS_UNMASK_FAILED' };
      if (toks.length !== seg.tokens.length || toks.some((x, j) => x !== seg.tokens[j])) {
        // 차례가 어긋나면 원문 조각으로 되돌린다. 원문 안의 활성 센티넬(앞 턴에서 보존한 것)도 원래 값으로 푼다
        fallback.push(i);
        out.push(seg.original.replace(SENTINEL, m => { const v = ns.includes(SENTINEL_ONE.exec(m)[1]) ? lookup(entry, m) : undefined; return v === undefined ? m : v; }));
        continue;
      }
      let k = 0;
      const r = restoreWith(t, tok => { const v = seg.surfaces[k] ?? lookup(entry, tok); k++; return v; });
      restored += r.restored; unknown += r.unknown;
      out.push(r.text);
      continue;
    }
    const r = restoreWith(t, tok => lookup(entry, tok));
    restored += r.restored; unknown += r.unknown;
    out.push(r.text);
  }
  return { ok: true, texts: out, restored, unknown, fallback };
}

export function clearHandle(h) { const e = pools.gateway.get(h); if (e) wipeEntry(e); const r = pools.gateway.delete(h); schedule(); return r; }
export function clearClipboard(member, compartment) { const k = clipKey(member, compartment); const e = pools.clipboard.get(k); if (e) wipeEntry(e); const r = pools.clipboard.delete(k); schedule(); return r; }
/* 한 회원의 모든 칸 클립보드 풀만 비운다(다른 회원 · 게이트웨이 풀 불간섭) */
export function clearMember(member) {
  let n = 0;
  for (const [k, e] of pools.clipboard) if (k.startsWith(clipKey(member, ''))) { wipeEntry(e); pools.clipboard.delete(k); n++; }
  schedule();
  return n;
}
export function clearAll() {
  const n = [pools.gateway.size, pools.clipboard.size];
  for (const p of [pools.gateway, pools.clipboard]) { for (const e of p.values()) wipeEntry(e); p.clear(); }
  schedule();
  return n;
}
/* 시험 전용 훅(IPC · run 명령으로는 닿지 않는다): 클립보드 풀 만료를 앞당긴다 */
export const testHooks = Object.freeze({
  setClipboardLeft(member, compartment, leftMs) {
    const e = pools.clipboard.get(clipKey(member, compartment));
    if (!e) return false;
    e.expires = now() + Math.max(0, Number(leftMs) || 0);
    schedule();
    return true;
  },
  timerArmed: () => sweepTimer !== null,
  rawPoolSizes: () => [pools.gateway.size, pools.clipboard.size],
});

// ───────────── URL 기본 안전 규칙(shield-core url.rs와 같은 표) ─────────────
export const SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'is.gd', 'ow.ly', 'buly.kr', 'me2.do', 'vo.la', 'han.gl', 'url.kr', 't.ly', 'cutt.ly', 'rebrand.ly', 'shorturl.at', 'rb.gy', 'tiny.cc'];
export const RISKY_TLDS = ['zip', 'mov', 'xyz', 'top', 'click', 'country', 'gq', 'tk', 'ml', 'cf', 'ga', 'work', 'support', 'rest', 'cam', 'icu', 'buzz', 'monster', 'cyou', 'sbs'];
const TWO_LEVEL = ['co.kr', 'or.kr', 'go.kr', 'ac.kr', 'ne.kr', 're.kr', 'pe.kr', 'mil.kr', 'co.uk', 'org.uk', 'com.au', 'co.jp', 'com.cn', 'com.br'];
export const BRANDS = [
  ['naver', ['naver.com', 'naver.net', 'navercorp.com']], ['kakao', ['kakao.com', 'kakaocorp.com', 'kakaobank.com', 'kakaopay.com', 'daum.net']], ['kakaopay', ['kakaopay.com']], ['kakaobank', ['kakaobank.com']],
  ['google', ['google.com', 'google.co.kr', 'googleapis.com', 'gstatic.com', 'youtube.com']], ['apple', ['apple.com', 'icloud.com']], ['microsoft', ['microsoft.com', 'live.com', 'office.com', 'microsoftonline.com', 'outlook.com']],
  ['paypal', ['paypal.com']], ['amazon', ['amazon.com', 'amazon.co.jp', 'amazonaws.com']], ['coupang', ['coupang.com']], ['tossbank', ['tossbank.com']], ['toss', ['toss.im', 'tossbank.com', 'tosspayments.com']],
  ['kbstar', ['kbstar.com', 'kbcard.com']], ['shinhan', ['shinhan.com', 'shinhancard.com']], ['wooribank', ['wooribank.com', 'wooricard.com']], ['hanabank', ['hanabank.com', 'hanacard.co.kr']], ['nonghyup', ['nonghyup.com', 'nhbank.com']],
  ['samsung', ['samsung.com', 'samsungcard.com']], ['hometax', ['hometax.go.kr']], ['epost', ['epost.go.kr', 'epost.kr']], ['police', ['police.go.kr']], ['instagram', ['instagram.com']], ['facebook', ['facebook.com', 'fb.com']], ['netflix', ['netflix.com']],
];
export const KNOWN_SCHEMES = ['javascript', 'data', 'vbscript', 'file', 'blob', 'about', 'intent', 'jar', 'view-source', 'mailto', 'tel', 'sms', 'ms-msdt', 'search-ms',
  'ms-search', 'ms-officecmd', 'ms-excel', 'ms-word', 'ms-powerpoint', 'ms-settings', 'ms-appinstaller', 'shell', 'res', 'mhtml', 'livescript',
  'chrome', 'chrome-extension', 'edge', 'filesystem', 'http', 'https', 'ftp', 'ws', 'wss'];
export const MAX_URLS = 500;
const HIER_SCHEMES = ['http', 'https', 'ftp', 'ws', 'wss'];
const DANGEROUS_SCHEMES = ['javascript', 'data', 'vbscript', 'file'];
/* 스킴: 알려진 스킴이거나 뒤가 「//」일 때만 스킴으로 본다(「example.com:8080」 「localhost:3000」의 host:port를 스킴으로 오인하지 않는다) */
function schemeOf(t) {
  const i = t.indexOf(':');
  if (i <= 0) return null;
  const cand = t.slice(0, i);
  if (!/^[A-Za-z][A-Za-z0-9+.-]*$/.test(cand)) return null;
  const lower = cand.toLowerCase(), rest = t.slice(i + 1);
  return KNOWN_SCHEMES.includes(lower) || rest.startsWith('//') ? [lower, rest] : null;
}
/* 호스트 %xx 풀기(UTF-8). 잘못된 %나 깨진 UTF-8이면 null(닫힌 실패) */
function percentDecodeHost(h) {
  if (!h.includes('%')) return h;
  if (/%(?![0-9A-Fa-f]{2})/.test(h)) return null;
  try { return decodeURIComponent(h); } catch { return null; }
}
/* WHATWG 금지 호스트 글자(C0 제어 · 공백 · #%/:<>?@[\]^| · DEL). shield-core url.rs forbidden_host_char와 같다 */
const FORBIDDEN_HOST = /[\u0000-\u0020\u007f#%/:<>?@[\\\]^|]/;
/* WHATWG 전처리: 앞뒤 C0 제어 글자 · 공백(<= 0x20)을 걷고, 안쪽 탭 · 줄바꿈(\t \n \r)은 브라우저처럼 지운다 */
export function normalizeUrlInput(raw) {
  return String(raw).replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, '').replace(/[\t\n\r]/g, '');
}
/* 브라우저의 호스트 폭 정규화(UTS 46): 전각 ASCII는 ASCII로, 한중일 점(。 ｡)은 「.」으로. shield-core url.rs normalize_host_width와 같다 */
const normalizeHostWidth = h => h.replace(/[\u3002\uff61]/g, '.').replace(/[\uff01-\uff5e]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
/* 포트는 비었거나 0~65535 10진수만 */
const validPort = p => p === '' || (/^[0-9]{1,5}$/.test(p) && Number(p) <= 65535);
/* 해석 결과: { scheme, userinfo, host, port } 또는 null(이상 호스트 · 닫는 「]」 없음 · 빈 호스트 등 → checkUrl이 block) */
export function parseUrl(raw) {
  const t = normalizeUrlInput(raw);
  // 날것 UNC(\\server\share) · 장치 경로(\\?\ · \\.\) · 드라이브 경로(C:\)는 스킴 해석보다 먼저 막는다(file: 과 같게 위험 스킴으로 본다)
  if (/^\\[\\/]|^[\\/]\\|^[\\/]{2}[.?][\\/]|^[A-Za-z]:[\\/]/.test(t)) return { scheme: 'file', userinfo: false, host: '', port: null };
  const s = schemeOf(t);
  const [scheme, rest0] = s || ['https', t];
  const special = HIER_SCHEMES.includes(scheme);
  // postgres:// · sftp:// · smb://처럼 「//」 권한 부분이 있는 비웹 스킴도 자격 증명 · 사설망 · 숨긴 IP를 웹 스킴과 같게 본다.
  // 위험 스킴은 호스트와 상관없이 막으므로 권한 부분을 읽지 않는다(shield-core url.rs parse와 같다)
  const authority = !special && !DANGEROUS_SCHEMES.includes(scheme) && rest0.startsWith('//');
  if (!special && !authority) return { scheme, userinfo: false, host: '', port: null };
  // 브라우저처럼 특수 스킴에서는 「/」와 「\」를 같은 구분자로 본다(http:\\127.0.0.1\x). 비웹 스킴은 「//」 하나만 걷고 「\」는 구분자가 아니다
  const rest = special ? rest0.replace(/^[/\\]+/, '') : rest0.slice(2);
  const authEnd = rest.search(special ? /[/\\?#]/ : /[/?#]/);
  const auth = authEnd < 0 ? rest : rest.slice(0, authEnd);
  const at = auth.lastIndexOf('@');
  const userinfo = at >= 0, hostport = at >= 0 ? auth.slice(at + 1) : auth;
  // 비웹 스킴은 빈 호스트(foo:///path)를 허용한다(자격 증명이 있으면 그대로 알린다)
  if (!special && !hostport) return { scheme, userinfo, host: '', port: null };
  let host, port = null;
  if (hostport.startsWith('[')) {
    const end = hostport.indexOf(']');
    if (end < 0) return null;
    host = `[${hostport.slice(1, end)}]`;
    const p = hostport.slice(end + 1);
    if (p && !p.startsWith(':')) return null;
    if (p.startsWith(':')) port = p.slice(1);
  } else {
    const c = hostport.lastIndexOf(':');
    if (c >= 0) { host = hostport.slice(0, c); port = hostport.slice(c + 1); } else host = hostport;
    host = percentDecodeHost(host);
    if (host === null) return null;
    host = normalizeHostWidth(host);
    if (FORBIDDEN_HOST.test(host)) return null;
  }
  if (port !== null && !validPort(port)) return null;
  host = host.replace(/\.+$/, '').toLowerCase();
  // 빈 호스트(https://) · 빈 대괄호([])는 닫힌 실패
  if (!host || host === '[]') return null;
  return { scheme, userinfo, host, port: port || null };
}
/* IPv4 한 칸: 0x 16진 · 0 시작 8진 · 10진(WHATWG 주소 파서와 같다). 값이 32비트를 넘으면 Infinity */
function ipv4Number(p) {
  let digits = p, radix = 10;
  if (/^0x/i.test(p)) { digits = p.slice(2); radix = 16; } else if (p.length > 1 && p.startsWith('0')) { digits = p.slice(1); radix = 8; }
  if (!digits) return radix === 10 ? null : 0;
  const ok = radix === 16 ? /^[0-9a-fA-F]+$/ : radix === 8 ? /^[0-7]+$/ : /^[0-9]+$/;
  if (!ok.test(digits)) return null;
  let v = 0;
  for (const c of digits) { v = v * radix + parseInt(c, radix); if (v > 0xffffffff) return Infinity; }
  return v;
}
/* 축약 · 진법 섞인 IPv4(127.1 · 192.168.1 · 0 · 0x7f.1 · 2130706433)까지 표준 주소 파서처럼 32비트로 푼다.
   돌려주는 것: null(IPv4 아님) | { error: true } | { ip: [a,b,c,d], obfuscated } */
export function parseIpv4(host) {
  const parts = host.split('.');
  if (parts.length > 1 && parts[parts.length - 1] === '') parts.pop();
  const last = parts[parts.length - 1];
  // 숫자로만 됐지만 8진수로 읽히지 않는 끝 라벨(192.168.1.09)도 도메인이 아니라 잘못된 IPv4다
  if (!last || (ipv4Number(last) === null && !/^[0-9]+$/.test(last))) return null;
  if (parts.length > 4 || parts.some(p => !p)) return { error: true };
  const nums = [];
  for (const p of parts) { const v = ipv4Number(p); if (v === null) return { error: true }; nums.push(v); }
  const n = nums.length;
  if (nums.slice(0, n - 1).some(x => x > 255)) return { error: true };
  if (nums[n - 1] >= 2 ** (8 * (5 - n))) return { error: true };
  let v = nums[n - 1];
  for (let i = 0; i < n - 1; i++) v += nums[i] * 2 ** (8 * (3 - i));
  const ip = [Math.floor(v / 2 ** 24) & 255, Math.floor(v / 2 ** 16) & 255, Math.floor(v / 2 ** 8) & 255, v & 255];
  const standard = n === 4 && parts.every(p => p.length <= 3 && /^[0-9]+$/.test(p) && (p.length === 1 || !p.startsWith('0')));
  return { ip, obfuscated: !standard };
}
function v6Groups(s) {
  if (!s) return [];
  const parts = s.split(':');
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.includes('.')) {
      if (i !== parts.length - 1) return null;
      const segs = p.split('.');
      if (segs.length !== 4) return null;
      const b = [];
      for (const sg of segs) {
        if (!sg || sg.length > 3 || !/^[0-9]+$/.test(sg) || (sg.length > 1 && sg.startsWith('0'))) return null;
        const v = Number(sg);
        if (v > 255) return null;
        b.push(v);
      }
      out.push((b[0] << 8) | b[1], (b[2] << 8) | b[3]);
    } else {
      if (!p || p.length > 4 || !/^[0-9a-fA-F]+$/.test(p)) return null;
      out.push(parseInt(p, 16));
    }
  }
  return out;
}
/* 128비트 IPv6 표준 파서([0:0:0:0:0:0:0:1] · [0::1] · [::ffff:127.0.0.1]). 8개 16비트 묶음 또는 null */
export function parseIpv6(host) {
  if (!host.startsWith('[') || !host.endsWith(']')) return null;
  const x = host.slice(1, -1);
  if (!x || x.includes('%')) return null;
  const i = x.indexOf('::');
  let head = x, tail = '', compressed = false;
  if (i >= 0) {
    if (x.slice(i + 2).includes('::')) return null;
    head = x.slice(0, i); tail = x.slice(i + 2); compressed = true;
  }
  const h = v6Groups(head), t = v6Groups(tail);
  if (!h || !t) return null;
  if (!compressed) return h.length === 8 ? h : null;
  if (h.length + t.length > 7) return null;
  const out = new Array(8).fill(0);
  h.forEach((g, k) => { out[k] = g; });
  t.forEach((g, k) => { out[8 - t.length + k] = g; });
  return out;
}
const privateV4 = ip => ip[0] === 10 || ip[0] === 127 || ip[0] === 0 || (ip[0] === 169 && ip[1] === 254) || (ip[0] === 192 && ip[1] === 168)
  || (ip[0] === 172 && ip[1] >= 16 && ip[1] <= 31) || (ip[0] === 100 && ip[1] >= 64 && ip[1] <= 127) || (ip[0] === 198 && (ip[1] === 18 || ip[1] === 19)) || ip[0] >= 224;
function classifyV6(g) {
  const v4 = (a, b) => [a >> 8, a & 255, b >> 8, b & 255];
  if (g.slice(0, 7).every(x => x === 0) && g[7] <= 1) return 'private';
  const mapped = g.slice(0, 5).every(x => x === 0) && (g[5] === 0xffff || g[5] === 0);
  const translated = g.slice(0, 4).every(x => x === 0) && g[4] === 0xffff && g[5] === 0;
  const nat64 = g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every(x => x === 0);
  if (mapped || translated || nat64) return privateV4(v4(g[6], g[7])) ? 'embedded-private' : 'embedded-public';
  const f = g[0];
  if ((f & 0xfe00) === 0xfc00 || (f & 0xffc0) === 0xfe80 || (f & 0xffc0) === 0xfec0 || (f & 0xff00) === 0xff00) return 'private';
  return 'public';
}
export function canonicalV6(g) {
  let best = -1, bestLen = 0, i = 0;
  while (i < 8) {
    if (g[i] === 0) { const s = i; while (i < 8 && g[i] === 0) i++; if (i - s > bestLen && i - s >= 2) { best = s; bestLen = i - s; } } else i++;
  }
  const hexs = r => r.map(x => x.toString(16)).join(':');
  return best < 0 ? hexs(g) : `${hexs(g.slice(0, best))}::${hexs(g.slice(best + bestLen))}`;
}
export function registrable(host) {
  const l = host.split('.');
  if (l.length >= 3 && TWO_LEVEL.includes(l.slice(-2).join('.'))) return l.slice(-3).join('.');
  return l.length >= 2 ? l.slice(-2).join('.') : host;
}
const skeleton = s => [...s.replaceAll('rn', 'm').replaceAll('vv', 'w')].map(c => ({ 0: 'o', 1: 'l', i: 'l', '|': 'l', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b' })[c] ?? c).join('');
export function editDistance(a, b) {
  a = [...a]; b = [...b];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] !== b[j - 1] ? 1 : 0));
    prev = cur;
  }
  return prev[b.length];
}
const scriptOf = c => { const u = c.codePointAt(0); return (u >= 0x41 && u <= 0x5a) || (u >= 0x61 && u <= 0x7a) || (u >= 0xc0 && u <= 0x24f) ? 1 : u >= 0x370 && u <= 0x3ff ? 2 : u >= 0x400 && u <= 0x4ff ? 3 : (u >= 0xac00 && u <= 0xd7a3) || (u >= 0x1100 && u <= 0x11ff) || (u >= 0x3130 && u <= 0x318f) ? 4 : 0; };
export function checkUrl(raw) {
  const block = [], caution = [];
  const p = parseUrl(raw);
  // 해석 불가(이상 호스트 · 닫는 「]」 없음 · 빈 호스트 등)는 안전 쪽으로 막는다(닫힌 실패)
  if (!p) return { verdict: 'block', reasons: ['URL_UNPARSEABLE'] };
  if (DANGEROUS_SCHEMES.includes(p.scheme)) block.push('DANGEROUS_SCHEME');
  else if (p.scheme === 'http' || p.scheme === 'ws') caution.push('INSECURE_HTTP');
  else if (!(p.scheme === 'https' || p.scheme === 'wss')) caution.push('UNUSUAL_SCHEME');
  // 자격 증명은 호스트가 비어 있어도(redis://user:pw@/0) 알린다
  if (!block.length && p.userinfo) block.push('CREDENTIALS_IN_URL');
  if (block.includes('DANGEROUS_SCHEME') || !p.host) return { verdict: block.length ? 'block' : 'caution', reasons: [...block, ...caution] };
  if (p.port && p.port !== '80' && p.port !== '443') caution.push('UNUSUAL_PORT');
  const host = p.host;
  const v4 = host.startsWith('[') ? null : parseIpv4(host);
  if (v4) {
    if (v4.error) block.push('OBFUSCATED_IP', 'URL_UNPARSEABLE');
    else {
      if (v4.obfuscated) block.push('OBFUSCATED_IP');
      if (privateV4(v4.ip)) block.push('PRIVATE_NETWORK');
      else if (!v4.obfuscated) caution.push('IP_LITERAL_HOST');
    }
  } else if (host.startsWith('[')) {
    const g = parseIpv6(host);
    if (!g) block.push('URL_UNPARSEABLE'); // 대괄호 안이 올바른 IPv6가 아니면 닫힌 실패
    else {
      const written = host.slice(1, -1);
      const cls = classifyV6(g);
      if (cls === 'private') { if (canonicalV6(g) !== written) block.push('OBFUSCATED_IP'); block.push('PRIVATE_NETWORK'); }
      else if (cls === 'embedded-private') block.push('OBFUSCATED_IP', 'PRIVATE_NETWORK');
      else if (cls === 'embedded-public') block.push('OBFUSCATED_IP');
      else caution.push('IP_LITERAL_HOST');
    }
  } else if (host === 'localhost' || ['.localhost', '.local', '.internal', '.lan', '.home.arpa', '.corp'].some(s => host.endsWith(s))) block.push('PRIVATE_NETWORK');
  else {
    if (/[^\x00-\x7f]/.test(host)) {
      const scripts = new Set([...host].map(scriptOf).filter(Boolean));
      if (scripts.size > 1 && (scripts.has(2) || scripts.has(3))) block.push('MIXED_SCRIPT_HOMOGRAPH'); else caution.push('IDN_HOMOGRAPH');
    }
    if (host.split('.').some(l => l.startsWith('xn--'))) caution.push('PUNYCODE');
    const reg = registrable(host), tld = host.split('.').pop();
    if (SHORTENERS.includes(reg) || SHORTENERS.includes(host)) caution.push('URL_SHORTENER');
    if (RISKY_TLDS.includes(tld)) caution.push('RISKY_TLD');
    const official = doms => doms.some(d => reg === d || host === d || host.endsWith(`.${d}`));
    const lab = reg.split('.')[0], parts = lab.split('-');
    let lookalike = false, contained = false, trick = false;
    for (const [brand, doms] of BRANDS) {
      if (official(doms)) continue;
      if (doms.some(d => host.startsWith(`${d}.`) || host.includes(`.${d}.`))) trick = true;
      const blen = Buffer.byteLength(brand);
      const near = s => { const d = editDistance(s, brand); return (blen >= 8 && d >= 1 && d <= 2) || (blen >= 5 && blen < 8 && d === 1); };
      // 양쪽을 같은 골격으로 정규화해 비교한다(sh1nh4n · p0l1ce · n3tfl1x · m1cr0s0ft: 상표 쪽 i도 l로 바뀐다)
      const sb = skeleton(brand);
      if (lab !== brand && (skeleton(lab) === sb || near(lab) || parts.some(x => x !== brand && (skeleton(x) === sb || near(x))))) lookalike = true;
      else if (lab === brand || parts.includes(brand) || (blen >= 5 && lab.includes(brand))) contained = true;
    }
    if (trick) block.push('BRAND_SUBDOMAIN_TRICK');
    if (lookalike) block.push('LOOKALIKE_BRAND'); else if (contained) caution.push('BRAND_IN_UNRELATED_DOMAIN');
  }
  return { verdict: block.length ? 'block' : caution.length ? 'caution' : 'safe', reasons: [...block, ...caution] };
}
/* 권한 부분에서 자격 증명이 차지하는 범위([시작, @ 자리]) 또는 null. 비밀번호에 / ? #을 그대로 써서 권한 부분이 일찍 끝난 주소는
   「:」 뒤가 포트가 아닌 것으로 알아보고 마지막 @까지 가린다(shield-core url.rs userinfo_span과 같다) */
function userinfoSpan(t, from) {
  const lastAt = x => Math.max(x.lastIndexOf('@'), x.lastIndexOf('\uff20'));
  const start = from + /^[/\\]*/.exec(t.slice(from))[0].length;
  const after = t.slice(start), e = after.search(/[/\\?#]/);
  const auth = e < 0 ? after : after.slice(0, e);
  let i = lastAt(auth);
  if (i < 0) {
    const c = auth.lastIndexOf(':');
    if (auth.startsWith('[') || c < 0 || validPort(auth.slice(c + 1))) return null;
    i = lastAt(after);
  }
  return i < 0 ? null : [start, start + i];
}
/* user:pass@ 자격 증명 부분을 ***@로 바꾼 주소(전처리한 입력 기준, shield-core url.rs redact_userinfo와 같다).
   해석 실패 · 비웹 스킴(postgresql://) · 다른 주소 안에 든 ://user:pass@까지 모두 가린다. 없으면 전처리한 주소를 그대로 돌려준다 */
export function redactUserinfo(raw) {
  const t = normalizeUrlInput(raw);
  const s = schemeOf(t);
  const lead = s ? (HIER_SCHEMES.includes(s[0]) ? t.length - s[1].length : null) : t.includes('://') ? null : 0;
  const spans = lead === null ? [] : [userinfoSpan(t, lead)];
  for (const m of t.matchAll(/:\/\//g)) spans.push(userinfoSpan(t, m.index + 3));
  let out = '', cur = 0, last = -1;
  for (const [b, e] of spans.filter(Boolean).sort((x, y) => x[0] - y[0] || x[1] - y[1])) {
    if (b >= cur && b !== last) out += `${t.slice(cur, b)}***`;
    last = b;
    cur = Math.max(cur, e);
  }
  return out + t.slice(cur);
}
/* 한 번에 500개까지(shield-core url.rs MAX_URLS). 넘으면 잘라 내지 않고 TOO_MANY_URLS로 거절한다(일부만 검사하고 안전처럼 보이지 않게) */
export function checkUrls(urls) {
  const list = Array.isArray(urls) ? urls : [];
  if (list.length > MAX_URLS) return { ok: false, error: 'TOO_MANY_URLS', limit: MAX_URLS, count: list.length };
  // 문자열이 아닌 원소를 건너뛰거나 글자로 바꿔 읽지 않는다(네이티브와 같게 전체 거절)
  if (!list.every(u => typeof u === 'string')) return { ok: false, error: 'INVALID_ARGUMENT' };
  // 판정 사유와 상관없이(해석 실패 · 비웹 스킴 포함) 자격 증명이 든 주소는 결과에 원문(비밀번호)을 남기지 않는다
  return { ok: true, results: list.map(u => { const red = redactUserinfo(u); return { url: red === normalizeUrlInput(u) ? u : red, ...checkUrl(u) }; }) };
}

// ───────────── 명령 입구(네이티브 run과 같은 모양) ─────────────
function textsOf(req) {
  if (Array.isArray(req.segments)) return req.segments.every(x => typeof x === 'string') ? [req.segments.slice(), true] : null;
  return typeof req.text === 'string' ? [[req.text], false] : null;
}
export function run(req = {}) {
  switch (req.op) {
    case 'pii-mask': {
      const t = textsOf(req);
      if (!t) return { ok: false, error: 'INVALID_ARGUMENT' };
      const mode = req.mode || 'gateway', scope = scopeOf(req, mode);
      if (!scope) return { ok: false, error: 'INVALID_ARGUMENT' };
      const m = mask(t[0], scope, mode === 'strict');
      if (!m.ok) return m;
      const v = { ok: true, handle: m.handle, nonce: m.nonce, callId: m.callId, found: summarize(m.found), count: m.found.length, escaped: m.escaped, preserved: m.preserved };
      if (t[1]) v.segments = m.texts; else v.masked = m.texts[0];
      return v;
    }
    case 'pii-unmask': {
      const t = textsOf(req);
      if (!t) return { ok: false, error: 'INVALID_ARGUMENT' };
      const mode = req.mode || 'gateway', scope = scopeOf(req, mode === 'preview' ? 'clipboard' : mode);
      if (!scope) return { ok: false, error: 'INVALID_ARGUMENT' };
      const segment = Number.isInteger(req.segment) && req.segment >= 0 ? req.segment : undefined;
      const callId = typeof req.callId === 'string' ? req.callId : undefined;
      purge();
      // strict에서 배열(segments)과 한 조각 번호(segment)를 함께 주면 어느 조각을 뜻하는지 모호하다: 닫힌 실패
      if (t[1] && segment !== undefined && effectiveMode(mode, entryOf(scope), callId) === 'strict') return { ok: false, error: 'EGRESS_UNMASK_FAILED' };
      const u = unmask(t[0], mode === 'preview' ? 'clipboard' : mode, scope, segment, callId);
      if (!u.ok) return u;
      const v = { ok: true, restoredCount: u.restored, unknownCount: u.unknown, fallbackSegments: u.fallback };
      if (t[1]) v.segments = u.texts; else v.text = u.texts[0];
      return v;
    }
    case 'pii-clear':
      if (req.scope === 'all') { const [g, c] = clearAll(); return { ok: true, clearedGateway: g, clearedClipboard: c }; }
      if (req.scope === 'clipboard') { const s = scopeOf(req, 'clipboard'); return s ? { ok: true, cleared: clearClipboard(s.member, s.compartment) } : { ok: false, error: 'INVALID_ARGUMENT' }; }
      if (req.scope === 'member') return typeof req.member === 'string' && req.member && req.member.length <= 128 ? { ok: true, cleared: clearMember(req.member) } : { ok: false, error: 'INVALID_ARGUMENT' };
      if (typeof req.handle === 'string') return { ok: true, cleared: clearHandle(req.handle) };
      return { ok: false, error: 'INVALID_ARGUMENT' };
    case 'pii-ttl': {
      const s = scopeOf(req, 'clipboard');
      if (!s) return { ok: false, error: 'INVALID_ARGUMENT' };
      purge();
      const e = pools.clipboard.get(clipKey(s.member, s.compartment));
      return e ? { ok: true, active: true, leftMs: Math.max(0, e.expires - now()), extended: e.extended } : { ok: true, active: false };
    }
    case 'pii-extend': {
      const s = scopeOf(req, 'clipboard');
      if (!s) return { ok: false, error: 'INVALID_ARGUMENT' };
      purge();
      const e = pools.clipboard.get(clipKey(s.member, s.compartment));
      if (!e) return { ok: false, error: 'NO_ACTIVE_POOL' };
      if (e.extended) return { ok: false, error: 'ALREADY_EXTENDED' };
      if (e.expires - now() > EXTEND_WINDOW_MS) return { ok: false, error: 'TOO_EARLY_TO_EXTEND' };
      e.expires += CLIPBOARD_TTL_MS; e.extended = true;
      schedule();
      return { ok: true, leftMs: e.expires - now() };
    }
    // 시험 전용 만료 조작 명령(pii-test-expire)은 네이티브 배포본처럼 두지 않는다(testHooks로만, run 입구로는 UNKNOWN_OP)
    case 'pii-pools': purge(); return { ok: true, gateway: pools.gateway.size, clipboard: pools.clipboard.size };
    case 'pii-detect': {
      if (typeof req.text !== 'string') return { ok: false, error: 'INVALID_ARGUMENT' };
      try { const d = detect(req.text); return { ok: true, count: d.found.length, found: summarize(d.found) }; } catch { return { ok: false, error: 'EGRESS_GUARD_DOWN' }; }
    }
    case 'anonymize': return anonymize({ text: req.text ?? '', title: req.title ?? '', question: req.question ?? '' });
    case 'check-urls': return Array.isArray(req.urls) ? checkUrls(req.urls) : { ok: false, error: 'INVALID_ARGUMENT' };
    default: return { ok: false, error: 'UNKNOWN_OP', op: req.op };
  }
}
