import assert from 'node:assert/strict';
import process from 'node:process';
import test from 'node:test';
import { build } from 'esbuild-wasm';
import puppeteer from 'puppeteer';

test('floating labels stay above visible numeric edits and zero until cleared', async t => {
	const bundle = await build({
		stdin: {
			contents: `
				import './ui/field.ts';
				import './ui/field-outlined.ts';
				import './ui/label.ts';
				import './ui/input-number.ts';
				import './ui/input-currency.ts';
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

	for (const tag of ['c-field', 'c-field-outlined']) {
		for (const control of ['c-input-number', 'c-input-currency']) {
			await t.test(tag + ' ' + control, async () => {
				const currency = control === 'c-input-currency';
				await page.setContent(`
					<${tag} floating style="--cxl-speed: 0s">
						<c-label>Quantity</c-label>
						<${control} locale="en" value="0"></${control}>
					</${tag}>
					<button>Next</button>
				`);
				const state = () =>
					page.$eval(tag, (field, selector) => {
						const input = field.querySelector('input');
						const label = field.querySelector('c-label').getBoundingClientRect();
						return {
							focused: field.matches(':focus-within'),
							value: input.value,
							invalid: field.querySelector(selector).invalid,
							visible: label.height > 0 && input.offsetHeight > 0,
							raised: label.bottom <= input.getBoundingClientRect().top,
						};
					}, control);
				const zero = { focused: false, value: currency ? '$0.00' : '0', invalid: false, visible: true, raised: true };
				assert.deepEqual(await state(), zero);

				const edit = async value => {
					await page.$eval('input', input => input.select());
					if (value) await page.keyboard.type(value);
					else await page.keyboard.press('Backspace');
					await page.keyboard.press('Tab');
				};

				if (!currency) {
					for (const value of ['1', '0', '']) {
						await edit(value);
						assert.deepEqual(await state(), { ...zero, value, raised: value !== '' });
					}
				}

				const corrections = currency ? [['1e309', '0']] : [['12..5', '12.5'], ['1e309', '0']];
				for (const [value, correction] of corrections) {
					await edit(value);
					assert.deepEqual(await state(), { ...zero, value, invalid: true });
					await edit(correction);
					assert.deepEqual(await state(), { ...zero, value: currency ? '$0.00' : correction });
				}

				await edit('');
				assert.deepEqual(await state(), { ...zero, value: '', raised: false });
				await edit('1');
				await page.$eval(control, input => {
					input.value = NaN;
				});
				assert.deepEqual(await state(), {
					...zero, value: '', invalid: true, raised: false,
				});
			});
		}
	}
});
