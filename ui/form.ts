import { appliedLoads, booleanCheckboxes } from './form-load.js';
import { component, Component, Slot } from './component.js';
import { nodeSort, on, onKeypress, trigger } from './dom.js';

import { role } from './a11y.js';
import { registableHost } from './registable.js';
import { displayContents } from './theme.js';

import type { Input } from './input.js';

declare module './registable.js' {
	interface RegistableMap {
		form: Input;
	}
}

declare module './component.js' {
	interface Components {
		'c-form': Form;
	}
}

export type FormValue = { [k: string]: unknown };

export function findForm(host: HTMLElement) {
	let parent = host.parentElement;
	while (parent) {
		if (parent instanceof HTMLFormElement || parent instanceof Form)
			return parent;
		parent = parent.parentElement;
	}
}

function isImplicitSubmit(event: KeyboardEvent, form: Form) {
	if (event.defaultPrevented || event.isComposing) return false;
	const path = event.composedPath();
	const input = path[0];
	return (
		input instanceof HTMLInputElement &&
		!input.form &&
		['text', 'search', 'url', 'tel', 'email', 'password', 'number'].includes(input.type) &&
		path.find(el => el instanceof Form || el instanceof HTMLFormElement) === form
	);
}

/**
 * The Form component serves as a container for managing user input and form submission within
 * your application. It provides a structured way to group input elements, handle form validation,
 * and submit data to your backend.
 *
 * Typical Uses:
 * - Building login forms, registration forms, and other data collection forms.
 * - Grouping related input fields for better organization and user experience.
 * - Handling form submission logic, including validation and data processing.
 *
 * The Form component acts as a central hub for its child input elements.
 * If an invalid input exists,
 * it sets the focus to the first invalid element and prevents further form submission propagation.
 *
 * Enter in a single-line text or number input submits the form unless the
 * keydown was canceled or is part of composition. Multiline editors retain
 * Enter for inserting newlines without triggering validation. Enter on a button
 * activates the button without an additional implicit submission.
 *
 * Emits a `submit` event when form submission is triggered.
 *
 * @tagName c-form
 * @title Form container component providing input aggregation, validation, and submission event handling.
 * @icon dynamic_form
 * @example
 * <c-form>
 *   <c-flex vflex gap="16">
 *   <c-field>
 *     <c-label>E-mail Address</c-label>
 *     <c-input-text rules="required email"></c-input-text>
 *   </c-field>
 *   <c-field>
 *     <c-label>Password</c-label>
 *     <c-input-password rules="required"></c-input-password>
 *   </c-field>
 *   <c-toolbar>
 *     <c-form-submit>
 *       <c-button>Submit</c-button>
 *     </c-form-submit>
 *   </c-toolbar>
 *   </c-flex>
 * </c-form>
 */
export class Form extends Component {
	/**
	 * Contains all currently registered supported input elements. Elements are registered and deregistered automatically as they are attached/removed in the DOM.
	 */
	readonly elements = new Set<Input>();

	protected initialValue?: FormValue;
	#load = Symbol();
	#switchNames = new Set<string>();
	#arrayMatches = new Map<string, 'exact' | 'member'>();

	static {
		component(Form, {
			tagName: 'c-form',
			augment: [
				role('form'),
				displayContents,
				host =>
					on(host, 'submit', { capture: true }).tap(ev => {
						if (ev.target !== host) return;
						ev.preventDefault();
						let focus: Input | undefined;
						let pending = false;
						for (const el of host.elements) {
							if (el.disabled || el.matches(':disabled')) continue;
							if (el.validationPending) pending = true;
							if (
								el.invalid &&
								(!focus ||
									focus.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING)
							)
								focus = el;
							el.touched = true;
						}

						if (focus || pending) {
							focus?.focus();
							ev.stopPropagation();
							ev.stopImmediatePropagation();
						}
					}),
				host =>
					registableHost('form', host, host.elements, input =>
						findForm(input) === host,
					).tap(ev => {
						if (ev.type !== 'connect') return;
						const target = ev.target;
						const name = target.name;
						if (name && host.#switchNames.has(name)) {
							const load = host.#load;
							host.#reconcileSwitches(target, name);
							if (host.#load !== load || target.name !== name || findForm(target) !== host)
								return;
						}
						const value = host.initialValue;
						const applied = appliedLoads.get(target);
						if (applied?.load === host.#load && applied.name === name) {
							if (host.#arrayMatches.get(name) === 'exact') host.#clearMembership(target, name);
							return;
						}
						if (value && name && name in value)
							host.#populate(target, value[name]);
						else if (applied && applied.load !== host.#load)
							appliedLoads.delete(target);
					}),
				host =>
					onKeypress(host, 'enter').tap(ev => {
						if (isImplicitSubmit(ev, host)) host.submit();
					}),
				Slot,
			],
		});
	}

	/**
	 * Calling this method marks every registered input element as "touched" and checks their validity state synchronously.
	 * Returns true if all inputs are valid. (Inputs must provide an `invalid` property.)
	 */
	checkValidity() {
		let isValid = true;
		for (const el of this.elements) {
			if (el.disabled || el.matches(':disabled')) continue;
			if (el.invalid || el.validationPending) isValid = false;
			el.touched = true;
		}
		return isValid;
	}

	/**
	 * Calls the reset method for each registered input, if available, to restore their initial values and touched state.
	 * The exact reset logic is defined by the individual input components.
	 */
	reset() {
		for (const el of this.elements) el.formResetCallback();
	}

	/**
	 * Triggers the `submit` event programmatically, following full validation and event cancellation if invalid fields exist.
	 */
	submit() {
		trigger(this, 'submit');
	}

	/**
	 * Alias for `submit()`. Invokes form submission logic programmatically, matching other frameworks' patterns.
	 */
	requestSubmit() {
		this.submit();
	}

	/**
	 * Looks up and returns a registered input element matching a specific `name` property.
	 * Returns undefined if no input by this name exists or is currently registered.
	 */
	getElementByName(name: string) {
		for (const el of this.elements) if (el.name === name) return el;
	}

	/**
	 * Iterates all registered input elements and sets their `touched` property to the provided boolean value.
	 * Useful for batch UI error visibility control.
	 */
	setTouched(val: boolean) {
		for (const el of this.elements) el.touched = val;
	}

	/**
	 * Stores an initial data object and assigns its values to inputs with matching `name` properties.
	 * Unmatched data keys are ignored.
	 */
	setFormData(data: FormValue) {
		this.initialValue = data;
		const load = Symbol();
		this.#load = load;
		this.#arrayMatches.clear();
		this.#switchNames.clear();
		for (const key in data) {
			let first = true;
			let value: unknown;
			for (const el of this.elements) {
				if (el.name !== key) continue;
				if (first) {
					value = data[key];
					if (Array.isArray(value)) {
						for (const option of this.elements) {
							if (option.name === key && option.localName === 'c-checkbox' && option.value === value) {
								this.#arrayMatches.set(key, 'exact');
								break;
							}
						}
					}
				}
				this.#populate(el, value, first);
				if (this.#load !== load) return;
				first = false;
			}
		}
	}

	/**
	 * Produces a new plain object aggregating each registered input's current `value`, keyed by their `name` property.
	 * Unnamed inputs are omitted from the result.
	 */
	getFormData(): FormValue {
		const result: Record<string, unknown> = {};
		const selections = new Map<string, Input[]>();
		for (const el of this.elements) {
			const name = el.name;
			if (!name || el.disabled || el.matches(':disabled')) continue;
			if (booleanCheckboxes.has(el)) {
				result[name] = el.checked;
				continue;
			}
			if (el.checked === false) {
				if (!Object.hasOwn(result, name)) result[name] = undefined;
				continue;
			}
			if (el.localName === 'c-checkbox') {
				const group = selections.get(name);
				if (group) group.push(el);
				else selections.set(name, [el]);
			} else selections.delete(name);
			result[name] = el.value;
		}
		for (const [name, group] of selections) {
			if (group.length < 2) continue;
			group.sort(nodeSort);
			result[name] = group.map(el => el.value);
		}
		return result;
	}

	#clearMembership(input: Input, name: string) {
		const applied = appliedLoads.get(input);
		if (applied?.load === this.#load && applied.name === name && applied.member) {
			applied.member = false;
			input.checked = false;
		}
	}

	#reconcileSwitches(target: Input, name: string) {
		if (this.#hasUniqueName(target)) return;
		for (const input of this.elements) {
			if (input.name !== name) continue;
			const applied = appliedLoads.get(input);
			if (applied?.load !== this.#load || applied.name !== name || !applied.provisional)
				continue;
			const state = applied.provisional;
			delete applied.provisional;
			if (!state.valueEdited) input.value = state.data;
			if (this.#load !== applied.load || findForm(input) !== this || input.name !== name)
				return;
			if (state.checked !== undefined && input.checked === state.matched)
				input.checked = state.checked;
			if (this.#load !== applied.load) return;
		}
	}

	#hasUniqueName(input: Input) {
		for (const other of this.elements)
			if (other !== input && other.name === input.name) return false;
		return true;
	}

	#populateSwitch(input: Input, name: string, data: Input['value']) {
		if (!name) return;
		const load = this.#load;
		this.#switchNames.add(name);
		const matched = data !== undefined && input.value === data;
		const provisional = { checked: input.checked, matched, data };
		appliedLoads.set(input, { load, name, member: false, provisional });
		input.checked = matched;
	}

	#populate(input: Input, value: Input['value'], first = true) {
		const name = input.name;
		if (name === undefined) return;
		const load = this.#load;
		let member = false;
		if (input.localName === 'c-switch' && this.#hasUniqueName(input))
			return this.#populateSwitch(input, name, value);
		if (input.localName === 'c-radio' || input.localName === 'c-checkbox') {
			const exact = value !== undefined && input.value === value;
			if (name && input.localName === 'c-checkbox' && Array.isArray(value)) {
				const match = this.#arrayMatches.get(name);
				if (exact) {
					this.#arrayMatches.set(name, 'exact');
					if (match === 'member')
						for (const sibling of this.elements)
							if (sibling.name === name) this.#clearMembership(sibling, name);
				} else if (match !== 'exact' && value.includes(input.value)) {
					member = true;
					this.#arrayMatches.set(name, 'member');
				}
			}
			if (name) input.checked = exact || member;
		} else if (first) input.value = value;
		else return;
		if (this.#load === load)
			appliedLoads.set(input, { load, name, member });
	}
}
