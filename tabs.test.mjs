import assert from 'node:assert/strict';
import process from 'node:process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild-wasm';
import puppeteer from 'puppeteer';

async function tabPage(t) {
	const bundle = await build({
		stdin: {
			contents: "import './ui/tabs.ts'; import './ui/tab.ts'; import './ui/tab-panel.ts';",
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
	return page;
}

async function tabs(t, names, selected, disabled) {
	const page = await tabPage(t);
	const markup = names.map(name =>
		`<c-tab name="${name}" ${name === selected ? 'selected' : ''}
			${disabled.includes(name) ? 'disabled' : ''}>${name}</c-tab>`,
	);
	await page.setContent(`<c-tabs>${markup.join('')}</c-tabs>`);
	await page.$eval('c-tabs', host => {
		window.clicks = [];
		host.addEventListener('click', event => window.clicks.push(event.target.name));
	});
	await settleTabs(page);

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

async function settleTabs(page) {
	await page.evaluate(() => new Promise(resolve =>
		requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
	));
}

test('arrows skip display:none tabs until display is restored', async t => {
	const { check, page } = await tabs(t, ['A', 'B', 'C'], 'A', []);
	const style = await page.addStyleTag({ content: 'c-tab[name=B] { display: none }' });
	await check('ArrowRight', 'C');
	await check('ArrowLeft', 'A');
	await style.evaluate(el => el.remove());
	await check('ArrowRight', 'B');
});

test('Home, End and arrow boundaries skip display:none edges', async t => {
	const { check, page } = await tabs(t, ['A', 'B', 'C', 'D'], 'B', []);
	await page.addStyleTag({
		content: 'c-tab:first-child, c-tab:last-child { display: none }',
	});
	await check('ArrowLeft', 'B', []);
	await check('End', 'C');
	await check('ArrowRight', 'C', []);
	await check('Home', 'B');
});

test('arrows skip visibility:hidden tabs in LTR and RTL', async t => {
	const { check, page } = await tabs(t, ['A', 'B', 'C'], 'A', []);
	await page.addStyleTag({ content: 'c-tab[name=B] { visibility: hidden }' });
	await check('ArrowRight', 'C');
	await check('ArrowLeft', 'A');
	await page.evaluate(() => { document.body.dir = 'rtl'; });
	await check('ArrowLeft', 'C');
	await check('ArrowRight', 'A');
});

test('Home, End and arrow boundaries skip visibility:hidden and disabled tabs', async t => {
	const { check, page } = await tabs(t, ['A', 'B', 'C', 'D', 'E', 'F'], 'C', ['B', 'E']);
	await page.addStyleTag({
		content: 'c-tab:first-child, c-tab:last-child { visibility: hidden }',
	});
	await check('ArrowLeft', 'C', []);
	await check('End', 'D');
	await check('ArrowRight', 'D', []);
	await check('Home', 'C');
});

test('RTL arrows activate the tab in the visual direction', async t => {
	const { check, page } = await tabs(t, ['A', 'B', 'C'], 'B', []);
	await page.evaluate(() => { document.body.dir = 'rtl'; });
	await check('ArrowRight', 'A');
	await check('ArrowRight', 'A', []);
	await check('ArrowLeft', 'B');
	await check('ArrowLeft', 'C');
	await check('ArrowLeft', 'C', []);
});

test('RTL arrows skip disabled tabs and Home and End keep DOM order', async t => {
	const { check, page } = await tabs(t, ['A', 'B', 'C', 'D', 'E'], 'B', ['A', 'C', 'E']);
	await page.evaluate(() => { document.body.dir = 'rtl'; });
	await check('ArrowLeft', 'D');
	await check('ArrowLeft', 'D', []);
	await check('ArrowRight', 'B');
	await check('ArrowRight', 'B', []);
	await check('End', 'D');
	await check('Home', 'B');
});

test('keyboard navigation follows inserted tabs in DOM order', async t => {
	const names = ['A', 'C'];
	const { check, page } = await tabs(t, names, 'A', []);
	await page.$eval('[name=C]', tab => {
		tab.insertAdjacentHTML('beforebegin', '<c-tab name="B">B</c-tab>');
	});
	names.splice(1, 0, 'B');
	await settleTabs(page);
	await check('ArrowRight', 'B');
	await check('End', 'C');
	await check('ArrowLeft', 'B');
	await check('Home', 'A');
});

test('Home and End follow reordered tabs', async t => {
	const names = ['A', 'B', 'C'];
	const { check, page } = await tabs(t, names, 'A', []);
	await page.$eval('c-tabs', host => host.prepend(host.lastElementChild));
	names.unshift(names.pop());
	await settleTabs(page);
	await check('Home', 'C');
	await check('End', 'B');
});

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

test('only the selected tab stays in the tab order after re-enabling neighbors', async t => {
	const { check, page } = await tabs(t, ['A', 'B', 'C'], 'B', ['A', 'C']);
	const state = await page.$eval('c-tabs', host => {
		host.after(document.createElement('button'));
		for (const tab of host.children) tab.disabled = false;
		return {
			focus: document.activeElement.name,
			selected: host.selected?.name,
			indices: Array.from(host.children, tab => tab.tabIndex),
			clicks: window.clicks,
		};
	});
	assert.deepEqual(state, {
		focus: 'B', selected: 'B', indices: [-1, 0, -1], clicks: [],
	});
	await check('ArrowLeft', 'A');
	await page.keyboard.press('Tab');
	assert.ok(await page.$eval('button', el => document.activeElement === el));
});

test('a selected tab regains its tab stop when re-enabled', async t => {
	const { page } = await tabs(t, ['A', 'B'], 'B', []);
	const states = await page.$eval('[name=B]', tab =>
		[true, false].map(disabled => {
			tab.disabled = disabled;
			return [tab.selected, tab.tabIndex];
		}),
	);
	assert.deepEqual(states, [[true, -1], [true, 0]]);
});

for (const selected of ['A', 'B']) {
	test(`sibling panels follow initial tab ${selected} and later selections`, async t => {
		const page = await tabPage(t);
		await page.evaluate(async initial => {
			const frames = () => new Promise(resolve =>
				requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
			);
			document.open();
			document.write(`
				<c-tabs id="group">
					<c-tab name="A" ${initial === 'A' ? 'selected' : ''}>A</c-tab>
					<c-tab name="B" ${initial === 'B' ? 'selected' : ''}>B</c-tab>
				</c-tabs>
				<c-tab-panel tabs="group" name="A"><span>A</span></c-tab-panel>
				<c-tab-panel tabs="group" name="B"><span>B</span></c-tab-panel>
			`);
			await frames();
			await new Promise(resolve => {
				window.addEventListener('load', () => resolve(), { once: true });
				document.close();
			});
			await frames();
		}, selected);

		async function check(active) {
			assert.equal(await page.$eval('c-tabs', host => host.selected?.name), active);
			const panels = await page.$$eval('c-tab-panel', items =>
				items.map(panel => [panel.open, panel.firstElementChild.checkVisibility()]),
			);
			assert.deepEqual(panels, ['A', 'B'].map(name => [name === active, name === active]));
		}

		await check(selected);
		const other = selected === 'A' ? 'B' : 'A';
		await page.click(`c-tab[name="${other}"]`);
		await check(other);
	});
}

async function checkSelection(page, active, names = ['A', 'B']) {
	const state = await page.$eval('c-tabs', host => ({
		selected: host.selected?.name ?? null,
		tabs: Array.from(host.children, tab => [
			tab.selected, tab.ariaSelected, tab.tabIndex,
		]),
		panels: Array.from(document.querySelectorAll('c-tab-panel'), panel =>
			[panel.open, panel.firstElementChild.checkVisibility()],
		),
	}));
	assert.deepEqual(state, {
		selected: active,
		tabs: names.map(name => [
			name === active, String(name === active), name === active ? 0 : -1,
		]),
		panels: ['A', 'B'].map(name => [name === active, name === active]),
	});
}

for (const reconnect of [false, true]) {
	test(`disconnected selection wins on ${reconnect ? 'reattachment' : 'first attachment'}`, async t => {
		const page = await tabPage(t);
		await page.evaluate(reconnect => {
			const host = document.createElement('c-tabs');
			host.id = 'group';
			host.innerHTML = '<c-tab name="A">A</c-tab><c-tab name="B" selected>B</c-tab>';
			if (!reconnect) host.selected = host.children[0];
			document.body.append(host);
			host.insertAdjacentHTML('afterend', `
				<c-tab-panel tabs="group" name="A"><span>A</span></c-tab-panel>
				<c-tab-panel tabs="group" name="B"><span>B</span></c-tab-panel>
			`);
		}, reconnect);
		if (reconnect) {
			await settleTabs(page);
			await checkSelection(page, 'B');
			await page.$eval('c-tabs', host => {
				host.remove();
				host.selected = host.children[0];
				document.body.prepend(host);
			});
		}
		await settleTabs(page);
		await checkSelection(page, 'A');
	});
}

async function selectedTabsPage(t) {
	const page = await tabPage(t);
	await page.setContent(`
		<c-tabs id="group">
			<c-tab name="A" selected>A</c-tab>
			<c-tab name="B">B</c-tab>
		</c-tabs>
		<c-tab-panel tabs="group" name="A"><span>A</span></c-tab-panel>
		<c-tab-panel tabs="group" name="B"><span>B</span></c-tab-panel>
	`);
	await settleTabs(page);
	return page;
}

for (const repeat of [false, true]) {
	test(`detached clear survives ${repeat ? 'two rapid reattachments' : 'reattachment'}`, async t => {
		const page = await selectedTabsPage(t);
		await checkSelection(page, 'A');
		for (const clear of [false, true]) {
			await page.$eval('c-tabs', (host, { clear, repeat }) => {
				host.remove();
				if (clear) host.selected = undefined;
				document.body.prepend(host);
				if (clear && repeat) {
					host.remove();
					document.body.prepend(host);
				}
			}, { clear, repeat });
			await settleTabs(page);
			await checkSelection(page, clear ? null : 'A');
		}
		await page.click('c-tab[name=B]');
		await checkSelection(page, 'B');
	});
}

test('assigning the selected tab keeps focus order and sibling panels in sync', async t => {
	const page = await selectedTabsPage(t);

	const check = (active, names) => checkSelection(page, active, names);
	await check('A');
	await page.$eval('c-tabs', host => {
		host.selected = host.children[1];
	});
	await check('B');
	await page.keyboard.press('Tab');
	assert.equal(await page.evaluate(() => document.activeElement.name), 'B');
	await page.$eval('c-tabs', host => { host.selected = undefined; });
	await check(null);
	await page.click('c-tab[name=B]');
	await check('B');
	await page.click('c-tab[name=B]');
	await check('B');
	await page.keyboard.press('ArrowLeft');
	await check('A');
	assert.equal(await page.evaluate(() => document.activeElement.name), 'A');

	await page.click('c-tab[name=B]');
	await page.$eval('c-tabs', host => host.prepend(host.selected));
	await settleTabs(page);
	await check('B', ['B', 'A']);
	await page.$eval('c-tabs', host => {
		host.before(document.createElement('button'));
		host.selected.remove();
	});
	await settleTabs(page);
	assert.ok(await page.$eval('c-tabs', host => !host.selected || host.tabs.has(host.selected)));
	await page.focus('button');
	await page.keyboard.press('Tab');
	assert.equal(await page.evaluate(() => document.activeElement.name), 'A');
	await page.keyboard.press('Enter');
	await check('A', ['A']);
});

test('removing the selected tab restores keyboard entry without activating a panel', async t => {
	const names = ['A', 'B', 'C'];
	const { page, check } = await tabs(t, names, 'A', []);
	await page.$eval('c-tabs', (host, names) => {
		host.id = 'group';
		host.insertAdjacentHTML('beforebegin', '<button id="before">Before</button>');
		host.insertAdjacentHTML('afterend', '<button>After</button>' + names.map(name =>
			`<c-tab-panel tabs="group" name="${name}"><span>${name}</span></c-tab-panel>`,
		).join(''));
	}, names);
	async function panels(active) {
		assert.deepEqual(await page.$$eval('c-tab-panel', items =>
			items.filter(panel => panel.firstElementChild.checkVisibility()).map(panel => panel.name),
		), active ? [active] : []);
	}

	await settleTabs(page);
	await panels('A');
	await page.$eval('c-tabs', host => host.selected.remove());
	names.shift();
	await settleTabs(page);
	assert.deepEqual(await page.$eval('c-tabs', host => [
		host.selected == null, ...Array.from(host.children, tab => tab.tabIndex),
	]), [true, 0, -1]);
	await page.focus('#before');
	await page.keyboard.press('Tab');
	assert.equal(await page.evaluate(() => document.activeElement.name), 'B');
	await panels();
	await check('Enter', 'B');
	await panels('B');
	await check('End', 'C');
	await panels('C');
	await check('Home', 'B');
	await panels('B');
});

for (const [key, target] of [['ArrowRight', 'D'], ['ArrowLeft', 'B']]) {
	test(`${key} navigates from the focused tab after selection removal`, async t => {
		const names = ['A', 'B', 'C', 'D'];
		const { page, check } = await tabs(t, names, 'A', ['B']);
		await page.$eval('c-tabs', host => {
			host.before(document.createElement('button'));
			host.selected.remove();
		});
		names.shift();
		await settleTabs(page);
		await page.focus('button');
		await page.keyboard.press('Tab');
		if (key === 'ArrowLeft')
			await page.$eval('[name=B]', tab => { tab.disabled = false; });
		assert.deepEqual(await page.$eval('c-tabs', host => [
			document.activeElement.name, host.selected == null, window.clicks,
		]), ['C', true, []]);
		await check(key, target);
	});
}

test('removal recovers keyboard entry only on visible enabled tabs', async t => {
	const { page } = await tabs(t, ['A', 'B', 'C'], 'C', []);
	await page.addStyleTag({ content: 'c-tab[name=A] { visibility: hidden }' });
	await page.$eval('c-tabs', host => {
		host.insertAdjacentHTML('beforebegin', '<button id="before">Before</button>');
		host.insertAdjacentHTML('afterend', '<button id="after">After</button>');
		host.selected.remove();
	});
	await settleTabs(page);
	const indices = () => page.$$eval('c-tab', items => items.map(tab => tab.tabIndex));
	assert.deepEqual(await indices(), [-1, 0]);
	for (const start of ['#before', '#after']) {
		await page.focus(start);
		if (start === '#after') await page.keyboard.down('Shift');
		await page.keyboard.press('Tab');
		if (start === '#after') await page.keyboard.up('Shift');
		assert.deepEqual(await page.$eval('c-tabs', host => [
			document.activeElement.name, host.selected == null, window.clicks,
		]), ['B', true, []]);
	}

	await page.$eval('[name=B]', tab => { tab.disabled = true; });
	assert.deepEqual(await indices(), [-1, -1]);
	await page.$eval('[name=B]', tab => { tab.disabled = false; });
	assert.deepEqual(await indices(), [-1, 0]);
});

test('entry recovers when a remaining tab becomes enabled, not after explicit deselection', async t => {
	const names = ['A', 'B', 'C'];
	const { page, check } = await tabs(t, names, 'A', ['B', 'C']);
	await page.$eval('c-tabs', host => host.before(document.createElement('button')));
	await page.$eval('c-tabs', host => host.selected.remove());
	names.shift();
	await settleTabs(page);
	const indices = () => page.$$eval('c-tab', items => items.map(tab => tab.tabIndex));
	assert.deepEqual(await indices(), [-1, -1]);
	await page.$eval('[name=C]', tab => { tab.disabled = false; });
	assert.deepEqual(await indices(), [-1, 0]);
	await page.focus('button');
	await page.keyboard.press('Tab');
	await page.$eval('[name=B]', tab => { tab.disabled = false; });
	assert.deepEqual(await indices(), [0, -1]);
	await check('Space', 'C');
	await page.$eval('[name=C]', tab => { tab.selected = false; });
	await page.$eval('[name=B]', tab => {
		tab.disabled = true;
		tab.disabled = false;
	});
	await settleTabs(page);
	assert.deepEqual(await indices(), [-1, -1]);
});

test('sibling removal and moving the selected tab preserve selection and entry', async t => {
	const names = ['A', 'B', 'C'];
	const { page } = await tabs(t, names, 'A', []);
	async function check() {
		await settleTabs(page);
		assert.deepEqual(await page.$eval('c-tabs', host => [
			host.selected?.name, ...Array.from(host.children, tab => tab.tabIndex),
		]), ['A', ...names.map(name => name === 'A' ? 0 : -1)]);
	}
	await page.$eval('[name=C]', tab => tab.remove());
	names.pop();
	await check();
	await page.$eval('c-tabs', host => host.append(host.selected));
	names.reverse();
	await check();
});

test('detached deselection preserves keyboard entry after removal', async t => {
	const names = ['A', 'B', 'C', 'D'];
	const { page, check } = await tabs(t, names, 'A', ['B']);
	await page.$eval('c-tabs', host => {
		host.before(document.createElement('button'));
		const tab = host.selected;
		tab.remove();
		tab.selected = false;
	});
	names.shift();
	await settleTabs(page);
	assert.deepEqual(await page.$$eval('c-tab', tabs => tabs.map(tab => tab.tabIndex)),
		[-1, 0, -1]);
	await page.focus('button');
	await page.keyboard.press('Tab');
	assert.deepEqual(await page.$eval('c-tabs', host => [
		document.activeElement.name, host.selected == null, window.clicks,
	]), ['C', true, []]);
	await check('Enter', 'C');
});

for (const change of ['selected', 'disabled']) {
	test(`detached ${change} change preserves selection and tabIndex`, async t => {
		const disabled = change === 'disabled';
		const { page } = await tabs(t, ['A', 'B'], 'A', disabled ? ['B'] : []);
		const expected = ['A', true, disabled ? 5 : -1];
		const state = host => [host.selected?.name, host.firstElementChild.selected, window.detached.tabIndex];
		const immediate = await page.$eval('c-tabs', (host, disabled) => {
			const tab = window.detached = host.lastElementChild;
			tab.remove();
			tab.tabIndex = disabled ? 5 : -1;
			if (disabled) tab.disabled = false;
			else tab.selected = true;
			return [host.selected?.name, host.firstElementChild.selected, tab.tabIndex];
		}, disabled);
		assert.deepEqual(immediate, expected);
		await settleTabs(page);
		assert.deepEqual(await page.$eval('c-tabs', state), expected);
	});
}

for (const select of [true, false]) {
	test(`recovery cannot ${select ? 'clear' : 'grant'} entry on a detached tab`, async t => {
		const { page } = await tabs(t, ['A', 'B', 'C'], 'A', select ? [] : ['C']);
		await page.$eval('c-tabs', host => host.selected.remove());
		await settleTabs(page);
		assert.equal(await page.$eval('[name=B]', tab => tab.tabIndex), 0);
		const immediate = await page.$eval('c-tabs', (host, select) => {
			const tab = window.detached = host.firstElementChild;
			tab.remove();
			tab.tabIndex = 5;
			const remaining = host.firstElementChild;
			if (select) remaining.selected = true;
			else remaining.disabled = false;
			return [tab.tabIndex, remaining.tabIndex];
		}, select);
		assert.deepEqual(immediate, [5, 0]);
		await settleTabs(page);
		assert.deepEqual(await page.$eval('[name=C]', tab => [
			window.detached.tabIndex, tab.tabIndex,
		]), [5, 0]);
	});
}

test('explicit clear survives same-turn reinsertion of the selected tab', async t => {
	const page = await selectedTabsPage(t);
	await checkSelection(page, 'A');
	await page.$eval('c-tabs', host => {
		const tab = host.selected;
		tab.remove();
		host.selected = undefined;
		host.append(tab);
	});
	await settleTabs(page);
	await checkSelection(page, null, ['B', 'A']);
	await page.click('c-tab[name=B]');
	await checkSelection(page, 'B', ['B', 'A']);
});
