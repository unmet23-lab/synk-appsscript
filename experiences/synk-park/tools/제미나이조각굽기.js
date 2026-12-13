#!/usr/bin/env node
// 제미나이 조각 굽기 — 고해상도굽기.py 「조각」이 쓴 조각(그림 + 지시문)을 Gemini 웹 나노바나나 3로 한 장씩 다시 그려 「받음/」에 받는다(2026-12-13).
//
//   node experiences/synk-park/tools/제미나이조각굽기.js <작업 폴더> [조각 id…] --이름 <차례 이름> [--분 17] [--최대 6] [--다시]
//
// 먼저 공용 차례에서 줄을 잡는다: python 차례.py gemini 기다리기 <이름> "<할 일>" --줄 f  (yuhobuilds가 나노바나나 3 — 현장 노트 gemini_사진 12-09)
// 한 차례는 그림 6장 또는 20분까지라(차례 안내) --최대 · --분으로 새 조각을 그만 시작한다. 끝나면 이 도구는 줄을 놓지 않는다 — 부른 쪽이 「내려놓기」.
// 조각마다: 「살아있음」 → 올리기 잠금(tools/아르곤웹.js 올리기잠금, 보내기 누르기 직전에 페이지 스크립트가 푼다) → ego 페이지 스크립트(제미나이조각굽기.mjs).
// sorry면 모든 줄을 끄고 멈춘다(차례 「끄기 모두」). 한도면 그 줄을 쉬게 적고 멈춘다. 그 밖의 실패는 다음 조각으로 넘어가고 끝에 모아 알린다.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const 뿌리 = path.resolve(__dirname, '../../..');
const 아르곤 = require(path.join(뿌리, 'tools', '아르곤웹.js'));
const 차례경로 = process.env.SYNK_CHARYE_PY || path.join(os.homedir(), 'Documents', 'synk-vendor', '_공용차례', '차례.py');
const 페이지 = path.join(__dirname, '제미나이조각굽기.mjs');
const 시각 = () => new Date().toTimeString().slice(0, 8);

function 인자() {
  const a = process.argv.slice(2);
  const 값 = (k, d) => { const i = a.indexOf(k); if (i < 0) return d; const v = a[i + 1]; a.splice(i, 2); return v; };
  const 깃 = (k) => { const i = a.indexOf(k); if (i < 0) return false; a.splice(i, 1); return true; };
  const o = { 이름: 값('--이름', ''), 분: Number(값('--분', '17')), 최대: Number(값('--최대', '6')), 다시: 깃('--다시'), 받기만: 깃('--받기만') };
  [o.작업, ...o.조각들] = a;
  if (!o.작업 || !o.이름) {
    console.error('쓰는 법: node 제미나이조각굽기.js <작업 폴더> [조각 id…] --이름 <차례 이름> [--분 17] [--최대 6] [--다시] [--받기만]');
    process.exit(2);
  }
  return o;
}

function 차례(...args) {
  const r = spawnSync('python', ['-X', 'utf8', 차례경로, 'gemini', ...args], { encoding: 'utf8', windowsHide: true });
  return `${r.stdout || ''}${r.stderr || ''}`.trim();
}

// 「계정 <이름>」 출력의 끝 줄 「gemini-f yuhobuilds https://gemini.google.com/u/1/」
function 줄정보(이름) {
  const 글 = 차례('계정', 이름);
  const m = 글.split(/\r?\n/).map((l) => l.trim()).reverse().map((l) => l.match(/^gemini-([a-z])\s+(\S+)\s+https:\/\/gemini\.google\.com\/u\/(\d+)\//)).find(Boolean);
  if (!m) { console.error(`줄을 쥐고 있지 않다 — 먼저 「기다리기 ${이름} … --줄 f」\n${글.slice(-300)}`); process.exit(3); }
  return { 줄: m[1], 계정: m[2], u: m[3] };
}

function 페이지돌리기(job, 상한ms) {
  return new Promise((resolve) => {
    const 글 = `globalThis.JOB = ${JSON.stringify(job)};\n${아르곤.판단머리()}\n${fs.readFileSync(페이지, 'utf8')}`;
    const child = spawn('ego-browser nodejs', { shell: true, windowsHide: true });
    let 끝 = null, 남은 = '';
    const 줄읽기 = (덩이) => {
      남은 += 덩이.toString('utf8');
      const 줄들 = 남은.split(/\r?\n/);
      남은 = 줄들.pop();
      for (const l of 줄들) {
        if (!l.trim()) continue;
        let o = null;
        try { o = JSON.parse(l); } catch {}
        if (o && (o.step === 'done' || o.step === 'fail')) 끝 = o;
        console.log(`  ${l.slice(0, 300)}`);
      }
    };
    // ego nodejs는 페이지 스크립트의 console.log를 stderr로 내보낼 때가 있다(12-13 실측) — 두 갈래 모두 같은 줄 읽기로 본다
    let 남은2 = '';
    child.stdout.on('data', 줄읽기);
    child.stderr.on('data', (d) => {
      남은2 += d.toString('utf8');
      const 줄들 = 남은2.split(/\r?\n/); 남은2 = 줄들.pop();
      for (const l of 줄들) 줄읽기(`${l}\n`);
    });
    const 감시 = setTimeout(() => { console.log(`  ${시각()} ${Math.round(상한ms / 60000)}분이 넘어 실행기를 끈다`); spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true }); }, 상한ms);
    child.on('close', (code) => { clearTimeout(감시); if (남은.trim()) 줄읽기('\n'); resolve(끝 || { step: 'fail', kind: '예외', why: `실행기가 끝 줄 없이 닫힘(종료 ${code})` }); });
    child.stdin.end(글);
  });
}

async function main() {
  const o = 인자();
  const 작업 = path.resolve(o.작업);
  const 계획 = JSON.parse(fs.readFileSync(path.join(작업, '계획.json'), 'utf8'));
  const 받음폴더 = path.join(작업, '받음');
  const 기록폴더 = path.join(작업, '_기록');
  fs.mkdirSync(받음폴더, { recursive: true });
  fs.mkdirSync(기록폴더, { recursive: true });
  const 받았나 = (id) => fs.readdirSync(받음폴더).some((f) => new RegExp(`^${id}\\.(png|jpg|webp)$`).test(f));
  let 할것 = (o.조각들.length ? o.조각들 : 계획.조각.map((c) => c.id)).filter((id) => o.다시 || !받았나(id));
  const 줄 = 줄정보(o.이름);
  console.log(`${시각()} gemini-${줄.줄} · /u/${줄.u} · 조각 ${할것.join(' ')}`);
  const 시작 = Date.now();
  const 결과 = [];
  for (const id of 할것) {
    if (결과.filter((r) => r.누름).length >= o.최대) { console.log(`${시각()} 이번 차례 ${o.최대}장을 채웠다 — 남은 조각은 다음 차례에`); break; }
    if (Date.now() - 시작 > o.분 * 60000) { console.log(`${시각()} ${o.분}분이 지나 새 조각을 그만 시작한다`); break; }
    const 조각 = 계획.조각.find((c) => c.id === id);
    if (!조각) { console.log(`${id}: 계획에 없는 조각`); continue; }
    차례('살아있음', o.이름);
    // 받기만: 이미 구운 대화(받음/<id>.conv.txt)에서 원본만 받는다 — 올리기가 없으니 잠금도 없다
    const 대화파일 = path.join(받음폴더, `${id}.conv.txt`);
    const 대화 = o.받기만 && fs.existsSync(대화파일) ? fs.readFileSync(대화파일, 'utf8').trim() : '';
    if (o.받기만 && !대화) { console.log(`${id}: 받을 대화가 없다`); continue; }
    const 잠금 = 대화 ? null : await 아르곤.올리기잠금(o.이름, 8 * 60_000, { 할일: `VR 공원 조각 ${id} 올리기` });
    const job = {
      id,
      파일: path.join(작업, '조각', `${id}.jpg`).replace(/\\/g, '/'),
      지시문: fs.readFileSync(path.join(작업, '조각', `${id}.txt`), 'utf8').trim(),
      비율: 조각.비율,
      출력: path.join(받음폴더, id).replace(/\\/g, '/'),
      u: 줄.u, 계정: 줄.계정,
      공간: `synk-vrpark-gemini-${줄.줄}`, 프로필: 'Profile 7',
      up: 잠금 ? { lock: 잠금.폴더.replace(/\\/g, '/'), key: 잠금.열쇠 } : null,
      기록폴더: 기록폴더.replace(/\\/g, '/'),
      ...(대화 ? { 대화 } : {}),
    };
    console.log(`${시각()} ${id} 시작(${조각.비율}, 지시문 ${job.지시문.length}자)`);
    const r = await 페이지돌리기(job, 12 * 60_000);
    if (잠금) 아르곤.잠금풀기(잠금.폴더, 잠금.열쇠); // 페이지가 이미 풀었으면 아무 일도 안 한다
    const 누름 = r.step === 'done' || r.누름 === true || ['한도', '오류답', '그림없음', '받기'].includes(r.kind);
    결과.push({ id, ...r, 누름 });
    fs.appendFileSync(path.join(기록폴더, '굽기기록.jsonl'), JSON.stringify({ 때: new Date().toISOString(), id, ...r }) + '\n');
    if (r.kind === 'sorry') {
      console.log(차례('끄기', '모두', `${new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(5, 16)} sorry · ${o.이름}`));
      console.log('sorry 화면 — 모든 줄을 껐다. 유호님께 넘긴다');
      process.exitCode = 4;
      break;
    }
    if (r.kind === '한도') { 아르곤.줄쉬게(`gemini-${줄.줄}`, '한도', r.why || '', o.이름); console.log('한도 — 이 줄을 쉬게 적고 멈춘다'); process.exitCode = 5; break; }
    if (r.kind === '권한창' || r.kind === '계정') { console.log(`${r.kind} — 멈춘다`); process.exitCode = 6; break; }
  }
  const 남음 = (o.조각들.length ? o.조각들 : 계획.조각.map((c) => c.id)).filter((id) => !받았나(id));
  console.log(JSON.stringify({ 받음: 결과.filter((r) => r.step === 'done').map((r) => r.id), 실패: 결과.filter((r) => r.step !== 'done').map((r) => `${r.id}:${r.kind}`), 남음 }));
}

main().catch((e) => { console.error(e); process.exit(1); });
