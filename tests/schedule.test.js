const test = require('node:test');
const assert = require('node:assert');
const S = require('../schedule.js');

const emptyDB = () => ({ Monday: [], Tuesday: [], Wednesday: [], Thursday: [], Friday: [], Saturday: [], Sunday: [], everyday: [], monthly: [] });
const d = (y, m, day) => new Date(y, m - 1, day);

test('nth weekday: 2nd Tuesday', () => {
    const r = { type: 'nth', occ: [2], wds: [1] };
    assert.ok(S.nthMatches(r, d(2026, 10, 13)));
    assert.ok(!S.nthMatches(r, d(2026, 10, 6)));
    assert.ok(!S.nthMatches(r, d(2026, 10, 20)));
});

test('nth weekday: last Friday handles 4- and 5-occurrence months', () => {
    const r = { type: 'nth', occ: [-1], wds: [4] };
    assert.ok(S.nthMatches(r, d(2026, 10, 30)));   // Oct 2026 has 5 Fridays
    assert.ok(!S.nthMatches(r, d(2026, 10, 23)));
    assert.ok(S.nthMatches(r, d(2026, 11, 27)));   // Nov 2026 has 4 Fridays
});

test('non-recurring nth only matches in its own month', () => {
    const r = { type: 'nth', occ: [1], wds: [0], recurring: false };
    assert.ok(S.nthMatches(r, d(2026, 10, 5), '2026-10'));
    assert.ok(!S.nthMatches(r, d(2026, 11, 2), '2026-10'));
});

test('date rule: one-off and yearly', () => {
    assert.ok(S.dateMatches({ date: '2026-10-20' }, d(2026, 10, 20)));
    assert.ok(!S.dateMatches({ date: '2026-10-20' }, d(2027, 10, 20)));
    assert.ok(S.dateMatches({ date: '2026-10-20', yearly: true }, d(2027, 10, 20)));
});

test('spread picks the least-loaded days, earliest on ties', () => {
    const db = emptyDB();
    db.Monday = [{}, {}];                 // Mondays heavy
    const m = { rule: { type: 'spread', count: 3 } };
    db.monthly.push(m);
    S.assignSpread(db, m, 2026, 9, 1);    // October 2026 (month is 0-based)
    const picks = m.assigned['2026-10'];
    assert.strictEqual(picks.length, 3);
    assert.ok(picks.every(k => S.wdIndex(S.parseDateKey(k)) !== 0));
    // One in each third of the month.
    assert.ok(picks[0] <= '2026-10-10' && picks[1] > '2026-10-10' && picks[1] <= '2026-10-20' && picks[2] > '2026-10-20');
});

test('spread respects fromDay and never exceeds available days', () => {
    const db = emptyDB();
    const m = { rule: { type: 'spread', count: 10 } };
    db.monthly.push(m);
    S.assignSpread(db, m, 2026, 9, 29);
    assert.deepStrictEqual(m.assigned['2026-10'], ['2026-10-29', '2026-10-30', '2026-10-31']);
});

test('spread balances against other monthly items', () => {
    const db = emptyDB();
    db.monthly.push({ rule: { type: 'date', date: '2026-10-01' } });
    const m = { rule: { type: 'spread', count: 1 } };
    db.monthly.push(m);
    S.assignSpread(db, m, 2026, 9, 1);
    assert.notStrictEqual(m.assigned['2026-10'][0], '2026-10-01');
});

test('leastLoadedWeekdays picks the emptiest weekdays, Monday first on ties', () => {
    const db = emptyDB();
    db.Monday = [{}, {}]; db.Tuesday = [{}]; db.Wednesday = [{}, {}, {}];
    db.Saturday = [{}]; db.Sunday = [{}, {}];
    assert.deepStrictEqual(S.leastLoadedWeekdays(db, 1), ['Thursday']);
    assert.deepStrictEqual(S.leastLoadedWeekdays(db, 3), ['Thursday', 'Friday', 'Tuesday']);
});

test('leastLoadedWeekdays counts everyday prayers equally and can exclude a group', () => {
    const db = emptyDB();
    db.everyday = [{}, {}];
    db.Monday = [{ groupId: 7 }]; db.Tuesday = [{}];
    assert.deepStrictEqual(S.leastLoadedWeekdays(db, 1), ['Wednesday']);
    db.Wednesday = [{}, {}]; db.Thursday = [{}]; db.Friday = [{}]; db.Saturday = [{}]; db.Sunday = [{}];
    assert.deepStrictEqual(S.leastLoadedWeekdays(db, 1, 7), ['Monday']);
});

test('range rule covers every day from start to end inclusive', () => {
    const m = { rule: { type: 'range', start: '2026-11-03', end: '2026-11-10' } };
    assert.ok(!S.monthlyApplies(m, d(2026, 11, 2)));
    assert.ok(S.monthlyApplies(m, d(2026, 11, 3)));
    assert.ok(S.monthlyApplies(m, d(2026, 11, 7)));
    assert.ok(S.monthlyApplies(m, d(2026, 11, 10)));
    assert.ok(!S.monthlyApplies(m, d(2026, 11, 11)));
});

test('range rule spans months and counts toward day load', () => {
    const db = emptyDB();
    db.monthly.push({ rule: { type: 'range', start: '2026-11-28', end: '2026-12-02' } });
    assert.strictEqual(S.dayLoad(db, d(2026, 12, 1)), 1);
    assert.strictEqual(S.dayLoad(db, d(2026, 12, 3)), 0);
});

test('describeRange shows day count', () => {
    const y = new Date().getFullYear();
    assert.strictEqual(S.describeRange(`${y}-11-03`, `${y}-11-10`), 'Nov 3 – Nov 10 (8 days)');
    assert.strictEqual(S.describeRange(`${y}-11-03`, `${y}-11-03`), 'Nov 3');
});

test('leastLoadedNthWeekday picks the weekday with the fewest prayers in the chosen week', () => {
    const db = emptyDB();
    db.Monday = [{}]; db.Tuesday = [{}]; db.Wednesday = [{}];
    db.Friday = [{}]; db.Saturday = [{}]; db.Sunday = [{}];
    assert.strictEqual(S.leastLoadedNthWeekday(db, [1], 2026, 10, 1), 3);   // Thursday
    // A dated prayer on the 1st Thursday of Nov 2026 (Nov 5) makes Thursday busier.
    db.monthly.push({ rule: { type: 'date', date: '2026-11-05' } });
    db.monthly.push({ rule: { type: 'date', date: '2026-11-05' } });
    assert.notStrictEqual(S.leastLoadedNthWeekday(db, [1], 2026, 10, 1), 3);
    // ...but not in the 2nd week.
    assert.strictEqual(S.leastLoadedNthWeekday(db, [2], 2026, 10, 1), 3);
});

test('leastLoadedNthWeekday with no week chosen considers every occurrence, Monday on ties', () => {
    assert.strictEqual(S.leastLoadedNthWeekday(emptyDB(), [], 2026, 10, 3), 0);
});

test('scheduled point applies only on its days and expires after', () => {
    const s = { text: 'Surgery', sched: { type: 'range', start: '2026-11-03', end: '2026-11-05' } };
    assert.ok(!S.pointApplies(s, d(2026, 11, 2)));
    assert.ok(S.pointApplies(s, d(2026, 11, 4)));
    assert.ok(!S.pointApplies({ text: 'plain' }, d(2026, 11, 4)));
    assert.ok(!S.pointExpired(s, '2026-11-05'));
    assert.ok(S.pointExpired(s, '2026-11-06'));
    assert.ok(!S.pointExpired({ sched: { type: 'date', date: '2026-01-01', yearly: true } }, '2026-11-06'));
    assert.ok(S.pointApplies({ sched: { type: 'days', wds: [0, 2] } }, d(2026, 11, 4)));   // Wed
});

test('surfacedPoints brings a Wednesday prayer onto other days of its point', () => {
    const db = emptyDB();
    const surgery = { id: 9, text: 'Surgery', sched: { type: 'range', start: '2026-11-02', end: '2026-11-04' } };
    db.Wednesday = [{ id: 1, text: 'Alex', subs: [surgery, { id: 8, text: 'Job' }] }];
    const mon = S.surfacedPoints(db, d(2026, 11, 2));
    assert.strictEqual(mon.length, 1);
    assert.strictEqual(mon[0].key, 'Wednesday');
    assert.deepStrictEqual(mon[0].subs.map(s => s.text), ['Surgery']);
    assert.strictEqual(S.surfacedPoints(db, d(2026, 11, 4)).length, 0);   // already on Wednesday's list
    assert.strictEqual(S.surfacedPoints(db, d(2026, 11, 5)).length, 0);   // range over
    assert.strictEqual(S.dayLoad(db, d(2026, 11, 2)), 1);
});

test('surfacedPoints shows a Special group once', () => {
    const db = emptyDB();
    const pt = () => ({ text: 'Trip', sched: { type: 'daily' } });
    db.Monday = [{ id: 1, groupId: 5, isSpecial: true, text: 'Mom', subs: [pt()] }];
    db.Thursday = [{ id: 2, groupId: 5, isSpecial: true, text: 'Mom', subs: [pt()] }];
    assert.strictEqual(S.surfacedPoints(db, d(2026, 11, 3)).length, 1);   // Tuesday
    assert.strictEqual(S.surfacedPoints(db, d(2026, 11, 2)).length, 0);   // Monday: already listed
});

test("'until' points show on the prayer's usual days only and never bring it up elsewhere", () => {
    const db = emptyDB();
    const pt = { id: 9, text: 'Recovery', sched: { type: 'until', start: '2026-11-01', end: '2026-11-22' } };
    db.Sunday = [{ id: 1, text: 'Malcomes Family', subs: [pt] }];
    assert.ok(S.pointApplies(pt, d(2026, 11, 15)));
    assert.ok(!S.pointApplies(pt, d(2026, 11, 29)));
    assert.strictEqual(S.surfacedPoints(db, d(2026, 11, 3)).length, 0);   // Tuesday: not brought up
    assert.ok(!S.pointExpired(pt, '2026-11-22'));
    assert.ok(S.pointExpired(pt, '2026-11-23'));
    assert.strictEqual(S.describePoint(pt.sched), 'Until Nov 22');
});

// ---- Prayer lists ----
const mkList = (n, extra) => Object.assign({ id: 1, name: 'L', cadence: 'month', order: 'balanced', skip: [], assigned: {},
    names: Array.from({ length: n }, (_, i) => ({ id: 100 + i, text: 'N' + i })) }, extra);
const datesOf = l => Object.values(l.assigned['2027-01'] || {}).flat();

test('monthly list: every name gets one date, about one a day', () => {
    const db = emptyDB(); const l = mkList(28); db.lists = [l];
    S.assignList(db, l, 2027, 0, 1);
    const a = l.assigned['2027-01'];
    assert.strictEqual(Object.keys(a).length, 28);
    assert.ok(Object.values(a).every(x => x.length === 1));
    assert.strictEqual(new Set(datesOf(l)).size, 28);   // no doubling up with 31 days available
});

test('monthly list respects skipped weekdays', () => {
    const db = emptyDB(); const l = mkList(20, { skip: [6] }); db.lists = [l];
    S.assignList(db, l, 2027, 0, 1);
    assert.ok(datesOf(l).every(k => S.wdIndex(S.parseDateKey(k)) !== 6));
});

test('twice-a-month list: one date in each half', () => {
    const db = emptyDB(); const l = mkList(5, { cadence: 'twice' }); db.lists = [l];
    S.assignList(db, l, 2027, 0, 1);
    Object.values(l.assigned['2027-01']).forEach(ks => {
        assert.strictEqual(ks.length, 2);
        assert.ok(Number(ks[0].slice(8)) <= 15 && Number(ks[1].slice(8)) >= 16);
    });
});

test('quarterly list: each name comes up once in three months', () => {
    const l = mkList(9, { cadence: 'quarter' });
    const seen = [0, 1, 2].flatMap(m => S.listDue(l, 2027, m).map(n => n.id));
    assert.strictEqual(seen.length, 9);
    assert.strictEqual(new Set(seen).size, 9);
});

test('in-order list spaces names evenly in list order', () => {
    const db = emptyDB(); const l = mkList(4, { order: 'inOrder' }); db.lists = [l];
    S.assignList(db, l, 2027, 0, 1);    // 31 days, 4 names
    const a = l.assigned['2027-01'];
    assert.deepStrictEqual([100, 101, 102, 103].map(id => a[id][0]), ['2027-01-01', '2027-01-08', '2027-01-16', '2027-01-24']);
});

test('list items show on their dates and count toward day load', () => {
    const db = emptyDB(); const l = mkList(1); db.lists = [l];
    S.assignList(db, l, 2027, 0, 1);
    const k = l.assigned['2027-01'][100][0];
    assert.strictEqual(S.listItemsOn(db, S.parseDateKey(k)).length, 1);
    assert.strictEqual(S.dayLoad(db, S.parseDateKey(k)), 1);
});

test('a list started mid-month begins at its normal pace', () => {
    const db = emptyDB(); const l = mkList(31, { start: '2027-01-17' }); db.lists = [l];
    S.assignList(db, l, 2027, 0, 17);   // 15 of 31 days left
    assert.strictEqual(Object.keys(l.assigned['2027-01']).length, 15);
    assert.ok(datesOf(l).every(k => k >= '2027-01-17'));
});

test('keepFuture only fills in names without a date', () => {
    const db = emptyDB(); const l = mkList(3); db.lists = [l];
    S.assignList(db, l, 2027, 0, 1);
    const before = JSON.stringify(l.assigned['2027-01']);
    l.names.push({ id: 999, text: 'New' });
    S.assignList(db, l, 2027, 0, 10, true);
    const a = l.assigned['2027-01'];
    assert.strictEqual(JSON.stringify({ 100: a[100], 101: a[101], 102: a[102] }), before);
    assert.ok(a[999][0] >= '2027-01-10');
});

test('weekly list puts names on the lightest weekdays', () => {
    const db = emptyDB(); db.Monday = [{}, {}];
    const l = mkList(6, { cadence: 'week' }); db.lists = [l];
    S.assignWeekly(db, l, true);
    assert.ok(l.names.every(n => n.wd !== 0));
    assert.strictEqual(new Set(l.names.map(n => n.wd)).size, 6);
    assert.strictEqual(S.listItemsOn(db, d(2027, 1, 5)).length, 1);   // a Tuesday
});

test('spread keeps its earlier dates when re-spread from mid-month', () => {
    const db = emptyDB();
    const m = { rule: { type: 'spread', count: 3 }, assigned: { '2027-01': ['2027-01-02', '2027-01-20', '2027-01-25'] } };
    db.monthly.push(m);
    S.assignSpread(db, m, 2027, 0, 10);
    const a = m.assigned['2027-01'];
    assert.strictEqual(a.length, 3);
    assert.strictEqual(a[0], '2027-01-02');
});

test('evenOutMonth evens out an uneven month and keeps past dates', () => {
    const db = emptyDB(); const l = mkList(10); db.lists = [l];
    // Everything piled onto the 20th and 21st, one already past on the 3rd.
    l.assigned['2027-01'] = { 100: ['2027-01-03'] };
    l.names.slice(1).forEach((n, i) => { l.assigned['2027-01'][n.id] = [i % 2 ? '2027-01-20' : '2027-01-21']; });
    S.evenOutMonth(db, 2027, 0, 10);
    const a = l.assigned['2027-01'];
    assert.deepStrictEqual(a[100], ['2027-01-03']);
    const later = Object.values(a).flat().filter(k => k >= '2027-01-10');
    assert.strictEqual(new Set(later).size, 9);
});

test('spread with no other prayers lands evenly through the month', () => {
    const db = emptyDB();
    const m = { rule: { type: 'spread', count: 3 } };
    db.monthly.push(m);
    S.assignSpread(db, m, 2027, 0, 1);
    const days = m.assigned['2027-01'].map(k => Number(k.slice(8)));
    assert.ok(days[1] - days[0] >= 8 && days[2] - days[1] >= 8, days.join(','));
});

test('balanced list fills one name per day before doubling up, even around busy weekdays', () => {
    const db = emptyDB(); db.Monday = [{}]; db.Saturday = [{}];
    const l = mkList(28); db.lists = [l];
    S.assignList(db, l, 2027, 0, 1);
    const per = {};
    datesOf(l).forEach(k => { per[k] = (per[k] || 0) + 1; });
    assert.ok(Object.values(per).every(n => n === 1));
});

test('weekly list names never show before the list started', () => {
    const db = emptyDB(); const l = mkList(7, { cadence: 'week', start: '2027-01-10' }); db.lists = [l];
    S.assignWeekly(db, l, true);
    assert.strictEqual(S.listItemsOn(db, d(2027, 1, 5)).length, 0);
    assert.strictEqual(S.listItemsOn(db, d(2027, 1, 12)).length, 1);
});

test('per-person list: each name follows its own rhythm', () => {
    const db = emptyDB();
    const l = { id: 1, name: 'People', cadence: 'each', order: 'balanced', skip: [], assigned: {}, names: [
        { id: 10, text: 'Weekly', cadence: 'week' }, { id: 11, text: 'Twice', cadence: 'twice' },
        { id: 12, text: 'Monthly', cadence: 'month' }, { id: 13, text: 'Unset' },
        { id: 14, text: 'Q1', cadence: 'quarter' }, { id: 15, text: 'Q2', cadence: 'quarter' }, { id: 16, text: 'Q3', cadence: 'quarter' }] };
    db.lists = [l];
    S.assignWeekly(db, l, true);
    S.assignList(db, l, 2027, 0, 1);
    const a = l.assigned['2027-01'];
    assert.ok(l.names[0].wd !== undefined && !a[10], 'weekly name gets a weekday, not dates');
    assert.ok(l.names.slice(1).every(n => n.wd === undefined));
    assert.equal(a[11].length, 2);
    assert.ok(Number(a[11][0].slice(8)) <= 15 && Number(a[11][1].slice(8)) >= 16, 'one date in each half');
    assert.equal(a[12].length, 1);
    assert.equal(a[13].length, 1, 'no rhythm set means monthly');
    assert.equal([14, 15, 16].filter(id => a[id]).length, 1, 'a third of the quarterly names each month');
    // The weekly name shows on its weekday every week.
    const wd = l.names[0].wd;
    const days = Array.from({ length: 31 }, (_, i) => d(2027, 1, i + 1)).filter(x => S.listItemsOn(db, x).some(it => it.name.id === 10));
    assert.ok(days.length >= 4 && days.every(x => S.wdIndex(x) === wd));
    assert.equal(S.weeklyListLoad(db, wd), 1);
    assert.ok(S.listHasMonthly(l));
});

test('per-person list with only weekly names needs no monthly spread', () => {
    const db = emptyDB();
    const l = { id: 1, name: 'People', cadence: 'each', skip: [], assigned: {}, names: [{ id: 10, text: 'A', cadence: 'week' }] };
    db.lists = [l];
    assert.ok(!S.listHasMonthly(l));
    S.assignList(db, l, 2027, 0, 1);
    assert.deepEqual(l.assigned, {});
});

test('switching a name from weekly to monthly drops its weekday', () => {
    const db = emptyDB();
    const l = { id: 1, name: 'People', cadence: 'each', skip: [], assigned: {}, names: [{ id: 10, text: 'A', cadence: 'week' }] };
    db.lists = [l];
    S.assignWeekly(db, l, true);
    l.names[0].cadence = 'month';
    S.assignWeekly(db, l, false);
    assert.equal(l.names[0].wd, undefined);
    S.assignList(db, l, 2027, 0, 1);
    assert.equal(l.assigned['2027-01'][10].length, 1);
});

test('a name added to a list in its first month still comes up that month', () => {
    const db = emptyDB();
    const names = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, text: 'N' + i }));
    const l = { id: 1, name: 'L', cadence: 'month', skip: [], start: '2027-01-20', assigned: {}, names };
    db.lists = [l];
    S.assignList(db, l, 2027, 0, 20);
    const before = Object.keys(l.assigned['2027-01']).length;
    assert.ok(before < 10, 'first month is paced');
    l.names.push({ id: 99, text: 'New', added: '2027-01-22' });
    S.assignList(db, l, 2027, 0, 22, true);
    assert.ok(l.assigned['2027-01'][99], 'the newcomer gets a date this month');
    assert.equal(Object.keys(l.assigned['2027-01']).length, before + 1, 'nobody else is pulled in');
});


test('a person or a sub-list can have its own rhythm in an ordinary list', () => {
    const l = { id: 1, cadence: 'month', secCad: { Pastors: 'week' }, names: [
        { id: 1, text: 'A', section: 'Pastors' }, { id: 2, text: 'B', section: 'Pastors', own: 'quarter' }, { id: 3, text: 'C' }, { id: 4, text: 'D', own: 'week' }] };
    assert.deepStrictEqual(l.names.map(n => S.nameCadence(l, n)), ['week', 'quarter', 'month', 'week']);
    assert.deepStrictEqual(l.names.map(n => S.cadenceSource(l, n)), ['section', 'own', 'list', 'own']);
    // weekly ones get a weekday; the rest are spread through the month
    const db = Object.assign(emptyDB(), { lists: [l] });
    S.assignWeekly(db, l, true);
    S.assignList(db, l, 2027, 0, 1);
    assert.ok(l.names[0].wd !== undefined && l.names[3].wd !== undefined && l.names[2].wd === undefined);
    const jan = l.assigned['2027-01'];
    assert.strictEqual((jan[3] || []).length, 1);
    assert.ok(!jan[1] && !jan[4]);
    let weeks = 0;
    for (let d = 1; d <= 31; d++) if (S.listItemsOn(db, new Date(2027, 0, d)).some(x => x.name.id === 1)) weeks++;
    assert.ok(weeks >= 4 && weeks <= 5);
});

test('extra prayer for a season brings a person up on top of their usual turn', () => {
    const n = { id: 5, text: 'Tim and Ashley', boost: { type: 'range', start: '2027-01-04', end: '2027-01-10' } };
    const l = { id: 2, cadence: 'week', names: [n] };
    const db = Object.assign(emptyDB(), { lists: [l] });
    S.assignWeekly(db, l, true);
    const on = d => S.listItemsOn(db, d).some(x => x.name.id === 5) || S.surfacedPoints(db, d).some(x => x.p.id === 5 && x.boost);
    for (let d = 4; d <= 10; d++) assert.ok(on(new Date(2027, 0, d)), 'day ' + d);
    const after = [11, 12, 13, 14, 15, 16, 17].filter(d => on(new Date(2027, 0, d)));
    assert.strictEqual(after.length, 1);   // back to once a week
    assert.ok(S.pointExpired({ sched: n.boost }, '2027-01-11'));
});

test('extra prayer can repeat on weekdays, with single days added and taken out', () => {
    // Every Tue & Thu for six months, plus Sat Jan 9, minus Thu Jan 7.
    const r = { type: 'days', wds: [1, 3], start: '2027-01-04', end: '2027-07-03', plus: ['2027-01-09'], skip: ['2027-01-07'] };
    const on = (y, m, d) => S.pointApplies({ sched: r }, new Date(y, m, d));
    assert.ok(on(2027, 0, 5));       // Tue
    assert.ok(!on(2027, 0, 7));      // skipped Thu
    assert.ok(on(2027, 0, 9));       // added Sat
    assert.ok(!on(2027, 0, 6));      // Wed
    assert.ok(on(2027, 5, 29));      // a Tue in June
    assert.ok(!on(2027, 6, 6));      // after the end
    assert.ok(!S.pointExpired({ sched: r }, '2027-07-03'));
    assert.ok(S.pointExpired({ sched: r }, '2027-07-04'));
    assert.ok(!S.pointExpired({ sched: Object.assign({}, r, { plus: ['2027-08-01'] }) }, '2027-07-04'));   // a later single day keeps it
});
