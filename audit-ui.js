/**
 * SidaDesk — Read-Only Smart Grade Auditor & School Health Controller (v2.4)
 * Powers:
 *  - Tab 5A (sc*): نمرات غیرپودمانی (exact Sida api/courseScore/GetCourseScoreByCourseGroupForScore: mostamar1/nimeh1/mostamar2/nimeh2)
 *  - Tab 5B (ps*): نمرات پودمانی (exact Sida api/TopicScore/GetCourseScoreByCourseGroupForPoodemani: پودمان ۱ تا ۵ جداگانه)
 *  - Tab 6  (hl*): وضعیت مدرسه (unassigned courses + two-stage student enrollment cross-verification + CSV)
 */
(function () {
  'use strict';

  const panel = window.SidaDeskPanel;
  const store = window.SidaDeskState;
  if (!panel || !store) return;

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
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

  const SPECIAL_SCORE_CODES = new Set([90, 91, 92, 97, 98]);

  function isNonIntegerDecimal(num) {
    return Number.isFinite(num) && Math.abs(num - Math.round(num)) > 1e-6;
  }

  const expandedTeachersByContainer = new WeakMap();

  function getExpandedTeacherSet(containerEl) {
    let set = expandedTeachersByContainer.get(containerEl);
    if (!set) {
      set = new Set();
      expandedTeachersByContainer.set(containerEl, set);
    }
    return set;
  }

  function clearExpandedTeachers(containerEl) {
    if (containerEl) expandedTeachersByContainer.delete(containerEl);
  }

  function renderScoreCards(containerEl, badgeEl, groupedCards, kindLabelMap, groupByTeacher = false) {
    containerEl.innerHTML = '';

    if (groupedCards.length === 0) {
      const okBox = document.createElement('div');
      okBox.className = 'result-card result-card-ok';
      okBox.innerHTML = `<div class="result-card-head">${panel.svgIcon('check')} <span>عالی! هیچ خطایی در نمرات مطابق فیلترهای انتخاب‌شده پیدا نشد.</span></div>`;
      containerEl.appendChild(okBox);
      badgeEl.textContent = '0 مورد';
      return;
    }

    // Sort teacher-first alphabetically in Persian
    const sortedCards = groupedCards.slice().sort((a, b) => {
      const tCmp = a.teacherName.localeCompare(b.teacherName, 'fa');
      if (tCmp !== 0) return tCmp;
      return a.courseWithClass.localeCompare(b.courseWithClass, 'fa');
    });

    const frag = document.createDocumentFragment();

    if (groupByTeacher) {
      const byTeacher = new Map();
      for (const card of sortedCards) {
        const key = card.teacherName || 'بدون دبیر';
        if (!byTeacher.has(key)) byTeacher.set(key, []);
        byTeacher.get(key).push(card);
      }

      const expandedSet = getExpandedTeacherSet(containerEl);

      for (const [tName, tCards] of byTeacher.entries()) {
        const hasSevere = tCards.some((c) => c.hasMissing || c.hasZero);
        let isExpanded = expandedSet.has(tName);

        const box = document.createElement('div');
        box.className = `result-card teacher-card ${hasSevere ? 'result-card-err' : 'result-card-warn'}${isExpanded ? '' : ' is-collapsed'}`;

        const head = document.createElement('div');
        head.className = 'teacher-card-head';
        head.setAttribute('role', 'button');
        head.tabIndex = 0;
        head.setAttribute('aria-expanded', String(isExpanded));
        head.title = 'برای باز یا بسته کردن لیست کلاس‌های این دبیر کلیک کنید';

        const rightPart = document.createElement('div');
        rightPart.className = 'teacher-card-head-right';
        rightPart.innerHTML = `<span class="teacher-chevron" aria-hidden="true"><svg class="ic ic-sm" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></span>${panel.svgIcon('user')} <strong>${escapeHtml(tName)}</strong> <span class="count-badge">${tCards.length} کلاس/درس</span>`;

        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'btn btn-xs btn-ghost';
        copyBtn.textContent = 'کپی';
        copyBtn.title = 'کپی لیست موارد همین دبیر برای ارسال پیام';
        copyBtn.addEventListener('click', async (ev) => {
          ev.stopPropagation();
          const lines = [`گزارش نمرات — ${tName}:`];
          for (const c of tCards) {
            lines.push(`• ${c.courseWithClass}`);
            for (const iss of c.issues) lines.push(`   - ${iss}`);
          }
          try {
            await navigator.clipboard.writeText(lines.join('\n'));
            copyBtn.textContent = 'کپی شد';
            setTimeout(() => (copyBtn.textContent = 'کپی'), 1400);
          } catch (_) {}
        });

        head.appendChild(rightPart);
        head.appendChild(copyBtn);
        box.appendChild(head);

        const ul = document.createElement('ul');
        ul.className = `teacher-sub-list${isExpanded ? '' : ' hidden'}`;
        for (const c of tCards) {
          const li = document.createElement('li');
          li.className = 'teacher-sub-item';
          const badgeTxt = kindLabelMap[c.courseKind] || c.courseKind || '';
          const titleDiv = document.createElement('div');
          titleDiv.className = 'teacher-sub-course';
          titleDiv.innerHTML = `<span>${escapeHtml(c.courseWithClass)}</span>${badgeTxt ? ` <span class="chip">${escapeHtml(badgeTxt)}</span>` : ''}`;
          li.appendChild(titleDiv);

          const subUl = document.createElement('ul');
          subUl.className = 'teacher-sub-issues';
          for (const iss of c.issues) {
            const subLi = document.createElement('li');
            subLi.textContent = iss;
            subUl.appendChild(subLi);
          }
          li.appendChild(subUl);
          ul.appendChild(li);
        }
        box.appendChild(ul);

        const toggleTeacherCard = () => {
          isExpanded = !isExpanded;
          if (isExpanded) expandedSet.add(tName);
          else expandedSet.delete(tName);
          box.classList.toggle('is-collapsed', !isExpanded);
          ul.classList.toggle('hidden', !isExpanded);
          head.setAttribute('aria-expanded', String(isExpanded));
        };

        head.addEventListener('click', toggleTeacherCard);
        head.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            toggleTeacherCard();
          }
        });

        frag.appendChild(box);
      }

      containerEl.appendChild(frag);
      badgeEl.textContent = `${byTeacher.size} دبیر (${sortedCards.length} مورد)`;
      return;
    }

    for (const card of sortedCards) {
      const box = document.createElement('div');
      box.className = `result-card ${card.hasMissing || card.hasZero ? 'result-card-err' : 'result-card-warn'}`;

      const header = document.createElement('div');
      header.className = 'result-card-head';
      const badgeTxt = kindLabelMap[card.courseKind] || card.courseKind || '';
      header.innerHTML = `${panel.svgIcon('user')} <strong>${escapeHtml(card.teacherName)}</strong> — ${escapeHtml(card.courseWithClass)}${badgeTxt ? ` <span class="chip">${escapeHtml(badgeTxt)}</span>` : ''}`;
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

    containerEl.appendChild(frag);
    badgeEl.textContent = `${sortedCards.length} درس دارای مورد`;
  }

  /* =========================================================================
   * TAB 5 SUB-TAB SWITCHER (غیرپودمانی <-> پودمانی)
   * ========================================================================= */

  const subTabNonPoodBtn = document.getElementById('subTabScoreNonPoodBtn');
  const subTabPoodBtn = document.getElementById('subTabScorePoodBtn');
  const subPanelNonPood = document.getElementById('subPanelScoreNonPood');
  const subPanelPood = document.getElementById('subPanelScorePood');

  function switchScoreSubTab(mode) {
    const isPood = mode === 'pood';
    subTabNonPoodBtn.classList.toggle('active', !isPood);
    subTabNonPoodBtn.setAttribute('aria-selected', String(!isPood));
    subTabPoodBtn.classList.toggle('active', isPood);
    subTabPoodBtn.setAttribute('aria-selected', String(isPood));
    subPanelNonPood.classList.toggle('hidden', isPood);
    subPanelPood.classList.toggle('hidden', !isPood);
  }

  if (subTabNonPoodBtn && subTabPoodBtn) {
    subTabNonPoodBtn.addEventListener('click', () => switchScoreSubTab('nonPood'));
    subTabPoodBtn.addEventListener('click', () => switchScoreSubTab('pood'));
  }

  /* =========================================================================
   * TAB 5A: نمرات غیرپودمانی (sc*)
   * ========================================================================= */

  const scEls = {
    stateBadge: document.getElementById('scStateBadge'),
    periodM1: document.getElementById('scPeriodM1'),
    periodT1: document.getElementById('scPeriodT1'),
    periodM2: document.getElementById('scPeriodM2'),
    periodT2: document.getElementById('scPeriodT2'),
    errMissing: document.getElementById('scErrMissing'),
    errZero: document.getElementById('scErrZero'),
    errDecimal: document.getElementById('scErrDecimal'),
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
    groupByTeacherLabel: document.getElementById('scGroupByTeacherLabel'),
    groupByTeacherCheck: document.getElementById('scGroupByTeacherCheck'),
    groupByTeacherText: document.getElementById('scGroupByTeacherText'),
    skippedPolicyNote: document.getElementById('scSkippedPolicyNote'),
    resultsContainer: document.getElementById('scResultsContainer')
  };

  const scState = {
    isRunning: false,
    isStopped: false,
    stopSignalResolve: null,
    csvRows: [],
    lastCards: [],
    hasResult: false
  };

  const NON_POOD_PERIOD_LABELS = {
    mostamar1: 'مستمر اول',
    nimeh1: 'ترم اول',
    mostamar2: 'مستمر دوم',
    nimeh2: 'ترم دوم'
  };

  const NON_POOD_KIND_LABELS = {
    normal: 'عادی',
    noContinuous: 'بدون مستمر',
    term2Only: 'فقط ترم دوم'
  };

  function populateClassSelect(selectEl) {
    const prev = selectEl.value;
    selectEl.innerHTML = '<option value="">کل مدرسه (همه کلاس‌ها)</option>';
    const sorted = [...store.classRooms].sort((a, b) =>
      panel.formatClassFullName(a).localeCompare(panel.formatClassFullName(b), 'fa')
    );
    for (const cls of sorted) {
      const opt = document.createElement('option');
      opt.value = String(cls.id);
      opt.textContent = panel.formatClassFullName(cls);
      selectEl.appendChild(opt);
    }
    if (prev && sorted.some((c) => String(c.id) === prev)) selectEl.value = prev;
  }

  async function runNonPoodemaniScoreAudit() {
    if (scState.isRunning || !store.loaded) return;

    const wantM1 = Boolean(scEls.periodM1.checked);
    const wantT1 = Boolean(scEls.periodT1.checked);
    const wantM2 = Boolean(scEls.periodM2.checked);
    const wantT2 = Boolean(scEls.periodT2.checked);

    const checkMissing = Boolean(scEls.errMissing.checked);
    const checkZero = Boolean(scEls.errZero.checked);
    const checkDecimal = Boolean(scEls.errDecimal.checked);

    if (!wantM1 && !wantT1 && !wantM2 && !wantT2) {
      panel.appendLog('warn', 'لطفاً حداقل یک دوره (مستمر اول، ترم اول، مستمر دوم یا ترم دوم) را انتخاب کنید.');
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
    const useScoreClassWhitelist = Boolean(store.hasScoreClassWhitelist);
    const targetGroups = store.allCourseGroups.filter((cg) => {
      if (cg.__isPoodemani) return false; // Strictly exclude Poodemani courses!
      if (useScoreClassWhitelist && !cg.__inScoreClassApi) return false; // Strictly match Sida #/scoreClass!
      if (selectedClassId) {
        const cls = panel.findClassForCourseGroup(cg);
        if (!cls || Number(cls.id) !== selectedClassId) return false;
      }
      return true;
    });

    if (targetGroups.length === 0) {
      panel.appendLog('warn', 'هیچ درس غیرپودمانی در این محدوده یافت نشد.');
      return;
    }

    const wantShifts = [];
    if (wantM1 || wantT1) wantShifts.push('1');
    if (wantM2 || wantT2) wantShifts.push('2');

    const wantSlots = [];
    if (wantM1) wantSlots.push('mostamar1');
    if (wantT1) wantSlots.push('nimeh1');
    if (wantM2) wantSlots.push('mostamar2');
    if (wantT2) wantSlots.push('nimeh2');

    const customNoContinuousKeywords = String(scEls.noContinuousKeywordsInput.value || '')
      .split(/[,،;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    scState.isRunning = true;
    scState.isStopped = false;
    scState.csvRows = [];
    scState.lastCards = [];
    scState.hasResult = false;
    clearExpandedTeachers(scEls.resultsContainer);
    const stopPromise = new Promise((resolve) => {
      scState.stopSignalResolve = () => resolve('__STOPPED__');
    });

    scEls.startBtn.disabled = true;
    scEls.stopBtn.disabled = false;
    scEls.exportCsvBtn.disabled = true;
    scEls.stateBadge.className = 'state-badge state-running';
    scEls.stateBadge.textContent = `در حال بررسی (0 از ${targetGroups.length})...`;
    scEls.progressFill.style.width = '0%';
    scEls.statChecked.textContent = '0';
    scEls.statMissing.textContent = '0';
    scEls.statZero.textContent = '0';
    scEls.statDecimal.textContent = '0';
    if (scEls.skippedPolicyNote) {
      scEls.skippedPolicyNote.classList.add('hidden');
      scEls.skippedPolicyNote.textContent = '';
    }
    scEls.resultsContainer.innerHTML = '<div class="helper-note" style="text-align:center;padding:14px;">در حال بررسی نمرات غیرپودمانی از سیدا...</div>';

    let checkedCount = 0;
    let totalMissing = 0;
    let totalZero = 0;
    let totalDecimal = 0;
    const groupedCards = [];
    const skippedPolicyCourses = [];

    panel.appendLog('info', `شروع بررسی نمرات غیرپودمانی برای ${targetGroups.length} درس‌گروه...`);

    const BATCH = 3;
    for (let i = 0; i < targetGroups.length; i += BATCH) {
      if (scState.isStopped) break;
      const chunk = targetGroups.slice(i, i + BATCH);
      const firstTitle = panel.formatCourseFullName(chunk[0]);
      scEls.stateBadge.textContent = `بررسی ${checkedCount}/${targetGroups.length}: ${firstTitle.slice(0, 24)}`;

      const batchWork = Promise.all(
        chunk.map(async (cg) => {
          if (scState.isStopped) return;
          try {
            const res = await Promise.race([
              panel.sendUnitBridgeCommand(
                tab.id,
                'GET_NON_POODEMANI_SCORES',
                { courseGroup: cg, wantShifts, wantSlots, customNoContinuousKeywords },
                18000
              ),
              stopPromise
            ]);
            if (res === '__STOPPED__' || scState.isStopped) return;
            if (res.skippedPoodemani) {
              if (res.promotedPoodemani && !cg.__isPoodemani) {
                cg.__isPoodemani = true;
                refreshPoodemaniSummary();
              }
              return;
            }

            const allowed = res.allowedSlots || { mostamar1: true, nimeh1: true, mostamar2: true, nimeh2: true };
            const kind = res.courseKind || 'normal';

            const slots = [];
            if (wantM1 && allowed.mostamar1) slots.push('mostamar1');
            if (wantT1 && allowed.nimeh1) slots.push('nimeh1');
            if (wantM2 && allowed.mostamar2) slots.push('mostamar2');
            if (wantT2 && allowed.nimeh2) slots.push('nimeh2');
            if (res.skippedForPeriod || slots.length === 0) {
              skippedPolicyCourses.push({
                title: panel.formatCourseFullName(cg),
                kind: NON_POOD_KIND_LABELS[kind] || 'بدون مستمر'
              });
              return;
            }

            const rows = res.rows || [];
            if (rows.length === 0) return;

            const tName = panel.cgTeacherDisplay(cg) || 'بدون دبیر';
            const cls = panel.findClassForCourseGroup(cg);
            const clsName = cls ? panel.formatClassFullName(cls) : (cg.compelexTitle || cg.groupCode || '-');
            const courseName = panel.formatCourseFullName(cg);
            const courseWithClass = panel.formatCourseWithClass(cg);

            const issues = [];
            let cardMissing = false;
            let cardZero = false;

            for (const slot of slots) {
              const pLabel = NON_POOD_PERIOD_LABELS[slot] || slot;
              const missingStudents = [];
              const zeroStudents = [];
              const decimalStudents = [];
              let eligibleCount = 0;

              for (const row of rows) {
                if (row.absences && Number(row.absences[slot] || 0) > 1) continue;
                if (slot === 'nimeh2' && (Number(row.groupModelTypeId) === 2 || Number(row.groupModelTypeId) === 3)) continue;

                const rawVal = row.scores ? row.scores[slot] : undefined;
                const sName = row.studentName || String(row.studentId);

                // In Sida GetCourseScoreByCourseGroupForScore: null, empty, or 0 means UNENTERED (missing)!
                if (rawVal === null || rawVal === undefined || String(rawVal).trim() === '' || Number(rawVal) === 0) {
                  eligibleCount++;
                  if (checkMissing) missingStudents.push(sName);
                  continue;
                }

                const num = Number(rawVal);
                if (!Number.isFinite(num)) continue;
                if (SPECIAL_SCORE_CODES.has(num)) continue;

                eligibleCount++;

                // In Sida, actual score zero (0) is stored as 0.01!
                if (Math.abs(num - 0.01) < 1e-4) {
                  if (checkZero) zeroStudents.push(sName);
                  continue;
                }

                if (checkDecimal && isNonIntegerDecimal(num)) decimalStudents.push(`${sName} (${rawVal})`);
              }

              if (missingStudents.length > 0) {
                totalMissing += missingStudents.length;
                cardMissing = true;
                issues.push(
                  eligibleCount > 0 && missingStudents.length === eligibleCount
                    ? `${pLabel}: نمره برای کل کلاس ثبت نشده (${missingStudents.length} نفر)`
                    : `${pLabel}: عدم ثبت نمره برای ${missingStudents.length} از ${eligibleCount || rows.length} نفر (${missingStudents.slice(0, 4).join('، ')}${missingStudents.length > 4 ? ' و...' : ''})`
                );
                scState.csvRows.push({
                  'نام دبیر': tName,
                  'نام درس': courseName,
                  'کلاس': clsName,
                  'نوع درس': NON_POOD_KIND_LABELS[kind] || 'عادی',
                  'دوره': pLabel,
                  'نوع خطا': 'عدم ثبت نمره',
                  'تعداد': missingStudents.length,
                  'جزئیات دانش‌آموزان': eligibleCount > 0 && missingStudents.length === eligibleCount ? 'کل کلاس' : missingStudents.join(' | ')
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
                  'نوع درس': NON_POOD_KIND_LABELS[kind] || 'عادی',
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
                  'نوع درس': NON_POOD_KIND_LABELS[kind] || 'عادی',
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
            if (!scState.isStopped) {
              panel.appendLog('warn', `خطا در بررسی نمرات «${panel.formatCourseWithClass(cg)}»: ${err.message}`);
            }
          } finally {
            if (!scState.isStopped) checkedCount++;
          }
        })
      );

      await Promise.race([batchWork, stopPromise]);
      if (scState.isStopped) break;

      scEls.statChecked.textContent = String(checkedCount);
      scEls.statMissing.textContent = String(totalMissing);
      scEls.statZero.textContent = String(totalZero);
      scEls.statDecimal.textContent = String(totalDecimal);
      scEls.progressFill.style.width = `${Math.round((checkedCount / targetGroups.length) * 100)}%`;
      scState.lastCards = groupedCards.slice();
      if (groupedCards.length > 0) {
        scState.hasResult = true;
        renderScoreCards(scEls.resultsContainer, scEls.resultCountBadge, groupedCards, NON_POOD_KIND_LABELS, Boolean(scEls.groupByTeacherCheck?.checked));
      }
    }

    scState.isRunning = false;
    scState.stopSignalResolve = null;
    scState.lastCards = groupedCards.slice();
    scState.hasResult = true;
    scEls.startBtn.disabled = false;
    scEls.stopBtn.disabled = true;
    scEls.exportCsvBtn.disabled = scState.csvRows.length === 0;
    scEls.stateBadge.className = scState.isStopped ? 'state-badge state-stopped' : 'state-badge state-done';
    scEls.stateBadge.textContent = scState.isStopped ? `متوقف شد (${checkedCount}/${targetGroups.length})` : 'بررسی تکمیل شد';

    renderScoreCards(scEls.resultsContainer, scEls.resultCountBadge, groupedCards, NON_POOD_KIND_LABELS, Boolean(scEls.groupByTeacherCheck?.checked));

    if (skippedPolicyCourses.length > 0) {
      const uniqueTitles = Array.from(new Set(skippedPolicyCourses.map((x) => x.title)));
      const sampleText = uniqueTitles.slice(0, 5).join('، ') + (uniqueTitles.length > 5 ? ` و ${uniqueTitles.length - 5} درس دیگر` : '');
      const noteText = `${skippedPolicyCourses.length} درس‌گروه در سیدا برای دوره انتخاب‌شده نمره ندارند (دو نمره‌ای / بدون مستمر: ${sampleText}) و به‌طور خودکار مستثنی شدند. برای بررسی آن‌ها تیک «ترم اول» یا «ترم دوم» را بزنید.`;
      if (scEls.skippedPolicyNote) {
        scEls.skippedPolicyNote.textContent = noteText;
        scEls.skippedPolicyNote.classList.remove('hidden');
      }
      panel.appendLog('info', noteText);
    }

    panel.appendLog(
      'success',
      `پایان بررسی نمرات غیرپودمانی: ${checkedCount} از ${targetGroups.length} درس بررسی شد | ${groupedCards.length} درس دارای مورد (عدم ثبت: ${totalMissing}، صفر: ${totalZero}، اعشاری: ${totalDecimal}).`
    );
  }

  scEls.startBtn.addEventListener('click', runNonPoodemaniScoreAudit);
  if (scEls.groupByTeacherCheck) {
    scEls.groupByTeacherCheck.addEventListener('change', () => {
      const byTeacher = Boolean(scEls.groupByTeacherCheck.checked);
      if (scEls.groupByTeacherLabel) scEls.groupByTeacherLabel.classList.toggle('is-teacher-mode', byTeacher);
      if (scEls.groupByTeacherText) scEls.groupByTeacherText.textContent = byTeacher ? 'تفکیک دبیر' : 'درس / کلاس';
      if (scState.hasResult) {
        renderScoreCards(scEls.resultsContainer, scEls.resultCountBadge, scState.lastCards, NON_POOD_KIND_LABELS, byTeacher);
      }
    });
  }
  scEls.stopBtn.addEventListener('click', () => {
    scState.isStopped = true;
    if (scState.stopSignalResolve) scState.stopSignalResolve();
  });
  scEls.exportCsvBtn.addEventListener('click', () => {
    if (!scState.csvRows.length) return;
    const sorted = [...scState.csvRows].sort((a, b) =>
      String(a['نام دبیر']).localeCompare(String(b['نام دبیر']), 'fa')
    );
    panel.downloadCSVFile(
      'sidadesk-nonpoodemani-scores.csv',
      ['نام دبیر', 'نام درس', 'کلاس', 'نوع درس', 'دوره', 'نوع خطا', 'تعداد', 'جزئیات دانش‌آموزان'],
      sorted
    );
  });

  /* =========================================================================
   * TAB 5B: نمرات پودمانی (ps*) — پودمان ۱ تا ۵ مجزا
   * ========================================================================= */

  const psEls = {
    stateBadge: document.getElementById('psStateBadge'),
    detectedInfo: document.getElementById('psDetectedInfo'),
    pood1: document.getElementById('psPood1'),
    pood2: document.getElementById('psPood2'),
    pood3: document.getElementById('psPood3'),
    pood4: document.getElementById('psPood4'),
    pood5: document.getElementById('psPood5'),
    errMissing: document.getElementById('psErrMissing'),
    errZero: document.getElementById('psErrZero'),
    errDecimal: document.getElementById('psErrDecimal'),
    classFilterSelect: document.getElementById('psClassFilterSelect'),
    startBtn: document.getElementById('psStartBtn'),
    stopBtn: document.getElementById('psStopBtn'),
    progressFill: document.getElementById('psProgressFill'),
    statChecked: document.getElementById('psStatChecked'),
    statMissing: document.getElementById('psStatMissing'),
    statZero: document.getElementById('psStatZero'),
    statDecimal: document.getElementById('psStatDecimal'),
    exportCsvBtn: document.getElementById('psExportCsvBtn'),
    resultCountBadge: document.getElementById('psResultCountBadge'),
    groupByTeacherLabel: document.getElementById('psGroupByTeacherLabel'),
    groupByTeacherCheck: document.getElementById('psGroupByTeacherCheck'),
    groupByTeacherText: document.getElementById('psGroupByTeacherText'),
    resultsContainer: document.getElementById('psResultsContainer')
  };

  const psState = {
    isRunning: false,
    isStopped: false,
    stopSignalResolve: null,
    csvRows: [],
    lastCards: [],
    hasResult: false
  };

  function refreshPoodemaniSummary() {
    const poodGroups = store.allCourseGroups.filter((g) => g.__isPoodemani);
    if (!store.loaded) {
      psEls.detectedInfo.textContent = 'ابتدا روی «همگام‌سازی» بزنید تا دروس پودمانی شناسایی شوند.';
      psEls.startBtn.disabled = true;
      return;
    }
    psEls.detectedInfo.textContent =
      poodGroups.length > 0
        ? `تعداد ${poodGroups.length} درس‌گروه پودمانی به‌طور رسمی از سیدا شناسایی شد.`
        : 'هیچ درس‌گروه پودمانی برای این مدرسه یافت نشد.';
    psEls.startBtn.disabled = poodGroups.length === 0 || psState.isRunning;
  }

  async function runPoodemaniScoreAudit() {
    if (psState.isRunning || !store.loaded) return;

    const selectedPoodemans = [];
    if (psEls.pood1.checked) selectedPoodemans.push(1);
    if (psEls.pood2.checked) selectedPoodemans.push(2);
    if (psEls.pood3.checked) selectedPoodemans.push(3);
    if (psEls.pood4.checked) selectedPoodemans.push(4);
    if (psEls.pood5.checked) selectedPoodemans.push(5);

    const checkMissing = Boolean(psEls.errMissing.checked);
    const checkZero = Boolean(psEls.errZero.checked);
    const checkDecimal = Boolean(psEls.errDecimal.checked);

    if (selectedPoodemans.length === 0) {
      panel.appendLog('warn', 'لطفاً حداقل یکی از پودمان‌های ۱ تا ۵ را انتخاب کنید.');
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

    const selectedClassId = psEls.classFilterSelect.value ? Number(psEls.classFilterSelect.value) : null;
    const targetGroups = store.allCourseGroups.filter((cg) => {
      if (!cg.__isPoodemani) return false;
      if (selectedClassId) {
        const cls = panel.findClassForCourseGroup(cg);
        if (!cls || Number(cls.id) !== selectedClassId) return false;
      }
      return true;
    });

    if (targetGroups.length === 0) {
      panel.appendLog('warn', 'هیچ درس پودمانی در این کلاس/محدوده یافت نشد.');
      return;
    }

    psState.isRunning = true;
    psState.isStopped = false;
    psState.csvRows = [];
    psState.lastCards = [];
    psState.hasResult = false;
    clearExpandedTeachers(psEls.resultsContainer);
    const stopPromise = new Promise((resolve) => {
      psState.stopSignalResolve = () => resolve('__STOPPED__');
    });

    psEls.startBtn.disabled = true;
    psEls.stopBtn.disabled = false;
    psEls.exportCsvBtn.disabled = true;
    psEls.stateBadge.className = 'state-badge state-running';
    psEls.stateBadge.textContent = `در حال بررسی (0 از ${targetGroups.length})...`;
    psEls.progressFill.style.width = '0%';
    psEls.statChecked.textContent = '0';
    psEls.statMissing.textContent = '0';
    psEls.statZero.textContent = '0';
    psEls.statDecimal.textContent = '0';
    psEls.resultsContainer.innerHTML = '<div class="helper-note" style="text-align:center;padding:14px;">در حال بررسی نمرات پودمانی از سیدا...</div>';

    let checkedCount = 0;
    let totalMissing = 0;
    let totalZero = 0;
    let totalDecimal = 0;
    const groupedCards = [];

    panel.appendLog(
      'info',
      `شروع بررسی نمرات پودمانی (پودمان ${selectedPoodemans.join('، ')}) برای ${targetGroups.length} درس‌گروه پودمانی...`
    );

    const BATCH = 2;
    const bridgeTimeoutMs = Math.max(18000, selectedPoodemans.length * 10000);

    for (let i = 0; i < targetGroups.length; i += BATCH) {
      if (psState.isStopped) break;
      const chunk = targetGroups.slice(i, i + BATCH);
      const firstTitle = panel.formatCourseFullName(chunk[0]);
      psEls.stateBadge.textContent = `بررسی ${checkedCount}/${targetGroups.length}: ${firstTitle.slice(0, 24)}`;

      const batchWork = Promise.all(
        chunk.map(async (cg) => {
          if (psState.isStopped) return;
          try {
            const res = await Promise.race([
              panel.sendUnitBridgeCommand(
                tab.id,
                'GET_POODEMANI_SCORES',
                { courseGroup: cg, selectedPoodemans },
                bridgeTimeoutMs
              ),
              stopPromise
            ]);
            if (res === '__STOPPED__' || psState.isStopped) return;

            const perPoodeman = res.resultsByPoodeman || [];
            if (perPoodeman.length === 0) return;

            const tName = panel.cgTeacherDisplay(cg) || 'بدون دبیر';
            const cls = panel.findClassForCourseGroup(cg);
            const clsName = cls ? panel.formatClassFullName(cls) : (cg.compelexTitle || cg.groupCode || '-');
            const courseName = panel.formatCourseFullName(cg);
            const courseWithClass = panel.formatCourseWithClass(cg);

            const issues = [];
            let cardMissing = false;
            let cardZero = false;

            for (const pRes of perPoodeman) {
              const rows = pRes.rows || [];
              if (rows.length === 0) continue;
              const pLabel = `پودمان ${pRes.poodemanNumber}`;

              const missingStudents = [];
              const zeroStudents = [];
              const decimalStudents = [];

              // Dual-score Poodemani courses (e.g. 8-hour vocational courses) have BOTH valMostamar (0..5) + shayestegi/valPoodemani
              const mostamarMissing = [];
              const mostamarZero = [];
              const mostamarDecimal = [];
              const hasAnyMostamarInClass = rows.some((r) => {
                if (Number(r.topicCourseGroupTypeId) === 2) return false;
                if (Number(r.mostamarAbsenceTypeId || 1) > 1) return false;
                const mv = r.valMostamar;
                return mv !== null && mv !== undefined && String(mv).trim() !== '' && Number(mv) > 0;
              });

              for (const row of rows) {
                const rawVal = row.valPoodemani;
                const sName = row.studentName || String(row.studentId);

                if (rawVal === null || rawVal === undefined || String(rawVal).trim() === '' || Number(rawVal) === 0) {
                  if (checkMissing) missingStudents.push(sName);
                } else {
                  const num = Number(rawVal);
                  if (Number.isFinite(num)) {
                    if (Math.abs(num - 0.01) < 1e-4) {
                      if (checkZero) zeroStudents.push(sName);
                    } else if (checkDecimal && isNonIntegerDecimal(num)) {
                      decimalStudents.push(`${sName} (${rawVal})`);
                    }
                  }
                }

                // Dual-score continuous component check (valMostamar: 0.001 or 0.01 => zero, 0/null => missing when course uses valMostamar)
                if (Number(row.topicCourseGroupTypeId) !== 2 && Number(row.mostamarAbsenceTypeId || 1) <= 1) {
                  const rawM = row.valMostamar;
                  if (rawM === null || rawM === undefined || String(rawM).trim() === '' || Number(rawM) === 0) {
                    if (hasAnyMostamarInClass && checkMissing) mostamarMissing.push(sName);
                  } else {
                    const mNum = Number(rawM);
                    if (Number.isFinite(mNum) && !SPECIAL_SCORE_CODES.has(mNum)) {
                      if (Math.abs(mNum - 0.001) < 1e-5 || Math.abs(mNum - 0.01) < 1e-4) {
                        if (checkZero) mostamarZero.push(sName);
                      } else if (checkDecimal && isNonIntegerDecimal(mNum)) {
                        mostamarDecimal.push(`${sName} (${rawM})`);
                      }
                    }
                  }
                }
              }

              if (missingStudents.length > 0) {
                totalMissing += missingStudents.length;
                cardMissing = true;
                issues.push(
                  missingStudents.length === rows.length
                    ? `${pLabel}: نمره برای کل کلاس ثبت نشده (${missingStudents.length} نفر)`
                    : `${pLabel}: عدم ثبت نمره برای ${missingStudents.length} از ${rows.length} نفر (${missingStudents.slice(0, 4).join('، ')}${missingStudents.length > 4 ? ' و...' : ''})`
                );
                psState.csvRows.push({
                  'نام دبیر': tName,
                  'نام درس': courseName,
                  'کلاس': clsName,
                  'پودمان': pLabel,
                  'نوع خطا': 'عدم ثبت نمره',
                  'تعداد': missingStudents.length,
                  'جزئیات دانش‌آموزان': missingStudents.length === rows.length ? 'کل کلاس' : missingStudents.join(' | ')
                });
              }

              if (zeroStudents.length > 0) {
                totalZero += zeroStudents.length;
                cardZero = true;
                issues.push(
                  `${pLabel}: نمره صفر برای ${zeroStudents.length} نفر (${zeroStudents.slice(0, 5).join('، ')}${zeroStudents.length > 5 ? ' و...' : ''})`
                );
                psState.csvRows.push({
                  'نام دبیر': tName,
                  'نام درس': courseName,
                  'کلاس': clsName,
                  'پودمان': pLabel,
                  'نوع خطا': 'نمره صفر',
                  'تعداد': zeroStudents.length,
                  'جزئیات دانش‌آموزان': zeroStudents.join(' | ')
                });
              }

              if (decimalStudents.length > 0) {
                totalDecimal += decimalStudents.length;
                issues.push(
                  `${pLabel}: نمره اعشاری برای ${decimalStudents.length} نفر (${decimalStudents.slice(0, 5).join('، ')}${decimalStudents.length > 5 ? ' و...' : ''})`
                );
                psState.csvRows.push({
                  'نام دبیر': tName,
                  'نام درس': courseName,
                  'کلاس': clsName,
                  'پودمان': pLabel,
                  'نوع خطا': 'نمره اعشاری',
                  'تعداد': decimalStudents.length,
                  'جزئیات دانش‌آموزان': decimalStudents.join(' | ')
                });
              }

              if (mostamarMissing.length > 0) {
                totalMissing += mostamarMissing.length;
                cardMissing = true;
                issues.push(
                  `${pLabel} (مستمر پودمان): عدم ثبت مستمر برای ${mostamarMissing.length} نفر (${mostamarMissing.slice(0, 4).join('، ')}${mostamarMissing.length > 4 ? ' و...' : ''})`
                );
                psState.csvRows.push({
                  'نام دبیر': tName,
                  'نام درس': courseName,
                  'کلاس': clsName,
                  'پودمان': `${pLabel} (مستمر)`,
                  'نوع خطا': 'عدم ثبت مستمر پودمان',
                  'تعداد': mostamarMissing.length,
                  'جزئیات دانش‌آموزان': mostamarMissing.join(' | ')
                });
              }

              if (mostamarZero.length > 0) {
                totalZero += mostamarZero.length;
                cardZero = true;
                issues.push(
                  `${pLabel} (مستمر پودمان): نمره صفر مستمر برای ${mostamarZero.length} نفر (${mostamarZero.slice(0, 5).join('، ')}${mostamarZero.length > 5 ? ' و...' : ''})`
                );
                psState.csvRows.push({
                  'نام دبیر': tName,
                  'نام درس': courseName,
                  'کلاس': clsName,
                  'پودمان': `${pLabel} (مستمر)`,
                  'نوع خطا': 'نمره صفر مستمر پودمان',
                  'تعداد': mostamarZero.length,
                  'جزئیات دانش‌آموزان': mostamarZero.join(' | ')
                });
              }

              if (mostamarDecimal.length > 0) {
                totalDecimal += mostamarDecimal.length;
                issues.push(
                  `${pLabel} (مستمر پودمان): نمره اعشاری مستمر برای ${mostamarDecimal.length} نفر (${mostamarDecimal.slice(0, 5).join('، ')}${mostamarDecimal.length > 5 ? ' و...' : ''})`
                );
                psState.csvRows.push({
                  'نام دبیر': tName,
                  'نام درس': courseName,
                  'کلاس': clsName,
                  'پودمان': `${pLabel} (مستمر)`,
                  'نوع خطا': 'نمره اعشاری مستمر پودمان',
                  'تعداد': mostamarDecimal.length,
                  'جزئیات دانش‌آموزان': mostamarDecimal.join(' | ')
                });
              }
            }

            if (issues.length > 0) {
              groupedCards.push({
                teacherName: tName,
                courseWithClass,
                courseKind: 'poodemani',
                hasMissing: cardMissing,
                hasZero: cardZero,
                issues
              });
            }
          } catch (err) {
            if (!psState.isStopped) {
              panel.appendLog('warn', `خطا در بررسی نمرات پودمانی «${panel.formatCourseWithClass(cg)}»: ${err.message}`);
            }
          } finally {
            if (!psState.isStopped) checkedCount++;
          }
        })
      );

      await Promise.race([batchWork, stopPromise]);
      if (psState.isStopped) break;

      psEls.statChecked.textContent = String(checkedCount);
      psEls.statMissing.textContent = String(totalMissing);
      psEls.statZero.textContent = String(totalZero);
      psEls.statDecimal.textContent = String(totalDecimal);
      psEls.progressFill.style.width = `${Math.round((checkedCount / targetGroups.length) * 100)}%`;
      // Render findings live after every batch so user sees results immediately!
      psState.lastCards = groupedCards.slice();
      if (groupedCards.length > 0) {
        psState.hasResult = true;
        renderScoreCards(psEls.resultsContainer, psEls.resultCountBadge, groupedCards, { poodemani: 'پودمانی' }, Boolean(psEls.groupByTeacherCheck?.checked));
      }
    }

    psState.isRunning = false;
    psState.stopSignalResolve = null;
    psState.lastCards = groupedCards.slice();
    psState.hasResult = true;
    psEls.startBtn.disabled = false;
    psEls.stopBtn.disabled = true;
    psEls.exportCsvBtn.disabled = psState.csvRows.length === 0;
    psEls.stateBadge.className = psState.isStopped ? 'state-badge state-stopped' : 'state-badge state-done';
    psEls.stateBadge.textContent = psState.isStopped ? `متوقف شد (${checkedCount}/${targetGroups.length})` : 'بررسی تکمیل شد';

    renderScoreCards(psEls.resultsContainer, psEls.resultCountBadge, groupedCards, { poodemani: 'پودمانی' }, Boolean(psEls.groupByTeacherCheck?.checked));
    panel.appendLog(
      'success',
      `پایان بررسی نمرات پودمانی: ${checkedCount} از ${targetGroups.length} درس بررسی شد | ${groupedCards.length} درس دارای مورد (عدم ثبت: ${totalMissing}، صفر: ${totalZero}، اعشاری: ${totalDecimal}).`
    );
  }

  psEls.startBtn.addEventListener('click', runPoodemaniScoreAudit);
  if (psEls.groupByTeacherCheck) {
    psEls.groupByTeacherCheck.addEventListener('change', () => {
      const byTeacher = Boolean(psEls.groupByTeacherCheck.checked);
      if (psEls.groupByTeacherLabel) psEls.groupByTeacherLabel.classList.toggle('is-teacher-mode', byTeacher);
      if (psEls.groupByTeacherText) psEls.groupByTeacherText.textContent = byTeacher ? 'تفکیک دبیر' : 'درس / کلاس';
      if (psState.hasResult) {
        renderScoreCards(psEls.resultsContainer, psEls.resultCountBadge, psState.lastCards, { poodemani: 'پودمانی' }, byTeacher);
      }
    });
  }
  psEls.stopBtn.addEventListener('click', () => {
    psState.isStopped = true;
    if (psState.stopSignalResolve) psState.stopSignalResolve();
  });
  psEls.exportCsvBtn.addEventListener('click', () => {
    if (!psState.csvRows.length) return;
    const sorted = [...psState.csvRows].sort((a, b) =>
      String(a['نام دبیر']).localeCompare(String(b['نام دبیر']), 'fa')
    );
    panel.downloadCSVFile(
      'sidadesk-poodemani-scores.csv',
      ['نام دبیر', 'نام درس', 'کلاس', 'پودمان', 'نوع خطا', 'تعداد', 'جزئیات دانش‌آموزان'],
      sorted
    );
  });

  /* =========================================================================
   * TAB 6: وضعیت مدرسه (hl*) — TWO-STAGE ENROLLMENT AUDIT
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
      hlEls.noTeacherList.innerHTML = '<div class="empty-list">ابتدا روی «همگام‌سازی» بزنید.</div>';
      return;
    }

    if (hlState.noTeacherGroups.length === 0) {
      const okBox = document.createElement('div');
      okBox.className = 'result-card result-card-ok';
      okBox.innerHTML = `<div class="result-card-head">${panel.svgIcon('check')} <span>عالی! تمام دروس تعریف‌شده مدرسه دارای دبیر هستند.</span></div>`;
      hlEls.noTeacherList.appendChild(okBox);
      return;
    }

    const frag = document.createDocumentFragment();
    for (const cg of hlState.noTeacherGroups) {
      const row = document.createElement('div');
      row.className = 'check-row';
      row.innerHTML = `<span class="check-title">${panel.svgIcon('warn')} ${escapeHtml(panel.formatCourseWithClass(cg))}</span><span class="chip chip-danger">بدون دبیر</span>`;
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
          icon: 'warn',
          clsName,
          hasTrulyMissing: false,
          summary: `${clsName}: هیچ درسی برای این کلاس تعریف نشده است (${plan.students.length} دانش‌آموز).`,
          missingList: []
        });
        continue;
      }

      if (plan.students.length === 0) {
        classCards.push({
          type: 'ok',
          icon: 'info',
          clsName,
          hasTrulyMissing: false,
          summary: `${clsName}: دانش‌آموزی ثبت نشده (${plan.groups.length} درس تعریف‌شده).`,
          missingList: []
        });
        continue;
      }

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

      const preliminaryFlagged = [];
      for (const s of plan.students) {
        const sid = String(s.studentId);
        const prelimMissing = [];
        for (const cg of plan.groups) {
          const enrolledSet = enrolledByGroupId.get(String(cg.id));
          if (!enrolledSet) continue;
          if (!enrolledSet.has(sid)) prelimMissing.push(cg);
        }
        if (prelimMissing.length > 0) {
          preliminaryFlagged.push({ student: s, sid, prelimMissing });
        }
      }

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
          if (actualByGroupId.has(Number(cg.id))) continue;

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
          missingList.push(`[ندارد] ${sName}: ${trulyMissingCourses.join('، ')} را ندارد`);
        }
        if (wrongGroupCourses.length > 0) {
          const grpTxt = Array.from(otherGroupCodes).join('، ');
          missingList.push(
            `[گروه دیگر] ${sName}: ${wrongGroupCourses.length} درس را دارد ولی در گروه/کلاس دیگر (کد گروه: ${grpTxt}) ثبت شده است — ${wrongGroupCourses.slice(0, 5).join('، ')}${wrongGroupCourses.length > 5 ? ' و...' : ''}`
          );
        }
      }

      if (missingList.length === 0) {
        classCards.push({
          type: 'ok',
          icon: 'check',
          clsName,
          hasTrulyMissing: false,
          summary: `${clsName}: کامل (${plan.students.length} دانش‌آموز × ${plan.groups.length} درس)`,
          missingList: []
        });
      } else {
        classCards.push({
          type: 'warn',
          icon: 'warn',
          clsName,
          hasTrulyMissing: classHasTrulyMissing,
          summary: `${clsName}: ${missingList.length} مورد مغایرت در ${plan.students.length} دانش‌آموز`,
          missingList
        });
      }
    }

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
      head.innerHTML = `${panel.svgIcon(card.icon || (card.type === 'ok' ? 'check' : 'warn'))} <span>${escapeHtml(card.summary)}</span>`;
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
          more.textContent = `... و ${card.missingList.length - 15} مورد دیگر (در فایل CSV کامل آمده است)`;
          ul.appendChild(more);
        }
        box.appendChild(ul);

        if (card.hasTrulyMissing) {
          const fixBtn = document.createElement('button');
          fixBtn.type = 'button';
          fixBtn.className = 'btn btn-xs btn-primary';
          fixBtn.style.marginTop = '6px';
          fixBtn.innerHTML = `${panel.svgIcon('spark')} <span>تکمیل با انتخاب واحد هوشمند</span>`;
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
      totalMissingEntries === 0 ? 'همه کلاس‌ها کامل' : `${totalMissingEntries} مورد مغایرت`;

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
   * SYNC TABS 5A, 5B & 6 WHEN UNIFIED SCHOOL STORE LOADS / UPDATES
   * ========================================================================= */

  panel.onSchoolDataLoaded(() => {
    populateClassSelect(scEls.classFilterSelect);
    populateClassSelect(psEls.classFilterSelect);
    scEls.startBtn.disabled = !store.loaded || !store.allCourseGroups.some((g) => !g.__isPoodemani) || scState.isRunning;
    refreshPoodemaniSummary();
    renderHealthOverview();
  });
})();
