"""가면 토론 넷째 장면 — 실사 컷 12개와 작업대 참고 그림 하나의 Seedream 시작 그림 지시문(이미지지시문/<컷>.txt)과 참고 순서(정지/_굽기표.json)를 짓는다.
장소 · 빛 · 인물 · 소품 문장은 컷표.json에서 글자 그대로 가져온다(G11 · 51). 컷마다 다른 것은 REFS · MOMENT · FRAME · NOT뿐이다.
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
앞치마없는색 = 'The picture holds to dark grey-green, warm honey-coloured wood, charcoal grey, cool pavement grey and cream.'
결 = 'Real skin texture: visible pores and fine peach fuzz, unretouched.'
공기 = {True: 'Indoors: the air is clear, no drifting specks.', False: 'Outdoors: dry pavement, no rain, no puddles.'}


def 사람(이름):
    p = 표['인물'][이름]
    s = f"{p['묘사']} {p['옷']} {p['점']}"
    if 이름 in ('사장님', '단골'): s += f" Skin marks: only exactly as in Image 1. {결}"
    else: s += ' Real skin texture on his hand: visible pores, unretouched.'
    return s


# 컷: (참고 그림, MOMENT, FRAME, NOT)
손 = "She is 34 years old - a mature adult Korean woman who owns a small cafe; short clean unpainted nails, plain cream linen sleeves rolled to the forearms. No moles or marks on her hands. Real skin texture on her hands: visible pores and fine lines, unretouched."
문앞 = "Faint reflections in the glass only; no reflections of people in the glass."
컷 = {
 '장면_작업대': (['ref/장면_카페넓게.png', 'ref/장면_카페낮.jpg'],
        "The cafe is quiet and empty. On the clear work surface at the left end of the counter lie a dark steel financier mould tray of twelve small rectangular cavities, still empty, and a clear plastic piping bag filled with pale golden batter.",
        "A medium shot at standing eye level from the customer side of the counter, slightly oblique, a 50mm lens, about 1.8 m away. The counter top runs across the lower third of the frame with the empty mould tray on it; the back shelf with the small stainless-steel oven sits in the upper middle, behind the empty place where the owner would stand.",
        "No people and no hands in the photo. No chalkboard. No readable text, letters, logos or watermark anywhere."),
 'M4': (['ref/인물_사장님.jpg', 'ref/장면_카페넓게.png', 'ref/장면_카페낮.jpg'],
        "The cafe is empty in the middle of a weekday afternoon: every table and chair is empty. The owner stands behind the counter, leaning forward with one elbow on the counter and her chin propped on her hand, and her eyes are lifted to the round white wall clock high on the wall to her left. Her cheeks are a little puffed, about to let out a long breath.",
        "A wide full-body shot at eye level from an oblique angle, a 35mm lens, from the window side of the room about 6 m from the counter. Two empty round wooden tables with their chairs pulled in are in the foreground, softly out of focus. The counter with her behind it is in the half of the frame nearer the right edge; the round white wall clock hangs high on the dark grey-green wall above and to the left of her, clearly a clock. Focus on her.",
        "She is the only person in the photo. The clock face has no numbers and no words. The chalkboard menu is beyond the right edge of the frame. No readable text, letters, logos or watermark anywhere."),
 'M5': (['ref/인물_사장님.jpg', 'ref/장면_카페앞.png'],
        "Seen from outside on the pavement: the owner stands just inside the closed glass door of her cafe and has just hung the small cream card sign on its thin brown string from a hook at the top of the door glass, so that it hangs in the middle of the glass facing out to the street. Her hand is still near the hook; her face is calm and decided, lips closed, her eyes on the sign.",
        "Chest-up at eye level, straight on at the glass door from the pavement, a 50mm lens, about 1.2 m from the glass, framed through the glass door: the dark grey-green door frame and its brass handle make a frame within a frame. The sign hangs in the centre of the frame, sharp and level, both printed lines fully readable; she is just behind the glass, a little above and to the right of the sign, clearly visible. Behind her the warm amber inside of the cafe in a soft blur.",
        "She is the only person in the photo; nobody on the pavement. " + 문앞 + " The only text anywhere is the two printed lines of the sign, spelled exactly 준비 중 and 5시에 다시 열어요; no other letters, logos or watermark."),
 'M6': (['ref/인물_사장님.jpg', 'ref/장면_작업대.png'],
        "The cafe is closed and quiet. Standing behind the counter at the baking corner, the owner holds the clear piping bag of pale golden batter in both hands and is piping batter into one cavity of the dark steel financier mould tray on the counter; three cavities are already filled. Her eyes are on the mould, her face focused and calm, lips closed.",
        "Chest-up at eye level from an oblique angle, a 50mm lens, from the customer side of the counter about 1.2 m from her. She is a little right of the centre of the frame, turned three-quarters toward the left edge of the frame and looking down at her work; her hands, the piping bag and the mould tray are at the bottom of the frame, sharp. Behind her on the back shelf the small stainless-steel oven, soft. Focus on her eyes and the tip of the piping bag.",
        "She is the only person in the photo. Only one mould tray and one piping bag. No chalkboard. No readable text, letters, logos or watermark anywhere."),
 'M7': (['정지/M6.png'],
        "Two hands in thick cream canvas oven mitts have just set the dark steel financier mould tray down on the honey-coloured counter top. All twelve financiers in it are freshly baked: every one is evenly baked golden brown with crisp edges and a slightly domed top. A thin wisp of steam rises from them. The mitts are on the owner's hands. She is 34 years old - a mature adult Korean woman who owns a small cafe; plain cream linen sleeves rolled to the forearms. No moles or marks on her forearms. Real skin texture on her forearms: visible pores and fine lines, unretouched.",
        "An extreme close-up shot straight down from above, top-down, a 50mm lens, about 50 cm above the tray. The tray fills the centre of the frame, level and square to the frame; the two mitted hands hold its short ends at the left and right edges of the frame. Around it, the honey-coloured wood grain of the counter.",
        "She is the only person in the photo, seen only as her two mitted hands and forearms; no face. No readable text, letters, logos or watermark anywhere."),
 'M8': (['ref/인물_단골.jpg', 'ref/장면_카페앞.png', '정지/M5.png'],
        "Outside on the pavement, the regular customer has come to the cafe's glass door and has just pulled its brass handle, but the door is locked and has not moved. His hand is still on the handle and his eyes have dropped to the small cream sign hanging inside the glass, from Image 3; his eyebrows are lifted a little in mild surprise, lips closed. In a moment he will let go, turn and walk away toward the left edge of the frame.",
        "Waist-up at eye level from an oblique angle, a 35mm lens, from the pavement about 2 m away. He stands in the half of the frame nearer the left edge, facing toward the right edge; the glass door with its handle and the sign is in the half nearer the right edge at his chest height, the sign readable. Behind the glass the warm, softly lit inside of the cafe, with nobody near the door. Focus on his face.",
        "He is the only person in the photo. " + 문앞 + " The only text is the sign, spelled exactly as in Image 3. No other letters, logos or watermark."),
 'M10': (['ref/인물_사장님.jpg', 'ref/장면_작업대.png', '정지/M6.png'],
        "Another afternoon, with the cafe open for business: in the same baking corner and the same pose as Image 3, the owner is piping pale golden batter into the dark steel financier mould tray; about half of the cavities are filled. Her eyes are on the mould, lips closed, relaxed.",
        "The same framing as Image 3: chest-up at eye level from an oblique angle, a 50mm lens, from the customer side of the counter about 1.2 m from her. She is a little right of the centre of the frame, turned three-quarters toward the left edge of the frame and looking down; her hands, the piping bag and the mould tray are at the bottom of the frame. The small stainless-steel oven behind her on the back shelf, soft. Focus on her eyes.",
        "She is the only person in the photo. Only one mould tray and one piping bag. No chalkboard. No readable text, letters, logos or watermark anywhere."),
 'M11': (['ref/인물_단골.jpg', 'ref/장면_카페넓게.png'],
        "The regular customer has just come in through the door and now stands still at the counter, coat on. He has lifted his chin a little and is breathing in through his nose, smelling the baking from the counter; his eyes are starting to widen with pleasure, lips closed.",
        "Close-up at eye level from an oblique angle, a 50mm lens, from behind the counter about 0.8 m from him. The frame is cut just below his collarbones; his face is large, about one third of the frame width, a little left of the centre of the frame, turned three-quarters toward the right edge of the frame, where the baking corner is. Behind him the large bright shop window with the pale street beyond, in a soft blur. Focus on his eyes.",
        "He is the only person in the photo. No chalkboard. No readable text, letters, logos or watermark anywhere."),
 'M13': (['정지/M6.png'],
        "At the baking corner, the owner's two hands hold the clear piping bag of pale golden batter just above the dark steel financier mould tray; only half of the twelve cavities are filled. The tip of the bag has stopped in mid-air above an empty cavity. " + 손,
        "An extreme close-up from above at a steep oblique angle, a 50mm lens, about 50 cm from the mould. The half-filled mould tray fills the lower two thirds of the frame; her two hands with the piping bag are in the upper middle of the frame, entering from the top edge. Around it the honey-coloured wood of the counter.",
        "She is the only person in the photo, seen only as her two hands and forearms; no face. Only one mould tray and one piping bag. No readable text, letters, logos or watermark anywhere."),
 'M14': (['ref/인물_사장님.jpg', '정지/M6.png'],
        "At the baking corner, the owner has just heard the shop door bell for the third time this afternoon. Her eyes are closed and she is letting out a long slow breath through her nose, her shoulders dropping a little; lips closed.",
        "Close-up at eye level from an oblique angle, a 50mm lens, from the customer side about 0.7 m from her. The frame is cut at her collarbones; her face is large, a little left of the centre of the frame, about one third of the frame width, turned three-quarters toward the left edge of the frame, where the shop door is. Behind her the back shelf with the small stainless-steel oven, soft. Focus on her eyes.",
        "She is the only person in the photo. No chalkboard. No readable text, letters, logos or watermark anywhere."),
 'M15': (['정지/M7.png'],
        "Two hands in the same thick cream canvas oven mitts have just set the same dark steel financier mould tray down on the counter top. This time the twelve financiers are baked unevenly: their edges are burnt dark brown to black, several are lopsided and two have sunk in the middle. A thin grey wisp of smoke rises from them. The mitts are on the owner's hands. She is 34 years old - a mature adult Korean woman who owns a small cafe; plain cream linen sleeves rolled to the forearms. No moles or marks on her forearms. Real skin texture on her forearms: visible pores and fine lines, unretouched.",
        "Exactly the framing of Image 1: an extreme close-up shot straight down from above, top-down, a 50mm lens, about 50 cm above the tray. The tray fills the centre of the frame, level and square to the frame; the two mitted hands hold its short ends at the left and right edges of the frame.",
        "She is the only person in the photo, seen only as her two mitted hands and forearms; no face. No fire and no flames. No readable text, letters, logos or watermark anywhere."),
 'M17': (['ref/인물_사장님.jpg', '정지/M15.png', 'ref/장면_작업대.png'],
        "The owner stands behind the counter at the baking corner, wearing thick cream canvas oven mitts on both hands, which rest flat on the counter top on either side of the dark steel tray of burnt financiers from Image 2. She looks straight ahead into the lens with a completely blank, deadpan face, lips closed, eyes open.",
        "Chest-up at eye level, perfectly centered and symmetrical, straight on from the customer side, a 50mm lens, about 1.3 m from her. She is exactly in the centre of the frame; the tray of burnt financiers sits centred at the bottom of the frame on the counter between her mitted hands. The small stainless-steel oven on the back shelf behind her, soft. Focus on her eyes.",
        "She is the only person in the photo. No smoke, no fire. No chalkboard. No readable text, letters, logos or watermark anywhere."),
 'M22': (['정지/_M22바탕.png', 'ref/인물_사장님.jpg'],
        "Keep Image 1 as it is: the same closed glass door seen from the pavement, the same owner standing inside the shop behind the glass, the same small cream card sign hanging on its thin brown string on the inside of the glass, in front of her chest. Two things change. Her hand has come down from the hook: the fingertips of one hand now hold the lower corner of the sign from behind, inside the glass, straightening it. Her face is settled and quietly pleased, the corners of her mouth lifted a little, lips closed, her eyes lowered to the sign.",
        "Chest-up at eye level, straight on at the glass door from the pavement, a 50mm lens, close to the glass, framed through the glass door, the same framing as Image 1. The sign hangs left of the centre of the frame, sharp, both printed lines fully readable; her face is large, right of the centre. Behind her the warm amber inside of the cafe in a soft blur, the pendant lamp glowing.",
        "She is the only person in the photo; all of her, hand included, is inside the shop behind the glass; nothing of her is in front of the door. " + 문앞 + " The only text anywhere is the two printed lines of the sign, spelled exactly 준비 중 and 5시에 다시 열어요; no other letters, logos or watermark."),
}

이름말 = {'ref/인물_사장님.jpg': 'her face, hair and clothes; the only face reference', 'ref/인물_단골.jpg': 'his face, hair, glasses and clothes; the only face reference',
         'ref/장면_카페앞.png': 'the street front of this cafe with its glass door and brass handle', 'ref/장면_카페넓게.png': 'the inside of this cafe, its counter, tables and the large shop window',
         'ref/장면_카페낮.jpg': 'the same cafe from the room, the honey-coloured counter and the dark grey-green wall', 'ref/장면_작업대.png': 'the baking corner at the end of this counter with the small stainless-steel oven on the back shelf',
         '정지/M5.png': 'the exact cream sign hanging inside the glass door', '정지/M6.png': 'the exact baking corner, mould tray and piping bag', '정지/M7.png': 'the exact tray, counter and top-down framing', '정지/M15.png': 'the exact tray of burnt financiers'}
컷별이름말 = {('M22', '정지/_M22바탕.png'): 'the exact glass door, the owner behind it, the sign and the framing to keep', ('M14', '정지/M6.png'): 'the exact baking corner and the small stainless-steel oven behind her', ('M7', '정지/M6.png'): 'the exact honey-coloured counter top and the dark steel mould tray'}
굽기표 = {}
for 이름, (참고, 순간, 틀, 금) in 컷.items():
    d = 컷표.get(이름) or {'장면': '작업대', '인물': [], '소품': {}, '실내': True}; 장 = 표['장면'][d['장면']]
    refs = ' '.join(f'[IMG{i + 1}] Image {i + 1} - {컷별이름말.get((이름, r)) or 이름말[r]}.' for i, r in enumerate(참고))
    who = ' '.join(사람(p) for p in d['인물'])
    props = ' '.join(표['소품'][k]['생김새'] for k, v in d['소품'].items() if v != '화면밖')
    글 = [머리, f'REFS: {refs}', '', f"SETTING: {장['장소']}", '', f"LIGHT: {장['빛']}", 색 + 표['세트'], '']
    if who: 글 += [f'WHO: {who}', '']
    if props: 글 += [f'PROPS: {props}', '']
    글 += [f'MOMENT: {순간}', '', f'FRAME: {틀}', '', f"NOT: {금} {공기[d['실내']]}"]
    open(os.path.join(편, '이미지지시문', f'{이름}.txt'), 'w', encoding='utf8').write('\n'.join(글) + '\n')
    굽기표[이름] = [참고, '16:9']
json.dump(굽기표, open(os.path.join(편, '정지', '_굽기표.json'), 'w', encoding='utf8'), ensure_ascii=False)
print(len(컷), '컷 지시문')
