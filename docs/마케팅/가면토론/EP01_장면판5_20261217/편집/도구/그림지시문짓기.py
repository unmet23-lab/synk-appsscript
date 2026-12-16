"""가면 토론 다섯째 장면 — 실사 컷 13개와 사무실 참고 그림 하나의 Seedream 시작 그림 지시문(이미지지시문/<컷>.txt)과 참고 순서(정지/_굽기표.json)를 짓는다.
장소 · 빛 · 인물 · 소품 문장은 컷표.json에서 글자 그대로 가져온다(G11 · 51). 컷마다 다른 것은 REFS · MOMENT · FRAME · NOT뿐이다.
인물 기준 그림(ref/지시문/인물_직원.txt)은 손으로 쓴 글이고, 굽기표에만 참고 순서를 더한다.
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


# 컷: (참고 그림, MOMENT, FRAME, NOT)
손 = "She is 34 years old - a mature adult Korean woman who owns a small cafe; short clean unpainted nails, plain cream linen sleeves rolled to the forearms. No moles or marks on her hands. Real skin texture on her hands: visible pores and fine lines, unretouched."
그손 = "He is 26 years old - a mature adult Korean man; short clean nails, the cuffs of a charcoal-grey wool coat over a light grey knit at his wrists. No rings, no watch. No moles or marks on his hands. Real skin texture on his hands: visible pores, unretouched."
글없음 = 'No readable text, letters, logos or watermark anywhere.'
판없음 = 'The chalkboard menu is out of frame.'
컷 = {
 '장면_사무실': ([],
        "The office is quiet at lunchtime and nobody is in view. At one desk an empty grey office chair is pulled in; on the desk stand a black monitor, a keyboard, a mouse and a neat stack of beige document folders.",
        "A medium-wide shot at seated eye level from an oblique angle, a 35mm lens, about 2.5 m from the desk. The desk with the empty chair is in the centre of the frame; the black monitor is seen from its side and back at the right of the desk, so its screen is not visible. Chest-high grey fabric partitions hide the neighbouring desks. Behind the desk the large window with half-raised white roller blinds and the pale grey building across the street, soft.",
        "No people and no hands in the photo. The monitor screen is not visible. " + 글없음),
 'M4': (['ref/인물_직원.jpg', 'ref/장면_사무실.png'],
        "It is lunchtime but she has not left her desk: she sits in front of her monitor holding a half-eaten sandwich in one hand close to her mouth, her other hand resting on the mouse, her eyes fixed on the monitor screen, lips closed and chewing. Her phone in a pale grey case lies face down on the desk beside the keyboard.",
        "Waist-up at seated eye level from an oblique angle, a 35mm lens, about 2 m away, the same desk as Image 2. She sits a little left of the centre of the frame, turned three-quarters toward the right edge of the frame, where her black monitor stands; the monitor is seen from its side and back, so its screen is not visible. On the desk in front of her the keyboard, the mouse, the stack of beige folders and the face-down phone. Behind her the window with half-raised white blinds, soft. Focus on her face.",
        "She is the only person in the photo; nobody else is in view. The monitor screen is not visible. " + 글없음),
 'M5': (['ref/인물_직원.jpg', '정지/M4.png'],
        "At her desk she holds her phone in its pale grey case up in front of her chest with one hand, its screen turned toward her and away from the camera; her thumb rests on the screen. Her eyes are on the phone, lips closed, the corners of her mouth just starting to lift.",
        "Close-up at eye level from an oblique angle, a 50mm lens, about 0.8 m away. The frame is cut just below her collarbones; her face is large, about one third of the frame width, a little right of the centre of the frame, turned three-quarters toward the left edge of the frame. The phone is at the lower left of the frame, seen only from its pale grey back. Behind her the soft window blinds. Focus on her eyes.",
        "She is the only person in the photo. The phone screen is not visible. " + 글없음),
 'M6': (['ref/인물_사장님.jpg', 'ref/장면_카페넓게.png', 'ref/장면_카페낮.jpg'],
        "Lunchtime. The owner stands behind the counter with a folded cream cloth under one hand on the counter top, stopped mid-wipe; her head has just turned toward the small black tablet on its low black stand at the right end of the counter beside her. Its screen faces her and glows softly; from the camera it is seen only at a steep angle as a pale rectangle. She is not looking at the camera: her face is turned in three-quarter profile toward the right edge of the frame and her eyes look down at the tablet screen, lips closed, her eyebrows starting to lift.",
        "Close-up at eye level past the tablet, a 50mm lens, from the customer side of the counter about 0.9 m from her. Her head and shoulders fill the left half of the frame and her face is about a quarter of the frame width, turned three-quarters toward the right edge of the frame; in the near right foreground the tablet on its low stand, softly out of focus, its back and stand toward the camera. Behind her the dark grey-green wall, soft. Focus on her eyes.",
        "She is the only person in the photo. The tablet screen shows nothing readable. " + 판없음 + ' ' + 글없음),
 'M7': (['ref/장면_작업대.png'],
        "On the honey-coloured counter top stand two plain brown cardboard four-slot drink carriers side by side. The left carrier is full: four clear plastic cups of iced americano with flat clear lids and a black straw through each lid. The right carrier is completely empty, all four slots open. One of the owner's hands is lowering the fifth cup into one slot of the empty right carrier. Five cups in all: four in the left carrier and one in her hand. " + 손,
        "A top-down shot from directly overhead, the camera looking straight down at the counter, a 50mm lens, about 60 cm above it. The counter top fills the whole frame; no wall, no shelf and no oven are visible. The two carriers sit side by side in the centre of the frame, level and square to the frame; from above, the flat lids are round circles with the black straws standing up toward the lens; her hand with the fifth cup enters from the top edge of the frame. Around them the honey-coloured wood grain of the counter.",
        "She is the only person in the photo, seen only as her hand and forearm; no face. Exactly five cups. No logos and no printing on the cups or carriers. " + 글없음),
 'M8': (['ref/인물_직원.jpg', '정지/M4.png', '정지/M7.png'],
        "At her office desk: a gloved hand - a black motorcycle glove and the cuff of a dark navy rain jacket, entering from the right edge of the frame - has just set down on the desk beside her keyboard the same two flat, open-top, four-slot cardboard trays from Image 3, without handles: the left tray holds four iced americanos and the right tray holds one. She still sits at her monitor and is just lifting her eyes from it toward the coffee, lips closed.",
        "Waist-up at seated eye level from an oblique angle, a 35mm lens, about 1.6 m away, a little lower and closer than Image 2. The two trays with the five cups are large in the lower right foreground on the desk, the gloved fingers still resting on the rim of the right tray; she sits behind them a little left of the centre of the frame, her monitor seen from its side at the right, its screen not visible. Behind her the window blinds, soft. Focus on her face and the cups.",
        "She is the only person in the photo; of the rider only the glove and the jacket cuff are in the frame. Exactly five cups: four in the left tray, one in the right tray. The trays have no handles. No logos and no printing on the cups or trays. The monitor screen is not visible. " + 글없음),
 'M9': (['ref/인물_직원.jpg', '정지/M5.png', '정지/M7.png'],
        "She holds one of the clear plastic cups of iced americano from Image 3 close to her face in one hand and sips through its black straw; her eyes are just closing and her shoulders are starting to drop in relief.",
        "Close-up at eye level from an oblique angle, a 50mm lens, about 0.8 m away. The frame is cut just below her collarbones; her face is large, about one third of the frame width, a little left of the centre of the frame, turned three-quarters toward the right edge of the frame; the cup and her hand are in the lower middle of the frame. Behind her the soft window blinds. Focus on her eyes.",
        "She is the only person in the photo. Only one cup in the frame. No logos and no printing on the cup. " + 글없음),
 'M11': (['ref/인물_단골.jpg', 'ref/장면_카페넓게.png', 'ref/장면_카페앞.png'],
        "Seen from inside the cafe: the regular customer has just pushed the glass front door open with one hand and is stepping in from the bright street; the small brass bell on its curled bracket above the inside of the door is swinging. His face is relaxed, his eyes looking ahead into the cafe toward the counter, lips closed.",
        "Waist-up at eye level, straight on toward the door from inside the shop at the end of the counter, a 35mm lens, about 2.5 m from the door. The dark grey-green door frame makes a frame within a frame around him; the brass bell hangs above the door near the top of the frame; through the glass behind him the bright street, softly out of focus. Focus on his face.",
        "He is the only person in the photo; nobody on the street. " + 글없음),
 'M13': (['ref/인물_사장님.jpg', 'ref/장면_작업대.png', '정지/M6.png'],
        "Seen from the customer side across the counter: the owner stands with her back to the camera at the narrow back shelf behind the counter, pressing a flat clear lid onto a clear plastic cup of iced coffee; a short row of lidded cups stands beside her on the shelf. In the near foreground at the right edge of the frame, on the counter, stands the small black tablet on its low stand from Image 3, its back toward the camera, softly out of focus.",
        "Waist-up at eye level, from the customer side at the right end of the counter, a 35mm lens, about 2.5 m from her, looking past the tablet. She is a little left of the centre of the frame, her back and the bow of her burgundy apron strings toward the camera; the small stainless-steel oven on the back shelf beside her. Shallow depth of field: she is sharp, the tablet in the foreground is soft.",
        "She is the only person in the photo. The tablet screen is not visible. " + 판없음 + ' ' + 글없음),
 'M14': (['ref/인물_단골.jpg', 'ref/장면_카페넓게.png'],
        "The regular customer stands at the customer side of the honey-coloured counter, coat on, leaning in a little, one hand raised to shoulder height in a small 'excuse me' gesture; his eyebrows are lifted and his lips are closed. He is not looking at the camera: his eyes look just past the right side of the lens toward the back shelf behind the counter.",
        "Waist-up at eye level from an oblique angle, a 50mm lens, from behind the counter about 1.3 m from him. He is a little left of the centre of the frame, turned three-quarters toward the right edge of the frame; the near edge of the honey-coloured counter runs across the bottom of the frame. Behind him the seating area of the cafe with round wooden tables and chairs, and beyond it the large bright shop window with the pale street, in a soft blur; no second counter, no espresso machine and no tablet behind him. Focus on his eyes.",
        "He is the only person in the photo. " + 판없음 + ' ' + 글없음),
 'M15': (['정지/M14.png'],
        "His two hands hold a plain black smartphone at chest height in front of his light grey knit and the open charcoal-grey wool coat; his right thumb rests on the screen. The phone is seen from the side: its screen faces him and away from the camera, so only its thin edge and a soft glow on his thumb are visible. " + 그손,
        "An extreme close-up from the side at chest height, a 50mm lens, about 40 cm away. His two hands and the phone fill the centre of the frame; behind them the charcoal coat and grey knit, soft; the honey-coloured edge of the counter runs along the bottom of the frame.",
        "He is the only person in the photo, seen only as his hands and the front of his coat; no face. The phone screen is not visible. " + 글없음),
 'M16': (['ref/인물_사장님.jpg', '정지/M13.png'],
        "At the back shelf the owner has turned her head over her shoulder toward the counter; her eyes are lowered to the tablet just below the bottom edge of the frame and narrowed a little as she reads it; lips closed, her face still.",
        "Close-up at eye level from an oblique angle, a 50mm lens, from across the counter about 0.9 m from her. Her face is large, about one third of the frame width, a little right of the centre of the frame, turned three-quarters toward the left edge of the frame, one shoulder in the foreground; behind her the back shelf with the row of lidded clear cups, soft. Focus on her eyes.",
        "She is the only person in the photo. The tablet is below the frame and not visible. " + 판없음 + ' ' + 글없음),
 'M17': (['ref/인물_단골.jpg', '정지/M14.png'],
        "He holds the plain black smartphone up a little beside his face in one hand, its screen turned away from the camera toward the counter; his eyes are slightly averted, lips closed, an awkward, sheepish look, about to speak.",
        "Close-up from a slightly high angle, as if from the owner's eyes behind the counter, a 50mm lens, about 0.9 m from him. His face is large, about one third of the frame width, a little left of the centre of the frame, turned three-quarters toward the right edge of the frame; the phone at the right side of his face shows only its black back. Behind him the bright shop window, soft. Focus on his eyes.",
        "He is the only person in the photo. The phone screen is not visible. " + 판없음 + ' ' + 글없음),
 'M23': (['정지/M6.png'],
        "One of the owner's hands has just lifted the small black tablet off its low black stand and is about to lay it face down on the counter; the tablet is tilted so that only its black back faces the camera. Beside it, a plain white ceramic mug of hot black coffee on a plain white saucer stands on the counter near her other hand. " + 손,
        "An extreme close-up from above at a steep oblique angle, a 50mm lens, about 60 cm from the counter. The tablet in her hand and the empty stand are at the upper right of the frame, the white mug on its saucer at the left; honey-coloured wood all around.",
        "She is the only person in the photo, seen only as her hands and forearms; no face. The tablet screen is not visible. " + 글없음),
 'M24': (['ref/인물_사장님.jpg', 'ref/장면_카페낮.jpg', '정지/M6.png'],
        "She stands behind the counter, looking just past the lens at the customer in front of her with a small warm smile, lips closed; her hands rest on the counter edge. At the bottom right of the frame, on the counter, the small black tablet lies face down beside its empty low stand.",
        "Chest-up at eye level, perfectly centred and symmetrical, straight on from the customer side, a 50mm lens, about 1.3 m from her. She is exactly in the centre of the frame; behind her the plain dark grey-green wall and one warm pendant lamp, soft. Focus on her eyes.",
        "She is the only person in the photo. " + 판없음 + ' ' + 글없음),
}

이름말 = {'ref/인물_사장님.jpg': 'her face, hair and clothes; the only face reference', 'ref/인물_단골.jpg': 'his face, hair, glasses and clothes; the only face reference',
         'ref/인물_직원.jpg': 'her face, hair, earrings and clothes; the only face reference',
         'ref/장면_사무실.png': 'this office, her desk, the monitor seen from the side and the window with white blinds',
         'ref/장면_카페앞.png': 'the street front of this cafe with its glass door and brass handle', 'ref/장면_카페넓게.png': 'the inside of this cafe, its counter, tables, the glass front door and the large shop window',
         'ref/장면_카페낮.jpg': 'the same cafe from the room, the honey-coloured counter and the dark grey-green wall', 'ref/장면_작업대.png': 'the baking corner at the end of this counter with the small stainless-steel oven on the back shelf',
         '정지/M4.png': 'the exact office desk, monitor and window', '정지/M5.png': 'the exact office background and light on her face', '정지/M6.png': 'the exact counter, the small black tablet on its stand and the espresso machine',
         '정지/M7.png': 'the exact five iced americanos in the two cardboard carriers', '정지/M13.png': 'the exact back shelf with the row of lidded cups', '정지/M14.png': 'the exact counter, his coat and knit, and the bright window behind him'}
컷별이름말 = {}
굽기표 = {}
for 이름, (참고, 순간, 틀, 금) in 컷.items():
    d = 컷표.get(이름) or {'장면': '사무실', '인물': [], '소품': {}, '실내': True}; 장 = 표['장면'][d['장면']]
    refs = ' '.join(f'[IMG{i + 1}] Image {i + 1} - {컷별이름말.get((이름, r)) or 이름말[r]}.' for i, r in enumerate(참고))
    who = ' '.join(사람(p) for p in d['인물'])
    props = ' '.join(표['소품'][k]['생김새'] for k, v in d['소품'].items() if v != '화면밖')
    글 = [머리] + ([f'REFS: {refs}', ''] if refs else ['']) + [f"SETTING: {장['장소']}", '', f"LIGHT: {장['빛']}", 색 + 표['세트'], '']
    if who: 글 += [f'WHO: {who}', '']
    if props: 글 += [f'PROPS: {props}', '']
    글 += [f'MOMENT: {순간}', '', f'FRAME: {틀}', '', f"NOT: {금} {공기[d['실내']]}"]
    open(os.path.join(편, '이미지지시문', f'{이름}.txt'), 'w', encoding='utf8').write('\n'.join(글) + '\n')
    굽기표[이름] = [참고, '16:9']
굽기표['인물_직원'] = [['ref/배우_F08.jpg'], '3:4']
json.dump(굽기표, open(os.path.join(편, '정지', '_굽기표.json'), 'w', encoding='utf8'), ensure_ascii=False)
print(len(컷), '컷 지시문')
