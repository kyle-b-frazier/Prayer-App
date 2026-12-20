function snapshotNow() { return JSON.parse(JSON.stringify(getDB())); }

let toastTimer = null;
function showToast(msg, undoSnap, ms) {
    const t = document.getElementById('toast');
    t.innerHTML = `<span>${esc(msg)}</span>${undoSnap ? '<button id="undoBtn">Undo</button>' : ''}`;
    t.style.display = 'flex';
    if (undoSnap) document.getElementById('undoBtn').onclick = () => {
        t.style.display = 'none';
        replaceDB(undoSnap);
        saveDB(undoSnap);
        refreshAll();
    };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.style.display = 'none'; }, ms || 6000);
}

function commitWithUndo(db, snap, msg) {
    saveDB(db);
    showToast(msg, snap);
}

function refreshAll() { renderCurrent(); }

function esc(t) {
    return String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// The date being looked at on Today (YYYY-MM-DD) and its weekday name.
let selDate = dateKey(new Date());
let currentDay = weekDays[wdIndex(new Date())];
let currentView = 'today';

let draggedItem = null;

function initDragAndTouchEvents(el, dayKey) {
    el.addEventListener('dragstart', () => { draggedItem = el; setTimeout(() => el.classList.add('dragging'), 0); });
    el.addEventListener('dragend', () => { el.classList.remove('dragging'); saveOrder(el.closest('.drag-container')); draggedItem = null; });

    const handle = el.querySelector('.drag-handle');
    handle.addEventListener('touchstart', (e) => { draggedItem = el; el.classList.add('dragging'); }, {passive: true});

    handle.addEventListener('touchmove', (e) => {
        const touch = e.touches[0];
        const target = document.elementFromPoint(touch.clientX, touch.clientY);
        const container = el.closest('.drag-container');
        const overItem = target ? target.closest('.prayer-item') : null;

        if (overItem && overItem !== el && overItem.closest('.drag-container') === container) {
            e.preventDefault();
            const rect = overItem.getBoundingClientRect();
            const next = touch.clientY > rect.top + rect.height / 2;
            container.insertBefore(el, next ? overItem.nextSibling : overItem);
        }
    }, {passive: false});

    handle.addEventListener('touchend', () => { el.classList.remove('dragging'); saveOrder(el.closest('.drag-container')); draggedItem = null; });
}

document.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (!draggedItem) return;
    const container = draggedItem.closest('.drag-container');
    const overItem = e.target.closest('.prayer-item');
    if (overItem && overItem !== draggedItem && overItem.closest('.drag-container') === container) {
        const rect = overItem.getBoundingClientRect();
        const next = e.clientY > rect.top + rect.height / 2;
        container.insertBefore(draggedItem, next ? overItem.nextSibling : overItem);
    }
});

function saveOrder(container) {
    if (!container) return;
    const listKey = container.dataset.key;
    const children = [...container.querySelectorAll('.prayer-item')];
    const db = getDB();
    const newOrder = children.map(c => JSON.parse(c.dataset.raw));

    if (listKey === 'everyday') {
        db.everyday = newOrder;
    } else {
        const isSpecialSection = children[0]?.classList.contains('is-special-item');
        if (isSpecialSection) {
            const nonSpecial = db[currentDay].filter(p => !p.isSpecial);
            db[currentDay] = [...newOrder, ...nonSpecial];
        } else {
            const specials = db[currentDay].filter(p => p.isSpecial);
            db[currentDay] = [...specials, ...newOrder];
        }
    }
    saveDB(db);
}

function showModal(msg, buttons, showInput = false, prefillValue = '') {
    const overlay = document.getElementById('modalOverlay');
    document.getElementById('modalMsg').innerText = msg;
    const container = document.getElementById('modalButtons');
    const inputContainer = document.getElementById('modalInputContainer');
    inputContainer.innerHTML = showInput ? `<input type="text" id="modalField" style="width:100%; padding:12px; margin-bottom:15px; border-radius:8px; border:2px solid var(--sand); font-family: 'Cormorant Garamond', serif; font-size: 1.2rem; outline:none;" placeholder="...">` : '';
    if (showInput) document.getElementById('modalField').value = prefillValue;
    container.innerHTML = '';
    buttons.forEach(b => {
        const btn = document.createElement('button');
        btn.className = 'nav-btn';
        btn.style.background = b.bg || 'var(--sand)';
        btn.style.color = b.color || 'var(--text-color)';
        btn.innerText = b.text;
        btn.onclick = () => {
            const val = showInput ? document.getElementById('modalField').value.trim() : null;
            overlay.style.display = 'none';
            b.action(val);
        };
        container.appendChild(btn);
    });
    overlay.style.display = 'flex';
}

const ICONS = {
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    left: '<path d="M15 18l-6-6 6-6"/>',
    right: '<path d="M9 18l6-6-6-6"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    repeat: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v4h-4"/>',
    scale: '<path d="M12 3v18M5 8h14M3 14l2-6 2 6a2 2 0 0 1-4 0zM17 14l2-6 2 6a2 2 0 0 1-4 0z"/>'
};
function svg(name) { return `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`; }

function isTodayKey(k) { return k === dateKey(new Date()); }

function selectDate(k) {
    selDate = k;
    currentDay = weekDays[wdIndex(parseDateKey(k))];
    showView();
}

// Jump to the next date (from today) that falls on the given weekday.
function selectDay(day) {
    const t = new Date();
    selectDate(dateKey(new Date(t.getFullYear(), t.getMonth(), t.getDate() + ((weekDays.indexOf(day) - wdIndex(t) + 7) % 7))));
}

function goToday() { selectDate(dateKey(new Date())); }

function shiftWeek(delta) {
    const d = parseDateKey(selDate);
    selectDate(dateKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta * 7)));
}

const SECTIONS = { today: 'viewSection', month: 'calendarSection', lists: 'listsSection', answered: 'answeredSection' };

function hideExtraSections() {
    Object.values(SECTIONS).forEach(id => { document.getElementById(id).style.display = 'none'; });
}

function showTab(view, arg) {
    currentView = view;
    hideExtraSections();
    document.getElementById(SECTIONS[view]).style.display = 'block';
    document.querySelectorAll('.tab').forEach(b => {
        const on = b.id === 'tab-' + view;
        b.classList.toggle('active', on);
        if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    if (view === 'month' && !calMonth) { const n = new Date(); calMonth = new Date(n.getFullYear(), n.getMonth(), 1); }
    if (view === 'lists') openListId = arg || null;
    window.scrollTo(0, 0);
    renderCurrent();
}

function showView() { showTab('today'); }
function showCalendar() { calSelected = null; showTab('month'); }
function showAnswered() { showTab('answered'); }
function showLists(id) { showTab('lists', id); }

function renderCurrent() {
    renderHeader();
    if (currentView === 'today') renderPrayers();
    else if (currentView === 'month') renderCalendar();
    else if (currentView === 'lists') renderLists();
    else renderAnswered();
}

function renderHeader() {
    const kicker = document.getElementById('headKicker');
    const title = document.getElementById('headTitle');
    const actions = document.getElementById('headActions');
    const gear = `<button type="button" class="round-btn" onclick="openSettings()" aria-label="Settings">${svg('gear')}</button>`;
    const strip = document.getElementById('weekStrip');
    strip.innerHTML = '';
    if (currentView === 'today') {
        const d = viewedDate();
        const otherYear = d.getFullYear() !== new Date().getFullYear();
        kicker.innerText = (isTodayKey(selDate) ? 'Today · ' : '') + d.toLocaleDateString(undefined, { weekday: 'long' }) + (otherYear ? ' · ' + d.getFullYear() : '');
        title.innerText = d.toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
        actions.innerHTML = (isTodayKey(selDate) ? '' : `<button type="button" class="pill-btn" onclick="goToday()">Today</button>`) + gear;
        renderWeekStrip();
    } else if (currentView === 'month') {
        kicker.innerText = 'Month';
        title.innerText = calMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
        actions.innerHTML = `<button type="button" class="round-btn" onclick="calNav(-1)" aria-label="Previous month">${svg('left')}</button>` +
            `<button type="button" class="round-btn" onclick="calNav(1)" aria-label="Next month">${svg('right')}</button>`;
    } else {
        kicker.innerText = '';
        title.innerText = currentView === 'lists' ? 'Prayer lists' : 'Answered';
        actions.innerHTML = gear;
    }
}

// The Monday-to-Sunday week around the selected date, with a bar for how full each day is.
// The weeks before and after sit just off each side, so a swipe pulls the next one in under your finger.
function renderWeekStrip() {
    const db = getDB();
    const sel = parseDateKey(selDate);
    const mon = new Date(sel.getFullYear(), sel.getMonth(), sel.getDate() - wdIndex(sel));
    const weeks = [-1, 0, 1].map(w => weekDays.map((_, i) => new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 7 * w + i)));
    const loads = weeks.map(days => days.map(d => dayLoad(db, d)));
    const max = Math.max(1, ...loads[1]);
    const week = (days, w) => `<div class="wk-week" ${w !== 1 ? 'aria-hidden="true"' : ''}>` + days.map((d, i) => {
        const k = dateKey(d);
        return `<button type="button" class="wk-day ${k === selDate ? 'sel' : ''} ${isTodayKey(k) ? 'today' : ''}" onclick="selectDate('${k}')" ${w !== 1 ? 'tabindex="-1"' : ''}
            aria-label="${esc(d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }))}, ${loads[w][i]} prayers" ${k === selDate ? 'aria-current="date"' : ''}>
            <span class="dow">${esc(d.toLocaleDateString(undefined, { weekday: 'short' }))}</span>
            <span class="num">${d.getDate()}</span>
            <span class="bar" style="width:${Math.round(6 + 20 * Math.min(1, loads[w][i] / max))}px"></span>
        </button>`;
    }).join('') + `</div>`;
    document.getElementById('weekStrip').innerHTML =
        `<button type="button" class="week-nav" onclick="slideWeek(-1)" aria-label="Previous week">${svg('left')}</button>` +
        `<div class="wk-viewport"><div class="wk-days" id="wkDays">${weeks.map(week).join('')}</div></div>` +
        `<button type="button" class="week-nav" onclick="slideWeek(1)" aria-label="Next week">${svg('right')}</button>`;
    swipeWeek(document.getElementById('wkDays'));
}

// Slide the strip a week (the arrows use this too), then redraw around the new week.
function slideWeek(dir) {
    const row = document.getElementById('wkDays');
    if (!row) return shiftWeek(dir);
    row.style.transition = 'transform 0.2s ease-out';
    row.style.transform = `translateX(${-100 / 3 * (1 + dir)}%)`;
    setTimeout(() => shiftWeek(dir), 190);
}

function swipeWeek(row) {
    let x0 = null, y0 = 0, dx = 0, horiz = null, id = null;
    const at = px => `translateX(calc(${-100 / 3}% + ${px}px))`;
    const end = () => {
        if (x0 === null) return;
        x0 = null;
        if (!horiz) return;
        const w = row.parentElement.offsetWidth || 1;
        if (Math.abs(dx) > Math.min(60, w * 0.18)) slideWeek(dx < 0 ? 1 : -1);
        else { row.style.transition = 'transform 0.18s ease-out'; row.style.transform = ''; }
        // A swipe isn't a tap: swallow the click that follows it.
        const swallow = e => { e.stopPropagation(); e.preventDefault(); };
        row.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => row.removeEventListener('click', swallow, { capture: true }), 400);
    };
    row.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button !== 0) return; x0 = e.clientX; y0 = e.clientY; dx = 0; horiz = null; id = e.pointerId; });
    row.addEventListener('pointermove', e => {
        if (x0 === null || e.pointerId !== id) return;
        dx = e.clientX - x0;
        const dy = e.clientY - y0;
        if (horiz === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
            horiz = Math.abs(dx) > Math.abs(dy);
            if (!horiz) { x0 = null; return; }
            try { row.setPointerCapture(id); } catch (err) {}
        }
        if (horiz) { row.style.transition = 'none'; row.style.transform = at(dx); }
    });
    row.addEventListener('pointerup', end);
    row.addEventListener('pointercancel', end);
}

function openSettings() { document.getElementById('settingsOverlay').style.display = 'flex'; }
function closeSettings() { document.getElementById('settingsOverlay').style.display = 'none'; }

// Fill in spread dates for the viewed month and drop finished one-offs.
function ensureSpreadAssignments(db, viewDate) {
    const mk = monthKey(viewDate);
    const nowKey = monthKey(new Date());
    let changed = false;
    const before = db.monthly.length;
    const todayKey = dateKey(new Date());
    db.monthly = db.monthly.filter(m => {
        if (m.rule.type === 'dates') return m.rule.dates.some(k => k >= todayKey);
        if (m.rule.end && m.rule.end < todayKey) return false;
        if (EXTRA_TYPES.includes(m.rule.type)) return true;
        if (m.rule.type === 'date') return m.rule.yearly || m.rule.date >= todayKey;
        if (m.rule.type === 'range') return (m.rule.end || m.rule.start) >= todayKey;
        if (m.rule.recurring !== false && (m.rule.type !== 'spread' || m.rule.recurring)) return true;
        return !m.month || m.month >= nowKey;
    });
    if (db.monthly.length !== before) changed = true;
    // Scheduled points remove themselves once they can't come up again.
    ['everyday', ...weekDays, 'monthly'].map(k => db[k] || []).concat(db.lists.map(l => l.names)).forEach(arr => arr.forEach(p => {
        if (p.boost && pointExpired({ sched: p.boost }, todayKey)) { delete p.boost; changed = true; }   // a season of extra prayer that's over
        if (!p.subs || !p.subs.some(s => pointExpired(s, todayKey))) return;
        p.subs = p.subs.filter(s => !pointExpired(s, todayKey));
        changed = true;
    }));
    db.monthly.forEach(m => {
        if (m.rule.type !== 'spread') return;
        const applies = m.rule.recurring ? true : m.month === mk;
        if (!applies || (m.assigned && m.assigned[mk])) return;
        assignSpread(db, m, viewDate.getFullYear(), viewDate.getMonth(), 1);
        changed = true;
    });
    // Prayer lists: spread each list over the month the first time it is looked at.
    const oldest = monthKey(new Date(new Date().getFullYear(), new Date().getMonth() - 2, 1));
    db.lists.forEach(l => {
        if (l.names.some(n => nameCadence(l, n) === 'week' && n.wd === undefined)) { assignWeekly(db, l, false); changed = true; }
        if (!listHasMonthly(l)) return;
        l.assigned = l.assigned || {};
        Object.keys(l.assigned).forEach(k => { if (k < oldest) { delete l.assigned[k]; changed = true; } });
        if (mk < nowKey || l.assigned[mk] || mk < (l.start || '').slice(0, 7)) return;
        assignList(db, l, viewDate.getFullYear(), viewDate.getMonth(), mk === nowKey ? new Date().getDate() : 1);
        changed = true;
    });
    if (changed) saveDB(db);
}

function viewedDate() { return parseDateKey(selDate); }

// ---- Adding from a link (used by Siri Shortcuts) ----
// ?add=Sam%27s%20surgery            a "just for today" prayer (&date=YYYY-MM-DD for another day)
// ?point=New%20job&for=Tom&days=14  a point on a person, bringing them up every day for 14 days
//                                   (days=1: today only; no days: whenever they come up)
// It waits (in localStorage, so a sign-in can happen first) until your prayers have loaded, then is added once.
(function takeAddFromLink() {
    const q = new URLSearchParams(location.search);
    // Names are read loosely ("Days", " days", "when"), and a link whose & were encoded twice is unpacked.
    const params = {};
    const seen = [];
    const take = (k, v) => { k = k.toLowerCase().replace(/[^a-z]/g, ''); seen.push(v && v.trim() ? k : k + ' (empty)'); if (v && !params[k]) params[k] = v; };
    q.forEach((v, k) => {
        if (/[&?](for|days|when|point)=/i.test(v)) { const [head, ...rest] = v.split(/[&?](?=(?:for|days|when|point)=)/i); take(k, head); new URLSearchParams(rest.join('&')).forEach((v2, k2) => take(k2, v2)); }
        else take(k, v);
    });
    const text = (params.add || params.point || '').trim();
    if (!text) return;
    const pending = { text: text.slice(0, 500), at: Date.now() };
    if (params.point) Object.assign(pending, { kind: 'point', who: (params.for || params.who || '').trim().slice(0, 120),
        when: (params.when || params.days || params.day || params.time || params.how || params.howlong || '').trim().slice(0, 120),
        sent: seen.join(', ') });
    else pending.date = /^\d{4}-\d{2}-\d{2}$/.test(q.get('date') || '') ? q.get('date') : dateKey(new Date());
    try { localStorage.setItem('pendingAdd', JSON.stringify(pending)); } catch (e) {}
    history.replaceState(null, '', location.pathname + location.hash);   // so a reload doesn't add it again
})();

// ---- Finding a person by a spoken name ("Tom Malcolm" → Tom Malkemes) ----
const NAME_FILLER = new Set(['and', 'the', 'family', 'pastor', 'mr', 'mrs', 'ms', 'dr', 'for', 'to', 'of']);
function nameTokens(t) {
    return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[’']s\b/g, '')
        .replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w && !NAME_FILLER.has(w));
}
function lev(a, b) {
    const row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        let prev = row[0]; row[0] = i;
        for (let j = 1; j <= b.length; j++) {
            const cur = row[j];
            row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
            prev = cur;
        }
    }
    return row[b.length];
}
function wordSim(a, b) {
    if (a === b) return 1;
    if (a.length >= 3 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a))) return 0.9;
    return 1 - lev(a, b) / Math.max(a.length, b.length);
}
// Everyone and everything you pray for, with where it lives: [{ text, where, key, p, list?, group? }].
function prayerTargets(db) {
    const out = [], groups = new Set();
    db.everyday.forEach(p => out.push({ text: p.text, where: 'Every day', key: 'everyday', p }));
    weekDays.forEach(d => db[d].forEach(p => {
        if (p.isSpecial && p.groupId) { if (groups.has(p.groupId)) return; groups.add(p.groupId); out.push({ text: p.text, where: 'Several days a week', key: d, p, group: p.groupId }); }
        else out.push({ text: p.text, where: d + 's', key: d, p });
    }));
    db.monthly.forEach(m => out.push({ text: m.text, where: describeRule(m), key: 'monthly', p: m }));
    db.lists.forEach(l => l.names.forEach(n => out.push({ text: n.text, where: nameLabel(l, n), key: 'list', p: n, list: l })));
    return out;
}
function matchPeople(db, who) {
    const q = nameTokens(who);
    if (!q.length) return [];
    return prayerTargets(db).map(t => {
        const c = nameTokens(t.text);
        if (!c.length) return null;
        const best = q.map(w => Math.max(...c.map(x => wordSim(w, x))));
        const covered = c.filter(x => q.some(w => wordSim(w, x) >= 0.7)).length / c.length;
        return Object.assign({ score: best.reduce((a, b) => a + b, 0) / q.length * (0.85 + 0.15 * covered) }, t);
    }).filter(Boolean).sort((a, b) => b.score - a.score);
}

function addPointTo(db, target, text, w) {
    const today = dateKey(new Date());
    const copies = target.group ? weekDays.flatMap(d => db[d].filter(x => x.groupId === target.group)) : [target.p];
    copies.forEach(p => {
        p.subs = p.subs || [];
        p.subs.push(Object.assign({ id: Date.now() + Math.random(), text, date: today }, w.sched ? { sched: w.sched } : {}));
    });
    return w.sched ? w.label : `whenever ${target.text} comes up`;
}

// A prayer of its own, scheduled by the spoken "when".
function addOwnPrayer(db, text, w) {
    const today = dateKey(new Date()), month = today.slice(0, 7);
    // "Until it's answered" with no one named: an everyday prayer until it's marked answered.
    const r = w.sched || (w.ongoing ? { type: 'daily' } : { type: 'date', date: today, yearly: false });
    const id = Date.now();
    const lasting = r.type === 'days' && !r.start && !r.end;
    if (r.type === 'daily') db.everyday.push({ id, text, subs: [] });
    else if (lasting && r.wds.length === 1) db[weekDays[r.wds[0]]].push({ id, text, subs: [] });
    else if (lasting) r.wds.forEach(i => db[weekDays[i]].push({ id: id + Math.random(), groupId: id, text, subs: [], isSpecial: true }));
    else db.monthly.push({ id, text, subs: [], month, assigned: {}, rule: r.type === 'nth' ? Object.assign({ type: 'nth', occ: r.occ, wds: r.wds, recurring: true }, r.end ? { end: r.end } : {}) : r });
    return w.sched ? w.label : w.ongoing ? 'every day until it’s answered' : 'today';
}

function applyPendingPoint(p) {
    const db = getDB();
    const snap = snapshotNow();   // for Undo on the "Added…" message
    const finish = msg => { selDate = dateKey(new Date()); currentDay = weekDays[wdIndex(new Date())]; showTab('today'); showToast(msg, snap, 10000); };
    let raw = p.when !== undefined ? p.when : String(p.days || '');
    // No "when", but the prayer ends with one ("…that she finds a job next Tuesday"): use that.
    if (!raw.trim()) {
        const words = p.text.split(/\s+/);
        for (let n = Math.min(7, words.length - 1); n >= 1 && !raw; n--) {
            const tail = words.slice(-n).join(' '), r = parseWhen(tail);
            const okOne = n > 1 || /^(tomorrow|(mon|tues|wednes|thurs|fri|satur|sun)days?)$/i.test(tail.replace(/[.!?]$/, ''));
            if (okOne && !r.unknown && r.sched && !/^(a|an|the|and|for|to|of|with|in)$/i.test(words[words.length - n])) { raw = tail; p = Object.assign({}, p, { text: words.slice(0, -n).join(' ').replace(/[\s,;:-]+(on|by|until|for|this|next)?$/i, '').trim() || p.text }); }
        }
    }
    const w = parseWhen(raw);
    // Nothing came through for "when": usually the Shortcut's When answer isn't wired into the link.
    const noWhen = raw.trim() ? '' : ` (no “when” arrived${p.sent ? '; the link had: ' + p.sent : ''})`;
    if (w.unknown) {
        // Couldn't read the "when": ask, with the common answers.
        const retry = v => applyPendingPoint(Object.assign({}, p, { when: v }));
        return showModal(`When should “${p.text}” come up? I didn't understand “${raw}”.`, [
            { text: 'Today', action: () => retry('today') },
            { text: 'Every day for two weeks', action: () => retry('two weeks') },
            { text: 'Every day for a month', action: () => retry('a month') },
            ...(p.who ? [{ text: 'Whenever they come up', action: () => retry('whenever') }] : []),
            { text: 'Cancel', isCancel: true, action: () => {} }
        ]);
    }
    const asOwn = () => {
        const label = addOwnPrayer(db, p.who ? `${p.who}: ${p.text}` : p.text, w);
        saveDB(db);
        finish(`Added, ${label}${noWhen}`);
    };
    const put = t => { const when = addPointTo(db, t, p.text, w); saveDB(db); finish(`Added to ${t.text}, ${when}${noWhen}`); };
    // No one named ("", "nobody", "me", "skip"): it's a prayer of its own, no need to ask.
    if (!p.who || /^(no ?one|nobody|none|no|nothing|skip|me|myself|n\/a)$/i.test(p.who)) { p.who = ''; return asOwn(); }
    const hits = matchPeople(db, p.who);
    const [a, b] = hits;
    // Sure enough: a close match well ahead of the rest, or a fair one far ahead ("Tom Malcolm" → Tom Malkemes).
    const lead = a && (b ? a.score - b.score : 1);
    if (a && ((a.score >= 0.75 && lead >= 0.12) || (a.score >= 0.6 && lead >= 0.2))) return put(a);
    const close = hits.filter(h => h.score >= 0.35).slice(0, 4);
    const who = titleName(p.who);
    showModal(close.length ? `I couldn't find “${p.who}” exactly. Did you mean one of these? (for “${p.text}”)` : `I couldn't find “${p.who}” in your prayers. (for “${p.text}”)`, [
        ...close.map(h => ({ text: `${h.text} · ${h.where}`, action: () => put(h) })),
        { text: `+ Add ${who} as a new person`, bg: 'var(--gold)', color: 'white', action: () => addPersonFlow(who, t => put(t)) },
        { text: 'Add it as its own prayer', action: asOwn },
        { text: 'Cancel', isCancel: true, action: () => {} }
    ]);
}

// "heidi dan" → "Heidi Dan" (leaves "McDonald" and "DeSantis" alone).
function titleName(t) { return String(t || '').trim().replace(/\s+/g, ' ').replace(/(^|[\s-])([a-z])/g, (m, a, c) => a + c.toUpperCase()); }

// Put a new person in a list (and sub-list), then hand them to done(target). Used when Siri names someone new.
function addPersonFlow(who, done) {
    const db = getDB();
    const create = (l, section) => {
        const t = new Date();
        const n = { id: Date.now() + 1, text: who, added: dateKey(t) };
        if (section) n.section = section;
        if (l.cadence === 'each') n.cadence = 'month';
        l.names.push(n);
        assignWeekly(db, l, false);
        if (listHasMonthly(l) && (l.assigned || {})[monthKey(t)]) assignList(db, l, t.getFullYear(), t.getMonth(), t.getDate(), true);
        done({ text: n.text, key: 'list', p: n, list: l });
    };
    const pickSection = l => {
        const secs = listSections(l);
        if (!secs.length) return create(l);
        showModal(`Which part of ${l.name}?`, [
            ...secs.map(sec => ({ text: sec, action: () => create(l, sec) })),
            { text: `Just ${l.name}`, action: () => create(l) },
            { text: 'Cancel', isCancel: true, action: () => {} }
        ]);
    };
    const newList = () => showModal(`Name the new list for ${who}`, [
        { text: 'Create list', bg: 'var(--gold)', color: 'white', action: name => {
            if (!name) return newList();
            const same = db.lists.find(l => l.name.toLowerCase() === name.toLowerCase());
            if (same) return pickSection(same);
            const l = { id: Date.now(), name, cadence: 'each', order: 'balanced', skip: [], start: dateKey(new Date()), assigned: {}, sections: [], names: [] };
            db.lists.push(l);
            create(l);
        } },
        { text: 'Cancel', isCancel: true, action: () => {} }
    ], true, '');
    showModal(`Which list should ${who} go in?`, [
        ...db.lists.map(l => ({ text: l.name, action: () => pickSection(l) })),
        { text: '+ New list…', action: newList },
        { text: 'Cancel', isCancel: true, action: () => {} }
    ]);
}

// Tap a point: change when it comes up (in plain words), change its wording, or delete it.
function findPoint(db, dk, pi, si) {
    const p = dk === 'list' ? db.lists.flatMap(l => l.names).find(x => x.id === pi) : (db[dk] || []).find(x => x.id === pi);
    const s = p && (p.subs || []).find(x => x.id === si);
    if (!s) return null;
    // A prayer on several weekdays keeps a copy of the point on each day; change them together.
    const copies = p.isSpecial && p.groupId
        ? weekDays.map(d => db[d].find(x => x.groupId === p.groupId)).filter(Boolean).flatMap(x => (x.subs || []).filter(y => y.text === s.text))
        : [s];
    return { p, s, copies };
}

function editPoint(dk, pi, si) {
    const found = findPoint(getDB(), dk, pi, si);
    if (!found) return;
    const { s, p } = found;
    showModal(`“${s.text}”\nfor ${p.text}\nComes up: ${s.sched ? describePoint(s.sched) : `whenever ${p.text} comes up`}`, [
        { text: 'Change when', bg: 'var(--gold)', color: 'white', action: () => changePointWhen(dk, pi, si) },
        { text: 'Change wording', action: () => showModal('Change the wording', [
            { text: 'Save', bg: 'var(--gold)', color: 'white', action: val => {
                if (!val) return;
                const db = getDB(), snap = snapshotNow(), f = findPoint(db, dk, pi, si);
                if (!f) return;
                f.copies.forEach(x => { x.text = val; });
                commitWithUndo(db, snap, 'Point updated');
                renderCurrent();
            } },
            { text: 'Cancel', isCancel: true, action: () => {} }
        ], true, s.text) },
        { text: 'Delete point', bg: 'var(--terracotta)', color: 'white', action: () => deleteSub(dk, pi, si) },
        { text: 'Cancel', isCancel: true, action: () => {} }
    ]);
}

function changePointWhen(dk, pi, si, prefill) {
    const cur = findPoint(getDB(), dk, pi, si);
    if (!cur) return;
    const parent = cur.p.text, usual = `Whenever ${parent} comes up`;
    const apply = sched => {
        const db = getDB(), snap = snapshotNow(), f = findPoint(db, dk, pi, si);
        if (!f) return;
        f.copies.forEach(x => { if (sched) x.sched = JSON.parse(JSON.stringify(sched)); else delete x.sched; });
        commitWithUndo(db, snap, sched ? `Now ${describePoint(sched).replace(/^\w/, c => c.toLowerCase())}` : `Now whenever ${parent} comes up`);
        renderCurrent();
    };
    showModal(`When should “${cur.s.text}” come up for ${parent}?`, [
        { text: 'Save', bg: 'var(--gold)', color: 'white', action: val => {
            const w = parseWhen(val || '');
            if (w.unknown) { showToast(`I didn't understand “${val}”. Try “next Tuesday” or “every other Sunday”.`); return changePointWhen(dk, pi, si, val); }
            apply(w.sched);
        } },
        { text: usual, action: () => apply(null) },
        { text: 'Cancel', isCancel: true, action: () => {} }
    ], true, prefill || '');
    // Placeholder and a live reading of what was typed.
    const field = document.getElementById('modalField');
    field.placeholder = 'next Tuesday, every other Sunday, until Easter…';
    field.setAttribute('autocapitalize', 'off');
    const preview = document.createElement('div');
    preview.className = 'when-preview';
    field.after(preview);
    const show = () => {
        const v = field.value.trim();
        if (!v) { preview.textContent = ''; return; }
        const w = parseWhen(v);
        preview.textContent = w.unknown ? 'Not sure what that means yet…' : w.sched ? '→ ' + w.label.replace(/^on /, 'On ').replace(/^\w/, c => c.toUpperCase()) : '→ ' + usual;
        preview.classList.toggle('unsure', !!w.unknown);
    };
    field.addEventListener('input', show);
    show();
    setTimeout(() => field.focus(), 50);
}

// Extra prayer for one person: tap the days on a calendar. They come up on those days as well as their usual turn.
// Extra prayer for one person, on top of their usual turn. Two ways in, which can be mixed:
// repeat on weekdays for a while (tap M–S, then how long), and/or tap single days on the calendar.
// Tapping a repeating day takes just that day out. Saved as n.boost:
//   {type:'days', wds, start, end?, len, plus?, skip?}  when repeating
//   {type:'dates', dates}                                when only single days
const BOOST_LENS = [['2w', '2 wks'], ['1m', '1 mo'], ['3m', '3 mo'], ['6m', '6 mo'], ['on', 'Ongoing']];
function boostEnd(len, fromK) {
    if (len === 'on') return null;
    const d = parseDateKey(fromK);
    if (len === '2w') d.setDate(d.getDate() + 13);
    else { const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + parseInt(len)); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()) - 1); }
    return dateKey(d);
}
function editBoost(listId, nameId) {
    const db0 = getDB();
    const l0 = db0.lists.find(x => x.id === listId), n0 = l0 && l0.names.find(x => x.id === nameId);
    if (!n0) return;
    const todayK = dateKey(new Date());
    const b0 = n0.boost;
    // What's chosen so far: repeating weekdays + how long, single days added, repeating days taken out.
    let wds = new Set(), len = '1m', start = todayK, end = null, lenTouched = false;
    const plus = new Set(), skip = new Set();
    if (b0 && b0.type === 'days') {
        wds = new Set(b0.wds); start = b0.start && b0.start > todayK ? b0.start : todayK; end = b0.end || null;
        len = b0.len || (b0.end ? '1m' : 'on');
        (b0.plus || []).forEach(k => { if (k >= todayK) plus.add(k); });
        (b0.skip || []).forEach(k => { if (k >= todayK) skip.add(k); });
    } else if (b0) {
        if (b0.type === 'dates') b0.dates.forEach(k => { if (k >= todayK) plus.add(k); });
        else for (let i = 0; i < 400; i++) {   // an older "every day until…" season becomes its days
            const d = new Date(); d.setDate(d.getDate() + i);
            if (pointApplies({ sched: b0 }, d)) plus.add(dateKey(d));
        }
    }
    const curEnd = () => lenTouched || !b0 || b0.type !== 'days' ? boostEnd(len, todayK) : end;
    const repeats = k => wds.size && k >= start && (!curEnd() || k <= curEnd()) && wds.has(wdIndex(parseDateKey(k)));
    const build = () => {
        if (wds.size) {
            const r = { type: 'days', wds: [...wds].sort(), start, len };
            const e = curEnd(); if (e) r.end = e;
            const pl = [...plus].filter(k => !repeats(k)).sort(), sk = [...skip].filter(repeats).sort();
            if (pl.length) r.plus = pl;
            if (sk.length) r.skip = sk;
            return r;
        }
        return plus.size ? { type: 'dates', dates: [...plus].sort() } : null;
    };
    const firstPlus = [...plus].sort()[0];
    let month = firstPlus && !wds.size ? parseDateKey(firstPlus) : new Date();
    month = new Date(month.getFullYear(), month.getMonth(), 1);

    const apply = r => {
        const db = getDB(), snap = snapshotNow();
        const n = (db.lists.find(x => x.id === listId) || { names: [] }).names.find(x => x.id === nameId);
        if (!n) return;
        if (r) n.boost = r; else delete n.boost;
        commitWithUndo(db, snap, r ? `${n.text}: extra prayer ${describeExtra(r)}` : `${n.text}: no extra days`);
        renderCurrent();
    };
    showModal(`Extra prayer for ${n0.text}`, [
        { text: 'Save', bg: 'var(--gold)', color: 'white', action: () => apply(build()) },
        ...(b0 ? [{ text: 'Remove all extra days', action: () => apply(null) }] : []),
        { text: 'Cancel', isCancel: true, action: () => {} }
    ]);
    const box = document.getElementById('modalInputContainer');
    const saveBtn = document.querySelector('#modalButtons button');
    const WD = ['M', 'T', 'W', 'T', 'F', 'S', 'S'], WDL = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];
    const draw = () => {
        const y = month.getFullYear(), m = month.getMonth(), dim = new Date(y, m + 1, 0).getDate();
        const lead = wdIndex(new Date(y, m, 1));
        const db = getDB(), l = db.lists.find(x => x.id === listId);
        const usual = new Set();
        for (let d = 1; d <= dim; d++) { const day = new Date(y, m, d); if (listItemsOn(db, day).some(x => x.name.id === nameId)) usual.add(dateKey(day)); }
        let cells = '<span></span>'.repeat(lead);
        for (let d = 1; d <= dim; d++) {
            const k = dateKey(new Date(y, m, d)), past = k < todayK;
            const rep = repeats(k), on = rep ? !skip.has(k) : plus.has(k);
            cells += `<button type="button" class="xcal-day ${on ? 'on' : ''} ${rep ? 'rep' : ''} ${rep && !on ? 'skipped' : ''} ${usual.has(k) ? 'usual' : ''} ${k === todayK ? 'today' : ''}" data-k="${k}" ${past ? 'disabled' : ''}
                aria-pressed="${on}" aria-label="${esc(new Date(y, m, d).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }))}${usual.has(k) ? ', their usual day' : ''}">${d}</button>`;
        }
        const r = build();
        const canBack = new Date(y, m, 1) > new Date(new Date().getFullYear(), new Date().getMonth(), 1);
        let summary = 'No extra days yet';
        if (r && r.type === 'dates') summary = `${r.dates.length} extra ${r.dates.length === 1 ? 'day' : 'days'}: ${describeExtra(r).replace(/^on (\d+ days, )?/, '')}`;
        else if (r) summary = describeExtra(r).replace(/^e/, 'E') + (r.skip ? ` (skipping ${r.skip.length})` : '');
        box.innerHTML = `
            <p class="xcal-hint">On top of their usual ${esc(rhythmLabels[nameCadence(l, l.names.find(x => x.id === nameId))].toLowerCase())} turn.</p>
            <div class="xb-row"><span class="xb-label">Repeat every</span>
                <div class="ap-chips c7">${WD.map((x, i) => `<button type="button" class="ap-chip xb-wd ${wds.has(i) ? 'on' : ''}" data-i="${i}" aria-pressed="${wds.has(i)}" aria-label="${WDL[i]}">${x}</button>`).join('')}</div></div>
            ${wds.size ? `<div class="xb-row"><span class="xb-label">For</span>
                <div class="ap-chips c5">${BOOST_LENS.map(([k, t]) => `<button type="button" class="ap-chip xb-len ${len === k ? 'on' : ''}" data-len="${k}" aria-pressed="${len === k}">${t}</button>`).join('')}</div></div>` : ''}
            <div class="xcal">
                <div class="xcal-head">
                    <button type="button" class="xcal-nav" data-nav="-1" aria-label="Previous month" ${canBack ? '' : 'disabled'}>${svg('left')}</button>
                    <b>${esc(month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }))}</b>
                    <button type="button" class="xcal-nav" data-nav="1" aria-label="Next month">${svg('right')}</button>
                </div>
                <div class="xcal-grid">${WD.map(x => `<span class="xcal-dow">${x}</span>`).join('')}${cells}</div>
                <div class="xcal-key"><span class="xcal-dot"></span> their usual day · tap any day to add or skip it</div>
            </div>
            <p class="xcal-count">${esc(summary)}</p>`;
        if (saveBtn) saveBtn.disabled = !r && !b0;
        box.querySelectorAll('.xb-wd').forEach(b => b.onclick = () => { const i = +b.dataset.i; wds.has(i) ? wds.delete(i) : wds.add(i); draw(); });
        box.querySelectorAll('.xb-len').forEach(b => b.onclick = () => { len = b.dataset.len; lenTouched = true; start = todayK; draw(); });
        box.querySelectorAll('.xcal-day').forEach(b => b.onclick = () => {
            const k = b.dataset.k;
            if (repeats(k)) skip.has(k) ? skip.delete(k) : skip.add(k);
            else plus.has(k) ? plus.delete(k) : plus.add(k);
            draw();
        });
        box.querySelectorAll('.xcal-nav').forEach(b => b.onclick = () => { month = new Date(y, m + Number(b.dataset.nav), 1); draw(); });
    };
    draw();
}

window.onDataReady = signedIn => {
    let p = null;
    try { p = JSON.parse(localStorage.getItem('pendingAdd') || 'null'); } catch (e) {}
    if (!p || !p.text) return;
    if (Date.now() - (p.at || 0) > 864e5) { localStorage.removeItem('pendingAdd'); return; }   // stale
    if (!signedIn) { showToast(`Sign in (gear → Login) to add “${p.text}”`); return; }   // kept for after sign-in
    localStorage.removeItem('pendingAdd');
    if (p.kind === 'point') return applyPendingPoint(p);
    const db = getDB();
    db.monthly.push({ id: Date.now(), text: p.text, subs: [], rule: { type: 'date', date: p.date, yearly: false }, month: p.date.slice(0, 7), assigned: {} });
    saveDB(db);
    if (currentView !== 'today' || selDate !== p.date) { selDate = p.date; currentDay = weekDays[wdIndex(parseDateKey(p.date))]; showTab('today'); }
    else renderPrayers();
    showToast(p.date === dateKey(new Date()) ? `Added for today: ${p.text}` : `Added for ${shortDate(p.date)}: ${p.text}`);
};
if (window.dataReady !== undefined) setTimeout(() => window.onDataReady(window.dataReady), 0);   // data arrived before this script

// The box at the top of Today: a prayer for the day being looked at only. It is a one-date prayer,
// so it leaves Today by itself afterwards and stays on that date in the Month view.
function quickAdd(e) {
    e.preventDefault();
    const input = document.getElementById('quickInput');
    const text = input.value.trim();
    if (!text) return;
    const db = getDB();
    db.monthly.push({ id: Date.now(), text, subs: [], rule: { type: 'date', date: selDate, yearly: false }, month: selDate.slice(0, 7), assigned: {} });
    saveDB(db);
    input.value = '';
    renderPrayers();
    showToast(selDate === dateKey(new Date()) ? 'Added for today' : `Added for ${shortDate(selDate)}`);
}

function removeMoveSource(db, src) {
    if (src.groupId) weekDays.forEach(d => db[d] = db[d].filter(p => p.groupId !== src.groupId));
    else db[src.dayKey] = db[src.dayKey].filter(p => p.id !== src.id);
}

function movePrayer(dayKey, id, groupId, text) {
    const db = getDB();
    const p = db[dayKey].find(x => x.id === id);
    if (!p) return;
    text = text || p.text;
    const src = { dayKey, id, groupId, subs: p.subs || [] };
    const opts = [];
    if (dayKey !== 'everyday') opts.push({ text: "Everyday", action: () => {
        removeMoveSource(db, src);
        db.everyday.push({ id: Date.now(), text, subs: src.subs });
        saveDB(db);
    }});
    if (!groupId) opts.push({ text: "Another schedule…", action: () => openAdd({ move: src, title: 'Move Prayer', saveLabel: 'Move Prayer' }, text) });
    else opts.push({ text: "Special (change days)", action: () => openEditGroupDays(groupId) });
    if (dayKey === 'everyday' || groupId) opts.push({ text: `${currentDay} Only`, action: () => {
        removeMoveSource(db, src);
        db[currentDay].push({ id: Date.now(), text, subs: src.subs });
        saveDB(db);
    }});
    opts.push({ text: "Cancel", isCancel: true, action: () => {} });
    showModal("Move to:", opts);
}

function editPrayerRequest(dayKey, id, groupId = null) {
    const db = getDB();
    const p = db[dayKey].find(x => x.id === id);
    if (!p) return;
    if (dayKey === 'monthly') {
        showModal("Edit monthly prayer text:", [
            { text: "Save", bg: 'var(--gold)', color: 'white', action: (val) => {
                if (!val) return;
                p.text = val;
                saveDB(db);
            }},
            { text: "Change Schedule", action: () => openEditMonthly(id) },
            { text: "Cancel", isCancel: true, action: () => {} }
        ], true, p.text);
    } else if (groupId) {
        showModal("Edit special prayer text:", [
            { text: "Just Today", action: (val) => {
                if (!val) return;
                p.text = val;
                saveDB(db);
            }},
            { text: "All Days", bg: 'var(--gold)', color: 'white', action: (val) => {
                if (!val) return;
                weekDays.forEach(d => {
                    const inst = db[d].find(pr => pr.groupId === groupId);
                    if (inst) inst.text = val;
                });
                saveDB(db);
            }},
            { text: "Change Days", action: () => openEditGroupDays(groupId) },
            { text: "Move to Another Group", action: (val) => movePrayer(dayKey, id, groupId, val) },
            { text: "Cancel", isCancel: true, action: () => {} }
        ], true, p.text);
    } else {
        showModal("Edit prayer text:", [
            { text: "Save", bg: 'var(--gold)', color: 'white', action: (val) => {
                if (!val) return;
                p.text = val;
                saveDB(db);
            }},
            { text: "Move to Another Group", action: (val) => movePrayer(dayKey, id, null, val) },
            { text: "Cancel", isCancel: true, action: () => {} }
        ], true, p.text);
    }
}

function deletePrayerRequest(dayKey, id, groupId = null) {
    const db = getDB();
    const snap = snapshotNow();
    if (groupId) {
        showModal("Delete Special Prayer?", [
            ...(weekDays.includes(dayKey) ? [{ text: "Today Only", action: () => { db[dayKey] = db[dayKey].filter(p => p.id !== id); commitWithUndo(db, snap, 'Prayer deleted'); }}] : []),
            { text: "All Days", bg: 'var(--terracotta)', color: 'white', action: () => {
                weekDays.forEach(d => db[d] = db[d].filter(p => p.groupId !== groupId));
                commitWithUndo(db, snap, 'Prayer deleted');
            }},
            { text: "Cancel", isCancel: true, action: () => {} }
        ]);
    } else {
        showModal("Delete this prayer?", [
            { text: "Delete", bg: 'var(--terracotta)', color: 'white', action: () => {
                db[dayKey] = db[dayKey].filter(p => p.id !== id);
                commitWithUndo(db, snap, 'Prayer deleted');
            }},
            { text: "Cancel", isCancel: true, action: () => {} }
        ]);
    }
}

function deleteSub(dk, pi, si) {
    const db = getDB();
    const snap = snapshotNow();
    if (dk === 'list') {
        const n = db.lists.flatMap(l => l.names).find(x => x.id === pi);
        if (!n) return;
        n.subs = (n.subs || []).filter(s => s.id !== si);
        commitWithUndo(db, snap, 'Point deleted');
        renderCurrent();
        return;
    }
    const p = db[dk].find(x => x.id === pi);
    if (!p) return;
    const subTxt = p.subs.find(s => s.id === si).text;
    if (p.isSpecial && p.groupId) {
        showModal("Delete point?", [
            { text: "Today Only", action: () => { p.subs = p.subs.filter(s => s.id !== si); commitWithUndo(db, snap, 'Point deleted'); }},
            { text: "All Days", bg: 'var(--terracotta)', color: 'white', action: () => {
                const gId = p.groupId;
                weekDays.forEach(d => {
                    const inst = db[d].find(pr => pr.groupId === gId);
                    if(inst && inst.subs) inst.subs = inst.subs.filter(s => s.text !== subTxt);
                });
                commitWithUndo(db, snap, 'Point deleted');
            }},
            {text: "Cancel", isCancel: true, action: () => {}}
        ]);
    } else {
        p.subs = p.subs.filter(s => s.id !== si);
        commitWithUndo(db, snap, 'Point deleted');
    }
}

// How far along each list is: { [listId]: { done, total, label } }.
// Weekly lists count the Monday-to-Sunday week of date d; the others count d's month.
function listProgress(db, d) {
    const out = {};
    db.lists.forEach(l => { out[l.id] = { done: 0, total: 0, label: l.cadence === 'week' ? 'this week' : 'this month' }; });
    const y = d.getFullYear(), mo = d.getMonth(), dim = new Date(y, mo + 1, 0).getDate();
    const mon = new Date(y, mo, d.getDate() - wdIndex(d));
    const weekKeys = new Set(weekDays.map((_, i) => dateKey(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i))));
    const prayed = new Set(db.prayed);
    const days = new Map();
    for (let day = 1; day <= dim; day++) days.set(dateKey(new Date(y, mo, day)), new Date(y, mo, day));
    weekKeys.forEach(k => days.set(k, parseDateKey(k)));
    days.forEach((dd, k) => {
        const inMonth = k.slice(0, 7) === monthKey(d);
        listItemsOn(db, dd).forEach(({ list, name }) => {
            if (list.cadence === 'week' ? !weekKeys.has(k) : !inMonth) return;
            out[list.id].total++;
            if (prayed.has(`${k}:${name.id}`)) out[list.id].done++;
        });
    });
    return out;
}

function prayerRow(db, vKey, { p, key, only, meta, drag, menu }) {
    const prayed = db.prayed.includes(`${vKey}:${p.id}`);
    const vDate = parseDateKey(vKey);
    const subsHtml = (only || p.subs || []).map(s => {
        const on = pointApplies(s, vDate);
        const tag = s.sched ? `<span class="sub-tag ${on ? 'on' : ''}">${esc(describePoint(s.sched))}</span>`
            : s.date ? `<span class="sub-date">${esc(shortDate(s.date))}</span>` : '';
        return `
        <div class="sub-item ${s.sched && !on ? 'sub-off' : ''}">
            <span class="sub-text tappable" role="button" tabindex="0" onclick="event.stopPropagation(); editPoint('${key}', ${p.id}, ${s.id})" onkeydown="if(event.key==='Enter'){event.stopPropagation(); editPoint('${key}', ${p.id}, ${s.id})}">• ${esc(s.text)}${tag}</span>
            <button class="icon-btn sub-delete" aria-label="Delete point" onclick="event.stopPropagation(); deleteSub('${key}', ${p.id}, ${s.id})">🗑</button>
        </div>`;
    }).join('');
    const div = document.createElement('div');
    div.className = `prayer-item ${p.isSpecial ? 'is-special-item' : ''} ${prayed ? 'prayed' : ''}`;
    div.draggable = !!drag;
    div.dataset.raw = JSON.stringify(p);
    div.innerHTML = `
        <button type="button" class="check" aria-pressed="${prayed}" aria-label="${prayed ? 'Prayed' : 'Mark as prayed'}" onclick="event.stopPropagation(); togglePrayed(${p.id})"><span>${svg('check')}</span></button>
        <div class="prayer-content">
            <div class="prayer-text">${esc(p.text)}</div>
            ${meta ? `<div class="prayer-meta">${esc(meta)}</div>` : ''}
            ${subsHtml ? `<div class="sub-list">${subsHtml}</div>` : ''}
        </div>
        <button type="button" class="more-btn" aria-label="Options for ${esc(p.text)}" onclick="event.stopPropagation(); ${menu}">⋯</button>
        ${drag ? '<div class="drag-handle" aria-hidden="true">≡</div>' : ''}`;
    if (drag) initDragAndTouchEvents(div, key);
    return div;
}

function renderPrayers() {
    if (currentView !== 'today') return;
    renderHeader();
    const db = getDB();
    const listContainer = document.getElementById('prayerList');
    if (document.getElementById('searchBox').value.trim()) return onSearch(document.getElementById('searchBox').value);
    listContainer.innerHTML = '';

    const vDate = viewedDate();
    ensureSpreadAssignments(db, vDate);
    const vKey = dateKey(vDate);
    const monthlyToday = db.monthly.filter(m => monthlyApplies(m, vDate));
    const progress = listProgress(db, vDate);
    const specialDays = gId => weekDays.filter(d => db[d].some(x => x.groupId === gId)).map(d => d.substring(0, 3)).join(', ');
    const own = (key, list, extra = {}) => list.map(p => Object.assign({ p, key }, extra));
    const normal = (key, p) => `openPrayerMenu('${key}', ${p.id}, ${p.groupId || null})`;

    // Each item carries the list it lives in (key), so buttons act on the right prayer.
    // One-date prayers (not yearly ones like birthdays) sit at the top: things just for this day.
    const oneOff = m => m.rule.type === 'date' && !m.rule.yearly;
    const isToday = vKey === dateKey(new Date());
    const quick = document.getElementById('quickInput');
    quick.placeholder = isToday ? 'Add something for today…'
        : `Add something for ${vDate.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}…`;
    quick.setAttribute('aria-label', isToday ? 'Add a prayer for today only' : `Add a prayer for ${vDate.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })} only`);
    const categories = [
        { label: isToday ? 'Just for today' : `Just for ${vDate.toLocaleDateString(undefined, { weekday: 'long' })}`, key: 'monthly',
          items: monthlyToday.filter(oneOff).map(m => ({ p: m, key: 'monthly' })) },
        { label: 'Every day', key: 'everyday', drag: true, items: own('everyday', db.everyday) },
        { label: 'From your lists', key: 'lists', items: listItemsOn(db, vDate).map(({ list, name }) => ({
            p: name, key: 'list', meta: `${nameLabel(list, name)} · ${progress[list.id].done} of ${progress[list.id].total} ${progress[list.id].label}`,
            menu: `openListNameMenu(${list.id}, ${name.id})` })) },
        { label: 'This month', key: 'monthly', items: monthlyToday.filter(m => m.rule.type !== 'range' && !oneOff(m)).map(m => ({ p: m, key: 'monthly', meta: describeRule(m) })) },
        { label: 'This season', key: 'monthly', items: monthlyToday.filter(m => m.rule.type === 'range').map(m => ({ p: m, key: 'monthly', meta: describeRule(m) })) },
        { label: 'Extra prayer', key: 'points', items: surfacedPoints(db, vDate).filter(x => x.boost && !x.subs.length).map(x => x.list
            ? { p: x.p, key: 'list', only: [], meta: `${nameLabel(x.list, x.p)} · Extra: ${describeExtra(x.boost).replace(/^on /, '')}`, menu: `openListNameMenu(${x.list.id}, ${x.p.id})` }
            : { p: x.p, key: x.key, only: [], meta: 'Extra: ' + describeExtra(x.boost).replace(/^on /, '') }) },
        { label: 'Prayer points', key: 'points', items: surfacedPoints(db, vDate).filter(x => x.subs.length).map(x => x.list
            ? { p: x.p, key: 'list', only: x.subs, meta: nameLabel(x.list, x.p) + (x.boost ? ` · Extra: ${describeExtra(x.boost).replace(/^on /, '')}` : ''), menu: `openListNameMenu(${x.list.id}, ${x.p.id})` }
            : { p: x.p, key: x.key, only: x.subs }) },
        { label: `${currentDay}s`, key: currentDay, drag: true, items: own(currentDay, db[currentDay].filter(p => !p.isSpecial)) },
        { label: 'Several days a week', key: currentDay, drag: true, items: db[currentDay].filter(p => p.isSpecial).map(p => ({ p, key: currentDay, meta: specialDays(p.groupId) })) }
    ];

    let total = 0, done = 0;
    categories.forEach(cat => {
        if (!cat.items.length) return;
        const head = document.createElement('div');
        head.className = 'prayer-group-title';
        head.innerHTML = `<span>${esc(cat.label)}</span><span>${cat.items.length}</span>`;
        const card = document.createElement('div');
        card.className = 'drag-container group-card';
        card.dataset.key = cat.key;
        cat.items.forEach(it => {
            total++;
            if (db.prayed.includes(`${vKey}:${it.p.id}`)) done++;
            card.appendChild(prayerRow(db, vKey, Object.assign({ drag: cat.drag, menu: normal(it.key, it.p) }, it)));
        });
        listContainer.appendChild(head);
        listContainer.appendChild(card);
    });

    const hasAny = db.everyday.length || db.monthly.length || db.lists.length || weekDays.some(d => db[d].length);
    if (!total) {
        listContainer.innerHTML = hasAny
            ? '<p class="empty">Nothing on this day. Enjoy the quiet, or tap + to add a prayer.</p>'
            : `<div class="welcome card">
                <h2>Welcome</h2>
                <p>Add the things you pray for every day, and the people you want to remember through the month.</p>
                <button type="button" class="btn-primary" onclick="openAdd()">Add a prayer</button>
                <button type="button" class="btn-outline" onclick="openListForm()">Start a prayer list</button>
              </div>`;
    }
    document.getElementById('progressLine').innerHTML = total ? `
        <div class="progress">
            <div class="progress-track"><div class="progress-fill" style="width:${Math.round(done / total * 100)}%"></div></div>
            <span class="progress-label">${done} of ${total} prayed</span>
        </div>` : '';
}

function shortDate(k) {
    return parseDateKey(k).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function togglePrayed(id) {
    const db = getDB();
    const key = `${dateKey(viewedDate())}:${id}`;
    const i = db.prayed.indexOf(key);
    i > -1 ? db.prayed.splice(i, 1) : db.prayed.push(key);
    const cutoff = dateKey(new Date(Date.now() - 45 * 86400000));
    db.prayed = db.prayed.filter(k => k.slice(0, 10) >= cutoff);
    saveDB(db);
    renderPrayers();
}

// The list of special and scheduled prayers lives under the Calendar.
function renderSpecialManager() {
    if (currentView !== 'today') renderCurrent();
}

function scheduledListHtml(db) {
    const groups = new Map();
    weekDays.forEach(d => db[d].forEach(p => {
        if (!p.isSpecial) return;
        if (!groups.has(p.groupId)) groups.set(p.groupId, { text: p.text, days: [] });
        groups.get(p.groupId).days.push(d.substring(0, 3));
    }));
    const row = (text, meta, edit, del) => `
        <div class="sched-row">
            <div class="sched-text"><div class="prayer-text">${esc(text)}</div><div class="sched-meta">${esc(meta)}</div></div>
            <div class="prayer-actions">
                <button class="icon-btn" title="Change schedule" onclick="${edit}">✏️</button>
                <button class="icon-btn" title="Delete" onclick="${del}">🗑</button>
            </div>
        </div>`;
    const rows = [...groups].map(([gId, g]) => row(g.text, 'Special · ' + g.days.join(', '), `openEditGroupDays(${gId})`, `deletePrayerRequest('', 0, ${gId})`))
        .concat(db.monthly.map(m => row(m.text, describeRule(m), `openEditMonthly(${m.id})`, `deletePrayerRequest('monthly', ${m.id})`)));
    return rows.length ? `<div class="section-label">Other repeating prayers</div><div class="group-card">${rows.join('')}</div>` : '';
}

function toggleTheme() {
    const t = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    localStorage.setItem('prayerTheme', t);
    document.getElementById('themeBtn').innerText = t === 'dark' ? 'Light mode' : 'Dark mode';
}

document.documentElement.setAttribute('data-theme', localStorage.getItem('prayerTheme') || 'light');
document.getElementById('themeBtn').innerText = document.documentElement.getAttribute('data-theme') === 'dark' ? 'Light mode' : 'Dark mode';


// ---- Backups: one automatic local snapshot per day, plus import/restore ----
const SNAP_KEY = 'prayer_snapshots';

function readSnapshots() {
    try { return JSON.parse(localStorage.getItem(SNAP_KEY)) || []; } catch (e) { return []; }
}

// Called by saveDB before each write; stores the previously saved state once a day.
window.snapshotBackup = function () {
    try {
        const prev = localStorage.getItem('prayer_backup');
        if (!prev) return;
        const day = dateKey(new Date());
        const snaps = readSnapshots();
        if (snaps.some(s => s.day === day)) return;
        snaps.push({ day, data: prev });
        localStorage.setItem(SNAP_KEY, JSON.stringify(snaps.slice(-14)));
    } catch (e) { /* storage full or unavailable */ }
};

function validBackup(d) {
    return d && typeof d === 'object' && Array.isArray(d.everyday) && weekDays.every(w => Array.isArray(d[w]));
}

function restoreData(d) {
    window.snapshotBackup();
    const copy = JSON.parse(JSON.stringify(d));
    if (!Array.isArray(copy.monthly)) copy.monthly = [];
    if (!Array.isArray(copy.lists)) copy.lists = [];
    replaceDB(copy);
    saveDB(copy);
    renderCurrent();
}

function openBackupMenu() {
    showModal("Backup", [
        { text: "Copy to Clipboard", bg: 'var(--gold)', color: 'white', action: () => exportData() },
        { text: "Import from Pasted Backup", action: () => setTimeout(openImport, 250) },
        { text: "Restore a Previous Day", action: () => setTimeout(openRestoreList, 250) },
        { text: "Cancel", isCancel: true, action: () => {} }
    ]);
}

function openImport() {
    showModal("Paste your backup text. This replaces everything.", [
        { text: "Import", bg: 'var(--terracotta)', color: 'white', action: (val) => {
            try {
                const d = JSON.parse(val);
                if (!validBackup(d)) throw new Error('not a prayer backup');
                restoreData(d);
            } catch (e) { alert("That doesn't look like a valid backup."); }
        }},
        { text: "Cancel", isCancel: true, action: () => {} }
    ], true);
}

function openRestoreList() {
    const snaps = readSnapshots().slice(-6).reverse();
    if (!snaps.length) { alert("No daily snapshots yet. One is saved automatically each day you make a change."); return; }
    const buttons = snaps.map(s => ({ text: s.day, action: () => {
        try { restoreData(JSON.parse(s.data)); } catch (e) { alert("That snapshot couldn't be read."); }
    }}));
    buttons.push({ text: "Cancel", isCancel: true, action: () => {} });
    showModal("Restore the state from the start of:", buttons);
}

if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
}


// ---- ⋯ menu ----
function openPrayerMenu(dayKey, id, groupId) {
    const later = fn => () => setTimeout(fn, 250);
    const opts = [
        { text: "Edit", action: later(() => editPrayerRequest(dayKey, id, groupId)) },
        { text: "Add a point", action: later(() => addSub(dayKey, id)) },
        { text: "Mark as Answered", bg: 'var(--gold)', color: 'white', action: () => markAnswered(dayKey, id, groupId) }
    ];
    if (dayKey !== 'monthly') opts.push({ text: "Move to Another Group", action: () => setTimeout(() => movePrayer(dayKey, id, groupId), 250) });
    opts.push({ text: "Delete", bg: 'var(--terracotta)', color: 'white', action: () => setTimeout(() => deletePrayerRequest(dayKey, id, groupId), 250) });
    opts.push({ text: "Cancel", isCancel: true, action: () => {} });
    showModal("Prayer options", opts);
}

// ---- Answered prayers ----
function markAnswered(dayKey, id, groupId) {
    const db = getDB();
    const p = db[dayKey].find(x => x.id === id);
    if (!p) return;
    const snap = snapshotNow();
    db.answered.push({
        id: Date.now(),
        text: p.text,
        subs: JSON.parse(JSON.stringify(p.subs || [])),
        answeredAt: dateKey(new Date()),
        from: (dayKey !== 'everyday' && dayKey !== 'monthly' && !groupId) ? dayKey : 'everyday'
    });
    removeMoveSource(db, { dayKey, id, groupId });
    commitWithUndo(db, snap, 'Marked as answered. Thank God!');
    refreshAll();
}

function showAnswered() {
    document.getElementById('viewSection').style.display = 'none';
    hideExtraSections();
    document.getElementById('answeredSection').style.display = 'block';
    document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
    document.getElementById('answeredBtn').classList.add('active');
    renderAnswered();
}

function renderAnswered() {
    const db = getDB();
    const el = document.getElementById('answeredSection');
    const items = db.answered.slice().sort((x, y) => y.id - x.id);
    el.innerHTML = `<p class="intro">${items.length ? `${items.length} answered ${items.length === 1 ? 'prayer' : 'prayers'}. Thank God for each one.` : ''}</p>` +
        (items.map(p => `
            <div class="answered-item">
                <div class="prayer-text">${esc(p.text)}</div>
                <div style="font-size:0.75rem; opacity:0.6; margin:4px 0 8px;">Answered ${esc(shortDate(p.answeredAt))}</div>
                ${(p.subs || []).map(s => `<div class="sub-text" style="font-size:0.95rem;">• ${esc(s.text)}</div>`).join('')}
                <div class="prayer-actions" style="margin-top:8px;">
                    <button class="icon-btn" onclick="restoreAnswered(${p.id})">↩ Restore</button>
                    <button class="icon-btn" onclick="deleteAnswered(${p.id})">🗑</button>
                </div>
            </div>`).join('') || '<p class="empty">None yet. When a prayer is answered, choose Mark as Answered from its ⋯ menu.</p>');
}

function restoreAnswered(id) {
    const db = getDB();
    const p = db.answered.find(x => x.id === id);
    if (!p) return;
    const list = String(p.from).startsWith('list:') ? db.lists.find(l => 'list:' + l.id === p.from) : null;
    if (list) {
        list.names.push({ id: Date.now(), text: p.text });
        placeNewNames(db, list);
    } else {
        const target = weekDays.includes(p.from) ? p.from : 'everyday';
        db[target].push({ id: Date.now(), text: p.text, subs: p.subs || [] });
    }
    db.answered = db.answered.filter(x => x.id !== id);
    saveDB(db);
    renderAnswered();
    showToast(list ? `Back on ${list.name}` : 'Restored');
}

function deleteAnswered(id) {
    const db = getDB();
    const snap = snapshotNow();
    showModal("Delete this answered prayer?", [
        { text: "Delete", bg: 'var(--terracotta)', color: 'white', action: () => {
            db.answered = db.answered.filter(x => x.id !== id);
            commitWithUndo(db, snap, 'Deleted');
            renderAnswered();
        }},
        { text: "Cancel", isCancel: true, action: () => {} }
    ]);
}

// ---- Search ----
function onSearch(q) {
    q = q.trim().toLowerCase();
    if (!q) { renderPrayers(); return; }
    const db = getDB();
    const seenGroups = new Set();
    const hits = [];
    const match = p => p.text.toLowerCase().includes(q) || (p.subs || []).some(s => s.text.toLowerCase().includes(q));
    db.everyday.filter(match).forEach(p => hits.push({ p, label: 'Everyday', day: null }));
    weekDays.forEach(d => db[d].filter(match).forEach(p => {
        if (p.groupId) {
            if (seenGroups.has(p.groupId)) return;
            seenGroups.add(p.groupId);
            const days = weekDays.filter(x => db[x].some(y => y.groupId === p.groupId)).map(x => x.substring(0, 3));
            hits.push({ p, label: 'Special · ' + days.join(' '), day: d });
        } else hits.push({ p, label: d, day: d });
    }));
    db.monthly.filter(match).forEach(p => hits.push({ p, label: 'Monthly · ' + describeRule(p), day: null }));
    db.lists.forEach(l => {
        if (l.name.toLowerCase().includes(q)) hits.push({ p: { text: l.name }, label: 'Prayer list · ' + l.names.length + ' names', listId: l.id });
        l.names.filter(match).forEach(n => hits.push({ p: n, label: 'In ' + nameLabel(l, n), listId: l.id }));
    });
    db.answered.filter(match).forEach(p => hits.push({ p, label: 'Answered', day: null }));
    const list = document.getElementById('prayerList');
    document.getElementById('progressLine').innerHTML = `<div class="prayer-group-title"><span>${hits.length} result${hits.length === 1 ? '' : 's'}</span></div>`;
    list.innerHTML = hits.length ? '<div class="group-card">' + hits.map((h, i) => `
        <button type="button" class="hit-row" onclick="openSearchHit(${i})">
            <span class="prayer-text">${esc(h.p.text)}</span>
            <span class="prayer-meta">${esc(h.label)}</span>
        </button>`).join('') + '</div>' : '<p class="empty">No matches.</p>';
    window.__hits = hits;
}

function openSearchHit(i) {
    const h = window.__hits[i];
    document.getElementById('searchBox').value = '';
    if (h.listId) showLists(h.listId);
    else if (h.day) selectDay(h.day);
    else if (h.label === 'Answered') showAnswered();
    else showView();
}

// ---- Month ----
let calMonth = null;
let calSelected = null;

function calNav(delta) {
    calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + delta, 1);
    calSelected = null;
    renderCurrent();
}

function calPick(key) { calSelected = key; renderCalendar(); }

// Every prayer with a scheduled point on date d (Special groups once): [{ p, subs }].
function pointsOn(db, d) {
    const seen = new Set(), out = [];
    const onList = (k, p) => k === 'everyday' || k === weekDays[wdIndex(d)] || (k === 'monthly' && monthlyApplies(p, d));
    ['everyday', ...weekDays, 'monthly'].forEach(k => (db[k] || []).forEach(p => {
        const subs = (p.subs || []).filter(s => pointSurfaces(s, d) || (pointApplies(s, d) && onList(k, p)));
        const tag = p.groupId ? 'g' + p.groupId : k + p.id;
        if (!subs.length || seen.has(tag)) return;
        seen.add(tag);
        out.push({ p, subs });
    }));
    return out;
}

// The first day of the month that can still change (today in the current month, nothing in a past one).
function monthFromDay(y, mo) {
    const t = new Date();
    if (y === t.getFullYear() && mo === t.getMonth()) return t.getDate();
    return new Date(y, mo, 1) < t ? null : 1;
}

function renderCalendar() {
    if (currentView !== 'month') return;
    const db = getDB();
    ensureSpreadAssignments(db, calMonth);
    const y = calMonth.getFullYear(), mo = calMonth.getMonth();
    const dim = new Date(y, mo + 1, 0).getDate();
    const todayKey = dateKey(new Date());
    if (!calSelected || calSelected.slice(0, 7) !== monthKey(calMonth)) calSelected = todayKey.slice(0, 7) === monthKey(calMonth) ? todayKey : dateKey(calMonth);

    const loads = [];
    let cells = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => `<div class="cal-dow" aria-hidden="true">${x}</div>`).join('');
    for (let i = 0; i < wdIndex(calMonth); i++) cells += '<div class="cal-cell empty"></div>';
    for (let day = 1; day <= dim; day++) {
        const d = new Date(y, mo, day), k = dateKey(d);
        const total = dayLoad(db, d);
        loads.push(total);
        const extra = total - db.everyday.length;
        const dots = extra > 5 ? `<i></i><b>${extra}</b>` : '<i></i>'.repeat(extra);
        cells += `<button type="button" class="cal-cell ${k === todayKey ? 'today' : ''} ${k === calSelected ? 'sel' : ''} ${k < todayKey ? 'past' : ''}"
            onclick="calPick('${k}')" aria-label="${esc(d.toLocaleDateString(undefined, { month: 'long', day: 'numeric' }))}, ${total} prayers" ${k === calSelected ? 'aria-current="date"' : ''}>
            <span>${day}</span><span class="cal-dots">${dots}</span></button>`;
    }

    // How even the rest of the month is.
    const from = monthFromDay(y, mo);
    let balance = '';
    if (from) {
        const rest = loads.slice(from - 1);
        const lo = Math.min(...rest), hi = Math.max(...rest);
        const canEven = db.monthly.some(m => m.rule.type === 'spread' && (m.assigned || {})[monthKey(calMonth)]) ||
            db.lists.some(l => listHasMonthly(l) && l.order !== 'inOrder' && (l.assigned || {})[monthKey(calMonth)]);
        const even = hi - lo <= 2;
        balance = `
            <div class="card balance">
                <div class="balance-ic ${even ? '' : 'warn'}">${svg('scale')}</div>
                <div class="balance-text">
                    <div class="balance-title">${even ? 'Nicely balanced' : 'A little uneven'}</div>
                    <div class="balance-sub">${lo === hi ? `Every day has ${lo} ${lo === 1 ? 'prayer' : 'prayers'}` : `Days have ${lo} to ${hi} prayers`}${from > 1 ? ' from today on' : ''}</div>
                </div>
                ${canEven ? `<button type="button" class="btn-outline small" onclick="evenOut()">Even out</button>` : ''}
            </div>`;
    }

    // The tapped day.
    const d = parseDateKey(calSelected);
    const items = listItemsOn(db, d).map(({ list, name }) => [name.text, nameLabel(list, name)])
        .concat(db.monthly.filter(m => monthlyApplies(m, d)).map(m => [m.text, describeRule(m)]))
        .concat(pointsOn(db, d).map(({ p, subs }) => [p.text, subs.map(x => x.text).join(', ')]));
    const weekly = db[weekDays[wdIndex(d)]].length;
    const also = [db.everyday.length ? `${db.everyday.length} every day` : '', weekly ? `${weekly} on ${weekDays[wdIndex(d)]}s` : ''].filter(Boolean).join(' · ');
    const movable = db.monthly.filter(m => m.rule.type === 'spread' && !monthlyApplies(m, d) && ((m.assigned || {})[monthKey(d)] || []).length);
    const detail = `
        <div class="card day-card">
            <div class="day-card-head">
                <h2>${esc(d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }))}</h2>
                <button type="button" class="link-btn" onclick="selectDate('${calSelected}')">Open day</button>
            </div>
            ${items.map(([t, m]) => `<div class="day-row"><span>${esc(t)}</span><span class="prayer-meta">${esc(m)}</span></div>`).join('') ||
                '<p class="prayer-meta">Nothing from your lists or monthly prayers.</p>'}
            ${also ? `<p class="prayer-meta day-also">+ ${esc(also)}</p>` : ''}
            <button type="button" class="link-btn" onclick="addRangeFrom('${calSelected}')">+ Add a prayer for a season starting here</button>
            ${movable.length ? `<div class="section-label">Move a monthly prayer here</div>` + movable.map(m => `<button type="button" class="day-row move-row" onclick="moveSpreadHere(${m.id}, '${calSelected}')"><span>${esc(m.text)}</span><span class="prayer-meta">${esc(describeRule(m))}</span></button>`).join('') : ''}
        </div>`;

    document.getElementById('calendarSection').innerHTML = `
        <div class="cal-grid">${cells}</div>
        <p class="cal-legend"><i></i> Each dot is one prayer beyond your every-day ones</p>
        ${balance}${detail}`;
}

function evenOut() {
    const db = getDB();
    const snap = snapshotNow();
    const from = monthFromDay(calMonth.getFullYear(), calMonth.getMonth());
    if (!from) return;
    evenOutMonth(db, calMonth.getFullYear(), calMonth.getMonth(), from);
    commitWithUndo(db, snap, 'Month evened out');
    renderCalendar();
}

function moveSpreadHere(id, toKey) {
    const db = getDB();
    const m = db.monthly.find(x => x.id === id);
    const mk = toKey.slice(0, 7);
    const dates = (m.assigned || {})[mk] || [];
    const apply = (fromKey) => {
        m.assigned[mk] = dates.filter(k => k !== fromKey).concat(toKey).sort();
        saveDB(db);
        renderCalendar();
    };
    if (dates.length === 1) return apply(dates[0]);
    showModal("Replace which date?", dates.map(k => ({ text: shortDate(k), action: () => apply(k) })).concat([{ text: "Cancel", isCancel: true, action: () => {} }]));
}
