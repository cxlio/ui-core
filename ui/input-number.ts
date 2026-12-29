import { NumericInput } from './numeric-input.js';
import { Slot, component, create, attribute } from './component.js';
import { $valueProxy } from './input-proxy.js';
import { inputTextStyles } from './input-text.js';

declare module './component.js' {
	interface Components {
		'c-input-number': InputNumber;
	}
}

/**
 * The InputNumberBase class provides functionalities for numeric input components.
 * It offers features like value formatting, validation logic tailored to numeric inputs,
 * and seamless integration with the `InputProxy`.
 *
 */
export abstract class InputNumberBase extends NumericInput {
	/**
	 * A number representing the current value of the input field.
	 * @attribute
	 */
	value: number | undefined = undefined;

	/** Formatting function for displaying values as strings. */
	formatter = defaultFormatter;
	rejectRoundedFractions = false;

	readonly inputEl: HTMLInputElement = create('input', {
		className: 'input',
	});

	static {
		component(InputNumberBase, {
			init: [attribute('value', { parse: text => parseNumber(text) })],
			augment: [
				Slot,
				$ => $.append($.inputEl),
				$ =>
					$valueProxy({
						host: $,
						input: $.inputEl,
						formatFocusedUpdates: true,
						toText: (val, old, native) => {
							if (Number.isNaN(val)) return native ? old : '';
							return $.formatter(val);
						},
						toValue: text => parseNumber(text, $.rejectRoundedFractions),
					}),
			],
		});
	}

	protected setFormValue(value: number | undefined) {
		super.setFormValue(value, exactIntegerText(value));
	}
}

/**
 * The InputNumber component provides a basic input field for entering and editing numeric values.
 *
 * Enables users to enter and edit numeric values with support for real-time
 * validation and custom formatting. Invalid or incomplete numeric input will not
 * be committed to the component value.
 *
 * When cleared, the field value becomes
 * undefined.
 *
 * Custom display formatting can be provided by overriding the formatter property.
 *
 * To allow only valid numeric entries, the underlying input automatically
 * disables entry of arbitrary text, and notifies validity state accordingly.
 *
 *
 * @title Number Input Field
 * @icon looks_one
 * @tagName c-input-number
 * @see Field
 * @example
 * <c-field>
 * 	 <c-label>Number Input</c-label>
 * 	 <c-input-number value="10"></c-input-number>
 * </c-field>
 */
export class InputNumber extends InputNumberBase {}

component(InputNumber, {
	tagName: 'c-input-number',
	augment: [...inputTextStyles],
});

function parseNumber(str: string | null, rejectRoundedFractions = false) {
	if (!str?.trim()) return undefined;
	const value = Number(str);
	if (!Number.isFinite(value)) return NaN;
	if (value === 0 && /^[^eE]*[1-9]/.test(str)) return NaN;
	if (
		Number.isInteger(value) &&
		(rejectRoundedFractions || !Number.isSafeInteger(value)) &&
		lostPrecision(str, value, rejectRoundedFractions)
	)
		return NaN;
	return value;
}

function lostPrecision(text: string, value: number, rejectRoundedFractions = false) {
	const match = /^[+-]?(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(text.trim());
	if (!match) return /^0[xob]/i.test(text.trim()) && BigInt(text) !== BigInt(value);
	const [, whole, fraction = '', exponent = '0'] = match;
	const digits = (whole + fraction).replace(/^0+/, '');
	const point = digits.length - fraction.length + Number(exponent);
	if (!digits) return false;
	if (point <= 0 || /[1-9]/.test(digits.slice(point)))
		return rejectRoundedFractions;
	if (Number.isSafeInteger(value)) return false;
	const exact = BigInt(Math.abs(value)).toString();
	return point !== exact.length || digits.slice(0, point).padEnd(point, '0') !== exact;
}

function exactIntegerText(value: number | undefined) {
	if (
		value !== undefined &&
		Number.isFinite(value) &&
		Math.abs(value) > Number.MAX_SAFE_INTEGER &&
		(Math.abs(value) < 1e21 || lostPrecision(String(value), value))
	)
		return BigInt(value).toString();
}

/**
 * Default formatter used for displaying numeric values.
 * Converts undefined or NaN to an empty string, and valid numbers to their string equivalents.
 */
function defaultFormatter(n: number | undefined) {
	return n === undefined || isNaN(n) ? '' : exactIntegerText(n) ?? n.toString();
}
