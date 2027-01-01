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

function panel(name, body = 'Content', open = true) {
	return `<c-accordion-panel${open ? ' open' : ''}>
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

function trackEvents(header) {
	return header.evaluateHandle(el => {
		const state = { clicks: 0, prevented: [] };
		el.addEventListener('click', () => state.clicks++);
		el.addEventListener('keydown', ev => {
			if (ev.repeat) state.prevented.push(ev.defaultPrevented);
		});
		return state;
	});
}

for (const repeats of [1, 3]) {
	test(`held Space switches panels only once with ${repeats} repeat(s)`, async t => {
		const page = await accordionPage(t, `
			<c-accordion>${panel('A')}${panel('B', 'Content', false)}</c-accordion>
			<div style="height:200vh"></div>`);
		await checkPanels(page, true, false);
		const header = await page.$('c-accordion-panel:last-child c-accordion-header');
		await header.focus();
		const events = await trackEvents(header);

		await page.keyboard.down('Space');
		await checkPanels(page, false, true);
		for (let i = 0; i < repeats; i++) await page.keyboard.down('Space');
		await page.keyboard.up('Space');
		await checkPanels(page, false, true);
		assert.deepEqual(await events.jsonValue(), {
			clicks: 1, prevented: Array(repeats).fill(true),
		});
		assert.equal(await page.evaluate(() => window.scrollY), 0);
		assert.ok(await header.evaluate(el => document.activeElement === el));

		await page.keyboard.press('Space');
		await checkPanels(page, false, false);
		assert.equal((await events.jsonValue()).clicks, 2);
	});
}

test('Enter and pointer toggle once each and disabled Space is inert', async t => {
	const page = await accordionPage(t, panel('A'));
	const header = await page.$('c-accordion-header');
	const events = await trackEvents(header);
	await header.focus();
	await page.keyboard.press('Enter');
	await checkPanels(page, false);
	assert.equal((await events.jsonValue()).clicks, 1);
	await header.click();
	await checkPanels(page, true);
	assert.equal((await events.jsonValue()).clicks, 2);
	await header.evaluate(el => {
		el.disabled = true;
		el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
	});
	await checkPanels(page, true);
	assert.equal((await events.jsonValue()).clicks, 2);
});
