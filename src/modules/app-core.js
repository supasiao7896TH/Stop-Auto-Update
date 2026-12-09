import { AppConfig } from './app-config.js';
import { DebugModule } from './debug.js';
import { StateStore } from './state-store.js';
import { StorageEngine } from './storage-engine.js';
import { GeminiAiBridge } from './gemini-ai-bridge.js';
import { FsSync } from './fs-sync.js';
import { NotesBridge } from './notes-bridge.js';
import { UiRenderer } from './ui-renderer.js';
import { uid, fullName } from './utils.js';

export const AppCore = (() => {
  'use strict';

  const { STORES } = AppConfig;

  // Transient UI-only state for the OCR import modal (not persisted).
  let ocrImages = [];
  let ocrReviewRows = [];
  let pendingExcelFile = null;

  // Transient UI-only state for the Notes Sync modal (not persisted) — เหมือน
  // ocrReviewRows ด้านบนทุกประการ แค่แยกตัวแปรกันคนละ flow (OCR vs Lotus Notes CSV)
  let notesSyncReviewRows = [];
  let notesSyncPeriod = null;

  // ================= Init =================

  async function init() {
    try {
      _initTheme();
      await _seedDefaultDataIfEmpty();
      await _loadAllData();
      UiRenderer.renderMonthHeader();
      _renderAllViews();
      _bindEvents();
      const hasKey = await GeminiAiBridge.hasApiKey();
      UiRenderer.setGeminiKeyStatus(hasKey);
      await _trySilentNotesSync();
    } catch (err) {
      DebugModule.log('error', 'AppCore.init', err);
      UiRenderer.toast('เริ่มต้นแอปไม่สำเร็จ ลองรีเฟรชหน้าใหม่', 'error');
    }
  }

  const SEED_VERSION = '2026-11';
  const SEED_VERSION_SETTING_KEY = 'seedBackfillVersion';

  async function _seedDefaultDataIfEmpty() {
    const [existingEmployees, seedVerSetting] = await Promise.all([
      StorageEngine.getAll(STORES.EMPLOYEES),
      StorageEngine.getSetting(SEED_VERSION_SETTING_KEY),
    ]);
    if (existingEmployees.length > 0 && seedVerSetting?.value === SEED_VERSION) return;

    try {
      const res = await fetch('./src/assets/seed-data.json');
      if (!res.ok) return;
      const data = await res.json();

      if (existingEmployees.length === 0) {
        await Promise.all([
          StorageEngine.bulkPut(STORES.SECTIONS, data.sections),
          StorageEngine.bulkPut(STORES.EMPLOYEES, data.employees),
          StorageEngine.bulkPut(STORES.TASK_ENTRIES, data.taskEntries),
        ]);
        await StorageEngine.setSetting(SEED_VERSION_SETTING_KEY, SEED_VERSION);
        return;
      }

      // เติมข้อมูลเดือนใหม่จาก seed-data.json เฉพาะ (employeeId, year, month) ที่ยังไม่มีใน
      // IndexedDB ของเครื่องที่เปิดใช้งานมาก่อนแล้ว — ห้ามเขียนทับรายการที่มีอยู่แล้ว และต้อง
      // ตัด `id` ของ seed ออกเพื่อให้ autoIncrement ของ IndexedDB สร้าง id ใหม่ไม่ชนของเดิม
      const existingEntries = await StorageEngine.getAll(STORES.TASK_ENTRIES);
      const existingEmpIds = new Set(existingEmployees.map((e) => e.id));
      const existingKeys = new Set(existingEntries.map((t) => `${t.employeeId}::${t.year}::${t.month}`));
      const missingEntries = (data.taskEntries || [])
        .filter((t) => existingEmpIds.has(t.employeeId) && !existingKeys.has(`${t.employeeId}::${t.year}::${t.month}`))
        .map(({ id: _seedId, ...entry }) => entry);

      if (missingEntries.length > 0) {
        await StorageEngine.bulkPut(STORES.TASK_ENTRIES, missingEntries);
      }
      await StorageEngine.setSetting(SEED_VERSION_SETTING_KEY, SEED_VERSION);
    } catch (err) {
      DebugModule.log('error', 'AppCore.seedDefaultDataIfEmpty', err);
    }
  }

  async function _loadAllData() {
    const [sections, employees, taskEntries] = await Promise.all([
      StorageEngine.getAll(STORES.SECTIONS),
      StorageEngine.getAll(STORES.EMPLOYEES),
      StorageEngine.getAll(STORES.TASK_ENTRIES),
    ]);
    StateStore.set('sections', sections);
    StateStore.set('employees', employees);
    StateStore.set('taskEntries', taskEntries);
  }

  function _renderAllViews() {
    const s = _snapshot();
    UiRenderer.renderSectionsSidebar(s.sections, s.filterSectionId);
    UiRenderer.renderYearOptions(document.getElementById('filterYearSelect'), s.filterYear);
    UiRenderer.renderTable(s);
  }

  function _snapshot() {
    return {
      sections: StateStore.get('sections'),
      employees: StateStore.get('employees'),
      taskEntries: StateStore.get('taskEntries'),
      filterYear: StateStore.get('filterYear'),
      filterSectionId: StateStore.get('filterSectionId'),
    };
  }

  // ================= Theme =================

  function _initTheme() {
    const saved = localStorage.getItem(AppConfig.THEME_STORAGE_KEY);
    const theme = saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    UiRenderer.applyTheme(theme);
  }

  function _toggleTheme() {
    const isDark = document.documentElement.classList.contains('dark');
    const next = isDark ? 'light' : 'dark';
    localStorage.setItem(AppConfig.THEME_STORAGE_KEY, next);
    UiRenderer.applyTheme(next);
  }

  // ================= Task entry upsert (shared by manual/OCR/Excel) =================

  async function _upsertTaskEntry(employeeId, year, month, count) {
    const list = StateStore.get('taskEntries');
    const idx = list.findIndex((t) => t.employeeId === employeeId && t.year === year && t.month === month);
    const draft = idx >= 0 ? { ...list[idx], count } : { employeeId, year, month, count };
    const next = list.slice();
    if (idx >= 0) next[idx] = draft;
    else next.push(draft);

    await StateStore.optimisticUpdate('taskEntries', next, () => StorageEngine.put(STORES.TASK_ENTRIES, draft));
  }

  // ================= Employee CRUD =================

  async function _handleEmployeeFormSubmit(e) {
    e.preventDefault();
    const id = document.getElementById('employeeId').value || uid();
    const firstName = document.getElementById('employeeFirstName').value.trim();
    const lastName = document.getElementById('employeeLastName').value.trim();
    const sectionId = document.getElementById('employeeSection').value || null;
    const no = Number(document.getElementById('employeeNo').value) || StateStore.get('employees').length + 1;

    if (!firstName) {
      UiRenderer.toast('กรุณากรอกชื่อพนักงาน', 'warn');
      return;
    }

    const employee = { id, no, firstName, lastName, sectionId };
    const list = StateStore.get('employees');
    const idx = list.findIndex((e2) => e2.id === id);
    const next = list.slice();
    if (idx >= 0) next[idx] = employee;
    else next.push(employee);

    try {
      await StateStore.optimisticUpdate('employees', next, () => StorageEngine.put(STORES.EMPLOYEES, employee));
      UiRenderer.closeModal('modalEmployee');
      _renderAllViews();
      UiRenderer.toast('บันทึกข้อมูลพนักงานแล้ว', 'success');
    } catch (err) {
      DebugModule.log('error', 'AppCore.handleEmployeeFormSubmit', err);
      UiRenderer.toast('บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง', 'error');
    }
  }

  async function _handleDeleteEmployee() {
    const id = document.getElementById('employeeId').value;
    if (!id) return;
    if (!confirm('ลบพนักงานคนนี้และประวัติจำนวนงานทั้งหมดของเขา?')) return;

    const employees = StateStore.get('employees').filter((e) => e.id !== id);
    const taskEntries = StateStore.get('taskEntries').filter((t) => t.employeeId !== id);
    const removedEntries = StateStore.get('taskEntries').filter((t) => t.employeeId === id);

    try {
      await StateStore.optimisticUpdate('employees', employees, () => StorageEngine.remove(STORES.EMPLOYEES, id));
      await StateStore.optimisticUpdate('taskEntries', taskEntries, async () => {
        for (const entry of removedEntries) await StorageEngine.remove(STORES.TASK_ENTRIES, entry.id);
      });
      UiRenderer.closeModal('modalEmployee');
      _renderAllViews();
      UiRenderer.toast('ลบพนักงานแล้ว', 'success');
    } catch (err) {
      DebugModule.log('error', 'AppCore.handleDeleteEmployee', err);
      UiRenderer.toast('ลบไม่สำเร็จ ลองใหม่อีกครั้ง', 'error');
    }
  }

  function _openEmployeeModal(employee) {
    UiRenderer.renderSectionOptions(document.getElementById('employeeSection'), StateStore.get('sections'), employee?.sectionId ?? null);
    UiRenderer.fillEmployeeForm(employee);
    UiRenderer.openModal('modalEmployee');
  }

  // ================= Sections CRUD =================

  async function _handleAddSection(e) {
    e.preventDefault();
    const input = document.getElementById('newSectionName');
    const name = input.value.trim();
    if (!name) return;
    const section = { id: uid(), name, order: StateStore.get('sections').length };
    const next = [...StateStore.get('sections'), section];

    try {
      await StateStore.optimisticUpdate('sections', next, () => StorageEngine.put(STORES.SECTIONS, section));
      input.value = '';
      UiRenderer.renderSectionsManageList(StateStore.get('sections'));
      _renderAllViews();
    } catch (err) {
      DebugModule.log('error', 'AppCore.handleAddSection', err);
      UiRenderer.toast('เพิ่มแผนกไม่สำเร็จ', 'error');
    }
  }

  async function _handleDeleteSection(sectionId) {
    if (!confirm('ลบแผนกนี้? พนักงานในแผนกจะไม่ถูกลบ แต่จะไม่มีแผนกกำกับ')) return;
    const next = StateStore.get('sections').filter((s) => s.id !== sectionId);
    try {
      await StateStore.optimisticUpdate('sections', next, () => StorageEngine.remove(STORES.SECTIONS, sectionId));
      UiRenderer.renderSectionsManageList(StateStore.get('sections'));
      _renderAllViews();
    } catch (err) {
      DebugModule.log('error', 'AppCore.handleDeleteSection', err);
      UiRenderer.toast('ลบแผนกไม่สำเร็จ', 'error');
    }
  }

  // ================= Manual entry =================

  function _openManualEntryModal({ employeeId, year, month, count } = {}) {
    const employees = StateStore.get('employees');
    UiRenderer.renderEmployeeOptions(document.getElementById('manualEntryEmployee'), employees, employeeId);
    UiRenderer.renderMonthOptions(document.getElementById('manualEntryMonth'), month || new Date().getMonth() + 1);
    UiRenderer.fillManualEntryForm({
      employeeId,
      year: year || StateStore.get('filterYear'),
      month,
      count,
    });
    UiRenderer.openModal('modalManualEntry');
  }

  async function _handleManualEntrySubmit(e) {
    e.preventDefault();
    const employeeId = document.getElementById('manualEntryEmployee').value;
    const year = Number(document.getElementById('manualEntryYear').value);
    const month = Number(document.getElementById('manualEntryMonth').value);
    const count = Number(document.getElementById('manualEntryCount').value);

    if (!employeeId || !year || !month || Number.isNaN(count) || count < 0) {
      UiRenderer.toast('กรอกข้อมูลให้ครบและถูกต้อง', 'warn');
      return;
    }

    try {
      await _upsertTaskEntry(employeeId, year, month, count);
      UiRenderer.closeModal('modalManualEntry');
      _renderAllViews();
      UiRenderer.toast('บันทึกจำนวนงานแล้ว', 'success');
    } catch (err) {
      DebugModule.log('error', 'AppCore.handleManualEntrySubmit', err);
      UiRenderer.toast('บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง', 'error');
    }
  }

  // ================= Excel (.xls) seed import =================

  function _guessYearFromFilename(filename) {
    const m = filename.match(/(20\d{2})/);
    return m ? Number(m[1]) : StateStore.get('filterYear');
  }

  function _handleExcelFileSelected(e) {
    const file = e.target.files[0];
    if (!file) return;
    pendingExcelFile = file;
    document.getElementById('excelImportFileInfo').textContent = file.name;
    document.getElementById('excelImportYear').value = _guessYearFromFilename(file.name);
    UiRenderer.openModal('modalExcelImport');
  }

  async function _handleExcelImportConfirm(e) {
    e.preventDefault();
    if (!pendingExcelFile) return;
    const year = Number(document.getElementById('excelImportYear').value) || StateStore.get('filterYear');
    const btn = document.getElementById('btnExcelImportConfirm');
    btn.disabled = true;
    btn.textContent = 'กำลังนำเข้า...';

    try {
      const parsed = await StorageEngine.parseXlsFile(pendingExcelFile, year);
      await _mergeParsedExcelData(parsed);
      UiRenderer.closeModal('modalExcelImport');
      _renderAllViews();
      UiRenderer.toast(
        `นำเข้าแล้ว: ${parsed.sectionNames.length} แผนก, ${parsed.employees.length} พนักงาน, ${parsed.taskEntries.length} รายการ`,
        'success'
      );
    } catch (err) {
      DebugModule.log('error', 'AppCore.handleExcelImportConfirm', err);
      UiRenderer.toast(err.message || 'นำเข้าไฟล์ Excel ไม่สำเร็จ', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'นำเข้าข้อมูล';
      pendingExcelFile = null;
      document.getElementById('btnImportExcelFile').value = '';
    }
  }

  async function _mergeParsedExcelData(parsed) {
    const existingSections = StateStore.get('sections');
    const nameToId = new Map(existingSections.map((s) => [s.name, s.id]));
    const newSections = [];
    parsed.sectionNames.forEach((name) => {
      if (!nameToId.has(name)) {
        const section = { id: uid(), name, order: nameToId.size };
        nameToId.set(name, section.id);
        newSections.push(section);
      }
    });

    const newEmployees = parsed.employees.map((e) => ({
      id: e.id,
      no: e.no,
      firstName: e.firstName,
      lastName: e.lastName,
      sectionId: e.sectionName ? nameToId.get(e.sectionName) ?? null : null,
    }));
    const newTaskEntries = parsed.taskEntries.map((t) => ({ ...t }));

    if (newSections.length) {
      await StateStore.optimisticUpdate('sections', [...existingSections, ...newSections], () =>
        StorageEngine.bulkPut(STORES.SECTIONS, newSections)
      );
    }
    await StateStore.optimisticUpdate('employees', [...StateStore.get('employees'), ...newEmployees], () =>
      StorageEngine.bulkPut(STORES.EMPLOYEES, newEmployees)
    );
    await StateStore.optimisticUpdate('taskEntries', [...StateStore.get('taskEntries'), ...newTaskEntries], () =>
      StorageEngine.bulkPut(STORES.TASK_ENTRIES, newTaskEntries)
    );
  }

  // ================= OCR import (multi-image → tally → review → save) =================

  function _openOcrModal() {
    ocrImages = [];
    ocrReviewRows = [];
    UiRenderer.renderMonthOptions(document.getElementById('ocrMonth'), new Date().getMonth() + 1);
    document.getElementById('ocrYear').value = StateStore.get('filterYear');
    UiRenderer.renderOcrImageQueue(ocrImages);
    UiRenderer.setOcrReviewVisible(false);
    UiRenderer.openModal('modalOcrImport');
  }

  function _fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  async function _addOcrImageFiles(files) {
    for (const file of files) {
      if (!file.type.startsWith('image/')) continue;
      const base64 = await _fileToBase64(file);
      ocrImages.push({ base64, mimeType: file.type });
    }
    UiRenderer.renderOcrImageQueue(ocrImages);
  }

  function _handleOcrPaste(e) {
    const items = [...(e.clipboardData?.items || [])].filter((it) => it.type.startsWith('image/'));
    if (!items.length) return;
    e.preventDefault();
    _addOcrImageFiles(items.map((it) => it.getAsFile()));
  }

  function _handleOcrDrop(e) {
    e.preventDefault();
    if (e.dataTransfer?.files?.length) _addOcrImageFiles([...e.dataTransfer.files]);
  }

  function _removeOcrImage(idx) {
    ocrImages.splice(idx, 1);
    UiRenderer.renderOcrImageQueue(ocrImages);
  }

  async function _handleOcrAnalyze() {
    if (!ocrImages.length) {
      UiRenderer.toast('กรุณาเพิ่มภาพอย่างน้อย 1 ภาพก่อน', 'warn');
      return;
    }
    const apiKey = await GeminiAiBridge.getDecryptedApiKey();
    if (!apiKey) {
      UiRenderer.toast('กรุณาตั้งค่า Gemini API key ที่ปุ่ม ⚙ ก่อน', 'warn');
      return;
    }

    const btn = document.getElementById('btnOcrAnalyze');
    btn.disabled = true;
    btn.textContent = 'กำลังวิเคราะห์ภาพ...';

    try {
      const employees = StateStore.get('employees');
      const rawRows = await GeminiAiBridge.extractObservationRows(apiKey, ocrImages, employees);
      const tallied = GeminiAiBridge.tallyObservations(rawRows);

      ocrReviewRows = tallied.map((row) => {
        const match = GeminiAiBridge.matchEmployeeByName(row.name, employees);
        return {
          sourceName: row.name,
          count: row.count,
          employeeId: match?.employee.id ?? null,
          matchType: match?.matchType ?? null,
        };
      });

      UiRenderer.renderOcrReviewList(ocrReviewRows, employees);
      UiRenderer.setOcrReviewVisible(true);
    } catch (err) {
      DebugModule.log('error', 'AppCore.handleOcrAnalyze', err);
      UiRenderer.toast(err.message || 'วิเคราะห์ภาพไม่สำเร็จ', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = '🔍 วิเคราะห์ทุกภาพ';
    }
  }

  function _handleOcrReviewChange(e) {
    const idx = e.target.dataset.reviewIdx;
    if (idx === undefined) return;
    if (e.target.classList.contains('ocr-review-emp-select')) {
      ocrReviewRows[idx].employeeId = e.target.value || null;
    } else if (e.target.classList.contains('ocr-review-count-input')) {
      ocrReviewRows[idx].count = Number(e.target.value) || 0;
    }
  }

  async function _handleOcrSaveAll() {
    const year = Number(document.getElementById('ocrYear').value);
    const month = Number(document.getElementById('ocrMonth').value);
    const rowsToSave = ocrReviewRows.filter((r) => r.employeeId && r.count > 0);

    if (!rowsToSave.length) {
      UiRenderer.toast('ไม่มีรายการที่จับคู่พนักงานไว้ ให้เลือกพนักงานในรายการก่อน', 'warn');
      return;
    }

    try {
      for (const row of rowsToSave) {
        await _upsertTaskEntry(row.employeeId, year, month, row.count);
      }
      UiRenderer.closeModal('modalOcrImport');
      _renderAllViews();
      UiRenderer.toast(`บันทึกแล้ว ${rowsToSave.length} รายการ`, 'success');
    } catch (err) {
      DebugModule.log('error', 'AppCore.handleOcrSaveAll', err);
      UiRenderer.toast('บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง', 'error');
    }
  }

  // ================= Notes Sync (Auto-Sync จาก Lotus Notes CSV) =================

  // Core logic ใช้ร่วมกันทั้ง silent sync (ตอนเปิดแอป) และ manual sync (กดปุ่มในโมดัล)
  // ต้อง return { year, month } เมื่อสำเร็จ (แม้จะยังไม่ auto-save ก็ตาม เพราะไฟล์อ่าน/parse
  // ผ่านแล้วจริง) — FsSync ใช้ค่านี้บันทึกลง 'stopNotesLastSynced' ถ้า throw ออกไปแทน
  // FsSync จะไม่ mark ว่า sync สำเร็จ (ป้องกันไฟล์พังแล้วเงียบไปตลอดว่า "unchanged")
  async function _onNotesSyncRows(text) {
    const { rows, warnings } = NotesBridge.parseStopCsv(text);
    warnings.forEach((w) => DebugModule.log('warn', 'AppCore.onNotesSyncRows.parseWarning', w));

    const period = NotesBridge.getPeriodFromRows(rows);
    if (!period) {
      UiRenderer.toast('อ่านช่วงเดือน/ปีจากไฟล์ไม่ได้', 'error');
      throw new Error('NotesBridge.getPeriodFromRows คืนค่า null — ไฟล์ CSV ไม่มีแถวที่ใช้ได้เลย');
    }

    const employees = StateStore.get('employees');
    notesSyncPeriod = period;
    notesSyncReviewRows = rows.map((r) => {
      const match = GeminiAiBridge.matchEmployeeByName(r.observer, employees);
      return {
        sourceName: r.observer,
        count: r.count,
        employeeId: match?.employee.id ?? null,
        matchType: match?.matchType ?? null,
        section: r.section,
      };
    });

    // คนในทีมที่ไม่มี STOP เลยในเดือนนี้จะไม่มีแถวใน CSV เลย (สคริปต์ PowerShell tally
    // เฉพาะคนที่มี ≥1 แถว) — เติม count=0 ให้ชัดเจนแทนปล่อยว่าง/ไม่แตะ เพื่อให้ตารางแยกออก
    // ระหว่าง "sync แล้ว เดือนนี้ไม่มีเลย" กับ "ยังไม่เคย sync" ได้ (ยืนยันกับพี่ A แล้ว 2569-09-04)
    // employeeId รู้แน่นอนอยู่แล้ว (มาจาก StateStore ตรงๆ ไม่ผ่าน fuzzy match) เลยไม่กระทบ
    // allMatched ด้านล่าง — silent auto-sync ยังทำงานได้ปกติแม้มีคน zero-fill ปนอยู่
    const matchedEmployeeIds = new Set(notesSyncReviewRows.map((r) => r.employeeId).filter(Boolean));
    const zeroFillRows = employees
      .filter((emp) => !matchedEmployeeIds.has(emp.id))
      .map((emp) => ({
        sourceName: fullName(emp),
        count: 0,
        employeeId: emp.id,
        matchType: null,
        isZeroFill: true,
        section: null,
      }));
    notesSyncReviewRows = notesSyncReviewRows.concat(zeroFillRows);

    const allMatched = notesSyncReviewRows.every((r) => r.employeeId);
    if (allMatched) {
      for (const row of notesSyncReviewRows) {
        await _upsertTaskEntry(row.employeeId, period.year, period.month, row.count);
      }
      UiRenderer.closeModal('modalNotesSync'); // เผื่อเปิดโมดัลค้างอยู่ตอนกด "ซิงก์เดี๋ยวนี้" มือ
      _renderAllViews();
      UiRenderer.toast(`ซิงก์อัตโนมัติจาก Lotus Notes แล้ว ${notesSyncReviewRows.length} รายการ`, 'success');
    } else {
      UiRenderer.renderNotesSyncReviewList(notesSyncReviewRows, employees);
      UiRenderer.setNotesSyncReviewVisible(true);
      UiRenderer.openModal('modalNotesSync');
      UiRenderer.toast('พบรายชื่อที่จับคู่ไม่ได้ กรุณาตรวจสอบก่อนบันทึก', 'warn');
    }

    return period;
  }

  async function _trySilentNotesSync() {
    try {
      const result = await FsSync.trySilentSync(_onNotesSyncRows);
      UiRenderer.setNotesSyncStatus(result);
    } catch (err) {
      DebugModule.log('error', 'AppCore.trySilentNotesSync', err);
    }
  }

  async function _openNotesSyncModal() {
    UiRenderer.setNotesSyncReviewVisible(false);
    const status = await FsSync.getSyncStatus();
    UiRenderer.renderNotesSyncStatusPanel(status);
    UiRenderer.openModal('modalNotesSync');
  }

  async function _handleNotesSyncSetupClick() {
    const ok = await FsSync.setupAutoSync();
    if (!ok) return; // ผู้ใช้กดยกเลิก file picker หรือ setup ไม่สำเร็จ (log ไว้ใน FsSync แล้ว)
    await _handleNotesSyncNowClick(); // มี user gesture ต่อเนื่องจาก setup -> ซิงก์ทันที
  }

  async function _handleNotesSyncNowClick() {
    const result = await FsSync.resumeSync(_onNotesSyncRows);
    UiRenderer.setNotesSyncStatus(result);
    const status = await FsSync.getSyncStatus();
    UiRenderer.renderNotesSyncStatusPanel(status);

    if (result === 'denied') {
      UiRenderer.toast('ไม่ได้รับอนุญาตให้อ่านไฟล์ ลอง "เชื่อมไฟล์" ใหม่อีกครั้ง', 'warn');
    } else if (result === 'error') {
      UiRenderer.toast('ซิงก์ไม่สำเร็จ ตรวจว่าไฟล์ยังอยู่ที่เดิมหรือเปล่า', 'error');
    }
  }

  async function _handleNotesSyncResetClick() {
    if (!confirm('ยกเลิกการเชื่อมไฟล์ Auto-Sync? ต้องเลือกไฟล์ใหม่อีกครั้งถึงจะซิงก์ได้')) return;
    await FsSync.resetAutoSync();
    UiRenderer.setNotesSyncStatus('no-handle');
    const status = await FsSync.getSyncStatus();
    UiRenderer.renderNotesSyncStatusPanel(status);
  }

  function _handleNotesSyncReviewChange(e) {
    const idx = e.target.dataset.reviewIdx;
    if (idx === undefined) return;
    if (e.target.classList.contains('notes-sync-review-emp-select')) {
      notesSyncReviewRows[idx].employeeId = e.target.value || null;
    } else if (e.target.classList.contains('notes-sync-review-count-input')) {
      notesSyncReviewRows[idx].count = Number(e.target.value) || 0;
    }
  }

  async function _handleNotesSyncSaveAll() {
    if (!notesSyncPeriod) return;
    const rowsToSave = notesSyncReviewRows.filter((r) => r.employeeId && r.count > 0);

    if (!rowsToSave.length) {
      UiRenderer.toast('ไม่มีรายการที่จับคู่พนักงานไว้ ให้เลือกพนักงานในรายการก่อน', 'warn');
      return;
    }

    try {
      for (const row of rowsToSave) {
        await _upsertTaskEntry(row.employeeId, notesSyncPeriod.year, notesSyncPeriod.month, row.count);
      }
      UiRenderer.closeModal('modalNotesSync');
      _renderAllViews();
      UiRenderer.toast(`บันทึกแล้ว ${rowsToSave.length} รายการ`, 'success');
    } catch (err) {
      DebugModule.log('error', 'AppCore.handleNotesSyncSaveAll', err);
      UiRenderer.toast('บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง', 'error');
    }
  }

  // ================= Export / Import JSON backup =================

  function _handleExportJson() {
    const data = {
      exportedAt: new Date().toISOString(),
      sections: StateStore.get('sections'),
      employees: StateStore.get('employees'),
      taskEntries: StateStore.get('taskEntries'),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stop-auto-update-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function _handleImportJsonFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!Array.isArray(data.sections) || !Array.isArray(data.employees) || !Array.isArray(data.taskEntries)) {
        throw new Error('ไฟล์ backup ไม่ถูกต้อง (โครงสร้างข้อมูลไม่ตรง)');
      }
      if (!confirm('การนำเข้าจะแทนที่ข้อมูลปัจจุบันทั้งหมด ต้องการดำเนินการต่อหรือไม่?')) return;

      await Promise.all([StorageEngine.clear(STORES.SECTIONS), StorageEngine.clear(STORES.EMPLOYEES), StorageEngine.clear(STORES.TASK_ENTRIES)]);
      await Promise.all([
        StorageEngine.bulkPut(STORES.SECTIONS, data.sections),
        StorageEngine.bulkPut(STORES.EMPLOYEES, data.employees),
        StorageEngine.bulkPut(STORES.TASK_ENTRIES, data.taskEntries),
      ]);
      await _loadAllData();
      _renderAllViews();
      UiRenderer.toast('นำเข้าข้อมูล backup สำเร็จ', 'success');
    } catch (err) {
      DebugModule.log('error', 'AppCore.handleImportJsonFile', err);
      UiRenderer.toast(err.message || 'นำเข้าไฟล์ไม่สำเร็จ', 'error');
    } finally {
      e.target.value = '';
    }
  }

  // ================= Email banner (copy summary image to clipboard) =================

  function _downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function _handleCopyEmailBanner() {
    const btn = document.getElementById('btnCopyEmailBanner');
    btn.disabled = true;
    const originalLabel = btn.innerHTML;
    btn.textContent = 'กำลังสร้างรูป...';

    try {
      const container = document.getElementById('emailBannerContainer');
      UiRenderer.renderEmailBanner(container, {
        sections: StateStore.get('sections'),
        employees: StateStore.get('employees'),
        taskEntries: StateStore.get('taskEntries'),
        year: StateStore.get('filterYear'),
      });
      const blob = await UiRenderer.captureEmailBannerImage(container);

      try {
        await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
        UiRenderer.toast('คัดลอกรูปสรุปแล้ว ไปวางในอีเมลได้เลย (Ctrl+V)', 'success');
      } catch (clipboardErr) {
        DebugModule.log('warn', 'AppCore.handleCopyEmailBanner.clipboard', clipboardErr);
        _downloadBlob(blob, `stop-summary-${StateStore.get('filterYear')}.png`);
        UiRenderer.toast('คัดลอกเข้า clipboard ไม่ได้ ดาวน์โหลดเป็นไฟล์ภาพให้แทน — ลากเข้าอีเมลได้เลย', 'warn');
      }
    } catch (err) {
      DebugModule.log('error', 'AppCore.handleCopyEmailBanner', err);
      UiRenderer.toast(err.message || 'สร้างรูปสรุปไม่สำเร็จ', 'error');
    } finally {
      btn.disabled = false;
      btn.innerHTML = originalLabel;
    }
  }

  // ================= Gemini API key settings =================

  async function _handleSaveGeminiKey(e) {
    e.preventDefault();
    const input = document.getElementById('geminiApiKeyInput');
    const value = input.value.trim();
    if (!value) {
      UiRenderer.toast('กรุณากรอก API key', 'warn');
      return;
    }
    try {
      await GeminiAiBridge.encryptAndStoreApiKey(value);
      input.value = '';
      UiRenderer.setGeminiKeyStatus(true);
      UiRenderer.toast('บันทึก API key แล้ว (เข้ารหัสไว้ในเครื่องนี้)', 'success');
    } catch (err) {
      DebugModule.log('error', 'AppCore.handleSaveGeminiKey', err);
      UiRenderer.toast('บันทึก API key ไม่สำเร็จ', 'error');
    }
  }

  async function _handleClearGeminiKey() {
    if (!confirm('ลบ Gemini API key ที่บันทึกไว้ในเครื่องนี้?')) return;
    await GeminiAiBridge.clearApiKey();
    UiRenderer.setGeminiKeyStatus(false);
    UiRenderer.toast('ลบ API key แล้ว', 'success');
  }

  // ================= Event binding =================

  function _bindEvents() {
    document.getElementById('themeToggleBtn').addEventListener('click', _toggleTheme);

    document.getElementById('btnHelp').addEventListener('click', () => {
      UiRenderer.openModal('modalHelp');
    });

    document.getElementById('btnSettings').addEventListener('click', async () => {
      UiRenderer.setGeminiKeyStatus(await GeminiAiBridge.hasApiKey());
      UiRenderer.openModal('modalSettings');
    });
    document.getElementById('geminiSettingsForm').addEventListener('submit', _handleSaveGeminiKey);
    document.getElementById('btnClearGeminiKey').addEventListener('click', _handleClearGeminiKey);

    document.getElementById('btnAddEmployee').addEventListener('click', () => _openEmployeeModal(null));
    document.getElementById('employeeForm').addEventListener('submit', _handleEmployeeFormSubmit);
    document.getElementById('btnDeleteEmployee').addEventListener('click', _handleDeleteEmployee);

    document.getElementById('btnManageSections').addEventListener('click', () => {
      UiRenderer.renderSectionsManageList(StateStore.get('sections'));
      UiRenderer.openModal('modalSections');
    });
    document.getElementById('newSectionForm').addEventListener('submit', _handleAddSection);
    document.getElementById('sectionsManageList').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-delete-section-id]');
      if (btn) _handleDeleteSection(btn.dataset.deleteSectionId);
    });

    document.getElementById('btnManualEntry').addEventListener('click', () => _openManualEntryModal());
    document.getElementById('manualEntryForm').addEventListener('submit', _handleManualEntrySubmit);

    document.getElementById('btnImportExcelTrigger').addEventListener('click', () => document.getElementById('btnImportExcelFile').click());
    document.getElementById('btnImportExcelFile').addEventListener('change', _handleExcelFileSelected);
    document.getElementById('excelImportForm').addEventListener('submit', _handleExcelImportConfirm);

    document.getElementById('btnExportJson').addEventListener('click', _handleExportJson);
    document.getElementById('btnImportJsonTrigger').addEventListener('click', () => document.getElementById('btnImportJsonFile').click());
    document.getElementById('btnImportJsonFile').addEventListener('change', _handleImportJsonFile);
    document.getElementById('btnCopyEmailBanner').addEventListener('click', _handleCopyEmailBanner);

    document.getElementById('btnImportAi').addEventListener('click', _openOcrModal);
    const dropzone = document.getElementById('ocrDropzone');
    document.getElementById('btnOcrChooseFile').addEventListener('click', () => document.getElementById('ocrFileInput').click());
    dropzone.addEventListener('paste', _handleOcrPaste);
    dropzone.addEventListener('dragover', (e) => e.preventDefault());
    dropzone.addEventListener('drop', _handleOcrDrop);
    document.getElementById('ocrFileInput').addEventListener('change', (e) => _addOcrImageFiles([...e.target.files]));
    document.getElementById('ocrImageQueue').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-remove-image-idx]');
      if (btn) _removeOcrImage(Number(btn.dataset.removeImageIdx));
    });
    document.getElementById('btnOcrAnalyze').addEventListener('click', _handleOcrAnalyze);
    document.getElementById('ocrReviewList').addEventListener('change', _handleOcrReviewChange);
    document.getElementById('ocrReviewList').addEventListener('input', _handleOcrReviewChange);
    document.getElementById('btnOcrSaveAll').addEventListener('click', _handleOcrSaveAll);

    document.getElementById('btnNotesSyncTrigger').addEventListener('click', _openNotesSyncModal);
    // ปุ่ม เชื่อมไฟล์/ซิงก์เดี๋ยวนี้/ยกเลิก render ใหม่ทุกครั้งตามสถานะ (renderNotesSyncStatusPanel)
    // เลย bind ผ่าน delegation บน container แทนการ bind ตรงๆ ที่ id (เหมือน sectionsManageList ด้านบน)
    document.getElementById('notesSyncStatusPanel').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-notes-sync-action]');
      if (!btn) return;
      const action = btn.dataset.notesSyncAction;
      if (action === 'setup') _handleNotesSyncSetupClick();
      else if (action === 'now') _handleNotesSyncNowClick();
      else if (action === 'reset') _handleNotesSyncResetClick();
    });
    document.getElementById('notesSyncReviewList').addEventListener('change', _handleNotesSyncReviewChange);
    document.getElementById('notesSyncReviewList').addEventListener('input', _handleNotesSyncReviewChange);
    document.getElementById('btnNotesSyncSaveAll').addEventListener('click', _handleNotesSyncSaveAll);

    document.getElementById('filterYearSelect').addEventListener('change', (e) => {
      StateStore.set('filterYear', Number(e.target.value));
      UiRenderer.renderTable(_snapshot());
    });
    document.getElementById('sectionListContainer').addEventListener('click', (e) => {
      const btn = e.target.closest('.section-nav-item');
      if (!btn) return;
      StateStore.set('filterSectionId', btn.dataset.sectionId || null);
      _renderAllViews();
    });

    document.getElementById('taskTableBody').addEventListener('click', (e) => {
      const monthBtn = e.target.closest('.month-cell-btn');
      if (monthBtn) {
        const employeeId = monthBtn.dataset.empId;
        const month = Number(monthBtn.dataset.month);
        const year = StateStore.get('filterYear');
        const existing = StateStore.get('taskEntries').find((t) => t.employeeId === employeeId && t.year === year && t.month === month);
        _openManualEntryModal({ employeeId, year, month, count: existing?.count });
        return;
      }
      const editBtn = e.target.closest('.edit-emp-btn');
      if (editBtn) {
        const employee = StateStore.get('employees').find((emp) => emp.id === editBtn.dataset.editEmpId);
        if (employee) _openEmployeeModal(employee);
      }
    });

    document.querySelectorAll('[data-modal-close]').forEach((btn) => {
      btn.addEventListener('click', () => UiRenderer.closeModal(btn.closest('.modal-overlay').id));
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      document.querySelectorAll('.modal-overlay:not(.hidden)').forEach((m) => UiRenderer.closeModal(m.id));
    });
  }

  return { init };
})();
