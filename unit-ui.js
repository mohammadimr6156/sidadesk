/**
 * SidaDesk — Bulk Unit Selection UI Controller (v1.6)
 * Controls:
 * 1. Normal Bulk Unit Selection Add / Delete Selected / Delete All Non-Final
 * 2. Poodemani / Yadgiri Bulk Unit Selection
 * 3. Official School-Wide Auto Unit Selection
 * Includes Dry-Run simulation, Pause/Resume/Stop, CSV Student ID import, and CSV error export.
 */
(function () {
  'use strict';

  const panel = window.SidaDeskPanel;
  if (!panel) return;

  const els = {
    // Sub-tabs
    subTabNormalBtn: document.getElementById('subTabNormalBtn'),
    subTabPoodemaniBtn: document.getElementById('subTabPoodemaniBtn'),
    subTabAutoBtn: document.getElementById('subTabAutoBtn'),
    subPanelNormal: document.getElementById('subPanelNormal'),
    subPanelPoodemani: document.getElementById('subPanelPoodemani'),
    subPanelAuto: document.getElementById('subPanelAuto'),

    // Normal mode
    unitSchoolBadge: document.getElementById('unitSchoolBadge'),
    unitLoadBaseBtn: document.getElementById('unitLoadBaseBtn'),
    unitStudentTools: document.getElementById('unitStudentTools'),
    unitGradeFilter: document.getElementById('unitGradeFilter'),
    unitMajorFilter: document.getElementById('unitMajorFilter'),
    unitStudentSearch: document.getElementById('unitStudentSearch'),
    unitSelectAllStudentsBtn: document.getElementById('unitSelectAllStudentsBtn'),
    unitClearStudentsBtn: document.getElementById('unitClearStudentsBtn'),
    unitImportIdsInput: document.getElementById('unitImportIdsInput'),
    unitExportStudentsBtn: document.getElementById('unitExportStudentsBtn'),
    unitSelectedStudentsCount: document.getElementById('unitSelectedStudentsCount'),
    unitStudentList: document.getElementById('unitStudentList'),

    unitRunBadge: document.getElementById('unitRunBadge'),
    unitOpModeSelect: document.getElementById('unitOpModeSelect'),
    unitCoursePickerSection: document.getElementById('unitCoursePickerSection'),
    unitClassSelect: document.getElementById('unitClassSelect'),
    unitCourseGroupWrapper: document.getElementById('unitCourseGroupWrapper'),
    unitSelectAllCoursesBtn: document.getElementById('unitSelectAllCoursesBtn'),
    unitClearCoursesBtn: document.getElementById('unitClearCoursesBtn'),
    unitSelectedCoursesCount: document.getElementById('unitSelectedCoursesCount'),
    unitCourseGroupList: document.getElementById('unitCourseGroupList'),
    unitDryRunCheckbox: document.getElementById('unitDryRunCheckbox'),
    unitDelayInput: document.getElementById('unitDelayInput'),
    unitStartBtn: document.getElementById('unitStartBtn'),
    unitPauseBtn: document.getElementById('unitPauseBtn'),
    unitStopBtn: document.getElementById('unitStopBtn'),
    unitProgressPercent: document.getElementById('unitProgressPercent'),
    unitProgressFill: document.getElementById('unitProgressFill'),
    unitStatTotal: document.getElementById('unitStatTotal'),
    unitStatSuccess: document.getElementById('unitStatSuccess'),
    unitStatSkipped: document.getElementById('unitStatSkipped'),
    unitStatError: document.getElementById('unitStatError'),
    unitExportErrorsBtn: document.getElementById('unitExportErrorsBtn'),

    // Poodemani mode
    poodemaniLimitBadge: document.getElementById('poodemaniLimitBadge'),
    poodemaniModeSelect: document.getElementById('poodemaniModeSelect'),
    poodemaniOptionalCheck: document.getElementById('poodemaniOptionalCheck'),
    poodemaniLoadGroupsBtn: document.getElementById('poodemaniLoadGroupsBtn'),
    poodemaniGroupSelect: document.getElementById('poodemaniGroupSelect'),
    poodemaniDetailsBox: document.getElementById('poodemaniDetailsBox'),
    poodemaniSelectAllStudentsBtn: document.getElementById('poodemaniSelectAllStudentsBtn'),
    poodemaniClearStudentsBtn: document.getElementById('poodemaniClearStudentsBtn'),
    poodemaniStudentCountBadge: document.getElementById('poodemaniStudentCountBadge'),
    poodemaniStudentList: document.getElementById('poodemaniStudentList'),
    poodemaniSelectedCountBadge: document.getElementById('poodemaniSelectedCountBadge'),
    poodemaniItemList: document.getElementById('poodemaniItemList'),
    poodemaniDryRunCheck: document.getElementById('poodemaniDryRunCheck'),
    poodemaniSaveBtn: document.getElementById('poodemaniSaveBtn'),

    // Auto mode
    autoUnitDryRunCheck: document.getElementById('autoUnitDryRunCheck'),
    runAutoUnitBtn: document.getElementById('runAutoUnitBtn')
  };

  const state = {
    gradeTypes: [],
    classRooms: [],
    students: [],
    selectedStudentIds: new Set(),
    courseGroups: [],
    selectedCourseGroupIds: new Set(),

    isRunning: false,
    isPaused: false,
    isStopped: false,
    pauseResolver: null,
    totalCount: 0,
    processedCount: 0,
    successCount: 0,
    skippedCount: 0,
    errorCount: 0,
    errorRecords: [],

    // Poodemani state
    poodemaniGroups: [],
    activePoodemaniGroup: null,
    poodemaniStudents: [],
    selectedPoodemaniStudentIds: new Set(),
    poodemaniItems: [],
    selectedPoodemanMap: new Map() // poodemanId -> Set(yadgiriId)
  };

  /* ===================== SUB-TABS & HELPERS ===================== */

  function switchSubTab(name) {
    const items = [
      { key: 'normal', btn: els.subTabNormalBtn, panel: els.subPanelNormal },
      { key: 'poodemani', btn: els.subTabPoodemaniBtn, panel: els.subPanelPoodemani },
      { key: 'auto', btn: els.subTabAutoBtn, panel: els.subPanelAuto }
    ];
    for (const it of items) {
      const active = it.key === name;
      it.btn.classList.toggle('active', active);
      it.panel.classList.toggle('hidden', !active);
    }
  }

  function setUnitBadge(status, text) {
    els.unitRunBadge.className = `state-badge state-${status}`;
    els.unitRunBadge.textContent = text;
  }

  function gradeTitle(gradeTypeId) {
    const g = state.gradeTypes.find((x) => Number(x.id ?? x.value) === Number(gradeTypeId));
    return g ? g.title || g.text || String(gradeTypeId) : String(gradeTypeId || '');
  }

  function studentFullName(s) {
    return `${s.studentFirstName || s.firstName || ''} ${s.studentLastName || s.lastName || ''}`.trim() || String(s.studentId);
  }

  function getFilteredStudents() {
    const gradeVal = els.unitGradeFilter.value;
    const majorVal = els.unitMajorFilter.value;
    const q = window.SidaFileParser.normalizeForMatch(els.unitStudentSearch.value || '');

    return state.students.filter((s) => {
      if (gradeVal && String(s.gradeTypeId) !== gradeVal) return false;
      if (majorVal && String(s.majorId || s.officialMajorId) !== majorVal) return false;
      if (q) {
        const hay = window.SidaFileParser.normalizeForMatch(
          `${s.studentId || ''} ${s.nationalCode || ''} ${s.studentFirstName || ''} ${s.studentLastName || ''} ${s.studentFatherName || ''} ${s.majorTitle || ''}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function updateUnitControlsUI() {
    const opMode = els.unitOpModeSelect.value;
    const needsCourses = opMode !== 'deleteAll';
    els.unitCoursePickerSection.classList.toggle('hidden', !needsCourses);

    els.unitSelectedStudentsCount.textContent = `${state.selectedStudentIds.size} انتخاب`;
    els.unitSelectedCoursesCount.textContent = `${state.selectedCourseGroupIds.size} درس`;

    const canStart =
      !state.isRunning &&
      state.selectedStudentIds.size > 0 &&
      (!needsCourses || state.selectedCourseGroupIds.size > 0);

    els.unitStartBtn.disabled = !canStart;
    els.unitPauseBtn.disabled = !state.isRunning;
    els.unitStopBtn.disabled = !state.isRunning;
    els.unitPauseBtn.textContent = state.isPaused ? '▶ ادامه' : '⏸ توقف موقت';
    els.unitExportErrorsBtn.disabled = state.errorRecords.length === 0;
  }

  function updateUnitProgressUI() {
    const pct = state.totalCount > 0 ? Math.round((state.processedCount / state.totalCount) * 100) : 0;
    els.unitProgressPercent.textContent = `${pct}%`;
    els.unitProgressFill.style.width = `${pct}%`;
    els.unitStatTotal.textContent = String(state.totalCount);
    els.unitStatSuccess.textContent = String(state.successCount);
    els.unitStatSkipped.textContent = String(state.skippedCount);
    els.unitStatError.textContent = String(state.errorCount);
    els.unitExportErrorsBtn.disabled = state.errorRecords.length === 0;
  }

  /* ===================== NORMAL MODE: LOAD & RENDER ===================== */

  function renderStudentChecklist() {
    const list = getFilteredStudents();
    els.unitStudentList.innerHTML = '';

    if (list.length === 0) {
      els.unitStudentList.innerHTML = '<div class="helper-note" style="text-align:center;padding:12px;">دانش‌آموزی با این فیلتر یافت نشد.</div>';
      updateUnitControlsUI();
      return;
    }

    const frag = document.createDocumentFragment();
    for (const s of list) {
      const sid = String(s.studentId);
      const row = document.createElement('label');
      row.className = 'check-row';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = state.selectedStudentIds.has(sid);
      cb.addEventListener('change', () => {
        if (cb.checked) state.selectedStudentIds.add(sid);
        else state.selectedStudentIds.delete(sid);
        updateUnitControlsUI();
      });

      const body = document.createElement('div');
      body.className = 'check-row-body';

      const title = document.createElement('span');
      title.className = 'check-row-title';
      title.textContent = `${studentFullName(s)} (${sid})`;

      const sub = document.createElement('span');
      sub.className = 'check-row-sub';
      sub.textContent = `پایه ${gradeTitle(s.gradeTypeId)} | ${s.majorTitle || '-'} | پدر: ${s.studentFatherName || '-'}`;

      body.appendChild(title);
      body.appendChild(sub);
      row.appendChild(cb);
      row.appendChild(body);
      frag.appendChild(row);
    }
    els.unitStudentList.appendChild(frag);
    updateUnitControlsUI();
  }

  function populateFiltersAndClasses() {
    // Grades
    els.unitGradeFilter.innerHTML = '<option value="">همه پایه‌ها</option>';
    const seenGrades = new Set();
    for (const s of state.students) {
      const gid = String(s.gradeTypeId || '');
      if (!gid || seenGrades.has(gid)) continue;
      seenGrades.add(gid);
      const opt = document.createElement('option');
      opt.value = gid;
      opt.textContent = `پایه ${gradeTitle(gid)}`;
      els.unitGradeFilter.appendChild(opt);
    }

    // Majors
    els.unitMajorFilter.innerHTML = '<option value="">همه رشته‌ها</option>';
    const seenMajors = new Set();
    for (const s of state.students) {
      const mid = String(s.majorId || s.officialMajorId || '');
      if (!mid || seenMajors.has(mid)) continue;
      seenMajors.add(mid);
      const opt = document.createElement('option');
      opt.value = mid;
      opt.textContent = s.majorTitle || `رشته ${mid}`;
      els.unitMajorFilter.appendChild(opt);
    }

    // Classes dropdown
    els.unitClassSelect.innerHTML = '<option value="">-- انتخاب کلاس برای بارگذاری درس‌گروه‌ها --</option>';
    const allOpt = document.createElement('option');
    allOpt.value = '__ALL__';
    allOpt.textContent = 'همه کلاس‌ها (نمایش کل درس‌گروه‌های مدرسه)';
    els.unitClassSelect.appendChild(allOpt);

    for (const cls of state.classRooms) {
      const opt = document.createElement('option');
      opt.value = String(cls.id);
      const label = cls.title || cls.name || cls.code || `کلاس ${cls.id}`;
      const gTitle = cls.gradeTypeTitle || (cls.gradeTypeId ? gradeTitle(cls.gradeTypeId) : '');
      opt.textContent = gTitle ? `${label} — پایه ${gTitle}` : label;
      els.unitClassSelect.appendChild(opt);
    }
    els.unitClassSelect.disabled = false;
  }

  async function loadBaseDataFromSida() {
    const tab = await panel.checkActiveTabConnection();
    if (!tab) {
      panel.appendLog('error', 'اتصال به تب سیدا برقرار نشد. لطفاً ابتدا وارد سامانه سیدا شوید.');
      return;
    }

    els.unitLoadBaseBtn.disabled = true;
    els.unitLoadBaseBtn.textContent = '⏳ در حال بارگذاری از سیدا...';
    panel.appendLog('info', 'در حال دریافت لیست دانش‌آموزان، پایه‌ها و کلاس‌ها از سرور سیدا...');

    try {
      const res = await panel.sendUnitBridgeCommand(tab.id, 'LOAD_BASE_DATA', {});
      state.gradeTypes = res.gradeTypes || [];
      state.classRooms = res.classRooms || [];
      state.students = res.students || [];
      state.selectedStudentIds.clear();

      const uc = res.userContext || {};
      els.unitSchoolBadge.textContent = uc.schoolTitle
        ? `${uc.schoolTitle} (${uc.timeYearTypeTitle || ''})`
        : `${state.students.length} دانش‌آموز`;

      els.unitStudentTools.classList.remove('hidden');
      populateFiltersAndClasses();
      renderStudentChecklist();

      panel.appendLog(
        'success',
        `اطلاعات سیدا بارگذاری شد: ${state.students.length} دانش‌آموز و ${state.classRooms.length} کلاس.`
      );
    } catch (err) {
      panel.appendLog('error', `خطا در بارگذاری اطلاعات سیدا: ${err.message}`);
    } finally {
      els.unitLoadBaseBtn.disabled = false;
      els.unitLoadBaseBtn.textContent = '🔄 بروزرسانی دانش‌آموزان و کلاس‌ها از سیدا';
    }
  }

  function renderCourseGroupsChecklist() {
    els.unitCourseGroupList.innerHTML = '';
    if (state.courseGroups.length === 0) {
      els.unitCourseGroupList.innerHTML = '<div class="helper-note" style="text-align:center;padding:10px;">درس‌گروهی برای این کلاس یافت نشد.</div>';
      updateUnitControlsUI();
      return;
    }

    const frag = document.createDocumentFragment();
    for (const cg of state.courseGroups) {
      const cgId = String(cg.id || cg.courseGroupId || cg.courseId);
      const row = document.createElement('label');
      row.className = 'check-row';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = state.selectedCourseGroupIds.has(cgId);
      cb.addEventListener('change', () => {
        if (cb.checked) state.selectedCourseGroupIds.add(cgId);
        else state.selectedCourseGroupIds.delete(cgId);
        updateUnitControlsUI();
      });

      const body = document.createElement('div');
      body.className = 'check-row-body';

      const title = document.createElement('span');
      title.className = 'check-row-title';
      const code = cg.officialCourseId || cg.courseCode || cg.courseId || '';
      const name = cg.courseTitle || cg.title || cg.courseName || 'درس بدون عنوان';
      title.textContent = code ? `${code} - ${name}` : name;

      const sub = document.createElement('span');
      sub.className = 'check-row-sub';
      const teacher = `${cg.personelFirstName || cg.teacherFirstName || ''} ${cg.personelLastName || cg.teacherLastName || cg.teacherName || ''}`.trim();
      const gCode = cg.groupCode || cg.code || '';
      sub.textContent = `کد گروه: ${gCode || '-'} | معلم: ${teacher || '-'} | واحد: ${cg.unit ?? '-'}`;

      body.appendChild(title);
      body.appendChild(sub);
      row.appendChild(cb);
      row.appendChild(body);
      frag.appendChild(row);
    }
    els.unitCourseGroupList.appendChild(frag);
    updateUnitControlsUI();
  }

  async function onClassSelected() {
    const val = els.unitClassSelect.value;
    state.courseGroups = [];
    state.selectedCourseGroupIds.clear();

    if (!val) {
      els.unitCourseGroupWrapper.classList.add('hidden');
      updateUnitControlsUI();
      return;
    }

    const tab = await panel.checkActiveTabConnection();
    if (!tab) return;

    const clsObj = val === '__ALL__' ? null : state.classRooms.find((c) => String(c.id) === val);
    panel.appendLog('info', `در حال دریافت درس‌گروه‌های ${clsObj ? clsObj.title || clsObj.code : 'کل مدرسه'}...`);

    try {
      const res = await panel.sendUnitBridgeCommand(tab.id, 'LOAD_CLASS_COURSE_GROUPS', {
        classRoomId: clsObj ? clsObj.id : null,
        gradeTypeId: clsObj ? clsObj.gradeTypeId : null
      });
      state.courseGroups = res.courseGroups || [];
      els.unitCourseGroupWrapper.classList.remove('hidden');
      renderCourseGroupsChecklist();
      panel.appendLog('success', `${state.courseGroups.length} درس‌گروه بارگذاری شد.`);
    } catch (err) {
      panel.appendLog('error', `خطا در دریافت درس‌گروه‌ها: ${err.message}`);
    }
  }

  async function importStudentIdsFromFile(file) {
    if (!file || state.students.length === 0) return;
    try {
      const parsed = await window.SidaFileParser.parseFile(file);
      const idTokens = new Set();
      for (const row of parsed.rows) {
        for (const [k, v] of Object.entries(row)) {
          if (k === '__rowNumber') continue;
          const clean = window.SidaFileParser.toEnglishDigits(v).replace(/\s+/g, '');
          if (/^\d{5,15}$/.test(clean)) idTokens.add(clean);
        }
      }

      let matched = 0;
      for (const s of state.students) {
        const sid = String(s.studentId || '');
        const nat = String(s.nationalCode || '');
        if (idTokens.has(sid) || (nat && idTokens.has(nat))) {
          state.selectedStudentIds.add(sid);
          matched++;
        }
      }
      renderStudentChecklist();
      panel.appendLog('success', `از فایل «${file.name}» تعداد ${matched} دانش‌آموز شناسایی و انتخاب شدند.`);
    } catch (err) {
      panel.appendLog('error', `خطا در خواندن فایل کد دانش‌آموزان: ${err.message}`);
    }
  }

  function exportFilteredStudentsCSV() {
    const list = getFilteredStudents();
    if (!list.length) return;
    const headers = ['کد دانش آموز', 'نام', 'نام خانوادگی', 'نام پدر', 'پایه', 'رشته', 'کد ملی'];
    const rows = list.map((s) => ({
      'کد دانش آموز': s.studentId || '',
      'نام': s.studentFirstName || '',
      'نام خانوادگی': s.studentLastName || '',
      'نام پدر': s.studentFatherName || '',
      'پایه': gradeTitle(s.gradeTypeId),
      'رشته': s.majorTitle || '',
      'کد ملی': s.nationalCode || ''
    }));
    panel.downloadCSVFile('sida-students-list.csv', headers, rows);
    panel.appendLog('info', `لیست ${rows.length} دانش‌آموز با فرمت CSV (سازگار با اکسل) دانلود شد.`);
  }

  /* ===================== NORMAL MODE: BATCH EXECUTION LOOP ===================== */

  async function waitWhilePaused() {
    while (state.isPaused && !state.isStopped) {
      await new Promise((resolve) => {
        state.pauseResolver = resolve;
      });
    }
  }

  async function delayInterruptible(ms) {
    let elapsed = 0;
    while (elapsed < ms) {
      if (state.isStopped) return;
      if (state.isPaused) {
        await waitWhilePaused();
        if (state.isStopped) return;
      }
      const step = Math.min(100, ms - elapsed);
      await new Promise((r) => setTimeout(r, step));
      elapsed += step;
    }
  }

  async function startUnitBatch() {
    if (state.isRunning) return;
    const tab = await panel.checkActiveTabConnection();
    if (!tab) {
      panel.appendLog('error', 'اتصال به تب سیدا برقرار نشد.');
      return;
    }

    const opMode = els.unitOpModeSelect.value;
    const dryRun = els.unitDryRunCheckbox.checked;
    const selectedStudents = state.students.filter((s) => state.selectedStudentIds.has(String(s.studentId)));
    const selectedCourses = state.courseGroups.filter((cg) =>
      state.selectedCourseGroupIds.has(String(cg.id || cg.courseGroupId || cg.courseId))
    );

    if (!selectedStudents.length) return;
    if (opMode !== 'deleteAll' && !selectedCourses.length) return;

    // Explicit confirmation before real server mutations
    if (!dryRun) {
      const opLabel =
        opMode === 'add'
          ? `افزودن ${selectedCourses.length} درس به ${selectedStudents.length} دانش‌آموز`
          : opMode === 'deleteSelected'
          ? `حذف ${selectedCourses.length} درس از ${selectedStudents.length} دانش‌آموز`
          : `حذف کامل تمام دروس غیرنهایی از ${selectedStudents.length} دانش‌آموز`;

      const confirmed = window.confirm(
        `آیا از اجرای واقعی عملیات زیر در سامانه سیدا اطمینان دارید؟\n\n${opLabel}\n\n(در صورت تردید، ابتدا تیک «حالت آزمایشی Dry-Run» را بزنید.)`
      );
      if (!confirmed) return;
    }

    const delayMs = Math.max(300, Math.min(20000, parseInt(els.unitDelayInput.value, 10) || 1500));
    els.unitDelayInput.value = String(delayMs);

    const clsVal = els.unitClassSelect.value;
    const selectedClassObj = clsVal && clsVal !== '__ALL__' ? state.classRooms.find((c) => String(c.id) === clsVal) : null;

    state.isRunning = true;
    state.isPaused = false;
    state.isStopped = false;
    state.totalCount = selectedStudents.length;
    state.processedCount = 0;
    state.successCount = 0;
    state.skippedCount = 0;
    state.errorCount = 0;
    state.errorRecords = [];

    setUnitBadge('running', dryRun ? 'در حال شبیه‌سازی...' : 'در حال اجرا...');
    updateUnitControlsUI();
    updateUnitProgressUI();

    panel.appendLog(
      'info',
      `شروع ${dryRun ? '[حالت آزمایشی Dry-Run]' : '[اجرای واقعی]'} برای ${selectedStudents.length} دانش‌آموز (تأخیر ${delayMs}ms)...`
    );

    for (let i = 0; i < selectedStudents.length; i++) {
      if (state.isStopped) break;
      if (state.isPaused) {
        await waitWhilePaused();
        if (state.isStopped) break;
      }

      const student = selectedStudents[i];
      const sLabel = `${i + 1}/${selectedStudents.length} — ${studentFullName(student)} (${student.studentId})`;

      try {
        let res;
        if (opMode === 'add') {
          res = await panel.sendUnitBridgeCommand(tab.id, 'ADD_COURSES_FOR_STUDENT', {
            student,
            courseGroups: selectedCourses,
            classRoom: selectedClassObj,
            dryRun
          });
        } else {
          res = await panel.sendUnitBridgeCommand(tab.id, 'DELETE_COURSES_FOR_STUDENT', {
            student,
            targetCourseIds: selectedCourses.map((c) => c.courseId),
            deleteAll: opMode === 'deleteAll',
            dryRun
          });
        }

        state.processedCount++;
        if (res.skipped) {
          state.skippedCount++;
          panel.appendLog('warn', `${sLabel}: ${res.message}`);
        } else {
          state.successCount++;
          panel.appendLog('success', `${sLabel}: ${res.message}`);
        }
      } catch (err) {
        state.processedCount++;
        state.errorCount++;
        const errMsg = err && err.message ? err.message : String(err);
        panel.appendLog('error', `${sLabel} خطا داد: ${errMsg}`);
        state.errorRecords.push({
          'کد دانش آموز': student.studentId || '',
          'نام و نام خانوادگی': studentFullName(student),
          'پایه': gradeTitle(student.gradeTypeId),
          'رشته': student.majorTitle || '',
          'عملیات': opMode,
          'شرح خطا': errMsg,
          'زمان': panel.getTimeString()
        });
      }

      updateUnitProgressUI();
      if (i < selectedStudents.length - 1 && !state.isStopped) {
        await delayInterruptible(delayMs);
      }
    }

    const wasStopped = state.isStopped;
    state.isRunning = false;
    state.isPaused = false;
    state.isStopped = false;
    state.pauseResolver = null;

    if (wasStopped) {
      setUnitBadge('stopped', 'لغو شد');
      panel.appendLog('warn', `عملیات متوقف شد (موفق: ${state.successCount} | ردشده: ${state.skippedCount} | خطا: ${state.errorCount}).`);
    } else {
      setUnitBadge('done', dryRun ? 'پایان آزمایشی' : 'تکمیل شد');
      panel.appendLog('info', `پایان عملیات! موفق: ${state.successCount} | ردشده: ${state.skippedCount} | خطا: ${state.errorCount}.`);
    }

    updateUnitControlsUI();
    updateUnitProgressUI();
  }

  /* ===================== POODEMANI / YADGIRI MODE ===================== */

  async function loadPoodemaniGroups() {
    const tab = await panel.checkActiveTabConnection();
    if (!tab) return;

    const mode = els.poodemaniModeSelect.value;
    const isOptionalCourse = els.poodemaniOptionalCheck.checked;
    els.poodemaniLoadGroupsBtn.disabled = true;
    panel.appendLog('info', `در حال دریافت درس‌گروه‌های ${mode === 'yadgiri' ? 'واحد یادگیری' : 'پودمانی'}...`);

    try {
      const res = await panel.sendUnitBridgeCommand(tab.id, 'LOAD_POODEMANI_GROUPS', { mode, isOptionalCourse });
      state.poodemaniGroups = res.courseGroups || [];
      els.poodemaniGroupSelect.innerHTML = '<option value="">-- انتخاب درس‌گروه --</option>';
      state.poodemaniGroups.forEach((g, idx) => {
        const opt = document.createElement('option');
        opt.value = String(idx);
        const title = g.courseTitle || g.title || g.courseName || `گروه ${g.id}`;
        const cls = g.classRoomTitle || g.className || g.groupCode || '';
        opt.textContent = cls ? `${title} (${cls})` : title;
        els.poodemaniGroupSelect.appendChild(opt);
      });
      els.poodemaniGroupSelect.disabled = false;
      els.poodemaniDetailsBox.classList.add('hidden');
      panel.appendLog('success', `${state.poodemaniGroups.length} درس‌گروه پودمانی/یادگیری بارگذاری شد.`);
    } catch (err) {
      panel.appendLog('error', `خطا در بارگذاری درس‌گروه‌های پودمانی: ${err.message}`);
    } finally {
      els.poodemaniLoadGroupsBtn.disabled = false;
    }
  }

  function renderPoodemaniUI() {
    const isYadgiri = els.poodemaniModeSelect.value === 'yadgiri';

    // Students
    els.poodemaniStudentList.innerHTML = '';
    for (const s of state.poodemaniStudents) {
      const sid = s.studentId ?? s.id;
      const row = document.createElement('label');
      row.className = 'check-row';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = state.selectedPoodemaniStudentIds.has(sid);
      cb.addEventListener('change', () => {
        if (cb.checked) state.selectedPoodemaniStudentIds.add(sid);
        else state.selectedPoodemaniStudentIds.delete(sid);
        els.poodemaniStudentCountBadge.textContent = String(state.selectedPoodemaniStudentIds.size);
      });
      const body = document.createElement('div');
      body.className = 'check-row-body';
      body.innerHTML = `<span class="check-row-title">${studentFullName(s)} (${sid})</span>`;
      row.appendChild(cb);
      row.appendChild(body);
      els.poodemaniStudentList.appendChild(row);
    }
    els.poodemaniStudentCountBadge.textContent = String(state.selectedPoodemaniStudentIds.size);

    // Poodemans & optional Yadgiris
    els.poodemaniItemList.innerHTML = '';
    const maxPoodeman = state.poodemaniItems[0]?.maxPoodeman || 99;
    els.poodemaniLimitBadge.textContent = `حداکثر ${maxPoodeman} پودمان`;

    for (const p of state.poodemaniItems) {
      const wrap = document.createElement('div');
      const row = document.createElement('label');
      row.className = 'check-row';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = state.selectedPoodemanMap.has(p.id);
      cb.addEventListener('change', () => {
        if (cb.checked) {
          if (state.selectedPoodemanMap.size >= maxPoodeman) {
            cb.checked = false;
            panel.appendLog('warn', `حداکثر ${maxPoodeman} پودمان قابل انتخاب است.`);
            return;
          }
          state.selectedPoodemanMap.set(p.id, new Set());
        } else {
          state.selectedPoodemanMap.delete(p.id);
        }
        renderPoodemaniUI();
      });

      const body = document.createElement('div');
      body.className = 'check-row-body';
      const title = document.createElement('span');
      title.className = 'check-row-title';
      title.textContent = p.title || p.name || `پودمان ${p.id}`;
      body.appendChild(title);
      row.appendChild(cb);
      row.appendChild(body);
      wrap.appendChild(row);

      if (isYadgiri && state.selectedPoodemanMap.has(p.id) && Array.isArray(p.yadgiri) && p.yadgiri.length) {
        const yBox = document.createElement('div');
        yBox.className = 'yadgiri-nested';
        const ySet = state.selectedPoodemanMap.get(p.id);
        const maxY = p.maxYadgiri || 99;

        for (const y of p.yadgiri) {
          const yRow = document.createElement('label');
          yRow.className = 'check-row';
          const yCb = document.createElement('input');
          yCb.type = 'checkbox';
          yCb.checked = ySet.has(y.id);
          yCb.addEventListener('change', () => {
            if (yCb.checked) {
              if (ySet.size >= maxY) {
                yCb.checked = false;
                panel.appendLog('warn', `برای این پودمان حداکثر ${maxY} یادگیری مجاز است.`);
                return;
              }
              ySet.add(y.id);
            } else {
              ySet.delete(y.id);
            }
          });
          const yLbl = document.createElement('span');
          yLbl.textContent = y.title || y.name || `یادگیری ${y.id}`;
          yRow.appendChild(yCb);
          yRow.appendChild(yLbl);
          yBox.appendChild(yRow);
        }
        wrap.appendChild(yBox);
      }

      els.poodemaniItemList.appendChild(wrap);
    }

    els.poodemaniSelectedCountBadge.textContent = `${state.selectedPoodemanMap.size} انتخاب`;
  }

  async function onPoodemaniGroupSelected() {
    const idx = els.poodemaniGroupSelect.value;
    if (idx === '') {
      els.poodemaniDetailsBox.classList.add('hidden');
      return;
    }
    const group = state.poodemaniGroups[Number(idx)];
    if (!group) return;

    const tab = await panel.checkActiveTabConnection();
    if (!tab) return;

    state.activePoodemaniGroup = group;
    state.selectedPoodemaniStudentIds.clear();
    state.selectedPoodemanMap.clear();

    try {
      const res = await panel.sendUnitBridgeCommand(tab.id, 'LOAD_POODEMANI_DETAILS', {
        courseGroupId: group.courseGroupId || group.id,
        courseId: group.courseId,
        majorId: group.majorId
      });
      state.poodemaniStudents = res.students || [];
      state.poodemaniItems = res.poodemans || [];
      els.poodemaniDetailsBox.classList.remove('hidden');
      renderPoodemaniUI();
      panel.appendLog('success', `${state.poodemaniStudents.length} دانش‌آموز و ${state.poodemaniItems.length} پودمان بارگذاری شد.`);
    } catch (err) {
      panel.appendLog('error', `خطا در دریافت جزئیات پودمان: ${err.message}`);
    }
  }

  async function savePoodemaniBulk() {
    const group = state.activePoodemaniGroup;
    if (!group) return;
    const studentIds = Array.from(state.selectedPoodemaniStudentIds);
    const isYadgiri = els.poodemaniModeSelect.value === 'yadgiri';
    const selections = Array.from(state.selectedPoodemanMap.entries()).map(([poodemaniId, ySet]) => ({
      poodemaniId,
      yadgiriIds: isYadgiri ? Array.from(ySet) : []
    }));

    if (!studentIds.length) {
      panel.appendLog('warn', 'حداقل یک دانش‌آموز انتخاب کنید.');
      return;
    }
    if (!selections.length) {
      panel.appendLog('warn', 'حداقل یک پودمان انتخاب کنید.');
      return;
    }

    const dryRun = els.poodemaniDryRunCheck.checked;
    if (!dryRun) {
      const ok = window.confirm(
        `ثبت واقعی انتخاب واحد پودمانی (${selections.length} پودمان) برای ${studentIds.length} دانش‌آموز در سیدا انجام شود؟`
      );
      if (!ok) return;
    }

    const tab = await panel.checkActiveTabConnection();
    if (!tab) return;

    els.poodemaniSaveBtn.disabled = true;
    try {
      const res = await panel.sendUnitBridgeCommand(tab.id, 'SAVE_POODEMANI_SELECTION', {
        courseGroupId: group.courseGroupId || group.id,
        courseId: group.courseId,
        majorId: group.majorId,
        studentIds,
        selections,
        dryRun
      });
      panel.appendLog('success', res.message);
    } catch (err) {
      panel.appendLog('error', `خطا در ثبت پودمانی: ${err.message}`);
    } finally {
      els.poodemaniSaveBtn.disabled = false;
    }
  }

  /* ===================== AUTO UNIT SELECTION MODE ===================== */

  async function runAutoUnitSelection() {
    const dryRun = els.autoUnitDryRunCheck.checked;
    if (!dryRun) {
      const ok = window.confirm(
        'آیا از اجرای «انتخاب واحد اتوماتیک کل مدرسه» در سیدا اطمینان دارید؟ (پیش از این باید درس‌گروه‌ها ایجاد شده باشند.)'
      );
      if (!ok) return;
    }

    const tab = await panel.checkActiveTabConnection();
    if (!tab) return;

    els.runAutoUnitBtn.disabled = true;
    try {
      const res = await panel.sendUnitBridgeCommand(tab.id, 'RUN_AUTO_UNIT_SELECTION', { dryRun });
      panel.appendLog('success', res.message);
    } catch (err) {
      panel.appendLog('error', `خطا در انتخاب واحد اتوماتیک: ${err.message}`);
    } finally {
      els.runAutoUnitBtn.disabled = false;
    }
  }

  /* ===================== EVENT WIRING ===================== */

  els.subTabNormalBtn.addEventListener('click', () => switchSubTab('normal'));
  els.subTabPoodemaniBtn.addEventListener('click', () => switchSubTab('poodemani'));
  els.subTabAutoBtn.addEventListener('click', () => switchSubTab('auto'));

  els.unitLoadBaseBtn.addEventListener('click', loadBaseDataFromSida);
  els.unitGradeFilter.addEventListener('change', renderStudentChecklist);
  els.unitMajorFilter.addEventListener('change', renderStudentChecklist);
  els.unitStudentSearch.addEventListener('input', renderStudentChecklist);

  els.unitSelectAllStudentsBtn.addEventListener('click', () => {
    for (const s of getFilteredStudents()) state.selectedStudentIds.add(String(s.studentId));
    renderStudentChecklist();
  });

  els.unitClearStudentsBtn.addEventListener('click', () => {
    state.selectedStudentIds.clear();
    renderStudentChecklist();
  });

  els.unitImportIdsInput.addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) importStudentIdsFromFile(f);
    e.target.value = '';
  });

  els.unitExportStudentsBtn.addEventListener('click', exportFilteredStudentsCSV);

  els.unitOpModeSelect.addEventListener('change', updateUnitControlsUI);
  els.unitClassSelect.addEventListener('change', onClassSelected);

  els.unitSelectAllCoursesBtn.addEventListener('click', () => {
    for (const cg of state.courseGroups) {
      state.selectedCourseGroupIds.add(String(cg.id || cg.courseGroupId || cg.courseId));
    }
    renderCourseGroupsChecklist();
  });

  els.unitClearCoursesBtn.addEventListener('click', () => {
    state.selectedCourseGroupIds.clear();
    renderCourseGroupsChecklist();
  });

  els.unitStartBtn.addEventListener('click', startUnitBatch);
  els.unitPauseBtn.addEventListener('click', () => {
    if (!state.isRunning) return;
    state.isPaused = !state.isPaused;
    setUnitBadge(state.isPaused ? 'paused' : 'running', state.isPaused ? 'توقف موقت' : 'در حال اجرا...');
    if (!state.isPaused && state.pauseResolver) {
      state.pauseResolver();
      state.pauseResolver = null;
    }
    updateUnitControlsUI();
  });
  els.unitStopBtn.addEventListener('click', () => {
    if (!state.isRunning) return;
    state.isStopped = true;
    state.isPaused = false;
    if (state.pauseResolver) {
      state.pauseResolver();
      state.pauseResolver = null;
    }
  });

  els.unitExportErrorsBtn.addEventListener('click', () => {
    if (!state.errorRecords.length) return;
    panel.downloadCSVFile(
      'sida-unit-selection-errors.csv',
      ['کد دانش آموز', 'نام و نام خانوادگی', 'پایه', 'رشته', 'عملیات', 'شرح خطا', 'زمان'],
      state.errorRecords
    );
  });

  // Poodemani events
  els.poodemaniLoadGroupsBtn.addEventListener('click', loadPoodemaniGroups);
  els.poodemaniGroupSelect.addEventListener('change', onPoodemaniGroupSelected);
  els.poodemaniSelectAllStudentsBtn.addEventListener('click', () => {
    for (const s of state.poodemaniStudents) state.selectedPoodemaniStudentIds.add(s.studentId ?? s.id);
    renderPoodemaniUI();
  });
  els.poodemaniClearStudentsBtn.addEventListener('click', () => {
    state.selectedPoodemaniStudentIds.clear();
    renderPoodemaniUI();
  });
  els.poodemaniSaveBtn.addEventListener('click', savePoodemaniBulk);

  // Auto mode event
  els.runAutoUnitBtn.addEventListener('click', runAutoUnitSelection);

  updateUnitControlsUI();
  updateUnitProgressUI();
})();
