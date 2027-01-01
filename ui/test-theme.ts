import { spec, type TestApi } from '@cxl/spec';
import {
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
