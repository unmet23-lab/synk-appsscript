"""장면의 주어와 사람의 정지, 연기 박자, 대사 속도를 판정한다."""

import re

from .prompt_words import (
    아는라벨, 첫장줄, 시작그대로, 칸들, 연기글, _사람명사, _가리킴명사, _동물명사,
    _몸명사, 생물낱말, _그것사람, _주체말, 사람부정구, _연기동사집, _이름연기, _물건줄,
    _기척, _낱말증거, _센증거, _물건, _복수물건, _꾸밈씨, _한정사, _수량사,
    _주어대명사, _전치사, _꼬리표, _분사, _정도말, _이음동사, _기본형, _조동사,
    _단수꼴, _복수꼴, _여럿말, _딸린것, _사람소유, _묶음말, _사람꼴뒤, _물건동사,
    _이름꼴,
)


_장면꼬리 = {"frame", "scene", "shot", "room", "picture", "image", "view", "background"}
_장면낱말 = {"scene", "frame", "picture", "image", "shot", "view", "room", "tableau", "world", "moment"}
_카메라낱말 = {"frame", "shot"}   # 「the frame holds still」은 카메라다 — whole · entire가 붙을 때만 장면 전체로 본다


def _장면주어(toks, 낱말도=True):
    """장면 전체를 가리키는 주어인가 — everything (else) · all (else · of it) (+ in the frame) · the rest of the frame · (낱말도) the (whole · entire) scene · frame · picture · image · shot · view · room.
    사람 없는 판이 아니면 사람도 멈춘다. 카메라 칸에서는 낱말 꼴을 보지 않는다(「the frame holds still」은 카메라다)."""
    t = list(toks)
    if t[:4] == ["the", "rest", "of", "the"]: return len(t) == 5 and t[4] in _장면꼬리
    if 낱말도 and t[:1] in (["the"], ["this"], ["that"]):
        온통 = t[1:2] in (["whole"], ["entire"]); u = t[2:] if 온통 else t[1:]
        return len(u) == 1 and u[0] in _장면낱말 and (온통 or u[0] not in _카메라낱말)
    if not t or t[0] not in ("everything", "all"): return False
    t = t[1:]
    if t[:1] == ["else"]: t = t[1:]
    if t[:2] == ["of", "it"]: t = t[2:]
    if len(t) == 3 and t[:2] == ["in", "the"] and t[2] in _장면꼬리: t = []
    return not t


_그것산것 = re.compile(r"\b(?:" + _동물명사 + r"|bab(?:y|ies)|toddlers?|mascots?|creatures?|characters?|robots?|puppets?|sharks?|magpies?|monsters?)\b", re.I)   # 가까이 있으면 it이 누구인지 모른다
_그것주어 = (["it"], ["it", "itself"], ["this"], ["that"])
_그들주어 = (["they"], ["they", "all"], ["they", "both"], ["these"], ["those"], ["both"])
_머리말 = re.compile(
    r"^\s*(?:(?:and|but|so|then|meanwhile|now|only|also|yet|afterwards?|after that|all the while|the whole time|throughout|as before|again|once more|even|at first|at last|at the end|"
    r"at the start|in the end|by then|by now|finally|suddenly|slowly|gently|once open|once closed)\b[\s,]*"
    r"|(?:at|by|from|until|till|after|before|within|for|over|around|during|in)\s+(?:about\s+|around\s+|roughly\s+|the\s+(?:first|last|whole|entire|final)\s+)?\d+(?:\.\d+)?"
    r"(?:\s*(?:[–-]|to)\s*\d+(?:\.\d+)?)?\s*s(?:ec(?:ond)?s?)?\b(?:\s+(?:to|and|until|through)\s+(?:about\s+)?\d+(?:\.\d+)?\s*s\b)?(?:\s+on(?:wards?)?)?[\s,]*"
    r"|(?:for|during|throughout|over|in|from|to|until|across)\s+(?:the\s+|this\s+|every\s+|each\s+)?(?:whole\s+|entire\s+|rest of the\s+|very\s+|first\s+|last\s+)?"
    r"(?:clip|shot|video|take|scene|time|end|frames?|first frame to the last(?: frame)?)\b[\s,]*"
    r"|(?:behind|beside|above|below|under|inside|around|near|next to|in front of|on top of|on|in|at)\s+(?:it|them|this|that|her|him|(?:the|a|an|its|her|his|their)\s+(?:[a-z'’-]+\s+){0,3}?[a-z'’-]+)"
    r"\s*,?\s+(?=(?:the|a|an|its|every|each|both|all|this|that|these|those|her|his|their)\s))", re.I)
# 절 경계 — 구두점(소수점 「1.2 s」의 점은 아니다) · 따옴표 · 줄표, 새 절을 여는 접속사, 「and it …」 · 「and they …」(주어가 바뀐다)
_절끝 = re.compile(r"[;:!?\n—–(),\"“”]|\.(?!\d)|\s-\s|\b(?:while|as|when|whereas|because|although|though|unless|so that|who|whose|which)\b"
                 r"|\band\s+(?=(?:it|they|everything|nothing|all)\b)", re.I)
_문장끝 = re.compile(r"[;!?\n]|\.(?!\d)")
_조각끝 = re.compile(r"[,—–()]|\s-\s")
# 정지를 부정하는 말 — 부정어가 정지 낱말(이나 그 동사)을 바로 다스릴 때만: 「never holds still」 · 「not perfectly still」 · 「rather than staying frozen」 · 「never lets her stand still」.
#   「she never blinks standing perfectly still」 · 「she says nothing and stands still」처럼 다른 동사 · 접속사가 끼면 정지 지시다.
#   「unable to keep still」 · 「too excited to stand still」은 부정으로 보지 않는다 — 넣었다가 「she too stands perfectly still」이 풀려 뺐다(다섯째 검수). 「not able to keep still」은 not이 있어 부정이다
_부정뒤 = (r"(?:\s+(?:ever|longer|really|quite|once|just|simply|even|fully|truly|able))*(?:\s+let(?:s|ting)?\s+(?:her|him|them|it|anyone|anybody))?"
         r"(?:\s+(?:to\s+)?(?:be|being|been|is|are|hold|holds|holding|keep|keeps|keeping|stay|stays|staying|stand|stands|standing|sit|sits|sitting|lie|lies|lying|remain|remains|remaining|go|goes|going|"
         r"become|becomes|becoming|get|gets|getting|look|looks|looking|seem|seems|strike|strikes|striking|turn|turns|turning|fall|falls|falling))?(?:\s+to)?(?:\s+(?:ever|really|quite|just|simply|even|fully|truly))*"
         r"(?:\s+(?:a|an|the|any|her|his|their|that|this|one|single))?(?:\s+(?:completely|perfectly|absolutely|totally|entirely|utterly|fully|quite|too|so|very|almost|stiff,?|rigid,?|fixed,?))*\s*$")
정지부정_부사 = re.compile(r"(?:\b(?:never|not|no|without|nor|neither|hardly|barely|rather than|instead of|avoid(?:s|ing)?|cannot)\b|n[’']t\b)" + _부정뒤, re.I)
# 부정 주어 — 「nobody holds a frozen pose」 · 「nothing in the frame is ever perfectly still」 · 「no one stands still」. 사이에는 자리 말(in the frame · of them)과 위의 꼬리만 올 수 있다 —
#   다른 동사가 끼면 부정이 아니다(「Nothing distracts the woman standing perfectly still」 · 「nothing breaks the perfectly still pose」)
정지부정_주어 = re.compile(r"\b(?:nobody|no one|no-one|nothing|none|neither)\b(?:\s+(?:of them|else|at all|in the [a-z]+|on (?:the|her|his|its) [a-z]+))*" + _부정뒤, re.I)
# 정지 낱말 — 「동사 + still」 · 「부사 + still」 · 몸 + still · 자세 · 표정을 붙드는 말 · 낱말 자체가 정지 · 움직이지 않는다 · 굳는다
_세게 = r"(?:very|quite|completely|perfectly|absolutely|totally|almost|nearly|utterly|entirely|fully|so|too|rock|stock|dead|deathly|extremely|really|remarkably|eerily|unnaturally|stone)"
_자세잡기 = r"(?:hold|holds|held|holding|keep|keeps|kept|keeping|maintain|maintains|maintained|maintaining)"
_머무름 = r"(?:stay|stays|stayed|staying|remain|remains|remained|remaining)"
_몸칸 = r"(?:head|body|hands?|face|gaze|eyes|shoulders?|arms?|legs?|feet|fingers?|expression|features|posture|torso|chin|lips|mouth)"
정지낱말 = re.compile("|".join((
    r"\b(?:stay|stays|stayed|staying|stand|stands|stood|standing|sit|sits|sat|sitting|hold|holds|held|holding|keep|keeps|kept|keeping|remain|remains|remained|remaining|lie|lies|lay|lying|"
    r"rest|rests|rested|resting|hang|hangs|hung|hanging|wait|waits|waiting|hover|hovers|hovered|hovering|float|floats|floated|floating)\s+still\b",
    r"\b" + _세게 + r"(?:[\s-]+" + _세게 + r")*[\s-]+still\b",   # 낱말 사이의 탭 · 줄바꿈 · 줄바꿈 없는 빈칸도(「perfectly⏎still」)
    r"\b(?:calm|quiet|silent|relaxed|exhausted|composed|poised|serene|tense|rigid|stiff|upright|steady|deadpan|serious|blank),? and still\b(?!\s+(?:[a-z]+ing|has|have|is|are|was|were|does|do|can|will|on|in)\b)",
    r"\bstill and (?:silent|quiet|calm|deadpan|serious|composed|expressionless|blank|upright|tense|rigid|stiff|steady)\b",
    r"\b(?:is|are|was|were)\s+still(?=\s*(?:[.,;:!?—–)\n]|$|(?:for|until|throughout|to the end|the whole)\b))",   # 「is still in the room」의 still은 「아직」이다
    r"\b(?:goes|go|went|going|becomes?|falls?|fell)\s+still\b",   # 「she goes still and waits」
    r"(?<=[,—–])\s*still\s*(?=[,.;—–]|$)",   # 「…, still, …」 · 「… with his back to the camera, still.」 · 「she waits — still — until the cut」
    r"\bstill as (?:a|an|the) [a-z]+\b|\bas still as\b",
    r"\bstill (?:face|figure|body|pose|posture|features|expression|gaze|silhouette)\b",
    r"\b" + _자세잡기 + r"\s+(?:it|them|(?:her|his|their|the|its)\s+(?:[a-z]+\s+){0,2}?[a-z]+)\s+(?:perfectly\s+|completely\s+|absolutely\s+|very\s+)?still\b",   # keeps her head still · hold it still
    r"\b" + _자세잡기 + r"\s+(?:him|herself|himself|themselves|everyone|everybody)\s+(?:perfectly\s+|completely\s+|absolutely\s+|very\s+)?still\b",   # keeps him still · holds herself still · keeps everyone still
    r"\b" + _자세잡기 + r"\s+her\s+still(?=\s*(?:[.,;:!?—–)\n]|$|(?:for|until|throughout|to|the whole|while|as|and|or|but|in|on|at|by|so|then|with)\b))",   # keep her still(「her still-warm cup」 · 「her still wet hair」의 still은 「아직」이다)
    r"\b(?:her|his|their)\s+(?:[a-z]+\s+)?" + _몸칸 + r"\s+still(?=\s*[,.;:—–)]|\s+and\b|\s*$)",   # 「she waits, her body still, …」
    r"\b" + _자세잡기 + r"\s+(?:(?:the|her|his|their|this|that|a|an|one)\s+)?(?:(?:exact|same|opening|starting|first|final|last|frozen|fixed|rigid|static|still|single)\s+)*(?:pose|position|posture|stance)\b",
    r"\b" + _자세잡기 + r"\s+(?:that|the|this|her|his|their)\s+(?:[a-z]+\s+){0,2}?(?:look|stare|expression)\b(?!\s+(?:of|and feel)\b)",   # holds that (quiet) look(「keep the look of a TV drama」는 화면 결이다. 「keeps that smile」은 넣지 않는다 — 실물 p6-22c)
    r"\b" + _자세잡기 + r"\s+there\s+(?:to the (?:very )?end|until the (?:very )?end|to the last frame)\b",
    r"\b" + _자세잡기 + r"\s+(?:it|that|the|this|her|his|their)\s*(?:(?:same|exact|steady|fixed)\s+)*(?:gaze|smile|grin|face|look|stare|expression|pose)?\s*"
    r"(?:to the (?:very )?end|until the (?:very )?end|to the last frame|for the rest)\b",   # holds it to the end
    r"\b(?:motionless|unmoving|immobile|stock-?still|statue-?like|expressionless|stationary|unblinking)\b",
    r"\b(?:like|as) an? (?:[a-z]+ ){0,2}?(?:statue|mannequin|wax figure|photograph|photo|freeze-frame)\b",   # 「like a statue」 · 「like a perfectly still statue」
    r"\b(?:does not|doesn[’']t|do not|don[’']t|did not|didn[’']t|cannot|can[’']t|won[’']t|never|not|without|no longer|barely|hardly|scarcely)\s+(?:ever\s+)?mov(?:e|es|ing)\b(?!\s+(?:like|as if|in sync)\b)",
    r"\b(?:is|are|was|were)(?:n[’']t|\s+not)\s+moving\b|\bstops? moving\b",
    r"\bwithout (?:any |a single |the slightest )?(?:movement|motion)\b|\b(?:makes?|making|with) no (?:movement|motion)\b(?!\s+blur)|\bno (?:other|further|more) (?:movement|motion)s?\b",
    r"\bnothing (?:moves|changes|stirs) (?:on|in|across) (?:her|his|their) (?:face|expression|features|body)\b",
    r"\b(?:nobody|no one|no-one|neither(?: of them)?|none of them)(?:\s+else)?(?:\s+in the (?:frame|shot|room|scene|picture|background))?\s+(?:moves|stirs)\b",
    r"\bnothing(?: else| at all)?(?: in the (?:frame|shot|room|scene|picture|background))? (?:moves|stirs)\b|\bnot a (?:single )?thing (?:moves|stirs)\b",   # 장면 전체 — 「Nothing moves.」 · 「nothing else moves.」(「nothing on the door moves」는 물건 문장이라 이 꼴이 아니다)
    r"\b(?:never|does not|doesn[’']t|do not|don[’']t|did not|didn[’']t) reacts?\b",   # 「stares straight ahead … and never reacts」
    r"\b(?:face|expression)\s+(?:stays?|remains?)\s+(?:completely\s+|totally\s+|perfectly\s+)?blank\b",   # 「His face stays blank」
    # 표정 · 시선 · 자세가 주어이고 목적어 없이 끝나는 hold — 「The snarl holds as …」 · 「The revolted expression holds.」(11-14 참고 카드 41행: 남의 연기 견본의 끝 문장 꼴, 실물 9,278파일에 0번).
    #   face · smile · look은 넣지 않는다(「the close-up of her face holds」는 카메라 말, 「keeps that smile」은 실물 p6-22c라 풀어 두었고, 「The warm cinematic look holds」는 화면 결이다 — GPT 검수 GA1).
    #   끝 모습은 「… stays, lips together, while she breathes」로 쓴다
    r"\b(?:stares?|expressions?|snarls?|glares?|scowls?|frowns?|grimaces?|poses?|postures?)\s+(?:holds|hold|held)\b"
    r"(?=\s*(?:[.,;:!?—–)\n]|$|(?:as|while|until|for|through|throughout|to|there)\b))",
    r"\bfrozen\b",
    r"\bfr(?:eezes?|eezing|oze)\b(?![- ]frame)(?!(?<=freezing)\s+(?:rain|cold|wind|air|fog|mist|drizzle|temperatures?|weather|night|morning|point)\b)",
    # 자리 · 자세 · 모양을 지키라는 말은 정지 말이 아니다(실물): 「the guests stay where they are」 · 「she stays seated … to the last frame — she does not stand up」 · 「the dog does not budge」 ·
    #   「the lattice stays rigid」 · 「her lips stay exactly as they are」 · 「the same wide, fixed smile」 — 넣었다가 실물 스물몇 판이 잘못 걸려 뺐다
    r"\b" + _머무름 + r"\s+(?:put|like that|(?:exactly\s+)?as (?:she|he) is|as they are)\b|\brooted to the (?:spot|floor|ground)\b",   # 「exactly as they are」는 모양을 지키라는 말이다(실물)
    r"\b(?:at|to) a (?:complete |total |dead )?standstill\b",
    r"\bno (?:movement|motion) (?:at all|whatsoever)\b|\bzero (?:movement|motion)\b(?!\s+blur)",
    r"\b(?:stays?|remains?|is|are|stands?|sits?)\s+paused\b",
    r"\b" + _머무름 + r"\s+(?:exactly\s+|firmly\s+)?in place\b",
    r"\b(?:stay|stays|stayed|remain|remains|remained|is|are|sit|sits|stand|stands|lie|lies|wait|waits)\s+in\s+(?:the|that|this|her|his|their)\s+(?:(?:exact|same|opening|starting|first|final|last)\s+)*"
    r"(?:pose|posture|stance|position)\b",
    r"\b(?:pose|posture|expression|stance|face|gaze|look)\b[^.;,]{0,24}?\b(?:never|does not|doesn[’']t)\s+(?:shifts?|changes?)\b",
    r"\b(?:does not|doesn[’']t|do not|don[’']t|never|not|without)\s+chang(?:e|es|ing)\s+(?:her|his|their|the|its)\s+(?:pose|posture|stance|position|expression)\b",
    r"\b(?:in|holds?|keeps?|maintains?)\s+(?:a\s+)?(?:complete|total|perfect|absolute|utter)\s+stillness\b",
    r"\bstatic (?:figure|pose|posture|body|face)\b|\b(?:remain|remains|stay|stays|stand|stands|sit|sits)\s+(?:completely\s+|perfectly\s+)?static\b",
)), re.I)
_대사 = re.compile(r"\"[^\"\n;]{0,300}\"|“[^”\n;]{0,300}”|「[^」\n;]{0,300}」")   # 쌍반점이 낀 것은 대사가 아니다(짝이 어긋난 따옴표)
_꾸밈말 = ("frozen", "motionless", "unmoving", "immobile", "expressionless", "statue-like", "statuelike", "stationary", "unblinking")
_늘사람꾸밈 = ("expressionless", "unblinking", "statue-like", "statuelike")   # 사람에게만 쓰는 꾸밈말 — 물건 이름씨 앞에 와도 사람이다(「an expressionless close-up of her face」)
_서술뒤 = _전치사 | set("and or but until while as like stiff solid there here still again now then forever before after she he they it for during throughout when".split())
_사람것 = set("pose position posture stance expression face smile stare gaze look grin figure body silhouette features eyes hand hands".split())
# 주어를 볼 것 없이 사람인 말(표정 · 자세 · 「아무도 안 움직인다」) / 장면 전체를 멈추는 말(사람이 나오는 판에서만 건다)
_늘사람 = re.compile(r"^(?:nothing (?:moves|changes|stirs) |(?:nobody|no one|no-one|neither|none of them)\b|still (?:face|figure|body|pose|posture|features|expression|gaze|silhouette)|static (?:figure|pose|posture|body|face)"
                   r"|(?:pose|posture|expression|stance|face|gaze|look)\b)", re.I)
_장면말 = re.compile(r"^(?:no (?:other|further|more) (?:movement|motion)|nothing(?: else| at all)?(?: in the [a-z]+)? (?:moves|stirs)$|not a (?:single )?thing (?:moves|stirs)$)", re.I)
# 사람에게만 쓰는 말 — 자세 · 표정을 붙드는 말과 조각상 비유는 주어를 볼 것 없이 사람이고, 정지 구 안에 her · him · his가 있으면 그 사람을 멈추는 말이다(「Keep her perfectly still」).
#   look은 넣지 않는다 — LOOK 줄의 「keep the same look to the end」는 화면 결이다(연기 글에서는 주어를 몰라도 걸린다)
_사람말 = re.compile(r"\b(?:pose|posture|stance|expression|expressionless|statue|statuelike|stare|gaze|smile|grin|face|her|him|his|herself|himself|themselves|everyone|everybody)\b", re.I)
_초 = r"\d{1,3}(?:\.\d+)?[\s-]?s(?:ec(?:ond)?s?)?\b"
# 시간 박자 — 「몇 초에」: 시각을 가리키는 말(at · by · from · until · after · first · last …) 뒤의 초(「at about 0.6 s」 · 「at ~0.5 s」 · 「at t=0.5 s」 · 「at the 2-second mark」), 「(0.5 s)」 · 「[0.5 s]」,
#   「1.2 s after the cut」 · 「0.4 s:」, 나열 가운데 수(「at about 1.5 s, 2.6 s and 3.8 s」). 범위(「from 0.8 s to 1.6 s」 · 「0.3–0.8 s」 · 「0.5~1.0 s」)는 한 박자.
#   길이(「for 4 seconds」 · 「for about 2 s」) · 판 길이(「the 4 s clip」) · 나이(「in her 20s」) · 그 밖의 「15s」는 박자가 아니다
_박자범위 = re.compile(r"\b(?:from|between)\s+(?:about\s+|around\s+)?\d{1,3}(?:\.\d+)?(?:\s?s(?:ec(?:ond)?s?)?)?\s*(?:to|and|until|through|[–~-])\s*(?:about\s+|around\s+)?" + _초
                    + r"|(?<![\w.])\d{1,3}(?:\.\d+)?\s?(?:s\s?)?[–~-]\s?" + _초, re.I)
_박자점 = re.compile(r"(?<!\bfor\s)(?:\b(?:at|by|from|until|till|after|before|around|about|within|to|and|first|last|starting|over|past|near|toward|towards|roughly|approximately)\s+"
                   r"(?:(?:about|around|roughly|approximately|approx\.?|nearly|almost|just|exactly|only)\s+)*(?:t\s?=\s?)?[~≈]?|[(\[]\s*|(?<=\d s, )|(?<=\ds, ))" + _초
                   + r"(?!\s*-?\s*(?:long|clip|shot|video|take|loop|film|spot|ad|reel|cut|version|edit)\b)"   # 「about 4 s long」 · 「the 4 s clip」 · 「about 4 s cut」은 길이다
                   r"|\b(?:at|by|near|around|about)\s+(?:(?:about|around)\s+)?the\s+" + _초 + r"\s+(?:mark|point)\b"   # 「at the 2-second mark」 — 「over the 4 s of the take」는 길이다
                   r"|(?<![\w.])" + _초 + r"\s*(?:[:—–]|(?:after|later|into)\b)", re.I)


def 박자수(글):
    """시간 박자(몇 초에)의 수 — 범위는 한 박자로 세고, 길이 · 판 길이 · 나이는 세지 않는다."""
    범위 = []
    글 = _박자범위.sub(lambda m: 범위.append(1) or " " * len(m.group(0)), 글)
    return len(범위) + sum(1 for _ in _박자점.finditer(글))


def 사람박자수(글):
    """사람 연기의 시간 박자 수 — 물건 · 날씨가 주어로 드러난 문장 조각(「at about 0.5 s rain pours off the awning behind her」 · 「at about 1.6 s the kettle clicks off」)의 박자는 세지 않는다.
    주체(she · 사람 · 몸 낱말 · 이름)가 든 조각 · 주어를 줄인 조각(「1.5 s: turns to the window」) · 모르는 주어(「the magpie pecks twice (about 1.5 s)」)의 박자는 센다 —
    덜 세면 사람 판을 막으니 물건 주어가 분명할 때만 뺀다. 「behind her」의 her는 주체가 아니다. 범위는 줄을 넘겨 써도 한 박자다(「from 0.5 s⏎to 2.0 s」)."""
    n = 0
    for 조각 in re.split(r"[;!?\n]|\.(?!\d)", _박자범위.sub(" § ", 글)):
        k = 조각.count("§") + sum(1 for _ in _박자점.finditer(조각))
        if k and not _주체말.search(조각) and not _이름꼴(조각):
            맨 = _박자점.sub(" ", 조각).replace("§", " ").strip(" ,:—–-()[]")   # 초를 지운 나머지가 물건 주어로 시작하나
            if _물건으로시작(_낱말들(_머리말뗌(맨))): k = 0
        n += k
    return n


def _낱말들(s):
    return re.findall(r"[a-z0-9][a-z0-9'’-]*", s.lower())


def _머리말뗌(s):
    while True:
        m = _머리말.match(s)
        if not m or not m.end(): return s
        s = s[m.end():]


def _꼬리뗌(toks, 구=""):
    """절에서 정지 낱말 바로 앞의 이음 동사 · 정도 부사 · 「calm and」를 떼어 주어만 남긴다 → (낱말들, 주어 곁 동사의 수 "단" · "복" · None, 동사가 있었나).
    정지 낱말이 동사로 시작하면(「stays still」 · 「does not move」) 그 동사가 주어 곁 동사다. 조동사가 끼면(「the can can stay」 · 「will stay」) 수를 알 수 없다."""
    toks = list(toks); 동사 = None; 모름 = False; 있었나 = False
    첫 = (구.split() or [""])[0]
    if 첫 in _단수꼴 or re.match(r"(?:never|no longer|barely|hardly|scarcely) moves\b", 구): 동사, 있었나 = "단", True
    elif 첫 in _복수꼴 or re.match(r"(?:never|no longer|barely|hardly|scarcely) move\b", 구): 동사, 있었나 = "복", True
    elif 첫 in _이음동사 or 첫 in ("stops", "stop", "freezes", "freeze", "froze", "makes", "make"): 있었나 = True
    if (첫 in _기본형 or 첫 in ("move", "freeze")) and toks and toks[-1] in _조동사: toks.pop(); 모름 = True
    while toks:
        t = toks[-1]
        if t in _정도말: toks.pop()
        elif t in _이음동사:
            toks.pop(); 있었나 = True
            if t in _조동사: 모름 = True
            else: 동사 = "단" if t in _단수꼴 else "복" if t in _복수꼴 else None
            if t in _기본형 and toks and toks[-1] in _조동사: toks.pop(); 모름 = True
        elif t in ("and", "but", "yet", "or"):
            toks.pop()
            if toks and toks[-1] not in _물건 and toks[-1] not in _이음동사 and toks[-1] not in _한정사: toks.pop()   # 「stays calm and ▁」의 calm
        else: break
    return toks, (None if 모름 else 동사), 있었나


def _꼬리시작(t):
    return t in _꼬리표 or t in _분사 or (len(t) > 4 and t.endswith(("ed", "ing")) and t not in _물건)


def _꾸밈되나(t):
    """물건 앞 꾸밈말로 받는 낱말 — 아는 물건(「door handle」) · 꾸밈씨 · 수량사 · 숫자 · 소유격(「Minjae's」) · 분사(「folded」 · 「sliding」) · 아는 낱말이 든 붙임표 말(「pale-blue」)."""
    if t in _물건 or t in _꾸밈씨 or t in _수량사 or t[0].isdigit() or t.endswith(("'s", "’s")): return True
    if 생물낱말.fullmatch(t): return False
    if "-" in t: return any(x in _꾸밈씨 or x in _물건 for x in t.split("-"))
    return len(t) > 4 and t.endswith(("ed", "ing"))


def _물건덩이(toks, 수=None, 이름꼴=frozenset()):
    """낱말들이 통째로 「물건 주어」인가 — (한정사) 꾸밈말 + 아는 물건 (+ 전치사구 · 분사구) [and 같은 꼴 …]. 머리 낱말이 모르는 낱말이면 물건이 아니다.
    수: 주어 곁 동사의 수 — 덩이가 하나일 때 머리 낱말의 수와 다르면 물건 주어가 아니다(「the other waves and ▁stays still」의 waves는 동사).
    모르는 꾸밈말(「the pull tab」의 pull)은 하나만, 바로 뒤가 머리 낱말일 때만 받는다 — 그 나열이 한정사로 시작하고, 수가 맞고, 동사 꼴(-s · -ing · -ed)도 사람 꼴(-er · -or · -ist …)도 아닐 때.
    「the waiter pours water and ▁stays still」 · 「the director watches monitor and ▁stays still」 · 「the janitor light ▁stays still」 · 「then grabs cup and ▁stands still」은 그래서 물건 주어가 아니다.
    이름꼴(대문자로 시작한 낱말)은 꾸밈말로 받지 않는다. 「a pair of chopsticks」 · 「a row of bottles」는 of 뒤가 머리다.
    그림자 · 비친 모습은 사람의 것(her shadow · Minjae's shadow · the shadow of the man)이면 그 사람이 멈춘 것이다."""
    i, n, 덩이, 모름쓴, 한정있음 = 0, len(toks), [], False, False
    while True:
        여럿 = 소유 = 묶음 = False
        if i < n and (toks[i] in _한정사 or toks[i] in _수량사):
            여럿 = toks[i] in _여럿말; 소유 = toks[i] in _사람소유; 한정있음 = True; i += 1
            if i < n and toks[i] == "of": i += 1
            if i < n and toks[i] in _한정사: 소유 = toks[i] in _사람소유; i += 1
        if i + 1 < n and toks[i] in _묶음말 and toks[i + 1] == "of":
            묶음 = True; i += 2
            if i < n and toks[i] in _한정사: 소유 = toks[i] in _사람소유; i += 1
        먹음, 모름뒤 = [], -1
        while i < n and toks[i] not in ("and", "or"):
            t = toks[i]
            if _꼬리시작(t):
                if 먹음 and 먹음[-1] in _물건: break
                if t in _꼬리표: return False   # 머리 낱말 없이 전치사가 왔다 — 「everyone else in the frame」 · 「Seojin in the foreground」
            if t in _주어대명사 or t in _한정사 or len(먹음) >= 6: return False
            if t.endswith(("'s", "’s")) and t[:-2] not in _물건: 소유 = True   # 「the building's shadow」는 물건의 그림자다
            if 모름뒤 >= 0: 모름뒤 += 1
            if not _꾸밈되나(t):
                if (모름쓴 or not 한정있음 or 수 is None or t in 이름꼴 or 생물낱말.fullmatch(t) or t in _이음동사 or t in _조동사
                        or not re.fullmatch(r"[a-z][a-z-]*", t) or t.endswith(("s", "ing", "ed")) or _사람꼴뒤.search(t)): return False
                모름쓴 = True; 모름뒤 = 0
            elif 모름뒤 > 1: return False   # 모르는 낱말 뒤에는 머리 낱말 하나만 — 「the director watches monitor」는 이름씨 나열이 아니다
            먹음.append(t); i += 1
        if not 먹음 or 먹음[-1] not in _물건: return False
        j = i
        while i < n and toks[i] not in ("and", "or"):
            i += 1
            if i - j > 14: return False
        if 먹음[-1] in _딸린것 and (소유 or any(생물낱말.fullmatch(t) or t in 이름꼴 for t in toks[j:i])): return False
        덩이.append((먹음[-1] in _복수물건, 여럿 or any(t in _여럿말 for t in 먹음[:-1]), 묶음))
        if i >= n: break
        i += 1
        if i >= n: return False
    if len(덩이) == 1:
        복, 여럿, 묶음 = 덩이[0]; 머리수 = "복" if 복 else "단"
        if not 묶음 and ((여럿 and 머리수 == "단") or (수 and 수 != 머리수)): return False
    elif 모름쓴 and 수 != "복": return False
    return True


def _물건머리(toks):
    """낱말들이 물건 주어로 시작하는 절인가 → None(아니다) | "단" | "복"(머리가 복수거나 and로 이은 나열) — (한정사) 꾸밈말 + 아는 물건 [and 같은 꼴] 바로 뒤가 끝 · 아는 동사 · 전치사일 때만.
    물건 뒤에 모르는 낱말이 오면 그 낱말이 주어다(「the shop assistants wait」 · 「the camera operator stands」) — 물건 주어가 아니다."""
    i, n, 복, 덩이수 = 0, len(toks), False, 0
    if not n: return None
    while True:
        if i < n and (toks[i] in _한정사 or toks[i] in _수량사):
            복 = 복 or toks[i] in _여럿말; i += 1
            if i < n and toks[i] == "of": i += 1
            if i < n and toks[i] in _한정사: i += 1
        먹음 = []
        while i < n and len(먹음) < 6 and _꾸밈되나(toks[i]) and not (먹음 and 먹음[-1] in _물건 and toks[i] in _물건동사): 먹음.append(toks[i]); i += 1
        if not 먹음 or 먹음[-1] not in _물건: return None
        덩이수 += 1; 복 = 복 or 먹음[-1] in _복수물건
        if i >= n: break
        if toks[i] in ("and", "or"): i += 1; continue   # 나열 — 다음 것도 물건이어야 한다
        if not (toks[i] in _물건동사 or toks[i] in _이음동사 or toks[i] in _꼬리표 or toks[i] in _조동사): return None
        break
    return "복" if 복 or 덩이수 > 1 else "단"


def _물건으로시작(toks):
    return _물건머리(toks) is not None


def _산것으로시작(조각, toks, 사람만=False):
    """절이 사람 · 동물 · 몸 · 이름 주어로 시작하나 — 첫 동사 앞(낱말 다섯까지)을 본다. 사람만=True면 사람(대명사 · 사람 낱말 · 이름)만 — 동물 · 몸은 빼고 본다."""
    if toks[0] in ("she", "he", "we", "you", "i"): return True
    이름 = _이름꼴(조각)
    for t in toks[:5]:
        if t in _이음동사 or t in _물건동사: break
        if t in 이름 or re.fullmatch(_사람명사, t): return True
        if not 사람만 and (re.fullmatch(_동물명사, t) or re.fullmatch(_몸명사, t)): return True
    return False


def _앞주어(문장들, 그것=False, 여럿만=False):
    """주어가 없는 절 · 대명사 주어(it · they …)가 가리키는 것 — 가까운 절부터 거슬러 본다 → "물건" | "사람" | None(모름).
    물건 주어로 시작하는 절(「the cup lands …」)을 만나면 물건, 사람 · 동물 · 몸 · 이름으로 시작하는 절을 만나면 사람. 「calm」 · 「once open」 같은 짧은 토막은 건너뛴다.
    그것=True(「it」): 사람(she · the woman · Sua)은 「it」으로 받지 않으니 그 절은 물건을 다루는 절로 보고, 동물 · 아기 · 몸으로 시작하는 절만 사람으로 본다.
    여럿만=True(「they」): 복수 머리나 and로 이은 물건 주어만 물건으로 본다 — 「Rain pours off the awning. They barely move.」의 They는 비가 아니다."""
    for 문장 in 문장들:
        for 조각 in reversed(_조각끝.split(문장)):
            toks = _낱말들(_머리말뗌(조각))
            if not toks or toks[0] in ("it", "they", "this", "that", "these", "those", "both"): continue   # 그 대명사의 앞말은 더 앞에 있다
            머리 = _물건머리(toks)
            if 머리: return "물건" if not 여럿만 or 머리 == "복" else None
            if 그것:
                if _그것사람.search(" ".join(toks[:5])): return "사람"   # 「the dog hangs calmly and it ▁stays still」 · 「she lifts her hand and it …」
                if _산것으로시작(조각, toks, 사람만=True): return "물건"   # 「she sets the can down and it ▁stays still」의 it은 사람이 아니다
            elif _산것으로시작(조각, toks): return "사람"
            if len(toks) <= 3 and not (set(toks) & _한정사): continue
            return None   # 주어를 모르는 절
    return None


def _나열에사람(이문장):
    """「The woman, the cup and the bottles ▁stay still」 — 절 앞의 쉼표 토막이 사람 · 몸 · 이름으로 끝나는 짧은 이름씨구(동사 · 전치사 없음)면 나란한 주어다.
    「Behind her, the lamp …」 · 「she lifts the cup, the can …」 · 「one hand on his chest, the can …」은 아니다."""
    for 조각 in reversed(이문장.split(",")):
        toks = _낱말들(조각)
        if not toks: continue
        if len(toks) > 4 or any(t in _전치사 or t in _물건동사 or t in _이음동사 or t in _연기동사집 for t in toks): return False
        if re.fullmatch(_사람명사 + "|" + _가리킴명사 + "|" + _몸명사, toks[-1]) or toks[-1] in _이름꼴(조각): return True
    return False


def _주어판정(절, 앞, 구="", 종류="연기", 사람없음=False):
    """정지 낱말 앞 절의 주어 → "물건" | "사람" | "모름"(드러난 모르는 주어) | "빈"(주어 없는 절) | "그들"(they · both) | "장면"(장면 전체).
    물건: 주어가 아는 물건 덩이(「the door and every sticky note」)거나, 「she lifts the cup and the can ▁stays still」처럼 동사가 있는 절 뒤에 접속사로 이은 물건 주어거나, it이 물건 절을 가리킨다.
      사람 없는 판(사람없음)에서는 주어 없는 절 · they도 앞 절의 물건을 따라간다. 곁 · 카메라 칸의 it과, 같은 칸의 복수 물건을 받는 they도 물건이다.
    사람: 주어에 사람 · 동물 · 몸 낱말이나 이름이 드러나 있다. 물건 나열 앞 쉼표 토막이 사람이어도 사람이다(「The woman, the cup and the bottles ▁stay still」).
    무엇을 걸지는 사람정지낱말이 칸 종류와 판의 상태로 정한다 — 연기 글에서는 물건이 아니면 모두 걸린다."""
    몸통 = _머리말뗌(절)
    toks, 수, 동사있음 = _꼬리뗌(_낱말들(몸통), 구)
    끝들 = [m.end() for m in _문장끝.finditer(앞)]
    이문장 = 앞[(끝들[-1] if 끝들 else 0):len(앞) - len(절)]   # 같은 문장에서 이 절 앞까지
    앞문장 = 앞[(끝들[-2] if len(끝들) > 1 else 0):(끝들[-1] if 끝들 else 0)]
    연기 = 종류 == "연기"
    if not toks:   # 주어 없는 절(「…, perfectly still」 · 문장 첫머리의 「Perfectly still.」 · 「Hold still.」)
        return "물건" if 연기 and 사람없음 and _앞주어([이문장, 앞문장]) == "물건" else "빈"
    if _장면주어(toks, 낱말도=종류 != "카메라"):   # 「then all is still」은 장면, 「all stay still」은 사람들이다
        return "사람" if toks[0] == "all" and 수 != "단" else "장면"
    이름꼴 = _이름꼴(몸통)
    if toks in _그것주어 or (toks[0] == "it" and len(toks) > 1 and (toks[1] in _물건동사 or toks[1] in _이음동사)   # 「it keeps exactly the shape of the first frame and ▁stays still」
                          and not 생물낱말.search(" ".join(toks)) and not (set(toks) & 이름꼴)):
        if not 연기: return "물건"
        가리킴 = _앞주어([이문장, 앞문장], 그것=True)
        return "모름" if 가리킴 != "사람" and _그것산것.search(앞) else (가리킴 or "물건")
    if toks in _그들주어:
        return "물건" if (사람없음 or not 연기) and _앞주어([이문장, 앞문장], 여럿만=True) == "물건" else "그들"
    쉼표뒤 = len(앞) > len(절) and 앞[len(앞) - len(절) - 1] == ","
    if _물건덩이(toks, 수, 이름꼴):
        return "사람" if 쉼표뒤 and _나열에사람(이문장) else "물건"
    for 사이 in ("and", "then", "with"):
        if 사이 not in toks: continue
        k = len(toks) - 1 - toks[::-1].index(사이)
        앞쪽, 뒤쪽 = toks[:k], toks[k + 1:]
        if not 뒤쪽 or not _물건덩이(뒤쪽, 수, 이름꼴): continue
        # 접속사 뒤의 물건이 그 동사의 주어이려면 앞쪽이 절이어야 한다(동사가 있다) — 「she and the bottles ▁stay still」의 she는 나란한 주어다
        if 동사있음 and 사이 != "with" and any(t in _물건동사 or t in _이음동사 or t in _연기동사집 for t in 앞쪽): return "물건"
        if not 생물낱말.search(" ".join(앞쪽)) and not (set(앞쪽) & 이름꼴) and _물건으로시작(앞쪽): return "물건"   # 「the turbine stands with its blades ▁completely still」
    return "사람" if 생물낱말.search(" ".join(toks)) or (set(toks) & 이름꼴) else "모름"


def _꾸밈자리(글, m):
    """「a frozen dumpling」 · 「the frozen pine needles」처럼 이름씨를 꾸미는 자리 → "물건"(걸지 않는다) · "사람"(「an expressionless face」 · 「a motionless portrait shot of the woman」) ·
    "장면"(「a frozen scene」) · None(서술 자리이거나 모르는 이름씨 — 주어를 본다).
    꾸밈 자리는 앞이 한정사 · 꾸밈말 · 전치사거나 절의 첫머리일 때뿐이다 — 「she stands frozen staring at the door」 · 「he stays expressionless the whole shot」처럼 앞이 동사면 서술 자리다.
    「perfectly still」 같은 still 구는 꾸밈 자리로 풀지 않는다(「a perfectly still lake」도 걸린다 — 넣었다가 「she is a perfectly still statue」가 풀려 뺐다)."""
    w = m.group(0).lower()
    if w not in _꾸밈말: return None
    뒤 = re.match(r"[ \t]+((?:[A-Za-z][A-Za-z'’-]*[ \t]*){1,7})", 글[m.end():])
    if not 뒤: return None
    온 = 뒤.group(1).lower().split(); 낱 = 온[:3]
    if 낱[0] in _서술뒤 or 낱[0] in _한정사 or 낱[0].startswith("mid"): return None
    앞낱 = re.search(r"([A-Za-z][A-Za-z'’-]*)[ \t]+$", 글[:m.start()])   # 바로 앞 낱말(사이에 구두점이 없을 때)
    if not 앞낱 and 낱[0].endswith("ing") and 낱[0] not in _물건: return None   # 절 첫머리의 「Frozen staring at the door, she …」
    if 앞낱:
        앞 = 앞낱.group(1).lower()
        if not (앞 in _한정사 or 앞 in _수량사 or 앞 in _꾸밈씨 or 앞 in _전치사 or 앞 in ("and", "or")): return None
    끝 = len(낱)
    for i, t in enumerate(낱):   # 꾸밈받는 이름씨는 전치사 · 접속사 앞까지다 — 「the frozen lake behind her」의 her는 호수를 꾸미는 말이 아니다
        if t in _서술뒤 or t in _꼬리표: 끝 = i; break
    머리, 나머지, 이름들 = 낱[:끝], 온[끝:], _이름꼴(뒤.group(1))
    if w in _늘사람꾸밈 or any(t in _사람것 or 생물낱말.fullmatch(t) for t in 머리) or (set(머리) & 이름들): return "사람"   # 「an expressionless face」 · 「a frozen Sua」
    if 나머지[:1] == ["of"] and (생물낱말.search(" ".join(나머지[1:5])) or (set(나머지[1:5]) & 이름들)): return "사람"   # 「a frozen tableau of the family」
    if any(t in _장면낱말 for t in 머리): return "장면"
    if any(t in _물건 for t in 머리): return "물건"
    # 모르는 이름씨 — 얼린 것은 음식이 흔하다(「frozen yogurt」 · 「frozen berries」), 사람 꼴(「a frozen florist」)이나 다른 꾸밈말이면 주어를 본다
    return "물건" if w == "frozen" and 머리 and not any(_사람꼴뒤.search(t) for t in 머리) else None


def 사람정지낱말(글, 종류="연기", 사람없음=False):
    """글에서 사람에게 정지를 시키는 낱말(소문자 · 겹침 없이 가나다순). 풀어 주는 갈래는 머리 주석 ②의 목록뿐이다.
    종류 "연기"(ACTION · WHO · SHOT 줄 · 모르는 라벨 줄 · 컷표 연기 칸): 주어가 아는 물건이 아니면 모두 건다 — 모르는 낱말 · 이름 · they · 주어 없는 절 · 장면 전체.
    종류 "곁"(LOOK · NOTE · PHYSICS · 머리 글 …): 드러난 모르는 주어만 물건으로 봐 준다. 종류 "카메라"(CAMERA · FRAME): 주어 없는 정지 말도 카메라의 것으로 본다.
    사람없음(사람 없는 판 — 인물 []이거나 사람 기척이 전혀 없는 판): 장면 전체를 멈추는 말과, 곁 칸의 주어 없는 정지 말, 앞 절의 물건을 받는 주어 없는 절 · they를 물건의 것으로 푼다."""
    out = set()
    글 = _대사.sub(lambda q: " " * len(q.group(0)) if re.search(r"[가-힣]", q.group(0)) else q.group(0), 글)   # 따옴표 안 한국어(대사 · 화면 글)는 연기 지시가 아니다 — 길이는 그대로 두고 비운다
    for m in 정지낱말.finditer(글):
        w = re.sub(r"\s+", " ", m.group(0).lower()).strip(" ,")
        앞 = 글[max(0, m.start() - 400):m.start()]
        끝들 = [x.end() for x in _절끝.finditer(앞)]
        절 = 앞[(끝들[-1] if 끝들 else 0):]
        if 정지부정_부사.search(절) or 정지부정_주어.search(절): continue
        if re.match(r"(?:barely|hardly|scarcely) mov", w) and re.search(r"\b(?:lips|mouth)\s*$", 절, re.I): continue   # 「his lips barely moving: "네."」는 말하는 결이다
        꾸밈 = _꾸밈자리(글, m)
        if 꾸밈 == "물건": continue
        if _장면말.match(w) or 꾸밈 == "장면": 주어 = "장면"
        elif 꾸밈 == "사람" or _늘사람.match(w) or _사람말.search(w): 주어 = "사람"
        else: 주어 = _주어판정(절, 앞, w, 종류, 사람없음)
        if 주어 == "물건": continue
        if 주어 == "장면" and (사람없음 or 종류 == "카메라"): continue   # 사람 없는 판의 장면 전체 말은 물건의 것이고, 카메라 칸의 「no other movement」는 카메라의 것이다
        if 주어 == "모름" and 종류 != "연기": continue   # 곁 · 카메라 칸의 드러난 모르는 주어(「PHYSICS: the odd gizmo stays still」)
        if 주어 == "빈" and (종류 == "카메라" or (종류 == "곁" and 사람없음)): continue   # 카메라 칸의 주어 없는 정지 말은 카메라의 것이다
        out.add(w)
    return sorted(out)


def 사람글(글, 칸=None):
    """정지 말을 볼 글 [(이름, 글, 종류)] — "연기": ACTION(샷마다 따로) · WHO · SHOT 줄의 글 · 모르는 라벨 줄(「YUNA:」 · 「END:」), ACTION 칸이 없는 풀어 쓴 지시문의 본문.
    "카메라": CAMERA · FRAME 칸. "곁": 그 밖의 아는 라벨 칸(LOOK · PHYSICS · NOTE …)과 ACTION 칸이 있는 지시문의 머리 글(첫 장 줄 「@이미지 1 is the exact first frame …」도 본다)."""
    칸 = 칸들(글) if 칸 is None else 칸
    act = 연기글(글, 칸)
    out = [("ACTION", t, "연기") for l, t in 칸 if l == "ACTION" and t.strip()]   # 샷마다 따로 — 앞 샷의 절이 뒤 샷 대명사의 앞말이 되지 않는다
    for l, t in 칸:
        if l == "ACTION" or not t.strip(): continue
        if not l: out.append(("본문", t, "곁" if act.strip() else "연기"))
        elif l in ("CAMERA", "FRAME"): out.append((l, t, "카메라"))
        elif l == "WHO" or l.startswith("SHOT") or l not in 아는라벨: out.append((l, t, "연기"))
        else: out.append((l, t, "곁"))
    return out


def 사람판단(글, 인물=None, 칸=None):
    """이 판에 사람이 나오나 → (사람 판인가, 표와 어긋남, 사람 없는 판인가).
    사람 판(→ ACTION 칸 · 사람의 박자를 요구한다): 컷표 그 컷의 「인물」(이나 _순서.json 판의 「인물」)에 이름이 있거나, 글에 확실한 증거(_센증거)가 있다 — ACTION · WHO · SHOT 줄 ·
      사람 이름 줄 · (ACTION 칸 없는 글의) 본문에서. 표가 없는 판은 약한 증거(model · speaker 같은 낱말 · 「이름 + 연기 동사」 · WHO 칸의 글)도 본다.
    표와 어긋남: 인물이 []인데 확실한 증거가 있다(손님 · 행인만 나오는 컷을 []로 적기 쉽다). 약한 증거로는 걸지 않는다 — []라고 밝힌 판을 상품 이름 · 「the new model」로 막지 않게.
    사람 없는 판(→ 장면 전체를 멈추는 말 · 주어 없는 정지 말을 물건의 것으로 푼다): 인물이 []이고 사람 증거(확실한 것 · model 같은 낱말)가 없거나, 표가 없는 판에 사람 증거도
      사람을 가리킬 수 있는 말(_기척 — 대명사 · 사람 낱말 · 몸 낱말 · 이름일 수 있는 낱말)도 하나도 없다. 기척만 있는 판은 박자는 요구하지 않되 정지 말은 사람 판처럼 본다."""
    if isinstance(인물, (list, tuple)) and len(인물): return True, False, False
    칸 = 칸들(글) if 칸 is None else 칸
    부분 = [(l, 사람부정구.sub(" ", t)) for l, t in 칸]
    act = " ".join(t for l, t in 부분 if l == "ACTION")
    who = " ".join(t for l, t in 부분 if l == "WHO")
    샷글 = " ".join(t for l, t in 부분 if l.startswith("SHOT"))
    모르는줄 = [(l, t) for l, t in 부분 if l and l != "ACTION" and l not in 아는라벨 and not l.startswith("SHOT")]
    # 사람 이름 줄(YUNA: · MAN: · SHARK:)만 — 물건 이름 줄(SHIP: · KNIT: · CLEAR UMBRELLA: · CAN_REVEAL:)은 사람을 말해도 그 판에 사람이 나온다는 증거가 아니다
    이름줄 = " ".join(t for l, t in 모르는줄 if not _물건줄(l))
    본문 = "" if act.strip() else 첫장줄.sub(" ", " ".join(t for l, t in 부분 if not l))
    연기 = " ".join((act, 샷글, 본문))
    who없음 = bool(re.search(r"\b(?:no|none|nobody|not any|without|n/a)\b", " ".join(t for l, t in 칸 if l == "WHO"), re.I))   # 「WHO: no people in this shot.」
    센 = _센증거(연기) or _센증거(who) or _센증거(이름줄, 주어만=True)
    if isinstance(인물, (list, tuple)): return 센, 센, not 센 and not _낱말증거(연기, 약한=True)   # 인물 [] — 확실한 증거가 있을 때만 사람 판 · 어긋남, 「the model sits …」가 있으면 사람 없는 판으로 믿지는 않는다
    있음 = 센 or _낱말증거(연기, 약한=True) or _이름연기(연기) or bool(_이름꼴(who)) or (bool(re.search(r"[A-Za-z]", who)) and not who없음)
    return 있음, False, not 있음 and not _기척(" ".join((연기, who, 이름줄)))


def 사람지시문검사(글, 낼판=False, 인물=None, 소리만=False, 박자최소=1):
    """지시문 글 하나 → [(등급, "연기", 글)].
    걸림: 사람을 멈추는 말(still · holds the pose · motionless · frozen · expressionless …) — 어느 칸에서든(사람글 · 사람정지낱말) / 사람이 나오는 판의 ACTION에 사람의 시간 박자
          (몇 초에 · 누가 무엇을)가 없거나 모자란다 / 표는 사람 없는 컷(인물 [])인데 지시문에 사람이 나온다.
    낼판=True(내기 도구 · 이 도구의 --지시문): 사람이 나오는데 ACTION: 칸이 없으면 걸림 — 박자를 볼 칸이 없어 굳은 사람을 낳은 풀어 쓴 지시문이 그대로 나간다. False(꾸러미점검)면 주의.
    주의: 「start from it unchanged」 첫 줄 + 사람 — 시작 자세 첫 줄로 바꾼다(m2v에서 사람을 붙든다).
    인물: 그 판 컷의 인물 목록(컷표 · _순서.json). 소리만=True(목소리 판)는 그림을 쓰지 않으니 보지 않는다.
    박자최소: ACTION에 있어야 할 사람의 시간 박자 수 — 컷표(틀 2)의 인물 컷에 이어진 판은 2(컷표 「연기」가 둘 이상이고 지시문은 그것을 그대로 옮긴다), 그 밖의 사람 판은 1."""
    if 소리만: return []
    칸 = 칸들(글); out = []
    있음, 어긋남, 없음 = 사람판단(글, 인물, 칸)
    if 어긋남: out.append(("걸림", "연기", "컷표에는 사람 없는 컷(인물: [])인데 지시문에 사람이 나온다 — 표의 「인물」 칸을 채우거나 지시문에서 사람을 뺀다(점검표 26)"))
    본 = set()
    for 누구, 부분, 종류 in 사람글(글, 칸):
        for w in 사람정지낱말(부분, 종류, 없음):
            if (w, 누구) in 본: continue
            본.add((w, 누구))
            out.append(("걸림", "연기", f"사람 정지 낱말 「{w}」({누구}) — 숨 · 눈 · 무게 · 손 · 머리칼의 연기 박자로 바꾼다(점검표 26). 물건을 멈추는 말이면 주어(the can · the door)를 밝혀 PHYSICS: 줄에 쓰고, "
                        "사람 없는 판이면 인물을 []로 밝힌다(컷표 · 컷표 없는 편은 _순서.json 그 판)"))
    if not 있음: return out
    act = 연기글(글, 칸)
    if act.strip():   # 박자는 ACTION 칸 안에서, 사람의 것만 센다 — 샷 머리의 「SHOT 1 (0–2 s)」 · CAMERA 줄의 초 · 물건의 박자는 사람 연기의 박자가 아니다
        n = 사람박자수(act)
        if not n:
            out.append(("걸림", "연기", "사람 연기에 시간 박자 없음 — ACTION에 「at about 0.6 s she …」처럼 몇 초에 누가 무엇을 하는지(점검표 26). 사람 없는 컷이면 인물을 []로 밝힌다(컷표 · 컷표 없는 편은 _순서.json 그 판)"))
        elif n < 박자최소:
            out.append(("걸림", "연기", f"사람 연기 박자가 {n}개뿐 — 컷표 「연기」의 박자(둘 이상)를 ACTION에 초와 함께 그대로 옮긴다(범위 「from 0.8 s to 1.6 s」는 한 박자 · 점검표 26)"))
    else:   # ACTION 칸 없이 풀어 쓴 지시문 — 박자를 볼 칸이 없다
        out.append(("걸림" if 낼판 else "주의", "연기", "사람이 나오는데 ACTION: 칸이 없다 — 사람 연기의 시간 박자를 보지 못했다, 지시문 틀대로 ACTION: 줄에 박자를 적는다(점검표 26)"))
    if 시작그대로.search(글):
        out.append(("주의", "연기", "「start from it unchanged」가 사람을 붙든다 — 시작 자세 첫 줄로(26 — 굽기 시트 지시문 틀: 「@이미지 1 shows her starting pose … the picture never holds still」)"))
    return out


# 대사 빠르기(2026-11-18 · 7번 「사랑 한 칸」 1화 앞 30초) — 시댄스는 대사를 초당 4~5자로, 지시한 박자보다 0.5~1.5초 늦게 말한다.
#   원본 컷 길이(평균 1.3초)로 옮긴 콘티는 받은 판을 컷표 구간대로 이으면 대사가 중간에 잘리고(30.5초), 말을 다 들리게 이으면 37.8초가 됐다.
#   11-06 한강 편의 고침(끝나는 초 + 말 빠르기 줄 — 3.9 → 2.3초)이 현장 노트에만 있어 1화 대사 판 37개가 그 줄 없이 나갔다. 그래서 내기 전에 보인다.
#   주의로 둔다 — 이미 빠른 줄은 더 빨라지지 않고, 진행 중인 다른 편의 판을 막지 않으려고. 따옴표 안 한글 8자(약 1.1초)부터 본다. 목소리 판(소리만)은 보지 않는다.
대사따옴 = re.compile(r'["“]([^"”]*[가-힣][^"”]*)["”]')
빠르기줄 = re.compile(r"syllables? (?:per|a) second|in one (?:quick |single )?breath|^\s*PACE\s*:"
                  r"|(?:line|words?|sentence|speaking|speech)\s+(?:is\s+|are\s+)?(?:all\s+|fully\s+)?(?:finished|done|over|ends?|ended)\s+by"
                  r"|finish(?:es|ed)?\s+(?:the\s+(?:whole\s+)?(?:line|sentence)|speaking|the\s+last\s+word)\s+by", re.I | re.M)


def 대사빠르기검사(글, 소리만=False):
    """지시문 글 하나 → [(등급, "대사", 글)]. ACTION 칸(없으면 글 전체)의 따옴표 안 한국어 대사가 8자 이상인데 말 빠르기 줄이 없으면 주의."""
    if 소리만: return []
    act = 연기글(글) or 글
    자 = sum(len(re.findall(r"[가-힣]", m.group(1))) for m in 대사따옴.finditer(act))
    if 자 < 8 or 빠르기줄.search(글): return []
    return [("주의", "대사", f"대사 {자}자에 말 빠르기 줄이 없다 — 시댄스는 초당 4~5자로 늘여 말해 원본 컷보다 길어진다(7번 1화 앞 30초: 컷표 구간 30.5초 → 말을 다 들리게 이으면 37.8초). "
                           "ACTION에 「the whole line finished by 2.2 s」처럼 끝나는 초를, PACE: 줄에 「about seven syllables per second, in one breath, no pause between sentences」를 적는다"
                           "(현장 노트 영상_ffmpeg_자막 「시댄스(드리미나)가 낸 대사가 초당 3~4자로 늘어지고」)")]
