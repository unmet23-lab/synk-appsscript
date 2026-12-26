// 한 장을 그리는 데 걸리는 시간을 잰다. 로봇이 달리는 동안 그래픽 장치가 쓴 시간(ms)과 화면이 넘어간 간격을 함께 본다.
//   node qa/pace.mjs <폭x높이@곱기> <초> [주소 덧말] [그래픽 장치 LUID, 예 0,70000]
import { createRequire } from 'node:module';
const { open } = createRequire(import.meta.url)('./open.cjs'), [size = '390x844@2', sec = '14', query = 'bot=know&seed=1', luid = ''] = process.argv.slice(2);
await open({ size, query, live: true, gpu: luid ? [`--use-adapter-luid=${luid}`] : [] }, async (p) => {
  const r = await p.evaluate(async (sec) => {
    const r = window.rally, gl = r.view.gl, X = gl.getExtension('EXT_disjoint_timer_query_webgl2'), info = gl.getExtension('WEBGL_debug_renderer_info'), name = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '', gpu = [], cpu = [], gap = [], wait = [], draw = r.view.draw, by = {}; let last = 0;
    r.view.draw = (g, dt, o) => { const q = X && gl.createQuery(); if (q) gl.beginQuery(X.TIME_ELAPSED_EXT, q); const a = performance.now(), v = draw(g, dt, o); cpu.push(performance.now() - a); if (q) { gl.endQuery(X.TIME_ELAPSED_EXT); wait.push([q, g.lap.zones[g.lap.zone[Math.min(g.lap.length - 1, Math.floor(g.s))]].id]); } while (wait.length && gl.getQueryParameter(wait[0][0], gl.QUERY_RESULT_AVAILABLE)) { const [k, z] = wait.shift(), ms = gl.getQueryParameter(k, gl.QUERY_RESULT) / 1e6; gpu.push(ms); (by[z] ??= []).push(ms); gl.deleteQuery(k); } return v; };
    await new Promise((ok) => { const t0 = performance.now(), f = (t) => { if (last) gap.push(t - last); last = t; if (t - t0 > sec * 1000) ok(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
    const at = (a, q) => { const s = [...a].sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * q))].toFixed(2) : null; }; return { name, size: r.view.size, sharp: r.sharp, 장수: gap.length, '한 장 간격 가운데': at(gap, 0.5), '간격 95%': at(gap, 0.95), 그래픽: { 가운데: at(gpu, 0.5), '95%': at(gpu, 0.95) }, 셈: { 가운데: at(cpu, 0.5), '95%': at(cpu, 0.95) }, 구역: Object.fromEntries(Object.entries(by).map(([k, v]) => [k, at(v, 0.5)])), stat: r.stat };
  }, +sec); console.log(JSON.stringify(r, null, 1));
});
