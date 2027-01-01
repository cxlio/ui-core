import {
	Component,
	component,
	create,
	getShadow,
	property,
	styleAttribute,
	Slot,
	get,
} from './component.js';
import { getActiveElement, nodeSort, on, onResize } from './dom.js';
import { walkUp } from './dom-traverse.js';
import { EMPTY, Observable, Subject, combineLatest, merge } from './rx.js';
import { Span } from './span.js';
import { role } from './a11y.js';
import { css, onFontsReady } from './theme.js';
import { registableHost } from './registable.js';
import { navigation } from './navigation.js';

import type { TabBase, Tab } from './tab.js';

declare module './registable.js' {
	interface RegistableMap {
		tabs: TabBase;
	}
}

declare module './component.js' {
	interface Components {
		'c-tabs': Tabs;
	}
}

/**
 * Organizes related content in separate, switchable sections within one view.
 *
 * Users can switch between sections by selecting each tab directly or by
 * navigating with the keyboard. Only one tab section is shown at a time, with
 * visual indication of the active tab.
 *
 * The currently active tab is set with the `selected` property or by selecting
 * a tab element that is a child of this component. The component manages an
 * internal set of all child tab elements and updates the selected tab and
 * selection underline as tabs are added, removed, or reordered.
 *
 * Supports keyboard navigation: use left/right arrows to move between tabs,
 * Home/End to jump to the first or last tab, and Enter/Space to activate a
 * focused tab.
 *
 * @title Organize Sections with Switchable Tabs
 * @icon tab
 * @tagName c-tabs
 * @demo <caption>Primary Tabs</caption>
<c-tabs>
	<c-tab name="tab1" selected>
		<c-icon name="flight"></c-icon>
		Flights
	</c-tab>
	<c-tab name="tab2">
		<c-icon name="trip"></c-icon>
		Trips
	</c-tab>
	<c-tab name="tab3">
		<c-icon name="explore"></c-icon>
		Explore
	</c-tab>
</c-tabs>
 * @demo <caption>Secondary Tabs</caption>
<c-tabs variant="secondary">
	<c-tab name="tab1" selected>Overview</c-tab>
	<c-tab name="tab2">Specifications</c-tab>
	<c-tab name="tab3">Explore</c-tab>
</c-tabs>
 * @see Tab
 * @see TabPanel
 */
export class Tabs extends Component {
	/**
	 * This attribute specifies the currently selected tab within the Tabs component.
	 * It should reference a Tab element from within the tabs container.
	 */
	selected?: Tab;

	/**
	 * This property holds a Set containing all the Tab elements nested within the Tabs component.
	 */
	readonly tabs = new Set<Tab>();

	/**
	 * This property specifies the visual style of the Tabs component.
	 * The `primary` variant is the default look.
	 * @attribute
	 */
	variant?: 'primary' | 'secondary';
}

function isNavigable(tab: Tab) {
	return !tab.disabled && getComputedStyle(tab).visibility !== 'hidden' && tab.checkVisibility();
}

function onReveal(host: Tabs, tabs: Tab[], resize$: Observable<void>) {
	const mutations = new Observable<void>(subs => {
		const observer = new MutationObserver(() => subs.next());
		for (const tab of tabs)
			walkUp(tab, element => {
				observer.observe(element, { attributes: true });
				return false;
			});
		subs.signal.subscribe(() => observer.disconnect());
	});
	const tabKey = on(host.ownerDocument, 'keydown', { capture: true })
		.filter(event => event.key === 'Tab');
	return merge(mutations, resize$, tabKey)
		.map(() => tabs.find(tab => host.tabs.has(tab) && isNavigable(tab)))
		.filter<Tab>(Boolean)
		.first();
}

component(Tabs, {
	tagName: 'c-tabs',
	init: [property('selected'), styleAttribute('variant')],
	augment: [
		role('tablist'),
		css(`
			:host {
				background-color: var(--cxl-color-surface);
				color: var(--cxl-color-on-surface);
				flex-shrink: 0;
				position: relative;
				overflow-y: hidden;
				display: flex;
				align-items: center;
				overflow-x: auto;
				border-bottom: 1px solid var(--cxl-color-surface-variant);
				--cxl-tabs-direction: column;
				--cxl-tabs-height: 63px;
			}
			.selected {
				transform-origin: left;
				background-color: var(--cxl-color-primary);
				height: 3px;
				border-radius: 3px 3px 0 0;
				width: 100px;
				display: none;
				position:absolute;
				left: 0;
				transition: transform var(--cxl-speed);
				bottom: 0;
			}
			:host([variant=secondary]) {
				--cxl-tabs-direction: row;
				--cxl-tabs-height: 47px;
			}
			:host([variant=secondary]) .selected {
				height: 2px;
				margin-top: -2px;
				border-radius: 0;
			}
		`),
		Slot,
		$ => {
			function getNext(step: 1 | -1, fromEdge = false) {
				const all = Array.from($.tabs).sort(nodeSort);
				let i: number;
				if (fromEdge) i = step === 1 ? 0 : all.length - 1;
				else {
					const origin = $.selected ?? getActiveElement($);
					const current = all.findIndex(tab => tab === origin);
					if (current === -1 && $.selected) return null;
					i = Math.max(current, 0) + step;
				}
				let tab = all[i];
				while (tab && !isNavigable(tab)) {
					i += step;
					tab = all[i];
				}
				return tab ?? null;
			}

			return navigation<Tab>({
				host: $,
				goRight: () => getNext(getComputedStyle($).direction === 'rtl' ? -1 : 1),
				goLeft: () => getNext(getComputedStyle($).direction === 'rtl' ? 1 : -1),
				goFirst: () => getNext(1, true),
				goLast: () => getNext(-1, true),
			}).tap(el => {
				el.click();
				el.focus();
			});
		},
		host => {
			const resize$ = new Subject<void>();

			getShadow(host).append(
				create(Span, {
					className: 'selected',
					$: el =>
						merge(
							onFontsReady(),
							get(host, 'selected'),
							get(host, 'variant'),
							resize$,
							onResize(host),
						).raf(() => {
							if (!host.checkVisibility()) return;
							const sel = host.selected;
							if (!sel) return (el.style.transform = 'scaleX(0)');
							const left = sel.offsetLeft;

							if (host.variant === 'secondary') {
								const scaleX = sel.clientWidth / 100;
								el.style.transform = `translate(${left}px, 0) scaleX(${scaleX})`;
								el.style.display = 'block';
							} else {
								const range = document.createRange();
								range.selectNodeContents(sel);
								const { width } = range.getBoundingClientRect();
								const x = left + (sel.clientWidth - width) / 2;
								const scaleX = width / 100;
								el.style.transform = `translate(${x}px, 0) scaleX(${scaleX})`;
								el.style.display = 'block';
							}

							if (host.scrollWidth !== sel.clientWidth)
								host.scrollLeft = left - 32;
						}),
				}),
			);

			function syncSelection(selected: Tab | undefined) {
				for (const tab of host.tabs) {
					const active = tab === selected;
					if (tab.selected !== active) tab.selected = active;
				}
			}

			let previous: Tab | undefined;
			let pending = false;
			const selection = get(host, 'selected').tap(selected => {
				const tabToSync = selected ?? previous;
				const registered = tabToSync && host.tabs.has(tabToSync);
				pending = !registered && (pending || selected !== previous);
				previous = selected;
				if (registered) syncSelection(selected);
			});

			let recovering = false;
			const registration = registableHost('tabs', host, host.tabs)
				.raf()
				.switchMap(ev => {
					if (host.selected && !ev.elements.has(host.selected)) {
						host.selected = undefined;
						pending = false;
						recovering = true;
					} else if (pending) {
						pending = false;
						syncSelection(host.selected);
					}

					const bindings: Observable<unknown>[] = [];
					for (const el of ev.elements)
						bindings.push(
							get(el, 'selected').tap(selected => {
								if (!host.tabs.has(el)) return;
								if (selected && host.selected !== el)
									host.selected = el;
								else if (!selected && host.selected === el)
									host.selected = undefined;
							}),
							combineLatest(get(el, 'selected'), get(el, 'disabled')).tap(([selected, disabled]) => {
								if (!disabled && host.tabs.has(el))
									el.tabIndex = selected ? 0 : -1;
							}),
							onResize(el).tap(() => resize$.next()),
						);
					if (recovering) {
						const tabs = Array.from(ev.elements).sort(nodeSort);
						let entry: Tab | undefined;
						bindings.push(
							combineLatest(
								get(host, 'selected'),
								...tabs.map(tab => get(tab, 'disabled')),
							).switchMap(([selected]) => {
								if (selected) recovering = false;
								if (entry && entry !== selected && host.tabs.has(entry))
									entry.tabIndex = -1;
								entry = undefined;
								if (!recovering) return EMPTY;
								const enabled = tabs.filter(tab => host.tabs.has(tab) && !tab.disabled);
								entry = enabled.find(isNavigable);
								if (entry) entry.tabIndex = 0;
								else if (enabled.length)
									return onReveal(host, enabled, resize$).tap(tab => {
										entry = tab;
										tab.tabIndex = 0;
									});
								return EMPTY;
							}),
						);
					}
					return merge(...bindings);
				});
			return merge(selection, registration);
		},
	],
});
