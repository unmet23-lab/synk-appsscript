"""가면 토론 아홉째 장면(다음 날 아침) — 실사 컷 일곱(P1~P7)의 Seedream 시작 그림 지시문(이미지지시문/<컷>.txt)과 참고 순서(정지/_굽기표.json)를 짓는다.
장소 · 빛 · 인물 · 소품 문장은 컷표.json에서 글자 그대로 가져온다(G11 · 51). 컷마다 다른 것은 REFS · MOMENT · FRAME · NOT뿐이다.
아침 빛과 자리는 일곱째 장면의 아침 컷(M6 사장님 얼굴 · M9 계산대 앞 단골)과 아침 가게 넓은 그림을 참고로 굽는다. 클로즈업은 장소를 한 문장으로 줄여야 넓게 나오지 않는다(VID-SDR-01).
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
    return f"{p['묘사']} {p['옷']} {p['점']} Skin marks: only exactly as in the face reference. {결}"


손 = "Her hand: she is 34 years old - a mature adult Korean woman who owns a small cafe; short clean unpainted nails, a plain cream linen sleeve rolled to the forearm. No rings, no watch, no moles or marks on her hand. Real skin texture on her hand: visible pores and fine lines, unretouched."
글없음 = 'No readable text, letters, logos or watermark anywhere.'
판흐림 = 'The chalkboard menu behind her is only a soft blur with no readable writing.'
짧은아침 = ('A small cafe in Seoul early on a weekday morning, at its honey-coloured wooden counter.',
          'Low, soft golden morning sunlight from the large shop window at the left of the frame; warm pendant lamps glowing softly in the background.')
# 컷: (참고 그림, MOMENT, FRAME, NOT, 짧은 장소 쓰기)
컷 = {
 'P1': (['ref/인물_사장님.jpg', 'ref/인물_단골.jpg', 'ref/장면_카페아침.png', 'ref/장면_문들어섬.png', 'ref/장면_8_M18.png'],
        "Just after opening, no other customers. She stands on the staff side of the honey-coloured counter, between the counter and the dark grey-green right wall with the espresso machine; the counter top is between her and the room. She is turned three-quarters toward the back of the room, wiping the counter top with a folded dry white cloth. "
        "At the far end of the room he has just pushed the clear glass front door open with one hand and is stepping inside, one foot already over the threshold; the small brass bell above the door is swinging.",
        "The same viewpoint, place and light as Image 3: a wide eye-level shot down the length of the room, a 35mm lens. "
        "The counter runs from the bottom right corner of the frame toward the back of the room along the right wall; she stands on its far side at the right of the frame, about 1.5 m from the camera, the counter's wooden front hiding her below the waist, her face seen in profile turned toward the back of the room. "
        "The glass front door is in the back of the room, a little left of the centre of the frame, about 7 m away, with him in its doorway seen full length and small, facing the camera and walking toward the camera into the room, his body turned a little toward the right edge of the frame where the counter is. Deep focus: both of them sharp.",
        "Exactly two people: her and him; nobody else inside or outside. He is not looking into the lens; she is not looking into the lens. No cup or saucer anywhere. " + 판흐림 + ' ' + 글없음, False),
 'P2': (['ref/인물_사장님.jpg', 'ref/장면_7_M6.png'],
        "She has just looked up from behind the counter toward the door at the left of the frame and recognised someone: a warm smile is starting at the corners of her closed lips, her eyebrows lifted a little, her right hand starting to reach toward the espresso machine beside her.",
        "A chest-up medium close shot at eye level from the customer side of the counter, an oblique angle, a 50mm lens, about 1.3 m from her. Cut at the middle of her chest; her face takes about one fifth of the frame width, a little right of the centre of the frame, turned three-quarters toward the left edge of the frame, her eyes looking off toward the left edge of the frame. "
        "Behind her the dark grey-green wall, a soft blurred chalkboard and the espresso machine, two warm pendant lamps glowing. Low golden morning sun from the left of the frame on her cheek. Shallow depth of field, focus on her eyes.",
        "She is the only person in the photo; she is not looking into the lens. No cup or saucer in her hands. " + 판흐림 + ' ' + 글없음, True),
 'P3': (['ref/인물_단골.jpg', 'ref/장면_7_M9.png', 'ref/장면_계산대앞단골.png'],
        "He stands at the customer side of the honey-coloured counter, both hands in his coat pockets, looking toward the person behind the counter just beside the camera with a small easy smile, his head starting a small nod.",
        "A waist-up shot at eye level from behind the counter, almost straight on, a 50mm lens, about 1.8 m from him. He stands at the centre of the frame, his body square to the camera, his eyes looking just to the right of the lens. "
        "The edge of the counter top runs across the bottom of the frame. Behind him the large shop window with the narrow morning street and the low golden sun, a few empty round wooden tables. Focus on his face.",
        "He is the only person in the photo; he is not looking straight into the lens. Nothing on the counter in front of him: no cup, no tray, no bags. " + 글없음, True),
 'P4': (['ref/장면_7_M6.png'],
        "Her hand, coming in from the bottom right of the frame, has just set a plain white ceramic cup of hot black coffee on its white saucer down on the honey-coloured counter top; her fingertips still rest on the rim of the saucer. A thin wisp of steam rises from the coffee.",
        "An extreme close-up from above at an oblique angle, a 85mm lens, about 0.6 m away, looking down onto the counter top. The cup and saucer sit just left of the centre of the frame, her hand and rolled cream linen sleeve enter from the bottom right. "
        "At the very top of the frame, out of focus, the dark charcoal-grey edge of a wool coat on the customer side. Long low golden morning sunlight falls across the wood from the left of the frame. Very shallow depth of field, focus on her fingertips on the saucer rim.",
        "She is the only person in the photo, and only her hand is seen; no face in the photo. The coffee is plain black with no latte art. " + 글없음, True),
 'P5': (['ref/인물_사장님.jpg', 'ref/장면_7_M6.png'],
        "She stands behind the counter, her eyes lowered toward something just below the bottom of the frame, her lips closed, her shoulders very slightly raised as if she is about to take a small breath before saying something difficult. Her face is serious and a little hesitant.",
        "A tight close-up at eye level from the customer side of the counter, an oblique angle, a 50mm lens, about 0.7 m from her. Her face fills about one third of the frame width, right of the centre of the frame, turned three-quarters toward the left edge of the frame; the top of her shoulders at the bottom of the frame. "
        "Behind her only a soft dark grey-green blur and one warm pendant lamp glow. Low golden morning sun from the left of the frame on her cheek. Very shallow depth of field, focus on her eyes.",
        "She is the only person in the photo; she is not looking into the lens. Not a wide shot: no tables, no window and no counter top visible. " + 글없음, True),
 'P6': (['ref/인물_단골.jpg', 'ref/장면_7_M9.png'],
        "He stands at the counter looking at the person just beside the camera, his eyebrows lifted a little in mild surprise, his lips closed, as if he has just been asked an unexpected question and is about to think.",
        "A tight close-up at eye level from behind the counter, almost straight on, a 50mm lens, about 0.7 m from him. His face fills about one third of the frame width, at the centre of the frame, his eyes looking just to the right of the lens. "
        "Behind him only the soft, glowing blur of the large shop window with low golden morning sun, which rims the edge of his hair. Very shallow depth of field, focus on his eyes behind the round grey glasses.",
        "He is the only person in the photo; he is not looking straight into the lens. Not a wide shot: no tables or counter top visible. No reflections hiding his eyes in the glasses. " + 글없음, True),
 'P7': (['ref/인물_사장님.jpg', 'ref/장면_7_M6.png'],
        "She is looking at the person just beside the camera; her lips are slightly parted as if she was about to answer and no words came, her eyes still and wide open, a quiet, stunned look. Her forehead stays smooth.",
        "An extreme close-up at eye level, almost straight on, a 85mm lens, about 0.8 m from her: from just above her eyebrows to just below her chin, her face filling about half of the frame width at the centre of the frame, her eyes looking just to the left of the lens. "
        "Behind her only a soft dark blur with one warm pendant lamp glow. Low golden morning sun from the left of the frame on her cheek. Very shallow depth of field, focus on her eyes.",
        "She is the only person in the photo; she is not looking straight into the lens. No tears, no smile. " + 글없음, True),
}
이름말 = {'ref/인물_사장님.jpg': 'her face, hair and clothes; the only face reference for her', 'ref/인물_단골.jpg': 'his face, hair, glasses and clothes; the only face reference for him',
         'ref/장면_카페아침.png': 'this cafe in the early morning: the viewpoint down the room, the honey-coloured counter, the dark grey-green wall, the espresso machine and the low golden sun from the window',
         'ref/장면_문들어섬.png': 'the glass front door of this cafe, its dark grey-green frame and the brass bell on its curled bracket, and the way he pushes it open',
         'ref/장면_계산대앞단골.png': 'him standing at the customer side of this counter, seen from behind the counter',
         'ref/장면_7_M6.png': 'the exact early-morning light on her face and the blurred background behind her in this cafe',
         'ref/장면_8_M18.png': 'her standing behind this counter on the staff side, the counter top in front of her',
         'ref/장면_7_M9.png': 'him at this counter in the early morning, his coat and knit, and the large shop window behind him'}
굽기표 = {}
for 이름, (참고, 순간, 틀, 금, 짧게) in 컷.items():
    d = 컷표[이름]; 장 = 표['장면'][d['장면']]
    refs = ' '.join(f'[IMG{i + 1}] Image {i + 1} - {이름말[r]}.' for i, r in enumerate(참고))
    who = ' '.join(사람(p) for p in d['인물']) if 이름 != 'P4' else 손
    props = ' '.join(표['소품'][k]['생김새'] for k, v in d['소품'].items() if v != '화면밖')
    장소글, 빛글 = 장['장소'], 장['빛']
    글 = [머리, f'REFS: {refs}', '', f"SETTING: {장소글}", '', f"LIGHT: {빛글}", 색 + 표['세트'], '']
    if who: 글 += [f'WHO: {who}', '']
    if props: 글 += [f'PROPS: {props}', '']
    글 += [f'MOMENT: {순간}', '', f'FRAME: {틀}', '', f"NOT: {금} {공기[d['실내']]}"]
    open(os.path.join(편, '이미지지시문', f'{이름}.txt'), 'w', encoding='utf8').write('\n'.join(글) + '\n')
    굽기표[이름] = [참고, '16:9']
json.dump(굽기표, open(os.path.join(편, '정지', '_굽기표.json'), 'w', encoding='utf8'), ensure_ascii=False)
print(len(컷), '컷 지시문')
