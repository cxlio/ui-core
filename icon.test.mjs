import assert from 'node:assert/strict';
import process from 'node:process';
import test from 'node:test';
import { build } from 'esbuild-wasm';
import puppeteer from 'puppeteer';

function semantics({ role, name, children = [] }) {
	const own = role !== 'InlineTextBox' && (name || role === 'image')
		? [[role, name]]
		: [];
	return own.concat(children.flatMap(semantics));
}

async function iconPage(t) {
	const bundle = await build({
		stdin: {
			contents: `
				import './ui/badge.ts';
				import './ui/icon.ts';
				import { registerIcon, buildIconFactoryCdn, registerDefaultIconFactory, getIcon } from './ui/theme.ts';
				registerDefaultIconFactory(buildIconFactoryCdn(({ name }) => name));
				window.getIcon = getIcon;
				registerIcon({
					id: 'notifications',
					icon: () => new DOMParser().parseFromString(
						'<svg xmlns="http://www.w3.org/2000/svg"><circle r="10"/></svg>',
						'image/svg+xml',
					).documentElement,
				});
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
	return page;
}

async function renderIcon(page, label) {
	await page.$eval('c-icon', async (host, alt) => {
		const root = host.shadowRoot;
		if (host.alt === alt && root.querySelector('svg')) return;
		await new Promise(resolve => {
			const observer = new MutationObserver(() => {
				if (!root.querySelector('svg')) return;
				observer.disconnect();
				resolve();
			});
			observer.observe(root, { childList: true });
			host.setAttribute('alt', alt);
		});
	}, label);
}

test('badge icon exposes its current alt once and hides decorative graphics', async t => {
	const page = await iconPage(t);
	await page.setContent(`<c-badge size="large">
		<c-icon name="notifications" alt="Messages"></c-icon>
		<span slot="badge">10</span>
	</c-badge>`);

	for (const label of ['Messages', 'Updates', '', 'Messages']) {
		await renderIcon(page, label);
		const tree = await page.accessibility.snapshot({ interestingOnly: false });
		const expected = [['StaticText', '10']];
		if (label) expected.unshift(['image', label]);
		assert.deepEqual(semantics(tree), expected);
	}
});

test('cached SVGs do not inherit a previous icon’s label or hidden state', async t => {
	const page = await iconPage(t);
	for (const alt of ['Messages', '']) {
		await page.evaluate(async label => {
			const name = URL.createObjectURL(new Blob([
				'<svg><title>Default</title><circle r="10"/></svg>',
			], { type: 'image/svg+xml' }));
			const host = document.createElement('c-icon');
			host.name = name;
			host.alt = label;
			document.body.replaceChildren(host);
			await new Promise(resolve => {
				const observer = new MutationObserver(() => {
					if (!host.shadowRoot.querySelector('title')) return;
					observer.disconnect();
					resolve();
				});
				observer.observe(host.shadowRoot, { childList: true, subtree: true });
			});
			URL.revokeObjectURL(name);
			document.body.replaceChildren(window.getIcon(name));
		}, alt);
		const tree = await page.accessibility.snapshot({ interestingOnly: false });
		assert.deepEqual(semantics(tree), [['image', 'Default']]);
	}
});

test('a failed icon exposes fallback text once and recovers on update', async t => {
	const page = await iconPage(t);
	await page.setContent('<c-icon name="notifications" alt="Messages"></c-icon>');
	await renderIcon(page, 'Messages');
	await page.$eval('c-icon', host => {
		host.shadowRoot.querySelector('svg').dispatchEvent(new Event('error'));
	});
	const snapshot = async () => semantics(await page.accessibility.snapshot({ interestingOnly: false }));
	assert.deepEqual(await snapshot(), [['StaticText', 'Messages']]);
	await renderIcon(page, 'Updates');
	assert.deepEqual(await snapshot(), [['image', 'Updates']]);
});
