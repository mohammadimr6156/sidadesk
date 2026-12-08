/**
 * SidaDesk — Read-Only Smart Grade Auditor & School Health Controller (v1.3)
 * Powers:
 *  - Tab 5 (sc*): 📊 کنترل نمرات (simultaneous Period × Error checkboxes, automatic normal / noContinuous / poodemani separation, teacher-first report + CSV)
 *  - Tab 6 (hl*): 🩺 وضعیت مدرسه (unassigned courses + full class-by-class student enrollment completeness check + CSV)
 */
(function () {
  'use strict';

  const panel = window.SidaDeskPanel;
  const store = window.SidaDeskState;
  if (!panel || !store) return;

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

  /* =========================================================================
   * TAB 5: 📊 کنترل نمرات (sc*) — READ-ONLY SMART GRADE AUDITOR
   * ========================================================================= */

  const scEls = {
    stateBadge: document.getElementById('scStateBadge'),
    periodM1: document.getElementById('scPeriodM1'),
    periodT1: document.getElementById('scPeriodT1'),
    periodM2: document.getElementById('scPeriodM2'),
    periodT2: document.getElementById('scPeriodT2'),
    periodPoodeman: document.getElementById('scPeriodPoodeman'),
    errMissing: document.getElementById('scErrMissing'),
    errZero: document.getElementById('scErrZero'),
    errDecimal: document.getElementById('scErrDecimal'),
    decimalModeSelect: document.getElementById('scDecimalModeSelect'),
    classFilterSelect: document.getElementById('scClassFilterSelect'),
    noContinuousKeywordsInput: document.getElementById('scNoContinuousKeywordsInput'),
    startBtn: document.getElementById('scStartBtn'),
    stopBtn: document.getElementById('scStopBtn'),
    progressFill: document.getElementById('scProgressFill'),
    statChecked: document.getElementById('scStatChecked'),
    statMissing: document.getElementById('scStatMissing'),
    statZero: document.getElementById('scStatZero'),
    statDecimal: document.getElementById('scStatDecimal'),
    exportCsvBtn: document.getElementById('scExportCsvBtn'),
    resultCountBadge: document.getElementById('scResultCountBadge'),
    resultsContainer: document.getElementById('scResultsContainer')
  };

  const scState = {
    isRunning: false,
    isStopped: false,
    csvRows: []
  };

  const PERIOD_LABELS = {
    mostamar1: 'مستمر اول',
    term1: 'ترم اول',
    mostamar2: 'مستمر دوم',
    term2: 'ترم دوم',
    poodeman1: 'پودمان ۱',
    poodeman2: 'پودمان ۲',
    poodeman3: 'پودمان ۳',
    poodeman4: 'پودمان ۴',
    poodeman5: 'پودمان ۵'
  };

  const KIND_LABELS = {
    normal: 'عادی',
    noContinuous: 'بدون مستمر',
    poodemani: 'پودمانی'
  };

  function populateScClassFilter() {
    const prev = scEls.classFilterSelect.value;
    scEls.classFilterSelect.innerHTML = '<option value="">کل مدرسه (همه کلاس‌ها)</option>';
    const sorted = [...store.classRooms].sort((a, b) =>
      panel.formatClassFullName(a).localeCompare(panel.formatClassFullName(b), 'fa')
    );
    for (const cls of sorted) {
      const opt = document.createElement('option');
      opt.value = String(cls.id);
      opt.textContent = panel.formatClassFullName(cls);
      scEls.classFilterSelect.appendChild(opt);
    }
    if (prev && sorted.some((c) => String(c.id) === prev)) scEls.classFilterSelect.value = prev;
    scEls.startBtn.disabled = !store.loaded || store.allCourseGroups.length === 0 || scState.isRunning;
  }

  function isDecimalError(num, mode) {
    if (!Number.isFinite(num)) return false;
    if (mode === 'nonQuarter') {
      return Math.abs(num * 4 - Math.round(num * 4)) > 1e-6;
    }
    return Math.abs(num - Math.round(num)) > 1e-6;
  }

  function renderScoreFindings(groupedCards) {
    scEls.resultsContainer.innerHTML = '';

    if (groupedCards.length === 0) {
      const okBox = document.createElement('div');
      okBox.className = 'result-card result-card-ok';
      okBox.textContent = '✅ عالی! هیچ خطایی در نمرات مطابق فیلترهای انتخاب‌شده پیدا نشد.';
      scEls.resultsContainer.appendChild(okBox);
      scEls.resultCountBadge.textContent = '0 مورد';
      return;
    }

    // Sort teacher-first alphabetically in Persian
    groupedCards.sort((a, b) => {
      const tCmp = a.teacherName.localeCompare(b.teacherName, 'fa');
      if (tCmp !== 0) return tCmp;
      return a.courseWithClass.localeCompare(b.courseWithClass, 'fa');
    });

    const frag = document.createDocumentFragment();
    for (const card of groupedCards) {
      const box = document.createElement('div');
      box.className = `result-card ${card.hasMissing || card.hasZero ? 'result-card-err' : 'result-card-warn'}`;

      const header = document.createElement('div');
      header.className = 'result-card-head';
      header.innerHTML = `<strong>👨‍🏫 ${escapeHtml(card.teacherName)}</strong> — ${escapeHtml(card.courseWithClass)} <span class="chip">${escapeHtml(KIND_LABELS[card.courseKind] || 'عادی')}</span>`;
      box.appendChild(header);

      const list = document.createElement('ul');
      list.className = 'result-card-list';
      for (const item of card.issues) {
        const li = document.createElement('li');
        li.textContent = item;
        list.appendChild(li);
      }
      box.appendChild(list);
      frag.appendChild(box);
    }

    scEls.resultsContainer.appendChild(frag);
    scEls.resultCountBadge.textContent = `${groupedCards.length} درس دارای مورد`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function runSmartScoreAudit() {
    if (scState.isRunning || !store.loaded) return;

    const wantM1 = Boolean(scEls.periodM1.checked);
    const wantT1 = Boolean(scEls.periodT1.checked);
    const wantM2 = Boolean(scEls.periodM2.checked);
    const wantT2 = Boolean(scEls.periodT2.checked);
    const wantPoodeman = Boolean(scEls.periodPoodeman.checked);

    const checkMissing = Boolean(scEls.errMissing.checked);
    const checkZero = Boolean(scEls.errZero.checked);
    const checkDecimal = Boolean(scEls.errDecimal.checked);

    if (!wantM1 && !wantT1 && !wantM2 && !wantT2 && !wantPoodeman) {
      panel.appendLog('warn', 'لطفاً حداقل یک دوره (مستمر، ترم یا پودمان) را انتخاب کنید.');
      panel.setLogVisible(true);
      return;
    }
    if (!checkMissing && !checkZero && !checkDecimal) {
      panel.appendLog('warn', 'لطفاً حداقل یک نوع خطا (عدم ثبت، صفر یا اعشاری) را انتخاب کنید.');
      panel.setLogVisible(true);
      return;
    }

    const tab = await panel.checkActiveTabConnection();
    if (!tab) return;

    const selectedClassId = scEls.classFilterSelect.value ? Number(scEls.classFilterSelect.value) : null;
    const targetGroups = selectedClassId
      ? store.allCourseGroups.filter((cg) => {
          const cls = panel.findClassForCourseGroup(cg);
          return cls && Number(cls.id) === selectedClassId;
        })
      : [...store.allCourseGroups];

    if (targetGroups.length === 0) {
      panel.appendLog('warn', 'هیچ درس‌گروهی در این محدوده یافت نشد.');
      return;
    }

    const customNoContinuousKeywords = String(scEls.noContinuousKeywordsInput.value || '')
      .split(/[,،;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const decimalMode = scEls.decimalModeSelect.value || 'any';

    scState.isRunning = true;
    scState.isStopped = false;
    scState.csvRows = [];

    scEls.startBtn.disabled = true;
    scEls.stopBtn.disabled = false;
    scEls.exportCsvBtn.disabled = true;
    scEls.stateBadge.className = 'state-badge state-running';
    scEls.stateBadge.textContent = 'در حال بررسی...';
    scEls.progressFill.style.width = '0%';
    scEls.statChecked.textContent = '0';
    scEls.statMissing.textContent = '0';
    scEls.statZero.textContent = '0';
    scEls.statDecimal.textContent = '0';
    scEls.resultsContainer.innerHTML = '<div class="helper-note" style="text-align:center;padding:14px;">در حال بررسی نمرات درس‌گروه‌ها...</div>';

    let checkedCount = 0;
    let totalMissing = 0;
    let totalZero = 0;
    let totalDecimal = 0;
    const groupedCards = [];

    panel.appendLog('info', `شروع بررسی فقط‌خواندنی نمرات برای ${targetGroups.length} درس‌گروه...`);

    const BATCH = 4;
    for (let i = 0; i < targetGroups.length; i += BATCH) {
      if (scState.isStopped) break;
      const chunk = targetGroups.slice(i, i + BATCH);

      await Promise.all(
        chunk.map(async (cg) => {
          if (scState.isStopped) return;
          try {
            const res = await panel.sendUnitBridgeCommand(tab.id, 'GET_COURSE_GROUP_SCORES', {
              courseGroup: cg,
              customNoContinuousKeywords
            });

            const rows = res.rows || [];
            const kind = res.courseKind || 'normal';
            if (rows.length === 0) return;

            // Determine applicable slots strictly based on course kind!
            let slots = [];
            if (kind === 'poodemani') {
              if (wantPoodeman) {
                slots = ['poodeman1', 'poodeman2', 'poodeman3', 'poodeman4', 'poodeman5'];
              }
            } else if (kind === 'noContinuous') {
              // Skip mostamar1 & mostamar2 automatically for P.E. / discipline / no-continuous courses!
              if (wantT1) slots.push('term1');
              if (wantT2) slots.push('term2');
            } else {
              if (wantM1) slots.push('mostamar1');
              if (wantT1) slots.push('term1');
              if (wantM2) slots.push('mostamar2');
              if (wantT2) slots.push('term2');
            }

            if (slots.length === 0) return;

            const tName = panel.cgTeacherDisplay(cg) || 'بدون دبیر';
            const cls = panel.findClassForCourseGroup(cg);
            const clsName = cls ? panel.formatClassFullName(cls) : (cg.compelexTitle || cg.groupCode || '-');
            const courseName = panel.formatCourseFullName(cg);
            const courseWithClass = panel.formatCourseWithClass(cg);

            const issues = [];
            let cardMissing = false;
            let cardZero = false;

            for (const slot of slots) {
              const pLabel = PERIOD_LABELS[slot] || slot;
              const missingStudents = [];
              const zeroStudents = [];
              const decimalStudents = [];

              for (const row of rows) {
                const rawVal = row.scores ? row.scores[slot] : undefined;
                const sName = row.studentName || String(row.studentId);

                if (rawVal === null || rawVal === undefined || String(rawVal).trim() === '') {
                  if (checkMissing) missingStudents.push(sName);
                  continue;
                }

                const num = Number(rawVal);
                if (!Number.isFinite(num)) continue;

                if (checkZero && num === 0) {
                  zeroStudents.push(sName);
                }
                if (checkDecimal && isDecimalError(num, decimalMode)) {
                  decimalStudents.push(`${sName} (${rawVal})`);
                }
              }

              if (missingStudents.length > 0) {
                totalMissing += missingStudents.length;
                cardMissing = true;
                const summary =
                  missingStudents.length === rows.length
                    ? `${pLabel}: نمره برای کل کلاس ثبت نشده (${missingStudents.length} نفر)`
                    : `${pLabel}: عدم ثبت نمره برای ${missingStudents.length} از ${rows.length} نفر (${missingStudents.slice(0, 4).join('، ')}${missingStudents.length > 4 ? ' و...' : ''})`;
                issues.push(summary);
                scState.csvRows.push({
                  'نام دبیر': tName,
                  'نام درس': courseName,
                  'کلاس': clsName,
                  'نوع درس': KIND_LABELS[kind] || 'عادی',
                  'دوره': pLabel,
                  'نوع خطا': 'عدم ثبت نمره',
                  'تعداد': missingStudents.length,
                  'جزئیات دانش‌آموزان': missingStudents.length === rows.length ? 'کل کلاس' : missingStudents.join(' | ')
                });
              }

              if (zeroStudents.length > 0) {
                totalZero += zeroStudents.length;
                cardZero = true;
                issues.push(
                  `${pLabel}: نمره صفر (0) برای ${zeroStudents.length} نفر (${zeroStudents.slice(0, 5).join('، ')}${zeroStudents.length > 5 ? ' و...' : ''})`
                );
                scState.csvRows.push({
                  'نام دبیر': tName,
                  'نام درس': courseName,
                  'کلاس': clsName,
                  'نوع درس': KIND_LABELS[kind] || 'عادی',
                  'دوره': pLabel,
                  'نوع خطا': 'نمره صفر (0)',
                  'تعداد': zeroStudents.length,
                  'جزئیات دانش‌آموزان': zeroStudents.join(' | ')
                });
              }

              if (decimalStudents.length > 0) {
                totalDecimal += decimalStudents.length;
                issues.push(
                  `${pLabel}: نمره اعشاری برای ${decimalStudents.length} نفر (${decimalStudents.slice(0, 5).join('، ')}${decimalStudents.length > 5 ? ' و...' : ''})`
                );
                scState.csvRows.push({
                  'نام دبیر': tName,
                  'نام درس': courseName,
                  'کلاس': clsName,
                  'نوع درس': KIND_LABELS[kind] || 'عادی',
                  'دوره': pLabel,
                  'نوع خطا': 'نمره اعشاری',
                  'تعداد': decimalStudents.length,
                  'جزئیات دانش‌آموزان': decimalStudents.join(' | ')
                });
              }
            }

            if (issues.length > 0) {
              groupedCards.push({
                teacherName: tName,
                courseWithClass,
                courseKind: kind,
                hasMissing: cardMissing,
                hasZero: cardZero,
                issues
              });
            }
          } catch (err) {
            panel.appendLog('warn', `خطا در بررسی نمرات «${panel.formatCourseWithClass(cg)}»: ${err.message}`);
          } finally {
            checkedCount++;
          }
        })
      );

      scEls.statChecked.textContent = String(checkedCount);
      scEls.statMissing.textContent = String(totalMissing);
      scEls.statZero.textContent = String(totalZero);
      scEls.statDecimal.textContent = String(totalDecimal);
      scEls.progressFill.style.width = `${Math.round((checkedCount / targetGroups.length) * 100)}%`;
    }

    scState.isRunning = false;
    scEls.startBtn.disabled = false;
    scEls.stopBtn.disabled = true;
    scEls.exportCsvBtn.disabled = scState.csvRows.length === 0;
    scEls.stateBadge.className = scState.isStopped ? 'state-badge state-stopped' : 'state-badge state-done';
    scEls.stateBadge.textContent = scState.isStopped ? 'متوقف شد' : 'بررسی تکمیل شد';

    renderScoreFindings(groupedCards);
    panel.appendLog(
      'success',
      `پایان بررسی نمرات: ${checkedCount} درس بررسی شد | ${groupedCards.length} درس دارای مورد (عدم ثبت: ${totalMissing}، صفر: ${totalZero}، اعشاری: ${totalDecimal}).`
    );
  }

  scEls.startBtn.addEventListener('click', runSmartScoreAudit);
  scEls.stopBtn.addEventListener('click', () => {
    scState.isStopped = true;
  });
  scEls.exportCsvBtn.addEventListener('click', () => {
    if (!scState.csvRows.length) return;
    const sorted = [...scState.csvRows].sort((a, b) =>
      String(a['نام دبیر']).localeCompare(String(b['نام دبیر']), 'fa')
    );
    panel.downloadCSVFile(
      'sidadesk-score-audit.csv',
      ['نام دبیر', 'نام درس', 'کلاس', 'نوع درس', 'دوره', 'نوع خطا', 'تعداد', 'جزئیات دانش‌آموزان'],
      sorted
    );
  });

  /* =========================================================================
   * TAB 6: 🩺 وضعیت مدرسه (hl*) — READ-ONLY SCHOOL HEALTH CHECK
   * ========================================================================= */

  const hlEls = {
    stateBadge: document.getElementById('hlStateBadge'),
    statStudents: document.getElementById('hlStatStudents'),
    statClasses: document.getElementById('hlStatClasses'),
    statGroups: document.getElementById('hlStatGroups'),
    statNoTeacher: document.getElementById('hlStatNoTeacher'),
    runFullAuditBtn: document.getElementById('hlRunFullAuditBtn'),
    stopAuditBtn: document.getElementById('hlStopAuditBtn'),
    progressFill: document.getElementById('hlProgressFill'),
    exportMismatchBtn: document.getElementById('hlExportMismatchBtn'),
    exportNoTeacherBtn: document.getElementById('hlExportNoTeacherBtn'),
    mismatchCountBadge: document.getElementById('hlMismatchCountBadge'),
    enrollmentResults: document.getElementById('hlEnrollmentResults'),
    noTeacherList: document.getElementById('hlNoTeacherList')
  };

  const hlState = {
    isRunning: false,
    isStopped: false,
    noTeacherGroups: [],
    mismatchRows: []
  };

  function renderHealthOverview() {
    hlEls.statStudents.textContent = String(store.students.length);
    hlEls.statClasses.textContent = String(store.classRooms.length);
    hlEls.statGroups.textContent = String(store.allCourseGroups.length);

    hlState.noTeacherGroups = store.allCourseGroups
      .filter((cg) => !panel.cgHasTeacher(cg))
      .sort((a, b) => panel.formatCourseWithClass(a).localeCompare(panel.formatCourseWithClass(b), 'fa'));

    hlEls.statNoTeacher.textContent = String(hlState.noTeacherGroups.length);
    hlEls.runFullAuditBtn.disabled = !store.loaded || store.classRooms.length === 0 || hlState.isRunning;
    hlEls.exportNoTeacherBtn.disabled = hlState.noTeacherGroups.length === 0;

    hlEls.noTeacherList.innerHTML = '';
    if (!store.loaded) {
      hlEls.noTeacherList.innerHTML = '<div class="helper-note" style="text-align:center;padding:12px;">ابتدا اطلاعات مدرسه را بارگذاری کنید.</div>';
      return;
    }

    if (hlState.noTeacherGroups.length === 0) {
      const okBox = document.createElement('div');
      okBox.className = 'result-card result-card-ok';
      okBox.textContent = '✅ عالی! تمام دروس تعریف‌شده مدرسه دارای دبیر هستند.';
      hlEls.noTeacherList.appendChild(okBox);
      return;
    }

    const frag = document.createDocumentFragment();
    for (const cg of hlState.noTeacherGroups) {
      const row = document.createElement('div');
      row.className = 'check-row';
      row.innerHTML = `<span class="check-title">⚠️ ${escapeHtml(panel.formatCourseWithClass(cg))}</span><span class="chip chip-danger">بدون دبیر</span>`;
      frag.appendChild(row);
    }
    hlEls.noTeacherList.appendChild(frag);
  }

  async function runFullEnrollmentCompletenessAudit() {
    if (hlState.isRunning || !store.loaded) return;
    const tab = await panel.checkActiveTabConnection();
    if (!tab) return;

    hlState.isRunning = true;
    hlState.isStopped = false;
    hlState.mismatchRows = [];

    hlEls.runFullAuditBtn.disabled = true;
    hlEls.stopAuditBtn.disabled = false;
    hlEls.exportMismatchBtn.disabled = true;
    hlEls.stateBadge.className = 'state-badge state-running';
    hlEls.stateBadge.textContent = 'در حال بررسی کل مدرسه...';
    hlEls.progressFill.style.width = '0%';
    hlEls.enrollmentResults.innerHTML = '<div class="helper-note" style="text-align:center;padding:14px;">در حال بررسی تطابق انتخاب واحد کلاس به کلاس...</div>';

    const sortedClasses = [...store.classRooms].sort((a, b) =>
      panel.formatClassFullName(a).localeCompare(panel.formatClassFullName(b), 'fa')
    );

    let totalCourseGroupsToFetch = 0;
    const classPlans = sortedClasses.map((cls) => {
      const students = store.students.filter((s) => matchStudentClass(s, cls));
      const groups = getClassCourseGroups(cls);
      if (students.length > 0 && groups.length > 0) totalCourseGroupsToFetch += groups.length;
      return { cls, students, groups };
    });

    let fetched = 0;
    let totalMissingEntries = 0;
    const classCards = [];

    panel.appendLog('info', `شروع چکاپ کامل انتخاب واحد برای ${sortedClasses.length} کلاس (${totalCourseGroupsToFetch} درس‌گروه)...`);

    for (const plan of classPlans) {
      if (hlState.isStopped) break;
      const clsName = panel.formatClassFullName(plan.cls);

      if (plan.groups.length === 0) {
        classCards.push({
          type: 'warn',
          clsName,
          summary: `⚠️ ${clsName}: هیچ درسی برای این کلاس تعریف نشده است (${plan.students.length} دانش‌آموز).`,
          missingList: []
        });
        continue;
      }

      if (plan.students.length === 0) {
        classCards.push({
          type: 'ok',
          clsName,
          summary: `ℹ️ ${clsName}: دانش‌آموزی ثبت نشده (${plan.groups.length} درس تعریف‌شده).`,
          missingList: []
        });
        continue;
      }

      // Fetch enrolled student IDs per courseGroup in this class (batched in parallel)
      const enrolledByGroupId = new Map();
      const BATCH = 4;
      for (let i = 0; i < plan.groups.length; i += BATCH) {
        if (hlState.isStopped) break;
        const slice = plan.groups.slice(i, i + BATCH);
        await Promise.all(
          slice.map(async (cg) => {
            try {
              const res = await panel.sendUnitBridgeCommand(tab.id, 'GET_COURSE_GROUP_STUDENTS', { courseGroupId: cg.id });
              const set = new Set((res.enrolled || []).map((r) => String(r.studentId ?? r.id)));
              enrolledByGroupId.set(String(cg.id), set);
            } catch (err) {
              enrolledByGroupId.set(String(cg.id), null);
              panel.appendLog('warn', `خطا در بررسی «${panel.formatCourseWithClass(cg)}»: ${err.message}`);
            } finally {
              fetched++;
              if (totalCourseGroupsToFetch > 0) {
                hlEls.progressFill.style.width = `${Math.round((fetched / totalCourseGroupsToFetch) * 100)}%`;
              }
            }
          })
        );
      }

      if (hlState.isStopped) break;

      const missingList = [];
      let classHasTrulyMissing = false;

      // Stage 1: Identify students not found in GetCourseScoreByCourseGroup for 1+ class courses
      const preliminaryFlagged = [];
      for (const s of plan.students) {
        const sid = String(s.studentId);
        const prelimMissing = [];
        for (const cg of plan.groups) {
          const enrolledSet = enrolledByGroupId.get(String(cg.id));
          if (!enrolledSet) continue; // fetch failed — don't report false missing
          if (!enrolledSet.has(sid)) prelimMissing.push(cg);
        }
        if (prelimMissing.length > 0) {
          preliminaryFlagged.push({ student: s, sid, prelimMissing });
        }
      }

      // Stage 2: Cross-verify ONLY flagged students against official GetStudentCourseScore
      // Resolves false positives AND distinguishes "enrolled in another class/group" vs "truly missing"
      const studentCoursesMap = new Map();
      const STU_BATCH = 4;
      for (let i = 0; i < preliminaryFlagged.length; i += STU_BATCH) {
        if (hlState.isStopped) break;
        const slice = preliminaryFlagged.slice(i, i + STU_BATCH);
        await Promise.all(
          slice.map(async (item) => {
            try {
              const res = await panel.sendUnitBridgeCommand(tab.id, 'GET_STUDENT_COURSES', {
                studentId: item.student.studentId
              });
              studentCoursesMap.set(item.sid, Array.isArray(res.courses) ? res.courses : null);
            } catch (_) {
              studentCoursesMap.set(item.sid, null);
            }
          })
        );
      }

      if (hlState.isStopped) break;

      for (const item of preliminaryFlagged) {
        const { student: s, sid, prelimMissing } = item;
        const sName = panel.studentName(s);
        const actualCourses = studentCoursesMap.get(sid);

        const actualByGroupId = new Map();
        const actualByCourseId = new Map();
        if (Array.isArray(actualCourses)) {
          for (const rec of actualCourses) {
            if (rec.courseGroupId != null) actualByGroupId.set(Number(rec.courseGroupId), rec);
            if (rec.courseId != null && !actualByCourseId.has(Number(rec.courseId))) {
              actualByCourseId.set(Number(rec.courseId), rec);
            }
          }
        }

        const trulyMissingCourses = [];
        const wrongGroupCourses = [];
        const otherGroupCodes = new Set();

        for (const cg of prelimMissing) {
          const cLabel = panel.formatCourseFullName(cg);
          // 1. Exact same courseGroupId present in GetStudentCourseScore -> false positive resolved!
          if (actualByGroupId.has(Number(cg.id))) {
            continue;
          }
          // 2. Same courseId present, but registered under a DIFFERENT class/group!
          const otherRec = actualByCourseId.get(Number(cg.courseId));
          if (otherRec) {
            const otherCode = String(otherRec.groupCode || otherRec.classRoomCode || otherRec.courseGroupId || 'نامشخص');
            otherGroupCodes.add(otherCode);
            wrongGroupCourses.push(cLabel);
            totalMissingEntries++;
            hlState.mismatchRows.push({
              'کلاس': clsName,
              'کد دانش‌آموز': sid,
              'نام دانش‌آموز': sName,
              'وضعیت': `ثبت‌شده در گروه/کلاس دیگر (${otherCode})`,
              'درس': cLabel
            });
            continue;
          }
          // 3. Truly missing from student's unit selection
          trulyMissingCourses.push(cLabel);
          classHasTrulyMissing = true;
          totalMissingEntries++;
          hlState.mismatchRows.push({
            'کلاس': clsName,
            'کد دانش‌آموز': sid,
            'نام دانش‌آموز': sName,
            'وضعیت': 'ندارد (جاافتاده)',
            'درس': cLabel
          });
        }

        if (trulyMissingCourses.length > 0) {
          missingList.push(`❌ ${sName}: ${trulyMissingCourses.join('، ')} را ندارد`);
        }
        if (wrongGroupCourses.length > 0) {
          const grpTxt = Array.from(otherGroupCodes).join('، ');
          missingList.push(
            `🔄 ${sName}: ${wrongGroupCourses.length} درس را دارد ولی در گروه/کلاس دیگر (کد گروه: ${grpTxt}) ثبت شده است — ${wrongGroupCourses.slice(0, 5).join('، ')}${wrongGroupCourses.length > 5 ? ' و...' : ''}`
          );
        }
      }

      if (missingList.length === 0) {
        classCards.push({
          type: 'ok',
          clsName,
          hasTrulyMissing: false,
          summary: `✅ ${clsName}: کامل (${plan.students.length} دانش‌آموز × ${plan.groups.length} درس)`,
          missingList: []
        });
      } else {
        classCards.push({
          type: 'warn',
          clsName,
          hasTrulyMissing: classHasTrulyMissing,
          summary: `⚠️ ${clsName}: ${missingList.length} مورد مغایرت در ${plan.students.length} دانش‌آموز`,
          missingList
        });
      }
    }

    // Render class cards (warnings first, then green OK classes)
    hlEls.enrollmentResults.innerHTML = '';
    classCards.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'warn' ? -1 : 1;
      return a.clsName.localeCompare(b.clsName, 'fa');
    });

    const frag = document.createDocumentFragment();
    for (const card of classCards) {
      const box = document.createElement('div');
      box.className = `result-card ${card.type === 'ok' ? 'result-card-ok' : 'result-card-warn'}`;

      const head = document.createElement('div');
      head.className = 'result-card-head';
      head.textContent = card.summary;
      box.appendChild(head);

      if (card.missingList.length > 0) {
        const ul = document.createElement('ul');
        ul.className = 'result-card-list';
        for (const line of card.missingList.slice(0, 15)) {
          const li = document.createElement('li');
          li.textContent = line;
          ul.appendChild(li);
        }
        if (card.missingList.length > 15) {
          const more = document.createElement('li');
          more.textContent = `... و ${card.missingList.length - 15} دانش‌آموز دیگر (در فایل CSV کامل آمده است)`;
          ul.appendChild(more);
        }
        box.appendChild(ul);

        if (card.hasTrulyMissing) {
          const fixBtn = document.createElement('button');
          fixBtn.type = 'button';
          fixBtn.className = 'btn btn-xs btn-primary';
          fixBtn.style.marginTop = '6px';
          fixBtn.textContent = '✨ تکمیل با انتخاب واحد هوشمند';
          fixBtn.addEventListener('click', () => panel.switchMainTab('smartUnit'));
          box.appendChild(fixBtn);
        }
      }

      frag.appendChild(box);
    }
    hlEls.enrollmentResults.appendChild(frag);

    hlState.isRunning = false;
    hlEls.runFullAuditBtn.disabled = false;
    hlEls.stopAuditBtn.disabled = true;
    hlEls.exportMismatchBtn.disabled = hlState.mismatchRows.length === 0;
    hlEls.stateBadge.className = hlState.isStopped ? 'state-badge state-stopped' : 'state-badge state-done';
    hlEls.stateBadge.textContent = hlState.isStopped ? 'متوقف شد' : 'بررسی تکمیل شد';
    hlEls.mismatchCountBadge.textContent =
      totalMissingEntries === 0 ? '✅ همه کلاس‌ها کامل' : `${totalMissingEntries} مورد مغایرت`;

    panel.appendLog(
      totalMissingEntries > 0 ? 'warn' : 'success',
      `پایان چکاپ وضعیت مدرسه — کل موارد مغایرت انتخاب واحد: ${totalMissingEntries} | دروس بدون دبیر: ${hlState.noTeacherGroups.length}`
    );
  }

  hlEls.runFullAuditBtn.addEventListener('click', runFullEnrollmentCompletenessAudit);
  hlEls.stopAuditBtn.addEventListener('click', () => {
    hlState.isStopped = true;
  });
  hlEls.exportMismatchBtn.addEventListener('click', () => {
    if (!hlState.mismatchRows.length) return;
    panel.downloadCSVFile(
      'sidadesk-enrollment-mismatches.csv',
      ['کلاس', 'کد دانش‌آموز', 'نام دانش‌آموز', 'وضعیت', 'درس'],
      hlState.mismatchRows
    );
  });
  hlEls.exportNoTeacherBtn.addEventListener('click', () => {
    if (!hlState.noTeacherGroups.length) return;
    const rows = hlState.noTeacherGroups.map((cg) => {
      const cls = panel.findClassForCourseGroup(cg);
      return {
        'کد درس‌گروه': cg.id,
        'نام درس': panel.formatCourseFullName(cg),
        'کلاس': cls ? panel.formatClassFullName(cls) : (cg.compelexTitle || cg.groupCode || '-')
      };
    });
    panel.downloadCSVFile('sidadesk-unassigned-courses.csv', ['کد درس‌گروه', 'نام درس', 'کلاس'], rows);
  });

  /* =========================================================================
   * SYNC TABS 5 & 6 WHEN UNIFIED SCHOOL STORE LOADS / UPDATES
   * ========================================================================= */

  panel.onSchoolDataLoaded(() => {
    populateScClassFilter();
    renderHealthOverview();
  });
})();
