import { attribute, type Component } from './component.js';

export const progressValue = attribute<Component & { value: number }, 'value'>(
	'value',
	{
		parse: value =>
			value === null || value === 'infinity' ? Infinity : Number(value),
	},
);
