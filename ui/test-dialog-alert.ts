import { spec, triggerKeydown, type TestApi } from '@cxl/spec';
import { confirm } from './dialog-confirm.js';
import { alert } from './dialog-alert.js';
import { DialogBasic } from './dialog-basic.js';
import { content } from './locale.js';

export default spec('dialog-alert', a => {
	for (const [name, show, key, fallback] of [
		['alert', alert, 'dialog.alert', 'Alert'],
		['confirmation', confirm, 'dialog.confirmation', 'Confirmation'],
	] as const) {
		for (const [kind, title] of [
			['titled', 'Danger'],
			['string-only', undefined],
			['blank-title', '   '],
		] as const) {
			a.test(`names and describes a ${kind} ${name}`, async (a: TestApi) => {
				const active = content.locale.value;
				const result = show(
					title === undefined
						? 'Warning'
						: { title, message: 'Warning', action: 'Continue' },
				);
				const modal = document.body.lastElementChild;
				a.assert(modal instanceof DialogBasic, `Missing ${name}`);
				const { dialog } = modal;
				try {
					const slotText = (id: string) => {
						const slot = dialog.querySelector('#' + id);
						a.assert(slot instanceof HTMLSlotElement, 'Missing slot ' + id);
						return slot.assignedNodes().map(node => node.textContent).join('');
					};
					a.equal(dialog.getAttribute('aria-describedby'), 'message');
					a.equal(slotText('message'), 'Warning');
					if (title?.trim()) {
						a.equal(dialog.getAttribute('aria-labelledby'), 'title');
						a.equal(slotText('title'), title);
						a.equal(dialog.getAttribute('aria-label'), null);
					} else {
						a.equal(dialog.getAttribute('aria-labelledby'), null);
						a.equal(dialog.getAttribute('aria-label'), fallback);
						for (const [label, expected] of [
							['  Localized  ', 'Localized'],
							['   ', fallback],
						] as const) {
							content.locale.next({
								...active,
								content: { ...active.content, [key]: label },
							});
							a.equal(dialog.getAttribute('aria-label'), expected);
						}
					}
				} finally {
					modal.open = false;
					content.locale.next(active);
				}
				await result;
			});
		}
	}

	for (const dismissal of ['default action', 'custom action', 'Escape']) {
		a.test(`closes and resolves on ${dismissal}`, async (a: TestApi) => {
			const custom = dismissal === 'custom action';
			const result = alert(
				custom ? { message: 'Saved', action: 'Continue' } : 'Saved',
			);
			const modal = document.body.lastElementChild;
			a.assert(modal instanceof DialogBasic, 'Missing alert');
			try {
				const button = modal.querySelector<HTMLElement>('c-button');
				a.assert(button, 'Missing alert action');
				a.equal(modal.open, true);
				a.equal(modal.dialog.open, true);
				a.equal(button.textContent, custom ? 'Continue' : 'Ok');

				if (dismissal === 'Escape') triggerKeydown(button, 'Escape');
				else button.click();

				a.equal(modal.open, false);
				a.equal(modal.dialog.open, false);
				a.equal(modal.isConnected, false);
				a.equal(await Promise.race([result, 'pending']), undefined);
			} finally {
				modal.open = false;
			}
		});
	}
});
