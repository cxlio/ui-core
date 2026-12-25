import { ariaLabel } from './a11y.js';
import type { DialogBasic } from './dialog-basic.js';
import { content } from './locale.js';
import { EMPTY } from './rx.js';

export function dialogNaming(
	title: string | undefined,
	key: 'dialog.alert' | 'dialog.confirmation',
	fallback: string,
) {
	return ({ dialog }: DialogBasic) => {
		dialog.setAttribute('aria-describedby', 'message');
		if (title?.trim()) {
			dialog.setAttribute('aria-labelledby', 'title');
			return EMPTY;
		}
		return ariaLabel(
			dialog,
			content.get(key).map(label => label.trim() || fallback),
		);
	};
}
