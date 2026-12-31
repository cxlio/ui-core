import { spec, type TestApi } from '@cxl/spec';
import { attributeChanged, Progress, ProgressCircular, theme } from './index.js';

function removeValue(a: TestApi, progress: Progress | ProgressCircular) {
	const values: number[] = [];
	const sub = attributeChanged(progress, 'value').subscribe(value =>
		values.push(value),
	);
	progress.removeAttribute('value');
	sub.unsubscribe();
	a.equal(values.length, 1);
	a.equal(values[0], Infinity);
}

function checkProgress(a: TestApi, progress: Progress, value: number) {
	const unknown = value === Infinity;
	const level = Math.max(0, Math.min(value, 1));
	const bar = progress.shadowRoot?.querySelector<HTMLElement>('.bar');
	a.assert(bar);
	a.equal(progress.value, value);
	a.equal(progress.hasAttribute('indeterminate'), unknown);
	a.equal(progress.getAttribute('aria-busy'), String(unknown || level !== 1));
	a.equal(progress.getAttribute('aria-valuenow'), unknown ? null : String(level));
	a.equal(bar.style.transform, unknown ? '' : 'scaleX(' + level + ')');
}

export default spec('progress', a => {
	for (const initial of [1, Infinity]) {
		a.test('mounts with value ' + initial, (a: TestApi) => {
			const wrapper = document.createElement('div');
			wrapper.innerHTML = `<c-progress value="${initial}"></c-progress>`;
			a.dom.append(wrapper);
			const progress = wrapper.querySelector('c-progress');
			a.assert(progress instanceof Progress);
			checkProgress(a, progress, initial);

			if (initial === Infinity)
				for (const value of [0.5, 1, Infinity]) {
					progress.setAttribute('value', String(value));
					checkProgress(a, progress, value);
				}
		});
	}

	a.test('removing value restores indeterminate progress', (a: TestApi) => {
		const { disableAnimations, prefersReducedMotion } = theme;
		try {
			theme.disableAnimations = false;
			theme.prefersReducedMotion = false;
			const progress = a.element(Progress);
			const bars = progress.shadowRoot?.querySelectorAll('.bar');
			a.assert(bars);
			a.equal(bars.length, 2);
			for (const value of [0.5, 1, 0.5]) {
				progress.setAttribute('value', String(value));
				checkProgress(a, progress, value);
				for (const bar of bars) a.equal(bar.getAnimations().length, 0);

				removeValue(a, progress);
				checkProgress(a, progress, Infinity);
				for (const bar of bars) a.equal(bar.getAnimations().length, 1);
			}
		} finally {
			theme.disableAnimations = disableAnimations;
			theme.prefersReducedMotion = prefersReducedMotion;
		}
	});

	a.test('removing value restores the circular spinner', (a: TestApi) => {
		const { disableAnimations, prefersReducedMotion } = theme;
		try {
			theme.disableAnimations = false;
			theme.prefersReducedMotion = false;
			const progress = a.element(ProgressCircular);
			const circle = progress.shadowRoot?.querySelector('circle:last-child');
			a.assert(circle instanceof SVGCircleElement);

			const checkAnimations = (spinning: boolean) => {
				for (const target of [progress, circle]) {
					const animations = target.getAnimations().filter(
						animation => animation.effect?.getTiming().iterations === Infinity,
					);
					a.equal(animations.length, spinning ? 1 : 0);
					if (spinning) a.equal(animations[0]?.playState, 'running');
				}
			};

			function checkSpinner() {
				a.equal(progress.value, Infinity);
				a.equal(progress.getAttribute('aria-busy'), 'true');
				a.equal(progress.getAttribute('aria-valuenow'), null);
				checkAnimations(true);
			}

			checkSpinner();
			for (const value of [0.5, 1, 0.5]) {
				progress.setAttribute('value', String(value));
				a.equal(progress.value, value);
				a.equal(progress.getAttribute('aria-busy'), String(value !== 1));
				a.equal(progress.getAttribute('aria-valuenow'), String(value));
				checkAnimations(false);
				const offset = parseFloat(circle.style.strokeDashoffset);
				a.assert(Math.abs(offset - 282.743 * (1 - value)) < 0.001);

				removeValue(a, progress);
				checkSpinner();
			}
		} finally {
			theme.disableAnimations = disableAnimations;
			theme.prefersReducedMotion = prefersReducedMotion;
		}
	});

	a.test('preserves numeric attribute parsing', (a: TestApi) => {
		const progress = a.element(Progress);
		for (const value of ['0', '', 'Infinity', 'infinity']) {
			progress.setAttribute('value', value);
			checkProgress(a, progress, value === '0' || value === '' ? 0 : Infinity);
		}
		progress.setAttribute('value', 'invalid');
		a.assert(Number.isNaN(progress.value));
	});

	a.test('clamps numeric properties for display only', a => {
		const progress = a.element(Progress);
		checkProgress(a, progress, Infinity);
		for (const value of [-1, 0.5, 1, 2, Infinity]) {
			progress.value = value;
			checkProgress(a, progress, value);
		}
	});
});
