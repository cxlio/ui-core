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

function currencyCodePattern(currency: string) {
	return new RegExp(`(?<![\\p{L}\\p{M}])${currency}(?![\\p{L}\\p{M}])`, 'giu');
}

function alternateSymbol(symbols: Intl.NumberFormat) {
	const { locale, currency, currencyDisplay } = symbols.resolvedOptions();
	if (currencyDisplay !== 'code' && currencyDisplay !== 'name') return '';
	return new Intl.NumberFormat(locale, { style: 'currency', currency })
		.formatToParts(1).find(part => part.type === 'currency')?.value.replace(/\p{Bidi_Control}/gu, '') ?? '';
}

function currencyMarkers(symbols: Intl.NumberFormat, token: string) {
	const markers = new Set<string | RegExp>();
	if (token) markers.add(token);
	const { currency, currencyDisplay } = symbols.resolvedOptions();
	if (currency) markers.add(currencyCodePattern(currency));
	if (currencyDisplay === 'name') {
		for (const amount of [0, 1, 2, 3, 5, 11, 21, 1000000]) {
			const name = symbols.formatToParts(amount).find(part => part.type === 'currency');
			if (name) markers.add(name.value);
		}
	}
	return markers;
}

function hasInteriorMarker(value: string, currency: string, markers: Set<string | RegExp>) {
	const bidi = /\p{Bidi_Control}/gu;
	const text = value.replace(bidi, '');
	const interior = /\d([\s\S]*)\d/.exec(text)?.[1];
	if (!interior) return false;
	for (const marker of markers) {
		if (typeof marker === 'string') {
			const token = marker.replace(bidi, '');
			if (token && token !== currency.toUpperCase() && interior.includes(token)) return true;
		} else if (interior.search(marker) !== -1) return true;
	}
	return false;
}

function hasMarkedExpression(value: string, currency: string, markers: Set<string | RegExp>) {
	const hasOperator = /\d[^\d+−/×*-]*[+−/×*-]\D*\d/.test(value)
		|| /\d\D*\bto\b\D*\d/i.test(value)
		|| /\d\D*(?<![\p{L}\p{M}\p{N}_])(?:à|bis)(?![\p{L}\p{M}\p{N}_])\D*\d/iu.test(value);
	if (!hasOperator && !/x/i.test(value)) return false;
	let text = value;
	for (const marker of markers) {
		if (typeof marker === 'string') text = text.replaceAll(marker, '$');
	}
	text = text.toUpperCase().replaceAll(currency.toUpperCase(), '$');
	if (!/\p{Sc}/u.test(text)) return false;
	return hasOperator || /\d\D*(?<![\p{L}\p{M}])X(?![\p{L}\p{M}])\D*\d/u.test(text);
}

function hasMultiplePrices(value: string, markers: Set<string | RegExp>) {
	if (!/\s/.test(value)) return false;
	let text = value;
	for (const marker of markers) text = text.replaceAll(marker, '$');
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
	if (/\d[.,]?[Ee][+−-]?\d/.test(text)) return NaN;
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
					let prefixSymbol = '';
					let markers = new Set<string | RegExp>();
					let compact: RegExp | undefined;
					let exponent = 'E';
					let minusSign = '-';
					let trailingMinus = false;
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
						markers = currencyMarkers(symbols, currencyToken);
						prefixSymbol = alternateSymbol(symbols);
						minusSign = parts.find(part => part.type === 'minusSign')?.value ?? '-';
						const signParts = $.format?.currencySign || $.format?.signDisplay
							? format(-1, 'standard')
							: parts;
						trailingMinus = signParts.findIndex(part => part.type === 'minusSign')
							> signParts.findIndex(part => part.type === 'integer');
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

					function hasCompactMarker(text: string, currency: string) {
						if (!/\d/.test(text) || !/\p{L}/u.test(text)) return false;
						compact ??= compactPattern(locale.localeName, currency);
						return compact.test(text);
					}

					const activeGroup = () => $.format?.useGrouping === false ? undefined : group;
					const scaled = () => ($.format?.notation ?? 'standard') !== 'standard';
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
						update: merge(settings, on($.inputEl, 'focus').filter(scaled)),
						toText: (number, old, native) => {
							if (Number.isNaN(number)) return native ? old : '';
							if (number === undefined) return '';
							if (scaled() && $.inputEl.matches(':focus')) {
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
							if (/\d[^\d–—\t]*[–—\t]\D*\d/.test(value)) return NaN;
							if (hasMarkedExpression(value, currency, markers)) return NaN;
							if (hasMultiplePrices(value, markers)) return NaN;
							const parenthesized = value.includes('(');
							if (hasInteriorMarker(value, currency, markers)) return NaN;
							const unmarked = value.replace(currencyToken, '');
							if (hasCompactMarker(unmarked, currency)) return NaN;
							const codedAccounting = parenthesized && currencyToken === currency.toUpperCase();
							if (!codedAccounting) value = unmarked;
							const sign = prefixSymbol ? value.indexOf('−') : -1;
							if (sign > 0) {
								const prefix = value.slice(0, sign).replace(/\p{Bidi_Control}/gu, '').trim();
								if (prefix === prefixSymbol)
									value = value.replace('−', '-');
							}
							const number = normalizeNumber(
								exponent === 'E' ? value : value.replaceAll(exponent, 'E'),
								value.includes(decimal) || locale.decimalSeparator === activeGroup()
									? decimal
									: locale.decimalSeparator,
								minusSign,
								trailingMinus,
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
