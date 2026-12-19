# 친구 하나를 정본 화보와 같은 받침, 같은 창빛에 세워 굽는다(정본 대조용)
# blender -b --factory-startup -P lookdev.py -- <친구> <png> [눈] [yaw] [samples] [res]
import sys, os, math, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import lib3d as L
import friends as FR

a = sys.argv[sys.argv.index('--') + 1:]
cid, out = a[0], a[1]
eye = a[2] if len(a) > 2 and a[2] != '-' else None
yaw = float(a[3]) if len(a) > 3 else 0
samples = int(a[4]) if len(a) > 4 else 64
res = int(a[5]) if len(a) > 5 else 900
t = time.time()
L.reset()
L.setup_render((res, res), samples)
wall = L.plaster('wall', '#B9B2A7')
stone = L.plaster('stone', '#CFC7B9', scale=1.6)
L.rbox('plinth', (2.6, 2.6, 2.0), 0.03, stone, None, (0, 0.2, -1.0))
L.rbox('back', (14, 0.3, 9), 0.02, wall, None, (0, 5.2, 1.5))
L.rbox('floor', (14, 12, 0.3), 0.02, wall, None, (0, 0, -2.2))
w = bpy.data.worlds.new('W')
L.scene().world = w
w.use_nodes = True
bg = w.node_tree.nodes['Background']
bg.inputs[0].default_value = L.lin('#CFD3D8')
bg.inputs[1].default_value = 0.34
L.lamp('sun', 'SUN', 4.6, (1.0, 0.88, 0.74), aim=(0.80, 0.30, -0.52), angle=math.radians(1.4))
for k, (y, z) in enumerate([(-3.2, 2.6), (-1.5, 2.6), (0.2, 2.6), (1.9, 2.6)]):
    L.rbox(f'mull{k}', (0.1, 0.16, 6), 0.02, wall, None, (-5.2, y, 3.0))
L.rbox('mullh', (0.1, 9, 0.16), 0.02, wall, None, (-5.2, 0, 3.6))
L.lamp('win', 'AREA', 170, (0.93, 0.96, 1.0), loc=(-5.0, -2.0, 2.6), aim=(0, 0, 0.6), size=3.2)
f = FR.MAKE[cid]()
f.show(eye or list(f.eyes)[0])
f.root.rotation_euler = (0, 0, math.radians(yaw))
h = f.height
L.camera((0.0, -6.4, 1.35), (0, 0, h * 0.47), 118 / max(1.0, h / 1.05), fstop=3.2, focus=(0, -0.35, h * 0.6))
print('BUILT', cid, round(time.time() - t, 1))
L.scene().render.filepath = out
bpy.ops.render.render(write_still=True)
print('RENDERED', out, round(time.time() - t, 1))
