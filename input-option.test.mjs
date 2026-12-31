import assert from 'node:assert/strict';
import process from 'node:process';
import test from 'node:test';
import { build } from 'esbuild-wasm';
import puppeteer from 'puppeteer';

async function setup(t) {
	const bundle = await build({
		stdin: {
			contents: `
				import './ui/field.ts';
				import './ui/form.ts';
				import './ui/input-option.ts';
				import './ui/option.ts';
				import './ui/autocomplete.ts';
				import './ui/autocomplete-dynamic.ts';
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

const cityState = page =>
	page.$eval('c-input-option', el => ({
		selected: el.selected?.value,
		text: el.querySelector('input').value,
		value: el.value,
		valid: el.checkValidity(),
		data: new FormData(el.closest('form')).get('city'),
	}));

const selectBoston = page => page.$eval('c-input-option', el => {
	const option = document.querySelector('c-option[value="BOS"]') ??
		document.createElement('c-option');
	option.textContent = 'Boston';
	option.value = 'BOS';
	el.selected = option;
});

test('c-input-option preserves custom text and selected values', async t => {
	const page = await setup(t);
	await page.setContent(`
		<form>
			<c-field>
				<c-input-option name="city" rules="required"></c-input-option>
			</c-field>
			<button>Next</button>
		</form>
	`);
	const input = await page.waitForSelector('c-input-option input');
	const state = () => cityState(page);

	await input.focus();
	await page.keyboard.type('Boston');
	const boston = {
		text: 'Boston',
		value: 'Boston',
		valid: true,
		data: 'Boston',
	};
	assert.deepEqual(await state(), boston);
	await page.keyboard.press('Tab');
	assert.equal(
		await page.evaluate(() => document.activeElement.localName),
		'button',
	);
	assert.deepEqual(await state(), boston);

	await input.evaluate(el => el.select());
	await page.keyboard.press('Backspace');
	assert.deepEqual(await state(), {
		text: '',
		valid: false,
		data: null,
	});
	await page.keyboard.type('Denver');
	assert.deepEqual(await state(), {
		text: 'Denver',
		value: 'Denver',
		valid: true,
		data: 'Denver',
	});

	const selected = {
		selected: 'BOS',
		text: 'Boston',
		value: 'BOS',
		valid: true,
		data: 'BOS',
	};
	const denver = { text: 'Denver', value: 'Denver', valid: true, data: 'Denver' };
	async function checkReplacement(input, autocomplete = false) {
		async function checkDeselection() {
			if (!autocomplete) return;
			const option = await page.$eval('c-option[value="BOS"]', o => ({
				selected: o.selected,
				ariaSelected: o.getAttribute('aria-selected'),
			}));
			assert.equal(option.selected, false);
			assert.notEqual(option.ariaSelected, 'true');
			await page.$eval('c-autocomplete', el => {
				el.append(document.createElement('c-option'));
			});
		}
		await input.focus();
		await selectBoston(page);
		await page.keyboard.press('Tab');
		assert.deepEqual(await state(), selected);

		await input.evaluate(el => el.select());
		await page.keyboard.type('Denver');
		await checkDeselection();
		assert.deepEqual(await state(), denver);
		await page.keyboard.press('Tab');
		assert.deepEqual(await state(), denver);

		await selectBoston(page);
		await input.evaluate(el => el.select());
		await page.keyboard.press('Backspace');
		await checkDeselection();
		assert.deepEqual(await state(), { text: '', valid: false, data: null });
		await selectBoston(page);
		await page.keyboard.press('Tab');
		assert.deepEqual(await state(), selected);
	}
	await checkReplacement(input);
	const external = await page.$eval('c-input-option', el => {
		const option = el.selected;
		option.selected = true;
		document.body.append(option);
		return option.selected;
	});
	assert.equal(external, true);
	await input.evaluate(el => el.select());
	await page.keyboard.type('Denver');
	assert.equal(await page.$eval('c-option', o => o.selected), true);

	await page.setContent(`
		<form>
			<c-field>
				<c-input-option name="city" rules="required"></c-input-option>
				<c-autocomplete>
					<c-option value="BOS">Boston</c-option>
					<c-option value="NY">New York</c-option>
				</c-autocomplete>
			</c-field>
			<button>Next</button>
		</form>
	`);
	const combo = await page.waitForSelector('c-input-option input[role="combobox"]');
	await page.focus('c-input-option input');
	await page.keyboard.type('NYC');
	await page.keyboard.press('Tab');
	assert.deepEqual(await state(), {
		text: 'NYC',
		value: 'NYC',
		valid: true,
		data: 'NYC',
	});
	await page.$eval('c-input-option', el => (el.value = 'NY'));
	assert.deepEqual(await state(), {
		selected: 'NY',
		text: 'New York',
		value: 'NY',
		valid: true,
		data: 'NY',
	});
	await checkReplacement(combo, true);
});

async function cityAutocomplete(t, tag = 'c-autocomplete') {
	const page = await setup(t);
	await page.setContent(`
		<form>
			<c-field>
				<c-input-option name="city"></c-input-option>
				<${tag} ${tag === 'c-autocomplete-dynamic' ? 'debounce="300"' : ''}>
					<c-option id="boston" value="BOS">Boston</c-option>
					<c-option id="boise" value="BOI">Boise</c-option>
					<span slot="empty">No results</span>
				</${tag}>
			</c-field>
		</form>
	`);
	const input = await page.waitForSelector('input[role="combobox"]');
	return { page, input };
}

async function searchCities(t) {
	const { page, input } = await cityAutocomplete(t, 'c-autocomplete-dynamic');
	const menu = await page.$('c-autocomplete-dynamic');
	await menu.evaluate(el => {
		el.terms = [];
		el.addEventListener('search', ev => el.terms.push(ev.detail));
	});
	await input.focus();
	await page.keyboard.type('Bo');
	await page.waitForFunction(el => el.terms.includes('Bo'), {}, menu);
	const check = async (active, empty = false) => {
		assert.deepEqual(await menu.evaluate((el, native) => ({
			open: el.open,
			text: native.value,
			terms: el.terms,
			active: native.getAttribute('aria-activedescendant'),
			focused: el.options.filter(o => o.focused).map(o => o.id),
			empty: el.querySelector('[slot=empty]').getBoundingClientRect().height > 0,
		}), input), {
			open: true, text: 'Bo', terms: ['Bo'], active,
			focused: active ? [active] : [], empty,
		});
	};
	await check('boston');
	return { page, input, check };
}

for (const last of [false, true]) {
	for (const immediate of [false, true]) {
		test(`dynamic hidden Boston: last=${last}, immediate Enter=${immediate}`, async t => {
			const { page, input, check } = await searchCities(t);
			if (last) await page.$eval('#boise', o => o.hidden = true);
			await input.evaluate((native, enter) => {
				document.querySelector('#boston').hidden = true;
				if (enter) native.dispatchEvent(new KeyboardEvent('keydown', {
					key: 'Enter', bubbles: true, cancelable: true,
				}));
			}, immediate);
			if (!immediate) {
				await check(null, last);
				await page.keyboard.press('Enter');
			}
			assert.deepEqual(await cityState(page), {
				text: 'Bo', value: 'Bo', valid: true, data: 'Bo',
			});
		});
	}
}

test('dynamic hidden results preserve visible focus and recover from empty', async t => {
	const { page, check } = await searchCities(t);
	const hide = (id, hidden) => page.$eval(id, (o, v) => o.hidden = v, hidden);
	await hide('#boise', true);
	await check('boston');
	await hide('#boise', false);
	await check('boston');
	await hide('#boston', true);
	await check(null);
	await hide('#boise', true);
	await check(null, true);
	await hide('#boise', false);
	await check(null);
	await page.keyboard.press('ArrowDown');
	await check('boise');
	await page.keyboard.press('Enter');
	assert.deepEqual(await cityState(page), {
		selected: 'BOI', text: 'Boise', value: 'BOI', valid: true, data: 'BOI',
	});
});

test('dynamic autocomplete clears focus when only the active result is removed', async t => {
	const { page, input } = await cityAutocomplete(t, 'c-autocomplete-dynamic');
	const menu = await page.$('c-autocomplete-dynamic');
	await menu.evaluate(el => {
		el.terms = [];
		el.addEventListener('search', ev => el.terms.push(ev.detail));
	});
	const state = () => menu.evaluate((el, native) => ({
		open: el.open,
		text: native.value,
		terms: el.terms,
		active: native.getAttribute('aria-activedescendant'),
		visible: el.options.filter(o => !o.hidden).map(o => o.id),
		focused: el.options.filter(o => o.focused).map(o => o.id),
		selected: el.options.some(o => o.selected),
	}), input);

	await input.focus();
	await page.keyboard.type('Bo');
	await page.waitForFunction(el =>
		el.terms.includes('Bo') && el.querySelector('#boston').focused, {}, menu);
	const remaining = {
		open: true, text: 'Bo', terms: ['Bo'], active: null,
		visible: ['boise'], focused: [], selected: false,
	};
	assert.deepEqual(await state(), {
		...remaining, active: 'boston', visible: ['boston', 'boise'], focused: ['boston'],
	});
	await page.$eval('#boston', option => option.remove());
	await page.waitForFunction(el => el.options.length === 1, {}, menu);
	assert.deepEqual(await state(), remaining);

	await page.keyboard.press('ArrowDown');
	assert.deepEqual(await state(), {
		...remaining, active: 'boise', focused: ['boise'],
	});
	assert.ok(await input.evaluate(native =>
		document.getElementById(native.getAttribute('aria-activedescendant')) ===
			document.querySelector('c-option[value="BOI"]')));
});

test('dynamic Enter preserves Boston when Boise arrives after search', async t => {
	const { page, input } = await cityAutocomplete(t, 'c-autocomplete-dynamic');
	const menu = await page.$('c-autocomplete-dynamic');
	await menu.evaluate(el => {
		el.querySelector('#boise').remove();
		el.terms = [];
		el.addEventListener('search', ev => el.terms.push(ev.detail));
	});
	await input.focus();
	await page.keyboard.type('Bo');
	await page.waitForFunction(el =>
		el.terms.includes('Bo') && el.querySelector('#boston').focused, {}, menu);
	await menu.evaluate(el => el.insertAdjacentHTML('beforeend',
		'<c-option id="boise" value="BOI">Boise</c-option>',
	));
	await page.waitForFunction(el => el.options.length === 2, {}, menu);
	assert.deepEqual(await menu.evaluate((el, native) => ({
		open: el.open,
		terms: el.terms,
		text: native.value,
		active: document.getElementById(native.getAttribute('aria-activedescendant'))
			=== el.querySelector('#boston'),
		focused: el.options.filter(o => o.focused).map(o => o.id),
		selected: el.options.some(o => o.selected),
	}), input), {
		open: true, terms: ['Bo'], text: 'Bo', active: true,
		focused: ['boston'], selected: false,
	});
	await page.keyboard.press('Enter');
	assert.deepEqual(await cityState(page), {
		selected: 'BOS', text: 'Boston', value: 'BOS', valid: true, data: 'BOS',
	});
});

for (const pending of [true, false]) {
	test(`dynamic Enter after ${pending ? 'pending Boise edit' : 'settled Bo and ArrowDown'}`, async t => {
		const { page, input } = await cityAutocomplete(t, 'c-autocomplete-dynamic');
		const menu = await page.$('c-autocomplete-dynamic');
		await menu.evaluate(el => {
			el.terms = [];
			el.firstSearch = new Promise(resolve => {
				el.addEventListener('search', ev => {
					el.terms.push(ev.detail);
					for (const option of el.querySelectorAll('c-option'))
						option.hidden = !option.textContent.startsWith(ev.detail);
					resolve();
				});
			});
		});
		const checkFocus = async id => {
			assert.deepEqual(await input.evaluate(el => [
				el.getAttribute('aria-activedescendant'),
				...Array.from(document.querySelectorAll('c-option'))
					.filter(o => o.focused).map(o => o.id),
			]), id ? [id, id] : [null]);
		};
		await input.focus();
		await page.keyboard.type('Bo');
		await menu.evaluate(el => el.firstSearch);
		await checkFocus('boston');
		if (pending) {
			await page.keyboard.type('ise');
			await page.keyboard.press('Enter');
			const custom = { text: 'Boise', value: 'Boise', valid: true, data: 'Boise' };
			assert.deepEqual(await cityState(page), custom);
			await checkFocus(null);
			assert.deepEqual(await menu.evaluate(el => el.terms), ['Bo']);
			await new Promise(resolve => setTimeout(resolve, 500));
			assert.deepEqual(await cityState(page), custom);
		} else await page.keyboard.press('ArrowDown');
		await checkFocus('boise');
		await page.keyboard.press('Enter');
		assert.deepEqual(await cityState(page), {
			selected: 'BOI', text: 'Boise', value: 'BOI', valid: true, data: 'BOI',
		});
		assert.deepEqual(await menu.evaluate(el => el.terms), pending ? ['Bo', 'Boise'] : ['Bo']);
	});
}

for (const suffix of ['ise', 'z', '']) {
	test(`local autocomplete Enter on Bo${suffix || ' → ArrowDown'}`, async t => {
		const { page, input } = await cityAutocomplete(t);
		await input.focus();
		await page.keyboard.type('Bo');
		await page.waitForFunction(() => document.querySelector('#boston').focused);
		if (suffix) await page.keyboard.type(suffix);
		else await page.keyboard.press('ArrowDown');
		await page.keyboard.press('Enter');

		const expected = suffix === 'z'
			? { text: 'Boz', value: 'Boz', valid: true, data: 'Boz' }
			: { selected: 'BOI', text: 'Boise', value: 'BOI', valid: true, data: 'BOI' };
		assert.deepEqual(await cityState(page), expected);
		await page.$eval('c-autocomplete', el =>
			new Promise(resolve => setTimeout(resolve, el.debounce + 50)),
		);
		assert.deepEqual(await cityState(page), expected);
		assert.deepEqual(
			await page.$$eval('c-option', options =>
				options.filter(o => o.selected).map(o => o.value),
			),
			suffix === 'z' ? [] : ['BOI'],
		);
		if (suffix !== 'z')
			assert.equal(await page.$eval('c-autocomplete', el => el.open), false);
	});
}

test('autocomplete clears and restores active focus across empty results', async t => {
	const { page, input } = await cityAutocomplete(t);
	const check = async active => {
		assert.deepEqual(
			await input.evaluate(el => [
				el.getAttribute('aria-expanded'),
				el.getAttribute('aria-activedescendant'),
				...Array.from(document.querySelectorAll('c-option'), o => [
					o.hidden,
					o.focused,
				]),
			]),
			[
				'true',
				active,
				[!active, active === 'boston'],
				[!active, active === 'boise'],
			],
		);
	};
	await input.focus();
	await page.keyboard.type('Bo');
	await page.waitForFunction(() => document.querySelector('#boston').focused);
	await page.keyboard.press('ArrowDown');
	await check('boise');
	await page.keyboard.type('z');
	await page.waitForFunction(() => document.querySelector('#boise').hidden);
	await check(null);
	await page.keyboard.press('Backspace');
	await page.waitForFunction(() => !document.querySelector('#boston').hidden);
	await check('boston');
	await page.keyboard.press('Enter');
	assert.deepEqual(
		await input.evaluate(el => [
			el.value,
			document.querySelector('#boston').selected,
			new FormData(el.closest('form')).get('city'),
		]),
		['Boston', true, 'BOS'],
	);
});

test('dynamic autocomplete updates empty feedback as async results change', async t => {
	const page = await setup(t);
	await page.setContent(`
		<c-field>
			<c-input-option></c-input-option>
			<c-autocomplete-dynamic debounce="100">
				<span slot="empty">No results</span>
			</c-autocomplete-dynamic>
		</c-field>
	`);
	const input = await page.waitForSelector('input[role="combobox"]');
	const menu = await page.$('c-autocomplete-dynamic');
	await menu.evaluate(el => {
		el.searches = [];
		el.addEventListener('search', event => el.searches.push(event.detail));
	});
	await input.focus();
	await page.keyboard.type('Bo');
	await page.waitForFunction(el => el.searches.includes('Bo'), {}, menu);

	async function check(visible) {
		const state = await menu.evaluate(el => {
			const rendered = Array.from(el.children).filter(child => {
				const range = document.createRange();
				range.selectNodeContents(child);
				return range.getBoundingClientRect().height > 0;
			});
			return {
				open: el.open,
				searches: el.searches,
				visible: rendered.map(child => child.textContent),
			};
		});
		assert.deepEqual(state, { open: true, searches: ['Bo'], visible });
		assert.equal(await input.evaluate(el => el.value), 'Bo');
	}

	await check(['No results']);
	await menu.evaluate(el =>
		el.insertAdjacentHTML('beforeend', '<c-option>Boston</c-option>'),
	);
	await check(['Boston']);
	await menu.evaluate(el => el.querySelector('c-option').remove());
	await check(['No results']);
});

test('dynamic autocomplete clears active focus when the last result is removed', async t => {
	const page = await setup(t);
	await page.setContent(`
		<c-field>
			<c-input-option></c-input-option>
			<c-autocomplete-dynamic>
				<c-option id="bos">Boston</c-option>
				<span slot="empty">No results</span>
			</c-autocomplete-dynamic>
		</c-field>
	`);
	const input = await page.waitForSelector('input[role="combobox"]');
	const menu = await page.$('c-autocomplete-dynamic');
	await menu.evaluate(el => {
		el.searches = [];
		el.addEventListener('search', event => el.searches.push(event.detail));
	});
	const checkFocus = async (term, id) => {
		await page.waitForFunction((el, term) => el.searches.at(-1) === term, {}, menu, term);
		assert.deepEqual(await menu.evaluate(el =>
			el.options.filter(option => option.focused).map(option => option.id),
		), [id]);
		assert.equal(await input.evaluate(el =>
			el.getAttribute('aria-activedescendant'),
		), id);
	};

	await input.focus();
	await page.keyboard.type('Bo');
	await checkFocus('Bo', 'bos');
	assert.equal(await menu.evaluate(el => el.open), true);
	const boston = await menu.$('#bos');
	await boston.evaluate(el => el.remove());
	assert.deepEqual(await menu.evaluate(el => ({
		open: el.open,
		searches: el.searches,
		empty: el.querySelector('[slot="empty"]').getBoundingClientRect().height > 0,
	})), { open: true, searches: ['Bo'], empty: true });
	assert.deepEqual(await input.evaluate(el => ({
		text: el.value,
		selected: !!el.closest('c-input-option').selected,
		active: el.getAttribute('aria-activedescendant'),
	})), { text: 'Bo', selected: false, active: null });

	await menu.evaluate((el, option) => el.append(option), boston);
	assert.equal(await boston.evaluate(el => !!el.focused), false);
	assert.equal(await input.evaluate(el => el.getAttribute('aria-activedescendant')), null);
	await boston.evaluate(el => el.remove());

	await menu.evaluate(el =>
		el.insertAdjacentHTML('beforeend', '<c-option id="boise">Boise</c-option>'),
	);
	await page.keyboard.type('i');
	await checkFocus('Boi', 'boise');
});

test('dynamic autocomplete tracks consumer results at search time', async t => {
	const page = await setup(t);
	await page.setContent(`
		<c-field>
			<c-input-option></c-input-option>
			<c-autocomplete-dynamic>
				<c-option id="first">Boston</c-option>
			</c-autocomplete-dynamic>
		</c-field>
	`);
	const input = await page.waitForSelector('input[role="combobox"]');
	const menu = await page.$('c-autocomplete-dynamic');
	await menu.evaluate(el =>
		el.addEventListener('search', event => {
			el.dataset.term = event.detail;
		}),
	);
	const search = async (term, active) => {
		await page.keyboard.type(term.at(-1));
		await page.waitForFunction(
			(el, value) => el.dataset.term === value,
			{},
			menu,
			term,
		);
		assert.equal(
			await input.evaluate(el =>
				el.getAttribute('aria-activedescendant'),
			),
			active,
		);
	};
	await input.focus();
	await search('B', 'first');
	await search('Bx', 'first');
	assert.equal(await page.$eval('#first', el => el.hidden), false);
	await menu.evaluate(el => el.replaceChildren());
	await search('Bxy', null);
	await menu.evaluate(
		el => (el.innerHTML = '<c-option id="new">Denver</c-option>'),
	);
	await search('Bxyz', 'new');
});

test('debounced autocomplete respects focus transfer and option clicks', async t => {
	const page = await setup(t);
	for (const mode of ['pointer', 'keyboard', 'select']) {
		await t.test(mode, async () => {
			await page.setContent(`
				<form>
					<c-field>
						<c-input-option name="city"></c-input-option>
						<c-autocomplete debounce="300">
							<c-option id="boston" value="BOS">Boston</c-option>
						</c-autocomplete>
					</c-field>
					<input name="street" id="street">
				</form>
			`);
			const input = await page.waitForSelector('input[role="combobox"]');
			const data = () => page.$eval('form', form =>
				Object.fromEntries(new FormData(form)),
			);
			await input.focus();
			await page.keyboard.type('Bo');
			if (mode === 'keyboard') {
				await page.keyboard.press('Tab');
				if (!(await page.$eval('#street', el => el.matches(':focus'))))
					await page.keyboard.press('Tab');
			} else if (mode === 'pointer') await page.click('#street');
			if (mode !== 'select') await page.keyboard.type('12');
			await new Promise(resolve => setTimeout(resolve, 600));

			if (mode === 'select') {
				const option = await page.evaluateHandle(
					() => document.querySelector('#boston').rendered,
				);
				await option.click();
				assert.equal((await data()).city, 'BOS');
				return;
			}
			assert.deepEqual(
				await input.evaluate(el => [
					document.activeElement.id,
					document.querySelector('c-autocomplete').open,
					el.getAttribute('aria-expanded'),
					el.getAttribute('aria-activedescendant'),
				]),
				['street', false, 'false', null],
			);
			await page.click('#street');
			assert.deepEqual(await data(), { city: 'Bo', street: '12' });
			assert.ok(await page.$eval('#street', el => el.matches(':focus')));
		});
	}
});

test('Escape keeps autocomplete dismissed during debounce', async t => {
	const page = await setup(t);
	await page.setContent(`
		<c-field>
			<c-input-option></c-input-option>
			<c-autocomplete debounce="400">
				<c-option id="bos" value="BOS">Boston</c-option>
				<c-option id="bou" value="BOU">Boulder</c-option>
			</c-autocomplete>
		</c-field>
	`);
	const input = await page.waitForSelector('input[role="combobox"]');
	const waitForBoston = () => page.waitForFunction(el =>
		el.ariaExpanded === 'true' &&
		el.getAttribute('aria-activedescendant') === 'bos' &&
		document.querySelector('#bos').rendered?.checkVisibility(),
		{}, input);
	await input.focus();
	await page.keyboard.type('B');
	await waitForBoston();
	await page.keyboard.type('o');
	await page.keyboard.press('Escape');
	await new Promise(resolve => setTimeout(resolve, 700));
	assert.equal(await page.$eval('c-autocomplete', el => el.open), false);
	assert.deepEqual(await input.evaluate(el => ({
		expanded: el.ariaExpanded,
		active: el.getAttribute('aria-activedescendant'),
		focused: document.activeElement === el,
		text: el.value,
	})), { expanded: 'false', active: null, focused: true, text: 'Bo' });

	await page.keyboard.press('ArrowDown');
	await waitForBoston();
	await page.keyboard.press('Enter');
	assert.equal(await page.$eval('c-input-option', el => el.selected?.value), 'BOS');

	await page.waitForFunction(el => el.ariaExpanded === 'false' &&
		!document.querySelector('#bos').rendered?.checkVisibility(), {}, input);
	await input.evaluate(el => el.select());
	await page.keyboard.type('B');
	await waitForBoston();
	await page.keyboard.type('o');
	await page.keyboard.press('Escape');
	await page.waitForFunction(el => el.ariaExpanded === 'false', {}, input);
	await page.keyboard.type('u');
	assert.equal(await input.evaluate(el => el.ariaExpanded), 'false');
	await page.waitForFunction(el =>
		el.ariaExpanded === 'true' && el.getAttribute('aria-activedescendant') === 'bou',
		{}, input);
	assert.equal(await page.$eval('#bos', el => el.hidden), true);
});

for (const cancel of [false, true]) {
	test(`dynamic search reports defaultPrevented=${cancel} to later listeners`, async t => {
		const { page, input } = await cityAutocomplete(t, 'c-autocomplete-dynamic');
		await page.$eval('c-autocomplete-dynamic', (el, cancel) => {
			el.addEventListener('search', event => {
				if (cancel) event.preventDefault();
			});
			window.searchResult = new Promise(resolve => {
				el.addEventListener('search', ({ detail, cancelable, defaultPrevented }) =>
					resolve({ detail, cancelable, defaultPrevented }),
				);
			});
		}, cancel);
		await input.type('Bo');
		assert.deepEqual(await page.evaluate(() => window.searchResult), {
			detail: 'Bo',
			cancelable: true,
			defaultPrevented: cancel,
		});
	});
}

test('dynamic autocomplete searches once per edit and keyboard reopen', async t => {
	const page = await setup(t);
	await page.setContent(`
		<c-field>
			<c-input-option></c-input-option>
			<c-autocomplete-dynamic debounce="300">
				<c-option value="BOS">Boston</c-option>
			</c-autocomplete-dynamic>
		</c-field>
	`);
	const input = await page.waitForSelector('input[role="combobox"]');
	const menu = await page.$('c-autocomplete-dynamic');
	await menu.evaluate(el => {
		window.terms = [];
		el.addEventListener('search', event => window.terms.push(event.detail));
	});
	const terms = () => page.evaluate(() => window.terms);
	const isOpen = () => menu.evaluate(el => el.open);

	await input.focus();
	assert.equal(await isOpen(), false);
	await page.keyboard.type('B');
	await new Promise(resolve => setTimeout(resolve, 500));
	assert.deepEqual(await terms(), ['B']);
	assert.equal(await isOpen(), true);
	await page.keyboard.type('o');
	await new Promise(resolve => setTimeout(resolve, 500));
	assert.deepEqual(await terms(), ['B', 'Bo']);

	await page.keyboard.press('Escape');
	await page.waitForFunction(el => !el.open, {}, menu);
	await page.keyboard.press('ArrowDown');
	await page.waitForFunction(
		el => el.open && el.querySelector('c-option').rendered?.checkVisibility(),
		{},
		menu,
	);
	assert.deepEqual(await terms(), ['B', 'Bo', 'Bo']);

	await page.keyboard.type('s');
	await page.keyboard.press('Escape');
	await new Promise(resolve => setTimeout(resolve, 500));
	assert.equal(await isOpen(), false);
	assert.deepEqual(await terms(), ['B', 'Bo', 'Bo']);
	await page.keyboard.press('ArrowDown');
	await page.waitForFunction(el => el.open, {}, menu);
	assert.deepEqual(await terms(), ['B', 'Bo', 'Bo', 'Bos']);
});

test('dynamic autocomplete cancels stale searches across refocus', async t => {
	const page = await setup(t);
	await page.setContent(`
		<c-field>
			<c-input-option></c-input-option>
			<c-autocomplete-dynamic debounce="300"></c-autocomplete-dynamic>
		</c-field>
		<button>Next</button>
	`);
	const input = await page.waitForSelector('input[role="combobox"]');
	const menu = await page.$('c-autocomplete-dynamic');
	await menu.evaluate(el =>
		el.addEventListener('search', event => {
			el.dataset.term = event.detail;
		}),
	);
	await input.focus();
	await page.keyboard.type('B');
	await page.focus('button');
	await input.focus();
	await new Promise(resolve => setTimeout(resolve, 600));
	assert.equal(await menu.evaluate(el => el.dataset.term), undefined);
	await page.keyboard.type('o');
	await new Promise(resolve => setTimeout(resolve, 600));
	assert.equal(await menu.evaluate(el => el.dataset.term), 'Bo');
});

for (const autocomplete of [false, true]) {
	const mode = autocomplete ? 'with autocomplete' : 'standalone';
	test(`native reset restores a custom c-input-option default ${mode}`, async t => {
		const page = await setup(t);
		const menu = autocomplete
			? '<c-autocomplete><c-option value="BOS">Boston</c-option></c-autocomplete>'
			: '';
		await page.setContent(`
			<form>
				<c-field>
					<c-input-option name="city" rules="required" value="Denver"></c-input-option>
					${menu}
				</c-field>
				<button type="reset">Reset</button>
			</form>
		`);
		await page.waitForSelector(
			autocomplete ? 'input[role="combobox"]' : 'c-input-option input',
		);
		const initial = { text: 'Denver', value: 'Denver', valid: true, data: 'Denver' };
		assert.deepEqual(await cityState(page), initial);
		await selectBoston(page);
		assert.deepEqual(await cityState(page), {
			selected: 'BOS',
			text: 'Boston',
			value: 'BOS',
			valid: true,
			data: 'BOS',
		});
		if (autocomplete)
			assert.equal(await page.$eval('c-option', o => o.selected), true);
		await page.click('button');
		assert.deepEqual(await cityState(page), initial);
		if (autocomplete)
			assert.equal(await page.$eval('c-option', o => o.selected), false);

		await selectBoston(page);
		await page.focus('c-input-option input');
		await page.$eval('form', form => form.reset());
		assert.deepEqual(await cityState(page), initial);
	});
}

for (const term of ['B', 'Bo', 'Boi']) {
	test(`dynamic autocomplete selects the announced city after searching ${term}`, async t => {
		const page = await setup(t);
		await page.setContent(`
			<form>
				<c-field>
					<c-input-option name="city"></c-input-option>
					<c-autocomplete-dynamic>
						<c-option id="boston" value="BOS">Boston</c-option>
						<c-option id="boise" value="BOI">Boise</c-option>
					</c-autocomplete-dynamic>
				</c-field>
			</form>
		`);
		const input = await page.waitForSelector('input[role="combobox"]');
		const search = async text => {
			const menu = await page.$('c-autocomplete-dynamic');
			await menu.evaluate(el => {
				el.result = new Promise(resolve =>
					el.addEventListener('search', ev => resolve(ev.detail), {
						once: true,
					}),
				);
			});
			await page.keyboard.type(text.at(-1));
			assert.equal(await menu.evaluate(el => el.result), text);
		};
		const check = async active => {
			assert.deepEqual(
				await input.evaluate(el => [
					el.getAttribute('aria-activedescendant'),
					...Array.from(document.querySelectorAll('c-option'))
						.filter(o => o.focused)
						.map(o => o.id),
				]),
				active ? [active, active] : [null],
			);
		};

		await input.focus();
		await search('B');
		await check('boston');
		if (term === 'Bo') {
			await page.keyboard.press('ArrowDown');
			await check('boise');
			await search('Bo');
			await check('boston');
		}
		if (term === 'Boi') {
			await page.$eval('c-autocomplete-dynamic', el => {
				el.addEventListener('search', ev => {
					el.querySelector('#boston').hidden = true;
					el.querySelector('#boise').hidden = ev.detail === 'Bo';
				});
			});
			await search('Bo');
			await check(null);
			await search('Boi');
			await check('boise');
		}
		await page.keyboard.press('Enter');
		assert.deepEqual(
			await input.evaluate(el => [
				document.querySelector('#boston').selected,
				document.querySelector('#boise').selected,
				new FormData(el.closest('form')).get('city'),
			]),
			term === 'Boi' ? [false, true, 'BOI'] : [true, false, 'BOS'],
		);
	});
}

test('setFormData replaces focused custom text and survives Tab', async t => {
	const page = await setup(t);
	await page.setContent(`
		<c-form>
			<c-field>
				<c-input-option name="city" rules="required"></c-input-option>
			</c-field>
			<button>Next</button>
		</c-form>
	`);
	const input = await page.waitForSelector('c-input-option input');
	const state = () => page.$eval('c-input-option', el => ({
		focus: document.activeElement.localName,
		selected: el.selected ?? null,
		text: el.querySelector('input').value,
		value: el.value,
		city: el.closest('c-form').getFormData().city,
		valid: el.checkValidity(),
	}));
	const expected = (city, focus) => ({
		focus, selected: null, text: city, value: city, city, valid: true,
	});

	await input.type('Austin');
	assert.deepEqual(await state(), expected('Austin', 'input'));
	await page.$eval('c-form', form => form.setFormData({ city: 'Denver' }));
	assert.deepEqual(await state(), expected('Denver', 'input'));
	await page.keyboard.press('Tab');
	assert.deepEqual(await state(), expected('Denver', 'button'));

	await input.evaluate(el => el.select());
	await page.keyboard.type('Portland');
	await page.keyboard.press('Tab');
	assert.deepEqual(await state(), expected('Portland', 'button'));
});

test('setFormData restores a previously emptied standalone city', async t => {
	const page = await setup(t);
	await page.setContent(`
		<c-form>
			<c-field>
				<c-input-option name="city" rules="required"></c-input-option>
			</c-field>
			<button>Next</button>
		</c-form>
	`);
	const input = await page.waitForSelector('c-input-option input');
	await input.type('A');
	await page.keyboard.press('Backspace');
	await page.keyboard.press('Tab');

	const form = await page.$('c-form');
	const saved = await form.evaluateHandle(el => el.getFormData());
	assert.ok(await saved.evaluate(data =>
		Object.hasOwn(data, 'city') && data.city === undefined,
	));

	const state = () => page.$eval('c-input-option', el => ({
		selected: el.selected?.value,
		value: el.value,
		text: el.querySelector('input').value,
		valid: el.checkValidity(),
		city: el.closest('c-form').getFormData().city,
	}));
	const boston = {
		selected: 'BOS', value: 'BOS', text: 'Boston', valid: true, city: 'BOS',
	};
	await input.type('Austin');
	await form.evaluate((el, data) => el.setFormData(data), saved);
	const checkEmpty = async focus => {
		assert.equal(await page.evaluate(() => document.activeElement.localName), focus);
		assert.deepEqual(await state(), { text: '', valid: false });
		assert.ok(await page.$eval('c-input-option', el => el.selected === undefined));
	};
	await checkEmpty('input');
	await page.keyboard.press('Tab');
	await checkEmpty('button');

	await input.type('Denver');
	await page.keyboard.press('Tab');
	assert.deepEqual(await state(), {
		value: 'Denver', text: 'Denver', valid: true, city: 'Denver',
	});

	await selectBoston(page);
	assert.deepEqual(await state(), boston);
	await form.evaluate((el, data) => el.setFormData(data), saved);
	await checkEmpty('button');

	await selectBoston(page);
	assert.deepEqual(await state(), boston);
});

for (const mode of ['standalone', 'with autocomplete', 'with late input registration']) {
	const autocomplete = mode !== 'standalone';
	const late = mode === 'with late input registration';
	const city = '<c-input-option name="city" rules="required"></c-input-option>';
	test(`setFormData replaces a selected city with custom text ${mode}`, async t => {
		const page = await setup(t);
		const options = `
			<c-option value="BOS">Boston</c-option>
			<c-option value="SEA">Seattle</c-option>`;
		const menu = autocomplete
			? `<c-autocomplete>${late ? '' : options}</c-autocomplete>`
			: '';
		await page.setContent(`
			<c-form>
				<c-field>
					${late ? '' : city}
					${menu}
				</c-field>
				<button>Next</button>
			</c-form>
		`);
		if (late) {
			await page.$eval('c-field', (field, html) =>
				field.insertAdjacentHTML('afterbegin', html), city);
			await page.$eval('c-autocomplete', (el, html) => {
				el.innerHTML = html;
			}, options);
		}
		const input = await page.waitForSelector(
			autocomplete ? 'input[role="combobox"]' : 'c-input-option input',
		);
		const state = () => page.$eval('c-input-option', el => ({
			selected: el.selected?.value ?? null,
			text: el.querySelector('input').value,
			value: el.value,
			valid: el.checkValidity(),
			data: el.closest('c-form').getFormData(),
		}));
		if (autocomplete) {
			await input.type('Bo');
			await page.waitForFunction(() => document.querySelector('c-option').focused);
			await page.keyboard.press('Enter');
			await page.focus('button');
			assert.equal(await page.$eval('c-option', o => o.selected), true);
		} else await selectBoston(page);
		assert.deepEqual(await state(), {
			selected: 'BOS', text: 'Boston', value: 'BOS', valid: true, data: { city: 'BOS' },
		});
		await page.$eval('c-form', form => form.setFormData({ city: 'Denver' }));
		assert.deepEqual(await state(), {
			selected: null, text: 'Denver', value: 'Denver', valid: true, data: { city: 'Denver' },
		});
		assert.ok(await page.$eval('c-input-option', el => el.selected === undefined));
		if (autocomplete) {
			assert.equal(await page.$eval('c-option', o => o.selected), false);
			await selectBoston(page);
			await page.$eval('c-form', form => form.setFormData({ city: 'SEA' }));
			assert.deepEqual(await state(), {
				selected: 'SEA', text: 'Seattle', value: 'SEA', valid: true, data: { city: 'SEA' },
			});
			assert.equal(await page.$eval('[value="SEA"]', o => o.selected), true);
		} else await selectBoston(page);
		await page.$eval('c-input-option', el => { el.selected = undefined; });
		assert.deepEqual(await state(), { selected: null, text: '', valid: false, data: {} });
	});
}

test('autocomplete restores only visible focus on arrow reopen', async t => {
	const { page, input } = await cityAutocomplete(t);
	await input.focus();
	await page.keyboard.type('Bo');
	await page.waitForSelector('#boston[focused]');
	for (const hide of [false, true]) {
		await page.$eval('c-autocomplete', menu => menu.open = false);
		await page.waitForSelector('input[aria-expanded=false]');
		if (hide)
			await input.evaluate(el => {
				el.addEventListener('keydown', () => requestAnimationFrame(() => {
					document.querySelector('#boston').hidden = true;
				}), { capture: true, once: true });
			});
		await page.keyboard.press('ArrowDown');
		assert.deepEqual(await input.evaluate(async el => {
			await new Promise(requestAnimationFrame);
			return [
				el.getAttribute('aria-expanded'),
				el.getAttribute('aria-activedescendant'),
				document.querySelector('#boston').hidden,
				document.querySelector('#boston').focused,
			];
		}), ['true', hide ? null : 'boston', hide, !hide]);
	}
});
