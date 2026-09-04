import { DebugModule } from './debug.js';

// แปลง CSV ที่ export มาจาก tools/export-stop-from-notes.ps1 (schema:
// Observer,Section,Count,Year,Month — ดู HANDOFF.md) ให้เป็นข้อมูลที่ AppCore ใช้ต่อได้
export const NotesBridge = (() => {
  'use strict';

  // Export script เขียนทุกฟิลด์แบบ quoted เสมอ (ดู export-stop-from-notes.ps1#CsvQuote)
  // แต่รองรับ CSV ที่ quote บางส่วนด้วยเผื่อมีคนแก้ไฟล์มือ
  function _splitCsvLine(line) {
    const cells = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"') {
          if (line[i + 1] === '"') {
            cur += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        cells.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    cells.push(cur);
    return cells;
  }

  function parseStopCsv(text) {
    const warnings = [];
    const rows = [];

    // ตัด UTF-8 BOM ที่สคริปต์เขียนมาด้วย (เช็คด้วย charCode แทนอักขระ literal กันปัญหา encoding)
    const cleaned = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
    const lines = cleaned.split(/\r?\n/).filter((l) => l.trim() !== '');
    if (!lines.length) {
      warnings.push('ไฟล์ว่างเปล่า');
      return { rows, warnings };
    }

    const header = _splitCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
    const idx = {
      observer: header.indexOf('observer'),
      section: header.indexOf('section'),
      count: header.indexOf('count'),
      year: header.indexOf('year'),
      month: header.indexOf('month'),
    };
    if (idx.observer === -1 || idx.count === -1 || idx.year === -1 || idx.month === -1) {
      warnings.push('หัวตารางไม่ครบ ต้องมีคอลัมน์ Observer, Count, Year, Month อย่างน้อย');
      return { rows, warnings };
    }

    for (let i = 1; i < lines.length; i++) {
      const cells = _splitCsvLine(lines[i]);
      const observer = (cells[idx.observer] || '').trim();
      const section = idx.section !== -1 ? (cells[idx.section] || '').trim() : '';
      const countRaw = (cells[idx.count] || '').trim();
      const yearRaw = (cells[idx.year] || '').trim();
      const monthRaw = (cells[idx.month] || '').trim();

      if (!observer) {
        warnings.push(`แถวที่ ${i + 1}: ไม่มีชื่อ Observer ข้ามแถวนี้`);
        continue;
      }
      const count = Number(countRaw);
      if (!Number.isInteger(count) || count < 0) {
        warnings.push(`แถวที่ ${i + 1}: จำนวน (Count) ไม่ถูกต้อง ("${countRaw}") ข้ามแถวนี้`);
        continue;
      }
      const year = Number(yearRaw);
      const month = Number(monthRaw);
      if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
        warnings.push(`แถวที่ ${i + 1}: ปี/เดือน ไม่ถูกต้อง ("${yearRaw}"/"${monthRaw}") ข้ามแถวนี้`);
        continue;
      }

      rows.push({ observer, section, count, year, month });
    }

    return { rows, warnings };
  }

  function getPeriodFromRows(rows) {
    if (!rows.length) return null;

    const counts = new Map(); // "year-month" -> จำนวนแถว
    rows.forEach((r) => {
      const key = `${r.year}-${r.month}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    });

    if (counts.size > 1) {
      DebugModule.log('warn', 'NotesBridge.getPeriodFromRows.mixedPeriods', {
        message: 'พบมากกว่า 1 เดือน/ปีปนกันในไฟล์เดียว ใช้ period ที่พบบ่อยที่สุด (ไม่เดาสุ่ม)',
        periods: [...counts.entries()],
      });
    }

    let bestKey = null;
    let bestCount = -1;
    for (const [key, c] of counts) {
      if (c > bestCount) {
        bestCount = c;
        bestKey = key;
      }
    }
    const [year, month] = bestKey.split('-').map(Number);
    return { year, month };
  }

  return { parseStopCsv, getPeriodFromRows };
})();
