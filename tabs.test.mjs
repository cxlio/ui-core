import assert from 'node:assert/strict';
import process from 'node:process';
import test from 'node:test';
import { build } from 'esbuild-wasm';
import puppeteer from 'puppeteer';

async function tabs(t, names, selected, disabled) {
	const bundle = await build({
		stdin: {
			contents: "import './ui/tabs.ts'; import './ui/tab.ts';",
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
	const markup = names.map(name =>
		`<c-tab name="${name}" ${name === selected ? 'selected' : ''}
			${disabled.includes(name) ? 'disabled' : ''}>${name}</c-tab>`,
	);
	await page.setContent(`<c-tabs>${markup.join('')}</c-tabs>`);
	await page.$eval('c-tabs', host => {
		window.clicks = [];
		host.addEventListener('click', event => window.clicks.push(event.target.name));
		return new Promise(resolve =>
			requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
		);
	});

	async function check(key, active, clicks = [active]) {
		await page.keyboard.press(key);
		const state = await page.$eval('c-tabs', host => ({
			focus: document.activeElement.name,
			selected: host.selected?.name,
			clicks: window.clicks.splice(0),
			tabs: Array.from(host.children, tab => [
				tab.selected, tab.ariaSelected, tab.tabIndex,
			]),
		}));
		assert.deepEqual(state, {
			focus: active,
			selected: active,
			clicks,
			tabs: names.map(name => [
				name === active, String(name === active), name === active ? 0 : -1,
			]),
		}, key);
	}

	await check('Tab', selected, []);
	return { check, page };
}

test('arrows skip disabled tabs in both directions', async t => {
	const { check } = await tabs(t, ['A', 'B', 'C'], 'A', ['B']);
	await check('ArrowRight', 'C');
	await check('ArrowLeft', 'A');
});

test('Home and End skip disabled endpoints', async t => {
	const { check } = await tabs(t, ['A', 'B', 'C', 'D', 'E'], 'C', ['A', 'E']);
	await check('Home', 'B');
	await check('End', 'D');
});

test('arrows stop without a target and respect re-enabled neighbors', async t => {
	const { check, page } = await tabs(t, ['A', 'B', 'C'], 'B', ['A', 'C']);
	await check('ArrowRight', 'B', []);
	await check('ArrowLeft', 'B', []);
	await page.$eval('[name=A]', item => {
		item.disabled = false;
	});
	await check('ArrowLeft', 'A');
	await check('ArrowLeft', 'A', []);
	await check('ArrowRight', 'B');
	await page.$eval('[name=C]', item => {
		item.disabled = false;
	});
	await check('ArrowRight', 'C');
	await check('ArrowRight', 'C', []);
});
