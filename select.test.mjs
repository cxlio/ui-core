import assert from 'node:assert/strict';
import process from 'node:process';
import test from 'node:test';
import { build } from 'esbuild-wasm';
import puppeteer from 'puppeteer';

async function setup(t, first = 'Any', last = 'CSV') {
	const bundle = await build({
		stdin: {
			contents: "import './ui/select.ts'; import './ui/option.ts';",
			resolveDir: process.cwd(),
		},
		ignoreAnnotations: true,
		bundle: true,
		write: false,
	});
	const browser = await puppeteer.launch({
		args: process.getuid?.() === 0 ? ['--no-sandbox'] : [],
	});
	t.after(() => browser.close());
	const page = await browser.newPage();
	await page.addScriptTag({ content: bundle.outputFiles[0].text });
	await page.setContent(`
		<form oninput="this.inputs = (this.inputs ?? 0) + 1" onchange="this.changes = (this.changes ?? 0) + 1">
			<c-select aria-label="Format" name="format">
				<c-option selected value="${first.toLowerCase()}">${first}</c-option>
				<c-option id="image-option" value="image">Image</c-option>
				<c-option value="${last.toLowerCase()}">${last}</c-option>
			</c-select>
			<button>Next</button>
		</form>
	`);

	async function check(key, active, selected = first.toLowerCase(), leaving = false) {
		await page.keyboard.press(key);
		await page.waitForSelector(`c-select[aria-expanded=${!!active}]`);
		const state = await page.$eval('c-select', host => {
			const id = host.getAttribute('aria-activedescendant');
			const option = id && document.getElementById(id);
			return {
				listboxFocused: document.activeElement === host && host.role === 'listbox',
				open: host.open,
				value: host.value,
				active: id === null ? null : option?.matches('c-option[focused]') &&
					host.contains(option) && option.value,
				imageId: host.children[1].id,
				selected: Array.from(host.querySelectorAll('[aria-selected=true]'), o => o.value),
				data: new FormData(host.closest('form')).getAll('format'),
			};
		});
		assert.deepEqual(state, {
			listboxFocused: !leaving,
			open: !!active,
			value: selected,
			active,
			imageId: 'image-option',
			selected: [selected],
			data: [selected],
		}, key);
	}

	return { page, check };
}

test('c-select distinguishes copy shortcuts from character navigation', async t => {
	const { page, check } = await setup(t);
	await check('Tab', null);

	async function checkShortcuts(active) {
		for (const modifier of ['Control', 'Meta']) {
			await page.$eval('c-select', host => {
				window.events = [];
				host.oninput = host.onchange = ev => window.events.push(ev.type);
				host.onkeydown = ev => {
					if (ev.key === 'c') window.events.push(ev.defaultPrevented);
				};
			});
			await page.keyboard.down(modifier);
			await check('c', active);
			await page.keyboard.up(modifier);
			assert.deepEqual(await page.evaluate(() => window.events), [false], modifier);
		}
	}

	await checkShortcuts(null);
	await check('ArrowDown', 'any');
	await checkShortcuts('any');
	await check('c', 'csv');
	await check('Home', 'any');
	await check('Escape', null);
	await check('c', null, 'csv');
});

test('c-select exposes the highlighted option only while open', async t => {
	const { check } = await setup(t);
	await check('Tab', null);
	await check('ArrowDown', 'any');
	await check('ArrowDown', 'image');
	await check('ArrowUp', 'any');
	await check('ArrowDown', 'image');
	await check('Escape', null);
	await check('ArrowDown', 'image');
	await check('Enter', null, 'image');
	await check('ArrowDown', 'image', 'image');
	await check('ArrowDown', 'csv', 'image');
	await check('Tab', null, 'image', true);
});

test('closed c-select cycles through matching options', async t => {
	const { check } = await setup(t, 'CSV', 'Custom');
	await check('Tab', null);
	await check('c', null, 'custom');
	await check('c', null, 'csv');
});

test('open c-select wraps the highlight before committing with Enter', async t => {
	const { check } = await setup(t, 'CSV', 'Custom');
	await check('Tab', null);
	await check('c', null, 'custom');
	await check('ArrowDown', 'custom', 'custom');
	await check('c', 'csv', 'custom');
	await check('Enter', null, 'csv');
});

test('Enter closes c-select even when confirming the current option', async t => {
	const { page, check } = await setup(t);
	await check('Tab', null);
	await page.$eval('c-select', host => {
		window.events = [];
		host.oninput = host.onchange = ev => window.events.push(ev.type);
	});
	const events = () => page.evaluate(() => window.events.sort());

	await check('ArrowDown', 'any');
	await check('Enter', null);
	assert.deepEqual(await events(), []);

	await check('ArrowDown', 'any');
	await check('ArrowDown', 'image');
	await check('Enter', null, 'image');
	assert.deepEqual(await events(), ['change', 'input']);

	await check('ArrowDown', 'image', 'image');
	await check('Enter', null, 'image');
	assert.deepEqual(await events(), ['change', 'input']);
});

test('Enter opens c-select and clicking the current option closes it', async t => {
	const { page, check } = await setup(t);
	await check('Tab', null);
	await check('Enter', 'any');
	await page.click('c-option[selected] >>> c-select-option');
	await page.waitForSelector('c-select[aria-expanded=false]');
	assert.equal(await page.$eval('c-select', host => host.value), 'any');
});

test('closed c-select shows its explicitly selected first option before focus and after reset', async t => {
	const { page, check } = await setup(t);

	async function checkClosed(label, events) {
		const state = await page.$eval('c-select', async host => {
			await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
			const form = host.closest('form');
			const option = host.selected;
			return {
				open: host.open,
				label: option.textContent,
				slot: option.slot,
				visible: option.rendered.checkVisibility({ visibilityProperty: true }),
				value: host.value,
				data: new FormData(form).getAll('format'),
				inputs: form.inputs ?? 0,
				changes: form.changes ?? 0,
			};
		});
		const value = label.toLowerCase();
		assert.deepEqual(state, {
			open: false, label, slot: 'selected', visible: true, value,
			data: [value], inputs: events, changes: events,
		});
	}

	await checkClosed('Any', 0);
	await check('Tab', null);
	await check('ArrowDown', 'any');
	await check('ArrowDown', 'image');
	await check('Enter', null, 'image');
	await checkClosed('Image', 1);
	await page.$eval('form', form => form.reset());
	await checkClosed('Any', 1);
});

for (const [action, value, timing = '', reopen] of [
	['removing', 'image'],
	['removing', 'csv'],
	['hiding', 'image'],
	['hiding', 'csv'],
	['hiding', 'image', ' while closed'],
	['hiding', 'image', ' while closed before ArrowDown', 'ArrowDown'],
	['hiding', 'image', ' while closed before Enter', 'Enter'],
	['removing', 'image', ' during reopen'],
]) {
	test(`open c-select keeps focus references valid after ${action} ${value}${timing}`, async t => {
		const { page, check } = await setup(t);
		await check('Tab', null);
		await check('ArrowDown', 'any');
		await check('ArrowDown', 'image');

		if (action === 'removing' && !timing)
			await page.$eval(`c-option[value="${value}"]`, option => option.remove());

		if (timing) {
			await check('Escape', null);
			if (reopen) {
				await check(reopen, 'image');
				await check('Escape', null);
			}
			if (action === 'removing')
				await page.$eval('c-select', host => {
					host.addEventListener('keydown', () => {
						host.querySelector('#image-option').remove();
					}, { once: true });
				});
			else await page.$eval('#image-option', option => option.hidden = true);
			await page.keyboard.press(reopen ?? 'ArrowDown');
			await page.evaluate(async () => {
				await new Promise(requestAnimationFrame);
				await new Promise(requestAnimationFrame);
			});
		}

		async function state(hide) {
			return page.$eval('c-select', async (host, hide) => {
				if (hide) {
					host.querySelector(`c-option[value="${hide}"]`).hidden = true;
					await new Promise(requestAnimationFrame);
				}
				const form = host.closest('form');
				const id = host.getAttribute('aria-activedescendant');
				return {
					focused: document.activeElement === host,
					open: host.open,
					expanded: host.getAttribute('aria-expanded'),
					imageId: host.querySelector('[value=image]')?.id ?? null,
					active: id === null ? null : host.options.find(o => o.id === id && !o.hidden)?.value,
					highlight: Array.from(host.querySelectorAll('[focused]'), o => o.value),
					selected: Array.from(host.querySelectorAll('[aria-selected=true]'), o => o.value),
					data: new FormData(form).getAll('format'),
					inputs: form.inputs ?? 0,
					changes: form.changes ?? 0,
				};
			}, hide);
		}

		const expected = {
			focused: true,
			open: true,
			expanded: 'true',
			imageId: action === 'removing' && value === 'image' ? null : 'image-option',
			active: value === 'image' ? null : 'image',
			highlight: value === 'image' ? [] : ['image'],
			selected: ['any'],
			data: ['any'],
			inputs: 0,
			changes: 0,
		};
		assert.deepEqual(await state(action === 'hiding' && !timing ? value : undefined), expected);

		if (value === 'image') {
			if (reopen) {
				await page.$eval('#image-option', option => option.hidden = false);
				assert.deepEqual(await state(), expected);
				await page.keyboard.press('Enter');
				assert.deepEqual(await state(), expected);
			}
			const next = reopen ? 'image' : 'csv';
			await page.keyboard.press('ArrowDown');
			assert.deepEqual(await state(), { ...expected, active: next, highlight: [next] });
			await page.keyboard.press('Enter');
			await page.waitForSelector('c-select[aria-expanded=false]');
			assert.deepEqual(await state(), {
				...expected,
				open: false,
				expanded: 'false',
				selected: [next],
				data: [next],
				inputs: 1,
				changes: 1,
			});
		}
	});
}
