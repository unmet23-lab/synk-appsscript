// 3화 냉장고 쪽지의 손글씨 서체를 만든다(2026-12-19). 옷 가게 인화지(drama/shop)와 같은 Nanum Pen Script(SIL OFL)에서
// 냉장고 문 글과 포스트잇(고르는 답장까지)에 쓰는 글자만 골라 story/fridge-pen.woff2로 굽는다. 쪽지 글(content-ep03.mjs와 content-ep04.mjs의 쪽지 화면과 답장 이름)을 고치면 다시 돌린다.
// 12-17 맹검 [K46] 「쪽지의 활자가 화면 글꼴처럼 선명하고 균일해 합성한 티가 난다」를 고치려고 화면 글꼴 대신 손글씨로 쓴다.
// 이 서체에는 낫표(「」)가 없다. 같은 서체의 ㄱ(U+3131)을 좌우로 뒤집어 「, 위아래로 뒤집어 」을 만들어 넣어 획의 결이 같게 한다.
// 「꺼」와 「거」는 원본에서 획이 한 덩이로 이어져, 배우는 사람이 ㄲ과 ㄱ을 가리기 어렵다(12-19 맹검). 이 쪽지의 농담이 바로 그 차이라서,
// 두 글자만 같은 서체의 낱자(ㄲ · ㄱ · ㅓ)를 띄워 다시 짠다.
// 라이선스(OFL)의 예약 이름 때문에 안쪽 이름은 Fridge Pen으로 바꾸고 저작권 · 라이선스 칸은 그대로 둔다. 라이선스 글은 옆 fridge-pen-OFL.txt.
// 원본(3.2MB): 저장소 docs/마케팅/LAB_냉장고메모_20261118/remotion/public/fonts/NanumPenScript-Regular.ttf
//   sha256 6f0d1ab29c7894010dc88831fb7a0a51edb79136e450344183de5b1a8b52bd43 (google/fonts ofl/nanumpenscript, 드라마 상점 서체와 같은 원본)
//   node experiences/drama/pilot/story/qa/서체굽기.mjs     (python fonttools · brotli 필요)
// 담긴 글자는 옆 fridge-pen.chars.txt에 적고, story/fridge-pen.test.mjs가 강의의 쪽지 글자가 다 들었는지 본다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fridgeChars, PEN_LESSONS } from './fridge-pen-chars.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..', '..', '..', '..');
const src = process.argv[2] ?? path.join(root, 'docs/마케팅/LAB_냉장고메모_20261118/remotion/public/fonts/NanumPenScript-Regular.ttf');
const SRC_SHA256 = '6f0d1ab29c7894010dc88831fb7a0a51edb79136e450344183de5b1a8b52bd43';
if (crypto.createHash('sha256').update(fs.readFileSync(src)).digest('hex') !== SRC_SHA256) throw Error(`원본이 다르다: ${src}`);
const lessons = PEN_LESSONS.map((name) => JSON.parse(fs.readFileSync(path.join(here, '..', '..', name), 'utf8')));
// 문장부호와 숫자는 늘 넣는다. 쪽지 글이 조금 바뀌어도 부호 때문에 다시 굽지 않게.
const chars = [...new Set(lessons.map(fridgeChars).join('') + ' 0123456789.,!?~「」')].sort().join('');   // 빈칸도 넣는다: 빠지면 다른 글꼴의 빈칸 폭이 끼어 낱말 사이가 벌어진다
const out = path.join(here, '..', 'fridge-pen.woff2');
const py = String.raw`
import sys
sys.stdout.reconfigure(encoding='utf-8')
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.reverseContourPen import ReverseContourPen
src, out, text = sys.argv[1:4]
font = TTFont(src)
cmap = dict(font.getBestCmap())
gs = font.getGlyphSet()
order = font.getGlyphOrder()
def box(code):
    g = font['glyf'][cmap[code]]
    g.recalcBounds(font['glyf'])
    return (g.xMin, g.yMin, g.xMax, g.yMax)
def into(code, to):  # 낱자를 그 상자에 꼭 맞게 옮기는 행렬
    x0, y0, x1, y1 = box(code)
    X0, Y0, X1, Y1 = to
    sx, sy = (X1 - X0) / (x1 - x0), (Y1 - Y0) / (y1 - y0)
    return (code, (sx, 0, 0, sy, X0 - sx * x0, Y0 - sy * y0), False)
G, GG, EO = 0x3131, 0x3132, 0x3153  # ㄱ ㄲ ㅓ
# 낫표는 글자보다 작고 가늘게 두어 「」 안의 글자가 먼저 보이게 한다. 여는 것은 위에, 닫는 것은 아래에 둔다.
# 뒤집은 것은 윤곽의 방향이 바뀌므로 다시 뒤집어 바깥 윤곽의 방향을 지킨다.
k = .84
made = [
    (0xAC70, 'geo.pen', [into(G, (14, 196, 330, 524)), into(EO, (348, 184, 640, 592))], 684),
    (0xAEBC, 'kkeo.pen', [into(GG, (14, 196, 486, 524)), into(EO, (502, 184, 794, 592))], 838),
    (0x300C, 'cornerleft.pen', [(G, (-k, 0, 0, k, 40 + k * 620, 640 - k * 467), True)], 350),
    (0x300D, 'cornerright.pen', [(G, (k, 0, 0, -k, 10 - k * 266, 130 + k * 467), True)], 350),
]
for code, name, parts, adv in made:
    pen = TTGlyphPen(gs)
    for base, matrix, flipped in parts:
        gs[cmap[base]].draw(TransformPen(ReverseContourPen(pen) if flipped else pen, matrix))
    glyph = pen.glyph()
    glyph.recalcBounds(font['glyf'])
    order.append(name)
    font['glyf'].glyphs[name] = glyph
    font['hmtx'].metrics[name] = (adv, glyph.xMin)
    for table in font['cmap'].tables:
        if table.isUnicode():
            table.cmap[code] = name
for table in font['cmap'].tables:  # 붙인 빈칸(U+00A0)이 원본에 없다. 빈칸과 같은 글자로 잇는다
    if table.isUnicode():
        table.cmap[0x00A0] = cmap[0x20]
font.setGlyphOrder(order)
font['glyf'].glyphOrder = order
opt = subset.Options()
opt.flavor = 'woff2'
opt.layout_features = ['*']
opt.name_IDs = ['*']
opt.name_languages = ['*']
opt.hinting = False
opt.notdef_outline = True
s = subset.Subsetter(opt)
s.populate(text=text + '\u00a0')
s.subset(font)
name = font['name']
name.names = [r for r in name.names if r.nameID in (0, 13, 14)]
for i, v in {1: 'Fridge Pen', 2: 'Regular', 3: 'Fridge Pen Regular', 4: 'Fridge Pen', 6: 'FridgePen-Regular'}.items():
    name.setName(v, i, 3, 1, 0x409)
subset.save_font(font, out, opt)
back = TTFont(out)
got = back.getBestCmap()
missing = [c for c in text if ord(c) not in got]
print('글자', len(text), '· 빠진 글자', missing)
sys.exit(1 if missing else 0)
`;
const r = spawnSync('python', ['-I', '-c', py, path.resolve(src), out, chars], { encoding: 'utf8' });
process.stdout.write(r.stdout || '');
process.stderr.write(r.stderr || '');
if (r.status !== 0) process.exit(r.status || 1);
fs.writeFileSync(path.join(here, '..', 'fridge-pen.chars.txt'), chars + '\n');
console.log(`${path.basename(out)} ${fs.statSync(out).size}B · 글자 ${chars.length}`);
