/* 달에 대고 하는 말을 듣는 귀. 소리는 이 창의 메모리에만 있다가 받아쓰기에 한 번 건너가고 사라진다.
   level()은 지금 들리는 크기(0~1), stop()은 16kHz 한 줄 소리(ArrayBuffer)를 준다 */
const RATE = 16000;
export async function openMic(win = window) {
  const media = await win.navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, noiseSuppression: true, autoGainControl: true, echoCancellation: true } });
  let ac = null; const off = () => { for (const t of media.getTracks()) t.stop(); void ac?.close(); };
  try { ac = new win.AudioContext(); return hearing(win, media, ac, off); } catch (e) { off(); throw e; }    // 준비하다 어긋나면 켠 마이크를 바로 끈다
}
function hearing(win, media, ac, off) {
  const an = ac.createAnalyser(), buf = new Float32Array(16384), parts = []; an.fftSize = buf.length; ac.createMediaStreamSource(media).connect(an);
  const rec = new win.MediaRecorder(media, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 64000 }), done = new Promise(r => { rec.onstop = r; }); rec.ondataavailable = e => e.data.size && parts.push(e.data); rec.start(250);
  let open = true, seen = ac.currentTime;
  function shut() { if (!open) return; open = false; if (rec.state !== 'inactive') rec.stop(); off(); }
  return {
    /* 지난번에 잰 뒤로 들린 소리를 모두 훑어 가장 큰 토막을 준다. PC가 바빠 뜸하게 재도 말소리를 놓치지 않는다 */
    level() {
      if (!open) return 0; an.getFloatTimeDomainData(buf); const t = ac.currentTime, n = Math.min(buf.length, Math.max(1024, Math.ceil((t - seen) * ac.sampleRate))); seen = t; let top = 0;
      for (let z = buf.length; z > buf.length - n; z -= 1024) { let s = 0; for (let i = Math.max(0, z - 1024); i < z; i++) s += buf[i] * buf[i]; top = Math.max(top, s); } return Math.min(1, Math.sqrt(top / 1024) * 7);
    },
    async stop() {
      shut(); await done; const got = await new win.OfflineAudioContext(1, 1, RATE).decodeAudioData(await new Blob(parts).arrayBuffer()), f = got.getChannelData(0), out = new Int16Array(f.length);
      for (let i = 0; i < f.length; i++) out[i] = Math.max(-1, Math.min(1, f[i])) * 32767; return out.buffer;
    },
    cancel: shut,
  };
}
