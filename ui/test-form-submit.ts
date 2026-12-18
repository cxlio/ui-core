import { spec } from '@cxl/spec';
import { Button, Form, FormSubmit, InputText, create } from './index.js';

export default spec('form-submit', a => {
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

	for (const native of [false, true]) {
		const kind = native ? 'native' : 'custom';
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
