import { spec, type TestApi } from '@cxl/spec';
import {
	Badge,
	loadTheme,
	loadThemeDefinition,
	onThemeChange,
	themeName,
} from './index.js';

const moduleA = { default: { name: 'A', globalCss: ':root{--test-theme:A}' } };
const directB = { name: 'B', globalCss: ':root{--test-theme:B}' };

function appliedTheme() {
	return getComputedStyle(document.documentElement)
		.getPropertyValue('--test-theme')
		.trim();
}

export default spec('theme', a => {
	for (const name of ['custom', '']) {
		a.test(`resets and reapplies an override-only theme named "${name}"`, async (a: TestApi) => {
			const badge = a.element(Badge);
			const def = {
				name,
				override: { [badge.tagName]: ':host{opacity:0.42}' },
			};
			const opacity = () => getComputedStyle(badge).opacity;
			const initial = opacity();
			try {
				loadThemeDefinition(def);
				a.equal(themeName.value, name);
				a.equal(opacity(), '0.42');

				loadTheme('');
				a.equal(themeName.value, '');
				a.equal(opacity(), initial);
				a.equal(onThemeChange.value, undefined);
				a.equal(getComputedStyle(a.element(Badge)).opacity, initial);

				loadThemeDefinition(def);
				await new Promise(requestAnimationFrame);
				a.equal(themeName.value, name);
				a.equal(opacity(), '0.42');
			} finally {
				loadTheme('');
			}
		});
	}

	a.test('idle resets silently cancel a pending module', async (a: TestApi) => {
		const pending = Promise.withResolvers<typeof moduleA>();
		let changes = 0;
		const selection = onThemeChange.subscribe(() => changes++);
		const names = themeName.subscribe(() => changes++);
		try {
			const before = changes;
			loadTheme('');
			loadTheme(() => pending.promise);
			loadTheme('');
			loadTheme('');
			pending.resolve(moduleA);
			await pending.promise;
			a.equal(changes, before);
			a.equal(appliedTheme(), '');
		} finally {
			selection.unsubscribe();
			names.unsubscribe();
			loadTheme('');
		}
	});

	a.test('reset removes global styles and cancels a pending module', async (a: TestApi) => {
		const pending = Promise.withResolvers<typeof moduleA>();
		try {
			loadThemeDefinition(directB);
			a.equal(appliedTheme(), 'B');
			loadTheme(() => pending.promise);
			loadTheme('');
			a.equal(appliedTheme(), '');
			pending.resolve(moduleA);
			await pending.promise;
			a.equal(themeName.value, '');
			a.equal(appliedTheme(), '');
		} finally {
			loadTheme('');
		}
	});

	a.test('direct definition supersedes a pending module', async (a: TestApi) => {
		const pending = Promise.withResolvers<typeof moduleA>();
		const changes: string[] = [];
		const sub = onThemeChange.subscribe(change => {
			if (change) changes.push(change.theme.name ?? '');
		});
		try {
			loadTheme(() => pending.promise);
			loadThemeDefinition(directB);
			pending.resolve(moduleA);
			await pending.promise;
			a.equal(themeName.value, 'B');
			a.equal(changes.join(','), 'B');
			a.equal(appliedTheme(), 'B');
		} finally {
			sub.unsubscribe();
			loadTheme('');
		}
	});

	a.test('rejected loader can retry without resetting the applied theme', async (a: TestApi) => {
		let calls = 0;
		let changes = 0;
		const sub = onThemeChange.subscribe(() => changes++);
		const loader = () =>
			++calls === 1
				? Promise.reject(new Error('first attempt'))
				: Promise.resolve(moduleA);
		try {
			loadThemeDefinition(directB);
			const before = changes;
			loadTheme(loader);
			await Promise.resolve();
			a.equal(changes, before);
			a.equal(themeName.value, 'B');
			a.equal(appliedTheme(), 'B');

			loadTheme(loader);
			await Promise.resolve();
			a.equal(calls, 2);
			a.equal(themeName.value, 'A');
			a.equal(appliedTheme(), 'A');
		} finally {
			sub.unsubscribe();
			loadTheme('');
		}
	});

	for (const state of ['pending', 'applied']) {
		a.test(`stale rejection preserves a newer ${state} selection`, async (a: TestApi) => {
			const old = Promise.withResolvers<typeof moduleA>();
			const current = Promise.withResolvers<typeof moduleA>();
			let calls = 0;
			const loader = () => (++calls === 1 ? old : current).promise;
			try {
				loadTheme(loader);
				loadThemeDefinition(directB);
				loadTheme(loader);
				if (state === 'applied') {
					current.resolve(moduleA);
					await current.promise;
				}

				old.reject(new Error('stale request'));
				await Promise.resolve();
				loadTheme(loader);
				a.equal(calls, 2);
				if (state === 'pending') {
					current.resolve(moduleA);
					await current.promise;
				}
				a.equal(themeName.value, 'A');
				a.equal(appliedTheme(), 'A');
			} finally {
				loadTheme('');
			}
		});
	}

	a.test('module duplicates are suppressed until a direct selection', async (a: TestApi) => {
		let calls = 0;
		const loader = () => {
			calls++;
			return Promise.resolve(moduleA);
		};
		try {
			loadTheme(loader);
			loadTheme(loader);
			await Promise.resolve();
			a.equal(themeName.value, 'A');
			loadTheme(loader);
			await Promise.resolve();
			a.equal(calls, 1);

			loadThemeDefinition(directB);
			a.equal(appliedTheme(), 'B');
			loadTheme(loader);
			await Promise.resolve();
			a.equal(calls, 2);
			a.equal(themeName.value, 'A');
			a.equal(appliedTheme(), 'A');
		} finally {
			loadTheme('');
		}
	});
});
