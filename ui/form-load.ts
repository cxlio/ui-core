import type { Input } from './input.js';

interface AppliedLoad {
	load: symbol;
	name: string;
	member: boolean;
	provisional?: {
		checked?: boolean;
		matched: boolean;
		data: unknown;
		valueEdited?: boolean;
	};
}

export const appliedLoads = new WeakMap<Input, AppliedLoad>();
export const booleanCheckboxes = new WeakSet<Input>();
