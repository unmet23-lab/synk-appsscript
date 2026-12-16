// 미리 서울 — 내 이름을 한글로 (2026-12-15)
//
// 자주 쓰는 이름은 표에서 고르고, 표에 없는 이름은 소리 규칙으로 옮긴다. 이름은 이 기기에만 남고 어디로도 보내지 않는다.
// 몽골 이름은 한국 신문과 이주민 단체에서 널리 쓰는 꼴을 따른다(у → ㅗ: 바트톨가, 나랑토야 / ү와 ө → ㅜ: 수흐바타르, 뭉흐바트).
import { JONG, join, split } from './compose.mjs';
import { unitOf } from '../week-days.mjs';

const table = (s) => new Map(s.trim().split(/\s*,\s*/).map((x) => { const i = x.lastIndexOf(' '); return [x.slice(0, i), x.slice(i + 1)]; }));
const MN = table(`
Болормаа 볼로르마, Тэмүүлэн 테물렌, Номин 노민, Батбаяр 바트바야르, Сараа 사라, Энхжин 엥흐진, Туяа 토야, Болд 볼드,
Адъяа 아디야, Алтанцэцэг 알탄체첵, Амар 아마르, Амарсайхан 아마르사이한, Амартүвшин 아마르투브신, Анар 아나르, Анударь 아노다리, Анужин 아노진, Ариунаа 아리오나, Ариунболд 아리온볼드, Ариунзаяа 아리온자야,
Баасан 바산, Бадам 바담, Бат 바트, Батаа 바타, Батболд 바트볼드, Баттулга 바트톨가, Батцэцэг 바트체첵, Бат-Эрдэнэ 바트에르덴, Баяр 바야르, Баярмаа 바야르마, Баясгалан 바야스갈란, Билгүүн 빌군, Болор 볼로르, Болортуяа 볼로르토야, Буян 보얀, Бямбаа 뱜바,
Ганаа 가나, Ганбаатар 간바타르, Ганбат 간바트, Ганболд 간볼드, Гантулга 간톨가, Ганзориг 간조릭, Ганхуяг 간호약, Гэрэл 게렐, Гэрэлмаа 게렐마, Даваа 다와, Дорж 도르지, Дулмаа 돌마, Дөлгөөн 둘군,
Жаргал 자르갈, Жаргалан 자르갈란, Заяа 자야, Золбоо 졸보, Золзаяа 졸자야, Лхагва 라그와, Мандах 만다흐, Марал 마랄, Мишээл 미셸, Мөнхбат 뭉흐바트, Мөнхзул 뭉흐졸, Мөнхтуяа 뭉흐토야, Мөнхцэцэг 뭉흐체첵, Мөнх-Эрдэнэ 뭉흐에르덴, Мягмар 먀그마르,
Намуун 나몬, Нараа 나라, Наран 나란, Нарантуяа 나랑토야, Наранцэцэг 나란체첵, Номундарь 노몬다리, Нэргүй 네르구이, Нямаа 냐마, Одгэрэл 오드게렐, Одончимэг 오돈치멕, Отгон 오트곤, Отгонбаяр 오트곤바야르, Оюунаа 오유나, Оюунцэцэг 오윤체첵, Оюунчимэг 오윤치멕, Оюун-Эрдэнэ 오윤에르덴, Өнөр 우누르,
Пүрэв 푸레브, Пүрэвдорж 푸레브도르지, Сарангэрэл 사란게렐, Сарантуяа 사랑토야, Сарнай 사르나이, Саруул 사롤, Солонго 솔롱고, Сувд 소브드, Сүхбаатар 수흐바타르, Сүхбат 수흐바트, Сэлэнгэ 셀렝게, Тулга 톨가, Тунгалаг 통갈락, Түвшин 투브신, Тэмүүжин 테무진, Тэнгис 텡기스, Төгөлдөр 투굴두르,
Уранцэцэг 오란체첵, Уянга 오양가, Ундраа 온드라, Ундрах 온드라흐, Халиун 할리온, Хонгорзул 홍고르졸, Хулан 홀란, Хүслэн 후슬렌, Цогт 촉트, Цэрэн 체렌, Цэцэг 체첵, Цэцэгмаа 체첵마, Чимгээ 침게, Чинзориг 친조릭, Чулуун 촐론,
Эгшиглэн 에그시글렌, Энхбат 엥흐바트, Энхбаяр 엥흐바야르, Энхболд 엥흐볼드, Энхжаргал 엥흐자르갈, Энхмаа 엥흐마, Энхтуяа 엥흐토야, Энхцэцэг 엥흐체첵, Эрдэнэ 에르덴, Эрдэнэбат 에르덴바트, Эрдэнэцэцэг 에르덴체첵, Эрдэнэчимэг 에르덴치멕, Эрхэм 에르헴, Есүй 예수이, Янжмаа 얀지마`);
const EN = table(`
Emma 엠마, James 제임스, Olivia 올리비아, Daniel 다니엘, Anna 안나, Michael 마이클, Sarah 사라, David 데이비드,
Aaron 애런, Abigail 애비게일, Adam 아담, Agus 아구스, Ahmed 아흐메드, Aiden 에이든, Aisha 아이샤, Alex 알렉스, Alexander 알렉산더, Alexis 알렉시스, Ali 알리, Alice 앨리스, Allison 앨리슨, Amanda 아만다, Amelia 아멜리아, Amy 에이미, Ananya 아난야, Andrea 안드레아, Andrew 앤드류, Angela 안젤라, Anthony 앤서니, Aria 아리아, Ariana 아리아나, Arjun 아르준, Ashley 애슐리, Audrey 오드리, Aurora 오로라, Ava 에이바, Avery 에이버리, Ayu 아유,
Bella 벨라, Ben 벤, Benjamin 벤자민, Brandon 브랜든, Brian 브라이언, Budi 부디, Caleb 케일럽, Camila 카밀라, Carlos 카를로스, Caroline 캐롤라인, Carter 카터, Charles 찰스, Charlie 찰리, Charlotte 샬럿, Chloe 클로이, Chris 크리스, Christina 크리스티나, Christopher 크리스토퍼, Claire 클레어, Clara 클라라,
Danielle 다니엘, Dewi 데위, Diana 다이애나, Diego 디에고, Dmitry 드미트리, Dylan 딜런, Eleanor 엘리너, Elena 엘레나, Elijah 일라이자, Elizabeth 엘리자베스, Ella 엘라, Ellie 엘리, Emily 에밀리, Eric 에릭, Erin 에린, Ethan 이선, Eva 에바, Evelyn 에벌린, Fatima 파티마, Gabriel 가브리엘, Gabriella 가브리엘라, George 조지, Grace 그레이스,
Hailey 헤일리, Hannah 한나, Harper 하퍼, Hazel 헤이즐, Heather 헤더, Henry 헨리, Isaac 아이작, Isabella 이사벨라, Isla 아일라, Ivan 이반, Jack 잭, Jackson 잭슨, Jacob 제이콥, Jane 제인, Jasmine 재스민, Jason 제이슨, Jayden 제이든, Jennifer 제니퍼, Jessica 제시카, Joe 조, John 존, Jose 호세, Joseph 조셉, Josh 조쉬, Joshua 조슈아, Juan 후안, Julia 줄리아, Julian 줄리안, Julie 줄리, Justin 저스틴,
Karen 카렌, Kate 케이트, Katie 케이티, Kelly 켈리, Kevin 케빈, Kim 킴, Laura 로라, Lauren 로렌, Layla 레일라, Leah 레아, Leo 레오, Liam 리암, Lily 릴리, Linda 린다, Linh 린, Lisa 리사, Logan 로건, Luca 루카, Lucas 루카스, Lucy 루시, Luis 루이스, Luke 루크, Luna 루나, Lydia 리디아,
Madison 매디슨, Mai 마이, Maria 마리아, Mark 마크, Mary 메리, Mason 메이슨, Mateo 마테오, Matt 매트, Matthew 매튜, Max 맥스, Maya 마야, Megan 메건, Melissa 멜리사, Mia 미아, Michelle 미셸, Miguel 미겔, Mike 마이크, Mila 밀라, Minh 민, Mohammed 무함마드, Molly 몰리, Monica 모니카, Muhammad 무함마드,
Nancy 낸시, Naomi 나오미, Natalie 나탈리, Nicholas 니콜라스, Nick 닉, Nicole 니콜, Noah 노아, Nora 노라, Oliver 올리버, Omar 오마르, Oscar 오스카, Owen 오웬, Patrick 패트릭, Paul 폴, Penelope 페넬로페, Peter 피터, Priya 프리야, Putri 푸트리, Quinn 퀸, Rachel 레이첼, Rahul 라훌, Raj 라지, Rebecca 레베카, Riley 라일리, Robert 로버트, Rose 로즈, Ruby 루비, Ryan 라이언,
Sam 샘, Samantha 사만다, Samuel 사무엘, Sandra 산드라, Sebastian 세바스찬, Siti 시티, Sofia 소피아, Sophia 소피아, Sophie 소피, Stella 스텔라, Stephanie 스테파니, Steven 스티븐, Susan 수잔, Taylor 테일러, Thao 타오, Thomas 토마스, Tina 티나, Tom 톰, Tony 토니, Valentina 발렌티나, Vanessa 바네사, Victor 빅터, Victoria 빅토리아, Violet 바이올렛, Vivian 비비안, Wendy 웬디, William 윌리엄, Yasmin 야스민, Zoe 조이,
Anne 앤, Ann 앤, Jean 진, Skylar 스카일러, Kayla 케일라, Kaitlyn 케이틀린, Brooke 브룩, Jasper 재스퍼, Wyatt 와이어트, Zachary 재커리, Tiffany 티파니, Courtney 코트니, Brittany 브리트니, Lindsay 린지, Whitney 휘트니, Sydney 시드니, Paige 페이지, Faith 페이스, Beth 베스, Keith 키스, Seth 세스, Judith 주디스, Ruth 루스, Timothy 티모시, Dorothy 도로시, Theodore 시어도어, Theo 테오, Jonathan 조나단, Nathan 네이선, Nathaniel 너새니얼, Catherine 캐서린, Katherine 캐서린, Kathryn 캐서린, Kathy 캐시, Martha 마사, Cynthia 신시아, Bethany 베서니, Craig 크레이그, Blair 블레어, Raymond 레이먼드,
Carter 카터, Connor 코너, Cooper 쿠퍼, Hunter 헌터, Parker 파커, Tyler 타일러, Trevor 트레버, Spencer 스펜서, Hugo 휴고, Louis 루이스, Marie 마리, Camille 카미유, Pierre 피에르, Ana 아나, Lucia 루시아, Carmen 카르멘, Pedro 페드로, Pablo 파블로, Javier 하비에르, Jorge 호르헤, Felipe 펠리페, Fernando 페르난도, Rafael 라파엘, Andres 안드레스, Gabriela 가브리엘라, Daniela 다니엘라, Mariana 마리아나, Bruno 브루노,
Aziz 아지즈, Aziza 아지자, Sardor 사르도르, Dilnoza 딜노자, Nilufar 닐루파르, Shakhnoza 샤흐노자, Shahnoza 샤흐노자, Malika 말리카, Javohir 자보히르, Bekzod 벡조드, Otabek 오타벡, Jasur 자수르, Jamshid 잠시드, Shahzod 샤흐조드, Rustam 루스탐, Ulugbek 울루그벡, Sherzod 셰르조드, Alisher 알리셰르, Anvar 안바르, Bobur 보부르, Dilshod 딜쇼드, Farrukh 파루흐, Gulnora 굴노라, Kamola 카몰라, Madina 마디나, Nargiza 나르기자, Nodira 노디라, Zarina 자리나, Feruza 페루자, Umida 우미다, Temur 테무르, Timur 티무르, Doston 도스톤, Sevara 세바라,
Aigul 아이굴, Aigerim 아이게림, Nursultan 누르술탄, Aibek 아이벡, Asel 아셀, Ainura 아이누라, Gulnara 굴나라, Dinara 디나라, Daniyar 다니야르, Arman 아르만, Dana 다나, Azamat 아자마트, Nurlan 누를란, Meerim 메림,
Anastasia 아나스타샤, Natalia 나탈리아, Olga 올가, Irina 이리나, Tatiana 타티아나, Svetlana 스베틀라나, Ekaterina 예카테리나, Alina 알리나, Yulia 율리아, Dasha 다샤, Masha 마샤, Sergey 세르게이, Alexey 알렉세이, Andrey 안드레이, Nikita 니키타, Maxim 막심,
Huong 흐엉, Trang 짱, Lan 란, Hoa 호아, Nga 응아, Phuong 프엉, Thuy 투이, Hang 항, Ngoc 응옥, Quynh 꾸인, Anh 아인, Hoang 호앙, Tuan 뚜언, Duc 득, Hai 하이, Nam 남, Long 롱, Hung 훙, Khanh 카인, Thanh 타인, Nguyen 응우옌, Tran 쩐, Ha 하, Hien 히엔, Bao 바오, Dat 닷, Quang 꽝, Viet 비엣, Vinh 빈, Giang 장, Trung 쭝,
Rizky 리즈키, Sri 스리, Indah 인다, Rina 리나, Fitri 피트리, Bayu 바유, Adi 아디, Eka 에카, Nur 누르, Sita 시타, Sunita 수니타, Ramesh 라메시, Suresh 수레시, Anita 아니타, Sanjay 산자이, Rohan 로한, Amit 아미트, Neha 네하, Pooja 푸자, Aung 아웅, Somchai 솜차이, Ploy 플로이`);

const CYR = /[а-яёөү]/i;
// é, ñ 같은 덧표는 떼고 본다(й와 ё는 몽골 글자라 그대로 둔다)
const key = (s) => s.toLowerCase().replace(/[à-öø-ÿā-žơưạ-ỹ]/g, (c) => c.normalize('NFD')[0]).replace(/đ/g, 'd').replace(/[^a-zа-яёөү]/g, '');

/* ── 소리 규칙: 자음과 모음의 줄을 만들고, 줄을 글자로 묶는다 ── */
// 줄의 한 칸: { c: 첫소리, tail: 받침으로 설 때의 낱자(없으면 홀로 한 글자), alone: 홀로 설 때의 모음 } 또는 { v: 가운뎃소리 }
const con = (c, tail, alone = 'ㅡ', y = false) => ({ c, tail, alone, y });
const FLAT = { ㅏ: 'ㅑ', ㅓ: 'ㅕ', ㅗ: 'ㅛ', ㅜ: 'ㅠ', ㅐ: 'ㅒ', ㅔ: 'ㅖ', ㅣ: 'ㅣ', ㅡ: 'ㅠ' };
function pack(row) {
  let out = '';
  for (let i = 0; i < row.length; i += 1) {
    const a = row[i];
    let cho = 'ㅇ', v;
    if (a.v) v = a.v;
    else if (row[i + 1]?.v) { cho = a.c; v = a.y ? FLAT[row[i + 1].v] ?? row[i + 1].v : row[i + 1].v; i += 1; } else {
      // 뒤에 모음이 없는 자음: ㅡ나 ㅣ를 붙여 홀로 세운다. 바로 뒤가 ㄹ이면 받침으로도 물린다(글렌)
      const l = row[i + 1]?.c === 'ㄹ' && row[i + 1].tail === 'ㄹ' && row[i + 2]?.v;
      out += join(a.c === 'ㅇ' ? 'ㅇ' : a.c, a.alone, l ? 'ㄹ' : ''); continue;
    }
    let jong = '';
    const n = row[i + 1];
    if (n?.c && n.tail && JONG.includes(n.tail)) {
      if (!row[i + 2]?.v) { jong = n.tail; i += 1; } else if (n.tail === 'ㄹ') jong = 'ㄹ'; // 모음 사이의 л은 앞뒤로 물린다(솔롱고)
    }
    out += join(cho, v, jong);
  }
  return out;
}
const CV = { а: 'ㅏ', э: 'ㅔ', и: 'ㅣ', ы: 'ㅣ', о: 'ㅗ', у: 'ㅗ', ө: 'ㅜ', ү: 'ㅜ', я: 'ㅑ', е: 'ㅖ', ё: 'ㅛ', ю: 'ㅠ' };
const CC = { б: ['ㅂ'], в: ['ㅂ'], г: ['ㄱ', 'ㄱ'], д: ['ㄷ'], ж: ['ㅈ', null, 'ㅣ'], з: ['ㅈ'], к: ['ㅋ'], л: ['ㄹ', 'ㄹ'], м: ['ㅁ', 'ㅁ'], н: ['ㄴ', 'ㄴ'], п: ['ㅍ'], р: ['ㄹ'], с: ['ㅅ'], т: ['ㅌ'], ф: ['ㅍ'], х: ['ㅎ'], ц: ['ㅊ'], ч: ['ㅊ', null, 'ㅣ'], ш: ['ㅅ', null, 'ㅣ', true], щ: ['ㅅ', null, 'ㅣ', true] };
export function fromCyrillic(name) {
  if (/[-\s]/.test(name.trim())) return name.trim().split(/[-\s]+/).map(fromCyrillic).join('');
  const s = key(name).replace(/([аэоуөү])\1+/g, '$1').replace(/ий/g, 'и').replace(/ёо/g, 'ё').replace(/юу|юү/g, 'ю').replace(/еэ/g, 'е').replace(/яа/g, 'я');
  const row = [];
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (CV[ch]) row.push({ v: CV[ch] });
    else if (ch === 'й') row.push({ v: 'ㅣ' });
    else if (ch === 'ь' && row.at(-1)?.c) row.push({ v: 'ㅣ' });
    else if (ch === 'н' && /[гкх]/.test(s[i + 1] ?? '')) row.push(con('ㅇ', 'ㅇ'));
    else if (CC[ch]) row.push(con(...CC[ch]));
  }
  return pack(row);
}
// 몽골 이름을 라틴 글자로 적었을 때(여권 표기)
export const cyrillicOf = (latin) => {
  const s = key(latin), soft = /e/.test(s.replace(/ye/g, '')) || /[öü]/i.test(latin);
  return s.replace(/kh/g, 'х').replace(/ts/g, 'ц').replace(/ch/g, 'ч').replace(/sh/g, 'ш').replace(/ya/g, 'я').replace(/yo/g, 'ё').replace(/yu/g, 'ю').replace(/ye/g, 'е')
    .replace(/[a-z]/g, (c) => ({ a: 'а', b: 'б', c: 'к', d: 'д', e: 'э', f: 'ф', g: 'г', h: 'х', i: 'и', j: 'ж', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о', p: 'п', q: 'к', r: 'р', s: 'с', t: 'т', u: soft ? 'ү' : 'у', v: 'в', w: 'в', x: 'х', y: 'й', z: 'з' }[c]));
};
const PASS = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'ye', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', ө: 'u', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ү: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'y', ь: 'i', э: 'e', ю: 'yu', я: 'ya' };
const fold = (s) => s.toLowerCase().replace(/[öü]/g, 'u').replace(/[^a-z]/g, '').replace(/kh/g, 'h').replace(/([aeiou])\1+/g, '$1');
export const passportOf = (cyr) => fold([...cyr.toLowerCase()].map((c) => PASS[c] ?? '').join(''));
// 영어권 이름의 어림. 표에 없는 이름에만 쓴다
const LV = [['eigh', 'ㅔㅣ'], ['augh', 'ㅗ'], ['ough', 'ㅗ'], ['ii', 'ㅏㅣ'], ['ee', 'ㅣ'], ['ea', 'ㅣ'], ['ie', 'ㅣ'], ['ei', 'ㅔㅣ'], ['ey', 'ㅣ'], ['ai', 'ㅏㅣ'], ['ay', 'ㅔㅣ'], ['au', 'ㅗ'], ['aw', 'ㅗ'], ['oo', 'ㅜ'], ['ou', 'ㅜ'], ['ow', 'ㅗ'], ['oa', 'ㅗ'], ['oe', 'ㅗ'], ['oy', 'ㅗㅣ'], ['oi', 'ㅗㅣ'], ['ue', 'ㅜ'], ['ah', 'ㅏ'], ['a', 'ㅏ'], ['e', 'ㅔ'], ['i', 'ㅣ'], ['o', 'ㅗ'], ['u', 'ㅜ'], ['y', 'ㅣ']];
const LC = [['chr', ['ㅋ']], ['bh', ['ㅂ']], ['sch', ['ㅅ', null, 'ㅣ', true]], ['ph', ['ㅍ']], ['th', ['ㅌ']], ['kh', ['ㅋ']], ['sh', ['ㅅ', null, 'ㅣ', true]], ['zh', ['ㅈ', null, 'ㅣ']], ['ch', ['ㅊ', null, 'ㅣ']], ['ck', ['ㅋ', 'ㄱ']], ['gh', ['ㄱ']], ['b', ['ㅂ']], ['c', ['ㅋ', 'ㄱ']], ['d', ['ㄷ']], ['f', ['ㅍ']], ['g', ['ㄱ']], ['h', ['ㅎ']], ['j', ['ㅈ', null, 'ㅣ']], ['k', ['ㅋ', 'ㄱ']], ['l', ['ㄹ', 'ㄹ']], ['m', ['ㅁ', 'ㅁ']], ['n', ['ㄴ', 'ㄴ']], ['p', ['ㅍ', 'ㅂ']], ['r', ['ㄹ']], ['s', ['ㅅ']], ['t', ['ㅌ']], ['v', ['ㅂ']], ['z', ['ㅈ']]];
const W = { ㅏ: 'ㅘ', ㅔ: 'ㅞ', ㅣ: 'ㅟ', ㅗ: 'ㅝ', ㅜ: 'ㅜ' };
export function fromLatin(name, { lastE = false } = {}) {
  let s = key(name).replace(/^x/, 's').replace(/aa+/g, 'a').replace(/([bcdfgklmnprstvz])\1+/g, '$1').replace(/qu/g, 'kw').replace(/x/g, 'ks').replace(/wh/g, 'w').replace(/wr/g, 'r').replace(/^kn/, 'n').replace(/c(?=[eiy])/g, 's');
  // 끝의 소리 없는 e: 앞 모음이 길어진다(제이크, 마이크). lastE면 소리 나는 e로 읽는다(콰메)
  if (!lastE) s = s.replace(/([^aeiouy])([ai])([^aeiouy])e$/, (m, a, v, b) => a + (v === 'a' ? 'ay' : 'ii') + b).replace(/([^aeiouy])e$/, (m, a) => (s.length > 3 ? a : m));
  const row = [];
  let i = 0;
  while (i < s.length) {
    const rest = s.slice(i);
    if (/^chr/.test(rest)) { row.push(con('ㅋ')); i += 2; continue; }
    if (/^er$/.test(rest) && i) { row.push({ v: 'ㅓ' }); break; } // 카터, 테일러
    if (/^(son|den)$/.test(rest) && i) { row.push(con(rest[0] === 's' ? 'ㅅ' : 'ㄷ'), { v: 'ㅡ' }, con('ㄴ', 'ㄴ')); break; } // 잭슨, 제이든
    if (/^ie[lnt]/.test(rest)) { row.push({ v: 'ㅣ' }, { v: 'ㅔ' }); i += 2; continue; } // 다니엘
    if (/^ng(?![aeiouy])/.test(rest)) { row.push(con('ㅇ', 'ㅇ')); i += 2; continue; }
    if (/^n(?=[gk])/.test(rest)) { row.push(con('ㅇ', 'ㅇ')); i += 1; continue; }
    if (/^h(?![aeiouy])/.test(rest)) { i += 1; continue; }
    const glide = /^(y|w)(?=[aeiou])/.exec(rest)?.[1];
    if (glide) i += 1;
    const v = LV.find(([k]) => s.startsWith(k, i) && !(k.length === 2 && /[yh]/.test(k[1]) && /[aeiou]/.test(s[i + 2] ?? '')));
    if (v) {
      const [first, ...more] = v[1];
      row.push({ v: glide === 'y' ? FLAT[first] : glide === 'w' ? W[first] ?? first : first }, ...more.map((x) => ({ v: x })));
      i += v[0].length; continue;
    }
    const c = LC.find(([k]) => s.startsWith(k, i));
    if (c) { row.push(con(...c[1])); i += c[0].length; } else i += 1;
  }
  return pack(row);
}

const nice = (s) => s.trim().replace(/\s+/g, ' ').replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
function one(word, lang) {
  const k = key(word), cyr = CYR.test(word), mongol = cyr || lang === 'mn';
  const exact = (T) => [...T].find(([n]) => key(n) === k)?.[1];
  const parts = word.split('-').filter(Boolean);
  if (parts.length > 1 && !exact(MN) && !exact(EN)) return parts.map((w) => one(w, lang)).join(''); // Бат-Очир, Mary-Jane: 앞뒤를 따로 옮겨 잇는다
  if (cyr) return exact(MN) ?? fromCyrillic(word);
  if (mongol) return [...MN].find(([n]) => passportOf(n) === fold(word))?.[1] ?? exact(EN) ?? fromCyrillic(cyrillicOf(word));
  return exact(EN) ?? [...MN].find(([n]) => passportOf(n) === fold(word))?.[1] ?? fromLatin(word);
}
// 적은 글 → 고를 이름 줄. 적은 이름이 맨 위에 온다
export function searchNames(query, lang, max = 6) {
  const q = key(query);
  const T = lang === 'mn' || CYR.test(query) ? MN : EN;
  if (!q) return [...T].slice(0, max).map(([own, ko]) => ({ own, ko }));
  const out = [];
  const add = (own, ko) => { if (ko && !out.some((x) => x.ko === ko)) out.push({ own, ko }); };
  const words = query.trim().split(/\s+/).slice(0, 2), last = words.at(-1);
  const typed = nice(query), ko = words.map((w) => one(w, lang)).filter(Boolean).join(' ');
  if (ko && q.length > 1) add(typed, ko);
  if (T === EN && !last.includes('-') && /[^aeiouy]e$/.test(key(last)) && ![...EN].some(([n]) => key(n) === key(last))) add(typed, words.map((w) => (w === last ? fromLatin(w, { lastE: true }) : one(w, lang))).join(' '));
  const latin = T === MN && !CYR.test(query);
  for (const [own, k] of T) if (latin ? passportOf(own).startsWith(fold(query)) : key(own).startsWith(q) && key(own) !== q) add(own, k);
  return out.slice(0, max);
}
// 이름 카드: 낱자마다 이미 아는지. 아는 낱자는 짙게, 앞으로 배울 낱자는 옅게 칠한다
export const cardOf = (ko, known) => [...ko].map((ch) => split(ch).map((j, p) => ch === ' ' || known.has(unitOf(j, p))));
export const TABLES = { mn: MN, en: EN };
