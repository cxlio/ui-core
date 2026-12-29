import type { JSONSchema7 as JsonSchema } from 'json-schema';
import { Checkbox } from './checkbox.js';
import { spec, type TestApi } from '@cxl/spec';
import { InputNumber } from './input-number.js';
import { InputText } from './input-text.js';
import { Select } from './select.js';
import { Form } from './form.js';
import { generateForm, SchemaForm } from './schema-form.js';

async function mountSchema(a: TestApi, schema: SchemaForm['schema']) {
	const host = new SchemaForm();
	host.schema = schema;
	a.dom.append(host);
	const root = host.shadowRoot;
	a.assert(root);
	await new Promise<void>(resolve => {
		const observer = new MutationObserver(() => {
			if (root.querySelector('c-form')) {
				observer.disconnect();
				resolve();
			}
		});
		observer.observe(root, { childList: true });
	});
	const form = root.querySelector('c-form');
	a.assert(form instanceof Form);
	return form;
}

async function mountForm(a: TestApi, mode: string, schema: JsonSchema) {
	if (mode === 'generateForm') {
		const form = await generateForm(schema);
		a.dom.append(form);
		return form;
	}
	return mountSchema(a, mode === 'object schema input' ? schema : JSON.stringify(schema));
}

function submissionAttempt(a: TestApi, form: Form, field: string) {
	const submitted: unknown[] = [];
	form.addEventListener('submit', () => submitted.push(form.getFormData()[field]));

	return (valid: boolean, expected?: unknown) => {
		const before = submitted.length;
		a.equal(form.checkValidity(), valid);
		form.submit();
		a.equal(submitted.length, before + Number(valid));
		if (valid) a.equal(submitted[before], expected);
	};
}

function sharedQuantityTests(a: TestApi, key: 'definitions' | '$defs') {
	const directMode = key === 'definitions' ? 'object schema input' : 'JSON schema input';
	for (const [mode, chained] of [
		[directMode, false],
		['generateForm', true],
		['JSON schema input', true],
	] as const) {
		const path = chained ? 'chained' : 'direct';
		a.test(`${mode} validates shared ${path} ${key} fields independently`, async (a: TestApi) => {
			const $ref = `#/${key}/${chained ? 'alias' : 'qty'}`;
			const qty = { type: 'integer', minimum: 1 };
			const form = await mountForm(a, mode, {
				type: 'object',
				[key]: {
					qty: chained ? qty : { ...qty, multipleOf: 1.5, exclusiveMaximum: 9 },
					alias: { $ref: `#/${key}/qty` },
				},
				required: chained ? ['units', 'boxes'] : [],
				properties: { units: { $ref }, boxes: { $ref } },
			});
			const units = form.getElementByName('units');
			const boxes = form.getElementByName('boxes');
			a.assert(units instanceof InputNumber);
			a.assert(boxes instanceof InputNumber);
			a.assert(units !== boxes);
			for (const name of ['units', 'boxes'])
				a.equal([...form.elements].filter(el => el.name === name).length, 1);

			const submitted: ReturnType<Form['getFormData']>[] = [];
			form.addEventListener('submit', () => submitted.push(form.getFormData()));
			const edit = (input: InputNumber, value: number | string) => {
				input.inputEl.value = String(value);
				input.inputEl.dispatchEvent(new Event('input', { bubbles: true }));
			};
			const [unitCount, boxCount] = chained ? [1, 2] : [6, 3];
			edit(boxes, boxCount);
			for (const input of [units, boxes]) {
				for (const value of chained ? ['', 0, 1.5] : [0, 1.5, 2, 9]) {
					edit(input, value);
					a.equal(form.checkValidity(), false);
					form.submit();
					a.equal(submitted.length, 0);
				}
				edit(input, input === units ? unitCount : boxCount);
			}
			a.equal(form.checkValidity(), true);
			form.submit();
			a.equal(submitted.length, 1);
			a.equal(submitted[0]?.units, unitCount);
			a.equal(submitted[0]?.boxes, boxCount);
		});
	}
}

function nestedAliasTests(a: TestApi, key: string) {
	for (const mode of ['generateForm', 'object schema input', 'JSON schema input']) {
		a.test(`${mode} scopes direct and aliased ${key} refs to the property ID`, async (a: TestApi) => {
			const original = window.fetch;
			let requests = 0;
			try {
				window.fetch = async () => {
					requests++;
					return new Response(null, { status: 404 });
				};
				const $ref = `#/${key}/qty`;
				const qty = {
					$id: 'child',
					$ref,
					[key]: { qty: { type: 'integer', minimum: 1 } },
				};
				const alias = { $ref: '#/properties/qty' };
				for (const fields of [{ qty, alias }, { alias, qty }]) {
					const schema = {
						$id: 'https://example.org/root',
						[key]: { qty: { type: 'string' } },
						properties: { ...fields, malformed: { $id: 'http://[', $ref }, root: { $ref } },
					};
					const before = JSON.stringify(schema);
					const form = await mountForm(a, mode, schema);
					a.assert(form.getElementByName('malformed') instanceof InputText);
					a.assert(form.getElementByName('root') instanceof InputText);
					for (const name of ['qty', 'alias']) {
						const input = form.getElementByName(name);
						a.assert(input instanceof InputNumber);
						input.value = 0;
						a.equal(form.checkValidity(), false);
						input.value = 1;
						a.equal(form.checkValidity(), true);
					}
					a.equal(JSON.stringify(schema), before);
					a.equal(requests, 0);
				}
			} finally {
				window.fetch = original;
			}
		});

		a.test(`${mode} recovers nested ${key} aliases after a failed fetch`, async (a: TestApi) => {
			const original = window.fetch;
			let requests = 0;
			try {
				window.fetch = async () => {
					requests++;
					return new Response(null, { status: 404 });
				};
				const missing = { $ref: 'child#/missing' };
				const qty = { $ref: `#/${key}/wrapper/${key}/child/${key}/alias` };
				const child = {
					$id: 'child',
					[key]: {
						alias: { $ref: `#/${key}/qty` },
						qty: { type: 'integer' },
					},
				};
				for (const properties of [{ missing, qty }, { qty, missing }]) {
					const form = await mountForm(a, mode, {
						$id: 'https://example.org/root',
						[key]: { wrapper: { [key]: { child } } },
						properties,
					});
					a.assert(form.getElementByName('qty') instanceof InputNumber);
					a.equal(form.elements.size, 1);
					a.equal(requests, 1);
				}
			} finally {
				window.fetch = original;
			}
		});

		a.test(`${mode} follows local aliases within nested ${key} resources`, async (a: TestApi) => {
			const child = `#/${key}/child`;
			const alias = { $ref: `${child}/${key}/alias` };
			const form = await mountForm(a, mode, {
				$id: 'https://example.org/root',
				[key]: {
					qty: { type: 'string' },
					child: {
						$id: 'child',
						$ref: child,
						[key]: {
							child: { type: 'string' },
							qty: { type: 'integer', minimum: 1 },
							alias: { $ref: `#/${key}/qty` },
							loop: { $ref: `#/${key}/loop` },
						},
					},
				},
				required: ['units'],
				properties: {
					units: alias,
					boxes: alias,
					cycle: { $ref: `${child}/${key}/loop` },
					name: { $ref: child },
				},
			});
			const units = form.getElementByName('units');
			a.assert(units instanceof InputNumber);
			a.assert(form.getElementByName('boxes') instanceof InputNumber);
			a.assert(form.getElementByName('name') instanceof InputText);
			a.equal([...form.elements].length, 3);
			const submit = submissionAttempt(a, form, 'units');
			submit(false);
			units.value = 0;
			submit(false);
			units.value = 1;
			submit(true, 1);
		});
	}
}

function sharedIdTests(a: TestApi, key: string) {
	for (const mode of ['generateForm', 'object schema input']) {
		a.test(`${mode} resolves shared ${key} IDs per root`, async (a: TestApi) => {
			const definition: JsonSchema = { $id: 'quantity', type: 'integer' };
			const original = window.fetch;
			let requests = 0;
			try {
				window.fetch = async () => {
					requests++;
					return new Response(null, { status: 404 });
				};
				for (const root of ['a', 'b', 'frozen']) {
					if (root === 'frozen') Object.freeze(definition);
					const form = await mountForm(a, mode, {
						$id: `https://example.org/${root}/root`,
						[key]: { qty: definition },
						properties: { qty: { $ref: 'quantity' } },
						required: ['qty'],
					});
					a.equal(definition.$id, 'quantity');
					a.equal(requests, 0);
					const qty = form.getElementByName('qty');
					a.assert(qty instanceof InputNumber);
					const attempt = submissionAttempt(a, form, 'qty');
					attempt(false);
					qty.value = 2;
					attempt(true, 2);
				}
			} finally {
				window.fetch = original;
			}
		});
	}
}

function localReferenceTests(a: TestApi, mode: string) {
	function checkQuantity(name: string, schema: JsonSchema, remote?: JsonSchema) {
		a.test(`${mode} ${name}`, async (a: TestApi) => {
			const original = window.fetch;
			let requests = 0;
			try {
				window.fetch = async () => {
					requests++;
					if (remote) return Response.json(remote);
					return new Response(null, { status: 404 });
				};
				const before = JSON.stringify(schema);
				const form = await mountForm(a, mode, schema);
				a.equal(JSON.stringify(schema), before);
				a.equal(requests, remote ? 1 : 0);
				const qty = form.getElementByName('qty');
				const note = form.getElementByName('note');
				a.assert(qty instanceof InputNumber);
				a.assert(note instanceof InputText);
				a.equal(form.elements.size, 2);
				note.value = 'ready';
				const attempt = submissionAttempt(a, form, 'qty');
				attempt(false);
				qty.value = 0;
				attempt(false);
				qty.value = 1.5;
				attempt(false);
				qty.value = 2;
				attempt(true, 2);
				a.equal(form.getFormData().note, 'ready');
			} finally {
				window.fetch = original;
			}
		});
	}

	for (const key of ['definitions', '$defs']) {
		const qty = { $id: 'nested/item', $ref: 'qty' };
		const note = { $ref: 'qty' };
		for (const properties of [{ qty, note }, { note, qty }]) {
			checkQuantity(`scopes relative ${key} refs with ${Object.keys(properties)[0]} first`, {
				$id: 'https://example.org/root',
				[key]: {
					text: { $id: 'qty', type: 'string' },
					count: { $id: 'nested/qty', type: 'integer', minimum: 1 },
				},
				required: ['qty'],
				properties,
			});
		}
		checkQuantity(`preserves absolute ${key} refs and falls back for invalid property IDs`, {
			$id: 'https://example.org/root',
			[key]: {
				text: { $id: 'note', type: 'string' },
				count: { $id: 'qty', type: 'integer', minimum: 1 },
			},
			required: ['qty'],
			properties: {
				qty: { $id: 'nested/item', $ref: 'https://example.org/qty' },
				note: { $id: 'http://[', $ref: 'note' },
			},
		});
		checkQuantity(`skips an invalid unused ${key} ID`, {
			$id: 'https://example.org/root',
			[key]: {
				unused: { $id: 'https://[' },
				qty: { $id: 'quantity', type: 'integer', minimum: 1 },
			},
			required: ['qty'],
			properties: { qty: { $ref: 'quantity' }, note: { type: 'string' } },
		});
		checkQuantity(`skips an invalid fetched ${key} ID`, {
			$id: 'https://example.org/root',
			required: ['qty'],
			properties: { qty: { $ref: 'remote#quantity' }, note: { type: 'string' } },
		}, {
			[key]: {
				unused: { $id: 'https://[' },
				qty: { $id: '#quantity', type: 'integer', minimum: 1 },
			},
		});
		checkQuantity(`resolves a pointer to an invalid ${key} ID`, {
			[key]: { qty: { $id: 'https://[', type: 'integer', minimum: 1 } },
			required: ['qty'],
			properties: { qty: { $ref: `#/${key}/qty` }, note: { type: 'string' } },
		});
		for (const $ref of ['quantity', 'quantity#']) {
			checkQuantity(`resolves ${key} ID quantity# via ${$ref}`, {
				$id: 'https://example.org/root',
				[key]: {
					qty: { $id: 'quantity#', type: 'integer', minimum: 1 },
					note: { $id: 'quantity#note', type: 'string' },
				},
				required: ['qty'],
				properties: { qty: { $ref }, note: { $ref: 'quantity#note' } },
			});
		}
	}

	for (const $ref of ['#/definitions/qty', '#%2Fdefinitions%2Fqty']) {
		checkQuantity(`validates required pointer ${$ref}`, {
			required: ['qty', 'note'],
			definitions: {
				qty: { type: 'integer', minimum: 1 },
				'a%2Fb': { type: 'string' },
			},
			properties: {
				qty: { $ref },
				note: { $ref: '#/definitions/a%252Fb' },
			},
		});
	}

	checkQuantity('skips only an invalid reference URL', {
		required: ['qty'],
		definitions: { qty: { type: 'integer', minimum: 1 } },
		properties: {
			note: { type: 'string' },
			broken: { $ref: 'http://[' },
			qty: { $ref: '#/definitions/qty' },
		},
	});

	a.test(`${mode} skips only malformed pointer fragments`, async (a: TestApi) => {
		const form = await mountForm(a, mode, {
			definitions: { qty: { type: 'integer' } },
			properties: {
				before: { type: 'string' },
				broken: { $ref: '#/definitions/%FF' },
				qty: { $ref: '#%2Fdefinitions%2Fqty' },
			},
		});
		a.assert(form.getElementByName('before') instanceof InputText);
		a.equal(form.getElementByName('broken'), undefined);
		a.assert(form.getElementByName('qty') instanceof InputNumber);
	});
}

function remoteFailureTests(a: TestApi, mode: string) {
	for (const [label, failure] of [
		['text 404', () => new Response('Not found', { status: 404 })],
		['JSON 500', () => Response.json({ type: 'string' }, { status: 500 })],
		['empty 204', () => new Response(null, { status: 204 })],
		['malformed 200', () => new Response('{')],
		['null 200', () => Response.json(null)],
	] as const) {
		a.test(`${mode} remote ${label} skips only failed references and retries next generation`, async (a: TestApi) => {
			const original = window.fetch;
			let requests = 0;
			const schema: JsonSchema = {
				$id: 'https://example.org/root',
				required: ['after'],
				properties: {
					before: { type: 'string' },
					direct: { $ref: 'remote' },
					fragment: { $ref: 'remote#/definitions/qty' },
					after: { type: 'string' },
				},
			};
			try {
				window.fetch = async () => ++requests === 1 ? failure() :
					Response.json({ type: 'string', definitions: { qty: { type: 'integer' } } });
				const form = await mountForm(a, mode, schema);
				a.equal(requests, 1);
				a.equal(form.getElementByName('direct'), undefined);
				a.equal(form.getElementByName('fragment'), undefined);
				const before = form.getElementByName('before');
				const after = form.getElementByName('after');
				a.assert(before instanceof InputText);
				a.assert(after instanceof InputText);
				before.value = 'kept';
				const attempt = submissionAttempt(a, form, 'after');
				attempt(false);
				after.value = 'ready';
				attempt(true, 'ready');
				a.equal(form.getFormData().before, 'kept');

				const recovered = await mountForm(a, mode, schema);
				a.equal(requests, 2);
				a.assert(recovered.getElementByName('direct') instanceof InputText);
				a.assert(recovered.getElementByName('fragment') instanceof InputNumber);
			} finally {
				window.fetch = original;
			}
		});
	}
}

function numericDefaultTests(a: TestApi, mode: string) {
	for (const type of ['number', 'integer'] as const) {
		for (const value of ['12', true]) {
			a.test(`${mode} ignores ${value} as a nonnumeric ${type} default`, async (a: TestApi) => {
				const qty = { type, default: value };
				const schema = {
					required: ['qty'],
					properties: {
						qty,
						optional: { ...qty },
						zero: { type, default: 0 },
						count: { type, default: 5 },
					},
				};
				const form = await mountForm(a, mode, schema);
				const control = form.getElementByName('qty');
				const optional = form.getElementByName('optional');
				a.assert(control instanceof InputNumber);
				a.assert(optional instanceof InputNumber);
				a.equal(control.value, undefined);
				a.equal(control.inputEl.value, '');
				a.equal(optional.value, undefined);
				a.equal(optional.inputEl.value, '');
				a.equal(qty.default, value);
				const attempt = submissionAttempt(a, form, 'qty');
				attempt(false);

				control.inputEl.value = '12';
				control.inputEl.dispatchEvent(new Event('input', { bubbles: true }));
				attempt(true, 12);
				const data = form.getFormData();
				a.equal(data.optional, undefined);
				a.equal(data.zero, 0);
				a.equal(data.count, 5);
			});
		}
	}
}

function conflictingConstTests(a: TestApi, mode: string) {
	for (const field of [
		{ type: 'string' as const, const: 42 },
		{ type: 'number' as const, const: '42' },
		{ type: 'integer' as const, enum: [0, 1], const: false, default: 0 },
	]) {
		a.test(`${mode} blocks ${field.type} with conflicting const`, async (a: TestApi) => {
			const required = field.type === 'string';
			const schema = { required: required ? ['item'] : [], properties: { item: field } };
			const form = await mountForm(a, mode, schema);
			const control = form.getElementByName('item');
			let submissions = 0;
			form.addEventListener('submit', () => submissions++);
			const blocked = () => {
				a.equal(form.checkValidity(), false);
				form.submit();
				a.equal(submissions, 0);
			};

			if (field.enum) {
				a.assert(control instanceof Select);
				a.equal(control.value, 0);
				blocked();
				control.value = 1;
				blocked();
				form.reset();
				a.equal(control.value, 0);
			} else {
				a.equal(form.checkValidity(), !required);
				if (required) {
					a.assert(control instanceof InputText);
					control.value = '42';
				} else {
					a.assert(control instanceof InputNumber);
					control.value = 42;
				}
			}
			blocked();
		});
	}
}

function nullConstTests(a: TestApi, mode: string) {
	for (const field of [
		{ type: 'string' as const },
		{ type: 'number' as const },
		{ type: 'integer' as const, enum: [0, 1] },
		{ enum: ['a', 1] },
	]) {
		for (const constrained of [true, false]) {
			const label = constrained ? 'const: null' : 'no const';
			a.test(`${mode} ${field.type ?? 'untyped enum'} with ${label}`, async (a: TestApi) => {
				const item = constrained ? { ...field, const: null } : field;
				const required = field.type === 'string' ? ['item'] : [];
				const schema = { required, properties: { item } };
				const form = await mountForm(a, mode, schema);
				const control = form.getElementByName('item');
				const submitted: unknown[] = [];
				form.addEventListener('submit', () => submitted.push(form.getFormData().item));
				const attempt = (valid: boolean) => {
					a.equal(form.checkValidity(), valid);
					form.submit();
					a.equal(submitted.length, Number(valid));
				};

				if (field.enum) {
					a.assert(control instanceof Select);
					control.value = field.type === 'integer' ? 1 : 'a';
				} else if (field.type === 'string') {
					a.assert(control instanceof InputText);
					attempt(false);
					control.value = 'null';
				} else {
					a.assert(control instanceof InputNumber);
					control.value = 0;
				}
				attempt(!constrained);
				if (!constrained) a.equal(submitted.pop(), control.value);
				if (control instanceof InputNumber) {
					control.value = undefined;
					attempt(true);
				}
			});
		}
	}
}

function incompatibleDefaultTests(a: TestApi) {
	for (const mode of ['generateForm', 'JSON'])
		for (const value of [null, 42])
			a.test(`${mode} keeps required text with default ${value}`, async (a: TestApi) => {
				const text = { type: 'string' as const, default: value };
				const schema = {
					required: ['name'],
					properties: {
						name: { ...text, title: 'Name', maxLength: 4 },
						optional: text,
						city: { type: 'string' as const, default: 'Paris' },
					},
				};
				const form = await mountForm(a, mode, schema);
				const input = form.getElementByName('name');
				a.assert(input instanceof InputText);
				a.equal([...form.elements].filter(el => el.name === 'name').length, 1);
				a.equal(input.closest('c-field')?.querySelector('c-label')?.textContent, 'Name');
				a.equal(input.value, '');
				a.equal(input.inputEl.value, '');
				a.equal(form.getElementByName('optional'), undefined);

				let submissions = 0;
				form.addEventListener('submit', () => {
					submissions++;
					const data = form.getFormData();
					a.equal(data.name, 'Ada');
					a.equal(data.city, 'Paris');
					a.equal(Object.hasOwn(data, 'optional'), false);
				});
				const edit = (value: string) => {
					input.inputEl.value = value;
					input.inputEl.dispatchEvent(new Event('input', { bubbles: true }));
				};

				a.equal(form.checkValidity(), false);
				form.submit();
				a.equal(submissions, 0);
				edit('Alice');
				a.equal(form.checkValidity(), false);
				form.submit();
				a.equal(submissions, 0);
				edit('Ada');
				a.equal(form.checkValidity(), true);
				form.submit();
				a.equal(submissions, 1);
			});
}

export default spec('schema-form', a => {
	a.test('required quantity blocks submission until present', async (a: TestApi) => {
		const form = await generateForm({
			required: ['qty'],
			properties: {
				qty: { type: 'integer', minimum: 0, multipleOf: 0.5 },
				note: { type: 'string' },
			},
		});
		a.dom.append(form);
		const input = form.getElementByName('qty');
		a.assert(input instanceof InputNumber);
		const submitted: unknown[] = [];
		form.addEventListener('submit', () => submitted.push(form.getFormData().qty));
		const edit = (value: string) => {
			input.inputEl.value = value;
			input.inputEl.dispatchEvent(new Event('input', { bubbles: true }));
		};

		a.equal(form.checkValidity(), false);
		form.submit();
		a.equal(submitted.length, 0);
		edit('0');
		a.equal(form.checkValidity(), true);
		form.submit();
		a.equal(submitted.length, 1);
		a.equal(submitted[0], 0);

		for (const value of ['', '1.5', '1.0000000000000001', '-1']) {
			edit(value);
			a.equal(form.checkValidity(), false);
			form.submit();
			a.equal(submitted.length, 1);
		}
	});

	a.test('required text and enum must both have values', async (a: TestApi) => {
		const form = await generateForm({
			required: ['name', 'role'],
			properties: {
				name: { type: 'string' },
				role: { type: 'string', enum: ['admin', 'user'] },
			},
		});
		a.dom.append(form);
		const name = form.getElementByName('name');
		const role = form.getElementByName('role');
		a.assert(name instanceof InputText);
		a.assert(role instanceof Select);
		name.value = 'Ada';
		a.equal(form.checkValidity(), false);
		role.value = 'user';
		a.equal(form.checkValidity(), true);
		name.value = '';
		a.equal(form.checkValidity(), false);
	});

	for (const type of ['integer', 'number'] as const) {
		a.test(`${type} enum validates selections before submission`, async (a: TestApi) => {
			const required = type === 'integer';
			const qty = {
				type,
				enum: [0, 0.3, 0.31, 4, 5],
				multipleOf: 0.1,
				exclusiveMinimum: 0,
				exclusiveMaximum: 5,
			};
			const form = required
				? await generateForm({ required: ['qty'], properties: { qty } })
				: await mountSchema(a, JSON.stringify({ properties: { qty } }));
			if (required) a.dom.append(form);
			const select = form.getElementByName('qty');
			a.assert(select instanceof Select);
			const submitted: unknown[] = [];
			form.addEventListener('submit', () => submitted.push(form.getFormData().qty));

			a.equal(form.checkValidity(), !required);
			for (const value of [0, 0.31, 5, 0.3, 4]) {
				select.value = value;
				const valid = value === 4 || (value === 0.3 && type === 'number');
				a.equal(form.checkValidity(), valid);
				form.submit();
				a.equal(submitted.length, valid ? 1 : 0);
				if (valid) a.equal(submitted.pop(), value);
			}
		});
	}

	a.test('numeric enum validates its selected default and reset', async (a: TestApi) => {
		const form = await mountSchema(a, {
			definitions: {
				qty: { type: 'number', enum: [4, 5], default: 5, exclusiveMaximum: 5 },
			},
			properties: { qty: { $ref: '#/definitions/qty' } },
		});
		const select = form.getElementByName('qty');
		a.assert(select instanceof Select);
		const submitted: unknown[] = [];
		form.addEventListener('submit', () => submitted.push(form.getFormData().qty));

		a.equal(select.value, 5);
		a.equal(form.checkValidity(), false);
		form.submit();
		a.equal(submitted.length, 0);
		select.value = 4;
		form.submit();
		a.equal(submitted.pop(), 4);
		form.reset();
		a.equal(select.value, 5);
		a.equal(form.checkValidity(), false);
	});

	a.test('an empty required list leaves fields optional', async (a: TestApi) => {
		const form = await generateForm({
			required: [],
			properties: {
				qty: { type: 'number' },
				name: { type: 'string', required: [] },
			},
		});
		a.dom.append(form);
		a.equal(form.checkValidity(), true);
	});

	for (const mode of ['generateForm', 'JSON schema input', 'object schema input']) {
		remoteFailureTests(a, mode);

		localReferenceTests(a, mode);

		a.test(`${mode} rejects fractions rounded to a number const`, async (a: TestApi) => {
			const schema = { properties: { qty: { type: 'number' as const, const: 1 } } };
			const form = await mountForm(a, mode, schema);
			const control = form.getElementByName('qty');
			a.assert(control instanceof InputNumber);
			const input = control.inputEl;
			const submitted: unknown[] = [];
			form.addEventListener('submit', () => submitted.push(form.getFormData().qty));

			for (const [text, valid] of [
				['0.99999999999999999', false],
				['1.0', true],
				['1.0000000000000001', false],
				['10e-1', true],
			] as const) {
				input.focus();
				input.value = text;
				input.dispatchEvent(new Event('input', { bubbles: true }));
				input.dispatchEvent(new Event('change', { bubbles: true }));
				input.blur();
				a.equal(form.checkValidity(), valid);
				if (!valid) a.equal(input.value, text);
				form.submit();
				a.equal(submitted.length, valid ? 1 : 0);
				if (valid) a.equal(submitted.pop(), 1);
			}
		});

		conflictingConstTests(a, mode);
		nullConstTests(a, mode);
		numericDefaultTests(a, mode);

		for (const qty of [
			{ type: 'integer' as const, const: 1 },
			{ type: 'number' as const, const: 0 },
			{ type: 'number' as const, const: 2.5 },
			{ type: 'number' as const, const: 42 },
			{ type: 'number' as const, const: 1.5, enum: [1.5, 2], default: 2 },
		]) {
			a.test(`${mode} validates numeric const ${qty.const}`, async (a: TestApi) => {
				const required = qty.type === 'integer';
				const schema = { required: required ? ['qty'] : [], properties: { qty } };
				const form = await mountForm(a, mode, schema);
				const control = form.getElementByName('qty');
				a.assert(control instanceof InputNumber || control instanceof Select);
				const submitted: unknown[] = [];
				form.addEventListener('submit', () => submitted.push(form.getFormData().qty));

				if (control instanceof InputNumber) {
					a.equal(control.inputEl.value, '');
					a.equal(form.checkValidity(), !required);
					control.value = required ? 2 : 0.5;
				} else a.equal(control.value, 2);
				a.equal(form.checkValidity(), false);
				form.submit();
				a.equal(submitted.length, 0);

				control.value = qty.const;
				a.equal(form.checkValidity(), true);
				form.submit();
				a.equal(submitted.length, 1);
				a.equal(submitted.pop(), qty.const);

				if (control instanceof Select) {
					form.reset();
					a.equal(control.value, 2);
					a.equal(form.checkValidity(), false);
					form.submit();
					a.equal(submitted.length, 0);
				}
			});
		}

		for (const [label, constraints, required, mismatches] of [
			['required text', { const: 'DELETE' }, true, ['delete', 'DELETE ']],
			['optional text', { const: 'A' }, false, ['B']],
			['enum', { const: 'A', enum: ['A', 'B'] as string[], default: 'B' }, false, []],
		] as const) {
			a.test(`${mode} validates string const on ${label}`, async (a: TestApi) => {
				const text = { type: 'string' as const, ...constraints };
				const schema = { required: required ? ['text'] : [], properties: { text } };
				const form = await mountForm(a, mode, schema);
				const control = form.getElementByName('text');
				a.assert(control instanceof InputText || control instanceof Select);
				const submitted: unknown[] = [];
				form.addEventListener('submit', () => submitted.push(form.getFormData().text));
				const reject = () => {
					a.equal(form.checkValidity(), false);
					form.submit();
					a.equal(submitted.length, 0);
				};

				if (label === 'enum') {
					a.equal(control.value, 'B');
					reject();
				} else {
					a.equal(control.value, '');
					a.equal(form.checkValidity(), !required);
					for (const value of mismatches) {
						control.value = value;
						reject();
					}
				}
				control.value = text.const;
				a.equal(form.checkValidity(), true);
				form.submit();
				a.equal(submitted.length, 1);
				a.equal(submitted.pop(), text.const);
				if (label === 'enum') {
					form.reset();
					a.equal(control.value, 'B');
					reject();
				}
			});
		}
	}

	for (const mode of ['generateForm', 'JSON schema input']) {
		(['number', 'string', undefined] as const).forEach(type => {
			a.test(`${mode} mixed enum with ${type} type`, async (a: TestApi) => {
				const required = type === 'number';
				const schema = {
					required: required ? ['choice'] : [],
					properties: { choice: { type, enum: [2, '2'] } },
				};
				const form = await mountForm(a, mode, schema);
				const select = form.getElementByName('choice');
				a.assert(select instanceof Select);
				const submitted: unknown[] = [];
				form.addEventListener('submit', () => submitted.push(form.getFormData().choice));

				a.equal(form.checkValidity(), !required);
				for (const value of type === 'number' ? ['2', 2] : [2, '2']) {
					select.value = value;
					const valid = type === undefined || typeof value === type;
					a.equal(form.checkValidity(), valid);
					form.submit();
					a.equal(submitted.length, valid ? 1 : 0);
					if (valid) a.equal(submitted.pop(), value);
				}
			});
		});

		for (const [expected, invalid, required] of [
			['approved', ['draft'], true],
			[0, [1, '0'], false],
			[false, [true, 'false'], false],
		] as const) {
			a.test(`${mode} validates untyped enum const ${expected}`, async (a: TestApi) => {
				const schema = {
					required: required ? ['status'] : [],
					properties: { status: { enum: [...invalid, expected], const: expected } },
				};
				const form = await mountForm(a, mode, schema);
				const select = form.getElementByName('status');
				a.assert(select instanceof Select);
				const submitted: unknown[] = [];
				form.addEventListener('submit', () => submitted.push(form.getFormData().status));

				a.equal(form.checkValidity(), !required);
				if (required) {
					form.submit();
					a.equal(submitted.length, 0);
				}
				for (const value of invalid) {
					select.value = value;
					a.equal(form.checkValidity(), false);
					form.submit();
					a.equal(submitted.length, 0);
				}
				select.value = expected;
				a.equal(form.checkValidity(), true);
				form.submit();
				a.equal(submitted.length, 1);
				a.equal(submitted[0], expected);
			});
		}

		[
			{
				label: 'numeric limits',
				choice: {
					enum: ['auto', true, '9', 0, 1, 2, 3, 4, 6, 7],
					minimum: 2, maximum: 6, exclusiveMaximum: 6, multipleOf: 2,
				},
				accepted: ['auto', true, '9', 2, 4],
			},
			{
				label: 'exclusive minimum and inclusive maximum',
				choice: { enum: [1, 2, 3, 'auto'], exclusiveMinimum: 1, maximum: 2 },
				accepted: [2, 'auto'],
			},
		].forEach(({ label, choice, accepted }) => {
			for (const required of [false, true]) {
				const presence = required ? 'required' : 'optional';
				a.test(`${mode} ${presence} untyped enum ${label}`, async (a: TestApi) => {
					const schema = { required: required ? ['choice'] : [], properties: { choice } };
					const form = await mountForm(a, mode, schema);
					const select = form.getElementByName('choice');
					a.assert(select instanceof Select);
					const attempt = submissionAttempt(a, form, 'choice');

					for (const value of [...choice.enum, undefined, 2]) {
						select.value = value;
						const valid = value === undefined ? !required : accepted.some(option => option === value);
						attempt(valid, value);
					}
				});
			}
		});

		(['string', undefined] as const).forEach(type => {
			for (const required of [false, true]) {
				const label = required ? 'required' : 'optional';
				a.test(`${mode} ${label} ${type ?? 'untyped'} mixed enum length limits`, async (a: TestApi) => {
					const choice = { type, enum: [0, 2, true, 'A', '😀a', 'ABC'], minLength: 2, maxLength: 2 };
					const schema = { required: required ? ['choice'] : [], properties: { choice } };
					const form = await mountForm(a, mode, schema);
					const select = form.getElementByName('choice');
					a.assert(select instanceof Select);
					const attempt = submissionAttempt(a, form, 'choice');

					for (const value of [...choice.enum, undefined, '😀a']) {
						select.value = value;
						const valid = value === undefined ? !required
							: typeof value === 'string' ? value === '😀a' : type === undefined;
						attempt(valid, value);
					}
				});
			}

			for (const variant of ['optional', 'required', 'mixed']) {
				const label = type ?? 'untyped';
				a.test(`${mode} ${variant} ${label} enum with Unicode pattern`, async (a: TestApi) => {
					const required = variant === 'required';
					const options = variant === 'mixed' ? ['A1', '李', 2] : ['A1', '李'];
					const schema = {
						required: required ? ['text'] : [],
						properties: { text: { type, enum: options, pattern: '^\\p{L}+$' } },
					};
					const form = await mountForm(a, mode, schema);
					const select = form.getElementByName('text');
					a.assert(select instanceof Select);
					const attempt = submissionAttempt(a, form, 'text');

					attempt(!required);
					select.value = 'A1';
					attempt(false);
					select.value = '李';
					attempt(true, '李');
					select.value = undefined;
					attempt(!required);
					if (variant === 'mixed') {
						select.value = 2;
						attempt(type === undefined, 2);
					}
				});
			}
		});

		[undefined, ['A', 'ABC', '01', '99']].forEach(options => {
			a.test(`${mode} numeric bounds ignore string ${options ? 'select' : 'input'}`, async (a: TestApi) => {
				const bounds = { minimum: 2, maximum: 6 };
				const schema = {
					required: ['code', 'qty'],
					properties: {
						code: { type: 'string' as const, enum: options, minLength: 2, ...bounds },
						qty: { type: 'number' as const, ...bounds },
					},
				};
				const form = await mountForm(a, mode, schema);
				const code = form.getElementByName('code');
				const qty = form.getElementByName('qty');
				a.assert(code instanceof InputText || code instanceof Select);
				a.assert(qty instanceof InputNumber);
				const attempt = submissionAttempt(a, form, 'code');

				qty.value = 2;
				attempt(false);
				code.value = 'A';
				attempt(false);
				for (const value of ['ABC', '01', '99']) {
					code.value = value;
					a.equal(code.value, value);
					attempt(true, value);
				}
				for (const value of [1, 7, 6]) {
					qty.value = value;
					attempt(value === 6, '99');
				}
			});
		});

		for (const [constraints, invalid, valid, optional = false] of [
			[{ maxLength: 1 }, '😀a', '😀'],
			[{ minLength: 2 }, '😀', '😀a'],
			[{ maxLength: 0 }, 'a', '', true],
			[{ pattern: '^\\p{L}+$' }, 'A1', 'Élodie', true],
			[{ pattern: '^\\p{L}+$' }, 'A1', '李'],
			[{ pattern: '^.$', maxLength: 1 }, '😀a', '😀'],
			[{ pattern: 'abc' }, 'xyz', '1abc2'],
			[{ pattern: '^\\q$' }, 'a', 'q'],
		] as const) {
			a.test(`${mode} validates ${JSON.stringify(constraints)} with ${valid}`, async (a: TestApi) => {
				const field = { type: 'string' as const, ...constraints };
				const required = optional ? [] : ['text'];
				const schema = mode === 'generateForm'
					? { required, properties: { text: field } }
					: {
						required,
						definitions: { field },
						properties: { text: { $ref: '#/definitions/field' } },
					};
				const form = await mountForm(a, mode, schema);
				const input = form.getElementByName('text');
				a.assert(input instanceof InputText);
				const submitted: unknown[] = [];
				form.addEventListener('submit', () => submitted.push(form.getFormData().text));
				const edit = (value: string) => {
					input.inputEl.value = value;
					input.inputEl.dispatchEvent(new Event('input', { bubbles: true }));
				};

				a.equal(form.checkValidity(), optional);
				edit(invalid);
				a.equal(form.checkValidity(), false);
				form.submit();
				a.equal(submitted.length, 0);
				edit(valid);
				a.equal(form.checkValidity(), true);
				form.submit();
				a.equal(submitted.length, 1);
				a.equal(submitted[0], valid);
			});
		}

		for (const { constraints, validStates, required } of [
			{ constraints: { enum: [true] }, validStates: [true] },
			{ constraints: { enum: [false] }, validStates: [false] },
			{ constraints: { enum: [true, false] }, validStates: [true, false] },
			{ constraints: {}, validStates: [true, false], required: true },
			{ constraints: { const: true }, validStates: [true], required: true },
			{ constraints: { const: false }, validStates: [false] },
			{ constraints: { const: true, enum: [false] }, validStates: [] as boolean[] },
		]) {
			const label = JSON.stringify({ ...constraints, required });
			a.test(`${mode} validates boolean ${label}`, async (a: TestApi) => {
				const schema = {
					definitions: { flag: { type: 'boolean' as const, ...constraints } },
					properties: { consent: { $ref: '#/definitions/flag' } },
					required: required ? ['consent'] : [],
				};
				const form = await mountForm(a, mode, schema);
				const checkbox = form.getElementByName('consent');
				a.assert(checkbox instanceof Checkbox);
				const submitted: unknown[] = [];
				form.addEventListener('submit', () => submitted.push(form.getFormData().consent));

				function check(checked: boolean) {
					const valid = validStates.includes(checked);
					a.equal(form.checkValidity(), valid);
					form.submit();
					a.equal(submitted.length, valid ? 1 : 0);
					if (valid) a.equal(submitted.pop(), checked);
				}

				check(false);
				checkbox.click();
				check(true);
				checkbox.click();
				check(false);
				checkbox.click();
				form.reset();
				a.equal(checkbox.checked, false);
				check(false);
			});
		}

		a.test(`${mode} submits boolean defaults, edits and resets`, async (a: TestApi) => {
			const schema = {
				definitions: { flag: { type: 'boolean' as const, default: true } },
				properties: {
					alerts: { $ref: '#/definitions/flag' },
					news: { type: 'boolean' as const, default: false },
					tips: { type: 'boolean' as const },
				},
			};
			const form = await mountForm(a, mode, schema);
			function checkbox(name: string) {
				const input = form.getElementByName(name);
				a.assert(input instanceof Checkbox);
				return input;
			}
			const submitted: ReturnType<Form['getFormData']>[] = [];
			form.addEventListener('submit', () => submitted.push(form.getFormData()));
			function check(alerts: boolean, news: boolean, tips: boolean) {
				const expected = { alerts, news, tips };
				form.submit();
				a.equal(submitted.length, 1);
				const data = submitted.pop();
				a.assert(data);
				const json: typeof data = JSON.parse(JSON.stringify(data));
				for (const [name, value] of Object.entries(expected)) {
					a.equal(checkbox(name).checked, value);
					a.equal(data[name], value);
					a.equal(json[name], value);
				}
			}
			check(true, false, false);
			checkbox('alerts').click();
			check(false, false, false);
			checkbox('news').click();
			checkbox('tips').click();
			check(false, true, true);
			form.reset();
			check(true, false, false);
		});
	}

	for (const key of ['definitions', '$defs'] as const) {
		sharedIdTests(a, key);

		sharedQuantityTests(a, key);
		nestedAliasTests(a, key);
	}

	a.test('broken and cyclic local aliases leave siblings usable', async (a: TestApi) => {
		const original = window.fetch;
		const requests: string[] = [];
		try {
			window.fetch = async url => {
				requests.push(String(url));
				throw new Error('Unexpected fetch');
			};
			const form = await generateForm({
				definitions: {
					self: { $ref: '#/definitions/self' },
					left: { $ref: '#/definitions/right' },
					right: { $ref: '#/definitions/left' },
					broken: { $ref: '#/definitions/missing' },
				},
				properties: {
					self: { $ref: '#/definitions/self' },
					cycle: { $ref: '#/definitions/left' },
					missing: { $ref: '#/definitions/broken' },
					name: { type: 'string' },
				},
				required: ['name'],
			});
			a.dom.append(form);
			a.equal(requests.length, 0);
			a.equal([...form.elements].length, 1);
			const name = form.getElementByName('name');
			a.assert(name instanceof InputText);
			name.value = 'Ada';
			a.equal(form.checkValidity(), true);
			a.equal(form.getFormData().name, 'Ada');
		} finally {
			window.fetch = original;
		}
	});

	a.test('ID and remote references survive missing siblings', async (a: TestApi) => {
		const original = window.fetch;
		const requests: string[] = [];
		try {
			window.fetch = async url => {
				requests.push(String(url));
				if (String(url) === 'https://example.org/remote')
					return Response.json({ type: 'string' });
				throw new Error('Unavailable');
			};
			const form = await generateForm({
				$id: 'https://example.org/root',
				definitions: { qty: { $id: 'quantity', type: 'integer' } },
				properties: {
					missing: { $ref: '#/definitions/unknown' },
					offline: { $ref: 'offline' },
					offlineFragment: { $ref: 'offline#/definitions/qty' },
					units: { $ref: 'quantity' },
					first: { $ref: 'remote' },
					second: { $ref: 'remote' },
				},
			});
			a.dom.append(form);
			a.equal(requests.join(','), 'https://example.org/offline,https://example.org/remote');
			a.equal([...form.elements].length, 3);
			a.assert(form.getElementByName('units') instanceof InputNumber);
			const first = form.getElementByName('first');
			const second = form.getElementByName('second');
			a.assert(first instanceof InputText);
			a.assert(second instanceof InputText);
			a.assert(first !== second);
			a.equal(form.checkValidity(), true);
		} finally {
			window.fetch = original;
		}
	});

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

	incompatibleDefaultTests(a);

	a.test('ignores unusable multipleOf without coercion', async (a: TestApi) => {
		const form = await mountSchema(a, JSON.stringify({
			properties: { qty: { type: 'number', multipleOf: { toString: null } } },
		}));
		const input = form.getElementByName('qty');
		a.assert(input instanceof InputNumber);
		input.value = 7;
		a.equal(form.checkValidity(), true);
	});

	a.test('required referenced integer must exceed zero', async (a: TestApi) => {
		const form = await mountSchema(a, JSON.stringify({
			required: ['qty'],
			definitions: { quantity: { type: 'integer', exclusiveMinimum: 0 } },
			properties: { qty: { $ref: '#/definitions/quantity' } },
		}));
		const input = form.getElementByName('qty');
		a.assert(input instanceof InputNumber);
		const submitted: unknown[] = [];
		form.addEventListener('submit', () => submitted.push(form.getFormData().qty));

		for (const value of ['', '-1', '0', '0.5', '1.0000000000000001', '1']) {
			input.inputEl.value = value;
			input.inputEl.dispatchEvent(new Event('input', { bubbles: true }));
			a.equal(form.checkValidity(), value === '1');
			form.submit();
			a.equal(submitted.length, value === '1' ? 1 : 0);
		}
		a.equal(submitted[0], 1);
	});

	for (const type of ['number', 'integer'] as const) {
		for (const [bounds, invalid, valid] of [
			[{ minimum: 1, multipleOf: 6 }, [7, 0], [6, 12]],
			[
				{ multipleOf: 0.1 },
				type === 'integer' ? [0.3, 0.31] : [0.31, 0.30000000000000004],
				type === 'integer' ? [0, 1] : [0, 0.3, -0.3],
			],
			[{ multipleOf: 2e-7 }, [3e-7], type === 'integer' ? [1] : [6e-7]],
			[{ exclusiveMaximum: 0 }, [0, 0.25], type === 'integer' ? [-1] : [-0.25]],
			[
				{ minimum: 1, exclusiveMaximum: 2 },
				[0, 2],
				type === 'integer' ? [1] : [1, 1.5],
			],
			[{ exclusiveMinimum: -1 }, [-2, -1], [0]],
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
				form.submit();
				a.equal(submitted.length, 1);
				a.equal(submitted.pop(), undefined);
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
