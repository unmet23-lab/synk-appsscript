# 말이 되는 골목 — 양모 낱자. 문을 반 바퀴 돌리면 그대로 곰이 되도록 위아래 자리가 서로 거울이다.
import math
import felt as Q
from felt import L

BAR = 1.62        # 가로 홀소리의 너비
SEAT = {          # 한 글자 안의 자리(글자 네모의 반너비를 1로): 가운데와 크기(획 가운데 선의 너비, 높이)
    'top': (0.0, 0.635, 1.10, 0.58),
    'bot': (0.0, -0.635, 1.10, 0.58),
    'ltop': (-0.28, 0.50, 0.80, 0.64),
}
# 간판에 적는 글자: ㅏ를 짧게 올리고 받침을 낮춰 둘 사이를 뗀다. 붙어 있으면 휴대폰에서 「밥」이 「반」으로 읽힌다
SIGN = {'ltop': (-0.29, 0.545, 0.80, 0.60), 'bot': (0.0, -0.665, 1.02, 0.56), 'ㅏ': [[(0.47, 0.88), (0.47, 0.06)], [(0.47, 0.46), (0.86, 0.46)]]}


def split(ch):
    c = ord(ch) - 0xAC00
    return 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'[c // 588], 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'[c % 588 // 28], ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'[c % 28].strip()


def vowel_strokes(v):
    """홀소리의 획(글자 네모 단위, 가운데가 0). ㅜ와 ㅗ는 서로를 뒤집은 꼴이다."""
    b = BAR / 2
    if v == 'ㅜ':
        return [[(-b, 0.10), (b, 0.10)], [(0, 0.10), (0, -0.22)]]
    if v == 'ㅗ':
        return [[(-b, -0.10), (b, -0.10)], [(0, -0.10), (0, 0.22)]]
    if v == 'ㅡ':
        return [[(-b, 0), (b, 0)]]
    if v == 'ㅏ':
        return [[(0.46, 0.82), (0.46, -0.14)], [(0.46, 0.34), (0.82, 0.34)]]
    if v == 'ㅓ':
        return [[(0.68, 0.82), (0.68, -0.14)], [(0.68, 0.34), (0.34, 0.34)]]
    if v == 'ㅣ':
        return [[(0.58, 0.82), (0.58, -0.14)]]
    raise KeyError(v)


def bits(ch):
    """글자 → [(낱자, 자리 이름)]"""
    a, v, z = split(ch)
    flat = v in 'ㅗㅜㅡ'
    return [(a, 'top' if flat else 'ltop'), (v, 'vow')] + ([(z, 'bot')] if z else [])


def piece(j, seat, half, r, name, material, seed=0, parent=None, voxel=None, sign=False):
    """낱자 하나를 빚는다. half: 글자 네모의 반너비. 돌려주는 자리는 네모 가운데에서 잰 것이다."""
    if seat == 'vow':
        st = SIGN[j] if sign and j in SIGN else vowel_strokes(j)
        xs = [p[0] for s in st for p in s]
        zs = [p[1] for s in st for p in s]
        cx, cz = (min(xs) + max(xs)) / 2, (min(zs) + max(zs)) / 2
        st = [[((x - cx) * half, (z - cz) * half) for x, z in s] for s in st]
        return Q.glyph(name, st, 2, 2, r, material, parent, seed=seed, corner=r * 0.8, voxel=voxel), (cx * half, cz * half)
    cx, cz, w, h = SIGN[seat] if sign and seat in SIGN else SEAT[seat]
    if j == 'ㅇ':
        k = min(w * 0.74, h * 1.12)
        return Q.glyph(name, None, 1, 1, r, material, parent, seed=seed, ring=(k / 2 * half, h * 1.02 / 2 * half), voxel=voxel), (cx * half, cz * half)
    return Q.glyph(name, Q.JAMO[j], w * half / 0.86, h * half / 0.82, r, material, parent, seed=seed, corner=r * 1.5, voxel=voxel), (cx * half, cz * half)


def syllable(ch, size, r, name='sy', material=None, seed=0, parent=None, sign=False):
    """한 글자를 통째로. [(물체, (x, z))]"""
    sign = sign and split(ch)[1] == 'ㅏ' and bool(split(ch)[2])          # 홀소리가 옆에 서고 받침이 있는 글자만 손본다
    return [piece(j, s, size / 2, r * 0.62, f'{name}_{i}', material, seed * 7 + i, parent, sign=sign) for i, (j, s) in enumerate(bits(ch))]
