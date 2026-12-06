# Y111 게시 묶음(12-05) — 판별 원고 · 게시글 · 티스토리 · 자막 · 준비.json을 한 번에 쓴다. 글은 이 파일에서 고치고 다시 돌린다.
#   python -I -X utf8 시안/게시묶음쓰기.py   (편 폴더에서)
# 시각은 remotion/src/ig/timeline.ts의 VO · LEN과 같은 값을 아래 TL에 둔다(렌더를 바꾸면 함께 고친다).
import json, os
import subprocess
import tempfile
EP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REL = 'docs/마케팅/yuhobuilds_팔이자랐다_20261205'
G = os.path.join(EP, '게시')
ID = 'armless-character-motion'
URL = f'https://synk.im/prompts/#{ID}'
PDF = f'https://synk.im/prompts/pdf/{ID}.pdf'
SLOT = '2026-12-09'
LI_SLOT = '2026-12-12'
TL = json.load(open(os.path.join(EP, '시안', '_시간.json'), encoding='utf-8'))

def w(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if isinstance(obj, str):
        open(path, 'w', encoding='utf-8', newline='\n').write(obj)
    else:
        open(path, 'w', encoding='utf-8', newline='\n').write(json.dumps(obj, ensure_ascii=False, indent=2) + '\n')

know = (
    "먼저 알아 둘 것\n"
    "- 2026년 12월 4일 저희 캐릭터 몽글이로 AI 영상을 만들다 실제로 겪은 일이에요. 화면의 몽글이는 모두 그때 받은 영상 그대로예요\n"
    "- 「팔 · 다리 · 손 없음, 몸에서 아무것도 자라지 않음」을 넣고 만든 네 개 가운데 둘에 팔이 붙었어요(하나는 만들기 실패)\n"
    "- 「몸 전체를 좌우로 세 번 저어」로 바꾼 영상은 팔 없이 고개를 저었어요. 그 뒤에 적은 「휴대폰 앞에서 몸으로 가리기」는 하지 않았어요\n"
    "- 11월 25일~12월 4일 저희 몽글 영상 기록에서 팔이나 다리가 돋은 영상은 여덟 개예요. 몽글이와 큰 손글씨, 목소리는 AI로 만들었어요"
)
body = (
    "팔 없는 몽글이에게 「휴대폰 앞에서 결제 단추를 몸으로 막아」라고 AI 영상을 시켰더니, 내려앉는 순간 몸에 팔이 붙어 오히려 결제 단추를 눌렀어요. "
    "「아무것도 만지지 마」까지 더해도 또 팔이 나왔고요.\n\n"
    "막는 대신 「고개를 좌우로 세 번 저어(안 돼)」로 바꾸자 팔 없이 고개만 저었어요. 팔 없는 캐릭터엔 하지 말 것보다 몸으로 하는 동작을 먼저 적어야 했어요."
)
insta = {
    "id": "01-yuhobuilds-instagram", "brand": "yuhobuilds", "language": "ko", "audioLanguage": "ko", "alteredContent": True, "madeForKids": False,
    "_비고": "올라가는 글의 정본. 사람이 읽는 판은 ../게시글.md. 영상은 최종.mp4(자료 안내 말 「동작 바꿔 쓰기 표는, 댓글에 팔 남기시면 PDF로 드려요」). 키워드 DM 「팔」은 PDF 주소와 항목 주소를 보낸다. 등록은 게시 뒤다.",
    "platform": "instagram", "account": "@yuhobuilds", "format": "reels",
    "caption": "결제 막으랬더니 팔이 자라서 눌러 버렸어요 👇\n\n" + body + "\n\n" + know +
               f"\n\n댓글에 「팔」이라고 남겨 주세요. 동작 바꿔 쓰기 표, 함께 붙이는 캐릭터 문장, 받은 영상 확인 순서를 PDF로 DM 보내 드려요.\n\n#AI영상 #AI활용 #AI초보 #캐릭터 #몽글\n\n캐릭터 AI 영상 자료 {URL}",
    "dm": {
        "account_id": "17841431575383549",
        "title": "팔 없는 캐릭터 AI 영상, 동작 바꿔 쓰기 표",
        "keyword": "팔",
        "message": f"「팔」 남겨 주셔서 고마워요! 팔 없는 캐릭터를 AI 영상으로 움직일 때 쓰는 자료예요.\nPDF(동작 바꿔 쓰기 표, 함께 붙이는 캐릭터 문장, 받은 영상 확인 순서): {PDF}\n항목 주소: {URL}\n자동으로 보낸 메시지예요. 그만 받으려면 “중단”이라고 보내 주세요.",
        "duration_mode": "evergreen", "ends_at": None,
        "resource": {"kind": "url", "folder_id": "1a_7-bLI1v0r9kFnMFe8yRUiZJrDvLjfo", "library_root": "1aavZGSCHjV1dOgM_z5NUgq2V_rMQJkph", "url": "https://synk.im/prompts/"},
        "opening_mode": "resource",
        "public_reply_text": "DM으로 자료 보내 드렸어요 🙌 안 보이면 메시지 요청함을 확인해 주세요!",
    },
}
yt = {
    "id": "02-yuhobuilds-youtube", "brand": "yuhobuilds", "language": "ko", "audioLanguage": "ko", "alteredContent": True, "madeForKids": False,
    "_비고": "올라가는 글의 정본. 사람이 읽는 판은 ../게시글.md. 키워드 DM 없음 — 받는 길은 설명란과 고정 댓글의 주소 하나다. 영상은 자료 안내 말이 「동작 바꿔 쓰기 표는, 게시글 주소에서 PDF로 받으세요」인 최종_게시글판.mp4다.",
    "platform": "youtube", "account": "@yuhobuilds", "format": "shorts",
    "title": "팔 없는 캐릭터에 결제 막으랬더니 팔이 자라서 눌렀다 #Shorts",
    "caption": body + "\n\n" + know + f"\n\n동작 바꿔 쓰기 표와 캐릭터 문장, 받은 영상 확인 순서, PDF: {URL}\n\n#AI영상 #AI활용 #캐릭터 #Shorts",
    "pinnedComment": f"동작 바꿔 쓰기 표와 캐릭터 문장, PDF: {URL}\nAI 영상 만들다 팔다리가 이상하게 붙은 적 있으세요?",
}
li = {
    "id": "05-yuhobuilds-linkedin", "brand": "yuhobuilds", "language": "ko", "audioLanguage": "ko", "alteredContent": True, "madeForKids": False,
    "_비고": "올라가는 글의 정본. 사람이 읽는 판은 ../게시글.md. 키워드 DM · 고정 댓글 약속 없음. 영상은 최종_게시글판.mp4.",
    "platform": "linkedin", "account": "양유호", "format": "video-post",
    "caption": (
        "팔이 없는 저희 캐릭터를 사진 한 장으로 AI 영상을 만들다 겪은 일입니다. 「휴대폰 앞에서 결제 단추를 몸으로 막는다」는 장면을 시켰고, 캐릭터 설명에는 「팔 · 다리 · 손이 없고 몸에서 아무것도 자라지 않는다」를 넣었습니다.\n\n"
        "네 번 가운데 두 번은 내려앉는 순간 몸에 팔이 붙어 오히려 단추를 눌렀습니다. 「아무것도 휴대폰에 닿지 않는다」를 더해도 같았고, 한 번은 만들기에 실패했습니다. "
        "동작을 「몸 전체를 좌우로 세 번 단호하게 젓는다」로 바꾼 판은 팔 없이 고개를 저었습니다. 11월 25일부터 12월 4일까지 저희 기록에서 팔이나 다리가 돋은 영상은 여덟 개였습니다.\n\n"
        "배운 것: 금지 문장은 동작을 이기지 못했습니다. 손이 있어야 하는 동사(막다 · 누르다 · 잡다)를 쓰면 모델이 손을 만들어 냅니다. 할 수 있는 동작을 몸으로 적는 편이 먼저였습니다.\n\n"
        f"동작 바꿔 쓰기 표와 캐릭터 문장, 받은 영상 확인 순서를 PDF로 정리했습니다.\n{URL}\n\n"
        "캐릭터와 큰 손글씨, 목소리는 AI로 만들었습니다.\n\n"
        "여러분은 AI 영상에서 원하지 않는 것이 생길 때 어떻게 막으십니까?"
    ),
}
threads = (
    "결제 막으랬더니 팔이 자라서 눌러 버렸어요.\n\n"
    "팔 없는 몽글이에게 「결제 단추를 몸으로 막아」를 시켰더니 몸에 팔이 붙었어요. 「팔 없음」 · 「만지지 마」를 적어도 또 팔. 「고개를 세 번 저어」로 바꾸자 팔 없이 고개만 저었어요.\n\n"
    f"동작 바꿔 쓰기 표, PDF: {URL}\n\n"
    "AI 영상 만들다 팔다리가 이상하게 붙은 적 있으세요?"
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

w(os.path.join(G, '게시글.md'), f"""# 게시글 — 팔 없는 캐릭터에 결제 막으랬더니 팔이 자랐다(슬롯 2026-12-09(수) 21:00)

> 사람이 읽는 판이다. 올라가는 글의 정본은 판마다 `원고.json`(스레드는 `원고.txt`)이다.

## 인스타 @yuhobuilds(최종.mp4 · 키워드 DM 「팔」)

[01-yuhobuilds-instagram/원고.json](01-yuhobuilds-instagram/원고.json)의 caption. 첫 줄은 「결제 막으랬더니 팔이 자라서 눌러 버렸어요 👇」이다. 댓글로 자료를 신청하는 방법에 이어 본문 끝에 캐릭터 AI 영상 자료와 SHIFT 체험 주소를 둔다. DM은 PDF 주소와 항목 주소를 보내고, 게시 뒤 등록한다.

## 유튜브 @yuhobuilds(최종_게시글판.mp4)

제목 「{yt['title']}」. 설명란에 겪은 일과 먼저 알아 둘 것, 자료 주소와 SHIFT 체험 주소를 적는다. 고정 댓글에서도 자료를 받을 수 있다([02-yuhobuilds-youtube/원고.json](02-yuhobuilds-youtube/원고.json)).

## 스레드 @yuhobuilds(최종_게시글판.mp4)

[06-yuhobuilds-threads/원고.txt](06-yuhobuilds-threads/원고.txt).

## 링크드인(최종_게시글판.mp4 · {LI_SLOT})

[05-yuhobuilds-linkedin/원고.json](05-yuhobuilds-linkedin/원고.json).

## 티스토리(12-09 21:30)

[티스토리.md](티스토리.md). 〔유튜브 쇼츠〕 칸은 영상이 나간 뒤 21:38 작업이 넣는다.
""")

w(os.path.join(G, '티스토리.md'), f"""# Tistory(yuhobuilds.tistory.com) 적용기 원고 — 팔 없는 캐릭터에 결제 막으랬더니 팔이 자랐다(2026-12-05 만듦 · 슬롯 2026-12-09 21:30)

> 올리기는 그날 21:30 예약 발행이고, 〔유튜브 쇼츠〕 자리는 영상이 나간 뒤 21:38 작업이 영상 칸으로 바꾼다.

**제목**

팔 없는 캐릭터에게 「결제 단추를 막아」라고 AI 영상을 시켰더니 팔이 자라서 눌렀다 — 「하지 마」보다 몸으로 하는 동작

**카테고리**

막힌 문제 해결

**본문**

저희 캐릭터 몽글이는 팔도 다리도 없는 펠트 인형입니다. 2026년 12월 4일, 이 몽글이가 휴대폰의 파란 결제 단추를 몸으로 막는 장면을 사진 한 장으로 AI 영상을 만들다 웃지 못할 일이 생겼습니다.

〔유튜브 쇼츠〕

## 「팔 없음」을 적어도 팔이 붙었다

캐릭터 설명에는 처음부터 이렇게 넣었습니다(실제로는 영어로 넣었습니다).

```
몽글이는 팔 · 다리 · 손 · 목이 없어요. 몸에서 아무것도 자라지 않아요. 몸 전체를 기울이고, 눌리고, 늘어나고, 통통 튀는 것으로만 움직여요.
```

그리고 동작은 「휴대폰 앞으로 뛰어가 화면 아래쪽에 몸을 납작 붙여 파란 단추를 가리고 지킨다」였습니다. 받은 영상에서 몽글이는 휴대폰 앞에 내려앉는 순간 몸에 팔이 붙어, 막으라던 결제 단추를 오히려 눌렀습니다. 「휴대폰에 아무것도 닿지 않는다 · 만지지도 누르지도 않는다」를 더해 다시 만들었는데 또 팔이 나왔습니다. 한 번은 만들기에 실패해 크레딧이 돌아왔습니다.

## 다른 날 영상에서도

혹시 이번만 그런가 싶어 11월 25일부터 12월 4일까지 저희 몽글 영상 기록을 세어 보니, 팔이나 다리가 돋은 영상이 여덟 개였습니다. 버스 정류장에 폴짝 내려앉으라고 하면 밑단 아래로 다리 둘이 돋고, 웃으라고 하면 몸 양옆에 팔 같은 혹이 생기는 식이었습니다.

## 동작을 몸으로 바꿨더니

네 번째에는 「막아」를 앞에 두지 않고, 「얼굴을 카메라로 돌리고 몸 전체를 좌우로 세 번 단호하게 젓는다(안 돼)」를 먼저 적었습니다. 이 영상은 팔 없이 고개를 저었습니다. 그 뒤에 적은 「휴대폰 앞에서 몸으로 단추 가리기」는 하지 않고 제자리에서 뛰었지만, 결제를 말리는 장면으로는 고개 젓기면 충분했습니다. 11월 27일에도 「내려앉는다」에서 다리가 돋은 영상을 「내려앉은 뒤 밑단이 땅에 붙고 몸만 기울인다」로 바꿔 다리 없이 받았습니다.

## 정리

- 「막다 · 지키다 · 누르다 · 잡다 · 가리키다」처럼 손이 있어야 하는 말을 쓰면, 금지 문장을 붙여도 손이 생겼습니다.
- 그 자리를 몸 전체로 하는 동작(고개를 젓는다 · 몸을 기울인다 · 밑단이 바닥에 붙은 채 미끄러진다)으로 바꿔 적습니다.
- 받은 영상은 0.5초마다 멈춰 몸 옆과 밑단을 봅니다. 저희 영상은 내려앉는 한 장(1.08초)에서 팔이 붙었습니다.

## 자료

동작 바꿔 쓰기 표, 함께 붙이는 캐릭터 문장, 받은 영상 확인 순서를 PDF로 정리했습니다.
{URL}

몽글이와 큰 손글씨, 목소리는 AI로 만들었습니다.
""")

# 자막
def srt(lines):
    def ts(x):
        ms = round(x * 1000); h, ms = divmod(ms, 3600000); m, ms = divmod(ms, 60000); s, ms = divmod(ms, 1000)
        return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"
    return ''.join(f"{i + 1}\n{ts(a)} --> {ts(b)}\n{t}\n\n" for i, (a, b, t) in enumerate(lines))
vo = {}
for f in os.listdir(os.path.join(EP, '음성', '범수')):
    if f.endswith('.json') and f != 'vo.json':
        j = json.load(open(os.path.join(EP, '음성', '범수', f), encoding='utf-8')); vo[j['id']] = (j['dur'], j['text'])
at = TL['VO']
mid = [(at[k], at[k] + vo[k][0], vo[k][1]) for k in ['P1', 'V2', 'V3', 'V4', 'V5']]
LEN, LEN_POST = TL['LEN'], TL['LEN_POST']
end = (LEN - 2.2, LEN, 'AI로 만드는 건, yuhobuilds에서.')
endp = (LEN_POST - 2.2, LEN_POST, 'AI로 만드는 건, yuhobuilds에서.')
w(os.path.join(G, '말.srt'), srt(mid + [(at['P2'], at['P2'] + vo['P2'][0], vo['P2'][1]), end]))
w(os.path.join(G, '말_게시글판.srt'), srt(mid + [(at['P2'], at['P2'] + vo['P2G'][0], vo['P2G'][1]), endp]))

prep_path = os.path.join(G, '준비.json')
old = json.load(open(prep_path, encoding='utf-8')) if os.path.exists(prep_path) else {}
prep = {
    "브랜드": "yuhobuilds", "날짜": "2026-12-05", "슬롯": SLOT, "성격": "상시", "역할": "유입", "시한": None,
    "상태": old.get("상태", "제작 중"),
    "제목": "결제 막으랬더니 팔이 자라서 눌렀다 — 팔 없는 캐릭터 AI 영상, 「하지 마」보다 몸으로 하는 동작",
    "기획": f"{REL}/기획.md",
    "축": "② 실제 경험(12-04 반응 회복 개편)",
    "프롬프트": {"id": ID, "주소": URL, "본문": "docs/마케팅/맞춤도구/prompts/프롬프트.json"},
    "자료": {"본문": f"{REL}/게시/자료.json", "PDF": f"{REL}/게시/자료_팔이자랐다.pdf", "공개": f"synk.im/prompts 항목의 「PDF로 받기」({PDF})"},
    "원본": {"주소": "https://www.youtube.com/shorts/UzmsVkfKjbg", "갈래": "같은분야", "뼈대": "오마주.json"},
    "목소리": f"{REL}/음성/범수",
    "길이": f"{LEN}초(인스타 판) · {LEN_POST}초(게시글판 — 자료 안내 말만 다름), 끝 2.2초는 고정 엔딩",
    "0초 훅": TL['훅'],
    "끝줄": TL['끝줄'],
    "끝줄_게시글판": TL['끝줄_게시글판'],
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
    "AI 표시": "켬(목소리가 AI — 범수 · 몽글이 영상이 AI · 큰 손글씨가 AI 그림)",
    "미룰편": [],
    "영상크레딧": old.get("영상크레딧", {}),
    "남은위험": old.get("남은위험", []),
    "최종본판단": old.get("최종본판단", {
        "end-card@2.2": "고정 엔딩",
        "end-card@2.1": "yuhobuilds 고정 엔딩(2.2초)이다. 앞 0.2초는 자료 안내 칸이 위에 남아 있어 2.1초로 재어졌다.",
        "end-card@2.0": "yuhobuilds 고정 엔딩(2.2초)이다. 앞 0.2초는 자료 안내 칸이 위에 남아 있어 2.0초로 재어졌다.",
    }),
    "작업실등록": old.get("작업실등록", True),
}
for k in ("검사", "음악꺼짐판단", "바탕소리판단", "화면글판단", "맹검조치", "끝판단", "화면캡처"):
    if k in old: prep[k] = old[k]
w(prep_path, prep)
print('ok')
