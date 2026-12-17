/* 개발부 「안 쓰는 코드 정리」 작업 화면 그리기(검정 방 정본, 화면 연결 12-03).
   짜임: 위 줄(← 사무실, 안 쓰는 코드 정리, 폴더 고르기, 다시 검사), 세 단계 가는 선, 분류 젤리 탭, 왼쪽 파일 목록(체크)과 오른쪽 상세.
   흰 알약 주 행동은 한 화면에 하나다. 검증을 통과했으면 「정리 파일과 되돌리기 백업 저장」이 검증 요약 바로 아래에 서고,
   「복사본에서 안전하게 검증하기」는 외곽선 단추로 내려간다. 그 밖에는 검증 단추가 주 행동이다.
   목록과 상세 제목은 파일 이름을 첫 줄에 굵게, 상위 폴더를 둘째 줄에 연하게 쓴다. 글은 모두 textContent로 넣는다 */
import { createFeatureKit } from './office-feature-kit.mjs';
import { CLEAN_RESULT_WORD } from './office-harness-clean-model.mjs';

export function createHarnessCleanView(host, send, doc = host.ownerDocument) {
  const K = createFeatureKit(host, send, doc, {
    keys: (k, sc) => (sc.stage !== 'result' || sc.tab !== 'orphan' || !sc.items?.length ? null
      : k === 'j' ? ['hcl-next'] : k === 'k' ? ['hcl-prev'] : k === 'x' && sc.detail ? ['hcl-tick', sc.detail.path] : null),
  });
  const { el, btn, num, jelly, say, top, liveSpot } = K;

  function header(sc) {
    const right = sc.stage === 'loading' || sc.stage === 'error' ? [] : [
      btn('폴더 고르기', 'hcl-choose', '', 'oss-ghost', !!sc.busy || !sc.canChoose),
      btn('다시 검사', 'hcl-rescan', '', 'oss-ghost', !!sc.busy),
    ];
    // 폴더 이름은 가운뎃점 대신 제목 옆의 연한 글로 따로 둔다
    const t = top('hcl-close', '안 쓰는 코드 정리', '', right);
    const who = t.querySelector('.oss-who');
    if (who && sc.folderName) who.append(el('span', 'hcl-where', sc.folderName + ' 폴더'));
    return t;
  }
  function steps(sc) {
    const ol = el('ol', 'hcl-steps'); ol.setAttribute('aria-label', '진행 단계');
    for (const s of sc.steps || []) { const li = el('li', s.state, s.text); if (s.state === 'now') li.setAttribute('aria-current', 'step'); ol.append(li); }
    return ol;
  }
  const box = on => { const b = el('span', 'hcl-box' + (on ? ' on' : '')); b.setAttribute('aria-hidden', 'true'); return b; };
  /* 파일 이름은 굵게 첫 줄, 상위 폴더는 연하게 둘째 줄 */
  const fileName = (it, cls = '') => {
    const w = el('span', 'hcl-file ' + cls);
    w.append(el('span', 'hcl-fname fx-num', it.name || it.path), el('span', 'hcl-dir fx-num', it.dir ? it.dir + '/' : '맨 위 폴더'));
    return w;
  };
  function list(sc) {
    const nav = el('div', 'oss-list hcl-list'); nav.setAttribute('role', 'group'); nav.setAttribute('aria-label', '어디서도 쓰지 않는 파일');
    const head = el('div', 'hcl-lhead');
    const all = btn(sc.all ? '모두 풀기' : '모두 고르기', 'hcl-all', '', 'oss-link', !!sc.busy);
    head.append(el('span', 'oss-note', `정리할 파일 ${sc.ticked}개`), all);
    nav.append(head);
    for (const it of sc.items) {
      // cur: 지금 상세를 보는 행(왼쪽 가는 막대). on: 정리 대상으로 체크한 행(채운 상자와 밝은 글)
      const row = el('div', 'hcl-row' + (it.current ? ' cur' : '') + (it.ticked ? ' on' : ''));
      const t = btn('', 'hcl-tick', it.path, 'hcl-tick', !!sc.busy); t.setAttribute('role', 'checkbox'); t.setAttribute('aria-checked', String(it.ticked)); t.setAttribute('aria-label', it.path + ' 정리 대상으로 고르기');
      t.append(box(it.ticked));
      const b = btn('', 'hcl-pick', it.path, 'oss-item hcl-item'); b.setAttribute('aria-current', String(it.current)); b.dataset.fxCurrent = String(it.current);
      b.setAttribute('aria-label', it.path + ' 자세히 보기');
      b.append(fileName(it));
      row.append(t, b);
      nav.append(row);
    }
    if (!sc.items.length) nav.append(el('p', 'fx-empty', '어디서도 쓰지 않는 파일이 없습니다.'));
    return nav;
  }
  /* 검증을 통과한 뒤의 요약과 유일한 주 행동(저장) */
  function saveBlock(sc) {
    const save = el('div', 'hcl-save');
    save.append(el('p', 'hcl-ok', `복사본에서 모든 명령이 통과했습니다. 파일 ${sc.verifiedFiles}개를 정리할 수 있습니다.`),
      btn('정리 파일과 되돌리기 백업 저장', 'hcl-save', '', 'oss-pill', !!sc.busy || !sc.canSave),
      el('p', 'oss-note', '원본 파일은 자동으로 지우지 않습니다. 저장한 정리 파일을 직접 적용하고, 되돌릴 때는 백업 파일을 씁니다.'));
    if (sc.saved) save.append(el('p', 'hcl-saved', `저장했습니다: ${sc.saved.name}, ${sc.saved.rollbackName}`));
    return save;
  }
  function detail(sc) {
    const sec = el('section', 'oss-detail hcl-detail');
    if (sc.verified) sec.append(saveBlock(sc));
    else if (sc.stale) sec.append(el('p', 'hcl-stale', sc.staleWhy === 'checks' ? '검증한 뒤 검증 명령이 바뀌었습니다. 다시 검증해야 저장할 수 있습니다.' : '검증한 뒤 고른 파일이 바뀌었습니다. 다시 검증해야 저장할 수 있습니다.'));
    const d = sc.detail;
    if (d) {
      sec.setAttribute('aria-label', d.path);
      const h = el('h3', 'hcl-name');
      h.append(fileName(d, 'big'));
      sec.append(el('div', 'oss-src', '어디서도 쓰지 않는 파일'), h);
      const facts = el('dl', 'oss-facts');
      facts.append(el('dt', '', '불러오는 곳'), el('dd', '', '없음'), el('dt', '', '파일 확인 번호'), el('dd', 'fx-num', d.sha || '없음'));
      if (d.evidence.length) {
        const dd = el('dd'), ul = el('ul');
        for (const e of d.evidence) ul.append(el('li', '', `${e.path}${e.line ? ' ' + e.line + '번째 줄' : ''}: ${e.reason}`));
        dd.append(ul); facts.append(el('dt', '', '근거'), dd);
      }
      sec.append(facts);
    }
    if (sc.uncertain) sec.append(el('p', 'fx-wait', `글자로 이름을 만들어 불러오는 코드 ${sc.uncertain}곳은 확실하지 않아 그 파일들을 보호했습니다.`));
    // 검증 명령: 고정 허용 목록에서만 고른다
    sec.append(el('h3', 'fx-h', '검증 명령'));
    sec.append(jelly('검증 명령', sc.checks.map(c => [c.label, c.id, null, !!sc.busy]), new Set(sc.checks.filter(c => c.on).map(c => c.id)), 'hcl-check', { many: true }));
    sec.append(el('p', 'oss-note', '기준 사본과 정리 사본에서 같은 명령을 돌려 견줍니다. 명령은 이 목록에서만 고를 수 있습니다.'));
    const row = el('div', 'oss-acts');
    row.append(btn(sc.verified ? '다시 검증하기' : '복사본에서 안전하게 검증하기', 'hcl-verify', '', sc.verified ? 'oss-ghost' : 'oss-pill', !!sc.busy || !sc.ticked));
    sec.append(row, liveSpot());
    if (sc.busy === 'verify' || sc.busy === 'remote') sec.append(el('p', 'fx-wait fx-breath', sc.busy === 'remote' ? '앞서 시작한 일을 이어 하고 있습니다. 끝나면 결과가 여기에 바로 보입니다.' : '복사본 두 벌에서 명령을 차례로 돌리고 있습니다.'));
    if (sc.result) {
      const tbl = el('table', 'hcl-result'), cap = el('caption', '', sc.result.passed ? '모든 명령이 통과했습니다' : '통과하지 못한 명령이 있습니다');
      tbl.append(cap);
      const h = el('tr'); for (const t of ['명령', '기준 사본', '정리 사본']) h.append(el('th', '', t)); const thead = el('thead'); thead.append(h); tbl.append(thead);
      const tb = el('tbody');
      for (const r of sc.result.rows) {
        const tr = el('tr'); tr.append(el('td', 'fx-num', r.label), el('td', 'hcl-' + r.baseline, CLEAN_RESULT_WORD[r.baseline]), el('td', 'hcl-' + r.cleaned, CLEAN_RESULT_WORD[r.cleaned])); tb.append(tr);
      }
      tbl.append(tb);
      sec.append(tbl, el('p', 'oss-note', '명령의 출력은 이 PC 안에만 둡니다. 통과 여부만 보입니다.'));
    }
    return sec;
  }
  function result(sc) {
    const out = el('div', 'oss-inbox'), bar = el('div', 'oss-bar');
    bar.append(jelly('분류', sc.tabs.map(t => [t.label, t.key, t.count]), sc.tab, 'hcl-tab'));
    if (sc.tab === 'orphan' && sc.items.length > 1) bar.append(el('span', 'oss-hint', 'J와 K로 옮기고 X로 고릅니다'));
    out.append(bar);
    if (sc.tab !== 'orphan') {
      const t = sc.tabs.find(x => x.key === sc.tab);
      const one = el('div', 'oss-grid one hcl-guard');
      one.append(el('p', 'hcl-count', ''), el('p', 'oss-note', t.note));
      one.firstChild.append(num(String(t.count)), doc.createTextNode('개 파일, 읽기만 합니다'));
      out.append(one);
      return out;
    }
    const grid = el('div', 'oss-grid');
    grid.append(list(sc), detail(sc));
    out.append(grid);
    return out;
  }
  function build(sc) {
    const parts = [header(sc), say(sc.say)];
    if (sc.stage === 'loading' || sc.stage === 'error') return [...parts, liveSpot()];
    parts.push(steps(sc));
    if (sc.stage === 'run') return [...parts, el('p', 'fx-wait fx-breath', '파일이 많으면 조금 걸립니다.'), liveSpot()];
    if (sc.stage === 'start') {
      const row = el('div', 'oss-row');
      row.append(btn('부서 폴더 검사', 'hcl-rescan', '', 'oss-pill', !!sc.busy), btn('폴더 고르기', 'hcl-choose', '', 'oss-ghost', !!sc.busy || !sc.canChoose));
      return [...parts, row, el('p', 'oss-note', '검사는 파일을 읽기만 합니다. 지워 보는 일은 임시 복사본에서만 합니다.'), liveSpot()];
    }
    return [...parts, result(sc)];
  }
  return { render: sc => K.render(sc, build, 'fx hcl'), focusHead: K.focusHead };
}
