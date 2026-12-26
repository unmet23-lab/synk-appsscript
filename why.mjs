// 가상 아이폰에서 경주를 여러 꼴로 열어, 무엇이 사파리의 그림 장치를 죽이는지 가린다. 쓰는 법은 README.md
//   MODE=ios  깃허브의 맥: UDID의 사파리와, 견줄 맥의 사파리   MODE=dry  이 PC의 크롬으로 대본만 맞춰 본다
//   TRY="이름:주소 …"  STAY=<첫 그림 뒤에 머무는 초>
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { serve } from './serve.mjs';

const { MODE = 'dry', OUT = 'out', UDID = '', SITE = 'site' } = process.env, PORT = Number(process.env.PORT || 8123), STAY = Number(process.env.STAY || (MODE === 'dry' ? 2 : 14)), HOST = `http://127.0.0.1:${PORT}`, START = Date.now(), LIMIT = Number(process.env.LIMIT_MIN || 24) * 60000;
fs.mkdirSync(OUT, { recursive: true }); const nap = (ms) => new Promise((ok) => setTimeout(ok, ms)), log = (...a) => { const l = `${((Date.now() - START) / 1000).toFixed(0).padStart(4)}초 ${a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}`; console.log(l); fs.appendFileSync(path.join(OUT, 'why.txt'), `${l}\n`); };
const L = 'skin=level&deck=level-u13&lang=ko&bot=know&mute', H = 'deck=hangul-w8&lang=mn&bot=know&mute';
const LIST = { mac: `${L}`, macfelt: `${H}`, level: L, felt: H, trace: `${L}&off=trace`, still: `${L}&manual`, draw: `${L}&off=draw`, aa: `${L}&off=aa`, a2c: `${L}&off=a2c`, mip: `${L}&off=mip`, refl: `${L}&off=refl`, srgb: `${L}&off=srgb`, rest: `${L}&off=rest`, inst: `${L}&off=inst`, aniso: `${L}&off=aniso`, fence: `${L}&off=fence`, dpr: `${L}&off=dpr`, light: `${L}&off=aa,a2c,mip,dpr`, again: L };
const WANT = (process.env.TRY || Object.keys(LIST).join(' ')).split(/\s+/).filter(Boolean), last = {}, seen = {};
const site = await serve({ site: SITE, port: PORT, onState(s) { last[s.tag] = { ...s, heard: Date.now() }; (seen[s.tag] ??= []).push(s); if (s.why) fs.appendFileSync(path.join(OUT, 'page.jsonl'), `${JSON.stringify(s)}\n`); } });
const run = (c, a, ms = 60000) => { try { return execFileSync(c, a, { encoding: 'utf8', timeout: ms, stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch (e) { return `!${String(e.stderr || e.message).trim().slice(0, 160)}`; } };
const DIRS = [`${process.env.HOME}/Library/Logs/DiagnosticReports`, '/Library/Logs/DiagnosticReports'], falls = () => (MODE === 'dry' ? [] : DIRS.flatMap((d) => { try { return fs.readdirSync(d).filter((f) => /WebKit|Safari|Metal|GPU/i.test(f)).map((f) => path.join(d, f)); } catch { return []; } })), hosts = () => (MODE === 'dry' ? '' : run('pgrep', ['-f', 'SimMetalHost']).split('\n').join(','));
let browser = null, tab = null; if (MODE === 'dry') { const { createRequire } = await import('node:module'), { chromium } = createRequire(process.env.PLAYWRIGHT_FROM)('playwright'), home = `C:\\Users\\${process.env.USERNAME}`; browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'], env: { ...process.env, USERPROFILE: home, LOCALAPPDATA: `${home}\\AppData\\Local`, APPDATA: `${home}\\AppData\\Roaming` } }); }
const open = async (name, url) => { if (MODE === 'dry') { tab = await browser.newPage({ viewport: { width: 375, height: 547 }, deviceScaleFactor: 2 }); await tab.goto(url); } else if (/^mac/.test(name)) run('open', ['-a', 'Safari', url]); else for (let i = 0; i < 4 && /^!/.test(run('xcrun', ['simctl', 'openurl', UDID, url], 90000)); i++) await nap(8000); };
const shut = async (name) => { if (MODE === 'dry') await tab.close(); else if (/^mac/.test(name)) { run('pkill', ['-x', 'Safari']); await nap(2000); } else { run('xcrun', ['simctl', 'terminate', UDID, 'com.apple.mobilesafari']); await nap(3500); } };
const shot = async (name) => { const f = path.join(OUT, `${name}.png`); if (MODE === 'dry') await tab.screenshot({ path: f }); else if (/^mac/.test(name)) run('screencapture', ['-x', f]); else run('xcrun', ['simctl', 'io', UDID, 'screenshot', f]); };

for (const name of WANT) {
  if (Date.now() - START > LIMIT) { log('때가 다 되어 멈춤', name); break; } const url = `${HOST}/synk-rally/?${LIST[name]}&tag=${name}`, before = new Set(falls()), host = hosts(), t = Date.now(); await open(name, url);
  const now = () => last[name], stood = () => now()?.stat && now().frames > 1; let first = 0; while (Date.now() - t < (name === 'trace' ? 150000 : 75000)) { await nap(400); if (now()?.lost) break; if (!first && stood()) first = Date.now(); if (first && Date.now() - first > STAY * 1000) break; }
  await nap(1500); await shot(name); const s = now(), mine = seen[name] ?? [], f0 = mine.find((q) => q.stat), rate = f0 && s.at > f0.at ? ((s.frames - f0.frames) / (s.at - f0.at)) * 1000 : 0, fresh = falls().filter((f) => !before.has(f));
  log(!s ? '안 열림' : s.lost ? '잃음  ' : !s.stat ? '못 섬  ' : '멀쩡  ', name, { 첫그림ms: f0?.at ?? null, 초당: +rate.toFixed(1), 잃음: s?.lost, 되찾음: s?.back, 자리: s?.s, 곱기: s?.sharp, 판: s?.board?.[0], 창: s?.win, 그림: s?.stat, 말없음ms: s ? Date.now() - s.heard : null, 새쪽: mine.filter((q) => q.why === '쪽이 열림').length, 맥장치: host === hosts() ? '그대로' : `${host} → ${hosts()}`, 죽은기록: fresh.map((x) => path.basename(x)), 장치: s?.card }); if (s?.err?.length) log('   오류', s.err); if (s?.last?.length && s.lost) log('   마지막 일', s.last);
  await shut(name);
}
log('없는 파일', [...site.missing].join(' ') || '없음'); if (MODE !== 'dry') for (const f of falls()) try { fs.copyFileSync(f, path.join(OUT, path.basename(f))); } catch { /* 못 읽는 기록 */ } await browser?.close(); site.close(); process.exit(0);
