import { NumericInput } from './numeric-input.js';
import {
	component,
	attribute,
	property,
	get,
	create,
} from './component.js';
import { on } from './dom.js';
import { merge } from './rx.js';
import { inputTextBase } from './input-text.js';
import { $valueProxy } from './input-proxy.js';
import { content, getLocale } from './locale.js';

declare module './component.js' {
	interface Components {
		'c-input-currency': InputCurrency;
	}
}

function compactPattern(locale: string, currency: string) {
	const markers = new Set<string>();
	for (const [display, coefficients] of [
		[{}, [1]],
		[{ compactDisplay: 'short', currencyDisplay: 'name' }, [1, 1.2, 2, 3, 5]],
		[{ compactDisplay: 'long', currencyDisplay: 'name' }, [1, 1.2, 2, 3, 5]],
	] as const) {
		const formatter = new Intl.NumberFormat(locale, {
			style: 'currency', currency, notation: 'compact', ...display,
		});
		for (let power = 3; power <= 16; power++) {
			for (const coefficient of coefficients) {
				const parts = formatter.formatToParts(coefficient * 10 ** power);
				const marker = parts.find(part => part.type === 'compact')?.value;
				if (marker) markers.add(marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
			}
		}
	}
	return markers.size
		? new RegExp(`(?<![\\p{L}\\p{M}])(?:${[...markers].join('|')})(?![\\p{L}\\p{M}])`, 'iu')
		: /(?!)/;
}

const nameSamples = [-9876543210.5, 0, 1, 2, 3, 5, 11, 21, 1000000];

function currencyMarkers(symbols: Intl.NumberFormat) {
	const { locale, currency, currencyDisplay } = symbols.resolvedOptions();
	const markers = new Set<string>();
	const currencySymbols = new Set<string>();
	for (const display of ['symbol', 'narrowSymbol', 'name'] as const) {
		const formatter = display === currencyDisplay ? symbols : new Intl.NumberFormat(locale, {
			style: 'currency', currency, currencyDisplay: display,
			minimumFractionDigits: 0, maximumFractionDigits: 2,
		});
		for (const amount of display === 'name' ? nameSamples : [1]) {
			const marker = formatter.formatToParts(amount).find(part => part.type === 'currency')
				?.value.replace(/\p{Bidi_Control}/gu, '');
			if (!marker) continue;
			markers.add(marker);
			if (display !== 'name') currencySymbols.add(marker.toUpperCase());
		}
	}
	if (currency) markers.add(currency);
	for (const [symbol, code] of Object.entries(currencyBySymbol))
		if (code === currency) {
			markers.add(symbol);
			currencySymbols.add(symbol.toUpperCase());
		}
	const alternatives = [...markers].sort((a, b) => b.length - a.length).map(marker => {
		const start = /^[\p{L}\p{M}]/u.test(marker) ? '(?:(?<![\\p{L}\\p{M}])|(?<=[^\\p{L}\\p{M}]x))' : '';
		const end = /[\p{L}\p{M}]$/u.test(marker) ? '(?:(?![\\p{L}\\p{M}])|(?=x[^\\p{L}\\p{M}]))' : '';
		return start + marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + end;
	});
	return { pattern: new RegExp(alternatives.join('|'), 'giu'), currencySymbols };
}

function accountingLabels(prefix: string, suffix: string, markers: RegExp, symbols: Set<string>) {
	const before = prefix.trimEnd();
	const after = suffix.trimStart();
	const leading = before.match(markers)?.at(-1);
	if (leading && symbols.has(leading.toUpperCase()) && before.endsWith(leading))
		return [before.slice(0, -leading.length), suffix];
	const trailing = after.match(markers)?.[0];
	if (trailing && symbols.has(trailing.toUpperCase()) && after.startsWith(trailing))
		return [prefix, after.slice(trailing.length)];
}

function hasUnidentifiedNumber(label: string, decimal: string, group?: string) {
	const numeric = label.replaceAll(decimal, '.').replaceAll(group ?? ',', ',');
	if (/(?<![\p{L}\p{M}])[.,]\d|\d[.,\s]+\d/u.test(numeric)) return true;
	for (const match of label.matchAll(/[\p{L}\p{M}\d]+(?:-[\p{L}\p{M}\d]+)*/gu)) {
		const [token] = match;
		if (!/\d/.test(token)) continue;
		if (!token.includes('-') && /[\p{L}\p{M}]/u.test(token)) continue;
		if (/^(?:id|identifier|no|number|ref|reference)-/i.test(token)) continue;
		const before = label.slice(0, match.index);
		if (/(?:[#№]|\b(?:id|identifier|no|number|ref|reference)\b)[^#№\p{L}\p{M}\d()+−]*$/iu.test(before)) continue;
		return true;
	}
	return false;
}

function hasCompetingPrice(label: string, markers: RegExp, locale: string, decimal: string, group?: string) {
	if (/\p{Sc}/u.test(label) || label.search(markers) !== -1) return true;
	if (!label.trim()) return false;
	if (hasUnidentifiedNumber(label, decimal, group)) return true;
	const normalized = normalizeName(label, locale);
	for (const name of currencyNames(locale).keys()) {
		const index = normalized.indexOf(name);
		if (index < 0) continue;
		const before = normalized.slice(0, index);
		const after = normalized.slice(index + name.length);
		if (!/[\p{L}\p{M}]$/u.test(before) && !/^[\p{L}\p{M}]/u.test(after)) return true;
	}
	for (const [code] of label.matchAll(/(?<![\p{L}\p{M}_])[a-z]{3}(?![\p{L}\p{M}_])/giu))
		if (currencyCodes.has(code.toUpperCase())) return true;
	return false;
}

function hasInteriorMarker(value: string, markers: RegExp) {
	const interior = /\d([\s\S]*)\d/.exec(value)?.[1];
	return !!interior && interior.search(markers) !== -1;
}

function hasMarkedExpression(text: string) {
	if (!/\p{Sc}/u.test(text)) return false;
	if (text.includes('%')) {
		const percentage = /%\s*\d+(?:[.,]\d+)?/.exec(text)
			?? /(?<!\d)\d+(?:[.,]\d+)?\s*%/.exec(text);
		if (percentage && /\d/.test(text.replace(percentage[0], ''))) return true;
	}
	const quantity = /(?<![\p{L}\p{M}_])(?:qty\.?|quantity)\s*(?::\s*)?\d+(?:[.,]\d+)*/iu.exec(text)
		?? /(?<![\p{L}\p{M}\p{N}_])\d+(?:[.,]\d+)*\s*(?:item|unit|pc|piece|hour|hr|day|week|month|year)s?(?![\p{L}\p{M}\p{N}_])/iu.exec(text)
		?? /(?<![\p{L}\p{M}\p{N}_])\d+(?:[.,]\d+)*\s*(?:k?g|lbs?|oz)(?![\p{L}\p{M}\p{N}_])/iu.exec(text);
	if (quantity && /\d/.test(text.replace(quantity[0], ''))) return true;
	return /\d[^\d+−/×*-]*[+−/×*-]\D*\d/.test(text)
		|| /\d\D*\bto\b\D*\d/i.test(text)
		|| /\d\D*(?<![\p{L}\p{M}\p{N}_])(?:à|bis|every|for|per)(?![\p{L}\p{M}\p{N}_])\D*\d/iu.test(text)
		|| /\d\D*(?<![\p{L}\p{M}])x(?![\p{L}\p{M}])\D*\d/iu.test(text);
}

function hasMultiplePrices(text: string) {
	if (!/\s/.test(text)) return false;
	let hasDigits = false;
	let hasCurrency = false;
	let foundPrice = false;
	for (const part of text.split(/\s+/)) {
		hasDigits ||= /\d/.test(part);
		hasCurrency ||= /\p{Sc}/u.test(part);
		if (hasDigits && hasCurrency) {
			if (foundPrice) return true;
			foundPrice = true;
			hasDigits = hasCurrency = false;
		}
	}
	return false;
}

function isSingleAmount(text: string, decimalSeparator: string, group?: string) {
	const amount = text.trim().replace(/^[-−+]|[-−]$/g, '').trim();
	const [integer = '', fraction = '', extra] = amount.split(decimalSeparator);
	if (extra !== undefined || /\D/.test(fraction)) return false;
	const spaces = /[ \u00a0\u202f]/;
	let separator: string | RegExp = decimalSeparator === ',' ? '.' : ',';
	if (group && integer.includes(group)) separator = group;
	if (!separator.trim() || (decimalSeparator === ',' && spaces.test(integer))) separator = spaces;
	const groups = integer.split(separator);
	if (groups.length === 1) return !/\D/.test(integer);
	return groups.every((part, index) => {
		if (!index) return /^\d{1,3}$/.test(part);
		if (index === groups.length - 1) return /^\d{3}$/.test(part);
		return /^\d{2,3}$/.test(part);
	});
}

const currencyCodes = new Set(Intl.supportedValuesOf('currency'));

const namesByLocale = new Map<string, Map<string, string>>();

function normalizeName(name: string, locale: string) {
	return name.replace(/\p{Bidi_Control}/gu, '').trim().replace(/\s+/g, ' ').toLocaleLowerCase(locale);
}

function currencyNames(locale: string) {
	const cached = namesByLocale.get(locale);
	if (cached) return cached;
	const names = new Map<string, string>();
	const rules = new Intl.PluralRules(locale);
	const samples = new Map(nameSamples.map(n => [rules.select(n), n]));
	for (const currency of currencyCodes) {
		const formatter = new Intl.NumberFormat(locale, {
			style: 'currency', currency, currencyDisplay: 'name',
			minimumFractionDigits: 0, maximumFractionDigits: 2,
		});
		for (const sample of samples.values()) {
			const part = formatter.formatToParts(sample).find(part => part.type === 'currency');
			if (!part || part.value === currency) continue;
			const name = normalizeName(part.value, locale);
			const previous = names.get(name);
			names.set(name, previous === undefined || previous === currency ? currency : '');
		}
	}
	namesByLocale.set(locale, names);
	return names;
}

const currencyBySymbol: Record<string, string> = {
	'A$': 'AUD', 'AU$': 'AUD', 'CA$': 'CAD', 'CN¥': 'CNY',
	'EC$': 'XCD', 'HK$': 'HKD', 'MX$': 'MXN',
	'NT$': 'TWD', 'NZ$': 'NZD', 'R$': 'BRL', 'US$': 'USD',
	'؋': 'AFN', '֏': 'AMD', '₼': 'AZN', '৳': 'BDT', '₡': 'CRC',
	'€': 'EUR', '₾': 'GEL', '₪': 'ILS', '₹': 'INR', '⃀': 'KGS',
	'៛': 'KHR', '₸': 'KZT', '₭': 'LAK', '₮': 'MNT', '₦': 'NGN',
	'₱': 'PHP', '₲': 'PYG', '₽': 'RUB', '฿': 'THB', '₺': 'TRY',
	'₴': 'UAH', '₫': 'VND',
};

function labeledSuffixCode(text: string, locale: string, decimal: string) {
	const label = text.indexOf(':');
	if (label < 0) return;
	const value = text.slice(label + 1).replaceAll(decimal, '.');
	const boundary = /\d\.?[()\s+−-]*(?=\p{L})/u.exec(value);
	if (!boundary) return;
	const suffix = normalizeName(value.slice(boundary.index + boundary[0].length), locale);
	const names = currencyNames(locale);
	let longest = '';
	for (const name of names.keys()) {
		if (name.length <= longest.length || !suffix.startsWith(name)) continue;
		if (!/^[\p{L}\p{M}\p{N}_]/u.test(suffix.slice(name.length))) longest = name;
	}
	return names.get(longest);
}

function hasForeignMarker(text: string, locale: string, currency: string, decimal: string) {
	if (!/[\p{Sc}\p{L}]/u.test(text)) return false;
	const amount = /\d(?:[\s\S]*\d)?/.exec(text);
	if (!amount) return false;
	let prefix = text.slice(0, amount.index);
	if (prefix.endsWith(decimal)) prefix = prefix.slice(0, -decimal.length);
	let suffix = text.slice(amount.index + amount[0].length);
	if (suffix.startsWith(decimal)) suffix = suffix.slice(decimal.length);
	const active = currency.toUpperCase();
	for (const [index, side] of [prefix, suffix].entries()) {
		for (const symbol of side.match(/(?<![\p{L}\p{M}_])(?:[A-Z]{1,2}\$|CN¥)|\p{Sc}/gu) ?? []) {
			const code = currencyBySymbol[symbol];
			if (code && code !== active) return true;
		}
		if (!/\p{L}/u.test(side)) continue;
		const candidate = index === 0 ? side.slice(side.lastIndexOf(':') + 1) : side;
		const name = normalizeName(candidate, locale).replace(/^[()+− -]{1,4}|[()+− -]{1,4}$/g, '');
		if (name === active.toLocaleLowerCase(locale)) continue;
		const code = currencyNames(locale).get(name);
		if (code && code !== active) return true;
	}
	const suffixCode = labeledSuffixCode(text, locale, decimal);
	return !!suffixCode && suffixCode !== active;
}

function labeledAmount(text: string, currency: string, markers: RegExp, decimal: string, group?: string) {
	const label = /^\D+:/.exec(text);
	if (!label) return;
	const value = text.slice(label[0].length).trim();
	if (value.includes('−') && value.match(markers)) {
		const numeric = value.replace(markers, ' ').replace(/(?<=\d)\D+$/, '').trim();
		if (numeric.startsWith('−') && isSingleAmount(numeric, decimal, group))
			return numeric;
	}
	const wrapped = value.startsWith('(') && value.endsWith(')');
	const amount = codedAmount(value, currency, wrapped);
	if (amount !== undefined && /\d/.test(amount) && isSingleAmount(amount, decimal, group))
		return `(${amount})`;
}

function isForeignCode(code: string | undefined, currency: string) {
	return !!code && code.toUpperCase() !== currency.toUpperCase() && currencyCodes.has(code.toUpperCase());
}

function hasForeignCode(text: string, currency: string, decimal: string, markers: RegExp) {
	const label = text.indexOf(':');
	if (label !== -1) {
		const value = text.slice(label + 1).replace(markers, '$').replaceAll(decimal, '.');
		for (const match of value.matchAll(/(?<![\p{L}\p{M}_])([A-Za-z]{3})[()+−\s\p{Sc}-]*\.?\d/gu))
			if (isForeignCode(match[1], currency)) return true;
		for (const match of value.matchAll(/\d\.?[)\s\p{Sc}+−-]*(?:([A-Za-z]{3})(?![\p{L}\p{M}_])|\(\s*([A-Za-z]{3})\s*\))/gu)) {
			if (match[1]?.toUpperCase() === 'ALL'
				&& /^\s+inclusive(?![\p{L}\p{M}\p{N}_])/iu.test(value.slice(match.index + match[0].length))) continue;
			if (isForeignCode(match[1] ?? match[2], currency)) return true;
		}
	}
	const prefix = /^[()+−\s-]*([A-Za-z]{3})(?![\p{L}\p{M}_])/u.exec(text)?.[1];
	const suffix = /(?<![\p{L}\p{M}_])([A-Za-z]{3})[()+−\s-]*$/u.exec(text)?.[1];
	return isForeignCode(prefix, currency) || isForeignCode(suffix, currency);
}

function codedAmount(text: string, currency: string, wrapped: boolean) {
	const value = wrapped ? text.slice(1, -1).trim() : text;
	const code = currency.toUpperCase();
	let amount: string;
	if (/^[A-Za-z]{3}(?![A-Za-z])/.exec(value)?.[0].toUpperCase() === code)
		amount = value.slice(3).trim();
	else if (/(?<![A-Za-z])[A-Za-z]{3}$/.exec(value)?.[0].toUpperCase() === code)
		amount = value.slice(0, -3).trim();
	else return;
	return wrapped ? amount : /^\(([^()]*)\)$/.exec(amount)?.[1];
}

const scientificAmount = /\d[.,]?[Ee][+−-]?\d/;

function normalizeNumber(
	value: string,
	decimalSeparator: string,
	minusSign: string,
	trailingMinus: boolean,
	currency: string,
	group: string | undefined,
) {
	const text = value
		.replace(/\p{Bidi_Control}/gu, '')
		.trim()
		.replace(/^([A-Za-z]{3}\s*)?−/, '$1-')
		.replaceAll(minusSign, '-');
	if (scientificAmount.test(text)) return NaN;
	const grouped = /^\D*\d{1,3}(\D)\d{3}(?:\1\d{3})+\D*$/.exec(text)
		?? /^\D*\d{1,2}(\D)\d{2}(?:\1\d{2})*\1\d{3}(?:(?!\1)[.,]\d+)?\D*$/.exec(text);
	if (grouped?.[1] === decimalSeparator) return NaN;
	if (decimalSeparator === '.' &&
		/^(?:[^\d.,]*|[^.,]*\d(?:\.\d{3})*),\d{1,2}[^\d.,]*$/.test(text)) return NaN;
	if (decimalSeparator === ',') {
		if (/^[^\d.,]*\d*\.\d{1,2}[^\d.,]*$/.test(text)) return NaN;
		if (/^[^\d.,]*\d{1,3}(?:[, \u00a0\u202f]\d{3})+\.\d{1,2}[^\d.,]*$/.test(text)) return NaN;
	}
	const accounting = text.startsWith('(') && text.endsWith(')');
	const amount = codedAmount(text, currency, accounting);
	if (amount !== undefined && !isSingleAmount(amount, decimalSeparator, group)) return NaN;
	const normalized = [...text]
		.filter(ch => /\d/.test(ch) || ch === decimalSeparator || ch === '-')
		.join('')
		.replace(decimalSeparator, '.')
		.replace(/(?!^)-/g, '')
		.replace(/^([^.]*\.[^.]*)\./, '$1');
	const number = parseFloat(normalized);
	if (isNaN(number)) return undefined;
	return (trailingMinus && text.endsWith('-')) || accounting || amount !== undefined
		? -Math.abs(number)
		: number;
}

/**
 * Input for monetary values with locale-aware parsing and currency formatting.
 * Formats values on blur and preserves the text and cursor while typing.
 *
 * @title Currency Input Field
 * @icon attach_money
 * @tagName c-input-currency
 * @see Field
 * @demo
 * <c-field>
 *   <c-label>Currency Input</c-label>
 *   <c-input-currency locale="en" value="20.05"></c-input-currency>
 * </c-field>
 */
export class InputCurrency extends NumericInput {
	/**
	 * The current monetary value as a number. Empty input becomes undefined.
	 * @attribute
	 */
	value: number | undefined = undefined;

	/**
	 * Overrides the active application locale with a registered locale.
	 * @attribute
	 */
	locale?: string;

	/** Currency and precision options passed to Intl.NumberFormat. */
	format?: Intl.NumberFormatOptions;

	/**
	 * Omits the currency symbol from the formatted text.
	 * @attribute
	 * @demo
	 * <c-field>
	 *   <c-label>Amount</c-label>
	 *   <c-input-currency locale="en" hidesymbol value="20.05"></c-input-currency>
	 * </c-field>
	 */
	hidesymbol = false;

	/** The native input used for text entry. */
	readonly inputEl: HTMLInputElement = create('input', { className: 'input' });

	static {
		component(InputCurrency, {
			tagName: 'c-input-currency',
			init: [
				attribute('value', {
					parse(value) {
						if (!value?.trim()) return undefined;
						return value === 'infinity' ? Infinity : Number(value);
					},
				}),
				attribute('locale'),
				property('format'),
				attribute('hidesymbol'),
			],
			augment: [
				...inputTextBase,
				$ => $.append($.inputEl),
				$ => {
					let locale = content.locale.value;
					let currencyToken = '';
					let markers: RegExp;
					let currencySymbols: Set<string>;
					let compact: RegExp | undefined;
					let exponent = 'E';
					let minusSign = '-';
					let trailingMinus = false;
					let leadingMinus = false;
					let decimal = locale.decimalSeparator;
					let group: string | undefined;
					const digits = new Map<string, string>();
					const asciiDigits = (text: string) =>
						digits.size ? Array.from(text, ch => digits.get(ch) ?? ch).join('') : text;
					function updateSymbols() {
						compact = undefined;
						const symbols = new Intl.NumberFormat(locale.localeName, {
							numberingSystem: $.format?.numberingSystem,
							useGrouping: true,
							style: 'currency',
							currency: $.format?.currency ?? locale.currencyCode,
							currencyDisplay: $.format?.currencyDisplay,
							minimumFractionDigits: 0,
							maximumFractionDigits: 2,
						});
						const parts = symbols.formatToParts(-9876543210.5);
						decimal = parts.find(part => part.type === 'decimal')?.value ?? locale.decimalSeparator;
						group = parts.find(part => part.type === 'group')?.value;
						currencyToken = parts.find(part => part.type === 'currency')?.value ?? '';
						({ pattern: markers, currencySymbols } = currencyMarkers(symbols));
						minusSign = parts.find(part => part.type === 'minusSign')?.value ?? '-';
						const signParts = $.format?.currencySign || $.format?.signDisplay
							? format(-1, 'standard')
							: parts;
						const minus = signParts.findIndex(part => part.type === 'minusSign');
						const integerIndex = signParts.findIndex(part => part.type === 'integer');
						trailingMinus = minus > integerIndex;
						leadingMinus = minus >= 0 && minus < integerIndex;
						const integer = parts
							.filter(part => part.type === 'integer')
							.map(part => part.value)
							.join('');
						digits.clear();
						if (integer && integer !== '9876543210') {
							let digit = 9;
							for (const ch of integer) digits.set(ch, String(digit--));
						}
						const separator = format(1000, 'scientific')
							.find(part => part.type === 'exponentSeparator');
						exponent = asciiDigits(separator?.value ?? 'E');
					}

					const format = (number: number, notation = $.format?.notation) =>
						new Intl.NumberFormat(locale.localeName, {
							currency: locale.currencyCode,
							...$.format,
							notation,
							style: 'currency',
						}).formatToParts(number);

					function acceptsTrailingMinus(text: string, separator: string) {
						if (trailingMinus) return true;
						if (!leadingMinus || !text.trimEnd().endsWith('-')) return false;
						const symbol = text.match(markers)?.[0];
						return !!symbol && /\p{Sc}/u.test(symbol)
							&& isSingleAmount(text.replace(symbol, ''), separator, group);
					}

					function hasCompactMarker(text: string, currency: string) {
						if (!/\d/.test(text) || !/\p{L}/u.test(text)) return false;
						compact ??= compactPattern(locale.localeName, currency);
						return compact.test(text);
					}

					function invalidUnmarkedAmount(prefix: string, amount: string) {
						const quantity = amount.trim().replaceAll(decimal, '.').replaceAll(group ?? ',', ',');
						return /\p{Sc}/u.test(amount) || (
							/^[.,]?\d+(?:[.,\s]\d+)*\s*\p{L}[\p{L}\p{M}]*(?:\s+\p{L}[\p{L}\p{M}]*)*$/u.test(quantity)
							&& /\d/.test(prefix) && prefix.search(markers) !== -1);
					}

					function validateAmount(value: string, text: string, currency: string, separator: string) {
						function foreign(source: string) {
							return hasForeignCode(source, currency, separator, markers)
								|| hasForeignMarker(source, locale.localeName, currency, separator);
						}
						function foreignAccounting(amount: string, prefix: string, suffix: string) {
							const before = /(?<![\p{L}\p{M}_])(?:[A-Z]{1,2}\$|CN¥)\s*$/iu.exec(prefix);
							const after = /^\s*(?:[A-Z]{1,2}\$|CN¥)/iu.exec(suffix);
							return foreign(amount) || [before, after].some(match => {
								const code = match && currencyBySymbol[match[0].trim().toUpperCase()];
								return code && code !== currency.toUpperCase();
							});
						}
						function invalidAnnotation(prefix: string, suffix: string, amount: string) {
							const labels = accountingLabels(prefix, suffix, markers, currencySymbols);
							return labels?.every(label => !label.trim()) && !isSingleAmount(amount, separator, group);
						}
						if (foreign(text)) return;
						const marked = text.replace(markers, '$');
						if (hasMarkedExpression(marked) || hasMultiplePrices(marked)) return;
						for (const match of text.matchAll(/\(([^()]+)\)/g)) {
							const [wrapped, amount] = match;
							if (!amount) continue;
							const prefix = text.slice(0, match.index);
							const suffix = text.slice(match.index + wrapped.length);
							if (!prefix.trim() && !suffix.trim()) break;
							if (!/\d/.test(amount)) {
								if (invalidAnnotation(prefix, suffix, amount)) return;
								continue;
							}
							if (foreignAccounting(amount, prefix, suffix)) return;
							const marker = amount.match(markers)?.[0];
							if (!marker && invalidUnmarkedAmount(prefix, amount)) return;
							const labels = marker ? [prefix, suffix] : accountingLabels(prefix, suffix, markers, currencySymbols);
							if (!labels) continue;
							const numeric = marker ? amount.replace(marker, '') : amount;
							if (hasCompactMarker(labels.join(wrapped), currency)) return;
							if (labels.some(label => scientificAmount.test(label.replaceAll(exponent, 'E'))
								|| hasCompetingPrice(label, markers, locale.localeName, decimal, group) || foreign(label))) return;
							if (hasInteriorMarker(amount, markers) || !isSingleAmount(numeric, separator, group)) return;
							return `(${numeric})`;
						}
						return hasInteriorMarker(text, markers) ? undefined : value;
					}

					function stripCurrency(value: string, currency: string, labeledText?: string) {
						const parenthesized = value.includes('(');
						const unmarked = value.replace(currencyToken, '');
						if (hasCompactMarker(unmarked, currency)) return;
						if (labeledText) return labeledText;
						return parenthesized && currencyToken === currency.toUpperCase() ? value : unmarked;
					}

					const activeGroup = () => $.format?.useGrouping === false ? undefined : group;
					const needsEditor = () =>
						($.format?.notation ?? 'standard') !== 'standard' ||
						($.format?.signDisplay === 'never' &&
							$.value !== undefined && $.value < 0 && Number.isFinite($.value));
					let editRevision = 0;
					const settings = merge(
						getLocale($).filter(value => value !== locale).tap(value => {
							locale = value;
							updateSymbols();
						}),
						get($, 'format').tap(updateSymbols),
						get($, 'hidesymbol'),
					)
						.map(() => editRevision)
						.raf()
						.filter(revision => revision === editRevision);

					return $valueProxy({
						host: $,
						input: $.inputEl,
						formatFocusedUpdates: true,
						update: merge(settings, on($.inputEl, 'focus').filter(needsEditor)),
						toText: (number, old, native) => {
							if (Number.isNaN(number)) return native ? old : '';
							if (number === undefined) return '';
							if (needsEditor() && $.inputEl.matches(':focus')) {
								return new Intl.NumberFormat(locale.localeName, {
									numberingSystem: $.format?.numberingSystem,
									useGrouping: false,
									maximumSignificantDigits: 21,
								}).format(number);
							}
							return format(number)
								.filter(part => !$.hidesymbol || part.type !== 'currency')
								.map(part => part.value)
								.join('');
						},
						toValue: value => {
							if ($.inputEl.matches(':focus')) editRevision++;
							const currency = $.format?.currency ?? locale.currencyCode;
							value = asciiDigits(value);
							if (/(?!\d)\p{Nd}/u.test(value)) return NaN;
							if (/\d[^\d–—\t]*[–—\t]\D*\d/.test(value)) return NaN;
							let text = value.replace(/\p{Bidi_Control}/gu, '');
							const separator = value.includes(decimal) || locale.decimalSeparator === activeGroup()
								? decimal
								: locale.decimalSeparator;
							const labeled = labeledAmount(text, currency, markers, separator, group);
							const validated = validateAmount(value, text, currency, separator);
							if (validated === undefined) return NaN;
							if (validated !== value) value = text = validated;
							const sign = text.indexOf('−');
							if (sign > 0) {
								const prefix = text.slice(0, sign).trim();
								if (prefix.match(markers)?.[0] === prefix)
									value = value.replace('−', '-');
							}
							const numericText = stripCurrency(value, currency, labeled);
							if (numericText === undefined) return NaN;
							const number = normalizeNumber(
								exponent === 'E' ? numericText : numericText.replaceAll(exponent, 'E'),
								separator,
								minusSign,
								acceptsTrailingMinus(text, separator),
								currency,
								group,
							);
							if (number === undefined) return undefined;
							if (!Number.isFinite(number)) return NaN;

							const result = format(number, 'standard')
								.filter(part =>
									['integer', 'fraction', 'decimal'].includes(part.type),
								)
								.map(part => (part.type === 'decimal' ? '.' : part.value))
								.join('');
							const amount = Math.sign(number) * parseFloat(asciiDigits(result));
							return Number.isFinite(amount) ? amount : NaN;
						},
					});
				},
			],
		});
	}
}
