// 아이폰: 노드가 할 일을 파일로 적으면 애플의 화면 시험 도구(fingers/Fingers.swift)가 사파리를 진짜 손가락처럼 누른다
import { writeFileSync, renameSync, existsSync, readFileSync, mkdirSync, openSync, readdirSync, copyFileSync, rmSync } from 'node:fs'; import { spawn, execFile } from 'node:child_process'; import { join } from 'node:path';
export async function makeHand({ out, base, brain }) {
  const share = process.env.SHARE || '/Users/Shared/pulse', udid = process.env.UDID, say = brain.say, rest = (ms) => new Promise((r) => setTimeout(r, ms)); mkdirSync(share, { recursive: true });
  for (const f of readdirSync(share)) if (/^(cmd|hello|done-)/.test(f)) rmSync(join(share, f));
  const sim = (args, ms = 60000) => new Promise((done) => execFile('xcrun', ['simctl', ...args], { timeout: ms }, (e, a, b) => done(e ? { bad: String(b || e.message).slice(0, 200) } : { text: a })));
  let id = 0, tester = null, top = 0, left = 0, again = 0;
  const read = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
  const ask = async (cmd, ms = 90000) => { const my = ++id, f = join(share, 'cmd.json'), done = join(share, `done-${my}.json`); writeFileSync(f + '.new', JSON.stringify({ id: my, ...cmd })); renameSync(f + '.new', f); let end = Date.now() + ms; while (Date.now() < end) { if (existsSync(done)) { const got = read(done); if (got?.nokeys) say('실패 자판이 서지 않아 못 적음'); if (got) return got; } if (tester && tester.exitCode !== null && again < 4) { again += 1; say(`손이 꺼져 다시 켬 ${again}번째 (${cmd.do})`); rmSync(join(share, 'hello.json'), { force: true }); await start(); end = Date.now() + ms; } await rest(30); } say(`손이 답하지 않음 ${cmd.do}`); return null; };
  const start = async () => { for (let i = 1; i <= 3; i++) { const log = openSync(join(out, `xctest-${again}-${i}.txt`), 'w'); tester = spawn('xcodebuild', ['test-without-building', '-xctestrun', process.env.XCTESTRUN, '-destination', `id=${udid}`, '-derivedDataPath', 'fingers/dd'], { stdio: ['ignore', log, log], env: { ...process.env, TEST_RUNNER_SHARE: share } }); const end = Date.now() + 240000; while (Date.now() < end) { if (existsSync(join(share, 'hello.json'))) return true; if (tester.exitCode !== null) break; await rest(500); } say(`손이 안 움직임 ${i}번째`); tester.kill('SIGKILL'); await rest(8000); } return false; };
  // 쪽의 자리와 화면의 자리를 맞춘다: 아는 자리를 눌러 쪽이 어디라고 하는지 본다
  const fit = async () => { for (let i = 0; i < 6; i++) { const x = 180 + i * 4, y = 320 + i * 6; await ask({ do: 'tap', x, y }); const s = await brain.until((v) => v.hitY !== undefined && Math.abs(v.hitX - x) < 80 && v.got > Date.now() - 900 && v, 7000); if (s) { left = x - s.hitX; top = y - s.hitY; say(`자리 맞춤 위로 ${top} 왼쪽 ${left}`); return true; } } say('실패 자리를 못 맞춤'); return false; };
  const open = async (path) => { const r = await sim(['openurl', udid, base + path]); if (r.bad) say('주소를 못 엶 ' + r.bad); };
  await open('/__ok'); if (!(await brain.until((s) => s.ok, 90000))) { say('쪽이 안 열려 다시 엶'); await open('/__ok'); await brain.until((s) => s.ok, 90000); }
  if (!(await start())) throw Error('화면 시험 도구가 안 켜짐'); say('손 준비됨 ' + JSON.stringify(read(join(share, 'hello.json')))); await rest(2500); await fit();
  const shot = async (name) => { const r = await sim(['io', udid, 'screenshot', '--type=png', join(out, name + '.png')], 40000); if (r.bad) say('그림을 못 찍음 ' + name + ' ' + r.bad); };
  const down = () => brain.down(), near = async (x, y, from) => { const d = await brain.until(() => { const v = down(); return v && v.got > from && v; }, 2500); if (!d) return; const dx = x - d.x, dy = y - d.y; if (Math.abs(dx) > 3 || Math.abs(dy) > 3) { say(`손끝이 어긋남 ${dx},${dy}`); if (Math.abs(dy) < 140 && Math.abs(dx) < 140) { top += dy; left += dx; } } };
  const hand = {
    go: async (path) => { const from = Date.now(); brain.push({ go: path }); if (!(await brain.until((s) => s.got > from + 200 && s.up < 9000 && s.wall - s.up > from - 300, 15000))) { say('쪽 안에서 못 옮겨 주소로 엶'); await open(path); } },
    tap: async (x, y) => { const from = Date.now(); await ask({ do: 'tap', x: x + left, y: y + top }); await near(x, y, from); },
    press: async (x, y, sec) => { const from = Date.now(); await ask({ do: 'press', x: x + left, y: y + top, hold: sec }); await near(x, y, from); },
    drag: async (x1, y1, x2, y2, { slow = false } = {}) => { await ask({ do: 'drag', x1: x1 + left, y1: y1 + top, x2: x2 + left, y2: y2 + top, speed: slow ? 260 : 700, stay: slow ? 0.3 : 0.02 }); },
    shot, type: (text) => ask({ do: 'type', text }), away: (sec) => ask({ do: 'away', sec }, (sec + 60) * 1000), pick: (labels, wait = 6) => ask({ do: 'pick', labels, wait }, (wait + 60) * 1000), tree: () => ask({ do: 'tree' }, 120000),
    rec: async (name) => { const p = spawn('xcrun', ['simctl', 'io', udid, 'recordVideo', '--codec', 'h264', '--force', join(out, name + '.mp4')], { stdio: 'ignore' }); await rest(1200); return async () => { p.kill('SIGINT'); await Promise.race([new Promise((r) => p.once('exit', r)), rest(15000)]); }; },
    // 저장을 누르면 뜨는 아이폰의 공유 창에서 손님이 고르는 그대로 「비디오 저장」을 누르고, 처음 한 번 묻는 허락에 답한다
    keep: async () => {
      const got = await hand.pick(['비디오 저장', '동영상 저장', 'Save Video', '이미지 저장', '3개의 항목 저장'], 14); await rest(1800); await shot('d2b-after-pick');
      if (got?.picked) { say(`공유 창에서 「${got.picked}」을 누름`); const allow = await hand.pick(['허용', '추가 허용', '사진 추가 허용', 'Allow', '확인', 'OK'], 7); say('사진 허락 ' + (allow?.picked || '묻지 않음')); return 'saved'; }
      say('저장 항목이 안 보임 ' + JSON.stringify(got?.names || []).slice(0, 700)); await hand.tree(); const shut = await hand.pick(['닫기', 'Close', '취소', 'Cancel'], 6); say('닫음 ' + (shut?.picked || '못 닫음')); return shut?.picked ? 'closed' : 'stuck';
    },
    turn: async (way) => { await ask({ do: 'turn', way }); await rest(2500); }, refit: async (path) => { brain.push({ go: '/__ok' }); await brain.until((s) => s.ok, 15000); await rest(1500); await fit(); if (path) await hand.go(path); },
    end: async () => { await ask({ do: 'stop' }, 15000); await rest(4000); if (tester && tester.exitCode === null) tester.kill('SIGTERM'); for (const f of readdirSync(share)) if (/^tree/.test(f)) copyFileSync(join(share, f), join(out, f)); },
  };
  return hand;
}
