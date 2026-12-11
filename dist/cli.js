#!/usr/bin/env node
/**
 * `zixip`: the SDK's command line (`zixip login`, then `zixip deploy ./dist --site cafeluna`). See
 * `cli-main.ts` for the commands, or run `zixip --help`.
 */
import { main } from './cli-main.js';
// Piped into `head` or `less` that quit early: stop quietly instead of crashing on EPIPE.
for (const stream of [process.stdout, process.stderr]) {
    stream.on('error', (error) => {
        if (error.code === 'EPIPE')
            process.exit(0);
        throw error;
    });
}
void main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
});
//# sourceMappingURL=cli.js.map