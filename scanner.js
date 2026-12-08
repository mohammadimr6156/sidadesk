/**
 * SidaDesk — Deep Read-Only Sida Scanner (v1.2)
 *
 * Strictly read-only scanner tailored for Angular + Kendo UI portals like Sida:
 * 1. Storage Intelligence: extracts localStorage & sessionStorage JSON trees (menus/roles/config).
 * 2. Full Client Bundle + Lazy Chunk Intelligence: discovers & statically fetches ALL Angular
 *    lazy-loaded JS chunks referenced by runtime/main bundles (GET static .js only, zero clicks)
 *    to extract EVERY route, API endpoint, component selector, formControlName, and Persian label.
 * 3. DOM Diff Multi-Level Submenu Crawler: detects newly revealed submenu panels/items regardless
 *    of CSS class names (via before/after visibility diff), traverses up to 3 menu levels safely
 *    under strict blacklist + MAIN-world Write-Block Guard.
 * 4. Deep Page/Modal DOM Extraction: controls, Kendo dropdowns, options, tables, sample rows,
 *    toolbar buttons, unique CSS selectors, XPaths, and sidebar DOM snapshots.
 */
(function (root) {
  'use strict';

  const DANGEROUS_TEXT_KEYWORDS = [
    'ثبت',
    'ذخیره',
    'تایید نهایی',
    'تأیید نهایی',
    'حذف',
    'پاک کردن',
    'ویرایش',
    'اصلاح',
    'ایجاد',
    'جدید',
    'افزودن',
    'تغییر دوره',
    'بستن دوره',
    'تغییر سمت',
    'سمت ها',
    'سمت‌ها',
    'خروج',
    'تغییر رمز',
    'رمز عبور',
    'چاپ',
    'پرینت',
    'ارسال',
    'ابطال',
    'قفل',
    'انتقال',
    'بروزرسانی',
    'مستندات',
    'ویدیو آموزشی',
    'سامانه فروش',
    'سامانه پرورشی',
    'save',
    'delete',
    'remove',
    'create',
    'edit',
    'update',
    'submit',
    'logout',
    'signout',
    'print',
    'download'
  ];

  const MENU_CONTAINER_SELECTORS = [
    'aside',
    'nav',
    '.sidebar',
    '.side-menu',
    '.right-menu',
    '.main-menu',
    '.menu-container',
    '[class*="sidebar"]',
    '[class*="sidemenu"]',
    '[class*="nav-menu"]',
    'ul:has(> li.menu-system)'
  ];

  function normalizeText(str) {
    return String(str ?? '')
      .replace(/\uFEFF/g, '')
      .replace(/[\u064A\u0649]/g, 'ی')
      .replace(/\u0643/g, 'ک')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function isDangerousLabel(text) {
    const norm = normalizeText(text).toLowerCase();
    if (!norm) return true;
    return DANGEROUS_TEXT_KEYWORDS.some((kw) => norm.includes(normalizeText(kw).toLowerCase()));
  }

  /* ===================== SELECTOR & XPATH GENERATORS ===================== */

  function escapeCss(str) {
    if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
      return CSS.escape(str);
    }
    return String(str).replace(/([!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~])/g, '\\$1');
  }

  function buildUniqueSelector(el) {
    if (!el || el.nodeType !== 1) return '';

    if (el.id && !/^\d+$/.test(el.id) && !/^k-\d+/.test(el.id)) {
      const idSel = `#${escapeCss(el.id)}`;
      try {
        if (document.querySelectorAll(idSel).length === 1) return idSel;
      } catch (_) {}
    }

    const attrPriority = ['data-testid', 'formcontrolname', 'name', 'aria-label', 'ng-reflect-name', 'routerlink'];
    for (const attr of attrPriority) {
      const val = el.getAttribute(attr);
      if (val && val.length < 100) {
        const tag = el.tagName.toLowerCase();
        const attrSel = `${tag}[${attr}="${val.replace(/"/g, '\\"')}"]`;
        try {
          if (document.querySelectorAll(attrSel).length === 1) return attrSel;
        } catch (_) {}
      }
    }

    const parts = [];
    let current = el;
    while (current && current.nodeType === 1 && current !== document.body && parts.length < 6) {
      let part = current.tagName.toLowerCase();
      if (current.id && !/^\d+$/.test(current.id) && !/^k-\d+/.test(current.id)) {
        part = `#${escapeCss(current.id)}`;
        parts.unshift(part);
        break;
      }

      const stableClasses = Array.from(current.classList || [])
        .filter((c) => c && !/^(ng-|k-state-|active|focus|hover|open|show|selected|mat-focused)/.test(c))
        .slice(0, 2);
      if (stableClasses.length > 0) {
        part += '.' + stableClasses.map(escapeCss).join('.');
      }

      const parent = current.parentElement;
      if (parent) {
        const siblings = Array.from(parent.children).filter((s) => s.tagName === current.tagName);
        if (siblings.length > 1) {
          part += `:nth-of-type(${siblings.indexOf(current) + 1})`;
        }
      }

      parts.unshift(part);
      const candidate = parts.join(' > ');
      try {
        if (document.querySelectorAll(candidate).length === 1) return candidate;
      } catch (_) {}
      current = current.parentElement;
    }

    return parts.join(' > ');
  }

  function buildXPath(el) {
    if (!el || el.nodeType !== 1) return '';
    if (el.id && !/^k-\d+/.test(el.id)) {
      return `//*[@id="${el.id.replace(/"/g, '\\"')}"]`;
    }
    const segs = [];
    let curr = el;
    while (curr && curr.nodeType === 1 && segs.length < 8) {
      const tag = curr.tagName.toLowerCase();
      let idx = 1;
      let sib = curr.previousElementSibling;
      while (sib) {
        if (sib.tagName === curr.tagName) idx++;
        sib = sib.previousElementSibling;
      }
      segs.unshift(`${tag}[${idx}]`);
      if (curr.parentElement === document.body) break;
      curr = curr.parentElement;
    }
    return '//' + segs.join('/');
  }

  function findNearbyLabel(el) {
    if (!el) return '';
    if (el.id) {
      const lbl = document.querySelector(`label[for="${escapeCss(el.id)}"]`);
      if (lbl) return normalizeText(lbl.textContent);
    }
    const direct = el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('title');
    if (direct) return normalizeText(direct);

    const parentLabel = el.closest('label');
    if (parentLabel) {
      const clone = parentLabel.cloneNode(true);
      clone.querySelectorAll('input,select,textarea,button').forEach((n) => n.remove());
      const txt = normalizeText(clone.textContent);
      if (txt) return txt;
    }

    const group = el.closest('.form-group, .k-form-field, .row, .col, [class*="field"], [class*="input"]');
    if (group) {
      const lbl = group.querySelector('label, .control-label, .k-label, .form-label');
      if (lbl && lbl !== el) return normalizeText(lbl.textContent);
    }

    const prev = el.previousElementSibling;
    if (prev && ['LABEL', 'SPAN', 'DIV'].includes(prev.tagName)) {
      const t = normalizeText(prev.textContent);
      if (t && t.length <= 60) return t;
    }
    return '';
  }

  /* ===================== STORAGE INTELLIGENCE (v1.3 — REDACTS SENSITIVE TOKENS) ===================== */

  const SENSITIVE_STORAGE_KEY_REGEX = /(token|password|passwd|secret|authorization|cookie|jwt|shaadpassword)/i;

  function redactSensitiveFields(value, depth = 0) {
    if (value === null || value === undefined || depth > 6) return value;
    if (Array.isArray(value)) return value.map((item) => redactSensitiveFields(item, depth + 1));
    if (typeof value === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(value)) {
        if (SENSITIVE_STORAGE_KEY_REGEX.test(k)) {
          out[k] = '[REDACTED]';
        } else {
          out[k] = redactSensitiveFields(v, depth + 1);
        }
      }
      return out;
    }
    return value;
  }

  function findMenuLikeArrays(obj, pathPrefix = '', out = [], depth = 0) {
    if (!obj || depth > 5 || out.length >= 10) return out;
    if (Array.isArray(obj)) {
      if (obj.length >= 2 && typeof obj[0] === 'object' && obj[0] !== null) {
        const keys = Object.keys(obj[0]).map((k) => k.toLowerCase());
        const hasTitle = keys.some((k) => /(title|name|text|label|caption|menuname|persian)/.test(k));
        const hasNav = keys.some((k) => /(url|path|route|link|children|child|sub|parent|menu|page|code|id)/.test(k));
        if (hasTitle && hasNav) {
          out.push({ path: pathPrefix, count: obj.length, items: obj });
          return out;
        }
      }
      return out;
    }
    if (typeof obj === 'object') {
      for (const [k, v] of Object.entries(obj)) {
        if (v && typeof v === 'object') {
          findMenuLikeArrays(v, pathPrefix ? `${pathPrefix}.${k}` : k, out, depth + 1);
        }
      }
    }
    return out;
  }

  function readWebStorage(storageObj, storageName) {
    const entries = {};
    const menuCandidates = [];
    if (!storageObj) return { entries, menuCandidates, keyCount: 0 };

    try {
      for (let i = 0; i < storageObj.length; i++) {
        const key = storageObj.key(i);
        if (!key) continue;
        if (SENSITIVE_STORAGE_KEY_REGEX.test(key)) {
          entries[key] = '[REDACTED]';
          continue;
        }
        const raw = storageObj.getItem(key) || '';

        // Skip giant base64 blobs (>300KB) while recording their size
        if (raw.length > 300000) {
          entries[key] = `[Large string: ${raw.length} chars]`;
          continue;
        }

        const trimmed = raw.trim();
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
          try {
            const parsed = redactSensitiveFields(JSON.parse(trimmed));
            entries[key] = parsed;
            findMenuLikeArrays(parsed, `${storageName}.${key}`, menuCandidates, 0);
            continue;
          } catch (_) {}
        }

        entries[key] = raw.length > 4000 ? raw.slice(0, 4000) + '...[truncated]' : raw;
      }
    } catch (_) {}

    return {
      entries,
      menuCandidates,
      keyCount: Object.keys(entries).length
    };
  }

  function extractStorageIntelligence() {
    const local = readWebStorage(window.localStorage, 'localStorage');
    const session = readWebStorage(window.sessionStorage, 'sessionStorage');
    return {
      localStorageKeys: Object.keys(local.entries),
      sessionStorageKeys: Object.keys(session.entries),
      localStorage: local.entries,
      sessionStorage: session.entries,
      discoveredMenuTrees: [...local.menuCandidates, ...session.menuCandidates]
    };
  }

  /* ===================== FRAMEWORK & PAGE INTELLIGENCE ===================== */

  function detectFrameworks() {
    const hints = [];
    if (document.querySelector('[ng-version], [_nghost-], [_ngcontent-], app-root')) hints.push('Angular');
    if (document.querySelector('.k-grid, .k-dropdown, kendo-grid, kendo-dropdownlist, .k-widget')) hints.push('Kendo UI');
    if (document.querySelector('.p-datatable, .p-dropdown, p-table')) hints.push('PrimeNG');
    if (document.querySelector('.mat-table, .mat-select, .mat-form-field')) hints.push('Angular Material');
    if (document.querySelector('.select2, .select2-container')) hints.push('Select2');
    if (document.querySelector('.btn-primary, .form-control, .modal')) hints.push('Bootstrap');
    if (document.querySelector('[data-reactroot]') || document.getElementById('root')?._reactRootContainer) hints.push('React');
    return hints;
  }

  function detectPageHeading() {
    const selectors = [
      'main h1',
      'main h2',
      '.page-title',
      '.content-header h1',
      '.content-header h2',
      '.breadcrumb .active',
      '.card-title',
      '.title-page',
      'h1',
      'h2',
      'h3'
    ];
    for (const sel of selectors) {
      const nodes = document.querySelectorAll(sel);
      for (const n of nodes) {
        if (!isVisible(n)) continue;
        const txt = normalizeText(n.textContent);
        if (txt && txt.length >= 2 && txt.length <= 120) return txt;
      }
    }
    return normalizeText(document.title);
  }

  function extractControlsFromRoot(rootEl, { skipTableBody = true } = {}) {
    const controls = [];
    const seen = new Set();

    const query = [
      'select',
      'input:not([type="hidden"])',
      'textarea',
      'button',
      'a.btn',
      '[role="button"]',
      '[role="combobox"]',
      'kendo-dropdownlist',
      'kendo-combobox',
      'kendo-multiselect',
      'kendo-datepicker',
      'p-dropdown',
      'mat-select',
      '.k-dropdown:not(kendo-dropdownlist .k-dropdown)',
      '.k-combobox:not(kendo-combobox .k-combobox)'
    ].join(', ');

    const nodes = rootEl.querySelectorAll(query);
    for (const el of nodes) {
      if (seen.has(el)) continue;
      if (skipTableBody && el.closest('tbody') && !el.closest('[role="dialog"], .modal, .k-dialog')) {
        continue;
      }
      if (el.closest('li.menu-system, nav, aside') && rootEl === document) {
        continue;
      }

      seen.add(el);
      const tag = el.tagName.toLowerCase();
      let kind = tag;
      if (tag === 'input') kind = `input:${(el.getAttribute('type') || 'text').toLowerCase()}`;
      else if (tag.startsWith('kendo-') || el.classList.contains('k-dropdown') || el.classList.contains('k-combobox')) {
        kind = tag.startsWith('kendo-') ? tag : 'kendo-dropdown';
      }

      const record = {
        kind,
        tag,
        label: findNearbyLabel(el),
        text: normalizeText(el.textContent).slice(0, 80),
        id: el.id || '',
        name: el.getAttribute('name') || '',
        formControlName: el.getAttribute('formcontrolname') || el.getAttribute('ng-reflect-name') || '',
        placeholder: el.getAttribute('placeholder') || '',
        visible: isVisible(el),
        disabled: Boolean(el.disabled || el.getAttribute('aria-disabled') === 'true' || el.classList.contains('k-state-disabled')),
        selector: buildUniqueSelector(el),
        xpath: buildXPath(el)
      };

      if (tag === 'select') {
        record.options = Array.from(el.options || [])
          .slice(0, 120)
          .map((o) => ({ value: o.value, text: normalizeText(o.textContent) }));
        record.currentValue = el.value;
      } else if (tag === 'input' || tag === 'textarea') {
        const t = (el.getAttribute('type') || 'text').toLowerCase();
        if (t !== 'password') record.currentValue = el.value || '';
      }

      controls.push(record);
    }

    return controls;
  }

  function extractTables(rootEl) {
    const tables = [];
    const containers = new Set();

    rootEl.querySelectorAll('kendo-grid, .k-grid, table').forEach((el) => {
      const kendoParent = el.closest('kendo-grid, .k-grid');
      containers.add(kendoParent || el);
    });

    for (const container of containers) {
      if (!isVisible(container)) continue;

      const headerNodes = container.querySelectorAll('thead th, .k-grid-header th, [role="columnheader"]');
      const headers = Array.from(headerNodes)
        .map((th) => normalizeText(th.textContent))
        .filter((t) => t.length > 0);

      const bodyRows = Array.from(
        container.querySelectorAll('tbody tr, .k-grid-content tbody tr, [role="rowgroup"] [role="row"]')
      ).filter((tr) => tr.querySelectorAll('td, [role="gridcell"]').length > 0);

      const sampleRows = [];
      for (const tr of bodyRows.slice(0, 5)) {
        const cells = Array.from(tr.querySelectorAll('td, [role="gridcell"]'));
        const rowObj = {};
        cells.forEach((td, idx) => {
          const key = headers[idx] || `col_${idx + 1}`;
          rowObj[key] = normalizeText(td.textContent).slice(0, 120);
        });
        sampleRows.push(rowObj);
      }

      const rowActionButtons = [];
      if (bodyRows[0]) {
        bodyRows[0].querySelectorAll('button, a, [role="button"]').forEach((btn) => {
          const txt = normalizeText(btn.textContent || btn.getAttribute('title') || btn.getAttribute('aria-label'));
          rowActionButtons.push({
            text: txt,
            selector: buildUniqueSelector(btn),
            classes: Array.from(btn.classList || []).slice(0, 4)
          });
        });
      }

      const pager = container.querySelector('.k-pager-wrap, .pagination, [class*="pager"]');
      tables.push({
        selector: buildUniqueSelector(container),
        headers,
        visibleRowCount: bodyRows.length,
        paginationText: pager ? normalizeText(pager.textContent).slice(0, 120) : '',
        rowActionButtons,
        sampleRows
      });
    }

    return tables;
  }

  function extractOpenModals() {
    const modals = [];
    const modalNodes = document.querySelectorAll(
      '[role="dialog"], .modal.show, .modal.visible, .k-dialog, .k-window, .cdk-overlay-pane .mat-dialog-container, .swal2-popup'
    );
    for (const m of modalNodes) {
      if (!isVisible(m)) continue;
      const titleEl = m.querySelector('h1, h2, h3, h4, .modal-title, .k-dialog-title, .k-window-title');
      modals.push({
        selector: buildUniqueSelector(m),
        title: titleEl ? normalizeText(titleEl.textContent) : '',
        controls: extractControlsFromRoot(m, { skipTableBody: false })
      });
    }
    return modals;
  }

  function extractMenuDomSnapshot() {
    const menuEl =
      document.querySelector('li.menu-system')?.closest('aside, nav, div, ul') ||
      document.querySelector('aside, nav, .sidebar, .side-menu');
    if (!menuEl) return null;
    return {
      selector: buildUniqueSelector(menuEl),
      outerHtmlPreview: menuEl.outerHTML.replace(/\s+/g, ' ').slice(0, 6000)
    };
  }

  function extractNavigationTree() {
    const items = [];
    const seenKeys = new Set();

    const candidateContainers = [];
    for (const sel of MENU_CONTAINER_SELECTORS) {
      try {
        document.querySelectorAll(sel).forEach((el) => candidateContainers.push(el));
      } catch (_) {}
    }

    const menuSystems = document.querySelectorAll('li.menu-system');
    if (menuSystems.length > 0 && menuSystems[0].parentElement) {
      candidateContainers.unshift(menuSystems[0].parentElement);
    }

    for (const rootContainer of candidateContainers) {
      const links = rootContainer.querySelectorAll(
        'a, li.menu-system > a, li[routerlink], [role="menuitem"], .nav-link, .menu-item'
      );
      for (const el of links) {
        const label = normalizeText(el.textContent || el.getAttribute('title') || el.getAttribute('aria-label'));
        const href = el.getAttribute('href') || el.getAttribute('routerlink') || '';
        const selector = buildUniqueSelector(el);
        const key = `${label}|${href}|${selector}`;
        if (!label || seenKeys.has(key)) continue;
        seenKeys.add(key);

        items.push({
          label,
          href,
          selector,
          visible: isVisible(el),
          safeToCrawl: !isDangerousLabel(label),
          children: []
        });
      }
    }

    return items;
  }

  function scanCurrentPageSnapshot({ menuPath = [], isModalSnapshot = false } = {}) {
    return {
      key: `${window.location.pathname}${window.location.hash} | ${detectPageHeading()}`,
      url: window.location.href,
      pathname: window.location.pathname,
      hash: window.location.hash,
      title: normalizeText(document.title),
      heading: detectPageHeading(),
      menuPath,
      isModalSnapshot,
      scannedAt: new Date().toISOString(),
      frameworks: detectFrameworks(),
      controls: extractControlsFromRoot(document, { skipTableBody: true }),
      tables: extractTables(document),
      modals: extractOpenModals()
    };
  }

  /* ===================== PASSIVE CLIENT BUNDLE + LAZY CHUNK ANALYZER (v1.2) ===================== */

  function discoverLazyChunkUrls(scriptText, baseUrl) {
    const urls = new Set();

    const resolveRel = (filename) => {
      try {
        const clean = filename.replace(/^\/+/, '');
        const u = new URL(clean, baseUrl);
        if (u.origin === window.location.origin) urls.add(u.href);
      } catch (_) {}
    };

    // 1. Direct chunk references like "chunk-ABCD1234.js" or "123.a1b2c3d4e5.js"
    const directRe = /["'`]([a-zA-Z0-9_./-]*(?:chunk-[a-zA-Z0-9_-]+|[a-zA-Z0-9_-]+-[a-f0-9]{8,20}|\d+\.[a-f0-9]{8,20})\.js)["'`]/gi;
    let m;
    while ((m = directRe.exec(scriptText)) !== null) {
      resolveRel(m[1]);
    }

    // 2. Webpack 4/5 runtime chunk maps: ({0:"name",1:"name2"}[e]||e)+"."+{0:"hash1",1:"hash2"}[e]+".js"
    const webpackMapRe = /\{((?:\s*(?:["']?[\w-]+["']?\s*:\s*["'][a-zA-Z0-9_.-]+["']\s*,?\s*)){2,})\}\[[^\]]+\]\s*\+\s*["']\.js["']/g;
    while ((m = webpackMapRe.exec(scriptText)) !== null) {
      const hashPairs = m[1];
      const pairRe = /["']?([\w-]+)["']?\s*:\s*["']([a-zA-Z0-9_.-]+)["']/g;
      let pm;
      // Check if preceded by a name map within 800 chars
      const preceding = scriptText.slice(Math.max(0, m.index - 800), m.index);
      const nameMap = {};
      const nameMapMatch = preceding.match(/\{((?:\s*(?:["']?[\w-]+["']?\s*:\s*["'][a-zA-Z0-9_.-]+["']\s*,?\s*)){1,})\}\[[^\]]+\]/);
      if (nameMapMatch) {
        let nm;
        const npRe = /["']?([\w-]+)["']?\s*:\s*["']([a-zA-Z0-9_.-]+)["']/g;
        while ((nm = npRe.exec(nameMapMatch[1])) !== null) {
          nameMap[nm[1]] = nm[2];
        }
      }
      while ((pm = pairRe.exec(hashPairs)) !== null) {
        const id = pm[1];
        const hash = pm[2];
        const prefix = nameMap[id] || id;
        resolveRel(`${prefix}.${hash}.js`);
      }
    }

    return Array.from(urls);
  }

  function extractIntelFromScript(text, fileName) {
    const routes = new Set();
    const apis = new Set();
    const components = new Set();
    const formControls = new Set();
    const persianLabels = new Set();

    let m;
    const routeRe = /\bpath\s*:\s*['"]([a-zA-Z0-9_\-/:]{2,110})['"]/g;
    while ((m = routeRe.exec(text)) !== null) {
      if (!m[1].includes('http') && m[1] !== '**') routes.add(m[1]);
    }

    const routerLinkRe = /routerLink["']?\s*[,:=]\s*["']([/#a-zA-Z0-9_\-]{2,110})["']/g;
    while ((m = routerLinkRe.exec(text)) !== null) {
      routes.add(m[1]);
    }

    const apiRe = /['"`]((?:https?:\/\/[^'"`\s]+)?\/?(?:api|Api|API|v\d+)\/[a-zA-Z0-9_\-/.{}]{2,130})['"`]/g;
    while ((m = apiRe.exec(text)) !== null) {
      apis.add(m[1]);
    }

    const compRe = /\bselector\s*:\s*['"]((?:app|sida|page|cmp|medu|frm|grd|dlg)-[a-zA-Z0-9_-]{2,60})['"]/g;
    while ((m = compRe.exec(text)) !== null) {
      components.add(m[1]);
    }

    const fcRe = /formControlName["']?\s*[,:=]\s*["']([a-zA-Z0-9_]{2,55})["']/g;
    while ((m = fcRe.exec(text)) !== null) {
      formControls.add(m[1]);
    }

    // Meaningful Persian UI strings inside compiled templates / controllers
    const faRe = /["']([\u0600-\u06FF][\u0600-\u06FF0-9\u06F0-\u06F9\s\u200C\-_/()+]{2,55})["']/g;
    while ((m = faRe.exec(text)) !== null) {
      const cleaned = normalizeText(m[1]);
      if (cleaned.length >= 3 && persianLabels.size < 45) {
        persianLabels.add(cleaned);
      }
    }

    // AngularJS $scope action methods (e.g., $scope.save = function, $scope.deleteCourse = ...)
    const scopeMethods = new Set();
    const smRe = /\$scope\.([a-zA-Z0-9_]{2,45})\s*=\s*(?:async\s*)?function/g;
    while ((m = smRe.exec(text)) !== null) {
      scopeMethods.add(m[1]);
    }

    return {
      file: fileName,
      routes: Array.from(routes),
      apis: Array.from(apis),
      components: Array.from(components),
      formControls: Array.from(formControls),
      scopeMethods: Array.from(scopeMethods),
      samplePersianLabels: Array.from(persianLabels)
    };
  }

  /* ===================== ANGULARJS 1.x FULL ROUTE + CONTROLLER + VIEW SCANNER (v1.3) ===================== */

  function parseAppJsRoutes(appJsText) {
    const discovered = [];
    if (!appJsText) return discovered;
    const seen = new Set();

    const pushRoute = (item) => {
      const key = `${item.path}|${item.controllerUrl || ''}|${item.templateUrl || ''}|${item.resolveName || ''}`;
      if (seen.has(key)) return;
      seen.add(key);
      discovered.push(item);
    };

    let m;
    // Pattern 1: .when('/path', route.resolve('ControllerBaseName', 'subdir/', ...))
    const resolveRe = /\.when\(\s*['"]([^'"]+)['"]\s*,\s*[a-zA-Z0-9_$.]+\.resolve\(\s*['"]([^'"]+)['"](?:\s*,\s*['"]([^'"]*)['"])?/g;
    while ((m = resolveRe.exec(appJsText)) !== null) {
      pushRoute({
        path: m[1],
        resolveName: m[2],
        resolveSubDir: m[3] || ''
      });
    }

    // Pattern 2: .when('/path', angularAMD.route({ ... })) OR .when('/path', { ... })
    const whenAmdRe = /\.when\(\s*['"]([^'"]+)['"]\s*,\s*(?:[a-zA-Z0-9_$.]+\(\s*)?\{([\s\S]{10,900}?)\}\s*\)?/g;
    while ((m = whenAmdRe.exec(appJsText)) !== null) {
      const body = m[2];
      const tpl = (body.match(/templateUrl\s*:\s*['"]([^'"]+)['"]/) || [])[1] || '';
      const ctrl = (body.match(/controller\s*:\s*['"]([^'"]+)['"]/) || [])[1] || '';
      const ctrlUrl = (body.match(/controllerUrl\s*:\s*['"]([^'"]+)['"]/) || [])[1] || '';
      const title = (body.match(/(?:title|pageTitle|name)\s*:\s*['"]([^'"]+)['"]/) || [])[1] || '';
      if (tpl || ctrl || ctrlUrl) {
        pushRoute({ path: m[1], title, templateUrl: tpl, controller: ctrl, controllerUrl: ctrlUrl });
      }
    }

    // Pattern 3: UI-Router .state('name', { url: '...', templateUrl: '...', controllerUrl: '...' })
    const stateRe = /\.state\(\s*['"]([^'"]+)['"]\s*,\s*(?:[a-zA-Z0-9_$.]+\(\s*)?\{([\s\S]{10,900}?)\}/g;
    while ((m = stateRe.exec(appJsText)) !== null) {
      const body = m[2];
      const url = (body.match(/url\s*:\s*['"]([^'"]+)['"]/) || [])[1] || m[1];
      const tpl = (body.match(/templateUrl\s*:\s*['"]([^'"]+)['"]/) || [])[1] || '';
      const ctrl = (body.match(/controller\s*:\s*['"]([^'"]+)['"]/) || [])[1] || '';
      const ctrlUrl = (body.match(/controllerUrl\s*:\s*['"]([^'"]+)['"]/) || [])[1] || '';
      if (tpl || ctrl || ctrlUrl) {
        pushRoute({ path: url, title: m[1], templateUrl: tpl, controller: ctrl, controllerUrl: ctrlUrl });
      }
    }

    return discovered;
  }

  function parseViewHtmlTemplate(htmlText) {
    const out = { ngModels: [], ngClicks: [], ids: [], buttons: [], inputs: [], selects: [] };
    if (!htmlText) return out;

    const addUnique = (arr, val, limit = 60) => {
      const v = normalizeText(val);
      if (v && !arr.includes(v) && arr.length < limit) arr.push(v);
    };

    try {
      if (typeof DOMParser === 'function') {
        const doc = new DOMParser().parseFromString(htmlText, 'text/html');
        doc.querySelectorAll('[ng-model]').forEach((el) => addUnique(out.ngModels, el.getAttribute('ng-model')));
        doc.querySelectorAll('[ng-click]').forEach((el) => {
          const text = normalizeText(el.textContent || el.getAttribute('title') || el.getAttribute('value'));
          const clickExpr = el.getAttribute('ng-click');
          addUnique(out.ngClicks, text ? `${text} => ${clickExpr}` : clickExpr);
        });
        doc.querySelectorAll('[id]').forEach((el) => addUnique(out.ids, `${el.tagName.toLowerCase()}#${el.id}`));
        doc.querySelectorAll('button, input[type="button"], input[type="submit"]').forEach((el) => {
          const label = normalizeText(el.textContent || el.getAttribute('value') || el.getAttribute('title'));
          if (label) addUnique(out.buttons, label);
        });
        doc.querySelectorAll('input:not([type="hidden"]), textarea').forEach((el) => {
          const desc = el.getAttribute('ng-model') || el.getAttribute('name') || el.id || el.getAttribute('placeholder');
          if (desc) addUnique(out.inputs, desc);
        });
        doc.querySelectorAll('select, [kendo-drop-down-list], [kendo-combo-box], combobox, popup-course, popup-teacher, popup-class-room, popup-course-group').forEach((el) => {
          const desc =
            el.getAttribute('ng-model') ||
            el.getAttribute('k-options') ||
            el.getAttribute('id') ||
            el.tagName.toLowerCase();
          if (desc) addUnique(out.selects, desc);
        });
        return out;
      }
    } catch (_) {}

    return out;
  }

  function resolveAssetUrl(rawPath, baseUrl) {
    if (!rawPath) return null;
    try {
      let clean = String(rawPath).trim();
      if (/^https?:\/\//i.test(clean)) {
        const u = new URL(clean);
        return u.origin === window.location.origin ? u.href : null;
      }
      // Sida stores paths like "Sida/App/views/..." without a leading slash
      if (/^(sida|app)\//i.test(clean)) {
        clean = '/' + clean;
      }
      const u = new URL(clean, clean.startsWith('/') ? window.location.origin : baseUrl || window.location.origin + '/');
      return u.origin === window.location.origin ? u.href : null;
    } catch (_) {
      return null;
    }
  }

  function deriveControllerPath(route) {
    if (route.controllerUrl) return route.controllerUrl;
    if (route.templateUrl && route.controller) {
      const cleanTpl = String(route.templateUrl).split('?')[0];
      const lastSlash = cleanTpl.lastIndexOf('/');
      const dir = lastSlash >= 0 ? cleanTpl.slice(0, lastSlash + 1) : '';
      const ctrlFile = route.controller.endsWith('.js') ? route.controller : `${route.controller}.js`;
      return dir + ctrlFile;
    }
    return '';
  }

  function extractApiCallSnippets(jsText) {
    const snippets = [];
    if (!jsText) return snippets;
    const re = /(dataService\.[a-zA-Z0-9_]+\s*\(|[\s\W]\$http(?:\.[a-zA-Z0-9_]+)?\s*\(|['"`]\/?api\/[a-zA-Z0-9_/-]+['"`])/gi;
    let m;
    const seenIdx = [];
    while ((m = re.exec(jsText)) !== null && snippets.length < 35) {
      const idx = m.index;
      if (seenIdx.some((prev) => Math.abs(prev - idx) < 160)) continue;
      seenIdx.push(idx);
      const start = Math.max(0, idx - 120);
      const end = Math.min(jsText.length, idx + 320);
      snippets.push(jsText.slice(start, end).replace(/\s+/g, ' ').trim());
    }
    return snippets;
  }

  async function scanAngularJsPortal({ maxControllers = 140, maxViews = 100 } = {}) {
    const reply = await sendGuardCommand('EXTRACT_ANGULARJS_MAP');
    const ngMap = (reply && reply.angularJsMap) || { detected: false, rootMenuItems: [], routes: [] };

    const baseUrl = resolveAssetUrl(ngMap.requireJsBaseUrl || '/', window.location.href) || window.location.origin + '/';

    // Also inspect app.js & routeResolver.js (if loaded) to catch any lazy routes not yet registered on $route
    let appJsRoutes = [];
    const scriptUrls = Array.from(document.querySelectorAll('script[src]')).map((s) => s.src);
    if (typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function') {
      performance.getEntriesByType('resource').forEach((e) => {
        if (e.name && /(app\.js|routeResolver\.js)/i.test(e.name)) scriptUrls.push(e.name);
      });
    }

    let routeDirs = { controllers: '/Sida/app/controllers/', views: '/Sida/app/views/' };
    let appJsRouteSnippet = '';
    for (const sUrl of Array.from(new Set(scriptUrls))) {
      if (!/(app\.js|routeResolver\.js)(\?|$)/i.test(sUrl)) continue;
      try {
        const txt = await (await fetch(sUrl, { cache: 'force-cache', credentials: 'same-origin' })).text();
        if (/routeResolver\.js/i.test(sUrl)) {
          const cDir = txt.match(/controllersDirectory\s*=\s*['"]([^'"]+)['"]/);
          const vDir = txt.match(/viewsDirectory\s*=\s*['"]([^'"]+)['"]/);
          if (cDir) routeDirs.controllers = cDir[1];
          if (vDir) routeDirs.views = vDir[1];
        } else {
          appJsRoutes = parseAppJsRoutes(txt);
          const idx = txt.search(/(\.when\(|angularAMD\.route|\$routeProvider|\$stateProvider)/);
          if (idx >= 0) {
            appJsRouteSnippet = txt.slice(Math.max(0, idx - 100), idx + 2400);
          }
        }
      } catch (_) {}
    }

    // Merge $route.routes + app.js parsed routes
    const routeByPath = new Map();
    for (const r of ngMap.routes || []) {
      routeByPath.set(r.path, { ...r });
    }
    for (const ar of appJsRoutes) {
      const existing = routeByPath.get(ar.path) || { path: ar.path };
      if (!existing.controllerUrl && ar.controllerUrl) existing.controllerUrl = ar.controllerUrl;
      if (!existing.templateUrl && ar.templateUrl) existing.templateUrl = ar.templateUrl;
      if (!existing.controller && ar.controller) existing.controller = ar.controller;
      if (!existing.title && ar.title) existing.title = ar.title;
      if (ar.resolveName) {
        const sub = ar.resolveSubDir || '';
        const baseName = ar.resolveName.charAt(0).toLowerCase() + ar.resolveName.slice(1);
        if (!existing.controllerUrl) {
          existing.controllerUrl = `${routeDirs.controllers}${sub}${baseName}Controller.js`;
        }
        if (!existing.templateUrl) {
          existing.templateUrl = `${routeDirs.views}${sub}${baseName}.html`;
        }
      }
      routeByPath.set(ar.path, existing);
    }

    const allRoutes = Array.from(routeByPath.values());

    // Fetch static controller .js files & view .html templates in parallel batches (100% read-only GET)
    const routeModules = [];
    const discoveredApis = new Set();
    let controllersScanned = 0;
    let viewsScanned = 0;

    // Prioritize key Unit Selection & Course Group routes first, then general school routes
    const topUnitRegex = /(unitSelection|courseGroup|poodemaniUnitSelection|naghseEntekhabeCourseGroup|selectCourseReport|studentSearch|classRoom|SchoolClasses)/i;
    const priorityRegex = /(select|unit|course|vahed|entekhab|class|student|group|teacher|score|grade|register)/i;
    const sortedRoutes = allRoutes.slice().sort((a, b) => {
      const aStr = `${a.path} ${a.title || ''} ${a.controller || ''} ${a.templateUrl || ''}`;
      const bStr = `${b.path} ${b.title || ''} ${b.controller || ''} ${b.templateUrl || ''}`;
      const aScore = (topUnitRegex.test(aStr) ? 2 : 0) + (priorityRegex.test(aStr) ? 1 : 0);
      const bScore = (topUnitRegex.test(bStr) ? 2 : 0) + (priorityRegex.test(bStr) ? 1 : 0);
      return bScore - aScore;
    });

    const targetRoutes = sortedRoutes.slice(0, maxControllers);
    const BATCH = 8;

    for (let i = 0; i < targetRoutes.length; i += BATCH) {
      const slice = targetRoutes.slice(i, i + BATCH);
      await Promise.all(
        slice.map(async (route) => {
          const derivedCtrlPath = deriveControllerPath(route);
          const isTopUnitRoute = topUnitRegex.test(
            `${route.path} ${route.title || ''} ${route.controller || ''} ${route.templateUrl || ''}`
          );

          const mod = {
            path: route.path,
            title: route.title || '',
            controller: route.controller || '',
            controllerUrl: derivedCtrlPath,
            templateUrl: route.templateUrl || '',
            apis: [],
            scopeMethods: [],
            persianLabels: [],
            apiCallSnippets: [],
            viewStructure: null
          };

          // 1. Fetch static controller .js (derived from templateUrl + controller if controllerUrl omitted)
          if (derivedCtrlPath) {
            let ctrlPath = derivedCtrlPath;
            if (!ctrlPath.endsWith('.js') && !ctrlPath.includes('.js?')) ctrlPath += '.js';
            const ctrlUrl = resolveAssetUrl(ctrlPath, baseUrl);
            if (ctrlUrl) {
              try {
                const res = await fetch(ctrlUrl, { cache: 'force-cache', credentials: 'same-origin' });
                if (res.ok) {
                  const jsText = await res.text();
                  controllersScanned++;
                  const intel = extractIntelFromScript(jsText, ctrlPath.split('/').pop());
                  mod.apis = intel.apis;
                  mod.scopeMethods = intel.scopeMethods;
                  mod.persianLabels = intel.samplePersianLabels;
                  intel.apis.forEach((a) => discoveredApis.add(a));
                  if (isTopUnitRoute) {
                    mod.apiCallSnippets = extractApiCallSnippets(jsText);
                    mod.controllerSource = jsText.slice(0, 30000);
                  }
                }
              } catch (_) {}
            }
          }

          // 2. Fetch static view .html template (up to maxViews)
          if (route.templateUrl && viewsScanned < maxViews) {
            const tplUrl = resolveAssetUrl(route.templateUrl, baseUrl);
            if (tplUrl) {
              try {
                const res = await fetch(tplUrl, { cache: 'force-cache', credentials: 'same-origin' });
                if (res.ok) {
                  const htmlText = await res.text();
                  viewsScanned++;
                  mod.viewStructure = parseViewHtmlTemplate(htmlText);
                  if (isTopUnitRoute) {
                    mod.viewHtmlSource = htmlText.slice(0, 16000);
                  }
                }
              } catch (_) {}
            }
          }

          if (mod.apis.length || mod.scopeMethods.length || mod.viewStructure || mod.controllerSource) {
            routeModules.push(mod);
          }
        })
      );
    }

    return {
      detected: ngMap.detected,
      angularVersion: ngMap.angularVersion,
      rootMenuItems: ngMap.rootMenuItems || [],
      extraRootMenus: ngMap.extraRootMenus || {},
      requireJsBaseUrl: ngMap.requireJsBaseUrl || '',
      routes: allRoutes,
      controllersScanned,
      viewsScanned,
      discoveredApis: Array.from(discoveredApis).sort(),
      routeModules,
      appJsRouteSnippet
    };
  }

  async function scanClientBundles({ maxChunks = 100 } = {}) {
    const initialUrls = new Set();
    let assetBaseUrl = window.location.origin + '/';

    document.querySelectorAll('script[src]').forEach((s) => {
      try {
        const u = new URL(s.src, window.location.origin);
        if (u.origin === window.location.origin) {
          initialUrls.add(u.href);
          if (/(main|runtime)/i.test(u.pathname)) {
            assetBaseUrl = u.href.slice(0, u.href.lastIndexOf('/') + 1);
          }
        }
      } catch (_) {}
    });

    if (typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function') {
      performance.getEntriesByType('resource').forEach((entry) => {
        if (entry.name && /\.js(\?|$)/i.test(entry.name)) {
          try {
            const u = new URL(entry.name, window.location.origin);
            if (u.origin === window.location.origin) initialUrls.add(u.href);
          } catch (_) {}
        }
      });
    }

    const routes = new Set();
    const apiEndpoints = new Set();
    const componentSelectors = new Set();
    const formControlNames = new Set();
    const scannedScripts = [];
    const chunkModules = [];
    const discoveredLazyUrls = new Set();
    const fetchedUrls = new Set();

    async function processScriptUrl(url, discoverLazy) {
      if (fetchedUrls.has(url)) return;
      if (/(polyfills|jquery|bootstrap|zone\.js|vendor)/i.test(url)) return;
      fetchedUrls.add(url);

      try {
        const res = await fetch(url, { cache: 'force-cache', credentials: 'same-origin' });
        if (!res.ok) return;
        const text = await res.text();
        const fileName = url.split('/').pop().split('?')[0];
        scannedScripts.push(fileName);

        if (discoverLazy) {
          const base = url.slice(0, url.lastIndexOf('/') + 1) || assetBaseUrl;
          for (const lazyUrl of discoverLazyChunkUrls(text, base)) {
            if (!fetchedUrls.has(lazyUrl)) discoveredLazyUrls.add(lazyUrl);
          }
        }

        const intel = extractIntelFromScript(text, fileName);
        intel.routes.forEach((r) => routes.add(r));
        intel.apis.forEach((a) => apiEndpoints.add(a));
        intel.components.forEach((c) => componentSelectors.add(c));
        intel.formControls.forEach((f) => formControlNames.add(f));

        if (intel.routes.length || intel.apis.length || intel.components.length || intel.formControls.length) {
          chunkModules.push(intel);
        }
      } catch (_) {}
    }

    // Pass 1: Loaded scripts (also discovers lazy chunks from runtime/main)
    for (const url of Array.from(initialUrls).slice(0, 35)) {
      await processScriptUrl(url, true);
    }

    // Pass 2: Fetch discovered lazy chunks in parallel batches of 6 (100% static read-only GET)
    const lazyList = Array.from(discoveredLazyUrls).slice(0, maxChunks);
    const BATCH_SIZE = 6;
    for (let i = 0; i < lazyList.length; i += BATCH_SIZE) {
      await Promise.all(lazyList.slice(i, i + BATCH_SIZE).map((u) => processScriptUrl(u, false)));
    }

    return {
      scannedScripts,
      lazyChunksDiscovered: lazyList.length,
      routes: Array.from(routes).sort(),
      apiEndpoints: Array.from(apiEndpoints).sort(),
      componentSelectors: Array.from(componentSelectors).sort(),
      formControlNames: Array.from(formControlNames).sort().slice(0, 600),
      chunkModules
    };
  }

  /* ===================== WRITE-GUARD MAIN-WORLD BRIDGE ===================== */

  function sendGuardCommand(action) {
    return new Promise((resolve) => {
      const requestId = `sd_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      let settled = false;

      const onMsg = (event) => {
        if (event.source !== window || !event.data || event.data.__sdGuardReply !== true) return;
        if (event.data.requestId !== requestId) return;
        settled = true;
        window.removeEventListener('message', onMsg);
        resolve(event.data);
      };

      window.addEventListener('message', onMsg);
      window.postMessage({ __sdGuardCmd: true, action, requestId }, '*');

      setTimeout(() => {
        if (!settled) {
          window.removeEventListener('message', onMsg);
          resolve({ ok: false, timeout: true, observedApis: [], blockedRequests: [] });
        }
      }, 3500);
    });
  }

  /* ===================== DOM DIFF MULTI-LEVEL SUBMENU CRAWLER (v1.2) ===================== */

  const crawlState = {
    running: false,
    paused: false,
    stopped: false,
    pauseResolver: null
  };

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  async function waitIfPaused() {
    while (crawlState.paused && !crawlState.stopped) {
      await new Promise((resolve) => {
        crawlState.pauseResolver = resolve;
      });
    }
  }

  function emitCrawlProgress(payload) {
    try {
      chrome.runtime.sendMessage({ type: 'SCAN_PROGRESS', ...payload }).catch(() => {});
    } catch (_) {}
  }

  function isSafeNavElement(el) {
    if (!el || !isVisible(el)) return false;
    const label = normalizeText(el.textContent || el.getAttribute('title') || el.getAttribute('aria-label'));
    if (!label || label.length > 90 || isDangerousLabel(label)) return false;

    if (el.getAttribute('target') === '_blank') return false;
    if (el.hasAttribute('download')) return false;

    const href = el.getAttribute('href') || '';
    if (/^(mailto:|tel:|javascript:)/i.test(href)) return false;
    if (href && /^https?:\/\//i.test(href)) {
      try {
        const u = new URL(href);
        if (u.origin !== window.location.origin) return false;
      } catch (_) {
        return false;
      }
    }
    return true;
  }

  function snapshotVisibleElements() {
    const set = new WeakSet();
    const all = document.body.querySelectorAll('*');
    for (const el of all) {
      if (isVisible(el)) set.add(el);
    }
    return set;
  }

  function triggerMenuOpen(el) {
    el.scrollIntoView({ behavior: 'instant', block: 'nearest' });
    el.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    el.click();
  }

  /**
   * DOM Diff Submenu Detector (class-agnostic!):
   * Finds newly revealed clickable menu items after opening a parent menu.
   */
  function findNewlyRevealedMenuItems(beforeVisible, excludeLabelsSet) {
    const candidates = [];
    const selector = 'a, li, [role="menuitem"], [routerlink], [ng-reflect-router-link], span, div';
    const all = document.body.querySelectorAll(selector);

    for (const el of all) {
      if (beforeVisible.has(el)) continue;
      if (!isVisible(el)) continue;
      // Ignore main page tables/forms/modals/loaders/toolbars/buttons
      if (
        el.closest(
          'table, kendo-grid, .k-grid, form, [role="dialog"], .swal2-container, .k-toolbar, .btn-group, main'
        )
      ) {
        continue;
      }
      if (el.classList.contains('btn') || el.classList.contains('k-button')) continue;

      const label = normalizeText(el.textContent || el.getAttribute('title') || el.getAttribute('aria-label'));
      if (!label || label.length < 2 || label.length > 85) continue;
      if (excludeLabelsSet.has(label)) continue;

      const tag = el.tagName.toLowerCase();
      const style = window.getComputedStyle(el);
      const isInteractive =
        tag === 'a' ||
        el.hasAttribute('routerlink') ||
        el.hasAttribute('ng-reflect-router-link') ||
        el.getAttribute('role') === 'menuitem' ||
        style.cursor === 'pointer' ||
        (tag === 'li' && el.children.length <= 3);

      if (!isInteractive) continue;
      candidates.push({ el, label });
    }

    // Keep leaf interactive elements (exclude outer containers wrapping inner candidates)
    const candidateEls = new Set(candidates.map((c) => c.el));
    const leafItems = [];
    const seenLabels = new Set();

    for (const item of candidates) {
      let wrapsAnother = false;
      for (const other of candidateEls) {
        if (other !== item.el && item.el.contains(other)) {
          wrapsAnother = true;
          break;
        }
      }
      if (wrapsAnother) continue;
      if (seenLabels.has(item.label)) continue;
      if (!isSafeNavElement(item.el)) continue;

      seenLabels.add(item.label);
      leafItems.push({
        el: item.el,
        label: item.label,
        selector: buildUniqueSelector(item.el),
        href: item.el.getAttribute('href') || item.el.getAttribute('routerlink') || ''
      });
    }

    return leafItems;
  }

  function findMenuElementsToExplore() {
    const topMenus = [];
    const sidaMenus = Array.from(document.querySelectorAll('li.menu-system > a, li.menu-system'));
    if (sidaMenus.length > 0) {
      const seenLi = new Set();
      for (const node of sidaMenus) {
        const li = node.closest('li.menu-system');
        if (!li || seenLi.has(li)) continue;
        seenLi.add(li);
        const trigger = li.querySelector('a') || li;
        if (isSafeNavElement(trigger)) {
          topMenus.push({
            el: trigger,
            li,
            label: normalizeText(trigger.textContent || trigger.getAttribute('title') || li.textContent),
            selector: buildUniqueSelector(trigger)
          });
        }
      }
      return topMenus;
    }

    const navLinks = document.querySelectorAll('aside a, nav a, [data-sida-menu] a, [data-sida-menu] button');
    for (const el of navLinks) {
      if (!isSafeNavElement(el)) continue;
      topMenus.push({
        el,
        li: el.closest('li'),
        label: normalizeText(el.textContent || el.getAttribute('title')),
        selector: buildUniqueSelector(el)
      });
    }
    return topMenus;
  }

  async function waitForPageQuiet(delayMs) {
    const loaderSel = window.SIDA_CONFIG?.selectors?.loadingSpinner || '#sida-loader, .loading-overlay, .k-loading-image';
    const start = Date.now();
    await sleep(Math.min(400, delayMs));
    while (Date.now() - start < 8000) {
      if (crawlState.stopped) return;
      const loaders = Array.from(document.querySelectorAll(loaderSel)).filter(isVisible);
      if (loaders.length === 0) break;
      await sleep(150);
    }
    await sleep(Math.max(250, delayMs));
  }

  async function runAutoMenuCrawl({ delayMs = 1500, maxPages = 60 } = {}) {
    if (crawlState.running) {
      return { ok: false, error: 'اسکن خودکار هم‌اکنون در حال اجرا است.' };
    }

    crawlState.running = true;
    crawlState.paused = false;
    crawlState.stopped = false;

    const scannedPages = [];
    const visitedKeys = new Set();
    const discoveredTree = [];
    const menuDomSnapshots = [];

    const initialMenuDom = extractMenuDomSnapshot();
    if (initialMenuDom) menuDomSnapshots.push({ stage: 'initial-sidebar', ...initialMenuDom });

    try {
      await sendGuardCommand('RESET');
      await sendGuardCommand('ACTIVATE');

      emitCrawlProgress({ level: 'info', message: 'محافظ مسدودسازی نوشتن (Read-Only Guard) فعال شد. شروع اسکن عمیق v1.2...' });

      // 1. Storage Intelligence (localStorage + sessionStorage)
      const storageIntel = extractStorageIntelligence();
      emitCrawlProgress({
        level: 'info',
        message: `استخراج Storage انجام شد: ${storageIntel.localStorageKeys.length} کلید localStorage، ${storageIntel.sessionStorageKeys.length} کلید sessionStorage (${storageIntel.discoveredMenuTrees.length} درخت منو).`,
        storageIntel
      });

      // 2. Scan initial current page
      const initialSnap = scanCurrentPageSnapshot({ menuPath: ['صفحه شروع'] });
      visitedKeys.add(initialSnap.key);
      scannedPages.push(initialSnap);
      emitCrawlProgress({
        level: 'success',
        message: `صفحه فعلی اسکن شد: «${initialSnap.heading}» (${initialSnap.controls.length} المان، ${initialSnap.tables.length} جدول)`,
        pageSnapshot: initialSnap
      });

      // 3. Passive JS Bundles + Lazy Chunks + AngularJS 1.x Native Route/Menu/Controller/View Extractor (zero clicks!)
      emitCrawlProgress({ level: 'info', message: 'در حال استخراج مستقیم منوها و مسیرهای AngularJS و تحلیل همه کنترلرها و قالب‌های کل سیدا...' });
      const [bundleIntel, angularJsIntel] = await Promise.all([
        scanClientBundles(),
        scanAngularJsPortal()
      ]);
      emitCrawlProgress({
        level: 'success',
        message: `تحلیل کلاینت کامل شد: ${angularJsIntel.rootMenuItems.length} منوی اصلی در $rootScope، ${angularJsIntel.routes.length} مسیر، ${angularJsIntel.controllersScanned} کنترلر JS، ${angularJsIntel.viewsScanned} قالب HTML و ${bundleIntel.apiEndpoints.length + angularJsIntel.discoveredApis.length} آدرس API.`,
        bundleIntel,
        angularJsIntel
      });

      // 4. DOM Diff Multi-Level Submenu Crawler
      const topMenus = findMenuElementsToExplore();
      emitCrawlProgress({
        level: 'info',
        message: `${topMenus.length} منوی سطح اول امن شناسایی شد. شروع باز کردن زیرمنوها با روش DOM Diff...`
      });

      const topLabelSet = new Set(topMenus.map((t) => t.label));

      async function exploreMenuBranch(parentTriggers, items, pathLabels, treeTargetArray, depth) {
        for (const item of items) {
          if (crawlState.stopped || scannedPages.length >= maxPages) break;
          await waitIfPaused();
          if (crawlState.stopped) break;

          const nodeRecord = { label: item.label, selector: item.selector, href: item.href || '', children: [] };
          treeTargetArray.push(nodeRecord);

          // Ensure parent menus are open if previous navigation collapsed them
          let liveEl = document.querySelector(item.selector);
          if (!liveEl || !isVisible(liveEl)) {
            for (const pSel of parentTriggers) {
              const pEl = document.querySelector(pSel);
              if (pEl && isVisible(pEl)) {
                triggerMenuOpen(pEl);
                await sleep(300);
              }
            }
            liveEl = document.querySelector(item.selector);
          }

          if (!liveEl || !isSafeNavElement(liveEl)) continue;

          const beforeVisible = snapshotVisibleElements();
          const urlBefore = window.location.href;
          const headingBefore = detectPageHeading();

          triggerMenuOpen(liveEl);
          await waitForPageQuiet(depth === 1 ? Math.min(delayMs, 700) : delayMs);

          if (crawlState.stopped) break;

          const snap = scanCurrentPageSnapshot({ menuPath: [...pathLabels, item.label] });
          const navigated = window.location.href !== urlBefore || snap.heading !== headingBefore;

          // If clicking already navigated to a new page, record it as a leaf page — do NOT crawl page body as submenus!
          const excludeSet = new Set([...topLabelSet, ...pathLabels, item.label]);
          const newlyRevealed =
            !navigated && depth < 3 ? findNewlyRevealedMenuItems(beforeVisible, excludeSet) : [];

          if (newlyRevealed.length > 0) {
            emitCrawlProgress({
              level: 'info',
              message: `در منوی «${item.label}» تعداد ${newlyRevealed.length} زیرمنوی امن با DOM Diff شناسایی شد.`
            });

            if (menuDomSnapshots.length < 4 && newlyRevealed[0]?.el?.parentElement) {
              const panel = newlyRevealed[0].el.closest('ul, nav, div') || newlyRevealed[0].el.parentElement;
              menuDomSnapshots.push({
                stage: `submenu:${item.label}`,
                selector: buildUniqueSelector(panel),
                outerHtmlPreview: panel.outerHTML.replace(/\s+/g, ' ').slice(0, 3500)
              });
            }

            await exploreMenuBranch(
              [...parentTriggers, item.selector],
              newlyRevealed,
              [...pathLabels, item.label],
              nodeRecord.children,
              depth + 1
            );
          } else if (!visitedKeys.has(snap.key) && (navigated || depth > 1)) {
            visitedKeys.add(snap.key);
            scannedPages.push(snap);
            emitCrawlProgress({
              level: 'success',
              message: `اسکن «${[...pathLabels, item.label].join(' ← ')}» (${snap.controls.length} المان، ${snap.tables.length} جدول)`,
              pageSnapshot: snap
            });
          }
        }
      }

      await exploreMenuBranch([], topMenus, [], discoveredTree, 1);

      const guardData = await sendGuardCommand('GET_DATA');

      return {
        ok: true,
        stopped: crawlState.stopped,
        pages: scannedPages,
        navigationTree: discoveredTree.length > 0 ? discoveredTree : extractNavigationTree(),
        storageIntel,
        bundleIntel,
        angularJsIntel,
        menuDomSnapshots,
        liveReadOnlyApis: guardData.observedApis || [],
        blockedWriteRequests: guardData.blockedRequests || []
      };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    } finally {
      await sendGuardCommand('DEACTIVATE');
      crawlState.running = false;
      crawlState.paused = false;
      crawlState.stopped = false;
      crawlState.pauseResolver = null;
      emitCrawlProgress({ level: 'info', message: 'محافظ اسکن غیرفعال شد و صفحه در حالت عادی است.' });
    }
  }

  function pauseCrawl() {
    if (!crawlState.running) return;
    crawlState.paused = true;
  }

  function resumeCrawl() {
    if (!crawlState.running) return;
    crawlState.paused = false;
    if (crawlState.pauseResolver) {
      crawlState.pauseResolver();
      crawlState.pauseResolver = null;
    }
  }

  function stopCrawl() {
    if (!crawlState.running) return;
    crawlState.stopped = true;
    crawlState.paused = false;
    if (crawlState.pauseResolver) {
      crawlState.pauseResolver();
      crawlState.pauseResolver = null;
    }
  }

  root.SidaDeepScanner = {
    isDangerousLabel,
    detectFrameworks,
    extractStorageIntelligence,
    extractMenuDomSnapshot,
    extractNavigationTree,
    scanCurrentPageSnapshot,
    scanClientBundles,
    scanAngularJsPortal,
    runAutoMenuCrawl,
    pauseCrawl,
    resumeCrawl,
    stopCrawl,
    sendGuardCommand
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
