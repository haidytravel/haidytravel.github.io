/* Haidy Travel - site rendering. Content comes from data/site.json + data/trips.json */
(function () {
    'use strict';

    var DEFAULT_SITE = {
        brand: 'HAIDY TRAVEL',
        heroTitle: 'استمتع بأفضل الرحلات بأقل الأسعار',
        heroSub: 'رحلات يومية وليلة من القاهرة واسكندرية والمنصورة، والحجز ضغطة واحدة على واتساب.',
        heroImage: 'photos/ps-gull.jpg',
        phoneDisplay: '01030494082',
        phoneIntl: '201030494082',
        waMessage: 'أهلاً بيك في Haidy Travel 🌹 عايز أحجز رحلة.\nعدد الأفراد:\nمحافظتي:',
        groupLink: 'https://chat.whatsapp.com/Fs1ZfiKoRcb224cXs0ey6A',
        stats: [],
        reviews: [],
        faq: []
    };

    function esc(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function $(id) { return document.getElementById(id); }

    function waLink(site, extra) {
        var text = extra || site.waMessage || '';
        return 'https://wa.me/' + encodeURIComponent(site.phoneIntl || '') + '?text=' + encodeURIComponent(text);
    }

    function renderSite(site) {
        document.title = site.pageTitle || (site.brand + ' - رحلات');
        var brandEls = document.querySelectorAll('.ht-brand');
        for (var i = 0; i < brandEls.length; i++) brandEls[i].innerHTML = esc(site.brand).replace(/ /g, '&nbsp;');
        if ($('hero-title')) $('hero-title').textContent = site.heroTitle || DEFAULT_SITE.heroTitle;
        if ($('hero-sub')) $('hero-sub').textContent = site.heroSub || DEFAULT_SITE.heroSub;
        if ($('ht-hero') && site.heroImage) {
            $('ht-hero').style.backgroundImage =
                "linear-gradient(180deg, rgba(15,23,42,0.25) 0%, rgba(15,23,42,0.72) 100%), url('" +
                site.heroImage.replace(/'/g, "\\'") + "')";
        }
        var heroCta = $('hero-cta'); if (heroCta) heroCta.href = waLink(site);
        var finalCta = $('final-cta'); if (finalCta) finalCta.href = waLink(site);
        var float = $('wa-float'); if (float) float.href = waLink(site);
        var group = $('group-link');
        if (group) { if (site.groupLink) { group.href = site.groupLink; group.hidden = false; } else { group.hidden = true; } }
        ['final-phone', 'footer-phone'].forEach(function (id) { if ($(id)) $(id).textContent = site.phoneDisplay || ''; });
        if ($('footer-brand')) $('footer-brand').textContent = site.brand || '';
        if ($('footer-year')) $('footer-year').textContent = new Date().getFullYear();

        var statsBox = $('ht-stats');
        if (statsBox) {
            statsBox.innerHTML = (site.stats || []).map(function (s) {
                return '<div class="ht-stat"><span class="ht-stat-num">' + esc(s.num) + '</span>' +
                    '<span class="ht-stat-label">' + esc(s.label) + '</span></div>';
            }).join('');
        }

        var reviewsBox = $('ht-reviews');
        var reviewsSection = $('reviews-section');
        if (reviewsBox) {
            var reviews = site.reviews || [];
            if (reviewsSection) reviewsSection.hidden = reviews.length === 0;
            reviewsBox.innerHTML = reviews.map(function (r) {
                return '<div class="ht-review"><span class="ht-review-quote">"' + esc(r.quote) + '"</span>' +
                    '<span class="ht-review-name">' + esc(r.name) + '</span></div>';
            }).join('');
        }

        var faqBox = $('ht-faq');
        var faqSection = $('faq-section');
        if (faqBox) {
            var faq = site.faq || [];
            if (faqSection) faqSection.hidden = faq.length === 0;
            faqBox.innerHTML = faq.map(function (f) {
                return '<div class="ht-row"><span class="ht-row-q">' + esc(f.q) + '</span>' +
                    '<span class="ht-row-a">' + esc(f.a) + '</span></div>';
            }).join('');
        }
    }

    function activeTrips(data) {
        return (data.trips || []).filter(function (t) { return t.status !== 'paused'; });
    }

    function tripWaText(site, trip) {
        var base = site.waMessage || 'أهلاً بيك في Haidy Travel 🌹 عايز أحجز رحلة.';
        var head = 'عايز أحجز رحلة ' + (trip.title || '');
        if (trip.dates) head += ' (' + trip.dates + ')';
        return head + '.\n' + base.split('\n').slice(1).join('\n');
    }

    function renderTrips(site, data) {
        var grid = $('trip-grid');
        if (!grid) return;
        var trips = activeTrips(data);
        var empty = $('trips-empty');
        if (empty) empty.hidden = trips.length > 0;
        grid.innerHTML = trips.map(function (trip) {
            var price = trip.priceLabel || (trip.priceFrom ? 'من ' + trip.priceFrom + ' جنيه' : '');
            return '<div class="ht-trip-card">' +
                '<div class="ht-trip-photo-wrap">' +
                (trip.photo ? '<img class="ht-trip-photo" src="' + esc(trip.photo) + '" alt="' + esc(trip.photoAlt || trip.title) + '" loading="lazy">' : '') +
                (trip.badge ? '<span class="ht-trip-badge">' + esc(trip.badge) + '</span>' : '') +
                '</div>' +
                '<div class="ht-trip-body">' +
                '<span class="ht-trip-name">' + esc(trip.title) + '</span>' +
                '<span class="ht-trip-meta">' + [trip.dates, trip.summary].filter(Boolean).map(esc).join(' · ') + '</span>' +
                (price ? '<span class="ht-trip-price">' + esc(price) + '</span>' : '') +
                '<a class="ht-btn3d ht-btn3d-sm" href="' + esc(waLink(site, tripWaText(site, trip))) + '" target="_blank" rel="noopener noreferrer">احجز ' + esc((trip.title || '').split(' ')[0]) + ' على واتساب</a>' +
                '</div></div>';
        }).join('');
    }

    function renderDetail(site, data) {
        var box = $('trip-detail');
        if (!box) return;
        var trips = activeTrips(data);
        var featured = trips.filter(function (t) { return t.featured; })[0];
        if (!featured) { box.innerHTML = ''; return; }

        var html = '';
        var hasDetail = (featured.photos || []).length || featured.description ||
            (featured.program || []).length || (featured.priceTable && (featured.priceTable.rows || []).length) ||
            (featured.pickup || []).length || (featured.includes || []).length;

        if ((featured.photos || []).length) {
            html += '<div class="ht-reveal"><div class="ht-group"><h2 class="ht-group-heading">رحلة ' + esc(featured.title) + ' بالتفصيل</h2>' +
                '<div class="ht-strip">' + featured.photos.map(function (p) {
                    return '<img src="' + esc(p.src || p) + '" alt="' + esc(p.alt || '') + '" loading="lazy">';
                }).join('') + '</div>' +
                (featured.description ? '<p class="ht-text">' + esc(featured.description) + '</p>' : '') +
                '</div></div>';
        } else if (featured.description) {
            html += '<div class="ht-reveal"><div class="ht-group"><h2 class="ht-group-heading">رحلة ' + esc(featured.title) + ' بالتفصيل</h2>' +
                '<p class="ht-text">' + esc(featured.description) + '</p></div></div>';
        }

        if ((featured.program || []).length) {
            html += '<div class="ht-reveal"><div class="ht-group"><div class="ht-group-label">برنامج الرحلة</div>' +
                '<ol class="ht-numlist">' + featured.program.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ol>' +
                '</div></div>';
        }

        var pt = featured.priceTable || {};
        if ((pt.rows || []).length) {
            var cols = pt.columns || [];
            html += '<div class="ht-reveal"><div class="ht-group"><div class="ht-group-label">الأسعار حسب المدينة</div>' +
                '<div class="ht-table-wrap"><table class="ht-table"><tr><th>نوع الغرفة</th>' +
                cols.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr>' +
                pt.rows.map(function (r) {
                    return '<tr><td>' + esc(r.room) + '</td>' + (r.prices || []).map(function (p) { return '<td>' + esc(p) + '</td>'; }).join('') + '</tr>';
                }).join('') + '</table></div>' +
                (featured.priceNote ? '<div class="ht-caption">' + esc(featured.priceNote) + '</div>' : '') +
                (featured.callout && featured.callout.text ?
                    '<div class="ht-callout">' + (featured.callout.title ? '<span class="ht-callout-title">' + esc(featured.callout.title) + '</span>' : '') + esc(featured.callout.text) + '</div>' : '') +
                '</div></div>';
        }

        if ((featured.pickup || []).length) {
            html += '<div class="ht-reveal"><div class="ht-group"><div class="ht-group-label">مواعيد وأماكن التحرك</div><div class="ht-facts">' +
                featured.pickup.map(function (p) {
                    return '<div class="ht-fact"><span class="ht-fact-label">' + esc(p.city) + '</span><span class="ht-fact-value">' + esc(p.text) + '</span></div>';
                }).join('') + '</div></div></div>';
        }

        if ((featured.includes || []).length) {
            html += '<div class="ht-reveal"><div class="ht-group"><div class="ht-group-label">السعر يشمل</div><ul class="ht-bullets">' +
                featured.includes.map(function (i) { return '<li>' + esc(i) + '</li>'; }).join('') + '</ul>' +
                (featured.includesNote ? '<div class="ht-caption">' + esc(featured.includesNote) + '</div>' : '') +
                '</div></div>';
        }

        box.innerHTML = hasDetail ? html : '';
    }

    function startCountdown(data) {
        var box = $('ht-countdown');
        if (!box) return;
        var trips = activeTrips(data).filter(function (t) { return t.startAt; })
            .sort(function (a, b) { return new Date(a.startAt) - new Date(b.startAt); });
        var next = trips.filter(function (t) { return new Date(t.startAt).getTime() > Date.now() - 3600000; })[0];
        if (!next) { box.hidden = true; return; }
        var target = new Date(next.startAt).getTime();
        if (isNaN(target)) { box.hidden = true; return; }
        box.hidden = false;
        if ($('cd-label')) $('cd-label').textContent = 'فاضل على رحلة ' + next.title;
        function tick() {
            var diff = target - Date.now();
            if (diff <= 0) {
                box.innerHTML = '<span class="ht-count-label">رحلة ' + esc(next.title) + ' بدأت، اسألنا على الرحلات الجاية</span>';
                return;
            }
            $('cd-days').textContent = Math.floor(diff / 86400000);
            $('cd-hours').textContent = Math.floor((diff % 86400000) / 3600000);
            $('cd-mins').textContent = Math.floor((diff % 3600000) / 60000);
        }
        tick();
        setInterval(tick, 30000);
    }

    function startReveal() {
        var els = Array.prototype.slice.call(document.querySelectorAll('.ht-reveal'));
        if (!('IntersectionObserver' in window) || els.length === 0) {
            els.forEach(function (el) { el.classList.add('ht-reveal-in'); });
            return;
        }
        els.forEach(function (el) { el.classList.add('ht-reveal-arm'); });
        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) {
                    entry.target.classList.add('ht-reveal-in');
                    io.unobserve(entry.target);
                }
            });
        }, { threshold: 0.08, rootMargin: '0px 0px -6% 0px' });
        els.forEach(function (el) { io.observe(el); });
    }

    function boot() {
        Promise.all([
            fetch('data/site.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).catch(function () { return null; }),
            fetch('data/trips.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).catch(function () { return { trips: [] }; })
        ]).then(function (res) {
            var site = Object.assign({}, DEFAULT_SITE, res[0] || {});
            var data = res[1] || { trips: [] };
            renderSite(site);
            renderTrips(site, data);
            renderDetail(site, data);
            startCountdown(data);
            startReveal();
        }).catch(function () {
            renderSite(DEFAULT_SITE);
            startReveal();
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
