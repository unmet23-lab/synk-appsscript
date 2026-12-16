"""가면 토론 셋째 장면 — 실사 컷 12개의 Seedream 시작 그림 지시문(이미지지시문/<컷>.txt)과 참고 순서(정지/_굽기표.json)를 짓는다.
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
컷 = {
 'M4': (['ref/장면_카페앞.png'],
        "The owner stands outside on the pavement and is putting up a new sign on the outside of the hatch glass. Only her hand and forearm are in the picture, entering from the left edge of the frame: "
        "She is 34 years old - a mature adult Korean woman who owns a small cafe; short clean unpainted nails, a plain cream linen sleeve rolled to the forearm. No moles or marks on her hand. Real skin texture on her hand: visible pores and fine lines, unretouched. "
        "Her apron, body and face are outside the frame. Her palm rests flat on the left part of the sign, about to smooth it across the glass.",
        "An extreme close-up from the pavement straight at the hatch glass, a 50mm lens, about 0.5 m from the glass. The white sign fills the middle of the frame, sharp and level, its two printed lines fully readable. "
        "Around it the dark grey-green frame of the hatch and a strip of the honey-coloured ledge at the bottom. Behind the glass, the empty warm inside of the cafe is a soft amber blur.",
        "Only one hand and forearm; no face, no apron, nobody inside behind the glass, no reflections of people in the glass. The only text anywhere is the two printed lines of the sign, spelled exactly 포장 전용 아메리카노 and 2,000원; no other letters, logos or watermark."),
 'M5': (['ref/장면_카페앞.png', '정지/M4.png'],
        "A passer-by in a navy cotton jacket, navy trousers and white sneakers, with no apron and nothing tied around his waist, was walking along the pavement past the cafe and has just stopped beside the takeaway hatch, seen from behind, his head turned a little toward the sign on its glass; "
        "his face is turned away from the camera and never visible. Nobody else on the pavement; nobody behind the glass.",
        "A wide shot at eye level from an oblique angle, a 35mm lens, from the pavement about 5 m away. The whole shop front fills the frame: the large window, the hatch with its ledge and the small white sign, and the glass door. "
        "He stands just right of the centre of the frame in front of the hatch, his whole body visible from behind.",
        "His face never shows; he is the only person in the photo. He is a customer, not staff: no apron, no red or burgundy clothing anywhere. No water, no splashes. The only text is the small sign, as in Image 2; no other letters, logos or watermark."),
 'M6': (['ref/인물_사장님.jpg', '정지/M4.png', 'ref/장면_카페앞.png'],
        "Seen from the pavement through the open takeaway hatch, the owner holds out the takeaway cup with both hands over the wooden ledge. From the lower right corner of the frame, the passer-by's hand in a navy cotton jacket sleeve "
        "reaches in and has just touched the cup; only that hand and sleeve are visible. On the outside of the fixed glass pane beside the open hatch, nearer the left edge of the frame, the same white printed sign from Image 2 is taped. "
        "Her face is calm, lips closed, about to smile.",
        "Chest-up at eye level, a 50mm lens, straight on through the hatch, about 1.2 m from her. She is just right of the centre of the frame, framed by the open hatch; the sign is near the left edge of the frame, readable. "
        "Focus on her face; the cup and the reaching hand are sharp too.",
        "She is the only face in the photo; the customer is only one hand and sleeve. The only text is the sign, spelled exactly as in Image 2. No other letters, logos or watermark."),
 'M8': (['ref/인물_단골.jpg', 'ref/장면_카페넓게.png'],
        "A regular customer has stepped up to the counter to pay. The camera stands behind the counter and looks out at him. His hand is at the inner pocket of his coat, just starting to draw out a plain grey card; "
        "his face is still turned toward the counter, lips closed, relaxed.",
        "Chest-up at eye level from an oblique angle, a 50mm lens, from behind the counter, about 1 m from him. He is a little right of the centre of the frame, his face about 28 percent of the frame width. "
        "Behind him toward the left edge of the frame is the large bright shop window with the pale street beyond, in a soft blur; the glass door is toward the right edge of the frame. Focus on his eyes.",
        "He is the only person in the photo. The counter, the chalkboard menu and the owner are behind the camera and not in the picture. No readable text, letters, logos or watermark anywhere; the card is plain grey with nothing on it."),
 'M9': (['ref/인물_단골.jpg', '정지/M4.png', 'ref/장면_카페앞.png'],
        "Outside on the pavement, the same regular customer now stands at the small takeaway hatch, waiting to order. He holds a plain grey card at chest height. The hatch is two side-by-side glass panes and is closed; the same white printed sign from Image 2 is taped on the outside of the pane nearer the right edge of the frame, the one nearer to him, and the pane nearer the left edge of the frame is clear glass. "
        "His face is turned three-quarters toward the hatch and his eyes rest on the sign, not on the camera; lips closed, a little awkward.",
        "Waist-up at eye level from an oblique angle, a 35mm lens, from the pavement about 1.8 m away. He stands in the half of the frame nearer the right edge; the hatch with the sign and the wooden ledge is nearer the left edge of the frame at his chest height, "
        "the sign readable. Behind him the dark grey-green shop front. Focus on his face.",
        "He is the only person in the photo; nobody is behind the glass. The only text is the sign, spelled exactly as in Image 2. No other letters, logos or watermark."),
 'M10': (['ref/인물_사장님.jpg', '정지/M6.png'],
        "The same moment as Image 2, a little later and much closer: the owner is inside the cafe, standing behind the hatch she has just slid fully open, and looks out through the opening at a customer on the pavement with a bright, practised service smile, lips parted a little. "
        "The camera is outside on the pavement and looks into the shop through the hatch opening; she is never outside.",
        "Close-up at eye level, a 50mm lens, straight at her through the open hatch, about 0.7 m from her. The frame is cut at her collarbones. Her face is large, near the centre of the frame, about one third of the frame width; only thin strips of the dark grey-green hatch frame show at the edges of the frame. "
        "Behind her only the warm amber inside of the cafe, the honey-coloured counter and a lamp, in a soft blur; no street, no pavement and no shop front behind her. Focus on her eyes.",
        "She is the only person in the photo; the customer is behind the camera. No sign and no paper on this part of the glass. No readable text, letters, logos or watermark anywhere."),
 'M12': (['ref/인물_단골.jpg', 'ref/장면_길건너.jpg', '정지/M6.png'],
        "He stands on the pavement at the cafe hatch, holding the takeaway cup from Image 3 that he has just bought. Across the narrow road, on the far pavement, stands the small bright takeaway coffee kiosk from Image 2 with three or four people queuing in front of it. "
        "He has turned his head over his shoulder and looks across the road at that queue, lips closed, a small doubtful look.",
        "An over-the-shoulder three-quarter back view, chest-up at eye level, a 50mm lens, about 1 m behind him. His head, shoulders and the back of his coat fill the third of the frame nearest the left edge, his face turned away from the camera toward the right of the frame, so that only his cheek, his ear and the side of his glasses show; his eyes are on the queue across the road and never look at the camera. "
        "Only a thin strip of the dark grey-green shop front shows at the left edge of the frame. Across the road, the kiosk and its small queue sit in the half of the frame nearer the right edge, soft but readable as a coffee kiosk. Focus on his face.",
        "He is the only person near the camera; the people at the kiosk are small and far. No readable text, letters, logos or watermark anywhere, including on the kiosk."),
 'M13': (['ref/인물_단골.jpg', 'ref/장면_카페넓게.png', '정지/M6.png'],
        "He has just come back in through the glass door, holding the takeaway cup from Image 3, and walks toward a small round wooden table by the large window, heading toward the left edge of the frame. The room is otherwise empty.",
        "A wide full-body shot at eye level from an oblique angle, a 35mm lens, from the far corner of the room about 4.5 m away. He is in the third of the frame nearest the right edge mid-step, his whole body visible; "
        "the empty round table by the window is in the third nearest the left edge, its chair pulled in. Focus on him.",
        "He is the only person in the photo; the owner and the counter are behind the camera. The chalkboard menu is not in the picture. No readable text, letters, logos or watermark anywhere."),
 'M14': (['정지/M6.png', 'ref/장면_칠판4500.png'],
        "The takeaway cup from Image 1 stands alone on a small round honey-coloured wooden table, a thin wisp of steam at the lid. Far behind it, on the dark grey-green wall behind the counter, hangs the chalkboard menu from Image 2.",
        "An extreme close-up at table height, a 50mm lens, about 40 cm from the cup. The cup stands a little left of the centre of the frame, sharp, filling about a third of the frame height. "
        "The chalkboard is in the upper corner of the frame nearest the right edge, softly out of focus but its chalk line still readable as 아메리카노 4,500.",
        "No people and no hands in the photo. The only text is the chalk line, spelled exactly 아메리카노 4,500; nothing printed on the cup. No logos or watermark."),
 'M15': (['ref/인물_단골.jpg', '정지/M14.png'],
        "He sits at the small round table by the large window, coat still on, holding the takeaway cup from Image 2 a little above the table in one hand. "
        "His face is turned toward the counter, which is beyond the right edge of the frame; lips closed, easy and friendly, about to ask something.",
        "Close-up at eye level from an oblique angle, a 50mm lens, about 0.8 m from him. The frame is cut just below his collarbones, with the top of the cup in his hand at the lower edge of the frame. His face is large, about one third of the frame width, a little left of the centre of the frame, turned three-quarters toward the right edge of the frame. "
        "Behind him the large bright window with the pale street beyond in a soft blur. Focus on his eyes.",
        "He is the only person in the photo. The chalkboard menu is not in the picture. No readable text, letters, logos or watermark anywhere; nothing printed on the cup."),
 'M16': (['ref/인물_사장님.jpg'],
        "She stands behind the wooden counter and looks across the room toward a customer at the window, which is beyond the left edge of the frame. She has just been asked something she does not want to answer; "
        "her lips are closed and the corners of her mouth are starting to lift into a polite smile, her eyes not smiling.",
        "Big close-up at eye level from an oblique angle, a 50mm lens, about 0.6 m from her. The frame is cut at the top of her collarbones below and just above the top of her head above. Her face is very large, a little right of the centre of the frame, about 40 percent of the frame width, turned three-quarters toward the left edge of the frame. "
        "Behind her only the dark grey-green wall in a soft blur. Focus on her eyes.",
        "She is the only person in the photo. No readable text, letters, logos or watermark anywhere."),
 'M21': (['ref/인물_사장님.jpg', '정지/M4.png', 'ref/장면_카페앞.png'],
        "Outside on the pavement, the owner stands at the takeaway hatch, side-on to the shop front, facing the glass. The same white printed sign from Image 2 is taped on the outside of the closed hatch glass. "
        "She has lifted her hand to the sign and her fingernail is at its top corner, about to peel it off. Her face is in three-quarter profile, calm and a little resigned, lips closed.",
        "Chest-up at eye level from an oblique angle, a 50mm lens, from the pavement about 1.2 m away. She stands in the half of the frame nearer the left edge, facing toward the right edge of the frame; "
        "the hatch glass with the sign is in the half nearer the right edge at her chest height, the sign readable. Behind her the pale street. Focus on her face and the sign both.",
        "She is the only person in the photo; nobody behind the glass, no reflections of people in the glass. The only text is the sign, spelled exactly as in Image 2. No other letters, logos or watermark."),
}

이름말 = {'ref/인물_사장님.jpg': 'her face, hair and clothes; the only face reference', 'ref/인물_단골.jpg': 'his face, hair, glasses and clothes; the only face reference',
         'ref/장면_카페앞.png': 'the street front of this cafe with the small takeaway hatch and its wooden ledge', 'ref/장면_카페넓게.png': 'the inside of this cafe, its tables and the large shop window',
         'ref/장면_길건너.jpg': 'the small takeaway coffee kiosk with a short queue on the far pavement across the street', 'ref/장면_칠판4500.png': 'the exact chalkboard menu line 아메리카노 4,500 in white chalk',
         '정지/M4.png': 'the exact printed sign on the hatch glass', '정지/M6.png': 'the exact takeaway cup', '정지/M14.png': 'the exact takeaway cup on this small round wooden table'}
컷별이름말 = {('M10', '정지/M6.png'): 'this same open hatch with her standing inside behind it, seen from the pavement a little further back'}
굽기표 = {}
for 이름, (참고, 순간, 틀, 금) in 컷.items():
    d = 컷표[이름]; 장 = 표['장면'][d['장면']]
    refs = ' '.join(f'[IMG{i + 1}] Image {i + 1} - {컷별이름말.get((이름, r), 이름말[r])}.' for i, r in enumerate(참고))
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
