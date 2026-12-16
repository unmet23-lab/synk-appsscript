(() => {
  'use strict';
  const C = globalThis.CoachCopy;
  const K = globalThis.Coach;
  const $ = (id) => document.getElementById(id);
  if (!C || !K || !Array.isArray(C.courses) || !Array.isArray(C.personas)) {
    const b = $('boot');
    b.textContent = '화면 도구를 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요.';
    b.hidden = false;
    return;
  }
  const FORM = 'https://docs.google.com/forms/d/e/1FAIpQLSc4Z1BdhPxMi0bWP7enSganI4xCIsTcCxRJ8EpxiWRxyVfsIg/formResponse';
  const KIND = 'SHIFT · 학교·기업·기관 AI 강의';
  const AGREE = '위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.';
  const STORE = 'synk-coach-forms-v1';
  const SHOPS = ['카페', '음식점', '미용실', '꽃집', '베이커리', '기타'];
  const TABS = ['owner', 'review', 'impact', 'teacher'];
  const S = { t: (() => { try { const v = new URLSearchParams(location.search).get('topic'); return typeof v === 'string' && /^[0-9]$/.test(v) && Number(v) < C.courses.length ? Number(v) : 1; } catch (e) { return 1; } })(), shop: SHOPS[0], code: '', hist: [], date: '', dates: [], turns: [], opened: '', prev: {}, base: '' };

  const mk = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const say = (el, msg, bad) => { el.textContent = msg || ''; el.classList.toggle('bad', !!bad); };
  const run = (el, fn) => {
    try { fn(); } catch (e) { say(el, e && e.message ? e.message : '처리하지 못했습니다. 입력한 내용을 확인해 주세요.', true); }
  };
  const ask = (m) => { try { return window.confirm(m); } catch (e) { return false; } };
  const course = () => C.courses[S.t];
  const today = () => {
    try { return K.today(); } catch (e) { return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); }
  };
  const desk = () => { try { return K.desk(S.t); } catch (e) { return '/ai/owners/'; } };
  const dl = (text, type, name) => {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = mk('a');
    a.href = url; a.download = name; a.hidden = true;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  document.querySelectorAll('[data-copy]').forEach((n) => {
    const v = C[n.dataset.copy];
    if (typeof v === 'string') n.textContent = v;
  });

  const shopSel = $('shop');
  const topicSel = $('topic');
  SHOPS.forEach((s) => shopSel.append(new Option(s, s)));
  C.courses.forEach((c, i) => topicSel.append(new Option(c.topic, String(i))));
  C.personas.forEach((p, i) => $('t-persona').append(new Option(p.name, String(i))));
  topicSel.value = String(S.t);
  shopSel.value = S.shop;

  /* 공통 문의 */
  const handoff = (box, btn) => {
    let on = false;
    const clear = () => {
      if (!on) return;
      const had = box.contains(document.activeElement);
      box.replaceChildren(); box.hidden = true; on = false;
      if (had && !btn.disabled) btn.focus();
    };
    const show = (sum) => {
      clear();
      if (typeof sum !== 'string' || !sum.trim()) throw new Error('보낼 요약을 만들지 못했습니다. 잠시 뒤 다시 눌러 주세요.');
      const id = box.id;
      const f = mk('form');
      f.method = 'post'; f.action = FORM; f.target = '_blank';
      f.setAttribute('rel', 'noopener noreferrer');
      f.setAttribute('accept-charset', 'UTF-8');
      const h = mk('h3', '', '보낼 요약 확인'); h.tabIndex = -1;
      const hid = (n, v) => { const i = mk('input'); i.type = 'hidden'; i.name = n; i.value = v; return i; };
      const em = mk('input');
      em.type = 'email'; em.name = 'emailAddress'; em.id = id + '-mail'; em.required = true; em.autocomplete = 'email';
      const el = mk('label', '', '답변 받을 이메일, 필수'); el.htmlFor = em.id;
      const ck = mk('input');
      ck.type = 'checkbox'; ck.name = 'entry.1000387687'; ck.value = AGREE; ck.required = true; ck.id = id + '-ok';
      const cl = mk('label', 'check'); cl.htmlFor = ck.id;
      cl.append(ck, mk('span', '', id === 'i-send' ? C.impactConsent : '위 안내를 읽고 문의 답변을 위한 개인정보 수집과 이용에 동의합니다. 필수'));
      const link = mk('a', '', '개인정보 처리 안내 자세히 보기'); link.href = '/privacy/#website-contact'; link.target = '_blank'; link.rel = 'noopener noreferrer';
      const lp = mk('p'); lp.append(link);
      const sub = mk('button', 'main', '요약 직접 전송하기'); sub.type = 'submit';
      const st = mk('p', 'status'); st.setAttribute('role', 'status'); st.setAttribute('aria-live', 'polite');
      f.append(
        h,
        mk('p', 'hint', '아래 글자만 그대로 보내집니다. 입력하신 질문이나 기록 원문은 보내지 않습니다.'),
        mk('p', 'summary', sum),
        hid('entry.1425474537', KIND),
        hid('entry.1372278933', sum),
        el, em,
        mk('p', 'hint', id === 'i-send' ? C.impactNotice : '처리자는 SYNK입니다. Google Forms로 회신 이메일과 위에 표시된 요약, 동의 여부를 받습니다. 받은 내용은 수업 문의에 답변하는 데만 쓰고 처리가 끝날 때까지 보관합니다. 동의하지 않으시면 전송만 할 수 없고 이 화면의 다른 기능은 자유롭게 쓰실 수 있습니다. 동의 철회는 hello@synk.im 으로 요청해 주세요.'),
        lp, cl, mk('div', 'acts'), st
      );
      f.querySelector('.acts').append(sub);
      f.addEventListener('submit', () => {
        say(st, '새 탭에서 Google Forms 결과 화면이 열립니다. 그 화면에 접수 완료 안내가 보이는지 직접 확인해 주세요. 이 화면에서는 전송 성공 여부를 알 수 없습니다.');
      });
      box.append(f); box.hidden = false; on = true; h.focus();
    };
    return { show, clear };
  };
  const handR = handoff($('r-send'), $('r-prep'));
  const handI = handoff($('i-send'), $('i-prep'));

  /* 양식 연습 */
  const load = () => {
    try {
      const raw = localStorage.getItem(STORE);
      if (!raw) return [];
      const a = JSON.parse(raw);
      return Array.isArray(a) ? a.filter((x) => x && Number.isInteger(x.t) && x.t >= 0 && x.t < C.courses.length && SHOPS.includes(x.shop) && typeof x.text === 'string') : [];
    } catch (e) { return null; }
  };
  const keep = (a) => { try { localStorage.setItem(STORE, JSON.stringify(a)); return true; } catch (e) { return false; } };
  const nameOf = (x) => `${x.shop} ${C.courses[x.t].topic}`;
  const count = () => {
    const n = $('o-text').value.length;
    say($('o-count'), `현재 ${n}자, 최대 2000자`, n > 2000);
  };
  const template = () => { let v = ''; run($('o-status'), () => { v = K.template(S.t, S.shop); }); return v; };

  const ownerFill = (text) => {
    const c = course();
    say($('o-status'), '');
    $('o-example').textContent = c.example;
    $('o-step').textContent = c.step;
    $('o-check').textContent = c.check;
    $('o-retry').textContent = c.retry;
    $('o-desk').href = desk();
    $('o-text').value = text == null ? template() : text;
    S.base = $('o-text').value;
    count();
    list();
  };
  const list = () => {
    const ul = $('o-list');
    const empty = $('o-empty');
    ul.replaceChildren();
    const a = load();
    if (a === null) {
      empty.textContent = '이 기기의 저장 공간을 읽을 수 없어 저장 목록을 보여 드리지 못합니다. 다른 기능은 그대로 쓰실 수 있습니다.';
      empty.hidden = false; $('o-reopen').hidden = true;
      return;
    }
    empty.textContent = '아직 이 기기에 저장한 양식이 없습니다.';
    empty.hidden = a.length > 0;
    $('o-reopen').hidden = !a.some((x) => x.t === S.t && x.shop === S.shop);
    a.forEach((x) => {
      const li = mk('li');
      const open = mk('button', 'link', `${nameOf(x)} 불러오기`); open.type = 'button';
      open.addEventListener('click', () => openSaved(x));
      const del = mk('button', '', '삭제'); del.type = 'button';
      del.setAttribute('aria-label', `${nameOf(x)} 양식 삭제`);
      del.addEventListener('click', () => {
        const st = $('o-status');
        if (!ask(`${nameOf(x)} 양식을 이 기기에서 지울까요? 지운 양식은 되살릴 수 없습니다.`)) return say(st, '지우지 않았습니다.');
        const b = load();
        if (!b || !keep(b.filter((y) => !(y.t === x.t && y.shop === x.shop)))) return say(st, '이 기기의 저장 공간을 고치지 못했습니다. 잠시 뒤 다시 시도해 주세요.', true);
        list(); $('o-save').focus();
        say(st, `${nameOf(x)} 양식을 지웠습니다.`);
      });
      li.append(open, mk('span', 'meta', x.at ? `${x.at} 저장` : ''), del);
      ul.append(li);
    });
  };
  const openSaved = (x) => {
    const st = $('o-status');
    const moved = x.t !== S.t || x.shop !== S.shop;
    const ok = moved
      ? ctxOk('주제나 업종을')
      : !dirty() || $('o-text').value === x.text || ask('저장하지 않고 고친 양식이 있습니다. 불러오면 지금 고친 내용이 사라집니다. 그래도 불러올까요?');
    if (!ok) return say(st, '불러오지 않았습니다. 고치던 양식과 다른 화면은 그대로 두었습니다.');
    if (moved) {
      S.t = x.t; topicSel.value = String(x.t);
      S.shop = x.shop; shopSel.value = x.shop;
      dropHist();
      resetAll();
      say($('ctx-msg'), `${x.shop} 업종, ${C.courses[x.t].topic} 주제로 모든 화면을 새로 준비했습니다.`);
    }
    ownerFill(x.text);
    say(st, `저장한 ${nameOf(x)} 양식을 불러왔습니다.`);
    $('o-text').focus();
  };

  $('o-text').addEventListener('input', count);
  $('o-copy').addEventListener('click', () => {
    const st = $('o-status');
    const ta = $('o-text');
    if (!ta.value.trim()) return say(st, '복사할 양식이 비어 있습니다.', true);
    const done = () => say(st, '양식을 복사했습니다. 쓰시는 화면에 붙여 넣어 주세요.');
    const fall = () => {
      ta.focus(); ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      if (ok) done(); else say(st, '자동 복사가 되지 않았습니다. 양식을 선택해 두었으니 직접 복사해 주세요.', true);
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(ta.value).then(done, fall);
    else fall();
  });
  $('o-reset').addEventListener('click', () => {
    if (!ask('고친 내용을 지우고 처음 양식으로 되돌릴까요?')) return;
    ownerFill();
    say($('o-status'), '처음 양식으로 되돌렸습니다.');
    $('o-text').focus();
  });
  $('o-save').addEventListener('click', () => {
    const st = $('o-status');
    const v = $('o-text').value;
    if (!v.trim()) return say(st, '저장할 양식을 한 글자 이상 적어 주세요.', true);
    if (v.length > 2000) return say(st, '양식은 2000자까지만 저장할 수 있습니다.', true);
    const a = load();
    if (!a) return say(st, '이 기기의 저장 공간을 열 수 없습니다. 양식은 복사해서 따로 보관해 주세요.', true);
    const cur = { t: S.t, shop: S.shop, text: v, at: today() };
    const i = a.findIndex((x) => x.t === S.t && x.shop === S.shop);
    if (i >= 0 && !ask(`이미 저장한 ${nameOf(cur)} 양식이 있습니다. 지금 내용으로 덮어쓸까요?`)) return say(st, '덮어쓰지 않았습니다.');
    if (i >= 0) a[i] = cur; else a.push(cur);
    if (!keep(a)) return say(st, '이 기기에 저장하지 못했습니다. 양식은 복사해서 따로 보관해 주세요.', true);
    S.base = v;
    list();
    say(st, `${nameOf(cur)} 양식을 이 기기에 저장했습니다.`);
  });
  $('o-reopen').addEventListener('click', () => {
    const a = load() || [];
    const x = a.find((y) => y.t === S.t && y.shop === S.shop);
    if (!x) return say($('o-status'), '저장한 양식을 찾지 못했습니다.', true);
    openSaved(x);
  });

  /* 복습 질문 */
  const reviewReset = () => {
    S.code = '';
    $('r-q').value = '';
    $('r-example').textContent = course().question;
    handR.clear();
    $('r-result').hidden = true;
    say($('r-status'), '');
  };
  $('r-fill').addEventListener('click', () => {
    handR.clear(); $('r-result').hidden = true; S.code = '';
    $('r-q').value = course().question;
    say($('r-status'), '예시 질문을 넣었습니다. 복습 내용 찾기를 눌러 주세요.');
    $('r-q').focus();
  });
  $('r-q').addEventListener('input', () => {
    if (!S.code) return;
    S.code = ''; handR.clear(); $('r-result').hidden = true;
    say($('r-status'), '질문이 바뀌어 지난 결과와 요약을 지웠습니다. 다시 찾아 주세요.');
  });
  $('r-ask').addEventListener('click', () => run($('r-status'), () => {
    const r = K.tutor(S.t, $('r-q').value);
    handR.clear();
    S.code = r.code;
    $('r-text').textContent = r.text;
    $('r-known').hidden = !r.known;
    $('r-unknown').hidden = !!r.known;
    $('r-retry').textContent = course().retry;
    $('r-desk').href = desk();
    $('r-result').hidden = false;
    say($('r-status'), r.known ? '복습 내용을 찾았습니다.' : '딱 맞는 내용을 찾지 못해 되묻는 질문을 드립니다.');
    $('r-head').focus();
  }));
  $('r-edit').addEventListener('click', () => $('r-q').focus());
  $('r-prep').addEventListener('click', () => run($('r-status'), () => {
    if (!S.code) throw new Error('먼저 복습 내용 찾기를 눌러 주세요.');
    handR.show(K.question(S.t, S.shop, S.code));
    say($('r-status'), '보낼 요약을 준비했습니다. 내용을 확인해 주세요.');
  }));

  /* 수업 후 점검 */
  const fields = ['i-count', 'i-before', 'i-after'];
  const modeEl = () => document.querySelector('input[name="i-mode"]:checked');
  const syncMode = () => {
    const off = !!modeEl() && modeEl().value === '미사용';
    fields.forEach((id) => {
      const n = $(id);
      if (off) n.value = '0';
      else if (n.disabled) n.value = '';
      n.disabled = off;
    });
  };
  const fillDay = () => {
    const h = S.hist.find((x) => x.day === Number($('i-day').value));
    document.querySelectorAll('input[name="i-mode"]').forEach((r) => { r.checked = !!h && r.value === h.mode; });
    fields.forEach((id) => { $(id).disabled = false; $(id).value = ''; });
    if (h) { $('i-count').value = String(h.count); $('i-before').value = String(h.before); $('i-after').value = String(h.after); }
    syncMode();
  };
  const impactRender = (keepDay) => {
    const st = $('i-status');
    const ul = $('i-dates');
    const sel = $('i-day');
    const was = sel.value;
    ul.replaceChildren(); sel.replaceChildren(); S.dates = [];
    const now = today();
    run(st, () => { S.dates = K.dates(S.date); });
    S.dates.forEach((d) => {
      const has = S.hist.some((h) => h.day === d.day);
      const open = d.due <= now;
      const li = mk('li');
      li.append(mk('span', '', `${d.day}일 점검 ${d.due}`), mk('span', 'tag' + (has ? ' done' : open ? ' late' : ''), has ? '입력됨' : open ? '미회신' : '아직'));
      ul.append(li);
      const o = new Option(`${d.day}일 점검${has ? ' 고치기' : ''}${open ? '' : ', 점검일 전'}`, String(d.day));
      o.disabled = !open;
      sel.append(o);
    });
    const ok = [...sel.options].filter((o) => !o.disabled);
    if (ok.some((o) => o.value === was)) sel.value = was;
    else if (ok.length) sel.value = ok[0].value;
    else sel.selectedIndex = -1;
    $('i-save').disabled = !ok.length;
    if (!ok.length && S.dates.length) say(st, '아직 점검일 전이라 기록할 수 없습니다. 달력 파일을 내려받아 두시면 점검일에 알려 드립니다.');
    fillDay();
    const pick = $('i-pick');
    const before = pick.value;
    const want = keepDay != null ? String(keepDay) : before;
    pick.replaceChildren();
    S.hist.slice().sort((a, b) => a.day - b.day).forEach((h) => pick.append(new Option(`${h.day}일 기록${h.day === 30 ? ', 선택' : ''}`, String(h.day))));
    if ([...pick.options].some((o) => o.value === want)) pick.value = want;
    if (pick.value !== before) { handI.clear(); say($('i-rstatus'), ''); }
    $('i-reply').hidden = !S.hist.length;
    const rep = $('i-report');
    if (!S.hist.length) { rep.hidden = true; return; }
    run(st, () => { $('i-text').textContent = K.report(S.date, S.t, S.hist); rep.hidden = false; });
  };
  const dropHist = () => {
    S.hist = [];
    holdReset(); barrierReset(); holdHint();
    $('i-pick').replaceChildren();
    handI.clear();
    say($('i-status'), ''); say($('i-rstatus'), '');
  };
  const impactReset = () => { dropHist(); impactRender(); };
  const lossOk = (what) => !S.hist.length || ask(`${what} 바꾸면 화면에 띄운 점검 기록이 사라집니다. 이 기기에 따로 보관한 기록은 남지만 보관하지 않은 기록은 되살릴 수 없습니다. 필요하면 결과지를 내려받거나 먼저 보관해 주세요. 그래도 바꿀까요?`);
  const dirty = () => $('o-text').value !== S.base;
  const ctxOk = (what) => {
    const lost = [];
    const tip = [];
    if (dirty()) { lost.push('저장하지 않고 고친 양식'); tip.push('양식은 먼저 이 기기에 저장하거나 복사해'); }
    if (S.hist.length) { lost.push('화면에 띄운 점검 기록'); tip.push('점검 기록은 결과지로 내려받거나 이 기기에 보관해'); }
    if (teacherDirty()) { lost.push('쓰던 모의 대화 기록'); tip.push('모의 전사는 먼저 복사해'); }
    if (['my-line', 'ai-mark'].some((id) => { const n = $(id); return !!n && typeof n.value === 'string' && !!n.value.trim(); })) { lost.push('면접 연습 칸에 적은 글'); tip.push('면접 연습 글은 먼저 복사해'); }
    return !lost.length || ask(`${what} 바꾸면 ${lost.join('과 ')}이 사라집니다. 필요하면 ${tip.join(' 두시고 ')} 주세요. 그래도 바꿀까요?`);
  };

  $('i-date').addEventListener('change', () => {
    const el = $('i-date');
    const st = $('i-status');
    const v = el.value;
    if (!v || v === S.date) { el.value = S.date; return; }
    try {
      const d = K.dates(v);
      if (!Array.isArray(d) || !d.length) throw new Error('');
    } catch (e) {
      el.value = S.date;
      return say(st, `${e && e.message ? e.message + ' ' : '쓸 수 없는 날짜입니다. '}수업 날짜는 ${S.date} 그대로 두었고 적어 둔 점검 기록도 지우지 않았습니다.`, true);
    }
    if (!lossOk('수업 날짜를')) { el.value = S.date; return say(st, `수업 날짜는 ${S.date} 그대로 두었고 점검 기록도 지우지 않았습니다.`); }
    S.date = v;
    impactReset();
    const note = st.textContent;
    say(st, `수업 날짜를 ${v}${/[036]$/.test(v) ? '으로' : '로'} 바꿨습니다.${note ? ' ' + note : ''}`, st.classList.contains('bad'));
  });
  $('i-date').addEventListener('input', () => handI.clear());
  $('i-form').addEventListener('input', () => handI.clear());
  $('i-form').addEventListener('change', (e) => {
    handI.clear();
    if (e.target.id === 'i-day') {
      fillDay();
      const d = Number($('i-day').value);
      say($('i-status'), S.hist.some((h) => h.day === d) ? `${d}일 점검은 이미 적은 기록이 있어 그 값을 불러왔습니다. 고쳐서 다시 기록하시면 예전 기록이 바뀝니다.` : '');
    }
    if (e.target.name === 'i-mode') syncMode();
  });
  $('i-pick').addEventListener('change', () => { handI.clear(); say($('i-rstatus'), ''); });
  $('i-ics').addEventListener('click', () => run($('i-status'), () => {
    dl(K.calendar(S.date, S.t), 'text/calendar;charset=utf-8', `synk-coach-${S.date}.ics`);
    say($('i-status'), '달력 파일을 내려받았습니다. 사용하시는 달력 앱에서 이 파일을 가져와야 알림이 울립니다.');
  }));
  $('i-form').addEventListener('submit', (e) => {
    e.preventDefault();
    run($('i-status'), () => {
      const day = Number($('i-day').value);
      const d = S.dates.find((x) => x.day === day);
      if (!d) throw new Error('기록할 점검 시점을 골라 주세요.');
      if (d.due > today()) throw new Error('점검일 전에는 기록할 수 없습니다.');
      const m = modeEl();
      if (!m) throw new Error('배운 업무를 어떻게 쓰고 계신지 골라 주세요.');
      const num = (id, label, max, dec, pos) => {
        const raw = $(id).value.trim();
        if (raw === '') throw new Error(`${label} 칸을 숫자로 채워 주세요. 빈칸은 0으로 보지 않습니다.`);
        const n = Number(raw);
        if (!Number.isFinite(n) || n < 0 || n > max || (pos && n <= 0)) throw new Error(pos ? (dec ? `${label} 칸에는 0보다 크고 ${max} 이하인 수를 넣어 주세요.` : `${label} 칸에는 1부터 ${max}까지 넣어 주세요.`) : `${label} 칸에는 0부터 ${max}까지 넣어 주세요.`);
        if (!dec && !Number.isInteger(n)) throw new Error(`${label} 칸에는 소수 없이 넣어 주세요.`);
        if (dec && Math.abs(n * 10 - Math.round(n * 10)) > 1e-9) throw new Error(`${label} 칸은 소수 첫째 자리까지만 넣어 주세요.`);
        return dec ? Math.round(n * 10) / 10 : n;
      };
      const x = m.value === '미사용'
        ? { day, mode: m.value, count: 0, before: 0, after: 0 }
        : { day, mode: m.value, count: num('i-count', '누적 횟수', 1000000, false, true), before: num('i-before', '배우기 전 시간', 1440, true, true), after: num('i-after', '지금 시간', 1440, true) };
      const had = S.hist.some((h) => h.day === day);
      S.hist = K.record(S.date, S.hist, x);
      handI.clear();
      impactRender(day);
      holdChanged();
      const help = x.mode === '미사용' && !$('g-help').hidden;
      if (help) $('g-help').open = true;
      say($('i-status'), `${day}일 점검 기록을 ${had ? '고쳤습니다' : '적었습니다'}. 아래 결과지를 확인해 주세요.${help ? ` 화면 위쪽에 ${G.trouble || '보충 연습'} 코너를 열어 두었습니다.` : ''}`);
    });
  });
  $('i-print').addEventListener('click', () => { try { window.print(); } catch (e) { say($('i-status'), '인쇄 창을 열지 못했습니다. 글 파일로 내려받아 주세요.', true); } });
  $('i-txt').addEventListener('click', () => {
    dl('\ufeff' + $('i-text').textContent, 'text/plain;charset=utf-8', `synk-coach-result-${S.date}.txt`);
    say($('i-status'), '결과지를 글 파일로 내려받았습니다.');
  });
  $('i-prep').addEventListener('click', () => run($('i-rstatus'), () => {
    const x = S.hist.find((h) => h.day === Number($('i-pick').value));
    if (!x) throw new Error('보낼 기록을 골라 주세요.');
    handI.show(K.response(S.date, S.t, x, S.hist.slice()));
    say($('i-rstatus'), '보낼 요약을 준비했습니다. 내용을 확인해 주세요.');
  }));

  /* 강사 모의수업 */
  const persona = () => Number($('t-persona').value) || 0;
  const bubble = (who, text) => {
    const li = mk('li', who);
    li.append(mk('span', 'who', who === 'teacher' ? '강사' : '학생'), document.createTextNode(text));
    $('t-chat').append(li);
  };
  const talk = (on) => { $('t-say').disabled = !on; $('t-send').disabled = !on; };
  const teacherDirty = () => S.turns.length > 0 || !!$('t-trans').value.trim() || !!$('t-say').value.trim();
  const teacherOk = (what) => !teacherDirty() || ask(`${what} 쓰던 모의 대화와 전사가 사라집니다. 필요하면 전사를 먼저 복사해 두세요. 그래도 할까요?`);
  const kept = (el) => say(el, '그대로 두었습니다. 쓰던 대화와 전사, 분석 결과는 지우지 않았습니다.');
  const teacherReset = (keepResult) => {
    S.turns = []; S.opened = '';
    $('t-chat').replaceChildren();
    $('t-say').value = ''; talk(false);
    $('t-trans').value = ''; $('t-secs').value = '';
    $('t-consent').checked = false;
    say($('t-status'), ''); say($('t-astatus'), '');
    const c = course();
    $('t-ctx').textContent = `지금 ${S.shop} 업종, ${c.topic} 주제로 연습합니다.`;
    $('t-sit').textContent = c.example;
    $('t-goal').textContent = `학생이 첫 동작을 스스로 해내도록 이끌어 주세요. ${c.step} 마무리로 이 점을 함께 확인해 주세요. ${c.check}`;
    if (!keepResult) $('t-result').hidden = true;
  };
  let curP = $('t-persona').value;
  $('t-persona').addEventListener('change', () => {
    if (!teacherOk('가상 학생을 바꾸면')) { $('t-persona').value = curP; return kept($('t-status')); }
    curP = $('t-persona').value;
    teacherReset(true);
    say($('t-status'), '가상 학생을 바꿔 대화를 새로 준비했습니다.');
  });
  $('t-start').addEventListener('click', () => run($('t-status'), () => {
    if (!teacherOk('모의수업을 새로 시작하면')) return kept($('t-status'));
    teacherReset(true);
    S.opened = K.start(S.t, persona());
    bubble('student', S.opened);
    talk(true);
    say($('t-status'), '학생이 먼저 말을 걸었습니다. 강사로서 답해 주세요.');
    $('t-say').focus();
  }));
  const send = () => run($('t-status'), () => {
    if (!S.opened) throw new Error('먼저 모의수업 시작 단추를 눌러 주세요.');
    const msg = $('t-say').value.replace(/\s+/g, ' ').trim();
    if (!msg) throw new Error('강사로서 할 말을 적어 주세요.');
    const ans = K.reply(S.t, persona(), msg, S.turns);
    S.turns.push({ teacher: msg, student: ans });
    bubble('teacher', msg); bubble('student', ans);
    $('t-say').value = '';
    say($('t-status'), '');
    $('t-say').focus();
  });
  $('t-send').addEventListener('click', send);
  $('t-say').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } });
  $('t-reset').addEventListener('click', () => {
    if (!teacherOk('대화를 처음부터 하면')) return kept($('t-status'));
    teacherReset(true);
    say($('t-status'), '대화를 비웠습니다. 모의수업 시작을 눌러 다시 해 보세요.');
    $('t-start').focus();
  });
  $('t-import').addEventListener('click', () => run($('t-astatus'), () => {
    if (!S.opened) {
      say($('t-astatus'), '가져올 연습 대화가 없습니다. 위 2번에서 모의수업을 먼저 해 보시거나 위 칸에 익명 모의 전사를 직접 적어 주세요.', true);
      $('t-astatus').focus();
      return;
    }
    const lines = ['학생 ' + S.opened];
    S.turns.forEach((x) => lines.push('강사 ' + x.teacher, '학생 ' + x.student));
    const next = lines.join('\n');
    const cur = $('t-trans').value;
    if (cur.trim() && cur !== next && !ask('연습 대화를 가져오면 지금 적고 있던 전사가 사라집니다. 그래도 가져올까요?')) {
      say($('t-astatus'), '가져오지 않았습니다. 적던 전사는 그대로 두었습니다.');
      return;
    }
    $('t-trans').value = next;
    $('t-consent').checked = false;
    say($('t-astatus'), '대화를 가져왔습니다. 실제 이름이 있다면 지우고 분석 동의에 체크해 주세요.');
    $('t-trans').focus();
  }));
  const reconsent = () => {
    if (!$('t-consent').checked) return;
    $('t-consent').checked = false;
    say($('t-astatus'), '분석할 내용이 바뀌어 분석 동의를 다시 체크해 주셔야 합니다.');
  };
  $('t-trans').addEventListener('input', reconsent);
  $('t-secs').addEventListener('input', reconsent);
  $('t-analyze').addEventListener('click', () => run($('t-astatus'), () => {
    const ok = $('t-consent').checked;
    if (!ok) throw new Error('분석 동의에 체크하셔야 분석할 수 있습니다.');
    const raw = $('t-secs').value.trim();
    if ($('t-secs').validity && $('t-secs').validity.badInput) throw new Error('강사가 말한 시간은 1초부터 36000초까지 소수 없이 적거나, 재지 않았다면 비워 두세요.');
    let secs = null;
    if (raw !== '') {
      secs = /^[0-9]+$/.test(raw) ? Number(raw) : NaN;
      if (!Number.isInteger(secs) || secs < 1 || secs > 36000) throw new Error('강사가 말한 시간은 1초부터 36000초까지 소수 없이 적거나, 재지 않았다면 비워 두세요.');
    }
    const r = K.feedback(S.t, $('t-trans').value, secs, ok);
    $('t-rtext').textContent = r.text;
    $('t-practice').textContent = r.practice;
    const prev = S.prev[S.t];
    $('t-cmpbox').hidden = !prev;
    if (prev) $('t-cmp').textContent = K.compare(prev, r);
    S.prev[S.t] = r;
    $('t-consent').checked = false;
    $('t-result').hidden = false;
    say($('t-astatus'), '분석을 마쳤습니다. 다음에 분석하실 때는 동의를 다시 체크해 주세요.');
    $('t-rhead').focus();
  }));
  $('t-again').addEventListener('click', () => {
    if (!teacherOk('다시 시연하면')) return kept($('t-astatus'));
    teacherReset(true);
    say($('t-status'), '새 대화를 준비했습니다. 직전 결과는 같은 주제 비교용으로 남겨 두었습니다.');
    $('t-start').focus();
  });

  $('t-top').addEventListener('click', () => {
    document.querySelector('.ctx').scrollIntoView({ block: 'start' });
    shopSel.focus({ preventScroll: true });
  });

  /* 더 해 보기 */
  const G = C.grow && typeof C.grow === 'object' ? C.grow : {};
  const gList = (k) => (Array.isArray(G[k]) ? G[k] : []);
  [['g-dtitle', 'diagnosis'], ['g-intro', 'intro'], ['g-htitle', 'trouble'], ['g-etitle', 'incident'], ['h-help', 'history'], ['g-helpnote', 'help']].forEach(([id, k]) => {
    if (typeof G[k] === 'string' && G[k]) $(id).textContent = G[k];
  });
  gList('needs').forEach((v, i) => { if (typeof v === 'string') $('g-need').append(new Option(v, String(i))); });
  gList('barriers').forEach((b, i) => { if (b && typeof b.q === 'string' && typeof b.step === 'string') $('g-reason').append(new Option(b.q, String(i))); });
  gList('events').forEach((ev, i) => { if (ev && typeof ev.title === 'string' && Array.isArray(ev.choices) && ev.choices.length > 1) $('g-case').append(new Option(ev.title, String(i))); });
  $('g-diag').hidden = $('g-need').options.length < 2;
  $('g-help').hidden = $('g-reason').options.length < 2;
  $('g-drill').hidden = $('g-case').options.length < 2;

  let gRec = null;
  const diagReset = (msg) => {
    const had = $('g-advice').contains(document.activeElement);
    gRec = null;
    $('g-advice').hidden = true;
    $('g-why').textContent = ''; $('g-tip').textContent = ''; $('g-form').textContent = '';
    say($('g-status'), msg || '');
    if (had) $('g-suggest').focus();
  };
  $('g-need').addEventListener('change', () => diagReset(gRec ? '고르신 업무가 바뀌어 지난 추천을 지웠습니다. 다시 추천받아 주세요.' : ''));
  $('g-suggest').addEventListener('click', () => {
    diagReset();
    run($('g-status'), () => {
      const v = $('g-need').value;
      if (!/^[0-9]$/.test(v)) { $('g-need').focus(); throw new Error('요즘 가장 버거운 업무를 먼저 골라 주세요.'); }
      if (typeof K.recommend !== 'function') throw new Error('추천 도구를 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요.');
      const r = K.recommend(S.shop, Number(v));
      const nt = r ? Number(r.topic) : NaN;
      if (!Number.isInteger(nt) || nt < 0 || nt >= C.courses.length || typeof r.why !== 'string' || !r.why.trim()) throw new Error('추천을 만들지 못했습니다. 다른 업무를 골라 다시 눌러 주세요.');
      const made = K.template(nt, S.shop);
      const form = typeof made === 'string' ? made.trim() : '';
      const cut = form ? r.why.lastIndexOf(form) : -1;
      const head = cut > 0 ? r.why.slice(0, cut).split('\n').map((x) => x.trim()).filter(Boolean) : [];
      const reason = head.slice(1).join('\n').replace(/^추천 이유\s*/, '').trim();
      if (!reason) throw new Error('추천 이유를 불러오지 못했습니다. 다른 업무를 고르거나 잠시 뒤 다시 눌러 주세요.');
      $('g-why').textContent = `${S.shop} 업종, ${C.courses[nt].topic} 주제\n\n추천 이유\n${reason}`;
      $('g-tip').hidden = true;
      $('g-form').textContent = form;
      $('g-start').textContent = nt === S.t ? '지금 양식에서 바로 연습하기' : `${C.courses[nt].topic} 양식으로 연습하기`;
      gRec = { topic: nt, need: v, shop: S.shop, t: S.t };
      $('g-advice').hidden = false;
      say($('g-status'), `${S.shop} 업종에 맞는 ${C.courses[nt].topic} 연습을 추천했습니다. 아래 추천 결과를 확인해 주세요.`);
    });
  });
  $('g-start').addEventListener('click', () => {
    const st = $('g-status');
    if (!gRec || gRec.shop !== S.shop || gRec.t !== S.t || gRec.need !== $('g-need').value) {
      diagReset();
      return say(st, '업종이나 주제가 바뀌어 추천을 지웠습니다. 다시 추천받아 주세요.', true);
    }
    const nt = gRec.topic;
    if (nt === S.t) {
      say(st, '지금 주제가 추천 주제와 같아 고치던 양식을 그대로 두었습니다.');
      $('o-text').focus();
      return;
    }
    if (!setTopic(nt)) return say(st, '주제를 바꾸지 않았습니다. 고치던 양식과 기록은 그대로 두었습니다.');
    resetAll();
    say($('ctx-msg'), `추천받은 ${course().topic} 주제로 모든 화면을 새로 준비했습니다.`);
    say($('o-status'), '추천 주제 양식을 준비했습니다. 대괄호 빈칸부터 가게에 맞게 바꿔 보세요.');
    $('o-text').focus();
  });

  const barrierReset = () => {
    $('g-reason').value = '';
    $('g-plan').textContent = '';
    $('g-plan').hidden = true;
  };
  $('g-reason').addEventListener('change', () => {
    const v = $('g-reason').value;
    const b = v === '' ? null : gList('barriers')[Number(v)];
    if (!b) return barrierReset();
    $('g-plan').textContent = `오늘 해 볼 5분 과제\n${b.step}\n\n수업에서 배운 것 한 번 더\n${course().retry}`;
    $('g-plan').hidden = false;
  });

  let gEv = -1;
  const replyClear = () => {
    const box = $('g-reply');
    const had = box.contains(document.activeElement);
    box.replaceChildren(); box.hidden = true;
    return had;
  };
  const mix = (n) => {
    const a = [...Array(n).keys()];
    for (let i = n - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  const drillReset = () => {
    const had = replyClear() || $('g-opts').contains(document.activeElement);
    gEv = -1;
    $('g-case').value = '';
    $('g-scene').textContent = ''; $('g-scene').hidden = true;
    $('g-opts').replaceChildren(); $('g-choices').hidden = true;
    if (had && !$('g-drill').hidden) $('g-case').focus();
  };
  const drillPick = (ev, k) => {
    const box = $('g-reply');
    box.replaceChildren();
    const ok = k === 0;
    const h = mk('h3', '', ok ? '좋은 대처예요' : '다시 생각해 볼 대처예요');
    h.tabIndex = -1;
    box.append(h, mk('p', 'hint', '고르신 대처'), mk('p', '', String(ev.choices[k])));
    const acts = mk('div', 'acts');
    if (ok) {
      box.append(mk('p', 'hint', '이렇게 하는 이유'), mk('p', 'summary', String(ev.why || '')), mk('p', 'hint', '다시 시연할 때 수강생에게 이렇게 물어보세요'), mk('p', 'summary', String(ev.again || '')));
      const nx = mk('button', '', '다른 상황 고르기'); nx.type = 'button';
      nx.addEventListener('click', () => $('g-case').focus());
      acts.append(nx);
    } else {
      const why = typeof ev.why === 'string' ? ev.why.trim() : '';
      box.append(mk('p', 'hint', '이 상황에서 꼭 살펴볼 점'), mk('p', 'summary', why || '이 상황의 설명을 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요.'), mk('p', '', '이 점을 떠올리며 다시 골라 보세요.'));
      const re = mk('button', 'main', '순서를 섞어 다시 고르기'); re.type = 'button';
      re.addEventListener('click', () => {
        drillShow();
        const f = $('g-opts').querySelector('button');
        if (f) f.focus();
      });
      acts.append(re);
    }
    box.append(acts);
    box.hidden = false;
    h.focus();
  };
  const drillShow = () => {
    const ev = gList('events')[gEv];
    replyClear();
    $('g-opts').replaceChildren();
    if (!ev) return;
    mix(ev.choices.length).forEach((k, n) => {
      const b = mk('button', '', `${n + 1}번 ${String(ev.choices[k])}`);
      b.type = 'button';
      b.addEventListener('click', () => drillPick(ev, k));
      $('g-opts').append(b);
    });
  };
  $('g-case').addEventListener('change', () => {
    const v = $('g-case').value;
    const ev = v === '' ? null : gList('events')[Number(v)];
    if (!ev) return drillReset();
    gEv = Number(v);
    $('g-scene').textContent = String(ev.case || '');
    $('g-scene').hidden = false;
    $('g-choices').hidden = false;
    drillShow();
  });

  const holdName = () => `${S.date} 수업, ${course().topic} 주제, ${S.shop} 업종`;
  const holdKey = () => {
    if (typeof K.historyKey !== 'function' || typeof K.pack !== 'function' || typeof K.unpack !== 'function') throw new Error('기록 보관 도구를 불러오지 못했습니다. 결과지를 내려받아 보관해 주세요.');
    const k = K.historyKey(S.date, S.t, S.shop);
    if (typeof k !== 'string' || !k) throw new Error('보관할 자리를 정하지 못했습니다. 결과지를 내려받아 보관해 주세요.');
    return k;
  };
  const holdGet = (k) => {
    try { return localStorage.getItem(k); } catch (e) { throw new Error('이 기기의 저장 공간을 열 수 없습니다. 결과지를 내려받아 보관해 주세요.'); }
  };
  const holdReset = () => { $('h-keep').checked = false; say($('h-note'), ''); };
  const holdChanged = () => {
    if (!$('h-keep').checked) return;
    $('h-keep').checked = false;
    say($('h-note'), '점검 기록이 바뀌어 보관 동의를 풀었습니다. 보관하시려면 다시 체크해 주세요.');
  };
  const sameRow = (a, b) => ['mode', 'count', 'before', 'after'].every((f) => a[f] === b[f]);
  const dayList = (a) => a.map((x) => `${x.day}일`).join(', ');
  const holdRows = (raw) => {
    let a = null;
    try { a = K.unpack(raw, S.date, S.t, S.shop); } catch (e) { a = null; }
    if (!Array.isArray(a) || !a.length) throw new Error(`${holdName()}으로 보관한 기록이 손상되었거나 형식이 맞지 않아 읽지 못했습니다. 화면의 기록과 이 기기의 기록은 모두 그대로 두었습니다. 결과지를 내려받아 두시고, 보관한 기록이 필요 없다면 지우기 단추로 따로 지운 뒤 다시 보관해 주세요.`);
    return a;
  };
  const holdMerge = (first, second) => {
    const rows = [...first, ...second.filter((x) => !first.some((y) => y.day === x.day))].sort((a, b) => a.day - b.day);
    let raw = '';
    let out = null;
    try { raw = K.pack(S.date, S.t, S.shop, rows); out = K.unpack(raw, S.date, S.t, S.shop); } catch (e) { out = null; }
    if (typeof raw !== 'string' || !raw || !Array.isArray(out) || out.length !== rows.length) {
      let a = null;
      let b = null;
      rows.forEach((x) => {
        if (b || !x || !Number.isFinite(x.count)) return;
        if (a && x.count < a.count) b = x; else a = x;
      });
      const src = (x) => (S.hist.includes(x) ? '화면에 띄운' : '이 기기에 보관한');
      const why = a && b
        ? `${a.day}일 점검은 ${src(a)} 기록이고 ${b.day}일 점검은 ${src(b)} 기록인데, 뒤인 ${b.day}일의 누적 횟수가 앞인 ${a.day}일보다 작게 적혀 있어 서로 맞지 않습니다.`
        : '날짜별로 합치면 뒤 점검의 누적 횟수가 앞 점검보다 작아지는 곳이 있어 서로 맞지 않습니다.';
      throw new Error(`화면의 기록과 이 기기에 보관한 기록을 합치지 않았습니다. ${why} 두 기록은 모두 그대로 두었고 아무것도 지우지 않았습니다. 어느 쪽이 맞는지 확인하시려면 이 화면은 닫지 말고 브라우저의 새 탭에서 수업 코치를 여세요. 그 탭에서 수업 날짜 ${S.date}, ${course().topic} 주제, ${S.shop} 업종으로 맞춘 뒤 보관한 기록 불러오기를 누르면 보관한 기록을 볼 수 있습니다. 확인이 끝나면 이 화면으로 돌아와 잘못 적힌 날짜를 점검 시점에서 골라 누적 횟수를 고치고 점검 기록하기를 눌러 주세요. 그다음 동의 칸에 체크하고 보관을 누르면 고친 화면 기록을 먼저 따라 합쳐 보관합니다.`);
    }
    return { raw, rows: out };
  };
  const holdLines = (rows, scr, dev, store) => rows.map((x) => {
    const s = scr.find((h) => h.day === x.day);
    const o = dev.find((h) => h.day === x.day);
    if (s && o) return `${x.day}일 점검은 ${sameRow(s, o) ? '화면과 기기 기록이 같습니다' : store ? '기기 기록을 화면 기록으로 바꿉니다. 화면 우선' : '화면 기록을 기기 기록으로 바꿉니다. 기기 우선'}`;
    if (s) return `${x.day}일 점검은 ${store ? '화면 기록을 새로 보관합니다' : '화면 기록을 그대로 둡니다. 아직 이 기기에는 보관되지 않았습니다'}`;
    return `${x.day}일 점검은 ${store ? '기기 기록을 그대로 두고 화면에도 띄웁니다. 기기 우선' : '보관한 기록을 화면에 띄웁니다'}`;
  });
  const holdHint = () => {
    const note = $('h-note');
    let raw = null;
    try { raw = holdGet(holdKey()); } catch (e) { say(note, '이 기기에 보관한 기록이 있는지 확인하지 못했습니다. 점검 기록은 그대로 적고 결과지로 내려받으실 수 있습니다.'); return; }
    say(note, raw ? `${holdName()}으로 이 기기에 보관한 기록이 있습니다. 저절로 띄우지 않았으니 필요하면 불러오기를 눌러 주세요. 화면에 새로 적거나 고친 기록은 보관을 눌러야 이 기기에 남습니다.` : '');
  };
  $('h-store').addEventListener('click', () => run($('h-note'), () => {
    const note = $('h-note');
    if (!S.hist.length) throw new Error('보관할 점검 기록이 없습니다. 먼저 아래에서 점검 기록하기를 눌러 주세요.');
    if (!$('h-keep').checked) { $('h-keep').focus(); throw new Error('이 기기에 보관하는 데 동의하는 칸에 먼저 체크해 주세요.'); }
    const k = holdKey();
    const raw = K.pack(S.date, S.t, S.shop, S.hist);
    if (typeof raw !== 'string' || !raw) throw new Error('보관할 기록을 만들지 못했습니다. 결과지를 내려받아 보관해 주세요.');
    const old = holdGet(k);
    let save = raw;
    let add = [];
    let rows = null;
    if (old && old !== raw) {
      const dev = holdRows(old);
      const m = holdMerge(S.hist, dev);
      add = dev.filter((o) => !S.hist.some((h) => h.day === o.day));
      const over = dev.some((o) => { const s = S.hist.find((h) => h.day === o.day); return !!s && !sameRow(s, o); });
      if ((over || add.length) && !ask(`${holdName()} 기록이 이 기기에 이미 보관되어 있어 날짜별로 합쳐 보관합니다.\n\n${holdLines(m.rows, S.hist, dev, true).join('\n')}\n\n${add.length ? '기기에만 있던 날짜는 지금 화면에도 함께 띄워 결과지가 바뀝니다. ' : ''}${over ? '화면 기록으로 바뀌는 기기 기록은 되살릴 수 없습니다. ' : ''}이대로 보관할까요?`)) {
        say(note, '보관하지 않았습니다. 화면의 기록과 이 기기에 보관한 기록은 모두 그대로입니다.');
        return;
      }
      save = m.raw; rows = m.rows;
    }
    try { localStorage.setItem(k, save); } catch (e) { throw new Error('이 기기에 보관하지 못했습니다. 화면의 기록과 예전에 보관한 기록은 그대로입니다. 저장 공간이 부족하거나 막혀 있을 수 있으니 결과지를 내려받아 두세요.'); }
    $('h-keep').checked = false;
    if (add.length && rows) {
      S.hist = rows;
      handI.clear(); say($('i-rstatus'), '');
      impactRender();
      say($('i-status'), '');
    }
    say(note, `${holdName()} 점검 기록을 이 기기에 보관했습니다.${add.length ? ` 이 기기에만 있던 ${dayList(add)} 기록도 화면에 함께 띄웠으니 아래 결과지를 확인해 주세요.` : ''} 다음에 보관하실 때도 동의 칸에 다시 체크해 주세요.`);
  }));
  $('h-open').addEventListener('click', () => run($('h-note'), () => {
    const note = $('h-note');
    const k = holdKey();
    const raw = holdGet(k);
    if (!raw) {
      say(note, `${holdName()}으로 이 기기에 보관한 기록이 없습니다. 수업 날짜와 주제, 업종이 보관할 때와 같은지 확인해 주세요.`);
      return;
    }
    const a = holdRows(raw);
    const m = holdMerge(a, S.hist);
    const mine = S.hist.filter((h) => !a.some((x) => x.day === h.day));
    const over = S.hist.some((h) => { const o = a.find((x) => x.day === h.day); return !!o && !sameRow(h, o); });
    const msg = S.hist.length
      ? `${holdName()}으로 이 기기에 보관한 기록 ${a.length}건을 불러와 지금 화면의 기록과 날짜별로 합칠까요?\n\n${holdLines(m.rows, S.hist, a, false).join('\n')}\n\n${over ? '기기 기록으로 바뀌는 화면 값은 되살릴 수 없습니다. ' : ''}${mine.length ? '화면에만 있던 기록은 저절로 보관하지 않습니다. 합친 기록을 남기시려면 불러온 뒤 동의 칸에 체크하고 보관을 다시 눌러 주세요.' : ''}`
      : `${holdName()}으로 이 기기에 보관한 기록 ${a.length}건을 불러올까요?`;
    if (!ask(msg)) {
      say(note, '불러오지 않았습니다. 화면의 기록과 이 기기에 보관한 기록은 모두 그대로입니다.');
      return;
    }
    S.hist = m.rows;
    $('h-keep').checked = false;
    handI.clear(); say($('i-rstatus'), '');
    impactRender();
    say($('i-status'), '');
    say(note, `${holdName()} 기록 ${a.length}건을 불러왔습니다.${mine.length ? ` 화면에만 있던 ${dayList(mine)} 기록도 함께 두었지만 아직 이 기기에는 보관되지 않았습니다. 남기시려면 동의 칸에 체크하고 보관을 다시 눌러 주세요.` : ''} 아래 결과지를 확인해 주세요.`);
  }));
  $('h-remove').addEventListener('click', () => run($('h-note'), () => {
    const note = $('h-note');
    const k = holdKey();
    if (!holdGet(k)) {
      say(note, `${holdName()}으로 보관한 기록이 없어 지울 것이 없습니다.`);
      return;
    }
    if (!ask(`${holdName()}으로 이 기기에 보관한 기록을 지울까요? 지운 기록은 되살릴 수 없습니다. 화면의 기록은 그대로 둡니다.`)) {
      say(note, '지우지 않았습니다.');
      return;
    }
    try { localStorage.removeItem(k); } catch (e) { throw new Error('보관한 기록을 지우지 못했습니다. 잠시 뒤 다시 시도해 주세요.'); }
    say(note, `${holdName()}으로 보관한 기록을 지웠습니다. 화면의 기록은 그대로입니다.`);
  }));
  const growReset = () => { diagReset(); barrierReset(); drillReset(); };

  /* 공통 문맥 */
  const resetAll = () => {
    ownerFill(); reviewReset(); impactRender(); teacherReset(false); growReset();
    window.dispatchEvent(new Event('synk-coach-reset'));
  };
  const setTopic = (nt) => {
    if (!ctxOk('주제를')) { topicSel.value = String(S.t); return false; }
    S.t = nt; topicSel.value = String(nt);
    dropHist();
    return true;
  };
  topicSel.addEventListener('change', () => {
    if (!setTopic(Number(topicSel.value))) return;
    resetAll();
    say($('ctx-msg'), `${course().topic} 주제로 모든 화면을 새로 준비했습니다.`);
  });
  shopSel.addEventListener('change', () => {
    const ns = shopSel.value;
    if (ns === S.shop) return;
    if (!ctxOk('업종을')) { shopSel.value = S.shop; return; }
    S.shop = ns;
    dropHist();
    resetAll();
    say($('ctx-msg'), `${S.shop} 업종으로 모든 화면을 새로 준비했습니다.`);
  });

  const route = (focus) => {
    let id = location.hash.slice(1);
    if (id === 'main') id = TABS.find((n) => !$(n).hidden) || 'owner';
    if (!TABS.includes(id)) id = 'owner';
    TABS.forEach((n) => {
      $(n).hidden = n !== id;
      const a = document.querySelector(`.tabs a[href="#${n}"]`);
      if (n === id) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    shopSel.value = S.shop; topicSel.value = String(S.t);
    if (focus) {
      say($('ctx-msg'), `지금 ${S.shop} 업종, ${course().topic} 주제로 보고 있습니다.`);
      $('h-' + id).focus();
    }
  };
  document.querySelector('.skip').addEventListener('click', (e) => {
    e.preventDefault();
    $('h-' + (TABS.find((n) => !$(n).hidden) || 'owner')).focus();
  });
  window.addEventListener('hashchange', () => route(true));
  // 쓰는 화면 단축키: 숫자 1~4로 칸을 옮기고, 왼쪽 목록에서는 위아래 키로 움직인다.
  const tabLinks = Array.from(document.querySelectorAll('.tabs a'));
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= tabLinks.length) {
      e.preventDefault();
      location.hash = tabLinks[n - 1].getAttribute('href');
      return;
    }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && tabLinks.includes(t)) {
      e.preventDefault();
      const i = tabLinks.indexOf(t) + (e.key === 'ArrowDown' ? 1 : -1);
      tabLinks[(i + tabLinks.length) % tabLinks.length].focus();
    }
  });

  let fromCal = null;
  if (location.hash === '#impact') {
    try {
      const l = typeof K.link === 'function' ? K.link(location.search) : null;
      if (l && typeof l.date === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(l.date) && l.date <= today() && [7, 14, 30].includes(l.day)) fromCal = l;
    } catch (e) { fromCal = null; }
  }
  S.date = fromCal ? fromCal.date : today();
  $('i-date').value = S.date;
  resetAll();
  holdHint();
  if (fromCal) {
    const sel = $('i-day');
    const day = fromCal.day;
    const o = [...sel.options].find((x) => x.value === String(day));
    const d = S.dates.find((x) => x.day === day);
    const opt = day === 30 ? ' 30일 점검은 원하실 때만 하셔도 됩니다.' : '';
    if (o && !o.disabled) {
      sel.value = o.value;
      fillDay();
      say($('i-status'), `달력 알림에서 여신 ${S.date} 수업의 ${day}일 점검을 골라 두었습니다.${opt}`);
    } else if (d) {
      sel.selectedIndex = -1;
      fillDay();
      const other = [...sel.options].some((x) => !x.disabled);
      say($('i-status'), `${day}일 점검은 ${d.due}부터 기록할 수 있어 아직 고르지 않았습니다.${other ? ' 이미 열린 다른 점검일은 점검 시점 칸에서 직접 고르실 수 있습니다.' : ' 그날이 되면 다시 열어 주세요.'}${opt}`);
    }
  }
  route(false);
})();
