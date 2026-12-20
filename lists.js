// ---- Prayer lists ----
// A list is a group of names (church families, missionaries, nations) that share one rhythm.
// The app spreads the names over the month; see assignList / assignWeekly in schedule.js.

let openListId = null;   // the list whose page is open on the Lists tab
let LF = null;           // list form state while the sheet is open

const CADENCE_OPTS = [['week', 'Weekly'], ['month', 'Monthly'], ['twice', '2× a month'], ['quarter', 'Quarterly'], ['each', 'Per person']];
// The rhythms one person in a "Per person" list can have.
const RHYTHM_OPTS = [['week', 'Weekly'], ['twice', 'Twice a month'], ['month', 'Monthly'], ['quarter', 'Every 3 months']];

// ---- Sub-lists ----
// A sub-list is a named section inside a list (e.g. Elders, Staff). The list's rhythm covers every name;
// sub-lists only group them. Each name may carry name.section; list.sections keeps their order (empty ones too).

function listSections(l) {
    const out = (l.sections || []).slice();
    l.names.forEach(n => { if (n.section && !out.includes(n.section)) out.push(n.section); });
    return out;
}

// "Fellowship Church › Elders"
function nameLabel(l, n) { return n.section ? `${l.name} › ${n.section}` : l.name; }

function countText(l) {
    const secs = listSections(l).length;
    return `${l.names.length} ${l.names.length === 1 ? 'name' : 'names'}${secs ? ` · ${secs} sub-list${secs === 1 ? '' : 's'}` : ''}`;
}

// The names as text for the edit box: loose names first, then each sub-list under "Name:".
function namesToText(l) {
    const lines = l.names.filter(n => !n.section).map(n => n.text);
    listSections(l).forEach(sec => {
        if (lines.length) lines.push('');
        lines.push(sec + ':');
        l.names.filter(n => n.section === sec).forEach(n => lines.push(n.text));
    });
    return lines.join('\n');
}

function progressText(pr) { return pr.total ? `${pr.done} of ${pr.total} ${pr.label}` : `None ${pr.label}`; }

// Give names that have no day yet a place, without moving anyone else.
function placeNewNames(db, list) {
    assignWeekly(db, list, false);
    if (!listHasMonthly(list)) return;
    const t = new Date();
    if ((list.assigned || {})[monthKey(t)]) assignList(db, list, t.getFullYear(), t.getMonth(), t.getDate(), true);
}

// When a name comes up next, in words. In a per-person list, its rhythm comes first ("Weekly · Thursdays").
function nameWhen(list, name) {
    const cad = nameCadence(list, name);
    const when = cad === 'week' ? (name.wd === undefined ? '' : weekDays[name.wd] + 's') : nextDateText(list, name);
    const showRhythm = list.cadence === 'each' || cadenceSource(list, name) !== 'list';
    const extra = name.boost ? 'Extra: ' + describeExtra(name.boost).replace(/^on /, '') : '';
    return [showRhythm ? rhythmLabels[cad] : '', when, extra].filter(Boolean).join(' · ');
}

// Clear a name's coming days (keeping ones already past) so it's placed afresh by its new rhythm.
function replaceNames(db, l, ids) {
    const today = dateKey(new Date());
    Object.values(l.assigned || {}).forEach(a => ids.forEach(id => {
        if (!a[id]) return;
        a[id] = a[id].filter(k => k < today);
        if (!a[id].length) delete a[id];
    }));
    l.names.forEach(n => { if (ids.includes(n.id) && nameCadence(l, n) !== 'week') delete n.wd; });
    placeNewNames(db, l);
}

function nextDateText(list, name) {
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
        <div class="list-card-wrap" data-sort-id="${l.id}">
        <button type="button" class="card list-card" onclick="showLists(${l.id})">
            <span class="list-card-head"><span class="list-card-name">${esc(l.name)}</span><span class="prayer-meta">${countText(l)}</span></span>
            <span class="list-card-rhythm">${svg('repeat')}${esc(describeList(l))}</span>
            <span class="list-card-progress"><span class="progress-track"><span class="progress-fill gold" style="width:${pct}%"></span></span><span class="prayer-meta">${progressText(pr)}</span></span>
        </button>
        ${db.lists.length > 1 ? `<div class="drag-handle" role="button" tabindex="0" aria-label="Drag to move ${esc(l.name)}">≡</div>` : ''}
        </div>`;
    }).join('');
    el.innerHTML = `
        <p class="intro">Groups of names the app spreads across the month for you: church families, missionaries, friends far away.</p>
        <button type="button" class="btn-primary" onclick="openListForm()">+ New list</button>
        <div class="list-cards">${cards || '<p class="empty">No lists yet. Paste in a list of names and choose how often to pray for each one.</p>'}</div>
        ${db.lists.length > 1 ? '<p class="hint-small">Drag ≡ to put the lists that matter most at the top. Today follows this order.</p>' : ''}
        ${scheduledListHtml(db)}`;
    makeSortable(el.querySelector('.list-cards'), ids => {
        const db = getDB();
        db.lists.sort((a, b) => ids.indexOf(String(a.id)) - ids.indexOf(String(b.id)));
        saveDB(db);
    });
}

// Drag-to-reorder for the Lists page: items carry data-sort-id and a .drag-handle; onDrop gets the new id order
// (as strings) of the items in the dropped item's group. Pointer events cover mouse, pen and touch alike;
// Up/Down arrows on a focused handle move it too.
function makeSortable(container, onDrop) {
    if (!container) return;
    const siblings = item => [...item.parentNode.children].filter(x => x.dataset.sortId !== undefined);
    const done = item => onDrop(siblings(item).map(x => x.dataset.sortId));
    container.querySelectorAll('.drag-handle').forEach(h => {
        const item = h.closest('[data-sort-id]');
        h.addEventListener('pointerdown', e => {
            if (e.button !== 0) return;
            e.preventDefault();
            h.setPointerCapture(e.pointerId);
            item.classList.add('dragging');
            const before = siblings(item).map(x => x.dataset.sortId).join();
            let x = e.clientX, y = e.clientY, raf = 0;
            // The visible band between the sticky header and the tab bar.
            const band = () => {
                const head = document.querySelector('.app-head'), bar = document.querySelector('.tabbar');
                return [head ? head.getBoundingClientRect().bottom : 0, bar ? bar.getBoundingClientRect().top : window.innerHeight];
            };
            const place = () => {
                const [top, bottom] = band(), py = Math.min(Math.max(y, top + 4), bottom - 4);
                const hit = document.elementFromPoint(x, py);
                const over = hit && hit.closest('[data-sort-id]');
                if (!over || over === item || over.parentNode !== item.parentNode) return;
                // Move the neighbour, not the dragged item: re-inserting the item would drop the pointer capture.
                const sib = siblings(item), down = sib.indexOf(over) > sib.indexOf(item);
                const r = over.getBoundingClientRect();
                if (down && py > r.top + r.height / 2) item.parentNode.insertBefore(over, item);
                else if (!down && py < r.top + r.height / 2) item.parentNode.insertBefore(over, item.nextSibling);
            };
            // Keep scrolling while the finger rests near (or past) the top or bottom of that band.
            const edge = () => {
                const [top, bottom] = band();
                const dy = y < top + 40 ? -10 : y > bottom - 40 ? 10 : 0;
                if (dy) { window.scrollBy(0, dy); place(); }
                raf = requestAnimationFrame(edge);
            };
            raf = requestAnimationFrame(edge);
            const move = ev => { x = ev.clientX; y = ev.clientY; place(); };
            const up = () => {
                cancelAnimationFrame(raf);
                h.removeEventListener('pointermove', move);
                h.removeEventListener('pointerup', up);
                h.removeEventListener('pointercancel', up);
                item.classList.remove('dragging');
                if (siblings(item).map(x => x.dataset.sortId).join() !== before) done(item);
            };
            h.addEventListener('pointermove', move);
            h.addEventListener('pointerup', up);
            h.addEventListener('pointercancel', up);
        });
        h.addEventListener('keydown', e => {
            if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
            e.preventDefault();
            const sib = siblings(item), i = sib.indexOf(item), j = e.key === 'ArrowUp' ? i - 1 : i + 1;
            if (j < 0 || j >= sib.length) return;
            item.parentNode.insertBefore(item, e.key === 'ArrowUp' ? sib[j] : sib[j].nextSibling);
            h.focus();
            done(item);
        });
    });
}

function renderListPage(db, l, el) {
    const pr = listProgress(db, new Date())[l.id];
    const pct = pr.total ? Math.round(pr.done / pr.total * 100) : 0;
    const row = (n, i, arr) => `
            <div class="name-row" data-sort-id="${n.id}">
                <div class="prayer-content"><div class="prayer-text">${esc(n.text)}</div><div class="prayer-meta">${esc(nameWhen(l, n))}</div></div>
                <button type="button" class="more-btn" aria-label="Options for ${esc(n.text)}" onclick="openListNameMenu(${l.id}, ${n.id})">⋯</button>
                ${arr.length > 1 ? `<div class="drag-handle" role="button" tabindex="0" aria-label="Drag to move ${esc(n.text)}">≡</div>` : ''}
            </div>`;
    const secs = listSections(l);
    const loose = l.names.filter(n => !n.section);
    let body = loose.length || !secs.length ? `<div class="group-card">${loose.map(row).join('') || '<p class="empty">No names yet.</p>'}</div>` : '';
    secs.forEach((sec, i) => {
        const ns = l.names.filter(n => n.section === sec);
        body += `
        <div class="prayer-group-title sub-head">
            <span>${esc(sec)} · ${ns.length}</span>
            <button type="button" class="more-btn small" aria-label="Options for ${esc(sec)}" onclick="openSectionMenu(${l.id}, ${i})">⋯</button>
        </div>
        <div class="group-card">${ns.map(row).join('') || '<p class="empty small">Empty for now. Use ⋯ on a name to move it here.</p>'}</div>`;
    });
    el.innerHTML = `
        <button type="button" class="link-btn back" onclick="showLists()">${svg('left')} All lists</button>
        <div class="card list-page-head">
            <h2>${esc(l.name)}</h2>
            <div class="list-card-rhythm">${svg('repeat')}${esc(describeList(l))} · ${countText(l)}</div>
            <div class="list-card-progress"><span class="progress-track"><span class="progress-fill gold" style="width:${pct}%"></span></span><span class="prayer-meta">${progressText(pr)}</span></div>
            <div class="btn-row">
                <button type="button" class="btn-outline small" onclick="openListForm(${l.id})">Edit list</button>
                <button type="button" class="btn-outline small" onclick="openListForm(${l.id}, true)">Add names</button>
                <button type="button" class="btn-outline small" onclick="addSection(${l.id})">Add sub-list</button>
            </div>
        </div>
        ${body}
        <button type="button" class="link-btn danger" onclick="deleteList(${l.id})">Delete this list</button>`;
    // Reorder names within their own group (loose names, or one sub-list).
    el.querySelectorAll('.group-card').forEach(card => makeSortable(card, ids => {
        const db = getDB(), list = db.lists.find(x => x.id === l.id);
        if (!list) return;
        const moved = ids.map(id => list.names.find(n => String(n.id) === id));
        let k = 0;
        list.names = list.names.map(n => ids.includes(String(n.id)) ? moved[k++] : n);
        saveDB(db);
    }));
}

// Ask for a sub-list name; then(name) runs with a fresh, trimmed, non-empty name.
function askSectionName(title, prefill, then) {
    showModal(title, [
        { text: "Save", bg: 'var(--gold)', color: 'white', action: (val) => { const v = (val || '').replace(/:+$/, '').trim(); if (v) then(v); } },
        { text: "Cancel", isCancel: true, action: () => {} }
    ], true, prefill);
}

function addSection(listId) {
    askSectionName('New sub-list name:', '', name => {
        const db = getDB();
        const l = db.lists.find(x => x.id === listId);
        if (!l) return;
        l.sections = listSections(l);
        if (!l.sections.includes(name)) l.sections.push(name);
        saveDB(db);
        renderCurrent();
        showToast(`${name} added. Use ⋯ on a name to move it in.`);
    });
}

function openSectionMenu(listId, i) {
    const db = getDB();
    const l = db.lists.find(x => x.id === listId);
    const sec = l && listSections(l)[i];
    if (!sec) return;
    const later = fn => () => setTimeout(fn, 250);
    const secCad = l.cadence !== 'each' && l.secCad && rhythmLabels[l.secCad[sec]] ? l.secCad[sec] : null;
    showModal(sec, [
        { text: l.cadence === 'each' ? 'How often for everyone in it…' : `How often: ${secCad ? rhythmLabels[secCad] : 'same as ' + l.name}`, action: later(() => chooseSectionRhythm(listId, sec)) },
        { text: "Rename", action: later(() => askSectionName('Rename sub-list:', sec, name => {
            l.sections = listSections(l).map(x => x === sec ? name : x).filter((x, j, a) => a.indexOf(x) === j);
            l.names.forEach(n => { if (n.section === sec) n.section = name; });
            if (l.secCad && l.secCad[sec]) { l.secCad[name] = l.secCad[sec]; delete l.secCad[sec]; }
            saveDB(db);
            renderCurrent();
        })) },
        { text: "Remove sub-list (keep the names)", action: () => {
            const snap = snapshotNow();
            l.sections = listSections(l).filter(x => x !== sec);
            l.names.forEach(n => { if (n.section === sec) delete n.section; });
            if (l.secCad && l.secCad[sec]) { delete l.secCad[sec]; replaceNames(db, l, l.names.map(n => n.id)); }
            commitWithUndo(db, snap, `${sec} removed; its names stay in ${l.name}`);
            renderCurrent();
        }},
        { text: "Cancel", isCancel: true, action: () => {} }
    ]);
}

function moveNameToSection(listId, nameId) {
    const db = getDB();
    const l = db.lists.find(x => x.id === listId);
    const n = l && l.names.find(x => x.id === nameId);
    if (!n) return;
    const put = sec => {
        if (sec) { n.section = sec; l.sections = listSections(l); if (!l.sections.includes(sec)) l.sections.push(sec); }
        else delete n.section;
        saveDB(db);
        renderCurrent();
        showToast(sec ? `Moved to ${sec}` : 'Moved out of the sub-list');
    };
    const opts = listSections(l).filter(sec => sec !== n.section).map(sec => ({ text: sec, action: () => put(sec) }));
    if (n.section) opts.push({ text: 'No sub-list', action: () => put('') });
    opts.push({ text: 'New sub-list…', action: () => setTimeout(() => askSectionName('New sub-list name:', '', put), 250) });
    opts.push({ text: "Cancel", isCancel: true, action: () => {} });
    showModal(`Move ${n.text} to:`, opts);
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
    opts.push({ text: "Add a point", action: later(() => addListPoint(listId, nameId)) });
    opts.push({ text: `How often: ${rhythmLabels[nameCadence(l, n)]}${l.cadence !== 'each' && cadenceSource(l, n) !== 'own' ? ' (as ' + (cadenceSource(l, n) === 'section' ? n.section : l.name) + ')' : ''}`, action: later(() => chooseRhythm(listId, nameId)) });
    opts.push({ text: n.boost ? `Extra prayer days: ${describeExtra(n.boost).replace(/^on /, '')}` : 'Add extra prayer days…', action: later(() => editBoost(listId, nameId)) });
    opts.push({ text: n.section ? `Move to another sub-list` : `Move to a sub-list`, action: later(() => moveNameToSection(listId, nameId)) });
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

// Pick how often one person comes up. In a per-person list it's theirs; in any other list it overrides
// the list (or sub-list) for just them, and "Same as …" goes back to following it.
function chooseRhythm(listId, nameId) {
    const db = getDB();
    const l = db.lists.find(x => x.id === listId);
    const n = l && l.names.find(x => x.id === nameId);
    if (!n) return;
    const each = l.cadence === 'each';
    const cur = nameCadence(l, n), mine = each || cadenceSource(l, n) === 'own';
    const groupName = n.section && l.secCad && rhythmLabels[l.secCad[n.section]] ? n.section : l.name;
    const set = v => {
        const snap = snapshotNow();
        if (each) n.cadence = v; else if (v) n.own = v; else delete n.own;
        replaceNames(db, l, [n.id]);
        commitWithUndo(db, snap, `${n.text}: ${rhythmLabels[nameCadence(l, n)].toLowerCase()}`);
        renderCurrent();
    };
    const opts = RHYTHM_OPTS.map(([v, label]) => ({ text: (mine && v === cur ? '✓ ' : '') + label, action: () => { if (!(mine && v === cur)) set(v); } }));
    if (!each) {
        const base = Object.assign({}, n); delete base.own;
        opts.unshift({ text: `${mine ? '' : '✓ '}Same as ${groupName} (${rhythmLabels[nameCadence(l, base)]})`, action: () => { if (mine) set(null); } });
    }
    opts.push({ text: 'Cancel', isCancel: true, action: () => {} });
    showModal(`How often for ${n.text}?`, opts);
}

// A sub-list's own rhythm. In a per-person list, it sets everyone in the sub-list at once.
function chooseSectionRhythm(listId, sec) {
    const db = getDB();
    const l = db.lists.find(x => x.id === listId);
    if (!l) return;
    const ids = l.names.filter(n => n.section === sec).map(n => n.id);
    const each = l.cadence === 'each';
    const cur = !each && l.secCad && rhythmLabels[l.secCad[sec]] ? l.secCad[sec] : null;
    const set = v => {
        const snap = snapshotNow();
        if (each) l.names.forEach(n => { if (n.section === sec) n.cadence = v; });
        else { l.secCad = l.secCad || {}; if (v) l.secCad[sec] = v; else delete l.secCad[sec]; }
        replaceNames(db, l, ids);
        commitWithUndo(db, snap, `${sec}: ${v ? rhythmLabels[v].toLowerCase() : 'same as ' + l.name}`);
        renderCurrent();
    };
    const listRhythm = (cadenceLabels[l.cadence] || '').replace(/^Each /, '');
    showModal(`How often for everyone in ${sec}?` + (each ? '' : '\nAnyone with their own setting keeps it.'), [
        ...(each ? [] : [{ text: `${cur ? '' : '✓ '}Same as ${l.name} (${listRhythm})`, action: () => { if (cur) set(null); } }]),
        ...RHYTHM_OPTS.map(([v, label]) => ({ text: (cur === v ? '✓ ' : '') + label, action: () => { if (cur !== v) set(v); } })),
        { text: 'Cancel', isCancel: true, action: () => {} }
    ]);
}

// ---- New / edit list sheet ----

function openListForm(id, focusNames) {
    const l = id ? getDB().lists.find(x => x.id === id) : null;
    LF = l ? { mode: 'edit', id, cadence: l.cadence, order: l.order || 'balanced', skip: (l.skip || []).slice(),
               rhythms: Object.fromEntries(l.names.map(n => [n.text, nameCadence(l, n) === 'each' ? 'month' : nameCadence(l, n)])) }
           : { mode: 'new', cadence: 'month', order: 'balanced', skip: [], rhythms: {} };
    document.getElementById('listTitle').innerText = l ? 'Edit list' : 'New prayer list';
    document.getElementById('lfSaveBtn').innerText = l ? 'Save changes' : 'Create list';
    document.getElementById('lfName').value = l ? l.name : '';
    document.getElementById('lfNames').value = l ? namesToText(l) + (focusNames ? '\n' : '') : '';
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
function lfRhythm(sel) { LF.rhythms[sel.dataset.name] = sel.value; renderListPreview(); }

// In a per-person list: one "how often" choice for each name in the box.
function renderRhythms(names) {
    const box = document.getElementById('lfRhythms');
    if (LF.cadence !== 'each' || !names.length) { box.innerHTML = ''; box.hidden = true; return; }
    box.hidden = false;
    const seen = new Set();
    box.innerHTML = `<span class="ap-hint">How often for each person</span>` + names.filter(x => !seen.has(x.text) && seen.add(x.text)).map(x => {
        const v = LF.rhythms[x.text] || 'month';
        return `<label class="lf-rhythm"><span>${esc(x.text)}</span><select data-name="${esc(x.text)}" onchange="lfRhythm(this)" aria-label="How often for ${esc(x.text)}">${
            RHYTHM_OPTS.map(([o, t]) => `<option value="${o}" ${o === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
    }).join('');
}
function lfSkip(i) { const k = LF.skip.indexOf(i); k > -1 ? LF.skip.splice(k, 1) : LF.skip.push(i); renderListOpts(); }

function renderListOpts() {
    const seg = (field, opts) => opts.map(([v, label]) => `<button type="button" class="${LF[field] === v ? 'on' : ''}" aria-pressed="${LF[field] === v}" onclick="lfSet('${field}', '${v}')">${label}</button>`).join('');
    document.getElementById('lfCadence').innerHTML = seg('cadence', CADENCE_OPTS);
    document.getElementById('lfOrder').innerHTML = seg('order', [['balanced', 'Lightest days'], ['inOrder', 'In list order']]);
    document.getElementById('lfSkip').innerHTML = weekDays.map((d, i) => apChip(LF.skip.includes(i), d.substring(0, 3), undefined, `lfSkip(${i})`)).join('');
    renderListPreview();
}

// Lines → [{ text, section }]. A line ending in a colon ("Elders:") starts a sub-list.
function parseNames(text) {
    const out = [];
    let section = '';
    text.split('\n').forEach(raw => {
        const t = raw.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, '').trim();
        if (!t) return;
        const head = t.match(/^(.+?):$/);
        if (head) { section = head[1].trim(); return; }
        out.push({ text: t, section });
    });
    return out;
}

// Sub-list names in the order they appear in the box (including ones with no names yet).
function parseSections(text) {
    const out = [];
    text.split('\n').forEach(raw => {
        const m = raw.trim().match(/^(.+?):$/);
        if (m && !out.includes(m[1].trim())) out.push(m[1].trim());
    });
    return out;
}

// Preview next month (a full, typical month) with this list added.
function renderListPreview() {
    if (!LF) return;
    const names = parseNames(document.getElementById('lfNames').value);
    const name = document.getElementById('lfName').value.trim();
    renderRhythms(names);
    const secCount = parseSections(document.getElementById('lfNames').value).length;
    document.getElementById('lfCount').innerText = names.length ? `${names.length} ${names.length === 1 ? 'name' : 'names'}${secCount ? ` · ${secCount} sub-list${secCount === 1 ? '' : 's'}` : ''}` : '';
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
    const tmp = { id: -1, name, cadence: LF.cadence, order: LF.order, skip: LF.skip.slice(), assigned: {}, names: names.map((x, i) => ({ id: -2 - i, text: x.text, cadence: LF.rhythms[x.text] || 'month' })) };
    sim.lists.push(tmp);
    const t = new Date(), next = new Date(t.getFullYear(), t.getMonth() + 1, 1);
    const open = weekDays.length - LF.skip.length;
    let cells, headline;
    const perDay = avg => Math.round(avg) <= 1 ? 'About 1 name a day' : `About ${Math.round(avg)} names a day`;
    if (LF.cadence === 'each') {
        assignWeekly(sim, tmp, true);
        assignList(sim, tmp, next.getFullYear(), next.getMonth(), 1);
        const a = tmp.assigned[monthKey(next)] || {};
        const dim = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
        const per = Array.from({ length: dim }, (_, i) => tmp.names.filter(n => n.wd === wdIndex(new Date(next.getFullYear(), next.getMonth(), i + 1))).length);
        Object.values(a).flat().forEach(k => { per[Number(k.slice(8)) - 1]++; });
        const counts = RHYTHM_OPTS.map(([v, t]) => [tmp.names.filter(n => nameCadence(tmp, n) === v).length, t.toLowerCase()]).filter(c => c[0]);
        headline = counts.map(([c, t]) => `${c} ${t}`).join(' · ');
        cells = `<div class="ap-strip">${per.map((n, i) => `<span class="${n ? 'on' : ''}" title="${n} on day ${i + 1}">${n > 1 ? n : ''}</span>`).join('')}</div>`;
    } else if (LF.cadence === 'week') {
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
    const sub = LF.cadence === 'each' ? `${monthName}, with everyone on their own rhythm.` : LF.cadence === 'quarter' ? `A third of the names each month, so everyone every 3 months.` :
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
    const sections = parseSections(document.getElementById('lfNames').value);
    if (!name || !names.length || LF.skip.length === 7) return;
    const withSection = (obj, sec) => { if (sec) obj.section = sec; else delete obj.section; return obj; };
    // Per-person lists keep a rhythm on each name; other lists use the list's.
    const withRhythm = obj => { if (LF.cadence === 'each') obj.cadence = LF.rhythms[obj.text] || 'month'; else delete obj.cadence; return obj; };
    const db = getDB();
    const t = new Date(), y = t.getFullYear(), mo = t.getMonth(), mk = monthKey(t);
    let list, msg;
    if (LF.mode === 'new') {
        const base = Date.now();
        list = { id: base, name, cadence: LF.cadence, order: LF.order, skip: LF.skip.slice(), start: dateKey(t), assigned: {}, sections,
                 names: names.map((x, i) => withRhythm(withSection({ id: base + i + 1, text: x.text }, x.section))) };
        db.lists.push(list);
        assignWeekly(db, list, true);
        if (listHasMonthly(list)) assignList(db, list, y, mo, t.getDate());
        msg = `${name} created`;
    } else {
        list = db.lists.find(x => x.id === LF.id);
        if (!list) return closeListForm();
        // Keep each name's id (and so its days) when its text is unchanged.
        const today = dateKey(t);
        const used = new Set(), base = Date.now();
        list.names = names.map((x, i) => {
            const hit = list.names.find(n => n.text === x.text && !used.has(n.id));
            if (hit) { used.add(hit.id); return withSection(hit, x.section); }
            return withSection({ id: base + i + 1, text: x.text, added: today }, x.section);
        });
        // A name whose rhythm changed is placed afresh from today on.
        const before = new Map(list.names.map(n => [n.id, nameCadence(list, n)]));
        list.sections = sections;
        const changed = list.cadence !== LF.cadence || (list.order || 'balanced') !== LF.order ||
            JSON.stringify((list.skip || []).slice().sort()) !== JSON.stringify(LF.skip.slice().sort());
        Object.assign(list, { name, cadence: LF.cadence, order: LF.order, skip: LF.skip.slice() });
        list.names.forEach(withRhythm);
        list.assigned = list.assigned || {};
        Object.keys(list.assigned).forEach(k => { if (k > mk) delete list.assigned[k]; });   // later months are spread fresh
        const cur = list.assigned[mk] || {};
        list.names.forEach(n => {
            if (!cur[n.id] || !before.has(n.id) || before.get(n.id) === nameCadence(list, n)) return;
            cur[n.id] = cur[n.id].filter(k => k < today);
            if (!cur[n.id].length) delete cur[n.id];
        });
        if (!listHasMonthly(list)) list.assigned = {};
        assignWeekly(db, list, changed);
        if (listHasMonthly(list)) assignList(db, list, y, mo, t.getDate(), !changed);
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
