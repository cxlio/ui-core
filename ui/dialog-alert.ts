import { type Child, create } from './component.js';
import { dialog, dialogClose } from './dialog.js';
import { DialogBasic } from './dialog-basic.js';
import { Button } from './button.js';
import { content, registerText } from './locale.js';
import { Span } from './span.js';
import { EMPTY } from './rx.js';
import { ariaLabel } from './a11y.js';

const alertLabel = 'Alert';
registerText({ 'dialog.alert': alertLabel });

/**
 * Presents an alert dialog to the user with a simple message and an "OK" button for dismissal.
 * @param optionsOrMessage Either a string message to display or an object containing partial properties to customize the alert dialog.
 * @returns A promise that resolves when the dialog is closed, indicating that the user has acknowledged the message.
 */
export function alert(
	optionsOrMessage:
		| string
		| {
				message: Child;
				title?: string;
				action?: Exclude<Child, undefined>;
		  },
) {
	const nodes = [];
	const { message, title, action } =
		typeof optionsOrMessage === 'string'
			? { message: optionsOrMessage }
			: optionsOrMessage;

	if (title) nodes.push(create('div', { slot: 'title' }, title));
	nodes.push(
		create(Span, undefined, message),
		create(
			Button,
			{ $: dialogClose, variant: 'text', slot: 'actions' },
			action ?? content.get('dialog.ok'),
		),
	);

	return dialog(
		DialogBasic,
		{
			$: ({ dialog: modal }) => {
				modal.setAttribute('aria-describedby', 'message');
				if (title?.trim()) {
					modal.setAttribute('aria-labelledby', 'title');
					return EMPTY;
				}
				return ariaLabel(
					modal,
					content.get('dialog.alert').map(
						label => label.trim() || alertLabel,
					),
				);
			},
		},
		...nodes,
	);
}
