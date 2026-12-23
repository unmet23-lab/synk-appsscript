// 「내 4급」 화면(내 4급 장 만들 것 1 · 3 · 4 · 7): 학교 첫 장면 맨 위 붙박이 칸(keep4CardHtml)과 장면 물건의 자세히(mountKeep4).
// 계산은 하지 않는다. keep4Plan(keep4-plan.mjs)과 keep4Ics(keep4-ics.mjs)의 결과를 그대로 그린다. 홈 칸과 자세히는 같은 keep4Model을 읽어 같은 회차를 말한다.
// 「…무렵」 같은 짐작한 날짜, 예상 급수, 합격 가능성, 줄어드는 D-숫자를 그리지 않는다. 날짜는 날짜와 주로 말한다.
import {keep4Plan,needDateInput,KEEP4_NEED_MAX} from './keep4-plan.mjs';
import {keep4Ics} from './keep4-ics.mjs';
import {keepInput,keepDate,KEEP_MIN} from './school-topik4.mjs';
import {failed} from './school-flow.mjs';

const t=(ko,en,mn)=>Object.freeze({ko,en,mn});
export const MOCK_URL='https://synk.im/korean/topik-mock/';
// 4급 따기의 문(experiences/synk-level): 볼 시험까지 하루 몇 분인지 세고 첫 두 주를 한다
export const LEVEL_URL='https://synk.im/level/';
export const K4=Object.freeze({
 title:t('내 4급','My level 4','Миний 4-р түвшин'),
 loading:t('계정 기록을 불러오는 중이에요.','Loading your account record.','Бүртгэлийн мэдээллийг ачаалж байна.'),
 conflict:t('다른 기기에서 기록이 바뀌어 잠시 멈췄어요. 이어 갈 기록을 고르면 다시 보여요.','Your record changed on another device, so this is paused. Choose which record to continue with and it will come back.','Өөр төхөөрөмж дээр мэдээлэл тань өөрчлөгдсөн тул түр зогсоолоо. Аль мэдээллээр үргэлжлүүлэхээ сонговол энэ хэсэг дахин харагдана.'),
 recover:t('이어 갈 기록 고르기','Choose which record to continue with','Аль мэдээллээр үргэлжлүүлэхээ сонгох'),
 unreadable:t('계정 기록을 읽지 못했어요. 앱을 다시 열면 다시 불러와요.','We couldn’t read your account record. Reopen the app to load it again.','Бүртгэлийн мэдээллийг уншиж чадсангүй. Программаа дахин нээвэл дахин ачаална.'),
 haveQ:t('TOPIK 4급 이상 성적이 있나요?','Do you have a TOPIK level 4 or higher result?','Танд TOPIK-ийн 4 ба түүнээс дээш түвшний дүн байгаа юу?'),
 haveNote:t('5급과 6급도 같은 2년이라 여기에 적어요.','Levels 5 and 6 also last two years, so note them here too.','5, 6-р түвшин ч мөн хоёр жил хүчинтэй тул энд бичнэ.'),
 yes:t('발표일 적기','Enter the result date','Дүн гарсан өдрөө бичих'),get4:t('4급 따기','Get level 4','4-р түвшин авах'),
 myScore:t('내 TOPIK 성적','My TOPIK result','Миний TOPIK-ийн дүн'),
 validUntil:t('까지 쓸 수 있어요','is the last valid day','хүртэл хүчинтэй'),
 next:t('다음 할 일','Next step','Дараагийн алхам'),
 todoReview:n=>t(`다시 볼 말 ${n}개 복습하기`,`Review ${n} word${n>1?'s':''}`,`${n} үг давтах`),
 todoForms:t('4급 문형 한 묶음 풀기','Do one set of level 4 grammar','4-р түвшний дүрмийн нэг багц дасгал хийх'),
 todoMock:t('짧은 모의 풀기(10문제, 15분)','Do a short practice test (10 questions, 15 min)','Богино сорил өгөх (10 асуулт, 15 мин)'),
 todoPlan:t('이번 주 계획 보기','See this week’s plan','Энэ долоо хоногийн төлөвлөгөө харах'),
 todoNew:t('새 발표일 적기','Enter a new result date','Шинэ дүн гарсан өдрөө бичих'),
 checkOpens:d=>t(`${d.ko}부터 다시 준비를 시작해요`,`Start preparing again from ${d.en}`,`Дахин бэлдэж эхлэх өдөр: ${d.mn}`),
 enough:t('지금 성적으로 충분해요','Your current result covers it','Одоогийн дүн тань хангалттай'),
 enoughNote:t('적어 둔 필요한 날까지 지금 성적을 쓸 수 있어요.','Your current result is valid through the dates you need.','Таны бичсэн 4-р түвшин шаардагдах өдрүүд бүгд одоогийн дүнгийн хүчинтэй хугацаанд багтаж байна.'),
 endedExpires:t('성적을 쓸 수 있는 기간이 끝났어요. 새 성적이 나오면 발표일을 적어 주세요.','Your result is no longer valid. When you get a new result, enter its date.','Таны дүнгийн хүчинтэй хугацаа дууссан. Шинэ дүн гарвал дүн гарсан өдрийг бичнэ үү.'),
 ended:t('적어 둔 날이 지났어요. 새 성적이 나오면 발표일을 적어 주세요.','That date has passed. When you get a new result, enter its date.','Таны бичсэн өдөр өнгөрсөн. Шинэ дүн гарвал дүн гарсан өдрийг бичнэ үү.'),
 scoreEnded:d=>t(`지금 성적은 ${d.ko}에 끝났어요`,`Your current result ended on ${d.en}`,`Одоогийн дүн хүчинтэй байсан сүүлийн өдөр: ${d.mn}`),
 needAllPast:t('적어 둔 날이 모두 지나 만료일에 맞춰 안내해요.','All your dates have passed, so this follows your result’s last valid day.','Таны бичсэн өдрүүд бүгд өнгөрсөн тул дүнгийн хүчинтэй хугацаа дуусах өдрөөр тооцож байна.'),
 target:d=>t(`${d.ko}에 4급이 필요해요`,`You need level 4 on ${d.en}`,`4-р түвшин шаардагдах өдөр: ${d.mn}`),
 round:n=>t(`${n}회`,`Test ${n}`,`${n}-р шалгалт`),
 register:t('접수','Registration','Бүртгэл'),exam:t('시험','Test','Шалгалт'),announce:t('발표','Results','Дүн'),
 registerOpen:t('지금 접수 중','Registration is open','Бүртгэл нээлттэй'),registerClosed:t('접수 끝남','Registration closed','Бүртгэл хаагдсан'),
 suggest:t('이 회차를 권해요','We suggest this test','Энэ шалгалтыг санал болгож байна'),
 earlier:t('그보다 먼저 볼 수 있는 시험','An earlier test you can take','Түүнээс өмнө өгч болох шалгалт'),
 ifMissed:t('놓치면','If you miss it','Энэ шалгалтыг өгч амжихгүй бол'),
 lastChance:t('이 회차를 놓치면 그날 전에 나오는 성적이 없어요.','If you miss this one, no result comes out before your date.','Энэ шалгалтыг өгч амжихгүй бол тэр өдрөөс өмнө гарах дүн байхгүй.'),
 choose:t('이 회차로 준비하기','Prepare for this test','Энэ шалгалтад бэлдэх'),
 chooseIfDone:t('접수했다면 이 회차로 준비하기','If you registered, prepare for this test','Бүртгүүлсэн бол энэ шалгалтад бэлдэх'),
 planned:t('내가 고른 회차','The test I chose','Миний сонгосон шалгалт'),
 weeks:n=>t(`시험까지 ${n}주`,`${n} week${n===1?'':'s'} to the test`,`Шалгалт хүртэл ${n} долоо хоног`),
 examToday:t('오늘 시험이에요','The test is today','Өнөөдөр шалгалттай'),
 waiting:t('시험을 봤어요. 발표를 기다려요.','Test taken. Waiting for results.','Шалгалт өгсөн. Дүнгээ хүлээж байна.'),
 after:t('발표일이 지났어요. 새 성적이 나왔으면 발표일을 적어 주세요.','The result date has passed. If you got a new result, enter its date.','Дүн гарах өдөр өнгөрсөн. Шинэ дүнгээ авсан бол дүн гарсан өдрийг бичнэ үү.'),
 notThisTime:t('이번에는 4급을 받지 못했어요','I didn’t get level 4 this time','Энэ удаа 4-р түвшин авч чадсангүй'),
 change:t('다른 회차로 바꾸기','Choose a different test','Өөр шалгалт сонгох'),
 outside:t('필요한 날을 바꿔서 이 회차의 발표가 그날에 맞지 않아요.','You changed your date, so this test’s results no longer fit it.','Шаардлагатай огноог өөрчилсөн тул энэ шалгалт тэр огноонд тохирохгүй болсон.'),
 beforeResult:(a,b,d)=>t(`${a}회 결과가 나오기 전에 ${b}회 접수가 ${d.ko}에 끝나요`,`Registration for test ${b} ends ${d.en}, before test ${a} results come out`,`${a}-р шалгалтын дүн гарахаас өмнө ${b}-р шалгалтын бүртгэл дуусна (${d.mn})`),
 calendarMissing:t('시험 일정을 불러오지 못했어요. TOPIK 누리집에서 확인해 주세요.','We couldn’t load the test dates. Please check the TOPIK site.','Шалгалтын хуваарийг ачаалж чадсангүй. TOPIK сайтаас шалгана уу.'),
 noneLeft:t('그날 전에 발표되는 회차의 접수가 모두 끝났어요.','Registration has closed for every test with results before your date.','Тэр өдрөөс өмнө дүн нь гарах бүх шалгалтын бүртгэл дууссан.'),
 notAnnounced:t('다음 회차 일정은 아직 공고 전이에요.','The next test dates haven’t been announced yet.','Дараагийн шалгалтын хуваарийг хараахан зарлаагүй байна.'),
 laterUnknown:t('그 뒤 회차는 아직 공고 전이에요.','Later tests haven’t been announced yet.','Түүнээс хойших шалгалтын хуваарийг хараахан зарлаагүй байна.'),
 home:t('TOPIK 누리집 열기','Open the TOPIK site','TOPIK сайт нээх'),
 ibt:t('인터넷 시험(IBT) 날짜','Internet-based test (IBT) dates','Интернэт шалгалтын (IBT) өдрүүд'),
 abroad:t('날짜는 한국 시험장 기준이에요. 해외 시험장은 나라마다 달라요.','Dates are for test sites in Korea. Sites abroad differ by country.','Эдгээр огноо нь Солонгос дахь шалгалтын төвүүдэд хамаарна. Солонгосоос бусад улс дахь шалгалтын төвүүдийн хуваарь улс бүрд өөр байдаг.'),
 shortMock:t('짧은 모의 풀기','Short practice test','Богино сорил'),
 forms:t('4급 문형 연습','Level 4 grammar','4-р түвшний дүрэм'),
 freeMock:t('무료 TOPIK 실전 모의시험','Free TOPIK full practice test','TOPIK-ийн үнэгүй бүрэн сорил'),
 fullMock:t('TOPIK II 실전 모의시험 풀기','Take a TOPIK II full practice test','TOPIK II бүрэн сорил өгөх'),
 fullMockNote:t('실제 시험과 같은 순서와 시간으로 푸는 무료 웹 모의시험이에요.','A free web test in the same order and timing as the real one.','Жинхэнэ шалгалттай ижил дараалал, хугацаатай, вэб дээрх үнэгүй сорил.'),
 // 앱 안 실전 모의(계정 학생, HOST.md 「앱 안 실전 모의」)
 fullMockApp:t('실제 시험과 같은 순서와 시간으로 앱 안에서 풀어요. 끝난 결과는 계정에 남아요.','Take it in the app in the same order and timing as the real test. Finished results stay in your account.','Жинхэнэ шалгалттай ижил дараалал, хугацаагаар аппын дотор өгнө. Дууссан дүн бүртгэлд тань үлдэнэ.'),
 fullMockDevice:t('풀던 회는 시작한 기기에서만 이어 풀 수 있어요.','You can only continue a test on the device where you started it.','Эхэлсэн сорилоо зөвхөн эхэлсэн төхөөрөмж дээрээ үргэлжлүүлж болно.'),
 fmResume:t('풀던 실전 모의시험 이어 풀기','Continue your full practice test','Эхэлсэн бүрэн сорилоо үргэлжлүүлэх'),
 fmClosed:names=>t(`${names.ko}를 냈어요`,`Submitted: ${names.en}`,`Илгээсэн: ${names.mn}`),
 fmNoneClosed:t('아직 낸 영역이 없어요','No section submitted yet','Илгээсэн хэсэг алга'),
 fmPast:t('지난 실전 모의시험 결과','Past full practice test results','Өмнөх бүрэн сорилын дүн'),
 fmNoWriting:t('쓰기 매기기 전','Writing not scored','Бичих хэсгийг үнэлээгүй'),
 fmWritingPart:(s,n)=>t(`쓰기 ${s}/${n}문항 매김`,`Writing ${s}/${n} marked`,`Бичих ${s}/${n} үнэлсэн`),
 fmWaiting:t('계정 저장을 기다리고 있어요. 이 기기에는 저장했어요.','Waiting to save to your account. It is saved on this device.','Бүртгэлд хадгалахыг хүлээж байна. Энэ төхөөрөмжид хадгалсан.'),
 fmUnreadable:t('계정의 실전 모의 기록을 읽지 못했어요. 앱을 새로 열어 주세요.','We could not read the test record in your account. Please reopen the app.','Бүртгэл дэх сорилын бүртгэлийг уншиж чадсангүй. Аппаа дахин нээнэ үү.'),
 area:Object.freeze({listening:t('듣기','Listening','Сонсох'),reading:t('읽기','Reading','Унших'),writing:t('쓰기','Writing','Бичих')}),
 levelNow:t('4급 과정 첫 두 주를 무료로 공부할 수 있어요. 볼 시험을 고르면 하루에 몇 분 공부할지 나와요. 아래 연습도 할 수 있어요.','You can study the first two weeks of the Level 4 course for free. Choose your test to see how many minutes to study each day. You can also do the practice exercises below.','4-р түвшний эхний хоёр долоо хоногийн хичээлийг үнэгүй үзэж болно. Өгөх шалгалтаа сонговол өдөрт хэдэн минут хичээллэх нь харагдана. Доорх дасгалуудыг ч мөн хийж болно.'),
 levelDoor:t('4급 과정 시작하기','Start the Level 4 course','4-р түвшний хичээлээ эхлүүлэх'),
 resultDate:t('성적 발표일','Result date','Дүн гарсан өдөр'),
 resultHelp:t('성적표에 적힌 발표일만 적어요. 점수나 수험번호는 받지 않아요.','Only the result date on your score report. We don’t ask for scores or test numbers.','Зөвхөн дүнгийн хуудсан дээрх өдрийг бичнэ. Оноо, шалгуулагчийн дугаар авахгүй.'),
 save:t('저장','Save','Хадгалах'),clear:t('발표일 지우기','Clear the result date','Дүн гарсан өдрийг арилгах'),
 saved:t('적어 뒀어요.','Saved.','Хадгаллаа.'),cleared:t('지웠어요.','Cleared.','Арилгалаа.'),
 noSave:t('저장하지 못했어요. 적은 값은 그대로 있으니 다시 저장해 주세요.','Couldn’t save. What you entered is still here, so please save again.','Хадгалж чадсангүй. Бичсэн зүйл тань хэвээр байгаа тул дахин хадгална уу.'),
 badDate:t('날짜를 다시 적어 주세요.','Please check the date.','Огноогоо дахин бичнэ үү.'),
 futureDate:t('아직 오지 않은 날이에요. 발표된 날짜를 적어 주세요.','That date hasn’t come yet. Enter the date the result came out.','Энэ өдөр хараахан болоогүй байна. Дүн гарсан өдрийг бичнэ үү.'),
 typoQ:t('같은 성적의 날짜를 고치는 건가요, 새 성적인가요?','Are you fixing the date of the same result, or is this a new result?','Өмнө бичсэн дүнгийнхээ огноог засаж байна уу, эсвэл шинэ дүн авсан уу?'),
 typoFix:t('날짜만 고쳐요','Just fixing the date','Зөвхөн огноог засна'),typoNew:t('새 성적이에요','It’s a new result','Шинэ дүн'),
 need:t('4급이 필요한 날','Dates you need level 4','4-р түвшин шаардагдах өдрүүд'),
 needHelp:t('졸업이나 비자처럼 4급이 꼭 있어야 하는 날을 세 개까지 적어요. 비워 두면 계속 필요한 것으로 봐요.','Up to three dates when you must have level 4, like graduation or a visa. Leave empty if you always need it.','Төгсөлт, виз зэрэгт 4-р түвшин заавал хэрэгтэй болох огноонуудаас дээд тал нь гурвыг оруулна уу. Хоосон орхивол үргэлж хэрэгтэй гэж үзнэ.'),
 needSave:t('필요한 날 저장','Save dates','Огноог хадгалах'),
 needPast:t('지난 날은 적을 수 없어요.','Past dates can’t be added.','Өнгөрсөн өдрийг нэмэх боломжгүй.'),
 needFar:t('6년 안의 날만 적어요.','Only dates within six years.','Зөвхөн зургаан жилийн доторх огноо оруулна уу.'),
 askDevice:t('이 기기에 적힌 발표일과 계정의 발표일이 달라요. 어느 쪽이 맞나요?','The result date on this device differs from your account’s. Which is right?','Энэ төхөөрөмж дээрх дүн гарсан огноо бүртгэл дээрхээс өөр байна. Аль нь зөв бэ?'),
 thisDevice:t('이 기기','This device','Энэ төхөөрөмж'),account:t('계정','Account','Бүртгэл'),noDate:t('날짜 없음','No date','Огноо байхгүй'),
 askGuest:t('이 기기에서 손님으로 적은 발표일을 내 계정에 넣을까요?','Add the result date you entered as a guest on this device to your account?','Та нэвтрэхээсээ өмнө энэ төхөөрөмж дээр дүн гарсан огноогоо оруулсан байна. Үүнийг бүртгэлдээ нэмэх үү?'),
 yesPut:t('네, 넣어요','Yes, add it','Тийм, нэмнэ'),noPut:t('아니요','No','Үгүй'),
 ics:t('휴대폰 달력에 넣기','Add to my phone calendar','Утасны хуанлид нэмэх'),
 icsNote:t('다시 준비를 시작하는 날과 접수 첫날, 마지막 날을 넣어요. 파일은 이 기기에서만 만들어요.','Adds the day to start preparing and the first and last registration days. The file is made only on this device.','Дахин бэлдэж эхлэх өдөр, бүртгэлийн эхний ба сүүлийн өдрийг нэмнэ. Файлыг зөвхөн энэ төхөөрөмж дээр үүсгэнэ.'),
 weeklyQ:t('주간 계획도 세울까요?','Set up a weekly plan too?','Долоо хоногийн төлөвлөгөө гаргах уу?'),
 weeklyChanges:t('학습 설정이 이렇게 바뀌어요','Your learning settings will change like this','Суралцах тохиргоо ингэж өөрчлөгдөнө'),
 weeklyGo:t('계획 세우기','Set up the plan','Төлөвлөгөө гаргах'),weeklySkip:t('건너뛰기','Skip','Алгасах'),
 weeklyKeep:t('지금 시간 그대로 두기','Keep my current time','Одоогийн цагаа үлдээх'),
 weeklyFull:t('배우는 이유가 이미 셋이에요. 하나를 「시험 준비」로 바꾸거나 건너뛰어요.','You already have three reasons. Swap one for “exam prep” or skip.','Та суралцах гурван шалтгаанаа аль хэдийн сонгосон байна. Аль нэгийг нь «шалгалтын бэлтгэл»-ээр солино уу, эсвэл энэ алхмыг алгасна уу.'),
 weeklyAligned:t('주간 계획이 이미 이 회차에 맞춰져 있어요.','Your weekly plan already matches this test.','Долоо хоногийн төлөвлөгөө тань энэ шалгалтад аль хэдийн тохирсон.'),
 weeklyOther:d=>t(`지금 주간 계획은 ${d.ko} 시험에 맞춰져 있어요. 시험 알림도 이 날을 기준으로 와요.`,`Your weekly plan is set for a test on ${d.en}. Test reminders follow this date too.`,`Долоо хоногийн төлөвлөгөөг тань энэ шалгалтад тааруулсан (шалгалтын өдөр: ${d.mn}). Шалгалтын сануулгыг ч энэ өдөрт тааруулж илгээнэ.`),
 weeklyNone:t('주간 계획은 아직 없어요.','You don’t have a weekly plan yet.','Танд долоо хоногийн төлөвлөгөө хараахан алга.'),
 weeklyDone:t('주간 계획을 세웠어요.','Your weekly plan is set.','Долоо хоногийн төлөвлөгөө гарлаа.'),
 weeklyNo:t('주간 계획은 계정에 학습 설정을 저장한 학생만 세울 수 있어요.','Weekly plans need learning settings saved to your account.','Долоо хоногийн төлөвлөгөөнд бүртгэлдээ хадгалсан суралцах тохиргоо хэрэгтэй.'),
 field:{reasons:t('배우는 이유','Why you learn','Суралцах шалтгаан'),examType:t('시험 종류','Test','Шалгалт'),examMode:t('시험 방식','Format','Хэлбэр'),examDate:t('시험일','Test date','Шалгалтын өдөр'),targetGrade:t('목표 급','Target level','Зорилтот түвшин'),weeklyMinutes:t('주간 시간','Time per week','Долоо хоногт')},
 reason:{travel:t('여행','Travel','Аялал'),life:t('한국 생활','Living in Korea','Солонгост амьдрах'),people:t('사람들과 대화','Talking with people','Хүмүүстэй ярилцах'),exam:t('시험·자격 준비','Exam or certificate prep','Шалгалт, гэрчилгээнд бэлтгэх'),study:t('학교 공부','School','Сургууль'),work:t('직장','Work','Ажил'),career:t('진로 준비','Career prep','Мэргэжлийн бэлтгэл'),culture:t('한국 문화','Korean culture','Солонгос соёл'),hobby:t('취미','Hobby','Хобби'),other:t('아직 찾는 중','Still deciding','Шийдээгүй байна')},
 value:{topik1:t('TOPIK I','TOPIK I','TOPIK I'),topik2:t('TOPIK II','TOPIK II','TOPIK II'),pbt:t('종이 시험','Paper test','Цаасан шалгалт'),ibt:t('인터넷 시험(IBT)','Internet test (IBT)','Интернэт шалгалт (IBT)'),unknown:t('안 정함','Not set','Сонгоогүй')},
 level:n=>t(`${n}급`,`Level ${n}`,`${n}-р түвшин`),swap:n=>t(`「${n.ko}」 대신 시험 준비`,`Swap “${n.en}” for exam prep`,`Шалгалтын бэлтгэл (өмнөх нь: «${n.mn}»)`),
 minutes:n=>t(`주 ${n}분`,`${n} min a week`,`Долоо хоногт ${n} мин`),empty:t('비어 있음','Empty','Хоосон'),
 edit:t('발표일과 필요한 날 고치기','Edit your result date and the dates you need','Дүн гарсан өдөр болон 4-р түвшин шаардагдах өдрийг засах'),
 notYet:t('아직 4급이 없다면','If you don’t have level 4 yet','Хэрэв 4-р түвшин хараахан аваагүй бол'),
 writing:t('쓰기 연습이 열려 있으면 53번과 54번 쓰기를 주 한 편 써 봐요.','If writing practice is open, write one answer for questions 53 and 54 each week.','Бичих дасгал нээгдсэн бол 53, 54-р асуултын бичвэрээс долоо хоногт нэгийг бичиж үзээрэй.'),
});
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const D3=key=>({ko:keepDate(key,'ko'),en:keepDate(key,'en'),mn:keepDate(key,'mn')});
const short=(key,lang)=>{const [,m,d]=String(key).split('-').map(Number);return lang==='en'?`${d} ${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m-1]}`:lang==='mn'?`${m}/${d}`:`${m}월 ${d}일`;};
const range=(a,b,lang)=>`${short(a,lang)}~${short(b,lang)}`;
const ARROW='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
// 앱 안 실전 모의 줄. fm은 school-host fullMockState의 값이다(손님은 null이라 그리지 않는다).
// 이어 풀기는 이 기기의 기기 사본(낸 영역, 남은 시간), 지난 결과는 계정 줄(늦은 것부터)에서 읽는다. 계정 줄은 최근 12개만 남아 몇째 회인지 셀 수 없으므로
// 지난 결과에는 끝낸 날(이 기기의 날짜)을 보인다.
export function fullMockLeft(ms,lang){
 const min=Math.max(1,Math.ceil(ms/60000)),h=Math.floor(min/60),m=min%60;
 if(lang==='en')return `${h?`${h} h`:''}${h&&m?' ':''}${m?`${m} min`:''} left`;
 if(lang==='mn')return `${h?`${h} цаг`:''}${h&&m?' ':''}${m?`${m} минут`:''} үлдсэн`;
 return `남은 시간 ${h?`${h}시간`:''}${h&&m?' ':''}${m?`${m}분`:''}`;
}
export function fullMockResumeHtml(fm,lang){
 const d=fm?.device;if(!d)return '';
 const done=d.order.filter(a=>d.closed.includes(a)),names=Object.fromEntries(['ko','en','mn'].map(l=>[l,done.map(a=>K4.area[a][l]).join(', ')]));
 const bits=[T(done.length?K4.fmClosed(names):K4.fmNoneClosed,lang),...(d.remainingMs>0?[fullMockLeft(d.remainingMs,lang)]:[])];
 return `<section class="k4-fm"><div class="k4-list"><button type="button" data-act="fmResume"><span class="k4-fm-t"><b>${esc(T(K4.fmResume,lang))}</b>${bits.map(b=>`<small>${esc(b)}</small>`).join('')}</span>${ARROW}</button></div></section>`;
}
const sentences=text=>String(text).replace(/([.?!]) /g,'$1\n').split('\n').map(s=>`<span>${esc(s)}</span>`).join(' ');
export function fullMockPastHtml(fm,lang){
 const rows=fm?.rows||[];if(!rows.length)return '';
 const r=rows[0],at=new Date(r.endedAt),bits=Number.isFinite(at.getTime())?[short(`${at.getFullYear()}-${at.getMonth()+1}-${at.getDate()}`,lang)]:[];
 const full=r.writing&&r.writing.scored>=r.writing.total,nums=[...['listening','reading'].filter(a=>r[a]).map(a=>[a,r[a].correct,r[a].total]),...(full?[['writing',r.writing.points,r.writing.max]]:[])];
 const rest=full?'':!r.writing?T(K4.fmNoWriting,lang):T(K4.fmWritingPart(r.writing.scored,r.writing.total),lang);
 return `<div class="k4-list k4-fm-past"><button type="button" data-act="fmPast"><span class="k4-fm-t"><b>${esc(T(K4.fmPast,lang))}</b>${bits.map(b=>`<small>${esc(b)}</small>`).join('')}${nums.length?`<span class="k4-fm-n">${nums.map(([a,got,max])=>`<span><small>${esc(T(K4.area[a],lang))}</small> <b>${esc(got)}<i>/${esc(max)}</i></b></span>`).join('')}</span>`:''}${rest?`<small class="k4-fm-w">${esc(rest)}</small>`:''}</span>${ARROW}</button></div>`;
}
export function fullMockStatusHtml(fm,lang){
 if(!fm)return '';
 if(fm.phase==='unreadable')return `<p class="k4-sub k4-warn" role="status">${esc(T(K4.fmUnreadable,lang))}</p>`;
 return fm.pending>0&&fm.phase!=='synced'?`<p class="k4-sub" role="status">${esc(T(K4.fmWaiting,lang))}</p>`:'';
}
/** 8주 구간의 실전 모의 줄: 계정 학생은 앱 안 시험장 단추(이 기기에 푸는 회가 있으면 맨 위 이어 풀기가 대신한다), 손님과 받지 않는 서버는 웹 줄. */
export function fullMockNewHtml(fm,lang){
 if(fm?.device)return '';
 if(fm&&fm.accepts!==false)return `<div class="k4-list k4-full"><button type="button" data-act="fmNew">${esc(T(K4.fullMock,lang))}${ARROW}</button></div><p class="k4-sub">${esc(T(K4.fullMockApp,lang))}</p><p class="k4-sub">${esc(T(K4.fullMockDevice,lang))}</p>`;
 return `<div class="k4-list k4-full"><a href="${MOCK_URL}" target="_blank" rel="noopener">${esc(T(K4.fullMock,lang))}${ARROW}</a></div><p class="k4-sub">${esc(T(K4.fullMockNote,lang))}</p>`;
}

/**
 * keep4Model({keep4, calendar, lang, dueCount}) — 홈 칸과 자세히가 함께 읽는 한 장의 값.
 * examDate: 학습 설정의 시험일. 주면 고른 회차로 세운 주간 계획이 있을 때만 「이번 주 계획 보기」를 권한다.
 * keep4: host.state().keep4({readState, room, ask, today}). calendar: loadTopikCalendar 결과(null이면 읽지 못함).
 * → {kind:'loading'|'conflict'|'unreadable'|'ask'|'empty'|'plan', plan?, ask?, date?, todo?}
 */
export function keep4Model({keep4,calendar=null,dueCount=0,examDate}={}){
 const read=keep4?.readState||'unreadable';
 if(read!=='ready')return {kind:['loading','conflict'].includes(read)?read:'unreadable'};
 const room=keep4.room||{},today=keep4.today;
 if(keep4.ask)return {kind:'ask',ask:keep4.ask};
 if(!room.announced)return {kind:'empty'};
 const plan=keep4Plan({announced:room.announced,needDates:room.needDates||[],plannedRound:room.plannedRound||null,calendar,today,cycleId:room.cycleId||null});
 if(!plan.ok)return {kind:'empty'};
 // 다음 할 일 하나: 구간마다. 평소에는 학교의 오늘 복습, 없으면 4급 문형 한 묶음. 점검 구간의 35분 점검 자리는 짧은 모의로 채운다.
 let todo='forms';
 if(plan.ended||plan.planned?.state==='after')todo='new';
 else if(plan.planned?.state==='waiting')todo=dueCount>0?'review':'forms';   // 시험을 치렀으면 결과를 기다리는 동안 가볍게
 else if(plan.phase==='prepare'&&plan.planned&&(examDate===undefined||examDate===plan.planned.exam))todo='plan';
 else if(plan.phase==='check'||plan.phase==='prepare')todo='mock';
 else if(dueCount>0)todo='review';
 return {kind:'plan',plan,todo,today,room,dueCount};
}
const T=(x,lang)=>x[lang]||x.ko;
/** 시험 8주 전 구간(prepare)에는 실전 모의를 권한다(12-17 결정: 앱 안 실전 모의가 나오기 전까지는 웹 모의시험으로 잇는다). 시험을 치르고 결과를 기다리는 동안은 권하지 않는다. */
export const keep4FullMock=m=>m?.kind==='plan'&&m.plan.phase==='prepare'&&m.plan.planned?.state!=='waiting';
function todoText(m,lang,dueCount){return T(m.todo==='review'?K4.todoReview(dueCount):m.todo==='mock'?K4.todoMock:m.todo==='plan'?K4.todoPlan:m.todo==='new'?K4.todoNew:K4.todoForms,lang);}
/** 회차 한 줄: 회차, 접수 기간, 시험일, 발표일. */
export function roundLine(r,lang){
 if(!r)return '';
 const reg=r.register==='open'?`, ${T(K4.registerOpen,lang)}`:r.register==='closed'?`, ${T(K4.registerClosed,lang)}`:'';
 return `${T(K4.round(r.round),lang)}, ${T(K4.register,lang)} ${range(r.registerStart,r.registerEnd,lang)}${reg}, ${T(K4.exam,lang)} ${short(r.exam,lang)}, ${T(K4.announce,lang)} ${short(r.announce,lang)}`;
}
/** 고른 회차까지 남은 때: 주로 세고, 시험 당일은 「0주」 대신 오늘이라고 말한다. */
const leftText=(pl,lang)=>T(pl.weeksLeft>0?K4.weeks(pl.weeksLeft):K4.examToday,lang);
/** 홈 칸 줄들(글만): {head, date, sub, note, line, reg, regNow, warn, todo, act}. 화면과 시험이 같이 쓴다. */
export function keep4CardText(m,lang='ko',{dueCount=m?.dueCount||0}={}){
 if(m.kind==='loading')return {head:T(K4.title,lang),sub:T(K4.loading,lang)};
 if(m.kind==='conflict'||m.kind==='unreadable')return {head:T(K4.title,lang),sub:T(K4[m.kind],lang),...(m.kind==='conflict'?{act:T(K4.recover,lang)}:{})};
 if(m.kind==='ask')return {head:T(K4.title,lang),sub:T(m.ask.kind==='device'?K4.askDevice:K4.askGuest,lang)};
 if(m.kind==='empty')return {head:T(K4.haveQ,lang),sub:T(K4.haveNote,lang)};
 const p=m.plan,out={head:T(K4.title,lang),date:keepDate(p.expires,lang),dateNote:T(K4.validUntil,lang),todo:todoText(m,lang,dueCount)};
 if(p.ended){out.date='';out.sub=T(p.targetFrom==='need'?K4.ended:K4.endedExpires,lang);return out;}
 const say=text=>{if(out.sub)out.note=text;else out.sub=text;};
 if(p.scoreEndedOn){out.date='';out.dateNote='';}
 if(p.scoreEndedOn)out.sub=T(K4.scoreEnded(D3(p.scoreEndedOn)),lang);
 if(p.enough){out.sub=T(K4.enough,lang);return out;}
 if(p.needAllPast)out.note=T(K4.needAllPast,lang);
 const pl=p.planned;
 if(pl&&pl.state!=='after'){out.line=`${T(K4.planned,lang)} ${T(K4.round(pl.round),lang)}, ${T(K4.exam,lang)} ${short(pl.exam,lang)}${pl.state==='ahead'?`, ${leftText(pl,lang)}`:''}, ${T(K4.announce,lang)} ${short(pl.announce,lang)}`;
  // 접수가 끝나기 전에는 그 회차의 접수 기간을 따로 한 줄로 말한다(접수 중이면 또렷하게). 준비만 누르고 아직 접수하지 않은 학생이 접수 주를 놓치지 않게.
  if(pl.registerStart){out.reg=`${T(K4.register,lang)} ${range(pl.registerStart,pl.registerEnd,lang)}${pl.register==='open'?`, ${T(K4.registerOpen,lang)}`:''}`;out.regNow=pl.register==='open';}
  // 고른 회차가 살아 있는 동안 홈에서도 놓치면 안 되는 한 줄(장 3번 고른 회차): 필요한 날에 맞지 않게 됐거나, 결과가 나오기 전에 다음 접수가 끝난다.
  const next=p.beforeResult?.[0];
  if(pl.outside)out.warn=T(K4.outside,lang);
  else if(next)out.warn=T(K4.beforeResult(pl.round,next.round,{ko:short(next.registerEnd,'ko'),en:short(next.registerEnd,'en'),mn:short(next.registerEnd,'mn')}),lang);
 }
 else if(pl?.state==='after')say(T(K4.after,lang));
 else if(p.nextRegister)out.line=roundLine(p.nextRegister,lang);
 else if((p.phase==='check'||p.phase==='prepare')&&p.recommended)out.line=roundLine(p.recommended,lang);
 if(p.phase==='usual'&&pl?.state!=='after')say(T(K4.checkOpens(D3(p.checkFrom)),lang));
 return out;
}
/** 홈 맨 위 붙박이 칸. 누르면 자세히(view keep4)를 연다. 빈 칸이면 「발표일 적기」와 「4급 따기」 두 단추. 두 기기의 진도가 갈렸으면 고르기 창을 연다(data-k4 recover). */
export function keep4CardHtml(m,lang='ko',opts={}){
 const c=keep4CardText(m,lang,opts);
 if(m.kind==='empty')return `<section class="k4card" aria-label="${esc(T(K4.title,lang))}"><p class="k4-q">${esc(c.head)}</p><p class="k4-sub">${esc(c.sub)}</p><div class="k4-acts"><button type="button" class="k4-btn" data-k4="open">${esc(T(K4.yes,lang))}</button><button type="button" class="k4-btn line" data-k4="get4">${esc(T(K4.get4,lang))}</button></div></section>`;
 const busy=m.kind==='loading',on=m.kind==='plan'||m.kind==='ask'||m.kind==='conflict';
 return `<section class="k4card${busy?' wait':''}" aria-label="${esc(T(K4.title,lang))}"${busy?' aria-busy="true"':''}><button type="button" class="k4-open" data-k4="${m.kind==='conflict'?'recover':'open'}"${on?'':' disabled'}><span class="k4-main"><span class="k4-h">${esc(c.head)}</span>${c.date?`<span class="k4-date"><b>${esc(c.date)}</b>${lang==='ko'?'':' '}<small>${esc(c.dateNote)}</small></span>`:''}${c.sub?`<span class="k4-sub">${esc(c.sub)}</span>`:''}${c.note?`<span class="k4-sub">${esc(c.note)}</span>`:''}${c.line?`<span class="k4-line">${esc(c.line)}</span>`:''}${c.reg?`<span class="${c.regNow?'k4-warn':'k4-line'}">${esc(c.reg)}</span>`:''}${c.warn?`<span class="k4-warn">${esc(c.warn)}</span>`:''}</span>${c.todo?`<span class="k4-todo"><small>${esc(T(K4.next,lang))}</small> <b>${esc(c.todo)}</b></span>`:c.act?`<span class="k4-todo"><b>${esc(c.act)}</b></span>`:''}${on?`<span class="k4-arrow">${ARROW}</span>`:''}</button></section>`;
}
/** 「휴대폰 달력에 넣기」 파일 글. 넣을 일정이 없거나 「지금 성적으로 충분해요」면 ''. */
export function keep4IcsOf(m,lang,stamp=Date.now()){
 if(m?.kind!=='plan'||m.plan.enough)return '';
 return keep4Ics(m.plan,{today:m.today,lang,stamp,cycleId:m.room?.cycleId||'cy'});
}
/** 내려받기를 못 하는 앱 안 창(안드로이드 WebView 등)인가. 그때 달력 단추를 숨긴다. */
export function cannotDownload(ua=globalThis.navigator?.userAgent||''){return /; wv\)|FBAN|FBAV|Instagram|KAKAOTALK|Line\//.test(ua);}

/**
 * 자세히. ctx: {lang, keep4(), calendar(), dueCount(), host(save 등 host 함수 묶음), today(), toast(t), onTitle(t), onPractice(), onMock(), onReload(), canDownload,
 *  fullMock()(앱 안 실전 모의 줄의 값, 손님은 null), onFullMock(from, canNew)(from: 'mock' · 'resume' · 'result')}
 * 준비됨 전에는 물음, 입력, 옮기기를 그리지 않는다.
 */
export function mountKeep4(box,ctx){
 const lang=ctx.lang,L=x=>T(x,lang);let alive=true,typo=null,weekly=null,busy=false,shownSig='',shownAsk=null,edit=false;
 ctx.onTitle?.(L(K4.title));
 const model=()=>keep4Model({keep4:ctx.keep4(),calendar:ctx.calendar(),dueCount:ctx.dueCount?.()||0,examDate:ctx.examDate?.()});
 // 그린 판의 표지: 읽기 상태, 물음, 칸, 달력을 읽었는지, 오늘, 할 일(복습이면 개수까지)이 같으면 다시 그리지 않는다.
 const fullMock=()=>{try{return ctx.fullMock?.()||null;}catch{return null;}};
 const sigOf=m=>JSON.stringify([m.kind,m.ask||null,m.room||null,m.plan?.calendar||null,m.today||null,m.todo||null,m.todo==='review'?m.dueCount:null,fullMock()]);
 // 고른 회차가 바뀌었거나 비었으면(다른 탭, 다른 기기, 회차 바꾸기) 그 회차로 묻던 주간 계획 창은 닫는다.
 const weeklyFits=p=>{const w=weekly?.planned,pl=p?.planned;return !!w&&!!pl&&pl.state!=='after'&&pl.round===w.round&&pl.exam===w.exam;};
 /** 회차 하나: 머리(회차)와 접수, 시험, 발표 세 칸. 글 한 줄(roundLine)은 좁은 홈 칸에만 쓴다. */
 function roundHtml(r,label,{mine=false}={}){
  const state=r.register==='open'?L(K4.registerOpen):r.register==='closed'?L(K4.registerClosed):'';
  const cell=(name,value,note='',wide=false)=>`<div${wide?' class="wide"':''}><dt>${esc(name)}</dt><dd>${esc(value)}${note?`<small${r.register==='open'?' class="now"':''}>${esc(note)}</small>`:''}</dd></div>`;
  return `<p class="k4-rh"><b>${esc(L(K4.round(r.round)))}</b>${label?`<span>${esc(label)}</span>`:''}</p><dl class="k4-steps${mine?' two':''}">${r.registerStart?cell(L(K4.register),range(r.registerStart,r.registerEnd,lang),state,mine):''}${cell(L(K4.exam),mine?keepDate(r.exam,lang):short(r.exam,lang))}${cell(L(K4.announce),mine?keepDate(r.announce,lang):short(r.announce,lang))}</dl>`;
 }
 function roundsHtml(p){
  const rows=[];
  const pl=p.planned;
  if(pl){
   rows.push(`<div class="k4-round mine">${roundHtml(pl,L(K4.planned),{mine:true})}`+
    (pl.register==='open'?`<p class="k4-note"><a href="${esc(p.home)}" target="_blank" rel="noopener">${esc(L(K4.home))}</a></p>`:'')+
    (pl.state==='ahead'?`<p>${esc(leftText(pl,lang))}</p>`:pl.state==='waiting'?`<p>${esc(L(K4.waiting))}</p>`:`<p>${esc(L(K4.after))}</p><div class="k4-acts"><button type="button" class="line-btn" data-act="focusDate">${esc(L(K4.todoNew))}</button><button type="button" class="link" data-act="notThisTime">${esc(L(K4.notThisTime))}</button></div>`)+
    (pl.outside?`<p class="k4-warn">${esc(L(K4.outside))}</p>`:'')+(pl.state!=='after'?`<button type="button" class="link" data-act="change">${esc(L(K4.change))}</button>`:'')+`</div>`);
   for(const r of p.beforeResult)rows.push(`<p class="k4-warn">${esc(L(K4.beforeResult(pl.round,r.round,D3(r.registerEnd))))}</p>${roundHtml(r)}`);
  }
  if(!pl||pl.state==='after'){
   for(const c of p.closedOffers)rows.push(`<div class="k4-round">${roundHtml(c)}<button type="button" class="line-btn" data-act="choose" data-r="${c.round}">${esc(L(K4.chooseIfDone))}</button></div>`);
   if(p.recommended)rows.push(`<div class="k4-round">${roundHtml(p.recommended,L(K4.suggest))}${p.lastChance?`<p class="k4-warn">${esc(L(K4.lastChance))}</p>`:''}<button type="button" class="ink" data-act="choose" data-r="${p.recommended.round}"><b>${esc(L(K4.choose))}</b>${ARROW}</button></div>`);
   for(const r of p.earlier)rows.push(`<div class="k4-round">${roundHtml(r,L(K4.earlier))}<button type="button" class="line-btn" data-act="choose" data-r="${r.round}">${esc(L(K4.choose))}</button></div>`);
   if(p.recommended&&p.ifMissed.length)rows.push(`<div class="k4-next">${p.ifMissed.map((r,i)=>roundHtml(r,i?'':L(K4.ifMissed))).join('')}</div>`);
  }
  if(p.notice)rows.push(`<p class="k4-note">${esc(L(K4[p.notice]))} <a href="${esc(p.home)}" target="_blank" rel="noopener">${esc(L(K4.home))}</a></p>`);
  if(p.ibt.length&&!p.enough&&!p.ended)rows.push(`<details class="k4-more"><summary>${esc(L(K4.ibt))}</summary><ul>${p.ibt.map(r=>`<li><span>${esc(L(K4.round(r.round)))}</span>${esc(keepDate(r.exam,lang))}</li>`).join('')}</ul></details>`);
  if(rows.length)rows.push(`<p class="k4-fine">${esc(L(K4.abroad))}</p>`);
  return rows.join('');
 }
 function weeklyHtml(){
  if(!weekly)return '';
  if(weekly.kind==='line')return `<p class="k4-note" role="status" tabindex="-1">${esc(weekly.text)}</p>`;
  const w=weekly.preview,val=(f,v)=>v==null||v===''||Array.isArray(v)&&!v.length?L(K4.empty):f==='weeklyMinutes'?L(K4.minutes(v)):f==='examDate'?keepDate(v,lang):f==='targetGrade'?L(K4.level(v)):Array.isArray(v)?v.map(r=>L(K4.reason[r]||t(r,r,r))).join(', '):L(K4.value[v]||t(String(v),String(v),String(v)));
  return `<div class="k4-weekly" role="group" aria-label="${esc(L(K4.weeklyQ))}"><p><b>${esc(L(K4.weeklyQ))}</b></p>${w.reasonsFull?`<p class="k4-warn">${esc(L(K4.weeklyFull))}</p><div class="k4-acts">${(weekly.reasons||[]).map(r=>`<button type="button" class="line-btn" data-act="swap" data-v="${esc(r)}">${esc(L(K4.swap(K4.reason[r]||t(r,r,r))))}</button>`).join('')}</div>`:''}
   ${w.changes.length?`<p><small>${esc(L(K4.weeklyChanges))}</small></p><dl class="k4-dl">${w.changes.map(c=>`<div><dt>${esc(L(K4.field[c.field]||t(c.field,c.field,c.field)))}</dt><dd>${esc(val(c.field,c.before))} → ${esc(val(c.field,c.after))}</dd></div>`).join('')}</dl>`:''}
   <p class="src">${esc(L(K4.writing))}</p>
   <div class="k4-acts">${w.reasonsFull?'':`<button type="button" class="ink" data-act="weeklyGo"><b>${esc(L(K4.weeklyGo))}</b></button>`}${w.weeklyAsk&&!weekly.keepWeekly?`<button type="button" class="line-btn" data-act="weeklyKeep">${esc(L(K4.weeklyKeep))}</button>`:''}<button type="button" class="link" data-act="weeklySkip">${esc(L(K4.weeklySkip))}</button></div></div>`;
 }
 /** 준비되지 않은 상태의 안내: 까닭 한 줄, 두 기기의 진도가 갈렸으면 고르기 창을 여는 단추. */
 const waitHtml=m=>`<p class="k4-sub" role="status"${m.kind==='loading'?' aria-busy="true"':''}>${esc(keep4CardText(m,lang).sub)}</p>${m.kind==='conflict'?`<div class="k4-acts"><button type="button" class="line-btn" data-act="recover">${esc(L(K4.recover))}</button></div>`:''}`;
 const waiting=m=>m.kind==='loading'||m.kind==='conflict'||m.kind==='unreadable';
 /** 이미 그려 둔 자세히가 있는데 기록이 잠깐 준비되지 않으면(연결이 끊김, 두 기기의 진도가 갈림) 적던 날짜와 펼친 칸을 지우지 않고 맨 위에 까닭만 얹는다. */
 function pause(m){
  const root=box.querySelector('.k4');if(!waiting(m)||!root?.querySelector('[data-focus]'))return false;
  root.querySelector('.k4-paused')?.remove();
  const n=document.createElement('div');n.className='k4-paused';n.innerHTML=waitHtml(m);root.prepend(n);shownSig=sigOf(m);return true;
 }
 function draw(){
  if(!alive)return;
  const m=model();if(pause(m))return;
  const c=keep4CardText(m,lang,{dueCount:ctx.dueCount?.()||0});shownSig=sigOf(m);shownAsk=m.kind==='ask'?m.ask:null;
  if(weekly&&!weeklyFits(m.plan))weekly=null;   // 묻던 창도, 세웠다는 한 줄도 그 회차가 살아 있을 때만
  const fm=fullMock();
  if(waiting(m)){box.innerHTML=`<div class="k4">${fullMockResumeHtml(fm,lang)}${waitHtml(m)}</div>`;return;}
  // 묻는 사이 다른 탭이나 기기에서 날짜를 지웠거나 같은 날짜로 저장했으면 더 물을 것이 없다.
  if(typo){const noted=(m.room||ctx.keep4()?.room||{}).announced||'';if(!noted||noted===typo)typo=null;}
  if(m.kind==='ask'){
   const a=m.ask;
   box.innerHTML=`<div class="k4"><p class="k4-q" tabindex="-1" data-focus>${esc(c.sub)}</p>${a.kind==='device'
    ?`<div class="k4-acts"><button type="button" class="line-btn" data-act="answer" data-k="device" data-v="device">${esc(L(K4.thisDevice))}: ${esc(keepDate(a.device,lang))}</button><button type="button" class="line-btn" data-act="answer" data-k="device" data-v="account">${esc(L(K4.account))}: ${esc(a.account?keepDate(a.account,lang):L(K4.noDate))}</button></div>`
    :`<p><b>${esc(keepDate(a.date,lang))}</b></p><div class="k4-acts"><button type="button" class="line-btn" data-act="answer" data-k="guest" data-v="yes">${esc(L(K4.yesPut))}</button><button type="button" class="link" data-act="answer" data-k="guest" data-v="no">${esc(L(K4.noPut))}</button></div>`}</div>`;
   return;
  }
  const p=m.kind==='plan'?m.plan:null,room=m.room||ctx.keep4()?.room||{},announced=room.announced||'';
  const ics=p&&ctx.canDownload!==false?keep4IcsOf(m,lang):'';
  const needs=[...(room.needDates||[])];while(needs.length<KEEP4_NEED_MAX)needs.push('');
  const asking=!p||p.ended||p.planned?.state==='after';   // 발표일을 지금 적을 차례면 칸을 바로 보이고, 아니면 「고치기」 안에 접어 둔다
  const dateForm=`<label class="field"><span>${esc(L(K4.resultDate))}</span><input type="date" id="kdate" min="${KEEP_MIN}" max="${esc(m.today||ctx.today())}" value="${esc(announced)}"><small>${esc(L(K4.resultHelp))}</small></label>
   <p class="k-err" id="kerr" role="alert"></p>
   ${typo?`<div class="k4-ask" role="group" aria-label="${esc(L(K4.typoQ))}"><p>${esc(L(K4.typoQ))}</p><div class="k4-acts"><button type="button" class="line-btn" data-act="typo" data-v="fix">${esc(L(K4.typoFix))}</button><button type="button" class="line-btn" data-act="typo" data-v="new">${esc(L(K4.typoNew))}</button></div></div>`:''}
   <div class="k4-acts"><button type="button" class="ink" data-act="save"><b>${esc(L(K4.save))}</b></button>${announced?`<button type="button" class="link" data-act="clear">${esc(L(K4.clear))}</button>`:''}</div>`;
  const needForm=p?`<fieldset class="k4-need"><legend${asking?' class="sr"':''}>${esc(L(K4.need))}</legend><p>${esc(L(K4.needHelp))}</p><div class="k4-days">${needs.map((d,i)=>`<input type="date" data-need="${i}" aria-label="${esc(L(K4.need))} ${i+1}" min="${esc(m.today)}" value="${esc(d)}">`).join('')}</div><p class="k-err" id="kerrn" role="alert"></p><button type="button" class="line-btn" data-act="needs">${esc(L(K4.needSave))}</button></fieldset>`:'';
  const get4=`<section class="k4-get4" id="k4get4"><p class="k4-h">${esc(L(p?K4.get4:K4.notYet))}</p>${p?'':`<h2>${esc(L(K4.get4))}</h2>`}<p class="k4-sub">${esc(L(K4.levelNow))}</p><div class="k4-list"><a href="${LEVEL_URL}?lang=${lang}" target="_blank" rel="noopener">${esc(L(K4.levelDoor))}${ARROW}</a><button type="button" data-act="forms">${esc(L(K4.forms))}${ARROW}</button><button type="button" data-act="mock">${esc(L(K4.shortMock))}${ARROW}</button><a href="${MOCK_URL}" target="_blank" rel="noopener">${esc(L(K4.freeMock))}${ARROW}</a></div></section>`;
  const resume=fullMockResumeHtml(fm,lang);
  box.innerHTML=`<div class="k4">
   ${p?`<section class="k4-top k4-stage"><div class="k4-say">${c.date?`<p class="k4-lb">${esc(L(K4.myScore))}</p><p class="k4-date" tabindex="-1" data-focus><b>${esc(c.date)}</b>${lang==='ko'?'':' '}<small>${esc(c.dateNote)}</small></p>`:''}${c.sub?`<p class="k4-sub"${c.date?'':' tabindex="-1" data-focus'}>${c.date?esc(c.sub):sentences(c.sub)}</p>`:''}${p.enough?`<p class="k4-sub">${esc(L(K4.enoughNote))}</p>`:''}${c.note?`<p class="k4-sub">${esc(c.note)}</p>`:''}${p.targetFrom==='need'?`<p class="k4-sub">${esc(L(K4.target(D3(p.target))))}</p>`:''}</div>${resume||!asking?`<div class="k4-do">${resume}${asking?'':`<button type="button" class="ink" data-act="todo"><b>${esc(c.todo)}</b>${ARROW}</button>`}</div>`:''}</section>`
   :`<section class="k4-top k4-stage"><div class="k4-say"><h2 tabindex="-1" data-focus>${esc(L(K4.haveQ))}</h2><p class="k4-sub">${esc(L(K4.haveNote))}</p></div>${resume?`<div class="k4-do">${resume}</div>`:''}</section>`}
   <div class="k4-a">${p&&keep4FullMock(m)?fullMockNewHtml(fm,lang):''}
   ${ics?`<div class="k4-ics"><button type="button" class="line-btn" data-act="ics">${esc(L(K4.ics))}</button><small>${esc(L(K4.icsNote))}</small></div>`:''}${fullMockPastHtml(fm,lang)}${fullMockStatusHtml(fm,lang)}
   ${asking?`<section class="k4-form">${dateForm}</section>`:''}</div><div class="k4-b">
   ${p?`<section class="k4-rounds">${roundsHtml(p)}</section>`:''}
   <div id="k4weekly">${weeklyHtml()}</div></div><div class="k4-c">
   ${p?`<details class="k4-more k4-edit"${!asking&&(edit||typo)?' open':''}><summary>${esc(L(asking?K4.need:K4.edit))}</summary><div class="k4-form">${asking?'':dateForm}${needForm}</div></details>`:''}
   ${!p||p.ended?get4:''}</div>
  </div>`;
  // 「날짜만 고쳐요」를 묻는 동안 다시 그려도 칸에는 물은 날짜가 남는다(옛 날짜로 돌아가면 그 단추가 옛 날짜를 저장한다).
  if(typo){const i=box.querySelector('#kdate');if(i)i.value=typo;}
 }
 /**
  * 다시 그리되 학생이 고쳐 적던 날짜(그린 값과 다른 값)는 그 칸에 그대로 둔다. 그 칸이 펼친 「고치기」 안이면 펼친 채로 둔다.
  * saved: 방금 저장하거나 지운 칸의 앞글('#kdate' 또는 '[data-need'). 그 칸만 새로 그린 값을 쓴다.
  */
 function drawKeeping(saved=''){
  // 덜 적은 칸(badInput)은 값이 ''로 읽혀 옮기면 칸이 비므로 옮기지 않는다(그 칸은 그린 값으로 돌아간다).
  const typed=[...box.querySelectorAll('input[type="date"]')].filter(i=>i.value!==i.defaultValue&&i.validity?.badInput!==true).map(i=>[i.id?`#${i.id}`:`[data-need="${i.dataset.need}"]`,i.value]).filter(([sel])=>!saved||!sel.startsWith(saved));
  const opened=box.querySelector('.k4-edit')?.open===true;
  draw();
  for(const [sel,v] of typed){const i=box.querySelector(sel),d=i?.closest('.k4-edit');if(i)i.value=v;if(d&&opened)d.open=true;}
 }
 /** 기록이나 달력이 새로 와서 다시 그릴 때: 적던 날짜에 더해 펼친 고치기와 초점까지 그대로 둔다. */
 function keepDraw(){
  if(!alive)return;
  const a=document.activeElement,inside=a&&box.contains(a)&&a!==box;
  const key=!inside?null:a.id?`#${a.id}`:a.dataset?.need!=null?`[data-need="${a.dataset.need}"]`:a.dataset?.act?`[data-act="${a.dataset.act}"]${a.dataset.r?`[data-r="${a.dataset.r}"]`:''}${a.dataset.v?`[data-v="${a.dataset.v}"]`:''}`:a.matches?.('summary')?'.k4-edit summary':null;
  const opened=box.querySelector('.k4-edit')?.open===true;
  drawKeeping();
  if(opened){const d=box.querySelector('.k4-edit');if(d)d.open=true;}
  if(key){const n=box.querySelector(key);if(n)n.focus({preventScroll:true});else box.querySelector('[data-focus]')?.focus({preventScroll:true});}
 }
 const err=(text,id='kerr')=>{const e=box.querySelector('#'+id);if(e)e.textContent=text||'';};
 const goDate=()=>{const d=box.querySelector('.k4-edit'),i=box.querySelector('#kdate');if(d&&i&&d.contains(i))d.open=true;i?.focus();};
 // 저장이 안 된 까닭: 기록을 다시 읽는 중, 두 기기의 진도가 갈림, 계정 기록을 읽지 못함은 그 말을 하고, 나머지는 다시 저장해 달라고 한다. 적은 값은 그대로 둔다.
 const failText=r=>['loading','conflict','unreadable'].includes(r?.readState)?K4[r.readState]:K4.noSave;
 // saved: 방금 저장하거나 지운 칸. 다른 칸에 적던 날짜는 남는다(drawKeeping).
 async function after(r,ok,saved=''){if(!alive)return false;if(failed(r)){ctx.toast(L(failText(r)));return false;}if(ok)ctx.toast(ok);await ctx.onReload?.();if(alive){edit=false;drawKeeping(saved);box.querySelector('[data-focus]')?.focus({preventScroll:false});}return true;}
 // 발표일을 적거나 지우는 동안에는 저장, 물음의 답, 지우기를 다시 받지 않는다(onClick).
 async function saving(value,options){busy=true;try{return await ctx.host.keep4Save(value,options);}finally{busy=false;}}
 async function save(choice='auto'){
  const input=box.querySelector('#kdate'),value=input?.value||'';
  const st=keepInput(value,ctx.today(),{partial:input?.validity?.badInput===true});
  if(st==='empty'){err(L(K4.badDate));return;}
  if(st!=='ok'){err(L(st==='future'?K4.futureDate:K4.badDate));return;}
  err('');
  const room=ctx.keep4()?.room||{};
  // 같은 주기의 날짜를 7일 넘게 바꾸면 오타 고치기인지 새 성적인지 묻는다(4급 지키기 설계 5-1).
  if(choice==='auto'&&room.announced&&room.announced!==value&&Math.abs(Date.parse(room.announced)-Date.parse(value))>7*86400000){typo=value;edit=true;drawKeeping();box.querySelector('.k4-ask button')?.focus({preventScroll:false});return;}
  const asked=typo;typo=null;const r=await saving(value,{choice});
  if(failed(r)){typo=asked;await after(r);return;}   // 저장하지 못했으면 묻던 자리와 주간 계획 창을 그대로 둔다
  weekly=null;await after(r,L(K4.saved),'#kdate');
 }
 async function choose(n){
  const p=model().plan;if(!p)return;
  const row=[p.recommended,...p.closedOffers,...p.earlier,...p.ifMissed].find(r=>r&&r.round===n);if(!row)return;
  const r=await ctx.host.keep4Choose({round:row.round,exam:row.exam,announce:row.announce});
  if(!await after(r,null))return;
  await askWeekly({round:row.round,exam:row.exam,announce:row.announce});
 }
 /** 주간 계획 창을 닫거나 한 줄로 바꾼다. 누른 단추가 사라지므로 초점을 그 한 줄에, 줄이 없으면 맨 위 글에 둔다. */
 function drawWeekly(next){if(!alive)return;weekly=next;drawKeeping();(box.querySelector('#k4weekly .k4-note')||box.querySelector('[data-focus]'))?.focus({preventScroll:true});}
 async function askWeekly(planned,opts={}){
  const pv=await ctx.host.keep4Weekly?.({planned,...opts});
  if(!alive)return;
  if(pv?.readState){ctx.toast(L(failText(pv)));return;}
  if(!pv||pv.unavailable||pv.error){drawWeekly({kind:'line',planned,text:L(K4.weeklyNo)});return;}
  if(pv.preview.aligned){drawWeekly({kind:'line',planned,text:L(K4.weeklyAligned)});return;}
  weekly={kind:'ask',planned,preview:pv.preview,reasons:pv.reasons||[],keepWeekly:!!opts.keepWeekly,swapReason:opts.swapReason||null};drawKeeping();
  box.querySelector('.k4-weekly button')?.focus({preventScroll:false});
 }
 async function skipWeekly(){
  const w=weekly;const pv=await ctx.host.keep4Weekly?.({planned:w.planned,skip:true});if(!alive)return;
  if(pv?.readState){ctx.toast(L(failText(pv)));return;}
  const s=pv?.skip||{kind:'none'};
  drawWeekly({kind:'line',planned:w.planned,text:L(s.kind==='aligned'?K4.weeklyAligned:s.kind==='otherDate'?K4.weeklyOther(D3(s.examDate)):K4.weeklyNone)});
 }
 function download(){
  const text=keep4IcsOf(model(),lang);if(!text)return;
  try{const url=URL.createObjectURL(new Blob([text],{type:'text/calendar'})),a=document.createElement('a');a.href=url;a.download='my-topik-level4.ics';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);}catch{ctx.toast(L(K4.noSave));}
 }
 const FREE=['recover','focusDate','forms','mock'];   // 칸을 읽거나 쓰지 않는 단추
 const SAVES=['save','typo','clear'];                 // keep4Save를 부르는 단추
 const onClick=async event=>{
  const b=event.target.closest('[data-act]');if(!b||busy&&SAVES.includes(b.dataset.act))return;
  const act=b.dataset.act,v=b.dataset.v;
  // 기록이 준비되지 않은 동안에는 아무것도 바꾸지 않고 까닭만 말한다. 적은 날짜와 고르던 것은 그대로 있다.
  const now=model();if(waiting(now)&&!FREE.includes(act)){ctx.toast(L(K4[now.kind]));return;}
  switch(act){
   case 'save':save();break;
   case 'typo':save(v==='new'?'new':'fix');break;
   case 'clear':{const r=await saving('',{});if(!failed(r))typo=weekly=null;await after(r,L(K4.cleared),'#kdate');break;}
   case 'answer':{
    // 물을 때 보인 날짜를 함께 넘긴다. 그사이 칸이 바뀌었으면 호스트가 쓰지 않고(stale) 다시 읽은 칸으로 다시 그린다.
    const a=shownAsk,seen=a?.kind==='device'?{device:a.device,account:a.account}:a?.kind==='guest'?{date:a.date}:null;
    const r=await ctx.host.keep4Answer(b.dataset.k,v,seen);await after(r,null);break;
   }
   case 'choose':choose(+b.dataset.r);break;
   case 'change':case 'notThisTime':{const r=await ctx.host.keep4ClearPlanned(act);if(!failed(r))weekly=null;await after(r,null);break;}
   case 'focusDate':goDate();break;
   case 'needs':{
    const today=ctx.today(),old=ctx.keep4()?.room?.needDates||[],
     // 적어 둔 뒤 지나간 날은 흠으로 보지 않는다(셈에서 빠지고 저장할 때 걷힌다). 새로 적은 지난 날만 알린다.
     vals=[...box.querySelectorAll('[data-need]')].map(x=>x.value).filter(x=>x&&!(x<today&&old.includes(x))),bad=vals.map(x=>needDateInput(x,today)).find(x=>x!=='ok');
    if([...box.querySelectorAll('[data-need]')].some(x=>x.validity?.badInput===true)){err(L(K4.badDate),'kerrn');return;}
    if(bad){err(L(bad==='past'?K4.needPast:bad==='far'?K4.needFar:K4.badDate),'kerrn');return;}
    err('','kerrn');const r=await ctx.host.keep4NeedDates(vals);await after(r,L(K4.saved),'[data-need');break;
   }
   case 'weeklyGo':{if(!weeklyFits(model().plan)){drawWeekly(null);break;}const w=weekly;const r=await ctx.host.keep4Weekly?.({planned:w.planned,apply:true,keepWeekly:w.keepWeekly,swapReason:w.swapReason});if(!alive)return;if(failed(r)){ctx.toast(L(failText(r)));return;}weekly={kind:'line',planned:w.planned,text:L(K4.weeklyDone)};await ctx.onReload?.();drawWeekly(weekly);break;}   // 학습 설정이 바뀌었으니 다시 읽어 할 일과 아래 홈 칸도 새 계획을 말하게 한다
   case 'weeklyKeep':askWeekly(weekly.planned,{keepWeekly:true,swapReason:weekly.swapReason});break;
   case 'swap':askWeekly(weekly.planned,{keepWeekly:weekly.keepWeekly,swapReason:v});break;
   case 'weeklySkip':skipWeekly();break;
   case 'recover':void ctx.host.keep4Recover?.();break;
   case 'ics':download();break;
   case 'todo':{const m=model();if(m.todo==='mock')ctx.onMock?.();else if(m.todo==='new')goDate();else if(m.todo==='plan')ctx.onWeek?.();else if(m.todo==='review')ctx.onReview?.();else ctx.onPractice?.();break;}
   case 'forms':ctx.onPractice?.();break;
   case 'mock':ctx.onMock?.();break;
   // 앱 안 실전 모의: 어느 줄을 눌렀는지와 새 회를 열 수 있는 8주 구간인지를 함께 넘긴다.
   case 'fmResume':ctx.onFullMock?.('resume',keep4FullMock(model()));break;
   case 'fmNew':ctx.onFullMock?.('mock',keep4FullMock(model()));break;
   case 'fmPast':ctx.onFullMock?.('result',keep4FullMock(model()));break;
  }
 };
 box.addEventListener('click',onClick);draw();
 if(ctx.focusGet4)box.querySelector('#k4get4')?.scrollIntoView?.({block:'start'});
 // 기록이나 달력을 다시 읽었을 때: 보일 것이 달라졌을 때만, 적던 날짜와 초점을 지키며 다시 그린다.
 // 날짜 칸에 덜 적은 날짜가 있으면(새 칸으로 옮길 수 없다) 그 칸이 다 적혀 바뀔 때까지 미룬다.
 let held=null;
 function sync(){
  if(!alive||sigOf(model())===shownSig)return;
  const a=document.activeElement;
  if(a&&box.contains(a)&&a.matches?.('input[type="date"]')&&a.validity?.badInput===true){
   if(held!==a){held=a;a.addEventListener('change',()=>{if(held===a)held=null;if(alive&&sigOf(model())!==shownSig)keepDraw();},{once:true});}
   return;
  }
  held=null;keepDraw();
 }
 return {back:()=>false,redraw:draw,sync,destroy(){alive=false;box.removeEventListener('click',onClick);box.innerHTML='';}};
}
