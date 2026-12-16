// 아르곤 웹 공간 정리 — tools/아르곤웹.js가 한 줄의 차례를 내려놓기 직전에 그 줄의 작업 공간(ego 창 하나)에서 돌리는 ego 페이지 스크립트.
// 12-07 유호님 「지금 제미나이 저거 한 세션을 너무 많이써도 되나? 저게 몇날 며칠 열려있는데 … 항상 새로운 세션에서 시작」.
// 보내기는 일마다 새 탭 · 새 대화로 하고 받으면 그 탭을 닫는다(tools/아르곤웹.mjs). 여기서는 그 뒤에 남은 것을 치운다.
//   ① 빈 탭(about:blank · 새 탭 · 대화 없는 빈 새 채팅), 보내다 멈춘 새 채팅(대화 · 답하는 중 표시 없이 초안 · 첨부만 남은 탭 — 보내기가 안 먹음 ·
//      보낸 글이 사라짐 뒤, 12-07 a 줄에 두 탭이 남았다), 답이 다 끝나 멈춰 있는 대화 탭, 처음 본 지 탭수명(기본 120분)이 지난 관리 탭을 닫는다.
//      답이 아직 생기는 중인 대화 탭만 탭수명 안에서 둔다 — 생기는 중인 탭을 건드리면 대화가 사라질 수 있다(10-27). 끝난 대화를 닫아도
//      다음 「읽기」는 보냄 표시의 대화 주소 · 사이드바로 찾는다(tools/아르곤웹.mjs 사이드바에서읽기). 로봇 확인(sorry) 화면은 유호님 몫이라 닫지 않는다.
//   ② 남은 관리 탭이 없고 사람이 연 탭도 없으면 공간째(창째) 닫는다 — 다음 보내기가 새 창 · 새 탭으로 연다. 창이 며칠씩 남지 않는다.
// 공간이 없거나 사람에게 넘긴 공간(ownership ≠ agent)이면 아무것도 하지 않는다. 처음 본 때는 부르는 쪽이 준 탭 기록 파일(공간 번호 · 탭 이름마다)에 둔다 —
// 기록이 없는 탭(옛 판이 연 탭 포함)은 지금을 처음 본 때로 적어, 옛 탭도 탭수명 뒤에는 닫힌다.
// 12-09 권한 창 — 줄 공간이 사람 몫이 되면 보내기 · 읽기는 이름만 바꾼 새 공간(<space>~2 …)에 선다(tools/아르곤웹.js 공간고르기). 그래서 같은 줄의
// 이름 식구(<space>, <space>~N)를 모두 본다. 사람 몫인 공간은 두고(창은 누르지 않는다), 바꾼 공간은 원래 공간과 같은 잣대로 치운다 — 원래 공간이
// 돌아온 뒤에도 바꾼 공간이 창째 남지 않게. 바꾼 공간의 탭 기록은 탭기록 파일 이름에 ~N을 붙여 따로 둔다.
// 12-16 새 화면 — 입력창 · 보낸 글 · 답은 data-test-id로, 첨부는 「첨부된 파일」 목록으로 적혀 있다(tools/아르곤웹.mjs와 같은 이름). 옛 이름과 함께 본다.
// JOB = { space, 탭기록, 탭수명분 }
const fs = await import("node:fs/promises");
const J = globalThis.JOB || {};
const space = String(J.space || "");
const 수명 = (Number(J.탭수명분) || 120) * 60_000;
const log = (o) => console.log(JSON.stringify({ ...o, t: new Date().toISOString().slice(11, 23) }));
// 같은 계정의 새 채팅이 비었나(tools/아르곤웹.mjs 빈탭인가와 같은 잣대) — 대화 · 초안 · 첨부 · 보내기/중지 단추 · 보이는 진행 표시가 모두 없을 때만
const 빈화면 = () => {
  const ed = document.querySelector('[aria-label="Gemini 프롬프트 입력"]') || document.querySelector('[data-test-id="prompt-input"]');
  if (!ed || document.querySelectorAll("user-query, model-response").length || document.querySelectorAll('[data-test-id="user-query"], [data-test-id="model-response"]').length) return false;
  if ([...document.querySelectorAll('[contenteditable="true"], textarea')].some((e) => String(e.innerText || e.value || "").trim())) return false;
  if (document.querySelectorAll("uploader-file-preview").length || document.querySelectorAll('ul[aria-label="첨부된 파일"] > *').length) return false;
  if ([...document.querySelectorAll("button")].some((b) => { const l = b.getAttribute("aria-label") || ""; return !/옵션 더보기$/.test(l) && /메시지 보내기|대답 생성 중지|생성 중지|Stop|Send message/i.test(l); })) return false;
  return ![...document.querySelectorAll('[role="progressbar"], mat-spinner, mat-progress-spinner')].some((e) => {
    const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0;
  });
};
// 보내다 멈춘 새 채팅인가 — 대화가 없고 중지 단추(사이드바 「옵션 더보기」 빼고) · 보이는 진행 표시도 없을 때(초안 · 첨부 · 보내기 단추는 남아도 된다).
// 공간은 줄을 쥔 이 실행기만 쓰니 남이 쓰는 초안이 아니고, 사라진 글의 대화는 다음 「읽기」가 사이드바로 찾으니 닫아도 잃는 것이 없다
const 멈춘초안 = () => {
  if (!document.querySelector('[aria-label="Gemini 프롬프트 입력"]') && !document.querySelector('[data-test-id="prompt-input"]')) return false;
  if (document.querySelectorAll("user-query, model-response").length || document.querySelectorAll('[data-test-id="user-query"], [data-test-id="model-response"]').length) return false;
  if ([...document.querySelectorAll("button")].some((b) => { const l = b.getAttribute("aria-label") || ""; return !/옵션 더보기$/.test(l) && /대답 생성 중지|생성 중지|Stop/i.test(l); })) return false;
  return ![...document.querySelectorAll('[role="progressbar"], mat-spinner, mat-progress-spinner')].some((e) => {
    const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0;
  });
};
// 대화가 있고 답이 다 끝났나 — 보낸 글 · 답이 있고 중지 단추(사이드바 「옵션 더보기」 빼고) · 보이는 진행 표시가 없을 때
const 끝난대화 = () => {
  if (!document.querySelectorAll("user-query").length && !document.querySelectorAll('[data-test-id="user-query"]').length) return false;
  if (!document.querySelectorAll("model-response").length && !document.querySelectorAll('[data-test-id="model-response"]').length) return false;
  // 새 화면은 생각하는 동안 멈춤 단추가 안 보일 때가 있다 — 마지막 답의 상태도 본다(tools/아르곤웹.mjs answerNow와 같은 잣대, 12-17). 이때 닫으면 답을 잃는다
  const 끝답 = [...document.querySelectorAll('[data-test-id="model-response"]')].pop();
  if (끝답 && /^(streaming|pending)$/.test(끝답.getAttribute("data-turn-status") || "")) return false;
  if ([...document.querySelectorAll("button")].some((b) => { const l = b.getAttribute("aria-label") || ""; return !/옵션 더보기$/.test(l) && /대답 생성 중지|생성 중지|Stop/i.test(l); })) return false;
  return ![...document.querySelectorAll('[role="progressbar"], mat-spinner, mat-progress-spinner')].some((e) => {
    const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0;
  });
};
const 빈주소 = (u) => u === "about:blank" || /^chrome:\/\/new-?tab/.test(u);
const 식구꼴 = new RegExp(`^${space.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:~(\\d+))?$`);
const 순번 = (s) => Number((식구꼴.exec(s.name) || [])[1]) || 1;
const 식구 = space ? (await listTaskSpaces()).filter((s) => s && 식구꼴.test(String(s.name || ""))).sort((a, b) => 순번(a) - 순번(b)) : [];
if (!식구.length) log({ step: "space-none", space });
for (const 있는공간 of 식구) {
  const 이름 = 있는공간.name;
  const 탭기록 = J.탭기록 && 이름 !== space ? String(J.탭기록).replace(/(\.json)?$/i, `${이름.slice(space.length)}$1`) : J.탭기록;
  if (있는공간.ownership !== "agent") { log({ step: "space-skip", space: 이름, ownership: 있는공간.ownership }); continue; }
  const task = await taskSpace(있는공간.id);
  let 기록 = { 공간: task.spaceId, 탭: {} };
  if (탭기록) {
    try { const j = JSON.parse(await fs.readFile(탭기록, "utf8")); if (j && j.공간 === task.spaceId && j.탭 && typeof j.탭 === "object") 기록 = j; } catch { /* 처음 본다 */ }
  }
  const 지금 = Date.now();
  const 닫음 = [], 둠 = [];
  for (const p of await task.pages()) {
    const pu = await p.url().catch(() => "");
    const 처음 = Number(기록.탭[p.label]) || 지금;
    기록.탭[p.label] = 처음;
    const sorry = /sorry/i.test(pu);
    const 새채팅 = /^https:\/\/gemini\.google\.com\/u\/\d+\/app\/?$/.test(pu);
    const 빈 = !sorry && (빈주소(pu) || (새채팅 && await p.evaluate(빈화면).catch(() => false)));
    const 끝남 = !sorry && !빈 && /^https:\/\/gemini\.google\.com\/u\/\d+\/app\/[0-9a-f]+/.test(pu) && await p.evaluate(끝난대화).catch(() => false);
    const 멈춤 = !sorry && !빈 && 새채팅 && await p.evaluate(멈춘초안).catch(() => false);
    const 분 = Math.round((지금 - 처음) / 60_000);
    if (!sorry && (빈 || 끝남 || 멈춤 || 지금 - 처음 >= 수명)) {
      await p.close().catch(() => {});
      delete 기록.탭[p.label];
      닫음.push({ label: p.label, 까닭: 빈 ? "빈 탭" : 끝남 ? "끝난 대화" : 멈춤 ? "멈춘 초안" : "탭수명 지남", 분 });
    } else 둠.push({ label: p.label, sorry, 분, url: pu.replace(/[?#].*$/, "").slice(0, 80) });
  }
  const 남은 = new Set(둠.map((x) => x.label));
  for (const k of Object.keys(기록.탭)) if (!남은.has(k)) delete 기록.탭[k];
  // 사람이 연 탭(이름 없는 unknown 탭)은 ego가 지킨다 — 있으면 창을 두고 알린다. SDK가 남기는 빈 탭은 창 닫기를 막지 않는다
  const 사람탭 = (await task.tabs().catch(() => [])).filter((x) => !x.label && x.openedBy === "unknown" && !빈주소(String(x.url || "")));
  if (!둠.length && !사람탭.length) {
    await task.finish({ keep: [] });
    if (탭기록) await fs.unlink(탭기록).catch(() => {});
    log({ step: "space-finished", space: 이름, 닫음: 닫음.length });
  } else {
    if (탭기록) await fs.writeFile(탭기록, JSON.stringify(기록), "utf8").catch(() => {});
    log({ step: "space-kept", space: 이름, 닫음: 닫음.length, 둠: 둠.length, 사람탭: 사람탭.length, 탭: 둠 });
  }
}
