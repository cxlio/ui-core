import { Component, attribute } from './component.js';

export type DateFormat = Intl.DateTimeFormatOptions | DatePresetFormat;
export type DatePresetFormat =
	| 'short'
	| 'long'
	| 'medium'
	| 'full'
	| 'relative';

export const DAY = 24 * 60 * 60 * 1000;
export const TimeRegex =
	/^\s*(\d{1,2})\s*:\s*(\d{1,2})\s*(?::(\d{1,2})\s*)?([pPaA][mM])?/;
const TimestampDateRegex = /^(\d{4}-\d{2}-(\d{2}))(?:[Tt]|\s+\d{1,2}:)/;
const SimpleDateRegex = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;

function isCompleteTime(m: RegExpExecArray) {
	const suffix = m.input.slice(m[0].length);
	return (
		!suffix.trim() ||
		(m[3] !== undefined && m[0].endsWith(m[3]) && /^\.\d+\s*$/.test(suffix))
	);
}

function parseClock(m: RegExpExecArray) {
	let hours = Number(m[1]);
	const minutes = Number(m[2]);
	const seconds = Number(m[3] ?? 0);
	const marker = m[4]?.toLowerCase();
	const invalidHour = marker ? hours < 1 || hours > 12 : hours > 23;
	if ((invalidHour || minutes > 59 || seconds > 59) && isCompleteTime(m))
		return new Date(NaN);

	if (marker && hours === 12) hours = 0;
	if (marker === 'pm') hours += 12;
	const result = new Date();
	result.setHours(hours, minutes, seconds, 0);
	return result;
}

export function parseTime(time: string) {
	const match = TimeRegex.exec(time);
	return match ? parseClock(match) : new Date(NaN);
}

export function parseDate(date: string) {
	const time = TimeRegex.exec(date);
	if (time && isCompleteTime(time)) return parseClock(time);

	const trimmed = date.trim();
	const timestamp = TimestampDateRegex.exec(trimmed);
	if (timestamp?.[1] && new Date(timestamp[1]).getUTCDate() !== Number(timestamp[2]))
		return new Date(NaN);

	const match = SimpleDateRegex.exec(trimmed);
	const localDate = match && (match[3] || trimmed === date);
	const result = new Date(localDate ? `${trimmed}T00:00` : date);
	if (
		match?.[3] &&
		(result.getFullYear() !== Number(match[1]) ||
			result.getMonth() + 1 !== Number(match[2]) ||
			result.getDate() !== Number(match[3]))
	)
		return new Date(NaN);
	return time && isNaN(result.getTime()) ? parseClock(time) : result;
}

export function presetDateFormat(
	date: Date,
	format: DatePresetFormat,
	locale?: string,
) {
	if (format === 'relative') {
		const today = new Date();
		if (date.getFullYear() === today.getFullYear()) {
			if (
				date.getDate() === today.getDate() &&
				date.getMonth() === today.getMonth()
			)
				return date.toLocaleTimeString(locale, {
					hour: '2-digit',
					minute: '2-digit',
					hourCycle: 'h24',
				});
			return date.toLocaleDateString(locale, {
				month: '2-digit',
				day: '2-digit',
			});
		}
		return date.toLocaleDateString(locale, {
			month: '2-digit',
			day: '2-digit',
			year: '2-digit',
		});
	}

	return date.toLocaleString(locale, {
		dateStyle: format,
		timeStyle: format,
	});
}

export function getMonthStartDate(date: Date) {
	return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function getMonthEndDate(date: Date) {
	return new Date(date.getFullYear(), date.getMonth() + 1, 1);
}

export function getMonthRange(date: Date) {
	return {
		start: getMonthStartDate(date),
		end: getMonthEndDate(date),
	};
}

export function getRangeDates(start: Date, end: Date) {
	const result: Date[] = [];
	const i = new Date(start);
	const endTime = end.getTime();

	do {
		const val = new Date(i);
		result.push(val);
		i.setDate(i.getDate() + 1);
	} while (i.getTime() < endTime);

	return result;
}

export function dayDiff(start: Date, end: Date) {
	return (end.getTime() - start.getTime()) / DAY;
}

export function toIsoDate(d: Date) {
	const y = d.getFullYear();
	const m = d.getMonth() + 1;
	const day = d.getDate();
	return (
		y + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day
	);
}

export function dateInRange(date: Date, start: Date, end: Date) {
	return date.getTime() >= start.getTime() && date.getTime() < end.getTime();
}

export function dateAttribute<
	T extends Component,
	K extends Extract<keyof T, string>,
>(name: Date | undefined extends T[K] ? K : never) {
	return attribute<T, K, Date | undefined>(name, {
		parse: val => (val ? parseDate(val) : undefined),
	});
}
