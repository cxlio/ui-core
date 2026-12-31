import { spec, type Result, type RunnerCommand, type TestApi } from '@cxl/spec';
import { schedule } from './test-schedule.js';

const browser = globalThis as typeof globalThis & {
	__cxlRunner?: (command: RunnerCommand) => Promise<Result>;
};

function probe(response: Result, limit: number) {
	const suite = spec('probe', () => {});
	suite.run = async () => {
		const runner = browser.__cxlRunner;
		if (!runner) throw new Error('Missing probe runner');
		return [await runner({ type: 'concurrency' })];
	};
	const runner = browser.__cxlRunner;
	try {
		browser.__cxlRunner = async () => response;
		return schedule(suite, limit).run();
	} finally {
		if (runner) browser.__cxlRunner = runner;
		else delete browser.__cxlRunner;
	}
}

export function schedulingContract(grep?: RegExp) {
	const suite = 'suite scheduling';
	const live = 'installed runner default respects both suite limits';
	const selection = grep && new RegExp(grep);
	return spec(suite, a => {
		if (selection?.test(`core ${suite} ${live}`)) {
			a.test(live, async (a: TestApi) => {
				const runner = browser.__cxlRunner;
				a.assert(runner);
				const raw = await runner({ type: 'concurrency' });
				a.ok(raw.success);
				for (const limit of [1, 2]) {
					const [result] = await probe(raw, limit);
					a.equal(
						result?.concurrency,
						limit,
						`Runner default ${raw.concurrency}, expected ${limit}`,
					);
				}
			});
		}

		a.test('defaults and overrides retain runner metadata', async a => {
			const metadata = {
				success: true,
				failureMessage: 'Concurrency',
				queueFigures: true,
			};
			for (const concurrency of [0, 5]) {
				const [result] = await probe({ ...metadata, concurrency }, 2);
				a.equalValues(result, { ...metadata, concurrency: 2 });
			}
			for (const concurrency of [3, 8]) {
				const response = { ...metadata, concurrency };
				const [result] = await probe(response, 1);
				a.equal(result, response);
			}
		});
	});
}
