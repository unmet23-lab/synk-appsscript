import {openStudio} from './solio-studio-view.mjs';
export const KIND_LABELS = Object.freeze({
  lead: '놓친 매출',
  balance: '변경 견적과 잔금',
  shop: '가게 점검',
  delivery: '납품',
  tax: '정산',
  wait: '빈자리',
  faq: '반복 질문',
  work: '업종별 업무',
});

export const KIND_ORDER = Object.freeze([
  'lead',
  'balance',
  'shop',
  'delivery',
  'tax',
  'wait',
  'faq',
  'work',
]);

const STYLE_ATTR = 'data-solio-ops-style';
let activeStyleUsers = 0;

const CSS_TEXT = `
.sops-backdrop {
  --sops-bg: #0b0b0b;
  --sops-panel: #0e0e0e;
  --sops-surface: #131313;
  --sops-surface-hover: #181818;
  --sops-surface-active: #1c1c1c;
  --sops-line: rgba(255, 255, 255, 0.13);
  --sops-line-soft: rgba(255, 255, 255, 0.07);
  --sops-line-strong: rgba(255, 255, 255, 0.3);
  --sops-fg: #ffffff;
  --sops-fg-muted: #a8a8a8;
  --sops-fg-subtle: #8c8c8c;
  --sops-accent: #fed027;
  --sops-accent-ink: #0b0b0b;
  --sops-bad: #ff5d4f;
  --sops-warn: #d29922;
  --sops-ok: #3fb950;
  --sops-sel: rgba(255, 255, 255, 0.065);
  --sops-hover: rgba(255, 255, 255, 0.035);
  --sops-box: rgba(255, 255, 255, 0.04);
  --sops-top: 74px;
  --sops-gut: 28px;
  position: fixed;
  inset: 0;
  z-index: 9990;
  display: flex;
  align-items: stretch;
  justify-content: center;
  padding: var(--sops-top) 0 0;
  background: rgba(0, 0, 0, 0.5);
  color: var(--sops-fg);
  font-family: "SUIT Variable", "SUIT", -apple-system, BlinkMacSystemFont, "Malgun Gothic", sans-serif;
  font-size: 14px;
  line-height: 1.5;
  letter-spacing: -0.015em;
  box-sizing: border-box;
  color-scheme: dark;
}
body:has(.portal-window-bar:not([hidden]):not([aria-hidden="true"])):not(:has(#portal-entry[hidden])) .sops-backdrop:not([data-window-bar="hidden"]),
.sops-backdrop[data-window-bar="shown"] {
  inset: var(--sops-window-bar-h, var(--portal-chrome-h, 36px)) 0 0 0;
  padding-top: max(0px, calc(var(--sops-top) - var(--sops-window-bar-h, var(--portal-chrome-h, 36px))));
}
body:has(.orb-stage[data-lobby-theme="light"]) .sops-backdrop {
  --sops-bg: #ffffff;
  --sops-panel: #f6f7f9;
  --sops-surface: #eff1f5;
  --sops-surface-hover: #e5e8ef;
  --sops-surface-active: #dadfe8;
  --sops-line: rgba(0, 0, 0, 0.15);
  --sops-line-soft: rgba(0, 0, 0, 0.08);
  --sops-line-strong: rgba(0, 0, 0, 0.34);
  --sops-fg: #0b0b0b;
  --sops-fg-muted: #6b6b6b;
  --sops-fg-subtle: #767676;
  --sops-sel: rgba(10, 10, 10, 0.06);
  --sops-hover: rgba(10, 10, 10, 0.035);
  --sops-box: rgba(10, 10, 10, 0.035);
  --sops-accent: #fed027;
  --sops-accent-ink: #0b0b0b;
  --sops-bad: #b53426;
  --sops-warn: #bf8700;
  --sops-ok: #1a7f37;
  background: rgba(0, 0, 0, 0.38);
  color-scheme: light;
}
.sops-backdrop *, .sops-backdrop *::before, .sops-backdrop *::after {
  box-sizing: border-box;
  font-family: inherit;
}
.sops-window {
  width: 100%;
  max-height: 100%;
  -webkit-app-region: no-drag;
  height: 100%;
  background: var(--sops-bg);
  border: 0;
  border-top: 1px solid var(--sops-line);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.sops-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  min-height: 60px;
  padding: 10px var(--sops-gut);
  border-bottom: 1px solid var(--sops-line);
  background: var(--sops-bg);
  flex-shrink: 0;
  flex-wrap: wrap;
}
.sops-header-left, .sops-header-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  min-width: 0;
}
.sops-title-group {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.sops-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  border: 1px solid var(--sops-line-strong);
  background: transparent;
  flex-shrink: 0;
}
.sops-dot[data-connected="true"] {
  background: var(--sops-fg);
  border-color: var(--sops-fg);
}
.sops-title {
  margin: 0;
  font-size: 21px;
  font-weight: 800;
  letter-spacing: -0.045em;
  color: var(--sops-fg);
  white-space: nowrap;
}
.sops-meta-text {
  font-size: 12px;
  color: var(--sops-fg-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 280px;
  font-variant-numeric: tabular-nums;
}
.sops-month-box {
  display: inline-flex;
  align-items: center;
  border: 0;
  border-radius: 8px;
  box-shadow: inset 0 0 0 1px var(--sops-line);
  background: transparent;
  height: 34px;
  overflow: hidden;
}
.sops-month-step {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 34px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--sops-fg-muted);
  cursor: pointer;
  font: inherit;
}
.sops-month-step:hover:not(:disabled) {
  color: var(--sops-fg);
  background: var(--sops-surface-hover);
}
.sops-month-input {
  height: 34px;
  border: 0;
  background: transparent;
  color: var(--sops-fg);
  padding: 0 8px;
  font: inherit;
  font-size: 13.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  outline: none;
}
.sops-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 34px;
  padding: 0 13px;
  border: 0;
  border-radius: 8px;
  box-shadow: inset 0 0 0 1px var(--sops-line);
  background: transparent;
  color: var(--sops-fg);
  font: inherit;
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: background 120ms ease, box-shadow 120ms ease;
}
.sops-btn:hover:not(:disabled) {
  background: var(--sops-hover);
  box-shadow: inset 0 0 0 1px var(--sops-line-strong);
}
.sops-btn:focus-visible, .sops-input:focus-visible {
  outline: 2px solid var(--sops-fg);
  outline-offset: 2px;
}
/* 달 고르는 상자는 넘침을 자르므로 초점 선을 안쪽에 둔다 */
.sops-month-box :is(button, input):focus-visible {
  outline: 2px solid var(--sops-fg);
  outline-offset: -2px;
}
.sops-btn:disabled, .sops-month-step:disabled, .sops-month-input:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}
.sops-btn-accent {
  background: var(--sops-accent);
  box-shadow: none;
  color: var(--sops-accent-ink);
  font-weight: 700;
}
.sops-btn-accent:hover:not(:disabled) {
  background: #ffd93f;
  box-shadow: none;
}
.sops-btn-ghost {
  background: transparent;
  box-shadow: none;
  color: var(--sops-fg-muted);
}
.sops-subbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 8px var(--sops-gut);
  border-bottom: 1px solid var(--sops-line-soft);
  background: var(--sops-bg);
  font-size: 13px;
  color: var(--sops-fg-muted);
  flex-shrink: 0;
  flex-wrap: wrap;
}
.sops-subbar-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-wrap: wrap;
}
/* 상태줄. 창 맨 아래에 늘 같은 높이로 서서 누른 일의 진행과 결과(확인 필요, 저장 실패, 처리 결과)를 알린다.
   예전에는 이 알림이 몸통 위에 그때그때 새로 서서 몸통이 통째로 41px(진행 중), 55px(새로고침 단추가 붙은 확인 필요) 내려갔다 올라왔고,
   누른 단추가 손 밑에서 빠지거나 자세히 칸 밖으로 밀려났다(12-17). 새로고침 단추가 붙어도 높이가 그대로이게 단추를 낮게 두고,
   글이 한 줄을 넘을 때만 그만큼 높아진다 */
.sops-status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px 12px;
  min-height: 38px;
  padding: 5px var(--sops-gut);
  border-top: 1px solid var(--sops-line);
  background: var(--sops-bg);
  font-size: 13px;
  flex-shrink: 0;
  flex-wrap: wrap;
}
.sops-status .sops-btn {
  height: 26px;
  padding: 0 10px;
  font-size: 12.5px;
}
.sops-status-label {
  font-weight: 700;
  margin-right: 8px;
  color: var(--sops-fg);
}
/* 뜻을 전하는 색(DESIGN 6번). 문제(확인 필요, 저장 실패)는 빨강 점과 빨강 이름표, 확인할 것(새로고침 필요)은 호박 점, 끝남(처리 결과)은
   초록 점에 회색 글로 물러서고, 나머지(준비, 진행 중, 취소됨)는 회색 점이다. 실패와 처리 결과가 같은 흰 글이라 창 맨 아래에서 저장이 실패한 줄
   모르고 지나갈 수 있었다(12-17 사업 점검 창 검수 Fable F1). 점은 늘 서 있어 상태가 바뀌어도 이름표가 옆으로 움직이지 않는다 */
.sops-status-label::before {
  content: "";
  display: inline-block;
  width: 7px;
  height: 7px;
  margin-right: 8px;
  border-radius: 50%;
  vertical-align: 1px;
  background: var(--sops-fg-subtle);
}
.sops-status[data-ops-status="error"] .sops-status-label,
.sops-status[data-ops-status="save-error"] .sops-status-label {
  color: var(--sops-bad);
}
.sops-status[data-ops-status="error"] .sops-status-label::before,
.sops-status[data-ops-status="save-error"] .sops-status-label::before {
  background: var(--sops-bad);
}
.sops-status[data-ops-status="stale"] .sops-status-label::before {
  background: var(--sops-warn);
}
.sops-status[data-ops-status="message"] {
  color: var(--sops-fg-muted);
}
.sops-status[data-ops-status="message"] .sops-status-label {
  font-weight: 600;
  color: var(--sops-fg-muted);
}
.sops-status[data-ops-status="message"] .sops-status-label::before {
  background: var(--sops-ok);
}
.sops-status[data-ops-status="idle"] .sops-status-label {
  font-weight: 600;
  color: var(--sops-fg-muted);
}
/* 상태줄의 진행과 결과를 보조 기기에 읽어 주는 숨은 줄(role=status). 화면에는 자리를 차지하지 않는다 */
.sops-live {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  border: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.sops-notices {
  padding: 8px var(--sops-gut);
  border-bottom: 1px solid var(--sops-line-soft);
  max-height: 12vh;
  overflow-y: auto;
  background: var(--sops-bg);
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex-shrink: 0;
}
.sops-notice-item {
  font-size: 13px;
  color: var(--sops-fg-muted);
}
.sops-body {
  flex: 1;
  min-height: 0;
  display: flex;
  overflow: hidden;
}
.sops-center-stage {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: clamp(40px, 9vh, 96px) var(--sops-gut);
  display: flex;
  align-items: flex-start;
  justify-content: flex-start;
}
.sops-hero-box {
  width: min(640px, 100%);
  border: 0;
  background: none;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.sops-hero-title {
  margin: 0;
  font-size: clamp(28px, 2.6vw, 40px);
  line-height: 1.15;
  font-weight: 800;
  letter-spacing: -0.05em;
}
.sops-hero-desc {
  margin: 0;
  font-size: 15px;
  line-height: 1.6;
  color: var(--sops-fg-muted);
  white-space: pre-wrap;
}
.sops-hero-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 4px;
}
.sops-rail {
  width: clamp(360px, 32vw, 460px);
  max-width: 46%;
  flex-shrink: 0;
  border-right: 1px solid var(--sops-line);
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: thin;
  background: var(--sops-bg);
}
.sops-detail-pane {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: thin;
  background: var(--sops-bg);
  display: flex;
  flex-direction: column;
}
.sops-filter-bar {
  display: flex;
  gap: 2px 4px;
  padding: 12px 18px;
  border-bottom: 1px solid var(--sops-line-soft);
  flex-wrap: wrap;
}
.sops-chip {
  height: 30px;
  padding: 0 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--sops-fg-muted);
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-variant-numeric: tabular-nums;
}
.sops-chip:hover:not(:disabled) {
  color: var(--sops-fg);
  background: var(--sops-hover);
}
.sops-chip[data-active="true"] {
  color: var(--sops-fg);
  background: var(--sops-sel);
  font-weight: 700;
}
.sops-order-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border-radius: 4px;
  background: var(--sops-fg);
  color: var(--sops-bg);
  font-size: 11px;
  font-weight: 700;
}
.sops-card-list {
  display: flex;
  flex-direction: column;
}
.sops-card-row {
  width: 100%;
  text-align: left;
  padding: 14px 18px;
  border: 0;
  border-bottom: 1px solid var(--sops-line-soft);
  border-left: 0;
  background: transparent;
  color: var(--sops-fg);
  font: inherit;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.sops-card-row:hover {
  background: var(--sops-hover);
}
.sops-card-row[data-selected="true"] {
  background: var(--sops-sel);
  box-shadow: inset 2px 0 0 var(--sops-fg);
}
.sops-row-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.sops-tag-group {
  display: flex;
  align-items: center;
  gap: 4px 14px;
  flex-wrap: wrap;
}
.sops-tag {
  display: inline-flex;
  align-items: center;
  height: auto;
  padding: 0;
  border: 0;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--sops-fg-muted);
}
.sops-tag[data-accent="true"] {
  color: var(--sops-fg);
  font-weight: 700;
}
.sops-card-title {
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.03em;
  line-height: 1.35;
  color: var(--sops-fg);
  word-break: keep-all;
  overflow-wrap: anywhere;
}
.sops-card-preview {
  font-size: 13px;
  line-height: 1.5;
  color: var(--sops-fg-muted);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: keep-all;
  overflow-wrap: anywhere;
}
.sops-empty-box {
  padding: 28px 18px;
  color: var(--sops-fg-muted);
  font-size: 14px;
  border-bottom: 1px solid var(--sops-line-soft);
}
.sops-recipes-section {
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  background: var(--sops-bg);
  border-top: 1px solid var(--sops-line);
}
.sops-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.sops-section-title {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--sops-fg);
}
.sops-help {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--sops-fg-subtle);
}
.sops-recipe-list {
  display: flex;
  flex-direction: column;
  gap: 0;
  border-top: 1px solid var(--sops-line-soft);
}
.sops-recipe-item {
  border: 0;
  border-bottom: 1px solid var(--sops-line-soft);
  background: none;
  padding: 10px 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.sops-recipe-info {
  min-width: 0;
  flex: 1;
}
.sops-recipe-name {
  font-size: 13px;
  font-weight: 600;
  word-break: break-word;
}
.sops-recipe-kinds {
  font-size: 11px;
  color: var(--sops-fg-muted);
  margin-top: 2px;
}
.sops-builder {
  border: 0;
  border-top: 1px solid var(--sops-line-soft);
  background: none;
  padding: 12px 0 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.sops-chip-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.sops-input-row {
  display: flex;
  gap: 8px;
  align-items: center;
}
.sops-input {
  flex: 1;
  min-width: 0;
  height: 36px;
  padding: 0 11px;
  border: 1px solid var(--sops-line);
  border-radius: 8px;
  background: var(--sops-box);
  color: var(--sops-fg);
  font: inherit;
  font-size: 13.5px;
}
.sops-count {
  font-size: 11px;
  color: var(--sops-fg-subtle);
  font-variant-numeric: tabular-nums;
}
.sops-detail-inner {
  padding: 28px var(--sops-gut) 32px;
  display: flex;
  flex-direction: column;
  gap: 22px;
}
.sops-detail-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.sops-detail-title {
  margin: 0;
  font-size: 34px;
  font-weight: 800;
  line-height: 1.15;
  letter-spacing: -0.045em;
  word-break: keep-all;
  overflow-wrap: anywhere;
}
.sops-detail-text {
  margin: 0;
  font-size: 15px;
  line-height: 1.65;
  color: var(--sops-fg-muted);
  white-space: pre-wrap;
  word-break: keep-all;
  overflow-wrap: anywhere;
}
.sops-block {
  border: 0;
  border-top: 1px solid var(--sops-line);
  background: none;
  padding: 16px 0 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.sops-draft {
  margin: 0;
  padding: 16px 18px;
  border: 1px solid var(--sops-line);
  border-radius: 10px;
  background: var(--sops-box);
  color: var(--sops-fg);
  font: inherit;
  font-size: 14.5px;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: keep-all;
  overflow-wrap: anywhere;
}
.sops-choice-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.sops-detail-footer {
  margin-top: auto;
  padding: 12px var(--sops-gut);
  border-top: 1px solid var(--sops-line);
  background: var(--sops-bg);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  font-size: 13px;
  color: var(--sops-fg-muted);
}

.sops-window {
  max-height: 100%;
  -webkit-app-region: no-drag;
}
.sops-header-right, .sops-subbar {
  flex-wrap: wrap;
  max-width: 100%;
}
.sops-month-reset {
  height: 34px;
  padding: 0 9px;
  border: 0;
  border-left: 1px solid var(--sops-line-soft);
  background: transparent;
  color: var(--sops-fg-muted);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.sops-month-reset:hover:not(:disabled) {
  background: var(--sops-surface-hover);
  color: var(--sops-fg);
}
.sops-month-reset:disabled {
  opacity: 0.4;
  cursor: default;
}
@media (max-width: 820px) {
  .sops-header-right { gap: 6px; }
  .sops-header-right .sops-btn { padding-inline: 8px; }
  .sops-header-right .sops-month-step { padding: 0; text-align: center; }
  .sops-backdrop {
    --sops-gut: 16px;
  }
  .sops-window {
    width: 100%;
    height: 100%;
    max-height: 100%;
  }
  .sops-header, .sops-subbar, .sops-status, .sops-notices {
    padding-left: 16px;
    padding-right: 16px;
  }
  .sops-detail-title {
    font-size: 26px;
  }
  .sops-meta-text {
    max-width: 170px;
  }
  .sops-rail {
    width: 100%;
    max-width: 100%;
    border-right: 0;
  }
  .sops-window[data-detail-open="true"] .sops-rail {
    display: none;
  }
  .sops-window[data-detail-open="false"] .sops-detail-pane {
    display: none;
  }
  .sops-detail-inner {
    padding: 18px 14px;
  }
  .sops-detail-footer {
    padding: 14px;
  }
}
.sops-kind-text {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--sops-fg-subtle);
}
.sops-quick-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 18px;
  border-bottom: 1px solid var(--sops-line-soft);
  background: var(--sops-bg);
  font-size: 13px;
  color: var(--sops-fg-muted);
}
.sops-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.sops-section-head .sops-section-title {
  margin: 0;
}
.sops-copy-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.sops-draft {
  user-select: text;
}
.sops-chip[data-active="true"] {
  color: var(--sops-fg);
  background: var(--sops-sel);
  font-weight: 700;
}
.sops-rail .sops-btn-accent,
.sops-window:has(.sops-body[data-ops-connection="connected"]) .sops-header .sops-btn-accent {
  background: var(--sops-surface-active);
  border-color: var(--sops-line-strong);
  color: var(--sops-fg);
}
.sops-header-left button,
.sops-header [data-ops-nav="back"],
.sops-header [data-ops-action="back"] {
  display: none !important;
}
@media (min-width: 821px) {
  .sops-detail-nav [data-ops-nav="back"] {
    display: none;
  }
}
@media (max-width: 640px) {
  .sops-backdrop {
    --sops-top: 116px;
  }
}
`;

function acquireStyle(doc) {
  if (!doc || !doc.head) return;
  activeStyleUsers += 1;
  if (!doc.head.querySelector(`style[${STYLE_ATTR}]`)) {
    const style = doc.createElement('style');
    style.setAttribute(STYLE_ATTR, '1');
    style.textContent = CSS_TEXT;
    doc.head.appendChild(style);
  }
}

function releaseStyle(doc) {
  activeStyleUsers = Math.max(0, activeStyleUsers - 1);
  if (activeStyleUsers === 0 && doc && doc.head) {
    const existing = doc.head.querySelector(`style[${STYLE_ATTR}]`);
    if (existing) existing.remove();
  }
}

function toPlainString(value, fallback = '') {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return fallback;
}

function dedupeStrings(items) {
  const seen = new Set();
  const out = [];
  if (!Array.isArray(items)) return out;
  for (const item of items) {
    const s = toPlainString(item).trim();
    if (s && !seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  }
  return out;
}

export function formatKindLabel(kind) {
  const key = toPlainString(kind).trim();
  return Object.prototype.hasOwnProperty.call(KIND_LABELS, key) ? KIND_LABELS[key] : (key || '기타 업무');
}

export function shiftYearMonth(month, delta) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(toPlainString(month).trim());
  if (!match) return '';
  const total = Number(match[1]) * 12 + (Number(match[2]) - 1) + Number(delta || 0);
  if (total < 0) return '';
  const y = Math.floor(total / 12);
  const m = (total % 12) + 1;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
}

export function normalizeOpsData(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const cards = Array.isArray(raw.cards)
    ? raw.cards
        .filter((c) => c && typeof c === 'object')
        .map((c, idx) => ({
          id: toPlainString(c.id, `card-${idx}`),
          kind: toPlainString(c.kind, 'work'),
          title: toPlainString(c.title, '제목 없음'),
          detail: toPlainString(c.detail),
          draft: typeof c.draft === 'string' ? c.draft : '',
          label: typeof c.label === 'string' ? c.label : '',
          canExport: Boolean(c.canExport),
          blocked: Boolean(c.blocked),
          choices: Array.isArray(c.choices)
            ? c.choices
                .filter((ch) => ch && typeof ch === 'object' && toPlainString(ch.id))
                .map((ch) => ({
                  id: toPlainString(ch.id),
                  label: toPlainString(ch.label, toPlainString(ch.id)),
                }))
            : [],
        }))
    : [];

  const recipes = Array.isArray(raw.recipes)
    ? raw.recipes
        .filter((r) => r && typeof r === 'object' && toPlainString(r.id))
        .map((r) => ({
          id: toPlainString(r.id),
          name: toPlainString(r.name, '이름 없는 전용 버튼').slice(0, 32),
          kinds: dedupeStrings(r.kinds),
        }))
    : [];

  return {
    revision: toPlainString(raw.revision),
    asOf: toPlainString(raw.asOf),
    month: toPlainString(raw.month),
    source: toPlainString(raw.source),
    notices: Array.isArray(raw.notices) ? raw.notices.map((n) => toPlainString(n)).filter(Boolean) : [],
    cards,
    recipes,
    suggestion: dedupeStrings(raw.suggestion),
    message: toPlainString(raw.message),
  };
}

export function buildOrderedKinds(cards = [], suggestion = []) {
  const present = new Set();
  if (Array.isArray(cards)) {
    for (const card of cards) {
      const k = toPlainString(card?.kind).trim();
      if (k) present.add(k);
    }
  }
  const ordered = [];
  const pushIfPresent = (k) => {
    if (present.has(k) && !ordered.includes(k)) ordered.push(k);
  };
  for (const k of dedupeStrings(suggestion)) pushIfPresent(k);
  for (const k of KIND_ORDER) pushIfPresent(k);
  for (const k of present) pushIfPresent(k);
  return ordered;
}

export function resolveOpsApi(options = {}) {
  if (!options || typeof options !== 'object') return null;
  return options.api || options.productBridges?.solioOps || options.solioOps || null;
}

function classifyFailure(code, action) {
  const upper = toPlainString(code).toUpperCase();
  if (upper === 'STALE' || upper.includes('STALE')) return 'stale';
  if (upper.includes('CANCEL') || upper.includes('ABORT')) return 'cancelled';
  if (
    action === 'export' ||
    action === 'saveRecipe' ||
    action === 'runRecipe' ||
    upper.includes('SAVE') ||
    upper.includes('EXPORT') ||
    upper.includes('WRITE')
  ) {
    return 'save-error';
  }
  return 'error';
}

function isAccountChangeCode(code) {
  const upper = toPlainString(code).toUpperCase();
  return upper === 'ACCOUNT_CHANGED' || upper === 'AUTH_CHANGED';
}

function makeEl(doc, tag, props = {}, children = []) {
  const node = doc.createElement(tag);
  for (const [key, val] of Object.entries(props)) {
    if (val === undefined || val === null || val === false) continue;
    if (key === 'className') node.className = val;
    else if (key === 'text') node.textContent = toPlainString(val);
    else if (key === 'dataset') {
      for (const [dk, dv] of Object.entries(val)) {
        if (dv !== undefined && dv !== null) node.dataset[dk] = toPlainString(dv);
      }
    } else if (key.startsWith('on') && typeof val === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), val);
    } else if (key === 'disabled' || key === 'value' || key === 'type' || key === 'placeholder' || key === 'maxLength') {
      node[key] = val;
    } else {
      node.setAttribute(key, val === true ? '' : toPlainString(val));
    }
  }
  const list = Array.isArray(children) ? children : [children];
  for (const child of list) {
    if (child === undefined || child === null || child === false) continue;
    if (typeof child === 'string' || typeof child === 'number') {
      node.appendChild(doc.createTextNode(String(child)));
    } else {
      node.appendChild(child);
    }
  }
  return node;
}

function createPanelCore(options = {}, mountTarget = null) {
  const api = resolveOpsApi(options);
  const onData = typeof options?.onData === 'function' ? options.onData : null;
  const onClose = typeof options?.onClose === 'function' ? options.onClose : null;
  const getAccountKey = typeof options?.getAccountKey === 'function' ? options.getAccountKey : null;

  const target = mountTarget || options?.mountTarget || (typeof document !== 'undefined' ? document.body : null);
  const doc = target?.ownerDocument || (typeof document !== 'undefined' ? document : null);
  if (!doc || !target) {
    throw new Error('화면 마운트 대상을 찾을 수 없습니다.');
  }

  const readCurrentAccount = () => {
    if (getAccountKey) return toPlainString(getAccountKey());
    return toPlainString(options?.accountKey ?? options?.accountId ?? '');
  };

  const initialData = normalizeOpsData(options?.data ?? null);
  const hasValidApi = Boolean(api && typeof api.snapshot === 'function' && typeof api.run === 'function');

  const state = {
    disposed: false,
    accountKey: readCurrentAccount(),
    accountEpoch: 1,
    requestSeq: 0,
    loading: false,
    pendingLabel: '',
    data: initialData,
    bannerKind: !hasValidApi ? 'error' : '',
    bannerCode: !hasValidApi ? 'NO_BRIDGE' : '',
    bannerText: !hasValidApi ? '업무 연결 도구가 준비되지 않았습니다.' : '',
    filterKind: 'all',
    selectedCardId: initialData?.cards?.[0]?.id || '',
    detailOpen: false,
    recipeKinds: [],
    recipeName: '',
  };

  acquireStyle(doc);

  const root = makeEl(doc, 'div', {
    className: 'sops-backdrop',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': '사업 점검',
  });

  target.appendChild(root);
  /* 상태줄의 진행과 결과를 보조 기기에 읽어 줄 숨은 줄. 창은 그릴 때마다 통째로 새로 지어지고, 새로 지어 넣은 상태 노드는 읽히지 않는다.
     그래서 이 줄만 창 밖, 대화 칸 뿌리에 한 번 두고 글이 바뀔 때만 갈아 끼운다(12-17 사업 점검 창 검수 Fable F1) */
  const live = makeEl(doc, 'div', { className: 'sops-live', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
  root.appendChild(live);
  let winEl = null;
  const prevActiveEl = doc.activeElement;
  const getFocusableEls = () => Array.from(root.querySelectorAll('button, input')).filter((el) => {
    if (el.disabled || el.hasAttribute?.('disabled') || el.type === 'hidden' || el.tabIndex < 0) return false;
    if (root.getClientRects?.().length && !el.getClientRects?.().length) return false;
    for (let n = el; n; n = n === root ? null : n.parentElement) {
      if (n.hidden) return false;
      const s = doc.defaultView?.getComputedStyle?.(n) || n.style;
      if (s && (s.display === 'none' || s.visibility === 'hidden')) return false;
    }
    return true;
  });

  let dismissStudio=null;
  function launchStudio(start='') {
    if(dismissStudio||!state.data||state.loading)return;
    dismissStudio=openStudio(doc,api,state.data.revision,cardId=>{
      dismissStudio=null;
      if(state.disposed)return;
      if(cardId){
        state.filterKind='all';
        state.selectedCardId=cardId;
        state.detailOpen=true;
      }
      void requestSnapshot();
    },start);
  }
  function clearSensitiveState() {
    dismissStudio?.();dismissStudio=null;
    state.data = null;
    state.loading = false;
    state.pendingLabel = '';
    state.bannerKind = '';
    state.bannerCode = '';
    state.bannerText = '';
    state.filterKind = 'all';
    state.selectedCardId = '';
    state.detailOpen = false;
    state.recipeKinds = [];
    state.recipeName = '';
  }

  function syncSelectionWithData(nextData) {
    if (!nextData) {
      state.selectedCardId = '';
      state.detailOpen = false;
      state.recipeKinds = [];
      state.filterKind = 'all';
      return;
    }
    const presentKinds = new Set(nextData.cards.map((c) => c.kind));
    if (state.filterKind !== 'all' && !presentKinds.has(state.filterKind)) {
      state.filterKind = 'all';
    }
    state.recipeKinds = state.recipeKinds.filter((k) => presentKinds.has(k));
    const stillExists = nextData.cards.some((c) => c.id === state.selectedCardId);
    if (!stillExists) {
      state.selectedCardId = nextData.cards[0]?.id || '';
      state.detailOpen = false;
    }
  }

  function resetForAccountChange(nextKey = '') {
    if (state.disposed) return;
    state.accountEpoch += 1;
    state.requestSeq += 1;
    state.accountKey = toPlainString(nextKey);
    clearSensitiveState();
    render();
    if (hasValidApi) {
      void requestSnapshot('계정이 변경되어 업무 자료를 새로 확인하고 있습니다.');
    } else {
      state.bannerKind = 'error';
      state.bannerText = '업무 연결 도구가 준비되지 않았습니다.';
      render();
    }
  }

  function verifySameAccount(startKey) {
    if (!getAccountKey) return true;
    const nowKey = toPlainString(getAccountKey());
    if (nowKey !== startKey) {
      resetForAccountChange(nowKey);
      return false;
    }
    return true;
  }

  async function executeRequest(label, actionName, runner) {
    if (state.disposed) return;
    if (!hasValidApi) {
      state.bannerKind = 'error';
      state.bannerCode = 'NO_BRIDGE';
      state.bannerText = '업무 연결 도구가 준비되지 않았습니다.';
      render();
      return;
    }
    const startAccount = getAccountKey ? toPlainString(getAccountKey()) : state.accountKey;
    if (getAccountKey && startAccount !== state.accountKey) {
      resetForAccountChange(startAccount);
      return;
    }
    const myEpoch = state.accountEpoch;
    const mySeq = ++state.requestSeq;
    state.loading = true;
    state.pendingLabel = label;
    render();

    let res;
    try {
      res = await Promise.resolve().then(runner);
    } catch {
      res = { ok: false, code: 'INTERNAL_ERROR', message: '요청 처리 중 문제가 발생했습니다.' };
    }

    if (state.disposed || myEpoch !== state.accountEpoch) return;
    if (!verifySameAccount(startAccount)) return;
    if (mySeq !== state.requestSeq) return;

    state.loading = false;
    state.pendingLabel = '';

    if (res && res.ok === true && res.data && typeof res.data === 'object') {
      const normalized = normalizeOpsData(res.data);
      state.data = normalized;
      state.bannerKind = '';
      state.bannerCode = '';
      state.bannerText = '';
      if (actionName === 'saveRecipe') {
        state.recipeName = '';
        state.recipeKinds = [];
      }
      syncSelectionWithData(normalized);
      render();
      if (onData) onData(res.data);
      return;
    }

    const code = toPlainString(res?.code, 'ERROR');
    const msg = toPlainString(res?.message, '요청을 완료하지 못했습니다.');
    if (isAccountChangeCode(code)) {
      resetForAccountChange(readCurrentAccount());
      return;
    }
    state.bannerKind = classifyFailure(code, actionName);
    state.bannerCode = code;
    state.bannerText = msg;
    render();
  }

  function extractMonth(val) {
    const m = typeof val === 'string' ? val.trim().match(/^(\d{4}-\d{2})/) : null;
    return m ? m[1] : '';
  }
  function resolveShownMonth(d) { return d.month; }
  function isFolderConnected() { return Boolean(state.data?.source); }
  function hasCardChoices(card) { return card.choices.length > 0; }
  function syncWindowBarOffset(targetDoc) {
    const backdropEl = targetDoc?.querySelector?.('.sops-backdrop');
    if (!backdropEl) return;
    const bar = targetDoc.querySelector?.('.portal-window-bar');
    const win = targetDoc.defaultView || (typeof window !== 'undefined' ? window : null);
    const hide = () => {
      backdropEl.dataset.windowBar = 'hidden';
      backdropEl.style?.removeProperty?.('--sops-window-bar-h');
    };
    if (!bar || bar.hidden || bar.getAttribute?.('aria-hidden') === 'true') { hide(); return; }
    let cur = bar;
    while (cur && cur !== targetDoc.body && cur !== targetDoc.documentElement) {
      if (cur.hidden) { hide(); return; }
      const cs = win && typeof win.getComputedStyle === 'function' ? win.getComputedStyle(cur) : null;
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) { hide(); return; }
      cur = cur.parentElement;
    }
    const rectH = typeof bar.getBoundingClientRect === 'function' ? bar.getBoundingClientRect().height : 0;
    if (rectH > 0) {
      backdropEl.style?.setProperty?.('--sops-window-bar-h', `${Math.ceil(rectH)}px`);
    } else {
      const entry = bar.closest?.('#portal-entry') || bar;
      const es = win && typeof win.getComputedStyle === 'function' ? win.getComputedStyle(entry) : null;
      const bs = win && typeof win.getComputedStyle === 'function' ? win.getComputedStyle(bar) : null;
      const h = (es && es.getPropertyValue?.('--portal-chrome-h')?.trim()) || (bs && bs.height && bs.height !== 'auto' ? bs.height : '');
      if (h === '0' || h === '0px') { hide(); return; }
      if (h && !h.includes('var(')) backdropEl.style?.setProperty?.('--sops-window-bar-h', h);
      else backdropEl.style?.removeProperty?.('--sops-window-bar-h');
    }
    backdropEl.dataset.windowBar = 'shown';
  }
  function requestSnapshot(customLabel = '사업 자료를 점검하고 있습니다.') {
    return executeRequest(customLabel, 'snapshot', () => api.snapshot());
  }

  function requestAction(action, extra = {}, label = '요청을 처리하고 있습니다.') {
    if (!state.data) {
      return requestSnapshot();
    }
    const payload = {
      action,
      revision: state.data.revision,
      ...extra,
    };
    return executeRequest(label, action, () => api.run(payload));
  }

  function cleanup() {
    dismissStudio?.();dismissStudio=null;
    if (state.disposed) return;
    state.disposed = true;
    state.accountEpoch += 1;
    state.requestSeq += 1;
    doc.removeEventListener('keydown', handleKeyDown);
    if (typeof window !== 'undefined') {
      window.removeEventListener('solio:account-changed', handleWindowAccountEvent);
      window.removeEventListener('synk:account-changed', handleWindowAccountEvent);
      window.removeEventListener('account-changed', handleWindowAccountEvent);
    }
    if (typeof unsubscribeAccount === 'function') {
      try {
        unsubscribeAccount();
      } catch {
        /* 로그 남기지 않음 */
      }
    }
    clearSensitiveState();
    root.textContent = '';
    root.remove();
    if (prevActiveEl && !prevActiveEl.disabled && prevActiveEl.isConnected !== false && typeof prevActiveEl.focus === 'function') { prevActiveEl.focus({ preventScroll: true }); }
    releaseStyle(doc);
  }

  function closeByUser() {
    if (state.disposed) return;
    cleanup();
    if (onClose) onClose();
  }

  function handleKeyDown(e) {
    if(dismissStudio)return;
    if (!state.disposed && e.repeat && e.key === 'Enter') {
      e.preventDefault?.();
      e.stopPropagation?.();
      return;
    }
    if (e.key === 'Tab') {
      const els = getFocusableEls();
      e.preventDefault();
      if (!els.length) return;
      const i = els.indexOf(doc.activeElement);
      const next = e.shiftKey ? els[i <= 0 ? els.length - 1 : i - 1] : els[i < 0 || i === els.length - 1 ? 0 : i + 1];
      next.focus();
      return;
    }
    if (state.disposed || e.key !== 'Escape') return;
    e.stopPropagation();
    const isNarrow = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 820px)').matches
      : false;
    if (state.detailOpen && isNarrow) {
      state.detailOpen = false;
      render();
      return;
    }
    closeByUser();
  }

  function handleWindowAccountEvent(e) {
    const nextKey = toPlainString(e?.detail?.accountKey ?? e?.detail?.accountId ?? e?.detail?.userId ?? ` switched-${Date.now()}`);
    resetForAccountChange(nextKey);
  }

  doc.addEventListener('keydown', handleKeyDown);
  if (typeof window !== 'undefined') {
    window.addEventListener('solio:account-changed', handleWindowAccountEvent);
    window.addEventListener('synk:account-changed', handleWindowAccountEvent);
    window.addEventListener('account-changed', handleWindowAccountEvent);
  }
  const unsubscribeAccount = typeof options?.subscribeAccount === 'function'
    ? options.subscribeAccount((nextKey) => resetForAccountChange(nextKey))
    : null;

  /* 창 맨 아래의 상태줄. 쉴 때도 「준비」로 늘 서 있어, 일을 시키고 끝날 때 몸통이 밀리지 않는다(CSS의 .sops-status) */
  function buildStatusNode() {
    const line = (kind, label, text, action = null) => {
      const speech = kind === 'idle' ? '' : [label, text].filter(Boolean).join(' ');
      if (live.textContent !== speech) live.textContent = speech;
      return makeEl(doc, 'div', {
        className: 'sops-status',
        dataset: { opsStatus: kind },
      }, [
        makeEl(doc, 'div', {}, [
          makeEl(doc, 'span', { className: 'sops-status-label', text: label }),
          text ? makeEl(doc, 'span', { text }) : null,
        ]),
        action,
      ]);
    };

    if (state.loading) {
      return line('loading', '진행 중', state.pendingLabel || '자료를 불러오고 있습니다.');
    }

    if (state.bannerKind) {
      const labelMap = {
        stale: '새로고침 필요',
        cancelled: '취소됨',
        'save-error': '저장 실패',
        error: '확인 필요',
      };
      const defaultGuide = state.bannerKind === 'stale'
        ? '자료가 변경되었습니다. 새로고침해 최신 상태를 불러와 주세요.'
        : state.bannerText;
      const detailText = state.bannerKind === 'stale' && state.bannerText && state.bannerText !== defaultGuide
        ? `${defaultGuide} (${state.bannerText})`
        : defaultGuide;

      return line(state.bannerKind, labelMap[state.bannerKind] || '안내', detailText, hasValidApi
        ? makeEl(doc, 'button', {
            type: 'button',
            className: state.bannerKind === 'stale' ? 'sops-btn sops-btn-accent' : 'sops-btn',
            dataset: { opsAction: 'retry' },
            text: '새로고침',
            onClick: () => requestSnapshot('최신 업무 자료를 다시 불러오고 있습니다.'),
          })
        : null);
    }

    if (state.data && state.data.message) {
      return line('message', '처리 결과', state.data.message);
    }

    return line('idle', '준비', '');
  }

  function buildRecipesSection(data) {
    const orderedKinds = buildOrderedKinds(data.cards, data.suggestion);
    const kindCounts = new Map();
    for (const card of data.cards) {
      kindCounts.set(card.kind, (kindCounts.get(card.kind) || 0) + 1);
    }
    const suggestedAvailable = data.suggestion.filter((k) => kindCounts.has(k));

    let saveBtnRef = null;
    let countRef = null;
    const syncBuilderButton = () => {
      const trimmed = state.recipeName.trim().slice(0, 32);
      if (countRef) countRef.textContent = `${state.recipeName.length}/32`;
      if (saveBtnRef) {
        saveBtnRef.disabled = state.loading || trimmed.length === 0 || state.recipeKinds.length === 0;
      }
    };

    const nameInput = makeEl(doc, 'input', {
      type: 'text',
      className: 'sops-input',
      placeholder: '전용 버튼 이름 (최대 32자)',
      maxLength: 32,
      value: state.recipeName,
      disabled: state.loading || orderedKinds.length === 0,
      'aria-label': '전용 버튼 이름',
      onInput: (e) => {
        const nextVal = toPlainString(e.target?.value).slice(0, 32);
        if (e.target && e.target.value !== nextVal) e.target.value = nextVal;
        state.recipeName = nextVal;
        syncBuilderButton();
      },
    });

    countRef = makeEl(doc, 'span', {
      className: 'sops-count',
      text: `${state.recipeName.length}/32`,
    });

    saveBtnRef = makeEl(doc, 'button', {
      type: 'button',
      className: 'sops-btn',
      dataset: { opsAction: 'saveRecipe' },
      text: '전용 버튼 저장',
      disabled: state.loading || state.recipeName.trim().length === 0 || state.recipeKinds.length === 0,
      onClick: () => {
        const kinds = dedupeStrings(state.recipeKinds);
        const name = state.recipeName.trim().slice(0, 32);
        if (!kinds.length || !name) return;
        void requestAction('saveRecipe', { kinds, name }, '전용 버튼을 저장하고 있습니다.');
      },
    });

    return makeEl(doc, 'section', { className: 'sops-recipes-section' }, [
      makeEl(doc, 'div', { className: 'sops-section-head' }, [
        makeEl(doc, 'h3', { className: 'sops-section-title', text: '전용 버튼' }),
        suggestedAvailable.length > 0
          ? makeEl(doc, 'button', {
              type: 'button',
              className: 'sops-btn sops-btn-ghost',
              text: '추천 순서 담기',
              disabled: state.loading,
              onClick: () => {
                state.recipeKinds = dedupeStrings(suggestedAvailable);
                render();
              },
            })
          : null,
      ]),
      makeEl(doc, 'p', {
        className: 'sops-help',
        text: isFolderConnected() ? '고른 순서대로 업무 폴더의 새 결과 폴더에 바로 저장합니다(자동 발송이나 게시 없음).' : '저장할 때 위치를 물어 고른 순서대로 저장합니다(자동 발송이나 게시 없음).',
      }),
      data.recipes.length > 0
        ? makeEl(doc, 'div', { className: 'sops-recipe-list' }, data.recipes.map((recipe) =>
            makeEl(doc, 'div', {
              className: 'sops-recipe-item',
              dataset: { recipeId: recipe.id },
            }, [
              makeEl(doc, 'div', { className: 'sops-recipe-info' }, [
                makeEl(doc, 'div', { className: 'sops-recipe-name', text: recipe.name }),
                makeEl(doc, 'div', {
                  className: 'sops-recipe-kinds',
                  text: recipe.kinds.map((k, idx) => `${idx + 1}. ${formatKindLabel(k)}`).join(' / '),
                }),
              ]),
              makeEl(doc, 'div', { className: 'sops-subbar-actions' }, [
                makeEl(doc, 'button', {
                  type: 'button',
                  className: 'sops-btn sops-btn-accent',
                  dataset: { opsAction: 'runRecipe', recipeId: recipe.id },
                  text: '일괄 저장',
                  disabled: state.loading,
                  onClick: () => requestAction('runRecipe', { id: recipe.id }, '전용 버튼 출력물 저장을 확인하고 있습니다.'),
                }),
                makeEl(doc, 'button', {
                  type: 'button',
                  className: 'sops-btn sops-btn-ghost',
                  dataset: { opsAction: 'removeRecipe', recipeId: recipe.id },
                  text: '삭제',
                  disabled: state.loading,
                  onClick: () => requestAction('removeRecipe', { id: recipe.id }, '전용 버튼을 삭제하고 있습니다.'),
                }),
              ]),
            ])
          ))
        : makeEl(doc, 'p', { className: 'sops-help', text: '저장된 전용 버튼이 없습니다.' }),
      orderedKinds.length > 0
        ? makeEl(doc, 'div', { className: 'sops-builder' }, [
            makeEl(doc, 'div', { className: 'sops-section-head' }, [
              makeEl(doc, 'span', {
                className: 'sops-help',
                text: state.recipeKinds.length > 0
                  ? `선택 순서: ${state.recipeKinds.map((k, i) => `${i + 1}. ${formatKindLabel(k)}`).join(' → ')}`
                  : '아래 업무 종류를 클릭해 저장할 순서를 정하세요.',
              }),
              state.recipeKinds.length > 0
                ? makeEl(doc, 'button', {
                    type: 'button',
                    className: 'sops-chip',
                    text: '순서 비우기',
                    disabled: state.loading,
                    onClick: () => {
                      state.recipeKinds = [];
                      render();
                    },
                  })
                : null,
            ]),
            makeEl(doc, 'div', { className: 'sops-chip-wrap' }, orderedKinds.map((kind) => {
              const orderIdx = state.recipeKinds.indexOf(kind);
              const selected = orderIdx !== -1;
              return makeEl(doc, 'button', {
                type: 'button',
                className: 'sops-chip',
                dataset: { active: selected ? 'true' : 'false', recipeKind: kind },
                disabled: state.loading,
                onClick: () => {
                  if (selected) {
                    state.recipeKinds = state.recipeKinds.filter((k) => k !== kind);
                  } else {
                    state.recipeKinds = dedupeStrings([...state.recipeKinds, kind]);
                  }
                  render();
                },
              }, [
                selected ? makeEl(doc, 'span', { className: 'sops-order-badge', text: String(orderIdx + 1) }) : null,
                makeEl(doc, 'span', { text: `${formatKindLabel(kind)} (${kindCounts.get(kind) || 0})` }),
              ]);
            })),
            makeEl(doc, 'div', { className: 'sops-input-row' }, [nameInput, countRef, saveBtnRef]),
          ])
        : makeEl(doc, 'p', {
            className: 'sops-help',
            text: '업무 자료를 입력해 항목이 표시되면 종류를 골라 새 전용 버튼을 만들 수 있습니다.',
          }),
    ]);
  }

  function buildDetailPane(card) {
    if (!card) {
      return makeEl(doc, 'main', { className: 'sops-detail-pane' }, [
        makeEl(doc, 'div', { className: 'sops-center-stage' }, [
          makeEl(doc, 'p', { className: 'sops-help', text: '왼쪽 목록에서 점검할 업무 카드를 선택하세요.' }),
        ]),
      ]);
    }

    return makeEl(doc, 'main', {
      className: 'sops-detail-pane',
      dataset: { cardId: card.id },
    }, [
      makeEl(doc, 'div', { className: 'sops-detail-inner' }, [
        makeEl(doc, 'div', { className: 'sops-detail-nav' }, [
          makeEl(doc, 'button', {
            type: 'button',
            className: 'sops-btn sops-btn-ghost',
            dataset: { opsNav: 'back' },
            text: '← 목록으로',
            onClick: () => {
              state.detailOpen = false;
              render();
            },
          }),
          makeEl(doc, 'div', { className: 'sops-tag-group' }, [
            makeEl(doc, 'span', { className: 'sops-tag', dataset: { accent: 'true' }, text: formatKindLabel(card.kind) }),
            card.label ? makeEl(doc, 'span', { className: 'sops-tag', text: card.label }) : null,
            card.blocked ? makeEl(doc, 'span', { className: 'sops-tag', text: '확인 필요' }) : null,
            makeEl(doc, 'span', {
              className: 'sops-tag',
              text: card.canExport ? '파일 저장 가능' : '저장 대기',
            }),
          ]),
        ]),
        makeEl(doc, 'h2', { className: 'sops-detail-title', text: card.title }),
        makeEl(doc, 'p', { className: 'sops-detail-text', text: card.detail || '상세 설명이 없습니다.' }),
        card.choices.length > 0
          ? makeEl(doc, 'div', { className: 'sops-block' }, [
              makeEl(doc, 'h3', { className: 'sops-section-title', text: '처리 방향 선택' }),
              makeEl(doc, 'div', { className: 'sops-choice-list' }, card.choices.map((ch) =>
                makeEl(doc, 'button', {
                  type: 'button',
                  className: 'sops-btn',
                  dataset: { opsAction: 'choose', cardId: card.id, choiceId: ch.id },
                  text: ch.label,
                  disabled: state.loading,
                  onClick: () => requestAction('choose', { id: card.id, choice: ch.id }, '선택한 기준을 반영하고 있습니다.'),
                })
              )),
            ])
          : null,
        card.draft
          ? (() => {
              let copying = false;
              const draftPre = makeEl(doc, 'pre', { className: 'sops-draft', text: card.draft });
              const copyStatus = makeEl(doc, 'span', {
                className: 'sops-help',
                dataset: { opsCopyStatus: 'idle' },
                'aria-live': 'polite',
              });
              const copyBtn = makeEl(doc, 'button', {
                type: 'button',
                className: 'sops-btn',
                dataset: { opsAction: 'copy-draft', cardId: card.id },
                text: '초안 복사',
                disabled: Boolean(state.loading || state.copyingDraft),
                onClick: async () => {
                  if (copying || state.copyingDraft) return;
                  copying = true;
                  state.copyingDraft = true;
                  copyBtn.disabled = true;
                  const draftText = toPlainString(card.draft);
                  let copied = false;
                  try {
                    const nav = doc.defaultView?.navigator || (typeof navigator !== 'undefined' ? navigator : null);
                    if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
                      try {
                        await nav.clipboard.writeText(draftText);
                        copied = true;
                      } catch {
                        copied = false;
                      }
                    }
                    if (!copied) {
                      const ta = doc.createElement('textarea');
                      ta.value = draftText;
                      ta.setAttribute('readonly', '');
                      ta.style.position = 'fixed';
                      ta.style.top = '-9999px';
                      ta.style.opacity = '0';
                      (doc.body || doc.documentElement).appendChild(ta);
                      try {
                        ta.focus();
                        ta.select();
                        if (typeof ta.setSelectionRange === 'function') {
                          ta.setSelectionRange(0, ta.value.length);
                        }
                        copied = Boolean(typeof doc.execCommand === 'function' && doc.execCommand('copy'));
                      } catch {
                        copied = false;
                      } finally {
                        ta.parentNode?.removeChild(ta);
                      }
                    }
                    if (copied) {
                      copyStatus.dataset.opsCopyStatus = 'copied';
                      copyStatus.textContent = '초안을 복사했습니다.';
                      copyBtn.textContent = '복사 완료';
                    } else {
                      copyStatus.dataset.opsCopyStatus = 'failed';
                      copyStatus.textContent = '자동 복사에 실패했습니다. 아래 초안을 직접 선택해 복사해 주세요.';
                      copyBtn.textContent = '초안 복사';
                      try {
                        const sel = doc.getSelection ? doc.getSelection() : doc.defaultView?.getSelection?.();
                        if (sel && typeof doc.createRange === 'function') {
                          const range = doc.createRange();
                          range.selectNodeContents(draftPre);
                          sel.removeAllRanges();
                          sel.addRange(range);
                        }
                      } catch {}
                    }
                  } finally {
                    copying = false;
                    state.copyingDraft = false;
                    copyBtn.disabled = Boolean(state.loading);
                    const liveCopyBtn = root.querySelector('[data-ops-action="copy-draft"]');
                    if (liveCopyBtn) liveCopyBtn.disabled = Boolean(state.loading);
                  }
                },
              });
              return makeEl(doc, 'div', { className: 'sops-block' }, [
                makeEl(doc, 'div', { className: 'sops-section-head' }, [
                  makeEl(doc, 'h3', { className: 'sops-section-title', text: '초안 및 출력 내용' }),
                  makeEl(doc, 'div', { className: 'sops-copy-bar' }, [copyStatus, copyBtn]),
                ]),
                draftPre,
              ]);
            })()
          : null,
      ]),
      makeEl(doc, 'div', { className: 'sops-detail-footer' }, [
        makeEl(doc, 'span', {
          className: 'sops-help',
          text: card.canExport
            ? (isFolderConnected()
              ? '추가 확인 없이 업무 폴더의 새 결과 폴더에 바로 저장됩니다(자동 발송이나 게시 없음).'
              : '저장할 때 위치를 묻습니다(자동 발송이나 게시 없음).')
            : (card.blocked
              ? (hasCardChoices(card) ? '선행 확인 항목을 먼저 선택해 주세요.' : '확인이 필요한 자료를 보완한 뒤 다시 점검해 주세요.')
              : '저장 가능한 출력물이 없습니다.'),
        }),
        makeEl(doc, 'button', {
          type: 'button',
          className: card.canExport ? 'sops-btn sops-btn-accent' : 'sops-btn',
          dataset: { opsAction: 'export', cardId: card.id },
          text: card.canExport ? '한 건 파일 저장' : '저장 불가',
          disabled: state.loading || !card.canExport,
          onClick: () => {
            if (!card.canExport) return;
            void requestAction('export', { id: card.id }, isFolderConnected() ? '업무 폴더의 새 결과 폴더에 저장하고 있습니다.' : '저장 위치를 확인하고 있습니다.');
          },
        }),
      ]),
    ]);
  }

  function buildBodyNode() {
    const data = state.data;

    if (!data && state.loading) {
      return makeEl(doc, 'div', { className: 'sops-body', dataset: { opsState: 'preparing' } }, [
        makeEl(doc, 'div', { className: 'sops-center-stage' }, [
          makeEl(doc, 'div', { className: 'sops-hero-box' }, [
            makeEl(doc, 'h2', { className: 'sops-hero-title', text: '사업 점검 화면을 준비하고 있습니다' }),
            makeEl(doc, 'p', { className: 'sops-hero-desc', text: '연결된 업무 폴더와 점검 항목을 불러오는 중입니다.' }),
          ]),
        ]),
      ]);
    }

    if (!data && !state.loading) {
      return makeEl(doc, 'div', { className: 'sops-body', dataset: { opsState: 'failed' } }, [
        makeEl(doc, 'div', { className: 'sops-center-stage' }, [
          makeEl(doc, 'div', { className: 'sops-hero-box' }, [
            makeEl(doc, 'h2', { className: 'sops-hero-title', text: '업무 화면을 준비하지 못했습니다' }),
            makeEl(doc, 'p', {
              className: 'sops-hero-desc',
              text: state.bannerText || '자료를 불러오지 못했습니다. 연결 상태를 확인한 뒤 다시 점검해 주세요.',
            }),
            hasValidApi
              ? makeEl(doc, 'div', { className: 'sops-hero-actions' }, [
                  makeEl(doc, 'button', {
                    type: 'button',
                    className: 'sops-btn sops-btn-accent',
                    dataset: { opsAction: 'snapshot' },
                    text: '오늘 점검 다시 시도',
                    onClick: () => requestSnapshot(),
                  }),
                ])
              : null,
          ]),
        ]),
      ]);
    }

    const isConnected = Boolean(data.source);
    const hasCards = Array.isArray(data.cards) && data.cards.length > 0;
    if (!isConnected && !hasCards) {
      return makeEl(doc, 'div', {
        className: 'sops-body',
        dataset: { opsState: 'disconnected', opsConnection: 'disconnected' },
      }, [
        makeEl(doc, 'div', { className: 'sops-center-stage' }, [
          makeEl(doc, 'div', { className: 'sops-hero-box' }, [
            makeEl(doc, 'h2', { className: 'sops-hero-title', text: '업무 폴더가 연결되어 있지 않습니다' }),
            makeEl(doc, 'p', {
              className: 'sops-hero-desc',
              text: '새 업무 폴더를 만들어 빈 양식과 설명서를 자동 생성하거나, 이미 사용 중인 업무 폴더를 선택해 연결하세요. 어떤 동작도 외부로 자동 발송하거나 게시하지 않습니다.',
            }),
            makeEl(doc, 'div', { className: 'sops-hero-actions' }, [
              makeEl(doc, 'button', {
                type: 'button',
                className: 'sops-btn sops-btn-accent',
                dataset: { opsAction: 'setup' },
                text: '새 업무 폴더 만들기',
                disabled: state.loading || !hasValidApi,
                onClick: () => requestAction('setup', {}, '새 업무 폴더를 만들고 연결하고 있습니다.'),
              }),
              makeEl(doc, 'button', {
                type: 'button',
                className: 'sops-btn',
                dataset: { opsAction: 'connect' },
                text: '기존 업무 폴더 연결',
                disabled: state.loading || !hasValidApi,
                onClick: () => requestAction('connect', {}, '연결할 업무 폴더를 선택하고 있습니다.'),
              }),
            ]),
          ]),
        ]),
      ]);
    }

    const orderedKinds = buildOrderedKinds(data.cards, data.suggestion);
    const filteredCards = state.filterKind === 'all'
      ? data.cards
      : data.cards.filter((c) => c.kind === state.filterKind);
    const activeCard = filteredCards.find((c) => c.id === state.selectedCardId)
      || filteredCards[0]
      || null;

    const recipesNode = buildRecipesSection(data);
    const railNode = makeEl(doc, 'aside', { className: 'sops-rail' }, [
      orderedKinds.length > 0
        ? makeEl(doc, 'div', { className: 'sops-filter-bar' }, [
            makeEl(doc, 'button', {
              type: 'button',
              className: 'sops-chip',
              dataset: { active: state.filterKind === 'all' ? 'true' : 'false', filterKind: 'all' },
              text: `전체 (${data.cards.length})`,
              onClick: () => {
                state.filterKind = 'all';
                render();
              },
            }),
            ...orderedKinds.map((kind) => {
              const cnt = data.cards.filter((c) => c.kind === kind).length;
              return makeEl(doc, 'button', {
                type: 'button',
                className: 'sops-chip',
                dataset: { active: state.filterKind === kind ? 'true' : 'false', filterKind: kind },
                text: `${formatKindLabel(kind)} (${cnt})`,
                onClick: () => {
                  state.filterKind = kind;
                  render();
                },
              });
            }),
          ])
        : null,
      makeEl(doc, 'div', { className: 'sops-quick-bar' }, [
        makeEl(doc, 'span', { className: 'sops-kind-text', text: '전용 버튼' }),
        makeEl(doc, 'button', {
          type: 'button',
          className: 'sops-btn sops-btn-ghost',
          dataset: { opsAction: 'jump-recipes' },
          text: '전용 버튼으로 이동 ↓',
          onClick: (e) => {
            if (typeof recipesNode.scrollIntoView === 'function') {
              recipesNode.scrollIntoView({ block: 'start' });
            }
            const rail = e.currentTarget?.closest?.('.sops-rail');
            if (rail && typeof recipesNode.offsetTop === 'number') {
              rail.scrollTop = recipesNode.offsetTop;
            }
          },
        }),
      ]),
      filteredCards.length > 0
        ? makeEl(doc, 'div', { className: 'sops-card-list' }, filteredCards.map((card) => {
            const isSelected = activeCard && activeCard.id === card.id;
            return makeEl(doc, 'button', {
              type: 'button',
              className: 'sops-card-row',
              dataset: { selected: isSelected ? 'true' : 'false', cardId: card.id },
              onClick: () => {
                state.selectedCardId = card.id;
                state.detailOpen = true;
                render(true);
              },
            }, [
              makeEl(doc, 'div', { className: 'sops-row-top' }, [
                makeEl(doc, 'span', { className: 'sops-kind-text', text: formatKindLabel(card.kind) }),
              ]),
              makeEl(doc, 'div', { className: 'sops-card-title', text: card.blocked && !String(card.title || '').includes('확인 필요') ? `[확인 필요] ${card.title}` : card.title }),
              card.detail ? makeEl(doc, 'div', { className: 'sops-card-preview', text: card.detail }) : null,
            ]);
          }))
        : makeEl(doc, 'div', {
            className: 'sops-empty-box',
            dataset: { opsEmpty: 'true' },
          }, [
            makeEl(doc, 'div', {
              text: data.cards.length === 0
                ? '입력된 업무 자료가 없습니다. 자료를 입력해 주세요.'
                : '선택한 분류에 해당하는 업무 자료가 없습니다.',
            }),
          ]),
      recipesNode,
    ]);

    return makeEl(doc, 'div', {
      className: 'sops-body',
      dataset: { opsState: 'ready', opsConnection: 'connected' },
    }, [
      railNode,
      buildDetailPane(activeCard),
    ]);
  }

  let hasRendered = false;
  const sigData = (el) => Object.entries(el.dataset || {})
    .filter(([k, v]) => v != null && v !== '' && !/^(active|selected|open|expanded|checked|busy|loading)$/.test(k))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const getFocusSig = (el) => {
    if (!el || String(el.tagName || '').toUpperCase() !== 'BUTTON') return '';
    const cls = String(el.className || el.getAttribute?.('class') || '').trim();
    const aria = String(el.getAttribute?.('aria-label') || '').trim();
    const data = sigData(el);
    return data.length || aria ? JSON.stringify([cls, aria, data]) : '';
  };
  /* 일을 시킨 단추(달 칸 포함)의 열쇠. 겉모양(class)은 일이 끝나며 바뀔 수 있어(「새로고침 필요」의 강조 새로고침을 눌렀다가 다른 까닭으로
     또 막히면 보통 단추가 된다) 빼고, 무엇을 하는 단추인지로만 찾는다 */
  const getHeldSig = (el) => {
    const tag = String(el?.tagName || '').toUpperCase();
    if (tag !== 'BUTTON' && tag !== 'INPUT') return '';
    const aria = String(el.getAttribute?.('aria-label') || '').trim();
    const data = sigData(el);
    return data.length || aria ? JSON.stringify([tag, aria, data]) : '';
  };
  /* 일하는 동안 모든 단추가 잠기니 누른 단추의 초점은 창에 맡겨진다. 그 단추의 열쇠를 기억해 두었다가, 손님이 그사이 초점을 옮기지 않았으면
     일이 끝난 그리기에서 그 단추로 돌려놓는다. 예전에는 초점이 창에 남아 Tab을 처음부터 다시 눌러야 했다(12-17) */
  let heldSig = '';
  function render(resetDetailScroll = false) {
    if (state.disposed) return;
    root.tabIndex = -1;
    root.setAttribute?.('tabindex', '-1');
    const isFirstRender = !hasRendered;
    const active = isFirstRender ? null : doc.activeElement;
    const activeIn = !!active && root.contains(active);
    const prevFocusSig = activeIn ? getFocusSig(active) : '';
    if (heldSig && active !== root) heldSig = '';
    if (state.loading && activeIn && active !== root) heldSig = getHeldSig(active);
    const backTo = !state.loading ? heldSig : '';
    if (backTo) heldSig = '';
    hasRendered = true;
    const prevRailScroll = root.querySelector('.sops-rail')?.scrollTop || 0;
    const prevDetailScroll = resetDetailScroll ? 0 : (root.querySelector('.sops-detail-pane')?.scrollTop || 0);

    const data = state.data;
    const isConnected = Boolean(data && data.source);
    const prevMonth = data ? shiftYearMonth(data.month, -1) : '';
    const nextMonth = data ? shiftYearMonth(data.month, 1) : '';

    const headerNode = makeEl(doc, 'header', { className: 'sops-header' }, [
      makeEl(doc, 'div', { className: 'sops-header-left' }, [
        state.detailOpen
          ? makeEl(doc, 'button', {
              type: 'button',
              className: 'sops-btn sops-btn-ghost',
              dataset: { opsNav: 'header-back' },
              text: '← 뒤로',
              onClick: () => {
                state.detailOpen = false;
                render();
              },
            })
          : null,
        makeEl(doc, 'div', { className: 'sops-title-group' }, [
          makeEl(doc, 'span', {
            className: 'sops-dot',
            dataset: { connected: isConnected ? 'true' : 'false' },
          }),
          makeEl(doc, 'h1', { className: 'sops-title', text: '사업 점검' }),
          makeEl(doc, 'span', {
            className: 'sops-meta-text',
            text: data
              ? `${isConnected ? data.source : '미연결'}${data.asOf ? ` (${data.asOf} 기준)` : ''}`
              : (state.loading ? '준비 중' : '점검 대기'),
          }),
        ]),
      ]),
      makeEl(doc, 'div', { className: 'sops-header-right' }, [
        data
          ? makeEl(doc, 'div', { className: 'sops-month-box' }, [
              makeEl(doc, 'button', {
                type: 'button',
                className: 'sops-month-step',
                'aria-label': '이전 달',
                text: '<',
                disabled: state.loading || !prevMonth,
                onClick: () => {
                  if (prevMonth) void requestAction('month', { month: prevMonth }, `${prevMonth} 자료를 불러오고 있습니다.`);
                },
              }),
              makeEl(doc, 'input', {
                type: 'month',
                className: 'sops-month-input',
                'aria-label': '정산 및 월 보고 기준 월',
                title: '정산 및 월 보고용 기준 월',
                value: data.month,
                disabled: state.loading,
                onChange: (e) => {
                  const val = toPlainString(e.target?.value).trim();
                  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(val)) {
                    if (e.target) e.target.value = data.month;
                    return;
                  }
                  if (val !== data.month) {
                    void requestAction('month', { month: val }, `${val} 자료를 불러오고 있습니다.`);
                  }
                },
              }),
              makeEl(doc, 'button', {
                type: 'button',
                className: 'sops-month-step',
                'aria-label': '다음 달',
                text: '>',
                disabled: state.loading || !nextMonth,
                onClick: () => {
                  if (nextMonth) void requestAction('month', { month: nextMonth }, `${nextMonth} 자료를 불러오고 있습니다.`);
                },
              }),
              extractMonth(data.asOf)
                ? makeEl(doc, 'button', {
                    type: 'button',
                    className: 'sops-month-reset',
                    dataset: { opsAction: 'monthReset' },
                    'aria-label': '이번 달로 이동',
                    text: '이번 달',
                    disabled: state.loading || resolveShownMonth(data) === extractMonth(data.asOf),
                    onClick: () => {
                      const target = extractMonth(data.asOf);
                      if (target && resolveShownMonth(data) !== target) {
                        void requestAction('month', { month: target }, `${target} 자료를 불러오고 있습니다.`);
                      }
                    },
                  })
                : null,
            ])
          : null,
        makeEl(doc, 'button', {
          type: 'button',
          className: 'sops-btn',
          dataset: { opsAction: 'refresh' },
          text: '오늘 점검',
          disabled: state.loading || !hasValidApi,
          onClick: () => requestSnapshot(),
        }),
        makeEl(doc, 'button', {
          type: 'button',
          className: 'sops-btn sops-btn-ghost',
          dataset: { opsAction: 'close' },
          text: '닫기',
          onClick: closeByUser,
        }),
      ]),
    ]);

    syncWindowBarOffset(doc);
    if (typeof queueMicrotask === 'function') queueMicrotask(() => syncWindowBarOffset(doc));
    const subbarNode = data
      ? makeEl(doc, 'div', { className: 'sops-subbar' }, [
          makeEl(doc, 'span', {
            text: isConnected
              ? '정산과 월 보고서만 선택한 달 기준입니다. 저장만 하며 자동 발송하지 않습니다.'
              : '정산과 월 보고서만 선택한 달 기준입니다. 폴더가 연결되지 않아 저장할 때 위치를 묻습니다.',
          }),
          makeEl(doc, 'div', { className: 'sops-subbar-actions' }, [
            makeEl(doc, 'button', {
              type:'button',className:'sops-btn',text:'주문과 업무',disabled:state.loading,
              dataset:{opsAction:'studio'},
              onClick:()=>launchStudio(),
            }),
            makeEl(doc, 'button', {
              type:'button',className:'sops-btn sops-btn-ghost',text:'아침 브리핑',disabled:state.loading,
              dataset:{opsAction:'brief'},onClick:()=>launchStudio('brief'),
            }),
            makeEl(doc, 'button', {
              type: 'button',
              className: 'sops-btn sops-btn-ghost',
              dataset: { opsAction: 'open' },
              text: '폴더 열기',
              disabled: state.loading || !isConnected,
              onClick: () => requestAction('open', {}, '연결된 폴더를 열고 있습니다.'),
            }),
            makeEl(doc, 'button', {
              type: 'button',
              className: 'sops-btn sops-btn-ghost',
              dataset: { opsAction: 'connect' },
              text: isConnected ? '다른 폴더 연결' : '기존 업무 폴더 연결',
              disabled: state.loading,
              onClick: () => requestAction('connect', {}, '연결할 업무 폴더를 선택하고 있습니다.'),
            }),
            makeEl(doc, 'button', {
              type: 'button',
              className: 'sops-btn sops-btn-ghost',
              dataset: { opsAction: 'setup' },
              text: '새 폴더 만들기',
              disabled: state.loading,
              onClick: () => requestAction('setup', {}, '새 업무 폴더를 만들고 연결하고 있습니다.'),
            }),
            makeEl(doc, 'button', {
              type: 'button',
              className: 'sops-btn sops-btn-ghost',
              dataset: { opsAction: 'disconnect' },
              text: '연결 해제',
              disabled: state.loading || !isConnected,
              onClick: () => requestAction('disconnect', {}, '폴더 연결을 해제하고 있습니다.'),
            }),
          ]),
        ])
      : null;

    const noticesNode = data && data.notices.length > 0
      ? makeEl(doc, 'div', { className: 'sops-notices' }, data.notices.map((notice) =>
          makeEl(doc, 'div', { className: 'sops-notice-item', text: notice })
        ))
      : null;

    const win = makeEl(doc, 'div', {
      className: 'sops-window',
      dataset: { detailOpen: state.detailOpen ? 'true' : 'false' },
    }, [
      headerNode,
      subbarNode,
      noticesNode,
      buildBodyNode(),
      buildStatusNode(),
    ]);

    // 창만 갈아 끼운다. 뿌리를 비우면 숨은 읽기 줄까지 새로 붙어 보조 기기가 바뀐 글을 놓친다
    if (winEl && winEl.parentNode === root) root.removeChild(winEl);
    root.insertBefore(win, live);
    winEl = win;

    const nextRail = root.querySelector('.sops-rail');
    if (nextRail) nextRail.scrollTop = prevRailScroll;
    const nextDetail = root.querySelector('.sops-detail-pane');
    if (nextDetail) nextDetail.scrollTop = prevDetailScroll;
    if (isFirstRender) {
      if (!doc.activeElement || !root.contains(doc.activeElement)) {
        getFocusableEls()[0]?.focus({ preventScroll: true });
      }
      return;
    }
    const back = backTo ? getFocusableEls().filter((el) => getHeldSig(el) === backTo) : [];
    if (back.length === 1) {
      back[0].focus?.({ preventScroll: true });
      return;
    }
    const matches = prevFocusSig ? getFocusableEls().filter((el) => getFocusSig(el) === prevFocusSig) : [];
    (matches.length === 1 ? matches[0] : root).focus?.({ preventScroll: true });
  }

  render();

  if (!state.data && hasValidApi) {
    void requestSnapshot();
  }

  return {
    root,
    destroy: cleanup,
    setAccount: resetForAccountChange,
    refresh: () => requestSnapshot(),
    getState: () => ({
      disposed: state.disposed,
      loading: state.loading,
      bannerKind: state.bannerKind,
      bannerCode: state.bannerCode,
      detailOpen: state.detailOpen,
      selectedCardId: state.selectedCardId,
      recipeKinds: [...state.recipeKinds],
      hasData: Boolean(state.data),
      connected: Boolean(state.data?.source),
    }),
  };
}

export function mountOpsPanelForTest(options = {}, mountTarget = null) {
  return createPanelCore(options, mountTarget);
}

export function createOpsPanel(options = {}) {
  const target = typeof document !== 'undefined' ? document.body : null;
  const controller = createPanelCore(options, target);
  const handle = {
    destroy() {
      controller.destroy();
    },
  };
  Object.defineProperties(handle, {
    setAccount: { value: controller.setAccount, enumerable: false },
    refresh: { value: controller.refresh, enumerable: false },
    getState: { value: controller.getState, enumerable: false },
  });
  return handle;
}
