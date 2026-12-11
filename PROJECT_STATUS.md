# PROJECT_STATUS.md — Lucky Draw 0–50 (Starter Kit Standard v2.1)

## [DONE] v1.3.0 — Employee CRUD (Add 1, Edit, Delete with Audit Trail)
- **Date:** 2026-12-11
- **Highlights:**
  - **Backend GAS (`Code.gs`, `AdminDataService.gs`):** Added `updateEmployee` and `deleteEmployee` actions under `LockService`, blocking mutations on already-played employees (`ERR_ALREADY_PLAYED`), preventing duplicate names, and logging deleted employee snapshots to `System_Logs`.
  - **Frontend (`admin.html`, `js/admin-restrictions.js`, `js/config.js`):** Added "+ เพิ่มพนักงาน 1 คน" modal, per-row "แก้ไข" modal (with excluded-tier checkboxes), and confirmed "ลบ" button (locked automatically once an employee has played).
  - **Cache-Busting:** Bumped frontend assets to `?v=1.3.0` (`APP_VERSION = 1.3.0`).

## [DONE] v1.2.0 — Excluded Prize Tiers & Smart Reservation Engine
- **Date:** 2026-12-11
- **Highlights:**
  - **Schema Extension (Backward-Compatible):** Appended optional column `L` (`excluded_tiers`) to `Employees` (auto-created by GAS on save/import; blank = eligible for all tiers).
  - **Smart Reservation Engine (`backend_gas/DrawService.gs`):** Exact Bipartite Matching (Kuhn's DFS) guarantees zero constraint violations and zero pool starvation (`ERR_POOL_EMPTY`) in `MODE_2_UNIQUE` + `PRIZES_ONLY` regardless of play order.
  - **Admin Restriction Editor (`js/admin-restrictions.js` + `updateEmployeeRestrictions` API):** Per-employee checkboxes for excluded tiers, live Feasibility Validator banner, plus optional 4th column in Excel/CSV upload & template (`js/admin-employees.js`).
  - **Cache-Busting:** Bumped frontend assets to `?v=1.2.0` (`APP_VERSION = 1.2.0`).

## [DONE] v1.1.0 — Bundled Upgrade Release (0–50 Range, Privacy Autocomplete, Server Logout, File Upload, Branding)
- **Date:** 2026-12-11
- **Spec Reference:** `DOC-ENG-LD-001` v1.4 + User Enhancement Package v1.1.0
- **Database Reference:** `Lucky_Draw_0_100_DB` (Google Sheets — 5 tabs)
- **GAS Deployment Version:** Pending New Version deployment for v1.1.0 backend changes (see checklist below)

### Highlights Added in v1.1.0
- **Dynamic Number Range (`0–50` Default):** Added `max_number` config (default `50`, configurable `10–100` in Admin Settings) across `SheetRepo.gs`, `DrawService.gs`, `AdminService.gs`, `AdminDataService.gs`, `player.js`, `admin.js`, and `admin-prizes.js`.
- **Privacy Autocomplete (Min 2 Chars):** Disabled blank-focus listing; enforces >= 2 typed characters on both client (`player.js`) and server (`DrawService.gs`).
- **Admin Security Hardening:** Added `adminLogout` GAS action (revokes token in `CacheService` immediately), Logout button on `report.html`, and 15-minute Idle Auto-Logout guard (`Api.createIdleGuard`) on both `admin.html` and `report.html`.
- **Excel/CSV Employee Upload (`js/admin-employees.js`):** Supports `.xlsx`/`.xls`/`.csv` upload with live preview, downloadable `.xlsx` template, and Append or Replace mode (Replace auto-clones `BKP_EMP_IMPORT_*` backup first and blocks if round has started).
- **Corporate Branding & Greeting:** Saved logo at `assets/logo.png` (swappable for other companies), placed on `index.html`, `admin.html`, `report.html` + A4 print header, and added `"ขอให้มีความสุขกับของขวัญวันนี้"` to Landing Page & Result Box.
- **Cache-Busting & SemVer Guard:** Bumped all local CSS/JS references to `?v=1.1.0`, fixed `js/api.js` version check to use SemVer (`server > client` only, preventing false refresh prompts), and added `.gitignore` for safe Public GitHub Pages deployment.

## [DONE] v1.0.0 — Initial Full-Stack Build (Profile A: Zero-Build + GAS)
- **Date:** 2026-12-11
- **Spec Reference:** `DOC-ENG-LD-001` v1.4 (Google Doc)
- **Database Reference:** `Lucky_Draw_0_100_DB` (Google Sheets — 5 tabs: `Config`, `Prizes`, `Employees`, `Draw_Logs`, `System_Logs`)
- **GAS Deployment Version:** v1 (Web App connected in `js/config.js`)

### Delivered Files
- **Frontend HTML:**
  - `index.html` — หน้าพนักงาน (Stateless, Autocomplete, 5s Number Roller, Recovery)
  - `admin.html` — หน้าผู้ดูแลระบบ (PIN Gate, KPI Dashboard, Settings/Theme, Prize Quota + Auto-Assign, Employee Import, Two-Factor Safe Reset)
  - `report.html` — หน้ารายงานแจ้งกรรมการ (Summary Cards, Filters, A4 Print + ช่องลงนาม, Export CSV UTF-8 BOM & Excel `.xlsx`)
- **Frontend CSS & Modular JS (`window.LuckyApp`):**
  - `css/style.css` — Clean 60-30-10, TH Sarabun, Fluid `clamp()`, Festival CSS vars, `@media print` A4
  - `js/config.js` — SSOT (`APP_VERSION`, `API_URL`, `ACTIONS`, `THEMES`)
  - `js/api.js` — `fetch()` (`text/plain;charset=utf-8`), 30s timeout, offline guard, version check, CSV UTF-8 BOM
  - `js/theme-festival.js` — Pure CSS3 + HTML5 Canvas (Thailand timezone auto-detection + Manual Override + celebration burst + `prefers-reduced-motion` + print safe)
  - `js/player.js` — Stateless player flow + recovery via `requestId`
  - `js/admin.js` — Admin auth, live sync, config, employee import, safe reset, unsaved changes guard
  - `js/admin-prizes.js` — Prize quota builder, Quota Validator, auto-assign 0–100, manual number mappings
  - `js/report.js` — Committee report, dynamic filters, A4 print & CSV/Excel export
- **Backend Google Apps Script (`backend_gas/`):**
  - `backend_gas/Code.gs` — `doGet`/`doPost` entry points & 12-action router
  - `backend_gas/SheetRepo.gs` — Repository, schema normalizer, SHA-256, CacheService presence, audit logs
  - `backend_gas/DrawService.gs` — Health check, autocomplete, verification, locked atomic `spinDraw`
  - `backend_gas/AdminService.gs` — PIN auth (CacheService session token), dashboard/report snapshot, config, two-factor backup reset
  - `backend_gas/AdminDataService.gs` — Prize mappings, quota auto-assign 0–100, employee import
- **Verification Tooling:**
  - `audit-rules.ps1` — Automated Standards v2.1 Verification Gate

## Schema & API Contract Lock
- **Sheets Schema (Unchanged 100% Backward Compatible):**
  - `Config`: `key | value | description | updated_at`
    - Required key to add in `Config`: `admin_pin_hash` = `2681f1a7db72deac6145e13463a2308418952c625b3b79be9d17ff2a14660931`
  - `Prizes`: `id | number_value | prize_name | prize_tier | is_drawn | drawn_by_emp_id | drawn_at | created_at | updated_at` (auto-parses monetary value from `prize_name`, supports optional future `prize_amount` column appended on the right)
  - `Employees`: `id | full_name | normalized_name | department | has_played | drawn_number | prize_won | played_at | request_id | created_at | updated_at`
  - `Draw_Logs`: `id | emp_id | full_name | drawn_number | prize_won | game_mode | request_id | client_info | created_at`
  - `System_Logs`: `id | level | action | message | meta_json | created_at`
- **12 API Actions (`doPost` JSON via `text/plain;charset=utf-8`):**
  `pingHealth`, `searchEmployees`, `checkEmployee`, `spinDraw`, `adminVerify`, `getAdminDashboard`, `getSummaryReport`, `updateConfig`, `savePrizeMappings`, `savePrizeSettings`, `importEmployees`, `resetRoundWithBackup`

## [KNOWN ISSUES]
- None currently. Ready for live smoke test & GitHub Pages/Netlify hosting.

## [NEXT STEP] — v1.1.0 Bundled Release Deployment Checklist
1. **อัปเดตโค้ด GAS ทั้ง 5 ไฟล์** (`Code.gs`, `SheetRepo.gs`, `DrawService.gs`, `AdminService.gs`, `AdminDataService.gs`) ใน Apps Script ของ `Lucky_Draw_0_100_DB`
2. **Deploy New Version:** ไปที่ **Deploy > Manage deployments > รูปดินสอ (Edit) > Version: New version > Deploy** (URL `/exec` เดิมจะอัปเดตอัตโนมัติ ไม่ต้องแก้ `js/config.js`)
3. **ปรับเลขรางวัลให้อยู่ในช่วง 0–50:** เข้า `admin.html` -> แท็บ **ตั้งค่าระบบ** (ตรวจว่า `max_number = 50` แล้วกดบันทึก) -> แท็บ **จัดการรางวัล & โควตา** -> กด **"สุ่มจับคู่เลข 0–50 อัตโนมัติและบันทึก"** 1 ครั้ง เพื่อเปลี่ยนเลขรางวัลเดิมที่เกิน 50 (`55, 63, 77, 81, 88, 94`) ให้อยู่ในช่วง `0–50` ทั้งหมด
4. **ตั้งค่า `app_version` ในแท็บ `Config` เป็น `1.1.0`** เพื่อให้ Version Check ตรงกับ Frontend `v1.1.0`
5. **ตรวจสอบ Live Smoke Tests:** พิมพ์ 1 ตัวอักษรไม่ขึ้นชื่อ / 2 ตัวอักษรขึ้นชื่อ, ทดสอบอัปโหลดไฟล์ Excel Template, ทดสอบ Logout + Idle Guard, ตรวจโลโก้บนหน้าเว็บและ Print Preview A4
