import { spec, triggerKeydown, type TestApi } from '@cxl/spec';
import { confirm } from './dialog-confirm.js';

export default spec('dialog-confirm', a => {
	a.test('Escape cancels a focused confirmation', async (a: TestApi) => {
		const result = confirm('Continue?');
		const button = document.querySelector('c-dialog-basic c-button');
		a.assert(button);
		a.equal(document.activeElement, button);
		triggerKeydown(button, 'Escape');
		a.equal(await result, false);
		a.equal(document.querySelector('c-dialog-basic'), null);
	});

	for (const label of ['Cancel', 'Ok']) {
		a.test(`resolves and closes on ${label}`, async (a: TestApi) => {
			const result = confirm({ message: 'Continue?' });
			const button = [
				...document.querySelectorAll<HTMLElement>('c-dialog-basic c-button'),
			].find(el => el.textContent === label);
			a.assert(button);
			button.click();
			a.equal(await result, label === 'Ok');
			a.equal(document.querySelector('c-dialog-basic'), null);
		});
	}
});
