/**
 * 솔리오 PC 앱, 로컬 웹 서버, 오프라인 HTML 내보내기 환경을
 * 동일한 인터페이스로 추상화하는 브라우저 어댑터.
 */
export function createWorkflowBoardAdapter(win = globalThis) {
  const solioApi = win?.synkDesktop?.workflowBoard;
  if (solioApi && typeof solioApi.getSnapshot === 'function') {
    return {
      mode: 'solio',
      canRescan: typeof solioApi.rescan === 'function',
      canOpenFolder: typeof solioApi.openFolder === 'function',
      async getSnapshot() {
        return solioApi.getSnapshot();
      },
      async rescan() {
        return typeof solioApi.rescan === 'function' ? solioApi.rescan() : solioApi.getSnapshot();
      },
      async openFolder(id) {
        if (typeof solioApi.openFolder !== 'function') return { ok: false, error: '폴더 열기를 지원하지 않는 환경입니다.' };
        return solioApi.openFolder(id);
      },
    };
  }

  if (win?.__WORKFLOW_BOARD_SNAPSHOT__) {
    const embedded = win.__WORKFLOW_BOARD_SNAPSHOT__;
    return {
      mode: 'offline',
      canRescan: false,
      canOpenFolder: false,
      async getSnapshot() {
        return embedded;
      },
      async rescan() {
        return embedded;
      },
      async openFolder() {
        return { ok: false, error: '저장된 HTML 파일에서는 로컬 폴더 열기를 지원하지 않습니다. 로컬 서버 모드에서 열어 주세요.' };
      },
    };
  }

  return {
    mode: 'local-server',
    canRescan: true,
    canOpenFolder: true,
    async getSnapshot() {
      const res = await fetch('/api/snapshot', { cache: 'no-store' });
      if (!res.ok) throw new Error(`스냅샷을 불러오지 못했습니다 (${res.status})`);
      return res.json();
    },
    async rescan() {
      const res = await fetch('/api/rescan', { method: 'POST', cache: 'no-store' });
      if (!res.ok) throw new Error(`다시 스캔하지 못했습니다 (${res.status})`);
      return res.json();
    },
    async openFolder(id) {
      const res = await fetch('/api/open-folder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      return res.json();
    },
  };
}
