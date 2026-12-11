/**
 * SidaDesk — MAIN World Sida API Bridge (v2.4)
 *
 * Uses Sida's authenticated AngularJS 1.x `dataService` & `$http` to power:
 * 1. Unified school data loading (Grades, Classes, Students, All CourseGroups, Official Poodemani CourseGroups, Teachers).
 * 2. Bulk Class Approved Courses Setup (AddCourseGroup / DeleteCourseGroup + enrollment safety check).
 * 3. Teacher-Centric Course Assignment & Unassign (ValidationForChengeTeacher + UpdateCourseGroupForPersonel).
 * 4. Smart Additive-Only Unit Selection (Compute — strictly adds missing courses, NEVER deletes or alters grades).
 * 5. Single-Course Student Management & Safe Force-Delete (GetCourseScoreByCourseGroup + DeleteStudentUnitSelection + HasFinal).
 * 6. Exact Sida Non-Poodemani (`api/courseScore/GetCourseScoreByCourseGroupForScore`: mostamar1/nimeh1/mostamar2/nimeh2)
 *    and Poodemani (`api/TopicScore/GetCourseScoreByCourseGroupForPoodemani`: valPoodemani/valMostamar) Score Auditing.
 */
(function () {
  'use strict';

  const BRIDGE_VERSION = '2.4';
  if (window.__SD_SIDA_UNIT_BRIDGE_VERSION__ === BRIDGE_VERSION) return;
  window.__SD_SIDA_UNIT_BRIDGE_VERSION__ = BRIDGE_VERSION;

  const cache = {
    groupTypes: [],
    groupModelTypes: [],
    poodemaniTopicUrl: null,
    poodemaniTopicsByKey: new Map(),
    poodemaniCheckByKey: new Map(),
    staticDb: null
  };

  async function checkIsPoodemaniCourse(services, majorId, courseId) {
    if (!majorId || !courseId) return false;
    const key = `${Number(majorId)}:${Number(courseId)}`;
    if (cache.poodemaniCheckByKey.has(key)) return cache.poodemaniCheckByKey.get(key);
    try {
      const raw = await postHttpJson(
        services,
        'api/CourseGroup/CheckPoodemani',
        { majorId: Number(majorId), courseId: Number(courseId) },
        10000
      );
      const val =
        raw && typeof raw === 'object' && 'resultCode' in raw
          ? raw.resultCode === 0 && Boolean(raw.data)
          : Boolean(raw);
      cache.poodemaniCheckByKey.set(key, val);
      return val;
    } catch (_) {
      return false;
    }
  }

  // Exact Sida studentStateTypeId values excluded from grade entry (from scoreClassController & poodemaniScoreClassController)
  const NON_SCORED_STUDENT_STATES = new Set([2, 4, 6, 7, 11, 12, 13]);

  // Fallback Persian keywords for non-poodemani courses that typically have NO continuous (مستمر) grades
  const DEFAULT_NO_CONTINUOUS_KEYWORDS = ['تربیت بدنی', 'انضباط', 'ورزش', 'کارآموزی'];

  function normalizeFa(str) {
    return String(str ?? '')
      .replace(/[\u064A\u0649]/g, 'ی')
      .replace(/\u0643/g, 'ک')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function getAngularServices() {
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
    if (!ng || typeof ng.element !== 'function') {
      throw new Error('محیط AngularJS سیدا در این تب یافت نشد. لطفاً وارد سامانه سیدا شوید.');
    }

    const doc = targetWin.document;
    const candidates = [
      doc.querySelector('[ng-app]'),
      doc.documentElement,
      doc.body,
      doc.getElementById('right-menu-system'),
      doc.querySelector('.ng-scope')
    ].filter(Boolean);

    let injector = null;
    for (const el of candidates) {
      try {
        const inj = ng.element(el).injector();
        if (inj && typeof inj.get === 'function') {
          injector = inj;
          break;
        }
      } catch (_) {}
    }

    if (!injector) {
      throw new Error('امکان دسترسی به سرویس‌های داخلی سیدا ($injector) وجود ندارد.');
    }

    const dataService = injector.has('dataService') ? injector.get('dataService') : null;
    const $http = injector.has('$http') ? injector.get('$http') : null;
    const $rootScope = injector.has('$rootScope') ? injector.get('$rootScope') : null;
    const $state = injector.has('$state') ? injector.get('$state') : null;
    const scoreComputService = injector.has('scoreComputService') ? injector.get('scoreComputService') : null;

    if (!dataService && !$http) {
      throw new Error('سرویس dataService / $http سیدا در دسترس نیست.');
    }

    return { ng, dataService, $http, $rootScope, $state, scoreComputService };
  }

  function extractErrorText(err) {
    if (!err) return 'خطای نامشخص از سرور سیدا';
    if (typeof err === 'string') return err;
    if (err.data) {
      if (typeof err.data === 'string') return err.data;
      if (err.data.message) return err.data.message;
      if (err.data.Message) return err.data.Message;
      if (err.data.exceptionMessage) return err.data.exceptionMessage;
      if (Array.isArray(err.data)) return err.data.join(' | ');
    }
    return err.message || err.statusText || String(err);
  }

  function postData(services, url, payload) {
    return new Promise((resolve, reject) => {
      try {
        if (services.dataService && typeof services.dataService.post === 'function') {
          Promise.resolve(services.dataService.post(url, payload || {}))
            .then(resolve)
            .catch((err) => reject(new Error(extractErrorText(err))));
          return;
        }
        if (services.$http) {
          Promise.resolve(services.$http.post(url, payload || {}))
            .then((res) => resolve(res && res.data !== undefined ? res.data : res))
            .catch((err) => reject(new Error(extractErrorText(err))));
          return;
        }
        reject(new Error('سرویس ارسال درخواست یافت نشد.'));
      } catch (err) {
        reject(new Error(extractErrorText(err)));
      }
    });
  }

  function getData(services, url) {
    return new Promise((resolve, reject) => {
      try {
        if (services.dataService && typeof services.dataService.get === 'function') {
          Promise.resolve(services.dataService.get(url, {}))
            .then(resolve)
            .catch((err) => reject(new Error(extractErrorText(err))));
          return;
        }
        if (services.dataService && typeof services.dataService.getValue === 'function') {
          resolve(services.dataService.getValue(url));
          return;
        }
        if (services.$http) {
          Promise.resolve(services.$http.get(url))
            .then((res) => resolve(res && res.data !== undefined ? res.data : res))
            .catch((err) => reject(new Error(extractErrorText(err))));
          return;
        }
        reject(new Error('سرویس دریافت اطلاعات یافت نشد.'));
      } catch (err) {
        reject(new Error(extractErrorText(err)));
      }
    });
  }

  function unwrapKendoList(services, raw) {
    if (Array.isArray(raw)) return { items: raw, total: raw.length };
    if (services.dataService && typeof services.dataService.processResponse === 'function') {
      try {
        const items = services.dataService.processResponse(raw);
        const total =
          typeof services.dataService.getCount === 'function'
            ? services.dataService.getCount(raw)
            : Array.isArray(items)
            ? items.length
            : 0;
        if (Array.isArray(items)) return { items, total: total || items.length };
      } catch (_) {}
    }
    if (raw && typeof raw === 'object') {
      const candidate = raw.data || raw.Data || raw.items || raw.Items || raw.result || raw.Result;
      if (Array.isArray(candidate)) {
        const total = raw.total || raw.Total || raw.count || raw.Count || candidate.length;
        return { items: candidate, total };
      }
      if (candidate && typeof candidate === 'object') {
        const nested = candidate.data || candidate.Data || candidate.records || candidate.items;
        if (Array.isArray(nested)) {
          const total = candidate.total || candidate.Total || candidate.count || raw.total || nested.length;
          return { items: nested, total };
        }
      }
    }
    return { items: [], total: 0 };
  }

  /**
   * Read-only / safe HTTP POST preferring AngularJS `$http.post` with a hard timeout.
   * Unlike Sida's custom `dataService.post` (which can swallow HTTP 400/500 errors and leave
   * its promise pending forever), `$http.post(..., { timeout })` ALWAYS resolves or rejects cleanly.
   */
  function postHttpJson(services, url, payload, timeoutMs = 12000) {
    return new Promise((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          reject(new Error(`زمان پاسخ سرور برای ${url} به پایان رسید (${Math.round(timeoutMs / 1000)}s).`));
        }
      }, timeoutMs);

      const finishOk = (val) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(val);
      };
      const finishErr = (err) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(new Error(extractErrorText(err)));
      };

      try {
        if (services.$http && typeof services.$http.post === 'function') {
          Promise.resolve(services.$http.post(url, payload || {}, { timeout: timeoutMs }))
            .then((r) => finishOk(r && r.data !== undefined ? r.data : r))
            .catch(finishErr);
          return;
        }
        postData(services, url, payload).then(finishOk).catch(finishErr);
      } catch (err) {
        finishErr(err);
      }
    });
  }

  /**
   * Read-only HTTP GET preferring AngularJS `$http.get` with a hard timeout
   * so hanging `dataService.get` promises can NEVER block static-table sync.
   */
  function getHttpJson(services, url, params = {}, timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          reject(new Error(`زمان پاسخ سرور برای ${url} به پایان رسید (${Math.round(timeoutMs / 1000)}s).`));
        }
      }, timeoutMs);

      const finishOk = (val) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(val);
      };
      const finishErr = (err) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(new Error(extractErrorText(err)));
      };

      try {
        if (services.$http && typeof services.$http.get === 'function') {
          Promise.resolve(services.$http.get(url, { params: params || {}, timeout: timeoutMs }))
            .then((r) => finishOk(r && r.data !== undefined ? r.data : r))
            .catch(finishErr);
          return;
        }
        if (typeof services.$http === 'function') {
          Promise.resolve(services.$http({ method: 'GET', url, params: params || {}, timeout: timeoutMs }))
            .then((r) => finishOk(r && r.data !== undefined ? r.data : r))
            .catch(finishErr);
          return;
        }
        getData(services, url).then(finishOk).catch(finishErr);
      } catch (err) {
        finishErr(err);
      }
    });
  }

  async function postKendoGrid(
    services,
    url,
    extraPayload = {},
    { pageSize = 500, maxTotal = 3000, maxPages = 15, timeoutMs = 15000 } = {}
  ) {
    const allItems = [];
    let skip = 0;
    let page = 1;
    let total = Infinity;
    let prevFirstSignature = null;

    while (allItems.length < total && allItems.length < maxTotal && page <= maxPages) {
      const req = { take: pageSize, skip, page, pageSize, ...extraPayload };
      const raw = await postHttpJson(services, url, req, timeoutMs);

      const parsed = unwrapKendoList(services, raw);
      if (!parsed.items.length) break;

      // Guard against endpoints that ignore `skip`/`page` and keep returning the exact same page forever
      const first = parsed.items[0];
      const firstSig =
        first && typeof first === 'object'
          ? `${first.id ?? ''}|${first.studentId ?? ''}|${first.courseGroupId ?? ''}|${first.poodemaniCourseTopicId ?? ''}`
          : String(first);
      if (skip > 0 && prevFirstSignature !== null && firstSig === prevFirstSignature) {
        break;
      }
      prevFirstSignature = firstSig;

      allItems.push(...parsed.items);
      total = parsed.total && parsed.total > 0 ? parsed.total : allItems.length;
      if (allItems.length >= total) break;
      skip += parsed.items.length;
      page++;
    }

    return allItems;
  }

  function cleanPlainObject(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    try {
      return JSON.parse(JSON.stringify(obj));
    } catch (_) {
      return obj;
    }
  }

  /* ===================== 0. OFFICIAL SIDA STATIC TABLES DB ===================== */

  function extractPoodemaniLookupSets(staticDb) {
    const pairSet = new Set();
    const courseIdSet = new Set();
    const officialCodeSet = new Set();
    const courseSpecsById = (staticDb && staticDb.courseSpecsById) || {};
    const majorCourseByPair = (staticDb && staticDb.majorCourseByPair) || {};

    if (staticDb) {
      for (const p of staticDb.poodemaniPairs || []) pairSet.add(String(p));
      for (const cid of staticDb.poodemaniCourseIds || []) {
        const n = Number(cid);
        if (n) courseIdSet.add(n);
      }
      for (const oc of staticDb.poodemaniOfficialCodes || []) {
        const s = String(oc || '').trim();
        if (s) officialCodeSet.add(s);
      }
    }
    return { pairSet, courseIdSet, officialCodeSet, courseSpecsById, majorCourseByPair };
  }

  function extractLeadingCourseCode(title) {
    const m = String(title || '').trim().match(/^(\d{4,10})\s*[-–—]/);
    return m ? m[1] : '';
  }

  function isCourseInStaticPoodemani(courseGroup, lookup) {
    if (!courseGroup || !lookup) return false;
    const cid = Number(courseGroup.courseId || 0);
    const mid = Number(courseGroup.majorId || 0);
    const officialCode = String(courseGroup.officialCourseId || courseGroup.courseCode || '').trim();
    const titleCode = extractLeadingCourseCode(courseGroup.title || courseGroup.courseTitle || '');
    const isVocational = cid >= 100000 || titleCode.length >= 6 || officialCode.length >= 6;

    // 1. Exact (majorId, courseId) match always wins (prevents cross-major false positives on 5-digit courses)
    if (mid && cid && lookup.pairSet.has(`${mid}:${cid}`)) return true;

    const mc = mid && cid ? lookup.majorCourseByPair[`${mid}:${cid}`] : null;
    if (mc && Number(mc.courseFlagTypeId || 0) >= 5) return true;

    const spec = cid ? lookup.courseSpecsById[String(cid)] : null;
    if (spec && Number(spec.courseFlagTypeId || 0) >= 5) return true;

    // 2. Major-agnostic fallback ONLY when majorId is unknown, pairSet is empty, or course is a 6..10-digit vocational code
    if (!mid || isVocational || lookup.pairSet.size === 0) {
      if (cid && lookup.courseIdSet.has(cid)) return true;
      if (officialCode && lookup.officialCodeSet.has(officialCode)) return true;
      if (titleCode && (lookup.officialCodeSet.has(titleCode) || lookup.courseIdSet.has(Number(titleCode)))) return true;
    }

    return false;
  }

  function buildFieldOrFilter(fieldName, values) {
    const clean = Array.from(new Set((values || []).map((v) => Number(v)).filter(Boolean)));
    if (clean.length === 0) return null;
    if (clean.length === 1) {
      return { logic: 'and', filters: [{ field: fieldName, operator: 'eq', value: clean[0] }] };
    }
    return {
      logic: 'or',
      filters: clean.map((v) => ({ field: fieldName, operator: 'eq', value: v }))
    };
  }

  function buildMajorKendoFilter(majorIds) {
    return buildFieldOrFilter('majorId', majorIds);
  }

  async function handleSyncStaticTableStep({ step, majorIds = [], courseIds = [], stageTypeId = null } = {}) {
    const services = getAngularServices();
    const uc = services.$rootScope?.userContext || {};

    if (step === 'schoolScope') {
      let resolvedMajorIds = Array.from(new Set((majorIds || []).map((m) => Number(m)).filter(Boolean)));
      let resolvedCourseIds = Array.from(new Set((courseIds || []).map((c) => Number(c)).filter(Boolean)));
      if (resolvedMajorIds.length === 0) {
        const classes = await postKendoGrid(
          services,
          'api/ClassRoom/GetClassRoom',
          {},
          { pageSize: 500, maxTotal: 600, maxPages: 2, timeoutMs: 10000 }
        ).catch(() => []);
        resolvedMajorIds = Array.from(new Set(classes.map((c) => Number(c.majorId)).filter(Boolean)));
      }
      if (resolvedCourseIds.length === 0) {
        const groups = await postKendoGrid(
          services,
          'api/CourseGroup/GetCourseGroupByClassRoomID',
          {},
          { pageSize: 500, maxTotal: 2000, maxPages: 4, timeoutMs: 10000 }
        ).catch(() => []);
        resolvedCourseIds = Array.from(new Set(groups.map((g) => Number(g.courseId)).filter(Boolean)));
        if (resolvedMajorIds.length === 0) {
          resolvedMajorIds = Array.from(new Set(groups.map((g) => Number(g.majorId)).filter(Boolean)));
        }
      }
      return {
        ok: true,
        step: 'schoolScope',
        majorIds: resolvedMajorIds,
        courseIds: resolvedCourseIds,
        stageTypeId: uc.stageTypeId || stageTypeId || null,
        stageTypeTitle: uc.stageTypeTitle || '',
        timeYearTypeTitle: uc.timeYearTypeTitle || ''
      };
    }

    if (step === 'poodemani') {
      const cleanCourseIds = Array.from(new Set((courseIds || []).map((c) => Number(c)).filter(Boolean)));
      const allRows = [];

      // Targeted per-courseId queries (25 courseIds per batch) so NO 8-digit vocational course is ever cut off by pagination!
      if (cleanCourseIds.length > 0) {
        for (let i = 0; i < cleanCourseIds.length; i += 25) {
          const slice = cleanCourseIds.slice(i, i + 25);
          const cFilter = buildFieldOrFilter('courseId', slice);
          const batchRows = await postKendoGrid(
            services,
            'api/poodemaniCourse/GetPoodemaniCourse',
            { filter: cFilter },
            { pageSize: 1000, maxTotal: 2500, maxPages: 3, timeoutMs: 10000 }
          ).catch(() => []);
          allRows.push(...batchRows);
        }
      }

      // Bonus majorId query (or unfiltered fallback if both returned empty)
      const mFilter = buildMajorKendoFilter(majorIds);
      if (mFilter && allRows.length === 0) {
        const mRows = await postKendoGrid(
          services,
          'api/poodemaniCourse/GetPoodemaniCourse',
          { filter: mFilter },
          { pageSize: 1000, maxTotal: 3000, maxPages: 3, timeoutMs: 10000 }
        ).catch(() => []);
        allRows.push(...mRows);
      }
      if (allRows.length === 0) {
        const fbRows = await postKendoGrid(
          services,
          'api/poodemaniCourse/GetPoodemaniCourse',
          {},
          { pageSize: 1000, maxTotal: 3000, maxPages: 3, timeoutMs: 10000 }
        ).catch(() => []);
        allRows.push(...fbRows);
      }

      const poodemaniPairs = new Set();
      const poodemaniCourseIds = new Set();
      const poodemaniOfficialCodes = new Set();
      for (const r of allRows) {
        const mid = Number(r.majorId ?? r.majorID ?? 0);
        const cid = Number(r.courseId ?? r.courseID ?? 0);
        const oCode = String(r.officialCourseId ?? r.courseCode ?? extractLeadingCourseCode(r.courseTitle || r.title || '')).trim();
        if (mid && cid) poodemaniPairs.add(`${mid}:${cid}`);
        if (cid) poodemaniCourseIds.add(cid);
        if (oCode) poodemaniOfficialCodes.add(oCode);
      }

      return {
        ok: true,
        step: 'poodemani',
        rowCount: allRows.length,
        poodemaniPairs: Array.from(poodemaniPairs),
        poodemaniCourseIds: Array.from(poodemaniCourseIds),
        poodemaniOfficialCodes: Array.from(poodemaniOfficialCodes)
      };
    }

    if (step === 'majorCourses') {
      const cleanMajors = Array.from(new Set((majorIds || []).map((m) => Number(m)).filter(Boolean)));
      const majorCourseByPair = {};
      const poodemaniPairs = new Set();
      const poodemaniCourseIds = new Set();
      let totalRows = 0;

      // Sida's GetMajorCourseForGrid accepts { id: majorId } or Kendo filter on majorId
      if (cleanMajors.length > 0) {
        for (let i = 0; i < cleanMajors.length; i += 4) {
          const slice = cleanMajors.slice(i, i + 4);
          await Promise.all(
            slice.map(async (mid) => {
              let rows = await postKendoGrid(
                services,
                'api/MajorCourse/GetMajorCourseForGrid',
                { id: mid },
                { pageSize: 500, maxTotal: 1000, maxPages: 2, timeoutMs: 9000 }
              ).catch(() => []);
              if (!rows.length) {
                rows = await postKendoGrid(
                  services,
                  'api/MajorCourse/GetMajorCourseForGrid',
                  { filter: { logic: 'and', filters: [{ field: 'majorId', operator: 'eq', value: mid }] } },
                  { pageSize: 500, maxTotal: 1000, maxPages: 2, timeoutMs: 9000 }
                ).catch(() => []);
              }
              totalRows += rows.length;
              for (const mc of rows) {
                const rMid = Number(mc.majorId ?? mc.majorID ?? mid ?? 0);
                const cid = Number(mc.courseId ?? mc.courseID ?? mc.id ?? 0);
                if (!rMid || !cid) continue;
                const flagId = Number(mc.courseFlagTypeId ?? 0);
                majorCourseByPair[`${rMid}:${cid}`] = {
                  gradeTypeId: Number(mc.gradeTypeId ?? 0),
                  scoreTypeId: Number(mc.scoreTypeId ?? 0),
                  courseTypeId: Number(mc.courseTypeId ?? 0),
                  courseFlagTypeId: flagId,
                  unit: Number(mc.unit ?? 0)
                };
                if (flagId >= 5) {
                  poodemaniPairs.add(`${rMid}:${cid}`);
                  poodemaniCourseIds.add(cid);
                }
              }
            })
          );
        }
      }

      return {
        ok: true,
        step: 'majorCourses',
        rowCount: totalRows,
        majorCourseByPair,
        poodemaniPairs: Array.from(poodemaniPairs),
        poodemaniCourseIds: Array.from(poodemaniCourseIds)
      };
    }

    if (step === 'courses') {
      const cleanCourseIds = Array.from(new Set((courseIds || []).map((c) => Number(c)).filter(Boolean)));
      const allRows = [];

      // Query targeted batches for the school's actual courseIds first so NO course is truncated!
      if (cleanCourseIds.length > 0) {
        for (let i = 0; i < cleanCourseIds.length; i += 25) {
          const slice = cleanCourseIds.slice(i, i + 25);
          const fId = buildFieldOrFilter('id', slice);
          let batch = await postKendoGrid(
            services,
            'api/Course/GetCourseAll',
            { filter: fId },
            { pageSize: 500, maxTotal: 1000, maxPages: 2, timeoutMs: 10000 }
          ).catch(() => []);
          if (!batch.length) {
            const fCid = buildFieldOrFilter('courseId', slice);
            batch = await postKendoGrid(
              services,
              'api/Course/GetCourseAll',
              { filter: fCid },
              { pageSize: 500, maxTotal: 1000, maxPages: 2, timeoutMs: 10000 }
            ).catch(() => []);
          }
          allRows.push(...batch);
        }
      }

      if (allRows.length === 0) {
        const stg = Number(stageTypeId || uc.stageTypeId || 0);
        const stageFilter = stg ? { logic: 'and', filters: [{ field: 'stageTypeId', operator: 'eq', value: stg }] } : null;
        const fb = await postKendoGrid(
          services,
          'api/Course/GetCourseAll',
          stageFilter ? { filter: stageFilter } : {},
          { pageSize: 1000, maxTotal: 3000, maxPages: 3, timeoutMs: 12000 }
        ).catch(() => []);
        allRows.push(...fb);
      }

      const courseSpecsById = {};
      const poodemaniCourseIds = new Set();
      const poodemaniOfficialCodes = new Set();
      for (const c of allRows) {
        const cid = Number(c.courseId ?? c.id ?? 0);
        if (!cid) continue;
        const flagId = Number(c.courseFlagTypeId ?? 0);
        const oCode = String(c.officialCourseId ?? c.courseCode ?? extractLeadingCourseCode(c.title || '')).trim();
        courseSpecsById[String(cid)] = {
          officialCourseId: oCode,
          scoreTypeId: Number(c.scoreTypeId ?? 0),
          courseTypeId: Number(c.courseTypeId ?? 0),
          courseFlagTypeId: flagId,
          unit: Number(c.unit ?? 0)
        };
        if (flagId >= 5) {
          poodemaniCourseIds.add(cid);
          if (oCode) poodemaniOfficialCodes.add(oCode);
        }
      }

      return {
        ok: true,
        step: 'courses',
        rowCount: allRows.length,
        courseSpecsById,
        poodemaniCourseIds: Array.from(poodemaniCourseIds),
        poodemaniOfficialCodes: Array.from(poodemaniOfficialCodes)
      };
    }

    if (step === 'majors') {
      let rows = [];
      try {
        const raw = await getHttpJson(services, 'api/major/Get', {}, 8000);
        rows = unwrapKendoList(services, raw).items;
      } catch (_) {
        rows = await postKendoGrid(
          services,
          'api/major/Get',
          {},
          { pageSize: 500, maxTotal: 2000, maxPages: 3, timeoutMs: 8000 }
        ).catch(() => []);
      }
      return { ok: true, step: 'majors', rowCount: rows.length };
    }

    throw new Error(`گام ناشناخته برای جداول ثابت: ${step}`);
  }

  async function handleSyncStaticTables(payload = {}) {
    const scope = await handleSyncStaticTableStep({
      step: 'schoolScope',
      majorIds: payload.majorIds || [],
      courseIds: payload.courseIds || []
    });
    const pood = await handleSyncStaticTableStep({ step: 'poodemani', majorIds: scope.majorIds, courseIds: scope.courseIds });
    const mc = await handleSyncStaticTableStep({ step: 'majorCourses', majorIds: scope.majorIds });
    const crs = await handleSyncStaticTableStep({ step: 'courses', courseIds: scope.courseIds, stageTypeId: scope.stageTypeId });
    const maj = await handleSyncStaticTableStep({ step: 'majors' });

    const poodemaniPairs = Array.from(new Set([...(pood.poodemaniPairs || []), ...(mc.poodemaniPairs || [])]));
    const poodemaniCourseIds = Array.from(
      new Set([...(pood.poodemaniCourseIds || []), ...(mc.poodemaniCourseIds || []), ...(crs.poodemaniCourseIds || [])])
    );
    const poodemaniOfficialCodes = Array.from(new Set([...(pood.poodemaniOfficialCodes || []), ...(crs.poodemaniOfficialCodes || [])]));

    const staticDb = {
      schemaVersion: '2.4',
      updatedAt: new Date().toISOString(),
      stageTypeId: scope.stageTypeId,
      stageTypeTitle: scope.stageTypeTitle,
      timeYearTypeTitle: scope.timeYearTypeTitle,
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

    cache.staticDb = staticDb;
    return { ok: true, staticDb };
  }

  /* ===================== 1. UNIFIED SCHOOL DATA ===================== */

  async function handleLoadAllSchoolData({ staticDb = null } = {}) {
    const services = getAngularServices();
    if (staticDb && typeof staticDb === 'object') {
      cache.staticDb = staticDb;
    }

    const hasStaticPoodTable = Boolean(cache.staticDb && ((cache.staticDb.poodemaniPairs && cache.staticDb.poodemaniPairs.length) || (cache.staticDb.poodemaniCourseIds && cache.staticDb.poodemaniCourseIds.length)));

    const [
      gradeTypesRaw,
      groupTypesRaw,
      groupModelTypesRaw,
      personelTypesRaw,
      classRooms,
      students,
      allCourseGroupsRaw,
      scoreClassCourseGroups,
      poodemaniRequired,
      poodemaniOptional,
      shayestegiRequired,
      shayestegiOptional,
      poodemaniTableFallback,
      teachersActive,
      teachersOther
    ] = await Promise.all([
      getData(services, 'api/BaseGeneral/GetGradeType').catch(() => []),
      getData(services, 'api/General/GetGroupType').catch(() => []),
      getData(services, 'api/General/GetGroupModelType').catch(() => []),
      getData(services, '/api/General/GetPersonelType').catch(() => []),
      postKendoGrid(services, 'api/ClassRoom/GetClassRoom', {}, { pageSize: 500, maxTotal: 1000 }).catch(() => []),
      postKendoGrid(services, 'api/RegisterStudent/GetMainRegisterStudent', {}, { pageSize: 500, maxTotal: 3000 }),
      postKendoGrid(services, 'api/CourseGroup/GetCourseGroupByClassRoomID', {}, { pageSize: 500, maxTotal: 2500 }).catch(() => []),
      postKendoGrid(services, 'api/CourseGroup/GetCourseGroupByClassRoom', {}, { pageSize: 500, maxTotal: 2500 }).catch(() => []),
      postKendoGrid(services, 'api/CourseGroup/GetPoodemaniCourseGroupByClassRoom', { isOptionalCourse: false }, { pageSize: 500, maxTotal: 2500 }).catch(() => []),
      postKendoGrid(services, 'api/CourseGroup/GetPoodemaniCourseGroupByClassRoom', { isOptionalCourse: true }, { pageSize: 500, maxTotal: 2500 }).catch(() => []),
      postKendoGrid(services, 'api/CourseGroup/GetShayestegiCourseGroupByClassRoom', { isOptionalCourse: false }, { pageSize: 500, maxTotal: 2500 }).catch(() => []),
      postKendoGrid(services, 'api/CourseGroup/GetShayestegiCourseGroupByClassRoom', { isOptionalCourse: true }, { pageSize: 500, maxTotal: 2500 }).catch(() => []),
      hasStaticPoodTable
        ? Promise.resolve([])
        : postKendoGrid(services, 'api/poodemaniCourse/GetPoodemaniCourse', {}, { pageSize: 1000, maxTotal: 3000, maxPages: 3, timeoutMs: 9000 }).catch(() => []),
      postKendoGrid(services, 'api/SchoolPersonel/GetAllSchoolPersonel', { status: true }, { pageSize: 300, maxTotal: 1000 }).catch(() => []),
      postKendoGrid(services, 'api/SchoolPersonel/GetAllSchoolPersonel', { status: false }, { pageSize: 300, maxTotal: 1000 }).catch(() => [])
    ]);

    // Authoritative Non-Poodemani map directly from Sida's #/scoreClass endpoint (GetCourseGroupByClassRoom)
    // Includes exact scoreTypeId, courseFlagTypeId, courseTypeId, groupTypeId, majorId & officialMajorId!
    const scoreClassById = new Map();
    for (const scg of scoreClassCourseGroups || []) {
      const sid = Number(scg?.id ?? scg?.courseGroupId);
      if (sid) scoreClassById.set(sid, scg);
    }
    const hasScoreClassWhitelist = scoreClassById.size > 0;

    const poodemaniGroups = [...(poodemaniRequired || []), ...(poodemaniOptional || [])];
    const shayestegiGroups = [...(shayestegiRequired || []), ...(shayestegiOptional || [])];

    const poodemaniIdSet = new Set();
    const shayestegiIdSet = new Set();
    const poodemaniById = new Map();

    for (const pg of poodemaniGroups) {
      const pid = Number(pg.id ?? pg.courseGroupId);
      if (pid) {
        poodemaniIdSet.add(pid);
        poodemaniById.set(pid, pg);
      }
    }
    for (const sg of shayestegiGroups) {
      const sid = Number(sg.id ?? sg.courseGroupId);
      if (sid) {
        poodemaniIdSet.add(sid);
        shayestegiIdSet.add(sid);
        if (!poodemaniById.has(sid)) poodemaniById.set(sid, sg);
      }
    }

    // Build static-table Poodemani lookup (from cached staticDb or lightweight fallback fetch)
    const staticLookup = extractPoodemaniLookupSets(cache.staticDb);
    for (const r of poodemaniTableFallback || []) {
      const mid = Number(r.majorId ?? r.majorID ?? 0);
      const cid = Number(r.courseId ?? r.courseID ?? r.id ?? 0);
      const oCode = String(r.officialCourseId ?? r.courseCode ?? '').trim();
      if (mid && cid) staticLookup.pairSet.add(`${mid}:${cid}`);
      if (cid) staticLookup.courseIdSet.add(cid);
      if (oCode) staticLookup.officialCodeSet.add(oCode);
    }

    // Backfill missing majorId on courseGroups from matching classRooms BEFORE Poodemani checks!
    const classById = new Map();
    const classByCode = new Map();
    for (const cls of classRooms || []) {
      if (cls && cls.id) classById.set(Number(cls.id), cls);
      const code = String(cls?.classRoomCode || cls?.code || '').trim();
      if (code) classByCode.set(`${cls.gradeTypeId || ''}:${code}`, cls);
    }
    const resolveCgMajorId = (cg) => {
      if (cg && Number(cg.majorId)) return Number(cg.majorId);
      const byId = cg?.classRoomId ? classById.get(Number(cg.classRoomId)) : null;
      if (byId && Number(byId.majorId)) return Number(byId.majorId);
      const gCode = String(cg?.groupCode || '').trim();
      const byCode = gCode ? classByCode.get(`${cg.gradeTypeId || ''}:${gCode}`) : null;
      return byCode && Number(byCode.majorId) ? Number(byCode.majorId) : 0;
    };

    // Source 5: Authoritative per-course CheckPoodemani for any remaining non-matched courses
    const uniquePairs = [];
    const seenPairs = new Set();
    for (const cg of allCourseGroupsRaw || []) {
      const id = Number(cg.id ?? cg.courseGroupId);
      const scg = id ? scoreClassById.get(id) : null;
      if (scg) {
        if (scg.majorId && !cg.majorId) cg.majorId = scg.majorId;
        if (scg.scoreTypeId !== undefined && scg.scoreTypeId !== null) cg.scoreTypeId = scg.scoreTypeId;
        if (scg.courseFlagTypeId !== undefined && scg.courseFlagTypeId !== null) cg.courseFlagTypeId = scg.courseFlagTypeId;
        if (scg.courseTypeId !== undefined && scg.courseTypeId !== null) cg.courseTypeId = scg.courseTypeId;
        if (scg.groupTypeId !== undefined && scg.groupTypeId !== null) cg.groupTypeId = scg.groupTypeId;
        if (scg.groupModelTypeId !== undefined && scg.groupModelTypeId !== null) cg.groupModelTypeId = scg.groupModelTypeId;
        if (scg.officialMajorId && !cg.officialMajorId) cg.officialMajorId = scg.officialMajorId;
      }
      const resolvedMajor = resolveCgMajorId(cg);
      if (resolvedMajor && !cg.majorId) cg.majorId = resolvedMajor;
      if (
        poodemaniIdSet.has(id) ||
        isCourseInStaticPoodemani(cg, staticLookup) ||
        Number(cg.courseFlagTypeId || 0) >= 5 ||
        cg.isPoodemani === true
      ) {
        continue;
      }
      if (cg.majorId && cg.courseId) {
        const pairKey = `${Number(cg.majorId)}:${Number(cg.courseId)}`;
        if (!seenPairs.has(pairKey)) {
          seenPairs.add(pairKey);
          uniquePairs.push({ majorId: Number(cg.majorId), courseId: Number(cg.courseId), key: pairKey });
        }
      }
    }

    const poodemaniByPair = new Map();
    for (let i = 0; i < uniquePairs.length; i += 8) {
      const slice = uniquePairs.slice(i, i + 8);
      await Promise.all(
        slice.map(async (p) => {
          const isPood = await checkIsPoodemaniCourse(services, p.majorId, p.courseId);
          poodemaniByPair.set(p.key, isPood);
        })
      );
    }

    const allCourseGroups = [];
    const seenCgIds = new Set();
    for (const cg of allCourseGroupsRaw || []) {
      const id = Number(cg.id ?? cg.courseGroupId);
      const scg = id ? scoreClassById.get(id) : null;
      const cid = Number(cg.courseId || 0);
      const mid = Number(cg.majorId || 0);
      const pairKey = mid && cid ? `${mid}:${cid}` : '';
      const spec = (mid && cid && staticLookup.majorCourseByPair[pairKey]) || (cid && staticLookup.courseSpecsById[String(cid)]) || null;

      const mergedFlag = scg?.courseFlagTypeId ?? cg.courseFlagTypeId ?? spec?.courseFlagTypeId;
      const mergedScoreType = scg?.scoreTypeId ?? cg.scoreTypeId ?? spec?.scoreTypeId;
      const mergedGroupType = scg?.groupTypeId ?? cg.groupTypeId;

      const isPood =
        poodemaniIdSet.has(id) ||
        isCourseInStaticPoodemani(cg, staticLookup) ||
        Boolean(pairKey && poodemaniByPair.get(pairKey)) ||
        Number(mergedFlag || 0) >= 5 ||
        cg.isPoodemani === true;

      if (isPood && id) poodemaniIdSet.add(id);

      const enriched = {
        ...cg,
        scoreTypeId: mergedScoreType,
        courseFlagTypeId: mergedFlag,
        groupTypeId: mergedGroupType,
        courseTypeId: scg?.courseTypeId ?? cg.courseTypeId ?? spec?.courseTypeId,
        groupModelTypeId: scg?.groupModelTypeId ?? cg.groupModelTypeId,
        officialMajorId: scg?.officialMajorId ?? cg.officialMajorId,
        __inScoreClassApi: Boolean(scg),
        __isPoodemani: isPood,
        __isShayestegi: shayestegiIdSet.has(id)
      };
      allCourseGroups.push(enriched);
      if (id) seenCgIds.add(id);
    }
    for (const [sid, scg] of scoreClassById.entries()) {
      if (!seenCgIds.has(sid)) {
        const isPood = poodemaniIdSet.has(sid) || Number(scg.courseFlagTypeId || 0) >= 5;
        allCourseGroups.push({
          ...scg,
          id: scg.id ?? scg.courseGroupId,
          __inScoreClassApi: true,
          __isPoodemani: isPood,
          __isShayestegi: shayestegiIdSet.has(sid)
        });
        seenCgIds.add(sid);
      }
    }
    for (const [pid, pg] of poodemaniById.entries()) {
      if (!seenCgIds.has(pid)) {
        allCourseGroups.push({
          ...pg,
          id: pg.id ?? pg.courseGroupId,
          __inScoreClassApi: false,
          __isPoodemani: true,
          __isShayestegi: shayestegiIdSet.has(pid)
        });
      }
    }

    const gradeTypes = unwrapKendoList(services, gradeTypesRaw).items;
    cache.groupTypes = unwrapKendoList(services, groupTypesRaw).items;
    cache.groupModelTypes = unwrapKendoList(services, groupModelTypesRaw).items;
    const personelTypes = unwrapKendoList(services, personelTypesRaw).items;

    const teacherMap = new Map();
    for (const t of teachersActive || []) {
      const key = String(t.id ?? t.personelId ?? Math.random());
      teacherMap.set(key, { ...t, personelTypeId: t.personelTypeId || 1 });
    }
    for (const t of teachersOther || []) {
      const key = String(t.id ?? t.personelId ?? Math.random());
      if (!teacherMap.has(key)) {
        teacherMap.set(key, { ...t, personelTypeId: t.personelTypeId || 2 });
      }
    }

    const uc = services.$rootScope?.userContext || {};
    const safeContext = {
      schoolTitle: uc.schoolTitle || '',
      timeYearTypeTitle: uc.timeYearTypeTitle || '',
      timeDoreTypeTitle: uc.timeDoreTypeTitle || '',
      timeYearTypeId: uc.timeYearTypeId || null,
      timeDoreTypeId: uc.timeDoreTypeId || null,
      stageTypeId: uc.stageTypeId || null,
      stageTypeTitle: uc.stageTypeTitle || '',
      organizationTypeId: uc.organizationTypeId || null,
      schoolModelTypeId: uc.schoolModelTypeId || null
    };

    return {
      ok: true,
      userContext: safeContext,
      gradeTypes: cleanPlainObject(gradeTypes),
      groupTypes: cleanPlainObject(cache.groupTypes),
      personelTypes: cleanPlainObject(personelTypes),
      classRooms: cleanPlainObject(classRooms),
      students: cleanPlainObject(students),
      allCourseGroups: cleanPlainObject(allCourseGroups),
      hasScoreClassWhitelist,
      poodemaniCourseGroupIds: Array.from(poodemaniIdSet),
      teachers: cleanPlainObject(Array.from(teacherMap.values()))
    };
  }

  /* ===================== 2. CLASS COURSES & TEACHER MANAGEMENT ===================== */

  async function handleLoadClassApprovedCourses({ classRoom, stageTypeId }) {
    const services = getAngularServices();
    const stage = Number(stageTypeId || services.$rootScope?.userContext?.stageTypeId || 0);
    const useChangeMajorEndpoint = [11, 12, 13, 14, 15].includes(stage);

    const kendoFilter =
      classRoom && classRoom.gradeTypeId && classRoom.majorId
        ? {
            logic: 'and',
            filters: [
              { field: 'gradeTypeId', operator: 'eq', value: Number(classRoom.gradeTypeId) },
              { field: 'majorId', operator: 'eq', value: Number(classRoom.majorId) }
            ]
          }
        : undefined;

    const primaryUrl = useChangeMajorEndpoint
      ? 'api/Course/GetCourseAllChangeMajor'
      : 'api/Course/GetCourseandCourseGroupAll';
    const fallbackUrl = useChangeMajorEndpoint
      ? 'api/Course/GetCourseandCourseGroupAll'
      : 'api/Course/GetCourseAll';

    const [coursesPrimary, existingGroups] = await Promise.all([
      postKendoGrid(services, primaryUrl, kendoFilter ? { filter: kendoFilter } : {}, {
        pageSize: 300,
        maxTotal: 800
      }).catch(() => []),
      postKendoGrid(
        services,
        'api/CourseGroup/GetCourseGroupByClassRoomID',
        classRoom && classRoom.id ? { classRoomID: classRoom.id } : {},
        { pageSize: 300, maxTotal: 600 }
      ).catch(() => [])
    ]);

    let courses = coursesPrimary || [];
    if (!courses.length) {
      courses = await postKendoGrid(services, fallbackUrl, kendoFilter ? { filter: kendoFilter } : {}, {
        pageSize: 300,
        maxTotal: 800
      }).catch(() => []);
    }

    if (classRoom && classRoom.gradeTypeId && classRoom.majorId && courses.length > 0) {
      const strict = courses.filter(
        (c) =>
          (c.gradeTypeId == null || Number(c.gradeTypeId) === Number(classRoom.gradeTypeId)) &&
          (c.majorId == null || Number(c.majorId) === Number(classRoom.majorId))
      );
      if (strict.length > 0) courses = strict;
    }

    // Check enrollment count & scored flag for each existing course group in this class (batched in parallel)
    const enrollmentInfo = {};
    const BATCH = 6;
    for (let i = 0; i < existingGroups.length; i += BATCH) {
      await Promise.all(
        existingGroups.slice(i, i + BATCH).map(async (cg) => {
          try {
            const rows = await postKendoGrid(
              services,
              'api/CourseScore/GetCourseScoreByCourseGroup',
              { courseGroup: [Number(cg.id)] },
              { pageSize: 200, maxTotal: 500 }
            );
            const hasScores = rows.some((r) => detectRowHasAnyScore(r));
            enrollmentInfo[String(cg.id)] = { enrolledCount: rows.length, hasScores };
          } catch (_) {
            enrollmentInfo[String(cg.id)] = { enrolledCount: 0, hasScores: false };
          }
        })
      );
    }

    return {
      ok: true,
      courses: cleanPlainObject(courses),
      existingGroups: cleanPlainObject(existingGroups),
      enrollmentInfo
    };
  }

  async function handleAddCourseGroup({ classRoom, course, groupTypeId, classRoomCode, stageTypeId, dryRun }) {
    const services = getAngularServices();
    const stage = Number(stageTypeId || services.$rootScope?.userContext?.stageTypeId || 0);
    const courseId = course.courseId || course.id;
    const courseTitle = course.title || course.courseTitle || `درس ${courseId}`;
    const code = classRoomCode || classRoom.classRoomCode || classRoom.code || '';

    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        message: `[آزمایشی] درس‌گروه «${courseTitle}» برای کلاس (شماره گروه ${code}) ایجاد می‌شود.`
      };
    }

    const payload = {
      classRoomId: classRoom.id,
      capacity: classRoom.capacity || 30,
      gradeTypeId: classRoom.gradeTypeId,
      majorId: classRoom.majorId,
      classRoomCode: code,
      courseId,
      courseTitle,
      groupTypeId: Number(groupTypeId) || 1,
      status: [11, 12, 13, 14, 15].includes(stage)
    };

    await postData(services, '/api/CourseGroup/AddCourseGroup', payload);
    return {
      ok: true,
      message: `درس‌گروه «${courseTitle}» با موفقیت ایجاد شد.`
    };
  }

  async function handleDeleteCourseGroup({ courseGroupId, dryRun }) {
    const services = getAngularServices();
    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        message: `[آزمایشی] درس‌گروه (کد ${courseGroupId}) آماده حذف است.`
      };
    }
    await postData(services, '/api/CourseGroup/DeleteCourseGroup', { key: Number(courseGroupId) });
    return {
      ok: true,
      message: `درس‌گروه (کد ${courseGroupId}) با موفقیت حذف شد.`
    };
  }

  async function handleValidateAndAssignTeacher({ courseGroup, teacher, personelTypeId, unassign, dryRun }) {
    const services = getAngularServices();
    const entity = cleanPlainObject(courseGroup);

    const canChange = await postData(services, '/api/CourseGroup/ValidationForChengeTeacher', entity);
    if (canChange === false) {
      throw new Error(
        'برای این درس‌گروه نمره ثبت شده و تغییر مستقیم معلم مجاز نیست؛ از بخش «تفویض اختیار معلمان» استفاده کنید.'
      );
    }

    const cgTitle = entity.title || entity.courseTitle || `درس‌گروه ${entity.id}`;

    if (unassign) {
      if (dryRun) {
        return {
          ok: true,
          dryRun: true,
          message: `[آزمایشی] معلم از «${cgTitle}» برداشته می‌شود (بدون حذف درس‌گروه).`
        };
      }
      entity.SchoolPersonelId = null;
      entity.schoolPersonelId = null;
      entity.personelId = null;
      entity.significationDetailKey = null;
      await postData(services, '/api/CourseGroup/UpdateCourseGroupForPersonel', entity);
      return {
        ok: true,
        message: `معلم با موفقیت از «${cgTitle}» برداشته شد (درس‌گروه حفظ شد).`
      };
    }

    if (!teacher) throw new Error('دبیری انتخاب نشده است.');
    const tName = `${teacher.personelFirstName || teacher.name || ''} ${teacher.personelLastName || teacher.lName || ''}`.trim();

    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        message: `[آزمایشی] «${cgTitle}» به دبیر «${tName}» تخصیص می‌یابد.`
      };
    }

    entity.SchoolPersonelId = teacher.id;
    entity.significationDetailKey = teacher.significationDetailKey;
    entity.personelTypeId = Number(personelTypeId || teacher.personelTypeId || 1);

    await postData(services, '/api/CourseGroup/UpdateCourseGroupForPersonel', entity);
    return {
      ok: true,
      message: `«${cgTitle}» با موفقیت به دبیر «${tName}» تخصیص یافت.`
    };
  }

  /* ===================== 3. UNIT SELECTION (ADDITIVE-ONLY & SAFE DELETE) ===================== */

  async function ensureGroupLookups(services) {
    if (!cache.groupTypes.length) {
      const r = await getData(services, 'api/General/GetGroupType').catch(() => []);
      cache.groupTypes = unwrapKendoList(services, r).items;
    }
    if (!cache.groupModelTypes.length) {
      const r = await getData(services, 'api/General/GetGroupModelType').catch(() => []);
      cache.groupModelTypes = unwrapKendoList(services, r).items;
    }
  }

  async function getStudentCurrentCourses(services, studentId) {
    return await postKendoGrid(
      services,
      'api/RegisterStudent/GetStudentCourseScore',
      { key: studentId },
      { pageSize: 200, maxTotal: 400 }
    );
  }

  async function handleAddCoursesForStudent({ student, courseGroups, classRoom, dryRun }) {
    const services = getAngularServices();
    await ensureGroupLookups(services);

    // STRICTLY ADDITIVE-ONLY: read oldSus, NEVER modify or delete existing items!
    const oldSus = await getStudentCurrentCourses(services, student.studentId);
    const newSus = cleanPlainObject(oldSus);
    const addedTitles = [];

    for (const rawCg of courseGroups || []) {
      const cg = cleanPlainObject(rawCg);
      const exists = newSus.some((e) => Number(e.courseId) === Number(cg.courseId));
      if (exists) continue;

      const groupTypeId = cg.groupTypeId || 1;
      const groupModelTypeId = cg.groupModelTypeId || 1;
      const gtObj = cache.groupTypes.find((e) => Number(e.value ?? e.id) === Number(groupTypeId));
      const gmObj = cache.groupModelTypes.find((e) => Number(e.key ?? e.value ?? e.id) === Number(groupModelTypeId));

      const newItem = {
        ...cg,
        courseGroupId: cg.courseGroupId || cg.id,
        gradeTypeId: student.gradeTypeId,
        historyId: student.id,
        classRoomId: (classRoom && classRoom.id) || cg.classRoomId || student.classRoomId,
        groupCode: cg.groupCode || (classRoom && (classRoom.classRoomCode || classRoom.code)) || student.classRoomCode || student.groupCode,
        studentId: student.studentId,
        groupTypeId,
        groupModelTypeId,
        groupTypeTitle: cg.groupTypeTitle || (gtObj ? gtObj.text || gtObj.title : ''),
        groupModelTitle: cg.groupModelTitle || (gmObj ? gmObj.value || gmObj.text || gmObj.title : ''),
        courseId: cg.courseId,
        id: 0,
        courseTitle: cg.courseTitle || cg.title || ''
      };

      newSus.push(newItem);
      addedTitles.push(newItem.courseTitle || String(newItem.courseId));
    }

    if (addedTitles.length === 0) {
      return {
        ok: true,
        skipped: true,
        addedCount: 0,
        message: 'کامل است (تمام دروس این کلاس را از قبل دارد).'
      };
    }

    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        addedCount: addedTitles.length,
        addedTitles,
        message: `[آزمایشی] ${addedTitles.length} درس جدید اضافه می‌شود (بدون تغییر در دروس قبلی): ${addedTitles.join('، ')}`
      };
    }

    await postData(services, 'api/StudentUnitSelection/Compute', {
      studentUnitSelectionOld: cleanPlainObject(oldSus),
      studentUnitSelectionNew: newSus,
      majorId: student.majorId,
      studentId: student.studentId
    });

    return {
      ok: true,
      addedCount: addedTitles.length,
      addedTitles,
      message: `${addedTitles.length} درس جدید اضافه شد (${addedTitles.join('، ')})`
    };
  }

  async function handleDeleteCoursesForStudent({ student, targetCourseIds, deleteAll, dryRun }) {
    const services = getAngularServices();
    const oldSus = await getStudentCurrentCourses(services, student.studentId);

    const idSet = new Set((targetCourseIds || []).map((id) => Number(id)));
    const candidates = deleteAll
      ? oldSus
      : oldSus.filter((c) => idSet.has(Number(c.courseId)) || idSet.has(Number(c.courseGroupId)));

    if (!candidates.length) {
      return {
        ok: true,
        skipped: true,
        deletedCount: 0,
        message: 'این درس در انتخاب واحد این دانش‌آموز ثبت نشده است.'
      };
    }

    const deletable = [];
    const finalSkipped = [];

    for (const item of candidates) {
      let isFinal = false;
      try {
        isFinal = Boolean(
          await postData(services, 'api/StudentUnitSelection/HasFinal', {
            id: item.id,
            studentId: item.studentId || student.studentId,
            majorId: student.majorId,
            courseId: item.courseId,
            gradeTypeId: student.gradeTypeId
          })
        );
      } catch (_) {
        isFinal = false;
      }

      if (isFinal) {
        finalSkipped.push(item.courseTitle || String(item.courseId));
      } else {
        const copy = cleanPlainObject(item);
        copy.gradeTypeId = student.gradeTypeId;
        deletable.push(copy);
      }
    }

    if (!deletable.length) {
      return {
        ok: true,
        skipped: true,
        deletedCount: 0,
        finalSkipped,
        message: `درس نهایی است و فقط از سیستم فاینال قابل حذف می‌باشد: ${finalSkipped.join('، ')}`
      };
    }

    const deletedTitles = deletable.map((d) => d.courseTitle || String(d.courseId));

    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        deletedCount: deletable.length,
        deletedTitles,
        finalSkipped,
        message: `[آزمایشی] حذف درس (${deletedTitles.join('، ')})`
      };
    }

    const res = await postData(services, 'api/StudentUnitSelection/DeleteStudentUnitSelection', {
      majorId: student.majorId,
      studentId: student.studentId,
      studentUnitSelectionNew: deletable
    });

    const warnings = Array.isArray(res) ? res : [];
    const warnNote = warnings.length ? ` | هشدار سیدا: ${warnings.join(' ، ')}` : '';
    return {
      ok: true,
      deletedCount: deletable.length,
      deletedTitles,
      finalSkipped,
      warnings,
      message: `حذف شد (${deletedTitles.join('، ')})${warnNote}`
    };
  }

  /* ===================== 4. EXACT SIDA SCORE AUDIT (v1.4) ===================== */

  const KNOWN_SCORE_KEYS = [
    'mostamar1', 'nimeh1', 'mostamar2', 'nimeh2', 'shahrivar', 'mordad', 'mehr', 'dey',
    'valMostamar', 'valPoodemani'
  ];

  function detectRowHasAnyScore(row) {
    if (!row || typeof row !== 'object') return false;
    for (const k of KNOWN_SCORE_KEYS) {
      if (row[k] !== undefined && row[k] !== null && row[k] !== '') {
        const n = Number(row[k]);
        if (Number.isFinite(n) && n > 0) return true;
      }
    }
    for (const [k, v] of Object.entries(row)) {
      if (v === null || v === undefined || v === '') continue;
      if (/(score|mark|mostamar|nimeh|payani|poodeman)/i.test(k) && !/(id|type|title|status|code|date|count|absence)/i.test(k)) {
        const n = Number(v);
        if (Number.isFinite(n) && n > 0) return true;
      }
    }
    return false;
  }

  // Exact line-for-line mirror of live Sida /Sida/App/services/scoreComputService.js -> processCousreScore
  function computeWeightsFallback(gt, pt, year, schooltype, scoreType) {
    if (gt == 7 && (pt == 4 || pt == 5 || pt == 6) && year >= 1397 && (schooltype == 22 || schooltype == 23)) {
      return { mostamar1: 0, nimeh1: 0, mostamar2: 0, nimeh2: 1, newScoreType: 3 };
    }
    if ((gt == 1 || gt == 7 || gt == 5) && scoreType == 1 && pt == 1) {
      return { mostamar1: 0.1, nimeh1: 0.2, mostamar2: 0.1, nimeh2: 0.6, newScoreType: 1 };
    }
    if ((gt == 1 || gt == 7 || gt == 5) && scoreType == 7 && pt == 1 && year >= 1395) {
      return { mostamar1: 0.125, nimeh1: 0.25, mostamar2: 0.125, nimeh2: 0.5, newScoreType: 7 };
    }
    if (gt == 5 && pt == 2 && year >= 1390) {
      return { mostamar1: 0, nimeh1: 0, mostamar2: 0, nimeh2: 1, newScoreType: 3 };
    }
    if ((gt == 1 || gt == 7 || gt == 5) && scoreType == 1 && (pt == 2 || pt == 4 || pt == 5 || pt == 6)) {
      return { mostamar1: 0, nimeh1: 0, mostamar2: 0.2, nimeh2: 0.8, newScoreType: 2 };
    }
    if ((gt == 1 || gt == 7 || gt == 5) && scoreType == 7 && (pt == 2 || pt == 4 || pt == 5 || pt == 6) && year >= 1395) {
      return { mostamar1: 0, nimeh1: 0, mostamar2: 0.25, nimeh2: 0.75, newScoreType: 2 };
    }
    if ((gt == 1 || gt == 7 || gt == 5) && scoreType == 4 && (pt == 1 || pt == 2 || pt == 4 || pt == 5 || pt == 6)) {
      return { mostamar1: 0, nimeh1: 0, mostamar2: 0.2, nimeh2: 0.8, newScoreType: 4 };
    }
    if ((gt == 1 || gt == 7 || gt == 5) && scoreType == 5 && (pt == 4 || pt == 5 || pt == 6)) {
      return { mostamar1: 0, nimeh1: 0, mostamar2: 0.5, nimeh2: 0.5, newScoreType: 5 };
    }
    if ((gt == 1 || gt == 7 || gt == 5) && scoreType == 2 && pt == 1) {
      return { mostamar1: 0, nimeh1: 0.5, mostamar2: 0, nimeh2: 0.5, newScoreType: 2 };
    }
    if ((gt == 1 || gt == 7 || gt == 5) && scoreType == 2 && (pt == 2 || pt == 6)) {
      return { mostamar1: 0, nimeh1: 0, mostamar2: 0, nimeh2: 1, newScoreType: 3 };
    }
    if ((gt == 1 || gt == 7 || gt == 5) && scoreType == 1 && (pt == 4 || pt == 5 || pt == 6)) {
      return { mostamar1: 0, nimeh1: 0, mostamar2: 0, nimeh2: 1, newScoreType: 3 };
    }
    if ((gt == 1 || gt == 7 || gt == 5) && pt == 3) {
      return { mostamar1: 0, nimeh1: 0, mostamar2: 0, nimeh2: 1, newScoreType: 3 };
    }
    if ((gt == 1 || gt == 7 || gt == 5) && pt == 1 && year >= 1401 && scoreType == 3) {
      return { mostamar1: 0, nimeh1: 1, mostamar2: 0, nimeh2: 1, newScoreType: 3 };
    }
    if ((gt == 1 || gt == 7 || gt == 5) && scoreType == 3) {
      return { mostamar1: 0, nimeh1: 0, mostamar2: 0, nimeh2: 1, newScoreType: 3 };
    }
    if (gt == 2 || gt == 9 || gt == 4) {
      return { mostamar1: 0, nimeh1: 0, mostamar2: 0, nimeh2: 1, newScoreType: 3 };
    }
    if (gt == 8) {
      return { mostamar1: 0, nimeh1: 0, mostamar2: 0, nimeh2: 0, newScoreType: 0 };
    }
    if (gt == 6 && year < 1390) {
      return { mostamar1: 0, nimeh1: 0, mostamar2: 0, nimeh2: 0, newScoreType: 0 };
    }
    if (gt == 6 && year >= 1390) {
      return { mostamar1: 0, nimeh1: 0, mostamar2: 0, nimeh2: 1, newScoreType: 3 };
    }
    if ((gt == 1 || gt == 7 || gt == 5) && scoreType != 1 && (pt == 4 || pt == 5 || pt == 6)) {
      return { mostamar1: 0, nimeh1: 0, mostamar2: 0, nimeh2: 1, newScoreType: 3 };
    }
    if ((gt == 1 || gt == 7) && scoreType == 8 && pt == 1) {
      return { mostamar1: 0.166, nimeh1: 0.166, mostamar2: 0.332, nimeh2: 0.332, newScoreType: 8 };
    }
    if ((gt == 1 || gt == 7) && scoreType == 8 && pt == 2) {
      return { mostamar1: 0, nimeh1: 0, mostamar2: 0.333, nimeh2: 0.666, newScoreType: 2 };
    }
    return { mostamar1: 0, nimeh1: 0, mostamar2: 0, nimeh2: 0, newScoreType: 0 };
  }

  function resolveApplicableNonPoodemaniSlots(services, courseGroup, customNoContinuousKeywords) {
    const allowed = { mostamar1: true, nimeh1: true, mostamar2: true, nimeh2: true };

    // 1. Sida rule (scoreClassController.js lines 43 & 283): scoreTypeId == 3 ONLY has nimeh2 (پایانی دوم)
    if (Number(courseGroup?.scoreTypeId) === 3) {
      return { mostamar1: false, nimeh1: false, mostamar2: false, nimeh2: true, courseKind: 'term2Only' };
    }

    // 2. Sida native scoreComputService.processCousreScore (with exact fallback when service isn't lazy-loaded yet)
    const uc = services.$rootScope?.userContext || {};
    const scoreTypeNum = Number(courseGroup?.scoreTypeId || 0);
    let weightRes = null;
    if (scoreTypeNum > 0 && services.scoreComputService && typeof services.scoreComputService.processCousreScore === 'function') {
      try {
        weightRes = services.scoreComputService.processCousreScore(
          courseGroup.groupTypeId || 1,
          uc.timeDoreTypeId,
          uc.timeYearTypeId,
          uc.organizationTypeId,
          scoreTypeNum
        );
      } catch (_) {}
    }
    if (!weightRes && scoreTypeNum > 0) {
      weightRes = computeWeightsFallback(
        courseGroup.groupTypeId || 1,
        uc.timeDoreTypeId || 1,
        uc.timeYearTypeId || 1405,
        uc.organizationTypeId || 0,
        scoreTypeNum
      );
    }
    if (weightRes && typeof weightRes === 'object') {
      const isAdult =
        [5, 12, 23].includes(Number(uc.organizationTypeId)) ||
        [6, 11, 13].includes(Number(uc.schoolModelTypeId));
      const isSpecialStage = [5, 45].includes(Number(uc.stageTypeId));
      if (!isAdult && !isSpecialStage) {
        if (weightRes.mostamar1 !== undefined) allowed.mostamar1 = Number(weightRes.mostamar1) > 0;
        if (weightRes.nimeh1 !== undefined) allowed.nimeh1 = Number(weightRes.nimeh1) > 0;
        if (weightRes.mostamar2 !== undefined) allowed.mostamar2 = Number(weightRes.mostamar2) > 0;
        if (weightRes.nimeh2 !== undefined) allowed.nimeh2 = Number(weightRes.nimeh2) > 0;
      }
    }

    // 3. Editable Persian keyword safeguard for courses without continuous grades (تربیت بدنی / انضباط / ورزش / کارآموزی)
    const titleNorm = normalizeFa(courseGroup?.title || courseGroup?.courseTitle || '');
    const kws =
      Array.isArray(customNoContinuousKeywords) && customNoContinuousKeywords.length
        ? customNoContinuousKeywords
        : DEFAULT_NO_CONTINUOUS_KEYWORDS;

    if (kws.some((kw) => kw && titleNorm.includes(normalizeFa(kw)))) {
      allowed.mostamar1 = false;
      allowed.mostamar2 = false;
    }

    const courseKind = !allowed.mostamar1 && !allowed.nimeh1 && !allowed.mostamar2 && allowed.nimeh2
      ? 'term2Only'
      : !allowed.mostamar1 && !allowed.mostamar2
        ? 'noContinuous'
        : 'normal';
    return { ...allowed, courseKind };
  }

  async function handleGetCourseGroupStudents({ courseGroupId }) {
    const services = getAngularServices();
    const enrolled = await postKendoGrid(
      services,
      'api/CourseScore/GetCourseScoreByCourseGroup',
      { courseGroup: [Number(courseGroupId)] },
      { pageSize: 500, maxTotal: 1000 }
    );

    const enriched = enrolled.map((row) => ({
      ...cleanPlainObject(row),
      __hasAnyScore: detectRowHasAnyScore(row)
    }));

    return {
      ok: true,
      enrolled: enriched
    };
  }

  /**
   * Non-Poodemani Score Fetcher (uses EXACT Sida endpoint: api/courseScore/GetCourseScoreByCourseGroupForScore)
   * Exact fields: mostamar1 (absence1), nimeh1 (absence2), mostamar2 (absence3), nimeh2 (absence4)
   */
  async function handleGetNonPoodemaniScores({ courseGroup, wantShifts, wantSlots, customNoContinuousKeywords }) {
    const services = getAngularServices();

    // Safeguard: double-check Static Tables DB + CheckPoodemani + direct Poodemani Topics lookup
    const staticLookup = extractPoodemaniLookupSets(cache.staticDb);
    const titleCode = extractLeadingCourseCode(courseGroup?.title || courseGroup?.courseTitle || '');
    const isVocationalCode = Number(courseGroup?.courseId || 0) >= 100000 || titleCode.length >= 6;
    const confirmedInScoreClass = Boolean(courseGroup?.__inScoreClassApi) && Number(courseGroup?.courseFlagTypeId || 0) < 5;

    let isPoodemaniCourse =
      Boolean(courseGroup?.__isPoodemani) ||
      Boolean(courseGroup?.__isShayestegi) ||
      isCourseInStaticPoodemani(courseGroup, staticLookup) ||
      (await checkIsPoodemaniCourse(services, courseGroup?.majorId, courseGroup?.courseId));

    if (!isPoodemaniCourse && !confirmedInScoreClass && courseGroup?.courseId) {
      const topics = await getCoursePoodemaniTopics(services, courseGroup).catch(() => []);
      if (Array.isArray(topics) && topics.length > 0) {
        isPoodemaniCourse = true;
        if (courseGroup.majorId && courseGroup.courseId) {
          cache.poodemaniCheckByKey.set(`${Number(courseGroup.majorId)}:${Number(courseGroup.courseId)}`, true);
        }
      }
    }

    if (!isPoodemaniCourse && isVocationalCode && courseGroup?.id && courseGroup?.courseId) {
      try {
        const unitRaw = await postHttpJson(
          services,
          'api/PoodemaniUnitSelection/GetPoodemaniCourseUnit',
          {
            courseGroupId: Number(courseGroup.id),
            courseId: Number(courseGroup.courseId),
            majorId: Number(courseGroup.majorId || 0)
          },
          6000
        );
        const unitObj = unitRaw && typeof unitRaw === 'object' && 'resultCode' in unitRaw ? unitRaw.data : unitRaw;
        if (unitObj && Number(unitObj.courseFlagTypeId || 0) >= 5) {
          isPoodemaniCourse = true;
          if (courseGroup.majorId && courseGroup.courseId) {
            cache.poodemaniCheckByKey.set(`${Number(courseGroup.majorId)}:${Number(courseGroup.courseId)}`, true);
          }
        }
      } catch (_) {}
    }

    if (isPoodemaniCourse) {
      return {
        ok: true,
        skippedPoodemani: true,
        promotedPoodemani: true,
        courseKind: 'poodemani',
        allowedSlots: { mostamar1: false, nimeh1: false, mostamar2: false, nimeh2: false },
        rows: []
      };
    }

    const slotPolicy = resolveApplicableNonPoodemaniSlots(services, courseGroup, customNoContinuousKeywords);

    // If caller passed exact wantSlots (e.g. ['mostamar1']), skip HTTP fetch immediately when none apply!
    const reqSlots = Array.isArray(wantSlots) && wantSlots.length ? wantSlots : null;
    if (reqSlots && !reqSlots.some((s) => Boolean(slotPolicy[s]))) {
      return {
        ok: true,
        skippedForPeriod: true,
        courseKind: slotPolicy.courseKind,
        scoreTypeId: courseGroup?.scoreTypeId ?? null,
        allowedSlots: {
          mostamar1: slotPolicy.mostamar1,
          nimeh1: slotPolicy.nimeh1,
          mostamar2: slotPolicy.mostamar2,
          nimeh2: slotPolicy.nimeh2
        },
        rows: []
      };
    }

    const shiftsToFetch = [];
    const reqShifts = Array.isArray(wantShifts) && wantShifts.length ? wantShifts : ['1', '2'];
    if (reqShifts.includes('1') && ((reqSlots ? (reqSlots.includes('mostamar1') && slotPolicy.mostamar1) || (reqSlots.includes('nimeh1') && slotPolicy.nimeh1) : slotPolicy.mostamar1 || slotPolicy.nimeh1))) {
      shiftsToFetch.push('1');
    }
    if (reqShifts.includes('2') && ((reqSlots ? (reqSlots.includes('mostamar2') && slotPolicy.mostamar2) || (reqSlots.includes('nimeh2') && slotPolicy.nimeh2) : slotPolicy.mostamar2 || slotPolicy.nimeh2))) {
      shiftsToFetch.push('2');
    }

    if (shiftsToFetch.length === 0) {
      return {
        ok: true,
        skippedForPeriod: true,
        courseKind: slotPolicy.courseKind,
        scoreTypeId: courseGroup?.scoreTypeId ?? null,
        allowedSlots: {
          mostamar1: slotPolicy.mostamar1,
          nimeh1: slotPolicy.nimeh1,
          mostamar2: slotPolicy.mostamar2,
          nimeh2: slotPolicy.nimeh2
        },
        rows: []
      };
    }

    const byStudentId = new Map();

    for (const shiftId of shiftsToFetch) {
      const shiftRows = await postKendoGrid(
        services,
        'api/courseScore/GetCourseScoreByCourseGroupForScore',
        { courseGroup: [Number(courseGroup.id)], shiftId: String(shiftId) },
        { pageSize: 200, maxTotal: 1000 }
      );

      for (const r of shiftRows) {
        if (NON_SCORED_STUDENT_STATES.has(Number(r.studentStateTypeId))) continue;
        const sid = String(r.studentId ?? r.id);
        const existing = byStudentId.get(sid) || {
          studentId: r.studentId ?? r.id,
          studentName: `${r.name || r.studentFirstName || r.firstName || ''} ${r.lName || r.studentLastName || r.lastName || ''}`.trim() || sid,
          groupModelTypeId: Number(r.groupModelTypeId || 0),
          scores: {},
          absences: {}
        };
        if (shiftId === '1') {
          existing.scores.mostamar1 = r.mostamar1;
          existing.absences.mostamar1 = Number(r.absence1 || 0);
          existing.scores.nimeh1 = r.nimeh1;
          existing.absences.nimeh1 = Number(r.absence2 || 0);
        } else if (shiftId === '2') {
          existing.scores.mostamar2 = r.mostamar2;
          existing.absences.mostamar2 = Number(r.absence3 || 0);
          existing.scores.nimeh2 = r.nimeh2;
          existing.absences.nimeh2 = Number(r.absence4 || 0);
        }
        byStudentId.set(sid, existing);
      }
    }

    return {
      ok: true,
      courseKind: slotPolicy.courseKind,
      scoreTypeId: courseGroup?.scoreTypeId ?? null,
      allowedSlots: {
        mostamar1: slotPolicy.mostamar1,
        nimeh1: slotPolicy.nimeh1,
        mostamar2: slotPolicy.mostamar2,
        nimeh2: slotPolicy.nimeh2
      },
      rows: Array.from(byStudentId.values())
    };
  }

  /**
   * Discover & fetch the exact Poodemani CourseTopics (پودمان ۱..۵) for a Poodemani course group.
   * Reads /Sida/App/directives/popupPoodemaniCourseTopic.js once (cached) to get Sida's exact topic list API,
   * and falls back to api/PoodemaniUnitSelection/GetPoodemans.
   */
  async function discoverPoodemaniTopicUrl() {
    if (cache.poodemaniTopicUrl !== null) return cache.poodemaniTopicUrl || null;
    try {
      const url = new URL('/Sida/App/directives/popupPoodemaniCourseTopic.js', window.location.origin).href;
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const t = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
      const res = await fetch(url, {
        cache: 'force-cache',
        credentials: 'same-origin',
        signal: ctrl ? ctrl.signal : undefined
      });
      if (t) clearTimeout(t);
      if (res.ok) {
        const js = await res.text();
        const transportMatch = js.match(/transport\s*:\s*\{[\s\S]*?read\s*:\s*\{[\s\S]*?url\s*:\s*['"](\/?api\/[^'"]+)['"]/i);
        const topicMatch = js.match(/['"](\/?api\/[^'"]*(?:topic|poodeman)[^'"]*)['"]/i);
        const anyMatch = js.match(/['"](\/?api\/[A-Za-z0-9_/\-]+)['"]/i);
        const chosen = (transportMatch && transportMatch[1]) || (topicMatch && topicMatch[1]) || (anyMatch && anyMatch[1]) || '';
        cache.poodemaniTopicUrl = chosen;
        return chosen || null;
      }
    } catch (_) {}
    cache.poodemaniTopicUrl = '';
    return null;
  }

  async function getCoursePoodemaniTopics(services, courseGroup) {
    const cacheKey = `${courseGroup.courseId || ''}_${courseGroup.majorId || ''}_${courseGroup.groupTypeId || 1}`;
    if (cache.poodemaniTopicsByKey.has(cacheKey)) {
      return cache.poodemaniTopicsByKey.get(cacheKey);
    }

    let topics = [];
    const discoveredUrl = await discoverPoodemaniTopicUrl();
    if (discoveredUrl) {
      topics = await postKendoGrid(
        services,
        discoveredUrl,
        {
          courseID: courseGroup.courseId,
          majorID: courseGroup.majorId,
          courseId: courseGroup.courseId,
          majorId: courseGroup.majorId,
          groupTypeId: courseGroup.groupTypeId || 1
        },
        { pageSize: 100, maxTotal: 100, maxPages: 3, timeoutMs: 10000 }
      ).catch(() => []);
    }

    if (!topics.length) {
      // Use postHttpJson ($http.post + hard 10s timeout) so Sida's dataService.post can NEVER hang on 400/500!
      const raw = await postHttpJson(
        services,
        'api/PoodemaniUnitSelection/GetPoodemans',
        {
          courseId: courseGroup.courseId,
          majorId: courseGroup.majorId
        },
        10000
      ).catch(() => []);
      topics = unwrapKendoList(services, raw).items;
    }

    // Sort topics deterministically by explicit order/number/id so index 0..4 matches پودمان ۱..۵
    const sorted = (topics || []).slice().sort((a, b) => {
      const ordA = Number(a.priority ?? a.order ?? a.rowNumber ?? a.poodemanNumber ?? a.poodemaniCourseTopicId ?? a.id ?? 0);
      const ordB = Number(b.priority ?? b.order ?? b.rowNumber ?? b.poodemanNumber ?? b.poodemaniCourseTopicId ?? b.id ?? 0);
      return ordA - ordB;
    });

    cache.poodemaniTopicsByKey.set(cacheKey, sorted);
    return sorted;
  }

  /**
   * Poodemani Score Fetcher (uses EXACT Sida endpoint: api/TopicScore/GetCourseScoreByCourseGroupForPoodemani)
   * Exact fields from poodemaniScoreClassController.js:
   * - valPoodemani: null or 0 => missing, 0.01 => zero ('صفر'), otherwise score value
   * - valMostamar: continuous score (0..5)
   * - isGhabool == 1 => passed in earlier term (skip)
   * - shayestegiAbsenceTypeId > 1 => absent/exempt (skip)
   * - studentStateTypeId in [2,4,6,7,11,12,13] => inactive/non-scored (skip)
   */
  async function handleGetPoodemaniScores({ courseGroup, selectedPoodemans }) {
    const services = getAngularServices();
    const topics = await getCoursePoodemaniTopics(services, courseGroup);
    const wantedNums = Array.isArray(selectedPoodemans) && selectedPoodemans.length ? selectedPoodemans : [1, 2, 3, 4, 5];

    if (!topics.length) {
      return { ok: true, topicsFound: 0, resultsByPoodeman: [] };
    }

    const resultsByPoodeman = [];

    for (const pNum of wantedNums) {
      const topic = topics[pNum - 1];
      if (!topic) continue;

      const topicId = Number(topic.poodemaniCourseTopicId ?? topic.id);
      if (!topicId) continue;

      const rawRows = await postKendoGrid(
        services,
        'api/TopicScore/GetCourseScoreByCourseGroupForPoodemani',
        { status: false, key: Number(courseGroup.id), id: topicId },
        { pageSize: 200, maxTotal: 1000, maxPages: 6, timeoutMs: 12000 }
      );

      const cleanRows = [];
      for (const r of rawRows) {
        if (NON_SCORED_STUDENT_STATES.has(Number(r.studentStateTypeId))) continue;
        if (Number(r.isGhabool) === 1) continue;
        if (Number(r.shayestegiAbsenceTypeId || 1) > 1) continue;

        cleanRows.push({
          studentId: r.studentId ?? r.id,
          studentName: `${r.firstName || r.name || r.studentFirstName || ''} ${r.lastName || r.lName || r.studentLastName || ''}`.trim() || String(r.studentId ?? r.id),
          valPoodemani: r.valPoodemani,
          valMostamar: r.valMostamar,
          shayestegiScoreTypeId: r.shayestegiScoreTypeId,
          topicCourseGroupTypeId: Number(r.topicCourseGroupTypeId || 1),
          mostamarAbsenceTypeId: Number(r.mostamarAbsenceTypeId || 1)
        });
      }

      resultsByPoodeman.push({
        poodemanNumber: pNum,
        topicId,
        topicTitle: topic.title || topic.poodemaniCourseTopicTitle || `پودمان ${pNum}`,
        rows: cleanRows
      });
    }

    return {
      ok: true,
      topicsFound: topics.length,
      resultsByPoodeman
    };
  }

  /* ===================== MESSAGE BRIDGE (ISOLATED <-> MAIN) ===================== */

  if (typeof window.__SD_SIDA_UNIT_BRIDGE_HANDLER__ === 'function') {
    window.removeEventListener('message', window.__SD_SIDA_UNIT_BRIDGE_HANDLER__);
  }

  window.__SD_SIDA_UNIT_BRIDGE_HANDLER__ = async function onUnitBridgeMsg(event) {
    if (event.source !== window || !event.data || event.data.__sdUnitCmd !== true) return;
    const { action, payload, requestId } = event.data;

    try {
      let result;
      if (action === 'SYNC_STATIC_TABLE_STEP') result = await handleSyncStaticTableStep(payload || {});
      else if (action === 'SYNC_STATIC_TABLES') result = await handleSyncStaticTables(payload || {});
      else if (action === 'LOAD_ALL_SCHOOL_DATA') result = await handleLoadAllSchoolData(payload || {});
      else if (action === 'LOAD_CLASS_APPROVED_COURSES') result = await handleLoadClassApprovedCourses(payload || {});
      else if (action === 'ADD_COURSE_GROUP') result = await handleAddCourseGroup(payload || {});
      else if (action === 'DELETE_COURSE_GROUP') result = await handleDeleteCourseGroup(payload || {});
      else if (action === 'VALIDATE_AND_ASSIGN_TEACHER') result = await handleValidateAndAssignTeacher(payload || {});
      else if (action === 'GET_COURSE_GROUP_STUDENTS') result = await handleGetCourseGroupStudents(payload || {});
      else if (action === 'GET_NON_POODEMANI_SCORES') result = await handleGetNonPoodemaniScores(payload || {});
      else if (action === 'GET_POODEMANI_SCORES') result = await handleGetPoodemaniScores(payload || {});
      else if (action === 'GET_STUDENT_COURSES') {
        const services = getAngularServices();
        const courses = await getStudentCurrentCourses(services, payload.studentId);
        result = { ok: true, courses: cleanPlainObject(courses) };
      } else if (action === 'ADD_COURSES_FOR_STUDENT') result = await handleAddCoursesForStudent(payload || {});
      else if (action === 'DELETE_COURSES_FOR_STUDENT') result = await handleDeleteCoursesForStudent(payload || {});
      else throw new Error(`عملیات ناشناخته: ${action}`);

      window.postMessage({ __sdUnitReply: true, requestId, version: BRIDGE_VERSION, ...result }, '*');
    } catch (err) {
      window.postMessage(
        {
          __sdUnitReply: true,
          requestId,
          version: BRIDGE_VERSION,
          ok: false,
          error: err && err.message ? err.message : String(err)
        },
        '*'
      );
    }
  };

  window.addEventListener('message', window.__SD_SIDA_UNIT_BRIDGE_HANDLER__);
})();
