# HANDOFF — Auto-Sync STOP Observation จาก Lotus Notes

**อัปเดตล่าสุด:** 2026-11-28

## 🔄 รอบ 2026-11-28 — น้องอุ๋ม (= น้องสารบัญ) เปลี่ยน PC ใหม่ → Auto-Sync หยุดทำงาน

**สาเหตุ (ยืนยันแล้ว):** ตัวสคริปต์/server/database ไม่ได้พัง (ทดสอบบนเครื่องพี่ A ดึงข้อมูล 10/2026 ได้ 83 รายการ 26 คน) — แต่ระบบนี้ผูกกับเครื่อง: shortcut, Scheduled Task, `%USERPROFILE%\StopExport\`, ลิงก์ CSV ใน IndexedDB ของ browser ไม่ย้ายตามมา + เคยเปิดเว็บผิดตัว (`stop-auto-update-ut` = repo เก่า `stop-auto-update-ut-` ไม่มีปุ่ม Auto-Sync) + กดปุ่ม "นำเข้าจาก Excel" กับไฟล์ CSV (ผิดปุ่ม)

**ทำไปแล้ว (push แล้ว `bee1fca`, `2accca6`, deploy สำเร็จ):**
- `tools/check-setup.cmd/.ps1` — ตรวจ 8 ข้อแบบอ่านอย่างเดียว บันทึก `%USERPROFILE%\StopExport\check_report.txt`
- `tools/install.cmd/.ps1` + ลิงก์ "ดาวน์โหลดตัวติดตั้ง" บนเว็บ (modal Auto-Sync + แถบซ้าย) — ติดตั้ง/อัปเดตสคริปต์ไว้ที่ `%USERPROFILE%\StopAutoUpdate\tools` + สร้างปุ่ม Desktop + ถาม Y/N Scheduled Task — พี่ A ทดสอบกดดาวน์โหลดจากเว็บจริงแล้ว ใช้ได้ (Chrome/IT ไม่บล็อก `.cmd`)
- `export-stop-from-notes.ps1` — เอกสารที่ Year/Month เป็น `N/A` (77 ฉบับทั้งโรงงาน) ไม่พ่น error ทีละบรรทัดแล้ว สรุปบรรทัดเดียว + แสดงรายชื่อคนของ Section ที่ตกหล่น (ทั้งบนจอและ `export_log.txt` ช่อง `naNames=`) · `check-setup` ข้อ 7 เตือนอัตโนมัติ
- `.gitattributes` บังคับ CRLF ให้ `.cmd/.ps1` · `.assetsignore` เลิกเสิร์ฟ `tools.zip` ตัวเก่า

### ▶️ ที่เหลือต้องทำ
1. **ติดตั้งที่เครื่องน้องอุ๋ม:**
   - เปิด `https://stop-auto-update.supasiao.workers.dev` (**ไม่มี `-ut`**) → กด **"ดาวน์โหลดตัวติดตั้ง"** → ดับเบิลคลิกไฟล์ที่ได้ → ตอบ **Y** ตอนถาม Scheduled Task
   - ลบ/แก้ bookmark เว็บ `-ut` ในเครื่องน้องอุ๋ม ถ้ามี
   - เปิด Lotus Notes ค้างไว้ → กดปุ่ม "STOP Auto-Update - Notes Sync" บน Desktop เพื่อ export รอบแรก
   - กลับมาที่เว็บ → "Auto-Sync จาก Lotus Notes" → "เชื่อมไฟล์ CSV" → เลือก `%USERPROFILE%\StopExport\stop_export.csv` (ทำครั้งเดียว)
2. **เช็คว่าไฟล์สคริปต์หายเองหรือเปล่า:** วันรุ่งขึ้นรัน `check-setup.cmd` ที่เครื่องน้องอุ๋ม — ถ้าไฟล์หาย/ปุ่ม Desktop พัง ให้ดู Windows Security → Virus & threat protection → **Protection history** (อาจต้องให้ IT ยกเว้นโฟลเดอร์ `%USERPROFILE%\StopAutoUpdate\tools`)
   - ⚠️ บนเครื่องพี่ A ไฟล์สคริปต์ใน `tools/` ที่สร้าง/แก้ใน session นี้หายจากดิสก์เอง **2 ครั้ง** (git ไม่ได้แตะ) — สาเหตุ**ยังไม่ยืนยัน** สงสัย Defender/AV · ก่อน commit ทุกครั้งเช็ค `git status` ว่าไม่มี `D tools/...` โผล่มา (ถ้ามี ให้ `git restore tools/` ห้าม commit การลบ)
3. **STOP ตกหล่น 11 รายการ (Production 1, เอกสาร Year/Month = `N/A` ใน Notes ไม่ถูกนับเข้าเดือนไหนเลย):** ให้เจ้าของเอกสารกรอกวันที่เกิดเหตุใน Lotus Notes — Chanchat Singthong 2, Sanit Khumkhana 2, Withan Jumpaon 2, Phanuwath Phutpae 1, Rapee Teppitak 1, Satith Rerkdee 1, Supat Intanai 1, Warathorn Wongsutthikul 1 (ข้อมูลจาก DryRun 2026-11-28) — export รอบถัดไปนับให้เอง
4. **`/code-review` ย้อนหลังใน fresh session** กับ commit `2accca6` — push ไปก่อนได้ fresh review ตามกติกา Code Review Gate (review 2 รอบก่อนหน้ารันเป็น background agent จาก session เดียวกัน)
5. (ไม่เร่ง) ปิด/ลบเว็บ `stop-auto-update-ut` + repo `stop-auto-update-ut-` ถ้าไม่ใช้แล้ว กันคนเปิดผิด · ทำ hash manifest ให้ตัวติดตั้ง (ตอนนี้ไม่ตรวจ hash — ดูหมายเหตุใน `tools/README.md`) · ถ้าต้องการเติมเดือน 8–9/2026 ใช้ `export-stop-from-notes.cmd -Year 2026 -Month 8` แล้ว sync

---

## ประวัติรอบติดตั้งแรก (2026-09-04)
**สถานะ:** 🎉 **โปรเจกต์เสร็จสมบูรณ์ ติดตั้งใช้งานจริงแล้ว** ✅✅✅✅✅ — ติดตั้งที่เครื่องน้องสารบัญสำเร็จแล้ว (2569-09-04): export จาก Lotus Notes ได้ไฟล์ CSV จริง และกด Auto-Sync เข้าหน้าเว็บสำเร็จ ครบวงจรตั้งแต่ PowerShell script → Desktop shortcut → Scheduled Task → เว็บแอป ไม่มี pending work ค้างแล้ว (เจอปัญหา "ID file is locked" ระหว่างทาง แก้ได้ตามที่บันทึกไว้ใน `tools/README.md`)

## สรุปงาน

เพิ่มช่องทางที่ 3 สำหรับนำเข้าข้อมูล STOP Observation: **"Auto-Sync จาก Lotus Notes"** (ดึงข้อมูลตรงผ่าน PowerShell COM automation แม่นยำ 100%, ไม่ผ่าน OCR) ควบคู่กับ manual entry + OCR screenshot ที่มีอยู่แล้ว (ไม่แทนที่ — OCR ยังต้องใช้เวลาอยู่นอกเครื่องที่มี Lotus Notes client เช่นที่บ้าน)

แรงบันดาลใจจากอีก repo ของพี่ A (`IPS-Auto-Update` บน GitHub) ที่ทำ pattern เดียวกันสำเร็จแล้วสำหรับข้อมูล Kaizen

## แผนเต็มอยู่ที่ไหน

**`C:\Users\26007294\.claude\plans\repo-https-github-com-supasiao7896th-ip-zany-goose.md`** — พี่ A อนุมัติแล้ว มีรายละเอียดครบ: PowerShell script schema, module ใหม่ (`fs-sync.js`, `notes-bridge.js`), handler ใหม่ใน `app-core.js`, UI ใน `ui-renderer.js`/`index.html`, security/edge cases, verification plan (ค่า `ViewName` ในไฟล์ plan อัปเดตให้ตรงกับที่ยืนยันจริงแล้วด้วย)

**เปิด session ใหม่ให้บอก Claude ว่า "ทำต่อจาก plan Lotus Notes sync"** แล้วให้ดึงไฟล์ plan ด้านบนมาอ่านต่อได้เลย

## การตัดสินใจที่ยืนยันแล้วกับพี่ A (ห้ามถามซ้ำ)

1. Scope: เต็มรูปแบบ Auto-Sync (ไม่ใช่แค่ปุ่ม "นำเข้า CSV" ธรรมดา) — จำไฟล์ผ่าน File System Access API, sync อัตโนมัติทุกครั้งเปิดแอป
2. Silent auto-sync ตอนเปิดแอป: ต้อง match ชื่อพนักงานได้ครบ**ทุกแถว**เท่านั้นถึง auto-save เงียบๆ — มีแม้แต่ 1 แถว match ไม่ได้ ห้ามบันทึกอะไรเลย ต้องเด้ง modal review เสมอ (ไม่มี partial-write)
3. ห้ามสร้าง employee ใหม่อัตโนมัติจาก flow นี้เด็ดขาด
4. UI review table เขียนเป็นฟังก์ชันใหม่แยกต่างหาก (`renderNotesSyncReviewList`/`setNotesSyncReviewVisible`) — **ไม่แตะ/ไม่ refactor** `renderOcrReviewList`/`setOcrReviewVisible` เดิมเลย ยอมซ้ำโค้ด ~30 บรรทัด แลกกับความปลอดภัยของฟีเจอร์ OCR ที่ทำงานอยู่แล้ว
5. **ต้องกรอง Section='Production 1' เท่านั้น (เพิ่มใหม่ 2569-09-04)** — เหตุผล: `src/assets/seed-data.json` มีพนักงานแค่ 31 คนของทีมพี่ A (sections: PTA/Sec/Sub./CTA/Eng) ไม่ใช่ทั้งโรงงาน SMPC ถ้าไม่กรอง Section ตาม Lotus Notes ("Production 1" ตรงกับทีมพี่ A) จะมีชื่อคนนอกทีมหลักร้อยคนปนมาทุกเดือน (Quality, HR, Utility ฯลฯ) ทำให้ match ไม่ครบตลอด บังคับเด้ง modal review ทุกครั้ง ขัดกับเป้าหมาย silent auto-sync ข้อ 2 ด้านบนโดยตรง — สคริปต์ PowerShell กรองให้แล้ว (`-Section` param default `'Production 1'`) **ฝั่งเว็บ (`notes-bridge.js`) ไม่ต้องกรองซ้ำ** เพราะ CSV ที่ export ออกมามีแค่ Production 1 อยู่แล้ว แต่ถ้าจะทำ manual CSV import (ไม่ผ่านสคริปต์นี้) ต้องระวังเรื่องนี้ด้วย
   - **ยืนยันแล้ว 2569-09-04:** เคยสงสัยว่า "Nuthapong Sohsawangha"/"Sanit Khumkhana" ไม่อยู่ Production 1 (เช็คด้วยโหมด `-FindObserver` ใหม่ในสคริปต์ — ดูข้อ 7) แต่พี่ A เช็คใน Lotus Notes จริงแล้วว่า**อยู่ Production 1 เหมือนกัน** ไม่มีบั๊ก แค่บางเดือนไม่ได้เขียน STOP เลยเท่านั้น (แก้ด้วยข้อ 6 ด้านล่าง)
6. **Zero-fill พนักงานที่ไม่มี STOP เลยในเดือนนั้น (เพิ่มใหม่ 2569-09-04)** — สคริปต์ PowerShell tally เฉพาะคนที่มี ≥1 แถวเท่านั้น คนที่ไม่เขียนเลยในเดือนนั้นจะไม่มีแถวใน CSV ต้องเติม count=0 ให้ชัดเจนฝั่งเว็บแทนปล่อยว่าง (ยืนยันกับพี่ A แล้วว่าต้องการแบบนี้ ไม่ใช่ปล่อยพฤติกรรมเดิม) — implement ใน `_onNotesSyncRows` (app-core.js): หลัง map CSV rows แล้ว หา employees ใน `StateStore.get('employees')` ที่ไม่อยู่ใน matched employeeId set สร้าง review row เพิ่มให้เอง (`isZeroFill: true`, count:0, employeeId รู้แน่นอนอยู่แล้วจาก StateStore ไม่ผ่าน fuzzy match) **ไม่กระทบ `allMatched` gate** เพราะ zero-fill row มี employeeId เสมอ — badge แสดงผลแยกใน `renderNotesSyncReviewList` ("ไม่มี STOP เดือนนี้ — เติม 0 ให้" สีเทา ไม่ใช่เขียว/เหลืองแบบ match ปกติ)
7. **`-FindObserver` diagnostic mode ใหม่ในสคริปต์ (เพิ่มใหม่ 2569-09-04)** — ค้นทั้งฐานข้อมูล Lotus Notes (ทุก Section ทุกปี) หาแถวที่ Observer มีคำที่ระบุ (substring, case-insensitive) แล้ว print Section/Year/Month ของทุกแถวที่เจอ ไม่เขียนไฟล์ ใช้ตอนสงสัยว่าทำไมบางคนไม่โผล่ในผลลัพธ์ที่กรองด้วย `-Section`

## ข้อมูล Lotus Notes database ของ STOP — ยืนยันแล้วจริงจากเครื่องที่ทำงาน (2569-09-04)

```
ServerHint = '5pta6lotus'
ReplicaId  = '4725781B:0030EA14'   # ต้องใช้แบบไม่มี ':' (no colon) ถึงจะเปิดฐานข้อมูลติด — มีโค้ด fallback ลองทั้ง 2 แบบอยู่แล้ว
ViewName   = 'Employee\By Lead Auditor'   # แก้จากที่เดาผิดตอนแรก (เคยมี "New Safety Observation - " นำหน้า — นั่นคือชื่อฐานข้อมูล/Title ไม่ใช่ view path)
```

**Column layout ของ `ColumnValues` (ยืนยันจริงจาก `-InspectFields` บนข้อมูลจริง 5 ตัวอย่าง ปี 2002/2008/2009/2010/2011):**

| Index | ความหมาย | ตัวอย่าง |
|---|---|---|
| 0 | Year | `'2008'` |
| 1 | Month (เลข) | `'11'` |
| 2 | Month (ชื่อย่อ) | `'Nov'` |
| 3 | **Section** | `'Production 1'` |
| 4 | **Observer** | `'Wuttipong Phangkhum'` |
| 5 | Date-of-incident (text, ไม่มีปี) | `'20 (Thu)'` — ใช้แสดงผลเท่านั้น ห้ามใช้กรอง |
| 6-14 | Title/Doc Status/Immediate Act/Observe at/Type/Duration/Severity/Next Performer/count | ตามที่คาดไว้ในแผนเดิม |

**ข้อค้นพบสำคัญ 2 อย่างที่ต่างจากแผนเดิม:**
- **ไม่ต้องพึ่ง internal date field ใน Document เลย** — Year/Month มีอยู่แล้วเป็นคอลัมน์ปกติ (`ColumnValues[0]`/`[1]`) เช็คไขว้กับ field `Dodate`/`OBSDate` ใน Document ตรงกันทุกตัวอย่าง (ส่วน field ชื่อ `'date'` เป็นวันที่บันทึกเอกสาร ไม่ใช่วันเกิดเหตุ ห้ามใช้)
- **View นี้ไม่มี Domino category จริงผ่าน COM** (ไม่มี `IsCategory=true` เลยใน 5 ตัวอย่าง) — การจัดกลุ่มที่เห็นในจอ Notes เป็นแค่การแสดงผล ไม่ต้อง track category header, อ่าน Section จากคอลัมน์ปกติ index 3 ได้เลย

→ สคริปต์ **เร็วกว่าและง่ายกว่าที่แผนเดิมออกแบบไว้มาก** เพราะไม่ต้องเปิด `entry.Document` ต่อแถวเลยในโหมด export จริง (เปิดแค่ตอน `-InspectFields` เพื่อ debug เท่านั้น)

## ✅ สิ่งที่ทำเสร็จแล้ว

**`tools/export-stop-from-notes.ps1`** + **`tools/export-stop-from-notes.cmd`** — เขียนเสร็จ, แก้ `$ViewName`/`$ColIdx*`/`-Section` filter ตามผลจริงแล้ว, parse ผ่านสะอาด, `-DryRun` และ export จริงยืนยันถูกต้อง 100% แล้วทั้งคู่ (2569-09-04)

**Desktop shortcut** — `"STOP Auto-Update - Notes Sync.lnk"` (ภาษาอังกฤษล้วน กันปัญหา encoding เดียวกับที่เจอใน `.ps1`) ชี้ไปที่ `export-stop-from-notes.cmd` (โหมด export จริง ไม่มี flag) — สร้างผ่าน **`tools/create-desktop-shortcut.ps1`/`.cmd` (ใหม่)** ที่เขียนเป็นสคริปต์ reusable แล้ว (ไม่ใช่รันมือครั้งเดียวทิ้ง) ใช้ `[Environment]::GetFolderPath('Desktop')` รองรับ OneDrive Known Folder Move อัตโนมัติ — **รันซ้ำที่เครื่องน้องสารบัญได้เลยตอนย้ายไป PC ใหม่** (ดูหัวข้อ "เตรียมพร้อมสำหรับ PC/ผู้ใช้อื่น" ด้านล่าง)

**`tools/setup-scheduled-export.ps1`/`.cmd` (ใหม่)** — ก็อปแบบมาจาก `IPS-Auto-Update/tools/setup-scheduled-export.ps1` (Kaizen) ทุกประการ ปรับแค่ path/ชื่อ task (`StopAutoUpdate_ExportFromNotes_*`) ตั้ง Scheduled Task รันอัตโนมัติวันที่ 5 ของทุกเดือน เวลา 11:00 และ 23:00 (ลองซ้ำ 2 รอบเผื่อ Lotus Notes เปิดค้างอยู่ตอน 11:00) รันเฉพาะตอน login Windows อยู่เท่านั้น (ไม่เก็บรหัสผ่าน Windows ไว้ในตัว task เพราะ COM automation ต้องพึ่ง interactive Notes session ที่ login ค้างอยู่แล้วเท่านั้น) — **ยังไม่ได้รันบนเครื่องไหนเลย รอทำตอนเตรียมเครื่องน้องสารบัญ**

**🐛 บั๊กที่เจอและแก้แล้วระหว่างทำ (สำคัญ จำไว้สำหรับสคริปต์ `.ps1` ตัวอื่นในอนาคตด้วย):**
ห้ามใส่อักขระ non-ASCII (em-dash, กล่องเส้น ──/══, emoji) ในไฟล์ `.ps1` ที่ไม่มี BOM — เครื่องนี้ codepage เป็น Thai (874) เวลารันจริงผ่าน `powershell -File` (ไม่มี BOM) จะเดา encoding ผิดจนอักขระพิเศษกลายเป็น quote/apostrophe ปลอมๆ พังทั้งไฟล์ (ตรวจพบด้วย `[System.Management.Automation.Language.Parser]::ParseFile()` ให้ผลต่างจากอ่านด้วย UTF-8 ตรงๆ) → แก้โดยใช้ ASCII ล้วนในคอมเมนต์/ข้อความทั้งหมด

**🐛 อีกอย่าง:** เครื่องที่ทำงานตั้งปุ่มลัดสลับภาษาไทย/อังกฤษเป็น Shift ทำให้พิมพ์ flag ตัวใหญ่ (`-ExecutionPolicy`, `-File` ฯลฯ) ในเทอร์มินัลแล้วตัวอักษรตัวใหญ่หายเป็นระบบ — แก้ชั่วคราวด้วยพิมพ์ flag เป็นตัวเล็กล้วน (PowerShell ไม่สนตัวเล็ก/ใหญ่)

**🐛 บั๊กที่ 3 (สำคัญที่สุด สอนบทเรียนไว้ใช้ในสคริปต์ `.ps1` อื่นๆ ในอนาคตด้วย):** ตอนเพิ่ม `-Section` param เข้าไปครั้งแรก ตั้งชื่อตัวแปร local ใน loop ว่า `$section` (ตัวพิมพ์เล็ก) เพื่ออ่านค่า Section ของแต่ละแถว — **PowerShell มองชื่อตัวแปรไม่สนตัวพิมพ์เล็ก/ใหญ่** ทำให้ `$section` กับ parameter `$Section` เป็นตัวแปรเดียวกัน พอ loop รันไปเรื่อยๆ ค่า filter เดิม ('Production 1') ถูกทับด้วยค่า Section ของแถวสุดท้ายที่วนถึง (กลายเป็น 'Safety & Environment') ทำให้เงื่อนไขกรองกลายเป็นเทียบตัวแปรกับตัวเอง (จริงเสมอ) — ผลคือได้ข้อมูล**ทั้งโรงงาน**แทนที่จะกรองเฉพาะ Production 1 (พี่ A เป็นคนจับได้จากผลลัพธ์จริงว่า "มาทั้งโรงงานเลยครับ") แก้โดยเปลี่ยนชื่อตัวแปร local เป็น `$rowSection` (ชื่อไม่ชนกับ parameter อีก) → ทดสอบซ้ำด้วยข้อมูลจำลองยืนยันว่าไม่ทับกันแล้ว ก่อนให้พี่ A รันจริงอีกรอบจนถูกต้อง 100%
**บทเรียน:** ตัวแปร local ใน loop ที่มาจากการ "อ่านค่าที่ตรงกับชื่อ parameter" (เช่น อ่านค่า Section ของแถว ไปเทียบกับ parameter ชื่อ Section) ต้องตั้งชื่อให้ต่างชัดเจน (`$rowXxx`) เสมอ ห้ามใช้แค่ตัวพิมพ์เล็ก/ใหญ่ต่างกันเป็นตัวแยก

## 🖥️ เตรียมพร้อมสำหรับ PC/ผู้ใช้อื่น (น้องสารบัญ — 2569-09-04)

โปรเจกต์นี้พี่ A ทำให้ **น้องสารบัญ** ใช้งานจริง บนเครื่อง PC คนละเครื่อง คนละ Windows login กับพี่ A แต่จะเป็นน้องสารบัญใช้คนเดียวบน PC เครื่องนั้นเครื่องเดียว (ไม่ใช่ PC สาธารณะ/หลายคนใช้ร่วมกัน)

**สิ่งที่ไม่ต้องแก้อะไรเลย:** เว็บแอปเป็น Local-First IndexedDB ต่อ browser/ต่อเครื่องอยู่แล้ว (ดู CLAUDE.md) + `FileSystemFileHandle` ที่ปุ่ม Auto-Sync จำ ก็เป็น per-origin-per-browser อยู่แล้ว → ตรงกับโมเดล "1 คน 1 เครื่อง" ของน้องสารบัญพอดี ไม่ต้องเขียนโค้ดเว็บอะไรเพิ่มเพื่อรองรับหลายเครื่อง

**📖 ขั้นตอนติดตั้งแบบละเอียด (step-by-step) ย้ายไปอยู่ที่ `tools/README.md` แล้ว (ใหม่ 2569-09-04)** — เปิดไฟล์นั้นทำตามได้เลย ครอบคลุมทั้ง IT-checklist (สิทธิ์ Lotus Notes), การก็อปไฟล์ไปเครื่องใหม่, รัน setup scripts, ทดสอบรันจริง, จนถึงเชื่อมเว็บแอปกับไฟล์ CSV — สรุปสั้นๆ ที่ตกลงกันไว้แล้ว (อ้างอิงเร็วๆ ไม่ต้องเปิดไฟล์ก็ได้):
- Scheduled Task ตั้งแบบอัตโนมัติ (ไม่ใช่ให้น้องสารบัญกดเอง) — ยืนยันแล้ว
- `-Section` ใช้ `'Production 1'` default เดิมได้เลย (น้องสารบัญดูแลแผนกเดียวกับพี่ A) — ยืนยันแล้ว

**หมายเหตุความเสี่ยงข้อมูล:** เพราะเป็น local-first ต่อเครื่อง ถ้า browser ของน้องสารบัญมีปัญหา (ลบ profile, ลง Windows ใหม่ ฯลฯ) ข้อมูลใน IndexedDB ของเครื่องนั้นหายหมด — แต่เพราะยอด STOP ทั้งหมดมาจาก Lotus Notes sync อยู่แล้ว (ไม่ใช่กรอกมือ) กู้คืนได้ง่ายด้วยการรัน export ใหม่แล้วเลือกไฟล์ CSV ให้ sync ซ้ำ ความเสี่ยงจริงจึงต่ำกว่าที่คิด

## ✅ ทดสอบฝั่งเว็บแล้ว (2569-09-04, ผ่าน local server + Chrome automation)

ไฟล์ที่เขียนเสร็จ: `src/modules/fs-sync.js`, `src/modules/notes-bridge.js` (ใหม่ทั้งคู่), แก้ `app-core.js`/`ui-renderer.js`/`index.html` เพิ่ม handler+UI ตามแผนทุกจุด (ปุ่ม `#btnNotesSyncTrigger`, modal `#modalNotesSync`, เพิ่มคำอธิบายใน `#modalHelp` ด้วย)

**ทดสอบแล้วและผ่านทั้งหมด:**
- `NotesBridge.parseStopCsv()` — แถวปกติ/count ติดลบ/ชื่อว่าง/เดือนเกิน 12 → เก็บ warning ไม่ throw ถูกต้อง
- `NotesBridge.getPeriodFromRows()` — period เดียว, period ปนกัน (ใช้ตัวที่พบบ่อยสุด+log warning), array ว่าง→null ถูกต้องหมด
- `GeminiAiBridge.matchEmployeeByName()` กับข้อมูลจริงใน seed-data.json — ชื่อตรง (exact match) และชื่อที่ไม่มีในระบบ (employeeId:null) ถูกต้อง
- Flow เต็ม (parse → match → allMatched-check → upsert → re-render → toast) ด้วยข้อมูลจำลอง 2 เคส: **match ครบทุกแถว** (auto-save เงียบ, ยืนยันค่าเขียนลง IndexedDB จริง รอด reload) และ **match ไม่ครบ** (เด้ง review list ถูกต้อง พร้อม section badge + match-type badge)
- **Zero-fill (เพิ่ม 2569-09-04):** จำลอง CSV มีแค่ 2 คนจาก 31 คน → ยืนยันแล้วว่า 29 คนที่เหลือได้ zero-fill row (`isZeroFill:true`, count:0) ครบ, `allMatched` ยังเป็น `true` (ไม่บังคับ review เพิ่ม), บันทึกจริงลง IndexedDB แล้วตารางแสดง "0" ชัดเจน (ไม่ใช่ "–") ให้คนที่ไม่มี STOP เดือนนั้น, badge ในหน้า review แยกสีเทาถูกต้อง
- ไม่มี console error ใดๆ ตลอดการทดสอบ (มีแค่ warning เดิมของ Tailwind CDN ที่ไม่เกี่ยวข้อง)

**✅ ยืนยันแล้วจริงบนเครื่องน้องสารบัญ (2569-09-04):** `FsSync.setupAutoSync()` เลือกไฟล์จริงผ่าน native file picker ครั้งแรกสำเร็จ, sync เข้าหน้าเว็บสำเร็จ — จุดที่ automation เทสต์เองไม่ได้ก่อนหน้านี้ (native file picker) ผ่านการทดสอบจริงแล้วครบ

## Next steps

**โปรเจกต์เสร็จสมบูรณ์แล้ว — ไม่มีงานค้าง** ถ้าอยากเช็คละเอียดเพิ่มเติมแบบ optional (ไม่บังคับ):

1. Permission-expiry test ที่ยังไม่เคยลองโดยเฉพาะ (ปิด-เปิด browser จริงที่เครื่องน้องสารบัญ แล้วดูว่า badge ขึ้น `permission-needed` และกด "ซิงก์เดี๋ยวนี้" ขอสิทธิ์สำเร็จโดยไม่ต้องเลือกไฟล์ใหม่)
2. Verification checklist เต็มอยู่ในไฟล์ plan หัวข้อสุดท้าย ถ้าอยากเช็คละเอียดกว่านี้
3. เดือนถัดไป (day 5 close-out) รอดูว่า Scheduled Task ที่ตั้งไว้รันอัตโนมัติสำเร็จจริงไหม (เช็คจาก `export_log.txt` ที่เครื่องน้องสารบัญ)
