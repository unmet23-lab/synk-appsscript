(function () {
  'use strict';
  var DAY = 86400000, KEY = 'synk_ref_1_', seq = 0;
  var KO = {
    solio: ['가상 케이크 주문에서 빠진 시각을 찾아 답장한 순간', '두 번째 문의도 같은 가게 기준으로 수량을 물은 순간', '그 뒤 들어온 다음 실제 문의를 스스로 처리해 봄', '다음 실제 문의가 왔지만 스스로 처리해 보진 않음', '그사이 스스로 처리해 볼 다음 실제 문의가 없었음'],
    artist: ['RIVET·NOCTIN 8명 중 끌리는 멤버를 고른 순간', '이어지는 2화 이야기를 여러 멤버 시점으로 읽은 순간', '체험 뒤 좋아진 멤버의 다른 콘텐츠를 다시 찾아봄', '기회가 있었지만 멤버의 다른 콘텐츠를 찾아보진 않음', '그사이 멤버의 다른 콘텐츠를 찾아볼 기회가 없었음'],
    gift: ['몽골 이름이 한글로 적힌 모습을 보고 기뻤던 순간', '나란·나랑 두 표기를 골라 따라 쓰며 즐거웠던 순간', '체험 뒤 직접 그 이름을 한글로 써 보거나 선물함', '이름을 써 보거나 선물할 일이 있었지만 하지는 않음', '그사이 그 이름을 써 보거나 선물할 기회가 없었음'],
    hotel: ['미니바 확인표에 있는 오류를 직접 발견한 순간', '역할극으로 난방 교대 인수인계를 직접 판단한 순간', '이후 실제 근무 때 비슷한 상황에 직접 응용해 봄', '실제 근무 때 비슷한 상황이 있었지만 응용하진 않음', '그사이 실제 근무 중 응용할 비슷한 상황이 없었음'],
    general: ['핵심 안내 문장이 상황에 맞게 정리된 순간', '필요한 기준을 직접 골라 비교해 본 순간', '실제 일상·업무에 활용했거나 다시 찾음', '활용할 기회가 있었지만 쓰지 않음', '그사이 실제로 적용해 볼 상황이 없었음']
  };
  var EN = {
    solio: ['Finding missing time to finish a mock cake reply', 'Asking quantity in inquiry two by the same shop rules', 'Handled the next real inquiry on my own since then', 'Had a real inquiry since, without handling it alone', 'Had no real inquiry to handle on my own since then'],
    artist: ['Picking a favorite from 8 RIVET and NOCTIN members', 'Reading a 2-part story from several member viewpoints', 'Looked up other content from a member I came to like', 'Had a chance since, without looking up other content', 'Had no chance yet to look up other member content'],
    gift: ['Feeling joy at seeing a Mongolian name in Hangul', 'Choosing Naran or Narang and enjoying writing along', 'Wrote that name myself or gave it as a gift later', 'Had a chance to write or gift the name, but did not', 'Had no occasion yet to write or gift that name'],
    hotel: ['Finding an error on the minibar checklist', 'Roleplaying a shift handover decision on heating', 'Applied it to a similar situation during real work', 'Had a similar case at work, without applying it', 'Had no similar situation at work to apply it yet'],
    general: ['Seeing key wording organized clearly for the case', 'Comparing and choosing options for real needs', 'Used or revisited it in real work or daily life', 'Had a real opportunity since, without using it', 'Had no real occasion to apply it since visiting']
  };
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }
  function btn(label, onClick, cls) {
    var b = el('button', cls || 'sf-btn', label);
    b.type = 'button'; b.addEventListener('click', onClick); return b;
  }
  function add(p, list) { list.forEach(function (c) { p.appendChild(c); }); }
  function setDis(b, dis, fb) { if (dis && document.activeElement === b && fb) fb.focus(); b.disabled = dis; }
  window.synkReflection = function (kind) {
    var en = String((document.documentElement && document.documentElement.lang) || '').startsWith('en'), dict = en ? EN : KO;
    var k = String(kind || '').toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'general', t = dict[k] || dict.general;
    var sKey = KEY + k, saved = null, noStore = false, st = { w: '', m: '', u: '' }, idPfx = 'sf-rf-' + (++seq) + '-';
    try {
      var raw = window.localStorage.getItem(sKey), p = raw ? JSON.parse(raw) : null, age0 = p ? Date.now() - p.d : -1;
      if (p && typeof p.d === 'number' && isFinite(p.d) && /^[ABN]$/.test(p.m) && age0 >= 0 && age0 < 30 * DAY) { saved = p; st.m = p.m; }
      else if (raw !== null) window.localStorage.removeItem(sKey);
    } catch (e) { noStore = true; }
    var details = el('details', 'sf-panel'), summary = el('summary'), notice = el('p', 'sf-result'), copyHost = el('div');
    var intro = el('p', 'sf-note', en
      ? 'Voluntary summary: shows only the single line you choose—no auto-sending, history log, free text, or verified time check. Replaying this preview is not real use (Y); copy and share with your contact only if you wish.'
      : '자발적 후기 요약: 자동 전송·목록 수집·자유 입력·실제 시간 대조 없이 본인이 고른 한 줄만 만듭니다. 화면 시연 반복은 실사용(Y)이 아니며, 원할 때만 복사해 기존 담당자에게 전달하세요.');
    notice.setAttribute('role', 'status'); notice.setAttribute('aria-live', 'polite'); copyHost.setAttribute('aria-live', 'polite');
    add(details, [summary, intro, notice]);
    function group(key, title) {
      var h = el('h3', 'sf-sub', title), row = el('div', 'sf-row');
      h.id = idPfx + key; row.setAttribute('role', 'group'); row.setAttribute('aria-labelledby', h.id);
      add(details, [h, row]); return row;
    }
    function pick(f, v) { st[f] = st[f] === v ? '' : v; copyHost.textContent = ''; sync(); }
    function mkOpts(row, f, list) {
      return list.map(function (o) {
        var b = btn(o[0] + ' · ' + o[1], function () { pick(f, o[0]); }, 'sf-btn sf-alt');
        row.appendChild(b); return [o[0], o[1], b];
      });
    }
    var wRow = group('w', en ? '1. Choose when you are recording' : '1. 기록 시점 선택');
    var todayBtn = btn(en ? 'Today (right after preview)' : '오늘 (체험 직후)', function () { pick('w', 'today'); }, 'sf-btn sf-alt');
    var d7Btn = btn(en ? 'After 7+ days (real-life check)' : '7일 뒤 (일상 확인)', function () { pick('w', 'd7'); }, 'sf-btn sf-alt');
    add(wRow, [todayBtn, d7Btn]);
    var mBtns = mkOpts(group('m', en ? '2. Which moment was most enjoyable? (A·B·N)' : '2. 어떤 순간이 가장 즐거웠나요? (A·B·N)'), 'm', [
      ['A', t[0]], ['B', t[1]], ['N', en ? 'No moment was particularly enjoyable' : '특별히 즐거운 순간은 없었어요']
    ]);
    var saveNote = el('p', 'sf-note', en
      ? 'Optional 7-day note: only with your consent, save today and your chosen moment (1 note, no ID) in this browser for 30 days. You can also choose "After 7+ days" manually without saving.'
      : '선택 저장: 명시적으로 동의할 때만 오늘과 고른 순간(단일 메모, 식별자 없음)을 이 브라우저에 30일간 보관해 7일 뒤 복구합니다. 저장 없이도 7일 뒤 수동 후기가 가능합니다.');
    var saveRow = el('div', 'sf-row');
    var saveBtn = btn(en ? 'Agree & save today’s moment here (30d)' : '동의 후 오늘과 고른 순간 이 기기에 저장 (30일)', function () {
      if (st.w !== 'today' || !st.m) return;
      try { var pendingNote = { d: Date.now(), m: st.m }; window.localStorage.setItem(sKey, JSON.stringify(pendingNote)); saved = pendingNote; noStore = false; } catch (e) { noStore = true; }
      copyHost.textContent = ''; sync();
    }, 'sf-btn sf-alt');
    var delBtn = btn(en ? 'Clear saved note' : '저장 기록 지우기', function () {
      try { window.localStorage.removeItem(sKey); } catch (e) {}
      saved = null; copyHost.textContent = ''; sync();
    }, 'sf-btn sf-alt');
    add(saveRow, [saveBtn, delBtn]); add(details, [saveNote, saveRow]);
    var uBtns = mkOpts(group('u', en ? '3. Real-world follow-up (Y·N·X·U)' : '3. 이후 일상 실제 활용 여부 (Y·N·X·U)'), 'u', [
      ['Y', t[2]], ['N', t[3]], ['X', t[4]], ['U', en ? 'Not checked yet (just tried the preview)' : '아직 미확인 (첫 체험 직후·적용 확인 전)']
    ]);
    var res = el('div', 'sf-result'), resCode = el('p'), resMean = el('p', 'sf-note'), actRow = el('div', 'sf-row');
    res.setAttribute('aria-live', 'polite'); add(res, [resCode, resMean]);
    var copyBtn = btn(en ? 'Copy summary code' : '요약 코드 복사', function () {
      if (!st.m || !st.u) return;
      var code = 'SYNK1|' + k + '|' + st.m + '|' + st.u;
      copyHost.textContent = '';
      if (window.SynkFirst && typeof window.SynkFirst.copy === 'function') window.SynkFirst.copy(code, copyHost);
      else {
        var c = el('code', '', code), sel = window.getSelection && window.getSelection();
        add(copyHost, [el('p', 'sf-note', en ? 'Select and copy this line directly:' : '아래 한 줄을 직접 선택해 복사해 주세요.'), c]);
        if (sel && document.createRange) { var r = document.createRange(); r.selectNodeContents(c); sel.removeAllRanges(); sel.addRange(r); }
      }
    });
    actRow.appendChild(copyBtn); add(details, [res, actRow, copyHost]);
    function sync() {
      var age = saved ? Date.now() - saved.d : -1;
      if (saved && age >= 30 * DAY) { try { window.localStorage.removeItem(sKey); } catch (e) {} saved = null; age = -1; }
      var lock7 = !!(saved && age < 7 * DAY), ready7 = !!(saved && age >= 7 * DAY), mTxt = '', uTxt = '';
      summary.textContent = en ? (ready7 ? 'Reflection code · 7-day check ready' : 'Reflection code (optional)') : (ready7 ? '짧은 후기 코드 · 7일 뒤 확인 안내' : '짧은 후기 코드 (선택)');
      setDis(d7Btn, lock7, todayBtn);
      if (lock7 && st.w === 'd7') st.w = '';
      todayBtn.setAttribute('aria-pressed', st.w === 'today' ? 'true' : 'false');
      d7Btn.setAttribute('aria-pressed', (!lock7 && st.w === 'd7') ? 'true' : 'false');
      mBtns.forEach(function (x) { if (st.m === x[0]) mTxt = x[1]; x[2].setAttribute('aria-pressed', st.m === x[0] ? 'true' : 'false'); });
      uBtns.forEach(function (x) {
        var dis = !st.w || (st.w === 'today' && x[0] !== 'U');
        if (dis && st.u === x[0]) st.u = '';
        if (!dis && st.u === x[0]) uTxt = x[1];
        setDis(x[2], dis, todayBtn);
        x[2].setAttribute('aria-pressed', (!dis && st.u === x[0]) ? 'true' : 'false');
      });
      setDis(saveBtn, noStore || st.w !== 'today' || !st.m, todayBtn);
      setDis(delBtn, !saved, todayBtn);
      notice.hidden = !noStore && !saved;
      notice.textContent = noStore ? (en ? 'Device saving is unavailable in this browser. You can still select options manually.' : '이 브라우저에서는 기기 저장을 쓸 수 없습니다. 저장 없이도 직접 선택해 코드를 만들 수 있습니다.')
        : ready7 ? (en ? '7+ days have passed since your saved note. Moment (' + saved.m + ') is restored—choose "After 7+ days" to record real use (auto-cleared on visit after 30 days).' : '저장한 첫 기록 후 7일이 지났습니다. 복구된 순간(' + saved.m + ')을 확인하고 "7일 뒤"를 눌러 실제 활용 여부를 골라 주세요 (30일 경과 후 방문 시 자동 삭제).')
        : lock7 ? (en ? 'Saved moment (' + saved.m + ') on this device for 30 days (single note, not verified time). Revisit after 7 days to unlock follow-up.' : '고른 순간(' + saved.m + ')이 이 기기에만 30일간 보관됩니다(단일 메모, 실제 시간 증명 아님). 7일 뒤 재방문하면 실사용 항목이 열립니다.') : '';
      var ok = !!(st.m && st.u);
      resCode.textContent = ok ? (en ? 'Preview: ' : '미리보기: ') + 'SYNK1|' + k + '|' + st.m + '|' + st.u : (en ? 'Preview: choose timing, moment (A/B/N), and follow-up (Y/N/X/U) for SYNK1|' + k + '|…' : '미리보기: 시점·순간(A/B/N)·일상 확인(Y/N/X/U)을 모두 고르면 SYNK1|' + k + '|… 코드가 완성됩니다.');
      resMean.textContent = ok ? (en ? 'Meaning — Moment ' + st.m + ': ' + mTxt + ' | Follow-up ' + st.u + ': ' + uTxt + (st.w === 'd7' && !saved ? ' (manual choice, unverified time)' : '') : '선택 의미 — 순간 ' + st.m + ': ' + mTxt + ' | 일상 확인 ' + st.u + ': ' + uTxt + (st.w === 'd7' && !saved ? ' (기기 저장 없이 수동 선택)' : '')) : (en ? 'Code key — A/B: memorable moment, N: none | Y: used in real life, N: had chance, unused, X: no occasion, U: not checked yet' : '코드 의미 — A·B: 기억에 남은 순간, N: 없었음 | Y: 실제 사용·재방문, N: 기회 있었으나 미사용, X: 기회 없었음, U: 아직 미확인');
      setDis(copyBtn, !ok, todayBtn);
    }
    sync(); return details;
  };
})();
