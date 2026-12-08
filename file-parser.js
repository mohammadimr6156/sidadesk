/**
 * SidaDesk — Local Zero-Dependency File Parser
 * Supports UTF-8 / Windows-1256 CSV & native browser .xlsx decoding (ZIP + Deflate + XML).
 * Runs 100% locally with zero external libraries or servers.
 */
(function (root) {
  'use strict';

  const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
  const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

  function normalizePersianText(input) {
    if (input === null || input === undefined) return '';
    return String(input)
      .replace(/\uFEFF/g, '')
      .replace(/[\u064A\u0649]/g, 'ی') // Arabic Yeh -> Persian Yeh
      .replace(/\u0643/g, 'ک')         // Arabic Kaf -> Persian Kaf
      .replace(/\u06C0/g, 'ه')
      .replace(/\u200C+/g, '\u200C')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function toEnglishDigits(input) {
    return String(input ?? '')
      .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
      .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));
  }

  function normalizeForMatch(input) {
    return toEnglishDigits(normalizePersianText(input)).toLowerCase();
  }

  /* ===================== CSV PARSER & GENERATOR ===================== */

  function detectDelimiter(text) {
    const firstLine = (text.split(/\r?\n/).find((l) => l.trim().length > 0)) || '';
    let inQuotes = false;
    const counts = { ',': 0, ';': 0, '\t': 0 };
    for (let i = 0; i < firstLine.length; i++) {
      const ch = firstLine[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (!inQuotes && counts[ch] !== undefined) {
        counts[ch]++;
      }
    }
    if (counts['\t'] > counts[','] && counts['\t'] >= counts[';']) return '\t';
    if (counts[';'] > counts[',']) return ';';
    return ',';
  }

  function parseCSVMatrix(rawText) {
    const text = String(rawText || '').replace(/^\uFEFF/, '');
    if (!text.trim()) return [];

    const delimiter = detectDelimiter(text);
    const matrix = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const next = text[i + 1];

      if (inQuotes) {
        if (ch === '"' && next === '"') {
          field += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delimiter) {
          row.push(field);
          field = '';
        } else if (ch === '\r' && next === '\n') {
          row.push(field);
          matrix.push(row);
          row = [];
          field = '';
          i++;
        } else if (ch === '\n' || ch === '\r') {
          row.push(field);
          matrix.push(row);
          row = [];
          field = '';
        } else {
          field += ch;
        }
      }
    }

    if (field.length > 0 || row.length > 0) {
      row.push(field);
      matrix.push(row);
    }

    return matrix.filter((r) => r.some((cell) => String(cell).trim() !== ''));
  }

  function matrixToTable(matrix) {
    if (!matrix || matrix.length === 0) {
      throw new Error('فایل خالی است یا هیچ داده‌ای در آن یافت نشد.');
    }

    const rawHeaders = matrix[0].map((h, idx) => {
      const cleaned = normalizePersianText(h);
      return cleaned || `ستون_${idx + 1}`;
    });

    // Deduplicate headers if needed
    const seen = new Map();
    const headers = rawHeaders.map((h) => {
      const count = seen.get(h) || 0;
      seen.set(h, count + 1);
      return count === 0 ? h : `${h}_${count + 1}`;
    });

    const rows = [];
    for (let r = 1; r < matrix.length; r++) {
      const line = matrix[r];
      if (!line || !line.some((c) => normalizePersianText(c) !== '')) continue;

      const obj = { __rowNumber: r + 1 };
      for (let c = 0; c < headers.length; c++) {
        obj[headers[c]] = normalizePersianText(line[c] ?? '');
      }
      rows.push(obj);
    }

    return { headers, rows };
  }

  function parseCSV(text) {
    return matrixToTable(parseCSVMatrix(text));
  }

  function escapeCSVCell(value) {
    const str = String(value ?? '');
    if (/[",\r\n;]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function generateCSV(headers, rows) {
    const lines = [];
    lines.push(headers.map(escapeCSVCell).join(','));
    for (const row of rows) {
      lines.push(headers.map((h) => escapeCSVCell(row[h] ?? '')).join(','));
    }
    // Prepend UTF-8 BOM so Microsoft Excel displays Persian characters properly
    return '\uFEFF' + lines.join('\r\n');
  }

  /* ===================== NATIVE XLSX PARSER ===================== */

  async function inflateRawBytes(compressedBytes) {
    if (typeof DecompressionStream !== 'function') {
      throw new Error('مرورگر شما از DecompressionStream پشتیبانی نمی‌کند. لطفاً فایل را با فرمت CSV (UTF-8) ذخیره و بارگذاری کنید.');
    }
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(compressedBytes);
    writer.close();

    const chunks = [];
    const reader = ds.readable.getReader();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      chunks.push(value);
    }

    const totalLen = chunks.reduce((sum, c) => sum + c.byteLength, 0);
    const out = new Uint8Array(totalLen);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  }

  async function unzipEntries(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const view = new DataView(arrayBuffer);

    // Find End of Central Directory (EOCD) signature: 0x06054b50
    let eocdOffset = -1;
    const minOffset = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= minOffset; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) {
      throw new Error('ساختار فایل Excel (.xlsx) نامعتبر است.');
    }

    const totalEntries = view.getUint16(eocdOffset + 10, true);
    const cdOffset = view.getUint32(eocdOffset + 16, true);
    const decoder = new TextDecoder('utf-8');
    const entries = new Map();

    let ptr = cdOffset;
    for (let i = 0; i < totalEntries; i++) {
      if (view.getUint32(ptr, true) !== 0x02014b50) {
        throw new Error('ساختار داخلی فایل .xlsx آسیب دیده است.');
      }

      const compressionMethod = view.getUint16(ptr + 10, true);
      const compressedSize = view.getUint32(ptr + 20, true);
      const fileNameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const localHeaderOffset = view.getUint32(ptr + 42, true);

      const nameBytes = bytes.subarray(ptr + 46, ptr + 46 + fileNameLen);
      const fileName = decoder.decode(nameBytes).replace(/^\/+/, '');
      ptr += 46 + fileNameLen + extraLen + commentLen;

      // Read local file header to find actual data start
      if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) continue;
      const localNameLen = view.getUint16(localHeaderOffset + 26, true);
      const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const rawSlice = bytes.subarray(dataStart, dataStart + compressedSize);

      entries.set(fileName, { compressionMethod, rawSlice });
    }

    return {
      async getText(path) {
        const clean = path.replace(/^\/+/, '');
        const entry = entries.get(clean);
        if (!entry) return null;
        let dataBytes;
        if (entry.compressionMethod === 0) {
          dataBytes = entry.rawSlice;
        } else if (entry.compressionMethod === 8) {
          dataBytes = await inflateRawBytes(entry.rawSlice);
        } else {
          throw new Error(`روش فشرده‌سازی ZIP پشتیبانی نمی‌شود (کد ${entry.compressionMethod}).`);
        }
        return decoder.decode(dataBytes);
      },
      listNames() {
        return Array.from(entries.keys());
      }
    };
  }

  function decodeXmlEntities(str) {
    return String(str || '')
      .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
      .replace(/&#([0-9]+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
  }

  function colLettersToIndex(letters) {
    let idx = 0;
    const upper = letters.toUpperCase();
    for (let i = 0; i < upper.length; i++) {
      idx = idx * 26 + (upper.charCodeAt(i) - 64);
    }
    return idx - 1;
  }

  function parseSharedStringsXML(xml) {
    if (!xml) return [];
    if (typeof DOMParser === 'function') {
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      const siNodes = doc.getElementsByTagName('si');
      const result = [];
      for (let i = 0; i < siNodes.length; i++) {
        const tNodes = siNodes[i].getElementsByTagName('t');
        let text = '';
        for (let j = 0; j < tNodes.length; j++) {
          text += tNodes[j].textContent || '';
        }
        result.push(text);
      }
      return result;
    }

    // Fallback for environments without DOMParser (e.g., Node.js unit tests)
    const result = [];
    const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
    let m;
    while ((m = siRegex.exec(xml)) !== null) {
      const block = m[1];
      let text = '';
      const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
      let tm;
      while ((tm = tRegex.exec(block)) !== null) {
        text += decodeXmlEntities(tm[1]);
      }
      result.push(text);
    }
    return result;
  }

  function resolveFirstSheetPath(workbookXml, relsXml, availableNames) {
    if (workbookXml && relsXml) {
      const sheetMatch = workbookXml.match(/<sheet\b[^>]*r:id="([^"]+)"/);
      if (sheetMatch) {
        const rId = sheetMatch[1];
        const relRegex = new RegExp(`<Relationship\\b[^>]*Id="${rId}"[^>]*Target="([^"]+)"`);
        const relMatch = relsXml.match(relRegex) ||
          relsXml.match(new RegExp(`<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="${rId}"`));
        if (relMatch) {
          let target = relMatch[1].replace(/^\/+/, '');
          if (!target.startsWith('xl/')) target = 'xl/' + target;
          if (availableNames.includes(target)) return target;
        }
      }
    }
    if (availableNames.includes('xl/worksheets/sheet1.xml')) {
      return 'xl/worksheets/sheet1.xml';
    }
    return availableNames.find((n) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(n)) || null;
  }

  function parseWorksheetXML(xml, sharedStrings) {
    const matrix = [];

    if (typeof DOMParser === 'function') {
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      const rowNodes = doc.getElementsByTagName('row');
      for (let r = 0; r < rowNodes.length; r++) {
        const rowArr = [];
        const cellNodes = rowNodes[r].getElementsByTagName('c');
        let autoCol = 0;

        for (let c = 0; c < cellNodes.length; c++) {
          const cell = cellNodes[c];
          const ref = cell.getAttribute('r') || '';
          const colMatch = ref.match(/^([A-Za-z]+)/);
          const colIdx = colMatch ? colLettersToIndex(colMatch[1]) : autoCol;
          autoCol = colIdx + 1;

          const type = cell.getAttribute('t') || '';
          let val = '';

          if (type === 's') {
            const vNode = cell.getElementsByTagName('v')[0];
            const idx = vNode ? parseInt(vNode.textContent, 10) : -1;
            val = sharedStrings[idx] ?? '';
          } else if (type === 'inlineStr') {
            const tNodes = cell.getElementsByTagName('t');
            for (let k = 0; k < tNodes.length; k++) {
              val += tNodes[k].textContent || '';
            }
          } else if (type === 'b') {
            const vNode = cell.getElementsByTagName('v')[0];
            val = vNode && vNode.textContent === '1' ? 'TRUE' : 'FALSE';
          } else {
            const vNode = cell.getElementsByTagName('v')[0];
            val = vNode ? vNode.textContent || '' : '';
          }

          while (rowArr.length < colIdx) rowArr.push('');
          rowArr[colIdx] = val;
        }

        if (rowArr.some((item) => String(item).trim() !== '')) {
          matrix.push(rowArr);
        }
      }
      return matrix;
    }

    // Fallback XML reader for Node.js tests
    const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
    let rm;
    while ((rm = rowRegex.exec(xml)) !== null) {
      const rowArr = [];
      const rowBody = rm[1];
      const cellRegex = /<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g;
      let cm;
      let autoCol = 0;
      while ((cm = cellRegex.exec(rowBody)) !== null) {
        const attrs = cm[1] || '';
        const body = cm[2] || '';
        const refMatch = attrs.match(/\br="([A-Za-z]+)\d+"/);
        const colIdx = refMatch ? colLettersToIndex(refMatch[1]) : autoCol;
        autoCol = colIdx + 1;

        const typeMatch = attrs.match(/\bt="([^"]+)"/);
        const type = typeMatch ? typeMatch[1] : '';
        let val = '';

        if (type === 's') {
          const vMatch = body.match(/<v[^>]*>([\s\S]*?)<\/v>/);
          const idx = vMatch ? parseInt(vMatch[1].trim(), 10) : -1;
          val = sharedStrings[idx] ?? '';
        } else if (type === 'inlineStr') {
          const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
          let tm;
          while ((tm = tRegex.exec(body)) !== null) {
            val += decodeXmlEntities(tm[1]);
          }
        } else {
          const vMatch = body.match(/<v[^>]*>([\s\S]*?)<\/v>/);
          val = vMatch ? decodeXmlEntities(vMatch[1]) : '';
        }

        while (rowArr.length < colIdx) rowArr.push('');
        rowArr[colIdx] = val;
      }

      if (rowArr.some((item) => String(item).trim() !== '')) {
        matrix.push(rowArr);
      }
    }
    return matrix;
  }

  async function parseXLSX(arrayBuffer) {
    const zip = await unzipEntries(arrayBuffer);
    const sharedStringsXml = await zip.getText('xl/sharedStrings.xml');
    const sharedStrings = parseSharedStringsXML(sharedStringsXml);

    const workbookXml = await zip.getText('xl/workbook.xml');
    const relsXml = await zip.getText('xl/_rels/workbook.xml.rels');
    const sheetPath = resolveFirstSheetPath(workbookXml, relsXml, zip.listNames());

    if (!sheetPath) {
      throw new Error('هیچ شیت (Worksheet) معتبری در فایل اکسل یافت نشد.');
    }

    const sheetXml = await zip.getText(sheetPath);
    const matrix = parseWorksheetXML(sheetXml, sharedStrings);
    return matrixToTable(matrix);
  }

  function decodeCSVBuffer(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const utf8Text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    // If Excel saved Persian CSV in legacy ANSI (Windows-1256), UTF-8 produces U+FFFD
    if (utf8Text.includes('\uFFFD')) {
      try {
        return new TextDecoder('windows-1256').decode(bytes);
      } catch (_) {
        return utf8Text;
      }
    }
    return utf8Text;
  }

  async function parseFile(file) {
    if (!file) throw new Error('فایلی انتخاب نشده است.');
    const name = String(file.name || '').toLowerCase();

    if (name.endsWith('.xls')) {
      throw new Error('فرمت قدیمی Excel (.xls) پشتیبانی نمی‌شود. لطفاً فایل را در اکسل با فرمت .xlsx یا CSV UTF-8 ذخیره کنید.');
    }

    const buffer = await file.arrayBuffer();

    if (name.endsWith('.xlsx')) {
      return await parseXLSX(buffer);
    }

    if (name.endsWith('.csv') || name.endsWith('.tsv') || name.endsWith('.txt')) {
      const text = decodeCSVBuffer(buffer);
      return parseCSV(text);
    }

    throw new Error('فرمت فایل پشتیبانی نمی‌شود. لطفاً فایل .csv یا .xlsx انتخاب کنید.');
  }

  const api = {
    normalizePersianText,
    toEnglishDigits,
    normalizeForMatch,
    parseCSV,
    parseXLSX,
    parseFile,
    generateCSV
  };

  root.SidaFileParser = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
