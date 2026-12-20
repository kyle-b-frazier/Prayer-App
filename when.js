// Reading a spoken or typed "when" for a prayer: "two weeks", "December 31st", "next Tuesday",
// "every Wednesday for a month", "the 15th of every month", "Easter". No DOM; also required from Node for tests.
//
// parseWhen(text, today?) returns one of:
//   { sched, label }          sched is a point schedule (see schedule.js), label says it in words
//   { sched: null, ongoing }  "whenever they come up"; ongoing marks words like "until it's answered"
//   { unknown: true }         couldn't read it
(function (root) {
    const S = typeof module !== 'undefined' && module.exports ? require('./schedule.js') : root;
    const { weekDays, dateKey, wdIndex } = S;

    const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
    const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
    const WD = '(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)';
    const NUMS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
        thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, couple: 2, few: 3 };
    const NUM = '(\\d+|' + Object.keys(NUMS).join('|') + ')';
    const UNIT = '(day|week|month|year)s?';
    const AMOUNT = `(?:a |an )?${NUM}(?: of)?(?: the)? ${UNIT}`;
    const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth',
        'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth'];
    const TIME_WORD = '(?:morning|afternoon|evening|night)';

    const num = w => /^\d+$/.test(w) ? parseInt(w, 10) : NUMS[w];
    const wdOf = w => ({ mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 })[w.slice(0, 3)];
    const monOf = w => MONTH_NAMES.findIndex(n => n.slice(0, 3) === w.slice(0, 3));
    const ordStr = n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
    const re = (src, flags) => new RegExp(src, flags);

    // Lower-case, spell numbers and ordinals one way, drop clock times and filler.
    function normalize(text) {
        let v = ' ' + String(text || '').toLowerCase() + ' ';
        v = v.replace(/[’‘'`]/g, '').replace(/[!?;"()]/g, ' ').replace(/\.(?!\d)/g, ' ');
        v = v.replace(/(\d{1,2})(st|nd|rd|th)?\s*,\s*(\d{4})/g, '$1$2 $3');               // "Dec 31, 2026"
        v = v.replace(/,/g, ' and ');
        v = v.replace(/\b(for now|for the time being|for the foreseeable future|until further notice|till further notice)\b/g, 'ongoing');
        v = v.replace(/\b(twenty|thirty)[\s-]+(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)\b/g, (_, t, o) => ordStr((t === 'twenty' ? 20 : 30) + ORDINALS.indexOf(o) + 1));
        v = v.replace(/\bthirtieth\b/g, '30th');
        v = v.replace(re('\\b(' + ORDINALS.join('|') + ')\\b', 'g'), o => ordStr(ORDINALS.indexOf(o) + 1));
        v = v.replace(/\b(\d+)\s?(st|nd|rd|th)\b/g, (_, n) => ordStr(+n));
        const words = [
            [/\bbi[\s-]?weekly\b|\bfortnightly\b/g, 'biweekly'], [/\bbi[\s-]?monthly\b/g, 'bimonthly'], [/\ba fortnight\b|\bfortnight\b/g, '2 weeks'],
            [/\bwks\b/g, 'weeks'], [/\bwk\b/g, 'week'], [/\b(mos|mths)\b/g, 'months'], [/\b(mo|mth)\b/g, 'month'], [/\byrs\b/g, 'years'], [/\byr\b/g, 'year'],
            [/\bhalf an? (month)\b/g, '15 days'], [/\bhalf an? year\b/g, '6 months'], [/\ba month and a half\b/g, '45 days'], [/\bseveral\b/g, 'few'],
            [/\b(tmrw|tmrrw|tmr|tmw|tomorow|tommorow|tommorrow|2morrow)\b/g, 'tomorrow'], [/\b(tonite|2night)\b/g, 'tonight'], [/\b(tdy|2day)\b/g, 'today'],
            [/\bx-?mas\b/g, 'christmas'], [/\bnye\b/g, 'new years eve'], [/\bthru\b/g, 'through'], [/\b(til|till|untill|untl|unitl)\b/g, 'until'],
            [/\bup (to|until)\b/g, 'until'], [/\beach\b/g, 'every'], [/\bevery single\b/g, 'every'], [/\beveryday\b/g, 'every day'], [/\bevery other other\b/g, 'every other'],
            [/\bweek ?days\b/g, 'weekdays'], [/\bweek ?ends\b/g, 'weekends'], [/\bweek ?day\b/g, 'weekday'], [/\bweek ?end\b/g, 'weekend'],
            [/\bsaint\b/g, 'st'], [/\bjr\b/g, ''], [/\b(\d+) x\b/g, '$1 times'], [/\btwice\b/g, '2 times'], [/\bonce\b(?= a| per| every)/g, '1 time'], [/\bper\b/g, 'a']
        ];
        words.forEach(([a, b]) => { v = v.replace(a, b); });
        // Times of day: "Sunday mornings" → "Sundays", "every morning" → "every day", "tomorrow at 3pm" → "tomorrow".
        v = v.replace(/\bthis (morning|afternoon|evening)\b/g, 'today').replace(/\b(last night)\b/g, 'today');
        v = v.replace(re(`\\b(every|1 time a|all) ${TIME_WORD}s?\\b`, 'g'), 'every day').replace(re(`^\\s*${TIME_WORD}s\\s*$`), ' every day ');
        v = v.replace(re(`\\b${WD}s? ${TIME_WORD}s\\b`, 'g'), '$1s');
        v = v.replace(/\bat (\d{1,2}(:\d\d)?\s*([ap]\.?\s?m\.?)?|noon|midnight|lunch|dinner|bedtime|night|church|work|school)\b/g, ' ');
        v = v.replace(/\b\d{1,2}(:\d\d)?\s?[ap]\.?\s?m\b\.?/g, ' ').replace(/\b\d{1,2}:\d\d\b/g, ' ').replace(/\b(noon|midnight)\b/g, ' ');
        v = v.replace(re(`\\b(in the |this |at )?${TIME_WORD}s?\\b`, 'g'), ' ');
        // Dashes: dates keep them; spans of words or numbers read as "to".
        v = v.replace(/\s+/g, ' ').trim();
        if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(v)) return v;
        v = v.replace(/^(\d{1,2})-(\d{1,2})(?:-(\d{2,4}))?$/, (_, a, b, c) => `${a}/${b}${c ? '/' + c : ''}`);
        v = v.replace(/\s*(?:-|–|—)\s*/g, ' to ');
        v = v.replace(/\b(?:a|one) (?:whole|full|entire|solid|straight) (day|week|month|year)\b/g, '1 $1').replace(/\b(in a row|straight|consecutive|back to back)\b/g, '');
        v = v.replace(/\b(a|one) hundred\b/g, '100');
        // "a week or two", "1 to 2 weeks", "two or three days": the longer one.
        v = v.replace(re(`\\b(?:a |an )?(day|week|month)s? or (?:2|two)\\b`, 'g'), '2 $1s');
        v = v.replace(re(`\\b${NUM} (?:or|to) ${NUM} (day|week|month|year)s?\\b`, 'g'), '$2 $3s');
        // Filler words.
        for (let i = 0; i < 3; i++) {
            v = v.replace(/^(please|just|only|pray|praying|pray for (it|them|him|her)|about|around|sometime|some time|maybe|probably|um|uh|like|lets say|say|how about|do|make it|i think|ok|okay|and|so|well|oh)\b\s*/, '');
            v = v.replace(/\s*\b(only|please|too|as well|again|i guess|i think|thanks|thank you|or so|ish|maybe|is fine|would be good|works|and so on)$/, '');
            v = v.replace(/^(for|on|during|over|throughout|all through|sometime|at)\s+(?=\S)/, '');
            v = v.replace(/^by\s+/, 'until ').replace(/^(until through|up until)\s+/, 'until ');
        }
        v = v.replace(re(`\\b(the )?(next|coming|following|upcoming) (?=${NUM}(?: of)?(?: the)? (?:day|week|month|year|weekend|${WD.slice(1, -1)})s?\\b)`, 'g'), '');
        return v.replace(/\b(and )+and\b/g, 'and').replace(/\s+/g, ' ').trim();
    }

    function parseWhen(text, today) {
        try {
            const r = readWhen(text, today);
            if (r && (r.unknown || r.sched === null || (r.sched && r.label && !/NaN|Invalid/.test(JSON.stringify(r))))) return r;
        } catch (e) { /* fall through */ }
        return { unknown: true };
    }

    function readWhen(text, today) {
        const now = today || new Date();
        const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
        const addMonths = (d, n) => { const r = new Date(d.getFullYear(), d.getMonth() + n, 1); r.setDate(Math.min(d.getDate(), new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate())); return r; };
        const endOfMonth = d => new Date(d.getFullYear(), d.getMonth() + 1, 0);
        const md = d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: d.getFullYear() > t0.getFullYear() + 0 && d - t0 > 330 * 864e5 ? 'numeric' : undefined });
        const short = d => d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) + (d - t0 > 330 * 864e5 ? ', ' + d.getFullYear() : '');
        const sameDay = (a, b) => dateKey(a) === dateKey(b);
        const nextWd = (wd, from) => plus(from || t0, (wd - wdIndex(from || t0) + 7) % 7);   // today counts
        const nthOf = (y, m, occ, wd) => {
            if (occ === -1) { const last = new Date(y, m + 1, 0); return plus(last, -((wdIndex(last) - wd + 7) % 7)); }
            const f = new Date(y, m, 1), d = new Date(y, m, 1 + (wd - wdIndex(f) + 7) % 7 + (occ - 1) * 7);
            return d.getMonth() === m ? d : null;
        };
        const dayList = wds => {
            const w = wds.slice().sort();
            if (w.length === 7) return 'day';
            if (w.join() === '0,1,2,3,4') return 'weekday';
            if (w.join() === '5,6') return 'Saturday & Sunday';
            return w.map(i => weekDays[i]).join(w.length > 2 ? ', ' : ' & ').replace(/, ([^,]+)$/, ' & $1');
        };

        // ---- Results ----
        const one = d => ({ sched: { type: 'date', date: dateKey(d), yearly: false }, label: sameDay(d, t0) ? 'today' : 'on ' + short(d) });
        const span = (a, b) => {
            if (!a || !b || b < a) return null;
            if (sameDay(a, b)) return one(a);
            return { sched: { type: 'range', start: dateKey(a), end: dateKey(b) }, label: sameDay(a, t0) ? `every day until ${md(b)}` : `every day ${md(a)} – ${md(b)}` };
        };
        const dates = list => {
            const ks = [...new Set(list.map(dateKey))].sort();
            if (ks.length === 1) return one(list[0]);
            const ds = ks.map(k => list.find(d => dateKey(d) === k));
            const wdS = d => d.toLocaleDateString('en-US', { weekday: 'short' });
            const parts = ds.map((d, i) => sameDay(d, t0) ? 'today' : i && d.getMonth() === ds[i - 1].getMonth() && !sameDay(ds[i - 1], t0) ? `${wdS(d)} ${d.getDate()}` : `${wdS(d)} ${md(d)}`);
            const joined = parts.length > 1 ? parts.slice(0, -1).join(', ') + ' & ' + parts[parts.length - 1] : parts[0];
            return { sched: { type: 'dates', dates: ks }, label: (parts[0] === 'today' ? '' : 'on ') + joined };
        };
        const yearly = d => ({ sched: { type: 'date', date: dateKey(d), yearly: true }, label: `every year on ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` });
        const whenever = { sched: null };
        const ongoing = { sched: null, ongoing: true };

        // ---- A single day ("Christmas", "Dec 31", "next Tuesday", "the 15th", "12/31", "2 weeks from now") ----
        function holiday(s) {
            const easter = y => {
                const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
                const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
                return new Date(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1);
            };
            const fixed = (m, d) => y => new Date(y, m, d);
            const nth = (m, occ, wd) => y => nthOf(y, m, occ, wd);
            const fromEaster = n => y => plus(easter(y), n);
            const table = [
                ['christmas eve', fixed(11, 24)], ['christmas( day)?', fixed(11, 25)], ['boxing day', fixed(11, 26)],
                ['new years eve', fixed(11, 31)], ['new years( day)?|the new year|new year', fixed(0, 1)],
                ['valentines( day)?', fixed(1, 14)], ['st patricks( day)?|st paddys( day)?', fixed(2, 17)], ['april fools( day)?', fixed(3, 1)],
                ['independence day|(the )?4th of july|july 4th', fixed(6, 4)], ['halloween', fixed(9, 31)], ['veterans day', fixed(10, 11)],
                ['juneteenth', fixed(5, 19)], ['groundhog day', fixed(1, 2)], ['all saints day', fixed(10, 1)], ['reformation day', fixed(9, 31)],
                ['epiphany', fixed(0, 6)], ['cinco de mayo', fixed(4, 5)], ['earth day', fixed(3, 22)], ['flag day', fixed(5, 14)], ['the holidays', fixed(0, 1)],
                ['(mlk|martin luther king)( day)?', nth(0, 3, 0)], ['presidents day', nth(1, 3, 0)], ['mothers day', nth(4, 2, 6)],
                ['memorial day', nth(4, -1, 0)], ['fathers day', nth(5, 3, 6)], ['labor day', nth(8, 1, 0)], ['columbus day|indigenous peoples day', nth(9, 2, 0)],
                ['thanksgiving( day)?', nth(10, 4, 3)], ['black friday', y => plus(nthOf(y, 10, 4, 3), 1)], ['election day', y => plus(nthOf(y, 10, 1, 0), 1)],
                ['easter( sunday)?|resurrection sunday', fromEaster(0)], ['good friday', fromEaster(-2)], ['(maundy|holy) thursday', fromEaster(-3)],
                ['palm sunday', fromEaster(-7)], ['ash wednesday', fromEaster(-46)], ['pentecost( sunday)?', fromEaster(49)], ['ascension( day| thursday)?', fromEaster(39)],
                ['easter monday', fromEaster(1)], ['holy saturday', fromEaster(-1)], ['lent', fromEaster(-46)],
                ['(the )?(1st sunday of )?advent', y => { const x = new Date(y, 11, 25); return plus(x, -(x.getDay() === 0 ? 28 : 21 + x.getDay())); }]
            ];
            for (const [k, f] of table) {
                if (!re(`^(${k})$`).test(s)) continue;
                const d = f(t0.getFullYear());
                return d < t0 ? f(t0.getFullYear() + 1) : d;
            }
            return null;
        }

        function amountAfter(from, n, unit) {
            if (unit === 'day') return plus(from, n);
            if (unit === 'week') return plus(from, 7 * n);
            if (unit === 'month') return addMonths(from, n);
            return addMonths(from, 12 * n);
        }

        function dateOf(raw) {
            let s = raw.replace(/^(on|the day of|by)\s+/, '').trim();
            let m;
            if (/^(today|tonight|now|right now|right away|asap|immediately|this day)$/.test(s)) return t0;
            if (/^tomorrow$/.test(s)) return plus(t0, 1);
            if (/^((the )?day after tomorrow|overmorrow)$/.test(s)) return plus(t0, 2);
            if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) { const d = new Date(+m[1], m[2] - 1, +m[3]); return d.getDate() === +m[3] ? d : null; }
            if ((m = s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/))) {
                const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : t0.getFullYear();
                const d = new Date(y, m[1] - 1, +m[2]);
                if (d.getMonth() !== m[1] - 1) return null;
                return !m[3] && d < t0 ? new Date(y + 1, m[1] - 1, +m[2]) : d;
            }
            const h = holiday(s);
            if (h) return h;
            if ((m = s.match(/^(?:the )?day (before|after) (.+)$/))) { const d = dateOf(m[2]); return d && plus(d, m[1] === 'before' ? -1 : 1); }
            if ((m = s.match(re(`^${AMOUNT} (before|prior to)$`)))) return null;
            if ((m = s.match(re(`^${AMOUNT} (before|prior to) (.+)$`)))) { const d = dateOf(m[4]); return d && amountAfter(d, -num(m[1]), m[2]); }
            if ((m = s.match(re(`^${WD} (?:the )?(\\d{1,2}(?:st|nd|rd|th)?(?: of ${MONTH})?|${MONTH} \\d{1,2}(?:st|nd|rd|th)?)$`)))) return dateOf(/^\\d/.test(m[2]) && !/[a-z]{3}/.test(m[2].replace(/(st|nd|rd|th)$/, '')) ? 'the ' + m[2] : m[2]);
            if ((m = s.match(/^(?:his |her |their |the |my |our |your )?(.+?)s? (surgery|appointment|appt|interview|trip|flight|meeting|test|exam|game|procedure|operation|scan|biopsy|results|court date|hearing|recital|service|funeral|wedding|party|visit|treatment|chemo|deadline|move|launch|event|race|tournament|match|due date|ultrasound|mri|doctors appointment|doctor appointment|dentist|checkup|check up|graduation|shower|tryout|tryouts|audition|presentation|performance|concert|first day|start date|orientation|closing|deployment|surgery date)$/))) return dateOf(m[1]);
            // "two weeks from now", "a week from Tuesday", "in 3 days", "3 days later"
            if ((m = s.match(re(`^(?:in )?${AMOUNT} (?:from|after) (.+)$`)))) {
                const base = /^(now|today)$/.test(m[3]) ? t0 : dateOf(m[3]);
                return base && amountAfter(base, num(m[1]), m[2]);
            }
            if ((m = s.match(re(`^(?:in|within) ${AMOUNT}$`))) || (m = s.match(re(`^${AMOUNT} (?:from now|from today|later|out|away|time)$`)))) return amountAfter(t0, num(m[1]), m[2]);
            if ((m = s.match(re(`^(?:the )?${WD} after (?:next|this (?:one|coming one))$`)))) return plus(nextWd(wdOf(m[1]), plus(t0, 1)), 7);
            if ((m = s.match(re(`^${WD} (next|this) week$`)))) return plus(t0, (m[2] === 'next' ? 7 : 0) - wdIndex(t0) + wdOf(m[1]));
            if ((m = s.match(re(`^(?:next week )${WD}$`)))) return plus(t0, 7 - wdIndex(t0) + wdOf(m[1]));
            if ((m = s.match(re(`^(this coming |coming |next |this |upcoming |the next |the coming )?${WD}$`)))) {
                const ahead = (wdOf(m[2]) - wdIndex(t0) + 7) % 7;
                return plus(t0, ahead === 0 && /next/.test(m[1] || '') ? 7 : ahead);
            }
            if (/^((the )?end of (the |this )?week|this weekend|the weekend|weekend)$/.test(s)) return wdIndex(t0) >= 5 ? plus(t0, 6 - wdIndex(t0)) : nextWd(5);
            if (/^next weekend$/.test(s)) return plus(nextWd(5), wdIndex(t0) >= 5 ? 7 : 7);
            if (/^((the )?end of (the |this )?month|the months end|month end)$/.test(s)) return endOfMonth(t0);
            if (/^((the )?end of (the |this )?year|year end|the years end)$/.test(s)) return new Date(t0.getFullYear(), 11, 31);
            if (/^(the )?end of next week$/.test(s)) return plus(t0, 13 - wdIndex(t0));
            if (/^(the )?end of next month$/.test(s)) return endOfMonth(addMonths(new Date(t0.getFullYear(), t0.getMonth(), 1), 1));
            if (/^next week$/.test(s)) return plus(t0, 7 - wdIndex(t0));
            if (/^next month$/.test(s)) return new Date(t0.getFullYear(), t0.getMonth() + 1, 1);
            if (/^next year$/.test(s)) return new Date(t0.getFullYear() + 1, 0, 1);
            if ((m = s.match(re(`^(?:the )?(?:end of|late) ${MONTH}$`)))) return endOfMonth(monthStart(monOf(m[1])));
            if ((m = s.match(re(`^(?:the )?(?:beginning of|start of|early) ${MONTH}$`)))) return monthStart(monOf(m[1]));
            if ((m = s.match(re(`^(?:the )?(?:middle of|mid) ${MONTH}$`)))) return plus(monthStart(monOf(m[1])), 14);
            // "December 31st", "Dec 31 2027", "the 31st of December", "December the 31st"
            let mi = -1, dn, yr;
            if ((m = s.match(re(`^${MONTH} (?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?: (\\d{4}))?$`)))) [mi, dn, yr] = [monOf(m[1]), +m[2], m[3]];
            else if ((m = s.match(re(`^(?:the )?(\\d{1,2})(?:st|nd|rd|th)? (?:of )?${MONTH}(?: (\\d{4}))?$`)))) [mi, dn, yr] = [monOf(m[2]), +m[1], m[3]];
            if (mi > -1) {
                let d = new Date(yr ? +yr : t0.getFullYear(), mi, dn);
                if (d.getMonth() !== mi) return null;
                if (!yr && d < t0) d = new Date(d.getFullYear() + 1, mi, dn);
                return d;
            }
            // "the 15th", "the 1st of next month", "the 20th of this month"
            if ((m = s.match(/^(?:the )?(\d{1,2})(?:st|nd|rd|th)?(?: of (next|this|the) month)?$/)) && (/(st|nd|rd|th)$|month$/.test(s) || /^the /.test(s)) && +m[1] >= 1 && +m[1] <= 31) {
                const n = +m[1];
                let d = new Date(t0.getFullYear(), t0.getMonth() + (m[2] === 'next' ? 1 : 0), n);
                if (!m[2] && d < t0) d = new Date(t0.getFullYear(), t0.getMonth() + 1, n);
                return d.getDate() === n ? d : null;
            }
            // "the first Monday of January", "the last Friday of next month", "the second Tuesday" (the next one)
            if ((m = s.match(re(`^(?:the )?(\\d)(?:st|nd|rd|th)?|^(?:the )?(last)`)))) {
                const mm = s.match(re(`^(?:the )?(?:(\\d)(?:st|nd|rd|th)|(last)) ${WD}(?: (?:of|in) (next month|this month|the month|${MONTH}))?$`));
                if (mm) {
                    const occ = mm[2] ? -1 : +mm[1], wd = wdOf(mm[3]), which = mm[4];
                    if (occ < 1 && occ !== -1 || occ > 5) return null;
                    if (which && which !== 'the month') {
                        const base = which === 'next month' ? addMonths(new Date(t0.getFullYear(), t0.getMonth(), 1), 1) : which === 'this month' ? new Date(t0.getFullYear(), t0.getMonth(), 1) : monthStart(monOf(which));
                        return nthOf(base.getFullYear(), base.getMonth(), occ, wd);
                    }
                    for (let i = 0; i < 14; i++) { const b = addMonths(new Date(t0.getFullYear(), t0.getMonth(), 1), i), d = nthOf(b.getFullYear(), b.getMonth(), occ, wd); if (d && d >= t0) return d; }
                }
            }
            if ((m = s.match(re(`^${MONTH}$`)))) return monthStart(monOf(m[1]));
            return null;
        }
        // The 1st of a named month: this year, or next if it's already over.
        function monthStart(mi) {
            const y = mi < t0.getMonth() ? t0.getFullYear() + 1 : t0.getFullYear();
            return new Date(y, mi, 1);
        }

        // ---- How long, measured from a start ("two weeks", "the rest of the month", "this week") ----
        function spanEnd(raw, from) {
            from = from || t0;
            const s = raw.replace(/^(for|over|during|the next|next)\s+/, '').trim();
            let m;
            if ((m = s.match(re(`^${AMOUNT}$`)))) {
                const n = num(m[1]);
                if (!n) return null;
                return plus(amountAfter(from, n, m[2]), -1);
            }
            if ((m = s.match(re(`^(?:a |an )?${NUM} ${WD}s$`)))) { const n = num(m[1]); return n ? plus(nextWd(wdOf(m[2]), from), 7 * (n - 1)) : null; }
            if (/^((the )?(rest|remainder|balance) of (the |this )?|(the |this )?(whole |entire |full )?|all )(month)$/.test(s)) return endOfMonth(from);
            if (/^((the )?(rest|remainder|balance) of (the |this )?|(the |this )?(whole |entire |full )?|all )(week)$/.test(s)) return plus(from, 6 - wdIndex(from));
            if (/^((the )?(rest|remainder|balance) of (the |this )?|(the |this )?(whole |entire |full )?|all )(year)$/.test(s)) return new Date(from.getFullYear(), 11, 31);
            if (/^(a |the )?(little )?while$|^a bit$|^a little bit$|^a little$/.test(s)) return null;
            return null;
        }

        // ---- Repeating: "every Wednesday", "Mondays and Fridays", "every other day", "the 15th of every month", "the 1st Sunday of the month" ----
        function weekdaysIn(s) {
            const out = [];
            (s.match(re(`\\b${WD}s?\\b`, 'g')) || []).forEach(w => { const i = wdOf(w); if (!out.includes(i)) out.push(i); });
            return out.sort();
        }
        function recurring(s) {
            let m;
            s = s.replace(/^(on|the)\s+/, '').trim();
            if (/^(every day|daily|day by day|all day every day|day after day|each and every day|every day of the week|7 days a week|seven days a week|1 time a day|every waking day|all the time|constantly|continually|nonstop)$/.test(s)) return { sched: { type: 'daily' }, label: 'every day' };
            if (/^(weekly|1 time a week|every week|1 time weekly)$/.test(s)) return days([wdIndex(t0)]);
            if (/^(monthly|1 time a month|every month)$/.test(s)) return monthday([t0.getDate()]);
            if ((m = s.match(/^(?:weekly|1 time a week|every week) on (.+)$/)) && weekdaysIn(m[1]).length) return days(weekdaysIn(m[1]));
            if ((m = s.match(/^(?:monthly|1 time a month|every month) on (?:the )?(.+)$/))) { const ns = monthdayNums(m[1]); if (ns) return monthday(ns); }
            if ((m = s.match(re(`^(?:every other week|every 2 weeks|biweekly|every second week|every ${NUM} weeks) on ${WD}s?$`)))) {
                const n = /other|biweekly|second|every 2 weeks/.test(s) ? 2 : num(m[1]);
                if (n) return every(nextWd(wdOf(m[2])), 7 * n);
            }
            if (/^(2 times a month|semimonthly|semi monthly)$/.test(s)) return monthday([1, 15]);
            // every other / every N
            if (/^every other day$|^every 2 days$|^every second day$/.test(s)) return every(t0, 2);
            if (/^(every other week|every 2 weeks|biweekly|every second week)$/.test(s)) return every(t0, 14);
            if ((m = s.match(re(`^every ${NUM} (day|week)s$`)))) { const n = num(m[1]); if (n) return every(t0, n * (m[2] === 'week' ? 7 : 1)); }
            if ((m = s.match(re(`^every (?:other|2nd|second|${NUM}) ${WD}s?$`)))) {
                const n = /other|2nd|second/.test(s) ? 2 : num(m[1]);
                if (n) return every(nextWd(wdOf(m[2])), 7 * n);
            }
            if ((m = s.match(/^every (other|3rd|4th) month$|^bimonthly$/))) return monthday([t0.getDate()], m && m[1] ? { other: m[1] } : { other: 'other' });
            // Weekday lists
            if (/^(mwf|m w f)$/.test(s)) return days([0, 2, 4]);
            if (/^(tth|t th|tr|tu th|tue thu|tues thurs)$/.test(s)) return days([1, 3]);
            if (/^(mw|m w)$/.test(s)) return days([0, 2]);
            if (/^(every )?weekdays?$|^every weekday$|^weekdays$|^work ?days$|^every work ?day$|^monday through friday every week$|^5 days a week$/.test(s)) return days([0, 1, 2, 3, 4]);
            if (/^(every )?weekends?$/.test(s) && (/s$/.test(s) || /^every/.test(s))) return days([5, 6]);
            if ((m = s.match(re(`^(?:every )?${WD}(s?) (?:to|through) ${WD}(s?)$`))) && (/^every/.test(s) || m[2] || m[4])) {
                const a = wdOf(m[1]), b = wdOf(m[3]), out = [];
                for (let i = a; ; i = (i + 1) % 7) { out.push(i); if (i === b) break; }
                return days(out);
            }
            if (re(`^(?:every |on )?${WD}s?(?: ${WD}s?)+$`).test(s)) return days(weekdaysIn(s));
            const list = re(`^(?:every |on |the )*(?:${WD}s?(?: and | & | or | ))*${WD}s?$`);
            if (list.test(s) && (/^every\b/.test(s) || re(`${WD}s\\b`).test(s) && !re(`^${WD.replace('(mon', '(mon')}$`).test(s))) {
                // a bare "Tues" is one day, not a plural; plurals need the trailing s on a full name
                const plural = re(`\\b(mon|tues|wednes|thurs|fri|satur|sun)days\\b`).test(s);
                if (/^every\b/.test(s) || plural) return days(weekdaysIn(s));
            }
            // "2 times a week" etc: no day to pick
            // nth weekday of the month: "the 1st Sunday of the month", "every last Friday", "the 2nd and 4th Tuesdays"
            const ordList = `((?:(?:\\d(?:st|nd|rd|th)|last)(?: and the | and | & | or |, | ))*(?:\\d(?:st|nd|rd|th)|last))`;
            if ((m = s.match(re(`^(?:every |the )*${ordList} ${WD}(s?)(?: (?:of|in) (?:every|the|each|a) month| every month| monthly| of the month)?$`)))) {
                const occ = [...new Set((m[1].match(/\d|last/g) || []).map(x => x === 'last' ? -1 : +x))].filter(x => x === -1 || (x >= 1 && x <= 5));
                const repeating = /month|monthly/.test(s) || /^every/.test(s) || occ.length > 1 || m[3];
                if (repeating && occ.length) {
                    const wd = wdOf(m[2]);
                    const label = 'on the ' + occ.map(o => o === -1 ? 'last' : ordStr(o)).join(' & ') + ` ${weekDays[wd]} of every month`;
                    return { sched: { type: 'nth', occ, wds: [wd], recurring: true, month: dateKey(t0).slice(0, 7) }, label };
                }
            }
            // Day of the month: "the 15th of every month", "the 1st and 15th of the month", "every month on the 15th"
            if ((m = s.match(/^(?:every |the )*(.+?) (?:of )?(?:every|each|the|a) month$/)) || (m = s.match(/^(?:every |the )*(.+?) monthly$/))) {
                const ns = monthdayNums(m[1]);
                if (ns) return monthday(ns);
            }
            // Yearly: "every March 3", "every year on Easter", "July 4th every year", "every year"
            if (/^(every year|yearly|annually|1 time a year)$/.test(s)) return yearly(t0);
            if ((m = s.match(/^(?:every year on |yearly on |annually on |1 time a year on |every )(.+?)(?: every year| yearly| annually)?$/)) || (m = s.match(/^(.+?) (?:every year|yearly|annually)$/))) {
                if (!re(`^(next |this |coming )|^${WD}s?$|^(day|week|month|other|\\d+ (day|week)s)\\b`).test(m[1])) {
                    const d = dateOf(m[1]);
                    if (d) return yearly(d);
                }
            }
            return null;
        }
        function monthdayNums(s) {
            const parts = s.split(/ and the | and | & | or |, /).map(x => x.replace(/^the /, '').trim());
            const ns = parts.map(p => { const mm = p.match(/^(\d{1,2})(?:st|nd|rd|th)$/); return mm && +mm[1] >= 1 && +mm[1] <= 31 ? +mm[1] : null; });
            return ns.length && ns.every(Boolean) ? [...new Set(ns)].sort((a, b) => a - b) : null;
        }
        function days(wds) {
            if (wds.length === 7) return { sched: { type: 'daily' }, label: 'every day' };
            return { sched: { type: 'days', wds: wds.slice().sort() }, label: 'every ' + dayList(wds) };
        }
        function every(start, n) {
            const sched = { type: 'every', start: dateKey(start), n };
            const from = sameDay(start, t0) ? '' : ', starting ' + short(start);
            const wd = weekDays[wdIndex(start)];
            const label = n === 1 ? 'every day' : n === 2 ? 'every other day' : n === 7 ? 'every ' + wd : n === 14 ? 'every other ' + wd : n % 7 === 0 ? `every ${n / 7} weeks on ${wd}` : `every ${n} days`;
            return { sched, label: label + from };
        }
        function monthday(ns, opt) {
            if (opt && opt.other) return null;   // every other month: not a schedule we keep
            return { sched: { type: 'monthday', days: ns }, label: 'on the ' + ns.map(ordStr).join(' & ') + ' of every month' };
        }
        // A repeating schedule that stops: "every Wednesday for a month", "Tuesdays until Christmas".
        function withEnd(r, end) {
            if (!r || !r.sched || !end || end < t0) return null;
            if (r.sched.type === 'daily') return span(t0, end);
            if (r.sched.type === 'date') return null;
            const sched = Object.assign({}, r.sched, { end: dateKey(end) });
            const first = r.first || (r.sched.start && parseKey(r.sched.start) > t0 ? parseKey(r.sched.start) : null);
            if (first) return { sched, label: r.label.replace(/, starting .*$/, '') + `, ${md(first)} – ${md(end)}` };
            return { sched, label: r.label + ' until ' + md(end) };
        }
        // A repeating schedule that starts later: "every Tuesday starting next week".
        function withStart(r, start) {
            if (!r || !r.sched || !start) return null;
            if (r.sched.type === 'daily') return Object.assign(every(start, 1), {});
            if (r.sched.type === 'date') return null;
            if (r.sched.type === 'every') return every(r.sched.n % 7 === 0 ? nextWd(wdIndex(parseKey(r.sched.start)), start) : start, r.sched.n);
            let first = start;
            for (let k = 0; k < 400 && !S.pointApplies({ sched: Object.assign({}, r.sched, { start: dateKey(start) }) }, first); k++) first = plus(first, 1);
            return { sched: Object.assign({}, r.sched, { start: dateKey(start) }), label: r.label + ', starting ' + short(first), first };
        }
        // The last day for "until X" / "through X": through a month or season runs to its end.
        function endPoint(word, s) {
            if (/through|during|over|for/.test(word)) { const p = periodOf(s); if (p && !re(`^${WD}$`).test(s)) return p[1]; }
            const d = dateOf(s);
            if (d && d >= t0) return d;
            const p = periodOf(s);
            return p && !re(`^${WD}$`).test(s) ? p[1] : null;
        }
        const parseKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };

        // ---- Whole phrases ----
        const v = normalize(text);
        let m;

        if (/^\d+$/.test(v)) { const n = Math.min(366, parseInt(v, 10)); return n === 0 ? whenever : span(t0, plus(t0, n - 1)); }
        if (!v) return String(text || '').trim() ? one(t0) : whenever;
        if (/^(whenever|always|ongoing|any ?time|any day|no end|no end date|indefinitely|forever|from now on|for now|until further notice|permanently|for good|for ever|all the time|regularly|normally|usually|normal|usual|regular|the usual|as usual|as normal|like normal|like usual|the normal way|no date|no particular day|no specific day|doesnt matter|does not matter|dont care|any|anytime they come up|whatever|none|nothing|no|n a|na|skip)$/.test(v)
            || /whenever|comes? up|come around|on (their|his|her|the) (day|turn)/.test(v)) {
            return /^(always|ongoing|indefinitely|forever|from now on|for now|until further notice|permanently|for good|for ever|all the time)$/.test(v) ? ongoing : whenever;
        }
        if (/^until (it|its|it is|that|this|they|he|she|i|we|you|things?)?\s*(is |are |get |gets |have |has |feel |feels |been |be |am |do |does |say |hear |know )*(answered|better|done|over|finished|resolved|healed|recovered|well|fixed|home|back|safe|through it|out|stop|remove it|delete it|take it off|say so|say otherwise|change it|hear back|know more|find out|get an answer|answered prayer)\b/.test(v)
            || /^(until|till) (answered|resolved|healed|further notice|i remove it|i say so|i stop|its over|its done)$/.test(v)
            || (/^until (he|she|they|we|i|it|its|hes|shes|theyre|theyve|theres|there|you|his|her|their|our|my|the|this|that|god)\b/.test(v) && !dateOf(v.slice(6)) && !periodOf(v.slice(6)))) return ongoing;
        if (/\b(rotation|when i pray|whenever i pray|each time i pray|every time i pray|when i see (them|him|her)|as normal|normal schedule|usual schedule|regular schedule|their usual|their normal|their regular)\b/.test(v)) return whenever;
        if (/^(today|tonight|now|right now|today only|just today|1 time|once|one time|just once|a single time|this day|asap|right away|immediately|today and today only|for today|for tonight|for the day|the day|1 day|one day|a day)$/.test(v)) return one(t0);

        // A stretch of days: "January", "early March", "this weekend", "next week", "Advent", "Lent", "the week of Christmas", "the first week of January".
        // Returns [first, last] (clipped to start today), or null.
        function periodOf(raw) {
            const s = raw.replace(/^(all (of )?|the whole |the entire |whole |entire |during |in |throughout |all through |through out |over )/, '').trim();
            let m;
            const clip = (a, b) => b < t0 ? null : [a < t0 ? t0 : a, b];
            const weekAround = d => { const mon = plus(d, -wdIndex(d)); return [mon, plus(mon, 6)]; };
            if ((m = s.match(re(`^(?:the )?(?:(early|mid|middle of|late|the beginning of|beginning of|the start of|start of|the middle of) )?(?:the month of )?${MONTH}(?: month)?$`)))) {
                const first = monthStart(monOf(m[2])), last = endOfMonth(first), part = m[1] || '';
                if (/early|beginning|start/.test(part)) return clip(first, plus(first, 9));
                if (/mid|middle/.test(part)) return clip(plus(first, 10), plus(first, 19));
                if (/late/.test(part)) return clip(plus(first, 20), last);
                return clip(first, last);
            }
            if ((m = s.match(re(`^(?:the )?(1st|2nd|3rd|4th|last) week (?:of|in) ${MONTH}$`)))) {
                const first = monthStart(monOf(m[2])), last = endOfMonth(first);
                if (m[1] === 'last') return clip(plus(last, -6), last);
                const a = plus(first, 7 * (parseInt(m[1], 10) - 1));
                return clip(a, plus(a, 6) > last ? last : plus(a, 6));
            }
            if ((m = s.match(/^(?:the )?(1st|2nd|3rd|4th|last) week of (?:the |this )?month$/))) {
                const first = new Date(t0.getFullYear(), t0.getMonth(), 1), last = endOfMonth(first);
                if (m[1] === 'last') return clip(plus(last, -6), last);
                const a = plus(first, 7 * (parseInt(m[1], 10) - 1));
                return clip(a, plus(a, 6));
            }
            if ((m = s.match(/^(?:the )?week of (.+)$/)) || (m = s.match(/^(.+?) week$/))) {
                if (!/^(this|next|last|the|a|1|2|3|4|holy)$/.test(m[1])) { const d = dateOf(m[1]); if (d) return clip(...weekAround(d)); }
            }
            if (/^(this weekend|the weekend|weekend|this coming weekend|coming weekend|the coming weekend|the upcoming weekend|upcoming weekend)$/.test(s)) { const sat = wdIndex(t0) >= 5 ? plus(t0, 5 - wdIndex(t0)) : nextWd(5); return clip(sat, plus(sat, 1)); }
            if (/^next weekend$/.test(s)) { const sat = plus(t0, 5 - wdIndex(t0) + 7); return [sat, plus(sat, 1)]; }
            if (/^(the )?weekend after next$/.test(s)) { const sat = plus(t0, 5 - wdIndex(t0) + 14); return [sat, plus(sat, 1)]; }
            if (/^(next week|the whole next week|every day next week|the coming week|the following week)$/.test(s)) { const mon = plus(t0, 7 - wdIndex(t0)); return [mon, plus(mon, 6)]; }
            if (/^(the )?week after next$/.test(s)) { const mon = plus(t0, 14 - wdIndex(t0)); return [mon, plus(mon, 6)]; }
            if (/^(next month|every day next month|the coming month|the following month)$/.test(s)) { const a = new Date(t0.getFullYear(), t0.getMonth() + 1, 1); return [a, endOfMonth(a)]; }
            if (/^(every day this week|week|this week|the week|the rest of the week|rest of the week|this week only)$/.test(s)) return [t0, plus(t0, 6 - wdIndex(t0))];
            if (/^(every day this month|month|this month|the month|the rest of the month|rest of the month)$/.test(s)) return [t0, endOfMonth(t0)];
            if (/^(this year|year|the year|the rest of the year|rest of the year)$/.test(s)) return [t0, new Date(t0.getFullYear(), 11, 31)];
            if (/^next year$/.test(s)) return [new Date(t0.getFullYear() + 1, 0, 1), new Date(t0.getFullYear() + 1, 11, 31)];
            if (/^(the )?(holidays|holiday season|christmas season|christmastime|christmas time|christmas break|the christmas break|christmas holidays)$/.test(s)) {
                const y = t0 > new Date(t0.getFullYear(), 11, 31) ? t0.getFullYear() + 1 : t0.getFullYear();
                return clip(new Date(y, 11, 20), new Date(y + 1, 0, 1));
            }
            if (/^(the )?(season of )?advent( season)?$/.test(s)) {
                const adv = y => { const x = new Date(y, 11, 25); return plus(x, -(x.getDay() === 0 ? 28 : 21 + x.getDay())); };
                const y = new Date(t0.getFullYear(), 11, 24) >= t0 ? t0.getFullYear() : t0.getFullYear() + 1;
                return clip(adv(y), new Date(y, 11, 24));
            }
            if (/^(the )?(season of )?lent( season)?$/.test(s)) { const b = holiday('easter'); return clip(plus(b, -46), plus(b, -1)); }
            if (/^holy week$/.test(s)) { const b = holiday('easter'); return clip(plus(b, -7), b); }
            const seasons = { spring: [2, 1, 4], summer: [5, 1, 7], 'fall|autumn': [8, 1, 10], winter: [11, 1, 1] };
            for (const k in seasons) if (re(`^(this |next |the )?(${k})$`).test(s)) {
                const [m1, , m2] = seasons[k];
                let y = t0.getFullYear();
                let a = new Date(y, m1, 1), b = endOfMonth(new Date(y + (m2 < m1 ? 1 : 0), m2, 1));
                if (/^next/.test(s) || b < t0) { a = new Date(y + 1, m1, 1); b = endOfMonth(new Date(y + 1 + (m2 < m1 ? 1 : 0), m2, 1)); }
                return clip(a, b);
            }
            if (/^(the )?school year$/.test(s)) { const y = t0.getMonth() >= 7 ? t0.getFullYear() : t0.getFullYear() - 1; return clip(new Date(y, 7, 15), new Date(y + 1, 5, 10)); }
            return null;
        }
        // A whole named month on its own means the month; "end of January" means that day.
        if ((m = v.match(re(`^(?:the )?end of ${MONTH}$`)))) return one(endOfMonth(monthStart(monOf(m[1]))));
        {
            const p = periodOf(v);
            if (p) return span(p[0], p[1]);
        }
        // "every Sunday in January", "weekdays during Lent", "Sundays in Advent", "every day next week"
        if ((m = v.match(/^(.+?) (?:in|during|throughout|through out|over|for|of|this|next)( .+)$/))) {
            const r = recurring(m[1]);
            const p = r && periodOf((/ (this|next) /.test(' ' + v.slice(m[1].length) + ' ') && !/^ (this|next)/.test(m[2]) ? '' : '') + v.slice(m[1].length + 1).replace(/^(in|during|throughout|through out|over|for|of) /, ''));
            if (r && p) {
                if (r.sched.type === 'daily') return span(p[0], p[1]);
                const st = withStart(r, p[0]);
                if (st && st.sched.type !== 'date') return withEnd(st, p[1]);
            }
        }
        if ((m = v.match(/^(this|next) (.+) and next$/)) || (m = v.match(re(`^()(${WD}) and next$`)))) { const d = dateOf((m[1] ? m[1] + ' ' : '') + m[2]); if (d) return dates([d, plus(d, 7)]); }
        if ((m = v.match(re(`^(?:the )?(?:next )?${NUM} weekends$`))) && num(m[1])) {
            const n = Math.min(12, num(m[1])), sat = wdIndex(t0) === 6 ? plus(t0, -1) : nextWd(5), list = [];
            for (let k = 0; k < n; k++) list.push(plus(sat, 7 * k), plus(sat, 7 * k + 1));
            return dates(list.filter(d => d >= t0));
        }
        // "before Christmas": every day until the day before
        if ((m = v.match(/^(?:before|ahead of|leading up to|in the days before|the days before|up until|in the run up to) (.+)$/))) { const d = dateOf(m[1]); if (d && d > t0) return span(t0, plus(d, -1)); }
        if ((m = v.match(/^(.+) and the (next|following) day$/))) { const d = dateOf(m[1]); if (d) return dates([d, plus(d, 1)]); }
        if ((m = v.match(/^(.+) and the day after$/))) { const d = dateOf(m[1]); if (d) return dates([d, plus(d, 1)]); }

        // "starting Monday", "starting next week for a month", "beginning January 1 until the 15th", "every Tuesday starting next week"
        if ((m = v.match(/^after (.+)$/)) && dateOf(m[1])) return one(plus(dateOf(m[1]), 1));
        if ((m = v.match(/^(?:starting|beginning|start|begin|starts|from) (?:on |from |with )?(.+)$/))) {
            const rest = m[1];
            const parts = rest.match(/^(.+?) (for|until|to|through|and going|and lasting|lasting|ending|ending on) (.+)$/);
            if (parts) {
                const a = dateOf(parts[1]);
                if (a) {
                    if (/for|lasting|going/.test(parts[2])) { const e = spanEnd(parts[3], a); if (e) return span(a, e); }
                    else { const e = dateOf(parts[3]); if (e) return span(a, e < a ? new Date(e.getFullYear() + 1, e.getMonth(), e.getDate()) : e); }
                    const r = recurring(parts[3]);
                    if (r) return withStart(r, a);
                }
            }
            const a = dateOf(rest);
            if (a) return every(a, 1);
        }
        if ((m = v.match(/^(.+?) (?:starting|beginning) (?:on |from )?(.+)$/))) {
            const a = dateOf(m[2]);
            if (a) {
                const e = spanEnd(m[1], a);
                if (e) return span(a, e);
                const mm = m[1].match(/^(.+?) (?:for|over) (.+)$/), r = mm && recurring(mm[1]), e2 = mm && spanEnd(mm[2], a);
                if (r && e2) { if (r.sched.type === 'daily') return span(a, e2); const st = withStart(r, a); if (st) return withEnd(st, e2); }
            }
        }
        // A repeating schedule plus "starting X": "every Tuesday starting next week", "Mondays from January"
        if ((m = v.match(/^(.+?) (?:starting|beginning|from|after) (?:on |from )?(.+?)(?: (for|until|through) (.+))?$/))) {
            const r = recurring(m[1]), a = dateOf(m[2]);
            if (r && a) {
                const st = withStart(r, a);
                if (!m[3]) return st;
                const e = /for/.test(m[3]) ? spanEnd(m[4], a) : dateOf(m[4]);
                if (st && e) return Object.assign(st, { sched: Object.assign({}, st.sched, st.sched.type === 'range' ? { end: dateKey(e) } : { end: dateKey(e) }), label: st.label + ' until ' + md(e) });
            }
        }
        // A repeating schedule that stops: "every Wednesday for a month", "Tuesdays until Christmas", "daily through Friday".
        if ((m = v.match(/^(.+?) (for|over|until|through|during|for the next|ending|ending on|till) (.+)$/)) && !re(`^(?:every |on )?${WD}s? (?:to|through) ${WD}s?$`).test(v)) {
            // "Monday and Tuesday for the next two weeks": named days plus a length means every week until then.
            const dayList = !recurring(m[1]) && re(`^(?:on |the |next |this )*(?:${WD}s?(?: and | & | or |,? ))*${WD}s?$`).test(m[1]) && /^(for|over|during|for the next|until|through|till)$/.test(m[2]) && !re(`^(?:next |this )?${WD}$`).test(m[3]) ? days(weekdaysIn(m[1])) : null;
            const r = recurring(m[1]) || dayList;
            if (r) {
                const end = spanEnd(m[3]) || endPoint(m[2], m[3]) || (/^(the )?month$/.test(m[3]) ? endOfMonth(t0) : null);
                const out = withEnd(r, end);
                if (out) return out;
            }
        }
        // "the next three Tuesdays", "3 Sundays", "the next two Mondays and Thursdays"
        if ((m = v.match(re(`^(?:the )?(?:next |coming |following )?${NUM}(?: of)?(?: the)? ((?:${WD}s?(?: and | & | or | ))*${WD}s?)$`))) && num(m[1])) {
            const n = Math.min(52, num(m[1])), wl = weekdaysIn(m[2]);
            const list = [];
            wl.forEach(i => { const first = nextWd(i); for (let k = 0; k < n; k++) list.push(plus(first, 7 * k)); });
            list.sort((a, b) => a - b);
            if (list.length <= 8) return Object.assign(dates(list), { label: `on the next ${n === 1 ? '' : n + ' '}${dayList(wl)}${n > 1 || wl.length > 1 ? 's' : ''}`.replace(/ & (\w+)s$/, 's & $1s').replace(/, (\w+)(?=,| &)/g, 's, $1s').replace(/^(.*?)(\w+) & /, '$1$2s & ') + ' (' + dates(list).label.replace(/^on /, '') + ')' });
            return { sched: { type: 'days', wds: wl, end: dateKey(list[list.length - 1]) }, label: `on the next ${n} ${dayList(wl)}s, through ${md(list[list.length - 1])}` };
        }

        // Repeating, no end.
        const rec = recurring(v);
        if (rec) return rec;

        // "until Christmas", "through Friday", "until the end of the month"
        if ((m = v.match(/^(until|through) (.+)$/))) { const d = endPoint(m[1], m[2]); if (d) return span(t0, d); const e = spanEnd(m[2]); if (e) return span(t0, e); }

        // A span of days from one date to another: "Dec 26 to Jan 2", "from Monday to Friday", "between the 5th and the 10th", "January 5 to 10"
        if ((m = v.match(/^(?:from |between )?(.+?) (?:to|through|until|and) (.+)$/)) && (!/ and /.test(v) || /^between /.test(v))) {
            let left = m[1], right = m[2];
            const mon = left.match(re(`^${MONTH} `));
            if (mon && /^\d{1,2}(st|nd|rd|th)?$/.test(right)) right = mon[1] + ' ' + right;
            if (/^\d{1,2}(st|nd|rd|th)?$/.test(left) && re(`^${MONTH} \\d`).test(right)) left = right.split(' ')[0] + ' ' + left;
            const a = dateOf(left), b = a && dateOf(right);
            if (a && b) {
                let bb = b;
                while (bb < a) bb = new Date(bb.getFullYear() + 1, bb.getMonth(), bb.getDate());
                if (bb - a < 400 * 864e5) return span(a, bb);
            }
        }

        // How long from today: "two weeks", "a couple of weeks", "the rest of the month"
        const e = spanEnd(v);
        if (e) return span(t0, e);

        // Several separate days: "Tuesday and Thursday", "Christmas and New Year's", "Dec 24, 25 and 31", "today and tomorrow"
        if (/ and | & /.test(v)) {
            const parts = v.split(/ and the | and | & /).map(x => x.trim()).filter(Boolean);
            let lastMonth = null;
            const list = parts.map(p => {
                const mm = p.match(re(`^${MONTH} `));
                if (mm) lastMonth = mm[1];
                if (lastMonth && /^\d{1,2}(st|nd|rd|th)?$/.test(p)) p = lastMonth + ' ' + p;
                return dateOf(p);
            });
            // a leading bare number takes the month of the next item: "the 24th and 25th of December"
            if (list.every(Boolean)) return dates(list);
            const tail = v.match(re(`^(.+) (?:of )?${MONTH}$`));
            if (tail) {
                const ps = tail[1].split(/ and the | and | & /).map(x => x.replace(/^the /, '').trim());
                const l2 = ps.map(p => dateOf(tail[2] + ' ' + p));
                if (l2.every(Boolean)) return dates(l2);
            }
        }

        const d = dateOf(v);
        if (d) return one(d);
        return { unknown: true };
    }

    const api = { parseWhen, normalizeWhen: normalize };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else Object.assign(root, api);
})(typeof window !== 'undefined' ? window : globalThis);
