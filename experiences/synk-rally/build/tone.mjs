// 줄마다 고른 말투. 같은 대사를 네 가지(그대로, 신나게, 올려서, 앞뒤 말에 맞춰)로 굽고 이름을 가린 채 들려줘
// 가장 살아 있고 또렷한 것을 골랐다. 여기 없는 줄은 그대로 읽는다. 게임은 이 표를 받지 않는다
const PICK = {
  happy: 'L.1.calm R.0.calm R.1.calm R.1.quick R.2.calm slow.2.quick fast.0.calm fast.0.quick L2.0.quick L3.0.quick R1.0.calm R2.0.quick R3.0.quick L3-50-R1.0.calm to-서울역.0.calm to-시청.0.calm to-시장.0.quick to-시청.0.quick to-시청.again go.0 to-박물관.again good.0 train.0 bridge.0 finish.0',
  up: 'L.1.quick L.0.quick R.0.quick R.2.quick fast.1.quick fast.2.quick fast.2.calm L2.0.calm L3.0.calm L1.0.quick R1.0.quick R2.0.calm R3.0.calm L3-50-R1.0.quick R2-50-L3.0.calm R3-100-L2.0.calm R3-100-L2.0.quick L.again slow.again good.1 good.3 slip.1 slip.0 away.0 tunnel.0 river.0 town.0 left.0 mongle-boost.1',
  smart: 'slow.1.quick slow.2.calm fast.1.calm L1.0.calm L1-100-L3.0.quick L2-50-R2.0.calm R1-100-R3.0.quick L2-50-R2.0.quick R1-100-R3.0.calm to-박물관.0.calm to-박물관.0.quick fast.again to-서울역.again R.again good.2 catoff.0',
};
const AS = { happy: { emotion: 'happy', intensity: 1.1 }, up: { emotion: 'toneup', intensity: 1 }, smart: { emotion: 'smart' } }, OF = new Map(Object.entries(PICK).flatMap(([k, v]) => v.split(/\s+/).filter(Boolean).map((id) => [id, k])));

// 앞뒤 말에 맞춰 읽을 때 목소리에게만 알려 주는 앞말과 뒷말. 소리로는 나오지 않는다
const ROUND = [
  [/^[LR]\.\d\.calm/, '좋아요, 이대로 가다가', '천천히 돌면 돼요.'], [/^[LR]\.\d\.quick/, '어, 금방 나와요.', '지금 돌아요!'], [/^slow/, '앗, 저 앞에 누가 자고 있어요.', '깨우지 않게 지나가요.'], [/^fast/, '저기 전차가 와요!', '얼른 건너요!'],
  [/^to-/, '갈림길이 나왔어요.', '표지판을 잘 봐요.'], [/again$/, '어, 못 들었어요?', '거의 다 왔어요.'], [/^[LR]\d/, '다음 길 불러 줄게요.', '잘 듣고 돌아요.'], [/^go\./, '자, 다 탔어요?', '우리 오늘 밤 서울 불을 다 켜 봐요.'],
  [/^good/, '와, 방금 멋지게 돌았어요.', '이대로 쭉 가요!'], [/^slip/, '길이 젖었어요.', '괜찮아요, 천천히 가요.'], [/^gentle/, '앗, 노야가 자고 있어요.', '깨우면 안 돼요.'], [/^cat\./, '차 위에 뭐가 탔어요!', '노야, 안녕!'], [/^catoff/, '노야가 내리네요.', '또 만나요.'],
  [/^train/, '저기 전차가 와요.', '잠깐만 기다려요.'], [/^away/, '이 길이 맞나?', '다음 길에서 다시 만나요.'], [/^tunnel/, '갑자기 어두워졌어요.', '조금만 가면 한강이에요.'], [/^bridge/, '깜깜한 터널을 빠져나왔어요.', '저 불빛 좀 봐요, 너무 예뻐요!'],
  [/^river/, '창문을 열어 봐요.', '기분 좋다!'], [/^town/, '불빛이 많아졌어요.', '이제 거의 다 왔어요.'], [/^finish/, '저기 끝이 보여요!', '정말 잘했어요!'], [/^all/, '뒤를 좀 봐요!', '우리가 다 켰어요!'], [/^left/, '거의 다 켰는데.', '다음에 또 가요.'], [/./, '와, 신난다!', '더 빨리 가자!'],
];
export const say = (id, as) => { const [, prev, next] = ROUND.find(([re]) => re.test(id)); return as === 'smart' ? { ...AS.smart, prev, next } : AS[as] ?? {}; };
export const tone = (id) => say(id, OF.get(id));
export const TONES = Object.keys(AS);
