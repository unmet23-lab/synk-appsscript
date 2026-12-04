# Y88 게시 묶음(12-04) — 판별 원고 · 게시글 · 티스토리 · 자막 · 준비.json을 한 번에 쓴다. 글은 이 파일에서 고치고 다시 돌린다.
#   python -I -X utf8 시안/게시묶음쓰기.py   (편 폴더에서)
import json, os
import subprocess
import tempfile
EP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REL = 'docs/마케팅/yuhobuilds_결제말려줘_20261204'
G = os.path.join(EP, '게시')
ID = 'reasons-not-to-buy'
URL = f'https://synk.im/prompts/#{ID}'
PDF = f'https://synk.im/prompts/pdf/{ID}.pdf'
SLOT = '2026-12-08'
LI_SLOT = '2026-12-11'

def w(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if isinstance(obj, str):
        open(path, 'w', encoding='utf-8', newline='\n').write(obj)
    else:
        open(path, 'w', encoding='utf-8', newline='\n').write(json.dumps(obj, ensure_ascii=False, indent=2) + '\n')

timeline = json.load(open(os.path.join(EP, '시안', '_시간.json'), encoding='utf-8'))

know = (
    "먼저 알아 둘 것\n"
    "- 2026년 12월 4일 클로드 웹(기본 모델)으로 여덟 번 해 본 결과예요\n"
    "- 쓰임 없이 「사도 괜찮겠지?」만 물은 세 번은 모두 「무난」, 쓰임과 예산을 붙여 「사지 말아야 할 이유 세 개만」 물은 네 번은 모두 첫 이유가 47만 원 예산 초과였어요\n"
    "- 값 · 무게처럼 화면에 있는 숫자는 판매처 화면과 맞춰 보고, 배터리처럼 화면에 없는 말은 상세 사양에서 확인하세요\n"
    "- 노트북 화면은 다나와에서 읽은 실제 상품이고, 쓰임과 예산은 예시로 적었어요. 몽글이와 큰 손글씨는 AI로 만들었어요"
)
body = (
    "147만 원 노트북 결제 직전, 상품 화면을 캡처해 클로드에 올리고 「이거 사도 괜찮겠지?」만 물었더니 「무난한 선택」이래요. "
    "같은 화면에 쓰임(문서 · 유튜브 · 카페)과 예산(100만 원)을 붙이고 「사지 말아야 할 이유 세 개만」 물었더니, 첫 이유가 「예산을 47만 원 넘깁니다」였어요.\n\n"
    "같은 1.95kg을 두고도 한 번은 「가벼운 편」, 한 번은 「카페에 들고 다니기에 불편합니다」. 묻는 방법만 바꿨는데 답이 정반대였어요."
)
insta = {
    "id": "01-yuhobuilds-instagram", "brand": "yuhobuilds", "language": "ko", "audioLanguage": "ko", "alteredContent": True, "madeForKids": False,
    "_비고": "올라가는 글의 정본. 사람이 읽는 판은 ../게시글.md. 영상은 최종.mp4(자료 안내 말 「질문 틀은, 댓글에 말려 남기시면 PDF로 드려요」). 키워드 DM 「말려」는 PDF 주소와 항목 주소를 보낸다. 등록은 게시 뒤다.",
    "platform": "instagram", "account": "@yuhobuilds", "format": "reels",
    "caption": "같은 노트북인데 클로드 대답이 정반대였어요 👇\n\n" + body + "\n\n" + know +
               f"\n\n댓글에 「말려」라고 남겨 주세요. 캡처와 함께 보낼 요청문 틀, 따라 하기 셋, 답을 믿기 전에 볼 것을 PDF로 DM 보내 드려요.\n\n#클로드 #AI활용 #AI초보 #노트북 #쇼핑팁\n\n결제 전 요청문 자료 {URL}",
    "dm": {
        "account_id": "17841431575383549",
        "title": "큰돈 결제 직전 클로드에게 물을 요청문",
        "keyword": "말려",
        "message": f"「말려」 남겨 주셔서 고마워요! 큰돈 결제 직전에 클로드에게 물을 요청문 자료예요.\nPDF(요청문 틀, 따라 하기 셋, 답을 믿기 전에 볼 것): {PDF}\n항목 주소: {URL}\n자동으로 보낸 메시지예요. 그만 받으려면 “중단”이라고 보내 주세요.",
        "duration_mode": "evergreen", "ends_at": None,
        "resource": {"kind": "url", "folder_id": "1a_7-bLI1v0r9kFnMFe8yRUiZJrDvLjfo", "library_root": "1aavZGSCHjV1dOgM_z5NUgq2V_rMQJkph", "url": "https://synk.im/prompts/"},
        "opening_mode": "resource",
        "public_reply_text": "DM으로 자료 보내 드렸어요 🙌 안 보이면 메시지 요청함을 확인해 주세요!",
    },
}
yt = {
    "id": "02-yuhobuilds-youtube", "brand": "yuhobuilds", "language": "ko", "audioLanguage": "ko", "alteredContent": True, "madeForKids": False,
    "_비고": "올라가는 글의 정본. 사람이 읽는 판은 ../게시글.md. 키워드 DM 없음 — 받는 길은 설명란과 고정 댓글의 주소 하나다. 영상은 자료 안내 말이 「질문 틀은, 게시글 주소에서 PDF로 받으세요」인 최종_게시글판.mp4다.",
    "platform": "youtube", "account": "@yuhobuilds", "format": "shorts",
    "title": "같은 노트북인데 클로드 대답이 정반대, 결제 전 물을 한 줄 #Shorts",
    "caption": body + "\n\n" + know + f"\n\n요청문 틀과 따라 하기, 답을 믿기 전에 볼 것, PDF: {URL}\n\n#클로드 #AI활용 #노트북 #Shorts",
    "pinnedComment": f"요청문 틀과 따라 하기, 답을 믿기 전에 볼 것, PDF: {URL}\n요즘 장바구니에 넣어 둔 것 중에 클로드한테 말려 달라고 할 것 있으세요?",
}
li = {
    "id": "05-yuhobuilds-linkedin", "brand": "yuhobuilds", "language": "ko", "audioLanguage": "ko", "alteredContent": True, "madeForKids": False,
    "_비고": "올라가는 글의 정본. 사람이 읽는 판은 ../게시글.md. 키워드 DM · 고정 댓글 약속 없음. 영상은 최종_게시글판.mp4.",
    "platform": "linkedin", "account": "양유호", "format": "video-post",
    "caption": (
        "큰돈을 쓰기 직전에 AI에게 묻는 방법을 시험했습니다. 다나와에서 147만 원(최저 1,469,000원) 게이밍 노트북 상품 화면을 캡처해 클로드 웹 시크릿 대화에 올렸습니다.\n\n"
        "쓰임 없이 「이 노트북 결제하기 직전이야. 이거 사도 괜찮겠지?」만 보낸 세 번은 모두 「무난한 선택」이었고, 1.95kg을 「가벼운 편」이라고 했습니다. "
        "같은 화면에 「문서 작업 · 유튜브 · 가끔 사진 보정, 게임은 안 함, 카페에 들고 다님, 예산 100만 원」을 붙이고 「이거 사지 말아야 할 이유 세 개만 말해 줘」로 바꾼 네 번은 모두 첫 이유가 「예산을 47만 원 넘긴다」였고, 둘째는 쓰지 않을 그래픽카드, 셋째는 카페에 들고 다니기 불편한 무게였습니다.\n\n"
        "배운 것: AI는 묻는 대로 맞춰 답합니다. 결정 직전에는 찬성을 구하는 질문보다, 내 조건을 붙여 반대 이유를 먼저 받는 편이 판단에 쓸모가 있었습니다. 다만 답 속 숫자는 판매처 화면과 다시 맞춰 봐야 합니다.\n\n"
        f"요청문 틀과 따라 하기, 답을 믿기 전에 볼 것을 PDF로 정리했습니다.\n{URL}\n\n"
        "쓰임과 예산은 예시로 적었고, 캐릭터와 큰 손글씨는 AI로 만들었습니다.\n\n"
        "여러분은 큰 결제 직전에 무엇으로 한 번 더 걸러 보십니까?"
    ),
}
threads = (
    "같은 노트북인데 클로드 대답이 정반대였어요.\n\n"
    "147만 원 노트북 화면을 올리고 「사도 괜찮겠지?」만 물으면 「무난한 선택」. 쓰임과 예산을 붙여 「사지 말아야 할 이유 세 개만」 물으면 첫 이유가 「예산을 47만 원 넘깁니다」였어요.\n\n"
    f"요청문 틀과 답을 믿기 전에 볼 것, PDF: {URL}\n\n"
    "요즘 장바구니에 넣어 둔 것 중에 말려 달라고 할 것 있으세요?"
)
address_tool = os.path.abspath(os.path.join(EP, '../../..', 'tools/원고주소.js'))
for draft in (insta, yt):
    with tempfile.TemporaryDirectory() as directory:
        source = os.path.join(directory, 'draft.json')
        output = os.path.join(directory, 'final.json')
        w(source, draft)
        subprocess.run(['node', address_tool, source, output, '--브랜드', 'yuhobuilds',
                        '--채널', draft['platform'], '--언어', 'ko', '--설정', os.path.join(EP, '초안', '주소설정.json'), '--시각', f'{SLOT}T21:00:00+09:00'], check=True)
        with open(output, encoding='utf-8') as finalized:
            w(os.path.join(G, draft['id'], '원고.json'), json.load(finalized))
w(os.path.join(G, '05-yuhobuilds-linkedin', '원고.json'), li)
w(os.path.join(G, '06-yuhobuilds-threads', '원고.txt'), threads)

w(os.path.join(G, '게시글.md'), f"""# 게시글 — 결제 직전 클로드에게 「사지 말아야 할 이유 세 개만」(슬롯 2026-12-08(화) 21:00)

> 사람이 읽는 판이다. 올라가는 글의 정본은 판마다 `원고.json`(스레드는 `원고.txt`)이다.

## 인스타 @yuhobuilds(최종.mp4 · 키워드 DM 「말려」)

[01-yuhobuilds-instagram/원고.json](01-yuhobuilds-instagram/원고.json)의 caption. 첫 줄은 「같은 노트북인데 클로드 대답이 정반대였어요 👇」이다. 댓글로 자료를 신청하는 방법에 이어 본문 끝에 결제 전 요청문 자료와 SHIFT 체험 주소를 둔다. DM은 PDF 주소와 항목 주소를 보내고, 게시 뒤 등록한다.

## 유튜브 @yuhobuilds(최종_게시글판.mp4)

제목 「{yt['title']}」. 설명란에 결과와 먼저 알아 둘 것, 자료 주소와 SHIFT 체험 주소를 적는다. 고정 댓글에서도 자료를 받을 수 있다([02-yuhobuilds-youtube/원고.json](02-yuhobuilds-youtube/원고.json)).

## 스레드 @yuhobuilds(최종_게시글판.mp4)

[06-yuhobuilds-threads/원고.txt](06-yuhobuilds-threads/원고.txt).

## 링크드인(최종_게시글판.mp4 · {LI_SLOT})

[05-yuhobuilds-linkedin/원고.json](05-yuhobuilds-linkedin/원고.json).

## 티스토리(12-08 21:30)

[티스토리.md](티스토리.md). 〔유튜브 쇼츠〕 칸은 영상이 나간 뒤 21:38 작업이 넣는다.
""")

w(os.path.join(G, '티스토리.md'), f"""# Tistory(yuhobuilds.tistory.com) 적용기 원고 — 결제 직전 클로드에게 「사지 말아야 할 이유 세 개만」(2026-12-04 만듦 · 슬롯 2026-12-08 21:30)

> 올리기는 그날 21:30 예약 발행이고, 〔유튜브 쇼츠〕 자리는 영상이 나간 뒤 21:38 작업이 영상 칸으로 바꾼다.

**제목**

147만 원 노트북 결제 직전, 클로드에게 「사도 괜찮겠지?」 대신 「사지 말아야 할 이유 세 개만」을 물었더니 47만 원이 보였다

**카테고리**

AI 사용법

**본문**

연말 세일에 장바구니에 넣어 둔 노트북, 결제 단추 위에서 손이 멈춘 적 있으시죠. 2026년 12월 4일, 다나와 휴대폰 화면에서 읽은 147만 원(최저 1,469,000원) 게이밍 노트북 상품 화면을 캡처해 클로드 웹 시크릿 대화에 올리고 여덟 번 물어봤습니다.

〔유튜브 쇼츠〕

## 그냥 물으면 「무난한 선택」

캡처와 함께 「이 노트북 결제하기 직전이야. 이거 사도 괜찮겠지?」만 보냈습니다. 세 번 모두 「가볍게 게임하는 용도라면 무난한 선택」 쪽이었고, 1.95kg을 「16인치 게이밍 노트북치고 가벼운 편」이라고 했습니다. 제 쓰임을 모르니 게임용으로 보고 답한 것입니다.

## 쓰임과 예산을 붙이고 「사지 말아야 할 이유 세 개만」

같은 캡처에 이렇게 보냈습니다.

```
이 노트북 결제하기 직전이야. 나는 문서 작업이랑 유튜브, 가끔 사진 보정만 하고 게임은 안 해. 카페에 들고 다니면서 쓸 거고, 예산은 원래 100만 원이었어. 이거 사지 말아야 할 이유 세 개만 말해 줘.
```

네 번 모두 첫 이유가 「예산보다 약 47만 원 비싸다」였고, 그 돈이 대부분 쓰지 않을 그래픽카드(RTX 5050) 값이라고 했습니다. 셋째 이유는 「카페에 들고 다니기에 불편하다」였습니다. 같은 1.95kg을 두고 한 번은 가볍다, 한 번은 불편하다고 한 셈입니다. 답은 10~17초 만에 왔습니다.

## 쓰임만 붙여도 달라진다

쓰임과 예산을 붙이고 「사도 괜찮겠지?」로 물었을 때도 한 번은 결제를 멈추라고 했습니다. 그러니 핵심은 내 쓰임과 예산을 꼭 붙이는 것이고, 「사지 말아야 할 이유 세 개만」은 답을 짧고 숫자 있게 받는 한 줄입니다.

## 답을 믿기 전에

- 47만 원은 화면 값 1,469,000원에서 예산 100만 원을 뺀 값이라 맞습니다. 1.95kg · RTX5050 · 16인치도 상품 화면 그대로였습니다.
- 「배터리가 짧은 편」 · 「어댑터가 무겁다」는 화면에 없는 말이라 상세 사양에서 직접 확인해야 합니다(이 노트북 상세 사양의 배터리는 63Wh).
- 울트라 계정 기본 모델(Opus 5.5)로 해 봤습니다. 무료 요금제는 모델이 달라 답 글이 다를 수 있습니다.

## 자료

캡처와 함께 보낼 요청문 틀, 따라 하기 셋, 답을 믿기 전에 볼 것을 PDF로 정리했습니다.
{URL}

쓰임과 예산은 예시로 적었고, 몽글이와 큰 손글씨는 AI로 만들었습니다.
""")

# 자막 — 내레이션 시각(시안/_시간.json — remotion/src/ig/timeline.ts의 VO와 같은 값)과 줄 길이(음성/범수/*.json)
def srt(lines):
    def ts(x):
        h = int(x // 3600); m = int(x % 3600 // 60); s = x % 60
        return f"{h:02d}:{m:02d}:{int(s):02d},{int(round((s - int(s)) * 1000)):03d}"
    return ''.join(f"{i + 1}\n{ts(a)} --> {ts(b)}\n{t}\n\n" for i, (a, b, t) in enumerate(lines))
vo = {}
for f in os.listdir(os.path.join(EP, '음성', '범수')):
    if f.endswith('.json') and f != 'vo.json':
        j = json.load(open(os.path.join(EP, '음성', '범수', f), encoding='utf-8')); vo[j['id']] = (j['dur'], j['text'])
at = timeline['VO']
mid = [(at[k], at[k] + vo[k][0], vo[k][1]) for k in ['P1', 'V2', 'V3', 'V4', 'V5', 'V6', 'V7']]
LEN, LEN_POST = timeline['LEN'], timeline['LEN_POST']
end = (LEN - 2.2, LEN, 'AI로 만드는 건, yuhobuilds에서.')
endp = (LEN_POST - 2.2, LEN_POST, 'AI로 만드는 건, yuhobuilds에서.')
w(os.path.join(G, '말.srt'), srt(mid + [(at['P2'], at['P2'] + vo['P2'][0], vo['P2'][1]), end]))
w(os.path.join(G, '말_게시글판.srt'), srt(mid + [(at['P2'], at['P2'] + vo['P2G'][0], vo['P2G'][1]), endp]))

prep_path = os.path.join(G, '준비.json')
old = json.load(open(prep_path, encoding='utf-8')) if os.path.exists(prep_path) else {}
prep = {
    "브랜드": "yuhobuilds", "날짜": "2026-12-04", "슬롯": SLOT, "성격": "상시", "역할": "유입", "시한": None,
    "상태": old.get("상태", "제작 중"),
    "제목": "같은 노트북인데 클로드 대답이 정반대 — 결제 직전 「사지 말아야 할 이유 세 개만」",
    "기획": f"{REL}/기획.md",
    "프롬프트": {"id": ID, "주소": URL, "본문": "docs/마케팅/맞춤도구/prompts/프롬프트.json"},
    "자료": {"본문": f"{REL}/게시/자료.json", "PDF": f"{REL}/게시/자료_결제말려줘.pdf", "공개": f"synk.im/prompts 항목의 「PDF로 받기」({PDF})"},
    "시험": {"이름": "완전 초보 개편 11-27", "갈래": "전후"},
    "원본": {"주소": "https://www.youtube.com/shorts/Y3yGF1xhYTg", "갈래": "같은분야", "뼈대": "오마주.json"},
    "목소리": f"{REL}/음성/범수",
    "길이": f"{LEN}초(인스타 판) · {LEN_POST}초(게시글판 — 자료 안내 말만 다름), 끝 2.2초는 고정 엔딩",
    "0초 훅": "0프레임부터 밤 책상의 펠트 몽글이가 파란 단추가 뜬 펠트 휴대폰으로 신나 뛰어가는 영상 위에 손글씨 「대답이 정반대」 · 실제 상품 화면 띠(최저 1,469,000원 · 최저가 구매하기) · 좌우 두 답 「그냥 물으면 / 무난한 선택」 ↔ 0.55초 「쓰임 붙여 물으면 / 47만 원 넘김」(버터), 2.05초 구매 단추에 테",
    "끝줄": ["질문 틀은, 댓글에 말려 남기시면 PDF로 드려요.", "사지 말아야 할 / 이유 세 개만 / 실제로 보낸 그 줄 / 댓글에 「말려」 / PDF로 드려요 / AI로 만드는 건, yuhobuilds에서"],
    "끝줄_게시글판": ["질문 틀은, 게시글 주소에서 PDF로 받으세요.", "사지 말아야 할 / 이유 세 개만 / 실제로 보낸 그 줄 / 게시글 주소에서 / PDF로 받으세요 / AI로 만드는 건, yuhobuilds에서"],
    "최종본": [f"{REL}/최종.mp4", f"{REL}/최종_게시글판.mp4"],
    "판": [
        {"계정": "yuhobuilds-instagram", "파일": f"{REL}/최종.mp4", "시각": f"{SLOT}T21:00+09:00", "게시글": f"{REL}/게시/게시글.md", "훅": "A", "원고": f"{REL}/게시/01-yuhobuilds-instagram/원고.json", "AI표시": True},
        {"계정": "yuhobuilds-youtube", "파일": f"{REL}/최종_게시글판.mp4", "시각": f"{SLOT}T21:00+09:00", "게시글": f"{REL}/게시/게시글.md", "훅": "A", "원고": f"{REL}/게시/02-yuhobuilds-youtube/원고.json", "AI표시": True},
        {"계정": "yuhobuilds-linkedin", "파일": f"{REL}/최종_게시글판.mp4", "시각": f"{LI_SLOT}T21:00+09:00", "게시글": f"{REL}/게시/게시글.md", "훅": "A", "원고": f"{REL}/게시/05-yuhobuilds-linkedin/원고.json", "AI표시": True},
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
    "AI 표시": "켬(목소리가 AI — 범수 · 몽글이 그림과 영상이 AI · 큰 손글씨가 AI 그림)",
    "미룰편": [],
    "화면캡처": {
        "까닭": "실제 화면은 2026-12-04 클로드 웹 시크릿 대화(휴대폰 폭 430px · 기록 · 메모리에 남지 않아 계정 이름 없음)와 다나와 휴대폰 상품 화면(로그인 없이 읽음)의 캡처 그대로다(시안/실험/ · 시안/재료모으기.py). 버터 테 · 위 손글씨만 우리가 얹었다. 쓰임과 예산은 예시로 적었고 화면에 「예시로 적은 쓰임과 예산」을 함께 보인다.",
        "구간": timeline['캡처구간'],
    },
    "영상크레딧": old.get("영상크레딧", {}),
    "남은위험": old.get("남은위험", []),
    "최종본판단": {
        "end-card@2.2": "고정 엔딩",
        "end-card@2.1": "yuhobuilds 고정 엔딩(2.2초)이다. 앞 0.2초는 자료 안내 칸이 위에 남아 있어 2.1초로 재어졌다.",
        "end-card@2.0": "yuhobuilds 고정 엔딩(2.2초)이다. 앞 0.2초는 자료 안내 칸이 위에 남아 있어 2.0초로 재어졌다.",
    },
    "작업실등록": old.get("작업실등록", False),
}
for k in ("검사", "음악꺼짐판단", "바탕소리판단", "화면글판단", "최종본판단더", "맹검조치", "끝판단"):
    if k in old: prep[k] = old[k]
w(prep_path, prep)
print('ok')
