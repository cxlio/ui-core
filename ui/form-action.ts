export function isNativeFormAction(
	target: EventTarget | null,
	form: HTMLFormElement,
	action: 'submit' | 'reset',
) {
	if (!(target instanceof Element)) return false;
	const element = target.closest('button,input,label');
	const control = element instanceof HTMLLabelElement ? element.control : element;
	return (
		(control instanceof HTMLButtonElement || control instanceof HTMLInputElement) &&
		control.form === form &&
		(control.type === action || (action === 'submit' && control.type === 'image'))
	);
}
