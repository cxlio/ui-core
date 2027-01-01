import { execFileSync } from 'node:child_process';
import { copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

function run(module, args) {
	execFileSync(process.execPath, [fileURLToPath(import.meta.resolve(module)), ...args], {
		stdio: 'inherit',
	});
}

const args = process.argv.slice(2);
if (args[0] === 'test') {
	run('typescript/bin/tsc', ['-b']);
	copyFileSync('../dist/ui/progress-internal.mjs', '../dist/ui/test-progress-internal.js');
}
run('@cxl/build/cli.js', args);
