# CSV Input Checker

Check a CSV against rules you choose before importing it into another system. Find missing values, invalid types, out-of-range values, unexpected categories, and duplicate IDs. The Korean interface runs locally in your browser, without uploading your file.

![CSV Input Checker showing the synthetic example](docs/preview.png)

## Run

Download the complete folder and open `index.html` in a recent desktop Chrome or Edge. Keep the JavaScript files and `vendor` folder beside it. No account, build step, package installation, or server is required. Start with **가상 예제로 체험** (try the synthetic example).

1. Choose a CSV and its encoding and delimiter.
2. Set rules for each column, or load `examples/rules.json` with **규칙 JSON 불러오기**.
3. Click **입력 검사하기** to check the file.
4. Save the issue list as CSV, the full result as JSON, or the rules for your next file.

The app does not infer business rules or fix source values. Rules remain in the open page when you choose another CSV. **CSV 열로 규칙 초기화** replaces them with the new file's columns. **모두 비우기** clears the page; reloading also discards the current data and rules.

## Changing rules while loading files

Editing a rule while a rules JSON is still loading cancels that pending import, so a late file read cannot overwrite the edit. Resetting, adding, or removing a rule also cancels it. Invalid imports keep the existing rules.

Before any edits, automatic rules follow encoding or delimiter corrections for the same selected CSV. Once you edit, import, or explicitly reset rules, they are retained when parsing settings change. Choosing a different CSV also retains existing rules; use the reset button if you want that file's columns instead.

## Included examples

All example records are fictional.

| File | Expected result with `rules.json` |
| --- | --- |
| `examples/sample.csv` | 6 checked rows: 2 pass, 4 fail, 8 issues |
| `examples/valid.csv` | 2 checked rows: 2 pass, 0 issues |

One row can have several issues. The example includes an impossible date, an invalid quantity, values below their minimum, an unexpected status, a missing ID, and two rows with the same ID.

## Rules

```json
{
  "version": 1,
  "columns": [
    {"name": "id", "required": true, "type": "text"},
    {"name": "quantity", "required": true, "type": "integer", "min": "1", "max": "100"},
    {"name": "date", "type": "date", "min": "2026-01-01"},
    {"name": "status", "type": "text", "allowed": ["pending", "done"]}
  ],
  "uniqueBy": ["id"],
  "trim": true,
  "allowExtraColumns": true
}
```

Every configured column must exist in the CSV. `required` checks blank **cells**, not whether a column is present. Unknown settings, duplicate rule names, reversed bounds, and unsupported versions are rejected.

| Setting | Meaning |
| --- | --- |
| `type: "text"` | Preserve text, including leading zeros in IDs. |
| `type: "integer"` | Signed whole-number text, up to 100 characters. `001` and `+1` are valid. |
| `type: "number"` | Signed decimal text, up to 100 characters. `0.5` and `.5` are valid; `1.` is not. |
| `type: "date"` | A real calendar date in `YYYY-MM-DD`, years 0001–9999. |
| `min`, `max` | Inclusive numeric or date bounds, written as JSON **strings**. Not available for text. |
| `allowed` | Case-sensitive allowed strings. Use one per line in the interface. An empty list means no restriction. Blank entries and multiline entries are rejected. |
| `uniqueBy` | Treat the selected columns together as one key. Flag every row in a duplicate group. An empty list disables this check. |
| `trim` | Ignore leading and trailing whitespace for checks; default `true`. Original values remain in the result. |
| `allowExtraColumns` | Permit CSV columns not listed in the rules; default `true`. |

Numeric ranges use exact decimal comparisons, without converting values to floating-point numbers. Commas, currency symbols, exponential notation, `NaN`, and `Infinity` are rejected. Allowed values and duplicate keys still use string equality: `01` and `1` are different, even in a numeric column.

Whitespace-only cells count as blank regardless of `trim`. Optional blank cells skip type, range, and category checks. A composite key with any blank component skips duplicate checking; make those columns required to detect missing IDs. Column names must match exactly, including case and surrounding whitespace. Values are not otherwise normalized.

## Results

- `checked`: the configured row rules ran. Checked rows equal passing rows plus failing rows.
- `schema_error`: a configured column is missing or an extra column is forbidden. No data rows are checked or marked as passing.
- `schema_only`: column names match, but there are no row rules. No data rows are marked as passing.

Each issue contains its scope, the record's physical starting line in the CSV, column, code, original value, and a Korean explanation. Quoted cells containing newlines can span several physical lines.

The screen shows the first 200 issues. Downloads contain all collected issues. If the issue count exceeds 10,000, the check stops and provides no partial result; split the file or narrow the rules. Changing the input or a rule hides the previous result and disables its downloads until you check again.

CSV exports prefix a small apostrophe to values that could be interpreted as spreadsheet formulas, including values starting with `=`, `+`, `-`, or `@` after whitespace. JSON preserves the original strings. Neither export is a corrected source file.

## Privacy and limits

The app uses local scripts, no external libraries loaded from a network, no analytics, no upload endpoint, and no browser storage. Its content security policy blocks network connections. Downloaded reports contain source values, so review them before sharing. A successful check only means the file meets the rules you configured; it does not establish factual accuracy or business approval.

- CSV: 5 MB per file; up to 20,000 data rows, 200 columns, and 500,000 fields including the header.
- Cell: up to 100,000 characters. Numbers: up to 100 characters.
- Rules: UTF-8 JSON up to 200 KB when imported, 1–200 columns, up to 200 allowed values per column.
- Input: UTF-8 or EUC-KR/CP949; comma, tab, or semicolon delimiter. Choose these explicitly.
- Empty or repeated headers, malformed quotes, and inconsistent row widths are rejected.

This first version does not support Excel workbooks, regular expressions, email-specific validation, cross-column calculations, or automatic correction. The interface is Korean. Desktop browsers are the primary target; tables scroll horizontally on small screens.

## Development

No npm dependencies. Run the validator tests with a recent Node.js:

```sh
node --test tests/validator.test.js
```

The tests cover exact numeric bounds, calendar dates, required and optional blanks, schema-only outcomes, duplicate groups, composite keys, invalid rules, and issue caps. The browser flow was checked in Chrome with synthetic files, rule imports, exports, and narrow-screen layouts. Developed with AI assistance. This is an initial release with no claim of external adoption.

## License and related tool

MIT. See [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md).

Use [CSV Change Reviewer](https://github.com/wnwogks10-sketch/csv-change-reviewer) when you need to compare two versions of a CSV by key columns. This tool checks one file against explicit rules.
