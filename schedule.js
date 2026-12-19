// Pure scheduling helpers (no DOM). Loaded as a classic script in the browser
// and required from Node for tests.
(function (root) {
    const weekDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const occLabels = [[1, '1st'], [2, '2nd'], [3, '3rd'], [4, '4th'], [-1, 'Last']];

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
        if (r.type === 'daily') return true;
        if (r.type === 'days') return r.wds.includes(wdIndex(d)) && (!r.end || dateKey(d) <= r.end);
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
        if (r.type === 'range' || r.type === 'until') return (r.end || r.start) < todayKey;
        if (r.type === 'days') return !!r.end && r.end < todayKey;
        if (r.type === 'date') return !r.yearly && r.date < todayKey;
        if (r.type === 'nth') return r.recurring === false && !!r.month && r.month < todayKey.slice(0, 7);
        return false;
    }

    function describePoint(r) {
        if (r.type === 'daily') return 'Every day';
        if (r.type === 'days') return 'Every ' + r.wds.slice().sort().map(i => weekDays[i].substring(0, 3)).join(', ') + (r.end ? ' until ' + parseDateKey(r.end).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '');
        if (r.type === 'until') return 'Until ' + parseDateKey(r.end).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        return describeRule({ rule: r });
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
        const consider = (p, key, t, list) => {
            if (shown.has(t)) return;
            const subs = (p.subs || []).filter(s => pointSurfaces(s, d));
            if (!subs.length) return;
            shown.add(t);
            out.push(list ? { p, key, subs, list } : { p, key, subs });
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

    // The rhythm one name follows: its own in a per-person list, else the list's.
    function nameCadence(list, n) {
        return list.cadence === 'each' ? (rhythmLabels[n.cadence] ? n.cadence : 'month') : list.cadence;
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


    // ---- Reading a spoken "when" ("Two weeks", "December 31st", "next Tuesday", "every Wednesday") ----
    // Returns { sched, label }: sched is a point schedule, or null for "whenever they come up".
    // Returns { unknown: true } when the words can't be read.
    const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    const NUMW = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, couple: 2, few: 3 };
    const ORDW = { 1: 1, 2: 2, 3: 3, 4: 4, first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4, last: -1 };
    const DAYRE = /\b(mon|tue|wed|thu|fri|sat|sun)(day|sday|s|nesday|rsday|r|rs|urday)?s?\b/g;
    const DAYIDX = { mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 };
    const ORDINAL_DAY = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12,
        thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30 };

    function parseWhen(text, today) {
        const t0 = today ? new Date(today.getFullYear(), today.getMonth(), today.getDate()) : (() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); })();
        const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
        const short = d => d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
        const md = d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const dayList = wds => wds.length === 7 ? 'day' : wds.length === 5 && wds.every(i => i < 5) ? 'weekday' : wds.slice().sort().map(i => weekDays[i]).join(' & ');
        const one = d => ({ sched: { type: 'date', date: dateKey(d), yearly: false }, label: dateKey(d) === dateKey(t0) ? 'today' : 'on ' + short(d) });
        const range = (a, b) => b < a ? null : dateKey(a) === dateKey(b) ? one(a)
            : { sched: { type: 'range', start: dateKey(a), end: dateKey(b) }, label: dateKey(a) === dateKey(t0) ? `every day until ${md(b)}` : `every day ${md(a)} – ${md(b)}` };
        const num = w => /^\d+$/.test(w) ? parseInt(w, 10) : NUMW[w];

        let v = String(text || '').toLowerCase().replace(/[’']/g, '').replace(/[.,!?;]/g, ' ').replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/\s+/g, ' ').trim();
        v = v.replace(/^(and |just |only )?(on|for|starting|beginning)\s+/, '').replace(/\b(the next|next few|the coming|the following)\b(?=\s+\w+\s+(day|week|month))/g, '').replace(/\s+/g, ' ').trim();

        if (/^\d+$/.test(v)) { const n = parseInt(v, 10); return n === 0 ? { sched: null } : range(t0, plus(t0, Math.min(366, n) - 1)); }
        if (!v || /^(whenever|always|ongoing|any ?time|no end|indefinitely|forever|from now on)\b/.test(v) || /whenever|comes? up/.test(v)) return { sched: null };

        // A single day, or the last day of a span ("Christmas", "Dec 31", "next Tuesday", "the 15th", "12/31").
        function dateOf(s, allowPast) {
            s = s.replace(/^(on|the|this coming|this|coming|next|by|until|till|til|through|thru)\s+/, m => /next|this|coming/.test(m) ? m : '').trim();
            if (/^(today|tonight|now|this (morning|afternoon|evening))$/.test(s)) return t0;
            if (/^tomorrow( (morning|night|evening))?$/.test(s)) return plus(t0, 1);
            if (/^(the )?day after tomorrow$/.test(s)) return plus(t0, 2);
            const fix = d => (!allowPast && d < t0) ? new Date(d.getFullYear() + 1, d.getMonth(), d.getDate()) : d;
            const nthWd = (y, m, occ, wd) => { const f = new Date(y, m, 1); return new Date(y, m, 1 + (wd - wdIndex(f) + 7) % 7 + (occ - 1) * 7); };
            const hol = { 'christmas eve': [11, 24], 'christmas( day)?': [11, 25], 'new years eve': [11, 31], 'new years( day)?': [0, 1], 'valentines( day)?': [1, 14],
                '(the )?(fourth|4) of july|independence day': [6, 4], 'halloween': [9, 31] };
            for (const k in hol) if (new RegExp('^(' + k + ')$').test(s)) { const [m, dd] = hol[k]; let d = new Date(t0.getFullYear(), m, dd); return d < t0 ? new Date(d.getFullYear() + 1, m, dd) : d; }
            const floating = { 'thanksgiving( day)?': [10, 4, 3], 'mothers day': [4, 2, 6], 'fathers day': [5, 3, 6] };
            for (const k in floating) if (new RegExp('^(' + k + ')$').test(s)) { const [m, o, w] = floating[k]; let d = nthWd(t0.getFullYear(), m, o, w); return d < t0 ? nthWd(t0.getFullYear() + 1, m, o, w) : d; }
            let m;
            if ((m = s.match(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]* (next|this) week$/))) return plus(t0, (m[2] === 'next' ? 7 : 0) - wdIndex(t0) + DAYIDX[m[1]]);
            if ((m = s.match(/^(this coming |coming |next |this )?(mon|tue|wed|thu|fri|sat|sun)(day|sday|s|nesday|rsday|r|rs|urday)?$/))) {
                const want = DAYIDX[m[2]], ahead = (want - wdIndex(t0) + 7) % 7;
                return plus(t0, ahead === 0 && m[1] === 'next ' ? 7 : ahead);
            }
            if ((m = s.match(/^in (?:a )?(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|couple|few)( of)? (day|week|month)s?$/)))
                return plus(t0, num(m[1]) * { day: 1, week: 7, month: 30 }[m[3]]);
            if ((m = s.match(/^a (week|month) from (today|now)$/))) return plus(t0, m[1] === 'week' ? 7 : 30);
            if ((m = s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/))) {
                const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : t0.getFullYear();
                const d = new Date(y, m[1] - 1, +m[2]);
                return d.getMonth() === m[1] - 1 ? (m[3] ? d : fix(d)) : null;
            }
            const dayNum = w => /^\d{1,2}$/.test(w) ? +w : ORDINAL_DAY[w];
            const mon = w => { const i = MONTHS.indexOf((w || '').slice(0, 3)); return i > -1 && /^(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?)$/.test(w) ? i : -1; };
            let mi = -1, dn, yr;
            if ((m = s.match(/^([a-z]+) (?:the )?(\d{1,2}|[a-z]+)(?: (\d{4}))?$/)) && mon(m[1]) > -1 && dayNum(m[2])) [mi, dn, yr] = [mon(m[1]), dayNum(m[2]), m[3]];
            else if ((m = s.match(/^(?:the )?(\d{1,2}|[a-z]+) of ([a-z]+)(?: (\d{4}))?$/)) && mon(m[2]) > -1 && dayNum(m[1])) [mi, dn, yr] = [mon(m[2]), dayNum(m[1]), m[3]];
            if (mi > -1) {
                const d = new Date(yr ? +yr : t0.getFullYear(), mi, dn);
                return d.getMonth() === mi ? (yr ? d : fix(d)) : null;
            }
            if ((m = s.match(/^(?:the )?(\d{1,2}|[a-z]+)$/)) && dayNum(m[1]) && dayNum(m[1]) <= 31) {   // "the 15th": this month, or next if it's past
                let d = new Date(t0.getFullYear(), t0.getMonth(), dayNum(m[1]));
                if (d < t0) d = new Date(t0.getFullYear(), t0.getMonth() + 1, dayNum(m[1]));
                return d.getDate() === dayNum(m[1]) ? d : null;
            }
            return null;
        }

        // How long: "two weeks", "a couple of weeks", "3 days", "a month", "the rest of the month", "this week", "next week", "this weekend".
        function spanEnd(s) {
            s = s.replace(/^(for|over)\s+/, '').trim();
            let m;
            if ((m = s.match(/^(?:a )?(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|couple|few)( of)? (day|week|month|year)s?$/))) {
                const n = num(m[1]);
                if (m[3] === 'month') return plus(new Date(t0.getFullYear(), t0.getMonth() + n, t0.getDate()), -1);
                if (m[3] === 'year') return plus(new Date(t0.getFullYear() + n, t0.getMonth(), t0.getDate()), -1);
                return plus(t0, n * (m[3] === 'week' ? 7 : 1) - 1);
            }
            if (/^((the )?rest of (the|this) month|this month|the month|end of (the )?month)$/.test(s)) return new Date(t0.getFullYear(), t0.getMonth() + 1, 0);
            if (/^((the )?rest of (the|this) week|this week|the week|end of (the )?week)$/.test(s)) return plus(t0, 6 - wdIndex(t0));
            if (/^((the )?rest of (the|this) year|this year|end of (the )?year)$/.test(s)) return new Date(t0.getFullYear(), 11, 31);
            return null;
        }

        let m;
        // "the next three Tuesdays", "3 Sundays", "the next two Mondays and Thursdays": those days, ending on the last one.
        if ((m = v.match(/^(?:for |on )?(?:the )?(?:next |coming |following )?(\d+|a|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|couple|few)(?: of)?(?: the)? ((?:(?:mon|tues|wednes|thurs|fri|satur|sun)days?(?: and | & | or |,? ?)?)+)$/)) && num(m[1])) {
            const n = Math.min(52, num(m[1]));
            const wl = [];
            (m[2].match(DAYRE) || []).forEach(x => { const i = DAYIDX[x.slice(0, 3)]; if (!wl.includes(i)) wl.push(i); });
            if (wl.length) {
                const dates = [];
                wl.forEach(i => { const first = plus(t0, (i - wdIndex(t0) + 7) % 7); for (let k = 0; k < n; k++) dates.push(plus(first, 7 * k)); });
                dates.sort((x, y) => x - y);
                const last = dates[dates.length - 1];
                if (n === 1 && wl.length === 1) return one(dates[0]);
                const list = dates.length <= 6 ? ' (' + dates.map((x, k) => k && x.getMonth() === dates[k - 1].getMonth() ? x.getDate() : md(x)).join(', ') + ')' : ', through ' + md(last);
                return { sched: { type: 'days', wds: wl.slice().sort(), end: dateKey(last) }, label: `on the next ${n} ${dayList(wl.slice().sort())}${wl.length > 1 || n > 1 ? 's' : ''}`.replace(/ & (\w+)s$/, 's & $1s') + list };
            }
        }
        // Spans that don't start today.
        if (/^(this )?weekend$/.test(v)) { const sat = plus(t0, (5 - wdIndex(t0) + 7) % 7); return wdIndex(t0) === 6 ? one(t0) : range(sat, plus(sat, 1)); }
        if (v === 'next weekend') { const sat = plus(t0, (5 - wdIndex(t0) + 7) % 7 + 7); return range(sat, plus(sat, 1)); }
        if (v === 'next week') { const mon = plus(t0, 7 - wdIndex(t0)); return range(mon, plus(mon, 6)); }
        if (v === 'next month') return range(new Date(t0.getFullYear(), t0.getMonth() + 1, 1), new Date(t0.getFullYear(), t0.getMonth() + 2, 0));
        if ((m = v.match(/^(?:from |between )?(.+?) (?:to|through|thru|until|till|til|and|-) (.+)$/)) && !/^(every|each)\b/.test(v) && !/\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*s\b/.test(v)) {
            const a = dateOf(m[1], true), b = a && dateOf(m[2], true);
            if (a && b) { const bb = b < a ? new Date(b.getFullYear() + 1, b.getMonth(), b.getDate()) : b; return range(a, bb); }
        }

        // Weekly and monthly patterns: "every Wednesday", "Mondays and Fridays", "weekdays", "the first Sunday of the month".
        let wds = [];
        if (/\bweekdays\b/.test(v.replace(/\s(for|over|until|till|til|through|thru)\s.+$/, ''))) wds = [0, 1, 2, 3, 4];
        else if (/\bweekends\b|\bevery weekend\b/.test(v)) wds = [5, 6];
        else (v.replace(/\s(for|over|until|till|til|through|thru)\s.+$/, '').match(DAYRE) || []).forEach(w => { const i = DAYIDX[w.slice(0, 3)]; if (!wds.includes(i)) wds.push(i); });
        const plural = /\b(mon|tues?|wednes|thurs?|fri|satur|sun)days\b|\bweekdays\b|\bweekends\b/.test(v);
        const every = /\b(every|each)\b/.test(v);
        // An end: "every Wednesday for a month", "Tuesdays until Christmas".
        let rest = v, end = null;
        const cut = v.match(/\s(for|over|until|till|til|through|thru)\s(.+)$/);
        if (cut) {
            end = /^(for|over)$/.test(cut[1]) ? spanEnd(cut[2]) : dateOf(cut[2]);
            if (end) rest = v.slice(0, cut.index).trim();
        }
        if ((m = rest.match(/^(?:on )?(?:the |every |each )?(first|second|third|fourth|last|[1-4]) ([a-z]+?)s? (?:of|in) (?:the |every |each )?month$/)) || (m = rest.match(/^(?:every|each) (first|second|third|fourth|last|[1-4]) ([a-z]+?)s?$/))) {
            const wd = DAYIDX[m[2].slice(0, 3)];
            if (wd !== undefined && !end) return { sched: { type: 'nth', occ: [ORDW[m[1]]], wds: [wd], recurring: true, month: monthKey(t0) }, label: `on the ${m[1] === 'last' ? 'last' : occLabels.find(([n]) => n === ORDW[m[1]])[1]} ${weekDays[wd]} of every month` };
        }
        if (/^(every ?day|daily|each day|all week|every single day)$/.test(rest)) return end ? range(t0, end) : { sched: { type: 'daily' }, label: 'every day' };
        if (wds.length && (every || plural) && /^(every |each |on )?((the )?(mon|tue|wed|thu|fri|sat|sun|weekday|weekend)[a-z]*( and | & | or |,? ?))+$/.test(rest + ' ')) {
            const sched = Object.assign({ type: 'days', wds: wds.slice().sort() }, end ? { end: dateKey(end) } : {});
            return { sched, label: `every ${dayList(sched.wds)}${end ? ' until ' + md(end) : ''}` };
        }
        // Yearly: "every December 31", "every year on March 3", "yearly on the 4th of July".
        if ((m = v.match(/^(?:every year on |each year on |yearly on |annually on |every |each )(.+?)(?: every year| each year| yearly| annually)?$/)) || (m = v.match(/^(.+?) (?:every year|each year|yearly|annually)$/))) {
            const d = dateOf(m[1]);
            if (d && !/^(next|this|coming)|^(mon|tue|wed|thu|fri|sat|sun)/.test(m[1])) return { sched: { type: 'date', date: dateKey(d), yearly: true }, label: `every year on ${md(d)}` };
        }

        // "until Christmas", "through Friday", "by the 31st".
        if ((m = v.match(/^(?:until|till|til|through|thru|up to|up until|by)\s+(.+)$/))) { const d = dateOf(m[1]); if (d) return range(t0, d); }
        const span = spanEnd(v);
        if (span) return range(t0, span);
        const d = dateOf(v);
        if (d) return one(d);
        return { unknown: true };
    }

    const api = { parseWhen, cadenceLabels, rhythmLabels, nameCadence, listHasMonthly, listDue, listItemsOn, weeklyListLoad, assignWeekly, assignList, evenOutMonth, describeList, pointSurfaces, pointApplies, pointExpired, describePoint, surfacedPoints, leastLoadedNthWeekday, rangeMatches, describeRange, leastLoadedWeekdays, weekDays, occLabels, pad2, dateKey, monthKey, wdIndex, parseDateKey, nthMatches, dateMatches, monthlyApplies, describeRule, dayLoad, assignSpread };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else Object.assign(root, api);
})(typeof window !== 'undefined' ? window : globalThis);
