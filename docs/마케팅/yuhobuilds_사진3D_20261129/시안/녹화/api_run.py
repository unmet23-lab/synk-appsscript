import sys, time, json, shutil
from gradio_client import Client, handle_file
src = sys.argv[1]; tag = sys.argv[2]
t0 = time.time()
c = Client("microsoft/TRELLIS.2", verbose=False)
try:
    c.predict(api_name="/start_session")
except Exception as e:
    print("start_session err", e)
pre = c.predict(handle_file(src), api_name="/preprocess_image")
print("pre", pre, round(time.time()-t0,1))
t1 = time.time()
html = c.predict(handle_file(src), 0, "1024", api_name="/image_to_3d")
t2 = time.time()
print("gen_s", round(t2-t1,1))
open(f"{tag}_preview.html","w",encoding="utf-8").write(html if isinstance(html,str) else json.dumps(html))
glb = c.predict(300000, 2048, api_name="/extract_glb")
t3 = time.time()
print("glb", glb, "glb_s", round(t3-t2,1), "total", round(t3-t0,1))
p = glb[0] if isinstance(glb,(list,tuple)) else glb
shutil.copy(p, f"{tag}.glb")
json.dump({"src":src,"gen_s":round(t2-t1,1),"glb_s":round(t3-t2,1),"total_s":round(t3-t0,1),"at":time.strftime("%Y-%m-%d %H:%M:%S")}, open(f"{tag}_time.json","w"))
