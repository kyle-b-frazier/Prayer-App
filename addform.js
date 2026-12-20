// ---- Add / edit prayer sheet ----
// One form for every kind of prayer: write the prayer, then choose how often it comes up.
// Phone: a bottom sheet where the chosen option opens in place.
// Desktop: a dialog with the choices on the left and the chosen option's settings on the right.

const ADD_KINDS = [
    ['date', 'Once', 'One day'],
    ['daily', 'Every day', 'Always'],
    ['days', 'Weekly', 'Pick weekdays'],
    ['few', 'Few × a month', 'Spread out'],
    ['monthly', 'Monthly', 'Once a month'],
    ['range', 'For a season', 'Date to date']
];
const KIND_TITLES = { few: 'A few times a month', monthly: 'Once a month', range: 'For a season', date: 'Once', days: 'Certain days each week', daily: 'Every day' };
// Choices when adding a point to an existing prayer.
function pointKinds(name, usual) {
    const short = name.length <= 18 ? name : 'this prayer';
    const one = usual.wds && usual.wds.length === 1 ? weekDays[usual.wds[0]] : null;
    return [
        ['always', `Whenever ${short} comes up`, 'Stays on it until you delete it'],
        ...(usual.all ? [] : [['until', one ? `The next few ${one}s` : 'Its usual days, for a while',
            one ? `Only on ${one}s, then it's removed` : `Only when ${short} already comes up, then it's removed`]]),
        ['range', 'Schedule on Calendar', 'e.g. the 3 days around a surgery'],
        ['date', 'On one date', 'e.g. the day of an interview'],
        ['daily', 'Every day', `Brings ${short} up every day`],
        ['days', 'Certain days a week', `Brings ${short} up on the days you pick`],
        ['monthly', 'Monthly', 'e.g. the 1st Tuesday of each month']
    ];
}
const ADD_ICONS = {
    always: '<path d="M7 4h10v17l-5-4-5 4z"/>',
    until: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M9 15.5l2 2 4-4"/>',
    daily: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    days: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M7 14h2M11 14h2M15 14h2"/>',
    monthly: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v4h-4"/><circle cx="12" cy="12" r="1.5"/>',
    range: '<path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9"/>',
    date: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'
};
const OCC_HINTS = { 1: 'days 1–7', 2: 'days 8–14', 3: 'days 15–21', 4: 'days 22–28', '-1': 'last 7 days' };
const wideAdd = window.matchMedia('(min-width: 760px)');

let F = null;   // form state while the sheet is open

function addDefaults() {
    const now = new Date();
    return {
        kind: 'date', kinds: ADD_KINDS, allowed: null, point: null, allDays: true,
        mode: 'new', editId: null, move: null, title: 'New Prayer', saveLabel: 'Add Prayer',
        days: [weekDays.indexOf(currentDay)], autoCount: 1, daysNote: '',
        mMode: 'spread', occ: [], mDays: [], mNote: '', mRepeat: false, spreadN: 3,
        start: null, end: null, untilEnd: null, calMonth: new Date(now.getFullYear(), now.getMonth(), 1),
        date: typeof selDate === 'string' && selDate >= dateKey(now) ? selDate : dateKey(now), yearly: false,
        list: '', listSec: '', listRhythm: 'month', newListName: '', newListCad: 'month',
        whenText: '', whenW: null
    };
}

function openAdd(opts = {}, text = '') {
    F = Object.assign(addDefaults(), opts);
    if (F.start) { const s = parseDateKey(F.start); F.calMonth = new Date(s.getFullYear(), s.getMonth(), 1); }
    document.getElementById('addTitle').innerText = F.title;
    document.getElementById('addSaveBtn').innerText = F.saveLabel;
    const input = document.getElementById('prayerInput');
    input.value = text;
    input.placeholder = F.point ? 'e.g. Surgery on Thursday' : 'e.g. Pastor’s Sunday sermon';
    document.getElementById('addTextLabel').innerText = F.point ? `New point for ${F.point.name}` : 'Who or what are you praying for?';
    document.getElementById('addHowLabel').innerText = F.point ? 'When should it come up?' : 'How often?';
    document.getElementById('addWhenInput').value = '';
    document.getElementById('addWhenInput').placeholder = F.point ? 'Type it: next Tuesday, every Sunday in January…' : 'Type it: next Tuesday, every other Sunday, until Easter…';
    document.getElementById('addOverlay').hidden = false;
    document.body.classList.add('sheet-open');
    document.getElementById('addScroll').scrollTop = 0;
    renderAdd();
    if (wideAdd.matches) document.getElementById('prayerInput').focus();
}

function closeAdd() {
    F = null;
    document.getElementById('addOverlay').hidden = true;
    document.body.classList.remove('sheet-open');
}

function setAddKind(k) {
    F.kind = k;
    // Picking a tile takes over from anything typed in the "when" box.
    if (F.whenText) { F.whenText = ''; F.whenW = null; document.getElementById('addWhenInput').value = ''; }
    if (k === 'few' && F.spreadN < 2) F.spreadN = 3;
    renderAdd();
}

// Monthly and few-times-a-month share one form; "monthly" is the once-a-month version.
function isMonthlyKind(k) { return k === 'monthly' || k === 'few'; }
function spreadCount() { return F.kind === 'monthly' ? 1 : F.spreadN; }

function renderAdd() {
    if (!F) return;
    const wide = wideAdd.matches;
    const extra = [];
    if (F.point && F.point.group) extra.push(`<label class="ap-toggle"><input type="checkbox" id="apAllDays" ${F.allDays ? 'checked' : ''} onchange="F.allDays=this.checked"> Add to every day of this Special prayer</label>`);
    const canList = F.mode === 'new' && !F.point && !F.move;
    if (canList) {
        const lists = getDB().lists;
        extra.push(`<div class="ap-listpick"><label class="ap-q" for="apList">Add to a list</label>
            <select id="apList" onchange="apSetList(this.value)">
                <option value="">No list, schedule it on its own</option>
                ${lists.map(l => `<option value="${l.id}" ${String(F.list) === String(l.id) ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}
                <option value="new" ${F.list === 'new' ? 'selected' : ''}>+ New list…</option>
            </select></div>`);
        if (!F.list) extra.push(`<button type="button" class="ap-link" onclick="closeAdd(); openListForm()">Lots of names? Add a whole list at once →</button>`);
    }
    document.getElementById('addExtra').innerHTML = extra.join('');
    document.getElementById('addWhen').style.display = whenAllowed() ? '' : 'none';
    apWhenShow();
    document.getElementById('addHowLabel').style.display = canList && F.list === 'new' ? 'none' : '';
    if (canList && F.list) {
        // Going into a list: the list's rhythm applies, so the "How often" tiles step aside.
        const opts = document.getElementById('addOpts');
        opts.className = 'ap-opts';
        opts.innerHTML = '';
        document.getElementById('addBody').innerHTML = `<div class="ap-tile-body">${listPanel()}</div>`;
        document.getElementById('addSide').innerHTML = '';
        renderAddSummary();
        return;
    }
    const kinds = F.kinds.filter(([k]) => !F.allowed || F.allowed.includes(k));
    const opts = document.getElementById('addOpts');
    const body = document.getElementById('addBody');
    if (!F.point) {
        // New or edited prayer: a grid of tiles, the chosen one's settings below (phone) or beside (desktop).
        opts.className = 'ap-tiles' + (kinds.length < 3 ? ' c2' : '');
        opts.innerHTML = kinds.map(([k, title, sub]) => `
            <button type="button" class="ap-tile ${F.kind === k ? 'on' : ''}" aria-pressed="${F.kind === k}" onclick="setAddKind('${k}')">
                <b>${title}</b><small>${sub}</small>
            </button>`).join('');
        body.innerHTML = wide ? '' : `<div class="ap-tile-body">${addBody(F.kind)}</div>`;
    } else {
        // A point on an existing prayer: the longer list of choices.
        opts.className = 'ap-opts';
        body.innerHTML = '';
        opts.innerHTML = kinds.map(([k, title, sub]) => `
        <div class="ap-opt ${F.kind === k ? 'on' : ''}">
            <button type="button" class="ap-opt-row" aria-pressed="${F.kind === k}" onclick="setAddKind('${k}')">
                <svg class="ap-ic" viewBox="0 0 24 24" aria-hidden="true">${ADD_ICONS[k]}</svg>
                <span><span class="ap-opt-title">${title}</span><span class="ap-opt-sub">${sub}</span></span>
                <span class="ap-radio"></span>
            </button>
            ${!wide && F.kind === k ? `<div class="ap-opt-body">${addBody(k)}</div>` : ''}
        </div>`).join('');
    }
    const kind = F.kinds.find(([k]) => k === F.kind);
    document.getElementById('addSide').innerHTML = wide ? `<div class="ap-side-title">${F.point ? kind[1] : (KIND_TITLES[F.kind] || kind[1])}</div><div class="ap-side-body">${addBody(F.kind)}</div>` : '';
    renderAddSummary();
}

// ---- Adding a prayer to a list ----
function apSetList(v) {
    F.list = v === 'new' ? 'new' : v ? Number(v) : '';
    F.listSec = '';
    renderAdd();
    if (v === 'new') { const el = document.getElementById('apNewList'); if (el) el.focus(); }
}
function apSeg(field, opts, cls = '') {
    return `<div class="ap-seg ${cls}">${opts.map(([v, label]) => `<button type="button" class="${F[field] === v ? 'on' : ''}" aria-pressed="${F[field] === v}" onclick="F.${field}='${v}'; renderAdd()">${label}</button>`).join('')}</div>`;
}
function addList() { return F && typeof F.list === 'number' ? getDB().lists.find(l => l.id === F.list) : null; }
function listPanel() {
    const rhythm = `<span class="ap-q ap-q-small">How often for this one?</span>${apSeg('listRhythm', RHYTHM_OPTS, 'c4')}`;
    if (F.list === 'new') return `
        <label class="ap-q ap-q-small" for="apNewList">New list's name</label>
        <input type="text" id="apNewList" class="lf-input" placeholder="e.g. Neighbors" value="${esc(F.newListName)}" oninput="F.newListName=this.value; renderAddSummary()">
        <span class="ap-q ap-q-small">Pray for each one</span>${apSeg('newListCad', CADENCE_OPTS, 'c5')}
        ${F.newListCad === 'each' ? rhythm : ''}
        <p class="ap-hint">Add more names to it later from the Lists tab.</p>`;
    const l = addList();
    if (!l) return '';
    const secs = listSections(l);
    return `
        <p class="ap-list-rhythm">${svg('repeat')}${esc(describeList(l))} · ${esc(countText(l))}</p>
        ${secs.length ? `<label class="ap-q ap-q-small" for="apListSec">Sub-list</label>
            <select id="apListSec" onchange="F.listSec=this.value; renderAddSummary()"><option value="">None</option>${secs.map(s =>
                `<option ${F.listSec === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>` : ''}
        ${l.cadence === 'each' ? rhythm : ''}`;
}
function listSchedule() {
    if (F.list === 'new') {
        if (!F.newListName.trim()) return { ok: false, text: "Name the new list." };
        const how = F.newListCad === 'each' ? rhythmLabels[F.listRhythm].toLowerCase() : cadenceLabels[F.newListCad].replace(/^Each /, '');
        return { ok: true, text: `in a new list, ${F.newListName.trim()}: ${how}.` };
    }
    const l = addList();
    if (!l) return { ok: false, text: 'Pick a list.' };
    const how = l.cadence === 'each' ? rhythmLabels[F.listRhythm].toLowerCase() : cadenceLabels[l.cadence].replace(/^Each /, '');
    return { ok: true, text: `with ${l.name}${F.listSec ? ' › ' + F.listSec : ''}: ${how}.` };
}
function saveToList(db, text) {
    const t = new Date();
    let l;
    if (F.list === 'new') {
        l = { id: Date.now(), name: F.newListName.trim(), cadence: F.newListCad, order: 'balanced', skip: [], start: dateKey(t), assigned: {}, sections: [], names: [] };
        db.lists.push(l);
    } else l = db.lists.find(x => x.id === F.list);
    if (!l) return null;
    const n = { id: Date.now() + 1, text };
    if (F.list !== 'new') n.added = dateKey(t);   // joins mid-month, so it comes up this month
    if (F.listSec) n.section = F.listSec;
    if (l.cadence === 'each') n.cadence = F.listRhythm;
    l.names.push(n);
    assignWeekly(db, l, false);
    if (listHasMonthly(l) && (F.list === 'new' || (l.assigned || {})[monthKey(t)])) assignList(db, l, t.getFullYear(), t.getMonth(), t.getDate(), true);
    return l;
}

// Where a "few times a month" prayer would land this month, from today, without saving anything.
function previewSpread(n) {
    const sim = JSON.parse(JSON.stringify(getDB()));
    if (F.mode === 'editMonthly') sim.monthly = sim.monthly.filter(m => m.id !== F.editId);
    const t = new Date(), m = { rule: { type: 'spread', count: n } };
    assignSpread(sim, m, t.getFullYear(), t.getMonth(), t.getDate());
    return m.assigned[monthKey(t)] || [];
}

function spreadStrip(picks) {
    const t = new Date(), dim = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
    let cells = '';
    for (let day = 1; day <= dim; day++) {
        const k = dateKey(new Date(t.getFullYear(), t.getMonth(), day));
        cells += `<span class="${picks.includes(k) ? 'on' : ''} ${day < t.getDate() ? 'past' : ''}">${day}</span>`;
    }
    return `<div><span class="ap-hint">This month it lands on</span><div class="ap-strip">${cells}</div></div>`;
}

function apChip(on, label, sub, onclick) {
    return `<button type="button" class="ap-chip ${on ? 'on' : ''}" aria-pressed="${on}" onclick="${onclick}">${label}${sub !== undefined ? `<small>${sub}</small>` : ''}</button>`;
}

function apStepper(value, field, min, max, label) {
    return `<div class="ap-stepper" role="group" aria-label="${label}">
        <button type="button" onclick="F.${field}=Math.max(${min},F.${field}-1);renderAdd()" aria-label="Fewer">−</button>
        <output>${value}</output>
        <button type="button" onclick="F.${field}=Math.min(${max},F.${field}+1);renderAdd()" aria-label="More">+</button>
    </div>`;
}

// Prayers already on each weekday (everyday + that day's list), ignoring the group being edited.
function addDayCounts() {
    const db = getDB();
    return weekDays.map((d, i) => db.everyday.length + db[d].filter(p => !(F.mode === 'editGroup' && p.groupId === F.editId)).length + weeklyListLoad(db, i));
}

function addBody(kind) {
    if (kind === 'always') return `<p class="ap-hint">Shows under ${esc(F.point.name)} on the days it's already on your list.</p>`;
    if (kind === 'daily') return `<p class="ap-hint">${F.point ? `${esc(F.point.name)} shows up every day with this point, until you delete it.` : "Shows at the top of every day's list."}</p>`;
    if (kind === 'days' && F.point) return `
            <div class="ap-chips c7">${weekDays.map((d, i) => apChip(F.days.includes(i), d.substring(0, 3), undefined, `apToggle('days', ${i})`)).join('')}</div>
            <p class="ap-hint">${esc(F.point.name)} shows up on these days with this point.</p>`;
    if (kind === 'days') {
        const counts = addDayCounts();
        return `
            <div class="ap-chips c7">${weekDays.map((d, i) => apChip(F.days.includes(i), d.substring(0, 3), counts[i], `apToggle('days', ${i})`)).join('')}</div>
            <p class="ap-hint">Small numbers show how many prayers each day already has. Pick one day or several.</p>
            <div class="ap-auto">
                <button type="button" class="ap-ghost" onclick="apAutoDays()">Choose for me</button>
                ${apStepper(F.autoCount, 'autoCount', 1, 7, 'How many days')}
                <span class="ap-hint">${F.autoCount === 1 ? 'day' : 'days'} a week</span>
            </div>
            ${F.daysNote ? `<p class="ap-note">${esc(F.daysNote)}</p>` : ''}`;
    }
    if (isMonthlyKind(kind)) {
        const few = kind === 'few';
        const seg = F.point ? '' : `<div class="ap-seg">
            <button type="button" class="${F.mMode === 'spread' ? 'on' : ''}" onclick="F.mMode='spread';renderAdd()">${few ? 'Pick lightest days' : 'Pick lightest day'}</button>
            <button type="button" class="${F.mMode === 'set' ? 'on' : ''}" onclick="F.mMode='set';renderAdd()">${few ? "I'll choose" : 'Same day each month'}</button>
        </div>`;
        const stepper = few && F.mMode === 'spread' ? `
            <div class="ap-row"><span class="ap-row-label">Times a month</span>${apStepper(F.spreadN, 'spreadN', 2, 31, 'Times a month')}</div>` : '';
        const set = `
            <div><span class="ap-q">Which week?</span>
            <div class="ap-chips c5">${occLabels.map(([n, l]) => apChip(F.occ.includes(n), l, OCC_HINTS[n], `apToggle('occ', ${n})`)).join('')}</div></div>
            <div><span class="ap-q">Which day?</span>
            <div class="ap-chips c7">${weekDays.map((d, i) => apChip(F.mDays.includes(i), d.substring(0, 3), undefined, `apToggle('mDays', ${i})`)).join('')}</div></div>
            <div class="ap-auto"><button type="button" class="ap-ghost" onclick="apAutoMonthly()">Choose the least busy day</button></div>
            ${F.mNote ? `<p class="ap-note">${esc(F.mNote)}</p>` : ''}`;
        const spread = `${spreadStrip(previewSpread(spreadCount()))}
            <p class="ap-hint">Each month is spread fresh onto your lightest days. You can move a date from the Month tab.</p>`;
        return `${seg}${stepper}${F.mMode === 'set' || F.point ? set : spread}
        <label class="ap-toggle"><input type="checkbox" id="apRepeat" ${F.mRepeat ? 'checked' : ''} onchange="F.mRepeat=this.checked;renderAdd()"> Repeat every month</label>`;
    }
    if (kind === 'until') {
        const y = F.calMonth.getFullYear(), mo = F.calMonth.getMonth(), dim = new Date(y, mo + 1, 0).getDate();
        const todayKey = dateKey(new Date());
        const one = F.point.usual.wds && F.point.usual.wds.length === 1 ? weekDays[F.point.usual.wds[0]] : null;
        const presets = one ? [2, 4, 8].map(n => [`apUntilCount(${n})`, `Next ${n} ${one}s`])
            : [['apUntilSpan(0, 14)', 'Next 2 weeks'], ['apUntilSpan(1, 0)', 'Next month'], ['apUntilSpan(3, 0)', 'Next 3 months']];
        let cells = ['M','T','W','T','F','S','S'].map(x => `<div class="ap-dow">${x}</div>`).join('');
        for (let i = 0; i < wdIndex(F.calMonth); i++) cells += '<div class="ap-day blank"></div>';
        for (let day = 1; day <= dim; day++) {
            const d = new Date(y, mo, day), k = dateKey(d);
            const inside = F.untilEnd && k >= todayKey && k <= F.untilEnd;
            const cls = inside ? (apUsual(d) ? 'end' : 'span') : (k >= todayKey && apUsual(d) ? 'usual' : '');
            cells += `<button type="button" class="ap-day ${cls} ${k === todayKey ? 'today' : ''} ${k < todayKey ? 'past' : ''}" ${k < todayKey ? 'disabled' : ''} onclick="F.untilEnd='${k}';renderAdd()">${day}</button>`;
        }
        return `
            <div class="ap-chips c3">${presets.map(([fn, l]) => apChip(false, l, undefined, fn)).join('')}</div>
            <div class="ap-cal-head">
                <button type="button" onclick="apCalNav(-1)" aria-label="Previous month">‹</button>
                <span>${F.calMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>
                <button type="button" onclick="apCalNav(1)" aria-label="Next month">›</button>
            </div>
            <div class="ap-cal">${cells}</div>
            <p class="ap-hint">Or tap the last day. The filled-in dates are when ${esc(F.point.name)} comes up with this point; it's removed after that.</p>`;
    }
    if (kind === 'range') {
        const y = F.calMonth.getFullYear(), mo = F.calMonth.getMonth(), dim = new Date(y, mo + 1, 0).getDate();
        const todayKey = dateKey(new Date()), end = F.end || F.start;
        let cells = ['M','T','W','T','F','S','S'].map(x => `<div class="ap-dow">${x}</div>`).join('');
        for (let i = 0; i < wdIndex(F.calMonth); i++) cells += '<div class="ap-day blank"></div>';
        for (let day = 1; day <= dim; day++) {
            const k = dateKey(new Date(y, mo, day));
            const cls = (k === F.start || k === F.end) ? 'end' : (F.start && k > F.start && k < end ? 'mid' : '');
            cells += `<button type="button" class="ap-day ${cls} ${k === todayKey ? 'today' : ''} ${k < todayKey ? 'past' : ''}" onclick="apPick('${k}')">${day}</button>`;
        }
        return `
            <div class="ap-chips c3">${(F.point ? [[3, 'Next 3 days'], [7, 'Next 7 days'], [14, 'Next 2 weeks']] : [[7, 'Next 7 days'], [14, 'Next 2 weeks'], [30, 'Next 30 days']]).map(([n, l]) => apChip(false, l, undefined, `apPreset(${n})`)).join('')}</div>
            <div class="ap-cal-head">
                <button type="button" onclick="apCalNav(-1)" aria-label="Previous month">‹</button>
                <span>${F.calMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>
                <button type="button" onclick="apCalNav(1)" aria-label="Next month">›</button>
            </div>
            <div class="ap-cal">${cells}</div>
            <p class="ap-hint">${!F.start ? 'Tap the first day, then the last day.' : !F.end ? 'Now tap the last day.' : 'Tap a new day to start over.'} It disappears on its own when the time is up.</p>`;
    }
    const tdy = dateKey(new Date()), tmw = dateKey(new Date(Date.now() + 864e5));
    return `
        <div class="ap-chips c3 ap-once">
            <button type="button" class="ap-chip ${F.date === tdy ? 'on' : ''}" onclick="F.date='${tdy}';renderAdd()">Today</button>
            <button type="button" class="ap-chip ${F.date === tmw ? 'on' : ''}" onclick="F.date='${tmw}';renderAdd()">Tomorrow</button>
            <button type="button" class="ap-chip ${F.date && F.date !== tdy && F.date !== tmw ? 'on' : ''}" onclick="document.getElementById('apDate').showPicker ? document.getElementById('apDate').showPicker() : document.getElementById('apDate').focus()">Pick a date</button>
        </div>
        <input type="date" id="apDate" class="ap-date" value="${F.date}" onchange="F.date=this.value;renderAdd()">
        <label class="ap-toggle"><input type="checkbox" id="apYearly" ${F.yearly ? 'checked' : ''} onchange="F.yearly=this.checked;renderAdd()"> Repeat every year (birthdays, anniversaries)</label>`;
}

function apToggle(field, v) {
    const arr = F[field], i = arr.indexOf(v);
    i > -1 ? arr.splice(i, 1) : arr.push(v);
    if (field === 'days') F.daysNote = '';
    if (field === 'mDays') F.mNote = '';
    renderAdd();
}

function apAutoDays() {
    const names = leastLoadedWeekdays(getDB(), F.autoCount, F.mode === 'editGroup' ? F.editId : null);
    F.days = names.map(d => weekDays.indexOf(d));
    F.daysNote = `Picked ${listJoin(F.days.slice().sort().map(i => weekDays[i]))}, the lightest ${F.autoCount === 1 ? 'day' : 'days'}. Tap to adjust.`;
    renderAdd();
}

function apAutoMonthly() {
    const db = getDB();
    const others = { ...db, monthly: db.monthly.filter(m => !(F.mode === 'editMonthly' && m.id === F.editId)) };
    const now = new Date();
    const wd = leastLoadedNthWeekday(others, F.occ, now.getFullYear(), now.getMonth(), F.mRepeat ? 3 : 1);
    F.mDays = [wd];
    F.mNote = `${weekDays[wd]} has the fewest prayers${F.occ.length ? ' in those weeks' : ''}. Tap another day to change it.`;
    renderAdd();
}

function apPick(k) {
    if (!F.start || F.end || k < F.start) { F.start = k; F.end = null; } else F.end = k;
    renderAdd();
}

function apPreset(n) {
    const t = new Date();
    F.start = dateKey(t);
    F.end = dateKey(new Date(t.getFullYear(), t.getMonth(), t.getDate() + n - 1));
    F.calMonth = new Date(t.getFullYear(), t.getMonth(), 1);
    renderAdd();
}

// Is the point's prayer on the list on date d anyway?
function apUsual(d) {
    const u = F.point.usual;
    if (u.all) return true;
    if (u.monthlyId) { const m = getDB().monthly.find(x => x.id === u.monthlyId); return !!m && monthlyApplies(m, d); }
    if (u.listName) return listItemsOn(getDB(), d).some(x => x.name.id === u.listName);
    return u.wds.includes(wdIndex(d));
}

// The prayer's usual dates from today through endKey.
function apUsualDates(endKey) {
    const t = new Date(), out = [];
    for (let i = 0; i < 800; i++) {
        const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() + i);
        if (dateKey(d) > endKey) break;
        if (apUsual(d)) out.push(d);
    }
    return out;
}

function apUntilCount(n) {
    const t = new Date();
    let found = 0;
    for (let i = 0; i < 800; i++) {
        const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() + i);
        if (apUsual(d) && ++found === n) { F.untilEnd = dateKey(d); break; }
    }
    F.calMonth = new Date(t.getFullYear(), t.getMonth(), 1);
    renderAdd();
}

function apUntilSpan(months, days) {
    const t = new Date();
    F.untilEnd = dateKey(new Date(t.getFullYear(), t.getMonth() + months, t.getDate() + days - 1));
    F.calMonth = new Date(t.getFullYear(), t.getMonth(), 1);
    renderAdd();
}

function apCalNav(d) { F.calMonth = new Date(F.calMonth.getFullYear(), F.calMonth.getMonth() + d, 1); renderAdd(); }

function listJoin(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }

// ---- Typing when in plain words ("next Tuesday", "every other Sunday until Easter") ----
// Offered for a new prayer on its own and for a point; a list sets its own rhythm, and edits keep the tiles.
function whenAllowed() { return !!F && !F.move && (F.point ? true : F.mode === 'new' && !F.list); }
function whenTyped() { return whenAllowed() && !!F.whenText.trim(); }
function apWhenInput(v) {
    F.whenText = v;
    F.whenW = v.trim() ? parseWhen(v) : null;
    apWhenShow();
    renderAddSummary();
}
function apWhenShow() {
    if (!F) return;
    const typed = whenTyped(), w = F.whenW, prev = document.getElementById('addWhenPreview');
    prev.classList.toggle('unsure', !!(typed && w.unknown));
    prev.textContent = !typed ? '' : w.unknown ? 'Not sure what that means yet…' : '→ ' + whenWords(w).replace(/^on /, 'On ').replace(/^\w/, c => c.toUpperCase());
    ['addOpts', 'addBody', 'addSide'].forEach(id => document.getElementById(id).classList.toggle('ap-typed', typed && !w.unknown));
    document.getElementById('addWhenOr').textContent = typed && !w.unknown ? 'or tap a choice below instead' : 'or choose';
}
// The typed "when" in words, as the summary and preview say it.
function whenWords(w) {
    if (w.sched) return w.label;
    if (F.point) return `whenever ${F.point.name} comes up`;
    return w.ongoing ? 'every day until it’s answered' : 'today';
}

// What the current choice means, in words; ok is false until the choice is complete.
function addSchedule() {
    if (whenTyped()) {
        const w = F.whenW;
        if (w.unknown) return { ok: false, text: `I didn't understand “${F.whenText.trim()}”. Try “next Tuesday” or “every other Sunday”, or tap a choice.` };
        if (F.point && !w.sched) return { ok: true, text: '', always: true };
        return { ok: true, text: whenWords(w) + '.' };
    }
    const long = k => parseDateKey(k).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
    if (F.kind === 'always') return { ok: true, text: '' };
    if (F.kind === 'daily') return { ok: true, text: 'every day.' };
    if (F.kind === 'days') {
        if (!F.days.length) return { ok: false, text: 'Pick at least one day.' };
        return { ok: true, text: `every ${listJoin(F.days.slice().sort().map(i => weekDays[i]))}.` };
    }
    if (isMonthlyKind(F.kind)) {
        if (F.mMode === 'spread' && !F.point) {
            const n = spreadCount();
            const picks = previewSpread(n);
            return { ok: true, text: `${n === 1 ? 'once' : n + ' times'} ${F.mRepeat ? 'a month' : 'this month'}, on your lightest ${n === 1 ? 'day' : 'days'}.`,
                     next: picks.length ? 'Next: ' + picks.map(shortDate).join(' · ') : (F.mRepeat ? 'No days left this month; it starts next month.' : 'No days left this month.') };
        }
        if (!F.occ.length) return { ok: false, text: 'Pick which week of the month.' };
        if (!F.mDays.length) return { ok: false, text: 'Pick a day, or let the app choose the least busy one.' };
        const occ = occLabels.filter(([n]) => F.occ.includes(n)).map(([, l]) => l === 'Last' ? 'last' : l);
        const rule = { occ: F.occ, wds: F.mDays, recurring: F.mRepeat };
        const now = new Date(), next = [];
        for (let i = 0; i < 120 && next.length < 3; i++) {
            const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
            if (nthMatches(rule, d, monthKey(now))) next.push(d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }));
        }
        return { ok: true, text: `on the ${listJoin(occ)} ${listJoin(F.mDays.slice().sort().map(i => weekDays[i]))} of ${F.mRepeat ? 'every month' : 'this month only'}.`,
                 next: next.length ? 'Next: ' + next.join(' · ') : 'No dates left this month.' };
    }
    if (F.kind === 'until') {
        if (!F.untilEnd) return { ok: false, text: 'Pick how long, or tap the last day on the calendar.' };
        const dates = apUsualDates(F.untilEnd);
        if (!dates.length) return { ok: false, text: `${F.point.name} doesn't come up by then. Pick a later day.` };
        const one = F.point.usual.wds && F.point.usual.wds.length === 1 ? weekDays[F.point.usual.wds[0]] : null;
        const last = dateKey(dates[dates.length - 1]);
        if (dates.length === 1) return { ok: true, text: `on ${long(last)} only.` };
        return { ok: true, text: `on the next ${dates.length} ${one ? one + 's' : 'days it comes up'}, through ${long(last)}.` };
    }
    if (F.kind === 'range') {
        if (!F.start) return { ok: false, text: 'Pick the first and last day.' };
        const end = F.end || F.start;
        return { ok: true, text: end === F.start ? `on ${long(F.start)} only.` : `every day, ${describeRange(F.start, end)}.` };
    }
    if (!F.date) return { ok: false, text: 'Pick a date.' };
    return { ok: true, text: `on ${parseDateKey(F.date).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: F.yearly ? undefined : 'numeric' })}${F.yearly ? ', every year' : ''}.` };
}

function renderAddSummary() {
    if (!F) return;
    const text = document.getElementById('prayerInput').value.trim();
    const sc = F.list && !F.point ? listSchedule() : addSchedule();
    const ready = !!(sc.ok && text);
    const name = text.length > 40 ? text.slice(0, 38) + '…' : text;
    const el = document.getElementById('addSummary');
    el.className = 'ap-summary' + (ready ? ' ready' : '');
    el.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg><span>${
        !text ? 'Write who or what you are praying for.' :
        !sc.ok ? esc(sc.text) :
        F.point && (sc.always || (F.kind === 'always' && !whenTyped())) ? `<b>${esc(name)}</b> will show under ${esc(F.point.name)} whenever ${esc(F.point.name)} comes up.` :
        F.point && F.kind === 'until' && !whenTyped() ? `<b>${esc(name)}</b> will show under ${esc(F.point.name)} ${esc(sc.text)}` :
        F.point ? `<b>${esc(name)}</b> will bring up ${esc(F.point.name)} ${esc(sc.text)}${sc.next ? `<span class="ap-next">${esc(sc.next)}</span>` : ''}` :
        `<b>${esc(name)}</b> will come up ${esc(sc.text)}${sc.next ? `<span class="ap-next">${esc(sc.next)}</span>` : ''}`}</span>`;
    document.getElementById('addSaveBtn').disabled = !ready;
}

function saveGroupEdit(db, groupId, dayNames, text) {
    const template = weekDays.map(d => db[d].find(p => p.groupId === groupId)).find(Boolean);
    weekDays.forEach(d => {
        const idx = db[d].findIndex(p => p.groupId === groupId);
        if (!dayNames.includes(d)) { if (idx > -1) db[d].splice(idx, 1); }
        else if (idx > -1) db[d][idx].text = text;
        else db[d].push({ id: Date.now() + Math.random(), groupId, text, subs: JSON.parse(JSON.stringify(template.subs || [])), isSpecial: true });
    });
}

function saveMonthly(db, text, subs) {
    let rule;
    if (isMonthlyKind(F.kind) && F.mMode === 'set') rule = { type: 'nth', occ: F.occ.slice(), wds: F.mDays.slice(), recurring: F.mRepeat };
    else if (isMonthlyKind(F.kind)) rule = { type: 'spread', count: spreadCount(), recurring: F.mRepeat };
    else if (F.kind === 'range') rule = { type: 'range', start: F.start, end: F.end || F.start };
    else rule = { type: 'date', date: F.date, yearly: F.yearly };
    const now = new Date();
    let m = F.mode === 'editMonthly' ? db.monthly.find(x => x.id === F.editId) : null;
    if (m) m.text = text; else { m = { id: Date.now(), text, subs }; db.monthly.push(m); }
    m.rule = rule;
    m.assigned = {};
    m.month = monthKey(now);
    if (rule.type === 'spread') assignSpread(db, m, now.getFullYear(), now.getMonth(), now.getDate());
}

function saveNewPrayer() {
    const text = document.getElementById('prayerInput').value.trim();
    if (!F || !text) return;
    const db = getDB();
    if (F.list && !F.point && !F.move) {
        if (!listSchedule().ok) return;
        const l = saveToList(db, text);
        if (!l) return;
        saveDB(db); closeAdd(); refreshAll(); showToast(`Added to ${l.name}`);
        return;
    }
    if (!addSchedule().ok) return;
    if (F.point) {
        savePoint(db, text);
        saveDB(db); closeAdd(); refreshAll(); showToast('Point added');
        return;
    }
    if (whenTyped() && !F.point) {
        const said = addOwnPrayer(db, text, F.whenW);
        saveDB(db); closeAdd(); refreshAll(); showToast(`Prayer added, ${said}`);
        return;
    }
    let subs = [];
    if (F.move) { subs = JSON.parse(JSON.stringify(F.move.subs || [])); removeMoveSource(db, F.move); }
    const dayNames = F.days.slice().sort().map(i => weekDays[i]);
    if (F.mode === 'editGroup') saveGroupEdit(db, F.editId, dayNames, text);
    else if (F.kind === 'daily') db.everyday.push({ id: Date.now(), text, subs });
    else if (F.kind === 'days' && dayNames.length === 1) db[dayNames[0]].push({ id: Date.now(), text, subs });
    else if (F.kind === 'days') {
        const gId = Date.now();
        dayNames.forEach(d => db[d].push({ id: Date.now() + Math.random(), groupId: gId, text, subs: JSON.parse(JSON.stringify(subs)), isSpecial: true }));
    } else saveMonthly(db, text, subs);
    const msg = F.mode === 'new' ? 'Prayer added' : F.move ? 'Prayer moved' : 'Changes saved';
    saveDB(db);
    closeAdd();
    refreshAll();
    showToast(msg);
}

// The schedule stored on a point; null means "whenever the person or prayer it belongs to comes up".
function pointRule() {
    if (whenTyped()) return F.whenW.sched;
    if (F.kind === 'daily') return { type: 'daily' };
    if (F.kind === 'days') return { type: 'days', wds: F.days.slice().sort() };
    if (F.kind === 'monthly') return { type: 'nth', occ: F.occ.slice(), wds: F.mDays.slice(), recurring: F.mRepeat, month: monthKey(new Date()) };
    if (F.kind === 'range') return { type: 'range', start: F.start, end: F.end || F.start };
    if (F.kind === 'until') return { type: 'until', start: dateKey(new Date()), end: F.untilEnd };
    if (F.kind === 'date') return { type: 'date', date: F.date, yearly: F.yearly };
    return null;
}

function savePoint(db, text) {
    const p = F.point.key === 'list' ? db.lists.flatMap(l => l.names).find(x => x.id === F.point.id)
        : (db[F.point.key] || []).find(x => x.id === F.point.id);
    if (!p) return;
    const sched = pointRule();
    const targets = p.groupId && F.allDays ? weekDays.map(d => db[d].find(x => x.groupId === p.groupId)).filter(Boolean) : [p];
    targets.forEach(t => {
        if (!t.subs) t.subs = [];
        t.subs.push(Object.assign({ id: Date.now() + Math.random(), text, date: dateKey(new Date()) }, sched ? { sched: JSON.parse(JSON.stringify(sched)) } : {}));
    });
}

// Add a point to a name in a list.
function addListPoint(listId, nameId) {
    const l = getDB().lists.find(x => x.id === listId);
    const n = l && l.names.find(x => x.id === nameId);
    if (!n) return;
    const usual = { listName: n.id };
    openAdd({ kind: 'always', mMode: 'set', kinds: pointKinds(n.text, usual), point: { key: 'list', id: n.id, name: n.text, usual },
              title: 'Add a Point', saveLabel: 'Add Point' });
}

// Add a point (sub-item) to an existing prayer, optionally with its own schedule.
function addSub(dayKey, id) {
    const db = getDB();
    const p = (db[dayKey] || []).find(x => x.id === id);
    if (!p) return;
    // The days this prayer is on the list anyway (used by "the next few Sundays").
    const usual = dayKey === 'everyday' ? { all: true }
        : dayKey === 'monthly' ? { monthlyId: id }
        : p.groupId ? { wds: weekDays.map((d, i) => db[d].some(x => x.groupId === p.groupId) ? i : -1).filter(i => i > -1) }
        : { wds: [weekDays.indexOf(dayKey)] };
    openAdd({ kind: 'always', mMode: 'set', kinds: pointKinds(p.text, usual), point: { key: dayKey, id, name: p.text, usual, group: !!(p.isSpecial && p.groupId) },
              title: 'Add a Point', saveLabel: 'Add Point' });
}

// Edit the days of a Special prayer group.
function openEditGroupDays(groupId) {
    const db = getDB();
    const days = weekDays.map((d, i) => db[d].some(p => p.groupId === groupId) ? i : -1).filter(i => i > -1);
    if (!days.length) return;
    const text = db[weekDays[days[0]]].find(p => p.groupId === groupId).text;
    openAdd({ kind: 'days', allowed: ['days'], mode: 'editGroup', editId: groupId, days, title: 'Change Days', saveLabel: 'Save Changes' }, text);
}

// Change the schedule of a monthly, dated or date-range prayer.
function openEditMonthly(id) {
    const m = getDB().monthly.find(x => x.id === id);
    if (!m) return;
    const r = m.rule;
    const o = { allowed: ['few', 'monthly', 'range', 'date'], mode: 'editMonthly', editId: id, title: 'Change Schedule', saveLabel: 'Save Changes' };
    if (r.type === 'nth') Object.assign(o, { kind: r.occ.length * r.wds.length > 1 ? 'few' : 'monthly', mMode: 'set', occ: r.occ.slice(), mDays: r.wds.slice(), mRepeat: r.recurring !== false });
    else if (r.type === 'spread') Object.assign(o, { kind: r.count > 1 ? 'few' : 'monthly', mMode: 'spread', spreadN: Math.max(2, r.count), mRepeat: !!r.recurring });
    else if (r.type === 'range') Object.assign(o, { kind: 'range', start: r.start, end: r.end || r.start });
    else if (r.type === 'date') Object.assign(o, { kind: 'date', date: r.date, yearly: !!r.yearly });
    else Object.assign(o, { kind: 'date', date: r.dates ? r.dates.find(k => k >= dateKey(new Date())) || r.dates[0] : r.start || dateKey(new Date()), yearly: false });   // a spoken schedule: start from a date
    openAdd(o, m.text);
}

// From the Calendar view: start a date-range prayer on the tapped day.
function addRangeFrom(k) { openAdd({ kind: 'range', start: k }); }

document.getElementById('prayerInput').addEventListener('input', renderAddSummary);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && F && document.getElementById('modalOverlay').style.display !== 'flex') closeAdd(); });
wideAdd.addEventListener('change', renderAdd);
