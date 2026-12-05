// 오늘의 하루 입체판의 귀: 학생이 소리 내어 말한 것을 글로 받는다(브라우저 음성 인식, Web Speech API).
// 기기 안에서 알아듣는 판(Chrome의 processLocally)이 있으면 그것부터 쓰고, 없으면 브라우저의 음성 인식 서비스를 쓴다.
// 화면은 부르는 쪽(today.mjs)이 맡는다. 여기는 들린 글(onText)과 끝난 까닭(onEnd)만 알린다.
// 끝난 까닭: 'stopped'(그만), 'quiet'(말이 없음), 'not_granted'(마이크를 막음, 이번에 다시 묻지 않는다), 'unavailable'(이 기기·창에서 못 씀), 'error'(잠시 끊김).
// start()는 누른 그 순간에 불러야 마이크가 열린다(사이에 await를 두지 않는다).

const RecognitionOf = win => win?.SpeechRecognition || win?.webkitSpeechRecognition || null;

/** 이 창에서 말을 글로 받을 수 있는가. */
export function canHear(win = globalThis) { return typeof RecognitionOf(win) === 'function'; }

// 인식기의 error 값 → 끝난 까닭
export function endReason(code) {
  if (code === 'not-allowed' || code === 'service-not-allowed') return 'not_granted';
  if (code === 'audio-capture' || code === 'network' || code === 'language-not-supported' || code === 'bad-grammar') return 'unavailable';
  if (code === 'no-speech') return 'quiet';
  if (code === 'aborted') return 'stopped';
  return 'error';
}

/** 받은 결과 목록 → 지금까지 들린 글(확정 + 짐작). 짐작은 다른 후보도 함께 넘겨 맞추는 쪽이 고르게 한다. */
// 확정된 조각도 짐작도 2 · 3순위 후보를 함께 넘긴다. k번째 후보 = 조각마다 k번째 후보(없으면 첫 후보)를 이은 글.
export function textOf(results) {
  const rows = [];
  for (let i = 0; i < (results?.length || 0); i++) { const r = results[i]; if (r && r[0]) rows.push(r); }
  const most = Math.min(3, Math.max(1, ...rows.map(r => r.length || 1))), tidy = s => s.replace(/\s+/g, ' ').trim(), all = [];
  for (let k = 0; k < most; k++) all.push(tidy(rows.map(r => String((r[k] || r[0])?.transcript || '')).join(' ')));
  // 안드로이드 크롬은 이어 듣기에서 조각마다 지금까지 한 말을 다시 담아 주기도 한다(「다음」, 「다음 정류장」, 「다음 정류장에서 내려요」).
  // 이어 붙인 글로는 뒤 글자를 찾지 못하니, 마지막 조각과 가장 긴 조각도 후보로 넘겨 맞추는 쪽(bestHeard)이 가장 많이 맞는 것을 고르게 한다
  const one = rows.length > 1 ? rows.map(r => tidy(String(r[0]?.transcript || ''))) : [];
  const more = one.length ? [one.at(-1), one.reduce((a, b) => (b.length > a.length ? b : a), '')] : [];
  return { text: all[0], alternatives: [...new Set([...all.slice(1), ...more])].filter(a => a && a !== all[0]) };
}

export function createHearing({ win = globalThis, lang = 'ko-KR', onText = () => {}, onEnd = () => {} } = {}) {
  const Rec = RecognitionOf(win);
  let rec = null, local = false, closing = null, done = true, blocked = false;
  // 기기 안 인식이 이미 깔려 있는지 미리 본다(누르는 순간에는 기다릴 수 없다). 받아 두기(install)는 하지 않는다.
  const checked = (async () => {
    try {
      const status = await Rec?.available?.({ langs: [lang], processLocally: true });
      local = status === 'available';
    } catch { local = false; }
  })();
  function finish(reason) {
    if (done) return; done = true; const r = rec; rec = null;
    try { r.onresult = r.onerror = r.onend = r.onstart = null; } catch {}
    closing?.(); closing = null;
    if (reason === 'not_granted') blocked = true;
    onEnd(reason);
  }
  return {
    get local() { return local; },
    get blocked() { return blocked; },
    ready: () => checked,
    active: () => !done,
    /** 마이크를 연다. 열리면 'local' 또는 'cloud'로, 못 열면 {code}로 끝나는 약속을 돌려준다. */
    start() {
      if (!Rec) return Promise.reject({ code: 'unavailable' });
      if (blocked) return Promise.reject({ code: 'not_granted' });
      if (!done) return Promise.resolve(local ? 'local' : 'cloud');
      let r;
      try {
        r = new Rec(); r.lang = lang; r.continuous = true; r.interimResults = true; r.maxAlternatives = 3;
        if (local) try { r.processLocally = true; } catch {}
      } catch { return Promise.reject({ code: 'unavailable' }); }
      rec = r; done = false; let opened = false;
      return new Promise((resolve, reject) => {
        r.onstart = () => { opened = true; resolve(local ? 'local' : 'cloud'); };
        r.onresult = e => { if (rec === r) onText(textOf(e.results), e); };
        r.onerror = e => {
          const why = endReason(e?.error);
          if (!opened) { opened = true; reject({ code: why }); finish(why); return; }
          finish(why);
        };
        r.onend = () => { if (!opened) { opened = true; reject({ code: 'error' }); } finish('stopped'); };
        try { r.start(); } catch { opened = true; reject({ code: 'error' }); finish('error'); }
      });
    },
    /** 마지막 말까지 받은 뒤 닫는다. */
    stop() {
      if (done || !rec) return Promise.resolve();
      return new Promise(resolve => {
        const r = rec; let t = 0;
        closing = () => { clearTimeout(t); resolve(); };
        t = setTimeout(() => finish('stopped'), 1800);   // 끝 알림이 오지 않는 브라우저도 1.8초 안에 닫는다
        try { r.stop(); } catch { finish('stopped'); }
      });
    },
    /** 받은 말을 버리고 바로 닫는다(다른 일을 시작할 때). */
    abort() { if (done || !rec) return; const r = rec; try { r.abort(); } catch {} finish('stopped'); },
  };
}
