import assert from 'node:assert/strict';
import process from 'node:process';
import test from 'node:test';
import { build } from 'esbuild-wasm';
import puppeteer from 'puppeteer';

test('c-input-option preserves custom text and selected values', async t => {
	const bundle = await build({
		stdin: {
			contents: `
				import './ui/field.ts';
				import './ui/input-option.ts';
				import './ui/option.ts';
				import './ui/autocomplete.ts';
			`,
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
			<c-field>
				<c-input-option name="city" rules="required"></c-input-option>
			</c-field>
			<button>Next</button>
		</form>
	`);
	const input = await page.waitForSelector('c-input-option input');
	const state = () =>
		page.$eval('c-input-option', el => ({
			text: el.querySelector('input').value,
			value: el.value,
			valid: el.checkValidity(),
			data: new FormData(el.closest('form')).get('city'),
		}));

	await input.focus();
	await page.keyboard.type('Boston');
	const boston = { text: 'Boston', value: 'Boston', valid: true, data: 'Boston' };
	assert.deepEqual(await state(), boston);
	await page.keyboard.press('Tab');
	assert.equal(await page.evaluate(() => document.activeElement.localName), 'button');
	assert.deepEqual(await state(), boston);

	await input.evaluate(el => el.select());
	await page.keyboard.press('Backspace');
	assert.deepEqual(await state(), {
		text: '',
		valid: false,
		data: null,
	});
	await page.keyboard.type('Denver');
	assert.deepEqual(await state(), {
		text: 'Denver',
		value: 'Denver',
		valid: true,
		data: 'Denver',
	});

	await page.$eval('c-input-option', el => {
		const option = document.createElement('c-option');
		option.textContent = 'Boston';
		option.value = 'BOS';
		el.selected = option;
	});
	await page.keyboard.press('Tab');
	assert.deepEqual(await state(), {
		text: 'Boston',
		value: 'BOS',
		valid: true,
		data: 'BOS',
	});

	await page.setContent(`
		<form>
			<c-field>
				<c-input-option name="city" rules="required"></c-input-option>
				<c-autocomplete>
					<c-option value="NY">New York</c-option>
				</c-autocomplete>
			</c-field>
			<button>Next</button>
		</form>
	`);
	await page.waitForSelector('c-input-option input[role="combobox"]');
	await page.focus('c-input-option input');
	await page.keyboard.type('NYC');
	await page.keyboard.press('Tab');
	assert.deepEqual(await state(), {
		text: 'NYC',
		value: 'NYC',
		valid: true,
		data: 'NYC',
	});
	await page.$eval('c-input-option', el => (el.value = 'NY'));
	assert.deepEqual(await state(), {
		text: 'New York',
		value: 'NY',
		valid: true,
		data: 'NY',
	});
});
