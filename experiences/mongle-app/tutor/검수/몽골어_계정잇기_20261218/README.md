# SYNK HANGUL 365 계정 잇기 몽골어 검수 기록 (2026-12-18)

SYNK ID로 이어 쓰기([계정 잇기 설계](../../../../../docs/디자인/몽글앱_계정잇기_20261218/README.md) D3, D4, D5)에서 새로 생긴 문구 43줄(`account-copy.mjs`)에 운영 원칙 「현지어 문안」 행(Opus 역번역 → Fable 교정 → 카본 문법)을 걸었다. 처음에는 44줄이었으나 돌아옴 물음 요약의 「답 N개」를 뺐다(아래 「뺀 줄」).

| 층 | 결과 |
|---|---|
| Opus 직역 역번역 | 원문을 보지 않은 Opus 5.5가 첫 초안 44줄을 직역했다. 12줄은 걸리는 곳이 없었고 32줄에서 걸리는 곳을 짚었다. 가장 큰 것은 계정을 «данс»로 쓴 것이다. 몽골 사람에게는 먼저 은행 계좌로 읽히고, «хадгалах»(맡기다), «шилжүүлэх»(이체하다)가 붙으면 화면이 은행 앱처럼 읽힌다. 그 밖에 같은 학습 기록을 다섯 가지 말로 부른 것, 「나중에」 단추의 «Дараа»가 「다음」으로도 읽히는 것, 「로그아웃」의 «Гарах»가 설정 닫기로도 읽히는 것, 옮길 계정 줄의 방향이 흐린 것, 「이 기기에만 두기」에서 「만」이 빠진 것을 짚었다 |
| Claude 둘째 초안 | 계정을 «бүртгэл»(«Google бүртгэл»과 같은 말)로 모두 바꾸고, 진도를 앱의 다른 화면(`week-copy.mjs`의 비우기 문구)이 이미 쓰는 «хичээлийн түүх», 연습 기록을 «дасгалын түүх»로 묶었다. 요약 줄은 «5-р өдөр хүртэл дуусгасан, нэрээ солонгос үсгээр бичсэн»처럼 같은 동사 꼴의 조각을 쉼표로 잇고 둘째 조각부터 소문자로 썼다. 이름 조각은 앱의 이름 걸음 제목 «Таны нэр солонгос үсгээр»에 맞췄다 |
| Fable 교정 | Fable 5.2가 몽골어 11줄과 영어 8줄을 고쳤다. «SYNK ID-аар»는 «ай-ди»가 긴 모음으로 끝나 «SYNK ID-гаар»가 맞다. «Дараа нь»는 「그다음에」라는 이음말이라 «Дараа болъё»로, 확인 물음은 앱의 비우기 물음과 같은 «Үнэхээр арилгах уу?»로, 다른 창에서 이미 된 일은 «-сэн байна»로, 반쯤 옮긴 알림은 명사 «шилжүүлэлт» 대신 «Бүгдийг шилжүүлж дуусаагүй байна»로 했다. 동사 «шилжүүлэх»는 목적어가 분명하면 이체로 읽히지 않는다고 봤다 |
| 카본 문법 | `tools/몽골어대조.js --구독`을 43줄에 걸었다. 문법 층(카본, 사고 높음)은 원문을 보지 않고 「정상」으로 판정했다. 모음조화, 탈락 모음, 조건형 «-вал/-бал», 약어에 붙는 조사(«ID-гаар»)까지 맞고 화면 문구로 자연스럽다고 봤다. 같은 회차의 맞춤법 층(spellcheck.mn)은 43줄을 한 번에 보내 글자 한도(HTTP 400)에 걸려 돌지 않았으므로, 같은 모듈(`tools/lib/몽골어맞춤법.js`)로 450자 안의 다섯 묶음으로 나눠 다시 돌렸다. 의심은 «аппын», «аппыг» 네 번뿐이고, 사전에 없는 들어온 말 «апп»의 격 꼴이다. 앱의 앞선 문구(«өөр апп дотор»)와 [브랜드 오프닝 문구 검수](../../../../brand-opening/qa/mn-check-20261021-copy-audit/README.md)가 같은 꼴을 들어온 말로 받았으므로 그대로 둔다 |
| 뜻 대조 | 카본의 직역 역번역 43줄을 원래 뜻과 한 줄씩 맞대었다. 모두 같은 뜻이다. 걸렸던 두 곳도 의도대로 읽혔다. 옮길 계정 줄(«Шилжүүлэх бүртгэл:»)은 「옮길 계정」으로 읽혀 받는 쪽이 흐리지 않았고, 「나중에」(«Дараа болъё»)는 「다음에 하자」로 읽혀 「다음」 단추로 오해되지 않았다. 「지금은 옮기지 못했어요」의 「지금은」이 빠진 것처럼 덜어 낸 곳만 있고 더하거나 바뀐 뜻은 없다 |

## 뺀 줄

돌아옴 물음의 요약에 「답 N개」를 두었으나, 그 수는 엔진이 센 책의 사건 수라 세트 시작과 끝, 제시, 소리, 도움, 답을 모두 센다. 「답」으로 보이면 실제 답보다 몇 배 크게 보이므로 요약에서 뺐다(설계 D5의 요약 예시를 함께 고쳤다). 요약은 마친 날과 이름 쓰기 둘로 그 기록이 자기 것인지 알아보게 한다.

## 화면에서 본 것

390px 걷기(`docs/디자인/몽글앱_계정잇기_20261218/걷기.cjs --말 mn`)에서 옮기기 물음의 왼쪽 단추 «Зөвхөн энэ төхөөрөмж дээр үлдээх»가 세 줄로 접혀 단추 위아래로 넘쳤다. 검수를 마친 글을 줄이지 않고, 두 단추 줄의 단추가 글을 따라 높아지게 했다(`week.css`의 `.two .go`). 짧은 글의 단추는 그대로 58px이고, 설정의 칸 단추는 높이를 최소 높이(52px)로 바꿔 지금 크기 그대로다.

## 지금 문구

`account-copy.mjs`의 몽골어와 영어다. 이메일과 날 수는 보기 값(가린 이메일, 5일째)으로 채웠다.

| 키 | 몽골어 | 영어 |
|---|---|---|
| `invite` | Бүртгэл үүсгэвэл хичээлийн түүх тань найдвартай хадгалагдана. | Create an account and your progress stays safe. |
| `inviteBody` | Утсаа сольсон ч зогссон газраасаа үргэлжлүүлнэ. | Even if you switch phones, you’ll pick up where you left off. |
| `save` | SYNK ID-гаар хадгалах | Save with SYNK ID |
| `notNow` | Дараа болъё | Not now |
| `resume` | SYNK ID-гаар үргэлжлүүлэх | Continue with SYNK ID |
| `guest` | Зочноор эхлэх | Start as a guest |
| `account` | Бүртгэл | Account |
| `saveToAccount` | Бүртгэлдээ хадгалах | Save to my account |
| `signedInAs` | Нэвтэрсэн бүртгэл: s•••@e••• | Signed in as s•••@e••• |
| `signOut` | Бүртгэлээс гарах | Sign out |
| `signedOut` | Энэ төхөөрөмж дээр бүртгэлээсээ гарлаа. | You’re signed out on this device. |
| `wipeAccountAsk` | Бүртгэлд тань хадгалагдсан энэ аппын хичээлийн болон дасгалын түүх бүгд арилна. Үнэхээр арилгах уу? | This clears all lesson progress and practice records for this app from your account. Clear them? |
| `wipeAccountDone` | Бүртгэлээс энэ аппын түүхийг арилгалаа. | This app’s records in your account are cleared. |
| `wipeAccountPending` | Бүртгэлээс арилгалаа. Энэ төхөөрөмж дээр үлдсэнийг нь дараагийн удаа аппыг нээхэд арилгана. | Cleared from your account. The rest on this device will clear the next time you open the app. |
| `wipeDeviceOnly` | Зөвхөн энэ төхөөрөмж дээрх хичээлийн түүхийг арилгалаа. Бүртгэлд хадгалсан түүхийг нэвтэрсний дараа арилгаж болно. | Only this device’s progress was cleared. You can clear your account’s progress after you sign in. |
| `consent` | Хичээлийн түүхээ энэ бүртгэлд хадгалах уу? | Save your progress to this account? |
| `consentBody` | Хадгалбал өөр төхөөрөмжөөс нэвтэрсэн ч зогссон газраасаа үргэлжлүүлнэ. | Then your place in the lessons carries over when you sign in on another device. |
| `consentYes` | Хадгалах | Save |
| `later` | Бүртгэлд хадгалахгүйгээр энэ төхөөрөмж дээр үргэлжлүүлнэ. | We’ll keep going on this device without saving to your account. |
| `syncOff` | Одоогоор энэ бүртгэлд хичээлийн түүхийг хадгалах боломжгүй байна. Энэ төхөөрөмж дээр үргэлжлүүлнэ. | This account can’t save progress right now. We’ll keep going on this device. |
| `ok` | Ойлголоо | OK |
| `clearServer` | Бүртгэлд үлдсэн энэ аппын түүхийг арилгах | Clear this app’s records from this account |
| `clearServerDone` | Бүртгэлээс энэ аппын түүхийг арилгалаа. | This app’s records in your account are cleared. |
| `clearServerFail` | Арилгаж чадсангүй. Дахин дарна уу. | Couldn’t clear them. Please tap again. |
| `turnedOff` | Энэ бүртгэлд хичээлийн түүх хадгалах тохиргоо унтраалттай тул зочноор үргэлжлүүлнэ. | Saving progress is turned off for this account, so you’ll continue as a guest. |
| `moveAsk` | Энэ төхөөрөмж дээрх хичээлийн түүхээ бүртгэлдээ шилжүүлэх үү? | Move the progress on this device to your account? |
| `moveDay` | 5-р өдөр хүртэл дуусгасан | Finished through Day 5 |
| `moveStarted` | 1-р өдрийг эхлүүлсэн | Started Day 1 |
| `moveName` | нэрээ солонгос үсгээр бичсэн | wrote your name in Hangul |
| `moveTo` | Шилжүүлэх бүртгэл: s•••@e••• | To s•••@e••• |
| `move` | Шилжүүлэх | Move it |
| `keep` | Зөвхөн энэ төхөөрөмж дээр үлдээх | Keep it on this device |
| `keepAsk` | Энэ төхөөрөмж дээрх хичээлийн түүх ямар ч бүртгэлд шилжихгүй. Хүсвэл түүхээ арилгаад эхнээс нь дахин эхэлж болно. | This device’s progress won’t move to any account. If you clear your progress, you can build it up again from the start. |
| `keepYes` | Энд үлдээх | Keep it here |
| `back` | Буцах | Back |
| `moved` | Хичээлийн түүхээ бүртгэлдээ шилжүүллээ. | Your progress is now in your account. |
| `moving` | Бүгдийг шилжүүлж дуусаагүй байна. Үлдсэнийг нь дараагийн удаа аппыг нээхэд шилжүүлнэ. | Not everything has moved yet. The rest will move the next time you open the app. |
| `movedElsewhere` | Өөр цонхонд хичээлийн түүхийг бүртгэлд шилжүүлсэн байна. | Your progress was moved to your account in another window. |
| `movingElsewhere` | Өөр цонхонд хичээлийн түүхийг шилжүүлж байна. Түр хүлээнэ үү. | Your progress is being moved in another window. Please wait a moment. |
| `changed` | Хичээлийн түүх өөрчлөгдсөн тул шинэчилж харууллаа. | Your progress changed, so we’re showing it again. |
| `offline` | Холболтоо шалгаад дахин оролдоно уу. | Check your connection and try again. |
| `moveFail` | Шилжүүлж чадсангүй. Дахин оролдоно уу. | Couldn’t move it right now. Please try again. |
| `relogin` | Дахин нэвтэрнэ үү. | Please sign in again. |
