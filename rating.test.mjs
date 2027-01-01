import assert from 'node:assert/strict';
import process from 'node:process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild-wasm';
import puppeteer from 'puppeteer';

function imageNames(node) {
	return [
		...(node.role === 'image' ? [node.name] : []),
		...(node.children ?? []).flatMap(imageNames),
	];
}

test('c-rating uses alt as its default accessible name', async t => {
	const bundle = await build({
		entryPoints: [fileURLToPath(new URL('./ui/rating.ts', import.meta.url))],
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
		<span id="label">Reviewer score</span>
		<c-rating rating="3.5" alt="3.5 out of 5"></c-rating>
	`);
	const rating = await page.$('c-rating');

	async function check(name) {
		const tree = await page.accessibility.snapshot({ interestingOnly: false });
		assert.deepEqual(imageNames(tree), [name]);
	}

	await check('3.5 out of 5');
	await rating.evaluate(el => (el.alt = 'Good'));
	await check('Good');
	await rating.evaluate(el => el.setAttribute('alt', 'Above average'));
	await check('Above average');
	await rating.evaluate(el => el.removeAttribute('alt'));
	await check('');

	for (const [attr, value, name] of [
		['aria-label', 'Score', 'Score'],
		['aria-labelledby', 'label', 'Reviewer score'],
	]) {
		await rating.evaluate((el, key, text) => el.setAttribute(key, text), attr, value);
		await check(name);
		const latest = 'Fallback for ' + attr;
		await rating.evaluate((el, text) => (el.alt = text), latest);
		await check(name);
		await rating.evaluate((el, key) => el.removeAttribute(key), attr);
		await check(latest);
	}
});
