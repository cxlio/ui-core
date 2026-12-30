import { spec, type TestApi } from '@cxl/spec';
import { Date as DateElement } from './index.js';
import { parseDate, parseTime, TimeRegex } from './datetime.js';

function withFixedDate(run: () => void) {
	const Original = Date;
	const now = new Date(2026, 11, 30, 9, 4, 37, 456);
	globalThis.Date = new Proxy(Original, {
		construct(target, args, receiver): Date {
			return Reflect.construct(target, args.length ? args : [now], receiver) as Date;
		},
	});
	try {
		run();
	} finally {
		globalThis.Date = Original;
	}
}

export default spec('date', a => {
	for (const parse of [parseTime, parseDate]) {
		a.test(`${parse.name} rejects impossible times`, (a: TestApi) => {
			for (const input of [
				'25:15', '23:60', '10:15:60', '00:30 AM', '13:30 PM',
				'23:60:00.000', '25:15:00.000', '10:15:60.500',
			])
				a.ok(Number.isNaN(parse(input).getTime()));
		});

		a.test(`${parse.name} resolves local clock fields`, (a: TestApi) => {
			withFixedDate(() => {
				for (const [input, hour, minute, second] of [
					['23:59:59.500', 23, 59, 59],
					['00:00', 0, 0, 0],
					['23:59:59', 23, 59, 59],
					['12:15 AM', 0, 15, 0],
					['12:15 am', 0, 15, 0],
					['12:15 PM', 12, 15, 0],
					['12:15 pm', 12, 15, 0],
					['13:45:05', 13, 45, 5],
					['1:30 pm', 13, 30, 0],
					['12:00', 12, 0, 0],
				] as const) {
					const expected = new Date(2026, 11, 30, hour, minute, second);
					a.equal(parse(input).getTime(), expected.getTime());
				}
				a.ok(Number.isNaN(parse('bad').getTime()));
			});
		});
	}

	a.test('keeps clock prefix captures', (a: TestApi) => {
		const match = TimeRegex.exec('10:15:30.500');
		a.assert(match);
		a.equal(match[0], '10:15:30');
		a.equal(match[1], '10');
		a.equal(match[2], '15');
		a.equal(match[3], '30');
		a.equal(match[4], undefined);
	});

	a.test('preserves native parsing after a clock prefix', (a: TestApi) => {
		const input = '12:30 May 5 2020';
		a.equal(parseDate(input).getTime(), new Date(input).getTime());
	});

	a.test('preserves the instant of a UTC timestamp', (a: TestApi) => {
		a.equal(parseDate('2026-12-30T23:45:00Z').getTime(), Date.UTC(2026, 11, 30, 23, 45));
	});

	a.test('rejects impossible dates in ISO timestamps', (a: TestApi) => {
		for (const input of [
			'2026-02-29T10:00:00Z',
			'2026-04-31T12:30',
			'2026-02-29T10:00:00+02:00',
		])
			a.ok(Number.isNaN(parseDate(input).getTime()));
	});

	a.test('preserves offset and local timestamp semantics', (a: TestApi) => {
		a.equal(
			parseDate('2024-02-29T23:30:00.500-05:00').getTime(),
			Date.UTC(2024, 2, 1, 4, 30, 0, 500),
		);
		a.equal(
			parseDate('2026-04-30T12:30').getTime(),
			new Date(2026, 3, 30, 12, 30).getTime(),
		);
	});

	a.test('rejects impossible calendar dates', (a: TestApi) => {
		for (const input of ['2026-02-29', '1900-02-29', '2026-04-31'])
			a.ok(Number.isNaN(parseDate(input).getTime()));
	});

	for (const [invalid, valid, expected] of [
		['2026-02-29 ', ' 2024-02-29 ', new Date(2024, 1, 29)],
		['2026-02-29 10:00:00', '2024-02-29 10:00:00', new Date(2024, 1, 29, 10)],
	] as const) {
		a.test(`parseDate validates "${invalid}"`, (a: TestApi) => {
			a.ok(Number.isNaN(parseDate(invalid).getTime()));
			a.ok(Number.isNaN(parseDate(' ' + invalid).getTime()));
			a.equal(parseDate(valid).getTime(), expected.getTime());
		});

		a.test(`c-date rejects "${invalid}" and recovers`, async (a: TestApi) => {
			const { el, check } = await checkInvalidDate(a, invalid);
			el.setAttribute('date', valid);
			await check(expected);
		});
	}

	a.test('preserves native date formats', (a: TestApi) => {
		const input = 'Thu, 29 Feb 2024 10:00:00 GMT';
		a.equal(parseDate(input).getTime(), Date.parse(input));
	});

	async function checkInvalidDate(a: TestApi, initial: string) {
		const el = document.createElement('c-date');
		a.assert(el instanceof DateElement);
		el.setAttribute('locale', 'en-US');
		el.setAttribute('date', initial);
		a.dom.append(el);

		const check = async (expected: Date) => {
			await new Promise(requestAnimationFrame);
			if (Number.isNaN(expected.getTime()))
				a.ok(Number.isNaN(el.date?.getTime()));
			else a.equal(el.date?.getTime(), expected.getTime());
			a.equal(el.textContent, expected.toLocaleString('en-US'));
		};

		await new Promise(requestAnimationFrame);
		await check(new Date(NaN));
		return { el, check };
	}

	a.test('rejects initial and updated impossible timestamps and recovers', async (a: TestApi) => {
		const { el, check } = await checkInvalidDate(a, '2026-02-29T10:00:00Z');
		el.setAttribute('date', '2026-04-30T12:30');
		await check(new Date(2026, 3, 30, 12, 30));
		el.setAttribute('date', '2026-04-31T12:30');
		await check(new Date(NaN));
		el.setAttribute('date', '2024-02-29T23:30:00-05:00');
		await check(new Date(Date.UTC(2024, 2, 1, 4, 30)));
	});

	a.test('rejects initial and updated impossible times and recovers', async (a: TestApi) => {
		const { el, check } = await checkInvalidDate(a, '25:15');
		const setTime = (input: string) => withFixedDate(() => el.setAttribute('date', input));
		setTime('12:15 PM');
		await check(new Date(2026, 11, 30, 12, 15));
		setTime('23:60');
		await check(new Date(NaN));
		setTime('23:59:59');
		await check(new Date(2026, 11, 30, 23, 59, 59));
	});

	a.test('rejects fractional clock overflow and recovers', async (a: TestApi) => {
		const { el, check } = await checkInvalidDate(a, '23:60:00.000');
		for (const input of ['25:15:00.000', '10:15:60.500']) {
			withFixedDate(() => el.setAttribute('date', '23:59:59.500'));
			await check(new Date(2026, 11, 30, 23, 59, 59));
			el.setAttribute('date', input);
			await check(new Date(NaN));
		}
	});

	a.test('rejects initial and updated impossible dates and recovers', async (a: TestApi) => {
		const { el, check } = await checkInvalidDate(a, '2026-02-29');
		el.setAttribute('date', '2026-04-30');
		await check(new Date(2026, 3, 30));
		el.setAttribute('date', '2026-04-31');
		await check(new Date(NaN));
		el.setAttribute('date', '2024-02-29');
		await check(new Date(2024, 1, 29));
		el.removeAttribute('date');
		await new Promise(requestAnimationFrame);
		a.equal(el.date, undefined);
		a.equal(el.textContent, '');
	});

	a.test('keeps date-only input at local midnight', (a: TestApi) => {
		a.equal(parseDate('2000-02-29').getTime(), new Date(2000, 1, 29).getTime());
		a.equal(parseDate('2024-02-29').getTime(), new Date(2024, 1, 29).getTime());
		a.equal(parseDate('2026-04-30').getTime(), new Date(2026, 3, 30).getTime());
		a.equal(parseDate('2026-12-30').getTime(), new Date(2026, 11, 30).getTime());
	});

	a.test('updates, clears and restores the date attribute', (a: TestApi) => {
		const el = a.element('c-date');
		a.assert(el instanceof DateElement);
		withFixedDate(() => {
			const noon = new Date(2026, 11, 30, 12, 15);
			const midnight = new Date(2026, 11, 30, 0, 15);
			el.setAttribute('date', '12:15 PM');
			a.equal(el.date?.getTime(), noon.getTime());
			el.setAttribute('date', '12:15 AM');
			a.equal(el.date?.getTime(), midnight.getTime());
			el.removeAttribute('date');
			a.equal(el.date, undefined);
			el.setAttribute('date', '12:15 PM');
			a.equal(el.date?.getTime(), noon.getTime());
		});
	});
});
