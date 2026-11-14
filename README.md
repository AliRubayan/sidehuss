# روتين

تطبيق ويب (PWA) يثبّت على الآيفون من سفاري. البيانات على جوال كل مستخدم. السيرفر (Cloudflare) فيه بس: مفتاح DeepSeek، الملاحظات، نتائج التحديات، ومهام الإيميل.

## التشغيل لأول مرة
1. أضف الأسرار في GitHub ← Settings ← Secrets and variables ← Actions:
   `CLOUDFLARE_API_TOKEN` · `CLOUDFLARE_ACCOUNT_ID` · `DEEPSEEK_API_KEY` · `ADMIN_KEY` · (اختياري) `MAIL_DOMAIN`
2. أي push على `main` ينشر تلقائياً. الرابط: `https://routine.pages.dev` (أو اسم قريب منه يطلع في Cloudflare ← Pages).

## الإيميل (اختياري)
1. أضف الدومين في Cloudflare وفعّل **Email Routing**.
2. Email Routing ← Routing rules ← **Catch-all** ← Send to Worker ← `routine-email`.
3. أضف `MAIL_DOMAIN` في أسرار GitHub وسوّ push.

## قراءة الملاحظات
`https://<رابطك>/api/admin/feedback?key=<ADMIN_KEY>`

## وضع العرض
`https://<رابطك>/?demo=1` يفتح نسخة ببيانات تجريبية بدون ما يلمس بياناتك.

## الملفات
- `public/` التطبيق (ملف واحد + manifest + service worker)
- `functions/api/` الـ API (DeepSeek، التحديات، الملاحظات، الإيميل)
- `email-worker/` يستقبل إيميلات بلاك بورد المحوّلة ويطلع منها المهام
