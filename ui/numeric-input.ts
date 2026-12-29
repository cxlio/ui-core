import { InputTextBase } from './input-text.js';

export abstract class NumericInput extends InputTextBase {
	protected setFormValue(value: number | undefined, serialized?: string) {
		const valid = typeof value !== 'number' || Number.isFinite(value);
		if (!valid || this.validMap.number?.valid === false)
			this.setValidity({ key: 'number', valid });
		if (!valid) this.invalid = true;
		super.setFormValue(serialized ?? value);
	}
}
