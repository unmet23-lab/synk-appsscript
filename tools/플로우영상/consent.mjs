// Google Flow 「이 이미지를 사용할 권리」 1회 동의 창 판정(2026-12-10 Claude). 유호님 상시 확정 「웅 전부 쓸게. 동의 앞으로 니가 눌러」.
// 브라우저 · DOM에 기대지 않는 순수 함수만 둔다 — lib.mjs의 acceptImageRightsConsent가 화면에서 읽은 글로 이 판정을 부르고, 시험은 이 파일을 바로 부른다.
// 지키는 것(fail-closed): 이미지 사용 권리 동의 창만 좁게 누른다. 결제 · 크레딧 추가 · 구독 · 삭제 · 로그아웃 · 비정상 활동 경고 글귀가
//   하나라도 섞이거나, 모르는 창이 함께 떠 있거나, 동의 단추가 정확히 하나가 아니면 누르지 않고 멈춤으로 돌려준다.

// 12-10 GPT 6.2 Sol r1 P0-1 · P0-2: 삭제 · 제거는 대상을 가리지 않고 막는다(「Delete this project?」 등). r01.mjs 덮개 닫기도 이 상수를 그대로 쓴다.
export const CONSENT_BLOCK_RE = /크레딧\s*추가|크레딧.{0,12}구매|결제|구독|요금제|유료|비정상적인\s*활동|계정.{0,8}(?:정지|잠금)|삭제|제거|로그아웃|add\s+credits|buy\s+credits|billing|payment|purchase|subscription|unusual\s+activity|\b(?:delete|remove|erase)\b|sign\s+out|log\s+out/i;
const BLOCK = CONSENT_BLOCK_RE;
// 12-10 GPT 6.2 Sol r2 P1-1: 동의 창 근거는 실제 이미지 사용 권리 동의 글귀뿐이다. 「금지된 사용 정책」 · 「Prohibited Use Policy」 안내 창은
//   images · upload 같은 낱말이 섞여도 동의 창으로 보지 않는다(정책 글만으로 여는 길을 없앴다).
const ALLOW_STRONG = /이\s*이미지를\s*사용할\s*권리|업로드하는\s*모든\s*콘텐츠.{0,40}권리|rights?\s+to\s+use\s+(?:this|these)\s+(?:image|images|media|file|files)|make\s+sure\s+you\s+have\s+(?:the\s+)?(?:necessary|required)\s+rights.{0,60}(?:upload|content|file|files|image|images)/i;
// 12-10 GPT 6.2 Sol r3: 「required rights」만으로는 열지 않는다 — 「If you do not have the required rights, do not upload images.」 같은 정책 안내문을 막고 실제 확인 요청 문구만 받는다
// 12-10 GPT 6.2 Sol r4 P1: 「if you do not have the right to use these images」 같은 부정 조건 안내문은 rights to use 글귀가 있어도 받지 않는다
const NEG_RIGHTS = /\b(?:do\s+not|don't|don’t)\s+have\b.*\brights?\s+to\s+use\b/i;
const allowed = (t) => ALLOW_STRONG.test(t) && !NEG_RIGHTS.test(t);
// lib.mjs의 누르기 직전 재검사(페이지 안 동기 실행)도 같은 두 글귀를 .source로 넘겨 쓴다
export const NEGATIVE_RE = /취소|거부|아니오|닫기|cancel|decline|reject|close|dismiss/i;
export const AGREE_RE = /^(동의|동의하고\s*계속|확인하고\s*동의|Agree|I\s*agree|Accept|Accept\s+and\s+continue)$/i;
const NEGATIVE = NEGATIVE_RE;
const AGREE = AGREE_RE;

const norm = (s) => String(s).replace(/\s+/g, " ").trim();

/** 대화상자 글이 이미지 권리 동의 창인지 가린다. 차단 글귀를 먼저 본다. */
export function classifyFlowConsentDialog(text) {
  if (typeof text !== "string") return { matched: false, kind: null, reason: "empty" };
  const t = norm(text);
  if (!t) return { matched: false, kind: null, reason: "empty" };
  if (BLOCK.test(t)) return { matched: false, kind: null, reason: "blocked-keyword" };
  if (allowed(t)) return { matched: true, kind: "image-rights", reason: "matched" };
  return { matched: false, kind: null, reason: "unmatched" };
}

/** 동의 창 안 단추 가운데 동의 단추가 정확히 하나일 때만 고른다. */
export function pickConsentAgreeButton(buttons) {
  const hits = [];
  for (const b of Array.isArray(buttons) ? buttons : []) {
    if (!b || typeof b !== "object") continue;
    const label = norm(b.text != null && norm(b.text) ? b.text : b.ariaLabel || "");
    if (!label) continue;
    if (b.disabled === true) continue;
    if (NEGATIVE.test(label)) continue;
    if (!AGREE.test(label)) continue;
    hits.push({ ...b, label });
  }
  if (hits.length === 1) return { ok: true, button: hits[0] };
  if (hits.length === 0) return { ok: false, reason: "no-agree-button", count: 0 };
  return { ok: false, reason: "ambiguous-agree-button", count: hits.length };
}

/** 지금 보이는 최외곽 대화상자 목록을 보고 누를지 멈출지 정한다. */
export function decideFlowConsentAction(dialogs) {
  const list = Array.isArray(dialogs) ? dialogs : [];
  if (list.length === 0) return { action: "none", reason: "no-dialog" };
  // 12-10 GPT 6.2 Sol r1 P1-1: 대화상자 안에 보이는 다른 대화상자가 따로 떠 있으면 어느 창의 단추인지 장담할 수 없어 멈춘다
  for (const d of list) {
    if (d && Number(d.nested) > 0) return { action: "stop", reason: "nested-dialog", dialogIndex: d.index, count: Number(d.nested) };
  }
  for (const d of list) {
    const c = classifyFlowConsentDialog(d && d.text);
    if (!c.matched) {
      return {
        action: "stop", reason: "non-consent-dialog", dialogIndex: d ? d.index : null,
        detail: { reason: c.reason, text: typeof (d && d.text) === "string" ? norm(d.text).slice(0, 200) : "" },
      };
    }
  }
  if (list.length > 1) return { action: "stop", reason: "multiple-dialogs", count: list.length };
  const d = list[0];
  const pick = pickConsentAgreeButton(d.buttons);
  if (!pick.ok) return { action: "stop", reason: pick.reason, count: pick.count };
  return {
    action: "click", dialogIndex: d.index, buttonIndex: pick.button.index,
    buttonText: pick.button.label, dialogText: norm(d.text).slice(0, 200),
  };
}
