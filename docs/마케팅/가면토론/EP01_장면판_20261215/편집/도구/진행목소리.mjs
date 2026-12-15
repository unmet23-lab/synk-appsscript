import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const 밖 = process.argv[2];
const 키 = process.env.ELEVENLABS_API_KEY || fs.readFileSync(path.join(os.homedir(), 'SYNK_보안', 'elevenlabs.txt'), 'utf8').trim();
const 줄 = { N1: '동네 카페 6년 차. 길 건너 천오백 원 커피가 생긴 뒤, 평일 손님이 삼십 퍼센트 줄었습니다.', N2: '그래서 AI 여덟에게 물었습니다. 어느 회사 AI인지는 가린 채로요.' };
const 읽기 = { N1: '동네 카페 육 년 차. 길 건너 천오백 원 커피가 생긴 뒤, 평일 손님이 삼십 퍼센트 줄었습니다.', N2: '그래서 에이아이 여덟에게 물었습니다. 어느 회사 에이아이인지는 가린 채로요.' };
for (const [이름, 글] of Object.entries(읽기)) {
  const res = await fetch('https://api.elevenlabs.io/v1/text-to-speech/ZYyPb36rFIFpnxQWM6MO/with-timestamps?output_format=pcm_48000', {
    method: 'POST', headers: { 'xi-api-key': 키, 'content-type': 'application/json' },
    body: JSON.stringify({ text: 글, model_id: 'eleven_v4', language_code: 'ko', voice_settings: { stability: 0.6, similarity_boost: 0.78, style: 0.2, use_speaker_boost: true, speed: 1.06 } }),
  });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
  const j = await res.json();
  fs.writeFileSync(path.join(밖, `${이름}.pcm`), Buffer.from(j.audio_base64, 'base64'));
  fs.writeFileSync(path.join(밖, `${이름}.json`), JSON.stringify({ 글: 줄[이름], 읽기: 글, alignment: j.alignment }));
  const 초 = Buffer.from(j.audio_base64, 'base64').length / 2 / 48000;
  console.log(이름, 초.toFixed(2) + '초');
}
