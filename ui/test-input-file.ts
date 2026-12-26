import { spec } from '@cxl/spec';
import { Form, InputFile, create } from './index.js';

function pick(input: InputFile, name = 'report.txt') {
	const transfer = new DataTransfer();
	transfer.items.add(new File(['report'], name, { type: 'text/plain' }));
	input.inputEl.files = transfer.files;
	input.inputEl.dispatchEvent(new Event('change'));
}

export default spec('input-file', a => {
	a.test('required files block submission after clearing until replaced', a => {
		const form = document.createElement('form');
		const input = create(InputFile, { name: 'doc', rules: 'required' });
		form.append(input);
		a.dom.append(form);
		let submits = 0;
		form.onsubmit = ev => {
			ev.preventDefault();
			submits++;
		};

		function check(name?: string) {
			const valid = !!name;
			a.equal(input.invalid, !valid);
			a.equal(input.checkValidity(), valid);
			a.equal(form.checkValidity(), valid);
			const files = new FormData(form).getAll('doc');
			a.equalValues(
				files.map(file => file instanceof File ? file.name : null),
				name ? [name] : [],
			);
			const before = submits;
			form.requestSubmit();
			a.equal(submits - before, valid ? 1 : 0);
		}

		check();
		pick(input);
		check('report.txt');
		input.value = [];
		check();
		pick(input);
		check('report.txt');
		input.inputEl.files = new DataTransfer().files;
		for (const type of ['input', 'change']) {
			input.inputEl.dispatchEvent(new Event(type));
			check();
		}
		const dataTransfer = new DataTransfer();
		dataTransfer.items.add(new File(['new'], 'new.txt'));
		input.dispatchEvent(new DragEvent('drop', { dataTransfer }));
		check('new.txt');
	});

	a.test('optional files remain valid when cleared', a => {
		const input = new InputFile();
		a.dom.append(input);
		input.value = [];
		a.equal(input.checkValidity(), true);
	});

	a.test('syncs multiple with the native picker', a => {
		const single = new InputFile();
		const input = new InputFile();
		input.setAttribute('multiple', '');
		a.dom.append(single, input);
		a.equal(single.inputEl.multiple, false);
		const picker = input.inputEl;
		a.equal(picker.multiple, true);
		input.removeAttribute('multiple');
		a.equal(picker.multiple, false);
		input.setAttribute('multiple', 'multiple');
		a.equal(input.multiple, true);
		a.equal(picker.multiple, true);
		input.multiple = false;
		a.equal(picker.multiple, false);
		input.multiple = true;
		a.equal(picker.multiple, true);
		a.equal(input.inputEl, picker);
	});

	a.test('updates selection and form data before picker and drop events', a => {
		const form = document.createElement('form');
		const input = create(InputFile, { name: 'doc' });
		form.append(input);
		a.dom.append(form);

		const events: string[] = [];
		let expected: string[] = [];
		let native: string[] = [];
		function check(reset = false) {
			a.equal(input.inputValue, input.inputEl.value);
			a.equalValues(
				Array.from(input.inputEl.files ?? [], file => file.name),
				native,
			);
			if (!native.length) a.equal(input.inputValue, '');
			if (reset) a.equal(input.value, undefined);
			else a.equalValues(input.value?.map(file => file.name), expected);
			const files = new FormData(form).getAll('doc');
			a.equalValues(
				files.map(file => file instanceof File ? file.name : null),
				expected,
			);
		}
		function record(ev: Event) {
			events.push(ev.type);
			a.equal(ev.target, input);
			check();
		}
		form.addEventListener('input', record);
		form.addEventListener('change', record);

		function drop(names: string[]) {
			expected = names;
			native = [];
			const dataTransfer = new DataTransfer();
			for (const name of names) dataTransfer.items.add(new File([name], name));
			input.dispatchEvent(new DragEvent('drop', { dataTransfer }));
			a.equalValues(events.splice(0), ['input', 'change']);
		}
		drop(['a']);
		drop(['c', 'b']);
		input.value = [new File(['d'], 'd')];
		form.reset();
		a.equalValues(events, []);

		function select(names: string[], types = ['input', 'change']) {
			expected = native = names;
			const transfer = new DataTransfer();
			for (const name of names) transfer.items.add(new File([name], name));
			input.inputEl.files = transfer.files;
			for (const type of types) {
				input.inputEl.dispatchEvent(new Event(type, { bubbles: true }));
				a.equalValues(events.splice(0), [type]);
			}
		}
		select(['a']);
		drop(['b']);
		select(['a']);
		native = [];
		expected = ['b'];
		input.value = [new File(['b'], 'b')];
		check();
		a.equalValues(events, []);
		select(['a']);
		expected = native = [];
		input.value = [];
		check();
		a.equalValues(events, []);
		select(['a']);
		expected = native = [];
		form.reset();
		check(true);
		a.equalValues(events, []);
		select(['b']);
		select([]);
		select(['c'], ['change']);
		input.multiple = true;
		select(['b', 'a']);
	});

	a.test('submits picker files and tracks name, disabled and reset', async a => {
		const form = document.createElement('form');
		const input = create(InputFile, { name: 'doc' });
		form.append(input);
		a.dom.append(form);
		const keys = () => [...new FormData(form).keys()];
		pick(input);
		a.equalValues(keys(), ['doc']);
		const file = new FormData(form).get('doc');
		a.ok(file instanceof File);
		if (file instanceof File) {
			a.equal(file.name, 'report.txt');
			a.equal(file.type, 'text/plain');
			a.equal(await file.text(), 'report');
		}

		input.name = 'attachment';
		a.equalValues(keys(), ['attachment']);
		input.disabled = true;
		a.equalValues(keys(), []);
		input.disabled = false;
		a.equalValues(keys(), ['attachment']);
		input.removeAttribute('name');
		a.equalValues(keys(), []);
		input.name = 'doc';
		a.equalValues(keys(), ['doc']);
		input.value = [];
		a.equalValues(keys(), []);
		a.equal(input.inputEl.files?.length, 0);
		pick(input);
		a.equalValues(keys(), ['doc']);
		form.reset();
		a.equalValues(keys(), []);
		a.equal(input.inputEl.files?.length, 0);
	});

	a.test('blocks picker activation and drops only while disabled', async a => {
		const form = document.createElement('form');
		const input = create(InputFile, { name: 'doc' });
		const trigger = document.createElement('button');
		trigger.type = 'button';
		input.append(trigger);
		form.append(input);
		a.dom.append(form);

		let clicks = 0;
		input.inputEl.addEventListener('click', ev => {
			ev.preventDefault();
			clicks++;
		});
		function drop() {
			const dataTransfer = new DataTransfer();
			dataTransfer.items.add(new File(['replacement'], 'b.txt'));
			const options = { bubbles: true, dataTransfer };
			trigger.dispatchEvent(new DragEvent('dragenter', options));
			a.ok(input.hasAttribute('dragover'));
			trigger.dispatchEvent(new DragEvent('drop', options));
			a.ok(!input.hasAttribute('dragover'));
		}
		async function check(name: string, contents: string) {
			a.equalValues(input.value?.map(file => file.name), [name]);
			const files = new FormData(form).getAll('doc');
			a.equal(files.length, 1);
			const file = files[0];
			a.ok(file instanceof File);
			if (file instanceof File) {
				a.equal(file.name, name);
				a.equal(await file.text(), contents);
			}
		}

		input.disabled = true;
		drop();
		a.equal(input.value, undefined);
		input.disabled = false;
		a.ok(!new FormData(form).has('doc'));

		pick(input, 'a.txt');
		const picked = input.value;
		const events: string[] = [];
		input.addEventListener('input', ev => events.push(ev.type));
		input.addEventListener('change', ev => events.push(ev.type));
		input.focus();
		a.equal(document.activeElement, input.inputEl);
		input.disabled = true;
		a.ok(input.inputEl.disabled);
		input.inputEl.click();
		input.inputEl.blur();
		input.focus();
		a.ok(document.activeElement !== input.inputEl);
		input.inputEl.click();
		trigger.click();
		a.equal(clicks, 0);
		drop();
		a.equal(input.value, picked);
		a.equalValues(events, []);
		a.ok(!new FormData(form).has('doc'));

		input.disabled = false;
		await check('a.txt', 'report');
		input.focus();
		a.equal(document.activeElement, input.inputEl);
		input.inputEl.click();
		a.equal(clicks, 1);
		trigger.click();
		a.equal(clicks, 2);
		drop();
		await check('b.txt', 'replacement');
	});

	a.test('ignores non-file drops before and after file replacement', a => {
		const form = document.createElement('form');
		const input = create(InputFile, { name: 'doc' });
		form.append(input);
		a.dom.append(form);

		function drop(dataTransfer: DataTransfer) {
			input.dispatchEvent(new DragEvent('dragenter', { dataTransfer }));
			a.ok(input.hasAttribute('dragover'));
			input.dispatchEvent(new DragEvent('drop', { dataTransfer }));
			a.ok(!input.hasAttribute('dragover'));
		}

		function check(names: string[]) {
			a.equalValues(input.value?.map(file => file.name), names);
			const files = new FormData(form).getAll('doc');
			a.equalValues(
				files.map(file => file instanceof File ? file.name : null),
				names,
			);
		}

		pick(input, 'a.txt');
		const picked = input.value;
		const events: string[] = [];
		form.addEventListener('input', ev => events.push(ev.type));
		form.addEventListener('change', ev => events.push(ev.type));
		const text = new DataTransfer();
		text.items.add('hello', 'text/plain');
		for (const transfer of [text, new DataTransfer()]) {
			drop(transfer);
			a.equal(input.value, picked);
			a.equal(input.inputEl.files?.length, 1);
			a.equal(input.inputEl.files?.[0], picked?.[0]);
			check(['a.txt']);
		}

		a.equalValues(events, []);
		const files = new DataTransfer();
		const names = ['b.txt', 'c.txt'];
		for (const name of names) files.items.add(new File([name], name));
		drop(files);
		check(names);
		const dropped = input.value;
		events.length = 0;
		drop(text);
		a.equalValues(events, []);
		a.equal(input.value, dropped);
		check(names);
		form.reset();
		a.equalValues([...new FormData(form).keys()], []);
		a.equal(input.inputEl.files?.length, 0);
	});

	a.test('submits dropped files once each in order', async a => {
		const form = document.createElement('form');
		const input = create(InputFile, { name: 'docs' });
		form.append(input);
		a.dom.append(form);
		const dataTransfer = new DataTransfer();
		for (const name of ['b', 'a'])
			dataTransfer.items.add(new File([name], name));
		input.dispatchEvent(new DragEvent('drop', { dataTransfer }));
		const data = new FormData(form);
		a.equalValues([...data.keys()], ['docs', 'docs']);
		const files = data.getAll('docs');
		a.ok(files.every(file => file instanceof File));
		for (const [i, file] of files.entries())
			if (file instanceof File) {
				a.equal(file.name, ['b', 'a'][i]);
				a.equal(await file.text(), file.name);
			}
	});

	a.test('c-form retains the selected file array', a => {
		const form = new Form();
		const input = create(InputFile, { name: 'doc' });
		form.append(input);
		a.dom.append(form);
		pick(input);
		a.equal(input.value?.[0]?.name, 'report.txt');
		a.equal(form.getFormData().doc, input.value);
	});
});
