/**
 * SidaDesk — Smart School Management Dashboard Controller (v1.7)
 * 4 Sub-Views:
 * 1. Course-Centric Student Enrollment Manager (modify ONLY 1 course without touching other courses/scores + Safe Force-Delete)
 * 2. Teacher-Centric Course Assignment & Unassign Manager
 * 3. Bulk Initial Class Approved Courses Setup
 * 4. Read-Only School Health Audit (Unassigned Courses & CSV Exports)
 */
(function () {
  'use strict';

  const panel = window.SidaDeskPanel;
  if (!panel) return;

  const els = {
    mgmtSchoolBadge: document.getElementById('mgmtSchoolBadge'),
    mgmtLoadAllBtn: document.getElementById('mgmtLoadAllBtn'),

    // Sub-tab buttons & panels
    mgmtSubCourseBtn: document.getElementById('mgmtSubCourseBtn'),
    mgmtSubTeacherBtn: document.getElementById('mgmtSubTeacherBtn'),
    mgmtSubClassBtn: document.getElementById('mgmtSubClassBtn'),
    mgmtSubHealthBtn: document.getElementById('mgmtSubHealthBtn'),
    mgmtPanelCourse: document.getElementById('mgmtPanelCourse'),
    mgmtPanelTeacher: document.getElementById('mgmtPanelTeacher'),
    mgmtPanelClass: document.getElementById('mgmtPanelClass'),
    mgmtPanelHealth: document.getElementById('mgmtPanelHealth'),

    // 1. Course-Centric
    ccDiffBadge: document.getElementById('ccDiffBadge'),
    ccClassSelect: document.getElementById('ccClassSelect'),
    ccCourseGroupSelect: document.getElementById('ccCourseGroupSelect'),
    ccDetailsBox: document.getElementById('ccDetailsBox'),
    ccCourseMeta: document.getElementById('ccCourseMeta'),
    ccScopeSelect: document.getElementById('ccScopeSelect'),
    ccStudentSearch: document.getElementById('ccStudentSearch'),
    ccSelectAllBtn: document.getElementById('ccSelectAllBtn'),
    ccDeselectAllBtn: document.getElementById('ccDeselectAllBtn'),
    ccResetOriginalBtn: document.getElementById('ccResetOriginalBtn'),
    ccEnrolledStats: document.getElementById('ccEnrolledStats'),
    ccStudentChecklist: document.getElementById('ccStudentChecklist'),
    ccDryRunCheck: document.getElementById('ccDryRunCheck'),
    ccDelayInput: document.getElementById('ccDelayInput'),
    ccApplyBtn: document.getElementById('ccApplyBtn'),
    ccPauseBtn: document.getElementById('ccPauseBtn'),
    ccStopBtn: document.getElementById('ccStopBtn'),
    ccProgressFill: document.getElementById('ccProgressFill'),
    ccForceDeleteGroupBtn: document.getElementById('ccForceDeleteGroupBtn'),

    // 2. Teacher-Centric
    tcDiffBadge: document.getElementById('tcDiffBadge'),
    tcTeacherSearch: document.getElementById('tcTeacherSearch'),
    tcTeacherSelect: document.getElementById('tcTeacherSelect'),
    tcWorkspace: document.getElementById('tcWorkspace'),
    tcTeacherMeta: document.getElementById('tcTeacherMeta'),
    tcClassFilter: document.getElementById('tcClassFilter'),
    tcOnlyUnassignedCheck: document.getElementById('tcOnlyUnassignedCheck'),
    tcCourseSearch: document.getElementById('tcCourseSearch'),
    tcResetBtn: document.getElementById('tcResetBtn'),
    tcAssignedCountBadge: document.getElementById('tcAssignedCountBadge'),
    tcCourseChecklist: document.getElementById('tcCourseChecklist'),
    tcDryRunCheck: document.getElementById('tcDryRunCheck'),
    tcApplyBtn: document.getElementById('tcApplyBtn'),

    // 3. Class Approved Courses Setup
    csDiffBadge: document.getElementById('csDiffBadge'),
    csClassSelect: document.getElementById('csClassSelect'),
    csWorkspace: document.getElementById('csWorkspace'),
    csClassMeta: document.getElementById('csClassMeta'),
    csGroupTypeSelect: document.getElementById('csGroupTypeSelect'),
    csGroupCodeInput: document.getElementById('csGroupCodeInput'),
    csCourseSearch: document.getElementById('csCourseSearch'),
    csSelectAllBtn: document.getElementById('csSelectAllBtn'),
    csResetBtn: document.getElementById('csResetBtn'),
    csCountBadge: document.getElementById('csCountBadge'),
    csCourseChecklist: document.getElementById('csCourseChecklist'),
    csDryRunCheck: document.getElementById('csDryRunCheck'),
    csApplyBtn: document.getElementById('csApplyBtn'),

    // 4. Health Audit
    hlStatStudents: document.getElementById('hlStatStudents'),
    hlStatClasses: document.getElementById('hlStatClasses'),
    hlStatGroups: document.getElementById('hlStatGroups'),
    hlStatNoTeacher: document.getElementById('hlStatNoTeacher'),
    hlExportNoTeacherBtn: document.getElementById('hlExportNoTeacherBtn'),
    hlExportAllGroupsBtn: document.getElementById('hlExportAllGroupsBtn'),
    hlNoTeacherList: document.getElementById('hlNoTeacherList')
  };

  const state = {
    loaded: false,
    userContext: {},
    gradeTypes: [],
    groupTypes: [],
    classRooms: [],
    students: [],
    allCourseGroups: [],
    teachers: [],

    // Course-centric state
    ccActiveClass: null,
    ccClassGroups: [],
    ccActiveGroup: null,
    ccOriginalEnrolledIds: new Set(),
    ccScoredStudentIds: new Set(),
    ccCheckedStudentIds: new Set(),
    ccRunning: false,
    ccPaused: false,
    ccStopped: false,
    ccPauseResolver: null,

    // Teacher-centric state
    tcActiveTeacher: null,
    tcOriginalGroupIds: new Set(),
    tcCheckedGroupIds: new Set(),
    tcRunning: false,

    // Class-setup state
    csActiveClass: null,
    csApprovedCourses: [],
    csExistingByCourseId: new Map(), // courseId -> courseGroup
    csOriginalCourseIds: new Set(),
    csCheckedCourseIds: new Set(),
    csRunning: false
  };

  /* ===================== HELPERS ===================== */

  function switchSub(name) {
    const subs = [
      { key: 'course', btn: els.mgmtSubCourseBtn, panel: els.mgmtPanelCourse },
      { key: 'teacher', btn: els.mgmtSubTeacherBtn, panel: els.mgmtPanelTeacher },
      { key: 'classSetup', btn: els.mgmtSubClassBtn, panel: els.mgmtPanelClass },
      { key: 'health', btn: els.mgmtSubHealthBtn, panel: els.mgmtPanelHealth }
    ];
    for (const s of subs) {
      const active = s.key === name;
      s.btn.classList.toggle('active', active);
      s.panel.classList.toggle('hidden', !active);
    }
  }

  function norm(v) {
    return window.SidaFileParser.normalizeForMatch(v || '');
  }

  function gradeTitle(gid) {
    const g = state.gradeTypes.find((x) => Number(x.id ?? x.value) === Number(gid));
    return g ? g.title || g.text || String(gid) : String(gid || '');
  }

  function studentName(s) {
    return `${s.studentFirstName || s.firstName || ''} ${s.studentLastName || s.lastName || ''}`.trim() || String(s.studentId);
  }

  function teacherName(t) {
    return `${t.personelFirstName || t.name || ''} ${t.personelLastName || t.lName || ''}`.trim() || String(t.personelId || t.id);
  }

  function cgTeacherDisplay(cg) {
    const full = `${cg.name || cg.personelFirstName || ''} ${cg.lName || cg.personelLastName || ''}`.trim();
    return full || '';
  }

  function cgHasTeacher(cg) {
    return Boolean(cg.personelId || cg.schoolPersonelId || cg.SchoolPersonelId || cgTeacherDisplay(cg));
  }

  function cgBelongsToTeacher(cg, teacher) {
    if (!teacher) return false;
    if (cg.personelId && teacher.personelId && Number(cg.personelId) === Number(teacher.personelId)) return true;
    const cgSpId = cg.schoolPersonelId || cg.SchoolPersonelId;
    if (cgSpId && teacher.id && Number(cgSpId) === Number(teacher.id)) return true;
    return false;
  }

  function cgMatchesClass(cg, cls) {
    if (!cls) return true;
    if (cg.classRoomId && Number(cg.classRoomId) === Number(cls.id)) return true;
    const clsCode = String(cls.classRoomCode || cls.code || '');
    if (clsCode && cg.compelexTitle && String(cg.compelexTitle).includes(clsCode)) return true;
    if (clsCode && cg.groupCode && String(cg.groupCode) === clsCode && Number(cg.gradeTypeId) === Number(cls.gradeTypeId)) return true;
    return false;
  }

  async function sleepInterruptible(ms, checkStop, waitPause) {
    let elapsed = 0;
    while (elapsed < ms) {
      if (checkStop()) return;
      await waitPause();
      if (checkStop()) return;
      const step = Math.min(100, ms - elapsed);
      await new Promise((r) => setTimeout(r, step));
      elapsed += step;
    }
  }

  /* ===================== LOAD ALL SCHOOL DATA ===================== */

  async function loadAllSchoolData() {
    const tab = await panel.checkActiveTabConnection();
    if (!tab) {
      panel.appendLog('error', 'اتصال به تب سیدا برقرار نشد. لطفاً تب سیدا را باز کنید.');
      return;
    }

    els.mgmtLoadAllBtn.disabled = true;
    els.mgmtLoadAllBtn.textContent = '⏳ در حال بارگذاری کامل اطلاعات مدرسه...';
    panel.appendLog('info', 'در حال دریافت هم‌زمان کلاس‌ها، درس‌گروه‌ها، دبیران و دانش‌آموزان از سیدا...');

    try {
      const res = await panel.sendUnitBridgeCommand(tab.id, 'LOAD_ALL_SCHOOL_DATA', {}, 45000);
      state.loaded = true;
      state.userContext = res.userContext || {};
      state.gradeTypes = res.gradeTypes || [];
      state.groupTypes = res.groupTypes || [];
      state.classRooms = res.classRooms || [];
      state.students = res.students || [];
      state.allCourseGroups = res.allCourseGroups || [];
      state.teachers = res.teachers || [];

      const uc = state.userContext;
      els.mgmtSchoolBadge.textContent = uc.schoolTitle
        ? `${uc.schoolTitle} (${uc.timeYearTypeTitle || ''})`
        : `${state.classRooms.length} کلاس | ${state.students.length} دانش‌آموز`;

      populateClassDropdowns();
      populateTeacherDropdown();
      renderHealthAudit();

      panel.appendLog(
        'success',
        `اطلاعات مدرسه بارگذاری شد: ${state.students.length} دانش‌آموز، ${state.classRooms.length} کلاس، ${state.allCourseGroups.length} درس‌گروه و ${state.teachers.length} دبیر.`
      );
    } catch (err) {
      panel.appendLog('error', `خطا در بارگذاری اطلاعات مدرسه: ${err.message}`);
    } finally {
      els.mgmtLoadAllBtn.disabled = false;
      els.mgmtLoadAllBtn.textContent = '🔄 بروزرسانی کامل اطلاعات مدرسه از سیدا';
    }
  }

  function populateClassDropdowns() {
    const buildClassOptions = (selectEl, placeholder, includeAllOption = false) => {
      selectEl.innerHTML = `<option value="">${placeholder}</option>`;
      if (includeAllOption) {
        const allOpt = document.createElement('option');
        allOpt.value = '__ALL__';
        allOpt.textContent = 'همه کلاس‌های مدرسه';
        selectEl.appendChild(allOpt);
      }
      for (const cls of state.classRooms) {
        const opt = document.createElement('option');
        opt.value = String(cls.id);
        const label = cls.title || cls.name || cls.classRoomCode || cls.code || `کلاس ${cls.id}`;
        const gTitle = cls.gradeTypeTitle || (cls.gradeTypeId ? gradeTitle(cls.gradeTypeId) : '');
        const mTitle = cls.majorTitle ? ` (${cls.majorTitle})` : '';
        opt.textContent = gTitle ? `${label} — پایه ${gTitle}${mTitle}` : `${label}${mTitle}`;
        selectEl.appendChild(opt);
      }
      selectEl.disabled = false;
    };

    buildClassOptions(els.ccClassSelect, '-- انتخاب کلاس --', true);
    buildClassOptions(els.csClassSelect, '-- انتخاب کلاس --', false);
    buildClassOptions(els.tcClassFilter, 'همه کلاس‌ها', false);
  }

  /* ===================== 1. COURSE-CENTRIC STUDENT MANAGER ===================== */

  function onCcClassChange() {
    const val = els.ccClassSelect.value;
    state.ccActiveClass = val && val !== '__ALL__' ? state.classRooms.find((c) => String(c.id) === val) : null;
    state.ccActiveGroup = null;
    els.ccDetailsBox.classList.add('hidden');

    if (!val) {
      els.ccCourseGroupSelect.innerHTML = '<option value="">-- ابتدا کلاس را انتخاب کنید --</option>';
      els.ccCourseGroupSelect.disabled = true;
      return;
    }

    state.ccClassGroups =
      val === '__ALL__'
        ? state.allCourseGroups.slice()
        : state.allCourseGroups.filter((cg) => cgMatchesClass(cg, state.ccActiveClass));

    els.ccCourseGroupSelect.innerHTML = '<option value="">-- انتخاب درس‌گروه --</option>';
    for (const cg of state.ccClassGroups) {
      const opt = document.createElement('option');
      opt.value = String(cg.id);
      const tName = cgTeacherDisplay(cg) || 'بدون معلم';
      const title = cg.title || cg.courseTitle || `درس ${cg.courseId}`;
      const clsTxt = cg.compelexTitle ? ` | ${cg.compelexTitle}` : '';
      opt.textContent = `${title}${clsTxt} — ${tName}`;
      els.ccCourseGroupSelect.appendChild(opt);
    }
    els.ccCourseGroupSelect.disabled = false;
  }

  function getCcEligibleStudents() {
    const scope = els.ccScopeSelect.value;
    const q = norm(els.ccStudentSearch.value);
    const cls = state.ccActiveClass;
    const cg = state.ccActiveGroup;

    return state.students.filter((s) => {
      const sid = String(s.studentId);
      const isEnrolled = state.ccOriginalEnrolledIds.has(sid);

      // Always keep already-enrolled students visible regardless of class filter so user can uncheck them!
      if (!isEnrolled) {
        if (scope === 'class' && cls) {
          const sameClassId = s.classRoomId && Number(s.classRoomId) === Number(cls.id);
          const sameClassCode = cls.code && s.classRoomCode && String(s.classRoomCode) === String(cls.code);
          const fallbackGradeMajor =
            !s.classRoomId &&
            !s.classRoomCode &&
            Number(s.gradeTypeId) === Number(cls.gradeTypeId) &&
            (!cls.majorId || Number(s.majorId) === Number(cls.majorId));
          if (!sameClassId && !sameClassCode && !fallbackGradeMajor) return false;
        } else if (scope === 'gradeMajor' && (cls || cg)) {
          const gId = (cls && cls.gradeTypeId) || (cg && cg.gradeTypeId);
          const mId = (cls && cls.majorId) || (cg && cg.majorId);
          if (gId && Number(s.gradeTypeId) !== Number(gId)) return false;
          if (mId && Number(s.majorId) !== Number(mId)) return false;
        }
      }

      if (q) {
        const hay = norm(`${s.studentId} ${s.studentFirstName} ${s.studentLastName} ${s.studentFatherName}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function computeCcDiff() {
    const toAdd = [];
    const toRemove = [];
    for (const sid of state.ccCheckedStudentIds) {
      if (!state.ccOriginalEnrolledIds.has(sid)) toAdd.push(sid);
    }
    for (const sid of state.ccOriginalEnrolledIds) {
      if (!state.ccCheckedStudentIds.has(sid)) toRemove.push(sid);
    }
    return { toAdd, toRemove };
  }

  function updateCcSummaryUI() {
    const { toAdd, toRemove } = computeCcDiff();
    els.ccEnrolledStats.textContent = `${state.ccCheckedStudentIds.size} تیک (قبلاً ${state.ccOriginalEnrolledIds.size})`;

    if (toAdd.length === 0 && toRemove.length === 0) {
      els.ccDiffBadge.className = 'state-badge state-idle';
      els.ccDiffBadge.textContent = 'بدون تغییر';
      els.ccApplyBtn.disabled = true;
    } else {
      els.ccDiffBadge.className = 'state-badge state-running';
      els.ccDiffBadge.textContent = `+${toAdd.length} افزودن | -${toRemove.length} حذف`;
      els.ccApplyBtn.disabled = state.ccRunning;
    }

    els.ccPauseBtn.disabled = !state.ccRunning;
    els.ccStopBtn.disabled = !state.ccRunning;
    els.ccPauseBtn.textContent = state.ccPaused ? '▶ ادامه' : '⏸ توقف موقت';
    els.ccForceDeleteGroupBtn.disabled = state.ccRunning || !state.ccActiveGroup;
  }

  function renderCcStudentList() {
    const list = getCcEligibleStudents();
    // Sort: currently enrolled first, then by last name
    list.sort((a, b) => {
      const aEn = state.ccOriginalEnrolledIds.has(String(a.studentId)) ? 0 : 1;
      const bEn = state.ccOriginalEnrolledIds.has(String(b.studentId)) ? 0 : 1;
      if (aEn !== bEn) return aEn - bEn;
      return String(a.studentLastName || '').localeCompare(String(b.studentLastName || ''), 'fa');
    });

    els.ccStudentChecklist.innerHTML = '';
    if (!list.length) {
      els.ccStudentChecklist.innerHTML = '<div class="helper-note" style="text-align:center;padding:12px;">دانش‌آموزی یافت نشد. می‌توانید دامنه بالا را روی «همه دانش‌آموزان پایه و رشته» قرار دهید.</div>';
      updateCcSummaryUI();
      return;
    }

    const frag = document.createDocumentFragment();
    for (const s of list) {
      const sid = String(s.studentId);
      const wasEnrolled = state.ccOriginalEnrolledIds.has(sid);
      const hasScore = state.ccScoredStudentIds.has(sid);

      const row = document.createElement('label');
      row.className = 'check-row';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = state.ccCheckedStudentIds.has(sid);
      cb.addEventListener('change', () => {
        if (cb.checked) state.ccCheckedStudentIds.add(sid);
        else state.ccCheckedStudentIds.delete(sid);
        updateCcSummaryUI();
      });

      const body = document.createElement('div');
      body.className = 'check-row-body';

      const title = document.createElement('span');
      title.className = 'check-row-title';
      title.textContent = `${studentName(s)} (${sid})`;

      const statusPill = document.createElement('span');
      statusPill.className = `row-pill ${wasEnrolled ? 'pill-enrolled' : 'pill-not-enrolled'}`;
      statusPill.textContent = wasEnrolled ? 'ثبت‌شده' : 'ثبت‌نشده';
      title.appendChild(statusPill);

      if (hasScore) {
        const scPill = document.createElement('span');
        scPill.className = 'row-pill pill-scored';
        scPill.textContent = 'دارای نمره';
        title.appendChild(scPill);
      }

      const sub = document.createElement('span');
      sub.className = 'check-row-sub';
      sub.textContent = `پایه ${gradeTitle(s.gradeTypeId)} | ${s.majorTitle || '-'} | پدر: ${s.studentFatherName || '-'}`;

      body.appendChild(title);
      body.appendChild(sub);
      row.appendChild(cb);
      row.appendChild(body);
      frag.appendChild(row);
    }

    els.ccStudentChecklist.appendChild(frag);
    updateCcSummaryUI();
  }

  async function onCcCourseGroupChange() {
    const cgId = els.ccCourseGroupSelect.value;
    if (!cgId) {
      state.ccActiveGroup = null;
      els.ccDetailsBox.classList.add('hidden');
      return;
    }

    const cg = state.ccClassGroups.find((g) => String(g.id) === cgId);
    if (!cg) return;
    state.ccActiveGroup = cg;

    const tab = await panel.checkActiveTabConnection();
    if (!tab) return;

    panel.appendLog('info', `در حال بررسی دانش‌آموزان ثبت‌شده در «${cg.title || cg.courseTitle}»...`);
    try {
      const res = await panel.sendUnitBridgeCommand(tab.id, 'GET_COURSE_GROUP_STUDENTS', { courseGroupId: cg.id });
      const enrolledList = res.enrolled || [];

      state.ccOriginalEnrolledIds = new Set();
      state.ccScoredStudentIds = new Set();
      for (const item of enrolledList) {
        const sid = String(item.studentId ?? item.id ?? '');
        if (!sid) continue;
        state.ccOriginalEnrolledIds.add(sid);
        const hasVal =
          item.finalScore != null ||
          item.score != null ||
          item.continuousScore != null ||
          item.termScore != null ||
          (typeof item.mark === 'number');
        if (hasVal) state.ccScoredStudentIds.add(sid);
      }

      state.ccCheckedStudentIds = new Set(state.ccOriginalEnrolledIds);
      const tName = cgTeacherDisplay(cg) || 'بدون معلم';
      els.ccCourseMeta.textContent =
        `درس: ${cg.title || cg.courseTitle} | کد گروه: ${cg.groupCode || '-'} | دبیر: ${tName} | ثبت‌شده فعلی: ${state.ccOriginalEnrolledIds.size} نفر`;

      els.ccDetailsBox.classList.remove('hidden');
      renderCcStudentList();
      panel.appendLog('success', `${state.ccOriginalEnrolledIds.size} دانش‌آموز هم‌اکنون در این درس‌گروه ثبت شده‌اند.`);
    } catch (err) {
      panel.appendLog('error', `خطا در دریافت دانش‌آموزان این درس‌گروه: ${err.message}`);
    }
  }

  async function applyCcChanges() {
    if (state.ccRunning || !state.ccActiveGroup) return;
    const { toAdd, toRemove } = computeCcDiff();
    if (!toAdd.length && !toRemove.length) return;

    const dryRun = els.ccDryRunCheck.checked;
    const cg = state.ccActiveGroup;
    const cgTitle = cg.title || cg.courseTitle || `گروه ${cg.id}`;

    if (!dryRun) {
      const ok = window.confirm(
        `اعمال تغییرات روی درس «${cgTitle}»:\n• افزودن برای ${toAdd.length} دانش‌آموز\n• حذف برای ${toRemove.length} دانش‌آموز\n\nبقیه دروس و نمرات دانش‌آموزان هیچ تغییری نخواهند کرد. ادامه می‌دهید؟`
      );
      if (!ok) return;
    }

    const tab = await panel.checkActiveTabConnection();
    if (!tab) return;

    const delayMs = Math.max(300, Math.min(15000, parseInt(els.ccDelayInput.value, 10) || 1200));
    const tasks = [
      ...toAdd.map((sid) => ({ kind: 'add', sid })),
      ...toRemove.map((sid) => ({ kind: 'remove', sid }))
    ];

    state.ccRunning = true;
    state.ccPaused = false;
    state.ccStopped = false;
    els.ccProgressFill.style.width = '0%';
    updateCcSummaryUI();

    panel.appendLog(
      'info',
      `شروع ${dryRun ? '[آزمایشی]' : '[واقعی]'} روی «${cgTitle}»: +${toAdd.length} افزودن و -${toRemove.length} حذف...`
    );

    let done = 0;
    let okCount = 0;
    let errCount = 0;

    for (let i = 0; i < tasks.length; i++) {
      if (state.ccStopped) break;
      while (state.ccPaused && !state.ccStopped) {
        await new Promise((r) => (state.ccPauseResolver = r));
      }
      if (state.ccStopped) break;

      const t = tasks[i];
      const student = state.students.find((s) => String(s.studentId) === t.sid) || {
        studentId: Number(t.sid),
        majorId: state.ccActiveClass?.majorId || cg.majorId,
        gradeTypeId: state.ccActiveClass?.gradeTypeId || cg.gradeTypeId
      };

      try {
        let res;
        if (t.kind === 'add') {
          res = await panel.sendUnitBridgeCommand(tab.id, 'ADD_COURSES_FOR_STUDENT', {
            student,
            courseGroups: [cg],
            classRoom: state.ccActiveClass,
            dryRun
          });
          if (!dryRun && res.ok && !res.skipped) state.ccOriginalEnrolledIds.add(t.sid);
        } else {
          res = await panel.sendUnitBridgeCommand(tab.id, 'DELETE_COURSES_FOR_STUDENT', {
            student,
            targetCourseIds: [cg.courseId, cg.id],
            deleteAll: false,
            dryRun
          });
          if (!dryRun && res.ok && !res.skipped) state.ccOriginalEnrolledIds.delete(t.sid);
        }
        okCount++;
        panel.appendLog(res.skipped ? 'warn' : 'success', `${studentName(student)} (${t.sid}): ${res.message}`);
      } catch (err) {
        errCount++;
        panel.appendLog('error', `${studentName(student)} (${t.sid}) خطا داد: ${err.message}`);
      }

      done++;
      els.ccProgressFill.style.width = `${Math.round((done / tasks.length) * 100)}%`;

      if (i < tasks.length - 1 && !state.ccStopped) {
        await sleepInterruptible(
          delayMs,
          () => state.ccStopped,
          async () => {
            while (state.ccPaused && !state.ccStopped) {
              await new Promise((r) => (state.ccPauseResolver = r));
            }
          }
        );
      }
    }

    state.ccRunning = false;
    state.ccPaused = false;
    state.ccStopped = false;
    state.ccPauseResolver = null;
    if (!dryRun) {
      state.ccCheckedStudentIds = new Set(state.ccOriginalEnrolledIds);
      renderCcStudentList();
    } else {
      updateCcSummaryUI();
    }
    panel.appendLog('info', `پایان تغییرات درس‌محور! موفق: ${okCount} | خطا: ${errCount}`);
  }

  async function forceDeleteActiveCourseGroup() {
    if (state.ccRunning || !state.ccActiveGroup) return;
    const cg = state.ccActiveGroup;
    const cgTitle = cg.title || cg.courseTitle || `گروه ${cg.id}`;
    const enrolledIds = Array.from(state.ccOriginalEnrolledIds);
    const dryRun = els.ccDryRunCheck.checked;

    if (!dryRun) {
      const ok = window.confirm(
        `⚠️ حذف کامل درس‌گروه «${cgTitle}»:\n۱. ابتدا این درس از ${enrolledIds.length} دانش‌آموز ثبت‌شده حذف می‌شود.\n۲. سپس خود درس‌گروه از لیست کلاس حذف می‌گردد.\n\nآیا مطمئن هستید؟`
      );
      if (!ok) return;
    }

    const tab = await panel.checkActiveTabConnection();
    if (!tab) return;

    const delayMs = Math.max(300, Math.min(15000, parseInt(els.ccDelayInput.value, 10) || 1000));
    state.ccRunning = true;
    state.ccStopped = false;
    updateCcSummaryUI();

    panel.appendLog(
      'warn',
      `شروع ${dryRun ? '[آزمایشی]' : '[واقعی]'} حذف کامل درس‌گروه «${cgTitle}» (${enrolledIds.length} دانش‌آموز)...`
    );

    let failedStudents = 0;
    for (let i = 0; i < enrolledIds.length; i++) {
      if (state.ccStopped) break;
      const sid = enrolledIds[i];
      const student = state.students.find((s) => String(s.studentId) === sid) || {
        studentId: Number(sid),
        majorId: state.ccActiveClass?.majorId || cg.majorId,
        gradeTypeId: state.ccActiveClass?.gradeTypeId || cg.gradeTypeId
      };

      try {
        const res = await panel.sendUnitBridgeCommand(tab.id, 'DELETE_COURSES_FOR_STUDENT', {
          student,
          targetCourseIds: [cg.courseId, cg.id],
          deleteAll: false,
          dryRun
        });
        if (res.finalSkipped && res.finalSkipped.length > 0) failedStudents++;
        panel.appendLog(res.skipped ? 'warn' : 'success', `[تخلیه ${i + 1}/${enrolledIds.length}] ${studentName(student)}: ${res.message}`);
      } catch (err) {
        failedStudents++;
        panel.appendLog('error', `[تخلیه ${i + 1}/${enrolledIds.length}] ${studentName(student)} خطا داد: ${err.message}`);
      }

      els.ccProgressFill.style.width = `${Math.round(((i + 1) / (enrolledIds.length + 1)) * 100)}%`;
      if (i < enrolledIds.length - 1 && !state.ccStopped) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }

    if (!state.ccStopped) {
      if (failedStudents > 0 && !dryRun) {
        panel.appendLog('error', `به دلیل خطا یا نهایی بودن درس برای ${failedStudents} دانش‌آموز، حذف نهایی درس‌گروه متوقف شد.`);
      } else {
        try {
          const delRes = await panel.sendUnitBridgeCommand(tab.id, 'DELETE_COURSE_GROUP', {
            courseGroupId: cg.id,
            dryRun
          });
          els.ccProgressFill.style.width = '100%';
          panel.appendLog('success', delRes.message);
          if (!dryRun) {
            state.allCourseGroups = state.allCourseGroups.filter((g) => Number(g.id) !== Number(cg.id));
            onCcClassChange();
            renderHealthAudit();
          }
        } catch (err) {
          panel.appendLog('error', `خطا در حذف درس‌گروه: ${err.message}`);
        }
      }
    }

    state.ccRunning = false;
    state.ccStopped = false;
    updateCcSummaryUI();
  }

  /* ===================== 2. TEACHER-CENTRIC COURSE MANAGER ===================== */

  function populateTeacherDropdown() {
    const q = norm(els.tcTeacherSearch.value);
    const filtered = state.teachers.filter((t) => {
      if (!q) return true;
      return norm(`${teacherName(t)} ${t.personelId || ''} ${t.nationalCode || ''} ${t.postTitle || ''}`).includes(q);
    });

    const prevVal = els.tcTeacherSelect.value;
    els.tcTeacherSelect.innerHTML = '<option value="">-- انتخاب دبیر --</option>';
    for (const t of filtered) {
      const opt = document.createElement('option');
      opt.value = String(t.id ?? t.personelId);
      const pid = t.personelId ? ` (${t.personelId})` : '';
      const hrs = t.hours != null ? ` — ${t.assignedHours || 0}/${t.hours} ساعت` : '';
      opt.textContent = `${teacherName(t)}${pid}${hrs}`;
      els.tcTeacherSelect.appendChild(opt);
    }
    els.tcTeacherSelect.disabled = false;
    if (prevVal) els.tcTeacherSelect.value = prevVal;
  }

  function computeTcDiff() {
    const toAssign = [];
    const toUnassign = [];
    for (const id of state.tcCheckedGroupIds) {
      if (!state.tcOriginalGroupIds.has(id)) toAssign.push(id);
    }
    for (const id of state.tcOriginalGroupIds) {
      if (!state.tcCheckedGroupIds.has(id)) toUnassign.push(id);
    }
    return { toAssign, toUnassign };
  }

  function updateTcSummaryUI() {
    const { toAssign, toUnassign } = computeTcDiff();
    els.tcAssignedCountBadge.textContent = `${state.tcCheckedGroupIds.size} درس`;

    if (!toAssign.length && !toUnassign.length) {
      els.tcDiffBadge.className = 'state-badge state-idle';
      els.tcDiffBadge.textContent = 'بدون تغییر';
      els.tcApplyBtn.disabled = true;
    } else {
      els.tcDiffBadge.className = 'state-badge state-running';
      els.tcDiffBadge.textContent = `+${toAssign.length} تخصیص | -${toUnassign.length} سلب`;
      els.tcApplyBtn.disabled = state.tcRunning;
    }
  }

  function renderTcCourseList() {
    if (!state.tcActiveTeacher) return;
    const clsVal = els.tcClassFilter.value;
    const clsObj = clsVal ? state.classRooms.find((c) => String(c.id) === clsVal) : null;
    const onlyUnassigned = els.tcOnlyUnassignedCheck.checked;
    const q = norm(els.tcCourseSearch.value);

    const list = state.allCourseGroups
      .filter((cg) => {
        const idStr = String(cg.id);
        const isMine = state.tcOriginalGroupIds.has(idStr);
        if (clsObj && !cgMatchesClass(cg, clsObj)) return false;
        if (onlyUnassigned && !isMine && cgHasTeacher(cg)) return false;
        if (q) {
          const hay = norm(`${cg.title || cg.courseTitle} ${cg.compelexTitle || ''} ${cg.groupCode || ''} ${cgTeacherDisplay(cg)}`);
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aMine = state.tcOriginalGroupIds.has(String(a.id)) ? 0 : cgHasTeacher(a) ? 2 : 1;
        const bMine = state.tcOriginalGroupIds.has(String(b.id)) ? 0 : cgHasTeacher(b) ? 2 : 1;
        return aMine - bMine;
      });

    els.tcCourseChecklist.innerHTML = '';
    if (!list.length) {
      els.tcCourseChecklist.innerHTML = '<div class="helper-note" style="text-align:center;padding:12px;">درس‌گروهی با این فیلتر یافت نشد.</div>';
      updateTcSummaryUI();
      return;
    }

    const frag = document.createDocumentFragment();
    for (const cg of list) {
      const idStr = String(cg.id);
      const isMine = state.tcOriginalGroupIds.has(idStr);
      const curTeacher = cgTeacherDisplay(cg);

      const row = document.createElement('label');
      row.className = 'check-row';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = state.tcCheckedGroupIds.has(idStr);
      cb.addEventListener('change', () => {
        if (cb.checked) state.tcCheckedGroupIds.add(idStr);
        else state.tcCheckedGroupIds.delete(idStr);
        updateTcSummaryUI();
      });

      const body = document.createElement('div');
      body.className = 'check-row-body';

      const title = document.createElement('span');
      title.className = 'check-row-title';
      title.textContent = `${cg.title || cg.courseTitle || 'درس'} (${cg.compelexTitle || cg.groupCode || '-'})`;

      const pill = document.createElement('span');
      if (isMine) {
        pill.className = 'row-pill pill-enrolled';
        pill.textContent = 'درس فعلی این دبیر';
      } else if (!curTeacher) {
        pill.className = 'row-pill pill-no-teacher';
        pill.textContent = 'بدون معلم';
      } else {
        pill.className = 'row-pill pill-other-teacher';
        pill.textContent = `دبیر فعلی: ${curTeacher}`;
      }
      title.appendChild(pill);

      const sub = document.createElement('span');
      sub.className = 'check-row-sub';
      sub.textContent = `پایه ${gradeTitle(cg.gradeTypeId)} | کد گروه: ${cg.groupCode || '-'}`;

      body.appendChild(title);
      body.appendChild(sub);
      row.appendChild(cb);
      row.appendChild(body);
      frag.appendChild(row);
    }
    els.tcCourseChecklist.appendChild(frag);
    updateTcSummaryUI();
  }

  function onTeacherSelected() {
    const val = els.tcTeacherSelect.value;
    if (!val) {
      state.tcActiveTeacher = null;
      els.tcWorkspace.classList.add('hidden');
      return;
    }

    const t = state.teachers.find((x) => String(x.id ?? x.personelId) === val);
    if (!t) return;
    state.tcActiveTeacher = t;

    state.tcOriginalGroupIds = new Set(
      state.allCourseGroups.filter((cg) => cgBelongsToTeacher(cg, t)).map((cg) => String(cg.id))
    );
    state.tcCheckedGroupIds = new Set(state.tcOriginalGroupIds);

    els.tcTeacherMeta.textContent =
      `دبیر: ${teacherName(t)} | کد پرسنلی: ${t.personelId || '-'} | پست: ${t.postTitle || '-'} | دروس فعلی: ${state.tcOriginalGroupIds.size} درس`;
    els.tcWorkspace.classList.remove('hidden');
    renderTcCourseList();
  }

  async function applyTcChanges() {
    if (state.tcRunning || !state.tcActiveTeacher) return;
    const { toAssign, toUnassign } = computeTcDiff();
    if (!toAssign.length && !toUnassign.length) return;

    const dryRun = els.tcDryRunCheck.checked;
    const teacher = state.tcActiveTeacher;
    if (!dryRun) {
      const ok = window.confirm(
        `اعمال تغییرات برای دبیر «${teacherName(teacher)}»:\n• تخصیص ${toAssign.length} درس جدید\n• سلب معلم از ${toUnassign.length} درس (بدون حذف درس)\n\nادامه می‌دهید؟`
      );
      if (!ok) return;
    }

    const tab = await panel.checkActiveTabConnection();
    if (!tab) return;

    state.tcRunning = true;
    updateTcSummaryUI();
    panel.appendLog('info', `شروع ${dryRun ? '[آزمایشی]' : '[واقعی]'} اعمال تغییرات برای «${teacherName(teacher)}»...`);

    const ops = [
      ...toAssign.map((id) => ({ id, unassign: false })),
      ...toUnassign.map((id) => ({ id, unassign: true }))
    ];

    for (const op of ops) {
      const cg = state.allCourseGroups.find((g) => String(g.id) === op.id);
      if (!cg) continue;
      try {
        const res = await panel.sendUnitBridgeCommand(tab.id, 'VALIDATE_AND_ASSIGN_TEACHER', {
          courseGroup: cg,
          teacher,
          personelTypeId: teacher.personelTypeId || 1,
          unassign: op.unassign,
          dryRun
        });
        panel.appendLog('success', res.message);
        if (!dryRun) {
          if (op.unassign) {
            cg.personelId = null;
            cg.name = '';
            cg.lName = '';
            state.tcOriginalGroupIds.delete(op.id);
          } else {
            cg.personelId = teacher.personelId;
            cg.name = teacher.personelFirstName || teacher.name || '';
            cg.lName = teacher.personelLastName || teacher.lName || '';
            state.tcOriginalGroupIds.add(op.id);
          }
        }
      } catch (err) {
        panel.appendLog('error', `خطا برای «${cg.title || cg.courseTitle}»: ${err.message}`);
      }
      await new Promise((r) => setTimeout(r, 700));
    }

    state.tcRunning = false;
    if (!dryRun) {
      state.tcCheckedGroupIds = new Set(state.tcOriginalGroupIds);
      renderTcCourseList();
      renderHealthAudit();
    } else {
      updateTcSummaryUI();
    }
  }

  /* ===================== 3. BULK CLASS APPROVED COURSES SETUP ===================== */

  function computeCsDiff() {
    const toCreate = [];
    const toDelete = [];
    for (const cid of state.csCheckedCourseIds) {
      if (!state.csOriginalCourseIds.has(cid)) toCreate.push(cid);
    }
    for (const cid of state.csOriginalCourseIds) {
      if (!state.csCheckedCourseIds.has(cid)) toDelete.push(cid);
    }
    return { toCreate, toDelete };
  }

  function updateCsSummaryUI() {
    const { toCreate, toDelete } = computeCsDiff();
    els.csCountBadge.textContent = `${state.csCheckedCourseIds.size} از ${state.csApprovedCourses.length} درس`;

    if (!toCreate.length && !toDelete.length) {
      els.csDiffBadge.className = 'state-badge state-idle';
      els.csDiffBadge.textContent = 'بدون تغییر';
      els.csApplyBtn.disabled = true;
    } else {
      els.csDiffBadge.className = 'state-badge state-running';
      els.csDiffBadge.textContent = `+${toCreate.length} ایجاد | -${toDelete.length} حذف`;
      els.csApplyBtn.disabled = state.csRunning;
    }
  }

  function renderCsCourseList() {
    const q = norm(els.csCourseSearch.value);
    const list = state.csApprovedCourses.filter((c) => {
      if (!q) return true;
      return norm(`${c.title || c.courseTitle} ${c.officialCourseId || c.courseCode || c.id}`).includes(q);
    });

    els.csCourseChecklist.innerHTML = '';
    if (!list.length) {
      els.csCourseChecklist.innerHTML = '<div class="helper-note" style="text-align:center;padding:12px;">درسی برای این پایه و رشته یافت نشد.</div>';
      updateCsSummaryUI();
      return;
    }

    const frag = document.createDocumentFragment();
    for (const c of list) {
      const cid = String(c.courseId || c.id);
      const existingCg = state.csExistingByCourseId.get(cid);

      const row = document.createElement('label');
      row.className = 'check-row';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = state.csCheckedCourseIds.has(cid);
      cb.addEventListener('change', () => {
        if (cb.checked) state.csCheckedCourseIds.add(cid);
        else state.csCheckedCourseIds.delete(cid);
        updateCsSummaryUI();
      });

      const body = document.createElement('div');
      body.className = 'check-row-body';

      const title = document.createElement('span');
      title.className = 'check-row-title';
      const code = c.officialCourseId || c.courseCode || cid;
      title.textContent = `${code} - ${c.title || c.courseTitle || 'درس'}`;

      const pill = document.createElement('span');
      if (existingCg) {
        pill.className = 'row-pill pill-enrolled';
        const t = cgTeacherDisplay(existingCg);
        pill.textContent = t ? `تعریف‌شده (${t})` : 'تعریف‌شده (بدون معلم)';
      } else {
        pill.className = 'row-pill pill-not-enrolled';
        pill.textContent = 'تعریف‌نشده';
      }
      title.appendChild(pill);

      const sub = document.createElement('span');
      sub.className = 'check-row-sub';
      sub.textContent = `واحد: ${c.unit ?? '-'} | پایه: ${gradeTitle(c.gradeTypeId || state.csActiveClass?.gradeTypeId)}`;

      body.appendChild(title);
      body.appendChild(sub);
      row.appendChild(cb);
      row.appendChild(body);
      frag.appendChild(row);
    }
    els.csCourseChecklist.appendChild(frag);
    updateCsSummaryUI();
  }

  async function onCsClassSelected() {
    const val = els.csClassSelect.value;
    if (!val) {
      state.csActiveClass = null;
      els.csWorkspace.classList.add('hidden');
      return;
    }

    const cls = state.classRooms.find((c) => String(c.id) === val);
    if (!cls) return;
    state.csActiveClass = cls;

    const tab = await panel.checkActiveTabConnection();
    if (!tab) return;

    panel.appendLog('info', `در حال دریافت لیست دروس مصوب کلاس «${cls.title || cls.code}»...`);
    try {
      const res = await panel.sendUnitBridgeCommand(tab.id, 'LOAD_CLASS_APPROVED_COURSES', {
        classRoom: cls,
        stageTypeId: state.userContext.stageTypeId
      });

      state.csExistingByCourseId = new Map();
      for (const cg of res.existingGroups || []) {
        state.csExistingByCourseId.set(String(cg.courseId), cg);
      }

      // Ensure any existing course group appears in the checklist even if catalog filtered it
      const courseMap = new Map();
      for (const c of res.courses || []) {
        courseMap.set(String(c.courseId || c.id), c);
      }
      for (const [cid, cg] of state.csExistingByCourseId.entries()) {
        if (!courseMap.has(cid)) {
          courseMap.set(cid, { id: cg.courseId, courseId: cg.courseId, title: cg.title || cg.courseTitle, unit: cg.unit });
        }
      }

      state.csApprovedCourses = Array.from(courseMap.values());
      state.csOriginalCourseIds = new Set(state.csExistingByCourseId.keys());
      state.csCheckedCourseIds = new Set(state.csOriginalCourseIds);

      els.csGroupCodeInput.value = String(cls.classRoomCode || cls.code || '');
      els.csClassMeta.textContent =
        `کلاس: ${cls.title || cls.code} | پایه: ${gradeTitle(cls.gradeTypeId)} | رشته: ${cls.majorTitle || '-'} | تعریف‌شده: ${state.csOriginalCourseIds.size} از ${state.csApprovedCourses.length} درس`;
      els.csWorkspace.classList.remove('hidden');
      renderCsCourseList();
      panel.appendLog('success', `${state.csApprovedCourses.length} درس مصوب برای این کلاس بارگذاری شد.`);
    } catch (err) {
      panel.appendLog('error', `خطا در دریافت دروس مصوب کلاس: ${err.message}`);
    }
  }

  async function applyCsChanges() {
    if (state.csRunning || !state.csActiveClass) return;
    const { toCreate, toDelete } = computeCsDiff();
    if (!toCreate.length && !toDelete.length) return;

    const dryRun = els.csDryRunCheck.checked;
    const cls = state.csActiveClass;
    if (!dryRun) {
      const ok = window.confirm(
        `اعمال تغییرات روی کلاس «${cls.title || cls.code}»:\n• ایجاد ${toCreate.length} درس‌گروه جدید\n• حذف ${toDelete.length} درس‌گروه\n\nادامه می‌دهید؟`
      );
      if (!ok) return;
    }

    const tab = await panel.checkActiveTabConnection();
    if (!tab) return;

    const groupTypeId = els.csGroupTypeSelect.value || 1;
    const classRoomCode = els.csGroupCodeInput.value.trim() || cls.classRoomCode || cls.code;

    state.csRunning = true;
    updateCsSummaryUI();

    for (const cid of toCreate) {
      const course = state.csApprovedCourses.find((c) => String(c.courseId || c.id) === cid);
      if (!course) continue;
      try {
        const res = await panel.sendUnitBridgeCommand(tab.id, 'ADD_COURSE_GROUP', {
          classRoom: cls,
          course,
          groupTypeId,
          classRoomCode,
          stageTypeId: state.userContext.stageTypeId,
          dryRun
        });
        panel.appendLog('success', res.message);
      } catch (err) {
        panel.appendLog('error', `خطا در ایجاد «${course.title}»: ${err.message}`);
      }
      await new Promise((r) => setTimeout(r, 700));
    }

    for (const cid of toDelete) {
      const cg = state.csExistingByCourseId.get(cid);
      if (!cg) continue;
      try {
        const res = await panel.sendUnitBridgeCommand(tab.id, 'DELETE_COURSE_GROUP', {
          courseGroupId: cg.id,
          dryRun
        });
        panel.appendLog('success', res.message);
      } catch (err) {
        panel.appendLog('error', `خطا در حذف «${cg.title || cg.courseTitle}»: ${err.message}`);
      }
      await new Promise((r) => setTimeout(r, 700));
    }

    state.csRunning = false;
    if (!dryRun) {
      await onCsClassSelected();
    } else {
      updateCsSummaryUI();
    }
  }

  /* ===================== 4. SCHOOL HEALTH AUDIT ===================== */

  function renderHealthAudit() {
    const unassigned = state.allCourseGroups.filter((cg) => !cgHasTeacher(cg));
    els.hlStatStudents.textContent = String(state.students.length);
    els.hlStatClasses.textContent = String(state.classRooms.length);
    els.hlStatGroups.textContent = String(state.allCourseGroups.length);
    els.hlStatNoTeacher.textContent = String(unassigned.length);

    els.hlExportNoTeacherBtn.disabled = unassigned.length === 0;
    els.hlExportAllGroupsBtn.disabled = state.allCourseGroups.length === 0;

    els.hlNoTeacherList.innerHTML = '';
    if (!unassigned.length) {
      els.hlNoTeacherList.innerHTML =
        '<div class="helper-note" style="text-align:center;padding:14px;color:#16a34a;font-weight:700;">عالی! همه درس‌گروه‌های مدرسه دارای معلم هستند.</div>';
      return;
    }

    const frag = document.createDocumentFragment();
    for (const cg of unassigned) {
      const row = document.createElement('div');
      row.className = 'check-row';
      const body = document.createElement('div');
      body.className = 'check-row-body';
      body.innerHTML = `
        <span class="check-row-title">${cg.title || cg.courseTitle || 'درس'} <span class="row-pill pill-no-teacher">بدون معلم</span></span>
        <span class="check-row-sub">کلاس: ${cg.compelexTitle || '-'} | پایه: ${gradeTitle(cg.gradeTypeId)} | کد گروه: ${cg.groupCode || '-'}</span>
      `;
      row.appendChild(body);
      frag.appendChild(row);
    }
    els.hlNoTeacherList.appendChild(frag);
  }

  /* ===================== EVENT WIRING ===================== */

  els.mgmtLoadAllBtn.addEventListener('click', loadAllSchoolData);

  els.mgmtSubCourseBtn.addEventListener('click', () => switchSub('course'));
  els.mgmtSubTeacherBtn.addEventListener('click', () => switchSub('teacher'));
  els.mgmtSubClassBtn.addEventListener('click', () => switchSub('classSetup'));
  els.mgmtSubHealthBtn.addEventListener('click', () => switchSub('health'));

  // Course-centric events
  els.ccClassSelect.addEventListener('change', onCcClassChange);
  els.ccCourseGroupSelect.addEventListener('change', onCcCourseGroupChange);
  els.ccScopeSelect.addEventListener('change', renderCcStudentList);
  els.ccStudentSearch.addEventListener('input', renderCcStudentList);
  els.ccSelectAllBtn.addEventListener('click', () => {
    for (const s of getCcEligibleStudents()) state.ccCheckedStudentIds.add(String(s.studentId));
    renderCcStudentList();
  });
  els.ccDeselectAllBtn.addEventListener('click', () => {
    for (const s of getCcEligibleStudents()) state.ccCheckedStudentIds.delete(String(s.studentId));
    renderCcStudentList();
  });
  els.ccResetOriginalBtn.addEventListener('click', () => {
    state.ccCheckedStudentIds = new Set(state.ccOriginalEnrolledIds);
    renderCcStudentList();
  });
  els.ccApplyBtn.addEventListener('click', applyCcChanges);
  els.ccPauseBtn.addEventListener('click', () => {
    if (!state.ccRunning) return;
    state.ccPaused = !state.ccPaused;
    if (!state.ccPaused && state.ccPauseResolver) {
      state.ccPauseResolver();
      state.ccPauseResolver = null;
    }
    updateCcSummaryUI();
  });
  els.ccStopBtn.addEventListener('click', () => {
    if (!state.ccRunning) return;
    state.ccStopped = true;
    state.ccPaused = false;
    if (state.ccPauseResolver) {
      state.ccPauseResolver();
      state.ccPauseResolver = null;
    }
  });
  els.ccForceDeleteGroupBtn.addEventListener('click', forceDeleteActiveCourseGroup);

  // Teacher-centric events
  els.tcTeacherSearch.addEventListener('input', populateTeacherDropdown);
  els.tcTeacherSelect.addEventListener('change', onTeacherSelected);
  els.tcClassFilter.addEventListener('change', renderTcCourseList);
  els.tcOnlyUnassignedCheck.addEventListener('change', renderTcCourseList);
  els.tcCourseSearch.addEventListener('input', renderTcCourseList);
  els.tcResetBtn.addEventListener('click', () => {
    state.tcCheckedGroupIds = new Set(state.tcOriginalGroupIds);
    renderTcCourseList();
  });
  els.tcApplyBtn.addEventListener('click', applyTcChanges);

  // Class setup events
  els.csClassSelect.addEventListener('change', onCsClassSelected);
  els.csCourseSearch.addEventListener('input', renderCsCourseList);
  els.csSelectAllBtn.addEventListener('click', () => {
    for (const c of state.csApprovedCourses) state.csCheckedCourseIds.add(String(c.courseId || c.id));
    renderCsCourseList();
  });
  els.csResetBtn.addEventListener('click', () => {
    state.csCheckedCourseIds = new Set(state.csOriginalCourseIds);
    renderCsCourseList();
  });
  els.csApplyBtn.addEventListener('click', applyCsChanges);

  // Health exports
  els.hlExportNoTeacherBtn.addEventListener('click', () => {
    const rows = state.allCourseGroups
      .filter((cg) => !cgHasTeacher(cg))
      .map((cg) => ({
        'پایه': gradeTitle(cg.gradeTypeId),
        'کلاس': cg.compelexTitle || '',
        'کد گروه': cg.groupCode || '',
        'نام درس': cg.title || cg.courseTitle || ''
      }));
    panel.downloadCSVFile('sida-courses-without-teacher.csv', ['پایه', 'کلاس', 'کد گروه', 'نام درس'], rows);
  });

  els.hlExportAllGroupsBtn.addEventListener('click', () => {
    const rows = state.allCourseGroups.map((cg) => ({
      'پایه': gradeTitle(cg.gradeTypeId),
      'کلاس': cg.compelexTitle || '',
      'کد گروه': cg.groupCode || '',
      'نام درس': cg.title || cg.courseTitle || '',
      'کد پرسنلی': cg.personelId || '',
      'نام دبیر': cgTeacherDisplay(cg) || 'بدون معلم'
    }));
    panel.downloadCSVFile(
      'sida-all-course-groups.csv',
      ['پایه', 'کلاس', 'کد گروه', 'نام درس', 'کد پرسنلی', 'نام دبیر'],
      rows
    );
  });
})();
