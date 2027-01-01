import { spec, type TestApi } from '@cxl/spec';
import { Checkbox, Switch } from './index.js';

export default spec('switch', a => {
	for (const Control of [Checkbox, Switch]) {
		a.testElement(`${Control.name} toggles once per Space press`, a => {
			const form = document.createElement('form');
			const control = new Control();
			control.name = 'choice';
			control.value = 'yes';
			form.append(control);
			a.dom.append(form);
			control.focus();
			a.equal(document.activeElement, control);

			let clicks = 0;
			let changes = 0;
			control.addEventListener('click', () => clicks++);
			control.addEventListener('change', () => changes++);
			const key = (type: string, key = ' ', repeat = false) =>
				control.dispatchEvent(
					new KeyboardEvent(type, { key, repeat, bubbles: true, cancelable: true }),
				);
			const check = (checked: boolean, count: number) => {
				a.equal(clicks, count);
				a.equal(changes, count);
				a.equal(control.checked, checked);
				a.equal(control.ariaChecked, String(checked));
				a.equal(new FormData(form).get('choice'), checked ? 'yes' : null);
			};

			for (const repeat of [false, true, true]) {
				a.equal(key('keydown', ' ', repeat), false);
				check(true, 1);
			}
			key('keyup');
			check(true, 1);
			key('keydown');
			key('keyup');
			check(false, 2);
			control.click();
			check(true, 3);
			key('keydown', 'Enter');
			key('keyup', 'Enter');
			check(false, 4);

			control.disabled = true;
			key('keydown');
			key('keydown', ' ', true);
			key('keyup');
			check(false, 4);
		});
	}

	for (const dir of ['rtl', 'ltr']) {
		a.test(`thumb and mask follow inherited ${dir} direction`, (a: TestApi) => {
			const wrapper = document.createElement('div');
			wrapper.dir = dir;
			wrapper.innerHTML = '<c-switch checked style="--cxl-speed: 0s"></c-switch>';
			a.dom.append(wrapper);
			const control = wrapper.querySelector('c-switch');
			a.assert(control instanceof Switch);
			const knob = control.shadowRoot?.querySelector('.knob');
			const mask = control.shadowRoot?.querySelector('.mask');
			a.assert(knob && mask);

			const check = (checked: boolean) => {
				a.equal(control.checked, checked);
				const track = control.getBoundingClientRect();
				const thumb = knob.getBoundingClientRect();
				const overlay = mask.getBoundingClientRect();
				const start = (rect: DOMRect) =>
					Math.round(dir === 'rtl' ? track.right - rect.right : rect.left - track.left);
				a.assert(thumb.left >= track.left && thumb.right <= track.right);
				a.equal(start(thumb), checked ? 24 : 8);
				a.equal(start(overlay), checked ? 14 : -6);
			};

			check(true);
			control.click();
			check(false);
			control.click();
			check(true);
		});
	}
});
