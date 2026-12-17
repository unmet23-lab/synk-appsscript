/**
 * Reading supplies the rules; the picture supplies a place to try them.
 * These are authored practice items, not calibrated TOPIK test items.
 */
export const STORY_VERSION = 'classroom-birthday-2';
// 친구 id. 2026-12-17 전 저장본에 남은 옛 id는 core.mjs의 LEGACY_ACTOR가 지금 id로 옮겨 읽는다.
export const ACTOR_IDS = Object.freeze(['yuzu', 'noya']);
export const PROP_IDS = Object.freeze(['snacks', 'paper', 'cake', 'ribbon', 'flowers', 'letter']);
export const DESTINATION_IDS = Object.freeze(['box', 'drawer', 'table', 'bin', 'shelf', 'board']);
export const INITIAL_SCENE = Object.freeze({
  snacks: 'table', paper: 'floor', cake: 'box',
  ribbon: 'floor', flowers: 'shelf', letter: 'drawer',
});

export const EPISODE = {
  id: 'classroom-birthday',
  version: STORY_VERSION,
  title: '선생님이 돌아왔다',
  subtitle: '선생님의 부탁을 읽고 친구들을 움직여요. 엉망인 교실에 비밀이 숨어 있어요.',
  opening: [
    { speaker: 'narrator', text: '쉬는 시간이 끝났어요. 그런데 교실이 엉망이에요. 과자와 종이가 여기저기 있어요.' },
    { speaker: 'mongle', text: '어? 복도에서 발소리가 들려! 누가 오는 걸까?' },
    { speaker: 'noya', text: '뭐… 이 정도는 금방 치우지. 어머, 발소리가 점점 가까워지네?' },
    { speaker: 'teacher', text: '어머나, 교실이 왜 이렇게 됐어?' },
    { speaker: 'yuzu', text: '아이고, 선생님이 오셨네요. 괜찮아요, 우리 천천히 정리해요.' },
  ],
  acts: [
    {
      id: 'cleanup', title: '01 · 엉망인 교실',
      subtitle: '누가, 무엇을, 어디에 놓을까요? 부탁을 잘 읽어 봐요.',
      intro: [
        { speaker: 'teacher', text: '유주야, 노야야! 수업 전에 교실부터 정리하자.' },
        { speaker: 'mongle', text: '어? 이 종이에 뭐가 쓰여 있어! 이것도 버려야 해?' },
        { speaker: 'teacher', text: '아니, 그 종이는 버리면 안 돼. 오늘 쓸 장식이거든.' },
      ],
      missions: [
        {
          id: 'cleanup-snacks', actor: 'yuzu', object: 'snacks', destination: 'box',
          text: '유주는 과자를 상자 안에 넣어 줘.',
          skill: '문장의 대상·위치 이해',
          explanation: '누가 옮겨요? 유주예요. 과자를 어디에 넣어요? 상자 안이에요.',
        },
        {
          id: 'cleanup-paper', actor: 'noya', object: 'paper', destination: 'drawer',
          text: '노야는 종이를 버리지 말고 서랍 안에 넣어 줘.',
          skill: '부정 표현과 지시 이해',
          explanation: '“버리지 말고”는 쓰레기통에 넣지 말라는 말이에요. 노야가 종이를 서랍 안에 넣어요.',
        },
      ],
      outro: [
        { speaker: 'noya', text: '후후, 금방 깨끗해졌네. …종이는 하나도 안 구겼어.' },
        { speaker: 'yuzu', text: '자, 모두 고생했어요. 어라, 종이에 하트 모양이 있네요.' },
        { speaker: 'mongle', text: '우와! 하트랑 별이야! 누가 이걸 만들었을까?' },
      ],
    },
    {
      id: 'clue', title: '02 · 누가 쓴 편지일까',
      subtitle: '무엇을 먼저 하는지 잘 봐요.',
      intro: [
        { speaker: 'teacher', text: '어머, 꽃도 있네? 이 꽃은 어디에 둘까?' },
        { speaker: 'yuzu', text: '꽃이 세 송이나 있네요. 천천히 보니까, 더 예뻐요.' },
        { speaker: 'mongle', text: '어? 서랍에 편지가 있어! 누가 쓴 걸까?' },
      ],
      missions: [
        {
          id: 'clue-flowers', actor: 'yuzu', object: 'flowers', destination: 'table',
          text: '유주는 꽃을 책상 위에 놓아 줘.',
          skill: '문장의 대상·위치 이해',
          explanation: '꽃은 유주가 옮겨요. 놓을 곳은 “책상 위”예요.',
        },
        {
          id: 'clue-letter', actor: 'noya', object: 'letter', destination: 'board',
          text: '꽃을 놓은 뒤, 노야는 편지를 칠판에 붙여 줘.',
          skill: '짧은 글의 행동 순서 이해',
          requires: ['clue-flowers'],
          explanation: '“꽃을 놓은 뒤”라고 했어요. 꽃이 먼저, 편지는 그다음이에요. 편지는 노야가 칠판에 붙여요.',
        },
      ],
      outro: [
        { speaker: 'narrator', text: '편지를 펼쳤어요. “선생님, 생일 축하해요!” 하고 쓰여 있어요.' },
        { speaker: 'teacher', text: '어머… 오늘이 내 생일인 걸 어떻게 알았어?' },
        { speaker: 'noya', text: '후후, 내가 준비했지. …사실 편지는 세 번이나 다시 썼어.' },
      ],
    },
    {
      id: 'surprise', title: '03 · 깜짝 생일 파티',
      subtitle: '파티 준비, 이제 마지막이에요.',
      intro: [
        { speaker: 'mongle', text: '우와! 깜짝 생일 파티였구나! 우리 같이 준비하자!' },
        { speaker: 'teacher', text: '그런데 케이크는 어디 있니?' },
        { speaker: 'noya', text: '케이크는 내가 숨겨 뒀지. 크림이 꽤 매력적이네. …먹지는 않았어.' },
      ],
      missions: [
        {
          id: 'surprise-cake', actor: 'noya', object: 'cake', destination: 'table',
          text: '노야는 케이크를 책상 위에 놓아 줘.',
          skill: '문장의 대상·위치 이해',
          explanation: '이번에는 노야가 옮겨요. 케이크는 책상 위에 놓아요.',
        },
        {
          id: 'surprise-ribbon', actor: 'yuzu', object: 'ribbon', destination: 'board',
          text: '케이크를 놓은 다음, 유주는 리본을 칠판에 붙여 줘.',
          skill: '짧은 글의 행동 순서 이해',
          requires: ['surprise-cake'],
          explanation: '“케이크를 놓은 다음”이니까 케이크가 먼저예요. 그다음 유주가 리본을 칠판에 붙여요.',
        },
      ],
      outro: [
        { speaker: 'yuzu', text: '자, 파티 준비가 다 됐어요. 선생님, 생일 축하해요.' },
        { speaker: 'mongle', text: '우와! 우리 교실이 파티장이 됐어!' },
      ],
    },
  ],
  ending: [
    { speaker: 'teacher', text: '교실이 엉망인 줄 알았는데… 다 나를 위한 거였구나. 정말 고마워.' },
    { speaker: 'noya', text: '후후, 내 작전이었지. …네가 도와줘서 더 멋졌네. 합격.' },
    { speaker: 'mongle', text: '같이 하니까 더 신나! 다음 파티도 같이 준비할까?' },
    { speaker: 'teacher', text: '파티가 끝나면 다시 치워야겠지? 이번에는 부탁이 조금 달라. 잘 읽어 봐.' },
  ],
  review: [
    {
      id: 'review-snacks', actor: 'noya', object: 'snacks', destination: 'shelf',
      text: '이번에는 노야가 과자를 선반 위에 놓아요.',
      skill: '새 문장의 대상·위치 이해',
      explanation: '이번에는 노야가 옮겨요. 아까는 상자였지만, 이번에는 선반 위예요.',
    },
    {
      id: 'review-paper', actor: 'yuzu', object: 'paper', destination: 'box',
      text: '유주는 종이를 서랍이 아니라 상자 안에 넣어요.',
      skill: '새 문장의 부정·변경 이해',
      explanation: '“서랍이 아니라 상자”라고 했어요. 유주가 종이를 상자 안에 넣어요.',
    },
    {
      id: 'review-cake', actor: 'yuzu', object: 'cake', destination: 'shelf',
      text: '과자를 옮긴 뒤, 유주는 케이크를 선반 위에 놓아요.',
      skill: '새 문장의 행동 순서 이해',
      requires: ['review-snacks'],
      explanation: '“과자를 옮긴 뒤”예요. 노야가 과자를 먼저 옮기고, 그다음 유주가 케이크를 선반 위에 놓아요.',
    },
  ],
};
