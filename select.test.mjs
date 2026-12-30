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
		<form>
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
