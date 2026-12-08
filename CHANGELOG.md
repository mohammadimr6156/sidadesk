# Changelog

All notable changes to **SidaDesk (سیدا دسک)** by **Mohammadrasoul Mohammadi (`mohammadimr6156`)** will be documented in this file.

---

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
