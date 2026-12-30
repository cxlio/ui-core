import { spec, type TestApi } from '@cxl/spec';
import { Switch } from './index.js';

export default spec('switch', a => {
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
