// 이야기 강의 파일(world-lesson-<화>.json)의 꼴. 강의를 만드는 빌드(tools/build-drama-world.mjs)와 재생기 시험이 함께 부르는 약속이다
// (experiences/drama/qa/2화재생-20261215/계약과_진행.md 6절, 3화는 장 261217-LIFE-seoul-drama-ep3-play의 「새로 그리는 것」,
//  4화와 5화는 experiences/drama/qa/4화5화재생-20261219/계약.md 2절과 맨 아래 「바뀐 것」, 6화부터는 장 261220-LIFE-seoul-drama-ep6-8-play의 「강의 파일의 새 꼴」).
// 모르는 화, 모르는 줄 꼴, 빠진 말, 빠진 능력 이름이 있으면 던진다 — 화면에서 조용히 빠지지 않게.
//
//   강의 = { version:2, ep:<EPISODES의 화>, linesVersion, lesson, reveals }
//   T = { ko, en, mn }                       화면 글. 셋이 모두 있어야 한다
//   대사 = { text, meaning, meaningMn }       한국어 대사와 뜻. 글에 남는 자리 키는 {이름}(뜻은 {name}) 하나뿐이다
//   소리와 사진은 'media/<이름>' 또는 null(아직 없음)
//   갈래 값(6화부터) = 값 | { rivet:갈래 값, noctin:갈래 값 } | { idol:갈래 값, actor:갈래 값 }   팀이나 문마다 다른 값. 장면과 줄의 still, stage의 caption,
//             assets의 poster, 학생 줄의 reaskBy와 mismatch, 한 번 더의 line이 이 꼴이어도 된다. 재생기는 fan()으로 편다(flow.mjs)
//
// lesson = { id:<화>, tag:'EP.0N', kicker:'Episode 0N', title:T, hero:T, logline:T, recap:T, goalLine,
//   speakers:{ <역>:{ name:T, label:'Taeo' } }, reasks:{ <역>:[{ text, audio } ×3] }, coach:{ noteEnding, noteOther, wrap }({ text, audio }),
//   scenes:[EPISODES의 수], card:{ title:T, lines:[{ text, to:T, meaning?, meaningMn? } ×EPISODES의 card] }, next:{ title:T, line:T, image }, assets:{ poster, backdrop },
//   members?:{ rivet:{ leader|visual|maknae|partner:{ name:T, face } }, noctin:{…} } }   방 화면(5화)의 말풍선 얼굴과 이름
//   family = { notice:T }   가족 이야기가 나오는 화(8화)의 안내 한 줄. 볼지 넘어갈지를 들머리에서 한 번 묻고, 고른 것은 이번 창에만 남는다
//   next가 null이면 다음 화 예고가 없는 마지막 화다(8화)
//   card의 줄이 설명하는 문장이면 뜻(meaning, meaningMn)도 함께 둔다(3화). 배운 대사를 그대로 옮긴 줄(2화)에는 두지 않는다
//   방 멤버의 되묻기(reasks.leader 같은 자리 키)는 글 말풍선으로만 오므로 { text }만 두고 audio를 두지 않는다
//   한국어가 아닌 우리말로 되묻는 사람(8화 엄마)은 { text, own:T, speaker }이고 audio를 두지 않는다. 화면 언어의 글(own)로만 보인다
//
// 장면 = { n, id:'<화>.<n>', title:T, place:T, still, kind, roomScene? }      장면마다의 갈래는 화마다 다르다(EPISODES)
//   kind 'story'     items:[줄]
//   kind 'audition'  byDream:{ idol:[줄], actor:[줄] }        2화 3번 장면. 건너뛸 수 없다
//   kind 'review'    goal:<막힌 줄이 없을 때 다시 할 줄>, candidates:[처음 보는 대사 ×EPISODES의 review(없으면 5)]   늘 마지막 장면이다
//   lesson.parts = [{ from:<장면>, title:T, last:T, goal:T }]   한 화 안의 부분(6화 5번 장면 앞 「촬영하는 날」). 그 장면 앞에 부분 카드 한 장이 선다
//   lesson.assets.wrap = 이야기가 끝난 뒤의 화면에 까는 사진(6화)
//   story 장면의 noMeaning:true   뜻과 통역 단추가 없는 장면(8화 무대 인사). 그 안에서 gloss:true인 줄부터는 뜻이 돌아온다
//   review 장면의 after:[줄]       처음 보는 대사 다음에 이어지는 화면들(8화: 내 객석, 문마다의 보상, 되감기, 쿠키). screen만 온다
//   roomScene = { id:'<화>.room', lines:[{ id, kind:'방'|'방알림'|'공지'|'카드'|'학생' }] }   그 장면의 방 줄(screen room과 student room)이 대본 차례 그대로다
//
// 줄 = { type, id, … } 일곱 꼴
//   actor     speaker, 대사, audio, still?, garbled?:T          garbled가 있으면 자막을 띄우지 않고, 소리가 없을 때만 그 글을 보인다(이모)
//             byTeam?:{ rivet:{ speaker, 대사, audio }, noctin:{…} }   팀에 따라 갈리면 위 대사 대신 이것만 둔다
//             byDream?:{ idol:{ speaker, 대사, audio }, actor:{…} }    꿈(합격 뒤에는 문)에 따라 갈리면 위 대사 대신 이것만 둔다(5화 국제처)
//             hometown?:T   지원서의 고향 칸 이름. 그 줄이 나오는 동안 「<칸 이름> <학생이 적은 나라>」를 지원서 글 한 줄로 보인다(정 실장은 이름을 말하지 않는다).
//                           나라는 저장도 전송도 하지 않는 값이라 강의에 없고, 비어 있으면 아무것도 보이지 않는다
//             phone?:true   전화 너머로 들리는 말. 자막의 이름 옆에 통화 표시를 단다(3화)
//             far?:true     유리벽 너머의 말. 자막의 이름 옆에 「유리벽 너머」를 단다(4화)
//             event?:'pass' 합격 전화. 이 줄이 보일 때 재생기가 통로의 pass()를 부른다(5화, 강의에 하나뿐)
//             bridge?:{ toIdol:대사 + { audio }, toActor:대사 + { audio } }   합격 전화 다음의 다리 줄. 통로가 준 방향의 한 갈래만 들리고 null이면 건너뛴다.
//                           speaker는 두고 위 대사는 두지 않는다. 앞에 event:'pass' 줄이 있어야 한다
//             byDream?:{ idol:{ 대사, audio }, actor:{…} }                      문마다 다른 말
//             byPick?:{ of:<고르기 학생 줄 id>, lines:{ <후보 id>:{ 대사, audio } } }   앞에서 고른 후보에 따라 달라지는 답(6화)
//             heard?:{ of:<학생 줄 id>, any:[말…], yes:{ 대사, audio }, no:{ 대사, audio } }   그 줄에서 들린 말에 any 가운데 하나가 있으면 yes, 아니면 no(6화)
//             byTeam, byDream, byPick, heard는 이 차례로 안쪽에 겹칠 수 있다(한 칸에는 하나씩)
//             only?:'idol'|'actor'   그 문에서만 나오는 줄(6화). 줄의 꼴과 상관없이 둘 수 있다
//             unless?:{ of:<갈림이 있는 학생 줄 id>, is:<고른 답 id> }   그 답을 골랐으면 나오지 않는 줄(8화 인터뷰). 줄의 꼴과 상관없이 둘 수 있다
//             family?:true  가족의 말(8화). 가족 이야기를 넘어가기로 한 학생에게도 들리되, 그 말에 답하는 자리는 넘길 수 있다
//             quiet?:true   자막을 먼저 띄우지 않는 말(7화 하린). 소리를 들은 뒤 눌러서 자막을 볼 수 있고, 소리가 없으면 다른 대사처럼 자막으로 보인다
//   student   대사, skill, difficulty(1~3), to, modelAudio, blanks:[핵심말], answerSec, reviewed, reaskBy:<역>, goal?, noSkip?
//             take?:true    해 보는 30초(4화, 5화). 슬레이트에 그 표시를 단다
//             pick?:T, candidates:[후보 ×2~3]   고친 대사 고르기(5화)와 답 고르기(6화). 후보 = { id, 대사, skill, to, difficulty, modelAudio, blanks, answerSec, reviewed }.
//                           줄 자체의 칸(id, 대사 …)은 첫 후보와 같다. 고른 후보로 말하고 판정 id와 학습 기록의 줄 id도 그 후보의 id다
//                           후보에 art와 label:T가 있으면 그림으로 고른다(6화의 빈 줄: 한국어 문장은 보이지 않는다)
//             slot?:'ownLine'   5화에서 고친 대사(통로의 ownLine)를 이미 고른 것으로 친다. 값이 없으면 pick으로 묻는다(6화)
//             card?:false       대사 카드 없이 내 말로 하는 줄(6화의 빈 줄). 뜻과 「대사 보기」만 있다
//             byDream?:{ idol:{ 대사, modelAudio, blanks }, actor:{…} }   판정은 하나인데 문마다 보기 글이 다른 줄(6화 a8)
//             mismatch?:갈래 값 { speaker, 대사, audio }   말끝이 고른 말투와 다를 때 첫 되묻기 대신 나오는 한 줄(6화)
//             byCell(room 없이)  부르는 말이 든 방 밖의 줄(6화의 첫 연습과 밥차). 칸의 꼴은 아래 방과 같다
//             unrecorded?:true  판정은 받지만 학습 기록에 남기지 않는 줄(8화 발표. 어느 갈래를 말했는지가 물음의 답이 된다)
//             familySeat?:true  가족이 나오는 줄(8화). 가족 이야기를 넘어가기로 한 학생은 말하지 않고 지나갈 수 있다
//             branch?:{ any:[말…], again:{ speaker, 대사, audio }, options:[{ id, items:[self, actor?] } ×2] }   무엇이라고 답했는지로 이야기가 갈리는 줄(8화 인터뷰).
//                           들린 글에 any가 있거나 녹음이 없으면(글자 확인, 넘기기) 첫 답으로 본다. 들린 글이 있는데 any가 없으면 again으로 한 번 되묻고,
//                           그래도 없으면 두 답을 보여 고르게 한다. 고른 답의 items가 그 자리에 이어진다
//             room?:true, from:<자리>, byCell:{ '<door>.<addr>.<team>':{ id, 대사, modelAudio, blanks, answerSec, reviewed, to? } ×8 }   방에서 보내는 답(5화).
//                           자리는 받는 멤버(leader|visual|maknae|partner)이고 reaskBy도 그 자리다. 칸은 CELLS 여덟을 모두 둔다.
//                           칸의 id는 말하기 서버의 칸 항목 id(<줄 id>:<칸>)다. 줄 id는 대본 줄 id 그대로이고 학습 기록에도 그 id를 적는다.
//                           판정을 보낼 때만 학생 칸의 id를 보낸다. 줄 자체의 칸(대사 …)은 첫 칸(CELLS[0])과 같다
//   self      대사, audio, how?:T                             일부러 틀린 내 말(3화). 내 줄처럼 보이고 모범 읽기 소리로 들려주지만 마이크를 켜지 않고,
//                                                            판정하지도 학습 기록에 남기지도 않는다. 말한 줄로 세지 않는다
//             typed?:'room'|'dm'   글로 보내는 내 말(7화). 소리 칸(audio)이 없고, 누르면 휴대폰에 내 말풍선으로 남는다. 저장하지 않는다.
//                           room은 다섯의 방이고 names(방 이름)를, dm은 1:1 문자이고 room:T(받는 사람)를 둔다. thread?는 그 방에 먼저 와 있던 글이다(room은 방 글 message의 꼴, dm은 { from:<역>, 대사 }),
//                           status?:대사는 보낸 뒤 말풍선 아래에 남는 상태(「전송됨. 읽지 않음」)다
//             family?:true  가족에게 하는 말(7화, 8화). skippable:true와 함께 두고, 보내지 않고 넘어갈 수 있다
//             aloud?:true   가족에게 소리 내어 하는 말(8화). 소리 칸이 없고, 녹음도 판정도 하지 않는다. family, skippable과 함께 둔다
//             byTeam?:{ rivet:{ 대사, audio }, noctin:{…} }   팀 이름이 든 인사(8화)면 위 대사 대신 이것만 둔다
//             byDream?:{ idol:대사, actor:대사 }   문마다 다른 글
//             count?:0~5    몇 번째인지 세는 작은 표시(7화의 한 번만 더). stage에도 둘 수 있고, 0이면 걷는다
//   stage     still?, caption?:T, byDream?:{ idol:T, actor:T }, inner?:대사, goal?:true, holdMs?   사진을 바꾸거나 한 줄 자막을 띄우고 저절로 넘어간다(하나는 있다).
//                                                            byDream은 꿈마다 다른 자막이다(첫 오디션의 꿈으로 고른다)
//                                                            inner는 소리 없이 내 줄 자리에 보이는 속말이다(4화, 5화). caption, still과 함께 올 수 있다
//                                                            goal은 합격 전화 뒤의 시즌 목표 한 줄이고 byDream(문으로 고른다)을 꼭 둔다(5화)
//             setup?:true   장면을 여는 한 줄(6화부터 모든 이야기 장면의 첫 줄): 어디서, 누가, 무엇을 하려는 참인지. 조금 더 오래 머문다
//             retake?:{ of:<학생 줄 id>, any:[말…], line:갈래 값(대사 + { modelAudio }) }   감독이 청한 한 번 더(6화). 녹음만 하고 보내지도 판정하지도 않는다.
//                           of 줄에서 들린 글 가운데 any가 든 문장을 보이고, 없으면 line을 보인다. 두 테이크를 들어 보고 하나를 고른다
//   screen    view, still? 과 view마다의 칸(VIEWS)               눌러야 넘어간다
//   choice    question:T, options:[{ id, label:T, items:[줄] } ×2(6화부터 ×2~3)]   고른 쪽의 줄을 보인 뒤 다음 줄로 모인다.
//                                                            6화의 말투 고르기는 갈래 안에 학생 줄까지 모두 든다. 세고 다시 할 때도 고른 갈래의 줄만 본다
//             family?:<갈래 id>   가족을 묻는 고르기(8화 발표). 가족 이야기를 넘어가기로 한 학생에게는 묻지 않고 이 갈래로 간다
//   fragment  fragment:'apply'                                 지원서. 2화 2번 장면의 마지막 줄
//             fragment:'color', colors:[{ id, name:T, hex }]   멤버 색(5화). 방 장면의 방 줄 뒤에 오고 아이돌 문만 보인다
//
// 방(5화)의 글을 고르는 차례: message의 바탕 칸 ← byTeam[팀] ← byDream[꿈 또는 문]이 title, text, meaning, meaningMn을 덮는다.
//   팀 둘과 꿈 둘의 네 판이 모두 대사(와 공지, 카드면 title)를 갖춰야 한다. {리더}, {팀} 같은 자리는 강의가 byTeam으로 미리 채운다.

export const LESSON_VERSION = 2;
/** 화마다의 꼴. scenes는 장면 차례마다의 갈래(마지막은 늘 review), fragment는 지원서가 마지막 줄로 오는 장면(없으면 null), card는 끝 카드의 줄 수,
 *  setup은 이야기 장면마다 여는 한 줄이 있어야 하는지(6화부터), review는 처음 보는 대사의 수(없으면 5), parts는 부분 카드가 서는 장면들.
 *  8화의 것: family는 가족 이야기 안내가 있어야 하는지, quietScene은 뜻이 없는 장면, last는 마지막 화인지(예고가 없고 다시 하기 장면 뒤에 after가 있다). */
export const EPISODES = Object.freeze({
 s1e02: Object.freeze({ n: 2, scenes: Object.freeze({ 1: 'story', 2: 'story', 3: 'audition', 4: 'story', 5: 'review' }), fragment: 2, card: 4 }),
 s1e03: Object.freeze({ n: 3, scenes: Object.freeze({ 1: 'story', 2: 'story', 3: 'story', 4: 'story', 5: 'review' }), fragment: null, card: 4 }),
 s1e04: Object.freeze({ n: 4, scenes: Object.freeze({ 1: 'story', 2: 'story', 3: 'story', 4: 'story', 5: 'story', 6: 'review' }), fragment: null, card: 3 }),
 s1e05: Object.freeze({ n: 5, scenes: Object.freeze({ 1: 'story', 2: 'story', 3: 'story', 4: 'story', 5: 'story', 6: 'story', 7: 'story', 8: 'review' }), fragment: null, card: 5 }),
 s1e06: Object.freeze({ n: 6, scenes: Object.freeze({ 1: 'story', 2: 'story', 3: 'story', 4: 'story', 5: 'story', 6: 'story', 7: 'story', 8: 'review' }), fragment: null, card: 6, setup: true, review: 6, parts: Object.freeze([5]) }),
 s1e07: Object.freeze({ n: 7, scenes: Object.freeze({ 1: 'story', 2: 'story', 3: 'story', 4: 'story', 5: 'story', 6: 'story', 7: 'story', 8: 'review' }), fragment: null, card: 4, setup: true, review: 6, parts: Object.freeze([6]) }),
 s1e08: Object.freeze({ n: 8, scenes: Object.freeze({ 1: 'story', 2: 'story', 3: 'story', 4: 'story', 5: 'story', 6: 'story', 7: 'story', 8: 'story', 9: 'review' }), fragment: null, card: 4, setup: true, review: 6, parts: Object.freeze([8]), family: true, quietScene: 7, last: true }),
});
/** 그 화의 장면 수. 재생기와 가짜 통로가 이 수로 센다. */
export const sceneCount = (ep) => Object.keys(EPISODES[ep]?.scenes || {}).length;
/** 2화의 이름과 장면 갈래(앞서 쓰던 이름이라 남겨 둔다). 새로 쓰는 곳은 EPISODES를 본다. */
export const EPISODE = 's1e02';
export const SCENE_KINDS = EPISODES.s1e02.scenes;
export const ITEM_TYPES = Object.freeze(['actor', 'student', 'self', 'stage', 'screen', 'choice', 'fragment']);
export const DREAMS = Object.freeze(['idol', 'actor']);
export const TEAMS = Object.freeze(['rivet', 'noctin']);
/** 방(5화)의 멤버 자리. */
export const SEATS = Object.freeze(['leader', 'visual', 'maknae', 'partner']);
/** 학생 칸 여덟: 「<door>.<addr>.<team>」. 차례는 판정기의 CALL_CELLS(tools/lib/드라마판정.mjs)와 같고 첫 칸이 줄 자체의 칸이다.
 *  addr는 학생이 손위 멤버를 부르는 말의 로마자다(언니 eonni, 형 hyeong, 선배 seonbae). 언니는 늘 리벳, 형은 늘 녹틴이다. */
export const CELLS = Object.freeze(DREAMS.flatMap((door) => ['eonni.rivet', 'hyeong.noctin', 'seonbae.rivet', 'seonbae.noctin'].map((pair) => `${door}.${pair}`)));
/** 방 message의 갈래 → roomScene.lines의 kind(대본의 글 이름). */
export const ROOM_KINDS = Object.freeze({ invite: '방알림', notice: '공지', card: '카드', bubble: '방' });
// 화면 글(screen)의 모양. 값은 그 모양에 있어야 하는 칸이다.
//   chat    room:T, kind:'friends'|'class', messages:[{ from:<역|'me'>, 대사, photo? }]   단톡방. 앞 줄과 방(room.ko)이 같으면 이어서 쌓는다.
//                                                                                 photo는 그 말에 붙은 사진('media/<이름>'이나 null)이고 말 위에 작게 보인다.
//                                                                                 day?:T는 그 말 앞에 두는 날짜 줄이다(6화 「5월」).
//                                                                                 from이 me인 말에는 status?:대사(8화 「읽음」)와 byDream?(문마다 다른 글)을 둘 수 있다
//   unread  counts:[38,37,36]                                                  바로 앞 chat의 마지막 말 옆에서 줄어드는 숫자
//   notice  lines:[대사 + { role:'kicker'|'title'|'body' }], lookup?:대사           게시판 공고. lookup은 낱말을 눌러 여는 사전 한 줄이고 글이 공고에 있어야 한다(6화)
//   monitor scenes:[장면 번호…]                                                그 장면들에서 이번에 오간 말을 내 녹음과 함께 처음부터 다시 튼다(6화). 앞선 장면이나 지금 장면만
//   postit  byDream:{ idol:대사, actor:대사 }                                     방문의 쪽지
//   result  lines:[대사 + { role }]                                              결과 게시판
//   inner   byCountry:{ yes:대사, no:대사 }, countries:{ yes:[나라], no:[나라] }      속말. 확인된 나라의 학생에게만 보이고 없으면 건너뛴다
//   fridge  door?:대사, notes?:[대사 + { id, from:'me'|'neighbor' }], strike?:{ note, text }
//           기숙사 냉장고 문(3화). 첫 fridge 줄이 문 글과 쪽지로 판을 열고, 판이 이어지는 동안 다음 fridge 줄은 쪽지를 더하거나
//           앞서 붙은 쪽지(note)의 한 글자(text)에 빨간 줄을 긋는다. 셋 가운데 하나는 있어야 한다
//   chat의 kind 'dm'은 1:1 문자다(4화). room은 보낸 사람 이름이다
//   call    caller:T, lines:[T…]                                              걸려 온 통화(4화). 소리 없는 우리말 덩이 글을 화면 언어로 보인다
//           caller:T, from:<분>, time:T                                        이어지는 통화(8화). 통화 시간이 그 분부터 흐르고, 장면이 바뀔 때까지 화면 위에 남는다
//   script  lines?:[대사 + { role:'line'|'struck'|'revised', of? }], margin?:[대사 + { by:<역> }]   대본 한 쪽(4화, 5화). 둘 가운데 하나는 있다.
//           앞 줄도 script면 이어서 쌓는다. revised의 of는 앞서 나온 고르기 학생 줄의 id이고, 그때는 고른 후보의 대사로 바꿔 보인다
//   room    id:<대본 줄 id>, names:{ idol:{ rivet:T, noctin:T }, actor:T }, members?:{ from, to }, message   그날 밤의 방(5화).
//           message = { kind:'invite'|'notice'|'card'|'bubble', from?:<자리>, title?:T, 대사, byTeam?, byDream? }. 앞 줄도 room이면 이어서 쌓는다.
//           names는 방의 첫 줄에 꼭 둔다
//           read:true면 저장하지 않고 읽기만 하는 방이다(7화). 방 장면(roomScene) 밖에 두고, 줄마다 names가 있어야 한다
//   paper   label:T, title?:대사나 갈래, lines:[대사나 갈래 + { role:'line'|'struck'|'revised' }]   이야기 속 종이 하나(7화 시간표, 메일, 일정표, 사유서, 벽의 약속, 학보 기사).
//           label은 무슨 종이인지다. 처음부터 다 보이고, 지운 줄(struck) 바로 아래에 고친 줄(revised)이 온다
//   again   still, speaker, 대사, audio                                          앞 화의 소리를 다시 듣기(7화). 「듣기」를 눌러야 소리가 나고 이번에는 자막이 함께 뜬다. 몇 번이든 다시 듣는다
//   chat, room, call과 글로 보내는 내 말에는 clock?:'19:10'(휴대폰의 시각)을 둘 수 있다
//   아래 셋은 다시 하기 장면의 after에만 온다(8화):
//   seats   total, halls:{ idol, actor }   내 객석. 도움 없이 말한 줄 수만큼 자리가 켜진다. 한쪽 = { base, people(사진), w, h, sit, reserved:[x, y, 반지름], seats:[[x, y, 너비, 높이, 조각 x, 조각 y] ×total] }
//   reward                                문마다의 보상(응원봉, 크레딧). 그림은 재생기가 화면 조각(일정.mjs)으로 그린다
//   recap   frames:[{ ep:1~8, still, voice?:상대의 말 하나 } ×8]   여덟 화 되감기. 말은 앞 화의 소리 그대로다
export const VIEWS = Object.freeze(['chat', 'unread', 'notice', 'postit', 'result', 'inner', 'fridge', 'call', 'script', 'room', 'monitor', 'paper', 'again']);
/** 다시 하기 장면 뒤(after)에만 오는 화면(8화). */
export const AFTER_VIEWS = Object.freeze(['seats', 'reward', 'recap']);

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const filled = (v) => typeof v === 'string' && v.trim().length > 0;
/** 갈래 값이 팀이나 문으로 갈려 있으면 그 이름들(TEAMS나 DREAMS), 아니면 null. */
export const fanKeys = (v) => (isObject(v) ? [TEAMS, DREAMS].find((keys) => keys.some((k) => Object.hasOwn(v, k))) ?? null : null);
/** 갈래 값을 지금 팀과 문(합격 전에는 꿈)으로 끝까지 편다. 갈리지 않은 값은 그대로다. */
export function fan(v, { team, dream }) {
 let one = v;
 for (let keys = fanKeys(one); keys; keys = fanKeys(one)) one = keys === TEAMS ? one[team === 'noctin' ? 'noctin' : 'rivet'] : one[dream === 'actor' ? 'actor' : 'idol'];
 return one;
}

/** 강의 하나를 끝까지 확인한다. 어긋나면 자리와 까닭을 모아 한 번에 던지고, 맞으면 셈을 돌려준다. */
export function checkStoryLesson(file) {
 const problems = [];
 const bad = (where, why) => { problems.push(`${where}: ${why}`); };
 const count = { scenes: 0, students: 0, actors: 0, sounds: 0, soundsMissing: [], stills: 0, stillsMissing: [] };
 const ids = new Set();

 const T = (v, where) => {
  if (!isObject(v)) return bad(where, '{ ko, en, mn } 묶음이 아니다');
  for (const k of ['ko', 'en', 'mn']) if (!filled(v[k])) bad(where, `${k} 글이 없다`);
 };
 const media = (v, where, kind) => {
  if (v === null) { count[kind === 'sound' ? 'soundsMissing' : 'stillsMissing'].push(where); return; }
  if (typeof v !== 'string' || !/^media\/[A-Za-z0-9_.-]+$/.test(v)) return bad(where, `'media/<이름>'이나 null이 아니다: ${JSON.stringify(v)}`);
  count[kind === 'sound' ? 'sounds' : 'stills'] += 1;
 };
 const KEYS = /\{[^}]*\}/g;
 const line = (v, where) => {
  if (!isObject(v)) return bad(where, '대사가 아니다');
  for (const [k, only] of [['text', '{이름}'], ['meaning', '{name}'], ['meaningMn', '{name}']]) {
   if (!filled(v[k])) { bad(where, `${k}가 없다`); continue; }
   for (const key of v[k].match(KEYS) || []) if (key !== only) bad(where, `${k}에 채우지 않은 자리 키가 남았다: ${key}`);
  }
 };
 const speaker = (v, where, lesson) => { if (!filled(v) || !isObject(lesson.speakers?.[v])) bad(where, `모르는 역: ${v}`); };
 const id = (v, where) => {
  if (!filled(v) || !/^[A-Za-z0-9_.-]{1,60}$/.test(v)) return bad(where, `줄 이름이 없거나 꼴이 다르다: ${v}`);
  if (ids.has(v)) bad(where, `줄 이름이 겹친다: ${v}`);
  ids.add(v);
 };

 // 갈래 값: 팀이나 문으로 갈렸으면 두 쪽을 모두 갖췄는지 보고 끝 값마다 leaf를 부른다.
 const each = (v, where, leaf) => {
  const keys = fanKeys(v);
  if (!keys) return leaf(v, where);
  for (const k of Object.keys(v)) if (!keys.includes(k)) bad(where, `갈래의 키가 ${keys.join(', ')}가 아니다: ${k}`);
  for (const k of keys) { if (v[k] === undefined) bad(where, `${k} 쪽이 없다`); else each(v[k], `${where} ${k}`, leaf); }
 };
 const stillOf = (v, where) => each(v, where, (one, at) => media(one ?? null, at, 'still'));
 // 들린 말로 답이 갈리거나 앞에서 고른 것으로 답이 갈리는 줄은 앞에 나온 학생 줄을 가리켜야 한다.
 const spokenIds = new Set();
 const words = (list, where) => { if (!Array.isArray(list) || !list.length || list.some((w) => !filled(w))) bad(where, '찾을 말(any)이 없다'); };
 // 상대의 말 하나. 팀, 문, 고른 것, 들은 말로 안쪽에 겹쳐 갈릴 수 있고, 어느 쪽으로 펴도 사람과 대사와 소리 칸이 있어야 한다.
 function voice(one, where, lesson) {
  if (!isObject(one)) return bad(where, '대사가 아니다');
  const splits = ['byTeam', 'byDream', 'byPick', 'heard'].filter((k) => one[k] !== undefined);
  if (splits.length > 1) return bad(where, `${splits.join(', ')}가 한 칸에 함께 있다`);
  if (!splits.length) { speaker(one.speaker, where, lesson); line(one, where); media(one.audio ?? null, `${where} 소리`, 'sound'); return; }
  for (const x of ['text', 'meaning', 'meaningMn', 'audio']) if (x in one) bad(where, `갈래 밖에 ${x}가 있다. 한쪽에서 빠진 것이 이 값으로 메워진다`);
  const [k] = splits, { [k]: split, ...rest } = one, down = (part, at) => voice(isObject(part) ? { ...rest, ...part } : null, at, lesson);
  if (k === 'byTeam' || k === 'byDream') { for (const x of k === 'byTeam' ? TEAMS : DREAMS) down(split?.[x], `${where} ${x}`); return; }
  if (k === 'byPick') {
   const want = picks.get(split?.of), got = Object.keys(split?.lines ?? {});
   if (!want) return bad(where, `앞서 나온 고르기 학생 줄이 아니다: ${split?.of}`);
   if (want.length !== got.length || want.some((x) => !got.includes(x))) bad(where, `고른 것마다의 답이 후보와 짝이 맞지 않는다: 후보 ${want.join(', ')}, 답 ${got.join(', ')}`);
   for (const x of got) down(split.lines[x], `${where} ${x}`);
   return;
  }
  if (!spokenIds.has(split?.of)) bad(where, `앞서 나온 학생 줄이 아니다: ${split?.of}`);
  words(split?.any, where);
  for (const x of ['yes', 'no']) down(split?.[x], `${where} ${x}`);
 }

// 말하는 한 판(줄 자체, 고르기 후보, 방의 학생 칸)이 판정과 학습 기록에 닿는 칸을 모두 가졌는가.
 function spoken(one, where, { skill = true } = {}) {
  line(one, where);
  if (skill) {
   if (!filled(one.skill)) bad(where, '능력 이름(skill)이 없다. 이 줄은 학습 기록에 남지 않는다');
   if (![1, 2, 3].includes(one.difficulty)) bad(where, `난도가 1, 2, 3이 아니다: ${one.difficulty}`);
   if (!filled(one.to)) bad(where, '듣는 사람(to)이 없다');
  }
  if (!Array.isArray(one.blanks) || !one.blanks.length || one.blanks.some((b) => !filled(b) || !String(one.text).includes(b))) bad(where, '빈칸 핵심말(blanks)이 없거나 대사 글에 없다');
  if (!Number.isInteger(one.answerSec) || one.answerSec < 1) bad(where, 'answerSec이 없다');
  if (typeof one.reviewed !== 'boolean') bad(where, 'reviewed가 참거짓이 아니다');
  media(one.modelAudio ?? null, `${where} 모범 읽기`, 'sound');
  if ('spec' in one) bad(where, '판정 명세(spec)가 강의에 실렸다');
 }
 // 줄 자체의 칸이 첫 판과 같은가(고르기의 첫 후보, 방의 첫 칸). 줄을 그대로 읽는 곳이 첫 판을 보게 한다.
 const SAME = ['text', 'meaning', 'meaningMn', 'modelAudio', 'blanks', 'answerSec', 'reviewed'];
 const sameAs = (item, first, where, keys) => { for (const k of keys) if (first && JSON.stringify(item[k]) !== JSON.stringify(first[k])) bad(where, `줄 자체의 ${k}가 첫 판과 다르다`); };
 const picks = new Map();                                                 // 고르기 학생 줄 id → 후보 id들
 const forks = new Map();                                                 // 갈림이 있는 학생 줄 id → 고르는 답 id들
 function student(item, where, lesson, sceneNo) {
  count.students += 1;
  spokenIds.add(item.id);
  spoken(item, where);
  if (item.take !== undefined && item.take !== true) bad(where, `해 보는 30초 표시가 true가 아니다: ${item.take}`);
  if (item.room !== undefined && item.room !== true) bad(where, `방 표시가 true가 아니다: ${item.room}`);
  if (item.pick !== undefined || item.candidates !== undefined) {
   T(item.pick, `${where} 고르는 물음`);
   if (item.room) bad(where, '방의 학생 줄은 후보를 고르지 않는다');
   if (!Array.isArray(item.candidates) || !(shape.setup ? [2, 3] : [3]).includes(item.candidates.length)) bad(where, shape.setup ? '고를 후보가 둘이나 셋이 아니다' : '고칠 대사 후보가 셋이 아니다');
   else {
    const drawn = item.candidates.filter((c) => c?.art !== undefined || c?.label !== undefined);
    if (drawn.length && drawn.length !== item.candidates.length) bad(where, '그림으로 고르는 후보와 글로 고르는 후보가 섞여 있다');
    for (const c of drawn) { media(c.art ?? null, `${where} ${c.id} 그림`, 'still'); T(c.label, `${where} ${c.id} 그림 이름`); }
    item.candidates.forEach((c, k) => {
     const at = `${where} 후보 ${k + 1}`;
     if (!isObject(c)) return bad(at, '후보가 아니다');
     if (k === 0) { if (c.id !== item.id) bad(at, `첫 후보의 id가 줄 id와 다르다: ${c.id}`); } else id(c.id, at);
     spoken(c, at);
    });
    sameAs(item, item.candidates[0], where, [...SAME, 'skill', 'to', 'difficulty']);
    picks.set(item.id, item.candidates.map((c) => c?.id));
   }
  }
  if (item.slot !== undefined && (item.slot !== 'ownLine' || !Array.isArray(item.candidates) || item.candidates.length !== 3)) bad(where, `이미 고른 값을 쓰는 자리가 아니다: ${item.slot}`);
  if (item.card !== undefined && item.card !== false) bad(where, `대사 카드 없이 하는 줄의 표시가 false가 아니다: ${item.card}`);
  if (item.byDream !== undefined) {
   if (item.candidates || item.byCell) bad(where, '문마다의 보기와 후보나 칸이 함께 있다');
   for (const d of DREAMS) for (const x of ['text', 'meaning', 'meaningMn', 'modelAudio', 'blanks']) if (x in item && !(isObject(item.byDream?.[d]) && x in item.byDream[d])) bad(where, `문마다의 보기 ${d}에 ${x}가 없다`);
   for (const d of DREAMS) spoken({ ...item, ...(isObject(item.byDream?.[d]) ? item.byDream[d] : { text: null }) }, `${where} ${d}`);
  }
  if (item.mismatch !== undefined) each(item.mismatch, `${where} 말투가 다를 때`, (one, at) => voice(one, at, lesson));
  if (item.room) {
   if (!SEATS.includes(item.from)) bad(where, `받는 자리가 ${SEATS.join(', ')}가 아니다: ${item.from}`);
   if (item.reaskBy !== item.from) bad(where, `방의 학생 줄은 받는 자리가 되묻는다: reaskBy ${item.reaskBy}, from ${item.from}`);
  } else if (item.from !== undefined) bad(where, '방 표시(room) 없이 from이 있다');
  if (item.room || item.byCell !== undefined) {
   if (!isObject(item.byCell)) bad(where, '학생 칸(byCell)이 없다');
   else {
    for (const key of Object.keys(item.byCell)) if (!CELLS.includes(key)) bad(where, `모르는 학생 칸: ${key}`);
    for (const key of CELLS) {
     const cell = item.byCell[key], at = `${where} ${key}`;
     if (!isObject(cell)) { bad(at, '학생 칸이 없다'); continue; }
     if (cell.id !== `${item.id}:${key}`) bad(at, `칸 id가 ${item.id}:${key}가 아니다: ${cell.id}`);
     spoken(cell, at, { skill: false });
     if ('to' in cell && !filled(cell.to)) bad(at, '듣는 사람(to)이 비었다');
    }
    sameAs(item, item.byCell[CELLS[0]], where, SAME);
   }
  }
  if (item.unrecorded !== undefined && item.unrecorded !== true) bad(where, `학습 기록에 남기지 않는 줄의 표시가 true가 아니다: ${item.unrecorded}`);
  if (item.familySeat !== undefined && (item.familySeat !== true || !shape.family)) bad(where, `가족이 나오는 줄의 표시가 true가 아니거나 안내가 없는 화에 있다: ${item.familySeat}`);
  if (item.branch !== undefined) {
   const { any, again, options } = isObject(item.branch) ? item.branch : {};
   words(any, where); voice(again, `${where} 되묻는 말`, lesson);
   if (item.candidates || item.byCell || item.room) bad(where, '갈림이 고르기나 칸과 함께 있다');
   if (!Array.isArray(options) || options.length !== 2 || options.some((o) => !filled(o?.id) || o?.items?.[0]?.type !== 'self' || o.items.slice(1).some((x) => x?.type !== 'actor'))) bad(where, '갈림에서 고를 답이 내 말로 시작하는 둘이 아니다');
   else { forks.set(item.id, options.map((o) => o.id)); for (const o of options) items(o.items, `${where} 답 ${o.id}`, lesson, sceneNo, shape, false); }
  }
  each(item.reaskBy, `${where} 되묻는 사람`, (who, at) => { if (!Array.isArray(lesson.reasks?.[who])) bad(at, `되묻는 사람(reaskBy)의 되묻기가 없다: ${who}`); });
 }
 // 일부러 틀린 내 말: 판정하지 않는 줄이라 은행과 학습 기록에 닿는 칸(능력, 듣는 사람, 녹음 상한, 빈칸, 되묻기)이 있으면 안 된다.
 function self(item, where, lesson) {
  if (item.byTeam !== undefined) {
   if (['text', 'audio', 'byDream', 'typed', 'aloud', 'thread', 'status', 'family', 'skippable'].some((x) => item[x] !== undefined)) bad(where, '팀마다의 글과 다른 글이 함께 있다');
   for (const team of TEAMS) { line(item.byTeam?.[team], `${where} ${team}`); media(item.byTeam?.[team]?.audio ?? null, `${where} ${team} 소리`, 'sound'); }
  } else line(item, where);
  if (item.byDream !== undefined) for (const d of DREAMS) line(item.byDream?.[d], `${where} ${d}`);
  if (item.aloud !== undefined) {
   if (item.aloud !== true || item.family !== true || item.skippable !== true || 'audio' in item || item.typed !== undefined) bad(where, '가족에게 소리 내어 하는 말은 소리 칸 없이 family, skippable과 함께 둔다');
   if (!shape.family) bad(where, '가족 이야기 안내가 없는 화에 있다');
  } else if (item.byTeam !== undefined) { /* 위에서 다 보았다 */ }
  else if (item.typed === undefined) {
   media(item.audio ?? null, `${where} 소리`, 'sound');
   for (const k of ['thread', 'status', 'family', 'skippable']) if (k in item) bad(where, `글로 보내는 말이 아닌데 ${k}가 있다`);
  } else {
   if (!['room', 'dm'].includes(item.typed)) bad(where, `글로 보내는 곳이 room, dm이 아니다: ${item.typed}`);
   if ('audio' in item) bad(where, '글로 보내는 말에 소리 칸이 있다');
   if (item.typed === 'room') { roomNames(item.names, where); if (!isObject(lesson.members)) bad(where, '방 멤버(lesson.members)가 없다'); } else T(item.room, `${where} 받는 사람`);
   if (item.thread !== undefined) {
    if (!Array.isArray(item.thread) || !item.thread.length) bad(where, '먼저 와 있던 글(thread)이 비었다');
    else item.thread.forEach((m, i) => { const at = `${where} 먼저 온 글[${i}]`; if (item.typed === 'room') roomText(m, at); else { speaker(m?.from, at, lesson); line(m, at); } });
   }
   if (item.status !== undefined) { if (item.typed !== 'dm') bad(where, '보낸 뒤의 상태는 1:1 문자에만 둔다'); line(item.status, `${where} 상태`); }
   clock(item, where);
   if (item.family !== undefined && (item.family !== true || item.skippable !== true)) bad(where, '가족에게 하는 말은 넘어갈 수 있어야 한다(family와 skippable을 함께 true로 둔다)');
   if (item.skippable !== undefined && item.skippable !== true) bad(where, `넘어가기 표시가 true가 아니다: ${item.skippable}`);
  }
  if (item.how !== undefined) T(item.how, `${where} 말투`);
  for (const k of ['skill', 'to', 'answerSec', 'reviewed', 'blanks', 'reaskBy', 'modelAudio', 'spec', 'goal']) if (k in item) bad(where, `판정하지 않는 내 말에 ${k}가 있다. 이 줄은 말한 줄로도 학습 기록으로도 세지 않는다`);
 }

 const roomNames = (names, where) => { for (const team of TEAMS) T(names?.idol?.[team], `${where} 방 이름 idol ${team}`); T(names?.actor, `${where} 방 이름 actor`); };
 const clock = (item, where) => { if (item.clock !== undefined && !/^\d{1,2}:\d{2}$/.test(String(item.clock))) bad(where, `휴대폰의 시각이 19:10 꼴이 아니다: ${item.clock}`); };
 // 팀이나 문마다 갈린 글 하나(종이의 제목과 줄): 어느 쪽으로 펴도 대사 꼴이어야 한다.
 function split(one, where) {
  const all = isObject(one) ? [['byTeam', TEAMS], ['byDream', DREAMS]].filter(([k]) => one[k] !== undefined) : [], [keys] = all;
  if (all.length > 1) bad(where, 'byTeam과 byDream이 한 칸에 함께 있다');
  if (!keys) return line(one, where);
  for (const x of keys[1]) split(one[keys[0]]?.[x], `${where} ${x}`);
 }

 // 냉장고 판의 쪽지 이름은 판이 이어지는 동안(장면 하나) 겹치지 않아야 빨간 줄을 그을 쪽지를 찾는다.
 let notes = new Map();
 let passed = false, colored = false, inAfter = false, quiet = false;
 // 다시 하기 장면 뒤의 화면(8화): 내 객석, 문마다의 보상, 되감기.
 function ending(item, where, lesson) {
  if (item.view === 'seats') {
   if (!Number.isInteger(item.total) || item.total < 1) bad(where, `자리 수가 없다: ${item.total}`);
   for (const d of DREAMS) {
    const hall = item.halls?.[d], at = `${where} ${d}`;
    if (!isObject(hall)) { bad(at, '객석이 없다'); continue; }
    for (const k of ['base', 'people']) media(hall[k] ?? null, `${at} ${k}`, 'still');
    if (!(hall.w > 0 && hall.h > 0) || typeof hall.sit !== 'boolean' || hall.reserved?.length !== 3) bad(at, '객석 그림의 크기나 맨 앞 가운데 자리가 없다');
    if (!Array.isArray(hall.seats) || hall.seats.length !== item.total || hall.seats.some((s) => !Array.isArray(s) || s.length !== 6 || s.some((n) => !Number.isFinite(n)))) bad(at, `자리가 ${item.total}개가 아니거나 꼴이 다르다`);
   }
  } else if (item.view === 'recap') {
   if (!Array.isArray(item.frames) || item.frames.map((f) => f?.ep).join() !== '1,2,3,4,5,6,7,8') return bad(where, '되감기가 1화부터 8화까지 여덟 장이 아니다');
   item.frames.forEach((f) => { stillOf(f.still ?? null, `${where} ${f.ep}화 사진`); if (f.voice !== undefined) voice(f.voice, `${where} ${f.ep}화 말`, lesson); });
   if (item.frames.filter((f) => f.voice).length > 6) bad(where, '되감기의 말이 여섯을 넘는다');
  }
 }
 function screen(item, where, lesson, sceneNo) {
  if (inAfter && AFTER_VIEWS.includes(item.view)) return ending(item, where, lesson);
  if (!VIEWS.includes(item.view)) return bad(where, `모르는 화면 글: ${item.view}`);
  const lines = (list, at, extra) => {
   if (!Array.isArray(list) || !list.length) return bad(at, '글이 없다');
   list.forEach((one, i) => { line(one, `${at}[${i}]`); extra?.(one, `${at}[${i}]`); });
  };
  clock(item, where);
  if (item.clock !== undefined && !['chat', 'room', 'call'].includes(item.view)) bad(where, `휴대폰이 아닌 화면에 시각이 있다: ${item.view}`);
  if (item.view === 'chat') {
   T(item.room, `${where} 방 이름`);
   if (!['friends', 'class', 'dm'].includes(item.kind)) bad(where, `단톡방 갈래가 friends, class, dm이 아니다: ${item.kind}`);
   lines(item.messages, `${where} 말`, (m, at) => {
    if (m.from !== 'me') speaker(m.from, at, lesson);
    if ((m.status !== undefined || m.byDream !== undefined) && (m.from !== 'me' || item.kind !== 'dm')) bad(at, '읽음 표시와 문마다의 글은 1:1 문자의 내 말에만 둔다');
    if (m.status !== undefined) line(m.status, `${at} 상태`);
    if (m.byDream !== undefined) for (const d of DREAMS) line(m.byDream?.[d], `${at} ${d}`);
    if ('photo' in m) media(m.photo, `${at} 사진`, 'still'); if (m.day !== undefined) T(m.day, `${at} 날짜`);
   });
  } else if (item.view === 'unread') {
   if (!Array.isArray(item.counts) || item.counts.length < 2 || item.counts.some((n) => !Number.isInteger(n) || n < 0)) bad(where, '안 읽음 숫자가 없다');
  } else if (item.view === 'notice' || item.view === 'result') {
   lines(item.lines, `${where} 줄`, (l, at) => { if (!['kicker', 'title', 'body'].includes(l.role)) bad(at, `줄 구실이 kicker, title, body가 아니다: ${l.role}`); });
   if (item.lookup !== undefined) { line(item.lookup, `${where} 사전`); if (item.view !== 'notice' || !(item.lines || []).some((l) => String(l?.text).includes(item.lookup?.text))) bad(where, `사전의 낱말이 공고 글에 없다: ${item.lookup?.text}`); }
  } else if (item.view === 'postit') {
   for (const d of DREAMS) line(item.byDream?.[d], `${where} ${d}`);
  } else if (item.view === 'inner') {
   for (const k of ['yes', 'no']) {
    line(item.byCountry?.[k], `${where} ${k}`);
    if (!Array.isArray(item.countries?.[k]) || item.countries[k].some((c) => !filled(c))) bad(where, `${k} 나라 목록이 없다`);
   }
   const both = (item.countries?.yes || []).filter((c) => (item.countries?.no || []).includes(c));
   if (both.length) bad(where, `두 갈래에 함께 든 나라: ${both.join(', ')}`);
  } else if (item.view === 'fridge') {
   if (item.door === undefined && item.notes === undefined && item.strike === undefined) bad(where, '문 글도 쪽지도 빨간 줄도 없다');
   if (item.door !== undefined) line(item.door, `${where} 문 글`);
   if (item.notes !== undefined) lines(item.notes, `${where} 쪽지`, (note, at) => {
    if (!['me', 'neighbor'].includes(note.from)) bad(at, `쪽지를 쓴 사람이 me나 neighbor가 아니다: ${note.from}`);
    if (!filled(note.id)) return bad(at, '쪽지 이름이 없다');
    if (notes.has(note.id)) bad(at, `쪽지 이름이 겹친다: ${note.id}`);
    notes.set(note.id, note);
   });
   if (item.strike !== undefined) {
    const on = notes.get(item.strike?.note);
    if (!on) bad(`${where} 빨간 줄`, `앞서 붙은 쪽지가 아니다: ${item.strike?.note}`);
    // 볼펜 자국은 한 글자에만 긋는다(밑줄이나 형광펜처럼 글을 꾸미지 않는다).
    else if (!filled(item.strike.text) || [...item.strike.text].length !== 1 || !on.text.includes(item.strike.text)) bad(`${where} 빨간 줄`, `그 쪽지에 있는 한 글자가 아니다: ${item.strike.text}`);
   }
  } else if (item.view === 'call') {
   T(item.caller, `${where} 건 사람`);
   if (item.from !== undefined) { if (!Number.isInteger(item.from) || item.from < 1 || item.lines !== undefined) bad(where, `이어지는 통화의 시작이 분(정수)이 아니거나 통화 글이 함께 있다: ${item.from}`); T(item.time, `${where} 통화 시간`); }
   else if (!Array.isArray(item.lines) || !item.lines.length) bad(where, '통화 글이 없다');
   else item.lines.forEach((l, i) => T(l, `${where} 통화 글[${i}]`));
  } else if (item.view === 'script') {
   if (item.lines === undefined && item.margin === undefined) bad(where, '대본 줄도 여백 글도 없다');
   if (item.lines !== undefined) lines(item.lines, `${where} 대본 줄`, (l, at) => {
    if (!['line', 'struck', 'revised'].includes(l.role)) bad(at, `줄 구실이 line, struck, revised가 아니다: ${l.role}`);
    if (l.of !== undefined && (l.role !== 'revised' || !picks.has(l.of))) bad(at, `of는 앞서 나온 고르기 학생 줄을 가리키는 revised 줄에만 둔다: ${l.of}`);
   });
   if (item.margin !== undefined) lines(item.margin, `${where} 여백 글`, (l, at) => speaker(l.by, at, lesson));
  } else if (item.view === 'room') room(item, where, lesson);
  else if (item.view === 'monitor') {
   if (!Array.isArray(item.scenes) || !item.scenes.length || item.scenes.some((n) => !Number.isInteger(n) || n < 1 || n > sceneNo)) bad(where, `모니터에 틀 장면이 앞선 장면이나 지금 장면이 아니다: ${JSON.stringify(item.scenes)}`);
  } else if (item.view === 'paper') {
   T(item.label, `${where} 무슨 종이`);
   if (item.title !== undefined) split(item.title, `${where} 제목`);
   if (!Array.isArray(item.lines) || !item.lines.length) bad(where, '종이에 줄이 없다');
   else item.lines.forEach((l, i) => {
    split(l, `${where} 줄[${i}]`);
    if (!['line', 'struck', 'revised'].includes(l?.role)) bad(`${where} 줄[${i}]`, `줄 구실이 line, struck, revised가 아니다: ${l?.role}`);
    if (l?.role === 'revised' && item.lines[i - 1]?.role !== 'struck') bad(`${where} 줄[${i}]`, '고친 줄이 지운 줄 바로 아래에 있지 않다');
   });
  } else if (item.view === 'again') {
   speaker(item.speaker, where, lesson); line(item, where); media(item.audio ?? null, `${where} 소리`, 'sound');
   if (!('still' in item)) bad(where, '그날의 사진(still)이 없다');
  }
 }

 // 방(5화). 줄마다 팀 둘과 꿈 둘의 네 판을 펼쳐 모두 갖춰졌는지 본다.
 const OVERRIDE = ['title', 'text', 'meaning', 'meaningMn'];
 let roomLines = null;
 function room(item, where, lesson) {
  if (item.read !== undefined && (item.read !== true || roomLines)) bad(where, '읽기만 하는 방(read)은 true로, 방 장면 밖에만 둔다');
  if (!roomLines && item.read !== true) return bad(where, '방 줄이 roomScene이 있는 장면 밖에 있다');
  if (!roomLines && !isObject(lesson.members)) bad(where, '방 멤버(lesson.members)가 없다');
  if (!roomLines?.length && item.names === undefined) bad(where, '방의 첫 줄에 방 이름(names)이 없다');
  if (item.names !== undefined) roomNames(item.names, where);
  if (item.members !== undefined && (!Number.isInteger(item.members?.from) || !Number.isInteger(item.members?.to) || item.members.from < 1 || item.members.to <= item.members.from)) bad(where, `인원 표시가 { from, to }(from < to)가 아니다: ${JSON.stringify(item.members)}`);
  const m = roomText(item.message, where);
  if (m) roomLines?.push({ id: item.id, kind: ROOM_KINDS[m.kind] });
 }
 // 방 글 하나: 방 줄의 message이거나, 글로 보내는 말(7화)에 앞서 와 있던 글이다. 갈래를 모르면 null.
 function roomText(m, where) {
  if (!isObject(m) || !Object.hasOwn(ROOM_KINDS, m.kind)) return bad(where, `방 글의 갈래가 ${Object.keys(ROOM_KINDS).join(', ')}가 아니다: ${m?.kind}`), null;
  if (m.kind === 'invite' ? m.from !== undefined : !SEATS.includes(m.from)) bad(where, m.kind === 'invite' ? '방 알림에 쓴 사람이 있다' : `쓴 자리가 ${SEATS.join(', ')}가 아니다: ${m.from}`);
  for (const [k, by] of [['byTeam', TEAMS], ['byDream', DREAMS]]) {
   if (m[k] === undefined) continue;
   if (!isObject(m[k]) || Object.keys(m[k]).some((x) => !by.includes(x))) { bad(where, `${k}의 키가 ${by.join(', ')}가 아니다`); continue; }
   for (const [x, part] of Object.entries(m[k])) if (!isObject(part) || !Object.keys(part).length || Object.keys(part).some((f) => !OVERRIDE.includes(f))) bad(`${where} ${k}.${x}`, `${OVERRIDE.join(', ')}만 덮는다`);
  }
  for (const team of TEAMS) for (const dream of DREAMS) {
   const one = roomMessage(m, team, dream), at = `${where} ${team} ${dream}`;
   line(one, at);
   if (m.kind === 'notice' || m.kind === 'card') T(one.title, `${at} 제목`);
   else if (one.title !== undefined) bad(at, '제목은 공지와 카드에만 둔다');
  }
  return m;
 }

 function items(list, where, lesson, sceneNo, shape, top = true) {
  if (!Array.isArray(list) || !list.length) return bad(where, '줄이 없다');
  list.forEach((item, i) => {
   const at = `${where}[${i}]${item?.id ? ` ${item.id}` : ''}`;
   if (!isObject(item) || !ITEM_TYPES.includes(item.type)) return bad(at, `모르는 줄 꼴: ${item?.type}`);
   id(item.id, at);
   if (colored && roomLines && (item.room || item.view === 'room')) bad(at, '멤버 색 뒤에 방 줄이 있다');
   if ('still' in item) stillOf(item.still, `${at} 사진`);
   if (item.unless !== undefined && !forks.get(item.unless?.of)?.includes(item.unless.is)) bad(at, `앞선 갈림의 답이 아니다: ${JSON.stringify(item.unless)}`);
   if (item.gloss !== undefined && (item.gloss !== true || !quiet)) bad(at, '뜻이 돌아오는 표시(gloss)는 뜻이 없는 장면 안에만 둔다');
   if (item.family !== undefined && !['self', 'choice'].includes(item.type) && (item.family !== true || item.type !== 'actor' || !shape.family)) bad(at, `가족의 말 표시가 true가 아니거나 안내가 없는 화에 있다: ${item.family}`);
   if (inAfter && item.type !== 'screen') bad(at, '다시 하기 장면 뒤에는 화면만 온다');
   if (item.only !== undefined && !DREAMS.includes(item.only)) bad(at, `그 문에서만 나오는 줄의 문이 ${DREAMS.join(', ')}가 아니다: ${item.only}`);
   if (item.count !== undefined && (!shape.setup || !['self', 'stage'].includes(item.type) || !Number.isInteger(item.count) || item.count < 0 || item.count > 5)) bad(at, `세는 표시가 0부터 5까지의 수가 아니다: ${item.count}`);
   if (item.setup !== undefined && (item.setup !== true || item.type !== 'stage' || i !== 0 || !top || item.caption === undefined)) bad(at, '장면을 여는 한 줄은 장면 첫머리의 글이 있는 stage다');
   if (item.type === 'actor') {
    count.actors += 1;
    if (item.garbled !== undefined) T(item.garbled, `${at} 못 알아들은 말`);
    if (item.hometown !== undefined) T(item.hometown, `${at} 고향 칸 이름`);
    if (item.phone !== undefined && item.phone !== true) bad(at, `전화 표시가 true가 아니다: ${item.phone}`);
    if (item.quiet !== undefined && (item.quiet !== true || item.garbled !== undefined)) bad(at, `자막을 먼저 띄우지 않는 표시가 true가 아니거나 못 알아들은 말과 함께 있다: ${item.quiet}`);
    if (item.far !== undefined && item.far !== true) bad(at, `유리벽 너머 표시가 true가 아니다: ${item.far}`);
    if (item.event !== undefined) {
     if (item.event !== 'pass') bad(at, `모르는 일: ${item.event}`);
     else if (passed) bad(at, '합격 전화가 둘이다'); else passed = true;
    }
    if (item.bridge !== undefined) {
     if (['byTeam', 'byDream', 'byPick', 'heard'].some((k) => item[k] !== undefined)) bad(at, '다리 줄에 다른 갈래가 함께 있다');
     if (!passed) bad(at, '다리 줄 앞에 합격 전화(event:\'pass\')가 없다');
     speaker(item.speaker, at, lesson);
     if ('text' in item) bad(at, '다리 줄에 갈래 밖의 대사가 있다');
     for (const way of ['toIdol', 'toActor']) { const one = item.bridge?.[way]; line(one, `${at} ${way}`); media(one?.audio ?? null, `${at} ${way} 소리`, 'sound'); }
    } else voice(item, at, lesson);
   } else if (item.type === 'student') {
    student(item, at, lesson, sceneNo);
    if (item.room) {
     if (!roomLines) bad(at, '방의 학생 줄이 roomScene이 있는 장면 밖에 있다');
     else roomLines.push({ id: item.id, kind: '학생' });
    }
   }
   else if (item.type === 'self') self(item, at, lesson);
   else if (item.type === 'stage') {
    if (item.caption !== undefined) each(item.caption, `${at} 자막`, T);
    if (item.retake !== undefined) {
     if (!spokenIds.has(item.retake?.of)) bad(at, `한 번 더 할 줄이 앞서 나온 학생 줄이 아니다: ${item.retake?.of}`);
     words(item.retake?.any, at);
     each(item.retake?.line, `${at} 보기`, (one, w) => { line(one, w); media(one?.modelAudio ?? null, `${w} 모범 읽기`, 'sound'); });
    }
    if (item.byDream !== undefined) for (const d of DREAMS) T(item.byDream?.[d], `${at} ${d} 자막`);
    if (item.inner !== undefined) line(item.inner, `${at} 속말`);
    if (item.caption !== undefined && item.byDream !== undefined) bad(at, '자막과 꿈마다의 자막이 함께 있다');
    if (item.goal !== undefined) {
     if (item.goal !== true) bad(at, `목표 표시가 true가 아니다: ${item.goal}`);
     if (item.byDream === undefined) bad(at, '시즌 목표에 문마다의 글(byDream)이 없다');
     if (item.inner !== undefined) bad(at, '시즌 목표와 속말이 함께 있다');
    }
    if (item.caption === undefined && item.byDream === undefined && item.inner === undefined && item.retake === undefined && !('still' in item)) bad(at, '사진도 자막도 속말도 없다');
   } else if (item.type === 'screen') screen(item, at, lesson, sceneNo);
   else if (item.type === 'choice') {
    T(item.question, `${at} 물음`);
    if (item.family !== undefined && (!shape.family || !(item.options || []).some((o) => o?.id === item.family))) bad(at, `가족 이야기를 넘긴 학생이 갈 갈래가 없다: ${item.family}`);
    if (!Array.isArray(item.options) || !(shape.setup ? [2, 3] : [2]).includes(item.options.length)) bad(at, shape.setup ? '고를 것이 둘이나 셋이 아니다' : '고를 것이 둘이 아니다');
    else item.options.forEach((o, k) => { if (!filled(o?.id)) bad(at, '고를 것의 이름이 없다'); T(o?.label, `${at} 고름 ${k + 1}`); items(o?.items, `${at} 고름 ${k + 1}`, lesson, sceneNo, shape, false); });
   } else if (item.type === 'fragment') {
    if (item.fragment === 'color') {
     if (!roomLines?.length) bad(at, '멤버 색이 방 줄 뒤에 있지 않다');
     else if (colored) bad(at, '멤버 색이 둘이다');
     colored = true;
     if (!Array.isArray(item.colors) || item.colors.length < 2) bad(at, '고를 색이 둘 이상이 아니다');
     else {
      const seen = new Set();
      item.colors.forEach((c, k) => {
       const w = `${at} 색 ${k + 1}`;
       if (!filled(c?.id) || !/^[a-z]{2,20}$/.test(c.id)) bad(w, `색 이름이 소문자 로마자가 아니다: ${c?.id}`);
       else if (seen.has(c.id)) bad(w, `색 이름이 겹친다: ${c.id}`); else seen.add(c.id);
       T(c?.name, `${w} 이름`);
       if (!/^#[0-9A-Fa-f]{6}$/.test(String(c?.hex))) bad(w, `색 값이 #RRGGBB가 아니다: ${c?.hex}`);
      });
     }
    } else if (item.fragment !== 'apply' || sceneNo !== shape.fragment) bad(at, `모르는 조각이거나 자리가 다르다: ${item.fragment}`);
   }
  });
 }

 if (!isObject(file)) throw new Error('강의 파일이 객체가 아니다');
 const shape = EPISODES[file.ep];
 if (!shape) throw new Error(`모르는 화의 강의다: ${JSON.stringify(file.ep)}. 화마다의 꼴은 lesson-shape.mjs의 EPISODES에 있다`);
 const ep = file.ep;
 if (file.version !== LESSON_VERSION) bad('version', `${LESSON_VERSION}가 아니다: ${file.version}`);
 if (!/^[0-9a-f]{16}$/.test(String(file.linesVersion))) bad('linesVersion', `은행 판 번호가 아니다: ${file.linesVersion}`);
 const lesson = isObject(file.lesson) ? file.lesson : {};
 if (lesson.id !== ep) bad('lesson.id', `${ep}가 아니다`);
 for (const k of ['tag', 'kicker']) if (!filled(lesson[k])) bad(`lesson.${k}`, '없다');
 if (lesson.tag !== undefined && lesson.tag !== `EP.0${shape.n}`) bad('lesson.tag', `EP.0${shape.n}가 아니다: ${lesson.tag}`);
 for (const k of ['title', 'hero', 'logline', 'recap']) T(lesson[k], `lesson.${k}`);
 if (!isObject(lesson.speakers)) bad('lesson.speakers', '없다');
 for (const [who, v] of Object.entries(lesson.speakers || {})) { T(v?.name, `speakers.${who}`); if (!filled(v?.label)) bad(`speakers.${who}`, 'label이 없다'); }
 for (const [who, list] of Object.entries(lesson.reasks || {})) {
  if (!Array.isArray(list) || list.length !== 3) { bad(`reasks.${who}`, '되묻기가 셋이 아니다'); continue; }
  // 방 멤버(자리 키)는 글 말풍선으로만 되묻는다. 소리 칸이 있으면 굽지 않을 소리를 기다리게 된다.
  list.forEach((r, i) => {
   if (!filled(r?.text)) bad(`reasks.${who}[${i}]`, '글이 없다');
   if (r?.speaker !== undefined) speaker(r.speaker, `reasks.${who}[${i}]`, lesson);
   if (SEATS.includes(who)) { if (r && 'audio' in r) bad(`reasks.${who}[${i}]`, '방 멤버의 되묻기에 소리 칸이 있다'); }
   else if (r?.own !== undefined) { T(r.own, `reasks.${who}[${i}] 우리말`); if ('audio' in r || !shape.family) bad(`reasks.${who}[${i}]`, '우리말로 되묻는 말에 소리 칸이 있다'); }
   else media(r?.audio ?? null, `reasks.${who}[${i}]`, 'sound');
  });
 }
 if (lesson.members !== undefined) {
  for (const team of TEAMS) for (const seat of SEATS) {
   const one = lesson.members?.[team]?.[seat], at = `members.${team}.${seat}`;
   if (!isObject(one)) { bad(at, '없다'); continue; }
   T(one.name, `${at} 이름`); media(one.face ?? null, `${at} 얼굴`, 'still');
  }
 }
 for (const k of ['noteEnding', 'noteOther', 'wrap']) if (!filled(lesson.coach?.[k]?.text)) bad(`coach.${k}`, '글이 없다');
 const scenes = Array.isArray(lesson.scenes) ? lesson.scenes : [];
 const total = sceneCount(ep);
 if (scenes.length !== total) bad('scenes', `장면이 ${total}개가 아니다: ${scenes.length}`);
 scenes.forEach((s, i) => {
  const n = i + 1, at = `장면 ${n}`;
  count.scenes += 1;
  notes = new Map();
  roomLines = null; inAfter = false; quiet = s?.noMeaning === true;
  if (s?.noMeaning !== undefined && (s.noMeaning !== true || n !== shape.quietScene) || n === shape.quietScene && s?.noMeaning !== true) bad(at, '뜻이 없는 장면의 표시(noMeaning)가 자리와 다르다');
  if (s?.roomScene !== undefined) {
   if (s?.kind !== 'story') bad(at, '방 장면이 story 장면이 아니다');
   if (s.roomScene?.id !== `${ep}.room`) bad(`${at} roomScene`, `이름이 ${ep}.room이 아니다: ${s.roomScene?.id}`);
   if (!Array.isArray(s.roomScene?.lines) || !s.roomScene.lines.length || s.roomScene.lines.some((l) => !filled(l?.id) || ![...Object.values(ROOM_KINDS), '학생'].includes(l?.kind))) bad(`${at} roomScene`, '줄 목록이 없거나 꼴이 다르다');
   if (!isObject(lesson.members)) bad(`${at} roomScene`, '방 멤버(lesson.members)가 없다');
   roomLines = [];
  }
  if (s?.n !== n || s?.id !== `${ep}.${n}`) bad(at, `차례나 이름이 다르다: ${s?.n} ${s?.id}`);
  if (s?.kind !== shape.scenes[n]) bad(at, `갈래가 ${shape.scenes[n]}가 아니다: ${s?.kind}`);
  T(s?.title, `${at} 제목`); T(s?.place, `${at} 곳`); stillOf(s?.still ?? null, `${at} 사진`);
  if (s?.kind === 'audition') {
   for (const d of DREAMS) items(s.byDream?.[d], `${at} ${d}`, lesson, n, shape);
   // 소리에서 뺀 고향 이름은 화면의 지원서 글로만 전해진다. 그 표시가 빠지면 학생은 무엇을 읽다 멈췄는지 알 수 없다.
   if ((s.byDream?.actor || []).filter((x) => x?.hometown !== undefined).length !== 1) bad(`${at} actor`, '고향을 보이는 줄(hometown)이 하나가 아니다');
  }
  else if (s?.kind === 'story') {
   items(s.items, at, lesson, n, shape);
   if (Boolean(shape.setup) !== (s.items?.[0]?.setup === true)) bad(at, shape.setup ? '장면을 여는 한 줄(setup)이 첫 줄에 없다' : '여는 한 줄이 없는 화에 setup이 있다');
   const fragments = (s.items || []).filter((x) => x?.type === 'fragment' && x.fragment === 'apply');
   if (n === shape.fragment && (fragments.length !== 1 || s.items[s.items.length - 1] !== fragments[0])) bad(at, '지원서가 마지막 줄 하나가 아니다');
   if (roomLines) {
    const want = (s.roomScene?.lines || []).map((l) => `${l?.id}:${l?.kind}`).join(' '), got = roomLines.map((l) => `${l.id}:${l.kind}`).join(' ');
    if (want !== got) bad(`${at} roomScene`, `방 줄이 대본 차례와 다르다\n  대본 ${want}\n  강의 ${got}`);
   }
  } else if (s?.kind === 'review') {
   const want = shape.review ?? 5;
   if (!Array.isArray(s.candidates) || s.candidates.length !== want) bad(at, want === 5 ? '처음 보는 대사가 다섯이 아니다' : `처음 보는 대사가 ${want}개가 아니다`);
   for (const c of s.candidates || []) {
    const w = `${at} ${c?.id}`;
    id(c?.id, w); T(c?.prompt, `${w} 상황`);
    if (!filled(c?.skill)) bad(w, '능력 이름(skill)이 없다');
    if (![1, 2, 3].includes(c?.difficulty)) bad(w, '난도가 없다');
    if (!filled(c?.to)) bad(w, '듣는 사람(to)이 없다');
    if (!Number.isInteger(c?.answerSec)) bad(w, 'answerSec이 없다');
    if (typeof c?.reviewed !== 'boolean') bad(w, 'reviewed가 참거짓이 아니다');
    for (const k of ['text', 'spec', 'modelAudio']) if (k in (c || {})) bad(w, `답이나 명세가 장면 자료에 실렸다(${k}). reveals에만 둔다`);
    if (!filled(file.reveals?.[c?.id]?.text)) bad(w, 'reveals에 모범 글이 없다');
    else media(file.reveals[c.id].modelAudio ?? null, `${w} 모범 읽기`, 'sound');
    if (c?.family !== undefined && (c.family !== true || !shape.family)) bad(w, `가족을 말하는 문항의 표시가 true가 아니다: ${c.family}`);
   }
   if (shape.family && (s.candidates || []).filter((c) => c?.family !== true).length < 2) bad(at, '가족 이야기를 넘긴 학생에게 낼 처음 보는 대사가 둘이 안 된다');
   if (Boolean(shape.last) !== (s.after !== undefined)) bad(at, shape.last ? '마지막 화의 뒤 화면(after)이 없다' : '마지막 화가 아닌데 뒤 화면(after)이 있다');
   if (s.after !== undefined) {
    inAfter = true; items(s.after, `${at} 뒤`, lesson, n, shape, false); inAfter = false;
    if ((s.after || []).map((x) => x?.view).join() !== 'seats,reward,recap,chat') bad(at, `뒤 화면의 차례가 내 객석, 보상, 되감기, 쿠키가 아니다`);
   }
  }
 });
 if (!filled(lesson.goalLine) || !ids.has(lesson.goalLine)) bad('goalLine', `장면에 없는 줄이다: ${lesson.goalLine}`);
 if (scenes[total - 1] && scenes[total - 1].goal !== lesson.goalLine) bad(`장면 ${total}`, '다시 할 줄이 goalLine과 다르다');
 T(lesson.card?.title, 'card.title');
 if (!Array.isArray(lesson.card?.lines) || lesson.card.lines.length !== shape.card) bad('card.lines', `${shape.card}줄이 아니다`);
 else lesson.card.lines.forEach((l, i) => { if (!filled(l?.text)) bad(`card.lines[${i}]`, '글이 없다'); else if ('meaning' in l || 'meaningMn' in l) line(l, `card.lines[${i}]`); T(l?.to, `card.lines[${i}] 듣는 사람`); });
 const parts = shape.parts ?? [];
 if (JSON.stringify((lesson.parts ?? []).map((p) => p?.from)) !== JSON.stringify(parts)) bad('lesson.parts', `부분 카드가 서는 장면이 ${parts.join(', ') || '없음'}이 아니다`);
 for (const p of lesson.parts ?? []) for (const k of ['title', 'last', 'goal']) T(p?.[k], `lesson.parts ${p?.from} ${k}`);
 if (Boolean(shape.family) !== (lesson.family !== undefined)) bad('lesson.family', shape.family ? '가족 이야기 안내가 없다' : '안내가 없는 화에 있다');
 else if (shape.family) T(lesson.family?.notice, 'lesson.family 안내');
 if (shape.last) { if (lesson.next !== null) bad('next', '마지막 화에 다음 화 예고가 있다'); }
 else { T(lesson.next?.title, 'next.title'); T(lesson.next?.line, 'next.line'); media(lesson.next?.image ?? null, 'next.image', 'still'); }
 stillOf(lesson.assets?.poster ?? null, 'assets.poster');
 if (lesson.assets?.wrap !== undefined) media(lesson.assets.wrap, 'assets.wrap', 'still');
 media(lesson.assets?.backdrop ?? null, 'assets.backdrop', 'still');
 if (problems.length) throw new Error(`${shape.n}화 강의가 약속과 다르다(${problems.length}곳)\n- ${problems.join('\n- ')}`);
 return count;
}

/** 강의의 모든 줄을 차례로(고르기와 갈림의 갈래, 두 꿈의 판, 다시 하기 장면 뒤의 화면까지). 시험과 빌드가 셀 때 쓴다. */
export function storyItems(lesson) {
 const out = [];
 const walk = (list, sceneNo) => { for (const item of list || []) { out.push({ scene: sceneNo, item }); for (const o of (item.type === 'choice' ? item.options : item.branch?.options) || []) walk(o.items, sceneNo); } };
 for (const s of lesson?.scenes || []) { walk(s.items, s.n); walk(s.after, s.n); for (const d of DREAMS) walk(s.byDream?.[d], s.n); }
 return out;
}

/** 방 message 하나를 팀과 꿈(합격 뒤에는 문)으로 편다: 바탕 칸 ← byTeam[팀] ← byDream[꿈]. 재생기와 검사가 함께 쓴다. */
export function roomMessage(message, team, dream) {
 const { byTeam, byDream, ...base } = message || {};
 return { ...base, ...(byTeam?.[team] || {}), ...(byDream?.[dream] || {}) };
}

/** 학생 줄 하나가 말해질 수 있는 판들: 고르기면 후보들, 부르는 말 칸이 있으면 칸 여덟({ key, …칸 }), 아니면 줄 하나. 빌드가 은행과 견줄 때 쓴다. */
export function studentForms(item) {
 if (Array.isArray(item?.candidates)) return item.candidates;
 if (isObject(item?.byCell)) return CELLS.map((key) => ({ key, ...item.byCell[key] }));
 return [item];
}
