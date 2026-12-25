// 같은 뜻을 앱마다 다른 값으로 적고 있다. 가게를 진단은 store, 견적은 space, 의뢰는 place라 적고, 지금은 앱 한 쌍마다 번역표를 따로 둔다.
// 건너가는 값은 아래 한 벌뿐이고 번역표는 앱마다 하나다. 엔진이 적을 때 모두의 값으로, 넣을 때 그 앱의 값으로 바꾼다.

// 모두의 값과 그 뜻. 여기 없는 축은 참과 거짓, 수, 날짜, 번호처럼 뜻이 하나뿐인 값을 쓴다
export const values = {
  lang: { ko: '한국어', en: '영어', mn: '몽골어', vi: '베트남어', zh: '중국어', uz: '우즈베크어' },
  text: { standard: '보통', large: '크게' },
  motion: { full: '보통', reduced: '줄임' },
  dive: { brief: '짧게', standard: '보통', detailed: '자세히' },
  help: { choose: '물어보면', step: '한 걸음씩', independent: '혼자 먼저' },
  friend: { mongle: '몽글', solio: '솔리오', noya: '노야', yuzu: '유주', vito: '비토', moru: '모루' },
  weak: { listening: '듣기', writing: '쓰기', reading: '읽기' },
  aim: { exam: '시험', study: '유학', degree: '대학 입학', language: '어학연수', student: '유학 중', life: '한국 생활', work: '취업', trip: '여행', joy: '문화와 사람' },
  place: { kr: '한국', mn: '몽골', vn: '베트남', uz: '우즈베키스탄', cn: '중국', jp: '일본', us: '미국', abroad: '한국 밖' },
  topics: { 'travel-planning': '여행 일정', 'travel-food': '여행지 음식', 'travel-stay': '여행지 숙소', 'career-interview': '면접', 'career-planning': '진로', 'content-video': '영상 제작', 'content-design': '디자인', 'ai-tools': 'AI 도구', 'work-collaboration': '함께 일하기', 'reading-books': '독서', music: '음악', exercise: '운동', cooking: '요리', photography: '사진', games: '게임', nature: '자연과 산책' },
  taste: { quiet: '조용한 곳', lively: '북적이는 곳', indoor: '실내', outdoor: '바깥', walk: '걷기', art: '전시와 미술', market: '시장 구경', river: '강과 공원', shopping: '가게 구경', view: '전망', culture: '문화', history: '역사', vegetarian: '채식', stepFree: '계단 없는 길' },
  food: { korean: '한식', japanese: '일식', western: '양식', chinese: '중식', asian: '아시아 음식', cafe: '카페', homemeal: '밥상', soup: '국물', grill: '고기', noodles: '국수', dumplings: '만두', marketFood: '시장 음식', templeFood: '사찰 음식', sushi: '초밥', ramen: '라멘', cutlet: '돈카츠', pasta: '파스타', pizza: '피자', steak: '스테이크', burger: '버거', pho: '쌀국수', thai: '태국 요리', curry: '커리', coffee: '커피', bakery: '빵', cake: '케이크', tea: '차' },
  job: { shop: '가게', brand: '제품을 파는 곳', service: '앱이나 웹 서비스', solo: '혼자 하는 일', team: '회사나 기관', school: '학교', student: '학생' },
  chore: { ad: '홍보', reply: '답장과 예약', papers: '문서', meeting: '회의', mail: '메일', data: '표와 자료', routine: '되풀이되는 일', growth: '손님 모으기', skill: '배우기' },
  budget: { small: '10만 원 아래', short: '30만 원쯤', half: '60만 원쯤', film: '130만 원쯤', campaign: '250만 원부터' },
  look: { story: '이야기', hook: '한눈에', fun: '웃음' },
};

// 시험 날과 성적이 나오는 날. 제품에서는 play-common/topik-calendar.mjs가 읽어 주는 달력을 그대로 쓴다. 여기 옮긴 것이 그 달력과 같은지는 표.test.mjs가 본다
export const results = { '2027-01-10': '2027-02-04', '2027-04-11': '2027-05-31', '2027-05-16': '2027-06-24', '2027-07-04': '2027-08-12', '2027-10-17': '2027-12-09', '2027-11-14': '2027-12-23' };

// 자세한 말이 넓은 말 안에 든다. 옛 칸 하나는 「유학」, 하나는 「대학 입학」이라고 하면 다른 말이 아니라 자세한 쪽이 답이다
export const inside = { aim: { degree: 'study', language: 'study' }, place: { mn: 'abroad', vn: 'abroad', uz: 'abroad', cn: 'abroad', jp: 'abroad', us: 'abroad' } };

// 「모두의 값=그 앱의 값」. > 는 나갈 때만(그 앱에는 더 넓은 값뿐이라 거기로), < 는 들어올 때만. 짝이 없는 값은 건너가지 않는다
const num = (x) => (/^\d+$/.test(x) ? Number(x) : x);
const D = (text) => text.split(' ').map((p) => { const [, a, way, b] = /^([^=<>]+)([=<>])(.+)$/.exec(p); return [num(a), b, way]; });
const ABROAD = ['mn', 'vn', 'uz', 'cn', 'jp', 'us'], TASKS = 'ad=promo reply=reply papers=report meeting=minutes mail=email data=table ad<adCopy papers<notice papers<script';

// 화면 말이 셋뿐인 앱. 일터 체험에서 고른 베트남어처럼 그 앱에 없는 말은 들어가지 않고 지금처럼 기기 언어로 열린다
const THREE = D('ko=ko en=en mn=mn'), SPEAK = ['level', 'world', 'mock', 'expiry', 'stage', 'snap', 'drama', 'arrival', 'cafe', 'board', 'cost', 'reserve', 'me', 'solio'];

// 앱 하나에 번역표 하나. 한 앱이 같은 축을 다른 말로 두 번 물으면 「앱.칸」으로 따로 적는다
export const dialects = {
  lang: { ...Object.fromEntries(SPEAK.map((id) => [id, THREE])), path: D('ko=ko en=en'), h365: D('en=en mn=mn'), desk6: D('ko=ko en=en mn=mn vi=vi zh=zh uz=uz') },
  motion: { h365: D('reduced=on') }, // HANGUL 365는 기기 설정과 줄임 둘뿐이다
  friend: { world: D('mongle=mongle noya=noya yuzu=yuzu noya<kkamong yuzu<marin yuzu<marine'), h365: D('noya=noya yuzu=yuzu'), town: D('mongle=mongle noya=noya yuzu=yuzu') }, // 까몽과 마린은 노야와 유주의 옛 이름이다
  grade: { reserve: D('1>t1 2>t1 3>t3 4>t4 5>t4 6>t4') }, // 급수를 알면 사전예약의 물음을 채울 수 있지만, 거기서 고르신 수준을 급수로 적지는 않는다
  topics: { world: D('travel-food=sit-travel-order travel-planning=sit-travel-directions travel-planning<sit-travel-transport work-collaboration=sit-career-schedule'), town: D('cooking=cafe-life nature=greenhouse-life'), travel: D('travel-food=food'), desk6: D('travel-stay=hotel travel-planning=airport cooking=cafe travel-food>cafe ai-tools=startup') },
  taste: { travel: D('indoor=indoor outdoor=outdoor walk=walk quiet=quiet art=art culture=culture history=history vegetarian=vegetarian stepFree=stepFree') },
  food: {
    travel: D('noodles=noodles dumplings=dumplings soup=soup marketFood=marketFood templeFood=templeFood coffee=coffee bakery=bakery tea=traditionalTea tea<tea'),
    kitchen: D('noodles=국수 dumplings=만두 soup=국밥 marketFood=떡볶이 bakery=빵'),
  },
  aim: {
    path: D('study=study degree>study language>study student=student work=job'),
    cost: D('degree=undergraduate language=language'),
    world: D('exam=exam study=study degree>study language>study life=life student>life work=work work<career trip=travel joy=culture joy<people joy<hobby'),
  },
  place: {
    path: D(`kr=korea abroad=abroad ${ABROAD.map((c) => `${c}>abroad`).join(' ')}`), 'path.서류를 낼 나라': D('mn=MN vn>other uz>other cn>other jp>other us>other'),
    reserve: D(`kr=kr abroad=out abroad<soon ${ABROAD.map((c) => `${c}>out`).join(' ')}`),
    expiry: D('kr=kr mn=mn'), arrival: D('mn=몽골 vn=베트남 uz=우즈베키스탄 cn=중국 jp=일본 us=미국'),
  },
  job: {
    check: D('shop=store brand=brand solo=solo service>solo team=org school>org'),
    quote: D('shop=space brand=product service=app solo>brand team>brand school>brand'),
    pulse: D('shop=place service=app solo>brand team>brand school>brand brand<food brand<beauty brand<fashion brand<living brand<digital'),
    task: D('shop=shop team=office solo>office school=teacher student=student'),
    manual: D('shop=shop service=dev team=office'),
    lecture: D('shop=shop solo>shop team=company team<public school=school'),
  },
  chore: { check: D('ad=ad routine=workflow reply>workflow papers>workflow meeting>workflow mail>workflow data>workflow skill=skill growth=growth'), task: D(TASKS), homework: D(TASKS) },
  budget: { check: D('small=zero short=mid half>mid film=high campaign>high'), quote: D('small=b99 short=b29 half=b59 film=b149 campaign=b250'), pulse: D('small=photo short=s15 half=s30 film=s60 campaign=corp') },
  look: { pulse: D('story=story hook=impact fun=laugh') },
};

// 새로 짓는 서울 하루(docs/디자인/서울하루_다시짓기_20261225)가 묻는 것. 그 판이 나가는 날 위의 travel 줄 셋을 이것으로 바꾼다.
// 분위기를 정하는 자(0 조용함, 1 북적임)는 0.4 아래면 quiet, 0.6 위면 lively로 적고 그 사이는 적지 않는다
export const coming = {
  food: D('korean=k japanese=j western=w chinese=c asian=a cafe=cafe homemeal=k-table homemeal<j-table soup=k-soup grill=k-bbq grill<c-meat noodles=k-noodle noodles<j-noodle noodles<c-noodle sushi=j-sushi ramen=j-ramen cutlet=j-tonkatsu pasta=w-pasta pizza=w-pizza steak=w-steak burger=w-burger dumplings=c-dimsum pho=a-noodle thai=a-thai curry=a-curry coffee=cf-coffee bakery=cf-bread cake=cf-cake tea=cf-tea'),
  taste: D('walk=walk art=art market=market river=river shopping=shop view=view quiet=quiet lively=lively'),
  topics: D('nature=walk nature<river'),
};
// 늘 피하신다고 한 음식 재료. 싫은 것(never)은 앱마다 아는 번호로 적지만, 재료는 여러 앱이 함께 쓰므로 이 이름으로 맞춘다(food.pork)
export const avoid = { pork: '돼지고기', beef: '소고기', seafood: '해산물', spicy: '매운 것', nuts: '견과', milk: '우유', egg: '달걀', alcohol: '술' };
