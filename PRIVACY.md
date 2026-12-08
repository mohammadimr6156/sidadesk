# Privacy Policy — سیاست حریم خصوصی سیدا دسک (SidaDesk)

**Last Updated:** 2026-12-08  
**Developer:** Mohammadrasoul Mohammadi (`mohammadimr6156@gmail.com`)  
**Repository:** https://github.com/mohammadimr6156/sidadesk

---

## سیاست حریم خصوصی (فارسی)
افزونه **سیدا دسک (SidaDesk)** با هدف حفظ کامل امنیت و حریم خصوصی مدارس و کاربران طراحی شده است:
1. **اجرای ۱۰۰٪ محلی (Local-Only):** تمام عملیات خواندن فایل‌های اکسل/CSV، تحلیل صفحات و ارسال درخواست‌ها صرفاً روی مرورگر سیستم شما و در ارتباط مستقیم با سامانه رسمی سیدا (`*.medu.ir`) انجام می‌شود.
2. **عدم ارسال داده به سرور خارجی:** این افزونه هیچ سرور واسط، سرویس آنالیتیکس، ردیاب یا انتقال داده به شخص ثالث ندارد.
3. **ذخیره‌سازی محدود محلی:** تنها تنظیمات ظاهری (مانند زمان تأخیر بین عملیات) و نقشه موقت اسکن در حافظه محلی مرورگر شما (`chrome.storage.local`) ذخیره می‌شود و هر لحظه قابل پاک‌سازی است.
4. **حذف خودکار اطلاعات احراز هویت در خروجی اسکن:** در زمان خروجی گرفتن از نقشه اسکنر، کلیدهای حساس مانند `token` و رمزهای نشست به‌صورت خودکار حذف (`[REDACTED]`) می‌شوند.
5. **محدودیت دامنه دسترسی:** نسخه انتشار رسمی فقط روی دامنه‌های وزارت آموزش و پرورش (`*://*.medu.ir/*`) فعال است و هیچ دسترسی به سایر وب‌سایت‌ها ندارد.

---

## Privacy Policy (English)
**SidaDesk** is a 100% local, open-source Chrome Extension developed by **Mohammadrasoul Mohammadi** to help school administrators automate repetitive administrative workflows on the official Iranian Ministry of Education Sida portal (`*.medu.ir`).

1. **Zero External Data Collection:** SidaDesk does not collect, transmit, sell, or share any personal, student, teacher, school, or authentication data to any external server or third-party service.
2. **100% Local Processing:** All CSV/Excel parsing, UI controls, and portal requests run strictly locally inside the user's browser, communicating solely with the user's authenticated session on `*.medu.ir`.
3. **Minimal Local Storage:** Only non-sensitive user preferences (such as operation delay settings) and optional local blueprint snapshots are stored locally via `chrome.storage.local`, and sensitive tokens are automatically redacted in exported scanner files.
4. **Restricted Permissions:** Permissions (`sidePanel`, `activeTab`, `scripting`, `storage`, and `*://*.medu.ir/*`) are used exclusively to render the Side Panel/Dashboard and interact with the active Sida tab when triggered by the user.
5. **Contact:** For any privacy questions, contact `mohammadimr6156@gmail.com`.
