// Runs the real suggestions-inbox.gs with a pretend Google spreadsheet, for tests/test_sharing.py.
// One request per line on stdin: {"get": {params}} or {"post": "body"}; one JSON answer per line on stdout.
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import vm from 'node:vm';

class Sheet {
  rows = [];
  appendRow(row) {
    // Google drops the ' that marks a cell as text
    this.rows.push(row.map((v) => (typeof v === 'string' ? v.replace(/^'/, '') : v)));
  }
  setFrozenRows() {}
  getLastColumn() {
    return this.rows[0]?.length ?? 0;
  }
  getDataRange() {
    return { getValues: () => this.rows.map((r) => [...r]) };
  }
  getRange(row, col) {
    return {
      setValue: (v) => (this.rows[row - 1][col - 1] = v),
      setValues: (values) => values.forEach((line, i) => line.forEach((v, j) => (this.rows[row - 1 + i][col - 1 + j] = v))),
    };
  }
  deleteRows(row, n) {
    this.rows.splice(row - 1, n);
  }
}

const sheets = {};
const book = { getSheetByName: (n) => sheets[n] ?? null, insertSheet: (n) => (sheets[n] = new Sheet()) };
const script = readFileSync(new URL('../suggestions-inbox.gs', import.meta.url), 'utf8')
  .replace("REVIEW_KEY = 'change-me-to-a-long-secret'", "REVIEW_KEY = 'review-test'")
  .replace("APPROVER_KEY = 'change-me-to-another-secret'", "APPROVER_KEY = 'approve-test'");
const google = vm.createContext({
  SpreadsheetApp: { getActiveSpreadsheet: () => book },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  ContentService: {
    MimeType: { JSON: 'json' },
    createTextOutput: (text) => ({ text, setMimeType() { return this; } }),
  },
  Date,
});
vm.runInContext(script, google);

for await (const line of createInterface({ input: process.stdin })) {
  const { get, post } = JSON.parse(line);
  const answer = get ? google.doGet({ parameter: get }) : google.doPost({ postData: { contents: post } });
  console.log(answer.text);
}
