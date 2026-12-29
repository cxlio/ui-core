import { spec, type TestApi } from '@cxl/spec';
import { InputNumber } from './input-number.js';
import { InputText } from './input-text.js';
import { Select } from './select.js';
import { generateForm } from './schema-form.js';

export default spec('schema-form', a => {
	a.test('string without a default registers and validates', async (a: TestApi) => {
		const form = await generateForm({
			properties: {
				name: { type: 'string', title: 'Name', maxLength: 4 },
				city: { type: 'string', default: 'Paris' },
				role: { type: 'string', enum: ['admin', 'user'] },
			},
		});
		a.dom.append(form);
		const input = form.getElementByName('name');
		a.assert(input instanceof InputText);
		a.equal([...form.elements].filter(el => el.name === 'name').length, 1);
		a.equal(input.closest('c-field')?.querySelector('c-label')?.textContent, 'Name');
		a.equal(input.value, '');
		a.equal(form.getFormData().name, '');
		a.equal(form.getFormData().city, 'Paris');
		a.assert(form.getElementByName('role') instanceof Select);

		const submitted: unknown[] = [];
		form.addEventListener('submit', () => submitted.push(form.getFormData().name));
		const edit = (value: string) => {
			input.inputEl.value = value;
			input.inputEl.dispatchEvent(new Event('input', { bubbles: true }));
		};

		edit('Alice');
		a.equal(form.checkValidity(), false);
		form.submit();
		a.equal(submitted.length, 0);

		edit('Ada');
		a.equal(form.checkValidity(), true);
		form.submit();
		a.equal(submitted.length, 1);
		a.equal(submitted[0], 'Ada');
	});

	for (const type of ['number', 'integer'] as const) {
		for (const [bounds, invalid, valid] of [
			[{ minimum: 5, maximum: 10 }, [4, 11], [7, 5, 10]],
			[{ minimum: 0 }, [-1], [0]],
			[{ maximum: 0 }, [1], [0]],
			[
				{ minimum: 0, maximum: 10 },
				type === 'integer' ? [11, 2.5] : [11],
				type === 'integer' ? [2, 0, 10] : [2.5],
			],
			[
				{},
				type === 'integer' ? [-1.5] : [],
				type === 'integer' ? [-1] : [-1.5],
			],
		] as const) {
			a.test(`generated ${type} honors ${JSON.stringify(bounds)}`, async (a: TestApi) => {
				const form = await generateForm({
					properties: { qty: { type, ...bounds } },
				});
				a.dom.append(form);
				const input = form.getElementByName('qty');
				a.assert(input instanceof InputNumber);
				const submitted: unknown[] = [];
				form.addEventListener('submit', () => submitted.push(form.getFormData().qty));

				const edit = (value: number) => {
					input.inputEl.value = String(value);
					input.inputEl.dispatchEvent(new Event('input', { bubbles: true }));
				};

				a.equal(form.checkValidity(), true);
				for (const value of invalid) {
					edit(value);
					a.equal(form.checkValidity(), false);
					form.submit();
					a.equal(submitted.length, 0);
				}
				for (const value of valid) {
					edit(value);
					a.equal(form.checkValidity(), true);
					form.submit();
					a.equal(submitted.length, 1);
					a.equal(submitted.pop(), value);
				}
			});
		}
	}
});
