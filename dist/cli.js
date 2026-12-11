#!/usr/bin/env node
/**
 * `zixip`: the SDK's command line (`zixip deploy ./dist --site cafeluna`, once the package is
 * published: `npx @zixip/sdk deploy …`). See
 * `cli-main.ts` for the commands, or run `zixip --help`.
 */
import { main } from './cli-main.js';
void main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
});
//# sourceMappingURL=cli.js.map