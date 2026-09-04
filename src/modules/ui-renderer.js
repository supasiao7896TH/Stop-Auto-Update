import { AppConfig } from './app-config.js';
import { escHtml, fullName } from './utils.js';

export const UiRenderer = (() => {
  'use strict';

  function $(id) {
    return document.getElementById(id);
  }

  // ---- Theme ----

  function applyTheme(theme) {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    const icon = $('themeToggleIcon');
    if (icon) icon.setAttribute('data-lucide', theme === 'dark' ? 'sun' : 'moon');
    if (window.lucide) window.lucide.createIcons();

    // D1 (สว่าง) กับ D2 (มืด) เป็นโลโก้เดียวกันคนละโหมด — ห้ามใช้ D1 บนพื้นมืด (คอนทราสต์ไม่พอ)
    const brandLogo = $('brandLogo');
    if (brandLogo) {
      brandLogo.src =
        theme === 'dark' ? './src/assets/brand/d2-crt-night-bare.svg' : './src/assets/brand/d1-neon-arcade-bare.svg';
    }
  }

  // ---- Toast ----

  function toast(message, type = 'info') {
    const container = $('toastContainer');
    if (!container) return;
    const colors = {
      info: 'bg-slate-800 dark:bg-slate-700',
      success: 'bg-emerald-600',
      error: 'bg-rose-600',
      warn: 'bg-amber-600',
    };
    const el = document.createElement('div');
    el.className = `${colors[type] || colors.info} text-white text-sm px-4 py-2.5 rounded-xl shadow-lg backdrop-blur-md/50 animate-[fadeIn_.15s_ease-out]`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.transition = 'opacity .3s';
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 300);
    }, 3200);
  }

  // ---- Modal ----

  function openModal(modalId) {
    const modal = $(modalId);
    if (!modal) return;
    modal.classList.remove('hidden');
    const focusable = modal.querySelector('input, select, textarea, button');
    focusable?.focus();
  }

  function closeModal(modalId) {
    $(modalId)?.classList.add('hidden');
  }

  // ---- Static UI (built once) ----

  function renderMonthHeader() {
    const row = $('monthHeaderRow');
    if (!row) return;
    row.innerHTML =
      '<th class="px-3 py-2 text-left font-semibold">Section</th>' +
      '<th class="px-3 py-2 text-left font-semibold">No.</th>' +
      '<th class="px-3 py-2 text-left font-semibold min-w-[180px]">ชื่อ-นามสกุล</th>' +
      AppConfig.MONTH_NAMES.map((m) => `<th class="px-2 py-2 text-center font-semibold">${m}</th>`).join('') +
      '<th class="px-3 py-2 text-center font-semibold">SUM</th>' +
      '<th class="px-2 py-2"></th>';
  }

  function renderYearOptions(selectEl, selectedYear) {
    if (!selectEl) return;
    const current = AppConfig.CURRENT_YEAR;
    const years = [current + 1, current, current - 1, current - 2];
    selectEl.innerHTML = years.map((y) => `<option value="${y}" ${y === selectedYear ? 'selected' : ''}>${y}</option>`).join('');
  }

  function renderMonthOptions(selectEl, selectedMonth) {
    if (!selectEl) return;
    selectEl.innerHTML = AppConfig.MONTH_NAMES.map(
      (m, i) => `<option value="${i + 1}" ${i + 1 === selectedMonth ? 'selected' : ''}>${m}</option>`
    ).join('');
  }

  function renderSectionOptions(selectEl, sections, selectedId, includeAll = false) {
    if (!selectEl) return;
    const opts = [];
    if (includeAll) opts.push(`<option value="">ทั้งหมด</option>`);
    sections.forEach((s) => {
      opts.push(`<option value="${s.id}" ${s.id === selectedId ? 'selected' : ''}>${escHtml(s.name)}</option>`);
    });
    selectEl.innerHTML = opts.join('');
  }

  function renderEmployeeOptions(selectEl, employees, selectedId) {
    if (!selectEl) return;
    selectEl.innerHTML = employees
      .slice()
      .sort((a, b) => a.no - b.no)
      .map((e) => `<option value="${e.id}" ${e.id === selectedId ? 'selected' : ''}>${escHtml(fullName(e))}</option>`)
      .join('');
  }

  // ---- Section colors (shared by sidebar, main table, email banner) ----

  function _isDarkMode() {
    return document.documentElement.classList.contains('dark');
  }

  // สีตายตัวต่อแผนกตามลำดับ section.order — ไม่ผูกกับลำดับที่ filter/แสดงผล เพื่อให้
  // แผนกเดิมได้สีเดิมเสมอ (categorical color ต้องผูกกับ entity ไม่ใช่ตำแหน่งที่ render)
  // forceLight: ใช้ตอน render รูปสรุปอีเมล ซึ่งพื้นเป็นสีขาวตายตัวเสมอ ไม่ตามธีมแอป
  function _sectionColorMap(sections, forceLight = false) {
    const isDark = !forceLight && _isDarkMode();
    const palette = isDark ? AppConfig.SECTION_COLOR_PALETTE_DARK : AppConfig.SECTION_COLOR_PALETTE;
    const sorted = sections.slice().sort((a, b) => a.order - b.order);
    return new Map(sorted.map((s, i) => [s.id, palette[i % palette.length]]));
  }

  // ---- Sidebar ----

  function renderSectionsSidebar(sections, activeSectionId) {
    const container = $('sectionListContainer');
    if (!container) return;
    const sectionColorById = _sectionColorMap(sections);
    const allClass = !activeSectionId ? 'bg-white/60 dark:bg-white/10 font-semibold' : 'hover:bg-white/40 dark:hover:bg-white/5';
    let html = `<button data-section-id="" class="section-nav-item w-full text-left px-3 py-2 rounded-lg text-sm ${allClass}">ทั้งหมด</button>`;
    html += sections
      .map((s) => {
        const active = s.id === activeSectionId;
        const cls = active ? 'bg-white/60 dark:bg-white/10 font-semibold' : 'hover:bg-white/40 dark:hover:bg-white/5';
        const color = sectionColorById.get(s.id);
        const dot = `<span style="display:inline-block; width:8px; height:8px; border-radius:999px; background:${color.text}; margin-right:8px; flex-shrink:0;"></span>`;
        return `<button data-section-id="${s.id}" class="section-nav-item w-full text-left px-3 py-2 rounded-lg text-sm ${cls} flex items-center">${dot}${escHtml(s.name)}</button>`;
      })
      .join('');
    container.innerHTML = html;
  }

  // ---- Main table ----

  function _monthCount(taskEntries, employeeId, year, month) {
    const entry = taskEntries.find((t) => t.employeeId === employeeId && t.year === year && t.month === month);
    return entry ? entry.count : null;
  }

  // 0 คือ "บันทึกแล้ว เดือนนี้ไม่มีเลย" ต้องเตือนให้เร่งเขียน STOP ต่างจาก "–" (ยังไม่มีข้อมูล
  // เลย ไม่รู้ว่าเขียนหรือยัง) และต่างจากตัวเลขปกติที่ > 0 — สามสถานะนี้ต้องแยกสีกันชัดเจน
  function _monthCellClass(count) {
    if (count === 0) return 'font-bold text-rose-600 dark:text-rose-400';
    if (count) return 'font-semibold text-slate-800 dark:text-slate-100';
    return 'text-slate-300 dark:text-slate-600';
  }

  function renderTable({ sections, employees, taskEntries, filterYear, filterSectionId }) {
    const tbody = $('taskTableBody');
    if (!tbody) return;

    const sectionNameById = new Map(sections.map((s) => [s.id, s.name]));
    const sectionColorById = _sectionColorMap(sections);
    const neutralBadge = _isDarkMode() ? { bg: '#2c2c2a', text: '#c3c2b7' } : { bg: '#f1f5f9', text: '#64748b' };
    let visible = employees.filter((e) => !filterSectionId || e.sectionId === filterSectionId);
    // เรียงตาม No. ตรงตามลำดับในไฟล์ Excel ต้นฉบับ (ไม่จัดกลุ่มตามชื่อแผนกแล้ว
    // เพราะไฟล์ต้นฉบับไม่ได้เรียงแผนกตามตัวอักษร)
    visible = visible.slice().sort((a, b) => a.no - b.no);

    if (!visible.length) {
      tbody.innerHTML = `<tr><td colspan="17" class="px-3 py-10 text-center text-slate-400">ยังไม่มีข้อมูลพนักงาน — กด "เพิ่มพนักงาน" หรือ "นำเข้าจาก Excel" เพื่อเริ่มต้น</td></tr>`;
      return;
    }

    tbody.innerHTML = visible
      .map((emp) => {
        const monthCells = AppConfig.MONTH_NAMES.map((_, i) => {
          const month = i + 1;
          const count = _monthCount(taskEntries, emp.id, filterYear, month);
          return `<td class="px-1 py-1 text-center">
            <button data-emp-id="${emp.id}" data-month="${month}" class="month-cell-btn w-10 h-8 rounded-lg text-sm hover:bg-sky-100 dark:hover:bg-sky-900/40 ${_monthCellClass(count)}">${count ?? '–'}</button>
          </td>`;
        }).join('');
        const sum = AppConfig.MONTH_NAMES.reduce((acc, _, i) => acc + (_monthCount(taskEntries, emp.id, filterYear, i + 1) || 0), 0);
        const sectionColor = sectionColorById.get(emp.sectionId) || neutralBadge;
        const sectionBadge = `<span style="display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:600; background:${sectionColor.bg}; color:${sectionColor.text};">${escHtml(sectionNameById.get(emp.sectionId) || '-')}</span>`;

        return `<tr class="border-b border-slate-100 dark:border-white/5">
          <td class="px-3 py-2">${sectionBadge}</td>
          <td class="px-3 py-2 text-slate-500">${emp.no}</td>
          <td class="px-3 py-2 font-medium">${escHtml(fullName(emp))}</td>
          ${monthCells}
          <td class="px-3 py-2 text-center font-bold text-sky-700 dark:text-sky-400">${sum}</td>
          <td class="px-2 py-2 text-center">
            <button data-edit-emp-id="${emp.id}" class="edit-emp-btn text-slate-400 hover:text-sky-600" aria-label="แก้ไขพนักงาน ${escHtml(fullName(emp))}">
              <i data-lucide="pencil" class="w-4 h-4"></i>
            </button>
          </td>
        </tr>`;
      })
      .join('');

    if (window.lucide) window.lucide.createIcons();
  }

  // ---- Manage sections modal ----

  function renderSectionsManageList(sections) {
    const container = $('sectionsManageList');
    if (!container) return;
    if (!sections.length) {
      container.innerHTML = `<p class="text-sm text-slate-400 py-2">ยังไม่มีแผนก</p>`;
      return;
    }
    container.innerHTML = sections
      .map(
        (s) => `<div class="flex items-center justify-between px-3 py-2 rounded-lg bg-white/50 dark:bg-white/5">
          <span class="text-sm">${escHtml(s.name)}</span>
          <button data-delete-section-id="${s.id}" class="delete-section-btn text-slate-400 hover:text-rose-600" aria-label="ลบแผนก ${escHtml(s.name)}">
            <i data-lucide="trash-2" class="w-4 h-4"></i>
          </button>
        </div>`
      )
      .join('');
    if (window.lucide) window.lucide.createIcons();
  }

  // ---- Employee form ----

  function fillEmployeeForm(employee) {
    $('employeeId').value = employee?.id || '';
    $('employeeNo').value = employee?.no ?? '';
    $('employeeFirstName').value = employee?.firstName ?? '';
    $('employeeLastName').value = employee?.lastName ?? '';
    $('employeeSection').value = employee?.sectionId ?? '';
    $('employeeModalTitle').textContent = employee ? 'แก้ไขพนักงาน' : 'เพิ่มพนักงานใหม่';
    $('btnDeleteEmployee').classList.toggle('hidden', !employee);
  }

  // ---- Manual entry form ----

  function fillManualEntryForm({ employeeId, year, month, count }) {
    if (employeeId) $('manualEntryEmployee').value = employeeId;
    $('manualEntryYear').value = year;
    if (month) $('manualEntryMonth').value = month;
    $('manualEntryCount').value = count ?? '';
  }

  // ---- OCR import modal ----

  function renderOcrImageQueue(images) {
    const container = $('ocrImageQueue');
    if (!container) return;
    if (!images.length) {
      container.innerHTML = `<p class="text-xs text-slate-400">ยังไม่มีภาพ — วาง (Ctrl+V) หรือลากไฟล์มาวาง หรือกดเลือกไฟล์</p>`;
      return;
    }
    container.innerHTML = images
      .map(
        (img, idx) => `<div class="relative inline-block mr-2 mb-2">
          <img src="data:${img.mimeType};base64,${img.base64}" class="w-20 h-20 object-cover rounded-lg border border-slate-200 dark:border-white/10" alt="ภาพที่ ${idx + 1}" />
          <button data-remove-image-idx="${idx}" class="remove-ocr-image-btn absolute -top-2 -right-2 bg-rose-600 text-white rounded-full w-5 h-5 text-xs leading-5">✕</button>
        </div>`
      )
      .join('');
  }

  function renderOcrReviewList(reviewRows, employees) {
    const container = $('ocrReviewList');
    if (!container) return;
    if (!reviewRows.length) {
      container.innerHTML = `<p class="text-sm text-slate-400 py-2">ไม่พบรายชื่อในภาพ</p>`;
      return;
    }
    const empOptions = (selectedId) =>
      `<option value="">— ไม่บันทึก —</option>` +
      employees
        .slice()
        .sort((a, b) => a.no - b.no)
        .map((e) => `<option value="${e.id}" ${e.id === selectedId ? 'selected' : ''}>${escHtml(fullName(e))}</option>`)
        .join('');

    container.innerHTML = reviewRows
      .map((row, idx) => {
        const matchedBadge = row.matchType
          ? `<span class="text-[11px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">match: ${row.matchType}</span>`
          : `<span class="text-[11px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">ไม่พบ — เลือกเอง</span>`;
        return `<div class="grid grid-cols-[1fr_1fr_70px] gap-2 items-center px-2 py-2 border-b border-slate-100 dark:border-white/5 text-sm">
          <div>
            <div class="font-medium">${escHtml(row.sourceName)}</div>
            ${matchedBadge}
          </div>
          <select data-review-idx="${idx}" class="ocr-review-emp-select w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-slate-800 px-2 py-1 text-sm">
            ${empOptions(row.employeeId)}
          </select>
          <input type="number" min="0" data-review-idx="${idx}" value="${row.count}" class="ocr-review-count-input w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-slate-800 px-2 py-1 text-sm text-center" />
        </div>`;
      })
      .join('');
  }

  function setOcrReviewVisible(visible) {
    $('ocrReviewSection')?.classList.toggle('hidden', !visible);
  }

  // ---- Notes Sync modal (Auto-Sync จาก Lotus Notes) ----
  // Copy โครงจาก renderOcrReviewList/setOcrReviewVisible ด้านบน — ไม่แตะของเดิมเลย
  // เพิ่ม column แสดง section ที่ OCR review ไม่มี (ดู plan: Section เก็บไว้ช่วย manual
  // review เท่านั้น ไม่ใช้เป็น matching tie-breaker)

  function renderNotesSyncReviewList(reviewRows, employees) {
    const container = $('notesSyncReviewList');
    if (!container) return;
    if (!reviewRows.length) {
      container.innerHTML = `<p class="text-sm text-slate-400 py-2">ไม่พบรายชื่อในไฟล์</p>`;
      return;
    }
    const empOptions = (selectedId) =>
      `<option value="">— ไม่บันทึก —</option>` +
      employees
        .slice()
        .sort((a, b) => a.no - b.no)
        .map((e) => `<option value="${e.id}" ${e.id === selectedId ? 'selected' : ''}>${escHtml(fullName(e))}</option>`)
        .join('');

    container.innerHTML = reviewRows
      .map((row, idx) => {
        const matchedBadge = row.isZeroFill
          ? `<span class="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300">ไม่มี STOP เดือนนี้ — เติม 0 ให้</span>`
          : row.matchType
            ? `<span class="text-[11px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">match: ${row.matchType}</span>`
            : `<span class="text-[11px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">ไม่พบ — เลือกเอง</span>`;
        return `<div class="grid grid-cols-[1fr_1fr_70px] gap-2 items-center px-2 py-2 border-b border-slate-100 dark:border-white/5 text-sm">
          <div>
            <div class="font-medium">${escHtml(row.sourceName)}</div>
            <div class="text-[11px] text-slate-400">${escHtml(row.section || '-')}</div>
            ${matchedBadge}
          </div>
          <select data-review-idx="${idx}" class="notes-sync-review-emp-select w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-slate-800 px-2 py-1 text-sm">
            ${empOptions(row.employeeId)}
          </select>
          <input type="number" min="0" data-review-idx="${idx}" value="${row.count}" class="notes-sync-review-count-input w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-slate-800 px-2 py-1 text-sm text-center" />
        </div>`;
      })
      .join('');
  }

  function setNotesSyncReviewVisible(visible) {
    $('notesSyncReviewSection')?.classList.toggle('hidden', !visible);
  }

  // badge เล็กๆ ต่อท้ายปุ่มในทูลบาร์ — สะท้อนผลลัพธ์ sync ล่าสุด (silent หรือ manual ก็ตาม)
  function setNotesSyncStatus(state) {
    const el = $('notesSyncStatusBadge');
    if (!el) return;
    const labels = {
      'no-handle': null,
      unsupported: null,
      unchanged: { text: '✓ ซิงก์แล้ว', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' },
      synced: { text: '✓ ซิงก์ล่าสุด', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' },
      'permission-needed': { text: '! ต้องอนุญาตอีกครั้ง', cls: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' },
      denied: { text: '! ไม่ได้รับอนุญาต', cls: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' },
      error: { text: '✕ ซิงก์ไม่สำเร็จ', cls: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300' },
    };
    const info = labels[state];
    if (!info) {
      el.classList.add('hidden');
      el.textContent = '';
      return;
    }
    el.textContent = info.text;
    el.className = `text-[10px] px-1.5 py-0.5 rounded-full ${info.cls}`;
  }

  // เนื้อหาในโมดัล: ชื่อไฟล์/เดือนล่าสุด/ปุ่มตามสถานะ — ปุ่มมี data-notes-sync-action
  // ให้ AppCore bind ผ่าน event delegation (เพราะ re-render ทุกครั้งที่สถานะเปลี่ยน)
  function renderNotesSyncStatusPanel(status) {
    const container = $('notesSyncStatusPanel');
    if (!container) return;

    if (!status.supported) {
      container.innerHTML = `<p class="text-sm text-amber-600 dark:text-amber-400">เบราว์เซอร์นี้ไม่รองรับ Auto-Sync (ต้องใช้ Chrome หรือ Edge) — ใช้ "นำเข้าจากภาพ (AI)" แทนได้</p>`;
      return;
    }

    if (!status.hasHandle) {
      container.innerHTML = `
        <p class="text-xs text-slate-500 mb-3">ยังไม่ได้เชื่อมไฟล์ CSV จาก Lotus Notes — เลือกไฟล์ที่ export ไว้ (เช่น stop_export.csv) เพื่อเริ่ม Auto-Sync</p>
        <button data-notes-sync-action="setup" class="w-full px-4 py-2 rounded-lg bg-sky-600 text-white text-sm hover:bg-sky-700">เชื่อมไฟล์ CSV</button>`;
      return;
    }

    const periodLabel = status.lastSyncedPeriod
      ? `${AppConfig.MONTH_NAMES_FULL[status.lastSyncedPeriod.month - 1]} ${status.lastSyncedPeriod.year}`
      : 'ยังไม่เคยซิงก์';
    const permissionNote =
      status.permissionState !== 'granted'
        ? `<p class="text-xs text-amber-600 dark:text-amber-400 mb-2">ต้องกด "ซิงก์เดี๋ยวนี้" เพื่ออนุญาตอ่านไฟล์อีกครั้ง (เบราว์เซอร์รีเซ็ตสิทธิ์เมื่อเปิดใหม่)</p>`
        : '';

    container.innerHTML = `
      <p class="text-xs text-slate-500 mb-1">ไฟล์: <span class="font-medium">${escHtml(status.fileName || '-')}</span></p>
      <p class="text-xs text-slate-500 mb-3">ซิงก์ล่าสุด: <span class="font-medium">${escHtml(periodLabel)}</span></p>
      ${permissionNote}
      <div class="flex gap-2">
        <button data-notes-sync-action="now" class="flex-1 px-4 py-2 rounded-lg bg-sky-600 text-white text-sm hover:bg-sky-700">ซิงก์เดี๋ยวนี้</button>
        <button data-notes-sync-action="reset" class="px-4 py-2 rounded-lg bg-white dark:bg-white/10 border border-slate-200 dark:border-white/10 text-sm text-rose-600 hover:bg-slate-50 dark:hover:bg-white/20">ยกเลิก</button>
      </div>`;
  }

  // ---- Email banner (image export for pasting into email) ----

  function _latestMonthWithData(taskEntries, year) {
    // นับเฉพาะเดือนที่มีจำนวนงานจริง (count > 0) — แถวที่ count เป็น 0 (เช่น กรอกฟอร์ม
    // แล้วเผลอไม่ใส่เลข) ไม่ควรถูกตีความว่า "เดือนนี้มีคนเขียนรายงานแล้ว"
    const months = taskEntries.filter((t) => t.year === year && t.count > 0).map((t) => t.month);
    return months.length ? Math.max(...months) : null;
  }

  function renderEmailBanner(container, { sections, employees, taskEntries, year }) {
    if (!container) return;

    const sectionNameById = new Map(sections.map((s) => [s.id, s.name]));
    // forceLight: banner เป็นพื้นขาวตายตัวเสมอ ไม่ตามธีม dark/light ของแอป
    const sectionColorById = _sectionColorMap(sections, true);
    const neutralBadge = { bg: '#f1f5f9', text: '#64748b' };

    const latestMonth = _latestMonthWithData(taskEntries, year);
    const reportLabel = latestMonth ? `${AppConfig.MONTH_NAMES_FULL[latestMonth - 1]} ${year}` : String(year);

    const sortedEmployees = employees.slice().sort((a, b) => a.no - b.no);
    const monthHeaderCells = AppConfig.MONTH_NAMES.map(
      (m) => `<th style="padding:8px; border:1px solid #1c5cab; color:#ffffff;">${m}</th>`
    ).join('');

    const rows = sortedEmployees
      .map((emp, idx) => {
        const rowBg = idx % 2 === 0 ? '#ffffff' : '#f9f9f7';
        const monthCells = AppConfig.MONTH_NAMES.map((_, i) => {
          const count = _monthCount(taskEntries, emp.id, year, i + 1);
          // เตือนให้เร่งเขียน STOP เหมือนตารางหลักในหน้าเว็บ (ดู _monthCellClass ด้านบน)
          const zeroStyle = count === 0 ? 'color:#e11d48; font-weight:700;' : '';
          return `<td style="padding:6px 8px; border:1px solid #e2e8f0; text-align:center; background:${rowBg}; ${zeroStyle}">${count ?? '–'}</td>`;
        }).join('');
        const sum = AppConfig.MONTH_NAMES.reduce((acc, _, i) => acc + (_monthCount(taskEntries, emp.id, year, i + 1) || 0), 0);
        const sectionColor = sectionColorById.get(emp.sectionId) || neutralBadge;
        const sectionBadge = `<span style="font-weight:600; color:${sectionColor.text};">${escHtml(sectionNameById.get(emp.sectionId) || '-')}</span>`;
        return `<tr>
          <td style="padding:6px 8px; border:1px solid #e2e8f0; background:${rowBg};">${sectionBadge}</td>
          <td style="padding:6px 8px; border:1px solid #e2e8f0; color:#64748b; background:${rowBg};">${emp.no}</td>
          <td style="padding:6px 8px; border:1px solid #e2e8f0; font-weight:600; background:${rowBg};">${escHtml(fullName(emp))}</td>
          ${monthCells}
          <td style="padding:6px 8px; border:1px solid #e2e8f0; text-align:center; background:${rowBg};">
            <span style="font-weight:700; color:#1c5cab;">${sum}</span>
          </td>
        </tr>`;
      })
      .join('');

    container.innerHTML = `
      <div style="background:#ffffff; width:1180px; font-family:'Noto Sans Thai', Arial, sans-serif; color:#1e293b;">
        <div style="display:flex; align-items:center; justify-content:space-between; padding:20px 24px; background:#e5effa;">
          <img src="./src/assets/brand/gcm-pta-logo.png" style="height:48px; width:auto;" alt="GCM PTA" />
          <div style="text-align:center; flex:1;">
            <div style="font-size:24px; font-weight:700; color:#184f95;">STOP Observation Summary</div>
            <div style="font-size:14px; color:#52514e; margin-top:4px;">แผนก: ${escHtml(AppConfig.REPORT_DEPARTMENT_LABEL)}</div>
            <div style="font-size:14px; color:#52514e;">รายงานประจำเดือน ${escHtml(reportLabel)}</div>
          </div>
          <img src="./src/assets/brand/lotus-stop-icon.png" style="height:56px; width:auto; border-radius:6px;" alt="Lotus Notes STOP Observation" />
        </div>
        <div style="display:flex; height:6px;">
          <div style="flex:0.365; background:#F4614B;"></div>
          <div style="flex:0.25; background:#ffffff;"></div>
          <div style="flex:0.385; background:#3D4EA3;"></div>
        </div>
        <div style="padding:20px 24px;">
          <table style="width:100%; border-collapse:collapse; font-size:13px;">
            <thead>
              <tr style="background:#2a78d6;">
                <th style="padding:8px; border:1px solid #1c5cab; color:#ffffff;">Section</th>
                <th style="padding:8px; border:1px solid #1c5cab; color:#ffffff;">No.</th>
                <th style="padding:8px; border:1px solid #1c5cab; color:#ffffff;">ชื่อ-นามสกุล</th>
                ${monthHeaderCells}
                <th style="padding:8px; border:1px solid #1c5cab; color:#ffffff;">SUM</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
          <div style="text-align:center; margin-top:16px; font-size:12px; color:#94a3b8;">
            สร้างเมื่อ ${escHtml(new Date().toLocaleString('th-TH'))} · A-Class WebCraft · by Supasit.A
          </div>
        </div>
      </div>`;
  }

  let html2canvasPromise = null;
  function _loadHtml2Canvas() {
    if (window.html2canvas) return Promise.resolve();
    if (html2canvasPromise) return html2canvasPromise;
    html2canvasPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = AppConfig.HTML2CANVAS_CDN;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('โหลดตัวสร้างรูปภาพ (html2canvas) ไม่สำเร็จ ตรวจการเชื่อมต่ออินเทอร์เน็ต'));
      document.head.appendChild(script);
    });
    return html2canvasPromise;
  }

  async function captureEmailBannerImage(container) {
    await _loadHtml2Canvas();
    const canvas = await window.html2canvas(container.firstElementChild, { backgroundColor: '#ffffff', scale: 3 });
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('สร้างรูปภาพไม่สำเร็จ'))), 'image/png');
    });
  }

  // ---- Settings modal ----

  function setGeminiKeyStatus(hasKey) {
    const el = $('geminiKeyStatus');
    if (!el) return;
    el.textContent = hasKey ? '✅ ตั้งค่า API key แล้ว' : 'ยังไม่ได้ตั้งค่า API key';
    el.className = hasKey ? 'text-sm text-emerald-600' : 'text-sm text-slate-400';
  }

  return {
    applyTheme,
    toast,
    openModal,
    closeModal,
    renderMonthHeader,
    renderYearOptions,
    renderMonthOptions,
    renderSectionOptions,
    renderEmployeeOptions,
    renderSectionsSidebar,
    renderTable,
    renderSectionsManageList,
    fillEmployeeForm,
    fillManualEntryForm,
    renderOcrImageQueue,
    renderOcrReviewList,
    setOcrReviewVisible,
    renderNotesSyncReviewList,
    setNotesSyncReviewVisible,
    setNotesSyncStatus,
    renderNotesSyncStatusPanel,
    setGeminiKeyStatus,
    renderEmailBanner,
    captureEmailBannerImage,
  };
})();
