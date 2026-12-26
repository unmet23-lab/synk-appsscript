/* 솔리오 첫 화면의 사무실을 눌러 보게 한다.
   PC: 아침이 오면 되풀이 영상 대신 똑같은 방이 이어서 서고, 여섯 친구가 번갈아 일을 끝내 쟁반에 카드를 올린다.
   휴대폰: 평소에는 되풀이 영상 그대로이고, 친구를 누르면 그때 방이 열린다.
   방 그림 plate.webp는 첫 화면과 같은 틀로 구웠고, 친구와 자리는 앱의 desktop/renderer/solio-office-room3d.mjs의 값 그대로다. 대사도 앱의 문장이다 */
(() => {
  const dawn = document.querySelector('.dawn');
  if (!dawn || !dawn.dataset.office) return;
  const SRC = dawn.dataset.office, PLATE = dawn.dataset.plate;
  // 방의 그림과 영상을 같은 이름으로 바꾸면 이 표시도 바꾼다. 그대로 두면 다녀간 손님은 10분 동안 옛 그림과 새 자리가 섞인 방을 본다
  const REV = '?v=20261226', file = (name) => `${SRC}${name}${REV}`;
  const still = matchMedia('(prefers-reduced-motion:reduce)'), phone = matchMedia('(max-width:560px),(max-width:1100px) and (orientation:portrait)'), tall = matchMedia('(max-width:1100px) and (max-aspect-ratio:1/2)');
  const night = dawn.querySelector('video.in'), day = dawn.querySelector('video.lp');
  const mk = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt) n.textContent = txt; return n; };

  /* 앱의 바탕(3200×1720)에서 잰 자리. 새 바탕은 그 둘레를 왼쪽 700, 위 620, 오른쪽 700만큼 더 담는다 */
  const L = 700, T = 620, PW = 4600, PH = 2340;
  const ALL = {
    mongle: { n: '몽글', crop: [360, 312, 1288, 960], body: [559, 524, 922, 841], hit: [530, 490, 1240, 930], base: 'idle', say: (k) => `오늘 목록에 ${k}가지 올려 뒀어! 같이 보자!` },
    yuzu: { n: '유주', crop: [1104, 264, 1864, 1048], body: [1312, 417, 1621, 830], hit: [1200, 361, 1674, 1001], base: 'work', say: (k) => `오늘 목록에 ${k}가지 올려 두었어요. 천천히 같이 봐요.` },
    noya: { n: '노야', crop: [2288, 288, 3200, 1072], body: [2434, 500, 2727, 943], hit: [2374, 466, 2944, 1018], base: 'idle', say: (k) => `후후, 오늘 목록에 ${k}가지 올려 뒀어.` },
    moru: { n: '모루', crop: [1584, 224, 2720, 1024], body: [1735, 369, 2174, 837], hit: [1718, 327, 2310, 992], base: 'work', say: (k) => `저기… ${k}가지 골라서 올려 뒀어요.` },
    bito: { n: '비토', crop: [344, 720, 1600, 1600], body: [714, 932, 1017, 1337], hit: [499, 903, 1104, 1520], base: 'work', say: (k) => `삐빅! ${k}가지 발견! 오늘 목록에 올려 뒀어!` },
    solio: { n: '솔리오', crop: [1752, 744, 3000, 1672], body: [1976, 949, 2381, 1443], hit: [1862, 946, 2502, 1584], base: 'idle', say: (k) => `오늘 목록에 ${k}가지 올려 두었습니다.` },
  };
  const KEYS = Object.keys(ALL), DRAW = ['mongle', 'yuzu', 'moru', 'noya', 'bito', 'solio'], TRAY = [1208, 1240, 1760, 1616], CARD = { w: 438, x: 1494, y: 1449, step: 5.8 };

  /* 차림 */
  const live = mk('div', 'live'), world = mk('div', 'lv-world'), dof = mk('div', 'lv-dof'), tray = mk('div', 'lv-tray'), hits = mk('div', 'lv-hits'), say = mk('p', 'lv-say'), names = mk('div', 'lv-names');
  const put = (el, [x0, y0, x1, y1]) => Object.assign(el.style, { left: `${(x0 + L) / PW * 100}%`, top: `${(y0 + T) / PH * 100}%`, width: `${(x1 - x0) / PW * 100}%`, height: `${(y1 - y0) / PH * 100}%` });
  const A = {};
  for (const c of DRAW) { const el = mk('div', 'lv-who'); el.dataset.c = c; put(el, ALL[c].crop); world.append(el); A[c] = { el, cur: null, next: null, out: null, then: null, want: 0 }; }
  put(tray, TRAY); put(dof, [0, 0, 4000, 1720]);
  world.append(tray, dof); live.append(world); live.setAttribute('aria-hidden', 'true'); say.setAttribute('aria-hidden', 'true');
  hits.setAttribute('role', 'group'); hits.setAttribute('aria-label', '사무실의 여섯 친구');
  names.setAttribute('role', 'group'); names.setAttribute('aria-label', '가까이 볼 친구');
  const HIT = {}, NAME = {};
  for (const c of KEYS) {
    const h = HIT[c] = mk('button'), b = NAME[c] = mk('button', 'w8', ALL[c].n);
    h.type = b.type = 'button'; h.setAttribute('aria-label', `${ALL[c].n} 가까이 보기`); b.dataset.w = ALL[c].n; b.setAttribute('aria-pressed', 'false');
    names.append(b);
  }
  // 겹친 자리에서는 앞에 선 친구가 먼저 눌린다. 노야의 꼬리는 솔리오의 자리와 조금 겹쳐 맨 나중에 올린다
  const FRONT = ['mongle', 'moru', 'yuzu', 'bito', 'solio', 'noya'];
  for (const c of FRONT) hits.append(HIT[c]);
  const list = mk('a', 'far down', '오늘 목록'), far = mk('button', 'far', '전체 보기'); list.href = '#features'; far.type = 'button'; names.append(list, far);
  // 친구가 올려 둔 것은 바로 아래 앱 화면의 「오늘」에 있다
  list.addEventListener('click', () => document.querySelector('.app .pick [data-go=today]')?.click());
  dawn.querySelector('.foot').before(live, hits, say, names);
  dawn.classList.add('has-live');

  let came = false, lost = false, solid = null, sure = false, asked = false, near = null, on = false, up = false, seen = true, dressed = false, V = { u: 1, x: 0, y: 0 }, W = 1, H = 1, base = 1;
  const saver = !!(navigator.connection && navigator.connection.saveData), light = () => phone.matches || still.matches || saver || solid === true;      // 가볍게 도는 곳: 누를 때만 받는다
  const held = () => dawn.classList.contains('held'), morning = () => came || !dawn.classList.contains('pm');
  const shown = () => on && seen && !document.hidden, awake = () => up && shown() && !still.matches, go = () => awake() && (!held() || (near && phone.matches));
  // 휴대폰은 다가간 친구만 움직인다. 제자리로 돌아오는 솔리오(home)는 그사이 다른 친구를 보아도 마저 움직인다
  const plays = (c) => (A[c].cur?.home ? awake() && (phone.matches || !held()) : go() && (!near || !phone.matches || c === near));

  /* 자리: 첫 화면 그림이 놓이는 셈과 같다. v.u는 바탕 한 픽셀이 화면에서 차지하는 크기 */
  const clamp = (a, v, b) => Math.max(a, Math.min(v, b));
  function rest() {
    if (!phone.matches) { const s = Math.max(W / 2560, H / 1302), u = s * 2560 / PW; return { u, x: (W - 2560 * s) * .35, y: (H - 1302 * s) * .5 }; }
    if (tall.matches) { const s = Math.max(W / 1000, H / 1730); return { u: s * .8, x: clamp(Math.min(0, W - H * .578), 20 - H * .0347, 0) - (1640 + L) * .8 * s, y: (362 - T) * .8 * s + 64 * s }; }
    const s = Math.max(W / 1400, H / 1302), u = s * 2560 / PW; return { u, x: clamp(Math.min(0, W - H * 1.0753), W / 2 - H * .495, 0) - 700 * s, y: (H - 1302 * s) * .5 };
  }
  function close(c) {
    const F = ALL[c], [x0, y0, x1, y1] = F.body, h = phone.matches ? H : H - 88;
    // 벽의 글자는 화면 위로 넘긴다. 잘린 획이 메뉴를 가리지 않게 하려는 것이고, 휴대폰은 글자 없는 앱의 바탕을 쓴다
    const roof = phone.matches ? 0 : 192, u = Math.max(W / (PW - 200), Math.min(h * (phone.matches ? .44 : .5) / (y1 - y0), phone.matches ? W * .66 / (x1 - x0) : 1.3 * Math.max(1, h / 1100)), phone.matches ? 0 : 172 / (y0 - roof));
    const cx = (x0 + x1) / 2 * (phone.matches ? .8 : .45) + (F.crop[0] + F.crop[2]) / 2 * (phone.matches ? .2 : .55), cy = (y0 + y1) / 2;
    return { u, x: clamp(W - PW * u, W / 2 - (cx + L) * u, 0), y: clamp(h - PH * u, h * .56 - (cy + T) * u, -(roof + T) * u) };
  }
  const at = (x, y) => [V.x + (x + L) * V.u, V.y + (y + T) * V.u];
  function lay(soft) {
    W = dawn.clientWidth; H = phone.matches ? Math.max(468, dawn.clientHeight - 132) : dawn.clientHeight;
    V = near ? close(near) : rest();
    const r = rest(); base = r.u;
    live.classList.toggle('move', !!soft && !still.matches);
    Object.assign(world.style, { width: `${PW * base}px`, height: `${PH * base}px`, transform: `translate(${V.x}px,${V.y}px) scale(${V.u / base})` });
    world.style.setProperty('--blur', `${(phone.matches ? 6 : 8) * base / V.u}px`);
    for (const c of KEYS) {
      const [a, b] = at(ALL[c].hit[0], ALL[c].hit[1]), [d, e] = at(ALL[c].hit[2], ALL[c].hit[3]), l = Math.max(4, a), t = Math.max(88, b), rr = Math.min(W - 4, d), bb = Math.min(phone.matches ? H : H - (near ? 88 : 76), e);
      Object.assign(HIT[c].style, { left: `${l}px`, top: `${t}px`, width: `${Math.max(0, rr - l)}px`, height: `${Math.max(0, bb - t)}px` });
      HIT[c].hidden = c === near || rr - l < 44 || bb - t < 44;
    }
    bubble();
  }

  /* 말풍선 */
  let talk = null, talkT = 0;
  function bubble() {
    if (!talk) { say.classList.remove('on'); return; }
    const F = ALL[talk.c], [x0, y0, x1, y1] = F.body, w = say.offsetWidth / 2, h = say.offsetHeight;
    let [bx, by] = at((x0 + x1) / 2, y0); const [sx, sy] = at(x0, (y0 + y1) / 2), side = talk.c === 'solio' && !near && sx - 10 >= w * 2 + 8;
    let px = clamp(w + 12, bx, W - w - 12), py = Math.max(h + 92, by - 14);
    if (side) { px = sx - 12 - w; py = sy + h / 2; }
    say.classList.toggle('side', side);
    say.style.left = `${px}px`; say.style.top = `${py}px`; say.style.setProperty('--tail', `${clamp(-w + 22, bx - px, w - 22)}px`);
    say.classList.toggle('on', talk.hit || (bx > -20 && bx < W + 20));
  }
  function tell(c, text, ms, hit) {      // hit: 손님이 누른 친구의 답. 몸이 화면 끝에 걸쳐 있어도 보인다
    clearTimeout(talkT);
    if (!c) { talk = null; bubble(); return; }
    talk = { c, hit }; say.replaceChildren(...(near ? [] : [mk('b', '', ALL[c].n)]), text || ''); say.classList.toggle('name', !text);
    bubble();
    if (ms) talkT = setTimeout(() => tell(null), ms);
  }

  /* 몸짓: 다음 영상이 다 준비되면 앞의 것 위로 스며든다 */
  const kick = (v) => v.play().catch(() => {}), free = (v) => { v.removeAttribute('src'); v.load(); };
  // 화면에 있던 영상은 먼저 빼고 파일은 조금 뒤에 놓는다. 한꺼번에 하면 바쁜 PC에서 빠지기 직전의 한 장이 하얗게 칠해질 수 있다
  const drop = (v) => { v.pause(); if (v.isConnected) { v.remove(); setTimeout(free, 400, v); } else free(v); };
  const touch = matchMedia('(hover:none)');      // 아이폰과 아이패드는 재생을 부르기 전에는 영상을 받지 않는다
  function clip(c, name) { const v = mk('video'); Object.assign(v, { muted: true, playsInline: true, preload: 'auto', disablePictureInPicture: true, tabIndex: -1 }); v.dataset.clip = name; v.src = file(`${c}_${name}.webm`); if (touch.matches) kick(v); return v; }
  // 깔아 둔 그림은 영상이 정말 그려진 뒤에 걷는다. 솔리오와 노야는 그림과 영상이 함께 보이면 둘로 겹치므로, 그때까지 영상을 거의 안 보이게 두었다가 한순간에 바꾼다
  // 비토와 모루의 영상에도 투명한 자리가 있지만 제 할 일(기본 몸짓)은 그림과 자세가 거의 같아 바로 보인다. 방이 몸짓 도중에 열리면 머리 가장자리가 잠깐 한 겹 비치는데, 숨겨 두면 대신 자세가 튄다. 크게 움직이는 다른 몸짓은 그려질 때까지 숨기고, 영상이 서면 여섯 모두 그림을 걷는다
  function bare(c, v) {
    const a = A[c], own = v.dataset.clip === ALL[c].base; a.el.classList.remove('film'); v.style.transition = 'none'; v.classList.toggle('in', !own || GLASS.includes(c));
    ready(v, !own, () => { if (a.cur === v) { tone(c, v); a.el.classList.add('film'); v.classList.remove('in'); } }, true);
  }
  // 거의 안 보이게 올려 둔 새 영상이 정말 화면에 그려진 뒤에 부른다. 첫 신호는 그려지기 전에도 와서, 화면이 두 번 넘어간 다음부터 신호를 셋 센다. 먼저 바꾸면 바쁜 PC에서 친구가 잠깐 사라진다
  // 몸짓을 시작할 때(back)는 기다리는 동안 흘러간 만큼 첫 장(from이 있으면 그 장)으로 되감는다. 그대로 바꾸면 이미 움직인 자리로 툭 튀거나 둘로 겹쳐 보인다
  // 안 보이는 동안에는 그려지지 않는다. 앞 영상이 서 있으면 기다리지 않고 끝내고, 그림으로 서 있으면(stay) 다시 보일 때까지 기다린다
  function ready(v, back, f, stay) {
    let k = 0, n = 0, at = 0;
    const from = v.from || 0, tag = v.tag = {}, mine = () => v.tag === tag && v.isConnected, end = () => { v.tag = null; f(); }, ask = () => v.requestVideoFrameCallback(sign);
    const sign = (_, m) => {
      if (!mine()) return;
      if (++k < 3) ask(); else if (!back) end();
      else if (k === 3) { at = m.mediaTime; v.currentTime = from; ask(); }
      else if (m.mediaTime < at || !v.seeking) end(); else ask();      // 되감기 전의 장이 한 번 더 올 수 있다
    };
    const late = () => {      // 신호가 없는 브라우저와 멈춘 영상은 0.4초, 도는 영상은 늦어도 4초. 이때도 흘러간 만큼 되감고 바꾼다
      if (!mine()) return;
      if (!shown()) { if (back && !stay) end(); else setTimeout(late, 400); return; }
      if (++n < 10 && (v.paused ? v.seeking || v.readyState < 2 : v.requestVideoFrameCallback)) { setTimeout(late, 400); return; }
      if (!back || Math.abs(v.currentTime - from) < .05) { end(); return; }
      back = false; v.addEventListener('seeked', () => requestAnimationFrame(() => requestAnimationFrame(() => { if (mine()) end(); })), { once: true }); v.currentTime = from; setTimeout(late, 400);
    };
    if (v.requestVideoFrameCallback) requestAnimationFrame(() => requestAnimationFrame(ask));
    setTimeout(late, 400);
  }
  // 투명한 자리의 색이 검은 두 친구. 사파리는 투명한 곳을 비우지 않고 그 색으로 칠하므로, 제대로 비치는 곳에서만 움직이고 아니면 그림으로 선다
  const GLASS = ['noya', 'solio'];
  function sheer(c, v) {
    if (!GLASS.includes(c)) return true;
    if (solid === null) {
      const g = Object.assign(mk('canvas'), { width: 2, height: 1 }).getContext('2d');
      [[.05, .4], [.5, .95]].forEach(([x, y], i) => g.drawImage(v, v.videoWidth * x, v.videoHeight * y, 1, 1, i, 0, 1, 1));      // 늘 투명한 점과 늘 꽉 찬 점
      const p = g.getImageData(0, 0, 2, 1).data; solid = p[3] > 8 || p[7] < 247;
    }
    return !solid;
  }
  // 사파리는 영상을 같은 색의 그림보다 조금 밝게 그려, 영상이 서면 친구 둘레의 벽에 옅은 얼룩이 진다. 늘 벽이나 바닥인 점을 견줘 그런 곳에서만 그림의 밝기로 맞춘다
  const WALL = { mongle: [.5, .03], yuzu: [.03, .03], moru: [.03, .03], bito: [.97, .97] };
  let lit = null;
  function tone(c, v) {
    if (lit !== null || !WALL[c] || !A[c].pic) return;
    const g = Object.assign(mk('canvas'), { width: 2, height: 1 }).getContext('2d'), [x, y] = WALL[c];
    [A[c].pic, v].forEach((s, i) => g.drawImage(s, (s.naturalWidth || s.videoWidth) * x - 8, (s.naturalHeight || s.videoHeight) * y - 8, 16, 16, i, 0, 1, 1));
    const p = g.getImageData(0, 0, 2, 1).data, sum = (k) => p[k] + p[k + 1] + p[k + 2];
    if (p[7] < 247 || sum(4) < 60) return;      // 아이폰은 첫 장이 화면에 그려지기 전에는 빈 그림을 준다. 그려진 뒤에 다시 잰다
    lit = sum(4) - sum(0) > 12; live.classList.toggle('lit', lit);
  }
  // 솔리오는 구르고 뛴다. 몸짓의 처음과 끝에만 제자리에 있다. 멈춤을 눌러 도중에 서 있는 것(mid)도 제자리가 아니다. 멈춤을 풀면 마저 돌아와 바뀐다
  const mid = () => { const o = A.solio.cur; return !!o && o.dataset.clip !== 'idle' && !o.ended && (!o.paused || o.currentTime > .1); }, away = () => mid() && !A.solio.cur.paused;
  const again = (c) => { const v = A[c].cur; if (v.ended) v.currentTime = 0; v.loop = true; v.onended = null; v.home = false; if (plays(c)) kick(v); };      // 되풀이를 켜면 ended가 꺼지므로 먼저 본다
  // 비토와 모루가 알리거나 기뻐한 뒤 일로 돌아갈 때는 앞을 보는 장부터 잇는다. 첫 장부터 틀면 고개가 한 번에 툭 떨어진다. 앱과 같은 자리(초)다
  const CALM = { bito: 2.6, moru: 2.8 };
  function show(c, name, times = 0, then) {
    const a = A[c], id = ++a.want;
    if (a.next) { drop(a.next); a.next = null; }
    if (still.matches || (solid && GLASS.includes(c))) return;
    if (a.cur && a.cur.dataset.clip === name && !times) { again(c); return; }
    // 솔리오가 구르던 중이거나 뛰던 솔리오를 두고 떠날 때는, 하던 몸짓을 마치고 제자리에 온 뒤에 바꿔야 공이 튀거나 둘로 비치지 않는다
    if (c === 'solio' && mid() && (name === 'idle' || a.cur.dataset.clip === 'work')) { a.cur.loop = false; a.cur.home = true; }
    const v = clip(c, name); let left = times;
    v.loop = !times; a.next = v;
    v.onended = times ? () => { if (id !== a.want) return; if (a.next === v || --left > 0) { kick(v); return; } show(c, ALL[c].base); then?.(); } : null;      // 화면에 오르기 전에 끝난 것은 세지 않고 다시 튼다
    const put = () => {
      if (id !== a.want) return;      // 그사이 다른 몸짓을 불렀거나 방이 닫혔으면 이미 치웠다
      const old = a.cur; a.next = null; a.cur = v;
      if (!shown()) { if (old) drop(old); v.pause(); v.from = v.currentTime = 0; bare(c, v); return; }      // 안 보이는 동안 바뀐 친구는 그림으로 서 있다가, 다시 보일 때 그려진 뒤에 움직인다
      const cut = c === 'solio' || !old || !a.el.classList.contains('film');      // 솔리오는 몸짓의 끝과 처음이 같은 자세이고, 그림으로 서 있던 친구는 첫 장이 그 그림이라 스며들지 않고 바로 잇는다
      tone(c, v); a.el.classList.add('film'); if (cut) v.style.transition = 'none'; v.classList.remove('in');
      if (!plays(c)) v.pause();
      if (cut) { if (old) drop(old); return; }
      a.out = old; old.style.transition = ''; old.classList.add('out');
      const gone = () => { if (a.out !== old) return; a.out = null; drop(old); const f = a.then; a.then = null; f?.(); };
      old.addEventListener('transitionend', gone, { once: true }); setTimeout(gone, 1200);      // 시간이 아니라 스며들기의 끝을 본다
    };
    const start = () => {
      if (id !== a.want) return;
      if (!sheer(c, v)) { a.next = null; drop(v); return; }
      if (name === 'work' && !times && plays(c) && a.cur && a.cur.dataset.clip !== name && a.el.classList.contains('film')) v.from = CALM[c];      // 멈춰 설 친구는 깔아 둔 그림과 같은 첫 장에 선다
      v.classList.add('in'); a.el.append(v);
      if (shown()) { kick(v); ready(v, true, put); } else put();
    };
    // 다른 친구는 앞의 몸짓이 다 스며든 뒤에 잇는다. 셋이 겹치면 몸이 비친다
    const turn = () => { if (c === 'solio' && mid() && a.cur.home) { v.pause(); v.currentTime = 0; a.cur.onended = start; } else if (a.out) a.then = start; else start(); };
    if (v.readyState > 1) turn(); else v.addEventListener('loadeddata', turn, { once: true });
    v.addEventListener('error', () => {      // 못 받으면 제 할 일로 돌아가고, 그것도 못 받으면 하던 몸짓을 되풀이한다. 휴대폰에서 두고 떠난 솔리오는 되풀이하지 않고, 하던 몸짓을 마치고 제자리에 선다
      if (a.next !== v) return;
      a.next = null; drop(v); if (name !== ALL[c].base) show(c, ALL[c].base); else if (a.cur && !(a.cur.home && phone.matches && c !== near)) again(c);
    }, { once: true });
  }
  const run = () => { for (const c of KEYS) { const v = A[c].cur; if (!v) continue; if (!plays(c)) v.pause(); else if (!v.ended) kick(v); } };      // 다 하고 다음 것을 기다리는 몸짓은 다시 틀지 않는다

  /* 카드 한 장이 날아가 쟁반에 쌓인다 */
  let laid = 0;
  const stack = (n, c) => { const i = new Image(); i.alt = ''; i.src = file(`tray_${n}_${c}.webp`); i.decode().catch(() => {}).then(() => tray.replaceChildren(i)); };
  function fly(c) {
    const n = laid + 1, i = new Image(), k = base, [x0, y0, x1, y1] = ALL[c].body; i.alt = ''; i.className = 'lv-card'; i.src = file(`card_${c}.webp`); i.style.width = `${CARD.w * k}px`;
    const a = [((x0 + x1) / 2 + L) * k, (y0 * .35 + y1 * .65 + T) * k], z = [(CARD.x + L) * k, (CARD.y - laid * CARD.step + T) * k], top = Math.min(a[1], z[1]) - 224 * k, mid = top * 2 - (a[1] + z[1]) / 2, key = [];
    for (let j = 0; j <= 22; j++) { const u = j / 22, e = u * u * (3 - 2 * u), p = 1 - e; key.push({ offset: u, opacity: Math.min(1, u * 7), transform: `translate(${p * p * a[0] + p * e * (a[0] + z[0]) + e * e * z[0]}px,${p * p * a[1] + p * e * mid + p * e * (a[1] + z[1]) / 2 + e * e * z[1]}px) translate(-50%,-50%) rotate(${(a[0] < z[0] ? -9 : 9) * Math.sin(Math.PI * u)}deg) scale(${.45 + .55 * Math.min(1, u * 2.4)})` }); }
    laid = n;
    i.decode().catch(() => {}).then(() => { world.append(i); return i.animate(key, { duration: 880, fill: 'forwards' }).finished; }).catch(() => {}).then(() => { stack(n, c); setTimeout(() => i.remove(), 160); });
  }

  /* 한 번에 한 친구: 일하고, 손을 들어 카드를 올리고, 제 할 일로 돌아간다 */
  const whole = (c) => { const [x0, , x1] = ALL[c].body, a = at(x0, 0)[0], b = at(x1, 0)[0]; return a > -(b - a) * .12 && b < W + (b - a) * .12; };      // 화면 끝에 잘린 친구는 말하지 않는다
  let turnT = 0, who = 0; const ORDER = ['mongle', 'bito', 'noya', 'solio', 'yuzu', 'moru'], count = {};
  function next(ms) { clearTimeout(turnT); turnT = setTimeout(turns, ms); }
  function turns() {
    if (!sure || !morning() || near || !seen || document.hidden || held() || still.matches) { next(1200); return; }
    if (light()) greet();
    if (phone.matches) { const seenAll = ORDER.filter(whole), c = seenAll[who++ % Math.max(1, seenAll.length)]; if (c) tell(c, ALL[c].say(1), 3400); next(6200); return; }
    if (!on) { next(600); return; }
    const c = ORDER[who++ % 6];
    show(c, 'work', ALL[c].base === 'work' ? 1 : 2);
    next(9800);
    setTimeout(() => { if (near || !go()) return; show(c, 'alert', 2); if (laid < 6) { count[c] = (count[c] || 0) + 1; fly(c); tell(c, ALL[c].say(count[c]), 4200); } }, ALL[c].base === 'work' ? 3700 : 5600);
  }

  /* PC는 밤 영상이 반쯤 지난 뒤에, 휴대폰과 데이터 절약에서는 누를 때 받는다. 못 받으면 지금 있는 되풀이 영상이 그대로 남는다 */
  const load = (u, a) => { const i = new Image(); i.src = u; return i.decode().then(() => { if (a) a.pic = i; return u; }); };
  let dressing = null, plated = null;
  // 방 그림은 PC와 휴대폰이 다르다. 태블릿을 돌리면 그 자리에 맞는 그림으로 갈아 끼운다
  function plate() {
    const small = phone.matches; if (plated === small) return Promise.resolve();
    return load(small ? file('plate.webp') : PLATE + REV).then((u) => { if (small !== phone.matches) return plate(); plated = small; world.style.setProperty('--plate', `url("${u}")`); world.classList.toggle('bare', small); });
  }
  function dress() {
    dressing ||= Promise.all(KEYS.flatMap((c) => [load(file(`${c}_mask.webp`)).then((u) => A[c].el.style.setProperty('--mask', `url("${u}")`)), load(file(`${c}_${ALL[c].base}.webp`), A[c]).then((u) => A[c].el.style.setProperty('--first', `url("${u}")`))])).catch((e) => { dressing = null; throw e; });      // 못 받은 것이 있으면 다음에 다시 받는다
    return Promise.all([dressing, plate()]).then(() => { dressed = sure = true; });
  }
  const film = (c) => new Promise((ok, no) => { const a = A[c]; if (a.cur) { ok(); return; } const v = clip(c, ALL[c].base); v.loop = true; v.addEventListener('canplaythrough', () => { v.pause(); if (!a.cur && sheer(c, v)) { a.cur = v; if (on) { a.el.append(v); bare(c, v); run(); } } else drop(v); ok(); }, { once: true }); v.addEventListener('error', no, { once: true }); });
  const films = () => film('solio').then(() => solid || Promise.all(KEYS.map(film)));
  function open(soft) {           // 방을 연다. 되풀이 영상과 같은 순간에서 이어 틀어 바뀌는 때가 보이지 않는다
    if (on) return;
    on = true; lay(false);
    for (const c of KEYS) { const { el, cur: v } = A[c]; if (!v) continue; v.currentTime = day.currentTime % 3; if (!v.isConnected) el.append(v); }
    live.classList.toggle('soft', !!soft); live.classList.add('on'); run();
    for (const c of KEYS) if (A[c].cur) bare(c, A[c].cur);
    if (!phone.matches) greet();
    setTimeout(() => { if (on) { dawn.classList.add('cover'); day.pause(); } }, soft ? 400 : 0);
  }
  // 방을 닫는 곳은 휴대폰처럼 가볍게 도는 곳뿐이다. 영상을 다 놓고 모두 처음 서 있던 모습으로 돌아간다. 구르다 만 솔리오나 몸짓을 바꾸던 친구를 남겨 두면 다시 열 때 깔아 둔 그림과 둘로 겹친다
  function shut() {
    on = asked = false; live.classList.remove('on'); dawn.classList.remove('cover'); if (seen && !held() && morning()) kick(day);
    for (const c of KEYS) {
      const a = A[c]; ++a.want; a.el.classList.remove('film');
      for (const o of [a.cur, a.next, a.out]) if (o) drop(o);
      a.cur = a.next = a.out = a.then = null;
    }
  }
  function wake() { if (!light() && up && !on && morning() && !held() && dressed && KEYS.every((c) => A[c].cur)) { tone('yuzu', A.yuzu.cur); open(true); next(1500); } }
  const greet = () => { dawn.querySelector('.hint').hidden = false; dawn.classList.add('alive'); };
  // 잠깐 끊긴 것이면 조금 뒤에 다시 받는다. 세 번 못 받으면 미리 받기만 그만둔다. 누르면 그때 또 받고, 이미 열린 방은 그대로 쓴다
  let tries = 0;
  const fail = (again) => { if (++tries < 3) setTimeout(() => { asked = false; again(); }, tries * 4000); else lost = true; };      // 기다리는 동안 창 크기가 바뀌어도 앞당겨 받지 않는다
  function fetchAll() { if (asked || lost || light() || held()) return; asked = true; Promise.all([dress(), films()]).then(wake, () => fail(fetchAll)); }
  const peek = () => load(file('solio_mask.webp')).then(() => { sure = true; if (morning()) greet(); }, () => { if (!sure) fail(peek); });
  function start() { if (up) return; up = true; lay(false); if (light() || held()) peek(); fetchAll(); next(2400); }

  /* 다가가기와 물러나기 */
  let shutT = 0, calls = 0;
  function look(c) {
    if (!morning()) return;
    const call = ++calls, keyed = HIT[c].matches(':focus-visible');      // 누른 단추는 곧 숨으므로 먼저 본다
    if (!dressed) { tell(c, ALL[c].say(count[c] || 1), 0, true); next(6200); }      // 처음 누르면 방 그림부터 받는다. 그동안에도 누른 친구가 곧바로 대답한다
    dress().then(() => {
      if (call !== calls) return;      // 그림을 받는 사이 화면을 벗어났거나 다른 친구를 눌렀다
      if (near && near !== c) show(near, ALL[near].base);      // 보던 친구는 제 할 일로 돌아간다
      near = c; dawn.classList.add('near');
      if (!on) { open(false); if (phone.matches) { const go1 = V; near = null; lay(false); near = c; void world.offsetWidth; V = go1; } }
      lay(true);
      for (const k of KEYS) { NAME[k].setAttribute('aria-pressed', k === c); }
      world.dataset.lift = c; dof.style.setProperty('--far', `url("${file(`near_${c}.webp`)}")`); dof.classList.add('on');
      show(c, 'joy', 1, () => { if (near === c) show(c, 'work'); });
      tell(c, ALL[c].say(count[c] || 1));
      if (keyed) NAME[c].focus({ preventScroll: true });
      run();
    }, () => { if (call === calls && !near) tell(c, ALL[c].say(count[c] || 1), 3400, true); });      // 못 받으면 대답만 하고, 다시 누를 때 또 받는다
  }
  function back(quick) {
    calls++; if (!near) { if (talk?.hit) tell(null); return; }
    const c = near, keyed = names.contains(document.activeElement); near = null;
    dawn.classList.remove('near'); dof.classList.remove('on'); tell(null); lay(!quick);
    if (keyed) (HIT[c].hidden ? KEYS.map((k) => HIT[k]).find((b) => !b.hidden) : HIT[c])?.focus({ preventScroll: true });
    // 가볍게 도는 곳은 구르거나 뛰던 솔리오가 제자리에 돌아온 뒤에 닫는다. PC는 닫지 않는다. 멈춤을 누른 채 닫으면 몸짓하다 선 친구들이 제자리로 튄다
    const end = () => { if (near || !on || !light()) return; if (away()) { A.solio.cur.loop = false; shutT = setTimeout(end, 60); } else shut(); };
    clearTimeout(shutT); shutT = setTimeout(end, quick || still.matches ? 0 : 720);
    show(c, ALL[c].base); run(); next(3600);
  }
  // 두 번 연달아 누르는 손님이 있다. 누르면 화면이 곧바로 움직여 두 번째는 빈 바닥이나 다른 친구를 누른 것이 되므로, 받은 누름에서 0.5초 안에 같은 자리를 다시 누른 것은 세지 않는다. 자판으로 누른 것은 detail이 0이다
  let spot = null;
  const twice = (e) => { const o = spot, p = e.detail ? [e.clientX, e.clientY, e.timeStamp] : null; if (o && p && p[2] - o[2] < 500 && Math.hypot(p[0] - o[0], p[1] - o[1]) < 24) return true; spot = p; return false; };
  // 다가간 친구의 단추는 숨어 있다. 그 친구가 앞에 서 있는 자리를 눌렀으면 뒤에 깔린 친구를 부른 것이 아니라, 몸의 다른 곳을 누른 것처럼 물러난다
  const over = (c, e) => {
    if (!near || !e.detail || FRONT.indexOf(near) < FRONT.indexOf(c)) return false;
    const r = hits.getBoundingClientRect(), [x0, y0, x1, y1] = ALL[near].hit, [l, t] = at(x0, y0), [d, b] = at(x1, y1), x = e.clientX - r.left, y = e.clientY - r.top;
    return x > l && x < d && y > t && y < b;
  };
  for (const c of KEYS) {
    HIT[c].addEventListener('click', (e) => { if (twice(e)) return; if (over(c, e)) back(); else look(c); }); NAME[c].addEventListener('click', () => look(c));
    HIT[c].addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && !near && morning()) tell(c); });
    HIT[c].addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !near) tell(null); });
  }
  far.addEventListener('click', () => back());
  dawn.addEventListener('click', (e) => { if (near && !e.target.closest('button,a') && !twice(e)) back(); });
  addEventListener('keydown', (e) => {
    if (!near) return;
    if (e.key === 'Escape') { e.preventDefault(); back(); }
    if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && names.contains(document.activeElement)) { const c = KEYS[(KEYS.indexOf(near) + (e.key === 'ArrowRight' ? 1 : 5)) % 6]; look(c); NAME[c].focus({ preventScroll: true }); }
  });

  /* 첫 화면의 흐름에 맞춘다: 밤 영상이 반쯤 지나면 받아 두고, 아침이 오면 연다 */
  if (morning()) start(); else night.addEventListener('timeupdate', () => { if (night.currentTime > 4) start(); });
  const rise = () => { came = true; hits.inert = false; start(); wake(); };
  night.addEventListener('ended', rise);
  day.addEventListener('playing', rise);
  new MutationObserver(() => { hits.inert = !morning(); if (morning()) { start(); fetchAll(); wake(); } run(); }).observe(dawn, { attributes: true, attributeFilter: ['class'] });
  hits.inert = !morning();
  new IntersectionObserver((es) => { const e = es.pop(); seen = e.isIntersecting; if (!seen) back(true); run(); }, { threshold: .15 }).observe(dawn);
  document.addEventListener('visibilitychange', run);
  let size = `${phone.matches}`;
  new ResizeObserver(() => {      // 태블릿을 돌리면 휴대폰과 PC 사이를 오간다. 움직일 친구도 그때 다시 고른다
    const kind = `${phone.matches}`, turned = kind !== size; size = kind; if (!up) return;
    if (turned && !near && phone.matches) shut();
    lay(false); fetchAll(); if (dressing) plate().catch(() => {}); if (turned) run();
  }).observe(dawn);
})();
