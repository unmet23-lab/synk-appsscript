// 가면 토론 장면판 — 편집/대사.json의 줄을 EP01과 같은 목소리(일레븐랩스 eleven_v4)로 받아 편집/소리/<이름>.wav와 글자 시각 json을 둔다.
// 사용: node 목소리.mjs <편 폴더> [이름…]  이미 받은 같은 읽기는 건너뛴다.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
const 편 = process.argv[2]; const 고른 = process.argv.slice(3);
const 정의 = JSON.parse(fs.readFileSync('C:/Users/q1212/Documents/SYNK-appsscript/tools/가면토론/EP01.json', 'utf8'));
const 키 = process.env.ELEVENLABS_API_KEY || fs.readFileSync(path.join(os.homedir(), 'SYNK_보안', 'elevenlabs.txt'), 'utf8').trim();
const 설정 = { // 방송.mjs 목소리설정과 같다
  진행: { stability: 0.6, similarity_boost: 0.78, style: 0.2, use_speaker_boost: true, speed: 1.06 },
  말: { stability: 0.5, similarity_boost: 0.78, style: 0.25, use_speaker_boost: true, speed: 1.06 },
  속말: { stability: 0.78, similarity_boost: 0.75, style: 0.05, use_speaker_boost: true, speed: 1.0 } };
const 밖 = path.join(편, '편집', '소리');
for (const d of JSON.parse(fs.readFileSync(path.join(편, '편집', '대사.json'), 'utf8')).줄) {
  if (고른.length && !고른.includes(d.이름)) continue;
  const 기록 = path.join(밖, `${d.이름}.json`); const wav = path.join(밖, `${d.이름}.wav`);
  if (fs.existsSync(wav) && fs.existsSync(기록) && JSON.parse(fs.readFileSync(기록, 'utf8')).읽기 === d.읽기) { console.log(d.이름, '그대로'); continue; }
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${정의.목소리[d.화자]}/with-timestamps?output_format=pcm_48000`, {
    method: 'POST', headers: { 'xi-api-key': 키, 'content-type': 'application/json' },
    body: JSON.stringify({ text: d.읽기, model_id: 'eleven_v4', language_code: 'ko', voice_settings: 설정[d.방식] }) });
  if (!res.ok) throw new Error(`${d.이름} ${res.status} ${(await res.text()).slice(0, 200)}`);
  const j = await res.json(); const pcm = path.join(밖, `${d.이름}.pcm`);
  fs.writeFileSync(pcm, Buffer.from(j.audio_base64, 'base64'));
  // 속말은 EP01처럼 높은 소리를 살짝 깎고 한 겹 낮춘다
  const r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 's16le', '-ar', '48000', '-ac', '1', '-i', pcm, ...(d.방식 === '속말' ? ['-af', 'lowpass=f=5000:p=1,volume=0.9'] : []), wav]);
  if (r.status) throw new Error(String(r.stderr));
  fs.rmSync(pcm); fs.writeFileSync(기록, JSON.stringify({ 글: d.글, 읽기: d.읽기, alignment: j.alignment }));
  console.log(d.이름, (Buffer.from(j.audio_base64, 'base64').length / 2 / 48000).toFixed(2) + '초');
}
