import { AppConfig } from './app-config.js';
import { DebugModule } from './debug.js';
import { StorageEngine } from './storage-engine.js';

// จำไฟล์ CSV ที่ export จาก Lotus Notes ไว้ผ่าน File System Access API แล้ว sync ให้อัตโนมัติ
// ทุกครั้งที่เปิดแอป — module นี้ไม่รู้จัก NotesBridge/GeminiAiBridge เลย (แยก concerns:
// อ่านไฟล์ดิบอย่างเดียว ส่ง (text, file) กลับให้ AppCore เป็นคนจัดการ parse/match/save)
export const FsSync = (() => {
  'use strict';

  const { STORES } = AppConfig;
  const HANDLE_KEY = 'stopNotesFileHandle';
  const LAST_SYNCED_KEY = 'stopNotesLastSynced';

  function isSupported() {
    return typeof window !== 'undefined' && 'showOpenFilePicker' in window;
  }

  async function _getHandle() {
    const stored = await StorageEngine.getSetting(HANDLE_KEY);
    return stored?.value || null;
  }

  async function setupAutoSync() {
    if (!isSupported()) return false;
    try {
      const [handle] = await window.showOpenFilePicker({
        types: [{ description: 'STOP export CSV', accept: { 'text/csv': ['.csv'] } }],
        excludeAcceptAllOption: false,
        multiple: false,
      });
      await StorageEngine.setSetting(HANDLE_KEY, handle);
      return true;
    } catch (err) {
      if (err.name === 'AbortError') return false; // ผู้ใช้กดยกเลิก file picker เอง ไม่ใช่ error
      DebugModule.log('error', 'FsSync.setupAutoSync', err);
      return false;
    }
  }

  async function hasStoredHandle() {
    return !!(await _getHandle());
  }

  async function resetAutoSync() {
    await StorageEngine.remove(STORES.SETTINGS, HANDLE_KEY);
    await StorageEngine.remove(STORES.SETTINGS, LAST_SYNCED_KEY);
  }

  async function getSyncStatus() {
    if (!isSupported()) {
      return { supported: false, hasHandle: false, fileName: null, lastSyncedPeriod: null, permissionState: null };
    }
    const handle = await _getHandle();
    if (!handle) {
      return { supported: true, hasHandle: false, fileName: null, lastSyncedPeriod: null, permissionState: null };
    }

    let permissionState = null;
    try {
      permissionState = await handle.queryPermission({ mode: 'read' });
    } catch (err) {
      DebugModule.log('warn', 'FsSync.getSyncStatus.queryPermission', err);
    }

    const lastSynced = await StorageEngine.getSetting(LAST_SYNCED_KEY);
    return {
      supported: true,
      hasHandle: true,
      fileName: handle.name,
      lastSyncedPeriod: lastSynced?.value ? { year: lastSynced.value.year, month: lastSynced.value.month } : null,
      permissionState,
    };
  }

  async function _markSynced(period) {
    await StorageEngine.setSetting(LAST_SYNCED_KEY, {
      year: period.year,
      month: period.month,
      fileLastModified: period.fileLastModified,
      syncedAt: new Date().toISOString(),
    });
  }

  async function trySilentSync(onRows) {
    if (!isSupported()) return 'unsupported';
    const handle = await _getHandle();
    if (!handle) return 'no-handle';

    let permission;
    try {
      permission = await handle.queryPermission({ mode: 'read' });
    } catch (err) {
      DebugModule.log('error', 'FsSync.trySilentSync.queryPermission', err);
      return 'error';
    }
    if (permission !== 'granted') return 'permission-needed';

    try {
      const file = await handle.getFile();
      const lastSynced = await StorageEngine.getSetting(LAST_SYNCED_KEY);
      if (lastSynced?.value?.fileLastModified === file.lastModified) return 'unchanged';

      const text = await file.text();
      const period = await onRows(text, file);
      await _markSynced({ ...period, fileLastModified: file.lastModified });
      return 'synced';
    } catch (err) {
      DebugModule.log('error', 'FsSync.trySilentSync', err);
      return 'error';
    }
  }

  async function resumeSync(onRows) {
    if (!isSupported()) return 'error';
    const handle = await _getHandle();
    if (!handle) return 'error';

    try {
      const permission = await handle.requestPermission({ mode: 'read' });
      if (permission !== 'granted') return 'denied';

      const file = await handle.getFile();
      const text = await file.text();
      const period = await onRows(text, file);
      await _markSynced({ ...period, fileLastModified: file.lastModified });
      return 'synced';
    } catch (err) {
      DebugModule.log('error', 'FsSync.resumeSync', err);
      return 'error';
    }
  }

  async function readFileForModal() {
    const handle = await _getHandle();
    if (!handle) return null;
    try {
      const file = await handle.getFile();
      const text = await file.text();
      return { text, file };
    } catch (err) {
      DebugModule.log('error', 'FsSync.readFileForModal', err);
      return null;
    }
  }

  return {
    isSupported,
    setupAutoSync,
    hasStoredHandle,
    resetAutoSync,
    getSyncStatus,
    trySilentSync,
    resumeSync,
    readFileForModal,
  };
})();
