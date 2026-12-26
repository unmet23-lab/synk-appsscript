// 갤럭시에서 재 볼 셋을 스스로 적는 화면. 주소 끝에 ?check를 붙이면 뜬다. 잰 값은 이 화면에만 남고 어디에도 보내지 않는다.
//   1 손을 따라오나  2 손떨림을 거르나(책상, 두 손, 배 위)  3 10분을 버티나
const DEG = 180 / Math.PI;
const mid = (a, q = 0.5) => { const b = a.filter(Number.isFinite).sort((x, y) => x - y); return b.length ? b[Math.min(b.length - 1, Math.floor(b.length * q))] : NaN; };
const rms = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / (a.length || 1));
const n = (v, d = 0) => (Number.isFinite(v) ? v.toFixed(d) : '모름');

export function check(room) {
  const { s, hand, sound } = room;
  const box = document.createElement('section');
  box.innerHTML = `<style>
    #check { position: fixed; z-index: 9; left: 12px; right: 12px; bottom: max(12px, env(safe-area-inset-bottom)); max-width: 460px; max-height: 62vh; overflow: auto; padding: 16px; border-radius: 8px; background: rgba(0,0,0,.82); color: #fff; font: 400 15px/1.5 system-ui, sans-serif; letter-spacing: -.02em; word-break: keep-all; touch-action: pan-y; }
    #check b { font-weight: 800; } #check p { margin: 0 0 10px; } #check pre { margin: 10px 0 0; font: inherit; font-size: 13.5px; white-space: pre-wrap; color: rgba(255,255,255,.86); user-select: text; -webkit-user-select: text; }
    #check button { display: block; width: 100%; margin: 6px 0 0; padding: 12px 14px; border: 0; border-radius: 8px; background: #fff; color: #000; font: 700 15px system-ui, sans-serif; text-align: left; } #check.busy button:not([data-go=stop]), #check.busy pre { display: none; } #check.busy p { margin: 0; }
    #hint, #again { visibility: hidden; }
  </style><p id="c-say"><b>재 볼 것 셋</b><br>차례대로 누르고 화면의 말만 따라 주세요. 값은 저절로 적혀요.</p>
  <button data-go="follow">1. 손을 따라오나 (15초)</button><button data-go="shake">2. 손떨림을 거르나 (2분)</button><button data-go="last">3. 10분을 버티나</button><button data-go="copy">결과 복사</button><pre></pre>`;
  box.id = 'check'; document.body.append(box);
  const say = box.querySelector('#c-say'), note = box.querySelector('pre'), lines = {};
  const write = (k, v) => { lines[k] = v; note.textContent = Object.values(lines).join('\n'); };
  const tell = (h, t = '') => { say.innerHTML = `<b>${h}</b>${t ? '<br>' + t : ''}`; };
  const wait = (ms) => new Promise((k) => setTimeout(k, ms));
  let rows = null, stamp = 0;
  s.frame = (gap) => {
    const x = hand.got && hand.home ? hand.got : null, fresh = hand.stamp && hand.stamp !== stamp; stamp = hand.stamp;
    if (!rows) return;
    rows.push({ gap, age: fresh ? performance.now() - hand.stamp : NaN,     // 새 신호가 처음 그림이 된 장에서만 늦음을 센다
      raw: x, pass: Math.hypot(hand.rawX, hand.rawY) * DEG, stir: room.water.stir });
  };
  const record = async (sec, tick) => { rows = []; for (let i = sec; i > 0; i--) { tick(i); await wait(1000); } const r = rows; rows = null; return r; };
  const spread = (r) => { const v = r.map((q) => q.raw).filter(Boolean); if (!v.length) return NaN; const c = [0, 1, 2].map((i) => v.reduce((a, q) => a + q[i], 0) / v.length); return rms(v.map((q) => Math.hypot(...q.map((w, i) => w - c[i])))) * DEG; };

  const jobs = {
    async follow() {
      const e0 = hand.events, r = await record(15, (i) => tell(`천천히 좌우로 기울여 보세요 (${i})`, '물과 소리가 손을 바로 따라오는지 함께 봐 주세요.'));
      const late = sound.ac ? ((sound.ac.baseLatency || 0) + (sound.ac.outputLatency || 0)) * 1000 : NaN;
      write('1', `1. 따라오나: 기울기 신호 1초에 ${n((hand.events - e0) / 15)}번, 신호가 그림이 되기까지 ${n(mid(r.map((q) => q.age)))}밀리초(늦은 5% ${n(mid(r.map((q) => q.age), 0.95))}), 한 장 간격 ${n(mid(r.map((q) => q.gap)), 1)}(늦은 5% ${n(mid(r.map((q) => q.gap), 0.95), 1)}), 소리 길 ${n(late)}밀리초, 읽는 길 ${hand.kind}`);
    },
    async shake() {
      const out = [];
      for (const [name, how] of [['책상', '폰을 책상에 내려놓아 주세요'], ['두 손', '두 손으로 그릇처럼 들어 주세요'], ['배 위', '누워서 폰을 배 위에 올려 주세요']]) {
        for (let i = 6; i > 0; i--) { tell(`${how} (${i})`, '곧 재기 시작합니다.'); await wait(1000); }
        const r = await record(30, (i) => tell(`그대로 가만히 (${i})`, how));
        const last = r.slice(Math.floor(r.length / 3));
        out.push(`${name} 떨림 ${n(spread(last), 2)}도 → 물에 ${n(rms(last.map((q) => q.pass)), 2)}도, 물살 ${n(mid(last.map((q) => q.stir)), 3)}`);
        navigator.vibrate?.(30);
        write('2', '2. 손떨림: ' + out.join(' / '));
      }
    },
    async last() {
      const cell = await navigator.getBattery?.().catch(() => null), from = cell?.level, t0 = Date.now(), min = [];
      let hid = 0; const seen = () => { if (document.hidden) hid++; }; document.addEventListener('visibilitychange', seen);
      stopNow = false; const stop = box.querySelector('[data-go=last]'); stop.textContent = '그만하기'; stop.dataset.go = 'stop';
      for (let m = 0; m < 10 && !stopNow; m++) {
        const r = await record(60, (i) => { if (stopNow) return; tell(`편하게 가지고 놀아 주세요 (${9 - m}분 ${i}초 남음)`, '알림이 와도 그대로 두세요.'); });
        min.push(n(1000 / (r.reduce((a, q) => a + q.gap, 0) / r.length)) + '장' + (r.some((q) => q.gap > 120) ? `(끊김 ${r.filter((q) => q.gap > 120).length})` : ''));
        write('3', `3. 버티나: ${((Date.now() - t0) / 60000).toFixed(1)}분, 1초에 그린 장 ${min.join(' ')}, 배터리 ${cell ? `${n(from * 100)}% → ${n(cell.level * 100)}%${cell.charging ? '(충전 중)' : ''}` : '모름'}, 화면 꺼짐과 앱 바꿈 ${hid}번, 소리 ${sound.ac?.state || '꺼짐'}, 그림 결 ${n(document.getElementById('bowl').width / innerWidth, 2)}`);
      }
      document.removeEventListener('visibilitychange', seen); stop.textContent = '3. 10분을 버티나'; stop.dataset.go = 'last';
    },
    async copy() { try { await navigator.clipboard.writeText(`${note.textContent}\n기기: ${navigator.userAgent}, 화면 ${innerWidth}×${innerHeight}, 결 ${devicePixelRatio}`); tell('복사했어요', '대화창에 붙여 넣어 주세요.'); } catch { tell('복사가 막혀 있어요', '이 화면을 캡처해 주세요.'); } },
  };
  let busy = false, stopNow = false;
  box.addEventListener('click', async (e) => {
    const go = e.target.dataset?.go; if (!go) return;
    if (go === 'stop') { stopNow = true; tell('이번 1분만 마저 재고 멈출게요'); return; }
    if (busy) return;
    if (go !== 'copy') room.wake();                          // 이 손길에서 소리를 켜고 화면을 붙들고, 아이폰이면 기울기를 묻는다
    busy = true; box.classList.add('busy');                  // 재는 동안에는 물이 보이게 단추를 치운다
    try { await jobs[go](); if (go !== 'copy') tell('다 쟀어요', '다음 단추를 눌러 주세요. 끝났으면 결과를 복사해 대화창에 붙여 주세요.'); } catch (x) { tell('재다가 멈췄어요', String(x.message || x)); }
    box.classList.remove('busy'); busy = false;
  });
}
