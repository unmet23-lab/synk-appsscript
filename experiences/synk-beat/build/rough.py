"""노랫말 글자마다의 거친 자리를 잡는다. 대본정렬 도구는 노래를 못 맞춰, 위스퍼가 글자를 쓸 때 소리의 어디를 보고 있었는지를 되짚는다.

python -X utf8 build/rough.py <곡 폴더> --목소리 <wav> -o <거친.json> [--장치 cuda|cpu] [--모델 large-v3]
곡 폴더의 cuts.json이 토막을 정한다: [{"sec": ["pre1"], "from": 36.5, "to": 46.6}, …]. 한 토막은 30초를 넘지 않는다.
답: [{"글", "시작", "믿음"}, …]. 노랫말의 글자 차례와 같다.
"""
import argparse, json, os
import numpy as np


def lines_of(folder):
    out, sec = {}, None
    for l in open(os.path.join(folder, 'lyrics.txt'), encoding='utf-8').read().split('\n'):
        l = l.strip()
        if l.startswith('#'): continue
        if l.startswith('['): sec = l[1:-1]; out[sec] = []
        elif l: out[sec].append(l)
    return out


def main():
    p = argparse.ArgumentParser(); p.add_argument('곡'); p.add_argument('--목소리', required=True); p.add_argument('-o', required=True); p.add_argument('--장치', default='cuda'); p.add_argument('--모델', default='large-v3'); q = p.parse_args()
    from faster_whisper import WhisperModel, decode_audio
    from faster_whisper.tokenizer import Tokenizer
    m = WhisperModel(q.모델, device=q.장치, compute_type='float16' if q.장치 == 'cuda' else 'int8', local_files_only=True)
    tk = Tokenizer(m.hf_tokenizer, True, task='transcribe', language='ko'); x = decode_audio(q.목소리, sampling_rate=16000); ly = lines_of(q.곡); out = []
    for c in json.load(open(os.path.join(q.곡, 'cuts.json'), encoding='utf-8')):
        y = x[int(c['from'] * 16000):int(c['to'] * 16000)]; f = m.feature_extractor(y, padding=True)[:, :3000]; n = min(f.shape[-1], int((c['to'] - c['from']) * 100)); f = np.pad(f, ((0, 0), (0, max(0, 3000 - f.shape[-1])))) if f.shape[-1] < 3000 else f
        toks, owner, chars = [], [], []                       # 글자마다 따로 토큰으로 바꿔 어느 토큰이 어느 글자인지 안다
        for s in c['sec']:
            for l in ly[s]:
                for w in l.split():
                    for i, ch in enumerate(w):
                        k = tk.encode((' ' if i == 0 else '') + ch); toks += k; owner += [len(chars)] * len(k); chars.append(ch)
        r = m.model.align(m.encode(f), tk.sot_sequence, [toks], [n], median_filter_width=5)[0]; pair = np.array(r.alignments); first = {}
        for ti, fi in pair:
            if ti < len(owner): first.setdefault(owner[ti], fi)
        pr = np.array(r.text_token_probs); own = np.array(owner)
        for i, ch in enumerate(chars): out.append({'글': ch, '시작': round(c['from'] + first.get(i, 0) * .02, 3), '믿음': round(float(pr[:len(own)][own == i].min()) if len(pr) else 0, 3)})
        print(c['sec'], len(chars), '믿음 가운데', round(float(np.median([o['믿음'] for o in out[-len(chars):]])), 2), flush=True)
    json.dump(out, open(q.o, 'w', encoding='utf-8'), ensure_ascii=False)


main()
