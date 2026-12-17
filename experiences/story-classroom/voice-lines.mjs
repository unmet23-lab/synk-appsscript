import { EPISODE, STORY_VERSION } from './story.mjs';

/** Text master only. Audio files and playback are the host's responsibility. */
export const VOICE_TEXT_VERSION = `${STORY_VERSION}-voice-3`;
const allMissions = [...EPISODE.acts.flatMap(act => act.missions), ...EPISODE.review];

// 부탁마다 그 장면에 맞춘 반응(2026-10-08 다시 씀 — 같은 틀을 아홉 번 되풀이하지 않는다).
// 말하는 사람: 맞음 = 옮긴 친구 · 친구가 틀림 = 그 일을 맡은 친구 · 놓을 곳이 틀림 = 몽글
// · 쓰레기통 = 종이는 선생님, 나머지는 노야 · 순서가 틀림 = 유주.
// 2026-12-17 두 친구가 유주(포근한 해요체, 서두르지 않는다)와 노야(나른한 반말, 뜸 들인 짧은 판정)로 바뀌어 둘의 말을 모두 다시 썼다.
// 말투는 docs/캐릭터/오리지널5종_화보_20261208/캐릭터바이블_상세.md의 IP03 노야 · IP04 유주를 따른다.
const FEEDBACK = {
  'cleanup-snacks': {
    success: '자, 과자를 상자 안에 넣었어요. 하나도 안 흘렸어요.',
    actor: '어라, 과자는 제가 넣을게요. 부탁에 유주라고 쓰여 있어요.',
    destination: '어? 과자는 상자 안에 넣으라고 했어! 같이 다시 넣어 볼까?',
    bin: '어머, 과자를 버리면 어떡해. 내가 꺼낼게. 부탁을 다시 읽어 봐.',
  },
  'cleanup-paper': {
    success: '음… 종이가 서랍 안에 쏙 들어갔네. 합격.',
    actor: '어머, 그 종이는 내가 옮길 거야. 부탁을 다시 읽어 볼래?',
    destination: '어? 종이는 서랍 안에 넣으라고 했어! 우리 다시 넣어 보자!',
    bin: '잠깐! 그 종이는 버리면 안 돼. 노야가 서랍 안에 넣어야 해.',
  },
  'clue-flowers': {
    success: '꽃을 책상 위에 놓았어요. 후우, 교실이 참 환해졌네요.',
    actor: '괜찮아요, 꽃은 제가 옮길게요. 부탁을 천천히 다시 읽어 봐요.',
    destination: '어? 꽃은 책상 위에 놓으라고 했어! 같이 옮겨 볼까?',
    bin: '어머, 이렇게 예쁜 꽃을 버리면 아깝잖아. 내가 꺼낼게. 놓을 곳을 다시 읽어 봐.',
  },
  'clue-letter': {
    success: '후후, 편지가 반듯하게 붙었네. …꼬리 끝이 조금 떨렸지만.',
    actor: '음… 그 편지는 내가 붙일게. 부탁을 다시 읽어 봐.',
    destination: '어? 편지는 칠판에 붙이라고 했어! 다시 붙여 보자!',
    bin: '그 편지는 내가… 아니, 누가 정성껏 쓴 편지야. 버리면 안 돼.',
    order: '자, 천천히 해요. 먼저 꽃을 놓고, 그다음에 편지를 붙여요.',
  },
  'surprise-cake': {
    success: '후후, 케이크가 책상 위에 무사히 왔네. …한 입도 안 먹었어.',
    actor: '음… 그 케이크는 지금까지 내가 지켰어. 옮기는 것도 내가 할게.',
    destination: '우와, 케이크다! 그런데 책상 위에 놓으라고 했어! 같이 옮기자!',
    bin: '어머, 케이크를 버리다니. 내가 끝까지 지켰는데… 놓을 곳을 다시 읽어 봐.',
  },
  'surprise-ribbon': {
    success: '리본을 칠판에 붙였어요. 이제 정말 파티 같네요.',
    actor: '리본은 제가 붙일게요. 괜찮아요, 부탁을 한 번 더 천천히 봐요.',
    destination: '어? 리본은 칠판에 붙이라고 했어! 같이 다시 해 볼까?',
    bin: '음… 리본이 없으면 파티가 심심하잖아. 내가 꺼낼게. 놓을 곳을 다시 봐.',
    order: '아이고, 순서가 바뀌었어요. 먼저 케이크를 놓고, 그다음에 리본을 붙여요.',
  },
  'review-snacks': {
    success: '후후, 과자는 선반 위에. 바뀐 부탁을 잘 읽었네. 합격.',
    actor: '어머, 이번에는 내가 과자를 옮길 거야. 부탁을 다시 읽어 봐.',
    destination: '어? 이번에는 선반 위라고 했어! 아까랑 달라! 같이 다시 놓아 볼까?',
    bin: '뭐… 과자는 버리는 게 아니지. 내가 꺼낼게. 이번 부탁을 다시 읽어 봐.',
  },
  'review-paper': {
    success: '종이를 상자 안에 넣었어요. 서랍이 아니라 상자, 잘 읽었어요.',
    actor: '이번 종이는 제가 넣을게요. 괜찮아요, 천천히 다시 읽어 봐요.',
    destination: '어? 이번에는 서랍이 아니라 상자라고 했어! 같이 다시 넣자!',
    bin: '잠깐! 종이는 버리면 안 돼. 이번에는 유주가 상자 안에 넣어야 해.',
  },
  'review-cake': {
    success: '케이크를 선반 위에 놓았어요. 고생했어요, 잠깐 쉬어 가요.',
    actor: '어라, 이번 케이크는 제가 옮길게요. 부탁에 나온 이름을 다시 봐요.',
    destination: '어? 케이크는 선반 위에 놓으라고 했어! 같이 다시 올려 볼까?',
    bin: '어머, 케이크 자리는 쓰레기통이 아니지. 내가 꺼낼게. 놓을 곳을 다시 읽어 봐.',
    order: '괜찮아요, 순서만 바꿔 봐요. 먼저 과자를 옮기고, 그다음에 케이크를 놓아요.',
  },
};
const lines = [];
const byId = Object.create(null);

function add(id, speaker, text, category, assistanceMissionIds = [], extra = {}) {
  if (byId[id]) throw new Error(`Duplicate voice text ID: ${id}`);
  const line = Object.freeze({ id, speaker, text, category, assistanceMissionIds: Object.freeze([...assistanceMissionIds]), ...extra });
  lines.push(line);
  byId[id] = line;
  return line;
}

// Spoken scene information with a direct actor/object or negative-task clue is aid.
// General arrival, emotions, and party narration do not reveal a requested action.
const dialogueAssistance = {
  'dialogue-cleanup-intro-03': ['cleanup-paper'],
  'dialogue-clue-intro-02': ['clue-flowers'],
  'dialogue-surprise-intro-03': ['surprise-cake'],
};
function addDialogue(phase, actId, dialogue) {
  dialogue.forEach((line, index) => {
    const id = ['dialogue', ...(actId ? [actId] : []), phase, String(index + 1).padStart(2, '0')].join('-');
    add(id, line.speaker, line.text, line.speaker === 'narrator' ? 'narration' : 'dialogue', dialogueAssistance[id] ?? [], { phase, actId: actId ?? null, index });
  });
}
addDialogue('opening', null, EPISODE.opening);
for (const act of EPISODE.acts) {
  addDialogue('intro', act.id, act.intro);
  addDialogue('outro', act.id, act.outro);
}
addDialogue('ending', null, EPISODE.ending);

add('feedback-unavailable-story', 'teacher', '이야기를 먼저 읽어 볼까요?', 'feedback');
add('feedback-invalid-destination', 'teacher', '이 물건은 어디에 놓을까요? 놓을 곳을 눌러 주세요.', 'feedback');
add('feedback-selection', 'teacher', '누가 옮길지, 무엇을 옮길지 먼저 골라 주세요.', 'feedback');
add('feedback-extra-object', 'mongle', '어? 그건 부탁에 없는 물건이야! 부탁을 같이 다시 읽어 볼까?', 'feedback');
add('feedback-help-unavailable', 'teacher', '이 장면은 정리가 다 끝났어요.', 'feedback');
add('feedback-already-yuzu', 'yuzu', '그건 제가 벌써 끝냈어요. 자, 다음 부탁을 봐요.', 'feedback');
add('feedback-already-noya', 'noya', '후후, 그건 내가 벌써 끝냈지.', 'feedback');

for (const mission of allMissions) {
  const ids = [mission.id];
  const extra = { missionId: mission.id, mode: EPISODE.review.some(item => item.id === mission.id) ? 'review' : 'story' };
  const say = FEEDBACK[mission.id];
  if (!say || ['success', 'actor', 'destination', 'bin'].some(kind => !say[kind]) || Boolean(mission.requires?.length) !== Boolean(say.order)) {
    throw new Error(`Feedback lines missing for mission: ${mission.id}`);
  }
  add(`mission-${mission.id}`, 'teacher', mission.text, 'mission', ids, extra);
  add(`help-${mission.id}`, 'teacher', mission.explanation, 'explanation', ids, extra);
  add(`feedback-${mission.id}-success`, mission.actor, say.success, 'feedback', ids, extra);
  add(`feedback-${mission.id}-actor`, mission.actor, say.actor, 'feedback', ids, extra);
  add(`feedback-${mission.id}-destination`, 'mongle', say.destination, 'feedback', ids, extra);
  add(`feedback-${mission.id}-bin`, mission.object === 'paper' ? 'teacher' : 'noya', say.bin, 'feedback', ids, extra);
  if (say.order) add(`feedback-${mission.id}-order`, 'yuzu', say.order, 'feedback', ids, extra);
}

export const VOICE_LINES = Object.freeze(lines);
export const VOICE_LINE_BY_ID = Object.freeze(byId);
export function voiceForDialogue(phase, actId, index) {
  const id = ['dialogue', ...(['intro', 'outro'].includes(phase) ? [actId] : []), phase, String(index + 1).padStart(2, '0')].join('-');
  return VOICE_LINE_BY_ID[id] ?? null;
}
export function voiceForMission(missionId, category = 'mission') {
  const prefix = category === 'explanation' || category === 'help' ? 'help' : 'mission';
  return VOICE_LINE_BY_ID[`${prefix}-${missionId}`] ?? null;
}
export function voiceForFeedback(mission, kind, destination) {
  if (kind === 'already') return VOICE_LINE_BY_ID[`feedback-already-${mission.actor}`];
  if (kind === 'help') return voiceForMission(mission.id, 'explanation');
  const suffix = kind === 'correct' ? 'success'
    : destination === 'bin' && mission.object === 'paper' ? 'bin'
      : kind === 'actor' ? 'actor'
        : kind === 'order' ? 'order'
          : destination === 'bin' ? 'bin' : 'destination';
  return VOICE_LINE_BY_ID[`feedback-${mission.id}-${suffix}`] ?? null;
}
