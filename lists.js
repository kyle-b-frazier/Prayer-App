// ---- Prayer lists ----
// A list is a group of names (church families, missionaries, nations) that share one rhythm.
// The app spreads the names over the month; see assignList / assignWeekly in schedule.js.

let openListId = null;   // the list whose page is open on the Lists tab
let LF = null;           // list form state while the sheet is open

const CADENCE_OPTS = [['week', 'Weekly'], ['month', 'Monthly'], ['twice', '2× a month'], ['quarter', 'Quarterly']];

function progressText(pr) { return pr.total ? `${pr.done} of ${pr.total} ${pr.label}` : `None ${pr.label}`; }

// Give names that have no day yet a place, without moving anyone else.
function placeNewNames(db, list) {
    if (list.cadence === 'week') { assignWeekly(db, list, false); return; }
    const t = new Date();
    if ((list.assigned || {})[monthKey(t)]) assignList(db, list, t.getFullYear(), t.getMonth(), t.getDate(), true);
}

// When a name comes up next, in words.
function nameWhen(list, name) {
    if (list.cadence === 'week') return name.wd === undefined ? '' : weekDays[name.wd] + 's';
    const t = new Date(), todayKey = dateKey(t);
    for (let i = 0; i < 4; i++) {
        const m = new Date(t.getFullYear(), t.getMonth() + i, 1);
        const ks = ((list.assigned || {})[monthKey(m)] || {})[name.id];
        if (ks && ks.length) {
            const next = ks.find(k => k >= todayKey);
            if (next) return next === todayKey ? 'Today' : shortDate(next);
            if (i === 0) return 'Prayed for ' + shortDate(ks[ks.length - 1]);
        } else if (i > 0 && listDue(list, m.getFullYear(), m.getMonth()).some(n => n.id === name.id)) {
            return m.toLocaleDateString(undefined, { month: 'long' });
        }
    }
    return '';
}

function renderLists() {
    if (currentView !== 'lists') return;
    const db = getDB();
    ensureSpreadAssignments(db, new Date());
    const el = document.getElementById('listsSection');
    const list = openListId ? db.lists.find(l => l.id === openListId) : null;
    if (openListId && !list) openListId = null;
    if (list) return renderListPage(db, list, el);

    const progress = listProgress(db, new Date());
    const cards = db.lists.map(l => {
        const pr = progress[l.id];
        const pct = pr.total ? Math.round(pr.done / pr.total * 100) : 0;
        return `
        <button type="button" class="card list-card" onclick="showLists(${l.id})">
            <span class="list-card-head"><span class="list-card-name">${esc(l.name)}</span><span class="prayer-meta">${l.names.length} ${l.names.length === 1 ? 'name' : 'names'}</span></span>
            <span class="list-card-rhythm">${svg('repeat')}${esc(describeList(l))}</span>
            <span class="list-card-progress"><span class="progress-track"><span class="progress-fill gold" style="width:${pct}%"></span></span><span class="prayer-meta">${progressText(pr)}</span></span>
        </button>`;
    }).join('');
    el.innerHTML = `
        <p class="intro">Groups of names the app spreads across the month for you: church families, missionaries, friends far away.</p>
        <button type="button" class="btn-primary" onclick="openListForm()">+ New list</button>
        <div class="list-cards">${cards || '<p class="empty">No lists yet. Paste in a list of names and choose how often to pray for each one.</p>'}</div>
        ${scheduledListHtml(db)}`;
}

function renderListPage(db, l, el) {
    const pr = listProgress(db, new Date())[l.id];
    const pct = pr.total ? Math.round(pr.done / pr.total * 100) : 0;
    el.innerHTML = `
        <button type="button" class="link-btn back" onclick="showLists()">${svg('left')} All lists</button>
        <div class="card list-page-head">
            <h2>${esc(l.name)}</h2>
            <div class="list-card-rhythm">${svg('repeat')}${esc(describeList(l))} · ${l.names.length} ${l.names.length === 1 ? 'name' : 'names'}</div>
            <div class="list-card-progress"><span class="progress-track"><span class="progress-fill gold" style="width:${pct}%"></span></span><span class="prayer-meta">${progressText(pr)}</span></div>
            <div class="btn-row">
                <button type="button" class="btn-outline small" onclick="openListForm(${l.id})">Edit list</button>
                <button type="button" class="btn-outline small" onclick="openListForm(${l.id}, true)">Add names</button>
            </div>
        </div>
        <div class="group-card">
            ${l.names.map(n => `
            <div class="name-row">
                <div class="prayer-content"><div class="prayer-text">${esc(n.text)}</div><div class="prayer-meta">${esc(nameWhen(l, n))}</div></div>
                <button type="button" class="more-btn" aria-label="Options for ${esc(n.text)}" onclick="openListNameMenu(${l.id}, ${n.id})">⋯</button>
            </div>`).join('') || '<p class="empty">No names yet.</p>'}
        </div>
        <button type="button" class="link-btn danger" onclick="deleteList(${l.id})">Delete this list</button>`;
}

function deleteList(id) {
    const db = getDB();
    const l = db.lists.find(x => x.id === id);
    if (!l) return;
    const snap = snapshotNow();
    showModal(`Delete "${l.name}" and its ${l.names.length} names?`, [
        { text: "Delete", bg: 'var(--terracotta)', color: 'white', action: () => {
            db.lists = db.lists.filter(x => x.id !== id);
            openListId = null;
            commitWithUndo(db, snap, 'List deleted');
            renderCurrent();
        }},
        { text: "Cancel", isCancel: true, action: () => {} }
    ]);
}

// ⋯ on a name, from Today or from its list's page.
function openListNameMenu(listId, nameId) {
    const db = getDB();
    const l = db.lists.find(x => x.id === listId);
    const n = l && l.names.find(x => x.id === nameId);
    if (!n) return;
    const later = fn => () => setTimeout(fn, 250);
    const opts = [
        { text: "Mark as Answered", bg: 'var(--gold)', color: 'white', action: () => {
            const snap = snapshotNow();
            db.answered.push({ id: Date.now(), text: n.text, subs: [], answeredAt: dateKey(new Date()), from: 'list:' + l.id });
            l.names = l.names.filter(x => x.id !== nameId);
            commitWithUndo(db, snap, 'Marked as answered. Thank God!');
            renderCurrent();
        }},
        { text: "Rename", action: later(() => showModal("Rename:", [
            { text: "Save", bg: 'var(--gold)', color: 'white', action: (val) => {
                if (!val) return;
                n.text = val;
                saveDB(db);
                renderCurrent();
            }},
            { text: "Cancel", isCancel: true, action: () => {} }
        ], true, n.text)) }
    ];
    if (!(currentView === 'lists' && openListId === listId)) opts.push({ text: `Open ${l.name}`, action: () => showLists(listId) });
    opts.push({ text: "Remove from list", bg: 'var(--terracotta)', color: 'white', action: () => {
        const snap = snapshotNow();
        l.names = l.names.filter(x => x.id !== nameId);
        commitWithUndo(db, snap, `Removed from ${l.name}`);
        renderCurrent();
    }});
    opts.push({ text: "Cancel", isCancel: true, action: () => {} });
    showModal(n.text, opts);
}

// ---- New / edit list sheet ----

function openListForm(id, focusNames) {
    const l = id ? getDB().lists.find(x => x.id === id) : null;
    LF = l ? { mode: 'edit', id, cadence: l.cadence, order: l.order || 'balanced', skip: (l.skip || []).slice() }
           : { mode: 'new', cadence: 'month', order: 'balanced', skip: [] };
    document.getElementById('listTitle').innerText = l ? 'Edit list' : 'New prayer list';
    document.getElementById('lfSaveBtn').innerText = l ? 'Save changes' : 'Create list';
    document.getElementById('lfName').value = l ? l.name : '';
    document.getElementById('lfNames').value = l ? l.names.map(n => n.text).join('\n') + (focusNames ? '\n' : '') : '';
    document.getElementById('listOverlay').hidden = false;
    document.body.classList.add('sheet-open');
    renderListOpts();
    const focus = document.getElementById(focusNames ? 'lfNames' : 'lfName');
    if (focusNames || wideAdd.matches) {
        focus.focus();
        if (focusNames) { focus.selectionStart = focus.selectionEnd = focus.value.length; focus.scrollTop = focus.scrollHeight; }
    }
}

function closeListForm() {
    LF = null;
    document.getElementById('listOverlay').hidden = true;
    document.body.classList.remove('sheet-open');
}

function lfSet(field, v) { LF[field] = v; renderListOpts(); }
function lfSkip(i) { const k = LF.skip.indexOf(i); k > -1 ? LF.skip.splice(k, 1) : LF.skip.push(i); renderListOpts(); }

function renderListOpts() {
    const seg = (field, opts) => opts.map(([v, label]) => `<button type="button" class="${LF[field] === v ? 'on' : ''}" aria-pressed="${LF[field] === v}" onclick="lfSet('${field}', '${v}')">${label}</button>`).join('');
    document.getElementById('lfCadence').innerHTML = seg('cadence', CADENCE_OPTS);
    document.getElementById('lfOrder').innerHTML = seg('order', [['balanced', 'Lightest days'], ['inOrder', 'In list order']]);
    document.getElementById('lfSkip').innerHTML = weekDays.map((d, i) => apChip(LF.skip.includes(i), d.substring(0, 3), undefined, `lfSkip(${i})`)).join('');
    renderListPreview();
}

function parseNames(text) {
    return text.split('\n').map(t => t.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, '').trim()).filter(Boolean);
}

// Preview next month (a full, typical month) with this list added.
function renderListPreview() {
    if (!LF) return;
    const names = parseNames(document.getElementById('lfNames').value);
    const name = document.getElementById('lfName').value.trim();
    document.getElementById('lfCount').innerText = names.length ? `${names.length} ${names.length === 1 ? 'name' : 'names'}` : '';
    const preview = document.getElementById('lfPreview');
    const summary = document.getElementById('lfSummary');
    const ready = !!(name && names.length && LF.skip.length < 7);
    document.getElementById('lfSaveBtn').disabled = !ready;
    if (LF.mode === 'new') document.getElementById('lfSaveBtn').innerText = names.length ? `Create list of ${names.length}` : 'Create list';
    summary.className = 'ap-summary' + (ready ? ' ready' : '');
    if (!names.length || LF.skip.length === 7) {
        preview.innerHTML = '';
        summary.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg><span>${
            LF.skip.length === 7 ? 'Leave at least one day open.' : !name ? 'Name the list and add some names.' : 'Add the names, one per line.'}</span>`;
        return;
    }
    const sim = JSON.parse(JSON.stringify(getDB()));
    sim.lists = sim.lists.filter(l => l.id !== LF.id);
    const tmp = { id: -1, name, cadence: LF.cadence, order: LF.order, skip: LF.skip.slice(), assigned: {}, names: names.map((t, i) => ({ id: -2 - i, text: t })) };
    sim.lists.push(tmp);
    const t = new Date(), next = new Date(t.getFullYear(), t.getMonth() + 1, 1);
    const open = weekDays.length - LF.skip.length;
    let cells, headline;
    const perDay = avg => Math.round(avg) <= 1 ? 'About 1 name a day' : `About ${Math.round(avg)} names a day`;
    if (LF.cadence === 'week') {
        assignWeekly(sim, tmp, true);
        const per = weekDays.map((_, i) => tmp.names.filter(n => n.wd === i).length);
        const avg = names.length / open;
        headline = names.length < open ? `${names.length} ${names.length === 1 ? 'day' : 'days'} a week, one name each` : perDay(avg);
        cells = `<div class="lf-week">${weekDays.map((d, i) => `<span class="${per[i] ? 'on' : ''} ${LF.skip.includes(i) ? 'off' : ''}"><small>${d.substring(0, 3)}</small>${per[i] || ''}</span>`).join('')}</div>`;
    } else {
        assignList(sim, tmp, next.getFullYear(), next.getMonth(), 1);
        const a = tmp.assigned[monthKey(next)] || {};
        const dim = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
        const per = Array.from({ length: dim }, () => 0);
        Object.values(a).flat().forEach(k => { per[Number(k.slice(8)) - 1]++; });
        const used = per.filter(Boolean).length;
        const total = per.reduce((x, y) => x + y, 0);
        const avg = used ? total / used : 0;
        headline = total < dim * 0.6 ? `${total} ${total === 1 ? 'name' : 'names'} a month` : perDay(avg);
        cells = `<div class="ap-strip">${per.map((n, i) => `<span class="${n ? 'on' : ''}" title="${n} on day ${i + 1}">${n > 1 ? n : ''}</span>`).join('')}</div>`;
    }
    const monthName = next.toLocaleDateString(undefined, { month: 'long' });
    const sub = LF.cadence === 'quarter' ? `A third of the names each month, so everyone every 3 months.` :
        LF.cadence === 'week' ? `The same day every week.` : `${monthName}: ${LF.order === 'inOrder' ? 'evenly spaced, in list order' : 'on your lightest days'}.`;
    preview.innerHTML = `<div class="lf-headline">${headline}</div><p class="ap-hint">${sub}</p>${cells}`;
    const first = LF.mode === 'new' && LF.cadence !== 'week' && LF.cadence !== 'twice' && t.getDate() > 1
        ? ' Starts today at the same pace; everyone comes up from next month.' : '';
    summary.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg><span><b>${esc(name || 'This list')}</b>: ${esc(cadenceLabels[LF.cadence].toLowerCase())}.${esc(first)}</span>`;
}

function saveListForm() {
    if (!LF) return;
    const name = document.getElementById('lfName').value.trim();
    const names = parseNames(document.getElementById('lfNames').value);
    if (!name || !names.length || LF.skip.length === 7) return;
    const db = getDB();
    const t = new Date(), y = t.getFullYear(), mo = t.getMonth(), mk = monthKey(t);
    let list, msg;
    if (LF.mode === 'new') {
        const base = Date.now();
        list = { id: base, name, cadence: LF.cadence, order: LF.order, skip: LF.skip.slice(), start: dateKey(t), assigned: {},
                 names: names.map((text, i) => ({ id: base + i + 1, text })) };
        db.lists.push(list);
        if (list.cadence === 'week') assignWeekly(db, list, true);
        else assignList(db, list, y, mo, t.getDate());
        msg = `${name} created`;
    } else {
        list = db.lists.find(x => x.id === LF.id);
        if (!list) return closeListForm();
        // Keep each name's id (and so its days) when its text is unchanged.
        const used = new Set(), base = Date.now();
        list.names = names.map((text, i) => {
            const hit = list.names.find(n => n.text === text && !used.has(n.id));
            if (hit) { used.add(hit.id); return hit; }
            return { id: base + i + 1, text };
        });
        const wasWeek = list.cadence === 'week';
        const changed = list.cadence !== LF.cadence || (list.order || 'balanced') !== LF.order ||
            JSON.stringify((list.skip || []).slice().sort()) !== JSON.stringify(LF.skip.slice().sort());
        Object.assign(list, { name, cadence: LF.cadence, order: LF.order, skip: LF.skip.slice() });
        list.assigned = list.assigned || {};
        Object.keys(list.assigned).forEach(k => { if (k > mk) delete list.assigned[k]; });   // later months are spread fresh
        if (list.cadence === 'week') {
            if (!wasWeek) list.assigned = {};
            assignWeekly(db, list, changed);
        } else {
            if (wasWeek) list.names.forEach(n => { delete n.wd; });
            assignList(db, list, y, mo, t.getDate(), !changed);
        }
        msg = 'List saved';
    }
    saveDB(db);
    closeListForm();
    if (currentView === 'lists') openListId = list.id;
    renderCurrent();
    showToast(msg);
}

document.addEventListener('keydown', e => { if (e.key === 'Escape' && LF && document.getElementById('modalOverlay').style.display !== 'flex') closeListForm(); });

showTab('today');
