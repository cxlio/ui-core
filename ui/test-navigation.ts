import { spec, triggerKeydown, type TestApi } from '@cxl/spec';
import { registerIcon } from './theme.js';
import { svgPath } from './svg.js';
import { NavTarget } from './nav-target.js';
import { NavTreeItem } from './nav-tree-item.js';
import { List } from './list.js';
import { Menu } from './menu.js';
import { buildListGo } from './navigation-list.js';
import { Item } from './item.js';
import { GridList, gridNavigation } from './grid-list.js';
import { manageFocus } from './navigation.js';

function createGrid(host: HTMLElement, count: number) {
	const items = Array.from({ length: count }, (_, index) => {
		const item = document.createElement('button');
		item.textContent = String(index);
		return item;
	});
	host.append(...items);
	return items;
}

function getActive() {
	return document.activeElement instanceof HTMLElement
		? document.activeElement
		: undefined;
}

export default spec('navigation', a => {
	a.test('list arrows respect live visibility and roving focus', a => {
		const list = new List();
		const first = new Item();
		const middle = new Item();
		const last = new Item();
		middle.style.visibility = 'hidden';
		list.append(first, middle, last);
		a.dom.append(list);

		function checkFocus(expected: Item) {
			a.equal(document.activeElement, expected);
			for (const item of [first, middle, last])
				a.equal(item.tabIndex, item === expected ? 0 : -1);
		}

		first.focus();
		triggerKeydown(first, 'ArrowDown');
		checkFocus(last);
		triggerKeydown(last, 'ArrowUp');
		checkFocus(first);
		middle.style.visibility = 'visible';
		triggerKeydown(first, 'ArrowDown');
		checkFocus(middle);
	});

	a.test('list visibility at Home, End and the lower boundary', a => {
		const list = new List();
		const start = new Item();
		const first = new Item();
		const last = new Item();
		const end = new Item();
		start.style.visibility = end.style.visibility = 'hidden';
		list.append(start, first, last, end);
		a.dom.append(list);

		last.focus();
		triggerKeydown(last, 'Home');
		a.equal(document.activeElement, first);
		triggerKeydown(first, 'End');
		a.equal(document.activeElement, last);
		const event = new KeyboardEvent('keydown', {
			key: 'ArrowDown',
			bubbles: true,
			cancelable: true,
		});
		last.dispatchEvent(event);
		a.equal(event.defaultPrevented, false);
		a.equal(document.activeElement, last);
	});

	a.test('menu visibility and custom list predicates', a => {
		const menu = new Menu();
		menu.static = true;
		menu.open = true;
		const first = new Item();
		const middle = new Item();
		const last = new Item();
		middle.style.visibility = 'hidden';
		menu.append(first, middle, last);
		a.dom.append(menu);
		first.focus();

		const go = buildListGo(menu);
		a.equal(go(), last);
		a.equal(go(1, undefined, () => false), middle);
		triggerKeydown(first, 'ArrowDown');
		a.equal(document.activeElement, last);
	});

	a.test('tree leaves stay closed and focused without aria-expanded', a => {
		const leaf = new NavTreeItem();
		a.dom.append(leaf);
		leaf.focus();

		function checkLeaf() {
			a.equal(document.activeElement, leaf);
			a.equal(leaf.open, false);
			a.equal(leaf.hasAttribute('aria-expanded'), false);
		}

		checkLeaf();
		triggerKeydown(leaf, 'ArrowRight');
		checkLeaf();
		triggerKeydown(leaf, 'ArrowLeft');
		checkLeaf();
	});

	a.test('tree branches announce expansion of their target', a => {
		const branch = new NavTreeItem();
		const target = new NavTarget();
		target.append(new NavTreeItem());
		branch.target = '_next';
		a.dom.append(branch, target);
		branch.focus();

		function checkBranch(open: boolean) {
			a.equal(target.open, open);
			a.equal(branch.open, open);
			a.equal(branch.getAttribute('aria-expanded'), String(open));
		}

		checkBranch(false);
		triggerKeydown(branch, 'ArrowRight');
		checkBranch(true);
		triggerKeydown(branch, 'ArrowLeft');
		checkBranch(false);
	});

	a.test('tree branches replace and clear the disclosure icon', async a => {
		const first = 'test-tree-right';
		const second = 'test-tree-down';
		const right = 'M0 0L8 4L0 8Z';
		const down = 'M0 0L4 8L8 0Z';
		registerIcon({
			id: first,
			icon: () => svgPath({ viewBox: '0 0 8 8', d: right }),
		});
		registerIcon({
			id: second,
			icon: () => svgPath({ viewBox: '0 0 8 8', d: down }),
		});

		const branch = new NavTreeItem();
		const target = new NavTarget();
		target.append(new Item());
		branch.target = '_next';
		branch.icon = first;
		a.dom.append(branch, target);
		branch.open = true;

		async function checkIcon(path?: string) {
			await new Promise(requestAnimationFrame);
			const toggle = branch.shadowRoot?.querySelector('c-toggle-icon');
			const icons = toggle?.shadowRoot?.querySelectorAll('svg');
			a.equal(icons?.length, path ? 1 : 0);
			if (path)
				a.equal(icons?.[0]?.querySelector('path')?.getAttribute('d'), path);
			a.equal(branch.open, true);
			a.equal(branch.ariaExpanded, 'true');
		}

		await checkIcon(right);
		branch.icon = second;
		await checkIcon(down);
		branch.icon = first;
		await checkIcon(right);
		branch.icon = '';
		await checkIcon();
	});

	a.test('tree controls follow only the current target', async a => {
		const branch = new NavTreeItem();
		const first = new NavTarget();
		const second = new NavTarget();
		first.id = 'first';
		second.id = 'second';
		first.append(new NavTreeItem());
		second.append(new NavTreeItem());
		a.dom.append(branch, first, second);

		branch.target = first;
		a.equal(branch.getAttribute('aria-controls'), first.id);
		a.equal(branch.ariaExpanded, 'false');

		branch.target = undefined;
		a.equal(branch.getAttribute('aria-controls'), null);
		a.equal(branch.ariaExpanded, null);
		first.id = 'unbound';
		await Promise.resolve();
		a.equal(branch.getAttribute('aria-controls'), null);

		branch.target = second;
		a.equal(branch.getAttribute('aria-controls'), second.id);
		a.equal(branch.ariaExpanded, 'false');
		first.id = 'obsolete';
		await Promise.resolve();
		a.equal(branch.getAttribute('aria-controls'), second.id);
		second.id = 'current';
		await Promise.resolve();
		a.equal(branch.getAttribute('aria-controls'), second.id);
	});

	a.test('tree expansion follows children added to a bound target', async a => {
		const branch = new NavTreeItem();
		const target = new NavTarget();
		branch.target = target;
		a.dom.append(branch, target);
		branch.focus();
		a.equal(branch.hasAttribute('aria-expanded'), false);

		target.append(new NavTreeItem());
		await Promise.resolve();
		a.equal(branch.ariaExpanded, 'false');
		triggerKeydown(branch, 'ArrowRight');
		a.equal(target.open, true);
		a.equal(branch.ariaExpanded, 'true');
		triggerKeydown(branch, 'ArrowLeft');
		target.replaceChildren();
		await Promise.resolve();
		a.equal(branch.hasAttribute('aria-expanded'), false);
		triggerKeydown(branch, 'ArrowRight');
		a.equal(target.open, false);
	});

	a.test('tree disclosure ignores indentation after child removal', async (a: TestApi) => {
		const branch = new NavTreeItem();
		const target = new NavTarget();
		branch.target = '_next';
		target.innerHTML = `
			<c-nav-tree-item>Child</c-nav-tree-item>
		`;
		const child = target.firstElementChild;
		a.assert(child);
		a.dom.append(branch, target);
		branch.focus();
		const icon = branch.shadowRoot?.querySelector('c-toggle-icon');
		a.assert(icon);

		const check = (open: boolean, hasChild: boolean) => {
			a.equal(document.activeElement, branch);
			a.equal(branch.open, open);
			a.equal(target.open, open);
			a.equal(branch.ariaExpanded, hasChild ? String(open) : null);
			a.equal(getComputedStyle(icon).display !== 'none', hasChild);
		};

		check(false, true);
		child.remove();
		await Promise.resolve();
		a.equal(target.childNodes.length, 2);
		check(false, false);
		triggerKeydown(branch, 'ArrowRight');
		check(false, false);

		target.insertBefore(child, target.lastChild);
		await Promise.resolve();
		check(false, true);
		triggerKeydown(branch, 'ArrowRight');
		check(true, true);
		triggerKeydown(branch, 'ArrowLeft');
		check(false, true);
	});

	for (const [name, markup] of [
		['indentation', '\n  '],
		['a comment', '<!--slot-->'],
		['indentation and a comment', '\n  <!--slot-->\n'],
	] as const) {
		a.test(`tree disclosure ignores ${name}`, async (a: TestApi) => {
			const branch = new NavTreeItem();
			const target = new NavTarget();
			branch.target = '_next';
			target.innerHTML = markup;
			a.dom.append(branch, target);
			branch.focus();
			const icon = branch.shadowRoot?.querySelector('c-toggle-icon');
			a.assert(icon);

			const check = (open: boolean, hasChild: boolean) => {
				a.equal(document.activeElement, branch);
				a.equal(branch.open, open);
				a.equal(target.open, open);
				a.equal(branch.ariaExpanded, hasChild ? String(open) : null);
				a.equal(getComputedStyle(icon).display !== 'none', hasChild);
			};

			const checkLeaf = () => {
				a.equal(target.innerHTML, markup);
				check(false, false);
				triggerKeydown(branch, 'ArrowRight');
				check(false, false);
				triggerKeydown(branch, 'ArrowLeft');
				check(false, false);
			};

			const child = new NavTreeItem();
			const insertAndCheckBranch = async () => {
				target.insertBefore(child, target.lastChild);
				await Promise.resolve();
				check(false, true);
				triggerKeydown(branch, 'ArrowRight');
				check(true, true);
				triggerKeydown(branch, 'ArrowLeft');
				check(false, true);
			};

			checkLeaf();
			await insertAndCheckBranch();
			child.remove();
			await Promise.resolve();
			checkLeaf();
			await insertAndCheckBranch();
		});
	}

	a.test('keeps one naturally focusable child in the tab order', a => {
		const host = document.createElement('div');
		const first = document.createElement('button');
		const second = document.createElement('button');
		host.append(first, second);
		a.dom.appendChild(host);
		const subscription = manageFocus({
			host,
			getFocusable: () => [first, second],
		}).subscribe();

		a.equal(first.tabIndex, 0);
		a.equal(second.tabIndex, -1);
		subscription.unsubscribe();
	});

	a.test('grid arrows can focus plain cells outside the tab order', a => {
		const host = document.createElement('div');
		const first = document.createElement('div');
		const second = document.createElement('div');
		host.append(first, second);
		a.dom.append(host);
		const subscription = gridNavigation({
			host,
			getFocusable: () => [first, second],
			getActive,
		}).subscribe();

		host.focus();
		a.equal(document.activeElement, first);
		triggerKeydown(first, 'ArrowRight');
		a.equal(document.activeElement, second);
		a.equal(first.tabIndex, -1);
		a.equal(second.tabIndex, 0);
		subscription.unsubscribe();
	});

	a.test('grid entry skips a visibility-hidden first item', a => {
		const grid = new GridList();
		const first = new Item();
		const second = new Item();
		const third = new Item();
		first.style.visibility = 'hidden';
		grid.append(first, second, third);
		a.dom.append(grid);

		a.equal(first.tabIndex, -1);
		a.equal(second.tabIndex, 0);
		a.equal(third.tabIndex, -1);
		grid.focus();
		a.equal(document.activeElement, second);
	});

	a.test('grid entry skips a hidden selection without selecting the fallback', a => {
		const grid = new GridList();
		const first = new Item();
		const second = new Item();
		first.selected = true;
		first.style.visibility = 'hidden';
		grid.append(first, second);
		a.dom.append(grid);

		a.equal(first.tabIndex, -1);
		a.equal(second.tabIndex, 0);
		grid.focus();
		a.equal(document.activeElement, second);
		a.equal(first.selected, true);
		a.equal(second.selected, false);

		first.style.visibility = '';
		const third = new Item();
		grid.append(third);
		a.equal(first.tabIndex, -1);
		a.equal(second.tabIndex, 0);
		a.equal(third.tabIndex, -1);
		grid.focus();
		a.equal(document.activeElement, second);
	});

	for (const register of [true, false]) {
		const entry = register ? 'registration' : 'focus';
		a.test(`grid repairs a hidden remembered stop on ${entry}`, a => {
			const grid = new GridList();
			const first = new Item();
			const second = new Item();
			const outside = document.createElement('button');
			grid.append(first, second);
			a.dom.append(grid, outside);
			second.focus();
			a.equal(document.activeElement, second);
			outside.focus();
			second.style.visibility = 'hidden';

			if (register) {
				const third = new Item();
				grid.append(third);
				a.equal(document.activeElement, outside);
				a.equal(first.tabIndex, 0);
				a.equal(second.tabIndex, -1);
				a.equal(third.tabIndex, -1);
			}
			grid.focus();
			a.equal(document.activeElement, first);
			a.equal(first.tabIndex, 0);
			a.equal(second.tabIndex, -1);
		});
	}

	a.test('grid recovers when a cell becomes visible again', a => {
		const grid = new GridList();
		const first = new Item();
		const second = new Item();
		const outside = document.createElement('button');
		grid.append(first, second);
		a.dom.append(grid, outside);
		outside.focus();
		first.style.visibility = second.style.visibility = 'hidden';
		grid.focus();
		a.equal(document.activeElement, outside);
		a.equal(first.tabIndex, -1);
		a.equal(second.tabIndex, -1);

		second.style.visibility = '';
		grid.focus();
		a.equal(document.activeElement, second);
		a.equal(first.tabIndex, -1);
		a.equal(second.tabIndex, 0);
	});

	a.test('grid entry starts at the first item and restores the last focused item', a => {
		const grid = new GridList();
		const first = new Item();
		const second = new Item();
		const third = new Item();
		const outside = document.createElement('button');
		grid.append(first, second, third);
		a.dom.append(grid, outside);

		a.equal(first.tabIndex, 0);
		a.equal(second.tabIndex, -1);
		a.equal(third.tabIndex, -1);
		second.focus();
		outside.focus();
		a.equal(document.activeElement, outside);
		grid.focus();
		a.equal(document.activeElement, second);
		a.equal(first.tabIndex, -1);
		a.equal(second.tabIndex, 0);
		a.equal(third.tabIndex, -1);
	});

	for (const columns of [4, undefined]) {
		const mode = columns ? 'fixed' : 'auto';
		a.test(`Home and End skip hidden grid edges (${mode})`, (a: TestApi) => {
			const host = document.createElement('div');
			host.style.display = 'grid';
			host.style.gridTemplateColumns = 'repeat(4, 100px)';
			const items = createGrid(host, 12);
			a.dom.appendChild(host);
			const subscription = gridNavigation({
				host,
				getFocusable: () => items,
				getActive,
				columns,
			}).subscribe();

			function check(key: string, to: number, ctrlKey = false) {
				host.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey, bubbles: true }));
				a.equal(document.activeElement, items[to]);
				items.forEach((item, i) => a.equal(item.tabIndex, i === to ? 0 : -1));
			}

			for (const hidden of [true, false]) {
				for (const i of [0, 4, 7, 11]) {
					const item = items[i];
					a.assert(item);
					item.style.visibility = hidden ? 'hidden' : '';
				}
				items.at(6)?.focus();
				if (columns) {
					check('Home', hidden ? 5 : 4);
					check('End', hidden ? 6 : 7);
				}
				check('Home', hidden ? 1 : 0, true);
				check('End', hidden ? 10 : 11, true);
			}
			subscription.unsubscribe();
		});
	}

	for (const columns of [3, undefined]) {
		const mode = columns ? 'fixed' : 'auto';
		a.test(`moves horizontally in inherited RTL and LTR (${mode})`, (a: TestApi) => {
			const parent = document.createElement('div');
			parent.dir = 'rtl';
			const host = document.createElement('div');
			host.style.display = 'grid';
			host.style.gridTemplateColumns = 'repeat(3, 100px)';
			const items = createGrid(host, 6);
			parent.append(host);
			a.dom.appendChild(parent);
			const subscription = gridNavigation({
				host,
				getFocusable: () => items,
				getActive,
				columns,
			}).subscribe();

			function check(from: number, key: string, to: number) {
				items.at(from)?.focus();
				triggerKeydown(host, key);
				a.equal(document.activeElement, items[to]);
				items.forEach((item, i) => a.equal(item.tabIndex, i === to ? 0 : -1));
			}

			check(1, 'ArrowRight', 0);
			check(1, 'ArrowLeft', 2);
			if (columns) {
				check(3, 'ArrowRight', 3);
				check(2, 'ArrowLeft', 2);
				check(4, 'Home', 3);
				check(4, 'End', 5);
			}
			check(1, 'ArrowDown', 4);
			check(4, 'ArrowUp', 1);
			parent.dir = 'ltr';
			check(1, 'ArrowRight', 2);
			check(1, 'ArrowLeft', 0);

			for (const dir of ['ltr', 'rtl']) {
				parent.dir = dir;
				const forward = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
				const backward = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
				const [, middle, end, start] = items;
				a.assert(middle && end && start);
				middle.style.visibility = 'hidden';
				check(0, forward, 2);
				check(2, backward, 0);
				middle.style.visibility = '';

				if (!columns) {
					check(2, forward, 3);
					check(3, backward, 2);
					end.style.visibility = 'hidden';
					check(1, forward, 3);
					check(3, backward, 1);
					end.style.visibility = '';
					continue;
				}

				end.hidden = true;
				check(1, forward, 1);
				end.hidden = false;
				start.hidden = true;
				check(4, backward, 4);
				start.hidden = false;

				end.style.visibility = 'hidden';
				check(1, forward, 1);
				end.style.visibility = '';
				start.style.visibility = 'hidden';
				check(4, backward, 4);
				start.style.visibility = '';
			}
			subscription.unsubscribe();
		});
	}

	for (const size of [8, 9]) {
		a.test(`skips hidden cells vertically in fixed columns (${size} cells)`, (a: TestApi) => {
			const host = document.createElement('div');
			const items = createGrid(host, size);
			a.dom.appendChild(host);
			const subscription = gridNavigation({
				host,
				getFocusable: () => items,
				getActive,
				columns: 3,
			}).subscribe();

			function check(from: number, key: string, to: number) {
				items.at(from)?.focus();
				triggerKeydown(host, key);
				a.equal(document.activeElement, items[to]);
				items.forEach((item, i) => a.equal(item.tabIndex, i === to ? 0 : -1));
			}

			const top = items[1];
			a.assert(top);
			top.style.visibility = 'hidden';
			check(4, 'ArrowUp', 4);
			top.style.visibility = '';
			check(4, 'ArrowUp', 1);
			check(1, 'ArrowDown', 4);

			const middle = items[4];
			a.assert(middle);
			middle.style.visibility = 'hidden';
			check(1, 'ArrowDown', 7);
			check(7, 'ArrowUp', 1);
			middle.style.visibility = '';
			check(1, 'ArrowDown', 4);
			check(7, 'ArrowUp', 4);
			subscription.unsubscribe();
		});
	}

	a.test('navigates fixed columns and row edges', a => {
		const host = document.createElement('div');
		const items = createGrid(host, 6);
		a.dom.appendChild(host);
		const subscription = gridNavigation({
			host,
			getFocusable: () => items,
			getActive,
			columns: 3,
		}).subscribe();

		items.at(0)?.focus();
		triggerKeydown(host, 'ArrowRight');
		a.equal(document.activeElement, items[1]);
		triggerKeydown(host, 'ArrowDown');
		a.equal(document.activeElement, items[4]);
		triggerKeydown(host, 'Home');
		a.equal(document.activeElement, items[3]);
		host.dispatchEvent(
			new KeyboardEvent('keydown', {
				key: 'Home',
				ctrlKey: true,
				bubbles: true,
			}),
		);
		a.equal(document.activeElement, items[0]);
		subscription.unsubscribe();
	});

	a.test('uses rendered positions for variable columns', (a: TestApi) => {
		const host = document.createElement('div');
		host.style.display = 'grid';
		host.style.gridTemplateColumns = 'repeat(2, 100px)';
		host.style.gridAutoRows = '30px';
		const items = createGrid(host, 6);
		a.dom.appendChild(host);
		const subscription = gridNavigation({
			host,
			getFocusable: () => items,
			getActive,
		}).subscribe();

		function check(from: number, key: string, to: number) {
			items.at(from)?.focus();
			triggerKeydown(host, key);
			a.equal(document.activeElement, items[to]);
			items.forEach((item, i) => a.equal(item.tabIndex, i === to ? 0 : -1));
		}

		const middle = items[2];
		a.assert(middle);
		middle.style.visibility = 'hidden';
		check(0, 'ArrowDown', 4);
		check(4, 'ArrowUp', 0);
		middle.style.visibility = '';
		check(0, 'ArrowDown', 2);
		check(4, 'ArrowUp', 2);
		subscription.unsubscribe();
	});
});
