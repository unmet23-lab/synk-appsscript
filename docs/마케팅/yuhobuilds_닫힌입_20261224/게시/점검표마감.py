"""자료PDF.js로 만든 실습 자료에서 자동 생성 횟수 문장만 없앤다."""
from pathlib import Path
import pymupdf as fitz
p = Path(__file__).with_name('자료_닫힌입.pdf')
with fitz.open(p) as doc:
    page = doc[-1]
    matches = [line for block in page.get_text('dict')['blocks']
               for line in block.get('lines', [])
               if '돌려서' in ''.join(s['text'] for s in line['spans'])]
    if len(matches) != 1:
        raise SystemExit('자동 생성된 시도 문장 한 줄인지 확인하세요.')
    page.add_redact_annot(fitz.Rect(matches[0]['bbox']), fill=(1,1,1))
    page.apply_redactions(images=0, graphics=0)
    assert '돌려서' not in page.get_text() and '두 판' in page.get_text()
    doc.rewrite_images(dpi_threshold=260, dpi_target=224, quality=94)
    data = doc.tobytes(garbage=4, deflate=True)
p.write_bytes(data)

