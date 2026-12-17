"""가면 토론 일곱째 장면(결승) — 실사 컷의 Seedream 시작 그림 지시문(이미지지시문/<컷>.txt)과 참고 순서(정지/_굽기표.json)를 짓는다.
장소 · 빛 · 인물 · 소품 문장은 컷표.json에서 글자 그대로 가져온다(G11 · 51). 컷마다 다른 것은 REFS · MOMENT · FRAME · NOT뿐이다.
M19는 여섯째 장면 M9의 시작 그림(ref/장면_노트북얼굴.png)을 그대로 쓴다(같은 오후, 같은 자리).
굽는 차례: ① 장면_카페아침 · M5 · M13 → ② M6 · M8 · M12 · M14 · M20 → ③ M9 · M10. 얼굴 폭 검사(감정 자리 25%)에 맞춰 M6 · M10 · M13은 고른 판을 당겨 잡고(편집/도구/당겨잡기.py), M15는 M12를 당겨 잡는다. M20은 M19와 구도가 겹치지 않게 창을 보는 옆얼굴로 다시 굽는다
사용: python -X utf8 그림지시문짓기.py <편 폴더>
"""
import json, os, sys

편 = os.path.abspath(sys.argv[1])
표 = json.load(open(os.path.join(편, '컷표.json'), encoding='utf8'))
컷표 = {d['cut']: d for d in 표['detail']}

머리 = 'A 16:9 landscape frame: a film photograph shot on Kodak Vision3 500T motion-picture film, a still from a quiet Korean feature film.'
색 = ('GRADE: Colour grade: cinematic feature-film look with the colour of Kodak Vision3 500T motion-picture film; rich deep blacks, strong but smooth contrast, highlights roll off gently, '
     'restrained saturation, slightly cool shadows against warm amber highlights, subtle fine grain.\n'
     'PALETTE: ')
결 = 'Real skin texture: visible pores and fine peach fuzz, unretouched.'
공기 = {True: 'Indoors: the air is clear, no drifting specks.', False: 'Outdoors: dry pavement, no rain, no puddles.'}


def 사람(이름):
    p = 표['인물'][이름]
    return f"{p['묘사']} {p['옷']} {p['점']} Skin marks: only exactly as in Image 1. {결}"


손 = "She is 34 years old - a mature adult Korean woman who owns a small cafe; short clean unpainted nails, plain cream linen sleeves rolled to the forearms. No moles or marks on her hands. Real skin texture on her hands: visible pores and fine lines, unretouched."
그손 = "He is 26 years old - a mature adult Korean man; short clean nails, the cuff of a charcoal-grey wool coat over a light grey knit at his wrist. No rings, no watch. No moles or marks on his hands. Real skin texture on his hands: visible pores, unretouched."
글없음 = 'No readable text, letters, logos or watermark anywhere.'
판흐림 = 'The chalkboard menu behind her is only a soft blur with no readable writing.'
# 컷이 아닌 장소 기준 그림: 컷표의 어느 장면 문장을 쓸지
장소컷 = {'장면_카페아침': {'장면': '카페아침', '인물': [], '소품': {}, '실내': True}}
# 컷: (참고 그림, MOMENT, FRAME, NOT)
컷 = {
 '장면_카페아침': (['ref/장면_카페낮.jpg'],
        "Just after opening, before the first customer: nobody is in the cafe. The chairs are tucked in neatly at the six small round tables. The counter top is clean and bare except for the espresso machine and the small black tablet on its low black stand at the right end.",
        "A wide shot from a corner of the room at standing eye level, a 24mm lens, the same viewpoint and layout as Image 1: the large shop window along the left side of the frame, the round tables in the middle, the honey-coloured counter along the right with the espresso machine, the chalkboard on the dark grey-green wall behind it, and the glass front door in the back wall between the window and the counter. Long stripes of low golden morning sun lie across the floor, the tables and the front of the counter; the street outside glows pale gold.",
        "No people in the photo. Unlike Image 1, no laptop and no apron are visible, and the light is low golden early-morning sun, not midday light. The chalkboard holds only tiny unreadable chalk marks. " + 글없음),
 'M5': (['ref/인물_단골.jpg', 'ref/장면_문들어섬.png'],
        "Seen from inside the cafe early in the morning: the regular customer has just pushed the glass front door open with one hand and is stepping in from the street, walking toward the camera; the small brass bell on its curled bracket above the inside of the door is swinging. His face is relaxed and friendly, his eyes looking ahead into the cafe toward the counter, lips closed.",
        "Waist-up at eye level, straight on toward the door from inside the shop at the end of the counter, a 35mm lens, about 2.5 m from the door, the same door and viewpoint as Image 2. The dark grey-green door frame makes a frame within a frame around him; the brass bell hangs above the door near the top of the frame; through the glass behind him the narrow street lies in low golden morning sun with long soft shadows, softly out of focus. Focus on his face.",
        "He is the only person in the photo; nobody on the street. Unlike Image 2, the light outside is low warm early-morning sun, not flat white daylight. Street signs are only soft unreadable blurs. " + 글없음),
 'M13': (['ref/인물_단골.jpg', 'ref/장면_폰엎기.png'],
        "He sits at the small round light-oak table in his flat, already dressed for work in his coat, holding a slice of golden buttered toast with one bite taken near his mouth in one hand, chewing. On the table in front of him lies a plain black phone face up, its lit screen showing only one round green dot and one round red dot on dark grey, the same phone as in Image 2. His eyes have just dropped to the phone and his chewing mouth has stopped, lips closed.",
        "Waist-up at seated eye level, straight on across the table, a 35mm lens, about 1.6 m from him. He sits in the centre of the frame; the table edge runs across the lower part of the frame with the white plate, the white mug and the lit phone in the near foreground, the phone a little right of the centre of the frame, seen at a steep angle. Behind him the plain white wall, and at the left of the frame the window with the sheer white curtain glowing with cool morning light. Focus on his face.",
        "He is the only person in the photo. The phone screen shows only the two dots, no text and no name. Unlike Image 2, this is a light-oak table at home, not a honey-coloured counter, and there is no notebook. " + 글없음),
 'M6': (['ref/인물_사장님.jpg', 'ref/장면_카페아침.png'],
        "Early morning in the cafe. She stands behind the counter facing a customer just beyond the right edge of the frame, about to speak: she has just drawn a small breath, her lips slightly parted, her eyebrows a little raised, a hesitant, hopeful look. Her hands are out of the frame.",
        "Close-up at eye level from an oblique angle, a 50mm lens, from the customer side of the counter about 0.9 m from her. Her face is large, about one third of the frame width, a little left of the centre of the frame, turned three-quarters toward the right edge of the frame. Behind her, softly out of focus, the espresso machine and the dark grey-green wall; a stripe of low golden sun from the left of the frame crosses her shoulder and cheek. Shallow depth of field, focus on her eyes.",
        "She is the only person in the photo; she is not looking into the lens. " + 판흐림 + ' ' + 글없음),
 'M8': (['ref/장면_카페아침.png'],
        "On the honey-coloured counter top, at its front edge on the customer side, her two hands have just set down a shallow honey-coloured wooden tray holding eight small rectangular golden-brown financier cakes, each in its own small clear cellophane bag, in two neat rows of four; one fingertip is nudging a slightly crooked bag straight. A stripe of low golden morning sun falls across the tray. " + 손,
        "An extreme close-up from above at a steep oblique angle, a 50mm lens, about 60 cm from the counter. The tray fills the centre of the frame; her hands are at its far side, entering from the top edge of the frame; the front edge of the counter runs along the bottom of the frame; honey-coloured wood all around.",
        "She is the only person in the photo, seen only as her hands and forearms; no face. Exactly eight bags. No labels, no stickers, no price tag. " + 글없음),
 'M12': (['ref/인물_사장님.jpg', 'ref/장면_카페아침.png', 'ref/장면_명단.png'],
        "Before opening, early morning, no customers. She stands behind the counter holding a plain black smartphone to her right ear; with her other hand she rests the tip of a plain black pen on the first line of a small black-covered notebook lying open on the counter, the same notebook as in Image 3. She stands up straight, waiting for the call to connect, the corners of her mouth lifted in a ready, polite smile, her eyes on the notebook.",
        "Waist-up at standing eye level from the customer side of the counter, an oblique angle, a 35mm lens, about 2 m away. She stands a little right of the centre of the frame behind the counter, turned three-quarters toward the left edge of the frame; the open notebook lies on the counter in front of her in the lower third of the frame, its pages tilted away so the handwriting is only tiny unreadable lines. Behind her the dark grey-green wall and the espresso machine, soft; at the far left the large shop window glows with low golden morning sun. Focus on her face.",
        "She is the only person in the photo. No laptop, no mug and no tray on the counter. The phone screen is against her ear and not visible. " + 판흐림 + ' ' + 글없음),
 'M14': (['ref/장면_폰엎기.png', '정지/M13.png'],
        "Seen from directly above: on the light-oak table from Image 2, his right hand in the cuff of the charcoal-grey wool coat has just picked up the lit phone and is starting to turn it face down; the screen with one green dot and one red dot still faces up. At the upper edge of the frame the rim of the white plate with the toast. " + 그손,
        "A top-down shot from directly overhead, a 50mm lens, about 50 cm above the table, the same composition as Image 1: the phone and his hand in the centre of the frame, his cuff entering from the bottom right of the frame; light-oak wood grain all around.",
        "He is the only person in the photo, seen only as his hand and cuff; no face. Unlike Image 1, the table is pale light oak, and there is no notebook. The phone screen shows only the two dots. " + 글없음),
 'M20': (['ref/인물_사장님.jpg', '정지/M19.png', 'ref/장면_노트북.png'],
        "A quiet afternoon after the lunch rush, no customers. She stands behind the counter beside the open thin silver laptop; she has just lifted her eyes from its screen and turned her head toward the shop door and the large shop window, gazing at them, lips closed, a thoughtful, faraway look.",
        "Close-up in profile at eye level, from her right side behind the counter, a 50mm lens, about 1 m from her. Her face in clean profile is large, about one third of the frame width, in the right half of the frame, looking toward the left edge of the frame; beyond her, at the left of the frame, the large shop window and the glass front door glow softly with warm low afternoon light, out of focus. The edge of the open laptop lid is just visible at the bottom right corner of the frame, soft, its screen not visible. Warm rim light from the window outlines her profile. Shallow depth of field, focus on her eye.",
        "She is the only person in the photo. The laptop screen is not visible. " + 글없음),
 'M9': (['ref/인물_단골.jpg', 'ref/장면_계산대앞단골.png', '정지/M8.png'],
        "Early morning. The regular customer stands at the customer side of the honey-coloured counter, coat on; his eyes have dropped to the tray of bagged financier cakes from Image 3 that sits at the counter edge in front of him, and one hand is reaching toward it, a small pleased look, lips closed.",
        "Waist-up at eye level from an oblique angle, a 50mm lens, from behind the counter about 1.3 m from him, like Image 2. He is a little left of the centre of the frame, turned three-quarters toward the right edge of the frame; the near edge of the counter runs across the bottom of the frame with the tray at the lower middle. Behind him the round tables and the large shop window in low golden morning sun, soft. Focus on his face.",
        "He is the only person in the photo. Exactly eight bags on the tray. Unlike Image 2, the small black tablet is out of the frame and the light is low golden morning sun. " + 글없음),
 'M10': (['ref/인물_사장님.jpg', '정지/M6.png'],
        "Behind the counter she looks down at a plain black desk calculator held low in one hand just at the bottom edge of the frame, its grey keys and display turned toward her; her index finger rests on a key. Her eyes are narrowed a little and her lips pressed together, a doubtful look starting.",
        "Close-up at eye level from an oblique angle, a 50mm lens, about 0.9 m from her, the same place and light as Image 2. Her face is a little right of the centre of the frame, turned three-quarters toward the left edge of the frame, eyes lowered to the calculator; the top half of the calculator's back is at the lower edge of the frame, soft. Behind her the dark grey-green wall and the espresso machine, soft. Focus on her eyes.",
        "She is the only person in the photo. The calculator display is not visible from the camera. " + 판흐림 + ' ' + 글없음),
 'M15': (['ref/인물_사장님.jpg', '정지/M12.png'],
        "A moment later: she is lowering the plain black smartphone from her ear, her ready smile fading into a calm, resigned look; the pen in her other hand rests on the first line of the open notebook, about to draw a line through it.",
        "Exactly the same framing, place and light as Image 2: waist-up from the customer side of the counter, oblique, a 35mm lens; she stands a little right of the centre of the frame behind the counter with the open notebook on the counter in front of her. Focus on her face.",
        "She is the only person in the photo. The phone screen is not visible. " + 판흐림 + ' ' + 글없음),
}
이름말 = {'ref/인물_사장님.jpg': 'her face, hair and clothes; the only face reference', 'ref/인물_단골.jpg': 'his face, hair, glasses and clothes; the only face reference',
         'ref/장면_카페낮.jpg': 'the layout of this cafe: the honey-coloured counter, the dark grey-green wall, the round tables, the glass front door and the large shop window',
         'ref/장면_카페아침.png': 'this cafe in the early morning: the honey-coloured counter, the dark grey-green wall, the espresso machine and the low golden sun from the window',
         'ref/장면_문들어섬.png': 'the glass front door of this cafe seen from inside, its dark grey-green frame and the brass bell on its curled bracket',
         'ref/장면_폰엎기.png': 'the plain black phone with one green and one red dot, and how his hand holds it from above',
         'ref/장면_명단.png': 'the small black-covered notebook and pen on the counter',
         'ref/장면_계산대앞단골.png': 'him standing at the customer side of this counter, seen from behind the counter',
         'ref/장면_노트북.png': 'the exact counter, her clothes, the face-down tablet with its empty stand and the low afternoon light',
         'ref/장면_노트북얼굴.png': 'the open silver laptop on the counter and the afternoon light on her face',
         '정지/M6.png': 'the exact morning light on her face and the background behind her', '정지/M19.png': 'her clothes, hair and the afternoon light in this cafe', '정지/M8.png': 'the exact tray with the eight bagged financier cakes',
         '정지/M12.png': 'the exact framing, the counter, the notebook and the morning light', '정지/M13.png': 'the light-oak table, the white plate with the toast and the lit phone'}
굽기표 = {}
for 이름, (참고, 순간, 틀, 금) in 컷.items():
    d = 컷표.get(이름) or 장소컷[이름]; 장 = 표['장면'][d['장면']]
    refs = ' '.join(f'[IMG{i + 1}] Image {i + 1} - {이름말[r]}.' for i, r in enumerate(참고))
    who = ' '.join(사람(p) for p in d['인물'])
    props = ' '.join(표['소품'][k]['생김새'] for k, v in d['소품'].items() if v != '화면밖')
    글 = [머리] + ([f'REFS: {refs}', ''] if refs else ['']) + [f"SETTING: {장['장소']}", '', f"LIGHT: {장['빛']}", 색 + 표['세트'], '']
    if who: 글 += [f'WHO: {who}', '']
    if props: 글 += [f'PROPS: {props}', '']
    글 += [f'MOMENT: {순간}', '', f'FRAME: {틀}', '', f"NOT: {금} {공기[d['실내']]}"]
    open(os.path.join(편, '이미지지시문', f'{이름}.txt'), 'w', encoding='utf8').write('\n'.join(글) + '\n')
    굽기표[이름] = [참고, '16:9']
json.dump(굽기표, open(os.path.join(편, '정지', '_굽기표.json'), 'w', encoding='utf8'), ensure_ascii=False)
print(len(컷), '컷 지시문')
