import { spec } from '@cxl/spec';
import { Button, Form, FormReset, InputText, create } from './index.js';

export default spec('form-reset', a => {
	a.test('registers a slotted display-contents wrapper', a => {
		const reset = a.element('c-form-reset');
		a.ok(reset instanceof FormReset);
		a.equal(getComputedStyle(reset).display, 'contents');
		a.ok(reset.shadowRoot?.querySelector('slot'));
	});

	for (const native of [true, false]) {
		const kind = native ? 'native' : 'custom';
		a.testElement(`canceled button click preserves edits in a ${kind} form`, a => {
			const form = native ? document.createElement('form') : new Form();
			const input = create(InputText, { value: 'initial' });
			const reset = new FormReset();
			const button = document.createElement('button');
			button.type = 'button';
			reset.append(button);
			form.append(input, reset);
			a.dom.append(form);
			input.value = 'edited';
			input.touched = true;

			let resets = 0;
			let submits = 0;
			if (form instanceof Form) {
				const restore = form.reset.bind(form);
				form.reset = () => {
					resets++;
					restore();
				};
			} else form.addEventListener('reset', () => resets++);
			form.addEventListener('submit', ev => {
				ev.preventDefault();
				submits++;
			});

			button.addEventListener('click', ev => ev.preventDefault(), { once: true });
			button.click();
			a.equal(resets, 0);
			a.equal(input.value, 'edited');
			a.equal(input.touched, true);
			button.click();
			a.equal(resets, 1);
			a.equal(input.value, 'initial');
			a.equal(input.touched, false);
			a.equal(submits, 0);
		});

		a.testElement(
			`restores values and touched state in ${kind} forms`,
			async a => {
				a.dom.style.cssText = `position:fixed;top:${native ? 0 : 200}px;right:0;z-index:1`;
				const form = native
					? document.createElement('form')
					: new Form();
				const input = create(InputText, {
					value: 'initial',
					name: 'text',
				});
				const empty = new InputText();
				const reset = new FormReset();
				const button = new Button();
				reset.append(button);
				form.append(input, empty, reset);
				a.dom.append(form);

				for (let i = 0; i < 2; i++) {
					input.value = 'changed';
					empty.value = 'changed';
					input.touched = empty.touched = true;
					await a.action({ type: 'click', element: button });
					a.equal(input.value, 'initial');
					a.equal(empty.value, '');
					a.equal(input.touched, false);
					a.equal(empty.touched, false);
				}
			},
		);
	}

	const targets = ['wrapper', 'button', 'span', 'input', 'implicit', 'explicit'] as const;
	for (const target of targets) {
		a.test(`honors reset cancellation via ${target} in a native form`, async a => {
			const form = document.createElement('form');
			const input = document.createElement('input');
			input.defaultValue = 'initial';
			const custom = create(InputText, { value: 'initial' });
			const reset = new FormReset();
			const button = document.createElement('button');
			const span = document.createElement('span');
			const control = document.createElement('input');
			button.type = control.type = 'reset';
			button.append(span);
			reset.append(button, control);
			let trigger: HTMLElement;
			if (target === 'implicit' || target === 'explicit') {
				const label = document.createElement('label');
				trigger = document.createElement('span');
				trigger.textContent = 'Reset';
				label.append(trigger);
				if (target === 'implicit') label.append(control);
				else label.htmlFor = control.id = 'reset-action';
				reset.append(label);
			} else trigger = { wrapper: reset, button, span, input: control }[target];
			form.append(input, custom, reset);
			a.dom.append(form);
			input.value = custom.value = 'changed';
			custom.touched = true;
			let resets = 0;
			let submits = 0;
			form.addEventListener('submit', ev => {
				submits++;
				ev.preventDefault();
			});
			form.addEventListener('reset', ev => {
				if (++resets === 1) ev.preventDefault();
			});
			trigger.click();
			await Promise.resolve();
			a.equal(resets, 1);
			a.equal(submits, 0);
			a.equal(input.value, 'changed');
			a.equal(custom.value, 'changed');
			a.equal(custom.touched, true);
			trigger.click();
			await Promise.resolve();
			a.equal(resets, 2);
			a.equal(submits, 0);
			a.equal(input.value, 'initial');
			a.equal(custom.value, 'initial');
			a.equal(custom.touched, false);
		});
	}

	a.testElement('resets without submitting via an untyped button', async a => {
		a.dom.style.cssText = 'position:fixed;top:0;left:0;z-index:1';
		const form = document.createElement('form');
		const input = document.createElement('input');
		input.defaultValue = 'initial';
		const custom = create(InputText, { value: 'initial' });
		const reset = new FormReset();
		const button = document.createElement('button');
		const span = document.createElement('span');
		span.textContent = 'Reset';
		reset.append(button);
		form.append(input, custom, reset);
		a.dom.append(form);

		let resets = 0;
		let submits = 0;
		form.addEventListener('submit', ev => {
			submits++;
			ev.preventDefault();
		});
		form.addEventListener('reset', ev => {
			if (++resets === 1) ev.preventDefault();
		});

		for (const action of ['direct', 'nested', 'Enter', 'Space']) {
			button.replaceChildren(action === 'direct' ? 'Reset' : span);
			input.value = custom.value = 'changed';
			custom.touched = true;
			resets = 0;
			for (const canceled of [true, false]) {
				if (action === 'direct' || action === 'nested')
					await a.action({
						type: 'click',
						element: action === 'direct' ? button : span,
					});
				else await a.action({ type: 'press', element: button, value: action });
				a.equal(resets, canceled ? 1 : 2);
				a.equal(submits, 0);
				a.equal(input.value, canceled ? 'changed' : 'initial');
				a.equal(custom.value, input.value);
				a.equal(custom.touched, canceled);
			}
		}
	});

	a.testElement('supports Enter and Space through a slotted button', async a => {
		a.dom.style.cssText = 'position:fixed;top:400px;right:0;z-index:1';
		const form = new Form();
		const input = create(InputText, { value: 'initial' });
		const reset = new FormReset();
		const button = new Button();
		button.textContent = 'Reset';
		reset.append(button);
		form.append(input, reset);
		a.dom.append(form);
		let submits = 0;
		form.addEventListener('submit', () => submits++);
		for (const key of ['Enter', 'Space']) {
			input.value = 'changed';
			input.touched = true;
			await a.action({ type: 'press', element: button, value: key });
			a.equal(input.value, 'initial');
			a.equal(input.touched, false);
		}
		a.equal(submits, 0);
	});

	a.test(
		'uses the nearest form and follows reparenting without duplicate handlers',
		a => {
			const outer = document.createElement('form');
			const inner = new Form();
			const input = create(InputText, { value: 'initial' });
			const reset = new FormReset();
			const container = document.createElement('div');
			container.append(reset);
			inner.append(input, container);
			outer.append(inner);
			a.dom.append(outer);
			let outerResets = 0;
			outer.addEventListener('reset', () => outerResets++);
			input.value = 'changed';
			reset.click();
			a.equal(input.value, 'initial');
			a.equal(outerResets, 0);
			input.value = 'changed';
			outer.append(container);
			reset.click();
			a.equal(outerResets, 1);
			a.equal(input.value, 'initial');
			container.remove();
			reset.click();
			a.equal(outerResets, 1);
			outer.append(container);
			reset.click();
			a.equal(outerResets, 2);
		},
	);

	a.test('allows activation outside a form', a => {
		const reset = a.element(FormReset);
		reset.click();
		const form = document.createElement('form');
		let events = 0;
		form.addEventListener('reset', () => events++);
		a.dom.append(form);
		form.append(reset);
		reset.click();
		a.equal(events, 1);
	});
});
