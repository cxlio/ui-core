import { spec } from '@cxl/spec';
import { Button, ButtonText, Chip, Item, Radio, Tab } from './index.js';

export default spec('button', a => {
	for (const Control of [Chip, Tab, Radio, Item, ButtonText]) {
		a.testElement(`${Control.name} activates once per Space press`, async a => {
			const parent = document.createElement('div');
			const control = new Control();
			control.textContent = 'Choice';
			parent.append(control);
			a.dom.append(parent);

			let clicks = 0;
			let bubbled = 0;
			control.addEventListener('click', () => clicks++);
			parent.addEventListener('keydown', () => bubbled++);
			const down = (key: string, repeat = false) =>
				control.dispatchEvent(
					new KeyboardEvent('keydown', { key, repeat, bubbles: true, cancelable: true }),
				);

			for (const repeat of [false, true, true]) {
				a.equal(down(' ', repeat), false);
				a.equal(bubbled, 0);
				a.equal(clicks, 1);
			}
			control.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }));
			a.equal(clicks, 1);
			down(' ');
			a.equal(clicks, 2);
			down('Enter');
			down('Enter', true);
			a.equal(clicks, 4);

			control.disabled = true;
			down(' ');
			down(' ', true);
			down('Enter');
			a.equal(clicks, 4);
			control.disabled = false;
			down(' ');
			a.equal(clicks, 5);
			await a.action({ type: 'click', element: control });
			a.equal(clicks, 6);
		});
	}

	a.test('outlined ripple uses the label color at pressed opacity', a => {
		const button = new Button();
		button.variant = 'outlined';

		const rippleColor = document.createElement('span');
		rippleColor.style.backgroundColor = 'var(--cxl-color-ripple)';
		button.append(rippleColor);
		a.dom.append(button);

		const reference = document.createElement('span');
		reference.style.backgroundColor = `color-mix(in srgb, ${getComputedStyle(button).color} 12%, transparent)`;
		a.dom.append(reference);

		a.equal(
			getComputedStyle(rippleColor).backgroundColor,
			getComputedStyle(reference).backgroundColor,
		);
	});
});
