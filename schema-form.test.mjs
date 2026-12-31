import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import process from 'node:process';
import test from 'node:test';
import puppeteer from 'puppeteer';
import pkg from './dist/ui/package.json' with { type: 'json' };

test('the full UI package upgrades and validates a schema form', async t => {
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
		'@cxl/ui/schema-form.js': pkg.exports['./*.js'].replace('*', 'schema-form'),
	};
	const fixture = new URL(`./dist/ui/schema-form-${process.pid}.html`, import.meta.url);
	await writeFile(fixture, `
		<!doctype html>
		<html dir="ltr">
		<script type="importmap">${JSON.stringify({ imports })}</script>
		<c-schema-form schema='{
			"type":"object",
			"required":["quantity"],
			"properties":{"quantity":{"type":"integer"}}
		}'></c-schema-form>
	`);
	t.after(() => unlink(fixture));
	await page.goto(fixture.href);
	assert.ok(await page.evaluate(async () => {
		await import('@cxl/ui');
		const ctor = customElements.get('c-schema-form');
		return !!ctor && document.querySelector('c-schema-form') instanceof ctor;
	}), 'root import upgrades c-schema-form');

	await page.$eval('c-schema-form', host => new Promise((resolve, reject) => {
		const root = host.shadowRoot;
		const observer = new MutationObserver(check);
		const timeout = setTimeout(() => reject(new Error('Missing c-form')), 5000);
		function check() {
			if (!root.querySelector('c-form')) return;
			clearTimeout(timeout);
			observer.disconnect();
			resolve();
		}
		observer.observe(root, { childList: true });
		check();
	}));
	const result = await page.$eval('c-schema-form >>> c-form', form => {
		const quantity = form.getElementByName('quantity');
		if (!(quantity instanceof customElements.get('c-input-number')))
			throw new Error('Expected a numeric quantity field');
		const submitted = [];
		form.addEventListener('submit', () => submitted.push(form.getFormData().quantity));
		const emptyValid = form.checkValidity();
		form.submit();
		const emptySubmits = submitted.length;
		quantity.inputEl.value = '2';
		quantity.inputEl.dispatchEvent(new Event('input', { bubbles: true }));
		form.submit();
		return { emptyValid, emptySubmits, submitted };
	});
	assert.deepEqual(result, { emptyValid: false, emptySubmits: 0, submitted: [2] });

	assert.ok(await page.evaluate(async () => {
		const ctor = customElements.get('c-schema-form');
		const { SchemaForm } = await import('@cxl/ui/schema-form.js');
		return SchemaForm === ctor;
	}));
});

test('root declarations do not pull in schema-form types', async () => {
	const root = new URL('./dist/ui/index.d.ts', import.meta.url);
	assert.doesNotMatch(await readFile(root, 'utf8'), /schema-form\.js/);
});
