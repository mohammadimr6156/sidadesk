/**
 * SidaDesk — Core Controller (v1.5)
 * Manages:
 * - Unified 6-tab navigation + 3-dot overflow dropdown (Scanner, Excel Automator, About)
 * - Full-Page Dashboard mode (?mode=full) & live Sida tab selector
 * - Collapsible Live Activity Log with unread badge
 * - Single Unified School Data Store shared across all tabs
 * - Standardized Class/Course formatters & Windows-style Tri-State Master Checkbox helper
 * - Preserved Read-Only Deep Scanner & Custom CSV/XLSX Automator
 */
(function () {
  'use strict';

  const DEFAULT_DELAY_MS = 1500;
  const STORAGE_KEY_DELAY = 'sd_sida_delay_ms';
  const STORAGE_KEY_BLUEPRINT = 'sd_sida_blueprint_v12';

  const urlParams = new URLSearchParams(window.location.search);
  const isFullPageMode = urlParams.get('mode') === 'full';
  let linkedTargetTabId = urlParams.get('targetTabId') ? parseInt(urlParams.get('targetTabId'), 10) : null;

  const els = {
    connectionStatus: document.getElementById('connectionStatus'),
    openFullPageBtn: document.getElementById('openFullPageBtn'),
    toggleLogTopBtn: document.getElementById('toggleLogTopBtn'),
    logUnreadBadge: document.getElementById('logUnreadBadge'),
    moreMenuBtn: document.getElementById('moreMenuBtn'),
    moreMenuDropdown: document.getElementById('moreMenuDropdown'),
    fullPageTabBar: document.getElementById('fullPageTabBar'),
    sidaTabSelector: document.getElementById('sidaTabSelector'),
    refreshSidaTabsBtn: document.getElementById('refreshSidaTabsBtn'),

    // Global School Loader
    globalLoadSchoolBtn: document.getElementById('globalLoadSchoolBtn'),
    globalSchoolTitle: document.getElementById('globalSchoolTitle'),
    globalSchoolCounts: document.getElementById('globalSchoolCounts'),

    // 6 Main Tabs
    tabBtnClassCourses: document.getElementById('tabBtnClassCourses'),
    tabBtnTeachers: document.getElementById('tabBtnTeachers'),
    tabBtnSmartUnit: document.getElementById('tabBtnSmartUnit'),
    tabBtnManageCourse: document.getElementById('tabBtnManageCourse'),
    tabBtnScores: document.getElementById('tabBtnScores'),
    tabBtnHealth: document.getElementById('tabBtnHealth'),

    // Panels (6 Main + 3 Extra)
    tabPanelClassCourses: document.getElementById('tabPanelClassCourses'),
    tabPanelTeachers: document.getElementById('tabPanelTeachers'),
    tabPanelSmartUnit: document.getElementById('tabPanelSmartUnit'),
    tabPanelManageCourse: document.getElementById('tabPanelManageCourse'),
    tabPanelScores: document.getElementById('tabPanelScores'),
    tabPanelHealth: document.getElementById('tabPanelHealth'),
    tabPanelScanner: document.getElementById('tabPanelScanner'),
    tabPanelAutomator: document.getElementById('tabPanelAutomator'),
    tabPanelAbout: document.getElementById('tabPanelAbout'),

    extraViewBanner: document.getElementById('extraViewBanner'),
    extraViewTitle: document.getElementById('extraViewTitle'),
    extraViewBackBtn: document.getElementById('extraViewBackBtn'),

    // Collapsible Log
    workspaceGrid: document.getElementById('workspaceGrid'),
    logSidebar: document.getElementById('logSidebar'),
    logContainer: document.getElementById('logContainer'),
    exportErrorsBtn: document.getElementById('exportErrorsBtn'),
    clearLogBtn: document.getElementById('clearLogBtn'),
    closeLogBtn: document.getElementById('closeLogBtn'),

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

  /* ===================== SHARED SCHOOL STORE ===================== */

  const schoolStore = {
    loaded: false,
    userContext: {},
    gradeTypes: [],
    groupTypes: [],
    personelTypes: [],
    classRooms: [],
    students: [],
    allCourseGroups: [],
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

  /* ===================== FORMATTING & MASTER CHECKBOX HELPERS ===================== */

  function gradeTitle(gid) {
    const g = schoolStore.gradeTypes.find((x) => Number(x.id ?? x.value) === Number(gid));
    return g ? g.title || g.text || String(gid) : String(gid || '');
  }

  /**
   * Standardized Class Name: "[پایه] [رشته] ([کد])"
   * e.g. "دهم گرافیک (73654)" or "دهم کامپیوتر - کلاس 105 (73654)"
   */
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

  /**
   * Standardized Course Name: "[نام درس] ([کد درس])"
   */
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
          (String(c.classRoomCode || c.code || '') === gCode || (cg.compelexTitle && String(cg.compelexTitle).includes(String(c.classRoomCode || c.code || '___')))) &&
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

  /* ===================== NAVIGATION & COLLAPSIBLE LOG ===================== */

  let lastMainTab = 'classCourses';
  let logVisible = false;
  let unreadLogCount = 0;

  const MAIN_TABS = [
    { name: 'classCourses', btn: els.tabBtnClassCourses, panel: els.tabPanelClassCourses },
    { name: 'teachers', btn: els.tabBtnTeachers, panel: els.tabPanelTeachers },
    { name: 'smartUnit', btn: els.tabBtnSmartUnit, panel: els.tabPanelSmartUnit },
    { name: 'manageCourse', btn: els.tabBtnManageCourse, panel: els.tabPanelManageCourse },
    { name: 'scores', btn: els.tabBtnScores, panel: els.tabPanelScores },
    { name: 'health', btn: els.tabBtnHealth, panel: els.tabPanelHealth }
  ];

  const EXTRA_VIEWS = {
    scanner: { title: '🔍 اسکنر ساختار سیدا (فقط‌خواندنی)', panel: els.tabPanelScanner },
    automator: { title: '⚡ اجرای خودکار فایل اکسل سفارشی', panel: els.tabPanelAutomator },
    about: { title: 'ℹ️ درباره سیدا دسک', panel: els.tabPanelAbout }
  };

  function hideAllPanels() {
    for (const t of MAIN_TABS) {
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
    hideAllPanels();
    const target = MAIN_TABS.find((t) => t.name === tabName) || MAIN_TABS[0];
    lastMainTab = target.name;
    if (target.btn) {
      target.btn.classList.add('active');
      target.btn.setAttribute('aria-selected', 'true');
    }
    if (target.panel) target.panel.classList.remove('hidden');
    els.extraViewBanner.classList.add('hidden');
    closeMoreMenu();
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

  function setLogVisible(visible) {
    logVisible = Boolean(visible);
    els.logSidebar.classList.toggle('hidden', !logVisible);
    els.workspaceGrid.classList.toggle('log-collapsed', !logVisible);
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
    const icons = { success: '✓', error: '✕', warn: '⚠', info: 'ℹ' };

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

  /* ===================== TAB CONNECTION & BRIDGE HELPERS ===================== */

  async function refreshAvailableSidaTabs() {
    if (!isFullPageMode || !els.sidaTabSelector) return [];
    let matchingTabs = [];
    try {
      matchingTabs = await chrome.tabs.query({
        url: ['*://*.medu.ir/*', 'http://localhost/*', 'http://127.0.0.1/*']
      });
    } catch (_) {}

    els.sidaTabSelector.innerHTML = '';
    if (!matchingTabs || matchingTabs.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'هیچ تب سیدایی باز نیست';
      els.sidaTabSelector.appendChild(opt);
      linkedTargetTabId = null;
      return [];
    }

    for (const t of matchingTabs) {
      const opt = document.createElement('option');
      opt.value = String(t.id);
      opt.textContent = `${(t.title || 'سیدا').slice(0, 32)} (#${t.id})`;
      els.sidaTabSelector.appendChild(opt);
    }

    const exists = matchingTabs.some((t) => t.id === linkedTargetTabId);
    if (!exists) linkedTargetTabId = matchingTabs[0].id;
    els.sidaTabSelector.value = String(linkedTargetTabId);
    return matchingTabs;
  }

  async function getActiveTab() {
    if (isFullPageMode) {
      if (linkedTargetTabId) {
        try {
          const t = await chrome.tabs.get(linkedTargetTabId);
          if (t && t.id && !/^(chrome|edge|about|chrome-extension):/i.test(t.url || '')) return t;
        } catch (_) {}
      }
      const found = await refreshAvailableSidaTabs();
      return found[0] || null;
    }
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    return tabs && tabs[0] ? tabs[0] : null;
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

  async function checkActiveTabConnection() {
    try {
      const tab = await getActiveTab();
      if (!tab || !tab.id || /^(chrome|edge|about|chrome-extension):/i.test(tab.url || '')) {
        els.connectionStatus.className = 'status-pill status-disconnected';
        els.connectionStatus.textContent = 'تب غیرمجاز (سیدا را باز کنید)';
        return null;
      }

      const info = await ensureContentScriptReady(tab.id);
      automatorState.expectedColumns = info.columns || null;
      els.connectionStatus.className = 'status-pill status-connected';
      els.connectionStatus.textContent = 'متصل به سیدا';
      if (automatorState.headers.length > 0) renderColumnPreview();
      return tab;
    } catch (_) {
      els.connectionStatus.className = 'status-pill status-disconnected';
      els.connectionStatus.textContent = 'عدم اتصال به تب';
      return null;
    }
  }

  async function loadAllSchoolData() {
    const tab = await checkActiveTabConnection();
    if (!tab) {
      appendLog('error', 'اتصال به تب سیدا برقرار نشد. لطفاً ابتدا وارد سامانه سیدا شوید.');
      setLogVisible(true);
      return false;
    }

    els.globalLoadSchoolBtn.disabled = true;
    els.globalLoadSchoolBtn.textContent = '⏳ در حال بارگذاری...';
    appendLog('info', 'در حال دریافت اطلاعات کامل مدرسه (کلاس‌ها، دروس، دبیران و دانش‌آموزان) از سیدا...');

    try {
      const res = await sendUnitBridgeCommand(tab.id, 'LOAD_ALL_SCHOOL_DATA', {}, 45000);
      schoolStore.loaded = true;
      schoolStore.userContext = res.userContext || {};
      schoolStore.gradeTypes = res.gradeTypes || [];
      schoolStore.groupTypes = res.groupTypes || [];
      schoolStore.personelTypes = res.personelTypes || [];
      schoolStore.classRooms = res.classRooms || [];
      schoolStore.students = res.students || [];
      schoolStore.allCourseGroups = res.allCourseGroups || [];
      schoolStore.poodemaniCourseGroupIds = res.poodemaniCourseGroupIds || [];
      schoolStore.teachers = res.teachers || [];

      const poodCount = schoolStore.allCourseGroups.filter((g) => g.__isPoodemani).length;
      const uc = schoolStore.userContext;
      els.globalSchoolTitle.textContent = uc.schoolTitle
        ? `${uc.schoolTitle}${uc.timeYearTypeTitle ? ` (${uc.timeYearTypeTitle})` : ''}`
        : 'اطلاعات مدرسه بارگذاری شد';
      els.globalSchoolCounts.textContent =
        `${schoolStore.classRooms.length} کلاس | ${schoolStore.students.length} دانش‌آموز | ${schoolStore.allCourseGroups.length} درس‌گروه (${poodCount} پودمانی) | ${schoolStore.teachers.length} دبیر`;

      appendLog('success', `اطلاعات مدرسه بارگذاری شد: ${els.globalSchoolCounts.textContent}`);
      notifySchoolListeners();
      return true;
    } catch (err) {
      appendLog('error', `خطا در بارگذاری اطلاعات مدرسه: ${err.message}`);
      setLogVisible(true);
      return false;
    } finally {
      els.globalLoadSchoolBtn.disabled = false;
      els.globalLoadSchoolBtn.textContent = '🔄 بروزرسانی اطلاعات مدرسه';
    }
  }

  function downloadCSVFile(filename, headers, rows) {
    const csvContent = window.SidaFileParser.generateCSV(headers, rows);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ===================== PRESERVED READ-ONLY SCANNER ===================== */

  function createEmptyBlueprint() {
    return {
      schemaVersion: '1.5',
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
    els.pauseScanBtn.textContent = scanState.isScanPaused ? '▶ ادامه' : '⏸ توقف موقت';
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
      els.scanStateBadge.textContent = 'اسکن ثبت شد';
      appendLog('success', 'اسکن ساختار سیدا با موفقیت کامل شد.');
    } catch (err) {
      els.scanStateBadge.className = 'state-badge state-stopped';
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
      els.scanStateBadge.className = 'state-badge state-stopped';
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
    els.pauseBtn.textContent = automatorState.isPaused ? '▶ ادامه' : '⏸ توقف موقت';
    els.exportErrorsBtn.disabled = automatorState.errorRecords.length === 0;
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
    downloadCSVFile,
    loadAllSchoolData,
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
    isFullPageMode
  };

  /* ===================== EVENT WIRING ===================== */

  if (isFullPageMode) {
    document.body.classList.add('full-page-mode');
    els.openFullPageBtn.classList.add('hidden');
    els.fullPageTabBar.classList.remove('hidden');
    refreshAvailableSidaTabs().then(() => checkActiveTabConnection());
  }

  els.openFullPageBtn.addEventListener('click', async () => {
    const tab = await getActiveTab();
    const targetParam = tab && tab.id ? `&targetTabId=${tab.id}` : '';
    chrome.tabs.create({ url: chrome.runtime.getURL(`popup.html?mode=full${targetParam}`) });
  });

  els.toggleLogTopBtn.addEventListener('click', () => setLogVisible(!logVisible));
  els.closeLogBtn.addEventListener('click', () => setLogVisible(false));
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
    if (!els.moreMenuDropdown.contains(e.target) && e.target !== els.moreMenuBtn) {
      closeMoreMenu();
    }
  });
  els.moreMenuDropdown.querySelectorAll('.more-item').forEach((btn) => {
    btn.addEventListener('click', () => openExtraView(btn.getAttribute('data-extra')));
  });
  els.extraViewBackBtn.addEventListener('click', () => switchMainTab(lastMainTab));

  // 6 Main tabs
  for (const t of MAIN_TABS) {
    t.btn.addEventListener('click', () => switchMainTab(t.name));
  }

  // Global loader & tab selector
  els.globalLoadSchoolBtn.addEventListener('click', loadAllSchoolData);
  els.sidaTabSelector.addEventListener('change', () => {
    linkedTargetTabId = els.sidaTabSelector.value ? parseInt(els.sidaTabSelector.value, 10) : null;
    checkActiveTabConnection();
  });
  els.refreshSidaTabsBtn.addEventListener('click', async () => {
    await refreshAvailableSidaTabs();
    await checkActiveTabConnection();
  });

  // Scanner events
  els.scanCurrentPageBtn.addEventListener('click', scanCurrentPageOnly);
  els.startFullScanBtn.addEventListener('click', startFullAutoScan);
  els.pauseScanBtn.addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (!tab) return;
    scanState.isScanPaused = !scanState.isScanPaused;
    chrome.tabs.sendMessage(tab.id, { type: scanState.isScanPaused ? 'PAUSE_CRAWL' : 'RESUME_CRAWL' }).catch(() => {});
    updateScannerUI();
  });
  els.stopScanBtn.addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (tab) chrome.tabs.sendMessage(tab.id, { type: 'STOP_CRAWL' }).catch(() => {});
  });
  els.exportBlueprintBtn.addEventListener('click', () => {
    const jsonText = JSON.stringify({ ...scanState.blueprint, exportedAt: new Date().toISOString() }, null, 2);
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sida-blueprint-${new Date().toISOString().slice(0, 16).replace(':', '-')}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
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
    const tab = await getActiveTab();
    if (tab) chrome.tabs.sendMessage(tab.id, { type: 'ABORT_CURRENT_ROW' }).catch(() => {});
  });
  els.exportErrorsBtn.addEventListener('click', () => {
    if (!automatorState.errorRecords.length) return;
    downloadCSVFile('sidadesk-excel-errors.csv', [...automatorState.headers, 'شماره ردیف', 'مرحله خطا', 'شرح خطا'], automatorState.errorRecords);
  });
  els.pickerBtn.addEventListener('click', async () => {
    const tab = await checkActiveTabConnection();
    if (!tab) return;
    automatorState.pickerActive = !automatorState.pickerActive;
    els.pickerBtn.textContent = automatorState.pickerActive ? '✖ لغو انتخاب المان (Esc)' : '🎯 انتخاب یک المان از صفحه';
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
      els.pickerBtn.textContent = '🎯 انتخاب یک المان از صفحه';
      els.pickerResultBox.classList.remove('hidden');
      els.pickerMeta.textContent = `تگ: <${msg.tagName}> — ${msg.text || ''}`;
      els.pickerSelectorOutput.textContent = msg.selector;
    } else if (msg.type === 'PICKER_CANCELLED') {
      automatorState.pickerActive = false;
      els.pickerBtn.textContent = '🎯 انتخاب یک المان از صفحه';
    }
  });

  chrome.storage.local.get([STORAGE_KEY_DELAY, STORAGE_KEY_BLUEPRINT], (res) => {
    if (res && typeof res[STORAGE_KEY_DELAY] === 'number') els.delayInput.value = String(res[STORAGE_KEY_DELAY]);
    if (res && res[STORAGE_KEY_BLUEPRINT]?.pages) scanState.blueprint = res[STORAGE_KEY_BLUEPRINT];
    updateScannerUI();
  });

  updateAutomatorUI();
  updateScannerUI();
  checkActiveTabConnection();
})();
