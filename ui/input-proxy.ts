import {
	component,
	get,
	property,
	setAttribute,
	type AttributeName,
} from './component.js';
import { on, onAttributeMutation } from './dom.js';
import { EMPTY, Observable, defer, merge } from './rx.js';
import { focusable } from './focusable.js';

import { Input } from './input.js';

import type { AriaProperties, AriaProperty } from './a11y.js';

function proxyAttr(
	$: InputProxy,
	el: HTMLElement,
	attr: AttributeName<InputProxy>,
) {
	return get($, attr).tap(v => setAttribute(el, attr, v));
}

export interface ValueProxyOptions<T extends InputProxy> {
	host: T;
	input: HTMLInputElement | HTMLTextAreaElement;
	update?: Observable<unknown>;
	formatFocusedUpdates?: boolean;
	toText?(value: T['value'], old: string, native?: boolean): string;
	toValue?(value: string): T['value'];
}

export const proxyStyle = `display:block;border:0;padding:0;font:inherit;color:inherit;outline:0;width:100%;min-height:20px;background-color:transparent;text-align:start;white-space:pre-wrap;max-height:100%;resize:inherit;`;

const nativeValues = new WeakMap<InputProxy, unknown>();

export function isNativeValue(host: InputProxy) {
	return nativeValues.has(host) && Object.is(nativeValues.get(host), host.value);
}

export function $valueProxy<T extends InputProxy>(options: ValueProxyOptions<T>) {
	const { host, input: el, toText, toValue, update } = options;
	el.className = 'cxl-native-input';
	el.setAttribute('style', proxyStyle);
	// Set value attribute so the form reset action works
	el.setAttribute('form', '__cxl_ignore__');

	let nativeEdit = false;
	let formattedText: string | undefined;

	function updateValue(ev: Event) {
		if (ev.type !== 'change' || el.value !== formattedText) {
			formattedText = undefined;
			const value = toValue ? toValue(el.value || '') : el.value;
			const nested = nativeValues.has(host);
			const previous = nativeValues.get(host);
			nativeValues.set(host, value);
			try {
				host.value = value;
			} finally {
				if (nested) nativeValues.set(host, previous);
				else nativeValues.delete(host);
			}
		}
		ev.stopPropagation();
		host.dispatchEvent(new Event(ev.type, { bubbles: true }));
	}
	function apply() {
		const val = host.value;
		const newVal = toText
			? toText(val, el.value, nativeEdit)
			: val === null || val === undefined
				? ''
				: String(val);
		formattedText = options.formatFocusedUpdates ? newVal : undefined;
		if (el.value !== newVal) host.setInputValue(newVal);
	}
	function updateLabel() {
		el.ariaLabel = host.ariaLabel;
		const by = host.getAttribute('aria-labelledby');
		if (by) el.setAttribute('aria-labelledby', by);
		else el.removeAttribute('aria-labelledby');
	}

	return merge(
		focusable(host, el),
		defer(() => {
			updateLabel();
			return el.form ? on(el.form, 'reset').tap(updateValue) : EMPTY;
		}),
		get(host, 'value').tap(() => {
			nativeEdit = isNativeValue(host);
			if (toText && el.matches(':focus') && (!options.formatFocusedUpdates || nativeEdit))
				return;
			apply();
		}),
		on(el, 'blur').tap(apply),
		on(el, 'input').tap(updateValue),
		on(el, 'change').tap(updateValue),
		proxyAttr(host, el, 'name'),
		proxyAttr(host, el, 'autocomplete'),
		proxyAttr(host, el, 'spellcheck'),
		proxyAttr(host, el, 'autofocus'),
		onAttributeMutation(host, ['aria-label', 'aria-labelledby']).tap(
			updateLabel,
		),
		update ? update.tap(apply) : EMPTY,
		on(el, 'blur').tap(() => host.dispatchEvent(new Event('blur'))),
		on(el, 'focus').tap(() => host.dispatchEvent(new Event('focus'))),
	);
}

/**
 * The ProxiedInputBase class extends the CustomInputBase class, offering a foundation for
 * custom input components that utilize Shadow DOM for encapsulation and leverage a proxied
 * HTML input element for core input functionality.
 */
export abstract class InputProxy extends Input {
	autocomplete?: string;

	/**
	 * A property reflecting the actual input element's value,
	 */
	inputValue = '';

	/**
	 * An abstract property requiring child classes to define an HTMLInputElement that
	 * serves as the internal input element within the Shadow DOM.
	 */
	protected abstract readonly inputEl: HTMLInputElement | HTMLTextAreaElement;

	static {
		component(InputProxy, {
			init: [property('inputValue')],
			augment: [
				$ => {
					$.inputValue = $.inputEl.value;
					return merge(
						get($, 'effectiveDisabled').tap(disabled => {
							$.inputEl.disabled = disabled;
						}),
						on($.inputEl, 'input').tap(() => {
							$.inputValue = $.inputEl.value;
						}),
					);
				},
			],
		});
	}

	constructor() {
		super();
		this.attachShadow({
			mode: 'open',
			delegatesFocus: true,
		});
	}

	get role() {
		return this.inputEl.role;
	}

	/**
	 * Returns a string representing a message that describes the validation constraints that the control does not satisfy (if any).
	 */
	get validationMessage(): string {
		return this.inputEl.validationMessage || '';
	}

	/**
	 * Provides a read-only `ValidityState` that reflects the validity of the internal input element.
	 */
	get validity(): ValidityState | null {
		return this.inputEl.validity;
	}

	set role(v: string | null) {
		this.inputEl.role = v;
	}

	/**
	 * Delegates the focus call to the `inputEl`, ensuring focus is set on the internal input element.
	 */
	focus() {
		this.inputEl.focus();
	}

	setAria<T extends AriaProperty>(prop: T, value: AriaProperties[T] | null) {
		if (!value) this.inputEl.removeAttribute(`aria-${prop}`);
		else this.inputEl.setAttribute(`aria-${prop}`, value);
	}

	setInputValue(value: string) {
		this.inputEl.value = value;
		this.inputValue = this.inputEl.value;
	}

	protected applyValidity(invalid: boolean, msg?: string) {
		super.applyValidity(invalid, msg, this.inputEl);
	}
}
