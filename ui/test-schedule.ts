import type { Result, RunnerCommand, spec } from '@cxl/spec';

export function schedule(suite: ReturnType<typeof spec>, concurrency: number) {
	const run = suite.run.bind(suite);
	suite.run = (grep, targetPath) => {
		const browser = globalThis as typeof globalThis & {
			__cxlRunner?: (command: RunnerCommand) => Promise<Result>;
		};
		const runner = browser.__cxlRunner;
		if (!runner) return run(grep, targetPath);

		browser.__cxlRunner = new Proxy(runner, {
			async apply(target, _, [command]: [RunnerCommand]) {
				const result = await target(command);
				// @cxl/build reports 0 for the legacy unset default and 5 in newer
				// runners. Explicit 5 is indistinguishable, so suite limits win there too.
				return command.type === 'concurrency' &&
					(result.concurrency === 0 || result.concurrency === 5)
					? { ...result, concurrency }
					: result;
			},
		});
		try {
			return run(grep, targetPath);
		} finally {
			browser.__cxlRunner = runner;
		}
	};
	return suite;
}
