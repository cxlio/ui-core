import type { DateFormat } from './datetime.js';
import { LRU } from './lru.js';

interface DateTools {
	formatter: Intl.DateTimeFormat;
	parse: (text: string) => Date;
}

const cache = new LRU<string, DateTools>(32);

const optionNames = [
	'localeMatcher', 'calendar', 'numberingSystem', 'hour12', 'hourCycle',
	'timeZone', 'weekday', 'era', 'year', 'month', 'day', 'dayPeriod',
	'hour', 'minute', 'second', 'fractionalSecondDigits', 'timeZoneName',
	'formatMatcher', 'dateStyle', 'timeStyle',
] as const satisfies readonly (keyof Intl.DateTimeFormatOptions)[];

function dateOptions(format?: DateFormat): Intl.DateTimeFormatOptions {
	if (!format || format === 'relative') return {};
	if (typeof format === 'string') return { dateStyle: format };
	const options: Intl.DateTimeFormatOptions = {};
	const copy = <K extends keyof Intl.DateTimeFormatOptions>(name: K) => {
		const value = format[name];
		if (value !== undefined) options[name] = value;
	};
	optionNames.forEach(copy);
	return options;
}

function editableDate(locale: string, format?: DateFormat) {
	const options = dateOptions(format);
	const key = JSON.stringify([locale, options]);
	const cached = cache.get(key);
	if (cached) return cached;

	const formatter = new Intl.DateTimeFormat(locale, {
		...options,
		calendar: options.calendar ?? new Intl.Locale(locale).calendar ?? 'gregory',
	});
	const tools = {
		formatter,
		parse: dateParser(formatter),
	};
	cache.set(key, tools);
	return tools;
}

function usesShortYear(options: Intl.ResolvedDateTimeFormatOptions) {
	return options.year === '2-digit' || options.dateStyle === 'short';
}

export function parseEditableDate(
	locale: string,
	text: string,
	format?: DateFormat,
) {
	return format === 'relative'
		? new Date(NaN)
		: editableDate(locale, format).parse(text);
}

export function formatEditableDate(
	locale: string,
	date: Date,
	format: DateFormat | undefined,
	focused: boolean,
) {
	const { formatter } = editableDate(locale, format);
	const year = date.getFullYear();
	if (!focused || (year >= 2000 && year <= 2099))
		return formatter.format(date);

	const options = formatter.resolvedOptions();
	if (options.calendar !== 'gregory' || !usesShortYear(options))
		return formatter.format(date);

	const fullYear = new Intl.NumberFormat(options.locale, {
		numberingSystem: options.numberingSystem,
		useGrouping: false,
		minimumIntegerDigits: 4,
	}).format(year);
	return formatter
		.formatToParts(date)
		.map(part => (part.type === 'year' ? fullYear : part.value))
		.join('');
}

export function calendarDate(year: number, month: number, day: number) {
	if (year < 1 || year > 9999) return new Date(NaN);
	const date = new Date(0);
	date.setFullYear(year, month - 1, day);
	date.setHours(0, 0, 0, 0);
	return date.getFullYear() === year &&
		date.getMonth() === month - 1 &&
		date.getDate() === day
		? date
		: new Date(NaN);
}

function dateParser(formatter: Intl.DateTimeFormat) {
	const options = formatter.resolvedOptions();
	const digits = new Intl.NumberFormat(options.locale, {
		useGrouping: false,
		numberingSystem: options.numberingSystem,
	});
	const normalize = (text: string, trim = true) => {
		for (let i = 0; i < 10; i++)
			text = text.replaceAll(digits.format(i), String(i));
		text = text
			.replace(/[\u200e\u200f\u061c]/g, '')
			.replace(/\s+/g, ' ')
			.toLocaleLowerCase(options.locale);
		return trim ? text.trim() : text;
	};
	const escape = (text: string) =>
		normalize(text, false).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const parts = formatter.formatToParts(new Date(2006, 10, 22));
	const months = Array.from({ length: 12 }, (_, month) =>
		normalize(
			formatter
				.formatToParts(new Date(2006, month, 22))
				.find(p => p.type === 'month')?.value ?? '',
		),
	);
	const numericMonth = months.every(month => /^\d+$/.test(month));
	const supported =
		options.calendar === 'gregory' &&
		options.timeZone ===
			new Intl.DateTimeFormat().resolvedOptions().timeZone &&
		!options.timeZoneName &&
		parts.every(p =>
			['year', 'month', 'day', 'weekday', 'literal'].includes(p.type),
		) &&
		['year', 'month', 'day'].every(type =>
			parts.some(p => p.type === type),
		) &&
		new Set(months).size === 12;
	const pattern = parts
		.map(p => {
			if (p.type === 'literal')
				return escape(p.value).replaceAll(' ', '\\s*');
			if (p.type === 'weekday') return '(?<weekday>.+?)';
			if (p.type === 'month' && !numericMonth)
				return `(?<month>${months.map(escape).join('|')})`;
			return `(?<${p.type}>\\d{1,${p.type === 'year' ? 4 : 2}})`;
		})
		.join('');
	const regex = supported ? new RegExp(`^${pattern}$`, 'u') : undefined;
	return (text: string) => {
		const fields = regex?.exec(normalize(text))?.groups;
		if (!fields) return new Date(NaN);
		const year =
			Number(fields.year) +
			(fields.year?.length === 2 && usesShortYear(options)
				? 2000
				: 0);
		const month = numericMonth
			? Number(fields.month)
			: months.indexOf(fields.month ?? '') + 1;
		const date = calendarDate(year, month, Number(fields.day));
		if (fields.weekday && !isNaN(date.getTime())) {
			const weekday = formatter
				.formatToParts(date)
				.find(p => p.type === 'weekday')?.value;
			if (normalize(weekday ?? '') !== fields.weekday)
				return new Date(NaN);
		}
		return date;
	};
}
