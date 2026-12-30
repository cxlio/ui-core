import { getSchemaInput } from './schema-input.js';
import { spec } from '@cxl/spec';
import { Button, ButtonSegmented, Checkbox, Form, FormSubmit, InputCurrency, InputNumber, InputText, Option, Radio, Select, Subject, Switch, TextArea, create } from './index.js';

export default spec('form-enter', a => {
	const frame = () => new Promise(requestAnimationFrame);
	['c-button-segmented', 'c-select'].forEach(tag => {
		a.test('native form submits explicitly selected first region: ' + tag, async a => {
			const form = document.createElement('form');
			form.innerHTML = `
				<${tag} name="region">
					<c-option value="latam" selected>Latin America</c-option>
					<c-option value="asia">Asia</c-option>
					<c-option value="africa">Africa</c-option>
				</${tag}>`;
			const control = form.querySelector(tag) as ButtonSegmented | Select;
			let inputs = 0;
			let changes = 0;
			control.addEventListener('input', () => inputs++);
			control.addEventListener('change', () => changes++);
			a.dom.append(form);
			await frame();
			await frame();

			function check(value: string, label: string, events: number) {
				a.equal(control.selected?.textContent, label);
				a.equal(control.selected?.selected, true);
				a.equal(control.value, value);
				a.equalValues(new FormData(form).getAll('region'), [value]);
				a.equal(inputs, events);
				a.equal(changes, events);
			}

			check('latam', 'Latin America', 0);
			control.querySelector<Option>('[value="asia"]')?.click();
			await frame();
			check('asia', 'Asia', 1);
			form.reset();
			await frame();
			check('latam', 'Latin America', 1);
		});
	});

	a.test('explicit format selection overrides the configured reset value', async a => {
		const form = document.createElement('form');
		form.innerHTML = `
			<c-select name="format" value="image">
				<c-option value="image">Image</c-option>
				<c-option value="csv" selected>CSV</c-option>
			</c-select>`;
		a.dom.append(form);
		const select = form.querySelector('c-select') as Select;
		await frame();
		await frame();
		a.equal(select.value, 'csv');
		select.value = 'image';
		a.equal(select.value, 'image');
		form.reset();
		await frame();
		a.equal(select.value, 'csv');
		a.equalValues(new FormData(form).getAll('format'), ['csv']);
	});

	['image', 'any'].forEach(initial => {
		for (const timing of ['before', 'after']) {
			a.test(`native reset ignores edits ${timing} option registration: ${initial}`, async a => {
				const form = document.createElement('form');
				const select = create(Select, { name: 'format' });
				const options = [
					create(Option, { value: 'any' }, 'Any'),
					create(Option, { value: 'image' }, 'Image'),
					create(Option, { value: 'csv' }, 'CSV'),
				];
				if (initial === 'image') select.value = initial;
				form.append(select);
				a.dom.append(form);
				if (timing === 'after') select.append(...options);
				select.value = 'csv';
				if (timing === 'before') select.append(...options);
				await frame();
				await frame();
				a.equal(select.value, 'csv');
				form.reset();
				await frame();
				a.equal(select.value, initial);
				a.equalValues(new FormData(form).getAll('format'), [initial]);
			});
		}

		a.test('native form submits displayed format: ' + initial, async a => {
			const form = document.createElement('form');
			form.innerHTML = `
				<c-field>
					<c-select name="format" ${initial === 'image' ? 'value="image"' : ''}>
						<c-option value="any">Any</c-option>
						<c-option value="image">Image</c-option>
						<c-option value="csv">CSV</c-option>
					</c-select>
				</c-field>`;
			a.dom.append(form);
			const select = form.querySelector('c-select') as Select;
			await frame();
			await frame();

			function check(value: string, label: string) {
				a.equal(select.open, false);
				a.equal(select.querySelector('[slot="selected"]')?.textContent, label);
				a.equal(select.value, value);
				a.equalValues(new FormData(form).getAll('format'), [value]);
			}

			const label = initial === 'image' ? 'Image' : 'Any';
			check(initial, label);
			select.dispatchEvent(new KeyboardEvent('keydown', { key: 'c' }));
			await frame();
			check('csv', 'CSV');
			form.reset();
			await frame();
			check(initial, label);

			if (initial === 'image') {
				select.dispatchEvent(new KeyboardEvent('keydown', { key: 'c' }));
				await frame();
				check('csv', 'CSV');
				select.dispatchEvent(new KeyboardEvent('keydown', { key: 'i' }));
				await frame();
				check('image', 'Image');
			}
		});
	});

	['c-button-segmented', 'c-select'].forEach(tag => {
		a.test('native form drops removed first region: ' + tag, async a => {
			const form = document.createElement('form');
			const control = document.createElement(tag) as ButtonSegmented | Select;
			control.name = 'region';
			const first = create(Option, { value: 'latam', selected: true }, 'Latin America');
			control.append(first);
			form.append(control);
			a.dom.append(form);
			await frame();
			a.equalValues(new FormData(form).getAll('region'), ['latam']);

			first.remove();
			await frame();
			a.equal(control.value, undefined);
			a.equalValues(new FormData(form).getAll('region'), []);

			control.append(create(Option, { value: 'asia', selected: true }, 'Asia'));
			await frame();
			a.equalValues(new FormData(form).getAll('region'), ['asia']);
		});
	});

	a.test('native form submits and resets the preloaded segmented region', async a => {
		const form = document.createElement('form');
		form.innerHTML = `
			<c-button-segmented name="region" value="asia">
				<c-option value="latam">Latin America</c-option>
				<c-option value="asia">Asia</c-option>
				<c-option value="africa">Africa</c-option>
			</c-button-segmented>`;
		const control = form.firstElementChild as ButtonSegmented;
		const options = Array.from(control.querySelectorAll<Option>('c-option'));
		let inputs = 0;
		let changes = 0;
		control.addEventListener('input', () => inputs++);
		control.addEventListener('change', () => changes++);
		a.dom.append(form);
		await frame();
		await frame();

		function check(value: string, label: string, events: number) {
			a.equalValues(options.filter(o => o.selected).map(o => o.textContent), [label]);
			a.equal(control.value, value);
			a.equalValues(new FormData(form).getAll('region'), [value]);
			a.equal(inputs, events);
			a.equal(changes, events);
		}

		check('asia', 'Asia', 0);
		options[2]?.click();
		await frame();
		check('africa', 'Africa', 1);
		form.reset();
		await frame();
		check('asia', 'Asia', 1);
	});

	['before', 'after', 'absent', 'explicit'].forEach(mode => {
		a.test('segmented region: ' + mode, async a => {
			const form = new Form();
			a.dom.append(form);
			if (mode === 'before' || mode === 'explicit')
				form.setFormData({ region: 'asia' });

			const latam = create(Option, { value: 'latam' }, 'Latin America');
			const asia = create(Option, { value: 'asia' }, 'Asia');
			const africa = create(Option, { value: 'africa' }, 'Africa');
			if (mode === 'explicit') latam.selected = true;
			const group = create(ButtonSegmented, { name: 'region' }, latam, asia, africa);
			form.append(group);
			await frame();
			await frame();
			if (mode === 'after') form.setFormData({ region: 'asia' });
			await frame();

			function check(expected: Option) {
				for (const option of [latam, asia, africa])
					a.equal(option.selected, option === expected);
				a.equal(group.selected, expected);
				a.equal(group.value, expected.value);
				a.equal(form.getFormData().region, expected.value);
			}

			check(mode === 'absent' || mode === 'explicit' ? latam : asia);
			if (mode === 'before') {
				africa.click();
				await frame();
				check(africa);
			}
		});
	});

	a.test('segmented button keeps its explicit first fallback after an unmatched write', async a => {
		const first = create(Option, { value: 'a', selected: true }, 'A');
		const group = create(ButtonSegmented, {}, first, create(Option, { value: 'b' }, 'B'));
		a.dom.append(group);
		await frame();
		await frame();
		group.value = 'missing';
		await frame();
		a.equal(group.value, 'a');
		a.equal(group.selected, first);
		a.equal(first.selected, true);
	});

	['before', 'after', 'absent', 'unmatched', 'explicit', 'both', 'replace'].forEach(mode => {
		a.test('shipping select: ' + mode, async a => {
			const form = new Form();
			a.dom.append(form);
			if (['before', 'both', 'replace'].includes(mode))
				form.setFormData({ shipping: 'express' });
			if (mode === 'unmatched') form.setFormData({ shipping: 'unknown' });

			const standard = create(Option, { value: 'standard' }, 'Standard');
			const express = create(Option, { value: 'express' }, 'Express');
			if (mode === 'explicit' || mode === 'both') express.selected = true;
			const select = create(Select, { name: 'shipping' }, standard, express);
			form.append(select);
			await frame();
			await frame();
			if (mode === 'after') form.setFormData({ shipping: 'express' });
			await frame();

			function check(expected: Option) {
				a.equal(select.open, false);
				a.equal(standard.selected, expected === standard);
				a.equal(express.selected, expected === express);
				a.equal(select.querySelector('[slot="selected"]')?.textContent, expected.textContent);
				a.equal(select.value, expected.value);
				a.equal(form.getFormData().shipping, expected.value);
			}

			check(mode === 'absent' || mode === 'unmatched' ? standard : express);
			if (mode === 'both') {
				select.value = 'unknown';
				await frame();
				a.equal(select.value, undefined);
				a.equal(select.selected, undefined);
			}
			if (mode === 'replace') {
				const first = create(Option, { value: 'standard' }, 'Standard');
				select.replaceChildren(first, create(Option, { value: 'express' }, 'Express'));
				await frame();
				await frame();
				a.equal(select.selected, first);
				a.equal(form.getFormData().shipping, 'standard');
			}
			if (mode === 'before' || mode === 'after') {
				select.open = true;
				await frame();
				await frame();
				standard.rendered?.click();
				await frame();
				check(standard);
				await frame();
				check(standard);
			}
		});
	});

	(['c-form', 'form'] as const).forEach(tag => {
		a.test(tag + ' waits for the current value and ignores stale passes', async a => {
			const form = tag === 'form' ? document.createElement('form') : new Form();
			const input = create(InputText, { name: 'username', value: 'taken' });
			const taken = Promise.withResolvers<{ valid: boolean; message: string }>();
			const available = Promise.withResolvers<{ valid: boolean }>();
			const stale = Promise.withResolvers<{ valid: boolean }>();
			const current = Promise.withResolvers<{ valid: boolean }>();
			const offline = Promise.withResolvers<{ valid: boolean }>();
			input.rules = [value => {
				if (value === 'taken') return taken.promise;
				if (value === 'available') return available.promise;
				if (value === 'malformed') throw new Error('Invalid URL');
				if (value === 'offline') return offline.promise;
				if (value === 'old') return stale.promise;
				return current.promise;
			}];
			let submits = 0;
			form.addEventListener('submit', e => {
				e.preventDefault();
				submits++;
			});
			form.append(input);
			a.dom.append(form);

			function blocked() {
				if (form instanceof HTMLFormElement) {
					a.equal(input.checkValidity(), false);
					a.equal(input.reportValidity(), false);
					a.equal(form.reportValidity(), false);
				}
				a.equal(form.checkValidity(), false);
				form.requestSubmit();
				a.equal(submits, 0);
			}

			blocked();
			a.equal(input.invalid, false);
			taken.resolve({ valid: false, message: 'Taken' });
			await taken.promise;
			blocked();
			a.equal(input.validationMessage, 'Taken');
			input.value = 'available';
			blocked();
			available.resolve({ valid: true });
			await available.promise;
			a.equal(form.checkValidity(), true);
			input.value = 'malformed';
			blocked();
			a.equal(input.invalid, true);
			input.value = 'offline';
			a.equal(input.validationPending, true);
			offline.reject(new Error('Offline'));
			await offline.promise.catch(() => undefined);
			blocked();
			a.equal(input.invalid, true);
			a.ok(input.validationMessage);
			input.value = 'old';
			blocked();
			input.value = 'new';
			stale.resolve({ valid: true });
			await stale.promise;
			blocked();
			current.resolve({ valid: true });
			await current.promise;
			a.equal(input.checkValidity(), true);
			a.equal(form.checkValidity(), true);
			a.equal(submits, 0);
			form.requestSubmit();
			a.equal(submits, 1);
		});
	});

	a.test('pending constraints reflect failures and recover without losing native errors', a => {
		const form = document.createElement('form');
		const input = create(InputText, { value: 'name' });
		const first = new Subject<{ valid: boolean; message?: string }>();
		const second = new Subject<{ valid: boolean }>();
		input.rules = [() => first, () => second];
		form.append(input);
		a.dom.append(form);

		function pending() {
			a.equal(input.validationPending, true);
			a.equal(input.checkValidity(), false);
			a.equal(input.validity?.valid, false);
			a.equal(input.validity?.customError, true);
			a.ok(input.validationMessage);
			a.equal(input.invalid, false);
			a.equal(input.validationResult, undefined);
		}

		pending();
		const message = input.validationMessage;
		first.next({ valid: false, message: 'Taken' });
		a.equal(input.validationPending, true);
		a.equal(input.invalid, true);
		a.equal(input.validationMessage, 'Taken');
		first.next({ valid: true });
		pending();
		a.equal(input.validationMessage, message);
		second.next({ valid: true });
		a.equal(input.validity?.valid, true);
		a.equal(input.validity?.customError, false);
		a.equal(input.validationMessage, '');

		input.inputEl.pattern = '[0-9]+';
		const nativeMessage = input.validationMessage;
		a.ok(nativeMessage);
		input.value = 'edit';
		pending();
		a.equal(input.validity?.patternMismatch, true);
		input.rules = [];
		a.equal(input.validity?.customError, false);
		a.equal(input.validity?.patternMismatch, true);
		a.equal(input.validationMessage, nativeMessage);
	});

	a.test('native validation respects pending rules and submission bypasses', a => {
		const form = document.createElement('form');
		const input = create(InputText, { name: 'username', value: 'name' });
		const first = new Subject<{ valid: boolean }>();
		const second = new Subject<{ valid: boolean }>();
		input.rules = [() => first, () => second];
		const button = document.createElement('button');
		button.formNoValidate = true;
		let submits = 0;
		form.onsubmit = e => {
			e.preventDefault();
			submits++;
		};
		form.append(input, button);
		a.dom.append(form);
		first.next({ valid: true });
		form.requestSubmit();
		a.equal(submits, 0);
		form.requestSubmit(button);
		form.noValidate = true;
		form.requestSubmit();
		form.noValidate = false;
		input.disabled = true;
		form.requestSubmit();
		a.equal(submits, 3);
		input.disabled = false;
		a.equal(form.checkValidity(), false);
		second.next({ valid: true });
		a.equal(form.checkValidity(), true);
		input.value = 'edit';
		a.equal(form.checkValidity(), false);
		input.rules = [];
		a.equal(form.checkValidity(), true);
	});

	a.test('each active rule must emit, but need not complete', a => {
		const form = new Form();
		const input = create(InputText, { name: 'username', value: 'name' });
		const first = new Subject<{ valid: boolean }>();
		const second = new Subject<{ valid: boolean }>();
		input.rules = ['required', () => first, () => second];
		let submits = 0;
		form.addEventListener('submit', () => submits++);
		form.append(input);
		a.dom.append(form);
		first.next({ valid: true });
		first.next({ valid: true });
		a.equal(form.checkValidity(), false);
		form.requestSubmit();
		a.equal(submits, 0);
		second.next({ valid: true });
		a.equal(form.checkValidity(), true);
		form.requestSubmit();
		a.equal(submits, 1);
		first.next({ valid: false });
		a.equal(form.checkValidity(), false);
		first.next({ valid: true });
		input.value = 'edit';
		a.equal(form.checkValidity(), false);
		input.disabled = true;
		a.equal(form.checkValidity(), true);
		input.disabled = false;
		a.equal(form.checkValidity(), false);
		input.rules = 'required';
		a.equal(form.checkValidity(), true);
		form.requestSubmit();
		a.equal(submits, 2);
	});

	a.test('radio drops required feedback when a validator changes key', a => {
		const form = new Form();
		const radio = create(Radio, { name: 'choice', value: 'a' });
		const other = create(Radio, { name: 'choice', value: 'b' });
		radio.rules = [value => value === 'a' ? { key: 'required', valid: false } : { valid: true }];
		form.append(radio, other);
		a.dom.append(form);
		a.equal(form.checkValidity(), false);
		other.checked = true;
		a.equal(form.checkValidity(), true);
		other.checked = false;
		a.equal(form.checkValidity(), false);
		radio.value = 'c';
		a.equal(form.checkValidity(), true);
	});

	for (const rules of ['pattern([A-Z]) pattern([0-9])', 'pattern([0-9]) pattern([A-Z])']) {
		a.test(`c-form enforces both patterns: ${rules}`, a => {
			const form = new Form();
			const input = create(InputText, { name: 'password', rules });
			let submits = 0;
			form.addEventListener('submit', () => submits++);
			form.append(input);
			a.dom.append(form);

			function check(valid: boolean) {
				a.equal(input.invalid, !valid);
				a.equal(input.validationResult?.key, valid ? undefined : 'pattern');
				a.equal(!!input.validationMessage, !valid);
				a.equal(form.checkValidity(), valid);
				submits = 0;
				form.submit();
				a.equal(submits, valid ? 1 : 0);
			}

			for (const value of ['abc1', 'ABC']) {
				input.value = value;
				check(false);
				input.value = 'ABC1';
				check(true);
			}

			input.value = 'abc1';
			check(false);
			input.rules = 'pattern([0-9])';
			check(true);
			input.value = 'ABC';
			check(false);
		});
	}

	for (const formTag of ['form', 'c-form']) {
		a.test(`${formTag} serializes numeric value attributes`, a => {
			const form = formTag === 'form' ? document.createElement('form') : new Form();
			form.innerHTML = '<c-input-number name="qty" value="10"></c-input-number>';
			a.dom.append(form);
			const input = form.firstElementChild as InputNumber;

			function check(expected: number) {
				a.equal(input.value, expected);
				if (form instanceof Form) a.equal(form.getFormData().qty, expected);
				else a.equal(new FormData(form).get('qty'), String(expected));
			}

			check(10);
			input.setAttribute('value', '12.5');
			check(12.5);
			for (const zero of ['0e-400', '-0.00e-999']) {
				input.setAttribute('value', zero);
				a.equal(form.checkValidity(), true);
				check(0);
			}
		});
	}

	const corrected = '9007199254740991';
	a.test('number precision', a => {
		const exact = '1000000000000000128';

		for (const [text, recovery] of [
			['9007199254740993', corrected],
			['-9007199254740993', corrected],
			['9007199254740993.0', corrected],
			['9007199254740993e0', corrected],
			['1000000000000000100', corrected],
			['1e-400', '5e-324'],
			['-2e-324', '5e-324'],
			['0.' + '0'.repeat(324) + '1', '5e-324'],
		] as const) {
			a.test(`c-form rejects ${text} until corrected`, a => {
				const form = new Form();
				const input = create(InputNumber, { name: 'qty' });
				const el = input.inputEl;
				const submitted: unknown[] = [];
				form.addEventListener('submit', () => submitted.push(form.getFormData().qty));
				form.append(input);
				a.dom.append(form);
				el.focus();
				el.value = text;
				for (const type of ['input', 'change']) {
					el.dispatchEvent(new Event(type, { bubbles: true }));
					a.equal(el.value, text);
					a.equal(form.checkValidity(), false);
				}
				el.blur();
				a.equal(el.value, text);
				a.equal(form.checkValidity(), false);
				form.submit();
				a.equal(submitted.length, 0);
				el.value = recovery;
				el.dispatchEvent(new Event('input', { bubbles: true }));
				a.equal(form.checkValidity(), true);
				form.submit();
				a.equalValues(submitted, [Number(recovery)]);
			});
		}

		for (const tag of ['form', 'c-form']) {
			for (const mode of ['edit', 'attribute']) {
				a.test(`${tag} checks whole quantities by ${mode}`, a => {
					const form = tag === 'form' ? document.createElement('form') : new Form();
					const input = create(InputNumber, { name: 'qty' });
					const el = input.inputEl;
					form.append(input);
					a.dom.append(form);
					let submitted: unknown;
					let submits = 0;
					form.addEventListener('submit', event => {
						event.preventDefault();
						submits++;
						submitted = form instanceof Form
							? form.getFormData().qty
							: new FormData(form).get('qty');
					});

					function enter(text: string) {
						submits = 0;
						if (mode === 'attribute') input.setAttribute('value', text);
						else {
							el.focus();
							el.value = text;
							el.dispatchEvent(new Event('input', { bubbles: true }));
							el.dispatchEvent(new Event('change', { bubbles: true }));
							el.blur();
						}
						form.requestSubmit();
					}

					function checkExact(text: string) {
						enter(text);
						a.equal(form.checkValidity(), true);
						a.equal(submits, 1);
						a.equal(submitted, form instanceof Form ? 9007199254740992 : '9007199254740992');
					}

					for (const text of [
						'9007199254740993.0', '9007199254740993e0',
						' +009.007199254740993E+15 ', '-90071992547409930e-1',
						'1e23', '1e999999999',
						'0x20000000000001', '0o400000000000000001',
						'0b1' + '0'.repeat(52) + '1',
					]) {
						enter(text);
						if (mode === 'edit') a.equal(el.value, text);
						a.equal(form.checkValidity(), false);
						a.equal(submits, 0);
						checkExact(text.startsWith('0') ? '0x20000000000000' : '9.007199254740992e15');
					}
					checkExact(' 0O400000000000000000 ');
					checkExact('0B1' + '0'.repeat(53));
					enter('9007199254740992.5');
					a.equal(form.checkValidity(), true);
					input.value = 1e23;
					const digits = '99999999999999991611392';
					a.equal(el.value, digits);
					enter(digits);
					a.equal(submitted, form instanceof Form ? 1e23 : digits);
					enter('1e21');
					a.equal(el.value, '1e+21');
				});
			}

			a.test(`${tag} blocks rounded fractions in schema integer edits`, a => {
				const form = tag === 'form' ? document.createElement('form') : new Form();
				const input = getSchemaInput({ type: 'integer' }, 'qty', 1) as InputNumber;
				const el = input.inputEl;
				form.append(input);
				a.dom.append(form);
				const submitted: unknown[] = [];
				form.addEventListener('submit', event => {
					event.preventDefault();
					submitted.push(form instanceof Form
						? form.getFormData().qty
						: new FormData(form).get('qty'));
				});

				function edit(text: string) {
					el.focus();
					el.value = text;
					el.dispatchEvent(new Event('input', { bubbles: true }));
					el.dispatchEvent(new Event('change', { bubbles: true }));
					el.blur();
				}

				for (const [fraction, correction] of [
					['1.0000000000000001', '1.0'],
					[' -10000000000000001E-16 ', '15e1'],
					['4503599627370496.5', '0.0e99'],
					['9007199254740992.5', '9007199254740992.0'],
				] as const) {
					edit(fraction);
					a.equal(el.value, fraction);
					a.equal(form.checkValidity(), false);
					form.requestSubmit();
					a.equal(submitted.length, 0);
					edit(correction);
					a.equal(form.checkValidity(), true);
					form.requestSubmit();
					const value = Number(correction);
					a.equal(submitted.pop(), form instanceof Form ? value : String(value));
				}
				edit('1.0000000000000001');
				input.value = 1;
				a.equal(form.checkValidity(), true);
				a.equal(el.value, '1');
			});

			a.test(`${tag} round trips exact numbers`, a => {
				const form = tag === 'form' ? document.createElement('form') : new Form();
				const input = create(InputNumber, { name: 'qty' });
				const el = input.inputEl;
				form.append(input);
				a.dom.append(form);
				let submitted: unknown;
				form.addEventListener('submit', event => {
					event.preventDefault();
					submitted = form instanceof Form
						? form.getFormData().qty
						: new FormData(form).get('qty');
				});
				for (const text of ['1E-400', '5e-324', '9007199254740993', corrected, '9007199254740992', '+00012', '1e3', '8.125', exact]) {
					el.focus();
					el.value = text;
					el.dispatchEvent(new Event('input', { bubbles: true }));
					el.blur();
					if (text === '1E-400' || text === '9007199254740993') {
						a.equal(form.checkValidity(), false);
						continue;
					}
					const display = text === exact ? exact : String(Number(text));
					a.equal(el.value, display);
					el.dispatchEvent(new Event('input', { bubbles: true }));
					a.equal(form.checkValidity(), true);
					form.requestSubmit();
					a.equal(submitted, form instanceof Form ? Number(text) : display);
				}
				input.value = 1;
				input.value = Number(exact);
				a.equal(el.value, exact);
				a.equal(form.checkValidity(), true);
			});
		}

		for (const type of ['standalone', 'number', 'integer'] as const) {
			a.test(`${type} validates numeric edits but accepts numeric assignments`, a => {
				const input = type === 'standalone' ? new InputNumber() :
					getSchemaInput({ type }, 'qty', 1) as InputNumber;
				a.dom.append(input);
				const el = input.inputEl;
				el.value = '1.0000000000000001';
				el.dispatchEvent(new Event('input', { bubbles: true }));
				a.equal(input.invalid, type === 'integer');
				el.value = '1e-400';
				el.dispatchEvent(new Event('input', { bubbles: true }));
				a.equal(input.invalid, true);
				input.value = 0;
				a.equal(input.invalid, false);
				for (const text of [' +009007199254740993 ', '9007199254740993.0e0', ' 0X20000000000001 ']) {
					el.value = text;
					el.dispatchEvent(new Event('input', { bubbles: true }));
					a.equal(input.invalid, true);
					el.value = '12';
					el.dispatchEvent(new Event('input', { bubbles: true }));
					a.equal(input.invalid, false);
				}
				input.value = Number(exact);
				a.equal(input.value, Number(exact));
				a.equal(el.value, exact);
				a.equal(input.invalid, false);
			});
		}
	});

	for (const [value, recovery] of [
		['abc', '0'],
		['1e999', '0'],
		['1234567890123456789', corrected],
		['1e-400', '5e-324'],
	] as const) {
		a.test(`c-form blocks initial and updated number attributes of ${value}`, a => {
			const form = new Form();
			form.innerHTML = `<c-input-number name="qty" value="${value}"></c-input-number>`;
			a.dom.append(form);
			const input = form.firstElementChild as InputNumber;
			const submitted: unknown[] = [];
			form.addEventListener('submit', () => submitted.push(form.getFormData().qty));

			function checkRecovery() {
				a.equal(input.invalid, true);
				form.submit();
				a.equal(submitted.length, 0);
				input.setAttribute('value', recovery);
				a.equal(input.invalid, false);
				form.submit();
				a.equalValues(submitted, [Number(recovery)]);
			}

			checkRecovery();
			submitted.length = 0;
			input.setAttribute('value', value);
			checkRecovery();
		});
	}

	a.test('c-form accepts blank and removed optional number attributes', a => {
		const form = new Form();
		const input = create(InputNumber, { name: 'qty' });
		form.append(input);
		a.dom.append(form);
		let submits = 0;
		form.addEventListener('submit', () => submits++);
		for (const value of ['', '   ', null]) {
			input.setAttribute('value', '5');
			if (value === null) input.removeAttribute('value');
			else input.setAttribute('value', value);
			a.equal(input.value, undefined);
			a.equal(form.getFormData().qty, undefined);
			form.submit();
		}
		a.equal(submits, 3);
	});

	for (const Control of [InputNumber, InputCurrency]) {
		a.test(`c-form keeps ${Control.name} overflow invalid across rule changes`, a => {
			const form = new Form();
			const input = new Control();
			input.name = 'qty';
			input.rules = 'required';
			const el = input.inputEl;
			const submitted: unknown[] = [];
			form.addEventListener('submit', () => submitted.push(form.getFormData().qty));
			form.append(input);
			a.dom.append(form);

			function edit(text: string) {
				el.focus();
				el.value = text;
				el.dispatchEvent(new Event('input', { bubbles: true }));
				el.blur();
			}

			const overflow = '9'.repeat(310);
			edit(overflow);
			for (const rules of ['required', 'nonZero', '']) {
				input.rules = rules;
				form.submit();
				a.equal(submitted.length, 0);
				a.equal(input.invalid, true);
				a.equal(form.checkValidity(), false);
				a.equal(el.value, overflow);
			}

			edit('12');
			form.submit();
			a.equalValues(submitted, [12]);

			input.rules = [value => ({ key: 'number', valid: Number.isFinite(value) })];
			edit(overflow);
			input.rules = [() => ({ key: 'number', valid: true })];
			a.equal(form.checkValidity(), false);
			input.rules = '';
			form.submit();
			a.equal(submitted.length, 1);
			edit('');
			form.submit();
			a.equalValues(submitted, [12, undefined]);

			input.rules = 'required';
			a.equal(form.checkValidity(), false);
			input.rules = '';
			a.ok(form.checkValidity());
		});
	}

	for (const tag of ['form', 'c-form']) {
		for (const rules of ['required', '']) {
			a.test(`${tag} treats whitespace as an empty ${rules || 'optional'} number`, a => {
				const form = tag === 'form' ? document.createElement('form') : new Form();
				const input = create(InputNumber, { name: 'qty', rules, value: 5 });
				const el = input.inputEl;
				let submits = 0;
				form.addEventListener('submit', event => {
					event.preventDefault();
					submits++;
				});
				form.append(input);
				a.dom.append(form);

				function edit(text: string, expected?: number) {
					el.focus();
					el.value = text;
					for (const type of ['input', 'change']) {
						el.dispatchEvent(new Event(type, { bubbles: true }));
						a.equal(input.value, expected, type);
					}
					el.blur();
					const display = expected === undefined ? '' : String(expected);
					a.equal(el.value, display);
					const valid = !rules || expected !== undefined;
					a.equal(form.checkValidity(), valid);
					submits = 0;
					form.requestSubmit();
					a.equal(submits, valid ? 1 : 0);
					if (form instanceof Form)
						a.equalValues(form.getFormData(), { qty: expected });
					else a.equal(new FormData(form).get('qty'), display || null);
				}

				edit('   ');
				edit('0', 0);
				edit('');
				edit(' 42 ', 42);
			});
		}
	}

	for (const Control of [InputNumber, InputCurrency]) {
		for (const qty of [Infinity, -Infinity, NaN]) {
			a.test(`c-form blocks programmatic ${qty} in ${Control.name}`, a => {
				const form = new Form();
				const input = new Control();
				input.name = 'qty';
				let submits = 0;
				form.addEventListener('submit', () => submits++);
				form.append(input);
				a.dom.append(form);

				input.addEventListener('update', () => form.submit(), { once: true });
				form.setFormData({ qty });
				a.equal(form.checkValidity(), false);
				form.submit();
				a.equal(submits, 0);

				form.setFormData({ qty: 0 });
				a.ok(form.checkValidity());
				form.submit();
				a.equal(submits, 1);
				a.equal(JSON.stringify(form.getFormData()), '{"qty":0}');

				input.inputEl.focus();
				input.inputEl.value = '3';
				input.inputEl.dispatchEvent(new Event('input', { bubbles: true }));
				input.value = qty;
				input.inputEl.dispatchEvent(new Event('change', { bubbles: true }));
				a.equal(form.checkValidity(), false);
				form.submit();
				a.equal(submits, 1);

				input.value = undefined;
				a.ok(form.checkValidity());
				input.rules = 'required';
				input.value = qty;
				input.value = undefined;
				a.equal(form.checkValidity(), false);
			});
		}
	}

	for (const focused of [false, true]) {
		a.test(`programmatic NaN clears number text (focused: ${focused})`, a => {
			const form = new Form();
			const input = create(InputNumber, { name: 'qty' });
			const el = input.inputEl;
			input.formatter = value => value?.toFixed(2) ?? '';
			form.append(input);
			a.dom.append(form);

			for (const direct of [false, true]) {
				input.value = 123;
				if (focused) el.focus();
				a.equal(el.value, '123.00');
				if (direct) input.value = NaN;
				else form.setFormData({ qty: NaN });
				a.equal(el.value, '');
				a.equal(input.inputValue, '');
				el.dispatchEvent(new Event('change', { bubbles: true }));
				el.blur();
				a.ok(Number.isNaN(input.value));
				a.equal(form.checkValidity(), false);
				form.setFormData({ qty: 0 });
				a.equal(el.value, '0.00');
				a.ok(form.checkValidity());
			}
		});
	}

	for (const text of ['1e309', '-1e309', 'Infinity', '-Infinity']) {
		a.test(`c-form blocks ${text} until corrected`, a => {
			const form = new Form();
			const input = create(InputNumber, { name: 'qty' });
			const el = input.inputEl;
			let submits = 0;
			form.addEventListener('submit', () => submits++);
			form.append(input);
			a.dom.append(form);

			function edit(value: string) {
				el.focus();
				el.value = value;
				for (const type of ['input', 'change']) {
					el.dispatchEvent(new Event(type, { bubbles: true }));
					a.equal(el.value, value, type);
				}
				el.blur();
			}

			edit(text);
			a.equal(el.value, text);
			a.equal(form.checkValidity(), false);
			form.submit();
			a.equal(submits, 0);

			edit('1e3');
			a.ok(form.checkValidity());
			form.submit();
			a.equal(submits, 1);
			a.equal(JSON.stringify(form.getFormData()), '{"qty":1000}');

			edit(text);
			a.equal(form.checkValidity(), false);
			form.setFormData({ qty: 12 });
			a.equal(el.value, '12');
			a.ok(form.checkValidity());
		});
	}

	a.test('a synchronous number replacement keeps its precision through change', a => {
		const form = new Form();
		const input = create(InputNumber, { name: 'qty', value: 5 });
		input.formatter = value => value?.toFixed(2) ?? '';
		const el = input.inputEl;
		form.append(input);
		a.dom.append(form);
		input.addEventListener('update', () => {
			if (input.value === 12) form.setFormData({ qty: 8.125 });
		});

		el.focus();
		el.value = '12';
		el.dispatchEvent(new Event('input', { bubbles: true }));
		a.equal(el.value, '8.13');
		el.dispatchEvent(new Event('change', { bubbles: true }));
		el.blur();
		a.equal(form.getFormData().qty, 8.125);

		el.focus();
		el.value = '7';
		el.dispatchEvent(new Event('change', { bubbles: true }));
		a.equal(input.value, 7);
	});

	for (const method of ['reset', 'setFormData']) {
		a.test(`${method} replaces a focused number edit`, a => {
			const form = new Form();
			const input = create(InputNumber, { name: 'qty', value: 5 });
			const el = input.inputEl;
			const submitted: unknown[] = [];
			form.addEventListener('submit', () => submitted.push(form.getFormData().qty));
			form.append(input);
			a.dom.append(form);

			el.focus();
			el.value = '12.';
			el.setSelectionRange(1, 1);
			el.dispatchEvent(new Event('input', { bubbles: true }));
			a.equal(input.value, 12);
			a.equal(el.value, '12.');
			a.equal(el.selectionStart, 1);

			const expected = method === 'reset' ? 5 : 8;
			if (method === 'reset') form.reset();
			else form.setFormData({ qty: expected });

			function check() {
				a.equal(el.value, String(expected));
				a.equal(input.value, expected);
				a.equal(form.getFormData().qty, expected);
				form.requestSubmit();
			}
			a.ok(el.matches(':focus'));
			check();
			el.dispatchEvent(new Event('change', { bubbles: true }));
			el.blur();
			check();
			a.equalValues(submitted, [expected, expected]);
		});

		a.test(`${method} clears a stale number error`, a => {
			const form = new Form();
			const input = create(InputNumber, { name: 'qty', value: 5 });
			let submits = 0;
			form.addEventListener('submit', () => submits++);
			form.append(input);
			a.dom.append(form);

			input.inputEl.value = 'abc';
			input.inputEl.dispatchEvent(new Event('input', { bubbles: true }));
			a.ok(input.invalid);
			form.requestSubmit();
			a.equal(submits, 0);
			a.ok(input.touched);

			const expected = method === 'reset' ? 5 : 8;
			if (method === 'reset') {
				form.reset();
				a.equal(input.touched, false);
			} else form.setFormData({ qty: expected });

			a.equal(input.value, expected);
			a.equal(input.inputEl.value, String(expected));
			a.equal(form.getFormData().qty, expected);
			a.equal(input.invalid, false);
			a.equal(input.validationMessage, '');
			a.ok(form.checkValidity());
			form.requestSubmit();
			a.equal(submits, 1);
		});
	}

	a.test('restoring a number still enforces min', a => {
		const form = new Form();
		const input = create(InputNumber, { name: 'qty', value: 5, rules: 'min(4)' });
		let submits = 0;
		form.addEventListener('submit', () => submits++);
		form.append(input);
		a.dom.append(form);
		input.inputEl.value = 'abc';
		input.inputEl.dispatchEvent(new Event('input', { bubbles: true }));
		form.setFormData({ qty: 2 });
		a.ok(input.invalid);
		a.equal(form.checkValidity(), false);
		form.requestSubmit();
		a.equal(submits, 0);
		form.setFormData({ qty: 6 });
		a.ok(form.checkValidity());
	});

	a.test('invalid submissions focus the first enabled error in current DOM order', a => {
		const form = new Form();
		const first = create(InputText, { rules: 'required' });
		const second = create(InputText, { rules: 'required' });
		let submits = 0;
		form.addEventListener('submit', () => submits++);
		form.append(first);
		a.dom.append(form);
		form.prepend(second);

		form.submit();
		a.equal(document.activeElement, second.inputEl);
		a.ok(first.touched && second.touched);
		a.equal(submits, 0);

		form.setTouched(false);
		form.prepend(first);
		form.requestSubmit();
		a.equal(document.activeElement, first.inputEl);
		a.ok(first.touched && second.touched);
		a.equal(submits, 0);

		first.disabled = true;
		form.submit();
		a.equal(document.activeElement, second.inputEl);
		a.equal(submits, 0);

		second.value = 'valid';
		form.submit();
		a.equal(submits, 1);
		form.requestSubmit();
		a.equal(submits, 2);
	});

	a.test('returning from a native form reapplies loaded data', a => {
		const source = new Form();
		const native = document.createElement('form');
		const input = create(InputNumber, { name: 'x' });
		a.dom.append(source, native);
		source.setFormData({ x: 42 });
		source.append(input);
		native.append(input);
		a.equal(new FormData(native).get('x'), '42');
		input.value = 8;
		a.equal(new FormData(native).get('x'), '8');

		source.append(input);
		a.equal(input.value, 42);
		a.equal(input.inputEl.value, '42');
		a.equal(source.getFormData().x, 42);
	});

	for (const destination of ['unloaded', 'missing key']) {
		a.test(`returning from another form (${destination}) reapplies loaded data`, a => {
			const source = new Form();
			const other = new Form();
			const input = create(InputText, { name: 'x' });
			a.dom.append(source, other);
			source.setFormData({ x: 'Alice' });
			if (destination === 'missing key') other.setFormData({ y: 'Bob' });

			source.append(input);
			other.append(input);
			a.equal(input.value, 'Alice');
			input.value = 'Bob edit';
			a.equal(other.getFormData().x, 'Bob edit');

			source.append(input);
			a.equal(input.value, 'Alice');
			a.equal(input.inputEl.value, 'Alice');
			a.equal(source.getFormData().x, 'Alice');
		});
	}

	a.test('moves within a custom Form inside a native form preserve edits', a => {
		class CustomForm extends Form {}
		customElements.define('test-nested-custom-form', CustomForm);
		const native = document.createElement('form');
		const source = new CustomForm();
		const group = document.createElement('div');
		const input = create(InputNumber, { name: 'x' });
		native.append(source);
		a.dom.append(native);
		source.setFormData({ x: 42 });
		source.append(group, input);
		a.equal(input.value, 42);
		input.value = 13;
		group.append(input);
		source.append(input);
		a.equal(source.getFormData().x, 13);
	});

	a.test('setFormData reads getters only when a matching control exists', a => {
		const form = new Form();
		const input = create(InputText, { name: 'x' });
		form.append(input);
		a.dom.append(form);
		let reads = 0;
		form.setFormData({
			get absent() {
				throw new Error('Unmatched getter read');
			},
			x: 'Ada',
			get y() {
				reads++;
				return 'Eve';
			},
		});
		a.equal(input.value, 'Ada');
		a.equal(reads, 0);
		const late = create(InputText, { name: 'y' });
		form.append(late);
		a.equal(late.value, 'Eve');
		a.equal(reads, 1);
	});

	a.test('same-form moves preserve edits until the next load', a => {
		const form = new Form();
		const input = create(InputText, { name: 'x' });
		const group = document.createElement('div');
		form.append(input, group);
		a.dom.append(form);
		const data = { x: 'Alice' };
		form.setFormData(data);
		input.inputEl.value = 'Grace';
		input.inputEl.dispatchEvent(new Event('input', { bubbles: true }));

		function check(expected: string) {
			a.equal(form.elements.size, 1);
			a.equal(form.getElementByName('x'), input);
			a.equal(input.value, expected);
			a.equal(input.inputEl.value, expected);
			a.equal(form.getFormData().x, expected);
		}

		check('Grace');
		for (const parent of [group, form, group]) {
			parent.append(input);
			check('Grace');
		}
		form.setFormData(data);
		check('Alice');
		input.remove();
		form.setFormData({ x: 'Ada', y: 'Eve' });
		form.append(input);
		check('Ada');
		const late = create(InputText, { name: 'y' });
		form.append(late);
		a.equal(late.value, 'Eve');
	});

	a.test('moving between populated forms applies the destination load', a => {
		const first = new Form();
		const second = new Form();
		a.dom.append(first, second);
		first.setFormData({ x: 'Alice' });
		second.setFormData({ x: 'Grace' });
		const input = create(InputText, { name: 'x' });
		first.append(input);
		a.equal(input.value, 'Alice');
		second.append(input);
		a.equal(first.elements.size, 0);
		a.equal(second.getFormData().x, 'Grace');
		first.append(input);
		a.equal(second.elements.size, 0);
		a.equal(first.getFormData().x, 'Alice');
	});

	a.test('native fieldset restores inherited disabled controls', a => {
		const form = document.createElement('form');
		const group = document.createElement('fieldset');
		const text = create(InputText, { name: 'note', value: 'abc' });
		const box = create(Checkbox, { name: 'ok', value: 'yes', checked: true });
		const required = create(InputText, { rules: 'required' });
		const locked = create(InputText, { name: 'locked', value: 'x', disabled: true });
		group.append(text, box, required, locked);
		form.append(group);
		a.dom.append(form);

		a.equalValues([...new FormData(form)], [['note', 'abc'], ['ok', 'yes']]);
		a.equal(form.checkValidity(), false);
		for (let cycle = 0; cycle < 2; cycle++) {
			group.disabled = true;
			a.equalValues([...new FormData(form)], []);
			a.ok(form.checkValidity());
			a.ok(text.inputEl.disabled);
			a.equal(box.tabIndex, -1);
			a.equal(box.ariaDisabled, 'true');
			a.equal(getComputedStyle(box).pointerEvents, 'none');
			text.focus();
			a.ok(document.activeElement !== text.inputEl);
			box.click();
			a.ok(box.checked);

			group.disabled = false;
			a.equalValues(new FormData(form).getAll('note'), ['abc']);
			a.equalValues(new FormData(form).getAll('ok'), ['yes']);
			a.equal(form.checkValidity(), false);
			a.equal(text.inputEl.disabled, false);
			a.equal(box.tabIndex, 0);
			a.equal(box.ariaDisabled, null);
			text.focus();
			a.equal(document.activeElement, text.inputEl);
			box.click();
			a.equal(box.checked, false);
			box.click();
			a.ok(locked.inputEl.disabled);
			a.equal(new FormData(form).has('locked'), false);
		}
		text.inputEl.value = 'edited';
		text.inputEl.dispatchEvent(new Event('input'));
		a.equal(new FormData(form).get('note'), 'edited');
		locked.disabled = false;
		a.equal(new FormData(form).get('locked'), 'x');
	});

	a.test('explicit changes while a fieldset is disabled survive unlock', a => {
		const group = document.createElement('fieldset');
		group.disabled = true;
		const text = new InputText();
		const locked = create(InputText, { disabled: true });
		group.append(text, locked);
		a.dom.append(group);
		a.ok(text.inputEl.disabled);
		a.equal(text.disabled, false);
		text.disabled = true;
		locked.disabled = false;
		a.ok(locked.inputEl.disabled);
		group.disabled = false;
		a.ok(text.inputEl.disabled);
		a.equal(locked.inputEl.disabled, false);
	});

	a.test('nested native radios keep their own submission value', a => {
		const outer = new Form();
		const inner = document.createElement('form');
		const first = create(Radio, { name: 'x', value: 'one', checked: true });
		const second = create(Radio, { name: 'x', value: 'two' });
		const sibling = create(InputText, { name: 'x' });
		inner.append(first, second);
		outer.setFormData({ x: 'two' });
		outer.append(inner, sibling);
		a.dom.append(outer);
		a.equal(new FormData(inner).get('x'), 'one');
		a.equal(outer.elements.size, 1);
		a.equal(outer.getElementByName('x'), sibling);
		a.equal(sibling.value, 'two');

		second.click();
		outer.setFormData({ x: 'one' });
		a.equal(outer.getFormData().x, 'one');
		let submits = 0;
		inner.addEventListener('submit', ev => {
			ev.preventDefault();
			submits++;
			a.equal(new FormData(inner).get('x'), 'two');
		});
		inner.requestSubmit();
		a.equal(submits, 1);
	});

	a.test('moving an input transfers registration to the nearest form', a => {
		const outer = new Form();
		const native = document.createElement('form');
		const inner = new Form();
		const input = create(InputText, { name: 'note' });
		const required = create(InputText, { name: 'private', rules: 'required' });
		native.append(required);
		outer.append(input, native, inner);
		a.dom.append(outer);
		a.equal(outer.getElementByName('note'), input);
		native.append(input);
		a.equal(outer.getElementByName('note'), undefined);
		a.equalValues(outer.getFormData(), {});
		a.ok(outer.checkValidity());
		let submits = 0;
		outer.addEventListener('submit', () => submits++);
		outer.submit();
		a.equal(submits, 1);
		outer.setTouched(true);
		a.equal(required.touched, false);
		input.value = 'native';
		outer.reset();
		outer.setFormData({ note: 'outer' });
		a.equal(new FormData(native).get('note'), 'native');

		inner.setFormData({ note: 'inner' });
		inner.append(input);
		a.equal(inner.getFormData().note, 'inner');
		a.equal(outer.elements.size, 0);
		outer.append(input);
		a.equal(inner.elements.size, 0);
		a.equal(outer.getFormData().note, 'outer');
	});

	a.test('restore a single array-valued checkbox by identity', a => {
		const form = new Form();
		a.dom.append(form);
		const value = ['email', 'sms'];
		const box = create(Checkbox, { name: 'alerts', value, checked: true });
		form.append(box);
		const saved = form.getFormData();
		a.equal(saved.alerts, value);
		box.checked = false;
		form.setFormData(saved);
		a.equal(box.checked, true);
	});

	[false, true].forEach(detached => {
		a.test(`preserve edits when an exact option registers with ${detached ? 'detached' : 'connected'} members`, a => {
			const form = new Form();
			a.dom.append(form);
			const value = ['a'];
			const edited = create(Checkbox, { name: 'x', value: 'a' });
			const untouched = create(Checkbox, { name: 'x', value: 'a' });
			const exact = create(Checkbox, { name: 'x', value });
			form.append(edited, untouched);
			form.setFormData({ x: value });
			a.equal(untouched.checked, true);
			edited.click();
			a.equal(edited.checked, false);
			edited.click();
			a.equal(edited.checked, true);
			if (detached) {
				edited.remove();
				untouched.remove();
			}
			form.append(exact);
			if (detached) form.append(edited, untouched);
			a.equal(edited.checked, true);
			a.equal(untouched.checked, false);
			a.equal(exact.checked, true);
			edited.remove();
			form.append(edited);
			a.equal(edited.checked, true);
			form.setFormData({ x: value });
			a.equal(edited.checked, false);
			a.equal(untouched.checked, false);
			a.equal(exact.checked, true);
		});
	});

	a.test('reconcile a detached member once when the array option registers', a => {
		const form = new Form();
		a.dom.append(form);
		const value = ['a'];
		const member = create(Checkbox, { name: 'x', value: 'a' });
		const array = create(Checkbox, { name: 'x', value });
		form.setFormData({ x: value });
		form.append(member);
		a.equal(member.checked, true);
		member.remove();
		form.append(array, member);
		a.equal(array.checked, true);
		a.equal(member.checked, false);
		member.checked = true;
		member.remove();
		form.append(member);
		a.equal(member.checked, true);
	});

	[false, true].forEach(staggered => {
		a.test('preloaded repeated switches ' + (staggered ? 'staggered' : 'together'), a => {
			const form = new Form();
			a.dom.append(form);
			form.setFormData({ news: 'b' });
			const first = create(Switch, { name: 'news', value: 'a', checked: true });
			const second = create(Switch, { name: 'news', value: 'b' });
			if (staggered) {
				form.append(first);
				a.equal(first.checked, false);
				a.equal(first.value, 'a');
				form.append(second);
			} else form.append(first, second);
			a.equal(first.value, 'b');
			a.equal(first.checked, true);
			a.equal(second.value, 'b');
			a.equal(second.checked, false);
			a.equal(form.getFormData().news, 'b');

			first.checked = false;
			second.remove();
			form.append(second);
			a.equal(first.checked, false);
		});
	});

	a.test('late switch registration preserves edits to the first switch', a => {
		const form = new Form();
		a.dom.append(form);
		form.setFormData({ news: 'b' });
		const first = create(Switch, { name: 'news', value: 'a' });
		form.append(first);
		first.checked = true;
		first.value = 'edited';
		form.append(create(Switch, { name: 'news' }));
		a.equal(first.checked, true);
		a.equal(form.getFormData().news, 'edited');
	});

	a.test('editing a switch value and changing it back preserves the edit', a => {
		const form = new Form();
		a.dom.append(form);
		form.setFormData({ news: 'b' });
		const first = create(Switch, { name: 'news', value: 'a', checked: true });
		form.append(first);
		first.value = 'edited';
		first.value = 'a';
		form.append(create(Switch, { name: 'news' }));
		a.equal(first.checked, true);
		a.equal(form.getFormData().news, 'a');
	});

	a.test('a switch moved during reconciliation keeps its new form load', a => {
		const form = new Form();
		const other = new Form();
		a.dom.append(form, other);
		form.setFormData({ news: 'b' });
		other.setFormData({ news: 'new' });
		other.append(create(Switch, { name: 'news' }));
		const first = create(Switch, { name: 'news', value: 'a', checked: true });
		const second = create(Switch, { name: 'news', value: 'c', checked: true });
		form.append(first);
		first.addEventListener('change', () => other.append(second), { once: true });
		form.append(second);
		a.equal(other.getFormData().news, 'new');
		second.value = 'edited';
		second.remove();
		other.append(second);
		a.equal(other.getFormData().news, 'edited');
	});

	a.test('switch edits while detached survive reconnect alongside a sibling', a => {
		const form = new Form();
		a.dom.append(form);
		form.setFormData({ news: 'b' });
		const first = create(Switch, { name: 'news', value: 'a', checked: true });
		form.append(first);
		first.remove();
		first.checked = true;
		first.checked = false;
		first.value = 'edited';
		first.value = 'a';
		form.append(create(Switch, { name: 'news' }), first);
		a.equal(first.checked, false);
		a.equal(first.value, 'a');
		a.equal(form.getFormData().news, undefined);
	});

	a.test('two toggles before a sibling registers keep the switch off', a => {
		const form = new Form();
		a.dom.append(form);
		form.setFormData({ news: 'b' });
		const first = create(Switch, { name: 'news', value: 'a', checked: true });
		form.append(first);
		first.checked = true;
		first.checked = false;
		form.append(create(Switch, { name: 'news' }));
		a.equal(first.checked, false);
		a.equal(form.getFormData().news, undefined);
	});

	a.test('a change listener can replace data during switch registration', a => {
		const form = new Form();
		a.dom.append(form);
		form.setFormData({ news: 'b' });
		const first = create(Switch, { name: 'news', value: 'a', checked: true });
		const second = create(Switch, { name: 'news', value: 'c' });
		form.append(first);
		first.addEventListener('change', () => form.setFormData({ news: 'new' }), { once: true });
		form.append(second);
		a.equal(first.value, 'new');
		a.equal(second.value, 'c');
		a.equal(form.getFormData().news, 'new');
	});

	a.test('a change listener can replace data during unique switch population', a => {
		const form = new Form();
		a.dom.append(form);
		const first = create(Switch, { name: 'news', value: 'a', checked: true });
		const title = create(InputText, { name: 'title' });
		form.append(first, title);
		first.addEventListener('change', () => form.setFormData({ news: 'c', title: 'new' }), { once: true });
		form.setFormData({ news: 'b', title: 'old' });
		form.append(create(Switch, { name: 'news' }));
		a.equal(first.value, 'c');
		a.equal(first.checked, false);
		a.equal(title.value, 'new');
	});

	a.test('a change listener can register the second switch during population', a => {
		const form = new Form();
		a.dom.append(form);
		const first = create(Switch, { name: 'news', value: 'a', checked: true });
		const second = create(Switch, { name: 'news', value: 'c' });
		form.append(first);
		first.addEventListener('change', () => form.append(second), { once: true });
		form.setFormData({ news: 'b' });
		a.equal(first.value, 'b');
		a.equal(first.checked, true);
		a.equal(second.value, 'b');
		a.equal(form.getFormData().news, 'b');
	});

	a.test('replacement data supersedes provisional switch restoration', a => {
		const form = new Form();
		a.dom.append(form);
		form.setFormData({ news: 'b' });
		const first = create(Switch, { name: 'news', value: 'a', checked: true });
		form.append(first);
		form.setFormData({ news: 'c' });
		form.append(create(Switch, { name: 'news' }));
		a.equal(first.checked, false);
		a.equal(first.value, 'c');
	});

	a.test('repeated switch names retain ordinary value assignment', a => {
		const form = new Form();
		a.dom.append(form);
		const first = create(Switch, { name: 'news', value: 'a', checked: true });
		const second = create(Switch, { name: 'news', value: 'b' });
		form.append(first, second);
		form.setFormData({ news: 'b' });
		a.equal(first.value, 'b');
		a.equal(first.checked, true);
		a.equal(second.value, 'b');
		a.equal(second.checked, false);

		const late = create(Switch, { name: 'news', value: 'c', checked: true });
		form.append(late);
		a.equal(late.value, 'b');
		a.equal(late.checked, true);
	});

	for (const timing of ['before', 'after']) {
		for (const order of ['first', 'last']) {
			a.test(`restore array option ${order} ${timing} registration`, a => {
				const form = new Form();
				a.dom.append(form);
				const value = ['a', 'b'];
				const option = (value: Checkbox['value']) => create(Checkbox, { name: 'x', value });
				const array = option(value);
				const first = option('a');
				const second = option('b');
				const boxes = [array, first, second];
				const ordered = order === 'first' ? boxes : [first, second, array];
				array.checked = true;
				form.append(...ordered);
				const saved = form.getFormData();

				function load(data: Record<string, unknown>, expected: boolean[]) {
					if (timing === 'before') form.replaceChildren();
					form.setFormData(data);
					if (timing === 'before') form.append(...ordered);
					a.equalValues(boxes.map(box => box.checked), expected);
					a.equal(array.value, value);
				}

				array.checked = false;
				load(saved, [true, false, false]);
				a.equal(form.getFormData().x, value);
				load({ x: [...value] }, [false, true, true]);
				array.checked = true;
				second.checked = false;
				const mixed = form.getFormData();
				load({ x: [] }, [false, false, false]);
				load(mixed, [true, true, false]);
				load(saved, [true, false, false]);
			});
		}

		a.test(`round-trip checkbox selections ${timing} registration`, a => {
			const form = new Form();
			a.dom.append(form);
			const option = (value: string) =>
				create(Checkbox, { name: 'alerts', value, checked: true });
			const email = option('email');
			const sms = option('sms');
			const push = option('push');
			const boxes = [email, sms, push];
			const values = boxes.map(box => box.value);
			push.disabled = true;
			form.append(sms, push);
			form.prepend(email);
			const saved = form.getFormData();
			a.equalValues(saved.alerts, ['email', 'sms']);

			function load(data: Record<string, unknown>, checked: boolean[]) {
				if (timing === 'before') form.replaceChildren();
				form.setFormData(data);
				if (timing === 'before') form.append(...boxes);
				a.equalValues(boxes.map(box => box.checked), checked);
				a.equalValues(boxes.map(box => box.value), values);
			}

			push.disabled = false;
			email.checked = sms.checked = false;
			load(saved, [true, true, false]);
			load({}, [true, true, false]);
			load({ alerts: [] }, [false, false, false]);
			a.equal(form.getFormData().alerts, undefined);
			load({ alerts: 'sms' }, [false, true, false]);
			a.equal(form.getFormData().alerts, 'sms');
			load(saved, [true, true, false]);
		});

		for (const order of ['ab', 'ba']) {
			a.test(`restore same-name checkboxes ${order} ${timing} registration`, a => {
				const form = new Form();
				a.dom.append(form);
				const boxes = [...order].map(value =>
					create(Checkbox, { name: 'x', value, checked: value === 'a' }),
				);
				if (timing === 'after') form.append(...boxes);

				function restore(data: { x?: string }, expected?: string) {
					if (timing === 'before') for (const box of boxes) box.remove();
					form.setFormData(data);
					if (timing === 'before') form.append(...boxes);
					boxes.forEach((box, i) => {
						a.equal(box.value, order[i]);
						a.equal(box.checked, order[i] === expected);
					});
					a.equal(form.getFormData().x, expected);
				}

				restore({ x: 'b' }, 'b');
				restore({}, 'b');
				restore({ x: 'a' }, 'a');
				restore({ x: undefined });
				restore({ x: 'b' }, 'b');
			});
		}

		for (const value of ['yes', 'on']) {
			a.test(`restore switch ${value} ${timing} registration`, a => {
				const form = new Form();
				const toggle = create(Switch, { name: 'news' });
				if (value !== 'on') toggle.value = value;
				form.append(toggle);
				a.dom.append(form);
				const off = form.getFormData();
				a.ok(Object.hasOwn(off, 'news'));
				a.equal(off.news, undefined);
				toggle.checked = true;
				const on = form.getFormData();
				a.equal(on.news, value);

				function restore(data: typeof on, checked: boolean) {
					if (timing === 'before') toggle.remove();
					form.setFormData(data);
					if (timing === 'before') form.append(toggle);
					a.equal(toggle.checked, checked);
					a.equal(toggle.value, value);
					a.equal(form.getFormData().news, checked ? value : undefined);
				}

				toggle.checked = false;
				restore(on, true);
				restore({}, true);
				restore(off, false);
				toggle.checked = true;
				a.equal(form.getFormData().news, value);
				restore({ news: 'other' }, false);
				toggle.checked = true;
				a.equal(form.getFormData().news, value);
			});

			a.test(`restore checkbox ${value} ${timing} registration`, a => {
				const form = new Form();
				const box = create(Checkbox, { name: 'news', rules: 'required' });
				if (value !== 'on') box.value = value;
				form.append(box);
				a.dom.append(form);
				const off = form.getFormData();
				a.ok(Object.hasOwn(off, 'news'));
				a.equal(off.news, undefined);
				box.checked = true;
				const on = form.getFormData();
				a.equal(on.news, value);

				for (const checked of [true, false]) {
					if (timing === 'before') box.remove();
					box.checked = !checked;
					form.setFormData(checked ? on : off);
					if (timing === 'before') form.append(box);
					a.equal(box.checked, checked);
					a.equal(box.value, value);
					a.equal(form.checkValidity(), checked);
					a.equal(form.getFormData().news, checked ? value : undefined);
				}
				box.checked = true;
				form.setFormData({});
				a.equal(box.checked, true);
				a.equal(form.getFormData().news, value);
			});
		}
	}

	for (const valid of [true, false]) {
		const state = valid ? 'valid' : 'invalid';
		for (const custom of [true, false]) {
			const editor = custom ? 'c-textarea' : 'div > textarea';
			a.testElement(`Enter edits ${editor} with ${state} sibling`, async a => {
				const form = new Form();
				const sibling = create(InputText, {
					rules: 'required',
					value: valid ? 'ok' : '',
				});
				const wrapper = custom ? new TextArea() : document.createElement('div');
				const element = wrapper instanceof TextArea
					? wrapper.inputEl
					: wrapper.appendChild(document.createElement('textarea'));
				form.append(sibling, wrapper);
				a.dom.append(form);
				let submits = 0;
				form.addEventListener('submit', () => submits++);
				await a.action({ type: 'type', element, value: 'abc' });
				await a.action({ type: 'press', element, value: 'Enter' });
				a.equal(element.value, 'abc\n');
				a.equal(document.activeElement, element);
				a.equal(submits, 0);
				a.equal(sibling.touched, false);
				if (wrapper instanceof TextArea) a.equal(wrapper.touched, false);
			});
		}

		a.testElement(`Enter in c-input-text with ${state} sibling`, async a => {
			const form = new Form();
			const sibling = create(InputText, {
				rules: 'required',
				value: valid ? 'ok' : '',
			});
			const input = new InputText();
			const element = input.inputEl;
			form.append(sibling, input);
			a.dom.append(form);
			let submits = 0;
			form.addEventListener('submit', () => submits++);
			element.focus();
			element.dispatchEvent(new KeyboardEvent('keydown', {
				key: 'Enter', bubbles: true, composed: true, isComposing: true,
			}));
			a.equal(document.activeElement, element);
			a.equal(submits, 0);
			a.equal(sibling.touched, false);
			a.equal(input.touched, false);

			element.addEventListener('keydown', ev => ev.preventDefault(), { once: true });
			await a.action({ type: 'press', element, value: 'Enter' });
			a.equal(document.activeElement, element);
			a.equal(submits, 0);
			a.equal(sibling.touched, false);
			a.equal(input.touched, false);

			await a.action({ type: 'press', element, value: 'Enter' });
			a.equal(submits, valid ? 1 : 0);
			a.equal(sibling.touched, true);
			a.equal(document.activeElement, valid ? element : sibling.inputEl);
		});
	}

	a.testElement('Enter validates only the nearest form', async a => {
		const outer = new Form();
		const required = create(InputText, { rules: 'required' });
		const inner = new Form();
		const input = new InputText();
		inner.append(input);
		outer.append(required, inner);
		a.dom.append(outer);
		let submits = 0;
		inner.addEventListener('submit', () => submits++);
		const element = input.inputEl;
		for (let i = 1; i <= 2; i++) {
			await a.action({ type: 'press', element, value: 'Enter' });
			a.equal(submits, i);
			a.equal(document.activeElement, element);
			a.equal(required.touched, false);
		}
	});

	a.testElement('explicit Enter submits the edited value once', async a => {
		const form = new Form();
		const editor = create(TextArea, { name: 'message', value: 'abc\n' });
		const submit = new FormSubmit();
		const button = new Button();
		button.textContent = 'Send';
		submit.append(button);
		form.append(editor, submit);
		a.dom.append(form);
		let submits = 0;
		form.addEventListener('submit', () => submits++);
		await a.action({ type: 'press', element: button, value: 'Enter' });
		a.equal(submits, 1);
		a.equalValues(form.getFormData(), { message: 'abc\n' });
	});

	a.testElement('Enter on a checkbox does not submit', async a => {
		const form = new Form();
		const element = create('input', { type: 'checkbox' });
		form.append(element);
		a.dom.append(form);
		let submits = 0;
		form.addEventListener('submit', () => submits++);
		await a.action({ type: 'press', element, value: 'Enter' });
		a.equal(submits, 0);
	});
});
