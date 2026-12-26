# 흩어진 판을 이름만 대어 한 번에 찍는다. 굽는 줄을 한 번만 선다. 이름은 things, signs, shops, cast에 있는 것이면 된다.
#   node experiences/synk-games/bake.mjs experiences/synk-rally/blender/all.py -- <나갈 폴더> <letters.npz> [--빨리] 이름…
import os, sys, time, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cast, shops, signs, things

for k in things.WANT:
    t = time.time()
    try:
        if k in cast.CAST: cast.CAST[k]()
        elif k in shops.SHOPS: shops.shop(k)
        else: things.WANT = [k]; things.bake(signs.SIGNS if k in signs.SIGNS else things.THINGS)
        print('묶음', k, round(time.time() - t), '초', flush=True)
    except Exception: print('못 찍었다', k, flush=True); traceback.print_exc()          # 하나가 틀려도 나머지는 마저 찍는다
