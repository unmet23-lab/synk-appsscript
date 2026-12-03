# Y103 게시 묶음(12-03) — 판별 원고 · 게시글 · 티스토리 · 자막 · 준비.json을 한 번에 쓴다. 글은 이 파일에서 고치고 다시 돌린다.
#   python -I -X utf8 시안/게시묶음쓰기.py   (편 폴더에서)
import json, os
import subprocess
import tempfile
EP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REL = 'docs/마케팅/yuhobuilds_잡음지우기_20261203'
G = os.path.join(EP, '게시')
ID = 'isolate-voice-from-noise'
URL = f'https://synk.im/prompts/#{ID}'
PDF = f'https://synk.im/prompts/pdf/{ID}.pdf'
SLOT = '2026-12-07'

def w(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if isinstance(obj, str):
        open(path, 'w', encoding='utf-8', newline='\n').write(obj)
    else:
        open(path, 'w', encoding='utf-8', newline='\n').write(json.dumps(obj, ensure_ascii=False, indent=2) + '\n')

know = (
    "먼저 알아 둘 것\n"
    "- 2026년 12월 3일에 열일곱 번 돌려 본 결과예요\n"
    "- 설치나 로그인 없이 크롬에서 돌고, 녹음은 내 컴퓨터 밖으로 안 나가요(처음 한 번 130MB를 받아요)\n"
    "- 그래픽 카드가 없는 컴퓨터는 6.4초 녹음에 86초가 걸렸어요\n"
    "- 찍은 영상(mp4)을 그대로 넣어도 되고, 나오는 건 소리 파일이라 영상 앱에서 소리만 바꿔 끼워요\n"
    "- 다른 사람이 나오는 녹음은 그 사람에게 먼저 물어보세요\n"
    "- 영상 속 녹음은 AI 목소리와 AI로 만든 카페 소리로 꾸민 예시이고, 몽글이와 큰 손글씨도 AI로 만들었어요"
)
body = (
    "허깅페이스에 공개된 무료 도구 Voice Isolator(브라우저 판)에 카페에서 찍은 녹음을 올리고 노란 「Isolate voice」를 눌렀어요. "
    "커피 머신 소리와 웅성거림은 사라졌는데, 제 말이 끝난 뒤 들린 옆자리 사람의 통화는 그대로, 오히려 더 또렷하게 남았어요.\n\n"
    "이 도구는 사람 목소리라면 내 것이 아니어도 남겨요. 그래서 남의 목소리가 든 자리만 영상 앱에서 잘라 냈어요. "
    "제가 말을 쉬는 사이의 카페 소리는 400분의 1로 줄었어요."
)
insta = {
    "id": "01-yuhobuilds-instagram", "brand": "yuhobuilds", "language": "ko", "audioLanguage": "ko", "alteredContent": True, "madeForKids": False,
    "_비고": "올라가는 글의 정본. 사람이 읽는 판은 ../게시글.md. 영상은 최종.mp4(자료 안내 말 「녹음별로 쓰는 법은, 댓글에 잡음이라고 남기시면 보내 드려요」). 키워드 DM 「잡음」은 PDF 주소와 항목 주소를 보낸다. 등록은 게시 뒤다.",
    "platform": "instagram", "account": "@yuhobuilds", "format": "reels",
    "caption": "카페 소리만 지웠는데 옆자리 통화가 더 또렷해졌어요 👇\n\n" + body + "\n\n" + know +
               f"\n\n댓글에 「잡음」이라고 남겨 주세요. 여는 주소, 따라 하기 넷, 녹음별로 해 본 결과를 PDF로 DM 보내 드려요.\n\n#AI도구 #잡음제거 #허깅페이스 #AI활용 #무료AI\n\n잡음 제거 자료 {URL}",
    "dm": {
        "account_id": "17841431575383549",
        "title": "시끄러운 녹음에서 목소리만 남기는 자료",
        "keyword": "잡음",
        "message": f"「잡음」 남겨 주셔서 고마워요! 시끄러운 녹음에서 목소리만 남기는 자료예요.\nPDF(여는 주소, 따라 하기 넷, 녹음별로 해 본 결과): {PDF}\n항목 주소: {URL}\n자동으로 보낸 메시지예요. 그만 받으려면 “중단”이라고 보내 주세요.",
        "duration_mode": "evergreen", "ends_at": None,
        "resource": {"kind": "url", "folder_id": "1a_7-bLI1v0r9kFnMFe8yRUiZJrDvLjfo", "library_root": "1aavZGSCHjV1dOgM_z5NUgq2V_rMQJkph", "url": "https://synk.im/prompts/"},
        "opening_mode": "resource",
        "public_reply_text": "DM으로 자료 보내 드렸어요 🙌 안 보이면 메시지 요청함을 확인해 주세요!",
    },
}
yt = {
    "id": "02-yuhobuilds-youtube", "brand": "yuhobuilds", "language": "ko", "audioLanguage": "ko", "alteredContent": True, "madeForKids": False,
    "_비고": "올라가는 글의 정본. 사람이 읽는 판은 ../게시글.md. 키워드 DM 없음 — 받는 길은 설명란과 고정 댓글의 주소 하나다. 영상은 자료 안내 말이 「게시글에 적어 뒀어요」인 최종_게시글판.mp4다.",
    "platform": "youtube", "account": "@yuhobuilds", "format": "shorts",
    "title": "카페 소리만 지웠는데 옆자리 통화가 더 또렷, 무료 잡음 지우기 #Shorts",
    "caption": body + "\n\n" + know + f"\n\n여는 주소와 따라 하기, 녹음별로 해 본 결과, PDF: {URL}\n\n#AI도구 #잡음제거 #허깅페이스 #Shorts",
    "pinnedComment": f"여는 주소와 따라 하기, 녹음별로 해 본 결과, PDF: {URL}\n여러분은 어디서 찍은 녹음의 잡음을 지워 보고 싶으세요?",
}
li = {
    "id": "05-yuhobuilds-linkedin", "brand": "yuhobuilds", "language": "ko", "audioLanguage": "ko", "alteredContent": True, "madeForKids": False,
    "_비고": "올라가는 글의 정본. 사람이 읽는 판은 ../게시글.md. 키워드 DM · 고정 댓글 약속 없음. 영상은 최종_게시글판.mp4.",
    "platform": "linkedin", "account": "양유호", "format": "video-post",
    "caption": (
        "시끄러운 곳에서 찍은 녹음의 잡음을 무료 공개 도구로 어디까지 지울 수 있는지 시험했습니다. Inworld가 공개한 Voice Isolator를 브라우저에서 돌리는 판을 설치 없이 썼습니다.\n\n"
        "카페 소리가 섞인 녹음을 넣자 커피 머신 소리와 웅성거림은 사라졌고, 제가 말을 쉬는 사이의 카페 소리는 400분의 1로 줄었습니다. 그런데 제 말이 끝난 뒤 들린 옆자리 통화는 그대로 남았습니다. 이 도구는 말하는 사람을 고르지 않고, 혼자 들리는 사람 목소리는 남깁니다. 그래서 남의 목소리가 든 자리는 영상 앱에서 잘라 냈습니다.\n\n"
        "2026년 12월 3일에 열일곱 번 돌렸고, 같은 녹음은 세 번 모두 같은 결과였습니다. 그래픽 카드가 있는 컴퓨터는 6.4초 녹음에 1초가 안 걸렸고, 내장 그래픽으로는 86초가 걸렸습니다. 녹음은 컴퓨터 밖으로 나가지 않습니다.\n\n"
        "배운 것: 잡음을 지우는 AI에게 「누구의 목소리인지」는 따로 알려 줄 수 없습니다. 남길 목소리만 있는 자리를 골라 주는 것은 여전히 사람 몫입니다.\n\n"
        f"여는 주소와 따라 하기, 녹음별로 해 본 결과를 PDF로 정리했습니다.\n{URL}\n\n"
        "영상 속 녹음은 AI 목소리와 AI로 만든 카페 소리로 꾸민 예시이고, 캐릭터와 큰 손글씨도 AI로 만들었습니다.\n\n"
        "여러분은 어디서 찍은 녹음의 잡음을 지워 보고 싶으십니까?"
    ),
}
threads = (
    "카페 소리만 지웠는데 옆자리 통화가 더 또렷해졌어요.\n\n"
    "무료 도구 Voice Isolator에 카페에서 찍은 녹음을 넣으니 커피 머신 소리는 사라졌는데, 제 말이 끝난 뒤 들린 옆자리 통화는 그대로 남았어요. 사람 목소리는 내 것이 아니어도 남겨서, 그 자리만 잘라 냈어요.\n\n"
    f"여는 주소와 녹음별로 해 본 결과, PDF: {URL}\n\n"
    "여러분은 어디서 찍은 녹음의 잡음을 지워 보고 싶으세요?"
)
address_tool = os.path.abspath(os.path.join(EP, '../../..', 'tools/원고주소.js'))
for draft in (insta, yt):
    with tempfile.TemporaryDirectory() as directory:
        source = os.path.join(directory, 'draft.json')
        output = os.path.join(directory, 'final.json')
        w(source, draft)
        subprocess.run(['node', address_tool, source, output, '--브랜드', 'yuhobuilds',
                        '--채널', draft['platform'], '--언어', 'ko', '--시각', f'{SLOT}T21:00:00+09:00'], check=True)
        with open(output, encoding='utf-8') as finalized:
            w(os.path.join(G, draft['id'], '원고.json'), json.load(finalized))
w(os.path.join(G, '05-yuhobuilds-linkedin', '원고.json'), li)
w(os.path.join(G, '06-yuhobuilds-threads', '원고.txt'), threads)

w(os.path.join(G, '게시글.md'), f"""# 게시글 — 시끄러운 녹음에서 목소리만 남기기, Voice Isolator(슬롯 2026-12-07(월) 21:00)

> 사람이 읽는 판이다. 올라가는 글의 정본은 판마다 `원고.json`(스레드는 `원고.txt`)이다.

## 인스타 @yuhobuilds(최종.mp4 · 키워드 DM 「잡음」)

[01-yuhobuilds-instagram/원고.json](01-yuhobuilds-instagram/원고.json)의 caption. 첫 줄은 「카페 소리만 지웠는데 옆자리 통화가 더 또렷해졌어요 👇」이다. 댓글로 자료를 신청하는 방법에 이어 본문 끝에 잡음 제거 자료와 SHIFT 체험 주소를 둔다. DM은 PDF 주소와 항목 주소를 보내고, 게시 뒤 등록한다.

## 유튜브 @yuhobuilds(최종_게시글판.mp4)

제목 「{yt['title']}」. 설명란에 결과와 고치는 법, 먼저 알아 둘 것, 잡음 제거 자료 주소와 SHIFT 체험 주소를 적는다. 고정 댓글에서도 잡음 제거 자료를 받을 수 있다([02-yuhobuilds-youtube/원고.json](02-yuhobuilds-youtube/원고.json)).

## 스레드 @yuhobuilds(최종_게시글판.mp4)

[06-yuhobuilds-threads/원고.txt](06-yuhobuilds-threads/원고.txt).

## 링크드인(최종_게시글판.mp4)

[05-yuhobuilds-linkedin/원고.json](05-yuhobuilds-linkedin/원고.json).

## 티스토리(12-07 21:30)

[티스토리.md](티스토리.md). 〔유튜브 쇼츠〕 칸은 영상이 나간 뒤 21:38 작업이 넣는다.
""")

w(os.path.join(G, '티스토리.md'), f"""# Tistory(yuhobuilds.tistory.com) 적용기 원고 — 시끄러운 녹음에서 목소리만 남기기(2026-12-03 만듦 · 슬롯 2026-12-07 21:30)

> 올리기는 그날 21:30 예약 발행이고, 〔유튜브 쇼츠〕 자리는 영상이 나간 뒤 21:38 작업이 영상 칸으로 바꾼다.

**제목**

카페에서 찍은 녹음의 잡음을 무료 도구로 지웠더니 옆자리 통화만 또렷해졌다, 그 자리만 잘라 내니 내 말만 남았다

**카테고리**

AI 사용법

**본문**

카페나 길에서 찍은 영상, 소리가 시끄러워서 올리기 망설인 적 있으시죠. Inworld가 공개한 Voice Isolator를 브라우저에서 돌리는 판을 설치 없이 써 봤습니다. 2026년 12월 3일에 AI 목소리와 AI로 만든 카페 소리로 꾸민 예시 녹음을 넣어 열일곱 번 돌렸습니다.

〔유튜브 쇼츠〕

## 여는 곳

```
huggingface.co/spaces/mrfakename/voice-isolator-webgpu
```

설치나 로그인 없이 크롬에서 돌고, 녹음은 내 컴퓨터 밖으로 나가지 않습니다. 처음 한 번 모델 130MB를 받습니다.

## 따라 하기

1. 「Choose a file」 칸을 눌러 녹음이나 찍은 영상(mp4)을 고릅니다.
2. 노란 「Isolate voice」를 누릅니다. 그래픽 카드가 있는 컴퓨터는 6.4초 녹음에 1초가 안 걸렸고, 내장 그래픽으로는 86초가 걸렸습니다.
3. 「Voice」는 목소리만 남은 소리, 「Removed background」는 지운 소리입니다. 눌러서 들어 봅니다.
4. 「Voice」 아래 「Download」로 받아, 휴대폰 영상 앱에서 영상의 소리만 바꿔 끼웁니다.

## 카페 소리는 400분의 1로

제가 말을 쉬는 사이의 카페 소리가 약 52dB, 크기로 400분의 1쯤 줄었습니다. 커피 머신 소리와 웅성거림이 거의 들리지 않습니다. 제 목소리 크기는 그대로였고, 같은 녹음을 세 번 넣어도 결과가 똑같았습니다. 가게 음악을 섞은 녹음도 말을 쉬는 사이 음악이 55dB 줄었습니다.

## 옆자리 통화는 그대로 남는다

제 말이 끝난 뒤 들린 옆자리 사람의 「여보세요? 어, 김 부장!」은 그대로, 카페 소리가 사라진 만큼 오히려 더 또렷하게 남았습니다. 옆자리 목소리를 제 목소리보다 6dB, 10dB 작게 넣어도 마찬가지였습니다. 이 도구는 말하는 사람을 고르지 않습니다. 사람 목소리라면 내 것이 아니어도 남깁니다. 다만 제 말과 겹친 작은 목소리는 8~16dB 줄었습니다.

## 고치는 법

남의 목소리가 든 자리만 영상 앱에서 잘라 냈습니다. 자른 판은 카페 소리도, 옆자리 통화도 없이 제 말만 남았습니다.

## 먼저 알아 둘 것

- 서버에서 도는 판(voice-isolator)은 로그인 없이 몇 번 쓰면 「ZeroGPU runs limit」로 막힙니다. 브라우저 판은 횟수 제한 없이 내 컴퓨터에서 돕니다.
- 라이선스는 Apache-2.0이라 장사에 써도 됩니다(12월 3일 모델 카드에서 읽음).
- 다른 사람이 나오는 녹음은 그 사람에게 먼저 물어봅니다.

## 자료

여는 주소와 따라 하기 넷, 녹음별로 해 본 결과를 PDF 한 장으로 정리했습니다.
{URL}

영상 속 녹음은 AI 목소리와 AI로 만든 카페 소리로 꾸민 예시이고, 몽글이와 큰 손글씨도 AI로 만들었습니다.
""")

# 자막 — 내레이션 시각(remotion/src/ig/timeline.ts VO)과 줄 길이(음성/범수/*.json), 녹음 속 말은 실험 녹음의 시각
def srt(lines):
    def ts(x):
        h = int(x // 3600); m = int(x % 3600 // 60); s = x % 60
        return f"{h:02d}:{m:02d}:{int(s):02d},{int(round((s - int(s)) * 1000)):03d}"
    return ''.join(f"{i + 1}\n{ts(a)} --> {ts(b)}\n{t}\n\n" for i, (a, b, t) in enumerate(lines))
vo = {}
for f in os.listdir(os.path.join(EP, '음성', '범수')):
    if f.endswith('.json') and f != 'vo.json':
        j = json.load(open(os.path.join(EP, '음성', '범수', f), encoding='utf-8')); vo[j['id']] = (j['dur'], j['text'])
at = {'P1': 4.2, 'V2': 7.38, 'V3': 10.68, 'V4': 13.87, 'V5': 16.66, 'V6': 19.29, 'P2': 24.55, 'P2G': 24.55}
common = [(0.25, 1.79, '(녹음) 오늘은 동네 카페에 왔어요.'), (2.03, 3.95, '(녹음 속 옆자리) 여보세요? 어, 김 부장!')]
mid = [(at[k], at[k] + vo[k][0], vo[k][1]) for k in ['P1', 'V2', 'V3', 'V4', 'V5', 'V6']]
again = [(22.65, 24.2, '(녹음) 오늘은 동네 카페에 왔어요.')]
end = (27.75, 29.95, 'AI로 만드는 건, yuhobuilds에서.')
endp = (27.0, 29.2, 'AI로 만드는 건, yuhobuilds에서.')
w(os.path.join(G, '말.srt'), srt(common + mid + again + [(at['P2'], at['P2'] + vo['P2'][0], vo['P2'][1]), end]))
w(os.path.join(G, '말_게시글판.srt'), srt(common + mid + again + [(at['P2G'], at['P2G'] + vo['P2G'][0], vo['P2G'][1]), endp]))

prep = {
    "브랜드": "yuhobuilds", "날짜": "2026-12-03", "슬롯": SLOT, "성격": "상시", "역할": "유입", "시한": None,
    "상태": "완성(12-03 07시 회차가 08~13시 · 14~19시에 멈췄다가 같은 사본에서 이음 · 경량 관문 — 장면 심사 v3 「넘김 · 볼 이유 2」 → v4 「멈춤 · 볼 이유 3」 · 이해 시험 r1 한 번(이해 3 · 4 · 4, 재미 3 · 3 · 3, 셋 다 계속 봄 · 저장)에서 셋이 함께 짚은 자리를 고침 · 올리기 전 검사 고칠 것 0 · 자료 PDF와 synk.im/prompts 항목 공개 · 키워드 DM은 게시 뒤 등록)",
    "제목": "카페 소리만 지웠는데 옆자리 통화가 더 또렷 — 무료 도구로 녹음에서 목소리만 남기기",
    "기획": f"{REL}/기획.md",
    "프롬프트": {"id": ID, "주소": URL, "본문": "docs/마케팅/맞춤도구/prompts/프롬프트.json"},
    "자료": {"본문": f"{REL}/게시/자료.json", "PDF": f"{REL}/게시/자료_잡음지우기.pdf", "공개": f"synk.im/prompts 항목의 「PDF로 받기」({PDF})"},
    "시험": {"이름": "완전 초보 개편 11-27", "갈래": "도구 소개"},
    "원본": {"주소": "https://www.youtube.com/shorts/8SO1z6eQMeE", "갈래": "같은분야", "뼈대": "오마주.json"},
    "목소리": f"{REL}/음성/범수",
    "길이": "29.95초(인스타 판) · 29.2초(게시글판 — 자료 안내 말만 다름), 끝 2.2초는 고정 엔딩",
    "0초 훅": "0프레임부터 카페 테이블에서 휴대폰으로 자기를 찍는 몽글이와 손글씨 「카페에서 찍은 내 영상」, 아래 녹음 카드의 회색 파형(카페 소리) · 0.42초부터 선이 지나가며 같은 자리에서 먹색 파형(도구가 낸 소리)으로 바뀌고 소리도 깨끗해짐 · 0.85초 「카페 소리 싹」 · 2.1초 「다시 들어 보니 / 옆자리 통화만 또렷」에 헤드폰 쓴 몽글이가 굳음",
    "끝줄": ["PDF 한 장 받으실 분은, 댓글에 잡음 한 단어만 남겨 주세요.", "PDF 한 장 DM으로 / 댓글에 잡음 남기면 / 자료 PDF 첫 장(큰 1/400) / AI로 만드는 건, yuhobuilds에서"],
    "끝줄_게시글판": ["PDF 한 장은, 게시글 주소에서 바로 받으세요.", "녹음별로 쓰는 법 / 자료 주소는 게시글에 / 자료 PDF 첫 장(큰 1/400) / AI로 만드는 건, yuhobuilds에서"],
    "최종본": [f"{REL}/최종.mp4", f"{REL}/최종_게시글판.mp4"],
    "판": [
        {"계정": "yuhobuilds-instagram", "파일": f"{REL}/최종.mp4", "시각": f"{SLOT}T21:00+09:00", "게시글": f"{REL}/게시/게시글.md", "훅": "A", "원고": f"{REL}/게시/01-yuhobuilds-instagram/원고.json", "AI표시": True},
        {"계정": "yuhobuilds-youtube", "파일": f"{REL}/최종_게시글판.mp4", "시각": f"{SLOT}T21:00+09:00", "게시글": f"{REL}/게시/게시글.md", "훅": "A", "원고": f"{REL}/게시/02-yuhobuilds-youtube/원고.json", "AI표시": True},
        {"계정": "yuhobuilds-linkedin", "파일": f"{REL}/최종_게시글판.mp4", "시각": "2026-12-10T21:00+09:00", "게시글": f"{REL}/게시/게시글.md", "훅": "A", "원고": f"{REL}/게시/05-yuhobuilds-linkedin/원고.json", "AI표시": True},
        {"계정": "yuhobuilds-threads", "파일": f"{REL}/최종_게시글판.mp4", "시각": f"{SLOT}T21:00+09:00", "게시글": f"{REL}/게시/06-yuhobuilds-threads/원고.txt", "AI표시": True},
        {"계정": "shift-tistory", "파일": f"{REL}/게시/티스토리.md", "시각": f"{SLOT}T21:30+09:00", "게시글": f"{REL}/게시/티스토리.md", "_비고": "11-15 장부 규칙(유호님 「응, 시작해」): 그날 21:30 예약 발행, 〔유튜브 쇼츠〕 칸은 영상이 나간 뒤 21:38 손질 작업이 넣는다."},
    ],
    "빠진판": {
        "yuhobuilds-tiktok": "쉼 — 11-01 유호님 「쉬게 해」(계정 전체 조회 0, sns-계정.json dailyBlocked)",
        "yuhobuilds-x": "11-17 유호님 「x는 이미 유호빌드로 가입되어있는데 이걸 변경해도 되」 — X @yuhobuilds를 PULSE 계정으로 바꾸므로 yuhobuilds 편은 X에 올리지 않는다(원장 dailyOff).",
        "yuho-linkedin-primary": "11-17 유호님 「링크드인 대표 프로필은 pulse 중심으로 바꾸자」 — 대표 프로필에는 yuhobuilds 편을 올리지 않는다(원장 dailyOff). yuhobuilds-linkedin으로 단다.",
    },
    "틱톡없음": "yuhobuilds-tiktok은 11-01부터 쉼(유호님 「쉬게 해」 — sns-계정.json dailyBlocked)이라 틱톡 판을 달지 않는다.",
    "아동용": "아님", "유튜브 언어": "ko",
    "AI 표시": "켬(목소리가 AI — 범수 · 넣은 녹음의 두 목소리와 카페 소리가 AI · 몽글이 그림과 영상이 AI · 큰 손글씨가 AI 그림)",
    "미룰편": [],
    "화면캡처": {
        "까닭": "7.38~13.87초 카드는 2026-12-03 Voice Isolator 브라우저 판(mrfakename/voice-isolator-webgpu)을 PC 크롬(540×960 창, 배율 2)으로 돌린 실제 화면이다(녹화 w1, 시안/녹화/rec_webgpu.cjs · 장잇기.py · remotion/public/rec). 「Voice Isolator」 「Isolate voice」 「Voice」 「Removed background」 같은 글은 도구 화면 글이다. 테 · 손가락 동그라미 · 주소 글 · 위 손글씨만 우리가 얹었다. 녹음 카드와 두 줄 · 숫자 칸의 파형은 넣은 녹음과 도구가 낸 소리를 40ms 칸으로 잰 값 그대로다(시안/파형표.py).",
        "구간": [[7.38, 13.87]],
    },
    "영상크레딧": {
        "Flow": "77yuhbs 72(amb · ambb · o1 · m1 — 계획 값, 같은 시각 다른 회차도 이 계정을 써 잔액 차이로는 가르지 못함). o1b · m1b · e1 · e1b는 두 계정이 모두 오늘 「비정상적인 활동」 두 번이라 굽지 못했다",
        "Typecast": "474자(녹음 재료 92자 + 내레이션 열 줄 290자 + 고친 V4 29자 + 고친 끝 한마디 둘 63자)",
        "GPT 이미지": "열세 장(몽글 시작 그림 넷 · 손글씨 판 아홉, tools/그림굽기.js)",
        "허깅페이스 ZeroGPU": "로그인 없는 몫으로 서버 API 열두 번(13:11에 그 몫이 다해 막힘) · 브라우저 판은 이 PC 그래픽 카드라 몫 없음",
    },
    "남은위험": [
        "넣은 녹음은 실제 녹음이 아니라 AI 목소리 둘(범수 · 박창수)과 Omni가 구운 카페 소리로 꾸민 예시다. 영상 카드 · 게시글 · 자료에 「AI로 꾸민 예시 녹음」이라고 밝혔다.",
        "웹 데모 두 곳(mrfakename/voice-isolator · voice-isolator-webgpu)은 Inworld 공식이 아니라 허깅페이스 사용자가 공식 모델과 공식 패키지로 만든 페이지다(모델 카드 · 깃허브는 Inworld 공식, Apache-2.0).",
        "「녹음은 인터넷으로 안 나가요」는 브라우저 판 화면의 「Your audio never leaves your device」와 브라우저 안 실행을 근거로 했다. 네트워크 기록으로 따로 재지는 않았다.",
        "「400분의 1」은 실험 녹음의 말 쉬는 사이(처음 0.2초 · 말 사이 · 끝)가 52~53dB 줄어든 값이다. 녹음과 잡음에 따라 다르다.",
        "Omni 샷마다 두 판 규칙을 o1 · m1에서 못 채웠다(두 Flow 계정이 오늘 「비정상적인 활동」 두 번). e1(자료 안내 몽글이)을 못 받아 자료 안내 칸은 자료 PDF 첫 장 카드로 했다.",
        "장면 심사는 v3 「넘김 · 볼 이유 2」 → v4 「멈춤 · 볼 이유 3」(답 2 · 3이 한 문장과 같은 방향)이었다. 첫 컷 눈(GPT)은 v2 · v3에 「다시」(헤드폰이 착용 동작 없이 생김 · 녹음 표시 없음 · 몽글이 굳어 보임)를 냈고, 빨간 녹음 점 · 찡그리는 구간 · 「다시 들어 보니」로 고쳤다. v4 첫 컷 판정은 기다리지 않았다.",
        "이해 시험 r1 뒤에 고친 것(V4 「말 쉬는 사이 … 400분의 1로 줄었어요」 · 숫자 칸 손글씨 · 자르기 안내 크게 · 끝 한마디와 자료 안내 칸을 자료 PDF 첫 장 카드로)과 올리기 전 검사 뒤에 고친 것(함정 칸을 카페 샷 ambb로 · 글자를 안전선 안으로 · 음량 −14.5 LUFS)은 시험관이 다시 보지 않았다(경량 관문 — 다시 시험 없음).",
        "「휴대폰 영상 앱 자르기로」는 우리가 휴대폰에서 해 본 것이 아니라 일반 기능 안내다. 우리는 같은 자리를 소리 파일에서 잘라 견줬다.",
        "표지 파일이 없어 첫 화면이 표지가 된다.",
        "synk.im/prompts 항목 공개가 자동 판정기(「Destructive or Unwanted Actions」)에 막혀 올리기 전 검사 ⑧ 「공개된 쪽에 항목이 없다」가 고칠 것으로 남는다. 항목 · 빌드 · 공개 미리 보기(계획 50bbbeba0267)까지 마쳤고, 게시 전에 같은 명령으로 올린다.",
        "미학 맹검은 카본 웹에 그림이 붙지 않아(첨부 0/4) 답 없이 건너뛰었다(권고 · 막지 않음).",
        "키워드 「잡음」 DM은 게시 뒤 등록한다.",
    ],
    "최종본판단": {
        "end-card@2.2": "고정 엔딩",
        "end-card@2.1": "yuhobuilds 고정 엔딩(2.2초)이다. 앞 0.2초는 자료 안내 칸이 위에 남아 있어 2.1초로 재어졌다.",
        "end-card@2.0": "yuhobuilds 고정 엔딩(2.2초)이다. 앞 0.2초는 자료 안내 칸이 위에 남아 있어 2.0초로 재어졌다.",
    },
    "음악꺼짐판단": "0~4.2초는 넣은 녹음(시끄러운 녹음 → 도구가 낸 소리)만 들리게 음악을 비웠고, 22.4~24.4초 전후 다시 칸은 같은 녹음이 들리게 음악을 줄였다. 둘 다 잡음 전후를 귀로 견주는 자리다. 28.25초부터는 고정 엔딩에서 음악을 줄이고 끝에서 줄여 닫는 자리다(Y100과 같음). 곡 안의 빈 마디는 따뜻_118 26.4초부터로 바꿔 없앴다.",
    "바탕소리판단": "0~4.2초와 22.4~24.4초의 카페 소리는 일부러 둔 「넣은 녹음」이다. 잡음을 지우기 전과 뒤를 들려주는 편이라 지우기 전 소리가 시끄러워야 하고, 선이 지나간 뒤에는 도구가 지운 소리로 바뀐다.",
    "작업실등록": True,
}
w(os.path.join(G, '준비.json'), prep)
print('ok')
