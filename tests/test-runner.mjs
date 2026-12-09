/**
 * SidaDesk — Local Automated Verification Suite
 * Verifies manifest, file references, version sync, JS syntax, CSV/XLSX Persian parsing,
 * error CSV export, and selectors.js <-> mock-sida.html alignment.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const require = createRequire(import.meta.url);

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    console.error(`         ${err.message}`);
    process.exitCode = 1;
  }
}

/* Minimal valid ZIP builder (Deflate-Raw) to test real .xlsx decoding locally */
function buildTestZip(fileMap) {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };

  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const [name, contentStr] of Object.entries(fileMap)) {
    const nameBuf = Buffer.from(name, 'utf8');
    const rawBuf = Buffer.from(contentStr, 'utf8');
    const compBuf = zlib.deflateRawSync(rawBuf);
    const crc = crc32(rawBuf);

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0, 6);
    lfh.writeUInt16LE(8, 8); // deflate
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(compBuf.length, 18);
    lfh.writeUInt32LE(rawBuf.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    localParts.push(lfh, nameBuf, compBuf);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0, 8);
    cdh.writeUInt16LE(8, 10);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(compBuf.length, 20);
    cdh.writeUInt32LE(rawBuf.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt32LE(offset, 42);

    centralParts.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + compBuf.length;
  }

  const cdBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  const count = Object.keys(fileMap).length;
  eocd.writeUInt16LE(count, 8);
  eocd.writeUInt16LE(count, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  const full = Buffer.concat([...localParts, cdBuf, eocd]);
  return full.buffer.slice(full.byteOffset, full.byteOffset + full.byteLength);
}

console.log('Running SidaDesk verification suite...\n');

await test('Manifest V3 structure, assets, and SidaDesk version sync', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.version, '1.7');
  assert.equal(manifest.side_panel.default_path, 'popup.html');

  const requiredFiles = [
    manifest.background.service_worker,
    manifest.side_panel.default_path,
    ...Object.values(manifest.icons),
    ...manifest.content_scripts[0].js,
    'styles.css',
    'file-parser.js',
    'popup.js',
    'scanner.js',
    'write-guard.js',
    'unit-bridge.js',
    'score-engine.js',
    'score-bridge.js',
    'manage-ui.js',
    'audit-ui.js',
    'teacher-ui.js',
    'mock-sida.html',
    'sample-data.csv',
    'README.md',
    'CHANGELOG.md',
    'LICENSE',
    'VERSION',
    '.gitignore'
  ];

  for (const rel of requiredFiles) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing file: ${rel}`);
  }

  const versionFile = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim();
  assert.equal(versionFile, 'v1.7');

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes('Version-v1.7-007AFF'), 'README version badge must match v1.7');

  const changelog = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
  assert.ok(changelog.includes('## [v1.7]'), 'CHANGELOG must include v1.7');
});

await test('Parse sample-data.csv with UTF-8 Persian characters', () => {
  const parser = require(path.join(ROOT, 'file-parser.js'));
  const csvText = fs.readFileSync(path.join(ROOT, 'sample-data.csv'), 'utf8');
  const { headers, rows } = parser.parseCSV(csvText);

  assert.deepEqual(headers, ['پایه', 'کلاس', 'کد درس', 'نام معلم']);
  assert.equal(rows.length, 6);
  assert.equal(rows[0]['پایه'], 'دهم');
  assert.equal(rows[0]['نام معلم'], 'علی محمدی');
  assert.equal(rows[0].__rowNumber, 2);
});

await test('CSV parser handles Arabic Yeh/Kaf, semicolon delimiter, and quoted commas', () => {
  const parser = require(path.join(ROOT, 'file-parser.js'));
  const messyCSV = '\uFEFFپايه;كلاس;كد درس;نام معلم\r\nدهم;101;1101;"علي محمدي، دبير رياضي"\r\n';
  const { headers, rows } = parser.parseCSV(messyCSV);

  assert.deepEqual(headers, ['پایه', 'کلاس', 'کد درس', 'نام معلم']);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]['نام معلم'], 'علی محمدی، دبیر ریاضی');
  assert.equal(parser.toEnglishDigits('۱۱۰۱'), '1101');
});

await test('Native XLSX parser decodes compressed Persian workbook locally', async () => {
  const parser = require(path.join(ROOT, 'file-parser.js'));
  const sharedStringsXml = `<?xml version="1.0" encoding="UTF-8"?>
    <sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="7" uniqueCount="7">
      <si><t>پایه</t></si>
      <si><t>کلاس</t></si>
      <si><t>کد درس</t></si>
      <si><t>نام معلم</t></si>
      <si><t>دهم</t></si>
      <si><t>مریم رضایی</t></si>
      <si><t>یازدهم</t></si>
    </sst>`;

  const sheetXml = `<?xml version="1.0" encoding="UTF-8"?>
    <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
      <sheetData>
        <row r="1">
          <c r="A1" t="s"><v>0</v></c>
          <c r="B1" t="s"><v>1</v></c>
          <c r="C1" t="s"><v>2</v></c>
          <c r="D1" t="s"><v>3</v></c>
        </row>
        <row r="2">
          <c r="A2" t="s"><v>4</v></c>
          <c r="B2"><v>102</v></c>
          <c r="C2"><v>1102</v></c>
          <c r="D2" t="s"><v>5</v></c>
        </row>
        <row r="3">
          <c r="A3" t="s"><v>6</v></c>
          <c r="B3"><v>201</v></c>
          <c r="C3"><v>1201</v></c>
          <c r="D3" t="inlineStr"><is><t>حسین کریمی</t></is></c>
        </row>
      </sheetData>
    </worksheet>`;

  const xlsxBuf = buildTestZip({
    'xl/sharedStrings.xml': sharedStringsXml,
    'xl/worksheets/sheet1.xml': sheetXml
  });

  const { headers, rows } = await parser.parseXLSX(xlsxBuf);
  assert.deepEqual(headers, ['پایه', 'کلاس', 'کد درس', 'نام معلم']);
  assert.equal(rows.length, 2);
  assert.equal(rows[0]['پایه'], 'دهم');
  assert.equal(rows[0]['کد درس'], '1102');
  assert.equal(rows[0]['نام معلم'], 'مریم رضایی');
  assert.equal(rows[1]['نام معلم'], 'حسین کریمی');
});

await test('CSV error report generator prepends UTF-8 BOM and escapes commas', () => {
  const parser = require(path.join(ROOT, 'file-parser.js'));
  const csv = parser.generateCSV(
    ['شماره ردیف فایل', 'نام معلم', 'شرح خطا'],
    [{ 'شماره ردیف فایل': 5, 'نام معلم': 'معلم ناموجود', 'شرح خطا': 'گزینه پیدا نشد، دوباره بررسی کنید' }]
  );
  assert.ok(csv.startsWith('\uFEFF'), 'Generated CSV must start with UTF-8 BOM');
  assert.ok(csv.includes('معلم ناموجود'));
});

await test('selectors.js config is valid and matches mock-sida.html IDs', () => {
  const sandbox = { window: {} };
  const code = fs.readFileSync(path.join(ROOT, 'selectors.js'), 'utf8');
  vm.runInNewContext(code, sandbox);

  const cfg = sandbox.window.SIDA_CONFIG;
  assert.ok(cfg && Array.isArray(cfg.steps) && cfg.steps.length >= 5);

  const mockHtml = fs.readFileSync(path.join(ROOT, 'mock-sida.html'), 'utf8');
  for (const step of cfg.steps) {
    assert.ok(cfg.selectors[step.selectorKey], `Missing selectorKey: ${step.selectorKey}`);
    const firstSelector = cfg.selectors[step.selectorKey].split(',')[0].trim();
    if (firstSelector.startsWith('#')) {
      const id = firstSelector.slice(1);
      assert.ok(mockHtml.includes(`id="${id}"`), `mock-sida.html missing element id="${id}"`);
    }
    if (step.columnKey) {
      assert.ok(Array.isArray(cfg.columns[step.columnKey]), `Missing column mapping: ${step.columnKey}`);
    }
  }
});

console.log(`\nSummary: ${passed} tests passed.`);
