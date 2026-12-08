/**
 * ============================================================================
 * SidaDesk — فایل تنظیمات و انتخابگرهای صفحه سیدا (selectors.js)
 * ============================================================================
 * برای انطباق افزونه با صفحه واقعی سیدا (مثلاً: تخصیص درس به معلم / انتخاب واحد)،
 * فقط کافی است بخش‌های زیر را ویرایش کنید و افزونه را در chrome://extensions
 * یک‌بار Reload بزنید.
 *
 * نکته: می‌توانید از دکمه «انتخاب المان از صفحه (Selector Picker)» داخل پنل افزونه
 * برای پیدا کردن دقیق CSS Selector هر فیلد یا دکمه در صفحه سیدا استفاده کنید.
 */

window.SIDA_CONFIG = {
  // نام نمایشی صفحه هدف (جهت نمایش در گزارش)
  pageName: 'تخصیص درس به معلم / انتخاب واحد',

  // تنظیمات زمان‌بندی هوشمند انتظار برای المان‌ها (میلی‌ثانیه)
  timeouts: {
    elementWaitMs: 10000,   // حداکثر زمان انتظار برای ظاهر شدن و آماده شدن یک المان
    optionWaitMs: 8000,     // حداکثر زمان انتظار برای پر شدن گزینه‌های منوهای کشویی داینامیک
    loaderWaitMs: 15000,    // حداکثر زمان انتظار برای بسته شدن لودینگ/اسپینر صفحه
    afterStepDelayMs: 300   // مکث کوتاه بین گام‌های داخل یک ردیف
  },

  /**
   * نگاشت نام ستون‌های فایل اکسل / CSV
   * برای هر فیلد می‌توانید چند نام مترادف فارسی یا انگلیسی قرار دهید.
   * حروف عربی/فارسی (ی/ي و ک/ك) به‌صورت خودکار نرمال‌سازی می‌شوند.
   */
  columns: {
    grade: ['پایه', 'پایه تحصیلی', 'grade'],
    className: ['کلاس', 'نام کلاس', 'شعبه', 'class'],
    courseCode: ['کد درس', 'درس', 'نام درس', 'course', 'courseCode'],
    teacherName: ['نام معلم', 'معلم', 'نام دبیر', 'دبیر', 'teacher']
  },

  /**
   * انتخابگرهای CSS المان‌های صفحه سیدا
   * نکته: مقادیر پیش‌فرض زیر با صفحه شبیه‌ساز محلی (mock-sida.html) سازگارند.
   * هنگام استفاده روی سامانه واقعی سیدا، Selectorهای واقعی هر بخش را اینجا جایگزین کنید.
   */
  selectors: {
    // اسپینر یا لایه لودینگ صفحه (در صورت وجود، افزونه تا محو شدن آن صبر می‌کند)
    loadingSpinner: '#sida-loader, .loading-overlay, .k-loading-image, .spinner-overlay',

    // ۱. منوی کشویی پایه
    gradeSelect: '#sida-grade',

    // ۲. منوی کشویی کلاس (وابسته به پایه)
    classSelect: '#sida-class',

    // ۳. منوی کشویی یا فیلد درس / کد درس
    courseSelect: '#sida-course',

    // ۴. منوی کشویی یا فیلد انتخاب معلم
    teacherSelect: '#sida-teacher',

    // ۵. دکمه ثبت نهایی فرم
    submitButton: '#sida-submit-btn',

    // ۶. پنجره (مودال) پیام تأیید و دکمه بستن / تأیید آن
    confirmModal: '#sida-confirm-modal, .modal.show, .swal2-popup',
    confirmModalOkButton: '#sida-confirm-ok, .modal.show .btn-primary, .swal2-confirm',

    // ۷. پیام خطای سرور یا اعتبارسنجی صفحه (برای تشخیص خطا پس از کلیک ثبت)
    errorBanner: '#sida-error-alert, .alert-danger, .toast-error, .swal2-icon-error',

    // ۸. انتخابگر عمومی گزینه‌ها برای منوهای کشویی غیر استاندارد (Kendo / Angular / Select2 / PrimeNG)
    customDropdownOptions:
      '.k-animation-container .k-item, .k-list-item, .select2-results__option, .p-dropdown-item, .mat-option, .ng-option, [role="option"]'
  },

  /**
   * مراحل اجرای هر ردیف به ترتیب
   * انواع action پشتیبانی‌شده:
   * - 'select'          : انتخاب گزینه از <select> استاندارد یا Dropdown سفارشی (همراه با انتظار هوشمند)
   * - 'input'           : تایپ مقدار در <input> یا <textarea> همراه با دیسپچ رویدادهای input/change/blur
   * - 'click'           : کلیک روی دکمه یا المان
   * - 'waitForAndClick' : انتظار برای ظاهر شدن المان (مثل پیام تأیید) و کلیک روی آن
   * - 'checkPageError'  : بررسی نمایش پیام خطای صفحه پس از ثبت
   */
  steps: [
    {
      id: 'select-grade',
      label: 'انتخاب پایه',
      action: 'select',
      selectorKey: 'gradeSelect',
      columnKey: 'grade',
      waitForOptions: true
    },
    {
      id: 'select-class',
      label: 'انتخاب کلاس',
      action: 'select',
      selectorKey: 'classSelect',
      columnKey: 'className',
      waitForOptions: true
    },
    {
      id: 'select-course',
      label: 'انتخاب درس',
      action: 'select',
      selectorKey: 'courseSelect',
      columnKey: 'courseCode',
      waitForOptions: true
    },
    {
      id: 'select-teacher',
      label: 'انتخاب معلم',
      action: 'select',
      selectorKey: 'teacherSelect',
      columnKey: 'teacherName',
      waitForOptions: true
    },
    {
      id: 'click-submit',
      label: 'کلیک روی دکمه ثبت',
      action: 'click',
      selectorKey: 'submitButton'
    },
    {
      id: 'check-error',
      label: 'بررسی خطای سامانه',
      action: 'checkPageError',
      selectorKey: 'errorBanner',
      checkWindowMs: 500
    },
    {
      id: 'close-confirm',
      label: 'بستن پیام تأیید',
      action: 'waitForAndClick',
      selectorKey: 'confirmModalOkButton',
      optional: true,
      timeoutMs: 3500
    }
  ]
};
