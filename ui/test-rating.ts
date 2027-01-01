import { spec, type TestApi } from '@cxl/spec';
import { getStars, Rating } from './index.js';

export default spec('rating', a => {
	a.test('updates filled stars when only max changes', (a: TestApi) => {
		const rating = document.createElement('c-rating');
		a.assert(rating instanceof Rating);
		rating.rating = 4.25;
		a.dom.append(rating);
		const root = rating.shadowRoot;
		a.assert(root);

		const check = (count: number) => {
			a.equal(rating.rating, 4.25);
			a.equal(root.querySelectorAll('.bgstar').length, count);
			const stars = root.querySelectorAll<HTMLElement>('.star');
			a.equal(stars.length, count);
			stars.forEach((star, index) => {
				if (index === 4) a.ok(star.style.clipPath.includes('25%'));
				else a.equal(star.style.clipPath, '');
			});
		};

		check(5);
		rating.max = 3;
		check(3);
		rating.setAttribute('max', '5');
		check(5);
	});

	a.test('bounds star creation and recovers from oversized scales', (a: TestApi) => {
		for (const input of ['Infinity', '1e309', '1000000000']) {
			let calls = 0;
			const stars = getStars(Number(input), 'star', () => {
				if (++calls > 100) throw new Error('Exceeded star limit');
				return document.createElement('span');
			});
			a.equal(calls, 100);
			a.equal(stars.length, 100);
			a.equal(stars[99]?.style.clipPath, '');
		}

		const rating = document.createElement('c-rating');
		rating.setAttribute('max', 'Infinity');
		a.dom.append(rating);
		a.assert(rating instanceof Rating);
		const root = rating.shadowRoot;
		a.assert(root);
		const checkLayers = (background: number, foreground: number) => {
			a.equal(root.querySelectorAll('.bgstar').length, background);
			a.equal(root.querySelectorAll('.star').length, foreground);
		};

		a.equal(rating.max, Infinity);
		checkLayers(100, 0);
		rating.max = 10;
		rating.rating = 10;
		checkLayers(10, 10);
		rating.max = 1e9;
		rating.rating = 1e9;
		a.equal(rating.max, 1e9);
		a.equal(rating.rating, 1e9);
		checkLayers(100, 100);

		rating.max = 5;
		rating.rating = 3.5;
		checkLayers(5, 4);
		const last = root.querySelectorAll<HTMLElement>('.star')[3];
		a.ok(last?.style.clipPath.includes('50%'));
	});

	a.test('renders no stars for invalid or nonpositive counts', (a: TestApi) => {
		for (const count of [NaN, -Infinity, -1, 0])
			a.equal(getStars(count, 'star').length, 0);
	});
});
