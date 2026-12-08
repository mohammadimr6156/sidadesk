/**
 * SidaDesk — MAIN World Sida API Bridge (v1.3)
 *
 * Uses Sida's authenticated AngularJS 1.x `dataService` & `$http` to power:
 * 1. Unified school data loading (Grades, Classes, Students, CourseGroups, Teachers).
 * 2. Bulk Class Approved Courses Setup (AddCourseGroup / DeleteCourseGroup + enrollment safety check).
 * 3. Teacher-Centric Course Assignment & Unassign (ValidationForChengeTeacher + UpdateCourseGroupForPersonel).
 * 4. Smart Additive-Only Unit Selection (Compute — strictly adds missing courses, NEVER deletes or alters grades).
 * 5. Single-Course Student Management & Safe Force-Delete (GetCourseScoreByCourseGroup + DeleteStudentUnitSelection + HasFinal).
 * 6. Smart Grade Audit (dynamic scoreClassController field discovery + automatic normal / no-continuous / poodemani separation).
 */
(function () {
  'use strict';

  const BRIDGE_VERSION = '1.3';
  if (window.__SD_SIDA_UNIT_BRIDGE_VERSION__ === BRIDGE_VERSION) return;
  window.__SD_SIDA_UNIT_BRIDGE_VERSION__ = BRIDGE_VERSION;

  const cache = {
    groupTypes: [],
    groupModelTypes: [],
    scoreSchema: null
  };

  // Fallback Persian keywords for courses that typically have NO continuous (مستمر) grades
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

    if (!dataService && !$http) {
      throw new Error('سرویس dataService / $http سیدا در دسترس نیست.');
    }

    return { ng, dataService, $http, $rootScope, $state };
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
      const arr = raw.data || raw.Data || raw.items || raw.Items || raw.result || raw.Result;
      if (Array.isArray(arr)) {
        const total = raw.total || raw.Total || raw.count || raw.Count || arr.length;
        return { items: arr, total };
      }
    }
    return { items: [], total: 0 };
  }

  async function postKendoGrid(services, url, extraPayload = {}, { pageSize = 500, maxTotal = 3000 } = {}) {
    const allItems = [];
    let skip = 0;
    let page = 1;
    let total = Infinity;

    while (allItems.length < total && allItems.length < maxTotal) {
      const req = { take: pageSize, skip, page, pageSize, ...extraPayload };
      let raw;
      if (services.$http) {
        raw = await new Promise((resolve, reject) => {
          Promise.resolve(services.$http.post(url, req))
            .then((r) => resolve(r && r.data !== undefined ? r.data : r))
            .catch((e) => reject(new Error(extractErrorText(e))));
        });
      } else {
        raw = await postData(services, url, req);
      }

      const parsed = unwrapKendoList(services, raw);
      if (!parsed.items.length) break;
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

  /* ===================== 1. UNIFIED SCHOOL DATA ===================== */

  async function handleLoadAllSchoolData() {
    const services = getAngularServices();
    const [
      gradeTypesRaw,
      groupTypesRaw,
      groupModelTypesRaw,
      personelTypesRaw,
      classRooms,
      students,
      allCourseGroups,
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
      postKendoGrid(services, 'api/SchoolPersonel/GetAllSchoolPersonel', { status: true }, { pageSize: 300, maxTotal: 1000 }).catch(() => []),
      postKendoGrid(services, 'api/SchoolPersonel/GetAllSchoolPersonel', { status: false }, { pageSize: 300, maxTotal: 1000 }).catch(() => [])
    ]);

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
      stageTypeTitle: uc.stageTypeTitle || ''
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

  /* ===================== 4. SMART GRADE SCHEMA & SCORE AUDIT (v1.2) ===================== */

  const SCORE_FIELD_CANDIDATES = {
    mostamar1: ['continuousScore1', 'firstContinuousScore', 'mostamar1', 'continuousFirst', 'scoreContinuous1', 'continuous1', 'firstContinuous', 'scoreC1', 'score1'],
    term1: ['finalScore1', 'firstFinalScore', 'payani1', 'term1Score', 'finalFirst', 'scoreFinal1', 'final1', 'firstTerm', 'scoreT1', 'score2'],
    mostamar2: ['continuousScore2', 'secondContinuousScore', 'mostamar2', 'continuousSecond', 'scoreContinuous2', 'continuous2', 'secondContinuous', 'scoreC2', 'score3'],
    term2: ['finalScore2', 'secondFinalScore', 'payani2', 'term2Score', 'finalSecond', 'scoreFinal2', 'final2', 'secondTerm', 'scoreT2', 'score4'],
    poodeman1: ['poodeman1', 'poodemani1', 'module1', 'scorePoodeman1', 'podeman1', 'p1'],
    poodeman2: ['poodeman2', 'poodemani2', 'module2', 'scorePoodeman2', 'podeman2', 'p2'],
    poodeman3: ['poodeman3', 'poodemani3', 'module3', 'scorePoodeman3', 'podeman3', 'p3'],
    poodeman4: ['poodeman4', 'poodemani4', 'module4', 'scorePoodeman4', 'podeman4', 'p4'],
    poodeman5: ['poodeman5', 'poodemani5', 'module5', 'scorePoodeman5', 'podeman5', 'p5']
  };

  function isValidScoreNumber(val) {
    if (val === null || val === undefined || val === '') return false;
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 && n <= 20;
  }

  function detectRowHasAnyScore(row) {
    if (!row || typeof row !== 'object') return false;
    const allKnown = Object.values(SCORE_FIELD_CANDIDATES).flat();
    for (const k of allKnown) {
      if (row[k] !== undefined && row[k] !== null && row[k] !== '') {
        const n = Number(row[k]);
        if (Number.isFinite(n) && n >= 0) return true;
      }
    }
    // Generic check for any *score* / *mark* / *poodeman* numeric field
    for (const [k, v] of Object.entries(row)) {
      if (v === null || v === undefined || v === '') continue;
      if (/(score|mark|mostamar|payani|poodeman|podeman|term)/i.test(k) && !/(id|type|title|status|code|date|count)/i.test(k)) {
        const n = Number(v);
        if (Number.isFinite(n) && n >= 0) return true;
      }
    }
    return false;
  }

  function resolveUrlFromTemplate(tplPath) {
    if (!tplPath) return null;
    let clean = String(tplPath).split('?')[0].trim();
    if (/^(sida|app)\//i.test(clean)) clean = '/' + clean;
    try {
      return new URL(clean, window.location.origin).href;
    } catch (_) {
      return null;
    }
  }

  async function discoverLiveScoreSchema(services) {
    if (cache.scoreSchema) return cache.scoreSchema;

    const schema = {
      scoreUrl: 'api/CourseScore/GetCourseScoreByCourseGroup',
      poodemaniScoreUrl: null,
      fields: {
        mostamar1: null,
        term1: null,
        mostamar2: null,
        term2: null,
        poodeman1: null,
        poodeman2: null,
        poodeman3: null,
        poodeman4: null,
        poodeman5: null
      }
    };

    try {
      const states = services.$state && typeof services.$state.get === 'function' ? services.$state.get() : [];
      const targets = states.filter((st) => st && /^(scoreClass|poodemaniScoreClass)$/i.test(st.name || ''));

      for (const st of targets) {
        if (!st.templateUrl || !st.controller) continue;
        const cleanTpl = String(st.templateUrl).split('?')[0];
        const dir = cleanTpl.slice(0, cleanTpl.lastIndexOf('/') + 1);
        const ctrlUrl = resolveUrlFromTemplate(dir + st.controller + '.js');
        if (!ctrlUrl) continue;

        try {
          const res = await fetch(ctrlUrl, { cache: 'force-cache', credentials: 'same-origin' });
          if (!res.ok) continue;
          const js = await res.text();

          // Extract Kendo Grid column field <-> Persian title pairs
          const colRe = /\{\s*[^{}]*?\bfield\s*:\s*['"]([a-zA-Z0-9_]+)['"][^{}]*?\btitle\s*:\s*['"]([^'"]+)['"][^{}]*?\}/g;
          const colReRev = /\{\s*[^{}]*?\btitle\s*:\s*['"]([^'"]+)['"][^{}]*?\bfield\s*:\s*['"]([a-zA-Z0-9_]+)['"][^{}]*?\}/g;

          const pairs = [];
          let m;
          while ((m = colRe.exec(js)) !== null) pairs.push({ field: m[1], title: normalizeFa(m[2]) });
          while ((m = colReRev.exec(js)) !== null) pairs.push({ field: m[2], title: normalizeFa(m[1]) });

          for (const { field, title } of pairs) {
            if (/مستمر\s*(اول|1|۱)/.test(title) && !schema.fields.mostamar1) schema.fields.mostamar1 = field;
            else if (/(پایانی|ترم|نوبت)\s*(اول|1|۱)/.test(title) && !schema.fields.term1) schema.fields.term1 = field;
            else if (/مستمر\s*(دوم|2|۲)/.test(title) && !schema.fields.mostamar2) schema.fields.mostamar2 = field;
            else if (/(پایانی|ترم|نوبت)\s*(دوم|2|۲)/.test(title) && !schema.fields.term2) schema.fields.term2 = field;
            else if (/پودمان\s*(اول|1|۱)/.test(title) && !schema.fields.poodeman1) schema.fields.poodeman1 = field;
            else if (/پودمان\s*(دوم|2|۲)/.test(title) && !schema.fields.poodeman2) schema.fields.poodeman2 = field;
            else if (/پودمان\s*(سوم|3|۳)/.test(title) && !schema.fields.poodeman3) schema.fields.poodeman3 = field;
            else if (/پودمان\s*(چهارم|4|۴)/.test(title) && !schema.fields.poodeman4) schema.fields.poodeman4 = field;
            else if (/پودمان\s*(پنجم|5|۵)/.test(title) && !schema.fields.poodeman5) schema.fields.poodeman5 = field;
          }

          if (/poodemaniScoreClass/i.test(st.name)) {
            const urlM = js.match(/url\s*:\s*['"]([^'"]*CourseScore[^'"]*|[^'"]*Poodeman[^'"]*)['"]/i);
            if (urlM) schema.poodemaniScoreUrl = urlM[1];
          }
        } catch (_) {}
      }
    } catch (_) {}

    cache.scoreSchema = schema;
    return schema;
  }

  function resolveFieldValue(row, slotKey, discoveredSchema) {
    const discoveredName = discoveredSchema?.fields?.[slotKey];
    if (discoveredName && Object.prototype.hasOwnProperty.call(row, discoveredName)) {
      return { foundKey: discoveredName, value: row[discoveredName] };
    }
    for (const candidate of SCORE_FIELD_CANDIDATES[slotKey] || []) {
      if (Object.prototype.hasOwnProperty.call(row, candidate)) {
        return { foundKey: candidate, value: row[candidate] };
      }
    }
    return { foundKey: discoveredName || null, value: undefined };
  }

  function classifyCourseGroupKind(courseGroup, sampleRow, customNoContinuousKeywords) {
    // 1. Check Sida's native Poodemani / Shayestegi flags (courseFlagTypeId >= 5 or explicit poodemani fields)
    const flagId = Number(courseGroup?.courseFlagTypeId ?? sampleRow?.courseFlagTypeId ?? 0);
    if (
      flagId >= 5 ||
      courseGroup?.isPoodemani === true ||
      sampleRow?.isPoodemani === true ||
      (sampleRow && SCORE_FIELD_CANDIDATES.poodeman1.some((k) => Object.prototype.hasOwnProperty.call(sampleRow, k)))
    ) {
      return 'poodemani';
    }

    // 2. Check Sida's native no-continuous flags (if present) or Persian course title keywords (تربیت بدنی / انضباط)
    if (courseGroup?.hasContinuous === false || sampleRow?.hasContinuous === false || sampleRow?.isContinuousDisabled === true) {
      return 'noContinuous';
    }

    const titleNorm = normalizeFa(courseGroup?.title || courseGroup?.courseTitle || '');
    const kws = Array.isArray(customNoContinuousKeywords) && customNoContinuousKeywords.length
      ? customNoContinuousKeywords
      : DEFAULT_NO_CONTINUOUS_KEYWORDS;

    if (kws.some((kw) => kw && titleNorm.includes(normalizeFa(kw)))) {
      return 'noContinuous';
    }

    return 'normal';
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

  async function handleGetCourseGroupScores({ courseGroup, customNoContinuousKeywords }) {
    const services = getAngularServices();
    const schema = await discoverLiveScoreSchema(services);

    const rows = await postKendoGrid(
      services,
      schema.scoreUrl || 'api/CourseScore/GetCourseScoreByCourseGroup',
      { courseGroup: [Number(courseGroup.id)] },
      { pageSize: 500, maxTotal: 1000 }
    );

    const sampleRow = rows[0] || null;
    const courseKind = classifyCourseGroupKind(courseGroup, sampleRow, customNoContinuousKeywords);

    const normalizedRows = rows.map((row) => {
      const m1 = resolveFieldValue(row, 'mostamar1', schema);
      const t1 = resolveFieldValue(row, 'term1', schema);
      const m2 = resolveFieldValue(row, 'mostamar2', schema);
      const t2 = resolveFieldValue(row, 'term2', schema);
      const p1 = resolveFieldValue(row, 'poodeman1', schema);
      const p2 = resolveFieldValue(row, 'poodeman2', schema);
      const p3 = resolveFieldValue(row, 'poodeman3', schema);
      const p4 = resolveFieldValue(row, 'poodeman4', schema);
      const p5 = resolveFieldValue(row, 'poodeman5', schema);

      return {
        studentId: row.studentId ?? row.id,
        studentName: `${row.studentFirstName || row.firstName || row.name || ''} ${row.studentLastName || row.lastName || row.lName || ''}`.trim(),
        scores: {
          mostamar1: m1.value,
          term1: t1.value,
          mostamar2: m2.value,
          term2: t2.value,
          poodeman1: p1.value,
          poodeman2: p2.value,
          poodeman3: p3.value,
          poodeman4: p4.value,
          poodeman5: p5.value
        },
        detectedKeys: {
          mostamar1: m1.foundKey,
          term1: t1.foundKey,
          mostamar2: m2.foundKey,
          term2: t2.foundKey
        }
      };
    });

    return {
      ok: true,
      courseKind,
      studentCount: rows.length,
      rows: normalizedRows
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
      if (action === 'LOAD_ALL_SCHOOL_DATA') result = await handleLoadAllSchoolData();
      else if (action === 'LOAD_CLASS_APPROVED_COURSES') result = await handleLoadClassApprovedCourses(payload || {});
      else if (action === 'ADD_COURSE_GROUP') result = await handleAddCourseGroup(payload || {});
      else if (action === 'DELETE_COURSE_GROUP') result = await handleDeleteCourseGroup(payload || {});
      else if (action === 'VALIDATE_AND_ASSIGN_TEACHER') result = await handleValidateAndAssignTeacher(payload || {});
      else if (action === 'GET_COURSE_GROUP_STUDENTS') result = await handleGetCourseGroupStudents(payload || {});
      else if (action === 'GET_COURSE_GROUP_SCORES') result = await handleGetCourseGroupScores(payload || {});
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
