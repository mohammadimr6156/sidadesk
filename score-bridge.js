/**
 * SidaDesk — MAIN World Sida Teacher Score API Bridge (v2.4)
 * Author: Mohammadrasoul Mohammadi (mohammadimr6156)
 *
 * Uses Sida's authenticated AngularJS 1.x $http / dataService / scoreComputService
 * directly in the page's MAIN world (100% local, zero external servers):
 * 1. Loads teacher's (or manager's) CourseGroups via GetCourseGroupByTeacherID / GetCourseGroupByClassRoom
 *    and checks Poodemani status via CheckPoodemani.
 * 2. Computes exact period applicability per courseGroup using Sida's own scoreComputService,
 *    shift rules, delegation (examModelTypeId), and locked final-exam rules.
 * 3. Fetches student score lists (GetCourseScoreByCourseGroupForScore), approval locks
 *    (FinalApprovalGrades/GetMessage), and grading schedule windows (CloseScore/ShowEnabledFeature).
 * 4. Saves validated integer scores (1..20) via api/CourseScore/InserCourseScore while strictly
 *    preserving non-scorable students (states 2,4,6,7,11,12,13), absences (97/98/90), and جاری (91/92).
 */
(function () {
  'use strict';

  const BRIDGE_VERSION = '2.4';
  if (window.__SD_SIDA_SCORE_BRIDGE_VERSION__ === BRIDGE_VERSION) return;
  window.__SD_SIDA_SCORE_BRIDGE_VERSION__ = BRIDGE_VERSION;

  const NON_SCORED_STUDENT_STATES = new Set([2, 4, 6, 7, 11, 12, 13]);
  const SPECIAL_SCORE_CODES = new Set([90, 91, 92, 97, 98]);
  const TEACHER_ROLE_TYPES = new Set([304, 404, 504]);
  const MANAGER_ROLE_TYPES = new Set([300, 400, 500]);

  const PERIOD_DEFS = {
    mostamar1: { key: 'mostamar1', label: 'مستمر اول', shiftId: '1', periodTypeId: 1, absenceKey: 'absence1' },
    nimeh1: { key: 'nimeh1', label: 'پایانی اول', shiftId: '1', periodTypeId: 2, absenceKey: 'absence2' },
    mostamar2: { key: 'mostamar2', label: 'مستمر دوم', shiftId: '2', periodTypeId: 3, absenceKey: 'absence3' },
    nimeh2: { key: 'nimeh2', label: 'پایانی دوم', shiftId: '2', periodTypeId: 4, absenceKey: 'absence4' },
    shahrivar: { key: 'shahrivar', label: 'شهریور (تابستان)', shiftId: '3', periodTypeId: 5, absenceKey: 'absence5' }
  };

  const cache = {
    specificSchool: null,
    poodemaniByKey: new Map()
  };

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

    const $http = injector.has('$http') ? injector.get('$http') : null;
    const dataService = injector.has('dataService') ? injector.get('dataService') : null;
    const $rootScope = injector.has('$rootScope') ? injector.get('$rootScope') : null;
    const scoreComputService = injector.has('scoreComputService') ? injector.get('scoreComputService') : null;

    if (!$http && !dataService) {
      throw new Error('سرویس ارتباطی سیدا ($http / dataService) در دسترس نیست.');
    }

    return { ng, $http, dataService, $rootScope, scoreComputService };
  }

  function unwrapSidaEnvelope(raw) {
    if (raw === null || raw === undefined) return null;
    if (typeof raw === 'object' && 'resultCode' in raw) {
      if (raw.resultCode === 0) {
        if (raw.data === null || raw.data === undefined) return null;
        if (typeof raw.data === 'object' && Array.isArray(raw.data.data)) return raw.data.data;
        if (typeof raw.data === 'object' && Array.isArray(raw.data.records)) return raw.data.records;
        return raw.data;
      }
      if (Array.isArray(raw.failures) && raw.failures.length > 0) {
        throw new Error(raw.failures.join(' | '));
      }
      throw new Error(raw.message || `خطای سرور سیدا (کد ${raw.resultCode})`);
    }
    return raw;
  }

  function extractError(err) {
    if (!err) return 'خطای نامشخص از سرور سیدا';
    if (typeof err === 'string') return err;
    if (err.data) {
      if (typeof err.data === 'string') return err.data;
      if (Array.isArray(err.data.failures) && err.data.failures.length > 0) return err.data.failures.join(' | ');
      if (err.data.message) return err.data.message;
      if (err.data.Message) return err.data.Message;
      if (err.data.exceptionMessage) return err.data.exceptionMessage;
    }
    return err.message || err.statusText || String(err);
  }

  function httpPost(services, url, payload, timeoutMs = 25000) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error(`پاسخ سرور سیدا در آدرس ${url} بیش از حد طول کشید.`));
      }, timeoutMs);

      const finishOk = (raw) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          resolve(unwrapSidaEnvelope(raw));
        } catch (e) {
          reject(e);
        }
      };

      const finishErr = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error(extractError(err)));
      };

      try {
        if (services.$http) {
          services.$http
            .post(url, payload || {})
            .then((res) => finishOk(res && res.data !== undefined ? res.data : res))
            .catch(finishErr);
        } else {
          Promise.resolve(services.dataService.post(url, payload || {}))
            .then((res) => finishOk(res))
            .catch(finishErr);
        }
      } catch (e) {
        finishErr(e);
      }
    });
  }

  function httpGet(services, url, params = {}, timeoutMs = 20000) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error(`پاسخ سرور سیدا در آدرس ${url} بیش از حد طول کشید.`));
      }, timeoutMs);

      const finishOk = (raw) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          resolve(unwrapSidaEnvelope(raw));
        } catch (e) {
          reject(e);
        }
      };

      const finishErr = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error(extractError(err)));
      };

      try {
        if (services.$http) {
          services.$http({ method: 'GET', url, params })
            .then((res) => finishOk(res && res.data !== undefined ? res.data : res))
            .catch(finishErr);
        } else {
          Promise.resolve(services.dataService.get(url, params, true))
            .then((res) => finishOk(res))
            .catch(finishErr);
        }
      } catch (e) {
        finishErr(e);
      }
    });
  }

  /* ===================== SIDA OFFICIAL RULES ===================== */

  function computeWeightsFallback(gt, pt, year, schooltype, scoreType) {
    if (gt == 7 && (pt == 4 || pt == 5 || pt == 6) && year >= 1397 && (schooltype == 22 || schooltype == 23)) {
      return { mostamar1: 0, nimeh1: 0, mostamar2: 0, nimeh2: 1 };
    }
    if ((gt == 1 || gt == 7 || gt == 5) && scoreType == 1 && pt == 1) {
      return { mostamar1: 0.1, nimeh1: 0.2, mostamar2: 0.1, nimeh2: 0.6 };
    }
    if ((gt == 1 || gt == 7 || gt == 5) && scoreType == 7 && pt == 1 && year >= 1395) {
      return { mostamar1: 0.125, nimeh1: 0.25, mostamar2: 0.125, nimeh2: 0.5 };
    }
    if (gt == 5 && pt == 2 && year >= 1390) {
      return { mostamar1: 0, nimeh1: 0, mostamar2: 0, nimeh2: 1 };
    }
    if ((gt == 1 || gt == 7 || gt == 5) && scoreType == 1 && (pt == 2 || pt == 4 || pt == 5 || pt == 6)) {
      return { mostamar1: 0, nimeh1: 0, mostamar2: 0.2, nimeh2: 0.8 };
    }
    if ((gt == 1 || gt == 7 || gt == 5) && scoreType == 7 && (pt == 2 || pt == 4 || pt == 5 || pt == 6) && year >= 1395) {
      return { mostamar1: 0, nimeh1: 0, mostamar2: 0.25, nimeh2: 0.75 };
    }
    if ((gt == 1 || gt == 7 || gt == 5) && scoreType == 4 && (pt == 1 || pt == 2 || pt == 4 || pt == 5 || pt == 6)) {
      return { mostamar1: 0, nimeh1: 0, mostamar2: 0.2, nimeh2: 0.8 };
    }
    if ((gt == 1 || gt == 7 || gt == 5) && scoreType == 5 && (pt == 4 || pt == 5 || pt == 6)) {
      return { mostamar1: 0, nimeh1: 0, mostamar2: 0.5, nimeh2: 0.5 };
    }
    if ((gt == 1 || gt == 7 || gt == 5) && scoreType == 2 && pt == 1) {
      return { mostamar1: 0, nimeh1: 0.5, mostamar2: 0, nimeh2: 0.5 };
    }
    if ((gt == 1 || gt == 7 || gt == 5) && pt == 1 && year >= 1401 && scoreType == 3) {
      return { mostamar1: 0, nimeh1: 1, mostamar2: 0, nimeh2: 1 };
    }
    if ((gt == 1 || gt == 7) && scoreType == 8 && pt == 1) {
      return { mostamar1: 0.166, nimeh1: 0.166, mostamar2: 0.332, nimeh2: 0.332 };
    }
    if ((gt == 1 || gt == 7) && scoreType == 8 && pt == 2) {
      return { mostamar1: 0, nimeh1: 0, mostamar2: 0.333, nimeh2: 0.666 };
    }
    return { mostamar1: 0, nimeh1: 0, mostamar2: 0, nimeh2: 1 };
  }

  function getAllowedPeriodsForCourseGroup(services, cg, specificSchool) {
    const uc = (services.$rootScope && services.$rootScope.userContext) || {};
    const stageTypeId = Number(uc.stageTypeId ?? cg.stageTypeId ?? 0);
    const timeDoreTypeId = Number(uc.timeDoreTypeId ?? cg.timeDoreTypeId ?? 1);
    const timeYearTypeId = Number(uc.timeYearTypeId ?? cg.timeYearTypeId ?? 1405);
    const schoolModelTypeId = Number(uc.schoolModelTypeId ?? 0);
    const organizationTypeId = Number(uc.organizationTypeId ?? 0);

    const isOtherSchool = stageTypeId === 5 && [6, 11, 13].includes(schoolModelTypeId);
    const isMiddleOrHigh = (stageTypeId > 3 && stageTypeId < 30) || (stageTypeId > 31 && stageTypeId < 46);
    const scoreTypeId = Number(cg.scoreTypeId);
    const groupTypeId = Number(cg.groupTypeId);

    const allowed = new Set();

    let shift1Fields = [];
    if (!isOtherSchool) {
      if (timeDoreTypeId === 1 && isMiddleOrHigh && [2, 4, 5, 6].includes(scoreTypeId)) {
        shift1Fields = ['nimeh1'];
      } else if (timeDoreTypeId === 1 && isMiddleOrHigh && [1, 6, 7, 8].includes(scoreTypeId)) {
        shift1Fields = ['mostamar1', 'nimeh1'];
      } else if (stageTypeId === 3) {
        shift1Fields = ['nimeh1'];
      }
    }

    let shift2Fields = [];
    if (!isOtherSchool) {
      if (isMiddleOrHigh && [1, 5, 6, 7, 8].includes(scoreTypeId) && ![2, 7].includes(groupTypeId)) {
        shift2Fields = ['mostamar2', 'nimeh2'];
      } else if (isMiddleOrHigh && (![1, 6, 7, 8].includes(scoreTypeId) || [2, 7].includes(groupTypeId))) {
        shift2Fields = ['nimeh2'];
      } else if (stageTypeId === 3) {
        shift2Fields = ['nimeh2'];
      }
    } else {
      shift2Fields = ['nimeh2'];
    }

    let shift3Fields = [];
    const noSummerCourses = [7991, 22107, 22210, 22310, 22410, 22510, 22612];
    if (!noSummerCourses.includes(Number(cg.courseId))) {
      shift3Fields = ['shahrivar'];
    }

    let weights = null;
    if (services.scoreComputService && typeof services.scoreComputService.processCousreScore === 'function') {
      try {
        weights = services.scoreComputService.processCousreScore(
          groupTypeId,
          timeDoreTypeId,
          timeYearTypeId,
          organizationTypeId,
          scoreTypeId
        );
      } catch (_) {}
    }
    if (!weights) {
      weights = computeWeightsFallback(groupTypeId, timeDoreTypeId, timeYearTypeId, organizationTypeId, scoreTypeId);
    }

    const alwaysAllowAllShiftCols =
      [5, 32, 45].includes(stageTypeId) ||
      [5, 12, 23].includes(organizationTypeId) ||
      [6, 11, 13].includes(schoolModelTypeId);

    for (const f of [...shift1Fields, ...shift2Fields, ...shift3Fields]) {
      if (f === 'shahrivar') {
        allowed.add(f);
      } else if (alwaysAllowAllShiftCols || Number(weights[f] || 0) > 0) {
        allowed.add(f);
      }
    }

    let nimeh2LockedFinal = false;
    if (!specificSchool && Number(cg.courseTypeId) === 3 && stageTypeId === 11) {
      const gId = Number(cg.gradeTypeId);
      const cId = Number(cg.courseId);
      const mId = Number(cg.majorId);
      const grade11FinalCourses = [11011, 11021, 11031, 11051, 11081, 11101, 11171, 11181, 11191, 11231, 11241, 11271, 11281, 11311, 11321];
      if ((gId === 10 || gId === 11) && timeDoreTypeId === 1 && timeYearTypeId === 1402) nimeh2LockedFinal = true;
      if (gId === 11 && timeDoreTypeId === 1 && timeYearTypeId >= 1403 && grade11FinalCourses.includes(cId)) nimeh2LockedFinal = true;
      if (gId === 11 && mId === 16000 && timeDoreTypeId === 1 && timeYearTypeId >= 1403 && cId === 11111) nimeh2LockedFinal = true;
      if (gId === 12 && cId > 11331) nimeh2LockedFinal = true;
    }

    const delegatedPeriodId = cg.examModelTypeId && Number(cg.examModelTypeId) > 0 ? Number(cg.examModelTypeId) : null;

    return {
      allowedPeriods: Array.from(allowed),
      nimeh2LockedFinal,
      delegatedPeriodId
    };
  }

  function classifyStudentRow(row, periodKey) {
    const def = PERIOD_DEFS[periodKey];
    if (!def) return { status: 'invalid_period', editable: false, currentValue: null };

    const stateId = Number(row.studentStateTypeId ?? 1);
    if (NON_SCORED_STUDENT_STATES.has(stateId)) {
      return {
        status: 'inactive',
        reason: row.studentStateTitle || `غیرفعال (${stateId})`,
        editable: false,
        currentValue: row[periodKey] ?? null
      };
    }

    const rawVal = row[periodKey];
    const absenceVal = Number(row[def.absenceKey] ?? 0);

    if ((rawVal === 0 || rawVal === null || rawVal === undefined) && absenceVal > 1) {
      const code = absenceVal === 4 ? 90 : absenceVal === 2 ? 97 : 98;
      return {
        status: 'absent',
        reason: code === 97 ? 'غیبت موجه (97)' : code === 98 ? 'غیبت غیرموجه (98)' : 'معاف/غیبت (90)',
        editable: false,
        preservedCode: code,
        currentValue: code
      };
    }

    if (periodKey === 'nimeh2' && (Number(row.groupModelTypeId) === 2 || Number(row.groupModelTypeId) === 3)) {
      const code = Number(row.groupModelTypeId) === 2 ? 91 : 92;
      return {
        status: 'jari',
        reason: code === 91 ? 'جاری (91)' : 'جاری ردی (92)',
        editable: false,
        preservedCode: code,
        currentValue: code
      };
    }

    if (rawVal !== null && rawVal !== undefined && SPECIAL_SCORE_CODES.has(Number(rawVal))) {
      return {
        status: 'special_code',
        reason: `کد ویژه (${rawVal})`,
        editable: false,
        preservedCode: Number(rawVal),
        currentValue: Number(rawVal)
      };
    }

    const num = rawVal === null || rawVal === undefined || rawVal === '' ? null : Number(rawVal);

    if (num === null || !Number.isFinite(num) || num === 0) {
      return {
        status: 'missing',
        reason: 'بدون نمره',
        editable: true,
        currentValue: null
      };
    }

    if (Math.abs(num - 0.01) < 0.0001) {
      return {
        status: 'zero',
        reason: 'نمره صفر',
        editable: true,
        currentValue: 0
      };
    }

    const isStrictInt1To20 = Number.isInteger(num) && num >= 1 && num <= 20;
    if (isStrictInt1To20) {
      return {
        status: 'scored',
        reason: 'ثبت‌شده',
        editable: true,
        currentValue: num
      };
    }

    return {
      status: 'decimal',
      reason: !Number.isInteger(num) ? `اعشاری (${num})` : `خارج از بازه (${num})`,
      editable: true,
      currentValue: num
    };
  }

  /* ===================== API OPERATIONS ===================== */

  async function ensureSpecificSchool(services) {
    if (cache.specificSchool !== null) return cache.specificSchool;
    try {
      const res = await httpPost(services, 'api/CourseScore/GetFinalSchoolPermission', {});
      cache.specificSchool = Boolean(res);
    } catch (_) {
      cache.specificSchool = false;
    }
    return cache.specificSchool;
  }

  async function checkIsPoodemani(services, majorId, courseId) {
    const key = `${majorId}:${courseId}`;
    if (cache.poodemaniByKey.has(key)) return cache.poodemaniByKey.get(key);
    try {
      const res = await httpPost(services, 'api/CourseGroup/CheckPoodemani', { majorId, courseId });
      const val = Boolean(res);
      cache.poodemaniByKey.set(key, val);
      return val;
    } catch (_) {
      return false;
    }
  }

  async function loadTeacherContext({ staticDb = null } = {}) {
    const services = getAngularServices();
    const uc = (services.$rootScope && services.$rootScope.userContext) || {};
    const roleTypeId = Number(uc.roleTypeId || 0);
    const isManager = MANAGER_ROLE_TYPES.has(roleTypeId);
    const isTeacher = TEACHER_ROLE_TYPES.has(roleTypeId) || !isManager;

    const staticPoodPairs = new Set((staticDb?.poodemaniPairs || []).map(String));
    const staticPoodCourseIds = new Set((staticDb?.poodemaniCourseIds || []).map(Number).filter(Boolean));
    const staticPoodOfficialCodes = new Set((staticDb?.poodemaniOfficialCodes || []).map((s) => String(s || '').trim()).filter(Boolean));

    const endpoint = isManager
      ? 'api/CourseGroup/GetCourseGroupByClassRoom'
      : 'api/CourseGroup/GetCourseGroupByTeacherID';

    const specificSchool = await ensureSpecificSchool(services);

    const pageSize = 150;
    const allGroups = [];
    const seenIds = new Set();

    for (let page = 1; page <= 25; page++) {
      const rows = await httpPost(services, endpoint, {
        take: pageSize,
        skip: (page - 1) * pageSize,
        page,
        pageSize
      });
      const list = Array.isArray(rows) ? rows : [];
      if (list.length === 0) break;

      let added = 0;
      for (const r of list) {
        if (!r || seenIds.has(r.id)) continue;
        seenIds.add(r.id);
        allGroups.push(r);
        added++;
      }
      if (list.length < pageSize || added === 0) break;
    }

    const poodemaniMap = new Map();
    const uniquePairs = [];
    const pairSeen = new Set();
    for (const g of allGroups) {
      const k = `${g.majorId}:${g.courseId}`;
      if (!pairSeen.has(k)) {
        pairSeen.add(k);
        uniquePairs.push({ majorId: g.majorId, courseId: g.courseId, key: k });
      }
    }

    for (let i = 0; i < uniquePairs.length; i += 6) {
      const slice = uniquePairs.slice(i, i + 6);
      await Promise.all(
        slice.map(async (p) => {
          const isPood = await checkIsPoodemani(services, p.majorId, p.courseId);
          poodemaniMap.set(p.key, isPood);
        })
      );
    }

    const normalizedGroups = allGroups.map((g) => {
      const pairKey = `${g.majorId}:${g.courseId}`;
      const oCode = String(g.officialCourseId || g.courseCode || '').trim();
      const isPoodemani =
        Boolean(poodemaniMap.get(pairKey)) ||
        staticPoodPairs.has(pairKey) ||
        staticPoodCourseIds.has(Number(g.courseId)) ||
        Boolean(oCode && staticPoodOfficialCodes.has(oCode)) ||
        Number(g.courseFlagTypeId || 0) >= 5;
      const rules = getAllowedPeriodsForCourseGroup(services, g, specificSchool);
      const cleanTitle = normalizeFa(g.title || `${g.courseId}`);
      const teacherName = normalizeFa(`${g.name || ''} ${g.lName || ''}`);

      return {
        id: g.id,
        title: cleanTitle,
        courseId: g.courseId,
        courseTypeId: g.courseTypeId,
        majorId: g.majorId,
        gradeTypeId: g.gradeTypeId,
        gradeTypeTitle: normalizeFa(g.gradeTypeTitle || ''),
        classRoomId: g.classRoomId,
        classRoomTitle: normalizeFa(g.classRoomTitle || ''),
        groupCode: g.groupCode,
        groupTypeId: g.groupTypeId,
        groupTypeTitle: normalizeFa(g.groupTypeTitle || ''),
        scoreTypeId: g.scoreTypeId,
        groupModelTypeId: g.groupModelTypeId,
        examModelTypeId: g.examModelTypeId || null,
        teacherName,
        isPoodemani,
        allowedPeriods: rules.allowedPeriods,
        nimeh2LockedFinal: rules.nimeh2LockedFinal,
        delegatedPeriodId: rules.delegatedPeriodId
      };
    });

    normalizedGroups.sort((a, b) => {
      if (a.gradeTypeId !== b.gradeTypeId) return (a.gradeTypeId || 0) - (b.gradeTypeId || 0);
      const clsCmp = String(a.classRoomTitle).localeCompare(String(b.classRoomTitle), 'fa');
      if (clsCmp !== 0) return clsCmp;
      return a.title.localeCompare(b.title, 'fa');
    });

    const firstTeacher = normalizedGroups.find((g) => g.teacherName)?.teacherName || normalizeFa(uc.fullName || uc.userName || '');

    return {
      roleTypeId,
      roleLabel: isTeacher ? 'دبیر' : 'مدیر/معاون',
      teacherName: firstTeacher,
      schoolName: normalizeFa(uc.organizationTitle || uc.schoolTitle || ''),
      timeYearTypeId: uc.timeYearTypeId || (allGroups[0]?.timeYearTypeId ?? null),
      timeDoreTypeTitle: normalizeFa(allGroups[0]?.timeDoreTypeTitle || ''),
      stageTypeId: uc.stageTypeId || (allGroups[0]?.stageTypeId ?? null),
      courseGroups: normalizedGroups,
      regularCount: normalizedGroups.filter((g) => !g.isPoodemani).length,
      poodemaniCount: normalizedGroups.filter((g) => g.isPoodemani).length
    };
  }

  async function fetchCourseGroupScores(services, courseGroupId, shiftId) {
    const pageSize = 150;
    const allRows = [];
    const seenIds = new Set();

    for (let page = 1; page <= 15; page++) {
      const rows = await httpPost(services, 'api/courseScore/GetCourseScoreByCourseGroupForScore', {
        courseGroup: [Number(courseGroupId)],
        shiftId: String(shiftId),
        take: pageSize,
        skip: (page - 1) * pageSize,
        page,
        pageSize,
        sort: [{ field: 'courseId', dir: 'asc' }]
      });
      const list = Array.isArray(rows) ? rows : [];
      if (list.length === 0) break;

      let added = 0;
      for (const r of list) {
        if (!r || seenIds.has(r.id)) continue;
        seenIds.add(r.id);
        allRows.push(r);
        added++;
      }
      if (list.length < pageSize || added === 0) break;
    }

    return allRows;
  }

  async function fetchApprovalStatus(services, courseGroupId, periodTypeId) {
    const uc = (services.$rootScope && services.$rootScope.userContext) || {};
    const roleTypeId = Number(uc.roleTypeId || 0);
    const isManager = MANAGER_ROLE_TYPES.has(roleTypeId);

    try {
      const res = await httpPost(services, 'api/FinalApprovalGrades/GetMessage', {
        courseGroupId: Number(courseGroupId),
        periodApprovalGradesTypeId: Number(periodTypeId)
      });

      if (!res) {
        return { locked: false, statusTitle: '', restrictedStudentIds: null };
      }

      const statusId = Number(res.statusApprovalGradesTypeId || 0);
      const locked = isManager ? [3, 5].includes(statusId) : [2, 3, 5].includes(statusId);
      const restrictedStudentIds =
        Array.isArray(res.classScoreStudent) && res.classScoreStudent.length > 0
          ? res.classScoreStudent.filter((x) => x && x.isActive).map((x) => Number(x.studentId))
          : null;

      return {
        locked,
        statusApprovalGradesTypeId: statusId,
        statusTitle: normalizeFa(res.statusApprovalGradesType || ''),
        restrictedStudentIds
      };
    } catch (_) {
      return { locked: false, statusTitle: '', restrictedStudentIds: null };
    }
  }

  async function fetchGradingWindow(services, gradeTypeId, periodTypeId) {
    try {
      const res = await httpGet(services, 'api/CloseScore/ShowEnabledFeature', {
        grade: [Number(gradeTypeId)],
        name: Number(periodTypeId)
      });
      if (Array.isArray(res) && res.length > 0 && res[0]) {
        return {
          open: true,
          startDateP: res[0].startDateP || '',
          endDateP: res[0].endDateP || ''
        };
      }
      return { open: false, startDateP: '', endDateP: '' };
    } catch (_) {
      return { open: true, startDateP: '', endDateP: '' };
    }
  }

  async function inspectCourseGroupPeriod({ courseGroup, periodKey, includeWindow = false }) {
    const services = getAngularServices();
    const def = PERIOD_DEFS[periodKey];
    if (!def) throw new Error(`دوره نامعتبر: ${periodKey}`);

    const [rows, approval, windowInfo] = await Promise.all([
      fetchCourseGroupScores(services, courseGroup.id, def.shiftId),
      fetchApprovalStatus(services, courseGroup.id, def.periodTypeId),
      includeWindow ? fetchGradingWindow(services, courseGroup.gradeTypeId, def.periodTypeId) : Promise.resolve(null)
    ]);

    const restrictedSet = approval.restrictedStudentIds ? new Set(approval.restrictedStudentIds) : null;

    const students = rows.map((r) => {
      const cls = classifyStudentRow(r, periodKey);
      const restrictedOut = restrictedSet ? !restrictedSet.has(Number(r.studentId)) : false;
      return {
        id: r.id,
        studentId: r.studentId,
        fullName: normalizeFa(`${r.lName || ''} ${r.name || ''}`),
        studentStateTypeId: r.studentStateTypeId,
        studentStateTitle: normalizeFa(r.studentStateTitle || ''),
        status: restrictedOut ? 'restricted' : cls.status,
        reason: restrictedOut ? 'قفل‌شده (خارج از لیست مجاز اصلاح)' : cls.reason,
        editable: !approval.locked && !restrictedOut && cls.editable,
        currentValue: cls.currentValue,
        preservedCode: cls.preservedCode ?? null
      };
    });

    return {
      courseGroupId: courseGroup.id,
      periodKey,
      periodLabel: def.label,
      approval,
      windowInfo,
      totalRows: rows.length,
      students
    };
  }

  async function saveCourseGroupScores({ courseGroup, periodKey, scoreMapByRowId, dryRun = true }) {
    const services = getAngularServices();
    const def = PERIOD_DEFS[periodKey];
    if (!def) throw new Error(`دوره نامعتبر: ${periodKey}`);

    if (courseGroup.isPoodemani) {
      return { ok: false, skipped: true, reason: 'درس پودمانی (ویژه هنرآموزان) در این بخش مجاز نیست.' };
    }
    if (periodKey === 'nimeh2' && courseGroup.nimeh2LockedFinal) {
      return { ok: false, skipped: true, reason: 'این درس نهایی است و امکان ثبت پایانی دوم ندارد.' };
    }
    if (courseGroup.delegatedPeriodId && courseGroup.delegatedPeriodId !== def.periodTypeId) {
      return { ok: false, skipped: true, reason: 'در این نوبت تفویض اختیار نشده‌اید.' };
    }

    const [rawRows, approval] = await Promise.all([
      fetchCourseGroupScores(services, courseGroup.id, def.shiftId),
      fetchApprovalStatus(services, courseGroup.id, def.periodTypeId)
    ]);

    if (approval.locked) {
      return {
        ok: false,
        skipped: true,
        reason: `قفل تأیید نهایی (${approval.statusTitle || 'تأییدشده'}) — امکان ویرایش وجود ندارد.`
      };
    }

    const restrictedSet = approval.restrictedStudentIds ? new Set(approval.restrictedStudentIds) : null;
    const updates = scoreMapByRowId || {};

    let updatedCount = 0;
    let preservedCount = 0;
    let sumScore = 0;
    let scoredActiveCount = 0;

    const payloadRows = rawRows.map((orig) => {
      const clone = Object.assign({}, orig);
      const cls = classifyStudentRow(orig, periodKey);
      const restrictedOut = restrictedSet ? !restrictedSet.has(Number(orig.studentId)) : false;

      if (cls.status === 'inactive') {
        clone[periodKey] = null;
        preservedCount++;
        return clone;
      }

      if (cls.preservedCode !== undefined && cls.preservedCode !== null) {
        clone[periodKey] = cls.preservedCode;
        preservedCount++;
        return clone;
      }

      const rowKey = String(orig.id);
      if (!restrictedOut && Object.prototype.hasOwnProperty.call(updates, rowKey)) {
        const assigned = Number(updates[rowKey]);
        if (!Number.isInteger(assigned) || assigned < 1 || assigned > 20) {
          throw new Error(`نمره نامعتبر (${updates[rowKey]}) برای دانش‌آموز ${orig.lName || ''} ${orig.name || ''}. فقط اعداد صحیح 1 تا 20 مجازند.`);
        }
        clone[periodKey] = assigned;
        updatedCount++;
        sumScore = Number((sumScore + assigned).toFixed(2));
        scoredActiveCount++;
        return clone;
      }

      const existing = orig[periodKey];
      clone[periodKey] = existing === undefined ? null : existing;
      if (existing !== null && existing !== undefined && Number(existing) > 0 && !SPECIAL_SCORE_CODES.has(Number(existing))) {
        sumScore = Number((sumScore + Number(existing)).toFixed(2));
        scoredActiveCount++;
      }
      preservedCount++;
      return clone;
    });

    if (updatedCount === 0) {
      return {
        ok: true,
        skipped: true,
        dryRun: Boolean(dryRun),
        reason: 'دانش‌آموزی برای ثبت/تغییر در این کلاس و دوره وجود نداشت.',
        updatedCount: 0,
        preservedCount,
        sumScore,
        average: scoredActiveCount > 0 ? Number((sumScore / scoredActiveCount).toFixed(2)) : 0
      };
    }

    let serverMessages = [];
    if (!dryRun) {
      const saveRes = await httpPost(services, 'api/CourseScore/InserCourseScore', {
        courseId: courseGroup.courseId,
        majorId: courseGroup.majorId,
        gradeTypeId: courseGroup.gradeTypeId,
        courseTypeId: courseGroup.courseTypeId,
        examModelType: periodKey,
        courseGroupId: courseGroup.id,
        courseScores: payloadRows,
        name: periodKey,
        periodApprovalGradesTypeId: def.periodTypeId
      });
      if (Array.isArray(saveRes) && saveRes.length > 0) {
        serverMessages = saveRes.map((m) => normalizeFa(String(m)));
      }
    }

    return {
      ok: true,
      skipped: false,
      dryRun: Boolean(dryRun),
      updatedCount,
      preservedCount,
      sumScore,
      average: scoredActiveCount > 0 ? Number((sumScore / scoredActiveCount).toFixed(2)) : 0,
      serverMessages
    };
  }

  /* ===================== MESSAGE BRIDGE (ISOLATED <-> MAIN) ===================== */
  if (typeof window.__SD_SIDA_SCORE_BRIDGE_HANDLER__ === 'function') {
    window.removeEventListener('message', window.__SD_SIDA_SCORE_BRIDGE_HANDLER__);
  }

  window.__SD_SIDA_SCORE_BRIDGE_HANDLER__ = function onScoreBridgeMessage(event) {
    if (event.source !== window || !event.data || event.data.__sdScoreCmd !== true) return;
    const { action, requestId, payload } = event.data;

    const reply = (ok, data, error) => {
      window.postMessage(
        {
          __sdScoreReply: true,
          requestId,
          ok,
          data: ok ? data : null,
          error: ok ? null : error || 'خطای نامشخص',
          version: BRIDGE_VERSION
        },
        '*'
      );
    };

    if (action === 'PING_BRIDGE') {
      try {
        const s = getAngularServices();
        reply(true, { ready: true, hasScoreComput: Boolean(s.scoreComputService) });
      } catch (err) {
        reply(false, null, err?.message || String(err));
      }
      return;
    }

    if (action === 'LOAD_TEACHER_CONTEXT') {
      loadTeacherContext(payload || {})
        .then((res) => reply(true, res))
        .catch((err) => reply(false, null, err?.message || String(err)));
      return;
    }

    if (action === 'INSPECT_COURSE_PERIOD') {
      inspectCourseGroupPeriod(payload || {})
        .then((res) => reply(true, res))
        .catch((err) => reply(false, null, err?.message || String(err)));
      return;
    }

    if (action === 'SAVE_COURSE_SCORES') {
      saveCourseGroupScores(payload || {})
        .then((res) => reply(true, res))
        .catch((err) => reply(false, null, err?.message || String(err)));
      return;
    }

    reply(false, null, `دستور ناشناخته در پل نمره‌دهی: ${action}`);
  };

  window.addEventListener('message', window.__SD_SIDA_SCORE_BRIDGE_HANDLER__);
})();
