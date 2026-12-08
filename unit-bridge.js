/**
 * SidaDesk — MAIN World Unit Selection Bridge (v1.6)
 *
 * Uses Sida's own AngularJS 1.x `dataService` & `$http` (authenticated session) to perform:
 * 1. Read-only loading of Grades, Classes, Students, CourseGroups, and Student Courses.
 * 2. Bulk Unit Selection Add (`api/StudentUnitSelection/Compute`) matching official controller payload.
 * 3. Bulk Unit Selection Delete (`api/StudentUnitSelection/DeleteStudentUnitSelection`) with automatic
 *    `api/StudentUnitSelection/HasFinal` final-exam protection.
 * 4. Official Auto Unit Selection (`api/StudentUnitSelection/StudentUnitSelectionAuto`).
 * 5. Bulk Poodemani & Yadgiri Unit Selection (`api/PoodemaniUnitSelection/SaveSelectedPoodemaniSelection`).
 *
 * Full Dry-Run simulation supported for every write action!
 */
(function () {
  'use strict';

  const BRIDGE_VERSION = '1.0';
  if (window.__SD_SIDA_UNIT_BRIDGE_VERSION__ === BRIDGE_VERSION) return;
  window.__SD_SIDA_UNIT_BRIDGE_VERSION__ = BRIDGE_VERSION;

  const cache = {
    groupTypes: [],
    groupModelTypes: []
  };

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

    if (!dataService && !$http) {
      throw new Error('سرویس dataService / $http سیدا در دسترس نیست.');
    }

    return { ng, dataService, $http, $rootScope };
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
      const req = {
        take: pageSize,
        skip,
        page,
        pageSize,
        ...extraPayload
      };

      let raw;
      if (services.$http) {
        const res = await new Promise((resolve, reject) => {
          Promise.resolve(services.$http.post(url, req))
            .then((r) => resolve(r && r.data !== undefined ? r.data : r))
            .catch((e) => reject(new Error(extractErrorText(e))));
        });
        raw = res;
      } else {
        raw = await postData(services, url, req);
      }

      const parsed = unwrapKendoList(services, raw);
      if (!parsed.items.length) break;
      allItems.push(...parsed.items);
      total = parsed.total || allItems.length;
      if (parsed.items.length < pageSize) break;
      skip += pageSize;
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

  /* ===================== COMMAND HANDLERS ===================== */

  async function handleLoadBaseData() {
    const services = getAngularServices();
    const [gradeTypesRaw, groupTypesRaw, groupModelTypesRaw, classRooms, students] = await Promise.all([
      getData(services, 'api/BaseGeneral/GetGradeType').catch(() => []),
      getData(services, 'api/General/GetGroupType').catch(() => []),
      getData(services, 'api/General/GetGroupModelType').catch(() => []),
      postKendoGrid(services, 'api/ClassRoom/GetClassRoom', {}, { pageSize: 500, maxTotal: 1000 }).catch(() => []),
      postKendoGrid(services, 'api/RegisterStudent/GetMainRegisterStudent', {}, { pageSize: 500, maxTotal: 3000 })
    ]);

    const gradeTypes = unwrapKendoList(services, gradeTypesRaw).items;
    cache.groupTypes = unwrapKendoList(services, groupTypesRaw).items;
    cache.groupModelTypes = unwrapKendoList(services, groupModelTypesRaw).items;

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
      classRooms: cleanPlainObject(classRooms),
      students: cleanPlainObject(students)
    };
  }

  async function handleLoadClassCourseGroups({ classRoomId, gradeTypeId }) {
    const services = getAngularServices();
    let groups = [];

    try {
      groups = await postKendoGrid(
        services,
        'api/CourseGroup/GetCourseGroupByClassRoom',
        {
          gradeTypeId: gradeTypeId || undefined,
          hasCourseFlagTypeId: false,
          classRoom: classRoomId ? [classRoomId] : undefined
        },
        { pageSize: 200, maxTotal: 500 }
      );
    } catch (_) {}

    // Fallback to GetCourseGroupByClassRoomID if needed
    if (!groups || groups.length === 0) {
      const all = await postKendoGrid(
        services,
        'api/CourseGroup/GetCourseGroupByClassRoomID',
        classRoomId ? { key: classRoomId } : {},
        { pageSize: 500, maxTotal: 1000 }
      ).catch(() => []);
      groups = classRoomId
        ? all.filter((g) => String(g.classRoomId || g.classId || '') === String(classRoomId))
        : all;
      if (groups.length === 0 && all.length > 0 && !classRoomId) groups = all;
    }

    return {
      ok: true,
      courseGroups: cleanPlainObject(groups)
    };
  }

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
        groupCode: cg.groupCode || (classRoom && classRoom.code) || student.classRoomCode || student.groupCode,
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
        message: 'همه درس‌های انتخاب‌شده قبلاً برای این دانش‌آموز ثبت شده‌اند.'
      };
    }

    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        addedCount: addedTitles.length,
        addedTitles,
        message: `[آزمایشی] ${addedTitles.length} درس آماده افزودن است: ${addedTitles.join('، ')}`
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
      message: `${addedTitles.length} درس با موفقیت اضافه شد (${addedTitles.join('، ')})`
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
        message: 'هیچ درس منطبقی برای حذف در انتخاب واحد این دانش‌آموز وجود نداشت.'
      };
    }

    // Check HasFinal for each candidate course just like official Sida controller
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
        message: `درس‌های هدف نهایی هستند و حذف نشدند: ${finalSkipped.join('، ')}`
      };
    }

    const deletedTitles = deletable.map((d) => d.courseTitle || String(d.courseId));

    if (dryRun) {
      const finalNote = finalSkipped.length ? ` | رد شده (نهایی): ${finalSkipped.join('، ')}` : '';
      return {
        ok: true,
        dryRun: true,
        deletedCount: deletable.length,
        deletedTitles,
        finalSkipped,
        message: `[آزمایشی] ${deletable.length} درس آماده حذف است (${deletedTitles.join('، ')})${finalNote}`
      };
    }

    const res = await postData(services, 'api/StudentUnitSelection/DeleteStudentUnitSelection', {
      majorId: student.majorId,
      studentId: student.studentId,
      studentUnitSelectionNew: deletable
    });

    const warnings = Array.isArray(res) ? res : [];
    const warnNote = warnings.length ? ` | هشدار سیدا: ${warnings.join(' ، ')}` : '';
    const finalNote = finalSkipped.length ? ` | نهایی (حذف‌نشده): ${finalSkipped.join('، ')}` : '';

    return {
      ok: true,
      deletedCount: deletable.length,
      deletedTitles,
      finalSkipped,
      warnings,
      message: `${deletable.length} درس حذف شد (${deletedTitles.join('، ')})${finalNote}${warnNote}`
    };
  }

  async function handleRunAutoUnitSelection({ dryRun }) {
    const services = getAngularServices();
    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        message: '[آزمایشی] درخواست انتخاب واحد اتوماتیک کل مدرسه (/api/StudentUnitSelection/StudentUnitSelectionAuto) آماده اجرا است.'
      };
    }
    await postData(services, '/api/StudentUnitSelection/StudentUnitSelectionAuto', {});
    return {
      ok: true,
      message: 'عملیات انتخاب واحد اتوماتیک کل مدرسه با موفقیت در سیدا اجرا شد.'
    };
  }

  async function handleLoadPoodemaniGroups({ mode, isOptionalCourse }) {
    const services = getAngularServices();
    const url =
      mode === 'yadgiri'
        ? 'api/CourseGroup/GetShayestegiCourseGroupByClassRoom'
        : 'api/CourseGroup/GetPoodemaniCourseGroupByClassRoom';

    const groups = await postKendoGrid(
      services,
      url,
      { isOptionalCourse: Boolean(isOptionalCourse) },
      { pageSize: 300, maxTotal: 800 }
    );
    return {
      ok: true,
      courseGroups: cleanPlainObject(groups)
    };
  }

  async function handleLoadPoodemaniDetails({ courseGroupId, courseId, majorId }) {
    const services = getAngularServices();
    const [students, poodemans, courseUnit] = await Promise.all([
      postData(services, 'api/PoodemaniUnitSelection/GetPoodemaniStudents', { courseGroupId, courseId, majorId }),
      postData(services, 'api/PoodemaniUnitSelection/GetPoodemans', { courseId, majorId }),
      postData(services, 'api/PoodemaniUnitSelection/GetPoodemaniCourseUnit', { courseGroupId, courseId, majorId }).catch(() => null)
    ]);

    return {
      ok: true,
      students: cleanPlainObject(Array.isArray(students) ? students : unwrapKendoList(services, students).items),
      poodemans: cleanPlainObject(Array.isArray(poodemans) ? poodemans : unwrapKendoList(services, poodemans).items),
      courseUnit: cleanPlainObject(courseUnit)
    };
  }

  async function handleSavePoodemaniSelection({ courseGroupId, courseId, majorId, studentIds, selections, dryRun }) {
    const services = getAngularServices();
    if (!Array.isArray(studentIds) || studentIds.length === 0) {
      throw new Error('حداقل یک دانش‌آموز را انتخاب کنید.');
    }
    if (!Array.isArray(selections) || selections.length === 0) {
      throw new Error('حداقل یک پودمان را انتخاب کنید.');
    }

    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        message: `[آزمایشی] انتخاب واحد پودمانی (${selections.length} پودمان) برای ${studentIds.length} دانش‌آموز آماده ثبت است.`
      };
    }

    const res = await postData(services, 'api/PoodemaniUnitSelection/SaveSelectedPoodemaniSelection', {
      courseGroupId,
      courseId,
      majorId,
      studentIds,
      selections
    });

    if (res === false) {
      throw new Error('ثبت انتخاب واحد پودمانی توسط سرور سیدا رد شد.');
    }

    return {
      ok: true,
      message: `انتخاب واحد پودمانی (${selections.length} پودمان) برای ${studentIds.length} دانش‌آموز با موفقیت ثبت شد.`
    };
  }

  /* ===================== v1.7 MANAGEMENT DASHBOARD HANDLERS ===================== */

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

    // Deduplicate teachers across status=true (رسمی/ابلاغی) and status=false (سایر)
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

  async function handleGetCourseGroupStudents({ courseGroupId }) {
    const services = getAngularServices();
    const enrolled = await postKendoGrid(
      services,
      'api/CourseScore/GetCourseScoreByCourseGroup',
      { courseGroup: [Number(courseGroupId)] },
      { pageSize: 500, maxTotal: 1000 }
    );
    return {
      ok: true,
      enrolled: cleanPlainObject(enrolled)
    };
  }

  async function handleDeleteCourseGroup({ courseGroupId, dryRun }) {
    const services = getAngularServices();
    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        message: `[آزمایشی] درس‌گروه (کد ${courseGroupId}) پس از تخلیه دانش‌آموزان آماده حذف است.`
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

    // Official Sida validation: prevents teacher change if grades are already entered
    const canChange = await postData(services, '/api/CourseGroup/ValidationForChengeTeacher', entity);
    if (canChange === false) {
      throw new Error(
        'بعد از ورود نمره امکان تغییر معلم برای این درس‌گروه وجود ندارد و باید از «تفویض اختیار معلمان» استفاده کنید.'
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

    if (!teacher) {
      throw new Error('دبیری برای تخصیص انتخاب نشده است.');
    }

    const tName = `${teacher.personelFirstName || teacher.name || ''} ${teacher.personelLastName || teacher.lName || ''}`.trim();

    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        message: `[آزمایشی] «${cgTitle}» به دبیر «${tName}» تخصیص داده می‌شود.`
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

    // Client-side guard filter in case endpoint ignored Kendo filter
    if (classRoom && classRoom.gradeTypeId && classRoom.majorId && courses.length > 0) {
      const strict = courses.filter(
        (c) =>
          (c.gradeTypeId == null || Number(c.gradeTypeId) === Number(classRoom.gradeTypeId)) &&
          (c.majorId == null || Number(c.majorId) === Number(classRoom.majorId))
      );
      if (strict.length > 0) courses = strict;
    }

    return {
      ok: true,
      courses: cleanPlainObject(courses),
      existingGroups: cleanPlainObject(existingGroups)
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
        message: `[آزمایشی] درس‌گروه «${courseTitle}» برای کلاس «${classRoom.title || code}» (شماره گروه ${code}) ایجاد می‌شود.`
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
      message: `درس‌گروه «${courseTitle}» با موفقیت برای کلاس ایجاد شد.`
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
      if (action === 'LOAD_BASE_DATA') result = await handleLoadBaseData();
      else if (action === 'LOAD_CLASS_COURSE_GROUPS') result = await handleLoadClassCourseGroups(payload || {});
      else if (action === 'GET_STUDENT_COURSES') {
        const services = getAngularServices();
        const courses = await getStudentCurrentCourses(services, payload.studentId);
        result = { ok: true, courses: cleanPlainObject(courses) };
      } else if (action === 'ADD_COURSES_FOR_STUDENT') result = await handleAddCoursesForStudent(payload || {});
      else if (action === 'DELETE_COURSES_FOR_STUDENT') result = await handleDeleteCoursesForStudent(payload || {});
      else if (action === 'RUN_AUTO_UNIT_SELECTION') result = await handleRunAutoUnitSelection(payload || {});
      else if (action === 'LOAD_POODEMANI_GROUPS') result = await handleLoadPoodemaniGroups(payload || {});
      else if (action === 'LOAD_POODEMANI_DETAILS') result = await handleLoadPoodemaniDetails(payload || {});
      else if (action === 'SAVE_POODEMANI_SELECTION') result = await handleSavePoodemaniSelection(payload || {});
      else if (action === 'LOAD_ALL_SCHOOL_DATA') result = await handleLoadAllSchoolData();
      else if (action === 'GET_COURSE_GROUP_STUDENTS') result = await handleGetCourseGroupStudents(payload || {});
      else if (action === 'DELETE_COURSE_GROUP') result = await handleDeleteCourseGroup(payload || {});
      else if (action === 'VALIDATE_AND_ASSIGN_TEACHER') result = await handleValidateAndAssignTeacher(payload || {});
      else if (action === 'LOAD_CLASS_APPROVED_COURSES') result = await handleLoadClassApprovedCourses(payload || {});
      else if (action === 'ADD_COURSE_GROUP') result = await handleAddCourseGroup(payload || {});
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
