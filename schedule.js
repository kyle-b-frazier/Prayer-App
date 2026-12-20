// Pure scheduling helpers (no DOM). Loaded as a classic script in the browser
// and required from Node for tests.
(function (root) {
    const weekDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const occLabels = [[1, '1st'], [2, '2nd'], [3, '3rd'], [4, '4th'], [-1, 'Last']];
    // Schedules that came from spoken words, stored on points and on monthly prayers alike.
    const EXTRA_TYPES = ['every', 'monthday', 'dates', 'days'];

    function pad2(n) { return String(n).padStart(2, '0'); }
    function dateKey(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }
    function monthKey(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`; }
    function wdIndex(d) { return (d.getDay() + 6) % 7; }
    function parseDateKey(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }

    function nthMatches(rule, d, month) {
        if (rule.recurring === false && month !== monthKey(d)) return false;
        if (!rule.wds.includes(wdIndex(d))) return false;
        const n = Math.ceil(d.getDate() / 7);
        const dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
        return rule.occ.includes(n) || (rule.occ.includes(-1) && d.getDate() + 7 > dim);
    }

    function dateMatches(rule, d) {
        if (dateKey(d) === rule.date) return true;
        return !!rule.yearly && rule.date.slice(5) === dateKey(d).slice(5);
    }

    // Period prayer: every day from r.start through r.end (inclusive).
    function rangeMatches(r, d) {
        const k = dateKey(d);
        return k >= r.start && k <= (r.end || r.start);
    }

    // Does monthly item m appear on date d?
    function monthlyApplies(m, d) {
        const r = m.rule;
        if (EXTRA_TYPES.includes(r.type)) return pointApplies({ sched: r }, d);
        if (r.end && r.type !== 'range' && dateKey(d) > r.end) return false;
        if (r.type === 'nth') return nthMatches(r, d, m.month);
        if (r.type === 'date') return dateMatches(r, d);
        if (r.type === 'range') return rangeMatches(r, d);
        return ((m.assigned || {})[monthKey(d)] || []).includes(dateKey(d));
    }

    // "Nov 3 – Nov 10 (8 days)"; adds the year when it isn't the current one.
    function describeRange(start, end) {
        end = end || start;
        const thisYear = new Date().getFullYear();
        const fmt = k => {
            const d = parseDateKey(k);
            return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: d.getFullYear() === thisYear ? undefined : 'numeric' });
        };
        const days = Math.round((parseDateKey(end) - parseDateKey(start)) / 86400000) + 1;
        return start === end ? fmt(start) : `${fmt(start)} – ${fmt(end)} (${days} days)`;
    }

    function describeRule(m) {
        const r = m.rule;
        if (EXTRA_TYPES.includes(r.type)) return describePoint(r);
        if (r.type === 'spread') return `${r.count}× ${r.recurring ? 'every month' : 'this month'}`;
        if (r.type === 'range') return describeRange(r.start, r.end);
        if (r.type === 'date') {
            const label = parseDateKey(r.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: r.yearly ? undefined : 'numeric' });
            return `${label}${r.yearly ? ' (yearly)' : ''}`;
        }
        const o = occLabels.filter(([n]) => r.occ.includes(n)).map(([, l]) => l).join(' & ');
        const w = r.wds.slice().sort().map(i => weekDays[i].substring(0, 3)).join('/');
        return `${o} ${w}${r.recurring === false ? ' (this month)' : ''}`;
    }

    // ---- Scheduled prayer points ----
    // A point (sub) may carry sched: {type: 'daily'|'days'|'nth'|'range'|'date'|'until', ...}.
    // On its days it brings its prayer onto the list, even if the prayer isn't normally there.
    // 'until' is the exception: it only shows on the prayer's usual days, from start to end.
    function pointApplies(s, d) {
        const r = s && s.sched;
        if (!r) return false;
        const k = dateKey(d);
        if (r.skip && r.skip.includes(k)) return false;   // a repeating day taken out by hand
        if (r.plus && r.plus.includes(k)) return true;    // a single day added by hand
        if ((r.end && k > r.end) || (r.start && k < r.start)) return false;
        if (r.type === 'daily') return true;
        if (r.type === 'days') return r.wds.includes(wdIndex(d));
        if (r.type === 'every') return Math.round((parseDateKey(k) - parseDateKey(r.start)) / 864e5) % r.n === 0;
        if (r.type === 'monthday') { const dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); return r.days.includes(d.getDate()) || (d.getDate() === dim && r.days.some(x => x > dim)); }
        if (r.type === 'dates') return r.dates.includes(k);
        if (r.type === 'nth') return nthMatches(r, d, r.month);
        if (r.type === 'range' || r.type === 'until') return rangeMatches(r, d);
        if (r.type === 'date') return dateMatches(r, d);
        return false;
    }

    // Does point s bring its prayer onto days it isn't normally on?
    function pointSurfaces(s, d) { return pointApplies(s, d) && s.sched.type !== 'until'; }

    // True once a scheduled point can never come up again (todayKey = 'YYYY-MM-DD').
    function pointExpired(s, todayKey) {
        const r = s && s.sched;
        if (!r) return false;
        if (r.plus && r.plus.some(k => k >= todayKey)) return false;
        if (r.type === 'range' || r.type === 'until') return (r.end || r.start) < todayKey;
        if (r.type === 'dates') return r.dates.every(k => k < todayKey);
        if (r.end && r.end < todayKey) return true;
        if (r.type === 'date') return !r.yearly && r.date < todayKey;
        if (r.type === 'nth') return r.recurring === false && !!r.month && r.month < todayKey.slice(0, 7);
        return false;
    }

    // A season of extra prayer, in words that read mid-sentence: "every day until Mar 28".
    function describeExtra(r) {
        const md = k => parseDateKey(k).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        if (r.type === 'range') return r.start <= dateKey(new Date()) ? `every day until ${md(r.end)}` : `every day ${md(r.start)} – ${md(r.end)}`;
        if (r.type === 'date') return 'on ' + md(r.date);
        if (r.type === 'dates') {
            const ks = r.dates.filter(k => k >= dateKey(new Date())), all = ks.length ? ks : r.dates;
            if (all.length <= 4) return 'on ' + all.map((k, i) => i && k.slice(0, 7) === all[i - 1].slice(0, 7) ? String(+k.slice(8)) : md(k)).join(', ').replace(/, ([^,]+)$/, ' & $1');
            return `on ${all.length} days, ${md(all[0])} – ${md(all[all.length - 1])}`;
        }
        if (r.type === 'days') {
            const wds = r.wds.slice().sort(), names = wds.map(i => weekDays[i].substring(0, 3));
            const every = wds.length === 7 ? 'every day' : 'every ' + names.join(', ').replace(/, ([^,]+)$/, ' & $1');
            const today = dateKey(new Date());
            const more = (r.plus || []).filter(k => k >= today).length;
            return every + (r.start && r.start > today ? ' from ' + md(r.start) : '') + (r.end ? ' until ' + md(r.end) : '') + (more ? ` + ${more} more ${more === 1 ? 'day' : 'days'}` : '');
        }
        return describePoint(r).replace(/^(Every|The|Until)\b/, w => w.toLowerCase());
    }

    function describePoint(r) {
        if (r.type === 'daily') return 'Every day';
        if (r.type === 'days') return 'Every ' + r.wds.slice().sort().map(i => weekDays[i].substring(0, 3)).join(', ') + (r.end ? ' until ' + parseDateKey(r.end).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '');
        if (r.type === 'until') return 'Until ' + parseDateKey(r.end).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const md = k => parseDateKey(k).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const until = r.end && r.type !== 'range' ? ' until ' + md(r.end) : '';
        if (r.type === 'every') {
            const wd = weekDays[wdIndex(parseDateKey(r.start))];
            const from = r.start > dateKey(new Date()) ? ' from ' + md(r.start) : '';
            if (r.n === 1) return 'Every day' + from + until;
            if (r.n % 7 === 0) return (r.n === 7 ? 'Every ' : r.n === 14 ? 'Every other ' : `Every ${r.n / 7} weeks on `) + wd + from + until;
            return (r.n === 2 ? 'Every other day' : `Every ${r.n} days`) + from + until;
        }
        if (r.type === 'monthday') return 'The ' + r.days.slice().sort((a, b) => a - b).map(n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th')).join(' & ') + ' of every month' + until;
        if (r.type === 'dates') return r.dates.map(md).join(', ');
        return describeRule({ rule: r }) + until;
    }

    // Prayers not normally on date d that have a point scheduled for d: [{ p, key, subs, list? }].
    // Special groups appear once even though each day holds its own copy. List names count too (key 'list').
    function surfacedPoints(db, d) {
        const today = weekDays[wdIndex(d)];
        const tag = p => p.groupId ? 'g' + p.groupId : 'p' + p.id;
        const shown = new Set((db[today] || []).map(tag));
        db.monthly.forEach(m => { if (monthlyApplies(m, d)) shown.add('m' + m.id); });
        const out = [];
        listItemsOn(db, d).forEach(x => shown.add('l' + x.list.id + ':' + x.name.id));
        // A prayer comes up off its usual days for a scheduled point, or for extra prayer in a season (p.boost).
        const consider = (p, key, t, list) => {
            if (shown.has(t)) return;
            const subs = (p.subs || []).filter(s => pointSurfaces(s, d));
            const boost = p.boost && pointApplies({ sched: p.boost }, d) ? p.boost : null;
            if (!subs.length && !boost) return;
            shown.add(t);
            out.push(Object.assign({ p, key, subs }, list ? { list } : {}, boost ? { boost } : {}));
        };
        weekDays.forEach(w => { if (w !== today) (db[w] || []).forEach(p => consider(p, w, tag(p))); });
        db.monthly.forEach(m => consider(m, 'monthly', 'm' + m.id));
        (db.lists || []).forEach(l => (l.names || []).forEach(n => consider(n, 'list', 'l' + l.id + ':' + n.id, l)));
        return out;
    }

    // Number of prayers shown on date d (everyday + weekday + monthly + ones brought up by points).
    function dayLoad(db, d) {
        let n = db.everyday.length + (db[weekDays[wdIndex(d)]] || []).length;
        db.monthly.forEach(m => { if (monthlyApplies(m, d)) n++; });
        return n + surfacedPoints(db, d).length + listItemsOn(db, d).length;
    }

    // Choose the m.rule.count least-loaded dates (earliest on ties) from fromDay.
    // Dates already picked before fromDay are kept and count toward the total.
    function assignSpread(db, m, year, month, fromDay) {
        const dim = new Date(year, month + 1, 0).getDate();
        const mk = monthKey(new Date(year, month, 1));
        m.assigned = m.assigned || {};
        const kept = (m.assigned[mk] || []).filter(k => Number(k.slice(8)) < fromDay);
        m.assigned[mk] = kept;
        const dates = [];
        for (let day = fromDay; day <= dim; day++) dates.push(new Date(year, month, day));
        const load = new Map(dates.map(d => [dateKey(d), dayLoad(db, d)]));
        // Cut the open days into equal slices, one per pick, and take the lightest day in each
        // (the one nearest the slice's middle on ties), so the dates are spread through the month.
        const n = Math.max(0, Math.min(m.rule.count - kept.length, dates.length));
        const picks = [];
        for (let i = 0; i < n; i++) {
            const slice = dates.slice(Math.floor(i * dates.length / n), Math.floor((i + 1) * dates.length / n));
            const mid = (slice.length - 1) / 2;
            let best = 0;
            slice.forEach((d, j) => {
                const lj = load.get(dateKey(d)), lb = load.get(dateKey(slice[best]));
                if (lj < lb || (lj === lb && Math.abs(j - mid) < Math.abs(best - mid))) best = j;
            });
            picks.push(dateKey(slice[best]));
        }
        m.assigned[mk] = kept.concat(picks).sort();
    }

    // Weekday names (Monday-first on ties) with the fewest prayers, least first.
    // Counts everyday + that weekday's own list; optionally ignores one weekly group (when editing it).
    function leastLoadedWeekdays(db, count, excludeGroupId) {
        const load = weekDays.map((d, i) => ({
            d, i,
            n: db.everyday.length + (db[d] || []).filter(p => !excludeGroupId || p.groupId !== excludeGroupId).length + weeklyListLoad(db, i)
        }));
        return load.sort((x, y) => x.n - y.n || x.i - y.i).slice(0, Math.max(1, Math.min(count, 7))).map(x => x.d);
    }

    // For a monthly "nth weekday" prayer: the weekday index (0 = Monday) whose matching dates
    // carry the fewest prayers over `months` months starting at year/month (0-based month).
    // With no weeks chosen, every occurrence of each weekday counts. Monday first on ties.
    function leastLoadedNthWeekday(db, occ, year, month, months) {
        const occs = occ && occ.length ? occ : [1, 2, 3, 4, -1];
        const totals = [0, 0, 0, 0, 0, 0, 0], counts = [0, 0, 0, 0, 0, 0, 0];
        for (let mi = 0; mi < Math.max(1, months || 1); mi++) {
            const dim = new Date(year, month + mi + 1, 0).getDate();
            for (let day = 1; day <= dim; day++) {
                const d = new Date(year, month + mi, day);
                const wd = wdIndex(d);
                if (nthMatches({ occ: occs, wds: [wd] }, d)) { totals[wd] += dayLoad(db, d); counts[wd]++; }
            }
        }
        // Average per matching date, so weekdays that occur 5 times in a month aren't penalised.
        const avg = totals.map((n, i) => counts[i] ? n / counts[i] : Infinity);
        let best = 0;
        avg.forEach((n, i) => { if (n < avg[best]) best = i; });
        return best;
    }


    // ---- Prayer lists ----
    // A list is many names sharing one rhythm. cadence:
    //   'week'    each name on one weekday (stored as name.wd), every week
    //   'month'   each name once a month
    //   'twice'   each name once in each half of the month (1st–15th, 16th–end)
    //   'quarter' a third of the names each month, so each name comes up every 3 months
    // order: 'balanced' puts names on the lightest days; 'inOrder' spaces them evenly in list order.
    //   'each'    every name has its own rhythm (name.cadence: week, twice, month or quarter; monthly if unset)
    // skip: weekday indexes (0 = Monday) the list never uses.
    // Dates for monthly cadences are stored per month: list.assigned['YYYY-MM'][nameId] = ['YYYY-MM-DD', ...].
    const cadenceLabels = { week: 'Each once a week', month: 'Each once a month', twice: 'Each twice a month', quarter: 'Each every 3 months', each: 'Each on their own rhythm' };
    const rhythmLabels = { week: 'Weekly', twice: 'Twice a month', month: 'Monthly', quarter: 'Every 3 months' };

    // A name's rhythm: in a per-person list, its own; otherwise its own override (name.own), then its
    // sub-list's (list.secCad[section]), then the list's.
    function nameCadence(list, n) {
        if (list.cadence === 'each') return rhythmLabels[n.cadence] ? n.cadence : 'month';
        if (rhythmLabels[n.own]) return n.own;
        const sc = n.section && list.secCad && list.secCad[n.section];
        return rhythmLabels[sc] ? sc : list.cadence;
    }
    // Where a name's rhythm comes from, for labels: 'own', 'section' or 'list'.
    function cadenceSource(list, n) {
        if (list.cadence === 'each' || rhythmLabels[n.own]) return 'own';
        return n.section && list.secCad && rhythmLabels[list.secCad[n.section]] ? 'section' : 'list';
    }
    const isWeekly = (l, n) => nameCadence(l, n) === 'week';
    // Whether any of the list's names are placed by month (anything but weekly).
    function listHasMonthly(l) { return (l.names || []).some(n => !isWeekly(l, n)); }

    // Names that come up in the given month (0-based month); weekly names are placed by weekday instead.
    function listDue(list, year, month) {
        const r = ((year * 12 + month) % 3 + 3) % 3;
        let q = 0;
        return list.names.filter(n => !isWeekly(list, n) && (nameCadence(list, n) !== 'quarter' || q++ % 3 === r));
    }

    // List names on date d: [{ list, name }].
    function listItemsOn(db, d) {
        const out = [], k = dateKey(d), mk = monthKey(d), wd = wdIndex(d);
        (db.lists || []).forEach(l => (l.names || []).forEach(n => {
            if (l.start && k < l.start) return;
            const on = isWeekly(l, n) ? n.wd === wd : (((l.assigned || {})[mk] || {})[n.id] || []).includes(k);
            if (on) out.push({ list: l, name: n });
        }));
        return out;
    }

    // Names from weekly lists on weekday index wd.
    function weeklyListLoad(db, wd) {
        return (db.lists || []).reduce((s, l) => s + (l.names || []).filter(n => isWeekly(l, n) && n.wd === wd).length, 0);
    }

    // Give each weekly-list name a weekday. With all = false only names without one (or on a skipped day) move.
    function assignWeekly(db, list, all) {
        list.names.forEach(n => { if (!isWeekly(list, n)) delete n.wd; });
        const weekly = list.names.filter(n => isWeekly(list, n));
        if (!weekly.length) return;
        const skip = list.skip || [];
        const wds = [0, 1, 2, 3, 4, 5, 6].filter(i => !skip.includes(i));
        if (!wds.length) wds.push(0);
        const todo = weekly.filter(n => all || n.wd === undefined || !wds.includes(n.wd));
        todo.forEach(n => { delete n.wd; });
        const load = weekDays.map((d, i) => db.everyday.length + (db[d] || []).length + weeklyListLoad(db, i));
        const own = weekDays.map((_, i) => weekly.filter(n => n.wd === i).length);
        todo.forEach((n, i) => {
            const wd = list.order === 'inOrder' ? wds[Math.floor(i * wds.length / todo.length)]
                : wds.reduce((b, x) => own[x] < own[b] || (own[x] === own[b] && load[x] < load[b]) ? x : b, wds[0]);
            n.wd = wd;
            load[wd]++;
            own[wd]++;
        });
    }

    // Spread a monthly-cadence list over one month (0-based), using days from fromDay on.
    // Dates before fromDay are kept; with keepFuture, every existing date is kept and only missing names get one.
    function assignList(db, list, year, month, fromDay, keepFuture) {
        if (!listHasMonthly(list)) return;
        const mk = monthKey(new Date(year, month, 1));
        const dim = new Date(year, month + 1, 0).getDate();
        const skip = list.skip || [];
        list.assigned = list.assigned || {};
        const old = list.assigned[mk] || {}, kept = {};
        Object.keys(old).forEach(id => {
            const ks = old[id].filter(k => keepFuture || Number(k.slice(8)) < fromDay);
            if (ks.length) kept[id] = ks;
        });
        list.assigned[mk] = kept;   // so the loads below don't count this list's old dates
        const all = [];
        for (let day = 1; day <= dim; day++) {
            const d = new Date(year, month, day);
            if (!skip.includes(wdIndex(d))) all.push(d);
        }
        const open = all.filter(d => d.getDate() >= fromDay);
        let due = listDue(list, year, month);
        const twice = n => nameCadence(list, n) === 'twice';
        // The month a list starts: begin at the normal pace instead of squeezing every name into the days left.
        // (Twice-a-month names just start with whichever half is left, and names added later (name.added) come up right away.)
        if (list.start && list.start.slice(0, 7) === mk) {
            const startDay = Number(list.start.slice(8));
            const left = all.filter(d => d.getDate() >= startDay).length;
            const rest = due.filter(n => !twice(n) && !n.added);
            const keep = new Set(rest.slice(0, Math.ceil(rest.length * left / Math.max(1, all.length))));
            due = due.filter(n => twice(n) || n.added || keep.has(n));
        }
        const slots = [];
        [[[[1, 15], [16, dim]], due.filter(twice)], [[[1, dim]], due.filter(n => !twice(n))]].forEach(([windows, names]) => windows.forEach(([a, b]) => {
            const dates = open.filter(d => d.getDate() >= a && d.getDate() <= b);
            if (!dates.length) return;
            const need = names.filter(n => !(kept[n.id] || []).some(k => { const x = Number(k.slice(8)); return x >= a && x <= b; }));
            need.forEach((n, i) => slots.push({ id: n.id, dates, i, count: need.length }));
        }));
        const load = new Map(open.map(d => [dateKey(d), dayLoad(db, d)]));
        // Names from this list already on each day, so the list itself is spread first and other prayers only break ties.
        const own = new Map(open.map(d => [dateKey(d), 0]));
        Object.values(kept).flat().forEach(k => { if (own.has(k)) own.set(k, own.get(k) + 1); });
        slots.forEach(s => {
            let pick;
            if (list.order === 'inOrder') pick = dateKey(s.dates[Math.floor(s.i * s.dates.length / s.count)]);
            else s.dates.forEach(d => {
                const k = dateKey(d);
                if (pick === undefined || own.get(k) < own.get(pick) || (own.get(k) === own.get(pick) && load.get(k) < load.get(pick))) pick = k;
            });
            load.set(pick, load.get(pick) + 1);
            own.set(pick, own.get(pick) + 1);
            kept[s.id] = (kept[s.id] || []).concat(pick).sort();
        });
    }

    // Re-spread everything that is placed by load (lists on 'balanced', and "a few times a month" prayers)
    // over the month from fromDay on. Earlier dates stay as they are.
    function evenOutMonth(db, year, month, fromDay) {
        const mk = monthKey(new Date(year, month, 1));
        const spreads = db.monthly.filter(m => m.rule.type === 'spread' && (m.assigned || {})[mk]);
        const lists = (db.lists || []).filter(l => listHasMonthly(l) && l.order !== 'inOrder' && (l.assigned || {})[mk]);
        spreads.forEach(m => { m.assigned[mk] = m.assigned[mk].filter(k => Number(k.slice(8)) < fromDay); });
        lists.forEach(l => {
            const a = l.assigned[mk];
            Object.keys(a).forEach(id => { a[id] = a[id].filter(k => Number(k.slice(8)) < fromDay); if (!a[id].length) delete a[id]; });
        });
        // Lists first: their many names set the shape, single prayers then fill the gaps.
        lists.forEach(l => assignList(db, l, year, month, fromDay));
        spreads.forEach(m => assignSpread(db, m, year, month, fromDay));
    }

    function describeList(l) {
        const parts = [cadenceLabels[l.cadence] || ''];
        if (l.order === 'inOrder') parts.push('in order');
        const skip = (l.skip || []).slice().sort();
        if (skip.length) parts.push('not ' + skip.map(i => weekDays[i].substring(0, 3)).join('/'));
        return parts.join(' · ');
    }


    const api = { describeExtra, cadenceSource, EXTRA_TYPES, cadenceLabels, rhythmLabels, nameCadence, listHasMonthly, listDue, listItemsOn, weeklyListLoad, assignWeekly, assignList, evenOutMonth, describeList, pointSurfaces, pointApplies, pointExpired, describePoint, surfacedPoints, leastLoadedNthWeekday, rangeMatches, describeRange, leastLoadedWeekdays, weekDays, occLabels, pad2, dateKey, monthKey, wdIndex, parseDateKey, nthMatches, dateMatches, monthlyApplies, describeRule, dayLoad, assignSpread };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else Object.assign(root, api);
})(typeof window !== 'undefined' ? window : globalThis);
