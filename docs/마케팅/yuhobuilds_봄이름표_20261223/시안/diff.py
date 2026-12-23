from PIL import Image, ImageChops
from pathlib import Path
def sample(f,y):
 with Image.open(Path(__file__).parent / f'F{f}.png') as im:
  return im.convert('RGB').crop((450,y-70,570,y+70))
def diff(a,b):
 return sum(x!=(0,0,0) for x in ImageChops.difference(a,b).get_flattened_data())
for label,frame,y in [('조립',24,655),('한 획씩',48,875),('끝 획만',6,1095)]:
 target=sample(359,y)
 print(label,frame,frame/30,'difference pixels before / at / across modes',diff(sample(269+frame,y),target),diff(sample(270+frame,y),target),diff(target,sample(359,875)))




