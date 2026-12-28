import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baseline = JSON.parse(readFileSync(path.join(root, 'scripts/lint-warning-baseline.json'), 'utf8'));
const eslint = path.join(root, 'node_modules/eslint/bin/eslint.js');
const result = spawnSync(process.execPath, [eslint, '.', '--format', 'json'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024
});

if (result.error || result.status === null || result.status > 1) {
    process.stderr.write(result.stderr || String(result.error || 'ESLint failed to run.'));
    process.exit(1);
}

const counts = {};
let errors = 0;
for (const file of JSON.parse(result.stdout)) {
    const name = path.relative(root, file.filePath).split(path.sep).join('/');
    for (const message of file.messages) {
        if (message.severity === 2) {
            errors++;
            console.error(`${name}:${message.line}:${message.column} ${message.ruleId}: ${message.message}`);
        } else if (message.severity === 1) {
            const key = `${name}::${message.ruleId}`;
            counts[key] = (counts[key] || 0) + 1;
        }
    }
}
let increases = 0;
for (const [key, count] of Object.entries(counts).sort()) {
    const allowed = baseline[key] || 0;
    if (count > allowed) {
        increases++;
        console.error(`${key}: ${count} warnings (baseline ${allowed})`);
    }
}
if (errors || increases) {
    console.error(`Lint failed: ${errors} errors, ${increases} warning baseline increases.`);
    process.exit(1);
}
console.log('Lint passed: no errors or warning baseline increases.');
