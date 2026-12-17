"""가면 토론 여섯째 장면 — 실사 컷 둘의 Seedream 시작 그림 지시문(이미지지시문/<컷>.txt)과 참고 순서(정지/_굽기표.json)를 짓는다.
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
 'M1': (['ref/인물_사장님.jpg', 'ref/장면_카페낮.jpg', 'ref/장면_계산대.png'],
        "A quiet afternoon after the lunch rush, no customers left. She stands alone behind the honey-coloured counter. Her right hand rests flat on the small black tablet that lies face down on the counter, about to slide it aside; its low black stand stands empty beside it. In front of her on the counter lies a closed thin silver laptop. Her eyes are on the closed laptop, lips closed, face calm and a little tired.",
        "Waist-up at standing eye level from the customer side of the counter, an oblique angle, a 35mm lens, about 2 m away. She stands a little right of the centre of the frame behind the counter, turned three-quarters toward the left edge of the frame. The counter top runs across the lower third of the frame with the face-down tablet and its empty stand near her right hand and the closed silver laptop in front of her. Behind her the dark grey-green wall and the edge of the espresso machine, soft; at the far left the large shop window glows with low afternoon light and two empty round tables are soft in front of it. Focus on her face and hands. " + 판없음,
        "She is the only person in the photo; nobody else is in view. The laptop is closed. The tablet lies face down, its screen not visible. No mug and no cup on the counter. " + 글없음),
 'M9': (['ref/인물_사장님.jpg', '정지/M1.png'],
        "She leans on the counter with both forearms, reading the open silver laptop in front of her: her eyes are lowered to its screen, lips closed, brows relaxed, face calm and attentive.",
        "A close-up at eye level from the customer side of the counter, an oblique angle, a 50mm lens, about 0.9 m away. Her face is a little right of the centre of the frame and fills about a quarter of the frame width, turned three-quarters toward the left edge of the frame, her eyes lowered toward the laptop just below the bottom of the frame. The back of the open laptop lid, plain silver with no logo, rises out of focus at the lower left corner of the frame; its screen faces her and is not visible. A faint cool glow from the screen lights her lower face; warm low window light from the left of the frame lights her cheek. Behind her the dark grey-green wall and one warm pendant lamp, soft. Focus on her eyes. " + 판없음,
        "She is the only person in the photo; nobody else is in view. The laptop screen is not visible. " + 글없음),
}
이름말 = {'ref/인물_사장님.jpg': 'her face, hair and clothes; the only face reference',
         'ref/장면_카페낮.jpg': 'the same cafe from the room, the honey-coloured counter, the dark grey-green wall and the large shop window',
         'ref/장면_계산대.png': 'the exact honey-coloured counter top and the small black tablet with its low black stand',
         '정지/M1.png': 'the exact counter, the silver laptop, her clothes and the low afternoon light'}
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
json.dump(굽기표, open(os.path.join(편, '정지', '_굽기표.json'), 'w', encoding='utf8'), ensure_ascii=False)
print(len(컷), '컷 지시문')
