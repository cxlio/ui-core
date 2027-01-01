import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { after, test } from 'node:test';
import { build } from 'esbuild-wasm';
import puppeteer from 'puppeteer';

const directory = resolve(import.meta.dirname, 'dist/ui');
const manifest = JSON.parse(readFileSync(resolve(directory, 'package.json'), 'utf8'));
const browser = await puppeteer.launch({
	args: process.getuid?.() === 0 ? ['--no-sandbox'] : [],
});
after(() => browser.close());

for (const entry of ['@cxl/ui', '@cxl/ui/alert.js']) {
	test(entry, async () => {
		const { outputFiles } = await build({
			stdin: { contents: `import '${entry}';`, resolveDir: import.meta.dirname },
			alias: { '@cxl/ui': directory },
			bundle: true,
			platform: 'browser',
			write: false,
			logOverride: { 'ignored-bare-import': 'error' },
		});
		assert.equal(manifest.sideEffects, true);

		const page = await browser.newPage();
		try {
			await page.setContent('<c-alert></c-alert><c-button></c-button>');
			const elements = await page.evaluateHandle(() => [
				document.querySelector('c-alert'),
				document.querySelector('c-button'),
			]);
			await page.addScriptTag({ content: outputFiles[0].text });
			const states = await elements.evaluate(nodes =>
				nodes.map(node => {
					const ctor = customElements.get(node.localName);
					return ctor ? node instanceof ctor : 'unregistered';
				})
			);
			assert.deepEqual(states, [true, entry === '@cxl/ui' ? true : 'unregistered']);
		} finally {
			await page.close();
		}
	});
}
