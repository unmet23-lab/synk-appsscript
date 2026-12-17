/* 개발부 「오픈소스」 작업 화면 그리기(조사관_오픈소스_설계.md 9절, 시안 「나 받은편지함」 유호님 12-01).
   왼쪽은 추천 목록, 오른쪽은 고른 카드다. J K로 옮기고 P로 맡기고 X로 접는다.
   글은 모두 textContent로 넣는다. 장면이 그대로면 다시 그리지 않아 쓰던 칸의 글과 초점을 지킨다.
   글자 역할: 솔리오 · 직원의 말은 SUIT, 바깥 원문(README 인용)은 명조, 이름과 숫자는 고른 폭 숫자 글꼴 */
import { ossFieldNote } from './office-oss-model.mjs';

export function createOssView(host, send, doc = host.ownerDocument) {
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null && text !== '') n.textContent = String(text); return n; };
  const btn = (text, act, arg = '', cls = 'oss-ghost', disabled = false) => {
    const b = el('button', cls, text); b.type = 'button'; b.dataset.ossAct = act; b.dataset.ossArg = String(arg);
    if (disabled) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); }
    return b;
  };
  const kbd = (b, k) => { const x = el('kbd', 'oss-k', k); x.setAttribute('aria-hidden', 'true'); b.append(x); b.setAttribute('aria-keyshortcuts', k); return b; };
  const area = (name, value, label, max, rows = 2) => {
    const t = el('textarea', 'oss-ta'); t.dataset.ossF = name; t.value = value || ''; t.rows = rows; t.maxLength = max; t.spellcheck = false; t.setAttribute('aria-label', label);
    return t;
  };
  /* 조사관 글의 `코드`는 code로만 바꾼다. 나머지는 글 그대로(textContent) */
  const rich = (tag, cls, text) => {
    const n = el(tag, cls), parts = String(text ?? '').split(/`([^`\n]{1,80})`/);
    parts.forEach((t, i) => { if (!t) return; n.append(i % 2 ? el('code', '', t) : doc.createTextNode(t)); });
    return n;
  };
  /* 「이름 값」 숫자는 이름을 본문 글꼴로, 값만 고정폭으로 쓴다 */
  const num = (cls, text) => {
    const n = el('span', cls), s = String(text ?? ''), i = s.lastIndexOf(' ');
    if (i > 0) n.append(doc.createTextNode(s.slice(0, i + 1)));
    n.append(el('b', 'oss-mono', i > 0 ? s.slice(i + 1) : s));
    return n;
  };
  // 화면 몸통은 tabindex -1이다. 글이나 빈 자리를 눌러도 초점이 화면 안에 남아 J K P X가 듣는다(Fable F6)
  const body = el('div', 'oss'), liveEl = el('p', 'oss-live sr');
  body.tabIndex = -1;
  /* 안내와 거절 말을 보이는 자리. 읽어 주기는 liveEl이 하고 이 자리는 눈으로만 본다(Fable F1).
     keep인 자리(맡기기 칸)는 글이 없어도 숨기지 않고 한 줄 높이를 지킨다(CSS의 [data-oss-keep]). 가운데 맞춘 칸이 글 한 줄로 커지면 단추가 내려간다(12-17) */
  const liveSpot = (near = false, keep = false) => {
    const p = el('p', 'oss-tell'); p.dataset.ossLive = near ? 'near' : ''; if (keep) p.dataset.ossKeep = '';
    p.setAttribute('aria-hidden', 'true'); p.hidden = !keep; return p;
  };
  liveEl.setAttribute('role', 'status'); liveEl.setAttribute('aria-live', 'polite');
  // held: 누른 단추가 일하는 동안 잠기거나(disabled) 화면에서 빠져 초점을 받지 못해 다른 자리에 초점을 맡겨 둔 동안의
  // { key: 그 단추의 열쇠, inTop: 그 단추가 위 줄에 있었는지, at: 맡긴 자리, top: 누를 때의 화면 높이 }
  let cur = null, lastSig = '', focusCurrent = false, held = null;
  // 화면 글의 부서 이름. 이름을 바꾼 부서도 이 화면을 쓴다(Fable 최종 F1, oss-used-screen)
  const deptOf = sc => sc?.deptName || '이 부서';

  const fields = () => { const f = {}; host.querySelectorAll('[data-oss-f]').forEach(n => { f[n.dataset.ossF] = n.value; }); return f; };
  host.addEventListener('click', e => {
    const b = e.target.closest?.('[data-oss-act]');
    if (!b || !host.contains(b) || b.disabled) return;
    e.preventDefault();
    send({ act: b.dataset.ossAct, arg: b.dataset.ossArg || '', fields: fields() });
  });
  // 우리 일 칸을 고치면 그 칸 아래 한 줄(계획서에서 가져옴 · 직접 고침)만 그 자리에서 바꾼다. 화면을 다시 짓지 않아 쓰던 글과 초점이 남는다
  host.addEventListener('input', e => {
    const k = /^about-(work|make|tools)$/.exec(e.target?.dataset?.ossF || '')?.[1];
    const spot = k && host.querySelector(`[data-oss-note="${k}"]`);
    if (spot && cur?.plan) fillNote(spot, k, ossFieldNote(k, e.target.value, cur.plan));
  });
  host.addEventListener('keydown', e => {
    if (!cur) return;
    if (e.key === 'Escape' && cur.dialog) { e.preventDefault(); send({ act: 'oss-plan-close' }); return; }
    // 맡기기 칸 안에서 Tab은 칸의 처음과 끝을 돈다. 창의 다른 자리로 빠지지 않는다
    if (e.key === 'Tab' && cur.dialog) {
      const f = [...host.querySelectorAll('.oss-dlg textarea, .oss-dlg button:not([disabled])')];
      if (!f.length) return;
      const i = f.indexOf(doc.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && (i === -1 || i === f.length - 1)) { e.preventDefault(); f[0].focus(); }
      return;
    }
    const typing = /^(?:TEXTAREA|INPUT|SELECT)$/.test(e.target?.tagName || '') || e.target?.isContentEditable;
    if (typing || e.ctrlKey || e.metaKey || e.altKey || cur.dialog || cur.stage !== 'result' || cur.tab !== 'fit') return;
    // 한글 입력 상태에서도 같은 글쇠로 듣게 자리(code)로 본다(Fable F8)
    const k = /^Key[A-Z]$/.test(e.code || '') ? e.code.slice(3).toLowerCase() : String(e.key || '').toLowerCase(), c = cur.card;
    const go = (act, arg = '') => { e.preventDefault(); send({ act, arg, fields: fields() }); };
    if (k === 'j') { focusCurrent = true; go('oss-next'); }
    else if (k === 'k') { focusCurrent = true; go('oss-prev'); }
    else if (k === 'p' && c && c.plan === 'ok' && !c.hidden && !c.planned) go('oss-plan-open', c.id);
    else if (k === 'x' && c && !c.hidden) go('oss-hide', c.id);
  });

  /* 위 줄: ← 사무실 · 조사관 · 오픈소스 · 단계 · 때 · 우리 일 · 단계 · 지금 조사 */
  function top(sc) {
    const t = el('div', 'oss-top');
    t.append(btn('← AI 직원', 'oss-close', '', 'oss-back'));
    const who = el('span', 'oss-who'), mini = el('span', 'oss-mini'); mini.setAttribute('aria-hidden', 'true');
    // 단계 말은 그 화면이 보이는 사실만. 결과가 없는 읽는 중 · 오류 · 깨짐 화면에는 붙이지 않는다
    const where = sc.stage === 'run' ? '조사 중' : sc.stage === 'start' ? (sc.back ? '우리 일 · 단계' : '시작 전') : sc.readLevel ? (sc.readLevel === 1 ? '가볍게 고름' : 'README까지 읽음') : '';
    who.append(mini, el('b', '', '조사관'), doc.createTextNode(' · 오픈소스' + (where ? ' · ' + where : '')));
    if (sc.at) { const d = new Date(sc.at); who.append(doc.createTextNode(' · '), el('span', 'oss-mono', `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)); }
    t.append(who, el('span', 'oss-sp'));
    if (sc.stage === 'result' || sc.stage === 'none') {
      const set = btn('우리 일 · 단계', 'oss-settings', '', 'oss-link'); set.append(el('span', 'oss-ch', '›')); t.append(set);
      t.append(btn('지금 조사', 'oss-scan', '', 'oss-ghost', !!sc.busy));
    }
    return t;
  }
  const say = lines => { const h = el('h2', 'oss-say', lines[0]); h.tabIndex = -1; h.dataset.ossHead = ''; if (lines[1]) h.append(el('span', 'oss-then', lines[1])); return h; };
  const jelly = (label, items, value, act) => {
    const tr = el('div', 'oss-track'); tr.setAttribute('role', 'group'); tr.setAttribute('aria-label', label);
    for (const [text, v, count] of items) {
      const b = btn(text, act, v, '', false); b.setAttribute('aria-pressed', String(String(v) === String(value)));
      if (count != null) b.append(el('b', 'oss-mono', String(count)));
      tr.append(b);
    }
    return tr;
  };

  /* 칸 아래 한 줄. 계획서에서 가져온 것이 없으면 비워 숨긴다. 고친 칸에는 「계획서 글로 되돌리기」를 둔다 */
  function fillNote(spot, k, note) {
    spot.replaceChildren();
    spot.hidden = !note;
    if (!note) return;
    spot.append(doc.createTextNode(note.text));
    // 되돌리기는 안내 글의 꼬리로 읽히지 않게 다음 줄에 「›」를 단 글자 단추로 둔다(Fable F3, 「사업계획서 넣기 ›」와 같은 꼴)
    if (note.revert) { const b = btn('계획서 글로 되돌리기', 'oss-from-plan', k, 'oss-link'); b.append(el('span', 'oss-ch', '›')); spot.append(el('br'), b); }
  }
  function startView(sc) {
    const wrap = el('div', 'oss-about'), f = el('div', 'oss-fields'), side = el('div', 'oss-side');
    // 세 칸 위의 한 줄: 어느 사업계획서에서 가져왔는지, 또는 계획서를 넣는 길
    if (sc.planLine) {
      const line = el('p', 'oss-note', sc.planLine.text); line.dataset.ossPlanLine = '';
      if (sc.planLine.go) {
        // 사업계획서 방은 솔리오가 연다(data-orb-act). 이 화면은 그 사이 닫히므로 적던 칸을 먼저 저장한다(data-oss-act)
        const go = btn('사업계획서 넣기', 'oss-plan-go', '', 'oss-link', !!sc.busy); go.dataset.orbAct = 'room-go'; go.dataset.orbArg = 'bizplan';
        go.append(el('span', 'oss-ch', '›'));
        // 글 끝에 붙이면 흐린 안내 글에 묻힌다. 다음 줄에 단추로 둔다
        line.append(el('br'), go);
      }
      f.append(line);
    }
    for (const [k, label] of [['work', '무슨 일을 하시나요'], ['make', '무엇을 만들거나 파시나요'], ['tools', '자주 쓰는 도구는 무엇인가요']]) {
      const box = el('div', 'oss-field'), id = 'oss-f-' + k, lab = el('label', '', label); lab.htmlFor = id;
      const t = area('about-' + k, sc.about?.[k] || '', label, 400, 2); t.id = id;
      box.append(lab, t);
      if (sc.plan) {
        const note = el('p', 'oss-note'); note.dataset.ossNote = k; note.id = 'oss-n-' + k; note.style.marginTop = '6px';
        fillNote(note, k, sc.fieldNotes?.[k] || null);
        t.setAttribute('aria-describedby', note.id);
        box.append(note);
      }
      f.append(box);
    }
    side.append(jelly('단계', [['가볍게', '1'], ['꼼꼼히', '2']], String(sc.level), 'oss-level'),
      el('p', 'oss-note', sc.level === 1 ? '30초쯤 걸립니다. 이름과 설명만 보고 고릅니다.' : '2분쯤 걸립니다. README를 읽고 근거 구절을 붙여 고릅니다.'),
      jelly('조사관', [['Claude', 'claude'], ['Codex', 'codex']], sc.provider, 'oss-provider'));
    if (!sc.noticed) side.append(el('p', 'oss-notice', `이 세 칸은 ${deptOf(sc)} 직원이 쓰는 내 Claude Code나 Codex 구독으로 보내집니다. 사용량도 그 구독에서 나갑니다. SYNK 서버로는 보내지 않습니다.`));
    const row = el('div', 'oss-row');
    row.append(btn('지금 조사', 'oss-scan', sc.noticed ? '' : 'notice', 'oss-pill', !!sc.busy));
    if (sc.back) row.append(btn('결과로 돌아가기', 'oss-settings', '', 'oss-link'));
    else row.append(btn('저장만', 'oss-about-save', '', 'oss-link', !!sc.busy));
    side.append(row, liveSpot());
    wrap.append(f, side);
    return wrap;
  }
  function runView(sc) {
    const ol = el('ol', 'oss-steps');
    for (const s of sc.steps || []) {
      const li = el('li', s.state);
      if (s.state === 'now') { const seat = el('span', 'oss-seat oss-mini'); seat.setAttribute('aria-hidden', 'true'); li.append(seat); }
      li.append(doc.createTextNode(s.text)); ol.append(li);
    }
    const out = el('div', 'oss-run'); out.append(ol);
    if (sc.queued) out.append(el('p', 'oss-note', '앞의 일이 끝나면 시작합니다.'));
    return out;
  }
  function brokenView(sc) {
    const out = el('div', 'oss-row');
    if (sc.resetAsk) out.append(el('span', 'oss-note', '우리 일과 관심 없음이 지워집니다. 지난 결과는 남습니다.'), btn('지우고 새로 시작', 'oss-reset', '', 'oss-pill', !!sc.busy), btn('그만두기', 'oss-reset-ask', '', 'oss-link'));
    else out.append(btn('처음부터 하기', 'oss-reset-ask', '', 'oss-ghost'));
    return out;
  }
  function hotList(sc) {
    const ol = el('ol', 'oss-hot');
    for (const h of sc.hot) {
      const li = el('li');
      li.append(el('span', 'oss-hr oss-mono', String(h.rank).padStart(2, '0')), el('span', 'oss-hn oss-mono', h.name), num('oss-hnum', h.num));
      if (h.what) li.append(rich('span', 'oss-hw', h.what));
      if (h.why) li.append(rich('span', 'oss-hy', h.why));
      ol.append(li);
    }
    if (!sc.hot.length) ol.append(el('li', 'oss-empty', '이번에는 뜨는 목록을 읽지 못했습니다.'));
    return ol;
  }
  function filtView(sc) {
    const box = el('div', 'oss-filt');
    if (!sc.filtered.length) { box.append(el('p', 'oss-note', '이번에는 거른 것이 없습니다.')); return box; }
    box.append(el('p', 'oss-note', sc.filteredLine));
    const ul = el('ul');
    for (const x of sc.filtered) { const li = el('li'); li.append(el('span', 'oss-mono', x.name), el('span', '', x.reason)); ul.append(li); }
    box.append(ul);
    return box;
  }
  function card(c) {
    const sec = el('section', 'oss-detail'); sec.setAttribute('aria-label', c.name);
    sec.append(el('div', 'oss-src', c.source), el('div', 'oss-name', c.name));
    const where = el('div', 'oss-where'); where.append(el('small', '', '우리 일 어디에'), ...rich('span', '', c.where).childNodes); sec.append(where);
    const acts = el('div', 'oss-acts');
    if (c.hidden) {
      const row = el('div', 'oss-hidden-row', '관심 없음으로 접었습니다. 다음 조사부터 권하지 않습니다.'); row.append(btn('되돌리기', 'oss-unhide', c.id, 'oss-link')); sec.append(row);
    } else {
      if (c.planned) { const d = el('span', 'oss-done'); const m = el('span', 'oss-mini'); m.setAttribute('aria-hidden', 'true'); d.append(m, doc.createTextNode(`${deptOf(cur)}에 계획을 맡겼습니다 · 업무 카드에서 봅니다`)); acts.append(d); }
      else if (c.plan === 'ok') acts.append(kbd(btn(`${deptOf(cur)}에 계획 맡기기`, 'oss-plan-open', c.id, 'oss-pill'), 'P'));
      else acts.append(el('span', 'oss-why-not', c.planWhy));
      // 원문은 링크가 아니라 단추다. 앱 창은 SYNK 주소만 열어, 본체가 GitHub · 허깅페이스 페이지인지 보고 기본 브라우저로 연다
      if (c.canOpen) { const b = btn('원문 열기', 'oss-open', c.id, 'oss-ghost', !!cur?.busy); b.append(el('span', 'oss-ch', '›')); acts.append(b); }
      acts.append(kbd(btn('관심 없음', 'oss-hide', c.id, 'oss-link'), 'X'));
      sec.append(acts);
      // 원문 열기의 결과는 누른 단추 줄 바로 아래에 보인다(장면의 liveAt이 이 카드일 때만)
      if (cur?.liveAt === c.id) sec.append(liveSpot(true));
    }
    if (c.quote) { const slip = el('div', 'oss-slip'); slip.append(el('q', '', c.quote), el('div', 'oss-said', '이 구절이 README에 있습니다')); sec.append(slip); }
    else sec.append(el('div', 'oss-slip none', '가볍게 단계는 README를 읽지 않았습니다.'));
    const nums = el('div', 'oss-nums'); for (const n of c.numbers) nums.append(num('', n)); sec.append(nums);
    const tags = el('div', 'oss-tags');
    for (const t of c.tags) { const g = el('span', 'oss-tag' + (t.kind ? ' ' + t.kind : '')); if (t.title) g.title = t.title; if (t.mono) g.append(el('span', 'oss-mono', t.mono)); g.append(doc.createTextNode(t.text)); tags.append(g); }
    sec.append(tags);
    if (c.how) {
      const dl = el('dl', 'oss-facts');
      dl.append(el('dt', '', '어떻게'), rich('dd', '', c.how), el('dt', '', '얻는 것'), rich('dd', '', c.gain));
      if (c.risks.length) {
        const dd = el('dd');
        if (c.risksOpen) { const ul = el('ul'); for (const r of c.risks) ul.append(rich('li', '', r)); dd.append(ul); }
        const t = btn(c.risksOpen ? '접기' : `${c.risks.length}가지 보기`, 'oss-risks', c.id, 'oss-link'); t.setAttribute('aria-expanded', String(c.risksOpen)); t.append(el('span', 'oss-ch', '›'));
        dd.append(t); dl.append(el('dt', '', '걸리는 것'), dd);
      }
      sec.append(dl);
    }
    return sec;
  }
  function inbox(sc) {
    const out = el('div', 'oss-inbox'), bar = el('div', 'oss-bar');
    bar.append(jelly('목록', [['쓸 만한 것', 'fit', sc.counts.fit], ['뜨는 것', 'hot', sc.counts.hot], ['거른 것', 'filt', sc.counts.filt]], sc.tab, 'oss-tab'));
    if (sc.tab === 'fit') bar.append(el('span', 'oss-hint', 'J K 옮기기 · P 계획 맡기기 · X 관심 없음'));
    out.append(bar);
    const grid = el('div', 'oss-grid' + (sc.tab === 'fit' ? '' : ' one'));
    if (sc.tab === 'fit') {
      const nav = el('nav', 'oss-list'); nav.setAttribute('aria-label', '쓸 만한 것');
      for (const it of sc.items) {
        const b = btn('', 'oss-pick', it.id, 'oss-item' + (it.gone ? ' gone' : ''));
        b.setAttribute('aria-current', String(it.current));
        const line = el('span', 'oss-in');
        line.append(el('span', 'oss-rk oss-mono', String(it.rank).padStart(2, '0')), el('span', 'oss-iname oss-mono', it.name), el('span', 'oss-st' + (it.status.can ? ' can' : ''), it.status.text));
        b.append(line, rich('span', 'oss-w', it.where));
        nav.append(b);
      }
      grid.append(nav);
      if (sc.card) grid.append(card(sc.card));
    } else grid.append(sc.tab === 'hot' ? hotList(sc) : filtView(sc));
    out.append(grid);
    return out;
  }
  function noneView(sc) {
    const out = el('div', 'oss-none');
    // 이번 결과에서 접은 것. 모두 접어 이 화면이 되었어도 되돌릴 길을 둔다(Fable F5)
    if (sc.hiddenItems?.length) {
      const ul = el('ul', 'oss-gone');
      for (const h of sc.hiddenItems) { const li = el('li'); li.append(el('span', 'oss-mono', h.name), btn('되돌리기', 'oss-unhide', h.id, 'oss-link')); ul.append(li); }
      out.append(el('div', 'oss-sec', `관심 없음 ${sc.hiddenItems.length}개`), ul);
    }
    out.append(el('div', 'oss-sec', '지금 뜨는 것'), hotList(sc));
    if (sc.filtered.length) {
      const t = btn(`거른 것 ${sc.filtered.length}개 ${sc.filtOpen ? '접기' : '보기'}`, 'oss-filt', '', 'oss-link'); t.setAttribute('aria-expanded', String(sc.filtOpen));
      out.append(t);
      if (sc.filtOpen) out.append(filtView(sc));
    }
    return out;
  }
  function dialog(sc) {
    const back = el('div', 'oss-sheet'), d = el('div', 'oss-dlg');
    d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'oss-dlg-h');
    // 제목은 「맡기기」가 일하는 동안 잠겨 있을 때 초점을 맡아 두는 자리다. 뒤 화면은 inert라 초점이 칸 밖으로 빠지지 않는다
    const h = el('h3', '', `${sc.dialog.name} 계획 맡기기`); h.id = 'oss-dlg-h'; h.tabIndex = -1;
    const lab = el('label', '', '우리 일 어디에 쓸지'); lab.htmlFor = 'oss-dlg-where';
    const t = area('plan-where', sc.dialog.where, '우리 일 어디에 쓸지', 200, 3); t.id = 'oss-dlg-where';
    const row = el('div', 'oss-row end');
    row.append(btn('그만두기', 'oss-plan-close', '', 'oss-ghost'), btn('맡기기', 'oss-plan-send', '', 'oss-pill', !!sc.busy));
    d.append(h, el('p', 'oss-sub', `${deptOf(sc)} 직원이 README와 공식 문서를 읽고 계획만 적습니다. 설치하거나 파일을 바꾸지 않습니다.`), lab, t,
      el('p', 'oss-warn', `직원은 ${sc.deptName ? '내 ' + sc.deptName : '이 부서'} 폴더에서 일합니다. 설치나 명령은 승인 물음이 뜨면 거절해 주세요.`), liveSpot(false, true), row);
    back.append(d);
    return back;
  }

  function render(sc) {
    if (!sc) { cur = null; lastSig = ''; held = null; host.hidden = true; host.replaceChildren(); liveEl.textContent = ''; return; }
    host.hidden = false;
    const { live, ...rest } = sc, sig = JSON.stringify(rest);
    cur = sc;
    if (liveEl.textContent !== (live || '')) liveEl.textContent = live || '';
    if (sig === lastSig && body.parentNode === host) { showLive(live); return; }
    const active = doc.activeElement, wasIn = !!active && host.contains(active);
    // 맡겨 둔 자리에 초점이 그대로면 손님이 그사이 옮기지 않은 것이다. 누른 단추를 계속 기다린다. 그 단추가 잠긴 채 화면에 있으면
    // 지금 높이를(그사이 손님이 칸을 굴렸으면 굴린 만큼), 화면에서 빠져 있으면 마지막으로 본 높이를 지킨다
    const hadDialog = !!host.querySelector('.oss-dlg'), waiting = held && wasIn && active === held.at ? held : null;
    const focusKey = waiting?.key || (wasIn ? keyOf(active) : null), focusInTop = waiting ? waiting.inTop : inTopOf(active);
    const focusTop = waiting ? (topOf(find(waiting.key, waiting.inTop)) ?? waiting.top) : focusKey ? topOf(active) : null;
    held = null;
    const backTo = wasIn && doc.activeElement?.dataset?.ossAct === 'oss-from-plan' ? doc.activeElement.dataset.ossArg : '';
    lastSig = sig;
    body.replaceChildren(top(sc), say(sc.say));
    if (sc.stage !== 'run') for (const line of sc.notes || []) body.append(el('p', 'oss-fail', line));
    if (sc.stage !== 'start') body.append(liveSpot());
    if (sc.stage === 'start') body.append(startView(sc));
    else if (sc.stage === 'run') body.append(runView(sc));
    else if (sc.stage === 'broken') body.append(brokenView(sc));
    else if (sc.stage === 'result') body.append(inbox(sc));
    else if (sc.stage === 'none') body.append(noneView(sc));
    // 맡기기 칸이 열린 동안 뒤의 위 줄 · 목록 · 카드는 inert로 둔다. Tab이 어두운 막 뒤로 빠지지 않는다
    if (sc.dialog) { for (const n of body.children) n.inert = true; body.append(dialog(sc)); }
    if (body.parentNode !== host || liveEl.parentNode !== host) host.replaceChildren(body, liveEl);
    showLive(live);
    // 「계획서 글로 되돌리기」는 누르면 사라지므로 초점을 되돌린 칸으로 옮긴다(Fable F4). 맡길 자리를 찾기 전에 본다(카본 A1)
    const backField = /^(?:work|make|tools)$/.test(backTo) && !(focusKey && host.querySelector(focusKey)) ? host.querySelector(`[data-oss-f="about-${backTo}"]`) : null;
    // 초점: 맡기기 칸이 막 열렸으면 그 칸, 아니면 누른 단추와 같은 자리
    if (sc.dialog && !hadDialog) host.querySelector('#oss-dlg-where')?.focus();
    // 맡기기 칸이 닫히면 카드의 맡기기 단추로, 그 단추가 없으면 고른 줄로 돌아간다. 초점이 화면 밖으로 빠지면 J K P X가 듣지 않는다.
    // 그 줄이 보던 자리 밖이어도 화면을 굴리지 않는다(카본 A3)
    else if (hadDialog && !sc.dialog) put(sc.card && host.querySelector(`[data-oss-act="oss-plan-open"][data-oss-arg="${CSS.escape(sc.card.id)}"]`) || host.querySelector('.oss-item[aria-current="true"]'));
    else if (focusCurrent) host.querySelector('.oss-item[aria-current="true"]')?.focus();
    else if (backField) put(backField);
    else if (focusKey) restore(focusKey, focusTop, working(sc), focusInTop);
    // 초점이 있던 자리가 사라졌으면 맡기기 칸의 제목, 고른 줄, 맨 위 문장 차례로. 키는 이 화면 안에서만 듣는다
    if (wasIn && !host.contains(doc.activeElement)) park();
    focusCurrent = false;
  }
  /* 위 줄(.oss-top)에 있는가. 위 줄과 몸통은 다른 자리다 */
  const inTopOf = n => !!n?.closest?.('.oss-top');
  /* 열쇠의 자리를 누른 자리(위 줄인지 몸통인지)에서만 찾는다(공용 틀과 같다). 시작 단계 몸통의 「지금 조사」와 결과 단계 위 줄의 「지금 조사」는
     열쇠가 같아도 다른 자리의 단추라, 조사를 기다린 끝에 위 줄의 「지금 조사」로 초점이 가지 않는다(Fable F1) */
  const find = (key, inTop) => [...host.querySelectorAll(key)].find(n => inTopOf(n) === inTop) || null;
  /* 초점을 준다. 화면을 굴리지 않아 보던 자리가 그대로다. 받았으면 참 */
  const put = n => { n?.focus({ preventScroll: true }); return !!n && doc.activeElement === n; };
  /* 초점을 맡길 자리. 맡기기 칸이 열려 있으면 뒤 화면은 inert이므로 그 칸의 제목에, 아니면 고른 줄이나 맨 위 문장에 맡긴다.
     잠긴 단추를 기다리는 동안에는 Enter로 눌리는 고른 줄을 건너뛴다 */
  const park = (skipItem = false) => [host.querySelector('#oss-dlg-h'), skipItem ? null : host.querySelector('.oss-item[aria-current="true"]'),
    host.querySelector('[data-oss-head]')].find(put) || null;
  /* 요소의 화면 높이. 그리지 않는 시험 DOM처럼 잴 수 없으면 null */
  const topOf = n => { const t = n?.getBoundingClientRect?.().top; return Number.isFinite(t) ? t : null; };
  /* 다시 지은 단추가 보던 높이(top)에서 벗어났으면 그 단추를 품은 스크롤 칸을 그만큼 굴려 제자리에 둔다(공용 틀 office-feature-kit.mjs와 같다).
     맡기기 칸(aria-modal)은 화면에 붙박여 뒤 화면을 굴려도 소용이 없으니 건드리지 않는다 */
  const keep = (n, top) => {
    const now = topOf(n);
    if (now == null || top == null || Math.abs(now - top) < 1 || n.closest('[aria-modal="true"]')) return;
    for (let p = n.parentElement; p; p = p.parentElement) {
      const y = doc.defaultView?.getComputedStyle?.(p)?.overflowY;
      if ((y === 'auto' || y === 'scroll') && p.scrollHeight > p.clientHeight) { p.scrollTop += now - top; return; }
    }
  };
  /* 다시 지은 뒤 초점을 그 열쇠의 자리로 돌려놓고, 그 자리를 보던 높이(top)에 둔다(공용 틀과 같다). 그 단추가 초점을 받지 못하면 다른 자리에 맡긴다.
     일하는 동안(그 단추가 잠겼거나 장면이 일하는 중, busy)에는 Enter로 눌리는 고른 줄을 건너뛰어 제목에 맡기고 열쇠와 높이를 기억해 둔다.
     손님이 그사이 초점을 옮기지 않았으면 그 단추가 풀리거나 다시 서는 그리기에서 그 단추로, 보던 높이로 돌아간다.
     일이 끝났는데 그 단추가 없으면 돌아올 단추가 아니니 고른 줄이나 제목에 맡기고 잊는다. 한참 뒤 같은 단추가 다시 서도 초점과 화면을 끌어오지 않는다.
     그 단추는 누른 자리(위 줄인지 몸통인지)에서만 찾는다(find) */
  function restore(key, top, busy, inTop) {
    const n = find(key, inTop);
    keep(n, top);
    if (put(n)) return;
    const wait = busy || !!n?.disabled, at = park(wait);
    if (at && wait) held = { key, inTop, at, top };
  }
  /* 장면이 일하는 중인가. 하는 일의 이름(busy)이나 조사 단계(run)로 알린다 */
  const working = sc => !!(sc?.busy || sc?.running || sc?.stage === 'run');
  // 보이는 자리는 하나에만 쓴다. 원문을 연 카드의 자리(near)가 있으면 그곳, 아니면 맨 나중 것(맡기기 칸이 열려 있으면 칸 안, 아니면 화면의 자리)이다
  function showLive(text) {
    const spots = [...host.querySelectorAll('[data-oss-live]')];
    const at = spots.find(p => p.dataset.ossLive === 'near') || spots[spots.length - 1];
    spots.forEach(p => { const t = p === at ? text || '' : ''; if (p.textContent !== t) p.textContent = t; p.hidden = !t && !p.hasAttribute('data-oss-keep'); });
  }
  const keyOf = n => {
    if (n.dataset?.ossHead != null) return '[data-oss-head]';
    if (n.dataset?.ossF) return `[data-oss-f="${n.dataset.ossF}"]`;
    if (n.dataset?.ossAct) return `[data-oss-act="${n.dataset.ossAct}"][data-oss-arg="${CSS.escape(n.dataset.ossArg || '')}"]`;
    return null;
  };
  return { render, focusHead: () => host.querySelector('[data-oss-head]')?.focus() };
}
