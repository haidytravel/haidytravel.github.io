/* Haidy Travel admin - stats panel (visits + bookings, counts only) */
(function () {
    'use strict';
    var FALLBACK_URL = 'https://script.google.com/macros/s/AKfycby5qe-ItvV8-zcbdbYXTCbEP5Hpx7cVIyrYFTRnBdze9P7OnAd60Q6PVeljZi7a1eM/exec';
    var cache = null, range = 30, loading = false, errMsg = '';

    var SRC = { direct: 'مباشر', google: 'جوجل', facebook: 'فيسبوك', instagram: 'إنستجرام', whatsapp: 'واتساب', tiktok: 'تيك توك', other: 'مواقع تانية' };
    var DEV = { mobile: 'موبايل', desktop: 'كمبيوتر' };

    function day(iso) { return String(iso).slice(0, 10); }
    function count(list, fn) { var o = {}; list.forEach(function (x) { var k = fn(x) || '-'; o[k] = (o[k] || 0) + 1; }); return o; }
    function entries(o) { return Object.keys(o).map(function (k) { return [k, o[k]]; }).sort(function (a, b) { return b[1] - a[1]; }); }
    function fmt(n) { return Number(n).toLocaleString('en-US'); }

    function bars(esc, rows, labelFn, color) {
        if (!rows.length) return '<div class="empty" style="padding:14px">لسه مفيش بيانات</div>';
        var max = Math.max.apply(null, rows.map(function (r) { return r[1]; })) || 1;
        var total = rows.reduce(function (s, r) { return s + r[1]; }, 0) || 1;
        return rows.map(function (r) {
            var w = Math.max(3, Math.round(r[1] / max * 100));
            return '<div style="display:flex;align-items:center;gap:10px;margin:9px 0;font-size:14px">' +
                '<div style="width:96px;flex:none;color:var(--ink-soft)">' + esc(labelFn(r[0])) + '</div>' +
                '<div style="flex:1;background:rgba(77,53,51,.07);border-radius:8px;height:14px;overflow:hidden"><div style="width:' + w + '%;height:100%;border-radius:8px;background:' + (color || 'var(--teal)') + '"></div></div>' +
                '<div style="width:74px;flex:none;text-align:left;font-weight:700">' + fmt(r[1]) + ' <span style="font-weight:400;color:var(--muted);font-size:12px">' + Math.round(r[1] / total * 100) + '%</span></div></div>';
        }).join('');
    }

    function dayChart(esc, vis, book, days) {
        var labels = [], i;
        for (i = days - 1; i >= 0; i--) { var d = new Date(Date.now() - i * 86400000); labels.push(d.toISOString().slice(0, 10)); }
        var v = count(vis, function (x) { return day(x.time); }), b = count(book, function (x) { return day(x.time); });
        var max = Math.max(1, Math.max.apply(null, labels.map(function (l) { return v[l] || 0; })));
        var W = 100 / labels.length;
        var out = '<div style="display:flex;align-items:flex-end;gap:' + (days > 40 ? 1 : 3) + 'px;height:150px;direction:ltr;padding-top:10px">';
        labels.forEach(function (l) {
            var h = Math.round((v[l] || 0) / max * 130);
            out += '<div title="' + l + ': ' + (v[l] || 0) + ' زيارة، ' + (b[l] || 0) + ' حجز" style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%;position:relative">' +
                ((b[l] || 0) ? '<div style="font-size:11px;font-weight:700;color:#c0392b;margin-bottom:2px">' + b[l] + '</div>' : '') +
                '<div style="width:100%;height:' + Math.max(v[l] ? 3 : 1, h) + 'px;background:' + (v[l] ? 'var(--teal)' : 'rgba(77,53,51,.1)') + ';border-radius:4px 4px 0 0"></div></div>';
        });
        out += '</div><div style="display:flex;justify-content:space-between;direction:ltr;font-size:11px;color:var(--muted);margin-top:6px"><span>' + labels[0].slice(5) + '</span><span>' + labels[labels.length - 1].slice(5) + '</span></div>';
        return out;
    }

    function hourChart(vis) {
        var c = count(vis, function (x) { return String(x.time).slice(11, 13); });
        var max = Math.max(1, Math.max.apply(null, Object.keys(c).map(function (k) { return c[k]; }).concat([0])));
        var out = '<div style="display:flex;align-items:flex-end;gap:3px;height:110px;direction:ltr">';
        for (var h = 0; h < 24; h++) {
            var k = (h < 10 ? '0' : '') + h, n = c[k] || 0;
            out += '<div title="' + k + ':00 - ' + n + ' زيارة" style="flex:1;height:' + Math.max(n ? 4 : 1, Math.round(n / max * 100)) + 'px;background:' + (n === max && n ? 'var(--teal-dark)' : 'var(--teal)') + ';border-radius:3px 3px 0 0;opacity:' + (n ? 1 : .25) + '"></div>';
        }
        out += '</div><div style="display:flex;justify-content:space-between;direction:ltr;font-size:11px;color:var(--muted);margin-top:6px"><span>12 ص</span><span>6 ص</span><span>12 م</span><span>6 م</span><span>11 م</span></div>';
        var best = Object.keys(c).sort(function (a, b) { return c[b] - c[a]; })[0];
        return { html: out, best: best };
    }

    function render(tab, main, api) {
        var esc = api.esc, st = api.state;
        if (!cache && !loading) { load(main, api); }
        if (loading && !cache) {
            main.innerHTML = '<div class="page-head"><div><h2>الإحصائيات</h2><div class="muted">جاري تحميل الأرقام...</div></div></div>';
            return;
        }
        if (!cache) {
            main.innerHTML = '<div class="page-head"><div><h2>الإحصائيات</h2></div></div><div class="card"><div class="empty">' + esc(errMsg || 'تعذر تحميل الإحصائيات') +
                '</div><div style="text-align:center;padding-bottom:18px"><button class="btn" id="st-retry">حاول تاني</button></div></div>';
            var rb = main.querySelector('#st-retry'); if (rb) rb.onclick = function () { load(main, api); };
            return;
        }
        var cut = new Date(Date.now() - range * 86400000).toISOString().slice(0, 10);
        var vis = cache.visits.filter(function (x) { return day(x.time) >= cut; });
        var book = cache.bookings.filter(function (x) { return day(x.time) >= cut && (!x.test || cache.showTests); });
        var sessions = {}; vis.forEach(function (x) { sessions[x.sid || x.time] = 1; });
        var nS = Object.keys(sessions).length;
        var conv = nS ? (book.length / nS * 100) : 0;
        var people = book.reduce(function (s, x) { return s + (x.people || 0); }, 0);
        var value = book.filter(function (x) { return x.status !== 'ملغي'; }).reduce(function (s, x) { return s + (x.total || 0); }, 0);
        var hc = hourChart(vis);
        var mob = vis.filter(function (x) { return x.device === 'mobile'; }).length;

        var h = '<div class="page-head"><div><h2>الإحصائيات</h2><div class="muted">أرقام حقيقية من الموقع والحجوزات. مفيش أسماء ولا أرقام تليفونات هنا.</div></div>' +
            '<div class="card-head-actions">' + [7, 30, 90].map(function (n) { return '<button class="btn btn-sm' + (n === range ? ' btn-primary' : '') + '" data-range="' + n + '">' + (n === 7 ? 'آخر أسبوع' : n === 30 ? 'آخر 30 يوم' : 'آخر 90 يوم') + '</button>'; }).join(' ') +
            ' <button class="btn btn-sm" id="st-refresh">تحديث</button></div></div>' +
            (cache.firstVisit ? '<div class="muted" style="margin:-6px 0 14px;font-size:13px">عدّاد الزيارات شغال من ' + esc(cache.firstVisit) + '. الأيام قبل كده مش متسجلة.</div>' : '<div class="muted" style="margin:-6px 0 14px;font-size:13px">عدّاد الزيارات لسه ما سجلش زيارات.</div>') +
            '<div class="stat-grid">' +
            '<div class="stat"><div class="stat-label">زوار الموقع</div><div class="stat-value">' + fmt(nS) + '</div><div class="stat-sub">' + fmt(vis.length) + ' فتحة صفحة</div></div>' +
            '<div class="stat teal"><div class="stat-label">طلبات الحجز</div><div class="stat-value">' + fmt(book.length) + '</div><div class="stat-sub">' + fmt(people) + ' فرد</div></div>' +
            '<div class="stat"><div class="stat-label">نسبة الحجز من الزوار</div><div class="stat-value">' + (nS ? conv.toFixed(1) + '%' : '—') + '</div><div class="stat-sub">كل 100 زائر كام حجز</div></div>' +
            '<div class="stat"><div class="stat-label">القيمة التقديرية</div><div class="stat-value" style="font-size:22px">' + fmt(value) + ' ج</div><div class="stat-sub">من الحجوزات غير الملغية</div></div></div>' +
            '<div class="card"><div class="card-head"><h3>الزيارات والحجوزات يوم بيوم</h3></div><div style="padding:6px 18px 16px">' + dayChart(esc, vis, book, range) +
            '<div class="muted" style="font-size:12px;margin-top:8px">الأعمدة الخضرا زيارات، والرقم الأحمر فوق العمود عدد الحجوزات في اليوم ده.</div></div></div>' +
            '<div class="stat-grid hz-g2" style="margin-top:16px">' +
            '<div class="card"><div class="card-head"><h3>جُم منين؟</h3></div><div style="padding:4px 18px 14px">' + bars(esc, entries(count(vis, function (x) { return x.source; })), function (k) { return SRC[k] || k; }) + '</div></div>' +
            '<div class="card"><div class="card-head"><h3>موبايل ولا كمبيوتر؟</h3></div><div style="padding:4px 18px 14px">' + bars(esc, entries(count(vis, function (x) { return x.device; })), function (k) { return DEV[k] || k; }, 'var(--teal-dark)') +
            (vis.length ? '<div class="muted" style="font-size:13px;margin-top:10px">' + Math.round(mob / vis.length * 100) + '% من الزيارات من التليفون.</div>' : '') + '</div></div></div>' +
            '<div class="card" style="margin-top:16px"><div class="card-head"><h3>الزيارات حسب ساعة اليوم</h3></div><div style="padding:6px 18px 16px">' + hc.html +
            (hc.best ? '<div class="muted" style="font-size:13px;margin-top:8px">أكتر ساعة فيها زوار: ' + esc(hc.best) + ':00 (بتوقيت مصر).</div>' : '') + '</div></div>' +
            '<div class="stat-grid hz-g3" style="margin-top:16px">' +
            '<div class="card"><div class="card-head"><h3>الحجوزات حسب الرحلة</h3></div><div style="padding:4px 18px 14px">' + bars(esc, entries(count(book, function (x) { return x.trip; })), function (k) { return k; }) + '</div></div>' +
            '<div class="card"><div class="card-head"><h3>حسب مدينة التحرك</h3></div><div style="padding:4px 18px 14px">' + bars(esc, entries(count(book, function (x) { return x.city; })), function (k) { return k; }, 'var(--teal-dark)') + '</div></div>' +
            '<div class="card"><div class="card-head"><h3>حسب الحالة</h3></div><div style="padding:4px 18px 14px">' + bars(esc, entries(count(book, function (x) { return x.status; })), function (k) { return k; }, '#d9a441') + '</div></div></div>';

        var last = book.slice(0, 8);
        h += '<div class="card" style="margin-top:16px"><div class="card-head"><h3>آخر الحجوزات</h3></div>' +
            (last.length ? '<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:14px"><tr style="color:var(--muted);text-align:right"><th style="padding:10px 18px;text-align:right">الوقت</th><th style="text-align:right">الرحلة</th><th style="text-align:right">المدينة</th><th style="text-align:right">الأفراد</th><th style="text-align:right">الإجمالي</th><th style="text-align:right">الحالة</th></tr>' +
                last.map(function (b) { return '<tr style="border-top:1px solid var(--line)"><td style="padding:10px 18px;white-space:nowrap">' + esc(b.time.replace('T', ' ')) + '</td><td>' + esc(b.trip) + '</td><td>' + esc(b.city) + '</td><td>' + esc(b.people) + '</td><td>' + (b.total ? fmt(b.total) + ' ج' : '—') + '</td><td>' + esc(b.status) + '</td></tr>'; }).join('') + '</table></div>' : '<div class="empty">لسه مفيش حجوزات في الفترة دي.</div>') +
            '<div class="muted" style="font-size:13px;padding:12px 18px">أسماء العملاء وأرقامهم بتفضل في شيت الحجوزات الخاص، ومش بتظهر هنا.</div></div>' +
            '<div class="card" style="margin-top:16px"><div class="card-head"><h3>إحصائيات أعمق</h3></div><div style="padding:6px 18px 16px;font-size:14px;line-height:1.9;color:var(--ink-soft)">Google Analytics شغال برضه على الموقع وبيعرض دولة ومحافظة الزائر وصفحات أكتر. البيانات فيه بتتأخر شوية، وتحتاج دخول بحساب جوجل. ' +
            '<a href="https://analytics.google.com/analytics/web/" target="_blank" rel="noopener" style="color:var(--teal-dark);font-weight:700">افتح Google Analytics</a></div></div>';
        main.innerHTML = h;
        Array.prototype.forEach.call(main.querySelectorAll('[data-range]'), function (b) { b.onclick = function () { range = +b.dataset.range; render(tab, main, api); }; });
        var rf = main.querySelector('#st-refresh'); if (rf) rf.onclick = function () { cache = null; render(tab, main, api); };
    }

    function load(main, api) {
        var st = api.state, url = (st.site && st.site.statsUrl) || FALLBACK_URL;
        loading = true; errMsg = '';
        main.innerHTML = '<div class="page-head"><div><h2>الإحصائيات</h2><div class="muted">جاري تحميل الأرقام...</div></div></div>';
        var done = function (data, err) { loading = false; if (data) { cache = data; } else { errMsg = err; } render('stats', main, api); };
        if (!url) { return done(null, 'رابط الإحصائيات لسه متظبطش.'); }
        fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ type: 'admin', action: 'stats', token: st.token }) })
            .then(function (r) { return r.json(); })
            .then(function (j) { if (j && j.ok) done(j); else done(null, j && j.error === 'unauthorized' ? 'التوكن مش مسموح له يشوف الإحصائيات.' : 'حصلت مشكلة في تحميل الإحصائيات.'); })
            .catch(function () { done(null, 'تعذر الاتصال. جرب تاني بعد شوية.'); });
    }

    window.HZPanel = { render: render, _demo: function (d) { cache = d; } };
})();
