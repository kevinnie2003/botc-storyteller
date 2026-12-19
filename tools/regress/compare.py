# 比较两次回归的截图：python3 tools/regress/compare.py 基准目录 新目录 [差异图目录]
# 每张图按像素比，列出有差别的步骤和差别的范围（计时器这类会变的字会有小块差别）。
import sys, os
from PIL import Image, ImageChops
a, b = sys.argv[1], sys.argv[2]
out = sys.argv[3] if len(sys.argv) > 3 else None
if out: os.makedirs(out, exist_ok=True)
bad = 0
for name in sorted(os.listdir(a)):
    pb = os.path.join(b, name)
    if not os.path.exists(pb):
        print('缺', name); bad += 1; continue
    x, y = Image.open(os.path.join(a, name)).convert('RGB'), Image.open(pb).convert('RGB')
    if x.size != y.size:
        print('尺寸不同', name, x.size, y.size); bad += 1; continue
    box = ImageChops.difference(x, y).getbbox()
    if box:
        bad += 1
        print('不同', name, box)
        if out:
            c = Image.new('RGB', (x.width * 2 + 20, x.height), (255, 0, 0))
            c.paste(x, (0, 0)); c.paste(y, (x.width + 20, 0))
            c.save(os.path.join(out, name))
print('共', len(os.listdir(a)), '张，不同', bad, '张')
