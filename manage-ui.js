/**
 * SidaDesk — Management & Smart Unit Selection Controller (v1.7)
 * Powers the 4 primary Manager action tabs (controlled by the unified top Dry-Run switch):
 *  - Tab 1 (cs*): تعریف دروس کلاس (3-tier delete safety + Tri-State Master Checkbox)
 *  - Tab 2 (tc*): تخصیص معلم (default: teacher's + unassigned; toggle all for transfer)
 *  - Tab 3 (su*): انتخاب واحد هوشمند (100% safe additive-only — NEVER deletes courses/grades)
 *  - Tab 4 (cc*): حذف و ویرایش درس (all courses + grade/major/class/search + scored warning + force-delete)
 */
(function () {
  'use strict';

  const panel = window.SidaDeskPanel;
  const store = window.SidaDeskState;
  if (!panel || !store) return;

  function normFa(str) {
    return String(str ?? '')
      .replace(/[\u064A\u0649]/g, 'ی')
      .replace(/\u0643/g, 'ک')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function matchStudentClass(student, cls) {
    if (!student || !cls) return false;
    if (student.classRoomId && cls.id && Number(student.classRoomId) === Number(cls.id)) return true;
    const sCode = String(student.classRoomCode || student.groupCode || '').trim();
    const cCode = String(cls.classRoomCode || cls.code || '').trim();
    if (sCode && cCode && sCode === cCode) {
      if (!student.gradeTypeId || !cls.gradeTypeId || Number(student.gradeTypeId) === Number(cls.gradeTypeId)) {
        return true;
      }
    }
    return false;
  }

  function getClassCourseGroups(cls) {
    if (!cls) return [];
    const cCode = String(cls.classRoomCode || cls.code || '').trim();
    return store.allCourseGroups.filter((cg) => {
      if (cg.classRoomId && cls.id && Number(cg.classRoomId) === Number(cls.id)) return true;
      const gCode = String(cg.groupCode || '').trim();
      if (cCode && gCode && gCode === cCode) {
        if (!cg.gradeTypeId || !cls.gradeTypeId || Number(cg.gradeTypeId) === Number(cls.gradeTypeId)) {
          return true;
        }
      }
      return false;
    });
  }

  function teacherMatchesCourseGroup(cg, teacher) {
    if (!cg || !teacher) return false;
    const tId = Number(teacher.id || 0);
    const tPersId = Number(teacher.personelId || 0);
    const cgSpId = Number(cg.schoolPersonelId || cg.SchoolPersonelId || 0);
    const cgPersId = Number(cg.personelId || 0);

    if (tId && cgSpId && tId === cgSpId) return true;
    if (tPersId && cgPersId && tPersId === cgPersId) return true;
    const tFull = normFa(panel.teacherName(teacher));
    const cgFull = normFa(panel.cgTeacherDisplay(cg));
    return Boolean(tFull && cgFull && tFull === cgFull);
  }

  /* =========================================================================
   * TAB 1: تعریف دروس کلاس (cs*)
   * ========================================================================= */

  const csEls = {
    diffBadge: document.getElementById('csDiffBadge'),
    classSelect: document.getElementById('csClassSelect'),
    workspace: document.getElementById('csWorkspace'),
    classMeta: document.getElementById('csClassMeta'),
    groupTypeSelect: document.getElementById('csGroupTypeSelect'),
    groupCodeInput: document.getElementById('csGroupCodeInput'),
    courseSearch: document.getElementById('csCourseSearch'),
    masterCheck: document.getElementById('csMasterCheck'),
    countBadge: document.getElementById('csCountBadge'),
    resetBtn: document.getElementById('csResetBtn'),
    checklist: document.getElementById('csCourseChecklist'),
    applyBtn: document.getElementById('csApplyBtn'),
    applyBtnText: document.getElementById('csApplyBtnText'),
    cancelBtn: document.getElementById('csCancelBtn')
  };

  const csState = {
    selectedClass: null,
    courses: [],
    existingByCourseId: new Map(),
    enrollmentInfo: {},
    originalDefinedIds: new Set(),
    selectedCourseIds: new Set(),
    lockedCourseIds: new Set(),
    isBusy: false
  };

  function populateCsClassDropdown() {
    const prevVal = csEls.classSelect.value;
    csEls.classSelect.innerHTML = '<option value="">-- انتخاب کلاس --</option>';
    const sorted = [...store.classRooms].sort((a, b) =>
      panel.formatClassFullName(a).localeCompare(panel.formatClassFullName(b), 'fa')
    );
    for (const cls of sorted) {
      const opt = document.createElement('option');
      opt.value = String(cls.id);
      const cgCount = getClassCourseGroups(cls).length;
      opt.textContent = `${panel.formatClassFullName(cls)} — (${cgCount} درس تعریف‌شده)`;
      csEls.classSelect.appendChild(opt);
    }
    csEls.classSelect.disabled = sorted.length === 0;
    if (prevVal && sorted.some((c) => String(c.id) === prevVal)) {
      csEls.classSelect.value = prevVal;
    }

    if (store.groupTypes && store.groupTypes.length > 0) {
      const curGt = csEls.groupTypeSelect.value || '1';
      csEls.groupTypeSelect.innerHTML = '';
      for (const gt of store.groupTypes) {
        const opt = document.createElement('option');
        opt.value = String(gt.value ?? gt.id ?? 1);
        opt.textContent = gt.text || gt.title || `نوع ${opt.value}`;
        csEls.groupTypeSelect.appendChild(opt);
      }
      if ([...csEls.groupTypeSelect.options].some((o) => o.value === curGt)) {
        csEls.groupTypeSelect.value = curGt;
      }
    }
  }

  function getCsVisibleCourses() {
    const q = normFa(csEls.courseSearch.value);
    return csState.courses.filter((c) => {
      if (!q) return true;
      const hay = normFa(`${c.title || c.courseTitle || ''} ${c.officialCourseId || c.courseCode || c.courseId || c.id || ''}`);
      return hay.includes(q);
    });
  }

  function updateCsDiffState() {
    let toAdd = 0;
    let toDel = 0;
    for (const cid of csState.selectedCourseIds) {
      if (!csState.originalDefinedIds.has(cid)) toAdd++;
    }
    for (const cid of csState.originalDefinedIds) {
      if (!csState.selectedCourseIds.has(cid) && !csState.lockedCourseIds.has(cid)) toDel++;
    }

    const totalChanges = toAdd + toDel;
    if (totalChanges === 0) {
      csEls.diffBadge.className = 'state-badge state-idle';
      csEls.diffBadge.textContent = 'بدون تغییر';
      csEls.applyBtn.disabled = true;
    } else {
      csEls.diffBadge.className = 'state-badge state-running';
      const parts = [];
      if (toAdd > 0) parts.push(`+${toAdd} تعریف`);
      if (toDel > 0) parts.push(`-${toDel} حذف`);
      csEls.diffBadge.textContent = parts.join(' | ');
      csEls.applyBtn.disabled = csState.isBusy;
    }

    const visible = getCsVisibleCourses();
    const unlockedVisibleIds = visible
      .map((c) => Number(c.courseId ?? c.id))
      .filter((cid) => !csState.lockedCourseIds.has(cid));
    panel.syncMasterCheckbox(csEls.masterCheck, unlockedVisibleIds, csState.selectedCourseIds);
    csEls.countBadge.textContent = `${csState.selectedCourseIds.size} از ${csState.courses.length} درس`;
  }

  function renderCsChecklist() {
    const visible = getCsVisibleCourses();
    csEls.checklist.innerHTML = '';

    if (visible.length === 0) {
      csEls.checklist.innerHTML = '<div class="helper-note" style="text-align:center;padding:12px;">هیچ درسی با این فیلتر پیدا نشد.</div>';
      updateCsDiffState();
      return;
    }

    const frag = document.createDocumentFragment();
    for (const c of visible) {
      const cid = Number(c.courseId ?? c.id);
      const existingCg = csState.existingByCourseId.get(cid) || null;
      const enroll = existingCg ? csState.enrollmentInfo[String(existingCg.id)] || { enrolledCount: 0, hasScores: false } : { enrolledCount: 0, hasScores: false };
      const isLocked = Boolean(existingCg && enroll.enrolledCount > 0);
      const isChecked = csState.selectedCourseIds.has(cid);
      const wasDefined = csState.originalDefinedIds.has(cid);

      const row = document.createElement('div');
      row.className = `check-row${isLocked ? ' row-locked' : ''}`;

      const label = document.createElement('label');
      label.className = 'check-row-main';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = isChecked;
      cb.disabled = isLocked || csState.isBusy;
      cb.addEventListener('change', () => {
        if (cb.checked) csState.selectedCourseIds.add(cid);
        else csState.selectedCourseIds.delete(cid);
        updateCsDiffState();
      });

      const titleSpan = document.createElement('span');
      titleSpan.className = 'check-title';
      titleSpan.textContent = panel.formatCourseFullName(c);

      label.appendChild(cb);
      label.appendChild(titleSpan);
      row.appendChild(label);

      const badges = document.createElement('div');
      badges.className = 'check-badges';

      const statusChip = document.createElement('span');
      if (wasDefined) {
        statusChip.className = 'chip chip-matched';
        statusChip.textContent = 'تعریف‌شده';
      } else {
        statusChip.className = 'chip';
        statusChip.textContent = 'تعریف‌نشده';
      }
      badges.appendChild(statusChip);

      if (existingCg) {
        const tDisp = panel.cgTeacherDisplay(existingCg);
        if (tDisp) {
          const tChip = document.createElement('span');
          tChip.className = 'chip chip-info';
          tChip.textContent = `دبیر: ${tDisp}`;
          badges.appendChild(tChip);
        }
        if (enroll.enrolledCount > 0) {
          const eChip = document.createElement('span');
          eChip.className = enroll.hasScores ? 'chip chip-danger' : 'chip chip-warn';
          eChip.innerHTML = `${panel.svgIcon('lock')} ${enroll.enrolledCount} دانش‌آموز${enroll.hasScores ? ' (دارای نمره)' : ''}`;
          badges.appendChild(eChip);

          const jumpBtn = document.createElement('button');
          jumpBtn.type = 'button';
          jumpBtn.className = 'btn btn-xs btn-ghost';
          jumpBtn.textContent = 'مدیریت در تب ۴';
          jumpBtn.title = 'برای حذف درسی که دانش‌آموز دارد از تب «حذف و ویرایش» اقدام کنید';
          jumpBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (typeof window.SidaDeskJumpToCourseGroup === 'function') {
              window.SidaDeskJumpToCourseGroup(existingCg.id);
            } else {
              panel.switchMainTab('manageCourse');
            }
          });
          badges.appendChild(jumpBtn);
        }
      }

      row.appendChild(badges);
      frag.appendChild(row);
    }

    csEls.checklist.appendChild(frag);
    updateCsDiffState();
  }

  async function loadSelectedClassApprovedCourses() {
    const classId = Number(csEls.classSelect.value);
    if (!classId) {
      csState.selectedClass = null;
      csEls.workspace.classList.add('hidden');
      return;
    }

    const cls = store.classRooms.find((c) => Number(c.id) === classId);
    if (!cls) return;

    const tab = await panel.checkActiveTabConnection();
    if (!tab) return;

    csState.selectedClass = cls;
    csState.isBusy = true;
    csEls.workspace.classList.remove('hidden');
    csEls.classMeta.textContent = `در حال دریافت دروس مصوب ${panel.formatClassFullName(cls)} از سیدا...`;
    csEls.checklist.innerHTML = '<div class="helper-note" style="text-align:center;padding:16px;">در حال بارگذاری دروس کلاس...</div>';
    csEls.groupCodeInput.value = cls.classRoomCode || cls.code || '';

    try {
      const res = await panel.sendUnitBridgeCommand(
        tab.id,
        'LOAD_CLASS_APPROVED_COURSES',
        { classRoom: cls, stageTypeId: store.userContext.stageTypeId },
        45000
      );

      csState.courses = res.courses || [];
      csState.existingByCourseId = new Map();
      csState.enrollmentInfo = res.enrollmentInfo || {};
      csState.originalDefinedIds = new Set();
      csState.selectedCourseIds = new Set();
      csState.lockedCourseIds = new Set();

      for (const eg of res.existingGroups || []) {
        const cid = Number(eg.courseId);
        csState.existingByCourseId.set(cid, eg);
        csState.originalDefinedIds.add(cid);
        csState.selectedCourseIds.add(cid);
        const info = csState.enrollmentInfo[String(eg.id)];
        if (info && info.enrolledCount > 0) {
          csState.lockedCourseIds.add(cid);
        }
        // Ensure existing course appears even if approved endpoint omitted it
        if (!csState.courses.some((c) => Number(c.courseId ?? c.id) === cid)) {
          csState.courses.push({
            id: cid,
            courseId: cid,
            title: eg.title || eg.courseTitle || `درس ${cid}`,
            officialCourseId: eg.officialCourseId || eg.courseCode || ''
          });
        }
      }

      csState.courses.sort((a, b) =>
        panel.formatCourseFullName(a).localeCompare(panel.formatCourseFullName(b), 'fa')
      );

      const lockedCount = csState.lockedCourseIds.size;
      csEls.classMeta.textContent =
        `${panel.formatClassFullName(cls)} — کل دروس مصوب: ${csState.courses.length} | تعریف‌شده: ${csState.originalDefinedIds.size}${lockedCount ? ` | دارای دانش‌آموز (قفل): ${lockedCount}` : ''}`;

      panel.appendLog('info', `دروس مصوب کلاس «${panel.formatClassFullName(cls)}» بارگذاری شد (${csState.originalDefinedIds.size}/${csState.courses.length} تعریف‌شده).`);
    } catch (err) {
      csEls.classMeta.textContent = `خطا در دریافت دروس کلاس: ${err.message}`;
      panel.appendLog('error', `خطا در بارگذاری دروس کلاس: ${err.message}`);
    } finally {
      csState.isBusy = false;
      renderCsChecklist();
    }
  }

  async function applyCsChanges() {
    if (csState.isBusy || !csState.selectedClass) return;
    const toAddIds = [...csState.selectedCourseIds].filter((cid) => !csState.originalDefinedIds.has(cid));
    const toDelIds = [...csState.originalDefinedIds].filter(
      (cid) => !csState.selectedCourseIds.has(cid) && !csState.lockedCourseIds.has(cid)
    );
    if (toAddIds.length === 0 && toDelIds.length === 0) return;

    const dryRun = panel.isDryRun();

    if (!dryRun) {
      // Tier-2 check: warn explicitly if any course being deleted already has a teacher assigned
      const delWithTeachers = toDelIds
        .map((cid) => csState.existingByCourseId.get(cid))
        .filter((cg) => cg && panel.cgHasTeacher(cg));

      if (delWithTeachers.length > 0) {
        const names = delWithTeachers.map((cg) => `${panel.formatCourseFullName(cg)} (دبیر: ${panel.cgTeacherDisplay(cg)})`).join('\n• ');
        const ok = window.confirm(
          `هشدار مهم!\n\nدرس‌های زیر قبلاً دبیر دارند (ولی هنوز دانش‌آموزی انتخاب واحد نکرده است):\n• ${names}\n\nآیا مطمئن هستید که می‌خواهید این درس‌ها حذف شوند؟`
        );
        if (!ok) return;
      } else if (toDelIds.length > 0) {
        const ok = window.confirm(
          `تأیید اعمال تغییرات واقعی روی کلاس «${panel.formatClassFullName(csState.selectedClass)}»:\n• تعریف جدید: ${toAddIds.length} درس\n• حذف درس بدون دانش‌آموز: ${toDelIds.length} درس\n\nادامه می‌دهید؟`
        );
        if (!ok) return;
      }
    }

    const tab = await panel.checkActiveTabConnection();
    if (!tab) return;

    csState.isBusy = true;
    csEls.applyBtn.disabled = true;
    panel.setLogVisible(true);
    panel.appendLog(
      'info',
      `${dryRun ? '[آزمایشی] ' : ''}شروع اعمال تغییرات دروس کلاس «${panel.formatClassFullName(csState.selectedClass)}» (+${toAddIds.length} تعریف، -${toDelIds.length} حذف)...`
    );

    const groupTypeId = Number(csEls.groupTypeSelect.value) || 1;
    const classRoomCode = csEls.groupCodeInput.value.trim() || csState.selectedClass.classRoomCode || csState.selectedClass.code || '';
    let okCount = 0;
    let errCount = 0;

    for (const cid of toAddIds) {
      const course = csState.courses.find((c) => Number(c.courseId ?? c.id) === cid);
      if (!course) continue;
      try {
        const r = await panel.sendUnitBridgeCommand(tab.id, 'ADD_COURSE_GROUP', {
          classRoom: csState.selectedClass,
          course,
          groupTypeId,
          classRoomCode,
          stageTypeId: store.userContext.stageTypeId,
          dryRun
        });
        okCount++;
        panel.appendLog('success', r.message);
      } catch (err) {
        errCount++;
        panel.appendLog('error', `خطا در تعریف «${panel.formatCourseFullName(course)}»: ${err.message}`);
      }
    }

    for (const cid of toDelIds) {
      const cg = csState.existingByCourseId.get(cid);
      if (!cg) continue;
      try {
        const r = await panel.sendUnitBridgeCommand(tab.id, 'DELETE_COURSE_GROUP', {
          courseGroupId: cg.id,
          dryRun
        });
        okCount++;
        panel.appendLog('success', `${r.message} — ${panel.formatCourseFullName(cg)}`);
      } catch (err) {
        errCount++;
        panel.appendLog('error', `خطا در حذف «${panel.formatCourseFullName(cg)}»: ${err.message}`);
      }
    }

    csState.isBusy = false;
    panel.appendLog(errCount > 0 ? 'warn' : 'success', `پایان عملیات تعریف/حذف دروس کلاس (موفق: ${okCount}، خطا: ${errCount}).`);

    if (!dryRun && okCount > 0) {
      await panel.loadAllSchoolData();
      await loadSelectedClassApprovedCourses();
    } else {
      updateCsDiffState();
    }
  }

  csEls.classSelect.addEventListener('change', loadSelectedClassApprovedCourses);
  csEls.courseSearch.addEventListener('input', renderCsChecklist);
  csEls.masterCheck.addEventListener('change', () => {
    const visible = getCsVisibleCourses();
    const shouldCheck = csEls.masterCheck.checked;
    for (const c of visible) {
      const cid = Number(c.courseId ?? c.id);
      if (csState.lockedCourseIds.has(cid)) continue;
      if (shouldCheck) csState.selectedCourseIds.add(cid);
      else csState.selectedCourseIds.delete(cid);
    }
    renderCsChecklist();
  });
  csEls.resetBtn.addEventListener('click', () => {
    csState.selectedCourseIds = new Set(csState.originalDefinedIds);
    renderCsChecklist();
  });
  csEls.cancelBtn.addEventListener('click', () => {
    csState.selectedCourseIds = new Set(csState.originalDefinedIds);
    renderCsChecklist();
  });
  csEls.applyBtn.addEventListener('click', applyCsChanges);

  /* =========================================================================
   * TAB 2: تخصیص معلم (tc*)
   * ========================================================================= */

  const tcEls = {
    diffBadge: document.getElementById('tcDiffBadge'),
    teacherSearch: document.getElementById('tcTeacherSearch'),
    teacherSelect: document.getElementById('tcTeacherSelect'),
    workspace: document.getElementById('tcWorkspace'),
    teacherMeta: document.getElementById('tcTeacherMeta'),
    courseSearch: document.getElementById('tcCourseSearch'),
    classFilter: document.getElementById('tcClassFilter'),
    showAllCoursesCheck: document.getElementById('tcShowAllCoursesCheck'),
    masterCheck: document.getElementById('tcMasterCheck'),
    assignedCountBadge: document.getElementById('tcAssignedCountBadge'),
    resetBtn: document.getElementById('tcResetBtn'),
    checklist: document.getElementById('tcCourseChecklist'),
    applyBtn: document.getElementById('tcApplyBtn'),
    applyBtnText: document.getElementById('tcApplyBtnText'),
    cancelBtn: document.getElementById('tcCancelBtn')
  };

  const tcState = {
    selectedTeacher: null,
    originalIds: new Set(),
    selectedIds: new Set(),
    isBusy: false
  };

  function populateTcDropdowns() {
    const prevTeacherVal = tcEls.teacherSelect.value;
    const q = normFa(tcEls.teacherSearch.value);

    const teachers = [...store.teachers]
      .filter((t) => {
        if (!q) return true;
        const hay = normFa(`${panel.teacherName(t)} ${t.personelId || ''} ${t.nationalCode || ''} ${t.id || ''}`);
        return hay.includes(q);
      })
      .sort((a, b) => panel.teacherName(a).localeCompare(panel.teacherName(b), 'fa'));

    tcEls.teacherSelect.innerHTML = '<option value="">-- انتخاب دبیر --</option>';
    for (const t of teachers) {
      const opt = document.createElement('option');
      const key = String(t.id ?? t.personelId);
      opt.value = key;
      const ownedCount = store.allCourseGroups.filter((cg) => teacherMatchesCourseGroup(cg, t)).length;
      opt.textContent = `${panel.teacherName(t)}${t.personelId ? ` (${t.personelId})` : ''} — ${ownedCount} درس`;
      tcEls.teacherSelect.appendChild(opt);
    }
    tcEls.teacherSelect.disabled = store.teachers.length === 0;
    if (prevTeacherVal && teachers.some((t) => String(t.id ?? t.personelId) === prevTeacherVal)) {
      tcEls.teacherSelect.value = prevTeacherVal;
    }

    // Class filter
    const prevCls = tcEls.classFilter.value;
    tcEls.classFilter.innerHTML = '<option value="">همه کلاس‌ها</option>';
    const sortedClasses = [...store.classRooms].sort((a, b) =>
      panel.formatClassFullName(a).localeCompare(panel.formatClassFullName(b), 'fa')
    );
    for (const cls of sortedClasses) {
      const opt = document.createElement('option');
      opt.value = String(cls.id);
      opt.textContent = panel.formatClassFullName(cls);
      tcEls.classFilter.appendChild(opt);
    }
    if (prevCls && sortedClasses.some((c) => String(c.id) === prevCls)) {
      tcEls.classFilter.value = prevCls;
    }
  }

  function getTcVisibleCourseGroups() {
    const showAll = Boolean(tcEls.showAllCoursesCheck.checked);
    const q = normFa(tcEls.courseSearch.value);
    const classId = tcEls.classFilter.value ? Number(tcEls.classFilter.value) : null;

    return store.allCourseGroups
      .filter((cg) => {
        const cgId = Number(cg.id);
        const isOwned = tcState.originalIds.has(cgId);
        const hasAnyTeacher = panel.cgHasTeacher(cg);

        if (!showAll && !isOwned && hasAnyTeacher) return false;

        if (classId) {
          const cls = panel.findClassForCourseGroup(cg);
          if (!cls || Number(cls.id) !== classId) return false;
        }

        if (q) {
          const hay = normFa(`${panel.formatCourseWithClass(cg)} ${panel.cgTeacherDisplay(cg)}`);
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Put teacher's own courses first, then unassigned, then others
        const aOwn = tcState.originalIds.has(Number(a.id)) ? 0 : !panel.cgHasTeacher(a) ? 1 : 2;
        const bOwn = tcState.originalIds.has(Number(b.id)) ? 0 : !panel.cgHasTeacher(b) ? 1 : 2;
        if (aOwn !== bOwn) return aOwn - bOwn;
        return panel.formatCourseWithClass(a).localeCompare(panel.formatCourseWithClass(b), 'fa');
      });
  }

  function updateTcDiffState() {
    let toAssign = 0;
    let toUnassign = 0;
    for (const id of tcState.selectedIds) {
      if (!tcState.originalIds.has(id)) toAssign++;
    }
    for (const id of tcState.originalIds) {
      if (!tcState.selectedIds.has(id)) toUnassign++;
    }

    if (toAssign === 0 && toUnassign === 0) {
      tcEls.diffBadge.className = 'state-badge state-idle';
      tcEls.diffBadge.textContent = 'بدون تغییر';
      tcEls.applyBtn.disabled = true;
    } else {
      tcEls.diffBadge.className = 'state-badge state-running';
      const parts = [];
      if (toAssign > 0) parts.push(`+${toAssign} تخصیص`);
      if (toUnassign > 0) parts.push(`-${toUnassign} سلب`);
      tcEls.diffBadge.textContent = parts.join(' | ');
      tcEls.applyBtn.disabled = tcState.isBusy;
    }

    const visibleIds = getTcVisibleCourseGroups().map((cg) => Number(cg.id));
    panel.syncMasterCheckbox(tcEls.masterCheck, visibleIds, tcState.selectedIds);
    tcEls.assignedCountBadge.textContent = `${tcState.selectedIds.size} درس انتخاب‌شده`;
  }

  function renderTcChecklist() {
    const visible = getTcVisibleCourseGroups();
    tcEls.checklist.innerHTML = '';

    if (visible.length === 0) {
      tcEls.checklist.innerHTML = '<div class="helper-note" style="text-align:center;padding:12px;">هیچ درسی با این شرایط پیدا نشد. (برای دیدن دروس سایر دبیران، تیک «نمایش همه دروس مدرسه» را بزنید.)</div>';
      updateTcDiffState();
      return;
    }

    const frag = document.createDocumentFragment();
    for (const cg of visible) {
      const cgId = Number(cg.id);
      const isOwned = tcState.originalIds.has(cgId);
      const otherTeacher = !isOwned && panel.cgHasTeacher(cg) ? panel.cgTeacherDisplay(cg) : '';

      const row = document.createElement('div');
      row.className = 'check-row';

      const label = document.createElement('label');
      label.className = 'check-row-main';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = tcState.selectedIds.has(cgId);
      cb.disabled = tcState.isBusy;
      cb.addEventListener('change', () => {
        if (cb.checked) tcState.selectedIds.add(cgId);
        else tcState.selectedIds.delete(cgId);
        updateTcDiffState();
      });

      const titleSpan = document.createElement('span');
      titleSpan.className = 'check-title';
      titleSpan.textContent = panel.formatCourseWithClass(cg);

      label.appendChild(cb);
      label.appendChild(titleSpan);
      row.appendChild(label);

      const badges = document.createElement('div');
      badges.className = 'check-badges';

      const chip = document.createElement('span');
      if (isOwned) {
        chip.className = 'chip chip-matched';
        chip.textContent = 'مال این دبیر';
      } else if (otherTeacher) {
        chip.className = 'chip chip-warn';
        chip.textContent = `دبیر فعلی: ${otherTeacher}`;
      } else {
        chip.className = 'chip';
        chip.textContent = 'بدون دبیر';
      }
      badges.appendChild(chip);
      row.appendChild(badges);
      frag.appendChild(row);
    }

    tcEls.checklist.appendChild(frag);
    updateTcDiffState();
  }

  function onSelectTeacher() {
    const val = tcEls.teacherSelect.value;
    if (!val) {
      tcState.selectedTeacher = null;
      tcEls.workspace.classList.add('hidden');
      return;
    }
    const teacher = store.teachers.find((t) => String(t.id ?? t.personelId) === val);
    if (!teacher) return;

    tcState.selectedTeacher = teacher;
    tcState.originalIds = new Set();
    tcState.selectedIds = new Set();

    for (const cg of store.allCourseGroups) {
      if (teacherMatchesCourseGroup(cg, teacher)) {
        const cgId = Number(cg.id);
        tcState.originalIds.add(cgId);
        tcState.selectedIds.add(cgId);
      }
    }

    const unassignedCount = store.allCourseGroups.filter((cg) => !panel.cgHasTeacher(cg)).length;
    tcEls.teacherMeta.textContent =
      `دبیر: ${panel.teacherName(teacher)}${teacher.personelId ? ` (کد پرسنلی: ${teacher.personelId})` : ''} — دروس فعلی: ${tcState.originalIds.size} | دروس بدون دبیر مدرسه: ${unassignedCount}`;
    tcEls.workspace.classList.remove('hidden');
    renderTcChecklist();
  }

  async function applyTcChanges() {
    if (tcState.isBusy || !tcState.selectedTeacher) return;
    const toAssign = [...tcState.selectedIds].filter((id) => !tcState.originalIds.has(id));
    const toUnassign = [...tcState.originalIds].filter((id) => !tcState.selectedIds.has(id));
    if (toAssign.length === 0 && toUnassign.length === 0) return;

    const dryRun = panel.isDryRun();
    const transfers = toAssign
      .map((id) => store.allCourseGroups.find((g) => Number(g.id) === id))
      .filter((cg) => cg && panel.cgHasTeacher(cg));

    if (!dryRun) {
      const transferNote = transfers.length > 0 ? `\nتوجه: ${transfers.length} درس از دبیر فعلی‌شان به این دبیر منتقل می‌شود.` : '';
      const ok = window.confirm(
        `ثبت تغییرات واقعی برای دبیر «${panel.teacherName(tcState.selectedTeacher)}»:\n• تخصیص/انتقال: ${toAssign.length} درس\n• سلب دبیر (بدون حذف درس): ${toUnassign.length} درس${transferNote}\n\nادامه می‌دهید؟`
      );
      if (!ok) return;
    }

    const tab = await panel.checkActiveTabConnection();
    if (!tab) return;

    tcState.isBusy = true;
    tcEls.applyBtn.disabled = true;
    panel.setLogVisible(true);
    panel.appendLog('info', `${dryRun ? '[آزمایشی] ' : ''}شروع ثبت تغییرات دبیر «${panel.teacherName(tcState.selectedTeacher)}»...`);

    let okCount = 0;
    let errCount = 0;

    for (const id of toAssign) {
      const cg = store.allCourseGroups.find((g) => Number(g.id) === id);
      if (!cg) continue;
      try {
        const r = await panel.sendUnitBridgeCommand(tab.id, 'VALIDATE_AND_ASSIGN_TEACHER', {
          courseGroup: cg,
          teacher: tcState.selectedTeacher,
          personelTypeId: tcState.selectedTeacher.personelTypeId || 1,
          unassign: false,
          dryRun
        });
        okCount++;
        panel.appendLog('success', `${r.message} (${panel.formatCourseWithClass(cg)})`);
      } catch (err) {
        errCount++;
        panel.appendLog('error', `خطا در تخصیص «${panel.formatCourseWithClass(cg)}»: ${err.message}`);
      }
    }

    for (const id of toUnassign) {
      const cg = store.allCourseGroups.find((g) => Number(g.id) === id);
      if (!cg) continue;
      try {
        const r = await panel.sendUnitBridgeCommand(tab.id, 'VALIDATE_AND_ASSIGN_TEACHER', {
          courseGroup: cg,
          unassign: true,
          dryRun
        });
        okCount++;
        panel.appendLog('success', `${r.message} (${panel.formatCourseWithClass(cg)})`);
      } catch (err) {
        errCount++;
        panel.appendLog('error', `خطا در سلب دبیر «${panel.formatCourseWithClass(cg)}»: ${err.message}`);
      }
    }

    tcState.isBusy = false;
    panel.appendLog(errCount > 0 ? 'warn' : 'success', `پایان عملیات تخصیص دبیر (موفق: ${okCount}، خطا: ${errCount}).`);

    if (!dryRun && okCount > 0) {
      const keepVal = tcEls.teacherSelect.value;
      await panel.loadAllSchoolData();
      tcEls.teacherSelect.value = keepVal;
      onSelectTeacher();
    } else {
      updateTcDiffState();
    }
  }

  tcEls.teacherSearch.addEventListener('input', populateTcDropdowns);
  tcEls.teacherSelect.addEventListener('change', onSelectTeacher);
  tcEls.courseSearch.addEventListener('input', renderTcChecklist);
  tcEls.classFilter.addEventListener('change', renderTcChecklist);
  tcEls.showAllCoursesCheck.addEventListener('change', renderTcChecklist);
  tcEls.masterCheck.addEventListener('change', () => {
    const visible = getTcVisibleCourseGroups();
    const shouldCheck = tcEls.masterCheck.checked;
    for (const cg of visible) {
      const cgId = Number(cg.id);
      if (shouldCheck) tcState.selectedIds.add(cgId);
      else tcState.selectedIds.delete(cgId);
    }
    renderTcChecklist();
  });
  tcEls.resetBtn.addEventListener('click', () => {
    tcState.selectedIds = new Set(tcState.originalIds);
    renderTcChecklist();
  });
  tcEls.cancelBtn.addEventListener('click', () => {
    tcState.selectedIds = new Set(tcState.originalIds);
    renderTcChecklist();
  });
  tcEls.applyBtn.addEventListener('click', applyTcChanges);

  /* =========================================================================
   * TAB 3: انتخاب واحد هوشمند (su*) — 100% ADDITIVE-ONLY
   * ========================================================================= */

  const suEls = {
    stateBadge: document.getElementById('suStateBadge'),
    gradeFilter: document.getElementById('suGradeFilter'),
    classSearch: document.getElementById('suClassSearch'),
    masterCheck: document.getElementById('suMasterCheck'),
    selectedClassesBadge: document.getElementById('suSelectedClassesBadge'),
    checklist: document.getElementById('suClassChecklist'),
    delayInput: document.getElementById('suDelayInput'),
    startBtn: document.getElementById('suStartBtn'),
    startBtnText: document.getElementById('suStartBtnText'),
    pauseBtn: document.getElementById('suPauseBtn'),
    stopBtn: document.getElementById('suStopBtn'),
    progressPercent: document.getElementById('suProgressPercent'),
    progressFill: document.getElementById('suProgressFill'),
    statTotal: document.getElementById('suStatTotal'),
    statAdded: document.getElementById('suStatAdded'),
    statSkipped: document.getElementById('suStatSkipped'),
    statError: document.getElementById('suStatError'),
    exportErrorsBtn: document.getElementById('suExportErrorsBtn')
  };

  const suState = {
    selectedClassIds: new Set(),
    isRunning: false,
    isPaused: false,
    isStopped: false,
    pauseResolver: null,
    errorRows: []
  };

  function populateSuGradeFilter() {
    const prev = suEls.gradeFilter.value;
    suEls.gradeFilter.innerHTML = '<option value="">همه پایه‌ها</option>';
    const gradeIds = Array.from(new Set(store.classRooms.map((c) => Number(c.gradeTypeId)).filter(Boolean)));
    for (const gid of gradeIds) {
      const opt = document.createElement('option');
      opt.value = String(gid);
      opt.textContent = panel.gradeTitle(gid);
      suEls.gradeFilter.appendChild(opt);
    }
    if (prev && gradeIds.some((g) => String(g) === prev)) suEls.gradeFilter.value = prev;
  }

  function getSuVisibleClasses() {
    const gid = suEls.gradeFilter.value ? Number(suEls.gradeFilter.value) : null;
    const q = normFa(suEls.classSearch.value);
    return store.classRooms
      .filter((cls) => {
        if (gid && Number(cls.gradeTypeId) !== gid) return false;
        if (q && !normFa(panel.formatClassFullName(cls)).includes(q)) return false;
        return true;
      })
      .sort((a, b) => panel.formatClassFullName(a).localeCompare(panel.formatClassFullName(b), 'fa'));
  }

  function updateSuControls() {
    const visibleIds = getSuVisibleClasses().map((c) => Number(c.id));
    panel.syncMasterCheckbox(suEls.masterCheck, visibleIds, suState.selectedClassIds);
    suEls.selectedClassesBadge.textContent = `${suState.selectedClassIds.size} از ${store.classRooms.length} کلاس`;
    suEls.startBtn.disabled = suState.isRunning || suState.selectedClassIds.size === 0;
    suEls.pauseBtn.disabled = !suState.isRunning;
    suEls.stopBtn.disabled = !suState.isRunning;
    suEls.pauseBtn.textContent = suState.isPaused ? 'ادامه' : 'توقف موقت';
    suEls.exportErrorsBtn.disabled = suState.errorRows.length === 0;
  }

  function renderSuClassChecklist() {
    const visible = getSuVisibleClasses();
    suEls.checklist.innerHTML = '';

    if (!store.loaded) {
      suEls.checklist.innerHTML = '<div class="empty-list">ابتدا روی «همگام‌سازی» بزنید.</div>';
      updateSuControls();
      return;
    }

    if (visible.length === 0) {
      suEls.checklist.innerHTML = '<div class="helper-note" style="text-align:center;padding:12px;">هیچ کلاسی با این فیلتر یافت نشد.</div>';
      updateSuControls();
      return;
    }

    const frag = document.createDocumentFragment();
    for (const cls of visible) {
      const cid = Number(cls.id);
      const stuCount = store.students.filter((s) => matchStudentClass(s, cls)).length;
      const grpCount = getClassCourseGroups(cls).length;

      const row = document.createElement('div');
      row.className = 'check-row';

      const label = document.createElement('label');
      label.className = 'check-row-main';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = suState.selectedClassIds.has(cid);
      cb.disabled = suState.isRunning;
      cb.addEventListener('change', () => {
        if (cb.checked) suState.selectedClassIds.add(cid);
        else suState.selectedClassIds.delete(cid);
        updateSuControls();
      });

      const titleSpan = document.createElement('span');
      titleSpan.className = 'check-title';
      titleSpan.textContent = panel.formatClassFullName(cls);

      label.appendChild(cb);
      label.appendChild(titleSpan);
      row.appendChild(label);

      const badges = document.createElement('div');
      badges.className = 'check-badges';

      const sChip = document.createElement('span');
      sChip.className = 'chip chip-info';
      sChip.textContent = `${stuCount} دانش‌آموز`;
      badges.appendChild(sChip);

      const gChip = document.createElement('span');
      gChip.className = grpCount > 0 ? 'chip chip-matched' : 'chip chip-warn';
      gChip.textContent = grpCount > 0 ? `${grpCount} درس` : 'بدون درس';
      badges.appendChild(gChip);

      row.appendChild(badges);
      frag.appendChild(row);
    }

    suEls.checklist.appendChild(frag);
    updateSuControls();
  }

  async function startSmartUnitSelection() {
    if (suState.isRunning || suState.selectedClassIds.size === 0) return;

    const selectedClasses = store.classRooms.filter((c) => suState.selectedClassIds.has(Number(c.id)));
    const queue = [];
    for (const cls of selectedClasses) {
      const groups = getClassCourseGroups(cls);
      if (groups.length === 0) {
        panel.appendLog('warn', `کلاس «${panel.formatClassFullName(cls)}» هیچ درس تعریف‌شده‌ای ندارد و رد شد.`);
        continue;
      }
      const students = store.students.filter((s) => matchStudentClass(s, cls));
      for (const s of students) {
        queue.push({ student: s, classRoom: cls, courseGroups: groups });
      }
    }

    if (queue.length === 0) {
      panel.appendLog('warn', 'هیچ دانش‌آموز واجد شرایطی در کلاس‌های انتخاب‌شده پیدا نشد.');
      panel.setLogVisible(true);
      return;
    }

    const dryRun = panel.isDryRun();
    if (!dryRun) {
      const ok = window.confirm(
        `شروع انتخاب واحد هوشمند واقعی\n\n• تعداد کلاس‌ها: ${selectedClasses.length}\n• تعداد دانش‌آموزان: ${queue.length}\n\nاین عملیات ۱۰۰٪ افزایشی است و هیچ درس یا نمره‌ای از دانش‌آموزان حذف نمی‌شود.\nادامه می‌دهید؟`
      );
      if (!ok) return;
    }

    const tab = await panel.checkActiveTabConnection();
    if (!tab) return;

    const delayMs = Math.max(300, Math.min(15000, parseInt(suEls.delayInput.value, 10) || 1200));
    suState.isRunning = true;
    suState.isPaused = false;
    suState.isStopped = false;
    suState.errorRows = [];

    let processed = 0;
    let added = 0;
    let skipped = 0;
    let errors = 0;

    suEls.stateBadge.className = 'state-badge state-running';
    suEls.stateBadge.textContent = dryRun ? 'در حال شبیه‌سازی...' : 'در حال اجرا...';
    suEls.statTotal.textContent = String(queue.length);
    suEls.statAdded.textContent = '0';
    suEls.statSkipped.textContent = '0';
    suEls.statError.textContent = '0';
    suEls.progressPercent.textContent = '0%';
    suEls.progressFill.style.width = '0%';
    updateSuControls();
    panel.setLogVisible(true);
    panel.appendLog('info', `${dryRun ? '[آزمایشی] ' : ''}شروع انتخاب واحد هوشمند برای ${queue.length} دانش‌آموز در ${selectedClasses.length} کلاس...`);

    for (let i = 0; i < queue.length; i++) {
      if (suState.isStopped) break;
      while (suState.isPaused && !suState.isStopped) {
        await new Promise((r) => (suState.pauseResolver = r));
      }
      if (suState.isStopped) break;

      const job = queue[i];
      const sName = panel.studentName(job.student);
      const clsName = panel.formatClassFullName(job.classRoom);

      try {
        const res = await panel.sendUnitBridgeCommand(tab.id, 'ADD_COURSES_FOR_STUDENT', {
          student: job.student,
          courseGroups: job.courseGroups,
          classRoom: job.classRoom,
          dryRun
        });
        if (res.skipped) {
          skipped++;
        } else {
          added++;
          panel.appendLog('success', `${sName} (${clsName}): ${res.message}`);
        }
      } catch (err) {
        errors++;
        panel.appendLog('error', `خطا برای ${sName} (${clsName}): ${err.message}`);
        suState.errorRows.push({
          'کد دانش‌آموز': job.student.studentId || '',
          'نام دانش‌آموز': sName,
          'کلاس': clsName,
          'شرح خطا': err.message
        });
      }

      processed++;
      const pct = Math.round((processed / queue.length) * 100);
      suEls.statAdded.textContent = String(added);
      suEls.statSkipped.textContent = String(skipped);
      suEls.statError.textContent = String(errors);
      suEls.progressPercent.textContent = `${pct}%`;
      suEls.progressFill.style.width = `${pct}%`;

      if (i < queue.length - 1 && !suState.isStopped) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }

    suState.isRunning = false;
    suState.isPaused = false;
    suEls.stateBadge.className = suState.isStopped ? 'state-badge state-stopped' : 'state-badge state-done';
    suEls.stateBadge.textContent = suState.isStopped ? 'لغو شد' : 'تکمیل شد';
    panel.appendLog(
      errors > 0 ? 'warn' : 'success',
      `پایان انتخاب واحد هوشمند — تکمیل شد: ${added} | از قبل کامل: ${skipped} | خطا: ${errors}`
    );
    updateSuControls();
  }

  suEls.gradeFilter.addEventListener('change', renderSuClassChecklist);
  suEls.classSearch.addEventListener('input', renderSuClassChecklist);
  suEls.masterCheck.addEventListener('change', () => {
    const visible = getSuVisibleClasses();
    const shouldCheck = suEls.masterCheck.checked;
    for (const cls of visible) {
      const cid = Number(cls.id);
      if (shouldCheck) suState.selectedClassIds.add(cid);
      else suState.selectedClassIds.delete(cid);
    }
    renderSuClassChecklist();
  });
  suEls.startBtn.addEventListener('click', startSmartUnitSelection);
  suEls.pauseBtn.addEventListener('click', () => {
    suState.isPaused = !suState.isPaused;
    if (!suState.isPaused && suState.pauseResolver) {
      suState.pauseResolver();
      suState.pauseResolver = null;
    }
    updateSuControls();
  });
  suEls.stopBtn.addEventListener('click', () => {
    suState.isStopped = true;
    if (suState.pauseResolver) {
      suState.pauseResolver();
      suState.pauseResolver = null;
    }
  });
  suEls.exportErrorsBtn.addEventListener('click', () => {
    if (!suState.errorRows.length) return;
    panel.downloadCSVFile(
      'sidadesk-smart-unit-errors.csv',
      ['کد دانش‌آموز', 'نام دانش‌آموز', 'کلاس', 'شرح خطا'],
      suState.errorRows
    );
  });

  /* =========================================================================
   * TAB 4: حذف و ویرایش یک درس (cc*)
   * ========================================================================= */

  const ccEls = {
    diffBadge: document.getElementById('ccDiffBadge'),
    gradeFilter: document.getElementById('ccGradeFilter'),
    majorFilter: document.getElementById('ccMajorFilter'),
    classSelect: document.getElementById('ccClassSelect'),
    courseSearch: document.getElementById('ccCourseSearch'),
    matchingCourseCount: document.getElementById('ccMatchingCourseCount'),
    courseGroupSelect: document.getElementById('ccCourseGroupSelect'),
    detailsBox: document.getElementById('ccDetailsBox'),
    courseMeta: document.getElementById('ccCourseMeta'),
    scoredWarningBanner: document.getElementById('ccScoredWarningBanner'),
    scopeSelect: document.getElementById('ccScopeSelect'),
    studentSearch: document.getElementById('ccStudentSearch'),
    masterCheck: document.getElementById('ccMasterCheck'),
    enrolledStats: document.getElementById('ccEnrolledStats'),
    resetOriginalBtn: document.getElementById('ccResetOriginalBtn'),
    studentChecklist: document.getElementById('ccStudentChecklist'),
    delayInput: document.getElementById('ccDelayInput'),
    applyBtn: document.getElementById('ccApplyBtn'),
    applyBtnText: document.getElementById('ccApplyBtnText'),
    pauseBtn: document.getElementById('ccPauseBtn'),
    stopBtn: document.getElementById('ccStopBtn'),
    progressFill: document.getElementById('ccProgressFill'),
    forceDeleteGroupBtn: document.getElementById('ccForceDeleteGroupBtn'),
    forceDeleteBtnText: document.getElementById('ccForceDeleteBtnText')
  };

  const ccState = {
    selectedCourseGroup: null,
    selectedClass: null,
    enrolledRows: [],
    originalEnrolledIds: new Set(),
    selectedStudentIds: new Set(),
    scoredStudentIds: new Set(),
    isRunning: false,
    isPaused: false,
    isStopped: false,
    pauseResolver: null
  };

  function populateCcFilters() {
    const prevG = ccEls.gradeFilter.value;
    const prevM = ccEls.majorFilter.value;
    const prevC = ccEls.classSelect.value;

    // Grades
    ccEls.gradeFilter.innerHTML = '<option value="">همه پایه‌ها</option>';
    const gradeIds = Array.from(
      new Set([
        ...store.classRooms.map((c) => Number(c.gradeTypeId)),
        ...store.allCourseGroups.map((g) => Number(g.gradeTypeId))
      ].filter(Boolean))
    );
    for (const gid of gradeIds) {
      const opt = document.createElement('option');
      opt.value = String(gid);
      opt.textContent = panel.gradeTitle(gid);
      ccEls.gradeFilter.appendChild(opt);
    }
    if (prevG && gradeIds.some((g) => String(g) === prevG)) ccEls.gradeFilter.value = prevG;

    // Majors
    ccEls.majorFilter.innerHTML = '<option value="">همه رشته‌ها</option>';
    const majorMap = new Map();
    for (const cls of store.classRooms) {
      if (cls.majorId) majorMap.set(String(cls.majorId), cls.majorTitle || cls.fieldTitle || `رشته ${cls.majorId}`);
    }
    for (const [mid, mTitle] of majorMap.entries()) {
      const opt = document.createElement('option');
      opt.value = mid;
      opt.textContent = mTitle;
      ccEls.majorFilter.appendChild(opt);
    }
    if (prevM && majorMap.has(prevM)) ccEls.majorFilter.value = prevM;

    // Classes
    ccEls.classSelect.innerHTML = '<option value="">همه کلاس‌ها</option>';
    const sortedCls = [...store.classRooms].sort((a, b) =>
      panel.formatClassFullName(a).localeCompare(panel.formatClassFullName(b), 'fa')
    );
    for (const cls of sortedCls) {
      const opt = document.createElement('option');
      opt.value = String(cls.id);
      opt.textContent = panel.formatClassFullName(cls);
      ccEls.classSelect.appendChild(opt);
    }
    if (prevC && sortedCls.some((c) => String(c.id) === prevC)) ccEls.classSelect.value = prevC;

    populateCcCourseGroupDropdown();
  }

  function populateCcCourseGroupDropdown() {
    const prevCgId = ccEls.courseGroupSelect.value;
    const gid = ccEls.gradeFilter.value ? Number(ccEls.gradeFilter.value) : null;
    const mid = ccEls.majorFilter.value ? Number(ccEls.majorFilter.value) : null;
    const cid = ccEls.classSelect.value ? Number(ccEls.classSelect.value) : null;
    const q = normFa(ccEls.courseSearch.value);

    const matching = store.allCourseGroups
      .filter((cg) => {
        const cls = panel.findClassForCourseGroup(cg);
        if (gid && Number(cg.gradeTypeId || (cls && cls.gradeTypeId) || 0) !== gid) return false;
        if (mid && Number(cg.majorId || (cls && cls.majorId) || 0) !== mid) return false;
        if (cid && (!cls || Number(cls.id) !== cid)) return false;
        if (q) {
          const hay = normFa(`${panel.formatCourseWithClass(cg)} ${panel.cgTeacherDisplay(cg)}`);
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => panel.formatCourseWithClass(a).localeCompare(panel.formatCourseWithClass(b), 'fa'));

    ccEls.matchingCourseCount.textContent = String(matching.length);
    ccEls.courseGroupSelect.innerHTML = '<option value="">-- یک درس‌گروه را انتخاب کنید --</option>';
    for (const cg of matching) {
      const opt = document.createElement('option');
      opt.value = String(cg.id);
      const tDisp = panel.cgTeacherDisplay(cg);
      opt.textContent = `${panel.formatCourseWithClass(cg)}${tDisp ? ` [دبیر: ${tDisp}]` : ' [بدون دبیر]'}`;
      ccEls.courseGroupSelect.appendChild(opt);
    }
    ccEls.courseGroupSelect.disabled = matching.length === 0;

    if (prevCgId && matching.some((g) => String(g.id) === prevCgId)) {
      ccEls.courseGroupSelect.value = prevCgId;
    }
  }

  function getCcCandidateStudents() {
    const scope = ccEls.scopeSelect.value || 'class';
    const q = normFa(ccEls.studentSearch.value);
    const cls = ccState.selectedClass;
    const cg = ccState.selectedCourseGroup;

    // Start from school students + ensure any already-enrolled student is always visible
    const byId = new Map();
    for (const s of store.students) {
      byId.set(String(s.studentId), s);
    }
    for (const er of ccState.enrolledRows) {
      const sid = String(er.studentId ?? er.id);
      if (!byId.has(sid)) {
        byId.set(sid, {
          studentId: er.studentId ?? er.id,
          studentFirstName: er.studentFirstName || er.firstName || er.name || '',
          studentLastName: er.studentLastName || er.lastName || er.lName || '',
          gradeTypeId: cg?.gradeTypeId || cls?.gradeTypeId,
          majorId: cg?.majorId || cls?.majorId,
          classRoomId: cls?.id
        });
      }
    }

    return Array.from(byId.values())
      .filter((s) => {
        const sid = String(s.studentId);
        const isEnrolled = ccState.originalEnrolledIds.has(sid);

        if (!isEnrolled) {
          if (scope === 'class' && cls) {
            if (!matchStudentClass(s, cls)) return false;
          } else if (scope === 'gradeMajor' && (cls || cg)) {
            const targetG = Number((cls && cls.gradeTypeId) || (cg && cg.gradeTypeId) || 0);
            const targetM = Number((cls && cls.majorId) || (cg && cg.majorId) || 0);
            if (targetG && Number(s.gradeTypeId) !== targetG) return false;
            if (targetM && Number(s.majorId) !== targetM) return false;
          }
        }

        if (q) {
          const hay = normFa(`${panel.studentName(s)} ${sid}`);
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aEn = ccState.originalEnrolledIds.has(String(a.studentId)) ? 0 : 1;
        const bEn = ccState.originalEnrolledIds.has(String(b.studentId)) ? 0 : 1;
        if (aEn !== bEn) return aEn - bEn;
        return panel.studentName(a).localeCompare(panel.studentName(b), 'fa');
      });
  }

  function updateCcDiffAndControls() {
    let toAdd = 0;
    let toRemove = 0;
    for (const sid of ccState.selectedStudentIds) {
      if (!ccState.originalEnrolledIds.has(sid)) toAdd++;
    }
    for (const sid of ccState.originalEnrolledIds) {
      if (!ccState.selectedStudentIds.has(sid)) toRemove++;
    }

    if (toAdd === 0 && toRemove === 0) {
      ccEls.diffBadge.className = 'state-badge state-idle';
      ccEls.diffBadge.textContent = 'بدون تغییر';
      ccEls.applyBtn.disabled = true;
    } else {
      ccEls.diffBadge.className = 'state-badge state-running';
      const parts = [];
      if (toAdd > 0) parts.push(`+${toAdd} اضافه`);
      if (toRemove > 0) parts.push(`-${toRemove} حذف`);
      ccEls.diffBadge.textContent = parts.join(' | ');
      ccEls.applyBtn.disabled = ccState.isRunning;
    }

    ccEls.pauseBtn.disabled = !ccState.isRunning;
    ccEls.stopBtn.disabled = !ccState.isRunning;
    ccEls.pauseBtn.textContent = ccState.isPaused ? 'ادامه' : 'توقف موقت';
    ccEls.forceDeleteGroupBtn.disabled = ccState.isRunning || !ccState.selectedCourseGroup;

    const visibleIds = getCcCandidateStudents().map((s) => String(s.studentId));
    panel.syncMasterCheckbox(ccEls.masterCheck, visibleIds, ccState.selectedStudentIds);
    ccEls.enrolledStats.textContent = `${ccState.selectedStudentIds.size} تیک (${ccState.originalEnrolledIds.size} فعلی)`;
  }

  function renderCcStudentChecklist() {
    const visible = getCcCandidateStudents();
    ccEls.studentChecklist.innerHTML = '';

    if (visible.length === 0) {
      ccEls.studentChecklist.innerHTML = '<div class="helper-note" style="text-align:center;padding:12px;">هیچ دانش‌آموزی با این فیلتر پیدا نشد.</div>';
      updateCcDiffAndControls();
      return;
    }

    const frag = document.createDocumentFragment();
    for (const s of visible) {
      const sid = String(s.studentId);
      const isOrig = ccState.originalEnrolledIds.has(sid);
      const hasScore = ccState.scoredStudentIds.has(sid);

      const row = document.createElement('div');
      row.className = 'check-row';

      const label = document.createElement('label');
      label.className = 'check-row-main';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = ccState.selectedStudentIds.has(sid);
      cb.disabled = ccState.isRunning;
      cb.addEventListener('change', () => {
        if (cb.checked) ccState.selectedStudentIds.add(sid);
        else ccState.selectedStudentIds.delete(sid);
        updateCcDiffAndControls();
      });

      const titleSpan = document.createElement('span');
      titleSpan.className = 'check-title';
      titleSpan.textContent = `${panel.studentName(s)} (${sid})`;

      label.appendChild(cb);
      label.appendChild(titleSpan);
      row.appendChild(label);

      const badges = document.createElement('div');
      badges.className = 'check-badges';

      const stChip = document.createElement('span');
      stChip.className = isOrig ? 'chip chip-matched' : 'chip';
      stChip.textContent = isOrig ? 'ثبت‌شده' : 'ثبت‌نشده';
      badges.appendChild(stChip);

      if (hasScore) {
        const scChip = document.createElement('span');
        scChip.className = 'chip chip-danger';
        scChip.innerHTML = `${panel.svgIcon('warn')} دارای نمره`;
        badges.appendChild(scChip);
      }

      row.appendChild(badges);
      frag.appendChild(row);
    }

    ccEls.studentChecklist.appendChild(frag);
    updateCcDiffAndControls();
  }

  async function loadSelectedCourseGroupStudents() {
    const cgId = Number(ccEls.courseGroupSelect.value);
    if (!cgId) {
      ccState.selectedCourseGroup = null;
      ccState.selectedClass = null;
      ccEls.detailsBox.classList.add('hidden');
      return;
    }

    const cg = store.allCourseGroups.find((g) => Number(g.id) === cgId);
    if (!cg) return;

    const tab = await panel.checkActiveTabConnection();
    if (!tab) return;

    ccState.selectedCourseGroup = cg;
    ccState.selectedClass = panel.findClassForCourseGroup(cg);
    ccEls.detailsBox.classList.remove('hidden');
    ccEls.scoredWarningBanner.classList.add('hidden');
    ccEls.courseMeta.textContent = `در حال دریافت لیست دانش‌آموزان «${panel.formatCourseWithClass(cg)}»...`;
    ccEls.studentChecklist.innerHTML = '<div class="helper-note" style="text-align:center;padding:14px;">در حال بارگذاری...</div>';

    try {
      const res = await panel.sendUnitBridgeCommand(tab.id, 'GET_COURSE_GROUP_STUDENTS', { courseGroupId: cg.id });
      ccState.enrolledRows = res.enrolled || [];
      ccState.originalEnrolledIds = new Set();
      ccState.selectedStudentIds = new Set();
      ccState.scoredStudentIds = new Set();

      for (const r of ccState.enrolledRows) {
        const sid = String(r.studentId ?? r.id);
        ccState.originalEnrolledIds.add(sid);
        ccState.selectedStudentIds.add(sid);
        if (r.__hasAnyScore) ccState.scoredStudentIds.add(sid);
      }

      const tDisp = panel.cgTeacherDisplay(cg) || 'بدون دبیر';
      ccEls.courseMeta.textContent =
        `${panel.formatCourseWithClass(cg)} — دبیر: ${tDisp} | ثبت‌شده: ${ccState.originalEnrolledIds.size} نفر | دارای نمره: ${ccState.scoredStudentIds.size} نفر`;

      if (ccState.scoredStudentIds.size > 0) {
        ccEls.scoredWarningBanner.textContent =
          `هشدار مهم: برای ${ccState.scoredStudentIds.size} دانش‌آموز در این درس نمره ثبت شده است! حذف این درس برای آن‌ها باعث پاک شدن نمرات ثبت‌شده خواهد شد.`;
        ccEls.scoredWarningBanner.classList.remove('hidden');
      } else {
        ccEls.scoredWarningBanner.classList.add('hidden');
      }

      renderCcStudentChecklist();
    } catch (err) {
      ccEls.courseMeta.textContent = `خطا در دریافت دانش‌آموزان درس: ${err.message}`;
      panel.appendLog('error', `خطا در دریافت دانش‌آموزان درس‌گروه: ${err.message}`);
    }
  }

  async function applyCcEnrollmentDiff() {
    if (ccState.isRunning || !ccState.selectedCourseGroup) return;

    const toAddIds = [...ccState.selectedStudentIds].filter((sid) => !ccState.originalEnrolledIds.has(sid));
    const toRemoveIds = [...ccState.originalEnrolledIds].filter((sid) => !ccState.selectedStudentIds.has(sid));
    if (toAddIds.length === 0 && toRemoveIds.length === 0) return;

    const dryRun = panel.isDryRun();
    const removingScoredCount = toRemoveIds.filter((sid) => ccState.scoredStudentIds.has(sid)).length;

    if (!dryRun) {
      if (removingScoredCount > 0) {
        const ok = window.confirm(
          `هشدار جدی حذف نمره!\n\n${removingScoredCount} نفر از دانش‌آموزانی که تیک‌شان را برداشته‌اید در این درس نمره ثبت‌شده دارند.\nحذف درس باعث پاک شدن نمره آن‌ها می‌شود.\n\nآیا مطمئن هستید؟`
        );
        if (!ok) return;
      } else {
        const ok = window.confirm(
          `اعمال تغییرات واقعی روی «${panel.formatCourseWithClass(ccState.selectedCourseGroup)}»:\n• اضافه به دانش‌آموزان: ${toAddIds.length} نفر\n• حذف از دانش‌آموزان: ${toRemoveIds.length} نفر\n\nادامه می‌دهید؟`
        );
        if (!ok) return;
      }
    }

    const tab = await panel.checkActiveTabConnection();
    if (!tab) return;

    const allCandidates = getCcCandidateStudents();
    const studentById = new Map(allCandidates.map((s) => [String(s.studentId), s]));
    for (const s of store.students) studentById.set(String(s.studentId), s);

    const tasks = [
      ...toAddIds.map((sid) => ({ type: 'add', sid })),
      ...toRemoveIds.map((sid) => ({ type: 'remove', sid }))
    ];
    const delayMs = Math.max(300, Math.min(15000, parseInt(ccEls.delayInput.value, 10) || 1200));

    ccState.isRunning = true;
    ccState.isPaused = false;
    ccState.isStopped = false;
    ccEls.progressFill.style.width = '0%';
    updateCcDiffAndControls();
    panel.setLogVisible(true);
    panel.appendLog('info', `${dryRun ? '[آزمایشی] ' : ''}شروع اعمال ${tasks.length} تغییر روی «${panel.formatCourseWithClass(ccState.selectedCourseGroup)}»...`);

    let okCount = 0;
    let errCount = 0;

    for (let i = 0; i < tasks.length; i++) {
      if (ccState.isStopped) break;
      while (ccState.isPaused && !ccState.isStopped) {
        await new Promise((r) => (ccState.pauseResolver = r));
      }
      if (ccState.isStopped) break;

      const t = tasks[i];
      const student = studentById.get(t.sid) || {
        studentId: Number(t.sid) || t.sid,
        gradeTypeId: ccState.selectedCourseGroup.gradeTypeId,
        majorId: ccState.selectedCourseGroup.majorId
      };
      const sName = panel.studentName(student);

      try {
        if (t.type === 'add') {
          const r = await panel.sendUnitBridgeCommand(tab.id, 'ADD_COURSES_FOR_STUDENT', {
            student,
            courseGroups: [ccState.selectedCourseGroup],
            classRoom: ccState.selectedClass,
            dryRun
          });
          okCount++;
          panel.appendLog('success', `افزودن به ${sName}: ${r.message}`);
        } else {
          const r = await panel.sendUnitBridgeCommand(tab.id, 'DELETE_COURSES_FOR_STUDENT', {
            student,
            targetCourseIds: [ccState.selectedCourseGroup.courseId, ccState.selectedCourseGroup.id],
            dryRun
          });
          okCount++;
          panel.appendLog('success', `حذف از ${sName}: ${r.message}`);
        }
      } catch (err) {
        errCount++;
        panel.appendLog('error', `خطا برای ${sName}: ${err.message}`);
      }

      ccEls.progressFill.style.width = `${Math.round(((i + 1) / tasks.length) * 100)}%`;
      if (i < tasks.length - 1 && !ccState.isStopped) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }

    ccState.isRunning = false;
    ccState.isPaused = false;
    panel.appendLog(errCount > 0 ? 'warn' : 'success', `پایان ویرایش انتخاب واحد درس (موفق: ${okCount}، خطا: ${errCount}).`);

    if (!dryRun && okCount > 0) {
      await loadSelectedCourseGroupStudents();
    } else {
      updateCcDiffAndControls();
    }
  }

  async function forceDeleteCourseGroup() {
    if (ccState.isRunning || !ccState.selectedCourseGroup) return;
    const cg = ccState.selectedCourseGroup;
    const dryRun = panel.isDryRun();
    const enrolledIds = [...ccState.originalEnrolledIds];
    const scoredCount = ccState.scoredStudentIds.size;

    if (!dryRun) {
      if (scoredCount > 0) {
        const typed = window.prompt(
          `هشدار بسیار جدی!\n\nبرای ${scoredCount} نفر از ${enrolledIds.length} دانش‌آموز درس «${panel.formatCourseWithClass(cg)}» نمره ثبت شده است!\nحذف کامل این درس، انتخاب واحد و نمرات آن را از همه دانش‌آموزان پاک می‌کند و قابل بازگشت نیست.\n\nاگر کاملاً مطمئن هستید، کلمه «حذف» را تایپ و تأیید کنید:`
        );
        if (String(typed || '').trim() !== 'حذف') {
          panel.appendLog('info', 'حذف کامل درس‌گروه توسط کاربر لغو شد.');
          return;
        }
      } else {
        const ok = window.confirm(
          `حذف کامل درس‌گروه «${panel.formatCourseWithClass(cg)}»\n\n• ابتدا این درس از ${enrolledIds.length} دانش‌آموز ثبت‌شده حذف می‌شود\n• سپس خود درس‌گروه از لیست کلاس پاک می‌شود\n\nآیا مطمئن هستید؟`
        );
        if (!ok) return;
      }
    }

    const tab = await panel.checkActiveTabConnection();
    if (!tab) return;

    const studentById = new Map(store.students.map((s) => [String(s.studentId), s]));
    const delayMs = Math.max(300, Math.min(15000, parseInt(ccEls.delayInput.value, 10) || 1200));

    ccState.isRunning = true;
    ccState.isPaused = false;
    ccState.isStopped = false;
    ccEls.progressFill.style.width = '0%';
    updateCcDiffAndControls();
    panel.setLogVisible(true);
    panel.appendLog(
      'info',
      `${dryRun ? '[آزمایشی] ' : ''}شروع حذف کامل «${panel.formatCourseWithClass(cg)}» (${enrolledIds.length} دانش‌آموز + حذف درس‌گروه)...`
    );

    let finalBlocked = 0;
    let errCount = 0;
    const totalSteps = enrolledIds.length + 1;

    for (let i = 0; i < enrolledIds.length; i++) {
      if (ccState.isStopped) break;
      while (ccState.isPaused && !ccState.isStopped) {
        await new Promise((r) => (ccState.pauseResolver = r));
      }
      if (ccState.isStopped) break;

      const sid = enrolledIds[i];
      const student = studentById.get(sid) || {
        studentId: Number(sid) || sid,
        gradeTypeId: cg.gradeTypeId,
        majorId: cg.majorId
      };

      try {
        const r = await panel.sendUnitBridgeCommand(tab.id, 'DELETE_COURSES_FOR_STUDENT', {
          student,
          targetCourseIds: [cg.courseId, cg.id],
          dryRun
        });
        if (r.finalSkipped && r.finalSkipped.length > 0) {
          finalBlocked++;
          panel.appendLog('warn', `${panel.studentName(student)}: ${r.message}`);
        } else {
          panel.appendLog('success', `حذف از ${panel.studentName(student)}: ${r.message}`);
        }
      } catch (err) {
        errCount++;
        panel.appendLog('error', `خطا برای ${panel.studentName(student)}: ${err.message}`);
      }

      ccEls.progressFill.style.width = `${Math.round(((i + 1) / totalSteps) * 100)}%`;
      if (i < enrolledIds.length - 1 && !ccState.isStopped) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }

    if (!ccState.isStopped) {
      if (!dryRun && (finalBlocked > 0 || errCount > 0)) {
        panel.appendLog(
          'warn',
          `به دلیل وجود ${finalBlocked} مورد درس نهایی و ${errCount} خطا، حذف خود درس‌گروه متوقف شد تا خطای سرور رخ ندهد.`
        );
      } else {
        try {
          const delRes = await panel.sendUnitBridgeCommand(tab.id, 'DELETE_COURSE_GROUP', {
            courseGroupId: cg.id,
            dryRun
          });
          panel.appendLog('success', delRes.message);
          ccEls.progressFill.style.width = '100%';
        } catch (err) {
          panel.appendLog('error', `خطا در حذف نهایی درس‌گروه: ${err.message}`);
        }
      }
    }

    ccState.isRunning = false;
    ccState.isPaused = false;

    if (!dryRun && !ccState.isStopped && finalBlocked === 0 && errCount === 0) {
      ccState.selectedCourseGroup = null;
      ccEls.detailsBox.classList.add('hidden');
      await panel.loadAllSchoolData();
    } else {
      updateCcDiffAndControls();
    }
  }

  // Expose deep-link helper from Tab 1 locked course -> Tab 4
  window.SidaDeskJumpToCourseGroup = async function (courseGroupId) {
    panel.switchMainTab('manageCourse');
    ccEls.gradeFilter.value = '';
    ccEls.majorFilter.value = '';
    ccEls.classSelect.value = '';
    ccEls.courseSearch.value = '';
    populateCcCourseGroupDropdown();
    ccEls.courseGroupSelect.value = String(courseGroupId);
    await loadSelectedCourseGroupStudents();
  };

  ccEls.gradeFilter.addEventListener('change', populateCcCourseGroupDropdown);
  ccEls.majorFilter.addEventListener('change', populateCcCourseGroupDropdown);
  ccEls.classSelect.addEventListener('change', populateCcCourseGroupDropdown);
  ccEls.courseSearch.addEventListener('input', populateCcCourseGroupDropdown);
  ccEls.courseGroupSelect.addEventListener('change', loadSelectedCourseGroupStudents);
  ccEls.scopeSelect.addEventListener('change', renderCcStudentChecklist);
  ccEls.studentSearch.addEventListener('input', renderCcStudentChecklist);
  ccEls.masterCheck.addEventListener('change', () => {
    const visible = getCcCandidateStudents();
    const shouldCheck = ccEls.masterCheck.checked;
    for (const s of visible) {
      const sid = String(s.studentId);
      if (shouldCheck) ccState.selectedStudentIds.add(sid);
      else ccState.selectedStudentIds.delete(sid);
    }
    renderCcStudentChecklist();
  });
  ccEls.resetOriginalBtn.addEventListener('click', () => {
    ccState.selectedStudentIds = new Set(ccState.originalEnrolledIds);
    renderCcStudentChecklist();
  });
  ccEls.applyBtn.addEventListener('click', applyCcEnrollmentDiff);
  ccEls.pauseBtn.addEventListener('click', () => {
    ccState.isPaused = !ccState.isPaused;
    if (!ccState.isPaused && ccState.pauseResolver) {
      ccState.pauseResolver();
      ccState.pauseResolver = null;
    }
    updateCcDiffAndControls();
  });
  ccEls.stopBtn.addEventListener('click', () => {
    ccState.isStopped = true;
    if (ccState.pauseResolver) {
      ccState.pauseResolver();
      ccState.pauseResolver = null;
    }
  });
  ccEls.forceDeleteGroupBtn.addEventListener('click', forceDeleteCourseGroup);

  /* =========================================================================
   * SYNC GLOBAL DRY-RUN SWITCH & SCHOOL STORE ACROSS ALL 4 MANAGER TABS
   * ========================================================================= */

  function syncManagerDryRunButtons(dryRun) {
    const toggleBtn = (btn, textEl, dryLabel, liveLabel) => {
      if (btn) {
        btn.classList.toggle('btn-amber', dryRun);
        btn.classList.toggle('btn-primary', !dryRun);
      }
      if (textEl) textEl.textContent = dryRun ? dryLabel : liveLabel;
    };

    toggleBtn(csEls.applyBtn, csEls.applyBtnText, 'شبیه‌سازی تغییرات دروس', 'ثبت در سیدا');
    toggleBtn(tcEls.applyBtn, tcEls.applyBtnText, 'شبیه‌سازی تغییرات دبیر', 'ثبت در سیدا');
    toggleBtn(suEls.startBtn, suEls.startBtnText, 'شبیه‌سازی تکمیل هوشمند', 'اجرای تکمیل هوشمند');
    toggleBtn(ccEls.applyBtn, ccEls.applyBtnText, 'شبیه‌سازی تغییرات درس', 'ثبت در سیدا');

    if (ccEls.forceDeleteBtnText) {
      ccEls.forceDeleteBtnText.textContent = dryRun
        ? 'شبیه‌سازی حذف کامل درس‌گروه'
        : 'حذف کامل از دانش‌آموزان و کلاس';
    }
  }

  panel.onDryRunChanged(syncManagerDryRunButtons);

  panel.onSchoolDataLoaded(() => {
    populateCsClassDropdown();
    populateTcDropdowns();
    populateSuGradeFilter();
    renderSuClassChecklist();
    populateCcFilters();
  });
})();
