"""지시문 문장과 낱말, 사람과 물건을 구분하는 어휘 규칙."""

import re


# ───────── 지시문 낱말 규칙(물건 반응 · 큰 물건 자율 움직임 · 실내 눈) — 꾸러미점검.py도 이 함수를 쓴다 ─────────
# 붙어 있는 종이류(쪽지 · 사진 · 포스터)가 저 혼자 떨리면 걸림. 잎 · 꽃잎 · 커튼 · 리본 · 깃발은 바깥 바람이면 자연스러워 주의만(실내 · 소리 반응이면 사람이 뺀다)
붙은물건 = r"(?:sticky[- ]notes?|notes?|post-?its?|papers?|pages?|photos?|polaroids?|letters?|envelopes?|posters?|stickers?|cards?|memos?)"
부드러운물건 = r"(?:leaves|petals?|curtains?|blinds?|flags?|ribbons?|towels?|tassels?|banners?|laundry|hair ties)"
반응물건 = rf"(?:{붙은물건}|{부드러운물건})"
소리원인 = re.compile(r"\b(?:knocks?|knocking|bangs?|thuds?|sounds?|noises?|vibrations?|footsteps|slam(?:s|med)?|rings?)\b", re.I)
반응동사 = (r"(?:flutters?|fluttering|trembles?|trembling|shivers?|shivering|quivers?|quivering|sways?|swaying|rustles?|rustling|shakes?|shaking|"
           r"vibrates?|vibrating|stirs?|stirring|flaps?|flapping|ripples?|rippling|wobbles?|wobbling|rattles?|rattling|twitches?|twitching|lifting and settling|lifts? and settles?)")
반응 = re.compile(rf"\b{반응물건}\b[^.;,()—–]{{0,45}}?\b{반응동사}\b", re.I)
반응_역 = re.compile(rf"\b(?:shaking|rattling|fluttering|stirring|lifting|rustling|ruffling|trembling|flapping)\b[^.;,()—–]{{0,30}}?\b{반응물건}\b", re.I)   # 「a knock … shaking the sticky notes」
신체 = re.compile(r"\b(?:hands?|fingers?|fingertips?|shoulders?|lips?|voice|chin|knees?|arms?|legs?|head|eyelids?|lashes|breath)\b", re.I)   # 「the letter … her hands tremble」은 사람이 떤다
반응_바람 = re.compile(rf"\b(?:wind|breeze|draft|draught|gust)s?\b[^.;]{{0,60}}?\b{반응물건}\b", re.I)
반응_한 = re.compile(r"(쪽지|종이|포스트잇|커튼|블라인드|낙엽|잎|꽃잎|깃발|사진|편지|포스터|리본)[은는이가의들]?[^.;,()]{0,20}(떨(?!어)|흔들|나부|펄럭|들썩|흩날|팔랑|파르르)")   # 「떨어짐」(떨어지다)은 떨림이 아니다
따옴 = re.compile(r"「[^」]*」|“[^”]*”|\"[^\"]*\"|'[^']*'")
# 11-13 B43 V9 「휴대폰이 자기 혼자 들썩이는거」: 진동은 영상 모델이 폰째 튀는 동작으로 그린다 — 폰 진동 · 울림은 소리 줄과 사람 반응으로만(점검표 38 · 원칙 4)
폰낱말 = r"(?:휴대폰|핸드폰|스마트폰|(?<!헤드)(?<!이어)폰)"   # 헤드폰 · 이어폰은 아니다
폰진동_한 = re.compile(폰낱말 + r"[은는이가의도]?[^.;,()]{0,20}?(부르르|진동(?:하|이 ?울|이 ?오)|떨(?!어)|들썩|덜덜|드르르)")
# 영어: 「the phone vibrates · buzzes · hops on the table」
폰진동 = re.compile(r"\b(?:phones?|smartphones?|cell ?phones?|mobiles?)\b[^.;,()—–]{0,40}?\b(?:vibrat\w*|buzz(?:es|ing)?|judders?|juddering|jitters?|jittering|trembles?|trembling|shakes?|shaking|rattles?|rattling|hops?|hopping|jumps?|jumping)\b", re.I)
소리줄_한 = re.compile(r"^\s*(?:소리|효과음|목소리)\s*[:：]")   # 한국어 소리 줄(「소리: 폰 진동 두 번」)은 화면 동작이 아니다
큰물건 = r"(?:doors?|gates?|windows?|drawers?|cupboards?|cabinets?|lids?|shutters?|hatch(?:es)?|panels?)"
자율동사 = (r"(?:opens?|opening|closes?|closing|shuts?|shutting|swings?|swinging|drifts?|drifting|creaks?|creaking|slides?|sliding|moves?|moving|"
           r"begins? to (?:swing|open|close|move)|starts? to (?:swing|open|close|move)|falls? (?:open|shut)|eases? (?:open|shut)|inches? (?:open|shut)|wider|more open|further open)")
# 동사는 물건 바로 뒤(부사 몇 개까지)에 와야 한다 — 「the floor under the door darkens as a shadow moves」처럼 다른 주어의 동사는 잡지 않는다(A7 오탐)
부사 = r"(?: (?:slowly|gently|quietly|suddenly|silently|slightly|again|then|now|finally|softly|itself|a little|a bit|further|more|wider|behind (?:her|him|them)|in front of (?:her|him|them)|beside (?:her|him|them)|to (?:her|his|their) (?:left|right)))*"
자율 = re.compile(rf"\b{큰물건}\b(?: (?:with|of|to|in|at|on|behind|beside|next to) [a-z' -]{{1,30}}?)?{부사}\s+{자율동사}\b", re.I)   # 「the door with the sticky notes drifts open」도
자율_한 = re.compile(r"(문|창문|창|서랍|뚜껑|셔터|대문|덧문)[이가은는]?\s*(?:조금 |살짝 |더 |천천히 )*(열|닫|움직|밀리|흔들|돌아)")
명시자율 = re.compile(r"\b(?:on its own|by itself|all by itself|of its own accord)\b|저절로|혼자서?\s*(?:열|닫|움직)|스스로", re.I)
자동문 = re.compile(r"\b(?:elevator|lift|subway|train|bus|automatic|sliding|revolving|garage|shutter|gate of the|turnstile)\b|엘리베이터|지하철|자동문|전철|버스", re.I)
지킴 = re.compile(rf"\b{큰물건}\b\s+(?:is|are|was|were|stays?|stayed|remains?|remained|hangs?|stands?|sits?|left|kept)\b[^.;,]{{0,24}}?\b(?:open|ajar|shut|closed|still|fixed|as it is|where it is|put|in place)\b"
                r"|\b(?:leaves?|leaving|holds?|holding|keeps?|keeping|props?|propping)\s+(?:the|it|a)?\s*" + 큰물건 + r"\b[^.;,]{0,10}\b(?:open|shut|closed|ajar)\b", re.I)
# 움직임을 부정하는 말에만 건다 — 「the door never opens」 · 「nothing on the door moves」 · 「stay perfectly still」은 지키는 말이고, 「opens without warning」의 without · 「still tremble」의 still은 아니다(11-09 Astra)
움직임부정 = re.compile(
    r"\b(?:never|not|no|nothing|none|neither|nor|doesn'?t|don'?t|won'?t|can'?t|cannot|without)\b[^.;,]{0,25}?\b(?:opens?|opening|closes?|closing|shuts?|swings?|swinging|drifts?|drifting|moves?|moving|movement|budges?|trembles?|trembling|flutters?|fluttering|shakes?|shaking|sways?|swaying|stirs?|stirring|rustles?|rustling|quivers?|shivers?|flaps?|ripples?|wobbles?|rattles?|falls?|lifts?)\b"
    r"|\b(?:stays?|stayed|remains?|remained|keeps?|kept|holds?|held|is|are|hangs?|hanging|sits?|lies?)\b[^.;,]{0,20}?\b(?:still|flat|fixed|in place|put|motionless|shut|closed|as it is|as they are|where it is|where they are|untouched|unmoved)\b"
    r"|움직이지 않|열리지 않|닫히지 않|흔들리지 않|떨리지 않|그대로|정지|고정|멈춰", re.I)
부정_한 = re.compile(r"않|안 |정지|고정|그대로|멈춰|움직이지|없")   # 한국어 메모(남길 것)용
# 행위자 — 손 · 사람이 실제로 문을 움직이는 말만(「her hand to knock」 · 「a hand's width」 같은 손 낱말만으로는 아니다, 11-09 Astra)
행위자 = re.compile(
    r"\bhand in\b|\bhands? (?:reach|reaches|push|pushes|pull|pulls|grip|grips|grab|grabs|hold|holds|open|opens|close|closes|come|comes|slip|slips|slide|slides|rest|rests|catch|catches|draw|draws|swing|swings|nudge|nudges)\b"
    r"|\b(?:fingers?|fingertips?|palms?|elbows?|shoulders?|knees?|foot|feet|boots?|sneakers?)\b[^.;]{0,20}\b(?:push|pull|nudge|kick|hold|press|catch|open|close|shove)"
    r"|\bhandle (?:turns?|turning|is turned|dips?|moves?|clicks?)\b|\b(?:latch|lock|bolt) (?:clicks?|turns?|slides?)\b"
    r"|\b(?:someone|a person|the person|the man|the woman|the child|the friend|the neighbou?r|the owner)\b[^.;]{0,40}\b(?:open|close|pull|push|shut|swing|slide)"
    r"|\b(?:she|he|they|[A-Z][a-z]+)\b[^.;]{0,50}?\b(?:opens?|closes?|shuts?|pulls?|pushes?|nudges?|kicks?|swings?|slides?|props?|holds?|draws?|tugs?)\b[^.;]{0,30}\b" + 큰물건
    + r"|\b(?:pulled|pushed|drawn|tugged|kicked|nudged|held|swung|slid|opened|closed|shut) (?:open|shut|closed|ajar|by|back|wide|inward|outward|aside)\b|\b(?:opened|closed|pushed|pulled) by\b"
    r"|손이|손으로|밀어|밀면|당겨|당기|잡아|잡고|누가|사람이|안에서 (?:열|밀|당)", re.I | re.M)
창밖 = re.compile(r"\b(?:outside|out the window|through the (?:window|glass|pane)|beyond the (?:glass|window)|past the window|outdoors|out there|on the street|in the street|across the street|roof(?:top)?s?|sky|off (?:her|his|their|the) (?:coat|shoulders?|hair|sleeves?|hat|scarf|bag))\b|창밖|밖에|바깥|하늘|털어", re.I)
소리줄표식 = re.compile(r"^\s*(?:SOUND|VOICE|AUDIO|MUSIC|SFX|AMBIENCE|CAMERA)\s*:", re.I)   # CAMERA 줄도 — 「a drone flies at the window in one unbroken move」는 창이 움직이는 게 아니다
명시실내 = re.compile(r"\bindoors?\b\s*[:：—-]|^\s*indoors?\b|^\s*(?:interior|inside the (?:flat|apartment|house|room|stairwell))\b\s*[:：—-]|실내\s*[:：]", re.I | re.M)   # 글이 스스로 「Indoors:」라고 밝힌 컷은 밝힌 실내


def 행위자있나(문맥, 물건):
    """그 물건(door · gate …)을 실제로 움직이는 손 · 사람 · 손잡이가 문맥(이 문장 + 앞 문장)에 있나 — 다른 물건을 당기는 손(「she pulls the drawer; the door swings shut」) ·
    문 아닌 데 쓴 손(「her hand pats the note」)은 행위자가 아니다(11-09 Astra · 아르곤)."""
    o = rf"(?:{물건}s?|it|them|handle|knob|latch|lock|bolt)"
    pats = [r"\bhand in\b", r"\bhands? (?:reach|reaches|come|comes|slip|slips|emerge|emerges)\b",
            rf"\b(?:hands?|fingers?|fingertips?|palms?|foot|feet|shoulders?|elbows?|knees?)\b[^.;]{{0,25}}?\b(?:push|pushes|pull|pulls|nudge|nudges|kick|kicks|hold|holds|press|presses|catch|catches|open|opens|close|closes|shove|shoves|swing|swings|draw|draws|grip|grips|grab|grabs)\b[^.;]{{0,20}}?\b{o}\b",
            r"\b(?:handle|knob|latch|lock|bolt)s? (?:turns?|turning|is turned|dips?|moves?|clicks?|rattles?)\b",
            rf"\b(?:she|he|they|someone|a person|the person|the man|the woman|the child|the friend|the neighbou?r|the owner|[A-Z][a-z]+)\b[^.;]{{0,50}}?\b(?:opens?|closes?|shuts?|pulls?|pushes?|nudges?|kicks?|swings?|slides?|props?|holds?|draws?|tugs?|turns?)\b[^.;]{{0,30}}?\b{o}\b",
            rf"\b{o}\b[^.;]{{0,20}}?\b(?:is|are|was|were|gets?) (?:pulled|pushed|drawn|tugged|kicked|nudged|held|swung|slid|opened|closed|shut)\b",
            r"\b(?:opened|closed|pushed|pulled|swung) by\b", r"손이|손으로|밀어|밀면|당겨|당기|잡아|잡고|누가|사람이|안에서 (?:열|밀|당)"]
    return any(re.search(p, 문맥, re.I) for p in pats)
실내낱말 = re.compile(r"\b(?:indoors?|inside the (?:flat|apartment|house|building|room|stairwell)|interior|stairwell|hallway|corridor|landing|apartment|living[- ]room|bed[- ]room|kitchen|office|classroom|lobby|elevator|basement|studio apartment|dorm[- ]room)\b"
                  r"|실내|계단참|복도|아파트 안|방 안|거실|부엌|사무실|교실|로비|엘리베이터|지하", re.I)
알갱이 = re.compile(r"\b(?:snow\w*|flakes?|sleet|hail(?:stones?)?|dust motes?|motes|particles?|petals?|confetti|embers?|ash(?:es)?|sparkles?|glitter|pollen|feathers?|fireflies|raindrops?)\b"
                 r"|\b(?:falls?|falling|drifts?|drifting|floats?|floating|swirls?|swirling|flutters?|fluttering|rains?|raining|snows?|snowing)\b[^.;,]{0,20}\b(?:down|through the air|in the air|around her|around him|from above|past)\b"
                 r"|눈송이|눈이 (?:내|날|떨어|흩)|먼지가? (?:날|떠)|꽃잎이 (?:떨어|날)|재가 날|비가 (?:내|오)", re.I)
알갱이부정 = re.compile(r"\b(?:no|nothing|never|not|without|free of|clear of|none)\b|\b(?:snow|rain|snowfall|rainfall|it) (?:has |had )?stop(?:s|ped)\b|없|않|안 |멈", re.I)   # 「she stops mid-step and snow falls」의 stops는 눈을 멈추는 말이 아니다(아르곤)
# 「Indoors: … nothing falls or drifts anywhere」처럼 실내에 떨어지는 것이 없다고 못 박은 줄
알갱이부정줄 = re.compile(r"\b(?:nothing|no|never|not|without|none)\b[^.;]{0,40}\b(?:falls?|falling|drifts?|drifting|floats?|floating|flakes?|snow\w*|dust|particles?|debris|in the air)\b"
                      r"|\b(?:air|stairwell|room|hallway)\b[^.;]{0,20}\b(?:clear|still|empty|clean)\b|아무것도 (?:떨어지|날리|떠다니)(?:지|거나)|공기(?:는|가)? 맑|눈(?:이|은) (?:없|오지 않|내리지 않)", re.I)
# 한국어 지시문(제미나이 앱 · Flow): 「실내이고 공기는 맑다, 아무것도 떠다니거나 떨어지지 않는다」도 그 한 줄이다(11-16 synkbrief 원생명단 동영상.json 13판 — 「떠다니지」만 받아 13판 모두 헛 주의)


# ───────── 켜진 불(점검표 61) · 닦는 컷(17) — 11-13 서울로 애니에서 둘 다 다시 굽게 만든 자리 ─────────
# 61: 「the blue deck lights twinkle」 한 줄에 Omni가 난간 등 열한 개를 한꺼번에 1초씩 두 번 껐다 켰다(3.9초에 바뀜 73번).
#     「once lit, no lamp ever goes dark, blinks or dims」로 다시 내자 바뀜 1번. 켜진 불은 켜진 채로 두고, 빛의 변화는 컷을 갈아서 만든다.
불빛 = (r"(?:lamps?|lights?|lighting|bulbs?|lanterns?|lamp[- ]?posts?|street ?lamps?|street ?lights?|neon(?: signs?| tubes?)?|LEDs?|"
       r"fairy lights?|deck lights?|railing lights?|window lights?|headlights?|tail ?lights?|candles?)")
깜빡동사 = (r"(?:twinkl(?:e|es|ing)|flicker(?:s|ing)?|blink(?:s|ing)?|wink(?:s|ing)?|puls(?:e|es|ing)|strobe[sd]?|"
          r"flash(?:es|ing)?|glimmer(?:s|ing)?|shimmer(?:s|ing)?|sputter(?:s|ing)?|gutter(?:s|ing)?|wax(?:es)? and wane[sd]?)")
깜빡 = re.compile(rf"\b{불빛}\b[^.;,()—–]{{0,45}}?\b{깜빡동사}\b", re.I)
깜빡_역 = re.compile(rf"\b{깜빡동사}\b[^.;,()—–]{{0,35}}?\b{불빛}\b", re.I)
깜빡_한 = re.compile(r"(등|불빛|가로등|조명|전구|네온|촛불)[은는이가들]?[^.;,()]{0,20}(반짝|깜빡|깜박|명멸|껐다 ?켜|꺼졌다 ?켜)")
깜빡부정 = re.compile(r"\b(?:no|never|nothing|without|none)\b[^.;]{0,40}\b(?:goes? dark|dims?|blinks?|flickers?|twinkles?|turns? off|switch(?:es)? off)\b"
                  r"|\b(?:steady|steadily|constant|constantly|unchanging|evenly|stays? lit|stay lit|remains? lit|hold(?:s)? (?:the )?same brightness)\b"
                  r"|꺼지지 않|반짝이지 않|깜빡이지 않|그대로 켜", re.I)
# 17: 시작 그림에 구운 물방울 · 얼룩은 와이퍼가 지나가도 그대로 남는다 — 닦인 자리가 맑아진다고 써야 모델이 지운다(11-13 유호님 「와이퍼에 물기가 안지워지고 그냥 통과하거든」).
닦기 = re.compile(r"\b(?:wipers?|windscreen wipers?|windshield wipers?|squeegees?|wipes? (?:across|over|away|clean)|rubs? (?:away|clean)|brushes? (?:away|off))\b|와이퍼|닦아|훔쳐", re.I)
닦인결과 = re.compile(r"\b(?:clear|clears?|cleared|clearing|clean|cleans?|cleaned|spotless|streak[- ]free|crystal|transparent|unobstructed)\b"
                  r"|\b(?:leav(?:es|ing)|reveal(?:s|ing)|open(?:s|ing) up)\b[^.;]{0,45}\b(?:band|arc|swath|strip|patch|view|glass|pane)\b"
                  r"|맑아|말끔|깨끗", re.I)


def 문장들(글):
    """마침표 · 물음표 · 줄바꿈으로 문장을 나눈다(지시문은 ACTION 한 줄에 세미콜론으로 사건을 잇는다 — 그래서 절은 따로 나눈다)."""
    return [s.strip() for s in re.split(r"(?<=[.!?。])\s+|\n+", 글) if s.strip()]


def 절들(문장):
    return [c.strip() for c in re.split(r"[;—–,()]| - ", 문장) if c.strip()]


def 지시문검사(글, 실내=None):
    """지시문 글 하나 → [(등급, 항목, 글)]. 실내: True · False · None(글에서 실내 낱말로 판단).
    물건(걸림): 쪽지 · 종이 · 커튼이 노크 · 바람에 반응(떨림 · 펄럭임)하거나, 문 · 창 · 서랍이 손 없이 열리고 닫힌다.
    실내(걸림): 실내 컷인데 눈 · 먼지 · 꽃잎이 떨어진다 · 떠다닌다. 실내(주의): 실내 컷인데 「아무것도 떨어지지 않는다」 한 줄이 없다."""
    out = []
    문장목록 = 문장들(글)
    # 실내: 컷순서 · --실내로 밝힌 컷과 글이 스스로 「Indoors:」라 밝힌 컷은 걸림. 낱말(corridor · apartment)로 짐작한 실내는 반쯤 열린 복도 · 옥상일 수 있어 주의만(11-09 시즌1 옆집 비 · 눈 컷 오탐)
    밝힌실내 = 실내 is True or (실내 is None and bool(명시실내.search(글)))
    짐작실내 = not 밝힌실내 and 실내 is None and bool(실내낱말.search(글))
    # 물건 규칙은 소리 · 목소리 줄(SOUND: · VOICE: — 줄 단위로 뺀다, 문장을 나눈 뒤가 아니라)에는 걸지 않는다 — 「the soft thud of the door shutting」은 소리 묘사다
    물건글 = "\n".join(l for l in 글.split("\n") if not 소리줄표식.match(l) and not 소리줄_한.match(l))
    물건문장 = 문장들(물건글)
    for si, s in enumerate(물건문장):
        문맥 = (물건문장[si - 1] + " " if si > 0 else "") + s   # 행위자는 이 문장과 바로 앞 문장에서(「she turns the brass knob. At 1.0 s the door swings open」)
        절목록 = 절들(s)
        for k, c in enumerate(절목록):
            if 지킴.search(c) or 움직임부정.search(c): continue
            물건m = re.search(rf"\b{큰물건}\b", c, re.I); 큰물건절 = bool(물건m or re.search(r"문|창|서랍|뚜껑", c))
            if 명시자율.search(c) and 큰물건절:
                out.append(("걸림", "물건", f"큰 물건이 저 혼자 움직인다 — 「{c[:90]}」(문 · 창은 손으로만 움직이고 그 뒤로 그대로 · 점검표 35 · 38)")); continue
            if 큰물건절 and (자동문.search(c) or (k > 0 and 자동문.search(절목록[k - 1]))): continue   # 엘리베이터 · 지하철 · 자동문은 저 혼자 닫히는 것이 맞다 — 그 절이나 바로 앞 절에 그 낱말이 있을 때만
            pm = 폰진동_한.search(c) or 폰진동.search(c)
            if pm and not 신체.search(c[pm.start():pm.end() + 14]):
                out.append(("걸림", "물건", f"휴대폰이 진동으로 떨린다 — 「{c[:90]}」(영상 모델은 폰째 들썩이게 그린다 · 진동은 소리 줄과 손 · 눈의 반응으로만, 화면 줄엔 「폰은 납작하게 붙어 한 번도 들리거나 흔들리지 않는다」 · 점검표 38)")); continue
            m = 반응.search(c) or 반응_역.search(c) or 반응_한.search(c) or 반응_바람.search(c)
            if m and 신체.search(c[m.start():m.end() + 14]): m = None   # 「the letter … her hands tremble」 · 「envelope from her shaking hand」는 사람
            if m:
                붙은 = bool(re.search(rf"\b{붙은물건}\b", c, re.I) or re.search(r"쪽지|종이|포스트잇|사진|편지|포스터", c))
                소리곁 = bool(소리원인.search(c) or (k > 0 and 소리원인.search(절목록[k - 1])))   # 소리 원인은 그 절이나 바로 앞 절에
                실내커튼 = bool(re.search(r"\b(?:curtains?|blinds?)\b|커튼|블라인드", c, re.I)) and (밝힌실내 or 짐작실내)
                if 붙은 or 소리곁 or 밝힌실내 or 실내커튼:
                    out.append(("걸림", "물건", f"물건이 소리 · 바람에 반응한다 — 「{c[:90]}」(반응은 사람으로만 · 물건은 정지 · 점검표 38)"))
                else:
                    out.append(("주의", "물건", f"잎 · 커튼 · 리본이 바람에 움직인다 — 「{c[:90]}」(바깥 바람이면 자연스럽다 · 실내거나 소리에 반응하는 것이면 뺀다 · 점검표 38)"))
                continue
            if 자율.search(c) or 자율_한.search(c):
                물건 = (물건m.group(0).lower().rstrip("s") if 물건m else "door")
                if not 행위자있나(문맥, 물건):
                    out.append(("걸림", "물건", f"큰 물건이 손 없이 움직인다 — 「{c[:90]}」(「몇 초에 어느 손이 잡아 당긴다」로 쓰거나 「문은 그대로」 · 점검표 35 · 38)"))
    if 밝힌실내 or 짐작실내:
        부정줄 = bool(알갱이부정줄.search(글))
        for s in 문장목록:
            for c in 절들(s):
                if not 알갱이.search(c): continue
                if 알갱이부정.search(c): 부정줄 = True; continue
                if 창밖.search(c): continue   # 창밖 · 바깥의 눈은 실내 공중이 아니다
                if 밝힌실내: out.append(("걸림", "실내", f"실내 컷에 떨어지는 · 떠다니는 것 — 「{c[:90]}」(실내는 「nothing falls or drifts」 · 그림의 공중 점도 지운다 · 점검표 37)"))
                else: out.append(("주의", "실내", f"실내 낱말이 있는 컷에 떨어지는 · 떠다니는 것 — 「{c[:90]}」(실내가 맞으면 뺀다 · 컷순서에 실내: true를 적으면 걸림으로 센다 · 점검표 37)"))
        if not 부정줄:
            out.append(("주의", "실내", "실내 컷인데 「Indoors: nothing falls or drifts anywhere」 같은 한 줄이 없다 — 그림의 작은 점을 모델이 눈 · 먼지로 움직인다(점검표 37)"))
    # 불빛(걸림): 켜진 등 · 불빛이 반짝인다 · 깜빡인다 — 모델이 등을 한꺼번에 껐다 켠다(점검표 61)
    for s in 문장목록:
        for c in 절들(s):
            if 깜빡부정.search(c):
                continue
            if 깜빡.search(c) or 깜빡_역.search(c) or 깜빡_한.search(c):
                out.append(("걸림", "불빛", f"켜진 불이 깜빡인다 — 「{c[:90]}」(켜진 불은 켜진 채로 — 「once lit, no lamp ever goes dark, blinks or dims」 · 점검표 61)"))
    # 닦기(주의): 와이퍼 · 손이 유리를 닦는데 닦인 자리가 맑아진다는 말이 없다 — 시작 그림에 구운 물방울이 그대로 남는다(점검표 17)
    if 닦기.search(글) and not 닦인결과.search(글):
        out.append(("주의", "닦기", "닦는 컷인데 닦인 자리가 맑아진다는 말이 없다 — 「each swing wipes the glass clear, leaving a clean band right behind the blade」처럼 결과를 쓴다(점검표 17)"))
    return out


def 남길것검사(글):
    """컷순서의 「남길 것 · line」처럼 한국어 메모에 물건 반응이 적혀 있으면 주의(「쪽지가 두 번 떨림」 — 옛 설계가 표에 남는다). 따옴표 안(쪽지 글 · 대사)은 보지 않는다."""
    글 = 따옴.sub(" ", 글)
    if (반응_한.search(글) or 자율_한.search(글)) and not 부정_한.search(글):
        return [("주의", "물건", f"표에 물건 반응이 적혀 있다 — 「{글[:60]}」(사람 반응으로 바꾸거나 지운다)")]
    return []


# ───────── 사람 연기 규칙(점검표 26) — 꾸러미점검.py도 사람지시문검사 · 판정보를 그대로 부른다(두 벌을 두지 않는다) ─────────
# 왜 여기: 11-07~10 영상 굽기 제출 115번 가운데 지시문 검사가 같은 문맥에서 돈 것은 많아야 10번이었다 — 어느 꾸러미에나 걸고 내기 도구가 스스로 부르게 한곳에 둔다.
# 11-10 네 번 다시 짬 — 이 자리에서 독립 검수 다섯 회차 연달아 큰 지적이 나왔다. 낱말을 더하면 미탐 · 오탐이 자리를 옮겼고(둘째 회), 「건너뛰는 갈래」를 두면 그 갈래로 샜고(셋째 회),
#   오탐을 줄이려고 넣은 「풀어 주는 갈래」가 곧 미탐 구멍이 됐다(넷째 · 다섯째 회 — 앞 절의 물건 따라가기 · 잠깐 예외 · 꾸밈 자리의 still · 「too … to」 부정 · 줄 잇기 · 소문자 줄 안 라벨 ·
#   물건의 부분 · 증거 좁히기). 실물에 없는 오탐을 고치려던 갈래는 모두 걷었다. 계약은 이렇다:
#   ① 정지 말(정지낱말 목록)은 어느 판 · 어느 칸에서든 걸린다. 지나가는 것은 ②의 목록뿐이다.
#   ② 풀어 주는 갈래(더하지 않는다 — 실물 지시문이 잘못 걸릴 때만, tests의 「걸려야」 묶음과 사본 변이 시험을 함께 돌려 더한다):
#      가. 바로 부정한 말(never holds still · nothing in the frame is ever perfectly still — 부정어와 정지 낱말 사이에 다른 동사가 끼면 부정이 아니다)
#      나. 그 절에 드러난 주어가 아는 물건 덩이(the can and every sticky note stay still) — 쉼표 나열에 사람이 끼면 사람이다
#      다. 동사가 있는 절 뒤에 접속사로 이은 물건 주어(she lifts the cup and the can stays still) · 「with + 물건」
#      라. it이 가리키는 물건(동물 · 아기 · 캐릭터가 가까이 없을 때)
#      마. 아는 물건 이름씨를 꾸미는 frozen · motionless(a frozen dumpling) — 뒤에 「of + 사람」이 오면 사람이고, 장면 낱말이면 장면 전체다
#      바. 입술의 barely moving(말하는 결) · 따옴표 안의 한국어(대사) · freezing + 날씨
#      사. 사람 없는 판(인물 []이거나, 표가 없고 사람 기척이 전혀 없는 판)에서만: 장면 전체를 멈추는 말(Nothing moves · everything is still · the whole scene …) ·
#          앞 절의 물건을 받는 주어 없는 절과 they
#   ③ 칸: 연기 글(ACTION · WHO · SHOT 줄의 글 · 모르는 라벨 줄 · ACTION 칸 없는 글의 본문)은 ②대로 — 모르는 낱말 · 이름 · they · 주어 없는 절은 사람이다.
#      곁 칸(LOOK · NOTE · PHYSICS · PROPS · 머리 글 …)은 드러난 모르는 주어만 물건으로 봐 준다(PHYSICS: the odd gizmo stays still) — 사람 주어 · 주어 없는 절 · they · 장면 전체는 건다.
#      카메라 칸(CAMERA · FRAME)은 주어 없는 정지 말(almost still)과 「no other movement」까지 카메라의 것으로 본다. 칸은 라벨에서 다음 라벨까지다(줄 머리 라벨과 대문자 줄 안 라벨).
#   ④ 사람 판(→ ACTION 칸 · 사람의 박자를 요구): 컷표 그 컷의 「인물」이 먼저 정한다. 인물이 []여도 확실한 증거(she · he · 확실한 사람 낱말 · they/model + 산 것만 하는 동사)가 있으면
#      「표 어긋남」으로 걸고 사람 판으로 본다. 표가 없는 판은 약한 증거(model · speaker 같은 낱말 · 이름 + 연기 동사 · WHO 칸)도 본다 — 틀리면 인물 []로 밝힌다.
#      증거는 없고 기척(이름일 수 있는 낱말 · 몸 낱말 · model 같은 낱말)만 있는 판은 박자를 요구하지 않을 뿐, 정지 말은 사람 판처럼 본다(이름만 쓴 판이 새지 않게).
#   ⑤ 박자는 「몇 초에 누가」 — 범위는 한 박자, 길이 · 판 길이 · 나이와 물건 · 날씨가 주어인 문장의 박자는 세지 않는다. 컷표에 이어진 인물 판은 둘 이상.
#   ⑥ 소리만 쓰는 판(_순서.json 「방식」: 「목소리 판」 · 「소리만」: true)과 프리비즈 판만 통째로 건너뛴다 — 둘 다 판 목록에 밝힌 판이다.
#   자리 · 자세 · 모양을 지키라는 말(stay where they are · stays seated … she does not stand up · stays rigid)은 정지 말이 아니다(넣었다가 실물이 잘못 걸려 뺐다).
#   정지 말 목록은 닫힌 목록이 아니다 — 못 잡는 말은 정지낱말에, 물건으로 읽혀야 할 낱말은 _물건에 더한다. 알려진 한계는 docs/마케팅/제작양식/영상작업_진단_20261110.md.
아는라벨 = ("ACTION", "CAMERA", "LOOK", "SOUND", "VOICE", "WHO", "LIGHT", "SETTING", "PLACE", "PROPS", "PHYSICS", "NOT", "OUTFIT", "PRODUCT", "TEXT", "MOMENT", "FRAME", "PALETTE",
            "GRADE", "INDOORS", "OUTDOORS", "AUDIO", "MUSIC", "SFX", "AMBIENCE", "NOTE")
# 줄 머리 라벨: 대문자 낱말 하나~넷(「ACTION:」 · 「CLEAR UMBRELLA:」 · 「YUNA:」 · 「HARIN_FACE:」 · 「MOM50:」)이나 아는 낱말(「Indoors:」 · 「Camera:」 · 「Action:」), 「SHOT 1 (0–2 s)」, 한글 이름 줄(「유나:」)
_줄라벨 = re.compile(r"^[ \t]*(?:(SHOT \d+)\b|((?:[A-Z][A-Z0-9_'’\-]*(?: [A-Z][A-Z0-9_'’\-]*){0,3})|(?i:action|camera|look|sound|voice|who|light|setting|place|props|physics|indoors|outdoors|note)|[가-힣]{1,8})"
                   r"[ \t]*(?:\([^)\n]{0,40}\))?[ \t]*:)", re.M)
# 줄 안 라벨: 두 샷을 한 줄에 쓴 판(「SHOT 1 (0–2 s) begins … ACTION: … CAMERA: …」). 대문자 라벨만 읽는다 — 문장 끝 뒤의 「Camera:」 · 「Note:」까지 읽으면
#   ACTION 안의 정지 말이 그 뒤로 숨는다(다섯째 검수: 「… she looks up. Sound: a soft click. Then stands perfectly still to the end.」)
_줄안라벨 = re.compile(r"(?<![A-Za-z])(?:(SHOT \d+)(?=[ \t]*\()|(ACTION|CAMERA|LOOK|SOUND|VOICE|WHO|PHYSICS|PROPS|NOTE|INDOORS|Indoors)[ \t]*:)")
첫장줄 = re.compile(r"@이미지 \d+ is the exact (?:first|last) frame[^.\n]*(?:\.|\n|$)")   # 첫 장 · 끝 장 고정 줄(「… same people and animals …」은 사람이 나온다는 말이 아니다)
시작그대로 = re.compile(r"start(?:s|ing)? from it unchanged", re.I)   # 「@이미지 1 is the exact first frame … start from it unchanged」가 사람을 붙들었다(11-07 m2v 실측 0.04 · 0.07)


def 칸들(글):
    """지시문 → [(라벨, 글)] 차례대로. 첫 라벨 앞(머리)의 라벨은 ""이다. 라벨은 대문자로 맞춘다(「Indoors」 → 「INDOORS」, 「SHOT 2」)."""
    자리 = {}
    for m in _줄라벨.finditer(글):
        g = 1 if m.group(1) else 2
        자리[m.start(g)] = (m.group(g).upper(), m.end())
    for m in _줄안라벨.finditer(글):
        g = 1 if m.group(1) else 2
        자리.setdefault(m.start(g), (m.group(g).upper(), m.end()))
    out, 이름, 끝 = [], "", 0
    for s in sorted(자리):
        if s < 끝: continue
        out.append((이름, 글[끝:s])); 이름, 끝 = 자리[s]
    out.append((이름, 글[끝:]))
    return [(a, b) for a, b in out if a or b.strip()]


def 연기글(글, 칸=None):
    """ACTION 칸의 글(여러 샷이면 SHOT마다의 ACTION을 이어서) — 다음 라벨(줄 머리 · 줄 안)에서 끊는다."""
    return " ".join(t.strip() for l, t in (칸들(글) if 칸 is None else 칸) if l == "ACTION")


# ── 낱말 묶음 ──
_사람명사 = (r"(?:wom[ae]n|m[ae]n|girls?|boys?|persons?|people|models?|actors?|actress(?:es)?|child(?:ren)?|kids?|bab(?:y|ies)|toddlers?|teen(?:ager)?s?|adults?|mothers?|fathers?|mom|mum|dad|parents?|"
          r"couples?|famil(?:y|ies)|workers?|customers?|students?|friends?|neighbou?rs?|crowds?|staff|clerks?|drivers?|passers?-?by|guests?|idols?|runners?|dancers?|singers?|teachers?|chefs?|baristas?|"
          r"employees?|colleagues?|boss(?:es)?|cashiers?|strangers?|lady|ladies|gentlem[ae]n|guys?|husbands?|wife|wives|sons?|daughters?|brothers?|sisters?|grand(?:ma|pa|mother|father|parents?)|"
          r"officers?|soldiers?|doctors?|nurses?|everyone|everybody|anyone|anybody|someone|somebody|companions?|interviewers?|presenters?|diners?|commuters?|passengers?|pedestrians?|"
          r"athletes?|cyclists?|shoppers?|bystanders?|onlookers?|twins?|teammates?|crew|speakers?|listeners?|visitors?|performers?|riders?|skaters?|assistants?|owners?|guards?|vloggers?|barbers?|"
          r"receptionists?|waiters?|waitress(?:es)?|monks?|photographers?|cooks?|vendors?|couriers?|bartenders?|managers?|engineers?|technicians?|farmers?|painters?|musicians?|drummers?|guitarists?|"
          r"pianists?|operators?|hosts?|hostess(?:es)?|pilots?|sailors?|firefighters?|villagers?|tourists?|travell?ers?|hikers?|swimmers?|surfers?|climbers?|"
          r"brides?|grooms?|florists?|bakers?|butchers?|tailors?|janitors?|gardeners?|fisherm[ae]n|shopkeepers?|librarians?|lifeguards?|referees?|gamers?|streamers?|influencers?|stylists?|hairdressers?|"
          r"pharmacists?|scientists?|researchers?|programmers?|interns?|trainees?|elders?|aunts?|uncles?|cousins?|nieces?|nephews?|boyfriends?|girlfriends?|roommates?|classmates?|schoolgirls?|schoolboys?|"
          r"professors?|tutors?|priests?|nuns?|detectives?|thie(?:f|ves)|lawyers?|reporters?|journalists?|writers?|artists?|carpenters?|plumbers?|electricians?|mechanic|welders?|builders?|maids?|"
          r"nann(?:y|ies)|caregivers?|skiers?|golfers?|divers?|announcers?|infants?|newborns?|youths?|widows?|orphans?|citizens?|protesters?|volunteers?|spectators?|designers?|humans?|"
          r"salesm[ae]n|businessm[ae]n|businesswom[ae]n|policem[ae]n|policewom[ae]n|postm[ae]n|firem[ae]n|cameram[ae]n|craftsm[ae]n)")
# 물건으로도 읽히는 사람 낱말 — 물건을 꾸미거나(「passenger door」) 물건의 이름(「wheel guard」 · 「portable speaker」 · 「the new model」)으로도 쓴다.
#   표가 없는 판의 약한 증거로만 본다(인물 []의 표 어긋남은 걸지 않는다)
_약한명사 = r"(?:models?|speakers?|guards?|passengers?|assistants?|hosts?|operators?|pilots?|cooks?)"
# 사람을 가리키는 촬영 말 — 주어 판정에서만 사람으로 본다(「Keep the subject perfectly still」 · 「the talent holds still」). 사람이 나온다는 증거로는 쓰지 않는다
_가리킴명사 = r"(?:subjects?|talents?|protagonists?|mascots?)"
_동물명사 = r"(?:dogs?|cats?|pupp(?:y|ies)|kittens?|pets?|animals?|birds?)"
_몸명사 = (r"(?:hands?|fingers?|fingertips?|thumbs?|palms?|fists?|faces?|eyes?|eyelids?|heads?|bod(?:y|ies)|lips|mouths?|shoulders?|arms?|elbows?|wrists?|legs?|knees?|feet|foot|toes?|hair|backs?|"
         r"chests?|necks?|cheeks?|chins?|jaws?|(?:eye)?brows?|foreheads?|torsos?|hips?|waists?|expressions?|gazes?|smiles?|stares?|poses?|postures?|figures?|silhouettes?)")
_대명사 = r"(?:she|he|her|hers|his|him|they|them|their|theirs|herself|himself|we|us|our|you|your)"
# 판의 상태는 셋이다(11-10 다섯째 검수 뒤):
#   사람 판(→ ACTION 칸 · 박자를 요구한다) — 확실한 증거(she · he · her · his · him · 확실한 사람 낱말 · they/model + 산 것만 하는 동사), 표가 없으면 약한 증거(model · 이름 + 동사 · WHO 칸)도.
#   사람 없는 판(→ 장면 전체를 멈추는 말 · 주어 없는 정지 말을 물건의 것으로 푼다) — 인물 []이거나, 표가 없고 사람을 가리킬 수 있는 말(_기척 — 넓게)이 하나도 없는 판.
#   그 밖(기척은 있는데 증거는 없는 판) — 박자는 요구하지 않지만 정지 말은 사람이 있는 판처럼 본다.
_센대명사 = re.compile(r"\b(?:she|he|her|hers|his|him|herself|himself)\b", re.I)
_센주어 = re.compile(r"\b(?:she|he|him|herself|himself)\b", re.I)   # 이름 줄에서의 증거 — 소유격(her · his)만으로는 아니다
_사람꼴 = re.compile(r"(?<![\w-])" + _사람명사 + r"\b", re.I)
# 산 것만 하는 동사 — 「they walk」 · 「the model smiles」는 사람이다(「they cool」 · 「the new model sits on the turntable」은 물건일 수 있다)
_산동사 = (r"(?:walks?|smiles?|laughs?|nods?|glances?|talks?|chats?|whispers?|giggles?|hugs?|kneels?|jogs?|sprints?|frowns?|shrugs?|sighs?|winks?|squints?|gasps?|sips?|chews?|breathes?|exhales?|inhales?|"
        r"listens?|stares?|grins?|hesitates?|flinch(?:es)?|swallows?|crouch(?:es)?|speaks?|shouts?|cr(?:y|ies))")
_산주어 = re.compile(r"\b(?:they(?:\s+(?:both|all))?|both|the two|" + _약한명사 + r")\s+(?:(?:[a-z]+ly|then|just|now|also)\s+)?" + _산동사 + r"\b", re.I)
생물낱말 = re.compile(r"\b(?:" + _대명사 + "|" + _사람명사 + "|" + _가리킴명사 + "|" + _동물명사 + "|" + _몸명사 + r")\b", re.I)   # 정지 낱말의 주어 판정 — 사람 · 동물 · 몸
_그것사람 = re.compile(r"\b(?:" + _동물명사 + "|bab(?:y|ies)|toddlers?|" + _몸명사 + r")\b", re.I)   # 「it」이 가리킬 수 있는 산 것 — 동물 · 아기 · 몸
# 사람 기척의 몸 낱말 — 뜻이 하나인 것만. back · face · head · arm · leg · foot · body · neck · chest · palm · mouth는 부사 · 동사 · 물건의 부분으로도 쓴다(「tips back」 · 「faces the camera」 · 「its front face」)
_몸확실 = (r"(?:hands?|fingers?|fingertips?|thumbs?|fists?|eyes?|eyelids?|lips|shoulders?|elbows?|wrists?|knees?|toes?|hair|cheeks?|chins?|jaws?|(?:eye)?brows?|foreheads?|torsos?|hips?|waists?|"
         r"gazes?|smiles?|stares?|poses?|postures?|figures?)")   # silhouette는 뺀다 — 나무 · 건물의 것이 흔하다
_기척말 = re.compile(r"\b(?:she|he|her|hers|his|him|herself|himself|we|us|our|you|your|" + _가리킴명사 + "|" + _동물명사 + "|" + _몸확실 + r")\b(?!-)", re.I)
# 박자의 주체 — 주어 자리에 올 수 있는 말만(「behind her」의 her는 주체가 아니다)
_주체말 = re.compile(r"\b(?:she|he|they|we|you|herself|himself|" + _사람명사 + "|" + _가리킴명사 + "|" + _동물명사 + "|" + _몸명사 + r")\b", re.I)
# 「No new people」 · 「no extra people or animals」 · 「No one else speaks」는 사람이 나온다는 말이 아니다 — 증거를 찾기 전에 지운다
사람부정구 = re.compile(r"\b(?:no|without|not any|zero|never any)\s+(?:(?:other|new|extra|more|additional|background|second|third)\s+)?"
                    r"(?:people|persons?|humans?|human beings?|men|women|man|woman|one|animals?|pets?|faces?|crowds?|bystanders?|passers?-?by|extras|hands?|figures?)\b"
                    r"(?:\s+or\s+(?:animals?|people|pets|faces|hands))?(?:\s+else)?", re.I)
_연기동사원 = ("stand sit look turn walk hold stay keep face smile say speak lift raise lean step run take put open close reach nod blink breathe wait watch lie kneel glance stare grin laugh sigh pause "
           "stop shift pick set pull push wear enter leave come go bow wave point drink eat sip bite chew type read write listen hear see notice freeze jump dance sing whisper shout cry sprint jog "
           "crouch bend straighten tilt lower grab touch hug carry throw catch place give show check tap press wipe brush adjust tie pour stir cook taste swallow exhale inhale gasp frown squint wink "
           "shrug flinch hesitate remain").split()


def _삼인칭(w):
    return w + "es" if w.endswith(("s", "x", "z", "ch", "sh", "o")) else (w[:-1] + "ies" if w.endswith("y") and w[-2] not in "aeiou" else w + "s")


_연기동사집 = {_삼인칭(w) for w in _연기동사원} | set(_연기동사원)
_연기동사 = "(?:" + "|".join(sorted(_연기동사집, key=len, reverse=True)) + ")"
# 이름씨로도 쓰는 동사 꼴 — 「Autumn leaves drift」 · 「Luxury watches gleam」의 leaves · watches는 이름씨다. 「Sua steps forward」 · 「Minjae stops short」는 동사다(_동사꼬리)
_겹치는꼴 = set("leaves waves brushes rings lights drinks points steps places shows checks sets picks bites types ties pours stirs cooks tastes close open stops watches faces".split())
# 겹치는 꼴이 동사로 쓰였다는 표시 — 바로 뒤가 구두점 · 전치사 · 한정사 · 수 · 방향 말 · -ly 부사(「Sua steps forward」 · 「Sua waves happily」 · 「Minjae stops short」).
#   「Energy drinks line the shelf」 · 「Autumn leaves drift」처럼 뒤가 다른 낱말이면 이름씨다
_동사꼬리 = re.compile(r"\s*(?:$|[.,;:!?]|(?:at|to|toward|towards|back|her|his|their|the|a|an|once|twice|in|on|with|up|down|over|and|then|goodbye|hello|by|from|into|out|forward|short|away|off|around|aside|ahead|"
                    r"closer|past|through|across|along|inside|outside|behind|beside|near|onto|one|two|three|both|each|all|some|[a-z]+ly)\b)", re.I)
_연기기본 = set(_연기동사원) - {_삼인칭(w) for w in _연기동사원}   # 기본형 — 한 사람 이름 뒤에는 오지 않는다(「Sua looks」 · 「Sua and Minjae look」)
_이름 = r"[A-Z][a-z]+(?:-[A-Za-z]+)?"
# 대명사 없이 이름으로만 쓴 사람(표가 없을 때의 짐작) — 「Sua stands」 · 「Sua and Minjae walk」 · 「Sua in a grey hoodie stands」 · 「Sua, tired, stands」 · 「Sua is standing」 · 「Seojin's eyes widen」
이름주어 = re.compile(
    r"(?<![A-Za-z'’-])(" + _이름 + r")(?:[’']s\s+(?:[a-z-]+\s+){0,2}?" + _몸명사 + r"\b"
    r"|(?:\s+and\s+" + _이름 + r")?(?:\s*,[^,.;:\n]{1,30},)?(?:\s+(?:in|at|by|with|on|near|beside|behind|under|inside|outside|across|from)\s+(?:[a-z0-9][a-z0-9'’-]*\s+){1,5}?)?"
    r"\s*(?:(?:already|then|just|slowly|quickly|now|still|also|gently|quietly|suddenly|finally)\s+)?(?:" + _연기동사 + r"|(?:is|are|was|were)\s+(?:[a-z]+ly\s+)?[a-z]+ing)\b)")
_이름아님 = set("""the a an it its this that these those there then now here nothing everything all both each every only camera steam light rain snow water smoke wind dust fog mist sunlight
 daylight moonlight time one two three four five another other something what which who when while as if after before until behind inside outside above below macro close wide extreme medium low
 high top front back side their his her she he they we you i indoors outdoors shot frame picture image video clip scene background foreground condensation moisture vapor vapour spray powder flour
 sugar salt seasoning glow sparkle glitter confetti nobody shadow reflection breeze music silence darkness morning evening night day dawn dusk midday noon right left just even still soon later once
 again almost some any no not but and or so yet also slowly quickly suddenly finally first second third last next final new old young in on at by with from under over across through near between
 into onto toward towards around along past beyond during insert product title silent korean korea seoul jeju busan han river east west north south sea christmas eve english japanese led
 autumn spring summer winter gentle gently softly quietly calmly barely nearly really tiny golden overhead ahead detail details luxury meanwhile somewhere everywhere nearby tonight today
 thunder lightning traffic upstairs downstairs slow fast quick seen lit mid head handheld natural""".split())


def _이름연기(t):
    """글에 「이름 + 연기 동사」(Sua stands · Sua and Minjae walk · Sua is standing · lets Sua smile)나 「이름's + 몸」(Seojin's eyes)이 있나 — 표가 없는 판에서 대명사 없이 이름으로만 쓴 사람을 찾는다.
    문장 첫머리의 보통 낱말(Blue waves · Extremely close · Overhead look at …) · 동물(Birds sing) · 여럿을 가리키는 보통 낱말(Snowflakes dance — -s로 끝나는 낱말 + 기본형) ·
    이름씨로 쓴 동사 꼴(Autumn leaves drift · Energy drinks line the shelf — 뒤가 동사의 꼬리가 아니다)은 아니다. 상품 · 음식 이름(Omitok sits …)은 이름과 가를 수 없다 — 사람 없는 판이면 인물 []로 밝힌다."""
    for m in 이름주어.finditer(t):
        이름 = m.group(1).lower()
        if 이름 not in _이름꼴(m.group(1)) or re.fullmatch(_동물명사, 이름) or (len(이름) >= 7 and 이름.endswith("ly")): continue
        if m.group(0)[len(m.group(1)):len(m.group(1)) + 2] in ("'s", "’s"): return True   # 「Seojin's eyes」
        끝 = m.group(0).split()[-1].lower()
        if 끝 in _연기기본 and 이름.endswith("s") and not re.search(r"\sand\s", m.group(0)): continue
        if 끝 in _겹치는꼴 and not _동사꼬리.match(t[m.end():m.end() + 16]): continue
        return True
    return False


def _물건줄(l):
    """이름 줄의 라벨이 물건 이름인가 — 「CUP」 · 「CLEAR UMBRELLA」 · 「CAN_REVEAL」 · 「컵」. 사람 · 몸 낱말이 섞이면(「JUNHO_HAND」 · 「PHONE HAND」) 아니다."""
    부 = [x for x in re.split(r"[ _]+", l.lower()) if x]
    return l in _한물건 or (any(x in _물건 for x in 부) and not any(생물낱말.fullmatch(x) for x in 부))


def _이름있음(t):
    """글에 사람 이름일 수 있는 낱말(대문자로 시작하는 모르는 낱말)이 있나. 바로 뒤가 아는 물건이면 상품 이름으로 본다(「Omitok can」).
    문장 가운데의 낱말은 이름으로 보고, 문장 첫머리의 낱말은 뒤가 쉼표 · & · and · 전치사 · 동사 꼴일 때만 이름으로 본다(「Yuna standing by the window」 · 「Yuna, seated …」 —
    「Phantom high-frame-rate product shot」 · 「Natural water physics」는 아니다)."""
    for m in re.finditer(r"(?<![A-Za-z'’-])([A-Z][A-Za-z'’-]*)(\s*[,&])?(?:\s+([A-Za-z-]+))?", t):
        if m.group(1).lower() not in _이름꼴(m.group(1)): continue
        다음 = (m.group(3) or "").lower()
        if 다음 in _물건 and not m.group(2): continue
        if re.search(r"[A-Za-z0-9,)’'\"”][ \t]*$", t[:m.start()]): return True   # 문장 가운데
        if m.group(2) or 다음 == "and" or 다음 in _전치사 or 다음.endswith(("s", "ing", "ed")) or 다음 in _물건동사 or 다음 in _이음동사 or 다음 in _연기동사집: return True
    return False


def _기척(t):
    """글에 사람 · 동물 · 몸을 가리키는 말이 있나 — she · he · her · his · we · you · 사람 낱말(model · guard까지, 사람 자리에 있을 때) · 동물 · 뜻이 하나인 몸 낱말 · 이름일 수 있는 낱말.
    하나도 없어야 사람 없는 판이다(표가 없을 때). 「no people」 · 「no hand」와, 물건도 받는 they · their, 물건에 딸린 「wheel guard」는 기척이 아니다."""
    t = 사람부정구.sub(" ", t)
    return bool(_기척말.search(t)) or _낱말증거(t) or _낱말증거(t, 약한=True) or _이름있음(t)


# 그림 속 사람 — 인쇄물임이 드러난 것만: 「a printed photo of a smiling young ▁woman」 · 「a poster of a ▁man」 · 「a photo sticker on the glass door shows a smiling young ▁woman」.
#   「The photo shows a woman …」 · 「A photo of a woman at a café」는 장면을 그렇게 부른 것일 수 있고, 화면(「the phone shows a man waving」) 속 사람은 움직인다 — 넘기지 않는다
_그림속 = re.compile(
    r"\b(?:(?:printed|framed|taped|pinned|pasted|hanging)\s+(?:photo|photograph|picture|image)|poster|portrait|painting|drawing|illustration|print|sticker|cut-?out|statue|figurine|billboard|mural)s?"
    r"\s+of\s+(?:[a-z-]+\s+){0,4}$"
    r"|\b(?:sticker|poster|sign|billboard|print|label|card|page|magazine|cover|banner|mural|painting|portrait)s?\b"
    r"[^.;:]{0,60}?\bshow(?:s|ing)?\s+(?:only\s+)?(?:an?\s+|the\s+)?(?:[a-z-]+\s+){0,4}$", re.I)
_곳낱말 = set("shop store cafe kitchen office classroom studio station stage court stadium bathroom bedroom garden park yard beach forest city village town harbor harbour pier platform street road alley "
            "bridge hallway corridor room building house".split())


def _낱말증거(t, 약한=False):
    """글에 사람 낱말이 사람 자리에 있나. 약한=False: 확실한 사람 낱말(woman · customer · rider …), 약한=True: 물건으로도 읽히는 낱말(model · speaker · guard …).
    증거가 아닌 자리: 붙임표 낱말(「baby-blue」 · 「twin-bell」) · 「a couple of」 · 「driver seat」 · 「driver side」 · 물건을 꾸미는 자리(「the driver mirror folds in」 · 「passenger door」 —
    뒤 낱말이 동사로도 읽히면 증거다: 「the woman signs the paper」 · 「the men pack the bags」) · 소유격(「the driver's seat」 — 뒤가 몸이면 증거다: 「the woman's eyes open」) ·
    인쇄물 속 사람(「a sign that shows only a baby's face」 · 「a printed photo of a woman」). 약한 낱말은 물건에 딸린 자리(「wheel guard」)도 증거가 아니다 — 곳 이름 뒤(「shop assistant」)는 사람이다."""
    for m in _사람꼴.finditer(t):
        if bool(re.fullmatch(_약한명사, m.group(0), re.I)) != 약한: continue
        뒤 = t[m.end():m.end() + 48]
        if m.group(0).lower() == "twin": continue   # 「twin burners」 · 「twin beds」 — 홑꼴은 꾸밈말이다(「the twins run」은 증거다)
        if 뒤[:1] == "-" or re.match(r"\s+(?:of|seat|neck)\b|\s+side\b(?!\s+by\b)", 뒤) or _그림속.search(t[max(0, m.start() - 140):m.start()]): continue
        if 뒤[:1] in ("'", "’"):
            if re.match(r"[’']s?\s+(?:[a-z-]+\s+){0,2}?" + _몸명사 + r"\b", 뒤, re.I): return True
            continue
        다음 = re.match(r"\s+([A-Za-z][A-Za-z-]*)(?:\s+([A-Za-z]+))?", 뒤)
        w, 그뒤 = (다음.group(1).lower(), (다음.group(2) or "").lower()) if 다음 else ("", "")
        if w in _물건 and w not in _연기동사집 and w not in _물건동사 and not w.endswith("s") and 그뒤 not in _한정사 and 그뒤 not in _수량사: continue
        if 약한:
            앞낱 = re.search(r"([A-Za-z][A-Za-z-]*)[ \t]+$", t[:m.start()])
            if 앞낱 and 앞낱.group(1).lower() in _물건 and 앞낱.group(1).lower() not in _곳낱말: continue
        return True
    return False


def _센증거(t, 주어만=False):
    """글에 확실한 사람 증거가 있나 — she · he · her · his · him(주어만=True면 her · his는 빼고) · 확실한 사람 낱말(_낱말증거) · 「they/model + 산 것만 하는 동사」(they walk · the model smiles)."""
    return bool((_센주어 if 주어만 else _센대명사).search(t)) or _낱말증거(t) or bool(_산주어.search(t))


# 아는 물건 — 정지 낱말의 주어가 이 가운데 하나일 때만 물건으로 친다. 사람 · 몸으로도 읽히는 낱말(figure · model · subject · speaker · shadow · reflection · row · rest · fan)은 넣지 않는다
_물건, _복수물건 = set(), {"tongs", "glasses", "sunglasses", "goggles", "leaves", "shelves", "knives"}
for _w in ("""camera lens tripod gimbal frame framing picture image shot view scene screen display monitor background backdrop horizon skyline composition focus exposure light lighting lamp bulb lantern
 spotlight floodlight door gate window pane wall floor ceiling roof room corridor hallway staircase stairwell building house street road alley bridge tower fence railing pillar column post sign
 signboard billboard banner flag curtain blind shutter handle knob lock latch hinge drawer cupboard cabinet shelf shelves table desk counter chair stool bench sofa couch bed pillow blanket cushion rug
 carpet mat mirror clock vase pot plant tree branch twig leaf leaves flower petal grass bush stone rock pebble sand soil ground mountain hill field lake river sea ocean wave water puddle pool ice
 snow frost rain raindrop drop droplet splash crown bubble foam steam smoke mist fog haze cloud sky sun moon air dust flame fire candle spark ember
 product package packaging pack box carton case casing crate can tin bottle jar tube pouch sachet bag sack backpack tote purse wallet cup mug glass tumbler bowl plate dish tray pan kettle lid cap tab
 cork straw spoon fork knife knives chopstick ladle tongs label logo sticker tag text letter word title caption subtitle print poster photo photograph polaroid card note memo paper page sheet book
 notebook magazine newspaper envelope pen pencil brush phone smartphone tablet laptop computer keyboard remote headphone earbud watch ring necklace bracelet glasses sunglasses goggles hat scarf coat
 jacket shirt hoodie sweater dress skirt shoe sneaker boot sock glove umbrella canopy ribbon bow fabric cloth satin silk towel napkin tissue vest mask strap buckle zipper button
 food noodle ramen rice soup broth egg meat vegetable fruit apple orange tangerine lemon tomato bread cake cookie candy chocolate cheese butter sauce oil liquid drink beverage coffee tea milk juice
 beer wine soda cola syrup cream dumpling kimchi pizza burger sandwich snack chip cereal serum lotion lipstick balm perfume soap shampoo
 car bus truck trailer van taxi train subway tram bike bicycle scooter motorcycle boat ship plane drone quadcopter wheel tire engine blade propeller turbine machine conveyor belt elevator escalator
 treadmill ball toy doll mannequin statue sculpture figurine trophy medal key coin bill ticket receipt tape string rope wire cable chain needle pin thing object item prop stack pile surface edge
 corner ledge close-up closeup macro alarm siren bell radio television knit yarn thread fiber fibre loop fold crease bead pearl gem jewel crystal diamond flap arrow pointer cursor icon bar line dot
 shape pattern texture grain pixel number digit pedal saddle seat dashboard windshield wiper racket net hoop track lane court stadium stage studio store shop cafe kitchen office classroom bathroom
 bedroom garden park yard beach forest city village town harbor harbour pier station platform tunnel highway crosswalk sidewalk pavement asphalt gravel cone popsicle ice-cream skewer grill barrel
 basket bucket ladder hook hanger rack rail magnet tile brick plank beam pipe valve switch socket plug charger battery cord doorway archway cube block slice chunk shard sliver crumb puff plume
 ripple swirl stream trickle drip pad patch capsule pill stick chicken pork beef fish shrimp tofu stew controller console tagline slogan price panel board sleeve collar cuff hem pocket lapel hood
 stair step slope cliff waterfall fountain sunbeam ray glare flare sparkle glitter confetti balloon kite pull-tab sprig needle pine shadow reflection
 tent menu dropper pipette pump nozzle earphone headset fridge refrigerator oven microwave stove toaster blender dishwasher vacuum diffuser humidifier heater pendulum
 cooler vapor vapour lunchbox calendar keyhole wind breeze gust thunder lightning storm sunlight daylight moonlight""").split():
    _물건.update((_w, _w + "s", _w + "es")); _복수물건.update((_w + "s", _w + "es"))
# 물건 앞에 올 수 있는 꾸밈말(색 · 크기 · 재질 · 상태) — 여기 없는 모르는 낱말은 한정사가 있고 수가 맞을 때만, 하나만 받는다(「Sua waves」 · 「the interviewer watches」의 waves · watches는 동사다)
_꾸밈씨 = set("""white black grey gray red blue green yellow orange pink purple brown beige ivory navy silver gold golden bronze copper ruby amber crimson turquoise pastel pale dark light bright dim
 warm cold cool hot wet dry clear clean dirty old new big small large little tiny huge tall short long wide narrow thick thin heavy flat round square open closed empty full whole single double front
 back rear side top bottom upper lower left right inner outer main same plain bare soft hard smooth rough sharp blunt wooden metal steel iron brass plastic leather cotton linen wool ceramic concrete
 brick clay kraft cardboard rubber chrome matte glossy shiny dusty misty frosty icy sticky blank frozen broken woven hidden fallen molten see-through transparent translucent opaque fresh raw
 ripe sweet spicy fizzy iced steamy neon fluorescent tungsten electric digital analog mini giant premium real fake low high far near distant nearby next last first second third final only very
 felt paper glass deep""".split())
_한정사 = set("the a an its this that these those every each her his their my your our".split())
_수량사 = set("both all any no some several many one two three four five six other another more".split())
_주어대명사 = set("she he they we you i who".split())
_전치사 = set("on in at by under behind beside near of with above below inside outside from against around across along over between beneath atop onto into next to through within without toward "
           "towards upon off past beyond among".split())
_꼬리표 = _전치사 | set("that which where itself themselves too also alone".split())
_분사 = set("stuck hung left set held kept put laid worn shut open closed".split())
_정도말 = set("perfectly completely absolutely totally very quite almost exactly nearly entirely utterly so too just simply always also now there here calmly quietly upright flat again "
           "forever ever really even extremely never".split())
_이음동사 = set("stays stay stayed remains remain remained is are was were be been being keeps keep kept hangs hang hung sits sit sat lies lie lay stands stand stood rests rest rested holds hold held "
            "looks seems seem appears appear floats float hovers hover waits wait continues continue will would must should shall may might could does do did has have had to goes go went becomes "
            "become grows grow falls fall".split())
_기본형 = set("stay remain be keep hang sit lie stand rest hold float hover wait continue go become grow fall".split())
_조동사 = set("can could will would must should shall may might cannot can't can’t won't won’t to".split())
_단수꼴 = set("stays remains is was keeps hangs sits lies stands rests holds looks seems appears floats hovers waits continues does doesn't doesn’t has goes becomes grows falls".split())
_복수꼴 = set("stay remain are were keep hang sit lie stand rest hold look seem appear float hover wait continue do don't don’t have go become grow fall".split())
_여럿말 = set("two three four five six both several many these those".split())
_딸린것 = {"shadow", "shadows", "reflection", "reflections"}   # 사람에 딸린 것 — 사람 소유격(her shadow · Minjae's shadow)이 붙으면 물건 주어로 치지 않는다
_사람소유 = ("her", "his", "their", "my", "your", "our")
_묶음말 = set("pair pairs row rows bunch bunches set sets couple handful cluster clusters heap heaps bundle bundles stack stacks pile piles line lines".split())   # 「a pair of chopsticks」 — 머리는 of 뒤다
# 모르는 꾸밈말로 받지 않는 꼴 — 사람을 가리키는 낱말의 꼬리(「the janitor light」의 janitor)
_사람꼴뒤 = re.compile(r"(?:er|or|ist|ian|ant|ent|man|men|ess|ee|eer|ier)$")


def _꼴들(낱말들):
    out = set()
    for w in 낱말들.split():
        out.update((w, _삼인칭(w)))
        out.update((w + "d", w[:-1] + "ing") if w.endswith("e") else (w + "ed", w + "ing"))
    return out


# 물건이 주어일 때 뒤따르는 아는 동사 — 「the shop assistants wait」처럼 물건 뒤에 모르는 낱말이 오면 그 낱말이 주어다(물건 주어가 아니다)
_물건동사 = _꼴들("""stay remain keep hang sit lie stand rest hold float hover wait continue become grow fall rise roll spin rotate turn slide glide drift move stop start begin open close swing tilt
 tip wobble shake vibrate rattle jitter ring buzz beep flash blink flicker glow shine gleam glint glitter sparkle shimmer reflect light dim brighten fade darken appear disappear vanish emerge steam
 smoke burn melt freeze thaw crack pop burst break snap bend stretch shrink fill empty pour drip drop splash spray spill flow run stream trickle bubble boil fizz foam simmer sizzle settle land bounce
 hit touch cross pass follow lead enter leave arrive reach cover hide show reveal face point lean sway flutter flap ripple rustle stir swirl whirl circle orbit tumble topple collapse slip sink climb
 lift lower click lock unlock tick play pause loop end cut switch change come go pull push carry catch read display""") | set(
    "is are was were be been has have had does do did goes went stood sat lay hung held kept fell rose spun slid swung shook rang shone lit hid broke bent shrank sank ran led left froze began came".split())


# 아는 물건(한국어) — 사람 · 몸으로도 읽히는 낱말(눈 · 등 · 다리 · 배 · 머리 · 발 · 팬)은 넣지 않는다. 「…들」은 떼고 본다
_한물건 = set("""냄비 주전자 프라이팬 컵 잔 머그 병 캔 그릇 접시 쟁반 젓가락 숟가락 포크 칼 뚜껑 상자 박스 봉지 봉투 가방 우산 문 창문 창 커튼 블라인드 의자 탁자 테이블 책상 식탁 소파 침대
 책 공책 종이 메모 펜 연필 시계 램프 조명 전등 등불 불빛 빛 촛불 카메라 화면 배경 벽 바닥 천장 그림자 물 물방울 김 연기 증기 얼음 국물 면 라면 밥 음식 음료 커피 우유 주스 맥주 케이크 빵 과자
 사과 귤 달걀 자동차 차 버스 기차 지하철 자전거 바퀴 공 꽃 꽃잎 나무 나뭇잎 잎 돌 구름 하늘 바다 파도 비 빗방울 눈송이 간판 포스터 스티커 사진 액자 거울 휴대폰 폰 전화기 노트북 키보드 리모컨
 선풍기 인형 장난감 로고 글자 자막 제품 상품 패키지 포장 라벨 풍선 깃발 현수막 터빈 날개 기계 엘리베이터 에스컬레이터 신호등 가로등 건물 집 도로 길 다리미 냉장고 세탁기 텔레비전 모니터""".split())


def _보통낱말(w):
    return w in _이름아님 or w in _물건 or w in _꾸밈씨 or w in _한정사 or w in _수량사 or w in _전치사 or w in _이음동사


def _이름꼴(s):
    """글에서 대문자로 시작하는 모르는 낱말(소문자로) — 이름일 수 있다. 문장 첫머리의 보통 낱말(The · At · Close-up · Top-down …)과 온통 대문자 낱말은 뺀다."""
    return frozenset(w.lower() for w in re.findall(r"(?<![A-Za-z'’-])[A-Z][A-Za-z'’-]*", s)
                     if not w.isupper() and not _보통낱말(w.lower()) and not _보통낱말(w.lower().split("-")[0]) and not (len(w) > 5 and w.lower().endswith(("ing", "ed"))))
