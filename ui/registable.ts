import { Observable, subject, merge } from './rx.js';
import { Component, message, onMessage } from './component.js';
import { onLoad } from './dom.js';

import type { Input } from './input.js';

declare module './dom.js' {
	interface CustomEventMap extends Events {}
}

/*eslint @typescript-eslint/no-empty-object-type: off */
export interface RegistableMap {
	form: Input;
}

export interface RegistableDetail<K extends keyof RegistableMap> {
	id: K;
	controller?: RegistableMap[K];
	unsubscribe?: () => void;
	target: EventTarget;
}

export interface RegistableEvent<T> {
	type: 'connect' | 'disconnect';
	target: T;
	element: EventTarget;
	elements: Set<T>;
}

export interface OrderedRegistableEvent<T> {
	type: 'connect' | 'disconnect';
	target: T;
	//element: EventTarget;
	elements: readonly T[];
}

type ElementRegistable = {
	[K in keyof RegistableMap]: RegistableMap[K] extends HTMLElement
		? RegistableMap[K]
		: never;
};

function registableTarget<K extends keyof RegistableMap>(
	id: K,
	ev: RegistableDetail<keyof RegistableMap>,
): RegistableMap[K];
function registableTarget(
	id: keyof RegistableMap,
	ev: RegistableDetail<keyof RegistableMap>,
) {
	if (ev.id !== id) throw new Error('Invalid registable event');
	return ev.controller ?? ev.target;
}

function elementRegistableTarget<K extends keyof ElementRegistable>(
	id: K,
	ev: RegistableDetail<keyof RegistableMap>,
): ElementRegistable[K];
function elementRegistableTarget(
	id: keyof RegistableMap,
	ev: RegistableDetail<keyof RegistableMap>,
) {
	if (ev.id !== id) throw new Error('Invalid registable event');
	return ev.target;
}

export function registable<K extends keyof RegistableMap>(
	id: K,
	target: RegistableMap[K] extends Element ? RegistableMap[K] : never,
): Observable<never>;
export function registable<K extends keyof RegistableMap>(
	id: K,
	target: Component,
	controller: RegistableMap[K],
): Observable<never>;
export function registable<K extends keyof RegistableMap>(
	id: K,
	target: Component,
	controller?: RegistableMap[K],
) {
	return new Observable(subs => {
		const detail: RegistableDetail<K> = { id, controller, target };
		onLoad().subscribe({
			next: () => message(target, `registable.${id}`, detail),
			signal: subs.signal,
		});
		subs.signal.subscribe(() => detail.unsubscribe?.());
	});
}

/**
 * We use a callback here because when the host element disconnects, the observable closes.
 * This ensures any cleanup or updates can happen right before everything shuts down.
 */
export function registableHostOrdered<K extends keyof ElementRegistable>(
	id: K,
	host: Component,
	elements: ElementRegistable[K][],
	callback?: (ev: OrderedRegistableEvent<ElementRegistable[K]>) => void,
) {
	return new Observable<void>(subs => {
		function register(ev: RegistableDetail<keyof RegistableMap>) {
			const target = elementRegistableTarget(id, ev);
			ev.unsubscribe = () => {
				const i = elements.indexOf(target);
				if (i !== -1) elements.splice(i, 1);
				callback?.({ type: 'disconnect', target, elements });
				subs.next();
			};

			const existing = elements.indexOf(target);
			if (existing !== -1) elements.splice(existing, 1);

			let lo = 0,
				hi = elements.length;
			while (lo < hi) {
				const mid = (lo + hi) >> 1;
				const midElement = elements[mid];
				if (!midElement) break;
				// if elements[mid] precedes target, target should come after mid
				const precedes =
					midElement.compareDocumentPosition(target) &
					Node.DOCUMENT_POSITION_FOLLOWING;
				if (precedes) lo = mid + 1;
				else hi = mid;
			}
			elements.splice(lo, 0, target);

			callback?.({ type: 'connect', target: target, elements });
			subs.next();
		}

		// The event id needs to be unique, so we don't interfere with other registable events.
		const inner = onMessage(host, `registable.${id}`).subscribe(register);
		subs.signal.subscribe(inner.unsubscribe);
	});
}

export function registableHost<K extends keyof RegistableMap>(
	id: K,
	host: Component,
	elements = new Set<RegistableMap[K]>(),
	accept?: (target: RegistableMap[K]) => boolean,
): Observable<RegistableEvent<RegistableMap[K]>> {
	const unsub = subject<RegistableEvent<RegistableMap[K]>>();

	const messages = onMessage(host, `registable.${id}`);
	const registrations = accept
		? messages.filter(ev => accept(registableTarget(id, ev)))
		: messages;

	return merge(
		registrations.map(ev => {
			const element = ev.target;
			const target = registableTarget(id, ev);
			ev.unsubscribe = () => {
				elements.delete(target);
				unsub.next({
					type: 'disconnect',
					target,
					element,
					elements,
				});
			};
			elements.add(target);
			return { type: 'connect', target, element, elements } as const;
		}),
		unsub,
	);
}

type Events = {
	[K in keyof RegistableMap as `registable.${K}`]: RegistableDetail<
		keyof RegistableMap
	>;
};
