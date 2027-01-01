import assert from 'node:assert/strict';
import process from 'node:process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild-wasm';
import puppeteer from 'puppeteer';

test('radio keyboard navigation', async t => {
	const bundle = await build({
		stdin: {
			contents: "import './ui/radio.ts'; import './ui/fieldset.ts';",
			resolveDir: fileURLToPath(new URL('./', import.meta.url)),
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

	async function move(key, expected) {
		await page.keyboard.press(key);
		const state = await page.$$eval('c-radio', radios => ({
			focused: document.activeElement.value,
			data: [...new FormData(document.querySelector('form'))],
			options: radios.map(r => [r.value, r.checked, r.ariaChecked, r.tabIndex]),
		}));
		assert.equal(state.focused, expected);
		assert.deepEqual(state.data, [['delivery', expected]]);
		for (const [value, ...option] of state.options) {
			const selected = value === expected;
			assert.deepEqual(option, [selected, String(selected), selected ? 0 : -1]);
		}
	}

	await t.test('Tab enters an unchecked group after its dialog opens', async () => {
		await page.setContent(`
			<dialog>
				<button autofocus>Before</button>
				<form>
					<c-radio name="delivery" value="express" hidden>Express</c-radio>
					<c-radio name="delivery" value="standard">Standard</c-radio>
					<c-radio name="delivery" value="pickup">Pickup</c-radio>
				</form>
				<button>After</button>
			</dialog>
		`);
		await page.$eval('dialog', dialog => dialog.showModal());
		await page.keyboard.press('Tab');
		assert.equal(await page.evaluate(() => document.activeElement.value), 'standard');
		await move('ArrowDown', 'pickup');
	});

	const hiddenOptions = [
		['hidden', '<c-radio name="delivery" value="express" hidden>Express</c-radio>'],
		['visibility:hidden', '<c-radio name="delivery" value="express" style="visibility:hidden">Express</c-radio>'],
		['display:none', '<c-radio name="delivery" value="express" style="display:none">Express</c-radio>'],
		['ancestor display:none', '<div style="display:none"><c-radio name="delivery" value="express">Express</c-radio></div>'],
	];

	for (const [reason, option] of hiddenOptions) {
		await t.test(`Tab enters an unchecked group past a first option with ${reason}`, async () => {
			await page.setContent(`
				<button id="before">Before</button>
				<form>
					${option}
					<c-radio name="delivery" value="standard" rules="required">Standard</c-radio>
					<c-radio name="delivery" value="pickup">Pickup</c-radio>
				</form>
				<button id="after">After</button>
			`);

			for (const reverse of [true, false]) {
				await page.focus(reverse ? '#after' : '#before');
				if (reverse) await page.keyboard.down('Shift');
				await page.keyboard.press('Tab');
				if (reverse) await page.keyboard.up('Shift');

				const state = await page.$$eval('c-radio', radios => ({
					focused: document.activeElement.value,
					tabs: radios.map(r => r.tabIndex),
					checked: radios.some(r => r.checked),
					data: [...new FormData(document.querySelector('form'))],
				}));
				assert.deepEqual(state, {
					focused: 'standard',
					tabs: [-1, 0, -1],
					checked: false,
					data: [],
				});
			}
			await move('ArrowDown', 'pickup');
		});
	}

	for (const [dir, forward, back] of [
		['ltr', 'ArrowDown', 'ArrowUp'],
		['ltr', 'ArrowRight', 'ArrowLeft'],
		['rtl', 'ArrowLeft', 'ArrowRight'],
	]) {
		for (const [reason, option] of hiddenOptions) {
			await t.test(`${dir} ${forward} skips radios with ${reason} until revealed`, async () => {
				await page.setContent(`
					<form dir="${dir}">
						<c-radio name="delivery" value="standard" checked>Standard</c-radio>
						${option}
						<c-radio name="delivery" value="pickup">Pickup</c-radio>
					</form>
				`);
				await page.focus('[value=standard]');
				await move(forward, 'pickup');
				await move(back, 'standard');
				await page.$eval('[value=express]', radio => {
					radio.closest('[style]')?.removeAttribute('style');
					radio.hidden = false;
				});
				await move(forward, 'express');
			});
		}
	}

	for (const [dir, key, target] of [
		['rtl', 'ArrowRight', 'standard'],
		['rtl', 'ArrowLeft', 'pickup'],
		['ltr', 'ArrowRight', 'pickup'],
		['ltr', 'ArrowLeft', 'standard'],
		['rtl', 'ArrowUp', 'standard'],
		['rtl', 'ArrowDown', 'pickup'],
		['ltr', 'ArrowUp', 'standard'],
		['ltr', 'ArrowDown', 'pickup'],
	]) {
		await t.test(`${dir} ${key}`, async () => {
			await page.setContent(`
				<form dir="${dir}">
					<c-fieldset>
						<c-radio name="delivery" value="standard">Standard</c-radio>
						<c-radio name="delivery" value="express" checked>Express</c-radio>
						<c-radio name="delivery" value="pickup">Pickup</c-radio>
					</c-fieldset>
				</form>
			`);
			const [first, middle, last] = await page.$$eval('c-radio', radios =>
				radios.map(r => ({ x: r.offsetLeft, y: r.offsetTop })),
			);
			assert.equal(first.y, middle.y);
			assert.equal(last.y, middle.y);
			if (dir === 'rtl') assert.ok(first.x > middle.x && middle.x > last.x);
			else assert.ok(first.x < middle.x && middle.x < last.x);

			await page.focus('[value=express]');
			await move(key, target);
			if (dir === 'rtl' && (key === 'ArrowRight' || key === 'ArrowLeft')) {
				await move(key, target === 'standard' ? 'pickup' : 'standard');
				await page.$eval('[value=express]', radio => (radio.disabled = true));
				await move(key, target);
			}
		});
	}
});
