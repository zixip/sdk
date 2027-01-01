/** Keep the SDK split into ESM entry points and the public declarations readable.
 * The CLI launcher retains the executable shebang emitted by TypeScript.
 */
const compact = new Bun.Transpiler({ loader: 'js', target: 'node', minifyWhitespace: true });
for (const file of new Bun.Glob('dist/**/*.js').scanSync()) {
  if (file === 'dist/cli.js') continue;
  await Bun.write(file, compact.transformSync(await Bun.file(file).text()));
}
