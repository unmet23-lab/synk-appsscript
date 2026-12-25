#!/usr/bin/env node
// 손맛 소리의 원본을 굽는다(일레븐랩스 효과음, 월정액 안): node make-foley.mjs <나갈 폴더> [이름,이름] [판 수=3]
// 구운 것은 저장소에 두지 않고, 고르고 다듬은 것만 cut-foley.py가 press/art/에 담는다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [out, only = '', takes = '3'] = process.argv.slice(2);
const KEY = fs.readFileSync(path.join(os.homedir(), 'SYNK_보안/elevenlabs.txt'), 'utf8').match(/sk_[a-z0-9]+/i)?.[0];
const DRY = 'extreme close-up microphone, completely dry studio recording, no reverb, no music, no voice, high quality foley';
export const SOUNDS = {
  squish: [0.5, `one very short soft squish of a fingertip pressing into a small firm jelly block, moist and quiet, ${DRY}`],
  lift: [0.5, `one short tacky peel as a small soft rubber pad is lifted off a slab of wet printing ink, sticky and delicate, ${DRY}`],
  stamp: [0.6, `one soft rubber stamp pressed firmly onto a thick pad of cotton paper on a heavy wooden desk, a single deep muffled satisfying thump, ${DRY}`],
  peel: [0.5, `one short soft sticky pop as a rubber stamp peels away from thick paper, ${DRY}`],
  bounce: [0.7, `a small dense rubber block rebounds off a wooden desk, two quick dull muted bounces, ${DRY}`],
  slide: [0.7, `one smooth short swish of a thick sheet of paper sliding forward on a wooden table, ${DRY}`],
  key: [0.5, `one tiny muted tap on a soft silicone keyboard key, gentle and low, ${DRY}`],
  blop: [0.5, `one small soft viscous blop as something rises out of thick ink, ${DRY}`],
  seal: [1.4, 'one large heavy wooden seal stamped down onto a thick stack of paper on a massive oak table, a single deep satisfying thud with a little warm room tone, close microphone, no music, no voice, high quality foley'],
};
fs.mkdirSync(out, { recursive: true });
const jobs = Object.entries(SOUNDS).filter(([name]) => !only || only.split(',').includes(name)).flatMap(([name, [seconds, text]]) => Array.from({ length: Number(takes) }, (_, i) => ({ name, i, seconds, text })));
let used = 0;
async function one({ name, i, seconds, text }) {
  const res = await fetch('https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_192', { method: 'POST', headers: { 'xi-api-key': KEY, 'content-type': 'application/json' }, body: JSON.stringify({ text, duration_seconds: seconds, prompt_influence: 0.65 }), signal: AbortSignal.timeout(60_000) });
  if (!res.ok) { console.log(name, i, '실패', res.status, (await res.text()).slice(0, 160)); return; }
  used += Number(res.headers.get('character-cost') ?? 0);
  fs.writeFileSync(path.join(out, `${name}-${i}.mp3`), Buffer.from(await res.arrayBuffer()));
}
const line = [...jobs];
await Promise.all(Array.from({ length: 4 }, async () => { while (line.length) await one(line.shift()); }));
console.log('구운 소리', jobs.length, '쓴 크레딧', used);
