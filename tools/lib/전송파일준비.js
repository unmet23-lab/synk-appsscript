'use strict';
/**
 * 보내는 파일 크기 검사 · 자동 압축 · 분할(2026-12-06, 회고 장부 「기획이 장으로 올릴 것」 20행).
 *
 * 유호님께 파일을 보내는 길(텔레그램, 대화 첨부)에서 받는 쪽이 열 수 있는 크기를 넘으면 줄이거나 나눠 보낸다
 * (11-23 큰 듣기 판 한 덩어리가 열리지 않아 나눠 다시 보낸 일).
 *
 *   전송파일검사(filePath, { 매체, 최대바이트 })  → { ok, 초과, 원본크기, 한도, 갈래, 권장 }   (변환하지 않는다)
 *   전송파일준비(filePath, { 매체 = 'telegram', 최대바이트, 출력폴더, 압축허용, 분할허용, ffmpeg, ffprobe })
 *     → { ok: true, 상태: '그대로' | '압축' | '분할', 원본크기, 한도, 파일들: [{ 경로, 크기, 부분, 전체 }], 임시폴더? }
 *     → { ok: false, 상태: '초과', 원본크기, 한도, 이유 }   (줄일 수 없거나 ffmpeg가 없으면 거짓 통과하지 않는다)
 *   준비정리(결과)  — 출력폴더를 주지 않아 os.tmpdir() 아래에 만든 임시폴더를 지운다.
 *
 * 원본 파일은 절대 고치지 않는다. 결과 파일은 출력폴더(없으면 os.tmpdir()의 새 폴더)에만 만들고,
 * 끝에 모든 조각의 크기를 fs.statSync로 다시 재어 한도 이하일 때만 ok를 돌려준다.
 * 시험: node --test tests/전송파일준비.test.js
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const MiB = 1024 * 1024;
const 갈래표 = {
  오디오: ['.wav', '.flac', '.mp3', '.m4a', '.ogg'],
  영상: ['.mp4', '.mov'],
  이미지: ['.png', '.jpg', '.jpeg', '.webp'],
  텍스트: ['.txt', '.md', '.json', '.csv', '.log', '.html'],
};
const 한도표 = {
  telegram: {
    기본: 50 * MiB,
    '.png': 10 * MiB, '.jpg': 10 * MiB, '.jpeg': 10 * MiB, '.webp': 10 * MiB,
    '.mp4': 50 * MiB, '.mov': 50 * MiB,
    '.mp3': 50 * MiB, '.m4a': 50 * MiB, '.ogg': 50 * MiB, '.wav': 50 * MiB, '.flac': 50 * MiB,
    '.pdf': 50 * MiB, '.txt': 50 * MiB, '.md': 50 * MiB, '.html': 50 * MiB, '.json': 50 * MiB,
  },
  chat: { 기본: 20 * MiB },
};
const 조각비율 = 0.85;          // 한 조각의 목표 크기 = 한도의 85%
const 오디오비트 = ['192k', '128k', '96k'];
const 이미지긴변 = [2560, 1920, 1280, 960, 640];
const 이미지품질 = [3, 6, 10];   // mjpeg qscale(작을수록 좋음)
const ffmpeg한도ms = 15 * 60_000;

const 갈래 = (ext) => Object.keys(갈래표).find((k) => 갈래표[k].includes(ext)) || '그외';

function 한도구하기(filePath, { 매체 = 'telegram', 최대바이트 } = {}) {
  if (최대바이트 !== undefined && 최대바이트 !== null) {
    const n = Math.floor(Number(최대바이트));
    if (!Number.isFinite(n) || n <= 0) throw new Error(`최대바이트가 올바르지 않다: ${최대바이트}`);
    return n;
  }
  const 표 = 한도표[매체];
  if (!표) throw new Error(`모르는 매체: ${매체} (telegram | chat)`);
  return 표[path.extname(filePath).toLowerCase()] ?? 표.기본;
}

const 권장표 = { 오디오: '압축(mp3) 뒤에도 크면 분할', 영상: '재인코딩 압축 뒤에도 크면 분할', 이미지: '해상도 축소 · jpg 압축', 텍스트: '줄 경계 분할', 그외: '자동으로 줄일 수 없음 — 직접 나누거나 다른 길로 보낸다' };

function 전송파일검사(filePath, 옵션 = {}) {
  const 한도 = 한도구하기(filePath, 옵션);
  const 원본크기 = fs.statSync(filePath).size;
  const g = 갈래(path.extname(filePath).toLowerCase());
  const 초과 = 원본크기 > 한도;
  return { ok: !초과, 초과, 원본크기, 한도, 갈래: g, 권장: 초과 ? 권장표[g] : '그대로' };
}

/** ffmpeg · ffprobe 한 번 → { ok, 없음, stdout, 이유 } (던지지 않는다) */
function 돌리기(exe, args) {
  const r = spawnSync(exe, args, { encoding: 'utf8', windowsHide: true, timeout: ffmpeg한도ms, maxBuffer: 16 * MiB });
  if (r.error) return { ok: false, 없음: r.error.code === 'ENOENT', 이유: r.error.code === 'ENOENT' ? `${exe}가 설치되어 있지 않다` : String(r.error.message || r.error).slice(0, 300) };
  if (r.status !== 0) return { ok: false, 이유: `${path.basename(exe)} 종료 ${r.status}: ${String(r.stderr || '').trim().split('\n').slice(-3).join(' ').slice(0, 300)}` };
  return { ok: true, stdout: r.stdout || '' };
}
const ff = (exe, args) => 돌리기(exe, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args]);

function 길이재기(ffprobe, 파일) {
  const r = 돌리기(ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', 파일]);
  if (!r.ok) return { ok: false, 없음: r.없음, 이유: r.이유 };
  const 초 = Number.parseFloat(String(r.stdout).trim());
  if (!Number.isFinite(초) || 초 <= 0) return { ok: false, 이유: 'ffprobe가 길이를 재지 못했다' };
  return { ok: true, 초 };
}

const 크기 = (p) => fs.statSync(p).size;
const 조각들 = (폴더, 앞) => fs.readdirSync(폴더).filter((f) => f.startsWith(`${앞}_part`)).sort().map((f) => path.join(폴더, f));
const 지우기 = (목록) => { for (const p of 목록) fs.rmSync(p, { force: true }); };

// ── 텍스트: 줄 경계(0x0A 뒤), 줄 하나가 한도를 넘으면 UTF-8 문자 경계에서 자른다 ──
function 텍스트나누기(버퍼, 한도) {
  const 끝들 = [];   // 각 조각의 끝(제외) 위치
  let 시작 = 0;
  while (시작 < 버퍼.length) {
    if (버퍼.length - 시작 <= 한도) { 끝들.push(버퍼.length); break; }
    const 창끝 = 시작 + 한도;   // [시작, 창끝) 안에서 마지막 줄바꿈 뒤로 자른다
    const nl = 버퍼.lastIndexOf(0x0a, 창끝 - 1);
    let 끝;
    if (nl >= 시작) 끝 = nl + 1;
    else {
      끝 = 창끝;   // 줄 하나가 한도보다 길다 — 이어지는 바이트(10xxxxxx) 앞에서 자르지 않는다
      while (끝 > 시작 && (버퍼[끝] & 0xc0) === 0x80) 끝--;
      if (끝 === 시작) 끝 = 창끝;   // 한도가 한 문자보다 작은 극단 입력 — 바이트로 자른다
    }
    끝들.push(끝);
    시작 = 끝;
  }
  let a = 0;
  return 끝들.map((b) => { const s = 버퍼.subarray(a, b); a = b; return s; });
}

// ── 오디오 ──
function 오디오(ctx) {
  const { 원본, 폴더, 앞, 한도, o } = ctx;
  const ext = path.extname(원본).toLowerCase();
  let 바탕 = 원본;   // 분할에 쓸 가장 작은 mp3(없으면 원본)
  let 마지막이유 = '';
  if (o.압축허용) {
    for (const b of 오디오비트) {
      const 출력 = path.join(폴더, `${앞}_small.mp3`);
      const r = ff(o.ffmpeg, ['-i', 원본, '-vn', '-map', '0:a:0', '-c:a', 'libmp3lame', '-b:a', b, 출력]);
      if (!r.ok) { if (r.없음) return { 실패: r.이유 }; 마지막이유 = r.이유; break; }
      if (크기(출력) <= 한도) return { 상태: '압축', 파일들: [출력] };
      바탕 = 출력;
    }
  }
  if (!o.분할허용) return { 실패: `압축해도 한도를 넘는다${마지막이유 ? `(${마지막이유})` : ''}` };
  const 길이 = 길이재기(o.ffprobe, 바탕);
  if (!길이.ok) return { 실패: 길이.이유 };
  const 복사 = path.extname(바탕).toLowerCase() === '.mp3';
  let 몫 = 조각비율;
  for (let 회 = 0; 회 < 4; 회++, 몫 *= 0.7) {
    지우기(조각들(폴더, 앞));
    const 초 = Math.max(0.5, (길이.초 * 한도 * 몫) / 크기(바탕));
    const r = ff(o.ffmpeg, ['-i', 바탕, '-vn', '-map', '0:a:0', ...(복사 ? ['-c', 'copy'] : ['-c:a', 'libmp3lame', '-b:a', '96k']),
      '-f', 'segment', '-segment_time', 초.toFixed(3), '-segment_start_number', '1', '-reset_timestamps', '1', path.join(폴더, `${앞}_part%02d.mp3`)]);
    if (!r.ok) return { 실패: r.이유 };
    const 목록 = 조각들(폴더, 앞);
    if (목록.length && 목록.every((p) => 크기(p) <= 한도)) return { 상태: '분할', 파일들: 목록 };
  }
  return { 실패: `${ext} 분할 조각이 한도를 넘는다` };
}

// ── 영상 ──
function 영상(ctx) {
  const { 원본, 폴더, 앞, 한도, o } = ctx;
  const 길이 = 길이재기(o.ffprobe, 원본);
  if (!길이.ok) return { 실패: 길이.이유 };
  const 소리kbps = 96;
  if (o.압축허용) {
    const 전체kbps = (한도 * 조각비율 * 8) / 1000 / 길이.초;
    const 화면kbps = Math.floor(전체kbps - 소리kbps);
    if (화면kbps >= 150) {
      const 출력 = path.join(폴더, `${앞}_small.mp4`);
      const r = ff(o.ffmpeg, ['-i', 원본, '-map', '0:v:0', '-map', '0:a:0?', '-c:v', 'libx264', '-preset', 'veryfast', '-b:v', `${화면kbps}k`, '-maxrate', `${화면kbps}k`,
        '-bufsize', `${화면kbps * 2}k`, '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', `${소리kbps}k`, '-movflags', '+faststart', 출력]);
      if (!r.ok) { if (r.없음) return { 실패: r.이유 }; }
      else if (크기(출력) <= 한도) return { 상태: '압축', 파일들: [출력] };
      fs.rmSync(출력, { force: true });
    }
  }
  if (!o.분할허용) return { 실패: '압축해도 한도를 넘는다' };
  // 1) 다시 굽지 않고 키프레임에서 나눈다(두 번) → 2) 키프레임을 강제하고 목표 비트레이트를 낮춰 가며 다시 굽는다(세 번)
  const 기본초 = (길이.초 * 한도 * 조각비율) / 크기(원본);
  const 굽기몫 = [0.6, 0.45, 0.3];
  for (let 회 = 0; 회 < 2 + 굽기몫.length; 회++) {
    지우기(조각들(폴더, 앞));
    const 굽기 = 회 >= 2;
    const 초 = 굽기 ? Math.max(2, 기본초) : Math.max(1, 기본초 * (회 === 0 ? 1 : 0.6));
    const 화면kbps = Math.max(100, Math.floor(((한도 * 8) / 1000 / 초) * (굽기몫[회 - 2] ?? 1) - 소리kbps));
    const r = ff(o.ffmpeg, ['-i', 원본, '-map', '0:v:0', '-map', '0:a:0?',
      ...(굽기 ? ['-c:v', 'libx264', '-preset', 'veryfast', '-b:v', `${화면kbps}k`, '-maxrate', `${화면kbps}k`, '-bufsize', `${화면kbps}k`, '-pix_fmt', 'yuv420p',
        '-force_key_frames', `expr:gte(t,n_forced*${초.toFixed(3)})`, '-c:a', 'aac', '-b:a', `${소리kbps}k`] : ['-c', 'copy']),
      '-f', 'segment', '-segment_time', 초.toFixed(3), '-segment_start_number', '1', '-reset_timestamps', '1', path.join(폴더, `${앞}_part%02d.mp4`)]);
    if (!r.ok) { if (r.없음 || 굽기) return { 실패: r.이유 }; continue; }
    const 목록 = 조각들(폴더, 앞);
    if (목록.length && 목록.every((p) => 크기(p) <= 한도)) return { 상태: '분할', 파일들: 목록 };
  }
  return { 실패: '영상 분할 조각이 한도를 넘는다' };
}

// ── 이미지 ──
function 이미지(ctx) {
  const { 원본, 폴더, 앞, 한도, o } = ctx;
  if (!o.압축허용) return { 실패: '이미지는 나눌 수 없고 압축이 꺼져 있다' };
  const 출력 = path.join(폴더, `${앞}_small.jpg`);
  for (const 변 of 이미지긴변) {
    for (const q of 이미지품질) {
      const 축소 = `scale=w='if(gte(iw,ih),min(iw,${변}),-2)':h='if(gte(iw,ih),-2,min(ih,${변}))'`;
      // 투명 바탕은 흰색으로 깐다(jpg는 알파가 없다)
      const r = ff(o.ffmpeg, ['-i', 원본, '-frames:v', '1', '-filter_complex', `[0:v]${축소},format=rgba,split[a][b];[a]drawbox=c=white:t=fill[bg];[bg][b]overlay=format=auto,format=yuvj420p`, '-q:v', String(q), 출력]);
      if (!r.ok) {
        if (r.없음) return { 실패: r.이유 };
        // 필터 그래프가 안 맞는 판의 ffmpeg — 단순 축소로 한 번 더
        const r2 = ff(o.ffmpeg, ['-i', 원본, '-frames:v', '1', '-vf', `${축소},format=yuvj420p`, '-q:v', String(q), 출력]);
        if (!r2.ok) return { 실패: r2.이유 };
      }
      if (크기(출력) <= 한도) return { 상태: '압축', 파일들: [출력] };
    }
  }
  return { 실패: '가장 작게 줄여도 한도를 넘는다' };
}

function 텍스트(ctx) {
  const { 원본, 폴더, 앞, 한도, o } = ctx;
  if (!o.분할허용) return { 실패: '텍스트는 분할만 할 수 있는데 분할이 꺼져 있다' };
  const ext = path.extname(원본);
  const 조각 = 텍스트나누기(fs.readFileSync(원본), 한도);
  const 자리 = Math.max(2, String(조각.length).length);
  const 목록 = 조각.map((b, i) => { const p = path.join(폴더, `${앞}_part${String(i + 1).padStart(자리, '0')}${ext}`); fs.writeFileSync(p, b); return p; });
  return { 상태: '분할', 파일들: 목록 };
}

const 처리표 = { 오디오, 영상, 이미지, 텍스트 };

function 전송파일준비(filePath, { 매체 = 'telegram', 최대바이트, 출력폴더, 압축허용 = true, 분할허용 = true, ffmpeg = 'ffmpeg', ffprobe = 'ffprobe' } = {}) {
  const 원본 = path.resolve(filePath);
  const 한도 = 한도구하기(원본, { 매체, 최대바이트 });
  const 원본크기 = fs.statSync(원본).size;
  if (원본크기 <= 한도) return { ok: true, 상태: '그대로', 원본크기, 한도, 파일들: [{ 경로: filePath, 크기: 원본크기, 부분: 1, 전체: 1 }] };
  const 실패 = (이유) => ({ ok: false, 상태: '초과', 원본크기, 한도, 이유 });
  const g = 갈래(path.extname(원본).toLowerCase());
  if (!처리표[g]) return 실패(`${path.extname(원본) || '확장자 없음'} 파일은 자동으로 줄이거나 나눌 수 없다`);

  const o = { 압축허용, 분할허용, ffmpeg, ffprobe };
  if (g !== '텍스트') {
    const v = 돌리기(ffmpeg, ['-version']);
    if (!v.ok) return 실패(`ffmpeg를 쓸 수 없다: ${v.이유}`);
  }
  // 중간 결과는 저장소 밖 임시 폴더에서 만든다. 원본 폴더에는 쓰지 않는다
  const 작업 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-send-'));
  const 앞 = path.basename(원본, path.extname(원본)).replace(/%/g, '_');
  let 결과;
  try {
    결과 = 처리표[g]({ 원본, 폴더: 작업, 앞, 한도, o });
  } catch (e) {
    결과 = { 실패: String(e?.message || e).slice(0, 300) };
  }
  if (결과.실패) { fs.rmSync(작업, { recursive: true, force: true }); return 실패(결과.실패); }

  // 최종 검증 — 실제로 잰 크기가 한도 이하가 아니면 거짓 통과하지 않는다
  const 넘침 = 결과.파일들.filter((p) => !fs.existsSync(p) || 크기(p) > 한도);
  if (!결과.파일들.length || 넘침.length) { fs.rmSync(작업, { recursive: true, force: true }); return 실패(`만든 조각이 한도를 넘는다: ${넘침.map((p) => path.basename(p)).join(', ')}`); }

  let 최종 = 결과.파일들;
  let 임시폴더;
  if (출력폴더) {
    const 밖 = path.resolve(출력폴더);
    fs.mkdirSync(밖, { recursive: true });
    최종 = 결과.파일들.map((p) => {
      let 목적 = path.join(밖, path.basename(p));
      if (path.resolve(목적).toLowerCase() === 원본.toLowerCase()) 목적 = path.join(밖, `${path.basename(p, path.extname(p))}_out${path.extname(p)}`);
      fs.copyFileSync(p, 목적);
      return 목적;
    });
    fs.rmSync(작업, { recursive: true, force: true });
  } else {
    const 남길 = new Set(최종.map((p) => path.basename(p)));
    for (const f of fs.readdirSync(작업)) if (!남길.has(f)) fs.rmSync(path.join(작업, f), { recursive: true, force: true });
    임시폴더 = 작업;
  }
  const 전체 = 최종.length;
  const 파일들 = 최종.map((p, i) => ({ 경로: p, 크기: 크기(p), 부분: i + 1, 전체 }));
  if (파일들.some((f) => f.크기 > 한도)) return 실패('옮긴 조각이 한도를 넘는다');
  return { ok: true, 상태: 결과.상태, 원본크기, 한도, 파일들, ...(임시폴더 ? { 임시폴더 } : {}) };
}

/** 출력폴더 없이 만든 임시폴더를 지운다(여러 번 불러도 된다) */
function 준비정리(결과) {
  const d = 결과?.임시폴더;
  if (!d) return;
  const 뿌리 = path.resolve(os.tmpdir());
  // 안전: os.tmpdir() 아래 synk-send- 폴더만 지운다
  if (path.dirname(path.resolve(d)).toLowerCase() === 뿌리.toLowerCase() && path.basename(d).startsWith('synk-send-')) fs.rmSync(d, { recursive: true, force: true, maxRetries: 3 });
}

module.exports = { MiB, 한도표, 갈래표, 한도구하기, 전송파일검사, 전송파일준비, 준비정리, 텍스트나누기 };
