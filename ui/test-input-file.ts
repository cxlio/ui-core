import { spec } from '@cxl/spec';
import { Form, InputFile, create } from './index.js';

function pick(input: InputFile) {
	const transfer = new DataTransfer();
	transfer.items.add(new File(['report'], 'report.txt', { type: 'text/plain' }));
	input.inputEl.files = transfer.files;
	input.inputEl.dispatchEvent(new Event('change'));
}

export default spec('input-file', a => {
	a.test('updates selection and form data before forwarding picker events', a => {
		const form = document.createElement('form');
		const input = create(InputFile, { name: 'doc' });
		form.append(input);
		a.dom.append(form);

		const events: string[] = [];
		let expected: string[] = [];
		function record(ev: Event) {
			events.push(ev.type);
			a.equal(ev.target, input);
			a.equalValues(input.value?.map(file => file.name), expected);
			const files = new FormData(form).getAll('doc');
			a.equalValues(
				files.map(file => file instanceof File ? file.name : null),
				expected,
			);
		}
		form.addEventListener('input', record);
		form.addEventListener('change', record);

		function select(names: string[], types = ['input', 'change']) {
			expected = names;
			const transfer = new DataTransfer();
			for (const name of names) transfer.items.add(new File([name], name));
			input.inputEl.files = transfer.files;
			for (const type of types) {
				input.inputEl.dispatchEvent(new Event(type, { bubbles: true }));
				a.equalValues(events.splice(0), [type]);
			}
		}
		select(['a']);
		select(['b']);
		select([]);
		select(['c'], ['change']);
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
