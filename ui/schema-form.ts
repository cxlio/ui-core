import { Component, attribute, component, get, tsx } from './component.js';
import { fromAsync, of } from './rx.js';
import { renderIf } from './render.js';
import { displayContents } from './theme.js';
import { booleanCheckboxes } from './form-load.js';
import { Form } from './form.js';
import { Field } from './field.js';
import { Label } from './label.js';

import { Checkbox } from './checkbox.js';
import { Flex } from './flex.js';
import { T } from './t.js';

import { FieldHelp } from './field-help.js';
import * as validation from './validation.js';

import { getSchemaInput } from './schema-input.js';

import type {
	JSONSchema7 as JsonSchema,
	JSONSchema7Definition as Definition,
} from 'json-schema';

/**
 * Defines the References type as a mapping from schema URIs to
 * loaded schema objects, boolean "true" (for resolved booleans),
 * or undefined for not-yet-fetched/referenced items. This serves
 * as a cache for remote and in-memory schema resolution
 * throughout the schema traversal and dereferencing process.
 */
export type References = Record<string, Definition | undefined>;

async function loadJson(url: string | URL): Promise<Definition> {
	try {
		const response = await fetch(url);
		if (!response.ok) return true;
		const schema: Definition | null = await response.json();
		return schema ?? true;
	} catch {
		return true;
	}
}

function schemaURL(href: string, base?: string) {
	const url = new URL(href, base);
	if (!url.hash) url.hash = '';
	return url;
}

function loadDefinitions(
	defs: Record<string, Definition>,
	baseUrl: string,
	references: References,
) {
	for (const d of Object.values(defs)) {
		if (d && d !== true && d.$id) {
			let full: string;
			try {
				full = schemaURL(d.$id, baseUrl).href;
			} catch {
				continue;
			}
			references[full] ??= d;
		}
	}
}

function findNode(parent: JsonSchema, fragment: string): Definition {
	let path: string;
	try {
		path = decodeURIComponent(fragment);
	} catch {
		return true;
	}

	if (!path.startsWith('/')) return true;

	for (const part of path.slice(1).split('/')) {
		const key = part.replaceAll('~1', '/').replaceAll('~0', '~');
		if (!Object.hasOwn(parent, key)) return true;

		// eslint-disable-next-line no-restricted-syntax
		const value: unknown = Reflect.get(parent, key);
		if (typeof value !== 'object' || value === null) return true;
		parent = value;
	}

	return parent;
}

/**
 * - `href`: Reference string to resolve, potentially including fragment.
 * - `baseHref`: (Optional) Base URL for relative resolution.
 * - `references`: Cache/object containing already resolved schemas to avoid redundant network requests and circular references.
 */
async function resolveReference({
	href,
	baseHref,
	references,
}: {
	href: string;
	baseHref?: string;
	references: References;
}): Promise<Definition> {
	let url: URL;
	try {
		url = schemaURL(href, baseHref);
	} catch {
		return true;
	}

	href = url.href;

	let json = references[href];
	if (json) return json;

	let result: Definition | undefined;

	if (url.hash) {
		const hash = url.hash;
		url.hash = '';
		const baseHref = url.href;
		json = await loadSchema(baseHref, references);
		if (typeof json === 'boolean') return json;

		result = references[href] ?? findNode(json, hash.slice(1));
	} else result = await loadSchema(href, references);

	return (references[href] = result);
}

async function resolveProperty(
	href: string,
	baseHref: string,
	references: References,
): Promise<Definition> {
	let target = await resolveReference({ href, baseHref, references });
	if (!href.startsWith('#')) return target;

	const seen = new Set([href]);
	while (typeof target !== 'boolean' && target.$ref?.startsWith('#')) {
		href = target.$ref;
		if (seen.has(href)) return true;
		seen.add(href);
		target = await resolveReference({ href, baseHref, references });
	}
	return target;
}

async function loadSchema(url: string, references: References) {
	const json = (references[url] ??= await loadJson(url));

	if (json !== true && json !== false) {
		const defs = json.$defs || json.definitions;
		if (defs) loadDefinitions(defs, url, references);
	}

	return json;
}

function field(name: string, p: JsonSchema, body: Node) {
	const result = tsx(
		Field,
		undefined,
		tsx(Label, undefined, p.title ?? name),
		body,
	);

	if (p.description) result.append(tsx(FieldHelp, undefined, p.description));

	return result;
}

function decimalFraction(value: number) {
	if (Number.isInteger(value)) return { numerator: BigInt(value), denominator: 1n };

	const [mantissa = '', exponent = '0'] = String(value).split('e');
	const [whole = '', fraction = ''] = mantissa.split('.');
	return {
		numerator: BigInt(whole + fraction),
		denominator: 10n ** BigInt(fraction.length - Number(exponent)),
	};
}

function multipleOf(step: number): validation.Validator {
	const divisor = decimalFraction(step);
	return value => {
		if (validation.empty(value)) return { key: 'multipleOf', valid: true };
		if (typeof value !== 'number' || !Number.isFinite(value))
			return { key: 'multipleOf', valid: false };

		const { numerator, denominator } = decimalFraction(value);
		return {
			key: 'multipleOf',
			valid: (numerator * divisor.denominator) % (denominator * divisor.numerator) === 0n,
		};
	};
}

function schemaPattern(source: string) {
	try {
		return new RegExp(source, 'u');
	} catch (error) {
		if (!(error instanceof SyntaxError)) throw error;
		return source;
	}
}

function stringLength(key: 'maxlength' | 'minlength', limit: number): validation.Validator {
	return value => {
		if (typeof value !== 'string' || !value) return { key, valid: true };

		const points = value[Symbol.iterator]();
		let length = 0;
		while (length <= limit && !points.next().done) length++;
		return { key, valid: key === 'maxlength' ? length <= limit : length >= limit };
	};
}

function booleanField(name: string, p: JsonSchema) {
	const checkbox = tsx(
		Checkbox,
		{ name, checked: p.default === true, value: true },
		p.title ?? name,
	);
	const { enum: allowed, const: expected } = p;
	const rules: validation.Validator[] = [];
	if (allowed)
		rules.push(() => ({ key: 'enum', valid: allowed.includes(checkbox.checked) }));
	if (expected !== undefined)
		rules.push(() => ({ key: 'const', valid: checkbox.checked === expected }));
	if (rules.length) checkbox.rules = rules;
	booleanCheckboxes.add(checkbox);
	return checkbox;
}

function addValueRules(rules: validation.Validator[], { type, enum: options, const: expected }: JsonSchema) {
	if (options && (type === 'number' || type === 'string'))
		rules.push(value => ({
			key: 'type',
			valid: validation.empty(value) || typeof value === type,
		}));
	if (
		(type === 'number' || type === 'integer' || type === 'string' || (type === undefined && options)) &&
		(expected === null || typeof expected === 'string' || typeof expected === 'number' || typeof expected === 'boolean')
	)
		rules.push(value => ({
			key: 'const',
			valid: validation.empty(value) || value === expected,
		}));
}

function addSchemaRules(rules: validation.Validator[], p: JsonSchema) {
	const untypedEnum = p.type === undefined && p.enum !== undefined;
	function numeric(rule: validation.Validator): validation.Validator {
		return untypedEnum
			? value => rule(typeof value === 'number' ? value : undefined)
			: rule;
	}

	if (p.type !== 'string') {
		if (p.maximum !== undefined) rules.push(numeric(validation.max(p.maximum)));
		if (p.minimum !== undefined) rules.push(numeric(validation.min(p.minimum)));
	}
	addValueRules(rules, p);
	if (untypedEnum || p.type === 'number' || p.type === 'integer') {
		if (p.type === 'integer')
			rules.push(value => ({
				key: 'integer',
				valid: validation.empty(value) || Number.isInteger(value),
			}));
		const { exclusiveMinimum, exclusiveMaximum, multipleOf: step } = p;
		if (Number.isFinite(exclusiveMinimum))
			rules.push(numeric(validation.greaterThan(exclusiveMinimum)));
		if (Number.isFinite(exclusiveMaximum))
			rules.push(numeric(validation.lessThan(exclusiveMaximum)));
		if (step !== undefined && Number.isFinite(step) && step > 0)
			rules.push(numeric(multipleOf(step)));
	}
}

function getField(name: string, p: JsonSchema, required = false) {
	if (p.type === 'boolean') return booleanField(name, p);
	if (required && p.type === 'string' && !p.enum && p.default !== undefined && typeof p.default !== 'string')
		p = { ...p, default: '' };

	const input = getSchemaInput(p, name);

	if (input) {
		const rules: validation.Validator[] = [];
		if (p.pattern) {
			const match = validation.pattern(schemaPattern(p.pattern));
			rules.push(value =>
				typeof value === 'string' ? match(value) : { key: 'pattern', valid: true },
			);
		}
		if (p.maxLength !== undefined)
			rules.push(stringLength('maxlength', p.maxLength));
		if (p.minLength !== undefined)
			rules.push(stringLength('minlength', p.minLength));
		addSchemaRules(rules, p);
		if (required) rules.push(validation.required);

		if (rules.length) input.rules = rules;

		return field(name, p, input);
	}
}

function initSchema(
	schema: JsonSchema,
	schemaUrl: string,
	references: References,
) {
	schemaUrl = schemaURL(schema.$id ?? schemaUrl, schemaUrl).href;
	references[schemaUrl] ??= schema;

	const defs = schema.$defs || schema.definitions;
	if (defs) loadDefinitions(defs, schemaUrl, references);

	return schemaUrl;
}

export async function generateForm(schema: JsonSchema) {
	const { properties, title } = schema;
	const flex = tsx(Flex, { gap: 16, vflex: true });
	const form = tsx(Form, undefined, flex);
	const references: References = {};

	const baseHref = initSchema(schema, 'schema://', references);

	if (title) flex.append(tsx(T, { font: 'title-large' }, title));
	if (schema.description)
		flex.append(tsx(T, { font: 'body-medium' }, schema.description));

	if (properties)
		for (const name in properties) {
			let p = properties[name];

			if (!p || p === true) continue;

			if (p.$ref) p = await resolveProperty(p.$ref, baseHref, references);

			if (!p || p === true) continue;

			const field = getField(name, p, schema.required?.includes(name));
			if (field) flex.append(field);
		}

	return form;
}

function getSchema(schema: string | JsonSchema) {
	const parsed: JsonSchema =
		typeof schema === 'string' ? JSON.parse(schema) : schema;
	return generateForm(parsed);
}

/**
 * Generate forms from JSON Schema
 * @beta
 */
export class SchemaForm extends Component {
	schema?: string | JsonSchema;
}

component(SchemaForm, {
	tagName: 'c-schema-form',
	init: [attribute('schema')],
	augment: [
		displayContents,
		$ =>
			renderIf(
				get($, 'schema').switchMap<Form | false>(schema =>
					schema ? fromAsync(() => getSchema(schema)) : of(false),
				),
				form => form,
			)($),
	],
});
