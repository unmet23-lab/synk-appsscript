#!/usr/bin/env node
// 양모 골목의 효과음 원본을 굽는다(일레븐랩스 효과음, 월정액 안): node make-foley.mjs <나갈 폴더> [이름,이름] [판 수=3] [첫 번호=0]
// 구운 것은 저장소에 두지 않고, 고르고 다듬은 것만 cut-foley.py가 sound/에 담는다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [out, only = '', takes = '3', from = '0'] = process.argv.slice(2);
const KEY = fs.readFileSync(path.join(os.homedir(), 'SYNK_보안/elevenlabs.txt'), 'utf8').match(/sk_[a-z0-9]+/i)?.[0];
const DRY = 'extreme close-up microphone, completely dry studio recording, no reverb, no music, no voice, high quality foley';
const AIR = 'natural outdoor recording, no music, no voice, high quality foley';
export const SOUNDS = {
  pick: [0.5, `a fingertip gently lifts a fluffy ball of wool off felt, very soft low muffled fabric rustle, no hiss, ${DRY}`],
  peg: [0.5, `one single small wooden clothespin snapping shut on a rope, tiny dry wooden click, ${DRY}`],
  seat: [0.6, `one soft fingertip tap on a small taut cloth stretched in a wooden embroidery hoop, warm low round drum-like thump, ${DRY}`],
  pop: [0.5, `one small soft cork pop, quiet and round, ${DRY}`],
  tick: [0.5, `one single wooden ratchet gear click, small and dry, ${DRY}`],
  latch: [0.7, `one firm heavy wooden latch dropping into its slot, satisfying solid clunk, ${DRY}`],
  pulley: [1.2, `a small wooden bead rolls along a taut cotton rope, soft low wooden rolling rattle, no squeak, ${DRY}`],
  twang: [0.7, `one slack cotton clothesline rope plucked once, low soft wobbling thud, ${DRY}`],
  turn: [1.4, `a big wooden wheel slowly turning on a dry wooden axle, soft creaking, ${DRY}`],
  spark: [0.6, `one tiny spark pops from a flint, a single small crackle, ${DRY}`],
  ember: [1.2, `glowing embers softly crackle and a small breath of smoke, very quiet, ${DRY}`],
  ignite: [1.8, `a small campfire suddenly catches and blooms with a soft deep warm whoosh, then crackles, ${AIR}`],
  fire: [9, `a small cosy campfire crackling steadily, close microphone, even level, seamless loop, ${AIR}`],
  flare: [1.4, `a small friendly campfire gets a dry branch and flutters up with a soft warm breathy flutter and a few light crackles, gentle, not an explosion, ${AIR}`],
  lamp: [0.8, `an old street lamp switches on, one soft electric tick and a tiny warm hum, ${DRY}`],
  sizzle: [1.8, `a cup of water poured on small hot coals, one soft low steam psshh that quickly fades away, gentle, muffled, no harsh hiss, ${DRY}`],
  splash: [1.0, `one small playful splash in a shallow puddle, ${DRY}`],
  water: [9, `a small garden fountain gently bubbling and trickling, close microphone, even level, seamless loop, ${AIR}`],
  surge: [1.3, `water quickly bubbles up inside a big jar, round rising bloop bloop bloop, playful cartoon foley, no hiss, ${DRY}`],
  plank: [0.9, `heavy wooden boards slam together into a door frame one after another, three quick solid wooden knocks, ${DRY}`],
  open: [1.4, `an old wooden door opens slowly with one low soft wooden creak, deep and friendly, no squeal, ${DRY}`],
  shut: [0.7, `a wooden door closes softly with one dull thud, ${DRY}`],
  plop: [0.7, `one big soft stuffed teddy bear drops onto the floor, heavy soft fabric plop, ${DRY}`],
  stretch: [0.8, `a big soft pillow puffs up, one round airy fabric foomp, low and gentle, ${DRY}`],
  roll: [0.8, `a thick wool blanket is quickly rolled up, soft fabric swish, ${DRY}`],
  bounce: [0.6, `one single bounce of a basketball on stone pavement, round and hollow, ${DRY}`],
  step: [0.5, `one tiny soft felt puppet footstep on cloth, very quiet pat, ${DRY}`],
  shiver: [1.0, `thick wool fabric trembling quickly, soft rustling shiver, very quiet, ${DRY}`],
  gasp: [0.6, 'a tiny cute plush creature lets out one short surprised squeak through closed lips, soft and small, no reverb, no music'],
  bear: [1.0, 'one short gentle curious low grunt of a friendly small cartoon bear, warm and soft, no reverb, no music'],
  window: [0.8, `one soft distant glass window light click followed by a tiny warm wooden marimba note, quiet, ${DRY}`],
  night: [12, 'quiet summer night in a small residential alley, soft crickets, a very faint distant city hum, calm, even level, seamless loop, no music, no voice'],
  crunch: [0.7, `one crisp bite into a crunchy chestnut, ${DRY}`],
  gulp: [0.7, 'one cartoon creature gulps a big bite, round soft swallow, no reverb, no music'],
  drum: [0.7, `one hit on a Korean buk barrel drum with a stick, deep warm boom, ${DRY}`],
  coin: [0.8, `three small coins drop into a cloth pouch, ${DRY}`],
  brush: [0.8, `one wet calligraphy brush stroke across thick paper, ${DRY}`],
  gallop: [1.2, `a small wooden toy horse gallops, four light wooden clip-clops, ${DRY}`],
  chick: [0.7, 'one tiny baby chick peeps twice, cute soft small peep peep, no reverb, no music, no background'],
  moo: [1.0, 'one short gentle low moo of a small friendly cartoon calf, warm and soft, no reverb, no music, no background'],
  neigh: [0.9, 'a real pony blows softly through its lips once, one short soft warm horse snort brrrr, close, no reverb, no music, no background'],
  bubble: [1.2, `a small clay pot of thick stew softly boiling, round slow bubbling blub blub, ${DRY}`],
  dish: [1.0, `a stack of small wooden bowls tumbles onto a carpet, soft light clattering, ${DRY}`],
  rewind: [1.0, `a small wooden clockwork toy is wound back by hand, soft gentle wooden ratchet clicks getting faster, warm and low, ${DRY}`],
  thud: [0.6, `one heavy round stone drops onto packed earth, one deep short dull thud, ${DRY}`],
  purr: [2.0, 'one small cat purrs softly and contentedly, close microphone, no reverb, no music, no background'],
  shimmer: [1.4, `soft tiny glockenspiel-like wooden chimes sprinkle once, gentle and warm, very quiet, ${DRY}`],
};
fs.mkdirSync(out, { recursive: true });
const jobs = Object.entries(SOUNDS).filter(([name]) => !only || only.split(',').includes(name)).flatMap(([name, [seconds, text]]) => Array.from({ length: seconds > 5 ? 2 : Number(takes) }, (_, i) => ({ name, i: i + Number(from), seconds, text }))).filter(({ name, i }) => !fs.existsSync(path.join(out, `${name}-${i}.mp3`)));
let used = 0;
async function one({ name, i, seconds, text }) {
  const res = await fetch('https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_192', { method: 'POST', headers: { 'xi-api-key': KEY, 'content-type': 'application/json' }, body: JSON.stringify({ text, duration_seconds: seconds, prompt_influence: 0.62 }), signal: AbortSignal.timeout(90_000) });
  if (!res.ok) { console.log(name, i, '실패', res.status, (await res.text()).slice(0, 160)); return; }
  used += Number(res.headers.get('character-cost') ?? 0);
  fs.writeFileSync(path.join(out, `${name}-${i}.mp3`), Buffer.from(await res.arrayBuffer()));
}
const line = [...jobs];
await Promise.all(Array.from({ length: 4 }, async () => { while (line.length) await one(line.shift()).catch((e) => console.log('실패', String(e).slice(0, 100))); }));
console.log('구운 소리', jobs.length, '쓴 크레딧', used);
