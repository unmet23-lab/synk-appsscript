// 효과음의 원본을 받는다(월정액 안): node build/foley.mjs <나갈 폴더> [이름,이름] [판 수=3]
// 받은 원본은 저장소에 두지 않는다. 고르고 다듬은 것만 foley.py가 assets/에 담는다.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const [out, only = '', takes = '3'] = process.argv.slice(2), KEY = readFileSync(join(homedir(), 'SYNK_보안/elevenlabs.txt'), 'utf8').match(/sk_[a-z0-9]+/i)?.[0];
const DRY = 'close microphone, dry studio recording, no reverb, no music, no voice, high quality foley', ROLL = 'steady and even from start to end, no gear change, no music, no voice, high quality field recording';
// 이름: [길이(초), 글, 이어 도는가]
export const SOUNDS = {
  engine: [6, `a tiny vintage two-cylinder open-top car engine purring at a constant medium speed, warm soft putter heard from the driver seat, ${ROLL}`, true],
  engine2: [6, `an old small two-stroke microcar cruising happily, soft rhythmic puttering exhaust, round and friendly, constant speed, ${ROLL}`, true],
  tires: [6, `car tyres rolling fast on rain-wet asphalt at night, continuous smooth watery hiss, no engine, ${ROLL}`, true],
  skid: [3, 'a small car drifting around a corner on a rain-soaked road, long soft wet tyre slide, watery spray with a low mellow rubber groan, heard from inside an open car, no crash, no engine, no music, no voice, field recording'],
  whoosh: [2.5, 'a warm gust of night wind rushing past an open-top car as it surges forward, soft airy swell that rises quickly and fades slowly, no engine, no music, no voice, field recording'],
  bump: [0.9, `a small tin toy car bumps into a thick padded wool cushion, one soft muffled thump with a tiny rattle, ${DRY}`],
  lamp: [0.6, `one old street lamp being switched on, a small soft bakelite switch click, ${DRY}`],
  wood: [1.2, 'one single soft marimba note, middle C, played once with a yarn mallet on rosewood, warm and round, dry close microphone, no melody, no voice'],
  piano: [2, 'one single soft felt piano note, middle C, played once, intimate upright piano with the practice pedal down, dry close microphone, no melody, no voice'],
  cat: [1.4, `a plump lazy cat hops onto the bonnet of a small car, one soft padded landing thud and one short sleepy meow, ${DRY}`],
  tram: [4.5, 'an old city tram rolls past very close, wooden clatter of wheels over rail joints, one friendly hand-rung ding ding, no music, no voice, high quality field recording'],
  crossing: [3, 'an old level crossing warning bell, hand-struck bronze bell ringing ding ding ding at an even pace, medium distance, night, no music, no voice'],
  splash: [2.5, 'a car wheel drives through a rain puddle on the street at night, one clear splash of water with droplets falling after, no engine, no music, no voice, close field recording'],
  horn: [2, 'an antique brass bulb horn on a 1920s car, squeezed twice by hand, two round comical honks, awooga style low pitch, real recording, no music, no voice'],
  night: [8, 'many small crickets chirping softly far away in the dark grass on a warm calm summer night, gentle low shimmer, very quiet leaves, no water, no rain, no traffic, no music, no voice, high quality field recording', true],
  blinker: [4, 'the turn signal relay of a vintage car clicking inside the cabin, slow warm mechanical tick tock, no engine, no music, no voice, real recording'],
  bulbs: [2.6, `a long row of old light bulbs switching on one after another, soft quick wooden switch clicks running into the distance, ${DRY}`],
  // 여섯 친구의 밤거리에 더한 것
  knock: [0.8, `two small padded wool and wood toy cars nudge each other side by side, one soft muffled knock with a short woolly rub, ${DRY}`],
  planks: [1.2, 'a small car rolls over the wooden planks of a railway level crossing, quick ka-dunk ka-dunk of two axles, warm wood, no engine, no bell, no music, no voice, close field recording'],
  surge: [1.6, 'a tiny vintage open-top car gets a sudden playful kick of power and leaps forward, one round deep breathy whoomp of air with a short happy engine rev inside it, no tyre squeal, no music, no voice, close field recording'],
  glowup: [1.8, 'a big old gas street lantern catches flame, one soft warm deep whoomph of fire filling glass, then gently settles, dry close microphone, no music, no voice, high quality foley'],
  riverwind: [6, 'steady wind hissing past an open car window at night, clear airy rushing air in the middle frequencies, constant level, no low rumble, no engine, no music, no voice, high quality field recording', true],
  fountain: [6, 'a long row of fountain jets on a bridge falling into a river at night, continuous soft water shower heard from thirty metres away, no engine, no music, no voice, high quality field recording', true],
  brook: [6, 'a dozen small garden fountain spouts pouring into a deep stone pond right next to the microphone, lively round bubbling plops and splattering drops on top of a soft continuous pour, clear real water, constant from start to end, no wind, no birds, no music, no voice, high quality field recording', true],
  drift: [4, 'a rubber boot sole dragged slowly sideways over wet smooth stone, one long continuous low soft rubber scrape, mellow and round, no squeak, no water jet, no engine, no music, no voice, close field recording', true],
  // 종이 서울에 더한 것
  glop: [1.6, `a soft wheel splashes into a thick puddle of black ink on paper, one wet heavy glop followed by fat drops pattering onto thick paper, ${DRY}`],
  trickle: [2, `someone in rubber boots wades one slow careful step through a shallow puddle, soft gentle water ripple and two small drips, real water, ${DRY}`],
  popup: [0.9, `one page of a large pop-up book opens and a folded paper building springs up, crisp soft paper fold with a light snap, ${DRY}`],
  fold: [0.6, `a single stiff sheet of thick paper is folded sharply once by hand, one short crisp paper crease, ${DRY}`],
  brush: [1.4, `a very wide wet ink brush sweeps fast in one long stroke across thick watercolour paper, soft bristle swish that starts strong and fades, ${DRY}`],
  rub: [5, `a soft rubber wheel slides sideways across thick paper, continuous dry rubbery rubbing friction, medium pitch, steady, ${DRY}`, true],
  arm: [1.4, `a wooden barrier arm drops onto its wooden rest, one short hollow wooden clack with a tiny bounce, warm middle pitch, ${DRY}`],
  tuner: [0.8, 'an old car radio is switched on, one soft bakelite click and a very short warm burst of static, no music, no voice, dry close recording'],
  sheets: [7, 'a light breeze moves slowly over very large sheets of hanging paper in a quiet white studio, faint soft paper rustle, calm room tone, no music, no voice, high quality field recording', true],
  jelly: [0.8, `a heavy water balloon is pressed down by a hand and let go so it bounces up once, one short round wet rubber bounce, natural real object, not electronic, ${DRY}`],
  cloth: [2, 'a big heavy wool banner unrolls and drops open, one deep soft fabric flump and a gentle flutter, real cloth close to the microphone, no music, no voice'],
};
mkdirSync(out, { recursive: true });
const jobs = Object.entries(SOUNDS).filter(([n]) => !only || only.split(',').includes(n)).flatMap(([name, [seconds, text, loop]]) => Array.from({ length: Number(takes) }, (_, i) => ({ name, i, seconds, text, loop: !!loop }))); let used = 0, ok = 0; const line = [...jobs];
async function one({ name, i, seconds, text, loop }) {
  const res = await fetch('https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_192', { method: 'POST', headers: { 'xi-api-key': KEY, 'content-type': 'application/json' }, body: JSON.stringify({ text, duration_seconds: seconds, prompt_influence: 0.6, ...(loop ? { loop: true, model_id: 'eleven_text_to_sound_v2' } : {}) }), signal: AbortSignal.timeout(90_000) });
  if (!res.ok) { console.log(name, i, '실패', res.status, (await res.text()).slice(0, 200)); return; }
  used += Number(res.headers.get('character-cost') ?? 0); ok++; writeFileSync(join(out, `${name}-${i}.mp3`), Buffer.from(await res.arrayBuffer()));
}
await Promise.all(Array.from({ length: 3 }, async () => { while (line.length) await one(line.shift()).catch((e) => console.log('실패', e.message)); })); console.log('받은 소리', ok, '/', jobs.length, '쓴 몫', used);
