# Haidy Travel - الموقع ولوحة التحكم

موقع رحلات Haidy Travel + لوحة تحكم بسيطة تنشر الرحلات من غير كود.

- الموقع: https://haidytravel.github.io/
- لوحة التحكم: https://haidytravel.github.io/admin/

## الملفات

```
index.html            الصفحة الرئيسية (بترسم المحتوى من data/)
assets/site.css       ستايل الموقع
assets/site.js        كود الموقع (بيقرأ data/site.json و data/trips.json)
data/site.json        بيانات الموقع: الاسم، رقم الواتساب، الهيرو، آراء العملاء، الأسئلة
data/trips.json       الرحلات
photos/               الصور
admin/                لوحة التحكم (صفحة مستقلة بتشتغل على GitHub API)
docs/                 دليل الاستخدام
```

## إزاي الموقع بيشتغل؟

الموقع صفحات ثابتة (static) مستضافة مجانًا على GitHub Pages.
المحتوى (الرحلات والإعدادات) مخزّن في ملفات JSON داخل `data/`، والصفحة بتقراها وترسمها.
لوحة التحكم بتعدل الملفات دي عن طريق GitHub API، وكل "نشر" بيعمل commit جديد،
وGitHub Pages بيعيد بناء الموقع تلقائيًا في خلال دقيقة تقريبًا.

## تشغيل محلي

```bash
python3 -m http.server 8899
# الموقع:      http://localhost:8899/
# لوحة التحكم: http://localhost:8899/admin/
```

## لوحة التحكم

- الدخول بتوكن GitHub (fine-grained) بصلاحية **Contents: Read and write** على المستودع ده.
- التوكن بيتخزن في متصفح العميل بس (localStorage)، مش في الملفات.
- التفاصيل خطوة بخطوة: `docs/دليل-لوحة-التحكم.md`

## التسليم لعميل جديد (نفس الفكرة لأي مشروع)

1. اعمل حساب GitHub للمشروع، ومستودع `<name>.github.io`، وفعّل Pages من Settings → Pages.
2. ارفع الملفات.
3. للعميل: أضفه كـ collaborator على المستودع، واعمله توكن fine-grained (Contents: Read and write) ودخّله على `/admin/`.
4. عدّل `data/site.json` بالاسم والرقم، و`data/trips.json` بالرحلات.
