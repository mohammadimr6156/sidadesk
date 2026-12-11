/**
 * SidaDesk — Unified Core Controller (v2.4)
 * Author: Mohammadrasoul Mohammadi (mohammadimr6156)
 *
 * Manages:
 * - Minimalist 3-column RTL header + unified Global Dry-Run Switch (controls all write tabs across both roles)
 * - Silent automatic Sida tab discovery (no manual tab dropdown clutter)
 * - Dual-Role Workspace Switcher:
 *     * Manager Role ("مدیریت مدرسه"): 6 executive tabs
 *     * Teacher Role ("پنل دبیر"): 2 score entry & check tabs
 * - Bottom Collapsible Live Activity Log Drawer with unread badge
 * - Single Unified School Data Store + Standardized formatters + Tri-State Master Checkbox helper
 * - Shared 3-dot overflow tools: Read-Only Scanner, Custom Excel Automator, About
 */
(function () {
  'use strict';

  const DEFAULT_DELAY_MS = 1500;
  const STORAGE_KEY_DELAY = 'sd_sida_delay_ms';
  const STORAGE_KEY_BLUEPRINT = 'sd_sida_blueprint_v16';
  const STORAGE_KEY_ROLE = 'sd_active_role_v16';
  const STORAGE_KEY_STATIC_DB = 'sd_static_tables_db_v19';

  const urlParams = new URLSearchParams(window.location.search);
  const isFullPageMode = urlParams.get('mode') === 'full';
  let linkedTargetTabId = urlParams.get('targetTabId') ? parseInt(urlParams.get('targetTabId'), 10) : null;

  const els = {
    connectionStatus: document.getElementById('connectionStatus'),
    connectionStatusText: document.getElementById('connectionStatusText'),
    openFullPageBtn: document.getElementById('openFullPageBtn'),
    moreMenuBtn: document.getElementById('moreMenuBtn'),
    moreMenuDropdown: document.getElementById('moreMenuDropdown'),
    roleToggleLabel: document.getElementById('roleToggleLabel'),
    roleToggleCheck: document.getElementById('roleToggleCheck'),
    roleToggleText: document.getElementById('roleToggleText'),
    roleToggleSub: document.getElementById('roleToggleSub'),
    syncStaticTablesBtn: document.getElementById('syncStaticTablesBtn'),
    syncStaticTablesTitle: document.getElementById('syncStaticTablesTitle'),
    syncStaticTablesSub: document.getElementById('syncStaticTablesSub'),

    // Global Top Dry-Run Switch
    globalDryRunCheck: document.getElementById('globalDryRunCheck'),
    dryRunSwitchLabel: document.getElementById('dryRunSwitchLabel'),
    dryRunSwitchText: document.getElementById('dryRunSwitchText'),

    // Balanced Sync Bar
    syncBarAvatar: document.getElementById('syncBarAvatar'),
    globalLoadSchoolBtn: document.getElementById('globalLoadSchoolBtn'),
    globalLoadBtnText: document.getElementById('globalLoadBtnText'),
    globalSchoolTitle: document.getElementById('globalSchoolTitle'),
    globalYearBadge: document.getElementById('globalYearBadge'),
    globalSchoolCounts: document.getElementById('globalSchoolCounts'),

    // Tab Navs
    managerTabsNav: document.getElementById('managerTabsNav'),
    teacherTabsNav: document.getElementById('teacherTabsNav'),

    // Manager 6 Main Tabs
    tabBtnClassCourses: document.getElementById('tabBtnClassCourses'),
    tabBtnTeachers: document.getElementById('tabBtnTeachers'),
    tabBtnSmartUnit: document.getElementById('tabBtnSmartUnit'),
    tabBtnManageCourse: document.getElementById('tabBtnManageCourse'),
    tabBtnScores: document.getElementById('tabBtnScores'),
    tabBtnHealth: document.getElementById('tabBtnHealth'),

    // Teacher 2 Main Tabs
    tabBtnTeacherEntry: document.getElementById('tabBtnTeacherEntry'),
    tabBtnTeacherCheck: document.getElementById('tabBtnTeacherCheck'),

    // Panels (6 Manager + 2 Teacher + 3 Extra)
    tabPanelClassCourses: document.getElementById('tabPanelClassCourses'),
    tabPanelTeachers: document.getElementById('tabPanelTeachers'),
    tabPanelSmartUnit: document.getElementById('tabPanelSmartUnit'),
    tabPanelManageCourse: document.getElementById('tabPanelManageCourse'),
    tabPanelScores: document.getElementById('tabPanelScores'),
    tabPanelHealth: document.getElementById('tabPanelHealth'),
    tabPanelTeacherEntry: document.getElementById('tabPanelTeacherEntry'),
    tabPanelTeacherCheck: document.getElementById('tabPanelTeacherCheck'),
    tabPanelScanner: document.getElementById('tabPanelScanner'),
    tabPanelAutomator: document.getElementById('tabPanelAutomator'),
    tabPanelAbout: document.getElementById('tabPanelAbout'),

    extraViewBanner: document.getElementById('extraViewBanner'),
    extraViewTitle: document.getElementById('extraViewTitle'),
    extraViewBackBtn: document.getElementById('extraViewBackBtn'),

    // Bottom Collapsible Log Drawer
    toggleLogDrawerBtn: document.getElementById('toggleLogDrawerBtn'),
    logDrawerBody: document.getElementById('logDrawerBody'),
    logUnreadBadge: document.getElementById('logUnreadBadge'),
    logContainer: document.getElementById('logContainer'),
    exportErrorsBtn: document.getElementById('exportErrorsBtn'),
    clearLogBtn: document.getElementById('clearLogBtn'),

    // Scanner elements
    scanStateBadge: document.getElementById('scanStateBadge'),
    scanDelayInput: document.getElementById('scanDelayInput'),
    scanMaxPagesInput: document.getElementById('scanMaxPagesInput'),
    startFullScanBtn: document.getElementById('startFullScanBtn'),
    pauseScanBtn: document.getElementById('pauseScanBtn'),
    stopScanBtn: document.getElementById('stopScanBtn'),
    scanCurrentPageBtn: document.getElementById('scanCurrentPageBtn'),
    scanStatPages: document.getElementById('scanStatPages'),
    scanStatMenus: document.getElementById('scanStatMenus'),
    scanStatControls: document.getElementById('scanStatControls'),
    scanStatTables: document.getElementById('scanStatTables'),
    scanStatApis: document.getElementById('scanStatApis'),
    scanStatBlocked: document.getElementById('scanStatBlocked'),
    exportBlueprintBtn: document.getElementById('exportBlueprintBtn'),
    resetBlueprintBtn: document.getElementById('resetBlueprintBtn'),

    // Custom Excel Automator elements
    dropZone: document.getElementById('dropZone'),
    fileInput: document.getElementById('fileInput'),
    filePreview: document.getElementById('filePreview'),
    fileNameValue: document.getElementById('fileNameValue'),
    rowCountBadge: document.getElementById('rowCountBadge'),
    columnsList: document.getElementById('columnsList'),
    columnWarning: document.getElementById('columnWarning'),
    delayInput: document.getElementById('delayInput'),
    runStateBadge: document.getElementById('runStateBadge'),
    startBtn: document.getElementById('startBtn'),
    pauseBtn: document.getElementById('pauseBtn'),
    stopBtn: document.getElementById('stopBtn'),
    progressPercent: document.getElementById('progressPercent'),
    progressBarTrack: document.getElementById('progressBarTrack'),
    progressBarFill: document.getElementById('progressBarFill'),
    statTotal: document.getElementById('statTotal'),
    statSuccess: document.getElementById('statSuccess'),
    statError: document.getElementById('statError'),
    statRemaining: document.getElementById('statRemaining'),
    pickerBtn: document.getElementById('pickerBtn'),
    pickerResultBox: document.getElementById('pickerResultBox'),
    pickerMeta: document.getElementById('pickerMeta'),
    pickerSelectorOutput: document.getElementById('pickerSelectorOutput'),
    copySelectorBtn: document.getElementById('copySelectorBtn')
  };

  /* ===================== SVG ICON HELPER (ZERO EMOJIS) ===================== */

  const SVG_ICONS = {
    lock: '<svg class="ic ic-xs" viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
    warn: '<svg class="ic ic-xs" viewBox="0 0 24 24"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/></svg>',
    check: '<svg class="ic ic-xs" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></svg>',
    user: '<svg class="ic ic-xs" viewBox="0 0 24 24"><path d="M20 21a8 8 0 0 0-16 0"/><circle cx="12" cy="8" r="4"/></svg>',
    info: '<svg class="ic ic-xs" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/></svg>',
    x: '<svg class="ic ic-xs" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>',
    swap: '<svg class="ic ic-xs" viewBox="0 0 24 24"><path d="M16 3l4 4-4 4"/><path d="M20 7H4"/><path d="M8 21l-4-4 4-4"/><path d="M4 17h16"/></svg>',
    spark: '<svg class="ic ic-xs" viewBox="0 0 24 24"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/></svg>',
    school: '<svg class="ic" viewBox="0 0 24 24"><path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/></svg>',
    teacher: '<svg class="ic" viewBox="0 0 24 24"><path d="M20 21a8 8 0 0 0-16 0"/><circle cx="12" cy="8" r="4"/></svg>'
  };

  function svgIcon(name) {
    return SVG_ICONS[name] || '';
  }

  /* ===================== SHARED SCHOOL STORE ===================== */

  const schoolStore = {
    loaded: false,
    staticDb: null,
    userContext: {},
    gradeTypes: [],
    groupTypes: [],
    personelTypes: [],
    classRooms: [],
    students: [],
    allCourseGroups: [],
    hasScoreClassWhitelist: false,
    poodemaniCourseGroupIds: [],
    teachers: [],
    listeners: []
  };

  function notifySchoolListeners() {
    for (const cb of schoolStore.listeners) {
      try {
        cb(schoolStore);
      } catch (_) {}
    }
  }

  /* ===================== GLOBAL DRY-RUN SWITCH ===================== */

  const dryRunListeners = [];

  function isDryRun() {
    return Boolean(els.globalDryRunCheck?.checked);
  }

  function syncGlobalDryRunUi() {
    const dry = isDryRun();
    if (els.dryRunSwitchLabel) {
      els.dryRunSwitchLabel.classList.toggle('is-dryrun', dry);
      els.dryRunSwitchLabel.classList.toggle('is-live', !dry);
      els.dryRunSwitchLabel.title = dry
        ? 'حالت آزمایشی فعال است: فقط شبیه‌سازی؛ بدون ثبت واقعی در سیدا'
        : 'حالت ثبت واقعی فعال است: تغییرات مستقیماً در سیدا ذخیره می‌شوند';
    }
    if (els.dryRunSwitchText) {
      els.dryRunSwitchText.textContent = dry ? 'آزمایشی' : 'ثبت واقعی';
    }
    for (const cb of dryRunListeners) {
      try {
        cb(dry);
      } catch (_) {}
    }
  }

  function onDryRunChanged(cb) {
    if (typeof cb !== 'function') return;
    dryRunListeners.push(cb);
    try {
      cb(isDryRun());
    } catch (_) {}
  }

  /* ===================== FORMATTING & MASTER CHECKBOX HELPERS ===================== */

  function gradeTitle(gid) {
    const g = schoolStore.gradeTypes.find((x) => Number(x.id ?? x.value) === Number(gid));
    return g ? g.title || g.text || String(gid) : String(gid || '');
  }

  function formatClassFullName(cls) {
    if (!cls) return '-';
    const g = cls.gradeTypeTitle || (cls.gradeTypeId ? gradeTitle(cls.gradeTypeId) : '');
    const major = cls.majorTitle || cls.fieldTitle || '';
    const code = cls.officialMajorId || cls.classRoomCode || cls.code || cls.id || '';
    const clsNum = cls.classRoomCode || cls.code || cls.title || '';

    const baseParts = [g, major].filter(Boolean).join(' ').trim() || cls.title || cls.name || `کلاس ${cls.id}`;
    const extraNum = clsNum && !baseParts.includes(String(clsNum)) && String(clsNum) !== String(code) ? ` - ${clsNum}` : '';
    return code ? `${baseParts}${extraNum} (${code})` : `${baseParts}${extraNum}`;
  }

  function formatCourseFullName(course) {
    if (!course) return '-';
    const name = course.title || course.courseTitle || course.courseName || 'درس';
    const code = course.officialCourseId || course.courseCode || course.courseId || course.id || '';
    return code && !String(name).includes(String(code)) ? `${name} (${code})` : name;
  }

  function findClassForCourseGroup(cg) {
    if (!cg) return null;
    if (cg.classRoomId) {
      const byId = schoolStore.classRooms.find((c) => Number(c.id) === Number(cg.classRoomId));
      if (byId) return byId;
    }
    const gCode = String(cg.groupCode || '');
    if (gCode) {
      const byCode = schoolStore.classRooms.find(
        (c) =>
          (String(c.classRoomCode || c.code || '') === gCode ||
            (cg.compelexTitle && String(cg.compelexTitle).includes(String(c.classRoomCode || c.code || '___')))) &&
          (!cg.gradeTypeId || Number(c.gradeTypeId) === Number(cg.gradeTypeId))
      );
      if (byCode) return byCode;
    }
    return null;
  }

  function formatCourseWithClass(cg) {
    const courseLabel = formatCourseFullName(cg);
    const cls = findClassForCourseGroup(cg);
    const classLabel = cls
      ? formatClassFullName(cls)
      : [cg.gradeTypeId ? gradeTitle(cg.gradeTypeId) : '', cg.compelexTitle || cg.groupCode || ''].filter(Boolean).join(' ');
    return classLabel ? `${courseLabel} — ${classLabel}` : courseLabel;
  }

  function cgTeacherDisplay(cg) {
    return `${cg.name || cg.personelFirstName || ''} ${cg.lName || cg.personelLastName || ''}`.trim();
  }

  function cgHasTeacher(cg) {
    return Boolean(cg.personelId || cg.schoolPersonelId || cg.SchoolPersonelId || cgTeacherDisplay(cg));
  }

  function studentName(s) {
    return `${s.studentFirstName || s.firstName || ''} ${s.studentLastName || s.lastName || ''}`.trim() || String(s.studentId);
  }

  function teacherName(t) {
    return `${t.personelFirstName || t.name || ''} ${t.personelLastName || t.lName || ''}`.trim() || String(t.personelId || t.id);
  }

  function syncMasterCheckbox(masterEl, visibleIds, selectedSet) {
    if (!masterEl) return;
    if (!visibleIds || visibleIds.length === 0) {
      masterEl.checked = false;
      masterEl.indeterminate = false;
      masterEl.disabled = true;
      return;
    }
    masterEl.disabled = false;
    let checkedCount = 0;
    for (const id of visibleIds) {
      if (selectedSet.has(id)) checkedCount++;
    }
    if (checkedCount === 0) {
      masterEl.checked = false;
      masterEl.indeterminate = false;
    } else if (checkedCount === visibleIds.length) {
      masterEl.checked = true;
      masterEl.indeterminate = false;
    } else {
      masterEl.checked = false;
      masterEl.indeterminate = true;
    }
  }

  /* ===================== SYNC BAR & ROLE SWITCHER ===================== */

  let activeRole = 'manager'; // 'manager' | 'teacher'
  let lastManagerTab = 'classCourses';
  let lastTeacherTab = 'teacherEntry';
  let logVisible = false;
  let unreadLogCount = 0;

  const MANAGER_TABS = [
    { name: 'classCourses', btn: els.tabBtnClassCourses, panel: els.tabPanelClassCourses },
    { name: 'teachers', btn: els.tabBtnTeachers, panel: els.tabPanelTeachers },
    { name: 'smartUnit', btn: els.tabBtnSmartUnit, panel: els.tabPanelSmartUnit },
    { name: 'manageCourse', btn: els.tabBtnManageCourse, panel: els.tabPanelManageCourse },
    { name: 'scores', btn: els.tabBtnScores, panel: els.tabPanelScores },
    { name: 'health', btn: els.tabBtnHealth, panel: els.tabPanelHealth }
  ];

  const TEACHER_TABS = [
    { name: 'teacherEntry', btn: els.tabBtnTeacherEntry, panel: els.tabPanelTeacherEntry },
    { name: 'teacherCheck', btn: els.tabBtnTeacherCheck, panel: els.tabPanelTeacherCheck }
  ];

  const EXTRA_VIEWS = {
    scanner: { title: 'اسکنر ساختار سیدا (فقط‌خواندنی)', panel: els.tabPanelScanner },
    automator: { title: 'اجرای خودکار فایل اکسل سفارشی', panel: els.tabPanelAutomator },
    about: { title: 'درباره سیدا دسک', panel: els.tabPanelAbout }
  };

  function updateSyncBar({ title, yearBadge, counts }) {
    if (els.globalSchoolTitle && title !== undefined) els.globalSchoolTitle.textContent = title;
    if (els.globalYearBadge && yearBadge !== undefined) {
      if (yearBadge) {
        els.globalYearBadge.textContent = yearBadge;
        els.globalYearBadge.classList.remove('hidden');
      } else {
        els.globalYearBadge.classList.add('hidden');
      }
    }
    if (els.globalSchoolCounts && counts !== undefined) els.globalSchoolCounts.textContent = counts;
  }

  function getManagerSyncBarSummary() {
    if (!schoolStore.loaded) {
      return {
        title: 'آماده همگام‌سازی',
        yearBadge: '',
        counts: 'برای دریافت اطلاعات مدرسه روی همگام‌سازی بزنید'
      };
    }
    const poodCount = schoolStore.allCourseGroups.filter((g) => g.__isPoodemani).length;
    const uc = schoolStore.userContext;
    return {
      title: uc.schoolTitle || 'اطلاعات مدرسه همگام‌سازی شد',
      yearBadge: uc.timeYearTypeTitle || '',
      counts: `${schoolStore.classRooms.length} کلاس · ${schoolStore.students.length} دانش‌آموز · ${schoolStore.allCourseGroups.length} درس‌گروه (${poodCount} پودمانی) · ${schoolStore.teachers.length} دبیر`
    };
  }

  function refreshSyncBarForActiveRole() {
    const isTeacher = activeRole === 'teacher';
    if (els.syncBarAvatar) {
      els.syncBarAvatar.classList.toggle('avatar-teacher', isTeacher);
      els.syncBarAvatar.innerHTML = isTeacher ? svgIcon('teacher') : svgIcon('school');
    }
    if (isTeacher && window.SidaDeskTeacher) {
      updateSyncBar(window.SidaDeskTeacher.getSyncBarSummary());
    } else {
      updateSyncBar(getManagerSyncBarSummary());
    }
  }

  function hideAllPanels() {
    for (const t of [...MANAGER_TABS, ...TEACHER_TABS]) {
      if (t.btn) {
        t.btn.classList.remove('active');
        t.btn.setAttribute('aria-selected', 'false');
      }
      if (t.panel) t.panel.classList.add('hidden');
    }
    for (const ex of Object.values(EXTRA_VIEWS)) {
      if (ex.panel) ex.panel.classList.add('hidden');
    }
  }

  function switchMainTab(tabName) {
    const isTeacherTab = TEACHER_TABS.some((t) => t.name === tabName);
    if (isTeacherTab && activeRole !== 'teacher') {
      switchRole('teacher', tabName);
      return;
    }
    if (!isTeacherTab && activeRole !== 'manager') {
      switchRole('manager', tabName);
      return;
    }

    hideAllPanels();
    const list = activeRole === 'teacher' ? TEACHER_TABS : MANAGER_TABS;
    const target = list.find((t) => t.name === tabName) || list[0];
    if (activeRole === 'teacher') lastTeacherTab = target.name;
    else lastManagerTab = target.name;

    if (target.btn) {
      target.btn.classList.add('active');
      target.btn.setAttribute('aria-selected', 'true');
    }
    if (target.panel) target.panel.classList.remove('hidden');
    els.extraViewBanner.classList.add('hidden');
    closeMoreMenu();
  }

  function switchRole(role, preferredTab = null) {
    const nextRole = role === 'teacher' ? 'teacher' : 'manager';
    activeRole = nextRole;
    const isTeacher = activeRole === 'teacher';

    if (els.roleToggleCheck) els.roleToggleCheck.checked = isTeacher;
    if (els.roleToggleLabel) {
      els.roleToggleLabel.classList.toggle('is-teacher', isTeacher);
      els.roleToggleLabel.classList.toggle('is-manager', !isTeacher);
    }
    if (els.roleToggleText) els.roleToggleText.textContent = isTeacher ? 'معلم' : 'مدیر';
    if (els.roleToggleSub) els.roleToggleSub.textContent = isTeacher ? 'پنل ثبت و بررسی نمرات' : 'مدیریت مدرسه';

    els.managerTabsNav.classList.toggle('hidden', isTeacher);
    els.teacherTabsNav.classList.toggle('hidden', !isTeacher);

    try {
      chrome.storage.local.set({ [STORAGE_KEY_ROLE]: activeRole });
    } catch (_) {}

    refreshSyncBarForActiveRole();
    const targetTab = preferredTab || (isTeacher ? lastTeacherTab : lastManagerTab);
    switchMainTab(targetTab);
  }

  function openExtraView(extraKey) {
    const view = EXTRA_VIEWS[extraKey];
    if (!view) return;
    hideAllPanels();
    view.panel.classList.remove('hidden');
    els.extraViewTitle.textContent = view.title;
    els.extraViewBanner.classList.remove('hidden');
    closeMoreMenu();
  }

  function closeMoreMenu() {
    els.moreMenuDropdown.classList.add('hidden');
    els.moreMenuBtn.setAttribute('aria-expanded', 'false');
  }

  /* ===================== BOTTOM COLLAPSIBLE LIVE LOG DRAWER ===================== */

  function setLogVisible(visible) {
    logVisible = Boolean(visible);
    els.logDrawerBody.classList.toggle('hidden', !logVisible);
    els.toggleLogDrawerBtn.setAttribute('aria-expanded', String(logVisible));
    if (logVisible) {
      unreadLogCount = 0;
      els.logUnreadBadge.classList.add('hidden');
      els.logContainer.scrollTop = els.logContainer.scrollHeight;
    }
  }

  function getTimeString() {
    return new Date().toTimeString().slice(0, 8);
  }

  function appendLog(type, message) {
    const emptyNode = els.logContainer.querySelector('.log-empty');
    if (emptyNode) emptyNode.remove();

    const item = document.createElement('div');
    item.className = `log-item log-${type}`;
    const icons = { success: '✓', error: '✕', warn: '!', info: '•' };

    const msgSpan = document.createElement('span');
    msgSpan.className = 'log-msg';
    msgSpan.textContent = `${icons[type] || '•'} ${message}`;

    const timeSpan = document.createElement('span');
    timeSpan.className = 'log-time';
    timeSpan.textContent = getTimeString();

    item.appendChild(msgSpan);
    item.appendChild(timeSpan);
    els.logContainer.appendChild(item);
    els.logContainer.scrollTop = els.logContainer.scrollHeight;

    if (!logVisible) {
      unreadLogCount++;
      els.logUnreadBadge.textContent = unreadLogCount > 99 ? '99+' : String(unreadLogCount);
      els.logUnreadBadge.classList.remove('hidden');
    }
  }

  /* ===================== SILENT AUTO SIDA TAB DISCOVERY & BRIDGES ===================== */

  function isSidaUrl(url) {
    const u = String(url || '');
    return /^https?:\/\/([^/]*\.)?medu\.ir\//i.test(u) || /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/)/i.test(u);
  }

  async function findSidaTabSilently() {
    // 1. Linked tab (when opened in full-page mode from a Sida tab)
    if (linkedTargetTabId) {
      try {
        const t = await chrome.tabs.get(linkedTargetTabId);
        if (t && t.id && isSidaUrl(t.url)) return t;
      } catch (_) {}
    }

    // 2. Active tab in current window (if it's Sida)
    try {
      const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (active && active.id && isSidaUrl(active.url)) {
        linkedTargetTabId = active.id;
        return active;
      }
    } catch (_) {}

    // 3. Any open Sida tab across all windows (prefer active in its window)
    try {
      const matches = await chrome.tabs.query({
        url: ['*://*.medu.ir/*', 'http://localhost/*', 'http://127.0.0.1/*']
      });
      if (matches && matches.length > 0) {
        const chosen = matches.find((t) => t.active) || matches[0];
        linkedTargetTabId = chosen.id;
        return chosen;
      }
    } catch (_) {}

    return null;
  }

  function setConnPill(kind, text) {
    els.connectionStatus.className = `status-pill status-${kind}`;
    els.connectionStatusText.textContent = text;
  }

  async function ensureContentScriptReady(tabId) {
    try {
      const ping = await chrome.tabs.sendMessage(tabId, { type: 'PING' });
      if (ping && ping.ok) return ping;
    } catch (_) {}

    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['selectors.js', 'scanner.js', 'content.js']
    });

    const pingAfter = await chrome.tabs.sendMessage(tabId, { type: 'PING' });
    if (!pingAfter || !pingAfter.ok) throw new Error('اسکریپت صفحه پاسخ نداد.');
    return pingAfter;
  }

  async function ensureWriteGuardInjected(tabId) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['write-guard.js'],
        world: 'MAIN'
      });
    } catch (err) {
      appendLog('warn', `هشدار تزریق محافظ شبکه: ${err.message}`);
    }
  }

  async function ensureUnitBridgeInjected(tabId) {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['unit-bridge.js'],
      world: 'MAIN'
    });
  }

  async function ensureScoreBridgeInjected(tabId) {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['score-bridge.js'],
      world: 'MAIN'
    });
  }

  async function sendUnitBridgeCommand(tabId, action, payload = {}, timeoutMs = 40000) {
    await ensureUnitBridgeInjected(tabId);
    const res = await chrome.tabs.sendMessage(tabId, {
      type: 'UNIT_BRIDGE_CALL',
      action,
      payload,
      timeoutMs
    });
    if (!res || !res.ok) {
      throw new Error(res?.error || 'خطای نامشخص در ارتباط با سامانه سیدا');
    }
    return res;
  }

  async function sendScoreBridgeCommand(tabId, action, payload = {}, timeoutMs = 35000) {
    await ensureScoreBridgeInjected(tabId);
    const res = await chrome.tabs.sendMessage(tabId, {
      type: 'SCORE_BRIDGE_CALL',
      action,
      payload,
      timeoutMs
    });
    if (!res || !res.ok) {
      throw new Error(res?.error || 'خطای نامشخص در پل ثبت نمره سیدا');
    }
    return res.data;
  }

  async function checkActiveTabConnection() {
    try {
      const tab = await findSidaTabSilently();
      if (!tab || !tab.id) {
        setConnPill('disconnected', 'تب سیدا باز نیست');
        return null;
      }

      const info = await ensureContentScriptReady(tab.id);
      automatorState.expectedColumns = info.columns || null;
      setConnPill('connected', 'متصل به سیدا');
      if (automatorState.headers.length > 0) renderColumnPreview();
      return tab;
    } catch (_) {
      setConnPill('warning', 'در انتظار ورود به سیدا');
      return null;
    }
  }

  function updateStaticDbMenuSummary() {
    if (!els.syncStaticTablesSub) return;
    const db = schoolStore.staticDb;
    if (!db || !db.counts) {
      els.syncStaticTablesSub.textContent = 'دیتابیس دروس پودمانی و مشخصات دروس';
      return;
    }
    const pCount = db.counts.poodemaniCourses || db.counts.poodemaniPairs || 0;
    const cCount = db.counts.courses || 0;
    let dateStr = '';
    try {
      if (db.updatedAt) {
        dateStr = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'short' }).format(new Date(db.updatedAt));
      }
    } catch (_) {
      dateStr = String(db.updatedAt || '').slice(0, 10);
    }
    els.syncStaticTablesSub.textContent = `بروزشده (${dateStr || 'ذخیره‌شده'}) · ${pCount} پودمانی · ${cCount} درس`;
  }

  async function syncStaticTablesDatabase() {
    if (!els.syncStaticTablesBtn || els.syncStaticTablesBtn.disabled) return;
    const tab = await checkActiveTabConnection();
    if (!tab) {
      appendLog('error', 'اتصال به تب سیدا برقرار نشد. لطفاً ابتدا وارد سامانه سیدا شوید.');
      setLogVisible(true);
      closeMoreMenu();
      return false;
    }

    els.syncStaticTablesBtn.disabled = true;
    if (els.syncStaticTablesTitle) els.syncStaticTablesTitle.textContent = 'در حال دریافت جداول ثابت...';
    closeMoreMenu();
    setLogVisible(true);
    appendLog('info', 'شروع استخراج مرحله‌به‌مرحله جداول ثابت سیدا برای رشته‌های مدرسه...');

    try {
      const knownMajorIds = Array.from(
        new Set((schoolStore.classRooms || []).map((c) => Number(c.majorId)).filter(Boolean))
      );
      const knownCourseIds = Array.from(
        new Set((schoolStore.allCourseGroups || []).map((g) => Number(g.courseId)).filter(Boolean))
      );

      const scope = await sendUnitBridgeCommand(
        tab.id,
        'SYNC_STATIC_TABLE_STEP',
        { step: 'schoolScope', majorIds: knownMajorIds, courseIds: knownCourseIds },
        18000
      );
      const majorIds = scope.majorIds || knownMajorIds;
      const courseIds = scope.courseIds || knownCourseIds;
      appendLog('info', `دامنه مدرسه: ${majorIds.length || 'کل مقطع'} رشته · ${courseIds.length || 'کل'} درس یکتا`);

      let pood = { rowCount: 0, poodemaniPairs: [], poodemaniCourseIds: [], poodemaniOfficialCodes: [] };
      try {
        pood = await sendUnitBridgeCommand(
          tab.id,
          'SYNC_STATIC_TABLE_STEP',
          { step: 'poodemani', majorIds, courseIds },
          22000
        );
        appendLog('success', `[۱/۴] جدول دروس پودمانی دریافت شد (${pood.rowCount || 0} سطر، ${(pood.poodemaniCourseIds || []).length} درس).`);
      } catch (e) {
        appendLog('warn', `[۱/۴] جدول دروس پودمانی رد شد: ${e.message}`);
      }

      let mc = { rowCount: 0, majorCourseByPair: {}, poodemaniPairs: [], poodemaniCourseIds: [] };
      try {
        mc = await sendUnitBridgeCommand(
          tab.id,
          'SYNC_STATIC_TABLE_STEP',
          { step: 'majorCourses', majorIds },
          22000
        );
        appendLog('success', `[۲/۴] جدول درس تخصصی رشته‌های مدرسه دریافت شد (${mc.rowCount || 0} مورد).`);
      } catch (e) {
        appendLog('warn', `[۲/۴] جدول درس تخصصی رشته رد شد: ${e.message}`);
      }

      let crs = { rowCount: 0, courseSpecsById: {}, poodemaniCourseIds: [], poodemaniOfficialCodes: [] };
      try {
        crs = await sendUnitBridgeCommand(
          tab.id,
          'SYNC_STATIC_TABLE_STEP',
          { step: 'courses', courseIds, stageTypeId: scope.stageTypeId },
          22000
        );
        appendLog('success', `[۳/۴] مشخصات دروس مدرسه دریافت شد (${Object.keys(crs.courseSpecsById || {}).length} درس).`);
      } catch (e) {
        appendLog('warn', `[۳/۴] مشخصات دروس رد شد: ${e.message}`);
      }

      let maj = { rowCount: 0 };
      try {
        maj = await sendUnitBridgeCommand(
          tab.id,
          'SYNC_STATIC_TABLE_STEP',
          { step: 'majors' },
          15000
        );
        appendLog('success', `[۴/۴] مشخصات رشته‌ها دریافت شد (${maj.rowCount || 0} رشته).`);
      } catch (e) {
        appendLog('warn', `[۴/۴] مشخصات رشته‌ها رد شد: ${e.message}`);
      }

      const poodemaniPairs = Array.from(new Set([...(pood.poodemaniPairs || []), ...(mc.poodemaniPairs || [])]));
      const poodemaniCourseIds = Array.from(
        new Set([...(pood.poodemaniCourseIds || []), ...(mc.poodemaniCourseIds || []), ...(crs.poodemaniCourseIds || [])])
      );
      const poodemaniOfficialCodes = Array.from(new Set([...(pood.poodemaniOfficialCodes || []), ...(crs.poodemaniOfficialCodes || [])]));

      const staticDb = {
        schemaVersion: '2.4',
        updatedAt: new Date().toISOString(),
        stageTypeId: scope.stageTypeId || null,
        stageTypeTitle: scope.stageTypeTitle || '',
        timeYearTypeTitle: scope.timeYearTypeTitle || '',
        counts: {
          poodemaniRows: pood.rowCount || 0,
          poodemaniCourses: poodemaniCourseIds.length,
          poodemaniPairs: poodemaniPairs.length,
          courses: Object.keys(crs.courseSpecsById || {}).length,
          majorCourses: Object.keys(mc.majorCourseByPair || {}).length,
          majors: maj.rowCount || 0
        },
        poodemaniPairs,
        poodemaniCourseIds,
        poodemaniOfficialCodes,
        courseSpecsById: crs.courseSpecsById || {},
        majorCourseByPair: mc.majorCourseByPair || {}
      };

      schoolStore.staticDb = staticDb;
      try {
        chrome.storage.local.set({ [STORAGE_KEY_STATIC_DB]: staticDb });
      } catch (_) {}
      updateStaticDbMenuSummary();
      appendLog(
        'success',
        `دیتابیس جداول ثابت ذخیره شد: ${staticDb.counts.poodemaniCourses} درس پودمانی · ${staticDb.counts.courses} مشخصات درس · ${staticDb.counts.majorCourses} درس تخصصی رشته.`
      );
      if (schoolStore.loaded && activeRole === 'manager') {
        await loadAllSchoolData();
      }
      return true;
    } catch (err) {
      appendLog('error', `خطا در بروزرسانی جداول ثابت سیدا: ${err.message}`);
      return false;
    } finally {
      els.syncStaticTablesBtn.disabled = false;
      if (els.syncStaticTablesTitle) els.syncStaticTablesTitle.textContent = 'بروزرسانی جداول ثابت سیدا';
    }
  }

  async function loadAllSchoolData() {
    const tab = await checkActiveTabConnection();
    if (!tab) {
      appendLog('error', 'اتصال به تب سیدا برقرار نشد. لطفاً ابتدا وارد سامانه سیدا شوید.');
      setLogVisible(true);
      return false;
    }

    appendLog('info', 'در حال همگام‌سازی اطلاعات کامل مدرسه از سیدا...');
    try {
      const res = await sendUnitBridgeCommand(
        tab.id,
        'LOAD_ALL_SCHOOL_DATA',
        { staticDb: schoolStore.staticDb || null },
        45000
      );
      schoolStore.loaded = true;
      schoolStore.userContext = res.userContext || {};
      schoolStore.gradeTypes = res.gradeTypes || [];
      schoolStore.groupTypes = res.groupTypes || [];
      schoolStore.personelTypes = res.personelTypes || [];
      schoolStore.classRooms = res.classRooms || [];
      schoolStore.students = res.students || [];
      schoolStore.allCourseGroups = res.allCourseGroups || [];
      schoolStore.hasScoreClassWhitelist = Boolean(res.hasScoreClassWhitelist);
      schoolStore.poodemaniCourseGroupIds = res.poodemaniCourseGroupIds || [];
      schoolStore.teachers = res.teachers || [];

      if (activeRole === 'manager') {
        updateSyncBar(getManagerSyncBarSummary());
      }
      appendLog('success', `همگام‌سازی مدرسه کامل شد (${getManagerSyncBarSummary().counts}).`);
      notifySchoolListeners();
      return true;
    } catch (err) {
      appendLog('error', `خطا در همگام‌سازی مدرسه: ${err.message}`);
      setLogVisible(true);
      return false;
    }
  }

  async function syncActiveRoleData() {
    els.globalLoadSchoolBtn.disabled = true;
    els.globalLoadBtnText.textContent = 'در حال دریافت...';
    try {
      if (activeRole === 'teacher' && window.SidaDeskTeacher) {
        await window.SidaDeskTeacher.loadTeacherContext();
      } else {
        await loadAllSchoolData();
      }
    } finally {
      els.globalLoadSchoolBtn.disabled = false;
      els.globalLoadBtnText.textContent = 'همگام‌سازی';
    }
  }

  function downloadRawFile(filename, content, mime = 'text/csv;charset=utf-8;') {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function downloadCSVFile(filename, headers, rows) {
    const csvContent = window.SidaFileParser.generateCSV(headers, rows);
    downloadRawFile(filename, csvContent, 'text/csv;charset=utf-8;');
  }

  /* ===================== PRESERVED READ-ONLY SCANNER ===================== */

  function createEmptyBlueprint() {
    return {
      schemaVersion: '2.4',
      exportedAt: null,
      portal: { origin: '', title: '', frameworks: [] },
      navigationTree: [],
      storageIntelligence: null,
      menuDomSnapshots: [],
      angularJsIntelligence: {
        detected: false,
        angularVersion: null,
        rootMenuItems: [],
        extraRootMenus: {},
        requireJsBaseUrl: '',
        routes: [],
        controllersScanned: 0,
        viewsScanned: 0,
        discoveredApis: [],
        routeModules: [],
        appJsRouteSnippet: ''
      },
      clientBundleIntelligence: {
        scannedScripts: [],
        lazyChunksDiscovered: 0,
        routes: [],
        apiEndpoints: [],
        componentSelectors: [],
        formControlNames: [],
        chunkModules: []
      },
      liveReadOnlyApis: [],
      blockedWriteRequests: [],
      pages: []
    };
  }

  const scanState = {
    isScanning: false,
    isScanPaused: false,
    blueprint: createEmptyBlueprint()
  };

  function persistBlueprint() {
    try {
      chrome.storage.local.set({ [STORAGE_KEY_BLUEPRINT]: scanState.blueprint });
    } catch (_) {}
  }

  function countAngularMenuItems(nodes) {
    if (!Array.isArray(nodes)) return 0;
    let total = 0;
    for (const n of nodes) {
      if (!n || typeof n !== 'object') continue;
      total += 1;
      for (const k of ['children', 'childs', 'subMenus', 'items', 'menus', 'pages']) {
        if (Array.isArray(n[k])) total += countAngularMenuItems(n[k]);
      }
    }
    return total;
  }

  function countTreeMenus(nodes) {
    if (!Array.isArray(nodes)) return 0;
    let total = 0;
    for (const n of nodes) total += 1 + countTreeMenus(n.children);
    return total;
  }

  function mergeScanPayload(res) {
    const bp = scanState.blueprint;
    if (res.pageSnapshot) {
      const snap = res.pageSnapshot;
      try { if (!bp.portal.origin) bp.portal.origin = new URL(snap.url).origin; } catch (_) {}
      if (snap.title && !bp.portal.title) bp.portal.title = snap.title;
      if (Array.isArray(snap.frameworks)) {
        bp.portal.frameworks = Array.from(new Set([...(bp.portal.frameworks || []), ...snap.frameworks]));
      }
      const idx = bp.pages.findIndex((p) => p.key === snap.key);
      if (idx >= 0) bp.pages[idx] = snap;
      else bp.pages.push(snap);
    }
    if (Array.isArray(res.pages)) {
      for (const p of res.pages) mergeScanPayload({ pageSnapshot: p });
    }
    if (Array.isArray(res.navigationTree) && res.navigationTree.length) bp.navigationTree = res.navigationTree;
    if (res.storageIntel) bp.storageIntelligence = res.storageIntel;
    if (Array.isArray(res.menuDomSnapshots)) bp.menuDomSnapshots = res.menuDomSnapshots.slice(0, 6);
    if (res.bundleIntel) {
      const cur = bp.clientBundleIntelligence;
      const mU = (a, b) => Array.from(new Set([...(a || []), ...(b || [])])).sort();
      cur.scannedScripts = mU(cur.scannedScripts, res.bundleIntel.scannedScripts);
      cur.lazyChunksDiscovered = Math.max(cur.lazyChunksDiscovered || 0, res.bundleIntel.lazyChunksDiscovered || 0);
      cur.routes = mU(cur.routes, res.bundleIntel.routes);
      cur.apiEndpoints = mU(cur.apiEndpoints, res.bundleIntel.apiEndpoints);
      cur.componentSelectors = mU(cur.componentSelectors, res.bundleIntel.componentSelectors);
      cur.formControlNames = mU(cur.formControlNames, res.bundleIntel.formControlNames);
      if (Array.isArray(res.bundleIntel.chunkModules)) cur.chunkModules = res.bundleIntel.chunkModules;
    }
    if (res.angularJsIntel) {
      const ng = res.angularJsIntel;
      const cur = bp.angularJsIntelligence;
      bp.angularJsIntelligence = {
        ...cur,
        detected: Boolean(ng.detected || cur.detected),
        angularVersion: ng.angularVersion || cur.angularVersion,
        rootMenuItems: ng.rootMenuItems?.length ? ng.rootMenuItems : cur.rootMenuItems,
        routes: ng.routes?.length ? ng.routes : cur.routes,
        controllersScanned: Math.max(ng.controllersScanned || 0, cur.controllersScanned || 0),
        viewsScanned: Math.max(ng.viewsScanned || 0, cur.viewsScanned || 0),
        discoveredApis: Array.from(new Set([...(cur.discoveredApis || []), ...(ng.discoveredApis || [])])).sort(),
        routeModules: ng.routeModules?.length ? ng.routeModules : cur.routeModules,
        appJsRouteSnippet: ng.appJsRouteSnippet || cur.appJsRouteSnippet || ''
      };
    }
    if (Array.isArray(res.liveReadOnlyApis) && res.liveReadOnlyApis.length) {
      bp.liveReadOnlyApis = res.liveReadOnlyApis;
    }
    if (Array.isArray(res.blockedWriteRequests) && res.blockedWriteRequests.length) {
      bp.blockedWriteRequests = [...(bp.blockedWriteRequests || []), ...res.blockedWriteRequests];
    }
    persistBlueprint();
  }

  function updateScannerUI() {
    const bp = scanState.blueprint;
    const pagesCount = bp.pages.length;
    const menusCount = Math.max(countTreeMenus(bp.navigationTree), countAngularMenuItems(bp.angularJsIntelligence?.rootMenuItems));
    const controlsCount = bp.pages.reduce((s, p) => s + (p.controls ? p.controls.length : 0), 0);
    const tablesCount = bp.pages.reduce((s, p) => s + (p.tables ? p.tables.length : 0), 0);
    const apiSet = new Set([
      ...(bp.clientBundleIntelligence?.apiEndpoints || []),
      ...(bp.angularJsIntelligence?.discoveredApis || []),
      ...(bp.liveReadOnlyApis || []).map((a) => a.path)
    ]);
    const totalRoutes = Math.max(bp.clientBundleIntelligence?.routes?.length || 0, bp.angularJsIntelligence?.routes?.length || 0);
    const apisCount = totalRoutes + apiSet.size;
    const blockedCount = (bp.blockedWriteRequests || []).length;

    els.scanStatPages.textContent = String(pagesCount);
    els.scanStatMenus.textContent = String(menusCount);
    els.scanStatControls.textContent = String(controlsCount);
    els.scanStatTables.textContent = String(tablesCount);
    els.scanStatApis.textContent = String(apisCount);
    els.scanStatBlocked.textContent = String(blockedCount);

    els.exportBlueprintBtn.disabled = pagesCount === 0 && apisCount === 0 && menusCount === 0;
    els.startFullScanBtn.disabled = scanState.isScanning;
    els.scanCurrentPageBtn.disabled = scanState.isScanning;
    els.pauseScanBtn.disabled = !scanState.isScanning;
    els.stopScanBtn.disabled = !scanState.isScanning;
    els.pauseScanBtn.textContent = scanState.isScanPaused ? 'ادامه' : 'توقف موقت';
  }

  async function scanCurrentPageOnly() {
    if (scanState.isScanning) return;
    const tab = await checkActiveTabConnection();
    if (!tab) return;
    scanState.isScanning = true;
    els.scanStateBadge.className = 'state-badge state-running';
    els.scanStateBadge.textContent = 'در حال اسکن...';
    updateScannerUI();
    try {
      await ensureWriteGuardInjected(tab.id);
      const res = await chrome.tabs.sendMessage(tab.id, { type: 'SCAN_CURRENT_PAGE', includeBundles: true });
      if (!res || !res.ok) throw new Error(res?.error || 'اسکن ناموفق بود.');
      mergeScanPayload(res);
      els.scanStateBadge.className = 'state-badge state-done';
      els.scanStateBadge.textContent = 'تکمیل شد';
      appendLog('success', 'اسکن ساختار سیدا با موفقیت کامل شد.');
    } catch (err) {
      els.scanStateBadge.className = 'state-badge state-error';
      els.scanStateBadge.textContent = 'خطا';
      appendLog('error', `خطا در اسکن: ${err.message}`);
    } finally {
      scanState.isScanning = false;
      updateScannerUI();
    }
  }

  async function startFullAutoScan() {
    if (scanState.isScanning) return;
    const tab = await checkActiveTabConnection();
    if (!tab) return;
    const delayMs = Math.max(400, Math.min(15000, parseInt(els.scanDelayInput.value, 10) || 1500));
    const maxPages = Math.max(5, Math.min(300, parseInt(els.scanMaxPagesInput.value, 10) || 60));

    scanState.isScanning = true;
    scanState.isScanPaused = false;
    els.scanStateBadge.className = 'state-badge state-running';
    els.scanStateBadge.textContent = 'در حال اسکن...';
    updateScannerUI();
    try {
      await ensureWriteGuardInjected(tab.id);
      const res = await chrome.tabs.sendMessage(tab.id, { type: 'START_AUTO_CRAWL', delayMs, maxPages });
      if (!res || !res.ok) throw new Error(res?.error || 'خطا در اسکن خودکار');
      mergeScanPayload(res);
      els.scanStateBadge.className = res.stopped ? 'state-badge state-stopped' : 'state-badge state-done';
      els.scanStateBadge.textContent = res.stopped ? 'لغو شد' : 'تکمیل شد';
    } catch (err) {
      els.scanStateBadge.className = 'state-badge state-error';
      els.scanStateBadge.textContent = 'خطا';
      appendLog('error', `خطا در اسکن خودکار: ${err.message}`);
    } finally {
      scanState.isScanning = false;
      scanState.isScanPaused = false;
      updateScannerUI();
    }
  }

  /* ===================== PRESERVED CUSTOM EXCEL AUTOMATOR ===================== */

  const automatorState = {
    headers: [],
    rows: [],
    expectedColumns: null,
    isRunning: false,
    isPaused: false,
    isStopped: false,
    pickerActive: false,
    successCount: 0,
    errorCount: 0,
    processedCount: 0,
    errorRecords: [],
    pauseResolver: null
  };

  function renderColumnPreview() {
    els.columnsList.innerHTML = '';
    const parser = window.SidaFileParser;
    const expected = automatorState.expectedColumns || {};
    const expectedGroups = Object.entries(expected);
    const matched = new Set();

    for (const h of automatorState.headers) {
      const chip = document.createElement('span');
      const nh = parser.normalizeForMatch(h);
      let isMatched = false;
      for (const [k, aliases] of expectedGroups) {
        if (aliases.some((a) => parser.normalizeForMatch(a) === nh)) {
          isMatched = true;
          matched.add(k);
        }
      }
      chip.className = isMatched ? 'chip chip-matched' : 'chip';
      chip.textContent = h;
      els.columnsList.appendChild(chip);
    }

    const missing = expectedGroups.filter(([k]) => !matched.has(k)).map(([, a]) => a[0]);
    if (missing.length > 0) {
      els.columnWarning.textContent = `ستون‌های مورد انتظار (${missing.join('، ')}) در فایل پیدا نشدند.`;
      els.columnWarning.classList.remove('hidden');
    } else {
      els.columnWarning.classList.add('hidden');
    }
  }

  function updateAutomatorUI() {
    const total = automatorState.rows.length;
    const processed = automatorState.processedCount;
    const pct = total > 0 ? Math.round((processed / total) * 100) : 0;
    els.statTotal.textContent = String(total);
    els.statSuccess.textContent = String(automatorState.successCount);
    els.statError.textContent = String(automatorState.errorCount);
    els.statRemaining.textContent = String(Math.max(0, total - processed));
    els.progressPercent.textContent = `${pct}%`;
    els.progressBarFill.style.width = `${pct}%`;
    els.startBtn.disabled = total === 0 || automatorState.isRunning;
    els.pauseBtn.disabled = !automatorState.isRunning;
    els.stopBtn.disabled = !automatorState.isRunning;
    els.pauseBtn.textContent = automatorState.isPaused ? 'ادامه' : 'توقف موقت';
    const hasErrs = automatorState.errorRecords.length > 0;
    els.exportErrorsBtn.disabled = !hasErrs;
    els.exportErrorsBtn.classList.toggle('hidden', !hasErrs);
  }

  async function handleFileSelected(file) {
    if (!file) return;
    try {
      const parsed = await window.SidaFileParser.parseFile(file);
      automatorState.headers = parsed.headers;
      automatorState.rows = parsed.rows;
      automatorState.successCount = 0;
      automatorState.errorCount = 0;
      automatorState.processedCount = 0;
      automatorState.errorRecords = [];
      els.fileNameValue.textContent = file.name;
      els.rowCountBadge.textContent = `${parsed.rows.length} ردیف`;
      els.filePreview.classList.remove('hidden');
      renderColumnPreview();
      updateAutomatorUI();
      appendLog('info', `فایل «${file.name}» خوانده شد (${parsed.rows.length} ردیف).`);
    } catch (err) {
      appendLog('error', `خطا در خواندن فایل: ${err.message}`);
    }
  }

  async function startExcelAutomation() {
    if (automatorState.isRunning || automatorState.rows.length === 0) return;
    const tab = await checkActiveTabConnection();
    if (!tab) return;
    const delayMs = Math.max(200, Math.min(30000, parseInt(els.delayInput.value, 10) || DEFAULT_DELAY_MS));

    automatorState.isRunning = true;
    automatorState.isPaused = false;
    automatorState.isStopped = false;
    automatorState.successCount = 0;
    automatorState.errorCount = 0;
    automatorState.processedCount = 0;
    automatorState.errorRecords = [];
    els.runStateBadge.className = 'state-badge state-running';
    els.runStateBadge.textContent = 'در حال اجرا...';
    updateAutomatorUI();

    for (let i = 0; i < automatorState.rows.length; i++) {
      if (automatorState.isStopped) break;
      while (automatorState.isPaused && !automatorState.isStopped) {
        await new Promise((r) => (automatorState.pauseResolver = r));
      }
      if (automatorState.isStopped) break;

      const row = automatorState.rows[i];
      let res;
      try {
        res = await chrome.tabs.sendMessage(tab.id, { type: 'EXECUTE_ROW', row });
      } catch (err) {
        res = { success: false, stepLabel: 'ارتباط', error: err.message };
      }

      automatorState.processedCount++;
      if (res && res.success) {
        automatorState.successCount++;
        appendLog('success', `ردیف ${i + 1} ثبت شد.`);
      } else {
        automatorState.errorCount++;
        appendLog('error', `ردیف ${i + 1} خطا داد: ${res?.error || 'نامشخص'}`);
        automatorState.errorRecords.push({
          ...row,
          'شماره ردیف': row.__rowNumber || i + 2,
          'مرحله خطا': res?.stepLabel || '',
          'شرح خطا': res?.error || ''
        });
      }
      updateAutomatorUI();
      if (i < automatorState.rows.length - 1 && !automatorState.isStopped) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }

    automatorState.isRunning = false;
    els.runStateBadge.className = automatorState.isStopped ? 'state-badge state-stopped' : 'state-badge state-done';
    els.runStateBadge.textContent = automatorState.isStopped ? 'لغو شد' : 'تکمیل شد';
    updateAutomatorUI();
  }

  /* ===================== EXPORT SHARED API TO TAB MODULES ===================== */

  window.SidaDeskState = schoolStore;
  window.SidaDeskPanel = {
    appendLog,
    setLogVisible,
    getTimeString,
    checkActiveTabConnection,
    sendUnitBridgeCommand,
    sendScoreBridgeCommand,
    isDryRun,
    onDryRunChanged,
    getActiveRole: () => activeRole,
    switchRole,
    syncActiveRoleData,
    updateSyncBar,
    downloadCSVFile,
    downloadRawFile,
    loadAllSchoolData,
    syncStaticTablesDatabase,
    getStaticDb: () => schoolStore.staticDb,
    switchMainTab,
    onSchoolDataLoaded: (cb) => schoolStore.listeners.push(cb),
    notifySchoolDataMutated: notifySchoolListeners,
    gradeTitle,
    formatClassFullName,
    formatCourseFullName,
    findClassForCourseGroup,
    formatCourseWithClass,
    cgTeacherDisplay,
    cgHasTeacher,
    studentName,
    teacherName,
    syncMasterCheckbox,
    svgIcon,
    isFullPageMode
  };

  /* ===================== EVENT WIRING ===================== */

  if (isFullPageMode) {
    document.body.classList.add('full-page-mode');
    els.openFullPageBtn.classList.add('hidden');
  }

  els.openFullPageBtn.addEventListener('click', async () => {
    const tab = await findSidaTabSilently();
    const targetParam = tab && tab.id ? `&targetTabId=${tab.id}` : '';
    chrome.tabs.create({ url: chrome.runtime.getURL(`popup.html?mode=full${targetParam}`) });
  });

  // Global Dry-Run Switch
  els.globalDryRunCheck.addEventListener('change', syncGlobalDryRunUi);

  // Bottom Log Drawer
  els.toggleLogDrawerBtn.addEventListener('click', () => setLogVisible(!logVisible));
  els.clearLogBtn.addEventListener('click', () => {
    els.logContainer.innerHTML = '<div class="log-empty">گزارش پاک شد.</div>';
  });

  // 3-dot dropdown
  els.moreMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isHidden = els.moreMenuDropdown.classList.toggle('hidden');
    els.moreMenuBtn.setAttribute('aria-expanded', String(!isHidden));
  });
  document.addEventListener('click', (e) => {
    if (!els.moreMenuDropdown.contains(e.target) && !els.moreMenuBtn.contains(e.target)) {
      closeMoreMenu();
    }
  });
  els.roleToggleCheck.addEventListener('change', () => {
    switchRole(els.roleToggleCheck.checked ? 'teacher' : 'manager');
  });
  if (els.syncStaticTablesBtn) {
    els.syncStaticTablesBtn.addEventListener('click', syncStaticTablesDatabase);
  }
  els.moreMenuDropdown.querySelectorAll('[data-extra]').forEach((btn) => {
    btn.addEventListener('click', () => openExtraView(btn.getAttribute('data-extra')));
  });
  els.extraViewBackBtn.addEventListener('click', () => {
    switchMainTab(activeRole === 'teacher' ? lastTeacherTab : lastManagerTab);
  });

  // Tabs
  for (const t of MANAGER_TABS) {
    if (t.btn) t.btn.addEventListener('click', () => switchMainTab(t.name));
  }
  for (const t of TEACHER_TABS) {
    if (t.btn) t.btn.addEventListener('click', () => switchMainTab(t.name));
  }

  // Unified Sync button
  els.globalLoadSchoolBtn.addEventListener('click', syncActiveRoleData);

  // Scanner events
  els.scanCurrentPageBtn.addEventListener('click', scanCurrentPageOnly);
  els.startFullScanBtn.addEventListener('click', startFullAutoScan);
  els.pauseScanBtn.addEventListener('click', async () => {
    const tab = await findSidaTabSilently();
    if (!tab) return;
    scanState.isScanPaused = !scanState.isScanPaused;
    chrome.tabs.sendMessage(tab.id, { type: scanState.isScanPaused ? 'PAUSE_CRAWL' : 'RESUME_CRAWL' }).catch(() => {});
    updateScannerUI();
  });
  els.stopScanBtn.addEventListener('click', async () => {
    const tab = await findSidaTabSilently();
    if (tab) chrome.tabs.sendMessage(tab.id, { type: 'STOP_CRAWL' }).catch(() => {});
  });
  els.exportBlueprintBtn.addEventListener('click', () => {
    const jsonText = JSON.stringify({ ...scanState.blueprint, exportedAt: new Date().toISOString() }, null, 2);
    downloadRawFile(
      `sida-blueprint-${new Date().toISOString().slice(0, 16).replace(':', '-')}.json`,
      jsonText,
      'application/json;charset=utf-8;'
    );
  });
  els.resetBlueprintBtn.addEventListener('click', () => {
    scanState.blueprint = createEmptyBlueprint();
    persistBlueprint();
    updateScannerUI();
  });

  // Automator & Picker events
  els.fileInput.addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) handleFileSelected(f);
    e.target.value = '';
  });
  els.startBtn.addEventListener('click', startExcelAutomation);
  els.pauseBtn.addEventListener('click', () => {
    automatorState.isPaused = !automatorState.isPaused;
    if (!automatorState.isPaused && automatorState.pauseResolver) {
      automatorState.pauseResolver();
      automatorState.pauseResolver = null;
    }
    updateAutomatorUI();
  });
  els.stopBtn.addEventListener('click', async () => {
    automatorState.isStopped = true;
    const tab = await findSidaTabSilently();
    if (tab) chrome.tabs.sendMessage(tab.id, { type: 'ABORT_CURRENT_ROW' }).catch(() => {});
  });
  els.exportErrorsBtn.addEventListener('click', () => {
    if (!automatorState.errorRecords.length) return;
    downloadCSVFile(
      'sidadesk-excel-errors.csv',
      [...automatorState.headers, 'شماره ردیف', 'مرحله خطا', 'شرح خطا'],
      automatorState.errorRecords
    );
  });
  els.pickerBtn.addEventListener('click', async () => {
    const tab = await checkActiveTabConnection();
    if (!tab) return;
    automatorState.pickerActive = !automatorState.pickerActive;
    els.pickerBtn.textContent = automatorState.pickerActive ? 'لغو انتخاب المان (Esc)' : 'انتخاب المان از صفحه';
    chrome.tabs.sendMessage(tab.id, { type: automatorState.pickerActive ? 'START_PICKER' : 'STOP_PICKER' }).catch(() => {});
  });
  els.copySelectorBtn.addEventListener('click', async () => {
    const txt = els.pickerSelectorOutput.textContent || '';
    if (txt) await navigator.clipboard.writeText(txt).catch(() => {});
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg) return;
    if (msg.type === 'SCAN_PROGRESS') {
      mergeScanPayload(msg);
      if (msg.message) appendLog(msg.level || 'info', msg.message);
      updateScannerUI();
    } else if (msg.type === 'PICKER_RESULT') {
      automatorState.pickerActive = false;
      els.pickerBtn.textContent = 'انتخاب المان از صفحه';
      els.pickerResultBox.classList.remove('hidden');
      els.pickerMeta.textContent = `تگ: <${msg.tagName}> — ${msg.text || ''}`;
      els.pickerSelectorOutput.textContent = msg.selector;
    } else if (msg.type === 'PICKER_CANCELLED') {
      automatorState.pickerActive = false;
      els.pickerBtn.textContent = 'انتخاب المان از صفحه';
    }
  });

  chrome.storage.local.get([STORAGE_KEY_DELAY, STORAGE_KEY_BLUEPRINT, STORAGE_KEY_ROLE, STORAGE_KEY_STATIC_DB], (res) => {
    if (res && typeof res[STORAGE_KEY_DELAY] === 'number') els.delayInput.value = String(res[STORAGE_KEY_DELAY]);
    if (res && res[STORAGE_KEY_BLUEPRINT]?.pages) scanState.blueprint = res[STORAGE_KEY_BLUEPRINT];
    if (res && res[STORAGE_KEY_STATIC_DB]) {
      schoolStore.staticDb = res[STORAGE_KEY_STATIC_DB];
      updateStaticDbMenuSummary();
    }
    if (res && (res[STORAGE_KEY_ROLE] === 'teacher' || res[STORAGE_KEY_ROLE] === 'manager')) {
      switchRole(res[STORAGE_KEY_ROLE]);
    }
    updateScannerUI();
  });

  syncGlobalDryRunUi();
  updateAutomatorUI();
  updateScannerUI();
  checkActiveTabConnection();
})();
