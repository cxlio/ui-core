import { spec, triggerKeydown, type TestApi } from '@cxl/spec';
import { alert } from './dialog-alert.js';
import { DialogBasic } from './dialog-basic.js';

export default spec('dialog-alert', a => {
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
