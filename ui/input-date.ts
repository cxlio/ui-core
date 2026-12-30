import { Slot, component, create, attribute, get } from './component.js';
import { on } from './dom.js';
import { $valueProxy } from './input-proxy.js';
import { InputTextBase, inputTextStyles } from './input-text.js';
import { calendarDate } from './locale-date.js';
import { content } from './locale.js';
import type { DateFormat } from './datetime.js';
import { combineLatest, merge } from './rx.js';

declare module './component.js' {
	interface Components {
		'c-input-date': InputDate;
	}
}

function parseDateAttribute(value: string | null) {
	if (!value) return undefined;
	const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
	return parts
		? calendarDate(Number(parts[1]), Number(parts[2]), Number(parts[3]))
		: new Date(NaN);
}

/**
 * Base class for localized calendar-date inputs using the text input proxy.
 * Maps entered dates to local midnight and retains invalid text for correction.
 */
export abstract class InputDateBase extends InputTextBase {
	/**
	 * The selected date. Undefined clears the field; an invalid Date marks it invalid.
	 * The value attribute accepts a complete ISO calendar date (YYYY-MM-DD).
	 * @attribute
	 */
	value: Date | undefined = undefined;

	/**
	 * Locale used for both display and parsing, such as en-GB or fr-FR.
	 * When omitted, follows the active content locale.
	 * @attribute
	 */
	locale?: string;

	/**
	 * Date-only Intl options or a short, medium, long, or full date preset.
	 * Defaults to numeric year, month, and day. Editable formats must contain all
	 * three fields in the Gregorian calendar, with an unambiguous month and no time.
	 * Entered dates use the local time zone and years 1–9999. Formats with
	 * two-digit years use 2000–2099. Relative formats are unsupported.
	 * @attribute
	 */
	format?: Exclude<DateFormat, 'relative'>;

	/** Native text control used for date entry, focus, and selection. */
	readonly inputEl: HTMLInputElement = create('input', {
		className: 'input',
	});

	static {
		component(InputDateBase, {
			init: [
				attribute('value', { parse: parseDateAttribute }),
				attribute('format'),
				attribute('locale'),
			],
			augment: [
				Slot,
				$ => $.append($.inputEl),
				$ => {
					const valid = () => !$.value || !isNaN($.value.getTime());
					const invalid = get($, 'value')
						.map(valid)
						.tap(valid => $.setValidity({ key: 'date', valid }))
						.filter(valid => !valid);
					return $valueProxy({
						host: $,
						input: $.inputEl,
						get formatFocusedUpdates() {
							return valid();
						},
						toText: (date, old) =>
							!date
								? ''
								: isNaN(date.getTime())
									? old
									: $.formatValue(date),
						toValue: text =>
							text.trim()
								? content.dateLocale($.locale).parseDate(
										text,
										$.format,
										$.dateContext(),
									)
								: undefined,
						update: merge(
							invalid,
							on($.inputEl, 'focus'),
							combineLatest(
								content.locale,
								get($, 'locale'),
								get($, 'format'),
							),
						),
					});
				},
			],
		});
	}

	/** Restores the initial date and displayed text, including while focused. */
	formResetCallback() {
		super.formResetCallback();
		if (!this.value) this.setInputValue('');
		else if (!isNaN(this.value.getTime()))
			this.setInputValue(this.formatValue(this.value));
	}

	private dateContext() {
		return {
			locale: this.locale ?? content.locale.value.localeName,
			focused: this.inputEl.matches(':focus'),
		};
	}

	private formatValue(date: Date) {
		return content.dateLocale(this.locale).formatDate(
			date,
			this.format,
			this.dateContext(),
		);
	}
}

/**
 * A text field for entering a single localized calendar date.
 * Invalid or incomplete dates remain visible and prevent form submission.
 * Clearing the field sets value to undefined. Native forms serialize Date values
 * through the input base; c-form retains the Date object.
 *
 * @title Date Input Field
 * @icon event
 * @tagName c-input-date
 * @see Field
 * @example
 * <c-field>
 *   <c-label>Date</c-label>
 *   <c-input-date locale="en-GB" value="1984-08-06"></c-input-date>
 * </c-field>
 */
export class InputDate extends InputDateBase {}

component(InputDate, {
	tagName: 'c-input-date',
	augment: [...inputTextStyles],
});
