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
		await t.test(tag, async () => {
			await page.setContent(`
				<${tag} floating style="--cxl-speed: 0s">
					<c-label>Quantity</c-label>
					<c-input-number value="0"></c-input-number>
				</${tag}>
				<button>Next</button>
			`);
			const state = () =>
				page.$eval(tag, field => {
					const input = field.querySelector('input');
					const label = field.querySelector('c-label').getBoundingClientRect();
					return {
						focused: field.matches(':focus-within'),
						value: input.value,
						invalid: field.querySelector('c-input-number').invalid,
						visible: label.height > 0 && input.offsetHeight > 0,
						raised: label.bottom <= input.getBoundingClientRect().top,
					};
				});
			const zero = { focused: false, value: '0', invalid: false, visible: true, raised: true };
			assert.deepEqual(await state(), zero);

			const edit = async value => {
				await page.$eval('input', input => input.select());
				if (value) await page.keyboard.type(value);
				else await page.keyboard.press('Backspace');
				await page.keyboard.press('Tab');
			};
			for (const value of ['1', '0', '']) {
				await edit(value);
				assert.deepEqual(await state(), { ...zero, value, raised: value !== '' });
			}

			for (const [value, correction] of [['12..5', '12.5'], ['1e309', '0']]) {
				await edit(value);
				assert.deepEqual(await state(), { ...zero, value, invalid: true });
				await edit(correction);
				assert.deepEqual(await state(), { ...zero, value: correction });
			}

			await edit('');
			assert.deepEqual(await state(), { ...zero, value: '', raised: false });
			await edit('1');
			await page.$eval('c-input-number', input => {
				input.value = NaN;
			});
			assert.deepEqual(await state(), {
				...zero, value: '', invalid: true, raised: false,
			});
		});
	}
});
