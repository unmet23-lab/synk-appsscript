'use strict';
// 솔리오 「워크플로우」 방 안 계기판 자리의 preload(2026-12-02). tools/workflow-board/solio-adapter.mjs가 기대하는 꼴 하나만 내놓는다:
//   window.synkDesktop.workflowBoard = { getSnapshot(), rescan(), openFolder(id) }
// 본체의 답 { ok:true, snapshot }은 스냅숏 그대로 넘기고, 거절은 까닭 글이 든 오류로 바꾼다. 계기판(board-app.mjs)은 받은 것을 스냅숏으로 쓰고
// 오류는 그 글을 알림으로 보인다. 폴더 열기의 답은 계기판이 읽는 { ok, error } 꼴이다. 보내는 값은 자산 id 하나(ID_MAX 512자까지)뿐이다.
// 샌드박스 preload라 본체 모듈을 불러오지 않는다. ID_MAX는 workflow-board.cjs의 ID_MAX와 같은 수다(시험이 둘을 맞춰 본다).
// 본체는 이 자리의 webContents · 주 프레임 · workflow-board-ui://app/ 주소에서 온 부름만 받는다(workflow-board-view.cjs fromView).
// 시험: desktop/tests/workflow-board.test.cjs.
const CHANNEL = Object.freeze({ snapshot: 'synk:workflow-board:snapshot', rescan: 'synk:workflow-board:rescan', openFolder: 'synk:workflow-board:open-folder' });
const ID_MAX = 512;

/* 본체가 거절한 까닭을 계기판에 보일 글로. 모르는 까닭은 스캔 실패 글이다 */
const SCAN_TEXT = Object.freeze({
  FORBIDDEN: '이 계정에서는 워크플로우 계기판을 볼 수 없습니다.',
  SIGN_IN_REQUIRED: '로그인한 뒤 솔리오에서 다시 열어 주세요.',
  AUTH_CHANGED: '계정이 바뀌었습니다. 솔리오에서 다시 열어 주세요.',
  INVALID_SENDER: '이 화면에서는 실행할 수 없습니다.',
  NOT_AVAILABLE: '이 PC에서 계기판 파일을 찾지 못했습니다.',
  SCAN_TIMEOUT: '스캔이 너무 오래 걸려 멈췄습니다. 잠시 뒤 다시 스캔해 주세요.',
  SCAN_FAILED: '이 PC를 스캔하지 못했습니다. 잠시 뒤 다시 스캔해 주세요.',
});
const FOLDER_TEXT = Object.freeze({
  FORBIDDEN: SCAN_TEXT.FORBIDDEN,
  SIGN_IN_REQUIRED: SCAN_TEXT.SIGN_IN_REQUIRED,
  AUTH_CHANGED: SCAN_TEXT.AUTH_CHANGED,
  INVALID_SENDER: SCAN_TEXT.INVALID_SENDER,
  NOT_ALLOWED: '계기판이 찾은 폴더만 열 수 있습니다. 다시 스캔한 뒤 열어 주세요.',
  NOT_FOUND: '폴더가 지금은 없습니다. 다시 스캔해 주세요.',
  NOT_AVAILABLE: '이 PC에서는 폴더를 열 수 없습니다.',
  OPEN_FAILED: '탐색기에서 폴더를 열지 못했습니다.',
});
const textOf = (table, code, fallback) => (typeof code === 'string' && Object.hasOwn(table, code) ? table[code] : fallback);

function snapshotOf(result) {
  if (result && result.ok === true && result.snapshot && typeof result.snapshot === 'object' && !Array.isArray(result.snapshot)) return result.snapshot;
  throw new Error(textOf(SCAN_TEXT, result?.code, SCAN_TEXT.SCAN_FAILED));
}
const openedOf = result => (result && result.ok === true ? { ok: true } : { ok: false, error: textOf(FOLDER_TEXT, result?.code, FOLDER_TEXT.OPEN_FAILED) });

function installWorkflowBoardPreload({ ipcRenderer, contextBridge }) {
  const api = Object.freeze({
    workflowBoard: Object.freeze({
      getSnapshot: () => ipcRenderer.invoke(CHANNEL.snapshot).then(snapshotOf),
      rescan: () => ipcRenderer.invoke(CHANNEL.rescan).then(snapshotOf),
      openFolder: id => ipcRenderer.invoke(CHANNEL.openFolder, typeof id === 'string' ? id.slice(0, ID_MAX) : '').then(openedOf, () => openedOf(null)),
    }),
  });
  try { contextBridge.exposeInMainWorld('synkDesktop', api); } catch { return null; }
  return api;
}

(function () {
  let electron = null;
  try { electron = require('electron'); } catch { electron = null; }
  if (!electron || typeof electron !== 'object' || !electron.ipcRenderer || !electron.contextBridge) return;
  installWorkflowBoardPreload({ ipcRenderer: electron.ipcRenderer, contextBridge: electron.contextBridge });
})();

if (typeof module === 'object' && module && module.exports) module.exports = { installWorkflowBoardPreload, CHANNEL, SCAN_TEXT, FOLDER_TEXT, ID_MAX };
