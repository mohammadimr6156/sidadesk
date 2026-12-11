/**
 * SidaDesk — Teacher Panel Controller (v2.4)
 * Author: Mohammadrasoul Mohammadi (mohammadimr6156)
 *
 * Powers the integrated Teacher Role Workspace:
 *  - Tab T1 (tEntry*): ثبت نمرات (Bulk fast score entry, strict integer 1..20, random target-avg or fixed,
 *                      exact Sida sumScore preview, FinalApprovalGrades lock protection, global Dry-Run switch)
 *  - Tab T2 (tCheck*): بررسی نمرات (Teacher-scoped missing/zero/decimal score checker + UTF-8 BOM CSV export)
 */
(function () {
  'use strict';

  const panel = window.SidaDeskPanel;
  const Engine = window.SidaScoreEngine;
  if (!panel || !Engine) return;

  const PERIOD_LABELS = {
    mostamar1: 'مستمر اول',
    nimeh1: 'پایانی اول',
    mostamar2: 'مستمر دوم',
    nimeh2: 'پایانی دوم',
    shahrivar: 'شهریور'
  };

  const els = {
    // Tab 1: Score Entry
    entrySearchInput: document.getElementById('tEntrySearchInput'),
    entryGradeFilter: document.getElementById('tEntryGradeFilter'),
    entryMasterCheck: document.getElementById('tEntryMasterCheck'),
    entryTotalBadge: document.getElementById('tEntryTotalBadge'),
    entrySelectedCount: document.getElementById('tEntrySelectedCount'),
    entryCourseList: document.getElementById('tEntryCourseList'),
    entryExecState: document.getElementById('tEntryExecState'),

    randomConfigBox: document.getElementById('tRandomConfigBox'),
    fixedConfigBox: document.getElementById('tFixedConfigBox'),
    minScoreInput: document.getElementById('tMinScoreInput'),
    maxScoreInput: document.getElementById('tMaxScoreInput'),
    targetAvgInput: document.getElementById('tTargetAvgInput'),
    fixedScoreInput: document.getElementById('tFixedScoreInput'),
    scoreConfigError: document.getElementById('tScoreConfigError'),

    entryProgressWrap: document.getElementById('tEntryProgressWrap'),
    entryProgressText: document.getElementById('tEntryProgressText'),
    entryProgressPct: document.getElementById('tEntryProgressPct'),
    entryProgressBar: document.getElementById('tEntryProgressBar'),

    previewScoresBtn: document.getElementById('tPreviewScoresBtn'),
    applyScoresBtn: document.getElementById('tApplyScoresBtn'),
    applyScoresBtnText: document.getElementById('tApplyScoresBtnText'),
    stopEntryBtn: document.getElementById('tStopEntryBtn'),

    entryPreviewCard: document.getElementById('tEntryPreviewCard'),
    entryPreviewTitle: document.getElementById('tEntryPreviewTitle'),
    regeneratePreviewBtn: document.getElementById('tRegeneratePreviewBtn'),
    entryPreviewSummary: document.getElementById('tEntryPreviewSummary'),
    entryPreviewList: document.getElementById('tEntryPreviewList'),

    // Tab 2: Score Checker
    checkSearchInput: document.getElementById('tCheckSearchInput'),
    checkGradeFilter: document.getElementById('tCheckGradeFilter'),
    checkMasterCheck: document.getElementById('tCheckMasterCheck'),
    checkTotalBadge: document.getElementById('tCheckTotalBadge'),
    checkSelectedCount: document.getElementById('tCheckSelectedCount'),
    checkCourseList: document.getElementById('tCheckCourseList'),

    chkMissingOpt: document.getElementById('tChkMissingOpt'),
    chkZeroOpt: document.getElementById('tChkZeroOpt'),
    chkDecimalOpt: document.getElementById('tChkDecimalOpt'),

    checkProgressWrap: document.getElementById('tCheckProgressWrap'),
    checkProgressText: document.getElementById('tCheckProgressText'),
    checkProgressPct: document.getElementById('tCheckProgressPct'),
    checkProgressBar: document.getElementById('tCheckProgressBar'),

    runCheckBtn: document.getElementById('tRunCheckBtn'),
    stopCheckBtn: document.getElementById('tStopCheckBtn'),
    exportCheckCsvBtn: document.getElementById('tExportCheckCsvBtn'),

    checkResultsCard: document.getElementById('tCheckResultsCard'),
    checkResultState: document.getElementById('tCheckResultState'),
    chkStatTasks: document.getElementById('tChkStatTasks'),
    chkStatStudents: document.getElementById('tChkStatStudents'),
    chkStatErrors: document.getElementById('tChkStatErrors'),
    chkStatClean: document.getElementById('tChkStatClean'),
    checkSuccessBanner: document.getElementById('tCheckSuccessBanner'),
    checkErrorTableWrap: document.getElementById('tCheckErrorTableWrap'),
    checkErrorTbody: document.getElementById('tCheckErrorTbody')
  };

  const state = {
    loaded: false,
    context: null,
    courseGroups: [],
    entrySelectedIds: new Set(),
    checkSelectedIds: new Set(),
    lastPreview: null,
    entryRunning: false,
    entryStopRequested: false,
    checkRunning: false,
    checkStopRequested: false,
    lastCheckErrors: []
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function normalizeFa(str) {
    return String(str ?? '')
      .replace(/[\u064A\u0649]/g, 'ی')
      .replace(/\u0643/g, 'ک')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function setBadge(el, kind, text) {
    if (!el) return;
    el.className = `state-badge state-${kind}`;
    el.textContent = text;
  }

  function formatCourseGroupLabel(cg) {
    const cls = cg.classRoomTitle ? `${cg.gradeTypeTitle || ''} ${cg.classRoomTitle}`.trim() : cg.gradeTypeTitle || '';
    const title = cg.title || `درس ${cg.courseId}`;
    return cls ? `${cls} — ${title}` : title;
  }

  function syncDryRunButtons(dryRun) {
    if (!els.applyScoresBtn) return;
    els.applyScoresBtn.classList.toggle('btn-amber', dryRun);
    els.applyScoresBtn.classList.toggle('btn-primary', !dryRun);
    if (els.applyScoresBtnText) {
      els.applyScoresBtnText.textContent = dryRun ? 'شبیه‌سازی ثبت' : 'ثبت در سیدا';
    }
  }

  function getSyncBarSummary() {
    if (!state.loaded || !state.context) {
      return {
        title: 'آماده همگام‌سازی پنل دبیر',
        yearBadge: '',
        counts: 'برای دریافت کلاس‌ها و دروس روی همگام‌سازی بزنید'
      };
    }
    const d = state.context;
    return {
      title: d.teacherName || d.roleLabel || 'همگام‌سازی انجام شد',
      yearBadge: d.timeYearTypeId ? `سال ${d.timeYearTypeId}` : '',
      counts: `${d.regularCount} کلاس و درس${d.poodemaniCount > 0 ? ` · ${d.poodemaniCount} پودمانی` : ''}`
    };
  }

  /* ===================== COURSE CHECKLISTS ===================== */

  function populateGradeFilter(selectEl) {
    if (!selectEl) return;
    const prev = selectEl.value;
    selectEl.innerHTML = '<option value="">همه پایه‌ها</option>';
    const seen = new Map();
    for (const cg of state.courseGroups) {
      if (cg.gradeTypeId && !seen.has(cg.gradeTypeId)) {
        seen.set(cg.gradeTypeId, cg.gradeTypeTitle || `پایه ${cg.gradeTypeId}`);
      }
    }
    for (const [id, title] of seen.entries()) {
      const opt = document.createElement('option');
      opt.value = String(id);
      opt.textContent = title;
      selectEl.appendChild(opt);
    }
    if (prev && seen.has(Number(prev))) selectEl.value = prev;
  }

  function getFilteredCourseGroups(searchVal, gradeVal) {
    const q = normalizeFa(searchVal);
    const gid = gradeVal ? Number(gradeVal) : null;
    return state.courseGroups.filter((cg) => {
      if (gid && Number(cg.gradeTypeId) !== gid) return false;
      if (!q) return true;
      const hay = normalizeFa(`${cg.gradeTypeTitle} ${cg.classRoomTitle} ${cg.title} ${cg.courseId} ${cg.groupCode}`);
      return hay.includes(q);
    });
  }

  function renderChecklist({ listEl, masterEl, totalBadgeEl, selectedBadgeEl, selectedSet, searchInput, gradeSelect, onToggle }) {
    if (!listEl) return;
    const filtered = getFilteredCourseGroups(searchInput?.value, gradeSelect?.value);
    const selectable = filtered.filter((g) => !g.isPoodemani);

    if (totalBadgeEl) totalBadgeEl.textContent = `${selectable.length} درس`;
    if (selectedBadgeEl) selectedBadgeEl.textContent = `${selectedSet.size} انتخاب`;

    listEl.innerHTML = '';
    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-list';
      empty.textContent = state.courseGroups.length === 0 ? 'ابتدا روی «همگام‌سازی» بزنید.' : 'درسی یافت نشد.';
      listEl.appendChild(empty);
      panel.syncMasterCheckbox(masterEl, [], selectedSet);
      return;
    }

    const frag = document.createDocumentFragment();
    for (const cg of filtered) {
      const item = document.createElement('label');
      const isChecked = selectedSet.has(cg.id);
      item.className = `check-item${isChecked ? ' checked' : ''}${cg.isPoodemani ? ' disabled-item' : ''}`;

      const main = document.createElement('div');
      main.className = 'check-item-main';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = isChecked;
      cb.disabled = cg.isPoodemani;
      cb.addEventListener('change', () => {
        if (cb.checked) selectedSet.add(cg.id);
        else selectedSet.delete(cg.id);
        item.classList.toggle('checked', cb.checked);
        if (selectedBadgeEl) selectedBadgeEl.textContent = `${selectedSet.size} انتخاب`;
        panel.syncMasterCheckbox(masterEl, selectable.map((g) => g.id), selectedSet);
        if (onToggle) onToggle();
      });

      const txt = document.createElement('div');
      txt.className = 'check-item-text';

      const title = document.createElement('span');
      title.className = 'check-item-title';
      title.textContent = formatCourseGroupLabel(cg);

      const sub = document.createElement('span');
      sub.className = 'check-item-sub';
      sub.textContent = cg.isPoodemani
        ? `کد ${cg.courseId} · پودمانی`
        : `کد ${cg.courseId} · گروه ${cg.groupCode || '-'}${cg.teacherName ? ` · ${cg.teacherName}` : ''}`;

      txt.appendChild(title);
      txt.appendChild(sub);
      main.appendChild(cb);
      main.appendChild(txt);

      const pill = document.createElement('span');
      pill.className = `tag-pill ${cg.isPoodemani ? 'tag-poodemani' : 'tag-regular'}`;
      pill.textContent = cg.isPoodemani ? 'پودمانی' : 'عادی';

      item.appendChild(main);
      item.appendChild(pill);
      frag.appendChild(item);
    }

    listEl.appendChild(frag);
    panel.syncMasterCheckbox(masterEl, selectable.map((g) => g.id), selectedSet);
  }

  function invalidatePreview() {
    state.lastPreview = null;
  }

  function renderEntryList() {
    renderChecklist({
      listEl: els.entryCourseList,
      masterEl: els.entryMasterCheck,
      totalBadgeEl: els.entryTotalBadge,
      selectedBadgeEl: els.entrySelectedCount,
      selectedSet: state.entrySelectedIds,
      searchInput: els.entrySearchInput,
      gradeSelect: els.entryGradeFilter,
      onToggle: invalidatePreview
    });
  }

  function renderCheckList() {
    renderChecklist({
      listEl: els.checkCourseList,
      masterEl: els.checkMasterCheck,
      totalBadgeEl: els.checkTotalBadge,
      selectedBadgeEl: els.checkSelectedCount,
      selectedSet: state.checkSelectedIds,
      searchInput: els.checkSearchInput,
      gradeSelect: els.checkGradeFilter
    });
  }

  async function callScoreBridge(action, payload = {}, timeoutMs = 35000) {
    const tab = await panel.checkActiveTabConnection();
    if (!tab) {
      throw new Error('ابتدا تب سامانه سیدا (sida.medu.ir) را باز و وارد حساب شوید.');
    }
    return panel.sendScoreBridgeCommand(tab.id, action, payload, timeoutMs);
  }

  async function loadTeacherContext() {
    panel.appendLog('info', 'در حال همگام‌سازی کلاس‌ها و دروس دبیر از سیدا...');
    try {
      const staticDb = typeof panel.getStaticDb === 'function' ? panel.getStaticDb() : null;
      const data = await callScoreBridge('LOAD_TEACHER_CONTEXT', { staticDb }, 45000);
      state.loaded = true;
      state.context = data;
      state.courseGroups = data.courseGroups || [];
      state.entrySelectedIds.clear();
      state.checkSelectedIds.clear();
      invalidatePreview();

      populateGradeFilter(els.entryGradeFilter);
      populateGradeFilter(els.checkGradeFilter);
      renderEntryList();
      renderCheckList();

      panel.updateSyncBar(getSyncBarSummary());
      panel.appendLog('success', `همگام‌سازی پنل دبیر کامل شد (${data.regularCount} کلاس/درس عادی).`);
      return true;
    } catch (err) {
      panel.appendLog('error', `خطا در همگام‌سازی پنل دبیر: ${err?.message || String(err)}`);
      panel.setLogVisible(true);
      return false;
    }
  }

  /* ===================== TAB T1: FAST SCORE ENTRY ===================== */

  function getSelectedPeriods(inputName) {
    return Array.from(document.querySelectorAll(`input[name="${inputName}"]:checked`)).map((el) => el.value);
  }

  function getScoreConfigFromUi() {
    const mode = document.querySelector('input[name="tScoreMode"]:checked')?.value || 'random';
    const policy = document.querySelector('input[name="tApplyPolicy"]:checked')?.value || 'missingOnly';
    const rawCfg =
      mode === 'fixed'
        ? { mode: 'fixed', fixedScore: els.fixedScoreInput.value }
        : {
            mode: 'random',
            minScore: els.minScoreInput.value,
            maxScore: els.maxScoreInput.value,
            targetAvg: els.targetAvgInput.value
          };
    const valid = Engine.validateGenerationConfig(rawCfg);
    if (!valid.ok) {
      els.scoreConfigError.textContent = valid.error;
      els.scoreConfigError.classList.remove('hidden');
      return { ok: false, error: valid.error };
    }
    els.scoreConfigError.classList.add('hidden');
    return { ...valid, policy };
  }

  function buildSelectionSignature(courseIds, periods, cfg) {
    return JSON.stringify({
      ids: courseIds.slice().sort((a, b) => a - b),
      periods: periods.slice().sort(),
      mode: cfg.mode,
      fixedScore: cfg.fixedScore ?? null,
      minScore: cfg.minScore ?? null,
      maxScore: cfg.maxScore ?? null,
      targetAvg: cfg.targetAvg ?? null,
      policy: cfg.policy
    });
  }

  function setEntryProgress(done, total, text) {
    els.entryProgressWrap.classList.remove('hidden');
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    els.entryProgressText.textContent = text;
    els.entryProgressPct.textContent = `${pct}%`;
    els.entryProgressBar.style.width = `${pct}%`;
  }

  function renderPreviewCards(plans, isFinalResult = false) {
    els.entryPreviewCard.classList.remove('hidden');
    els.entryPreviewTitle.textContent = isFinalResult ? 'نتیجه ثبت و مجموع نمرات' : 'پیش‌نمایش نمرات و مجموع';
    els.regeneratePreviewBtn.classList.toggle('hidden', isFinalResult);

    const readyCount = plans.filter((p) => !p.skipped && p.updatedCount > 0).length;
    const totalStudentsToUpdate = plans.reduce((acc, p) => acc + (p.skipped ? 0 : p.updatedCount), 0);
    const skippedCount = plans.filter((p) => p.skipped).length;

    els.entryPreviewSummary.textContent = `کل: ${plans.length} مورد · آماده/ثبت: ${readyCount} (${totalStudentsToUpdate} نمره) · ردشده: ${skippedCount}`;
    els.entryPreviewList.innerHTML = '';

    for (const plan of plans) {
      const details = document.createElement('details');
      details.className = 'preview-item';
      if (plans.length <= 3 && !plan.skipped) details.open = true;

      const summary = document.createElement('summary');

      const titleGrp = document.createElement('div');
      titleGrp.className = 'preview-title-group';

      const t1 = document.createElement('span');
      t1.className = 'preview-title';
      t1.textContent = `${formatCourseGroupLabel(plan.courseGroup)} — ${PERIOD_LABELS[plan.periodKey] || plan.periodKey}`;

      const t2 = document.createElement('span');
      t2.className = 'preview-meta';
      t2.textContent = plan.skipped
        ? plan.skipReason
        : `${plan.statusLabel || 'آماده ثبت'} · ${plan.updatedCount} از ${plan.totalRows} نفر`;

      titleGrp.appendChild(t1);
      titleGrp.appendChild(t2);

      const badges = document.createElement('div');
      badges.className = 'preview-badges';

      if (plan.skipped) {
        const w = document.createElement('span');
        w.className = 'warn-pill';
        w.textContent = 'رد شد';
        badges.appendChild(w);
      } else {
        const sumPill = document.createElement('span');
        sumPill.className = 'sum-pill';
        sumPill.textContent = `مجموع: ${plan.sumScore}`;
        const avgPill = document.createElement('span');
        avgPill.className = 'avg-pill';
        avgPill.textContent = `میانگین: ${plan.average}`;
        badges.appendChild(sumPill);
        badges.appendChild(avgPill);
      }

      summary.appendChild(titleGrp);
      summary.appendChild(badges);
      details.appendChild(summary);

      if (Array.isArray(plan.rows) && plan.rows.length > 0) {
        const wrap = document.createElement('div');
        wrap.className = 'table-scroll';

        const tbl = document.createElement('table');
        tbl.className = 'data-table';
        const thead = document.createElement('thead');
        const trH = document.createElement('tr');
        ['#', 'دانش‌آموز', 'وضعیت', 'قبلی', 'جدید'].forEach((h) => {
          const th = document.createElement('th');
          th.textContent = h;
          trH.appendChild(th);
        });
        thead.appendChild(trH);
        tbl.appendChild(thead);

        const tbody = document.createElement('tbody');
        plan.rows.forEach((r, idx) => {
          const tr = document.createElement('tr');
          const tdIdx = document.createElement('td');
          tdIdx.textContent = String(idx + 1);
          const tdName = document.createElement('td');
          tdName.textContent = r.fullName;
          const tdState = document.createElement('td');
          tdState.textContent = r.note;
          const tdOld = document.createElement('td');
          tdOld.className = 'score-cell';
          tdOld.textContent = r.oldValue === null || r.oldValue === undefined ? '—' : String(r.oldValue);
          const tdNew = document.createElement('td');
          tdNew.className = `score-cell${r.changed ? ' score-new' : ''}`;
          tdNew.textContent = r.newValue === null || r.newValue === undefined ? '—' : String(r.newValue);

          tr.appendChild(tdIdx);
          tr.appendChild(tdName);
          tr.appendChild(tdState);
          tr.appendChild(tdOld);
          tr.appendChild(tdNew);
          tbody.appendChild(tr);
        });
        tbl.appendChild(tbody);
        wrap.appendChild(tbl);
        details.appendChild(wrap);
      }

      els.entryPreviewList.appendChild(details);
    }
  }

  async function generatePlansForSelection(selectedGroups, selectedPeriods, cfg) {
    const tasks = [];
    for (const cg of selectedGroups) {
      for (const periodKey of selectedPeriods) {
        tasks.push({ cg, periodKey });
      }
    }

    const plans = [];
    for (let i = 0; i < tasks.length; i++) {
      if (state.entryStopRequested) break;
      const { cg, periodKey } = tasks[i];
      const pLabel = PERIOD_LABELS[periodKey] || periodKey;
      setEntryProgress(i, tasks.length, `${formatCourseGroupLabel(cg)} (${pLabel})`);

      if (cg.isPoodemani) {
        plans.push({ courseGroup: cg, periodKey, skipped: true, skipReason: 'پودمانی (ویژه هنرآموزان)', updatedCount: 0, totalRows: 0, sumScore: 0, average: 0, scoreMapByRowId: {}, rows: [] });
        continue;
      }

      if (!cg.allowedPeriods.includes(periodKey)) {
        plans.push({ courseGroup: cg, periodKey, skipped: true, skipReason: `فاقد نمره «${pLabel}» در سیدا`, updatedCount: 0, totalRows: 0, sumScore: 0, average: 0, scoreMapByRowId: {}, rows: [] });
        continue;
      }

      if (periodKey === 'nimeh2' && cg.nimeh2LockedFinal) {
        plans.push({ courseGroup: cg, periodKey, skipped: true, skipReason: 'درس نهایی قفل‌شده', updatedCount: 0, totalRows: 0, sumScore: 0, average: 0, scoreMapByRowId: {}, rows: [] });
        continue;
      }

      const periodTypeId = { mostamar1: 1, nimeh1: 2, mostamar2: 3, nimeh2: 4, shahrivar: 5 }[periodKey];
      if (cg.delegatedPeriodId && cg.delegatedPeriodId !== periodTypeId) {
        plans.push({ courseGroup: cg, periodKey, skipped: true, skipReason: 'عدم تفویض اختیار در این نوبت', updatedCount: 0, totalRows: 0, sumScore: 0, average: 0, scoreMapByRowId: {}, rows: [] });
        continue;
      }

      const inspected = await callScoreBridge('INSPECT_COURSE_PERIOD', { courseGroup: cg, periodKey, includeWindow: false });

      if (inspected.approval && inspected.approval.locked) {
        plans.push({ courseGroup: cg, periodKey, skipped: true, skipReason: `قفل تأیید نهایی (${inspected.approval.statusTitle || 'تأییدشده'})`, updatedCount: 0, totalRows: inspected.totalRows, sumScore: 0, average: 0, scoreMapByRowId: {}, rows: [] });
        continue;
      }

      const targetStudents = inspected.students.filter((st) => {
        if (!st.editable) return false;
        if (cfg.policy === 'overwriteAll') return true;
        return st.status === 'missing';
      });

      if (targetStudents.length === 0) {
        plans.push({
          courseGroup: cg,
          periodKey,
          skipped: true,
          skipReason: cfg.policy === 'missingOnly' ? 'همه دانش‌آموزان نمره دارند' : 'دانش‌آموز فعالی یافت نشد',
          updatedCount: 0,
          totalRows: inspected.totalRows,
          sumScore: 0,
          average: 0,
          scoreMapByRowId: {},
          rows: []
        });
        continue;
      }

      const generated = Engine.generateScores(targetStudents.length, cfg);
      const scoreMapByRowId = {};
      targetStudents.forEach((st, idx) => {
        scoreMapByRowId[String(st.id)] = generated.scores[idx];
      });

      const finalValuesForSum = [];
      const previewRows = inspected.students.map((st) => {
        const key = String(st.id);
        const changed = Object.prototype.hasOwnProperty.call(scoreMapByRowId, key);
        const newVal = changed ? scoreMapByRowId[key] : st.currentValue;
        if (st.status !== 'inactive' && st.preservedCode === null) {
          finalValuesForSum.push(newVal);
        }
        return {
          id: st.id,
          fullName: st.fullName,
          note: changed ? 'جدید' : st.reason,
          oldValue: st.currentValue,
          newValue: newVal,
          changed
        };
      });

      const sumStats = Engine.computeSidaSum(finalValuesForSum);

      plans.push({
        courseGroup: cg,
        periodKey,
        skipped: false,
        skipReason: '',
        statusLabel: 'آماده ثبت',
        updatedCount: targetStudents.length,
        totalRows: inspected.totalRows,
        sumScore: sumStats.sum,
        average: sumStats.average,
        scoreMapByRowId,
        rows: previewRows
      });

      await sleep(100);
    }

    setEntryProgress(tasks.length, tasks.length, 'انجام شد');
    return plans;
  }

  function validateEntryInputs() {
    if (state.courseGroups.length === 0) {
      panel.appendLog('warn', 'ابتدا روی «همگام‌سازی» بزنید.');
      panel.setLogVisible(true);
      return null;
    }
    const selectedGroups = state.courseGroups.filter((cg) => state.entrySelectedIds.has(cg.id) && !cg.isPoodemani);
    if (selectedGroups.length === 0) {
      panel.appendLog('warn', 'حداقل یک کلاس یا درس انتخاب کنید.');
      panel.setLogVisible(true);
      return null;
    }
    const selectedPeriods = getSelectedPeriods('tEntryPeriod');
    if (selectedPeriods.length === 0) {
      panel.appendLog('warn', 'حداقل یک دوره انتخاب کنید.');
      panel.setLogVisible(true);
      return null;
    }
    const cfg = getScoreConfigFromUi();
    if (!cfg.ok) {
      panel.appendLog('error', cfg.error);
      panel.setLogVisible(true);
      return null;
    }
    return { selectedGroups, selectedPeriods, cfg };
  }

  async function handlePreviewScores() {
    if (state.entryRunning) return;
    const valid = validateEntryInputs();
    if (!valid) return;

    state.entryRunning = true;
    state.entryStopRequested = false;
    els.previewScoresBtn.disabled = true;
    els.applyScoresBtn.disabled = true;
    els.stopEntryBtn.classList.remove('hidden');
    setBadge(els.entryExecState, 'running', 'پیش‌نمایش...');

    try {
      const { selectedGroups, selectedPeriods, cfg } = valid;
      panel.appendLog('info', `محاسبه پیش‌نمایش برای ${selectedGroups.length} درس در ${selectedPeriods.length} دوره...`);
      const plans = await generatePlansForSelection(selectedGroups, selectedPeriods, cfg);
      const signature = buildSelectionSignature(selectedGroups.map((g) => g.id), selectedPeriods, cfg);
      state.lastPreview = { signature, plans };
      renderPreviewCards(plans, false);
      setBadge(els.entryExecState, 'done', 'آماده ثبت');
      panel.appendLog('success', 'پیش‌نمایش و مجموع نمرات آماده شد.');
    } catch (err) {
      setBadge(els.entryExecState, 'error', 'خطا');
      panel.appendLog('error', `خطا در پیش‌نمایش: ${err?.message || String(err)}`);
    } finally {
      state.entryRunning = false;
      els.previewScoresBtn.disabled = false;
      els.applyScoresBtn.disabled = false;
      els.stopEntryBtn.classList.add('hidden');
    }
  }

  async function handleApplyScores() {
    if (state.entryRunning) return;
    const valid = validateEntryInputs();
    if (!valid) return;

    const { selectedGroups, selectedPeriods, cfg } = valid;
    const dryRun = panel.isDryRun();

    if (!dryRun) {
      const ok = window.confirm(
        `ثبت واقعی نمرات برای ${selectedGroups.length} کلاس/درس و ${selectedPeriods.length} دوره در سامانه سیدا انجام شود؟`
      );
      if (!ok) {
        panel.appendLog('info', 'ثبت نمرات لغو شد.');
        return;
      }
    }

    state.entryRunning = true;
    state.entryStopRequested = false;
    els.previewScoresBtn.disabled = true;
    els.applyScoresBtn.disabled = true;
    els.stopEntryBtn.classList.remove('hidden');
    setBadge(els.entryExecState, 'running', dryRun ? 'شبیه‌سازی...' : 'در حال ثبت...');

    try {
      const sig = buildSelectionSignature(selectedGroups.map((g) => g.id), selectedPeriods, cfg);
      const plans =
        state.lastPreview && state.lastPreview.signature === sig
          ? state.lastPreview.plans
          : await generatePlansForSelection(selectedGroups, selectedPeriods, cfg);

      const executable = plans.filter((p) => !p.skipped && p.updatedCount > 0);
      let successCount = 0;
      let failCount = 0;

      for (let i = 0; i < executable.length; i++) {
        if (state.entryStopRequested) {
          panel.appendLog('warn', 'ثبت نمرات متوقف شد.');
          break;
        }

        const plan = executable[i];
        const pLabel = PERIOD_LABELS[plan.periodKey] || plan.periodKey;
        const label = `${formatCourseGroupLabel(plan.courseGroup)} (${pLabel})`;
        setEntryProgress(i, executable.length, `${dryRun ? 'شبیه‌سازی' : 'ثبت'}: ${label}`);

        try {
          const res = await callScoreBridge('SAVE_COURSE_SCORES', {
            courseGroup: plan.courseGroup,
            periodKey: plan.periodKey,
            scoreMapByRowId: plan.scoreMapByRowId,
            dryRun
          });

          if (res.skipped) {
            plan.skipped = true;
            plan.skipReason = res.reason || 'رد شد';
            panel.appendLog('warn', `${label}: ${plan.skipReason}`);
          } else {
            successCount++;
            plan.sumScore = res.sumScore;
            plan.average = res.average;
            plan.statusLabel = dryRun ? 'شبیه‌سازی موفق' : 'ثبت شد';
            panel.appendLog(
              'success',
              `${dryRun ? '[آزمایشی] ' : ''}${label} — ${res.updatedCount} نمره · مجموع ${res.sumScore} · میانگین ${res.average}`
            );
            if (Array.isArray(res.serverMessages) && res.serverMessages.length > 0) {
              panel.appendLog('warn', `پیام سیدا (${label}): ${res.serverMessages.join(' | ')}`);
            }
          }
        } catch (err) {
          failCount++;
          plan.skipped = true;
          plan.skipReason = err?.message || String(err);
          panel.appendLog('error', `خطا در ${label}: ${plan.skipReason}`);
        }

        await sleep(dryRun ? 100 : 320);
      }

      setEntryProgress(executable.length, executable.length, dryRun ? 'شبیه‌سازی کامل شد' : 'ثبت کامل شد');
      renderPreviewCards(plans, true);
      state.lastPreview = null;

      setBadge(
        els.entryExecState,
        failCount === 0 ? 'done' : 'error',
        failCount === 0 ? (dryRun ? 'شبیه‌سازی موفق' : 'ثبت موفق') : `${successCount} موفق / ${failCount} خطا`
      );
      panel.appendLog(failCount === 0 ? 'success' : 'warn', `پایان ثبت نمرات: ${successCount} موفق، ${failCount} خطا.`);
    } catch (err) {
      setBadge(els.entryExecState, 'error', 'خطا');
      panel.appendLog('error', `خطا: ${err?.message || String(err)}`);
    } finally {
      state.entryRunning = false;
      els.previewScoresBtn.disabled = false;
      els.applyScoresBtn.disabled = false;
      els.stopEntryBtn.classList.add('hidden');
    }
  }

  /* ===================== TAB T2: TEACHER SCORE CHECKER ===================== */

  function setCheckProgress(done, total, text) {
    els.checkProgressWrap.classList.remove('hidden');
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    els.checkProgressText.textContent = text;
    els.checkProgressPct.textContent = `${pct}%`;
    els.checkProgressBar.style.width = `${pct}%`;
  }

  function renderCheckErrorsTable(errors) {
    els.checkErrorTbody.innerHTML = '';
    if (errors.length === 0) {
      els.checkErrorTableWrap.classList.add('hidden');
      els.checkSuccessBanner.classList.remove('hidden');
      return;
    }

    els.checkSuccessBanner.classList.add('hidden');
    els.checkErrorTableWrap.classList.remove('hidden');

    errors.forEach((err, idx) => {
      const tr = document.createElement('tr');
      const cells = [
        String(idx + 1),
        err.courseLabel,
        err.periodLabel,
        err.studentName,
        String(err.studentId || ''),
        err.errorText
      ];
      cells.forEach((val, colIdx) => {
        const td = document.createElement('td');
        if (colIdx === 5) td.className = 'score-missing';
        td.textContent = val;
        tr.appendChild(td);
      });
      els.checkErrorTbody.appendChild(tr);
    });
  }

  async function handleRunCheck() {
    if (state.checkRunning) return;
    if (state.courseGroups.length === 0) {
      panel.appendLog('warn', 'ابتدا روی «همگام‌سازی» بزنید.');
      panel.setLogVisible(true);
      return;
    }

    const selectedGroups = state.courseGroups.filter((cg) => state.checkSelectedIds.has(cg.id) && !cg.isPoodemani);
    if (selectedGroups.length === 0) {
      panel.appendLog('warn', 'حداقل یک کلاس یا درس انتخاب کنید.');
      panel.setLogVisible(true);
      return;
    }

    const selectedPeriods = getSelectedPeriods('tCheckPeriod');
    if (selectedPeriods.length === 0) {
      panel.appendLog('warn', 'حداقل یک دوره انتخاب کنید.');
      panel.setLogVisible(true);
      return;
    }

    const checkMissing = Boolean(els.chkMissingOpt.checked);
    const checkZero = Boolean(els.chkZeroOpt.checked);
    const checkDecimal = Boolean(els.chkDecimalOpt.checked);

    if (!checkMissing && !checkZero && !checkDecimal) {
      panel.appendLog('warn', 'حداقل یکی از موارد خطا را انتخاب کنید.');
      panel.setLogVisible(true);
      return;
    }

    state.checkRunning = true;
    state.checkStopRequested = false;
    state.lastCheckErrors = [];
    els.runCheckBtn.disabled = true;
    els.exportCheckCsvBtn.disabled = true;
    els.stopCheckBtn.classList.remove('hidden');
    els.checkResultsCard.classList.remove('hidden');
    setBadge(els.checkResultState, 'running', 'در حال بررسی...');

    const tasks = [];
    for (const cg of selectedGroups) {
      for (const periodKey of selectedPeriods) {
        if (cg.allowedPeriods.includes(periodKey)) {
          tasks.push({ cg, periodKey });
        }
      }
    }

    let checkedTasks = 0;
    let totalActiveStudents = 0;
    let cleanTasks = 0;
    const errors = [];

    panel.appendLog('info', `بررسی نمرات ${tasks.length} کلاس و دوره آغاز شد...`);

    try {
      for (let i = 0; i < tasks.length; i++) {
        if (state.checkStopRequested) {
          panel.appendLog('warn', 'بررسی نمرات متوقف شد.');
          break;
        }

        const { cg, periodKey } = tasks[i];
        const pLabel = PERIOD_LABELS[periodKey] || periodKey;
        const cLabel = formatCourseGroupLabel(cg);
        setCheckProgress(i, tasks.length, `${cLabel} (${pLabel})`);

        try {
          const inspected = await callScoreBridge('INSPECT_COURSE_PERIOD', { courseGroup: cg, periodKey, includeWindow: false });
          checkedTasks++;
          let taskHasError = false;

          for (const st of inspected.students) {
            if (st.status === 'inactive' || st.status === 'absent' || st.status === 'jari' || st.status === 'special_code') {
              continue;
            }
            totalActiveStudents++;

            let errorText = null;
            if (checkMissing && st.status === 'missing') errorText = 'بدون نمره';
            else if (checkZero && st.status === 'zero') errorText = 'نمره صفر';
            else if (checkDecimal && st.status === 'decimal') errorText = st.reason || 'نمره اعشاری';

            if (errorText) {
              taskHasError = true;
              errors.push({
                gradeTitle: cg.gradeTypeTitle,
                classRoomTitle: cg.classRoomTitle,
                courseTitle: cg.title,
                courseId: cg.courseId,
                courseLabel: cLabel,
                periodLabel: pLabel,
                studentName: st.fullName,
                studentId: st.studentId,
                errorText,
                currentValue: st.currentValue === null || st.currentValue === undefined ? '' : String(st.currentValue)
              });
            }
          }

          if (!taskHasError) cleanTasks++;
        } catch (err) {
          panel.appendLog('error', `خطا در بررسی ${cLabel}: ${err?.message || String(err)}`);
        }

        els.chkStatTasks.textContent = String(checkedTasks);
        els.chkStatStudents.textContent = String(totalActiveStudents);
        els.chkStatErrors.textContent = String(errors.length);
        els.chkStatClean.textContent = String(cleanTasks);
        renderCheckErrorsTable(errors);

        await sleep(100);
      }

      state.lastCheckErrors = errors;
      setCheckProgress(tasks.length, tasks.length, 'بررسی کامل شد');
      els.exportCheckCsvBtn.disabled = errors.length === 0;

      if (errors.length === 0) {
        setBadge(els.checkResultState, 'done', 'کامل');
        panel.appendLog('success', `بررسی کامل شد: بدون خطا (${checkedTasks} مورد، ${totalActiveStudents} دانش‌آموز).`);
      } else {
        setBadge(els.checkResultState, 'error', `${errors.length} خطا`);
        panel.appendLog('warn', `بررسی کامل شد: ${errors.length} خطا یافت شد.`);
      }
    } catch (err) {
      setBadge(els.checkResultState, 'error', 'خطا');
      panel.appendLog('error', `خطا در بررسی نمرات: ${err?.message || String(err)}`);
    } finally {
      state.checkRunning = false;
      els.runCheckBtn.disabled = false;
      els.stopCheckBtn.classList.add('hidden');
    }
  }

  function handleExportCheckCsv() {
    if (!state.lastCheckErrors.length) return;
    const headers = ['ردیف', 'پایه', 'کلاس', 'کد درس', 'نام درس', 'دوره', 'دانش‌آموز', 'کد دانش‌آموز', 'خطا', 'مقدار'];
    const rows = state.lastCheckErrors.map((e, i) => [
      i + 1,
      e.gradeTitle,
      e.classRoomTitle,
      e.courseId,
      e.courseTitle,
      e.periodLabel,
      e.studentName,
      e.studentId,
      e.errorText,
      e.currentValue
    ]);
    const csv = Engine.buildUtf8BomCsv(headers, rows);
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    panel.downloadRawFile(`sidadesk-teacher-scores-${stamp}.csv`, csv, 'text/csv;charset=utf-8');
    panel.appendLog('success', `فایل خروجی اکسل با ${rows.length} خطا ذخیره شد.`);
  }

  /* ===================== WIRE EVENTS ===================== */

  if (els.entrySearchInput) els.entrySearchInput.addEventListener('input', renderEntryList);
  if (els.entryGradeFilter) els.entryGradeFilter.addEventListener('change', renderEntryList);
  if (els.entryMasterCheck) {
    els.entryMasterCheck.addEventListener('change', () => {
      const visible = getFilteredCourseGroups(els.entrySearchInput.value, els.entryGradeFilter.value).filter((g) => !g.isPoodemani);
      if (els.entryMasterCheck.checked) visible.forEach((g) => state.entrySelectedIds.add(g.id));
      else visible.forEach((g) => state.entrySelectedIds.delete(g.id));
      invalidatePreview();
      renderEntryList();
    });
  }

  document.querySelectorAll('input[name="tEntryPeriod"]').forEach((el) => {
    el.addEventListener('change', invalidatePreview);
  });

  document.querySelectorAll('input[name="tScoreMode"]').forEach((r) => {
    r.addEventListener('change', () => {
      const isFixed = document.querySelector('input[name="tScoreMode"]:checked')?.value === 'fixed';
      els.fixedConfigBox.classList.toggle('hidden', !isFixed);
      els.randomConfigBox.classList.toggle('hidden', isFixed);
      invalidatePreview();
      getScoreConfigFromUi();
    });
  });

  document.querySelectorAll('input[name="tApplyPolicy"]').forEach((r) => {
    r.addEventListener('change', invalidatePreview);
  });

  [els.minScoreInput, els.maxScoreInput, els.targetAvgInput, els.fixedScoreInput].forEach((inp) => {
    if (!inp) return;
    inp.addEventListener('input', () => {
      invalidatePreview();
      getScoreConfigFromUi();
    });
  });

  if (els.previewScoresBtn) els.previewScoresBtn.addEventListener('click', handlePreviewScores);
  if (els.regeneratePreviewBtn) {
    els.regeneratePreviewBtn.addEventListener('click', () => {
      invalidatePreview();
      handlePreviewScores();
    });
  }
  if (els.applyScoresBtn) els.applyScoresBtn.addEventListener('click', handleApplyScores);
  if (els.stopEntryBtn) {
    els.stopEntryBtn.addEventListener('click', () => {
      state.entryStopRequested = true;
      panel.appendLog('warn', 'درخواست توقف ثبت نمرات ارسال شد...');
    });
  }

  if (els.checkSearchInput) els.checkSearchInput.addEventListener('input', renderCheckList);
  if (els.checkGradeFilter) els.checkGradeFilter.addEventListener('change', renderCheckList);
  if (els.checkMasterCheck) {
    els.checkMasterCheck.addEventListener('change', () => {
      const visible = getFilteredCourseGroups(els.checkSearchInput.value, els.checkGradeFilter.value).filter((g) => !g.isPoodemani);
      if (els.checkMasterCheck.checked) visible.forEach((g) => state.checkSelectedIds.add(g.id));
      else visible.forEach((g) => state.checkSelectedIds.delete(g.id));
      renderCheckList();
    });
  }

  if (els.runCheckBtn) els.runCheckBtn.addEventListener('click', handleRunCheck);
  if (els.stopCheckBtn) {
    els.stopCheckBtn.addEventListener('click', () => {
      state.checkStopRequested = true;
      panel.appendLog('warn', 'درخواست توقف بررسی نمرات ارسال شد...');
    });
  }
  if (els.exportCheckCsvBtn) els.exportCheckCsvBtn.addEventListener('click', handleExportCheckCsv);

  // Sync with global Dry-Run switch
  panel.onDryRunChanged(syncDryRunButtons);

  // Expose Teacher Module API to Core Controller
  window.SidaDeskTeacher = {
    loadTeacherContext,
    getSyncBarSummary,
    isLoaded: () => state.loaded
  };
})();
