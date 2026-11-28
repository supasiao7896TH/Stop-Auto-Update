# ติดตั้ง Auto-Sync บนเครื่องใหม่ (เช่น เครื่องน้องสารบัญ)

คู่มือนี้สำหรับ **ย้าย/ติดตั้งระบบ Auto-Sync STOP Observation จาก Lotus Notes** ไปที่ PC เครื่องอื่น
คนละเครื่อง คนละ Windows login กับที่ทำไว้ตอนแรก — ไม่ต้องอ่าน `HANDOFF.md` ทั้งหมด ทำตามนี้พอ

**สิ่งที่ไม่ต้องทำ:** เว็บแอปเปิดผ่าน URL จริงได้เลย (`https://stop-auto-update.supasiao.workers.dev`)
ไม่ต้อง clone repo ทั้งหมด ไม่ต้องรัน local server — ข้อมูลเก็บใน browser ของเครื่องนั้นเอง (local-first)
**ต้องใช้ Chrome หรือ Edge เท่านั้น** (Auto-Sync ใช้ File System Access API ซึ่ง Firefox/Safari ไม่รองรับ)

---

## ✅ Checklist ก่อนเริ่ม (เช็คกับ IT/แอดมิน Domino ก่อน — ไม่ใช่ขั้นตอนทางเทคนิค)

- [ ] เครื่อง PC เครื่องนี้มี **Lotus Notes client** ติดตั้งแล้ว และ login ได้ปกติ
- [ ] Notes ID ของน้องสารบัญ (คนละ ID กับที่ใช้ทดสอบตอนแรก) **มีสิทธิ์อ่าน** database:
  - Server: `5pta6lotus`
  - Database: `New Safety Observation` (`SafeObV2.nsf`)
  - ถ้าเปิด Lotus Notes แล้วหา database นี้ไม่เจอ/เปิดไม่ได้ → แจ้งแอดมิน Domino ขอสิทธิ์ก่อน ทำขั้นตอนถัดไปไม่ได้จนกว่าจะผ่านข้อนี้

---

## ⚡ ทางลัด: ติดตั้งจากหน้าเว็บ (แทนข้อ 1–3 ด้านล่าง)

1. เปิด `https://stop-auto-update.supasiao.workers.dev` (**ไม่ใช่** เว็บ `-ut` เวอร์ชันเก่า) → กด "Auto-Sync จาก Lotus Notes" → **"ดาวน์โหลดตัวติดตั้ง (StopAutoUpdate-Setup.cmd)"**
2. ดับเบิลคลิกไฟล์ที่ได้ (ถ้า Chrome/Windows เตือน ให้กด "เก็บไว้"/"Run anyway") — `install.cmd` → `install.ps1` จะ:
   ดาวน์โหลดสคริปต์ล่าสุด 8 ไฟล์ (ตรวจทุกไฟล์ก่อน ถ้าพังแม้ไฟล์เดียวจะไม่ติดตั้งอะไรเลย) → วางไว้ที่ `%USERPROFILE%\StopAutoUpdate\tools` → สร้างปุ่มบน Desktop → ถาม Y/N ตั้ง Scheduled Task → รัน `check-setup`
3. **รันซ้ำได้ทุกเมื่อ = อัปเดตสคริปต์เป็นเวอร์ชันล่าสุด** (ถ้ามี Scheduled Task เก่าชี้ไปโฟลเดอร์อื่น ให้ตอบ Y เพื่อชี้ใหม่)

จากนั้นทำต่อที่ข้อ 4–5 ด้านล่าง ถ้าโหลด `.cmd` ไม่ได้ (นโยบาย IT บล็อก) ให้ใช้วิธีก็อปไฟล์ตามข้อ 1–3 แทน

> ⚠️ **ข้อจำกัดด้านความปลอดภัย:** ตัวติดตั้งดาวน์โหลดสคริปต์จากเว็บแล้วรันทันที **โดยไม่ตรวจ hash/ลายเซ็น** (ตรวจแค่ว่าไม่ว่าง/ไม่ใช่หน้า HTML/syntax ถูก) — ใครก็ตามที่ push ขึ้น `main` ของ repo นี้ได้ หรือเข้าบัญชี Cloudflare ได้ จะสั่งโค้ดให้รันบนทุกเครื่องที่รันตัวติดตั้งรอบถัดไปได้ → เปิด 2FA ทั้ง GitHub และ Cloudflare เสมอ และอย่าให้สิทธิ์ push `main` กับคนอื่น (ระบบ hash manifest ยังไม่ได้ทำ — เก็บไว้เป็นงานในอนาคต)

## 🛠️ ขั้นตอนติดตั้ง (ทำบนเครื่องใหม่ ตามลำดับ)

### 1. เอาโฟลเดอร์ `tools/` นี้ไปไว้ที่เครื่องใหม่

**ไม่ต้องมี Git, Node.js, หรือ VS Code เลย** — สคริปต์ทั้งหมดเป็น PowerShell ล้วน (มากับ Windows อยู่แล้ว) แค่ก็อปไฟล์ 8 ไฟล์นี้ไปด้วยวิธีไหนก็ได้ที่สะดวก (USB / แชร์เครือข่าย / ส่งอีเมลเป็น .zip แล้วแตกไฟล์):

```text
export-stop-from-notes.ps1
export-stop-from-notes.cmd
create-desktop-shortcut.ps1
create-desktop-shortcut.cmd
setup-scheduled-export.ps1
setup-scheduled-export.cmd
check-setup.ps1
check-setup.cmd
```

> ก็อปจากโฟลเดอร์ `tools/` นี้โดยตรง — `tools.zip` ที่ root ของ repo เป็น backup เก่าจากเครื่องเดิม (ไม่มี `check-setup.*` และ README เป็นเวอร์ชันเก่า, ไม่ถูก deploy ขึ้นเว็บแล้ว — ดู `.assetsignore`)
> `install.cmd`/`install.ps1` ไม่ต้องก็อป — ใช้สำหรับติดตั้งผ่านหน้าเว็บเท่านั้น (ดูหัวข้อทางลัดด้านบน)

วางไว้ตรงไหนก็ได้ (เช่น `C:\StopAutoUpdate\tools\`) — สคริปต์ทุกตัวหาตำแหน่งตัวเองอัตโนมัติ ไม่ hardcode path

### 2. สร้าง Desktop shortcut (รันครั้งเดียว)

ดับเบิลคลิก `create-desktop-shortcut.cmd`

ได้ไอคอน **"STOP Auto-Update - Notes Sync"** บน Desktop เครื่องนั้น (ดับเบิลคลิกไอคอนนี้ = รัน export จริงทุกครั้งต่อจากนี้)

### 3. ตั้ง Scheduled Task อัตโนมัติ (รันครั้งเดียว)

ดับเบิลคลิก `setup-scheduled-export.cmd`

ตั้งให้รันอัตโนมัติวันที่ 5 ของทุกเดือน เวลา 11:00 และ 23:00 (ลองซ้ำ 2 รอบเผื่อ Lotus Notes เปิดค้างตอน 11:00) — รันเฉพาะตอน login Windows ของน้องสารบัญอยู่เท่านั้น ไม่ต้องใส่รหัสผ่าน Windows ที่ไหนเลย

### 4. ทดสอบรันจริงครั้งแรก

ดับเบิลคลิกไอคอน **"STOP Auto-Update - Notes Sync"** บน Desktop ที่สร้างในข้อ 2

- ถ้า Lotus Notes ขอรหัสผ่าน ให้น้องสารบัญใส่รหัสผ่าน Notes ID ของตัวเอง
- เสร็จแล้วเช็คว่ามีไฟล์ที่ `%USERPROFILE%\StopExport\stop_export.csv` เกิดขึ้นจริง เปิดดูว่ามีรายชื่อ (schema `Observer,Section,Count,Year,Month`)
- ถ้า error ดู `%USERPROFILE%\StopExport\export_log.txt` ประกอบ หรือย้อนอ่านหัวข้อ "บั๊กที่เจอและแก้แล้ว" ใน `../HANDOFF.md` (ปัญหาที่เจอตอนติดตั้งรอบแรกส่วนใหญ่คือ encoding/keyboard layout ไม่ใช่ตัวสคริปต์เอง)

**⚠️ ถ้าขึ้น `"Notes error: The ID file is locked by another process. Try again later"`** (ขึ้นซ้ำทั้ง 2 รอบก่อนจะถามรหัสผ่าน) — **ไม่เกี่ยวกับรหัสผ่านเลย** (พบเจอจริงตอนติดตั้ง 2569-09-04) ห้ามพิมพ์รหัสผ่านต่อเดี๋ยวจะ error ซ้ำเหมือนเดิม ให้ทำแบบนี้แทน:

1. กด `Ctrl+C` ยกเลิก prompt รหัสผ่านที่ค้างอยู่
2. เปิด Task Manager (`Ctrl+Shift+Esc`) หา `nlnotes.exe`/`notes.exe`/`ntaskldr.exe` ถ้าเจอ **End Task ทั้งหมด** (แม้ไม่เห็นหน้าต่าง Lotus Notes เปิดอยู่เลยก็ตาม — มักค้างเบื้องหลัง)
3. เปิด Lotus Notes ตามปกติ login ให้เสร็จสมบูรณ์ รอจนเข้าหน้า mail/inbox
4. เปิดทิ้งไว้แบบนั้น แล้วดับเบิลคลิกไอคอน Desktop shortcut อีกครั้ง — รอบนี้ควรขึ้น `Initialize() succeeded (no password (reuse logged-in session))` โดยไม่ถามรหัสผ่านเลย

### 5. เชื่อมเว็บแอปกับไฟล์ CSV (ทำครั้งเดียวต่อเครื่อง/เบราว์เซอร์)

1. เปิด `https://stop-auto-update.supasiao.workers.dev` ด้วย Chrome หรือ Edge
2. กดปุ่ม **"Auto-Sync จาก Lotus Notes"**
3. กด **"เชื่อมไฟล์ CSV"** แล้วเลือกไฟล์ `stop_export.csv` จากข้อ 4
4. ถ้าจับคู่ชื่อพนักงานได้ครบทุกคน จะบันทึกให้อัตโนมัติเงียบๆ — ถ้ามีคนจับคู่ไม่ได้ จะเด้งตารางให้เลือกเอง กด **"บันทึกทั้งหมด"** เมื่อตรวจสอบเสร็จ

จากนี้ไป **ไม่ต้องทำข้อ 5 ซ้ำอีก** — เว็บแอปจะจำไฟล์ไว้ sync ให้เองทุกครั้งที่เปิด (ดูขั้นตอนใช้งานประจำเดือนในแถบด้านซ้ายของหน้าเว็บ "วิธีอัปเดตข้อมูลประจำเดือน")

---

## 🩺 ระบบไม่ทำงาน / ย้ายเครื่องใหม่ → รัน `check-setup.cmd` ก่อน

ดับเบิลคลิก `check-setup.cmd` — **ตรวจอย่างเดียว ไม่แก้อะไรในเครื่อง** (ไม่เชื่อมต่อ Lotus Notes จริงด้วย จึงไม่ถามรหัสผ่าน) ตรวจ 8 ข้อ: ไฟล์สคริปต์ครบ · Lotus Notes COM ลงไว้และ 32/64-bit ตรงกับ PowerShell · Notes เปิดอยู่ไหม · Desktop shortcut ชี้ไฟล์ที่มีจริงไหม · Scheduled Task มีไหม/ผลรันล่าสุด · `stop_export.csv` · `export_log.txt` · ExecutionPolicy

- ข้อที่ขึ้น `[FAIL]`/`[WARN]` จะมีบรรทัด `FIX:` บอกวิธีแก้ต่อท้าย (ส่วนใหญ่คือรันขั้นตอน 2–4 ด้านบนซ้ำ)
- รายงานถูกบันทึกที่ `%USERPROFILE%\StopExport\check_report.txt` — ส่งไฟล์นี้ให้พี่ A ได้เลยถ้ายังแก้ไม่ได้
- ฝั่งเว็บ (ลิงก์ไฟล์ CSV ใน browser) สคริปต์ตรวจไม่ได้ — เครื่อง/browser ใหม่ต้องทำขั้นตอนที่ 5 ใหม่เสมอ
- อยากทดสอบการเชื่อมต่อ Lotus Notes + สิทธิ์อ่าน database จริง → รัน `export-stop-from-notes.cmd -DryRun` ต่อ

---

## 📖 อ้างอิงเพิ่มเติม

- `../HANDOFF.md` — ประวัติการตัดสินใจ/บั๊กที่เจอทั้งหมดระหว่างพัฒนา (ยาว แต่มีรายละเอียดครบถ้าติดปัญหา)
- `export-stop-from-notes.ps1` มีโหมด `-InspectFields`/`-DryRun`/`-FindObserver` สำหรับ debug — ดูคอมเมนต์หัวไฟล์ script
