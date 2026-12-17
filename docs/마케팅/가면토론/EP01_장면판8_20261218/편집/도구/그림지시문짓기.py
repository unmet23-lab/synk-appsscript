"""가면 토론 여덟째 장면(마지막 가면) — 실사 컷 둘(M3 · M18)의 Seedream 시작 그림 지시문(이미지지시문/<컷>.txt)과 참고 순서(정지/_굽기표.json)를 짓는다.
장소 · 빛 · 인물 · 소품 문장은 컷표.json에서 글자 그대로 가져온다(G11 · 51). 컷마다 다른 것은 REFS · MOMENT · FRAME · NOT뿐이다.
두 컷 모두 여섯째 장면 M1 끝 장면(ref/장면_6_M1끝.png, 노트북을 연 바로 그 자리)과 일곱째 장면 M19(옷 · 머리 · 오후 빛)를 참고로 굽는다. M3은 첫 판이 넓게 나와(VID-SDR-01) 장소를 한 문장으로 줄이고 M19만 참고로 다시 굽는다.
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
장소컷 = {}
# 컷: (참고 그림, MOMENT, FRAME, NOT)
컷 = {
 'M3': (['ref/인물_사장님.jpg', 'ref/장면_7_M19.png'],
        "She leans a little forward over an open thin silver laptop, reading its screen. One eyebrow is just lifting and one corner of her closed lips is starting to curl, a faint, amused look of disbelief, as if she has just read something hard to believe; her forehead stays smooth.",
        "A tight close-up from just below her eye level, a 50mm lens, about 0.7 m from her, from the customer side looking past the top edge of the open laptop lid: the back of the lid is a soft, blurred silver edge across the lower left corner of the frame. Her face fills about one third of the frame width, right of the centre of the frame, turned three-quarters toward the left edge of the frame, eyes lowered toward the screen. Behind her only a soft dark grey-green blur and one warm pendant lamp glow. Warm low window light from the left of the frame on her cheek. Very shallow depth of field, focus on her eyes.",
        "She is the only person in the photo; she is not looking into the lens. Not a wide shot: no tables, no window and no counter top visible. The laptop screen is not visible. " + 글없음),
 'M18': (['ref/인물_사장님.jpg', 'ref/장면_6_M1끝.png', 'ref/장면_7_M19.png'],
        "A quiet afternoon after the lunch rush, no customers. She stands up straight behind the counter in front of the open thin silver laptop, its screen facing her; both her hands rest lightly on the two top corners of the open lid, ready to fold it shut. Her eyes are on the screen, a calm, settled look, lips closed. The small black tablet lies face down on the counter beside the laptop.",
        "Exactly the same viewpoint, place and light as Image 2: waist-up at standing eye level from the customer side of the counter, an oblique angle, a 35mm lens, about 2 m away. She stands a little right of the centre of the frame behind the counter, turned three-quarters toward the left edge of the frame; the open laptop sits on the counter in the lower left of the frame with the back of its lid toward the camera. At the left of the frame the large shop window glows with warm low afternoon light; behind her the dark grey-green wall, the espresso machine and the two warm pendant lamps. Focus on her face.",
        "She is the only person in the photo. The laptop screen is not visible from the camera. No mug, no tray, no notebook on the counter. " + 판흐림 + ' ' + 글없음),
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
         'ref/장면_6_M1끝.png': 'this exact place and moment: the honey-coloured counter, the open thin silver laptop with its screen facing her, the face-down black tablet beside it, the large shop window and the low warm afternoon light',
         'ref/장면_7_M19.png': 'her hair, her cream linen shirt and burgundy apron, and the warm afternoon light on her face in this cafe',
         '정지/M6.png': 'the exact morning light on her face and the background behind her', '정지/M19.png': 'her clothes, hair and the afternoon light in this cafe', '정지/M8.png': 'the exact tray with the eight bagged financier cakes',
         '정지/M12.png': 'the exact framing, the counter, the notebook and the morning light', '정지/M13.png': 'the light-oak table, the white plate with the toast and the lit phone'}
굽기표 = {}
for 이름, (참고, 순간, 틀, 금) in 컷.items():
    d = 컷표.get(이름) or 장소컷[이름]; 장 = 표['장면'][d['장면']]
    refs = ' '.join(f'[IMG{i + 1}] Image {i + 1} - {이름말[r]}.' for i, r in enumerate(참고))
    who = ' '.join(사람(p) for p in d['인물'])
    props = ' '.join(표['소품'][k]['생김새'] for k, v in d['소품'].items() if v != '화면밖' and not (이름 == 'M3' and k == '태블릿'))
    장소글, 빛글 = (장['장소'], 장['빛']) if 이름 != 'M3' else ('A small, quiet cafe in Seoul on a weekday afternoon, behind the counter.', 'Warm low afternoon window light from the left of the frame; a warm pendant lamp behind her.')
    글 = [머리] + ([f'REFS: {refs}', ''] if refs else ['']) + [f"SETTING: {장소글}", '', f"LIGHT: {빛글}", 색 + 표['세트'], '']
    if who: 글 += [f'WHO: {who}', '']
    if props: 글 += [f'PROPS: {props}', '']
    글 += [f'MOMENT: {순간}', '', f'FRAME: {틀}', '', f"NOT: {금} {공기[d['실내']]}"]
    open(os.path.join(편, '이미지지시문', f'{이름}.txt'), 'w', encoding='utf8').write('\n'.join(글) + '\n')
    굽기표[이름] = [참고, '16:9']
json.dump(굽기표, open(os.path.join(편, '정지', '_굽기표.json'), 'w', encoding='utf8'), ensure_ascii=False)
print(len(컷), '컷 지시문')
