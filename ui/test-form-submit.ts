import { spec } from '@cxl/spec';
import { isNativeFormAction } from './form-action.js';
import { Button, ButtonText, Form, FormSubmit, InputText, create } from './index.js';

export default spec('form-submit', a => {
	for (const attr of ['id', 'name'] as const) {
		for (const key of ['elements', 'requestSubmit']) {
			a.testElement(`native submit with ${attr}=${key} allows retry`, a => {
				const form = document.createElement('form');
				const field = create(InputText, { rules: 'required' });
				const input = document.createElement('input');
				input.name = 'text';
				input[attr] = key;
				const submit = new FormSubmit();
				const button = document.createElement('button');
				button.type = 'button';
				submit.append(button);
				form.append(input, field, submit);
				a.dom.append(form);

				const deliveries: FormData[] = [];
				form.addEventListener('submit', ev => {
					ev.preventDefault();
					deliveries.push(new FormData(form));
				});
				button.click();
				a.equal(deliveries.length, 0);
				a.equal(field.touched, true);
				a.equal(document.activeElement, field.inputEl);
				field.value = 'ok';
				input.value = 'edited';
				button.click();
				a.equal(deliveries.length, 1);
				a.equal(input[attr], key);
				a.equal(deliveries[0]?.get(attr === 'name' ? key : 'text'), 'edited');
			});
		}
	}

	a.testElement('native action matching checks both owner and type', a => {
		const form = document.createElement('form');
		const owner = document.createElement('form');
		const button = document.createElement('button');
		form.append(button);
		a.dom.append(form, owner);
		a.equal(isNativeFormAction(button, form, 'submit'), true);
		owner.id = 'action-owner';
		button.setAttribute('form', owner.id);
		a.equal(isNativeFormAction(button, form, 'submit'), false);
		a.equal(isNativeFormAction(button, owner, 'submit'), true);
		a.equal(isNativeFormAction(button, owner, 'reset'), false);
		button.type = 'reset';
		a.equal(isNativeFormAction(button, owner, 'reset'), true);
	});

	for (const invalid of [false, true]) {
		const state = invalid ? 'invalid' : 'valid';
		a.testElement(`activation in ${state} c-form`, async a => {
			const form = new Form();
			const disabled = create(InputText, { disabled: true, rules: 'required' });
			const props = { rules: 'required', value: invalid ? '' : 'ok' };
			const first = create(InputText, props);
			const second = create(InputText, props);
			const input = new InputText();
			const plain = document.createElement('button');
			const button = document.createElement('button');
			plain.type = button.type = 'button';
			const submit = new FormSubmit();
			submit.append(button);
			form.append(disabled, first, second, input, plain, submit);
			a.dom.append(form);

			let attempts = 0;
			let deliveries = 0;
			let clicks = 0;
			a.dom.addEventListener('submit', () => attempts++, true);
			form.addEventListener('submit', () => deliveries++);
			plain.onclick = button.onclick = () => clicks++;

			await a.action({ type: 'press', element: plain, value: 'Enter' });
			a.equal(clicks, 1);
			a.equal(attempts, 0);
			a.ok(plain.matches(':focus'));
			for (const field of form.elements) a.equal(field.touched, false);

			function checkSubmit(action: string, expectedClicks: number) {
				a.equal(clicks, expectedClicks, action);
				a.equal(attempts, 1, action);
				a.equal(deliveries, invalid ? 0 : 1, action);
				a.equal(disabled.touched, false, action);
				for (const field of [first, second, input])
					a.equal(field.touched, true, action);
				if (invalid) a.equal(document.activeElement, first.inputEl, action);
				form.setTouched(false);
				attempts = deliveries = clicks = 0;
			}

			clicks = 0;
			for (const value of ['Enter', 'Space']) {
				await a.action({ type: 'press', element: button, value });
				checkSubmit(value, 1);
			}
			await a.action({ type: 'press', element: input.inputEl, value: 'Enter' });
			checkSubmit('input Enter', 0);
			button.click();
			checkSubmit('click', 1);
			form.submit();
			checkSubmit('submit', 0);
			form.requestSubmit();
			checkSubmit('requestSubmit', 0);
		});
	}

	for (const type of ['default', 'submit', 'button'] as const) {
		a.testElement(`native form with ${type} button`, async a => {
			a.dom.style.cssText = 'position:relative;z-index:1';
			const form = document.createElement('form');
			const submit = new FormSubmit();
			const button = document.createElement('button');
			if (type !== 'default') button.type = type;
			const label = document.createElement('span');
			label.textContent = 'Submit';
			button.append(label);
			submit.append(button);
			form.append(submit);
			a.dom.append(form);

			const deliveries: (HTMLElement | null)[] = [];
			form.addEventListener('submit', ev => {
				ev.preventDefault();
				deliveries.push(ev.submitter);
			});
			for (const value of ['Enter', 'Space', 'click']) {
				if (value === 'click') {
					let clicked = false;
					label.onclick = ev => {
						clicked = ev.isTrusted;
					};
					await a.action({ type: 'click', element: label });
					a.ok(clicked, 'Browser clicked the inner span');
				} else await a.action({ type: 'press', element: button, value });
				a.equal(deliveries.length, 1, value);
				a.equal(deliveries.pop(), type === 'button' ? null : button, value);
			}
		});
	}

	for (const association of ['implicit', 'explicit']) {
		a.testElement(`native submit via ${association} label`, a => {
			const form = document.createElement('form');
			const submit = new FormSubmit();
			const input = document.createElement('input');
			input.type = 'submit';
			const label = document.createElement('label');
			const text = document.createElement('span');
			text.textContent = 'Submit';
			label.append(text);
			submit.append(label);
			if (association === 'implicit') label.append(input);
			else {
				label.htmlFor = input.id = 'submit-action';
				submit.append(input);
			}
			form.append(submit);
			a.dom.append(form);

			const deliveries: (HTMLElement | null)[] = [];
			form.addEventListener('submit', ev => {
				ev.preventDefault();
				deliveries.push(ev.submitter);
			});
			for (const target of [label, text]) {
				target.click();
				a.equal(deliveries.length, 1);
				a.equal(deliveries.pop(), input);
			}
		});
	}

	a.testElement('native validation and canceled activation allow retry', a => {
		const form = document.createElement('form');
		const field = new InputText();
		const required = document.createElement('input');
		required.required = true;
		const submit = new FormSubmit();
		const button = document.createElement('input');
		button.type = 'submit';
		submit.append(button);
		form.append(field, required, submit);
		a.dom.append(form);
		let deliveries = 0;
		form.addEventListener('submit', ev => {
			ev.preventDefault();
			a.equal(ev.submitter, button);
			deliveries++;
		});
		button.click();
		a.equal(field.touched, true);
		a.equal(deliveries, 0);
		required.value = 'ok';
		button.addEventListener('click', ev => ev.preventDefault(), { once: true });
		button.click();
		a.equal(deliveries, 0);
		button.click();
		a.equal(deliveries, 1);
	});

	for (const native of [false, true]) {
		const kind = native ? 'native' : 'custom';
		a.testElement(`explicit submit owner inside a ${kind} form`, a => {
			const form = native ? document.createElement('form') : new Form();
			const owner = document.createElement('form');
			owner.id = `submit-owner-${kind}`;
			const field = new InputText();
			const wrapper = new FormSubmit();
			const button = document.createElement('button');
			const span = document.createElement('span');
			const label = document.createElement('label');
			const input = document.createElement('input');
			button.type = input.type = 'submit';
			for (const control of [button, input]) control.setAttribute('form', owner.id);
			button.append(span);
			label.append(input);
			wrapper.append(button, label);
			form.append(field, wrapper);
			a.dom.append(form, owner);
			field.value = 'edited';
			let attempts = 0;
			let focuses = 0;
			field.addEventListener('focus', () => focuses++);
			form.addEventListener('submit', ev => {
				ev.preventDefault();
				attempts++;
			}, true);
			const deliveries: (HTMLElement | null)[] = [];
			owner.addEventListener('submit', ev => {
				ev.preventDefault();
				deliveries.push(ev.submitter);
			});

			for (const target of [button, span, label, input]) {
				if (target === span) field.setCustomValidity('Invalid');
				if (target === input) input.type = 'image';
				target.click();
				a.equal(attempts, 0);
				a.equal(field.value, 'edited');
				a.equal(field.touched, false);
				a.equal(focuses, 0);
				a.equal(deliveries.length, 1);
				const expected = target === label || target === input ? input : button;
				a.equal(deliveries.pop(), expected);
			}
		});

		a.testElement(`canceled button click skips validation in a ${kind} form`, a => {
			const form = native ? document.createElement('form') : new Form();
			const input = create(InputText, { value: 'initial', rules: 'required' });
			const submit = new FormSubmit();
			const button = document.createElement('button');
			button.type = 'button';
			submit.append(button);
			form.append(input, submit);
			a.dom.append(form);
			let attempts = 0;
			let deliveries = 0;
			a.dom.addEventListener('submit', () => attempts++, true);
			form.addEventListener('submit', ev => {
				ev.preventDefault();
				deliveries++;
			});

			button.focus();
			for (const value of ['', 'edited']) {
				input.value = value;
				button.addEventListener('click', ev => ev.preventDefault(), { once: true });
				button.click();
				a.equal(attempts, 0);
				a.equal(input.value, value);
				a.equal(input.touched, false);
				a.equal(document.activeElement, button);
			}
			button.click();
			a.equal(attempts, 1);
			a.equal(deliveries, 1);
			a.equal(input.touched, true);
		});

		for (const [tag, Control] of [
			['c-button', Button],
			['c-button-text', ButtonText],
		] as const) {
			a.testElement(`held Space on slotted ${tag} in ${kind} form`, async a => {
				const form = native ? document.createElement('form') : new Form();
				const submit = new FormSubmit();
				const button = new Control();
				button.textContent = 'Submit';
				submit.append(button);
				form.append(submit);
				a.dom.append(form);
				let clicks = 0;
				let deliveries = 0;
				button.addEventListener('click', () => clicks++);
				form.addEventListener('submit', ev => {
					ev.preventDefault();
					deliveries++;
				});

				button.focus();
				a.equal(document.activeElement, button);
				const space = { key: ' ', bubbles: true, cancelable: true };
				for (const press of [1, 2]) {
					for (const repeat of press === 1 ? [false, true, true] : [false]) {
						const down = new KeyboardEvent('keydown', { ...space, repeat });
						button.dispatchEvent(down);
						a.equal(down.defaultPrevented, true);
					}
					button.dispatchEvent(new KeyboardEvent('keyup', space));
					a.equal(clicks, press);
					a.equal(deliveries, press);
				}

				await a.action({ type: 'press', element: button, value: 'Enter' });
				a.equal(clicks, 3);
				a.equal(deliveries, 3);
				await a.action({ type: 'click', element: button });
				a.equal(clicks, 4);
				a.equal(deliveries, 4);

				button.disabled = true;
				button.dispatchEvent(new KeyboardEvent('keydown', space));
				button.dispatchEvent(new KeyboardEvent('keyup', space));
				a.equal(clicks, 4);
				a.equal(deliveries, 4);
			});
		}

		a.testElement(`slotted c-button in ${kind} form`, async a => {
			const form = native ? document.createElement('form') : new Form();
			const submit = new FormSubmit();
			const button = new Button();
			button.textContent = 'Submit';
			submit.append(button);
			form.append(submit);
			a.dom.append(form);
			let deliveries = 0;
			form.addEventListener('submit', ev => {
				ev.preventDefault();
				deliveries++;
			});
			for (const value of ['Enter', 'Space']) {
				await a.action({ type: 'press', element: button, value });
				a.equal(deliveries, 1);
				deliveries = 0;
			}
			button.click();
			a.equal(deliveries, 1);
		});
	}
});
