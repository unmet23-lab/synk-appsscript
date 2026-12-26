// 숨을 따라가는 사람의 손. 권하는 글을 읽고 1.6초 뒤에 제 숨으로 두 번 오가고, 그다음에는 물이 돌아서는 소리를 듣고 조금 뒤에 따라간다. '놀다'는 먼저 6초 동안 그릇의 물을 찰랑이며 논다
// 화면 안에서 짓도록 글로 둔다: new Function('return ' + 글)()(__물, '따라옴' | '먼저' | '듣기만' | '놀다')이 60분의 1초마다 부를 함수를 돌려준다
module.exports = `(w, how = '따라옴') => {
  const h = { t: 0, dir: 0, p: 0, from: 0, to: 0, at: 0, took: 1, turn: 1.6, seen: -1, due: 1e9 }, A = 0.17;
  return () => {
    if (how === '듣기만') return [0.003 * Math.sin((h.t += 1 / 60) * 1.7), 0.003 * Math.sin(h.t * 2.1)];
    const b = w.breath; let dir = 0, took = 1;
    if (!b) return [0, 0];
    h.t += 1 / 60;
    if (how === '놀다' && h.t < 6) { h.turn = 6.4; return [0, -A * (0.5 - 0.5 * Math.cos(Math.PI * h.t / 0.75))]; }
    if (b.step === 'wait' || b.step === 'read') { if (h.t > h.turn) { dir = h.dir > 0 ? -1 : 1; took = dir > 0 ? 2.0 : 2.5; h.turn = h.t + (dir > 0 ? 2.1 : 2.7); } }
    else if (b.step === 'lead') {
      const key = b.n * 2 + (b.rising ? 0 : 1); if (key !== h.seen) { h.seen = key; h.due = h.t + 0.45; }
      if (how === '먼저' && b.k > 0.8) dir = b.rising ? -1 : 1; else if (h.t > h.due) { h.due = 1e9; dir = b.rising ? 1 : -1; }
      took = Math.max(1.2, b.len * 0.8);
    } else dir = -1;
    if (dir && dir !== h.dir) Object.assign(h, { from: h.p, to: dir > 0 ? A : 0, at: h.t, took, dir });
    const k = Math.min(1, (h.t - h.at) / h.took); h.p = h.from + (h.to - h.from) * (0.5 - 0.5 * Math.cos(Math.PI * k));
    return [0.004 * Math.sin(h.t * 1.3), -h.p + 0.003 * Math.sin(h.t * 2.1)];
  };
}`;
