import assert from 'node:assert/strict';
import process from 'node:process';
import test from 'node:test';
import { build } from 'esbuild-wasm';
import puppeteer from 'puppeteer';

async function region(t, rtl = false) {
	const bundle = await build({
		stdin: {
			contents: "import './ui/button-segmented.ts'; import './ui/option.ts';",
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
		<form dir="${rtl ? 'rtl' : 'ltr'}">
			<c-button-segmented aria-label="Region" name="region">
				<c-option ${rtl ? '' : 'selected'} value="latam">Latin America</c-option>
				<c-option ${rtl ? 'selected' : ''} value="asia">Asia</c-option>
				<c-option value="africa">Africa</c-option>
			</c-button-segmented>
			<button>Next</button>
		</form>
	`);

	async function check(key, focused, selected = 'latam') {
		await page.keyboard.press(key);
		const state = await page.$eval('c-button-segmented', host => {
			const id = host.getAttribute('aria-activedescendant');
			const highlight = host.querySelector('c-option[focused]');
			const values = selector =>
				Array.from(host.querySelectorAll(selector), option => option.value);
			return {
				listboxFocused: document.activeElement === host && host.role === 'listbox',
				activeMatchesFocus: highlight
					? !!id && document.getElementById(id) === highlight
					: id === null,
				focused: values('c-option[focused]'),
				selected: values('c-option[aria-selected=true]'),
				data: new FormData(host.closest('form')).getAll('region'),
			};
		});
		assert.deepEqual(state, {
			listboxFocused: true,
			activeMatchesFocus: true,
			focused: focused ? [focused] : [],
			selected: [selected],
			data: [selected],
		}, key);
	}

	return { page, check };
}

test('Region exposes keyboard focus separately from the submitted selection', async t => {
	const { page, check } = await region(t);
	await check('Tab', 'latam');
	await check('ArrowRight', 'asia');
	await check('ArrowLeft', 'latam');
	await check('ArrowRight', 'asia');
	await check('Enter', null, 'asia');
	await page.keyboard.press('Tab');
	await page.keyboard.down('Shift');
	await check('Tab', 'asia', 'asia');
	await page.keyboard.up('Shift');
});

test('Region arrows follow the visual direction in inherited RTL', async t => {
	const { page, check } = await region(t, true);
	await check('Tab', 'asia', 'asia');
	const [latam, asia, africa] = await page.$$eval('c-option', options =>
		options.map(option => option.rendered.getBoundingClientRect().x),
	);
	assert.ok(latam > asia && asia > africa);
	await check('ArrowRight', 'latam', 'asia');
	await check('ArrowLeft', 'asia', 'asia');
	await check('ArrowLeft', 'africa', 'asia');
	await check('Enter', null, 'africa');
});
