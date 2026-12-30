import assert from 'node:assert/strict';
import process from 'node:process';
import test from 'node:test';
import { build } from 'esbuild-wasm';
import puppeteer from 'puppeteer';

test('c-input-clear respects disabled inputs and fieldsets', async t => {
	const bundle = await build({
		stdin: {
			contents: `
				import './ui/field.ts';
				import './ui/input-text.ts';
				import './ui/input-clear.ts';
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

	for (const target of ['c-input-text', 'fieldset']) {
		for (const key of ['Enter', 'Space']) {
			await t.test(`${target} disabled, then enabled: ${key}`, async () => {
				await page.setContent(`
					<form>
						<button type="button">Start</button>
						<fieldset>
							<c-field>
								<c-input-text name="query" value="Value"></c-input-text>
								<c-input-clear slot="trailing"></c-input-clear>
							</c-field>
						</fieldset>
					</form>
				`);
				const lock = await page.$(target);
				const value = () => page.$eval('c-input-text', el => el.value);
				await lock.evaluate(el => (el.disabled = true));
				await page.focus('button');
				await page.keyboard.press('Tab');
				assert.equal(
					await page.evaluate(() => document.activeElement.localName),
					'c-input-clear',
				);
				await page.keyboard.press(key);
				assert.equal(await value(), 'Value');

				await lock.evaluate(el => (el.disabled = false));
				const submitted = await page.$eval('form', form =>
					new FormData(form).get('query'),
				);
				assert.equal(submitted, 'Value');
				await page.keyboard.press(key);
				assert.equal(await value(), '');
			});
		}
	}
});
