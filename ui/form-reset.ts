import { Component, Slot, component } from './component.js';
import { displayContents } from './theme.js';
import { nativeFormActionOwner } from './form-action.js';
import { Observable } from './rx.js';
import { onAction } from './dom.js';
import { findForm } from './form-submit.js';

declare module './component.js' {
	interface Components {
		'c-form-reset': FormReset;
	}
}

/**
 * @tagName c-form-reset
 * @title Form Reset Action
 * @icon restart_alt
 * @see Form
 * @demoonly
 * <c-form>
 *   <c-flex vflex gap="16">
 *     <c-field>
 *       <c-label>Name</c-label>
 *       <c-input-text name="name" value="Ada" rules="required"></c-input-text>
 *     </c-field>
 *     <c-toolbar>
 *       <c-form-submit><c-button>Submit</c-button></c-form-submit>
 *       <c-form-reset><c-button variant="outlined">Reset</c-button></c-form-reset>
 *     </c-toolbar>
 *   </c-flex>
 * </c-form>
 */
export class FormReset extends Component {}

function manageResetButtons(host: FormReset) {
	return new Observable<void>(subs => {
		const form = findForm(host);
		if (!(form instanceof HTMLFormElement)) return;

		const managed = new Set<HTMLButtonElement>();

		function release(button: HTMLButtonElement) {
			managed.delete(button);
			if (button.getAttribute('type') === 'button')
				button.removeAttribute('type');
		}

		function stop(records: MutationRecord[]) {
			observer.disconnect();
			for (const { attributeName, target } of records)
				if (attributeName === 'type' && target instanceof HTMLButtonElement)
					managed.delete(target);
		}

		const sync = (records: MutationRecord[]) => {
			stop(records);
			for (const button of managed)
				if (!host.contains(button) || button.form !== form) release(button);

			for (const button of host.querySelectorAll('button')) {
				if (button.form !== form || button.hasAttribute('type')) continue;
				button.type = 'button';
				managed.add(button);
			}
			observer.observe(host, {
				childList: true,
				subtree: true,
				attributeFilter: ['type', 'form'],
			});
			if (host.querySelector('button[form]'))
				observer.observe(form, { attributeFilter: ['id'] });
		};

		const observer = new MutationObserver(sync);
		sync([]);
		subs.signal.subscribe(() => {
			stop(observer.takeRecords());
			managed.forEach(release);
		});
	});
}

component(FormReset, {
	tagName: 'c-form-reset',
	augment: [
		displayContents,
		Slot,
		manageResetButtons,
		$ =>
			onAction($).tap(ev => {
				if (ev.defaultPrevented) return;
				const form = findForm($);
				const { target } = ev;
				if (nativeFormActionOwner(target, 'reset')) return;
				if (!(form instanceof HTMLFormElement)) return form?.reset();
				if (target instanceof Element) {
					const button = target.closest('button');
					if (
						button?.form === form &&
						!button.hasAttribute('type') &&
						$.contains(button)
					)
						ev.preventDefault();
				}
				HTMLFormElement.prototype.reset.call(form);
			}),
	],
});
