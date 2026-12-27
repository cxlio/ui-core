import {
	Slot,
	attribute,
	component,
	get,
	internals,
	property,
	setAttribute,
	tsx,
} from './component.js';
import { merge, operatorNext } from './rx.js';
import { on, onAction } from './dom.js';
import { dropTarget } from './drag.js';
import { InputProxy } from './input-proxy.js';
import { displayContents } from './theme.js';
import { disabledAttribute } from './focusable.js';

export function fileUploadBehavior(
	$: HTMLElement & { disabled?: boolean },
	fileInput: HTMLInputElement,
) {
	fileInput.style.width = '0';
	// Needed for Safari
	fileInput.style.overflow = 'hidden';
	if (!fileInput.parentNode) $.append(fileInput);

	return merge(
		merge(on(fileInput, 'input'), on(fileInput, 'change')).pipe(
			operatorNext<Event, File[] | undefined>(subscriber => ev => {
				ev.stopPropagation();
				const files = fileInput.files;
				subscriber.next(files ? Array.from(files) : undefined);
				$.dispatchEvent(new Event(ev.type, { bubbles: true }));
			}),
		),
		onAction($)
			.filter(() => !$.disabled && !fileInput.disabled)
			.tap(() => fileInput.click())
			.ignoreElements(),
		dropTarget($)
			.filter(() => !$.disabled && !fileInput.disabled)
			.map(ev => Array.from(ev.dataTransfer?.files ?? []))
			.filter(files => files.length > 0)
			.pipe(
				operatorNext<File[]>(subscriber => files => {
					subscriber.next(files);
					$.dispatchEvent(new Event('input', { bubbles: true }));
					$.dispatchEvent(new Event('change', { bubbles: true }));
				}),
			),
	);
}

/**
 * A component that lets users select or drag-and-drop files for upload.
 *
 * Users provide their own trigger (e.g., a button or icon) via the default slot.
 * Clicking or tapping the component, or dropping files onto it, opens the file picker.
 * Supports selecting multiple files at once.
 *
 * @title File Upload
 * @icon attach_file
 * @tagName c-input-file
 * @alpha
 * @example
 * <c-input-file>
 *   <c-button>
 *     <c-icon name="upload">
 *     Upload File
 *   </c-button>
 * </c-input-file>
 */

export class InputFile extends InputProxy {
	/**
	 * An array of File objects representing the selected files.
	 * This property is automatically updated when the user selects files or drops them onto the component.
	 */
	value: File[] | undefined = undefined;

	multiple = false;
	inputEl = tsx('input', { tabIndex: -1, type: 'file' });

	protected setFormValue(files: InputFile['value']) {
		const selected = this.inputEl.files;
		if (
			selected?.length &&
			(selected.length !== files?.length ||
				files.some((file, i) => file !== selected[i]))
		)
			this.inputEl.value = '';
		this.inputValue = this.inputEl.value;
		updateFormValue(this);
	}
}

function updateFormValue(input: InputFile) {
	const { name, value } = input;
	if (!name || !value?.length) {
		internals(input).setFormValue(null);
		return;
	}

	const data = new FormData();
	for (const file of value) data.append(name, file);
	internals(input).setFormValue(data);
}

component(InputFile, {
	tagName: 'c-input-file',
	init: [
		property('value'),
		attribute('multiple', {
			parse: value => value !== null,
			persist: setAttribute,
		}),
	],
	augment: [
		displayContents,
		Slot,
		$ => {
			const fileInput = $.inputEl;
			fileInput.setAttribute('form', '__cxl_ignore__');
			$.append(fileInput);

			return merge(
				disabledAttribute($),
				get($, 'multiple').tap(value => (fileInput.multiple = value)),
				get($, 'name').tap(() => updateFormValue($)),
				fileUploadBehavior($, fileInput).tap(val => {
					$.value = val;
				}),
			);
		},
	],
});
