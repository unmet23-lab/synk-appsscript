// 2화부터 5화까지 재생의 화면 글(한국어, 영어, 몽골어). 대사와 뜻, 지문은 강의(world-lesson-<화>.json)에 있고 여기에는 단추와 안내만 둔다.
// 화마다 다른 글은 아래 EPISODE_WORDS에 따로 적는다. WORDS는 여러 화가 함께 쓰는 글과 2화의 글이다.
// 4화와 5화에 더한 글(장 261219-LIFE-seoul-drama-ep4-5-play의 「새로 그리는 것」): 통화 화면, 대본 한 쪽, 유리벽 너머, 해 보는 30초, 시즌 목표, 방, 멤버 색, 합격 뒤 저장이 막혔을 때.
// 1화와 같은 뜻의 글(다음으로, 다시 듣기, 이 대사는 넘어가기, 오늘 기록 …)은 strings.mjs의 것을 그대로 쓴다.
// 규칙: 급 이름, 점수, 내부 말, 가운뎃점, 줄표를 쓰지 않는다. 저장이 끝나기 전에는 저장했다고 말하지 않는다.

// 「로」와 「으로」: 받침이 없거나 ㄹ 받침이면 「로」(코랄로, 라임으로).
const ro = (word) => { const c = String(word).charCodeAt(String(word).length - 1) - 0xac00; return c >= 0 && c < 11172 && c % 28 !== 0 && c % 28 !== 8 ? '으로' : '로'; };

const ko = {
  start: '2화 시작하기',
  recap: '지난 이야기',
  resume: '이어서 하기',
  resumeLead: '지난번에 이 장면까지 왔어요. 이 장면의 처음부터 이어서 해요.',
  opening: '내 기록을 확인하고 있어요',

  showMeaning: '뜻 보기',
  left: (n) => `${n}번 남음`,
  noneLeft: '세 번 다 썼어요',
  justHeard: '방금 들은 말',
  unread: '안 읽음',
  notice: '게시판에 붙은 종이',
  postit: '방문에 붙은 쪽지',
  fridge: '기숙사 냉장고 문',
  onCall: '통화 중',
  far: '유리벽 너머',
  take: '해 보는 30초',
  call: '걸려 온 전화',
  script: '대본',
  revised: '고친 줄',
  pickLead: '대사를 눌러 고르면 그 대사로 말해요.',
  seasonGoal: '시즌 목표',
  members: (n) => `${n}명`,
  roomNotice: '공지',
  colorHead: '멤버 색',
  colorTitle: '내 멤버 색을 골라요',
  colorHelp: '한 번 고르면 바꿀 수 없어요. 축제 날 객석 응원봉이 이 색으로 켜져요.',
  colorFirst: '색을 먼저 골라요',
  colorPick: (name) => `${name}${ro(name)} 정하기`,
  colorDone: '이 색으로 정했어요. 바꿀 수 없어요.',
  colorTaken: '이미 정한 멤버 색이 있어요. 그 색 그대로 가요.',
  doorFail: { pass: '최종 심사 결과를 내 기록에 저장하지 못했어요.', room: '방에 들어간 것을 내 기록에 저장하지 못했어요.', roomDone: '방의 첫 대화를 내 기록에 저장하지 못했어요.', color: '멤버 색을 내 기록에 저장하지 못했어요.' },
  doorLead: '저장해야 다음 장면으로 갈 수 있어요.',

  restTitle: '오디션이 끝났어요',
  restSaved: '여기까지 저장했어요. 쉬었다 오면 다음 장면부터 이어져요.',
  restNotYet: '아직 저장하지 못했어요. 지금 쉬면 오디션을 다시 하게 될 수도 있어요.',
  rest: '여기서 쉬어 가기',

  stuckTitle: '막혔던 한 줄',
  stuckPast: { ending: '전에 말끝이 달랐던 대사예요.', length: '전에 짧게 끝났던 대사예요.', missing: '전에 빠진 말이 있던 대사예요.' },
  stuckLead: '상대가 먼저 말해요. 이어서 이 대사를 다시 해 봐요.',
  goalLead: '교수님께 건넨 인사를 한 번 더 해 봐요. 뜻은 그대로 두고 내 말로 바꿔도 좋아요.',
  goalHint: '예: 「식사하셨어요?」를 「식사는 하셨어요?」로 바꿔 봐요.',
  notePolite: '이 대사는 끝에 \'요\'를 붙여 말해요.',
  noteFormal: '이 대사는 \'-요\'나 \'-습니다\'로 끝내요.',
  notePlain: '친구에게는 \'요\'를 빼고 편하게 말해 봐요.',
  noteCheck: '받아쓰기가 틀렸을 수도 있어요. 내 녹음을 들어 보고 확인해 봐요.',

  newTitle: '처음 보는 대사',
  againTitle: '다시 해 보는 대사',
  itemPass: '받아 적은 글에서 이 상황에 꼭 필요한 말을 찾았어요. 자동 규칙으로 본 것이고, 교사 평가는 아니에요.',
  itemMissing: '받아 적은 글에서는 이 상황에 필요한 말이 다 보이지 않았어요. 위 상황을 다시 읽고 한 번 더 말해 보거나, 모범을 볼 수 있어요.',
  itemReadAlong: '녹음 없이 이 상황에 맞는 말을 소리 내어 해 본 뒤 「다음으로」를 눌러요.',
  itemHint: '모범을 보면 이번 대사는 「도움 받고 연습함」으로 기록돼요.',

  saving: '저장하고 있어요',
  savedAccount: '계정에 저장했어요.',
  savedDevice: '이 기기에 저장했어요. 연결되면 계정에 저장돼요.',
  notSaved: '아직 저장하지 못했어요.',
  saveAgain: '다시 저장하기',
  // 5화 마침이 모자란 까닭(통로 finish의 reason). 그 장면으로 되돌아가 다시 하게 한다
  joinWhy: { 합격없음: '최종 심사 결과가 내 기록에 없어서 5화를 마치지 못했어요.', 초대없음: '방에 들어간 것이 내 기록에 없어서 5화를 마치지 못했어요.', 첫대화없음: '방의 첫 대화가 내 기록에 없어서 5화를 마치지 못했어요.', 멤버색없음: '멤버 색이 내 기록에 없어서 5화를 마치지 못했어요.' },
  joinLead: '그 장면을 다시 하면 기록에 남고, 그다음 5화를 마칠 수 있어요.',
  sceneBack: (title) => `「${title}」 다시 하기`,
  saveWhy: { 저장충돌: '다른 곳에서 같은 기록을 먼저 고쳤어요. 다시 저장해 주세요.', 지원서없음: '저장된 지원서를 찾지 못했어요. 다시 저장해 주세요.', 그밖: '잠시 뒤에 다시 저장해 주세요.' },

  spokenNow: (n) => `이번에 소리 내어 말한 대사 ${n}줄`,
  newDone: (n) => `처음 보는 대사 ${n}줄을 내 말로 말했어요`,
  againDone: (n) => `다시 해 보는 대사 ${n}줄을 내 말로 말했어요`,
  newNot: '새 대사는 소리 내어 말하지 않았어요',

  stop: {
    통로없음: '내 기록에 연결하지 못해서 2화를 시작하지 못했어요. 내 길에서 다시 열어 주세요.',
    '1화안마침': '1화를 마치면 2화가 열려요.',
    불러오는중: '내 기록을 아직 불러오고 있어요. 잠시 뒤에 다시 열어 주세요.',
    고를것있음: '기록이 두 곳에 있어요. 어느 기록으로 이어 갈지 먼저 골라 주세요.',
    읽지못함: '내 기록을 읽지 못했어요. 잠시 뒤에 다시 열어 주세요.',
    저장못함: '지금은 저장할 수 없어서 2화를 시작하지 못했어요. 잠시 뒤에 다시 열어 주세요.',
    계정바뀜: '로그인한 계정이 바뀌었어요. 내 길에서 다시 열어 주세요.',
    지원서못받음: '지원서를 불러오지 못했어요. 다시 시도하면 이 장면의 처음부터 이어져요.',
  },
};

const en = {
  start: 'Start Episode 2',
  recap: 'Previously',
  resume: 'Continue',
  resumeLead: 'You got to this scene last time. You\'ll pick up from the start of it.',
  opening: 'Checking your record',

  showMeaning: 'Show meaning',
  left: (n) => `${n} left`,
  noneLeft: 'All three used',
  justHeard: 'What you just heard',
  unread: 'Unread',
  notice: 'Paper on the notice board',
  postit: 'Note on your door',
  fridge: 'The dorm fridge door',
  onCall: 'On the phone',
  far: 'Behind the glass',
  take: 'A 30-second try',
  call: 'Incoming call',
  script: 'Script',
  revised: 'Rewritten line',
  pickLead: 'Tap a line to choose it. You\'ll say that line.',
  seasonGoal: 'Season goal',
  members: (n) => `${n} ${n === 1 ? 'member' : 'members'}`,
  roomNotice: 'Notice',
  colorHead: 'Member color',
  colorTitle: 'Choose your member color',
  colorHelp: 'Once you choose, you can\'t change it. On festival day, the audience\'s light sticks will glow in this color.',
  colorFirst: 'Choose a color first',
  colorPick: (name) => `Choose ${name}`,
  colorDone: 'This is your color now. It can\'t be changed.',
  colorTaken: 'You already chose a member color. We\'ll keep that one.',
  doorFail: { pass: 'We couldn\'t save your final round result to your record.', room: 'We couldn\'t save that you joined the group chat to your record.', roomDone: 'We couldn\'t save your first chat in the group to your record.', color: 'We couldn\'t save your member color to your record.' },
  doorLead: 'It needs to be saved before you can go on to the next scene.',

  restTitle: 'The audition is over',
  restSaved: 'Saved up to here. When you come back, you\'ll start from the next scene.',
  restNotYet: 'Not saved yet. If you stop now, you may have to do the audition again.',
  rest: 'Take a break here',

  stuckTitle: 'The line that got you stuck',
  stuckPast: { ending: 'Earlier, this line ended differently.', length: 'Earlier, this line stopped short.', missing: 'Earlier, some words were missing from this line.' },
  stuckLead: 'The other person speaks first. Then you say this line again.',
  goalLead: 'Say your greeting to the professor one more time. Keep the meaning, and feel free to use your own words.',
  goalHint: 'e.g. change 「식사하셨어요?」 to 「식사는 하셨어요?」.',
  notePolite: 'This line ends with \'요\'.',
  noteFormal: 'End this line with \'-요\' or \'-습니다\'.',
  notePlain: 'With a friend, drop the \'요\' and keep it casual.',
  noteCheck: 'The transcript could be wrong. Play your recording to check.',

  newTitle: 'A line you haven\'t seen',
  againTitle: 'A line to try again',
  itemPass: 'The transcript included the words this situation needs. This is an automatic rule check, not a teacher\'s assessment.',
  itemMissing: 'The transcript didn\'t include everything this situation needs. Reread the situation and try again, or look at the model.',
  itemReadAlong: 'Say what you would say in this situation out loud, then press "Next".',
  itemHint: 'If you see the model, this line is recorded as "practised with help".',

  saving: 'Saving',
  savedAccount: 'Saved to your account.',
  savedDevice: 'Saved on this device. It will be saved to your account when you\'re back online.',
  notSaved: 'Not saved yet.',
  saveAgain: 'Save again',
  joinWhy: { 합격없음: 'Your final round result isn\'t in your record, so Episode 5 couldn\'t finish.', 초대없음: 'Joining the group chat isn\'t in your record, so Episode 5 couldn\'t finish.', 첫대화없음: 'Your first group chat conversation isn\'t in your record, so Episode 5 couldn\'t finish.', 멤버색없음: 'Your member color isn\'t in your record, so Episode 5 couldn\'t finish.' },
  joinLead: 'Play that scene again to save it, and then you can finish Episode 5.',
  sceneBack: (title) => `Replay "${title}"`,
  saveWhy: { 저장충돌: 'The same record was changed somewhere else first. Please save again.', 지원서없음: 'We couldn\'t find your saved application. Please save again.', 그밖: 'Please save it again in a moment.' },

  spokenNow: (n) => `${n} ${n === 1 ? 'line' : 'lines'} spoken out loud this time`,
  newDone: (n) => `You said ${n} ${n === 1 ? 'line' : 'lines'} you hadn't seen before in your own words`,
  againDone: (n) => `You said ${n} ${n === 1 ? 'line' : 'lines'} again in your own words`,
  newNot: 'You didn\'t say the new lines out loud',

  stop: {
    통로없음: 'We couldn\'t connect to your record, so Episode 2 didn\'t start. Please open it again from My road.',
    '1화안마침': 'Episode 2 opens when you finish Episode 1.',
    불러오는중: 'Your record is still loading. Please open it again in a moment.',
    고를것있음: 'You have records in two places. Please choose which one to continue first.',
    읽지못함: 'We couldn\'t read your record. Please open it again in a moment.',
    저장못함: 'We can\'t save right now, so Episode 2 didn\'t start. Please open it again in a moment.',
    계정바뀜: 'The signed-in account has changed. Please open it again from My road.',
    지원서못받음: 'We couldn\'t load the application. Try again and you\'ll pick up from the start of this scene.',
  },
};

const mn = {
  start: '2-р ангийг эхлүүлэх',
  recap: 'Өмнөх ангид',
  resume: 'Үргэлжлүүлэх',
  resumeLead: 'Та өмнө нь энэ үзэгдэл хүртэл үзсэн. Энэ үзэгдлийн эхнээс үргэлжлүүлнэ.',
  opening: 'Таны бүртгэлийг шалгаж байна',

  showMeaning: 'Утгыг харах',
  left: (n) => `Үлдсэн эрх: ${n}`,
  noneLeft: 'Гурван удаагийн эрхээ ашигласан',
  justHeard: 'Дөнгөж сая сонссон үг',
  unread: 'Уншаагүй',
  notice: 'Зарлалын самбар дээрх хуудас',
  postit: 'Хаалган дээрх тэмдэглэл',
  fridge: 'Дотуур байрны хөргөгчийн хаалга',
  onCall: 'Утсаар ярьж байна',
  far: 'Шилэн ханын цаанаас',
  take: '30 секундийн туршилт',
  call: 'Ирж буй дуудлага',
  script: 'Жүжгийн зохиол',
  revised: 'Зассан мөр',
  pickLead: 'Хэлэх өгүүлбэрээ дарж сонгоорой. Дараа нь сонгосон өгүүлбэрээ хэлээрэй.',
  seasonGoal: 'Улирлын зорилго',
  members: (n) => `${n} гишүүн`,
  roomNotice: 'Мэдэгдэл',
  colorHead: 'Гишүүний өнгө',
  colorTitle: 'Гишүүний өнгөө сонгоорой',
  colorHelp: 'Нэг сонгосны дараа солих боломжгүй. Наадмын өдөр үзэгчдийн гэрэлт саваа энэ өнгөөр гэрэлтэнэ.',
  colorFirst: 'Эхлээд өнгөө сонгоорой',
  colorPick: (name) => `${name} өнгийг сонгох`,
  colorDone: 'Энэ өнгийг сонголоо. Солих боломжгүй.',
  colorTaken: 'Та гишүүний өнгөө аль хэдийн сонгосон байна. Сонгосон өнгө тань хэвээр үлдэнэ.',
  doorFail: { pass: 'Эцсийн шатны үр дүнг таны бүртгэлд хадгалж чадсангүй.', room: 'Бүлгийн чатад нэгдсэн мэдээллийг таны бүртгэлд хадгалж чадсангүй.', roomDone: 'Бүлгийн чат дахь анхны яриаг таны бүртгэлд хадгалж чадсангүй.', color: 'Гишүүний өнгийг таны бүртгэлд хадгалж чадсангүй.' },
  doorLead: 'Хадгалсны дараа дараагийн үзэгдэл рүү шилжинэ.',

  restTitle: 'Шалгаруулалт дууслаа',
  restSaved: 'Энд хүртэл хадгаллаа. Буцаж ирэхэд дараагийн үзэгдлээс үргэлжилнэ.',
  restNotYet: 'Одоохондоо хадгалж чадаагүй байна. Одоо завсарлавал шалгаруулалтаа дахин хийх болж магадгүй.',
  rest: 'Энд завсарлах',

  stuckTitle: 'Түгдэрч хэлсэн нэг өгүүлбэр',
  stuckPast: { ending: 'Өмнө нь энэ өгүүлбэрийг өөр төгсгөлтэй хэлсэн.', length: 'Өмнө нь энэ өгүүлбэрийг дутуу хэлсэн.', missing: 'Өмнө нь энэ өгүүлбэрийн зарим үгийг орхисон.' },
  stuckLead: 'Нөгөө хүн эхэлж ярина. Дараа нь та энэ өгүүлбэрээ дахин хэлээрэй.',
  goalLead: 'Багшид хэлсэн мэндчилгээгээ дахин нэг удаа хэлээрэй. Утгыг нь хэвээр үлдээгээд өөрийн үгээр хэлж болно.',
  goalHint: 'Жишээ нь: «식사하셨어요?» гэдгийг «식사는 하셨어요?» болгож хэлж үзээрэй.',
  notePolite: 'Энэ өгүүлбэрийн төгсгөлд \'요\'-г залгаж хэлнэ.',
  noteFormal: 'Энэ өгүүлбэрийг \'-요\' эсвэл \'-습니다\' гэж төгсгөөрэй.',
  notePlain: 'Найздаа хэлэхдээ \'요\'-г хасаад чөлөөтэй хэлээрэй.',
  noteCheck: 'Бичвэрт буруу буулгасан байж магадгүй. Бичлэгээ сонсоод шалгаарай.',

  newTitle: 'Анх удаа харж буй үг',
  againTitle: 'Дахин хэлж үзэх үг',
  itemPass: 'Бичвэрээс энэ нөхцөл байдалд заавал хэрэгтэй үгийг оллоо. Тогтоосон дүрмээр автоматаар шалгасан болохоос багшийн үнэлгээ биш.',
  itemMissing: 'Энэ нөхцөл байдалд хэрэгтэй үг бичвэрт бүрэн буугаагүй байна. Нөхцөл байдлыг дахин уншаад дахиад нэг хэлж үзэх эсвэл жишээг харж болно.',
  itemReadAlong: 'Бичлэггүйгээр энэ нөхцөл байдалд тохирох үгийг чангаар хэлээд «Дараах» товчийг дарна уу.',
  itemHint: 'Жишээг харвал энэ үг «тусламжтайгаар дасгал хийсэн» гэж бүртгэгдэнэ.',

  saving: 'Хадгалж байна',
  savedAccount: 'Бүртгэлд тань хадгаллаа.',
  savedDevice: 'Энэ төхөөрөмжид хадгаллаа. Дахин холбогдоход бүртгэлд хадгална.',
  notSaved: 'Одоохондоо хадгалж чадаагүй байна.',
  saveAgain: 'Дахин хадгалах',
  joinWhy: { 합격없음: 'Эцсийн шатны үр дүн таны бүртгэлд байхгүй тул 5-р ангийг дуусгаж чадсангүй.', 초대없음: 'Бүлгийн чатад нэгдсэн мэдээлэл таны бүртгэлд байхгүй тул 5-р ангийг дуусгаж чадсангүй.', 첫대화없음: 'Бүлгийн чат дахь анхны яриа таны бүртгэлд байхгүй тул 5-р ангийг дуусгаж чадсангүй.', 멤버색없음: 'Гишүүний өнгө таны бүртгэлд байхгүй тул 5-р ангийг дуусгаж чадсангүй.' },
  joinLead: 'Тэр үзэгдлийг дахин тоглосны дараа 5-р ангийг дуусгаж болно.',
  sceneBack: (title) => `«${title}» үзэгдлийг дахин тоглох`,
  saveWhy: { 저장충돌: 'Энэ мэдээллийг өөр газраас түрүүлж өөрчилсөн байна. Дахин хадгална уу.', 지원서없음: 'Хадгалсан өргөдөл олдсонгүй. Дахин хадгална уу.', 그밖: 'Түр хүлээгээд дахин хадгална уу.' },

  spokenNow: (n) => `Энэ удаа чангаар хэлсэн үг: ${n}`,
  newDone: (n) => `Анх удаа харсан ${n} өгүүлбэрийг өөрийн үгээр хэллээ`,
  againDone: (n) => `${n} өгүүлбэрийг өөрийн үгээр дахин хэллээ`,
  newNot: 'Шинэ үгсийг чангаар хэлээгүй',

  stop: {
    통로없음: 'Таны бүртгэлийг уншиж чадсангүй. «Миний зам»-аас дахин нээнэ үү.',
    '1화안마침': '1-р ангийг дуусгавал 2-р анги нээгдэнэ.',
    불러오는중: 'Таны бүртгэлийг ачаалж байна. Түр хүлээгээд дахин нээнэ үү.',
    고를것있음: 'Бүртгэл хоёр газар байна. Аль бүртгэлээр үргэлжлүүлэхээ эхлээд сонгоно уу.',
    읽지못함: 'Таны бүртгэлийг уншиж чадсангүй. Түр хүлээгээд дахин нээнэ үү.',
    저장못함: 'Одоогоор хадгалах боломжгүй байна. Түр хүлээгээд дахин оролдоно уу.',
    계정바뀜: 'Нэвтэрсэн бүртгэл өөрчлөгдсөн байна. «Миний зам»-аас дахин нээнэ үү.',
    지원서못받음: 'Өргөдлийн хуудас нээгдсэнгүй. Дахин оролдвол энэ хэсгийг эхнээс нь эхлүүлнэ.',
  },
};

export const WORDS = Object.freeze({ ko, en, mn });

// 3화부터 화마다 다른 글: 시작하는 단추, 목표 줄의 안내, 시작하지 못한 까닭
const EPISODE_WORDS = {
  s1e03: {
    ko: {
      start: '3화 시작하기',
      goalLead: '정 실장님께 커피를 건네며 한 말을 한 번 더 해 봐요. 뜻은 그대로 두고 내 말로 바꿔도 좋아요.',
      goalHint: '예: 「커피 나왔습니다」를 「커피 나왔어요」로 바꿔 봐요.',
      stop: {
        통로없음: '내 기록에 연결하지 못해서 3화를 시작하지 못했어요. 내 길에서 다시 열어 주세요.',
        앞화안마침: '2화를 마치면 3화가 열려요.',
        저장못함: '지금은 저장할 수 없어서 3화를 시작하지 못했어요. 잠시 뒤에 다시 열어 주세요.',
      },
    },
    en: {
      start: 'Start Episode 3',
      goalLead: 'One more time, say the line you said when you handed Director Jung the coffee. Keep the meaning, and feel free to use your own words.',
      goalHint: 'e.g. change 「커피 나왔습니다」 to 「커피 나왔어요」.',
      stop: {
        통로없음: 'We couldn\'t connect to your record, so Episode 3 didn\'t start. Please open it again from My road.',
        앞화안마침: 'Episode 3 opens when you finish Episode 2.',
        저장못함: 'We can\'t save right now, so Episode 3 didn\'t start. Please open it again in a moment.',
      },
    },
    mn: {
      start: '3-р ангийг эхлүүлэх',
      goalLead: 'Жон даргад кофе өгөхдөө хэлсэн үгээ дахин нэг удаа хэлээрэй. Утгыг нь хэвээр үлдээгээд өөрийн үгээр хэлж болно.',
      goalHint: 'Жишээ нь: «커피 나왔습니다» гэдгийг «커피 나왔어요» болгож хэлж үзээрэй.',
      stop: {
        앞화안마침: '2-р ангийг дуусгавал 3-р анги нээгдэнэ.',
      },
    },
  },
  s1e04: {
    ko: {
      start: '4화 시작하기',
      goalLead: '의사 선생님께 아픈 곳을 말한 대사를 한 번 더 해 봐요. 뜻은 그대로 두고 내 말로 바꿔도 좋아요.',
      goalHint: '예: 「열이 나고 목이 아파요」를 「열이 나요. 목도 아파요」로 바꿔 봐요.',
      stop: {
        통로없음: '내 기록에 연결하지 못해서 4화를 시작하지 못했어요. 내 길에서 다시 열어 주세요.',
        앞화안마침: '3화를 마치면 4화가 열려요.',
        저장못함: '지금은 저장할 수 없어서 4화를 시작하지 못했어요. 잠시 뒤에 다시 열어 주세요.',
      },
    },
    en: {
      start: 'Start Episode 4',
      goalLead: 'One more time, say the line where you told the doctor what hurts. Keep the meaning, and feel free to use your own words.',
      goalHint: 'e.g. change 「열이 나고 목이 아파요」 to 「열이 나요. 목도 아파요」.',
      stop: {
        통로없음: 'We couldn\'t connect to your record, so Episode 4 didn\'t start. Please open it again from My road.',
        앞화안마침: 'Episode 4 opens when you finish Episode 3.',
        저장못함: 'We can\'t save right now, so Episode 4 didn\'t start. Please open it again in a moment.',
      },
    },
    mn: {
      start: '4-р ангийг эхлүүлэх',
      goalLead: 'Эмчид өвчнөө тайлбарлахдаа хэлсэн үгээ дахин нэг удаа хэлээрэй. Утгыг нь хэвээр үлдээгээд өөрийн үгээр хэлж болно.',
      goalHint: 'Жишээ нь: «열이 나고 목이 아파요» гэдгийг «열이 나요. 목도 아파요» болгож хэлж үзээрэй.',
      stop: {
        앞화안마침: '3-р ангийг дуусгавал 4-р анги нээгдэнэ.',
      },
    },
  },
  s1e05: {
    ko: {
      start: '5화 시작하기',
      goalLead: '지호에게 잘못 알았던 것을 말한 대사를 한 번 더 해 봐요. 뜻은 그대로 두고 내 말로 바꿔도 좋아요.',
      goalHint: '예: 「비가 와도 연기를 하는 줄 알았어요」를 「비가 와도 하는 줄 알았어요」로 바꿔 봐요.',
      stop: {
        통로없음: '내 기록에 연결하지 못해서 5화를 시작하지 못했어요. 내 길에서 다시 열어 주세요.',
        앞화안마침: '4화를 마치면 5화가 열려요.',
        저장못함: '지금은 저장할 수 없어서 5화를 시작하지 못했어요. 잠시 뒤에 다시 열어 주세요.',
      },
    },
    en: {
      start: 'Start Episode 5',
      goalLead: 'One more time, say the line where you told Jiho what you had misunderstood. Keep the meaning, and feel free to use your own words.',
      goalHint: 'e.g. change 「비가 와도 연기를 하는 줄 알았어요」 to 「비가 와도 하는 줄 알았어요」.',
      stop: {
        통로없음: 'We couldn\'t connect to your record, so Episode 5 didn\'t start. Please open it again from My road.',
        앞화안마침: 'Episode 5 opens when you finish Episode 4.',
        저장못함: 'We can\'t save right now, so Episode 5 didn\'t start. Please open it again in a moment.',
      },
    },
    mn: {
      start: '5-р ангийг эхлүүлэх',
      goalLead: 'Жиход буруу ойлгосноо тайлбарлахдаа хэлсэн үгээ дахин нэг удаа хэлээрэй. Утгыг нь хэвээр үлдээгээд өөрийн үгээр хэлж болно.',
      goalHint: 'Жишээ нь: «비가 와도 연기를 하는 줄 알았어요» гэдгийг «비가 와도 하는 줄 알았어요» болгож хэлж үзээрэй.',
      stop: {
        앞화안마침: '4-р ангийг дуусгавал 5-р анги нээгдэнэ.',
      },
    },
  },
};
/** 그 화의 화면 글 묶음({ ko, en, mn }). 따로 적은 글만 덮으므로, 적은 것이 없는 화(2화)는 WORDS 그대로다. */
export function wordsOf(ep) {
  if (!Object.hasOwn(EPISODE_WORDS, ep)) return WORDS;
  return Object.freeze(Object.fromEntries(Object.entries(WORDS).map(([lang, shared]) => {
    const own = EPISODE_WORDS[ep][lang];
    return [lang, Object.freeze({ ...shared, ...own, stop: Object.freeze({ ...shared.stop, ...own.stop }) })];
  })));
}
