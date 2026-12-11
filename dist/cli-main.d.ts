import type { FetchLike } from './http.ts';
export interface CliDeps {
    /** Environment variables (default `process.env`). */
    env?: Record<string, string | undefined>;
    /** Where `login` keeps the key (default `~/.config/zixip/config.json`). */
    configFile?: string;
    fetch?: FetchLike;
    stdout?: (text: string) => void;
    stderr?: (text: string) => void;
    /** Reads the key for `login` when no flag gives it. */
    prompt?: (question: string) => Promise<string>;
}
/** Runs the CLI with `argv` (without `node` and the script); resolves to the exit code. */
export declare function main(argv: readonly string[], deps?: CliDeps): Promise<number>;
