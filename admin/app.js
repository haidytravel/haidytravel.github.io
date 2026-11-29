/* Haidy Travel - admin dashboard (GitHub-backed CMS) */
(function () {
    'use strict';
    try { localStorage.setItem('hz_nt', '1'); } catch (e) {}

    var OWNER = 'haidytravel';
    var REPO = 'haidytravel.github.io';
    var BRANCH = 'main';
    var SITE_URL = 'https://haidytravel.github.io/';
    var GA_URL = 'https://analytics.google.com/analytics/web/';
    var LS_TOKEN = 'ht_admin_token_v1';
    var F_TRIPS = 'data/trips.json';
    var F_SITE = 'data/site.json';

    var state = {
        token: '',
        site: null,
        trips: null,
        head: '',
        dirty: false,
        pending: {},      // path -> base64 (images not committed yet)
        tab: 'overview',
        editing: null,
        editingIndex: -1,
        search: '',
        filter: 'all'
    };

    // ---------------------------------------------------------------- helpers
    function $(sel, root) { return (root || document).querySelector(sel); }
    function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

    function esc(v) {
        return String(v == null ? '' : v)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function b64enc(str) {
        var bytes = new TextEncoder().encode(str);
        var bin = '';
        for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        return btoa(bin);
    }

    function b64dec(b64) {
        var bin = atob(String(b64).replace(/\s/g, ''));
        var bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new TextDecoder().decode(bytes);
    }

    function setPath(obj, path, value) {
        var parts = path.split('.');
        var cur = obj;
        for (var i = 0; i < parts.length - 1; i++) {
            var key = /^\d+$/.test(parts[i]) ? Number(parts[i]) : parts[i];
            if (cur[key] == null) cur[key] = /^\d+$/.test(parts[i + 1]) ? [] : {};
            cur = cur[key];
        }
        var last = parts[parts.length - 1];
        cur[/^\d+$/.test(last) ? Number(last) : last] = value;
    }

    function toast(msg, kind) {
        var box = $('#toasts');
        if (!box) return;
        var el = document.createElement('div');
        el.className = 'toast' + (kind ? ' ' + kind : '');
        el.textContent = msg;
        box.appendChild(el);
        setTimeout(function () { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; }, 3200);
        setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 3700);
    }

    function busy(on, text) {
        var ov = $('#overlay');
        if (!ov) return;
        if (on) { $('#overlay-text').textContent = text || 'جاري التحميل...'; ov.hidden = false; }
        else ov.hidden = true;
    }

    function slugify(name) {
        var s = String(name || 'image').toLowerCase()
            .replace(/\.[^.]+$/, '')
            .replace(/[^a-z0-9\u0600-\u06FF]+/g, '-')
            .replace(/^-+|-+$/g, '');
        return s || 'image';
    }

    function fmtDate(iso) {
        if (!iso) return '—';
        var d = new Date(iso);
        if (isNaN(d)) return '—';
        try {
            return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });
        } catch (e) { return d.toISOString().slice(0, 10); }
    }

    function localToIso(v) {
        if (!v) return '';
        if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return v;
        var d = new Date(v);
        var off = -d.getTimezoneOffset();
        var sign = off >= 0 ? '+' : '-';
        var abs = Math.abs(off);
        var hh = String(Math.floor(abs / 60)).padStart(2, '0');
        var mm = String(abs % 60).padStart(2, '0');
        return v + ':00' + sign + hh + ':' + mm;
    }

    function isoToLocalInput(iso) {
        if (!iso) return '';
        var m = String(iso).match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/);
        return m ? m[1] : '';
    }

    function imgUrl(path) {
        if (!path) return '';
        if (state.pending[path]) return 'data:image/jpeg;base64,' + state.pending[path];
        return '../' + path + '?v=' + String(state.head || '').slice(0, 7);
    }

    function daysUntil(iso) {
        var t = new Date(iso).getTime();
        if (isNaN(t)) return null;
        return Math.ceil((t - Date.now()) / 86400000);
    }

    // ---------------------------------------------------------------- github
    function gh(path, opts) {
        opts = opts || {};
        var headers = {
            'Accept': 'application/vnd.github+json',
            'Authorization': 'Bearer ' + state.token,
            'X-GitHub-Api-Version': '2022-11-28'
        };
        if (opts.body) headers['Content-Type'] = 'application/json';
        return fetch('https://api.github.com' + path, {
            method: opts.method || 'GET',
            headers: headers,
            body: opts.body,
            cache: 'no-store'
        }).then(function (res) {
            return res.text().then(function (txt) {
                var data = null;
                try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = txt; }
                if (!res.ok) {
                    var err = new Error((data && data.message) || ('HTTP ' + res.status));
                    err.status = res.status;
                    err.data = data;
                    throw err;
                }
                return data;
            });
        });
    }

    function readJson(path) {
        return gh('/repos/' + OWNER + '/' + REPO + '/contents/' + path + '?ref=' + BRANCH)
            .then(function (file) { return JSON.parse(b64dec(file.content)); })
            .catch(function (e) {
                if (e.status === 404) return null;
                throw e;
            });
    }

    function loadAll() {
        return Promise.all([
            readJson(F_TRIPS),
            readJson(F_SITE),
            gh('/repos/' + OWNER + '/' + REPO + '/git/ref/heads/' + BRANCH)
        ]).then(function (res) {
            state.trips = res[0] || { updatedAt: '', trips: [] };
            if (!Array.isArray(state.trips.trips)) state.trips.trips = [];
            state.site = res[1] || { brand: 'HAIDY TRAVEL', stats: [], reviews: [], faq: [] };
            if (!Array.isArray(state.site.stats)) state.site.stats = [];
            if (!Array.isArray(state.site.reviews)) state.site.reviews = [];
            if (!Array.isArray(state.site.faq)) state.site.faq = [];
            state.head = res[2].object.sha;
        });
    }

    function markDirty() {
        state.dirty = true;
        updatePublishButton();
    }

    function updatePublishButton() {
        var btn = $('#publish-btn');
        if (!btn) return;
        var hasWork = state.dirty || Object.keys(state.pending).length > 0;
        btn.disabled = !hasWork || state.saving;
        btn.textContent = hasWork ? 'نشر التغييرات ●' : 'نشر التغييرات';
    }

    // ---------------------------------------------------------------- publish
    function publish() {
        if (state.saving) return;
        state.saving = true;
        updatePublishButton();
        busy(true, 'جاري نشر التغييرات على الموقع...');
        var refSha = null;
        var treeBase = null;

        gh('/repos/' + OWNER + '/' + REPO + '/git/ref/heads/' + BRANCH)
            .then(function (ref) {
                refSha = ref.object.sha;
                if (state.head && refSha !== state.head) {
                    var ok = confirm('حد تاني عدّل الموقع بعد ما فتحت اللوحة. أكمل وأنشر نسختي فوق تعديله؟');
                    if (!ok) throw { aborted: true };
                }
                return gh('/repos/' + OWNER + '/' + REPO + '/git/commits/' + refSha);
            })
            .then(function (commit) {
                treeBase = commit.tree.sha;
                state.trips.updatedAt = new Date().toISOString();
                state.site.updatedAt = state.trips.updatedAt;
                var files = [
                    { path: F_TRIPS, content: JSON.stringify(state.trips, null, 2) + '\n' },
                    { path: F_SITE, content: JSON.stringify(state.site, null, 2) + '\n' }
                ];
                Object.keys(state.pending).forEach(function (p) {
                    files.push({ path: p, base64: state.pending[p] });
                });
                return Promise.all(files.map(function (f) {
                    return gh('/repos/' + OWNER + '/' + REPO + '/git/blobs', {
                        method: 'POST',
                        body: JSON.stringify({
                            content: f.base64 || b64enc(f.content),
                            encoding: 'base64'
                        })
                    }).then(function (blob) {
                        return { path: f.path, mode: '100644', type: 'blob', sha: blob.sha };
                    });
                }));
            })
            .then(function (entries) {
                return gh('/repos/' + OWNER + '/' + REPO + '/git/trees', {
                    method: 'POST',
                    body: JSON.stringify({ base_tree: treeBase, tree: entries })
                });
            })
            .then(function (tree) {
                return gh('/repos/' + OWNER + '/' + REPO + '/git/commits', {
                    method: 'POST',
                    body: JSON.stringify({
                        message: 'تحديث الموقع من لوحة التحكم',
                        tree: tree.sha,
                        parents: [refSha]
                    })
                });
            })
            .then(function (commit) {
                return gh('/repos/' + OWNER + '/' + REPO + '/git/refs/heads/' + BRANCH, {
                    method: 'PATCH',
                    body: JSON.stringify({ sha: commit.sha, force: false })
                }).then(function () { return commit; });
            })
            .then(function (commit) {
                state.head = commit.sha;
                state.pending = {};
                state.dirty = false;
                state.saving = false;
                busy(false);
                updatePublishButton();
                render();
                toast('تم النشر ✓ الموقع هيتحدث خلال دقيقة تقريبًا', 'ok');
            })
            .catch(function (err) {
                state.saving = false;
                busy(false);
                updatePublishButton();
                if (err && err.aborted) return;
                if (err && err.status === 401) { toast('التوكن مش شغال أو انتهت صلاحيته', 'err'); return; }
                toast('النشر فشل: ' + ((err && err.message) || 'خطأ غير معروف'), 'err');
            });
    }

    // ---------------------------------------------------------------- images
    function resizeImage(file) {
        return new Promise(function (resolve, reject) {
            function draw(src, w0, h0) {
                var max = 1600;
                var w = w0, h = h0;
                if (Math.max(w, h) > max) {
                    var r = max / Math.max(w, h);
                    w = Math.round(w * r); h = Math.round(h * r);
                }
                var canvas = document.createElement('canvas');
                canvas.width = w; canvas.height = h;
                canvas.getContext('2d').drawImage(src, 0, 0, w, h);
                resolve(canvas.toDataURL('image/jpeg', 0.85).split(',')[1]);
            }
            if (window.createImageBitmap) {
                createImageBitmap(file).then(function (bmp) { draw(bmp, bmp.width, bmp.height); })
                    .catch(function () { viaImg(); });
            } else { viaImg(); }
            function viaImg() {
                var img = new Image();
                var url = URL.createObjectURL(file);
                img.onload = function () { draw(img, img.naturalWidth, img.naturalHeight); URL.revokeObjectURL(url); };
                img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('bad image')); };
                img.src = url;
            }
        });
    }

    function pickImage(onDone) {
        var inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = 'image/*';
        inp.onchange = function () {
            var f = inp.files && inp.files[0];
            if (!f) return;
            busy(true, 'بنجهز الصورة...');
            resizeImage(f).then(function (b64) {
                var path = 'photos/' + slugify(f.name) + '-' + Date.now().toString(36) + '.jpg';
                state.pending[path] = b64;
                markDirty();
                busy(false);
                onDone(path);
            }).catch(function () {
                busy(false);
                toast('الصورة مش اتقرأت، جرب صورة تانية', 'err');
            });
        };
        inp.click();
    }

    // ---------------------------------------------------------------- render
    function render() {
        var nav = $$('.nav-item');
        nav.forEach(function (b) { b.classList.toggle('active', b.dataset.tab === state.tab); });
        updatePublishButton();
        if (state.tab === 'overview') renderOverview();
        else if (state.tab === 'trips') renderTrips();
        else if (state.tab === 'settings') renderSettings();
        else if ((state.tab === 'bookings' || state.tab === 'stats') && window.HZPanel) window.HZPanel.render(state.tab, $('#main'), { state: state, esc: esc, toast: toast });
        else renderHelp();
    }

    function tripsList() { return (state.trips && state.trips.trips) || []; }
    function activeTrips() { return tripsList().filter(function (t) { return t.status !== 'paused'; }); }

    function renderOverview() {
        var trips = tripsList();
        var active = activeTrips();
        var upcoming = active.filter(function (t) { return t.startAt && new Date(t.startAt).getTime() > Date.now() - 3600000; })
            .sort(function (a, b) { return new Date(a.startAt) - new Date(b.startAt); })[0];
        var d = upcoming ? daysUntil(upcoming.startAt) : null;

        var html = '' +
            '<div class="page-head"><div><h2>أهلاً بيك</h2>' +
            '<div class="muted">ده ملخص الموقع دلوقتي. أي تعديل بتعمله بيتنشر لما تدوس "نشر التغييرات".</div></div></div>' +
            '<div class="stat-grid">' +
            '<div class="stat"><div class="stat-label">رحلات منشورة</div><div class="stat-value">' + active.length + '</div><div class="stat-sub">ظاهرة على الموقع</div></div>' +
            '<div class="stat"><div class="stat-label">إجمالي الرحلات</div><div class="stat-value">' + trips.length + '</div><div class="stat-sub">منشورة وموقوفة</div></div>' +
            '<div class="stat teal"><div class="stat-label">الرحلة القادمة</div><div class="stat-value">' + (upcoming ? esc(upcoming.title) : 'مفيش') + '</div>' +
            '<div class="stat-sub">' + (upcoming ? (d > 0 ? 'فاضل ' + d + ' يوم' : 'بدأت') : 'ضيف رحلة بموعد') + '</div></div>' +
            '<div class="stat"><div class="stat-label">آخر تحديث</div><div class="stat-value" style="font-size:16px">' + fmtDate(state.trips.updatedAt) + '</div><div class="stat-sub">للمحتوى المنشور</div></div>' +
            '</div>' +
            '<div class="quick-grid">' +
            '<button class="quick" data-action="new-trip"><span class="quick-icon">' + iconPlus() + '</span><span><span class="quick-title">إضافة رحلة جديدة</span><span class="quick-sub">اكتب التفاصيل وارفع الصور وانشرها في دقيقة</span></span></button>' +
            '<button class="quick" data-action="go-settings"><span class="quick-icon">' + iconGear() + '</span><span><span class="quick-title">إعدادات الموقع</span><span class="quick-sub">الاسم، رقم الواتساب، الهيرو، آراء العملاء</span></span></button>' +
            '<a class="quick" href="' + GA_URL + '" target="_blank" rel="noopener"><span class="quick-icon">' + iconChart() + '</span><span><span class="quick-title">إحصائيات الزيارات</span><span class="quick-sub">' +
            (state.site.gaId ? 'Google Analytics - ' + esc(state.site.gaId) : 'لسه متظبطش - اطلب تفعيله') + '</span></span></a>' +
            '<a class="quick" href="' + SITE_URL + '" target="_blank" rel="noopener"><span class="quick-icon">' + iconGlobe() + '</span><span><span class="quick-title">فتح الموقع</span><span class="quick-sub">' + esc(SITE_URL.replace('https://', '')) + '</span></span></a>' +
            '</div>';

        html += '<div class="card" style="margin-top:16px"><div class="card-head"><h3>الرحلات الحالية</h3>' +
            '<div class="card-head-actions"><button class="btn btn-sm" data-action="go-trips">إدارة الرحلات</button></div></div>';
        if (trips.length === 0) {
            html += '<div class="empty">مفيش رحلات لسه. ابدأ بإضافة أول رحلة.</div>';
        } else {
            trips.slice(0, 4).forEach(function (t) {
                html += tripRow(t, trips.indexOf(t), true);
            });
        }
        html += '</div>';
        $('#main').innerHTML = html;
    }

    function tripRow(t, index, compact) {
        var isActive = t.status !== 'paused';
        return '<div class="trip-row">' +
            (t.photo ? '<img class="trip-thumb" src="' + esc(imgUrl(t.photo)) + '" alt="">' : '<div class="trip-thumb"></div>') +
            '<div class="trip-info">' +
            '<div class="trip-title">' + esc(t.title || 'بدون عنوان') +
            ' <span class="pill ' + (isActive ? 'pill-live' : 'pill-off') + '">' + (isActive ? 'منشورة' : 'موقوفة') + '</span>' +
            (t.featured ? ' <span class="pill pill-featured">مميزة</span>' : '') +
            '</div>' +
            '<div class="trip-meta">' + esc([t.dates, t.priceLabel || (t.priceFrom ? 'من ' + t.priceFrom + ' جنيه' : '')].filter(Boolean).join(' · ')) + '</div>' +
            '</div>' +
            (compact ? '' :
                '<div class="trip-actions">' +
                '<button class="btn btn-sm" data-action="edit-trip" data-index="' + index + '">تعديل</button>' +
                '<button class="btn btn-sm btn-icon" data-action="move-up" data-index="' + index + '" title="لأعلى">↑</button>' +
                '<button class="btn btn-sm btn-icon" data-action="move-down" data-index="' + index + '" title="لأسفل">↓</button>' +
                '<button class="btn btn-sm" data-action="toggle-trip" data-index="' + index + '">' + (isActive ? 'إيقاف' : 'تشغيل') + '</button>' +
                '<button class="btn btn-sm" data-action="duplicate-trip" data-index="' + index + '">نسخ</button>' +
                '<button class="btn btn-sm btn-danger" data-action="delete-trip" data-index="' + index + '">حذف</button>' +
                '</div>') +
            '</div>';
    }

    function renderTrips() {
        var trips = tripsList();
        var q = state.search.trim().toLowerCase();
        var rows = trips.map(function (t, i) { return { t: t, i: i }; }).filter(function (r) {
            if (state.filter === 'active' && r.t.status === 'paused') return false;
            if (state.filter === 'paused' && r.t.status !== 'paused') return false;
            if (q && String(r.t.title || '').toLowerCase().indexOf(q) === -1) return false;
            return true;
        });

        var html = '<div class="page-head"><div><h2>الرحلات</h2>' +
            '<div class="muted">' + trips.length + ' رحلة · ' + activeTrips().length + ' ظاهرة على الموقع</div></div>' +
            '<div class="page-head-actions"><button class="btn btn-primary" data-action="new-trip">+ إضافة رحلة</button></div></div>';

        html += '<div class="toolbar">' +
            '<input type="text" id="trip-search" placeholder="ابحث باسم الرحلة..." value="' + esc(state.search) + '">' +
            '<select id="trip-filter" style="max-width:170px">' +
            '<option value="all"' + (state.filter === 'all' ? ' selected' : '') + '>كل الرحلات</option>' +
            '<option value="active"' + (state.filter === 'active' ? ' selected' : '') + '>المنشورة</option>' +
            '<option value="paused"' + (state.filter === 'paused' ? ' selected' : '') + '>الموقوفة</option>' +
            '</select></div>';

        if (rows.length === 0) {
            html += '<div class="empty">مفيش رحلات مطابقة. جرب بحث تاني أو ضيف رحلة جديدة.</div>';
        } else {
            rows.forEach(function (r) { html += tripRow(r.t, r.i, false); });
        }
        $('#main').innerHTML = html;
    }

    function field(label, path, value, opts) {
        opts = opts || {};
        var attrs = 'data-path="' + path + '"';
        var input;
        if (opts.type === 'textarea') {
            input = '<textarea ' + attrs + ' rows="' + (opts.rows || 4) + '" placeholder="' + esc(opts.placeholder || '') + '">' + esc(value || '') + '</textarea>';
        } else if (opts.type === 'number') {
            input = '<input type="number" ' + attrs + ' value="' + esc(value == null ? '' : value) + '" placeholder="' + esc(opts.placeholder || '') + '">';
        } else if (opts.type === 'datetime') {
            input = '<input type="datetime-local" ' + attrs + ' value="' + esc(isoToLocalInput(value)) + '">';
        } else {
            input = '<input type="text" ' + attrs + ' value="' + esc(value == null ? '' : value) + '" placeholder="' + esc(opts.placeholder || '') + '"' + (opts.dir ? ' dir="' + opts.dir + '"' : '') + '>';
        }
        return '<div class="field"><label>' + esc(label) + (opts.hint ? ' <span class="hint">' + esc(opts.hint) + '</span>' : '') + '</label>' + input + '</div>';
    }

    function switchField(label, path, checked, hint) {
        return '<label class="switch" style="margin-bottom:14px"><input type="checkbox" data-path="' + path + '"' + (checked ? ' checked' : '') + '><span>' + esc(label) + (hint ? ' <span class="hint">' + esc(hint) + '</span>' : '') + '</span></label>';
    }

    function listEditor(items, pathPrefix, opts) {
        opts = opts || {};
        var html = '';
        (items || []).forEach(function (item, i) {
            html += '<div class="list-row">' +
                '<input type="text" data-path="' + pathPrefix + '.' + i + '" value="' + esc(item) + '" placeholder="' + esc(opts.placeholder || '') + '">' +
                '<button class="btn btn-sm btn-icon btn-danger" data-action="list-remove" data-list="' + pathPrefix + '" data-index="' + i + '">✕</button>' +
                '</div>';
        });
        html += '<button class="btn btn-sm" data-action="list-add" data-list="' + pathPrefix + '">+ ' + esc(opts.addLabel || 'إضافة عنصر') + '</button>';
        return html;
    }

    function openEditor(index) {
        if (index >= 0) {
            state.editing = JSON.parse(JSON.stringify(tripsList()[index]));
            state.editingIndex = index;
        } else {
            state.editing = {
                id: 'trip-' + Date.now().toString(36),
                title: '', badge: '', dates: '', summary: '', priceFrom: '', priceLabel: '',
                photo: '', photoAlt: '', startAt: '', featured: tripsList().length === 0,
                status: 'active', description: '', photos: [], program: [],
                priceTable: { columns: ['من القاهرة', 'من اسكندرية', 'من المنصورة'], rows: [] },
                priceNote: '', callout: { title: '', text: '' }, pickup: [], includes: [], includesNote: ''
            };
            state.editingIndex = -1;
        }
        renderEditor();
    }

    function renderEditor() {
        var t = state.editing;
        if (!t) return;
        var isNew = state.editingIndex < 0;
        if (!t.priceTable) t.priceTable = { columns: [], rows: [] };
        if (!Array.isArray(t.priceTable.columns)) t.priceTable.columns = [];
        if (!Array.isArray(t.priceTable.rows)) t.priceTable.rows = [];
        if (!t.callout) t.callout = { title: '', text: '' };

        var cols = t.priceTable.columns;
        var priceRows = t.priceTable.rows.map(function (r, i) {
            if (!Array.isArray(r.prices)) r.prices = [];
            var cells = cols.map(function (c, ci) {
                return '<input type="text" data-path="priceTable.rows.' + i + '.prices.' + ci + '" value="' + esc(r.prices[ci] || '') + '" placeholder="السعر">';
            }).join('');
            return '<div class="grid-rows">' +
                '<input type="text" data-path="priceTable.rows.' + i + '.room" value="' + esc(r.room || '') + '" placeholder="نوع الغرفة">' +
                cells +
                '<button class="btn btn-sm btn-icon btn-danger" data-action="price-row-remove" data-index="' + i + '">✕</button>' +
                '</div>';
        }).join('');

        var pickupRows = (t.pickup || []).map(function (p, i) {
            return '<div class="list-row">' +
                '<input type="text" data-path="pickup.' + i + '.city" value="' + esc(p.city || '') + '" placeholder="من القاهرة" style="max-width:160px">' +
                '<input type="text" data-path="pickup.' + i + '.text" value="' + esc(p.text || '') + '" placeholder="التحرك 6:30 ص من ...">' +
                '<button class="btn btn-sm btn-icon btn-danger" data-action="pickup-remove" data-index="' + i + '">✕</button>' +
                '</div>';
        }).join('');

        var gallery = (t.photos || []).map(function (p, i) {
            var src = typeof p === 'string' ? p : p.src;
            return '<div class="img-tile"><img src="' + esc(imgUrl(src)) + '" alt="">' +
                '<button class="img-del" data-action="gallery-remove" data-index="' + i + '">✕</button></div>';
        }).join('');

        var body = '' +
            '<div class="card"><div class="section-title">الأساسيات</div>' +
            field('اسم الرحلة', 'title', t.title, { placeholder: 'بورسعيد يومين بليلة' }) +
            '<div class="field-row">' +
            field('الشارة (اختياري)', 'badge', t.badge, { placeholder: 'أماكن محدودة' }) +
            field('التواريخ', 'dates', t.dates, { placeholder: 'السبت والأحد 5 و6 ديسمبر' }) +
            '</div>' +
            field('سطر مختصر', 'summary', t.summary, { placeholder: 'يومين بليلة، فندق 5 نجوم' }) +
            '<div class="field-row-3">' +
            field('السعر يبدأ من', 'priceFrom', t.priceFrom, { type: 'number', placeholder: '1500' }) +
            field('نص السعر الظاهر', 'priceLabel', t.priceLabel, { placeholder: 'من 1500 جنيه' }) +
            field('موعد الرحلة (للعداد)', 'startAt', t.startAt, { type: 'datetime' }) +
            '</div>' +
            '<div style="display:flex;gap:24px;flex-wrap:wrap">' +
            '<div class="field-row">' +
            field('عدد المقاعد الكلي (اختياري)', 'seatsTotal', t.seatsTotal, { type: 'number', placeholder: '20' }) +
            field('المقاعد المتبقية (اختياري)', 'seatsLeft', t.seatsLeft, { type: 'number', placeholder: '8' }) +
            '</div><div class="muted" style="margin-bottom:10px">لو سيبتهم فاضيين مش هيظهر عداد مقاعد على كارت الرحلة.</div>' +
            switchField('ظاهرة على الموقع', 'statusActive', true) +
            switchField('رحلة مميزة (تظهر بالتفصيل)', 'featured', t.featured) +
            '</div>' +
            '</div>' +

            '<div class="card"><div class="section-title">الصورة الرئيسية</div>' +
            '<div style="display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap">' +
            (t.photo ? '<img class="hero-img" src="' + esc(imgUrl(t.photo)) + '" alt="">' : '<div class="img-add" style="width:200px;height:150px">مفيش صورة</div>') +
            '<div><button class="btn" data-action="pick-main-photo">' + (t.photo ? 'تغيير الصورة' : 'رفع صورة') + '</button>' +
            '<div class="muted" style="margin-top:8px;max-width:240px">أحسن مقاس 4:3. الصور الكبيرة بتتصغر تلقائيًا.</div></div>' +
            '</div>' +
            field('وصف الصورة (لجوجل)', 'photoAlt', t.photoAlt, { placeholder: 'مراكب صيد في ميناء بورسعيد' }) +
            '</div>' +

            '<div class="card"><div class="section-title">الوصف</div>' +
            field('وصف الرحلة', 'description', t.description, { type: 'textarea', rows: 5, placeholder: 'اكتب تفاصيل الرحلة: الإقامة، الانتقالات، البرنامج...' }) +
            '</div>' +

            '<div class="card"><div class="section-title">برنامج الرحلة (بالترتيب)</div>' +
            listEditor(t.program, 'program', { placeholder: 'زيارة حديقة فريال', addLabel: 'إضافة نقطة للبرنامج' }) +
            '</div>' +

            '<div class="card"><div class="section-title">جدول الأسعار حسب المدينة</div>' +
            '<div class="grid-rows" style="margin-bottom:6px">' +
            '<div class="grid-head">نوع الغرفة</div>' + cols.map(function (c, ci) {
                return '<input type="text" data-path="priceTable.columns.' + ci + '" value="' + esc(c) + '" placeholder="من القاهرة">';
            }).join('') + '<div></div></div>' +
            priceRows +
            '<button class="btn btn-sm" data-action="price-row-add">+ إضافة صف سعر</button>' +
            field('ملاحظة تحت الجدول', 'priceNote', t.priceNote, { placeholder: 'سعر الفرد بالجنيه حسب مدينة التحرك' }) +
            '</div>' +

            '<div class="card"><div class="section-title">ملاحظة / خصم</div>' +
            field('العنوان', 'callout.title', t.callout.title, { placeholder: 'خصم الجروبات' }) +
            field('النص', 'callout.text', t.callout.text, { type: 'textarea', rows: 2, placeholder: 'في خصم إضافي للمجموعات الكبيرة...' }) +
            '</div>' +

            '<div class="card"><div class="section-title">مواعيد وأماكن التحرك</div>' +
            pickupRows +
            '<button class="btn btn-sm" data-action="pickup-add">+ إضافة مدينة</button>' +
            '</div>' +

            '<div class="card"><div class="section-title">السعر يشمل</div>' +
            listEditor(t.includes, 'includes', { placeholder: 'الإقامة بفندق 5 نجوم', addLabel: 'إضافة عنصر' }) +
            field('ملاحظة تحت القائمة', 'includesNote', t.includesNote, { placeholder: 'حفلات الشاطئ اختيارية' }) +
            '</div>' +

            '<div class="card"><div class="section-title">معرض الصور</div>' +
            '<div class="img-grid">' + gallery +
            '<div class="img-add" data-action="gallery-add">+<span>إضافة صور</span></div>' +
            '</div></div>';

        $('#modal-root').innerHTML = '<div class="modal" id="editor-modal"><div class="modal-card">' +
            '<div class="modal-head"><h3>' + (isNew ? 'إضافة رحلة جديدة' : 'تعديل: ' + esc(t.title || '')) + '</h3>' +
            '<div class="modal-actions">' +
            '<button class="btn btn-sm" data-action="editor-cancel">إلغاء</button>' +
            '<button class="btn btn-sm btn-primary" data-action="editor-save">حفظ الرحلة</button>' +
            '</div></div><div class="modal-body">' + body + '</div></div></div>';

        // statusActive switch mirrors status field
        var statusSwitch = $('#editor-modal input[data-path="statusActive"]');
        if (statusSwitch) statusSwitch.checked = t.status !== 'paused';
    }

    function saveEditor() {
        var t = state.editing;
        if (!t) return;
        if (!String(t.title || '').trim()) { toast('اكتب اسم الرحلة الأول', 'err'); return; }
        var activeSwitch = $('#editor-modal input[data-path="statusActive"]');
        t.status = activeSwitch && !activeSwitch.checked ? 'paused' : 'active';
        delete t.statusActive;
        if (t.featured) {
            tripsList().forEach(function (x) { x.featured = false; });
        }
        if (state.editingIndex >= 0) tripsList()[state.editingIndex] = t;
        else tripsList().push(t);
        state.editing = null;
        state.editingIndex = -1;
        closeModal();
        markDirty();
        render();
        toast('الرحلة اتحفظت. دوس "نشر التغييرات" عشان تظهر على الموقع', 'ok');
    }

    function closeModal() { $('#modal-root').innerHTML = ''; }


    var SEC_NAMES = { trips: 'الرحلات الحالية', calc: 'احسب رحلتك (الأسعار)', program: 'برنامج الرحلة', pickup: 'مواعيد وأماكن التحرك', faq: 'الأسئلة الشائعة', book: 'فورم الحجز', cta2: 'عندك سؤال؟ (واتساب والجروب)' };
    function ensureSite(s) {
        if (!s.payment) s.payment = {};
        var P = s.payment;
        if (P.method == null) P.method = 'فودافون كاش';
        if (P.number == null) P.number = '01030494082';
        if (P.deposit == null) P.deposit = 'العربون نص المبلغ، والباقي أثناء الرحلة.';
        if (P.cancel == null) P.cancel = 'لو ألغيت، الفلوس بترجع بنفس طريقة الدفع.';
        if (s.inquiryMsg == null) s.inquiryMsg = 'أهلاً، عندي استفسار عن رحلات Haidy Travel';
        if (s.footer == null) s.footer = '© Haidy Travel · رحلات من القاهرة واسكندرية والمنصورة';
        if (!Array.isArray(s.cities) || !s.cities.length) s.cities = ['القاهرة', 'إسكندرية', 'المنصورة'];
        if (!s.social) s.social = { facebook: '', instagram: '', tiktok: '' };
        if (!s.success) s.success = { title: 'وصلنا طلب الحجز', text: 'هنكلمك قريب لتأكيده.' };
        var ids = Object.keys(SEC_NAMES), cur = Array.isArray(s.sections) ? s.sections : [];
        var have = {}; cur.forEach(function (x) { have[x.id] = 1; });
        ids.forEach(function (id) { if (!have[id]) cur.push({ id: id, visible: true }); });
        s.sections = cur.filter(function (x) { return SEC_NAMES[x.id]; });
    }

    function renderSettings() {
        var s = state.site;
        ensureSite(s);
        var html = '<div class="page-head"><div><h2>إعدادات الموقع</h2>' +
            '<div class="muted">الاسم، التواصل، الدفع، الأسئلة الشائعة، وترتيب أقسام الموقع.</div></div>' +
            '<div class="page-head-actions"><button class="btn" data-action="backup">نسخ احتياطي ⬇</button></div></div>';

        html += '<div class="card"><div class="section-title">هوية الموقع</div>' +
            field('اسم البراند (إنجليزي)', 'brand', s.brand, { dir: 'ltr', placeholder: 'HAIDY TRAVEL' }) +
            field('عنوان الصفحة (يظهر في جوجل والتاب)', 'pageTitle', s.pageTitle) +
            field('عنوان الهيرو', 'heroTitle', s.heroTitle) +
            field('وصف الهيرو', 'heroSub', s.heroSub, { type: 'textarea', rows: 2 }) +
            '<div style="display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap;margin-top:8px">' +
            (s.heroImage ? '<img class="hero-img" src="' + esc(imgUrl(s.heroImage)) + '" alt="">' : '') +
            '<button class="btn" data-action="pick-hero-image">تغيير صورة الهيرو</button></div>' +
            '</div>';

        html += '<div class="card"><div class="section-title">التواصل والحجز</div>' +
            '<div class="field-row">' +
            field('رقم الواتساب الظاهر', 'phoneDisplay', s.phoneDisplay, { dir: 'ltr', placeholder: '01030494082' }) +
            field('الرقم بالكود الدولي', 'phoneIntl', s.phoneIntl, { dir: 'ltr', hint: 'بدون +', placeholder: '201030494082' }) +
            '</div>' +
            field('رسالة الواتساب الجاهزة', 'waMessage', s.waMessage, { type: 'textarea', rows: 3 }) +
            field('لينك جروب الواتساب', 'groupLink', s.groupLink, { dir: 'ltr' }) +
            '</div>';

        html += '<div class="card"><div class="section-title">إحصائيات الزيارات (Google Analytics)</div>' +
            field('Measurement ID', 'gaId', s.gaId, { dir: 'ltr', hint: 'شكله G-XXXXXXXXXX', placeholder: 'G-XXXXXXXXXX' }) +
            '<div class="muted">لو الحقل فاضي يبقى التتبع مقفول. أول ما تحط الـ ID وتنشر، الزيارات هتتسجل.</div>' +
            '<div style="margin-top:10px"><a class="btn btn-sm" href="' + GA_URL + '" target="_blank" rel="noopener">فتح Google Analytics ↗</a></div>' +
            '</div>';

        html += '<div class="card"><div class="section-title">الأسئلة الشائعة</div>' +
            (s.faq || []).map(function (f, i) {
                return '<div class="card" style="box-shadow:none;margin-bottom:10px;padding:12px">' +
                    '<input type="text" data-path="faq.' + i + '.q" value="' + esc(f.q) + '" placeholder="السؤال">' +
                    '<textarea data-path="faq.' + i + '.a" rows="2" placeholder="الإجابة" style="margin-top:8px">' + esc(f.a) + '</textarea>' +
                    '<button class="btn btn-sm btn-danger" data-action="faq-remove" data-index="' + i + '" style="margin-top:8px">حذف السؤال</button>' +
                    '</div>';
            }).join('') +
            '<button class="btn btn-sm" data-action="faq-add">+ إضافة سؤال</button>' +
            '</div>';

        html += '<div class="card"><div class="section-title">الدفع ورسالة الحجز</div>' +
            '<div class="muted" style="margin-bottom:10px">بيظهر تحت فورم الحجز، وفي رسالة التأكيد، وفي سؤال الدفع.</div>' +
            '<div class="field-row">' +
            field('طريقة الدفع', 'payment.method', s.payment.method, { placeholder: 'فودافون كاش' }) +
            field('رقم الدفع', 'payment.number', s.payment.number, { dir: 'ltr', placeholder: '01030494082' }) +
            '</div>' +
            field('جملة العربون', 'payment.deposit', s.payment.deposit) +
            field('جملة الإلغاء', 'payment.cancel', s.payment.cancel) +
            field('عنوان رسالة النجاح بعد الحجز', 'success.title', s.success.title) +
            field('نص رسالة النجاح', 'success.text', s.success.text) +
            field('رسالة زرار واتساب للاستفسار', 'inquiryMsg', s.inquiryMsg) +
            '</div>';

        html += '<div class="card"><div class="section-title">مدن التحرك في فورم الحجز</div>' +
            s.cities.map(function (c, i) {
                return '<div class="list-row"><input type="text" data-path="cities.' + i + '" value="' + esc(c) + '">' +
                    '<button class="btn btn-sm btn-icon btn-danger" data-action="city-remove" data-index="' + i + '">✕</button></div>';
            }).join('') +
            '<button class="btn btn-sm" data-action="city-add">+ إضافة مدينة</button>' +
            '<div class="muted" style="margin-top:8px">لازم الاسم يطابق اسم العمود في جدول أسعار الرحلة عشان الحساب يشتغل.</div></div>';

        html += '<div class="card"><div class="section-title">ترتيب أقسام الموقع</div>' +
            '<div class="muted" style="margin-bottom:10px">حرك القسم لفوق أو تحت، أو اقفله لو مش عايزه يظهر.</div>' +
            s.sections.map(function (x, i) {
                return '<div class="list-row" style="align-items:center">' +
                    '<label class="switch" style="margin:0;flex:1"><input type="checkbox" data-path="sections.' + i + '.visible"' + (x.visible !== false ? ' checked' : '') + '><span>' + esc(SEC_NAMES[x.id]) + '</span></label>' +
                    '<button class="btn btn-sm btn-icon" data-action="sec-up" data-index="' + i + '"' + (i === 0 ? ' disabled' : '') + '>▲</button>' +
                    '<button class="btn btn-sm btn-icon" data-action="sec-down" data-index="' + i + '"' + (i === s.sections.length - 1 ? ' disabled' : '') + '>▼</button></div>';
            }).join('') + '</div>';

        html += '<div class="card"><div class="section-title">أسفل الصفحة والسوشيال</div>' +
            field('نص الفوتر', 'footer', s.footer) +
            field('لينك فيسبوك (اختياري)', 'social.facebook', s.social.facebook, { dir: 'ltr', placeholder: 'https://facebook.com/...' }) +
            field('لينك إنستجرام (اختياري)', 'social.instagram', s.social.instagram, { dir: 'ltr', placeholder: 'https://instagram.com/...' }) +
            field('لينك تيك توك (اختياري)', 'social.tiktok', s.social.tiktok, { dir: 'ltr', placeholder: 'https://tiktok.com/@...' }) +
            '<div class="muted">اللينك بيظهر في الفوتر بس لو كتبته.</div></div>';

        $('#main').innerHTML = html;
    }

    function renderHelp() {
        $('#main').innerHTML = '<div class="page-head"><div><h2>دليل الاستخدام</h2>' +
            '<div class="muted">كل اللي محتاج تعرفه في صفحة واحدة.</div></div></div>' +
            '<div class="card guide">' +
            '<h3>1. إزاي تنشر رحلة جديدة؟</h3>' +
            '<ol>' +
            '<li>من تاب <b>الرحلات</b> دوس <b>+ إضافة رحلة</b>.</li>' +
            '<li>اكتب اسم الرحلة، التواريخ، السعر، وارفع صورة.</li>' +
            '<li>احفظ الرحلة، وبعدها دوس <b>نشر التغييرات</b> فوق.</li>' +
            '<li>استنى دقيقة تقريبًا، وبعدها افتح الموقع هتلاقي الرحلة ظهرت.</li>' +
            '</ol>' +
            '<h3>2. الفرق بين "حفظ" و"نشر"</h3>' +
            '<p class="muted">الحفظ بيخلي التعديل في اللوحة بس. النشر هو اللي بيوصّل التعديل للموقع. عشان كده زرار <b>نشر التغييرات</b> بيفضل منور لحد ما تنشر.</p>' +
            '<h3>3. إيقاف رحلة بدل حذفها</h3>' +
            '<p class="muted">لو الرحلة خلصت، دوس <b>إيقاف</b>. هتختفي من الموقع فورًا بعد النشر، وتفضل محفوظة عندك لو حبيت ترجعلها.</p>' +
            '<h3>4. الرحلة المميزة</h3>' +
            '<p class="muted">الرحلة المميزة هي اللي بتظهر تحتها كل التفاصيل (البرنامج، جدول الأسعار، مواعيد التحرك). خليها دايمًا على الرحلة الجاية.</p>' +
            '<h3>5. الصور</h3>' +
            '<p class="muted">ارفع صور من الموبايل عادي، النظام بيصغرها تلقائيًا. الأفضل صورة أفقية واضحة للرحلة.</p>' +
            '<h3>6. إحصائيات الزيارات</h3>' +
            '<p class="muted">من تاب <b>إعدادات الموقع</b> بتلاقي الـ Measurement ID. لو ضفت واحد جديد من Google Analytics، الصقه هناك وانشر. الأرقام بتظهر في موقع Google Analytics نفسه.</p>' +
            '<h3>7. نسخة احتياطية</h3>' +
            '<p class="muted">دوس <b>نسخ احتياطي</b> في إعدادات الموقع بينزلك ملف فيه كل محتوى الموقع على جهازك. اعملها كل فترة.</p>' +
            '<h3>8. لو التوكن بطل يشتغل</h3>' +
            '<p class="muted">اللوجين بيتعمل بتوكن GitHub. لو ظهرت رسالة إن التوكن مش شغال، اعمل توكن جديد من إعدادات GitHub بنفس الخطوات (Contents: Read and write) وادخل بيه من جديد.</p>' +
            '</div>';
    }

    // ---------------------------------------------------------------- backup
    function backup() {
        var payload = {
            exportedAt: new Date().toISOString(),
            site: state.site,
            trips: state.trips
        };
        var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'haidy-travel-backup-' + new Date().toISOString().slice(0, 10) + '.json';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
        toast('النسخة الاحتياطية نزلت', 'ok');
    }

    // ---------------------------------------------------------------- icons
    function iconPlus() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>'; }
    function iconGear() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/></svg>'; }
    function iconChart() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>'; }
    function iconGlobe() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 3 2.5 15 0 18M12 3c-2.5 3-2.5 15 0 18"/></svg>'; }

    // ---------------------------------------------------------------- events
    document.addEventListener('input', function (e) {
        var el = e.target;
        if (!el || !el.getAttribute) return;
        var path = el.getAttribute('data-path');
        if (!path) return;
        var isEditor = !!state.editing && !!$('#editor-modal');
        var target = isEditor ? state.editing : state.site;
        if (!target) return;
        if (path === 'statusActive') {
            if (isEditor) state.editing.status = el.checked ? 'active' : 'paused';
            return;
        }
        var val;
        if (el.type === 'checkbox') val = el.checked;
        else if (el.type === 'number') val = el.value === '' ? '' : Number(el.value);
        else if (el.type === 'datetime-local') val = localToIso(el.value);
        else val = el.value;
        setPath(target, path, val);
        if (isEditor) return; // editor changes commit on save
        markDirty();
    });

    document.addEventListener('change', function (e) {
        var el = e.target;
        if (!el || !el.getAttribute) return;
        var path = el.getAttribute('data-path');
        if (!path || path === 'statusActive') return;
        var isEditor = !!state.editing && !!$('#editor-modal');
        var target = isEditor ? state.editing : state.site;
        if (!target) return;
        var val = el.type === 'checkbox' ? el.checked : (el.type === 'datetime-local' ? localToIso(el.value) : el.value);
        setPath(target, path, val);
        if (!isEditor) markDirty();
    });

    document.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('[data-action]') : null;
        if (!btn) return;
        var action = btn.getAttribute('data-action');
        var index = Number(btn.getAttribute('data-index'));
        var listPath = btn.getAttribute('data-list');
        var t = state.editing;

        function addTo(listPathName, value) {
            var parts = listPathName.split('.');
            var cur = state.editing;
            for (var i = 0; i < parts.length; i++) cur = cur[parts[i]];
            if (!Array.isArray(cur)) return;
            cur.push(value);
            renderEditor();
        }

        switch (action) {
            case 'new-trip': openEditor(-1); break;
            case 'go-settings': state.tab = 'settings'; render(); break;
            case 'go-trips': state.tab = 'trips'; render(); break;
            case 'edit-trip': openEditor(index); break;
            case 'editor-cancel': state.editing = null; state.editingIndex = -1; closeModal(); break;
            case 'editor-save': saveEditor(); break;
            case 'delete-trip':
                if (confirm('تحذف "' + (tripsList()[index].title || '') + '" نهائي؟')) {
                    tripsList().splice(index, 1);
                    markDirty(); render();
                }
                break;
            case 'duplicate-trip':
                var copy = JSON.parse(JSON.stringify(tripsList()[index]));
                copy.id = 'trip-' + Date.now().toString(36);
                copy.title = (copy.title || '') + ' (نسخة)';
                copy.featured = false;
                tripsList().splice(index + 1, 0, copy);
                markDirty(); render();
                toast('تم نسخ الرحلة', 'ok');
                break;
            case 'toggle-trip':
                var tr = tripsList()[index];
                tr.status = tr.status === 'paused' ? 'active' : 'paused';
                markDirty(); render();
                break;
            case 'move-up':
                if (index > 0) {
                    var arr = tripsList();
                    var tmp = arr[index - 1]; arr[index - 1] = arr[index]; arr[index] = tmp;
                    markDirty(); render();
                }
                break;
            case 'move-down':
                if (index < tripsList().length - 1) {
                    var arr2 = tripsList();
                    var tmp2 = arr2[index + 1]; arr2[index + 1] = arr2[index]; arr2[index] = tmp2;
                    markDirty(); render();
                }
                break;
            case 'list-add':
                addTo(listPath, '');
                break;
            case 'list-remove': {
                var parts = listPath.split('.');
                var cur = state.editing;
                for (var i = 0; i < parts.length; i++) cur = cur[parts[i]];
                if (Array.isArray(cur)) { cur.splice(index, 1); renderEditor(); }
                break;
            }
            case 'pick-main-photo':
                pickImage(function (path) { state.editing.photo = path; renderEditor(); });
                break;
            case 'gallery-add':
                pickImage(function (path) {
                    if (!Array.isArray(state.editing.photos)) state.editing.photos = [];
                    state.editing.photos.push({ src: path, alt: '' });
                    renderEditor();
                });
                break;
            case 'gallery-remove':
                state.editing.photos.splice(index, 1);
                renderEditor();
                break;
            case 'price-row-add':
                if (!Array.isArray(state.editing.priceTable.rows)) state.editing.priceTable.rows = [];
                state.editing.priceTable.rows.push({
                    room: '',
                    prices: state.editing.priceTable.columns.map(function () { return ''; })
                });
                renderEditor();
                break;
            case 'price-row-remove':
                state.editing.priceTable.rows.splice(index, 1);
                renderEditor();
                break;
            case 'pickup-add':
                if (!Array.isArray(state.editing.pickup)) state.editing.pickup = [];
                state.editing.pickup.push({ city: '', text: '' });
                renderEditor();
                break;
            case 'pickup-remove':
                state.editing.pickup.splice(index, 1);
                renderEditor();
                break;
            case 'pick-hero-image':
                pickImage(function (path) { state.site.heroImage = path; markDirty(); renderSettings(); });
                break;
            case 'review-add':
                state.site.reviews.push({ quote: '', name: '' });
                markDirty(); renderSettings();
                break;
            case 'review-remove':
                state.site.reviews.splice(index, 1);
                markDirty(); renderSettings();
                break;
            case 'faq-add':
                state.site.faq.push({ q: '', a: '' });
                markDirty(); renderSettings();
                break;
            case 'faq-remove':
                state.site.faq.splice(index, 1);
                markDirty(); renderSettings();
                break;
            case 'stat-add':
                state.site.stats.push({ num: '', label: '' });
                markDirty(); renderSettings();
                break;
            case 'stat-remove':
                state.site.stats.splice(index, 1);
                markDirty(); renderSettings();
                break;
            case 'city-add': state.site.cities.push(''); markDirty(); renderSettings(); break;
            case 'city-remove': state.site.cities.splice(index, 1); markDirty(); renderSettings(); break;
            case 'sec-up': case 'sec-down': {
                var j = action === 'sec-up' ? index - 1 : index + 1, arr = state.site.sections;
                if (j >= 0 && j < arr.length) { var tmp = arr[index]; arr[index] = arr[j]; arr[j] = tmp; markDirty(); renderSettings(); }
                break;
            }
            case 'backup':
                backup();
                break;
            default: break;
        }
    });

    document.addEventListener('click', function (e) {
        var nav = e.target.closest ? e.target.closest('.nav-item') : null;
        if (nav && nav.dataset.tab) { state.tab = nav.dataset.tab; render(); }
    });

    // trips search/filter (delegated, keeps focus)
    document.addEventListener('input', function (e) {
        if (e.target && e.target.id === 'trip-search') {
            state.search = e.target.value;
            var pos = e.target.selectionStart;
            renderTrips();
            var el = $('#trip-search');
            if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (err) {} }
        }
    });
    document.addEventListener('change', function (e) {
        if (e.target && e.target.id === 'trip-filter') { state.filter = e.target.value; renderTrips(); }
    });

    // ---------------------------------------------------------------- boot
    function startApp() {
        $('#login').hidden = true;
        $('#app').hidden = false;
        $('#conn-text').textContent = OWNER + '/' + REPO;
        render();
    }

    function doLogin(token) {
        state.token = token;
        busy(true, 'بنتأكد من التوكن وبنحمّل المحتوى...');
        $('#login-error').hidden = true;
        return gh('/repos/' + OWNER + '/' + REPO)
            .then(function () { return loadAll(); })
            .then(function () {
                localStorage.setItem(LS_TOKEN, token);
                busy(false);
                startApp();
            })
            .catch(function (err) {
                busy(false);
                state.token = '';
                var msg = 'التوكن مش مظبوط أو مش معاه صلاحية على المستودع.';
                if (err && err.status === 404) msg = 'التوكن مش شايف المستودع. اتأكد إنك مختار ' + OWNER + '/' + REPO + ' في صلاحيات التوكن.';
                if (err && err.status === 401) msg = 'التوكن غلط أو منتهي. جرب توكن جديد.';
                var box = $('#login-error');
                box.textContent = msg;
                box.hidden = false;
            });
    }

    $('#login-form').addEventListener('submit', function (e) {
        e.preventDefault();
        var val = $('#token-input').value.trim();
        if (!val) return;
        doLogin(val);
    });

    $('#publish-btn').addEventListener('click', publish);

    $('#logout-btn').addEventListener('click', function () {
        if (state.dirty || Object.keys(state.pending).length) {
            if (!confirm('فيه تغييرات لسه منشرهاش. تخرج وتضيع؟')) return;
        }
        localStorage.removeItem(LS_TOKEN);
        location.reload();
    });

    var saved = localStorage.getItem(LS_TOKEN);
    if (saved) doLogin(saved);
})();
