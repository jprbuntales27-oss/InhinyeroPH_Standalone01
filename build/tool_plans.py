"""Write dist/src/tool-plans.json from design/engineering-tools.xlsx: the lowest plan that opens each tool.

The sheet is the source of truth for which plan includes which tool (columns Free, Professional, Professional Plus and
Business: "Included" or "Upgrade"). Run this after changing the sheet, then deploy:

    python build/tool_plans.py

The Worker reads the JSON (src/worker.js, TOOL_PLANS) to answer "may this member open this tool?".
"""
import json
import pathlib
import sys

import openpyxl

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHEET = ROOT / 'design' / 'engineering-tools.xlsx'
OUT = ROOT / 'dist' / 'src' / 'tool-plans.json'
# Sheet column -> plan key in the Worker (PLANS), lowest first.
COLUMNS = [('Free', 'free'), ('Professional', 'professional'), ('Professional Plus', 'professional_plus'), ('Business', 'business')]


def main():
    ws = openpyxl.load_workbook(SHEET, data_only=True).worksheets[0]
    head = [str(c.value or '').strip() for c in ws[2]]
    col = {name: head.index(name) for name in ['Tool ID'] + [c for c, _ in COLUMNS]}
    out, problems = {}, []
    for row in ws.iter_rows(min_row=3, values_only=True):
        tid = str(row[col['Tool ID']] or '').strip()
        if not tid:
            continue
        included = [key for name, key in COLUMNS if str(row[col[name]] or '').strip().lower() == 'included']
        if not included:
            problems.append(f'{tid}: no plan includes it')
            continue
        lowest = included[0]
        # A tool a plan includes must also be in every higher plan.
        keys = [k for _, k in COLUMNS]
        if any(k not in included for k in keys[keys.index(lowest):]):
            problems.append(f'{tid}: included in {lowest} but not in a higher plan')
        if tid in out:
            problems.append(f'{tid}: listed twice')
        out[tid] = lowest
    if problems:
        print('Fix these in the sheet first:\n  ' + '\n  '.join(problems[:30]))
        sys.exit(1)
    OUT.write_text(json.dumps(out, separators=(',', ':'), sort_keys=True) + '\n', encoding='utf-8')
    counts = {k: list(out.values()).count(k) for _, k in COLUMNS}
    print(f'{OUT.relative_to(ROOT)}: {len(out)} tools, lowest plan: {counts}')


if __name__ == '__main__':
    main()
