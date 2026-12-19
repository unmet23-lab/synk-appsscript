// 카본 스튜디오 — Google AI Studio(aistudio.google.com) 놀이터에서 카본(gemini-4-carbon · 사고 High · 출력 131,072)으로 글 묶음 하나를 보내 답을 파일로 받는 ego 페이지 스크립트.
// 부르는 쪽: tools/아르곤스튜디오.js(공용 차례 gemini 줄을 잡고 tools/아르곤웹.js 페이지글()로 globalThis.JOB과 판단 함수를 앞에 붙여 `ego-browser nodejs` 표준 입력으로 돌린다).
//   JOB = { mode: "보내기", 곳: "스튜디오", files(글 파일만), prompt, out, shots, u, account, space, profile, head, failShot, answerMin, 줄?, 답기다림?, 보냄표시?,
//           약관허락?(12-18 — 있을 때만 약관 창의 「계속」을 누른다), 스튜디오: { 모델, 사고, 출력, 검색 } }
// 왜(12-17 시험, docs/현장노트/AI_CLI.md#ai-studio-web-20261217): Gemini 앱은 100KB 넘는 검수 묶음을 자주 놓쳤는데, 놀이터는 출력 길이를 131,072로 올리면 같은 200KB 묶음을
//   6~9분에 검수 답꼴 그대로 냈다. 기본 32,768에서는 생각만으로 출력 한도를 다 써 빈 답이었다.
// - 임시 채팅이다: 첫 실행 뒤 뜨는 「Google Drive에 대화 저장」 창은 설정을 바꾸지 않는 「Cancel and use Temporary chat」으로 닫는다(Drive 켜기는 설정 변경이라 누르지 않는다).
//   그래서 탭을 닫으면 대화가 남지 않는다 — 답을 받기 전에 끝나면(늦음 · 오류) 부르는 쪽이 다시 보낸다. 보냄표시는 부르는 쪽(카본웹부르기)의 기다림을 늘리는 데만 쓴다.
// - 글 파일은 올리지 않고 지시 뒤에 이름 머리와 함께 붙여 넣는다(입력칸 value — 200KB도 한 번에 들어간다). 그림 · 영상은 받지 않는다(부르는 쪽 작업문제가 막는다).
// - 화면(12-17 짜임 시험): 질문 차례는 ms-chat-turn.user-turn, 답 차례는 ms-chat-turn.agent-turn — 첫 답 차례는 생각(.activity-trace-turn), 그 뒤가 답이다.
//   코드 칸(ms-code-block)은 긴 답에서 접혀 그려지지 않아 code의 textContent로 읽는다. 실행 단추 글은 도는 동안 「Stop」, 끝나면 「Run」이다.
// - 처음 쓰는 계정은 /onboarding(시작하기 · 약관)으로 간다. 여기서는 누르지 않고 「온보딩」으로 끝낸다(약관 동의는 유호님 허락이 있을 때만 — 12-17 여덟 계정 모두 마침).
// - 쓰던 계정에도 「AI Studio에 오신 것을 환영합니다 … '계속'을 클릭하면 Gemini API 추가 서비스 약관에 동의」 창이 뜬다. 사라졌다가 다시 뜬다
//   (12-18 03:29 g, 04:26 f, 04:57 b, 11:04 g, 11:06 h, 11:09 b — g는 08:16과 11:10에 열었을 때는 없었다). 유호님 12-18 「여덟 계정 모두 자동으로」로,
//   부르는 쪽(tools/아르곤스튜디오.js)이 허락 원문을 JOB.약관허락에 실으면 그 창 안에서 글이 꼭 「계속」(Continue)인 단추 하나만 누르고(체크 칸 · 다른 단추는
//   그대로, 한 실행에 두 번까지) 하던 일을 잇는다. 허락이 없거나 넘기지 못하면 「화면다름」으로 끝내 그 줄을 2시간 쉬게 하고 까닭에 창 글을 붙인다
//   (판단은 tools/아르곤웹.js 스튜디오약관창). 창은 페이지를 연 뒤 늦게 뜨기도 해(03:29 g는 사고 수준을 고르는 사이에 가렸다) 설정 단계마다 앞에서 보고,
//   단계가 가려 실패하면 창을 넘긴 뒤 그 단계를 한 번 더 한다. 실행을 누른 뒤 가려 실행이 시작되지 않았으면 넘기고 실행을 한 번 더 누른다.
// - 무료 등급이라 프롬프트와 답이 검토 · 학습에 쓰일 수 있다(약관 화면 문구) — 공개 자료만 보낸다. 무엇을 보낼지는 부르는 쪽 몫이다.
const fs = await import("node:fs/promises");
const J = globalThis.JOB;
if (typeof 공간고르기 !== "function" || typeof 답파일글 !== "function" || typeof 스튜디오글 !== "function" || typeof 스튜디오오류꼴 !== "function") throw new Error("판단 함수가 없다 — tools/아르곤웹.js 페이지글()로 붙여 부른다");
const S = J.스튜디오 || {};
const 모델 = String(S.모델 || "gemini-4-carbon");
const 사고 = String(S.사고 || "High");
const 출력 = Number(S.출력) || 131072;
const 검색 = S.검색 === true;
const { out, u } = J;
const files = J.files || [];
const shots = J.shots || out.replace(/[\\/][^\\/]*$/, "");
const space = J.space || "synk-argon-studio";
const profile = J.profile || "Profile 7";
const account = J.account || "";
const head = J.head || "카본 스튜디오 답";
const failShot = J.failShot || `${shots}/${out.split(/[\\/]/).pop().replace(/\.[^.]+$/, "")}_스튜디오실패.png`;
const answerMs = (J.answerMin || 20) * 60_000;
const 새대화 = `https://aistudio.google.com/u/${u}/prompts/new_chat?model=${encodeURIComponent(모델)}`;
const base = (f) => f.split(/[\\/]/).pop();
const log = (o) => console.log(JSON.stringify({ ...o, t: new Date().toISOString().slice(11, 23) }));
const now = () => new Date().toLocaleString("sv-SE", { timeZone: "Asia/Seoul" });
const 쉬기 = (ms) => new Promise((r) => setTimeout(r, ms));
let page = null;
let task = null;
// 약관 창(12-18) — 보이는 창 글 가운데 판단 함수 스튜디오약관창이 약관 동의로 보는 글. 없으면 ""
const 약관창글 = async () => {
  if (!page || typeof 스튜디오약관창 !== "function") return "";
  const 글들 = await page.evaluate(() => [...document.querySelectorAll("mat-dialog-container, .mat-mdc-dialog-container, [role=dialog], [role=alertdialog], .cdk-overlay-pane")]
    .filter((e) => e.getClientRects().length).map((e) => (e.innerText || "").replace(/\s+/g, " ").trim()).filter(Boolean)).catch(() => []);
  return (글들 || []).find((t) => 스튜디오약관창(t)) || "";
};
let 약관누름 = 0;
const 약관멈춤 = (글, 원래 = "") => `/u/${u}${account ? ` ${account}` : ""} 계정의 AI 스튜디오에 약관 창이 떠 있다(「${글.slice(0, 80)}…」) — ${J.약관허락 ? `「계속」으로 넘기지 못했다(누른 횟수 ${약관누름})` : "허락 원문이 없는 계정이라 「계속」을 누르지 않는다"}${원래 ? ` · 원래 걸림: ${원래}` : ""}`;
const fail = async (why, kind_ = "실패", more = {}) => {
  // 12-18 — 약관 창이 가려 설정을 못 바꾼 것은 까닭에 창 글을 붙인다(이미 붙인 까닭은 두 번 감싸지 않는다). 쉼은 「화면다름」(2시간) 그대로
  if (page && kind_ === "화면다름" && !String(why).includes("약관 창이 떠 있다")) { const 약관 = await 약관창글(); if (약관) why = 약관멈춤(약관, why); }
  if (page) await page.screenshot({ path: failShot }).catch(() => {});
  log({ step: "fail", kind: kind_, why, ...more });
  const e = new Error(why);
  e.kind = kind_;
  throw e;
};
// 약관 창 「계속」(12-18 유호님 「여덟 계정 모두 자동으로」) — JOB.약관허락이 있을 때만, 스튜디오약관창으로 본 그 창 안에서 글이 꼭 「계속」(Continue)인
// 단추가 하나이고 켜져 있을 때만 누른다(체크 칸 · 다른 단추는 건드리지 않는다). 한 실행에 두 번까지. 누른 뒤 창이 닫혔으면 참
const 약관계속 = async (글, 언제) => {
  if (!J.약관허락 || 약관누름 >= 2) return false;
  const 표 = await page.evaluate((맞은글) => {
    const 보임 = (e) => e.getClientRects().length > 0;
    const 납작 = (t) => String(t || "").replace(/\s+/g, " ").trim();
    document.querySelectorAll('[data-synk="terms-continue"]').forEach((e) => e.removeAttribute("data-synk"));
    const 창들 = [...document.querySelectorAll("mat-dialog-container, .mat-mdc-dialog-container, [role=dialog], [role=alertdialog], .cdk-overlay-pane")]
      .filter((e) => 보임(e) && 납작(e.innerText) === 맞은글);
    if (!창들.length) return { 수: -1 };
    창들.sort((a, b) => a.querySelectorAll("*").length - b.querySelectorAll("*").length); // 같은 글을 품은 바깥 판보다 안쪽 창
    const 단추 = [...창들[0].querySelectorAll("button, [role=button]")].filter((b) => 보임(b) && /^(계속|Continue)$/i.test(납작(b.innerText)));
    if (단추.length !== 1) return { 수: 단추.length };
    단추[0].setAttribute("data-synk", "terms-continue");
    return { 수: 1, 꺼짐: !!단추[0].disabled || 단추[0].getAttribute("aria-disabled") === "true" };
  }, 글).catch(() => ({ 수: -2 }));
  if (표.수 !== 1 || 표.꺼짐) { log({ step: "terms", 언제, 눌림: false, 단추: 표.수, 꺼짐: !!표.꺼짐 }); return false; }
  약관누름 += 1;
  await page.click('loc=css:[data-synk="terms-continue"]', { timeout: 15000, label: "AI Studio terms continue" }).catch(() => {});
  let 남음 = 글;
  for (let i = 0; i < 10 && 남음; i++) { await 쉬기(2000); 남음 = await 약관창글(); }
  log({ step: "terms", 언제, 눌림: true, 닫힘: !남음, 번째: 약관누름, 허락: String(J.약관허락).slice(0, 80) });
  return !남음;
};
// 약관 창이 떠 있으면 넘긴다 — 넘겼으면 참, 창이 없으면 거짓, 넘기지 못하면(허락 없음 · 단추 이상 · 눌러도 남음) 「화면다름」으로 끝낸다
const 약관살피기 = async (언제) => {
  const 글 = await 약관창글();
  if (!글) return false;
  if (await 약관계속(글, 언제)) return true;
  return fail(약관멈춤(글), "화면다름");
};
// 보이는 단추 · 항목 하나에 표를 달고 누른다 — 무늬에 맞는 것 가운데 글이 가장 짧은 것(같은 글을 품은 바깥 칸을 고르지 않게)
const 표달기 = (무늬, 표, 고를 = "button, [role=button], [role=option], mat-option, [role=menuitem], [role=switch], a") => page.evaluate(({ 무늬, 표, 고를 }) => {
  document.querySelectorAll(`[data-synk="${표}"]`).forEach((e) => e.removeAttribute("data-synk"));
  const re = new RegExp(무늬);
  const 후보 = [...document.querySelectorAll(고를)].filter((e) => re.test(((e.innerText || "") + " " + (e.getAttribute("aria-label") || "")).replace(/\s+/g, " ").trim()) && e.getClientRects().length);
  if (!후보.length) return 0;
  후보.sort((a, b) => (a.innerText || "").length - (b.innerText || "").length);
  후보[0].setAttribute("data-synk", 표);
  return 후보.length;
}, { 무늬, 표, 고를 }).catch(() => 0);
const 누르기 = async (무늬, 표, 고를) => {
  if (!(await 표달기(무늬, 표, 고를))) return false;
  await page.click(`loc=css:[data-synk="${표}"]`, { timeout: 15000, label: 표 }).catch(() => {});
  await 쉬기(1200);
  return true;
};

// 화면 한 번 읽기 — 주소 · 입력칸 · 계정 표시 · 고른 모델 · 실행 단추 · 답 차례 · 오류 글
const 화면 = () => page.evaluate(() => {
  const 보임 = (e) => e.getClientRects().length > 0;
  const 단추 = [...document.querySelectorAll("button")].filter(보임).map((b) => ({ 글: (b.innerText || "").replace(/\s+/g, " ").trim(), 라벨: b.getAttribute("aria-label") || "" }));
  const 입력칸 = document.querySelector('textarea[aria-label="Enter a prompt"], ms-prompt-input-wrapper textarea, ms-chunk-input textarea, textarea[placeholder*="Start typing"]');
  const 계정 = [...new Set([...document.querySelectorAll("button, [aria-label]")].map((e) => `${e.getAttribute("aria-label") || ""} ${(e.innerText || "").slice(0, 80)}`)
    .flatMap((t) => [...t.matchAll(/([A-Za-z0-9._%+-]+)@[A-Za-z0-9.-]+/g)].map((m) => m[1])))];
  // 고른 모델 — 실행 설정 판의 모델 카드(「Gemini 4 Carbon」 아래 줄 「gemini-4-carbon」). 판이 닫혀 있으면 빈 값(대조를 건너뛴다)
  const 모델 = ((document.body.innerText || "").match(/(Run settings|실행 설정)[\s\S]{0,300}?\n\s*(gemini-[\w.-]+)\s*(\n|$)/) || [])[2] || "";
  // 실행 단추 — 쉴 때 글이 「Run Ctrl keyboard_return」, 도는 동안 「progress_activity Stop」(아이콘 이름이 앞에 붙는다, 12-17 넷째 시험)
  const 실행 = 단추.filter((b) => (/(^|\s)(Run|Stop|실행|중지)(\s|$)/.test(b.글) && !/settings|설정/i.test(b.글)) || /^(Run|Stop)$/.test(b.라벨));
  const 돈다 = 실행.some((b) => /(^|\s)(Stop|중지)(\s|$)/.test(b.글) || b.라벨 === "Stop");
  const 차례들 = [...document.querySelectorAll("ms-chat-turn")];
  let 사용자 = -1;
  차례들.forEach((t, i) => { if (t.classList.contains("user-turn") || t.querySelector(".chat-turn-container.user")) 사용자 = i; });
  const 답차례 = 사용자 < 0 ? [] : 차례들.slice(사용자 + 1).filter((t) => t.classList.contains("agent-turn") || t.querySelector(".chat-turn-container.model"));
  const 본답 = 답차례.filter((t) => !t.querySelector(".activity-trace-turn"));
  // 답 글 — 답 차례마다 본문(.turn-content)을 복제해 코드 칸을 ``` 울타리 글로 바꾸고, 단추 · 띠 · 머리 · 아이콘 글을 걷어 화면 밖에 붙여 innerText로 읽는다.
  // 코드 칸은 접혀 있어도 원본 code의 textContent로 채운다(큰 JSON 답은 접혀 그려진다, 12-17)
  const 아이콘 = /^(code|download|content_copy|expand_less|expand_more|check|done|text_snippet|data_object)$/i;
  const 뽑기 = (t) => {
    const 몸 = t.querySelector(".turn-content") || t;
    const 칸들 = [...몸.querySelectorAll("ms-code-block")].map((cb) => {
      const 머리 = (cb.innerText || "").split("\n").map((x) => x.trim()).filter((x) => x && !아이콘.test(x));
      const code = cb.querySelector("code") || cb.querySelector("pre");
      const 글 = code ? code.textContent || "" : "";
      const 말 = 머리.length && 머리[0].length <= 20 && !글.startsWith(머리[0]) ? 머리[0] : "";
      return { 말: /^[A-Za-z][\w+#-]*$/.test(말) ? 말.toLowerCase() : "", 글 };
    });
    const 복 = 몸.cloneNode(true);
    복.querySelectorAll("ms-code-block").forEach((cb, i) => {
      const k = 칸들[i] || { 말: "", 글: "" };
      const pre = document.createElement("pre");
      pre.textContent = "```" + k.말 + "\n" + k.글.replace(/\n$/, "") + "\n```";
      cb.replaceWith(pre);
    });
    복.querySelectorAll("button, .turn-action-strip, .actions-container, .author-label, ms-thought-chunk, mat-icon, .material-symbols-outlined, .material-icons").forEach((e) => e.remove());
    const 판 = document.createElement("div");
    판.style.cssText = "position:fixed;left:-200000px;top:0;width:1200px;";
    판.appendChild(복);
    document.body.appendChild(판);
    const 글 = 판.innerText || "";
    판.remove();
    return 글.replace(/\n{3,}/g, "\n\n").trim();
  };
  const 글 = 본답.map(뽑기).filter(Boolean).join("\n\n");
  // 오류 글 — 알림 띠와 답 차례 안의 오류 칸에서만(답 몸이 「error」를 말하는 것은 오류가 아니다)
  const 오류들 = [
    ...[...document.querySelectorAll("mat-snack-bar-container, .mat-mdc-snack-bar-container, simple-snack-bar, [role=alert]")].filter(보임).map((e) => e.innerText || ""),
    ...답차례.flatMap((t) => [...t.querySelectorAll("ms-error-chunk, .error-message, .model-error, [class*=error-chunk], [class*=errorMessage]")].filter(보임).map((e) => e.innerText || "")),
  ].map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
  const 끝시간 = 본답.some((t) => /·\s*\d+m?\d*(?:\.\d+)?s\b/.test(t.innerText || ""));
  return {
    주소: location.href, 입력칸: !!입력칸, 계정, 모델, 돈다, 실행단추: 실행.map((b) => b.글 || b.라벨).slice(0, 3),
    차례: 차례들.length, 사용자: 사용자 >= 0, 생각: 답차례.length - 본답.length, 본답: 본답.length, 글, 오류: 오류들.slice(0, 3), 끝시간,
    sorry: /\/sorry\//.test(location.href), 로그인: /accounts\.google\.com/.test(location.href),
  };
});

// 쿠키 띠(「나중에」)와 Drive 저장 창(「Cancel and use Temporary chat」) — 동의 · 설정 변경 없이 닫는 쪽만 누른다
const 창닫기 = async () => {
  let 닫음 = 0;
  if (await 표달기("^(Cancel and use Temporary chat|취소하고 임시 채팅 사용)$", "tempchat", "button")) {
    await page.click('loc=css:[data-synk="tempchat"]', { timeout: 15000, label: "use temporary chat" }).catch(() => {});
    log({ step: "dismiss", what: "Drive 저장 창 — 임시 채팅으로(설정은 그대로)" });
    await 쉬기(1500);
    닫음 += 1;
  }
  return 닫음;
};

// 실행 설정 판 — 창이 좁으면 접혀 있다. 판 제목(Run settings)이 안 보이면 판을 여는 단추(「Run settings」 · 「Show run settings」)를 누른다(닫기 단추는 건드리지 않는다)
const 설정판열기 = async () => {
  const 열림 = await page.evaluate(() => [...document.querySelectorAll("h1, h2, h3, [role=heading], .settings-title, span, div")]
    .some((e) => e.childElementCount === 0 && /^(Run settings|실행 설정)$/.test((e.innerText || "").trim()) && e.getClientRects().length)).catch(() => true);
  if (열림) return;
  const 눌림 = await 누르기("^(?!.*([Cc]lose|닫기)).*(Run settings|run settings|실행 설정)", "runsettings", "button");
  log({ step: "run-settings", 열림: false, 눌림 });
};

// 실행 설정 판 닫기(12-19) — 창이 좁으면 판이 글칸 위로 덮여 실행 단추를 가린다. 그대로 누르면 판의 「Output length」 칸이 눌려 실행이 시작되지 않는다
// (12-19 09:46 ~ 10:20, 창 폭 915px에서 다섯 줄이 모두 「안보내짐」). 실행 단추 한가운데에 다른 것이 있을 때만 판의 닫기 단추(「Close run settings panel」)를 누르고,
// 넓은 창의 판은 그대로 둔다. 닫고도 가려 있으면 참 — 부르는 쪽이 Ctrl+Enter로 보낸다
const 실행가림 = () => page.evaluate(() => {
  const b = [...document.querySelectorAll("button")].find((x) => x.getClientRects().length && /^(Run|실행)(?!\s*(settings|설정))(\s|$)/.test(`${x.innerText || ""} ${x.getAttribute("aria-label") || ""}`.replace(/\s+/g, " ").trim()));
  if (!b) return false;
  const r = b.getBoundingClientRect();
  const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!e && e !== b && !b.contains(e) && !e.contains(b);
}).catch(() => false);
const 설정판닫기 = async () => {
  if (!(await 실행가림())) return false;
  const 눌림 = await 누르기("Close run settings panel|실행 설정 패널 닫기", "closesettings", "button");
  const 남음 = await 실행가림();
  log({ step: "close-settings", 눌림, 남음 });
  return 남음;
};

// 사고 수준 — 「Thinking level」 칸의 고르기를 열어 바람(High)을 고른다. 칸이 없는 모델이면 그냥 간다.
// 약관 창이 가려 못 바꿨으면(12-18 03:29 g) 창을 넘기고 한 번 더 한다
const 사고맞추기 = async (다시 = true) => {
  await 약관살피기("사고 수준 앞");
  const 지금 = await page.evaluate(() => {
    document.querySelectorAll('[data-synk="think"]').forEach((e) => e.removeAttribute("data-synk"));
    const 제목 = [...document.querySelectorAll("*")].find((e) => e.childElementCount === 0 && /^(Thinking level|사고 수준)$/.test((e.innerText || "").trim()) && e.getClientRects().length);
    if (!제목) return null;
    let 판 = 제목.parentElement;
    for (let i = 0; i < 4 && 판 && !판.querySelector("mat-select, [role=combobox], select"); i++) 판 = 판.parentElement;
    const 고름 = 판 && 판.querySelector("mat-select, [role=combobox], select");
    if (!고름) return "";
    고름.setAttribute("data-synk", "think");
    return (고름.innerText || "").trim().split("\n")[0].trim();
  }).catch(() => null);
  if (지금 === null) { log({ step: "thinking", 있음: false }); return; }
  if (new RegExp(`^${사고}$`, "i").test(지금)) { log({ step: "thinking", 고름: 지금 }); return; }
  await page.click('loc=css:[data-synk="think"]', { timeout: 15000, label: "thinking level" }).catch(() => {});
  await 쉬기(1200);
  const 됨 = await 누르기(`^${사고}$`, "thinklv", "[role=option], mat-option, [role=menuitem], li");
  const 뒤 = await page.evaluate(() => ((document.querySelector('[data-synk="think"]') || {}).innerText || "").trim().split("\n")[0].trim()).catch(() => "");
  log({ step: "thinking", 앞: 지금, 고름: 뒤, 됨 });
  if (!new RegExp(`^${사고}$`, "i").test(뒤)) {
    if (다시 && (await 약관살피기("사고 수준 뒤"))) return 사고맞추기(false);
    await fail(`사고 수준을 ${사고}로 못 바꿨다(지금 「${뒤 || 지금}」)`, "화면다름");
  }
};

// 출력 길이 — 고급 설정을 열고 「Maximum output tokens」 칸에 바람(131,072)을 넣는다. 칸의 max가 더 작으면 max로
const 출력맞추기 = async (꼭, 다시 = true) => {
  await 약관살피기("출력 길이 앞");
  const 고급 = await page.evaluate(() => {
    document.querySelectorAll('[data-synk="adv"]').forEach((e) => e.removeAttribute("data-synk"));
    if ([...document.querySelectorAll("input")].some((i) => i.getAttribute("aria-label") === "Maximum output tokens" && i.getClientRects().length)) return "열림";
    const 제목 = [...document.querySelectorAll("button, [role=button], mat-expansion-panel-header")].find((e) => /^(고급 설정|Advanced settings)/.test((e.innerText || "").trim()) && e.getClientRects().length);
    if (!제목) return "없음";
    제목.setAttribute("data-synk", "adv");
    return "닫힘";
  }).catch(() => "오류");
  if (고급 === "닫힘") { await page.click('loc=css:[data-synk="adv"]', { timeout: 15000, label: "open advanced settings" }).catch(() => {}); await 쉬기(1500); }
  const 칸 = await page.evaluate(() => {
    const i = [...document.querySelectorAll("input")].find((x) => x.getAttribute("aria-label") === "Maximum output tokens" && x.getClientRects().length);
    return i ? { 값: i.value, max: Number(i.getAttribute("max")) || 0 } : null;
  }).catch(() => null);
  if (!칸) {
    log({ step: "output-length", 있음: false, 고급 });
    if (꼭) {
      if (다시 && (await 약관살피기("출력 길이 뒤"))) return 출력맞추기(꼭, false);
      await fail("출력 길이 칸(Maximum output tokens)을 못 찾았다 — 큰 묶음은 기본 32,768에서 빈 답이 난다", "화면다름");
    }
    return;
  }
  const 바람 = 칸.max ? Math.min(출력, 칸.max) : 출력;
  if (Number(칸.값) !== 바람) {
    await page.click('loc=css:input[aria-label="Maximum output tokens"]', { timeout: 15000, label: "output length" }).catch(() => {});
    await page.keyboard.press("ControlOrMeta+a").catch(() => {});
    await page.keyboard.type(String(바람)).catch(() => {});
    await page.keyboard.press("Tab").catch(() => {});
    await 쉬기(800);
  }
  const 뒤 = await page.evaluate(() => { const i = [...document.querySelectorAll("input")].find((x) => x.getAttribute("aria-label") === "Maximum output tokens"); return i ? Number(i.value) : 0; }).catch(() => 0);
  log({ step: "output-length", 앞: Number(칸.값), 바람, 뒤 });
  if (꼭 && 뒤 !== 바람) {
    if (다시 && (await 약관살피기("출력 길이 뒤"))) return 출력맞추기(꼭, false);
    await fail(`출력 길이를 ${바람}로 못 바꿨다(지금 ${뒤})`, "화면다름");
  }
};

// 검색 근거(Grounding with Google Search) — 바람(기본 끔)과 다르면 그 줄의 스위치만 누른다
const 검색맞추기 = async (다시 = true) => {
  await 약관살피기("검색 근거 앞");
  const 읽기 = () => page.evaluate(() => {
    document.querySelectorAll('[data-synk="ground"]').forEach((e) => e.removeAttribute("data-synk"));
    const 스위치들 = [...document.querySelectorAll('[role=switch], button[role=switch], mat-slide-toggle button, input[type=checkbox]')].filter((e) => e.getClientRects().length);
    const 찾음 = 스위치들.map((e) => { let p = e; for (let i = 0; i < 6 && p; i++) { if (/Grounding with Google Search|Google 검색으로 그라운딩/.test(p.innerText || "")) return { e, 길이: (p.innerText || "").length }; p = p.parentElement; } return null; })
      .filter(Boolean).sort((a, b) => a.길이 - b.길이)[0];
    if (!찾음) return null;
    찾음.e.setAttribute("data-synk", "ground");
    return 찾음.e.getAttribute("aria-checked") === "true" || 찾음.e.checked === true;
  }).catch(() => null);
  const 앞 = await 읽기();
  if (앞 === null) {
    log({ step: "grounding", 있음: false });
    if (검색) {
      if (다시 && (await 약관살피기("검색 근거 뒤"))) return 검색맞추기(false);
      await fail("검색 근거 스위치를 못 찾았다", "화면다름");
    }
    return;
  }
  if (앞 !== 검색) { await page.click('loc=css:[data-synk="ground"]', { timeout: 15000, label: 검색 ? "grounding on" : "grounding off" }).catch(() => {}); await 쉬기(1000); }
  const 뒤 = await 읽기();
  log({ step: "grounding", 앞, 뒤, 바람: 검색 });
  if (뒤 !== 검색) {
    if (다시 && (await 약관살피기("검색 근거 뒤"))) return 검색맞추기(false);
    await fail(`검색 근거를 ${검색 ? "켜지" : "끄지"} 못했다`, "화면다름");
  }
};

// ── 본문 ──
try {
  // 붙일 글 — 이름(확장자 뺀)과 글. 지시 뒤에 이름 머리와 함께 붙인다(판단 함수 스튜디오글, 시험은 tools/아르곤웹.js 쪽)
  const 글들 = [];
  for (const f of files) 글들.push({ 이름: base(f).replace(/\.[^.]+$/, ""), 글: String(await fs.readFile(f, "utf8")).replace(/^﻿/, "") });
  const 보낼글 = 스튜디오글(J.prompt, 글들);
  const 큰글 = 보낼글.length > 20_000;

  // 공간 — 줄마다 따로(아르곤스튜디오.js 스튜디오공간). 사람 몫으로 넘어간 공간은 두고 이름만 바꾼 새 공간에 선다(Gemini 앱 쪽과 같은 공간고르기)
  const 고른공간 = 공간고르기(await listTaskSpaces(), space);
  if (!고른공간.이름) await fail(`공간 「${space}」와 이름만 바꾼 공간이 모두 사람 몫이다(${고른공간.넘긴.join(" · ")}) — 권한 창은 누르지 않는다`, "권한창", { 권한: "?", 넘긴: 고른공간.넘긴 });
  const 있던 = 고른공간.있던;
  if (있던 && 있던.profileId && 있던.profileId !== profile) await fail(`공간 「${고른공간.이름}」이 ${있던.profileId}에 있다(${profile} 아님)`, "멈춤");
  task = 있던 ? await taskSpace(고른공간.이름) : await taskSpace(고른공간.이름, { profileId: profile });
  // 새 탭 — 이 공간은 줄을 쥔 이 실행만 쓴다. 앞 실행이 남긴 탭(멈춘 실행 · 빈 탭)은 닫는다 — 임시 채팅이라 남겨도 읽을 길이 없다
  page = await task.newPage();
  for (const p of await task.pages()) {
    if (p.label && p.label === page.label) continue;
    const pu = await p.url().catch(() => "");
    if (/\/sorry\//.test(pu)) continue;
    await p.close().catch(() => {});
    log({ step: "close-old", url: pu.replace(/[?#].*$/, "").slice(0, 80) });
  }
  const win = await page.cdp("Browser.getWindowForTarget", {}).catch(() => null);
  if (win && win.bounds && win.bounds.windowState === "minimized") { await page.cdp("Browser.setWindowBounds", { windowId: win.windowId, bounds: { windowState: "normal" } }).catch(() => {}); await 쉬기(1500); }
  for (let i = 0; ; i++) {
    try { await page.goto(새대화, { timeout: 60000 }); break; } catch (e) {
      if (/navigation committed/.test(e.message)) break;
      if (i >= 2 || !/ERR_ABORTED|timeout/i.test(e.message)) throw e;
      await 쉬기(3000);
    }
  }
  let s = null;
  for (let i = 0; i < 25; i++) {
    await 쉬기(2000);
    s = await 화면().catch(() => null);
    if (s && (s.입력칸 || s.sorry || s.로그인 || /\/onboarding/.test(s.주소))) break;
  }
  if (!s) await fail("화면을 못 읽었다", "화면다름");
  if (s.sorry) await fail("로봇 확인 화면(sorry) — 멈춤, 유호님 손", "멈춤");
  if (s.로그인) await fail(`로그인 화면으로 갔다(/u/${u}) — 그 계정 로그인이 풀렸다`, "로그인");
  if (/\/onboarding/.test(s.주소)) await fail(`/u/${u}${account ? ` ${account}` : ""} 계정이 AI 스튜디오를 처음 쓰는 화면(시작하기 · 약관)에 멈췄다 — 약관 동의는 허락을 받아 한 번 손으로`, "온보딩");
  if (!s.입력칸) await fail("입력칸을 못 찾았다", "화면다름", { 주소: s.주소 });
  // 계정 — 왼쪽 아래 「<이름>@… ULTRA」. 늦게 뜰 수 있어 10초까지 본다
  for (let i = 0; i < 5 && account && !s.계정.includes(account); i++) { await 쉬기(2000); s = await 화면().catch(() => s); }
  log({ step: "account", u, account: account || null, who: s.계정.slice(0, 3) });
  if (account && !s.계정.includes(account)) await fail(`계정이 ${account}가 아님(/u/${u}): ${s.계정.join(" · ") || "계정 표시 없음"}`, "계정다름");
  if (await 누르기("^(나중에|Later|Not now)$", "later", "button")) log({ step: "dismiss", what: "쿠키 띠 — 나중에" });
  await 창닫기();
  await 약관살피기("처음");
  // 모델 — 주소의 model= 이 그 계정에 없으면 다른 모델이 골라진다
  await 설정판열기();
  s = await 화면().catch(() => s);
  log({ step: "model", 바람: 모델, 고름: s.모델 || null });
  if (s.모델 && s.모델 !== 모델) await fail(`모델이 ${모델}가 아니다(고른 모델 ${s.모델}) — 이 계정에 그 모델이 없을 수 있다`, "모델없음");
  await 사고맞추기();
  await 출력맞추기(큰글);
  await 검색맞추기();

  // 지시 넣기 — 입력칸 value(200KB도 한 번에). 줄끝은 \n으로 맞췄다(스튜디오글)
  const 넣음 = await page.evaluate((글) => {
    const t = document.querySelector('textarea[aria-label="Enter a prompt"], ms-prompt-input-wrapper textarea, ms-chunk-input textarea, textarea[placeholder*="Start typing"]');
    if (!t) return -1;
    t.focus();
    t.value = 글;
    t.dispatchEvent(new Event("input", { bubbles: true }));
    t.dispatchEvent(new Event("change", { bubbles: true }));
    return t.value.length;
  }, 보낼글).catch(() => -2);
  log({ step: "prompt", 글자: 보낼글.length, 넣음, 파일: files.map(base) });
  if (넣음 !== 보낼글.length) await fail(`입력칸에 글이 다 안 들어갔다(${넣음} / ${보낼글.length}자)`, "화면다름");
  await 쉬기(Math.min(8000, 2500 + Math.round(보낼글.length / 50_000) * 1000)); // 토큰 셈이 따라오게

  // 보내기 — 실행 단추(「Run Ctrl …」), 없으면 Ctrl+Enter. 누르기 직전에 보냄표시를 쓴다(부르는 쪽이 기다림을 늘린다)
  await 약관살피기("보내기 앞");
  if (J.보냄표시) await fs.writeFile(J.보냄표시, JSON.stringify({ 시각: now(), 곳: "스튜디오", 줄: J.줄 || null, 계정: u, 계정이름: account || null, 모델, 답: out }) + "\n", "utf8").catch(() => {});
  const 가림 = await 설정판닫기();
  const 시작 = Date.now();
  if (가림 || !(await 누르기("^(Run|실행)(?!\\s*(settings|설정))(\\s|$)", "run", "button"))) {
    if (가림) await page.evaluate(() => { const t = document.querySelector('textarea[aria-label="Enter a prompt"], ms-prompt-input-wrapper textarea, ms-chunk-input textarea'); if (t) t.focus(); }).catch(() => {});
    else await page.click('loc=css:textarea[aria-label="Enter a prompt"]', { timeout: 10000, label: "focus prompt" }).catch(() => {});
    await page.keyboard.press("ControlOrMeta+Enter").catch(() => {});
    log({ step: "run", via: "Ctrl+Enter" });
  } else log({ step: "run", via: "단추" });
  let 시작됨 = false, 다시누름 = false;
  for (let i = 0; i < 15 && !시작됨; i++) {
    await 쉬기(2000);
    await 창닫기();
    // 실행을 누른 뒤 약관 창이 가렸으면 넘기고, 질문 차례가 없고 도는 중도 아니면(단추가 「Stop」이 아니면) 실행을 한 번 더 누른다
    if (await 약관살피기("보낸 뒤")) {
      const r0 = await 화면().catch(() => null);
      if (!다시누름 && r0 && !r0.돈다 && !r0.사용자 && (await 누르기("^(Run|실행)(?!\\s*(settings|설정))(\\s|$)", "run", "button"))) { 다시누름 = true; log({ step: "run", via: "단추(약관 창을 넘긴 뒤 다시)" }); }
      continue;
    }
    const r = await 화면().catch(() => null);
    시작됨 = !!(r && (r.돈다 || (r.사용자 && r.본답 + r.생각 > 0)));
    if (r && r.오류.length && !r.돈다) await fail(`실행하자마자 오류: ${r.오류[0].slice(0, 200)}`, 스튜디오오류꼴(r.오류.join(" ")));
  }
  if (!시작됨) await fail("실행이 시작되지 않았다(Stop 단추 · 답 차례가 30초 동안 없다)", "안보내짐");
  log({ step: "sent", 모델, 사고, 출력, 검색 });
  if (J.답기다림) await fs.writeFile(J.답기다림, now() + "\n", "utf8").catch(() => {}); // 이제 답만 기다린다 — 부르는 쪽이 ego 자리를 돌려준다

  // 답 기다리기 — 실행 단추가 「Run」으로 돌아오고 답 글이 10초 동안 그대로면 끝. 오류 글이 보이고 멈췄으면 오류. 멈췄는데 답이 1분 동안 없으면 빈 답
  let 앞글 = "", 같음 = 0, 멈춘때 = 0, 본오류 = "", 글 = "";
  while (Date.now() - 시작 < answerMs) {
    await 쉬기(5000);
    await 창닫기();
    const r = await 화면().catch(() => null);
    if (!r) continue;
    if (r.오류.length && !본오류) { 본오류 = r.오류.join(" / ").slice(0, 300); log({ step: "error-seen", 글: 본오류 }); }
    글 = r.글;
    if (r.돈다) { 멈춘때 = 0; 같음 = 0; 앞글 = 글; continue; }
    멈춘때 = 멈춘때 || Date.now();
    if (글.trim()) {
      같음 = 글 === 앞글 ? 같음 + 1 : 0;
      앞글 = 글;
      if (같음 >= 2) break;
      continue;
    }
    if (본오류) await fail(`AI 스튜디오 오류: ${본오류}`, 스튜디오오류꼴(본오류));
    if (Date.now() - 멈춘때 > 60_000) await fail(`실행은 끝났는데 답 글이 없다(생각 차례 ${r.생각} · 답 차례 ${r.본답}) — 출력 길이가 모자랐을 수 있다`, "빈답");
  }
  if (!(같음 >= 2)) await fail(`답이 ${Math.round(answerMs / 60_000)}분 안에 안 끝났다(${글.length}자) — 임시 채팅이라 다시 보내야 한다`, "늦음", { chars: 글.length });
  const names = files.map(base).join(" · ");
  await fs.writeFile(out, 답파일글(head, now(), `${새대화} (AI 스튜디오 임시 채팅)`, names, 글), "utf8");
  if (J.보냄표시) await fs.unlink(J.보냄표시).catch(() => {});
  log({ step: "done", url: 새대화, chars: 글.length, 초: Math.round((Date.now() - 시작) / 1000), out });
} catch (e) {
  if (!e.kind) {
    const m = String((e && (e.code || e.message)) || e);
    log({ step: "fail", kind: 권한창꼴(m) ? "권한창" : "실패", why: m.slice(0, 300), ...(권한창꼴(m) ? { 권한: 권한창꼴(m) } : {}) });
  }
} finally {
  if (page) await page.close().catch(() => {});
}
