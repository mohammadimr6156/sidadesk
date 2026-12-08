/**
 * SidaDesk — MAIN World Read-Only Write-Guard & Passive API Observer (v1.3)
 *
 * Injected into the page's MAIN world ONLY during scanning.
 * 1. When active, strictly blocks PUT / DELETE / PATCH and any mutating POST requests
 *    so scanning can NEVER alter Sida data (course selection, edits, deletes, etc.).
 * 2. Passively records read-only API endpoints & JSON response schemas (maximum utility).
 * 3. Cleanly deactivates as soon as scanning ends.
 */
(function () {
  'use strict';

  const GUARD_VERSION = '1.3';
  if (window.__SD_SIDA_GUARD_VERSION__ === GUARD_VERSION) return;
  window.__SD_SIDA_GUARD_VERSION__ = GUARD_VERSION;

  const state = window.__SD_SIDA_GUARD_STATE__ || {
    active: false,
    observedApis: new Map(), // key: "METHOD urlPath" -> record
    blockedRequests: []
  };
  window.__SD_SIDA_GUARD_STATE__ = state;

  const WRITE_METHODS = new Set(['PUT', 'DELETE', 'PATCH']);

  // Patterns that indicate a mutating POST endpoint
  const MUTATING_URL_REGEX =
    /(\/|_|-)(save|create|add|insert|update|edit|modify|delete|remove|destroy|submit|register|assign|unassign|approve|confirm|finalize|lock|unlock|change|switch|transfer|logout|signout|set[a-z]|apply|commit|cancel|revoke|sabt|hazf|virayesh|takhsis|taeed|entekhab)(\b|\/|\?|$|_|-)/i;

  // Patterns that clearly indicate a read-only POST query (common in Kendo Grid / ASP.NET APIs)
  const SAFE_READ_URL_REGEX =
    /(\/|_|-)(get|list|search|filter|read|load|fetch|query|report|grid|lookup|combo|dropdown|menu|check|info|detail|summary|count|page|all|find|select|view|show|tree)(\b|\/|\?|$|_|-)/i;

  function normalizeApiUrl(rawUrl) {
    try {
      const u = new URL(rawUrl, window.location.origin);
      return {
        full: u.href,
        path: u.pathname,
        queryKeys: Array.from(u.searchParams.keys()),
        sameOrigin: u.origin === window.location.origin
      };
    } catch (_) {
      return { full: String(rawUrl || ''), path: String(rawUrl || ''), queryKeys: [], sameOrigin: true };
    }
  }

  function isStaticAsset(pathname) {
    return /\.(js|css|png|jpg|jpeg|gif|svg|ico|woff2?|ttf|eot|map|html)(\?|$)/i.test(pathname);
  }

  function shouldBlockRequest(method, rawUrl) {
    const m = String(method || 'GET').toUpperCase();
    if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return false;

    const info = normalizeApiUrl(rawUrl);
    if (WRITE_METHODS.has(m)) return true;

    if (m === 'POST') {
      // If URL explicitly looks like a write/mutation endpoint -> BLOCK
      if (MUTATING_URL_REGEX.test(info.path)) return true;
      // If URL does NOT match a known safe read-only query verb -> BLOCK to guarantee strict read-only
      if (!SAFE_READ_URL_REGEX.test(info.path)) return true;
      return false;
    }

    return true;
  }

  function inferSchema(value, depth = 0) {
    if (value === null) return 'null';
    if (Array.isArray(value)) {
      if (value.length === 0) return { type: 'array', length: 0 };
      const first = value[0];
      return {
        type: 'array',
        length: value.length,
        itemSchema: depth < 2 ? inferSchema(first, depth + 1) : typeof first
      };
    }
    if (typeof value === 'object') {
      const keys = Object.keys(value).slice(0, 40);
      if (depth >= 2) return { type: 'object', keys };
      const fields = {};
      for (const k of keys) {
        const v = value[k];
        if (v === null) fields[k] = 'null';
        else if (Array.isArray(v)) fields[k] = inferSchema(v, depth + 1);
        else if (typeof v === 'object') fields[k] = { type: 'object', keys: Object.keys(v).slice(0, 20) };
        else fields[k] = typeof v;
      }
      return { type: 'object', fields };
    }
    return typeof value;
  }

  function recordObservedApi(method, rawUrl, status, responseText) {
    const info = normalizeApiUrl(rawUrl);
    if (!info.sameOrigin || isStaticAsset(info.path)) return;

    const m = String(method || 'GET').toUpperCase();
    const key = `${m} ${info.path}`;
    let schema = null;
    if (responseText && responseText.length < 500000) {
      const trimmed = responseText.trim();
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
          schema = inferSchema(JSON.parse(trimmed), 0);
        } catch (_) {
          schema = null;
        }
      }
    }

    const existing = state.observedApis.get(key);
    state.observedApis.set(key, {
      method: m,
      path: info.path,
      queryKeys: info.queryKeys,
      status: status || existing?.status || 0,
      responseSchema: schema || existing?.responseSchema || null,
      hits: (existing?.hits || 0) + 1,
      lastSeenAt: new Date().toISOString()
    });
  }

  function recordBlocked(method, rawUrl) {
    const info = normalizeApiUrl(rawUrl);
    state.blockedRequests.push({
      method: String(method || '').toUpperCase(),
      path: info.path,
      url: info.full,
      blockedAt: new Date().toISOString()
    });
    window.dispatchEvent(
      new CustomEvent('SD_SIDA_GUARD_BLOCKED', {
        detail: { method: String(method || '').toUpperCase(), path: info.path }
      })
    );
  }

  /* ===================== PATCH FETCH & XHR (ONCE FOR SHARED STATE) ===================== */
  if (!window.__SD_SIDA_NET_PATCHED__) {
    window.__SD_SIDA_NET_PATCHED__ = true;
    window.__SD_SIDA_WRITE_GUARD_INSTALLED__ = true;

    const origFetch = window.fetch;
    if (typeof origFetch === 'function') {
      window.fetch = function (input, init) {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        const method = (init && init.method) || (input && input.method) || 'GET';

        if (state.active && shouldBlockRequest(method, url)) {
          recordBlocked(method, url);
          return Promise.resolve(
            new Response(
              JSON.stringify({
                blockedBy: 'SidaDesk Read-Only Scanner',
                message: 'Write request blocked during read-only scan.'
              }),
              { status: 403, statusText: 'Blocked By Read-Only Scanner', headers: { 'Content-Type': 'application/json' } }
            )
          );
        }

        const p = origFetch.apply(this, arguments);
        if (state.active) {
          p.then((res) => {
            try {
              const clone = res.clone();
              clone.text().then((txt) => recordObservedApi(method, url, res.status, txt)).catch(() => {});
            } catch (_) {}
          }).catch(() => {});
        }
        return p;
      };
    }

    const origXhrOpen = XMLHttpRequest.prototype.open;
    const origXhrSend = XMLHttpRequest.prototype.send;

    XMLHttpRequest.prototype.open = function (method, url) {
      this.__sdMethod = String(method || 'GET').toUpperCase();
      this.__sdUrl = String(url || '');
      this.__sdBlocked = state.active && shouldBlockRequest(this.__sdMethod, this.__sdUrl);
      if (this.__sdBlocked) {
        recordBlocked(this.__sdMethod, this.__sdUrl);
        return;
      }
      return origXhrOpen.apply(this, arguments);
    };

    XMLHttpRequest.prototype.send = function () {
      if (this.__sdBlocked) {
        try {
          Object.defineProperty(this, 'status', { value: 403, configurable: true });
          Object.defineProperty(this, 'readyState', { value: 4, configurable: true });
          Object.defineProperty(this, 'responseText', {
            value: '{"blockedBy":"SidaDesk Read-Only Scanner"}',
            configurable: true
          });
        } catch (_) {}
        setTimeout(() => {
          if (typeof this.onreadystatechange === 'function') this.onreadystatechange();
          if (typeof this.onerror === 'function') this.onerror(new ProgressEvent('error'));
        }, 0);
        return;
      }

      if (state.active) {
        this.addEventListener(
          'load',
          () => {
            try {
              const text = this.responseType === '' || this.responseType === 'text' ? this.responseText : '';
              recordObservedApi(this.__sdMethod, this.__sdUrl, this.status, text);
            } catch (_) {}
          },
          { once: true }
        );
      }

      return origXhrSend.apply(this, arguments);
    };
  }

  /* ===================== ANGULARJS 1.x NATIVE INTROSPECTION (READ-ONLY) ===================== */

  const SENSITIVE_KEY_REGEX = /(token|password|passwd|secret|authorization|cookie|jwt|shaadpassword)/i;

  function sanitizeForJson(value, maxDepth = 6, seen = new WeakSet(), depth = 0) {
    if (value === null || value === undefined) return value;
    const t = typeof value;
    if (t === 'string') return value.length > 1000 ? value.slice(0, 1000) + '...' : value;
    if (t === 'number' || t === 'boolean') return value;
    if (t === 'function' || t === 'symbol') return undefined;
    if (depth >= maxDepth) return '[MaxDepth]';

    if (Array.isArray(value)) {
      if (seen.has(value)) return '[Circular]';
      seen.add(value);
      return value.slice(0, 500).map((item) => sanitizeForJson(item, maxDepth, seen, depth + 1));
    }

    if (t === 'object') {
      if (value instanceof Node || value === window || value === document) return undefined;
      if (seen.has(value)) return '[Circular]';
      seen.add(value);
      const out = {};
      const keys = Object.keys(value);
      for (let i = 0; i < keys.length && i < 120; i++) {
        const k = keys[i];
        if (k.startsWith('$') || k.startsWith('_ng')) continue;
        if (SENSITIVE_KEY_REGEX.test(k)) {
          out[k] = '[REDACTED]';
          continue;
        }
        try {
          const v = sanitizeForJson(value[k], maxDepth, seen, depth + 1);
          if (v !== undefined) out[k] = v;
        } catch (_) {}
      }
      return out;
    }

    return undefined;
  }

  function extractAngularJsMap() {
    const result = {
      detected: false,
      angularVersion: null,
      rootMenuItems: [],
      extraRootMenus: {},
      routes: [],
      requireJsBaseUrl: '',
      requireJsPaths: {}
    };

    try {
      // Check main window first, then any same-origin iframes
      let targetWin = window;
      if (!targetWin.angular || typeof targetWin.angular.element !== 'function') {
        for (const frame of Array.from(document.querySelectorAll('iframe'))) {
          try {
            if (frame.contentWindow?.angular && typeof frame.contentWindow.angular.element === 'function') {
              targetWin = frame.contentWindow;
              break;
            }
          } catch (_) {}
        }
      }

      const ng = targetWin.angular;
      const targetDoc = targetWin.document;
      if (!ng || typeof ng.element !== 'function') {
        return result;
      }

      result.detected = true;
      result.angularVersion = (ng.version && ng.version.full) || '1.x';

      // 1. Find AngularJS $rootScope from known Sida menu or any .ng-scope element
      const scopeCandidates = [
        targetDoc.getElementById('right-menu-system'),
        targetDoc.querySelector('[ng-controller]'),
        targetDoc.querySelector('.ng-scope'),
        targetDoc.body,
        targetDoc.documentElement
      ].filter(Boolean);

      let rootScope = null;
      for (const el of scopeCandidates) {
        try {
          const sc = ng.element(el).scope();
          if (sc && sc.$root) {
            rootScope = sc.$root;
            break;
          }
        } catch (_) {}
      }

      if (rootScope) {
        if (Array.isArray(rootScope.menuItems)) {
          result.rootMenuItems = sanitizeForJson(rootScope.menuItems, 7) || [];
        }
        // Also capture any other menu/page arrays on $rootScope
        for (const k of Object.keys(rootScope)) {
          if (k.startsWith('$') || k === 'menuItems') continue;
          if (/(menu|page|route|nav|module|sub)/i.test(k) && Array.isArray(rootScope[k]) && rootScope[k].length > 0) {
            result.extraRootMenus[k] = sanitizeForJson(rootScope[k], 5);
          }
        }
      }

      // 2. Find AngularJS $injector and extract ALL $route.routes (or $state.get())
      const injectorCandidates = [
        targetDoc.querySelector('[ng-app]'),
        targetDoc.documentElement,
        targetDoc.body,
        targetDoc.getElementById('right-menu-system'),
        targetDoc.querySelector('.ng-scope')
      ].filter(Boolean);

      let injector = null;
      for (const el of injectorCandidates) {
        try {
          const inj = ng.element(el).injector();
          if (inj && typeof inj.get === 'function') {
            injector = inj;
            break;
          }
        } catch (_) {}
      }

      if (injector) {
        if (typeof injector.has === 'function' && injector.has('$route')) {
          try {
            const $route = injector.get('$route');
            const routeMap = ($route && $route.routes) || {};
            for (const [routePath, def] of Object.entries(routeMap)) {
              if (!def || routePath === 'null' || !routePath || routePath.endsWith('/')) continue;
              const entry = {
                path: routePath,
                title: typeof def.title === 'string' ? def.title : (def.pageTitle || def.name || ''),
                controller: typeof def.controller === 'string' ? def.controller : '',
                controllerUrl: typeof def.controllerUrl === 'string' ? def.controllerUrl : '',
                templateUrl: typeof def.templateUrl === 'string' ? def.templateUrl : '',
                redirectTo: typeof def.redirectTo === 'string' ? def.redirectTo : '',
                secure: Boolean(def.secure)
              };
              if (entry.controller || entry.controllerUrl || entry.templateUrl || entry.title) {
                result.routes.push(entry);
              }
            }
          } catch (_) {}
        }

        if (typeof injector.has === 'function' && injector.has('$state')) {
          try {
            const $state = injector.get('$state');
            const states = (typeof $state.get === 'function' ? $state.get() : []) || [];
            for (const st of states) {
              if (!st || !st.name) continue;
              result.routes.push({
                path: st.url || st.name,
                title: st.name,
                controller: typeof st.controller === 'string' ? st.controller : '',
                controllerUrl: typeof st.controllerUrl === 'string' ? st.controllerUrl : '',
                templateUrl: typeof st.templateUrl === 'string' ? st.templateUrl : ''
              });
            }
          } catch (_) {}
        }
      }

      // 3. Extract RequireJS baseUrl & paths (used by angularAMD / routeResolver)
      try {
        const reqCfg = targetWin.requirejs?.s?.contexts?._?.config || targetWin.require?.s?.contexts?._?.config;
        if (reqCfg) {
          result.requireJsBaseUrl = reqCfg.baseUrl || '';
          if (reqCfg.paths && typeof reqCfg.paths === 'object') {
            result.requireJsPaths = sanitizeForJson(reqCfg.paths, 2) || {};
          }
        }
      } catch (_) {}
    } catch (err) {
      result.error = err && err.message ? err.message : String(err);
    }

    return result;
  }

  /* ===================== CONTROL BRIDGE (ISOLATED <-> MAIN) ===================== */
  if (typeof window.__SD_SIDA_GUARD_MSG_HANDLER__ === 'function') {
    window.removeEventListener('message', window.__SD_SIDA_GUARD_MSG_HANDLER__);
  }

  window.__SD_SIDA_GUARD_MSG_HANDLER__ = function onGuardMessage(event) {
    if (event.source !== window || !event.data || event.data.__sdGuardCmd !== true) return;
    const { action, requestId } = event.data;

    if (action === 'ACTIVATE') {
      state.active = true;
      window.postMessage({ __sdGuardReply: true, requestId, ok: true, active: true, version: GUARD_VERSION }, '*');
    } else if (action === 'DEACTIVATE') {
      state.active = false;
      window.postMessage({ __sdGuardReply: true, requestId, ok: true, active: false, version: GUARD_VERSION }, '*');
    } else if (action === 'RESET') {
      state.observedApis.clear();
      state.blockedRequests = [];
      window.postMessage({ __sdGuardReply: true, requestId, ok: true, version: GUARD_VERSION }, '*');
    } else if (action === 'EXTRACT_ANGULARJS_MAP') {
      const data = extractAngularJsMap();
      window.postMessage({ __sdGuardReply: true, requestId, ok: true, angularJsMap: data, version: GUARD_VERSION }, '*');
    } else if (action === 'GET_DATA') {
      window.postMessage(
        {
          __sdGuardReply: true,
          requestId,
          ok: true,
          version: GUARD_VERSION,
          active: state.active,
          observedApis: Array.from(state.observedApis.values()),
          blockedRequests: state.blockedRequests.slice()
        },
        '*'
      );
    }
  };

  window.addEventListener('message', window.__SD_SIDA_GUARD_MSG_HANDLER__);
})();
