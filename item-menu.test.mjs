import assert from 'node:assert/strict';
import { writeFile, unlink } from 'node:fs/promises';
import process from 'node:process';
import test from 'node:test';
import puppeteer from 'puppeteer';
import pkg from './dist/ui/package.json' with { type: 'json' };

test('the full UI package upgrades and opens the Document submenu', async t => {
	const browser = await puppeteer.launch({
		args: [
			'--allow-file-access-from-files',
			...(process.getuid?.() === 0 ? ['--no-sandbox'] : []),
		],
	});
	t.after(() => browser.close());
	const page = await browser.newPage();
	const imports = {
		'@cxl/ui': pkg.exports['.'],
		'@cxl/ui/item-menu.js': pkg.exports['./*.js'].replace('*', 'item-menu'),
	};
	const fixture = new URL(`./dist/ui/item-menu-${process.pid}.html`, import.meta.url);
	await writeFile(fixture, `
		<!doctype html>
		<html dir="ltr">
		<script type="importmap">${JSON.stringify({ imports })}</script>
		<c-item id="document">
			<c-icon fill style="color: #2196f3" name="description"></c-icon>
			Document
			<c-item-menu>
				<c-item>Blank Document</c-item>
				<c-item>From a Template</c-item>
			</c-item-menu>
		</c-item>
	`);

	t.after(() => unlink(fixture));
	await page.goto(fixture.href);
	assert.ok(await page.evaluate(async () => {
		await import('@cxl/ui');
		const ctor = customElements.get('c-item-menu');
		return !!ctor && document.querySelector('c-item-menu') instanceof ctor;
	}), 'root import upgrades c-item-menu');

	const visibleCommands = () => page.$$eval('c-item-menu > c-item', items =>
		items.filter(item => item.checkVisibility()).map(item => item.textContent),
	);
	await page.focus('#document');
	assert.ok(await page.$eval('#document', item => item === document.activeElement));
	assert.deepEqual(await visibleCommands(), []);
	await page.keyboard.press('ArrowRight');
	await page.evaluate(() => new Promise(resolve =>
		requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
	));
	assert.deepEqual(await visibleCommands(), ['Blank Document', 'From a Template']);

	assert.ok(await page.evaluate(async () => {
		const { ItemMenu } = await import('@cxl/ui/item-menu.js');
		return ItemMenu === customElements.get('c-item-menu');
	}));
});
