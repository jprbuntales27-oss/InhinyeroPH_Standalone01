"""Read the rows of an .xlsx sheet with the standard library only (the build runs with python -I, without openpyxl).

    rows_with_heading(path, 'Tool ID') -> (tab name, heading list, [row dict, ...])

Cell values come back as text (numbers as Excel stores them); empty cells are ''.
"""
import re
import zipfile
import xml.etree.ElementTree as ET

_NS = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main',
       'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}
_T = '{%s}t' % _NS['m']


def _col(ref):
    n = 0
    for ch in re.match(r'[A-Z]+', ref).group():
        n = n * 26 + ord(ch) - 64
    return n - 1


def sheets(path):
    """[(tab name, [[cell text, ...], ...]), ...] in workbook order."""
    z = zipfile.ZipFile(path)
    shared = []
    if 'xl/sharedStrings.xml' in z.namelist():
        for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si', _NS):
            shared.append(''.join(t.text or '' for t in si.iter(_T)))
    rels = {r.get('Id'): r.get('Target') for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
    out = []
    for s in ET.fromstring(z.read('xl/workbook.xml')).find('m:sheets', _NS):
        target = rels[s.get('{%s}id' % _NS['r'])].lstrip('/')
        target = target if target.startswith('xl/') else 'xl/' + target
        rows = []
        for row in ET.fromstring(z.read(target)).iter('{%s}row' % _NS['m']):
            vals = {}
            for c in row.findall('m:c', _NS):
                kind, v = c.get('t'), c.find('m:v', _NS)
                if kind == 'inlineStr':
                    text = ''.join(e.text or '' for e in c.iter(_T))
                elif v is None:
                    continue
                elif kind == 's':
                    text = shared[int(v.text)]
                else:
                    text = v.text or ''
                vals[_col(c.get('r'))] = text
            rows.append([vals.get(i, '') for i in range(max(vals) + 1)] if vals else [])
        out.append((s.get('name'), rows))
    return out


def rows_with_heading(path, heading, look=10):
    """The first tab with `heading` in one of its first `look` rows: its rows below that row, as dicts."""
    for name, rows in sheets(path):
        for n, head in enumerate(rows[:look]):
            head = [str(x).strip() for x in head]
            if heading in head:
                out = []
                for r in rows[n + 1:]:
                    r = r + [''] * (len(head) - len(r))
                    out.append({k: str(r[i]).strip() for i, k in enumerate(head) if k})
                return name, head, out
    return None, None, []
