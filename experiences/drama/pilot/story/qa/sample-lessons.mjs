// 4화와 5화 재생기를 시험하는 작은 강의. 진짜 강의(world-lesson-s1e04.json, world-lesson-s1e05.json)가 아직 없거나 바뀌는 중일 때도 재생기의 꼴마다 한 번씩 돌려 본다.
// 공개판에는 싣지 않는다(시험과 캡처만 부른다).
//  · 말하는 줄(학생 줄, 고르기 후보, 방의 학생 칸, 처음 보는 대사)은 대사 은행의 진짜 줄을 쓴다: id, 대사, 듣는 사람, 녹음 상한이 은행 그대로라 판정이 진짜와 같다.
//  · 그 밖의 글(장면 이름, 지문, 상대 대사, 방의 말, 뜻)은 시험용으로 짧게 지었다. 이야기의 정본은 강의 원천(_src/content-ep04.mjs, content-ep05.mjs)이다.
//  · 몽골어 칸(mn, meaningMn)은 시험용 영어 글이다. 몽골어 대조의 대상이 아니고 화면 캡처에 쓰지 않는다.
//  · 사진은 이미 있는 2화와 3화 사진을, 방 멤버 얼굴은 인물표의 PULSE 얼굴(F12 등)을 쓴다. 소리는 없다(null).
import { CELLS, LESSON_VERSION } from '../lesson-shape.mjs';
import { 자리사람 } from '../../../s1/인물표.mjs';

const T = (ko, en) => ({ ko, en, mn: en });
const L = (text, meaning) => ({ text, meaning, meaningMn: meaning });
const still = (ep, n) => `media/ep0${ep}-still-${n}.webp`;
const SEAT_HEADS = { leader: '리더', visual: '비주얼', maknae: '막내', partner: '상대역' };

/**
 * 시험용 강의 파일 하나. base는 3화 강의 파일(world-lesson-s1e03.json)이다: 말하는 사람, 되묻기, 코치 말, 표지를 빌려 쓴다.
 * bank는 대사 은행(줄 id → 은행 줄)이다. 고칠 것이 있으면 patch(강의 파일)로 고쳐 돌려준다.
 */
export function sampleLesson(ep, { base, bank }) {
  const say = (id, { meaning = `(test) ${id}`, blanks, skill = 'ko.speaking.ask', difficulty = 2, reaskBy = 'harin', ...rest } = {}) => {
    const line = bank.get(id);
    if (!line) throw new Error(`대사 은행에 없는 줄: ${id}`);
    const text = line.line, keep = blanks ?? [text.split(/\s+/u)[0].replace(/[,.!?]+$/u, '')];
    for (const b of keep) if (!text.includes(b)) throw new Error(`${id}의 빈칸 「${b}」이 대사에 없다`);
    return { type: 'student', id, ...L(text, meaning), skill, difficulty, to: line.to, modelAudio: null, blanks: keep, reaskBy, answerSec: line.answerSec, reviewed: line.review.status === 'passed', ...rest };
  };
  // 말하는 한 판(고르기 후보, 방의 칸): 줄의 꼴 가운데 판정과 기록에 닿는 칸만
  const form = (id, opts) => { const { type, reaskBy, ...one } = say(id, opts); return one; };
  const actor = (id, speaker, text, meaning, more = {}) => ({ type: 'actor', id, speaker, ...L(text, meaning), audio: null, ...more });
  const review = (n, goal) => ({
    n, id: `${ep}.${n}`, title: T('한 번 더', 'One more time'), place: T('이야기가 끝난 뒤', 'After the story'), still: still(3, '01'), kind: 'review', goal,
    candidates: [1, 2, 3, 4, 5].map((k) => { const line = bank.get(`${ep}-t${k}`); return { id: line.id, prompt: T(`(시험) 처음 보는 상황 ${k}`, `(test) A new situation ${k}`), skill: 'ko.speaking.ask', difficulty: 2, to: line.to, answerSec: line.answerSec, reviewed: line.review.status === 'passed' }; }),
  });
  const reveals = Object.fromEntries([1, 2, 3, 4, 5].map((k) => [`${ep}-t${k}`, { text: bank.get(`${ep}-t${k}`).line, modelAudio: null }]));
  const scene = (n, title, place, pic, items, more = {}) => ({ n, id: `${ep}.${n}`, title, place, still: pic, kind: 'story', items, ...more });

  const lesson = {
    ...base.lesson, id: ep, tag: `EP.0${ep.at(-1)}`, kicker: `Episode 0${ep.at(-1)}`,
    speakers: { ...base.lesson.speakers, mom: { name: T('엄마', 'Mom'), label: 'Mom' }, doctor: { name: T('의사', 'Doctor'), label: 'Doctor' } },
    reasks: { ...base.lesson.reasks, doctor: base.lesson.reasks.customer },
  };
  if (ep === 's1e04') {
    Object.assign(lesson, {
      title: T('아픈 날', 'Sick day'), goalLine: 's1e04-1',
      card: { ...base.lesson.card, lines: base.lesson.card.lines.slice(0, 3) },
      scenes: [
        scene(1, T('열', 'Fever'), T('기숙사 방', 'Dorm room'), still(3, '01'), [
          { type: 'screen', id: 'mom-call', view: 'call', caller: T('엄마', 'Mom'), lines: [T('(엄마가 고향 말로 묻는다) 목소리가 왜 그래? 어디 아파?', '(Mom asks in your home language) Why do you sound like that? Are you sick?')] },
          actor('mom-1', 'mom', '밥은 먹었어?', 'Did you eat?', { phone: true }),
          { type: 'self', id: 'mom-lie', ...L('응, 먹었어.', 'Yeah, I ate.'), audio: null, how: T('목이 잠긴 채로', 'With a hoarse voice') },
          { type: 'screen', id: 'harin-dm', view: 'chat', kind: 'dm', room: T('하린', 'Harin'), messages: [{ from: 'harin', ...L('내일 3시 잊지 마!', 'Don\'t forget, three o\'clock tomorrow!') }] },
          { type: 'stage', id: 'inner-1', inner: L('괜찮아. 3시까지는 나을 거야.', 'It\'s fine. I\'ll be better by three.') },
        ]),
        scene(2, T('병원', 'The clinic'), T('학교 앞 병원', 'Clinic by the school'), still(3, '07'), [
          actor('doctor-1', 'doctor', '어디가 불편해서 왔어요?', 'What brings you in today?'),
          say('s1e04-1', { meaning: 'I\'ve had a fever and a sore throat since last night.', blanks: ['열이 나고', '목이 아파요'], reaskBy: 'doctor', skill: 'ko.speaking.describe' }),
          actor('doctor-2', 'doctor', '기침도 해요?', 'Do you have a cough too?'),
          say('s1e04-2', { meaning: 'I don\'t cough, but my throat hurts when I swallow water.', blanks: ['삼킬 때'], reaskBy: 'doctor', skill: 'ko.speaking.describe' }),
        ]),
        scene(3, T('2차 오디션', 'Round 2'), T('대기실', 'Waiting room'), still(2, '05'), [
          actor('jung-1', 'jung', '다음 연습은 언제 할 수 있어요?', 'When can you do the next practice?'),
          say('s1e04-a1', { meaning: 'I have the clinic on Monday and a test on Thursday. So let\'s do it tomorrow.', blanks: ['그러니까'], reaskBy: 'harin' }),
          actor('harin-1', 'harin', '내가 늦으면 어떡해?', 'What if I\'m late?'),
          say('s1e04-a2', { meaning: 'If you\'re late, I\'ll start practicing by myself first.', blanks: ['먼저'], reaskBy: 'harin' }),
        ]),
        scene(4, T('밤 연습실', 'The practice room at night'), T('연습실 유리벽 앞', 'Outside the glass wall'), still(3, '16'), [
          { type: 'actor', id: 'leader-far', far: true, byTeam: { rivet: { speaker: 'leader-rivet', ...L('한 번만 더 맞춰 보자.', 'Let\'s run it one more time.'), audio: null }, noctin: { speaker: 'leader-noctin', ...L('한 번만 더 맞춰 보자.', 'Let\'s run it one more time.'), audio: null } } },
          { type: 'screen', id: 'script-margin', view: 'script', lines: [{ role: 'line', ...L('아직은 모든 게 낯설지만, 곧 익숙해지겠죠.', 'Everything still feels new, but I\'ll get used to it soon.') }], margin: [{ by: 'jung', ...L('천천히, 내 말처럼.', 'Slowly, like your own words.') }] },
          say('s1e04-a3', { meaning: 'Everything still feels new, but I\'ll get used to it soon.', blanks: ['낯설지만'], take: true, reaskBy: 'jung' }),
        ]),
        scene(5, T('만두와 명단', 'Dumplings and the list'), T('동아리방', 'Club room'), still(3, '13'), [
          actor('seoha-1', 'seoha', '이번엔 꼭 먹고 가요.', 'This time, make sure you eat before you go.'),
          say('s1e04-6', { meaning: 'I will! I really wanted to eat that day too.', blanks: ['먹을 거예요'], reaskBy: 'seoha' }),
        ]),
        review(6, 's1e04-1'),
      ],
    });
  } else if (ep === 's1e05') {
    const members = Object.fromEntries(['rivet', 'noctin'].map((team) => [team, Object.fromEntries(Object.entries(SEAT_HEADS).map(([seat, head]) => {
      const p = 자리사람(team, head);
      return [seat, { name: T(p.이름, p.영어), face: `media/${p.pulse}.webp` }];
    }))]));
    const cells = (id, meaning, blanks, from) => {
      const byCell = Object.fromEntries(CELLS.map((key) => [key, form(`${id}:${key}`, { meaning, blanks })]));
      const first = byCell[CELLS[0]];
      return { type: 'student', ...first, id, skill: 'ko.speaking.reply', difficulty: 2, to: bank.get(`${id}:${CELLS[0]}`).to, room: true, from, reaskBy: from, byCell };
    };
    const room = (id, message, more = {}) => ({ type: 'screen', id, view: 'room', ...more, message });
    const pickLine = say('s1e05-a3', { meaning: 'I don\'t know much yet. That\'s why every day is fun.', blanks: ['아직'], take: true, reaskBy: 'harin' });
    Object.assign(lesson, {
      title: T('봄 축제', 'Spring festival'), goalLine: 's1e05-2', members,
      card: { ...base.lesson.card, lines: [...base.lesson.card.lines, base.lesson.card.lines[0]].slice(0, 5) },
      reasks: { ...lesson.reasks, ...Object.fromEntries(Object.keys(SEAT_HEADS).map((seat) => [seat, [{ text: '응? 다시 써 줘.' }, { text: '한 번만 더!' }, { text: '천천히 써도 돼.' }]])) },
      scenes: [
        scene(1, T('노래방', 'Karaoke'), T('학교 앞 노래방', 'Karaoke by the school'), still(3, '01'), [
          actor('seoha-1', 'seoha', '노래방은 와 봤어요?', 'Have you been to a karaoke room?'),
          say('s1e05-1', { meaning: 'It\'s my first Korean karaoke. I\'ve been with friends back home.', blanks: ['처음이에요'], reaskBy: 'seoha' }),
        ]),
        scene(2, T('최종 심사', 'Final round'), T('심사장', 'Audition hall'), still(2, '05'), [
          { type: 'stage', id: 'final-read', caption: T('원래 대사를 읽는다.', 'You read the original line.') },
          actor('jung-1', 'jung', '대사는 어때요?', 'How\'s the line?'),
          say('s1e05-a1', { meaning: 'The student\'s line feels a bit stiff. I want to change it to words I really use.', blanks: ['어색해요'], reaskBy: 'jung' }),
          actor('harin-1', 'harin', '글로는 괜찮지 않아?', 'Isn\'t it fine on paper?'),
          say('s1e05-a2', { meaning: 'It\'s natural on paper. But real students say it short. I know, I\'ve done it.', blanks: ['자연스러워'], reaskBy: 'harin' }),
          { type: 'screen', id: 'script-1', view: 'script', lines: [{ role: 'line', ...L('서울 생활은 매우 만족스럽습니다.', 'I am very satisfied with life in Seoul.') }] },
          actor('harin-2', 'harin', '서울, 어때요?', 'So, how\'s Seoul?'),
          { ...pickLine, pick: T('어느 대사로 고칠까요?', 'Which line will you use?'), candidates: [
            form('s1e05-a3', { meaning: 'I don\'t know much yet. That\'s why every day is fun.', blanks: ['아직'] }),
            form('s1e05-a3-c2', { meaning: 'I\'m still clumsy. But today is better than yesterday.', blanks: ['서툴러요'] }),
            form('s1e05-a3-c3', { meaning: 'I get lost a lot. So I find a new road every day.', blanks: ['길을'] }),
          ] },
          actor('harin-3', 'harin', '…이게 더 너 같네.', '...This sounds more like you.'),
          { type: 'screen', id: 'script-2', view: 'script', lines: [{ role: 'struck', ...L('서울 생활은 매우 만족스럽습니다.', 'I am very satisfied with life in Seoul.') }, { role: 'revised', of: 's1e05-a3', ...L('아직 잘 몰라요. 그래서 매일 재밌어요.', 'I don\'t know much yet. That\'s why every day is fun.') }],
            margin: [{ by: 'jung', ...L('이 줄로 갑니다.', 'We\'ll go with this line.') }] },
        ]),
        scene(3, T('약속', 'The promise'), T('복도', 'Hallway'), still(3, '07'), [
          { type: 'stage', id: 'inner-1', inner: L('비가 오면 어떻게 하지?', 'What happens if it rains?') },
          actor('seoha-2', 'seoha', '비 오면 공연은 미뤄요.', 'If it rains, the show gets pushed back.'),
          say('s1e05-2', { meaning: 'Oh, I thought you acted even if it rained.', blanks: ['줄 알았어요'], reaskBy: 'seoha' }),
        ]),
        scene(4, T('만두', 'Dumplings'), T('축제 부스', 'Festival booth'), still(3, '13'), [
          actor('customer-1', 'customer', '이건 무슨 음식이에요?', 'What food is this?'),
          say('s1e05-3', { meaning: 'Everyone back home makes it together on holidays. Please try some.', blanks: ['드셔 보세요'], reaskBy: 'customer' }),
          actor('chair-1', 'chair', '장부 맞았어요!', 'The books add up!'),
          say('s1e05-4', { meaning: 'Thanks to you the books added up too. Thank you!', blanks: ['덕분에'], reaskBy: 'chair' }),
        ]),
        scene(5, T('공연장 입구', 'At the hall doors'), T('공연장 입구', 'Hall entrance'), still(2, '01'), [
          actor('customer-2', 'customer', '이 표로 들어가면 돼요?', 'Can I go in with this ticket?'),
          say('s1e05-5', { meaning: 'This is for the 5 p.m. show, right? Go in through this door.', blanks: ['이쪽 문으로'], reaskBy: 'customer' }),
          actor('jung-pass', 'jung', '합격입니다. 축하해요.', 'You passed. Congratulations.', { phone: true, event: 'pass' }),
          { type: 'actor', id: 'harin-bridge', speaker: 'harin', bridge: { toIdol: { ...L('결국 무대로 가는구나.', 'So you\'re going to the stage after all.'), audio: null }, toActor: { ...L('결국 카메라 앞이구나.', 'So it\'s in front of the camera after all.'), audio: null } } },
          { type: 'stage', id: 'season-goal', goal: true, byDream: { idol: T('봄 축제 무대에서 팀과 함께 데뷔하기', 'Debut with my team on the spring festival stage'), actor: T('「안녕, 서울」 첫 촬영 끝까지 해내기', 'Make it through the first shoot of "Hello, Seoul"') } },
        ]),
        scene(6, T('국제처', 'International office'), T('국제처 앞', 'International office'), still(3, '07'), [
          { type: 'actor', id: 'office-1', byDream: { idol: { speaker: 'seoha', ...L('연습 때문에 수업 빠지면 안 돼요.', 'You can\'t miss class for practice.'), audio: null }, actor: { speaker: 'seoha', ...L('촬영 때문에 수업 빠지면 안 돼요.', 'You can\'t miss class for the shoot.'), audio: null } } },
          say('s1e05-7', { meaning: 'Yes, I will never miss class.', blanks: ['절대'], reaskBy: 'seoha' }),
          actor('elder-1', 'customer', '엘리베이터가 어디 있어요?', 'Where is the elevator?'),
          say('s1e05-6', { meaning: 'The elevator is at the far end. I\'ll take you there.', blanks: ['모셔다 드릴게요'], reaskBy: 'customer' }),
        ]),
        scene(7, T('그날 밤의 방', 'The group chat that night'), T('기숙사 방', 'Dorm room'), still(3, '01'), [
          { type: 'stage', id: 's1e05-r0', caption: T('밤 열한 시, 휴대폰이 울린다.', 'Eleven at night, your phone buzzes.') },
          room('s1e05-r1', { kind: 'invite', byTeam: { rivet: L('카린 님이 {이름} 님을 초대했습니다.', 'Karin invited {name}.'), noctin: L('태혁 님이 {이름} 님을 초대했습니다.', 'Taehyuk invited {name}.') } },
            { names: { idol: { rivet: T('리벳', 'RIVET'), noctin: T('녹틴', 'NOCTIN') }, actor: T('「안녕, 서울」 출연진', '"Hello, Seoul" cast') }, members: { from: 4, to: 5 } }),
          room('s1e05-r2', { kind: 'notice', from: 'leader', title: T('우리 약속', 'Our promises'), ...L('연습실 약속\n1. 늦으면 미리 말하기\n2. 밥은 꼭 먹기', 'Practice room promises\n1. Say so early if you\'ll be late\n2. Always eat'),
            byDream: { actor: L('촬영장 약속\n1. 늦으면 미리 말하기\n2. 밥은 꼭 먹기', 'Set promises\n1. Say so early if you\'ll be late\n2. Always eat') } }),
          room('s1e05-r3', { kind: 'bubble', from: 'leader', ...L('{이름}, 환영해! 내일 3시에 보자.', 'Welcome, {name}! See you at three tomorrow.') }),
          cells('s1e05-8', 'Nice to meet you all! I\'ll be there at three tomorrow.', ['잘 부탁드려요'], 'leader'),
          room('s1e05-r4', { kind: 'bubble', from: 'leader', ...L('좋아. 연습실은 3층이야.', 'Great. The practice room is on the third floor.'), byDream: { actor: L('좋아. 촬영장은 3층이야.', 'Great. The set is on the third floor.') } }),
          room('s1e05-r5', { kind: 'bubble', from: 'maknae', ...L('우리 동갑이래! 말 놓을래?', 'We\'re the same age! Want to drop the formal speech?') }),
          cells('s1e05-9', 'Sure, let\'s talk casually!', ['말 놓자'], 'maknae'),
          room('s1e05-r6', { kind: 'bubble', from: 'maknae', ...L('앗싸!', 'Yay!') }),
          room('s1e05-r7', { kind: 'card', from: 'visual', title: T('「안녕, 서울」 대본 1권', '"Hello, Seoul" script, vol. 1'), ...L('주연 {이름}\n학교 방송국 6부작 웹드라마', 'Starring {name}\nA six-part web drama by the school station') }),
          room('s1e05-r8', { kind: 'bubble', from: 'visual', ...L('대본 먼저 보내 줄게.', 'I\'ll send you the script first.') }),
          cells('s1e05-10', 'I\'ll read the script properly before tomorrow.', ['대본'], 'visual'),
          room('s1e05-r9', { kind: 'bubble', from: 'visual', ...L('좋아.', 'Good.') }),
          room('s1e05-r10', { kind: 'bubble', from: 'partner', ...L('내가 상대역이야. 잘 맞춰 보자.', 'I\'m your scene partner. Let\'s work well together.') }),
          cells('s1e05-11', 'Sounds good. Shall we go over it together after practice tomorrow?', ['맞춰 볼까요'], 'partner'),
          room('s1e05-r11', { kind: 'bubble', from: 'partner', ...L('그래, 내일 봐!', 'Sure, see you tomorrow!') }),
          { type: 'fragment', id: 'member-color', fragment: 'color', colors: [{ id: 'coral', name: T('코랄', 'Coral'), hex: '#FB7185' }, { id: 'lemon', name: T('레몬', 'Lemon'), hex: '#FDE047' }, { id: 'lime', name: T('라임', 'Lime'), hex: '#A3E635' }] },
        ], { roomScene: { id: 's1e05.room', lines: [['s1e05-r1', '방알림'], ['s1e05-r2', '공지'], ['s1e05-r3', '방'], ['s1e05-8', '학생'], ['s1e05-r4', '방'], ['s1e05-r5', '방'], ['s1e05-9', '학생'], ['s1e05-r6', '방'],
          ['s1e05-r7', '카드'], ['s1e05-r8', '방'], ['s1e05-10', '학생'], ['s1e05-r9', '방'], ['s1e05-r10', '방'], ['s1e05-11', '학생'], ['s1e05-r11', '방']].map(([id, kind]) => ({ id, kind })) } }),
        review(8, 's1e05-2'),
      ],
    });
  } else throw new Error(`시험용 강의가 없는 화: ${ep}`);
  return { version: LESSON_VERSION, ep, linesVersion: base.linesVersion, lesson, reveals };
}
