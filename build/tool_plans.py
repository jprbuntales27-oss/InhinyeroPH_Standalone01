"""Write dist/src/tool-plans.json from design/engineering-tools.xlsx: the lowest plan that opens each tool.

The sheet is the source of truth for which plan includes which tool (columns Free, Review Pass, Professional and
Professional Plus: "Included" or "Upgrade"), read from the tab whose heading row (one of the first 10) has "Tool ID". The Review Pass column may be left out: Review Pass then opens the same
tools as Free. Other columns (an old Business column, notes) are ignored. Run this after changing the sheet, then deploy:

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
COLUMNS = [('Free', 'free'), ('Review Pass', 'review_pass'), ('Professional', 'professional'), ('Professional Plus', 'professional_plus')]
OPTIONAL = {'Review Pass'}


def main():
    # The tab and row with a "Tool ID" heading (the Master Catalog tab, row 3; older sheets: the first tab, row 2).
    found = None
    for ws in openpyxl.load_workbook(SHEET, data_only=True).worksheets:
        for n in range(1, 11):
            head = [str(c.value or '').strip() for c in ws[n]]
            if 'Tool ID' in head:
                found = ws, n, head
                break
        if found:
            break
    if not found:
        print('No tab of the sheet has a "Tool ID" column heading in its first 10 rows.')
        sys.exit(1)
    ws, head_row, head = found
    missing = [c for c in [c for c, _ in COLUMNS] if c not in head and c not in OPTIONAL]
    if missing:
        print('The sheet has no column ' + ', '.join(missing) + f' (in row {head_row} of {ws.title}).')
        sys.exit(1)
    col = {name: head.index(name) for name in ['Tool ID'] + [c for c, _ in COLUMNS] if name in head}
    # Without a Review Pass column, Review Pass includes what Free includes.
    if 'Review Pass' not in col:
        col['Review Pass'] = col['Free']
    out, problems = {}, []
    for row in ws.iter_rows(min_row=head_row + 1, values_only=True):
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
