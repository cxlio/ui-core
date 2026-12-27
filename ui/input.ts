import { findForm, Form } from './form.js';
import { appliedLoads } from './form-load.js';
import {
	Component,
	component,
	attribute,
	styleAttribute,
	attributeChanged,
	internals,
	property,
	event,
	get,
} from './component.js';
import { EMPTY, Observable, observable, of, merge } from './rx.js';
import { registable } from './registable.js';
import { trigger } from './dom.js';
import {
	type RuleKey,
	type Validator,
	type ValidationResult,
	parseRules,
} from './validation.js';
import { content } from './locale.js';

import type { AriaProperties, AriaProperty } from './a11y.js';

export type InputWithValue = Input & { inputValue?: string };

export function updateEvent(
	$: Component & { value?: unknown; checked?: unknown },
) {
	return onValueUpdate($).tap(() =>
		$.dispatchEvent(new Event('update', { bubbles: true })),
	);
}

export function changeEvent(host: Component & { value: unknown }) {
	return attributeChanged(host, 'value').tap(() => {
		if (!host.shadowRoot?.delegatesFocus)
			trigger(host, 'change', { bubbles: true });
	});
}

function onValueUpdate(
	$: Component & { value?: unknown; checked?: unknown },
): Observable<void> {
	return merge(get($, 'value'), get($, 'checked')).map(() => undefined);
}

/**
 * The base `Input` class provides core functionality
 * for form-associated custom elements. Its purpose is to simplify the creation of input-like
 * components by standardizing handling of common features like attributes, validation,
 * form integration, and accessibility.
 *
 * Key features:
 * - Form association support (e.g., validation, resetting, form state updating).
 * - Accessible label setup, either via `aria-label` or `aria-labelledby`.
 * - Custom validity state management, allowing detailed error messaging.
 * - Attribute handling like `autofocus`, `disabled`, and validation `rules`.
 *
 * Child components are expected to define the `value` property and may override other behaviors as needed.
 *
 */
export abstract class Input extends Component {
	/**
	 * Enables form-associated behavior for custom element inputs.
	 * This allows integration with forms, ensuring proper support for
	 * features like validation, submission, and resetting.
	 */
	static readonly formAssociated = true;

	inputValue?: string;

	/**
	 * A boolean attribute specifying whether the input should receive focus automatically
	 * when the component is rendered (after a slight delay).
	 * @attribute
	 */
	autofocus = false;

	/**
	 * A boolean style attribute reflecting the current validity state of the input. Set to true when validation fails.
	 * @attribute
	 */
	invalid = false;

	/**
	 * A boolean style attribute indicating whether the input is disabled for user interaction.
	 * @attribute
	 */
	disabled = false;

	effectiveDisabled = false;

	/**
	 * A boolean style attribute to track whether the user has interacted with the input.
	 * @attribute
	 */
	touched = false;

	/**
	 * A string or an array of rules (either rule keys or validator functions) used for input validation.
	 * Refer to the [Input Validation Guide](?input-validation) for details on setting up and customizing validation rules.
	 * @attribute
	 */
	rules?: string | (RuleKey | Validator)[];

	/**
	 * An object representing the current validation result of the input.
	 */
	validationResult?: ValidationResult;

	/**
	 * Represents the name of the input, used primarily for form association.
	 * When set, this attribute allows the input's value to be included in the form's submission data.
	 * @attribute
	 */
	name?: string;

	/**
	 * A map storing validation results keyed by rule or validator.
	 * Each entry represents the validity state for a specific rule.
	 */
	readonly validMap: Record<string, ValidationResult> = {};

	/**
	 * Handles the update event when the input's value or checked state changes.
	 * Unlike the change event, this also fires for programmatic updates, not just user actions.
	 * @event
	 */
	onupdate?: (event: Event) => void;

	/**
	 * The default value of the input. Used to reset the input
	 * to its initial state during form resets or when explicitly reset.
	 */
	defaultValue: unknown;
	declare checked?: boolean;

	private intrinsicResults?: Map<string, ValidationResult>;
	private ruleResults?: Map<number | string, ValidationResult>;
	#pendingRules = 0;

	/**
	 * Getter and setter for the input's value. The specific data type and behavior depend on the child component.
	 */
	abstract value: unknown;

	static {
		component(Input, {
			init: [
				styleAttribute('autofocus'),
				styleAttribute('invalid'),
				styleAttribute('disabled'),
				property('effectiveDisabled'),
				styleAttribute('touched'),
				attribute('rules'),
				styleAttribute('name'),
				property('validationResult'),
				event('update'),
			],
			augment: [
				host => {
					host.defaultValue = host.value;
					host.effectiveDisabled = host.matches(':disabled');

					return merge(
						registable('form', host),
						attributeChanged(host, 'invalid').tap(() =>
							trigger(host, 'invalid'),
						),
						get(host, 'invalid').switchMap(v => {
							if (v) {
								host.setAria('invalid', 'true');
								if (!host.validationMessage)
									return content
										.get('validation.invalid')
										.tap(val =>
											host.setCustomValidity(val),
										);
							} else host.setAria('invalid', null);

							return EMPTY;
						}),
						observable(() => {
							if (host.autofocus)
								setTimeout(() => host.focus(), 250);
						}),
						get(host, 'rules').switchMap(rules => {
							if (!rules) return EMPTY;
							const parsed = parseRules(rules, host);
							return onValueUpdate(host)
								.switchMap(() => {
									const checks = parsed(host.value, host);
									host.#pendingRules = checks.length;
									if (host.validationPending && !host.invalid)
										host.applyValidity(false);
									return merge(
										...checks.map((rule, index) => {
											let pending = true;
											const check = rule.catchError(() =>
												of({ valid: false }),
											);
											return check.tap(result => {
												if (pending) {
													pending = false;
													host.#pendingRules--;
												}
												host.setRuleValidity(result, index);
											});
										}),
									);
								})
								.finalize(() => host.resetRules());
						}),
						get(host, 'value').tap(val => host.setFormValue(val)),
						get(host, 'validationResult')
							.switchMap(result => {
								if (!result || result.valid) return EMPTY;
								return result.message instanceof Observable
									? result.message
									: result.message === undefined
										? content.get('validation.invalid')
										: of(result.message);
							})
							.tap(message => {
								host.setCustomValidity(message);
							}),
					);
				},
				updateEvent,
			],
		});
	}

	get validationPending() {
		return this.#pendingRules > 0;
	}

	get labels() {
		return internals(this).labels;
	}

	/** Getter for the input's validity state. */
	get validity(): ValidityState | null {
		return internals(this).validity;
	}

	/** Getter for the input's validation message */
	get validationMessage(): string {
		return internals(this).validationMessage;
	}

	/**
	 * Checks and displays the validity state of the input. Use this method to provide
	 * user feedback and highlight any validation errors in the UI.
	 * Returns true if the input is valid, false otherwise.
	 */
	reportValidity() {
		return internals(this).reportValidity();
	}

	/**
	 * Validates the current state of the input and returns a boolean indicating its validity.
	 * This method integrates with the internal mechanism of the browser's form validation API.
	 * Returns true if the input satisfies all validation rules, or false otherwise.
	 */
	checkValidity() {
		return internals(this).checkValidity();
	}

	/**
	 * Sets a custom validation message for the input. This updates the invalid and
	 * validationMessage properties and triggers an 'invalid' event if the message changes.
	 */
	setCustomValidity(msg: string) {
		const invalid = !!msg;
		const messageChanged = msg !== this.validationMessage;
		this.applyValidity(invalid, msg);
		if (this.invalid !== invalid) this.invalid = invalid;
		else if (messageChanged) trigger(this, 'invalid');
	}

	/** Resets the input value to its initial value when the form is reset. */
	formResetCallback() {
		this.value = this.defaultValue;
		this.touched = false;
	}

	/**
	 * Updates ARIA attributes on the component.
	 */
	setAria<T extends AriaProperty>(prop: T, value: AriaProperties[T] | null) {
		if (!value) this.removeAttribute(`aria-${prop}`);
		else this.setAttribute(`aria-${prop}`, value);
	}

	protected resetValidity() {
		this.intrinsicResults = undefined;
		this.resetRules();
	}

	protected setRuleValidity(result: ValidationResult, index?: number) {
		const key = result.key || 'invalid';
		const rules = (this.ruleResults ??= new Map<number | string, ValidationResult>());
		const slot = index ?? key;
		const previous = rules.get(slot);
		rules.set(slot, result);
		if (previous && (previous.key || 'invalid') !== key)
			this.updateKey(previous.key || 'invalid');
		return this.updateValidity(key);
	}

	protected refreshRuleValidity(key: string, valid: boolean) {
		if (!this.ruleResults) return;
		for (const [slot, result] of this.ruleResults) {
			if (result.key === key && result.valid !== valid)
				this.ruleResults.set(slot, { ...result, valid });
		}
		this.updateValidity(key);
	}

	protected resetInvalid() {
		this.validationResult = undefined;
		this.applyValidity(false);
		this.invalid = false;
	}

	/**
	 * Sets the overall validation result for the input based on the provided object.
	 * This method updates the validMap and validationResult properties.
	 */
	protected setValidity(result: ValidationResult) {
		const key = result.key || 'invalid';
		(this.intrinsicResults ??= new Map()).set(key, result);
		return this.updateValidity(key);
	}

	protected applyValidity(invalid: boolean, msg?: string, anchor?: HTMLElement) {
		const message = invalid
			? msg || 'Invalid Field'
			: this.validationPending ? 'Validation in progress' : '';
		internals(this).setValidity({ customError: !!message }, message, anchor);
		if (anchor instanceof HTMLInputElement || anchor instanceof HTMLTextAreaElement)
			anchor.setCustomValidity(message);
	}

	protected formAssociatedCallback(form: HTMLFormElement | null) {
		if (form && appliedLoads.has(this) && !(findForm(this) instanceof Form))
			appliedLoads.delete(this);
	}

	protected formDisabledCallback(disabled: boolean) {
		this.effectiveDisabled = disabled;
	}

	protected setFormValue(val: Input['value']) {
		internals(this).setFormValue(
			val === null || val === undefined ? null : String(val),
		);
	}

	private resetRules() {
		this.#pendingRules = 0;
		this.ruleResults = undefined;
		for (const key in this.validMap) delete this.validMap[key];
		this.intrinsicResults?.forEach((result, key) => {
			this.validMap[key] = result;
		});
		this.updateValidity();
	}

	private updateKey(key: string) {
		let result = this.intrinsicResults?.get(key);
		if (this.ruleResults && (!result || result.valid)) {
			for (const rule of this.ruleResults.values()) {
				if ((rule.key || 'invalid') !== key) continue;
				result = rule;
				if (!result.valid) break;
			}
		}
		if (result) this.validMap[key] = result;
		else delete this.validMap[key];
	}

	private updateValidity(changedKey?: string) {
		if (changedKey) this.updateKey(changedKey);
		for (const key in this.validMap) {
			const result = this.validMap[key];
			if (result && !result.valid) {
				return (this.validationResult = result);
			}
		}
		this.resetInvalid();
	}
}
