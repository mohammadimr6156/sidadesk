# Changelog

All notable changes to **SidaDesk (سیدا دسک)** by **Mohammadrasoul Mohammadi (`mohammadimr6156`)** will be documented in this file.

---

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
