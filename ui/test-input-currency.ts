import type { LocaleName } from './locale.js';
import { spec, type TestApi } from '@cxl/spec';
import {
	InputCurrency,
	Form,
	Field,
	Label,
	content,
	create,
	getRegisteredComponents,
} from './index.js';

function frame() {
	return new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
}

function enter(input: InputCurrency, value: string, event = 'input') {
	input.inputEl.value = value;
	input.inputEl.dispatchEvent(new Event(event, { bubbles: true }));
}

function createValidationForm(native: boolean) {
	if (!native) return new Form();
	const form = document.createElement('form');
	form.addEventListener('invalid', event => event.preventDefault(), true);
	return form;
}

function registerDotLocales(a: TestApi) {
	for (const [name, localeName, currencyCode] of [
		['gb', 'en-GB', 'GBP'], ['ca', 'en-CA', 'CAD'], ['in', 'en-IN', 'INR'],
	] as const) {
		const previous = content.registeredLocales[name];
		content.register({
			...content.locale.value,
			name: name as LocaleName,
			localeName,
			currencyCode,
			decimalSeparator: '.',
		});
		a.afterAll(() => {
			if (previous) content.register(previous);
			else delete content.registeredLocales[name];
		});
	}
}

export default spec('input-currency', a => {
	registerDotLocales(a);
	const previous = content.registeredLocales.fr;
	content.register({
		...content.locale.value,
		name: 'fr',
		localeName: 'fr-FR',
		decimalSeparator: ',',
		currencyCode: 'EUR',
	});
	const previousDe = content.registeredLocales.de;
	content.register({
		...content.locale.value,
		name: 'de' as LocaleName,
		localeName: 'de-DE',
		decimalSeparator: ',',
		currencyCode: 'EUR',
	});
	a.afterAll(() => {
		if (previousDe) content.register(previousDe);
		else delete content.registeredLocales.de;
		if (previous) content.register(previous);
		else delete content.registeredLocales.fr;
	});

	for (const [mode, rules] of Object.entries({ required: 'required', optional: '' })) {
		for (const [kind, blank] of Object.entries({ empty: '', whitespace: '   ' })) {
			a.test(`${kind} attributes leave ${mode} currency blank`, async a => {
				const form = new Form();
				form.innerHTML = `<c-input-currency locale="en" name="amount" rules="${rules}" value="${blank}"></c-input-currency>`;
				a.dom.append(form);
				const input = form.firstElementChild as InputCurrency;
				let submits = 0;
				form.addEventListener('submit', () => submits++);

				async function check(value?: number, display = '') {
					await frame();
					const invalid = !!rules && value === undefined;
					a.equal(input.value, value);
					a.equal(input.inputEl.value, display);
					a.equal(input.invalid, invalid);
					a.equal(form.getFormData().amount, value);
					submits = 0;
					form.submit();
					a.equal(submits, invalid ? 0 : 1);
				}

				await check();
				input.setAttribute('value', '12.34');
				await check(12.34, '$12.34');
				input.setAttribute('value', blank);
				await check();
				input.setAttribute('value', '0');
				await check(0, '$0.00');
				input.removeAttribute('value');
				await check();
			});
		}
	}

	a.test('accepts localized amounts with euro codes and names', async a => {
		const input = create(InputCurrency, { locale: 'fr' });
		a.dom.append(input);
		for (const currencyDisplay of ['code', 'name'] as const) {
			input.format = { currency: 'EUR', currencyDisplay };
			await frame();
			const display = new Intl.NumberFormat('fr-FR', { ...input.format, style: 'currency' });
			if (currencyDisplay === 'name') {
				enter(input, '1 euro 300 euros');
				a.ok(Number.isNaN(input.value));
			}
			enter(input, display.format(125) + ' ' + display.format(300));
			a.ok(Number.isNaN(input.value));
			enter(input, display.format(1234.56));
			a.equal(input.value, 1234.56);
		}
	});

	a.test('rejects localized short compact currency but accepts codes and names', async a => {
		const input = create(InputCurrency, { locale: 'fr' });
		a.dom.append(input);
		await frame();
		input.focus();
		const compact = new Intl.NumberFormat('fr-FR', {
			style: 'currency', currency: 'EUR', notation: 'compact',
		}).format(1200);
		enter(input, compact);
		input.inputEl.blur();
		a.equal(input.inputEl.value, compact);
		a.equal(input.checkValidity(), false);

		input.locale = 'en';
		await frame();
		await frame();
		input.format = { currency: 'MXN' };
		await frame();
		for (const text of ['MXN 1200', '1200 Mexican pesos']) {
			input.focus();
			enter(input, text);
			input.inputEl.blur();
			a.equal(input.value, 1200);
			a.ok(input.checkValidity());
		}
	});

	const cases = ['', '-'].flatMap(sign => [
		{ sign, overflow: sign + '9'.repeat(310), format: undefined, expected: 12.34 },
		{
			sign,
			overflow: sign + '17' + '0'.repeat(307),
			format: { maximumSignificantDigits: 1 },
			expected: 10,
		},
	]);
	for (const { sign, overflow, format, expected } of cases) {
		const mode = format ? 'rounded' : 'direct';
		a.test(`blocks ${sign || '+'} ${mode} currency overflow until corrected`, async a => {
			const form = new Form();
			const input = create(InputCurrency, { locale: 'en', name: 'amount', format });
			form.append(input);
			a.dom.append(form);
			await frame();
			const submitted: unknown[] = [];
			form.addEventListener('submit', () => submitted.push(form.getFormData().amount));
			input.focus();
			enter(input, overflow);
			enter(input, overflow, 'change');
			a.equal(input.inputEl.value, overflow);
			input.inputEl.blur();
			form.submit();
			a.equal(submitted.length, 0);
			a.equal(input.invalid, true);
			a.equal(input.inputEl.value, overflow);

			input.focus();
			enter(input, '12.34');
			input.inputEl.blur();
			a.equal(input.invalid, false);
			form.submit();
			a.equal(submitted.length, 1);
			a.equal(submitted[0], expected);
		});
	}

	a.test('programmatic NaN replaces an overflow edit with blank text', a => {
		const form = new Form();
		const input = create(InputCurrency, { name: 'amount' });
		form.append(input);
		a.dom.append(form);
		input.inputEl.focus();
		enter(input, '9'.repeat(310));
		form.setFormData({ amount: NaN });
		a.equal(input.inputValue, '');
		a.equal(form.checkValidity(), false);
	});

	a.test('clears overflow on optional blank or form replacement', async a => {
		const form = new Form();
		const input = create(InputCurrency, { locale: 'en', name: 'amount' });
		form.append(input);
		a.dom.append(form);
		await frame();
		input.focus();
		enter(input, '9'.repeat(310));
		a.equal(input.invalid, true);
		enter(input, '');
		input.inputEl.blur();
		a.equal(input.invalid, false);
		a.equal(input.value, undefined);
		a.equal(input.inputEl.value, '');

		input.focus();
		enter(input, '9'.repeat(310));
		a.equal(input.invalid, true);
		form.setFormData({ amount: 42 });
		a.equal(input.invalid, false);
		a.equal(input.value, 42);
		a.equal(input.inputEl.value, '$42.00');
	});

	a.test('accepts a registered decimal only when it is not active grouping', async a => {
		const previous = content.registeredLocales.dedot;
		content.register({
			...content.locale.value,
			name: 'dedot' as LocaleName,
			localeName: 'de-DE',
			decimalSeparator: '.',
			currencyCode: 'EUR',
		});
		try {
			const input = create(InputCurrency, { locale: 'dedot' });
			a.dom.append(input);
			await frame();
			enter(input, '1.234');
			a.equal(input.value, 1234);
			input.format = { useGrouping: false };
			await frame();
			enter(input, '12.34');
			a.equal(input.value, 12.34);
			enter(input, '12,34');
			a.equal(input.value, 12.34);
		} finally {
			if (previous) content.register(previous);
			else delete content.registeredLocales.dedot;
		}
	});

	a.testElement('refreshes a focused scaled amount replaced by the form', async a => {
		const form = new Form();
		const input = create(InputCurrency, { locale: 'en', name: 'amount' });
		form.append(input);
		a.dom.append(form);
		await frame();
		input.focus();
		input.format = { notation: 'scientific' };
		await frame();
		enter(input, '12345.60');
		a.equal(input.inputValue, '12345.60');
		form.setFormData({ amount: -98765.43 });
		a.equal(input.inputValue, '-98765.43');
		input.inputEl.setRangeText('1', 1, 2);
		input.inputEl.dispatchEvent(new Event('input', { bubbles: true }));
		a.equal(form.getFormData().amount, -18765.43);

		input.format = { notation: 'standard' };
		await frame();
		enter(input, '123.');
		form.setFormData({ amount: 456 });
		a.equal(input.inputValue, '$456.00');
		input.inputEl.blur();
		a.equal(input.inputValue, '$456.00');
	});

	a.test('uses the registered decimal when localized separators are absent', async a => {
		const input = create(InputCurrency, { locale: 'en', format: { numberingSystem: 'arab' } });
		a.dom.append(input);
		await frame();
		input.focus();
		enter(input, '12,50');
		a.ok(Number.isNaN(input.value));
		enter(input, '12.50');
		a.equal(input.value, 12.5);
	});

	for (const native of [true, false]) {
		([
			['en', 'USD', '$'], ['en', 'EUR', '€'], ['fr', 'EUR', '€'],
			['fr', 'USD', '$US'], ['de', 'EUR', '€'],
			['gb', 'GBP', '£'], ['ca', 'CAD', '$'],
		] as const).forEach(([locale, currency, symbol]) => {
			const commaDecimal = locale === 'fr' || locale === 'de';
			const [foreign, local] = commaDecimal ? ['.', ','] : [',', '.'];
			a.test(`rejects foreign separators in optional ${locale} ${currency} (native=${native})`, async a => {
				const form = createValidationForm(native);
				const input = create(InputCurrency, { locale, name: 'amount' });
				if (currency !== content.registeredLocales[locale]?.currencyCode) input.format = { currency };
				form.append(input);
				a.dom.append(form);
				await frame();
				const submitted: unknown[] = [];
				form.addEventListener('submit', ev => {
					ev.preventDefault();
					submitted.push(form instanceof Form
						? form.getFormData().amount
						: new FormData(form).get('amount'));
				});

				function reject(text: string) {
					input.focus();
					enter(input, text);
					const checkRejected = () => {
						a.ok(Number.isNaN(input.value));
						a.ok(input.invalid);
						a.ok(!form.checkValidity());
						a.equal(input.inputEl.value, text);
						form.requestSubmit();
						a.equal(submitted.length, 0);
					};
					checkRejected();
					enter(input, text, 'change');
					input.inputEl.blur();
					checkRejected();
				}

				for (const sign of ['', '-']) {
					reject(sign + foreign + '50');
					reject(commaDecimal ? `${sign}.5 ${symbol}` : `${sign}${symbol},5`);
					input.focus();
					enter(input, sign + local + '50');
					input.inputEl.blur();
					const expected = sign ? -0.5 : 0.5;
					a.equal(input.value, expected);
					a.equal(input.inputEl.value, new Intl.NumberFormat(
						content.registeredLocales[locale]?.localeName, { style: 'currency', currency },
					).format(expected));
					a.ok(form.checkValidity());
					form.requestSubmit();
					a.equal(submitted.length, 1);
					a.equal(submitted.pop(), native ? String(expected) : expected);
				}

				for (const text of commaDecimal ? [
					'12.50', '-0.99', `12.5 ${symbol}`, '1,234.56', '-2,500.00', `1,234,567.8 ${symbol}`,
					'1\u202f234.56', '-2 500.00', '1\u00a0234.5',
				] : [
					'12,50', '12,5', '-0,99', '0,99', '-12,50', `${symbol}12,5`, `${symbol}12,50`, `${symbol}1.234,56`,
					'1.234,56', '-2.500,00', '1.234,5',
				]) {
					reject(text);
					input.focus();
					const grouped = commaDecimal
						? /\d[, \u00a0\u202f]\d/.test(text)
						: text.includes('.') && text.includes(',') && text.includes(symbol);
					const correction = commaDecimal
						? grouped ? `1\u202f234,56 ${symbol}` : '12,50'
						: grouped ? `${symbol}1,234.56` : '12.50';
					enter(input, correction);
					input.inputEl.blur();
					a.ok(form.checkValidity());
					form.requestSubmit();
					a.equal(submitted.length, 1);
					const expected = grouped ? 1234.56 : 12.5;
					a.equal(submitted.pop(), native ? String(expected) : expected);
				}

				if (commaDecimal) {
					input.focus();
					enter(input, `1.234,56 ${symbol}`);
					a.equal(input.value, 1234.56);
					a.ok(form.checkValidity());
				} else {
					input.focus();
					for (const text of ['1', '1,', '1,2', '1,25']) enter(input, text);
					a.ok(Number.isNaN(input.value));
					a.equal(input.inputEl.value, '1,25');
					enter(input, '1,250');
					a.equal(input.value, 1250);
					a.ok(form.checkValidity());
					for (const text of ['1,234.56', `${symbol}1,234.56`]) {
						enter(input, text);
						a.equal(input.value, 1234.56);
					}
				}
			});
		});

		[false, true].forEach(required => {
			const kind = native ? 'native' : 'custom';
			a.test(`rejects scaled edits in ${required ? 'required' : 'optional'} ${kind} currency`, async a => {
				const form = createValidationForm(native);
				const input = create(InputCurrency, { locale: 'en', name: 'amount' });
				if (required) input.setAttribute('rules', 'required');
				form.append(input);
				a.dom.append(form);
				await frame();
				const submitted: unknown[] = [];
				form.addEventListener('submit', ev => {
					ev.preventDefault();
					submitted.push(form instanceof Form
						? form.getFormData().amount
						: new FormData(form).get('amount'));
				});

				const format = { notation: 'compact', compactDisplay: 'long', currencyDisplay: 'name' } as const;
				const long = new Intl.NumberFormat('en-US', {
					style: 'currency', currency: 'USD', ...format,
				}).format(1200);
				for (const text of ['USD 25', '25 US dollars']) {
					input.focus();
					enter(input, text);
					input.inputEl.blur();
					a.equal(input.value, 25);
					a.ok(form.checkValidity());
				}
				for (const text of [
					'$1.2E4', '$12E3', '-$1.2E+4', '12e-3', '-$2.5M',
					'$25K', '$25k', '$1.2K', '$1.2k', '$1.2 Thousand', long,
				]) {
					if (text === long) input.format = format;
					const checkRejected = () => {
						a.ok(Number.isNaN(input.value));
						a.equal(input.inputEl.value, text);
						a.equal(form.checkValidity(), false);
						form.requestSubmit();
						a.equal(submitted.length, 0);
					};
					input.focus();
					enter(input, text);
					checkRejected();
					input.inputEl.dispatchEvent(new Event('change', { bubbles: true }));
					checkRejected();
					input.inputEl.blur();
					checkRejected();

					input.focus();
					enter(input, text === long ? '1200 US dollars' : '$25,000');
					input.inputEl.blur();
					const expected = text === long ? 1200 : 25000;
					a.equal(input.value, expected);
					if (text !== long) a.equal(input.inputEl.value, '$25,000.00');
					a.ok(form.checkValidity());
					form.requestSubmit();
					a.equal(submitted.length, 1);
					a.equal(submitted.pop(), native ? String(expected) : expected);
				}

				input.focus();
				enter(input, '$1.2K');
				enter(input, '');
				input.inputEl.blur();
				a.equal(input.value, undefined);
				a.equal(form.checkValidity(), !required);
				form.requestSubmit();
				a.equal(submitted.length, required ? 0 : 1);
			});
		});

		([
			['sv', 'sv-SE', 'SEK', ',', 12000, 'exponent'],
			['ar', 'ar-EG-u-nu-arab', 'EGP', '٫', 12000, 'exponent'],
			['fr', 'fr-FR', 'EUR', ',', 1200, 'long'],
			['pl', 'pl-PL', 'PLN', ',', 2000, 'long'],
			['ro', 'ro-RO', 'RON', ',', 2000, 'short'],
		] as const).forEach(([locale, localeName, currency, decimalSeparator, amount, kind]) => {
			a.test(`rejects ${locale} ${kind} pastes in ${native ? 'native' : 'custom'} forms`, async a => {
				const previous = content.registeredLocales[locale];
				content.register({
					...content.locale.value,
					name: locale as LocaleName,
					localeName,
					currencyCode: currency,
					decimalSeparator,
				});
				try {
					const form = createValidationForm(native);
					const input = create(InputCurrency, { locale, name: 'amount' });
					form.append(input);
					a.dom.append(form);
					await frame();
					const submitted: unknown[] = [];
					form.addEventListener('submit', ev => {
						ev.preventDefault();
						submitted.push(form instanceof Form
							? form.getFormData().amount
							: new FormData(form).get('amount'));
					});
					const compact = kind !== 'exponent';
					const displayOptions = compact
						? { compactDisplay: kind, currencyDisplay: 'name' } as const
						: {};
					const cases = kind === 'exponent'
						? ['scientific', 'engineering'] as const
						: ['standard', 'compact'] as const;
					for (const mode of cases) {
						if (compact) input.format = { ...displayOptions, notation: mode };
						await frame();
						const display = (notation: Intl.NumberFormatOptions['notation']) =>
							new Intl.NumberFormat(localeName, {
								style: 'currency', currency, notation, ...displayOptions,
							}).format(amount);
						const text = display(compact ? 'compact' : mode);
						input.focus();
						enter(input, text);
						a.ok(Number.isNaN(input.value));
						input.inputEl.blur();
						a.equal(input.inputEl.value, text);
						a.equal(form.checkValidity(), false);
						form.requestSubmit();
						a.equal(submitted.length, 0);

						input.focus();
						enter(input, display('standard'));
						input.inputEl.blur();
						a.ok(form.checkValidity());
						form.requestSubmit();
						a.equal(submitted.pop(), native ? String(amount) : amount);
					}
				} finally {
					if (previous) content.register(previous);
					else delete content.registeredLocales[locale];
				}
			});
		});

		a.testElement(`edits hidden negative signs in ${native ? 'native' : 'custom'} forms`, async a => {
			const form = native ? document.createElement('form') : new Form();
			const input = create(InputCurrency, {
				locale: 'en', name: 'amount', value: -123.45,
				format: { currency: 'USD', signDisplay: 'never' },
			});
			form.append(input);
			a.dom.append(form);
			await frame();
			const el = input.inputEl;
			const checkAmount = (amount: number) => {
				a.equal(input.value, amount);
				if (form instanceof Form) a.equal(form.getFormData().amount, amount);
				else a.equal(new FormData(form).get('amount'), String(amount));
			};
			a.equal(el.value, '$123.45');
			input.focus();
			a.equal(el.value, '-123.45');
			a.equal(input.inputValue, el.value);
			el.blur();
			checkAmount(-123.45);
			a.equal(el.value, '$123.45');

			input.focus();
			const digit = el.value.indexOf('1');
			el.setRangeText('2', digit, digit + 1, 'end');
			el.dispatchEvent(new Event('input', { bubbles: true }));
			checkAmount(-223.45);
			a.equal(input.inputValue, '-223.45');
			el.dispatchEvent(new Event('change', { bubbles: true }));
			checkAmount(-223.45);
			el.blur();
			checkAmount(-223.45);
			a.equal(el.value, '$223.45');

			input.focus();
			el.setRangeText('', 0, 1);
			el.dispatchEvent(new Event('input', { bubbles: true }));
			el.blur();
			checkAmount(223.45);

			input.focus();
			a.equal(el.value, '$223.45');
			if (form instanceof Form) form.setFormData({ amount: -123.45 });
			else input.value = -123.45;
			a.equal(el.value, '-123.45');
			a.equal(input.inputValue, el.value);
			el.blur();
			checkAmount(-123.45);
		});

		for (const notation of ['compact', 'scientific', 'engineering'] as const) {
			a.testElement(`preserves ${notation} amounts in ${native ? 'native' : 'custom'} forms`, async a => {
				const form = native ? document.createElement('form') : new Form();
				const input = create(InputCurrency, { locale: 'en', name: 'amount' });
				form.append(input);
				a.dom.append(form);
				const format = { currency: 'USD', notation };
				const display = new Intl.NumberFormat('en', { ...format, style: 'currency' });
				for (const amount of [1200, 12345, -12345]) {
					input.format = format;
					await frame();
					input.focus();
					enter(input, String(amount));
					a.equal(input.value, amount);
					input.inputEl.dispatchEvent(new Event('change', { bubbles: true }));
					a.equal(input.value, amount);
					input.inputEl.blur();
					a.equal(input.value, amount);
					a.equal(input.inputEl.value, display.format(amount));
					if (form instanceof Form) a.equal(form.getFormData().amount, amount);
					else a.equal(new FormData(form).get('amount'), String(amount));

					input.focus();
					input.inputEl.blur();
					a.equal(input.value, amount);
					a.equal(input.inputEl.value, display.format(amount));

					input.focus();
					enter(input, '3');
					input.value = Infinity;
					input.inputEl.dispatchEvent(new Event('change', { bubbles: true }));
					input.inputEl.blur();
					a.equal(input.value, Infinity);
					a.equal(form.checkValidity(), false);
					input.value = amount;
					a.ok(form.checkValidity());

					input.format = { currency: 'USD', notation: 'standard' };
					await frame();
					a.equal(input.inputEl.value, new Intl.NumberFormat('en', {
						style: 'currency', currency: 'USD',
					}).format(amount));
				}
			});
			a.testElement(`edits the full ${notation} amount in ${native ? 'native' : 'custom'} forms`, async a => {
				const form = native ? document.createElement('form') : new Form();
				const format = { currency: 'USD', notation };
				const display = new Intl.NumberFormat('en', { ...format, style: 'currency' });
				const input = create(InputCurrency, {
					locale: 'en', name: 'amount', format, value: -12345.67,
				});
				form.append(input);
				a.dom.append(form);
				await frame();
				const el = input.inputEl;
				a.equal(el.value, display.format(-12345.67));
				input.focus();
				a.equal(el.value, '-12345.67');
				a.equal(input.inputValue, el.value);
				el.blur();
				a.equal(input.value, -12345.67);
				a.equal(el.value, display.format(-12345.67));

				input.focus();
				el.setRangeText('2', 1, 2, 'end');
				el.dispatchEvent(new Event('input', { bubbles: true }));
				a.equal(input.value, -22345.67);
				a.equal(input.inputValue, '-22345.67');
				a.equal(input.selectionStart, 2);
				el.dispatchEvent(new Event('change', { bubbles: true }));
				el.blur();
				a.equal(el.value, display.format(-22345.67));
				if (form instanceof Form) a.equal(form.getFormData().amount, -22345.67);
				else a.equal(new FormData(form).get('amount'), '-22345.67');
			});
		}

		a.test(`switches numbering systems in ${native ? 'native' : 'custom'} forms`, async a => {
			const form = native ? document.createElement('form') : new Form();
			const input = create(InputCurrency, { locale: 'en', name: 'amount' });
			form.append(input);
			a.dom.append(form);
			for (const numberingSystem of ['latn', 'arab', 'latn']) {
				input.format = { numberingSystem, currency: 'USD' };
				const formatter = new Intl.NumberFormat('en', {
					...input.format,
					style: 'currency',
				});
				await frame();
				for (const [text, amount] of [
					[formatter.format(12.34), 12.34],
					[formatter.format(-1234.56), -1234.56],
					['12.34', 12.34],
				] as const) {
					enter(input, text);
					a.equal(input.value, amount);
					input.inputEl.dispatchEvent(new Event('blur'));
					a.equal(input.value, amount);
					a.equal(input.inputEl.value, formatter.format(amount));
					if (form instanceof Form) a.equal(form.getFormData().amount, amount);
					else a.equal(new FormData(form).get('amount'), String(amount));
				}
			}
		});

		a.testElement(`keeps pasted euro credits negative in Dutch forms (native: ${native})`, async a => {
			const previous = content.registeredLocales.nl;
			content.register({
				...content.locale.value,
				name: 'nl' as LocaleName,
				localeName: 'nl-NL',
				decimalSeparator: ',',
				currencyCode: 'EUR',
			});
			try {
				const form = native ? document.createElement('form') : new Form();
				const input = create(InputCurrency, { locale: 'nl', name: 'amount' });
				form.append(input);
				a.dom.append(form);
				for (const currencyDisplay of ['symbol', 'code', 'name'] as const) {
					const formatter = new Intl.NumberFormat('nl-NL', {
						style: 'currency', currency: 'EUR', currencyDisplay,
					});
					input.format = { currencyDisplay };
					await frame();
					input.focus();
					enter(input, '€100-200');
					a.ok(Number.isNaN(input.value));
					for (const [text, amount] of [
						['€\u00a0123,45-', -123.45],
						['€\u00a0123,45', 123.45],
						[formatter.format(-123.45), -123.45],
						['123,45-', 123.45],
					] as const) {
						input.focus();
						enter(input, text);
						a.equal(input.value, amount);
						a.equal(input.inputEl.value, text);
						input.inputEl.blur();
						a.equal(input.value, amount);
						a.equal(input.inputEl.value, formatter.format(amount));
						if (form instanceof Form) a.equal(form.getFormData().amount, amount);
						else a.equal(new FormData(form).get('amount'), String(amount));
					}
				}
			} finally {
				if (previous) content.register(previous);
				else delete content.registeredLocales.nl;
			}
		});

		a.testElement(`preserves trailing minus signs in ${native ? 'native' : 'custom'} forms`, async a => {
			const previous = content.registeredLocales.fy;
			const NumberFormat = Intl.NumberFormat;
			content.register({
				...content.locale.value,
				name: 'fy' as LocaleName,
				localeName: 'fy-NL',
				decimalSeparator: ',',
				currencyCode: 'EUR',
			});
			try {
				if (!NumberFormat.supportedLocalesOf('fy-NL').length) {
					Intl.NumberFormat = new Proxy(NumberFormat, {
						construct(target, args: ConstructorParameters<typeof NumberFormat>) {
							if (args[0] !== 'fy-NL') return new target(...args);
							const formatter = new target('nl-NL', args[1]);
							if (args[1]?.signDisplay === 'never' || args[1]?.currencySign === 'accounting')
								return formatter;
							const parts = formatter.formatToParts.bind(formatter);
							formatter.formatToParts = value => {
								if (typeof value !== 'number' || value >= 0) return parts(value ?? NaN);
								return [...parts(-value), { type: 'minusSign', value: '-' }];
							};
							return formatter;
						},
					});
				}
				const formatter = new Intl.NumberFormat('fy-NL', { style: 'currency', currency: 'EUR' });
				const display = (amount: number) =>
					formatter.formatToParts(amount).map(part => part.value).join('');
				const negative = display(-123.45);
				a.ok(negative.endsWith('-'));
				const form = native ? document.createElement('form') : new Form();
				const input = create(InputCurrency, { locale: 'fy', name: 'amount' });
				form.append(input);
				a.dom.append(form);
				await frame();
				for (const [text, amount] of [
					[negative, -123.45],
					[negative.replace('123', '678'), -678.45],
					[display(678.45), 678.45],
				] as const) {
					input.focus();
					enter(input, text);
					a.equal(input.value, amount);
					a.equal(input.inputEl.value, text);
					input.inputEl.blur();
					a.equal(input.value, amount);
					a.equal(input.inputEl.value, display(amount));
					if (form instanceof Form) a.equal(form.getFormData().amount, amount);
					else a.equal(new FormData(form).get('amount'), String(amount));
				}
				for (const format of [{ signDisplay: 'never' }, { currencySign: 'accounting' }] as const) {
					input.format = format;
					await frame();
					input.focus();
					enter(input, negative);
					a.equal(input.value, 123.45);
					input.inputEl.blur();
					if (form instanceof Form) a.equal(form.getFormData().amount, 123.45);
					else a.equal(new FormData(form).get('amount'), '123.45');
				}
			} finally {
				Intl.NumberFormat = NumberFormat;
				if (previous) content.register(previous);
				else delete content.registeredLocales.fy;
			}
		});

		a.testElement(`preserves Persian accounting signs in ${native ? 'native' : 'custom'} forms`, async a => {
			const previous = content.registeredLocales.fa;
			content.register({
				...content.locale.value,
				name: 'fa' as LocaleName,
				localeName: 'fa-IR',
				decimalSeparator: '٫',
				currencyCode: 'USD',
			});
			try {
				const format = { currency: 'USD', currencySign: 'accounting' } as const;
				const formatter = new Intl.NumberFormat('fa-IR', { ...format, style: 'currency' });
				const form = native ? document.createElement('form') : new Form();
				const input = create(InputCurrency, { locale: 'fa', name: 'amount', format });
				form.append(input);
				a.dom.append(form);
				await frame();
				for (const [text, amount] of [
					['\u200e($\u00a0۱۲۳٫۴۵)', -123.45],
					[formatter.format(123.45), 123.45],
					[formatter.format(-123.45), -123.45],
					[' ($۱۲۳٫۴۵)\u200f ', -123.45],
				] as const) {
					input.focus();
					enter(input, '');
					a.equal(input.value, undefined);
					enter(input, text);
					a.equal(input.value, amount);
					a.equal(input.inputEl.value, text);
					input.inputEl.dispatchEvent(new Event('change', { bubbles: true }));
					a.equal(input.value, amount);
					input.inputEl.blur();
					a.equal(input.value, amount);
					a.equal(input.inputEl.value, formatter.format(amount));
					if (form instanceof Form) a.equal(form.getFormData().amount, amount);
					else a.equal(new FormData(form).get('amount'), String(amount));
				}
			} finally {
				if (previous) content.register(previous);
				else delete content.registeredLocales.fa;
			}
		});

		for (const [locale, localeName, currency] of [
			['es', 'es-PA', 'PAB'],
			['si', 'si-LK', 'LKR'],
		] as const) {
			a.test(`parses ${currency} punctuation in ${native ? 'native' : 'custom'} forms`, async a => {
				const previous = content.registeredLocales[locale];
				content.register({
					...content.locale.value,
					name: locale as LocaleName,
					localeName,
					decimalSeparator: '.',
					currencyCode: currency,
				});
				try {
					const formatter = new Intl.NumberFormat(localeName, { style: 'currency', currency });
					const form = native ? document.createElement('form') : new Form();
					const input = create(InputCurrency, { locale, name: 'amount' });
					form.append(input);
					a.dom.append(form);
					await frame();
					function check(text: string, amount: number) {
						input.inputEl.focus();
						enter(input, text);
						a.equal(input.value, amount);
						input.inputEl.dispatchEvent(new Event('change', { bubbles: true }));
						a.equal(input.value, amount);
						input.inputEl.blur();
						a.equal(input.value, amount);
						a.equal(input.inputEl.value, formatter.format(amount));
						if (form instanceof Form) a.equal(form.getFormData().amount, amount);
						else a.equal(new FormData(form).get('amount'), String(amount));
					}
					for (const sign of [1, -1]) {
						check(formatter.format(sign * 1234.56), sign * 1234.56);
						check(input.inputEl.value.replace('1', '2'), sign * 2234.56);
					}
					check('1234.56', 1234.56);
				} finally {
					if (previous) content.register(previous);
					else delete content.registeredLocales[locale];
				}
			});
		}

		a.test(`round-trips Egyptian Arabic currency in ${native ? 'native' : 'custom'} forms`, async a => {
			const previous = content.registeredLocales.ar;
			content.register({
				...content.locale.value,
				name: 'ar' as LocaleName,
				localeName: 'ar-EG-u-nu-arab',
				decimalSeparator: '٫',
				currencyCode: 'EGP',
			});
			try {
				const formatter = new Intl.NumberFormat('ar-EG-u-nu-arab', {
					style: 'currency',
					currency: 'EGP',
				});
				const form = native ? document.createElement('form') : new Form();
				const input = create(InputCurrency, { locale: 'ar', name: 'amount' });
				form.append(input);
				a.dom.append(form);
				await frame();
				for (const text of ['١٠٠ ج.م.\u200f ٢٠٠', '(١٠٠ج.م.٢٠٠)']) {
					enter(input, text);
					a.ok(Number.isNaN(input.value));
					input.inputEl.dispatchEvent(new Event('blur'));
					a.equal(input.inputEl.value, text);
					a.equal(form.checkValidity(), false);
				}
				for (const [text, amount] of [
					[formatter.format(-1234.56), -1234.56],
					[formatter.format(1234.56), 1234.56],
					['1234٫56', 1234.56],
				] as const) {
					enter(input, text);
					a.equal(input.value, amount);
					input.inputEl.dispatchEvent(new Event('blur'));
					a.equal(input.value, amount);
					a.equal(input.inputEl.value, formatter.format(amount));
					if (form instanceof Form) a.equal(form.getFormData().amount, amount);
					else a.equal(new FormData(form).get('amount'), String(amount));
				}
			} finally {
				if (previous) content.register(previous);
				else delete content.registeredLocales.ar;
			}
		});

		a.test(`round-trips Swedish currency in ${native ? 'native' : 'custom'} forms`, async a => {
			const previous = content.registeredLocales.sv;
			content.register({
				...content.locale.value,
				name: 'sv' as LocaleName,
				localeName: 'sv-SE',
				decimalSeparator: ',',
				currencyCode: 'SEK',
			});
			try {
				const formatter = new Intl.NumberFormat('sv-SE', {
					style: 'currency',
					currency: 'SEK',
				});
				const form = native ? document.createElement('form') : new Form();
				const input = create(InputCurrency, { locale: 'sv', name: 'amount' });
				form.append(input);
				a.dom.append(form);
				await frame();
				enter(input, '100 kr - 200 kr');
				a.ok(Number.isNaN(input.value));
				a.equal(form.checkValidity(), false);
				for (const amount of [-1234.56, 1234.56]) {
					const text = formatter.format(amount);
					enter(input, text);
					a.equal(input.value, amount);
					input.inputEl.dispatchEvent(new Event('blur'));
					a.equal(input.value, amount);
					a.equal(input.inputEl.value, text);
					if (form instanceof Form) a.equal(form.getFormData().amount, amount);
					else a.equal(new FormData(form).get('amount'), String(amount));
				}
			} finally {
				if (previous) content.register(previous);
				else delete content.registeredLocales.sv;
			}
		});
	}

	a.test('preserves typed zero as a numeric value', async a => {
		const input = create(InputCurrency, { locale: 'en' });
		a.dom.append(input);
		await frame();
		for (const value of ['0', '0.00', '$0.00']) {
			enter(input, value);
			a.equal(input.value, 0);
			input.inputEl.dispatchEvent(new Event('blur'));
			a.equal(input.inputValue, '$0.00');
		}
	});

	a.test('registers the public tag and parses numeric attributes', async (a: TestApi) => {
		a.equal(getRegisteredComponents()['c-input-currency'], InputCurrency);
		a.dom.innerHTML = '<c-input-currency locale="en" value="0" hidesymbol></c-input-currency>';
		const input = a.dom.querySelector('c-input-currency');
		a.assert(input instanceof InputCurrency);
		await frame();
		a.equal(input.value, 0);
		a.equal(input.inputValue, '0.00');
		a.equal(input.hidesymbol, true);
		input.setAttribute('value', '-1234.5');
		a.equal(input.value, -1234.5);
		a.equal(input.inputValue, '-1,234.50');
		input.removeAttribute('value');
		a.equal(input.value, undefined);
		a.equal(input.inputValue, '');
		input.value = NaN;
		a.equal(input.inputValue, '');
	});

	for (const [locale, text, expected] of [
		['en', '-$1,234.56', -1234.56],
		['en', '$1,234.567', 1234.57],
		['fr', '-1\u202f234,56\u00a0€', -1234.56],
		['fr', '1.234,56 €', 1234.56],
		['fr', '125\u202f300 €', 125300],
		['fr', '0,00 €', 0],
	] as const) {
		a.test(`parses ${locale} currency ${text}`, async a => {
			const input = create(InputCurrency, { locale });
			a.dom.append(input);
			await frame();
			enter(input, text);
			a.equal(input.value, expected);
			a.equal(input.inputValue, new Intl.NumberFormat(
				locale === 'en' ? 'en-US' : 'fr-FR',
				{ style: 'currency', currency: locale === 'en' ? 'USD' : 'EUR' },
			).format(expected));
		});
	}

	a.test('clears empty and nonnumeric input and cleans repeated separators', async a => {
		const input = create(InputCurrency, { locale: 'en', value: 5 });
		a.dom.append(input);
		await frame();
		for (const value of ['', 'abc', '$', '-']) {
			enter(input, value);
			a.equal(input.value, undefined);
			input.inputEl.dispatchEvent(new Event('blur'));
			a.equal(input.inputValue, '');
		}
		enter(input, '4.5.9');
		a.equal(input.value, 4.59);
		enter(input, '-4-5.50');
		a.equal(input.value, -45.5);
	});

	a.test('reacts to currency options and symbol visibility', async a => {
		const input = create(InputCurrency, { locale: 'en', value: 1234.567 });
		a.dom.append(input);
		await frame();
		input.format = { currency: 'EUR', currencyDisplay: 'code', minimumFractionDigits: 3 };
		await frame();
		a.equal(input.inputValue, 'EUR\u00a01,234.567');
		input.hidesymbol = true;
		await frame();
		a.equal(input.inputValue, '\u00a01,234.567');
		a.equal(input.value, 1234.567);
		input.hidesymbol = false;
		input.format = { currency: 'JPY' };
		await frame();
		enter(input, 'JPY 100-200');
		a.ok(Number.isNaN(input.value));
		enter(input, '1234.56');
		a.equal(input.value, 1235);
		a.equal(input.inputValue, '¥1,235');
		input.format = { currency: 'USD', useGrouping: false, maximumFractionDigits: 1 };
		await frame();
		enter(input, '-1234.56', 'change');
		a.equal(input.value, -1234.6);
		a.equal(input.inputValue, '-$1234.6');
	});

	for (const format of [
		{ currencySign: 'accounting' },
		{ signDisplay: 'never' },
	] as const) {
		a.test(`preserves negative values with ${JSON.stringify(format)}`, async a => {
			const input = create(InputCurrency, { locale: 'en', format });
			a.dom.append(input);
			await frame();
			enter(input, '-12.345');
			a.equal(input.value, -12.35);
			a.equal(input.inputValue, new Intl.NumberFormat('en-US', {
				style: 'currency', currency: 'USD', ...format,
			}).format(-12.35));
			if (Object.hasOwn(format, 'currencySign')) {
				enter(input, '($1,234.50)');
				a.equal(input.value, -1234.5);
			}
		});
	}

	a.test('updates locale without changing the numeric value and ignores stale locale requests', async a => {
		const input = create(InputCurrency, { locale: 'en', value: -1234.5 });
		a.dom.append(input);
		await frame();
		input.locale = 'fr';
		await frame();
		await frame();
		a.equal(input.inputValue, '-1\u202f234,50\u00a0€');
		a.equal(input.value, -1234.5);
		enter(input, '12,50 €');
		a.equal(input.value, 12.5);
		input.locale = 'en';
		input.locale = 'fr';
		input.locale = 'en';
		await frame();
		await frame();
		a.equal(input.inputValue, '$12.50');
		enter(input, '12.75');
		a.equal(input.value, 12.75);
	});

	a.test('follows application locale and currency unless overridden', async a => {
		const previous = content.locale.value;
		const input = new InputCurrency();
		input.value = 12.5;
		const explicit = create(InputCurrency, { locale: 'en', value: 12.5 });
		a.dom.append(input, explicit);
		try {
			await content.setLocale('fr');
			await frame();
			a.equal(input.inputValue, '12,50\u00a0€');
			a.equal(explicit.inputValue, '$12.50');
			await content.setLocale('en');
			await frame();
			a.equal(input.inputValue, '$12.50');
			a.equal(input.value, 12.5);
		} finally {
			content.locale.next(previous);
		}
	});

	a.testElement('keeps a decimal entered before the first formatting frame', async a => {
		const input = create(InputCurrency, {
			locale: 'en',
			format: { notation: 'compact' },
			value: 1234,
		});
		a.dom.append(input);
		input.focus();
		enter(input, '1234.');
		await frame();
		a.equal(input.inputEl.value, '1234.');
		a.equal(input.selectionStart, 5);
		a.equal(input.selectionEnd, 5);
		input.inputEl.setRangeText('5');
		input.inputEl.dispatchEvent(new Event('input', { bubbles: true }));
		a.equal(input.value, 1234.5);
		input.inputEl.blur();
		a.equal(input.inputValue, new Intl.NumberFormat('en', {
			style: 'currency', currency: 'USD', notation: 'compact',
		}).format(1234.5));
	});

	a.testElement('only applies settings newer than the focused edit', async a => {
		const input = create(InputCurrency, { locale: 'en', value: 12 });
		a.dom.append(input);
		await frame();
		input.focus();
		input.hidesymbol = true;
		enter(input, '12.');
		await frame();
		a.equal(input.inputValue, '12.');
		input.hidesymbol = false;
		await frame();
		a.equal(input.inputValue, '$12.00');
	});

	a.testElement('preserves editing text and cursor, then formats on blur', async a => {
		const input = create(InputCurrency, { locale: 'en', value: 12.5 });
		a.dom.append(input);
		await frame();
		input.focus();
		enter(input, '1234.5');
		input.setSelectionRange(2, 2);
		a.equal(input.value, 1234.5);
		a.equal(input.inputEl.value, '1234.5');
		a.equal(input.inputValue, '1234.5');
		a.equal(input.selectionStart, 2);
		input.inputEl.blur();
		a.equal(input.inputValue, '$1,234.50');
		a.equal(input.touched, true);
	});

	for (const amount of [99, undefined]) {
		a.testElement(`keeps focused form replacement with ${amount} through Tab`, async a => {
			const form = new Form();
			const input = create(InputCurrency, { locale: 'en', name: 'amount' });
			const element = input.inputEl;
			form.append(input);
			a.dom.append(form);
			const next = a.element('button');
			await frame();
			const check = (value: number | undefined, text: string) => {
				a.equal(form.getFormData().amount, value);
				a.equal(element.value, text);
				a.equal(input.inputValue, text);
			};
			const replace = async () => {
				input.focus();
				element.select();
				await a.action({ type: 'type', element, value: '12.50' });
				check(12.5, '12.50');
				form.setFormData({ amount });
				a.ok(element.matches(':focus'));
				check(amount, amount === undefined ? '' : '$99.00');
			};

			await replace();
			let submitted = false;
			form.addEventListener('submit', () => {
				submitted = true;
				a.equal(form.getFormData().amount, amount);
			});
			form.submit();
			a.ok(submitted);
			await a.action({ type: 'press', element, value: 'Tab' });
			a.equal(document.activeElement, next);
			check(amount, amount === undefined ? '' : '$99.00');

			await replace();
			element.select();
			await a.action({ type: 'type', element, value: '3.50' });
			check(3.5, '3.50');
			a.equal(input.selectionStart, 4);
			await a.action({ type: 'press', element, value: 'Tab' });
			check(3.5, '$3.50');
		});
	}

	a.testElement('rejects a typed quantity alongside a currency amount', async a => {
		const input = create(InputCurrency, { locale: 'en' });
		a.dom.append(input);
		await frame();
		const value = '$125 (Qty. 3)';
		await a.action({ type: 'type', element: input.inputEl, value });
		a.ok(Number.isNaN(input.value));
		a.ok(input.invalid);
		a.equal(input.inputEl.value, value);
		enter(input, '$125');
		a.ok(!input.invalid);
		a.equal(input.value, 125);
	});

	const quantities = [
		'$25 (500g)', '$25 (5 kg)', '$25 (2.5 kg)', 'USD 25 (2 lbs)', 'US dollars 25 (4 oz)', '$25 (1 LB)',
		'$25 (750 ml)', 'USD 25 (750ml)', '$99 (2 seats)', '$49 (4 users)', '$25(2.5 litres)',
		'$25 (.50 litres)', 'USD 25 (,5L)',
		'$25 (750 ml) each', '$25 (750 ml bottles)',
	];
	const billingTerms = ['Plan: $99 (12 months)', '$99 (30 days)', 'USD 99 (1 year)', '$99 (2 WEEKS)'];
	['type', 'paste'].forEach(mode => {
		for (const [value, amount, expected] of [
			...['$125', 'USD 125', '125 US dollars'].map(amount => [amount + ' (3 hours)', amount, 125] as const),
			...quantities.map(value => [value, '$25', 25] as const),
			...billingTerms.map(value => [value, '$99.00', 99] as const),
		]) {
			a.testElement(`rejects ${value} in standalone inputs on ${mode}`, async a => {
				const input = create(InputCurrency, { locale: 'en' });
				a.dom.append(input);
				await frame();
				input.focus();
				if (mode === 'type') {
					await a.action({ type: 'type', element: input.inputEl, value });
				} else {
					input.inputEl.value = value;
					input.inputEl.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', bubbles: true }));
				}
				a.ok(Number.isNaN(input.value));
				a.ok(input.invalid);
				a.equal(input.inputEl.value, value);
				input.inputEl.blur();
				a.equal(input.inputEl.value, value);
				input.focus();
				enter(input, amount);
				a.ok(!input.invalid);
				a.equal(input.value, expected);
			});
		}
	});

	a.testElement('accepts keyboard entry and commits on Tab', async a => {
		const input = create(InputCurrency, { locale: 'en' });
		a.dom.append(input);
		const next = a.element('button');
		await frame();
		let changes = 0;
		input.onchange = ev => {
			a.equal(ev.target, input);
			changes++;
		};
		await a.action({ type: 'type', element: input.inputEl, value: '-1234.50' });
		a.equal(input.value, -1234.5);
		a.equal(input.inputEl.value, '-1234.50');
		await a.action({ type: 'press', element: input.inputEl, value: 'Tab' });
		a.equal(document.activeElement, next);
		a.equal(input.inputValue, '-$1,234.50');
		a.equal(changes, 1);
	});

	a.test('exposes field labels, error states, and disabled state accessibly', async a => {
		const input = create(InputCurrency, { locale: 'en', value: 0 });
		const label = create(Label, undefined, 'Amount');
		const field = create(Field, undefined, label, input);
		a.dom.append(field);
		await frame();
		a.equal(input.inputEl.getAttribute('aria-labelledby'), label.id);
		await a.a11y(field);
		input.setCustomValidity('Amount unavailable');
		a.equal(input.inputEl.ariaInvalid, 'true');
		a.equal(input.validationMessage, 'Amount unavailable');
		input.setCustomValidity('');
		a.equal(input.inputEl.ariaInvalid, null);
		input.disabled = true;
		a.equal(input.inputEl.disabled, true);
		a.equal(input.ariaDisabled, 'true');
		input.disabled = false;
		input.removeAttribute('aria-labelledby');
		input.ariaLabel = 'Total';
		await frame();
		a.equal(input.inputEl.ariaLabel, 'Total');
		a.equal(input.inputEl.getAttribute('aria-labelledby'), null);
		await a.a11y(input);
	});

	a.test('forwards input and change once and reconnects without duplicate handlers', async a => {
		const input = create(InputCurrency, { locale: 'en' });
		a.dom.append(input);
		await frame();
		let events = 0;
		for (const type of ['input', 'change']) {
			a.dom.addEventListener(type, ev => {
				a.equal(ev.target, input);
				events++;
			});
		}
		enter(input, '12.5');
		enter(input, '0', 'change');
		a.equal(events, 2);
		input.remove();
		input.locale = 'fr';
		a.dom.append(input);
		await frame();
		enter(input, '-2,50');
		a.equal(input.value, -2.5);
		a.equal(events, 3);
	});

	a.test('keeps labeled accounting credits negative on input and paste', async a => {
		const input = create(InputCurrency, { locale: 'en' });
		a.dom.append(input);
		await frame();
		input.focus();
		enter(input, 'Invoice #42 Total ($1,234.56)');
		a.equal(input.value, -1234.56);
		input.inputEl.blur();
		a.equal(input.inputEl.value, '-$1,234.56');
		input.locale = 'fr';
		input.format = { currency: 'USD' };
		await frame();
		input.focus();
		input.inputEl.value = 'Receipt #42 Total : (1 234,50 USD)';
		input.inputEl.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', bubbles: true }));
		a.equal(input.value, -1234.5);
		input.inputEl.blur();
		a.equal(input.value, -1234.5);
	});

	const rejectedAmounts = [
		['en', '$99 every 12 months', '$99.00', 99],
		['en', 'USD 99 EVERY 12 months', '$99.00', 99],
		['en', '$99 for 12 months', '$99.00', 99],
		['en', '$20 per 5 users', '$99.00', 99],
		['en', 'USD 99 for 12 months', '$99.00', 99],
		['en', '$99 PER 12 months', '$1,299.00', 1299],
		['en', '€ (1,234.56)', '$1,234.56', 1234.56, 'USD', 'code'],
		['en', '€ (1,234.56)', '$1,234.56', 1234.56, 'USD', 'name'],
		['en', 'K (1K)', 'K (100)', -100, 'MMK', 'code'],
		['en', '$ (100 200)', '$100', 100, 'USD', 'code'],
		['en', '(100 200) $', '$100', 100, 'USD', 'name'],
		['en', '$125 (3 items)', '$125', 125],
		['en', '(3 items) 125 USD', '$125', 125],
		['en', '$125 (1,000 items)', '$125', 125],
		['en', 'USD 125 (3 units)', '$125', 125],
		['en', '$125 1 item', '$125', 125],
		['en', '$125 1 UNIT', '$125', 125],
		['en', 'Total: $125 (Qty. 3)', '$125', 125],
		...billingTerms.map(value => ['en', value, '$99.00', 99] as const),
		['en', '$125 (3 hours)', '$125', 125],
		['en', 'Labor: $125 (3 hrs)', '$125', 125],
		['en', 'USD 125 (2.5 hours)', '$125', 125],
		['en', '$125 (1 hour)', '$125', 125],
		['en', '$125 (1 HR)', '$125', 125],
		['en', '$125 (3 pcs)', '$125', 125],
		['en', 'Total: $125 (3 pcs)', '$125', 125],
		['en', 'QTY. 3 125 USD', '125 USD', 125, 'USD', 'code'],
		['en', '(3 PCS) 125 US dollars', '125 US dollars', 125, 'USD', 'name'],
		['en', '$125 (1 pc)', '$125', 125],
		['en', '$125 (1 piece)', '$125', 125],
		['en', '$125 (1,000 pieces)', '$125', 125],
		['en', '$125 (Qty: 3)', '$125', 125],
		['en', 'USD 125 quantity 3', '$125', 125],
		['en', 'Qty: 3 125 USD', '$125', 125],
		['en', '(Quantity 3) 125 $', '$125', 125],
		['en', '$125 QTY:3', '$125', 125],
		['en', '$125 × 3', '$125', 125],
		['en', '$125 x 3', '$125', 125],
		['en', '100 $ 200', '$−100', -100, 'USD', 'code'],
		['en', '100 $ 200', '$100', 100, 'USD', 'name'],
		['en', '100 to 1 US dollar', '1 US dollar', 1, 'USD', 'name'],
		['en', '100 to 1 US dollar', '$1', 1, 'USD', 'symbol'],
		['en', '100 to 2 US dollars', '$2', 2, 'USD', 'narrowSymbol'],
		['fr', '100 euros 200', '200 EUR', 200, 'EUR', 'code'],
		['en', '100 $ 200', 'CA$200', 200, 'CAD', 'symbol'],
		['en', '3 × 1 US dollar', '125 US dollars', 125, 'USD', 'name'],
		['en', '3 xUSD 125', 'USD 125', 125],
		['en', '125 USDx 3', 'USD 125', 125],
		['en', '3xUSD 125', 'USD 125', 125],
		['en', '125usdX3', 'USD 125', 125],
		['en', '$125X3', '$125', 125],
		['en', '$125*3', '$125', 125],
		['fr', '3 × 125 €', '125 €', 125],
		['en', 'USD 125 USD 300', 'USD 125', 125],
		['en', '125 USD 300 USD', '125 USD', 125],
		['en', 'EUR 125 EUR 300', 'EUR 125', 125, 'EUR'],
		['fr', 'EUR (100 à 200)', 'EUR (1.234,56)', -1234.56],
		['fr', '(100,00 200,00) EUR', '(1\u202f234,56) EUR', -1234.56],
		['de', '(100 bis 200) EUR', 'EUR (1.234,56)', -1234.56],
		['en', 'USD (100 to 200)', 'USD (100)', -100],
		['en', 'USD (100 to 200)', 'USD (100)', -100, 'USD', 'code'],
		['en', '(100 200) USD', '(1,234.56) USD', -1234.56, 'USD', 'code'],
		['en', '(USD 100 to 200)', '(USD 1,234.56)', -1234.56, 'USD', 'code'],
		['en', '(100 200 USD)', '(1,234.56 USD)', -1234.56, 'USD', 'code'],
		['en', '100 USD 200.50', 'USD 1,234.56', 1234.56],
		['en', '100 US dollars 200.50', '200.50 US dollars', 200.5, 'USD', 'name'],
		['en', '(100 US dollar 200.50)', '-200.50 US dollars', -200.5, 'USD', 'name'],
		['fr', '100 euro 200,50', '1,00 euro', 1, 'EUR', 'name'],
		['fr', '100 euros 200,50', '200,50 euros', 200.5, 'EUR', 'name'],
		['en', '100usd200.50', '1,234.56 USD', 1234.56, 'USD', 'code'],
		['en', '100$200.50', '$1,234.56', 1234.56],
		['en', '(100 $ 200.50)', '($1,234.56)', -1234.56],
		['en', '(100$200.50)', '(1,234.56$)', -1234.56],
		['de', '100 € 200,50', '1.234,56 €', 1234.56],
		['en', '(100 USD 200.50)', '(USD 1,234.56)', -1234.56, 'USD', 'code'],
		['en', '(100 usd 200.50)', '(1,234.56 USD)', -1234.56],
		['de', '(100 EUR 200,50)', '(1.234,56 EUR)', -1234.56, 'EUR', 'name'],
		['en', '(Net 100 to 200 USD)', '(1,234.56 USD)', -1234.56, 'USD', 'code'],
		['de', '(100 bis 200) EUR', 'EUR (1.234,56)', -1234.56, 'EUR', 'code'],
		['en', '(100 200) USD', '(200) USD', -200],
		['en', 'USD (100.00 200.00)', 'USD (100)', -100],
		['en', 'USD (100 - 200)', 'USD (100)', -100],
		['en', '(100−200) USD', '(200) USD', -200],
		['en', 'USD 100-200', 'USD −100', -100],
		['en', '$100−200', '−$100', -100],
		['en', '$100−200', '$100', 100, 'USD', 'code'],
		['de', '100 − 200 EUR', '−200 EUR', -200],
		['en', '1.234.567', '1,234,567', 1234567],
		['fr', '1,234,567', '1\u202f234\u202f567', 1234567],
		['fr', '12,34,567', '12,34', 12.34],
		['fr', '12,34,567.89', '1\u202f234\u202f567,89', 1234567.89],
		['fr', '-1,23,45,678.90 €', '-12,34', -12.34],
		['in', '12.34.567,89', '12,34,567.89', 1234567.89, 'INR'],
		['fr', '-1,234,567', '1\u202f234\u202f567', 1234567],
		['en', '$100 (20% off)', '$100.00', 100],
		['en', 'USD 100 incl. 20% VAT', '$100.00', 100],
		['en', '$100.00 (20% off)', '$100.00', 100],
		['en', '$100, 20% off', '$100.00', 100],
		['en', '20% off $100', '$100.00', 100],
		['en', '₺100 (%20 indirim)', '₺100', 100, 'TRY'],
		['en', '%7,5 indirim ₺100', '₺100', 100, 'TRY'],
		['de', '100 € (7,5 % Rabatt)', '100 €', 100],
		['en', '$100 + 20%', '+$100', 100],
		['en', 'USD 100 + 20', '+$100', 100],
		['en', '$100/200', '$100.00', 100],
		['en', 'USD 100 / 200', '$100.00', 100],
		['en', '$100+200', '+$100', 100],
		['de', '100 + 20 €', '+100 €', 100],
		['fr', '100 à 200 €', '1\u202f234,56 €', 1234.56],
		['de', '100 bis 200 €', '1.234,56 €', 1234.56],
		['en', '$100 to 200', '$100', 100],
		['en', 'USD 100 TO 200', 'USD 100', 100],
		['en', '$100 - 200', '-$100', -100],
		['en', '100-$200', '$200', 200],
		['de', '100-200 €', '200 €', 200],
		['en', '$100 — $200', '$200', 200],
		['de', '100—200 €', '200 €', 200],
		['en', '$100 - $200', '$200', 200],
		['en', '$100-$200', '$200', 200],
		['de', '100 € - 200 €', '200 €', 200],
		['en', '$100 – $200', '$200', 200],
		['de', '100–200 €', '200 €', 200],
		['en', '$125 $300', '$125', 125],
		['en', '$125.00 $300.00', '$125.00', 125],
		['fr', '125 € 300 €', '125 €', 125],
		['en', '$125\t$300', '\t$125\t', 125],
		['en', '$125.00\t$300.00', '\t$125.00\t', 125],
		['fr', '125 €\t300 €', '\t125 €\t', 125],
	] as const;

	[true, false].forEach(native => {
		const kind = native ? 'native' : 'custom';
		async function markerFixture(a: TestApi) {
			const form = createValidationForm(native);
			const input = create(InputCurrency, { locale: 'en', name: 'amount' });
			form.append(input);
			a.dom.append(form);
			await frame();
			const submitted: unknown[] = [];
			form.addEventListener('submit', ev => {
				ev.preventDefault();
				submitted.push(form instanceof Form
					? form.getFormData().amount
					: new FormData(form).get('amount'));
			});

			function edit(text: string, paste: boolean) {
				input.focus();
				if (paste) {
					input.inputEl.value = text;
					input.inputEl.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', bubbles: true }));
				} else enter(input, text);
			}

			function reject(text: string, paste = false) {
				function check() {
					a.ok(Number.isNaN(input.value));
					a.equal(input.inputEl.value, text);
					a.ok(input.invalid);
					a.ok(!form.checkValidity());
					form.requestSubmit();
					a.equal(submitted.length, 0);
				}
				edit(text, paste);
				check();
				input.inputEl.blur();
				check();
			}

			function accept(text: string, expected: number, paste = false) {
				edit(text, paste);
				a.equal(input.value, expected);
				a.ok(form.checkValidity());
				input.inputEl.blur();
				a.ok(!input.invalid);
				a.ok(form.checkValidity());
				form.requestSubmit();
				a.equal(submitted.length, 1);
				a.equal(submitted.pop(), native ? String(expected) : expected);
			}
			return { form, input, accept, reject };
		}

		a.test(`checks currency markers and digits in ${kind} forms`, async a => {
			const { form, input, accept, reject } = await markerFixture(a);

			for (const paste of [false, true]) {
				for (const code of ['ALL', 'cad (estimated)', 'all inclusive2']) {
					reject('Total: $125 ' + code, paste);
					accept('Total: $125 all inclusive', 125, paste);
					a.equal(input.value, 125);
				}
				for (const text of quantities) {
					reject(text, paste);
					accept('$25', 25, paste);
				}
				accept('$25 (estimated)', 25, paste);
				accept('($25)', -25, paste);
				accept('25 (500g)', 25500, paste);
				accept('25 (750 ml)', 25750, paste);
			}
			for (const text of ['$１25.00', '$١25.00', '$１２５.００']) {
				reject(text);
				accept('$125.00', 125);
			}
			for (const [numberingSystem, mixed] of [['fullwide', '$１25.00'], ['arab', '$١25.00']] as const) {
				input.format = { currency: 'USD', numberingSystem };
				await frame();
				accept(new Intl.NumberFormat('en-US', { style: 'currency', ...input.format }).format(125), 125);
				if (numberingSystem === 'arab') {
					for (const paste of [false, true]) {
						reject('$٢٥ (٢٫٥ litres)', paste);
						reject('$٢٥ (١٬٥٠٠ ml)', paste);
						accept('$٢٥', 25, paste);
					}
				}
				accept(mixed, 125);
				enter(input, '');
				a.equal(input.value, undefined);
				a.ok(form.checkValidity());
			}
			input.format = undefined;
			await frame();
			accept('Total: $125.00', 125);
			accept('Total: -$125.00', -125);
			accept('Total: ($125.00)', -125);
			for (const text of ['Total: −$125.00', 'Total: $−125.00', 'Total: −USD 125.00', 'Total: USD −125.00']) {
				accept(text, -125);
				a.equal(input.inputEl.value, '-$125.00');
			}
			for (const paste of [false, true]) {
				reject('Total: −$125 CAD (estimated)', paste);
				reject('Total: −$125 ($20)', paste);
				for (const text of ['−$125 USD', 'USD $−125', '−$125 (estimated)', '−USD $125 due']) {
					accept('Total: ' + text, -125, paste);
					a.equal(input.inputEl.value, '-$125.00');
				}
			}
			reject('Total: JPY 125');
			reject('Total: −JPY 125');
			accept('Total: −$125.00', -125);

			for (const text of [
				'Total: CAD $125', 'Total: AUD $125.00', 'Total: CAD 125.00 $', 'Total: cad $125',
				'Total: CAD -$125', 'Total: CAD −$125', 'Total: CAD +$125', 'Total: −CAD $125',
				'Total: CAD $125 (estimated)', 'Total: $125 CAD (estimated)', 'Total: CAD $125.00 due',
				'Total: $125 CAD (ref #42)', 'Total: approximately CAD $125 (estimated)',
				'Invoice #42 Total: CAD 125 (estimated)', 'Invoice #42 Total: 125 CAD (ref #7)',
			]) {
				reject(text);
				accept('Total: USD $125', 125);
				reject(text, true);
				accept('Total: USD $125 (estimated)', 125);
			}
			accept('$99 every month', 99);
			accept('$1,234.56', 1234.56);
			for (const text of ['₹12500', '€125.00', '125 €', '125 ₽']) {
				reject(text);
				accept('$125.00', 125);
			}
		});

		a.test(`checks currency display and locale changes in ${kind} forms`, async a => {
			const { form, input, accept, reject } = await markerFixture(a);
			for (const currencyDisplay of ['symbol', 'narrowSymbol', 'code', 'name'] as const) {
				input.format = { currency: 'USD', currencyDisplay };
				await frame();
				reject('CA$125.00');
				reject('A$125.00');
				reject('125.00 CA$');
				reject('AU$125.00');
				reject('125.00 AU$');
				reject('CN¥125.00');
				reject('125.00 CN¥');
				accept('$125.00', 125);
				input.format = { currency: 'CAD', currencyDisplay };
				await frame();
				reject('Total: USD $125');
				accept('Total: CAD $125', 125);
				reject('Total: $125 USD (estimated)');
				reject('Total: USD CA$125 (estimated)', true);
				accept('Total: CAD CA$125 (estimated)', 125);
				reject('Total: 125 CA$ USD (estimated)');
				accept('Total: CAD $125 (estimated)', 125);
				accept('CA$125.00', 125);
				input.format = { currency: 'AUD', currencyDisplay };
				await frame();
				accept('A$125.00', 125);
				accept('AU$125.00', 125);
				accept('Total: (AU$125)', -125);
				accept('Total: AU$ (125)', -125);
				accept('Total: (125) AU$', -125);
				input.format = { currency: 'CNY', currencyDisplay };
				await frame();
				accept('CN¥125.00', 125);
				accept('Total: (CN¥125)', -125);
			}
			input.format = undefined;
			await frame();
			accept('¥125', 125);
			input.hidesymbol = true;
			await frame();
			reject('(CA$125.00)');
			reject('-A$125.00');
			reject('(CN¥125.00)');
			reject('-AU$125.00');
			enter(input, '');
			a.equal(input.value, undefined);
			a.ok(form.checkValidity());
			reject('₹12500');
			input.format = { currency: 'INR' };
			await frame();
			accept('₹12500', 12500);
			input.hidesymbol = false;
			input.format = { currency: 'USD', currencyDisplay: 'code' };
			await frame();
			reject('125 €');
			input.format = { currency: 'EUR', currencyDisplay: 'code' };
			await frame();
			accept('€125.00', 125);
			accept('125 €', 125);
			input.format = { currency: 'RUB' };
			await frame();
			accept('125 ₽', 125);
			input.locale = 'fr';
			input.format = undefined;
			await frame();
			reject('125,50 ₹');
			reject('125,50 dollars canadiens');
			reject('dollars canadiens ,50');
			accept('euros ,50', 0.5);
			accept('125,50 €', 125.5);
			reject('Montant 100 (€20)');
			accept('Facture ID-42 (€20)', -20);
			for (const space of [' ', '\u00a0', '\u202f']) {
				reject(`1${space}000 (€20)`);
				accept(`Facture #42 : (1${space}000 €)`, -1000);
			}
			enter(input, '');
			a.equal(input.value, undefined);
			a.ok(form.checkValidity());

			input.locale = 'en';
			await frame();
			for (const text of [
				'Total: JPY 12,500', 'Amount due: EUR 125.00', 'Total: jpy 12500',
				'Invoice: Total: JPY 12,500',
			]) {
				reject(text);
				accept('Total: USD 125.00', 125);
			}
			reject('Total (M): USD (12)');
			reject('Total: JPY (12,500)');
			accept('Total: USD (12,500)', -12500);
			reject('Total: (jpy 12,500)');
			accept('Total: (usd 12,500) ', -12500);
			reject('Total: (12,500) JPY');
			accept('Total: (12,500) USD', -12500);
			reject('Total: (12,500 JPY)');
			accept('Total: (12,500 USD)', -12500);
			accept('Total: $1,234.56', 1234.56);
			for (const paste of [false, true]) {
				accept('Total: $ (125)', -125, paste);
				accept('Total: US$ (125)', -125, paste);
				accept('Total: (125) US$', -125, paste);
				accept('Total: us$ (125)', -125, paste);
				accept('Total: (125) us$', -125, paste);
				reject('$ (abc)', paste);
				reject('(abc) $', paste);
				reject('Total: € (125)', paste);
				reject('Invoice #42: CA$ (125)', paste);
				reject('Invoice #42: (125) CA$ (ref #7)', paste);
				accept('Invoice #42: US$ (125)', -125, paste);
				reject('Total: 100 (125) $', paste);
				reject('Total: $ (12 25)', paste);
				accept('Total: (125) $', -125, paste);
				accept('Invoice #42: (125) $ (estimated)', -125, paste);
				accept('Total: $(1,234.50)', -1234.5, paste);
			}
		});

		a.test(`checks accounting credits and currency names in ${kind} forms`, async a => {
			const { input, accept, reject } = await markerFixture(a);
			accept('Total: $125 (estimated)', 125);
			accept('100€200 (estimated)', 100200);
			reject('Total: $100 ($20)');
			accept('Credit ($20)', -20);
			reject('Total: JPY100 ($20)');
			accept('Total (estimated): ($125)', -125);
			for (const text of [
				'42 ($125)', '42 Total ($125)', 'Receipt 42 Total ($125)',
				'Invoice 42 Total ($125)', 'Subtotal 100 Total ($20)', 'Subtotal 42: ($125)',
				'Receipt #42 $100 ($125)', 'Receipt #42 Total ($100 + 20)',
				'Receipt #42 Total (JPY 125)', 'Receipt JPY Total ($125)',
				'Receipt Japanese yen Total ($125)', 'Receipt #42 Total (€125)',
				'Receipt #42 Total (¥125)', 'Receipt #42 Total (125 JPY)',
			]) {
				reject(text);
				accept('Receipt #42 Total ($125)', -125);
			}
			reject('Total: (100) ($20)');
			accept('Invoice 42A7 ($125)', -125);
			reject('Invoice: .50 ($20)');
			accept('Receipt A42 ($125)', -125);
			reject('Invoice: 100 due ($20)');
			accept('Receipt #42 Balance ($125)', -125);
			reject('Total-100 ($20)');
			accept('Invoice ID-42 ($125)', -125);
			reject('Total 100 due ($20)');
			accept('Receipt #AB-42 ($125)', -125);
			reject('Invoice: 100 ($20)');
			accept('Receipt ID=42 ($125)', -125);
			reject('Charge 100 ($20)');
			accept('Invoice ID-42 ($125)', -125);
			reject('Invoice: 100.50 ($20)');
			accept('Receipt 42A7 ($125)', -125);
			reject('Total: 100 ($20)');
			accept('Invoice #42: ($125)', -125);
			for (const separator of [': ', ' = ', ' ', '：', ' | ']) {
				reject(`Total${separator}100 ($20)`);
				accept(`Invoice ID${separator}42 ($125)`, -125);
			}
			reject('Invoice ID: 42 Total = 100 ($20)');
			accept('Order ID: A42 Total ($20)', -20);
			reject('Invoice ($20) 100');
			accept('Invoice ID: 42 ($20)', -20);
			reject('100 due ($20)');
			accept('Reference #42 ($20)', -20);
			reject('Total: −100 ($20)');
			accept('Invoice No.42 ($125)', -125);
			accept('Total: ($125) (estimated)', -125);
			accept('#42 ($125)', -125);
			reject('Total: Japanese yen 100 ($20)');
			accept('Credit: (USD 20)', -20);
			reject('Total: 1K ($20)');
			accept('Total: ($20)', -20);
			reject('Total: 12E3 ($20)');
			accept('($20) credit', -20);
			reject('Total: (JPY 12,500)');
			accept('Total: ($1,234.56)', -1234.56);
			reject('Total: ($100 + 20)');
			accept('Total: (USD 1,234.56)', -1234.56);
			input.format = { currency: 'USD', numberingSystem: 'arab' };
			await frame();
			reject('١٠٠٫٥٠ ($٢٠)');
			accept('Total: ($٢٠)', -20);
			reject('١٬٠٠٠ ($٢٠)');
			accept('Invoice #٤٢ Total ($٢٠)', -20);
			input.format = undefined;
			await frame();
			accept('Total: 125.00', 125);
			[false, true].forEach(paste => {
				reject('Total: 12,500 Japanese yen (estimated)', paste);
				reject('Total: 125 Canadian dollars (ref #42)', paste);
				accept('Total: 12,500 US dollars (estimated)', 12500, paste);
				reject('Total: $125 (CAD) due', paste);
				accept('Total: $125 (USD) due', 125, paste);
			});
			reject('Total: $125 (CAD)');
			accept('Total: 125 euroscope due', 125);
			accept('Total: 125 saved in Japanese yen today', 125);
			reject('Total: Japanese yen 12,500', true);
			accept('Total: US dollars 125.00', 125);
			reject('Total: Canadian dollars 125.00');
			accept('Total: US dollars 125.00', 125);
			accept('Total: Japanese yen saved 125', 125);
			accept('Total: JPY saved 125', 125);
			reject('JPY 12500');
			accept('USD 125.00', 125);
			reject('12500 jpy');
			accept('125', 125);
			reject('EUR 125.00');
			accept('abc 125', 125);
			for (const format of [undefined, { currency: 'USD', currencyDisplay: 'name' } as const]) {
				input.format = format;
				await frame();
				for (const text of ['12,500 Japanese yen', '12,500.00 Canadian dollars', '12,500.00 euros']) {
					reject(text);
					accept('12,500.00 US dollars', 12500);
				}
			}
			reject('Canadian dollar 1');
			reject('Canadian dollars .50');
			accept('US dollars .50', 0.5);
			accept('125 dollars', 125);
			accept('125 euros saved', 125);
			input.format = { currency: 'JPY' };
			await frame();
			reject('Total: USD 125.00');
			reject('Total: US dollars 125.00');
			[false, true].forEach(paste =>
				accept('Total: 12,500 Japanese yen (estimated)', 12500, paste));
			accept('Total: Japanese yen 12,500', 12500);
			accept('Total: JPY 12,500', 12500);
			accept('JPY 12500', 12500);
			reject('12,500.00 US dollars');
			accept('12,500 Japanese yen', 12500);
			reject('USD 12500');
			accept('12500 jpy', 12500);
		});

		const batchSize = 8;
		for (let start = 0; start < rejectedAmounts.length; start += batchSize) {
			const batch = rejectedAmounts.slice(start, start + batchSize);
			const range = `${start + 1}-${start + batch.length}`;
			a.test(`rejects repeated decimal grouping and multiple currency amounts in ${kind} forms (${range})`, async a => {
				const fixtures = batch.map(([locale, rejected, correction, expected, currency, currencyDisplay]) => {
					const form = createValidationForm(native);
					const input = create(InputCurrency, { locale, name: 'amount' });
					if (currency) input.format = { currency, currencyDisplay };
					form.append(input);
					a.dom.append(form);
					return { form, input, locale, rejected, correction, expected, currency, currencyDisplay };
				});
				await frame();
				for (const fixture of fixtures) {
					const { form, input, locale, rejected, correction, expected, currency, currencyDisplay } = fixture;
					const submitted: unknown[] = [];
					form.addEventListener('submit', ev => {
						ev.preventDefault();
						submitted.push(form instanceof Form
							? form.getFormData().amount
							: new FormData(form).get('amount'));
					});
					const checkRejected = () => {
						a.ok(Number.isNaN(input.value));
						a.equal(input.inputEl.value, rejected);
						a.ok(input.invalid);
						a.equal(form.checkValidity(), false);
						form.requestSubmit();
						a.equal(submitted.length, 0);
					};

					input.focus();
					enter(input, rejected);
					checkRejected();
					input.inputEl.blur();
					checkRejected();

					input.focus();
					enter(input, correction);
					input.inputEl.blur();
					a.equal(input.value, expected);
					a.equal(input.inputEl.value, new Intl.NumberFormat(
						{ en: 'en-US', de: 'de-DE', fr: 'fr-FR', in: 'en-IN' }[locale],
						{ style: 'currency', currencyDisplay, currency: currency ?? (locale === 'en' ? 'USD' : 'EUR') },
					).format(expected));
					a.ok(!input.invalid);
					a.ok(form.checkValidity());
					form.requestSubmit();
					a.equal(submitted.length, 1);
					a.equal(submitted[0], native ? String(expected) : expected);
				}
			});
		}

		a.testElement(`parses pasted currency signs in ${kind} forms`, async a => {
			const form = native ? document.createElement('form') : new Form();
			const input = create(InputCurrency, { locale: 'en', name: 'amount' });
			form.append(input);
			a.dom.append(form);
			await frame();

			function check(amount: number) {
				a.equal(input.value, amount);
				if (form instanceof Form) a.equal(form.getFormData().amount, amount);
				else a.equal(new FormData(form).get('amount'), String(amount));
			}

			function checkPaste(text: string, amount: number) {
				input.focus();
				enter(input, text);
				a.equal(input.inputEl.value, text);
				check(amount);
				input.inputEl.blur();
				check(amount);
				a.equal(input.inputEl.value, amount.toLocaleString('en-US', {
					style: 'currency', currency: 'USD', ...input.format,
				}));
			}

			for (const [text, amount] of [
				['USD (1,234.56)', -1234.56],
				['(1,234.56) USD', -1234.56],
				['USD 1,234.56', 1234.56],
				['USD −123', -123],
				['125 x 3', 1253],
				['125 quantity 3', 1253],
				['125 (3 items)', 1253],
				['$99 (annual)', 99],
				['($99)', -99],
				['99 (12 months)', 9912],
				['125 (3 hours)', 1253],
				['($125)', -125],
				['125 (3 pcs)', 1253],
				['125 (Qty. 3)', 125.3],
				['$125 per piece', 125],
				['$125 per item', 125],
				['Qty: 3 125', 3125],
				['($1,250.00)', -1250],
				['USD -123', -123],
				['USD 123', 123],
				['12−3', 123],
				['100 + 20', 10020],
				['100 to 200', 100200],
				['100 outsideUSDword 200', 100200],
				['100/200', 100200],
				['$100,200.00', 100200],
				['$100/mo', 100],
				['100 (20% off)', 10020],
				['100 (%20 indirim)', 10020],
				['$100 (tax included)', 100],
				['($100)', -100],
				['100€200', 100200],
				['−$1,234.56', -1234.56],
				['-$100', -100],
				['-$1,234.56', -1234.56],
				['$1,234.56', 1234.56],
			] as const) checkPaste(text, amount);

			for (const currencyDisplay of ['code', 'name'] as const) {
				input.format = { currency: 'USD', currencyDisplay };
				await frame();
				for (const [text, amount] of [
					['$ (1,234.56)', -1234.56],
					['$(1,234.56)', -1234.56],
					['(1,234.56) $', -1234.56],
					['(1,234.56)$', -1234.56],
					['$1,234.56', 1234.56],
					['($1,234.56)', -1234.56],
					['USD (1,234.56)', -1234.56],
					['$−100', -100],
					[' $ −100', -100],
					['\u200e$−100', -100],
					['$\u200f −100', -100],
					['$-100', -100],
					['USD −100', -100],
					['$100', 100],
					['12−3', 123],
				] as const) checkPaste(text, amount);
			}

			for (const currencyDisplay of ['symbol', 'narrowSymbol', 'code', 'name'] as const) {
				input.format = { currency: 'CAD', currencyDisplay };
				await frame();
				checkPaste('$−100', -100);
				checkPaste('CA$−100', -100);
				checkPaste('CA$ (100)', -100);
				checkPaste('(100) $', -100);
				input.format = { currency: 'MMK', currencyDisplay };
				await frame();
				checkPaste('K (100)', -100);
				checkPaste('(100) K', -100);
				checkPaste('12−3', 123);
			}

			for (const useGrouping of [true, false]) {
				input.format = { numberingSystem: 'arab', useGrouping };
				await frame();
				for (const [text, expected] of [
					['USD (1,234.56)', -1234.56],
					['(٢٬٣٤٥٫٦٧) USD', -2345.67],
				] as const) {
					input.focus();
					enter(input, text);
					check(expected);
					input.inputEl.blur();
					check(expected);
				}
			}

			input.format = { currency: 'EUR' };
			await frame();
			input.focus();
			enter(input, '100 $ 200');
			check(100200);
			enter(input, '100 euros 200');
			a.ok(Number.isNaN(input.value));
			enter(input, 'EUR (123)');
			check(-123);
			enter(input, '(123) USD');
			a.ok(Number.isNaN(input.value));
			a.ok(!form.checkValidity());
			input.inputEl.blur();
			a.equal(input.inputEl.value, '(123) USD');
			a.ok(!form.checkValidity());
		});

		a.test(`submits numeric values and resets ${kind} forms`, async a => {
			const form = native ? document.createElement('form') : new Form();
			const input = create(InputCurrency, { locale: 'en', value: 0, name: 'amount' });
			const empty = create(InputCurrency, { locale: 'en', name: 'empty' });
			form.append(input, empty);
			a.dom.append(form);
			await frame();
			const data = () => form instanceof Form ? form.getFormData().amount : new FormData(form).get('amount');
			a.equal(data(), native ? '0' : 0);
			enter(input, '-1234.50');
			let submissions = 0;
			form.addEventListener('submit', ev => {
				ev.preventDefault();
				submissions++;
				a.equal(data(), native ? '-1234.5' : -1234.5);
			});
			form.requestSubmit();
			a.equal(submissions, 1);
			input.touched = true;
			empty.value = 5;
			form.reset();
			a.equal(input.value, 0);
			a.equal(input.inputValue, '$0.00');
			a.equal(input.touched, false);
			a.equal(empty.value, undefined);
			a.equal(empty.inputValue, '');
			a.equal(data(), native ? '0' : 0);
			input.disabled = true;
			a.equal(data(), native ? null : undefined);
		});
	});
});
