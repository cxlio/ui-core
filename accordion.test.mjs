import assert from 'node:assert/strict';
import process from 'node:process';
import test from 'node:test';
import { build } from 'esbuild-wasm';
import puppeteer from 'puppeteer';

async function accordionPage(t, markup) {
	const bundle = await build({
		stdin: {
			contents: "import './ui/accordion.ts'; import './ui/accordion-header.ts';",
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
	await page.setContent(markup);
	return page;
}

function panel(name, body = 'Content') {
	return `<c-accordion-panel open>
		<c-accordion-header>${name}</c-accordion-header>
		<div>${body}</div>
	</c-accordion-panel>`;
}

async function checkPanels(page, ...expected) {
	const states = await page.evaluate(async () => {
		await new Promise(resolve => setTimeout(resolve, 500));
		return Array.from(document.querySelectorAll('c-accordion-panel'), p => [
			p.open, p.lastElementChild.offsetHeight > 0, p.firstElementChild.ariaExpanded,
		]);
	});
	assert.deepEqual(states, expected.map(open => [open, open, String(open)]));
}

test('initially open siblings reconcile and can switch by header', async t => {
	const page = await accordionPage(t, `<c-accordion>${panel('A')}${panel('B')}</c-accordion>`);
	await checkPanels(page, false, true);
	await page.click('c-accordion-header');
	await checkPanels(page, true, false);
});

test('an inserted open panel closes the expanded sibling', async t => {
	const page = await accordionPage(t, `<c-accordion>${panel('A')}</c-accordion>`);
	await checkPanels(page, true);
	await page.$eval('c-accordion', (group, html) => group.insertAdjacentHTML('beforeend', html), panel('B'));
	await checkPanels(page, false, true);
});

test('nested groups and standalone panels expand independently', async t => {
	const nested = `<c-accordion>${panel('A')}${panel('B')}</c-accordion>`;
	const page = await accordionPage(t, `
		<c-accordion>${panel('Parent', nested)}</c-accordion>
		${panel('C')}${panel('D')}`);
	await checkPanels(page, true, false, true, true, true);
	await page.click('c-accordion c-accordion c-accordion-header');
	await checkPanels(page, true, true, false, true, true);
});
