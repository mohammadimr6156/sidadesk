/**
 * SidaDesk — Content Script Engine
 * Uses MutationObserver for dynamic DOM waiting, dispatches standard framework events,
 * isolates errors per row, and provides an interactive Selector Picker.
 */
(function () {
  'use strict';

  if (window.__SD_SIDA_CONTENT_LOADED__) return;
  window.__SD_SIDA_CONTENT_LOADED__ = true;

  const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
  const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

  let activeRowAbortController = null;

  /* ===================== TEXT & DOM HELPERS ===================== */

  function normalizePersian(str) {
    return String(str ?? '')
      .replace(/\uFEFF/g, '')
      .replace(/[\u064A\u0649]/g, 'ی')
      .replace(/\u0643/g, 'ک')
      .replace(/\u06C0/g, 'ه')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function toEnglishDigits(str) {
    return String(str ?? '')
      .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
      .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));
  }

  function normMatch(str) {
    return toEnglishDigits(normalizePersian(str)).toLowerCase();
  }

  function isElementVisible(el) {
    if (!el || !el.isConnected) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function isElementEnabled(el) {
    if (!el) return false;
    if (el.disabled) return false;
    if (el.getAttribute('aria-disabled') === 'true') return false;
    if (el.classList.contains('disabled') || el.classList.contains('k-state-disabled')) return false;
    return true;
  }

  function sleep(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal && signal.aborted) {
        return reject(new Error('عملیات توسط کاربر لغو شد.'));
      }
      const timer = setTimeout(() => {
        cleanup();
        resolve();
      }, ms);

      const onAbort = () => {
        clearTimeout(timer);
        cleanup();
        reject(new Error('عملیات توسط کاربر لغو شد.'));
      };

      const cleanup = () => {
        if (signal) signal.removeEventListener('abort', onAbort);
      };

      if (signal) signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  /* ===================== MUTATION OBSERVER WAITERS ===================== */

  /**
   * Smart MutationObserver waiter: resolves as soon as predicate() returns a truthy value.
   */
  function waitForCondition(predicate, { timeout = 10000, root = document.documentElement, signal, errorMessage } = {}) {
    return new Promise((resolve, reject) => {
      if (signal && signal.aborted) {
        return reject(new Error('عملیات توسط کاربر لغو شد.'));
      }

      const check = () => {
        try {
          const result = predicate();
          if (result) {
            cleanup();
            resolve(result);
            return true;
          }
        } catch (err) {
          cleanup();
          reject(err);
          return true;
        }
        return false;
      };

      let observer = null;
      let timer = null;
      let pollInterval = null;

      const onAbort = () => {
        cleanup();
        reject(new Error('عملیات توسط کاربر لغو شد.'));
      };

      const cleanup = () => {
        if (observer) observer.disconnect();
        if (timer) clearTimeout(timer);
        if (pollInterval) clearInterval(pollInterval);
        if (signal) signal.removeEventListener('abort', onAbort);
      };

      if (check()) return;

      observer = new MutationObserver(() => {
        check();
      });

      observer.observe(root || document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        characterData: true
      });

      // Fallback lightweight check for computed style transitions not triggering attribute mutations
      pollInterval = setInterval(check, 200);

      timer = setTimeout(() => {
        cleanup();
        reject(new Error(errorMessage || 'زمان انتظار برای بارگذاری المان به پایان رسید.'));
      }, timeout);

      if (signal) {
        signal.addEventListener('abort', onAbort, { once: true });
      }
    });
  }

  function findVisibleElement(selector) {
    if (!selector) return null;
    const nodes = document.querySelectorAll(selector);
    for (const node of nodes) {
      if (isElementVisible(node)) return node;
    }
    return null;
  }

  function waitForElement(selector, { timeout = 10000, visible = true, enabled = true, signal } = {}) {
    return waitForCondition(
      () => {
        const nodes = document.querySelectorAll(selector);
        for (const el of nodes) {
          if (visible && !isElementVisible(el)) continue;
          if (enabled && !isElementEnabled(el)) continue;
          return el;
        }
        return null;
      },
      {
        timeout,
        signal,
        errorMessage: `المان مورد نظر یافت نشد یا آماده نشد (${selector})`
      }
    );
  }

  function waitForLoaderHidden(selector, { timeout = 15000, signal } = {}) {
    if (!selector) return Promise.resolve();
    const visibleLoader = findVisibleElement(selector);
    if (!visibleLoader) return Promise.resolve();

    return waitForCondition(
      () => !findVisibleElement(selector),
      {
        timeout,
        signal,
        errorMessage: 'بارگذاری صفحه (لودینگ) بیش از حد طول کشید.'
      }
    );
  }

  /* ===================== FRAMEWORK EVENT DISPATCHERS ===================== */

  function dispatchFormEvents(el) {
    el.dispatchEvent(new Event('focus', { bubbles: true }));
    el.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  function setNativeInputValue(el, value) {
    const proto =
      el.tagName === 'TEXTAREA'
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
    if (descriptor && typeof descriptor.set === 'function') {
      descriptor.set.call(el, value);
    } else {
      el.value = value;
    }
    dispatchFormEvents(el);
  }

  function matchSelectOption(selectEl, rawTarget) {
    const target = normMatch(rawTarget);
    if (!target) return null;

    const options = Array.from(selectEl.options || []);
    // 1. Exact value match
    let matched = options.find((opt) => !opt.disabled && normMatch(opt.value) === target);
    if (matched) return matched;

    // 2. Exact visible text match
    matched = options.find((opt) => !opt.disabled && normMatch(opt.textContent) === target);
    if (matched) return matched;

    // 3. Partial contains match (e.g. "101 - ریاضی" matched by "101" or "ریاضی")
    matched = options.find((opt) => {
      if (opt.disabled) return false;
      const optVal = normMatch(opt.value);
      const optText = normMatch(opt.textContent);
      if (!optVal && !optText) return false;
      return optText.includes(target) || (optVal && optVal.includes(target));
    });
    return matched || null;
  }

  async function handleSelectAction(el, targetValue, config, step, signal) {
    const optionTimeout = step.timeoutMs || config.timeouts?.optionWaitMs || 8000;

    // Standard HTML <select>
    if (el.tagName === 'SELECT') {
      const option = await waitForCondition(
        () => matchSelectOption(el, targetValue),
        {
          timeout: optionTimeout,
          root: el,
          signal,
          errorMessage: `گزینه «${targetValue}» در منوی «${step.label}» پیدا نشد.`
        }
      );

      el.focus();
      option.selected = true;
      el.value = option.value;
      dispatchFormEvents(el);
      return;
    }

    // Text input / autocomplete combobox
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      el.focus();
      setNativeInputValue(el, targetValue);
      return;
    }

    // Custom Dropdown (Kendo / Angular Material / PrimeNG / Select2 / Bootstrap)
    el.scrollIntoView({ behavior: 'instant', block: 'center' });
    el.click();

    const optionsSelector =
      step.optionsSelector ||
      config.selectors?.customDropdownOptions ||
      '[role="option"], .k-item, .select2-results__option, .p-dropdown-item, .mat-option';

    const targetNorm = normMatch(targetValue);
    const optionEl = await waitForCondition(
      () => {
        const candidates = Array.from(document.querySelectorAll(optionsSelector)).filter(isElementVisible);
        if (candidates.length === 0) return null;
        return (
          candidates.find((n) => normMatch(n.textContent) === targetNorm) ||
          candidates.find((n) => normMatch(n.textContent).includes(targetNorm)) ||
          null
        );
      },
      {
        timeout: optionTimeout,
        signal,
        errorMessage: `گزینه «${targetValue}» در منوی کشویی «${step.label}» پیدا نشد.`
      }
    );

    optionEl.scrollIntoView({ behavior: 'instant', block: 'nearest' });
    optionEl.click();
    dispatchFormEvents(el);
  }

  /* ===================== ROW EXECUTION ENGINE ===================== */

  function resolveRowColumnValue(row, columnKey, config) {
    const aliases = (config.columns && config.columns[columnKey]) || [columnKey];
    const normalizedAliases = aliases.map(normMatch);

    for (const [key, val] of Object.entries(row)) {
      if (key === '__rowNumber') continue;
      if (normalizedAliases.includes(normMatch(key))) {
        return normalizePersian(val);
      }
    }
    return '';
  }

  function resolveSelector(step, config) {
    if (step.selector) return step.selector;
    if (step.selectorKey && config.selectors && config.selectors[step.selectorKey]) {
      return config.selectors[step.selectorKey];
    }
    return '';
  }

  async function executeRow(row) {
    const config = window.SIDA_CONFIG;
    if (!config || !Array.isArray(config.steps)) {
      throw new Error('تنظیمات selectors.js بارگذاری نشده است.');
    }

    if (activeRowAbortController) {
      activeRowAbortController.abort();
    }
    activeRowAbortController = new AbortController();
    const { signal } = activeRowAbortController;

    const loaderSelector = config.selectors?.loadingSpinner || '';
    const defaultTimeout = config.timeouts?.elementWaitMs || 10000;
    const loaderTimeout = config.timeouts?.loaderWaitMs || 15000;
    const afterStepDelay = config.timeouts?.afterStepDelayMs ?? 300;

    let currentStepLabel = 'شروع ردیف';

    try {
      await waitForLoaderHidden(loaderSelector, { timeout: loaderTimeout, signal });

      for (const step of config.steps) {
        if (step.disabled) continue;
        currentStepLabel = step.label || step.id || 'گام نامشخص';

        const selector = resolveSelector(step, config);
        const stepTimeout = step.timeoutMs || defaultTimeout;

        await waitForLoaderHidden(loaderSelector, { timeout: loaderTimeout, signal });

        if (step.action === 'select') {
          const val = resolveRowColumnValue(row, step.columnKey, config);
          if (!val) {
            if (step.optional) continue;
            throw new Error(`مقدار ستون «${step.label}» در فایل ورودی خالی است.`);
          }
          const el = await waitForElement(selector, { timeout: stepTimeout, visible: true, enabled: true, signal });
          await handleSelectAction(el, val, config, step, signal);
        } else if (step.action === 'input') {
          const val = resolveRowColumnValue(row, step.columnKey, config);
          if (!val && !step.optional) {
            throw new Error(`مقدار ستون «${step.label}» در فایل ورودی خالی است.`);
          }
          const el = await waitForElement(selector, { timeout: stepTimeout, visible: true, enabled: true, signal });
          el.scrollIntoView({ behavior: 'instant', block: 'center' });
          el.focus();
          setNativeInputValue(el, val);
        } else if (step.action === 'click') {
          const el = await waitForElement(selector, { timeout: stepTimeout, visible: true, enabled: true, signal });
          el.scrollIntoView({ behavior: 'instant', block: 'center' });
          el.click();
        } else if (step.action === 'waitForAndClick') {
          try {
            const el = await waitForElement(selector, { timeout: stepTimeout, visible: true, enabled: true, signal });
            el.scrollIntoView({ behavior: 'instant', block: 'center' });
            el.click();
          } catch (err) {
            if (!step.optional) throw err;
          }
        } else if (step.action === 'checkPageError') {
          const checkWindow = step.checkWindowMs || 450;
          await sleep(checkWindow, signal);
          await waitForLoaderHidden(loaderSelector, { timeout: loaderTimeout, signal });
          const errorEl = findVisibleElement(selector);
          if (errorEl) {
            const pageErrText = normalizePersian(errorEl.textContent) || 'خطای نامشخص از سمت سامانه سیدا';
            // Try dismissing error banner/modal if an ok/close button exists
            const dismissBtn = errorEl.querySelector('button, .close, .btn-close');
            if (dismissBtn) dismissBtn.click();
            throw new Error(`پیام خطای سامانه: ${pageErrText}`);
          }
        }

        if (afterStepDelay > 0) {
          await sleep(afterStepDelay, signal);
        }
        await waitForLoaderHidden(loaderSelector, { timeout: loaderTimeout, signal });
      }

      return { success: true };
    } catch (err) {
      return {
        success: false,
        stepLabel: currentStepLabel,
        error: err && err.message ? err.message : String(err)
      };
    } finally {
      activeRowAbortController = null;
    }
  }

  /* ===================== INTERACTIVE SELECTOR PICKER ===================== */

  const pickerState = {
    active: false,
    overlay: null,
    tooltip: null,
    lastTarget: null
  };

  function buildUniqueSelector(el) {
    if (!el || el.nodeType !== 1) return '';

    if (el.id) {
      const idSel = `#${CSS.escape(el.id)}`;
      if (document.querySelectorAll(idSel).length === 1) return idSel;
    }

    const attrPriority = ['data-testid', 'formcontrolname', 'name', 'aria-label'];
    for (const attr of attrPriority) {
      const val = el.getAttribute(attr);
      if (val) {
        const tag = el.tagName.toLowerCase();
        const attrSel = `${tag}[${attr}="${val.replace(/"/g, '\\"')}"]`;
        if (document.querySelectorAll(attrSel).length === 1) return attrSel;
      }
    }

    const parts = [];
    let current = el;
    while (current && current.nodeType === 1 && current !== document.body && parts.length < 5) {
      let part = current.tagName.toLowerCase();
      if (current.id) {
        part = `#${CSS.escape(current.id)}`;
        parts.unshift(part);
        break;
      }

      const stableClasses = Array.from(current.classList || [])
        .filter((c) => c && !/^(ng-|active|focus|hover|open|show|selected)/.test(c))
        .slice(0, 2);
      if (stableClasses.length > 0) {
        part += '.' + stableClasses.map((c) => CSS.escape(c)).join('.');
      }

      const parent = current.parentElement;
      if (parent) {
        const siblings = Array.from(parent.children).filter((s) => s.tagName === current.tagName);
        if (siblings.length > 1) {
          const index = siblings.indexOf(current) + 1;
          part += `:nth-of-type(${index})`;
        }
      }

      parts.unshift(part);
      const candidate = parts.join(' > ');
      if (document.querySelectorAll(candidate).length === 1) {
        return candidate;
      }
      current = current.parentElement;
    }

    return parts.join(' > ');
  }

  function stopPicker() {
    if (!pickerState.active) return;
    pickerState.active = false;
    document.removeEventListener('mousemove', onPickerMove, true);
    document.removeEventListener('click', onPickerClick, true);
    document.removeEventListener('keydown', onPickerKeydown, true);
    if (pickerState.overlay) pickerState.overlay.remove();
    if (pickerState.tooltip) pickerState.tooltip.remove();
    pickerState.overlay = null;
    pickerState.tooltip = null;
    pickerState.lastTarget = null;
  }

  function onPickerMove(e) {
    const target = e.target;
    if (!target || target === pickerState.overlay || target === pickerState.tooltip) return;
    pickerState.lastTarget = target;

    const rect = target.getBoundingClientRect();
    const sel = buildUniqueSelector(target);

    Object.assign(pickerState.overlay.style, {
      display: 'block',
      top: `${rect.top}px`,
      left: `${rect.left}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`
    });

    pickerState.tooltip.textContent = `${target.tagName.toLowerCase()}  |  ${sel}`;
    const tipTop = rect.top > 34 ? rect.top - 30 : rect.bottom + 6;
    Object.assign(pickerState.tooltip.style, {
      display: 'block',
      top: `${Math.max(4, tipTop)}px`,
      left: `${Math.max(4, Math.min(rect.left, window.innerWidth - 320))}px`
    });
  }

  function onPickerClick(e) {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();

    const target = pickerState.lastTarget || e.target;
    const selector = buildUniqueSelector(target);
    const info = {
      type: 'PICKER_RESULT',
      selector,
      tagName: target ? target.tagName.toLowerCase() : '',
      text: normalizePersian(target ? target.textContent : '').slice(0, 50)
    };

    stopPicker();
    chrome.runtime.sendMessage(info).catch(() => {});
  }

  function onPickerKeydown(e) {
    if (e.key === 'Escape') {
      stopPicker();
      chrome.runtime.sendMessage({ type: 'PICKER_CANCELLED' }).catch(() => {});
    }
  }

  function startPicker() {
    stopPicker();
    pickerState.active = true;

    const overlay = document.createElement('div');
    Object.assign(overlay.style, {
      position: 'fixed',
      pointerEvents: 'none',
      zIndex: '2147483646',
      border: '2px solid #007aff',
      backgroundColor: 'rgba(0, 122, 255, 0.14)',
      borderRadius: '4px',
      display: 'none'
    });

    const tooltip = document.createElement('div');
    Object.assign(tooltip.style, {
      position: 'fixed',
      pointerEvents: 'none',
      zIndex: '2147483647',
      backgroundColor: '#0f172a',
      color: '#38bdf8',
      fontFamily: 'Consolas, monospace',
      fontSize: '12px',
      padding: '4px 8px',
      borderRadius: '5px',
      boxShadow: '0 4px 12px rgba(0,0,0,0.25)',
      direction: 'ltr',
      maxWidth: '340px',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
      display: 'none'
    });

    document.documentElement.appendChild(overlay);
    document.documentElement.appendChild(tooltip);
    pickerState.overlay = overlay;
    pickerState.tooltip = tooltip;

    document.addEventListener('mousemove', onPickerMove, true);
    document.addEventListener('click', onPickerClick, true);
    document.addEventListener('keydown', onPickerKeydown, true);
  }

  /* ===================== MESSAGE ROUTER ===================== */

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return false;

    if (message.type === 'PING') {
      sendResponse({
        ok: true,
        pageName: window.SIDA_CONFIG?.pageName || '',
        columns: window.SIDA_CONFIG?.columns || {},
        url: window.location.href
      });
      return false;
    }

    if (message.type === 'EXECUTE_ROW') {
      executeRow(message.row)
        .then((result) => sendResponse(result))
        .catch((err) => sendResponse({ success: false, stepLabel: 'سیستم', error: err.message }));
      return true; // keep async message channel open
    }

    if (message.type === 'ABORT_CURRENT_ROW') {
      if (activeRowAbortController) {
        activeRowAbortController.abort();
      }
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === 'START_PICKER') {
      startPicker();
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === 'STOP_PICKER') {
      stopPicker();
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === 'SCAN_CURRENT_PAGE') {
      const scanner = window.SidaDeepScanner;
      if (!scanner) {
        sendResponse({ ok: false, error: 'ماژول scanner.js بارگذاری نشده است.' });
        return false;
      }
      (async () => {
        const snapshot = scanner.scanCurrentPageSnapshot({
          menuPath: message.menuPath || ['اسکن دستی صفحه فعلی'],
          isModalSnapshot: Boolean(message.isModalSnapshot)
        });
        const navigationTree = scanner.extractNavigationTree();
        const storageIntel = scanner.extractStorageIntelligence();
        const menuDomSnapshot = scanner.extractMenuDomSnapshot();
        const [bundleIntel, angularJsIntel] = message.includeBundles
          ? await Promise.all([scanner.scanClientBundles(), scanner.scanAngularJsPortal()])
          : [null, null];
        const guardData = await scanner.sendGuardCommand('GET_DATA');
        return {
          ok: true,
          pageSnapshot: snapshot,
          navigationTree,
          storageIntel,
          menuDomSnapshots: menuDomSnapshot ? [{ stage: 'current', ...menuDomSnapshot }] : [],
          bundleIntel,
          angularJsIntel,
          liveReadOnlyApis: guardData.observedApis || [],
          blockedWriteRequests: guardData.blockedRequests || []
        };
      })()
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, error: err.message }));
      return true;
    }

    if (message.type === 'START_AUTO_CRAWL') {
      const scanner = window.SidaDeepScanner;
      if (!scanner) {
        sendResponse({ ok: false, error: 'ماژول scanner.js بارگذاری نشده است.' });
        return false;
      }
      scanner
        .runAutoMenuCrawl({
          delayMs: message.delayMs || 1500,
          maxPages: message.maxPages || 60
        })
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, error: err.message }));
      return true;
    }

    if (message.type === 'PAUSE_CRAWL') {
      window.SidaDeepScanner?.pauseCrawl();
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === 'RESUME_CRAWL') {
      window.SidaDeepScanner?.resumeCrawl();
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === 'STOP_CRAWL') {
      window.SidaDeepScanner?.stopCrawl();
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === 'UNIT_BRIDGE_CALL') {
      const requestId = `sd_u_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      let settled = false;

      const onMsg = (event) => {
        if (event.source !== window || !event.data || event.data.__sdUnitReply !== true) return;
        if (event.data.requestId !== requestId) return;
        settled = true;
        window.removeEventListener('message', onMsg);
        sendResponse(event.data);
      };

      window.addEventListener('message', onMsg);
      window.postMessage(
        {
          __sdUnitCmd: true,
          action: message.action,
          payload: message.payload || {},
          requestId
        },
        '*'
      );

      setTimeout(() => {
        if (!settled) {
          window.removeEventListener('message', onMsg);
          sendResponse({ ok: false, error: 'زمان پاسخ‌گویی پل ارتباطی انتخاب واحد (unit-bridge) به پایان رسید.' });
        }
      }, message.timeoutMs || 30000);

      return true;
    }

    if (message.type === 'SCORE_BRIDGE_CALL') {
      const requestId = `sd_s_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      let settled = false;

      const onMsg = (event) => {
        if (event.source !== window || !event.data || event.data.__sdScoreReply !== true) return;
        if (event.data.requestId !== requestId) return;
        settled = true;
        window.removeEventListener('message', onMsg);
        sendResponse(event.data);
      };

      window.addEventListener('message', onMsg);
      window.postMessage(
        {
          __sdScoreCmd: true,
          action: message.action,
          payload: message.payload || {},
          requestId
        },
        '*'
      );

      setTimeout(() => {
        if (!settled) {
          window.removeEventListener('message', onMsg);
          sendResponse({ ok: false, error: 'زمان پاسخ‌گویی پل ثبت نمره (score-bridge) به پایان رسید.' });
        }
      }, message.timeoutMs || 35000);

      return true;
    }

    return false;
  });

  // Forward blocked write notifications from MAIN-world write-guard to the Side Panel log
  window.addEventListener('SD_SIDA_GUARD_BLOCKED', (ev) => {
    const detail = ev.detail || {};
    chrome.runtime
      .sendMessage({
        type: 'SCAN_PROGRESS',
        level: 'warn',
        message: `محافظ فقط‌خواندنی یک درخواست نوشتن را مسدود کرد: ${detail.method || ''} ${detail.path || ''}`
      })
      .catch(() => {});
  });
})();
