// SYNK ID 로그인 길의 글을 세 말로 둔 표. 로그인, 가입, 구글로 처음 가입, 비밀번호 찾기, 「연결하기」, 돌아오는 화면과 그 길의 알림이 모두 여기 있다.
// 한 줄이 [한국어, 영어, 몽골어]다. 한국어는 화면과 코드에 적힌 글과 한 자도 다르지 않아야 옮겨진다. 글을 고치거나 더하면 여기도 고친다
// (tests/english-overlay.test.mjs가 빠진 글을 짚는다). 개인정보와 동의 문장은 뜻을 더하거나 빼지 않는다.
//   여러 문장이 이어진 글은 통째로 찾고, 없으면 문장마다 찾는다. 그래서 여러 곳에 나오는 문장은 한 번만 적는다
//   {n} {email} {name} {action} {button}   그때그때 값이 들어가는 자리(SLOTS)
//   {0} {1} {2}                            문장 안의 링크나 굵은 글이 놓이는 자리. 말마다 어순이 달라 그 요소를 옮겨 놓는다(overlay.mjs의 frames)
//   「단추」                                 영어는 “ ”, 몽골어는 « »로 감싸고 그 단추의 옮긴 이름과 똑같이 적는다
import { pageLanguage } from './account-language.mjs';
import { startOverlay } from './overlay.mjs';
import { englishFor } from './english-overlay.mjs';
import { FIRST, ACCOUNT } from './sign-in-first.mjs';

export const ROWS = [
  ...FIRST,
  // ── 양식의 이름과 단추
  ['로그인', 'Sign in', 'Нэвтрэх'], ['로그인하기', 'Sign in', 'Нэвтрэх'], ['가입하기', 'Sign up', 'Бүртгүүлэх'],
  ['이메일', 'Email', 'Имэйл'], ['비밀번호', 'Password', 'Нууц үг'], ['새 비밀번호', 'New password', 'Шинэ нууц үг'], ['새 비밀번호 확인', 'Confirm new password', 'Шинэ нууц үгээ давтах'],
  ['보기', 'Show', 'Харах'], ['비밀번호 보기', 'Show password', 'Нууц үгийг харах'], ['새 비밀번호 확인 보기', 'Show password confirmation', 'Давтсан нууц үгийг харах'],
  ['비밀번호를 잊었어요', 'Forgot password?', 'Нууц үгээ мартсан'],
  ['Google로 로그인', 'Sign in with Google', 'Google-ээр нэвтрэх'], ['이메일로 로그인', 'Sign in with email', 'Имэйлээр нэвтрэх'],
  ['Google로 가입', 'Sign up with Google', 'Google-ээр бүртгүүлэх'], ['이메일로 가입', 'Sign up with email', 'Имэйлээр бүртгүүлэх'],
  ['로그인 방법', 'Sign-in method', 'Нэвтрэх арга'], ['가입 방법', 'Sign-up method', 'Бүртгүүлэх арга'],
  ['다른 로그인 방법', 'Other ways to sign in', 'Нэвтрэх өөр арга'], ['다른 가입 방법', 'Other ways to sign up', 'Бүртгүүлэх өөр арга'],
  ['최근 사용', 'Last used', 'Сүүлд ашигласан'], ['이 기기에서 지우기', 'Remove from this device', 'Энэ төхөөрөмжөөс хасах'],
  ['처음이세요?', 'New here?', 'Бүртгэлгүй юү?'], ['이미 계정이 있나요?', 'Already have an account?', 'Бүртгэлтэй юү?'], ['비밀번호가 생각났나요?', 'Remembered your password?', 'Нууц үгээ санаж байна уу?'],
  ['재설정 메일 보내기', 'Send reset email', 'Сэргээх имэйл илгээх'], ['메일 다시 보내기', 'Send the email again', 'Имэйлийг дахин илгээх'],
  ['확인 메일 다시 받기', 'Resend confirmation email', 'Баталгаажуулах имэйл дахин авах'],
  ['새 비밀번호 저장', 'Save new password', 'Шинэ нууц үгийг хадгалах'], ['이메일 변경 확인하기', 'Confirm email change', 'Имэйл солихыг баталгаажуулах'],
  ['링크 확인하고 계속', 'Verify the link and continue', 'Холбоосыг шалгаад үргэлжлүүлэх'],
  ['확인 링크 처리 중…', 'Verifying the link…', 'Холбоосыг шалгаж байна…'], ['요청을 보내고 있어요…', 'Sending your request…', 'Хүсэлтийг илгээж байна…'], ['{n}초 뒤 다시 요청', 'Try again in {n}s', '{n} секундын дараа дахин хүсэх'],
  ['Caps Lock이 켜져 있어요.', 'Caps Lock is on.', 'Caps Lock асаалттай байна.'],

  // ── 단계마다의 제목과 안내
  ['로그인 방법을 골라 주세요.', 'Choose how to sign in.', 'Нэвтрэх аргаа сонгоно уу.'],
  ['가입할 때 쓴 방법 그대로 로그인해요.', 'Sign in the same way you signed up.', 'Бүртгүүлэхдээ ашигласан аргаараа нэвтэрнэ үү.'],
  ['다시 오셨네요.', 'Welcome back.', 'Дахин тавтай морилно уу.'],
  ['이 기기에서 지난번에 Google로 로그인했어요', 'Last time, you signed in with Google on this device', 'Та сүүлд энэ төхөөрөмж дээр Google-ээр нэвтэрсэн'],
  ['이 기기에서 지난번에 이메일로 로그인했어요', 'Last time, you signed in with email on this device', 'Та сүүлд энэ төхөөрөмж дээр имэйлээр нэвтэрсэн'],
  ['이메일로 로그인해요.', 'Sign in with email.', 'Имэйлээр нэвтэрнэ үү.'],
  ['이메일과 비밀번호로 로그인해요. 처음이면 아래 「가입하기」를 눌러 주세요.', 'Sign in with your email and password. New here? Choose “Sign up” below.', 'Имэйл, нууц үгээрээ нэвтэрнэ үү. Бүртгэлгүй бол доорх «Бүртгүүлэх» товчийг дарна уу.'],
  ['가입한 이메일과 비밀번호를 입력해 주세요.', 'Enter the email and password you signed up with.', 'Бүртгүүлсэн имэйл, нууц үгээ оруулна уу.'],
  ['가입 방법을 골라 주세요.', 'Choose how to sign up.', 'Бүртгүүлэх аргаа сонгоно уу.'],
  ['Google로 가입하면 비밀번호를 따로 만들지 않아요. 이메일로 가입하면 비밀번호(8자 이상)를 직접 정해요.',
    'With Google, you do not create a separate password. With email, you choose your own password (at least 8 characters).',
    'Google-ээр бүртгүүлбэл тусдаа нууц үг үүсгэхгүй. Имэйлээр бүртгүүлбэл нууц үгээ (8-аас доошгүй тэмдэгт) өөрөө зохионо.'],
  ['이메일로 가입해요.', 'Sign up with email.', 'Имэйлээр бүртгүүлнэ үү.'],
  ['이메일과 비밀번호로 가입해요. 비밀번호는 8자 이상이에요.', 'Sign up with your email and a password of at least 8 characters.', 'Имэйл, нууц үгээр бүртгүүлнэ үү. Нууц үг 8-аас доошгүй тэмдэгттэй байна.'],
  ['이메일과 비밀번호(8자 이상)를 입력해 주세요.', 'Enter your email and a password (at least 8 characters).', 'Имэйл болон нууц үгээ (8-аас доошгүй тэмдэгт) оруулна уу.'],
  ['비밀번호를 다시 정해요.', 'Reset your password.', 'Нууц үгээ шинээр тохируулна уу.'],
  ['가입한 이메일로 새 비밀번호를 정하는 링크를 보내 드려요.', 'We will send a password reset link to the email you signed up with.', 'Шинэ нууц үг тохируулах холбоосыг бүртгүүлсэн имэйл рүү тань илгээнэ.'],
  ['Google로 가입했다면 비밀번호가 필요 없어요 — 아래 「로그인하기」로 돌아가 「Google로 로그인」을 눌러 주세요.',
    'If you signed up with Google, you do not need a password. Press “Sign in” below to go back, then press “Sign in with Google”.',
    'Google-ээр бүртгүүлсэн бол нууц үг хэрэггүй. Доорх «Нэвтрэх» рүү буцаад «Google-ээр нэвтрэх» товчийг дарна уу.'],
  ['새 비밀번호를 정해 주세요.', 'Set a new password.', 'Шинэ нууц үгээ тохируулна уу.'],
  ['메일에서 연 재설정 링크예요. 아래 단추를 누르면 링크를 확인하고 새 비밀번호 칸이 열려요.',
    'You opened the password reset link from your email. Press the button below to verify the link and enter a new password.',
    'Энэ бол имэйлээр ирсэн нууц үг сэргээх холбоос. Доорх товчийг дарвал холбоосыг шалгасны дараа шинэ нууц үг оруулах талбар нээгдэнэ.'],
  ['{email} 계정의 새 비밀번호예요.', 'This will be the new password for {email}.', '{email} бүртгэлийн шинэ нууц үг.'],
  ['이 브라우저에 로그인돼 있던 {email} 계정은 로그아웃했어요.', '{email} has been signed out of this browser.', 'Энэ хөтөч дээр нэвтэрсэн байсан {email} бүртгэлээс гарлаа.'],
  ['저장하면 이 브라우저를 뺀 다른 기기와 앱에서는 로그아웃돼요.', 'When you save it, you will be signed out of all devices and apps except this browser.', 'Хадгалбал энэ хөтчөөс бусад төхөөрөмж, апп дээр бүртгэлээс гарна.'],
  ['이메일 변경을 확인해요.', 'Confirm your email change.', 'Имэйл солихоо баталгаажуулна уу.'],
  ['메일에서 연 이메일 변경 확인 링크예요. 아래 단추를 누르면 이 주소를 확인해요. 두 주소로 간 메일을 모두 확인하면 로그인 이메일이 바뀌어요.',
    'You opened the link to confirm your email change. Press the button below to confirm this address. Once you have confirmed both addresses using the emails we sent, your sign-in email will change.',
    'Энэ бол имэйлээр ирсэн, имэйл хаяг солихыг баталгаажуулах холбоос. Доорх товчийг дарвал энэ хаяг баталгаажна. Хоёр хаяг руу илгээсэн имэйлийг хоёуланг нь баталгаажуулбал нэвтрэх имэйл тань солигдоно.'],

  // ── 구글을 쓸 수 있는지, 구글에서 받는 것
  ['Google 로그인을 확인하고 있어요.', 'Checking your Google sign-in.', 'Google-ээр нэвтрэх боломжтой эсэхийг шалгаж байна.'],
  ['Google 연결을 확인하고 있어요…', 'Checking your Google connection…', 'Google холболтыг шалгаж байна…'],
  ['지금은 Google 로그인을 쓸 수 없어요. 이메일로 로그인해 주세요.', 'Google sign-in is not available right now. Please sign in with email.', 'Одоогоор Google-ээр нэвтрэх боломжгүй байна. Имэйлээр нэвтэрнэ үү.'],
  ['지금은 Google로 가입할 수 없어요. 이메일로 가입해 주세요.', 'Google sign-up is not available right now. Please sign up with email.', 'Одоогоор Google-ээр бүртгүүлэх боломжгүй байна. Имэйлээр бүртгүүлнэ үү.'],
  ['Google로 하면 이메일과 기본 프로필만 받고, Google 비밀번호는 받지 않아요.', 'When you use Google, we receive only your email and basic profile. We do not receive your Google password.', 'Google-ээр орвол бид зөвхөн имэйл болон үндсэн профайлыг тань авна. Google-ийн нууц үгийг тань авахгүй.'],
  ['Google 가입 정보 안내', 'About your Google sign-up information', 'Google-ээр бүртгүүлэх үеийн мэдээллийн тухай'], ['(새 창)', '(new window)', '(шинэ цонх)'],

  // ── 가입할 때의 확인과 동의
  ['만 14세 이상이에요', 'I am 14 or older', 'Би бүтэн 14 нас хүрсэн'], ['(필수)', '(required)', '(заавал)'], ['(선택)', '(optional)', '(заавал\u00a0биш)'],
  ['학습 기록을 계정에 저장할게요', 'Save my learning records to my account', 'Сургалтын мэдээллээ бүртгэлдээ хадгална'],
  ['선택하면 연습 기록·도움 방식·화면 설정·게임 난도를 계정에 저장해요. 언제든 저장을 끄거나 삭제를 요청할 수 있어요.',
    'If you choose this, your practice records, help style, display settings and game difficulty are saved to your account. You can turn saving off or ask us to delete them at any time.',
    'Сонговол дасгалын түүх, тусламжийн хэлбэр, дэлгэцийн тохиргоо, тоглоомын хүндрэлийн түвшнийг бүртгэлд тань хадгална. Хадгалах тохиргоог хэдийд ч унтрааж, эсвэл хадгалсан мэдээллээ устгуулах хүсэлт гаргаж болно.'],
  ['학습 기록 저장 안내', 'About saving learning records', 'Сургалтын мэдээлэл хадгалах тухай'],
  ['저장하면 연습 기록, 직접 고른 도움 방식과 화면 설정, 게임마다 맞춰진 난도가 계정에 남아 어느 기기와 SYNK 앱에서든 이어져요. 나이·성별이나 성격은 짐작해 저장하지 않아요. 계정 화면에서 언제든 끄고, 내려받고, 삭제를 요청할 수 있어요.',
    'When saving is on, your practice records, the help style and display settings you chose, and the difficulty tuned for each game stay in your account and carry over to all your devices and SYNK apps. We do not store guesses about your age, gender or personality. On the account screen, you can turn saving off, download your records or ask us to delete them at any time.',
    'Хадгалбал дасгалын түүх, өөрөө сонгосон тусламжийн хэлбэр, дэлгэцийн тохиргоо, тоглоом бүрд тохируулсан хүндрэлийн түвшин бүртгэлд тань үлдэж, аль ч төхөөрөмж болон SYNK апп дээр үргэлжлүүлэн ашиглах боломжтой. Нас, хүйс, зан чанарыг тань таамаглаж хадгалахгүй. Бүртгэлийн хуудаснаас хадгалах тохиргоог хэдийд ч унтрааж, мэдээллээ татаж авч, устгуулах хүсэлт гаргаж болно.'],
  ['가입하면 이메일과 비밀번호(암호화해 보관)를 로그인과 SYNK 서비스 제공에 쓰고, 계정 삭제 요청을 처리할 때까지 보관해요. 자세한 내용은 {0}에 있어요.',
    'When you sign up, we use your email and password (stored encrypted) to sign you in and provide SYNK services, and we keep them until we have processed a request to delete your account. See the {0} for details.',
    'Бүртгүүлбэл имэйл болон шифрлэж хадгалсан нууц үгийг тань нэвтрэх, SYNK үйлчилгээ үзүүлэхэд ашиглаж, бүртгэл устгах хүсэлтийг тань шийдвэрлэх хүртэл хадгална. Дэлгэрэнгүйг «{0}» хуудаснаас үзнэ үү.'],

  // ── 구글로 처음 가입하는 화면
  ['가입을 마무리해요.', 'Finish signing up.', 'Бүртгэлээ дуусгана уу.'],
  ['휴대폰을 인증하고 기본 정보를 입력해 주세요.', 'Verify your phone number and enter your basic details.', 'Утсаа баталгаажуулж, үндсэн мэдээллээ оруулна уу.'],
  ['기본 정보를 입력하면 Google 계정으로 SYNK를 시작할 수 있어요.', 'Enter your basic details to start using SYNK with your Google account.', 'Үндсэн мэдээллээ оруулбал Google бүртгэлээрээ SYNK-ийг ашиглаж эхлэх боломжтой.'],
  ['아이디와 비밀번호는 따로 만들지 않아요.', 'You do not create a separate ID or password.', 'Нэвтрэх нэр, нууц үг тусад нь үүсгэхгүй.'],
  ['이미 SYNK ID가 있나요?', 'Already have a SYNK ID?', 'SYNK ID-тай юу?'], ['기존 SYNK ID로 로그인', 'Sign in with my existing SYNK ID', 'Өмнөх SYNK ID-гаар нэвтрэх'],
  ['이 Google로 시작한 가입은 지우고 로그인 화면으로 가요. 로그인한 뒤 「로그인과 보안」에서 이 Google을 더할 수 있어요.',
    'The sign-up you started with this Google account will be deleted, and you will go to the sign-in screen. After you sign in, you can add this Google account in the sign-in and security section.',
    'Энэ Google хаягаар эхлүүлсэн бүртгэлийг устгаад нэвтрэх хуудас руу очно. Нэвтэрсний дараа нэвтрэлт, аюулгүй байдлын хэсэгт энэ Google хаягаа нэмж болно.'],
  ['개인정보 수집·이용 안내를 확인했어요', 'I have read the notice on the collection and use of personal information', 'Хувийн мэдээлэл цуглуулах, ашиглах тухай мэдэгдэлтэй танилцсан'],
  ['{0}을 계정 관리와 SYNK 서비스 제공을 위해 보관하며, 계정 삭제 요청을 처리할 때까지 유지해요. 성별은 응답하지 않아도 돼요. {1} {2}를 확인해 주세요.',
    'We keep your {0} to manage your account and provide SYNK services until we have processed a request to delete your account. You do not have to give your gender. {1}, please check the {2}.',
    'Бид таны {0} мэдээллийг бүртгэл удирдах, SYNK үйлчилгээ үзүүлэх зорилгоор, бүртгэл устгах хүсэлтийг тань шийдвэрлэх хүртэл хадгална. Хүйсийн асуултад хариулахгүй байж болно. {1} «{2}» хуудастай танилцана уу.'],
  ['휴대폰 번호·국가·나이·성별', 'phone number, country, age and gender', 'утасны дугаар, улс, нас, хүйсийн'], ['국가·나이·성별', 'country, age and gender', 'улс, нас, хүйсийн'],
  ['번호를 보내기 전에', 'Before you submit your number', 'Дугаараа илгээхээс өмнө'], ['가입을 완료하기 전에', 'Before you finish signing up', 'Бүртгэлээ дуусгахаас өмнө'],
  ['휴대폰 번호 인증', 'Phone number verification', 'Утасны дугаар баталгаажуулах'], ['휴대폰 번호', 'Phone number', 'Утасны дугаар'], ['인증번호 받기', 'Get code', 'Код авах'], ['인증번호 확인', 'Verify code', 'Кодыг шалгах'],
  ['국제번호로 입력해 주세요. 한국 번호 010-1234-5678은 +821012345678이에요.', 'Use the international format. For example, the Korean number 010-1234-5678 becomes +821012345678.', 'Олон улсын форматаар оруулна уу. Солонгосын 010-1234-5678 дугаарыг +821012345678 гэж бичнэ.'],
  ['문자로 받은 인증번호', 'Verification code from your text message', 'Мессежээр ирсэн код'], ['6자리 인증번호', '6-digit code', '6 оронтой код'],
  ['휴대폰 번호 인증이 필요해요.', 'Your phone number needs to be verified.', 'Утасны дугаараа баталгаажуулах шаардлагатай.'],
  ['문자 인증은 아직 쓸 수 없어요.', 'Text message verification is not available yet.', 'Мессежээр баталгаажуулах боломж одоогоор байхгүй байна.'],
  ['휴대폰 번호 인증을 확인했어요.', 'Your phone number is verified.', 'Утасны дугаар баталгаажлаа.'],
  ['문자로 받은 인증번호를 입력해 주세요.', 'Enter the code you received by text message.', 'Мессежээр ирсэн кодыг оруулна уу.'],
  ['국가번호를 포함한 휴대폰 번호로 인증번호를 보내 주세요.', 'Enter your phone number with the country code to get a verification code.', 'Улсын кодтой утасны дугаараа оруулаад код авна уу.'],
  ['국가', 'Country', 'Улс'], ['국가 선택', 'Choose your country', 'Улсаа сонгох'], ['나이', 'Age', 'Нас'], ['(만 나이)', '(in full years)', '(бүтэн нас)'], ['만 14세 이상', '14 or older', '14 ба түүнээс дээш'],
  ['SYNK 계정은 만 14세부터 만들 수 있어요. 생년월일은 받지 않아요.', 'You must be at least 14 to create a SYNK account. We do not collect your date of birth.', 'SYNK бүртгэлийг бүтэн 14 наснаас үүсгэж болно. Төрсөн он, сар, өдрийг тань цуглуулахгүй.'],
  ['성별', 'Gender', 'Хүйс'], ['성별 선택', 'Choose your gender', 'Хүйсээ сонгох'], ['여성', 'Female', 'Эмэгтэй'], ['남성', 'Male', 'Эрэгтэй'], ['기타', 'Other', 'Бусад'], ['응답하지 않음', 'Prefer not to say', 'Хариулахгүй'],
  ['성별 직접 입력', 'Enter your gender', 'Хүйсээ өөрөө бичих'], ['60자 이내로 입력해 주세요', 'Up to 60 characters', '60 тэмдэгтэд багтааж бичнэ үү'],
  ['가입 완료', 'Finish sign-up', 'Бүртгэлээ дуусгах'], ['나중에 하기', 'Finish later', 'Дараа хийх'],
  ['나중에 하기를 누르면 이 브라우저에서 로그아웃해요. Google 인증 계정은 가입을 이어갈 수 있도록 남아 있어요. {0}삭제하려면 {1}을 보내 주세요.',
    'If you press “Finish later”, you will be signed out of this browser. The account verified with Google is kept so that you can continue signing up. {0}To delete this information, send a {1}.',
    '«Дараа хийх» товчийг дарвал энэ хөтөч дээр бүртгэлээс гарна. Бүртгүүлэхээ үргэлжлүүлэх боломжтой байлгахын тулд Google-ээр баталгаажуулсан бүртгэл үлдэнэ. {0}Устгуулах бол {1} илгээнэ үү.'],
  ['입력·인증한 휴대폰 번호도 함께 남아 있어요.', 'The phone number you entered or verified is also kept.', 'Оруулсан болон баталгаажуулсан утасны дугаар ч хамт үлдэнэ.'],
  ['가입 대기 정보 삭제 요청', 'request to delete your unfinished sign-up', 'дуусаагүй бүртгэлийн мэдээллээ устгуулах хүсэлт'],

  // ── 구글로 가입하다 뜨는 알림
  ['Google 계정을 확인했어요.', 'Your Google account has been verified.', 'Google бүртгэл тань баталгаажлаа.'],
  ['휴대폰 인증과 가입 정보를 완료해 주세요.', 'Please verify your phone number and fill in your sign-up details.', 'Утсаа баталгаажуулж, бүртгэлийн мэдээллээ бүрэн оруулна уу.'], ['기본 가입 정보를 입력해 주세요.', 'Please enter your basic sign-up details.', 'Бүртгэлийн үндсэн мэдээллээ оруулна уу.'],
  ['국가번호를 포함해 입력해 주세요. 예: +821012345678', 'Include the country code. Example: +821012345678', 'Улсын кодтой нь оруулна уу. Жишээ: +821012345678'],
  ['국가를 선택해 주세요.', 'Please choose your country.', 'Улсаа сонгоно уу.'], ['만 나이를 14세 이상 120세 이하로 입력해 주세요.', 'Enter your age in full years, from 14 to 120.', 'Бүтэн насаа 14-өөс 120 хүртэлх тоогоор оруулна уу.'],
  ['성별을 선택해 주세요. 응답하지 않음도 선택할 수 있어요.', 'Please choose your gender. You can also choose “Prefer not to say”.', 'Хүйсээ сонгоно уу. «Хариулахгүй» гэснийг ч сонгож болно.'],
  ['직접 입력하는 성별은 60자 이내로 적어 주세요.', 'If you enter your gender yourself, keep it within 60 characters.', 'Хүйсээ өөрөө бичих бол 60 тэмдэгтээс хэтрүүлэлгүй бичнэ үү.'],
  ['개인정보 수집·이용 안내에 체크해 주세요.', 'Please check the box for the notice on the collection and use of personal information.', 'Хувийн мэдээлэл цуглуулах, ашиглах тухай мэдэгдлийн нүдийг чагтална уу.'],
  ['번호를 보내기 전에 개인정보 수집·이용 안내에 체크해 주세요.', 'Before you submit your number, please check the box for the notice on the collection and use of personal information.', 'Дугаараа илгээхээс өмнө хувийн мэдээлэл цуглуулах, ашиглах тухай мэдэгдлийн нүдийг чагтална уу.'],
  ['국가·나이·성별을 다시 보고, 개인정보 안내에 체크해 주세요.', 'Please review your country, age and gender, and check the box for the personal information notice.', 'Улс, нас, хүйсээ дахин шалгаад, хувийн мэдээллийн тухай мэдэгдлийн нүдийг чагтална уу.'],
  ['이미 인증한 휴대폰 번호예요.', 'This phone number is already verified.', 'Энэ утасны дугаар аль хэдийн баталгаажсан байна.'], ['가입 정보를 입력해 주세요.', 'Please enter your sign-up details.', 'Бүртгэлийн мэдээллээ оруулна уу.'],
  ['인증번호를 이미 요청했어요. 1분 뒤 직접 다시 요청해 주세요.', 'You have already requested a code. Please wait one minute, then request a new one.', 'Код авах хүсэлтийг аль хэдийн илгээсэн байна. 1 минутын дараа та өөрөө дахин хүсэлт илгээнэ үү.'],
  ['다른 번호로 인증을 하던 중이에요. 그 번호로 받은 인증번호를 넣거나 hello@synk.im으로 문의해 주세요.', 'You started verifying a different number. Enter the code sent to that number, or contact hello@synk.im.', 'Та өөр дугаар баталгаажуулж байсан байна. Тэр дугаарт ирсэн кодыг оруулах эсвэл hello@synk.im хаягаар бидэнтэй холбогдоно уу.'],
  ['인증번호를 요청했어요. 문자를 확인한 뒤 입력해 주세요.', 'Code requested. Check your text messages, then enter the code.', 'Код илгээх хүсэлт гаргалаа. Мессежээ шалгаад кодыг оруулна уу.'],
  ['인증번호를 받은 휴대폰 번호와 문자로 온 6자리 번호를 다시 넣어 주세요.', 'Please re-enter the phone number where you received the code, along with the 6-digit code from the text message.', 'Код хүлээн авсан утасны дугаар болон мессежээр ирсэн 6 оронтой кодыг дахин оруулна уу.'],
  ['휴대폰 인증 결과를 받지 못했어요. 「인증번호 확인」을 다시 눌러 주세요.', 'We did not receive the verification result. Press “Verify code” again.', 'Утас баталгаажуулалтын хариу ирсэнгүй. «Кодыг шалгах» товчийг дахин дарна уу.'],
  ['휴대폰 번호를 먼저 인증해 주세요.', 'Verify your phone number first.', 'Эхлээд утасны дугаараа баталгаажуулна уу.'],
  ['서버에서 휴대폰 인증을 확인하지 못했어요. 번호를 다시 인증해 주세요.', 'The server could not confirm your phone verification. Please verify your number again.', 'Сервер дээр утасны дугаар баталгаажсан эсэхийг шалгаж чадсангүй. Дугаараа дахин баталгаажуулна уу.'],
  ['휴대폰 인증과 가입 정보를 먼저 완료해 주세요.', 'Verify your phone number and fill in your sign-up details first.', 'Эхлээд утсаа баталгаажуулж, бүртгэлийн мэдээллээ бүрэн оруулна уу.'], ['가입 정보를 먼저 완료해 주세요.', 'Fill in your sign-up details first.', 'Эхлээд бүртгэлийн мэдээллээ бүрэн оруулна уу.'],
  ['다른 계정에서 쓰는 휴대폰 번호예요. 그 SYNK 계정으로 로그인하거나 hello@synk.im으로 문의해 주세요.', 'This phone number is already used by another SYNK account. Sign in to that account or contact hello@synk.im.', 'Энэ утасны дугаарыг өөр бүртгэлд ашиглаж байна. Тэр SYNK бүртгэлээр нэвтрэх эсвэл hello@synk.im хаягаар бидэнтэй холбогдоно уу.'],
  ['인증번호를 너무 자주 요청했어요. 잠시 뒤 다시 요청해 주세요.', 'You have requested too many codes. Please wait a moment, then request a new one.', 'Код авах хүсэлтийг хэт ойр ойрхон илгээсэн байна. Түр хүлээгээд дахин хүсэлт илгээнэ үү.'],
  ['인증번호가 만료됐거나 맞지 않아요. 문자를 다시 보고 입력해 주세요.', 'The code has expired or is not correct. Check the text message again and enter the code.', 'Кодын хугацаа дууссан эсвэл код буруу байна. Мессежээ дахин хараад оруулна уу.'],
  ['지금은 Google 계정을 연결할 수 없어요. 이메일로 로그인해 주세요.', 'Google accounts cannot be linked right now. Please sign in with email.', 'Одоогоор Google бүртгэл холбох боломжгүй байна. Имэйлээр нэвтэрнэ үү.'],
  ['이미 가입을 마친 계정이에요. 그 계정으로 로그인해 주세요.', 'Sign-up is already complete for this account. Please sign in with it.', 'Энэ бүртгэлийг аль хэдийн үүсгэсэн байна. Энэ бүртгэлээрээ нэвтэрнэ үү.'],
  ['이 Google로 가입을 이미 마쳤어요. 페이지를 새로 고치면 그 SYNK 계정으로 들어가요.', 'You have already signed up with this Google account. Refresh the page to go to your SYNK account.', 'Энэ Google хаягаар аль хэдийн бүртгүүлж дууссан байна. Хуудсыг шинэчилбэл тухайн SYNK бүртгэл рүү орно.'],
  ['이 Google 계정은 여기서 정리할 수 없어요. hello@synk.im으로 문의해 주세요.', 'This Google account cannot be removed from SYNK here. Please contact hello@synk.im.', 'Энэ Google хаягийн бүртгэлийг эндээс устгах боломжгүй. hello@synk.im хаягаар бидэнтэй холбогдоно уу.'],
  ['이 Google 계정에 남은 기록이 있어 여기서 정리할 수 없어요. hello@synk.im으로 문의해 주세요.', 'This Google account still has records in SYNK, so it cannot be removed here. Please contact hello@synk.im.', 'Энэ Google хаягийн бүртгэлд мэдээлэл үлдсэн тул эндээс устгах боломжгүй. hello@synk.im хаягаар бидэнтэй холбогдоно уу.'],
  ['SYNK 가입을 마쳤어요. 내 계정으로 연결하고 있어요…', 'You have finished signing up for SYNK. Taking you to your account…', 'SYNK-т бүртгүүлж дууслаа. Бүртгэл рүү тань шилжүүлж байна…'],
  ['가입을 마쳤는지 확인하지 못했어요. 다시 시도해 주세요.', 'We could not confirm whether your sign-up was completed. Please try again.', 'Бүртгүүлж дууссан эсэхийг шалгаж чадсангүй. Дахин оролдоно уу.'],
  ['가입 정보를 불러오지 못했어요. 인터넷이 연결되면 다시 시도해 주세요.', 'We could not load your sign-up details. Please try again once you are online.', 'Бүртгэлийн мэдээллийг ачаалж чадсангүй. Интернэтэд холбогдсоны дараа дахин оролдоно уу.'],
  ['가입을 완료하지 않고 이 브라우저에서 로그아웃했어요.', 'You are now signed out of this browser. Your sign-up is not finished.', 'Бүртгүүлж дуусалгүй энэ хөтөч дээр бүртгэлээсээ гарлаа.'],
  ['이 Google로 시작한 가입을 지웠어요. 기존 SYNK ID로 로그인한 뒤 「로그인과 보안」에서 이 Google을 더해 주세요.',
    'The sign-up you started with this Google account has been deleted. Sign in with your existing SYNK ID, then add this Google account in the sign-in and security section.',
    'Энэ Google хаягаар эхлүүлсэн бүртгэлийг устгалаа. Өмнөх SYNK ID-гаараа нэвтэрсний дараа нэвтрэлт, аюулгүй байдлын хэсэгт энэ Google хаягаа нэмнэ үү.'],
  ['로그인이 끝나 있어 이 Google로 시작한 가입을 지웠는지 확인하지 못했어요. 기존 SYNK ID로 로그인해 「로그인과 보안」에서 이 Google을 더해 보고, 막히면 이 Google로 다시 로그인해 「기존 SYNK ID로 로그인」을 눌러 주세요.',
    'You had already been signed out, so we could not confirm whether the sign-up you started with this Google account was deleted. Sign in with your existing SYNK ID and try adding this Google account in the sign-in and security section. If that does not work, sign in with this Google account again and press “Sign in with my existing SYNK ID”.',
    'Та бүртгэлээсээ гарсан байсан тул энэ Google хаягаар эхлүүлсэн бүртгэлийг устгасан эсэхийг шалгаж чадсангүй. Өмнөх SYNK ID-гаараа нэвтэрч, нэвтрэлт, аюулгүй байдлын хэсэгт энэ Google хаягаа нэмж үзнэ үү. Болохгүй бол энэ Google хаягаараа дахин нэвтэрч «Өмнөх SYNK ID-гаар нэвтрэх» товчийг дарна уу.'],

  // ── 「연결하기」
  ['{0}에 연결할까요?', 'Connect to {0}?', '{0} үйлчилгээтэй холбох уу?'],
  ['로그인한 계정: {email}', 'Signed-in account: {email}', 'Нэвтэрсэн бүртгэл: {email}'],
  ['아래 정보를 이 앱에 넘겨요.', 'The information below will be shared with this app.', 'Доорх мэдээллийг энэ апп руу дамжуулна.'],
  ['계정을 구분하는 정보', 'Information that identifies your account', 'Бүртгэлийг тань ялгах мэдээлэл'], ['이메일 주소', 'Email address', 'Имэйл хаяг'], ['기본 프로필', 'Basic profile', 'Үндсэн профайл'],
  ['「학습 기록 연결」은 계정 화면에서 따로 정해요. 돌아갈 곳:', 'You can decide separately, on the account screen, whether to link your learning records. You will go back to:', 'Сургалтын мэдээллээ холбох эсэхийг бүртгэлийн хуудсан дээр тусад нь сонгоно. Буцах хаяг:'],
  ['연결하기', 'Connect', 'Холбох'], ['취소', 'Cancel', 'Цуцлах'], ['다른 계정으로 로그인', 'Use another account', 'Өөр бүртгэлээр нэвтрэх'],
  ['이 브라우저에서만 현재 계정을 로그아웃해요. 플랫폼으로 돌아가 로그인 방법을 다시 골라 주세요.', 'This signs you out of the current account in this browser only. Go back to the platform and choose a sign-in method again.', 'Зөвхөн энэ хөтөч дээр одоогийн бүртгэлээс гарна. Платформ руу буцаж, нэвтрэх аргаа дахин сонгоно уу.'],
  ['이 PC에서 방금 SYNK 앱을 열었거나 로그인을 시작했을 때만 「연결하기」를 눌러 주세요. 그런 적이 없다면 「취소」를 눌러 주세요.',
    'Press “Connect” only if you just opened a SYNK app or started signing in on this PC. If you did not, press “Cancel”.',
    'Та энэ компьютер дээр дөнгөж сая SYNK апп нээсэн эсвэл нэвтэрч эхэлсэн тохиолдолд л «Холбох» товчийг дарна уу. Үгүй бол «Цуцлах» товчийг дарна уу.'],
  ['이 PC에서 방금 SYNK 앱을 열었거나 로그인을 시작했다면, 계정을 확인하고 「연결하기」를 눌러 주세요.', 'If you just opened a SYNK app or started signing in on this PC, check the account and press “Connect”.', 'Та энэ компьютер дээр дөнгөж сая SYNK апп нээсэн эсвэл нэвтэрч эхэлсэн бол бүртгэлээ шалгаад «Холбох» товчийг дарна уу.'],
  ['방금 웹에서 SYNK 로그인을 시작했어요.', 'You just started signing in to SYNK on the web.', 'Та дөнгөж сая вэбээр SYNK-т нэвтэрч эхэллээ.'],
  ['지금 로그인된 계정으로 계속할지 확인해 주세요. 다른 계정으로 들어가려면 「다른 계정으로 로그인」을 눌러 주세요.', 'Make sure you want to continue with the account you are signed in to now. To use a different account, press “Use another account”.', 'Одоо нэвтэрсэн бүртгэлээрээ үргэлжлүүлэх эсэхээ шийднэ үү. Өөр бүртгэлээр орох бол «Өөр бүртгэлээр нэвтрэх» товчийг дарна уу.'],
  ['지금 로그인된 계정으로 계속할지 확인하고 「연결하기」나 「취소」를 눌러 주세요.', 'Make sure you want to continue with the account you are signed in to now, then press “Connect” or “Cancel”.', 'Одоо нэвтэрсэн бүртгэлээрээ үргэлжлүүлэх эсэхээ шийдээд «Холбох» эсвэл «Цуцлах» товчийг дарна уу.'],
  ['로그인한 계정을 확인하고 「연결하기」, 「취소」, 「다른 계정으로 로그인」 가운데 하나를 눌러 주세요.', 'Check the account you are signed in to, then press “Connect”, “Cancel” or “Use another account”.', 'Нэвтэрсэн бүртгэлээ шалгаад «Холбох», «Цуцлах», «Өөр бүртгэлээр нэвтрэх» товчны аль нэгийг дарна уу.'],
  ['로그인한 계정을 확인하고 「연결하기」나 「취소」를 눌러 주세요.', 'Check the account you are signed in to, then press “Connect” or “Cancel”.', 'Нэвтэрсэн бүртгэлээ шалгаад «Холбох» эсвэл «Цуцлах» товчийг дарна уу.'],
  ['연결할 앱을 보고 「연결하기」나 「취소」를 눌러 주세요.', 'Check the app you are connecting to, then press “Connect” or “Cancel”.', 'Холбох аппаа шалгаад «Холбох» эсвэл «Цуцлах» товчийг дарна уу.'],
  ['로그인한 계정으로 앱에 연결하고 있어요…', 'Connecting to the app with your signed-in account…', 'Нэвтэрсэн бүртгэлийг тань апптай холбож байна…'],
  ['앱 연결은 SYNK ID를 새 창에서 연 상태에서만 할 수 있어요. 사용하던 앱에서 로그인을 다시 시작해 주세요.', 'You can connect an app only when SYNK ID is open in its own window. Start signing in again from the app you were using.', 'SYNK ID тусдаа цонхонд нээлттэй үед л апптай холбож болно. Ашиглаж байсан аппаасаа дахин нэвтэрнэ үү.'],
  ['연결을 확인하는 데 시간이 걸려요. 페이지를 새로 고친 뒤 다시 시도해 주세요.', 'Checking the connection is taking a while. Refresh the page and try again.', 'Холболтыг шалгахад удаж байна. Хуудсыг шинэчлээд дахин оролдоно уу.'],
  ['취소 주소를 확인하지 못했어요.', 'We could not confirm where to send you after canceling.', 'Цуцалсны дараа буцах хаягийг шалгаж чадсангүй.'],

  // ── 다른 계정으로 바꾸기
  ['이 브라우저에서 현재 계정을 로그아웃하고 있어요…', 'Signing you out of the current account in this browser…', 'Энэ хөтөч дээр одоогийн бүртгэлээс гарч байна…'],
  ['로그아웃 확인 중…', 'Checking that you are signed out…', 'Гарсан эсэхийг шалгаж байна…'], ['플랫폼으로 이동 중…', 'Taking you to the platform…', 'Платформ руу шилжиж байна…'],
  ['이 브라우저에서 로그아웃하지 못해 다른 계정으로 바꾸지 않았어요. 「다른 계정으로 로그인」을 다시 눌러 시도해 주세요.', 'We could not sign you out of this browser, so we did not switch accounts. Press “Use another account” to try again.', 'Энэ хөтөч дээр бүртгэлээс гаргаж чадаагүй тул бүртгэлийг солиогүй. «Өөр бүртгэлээр нэвтрэх» товчийг дахин дарж үзнэ үү.'],
  ['이 브라우저에서 로그아웃이 끝났는지 계속 확인하고 있어요. 확인이 끝나면 플랫폼으로 돌아가요.', 'Still checking that you are signed out of this browser. Once that is done, you will go back to the platform.', 'Энэ хөтөч дээр бүртгэлээс гарч дууссан эсэхийг шалгасаар байна. Шалгаж дуусмагц платформ руу буцна.'],
  ['이 브라우저에서 로그아웃됐는지 아직 확인하지 못했어요. 「다른 계정으로 로그인」을 눌러 다시 확인해 주세요.', 'We have not yet been able to confirm that you are signed out of this browser. Press “Use another account” to check again.', 'Энэ хөтөч дээр бүртгэлээс гарсан эсэхийг одоогоор тогтоож чадаагүй байна. «Өөр бүртгэлээр нэвтрэх» товчийг дарж дахин шалгана уу.'],
  ['연결 요청 시간이 지났어요.', 'The connection request has timed out.', 'Холбох хүсэлтийн хугацаа дууссан байна.'], ['플랫폼으로 돌아가 로그인 방법을 다시 골라 주세요.', 'Go back to the platform and choose a sign-in method again.', 'Платформ руу буцаж, нэвтрэх аргаа дахин сонгоно уу.'],

  // ── 앱 연결만 다시 시작하는 화면
  ['로그인은 돼 있어요.', 'You are signed in.', 'Та нэвтэрсэн байна.'],
  ['앱 연결만 다시 시작해 주세요. 앱과 이어 주던 요청이 만료됐거나 이미 사용됐어요. 새로 가입하지 않아도 돼요.', 'You only need to start connecting the app again. The request from the app has expired or has already been used. You do not need to sign up again.', 'Зөвхөн апптай холбох үйлдлээ дахин эхлүүлнэ үү. Апптай холбох хүсэлтийн хугацаа дууссан эсвэл уг хүсэлтийг аль хэдийн ашигласан байна. Дахин бүртгүүлэх шаардлагагүй.'],
  ['아래 「PATH로 돌아가기」를 누른 뒤 PATH에서 「가입·로그인」을 다시 눌러 주세요.', 'Press “Back to PATH” below, then start signing in again there.', 'Доорх «PATH руу буцах» товчийг дараад PATH-д дахин нэвтэрнэ үү.'],
  ['SYNK 앱은 로그인을 시작하고 5분 동안만 연결을 기다려요. SYNK 앱으로 돌아가 로그인을 다시 시작해 주세요.', 'The SYNK app waits only 5 minutes for the connection after you start signing in. Go back to the SYNK app and start signing in again.', 'Нэвтэрч эхэлснээс хойш SYNK апп холболтыг ердөө 5 минут хүлээдэг. SYNK апп руу буцаж, дахин нэвтэрнэ үү.'],
  ['사용하던 앱으로 돌아가 거기서 로그인을 다시 시작해 주세요.', 'Go back to the app you were using and start signing in again there.', 'Ашиглаж байсан апп руугаа буцаж, тэндээсээ дахин нэвтэрнэ үү.'], ['계정은 아래 「내 SYNK 계정 보기」에서 볼 수 있어요.', 'To see your account, press “View my SYNK account” below.', 'Бүртгэлээ доорх «Миний SYNK бүртгэлийг харах» товчоор харж болно.'],
  ['PATH로 돌아가기', 'Back to PATH', 'PATH руу буцах'], ['내 SYNK 계정 보기', 'View my SYNK account', 'Миний SYNK бүртгэлийг харах'],

  // ── 앱이 다시 로그인하라고 부른 길
  ['{name}에서 다시 확인을 요청했어요.', '{name} asked you to confirm again that it is you.', '{name} таныг мөн эсэхийг дахин шалгахыг хүссэн байна.'], ['SYNK ID로 한 번 더 로그인해 주세요.', 'Please sign in with SYNK ID again.', 'SYNK ID-гаар дахин нэг удаа нэвтэрнэ үү.'], ['로그인 화면으로 옮기고 있어요…', 'Taking you to sign-in…', 'Нэвтрэх хуудас руу шилжүүлж байна…'],
  ['이 다시 로그인 요청이 등록된 SYNK 서비스에서 왔는지 확인하지 못해 따르지 않았어요. 사용하던 화면에서 다시 시작해 주세요.', 'We could not confirm that this request to sign in again came from a registered SYNK service, so we did not go ahead. Please start again from the screen you were using.', 'Дахин нэвтрэх энэ хүсэлт бүртгэлтэй SYNK үйлчилгээнээс ирсэн эсэхийг шалгаж чадаагүй тул гүйцэтгэсэнгүй. Ашиглаж байсан дэлгэцээсээ дахин эхлүүлнэ үү.'],
  ['이 브라우저에서 로그아웃하지 못해 다시 로그인을 시작하지 못했어요. {name}로 돌아가 {button} 한 번 더 눌러 주세요.', 'We could not sign you out of this browser, so we could not start signing you in again. Go back to {name} and press “{button}” once more.', 'Энэ хөтөч дээр бүртгэлээс гаргаж чадаагүй тул дахин нэвтрэх үйлдэл эхэлсэнгүй. {name} апп руу буцаад «{button}» товчийг дахин нэг удаа дарна уу.'],
  ['SYNK ID로 로그인', 'Sign in with SYNK ID', 'SYNK ID-гаар нэвтрэх'], ['SYNK ID로 다시 로그인', 'Sign in again with SYNK ID', 'SYNK ID-гаар дахин нэвтрэх'], ['SYNK ID로 이어서 하기', 'Continue with SYNK ID', 'SYNK ID-гаар үргэлжлүүлэх'],

  // ── 로그인과 가입이 안 될 때
  ['이메일 또는 비밀번호가 맞지 않아요. 다시 입력해 주세요. Google로 가입했다면 「Google로 로그인」을 눌러 주세요.', 'The email or password is not correct. Please try again. If you signed up with Google, press “Sign in with Google”.', 'Имэйл эсвэл нууц үг буруу байна. Дахин оруулна уу. Google-ээр бүртгүүлсэн бол «Google-ээр нэвтрэх» товчийг дарна уу.'],
  ['이메일 확인이 아직 끝나지 않았어요. 받은 메일의 확인 버튼을 누른 뒤 다시 로그인해 주세요. 메일이 없으면 아래 「확인 메일 다시 받기」를 눌러 주세요.', 'Your email address is not confirmed yet. Press the confirm button in the email we sent you, then sign in again. If you did not get the email, press “Resend confirmation email” below.', 'Имэйл хаяг тань хараахан баталгаажаагүй байна. Ирсэн имэйл дэх баталгаажуулах товчийг дараад дахин нэвтэрнэ үү. Имэйл ирээгүй бол доорх «Баталгаажуулах имэйл дахин авах» товчийг дарна уу.'],
  ['비밀번호가 너무 단순해요. 8자 이상으로 영문·숫자·기호를 섞어 주세요.', 'That password is too simple. Use at least 8 characters and mix letters, numbers and symbols.', 'Нууц үг хэт энгийн байна. 8-аас доошгүй тэмдэгт ашиглаж, латин үсэг, тоо, тусгай тэмдэгт хольж бичнэ үү.'],
  ['현재 비밀번호와 다른 새 비밀번호를 입력해 주세요.', 'Enter a new password that is different from your current one.', 'Одоогийн нууц үгээс өөр шинэ нууц үг оруулна уу.'],
  ['이메일 주소 형식이 맞지 않아요. 다시 입력해 주세요.', 'That email address is not in the right format. Please check it and enter it again.', 'Имэйл хаягийн формат буруу байна. Дахин оруулна уу.'],
  ['이미 가입한 이메일이에요. 아래 「로그인하기」로 돌아가 로그인해 주세요. 비밀번호가 생각나지 않으면 그 화면의 「비밀번호를 잊었어요」를 눌러 주세요.', 'You have already signed up with this email. Press “Sign in” below to go back and sign in. If you do not remember your password, press “Forgot password?” on that screen.', 'Энэ имэйлээр аль хэдийн бүртгүүлсэн байна. Доорх «Нэвтрэх» рүү буцаж нэвтэрнэ үү. Нууц үгээ санахгүй байвал тэр дэлгэц дээрх «Нууц үгээ мартсан» товчийг дарна уу.'],
  ['지금은 새 가입을 받지 않아요. 잠시 뒤 다시 시도해 주세요.', 'We are not accepting new sign-ups right now. Please try again in a moment.', 'Одоогоор шинэ бүртгэл авахгүй байна. Түр хүлээгээд дахин оролдоно уу.'],
  ['만 14세 이상만 가입할 수 있어요. 확인란을 선택해 주세요.', 'You must be 14 or older to sign up. Check the box to confirm that you are.', 'Зөвхөн бүтэн 14 нас хүрсэн хүн бүртгүүлэх боломжтой. Сонголтын нүдийг чагтална уу.'],
  ['새 비밀번호는 {n}자 이상으로 정해 주세요.', 'Make your new password at least {n} characters long.', 'Шинэ нууц үг дор хаяж {n} тэмдэгттэй байх ёстой.'], ['새 비밀번호가 너무 길어요. 영문 기준 72자 안으로 줄여 주세요.', 'Your new password is too long. Shorten it to 72 characters or fewer, counted as English letters.', 'Шинэ нууц үг хэт урт байна. Латин үсгээр тооцоход 72 тэмдэгтээс хэтрэхгүй болгож богиносгоно уу.'],
  ['새 비밀번호 두 칸이 서로 달라요. 다시 입력해 주세요.', 'The two new passwords do not match. Please enter them again.', 'Шинэ нууц үгийн хоёр талбар хоорондоо таарахгүй байна. Дахин оруулна уу.'],
  ['비밀번호 재설정 링크를 먼저 열어 주세요. 새 링크가 필요하면 가입한 이메일로 요청해 주세요.', 'Open the password reset link first. If you need a new link, request one using the email you signed up with.', 'Эхлээд нууц үг сэргээх холбоосыг нээнэ үү. Шинэ холбоос хэрэгтэй бол бүртгүүлсэн имэйлээрээ хүсэлт гаргана уу.'],
  ['이 재설정 링크는 만료됐거나 이 브라우저에서 열 수 없어요. 아래에서 재설정 메일을 다시 요청해 주세요.', 'This reset link has expired or cannot be opened in this browser. Please request a new reset email below.', 'Энэ сэргээх холбоосны хугацаа дууссан эсвэл энэ хөтөч дээр нээх боломжгүй байна. Сэргээх имэйлийг доорх хэсгээс дахин хүснэ үү.'],
  ['이 재설정 링크는 만료됐거나 다른 브라우저에서 요청한 링크예요. 아래 「로그인과 보안」에서 재설정 메일을 다시 받아 주세요.', 'This reset link has expired or was requested in another browser. Request a new reset email in the sign-in and security section below.', 'Энэ сэргээх холбоосны хугацаа дууссан эсвэл үүнийг өөр хөтчөөс хүссэн байна. Доорх нэвтрэлт, аюулгүй байдлын хэсгээс сэргээх имэйлийг дахин авна уу.'],
  ['Google 로그인을 마치지 못했어요. 취소했다면 원할 때 「Google로 로그인」을 다시 눌러 주세요.', 'Google sign-in was not completed. If you canceled it, press “Sign in with Google” again whenever you are ready.', 'Google-ээр нэвтрэх үйлдлийг дуусгаж чадсангүй. Цуцалсан бол хүссэн үедээ «Google-ээр нэвтрэх» товчийг дахин дарна уу.'],
  ['확인 링크가 만료됐거나 이 브라우저에서 열 수 없어요. 가입을 시작한 브라우저에서 메일을 열어 주세요. 이메일 확인을 이미 마쳤다면 이메일과 비밀번호로 로그인해 주세요.', 'The confirmation link has expired or cannot be opened in this browser. Open the email link in the browser where you started signing up. If your email is already confirmed, sign in with your email and password.', 'Баталгаажуулах холбоосны хугацаа дууссан эсвэл энэ хөтөч дээр нээх боломжгүй байна. Бүртгүүлж эхэлсэн хөтөч дээрээ имэйлээ нээнэ үү. Имэйлээ аль хэдийн баталгаажуулсан бол имэйл, нууц үгээрээ нэвтэрнэ үү.'],
  ['확인 링크가 만료되었거나 이 브라우저에서 처리할 수 없어요. 현재 로그인된 계정을 확인해 주세요. 다른 계정으로 로그인하려면 아래에서 먼저 로그아웃해 주세요.', 'The confirmation link has expired or cannot be used in this browser. Please check which account you are signed in to now. To sign in to another account, sign out below first.', 'Баталгаажуулах холбоосны хугацаа дууссан эсвэл энэ хөтөч дээр ашиглах боломжгүй байна. Одоо нэвтэрсэн бүртгэлээ шалгана уу. Өөр бүртгэлээр нэвтрэх бол эхлээд доорх товчоор бүртгэлээсээ гарна уу.'],
  ['이 Google 계정은 이미 이 SYNK 계정에 연결돼 있어요. 다른 주소의 Google을 더하려면 Google 계정을 고를 때 그 주소를 골라 주세요.', 'This Google account is already linked to this SYNK account. To add a Google account with a different address, choose that address when Google asks which account to use.', 'Энэ Google хаяг энэ SYNK бүртгэлтэй аль хэдийн холбогдсон байна. Өөр Google хаяг нэмэх бол Google бүртгэл сонгох хэсгээс нэмэх хаягаа сонгоно уу.'],
  ['이 Google 계정은 다른 SYNK 계정이나 끝내지 않은 가입에 묶여 있어요. 끝내지 않은 가입이면 로그아웃하고 그 Google로 로그인해 「기존 SYNK ID로 로그인」을 누른 뒤, 여기서 다시 더해 주세요. 아니면 hello@synk.im으로 문의해 주세요.',
    'This Google account is linked to another SYNK account or to an unfinished sign-up. If you did not finish signing up with it, sign out, sign in with that Google account and press “Sign in with my existing SYNK ID”, then come back here and add it again. Otherwise, please contact hello@synk.im.',
    'Энэ Google хаяг өөр SYNK бүртгэлтэй эсвэл дуусаагүй бүртгэлтэй холбогдсон байна. Дуусаагүй бүртгэл бол бүртгэлээсээ гараад, тэр Google хаягаараа нэвтэрч «Өмнөх SYNK ID-гаар нэвтрэх» товчийг дарсны дараа эндээс дахин нэмнэ үү. Үгүй бол hello@synk.im хаягаар бидэнтэй холбогдоно уу.'],
  ['인터넷 연결이 불안정해 응답을 못 받았어요. 연결되면 다시 시도해 주세요.', 'Your internet connection is unstable, so we did not get a response. Please try again once you are online.', 'Интернэт холболт тогтворгүй байгаа тул хариу авч чадсангүй. Холбогдсоны дараа дахин оролдоно уу.'],
  ['계정 서버가 잠시 응답하지 않아요.', 'The account server is not responding right now.', 'Бүртгэлийн сервер түр хариу өгөхгүй байна.'], ['잠시 뒤 다시 시도해 주세요.', 'Please try again in a moment.', 'Түр хүлээгээд дахин оролдоно уу.'], ['잠시 뒤 다시 눌러 주세요.', 'Please press the button again in a moment.', 'Түр хүлээгээд дахин дарна уу.'],
  ['요청을 마치지 못했어요. 입력 내용을 확인하고 다시 시도해 주세요.', 'We could not complete your request. Check what you entered and try again.', 'Хүсэлтийг гүйцэтгэж чадсангүй. Оруулсан мэдээллээ шалгаад дахин оролдоно уу.'],
  ['요청을 마치지 못했어요. 입력한 내용을 다시 보고 시도해 주세요.', 'We could not complete your request. Look over what you entered and try again.', 'Хүсэлтийг гүйцэтгэж чадсангүй. Оруулсан мэдээллээ шалгаад дахин оролдоно уу.'],

  // ── 너무 자주 눌렀을 때
  ['{action} 요청이 잠시 제한됐어요.', 'We have temporarily limited {action} requests.', '{action} хүсэлтийг түр хязгаарласан байна.'], ['버튼의 남은 시간이 지나면 다시 눌러 주세요.', 'Press the button again when the timer on it runs out.', 'Товч дээрх хугацаа дуусмагц дахин дарна уу.'], ['자동으로 다시 보내지 않아요.', 'It will not be sent again automatically.', 'Автоматаар дахин илгээхгүй.'],
  ['대기 시간이 지났어요. 입력 내용을 확인한 뒤 버튼을 눌러 다시 요청해 주세요.', 'The wait is over. Check what you entered, then press the button to send your request again.', 'Хүлээх хугацаа дууслаа. Оруулсан мэдээллээ шалгаад, товчийг дарж дахин хүсэлт илгээнэ үү.'],
  ['서버가 대기 시간을 알려 주지 않았어요. 잠시 후 직접 다시 시도해 주세요.', 'The server did not say how long to wait. Please wait a little while, then try again.', 'Хэр удаан хүлээх ёстойг сервер мэдэгдсэнгүй. Хэсэг хугацааны дараа өөрөө дахин оролдоно уу.'],

  // ── 보내고 나서, 메일과 링크
  ['요청을 보내고 있어요. 잠시만 기다려 주세요.', 'Sending your request. Please wait a moment.', 'Хүсэлтийг илгээж байна. Түр хүлээнэ үү.'], ['잠시 기다려 주세요. 계속 같으면 페이지를 새로고침해 주세요.', 'Please wait a moment. If nothing changes, refresh the page.', 'Түр хүлээнэ үү. Өөрчлөлт гарахгүй бол хуудсыг шинэчилнэ үү.'],
  ['가입 확인 메일을 요청했어요.', 'Sign-up confirmation email requested.', 'Бүртгэл баталгаажуулах имэйл илгээх хүсэлт гаргалаа.'], ['비밀번호 재설정 메일을 요청했어요.', 'Password reset email requested.', 'Нууц үг сэргээх имэйл илгээх хүсэлт гаргалаа.'],
  ['메일함에서 메일을 열고 안에 있는 단추를 눌러 주세요. 안 보이면 스팸함도 보고, 그래도 없으면 아래 단추로 다시 보내 주세요.', 'Open the email in your inbox and press the button inside. If you do not see it, check your spam folder too. If it is still not there, press the button below to send it again.', 'Ирсэн имэйлээ нээгээд доторх товчийг дарна уу. Харагдахгүй бол спам хавтсаа шалгана уу. Тэнд ч байхгүй бол доорх товчоор дахин илгээнэ үү.'],
  ['확인 메일을 받을 이메일을 넣어 주세요.', 'Enter the email address where you want to receive the confirmation email.', 'Баталгаажуулах имэйл хүлээн авах хаягаа оруулна уу.'], ['확인 메일을 다시 요청하고 있어요…', 'Requesting another confirmation email…', 'Баталгаажуулах имэйлийг дахин илгээх хүсэлт гаргаж байна…'],
  ['확인 메일을 다시 요청했어요. 메일함에서 메일을 열고 안의 단추를 눌러 주세요. 안 보이면 스팸함도 봐 주세요.', 'New confirmation email requested. Open it in your inbox and press the button inside. If you do not see it, check your spam folder too.', 'Баталгаажуулах имэйлийг дахин илгээх хүсэлт гаргалаа. Ирсэн имэйлээ нээгээд доторх товчийг дарна уу. Харагдахгүй бол спам хавтсаа ч шалгана уу.'],
  ['이 재설정 링크는 이미 썼거나 만료됐어요.', 'This reset link has already been used or has expired.', 'Энэ сэргээх холбоосыг аль хэдийн ашигласан эсвэл хугацаа нь дууссан байна.'], ['가입한 이메일을 넣으면 새 링크를 보내 드려요.', 'Enter the email you signed up with and we will send a new link.', 'Бүртгүүлсэн имэйлээ оруулбал шинэ холбоос илгээнэ.'],
  ['이 브라우저에는 {email} 계정이 로그인돼 있어요 — 이 계정이면 아래 「로그인과 보안」에서 재설정 메일을 다시 받고, 다른 계정이면 로그아웃한 뒤 「비밀번호를 잊었어요」로 새 메일을 받아 주세요.',
    'This browser is signed in as {email}. If this is the right account, request a new reset email in the sign-in and security section below. For a different account, sign out and use “Forgot password?” to request a new email.',
    'Энэ хөтөч дээр {email} бүртгэлээр нэвтэрсэн байна. Энэ бүртгэл мөн бол доорх нэвтрэлт, аюулгүй байдлын хэсгээс сэргээх имэйлийг дахин авна уу. Өөр бүртгэл бол бүртгэлээсээ гараад «Нууц үгээ мартсан» товчоор шинэ имэйл авна уу.'],
  ['이 브라우저는 {email} 계정에 로그인돼 있어요. 이 계정이면 아래 「로그인과 보안」에서 비밀번호를 바꾸거나 재설정 메일을 받고, 다른 계정이면 로그아웃한 뒤 「비밀번호를 잊었어요」로 메일을 받아 주세요.',
    'This browser is signed in as {email}. If this is the right account, change your password or request a reset email in the sign-in and security section below. For a different account, sign out and use “Forgot password?” to request the email.',
    'Энэ хөтөч дээр {email} бүртгэлээр нэвтэрсэн байна. Энэ бүртгэл мөн бол доорх нэвтрэлт, аюулгүй байдлын хэсэгт нууц үгээ солино уу, эсвэл сэргээх имэйл авна уу. Өөр бүртгэл бол бүртгэлээсээ гараад «Нууц үгээ мартсан» товчоор имэйл авна уу.'],
  ['새 비밀번호를 저장했어요. 다른 기기와 앱(PC 앱·SYNK LEVEL 포함)에서는 새 비밀번호로 다시 로그인해 주세요.', 'Your new password is saved. On other devices and apps (including the PC app and SYNK LEVEL), sign in again with the new password.', 'Шинэ нууц үгийг хадгаллаа. Бусад төхөөрөмж, апп дээр (компьютерийн апп, SYNK LEVEL ч мөн адил) шинэ нууц үгээрээ дахин нэвтэрнэ үү.'],
  ['이 이메일 변경 확인 링크는 이미 썼거나 만료됐어요. 이 링크를 이미 눌렀다면 다른 주소로 간 메일의 「변경 확인하기」를 눌러 주세요.', 'This email-change link has already been used or has expired. If you have already used it, press the confirm button in the email sent to the other address.', 'Имэйл солихыг баталгаажуулах энэ холбоосыг аль хэдийн ашигласан эсвэл хугацаа нь дууссан байна. Энэ холбоосыг аль хэдийн дарсан бол нөгөө хаяг руу илгээсэн имэйл дэх баталгаажуулах товчийг дарна уу.'],
  ['처음부터 다시 하려면 — 이 브라우저에는 {email} 계정이 로그인돼 있어요. 이 계정의 변경이면 아래 「로그인과 보안」에서 새 이메일을 다시 넣고, 다른 계정이면 로그아웃한 뒤 그 계정으로 로그인해 주세요.',
    'This browser is signed in as {email}. To start over with this account, enter the new email again in the sign-in and security section below. For a different account, sign out and sign in to that account.',
    'Эхнээс нь дахин хийх бол: энэ хөтөч дээр {email} бүртгэлээр нэвтэрсэн байна. Энэ бүртгэлийн имэйлийг солих бол доорх нэвтрэлт, аюулгүй байдлын хэсэгт шинэ имэйлээ дахин оруулна уу. Өөр бүртгэл бол бүртгэлээсээ гараад тэр бүртгэлээрээ нэвтэрнэ үү.'],
  ['처음부터 다시 하려면 로그인한 뒤 「로그인과 보안」에서 새 이메일을 다시 넣어 주세요.', 'To start over, sign in and enter the new email again in the sign-in and security section.', 'Эхнээс нь дахин хийх бол нэвтэрсний дараа нэвтрэлт, аюулгүй байдлын хэсэгт шинэ имэйлээ дахин оруулна уу.'],
  ['한 주소의 확인이 끝났어요.', 'One address is confirmed.', 'Нэг хаяг баталгаажлаа.'], ['이 주소를 확인했어요.', 'This address is confirmed.', 'Энэ хаяг баталгаажлаа.'],
  ['다른 주소로 간 메일의 「변경 확인하기」도 눌러 주세요. 둘 다 누르면 로그인 이메일이 바뀌어요.', 'Please also press the confirm button in the email sent to the other address. Once both are pressed, your sign-in email will change.', 'Нөгөө хаяг руу илгээсэн имэйл дэх баталгаажуулах товчийг мөн дарна уу. Хоёуланг нь дарвал нэвтрэх имэйл тань солигдоно.'],
  ['이메일 변경을 마쳤어요. 앞으로는 {email} 주소로 로그인해요.', 'Your email has been changed. From now on, sign in with {email}.', 'Имэйл солигдлоо. Цаашид {email} хаягаар нэвтэрнэ үү.'], ['이 브라우저에 로그인돼 있던 {email} 계정 대신 이 계정으로 로그인했어요.', 'This browser was signed in as {email}. It is now signed in to this account instead.', 'Энэ хөтөч дээр нэвтэрсэн байсан {email} бүртгэлийн оронд энэ бүртгэлээр нэвтэрлээ.'],
  ['이메일 변경 확인을 마쳤어요. 아래 「로그인과 보안」에서 지금 로그인 이메일을 확인해 주세요.', 'The email change is confirmed. Check your current sign-in email in the sign-in and security section below.', 'Имэйл солих баталгаажуулалт дууслаа. Доорх нэвтрэлт, аюулгүй байдлын хэсгээс одоогийн нэвтрэх имэйлээ шалгана уу.'],
  ['이메일 변경 확인 링크를 이 브라우저에서 마무리하지 못했어요. 두 메일의 단추를 모두 눌렀다면 변경은 이미 끝났을 수 있어요. 로그인해서 「로그인과 보안」의 이메일을 확인해 주세요.', 'We could not finish confirming the email change in this browser. If you pressed the button in both emails, the change may already be complete. Sign in and check your sign-in email in the sign-in and security section.', 'Имэйл солих баталгаажуулалтыг энэ хөтөч дээр дуусгаж чадсангүй. Хоёр имэйл дэх товчийг хоёуланг нь дарсан бол имэйл аль хэдийн солигдсон байж магадгүй. Нэвтэрсний дараа нэвтрэлт, аюулгүй байдлын хэсгээс имэйлээ шалгана уу.'],

  // ── 로그인한 뒤와 로그아웃한 뒤에 계정 화면 맨 위에 뜨는 알림
  ['로그인 정보를 확인하고 내 계정을 불러오고 있어요…', 'Checking your sign-in information and loading your account…', 'Нэвтрэлтийг шалгаж, бүртгэлийг тань ачаалж байна…'], ['로그인됐어요. 아래에서 내 계정을 보고 바꿀 수 있어요.', 'You are signed in. You can view and manage your account below.', 'Нэвтэрлээ. Доороос бүртгэлээ харж, өөрчилж болно.'],
  ['로그인 상태를 확인하지 못했어요.', 'We could not check whether you are signed in.', 'Нэвтэрсэн эсэхийг шалгаж чадсангүй.'], ['다시 로그인해 주세요.', 'Please sign in again.', 'Дахин нэвтэрнэ үү.'],
  ['Google 계정을 더했어요. 이제 그 Google로도 로그인할 수 있어요.', 'Your Google account has been added. You can now sign in with it too.', 'Google хаягийг тань нэмлээ. Одоо энэ Google хаягаараа ч нэвтэрч болно.'],
  ['이 기기에서 로그인하지 않아도 돼요.', 'You do not need to sign in on this device.', 'Энэ төхөөрөмж дээр нэвтрэх шаардлагагүй.'], ['현재 로그인된 SYNK 계정은 유지했어요.', 'You are still signed in to your current SYNK account.', 'Одоо нэвтэрсэн байгаа SYNK бүртгэл хэвээрээ байна.'], ['현재 로그인된 계정은 유지했어요.', 'You are still signed in to your current account.', 'Одоо нэвтэрсэн байгаа бүртгэл хэвээрээ байна.'],
  ['현재 계정 화면을 닫았어요. 브라우저 로그인 저장과 서버의 연결 종료를 확인하고 있어요…', 'The account screen is closed. Checking that your saved sign-in information is cleared from this browser and the server connection has ended…', 'Бүртгэлийн хуудсыг хаалаа. Хөтөч дээр хадгалсан нэвтрэх мэдээлэл арилсан, серверийн холболт салсан эсэхийг шалгаж байна…'],
  ['현재 화면은 닫았지만 브라우저의 로그인 종료가 아직 끝나지 않았어요. 이 창을 닫았다가 다시 열어 로그아웃됐는지 봐 주세요.', 'This screen is closed, but your sign-out from the browser is not finished yet. Close this window, open it again and check whether you are signed out.', 'Энэ дэлгэцийг хаасан ч хөтөч дээр бүртгэлээс гарч дуусаагүй байна. Энэ цонхыг хаагаад дахин нээж, бүртгэлээсээ гарсан эсэхээ шалгана уу.'],
  ['현재 화면은 닫았지만 브라우저의 로그인 저장이 지워졌는지 확인하지 못했어요. 창을 닫고 연결 후 다시 확인해 주세요.', 'This screen is closed, but we could not confirm that your saved sign-in information was cleared from the browser. Close the window and check again once you are online.', 'Энэ дэлгэцийг хаасан ч хөтөч дээр хадгалсан нэвтрэх мэдээлэл арилсан эсэхийг шалгаж чадсангүй. Цонхыг хаагаад, интернэтэд холбогдсоны дараа дахин шалгана уу.'],
  ['이 브라우저에서 로그아웃했어요.', 'You are signed out of this browser.', 'Энэ хөтөч дээр бүртгэлээсээ гарлаа.'], ['서버의 로그인 종료는 연결 후 다시 확인해 주세요.', 'Once you are online, check again that your sign-in on the server has ended.', 'Сервер дээрх нэвтрэлт дууссан эсэхийг интернэтэд холбогдсоны дараа дахин шалгана уу.'],
  ['모든 제품에 로그인 종료를 요청하고 이 브라우저에서 로그아웃했어요.', 'We asked all SYNK products to sign you out, and you are now signed out of this browser.', 'Бүх бүтээгдэхүүнд нэвтрэлтийг дуусгах хүсэлт илгээж, энэ хөтөч дээр бүртгэлээс гарлаа.'],
  ['이 기기에 남은 지난번 로그인 기록을 지웠어요.', 'The record of your last sign-in on this device has been removed.', 'Энэ төхөөрөмж дээр үлдсэн өмнөх нэвтрэлтийн мэдээллийг арилгалаа.'],

  // ── 설정이 없거나 준비가 덜 됐을 때
  ['지금은 로그인할 수 없어요', 'You cannot sign in right now', 'Одоогоор нэвтрэх боломжгүй'], ['지금은 로그인할 수 없어요.', 'You cannot sign in right now.', 'Одоогоор нэвтрэх боломжгүй.'], ['이 화면에 계정 서비스 설정이 아직 없어요.', 'The account service is not set up for this screen yet.', 'Энэ дэлгэцэд бүртгэлийн үйлчилгээг хараахан тохируулаагүй байна.'],
  ['기본 학습은 로그인 없이 할 수 있어요.', 'You can use the basic lessons without signing in.', 'Суурь хичээлийг нэвтрэхгүйгээр үзэж болно.'], ['기본 학습 열기', 'Open basic lessons', 'Суурь хичээл нээх'],
  ['이 화면에서는 아직 로그인할 수 없어요', 'You cannot sign in on this screen yet', 'Энэ дэлгэцээс хараахан нэвтрэх боломжгүй'], ['로그인 설정이 아직 연결되지 않았어요.', 'Sign-in is not set up yet.', 'Нэвтрэх тохиргоо хараахан хийгдээгүй байна.'], ['이 화면의 로그인 설정이 아직 없어요.', 'Sign-in is not set up for this screen yet.', 'Энэ дэлгэцийн нэвтрэх тохиргоо одоогоор байхгүй байна.'],

  // ── 돌아오는 화면(client.html)
  ['로그인 취소', 'Cancel sign-in', 'Нэвтрэхээ болих'], ['연결 다시 확인', 'Check connection again', 'Холболтыг дахин шалгах'], ['로그인 상태를 확인하고 있어요…', 'Checking your sign-in…', 'Нэвтэрсэн эсэхийг шалгаж байна…'],
  ['SYNK 한국어 공부', 'SYNK Korean lessons', 'SYNK солонгос хэлний хичээл'],
  ['로그인하면 게임 진도와 코인을 다른 기기에서도 이어 써요.', 'Sign in, and your game progress and coins will carry over to your other devices.', 'Нэвтэрвэл тоглоомын явц, зоосоо өөр төхөөрөмж дээр ч үргэлжлүүлэн ашиглана.'], ['로그인하면 내 소속과 이용 권한, 로그인한 기기를 볼 수 있어요.', 'Sign in to see your membership, access and signed-in devices.', 'Нэвтэрвэл харьяалал, ашиглах эрх, нэвтэрсэн төхөөрөмжөө харж болно.'],
  ['로그인을 마치면 쓰던 한국어 공부 화면으로 돌아가요.', 'When you finish signing in, you will go back to the Korean learning screen you were using.', 'Нэвтэрч дуусмагц үзэж байсан солонгос хэлний хичээлийнхээ дэлгэц рүү буцна.'], ['로그인을 마치면 SYNK HANGUL 365로 돌아가요.', 'When you finish signing in, you will go back to SYNK HANGUL 365.', 'Нэвтэрч дуусмагц SYNK HANGUL 365 руу буцна.'], ['로그인을 마치면 SYNK LEVEL로 돌아가요.', 'When you finish signing in, you will go back to SYNK LEVEL.', 'Нэвтэрч дуусмагц SYNK LEVEL рүү буцна.'],
  ['한국어 공부로 돌아가려면 SYNK ID를 다시 연결해 주세요.', 'To go back to learning Korean, connect your SYNK ID again.', 'Солонгос хэлний хичээл рүүгээ буцах бол SYNK ID-гаа дахин холбоно уу.'], ['SYNK HANGUL 365로 돌아가려면 SYNK ID로 다시 로그인해 주세요.', 'To go back to SYNK HANGUL 365, sign in with SYNK ID again.', 'SYNK HANGUL 365 руу буцах бол SYNK ID-гаар дахин нэвтэрнэ үү.'], ['SYNK LEVEL로 돌아가려면 SYNK ID로 다시 로그인해 주세요.', 'To go back to SYNK LEVEL, sign in with SYNK ID again.', 'SYNK LEVEL рүү буцах бол SYNK ID-гаар дахин нэвтэрнэ үү.'],
  ['SYNK ID로 로그인하면 이 화면으로 돌아와요.', 'After you sign in with SYNK ID, you will come back to this screen.', 'SYNK ID-гаар нэвтэрвэл энэ дэлгэц рүү буцаж ирнэ.'], ['SYNK ID 로그인 화면으로 이동하고 있어요…', 'Taking you to SYNK ID sign-in…', 'SYNK ID-гийн нэвтрэх хуудас руу шилжиж байна…'], ['{name}에 로그인했어요.', 'You are signed in to {name}.', '{name} үйлчилгээнд нэвтэрлээ.'],
  ['SYNK LEVEL에서 로그아웃했어요. 다시 쓰려면 SYNK ID로 로그인해 주세요.', 'You are signed out of SYNK LEVEL. To use it again, sign in with SYNK ID.', 'SYNK LEVEL дээр бүртгэлээсээ гарлаа. Дахин ашиглах бол SYNK ID-гаар нэвтэрнэ үү.'],
  ['SYNK Workspace는 Workspace 로그인 화면에서 들어가 주세요.', 'Please open SYNK Workspace from the Workspace sign-in screen.', 'SYNK Workspace рүү Workspace-ийн нэвтрэх хуудаснаас орно уу.'], ['등록된 SYNK 제품 주소를 확인해 주세요.', 'Please check the web address of the registered SYNK product.', 'Бүртгэлтэй SYNK бүтээгдэхүүний хаягийг шалгана уу.'],
  ['계정 연결을 확인하지 못했어요.', 'We could not check your account connection.', 'Бүртгэлийн холболтыг шалгаж чадсангүй.'], ['「연결 다시 확인」을 눌러 주세요.', 'Press “Check connection again”.', '«Холболтыг дахин шалгах» товчийг дарна уу.'], ['로그인 정보는 유지했으니 「연결 다시 확인」을 눌러 주세요.', 'You are still signed in, so press “Check connection again”.', 'Нэвтрэх мэдээлэл тань хэвээр байгаа тул «Холболтыг дахин шалгах» товчийг дарна уу.'],
  ['인터넷 연결이 불안정해 로그인 설정을 못 불러왔어요. 연결되면 「연결 다시 확인」을 눌러 주세요.', 'Your internet connection is unstable, so the sign-in settings did not load. Once you are online, press “Check connection again”.', 'Интернэт холболт тогтворгүй байгаа тул нэвтрэх тохиргоог ачаалж чадсангүй. Холбогдсоны дараа «Холболтыг дахин шалгах» товчийг дарна уу.'],
  ['브라우저가 저장 공간을 막아 로그인 정보를 못 읽었어요. 사이트 데이터 저장을 허용한 뒤 다시 열어 주세요.', 'Your browser is blocking storage, so we could not read your sign-in information. Allow this site to save data, then open this page again.', 'Хөтөч өгөгдөл хадгалахыг хориглосон тул нэвтрэх мэдээллийг уншиж чадсангүй. Сайтын өгөгдөл хадгалахыг зөвшөөрөөд дахин нээнэ үү.'],
  ['이 기기에서 로그아웃했어요. 서버의 연결 종료를 확인하고 있어요…', 'You are signed out on this device. Checking that the server connection has ended…', 'Энэ төхөөрөмж дээр бүртгэлээсээ гарлаа. Серверийн холболт салсан эсэхийг шалгаж байна…'],
  ['현재 화면의 로그인은 종료했지만 브라우저 저장을 지우지 못했어요. 이 창을 닫아 주세요.', 'You are signed out on this screen, but we could not clear the data saved in your browser. Please close this window.', 'Энэ дэлгэц дээр бүртгэлээс гарсан ч хөтөч дээр хадгалсан мэдээллийг арилгаж чадсангүй. Энэ цонхыг хаана уу.'],
  ['현재 화면의 연결은 종료했지만 브라우저 저장을 지우지 못했어요. 이 창을 닫아 주세요.', 'This screen is disconnected, but we could not clear the data saved in your browser. Please close this window.', 'Энэ дэлгэцийн холболтыг салгасан ч хөтөч дээр хадгалсан мэдээллийг арилгаж чадсангүй. Энэ цонхыг хаана уу.'],

  // ── 돌아오는 화면이 SYNK PC 앱의 창에서 열렸을 때
  ['이 앱의 로그인 상태', 'Sign-in status for this app', 'Энэ аппын нэвтрэлтийн төлөв'], ['로그인 확인 중…', 'Checking your sign-in…', 'Нэвтрэлтийг шалгаж байна…'],
  ['이 앱에는 SYNK ID 로그인 설정이 아직 없어요.', 'SYNK ID sign-in is not set up for this app yet.', 'Энэ аппад SYNK ID-гаар нэвтрэх тохиргоо одоогоор байхгүй байна.'], ['저장된 로그인을 확인하고 있어요.', 'Checking your saved sign-in information.', 'Хадгалсан нэвтрэх мэдээллийг шалгаж байна.'],
  ['브라우저에서 SYNK ID 로그인을 마치면 이 앱으로 연결돼요.', 'Once you finish signing in with SYNK ID in your browser, this app will be connected.', 'Хөтөч дээр SYNK ID-гаар нэвтэрч дуусмагц энэ апптай холбогдоно.'], ['SYNK ID로 로그인했어요. 계정 정보를 불러오고 있어요.', 'You are signed in with SYNK ID. Loading your account information.', 'SYNK ID-гаар нэвтэрлээ. Бүртгэлийн мэдээллийг ачаалж байна.'],
  ['SYNK ID로 로그인하면 휴대폰과 PC에서 같은 계정을 써요.', 'Sign in with SYNK ID to use the same account on your phone and PC.', 'SYNK ID-гаар нэвтэрвэл утас, компьютер дээрээ нэг бүртгэл ашиглана.'], ['휴대폰과 PC에서 같은 SYNK ID로 이어 써요.', 'Use the same SYNK ID on your phone and PC.', 'Утас, компьютер дээрээ нэг SYNK ID-гаар үргэлжлүүлэн ашиглана.'],
  ['로그인을 확인하지 못했어요.', 'We could not confirm your sign-in.', 'Нэвтрэлтийг шалгаж чадсангүй.'], ['이 앱에 맞는 계정 화면으로 이동해 주세요.', 'Please go to the account screen for this app.', 'Энэ аппад тохирох бүртгэлийн хуудас руу орно уу.'],
  ['현재 계정 화면을 닫았어요. 기기 로그인 저장과 서버의 연결 종료를 확인하고 있어요…', 'The account screen is closed. Checking that your saved sign-in information is cleared from this device and the server connection has ended…', 'Бүртгэлийн хуудсыг хаалаа. Төхөөрөмж дээр хадгалсан нэвтрэх мэдээлэл арилсан, серверийн холболт салсан эсэхийг шалгаж байна…'],
  ['이 앱에서 로그아웃했어요.', 'You are signed out of this app.', 'Энэ апп дээр бүртгэлээсээ гарлаа.'], ['모든 제품에 로그인 종료를 요청하고 이 앱에서 로그아웃했어요.', 'We asked all SYNK products to sign you out, and you are now signed out of this app.', 'Бүх бүтээгдэхүүнд нэвтрэлтийг дуусгах хүсэлт илгээж, энэ апп дээр бүртгэлээс гарлаа.'],
  ['기기 로그인 저장을 지우지 못했어요. 다시 로그아웃해 주세요.', 'We could not clear the sign-in information saved on this device. Please sign out again.', 'Төхөөрөмж дээр хадгалсан нэвтрэх мэдээллийг арилгаж чадсангүй. Бүртгэлээсээ дахин гарна уу.'],
  ['화면은 닫았지만 이 기기의 로그아웃을 확인하지 못했어요. 이 창을 닫았다가 다시 열어 로그아웃됐는지 봐 주세요.', 'The screen is closed, but we could not confirm that you are signed out on this device. Close this window, open it again and check whether you are signed out.', 'Дэлгэцийг хаасан ч энэ төхөөрөмж дээр бүртгэлээс гарсан эсэхийг шалгаж чадсангүй. Энэ цонхыг хаагаад дахин нээж, бүртгэлээсээ гарсан эсэхээ шалгана уу.'],

  // ── PC 앱이 로그인을 맡았을 때 창에 넘겨주는 까닭(desktop/src/auth-service.cjs의 MESSAGES, account-response-contract.cjs)
  ['로그인 설정을 찾지 못해 로그인할 수 없어요. synk.im에서 PC 앱을 다시 받아 설치해 주세요.', 'We could not find the sign-in settings, so you cannot sign in. Download the PC app again from synk.im and install it.', 'Нэвтрэх тохиргоо олдоогүй тул нэвтрэх боломжгүй байна. Компьютерийн аппыг synk.im-ээс дахин татаж суулгана уу.'],
  ['SYNK ID로 다시 로그인해 주세요.', 'Please sign in with SYNK ID again.', 'SYNK ID-гаар дахин нэвтэрнэ үү.'], ['로그인을 취소했어요.', 'You canceled sign-in.', 'Нэвтрэх үйлдлийг цуцаллаа.'],
  ['로그인 시간이 지났어요.', 'Your sign-in has timed out.', 'Нэвтрэх хугацаа дууссан байна.'], ['로그인 창과 연결하지 못했어요.', 'We could not connect to the sign-in window.', 'Нэвтрэх цонхтой холбогдож чадсангүй.'],
  ['잠시 뒤 다시 해 주세요.', 'Please try again in a moment.', 'Түр хүлээгээд дахин оролдоно уу.'], ['다시 해 주세요.', 'Please try again.', 'Дахин оролдоно уу.'],
  ['로그인 상태가 바뀌었어요.', 'Your sign-in status has changed.', 'Нэвтрэлтийн төлөв өөрчлөгдсөн байна.'],
  ['이 PC의 암호화 저장소를 쓸 수 없어 로그인을 저장하지 못했어요.', 'Encrypted storage is not available on this PC, so we could not save your sign-in information.', 'Энэ компьютерийн шифрлэсэн хадгалах санг ашиглах боломжгүй тул нэвтрэх мэдээллийг тань хадгалж чадсангүй.'],
  ['서버에 연결하지 못했어요.', 'We could not connect to the server.', 'Сервертэй холбогдож чадсангүй.'], ['요청을 처리하지 못했어요.', 'We could not process your request.', 'Хүсэлтийг боловсруулж чадсангүй.'],
  ['로그인 서버에 연결하지 못했어요.', 'We could not connect to the sign-in server.', 'Нэвтрэх сервертэй холбогдож чадсангүй.'],
  ['솔리오에서 로그인하면 이 앱도 같은 계정으로 연결돼요.', 'Sign in to Solio, and this app will connect to the same account.', 'Solio дээр нэвтэрвэл энэ апп ч ижил бүртгэлтэй холбогдоно.'],
  ['브라우저의 SYNK ID가 플랫폼 계정과 달라요. 브라우저의 SYNK ID에서 로그아웃한 뒤 플랫폼과 같은 계정으로 다시 로그인해 주세요.', 'The SYNK ID in your browser does not match your platform account. Sign out of SYNK ID in your browser, then sign in again with the same account as the platform.', 'Хөтөч дээрх SYNK ID нь платформын бүртгэлээс өөр байна. Хөтөч дээр SYNK ID-гаасаа гараад, платформ дээрхтэй ижил бүртгэлээр дахин нэвтэрнэ үү.'],
  ['요청을 완료하지 못했어요.', 'We could not complete your request.', 'Хүсэлтийг гүйцэтгэж чадсангүй.'], ['계정 요청을 완료하지 못했어요.', 'We could not complete your account request.', 'Бүртгэлтэй холбоотой хүсэлтийг гүйцэтгэж чадсангүй.'],

  // ── 로그인 왕복이 어긋났을 때
  ['로그인을 다시 시작해 주세요.', 'Please try signing in again.', 'Дахин нэвтэрнэ үү.'], ['다시 시작해 주세요.', 'Please start again.', 'Дахин эхлүүлнэ үү.'],
  ['로그인 연결이 바뀌었어요.', 'Your sign-in has changed.', 'Нэвтрэх холболт өөрчлөгдсөн байна.'], ['로그인을 마치지 못했어요.', 'We could not finish signing you in.', 'Нэвтрэлтийг дуусгаж чадсангүй.'], ['제품 연결을 취소했어요.', 'You canceled the connection to the app.', 'Апптай холбох үйлдлийг цуцаллаа.'],
  ['이 브라우저에서 시작한 로그인 요청이 아니에요.', 'This sign-in request was not started in this browser.', 'Энэ нь энэ хөтчөөс эхлүүлсэн нэвтрэх хүсэлт биш байна.'], ['로그인 요청이 만료되었거나 상태가 달라졌어요.', 'The sign-in request has expired or has changed.', 'Нэвтрэх хүсэлтийн хугацаа дууссан эсвэл төлөв нь өөрчлөгдсөн байна.'],
  ['로그인 뒤 돌아온 주소가 달라요.', 'The web address you returned to after signing in does not match.', 'Нэвтэрсний дараа өөр хаяг руу буцаж ирсэн байна.'], ['로그인 응답이 비어 있어요.', 'The sign-in response is empty.', 'Нэвтрэх хүсэлтийн хариу хоосон байна.'], ['로그인 응답을 확인하지 못했어요.', 'We could not verify the sign-in response.', 'Нэвтрэх хүсэлтийн хариуг шалгаж чадсангүй.'],
  ['인터넷 연결이 끊겨 로그인 서버에 닿지 못했어요. 연결되면 다시 시도해 주세요.', 'Your internet connection dropped, so we could not reach the sign-in server. Please try again once you are online.', 'Интернэт холболт тасарсан тул нэвтрэх сервертэй холбогдож чадсангүй. Холбогдсоны дараа дахин оролдоно уу.'], ['로그인 응답을 끝까지 받지 못했어요. 연결되면 다시 시도해 주세요.', 'We did not receive the full sign-in response. Please try again once you are online.', 'Нэвтрэх хүсэлтийн хариуг бүрэн авч чадсангүй. Холбогдсоны дараа дахин оролдоно уу.'],
  ['로그인 서버가 잠시 응답하지 않아요.', 'The sign-in server is not responding right now.', 'Нэвтрэх сервер түр хариу өгөхгүй байна.'], ['로그인 연결을 마치지 못했어요.', 'We could not complete your sign-in.', 'Нэвтрэх холболтыг дуусгаж чадсангүй.'],
  ['등록한 SYNK 제품의 도착 주소를 확인하지 못했어요.', 'We could not confirm the web address this SYNK product returns to after sign-in.', 'Бүртгэлтэй SYNK бүтээгдэхүүний буцах хаягийг шалгаж чадсангүй.'], ['등록된 SYNK 서비스의 로그인 요청인지 확인하지 못했어요.', 'We could not confirm that this sign-in request is from a registered SYNK service.', 'Энэ нэвтрэх хүсэлт бүртгэлтэй SYNK үйлчилгээнийх эсэхийг шалгаж чадсангүй.'],
  ['등록한 SYNK 서비스의 로그인 도착 주소와 달라요.', 'This web address does not match the one registered for signing in to the SYNK service.', 'Бүртгэлтэй SYNK үйлчилгээний нэвтэрсний дараах буцах хаягтай таарахгүй байна.'], ['SYNK 로그인에 필요한 기본 계정 정보만 연결할 수 있어요.', 'Only the basic account information needed for SYNK sign-in can be shared.', 'Зөвхөн SYNK-т нэвтрэхэд хэрэгтэй үндсэн бүртгэлийн мэдээллийг холбож болно.'],
  ['Google 로그인 요청이 올바르지 않아요. 다시 시도해 주세요.', 'The Google sign-in request is not valid. Please try again.', 'Google-ээр нэвтрэх хүсэлт буруу байна. Дахин оролдоно уу.'], ['Google 로그인 요청을 복원하지 못했어요.', 'We could not resume your Google sign-in.', 'Google-ээр нэвтрэх хүсэлтийг сэргээж чадсангүй.'], ['Google 로그인 요청이 만료되었거나 달라졌어요.', 'The Google sign-in request has expired or has changed.', 'Google-ээр нэвтрэх хүсэлтийн хугацаа дууссан, эсвэл хүсэлт өөрчлөгдсөн байна.'],
  ['로그인 뒤 돌아올 주소가 맞지 않아요.', 'The web address to return to after signing in is not correct.', 'Нэвтэрсний дараа буцаж ирэх хаяг буруу байна.'], ['Google 로그인 도착 주소를 확인하지 못했어요.', 'We could not confirm the web address to return to after Google sign-in.', 'Google-ээр нэвтэрсний дараа буцах хаягийг шалгаж чадсангүй.'], ['Google 계정 연결을 확인하지 못했어요.', 'We could not confirm whether your Google account is linked.', 'Google бүртгэлийн холболтыг шалгаж чадсангүй.'],
  ['Google을 연결하던 SYNK 계정이 바뀌었어요. 원래 계정에서 다시 연결해 주세요.', 'The signed-in SYNK account changed while you were linking Google. Go back to the original account and link Google again.', 'Google-тэй холбож байсан SYNK бүртгэл өөрчлөгдсөн байна. Анхны бүртгэлээсээ дахин холбоно уу.'],
  ['브라우저가 저장을 막아 Google 로그인을 시작할 수 없어요. 사이트 데이터 저장을 허용해 주세요.', 'Your browser is blocking storage, so Google sign-in cannot start. Please allow this site to save data.', 'Хөтөч өгөгдөл хадгалахыг хориглосон тул Google-ээр нэвтрэх боломжгүй байна. Сайтын өгөгдөл хадгалахыг зөвшөөрнө үү.'],
  ['먼저 로그인해 주세요.', 'Please sign in first.', 'Эхлээд нэвтэрнэ үү.'], ['기기 연결이 해제됐어요.', 'This device was disconnected.', 'Төхөөрөмжийн холболт салсан байна.'], ['로그인 정보를 새로 확인해야 해요.', 'We need to check your sign-in again.', 'Нэвтрэлтийг тань дахин шалгах шаардлагатай.'],
  ['계정 삭제를 요청한 상태라 저장할 수 없어요. 요청을 취소하면 다시 쓸 수 있어요.', 'You have asked us to delete this account, so nothing can be saved to it. Cancel the request to use it again.', 'Бүртгэлээ устгуулах хүсэлт гаргасан тул мэдээлэл хадгалах боломжгүй. Хүсэлтээ цуцалбал дахин ашиглах боломжтой.'],
  ['계정 연결 설정이 아직 준비되지 않았어요.', 'Account connection is not set up yet.', 'Бүртгэл холбох тохиргоо хараахан бэлэн болоогүй байна.'], ['연결을 확인하지 못했어요.', 'We could not check the connection.', 'Холболтыг шалгаж чадсангүй.'], ['다시 시도해 주세요.', 'Please try again.', 'Дахин оролдоно уу.'], ['계정 정보를 불러오지 못했어요.', 'We could not load your account information.', 'Бүртгэлийн мэдээллийг ачаалж чадсангүй.'],
  ['기록은 이 기기에 남겨 두고 다시 시도해요.', 'Your records stay on this device while you try again.', 'Мэдээлэл тань энэ төхөөрөмж дээр үлдэнэ. Дахин оролдоно уу.'],
  ['플랫폼에서 로그인한 SYNK ID와 이 화면의 계정이 달라요. 같은 계정으로 로그인한 뒤 다시 열어 주세요.', 'The SYNK ID signed in on the platform does not match the account on this screen. Sign in with the same account, then open this page again.', 'Платформд нэвтэрсэн SYNK ID болон энэ дэлгэцийн бүртгэл өөр байна. Ижил бүртгэлээр нэвтэрсний дараа дахин нээнэ үү.'],
  ['브라우저가 저장을 막아 플랫폼의 로그인을 이어받지 못했어요. 사이트 데이터 저장을 허용한 뒤 다시 열어 주세요.', 'Your browser is blocking storage, so your platform sign-in did not carry over. Allow this site to save data, then open this page again.', 'Хөтөч өгөгдөл хадгалахыг хориглосон тул платформ дээрх нэвтрэлтийг энд шилжүүлж чадсангүй. Сайтын өгөгдөл хадгалахыг зөвшөөрөөд дахин нээнэ үү.'],
  ['로그아웃은 했지만 자동 로그인 끄기를 저장하지 못했어요. 이 창을 닫아 주세요.', 'You are signed out, but we could not turn off automatic sign-in. Please close this window.', 'Бүртгэлээсээ гарсан ч автомат нэвтрэлтийг унтраасан тохиргоог хадгалж чадсангүй. Энэ цонхыг хаана уу.'],

  // ── 제품 이름
  ['SYNK 플랫폼', 'SYNK Platform', 'SYNK Platform'], ['SYNK 플레저', 'SYNK PLEASURE', 'SYNK PLEASURE'], ['SYNK PATH 여행', 'SYNK PATH Travel', 'SYNK PATH Travel'], ['SYNK 서비스', 'SYNK service', 'SYNK'],
];

// 값이 들어가는 자리에 올 수 있는 글(정규식 조각)과, 그 자리에서만 다르게 옮기는 낱말 [영어, 몽골어]
const ONLY_HERE = {
  email: { 다른: ['another account', 'өөр'], 새: ['your new email', 'шинэ'] }, // 이메일이 없는 계정일 때 앱이 대신 적는 낱말
  action: { 로그인: ['sign-in', 'Нэвтрэх'], '가입 메일': ['sign-up email', 'Бүртгэлийн имэйлийн'], '비밀번호 재설정 메일': ['password reset email', 'Нууц үг сэргээх имэйлийн'], '비밀번호 변경': ['password change', 'Нууц үг солих'],
    '이메일 변경 확인': ['email change', 'Имэйл солихыг баталгаажуулах'], '계정 연결': ['account connection', 'Бүртгэл холбох'], '확인 메일': ['confirmation email', 'Баталгаажуулах имэйлийн'] },
};
const SLOTS = { n: '(\\d+)', email: '(\\S+)', name: '([^.?!…]+?)', button: '「([^」]+)」[을를]', action: `(${Object.keys(ONLY_HERE.action).join('|')})` };
const SLOT = /\{([a-z]+)\}/g, HANGUL = /[가-힣]/;

// 한국어 글을 받아 그 말로 옮긴 글을 돌려준다. 모르는 글이면 null
export function wordsIn(lang) {
  const at = { en: 1, mn: 2 }[lang], whole = new Map(), shapes = [];
  for (const row of ROWS) {
    const slots = [...row[0].matchAll(SLOT)].map(slot => slot[1]);
    if (slots.length) shapes.push({ slots, shape: row[at], pattern: new RegExp(`^${row[0].replace(/[.?+*()[\]\\|^$]/g, '\\$&').replace(SLOT, (_, slot) => SLOTS[slot])}$`) });
    else whole.set(row[0], row[at]);
  }
  const known = text => {
    if (whole.has(text)) return whole.get(text);
    for (const { slots, shape, pattern } of shapes) {
      const hit = pattern.exec(text); if (!hit) continue;
      const values = slots.map((slot, i) => ONLY_HERE[slot]?.[hit[i + 1]]?.[at - 1] ?? whole.get(hit[i + 1]) ?? hit[i + 1]);
      // 빈자리에 모르는 한국어가 왔으면 그 문장이 아니다(「이미 다른 기기에 로그인했어요.」의 앞부분은 제품 이름이 아니다). 손님의 이메일은 한글이어도 그대로 둔다
      if (!values.some(value => HANGUL.test(value) && !value.includes('@'))) return shape.replace(SLOT, (_, slot) => values[slots.indexOf(slot)]);
    }
    return null;
  };
  const find = text => {
    const one = known(text); if (one !== null) return one;
    for (let cut = text.length; (cut = text.lastIndexOf(' ', cut - 1)) > 0;) {
      const head = /[.?!…]$/.test(text.slice(0, cut)) ? known(text.slice(0, cut)) : null, rest = head === null ? null : find(text.slice(cut + 1));
      if (rest !== null) return `${head} ${rest}`;
    }
    return null;
  };
  return text => typeof text === 'string' ? find(text.replace(/\s+/g, ' ').trim()) : null;
}

/** 로그인은 됐는데 다음 것을 불러오지 못했을 때 client.mjs가 오류 뒤에 붙이는 말 */
const KEPT = '로그인 정보는 유지했으니 「연결 다시 확인」을 눌러 주세요.';

/** 로그인 화면을 고르신 말로 보인다. sorry는 서버가 준 한국어 오류처럼 표에 없는 오류가 떴을 때 대신 보이는 글(표에 있는 한국어)이다. 까닭을 모르고 쓰는 글이라 까닭을 단정하지 않는다.
 *  로그인이 된 뒤의 오류는 로그인 실패로 덮지 않는다. 뒤에 KEPT가 붙었으면 계정 연결의 오류로 보이고, 내 계정이 이미 열렸으면 앱이 적은 그대로 둔다.
 *  내 계정 구역(ACCOUNT)에는 이 표를 쓰지 않는다. 물음은 한국어인데 「취소」만 영어가 되는 것처럼 겹치는 낱말만 바뀌기 때문이다. 그래서 통째로 한국어로 둔다.
 *  accountEnglish는 전부터 영어 사전을 쓰던 화면(/id/와 플랫폼 연결)만 켠다. 거기서는 영어일 때 그 사전에 있는 글이 전처럼 바뀐다 */
export function speakSignIn({ doc = globalThis.document, win = globalThis, sorry, accountEnglish = false }) {
  const lang = pageLanguage(win); if (lang === 'ko') return;
  const words = wordsIn(lang), platform = lang === 'en' ? englishFor : () => null;
  const signedIn = () => doc.getElementById('account')?.getAttribute('hidden') === null;
  const lost = element => !!element?.closest('.notice.error') && !signedIn();
  startOverlay({ doc, lang, frames: true, keep: lang === 'en' && accountEnglish ? '' : ACCOUNT,
    find: (text, element) => element?.closest(ACCOUNT) ? platform(text) : words(text) ?? platform(text) ?? (lost(element) ? words(text.trim().endsWith(KEPT) ? `계정 연결을 확인하지 못했어요. ${KEPT}` : sorry) : null) });
}
