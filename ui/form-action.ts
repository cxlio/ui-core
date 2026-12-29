export function nativeFormActionOwner(
	target: EventTarget | null,
	action: 'submit' | 'reset',
) {
	if (!(target instanceof Element)) return;
	const element = target.closest('button,input,label');
	const control = element instanceof HTMLLabelElement ? element.control : element;
	if (
		(control instanceof HTMLButtonElement || control instanceof HTMLInputElement) &&
		(control.type === action || (action === 'submit' && control.type === 'image'))
	)
		return control.form;
}

export function isNativeFormAction(
	target: EventTarget | null,
	form: HTMLFormElement,
	action: 'submit' | 'reset',
) {
	return nativeFormActionOwner(target, action) === form;
}
