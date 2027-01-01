import { spawnSync } from 'node:child_process';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

function run(...args) {
	const { error, status } = spawnSync(process.execPath, args, { stdio: 'inherit' });
	if (error) throw error;
	if (status !== 0) process.exit(status ?? 1);
}

const args = process.argv.slice(2);
run(fileURLToPath(import.meta.resolve('@cxl/build/cli.js')), ...args);

const help = args.some(arg => /^(-h|--help)(=|$)/.test(arg));
if (!help) {
	const { buildTargets } = await import('@cxl/build');
	if (buildTargets(args).includes('test'))
		run(
			'--test',
			'../radio.test.mjs',
			'../rating.test.mjs',
			'../tabs.test.mjs',
			'../theme-startup.test.mjs',
		);
}
