"""Read only the local campaign workbook. No formulas or external relationships run."""
import json
import posixpath
import re
import sys
import zipfile
from xml.etree import ElementTree as ET

S = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'


def statuses(filename):
    with zipfile.ZipFile(filename) as book:
        def part(key):
            info = book.getinfo(key)
            if info.file_size > 4_000_000:
                raise ValueError('size')
            return ET.fromstring(book.read(info))

        names = [s.get(R) for s in part('xl/workbook.xml').iter(S+'sheet') if s.get('name') == '모집처']
        rel, = [p for p in part('xl/_rels/workbook.xml.rels') if p.get('Id') == names[0]]
        target = posixpath.normpath(posixpath.join('xl', rel.get('Target'))).lstrip('/')
        if not re.fullmatch(r'xl/worksheets/sheet[0-9]+\.xml', target) or rel.get('TargetMode') == 'External':
            raise ValueError('target')

        def chars(node):
            return ''.join(t.text or '' for t in node.iter(S+'t'))

        shared = [chars(s) for s in part('xl/sharedStrings.xml')] if 'xl/sharedStrings.xml' in book.namelist() else []

        def value(cell):
            if cell.find(S+'f') is not None:
                raise ValueError('formula')
            text = cell.findtext(S+'v') or ''
            kind = cell.get('t')
            if kind == 's':
                return shared[int(text)]
            return chars(cell) if kind == 'inlineStr' else text

        data = []
        for row in part(target).find(S+'sheetData'):
            if int(row.get('r')) < 6:
                continue
            fields = {c.get('r').rstrip('0123456789'): value(c) for c in row.findall(S+'c')
                      if re.fullmatch(r'[BCDE][0-9]+', c.get('r'))}
            if any(fields.values()):
                data.append([fields[k] for k in 'BCDE'])
        return data


if __name__ == '__main__':
    print(json.dumps(statuses(sys.argv[1]), ensure_ascii=True))
