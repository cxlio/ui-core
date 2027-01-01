import { Component, get } from './component.js';

export const storage = {
	/**
	 * Retrieves a value from the localStorage given a key.
	 * If the key does not exist, it returns undefined.
	 * Catches and logs any potential errors during the retrieval process,
	 * which could occur if there are issues accessing localStorage.
	 */
	get(key: string): string | undefined {
		try {
			return localStorage.getItem(key) ?? undefined;
		} catch (e) {
			console.error(e);
		}
		return undefined;
	},
	/**
	 Sets a value in the localStorage for a given key.
If setting the item fails, typically due to storage being full 
or access restrictions, it catches and logs the error to the console.
	 */
	set(key: string, name: string) {
		try {
			localStorage.setItem(key, name);
		} catch (e) {
			console.error(e);
		}
	},
};

export function sortBy<T, K extends keyof T = keyof T>(key: K) {
	return (a: T, b: T) => (a[key] > b[key] ? 1 : a[key] < b[key] ? -1 : 0);
}

/**
 * Retrieves a target element based on the given `id` from the perspective of the `host` element.
 * - If `id` is `_parent`, it returns the `host`'s parent element.
 * - If `id` is `_next`, it returns the `host`'s next sibling element.
 * - If `id` is a string, it looks for an element with the corresponding ID in the `host`'s document.
 * - If `id` is not a string, it directly returns `id`.
 *
 * This helper simplifies locating specific elements relative to the `host`, supporting dynamic resolutions.
 */
export function getTargetById(
	host: Element,
	id: string,
): HTMLElement | undefined;
export function getTargetById<T extends Element>(
	host: Element,
	id: T,
): T;
export function getTargetById<T extends Element>(
	host: Element,
	id: string | T | null | undefined,
): HTMLElement | T | undefined;
export function getTargetById(
	host: Element,
	id: string | Element | null | undefined,
): Element | undefined {
	if (id === '_parent')
		return host.parentElement || undefined;
	else if (id === '_next')
		return host.nextElementSibling || undefined;

	if (typeof id !== 'string') return id ?? undefined;

	let result;
	const root = host.getRootNode();
	if (root instanceof ShadowRoot) {
		result = root.getElementById(id);
		if (result) return result;
	}

	return host.ownerDocument.getElementById(id) ?? undefined;
}

export function getTarget<T extends Component, K extends keyof T>(
	host: T,
	prop: K & string,
) {
	return get(host, prop).map(val => {
		if (typeof val === 'string') return getTargetById(host, val);
		return val instanceof HTMLElement ? val : undefined;
	});
}

export function json<T>(
	json: string | ArrayBuffer | Response,
	...[onErrorReturn]: [] | [T]
): Promise<T>;
export async function json(
	json: string | ArrayBuffer | Response,
	...[onErrorReturn]: [] | [unknown]
): Promise<unknown> {
	try {
		const result: unknown = json instanceof Response
			? await json.json()
			: JSON.parse(decode(json));
		return result;
	} catch {
		if (onErrorReturn !== undefined) return onErrorReturn;
		throw onErrorReturn;
	}
}

export function parseJson<T>(
	json: string | ArrayBuffer,
	...[onErrorReturn]: [] | [T]
): T;
export function parseJson(
	json: string | ArrayBuffer,
	...[onErrorReturn]: [] | [unknown]
): unknown {
	try {
		const result: unknown = JSON.parse(decode(json));
		return result;
	} catch {
		if (onErrorReturn !== undefined) return onErrorReturn;
		throw onErrorReturn;
	}
}

export function decode(
	buffer?: ArrayBuffer | string,
	encoding?: string,
): string {
	if (!buffer) return '';
	if (typeof buffer === 'string') return buffer;
	return new TextDecoder(encoding).decode(buffer);
}
