import { spec, triggerKeydown, type TestApi } from '@cxl/spec';
import { Dialog } from './dialog.js';
import { DialogBasic } from './dialog-basic.js';
import { confirm } from './dialog-confirm.js';
import { on } from './dom.js';
import { popupManager } from './popup-manager.js';
import { firstValueFrom } from './rx.js';

export default spec('dialog-confirm', a => {
	a.test('releases a removed modal and restores it on reconnect', async (a: TestApi) => {
		const host = new Dialog();
		const other = new Dialog();
		let closes = 0;
		host.addEventListener('close', () => closes++);
		document.body.append(host, other);
		try {
			other.open = true;
			host.open = true;
			other.remove();
			a.equal(popupManager.currentModal?.element, host.dialog);
			other.static = true;
			document.body.append(other);
			other.open = true;
			other.remove();
			a.equal(popupManager.currentModal?.element, host.dialog);

			const closed = firstValueFrom(on(host.dialog, 'close'));
			host.remove();
			a.equal(popupManager.currentModal, undefined);
			a.equal(host.open, true);
			a.equal(host.dialog.open, false);
			document.body.append(host);
			await closed;
			a.assert(host.dialog.matches(':modal'));
			a.equal(popupManager.currentModal?.element, host.dialog);
			host.remove();
			host.open = false;
			document.body.append(host);
			a.assert(!host.dialog.open);
			a.equal(popupManager.currentModal, undefined);
			a.equal(closes, 0);

			host.open = true;
			a.assert(host.dialog.matches(':modal'));
			host.open = false;
			a.equal(closes, 1);
			a.equal(popupManager.currentModal, undefined);
		} finally {
			for (const el of [host, other]) {
				el.open = false;
				el.remove();
			}
		}
	});

	a.test('releases only the dismissed modal', async (a: TestApi) => {
		const dismissals = ['Cancel', 'Ok', 'Escape', 'close'];
		if ('requestClose' in HTMLDialogElement.prototype)
			dismissals.push('requestClose', 'retry after veto');

		for (const dismissal of dismissals) {
			const result = confirm(
				dismissal === 'Escape' ? 'Continue?' : { message: 'Continue?' },
			);
			const host = document.body.lastElementChild;
			a.assert(host instanceof DialogBasic);
			const { dialog } = host;
			let closes = 0;
			host.addEventListener('close', () => closes++);
			try {
				if (dismissal === 'retry after veto') {
					dialog.addEventListener('cancel', ev => ev.preventDefault(), {
						once: true,
					});
					dialog.requestClose();
					await Promise.resolve();
					a.assert(host.open && dialog.open && host.isConnected);
					a.equal(popupManager.currentModal?.element, dialog);
					a.equal(closes, 0);
					a.equal(await Promise.race([result, 'pending']), 'pending');
				}

				const closed = firstValueFrom(on(dialog, 'close'));
				if (dismissal === 'close') dialog.close();
				else if (
					dismissal === 'requestClose' ||
					dismissal === 'retry after veto'
				)
					dialog.requestClose();
				else {
					const [cancel, ok] = host.querySelectorAll<HTMLElement>('c-button');
					a.assert(cancel && ok);
					a.equal(cancel.textContent, 'Cancel');
					a.equal(ok.textContent, 'Ok');
					if (dismissal === 'Escape') {
						a.equal(document.activeElement, cancel);
						triggerKeydown(cancel, 'Escape');
					} else (dismissal === 'Ok' ? ok : cancel).click();
				}

				await closed;
				a.equal(host.open, false);
				a.equal(dialog.open, false);
				a.equal(closes, 1);
				a.equal(host.isConnected, false);
				a.equal(popupManager.currentModal, undefined);
				const value = await result;
				a.assert(value === (dismissal === 'Ok'), dismissal);
			} finally {
				host.open = false;
				host.remove();
			}
		}

		const first = new DialogBasic();
		const next = new DialogBasic();
		document.body.append(first, next);
		try {
			first.open = true;
			next.open = true;
			a.equal(first.open, false);
			first.dialog.dispatchEvent(new Event('close'));
			a.equal(popupManager.currentModal?.element, next.dialog);
			first.static = true;
			first.open = true;
			first.open = false;
			a.equal(popupManager.currentModal?.element, next.dialog);
			next.open = false;
			next.open = true;
			next.dialog.dispatchEvent(new Event('close'));
			a.equal(next.open, true);
			a.equal(popupManager.currentModal?.element, next.dialog);
			next.open = false;
			a.equal(popupManager.currentModal, undefined);
		} finally {
			for (const host of [first, next]) {
				host.open = false;
				host.remove();
			}
		}
	});

	a.test('ignores stale close after reopening', async (a: TestApi) => {
		const host = new DialogBasic();
		host.static = true;
		let closes = 0;
		host.addEventListener('close', () => closes++);
		document.body.append(host);
		try {
			a.equal(closes, 0);
			host.open = true;
			const closed = firstValueFrom(on(host.dialog, 'close'));
			host.open = false;
			host.open = true;
			await closed;
			a.equal(host.open, true);
			a.equal(host.dialog.open, true);
			a.equal(closes, 1);
			host.open = false;
			a.equal(closes, 2);
		} finally {
			host.open = false;
			host.remove();
		}
	});
});
