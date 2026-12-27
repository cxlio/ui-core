import { Observable, from, of } from './rx.js';
import { Component, get } from './component.js';

import { registerText } from './locale.js';
import { getTargetById } from './util.js';

export type RuleWithParameter = (param: string, host: Element) => Validator;
export type Validator = (
	val: InputLike['value'],
	host?: Element,
) =>
	| Observable<ValidationResult>
	| Promise<ValidationResult>
	| ValidationResult;
export type RuleKey =
	| 'required'
	| 'nonZero'
	| 'nonEmpty'
	| 'email'
	| 'json'
	| 'zipcode'
	| 'pattern'
	| 'equalTo'
	| 'equalToElement'
	| 'greaterThan'
	| 'greaterThanElement'
	| 'lessThan'
	| 'lessThanElement'
	| 'min'
	| 'max'
	| 'maxlength'
	| 'minlength';

export interface ValidationResult {
	valid: boolean;
	key?: string;
	message?: string | Observable<string>;
}

type InputLike = Component & { value: unknown };

const EMAIL =
	/^(([^<>()[\].,;:\s@"]+(\.[^<>()[\].,;:\s@"]+)*)|(".+"))@(([^<>()[\].,;:\s@"]+\.)+[^<>()[\].,;:\s@"]{2,})$/i;
const ZIPCODE = /^\d{5}(?:[-\s]\d{4})?$/;

export const ValidationContent: { 'validation.invalid': string } & Record<
	`validation.${RuleKey}`,
	string
> = {
	'validation.invalid': 'Invalid value',
	'validation.json': 'Invalid JSON value',
	'validation.zipcode': 'Please enter a valid zip code',
	'validation.equalTo': 'Values do not match',
	'validation.equalToElement': 'Values do not match',
	'validation.greaterThanElement': 'Values do not match',
	'validation.lessThanElement': 'Values do not match',
	'validation.required': 'This field is required',
	'validation.nonZero': 'Value cannot be zero',
	'validation.email': 'Please enter a valid email address',
	'validation.pattern': 'Invalid pattern',
	'validation.min': 'Invalid value',
	'validation.max': 'Invalid value',
	'validation.minlength': 'Invalid value',
	'validation.maxlength': 'Invalid value',
	'validation.greaterThan': 'Invalid value',
	'validation.lessThan': 'Invalid value',
	'validation.nonEmpty': 'Value must not be empty',
};

const rulesOnly: Partial<Record<string, Validator>> = {
	required,
	email,
	json,
	zipcode,
	nonZero,
	nonEmpty,
};
const rulesWithParameters: Partial<Record<string, RuleWithParameter>> = {
	pattern,
	equalToElement: toElementValidator(equalTo),
	greaterThan,
	lessThan,
	greaterThanElement: toElementValidator(greaterThan),
	lessThanElement: toElementValidator(lessThan),
	min,
	max,
	equalTo,
	maxlength,
	minlength,
};

const text = registerText(ValidationContent);

function toElementValidator<T extends Validator>(
	validator: (val: InputLike['value']) => T,
) {
	return (val: InputLike['value'], host: Element) => {
		const el = typeof val === 'string' ? getTargetById(host, val) : val;
		if (!el) throw 'Invalid element';
		return validator(el);
	};
}

function result(key: RuleKey, valid: boolean): ValidationResult {
	return {
		key,
		valid,
		message: text(`validation.${key}`, `validation.invalid`),
	};
}

/**
 * Checks if a value is empty (null, undefined, empty string, false, or an empty array).
 */
export function empty(val: InputLike['value']) {
	return (
		val === null ||
		val === undefined ||
		val === '' ||
		(Array.isArray(val) && val.length === 0)
	);
}

export function nonEmpty(val: InputLike['value']) {
	return result('nonEmpty', !empty(val));
}

export function nonZero(val: InputLike['value']) {
	return result('nonZero', val === '' || Number(val) !== 0);
}

/**
 * Creates a rule that checks if a string matches a regular expression.
 */
export function pattern(regex: RegExp | string) {
	const re = new RegExp(regex);
	return (val: InputLike['value']) => {
		if (re.global || re.sticky) re.lastIndex = 0;
		return result(
			'pattern',
			typeof val === 'string' && (val === '' || re.test(val)),
		);
	};
}

export function hasValue(val: InputLike['value']) {
	return val !== null && val !== undefined && val !== '';
}

/**
 * Checks if a value is not empty. A value is considered empty when the value is null,
 * undefined, or an empty string.
 */
export function required(val: InputLike['value'], host?: Element) {
	const isChecked = host && 'checked' in host ? !!host.checked : true;
	const present =
		host?.localName === 'c-input-file' ? !empty(val) : hasValue(val);
	return result('required', isChecked && present);
}

/**
 * Checks if a value is a valid email address.
 */
export function email(val: InputLike['value']) {
	return result(
		'email',
		typeof val === 'string' && (val === '' || EMAIL.test(val)),
	);
}

/**
 * Checks if a value is a valid US zip code.
 */
export function zipcode(val: InputLike['value']) {
	return result(
		'zipcode',
		typeof val === 'string' && (val === '' || ZIPCODE.test(val)),
	);
}

/**
 * Checks if a value is valid JSON.
 */
export function isValidJson(val: InputLike['value']) {
	if (typeof val !== 'string') return false;
	try {
		JSON.parse(val);
		return true;
	} catch {
		return false;
	}
}

export function json(val: InputLike['value']) {
	return result('json', isValidJson(val));
}

function isInputBase(el: InputLike['value']): el is InputLike {
	return el instanceof HTMLElement && 'value' in el;
}

/**
 * Creates a rule that compares a value to another value or observable.
 */
export function compare(
	key: RuleKey,
	b: InputLike['value'],
	fn: (a: InputLike['value'], b: InputLike['value']) => boolean,
) {
	const compareTo = isInputBase(b)
		? get(b, 'value')
		: b instanceof Observable
		? b
		: of(b);

	return (a: InputLike['value']) =>
		compareTo.map(b =>
			result(key, !hasValue(a) || !hasValue(b) || fn(a, b)),
		);
}

function patternEnd(rule: string, start: number) {
	let depth = 1;
	let inClass = false;
	for (let i = start; i < rule.length; i++) {
		const char = rule[i];
		if (char === '\\') i++;
		else if (inClass) {
			if (char === ']') inClass = false;
		} else if (char === '[') inClass = true;
		else if (char === '(') depth++;
		else if (char === ')' && --depth === 0) return i;
	}
	throw new SyntaxError('Unterminated pattern rule');
}

/**
 * Parses a string representation of a rule into a Validator function.
 */
function parseRule(rule: string, host: Element) {
	const names = /\w+/g;
	const result = [];
	let m;
	while ((m = names.exec(rule))) {
		const name = m[0];
		const start = names.lastIndex + 1;
		if (rule[names.lastIndex] === '(' && rule[start] !== ')') {
			const ruleFn = rulesWithParameters[name];
			if (!ruleFn) throw `Invalid rule "${name}"`;
			const end = name === 'pattern'
				? patternEnd(rule, start)
				: rule.indexOf(')', start);
			if (end < 0) throw `Invalid rule "${name}"`;
			result.push(ruleFn(rule.slice(start, end), host));
			names.lastIndex = end + 1;
		} else if (name in rulesOnly) {
			const ruleFn = rulesOnly[name];
			if (ruleFn) result.push(ruleFn);
		} else throw `Invalid rule "${name}"`;
	}

	return result;
}

/**
 * Parses a string or array of rules into a Validator function.
 */
export function parseRules(
	ruleList: string | Array<string | Validator>,
	host: Element,
) {
	const list = (
		typeof ruleList === 'string' ? parseRule(ruleList, host) : ruleList
	).flatMap(item =>
		typeof item === 'string' ? parseRule(item, host) : item,
	);
	return (val: InputLike['value'], host?: Element) =>
		list.map(fn => {
			let result: ReturnType<Validator>;
			try {
				result = fn(val, host);
			} catch {
				return of<ValidationResult>({ valid: false });
			}
			if (result instanceof Observable) return result;
			if (result instanceof Promise) return from(result);

			return of(result);
		});
}

/**
 * Creates a rule that checks if a value is greater than or equal to another value or observable.
 */
export function min(val: InputLike['value']) {
	return compare('min', val, (a, b) => Number(a) >= Number(b));
}

/**
 * Creates a rule that checks if a value is greater than another value or observable.
 */
export function greaterThan(val: InputLike['value']) {
	return compare('greaterThan', val, (a, b) => Number(a) > Number(b));
}

/**
 * Creates a rule that checks if a value is less than or equal to another value or observable.
 */
export function max(val: InputLike['value']) {
	return compare('max', val, (a, b) => Number(a) <= Number(b));
}

/**
 * Creates a rule that checks if a value is less than another value or observable.
 */
export function lessThan(val: InputLike['value']) {
	return compare('lessThan', val, (a, b) => Number(a) < Number(b));
}

/**
 * Creates a rule that checks if a value is equal to another value or observable.
 * When comparing values, this function uses the '==' operator.
 * This means it considers values equal even when their types differ, as long as the value equivalence
 * satisfies JavaScript's type coercion rules.
 * For example, the string "5" and the number 5 would be treated as equal.
 */
export function equalTo(val: InputLike['value']) {
	return compare(
		'equalTo',
		val,
		(a, b) => a === b || (typeof a !== typeof b && String(a) === String(b)),
	);
}

/**
 * Creates a rule that checks if a string's length is less than or equal to a specified length.
 */
export function maxlength(len: number | string) {
	return (a: InputLike['value']) =>
		result(
			'maxlength',
			!a ||
				((typeof a === 'string' || Array.isArray(a)) &&
					a.length <= +len),
		);
}

/**
 * Creates a rule that checks if a string's length is greater than or equal to a specified length.
 */
export function minlength(len: number | string) {
	return (a: InputLike['value']) =>
		result(
			'minlength',
			!a ||
				((typeof a === 'string' || Array.isArray(a)) &&
					a.length >= +len),
		);
}
