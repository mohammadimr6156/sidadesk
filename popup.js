/**
 * SidaDesk — Side Panel Controller (v1.1)
 * Manages:
 * 1. Read-Only Deep Sida Scanner (Auto-Menu Crawl, Current Page/Modal Snapshot,
 *    Client Bundle Intelligence, MAIN-world Write-Block Guard, Blueprint JSON Export)
 * 2. Batch CSV/XLSX Automator (Upload, Preview, Pause/Resume/Stop, Live Log, CSV Error Export)
 */
(function () {
  'use strict';

  const DEFAULT_DELAY_MS = 1500;
  const STORAGE_KEY_DELAY = 'sd_sida_delay_ms';
  const STORAGE_KEY_BLUEPRINT = 'sd_sida_blueprint_v11';

  const urlParams = new URLSearchParams(window.location.search);
  const isFullPageMode = urlParams.get('mode') === 'full';
  let linkedTargetTabId = urlParams.get('targetTabId') ? parseInt(urlParams.get('targetTabId'), 10) : null;

  const els = {
    connectionStatus: document.getElementById('connectionStatus'),
    openFullPageBtn: document.getElementById('openFullPageBtn'),
    fullPageTabBar: document.getElementById('fullPageTabBar'),
    sidaTabSelector: document.getElementById('sidaTabSelector'),
    refreshSidaTabsBtn: document.getElementById('refreshSidaTabsBtn'),
    tabBtnManage: document.getElementById('tabBtnManage'),
    tabBtnUnit: document.getElementById('tabBtnUnit'),
    tabBtnScanner: document.getElementById('tabBtnScanner'),
    tabBtnAutomator: document.getElementById('tabBtnAutomator'),
    tabBtnAbout: document.getElementById('tabBtnAbout'),
    tabPanelManage: document.getElementById('tabPanelManage'),
    tabPanelUnit: document.getElementById('tabPanelUnit'),
    tabPanelScanner: document.getElementById('tabPanelScanner'),
    tabPanelAutomator: document.getElementById('tabPanelAutomator'),
    tabPanelAbout: document.getElementById('tabPanelAbout'),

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

    // Automator elements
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

    // Log & Picker
    logContainer: document.getElementById('logContainer'),
    exportErrorsBtn: document.getElementById('exportErrorsBtn'),
    clearLogBtn: document.getElementById('clearLogBtn'),
    pickerBtn: document.getElementById('pickerBtn'),
    pickerResultBox: document.getElementById('pickerResultBox'),
    pickerMeta: document.getElementById('pickerMeta'),
    pickerSelectorOutput: document.getElementById('pickerSelectorOutput'),
    copySelectorBtn: document.getElementById('copySelectorBtn')
  };

  function createEmptyBlueprint() {
    return {
      schemaVersion: '1.1',
      exportedAt: null,
      portal: {
        origin: '',
        title: '',
        frameworks: []
      },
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

  const state = {
    headers: [],
    rows: [],
    expectedColumns: null,
    isRunning: false,
    isPaused: false,
    isStopped: false,
    isScanning: false,
    isScanPaused: false,
    pickerActive: false,
    successCount: 0,
    errorCount: 0,
    processedCount: 0,
    errorRecords: [],
    pauseResolver: null,
    blueprint: createEmptyBlueprint()
  };

  /* ===================== TABS & LOGGING ===================== */

  function switchTab(tabName) {
    const tabs = [
      { name: 'manage', btn: els.tabBtnManage, panel: els.tabPanelManage },
      { name: 'unit', btn: els.tabBtnUnit, panel: els.tabPanelUnit },
      { name: 'scanner', btn: els.tabBtnScanner, panel: els.tabPanelScanner },
      { name: 'automator', btn: els.tabBtnAutomator, panel: els.tabPanelAutomator },
      { name: 'about', btn: els.tabBtnAbout, panel: els.tabPanelAbout }
    ];
    for (const t of tabs) {
      const active = t.name === tabName;
      if (t.btn) {
        t.btn.classList.toggle('active', active);
        t.btn.setAttribute('aria-selected', String(active));
      }
      if (t.panel) {
        t.panel.classList.toggle('hidden', !active);
      }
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
  }

  function setRunBadge(status, label) {
    els.runStateBadge.className = `state-badge state-${status}`;
    els.runStateBadge.textContent = label;
  }

  function setScanBadge(status, label) {
    els.scanStateBadge.className = `state-badge state-${status}`;
    els.scanStateBadge.textContent = label;
  }

  /* ===================== TAB CONNECTION & INJECTION ===================== */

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
    if (!exists) {
      linkedTargetTabId = matchingTabs[0].id;
    }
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
    if (!pingAfter || !pingAfter.ok) {
      throw new Error('اسکریپت صفحه پاسخ نداد.');
    }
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
      appendLog('warn', `هشدار تزریق محافظ شبکه MAIN world: ${err.message}`);
    }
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
      state.expectedColumns = info.columns || null;
      els.connectionStatus.className = 'status-pill status-connected';
      els.connectionStatus.textContent = 'متصل به صفحه فعال';
      if (state.headers.length > 0) renderColumnPreview();
      return tab;
    } catch (_) {
      els.connectionStatus.className = 'status-pill status-disconnected';
      els.connectionStatus.textContent = 'عدم اتصال به تب';
      return null;
    }
  }

  /* ===================== BLUEPRINT MANAGEMENT & SCANNER ===================== */

  function persistBlueprint() {
    try {
      chrome.storage.local.set({ [STORAGE_KEY_BLUEPRINT]: state.blueprint });
    } catch (_) {}
  }

  function mergePageIntoBlueprint(snap) {
    if (!snap) return;
    const bp = state.blueprint;

    try {
      const u = new URL(snap.url);
      if (!bp.portal.origin) bp.portal.origin = u.origin;
    } catch (_) {}
    if (snap.title && !bp.portal.title) bp.portal.title = snap.title;
    if (Array.isArray(snap.frameworks)) {
      const mergedFw = new Set([...(bp.portal.frameworks || []), ...snap.frameworks]);
      bp.portal.frameworks = Array.from(mergedFw);
    }

    // If a modal is open, distinguish key so underlying page isn't overwritten
    let pageKey = snap.key;
    if (snap.modals && snap.modals.length > 0) {
      const modalTitles = snap.modals.map((m) => m.title || 'modal').join('+');
      pageKey = `${snap.key} [پنجره: ${modalTitles}]`;
    }
    snap.key = pageKey;

    const existingIdx = bp.pages.findIndex((p) => p.key === pageKey);
    if (existingIdx >= 0) {
      bp.pages[existingIdx] = snap;
    } else {
      bp.pages.push(snap);
    }
  }

  function mergeBundleIntel(bundleIntel) {
    if (!bundleIntel) return;
    const cur = state.blueprint.clientBundleIntelligence;
    const mergeUnique = (a, b) => Array.from(new Set([...(a || []), ...(b || [])])).sort();
    cur.scannedScripts = mergeUnique(cur.scannedScripts, bundleIntel.scannedScripts);
    cur.lazyChunksDiscovered = Math.max(cur.lazyChunksDiscovered || 0, bundleIntel.lazyChunksDiscovered || 0);
    cur.routes = mergeUnique(cur.routes, bundleIntel.routes);
    cur.apiEndpoints = mergeUnique(cur.apiEndpoints, bundleIntel.apiEndpoints);
    cur.componentSelectors = mergeUnique(cur.componentSelectors, bundleIntel.componentSelectors);
    cur.formControlNames = mergeUnique(cur.formControlNames, bundleIntel.formControlNames);
    if (Array.isArray(bundleIntel.chunkModules) && bundleIntel.chunkModules.length > 0) {
      const modMap = new Map();
      for (const m of cur.chunkModules || []) modMap.set(m.file, m);
      for (const m of bundleIntel.chunkModules) modMap.set(m.file, m);
      cur.chunkModules = Array.from(modMap.values());
    }
  }

  function mergeStorageIntel(storageIntel) {
    if (!storageIntel) return;
    state.blueprint.storageIntelligence = storageIntel;
  }

  function mergeMenuDomSnapshots(snaps) {
    if (!Array.isArray(snaps) || snaps.length === 0) return;
    const existing = state.blueprint.menuDomSnapshots || [];
    const seen = new Set(existing.map((s) => s.stage));
    for (const s of snaps) {
      if (!seen.has(s.stage)) {
        existing.push(s);
        seen.add(s.stage);
      }
    }
    state.blueprint.menuDomSnapshots = existing.slice(0, 6);
  }

  function mergeAngularJsIntel(ngIntel) {
    if (!ngIntel) return;
    const cur = state.blueprint.angularJsIntelligence || {};
    state.blueprint.angularJsIntelligence = {
      detected: Boolean(ngIntel.detected || cur.detected),
      angularVersion: ngIntel.angularVersion || cur.angularVersion || null,
      rootMenuItems:
        Array.isArray(ngIntel.rootMenuItems) && ngIntel.rootMenuItems.length > 0
          ? ngIntel.rootMenuItems
          : cur.rootMenuItems || [],
      extraRootMenus: Object.keys(ngIntel.extraRootMenus || {}).length > 0 ? ngIntel.extraRootMenus : cur.extraRootMenus || {},
      requireJsBaseUrl: ngIntel.requireJsBaseUrl || cur.requireJsBaseUrl || '',
      routes: Array.isArray(ngIntel.routes) && ngIntel.routes.length > 0 ? ngIntel.routes : cur.routes || [],
      controllersScanned: Math.max(ngIntel.controllersScanned || 0, cur.controllersScanned || 0),
      viewsScanned: Math.max(ngIntel.viewsScanned || 0, cur.viewsScanned || 0),
      discoveredApis: Array.from(new Set([...(cur.discoveredApis || []), ...(ngIntel.discoveredApis || [])])).sort(),
      routeModules:
        Array.isArray(ngIntel.routeModules) && ngIntel.routeModules.length > 0 ? ngIntel.routeModules : cur.routeModules || [],
      appJsRouteSnippet: ngIntel.appJsRouteSnippet || cur.appJsRouteSnippet || ''
    };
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
    for (const n of nodes) {
      total += 1 + countTreeMenus(n.children);
    }
    return total;
  }

  function mergeLiveApis(apis) {
    if (!Array.isArray(apis) || apis.length === 0) return;
    const map = new Map();
    for (const item of state.blueprint.liveReadOnlyApis || []) {
      map.set(`${item.method} ${item.path}`, item);
    }
    for (const item of apis) {
      map.set(`${item.method} ${item.path}`, item);
    }
    state.blueprint.liveReadOnlyApis = Array.from(map.values());
  }

  function mergeBlockedWrites(blocked) {
    if (!Array.isArray(blocked) || blocked.length === 0) return;
    state.blueprint.blockedWriteRequests = [
      ...(state.blueprint.blockedWriteRequests || []),
      ...blocked
    ];
  }

  function updateScannerUI() {
    const bp = state.blueprint;
    const pagesCount = bp.pages.length;
    const menusCount = Math.max(
      countTreeMenus(bp.navigationTree),
      countAngularMenuItems(bp.angularJsIntelligence?.rootMenuItems)
    );
    const controlsCount = bp.pages.reduce(
      (sum, p) =>
        sum +
        (p.controls ? p.controls.length : 0) +
        (p.modals ? p.modals.reduce((ms, m) => ms + (m.controls ? m.controls.length : 0), 0) : 0),
      0
    );
    const tablesCount = bp.pages.reduce((sum, p) => sum + (p.tables ? p.tables.length : 0), 0);
    const allApiSet = new Set([
      ...(bp.clientBundleIntelligence?.apiEndpoints || []),
      ...(bp.angularJsIntelligence?.discoveredApis || []),
      ...(bp.liveReadOnlyApis || []).map((a) => a.path)
    ]);
    const totalRoutes = Math.max(
      bp.clientBundleIntelligence?.routes?.length || 0,
      bp.angularJsIntelligence?.routes?.length || 0
    );
    const apisCount = totalRoutes + allApiSet.size;
    const blockedCount = (bp.blockedWriteRequests || []).length;

    els.scanStatPages.textContent = String(pagesCount);
    els.scanStatMenus.textContent = String(menusCount);
    els.scanStatControls.textContent = String(controlsCount);
    els.scanStatTables.textContent = String(tablesCount);
    els.scanStatApis.textContent = String(apisCount);
    els.scanStatBlocked.textContent = String(blockedCount);

    const hasData = pagesCount > 0 || apisCount > 0 || menusCount > 0;
    els.exportBlueprintBtn.disabled = !hasData;

    els.startFullScanBtn.disabled = state.isScanning || state.isRunning;
    els.scanCurrentPageBtn.disabled = state.isScanning || state.isRunning;
    els.pauseScanBtn.disabled = !state.isScanning;
    els.stopScanBtn.disabled = !state.isScanning;
    els.pauseScanBtn.textContent = state.isScanPaused ? '▶ ادامه اسکن' : '⏸ توقف موقت';
  }

  async function scanCurrentPageOnly() {
    if (state.isScanning || state.isRunning) return;
    const tab = await checkActiveTabConnection();
    if (!tab) {
      appendLog('error', 'اتصال به تب فعال برقرار نشد. لطفاً تب سیدا را باز کنید.');
      return;
    }

    state.isScanning = true;
    setScanBadge('running', 'در حال اسکن...');
    updateScannerUI();
    appendLog('info', 'در حال اسکن غیرفعال صفحه/پنجره فعلی و تحلیل کد کلاینت (بدون هیچ کلیکی)...');

    try {
      await ensureWriteGuardInjected(tab.id);
      const res = await chrome.tabs.sendMessage(tab.id, {
        type: 'SCAN_CURRENT_PAGE',
        includeBundles: true
      });

      if (!res || !res.ok) {
        throw new Error(res?.error || 'اسکن با خطا مواجه شد.');
      }

      mergePageIntoBlueprint(res.pageSnapshot);
      if (Array.isArray(res.navigationTree) && res.navigationTree.length > 0) {
        state.blueprint.navigationTree = res.navigationTree;
      }
      mergeStorageIntel(res.storageIntel);
      mergeMenuDomSnapshots(res.menuDomSnapshots);
      mergeBundleIntel(res.bundleIntel);
      mergeAngularJsIntel(res.angularJsIntel);
      mergeLiveApis(res.liveReadOnlyApis);
      mergeBlockedWrites(res.blockedWriteRequests);
      persistBlueprint();

      const snap = res.pageSnapshot;
      const modalInfo = snap.modals?.length ? `، ${snap.modals.length} پنجره باز` : '';
      const ng = res.angularJsIntel || {};
      const totalMenus = countAngularMenuItems(ng.rootMenuItems);
      appendLog(
        'success',
        `اسکن جامع بدون کلیک کامل شد: «${snap.heading}» (${snap.controls.length} المان${modalInfo}) | AngularJS: ${totalMenus} منو، ${ng.routes?.length || 0} مسیر، ${ng.controllersScanned || 0} کنترلر JS، ${ng.viewsScanned || 0} قالب HTML، ${ng.discoveredApis?.length || 0} API جدید.`
      );
      setScanBadge('done', 'اسکن ثبت شد');
    } catch (err) {
      appendLog('error', `خطا در اسکن صفحه فعلی: ${err.message}`);
      setScanBadge('idle', 'آماده اسکن');
    } finally {
      state.isScanning = false;
      updateScannerUI();
    }
  }

  async function startFullAutoScan() {
    if (state.isScanning || state.isRunning) return;
    const tab = await checkActiveTabConnection();
    if (!tab) {
      appendLog('error', 'اتصال به تب فعال برقرار نشد. لطفاً تب سیدا را باز کنید.');
      return;
    }

    const delayMs = Math.max(400, Math.min(15000, parseInt(els.scanDelayInput.value, 10) || 1500));
    const maxPages = Math.max(5, Math.min(300, parseInt(els.scanMaxPagesInput.value, 10) || 60));
    els.scanDelayInput.value = String(delayMs);
    els.scanMaxPagesInput.value = String(maxPages);

    state.isScanning = true;
    state.isScanPaused = false;
    setScanBadge('running', 'در حال اسکن کل سیدا...');
    updateScannerUI();

    appendLog(
      'info',
      `شروع اسکن خودکار فقط‌خواندنی کل سیدا (حداکثر ${maxPages} صفحه، تأخیر ${delayMs}ms، محافظ نوشتن فعال)...`
    );

    try {
      await ensureWriteGuardInjected(tab.id);
      const res = await chrome.tabs.sendMessage(tab.id, {
        type: 'START_AUTO_CRAWL',
        delayMs,
        maxPages
      });

      if (!res || !res.ok) {
        throw new Error(res?.error || 'اسکن خودکار با خطا مواجه شد.');
      }

      for (const page of res.pages || []) {
        mergePageIntoBlueprint(page);
      }
      if (Array.isArray(res.navigationTree) && res.navigationTree.length > 0) {
        state.blueprint.navigationTree = res.navigationTree;
      }
      mergeStorageIntel(res.storageIntel);
      mergeMenuDomSnapshots(res.menuDomSnapshots);
      mergeBundleIntel(res.bundleIntel);
      mergeAngularJsIntel(res.angularJsIntel);
      mergeLiveApis(res.liveReadOnlyApis);
      mergeBlockedWrites(res.blockedWriteRequests);
      persistBlueprint();

      if (res.stopped) {
        setScanBadge('stopped', 'اسکن لغو شد');
        appendLog('warn', `اسکن خودکار توسط کاربر متوقف شد. داده‌های جمع‌آوری‌شده تا این لحظه در نقشه ذخیره شدند.`);
      } else {
        setScanBadge('done', 'اسکن کامل شد');
        appendLog(
          'success',
          `اسکن جامع سیدا تکمیل شد! اکنون می‌توانید فایل sida-blueprint.json را دانلود کنید.`
        );
      }
    } catch (err) {
      setScanBadge('stopped', 'خطا در اسکن');
      appendLog('error', `خطا در اسکن خودکار: ${err.message}`);
    } finally {
      state.isScanning = false;
      state.isScanPaused = false;
      updateScannerUI();
    }
  }

  async function toggleScanPause() {
    if (!state.isScanning) return;
    const tab = await getActiveTab();
    if (!tab || !tab.id) return;

    state.isScanPaused = !state.isScanPaused;
    await chrome.tabs
      .sendMessage(tab.id, { type: state.isScanPaused ? 'PAUSE_CRAWL' : 'RESUME_CRAWL' })
      .catch(() => {});

    setScanBadge(state.isScanPaused ? 'paused' : 'running', state.isScanPaused ? 'توقف موقت اسکن' : 'در حال اسکن...');
    appendLog('warn', state.isScanPaused ? 'اسکن خودکار به‌صورت موقت متوقف شد.' : 'ادامه اسکن خودکار...');
    updateScannerUI();
  }

  async function stopFullScan() {
    if (!state.isScanning) return;
    const tab = await getActiveTab();
    if (tab && tab.id) {
      chrome.tabs.sendMessage(tab.id, { type: 'STOP_CRAWL' }).catch(() => {});
    }
  }

  function exportBlueprintJSON() {
    const bp = {
      ...state.blueprint,
      exportedAt: new Date().toISOString(),
      stats: {
        pagesScanned: state.blueprint.pages.length,
        menuItemsFound: Math.max(
          countTreeMenus(state.blueprint.navigationTree),
          countAngularMenuItems(state.blueprint.angularJsIntelligence?.rootMenuItems)
        ),
        angularJsDetected: Boolean(state.blueprint.angularJsIntelligence?.detected),
        angularJsRoutesFound: state.blueprint.angularJsIntelligence?.routes?.length || 0,
        angularJsControllersScanned: state.blueprint.angularJsIntelligence?.controllersScanned || 0,
        angularJsViewsScanned: state.blueprint.angularJsIntelligence?.viewsScanned || 0,
        angularJsApisFound: state.blueprint.angularJsIntelligence?.discoveredApis?.length || 0,
        storageKeysFound:
          (state.blueprint.storageIntelligence?.localStorageKeys?.length || 0) +
          (state.blueprint.storageIntelligence?.sessionStorageKeys?.length || 0),
        scriptsScanned: state.blueprint.clientBundleIntelligence?.scannedScripts?.length || 0,
        lazyChunksDiscovered: state.blueprint.clientBundleIntelligence?.lazyChunksDiscovered || 0,
        bundleRoutesFound: state.blueprint.clientBundleIntelligence?.routes?.length || 0,
        bundleApisFound: state.blueprint.clientBundleIntelligence?.apiEndpoints?.length || 0,
        liveApisObserved: state.blueprint.liveReadOnlyApis?.length || 0,
        blockedWriteRequests: state.blueprint.blockedWriteRequests?.length || 0
      }
    };

    const jsonText = JSON.stringify(bp, null, 2);
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const now = new Date();
    const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}`;

    const a = document.createElement('a');
    a.href = url;
    a.download = `sida-blueprint-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    appendLog('success', `فایل نقشه جامع سیدا (${bp.stats.pagesScanned} صفحه) دانلود شد.`);
  }

  function resetBlueprint() {
    state.blueprint = createEmptyBlueprint();
    persistBlueprint();
    setScanBadge('idle', 'آماده اسکن');
    updateScannerUI();
    appendLog('info', 'نقشه ذخیره‌شده پاک شد.');
  }

  /* ===================== BATCH AUTOMATOR (CSV / XLSX) ===================== */

  function updateProgressUI() {
    const total = state.rows.length;
    const processed = state.processedCount;
    const remaining = Math.max(0, total - processed);
    const pct = total > 0 ? Math.round((processed / total) * 100) : 0;

    els.statTotal.textContent = String(total);
    els.statSuccess.textContent = String(state.successCount);
    els.statError.textContent = String(state.errorCount);
    els.statRemaining.textContent = String(remaining);

    els.progressPercent.textContent = `${pct}%`;
    els.progressBarFill.style.width = `${pct}%`;
    els.progressBarTrack.setAttribute('aria-valuenow', String(pct));

    els.exportErrorsBtn.disabled = state.errorRecords.length === 0;
  }

  function updateButtonsUI() {
    const hasRows = state.rows.length > 0;
    els.startBtn.disabled = !hasRows || state.isRunning || state.isScanning;
    els.pauseBtn.disabled = !state.isRunning;
    els.stopBtn.disabled = !state.isRunning;
    els.fileInput.disabled = state.isRunning;

    els.pauseBtn.textContent = state.isPaused ? '▶ ادامه' : '⏸ توقف موقت';
  }

  function renderColumnPreview() {
    els.columnsList.innerHTML = '';
    const parser = window.SidaFileParser;
    const expected = state.expectedColumns || {};
    const expectedGroups = Object.entries(expected);
    const matchedGroupKeys = new Set();

    for (const header of state.headers) {
      const chip = document.createElement('span');
      const normHeader = parser.normalizeForMatch(header);
      let isMatched = false;

      for (const [groupKey, aliases] of expectedGroups) {
        if (aliases.some((a) => parser.normalizeForMatch(a) === normHeader)) {
          isMatched = true;
          matchedGroupKeys.add(groupKey);
        }
      }

      chip.className = isMatched ? 'chip chip-matched' : 'chip';
      chip.textContent = header;
      els.columnsList.appendChild(chip);
    }

    if (expectedGroups.length > 0) {
      const missing = expectedGroups
        .filter(([k]) => !matchedGroupKeys.has(k))
        .map(([, aliases]) => aliases[0]);

      if (missing.length > 0) {
        els.columnWarning.textContent =
          `توجه: ستون‌های مورد انتظار (${missing.join('، ')}) در فایل پیدا نشدند. نام ستون‌ها را در فایل یا در selectors.js بررسی کنید.`;
        els.columnWarning.classList.remove('hidden');
      } else {
        els.columnWarning.classList.add('hidden');
      }
    } else {
      els.columnWarning.classList.add('hidden');
    }
  }

  async function handleFileSelected(file) {
    if (!file) return;
    try {
      const parsed = await window.SidaFileParser.parseFile(file);
      state.headers = parsed.headers;
      state.rows = parsed.rows;
      state.successCount = 0;
      state.errorCount = 0;
      state.processedCount = 0;
      state.errorRecords = [];

      els.fileNameValue.textContent = file.name;
      els.rowCountBadge.textContent = `${parsed.rows.length} ردیف`;
      els.filePreview.classList.remove('hidden');

      renderColumnPreview();
      updateProgressUI();
      updateButtonsUI();
      setRunBadge('idle', 'آماده اجرا');

      appendLog('info', `فایل «${file.name}» با موفقیت خوانده شد (${parsed.rows.length} ردیف و ${parsed.headers.length} ستون).`);
    } catch (err) {
      appendLog('error', `خطا در خواندن فایل: ${err.message}`);
    }
  }

  async function waitWhilePaused() {
    while (state.isPaused && !state.isStopped) {
      await new Promise((resolve) => {
        state.pauseResolver = resolve;
      });
    }
  }

  async function delayInterruptible(ms) {
    const step = 100;
    let elapsed = 0;
    while (elapsed < ms) {
      if (state.isStopped) return;
      if (state.isPaused) {
        await waitWhilePaused();
        if (state.isStopped) return;
      }
      const chunk = Math.min(step, ms - elapsed);
      await new Promise((r) => setTimeout(r, chunk));
      elapsed += chunk;
    }
  }

  function summarizeRow(row) {
    return Object.entries(row)
      .filter(([k]) => k !== '__rowNumber')
      .map(([, v]) => v)
      .filter(Boolean)
      .slice(0, 3)
      .join(' | ');
  }

  async function startAutomation() {
    if (state.isRunning || state.isScanning || state.rows.length === 0) return;

    const tab = await checkActiveTabConnection();
    if (!tab) {
      appendLog('error', 'اتصال به تب فعال برقرار نشد. لطفاً تب صفحه سیدا را باز کنید.');
      return;
    }

    const delayMs = Math.max(200, Math.min(30000, parseInt(els.delayInput.value, 10) || DEFAULT_DELAY_MS));
    els.delayInput.value = String(delayMs);

    state.isRunning = true;
    state.isPaused = false;
    state.isStopped = false;
    state.successCount = 0;
    state.errorCount = 0;
    state.processedCount = 0;
    state.errorRecords = [];

    setRunBadge('running', 'در حال اجرا...');
    updateProgressUI();
    updateButtonsUI();
    updateScannerUI();
    appendLog('info', `شروع پردازش ${state.rows.length} ردیف با تأخیر ${delayMs} میلی‌ثانیه...`);

    for (let i = 0; i < state.rows.length; i++) {
      if (state.isStopped) break;
      if (state.isPaused) {
        await waitWhilePaused();
        if (state.isStopped) break;
      }

      const row = state.rows[i];
      const rowLabel = `ردیف ${i + 1} (سطر ${row.__rowNumber || i + 2} فایل)`;
      const summary = summarizeRow(row);

      let result;
      try {
        result = await chrome.tabs.sendMessage(tab.id, { type: 'EXECUTE_ROW', row });
      } catch (err) {
        result = { success: false, stepLabel: 'ارتباط با صفحه', error: `قطع ارتباط با تب صفحه: ${err.message}` };
      }

      if (state.isStopped) {
        appendLog('warn', `${rowLabel} به دلیل لغو عملیات متوقف شد.`);
        break;
      }

      state.processedCount++;

      if (result && result.success) {
        state.successCount++;
        appendLog('success', `${rowLabel} با موفقیت ثبت شد.${summary ? ` (${summary})` : ''}`);
      } else {
        state.errorCount++;
        const stepLabel = result?.stepLabel || 'نامشخص';
        const errMsg = result?.error || 'خطای نامشخص';
        appendLog('error', `${rowLabel} خطا داد [${stepLabel}]: ${errMsg}`);

        state.errorRecords.push({
          ...row,
          'شماره ردیف فایل': row.__rowNumber || i + 2,
          'مرحله خطا': stepLabel,
          'شرح خطا': errMsg,
          'زمان ثبت خطا': getTimeString()
        });
      }

      updateProgressUI();
      if (i < state.rows.length - 1 && !state.isStopped) {
        await delayInterruptible(delayMs);
      }
    }

    const wasStopped = state.isStopped;
    state.isRunning = false;
    state.isPaused = false;
    state.isStopped = false;
    state.pauseResolver = null;

    if (wasStopped) {
      setRunBadge('stopped', 'لغو شد');
      appendLog('warn', `عملیات توسط کاربر لغو شد. (موفق: ${state.successCount} | خطا: ${state.errorCount})`);
    } else {
      setRunBadge('done', 'تکمیل شد');
      appendLog('info', `پایان عملیات! موفق: ${state.successCount} | خطا: ${state.errorCount} از کل ${state.rows.length} ردیف.`);
    }

    updateProgressUI();
    updateButtonsUI();
    updateScannerUI();
  }

  function togglePause() {
    if (!state.isRunning) return;
    state.isPaused = !state.isPaused;
    if (state.isPaused) {
      setRunBadge('paused', 'متوقف (موقت)');
      appendLog('warn', 'اجرا به‌صورت موقت متوقف شد.');
    } else {
      setRunBadge('running', 'در حال اجرا...');
      appendLog('info', 'ادامه اجرا از ردیف بعدی...');
      if (state.pauseResolver) {
        state.pauseResolver();
        state.pauseResolver = null;
      }
    }
    updateButtonsUI();
  }

  async function stopAutomation() {
    if (!state.isRunning) return;
    state.isStopped = true;
    state.isPaused = false;
    if (state.pauseResolver) {
      state.pauseResolver();
      state.pauseResolver = null;
    }
    const tab = await getActiveTab();
    if (tab && tab.id) {
      chrome.tabs.sendMessage(tab.id, { type: 'ABORT_CURRENT_ROW' }).catch(() => {});
    }
  }

  function exportErrorsCSV() {
    if (state.errorRecords.length === 0) return;

    const exportHeaders = ['شماره ردیف فایل', ...state.headers, 'مرحله خطا', 'شرح خطا', 'زمان ثبت خطا'];
    const csvContent = window.SidaFileParser.generateCSV(exportHeaders, state.errorRecords);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const now = new Date();
    const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}`;

    const a = document.createElement('a');
    a.href = url;
    a.download = `sida-errors-${stamp}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    appendLog('info', `گزارش خطاها (${state.errorRecords.length} ردیف) با فرمت CSV ذخیره شد.`);
  }

  /* ===================== SELECTOR PICKER & RUNTIME MESSAGES ===================== */

  async function togglePicker() {
    const tab = await checkActiveTabConnection();
    if (!tab) {
      appendLog('error', 'برای استفاده از ابزار شناسایی المان، ابتدا تب صفحه هدف را باز کنید.');
      return;
    }
    state.pickerActive = !state.pickerActive;
    els.pickerBtn.textContent = state.pickerActive ? '✖ لغو انتخاب المان (Esc)' : '🎯 انتخاب یک المان از صفحه';
    await chrome.tabs.sendMessage(tab.id, { type: state.pickerActive ? 'START_PICKER' : 'STOP_PICKER' });
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg) return;

    if (msg.type === 'SCAN_PROGRESS') {
      if (msg.pageSnapshot) mergePageIntoBlueprint(msg.pageSnapshot);
      if (msg.bundleIntel) mergeBundleIntel(msg.bundleIntel);
      if (msg.angularJsIntel) mergeAngularJsIntel(msg.angularJsIntel);
      if (msg.storageIntel) mergeStorageIntel(msg.storageIntel);
      if (msg.message) appendLog(msg.level || 'info', msg.message);
      persistBlueprint();
      updateScannerUI();
    } else if (msg.type === 'PICKER_RESULT') {
      state.pickerActive = false;
      els.pickerBtn.textContent = '🎯 انتخاب یک المان از صفحه';
      els.pickerResultBox.classList.remove('hidden');
      els.pickerMeta.textContent = `تگ: <${msg.tagName}>${msg.text ? ` — متن: «${msg.text}»` : ''}`;
      els.pickerSelectorOutput.textContent = msg.selector;
      appendLog('info', `المان شناسایی شد: ${msg.selector}`);
    } else if (msg.type === 'PICKER_CANCELLED') {
      state.pickerActive = false;
      els.pickerBtn.textContent = '🎯 انتخاب یک المان از صفحه';
    }
  });

  async function ensureUnitBridgeInjected(tabId) {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['unit-bridge.js'],
      world: 'MAIN'
    });
  }

  async function sendUnitBridgeCommand(tabId, action, payload = {}, timeoutMs = 35000) {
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

  window.SidaDeskPanel = {
    appendLog,
    getTimeString,
    checkActiveTabConnection,
    sendUnitBridgeCommand,
    downloadCSVFile,
    isFullPageMode
  };

  /* ===================== FULL-PAGE MODE & EVENT LISTENERS ===================== */

  if (isFullPageMode) {
    document.body.classList.add('full-page-mode');
    if (els.openFullPageBtn) els.openFullPageBtn.classList.add('hidden');
    if (els.fullPageTabBar) els.fullPageTabBar.classList.remove('hidden');
    refreshAvailableSidaTabs().then(() => checkActiveTabConnection());
  }

  if (els.openFullPageBtn) {
    els.openFullPageBtn.addEventListener('click', async () => {
      const tab = await getActiveTab();
      const targetParam = tab && tab.id ? `&targetTabId=${tab.id}` : '';
      const fullUrl = chrome.runtime.getURL(`popup.html?mode=full${targetParam}`);
      chrome.tabs.create({ url: fullUrl });
    });
  }

  if (els.sidaTabSelector) {
    els.sidaTabSelector.addEventListener('change', () => {
      linkedTargetTabId = els.sidaTabSelector.value ? parseInt(els.sidaTabSelector.value, 10) : null;
      checkActiveTabConnection();
    });
  }

  if (els.refreshSidaTabsBtn) {
    els.refreshSidaTabsBtn.addEventListener('click', async () => {
      await refreshAvailableSidaTabs();
      await checkActiveTabConnection();
    });
  }

  els.tabBtnManage.addEventListener('click', () => switchTab('manage'));
  els.tabBtnUnit.addEventListener('click', () => switchTab('unit'));
  els.tabBtnScanner.addEventListener('click', () => switchTab('scanner'));
  els.tabBtnAutomator.addEventListener('click', () => switchTab('automator'));
  els.tabBtnAbout.addEventListener('click', () => switchTab('about'));

  els.startFullScanBtn.addEventListener('click', startFullAutoScan);
  els.pauseScanBtn.addEventListener('click', toggleScanPause);
  els.stopScanBtn.addEventListener('click', stopFullScan);
  els.scanCurrentPageBtn.addEventListener('click', scanCurrentPageOnly);
  els.exportBlueprintBtn.addEventListener('click', exportBlueprintJSON);
  els.resetBlueprintBtn.addEventListener('click', resetBlueprint);

  els.fileInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) handleFileSelected(file);
    e.target.value = '';
  });

  ['dragenter', 'dragover'].forEach((evt) => {
    els.dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!state.isRunning) els.dropZone.classList.add('drag-over');
    });
  });

  ['dragleave', 'drop'].forEach((evt) => {
    els.dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      e.stopPropagation();
      els.dropZone.classList.remove('drag-over');
    });
  });

  els.dropZone.addEventListener('drop', (e) => {
    if (state.isRunning) return;
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) handleFileSelected(file);
  });

  els.delayInput.addEventListener('change', () => {
    const val = Math.max(200, Math.min(30000, parseInt(els.delayInput.value, 10) || DEFAULT_DELAY_MS));
    els.delayInput.value = String(val);
    chrome.storage.local.set({ [STORAGE_KEY_DELAY]: val });
  });

  els.startBtn.addEventListener('click', startAutomation);
  els.pauseBtn.addEventListener('click', togglePause);
  els.stopBtn.addEventListener('click', stopAutomation);
  els.exportErrorsBtn.addEventListener('click', exportErrorsCSV);

  els.clearLogBtn.addEventListener('click', () => {
    els.logContainer.innerHTML = '<div class="log-empty">گزارش پاک شد.</div>';
  });

  els.pickerBtn.addEventListener('click', togglePicker);

  els.copySelectorBtn.addEventListener('click', async () => {
    const text = els.pickerSelectorOutput.textContent || '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      const prev = els.copySelectorBtn.textContent;
      els.copySelectorBtn.textContent = 'کپی شد ✓';
      setTimeout(() => {
        els.copySelectorBtn.textContent = prev;
      }, 1400);
    } catch (_) {
      appendLog('warn', 'امکان کپی خودکار وجود نداشت؛ لطفاً متن را دستی کپی کنید.');
    }
  });

  if (chrome.tabs && chrome.tabs.onActivated) {
    chrome.tabs.onActivated.addListener(() => {
      if (!state.isRunning && !state.isScanning) checkActiveTabConnection();
    });
  }
  if (chrome.tabs && chrome.tabs.onUpdated) {
    chrome.tabs.onUpdated.addListener((_tabId, changeInfo) => {
      if (changeInfo.status === 'complete' && !state.isRunning && !state.isScanning) {
        checkActiveTabConnection();
      }
    });
  }

  chrome.storage.local.get([STORAGE_KEY_DELAY, STORAGE_KEY_BLUEPRINT], (res) => {
    if (res && typeof res[STORAGE_KEY_DELAY] === 'number') {
      els.delayInput.value = String(res[STORAGE_KEY_DELAY]);
    }
    if (res && res[STORAGE_KEY_BLUEPRINT] && Array.isArray(res[STORAGE_KEY_BLUEPRINT].pages)) {
      state.blueprint = res[STORAGE_KEY_BLUEPRINT];
    }
    updateScannerUI();
  });

  updateProgressUI();
  updateButtonsUI();
  updateScannerUI();
  checkActiveTabConnection();
})();
