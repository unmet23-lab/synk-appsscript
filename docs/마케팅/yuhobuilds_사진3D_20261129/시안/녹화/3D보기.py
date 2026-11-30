# 도구가 내려준 .glb를 도구와 같은 Gradio 3D 보기 부품(gradio 6.1.0 Model3D)에 그 Space의 설정 그대로 띄운다 — 12-01.
# 까닭: 웹 데모의 녹화는 540×960으로만 받아져 영상에 쓰기엔 작았고, 코랄로 나온 판(r4)은 그 판의 화면을 다시 찍을 길이 없다.
# 그래서 r4가 내려준 .glb를 같은 부품 · 같은 값(clear_color 0.25 · height 724 · label 「Extracted GLB」 — 12-01 /config에서 읽음)으로 띄우고
# 3D돌려찍기.cjs가 2배 해상도로 걸음마다 찍는다. 3D 자체는 도구가 낸 파일 그대로다(손대지 않는다).
#   <gradio 6.1.0이 깔린 파이썬> 3D보기.py <파일.glb> [포트]
import sys
import gradio as gr

glb = sys.argv[1]
port = int(sys.argv[2]) if len(sys.argv) > 2 else 7861
with gr.Blocks() as demo:
    gr.Model3D(value=glb, display_mode='solid', clear_color=[0.25, 0.25, 0.25, 1.0], height=724, label='Extracted GLB', zoom_speed=1, pan_speed=1)
demo.launch(server_name='127.0.0.1', server_port=port, share=False, allowed_paths=[glb])
