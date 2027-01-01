import assert from 'node:assert/strict';
import process from 'node:process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild-wasm';
import puppeteer from 'puppeteer';

test('theme readiness preserves the startup selection', { timeout: 15000 }, async t => {
	const bundle = await build({
		stdin: {
			resolveDir: fileURLToPath(new URL('./ui/', import.meta.url)),
			contents: `
				import { Badge } from './badge.ts';
				import {
					loadTheme, loadThemeDefinition, onThemeChange, theme, themeName, themeReady
				} from './theme.ts';

				theme.imports = [];
				const first = document.body.appendChild(new Badge());
				if (window.selectBrand) loadThemeDefinition({
					name: 'brand',
					override: { 'C-BADGE': ':host{opacity:0.42}' },
				});
				const snapshot = (...badges) => [
					themeName.value,
					onThemeChange.value?.theme.name ?? null,
					...badges.map(badge => getComputedStyle(badge).opacity),
				];
				const before = window.selectBrand ? snapshot(first) : null;
				window.result = themeReady.then(() => {
					const second = document.body.appendChild(new Badge());
					const ready = snapshot(first, second);
					loadTheme('');
					return { before, ready, reset: snapshot(first, second) };
				});
			`,
		},
		bundle: true,
		write: false,
	});
	const browser = await puppeteer.launch({
		args: process.getuid?.() === 0 ? ['--no-sandbox'] : [],
	});
	t.after(() => browser.close());

	async function startup(selectBrand) {
		const page = await browser.newPage();
		await page.evaluate(value => (window.selectBrand = value), selectBrand);
		await page.addScriptTag({ content: bundle.outputFiles[0].text });
		return page.evaluate(() => window.result);
	}

	const defaults = ['', null, '1', '1'];
	assert.deepEqual((await startup(false)).ready, defaults);
	assert.deepEqual(await startup(true), {
		before: ['brand', 'brand', '0.42'],
		ready: ['brand', 'brand', '0.42', '0.42'],
		reset: defaults,
	});
});
