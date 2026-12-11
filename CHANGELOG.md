# Changelog

All notable changes to **SidaDesk (سیدا دسک)** by **Mohammadrasoul Mohammadi (`mohammadimr6156`)** will be documented in this file.

---

## [v2.4] - 2026-12-11
### Fixed
- **Direct Authoritative Sida `#/scoreClass` Non-Poodemani Sync (`unit-bridge.js`, `popup.js`, `audit-ui.js`):** `LOAD_ALL_SCHOOL_DATA` now also queries Sida's official Non-Poodemani grade-entry endpoint (`api/CourseGroup/GetCourseGroupByClassRoom`), merging exact server-side `scoreTypeId`, `courseFlagTypeId`, `groupTypeId`, `courseTypeId`, and `majorId` onto every course group and exposing `hasScoreClassWhitelist` (`__inScoreClassApi`) so Non-Poodemani score auditing checks the exact same courses as Sida's own `#/scoreClass` page.
- **Exact Live `scoreComputService.js` Mirror (`unit-bridge.js`):** upgraded `computeWeightsFallback` to match every branch of Sida's live `processCousreScore` (including `scoreTypeId = 2` two-grade courses such as `14011- هنر`, `11092- تربیت بدنی`, `99990- انضباط`, and `35121301- طراح سایت`, plus non-attendance `gt = 2, 4, 6, 8, 9` and term `pt = 2..6` rules), and prevented `isCourseInStaticPoodemani` from cross-major false positives on 5-digit general courses.

### Added
- **Transparent Period-Exclusion Summary (`popup.html`, `audit-ui.js`):** when checking continuous periods (`مستمر اول` / `مستمر دوم`), Non-Poodemani courses defined as two-grade / no-continuous (`scoreTypeId = 2`) in Sida are skipped instantly without unnecessary HTTP requests and summarized clearly in a dedicated info strip (`#scSkippedPolicyNote`) and live log entry.

### Changed
- Updated `VERSION`, `manifest.json`, `popup.html`, `popup.js`, `manage-ui.js`, `audit-ui.js`, `teacher-ui.js`, `score-engine.js`, `score-bridge.js`, `unit-bridge.js`, `write-guard.js`, `Install-SidaDesk.bat`, `README.md`, and `tests/test-runner.mjs` to `v2.4`.

## [v2.3] - 2026-12-10
### Added
- **Collapsible Teacher Cards in Score Control (`audit-ui.js`, `styles.css`):** in `تفکیک دبیر` mode across both Non-Poodemani and Poodemani score checkers, each teacher card now defaults to a clean **collapsed** state with a smooth animated chevron arrow beside the teacher's name. Clicking the header (or chevron / Enter / Space) toggles the nested class/course list open or closed, while the **«کپی»** button works independently without toggling expansion, and user-expanded cards remain open during incremental live scans.

### Changed
- Updated `VERSION`, `manifest.json`, `popup.html`, `popup.js`, `manage-ui.js`, `audit-ui.js`, `teacher-ui.js`, `score-engine.js`, `score-bridge.js`, `unit-bridge.js`, `write-guard.js`, `Install-SidaDesk.bat`, `README.md`, and `tests/test-runner.mjs` to `v2.3`.

## [v2.2] - 2026-12-10
### Added
- **Teacher-Grouped Score Reports (`درس / کلاس` ↔ `تفکیک دبیر`) (`popup.html`, `styles.css`, `audit-ui.js`):** added a 2-state pill switch in the results toolbar of both Non-Poodemani and Poodemani score checkers. Toggling to **`تفکیک دبیر`** instantaneously merges findings by teacher — displaying each teacher once with their total count badge, nested class/course issues underneath, and a one-click **«کپی»** button to copy a ready-to-send reminder for that teacher without re-scanning.

### Fixed
- **Vocational Course Safeguards & Full Sida `scoreTypeId` Fallback (`unit-bridge.js` & `audit-ui.js`):**
  - Backfills missing `cg.majorId` from matching `classRooms` prior to `CheckPoodemani`, `GetPoodemans`, and Static Tables checks.
  - Added a direct `computeWeightsFallback` mirror of Sida's `scoreComputService` inside `resolveApplicableNonPoodemaniSlots` so `scoreTypeId` rules (2, 3, 4, 5, etc.) remain accurate even when Sida has not lazy-loaded `scoreComputService`.
  - Added an `api/PoodemaniUnitSelection/GetPoodemaniCourseUnit` safeguard (`courseFlagTypeId >= 5`) for 6–10 digit vocational/competency courses (such as `35121301-طراح سایت`) to automatically exclude and promote them to Poodemani, plus clean diagnostic logging (`vocationalDiag`) in the live log drawer if any vocational course lacks Poodemani flags in Sida.

### Changed
- Updated `VERSION`, `manifest.json`, `popup.html`, `popup.js`, `manage-ui.js`, `audit-ui.js`, `teacher-ui.js`, `score-engine.js`, `score-bridge.js`, `unit-bridge.js`, `write-guard.js`, `Install-SidaDesk.bat`, `README.md`, and `tests/test-runner.mjs` to `v2.2`.

## [v2.1] - 2026-12-10
### Fixed
- **CourseId-Targeted Static Tables Sync (`unit-bridge.js` & `popup.js`):** `GetPoodemaniCourse` and `GetCourseAll` are now queried in targeted 25-course batches for the school's actual `courseId`s (plus per-major `{ id: majorId }` queries on `GetMajorCourseForGrid`), preventing pagination cutoffs from missing 8-digit vocational/competency courses (such as `35121301-طراح سایت`) and matching leading numeric codes from course titles as well.
- **Direct Poodemani Topics Safeguard (`unit-bridge.js` & `audit-ui.js`):** added a cached `getCoursePoodemaniTopics` check inside `GET_NON_POODEMANI_SCORES` so any course that has Poodemani topics in Sida is automatically excluded from Non-Poodemani auditing and promoted to the Poodemani list immediately.

### Changed
- Updated `VERSION`, `manifest.json`, `popup.html`, `popup.js`, `manage-ui.js`, `audit-ui.js`, `teacher-ui.js`, `score-engine.js`, `score-bridge.js`, `unit-bridge.js`, `write-guard.js`, `Install-SidaDesk.bat`, `README.md`, and `tests/test-runner.mjs` to `v2.1`.

## [v2.0] - 2026-12-10
### Fixed
- **Eliminated Static Tables Sync Timeout (`unit-bridge.js` & `popup.js`):** replaced the monolithic parallel 4-table fetch (and timeout-less `dataService.get` on `api/major/Get`) with sequential, school-major-filtered `SYNC_STATIC_TABLE_STEP` requests backed by `getHttpJson`/`postHttpJson` hard timeouts and live step-by-step progress logging (`[۱/۴]` to `[۴/۴]`), isolating per-table errors so sync completes cleanly in a few seconds.

### Changed
- Updated `VERSION`, `manifest.json`, `popup.html`, `popup.js`, `manage-ui.js`, `audit-ui.js`, `teacher-ui.js`, `score-engine.js`, `score-bridge.js`, `unit-bridge.js`, `write-guard.js`, `Install-SidaDesk.bat`, `README.md`, and `tests/test-runner.mjs` to `v2.0`.

## [v1.9] - 2026-12-10
### Added
- **Local Sida Static Tables Database (`بروزرسانی جداول ثابت سیدا` inside `⋮` menu):** 100% read-only extractor that pulls Sida's official static reference tables (`api/poodemaniCourse/GetPoodemaniCourse`, `api/Course/GetCourseAll`, `api/MajorCourse/GetMajorCourseForGrid`, and `api/major/Get`) and caches them locally in `chrome.storage.local` with update date and course counts, powering both Manager and Teacher roles.
- **Dual-Score Poodemani Auditing (`audit-ui.js` & `unit-bridge.js`):** detects 8-hour/dual-score vocational Poodemani courses that use both **`valMostamar`** (continuous 0–5 score, treating `0.001`/`0.01` as zero) and **`valPoodemani`**, auditing both components cleanly while automatically skipping non-attendance (`topicCourseGroupTypeId == 2`), absent (`mostamarAbsenceTypeId`/`shayestegiAbsenceTypeId > 1`), and previously passed (`isGhabool == 1`) students.

### Fixed
- **5-Source Poodemani & Shayestegi Classification (`unit-bridge.js` & `score-bridge.js`):** combines Sida's Static Tables DB (`GetPoodemaniCourse` + `courseFlagTypeId >= 5`), both mandatory & optional queries (`isOptionalCourse: false` & `true`) for `GetPoodemaniCourseGroupByClassRoom` and `GetShayestegiCourseGroupByClassRoom`, plus `CheckPoodemani` — eliminating leaks of vocational/competency courses (such as `35121301-طراح سایت`) into Non-Poodemani score reports.

### Changed
- Updated `VERSION`, `manifest.json`, `popup.html`, `popup.js`, `manage-ui.js`, `audit-ui.js`, `teacher-ui.js`, `score-engine.js`, `score-bridge.js`, `unit-bridge.js`, `write-guard.js`, `Install-SidaDesk.bat`, `README.md`, and `tests/test-runner.mjs` to `v1.9`.

## [v1.8] - 2026-12-10
### Fixed
- **Authoritative Poodemani Course Detection (`unit-bridge.js`):** added batched & cached per-course `api/CourseGroup/CheckPoodemani` verification during `LOAD_ALL_SCHOOL_DATA` plus an extra safeguard inside `GET_NON_POODEMANI_SCORES`, preventing technical/vocational Poodemani courses omitted by `GetPoodemaniCourseGroupByClassRoom` from ever leaking into Non-Poodemani score auditing.
- **Exact Sida Score Value Semantics in Non-Poodemani Auditor (`audit-ui.js` & `unit-bridge.js`):** aligned Manager-mode Non-Poodemani score classification with Sida's actual `GetCourseScoreByCourseGroupForScore` storage rules — `0` and `null`/empty are now properly flagged as **عدم ثبت نمره (missing)** instead of false zero scores, `0.01` is accurately flagged as **نمره صفر (0)** instead of decimal, and Sida special codes (`90`, `91`, `92`, `97`, `98`) plus `nimeh2` جاری (`groupModelTypeId` 2/3) are automatically excluded.

### Changed
- Updated `VERSION`, `manifest.json`, `popup.html`, `popup.js`, `manage-ui.js`, `audit-ui.js`, `teacher-ui.js`, `score-engine.js`, `score-bridge.js`, `unit-bridge.js`, `write-guard.js`, `Install-SidaDesk.bat`, `README.md`, and `tests/test-runner.mjs` to `v1.8`.

## [v1.7] - 2026-12-09
### Changed
- **Cleaner Main Workspace (Role Switch Moved Strictly to `⋮` Menu):** removed the middle role switcher bar from below the Sync Bar so primary tabs sit directly under the Sync Bar with zero visual clutter.
- **2-State Role Toggle Switch (`مدیر / معلم`) Inside `⋮` Menu:** replaced the text switch item with a sleek pill toggle switch matching the top-left Dry-Run switch style (`مدیر` in blue ↔ `معلم` in teal), persisted across sessions.
- Updated `VERSION`, `manifest.json`, `popup.html`, `styles.css`, `popup.js`, `manage-ui.js`, `audit-ui.js`, `teacher-ui.js`, `score-engine.js`, `score-bridge.js`, `unit-bridge.js`, `write-guard.js`, `Install-SidaDesk.bat`, `README.md`, and `tests/test-runner.mjs` to `v1.7`.

## [v1.6] - 2026-12-09
### Added
- **Integrated Dual-Role Workspace (`مدیریت مدرسه` ↔ `پنل دبیر (ثبت نمره)`):** merged all Teacher score-entry & score-checking capabilities directly into **SidaDesk** via a clean top Role Switcher bar (and quick switch in the `⋮` menu), persisted in `chrome.storage.local`:
  - **`ثبت نمرات` (`teacher-ui.js`, `score-engine.js`, `score-bridge.js`):** multi-class/course checklist with search, grade filter & tri-state master checkbox, period chips (`مستمر اول`..`شهریور`), strict integer 1–20 score generation (random with target average or fixed score), scope selector (`فقط بدون نمره` / `همه دانش‌آموزان فعال`), exact Sida `sumScore` & average preview, and safe `InserCourseScore` saving with automatic `FinalApprovalGrades` lock checks and preservation of absent/inactive/jari students.
  - **`بررسی نمرات`:** teacher-scoped score error auditor with icon chips (`بدون نمره`, `نمره صفر`, `نمره اعشاری`), live stats, error table, and UTF-8 BOM Excel CSV export.
- **Unified Top-Level Dry-Run Switch (`آزمایشی / ثبت واقعی`):** single switch in the top-left of the header controls dry-run vs. live mode across all mutating tabs in both Manager and Teacher roles, dynamically updating action button labels and colors and eliminating redundant per-tab dry-run checkboxes.
- **Bottom Collapsible Live Log Drawer:** replaced the header log button and right-hand log sidebar with a sleek bottom collapsible drawer above the footer featuring a rotating chevron and unread badge.
- **Modern `SD` Squircle Extension Icons:** regenerated `icons/icon16.png`, `icon48.png`, and `icon128.png` with a clean `#0d9488 → #0072ff` gradient squircle and crisp white `SD` monogram.

### Changed
- **Minimalist 3-Column Symmetric RTL Redesign:** aligned the header, light palette, typography, 2-sided Sync bar (`همگام‌سازی`), icon-driven error chips, and concise Persian labels to a unified clean design system using crisp stroke SVG icons everywhere (zero emojis).
- **Silent Automatic Sida Tab Discovery:** removed the manual Sida tab selector dropdown and refresh button; SidaDesk automatically detects the open `sida.medu.ir` tab in both Side Panel and Full-Page modes.
- Updated `content.js` (`SCORE_BRIDGE_CALL`), `Install-SidaDesk.bat`, `build-release.ps1`, `VERSION`, `manifest.json`, `popup.html`, `styles.css`, `popup.js`, `manage-ui.js`, `audit-ui.js`, `unit-bridge.js`, `write-guard.js`, `README.md`, and `tests/test-runner.mjs` to `v1.6`.

## [v1.5] - 2026-12-09
### Fixed
- **Eliminated Poodemani Score Audit Hangs (`unit-bridge.js`):** replaced hanging `dataService.post` calls in read-only Poodemani topic/score lookups with `$http.post(..., { timeout })` backed by a hard JS timeout race (`postHttpJson`), added `maxPages` and duplicate-page detection in `postKendoGrid`, and tightened `popupPoodemaniCourseTopic.js` URL extraction with an 8-second `AbortController` timeout.
- **Instant Stop & Incremental Live Results (`audit-ui.js`):** both Non-Poodemani and Poodemani score auditors now render findings live after each batch, show the exact course currently being inspected, lower Poodemani concurrency (`BATCH = 2`) to avoid ASP.NET session contention, and respond instantaneously to `⏹ توقف` while preserving collected findings and enabling CSV export.

### Changed
- **Comprehensive GitHub `README.md` Rewrite:** updated `README.md` completely for the latest 6-tab unified workflow, overview table, detailed feature guide (including two-stage health audit, dual Non-Poodemani/Poodemani score auditing, and safety guards), privacy overview, and installation/update steps.
- Updated `VERSION`, `manifest.json`, `popup.html`, `popup.js`, `manage-ui.js`, `audit-ui.js`, `unit-bridge.js`, `write-guard.js`, `Install-SidaDesk.bat`, and `tests/test-runner.mjs` to `v1.5`.

## [v1.4] - 2026-12-09
### Added
- **Separate Non-Poodemani & Poodemani Score Audit Sub-Tabs (`📊 کنترل نمرات`):**
  - **📝 نمرات غیرپودمانی:** audits strictly non-Poodemani courses via Sida's exact `api/courseScore/GetCourseScoreByCourseGroupForScore` (`shiftId: "1"/"2"`) reading `mostamar1`, `nimeh1`, `mostamar2`, `nimeh2`, automatically excluding absent/exempt (`absence1..4 > 1`), inactive (`studentStateTypeId` in `[2,4,6,7,11,12,13]`), term-2-only (`scoreTypeId == 3`), and no-continuous courses via Sida's native `scoreComputService` + editable keywords.
  - **🧩 نمرات پودمانی:** automatically identifies official Poodemani course groups via `api/CourseGroup/GetPoodemaniCourseGroupByClassRoom` (and `GetShayestegiCourseGroupByClassRoom`), provides **5 separate checkboxes (`پودمان ۱` to `پودمان ۵`)**, and audits exact `valPoodemani` scores via `api/TopicScore/GetCourseScoreByCourseGroupForPoodemani` (correctly treating `0.01` as zero and skipping `isGhabool == 1`, absent, and inactive students).
- Separate UTF-8 BOM CSV exports for both Non-Poodemani and Poodemani score reports.

### Changed
- Removed the decimal granularity dropdown; checking «نمره اعشاری (غیرصحیح)» now flags all non-integer decimal scores uniformly.
- Updated `VERSION`, `manifest.json`, `popup.html`, `popup.js`, `manage-ui.js`, `audit-ui.js`, `unit-bridge.js`, `write-guard.js`, `Install-SidaDesk.bat`, `README.md`, and `tests/test-runner.mjs` to `v1.4`.

## [v1.3] - 2026-12-09
### Fixed
- **Two-Stage Student Enrollment Cross-Verification (`🩺 وضعیت مدرسه`):** flagged students missing from a class's `GetCourseScoreByCourseGroup` list are now automatically cross-verified against their official individual unit selection (`GetStudentCourseScore`), eliminating false positives and clearly distinguishing courses registered under a **different class/group (`🔄 ثبت‌شده در گروه/کلاس دیگر`)** from genuinely missing courses (`❌ ندارد`) in both UI and CSV export.
- **Defensive Kendo Grid Pagination (`unit-bridge.js`):** fixed `postKendoGrid` pagination loop to advance by `parsed.items.length` until `allItems.length >= total`, preventing silent truncation if Sida caps server-side page sizes below the requested `take`.

### Changed
- Updated `VERSION`, `manifest.json`, `popup.html`, `popup.js`, `manage-ui.js`, `audit-ui.js`, `unit-bridge.js`, `write-guard.js`, `Install-SidaDesk.bat`, `README.md`, and `tests/test-runner.mjs` to `v1.3`.

## [v1.2] - 2026-12-09
### Added
- **Unified 6-Tab Workflow + 3-Dot Overflow Menu (`⋮`):** reorganized the entire workspace into 6 intuitive primary tabs (`📚 تعریف دروس`, `👨‍🏫 تخصیص معلم`, `✨ انتخاب واحد هوشمند`, `🗑️ حذف و ویرایش درس`, `📊 کنترل نمرات`, `🩺 وضعیت مدرسه`) with secondary tools (`🔍 اسکنر`, `⚡ اکسل`, `ℹ️ درباره`) neatly moved under the top-right `⋮` menu.
- **Single Unified School Data Loader:** load all classes, students, course groups, and teachers once at the top bar and share them across all tabs.
- **100% Safe Smart Additive-Only Unit Selection (`✨ انتخاب واحد هوشمند`):** selects classes via checklist and adds only missing class courses to each student without ever deleting existing courses or grades.
- **Smart Read-Only Grade Auditor (`📊 کنترل نمرات`):** simultaneous Period (`مستمر اول`, `ترم اول`, `مستمر دوم`, `ترم دوم`, `پودمان‌ها`) × Error (`عدم ثبت نمره`, `نمره صفر`, `نمره اعشاری`) checkboxes, automatic separation of Poodemani and no-continuous courses (e.g., تربیت بدنی / انضباط), teacher-first grouped reporting, and CSV export.
- **Full School Enrollment Completeness Audit (`🩺 وضعیت مدرسه`):** class-by-class check verifying every student has all defined class courses, highlighting exact missing courses with one-click jump to Smart Unit Selection and CSV export.
- **3-Tier Course Delete Safety & Scored-Grade Guards:** Tab 1 locks courses that already have enrolled students (redirecting to Tab 4), warns explicitly before deleting teacher-assigned courses, and Tab 4 highlights scored students (`⚠️ دارای نمره`) requiring typed confirmation (`حذف`) before force-deleting a scored course group.
- **Windows-Explorer-Style Tri-State Master Checkboxes**, standardized class naming (`[پایه] [رشته] ([کد])`), inline Persian guide boxes on every tab, and a **Collapsible Live Activity Log** (`📋 گزارش` with unread counter).

### Changed
- Replaced `unit-ui.js` with modular `manage-ui.js` (Tabs 1–4) and `audit-ui.js` (Tabs 5–6).
- Upgraded `unit-bridge.js` to `v1.2` with live score schema discovery (`scoreClassController.js` / `poodemaniScoreClassController.js`), course-kind classification, and enrollment/score badges.
- Updated `Install-SidaDesk.bat`, `build-release.ps1`, `manifest.json`, `write-guard.js`, `VERSION`, `README.md`, and `tests/test-runner.mjs` to `v1.2`.

## [v1.1] - 2026-12-08
### Added
- Quick Windows installation and update helper (`Install-SidaDesk.bat`) that installs runtime files into `%LOCALAPPDATA%\SidaDesk`, copies the folder path to clipboard, and opens `chrome://extensions`.
- Automated release packager (`build-release.ps1`) generating clean production ZIP archives (`Windows` for GitHub Releases and `ChromeWebStore` restricted strictly to `*://*.medu.ir/*`).
- Bilingual Privacy Policy (`PRIVACY.md`) for user transparency and future Chrome Web Store review readiness.
### Changed
- Updated `.gitignore`, `manifest.json`, `popup.html`, `popup.js`, `unit-bridge.js`, `write-guard.js`, `VERSION`, and `README.md` to v1.1.

## [v1.0] - 2026-12-08
### Added
- Initial public release of **SidaDesk (سیدا دسک)** Chrome Extension (Manifest V3) — 100% local workspace for managing the Iranian Ministry of Education Sida portal (`sida.medu.ir`).
- Full-Page Dashboard mode (`⛶ صفحه کامل`) with responsive 2-column desktop layout alongside Side Panel mode.
- **Smart Management Dashboard (`📘 مدیریت`):**
  - Course-Centric Student Enrollment Manager (add/remove students for a single course group without affecting other courses or grades + Safe Force-Delete CourseGroup).
  - Teacher-Centric Course Assignment & Unassign Manager (with automatic `ValidationForChengeTeacher` check).
  - Bulk Initial Class Approved Courses Setup (`AddCourseGroup` / `DeleteCourseGroup`).
  - Read-Only School Health Audit (unassigned courses detection and UTF-8 BOM CSV exports).
- **Bulk Unit Selection Suite (`🎓 انتخاب واحد`):** student-centric bulk add/delete with `HasFinal` final-exam protection, Poodemani & Yadgiri bulk unit selection, school-wide auto unit selection, CSV/Excel student ID import, and default-ON Dry-Run simulation.
- **Read-Only Deep Sida Scanner (`🔍 اسکنر`):** AngularJS 1.x `$rootScope.menuItems` & `$route`/`$state` introspection, static controller & template extraction, DOM Diff submenu crawler, MAIN-world Write-Block Guard, and automatic token redaction.
- **Local CSV/Excel Batch Automator (`⚡ اکسل`):** zero-dependency UTF-8/Windows-1256 CSV & native `.xlsx` parser, `MutationObserver` automation engine, configurable `selectors.js`, and interactive Selector Picker.
- **About Tab (`ℹ️ درباره`):** project purpose, developer attribution (**Mohammadrasoul Mohammadi**), email, GitHub repository link, and MIT license info.
