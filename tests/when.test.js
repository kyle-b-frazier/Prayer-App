const test = require('node:test');
const assert = require('node:assert');
const S = require('../schedule.js');
const { parseWhen } = require('../when.js');

const t = new Date(2026, 11, 19); // a Saturday
const P = v => parseWhen(v, t);
const sched = v => P(v).sched;

test('spans from today', () => {
    for (const v of ['Two weeks', '2 wks', 'a couple of weeks', 'for the next two weeks', 'a week or two', '1-2 weeks', '14'])
        assert.deepStrictEqual(sched(v), { type: 'range', start: '2026-12-19', end: '2027-01-01' }, v);
    assert.strictEqual(sched('a month').end, '2027-01-18');
    assert.strictEqual(sched('until Christmas').end, '2026-12-25');
    assert.strictEqual(sched('through January').end, '2027-01-31');
    assert.strictEqual(sched('the rest of the month').end, '2026-12-31');
    assert.strictEqual(sched('forty days').end, '2027-01-27');
});

test('single days', () => {
    const day = v => sched(v).date;
    assert.strictEqual(day('December 31st'), '2026-12-31');
    assert.strictEqual(day('12/31'), '2026-12-31');
    assert.strictEqual(day('the thirty-first'), '2026-12-31');
    assert.strictEqual(day('next Tuesday'), '2026-12-22');
    assert.strictEqual(day('Tuesday after next'), '2026-12-29');
    assert.strictEqual(day('Wednesday the 23rd'), '2026-12-23');
    assert.strictEqual(day('tomorrow at 3pm'), '2026-12-20');
    assert.strictEqual(day('two weeks from now'), '2027-01-02');
    assert.strictEqual(day('the day after Christmas'), '2026-12-26');
    assert.strictEqual(day('Easter'), '2027-03-28');
    assert.strictEqual(day('Thanksgiving'), '2027-11-25');
    assert.strictEqual(day('first Monday of January'), '2027-01-04');
    assert.strictEqual(day('Jan 5'), '2027-01-05');
});

test('repeating', () => {
    assert.deepStrictEqual(sched('every Wednesday'), { type: 'days', wds: [2] });
    assert.deepStrictEqual(sched('Mondays and Fridays'), { type: 'days', wds: [0, 4] });
    assert.deepStrictEqual(sched('MWF'), { type: 'days', wds: [0, 2, 4] });
    assert.deepStrictEqual(sched('every Monday through Thursday'), { type: 'days', wds: [0, 1, 2, 3] });
    assert.deepStrictEqual(sched('every Wednesday for a month'), { type: 'days', wds: [2], end: '2027-01-18' });
    assert.deepStrictEqual(sched('every Sunday in January'), { type: 'days', wds: [6], start: '2027-01-01', end: '2027-01-31' });
    assert.deepStrictEqual(sched('every other Tuesday'), { type: 'every', start: '2026-12-22', n: 14 });
    assert.deepStrictEqual(sched('every other day'), { type: 'every', start: '2026-12-19', n: 2 });
    assert.deepStrictEqual(sched('the 15th of every month'), { type: 'monthday', days: [15] });
    assert.deepStrictEqual(sched('the 2nd and 4th Tuesdays').occ, [2, 4]);
    assert.deepStrictEqual(sched('every March 3rd'), { type: 'date', date: '2027-03-03', yearly: true });
    assert.deepStrictEqual(sched('every day'), { type: 'daily' });
    assert.deepStrictEqual(sched('Monday and Tuesday for the next two weeks'), { type: 'days', wds: [0, 1], end: '2027-01-01' });
});

test('several separate days', () => {
    assert.deepStrictEqual(sched('the next three Tuesdays'), { type: 'dates', dates: ['2026-12-22', '2026-12-29', '2027-01-05'] });
    assert.deepStrictEqual(sched('Christmas and New Years'), { type: 'dates', dates: ['2026-12-25', '2027-01-01'] });
    assert.deepStrictEqual(sched('Tuesday and Thursday'), { type: 'dates', dates: ['2026-12-22', '2026-12-24'] });
    assert.deepStrictEqual(sched('December 24th, 25th, and 31st').dates, ['2026-12-24', '2026-12-25', '2026-12-31']);
});

test('whenever, ongoing and unknown', () => {
    for (const v of ['', 'whenever', 'Whenever they come up', 'as usual']) assert.strictEqual(P(v).sched, null, v);
    for (const v of ['until it’s answered', 'until he gets better', 'for now', 'ongoing']) assert.ok(P(v).ongoing, v);
    for (const v of ['every other week on a whim', 'soon', 'for a while', 'twice a week']) assert.ok(P(v).unknown, v);
});

test('never throws or gives a broken schedule', () => {
    const words = 'the a every next this until for on and to through of in weeks day Monday Tues 15th 3 december christmas starting other last first month year weekend - , / 12/40 2/30 99 0'.split(' ');
    let seed = 7;
    const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    for (let i = 0; i < 3000; i++) {
        const s = Array.from({ length: 1 + rnd(6) }, () => words[rnd(words.length)]).join(' ');
        const r = parseWhen(s, t);
        assert.ok(r.unknown || r.sched === null || r.label, s);
        if (r.sched) assert.ok(!/NaN|undefined|Invalid/.test(JSON.stringify(r)), s);
    }
});

test('new schedule types come up on the right days', () => {
    const on = (r, y, m, d) => S.pointApplies({ sched: r }, new Date(y, m, d));
    const every = { type: 'every', start: '2026-12-22', n: 14 };
    assert.ok(on(every, 2026, 11, 22) && on(every, 2027, 0, 5) && !on(every, 2026, 11, 29) && !on(every, 2026, 11, 8));
    const md = { type: 'monthday', days: [31] };
    assert.ok(on(md, 2027, 1, 28) && on(md, 2027, 0, 31) && !on(md, 2027, 1, 27));
    const ds = { type: 'dates', dates: ['2026-12-25', '2027-01-01'] };
    assert.ok(on(ds, 2026, 11, 25) && !on(ds, 2026, 11, 26));
    assert.ok(S.pointExpired({ sched: ds }, '2027-01-02') && !S.pointExpired({ sched: ds }, '2026-12-31'));
    const ranged = { type: 'days', wds: [6], start: '2027-01-01', end: '2027-01-31' };
    assert.ok(!on(ranged, 2026, 11, 27) && on(ranged, 2027, 0, 3) && !on(ranged, 2027, 1, 7));
    // own prayers (monthly items) use the same rules
    assert.ok(S.monthlyApplies({ rule: every }, new Date(2027, 0, 5)));
    assert.ok(S.monthlyApplies({ rule: { type: 'nth', occ: [1], wds: [6], recurring: true, end: '2027-01-31' } }, new Date(2027, 0, 3)));
    assert.ok(!S.monthlyApplies({ rule: { type: 'nth', occ: [1], wds: [6], recurring: true, end: '2027-01-31' } }, new Date(2027, 1, 7)));
    assert.ok(S.describePoint(every).startsWith('Every other Tuesday'));
});
