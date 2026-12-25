// 같은 뜻을 앱마다 다른 값으로 적는다. 건너가는 값은 한 벌이고 번역표는 앱마다 하나다(엔진이 적을 때 모두의 값으로, 넣을 때 그 앱의 값으로 바꾼다).
// 모두의 값과 그 뜻은 docs/디자인/회원이해_시안_20261225/값.mjs에 있다. 새 축을 이으면 그 축의 번역표를 이리로 옮긴다.
//
// 「모두의 값=그 앱의 값」. > 는 나갈 때만(그 앱에는 더 넓은 값뿐이라 거기로), < 는 들어올 때만. 짝이 없는 값은 건너가지 않는다
const num = (x) => (/^\d+$/.test(x) ? Number(x) : x);
export const D = (text) => text.split(' ').map((p) => { const [, a, way, b] = /^([^=<>]+)([=<>])(.+)$/.exec(p); return [num(a), b, way]; });

const ABROAD = ['mn', 'vn', 'uz', 'cn', 'jp', 'us'];
// 화면 말이 셋뿐인 앱. 일터 체험에서 고른 베트남어처럼 그 앱에 없는 말은 들어가지 않고 지금처럼 기기 언어로 열린다
const THREE = D('ko=ko en=en mn=mn'), SPEAK = ['level', 'world', 'mock', 'expiry', 'stage', 'snap', 'drama', 'arrival', 'cafe', 'board', 'cost', 'reserve', 'me', 'solio'];

export const lang = { ...Object.fromEntries(SPEAK.map((id) => [id, THREE])), path: D('ko=ko en=en'), h365: D('en=en mn=mn'), desk6: D('ko=ko en=en mn=mn vi=vi zh=zh uz=uz') };
export const motion = { h365: D('reduced=on') }; // HANGUL 365는 기기 설정과 줄임 둘뿐이다
export const friend = { world: D('mongle=mongle noya=noya yuzu=yuzu noya<kkamong yuzu<marin yuzu<marine'), h365: D('noya=noya yuzu=yuzu'), town: D('mongle=mongle noya=noya yuzu=yuzu') }; // 까몽과 마린은 노야와 유주의 옛 이름이다
export const grade = { reserve: D('1>t1 2>t1 3>t3 4>t4 5>t4 6>t4') }; // 급수를 알면 사전예약의 물음을 채울 수 있지만, 거기서 고르신 수준을 급수로 적지는 않는다
export const topics = { world: D('travel-food=sit-travel-order travel-planning=sit-travel-directions travel-planning<sit-travel-transport work-collaboration=sit-career-schedule'), town: D('cooking=cafe-life nature=greenhouse-life'), travel: D('travel-food=food'), desk6: D('travel-stay=hotel travel-planning=airport cooking=cafe travel-food>cafe ai-tools=startup') };
export const taste = { travel: D('indoor=indoor outdoor=outdoor walk=walk quiet=quiet art=art culture=culture history=history vegetarian=vegetarian stepFree=stepFree') };
export const food = {
  travel: D('noodles=noodles dumplings=dumplings soup=soup marketFood=marketFood templeFood=templeFood coffee=coffee bakery=bakery tea=traditionalTea tea<tea'),
  kitchen: D('noodles=국수 dumplings=만두 soup=국밥 marketFood=떡볶이 bakery=빵'),
};
export const aim = {
  path: D('study=study degree>study language>study student=student work=job'),
  cost: D('degree=undergraduate language=language'),
  world: D('exam=exam study=study degree>study language>study life=life student>life work=work work<career trip=travel joy=culture joy<people joy<hobby'),
};
export const place = {
  path: D(`kr=korea abroad=abroad ${ABROAD.map((c) => `${c}>abroad`).join(' ')}`), 'path.서류를 낼 나라': D('mn=MN vn>other uz>other cn>other jp>other us>other'),
  reserve: D(`kr=kr abroad=out abroad<soon ${ABROAD.map((c) => `${c}>out`).join(' ')}`),
  expiry: D('kr=kr mn=mn'), arrival: D('mn=몽골 vn=베트남 uz=우즈베키스탄 cn=중국 jp=일본 us=미국'),
};

// 자세한 말이 넓은 말 안에 든다. 옛 칸 하나는 「유학」, 하나는 「대학 입학」이라고 하면 다른 말이 아니라 자세한 쪽이 답이다
export const inside = { aim: { degree: 'study', language: 'study' }, place: { mn: 'abroad', vn: 'abroad', uz: 'abroad', cn: 'abroad', jp: 'abroad', us: 'abroad' } };

// 종이 시험의 회차마다 시험 날과 성적이 나오는 날. 회차 달력(topik-calendar.json)과 같은지는 me.test.mjs가 본다. 달력을 고치면 여기도 고친다
export const rounds = {
  110: ['2027-01-10', '2027-02-04'], 111: ['2027-04-11', '2027-05-31'], 112: ['2027-05-16', '2027-06-24'],
  113: ['2027-07-04', '2027-08-12'], 114: ['2027-10-17', '2027-12-09'], 115: ['2027-11-14', '2027-12-23'],
};
export const results = Object.fromEntries(Object.values(rounds));
