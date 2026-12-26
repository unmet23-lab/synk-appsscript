// 놀이에서 돌아온 말의 목소리를 한 장으로 묶는다(back.mp3, back.json): node experiences/synk-hangul/sound/cut-back.mjs <곁 폴더>
// 새로 녹음하지 않는다. 낱말은 지금 앱(experiences/mongle-app)의 녹음에서, 길의 말은 길 놀이(experiences/synk-rally)에서 유주가 하는 말에서 잘라 온다.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.resolve(HERE, '../../mongle-app/assets/voice'), ROAD = path.resolve(HERE, '../../synk-rally/assets/voice'), OUT = process.argv[2];
if (!OUT) throw new Error('곁 폴더를 적어 주세요');
/** 낱말마다의 녹음 */
const WORDS = {
  떡: 'zvl', 라면: '108s10tw', 눈: 'z60', 밤: '115w', 음악: '13d812yt', 남산타워: 'yw81228158g139o', 몽골: '10vxy5k', 한강: '1658xzp', 안녕: '12ywz11', 알아요: '12z012ys1384', 서울: '12581394', 손: '128g',
  떡볶이: 'zvl11bq13ec', 김밥: 'yf4115x', 치즈김밥: '14rc13t4yf4115x', 어깨: '131wyg8', 네: 'yzo', 어디: '131wzro', 버스: '118k12g4',
};
/** 길 놀이의 말: [녹음 이름, 시작, 끝](초). 앞뒤 낱말의 꼬리가 묻지 않는 데서 자른다 */
const LINES = {
  왼쪽: ['L.0.calm', 0, 0.56], 오른쪽: ['R.0.calm', 0, 0.66], 천천히: ['slow.0.calm', 0, 0.76], 빨리빨리: ['fast.0.calm', 0, 0.92], 빨리: ['fast.0.calm', 0.345, 0.92], 하나: ['L1.0.calm', 0.485, 0.95], 둘: ['L2.0.calm', 0.545, 1.0], 셋: ['L3.0.calm', 0.49, 0.83],
  오십: ['L3-50-R1.0.calm', 1.0, 1.52], 백: ['L1-100-L3.0.calm', 0.95, 1.33], 서울역: ['to-서울역.again', 0.90, 1.46], 시청: ['to-시청.again', 0.84, 1.375], 시장: ['to-시장.again', 0.76, 1.225], 박물관: ['to-박물관.again', 0.88, 1.576],
};
fs.mkdirSync(OUT, { recursive: true }); const marks = JSON.parse(fs.readFileSync(`${ROAD}.json`, 'utf8'));
const cut = (from, name, at = null) => execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', from, ...(at ? ['-ss', String(at[0]), '-t', String(at[1])] : []), '-ar', '24000', '-ac', '1', path.join(OUT, `${name}.wav`)]);
for (const [word, file] of Object.entries(WORDS)) cut(path.join(APP, `${file}.mp3`), word);
for (const [word, [line, a, b]] of Object.entries(LINES)) cut(`${ROAD}.mp3`, word, [marks[line].t + a, b - a]);
execFileSync('python', ['-X', 'utf8', path.join(HERE, 'cut-voice.py'), path.join(HERE, 'back'), '48', OUT], { stdio: 'inherit' });
